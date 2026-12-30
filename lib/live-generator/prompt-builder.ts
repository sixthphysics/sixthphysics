import { QWEN_HARNESS_SYSTEM_PROMPT } from "@/lib/bank-pipeline/distillation-trace";
import {
  getDomainAdapter,
  hasDomainAdapter,
} from "@/lib/bank-pipeline/domain-registry";
import {
  PHYSICS_DOMAIN_IDS,
  PhysicsDomainId,
  QuestionDifficulty,
  QuestionFormat,
  SyllabusId,
  SyllabusTag,
} from "@/lib/bank-pipeline/types";
import {
  checkSyllabusAlignment,
  getAllowedScenarioKindsForConcept,
  isScenarioKindAllowedOnSyllabus,
} from "@/lib/benchmark/syllabus-alignment-checker";
import {
  GeneratableSlice,
  getGeneratableSlices,
  getSubtopicById,
  getSyllabusCatalogue,
  getTopicById,
  SYLLABUS_IDS,
  SyllabusLevel,
} from "@/lib/constants/syllabi";
import {
  buildDeterministicDomainToolSchemas,
  DomainToolSchemasDocument,
} from "@/scripts/bank-generation/export-domain-schemas";

import {
  buildCoachShortlistedSystemPrompt,
  CoachQuestionBlueprint,
  normalizeCoachQuestionBlueprint,
  resolveLegalDomainAndShortlistForConcept,
  shortlistCandidateKindsForSlice,
} from "./coach-blueprint";
import {
  ChatMessage,
  LiveGenerationRequest,
  ResolvedPromptSlice,
  Step1RetryFeedback,
  Step1UserRequestPayload,
  Step2RetryFeedback,
  TopicListingEntry,
} from "./types";

const PURE_CALCULATION_ELIGIBLE_CONCEPTS = new Set<string>([
  "si-units-dimensional-analysis",
  "uncertainties-error-propagation",
  "kinematics-suvat",
  "work-energy-power",
]);

const LIVE_CONTEXT_THEMES: readonly string[] = [
  "laboratory-metrology",
  "aerospace-telemetry",
  "rail-propulsion",
  "marine-instrumentation",
  "renewable-grid",
  "accelerator-beamline",
  "astrophysical-survey",
  "cryogenic-calorimetry",
  "optical-interferometry",
  "robotics-actuation",
  "geophysical-sensing",
  "medical-diagnostics",
];

let cachedDomainSchemas: DomainToolSchemasDocument | null = null;

/**
 * Derives and caches compact code-introspected tool schemas for all 11 physics
 * domains directly from TypeScript solvers (zero reads from `dataset/`).
 */
export function getDomainToolSchemas(): DomainToolSchemasDocument {
  if (!cachedDomainSchemas) {
    cachedDomainSchemas = buildDeterministicDomainToolSchemas();
  }
  return cachedDomainSchemas;
}

export function resetDomainToolSchemasCache(): void {
  cachedDomainSchemas = null;
}

export function getCompactDomainPromptSummary(
  domain: PhysicsDomainId,
  domainSchemas: DomainToolSchemasDocument = getDomainToolSchemas(),
): string {
  const entry = domainSchemas.domains[domain];
  return entry ? entry.compactPromptSummary : "";
}

/**
 * Exact system prompt contract used to train and evaluate `round1_sft_core`
 * (`d4ydy/sixthphysics-qwen3.5-9b-lora`) in `training/qwen35/modal_autonomous_pipeline.py`.
 */
export function buildAugmentedSystemPrompt(
  domain: PhysicsDomainId,
  baseSystemPrompt: string = QWEN_HARNESS_SYSTEM_PROMPT,
  domainSchemas: DomainToolSchemasDocument = getDomainToolSchemas(),
): string {
  const compactSummary = getCompactDomainPromptSummary(domain, domainSchemas);
  const contractBlock =
    "\n\n--- DOMAIN TOOL & SYLLABUS CONTRACT ---\n" +
    `${compactSummary}\n` +
    `Step 1 JSON format: {"action":"solve_and_render_scenario","domain":"${domain}","scenarioSpec":{"kind":"..."},"hiddenQuantities":["..."],"questionPlan":{"targetSummary":"..."}}\n` +
    `Step 2 MCQ JSON format: {"format":"mcq","difficulty":"...","stem":"...","options":[{"label":"A","text":"...","isCorrect":true},{"label":"B","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"C","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"D","text":"...","isCorrect":false,"distractorRationale":"..."}],"correctOptionIndex":0,"workedSolution":"...","markScheme":[{"code":"A1","criterion":"...","marks":1}],"totalMarks":1}\n` +
    `Step 2 Structured JSON format: {"format":"structured","difficulty":"...","stem":"...","parts":[{"partId":"a","prompt":"...","marks":2,"expectedAnswer":"..."}],"workedSolution":"...","markScheme":[{"code":"M1","criterion":"...","marks":1},{"code":"A1","criterion":"...","marks":1}],"totalMarks":2}\n` +
    "Strict rules: Output raw JSON object only (no markdown fences). " +
    "IB Physics uses g = 9.8 m s^-2 and excludes retired IB 2016 topics (farad capacitance, 1/f thin-lens equation, quarks/Feynman diagrams, and HL-only quantities on SL prompts). " +
    "UK A-Level and NCUK IFY use g = 9.81 m s^-2. " +
    "Every numerical answer and workedSolution must match formattedQuantities3sf to 3 significant figures, sum markScheme marks to totalMarks, and never leak hiddenQuantities in the stem.";

  return baseSystemPrompt.trimEnd() + contractBlock;
}

/**
 * Exact Turn 1 user request JSON schema matching `distillation-trace.ts` and `train.jsonl`.
 * When `slice.coachBlueprint` is present, appends `coachBlueprint` while keeping
 * legacy unconditioned requests 100% unchanged.
 */
export function buildStep1UserPayload(
  slice: ResolvedPromptSlice,
): Step1UserRequestPayload {
  const base: Step1UserRequestPayload = {
    task: "generate_verified_physics_question",
    syllabi: slice.syllabi,
    domain: slice.domain,
    conceptId: slice.conceptId,
    templateArchetype: slice.templateArchetype,
    visualFamily: slice.visualFamily,
    format: slice.format,
    difficulty: slice.difficulty,
    totalMarks: slice.totalMarks,
    seed: slice.seed,
  };
  if (slice.coachBlueprint) {
    return {
      ...base,
      coachBlueprint: slice.coachBlueprint,
    };
  }
  return base;
}

export function buildStep1Messages(
  slice: ResolvedPromptSlice,
  domainSchemas: DomainToolSchemasDocument = getDomainToolSchemas(),
): [ChatMessage, ChatMessage] {
  const activeShortlist =
    slice.shortlistedKinds ?? slice.coachBlueprint?.shortlistedKinds;
  const systemPrompt =
    activeShortlist && activeShortlist.length > 0
      ? buildCoachShortlistedSystemPrompt({
          domain: slice.domain,
          syllabus: slice.syllabus,
          format: slice.format,
          shortlistedKinds: activeShortlist,
          domainSchemas,
          baseSystemPrompt: QWEN_HARNESS_SYSTEM_PROMPT,
        })
      : buildAugmentedSystemPrompt(
          slice.domain,
          QWEN_HARNESS_SYSTEM_PROMPT,
          domainSchemas,
        );
  const userPayload = buildStep1UserPayload(slice);
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: JSON.stringify(userPayload) },
  ];
}

export function buildStep1RetryUserContent(
  userPromptJson: string,
  feedback: Step1RetryFeedback,
): string {
  return `${userPromptJson}\n\nPREVIOUS_ATTEMPT_DIAGNOSTIC: ${JSON.stringify(feedback)}`;
}

export function buildStep2Messages(params: {
  systemPrompt: string;
  userPromptJson: string;
  assistantStep1Raw: string;
  toolReceiptJson: string;
}): ChatMessage[] {
  return [
    { role: "system", content: params.systemPrompt },
    { role: "user", content: params.userPromptJson },
    { role: "assistant", content: params.assistantStep1Raw },
    { role: "tool", content: params.toolReceiptJson },
  ];
}

export function buildStep2RetryReceiptJson(
  toolReceiptJson: string,
  feedback: Step2RetryFeedback,
): string {
  const parsed = JSON.parse(toolReceiptJson) as Record<string, unknown>;
  return JSON.stringify({
    ...parsed,
    retryFeedback: feedback,
  });
}

/**
 * Strips stray Qwen3.5 `<think>...</think>` blocks (including orphaned closing
 * `</think>` prefixes when a server prefilled `<think>\n`), `<tool_call>` tags,
 * and markdown code fences so the downstream JSON parser receives clean JSON.
 */
export function stripThinkingAndFences(raw: string): string {
  if (typeof raw !== "string") {
    return "";
  }
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  // Handle servers that prefill `<think>\n` in the prompt so completion begins
  // with reasoning prose followed by a lone `</think>`.
  const orphanCloseIdx = cleaned.search(/<\/think>/i);
  if (orphanCloseIdx !== -1) {
    cleaned = cleaned.slice(orphanCloseIdx + "</think>".length).trim();
  }

  // Handle unclosed `<think>` at the beginning followed by a JSON object on a later line
  if (/^<think>/i.test(cleaned)) {
    const braceIdx = cleaned.indexOf("{");
    if (braceIdx !== -1) {
      cleaned = cleaned.slice(braceIdx).trim();
    } else {
      cleaned = cleaned.replace(/^<think>/i, "").trim();
    }
  }

  const toolCallMatch = /<tool_call>([\s\S]*?)<\/tool_call>/i.exec(cleaned);
  if (toolCallMatch) {
    cleaned = toolCallMatch[1].trim();
  }

  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(cleaned);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  return cleaned;
}

interface CandidateSliceOption {
  syllabus: SyllabusId;
  level: string;
  topicId: string;
  subtopicId: string;
  topicCode: string;
  topicTitle: string;
  subtopicCode: string;
  subtopicTitle: string;
  conceptId: string;
  conceptTitle: string;
  domain: PhysicsDomainId;
  visualFamily: string;
  format: QuestionFormat;
}

function normalizeQuery(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function sliceMatchesTopicQuery(
  slice: CandidateSliceOption,
  query: string,
): boolean {
  const q = normalizeQuery(query);
  if (!q) return true;

  const exactFields = [
    slice.topicId,
    slice.subtopicId,
    slice.topicCode,
    slice.subtopicCode,
    slice.conceptId,
  ].map(normalizeQuery);

  if (exactFields.includes(q)) {
    return true;
  }

  const searchable = [
    slice.topicId,
    slice.subtopicId,
    slice.topicCode,
    slice.topicTitle,
    slice.subtopicCode,
    slice.subtopicTitle,
    slice.conceptId,
    slice.conceptTitle,
    slice.domain,
  ]
    .join(" ")
    .toLowerCase();

  return searchable.includes(q);
}

function buildCandidateSlicePool(
  syllabus: SyllabusId,
  format: QuestionFormat,
  level?: string,
  domainSchemas: DomainToolSchemasDocument = getDomainToolSchemas(),
  explicitCrossDomainForConcept?: {
    conceptId: string;
    domain: PhysicsDomainId;
  },
): CandidateSliceOption[] {
  const rawSlices: GeneratableSlice[] = getGeneratableSlices({
    syllabus,
    ...(level ? { level: level as SyllabusLevel } : {}),
    format,
    includeOptionTopics: true,
    includeSecondarySubtopics: true,
  });

  const pool: CandidateSliceOption[] = [];
  const seenKeys = new Set<string>();

  const pushSliceDomain = (s: GeneratableSlice, dom: PhysicsDomainId): void => {
    if (!hasDomainAdapter(dom)) return;
    const legalKindsInDom = shortlistCandidateKindsForSlice({
      syllabus: s.syllabus,
      domain: dom,
      conceptId: s.conceptId,
      format: s.format,
      maxKinds: 1,
      domainSchemas,
    });
    if (legalKindsInDom.length === 0) return;

    const dedupeKey = `${s.syllabus}::${s.level}::${s.topicId}::${s.subtopicId}::${s.conceptId}::${dom}::${s.format}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);

    const topicSpec = getTopicById(s.topicId);
    const subtopicSpec = getSubtopicById(s.subtopicId);
    const visualFamily =
      dom === "pure-calculation"
        ? "none"
        : getDomainAdapter(dom).defaultVisualFamily;
    pool.push({
      syllabus: s.syllabus,
      level: s.level,
      topicId: s.topicId,
      subtopicId: s.subtopicId,
      topicCode: topicSpec?.code ?? s.topicId,
      topicTitle: topicSpec?.title ?? s.topicId,
      subtopicCode: subtopicSpec?.code ?? s.subtopicId,
      subtopicTitle: subtopicSpec?.title ?? s.subtopicId,
      conceptId: s.conceptId,
      conceptTitle: s.conceptTitle,
      domain: dom,
      visualFamily,
      format: s.format,
    });
  };

  for (const s of rawSlices) {
    const nominalDomain = s.visualFamily as PhysicsDomainId;
    const nominalLegal = shortlistCandidateKindsForSlice({
      syllabus: s.syllabus,
      domain: nominalDomain,
      conceptId: s.conceptId,
      format: s.format,
      maxKinds: 1,
      domainSchemas,
    });

    if (nominalLegal.length > 0) {
      pushSliceDomain(s, nominalDomain);
    } else {
      const fallbackResolved = resolveLegalDomainAndShortlistForConcept({
        syllabus: s.syllabus,
        conceptId: s.conceptId,
        format: s.format,
        preferredDomain: nominalDomain,
        domainSchemas,
      });
      if (fallbackResolved) {
        pushSliceDomain(s, fallbackResolved.domain);
      }
    }

    if (PURE_CALCULATION_ELIGIBLE_CONCEPTS.has(s.conceptId)) {
      pushSliceDomain(s, "pure-calculation");
    }

    if (
      explicitCrossDomainForConcept &&
      normalizeQuery(s.conceptId) ===
        normalizeQuery(explicitCrossDomainForConcept.conceptId)
    ) {
      pushSliceDomain(s, explicitCrossDomainForConcept.domain);
    }
  }

  pool.sort((a, b) => {
    if (a.topicId !== b.topicId) return a.topicId.localeCompare(b.topicId);
    if (a.subtopicId !== b.subtopicId) {
      return a.subtopicId.localeCompare(b.subtopicId);
    }
    if (a.domain !== b.domain) return a.domain.localeCompare(b.domain);
    if (a.conceptId !== b.conceptId) {
      return a.conceptId.localeCompare(b.conceptId);
    }
    return a.level.localeCompare(b.level);
  });

  return pool;
}

/**
 * Resolves a valid, alignment-verified prompt slice from `lib/constants/syllabi/crosswalk.ts`.
 */
export function resolvePromptSlice(
  request: LiveGenerationRequest,
): ResolvedPromptSlice {
  const domainSchemas = getDomainToolSchemas();
  const normalizedBlueprint: CoachQuestionBlueprint | undefined =
    request.coachBlueprint
      ? normalizeCoachQuestionBlueprint(
          {
            ...request.coachBlueprint,
            syllabus: request.coachBlueprint.syllabus ?? request.coachBlueprint.board ?? request.syllabus,
            level: request.coachBlueprint.level ?? request.level,
            domain: request.coachBlueprint.domain ?? request.domain,
            conceptId: request.coachBlueprint.conceptId ?? request.conceptId,
            format: request.coachBlueprint.format ?? request.format,
            difficulty: request.coachBlueprint.difficulty ?? request.difficulty,
            totalMarks:
              request.coachBlueprint.totalMarks ??
              request.coachBlueprint.marks ??
              request.totalMarks,
            seed: request.coachBlueprint.seed ?? request.seed,
          },
          domainSchemas,
        )
      : undefined;

  const effectiveSyllabus = normalizedBlueprint?.syllabus ?? request.syllabus;
  if (!(SYLLABUS_IDS as readonly string[]).includes(effectiveSyllabus)) {
    throw new Error(
      `Invalid syllabus "${String(effectiveSyllabus)}". Supported: ${SYLLABUS_IDS.join(", ")}`,
    );
  }

  const catalogue = getSyllabusCatalogue(effectiveSyllabus);
  let resolvedLevel = (normalizedBlueprint?.level ?? request.level)?.trim();
  if (resolvedLevel) {
    const matchedLevel = catalogue.levels.find(
      (lvl) => lvl.toLowerCase() === resolvedLevel!.toLowerCase(),
    );
    if (!matchedLevel) {
      throw new Error(
        `Invalid level "${resolvedLevel}" for syllabus "${effectiveSyllabus}". Allowed levels: ${catalogue.levels.join(", ")}`,
      );
    }
    resolvedLevel = matchedLevel;
  }

  const effectiveDomain = normalizedBlueprint?.domain ?? request.domain;
  if (
    effectiveDomain !== undefined &&
    !(PHYSICS_DOMAIN_IDS as readonly string[]).includes(effectiveDomain)
  ) {
    throw new Error(
      `Invalid domain "${String(effectiveDomain)}". Supported domains: ${PHYSICS_DOMAIN_IDS.join(", ")}`,
    );
  }

  const difficulty: QuestionDifficulty =
    normalizedBlueprint?.difficulty ?? request.difficulty ?? "standard";
  const format: QuestionFormat = normalizedBlueprint?.format ?? request.format;
  const totalMarks =
    normalizedBlueprint?.totalMarks ??
    request.totalMarks ??
    (format === "mcq" ? 1 : 6);
  const seed =
    normalizedBlueprint?.seed !== undefined &&
    Number.isInteger(normalizedBlueprint.seed)
      ? normalizedBlueprint.seed
      : request.seed !== undefined && Number.isInteger(request.seed)
        ? request.seed
        : Math.floor(Date.now() % 1_000_000_000);

  const effectiveConceptId = normalizedBlueprint?.conceptId ?? request.conceptId;
  let pool = buildCandidateSlicePool(
    effectiveSyllabus,
    format,
    resolvedLevel,
    domainSchemas,
    effectiveConceptId?.trim() && effectiveDomain
      ? { conceptId: effectiveConceptId.trim(), domain: effectiveDomain }
      : undefined,
  );

  if (effectiveDomain) {
    pool = pool.filter((s) => s.domain === effectiveDomain);
  }
  if (effectiveConceptId?.trim()) {
    const targetConcept = normalizeQuery(effectiveConceptId);
    pool = pool.filter((s) => normalizeQuery(s.conceptId) === targetConcept);
  }
  const effectiveTopicQuery =
    request.topicId?.trim() || normalizedBlueprint?.targetNodeIds[0];
  if (effectiveTopicQuery) {
    const topicFiltered = pool.filter((s) =>
      sliceMatchesTopicQuery(s, effectiveTopicQuery),
    );
    if (topicFiltered.length > 0 || !normalizedBlueprint) {
      pool = topicFiltered;
    }
  }

  if (pool.length === 0) {
    const hints: string[] = [
      `No valid crosswalk slice found for syllabus="${effectiveSyllabus}"`,
      resolvedLevel ? `level="${resolvedLevel}"` : undefined,
      effectiveTopicQuery ? `topic="${effectiveTopicQuery}"` : undefined,
      effectiveDomain ? `domain="${effectiveDomain}"` : undefined,
      effectiveConceptId ? `concept="${effectiveConceptId}"` : undefined,
      `format="${format}"`,
    ].filter((x): x is string => Boolean(x));

    const availableTopics = catalogue.topics
      .map((t) => `${t.id} (${t.code}: ${t.title})`)
      .slice(0, 6)
      .join(", ");
    throw new Error(
      `${hints.join(", ")}. Run with --list-topics --syllabus ${effectiveSyllabus} to inspect valid topics & domains (e.g. ${availableTopics}).`,
    );
  }

  const idx = Math.abs(seed) % pool.length;
  const chosen = pool[idx];
  const contextSlug =
    LIVE_CONTEXT_THEMES[Math.abs(seed) % LIVE_CONTEXT_THEMES.length];
  const templateArchetype = `live-${chosen.conceptId}-${contextSlug}-v1`;

  const syllabusTag: SyllabusTag = {
    syllabus: chosen.syllabus,
    level: chosen.level,
    topicId: chosen.topicId,
    subtopicId: chosen.subtopicId,
  };

  const itemId =
    request.itemId?.trim() ||
    `live-${chosen.syllabus}-${chosen.domain}-${format}-${Math.abs(seed)}`;

  const alignment = checkSyllabusAlignment({
    id: itemId,
    syllabi: [syllabusTag],
    conceptId: chosen.conceptId,
    domain: chosen.domain,
    format,
    totalMarks,
  });

  if (!alignment.aligned) {
    const details = alignment.issues.map((i) => `${i.code}: ${i.message}`).join("; ");
    throw new Error(
      `Resolved slice "${itemId}" failed syllabus alignment: ${details}`,
    );
  }

  let explicitValidatedShortlist: string[] | undefined;
  if (request.shortlistedKinds && request.shortlistedKinds.length > 0) {
    const conceptAllowed = getAllowedScenarioKindsForConcept(chosen.conceptId);
    const validForSlice = Array.from(
      new Set(
        request.shortlistedKinds
          .map((k) => k.trim())
          .filter((k) => {
            const ks = domainSchemas.domains[chosen.domain]?.kinds[k];
            if (!k || !ks) {
              return false;
            }
            if (
              format === "structured" &&
              !ks.verifiedQuantities.some((vq) => vq.type === "number")
            ) {
              return false;
            }
            if (conceptAllowed && !conceptAllowed.has(k)) {
              return false;
            }
            return isScenarioKindAllowedOnSyllabus(k, chosen.syllabus);
          }),
      ),
    ).slice(0, 4);

    if (validForSlice.length === 0) {
      throw new Error(
        `None of request.shortlistedKinds [${request.shortlistedKinds.join(", ")}] are valid for concept="${chosen.conceptId}" domain="${chosen.domain}" on syllabus="${chosen.syllabus}"`,
      );
    }
    explicitValidatedShortlist = validForSlice;
  }

  const synchronizedBlueprint: CoachQuestionBlueprint | undefined =
    normalizedBlueprint
      ? explicitValidatedShortlist
        ? {
            ...normalizedBlueprint,
            shortlistedKinds: explicitValidatedShortlist,
            avoidKinds: (normalizedBlueprint.avoidKinds ?? []).filter(
              (k) => !explicitValidatedShortlist.includes(k),
            ),
          }
        : normalizedBlueprint
      : undefined;

  const resolvedShortlist: string[] | undefined =
    explicitValidatedShortlist ??
    (synchronizedBlueprint
      ? synchronizedBlueprint.shortlistedKinds
      : request.useShortlistedSchemas
        ? shortlistCandidateKindsForSlice({
            syllabus: chosen.syllabus,
            domain: chosen.domain,
            conceptId: chosen.conceptId,
            format,
            maxKinds: 3,
            seed,
            domainSchemas,
          })
        : undefined);

  return {
    itemId,
    syllabus: chosen.syllabus,
    level: chosen.level,
    topicId: chosen.topicId,
    subtopicId: chosen.subtopicId,
    topicCode: chosen.topicCode,
    topicTitle: chosen.topicTitle,
    subtopicCode: chosen.subtopicCode,
    subtopicTitle: chosen.subtopicTitle,
    conceptId: chosen.conceptId,
    conceptTitle: chosen.conceptTitle,
    domain: chosen.domain,
    visualFamily: chosen.visualFamily,
    templateArchetype: synchronizedBlueprint
      ? `coach-${chosen.conceptId}-${synchronizedBlueprint.rotationMove}-${Math.abs(seed) % 997}`
      : templateArchetype,
    format,
    difficulty,
    totalMarks,
    seed,
    gravityConventionMs2:
      chosen.syllabus === "ib" ||
      chosen.syllabus === "ap1" ||
      chosen.syllabus === "ap2"
        ? 9.8
        : 9.81,
    syllabi: [syllabusTag],
    ...(synchronizedBlueprint ? { coachBlueprint: synchronizedBlueprint } : {}),
    ...(resolvedShortlist ? { shortlistedKinds: resolvedShortlist } : {}),
  };
}

/**
 * Lists all generatable topics, subtopics, levels, and physics domains for one
 * or all three syllabi (used by `--list-topics`).
 */
export function listAvailableTopics(
  syllabus?: SyllabusId,
): TopicListingEntry[] {
  const targetSyllabi: readonly SyllabusId[] = syllabus
    ? [syllabus]
    : SYLLABUS_IDS;

  const entries: TopicListingEntry[] = [];

  for (const syl of targetSyllabi) {
    const catalogue = getSyllabusCatalogue(syl);
    const slices = getGeneratableSlices({
      syllabus: syl,
      includeOptionTopics: true,
      includeSecondarySubtopics: true,
    });

    const domainsByTopic = new Map<string, Set<PhysicsDomainId>>();
    const conceptsBySubtopic = new Map<string, Set<string>>();

    for (const s of slices) {
      const dom = s.visualFamily as PhysicsDomainId;
      if (!domainsByTopic.has(s.topicId)) {
        domainsByTopic.set(s.topicId, new Set());
      }
      domainsByTopic.get(s.topicId)!.add(dom);
      if (PURE_CALCULATION_ELIGIBLE_CONCEPTS.has(s.conceptId)) {
        domainsByTopic.get(s.topicId)!.add("pure-calculation");
      }

      if (!conceptsBySubtopic.has(s.subtopicId)) {
        conceptsBySubtopic.set(s.subtopicId, new Set());
      }
      conceptsBySubtopic.get(s.subtopicId)!.add(s.conceptId);
    }

    for (const topic of catalogue.topics) {
      const topicDomains = [...(domainsByTopic.get(topic.id) ?? [])].sort();
      entries.push({
        syllabus: syl,
        topicId: topic.id,
        topicCode: topic.code,
        topicTitle: topic.title,
        levels: [...topic.levelsCovered],
        domains: topicDomains,
        subtopics: topic.subtopics.map((sub) => ({
          subtopicId: sub.id,
          subtopicCode: sub.code,
          subtopicTitle: sub.title,
          levels: [...sub.levelsCovered],
          concepts: [...(conceptsBySubtopic.get(sub.id) ?? [])].sort(),
        })),
      });
    }
  }

  return entries;
}
