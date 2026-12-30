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
  isScenarioKindAllowedOnSyllabus,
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
  syllabus: SyllabusId;
  level: SyllabusLevel;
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
  requireQualitativePart?: boolean;
  requireShowThatPart?: boolean;
  boundedContextHint?: string;
  synopticSecondaryNodeIds?: string[];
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
  level: SyllabusLevel;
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
    "benchtop-vernier-and-stopwatch-table",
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
): ExamRotationMove {
  if (!move) {
    return "forward_calc";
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
  const strippedNorm = norm.replace(
    /^(?:aqa|ocr-a|ocr-b|ocr|edexcel-ial|edexcel|caie-9702|9702|caie|ib-2025|ib|ncuk-ify|ncuk|ap1|ap2)-/,
    "",
  );
  const caieTopicPadded = /^\d{1,2}$/.test(strippedNorm)
    ? `t${strippedNorm.padStart(2, "0")}`
    : "";
  const lower = rawTrim.toLowerCase();

  const matches: SubtopicSpec[] = [];
  for (const topic of catalogue.topics) {
    const topicCodePrefix = topic.code.split(/[/(]/)[0].trim().toLowerCase();
    const normTopicId = normalizeNodeToken(topic.id);
    const normTopicCode = normalizeNodeToken(topic.code);
    const topicMatched =
      topic.id.toLowerCase() === lower ||
      normTopicId === norm ||
      topic.code.toLowerCase() === lower ||
      normalizeNodeToken(topicCodePrefix) === norm ||
      normTopicCode === norm ||
      (strippedNorm.length >= 2 &&
        (normTopicCode === strippedNorm ||
          normalizeNodeToken(topicCodePrefix) === strippedNorm));

    for (const sub of topic.subtopics) {
      if (
        level &&
        level !== "all" &&
        !sub.levelsCovered.some((l) => l.toLowerCase() === level.toLowerCase())
      ) {
        continue;
      }
      const subCodePrefix = sub.code.split(/[/(]/)[0].trim().toLowerCase();
      const normSubId = normalizeNodeToken(sub.id);
      const normSubCode = normalizeNodeToken(sub.code);
      const subMatched =
        topicMatched ||
        sub.id.toLowerCase() === lower ||
        normSubId === norm ||
        sub.code.toLowerCase() === lower ||
        normalizeNodeToken(subCodePrefix) === norm ||
        normSubCode === norm ||
        sub.id.toLowerCase().endsWith(`-${norm}`) ||
        (caieTopicPadded.length > 0 &&
          (normSubId.includes(`-${caieTopicPadded}-`) ||
            normSubId.endsWith(`-${caieTopicPadded}`))) ||
        (strippedNorm.length >= 2 &&
          (normSubCode === strippedNorm ||
            normalizeNodeToken(subCodePrefix) === strippedNorm ||
            normSubId.includes(`-${strippedNorm}-`))) ||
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
  return isScenarioKindAllowedOnSyllabus(kind, syllabus);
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
  format?: QuestionFormat;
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

  const domSchema = params.domainSchemas?.domains[params.domain];
  const supportedInDomain = domSchema?.supportedScenarioKinds ?? [];

  const conceptAllowed = getAllowedScenarioKindsForConcept(params.conceptId);

  const legalInDomain = supportedInDomain.filter((kind) => {
    if (!isKindAllowedForSyllabus(kind, params.syllabus)) {
      return false;
    }
    // Structured package-gate requires >= 1 numeric verifiedQuantity targetQuantityKey
    if (params.format === "structured" && domSchema?.kinds[kind]) {
      const hasNumericOutput = domSchema.kinds[kind].verifiedQuantities.some(
        (vq) => vq.type === "number",
      );
      if (!hasNumericOutput) {
        return false;
      }
    }
    return true;
  });

  const conceptMatched = conceptAllowed
    ? legalInDomain.filter((k) => conceptAllowed.has(k))
    : [...legalInDomain];

  if (conceptMatched.length === 0) {
    return [];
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

const FALLBACK_DOMAIN_SEARCH_ORDER: readonly PhysicsDomainId[] = [
  "mechanics",
  "thermal",
  "circuits",
  "fields",
  "em-induction",
  "waves",
  "optics-shm",
  "grav-astro",
  "quantum-nuclear",
  "graphs",
  "pure-calculation",
];

/**
 * Resolves a domain and 1–4 shortlisted `scenarioSpec.kind` schemas that are
 * simultaneously syllabus-legal AND concept-aligned (`CONCEPT_ALLOWED_SCENARIO_KINDS`),
 * seamlessly routing cross-domain concepts (e.g. `si-units-dimensional-analysis` ->
 * `pure-calculation`, `capacitor-networks-energy` -> `em-induction`, or NCUK/CAIE
 * `fluid-drag-buoyancy` -> `pure-calculation`/`thermal`) when a subtopic's
 * nominal `visualFamily` holds zero legal solver kinds for that board.
 */
export function resolveLegalDomainAndShortlistForConcept(params: {
  syllabus: SyllabusId;
  conceptId: string;
  format?: QuestionFormat;
  preferredDomain?: PhysicsDomainId;
  lockDomain?: boolean;
  rotationMove?: ExamRotationMoveInput;
  preferredKinds?: readonly string[];
  avoidKinds?: readonly string[];
  maxKinds?: number;
  seed?: number;
  domainSchemas: DomainToolSchemasDocument;
}): { domain: PhysicsDomainId; shortlistedKinds: string[] } | null {
  const avoidSet = new Set((params.avoidKinds ?? []).map((k) => k.trim()));
  const domainsToTry: PhysicsDomainId[] =
    params.lockDomain && params.preferredDomain
      ? [params.preferredDomain]
      : [
          ...(params.preferredDomain ? [params.preferredDomain] : []),
          ...FALLBACK_DOMAIN_SEARCH_ORDER.filter(
            (d) => d !== params.preferredDomain,
          ),
        ];

  let firstLegalFallback: {
    domain: PhysicsDomainId;
    shortlistedKinds: string[];
  } | null = null;

  for (const dom of domainsToTry) {
    if (!hasDomainAdapter(dom)) continue;
    const kinds = shortlistCandidateKindsForSlice({
      syllabus: params.syllabus,
      domain: dom,
      conceptId: params.conceptId,
      format: params.format,
      rotationMove: params.rotationMove,
      preferredKinds: params.preferredKinds,
      avoidKinds: params.avoidKinds,
      maxKinds: params.maxKinds,
      seed: params.seed,
      domainSchemas: params.domainSchemas,
    });
    if (kinds.length === 0) continue;
    if (!firstLegalFallback) {
      firstLegalFallback = { domain: dom, shortlistedKinds: kinds };
    }
    if (kinds.some((k) => !avoidSet.has(k))) {
      return { domain: dom, shortlistedKinds: kinds };
    }
  }

  return firstLegalFallback;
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

function dedupeNonEmpty(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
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
  let level: SyllabusLevel = catalogue.levels[0];
  if (input.level && input.level.trim() && input.level.trim().toLowerCase() !== "all") {
    const matchedLvl = catalogue.levels.find(
      (l) => l.toLowerCase() === input.level!.trim().toLowerCase(),
    );
    if (!matchedLvl) {
      throw new Error(
        `Invalid level "${input.level}" for syllabus "${syllabus}". Allowed: ${catalogue.levels.join(", ")}`,
      );
    }
    level = matchedLvl;
  }

  const format: QuestionFormat = input.format;
  if (format !== "mcq" && format !== "structured") {
    throw new Error(`Invalid format "${String(format)}" (expected "mcq" or "structured")`);
  }
  const difficulty: QuestionDifficulty = input.difficulty ?? "standard";
  if (
    difficulty !== "foundation" &&
    difficulty !== "standard" &&
    difficulty !== "higher"
  ) {
    throw new Error(
      `Invalid difficulty "${String(difficulty)}" (expected "foundation", "standard", or "higher")`,
    );
  }
  const rotationMove = normalizeRotationMove(input.rotationMove);

  const rawMarks = input.totalMarks ?? input.marks;
  let totalMarks: number;
  if (rawMarks !== undefined) {
    if (typeof rawMarks !== "number" || !Number.isInteger(rawMarks)) {
      throw new RangeError(
        `CoachQuestionBlueprint totalMarks must be an integer (received ${String(rawMarks)})`,
      );
    }
    if (format === "mcq" && rawMarks !== 1) {
      throw new RangeError(
        `CoachQuestionBlueprint MCQ totalMarks must equal 1 (received ${rawMarks})`,
      );
    }
    if (format === "structured" && (rawMarks < 2 || rawMarks > 25)) {
      throw new RangeError(
        `CoachQuestionBlueprint structured totalMarks must lie in [2, 25] (received ${rawMarks})`,
      );
    }
    totalMarks = rawMarks;
  } else {
    totalMarks = format === "mcq" ? 1 : rotationMove === "synoptic" ? 8 : 6;
  }

  let normalizedSeed: number | undefined;
  if (input.seed !== undefined) {
    if (typeof input.seed !== "number" || !Number.isFinite(input.seed) || !Number.isInteger(input.seed)) {
      throw new RangeError(
        `CoachQuestionBlueprint seed must be a finite integer (received ${String(input.seed)})`,
      );
    }
    normalizedSeed = input.seed;
  }

  const rawTargets = dedupeNonEmpty(input.targetNodeIds ?? []);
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

  const explicitConceptTargets = rawTargets
    .map((q) => q.trim())
    .filter((q) => Boolean(getCrosswalkEntry(q)));
  if (resolvedSubtopics.length === 0) {
    throw new Error(
      `None of targetNodeIds [${rawTargets.join(", ")}] matched any covered subtopic or concept in syllabus="${syllabus}" at level="${level}"`,
    );
  }
  if (
    resolvedSubtopics.length > 0 &&
    !resolvedSubtopics.some((sub) => sub.questionFormats.includes(format))
  ) {
    throw new Error(
      `Target subtopic(s) [${resolvedSubtopics.map((s) => s.id).join(", ")}] on syllabus="${syllabus}" level="${level}" do not support format="${format}"`,
    );
  }

  const normalizedNodeIds = dedupeNonEmpty(
    resolvedSubtopics.length > 0
      ? resolvedSubtopics.map((s) => s.id)
      : rawTargets,
  );

  const isConceptCoveredByResolvedSubtopics = (cid: string): boolean => {
    const cwMap = getCrosswalkEntry(cid)?.mappings[syllabus];
    const cwIncludedAtLevel =
      Boolean(cwMap?.included) &&
      (cwMap?.levels as readonly string[] | undefined)?.includes(level) === true;
    return resolvedSubtopics.some(
      (sub) =>
        (sub.canonicalConcepts as readonly string[]).includes(cid) ||
        (cwIncludedAtLevel &&
          (cwMap?.subtopicIds as readonly string[] | undefined)?.includes(
            sub.id,
          ) === true),
    );
  };

  const callerLockedDomain = input.domain !== undefined;
  if (explicitConceptTargets.length > 0) {
    const uncoveredTargets = explicitConceptTargets.filter(
      (cid) => !isConceptCoveredByResolvedSubtopics(cid),
    );
    if (uncoveredTargets.length > 0) {
      throw new Error(
        `Target concept(s) [${uncoveredTargets.join(", ")}] are excluded or not covered in syllabus="${syllabus}" at level="${level}"`,
      );
    }
  }
  let conceptId = input.conceptId?.trim() ?? "";
  if (!conceptId && explicitConceptTargets.length > 0) {
    conceptId = explicitConceptTargets[0];
  }
  if (conceptId && !isConceptCoveredByResolvedSubtopics(conceptId)) {
    throw new Error(
      `conceptId="${conceptId}" is excluded or not covered by targetNodeIds [${normalizedNodeIds.join(", ")}] on syllabus="${syllabus}" at level="${level}"`,
    );
  }
  let domain = input.domain;

  if (!conceptId || !domain) {
    const candidateSlices = getGeneratableSlices({
      syllabus,
      level,
      format,
      includeOptionTopics: true,
      includeSecondarySubtopics: true,
    });
    const subSet = new Set(resolvedSubtopics.map((s) => s.id));
    const filtered = candidateSlices.filter((sl) => {
      if (conceptId && sl.conceptId !== conceptId) return false;
      if (callerLockedDomain && domain) {
        const hasKindsInLockedDom =
          shortlistCandidateKindsForSlice({
            syllabus,
            domain,
            conceptId: sl.conceptId,
            format,
            maxKinds: 1,
            domainSchemas,
          }).length > 0;
        if (!hasKindsInLockedDom) return false;
      }
      if (subSet.size > 0 && !subSet.has(sl.subtopicId)) return false;
      return (
        resolveLegalDomainAndShortlistForConcept({
          syllabus,
          conceptId: sl.conceptId,
          format,
          preferredDomain: sl.visualFamily as PhysicsDomainId,
          domainSchemas,
        }) !== null
      );
    });

    if (subSet.size > 0 && filtered.length === 0) {
      throw new Error(
        `No valid generatable slice found for targetNodeIds [${normalizedNodeIds.join(", ")}] with format="${format}"${conceptId ? ` conceptId="${conceptId}"` : ""}${domain ? ` domain="${domain}"` : ""} on syllabus="${syllabus}" level="${level}"`,
      );
    }

    const fallbackPool =
      filtered.length > 0
        ? filtered
        : candidateSlices.filter(
            (sl) =>
              (!conceptId || sl.conceptId === conceptId) &&
              resolveLegalDomainAndShortlistForConcept({
                syllabus,
                conceptId: sl.conceptId,
                format,
                preferredDomain: domain ?? (sl.visualFamily as PhysicsDomainId),
                lockDomain: callerLockedDomain,
                domainSchemas,
              }) !== null,
          );
    if (fallbackPool.length === 0) {
      throw new Error(
        `No generatable slice found for CoachQuestionBlueprint on syllabus="${syllabus}" level="${level}" format="${format}"`,
      );
    }
    const pick =
      fallbackPool[Math.abs(normalizedSeed ?? 0) % fallbackPool.length];
    if (!conceptId) conceptId = pick.conceptId;
    if (!domain) domain = pick.visualFamily as PhysicsDomainId;
  }

  const rawAvoidKinds = dedupeNonEmpty([
    ...(input.avoidKinds ?? []),
    ...(input.diversityState?.avoidKinds ?? []),
  ]);
  const avoidArchetypes = dedupeNonEmpty([
    ...(input.avoidArchetypes ?? []),
    ...(input.diversityState?.avoidArchetypes ?? []),
  ]);
  const avoidOpeningPhrases = dedupeNonEmpty(
    [
      ...(input.avoidOpeningPhrases ?? []),
      ...(input.diversityState?.avoidOpeningPhrases ?? []),
    ].map((s) => s.trim().toLowerCase()),
  );

  const callerProvidedShortlist =
    (input.shortlistedKinds !== undefined && input.shortlistedKinds.length > 0) ||
    (input.candidateKinds !== undefined && input.candidateKinds.length > 0);
  const conceptAllowed = getAllowedScenarioKindsForConcept(conceptId);

  let shortlistedKinds: string[] = [];
  if (callerProvidedShortlist) {
    const rawExplicit = dedupeNonEmpty(
      input.shortlistedKinds ?? input.candidateKinds ?? [],
    );
    const kindValidForFormat = (dom: PhysicsDomainId, k: string): boolean => {
      const ks = domainSchemas.domains[dom]?.kinds[k];
      if (!ks) return false;
      if (
        format === "structured" &&
        !ks.verifiedQuantities.some((vq) => vq.type === "number")
      ) {
        return false;
      }
      return (
        isKindAllowedForSyllabus(k, syllabus) &&
        (!conceptAllowed || conceptAllowed.has(k))
      );
    };
    let explicitShortlist = rawExplicit.filter((k) =>
      kindValidForFormat(domain!, k),
    );
    if (explicitShortlist.length === 0 && !callerLockedDomain) {
      for (const candidateDom of FALLBACK_DOMAIN_SEARCH_ORDER) {
        const matchedInDom = rawExplicit.filter((k) =>
          kindValidForFormat(candidateDom, k),
        );
        if (matchedInDom.length > 0) {
          domain = candidateDom;
          explicitShortlist = matchedInDom;
          break;
        }
      }
    }
    if (explicitShortlist.length === 0) {
      throw new Error(
        `None of the provided shortlistedKinds are valid for concept="${conceptId}" domain="${domain!}" format="${format}" and syllabus="${syllabus}"`,
      );
    }
    shortlistedKinds = explicitShortlist.slice(0, 4);
  } else {
    const resolvedDomAndKinds = resolveLegalDomainAndShortlistForConcept({
      syllabus,
      conceptId,
      format,
      preferredDomain: domain,
      lockDomain: callerLockedDomain,
      rotationMove,
      avoidKinds: rawAvoidKinds,
      maxKinds: 3,
      seed: normalizedSeed,
      domainSchemas,
    });
    if (!resolvedDomAndKinds || resolvedDomAndKinds.shortlistedKinds.length === 0) {
      throw new Error(
        `No syllabus-legal concept-aligned shortlistedKinds available for domain="${domain!}" concept="${conceptId}" on syllabus="${syllabus}"`,
      );
    }
    domain = resolvedDomAndKinds.domain;
    shortlistedKinds = dedupeNonEmpty(resolvedDomAndKinds.shortlistedKinds).slice(
      0,
      4,
    );
  }

  // Enforce hard invariant: shortlistedKinds and avoidKinds must never contradict each other.
  const shortlistedSet = new Set(shortlistedKinds);
  const avoidKinds = rawAvoidKinds.filter((k) => !shortlistedSet.has(k));

  const commandWordsRaw = dedupeNonEmpty(
    input.commandWords ??
      input.requiredCommandWords ??
      DEFAULT_COMMAND_WORDS_BY_MOVE[rotationMove],
  );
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

  const contextsForDomain = BOUNDED_EVERYDAY_CONTEXTS[domain!];
  const boundedContextHint =
    input.boundedContextHint?.trim() ||
    input.apparatusContext?.trim() ||
    contextsForDomain[
      Math.abs(normalizedSeed ?? 0) % contextsForDomain.length
    ];

  const secondary = dedupeNonEmpty(
    input.synopticSecondaryNodeIds ?? input.secondaryNodeIds ?? [],
  );

  const paperSection = (input.paperSection ?? input.paperProfile)?.trim();

  return {
    schemaVersion: COACH_QUESTION_BLUEPRINT_SCHEMA_VERSION,
    slotId: input.slotId?.trim() || `slot-${input.slotIndex ?? 1}`,
    syllabus,
    level,
    ...(paperSection ? { paperSection } : {}),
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
    requireQualitativePart,
    requireShowThatPart,
    boundedContextHint,
    ...(secondary.length > 0 ? { synopticSecondaryNodeIds: secondary } : {}),
    ...(normalizedSeed !== undefined ? { seed: normalizedSeed } : {}),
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
      if (
        normForbidden &&
        (opening === normForbidden || opening.startsWith(`${normForbidden} `))
      ) {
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
  const cleanedWeakInputs = dedupeNonEmpty(request.weakNodeIds ?? []);
  if (cleanedWeakInputs.length === 0) {
    throw new Error(
      "planPersonalizedCoachPaperBlueprint requires at least one non-empty weakNodeId",
    );
  }

  const catalogue = getSyllabusCatalogue(request.syllabus);
  let requestedLevel: SyllabusLevel | undefined;
  if (request.level && request.level.trim() && request.level.trim().toLowerCase() !== "all") {
    const matchedLvl = catalogue.levels.find(
      (l) => l.toLowerCase() === request.level!.trim().toLowerCase(),
    );
    if (!matchedLvl) {
      throw new Error(
        `Invalid level "${request.level}" for syllabus "${request.syllabus}". Allowed: ${catalogue.levels.join(", ")}`,
      );
    }
    requestedLevel = matchedLvl;
  }

  if (
    request.seed !== undefined &&
    (typeof request.seed !== "number" ||
      !Number.isFinite(request.seed) ||
      !Number.isInteger(request.seed))
  ) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint seed must be a finite integer (received ${String(request.seed)})`,
    );
  }
  const baseSeed = Math.abs(request.seed ?? 20260420);

  // Resolve weak subtopics and focus sibling subtopics
  const weakSubtopics: SubtopicSpec[] = [];
  for (const w of cleanedWeakInputs) {
    for (const sub of resolveSyllabusSubtopicsForNodeQuery(
      request.syllabus,
      w,
      requestedLevel,
    )) {
      if (!weakSubtopics.some((s) => s.id === sub.id)) {
        weakSubtopics.push(sub);
      }
    }
  }

  if (weakSubtopics.length === 0) {
    throw new Error(
      `None of weakNodeIds [${cleanedWeakInputs.join(", ")}] matched any subtopic or concept in syllabus "${request.syllabus}"${requestedLevel ? ` at level "${requestedLevel}"` : ""}`,
    );
  }

  const inferredLevel: SyllabusLevel =
    requestedLevel ?? weakSubtopics[0]?.level ?? catalogue.levels[0];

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
        sub.levelsCovered.includes(inferredLevel) &&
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
        sub.levelsCovered.includes(inferredLevel) &&
        !weakSubtopics.some((w) => w.id === sub.id) &&
        !focusSiblingSubtopics.some((f) => f.id === sub.id),
    );

  if (
    request.questionCount !== undefined &&
    (!Number.isInteger(request.questionCount) ||
      request.questionCount < 1 ||
      request.questionCount > 60)
  ) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint questionCount must be an integer in [1, 60] (received ${String(request.questionCount)})`,
    );
  }
  if (
    request.mcqCount !== undefined &&
    (!Number.isInteger(request.mcqCount) || request.mcqCount < 0 || request.mcqCount > 60)
  ) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint mcqCount must be an integer in [0, 60] (received ${String(request.mcqCount)})`,
    );
  }
  if (
    request.structuredCount !== undefined &&
    (!Number.isInteger(request.structuredCount) ||
      request.structuredCount < 0 ||
      request.structuredCount > 60)
  ) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint structuredCount must be an integer in [0, 60] (received ${String(request.structuredCount)})`,
    );
  }
  if (
    request.durationMinutes !== undefined &&
    (!Number.isInteger(request.durationMinutes) ||
      request.durationMinutes < 5 ||
      request.durationMinutes > 240)
  ) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint durationMinutes must be an integer in [5, 240] (received ${String(request.durationMinutes)})`,
    );
  }

  const totalQuestions = Math.trunc(request.questionCount ?? 10);
  const allSlices = getGeneratableSlices({
    syllabus: request.syllabus,
    level: inferredLevel,
    includeOptionTopics: true,
    includeSecondarySubtopics: true,
  }).filter(
    (s) =>
      resolveLegalDomainAndShortlistForConcept({
        syllabus: request.syllabus,
        conceptId: s.conceptId,
        format: s.format,
        preferredDomain: s.visualFamily as PhysicsDomainId,
        domainSchemas,
      }) !== null,
  );

  const hasMcqSlices = allSlices.some((s) => s.format === "mcq");
  const hasStructuredSlices = allSlices.some((s) => s.format === "structured");

  let mcqCount =
    request.mcqCount !== undefined
      ? request.mcqCount
      : hasMcqSlices
        ? Math.max(0, Math.round(totalQuestions * 0.4))
        : 0;
  let structuredCount =
    request.structuredCount !== undefined
      ? request.structuredCount
      : hasStructuredSlices
        ? Math.max(0, totalQuestions - mcqCount)
        : 0;

  if (!hasMcqSlices && mcqCount > 0 && request.mcqCount === undefined) {
    structuredCount += mcqCount;
    mcqCount = 0;
  }
  if (!hasStructuredSlices && structuredCount > 0 && request.structuredCount === undefined) {
    mcqCount += structuredCount;
    structuredCount = 0;
  }

  const effectiveTotal = mcqCount + structuredCount;
  if (effectiveTotal < 1 || effectiveTotal > 60) {
    throw new RangeError(
      `planPersonalizedCoachPaperBlueprint requires total slots (mcqCount + structuredCount) in [1, 60] (received ${effectiveTotal})`,
    );
  }
  if (mcqCount > 0 && !hasMcqSlices) {
    throw new Error(
      `Syllabus "${request.syllabus}" level "${inferredLevel}" has no MCQ slices`,
    );
  }
  if (structuredCount > 0 && !hasStructuredSlices) {
    throw new Error(
      `Syllabus "${request.syllabus}" level "${inferredLevel}" has no structured slices`,
    );
  }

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

  const rollingAvoidKinds: string[] = [];
  const rollingAvoidArchetypes: string[] = [];
  const slots: CoachQuestionBlueprint[] = [];

  const paperId =
    request.paperId?.trim() ||
    `coach-${request.syllabus}-personalized-${baseSeed}`;

  const weakSubIdSet = new Set(weakSubtopics.map((s) => s.id));
  const focusSubIdSet = new Set([
    ...weakSubtopics.map((s) => s.id),
    ...focusSiblingSubtopics.map((s) => s.id),
  ]);

  // Keep total paper marks <= 200 per coach_blueprint.schema.json
  const maxMarksBudgetForStructured = Math.max(
    structuredCount * 2,
    200 - mcqCount,
  );
  const perStructuredCap =
    structuredCount > 0
      ? Math.max(2, Math.floor(maxMarksBudgetForStructured / structuredCount))
      : 10;

  const findUnexhaustedSlice = (
    pool: typeof allSlices,
    rotationMove: ExamRotationMove,
    idx: number,
  ) => {
    for (let offset = 0; offset < pool.length; offset += 1) {
      const candidate = pool[(baseSeed + idx * 7 + offset) % pool.length];
      const resolved = resolveLegalDomainAndShortlistForConcept({
        syllabus: request.syllabus,
        conceptId: candidate.conceptId,
        format: candidate.format,
        preferredDomain: candidate.visualFamily as PhysicsDomainId,
        rotationMove,
        avoidKinds: rollingAvoidKinds,
        maxKinds: 3,
        seed: baseSeed + idx,
        domainSchemas,
      });
      if (
        resolved &&
        resolved.shortlistedKinds.some((k) => !rollingAvoidKinds.includes(k))
      ) {
        return candidate;
      }
    }
    return undefined;
  };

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
    const formatSlices = allSlices.filter((sl) => sl.format === format);
    const exactSubSlices = formatSlices.filter((sl) =>
      chosenSub ? sl.subtopicId === chosenSub.id : true,
    );
    const weakFormatSlices = formatSlices.filter((sl) =>
      weakSubIdSet.has(sl.subtopicId),
    );
    const focusFormatSlices = formatSlices.filter((sl) =>
      focusSubIdSet.has(sl.subtopicId),
    );

    // Spill over cleanly across exact weak/target subtopic -> weak nodes -> focus sibling nodes -> bridge slices
    // before reusing an already-avoided scenarioSpec.kind!
    const chosenSlice =
      findUnexhaustedSlice(exactSubSlices, rotationMove, idx) ??
      findUnexhaustedSlice(weakFormatSlices, rotationMove, idx) ??
      findUnexhaustedSlice(focusFormatSlices, rotationMove, idx) ??
      findUnexhaustedSlice(formatSlices, rotationMove, idx) ??
      (exactSubSlices.length > 0
        ? exactSubSlices[(baseSeed + idx * 7) % exactSubSlices.length]
        : formatSlices[(baseSeed + idx * 7) % formatSlices.length]);

    const resolvedForSlot = resolveLegalDomainAndShortlistForConcept({
      syllabus: request.syllabus,
      conceptId: chosenSlice.conceptId,
      format,
      preferredDomain: chosenSlice.visualFamily as PhysicsDomainId,
      rotationMove,
      avoidKinds: rollingAvoidKinds,
      maxKinds: 3,
      seed: baseSeed + idx * 13,
      domainSchemas,
    })!;
    const slotDomain = resolvedForSlot.domain;
    const rawShortlist = resolvedForSlot.shortlistedKinds;
    const nonAvoidedShortlist = rawShortlist.filter(
      (k) => !rollingAvoidKinds.includes(k),
    );
    const slotShortlist =
      nonAvoidedShortlist.length > 0 ? nonAvoidedShortlist : rawShortlist;
    const slotAvoidKinds = rollingAvoidKinds.filter(
      (k) => !slotShortlist.includes(k),
    );

    const desiredStructuredMarks = isFinalSynopticSlot
      ? request.syllabus === "ncuk"
        ? 10
        : 8
      : structIdx < 2
        ? 4
        : 6;
    const slotMarks = isMcq
      ? 1
      : Math.max(2, Math.min(perStructuredCap, desiredStructuredMarks));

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
        avoidKinds: slotAvoidKinds,
        avoidArchetypes: [...rollingAvoidArchetypes],
        synopticSecondaryNodeIds,
        seed: baseSeed + (idx + 1) * 101,
      },
      domainSchemas,
    );

    slots.push(normalizedSlot);
    if (
      normalizedSlot.shortlistedKinds[0] &&
      !rollingAvoidKinds.includes(normalizedSlot.shortlistedKinds[0])
    ) {
      rollingAvoidKinds.push(normalizedSlot.shortlistedKinds[0]);
    }
    const nextArch = `coach-${normalizedSlot.conceptId}-${normalizedSlot.rotationMove}`;
    if (!rollingAvoidArchetypes.includes(nextArch)) {
      rollingAvoidArchetypes.push(nextArch);
    }
  }

  const targetTotalMarks = slots.reduce((sum, s) => sum + s.totalMarks, 0);
  const durationMinutes =
    request.durationMinutes ??
    Math.min(240, Math.max(15, Math.round(targetTotalMarks * 1.5)));

  return {
    schemaVersion: COACH_PAPER_BLUEPRINT_SCHEMA_VERSION,
    paperId,
    syllabus: request.syllabus,
    level: inferredLevel,
    paperStyle:
      request.paperStyle?.trim() ||
      `${request.syllabus}-${inferredLevel.toLowerCase()}-personalized`,
    ...(request.learnerDiagnosticSummary?.trim()
      ? { learnerDiagnosticSummary: request.learnerDiagnosticSummary.trim() }
      : {}),
    weakNodeIds: dedupeNonEmpty(weakSubtopics.map((s) => s.id)),
    focusTopicIds: dedupeNonEmpty([...parentTopicIds]),
    targetQuestionCount: slots.length,
    targetTotalMarks,
    durationMinutes,
    slots,
  };
}
