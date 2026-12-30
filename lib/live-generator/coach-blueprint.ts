import { QWEN_HARNESS_SYSTEM_PROMPT } from "@/lib/bank-pipeline/distillation-trace";
import { hasDomainAdapter } from "@/lib/bank-pipeline/domain-registry";
import {
  PhysicsDomainId,
  QuestionDifficulty,
  QuestionFormat,
  SyllabusId,
} from "@/lib/bank-pipeline/types";
import {
  getAllowedScenarioKindsForConcept,
  getAllowedSyllabiForSpecKind,
} from "@/lib/benchmark/syllabus-alignment-checker";
import {
  getCrosswalkEntry,
  getGeneratableSlices,
  getSyllabusCatalogue,
  getTopicById,
  SYLLABUS_IDS,
  SyllabusLevel,
  SubtopicSpec,
} from "@/lib/constants/syllabi";
import {
  DomainToolSchemasDocument,
  ScenarioFieldSchema,
  ScenarioKindSchema,
  VerifiedQuantitySchema,
} from "@/scripts/bank-generation/export-domain-schemas";

export const COACH_QUESTION_BLUEPRINT_SCHEMA_VERSION =
  "sixthphysics-coach-blueprint/1.0.0" as const;

export const COACH_PAPER_BLUEPRINT_SCHEMA_VERSION =
  "sixthphysics-coach-paper-blueprint/1.0.0" as const;

export const EXAM_ROTATION_MOVES = [
  "forward_calc",
  "inverse_unknown",
  "ratio_mcq",
  "show_that",
  "graph_linearization",
  "error_assumption",
  "qualitative_explain",
  "synoptic",
] as const;

export type ExamRotationMove = (typeof EXAM_ROTATION_MOVES)[number];

/** Accepts Track C alias move names (`direct_canonical`, `synoptic_2topic`) and normalizes to canonical `ExamRotationMove`. */
export type ExamRotationMoveInput =
  | ExamRotationMove
  | "direct_canonical"
  | "synoptic_2topic";

export interface CoachBoardConventionsSummary {
  gMs2: 9.8 | 9.81;
  kelvinOffset: 273 | 273.15 | 273.2;
  firstLawSign: string;
  sigFigs: number;
  excludedTopics: string[];
}

export interface CoachDiversityState {
  avoidKinds: string[];
  avoidArchetypes: string[];
  avoidOpeningPhrases: string[];
  usedParameterBuckets?: string[];
}

export interface CoachQuestionBlueprint {
  schemaVersion?: typeof COACH_QUESTION_BLUEPRINT_SCHEMA_VERSION;
  slotId: string;
  slotIndex?: number;
  totalSlots?: number;
  paperId?: string;
  syllabus: SyllabusId;
  level: string;
  paperSection?: string;
  targetNodeIds: string[];
  conceptId: string;
  domain: PhysicsDomainId;
  format: QuestionFormat;
  totalMarks: number;
  difficulty: QuestionDifficulty;
  rotationMove: ExamRotationMove;
  commandWords: string[];
  shortlistedKinds: string[];
  avoidKinds?: string[];
  avoidArchetypes?: string[];
  avoidOpeningPhrases?: string[];
  diversityState?: CoachDiversityState;
  requireQualitativePart?: boolean;
  requireShowThatPart?: boolean;
  boundedContextHint?: string;
  synopticSecondaryNodeIds?: string[];
  boardConventions?: CoachBoardConventionsSummary;
  seed?: number;
}

/** Flexible input accepting either canonical or Track-C alias keys (`board`/`syllabus`, `candidateKinds`/`shortlistedKinds`, `marks`/`totalMarks`). */
export interface CoachQuestionBlueprintInput {
  schemaVersion?: string;
  slotId?: string;
  slotIndex?: number;
  totalSlots?: number;
  paperId?: string;
  syllabus?: SyllabusId;
  board?: SyllabusId;
  level?: string;
  paperSection?: string;
  paperProfile?: string;
  targetNodeIds: readonly string[];
  conceptId?: string;
  domain?: PhysicsDomainId;
  format: QuestionFormat;
  totalMarks?: number;
  marks?: number;
  difficulty?: QuestionDifficulty;
  rotationMove?: ExamRotationMoveInput;
  commandWords?: readonly string[];
  requiredCommandWords?: readonly string[];
  shortlistedKinds?: readonly string[];
  candidateKinds?: readonly string[];
  avoidKinds?: readonly string[];
  avoidArchetypes?: readonly string[];
  avoidOpeningPhrases?: readonly string[];
  diversityState?: Partial<CoachDiversityState>;
  requireQualitativePart?: boolean;
  requiresQualitativePart?: boolean;
  requireShowThatPart?: boolean;
  requiresShowThat?: boolean;
  boundedContextHint?: string;
  apparatusContext?: string;
  synopticSecondaryNodeIds?: readonly string[];
  secondaryNodeIds?: readonly string[];
  seed?: number;
}

export interface CoachPaperBlueprint {
  schemaVersion: typeof COACH_PAPER_BLUEPRINT_SCHEMA_VERSION;
  paperId: string;
  syllabus: SyllabusId;
  level: string;
  paperStyle: string;
  learnerDiagnosticSummary?: string;
  weakNodeIds: string[];
  focusTopicIds: string[];
  targetQuestionCount: number;
  targetTotalMarks: number;
  durationMinutes: number;
  slots: CoachQuestionBlueprint[];
}

export interface PersonalizedPaperPlanningRequest {
  paperId?: string;
  syllabus: SyllabusId;
  level?: string;
  paperStyle?: string;
  learnerDiagnosticSummary?: string;
  weakNodeIds: readonly string[];
  focusTopicIds?: readonly string[];
  questionCount?: number;
  mcqCount?: number;
  structuredCount?: number;
  durationMinutes?: number;
  seed?: number;
}

export interface CoachBlueprintAdherenceResult {
  adherent: boolean;
  issues: string[];
}

const BOARD_CONVENTIONS_MAP: Readonly<
  Record<SyllabusId, CoachBoardConventionsSummary>
> = {
  ib: {
    gMs2: 9.8,
    kelvinOffset: 273,
    firstLawSign: "Q = ΔU + W (+W = work done BY gas)",
    sigFigs: 3,
    excludedTopics: [
      "farad-capacitance",
      "thin-lens-1-over-f",
      "quarks-feynman-diagrams",
    ],
  },
  alevel: {
    gMs2: 9.81,
    kelvinOffset: 273,
    firstLawSign: "AQA Option 3.11 Q = ΔU + W (+W = work done BY gas)",
    sigFigs: 3,
    excludedTopics: ["greenhouse-albedo-balance", "compton-wavelength-shift"],
  },
  ncuk: {
    gMs2: 9.81,
    kelvinOffset: 273.2,
    firstLawSign: "ΔU = ΔQ + ΔW (+ΔW = work done ON gas)",
    sigFigs: 3,
    excludedTopics: [
      "thin-lenses",
      "carnot-cycle",
      "adiabatic-pv-gamma",
      "moment-of-inertia",
      "special-relativity",
    ],
  },
  caie: {
    gMs2: 9.81,
    kelvinOffset: 273.15,
    firstLawSign: "ΔU = q + W (+W = work done ON system)",
    sigFigs: 3,
    excludedTopics: [
      "transformers-turns-ratio",
      "snell-refraction-thin-lenses",
      "rigid-body-moment-of-inertia",
      "special-relativity",
    ],
  },
  "edexcel-ial": {
    gMs2: 9.81,
    kelvinOffset: 273,
    firstLawSign: "Excluded (qualitative internal energy KE + PE only in WPH15)",
    sigFigs: 3,
    excludedTopics: [
      "thin-lenses",
      "ac-rms-transformers",
      "first-law-pv-cycles",
      "worst-fit-error-bars",
      "rigid-body-moment-of-inertia",
      "special-relativity-equations",
    ],
  },
  ap1: {
    gMs2: 9.8,
    kelvinOffset: 273,
    firstLawSign: "Not in AP Physics 1 (assessed in AP Physics 2 Unit 9)",
    sigFigs: 3,
    excludedTopics: [
      "young-modulus-stress-strain",
      "stokes-viscous-drag",
      "thermodynamics",
      "electricity-magnetism",
      "optics-modern-physics",
    ],
  },
  ap2: {
    gMs2: 9.8,
    kelvinOffset: 273,
    firstLawSign: "ΔU = Q + W (W = -PΔV, +W = work done ON gas)",
    sigFigs: 3,
    excludedTopics: [
      "fluids-hydrostatics-bernoulli-moved-to-ap1-unit-8",
      "special-relativity",
      "quarks-standard-model",
    ],
  },
};

const BOUNDED_EVERYDAY_CONTEXTS: Readonly<
  Record<PhysicsDomainId, readonly string[]>
> = {
  mechanics: [
    "air-track-glider-light-gates",
    "conveyor-parcel-ramp",
    "water-supply-pipe-constriction",
    "harbor-crane-counterweight-beam",
    "bicycle-braking-on-incline",
  ],
  graphs: [
    "benchtop- vernier-and-stopwatch-table",
    "false-origin-pressure-temperature-plot",
    "wire-extension-error-bar-graph",
    "light-gate-freefall-linearized-plot",
  ],
  thermal: [
    "insulated-foam-cup-metal-cylinder",
    "immersion-heater-phase-change-beaker",
    "sealed-gas-syringe-water-bath",
    "weather-balloon-altitude-expansion",
  ],
  circuits: [
    "ntc-thermistor-incubator-divider",
    "battery-pack-internal-resistance-test",
    "copper-heating-coil-resistivity-bench",
    "twin-lamp-parallel-switch-network",
  ],
  fields: [
    "parallel-deflection-plates-electron-beam",
    "charged-oil-droplet-suspension-chamber",
    "twin-point-charge-equipotential-grid",
  ],
  waves: [
    "ripple-tank-two-source-interference",
    "stretched-steel-string-vibration-generator",
    "laser-diffraction-grating-optical-bench",
    "open-and-closed-acoustic-pipe-resonance",
  ],
  "optics-shm": [
    "perspex-block-ray-box-refraction",
    "step-index-glass-optical-fibre",
    "vertical-helical-spring-oscillator",
    "simple-pendulum-small-angle-timing",
  ],
  "grav-astro": [
    "low-earth-observation-satellite-orbit",
    "banked-velodrome-cycling-track",
    "binary-star-blackbody-spectrum",
  ],
  "em-induction": [
    "capacitor-rc-discharge-data-logger",
    "search-coil-ac-solenoid-flux-linkage",
    "bicycle-dynamo-rotating-coil",
    "crossed-field-ion-velocity-selector",
  ],
  "quantum-nuclear": [
    "vacuum-photocell-stopping-potential-circuit",
    "hydrogen-discharge-tube-spectrometer",
    "geiger-muller-aluminium-absorber-bench",
    "medical-isotope-half-life-activity-curve",
  ],
  "pure-calculation": [
    "metrology-micrometer-density-check",
    "electric-hoist-motor-efficiency-test",
    "pump-hydrostatic-head-pressure",
  ],
};

const DEFAULT_COMMAND_WORDS_BY_MOVE: Readonly<
  Record<ExamRotationMove, readonly string[]>
> = {
  forward_calc: ["Calculate", "Determine"],
  inverse_unknown: ["Determine", "Calculate"],
  ratio_mcq: ["Determine", "Deduce"],
  show_that: ["Show that", "Hence calculate"],
  graph_linearization: ["Determine", "Calculate", "State"],
  error_assumption: ["State", "Explain", "Determine"],
  qualitative_explain: ["Explain", "State"],
  synoptic: ["Show that", "Calculate", "Explain"],
};

export function normalizeRotationMove(
  move?: ExamRotationMoveInput,
  format: QuestionFormat = "structured",
): ExamRotationMove {
  if (!move) {
    return format === "mcq" ? "forward_calc" : "forward_calc";
  }
  if (move === "direct_canonical") return "forward_calc";
  if (move === "synoptic_2topic") return "synoptic";
  if ((EXAM_ROTATION_MOVES as readonly string[]).includes(move)) {
    return move as ExamRotationMove;
  }
  return "forward_calc";
}

export function getBoardConventionsSummary(
  syllabus: SyllabusId,
): CoachBoardConventionsSummary {
  return BOARD_CONVENTIONS_MAP[syllabus];
}

export function buildBoardConventionPromptClause(
  syllabus: SyllabusId,
): string {
  switch (syllabus) {
    case "ib":
      return (
        "IB Physics 2025 uses g = 9.8 m s^-2, T/K = T/°C + 273, First Law Q = ΔU + W (+W = work done BY gas), " +
        "and excludes retired IB 2016 topics (farad capacitance, 1/f thin-lens equation, quarks/Feynman diagrams, and HL-only quantities on SL prompts)."
      );
    case "ncuk":
      return (
        "NCUK IFY Physics (IFYPH005) uses g = 9.81 m s^-2, T/K = θ/°C + 273.2, First Law ΔU = ΔQ + ΔW (+ΔW = work done ON gas), " +
        "4 s.f. intermediate working rounded to 3 s.f. final answers with mandatory SI units, and excludes thin lenses, Carnot/adiabatic PV^γ cycles, moment of inertia, and special relativity."
      );
    case "alevel":
      return (
        "UK A-Level Physics uses g = 9.81 m s^-2, T/K = T/°C + 273, and AQA Option 3.11 First Law Q = ΔU + W (+W = work done BY gas)."
      );
    case "caie":
      return (
        "Cambridge International AS & A Level Physics (CAIE 9702) uses g = 9.81 m s^-2 (never 9.8 or 10), T/K = T/°C + 273.15, " +
        "First Law ΔU = q + W (+W = work done ON system), and excludes transformers, Snell refraction/thin lenses, and rigid-body moment of inertia."
      );
    case "edexcel-ial":
      return (
        "Pearson Edexcel IAL Physics (WPH11–WPH16) uses g = 9.81 m s^-2, T/K = T/°C + 273, and IAS/IA2 unit boundaries."
      );
    case "ap1":
      return (
        "College Board AP Physics 1 (Fall 2024 CED Units 1–8) uses g = 9.8 m s^-2, includes Unit 8 Fluids (density, hydrostatics, continuity A1*v1 = A2*v2, Bernoulli), " +
        "and is strictly algebra-based (Hooke's law only; excludes Young modulus, Stokes viscous drag, thermodynamics, E&M, optics, and modern physics)."
      );
    case "ap2":
      return (
        "College Board AP Physics 2 (Fall 2024 CED Units 9–15) uses g = 9.8 m s^-2, First Law ΔU = Q + W (W = -PΔV, +W = work done ON gas), " +
        "and excludes Fluids (moved to AP Physics 1 Unit 8)."
      );
  }
}

function normalizeNodeToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Resolves flexible syllabus node identifiers (e.g. `"ncuk-ac3-3"`, `"AC3.3"`,
 * `"ncuk-ac3"`, `"AC3"`, `"A.2"`, `"WPH11"`, `"9702-19"`, or a `conceptId`)
 * into matched `SubtopicSpec` nodes for `syllabus`.
 */
export function resolveSyllabusSubtopicsForNodeQuery(
  syllabus: SyllabusId,
  nodeQuery: string,
  level?: string,
): SubtopicSpec[] {
  const catalogue = getSyllabusCatalogue(syllabus);
  const rawTrim = nodeQuery.trim();
  if (!rawTrim) return [];
  const norm = normalizeNodeToken(rawTrim);
  const lower = rawTrim.toLowerCase();

  const matches: SubtopicSpec[] = [];
  for (const topic of catalogue.topics) {
    const topicCodePrefix = topic.code.split("/")[0].trim().toLowerCase();
    const topicMatched =
      topic.id.toLowerCase() === lower ||
      normalizeNodeToken(topic.id) === norm ||
      topic.code.toLowerCase() === lower ||
      normalizeNodeToken(topicCodePrefix) === norm ||
      normalizeNodeToken(topic.code) === norm;

    for (const sub of topic.subtopics) {
      if (
        level &&
        level !== "all" &&
        !sub.levelsCovered.some((l) => l.toLowerCase() === level.toLowerCase())
      ) {
        continue;
      }
      const subCodePrefix = sub.code.split("/")[0].trim().toLowerCase();
      const subMatched =
        topicMatched ||
        sub.id.toLowerCase() === lower ||
        normalizeNodeToken(sub.id) === norm ||
        sub.code.toLowerCase() === lower ||
        normalizeNodeToken(subCodePrefix) === norm ||
        normalizeNodeToken(sub.code) === norm ||
        sub.id.toLowerCase().endsWith(`-${norm}`) ||
        sub.canonicalConcepts.some(
          (cid) => cid.toLowerCase() === lower || normalizeNodeToken(cid) === norm,
        );
      if (subMatched) {
        matches.push(sub);
      }
    }
  }
  return matches;
}

function isKindAllowedForSyllabus(
  kind: string,
  syllabus: SyllabusId,
): boolean {
  const allowedSyllabi = getAllowedSyllabiForSpecKind(kind);
  if (!allowedSyllabi) {
    return true;
  }
  return allowedSyllabi.includes(syllabus);
}

function scoreKindForRotationMove(
  kind: string,
  move: ExamRotationMove,
): number {
  const k = kind.toLowerCase();
  const isGraphOrPrac =
    k.includes("graph") ||
    k.includes("linear") ||
    k.includes("worst-fit") ||
    k.includes("false-origin") ||
    k.includes("uncertainty") ||
    k.includes("prac") ||
    k.includes("eda") ||
    k.includes("p3-p5") ||
    k.includes("paper1b");
  const isQualitative =
    k.includes("conceptual") ||
    k.includes("lor") ||
    k.includes("classification") ||
    k.includes("assumptions");
  const isSynoptic = k.includes("10m") || k.includes("synoptic");

  switch (move) {
    case "graph_linearization":
      return isGraphOrPrac ? 30 : 5;
    case "error_assumption":
      return isGraphOrPrac ? 28 : 8;
    case "qualitative_explain":
      return isQualitative ? 30 : 10;
    case "synoptic":
      return isSynoptic ? 35 : !isQualitative ? 12 : 4;
    case "show_that":
    case "inverse_unknown":
    case "forward_calc":
    case "ratio_mcq":
      return !isQualitative ? 20 : 4;
  }
}

/**
 * Selects 1–4 syllabus-legal, concept-aligned candidate `scenarioSpec.kind`
 * schemas for a single generation turn, obeying `avoidKinds` when alternatives
 * exist.
 */
export function shortlistCandidateKindsForSlice(params: {
  syllabus: SyllabusId;
  domain: PhysicsDomainId;
  conceptId: string;
  rotationMove?: ExamRotationMoveInput;
  preferredKinds?: readonly string[];
  avoidKinds?: readonly string[];
  maxKinds?: number;
  seed?: number;
  domainSchemas?: DomainToolSchemasDocument;
}): string[] {
  const maxKinds = Math.min(4, Math.max(1, Math.trunc(params.maxKinds ?? 3)));
  const move = normalizeRotationMove(params.rotationMove);
  const avoidSet = new Set((params.avoidKinds ?? []).map((k) => k.trim()));
  const preferred = (params.preferredKinds ?? [])
    .map((k) => k.trim())
    .filter(Boolean);

  const supportedInDomain = params.domainSchemas
    ? params.domainSchemas.domains[params.domain]?.supportedScenarioKinds ?? []
    : [];

  const conceptAllowed = getAllowedScenarioKindsForConcept(params.conceptId);

  const legalInDomain = supportedInDomain.filter((kind) =>
    isKindAllowedForSyllabus(kind, params.syllabus),
  );

  let conceptMatched = conceptAllowed
    ? legalInDomain.filter((k) => conceptAllowed.has(k))
    : [...legalInDomain];

  if (conceptMatched.length === 0) {
    conceptMatched = [...legalInDomain];
  }

  const nonAvoided = conceptMatched.filter((k) => !avoidSet.has(k));
  const candidatePool = nonAvoided.length > 0 ? nonAvoided : conceptMatched;

  const seedOffset = Math.abs(Math.trunc(params.seed ?? 0));
  const scored = candidatePool.map((kind, idx) => {
    const prefIdx = preferred.indexOf(kind);
    const prefBonus = prefIdx >= 0 ? 100 - prefIdx * 5 : 0;
    const moveScore = scoreKindForRotationMove(kind, move);
    const tieBreak = ((idx + seedOffset) % 17) * 0.01;
    return { kind, score: prefBonus + moveScore + tieBreak };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxKinds).map((s) => s.kind);
}

function formatFieldCompact(f: ScenarioFieldSchema): string {
  const extras: string[] = [];
  if (f.unit) extras.push(f.unit);
  if (f.bounds) extras.push(f.bounds);
  if (f.enumValues && f.enumValues.length > 0) {
    extras.push(`enum=${f.enumValues.map((v) => `'${v}'`).join("|")}`);
  }
  if (f.notes) extras.push(f.notes);
  return `${f.name}: ${f.type}${extras.length > 0 ? ` (${extras.join("; ")})` : ""}`;
}

function formatVerifiedCompact(v: VerifiedQuantitySchema): string {
  return `${v.key}${v.conditional ? "?" : ""}${v.unit ? `[${v.unit}]` : ""}`;
}

/**
 * Builds a compact prompt summary containing ONLY the 1–4 shortlisted
 * `ScenarioKindSchema` definitions (~300–900 tokens instead of 3,000–6,500 tokens).
 */
export function buildShortlistedDomainPromptSummary(
  domain: PhysicsDomainId,
  shortlistedKinds: readonly string[],
  domainSchemas: DomainToolSchemasDocument,
): string {
  const domEntry = domainSchemas.domains[domain];
  if (!domEntry) {
    return "";
  }

  const chosenSchemas: ScenarioKindSchema[] = [];
  for (const kind of shortlistedKinds) {
    const found = domEntry.kinds[kind];
    if (found) {
      chosenSchemas.push(found);
    }
  }

  if (chosenSchemas.length === 0) {
    const fallbackFirst = domEntry.supportedScenarioKinds[0];
    if (fallbackFirst && domEntry.kinds[fallbackFirst]) {
      chosenSchemas.push(domEntry.kinds[fallbackFirst]);
    }
  }

  const lines: string[] = [
    `Domain "${domain}" (visualFamily="${domEntry.visualFamily}") shortlisted candidate scenarioSpec.kind schemas (${chosenSchemas.length} of ${domEntry.supportedScenarioKinds.length}):`,
  ];

  for (const k of chosenSchemas) {
    const req =
      k.requiredFields.length > 0
        ? k.requiredFields.map(formatFieldCompact).join(", ")
        : "none";
    const opt =
      k.optionalFields.length > 0
        ? ` | optional: ${k.optionalFields.map(formatFieldCompact).join(", ")}`
        : "";
    const cons =
      k.physicalConstraints.length > 0
        ? ` | constraints: ${k.physicalConstraints.join("; ")}`
        : "";
    const vq = k.verifiedQuantities.map(formatVerifiedCompact).join(", ");
    lines.push(
      `- kind='${k.kind}': ${k.summary} | required: ${req}${opt}${cons} | verifiedQuantities: [${vq}]`,
    );
  }

  return lines.join("\n");
}

/**
 * Builds the shortlisted system prompt for Coach Blueprint conditioned requests
 * (cutting system prompt tokens by ~65%–85% while enforcing exact board conventions).
 */
export function buildCoachShortlistedSystemPrompt(params: {
  domain: PhysicsDomainId;
  syllabus: SyllabusId;
  format: QuestionFormat;
  shortlistedKinds: readonly string[];
  domainSchemas: DomainToolSchemasDocument;
  baseSystemPrompt?: string;
}): string {
  const base = params.baseSystemPrompt ?? QWEN_HARNESS_SYSTEM_PROMPT;
  const shortlistedSummary = buildShortlistedDomainPromptSummary(
    params.domain,
    params.shortlistedKinds,
    params.domainSchemas,
  );
  const step2FormatLine =
    params.format === "mcq"
      ? 'Step 2 MCQ JSON format: {"format":"mcq","difficulty":"...","stem":"...","options":[{"label":"A","text":"...","isCorrect":true},{"label":"B","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"C","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"D","text":"...","isCorrect":false,"distractorRationale":"..."}],"correctOptionIndex":0,"workedSolution":"...","markScheme":[{"code":"A1","criterion":"...","marks":1}],"totalMarks":1}\n'
      : 'Step 2 Structured JSON format: {"format":"structured","difficulty":"...","stem":"...","parts":[{"partId":"a","prompt":"...","marks":2,"expectedAnswer":"..."}],"workedSolution":"...","markScheme":[{"code":"M1","criterion":"...","marks":1},{"code":"A1","criterion":"...","marks":1}],"totalMarks":2}\n';

  const contractBlock =
    "\n\n--- SHORTLISTED CANDIDATE SCHEMAS & COACH BLUEPRINT CONTRACT ---\n" +
    `${shortlistedSummary}\n` +
    `Step 1 JSON format: {"action":"solve_and_render_scenario","domain":"${params.domain}","scenarioSpec":{"kind":"..."},"hiddenQuantities":["..."],"questionPlan":{"targetSummary":"..."}}\n` +
    step2FormatLine +
    "Strict rules: Output raw JSON object only (no markdown fences). " +
    "Select scenarioSpec.kind strictly from shortlistedKinds and never from avoidKinds. " +
    "Honor rotationMove, commandWords, boundedContextHint (realistic everyday/lab apparatus, zero sci-fi), and avoidOpeningPhrases. " +
    `${buildBoardConventionPromptClause(params.syllabus)} ` +
    "Every numerical answer and workedSolution must match formattedQuantities3sf to 3 significant figures, sum markScheme marks to totalMarks, and never leak hiddenQuantities in the stem.";

  return base.trimEnd() + contractBlock;
}

/**
 * Normalizes a flexible `CoachQuestionBlueprintInput` into a validated
 * canonical `CoachQuestionBlueprint` aligned with `coach_blueprint.schema.json`.
 */
export function normalizeCoachQuestionBlueprint(
  input: CoachQuestionBlueprintInput,
  domainSchemas: DomainToolSchemasDocument,
): CoachQuestionBlueprint {
  const syllabus = input.syllabus ?? input.board;
  if (!syllabus || !(SYLLABUS_IDS as readonly string[]).includes(syllabus)) {
    throw new Error(
      `CoachQuestionBlueprint requires a valid syllabus (${SYLLABUS_IDS.join(", ")})`,
    );
  }

  const catalogue = getSyllabusCatalogue(syllabus);
  let level = input.level?.trim() || catalogue.levels[0];
  const matchedLvl = catalogue.levels.find(
    (l) => l.toLowerCase() === level.toLowerCase(),
  );
  if (matchedLvl) {
    level = matchedLvl;
  }

  const format: QuestionFormat = input.format;
  const difficulty: QuestionDifficulty = input.difficulty ?? "standard";
  const rotationMove = normalizeRotationMove(input.rotationMove, format);

  const rawTargets = (input.targetNodeIds ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawTargets.length === 0) {
    throw new Error(
      "CoachQuestionBlueprint requires non-empty targetNodeIds",
    );
  }

  const resolvedSubtopics: SubtopicSpec[] = [];
  for (const q of rawTargets) {
    for (const sub of resolveSyllabusSubtopicsForNodeQuery(syllabus, q, level)) {
      if (!resolvedSubtopics.some((s) => s.id === sub.id)) {
        resolvedSubtopics.push(sub);
      }
    }
  }

  const normalizedNodeIds =
    resolvedSubtopics.length > 0
      ? resolvedSubtopics.map((s) => s.id)
      : rawTargets;

  let conceptId = input.conceptId?.trim() ?? "";
  let domain = input.domain;

  if (!conceptId || !domain) {
    const candidateSlices = getGeneratableSlices({
      syllabus,
      level: level as SyllabusLevel,
      format,
      includeOptionTopics: true,
      includeSecondarySubtopics: true,
    });
    const subSet = new Set(resolvedSubtopics.map((s) => s.id));
    const filtered = candidateSlices.filter((sl) => {
      if (conceptId && sl.conceptId !== conceptId) return false;
      if (domain && sl.visualFamily !== domain) return false;
      if (subSet.size > 0 && !subSet.has(sl.subtopicId)) return false;
      return hasDomainAdapter(sl.visualFamily);
    });
    const fallbackPool =
      filtered.length > 0
        ? filtered
        : candidateSlices.filter((sl) => hasDomainAdapter(sl.visualFamily));
    if (fallbackPool.length === 0) {
      throw new Error(
        `No generatable slice found for CoachQuestionBlueprint on syllabus="${syllabus}" level="${level}" format="${format}"`,
      );
    }
    const pick =
      fallbackPool[Math.abs(Math.trunc(input.seed ?? 0)) % fallbackPool.length];
    if (!conceptId) conceptId = pick.conceptId;
    if (!domain) domain = pick.visualFamily as PhysicsDomainId;
  }

  const avoidKinds = [
    ...(input.avoidKinds ?? []),
    ...(input.diversityState?.avoidKinds ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  const avoidArchetypes = [
    ...(input.avoidArchetypes ?? []),
    ...(input.diversityState?.avoidArchetypes ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  const avoidOpeningPhrases = [
    ...(input.avoidOpeningPhrases ?? []),
    ...(input.diversityState?.avoidOpeningPhrases ?? []),
  ]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const explicitShortlist = (
    input.shortlistedKinds ??
    input.candidateKinds ??
    []
  )
    .map((k) => k.trim())
    .filter(
      (k) =>
        Boolean(k) &&
        Boolean(domainSchemas.domains[domain!]?.kinds[k]) &&
        isKindAllowedForSyllabus(k, syllabus),
    );

  const shortlistedKinds =
    explicitShortlist.length > 0
      ? explicitShortlist.slice(0, 4)
      : shortlistCandidateKindsForSlice({
          syllabus,
          domain: domain!,
          conceptId,
          rotationMove,
          avoidKinds,
          maxKinds: 3,
          seed: input.seed,
          domainSchemas,
        });

  const commandWordsRaw = (
    input.commandWords ??
    input.requiredCommandWords ??
    DEFAULT_COMMAND_WORDS_BY_MOVE[rotationMove]
  )
    .map((w) => w.trim())
    .filter(Boolean);
  const commandWords =
    commandWordsRaw.length > 0
      ? commandWordsRaw
      : [...DEFAULT_COMMAND_WORDS_BY_MOVE[rotationMove]];

  const requireShowThatPart =
    input.requireShowThatPart ??
    input.requiresShowThat ??
    (format === "structured" && rotationMove === "show_that");
  const requireQualitativePart =
    input.requireQualitativePart ??
    input.requiresQualitativePart ??
    (format === "structured" &&
      (rotationMove === "qualitative_explain" ||
        rotationMove === "error_assumption" ||
        rotationMove === "synoptic"));

  const totalMarks =
    input.totalMarks ??
    input.marks ??
    (format === "mcq" ? 1 : rotationMove === "synoptic" ? 8 : 6);

  const contextsForDomain = BOUNDED_EVERYDAY_CONTEXTS[domain!];
  const boundedContextHint =
    input.boundedContextHint?.trim() ||
    input.apparatusContext?.trim() ||
    contextsForDomain[
      Math.abs(Math.trunc(input.seed ?? 0)) % contextsForDomain.length
    ];

  const secondary = (
    input.synopticSecondaryNodeIds ??
    input.secondaryNodeIds ??
    []
  )
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    schemaVersion: COACH_QUESTION_BLUEPRINT_SCHEMA_VERSION,
    slotId: input.slotId?.trim() || `slot-${input.slotIndex ?? 1}`,
    ...(input.slotIndex !== undefined ? { slotIndex: input.slotIndex } : {}),
    ...(input.totalSlots !== undefined ? { totalSlots: input.totalSlots } : {}),
    ...(input.paperId ? { paperId: input.paperId } : {}),
    syllabus,
    level,
    ...(input.paperSection || input.paperProfile
      ? { paperSection: input.paperSection ?? input.paperProfile }
      : {}),
    targetNodeIds: normalizedNodeIds,
    conceptId,
    domain: domain!,
    format,
    totalMarks,
    difficulty,
    rotationMove,
    commandWords,
    shortlistedKinds,
    avoidKinds,
    avoidArchetypes,
    avoidOpeningPhrases,
    diversityState: {
      avoidKinds,
      avoidArchetypes,
      avoidOpeningPhrases,
      ...(input.diversityState?.usedParameterBuckets
        ? { usedParameterBuckets: input.diversityState.usedParameterBuckets }
        : {}),
    },
    requireQualitativePart,
    requireShowThatPart,
    boundedContextHint,
    ...(secondary.length > 0 ? { synopticSecondaryNodeIds: secondary } : {}),
    boardConventions: getBoardConventionsSummary(syllabus),
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
  };
}

export function extractOpeningPhrase5Gram(stem: string): string {
  return stem
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(" ");
}

/**
 * Deterministically verifies whether Step 1 & Step 2 outputs adhere to the
 * active `CoachQuestionBlueprint` constraints (`shortlistedKinds`, `avoidKinds`,
 * `avoidOpeningPhrases`, `requireShowThatPart`, `requireQualitativePart`).
 */
export function checkCoachBlueprintAdherence(params: {
  blueprint: CoachQuestionBlueprint;
  scenarioSpec?: Record<string, unknown>;
  stem?: string;
  parts?: ReadonlyArray<{
    prompt: string;
    targetMode?: "quantitative" | "qualitative";
  }>;
}): CoachBlueprintAdherenceResult {
  const issues: string[] = [];
  const bp = params.blueprint;

  if (params.scenarioSpec) {
    const kind =
      typeof params.scenarioSpec.kind === "string"
        ? params.scenarioSpec.kind.trim()
        : "";
    if (bp.avoidKinds && bp.avoidKinds.includes(kind)) {
      issues.push(
        `coach-avoid-kind-violated: scenarioSpec.kind "${kind}" is in avoidKinds [${bp.avoidKinds.join(", ")}]`,
      );
    }
    if (
      bp.shortlistedKinds.length > 0 &&
      !bp.shortlistedKinds.includes(kind)
    ) {
      issues.push(
        `coach-shortlist-violated: scenarioSpec.kind "${kind}" is outside shortlistedKinds [${bp.shortlistedKinds.join(", ")}]`,
      );
    }
  }

  if (typeof params.stem === "string" && params.stem.trim()) {
    const opening = extractOpeningPhrase5Gram(params.stem);
    for (const forbidden of bp.avoidOpeningPhrases ?? []) {
      const normForbidden = extractOpeningPhrase5Gram(forbidden);
      if (normForbidden && opening.startsWith(normForbidden)) {
        issues.push(
          `coach-opening-phrase-collision: stem starts with avoided opening phrase "${normForbidden}"`,
        );
        break;
      }
    }
  }

  if (bp.format === "structured" && Array.isArray(params.parts)) {
    const joinedPrompts = params.parts.map((p) => p.prompt).join(" \n ");
    if (bp.requireShowThatPart) {
      if (!/\b(show\s+that|prove\s+that|demonstrate\s+that|verify\s+that)\b/i.test(joinedPrompts)) {
        issues.push(
          'coach-missing-show-that-part: blueprint requires a "Show that..." part in structured parts[].prompt',
        );
      }
    }
    if (bp.requireQualitativePart) {
      const hasQual =
        params.parts.some((p) => p.targetMode === "qualitative") ||
        /\b(explain|state|describe|discuss|justify|suggest|comment\s+on|account\s+for)\b/i.test(
          joinedPrompts,
        );
      if (!hasQual) {
        issues.push(
          "coach-missing-qualitative-part: blueprint requires at least one qualitative explanation/state part",
        );
      }
    }
  }

  return {
    adherent: issues.length === 0,
    issues,
  };
}

/**
 * Plans a complete multi-slot `CoachPaperBlueprint` targeting a student's weak
 * syllabus nodes (e.g. NCUK `AC3.3` + shaky `AC3`) in authentic board section
 * geometry with non-repeating `shortlistedKinds`, `ExamRotationMove`s, and
 * rolling `avoidKinds` / `avoidOpeningPhrases` slots.
 */
export function planPersonalizedCoachPaperBlueprint(
  request: PersonalizedPaperPlanningRequest,
  domainSchemas: DomainToolSchemasDocument,
): CoachPaperBlueprint {
  if (!(SYLLABUS_IDS as readonly string[]).includes(request.syllabus)) {
    throw new Error(`Unsupported syllabus "${String(request.syllabus)}"`);
  }
  if (!request.weakNodeIds || request.weakNodeIds.length === 0) {
    throw new Error(
      "planPersonalizedCoachPaperBlueprint requires at least one weakNodeId",
    );
  }

  const catalogue = getSyllabusCatalogue(request.syllabus);
  const baseSeed = Math.abs(Math.trunc(request.seed ?? 20260420));

  // Resolve weak subtopics and focus sibling subtopics
  const weakSubtopics: SubtopicSpec[] = [];
  for (const w of request.weakNodeIds) {
    for (const sub of resolveSyllabusSubtopicsForNodeQuery(
      request.syllabus,
      w,
      request.level,
    )) {
      if (!weakSubtopics.some((s) => s.id === sub.id)) {
        weakSubtopics.push(sub);
      }
    }
  }

  const inferredLevel =
    request.level?.trim() ||
    (weakSubtopics[0]?.level ?? catalogue.levels[0]);

  const parentTopicIds = new Set<string>();
  for (const sub of weakSubtopics) {
    const parent = catalogue.topics.find((t) =>
      t.subtopics.some((st) => st.id === sub.id),
    );
    if (parent) parentTopicIds.add(parent.id);
  }
  for (const ft of request.focusTopicIds ?? []) {
    for (const sub of resolveSyllabusSubtopicsForNodeQuery(
      request.syllabus,
      ft,
      inferredLevel,
    )) {
      const parent = catalogue.topics.find((t) =>
        t.subtopics.some((st) => st.id === sub.id),
      );
      if (parent) parentTopicIds.add(parent.id);
    }
  }

  const focusSiblingSubtopics: SubtopicSpec[] = [];
  for (const tid of parentTopicIds) {
    const topic = getTopicById(tid);
    if (!topic) continue;
    for (const sub of topic.subtopics) {
      if (
        sub.levelsCovered.includes(inferredLevel as SyllabusLevel) &&
        !weakSubtopics.some((w) => w.id === sub.id)
      ) {
        focusSiblingSubtopics.push(sub);
      }
    }
  }

  const otherBridgeSubtopics = catalogue.topics
    .flatMap((t) => t.subtopics)
    .filter(
      (sub) =>
        sub.levelsCovered.includes(inferredLevel as SyllabusLevel) &&
        !weakSubtopics.some((w) => w.id === sub.id) &&
        !focusSiblingSubtopics.some((f) => f.id === sub.id),
    );

  const totalQuestions = Math.max(
    1,
    Math.trunc(request.questionCount ?? 10),
  );
  const mcqCount =
    request.mcqCount !== undefined
      ? Math.max(0, Math.min(totalQuestions, Math.trunc(request.mcqCount)))
      : Math.max(0, Math.round(totalQuestions * 0.4));
  const structuredCount =
    request.structuredCount !== undefined
      ? Math.max(0, Math.trunc(request.structuredCount))
      : Math.max(0, totalQuestions - mcqCount);
  const effectiveTotal = mcqCount + structuredCount;

  const mcqRotationCycle: readonly ExamRotationMove[] = [
    "ratio_mcq",
    "inverse_unknown",
    "qualitative_explain",
    "forward_calc",
    "error_assumption",
  ];
  const structuredRotationCycle: readonly ExamRotationMove[] = [
    "qualitative_explain",
    "error_assumption",
    "show_that",
    "graph_linearization",
    "inverse_unknown",
    "synoptic",
  ];

  const allSlices = getGeneratableSlices({
    syllabus: request.syllabus,
    level: inferredLevel as SyllabusLevel,
    includeOptionTopics: true,
    includeSecondarySubtopics: true,
  }).filter((s) => hasDomainAdapter(s.visualFamily));

  const rollingAvoidKinds: string[] = [];
  const rollingAvoidArchetypes: string[] = [];
  const slots: CoachQuestionBlueprint[] = [];

  const paperId =
    request.paperId?.trim() ||
    `coach-${request.syllabus}-personalized-${baseSeed}`;

  for (let idx = 0; idx < effectiveTotal; idx += 1) {
    const isMcq = idx < mcqCount;
    const format: QuestionFormat = isMcq ? "mcq" : "structured";
    const structIdx = idx - mcqCount;
    const isFinalSynopticSlot =
      !isMcq && effectiveTotal >= 4 && idx === effectiveTotal - 1;

    const rotationMove: ExamRotationMove = isMcq
      ? mcqRotationCycle[idx % mcqRotationCycle.length]
      : isFinalSynopticSlot
        ? "synoptic"
        : structuredRotationCycle[structIdx % structuredRotationCycle.length];

    const difficulty: QuestionDifficulty = isMcq
      ? idx === 0
        ? "foundation"
        : idx === mcqCount - 1 && mcqCount >= 3
          ? "higher"
          : "standard"
      : isFinalSynopticSlot
        ? "higher"
        : structIdx === 0
          ? "foundation"
          : "standard";

    // Target allocation: ~50% weak nodes, ~35% focus sibling nodes, ~15% practical/synoptic bridge
    let targetBucket: SubtopicSpec[];
    if (
      weakSubtopics.length > 0 &&
      (idx % 2 === 0 || isFinalSynopticSlot || focusSiblingSubtopics.length === 0)
    ) {
      targetBucket = weakSubtopics;
    } else if (focusSiblingSubtopics.length > 0) {
      targetBucket = focusSiblingSubtopics;
    } else {
      targetBucket =
        weakSubtopics.length > 0 ? weakSubtopics : otherBridgeSubtopics;
    }

    const chosenSub =
      targetBucket[(baseSeed + idx) % Math.max(1, targetBucket.length)];
    const matchingSlices = allSlices.filter(
      (sl) =>
        sl.format === format &&
        (chosenSub ? sl.subtopicId === chosenSub.id : true),
    );
    const slicePool =
      matchingSlices.length > 0
        ? matchingSlices
        : allSlices.filter((sl) => sl.format === format);

    // Pick a slice that still has at least one non-avoided scenarioSpec.kind if possible
    let chosenSlice = slicePool[(baseSeed + idx * 7) % slicePool.length];
    for (let offset = 0; offset < slicePool.length; offset += 1) {
      const candidate = slicePool[(baseSeed + idx * 7 + offset) % slicePool.length];
      const domain = candidate.visualFamily as PhysicsDomainId;
      const kinds = shortlistCandidateKindsForSlice({
        syllabus: request.syllabus,
        domain,
        conceptId: candidate.conceptId,
        rotationMove,
        avoidKinds: rollingAvoidKinds,
        maxKinds: 3,
        seed: baseSeed + idx,
        domainSchemas,
      });
      if (kinds.some((k) => !rollingAvoidKinds.includes(k))) {
        chosenSlice = candidate;
        break;
      }
    }

    const slotDomain = chosenSlice.visualFamily as PhysicsDomainId;
    const slotShortlist = shortlistCandidateKindsForSlice({
      syllabus: request.syllabus,
      domain: slotDomain,
      conceptId: chosenSlice.conceptId,
      rotationMove,
      avoidKinds: rollingAvoidKinds,
      maxKinds: 3,
      seed: baseSeed + idx * 13,
      domainSchemas,
    });

    const slotMarks = isMcq
      ? 1
      : isFinalSynopticSlot
        ? request.syllabus === "ncuk"
          ? 10
          : 8
        : structIdx < 2
          ? 4
          : 6;

    const paperSection = isMcq
      ? "Section A — Multiple Choice"
      : isFinalSynopticSlot
        ? "Section C — Synoptic Extended Response"
        : "Section B — Structured Questions";

    const synopticSecondaryNodeIds: string[] = [];
    if (isFinalSynopticSlot) {
      const cw = getCrosswalkEntry(chosenSlice.conceptId);
      const bridgeSub =
        focusSiblingSubtopics[0] ?? otherBridgeSubtopics[0];
      if (bridgeSub && bridgeSub.id !== chosenSlice.subtopicId) {
        synopticSecondaryNodeIds.push(bridgeSub.id);
      } else if (cw && otherBridgeSubtopics[0]) {
        synopticSecondaryNodeIds.push(otherBridgeSubtopics[0].id);
      }
    }

    const normalizedSlot = normalizeCoachQuestionBlueprint(
      {
        slotId: `q${String(idx + 1).padStart(2, "0")}`,
        slotIndex: idx + 1,
        totalSlots: effectiveTotal,
        paperId,
        syllabus: request.syllabus,
        level: inferredLevel,
        paperSection,
        targetNodeIds: [chosenSlice.subtopicId],
        conceptId: chosenSlice.conceptId,
        domain: slotDomain,
        format,
        totalMarks: slotMarks,
        difficulty,
        rotationMove,
        shortlistedKinds: slotShortlist,
        avoidKinds: [...rollingAvoidKinds],
        avoidArchetypes: [...rollingAvoidArchetypes],
        synopticSecondaryNodeIds,
        seed: baseSeed + (idx + 1) * 101,
      },
      domainSchemas,
    );

    slots.push(normalizedSlot);
    if (normalizedSlot.shortlistedKinds[0]) {
      rollingAvoidKinds.push(normalizedSlot.shortlistedKinds[0]);
    }
    rollingAvoidArchetypes.push(
      `coach-${normalizedSlot.conceptId}-${normalizedSlot.rotationMove}`,
    );
  }

  const targetTotalMarks = slots.reduce((sum, s) => sum + s.totalMarks, 0);
  const durationMinutes =
    request.durationMinutes ??
    Math.max(15, Math.round(targetTotalMarks * 1.5));

  return {
    schemaVersion: COACH_PAPER_BLUEPRINT_SCHEMA_VERSION,
    paperId,
    syllabus: request.syllabus,
    level: inferredLevel,
    paperStyle:
      request.paperStyle?.trim() ||
      `${request.syllabus}-${inferredLevel.toLowerCase()}-personalized`,
    ...(request.learnerDiagnosticSummary
      ? { learnerDiagnosticSummary: request.learnerDiagnosticSummary }
      : {}),
    weakNodeIds:
      weakSubtopics.length > 0
        ? weakSubtopics.map((s) => s.id)
        : [...request.weakNodeIds],
    focusTopicIds: [...parentTopicIds],
    targetQuestionCount: slots.length,
    targetTotalMarks,
    durationMinutes,
    slots,
  };
}
