import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  buildFamilyGroupKey,
  buildQwenDistillationTrace,
  buildSourceGroupKey,
  CandidateQuestionInput,
  CandidateQuestionPlan,
  compileBankFromShards,
  computeShingleSet,
  computeStemFingerprint,
  extractNumbersFromPhysicsText,
  FrozenEvaluationManifest,
  generateIbCoreAbToolsCandidates,
  generateIbCoreCdeCandidates,
  generateIbPartialCompleteCandidates,
  getDomainAdapter,
  IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED,
  IB_CORE_CDE_DEFAULT_BASE_SEED,
  IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED,
  ingestCandidatesIntoShard,
  McqOptionItem,
  parseFrozenManifest,
  QuestionStyleTag,
  QwenDistillationTrace,
  readShardRecords,
  RequiredGivenSpec,
  SHARD_RECORD_SCHEMA_VERSION,
  shardAttemptsPath,
  shardJsonlPath,
  SixthPhysicsBankItem,
  SyllabusTag,
  textContainsNumericValue,
  validateQwenDistillationTrace,
  VerifiedShardRecord,
  verifyCandidateWithGate,
} from "../../lib/bank-pipeline";
import { isExcludedFromIbPublicBank } from "../../lib/sixthphysics-web/ib-levels";
import { sanitizePublicItemText } from "../../lib/sixthphysics-web/public-item-sanitizer";
import { buildDeterministicDomainToolSchemas } from "./export-domain-schemas";

export const EXPECTED_FROZEN_MANIFEST_SHA256 =
  "0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67" as const;
export const EXPECTED_VAL_JSONL_SHA256 =
  "a094cab46b48ea1c08300ed172fc13d8660a0a1cc5fe1021e273552d1ac6c846" as const;
export const EXPECTED_TEST_JSONL_SHA256 =
  "fd6888e53f0c98ccd0b5f792e1f6bf223f6067ef400b270dd2cb9463310b1252" as const;

export const DEFAULT_SOURCE_BANK_DIR = "dataset/sixthphysics-bank";
export const DEFAULT_V3_IB_BANK_OUT_DIR = "dataset/sixthphysics-bank-v3-ib";
export const DEFAULT_V3_IB_TIMESTAMP = "2026-11-22T16:00:00.000Z";

export interface IbV3ShardSpec {
  readonly shardId: string;
  readonly baseSeed: number;
  readonly generate: (options: {
    baseSeed: number;
    generatorModel: string;
  }) => CandidateQuestionInput[];
}

/**
 * Wave-2 IB Physics 2025 new shard generators (`23` new plugins, `276` verified
 * items across 3 deterministic shards: `72 + 72 + 132`).
 */
export const IB_V3_SHARD_SPECS: readonly IbV3ShardSpec[] = [
  {
    shardId: "ib-v3-core-ab-tools",
    baseSeed: IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED,
    generate: generateIbCoreAbToolsCandidates,
  },
  {
    shardId: "ib-v3-core-cde",
    baseSeed: IB_CORE_CDE_DEFAULT_BASE_SEED,
    generate: generateIbCoreCdeCandidates,
  },
  {
    shardId: "ib-v3-partial-complete",
    baseSeed: IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED,
    generate: generateIbPartialCompleteCandidates,
  },
];

const IB_EXPERIMENTAL_HINT_RE =
  /\b(?:error bar|worst[- ]fit|micrometer|vernier|uncertainty|percentage uncertainty|fractional uncertainty|precaution|log[- ]linear|lineariz|false[- ]origin|calorimet|internal[- ]resistance[- ]experiment|data[- ]based|paper 1b)\b/i;

export function inferIbQuestionStyle(
  item: Pick<
    SixthPhysicsBankItem,
    "format" | "stem" | "parts" | "totalMarks" | "questionStyle"
  > & {
    templateArchetype?: string;
    targetMode?: "quantitative" | "qualitative";
    scenarioSpec?: Record<string, unknown>;
  },
): QuestionStyleTag {
  if (item.questionStyle) {
    return item.questionStyle;
  }

  const kind = String(item.scenarioSpec?.kind ?? "").toLowerCase();
  const archetype = (item.templateArchetype ?? "").toLowerCase();
  const isExperimental =
    kind.startsWith("al-prac-") ||
    archetype.startsWith("al-prac-") ||
    archetype.includes("paper1b") ||
    IB_EXPERIMENTAL_HINT_RE.test(archetype);

  if (item.format === "mcq") {
    const looksQualitative =
      item.targetMode === "qualitative" ||
      /qualitative|conceptual|definition|assumptions|wave-failure|strong-nuclear-force|brownian|particle-arrangement/i.test(
        archetype,
      );
    if (looksQualitative) {
      if (
        /\b(?:define|definition of|best defines|state what is meant by)\b/i.test(
          item.stem,
        )
      ) {
        return "definition";
      }
      if (isExperimental || IB_EXPERIMENTAL_HINT_RE.test(item.stem)) {
        return "experimental";
      }
      if (/\bsketch\b/i.test(item.stem) || archetype.includes("sketch")) {
        return "sketch";
      }
      return "qualitative";
    }
    if (isExperimental) {
      return "experimental";
    }
    return "calculation";
  }

  const parts = item.parts ?? [];
  const hasQualPart = parts.some((p) => p.targetMode === "qualitative");
  const allQual =
    item.targetMode === "qualitative" ||
    (parts.length > 0 && parts.every((p) => p.targetMode === "qualitative"));
  const firstPrompt = parts[0]?.prompt ?? "";
  const allPrompts = [item.stem, ...parts.map((p) => p.prompt)].join(" ");

  if (allQual) {
    if (isExperimental || IB_EXPERIMENTAL_HINT_RE.test(allPrompts)) {
      return "experimental";
    }
    if (
      /^\s*(?:define|state what is meant by)\b/i.test(firstPrompt) ||
      archetype.includes("definition")
    ) {
      return "definition";
    }
    if (/\bsketch\b/i.test(allPrompts) || archetype.includes("sketch")) {
      return "sketch";
    }
    return "qualitative";
  }

  if (isExperimental) {
    return "experimental";
  }
  if (item.totalMarks >= 8 || hasQualPart) {
    return "mixed-exam";
  }
  if (
    parts.some((p) =>
      /\b(?:show\s+(?:clearly\s+)?that|derive|prove\s+that)\b/i.test(p.prompt),
    )
  ) {
    return "derivation";
  }
  return "calculation";
}

export interface ParsedBuildBankV3IbArgs {
  sourceBankDir: string;
  outDir: string;
  generatorModel: string;
  nearDuplicateThreshold: number;
  allowCustomManifest: boolean;
  help: boolean;
}

export interface BuildBankV3IbOptions {
  readonly shardSpecs?: readonly IbV3ShardSpec[];
  readonly compiledAt?: string;
}

export interface IbTrainRepairCounters {
  totalRepairedRecords: number;
  ghostIbTagsStripped: number;
  retiredIbOnlyTrainOmitted: number;
  fusionReroutedToE5: number;
  tier1CrossTaggedToIb: number;
  textSanitized: number;
  questionStyleBackfilled: number;
}

export interface BuildBankV3IbResult {
  outDir: string;
  sourceShardCount: number;
  sourceItemCount: number;
  heldOutRecordsPreservedUntouched: number;
  trainRepairs: IbTrainRepairCounters;
  newIbItemCount: number;
  totalCompiledItems: number;
  overallPassRate: number;
  zeroContaminationVerified: boolean;
  preservedArtifacts: string[];
  ibShardReports: Array<{
    shardId: string;
    generatedCount: number;
    ingestedCount: number;
  }>;
  splitItemCounts: { train: number; val: number; test: number };
  sha256Receipts: {
    frozenEvalManifest: string;
    valJsonl: string;
    testJsonl: string;
    trainJsonl: string;
    trainV3IbJsonl: string;
    trainV3AlevelPolishJsonl?: string;
    trainV3AlevelJsonl?: string;
    trainV3NcukJsonl?: string;
  };
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function hasHighShingleSimilarity(
  candidateShingles: ReadonlySet<string>,
  pool: readonly ReadonlySet<string>[],
  threshold: number,
): boolean {
  for (const existing of pool) {
    if (candidateShingles.size === 0 && existing.size === 0) {
      if (1 >= threshold) return true;
      continue;
    }
    if (candidateShingles.size === 0 || existing.size === 0) {
      continue;
    }
    const minSize = Math.min(candidateShingles.size, existing.size);
    const maxSize = Math.max(candidateShingles.size, existing.size);
    if (minSize < threshold * maxSize) {
      continue;
    }
    const smaller =
      candidateShingles.size <= existing.size ? candidateShingles : existing;
    const larger =
      candidateShingles.size <= existing.size ? existing : candidateShingles;
    let intersection = 0;
    for (const token of smaller) {
      if (larger.has(token)) {
        intersection += 1;
      }
    }
    const union = candidateShingles.size + existing.size - intersection;
    if (union > 0 && intersection / union >= threshold) {
      return true;
    }
  }
  return false;
}

function extractVisibleSvgText(svgMarkup?: string): string {
  if (!svgMarkup) return "";
  const chunks: string[] = [];
  const re = /<text\b[^>]*>([\s\S]*?)<\/text>/gi;
  let match = re.exec(svgMarkup);
  while (match !== null) {
    const stripped = match[1].replace(/<[^>]+>/g, " ").trim();
    if (stripped) chunks.push(stripped);
    match = re.exec(svgMarkup);
  }
  return chunks.join(" ");
}

function collectRecordText(item: SixthPhysicsBankItem): string {
  return [
    item.stem,
    item.workedSolution,
    ...(item.options ?? []).flatMap((o) => [
      o.text,
      o.distractorRationale ?? "",
    ]),
    ...(item.parts ?? []).flatMap((p) => [
      p.prompt,
      p.expectedAnswer,
      ...p.workingSteps,
    ]),
    ...item.markScheme.map((m) => m.criterion),
    extractVisibleSvgText(item.svgMarkup),
  ].join("\n");
}

const IB_CROSSTAG_DISQUALIFY_RE =
  /\b(?:9\.81|AQA|NCUK|IFYPH005|OCR|Edexcel|WJEC|CIE\s*9702|Required Practical|Paper\s*3[AB]?|RP\d{1,2}|AC[1-8]\.\d|capacitor|capacitance|dielectric\s+polar|RC\s+(?:circuit|discharge|charging|time\s+constant)|semiconductor\s+diode|p-n\s+diode|rectifier|rectification|light[- ]emitting\s+diode|\bLEDs?\b|\bdiode\b(?!\s+laser)|quark|lepton|hadron|baryon|meson|kaon|pion|strangeness|exchange\s+(?:boson|particle)|Feynman|weak\s+(?:nuclear\s+)?(?:force|interaction)|electron\s+capture|Young'?s?\s+modulus|tensile\s+stress|tensile\s+strain|drift\s+velocity|I\s*=\s*nAve|Malus|polari[sz](?:ed|ation|er)|optical\s+fib(?:re|er)|transformer|turns\s+ratio|V_?rms|I_?rms|root[- ]mean[- ]square|\bCOP\b|heat\s+pump|Otto\s+cycle|Diesel\s+cycle|Cosmological\s+Principle|Hubble|Cepheid|Type\s+Ia|absolute\s+magnitude|m\s*-\s*M|Balmer\s+series\s+spectral\s+class|OBAFGKM|piezoelectric|scanning\s+tunnelling|\bSTM\b|quantum\s+tunnelling|X-ray\s+(?:tube|production|bremsstrahlung|attenuation|spectrum)|Heisenberg|banked\s+(?:curve|track|road)|end[- ]correction|overtones?|fundamental\s+(?:frequency|mode|wavelength|resonance|harmonic))\b/i;

const IB_CROSSTAG_WRONG_NOTATION_RE =
  /\bw\s*=\s*(?:\\frac\{\\lambda D\}\{s\}|λD\s*\/\s*s)|\bT\s*=\s*F\s*d\b|\btorque\s+\$?T\$?|\$T\\Delta t\$|\bT\\Delta t\b|\bT\s*=\s*I\\alpha\b|\bT\s*=\s*Iα\b/;

/**
 * Strict item-level purity gate guaranteeing that every Tier-1 cross-tagged
 * `train` item has ZERO `g = 9.81`, ZERO UK/NCUK board wording, ZERO retired
 * 2016 / non-IB topics, and ZERO AQA/NCUK notation clashes (`T` for torque,
 * `w = λD/s`, AQA absolute magnitude `M`-axis, etc.).
 */
export function passesIbCrossTagPurityGate(
  item: SixthPhysicsBankItem,
  scenarioSpec: Record<string, unknown>,
  targetTag: SyllabusTag,
): boolean {
  if (isExcludedFromIbPublicBank({ ...item, scenarioSpec })) {
    return false;
  }

  // Reject any scenarioSpec explicitly pinned to g = 9.81
  for (const [k, v] of Object.entries(scenarioSpec)) {
    if (
      /^(?:g|gravity|gMs2|gravityMs2)$/i.test(k) &&
      typeof v === "number" &&
      Math.abs(v - 9.81) < 0.005
    ) {
      return false;
    }
  }

  const fullText = collectRecordText(item);
  if (IB_CROSSTAG_DISQUALIFY_RE.test(fullText)) {
    return false;
  }
  if (IB_CROSSTAG_WRONG_NOTATION_RE.test(fullText)) {
    return false;
  }

  // Reject HR diagrams that plot absolute magnitude M instead of luminosity L
  if (
    targetTag.subtopicId === "ib-e5-fusion-stars" &&
    /\babsolute magnitude\b|\bM\s*=\s*[-+]?\d|\bapparent magnitude\b/i.test(
      fullText,
    )
  ) {
    return false;
  }

  // Reject exponential damping equations in C.4 (IB 2025 damping is qualitative)
  if (
    targetTag.subtopicId === "ib-c4-standing-waves-resonance" &&
    /e\^\{?-|exp\(-|\blogarithmic decrement\b|\bdamping constant\b/i.test(
      fullText,
    )
  ) {
    return false;
  }

  return true;
}

const STATIC_TIER1_CROSSTAG_MAP: Readonly<Record<string, SyllabusTag>> = {
  // A.4 Rigid body mechanics (HL only)
  "al-opt-eng-moment-inertia-suvat": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a4-rigid-body-mechanics",
  },
  "al-opt-eng-angular-momentum-impulse": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a4-rigid-body-mechanics",
  },
  "couples-torque-and-equilibrium-rules": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a4-rigid-body-mechanics",
  },
  "al-og-eng-nonuniform-angular-graphs": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a4-rigid-body-mechanics",
  },

  // B.1 Thermal energy transfers
  "alloy-density-mass-vs-volume-mix": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "annular-washer-drawn-wire-sphere-density": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "al-a2-continuous-flow-calorimetry": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "al-a2-continuous-flow-calorimetry-struct": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "brownian-motion-smoke-cell-evidence": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "particle-arrangement-states-of-matter": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },

  // B.3 Gas laws
  "al-a2-kinetic-theory-assumptions-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b3-gas-laws",
  },
  "al-a2-kinetic-theory-derivation-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b3-gas-laws",
  },

  // B.5 Current and circuits
  "ncuk-kirchhoff-two-loop-network": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-opposing-series-cells-loop": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-parallel-identical-cells-trap": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-symbolic-and-numeric-resistor-ladder": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-internal-resistance-experiment-10m": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-cuboid-bar-resistivity": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-remelted-redrawn-wire-resistivity": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-two-load-battery-swap": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-appliance-bulb-power-rating": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-charge-current-electron-count": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-component-iv-curve-characteristic": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-iv-gradient-wire-resistivity": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },

  // C.4 Standing waves & qualitative damping/resonance
  "al-cg-stationary-wave-superposition": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c4-standing-waves-resonance",
  },
  "al-a2-damped-oscillation-decay": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c4-standing-waves-resonance",
  },
  "al-a2-damped-oscillation-decay-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c4-standing-waves-resonance",
  },
  "al-a2-damping-resonance-curves": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c4-standing-waves-resonance",
  },
  "al-a2-damping-resonance-curves-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c4-standing-waves-resonance",
  },

  // D.1-D.4 Fields & Induction
  "al-a2-grav-vs-electric-fields": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d2-electric-magnetic-fields",
  },
  "al-a2-grav-vs-electric-fields-lor": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d2-electric-magnetic-fields",
  },
  "al-a2-satellite-orbits-comparison": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d1-gravitational-fields",
  },
  "al-a2-satellite-orbits-lor": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d1-gravitational-fields",
  },
  "al-a2-satellite-orbits-struct": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d1-gravitational-fields",
  },
  "al-opt-tp-thomson-em": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d3-motion-em-fields",
  },
  "al-a2-lenz-law-energy-conservation": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d4-induction",
  },
  "al-a2-lenz-energy-conservation-lor": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d4-induction",
  },

  // E.2 Quantum physics (HL only)
  "al-as-photoelectric-wave-failure": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e2-quantum-physics",
  },
  "al-opt-tp-electron-microscopy": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e2-quantum-physics",
  },

  // E.3 Radioactive decay, E.4 Fission, E.5 Fusion & stars
  "al-as-strong-nuclear-force": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-cg-binding-energy-per-nucleon": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-cg-binding-energy-per-nucleon-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-cg-nuclear-energy-levels": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-cg-iterative-rate-modelling": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-cg-iterative-rate-modelling-lor": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-a2-nz-nuclear-stability-curve": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-a2-nz-stability-lor": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e3-radioactive-decay",
  },
  "al-a2-thermal-nuclear-reactor-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e4-fission",
  },
  "al-a2-thermal-reactor-safety-lor": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e4-fission",
  },
  "al-og-astro-hr-blackbody-aqa": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-e",
    subtopicId: "ib-e5-fusion-stars",
  },

  // Tools / Paper 1B
  "al-prac-instruments-micrometer": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "al-prac-instruments-vernier": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "al-as-si-base-fermi-estimation": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "ncuk-false-origin-graph-uncertainty": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "al-prac-log-linearization-power": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "al-prac-log-linearization-exp": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },

  // Clean qualitative Paper 1A MCQs from ncuk-v3-qual-exam
  "ncuk-errors-precision-qualitative": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "ncuk-electrical-units-ideal-meters": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
  },
  "ncuk-terminal-velocity-dynamics-qual": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a2-forces-momentum",
  },
  "ncuk-circular-motion-conceptual": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a2-forces-momentum",
  },
  "ncuk-momentum-collision-concepts": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a2-forces-momentum",
  },
  "ncuk-work-power-energy-definitions": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-a",
    subtopicId: "ib-a3-work-energy-power",
  },
  "ncuk-brownian-particle-model-qual": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "ncuk-thermal-definitions-phase-plateau": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
  },
  "ncuk-gas-laws-kinetic-pressure": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b3-gas-laws",
  },
  "ncuk-current-charge-meter-definitions": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-kirchhoff-conservation-laws": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-emf-pd-lost-volts-qualitative": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-non-ohmic-component-qualitative": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-resistivity-ohmic-precautions": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-sensor-divider-qualitative": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-b",
    subtopicId: "ib-b5-current-circuits",
  },
  "ncuk-shm-definition-qual": {
    syllabus: "ib",
    level: "SL",
    topicId: "ib-theme-c",
    subtopicId: "ib-c1-shm",
  },
  "ncuk-lenz-law-qual": {
    syllabus: "ib",
    level: "HL",
    topicId: "ib-theme-d",
    subtopicId: "ib-d4-induction",
  },
};

/**
 * Resolves the exact IB Physics 2025 `SyllabusTag` for eligible Tier-1
 * cross-tag train items in `alevel-v3-*` and `ncuk-v3-*`, returning `null`
 * if the archetype is not Tier-1 or fails the strict item-level purity gate.
 */
export function resolveTier1IbCrossTag(
  shardId: string,
  item: SixthPhysicsBankItem,
  scenarioSpec: Record<string, unknown>,
): SyllabusTag | null {
  if (!shardId.startsWith("alevel-v3-") && !shardId.startsWith("ncuk-v3-")) {
    return null;
  }
  if (item.syllabi.some((t) => t.syllabus === "ib")) {
    return null;
  }

  const archetype = item.provenance.templateArchetype.toLowerCase();
  const fullText = collectRecordText(item);
  let target: SyllabusTag | null = STATIC_TIER1_CROSSTAG_MAP[archetype] ?? null;

  if (!target) {
    if (archetype === "al-xb-2d-momentum-p2-over-2m") {
      const is2d =
        /\b2D\b|two[- ]dimensional|glancing|angle|perpendicular|x-component|y-component/i.test(
          fullText,
        );
      target = is2d
        ? {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-a",
            subtopicId: "ib-a2-forces-momentum",
          }
        : {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-a",
            subtopicId: "ib-a3-work-energy-power",
          };
    } else if (
      archetype === "al-as-white-light-diffraction" ||
      archetype === "al-cg-white-light-interference-grating" ||
      archetype === "al-cg-white-light-interference-grating-lor"
    ) {
      const isHlDiffraction =
        /\b(?:single[- ]slit|grating|d\s*\\sin|d\s*sin|n\\lambda|nλ|lines\s+per\s+(?:mm|m)|diffraction\s+minimum|central\s+maximum\s+(?:width|angular))\b/i.test(
          fullText,
        );
      target = {
        syllabus: "ib",
        level: isHlDiffraction ? "HL" : "SL",
        topicId: "ib-theme-c",
        subtopicId: "ib-c3-wave-phenomena",
      };
    } else if (archetype === "al-cg-radial-field-potential-graphs") {
      const isElectric = /\b(?:electric|charge|coulomb|proton|electron|V_e)\b/i.test(
        item.stem,
      );
      target = {
        syllabus: "ib",
        level: "HL",
        topicId: "ib-theme-d",
        subtopicId: isElectric
          ? "ib-d2-electric-magnetic-fields"
          : "ib-d1-gravitational-fields",
      };
    } else if (archetype === "al-xb-kepler-xray-mechanisms") {
      if (!/\bkepler\b|\borbit/i.test(item.stem)) {
        return null;
      }
      const usesVorb = /v_?orb|√\(GM\/r\)|\\sqrt\{\\frac\{GM\}\{r\}\}/i.test(
        fullText,
      );
      target = {
        syllabus: "ib",
        level: usesVorb ? "HL" : "SL",
        topicId: "ib-theme-d",
        subtopicId: "ib-d1-gravitational-fields",
      };
    } else if (
      archetype === "al-cg-radiation-absorption-hazards" ||
      archetype === "al-cg-radiation-absorption-hazards-lor"
    ) {
      const isRutherford = /\brutherford\b|\bgold\s+foil\b|\bclosest\s+approach\b/i.test(
        item.stem,
      );
      const isClosestApproach = /\bclosest\s+approach\b/i.test(fullText);
      target = isRutherford
        ? {
            syllabus: "ib",
            level: isClosestApproach ? "HL" : "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          }
        : {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e3-radioactive-decay",
          };
    } else if (archetype === "al-cg-molar-decay-c14-critical-mass") {
      const isFission = /\bfission\b|\bcritical\s+mass\b|\bmoderator\b|\bcontrol\s+rod\b/i.test(
        item.stem,
      );
      target = isFission
        ? {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e4-fission",
          }
        : {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e3-radioactive-decay",
          };
    } else if (archetype === "ncuk-statics-definitions-scalars-vectors") {
      const isTorqueOrMoment = /\b(?:moment|torque|couple|pivot|equilibrium\s+of\s+a\s+beam)\b/i.test(
        fullText,
      );
      target = isTorqueOrMoment
        ? {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-a",
            subtopicId: "ib-a4-rigid-body-mechanics",
          }
        : {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-a",
            subtopicId: "ib-a2-forces-momentum",
          };
    }
  }

  if (!target) {
    return null;
  }

  if (!passesIbCrossTagPurityGate(item, scenarioSpec, target)) {
    return null;
  }

  return target;
}

function inferMcqTargetKeyAndMode(
  bankItem: SixthPhysicsBankItem,
  hiddenQuantities: readonly string[],
  questionPlan?: CandidateQuestionPlan,
): { targetQuantityKey?: string; targetMode: "quantitative" | "qualitative" } {
  const vq = bankItem.verifiedQuantities;

  const summaryMatch = questionPlan?.targetSummary?.match(
    /\btargeting\s+([^\s,;()]+)/,
  );
  if (summaryMatch && summaryMatch[1]) {
    const rawKey = summaryMatch[1].replace(/[.!?]+$/, "");
    if (rawKey in vq) {
      return {
        targetQuantityKey: rawKey,
        targetMode:
          typeof vq[rawKey] === "number" ? "quantitative" : "qualitative",
      };
    }
  }

  if (hiddenQuantities.length === 1 && hiddenQuantities[0] in vq) {
    const key = hiddenQuantities[0];
    return {
      targetQuantityKey: key,
      targetMode: typeof vq[key] === "number" ? "quantitative" : "qualitative",
    };
  }

  const correctOpt =
    bankItem.options?.find((o) => o.isCorrect) ??
    (typeof bankItem.correctOptionIndex === "number"
      ? bankItem.options?.[bankItem.correctOptionIndex]
      : undefined);

  const searchOrder = [
    ...hiddenQuantities.filter((k) => k in vq),
    ...Object.keys(vq).filter((k) => !hiddenQuantities.includes(k)),
  ];

  if (correctOpt) {
    const normCorrect = correctOpt.text
      .toLowerCase()
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Pass 0: strict relative-tolerance match against extracted numbers from
    // `correctOpt.text` (avoids tiny micro-quantities like 3.27e-29 matching
    // macro options via an absolute-zero epsilon).
    const optNums = extractNumbersFromPhysicsText(correctOpt.text);
    for (const key of searchOrder) {
      const val = vq[key];
      if (typeof val !== "number" || !Number.isFinite(val) || val === 0) {
        continue;
      }
      const absVal = Math.abs(val);
      const exactRelMatch = optNums.some((entry) => {
        const vals = [
          entry.rawValue,
          ...(typeof entry.siBaseValue === "number" ? [entry.siBaseValue] : []),
        ];
        return vals.some(
          (v) =>
            Number.isFinite(v) &&
            Math.sign(v) === Math.sign(val) &&
            Math.abs(v - val) / absVal <= 0.012,
        );
      });
      if (exactRelMatch) {
        return { targetQuantityKey: key, targetMode: "quantitative" };
      }
    }

    for (const key of searchOrder) {
      const val = vq[key];
      if (
        typeof val === "number" &&
        Number.isFinite(val) &&
        Math.abs(val) > 1e-9 &&
        textContainsNumericValue(correctOpt.text, val, {
          significantFigures: 3,
          relativeTolerance: 0.01,
          allowMagnitudeMatch: false,
        })
      ) {
        return { targetQuantityKey: key, targetMode: "quantitative" };
      }
    }

    for (const key of searchOrder) {
      const val = vq[key];
      if (
        typeof val === "number" &&
        Number.isFinite(val) &&
        Math.abs(val) > 1e-9 &&
        textContainsNumericValue(correctOpt.text, val, {
          significantFigures: 3,
          relativeTolerance: 0.01,
          allowMagnitudeMatch: true,
        })
      ) {
        return { targetQuantityKey: key, targetMode: "quantitative" };
      }
    }

    for (const key of searchOrder) {
      const val = vq[key];
      if (typeof val === "string") {
        const normVal = val
          .toLowerCase()
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (normVal.length >= 2 && normCorrect.includes(normVal)) {
          return { targetQuantityKey: key, targetMode: "qualitative" };
        }
      }
    }
  }

  const fallbackKey = hiddenQuantities[0] ?? Object.keys(vq)[0];
  if (fallbackKey && fallbackKey in vq) {
    return {
      targetQuantityKey: fallbackKey,
      targetMode:
        typeof vq[fallbackKey] === "number" ? "quantitative" : "qualitative",
    };
  }
  return { targetMode: "quantitative" };
}

function collectNestedSpecNumbers(
  value: unknown,
  hiddenSet: ReadonlySet<string>,
  out: Array<{ name: string; value: number }>,
  prefix = "spec",
): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (Math.abs(value) > 0) {
      out.push({ name: prefix, value });
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      collectNestedSpecNumbers(value[i], hiddenSet, out, `${prefix}_${i}`);
    }
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (hiddenSet.has(k)) continue;
      collectNestedSpecNumbers(v, hiddenSet, out, k);
    }
  }
}

function derivePreservedStemGivens(
  originalStem: string,
  scenarioSpec: Record<string, unknown>,
  hiddenQuantities: readonly string[],
): RequiredGivenSpec[] {
  const givens: RequiredGivenSpec[] = [];
  const seen = new Set<string>();

  const nestedSpecNums: Array<{ name: string; value: number }> = [];
  collectNestedSpecNumbers(
    scenarioSpec,
    new Set(hiddenQuantities),
    nestedSpecNums,
  );
  for (const entry of nestedSpecNums) {
    if (
      !textContainsNumericValue(originalStem, entry.value, {
        significantFigures: 3,
        relativeTolerance: 0.01,
        allowMagnitudeMatch: true,
      })
    ) {
      continue;
    }
    const dedupKey = entry.value.toPrecision(6);
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    givens.push({
      name: entry.name,
      value: entry.value,
      source: "stem",
    });
  }

  const extracted = extractNumbersFromPhysicsText(originalStem);
  for (let i = 0; i < extracted.length; i += 1) {
    const entry = extracted[i];
    const candidates = [
      entry.rawValue,
      ...(typeof entry.siBaseValue === "number" ? [entry.siBaseValue] : []),
    ];
    for (const val of candidates) {
      if (!Number.isFinite(val) || Math.abs(val) === 0) continue;
      const dedupKey = val.toPrecision(6);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      givens.push({
        name: `stemGiven_${i}`,
        value: val,
        source: "stem",
      });
    }
  }
  return givens;
}

interface ParsedStep1Payload {
  scenarioSpec: Record<string, unknown>;
  hiddenQuantities: string[];
  questionPlan?: CandidateQuestionPlan;
}

function extractStep1Payload(rec: VerifiedShardRecord): ParsedStep1Payload {
  const msg2 = rec.distillationTrace.messages[2];
  const parsed = JSON.parse(msg2.content) as {
    scenarioSpec?: Record<string, unknown>;
    hiddenQuantities?: string[];
    questionPlan?: CandidateQuestionPlan;
  };
  return {
    scenarioSpec: parsed.scenarioSpec ?? {},
    hiddenQuantities: Array.isArray(parsed.hiddenQuantities)
      ? parsed.hiddenQuantities
      : [],
    questionPlan: parsed.questionPlan,
  };
}

export type RepairIbTrainResult =
  | { action: "keep"; record: VerifiedShardRecord }
  | { action: "omit" }
  | { action: "replace"; record: VerifiedShardRecord };

/**
 * Deterministically repairs a single **train-split** `VerifiedShardRecord` for
 * IB Physics 2025 alignment (never called on locked held-out val/test records!):
 *
 * 1. Strips `ib` tags from 2016 ghost / Guide-excluded `train` items (omitting
 *    retired `ib`-only ghost records such as banked curves or both-moving Doppler
 *    so `syllabi` is never left empty).
 * 2. Re-routes `fission-fusion-reaction-q-value` fusion `train` items from
 *    `ib-e4-fission` -> `ib-e5-fusion-stars` (`SL`).
 * 3. Applies item-filtered Tier-1 cross-tags from `alevel-v3-*` and `ncuk-v3-*`.
 * 4. Cleans board-specific / standing-wave / typo prose on IB `train` items.
 * 5. Backfills `questionStyle` on IB `train` items where unset.
 *
 * Every structurally or textually modified train record is re-verified through
 * `verifyCandidateWithGate` + `validateQwenDistillationTrace`.
 */
export function repairIbTrainShardRecord(
  rec: VerifiedShardRecord,
  counters: IbTrainRepairCounters,
  nearDuplicateThreshold: number,
): RepairIbTrainResult {
  const item = rec.bankItem;
  const archetype = item.provenance.templateArchetype.toLowerCase();
  const step1 = extractStep1Payload(rec);

  let syllabiChanged = false;
  let nextSyllabi: SyllabusTag[] = item.syllabi.map((tag) => ({ ...tag }));

  const hasIbOriginally = nextSyllabi.some((tag) => tag.syllabus === "ib");

  // 1. Strip `ib` tag from retired 2016 / explicit 2025 Guide exclusions in `train`
  if (
    hasIbOriginally &&
    isExcludedFromIbPublicBank({ ...item, scenarioSpec: step1.scenarioSpec })
  ) {
    nextSyllabi = nextSyllabi.filter((tag) => tag.syllabus !== "ib");
    syllabiChanged = true;
    if (nextSyllabi.length === 0) {
      counters.retiredIbOnlyTrainOmitted += 1;
      return { action: "omit" };
    }
    counters.ghostIbTagsStripped += 1;
  }

  // 2. Re-route fusion `train` items (`fission-fusion-reaction-q-value`) from ib-e4-fission -> ib-e5-fusion-stars (SL)
  if (archetype === "fission-fusion-reaction-q-value") {
    const isFusion =
      String(step1.scenarioSpec.reactionType ?? "").toLowerCase() ===
        "fusion" ||
      /\bfusion\b/i.test(item.stem);
    if (isFusion) {
      nextSyllabi = nextSyllabi.map((tag) => {
        if (
          tag.syllabus === "ib" &&
          tag.subtopicId === "ib-e4-fission"
        ) {
          syllabiChanged = true;
          counters.fusionReroutedToE5 += 1;
          return {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e5-fusion-stars",
          };
        }
        return tag;
      });
    }
  }

  // 3. Apply strict item-filtered Tier-1 cross-tags from 100%-train alevel-v3-* & ncuk-v3-* shards
  if (!nextSyllabi.some((tag) => tag.syllabus === "ib")) {
    const tier1Tag = resolveTier1IbCrossTag(
      rec.shardId,
      item,
      step1.scenarioSpec,
    );
    if (tier1Tag) {
      nextSyllabi.push({ ...tier1Tag });
      syllabiChanged = true;
      counters.tier1CrossTaggedToIb += 1;
    }
  }

  const isIbNow = nextSyllabi.some((t) => t.syllabus === "ib");
  const isAlevelNow = nextSyllabi.some((t) => t.syllabus === "alevel");
  const isNcukNow = nextSyllabi.some((t) => t.syllabus === "ncuk");
  const isStandingWavesIbOrAlevel = nextSyllabi.some(
    (t) =>
      (t.syllabus === "ib" &&
        t.subtopicId === "ib-c4-standing-waves-resonance") ||
      (t.syllabus === "alevel" &&
        t.subtopicId === "alevel-3-3-1-progressive-stationary-waves"),
  );

  // 4. Sanitize IB-affected train text (board-neutral Clausius, NCUK/RP wording, standing-wave terms, typos)
  let nextStem = item.stem;
  let nextWorkedSolution = item.workedSolution;
  let nextMarkScheme = item.markScheme;
  let nextOptions = item.options;
  let nextParts = item.parts;
  let textChanged = false;

  if (isIbNow) {
    const cleanField = (value: string): string =>
      sanitizePublicItemText(value, {
        isIb: true,
        isAlevel: isAlevelNow,
        isNcuk: isStandingWavesIbOrAlevel ? false : isNcukNow,
        scenarioSpec: step1.scenarioSpec,
        verifiedQuantities: item.verifiedQuantities,
      });

    nextStem = cleanField(item.stem);
    nextWorkedSolution = cleanField(item.workedSolution);
    nextMarkScheme = item.markScheme.map((pt) => ({
      ...pt,
      criterion: cleanField(pt.criterion),
    }));
    nextOptions = item.options
      ? (item.options.map((opt) => ({
          ...opt,
          text: cleanField(opt.text),
          ...(typeof opt.distractorRationale === "string"
            ? { distractorRationale: cleanField(opt.distractorRationale) }
            : {}),
        })) as [McqOptionItem, McqOptionItem, McqOptionItem, McqOptionItem])
      : undefined;
    nextParts = item.parts
      ? item.parts.map((part) => ({
          ...part,
          prompt: cleanField(part.prompt),
          expectedAnswer: cleanField(part.expectedAnswer),
          workingSteps: part.workingSteps.map((s) => cleanField(s)),
        }))
      : undefined;

    textChanged =
      nextStem !== item.stem ||
      nextWorkedSolution !== item.workedSolution ||
      JSON.stringify(nextMarkScheme) !== JSON.stringify(item.markScheme) ||
      JSON.stringify(nextOptions) !== JSON.stringify(item.options) ||
      JSON.stringify(nextParts) !== JSON.stringify(item.parts);
  }

  // 5. Backfill `questionStyle` on IB train items where unset
  let nextQuestionStyle = item.questionStyle;
  let styleBackfilled = false;
  if (isIbNow && !nextQuestionStyle) {
    nextQuestionStyle = inferIbQuestionStyle({
      ...item,
      stem: nextStem,
      parts: nextParts,
      templateArchetype: item.provenance.templateArchetype,
      scenarioSpec: step1.scenarioSpec,
    });
    styleBackfilled = true;
  }

  if (!syllabiChanged && !textChanged && !styleBackfilled) {
    return { action: "keep", record: rec };
  }

  if (styleBackfilled) {
    counters.questionStyleBackfilled += 1;
  }

  // Fast-path when ONLY metadata `questionStyle` was backfilled (distillationTrace & gate checks unchanged)
  if (!syllabiChanged && !textChanged && styleBackfilled) {
    const traceCheck = validateQwenDistillationTrace(rec.distillationTrace);
    if (!traceCheck.valid) {
      throw new Error(
        `Backfilled train trace "${rec.distillationTrace.traceId}" failed validation: ${traceCheck.issues.join("; ")}`,
      );
    }
    counters.totalRepairedRecords += 1;
    return {
      action: "replace",
      record: {
        ...rec,
        bankItem: {
          ...item,
          questionStyle: nextQuestionStyle,
        },
      },
    };
  }

  if (textChanged) {
    counters.textSanitized += 1;
  }

  // Reconstruct CandidateQuestionInput and re-verify through the full deterministic package gate
  const adapter = getDomainAdapter(item.provenance.domain);
  const mcqMeta =
    item.format === "mcq"
      ? inferMcqTargetKeyAndMode(
          {
            ...item,
            stem: nextStem,
            workedSolution: nextWorkedSolution,
            options: nextOptions,
          },
          step1.hiddenQuantities,
          step1.questionPlan,
        )
      : undefined;

  const structuredAllQualitative =
    item.format === "structured" &&
    Boolean(nextParts && nextParts.length > 0) &&
    (nextParts!.every((p) => p.targetMode === "qualitative") ||
      (step1.hiddenQuantities.length > 0 &&
        step1.hiddenQuantities.every(
          (k) => typeof item.verifiedQuantities[k] !== "number",
        )));

  const candidate: CandidateQuestionInput = {
    id: item.id,
    conceptId: item.provenance.conceptId,
    templateArchetype: item.provenance.templateArchetype,
    ...(item.provenance.sourceParentId
      ? { sourceParentId: item.provenance.sourceParentId }
      : {}),
    seed: item.provenance.seed,
    syllabi: nextSyllabi,
    format: item.format,
    ...(nextQuestionStyle ? { questionStyle: nextQuestionStyle } : {}),
    difficulty: item.difficulty,
    domain: item.provenance.domain,
    scenarioSpec: step1.scenarioSpec,
    hiddenQuantities: step1.hiddenQuantities,
    requiredGivens: derivePreservedStemGivens(
      nextStem,
      step1.scenarioSpec,
      step1.hiddenQuantities,
    ),
    ...(step1.questionPlan ? { questionPlan: step1.questionPlan } : {}),
    stem: nextStem,
    ...(item.format === "mcq" && nextOptions
      ? {
          options: nextOptions,
          targetMode: mcqMeta?.targetMode,
          ...(mcqMeta?.targetQuantityKey
            ? { targetQuantityKey: mcqMeta.targetQuantityKey }
            : {}),
        }
      : {}),
    ...(item.format === "structured" && nextParts
      ? {
          parts: nextParts,
          ...(structuredAllQualitative
            ? { targetMode: "qualitative" as const }
            : {}),
        }
      : {}),
    workedSolution: nextWorkedSolution,
    markScheme: nextMarkScheme,
    totalMarks: item.totalMarks,
    generatorModel: item.provenance.generatorModel,
    ...(!adapter.renderSvg && item.svgMarkup
      ? { svgMarkupOverride: item.svgMarkup }
      : {}),
  };

  const gateExec = verifyCandidateWithGate(candidate, {
    existingShardItems: [],
    nearDuplicateSimilarityThreshold: nearDuplicateThreshold,
  });

  if (!gateExec.evaluation.valid || !gateExec.solveOutput) {
    throw new Error(
      `Repaired IB train record "${item.id}" in shard "${rec.shardId}" failed verifyCandidateWithGate: ${JSON.stringify(gateExec.evaluation.issues)}`,
    );
  }

  const nextBankItem: SixthPhysicsBankItem = {
    ...item,
    syllabi: nextSyllabi,
    ...(nextQuestionStyle ? { questionStyle: nextQuestionStyle } : {}),
    stem: nextStem.trim(),
    ...(gateExec.effectiveSvgMarkup !== undefined
      ? { svgMarkup: gateExec.effectiveSvgMarkup }
      : item.svgMarkup !== undefined
        ? { svgMarkup: item.svgMarkup }
        : {}),
    ...(item.format === "mcq" && nextOptions
      ? {
          options: nextOptions,
          correctOptionIndex:
            gateExec.correctOptionIndex ?? item.correctOptionIndex,
        }
      : {}),
    ...(item.format === "structured" && nextParts ? { parts: nextParts } : {}),
    workedSolution: nextWorkedSolution.trim(),
    markScheme: nextMarkScheme,
    verifiedQuantities: gateExec.solveOutput.quantities,
    provenance: {
      ...item.provenance,
      stemFingerprint: gateExec.evaluation.stemFingerprint,
      ...(gateExec.evaluation.svgFingerprint
        ? { svgFingerprint: gateExec.evaluation.svgFingerprint }
        : {}),
    },
  };

  const nextTrace = buildQwenDistillationTrace({
    candidate,
    bankItem: nextBankItem,
    split: rec.distillationTrace.split,
    publicVisualLabels: gateExec.renderOutput?.publicLabels,
  });
  const traceCheck = validateQwenDistillationTrace(nextTrace);
  if (!traceCheck.valid) {
    throw new Error(
      `Repaired IB train trace "${nextTrace.traceId}" failed validation: ${traceCheck.issues.join("; ")}`,
    );
  }

  counters.totalRepairedRecords += 1;

  return {
    action: "replace",
    record: {
      schemaVersion: SHARD_RECORD_SCHEMA_VERSION,
      shardId: rec.shardId,
      ingestedAt: rec.ingestedAt,
      bankItem: nextBankItem,
      distillationTrace: nextTrace,
      gateChecksPassed: gateExec.evaluation.passedChecks,
    },
  };
}

function printUsage(): void {
  const usage = [
    "Usage:",
    "  npx tsx scripts/bank-generation/build-bank-v3-ib.ts [options]",
    "",
    "Options:",
    `  --source-dir <dir>         Source locked bank directory (default: ${DEFAULT_SOURCE_BANK_DIR})`,
    `  --out-dir <dir>            Target v3 IB bank directory (default: ${DEFAULT_V3_IB_BANK_OUT_DIR})`,
    "  --generator-model <id>     Provenance generator model tag (default: gemini-4-carbon-high)",
    "  --allow-custom-manifest    Skip official SHA-256 constants check (still asserts exact parity with --source-dir)",
    "  --help                     Show this usage message",
  ].join("\n");
  console.log(usage);
}

export function parseBuildBankV3IbArgs(
  argv: readonly string[],
): ParsedBuildBankV3IbArgs {
  const parsed: ParsedBuildBankV3IbArgs = {
    sourceBankDir: path.resolve(process.cwd(), DEFAULT_SOURCE_BANK_DIR),
    outDir: path.resolve(process.cwd(), DEFAULT_V3_IB_BANK_OUT_DIR),
    generatorModel: "gemini-4-carbon-high",
    nearDuplicateThreshold: 0.9,
    allowCustomManifest: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
    } else if (arg === "--allow-custom-manifest") {
      parsed.allowCustomManifest = true;
    } else if (arg === "--source-dir") {
      const next = argv[i + 1];
      if (!next) throw new Error("--source-dir requires a directory path");
      parsed.sourceBankDir = path.resolve(process.cwd(), next);
      i += 1;
    } else if (arg === "--out-dir") {
      const next = argv[i + 1];
      if (!next) throw new Error("--out-dir requires a directory path");
      parsed.outDir = path.resolve(process.cwd(), next);
      i += 1;
    } else if (arg === "--generator-model") {
      const next = argv[i + 1];
      if (!next) throw new Error("--generator-model requires a string");
      parsed.generatorModel = next;
      i += 1;
    } else {
      throw new Error(`Unrecognized argument: ${arg}`);
    }
  }

  return parsed;
}

export function runBuildBankV3Ib(
  args: ParsedBuildBankV3IbArgs,
  options: BuildBankV3IbOptions = {},
): BuildBankV3IbResult {
  if (path.resolve(args.sourceBankDir) === path.resolve(args.outDir)) {
    throw new Error(
      "--source-dir and --out-dir must be distinct so concurrent readers of the source bank are undisturbed",
    );
  }

  const shardSpecs = options.shardSpecs ?? IB_V3_SHARD_SPECS;
  const compiledAt = options.compiledAt ?? DEFAULT_V3_IB_TIMESTAMP;

  const srcManifestPath = path.join(
    args.sourceBankDir,
    "frozen-eval-manifest.json",
  );
  const srcValPath = path.join(
    args.sourceBankDir,
    "distillation",
    "val.jsonl",
  );
  const srcTestPath = path.join(
    args.sourceBankDir,
    "distillation",
    "test.jsonl",
  );
  const srcShardsDir = path.join(args.sourceBankDir, "shards");

  for (const requiredPath of [
    srcManifestPath,
    srcValPath,
    srcTestPath,
    srcShardsDir,
  ]) {
    if (!fs.existsSync(requiredPath)) {
      throw new Error(`Missing required source path: ${requiredPath}`);
    }
  }

  const srcManifestSha = sha256File(srcManifestPath);
  const srcValSha = sha256File(srcValPath);
  const srcTestSha = sha256File(srcTestPath);

  if (!args.allowCustomManifest) {
    if (srcManifestSha !== EXPECTED_FROZEN_MANIFEST_SHA256) {
      throw new Error(
        `Source frozen-eval-manifest.json SHA-256 mismatch: expected ${EXPECTED_FROZEN_MANIFEST_SHA256}, got ${srcManifestSha}`,
      );
    }
    if (srcValSha !== EXPECTED_VAL_JSONL_SHA256) {
      throw new Error(
        `Source distillation/val.jsonl SHA-256 mismatch: expected ${EXPECTED_VAL_JSONL_SHA256}, got ${srcValSha}`,
      );
    }
    if (srcTestSha !== EXPECTED_TEST_JSONL_SHA256) {
      throw new Error(
        `Source distillation/test.jsonl SHA-256 mismatch: expected ${EXPECTED_TEST_JSONL_SHA256}, got ${srcTestSha}`,
      );
    }
  }

  const frozenManifest: FrozenEvaluationManifest = parseFrozenManifest(
    fs.readFileSync(srcManifestPath, "utf8"),
  );
  if (!frozenManifest.lockHeldOut) {
    throw new Error(
      "Source frozen-eval-manifest.json must have lockHeldOut: true",
    );
  }

  const heldOutValIds = new Set(frozenManifest.heldOutItemIds.val);
  const heldOutTestIds = new Set(frozenManifest.heldOutItemIds.test);
  const heldOutIds = new Set([...heldOutValIds, ...heldOutTestIds]);
  const heldOutGroups = new Set<string>();
  for (const [groupKey, split] of Object.entries(frozenManifest.frozenGroups)) {
    if (split === "val" || split === "test") {
      heldOutGroups.add(groupKey);
    }
  }

  const outShardsDir = path.join(args.outDir, "shards");
  fs.mkdirSync(outShardsDir, { recursive: true });
  fs.copyFileSync(
    srcManifestPath,
    path.join(args.outDir, "frozen-eval-manifest.json"),
  );

  const seenIds = new Set<string>();
  const seenSeeds = new Set<number>();
  const seenStemFingerprints = new Set<string>();
  const globalShinglesPool: Array<ReadonlySet<string>> = [];
  const copiedShardIds = new Set<string>();
  let sourceShardCount = 0;
  let sourceItemCount = 0;
  let heldOutRecordsPreservedUntouched = 0;

  const trainRepairs: IbTrainRepairCounters = {
    totalRepairedRecords: 0,
    ghostIbTagsStripped: 0,
    retiredIbOnlyTrainOmitted: 0,
    fusionReroutedToE5: 0,
    tier1CrossTaggedToIb: 0,
    textSanitized: 0,
    questionStyleBackfilled: 0,
  };

  // 1. Copy all existing shards:
  //    - Every held-out val (645) and test (586) record is copied 100% byte-for-byte untouched.
  //    - Train-split IB records undergo deterministic ghost stripping, fusion re-routing,
  //      Tier-1 cross-tagging, text hygiene, and questionStyle backfill.
  const srcShardFiles = fs.readdirSync(srcShardsDir).sort();
  for (const fileName of srcShardFiles) {
    if (!fileName.endsWith(".jsonl")) continue;
    const srcFile = path.join(srcShardsDir, fileName);
    const dstFile = path.join(outShardsDir, fileName);

    if (fileName.endsWith(".attempts.jsonl")) {
      fs.copyFileSync(srcFile, dstFile);
      continue;
    }

    const shardId = fileName.slice(0, -".jsonl".length);
    sourceShardCount += 1;
    copiedShardIds.add(shardId);

    const rawLines = fs
      .readFileSync(srcFile, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0);

    let shardHasModification = false;
    const outLines: string[] = [];

    for (const rawLine of rawLines) {
      const rec = JSON.parse(rawLine) as VerifiedShardRecord;
      sourceItemCount += 1;

      const isHeldOut =
        heldOutIds.has(rec.bankItem.id) ||
        rec.distillationTrace.split === "val" ||
        rec.distillationTrace.split === "test";

      if (isHeldOut) {
        heldOutRecordsPreservedUntouched += 1;
        heldOutGroups.add(rec.bankItem.familyGroupKey);
        const srcKey = buildSourceGroupKey(
          rec.bankItem.provenance.sourceParentId,
        );
        if (srcKey) heldOutGroups.add(srcKey);
        outLines.push(rawLine);

        seenIds.add(rec.bankItem.id);
        seenSeeds.add(rec.bankItem.provenance.seed);
        seenStemFingerprints.add(rec.bankItem.provenance.stemFingerprint);
        globalShinglesPool.push(computeShingleSet(rec.bankItem.stem));
        continue;
      }

      const result = repairIbTrainShardRecord(
        rec,
        trainRepairs,
        args.nearDuplicateThreshold,
      );

      if (result.action === "omit") {
        shardHasModification = true;
        continue;
      }

      if (result.action === "replace") {
        shardHasModification = true;
        outLines.push(JSON.stringify(result.record));
        seenIds.add(result.record.bankItem.id);
        seenSeeds.add(result.record.bankItem.provenance.seed);
        seenStemFingerprints.add(
          result.record.bankItem.provenance.stemFingerprint,
        );
        globalShinglesPool.push(computeShingleSet(result.record.bankItem.stem));
      } else {
        outLines.push(rawLine);
        seenIds.add(rec.bankItem.id);
        seenSeeds.add(rec.bankItem.provenance.seed);
        seenStemFingerprints.add(rec.bankItem.provenance.stemFingerprint);
        globalShinglesPool.push(computeShingleSet(rec.bankItem.stem));
      }
    }

    if (shardHasModification) {
      fs.writeFileSync(
        dstFile,
        outLines.length > 0 ? outLines.join("\n") + "\n" : "",
        "utf8",
      );
    } else {
      fs.copyFileSync(srcFile, dstFile);
    }
  }

  // 2. Generate, gate-verify, and ingest all registered new IB v3 shards
  const ibShardReports: Array<{
    shardId: string;
    generatedCount: number;
    ingestedCount: number;
  }> = [];
  const newIbTraces: QwenDistillationTrace[] = [];

  for (const spec of shardSpecs) {
    if (copiedShardIds.has(spec.shardId)) {
      throw new Error(
        `IB v3 shard "${spec.shardId}" collides with an existing copied source shard in ${srcShardsDir}`,
      );
    }

    const outShardFile = shardJsonlPath(outShardsDir, spec.shardId);
    const outAttemptsFile = shardAttemptsPath(outShardsDir, spec.shardId);
    if (fs.existsSync(outShardFile)) {
      fs.rmSync(outShardFile, { force: true });
    }
    if (fs.existsSync(outAttemptsFile)) {
      fs.rmSync(outAttemptsFile, { force: true });
    }

    const generated = spec.generate({
      baseSeed: spec.baseSeed,
      generatorModel: args.generatorModel,
    });
    const styleById = new Map<
      string,
      CandidateQuestionInput["questionStyle"]
    >();
    const verifiedBatch: CandidateQuestionInput[] = [];

    for (const rawCand of generated) {
      const candidate: CandidateQuestionInput = {
        ...rawCand,
        questionStyle:
          rawCand.questionStyle ??
          inferIbQuestionStyle({
            format: rawCand.format,
            stem: rawCand.stem,
            parts: rawCand.parts,
            totalMarks: rawCand.totalMarks,
            questionStyle: rawCand.questionStyle,
            templateArchetype: rawCand.templateArchetype,
            targetMode: rawCand.targetMode,
            scenarioSpec: rawCand.scenarioSpec,
          }),
        generatorModel: rawCand.generatorModel ?? args.generatorModel,
      };
      const familyGroupKey = buildFamilyGroupKey({
        conceptId: candidate.conceptId,
        templateArchetype: candidate.templateArchetype,
        sourceParentId: candidate.sourceParentId,
      });
      const sourceGroupKey = buildSourceGroupKey(candidate.sourceParentId);

      if (
        heldOutGroups.has(familyGroupKey) ||
        (sourceGroupKey !== undefined && heldOutGroups.has(sourceGroupKey))
      ) {
        throw new Error(
          `IB v3 candidate "${candidate.id}" in shard "${spec.shardId}" collides with locked held-out family "${familyGroupKey}"`,
        );
      }
      if (seenIds.has(candidate.id)) {
        throw new Error(
          `Duplicate candidate id "${candidate.id}" in IB v3 shard "${spec.shardId}"`,
        );
      }
      if (seenSeeds.has(candidate.seed)) {
        throw new Error(
          `Duplicate seed ${candidate.seed} on candidate "${candidate.id}" in IB v3 shard "${spec.shardId}"`,
        );
      }

      const stemFp = computeStemFingerprint(candidate.stem);
      if (seenStemFingerprints.has(stemFp)) {
        throw new Error(
          `Duplicate stem fingerprint on IB v3 candidate "${candidate.id}" in shard "${spec.shardId}"`,
        );
      }
      const shingles = computeShingleSet(candidate.stem);
      if (
        hasHighShingleSimilarity(
          shingles,
          globalShinglesPool,
          args.nearDuplicateThreshold,
        )
      ) {
        throw new Error(
          `Near-duplicate stem (>= ${args.nearDuplicateThreshold}) on IB v3 candidate "${candidate.id}" in shard "${spec.shardId}"`,
        );
      }

      const gateExec = verifyCandidateWithGate(candidate, {
        existingShardItems: [],
        nearDuplicateSimilarityThreshold: args.nearDuplicateThreshold,
      });
      if (!gateExec.evaluation.valid || !gateExec.solveOutput) {
        throw new Error(
          `IB v3 candidate "${candidate.id}" in shard "${spec.shardId}" failed package-gate: ${JSON.stringify(gateExec.evaluation.issues)}`,
        );
      }

      seenIds.add(candidate.id);
      seenSeeds.add(candidate.seed);
      seenStemFingerprints.add(gateExec.evaluation.stemFingerprint);
      globalShinglesPool.push(shingles);
      if (candidate.questionStyle) {
        styleById.set(candidate.id, candidate.questionStyle);
      }
      verifiedBatch.push(candidate);
    }

    const ingestSummary = ingestCandidatesIntoShard({
      shardId: spec.shardId,
      shardsDir: outShardsDir,
      candidates: verifiedBatch,
      frozenManifest,
      now: () => compiledAt,
      nearDuplicateSimilarityThreshold: args.nearDuplicateThreshold,
    });
    if (
      ingestSummary.rejectedCount > 0 ||
      ingestSummary.alreadyPresentCount > 0
    ) {
      throw new Error(
        `Unexpected shard ingest issue in ${spec.shardId}: rejected=${ingestSummary.rejectedCount}, alreadyPresent=${ingestSummary.alreadyPresentCount}`,
      );
    }

    const shardRecords = readShardRecords(outShardsDir, spec.shardId);
    let finalRecords = shardRecords;
    if (styleById.size > 0) {
      finalRecords = shardRecords.map((rec) => {
        const style = styleById.get(rec.bankItem.id);
        if (!style || rec.bankItem.questionStyle === style) return rec;
        return {
          ...rec,
          bankItem: {
            ...rec.bankItem,
            questionStyle: style,
          },
        };
      });
      fs.writeFileSync(
        outShardFile,
        finalRecords.map((r) => JSON.stringify(r)).join("\n") + "\n",
        "utf8",
      );
    }

    for (const rec of finalRecords) {
      newIbTraces.push(rec.distillationTrace);
    }

    ibShardReports.push({
      shardId: spec.shardId,
      generatedCount: generated.length,
      ingestedCount: ingestSummary.ingestedCount,
    });
  }

  // 3. Compile full IB-aligned v3 bank with locked held-out evaluation splits
  const compiledSummary = compileBankFromShards({
    shardsDir: outShardsDir,
    outDir: args.outDir,
    frozenManifest,
    lockHeldOut: true,
    compiledAt,
    nearDuplicateSimilarityThreshold: args.nearDuplicateThreshold,
  });

  // 4. Preserve historical & prior v3 artifacts from --source-dir
  const preservedArtifacts: string[] = [];
  const artifactsToPreserve = [
    path.join("distillation", "train-v1-2413.jsonl"),
    path.join("distillation", "train-v3-ncuk.jsonl"),
    path.join("distillation", "train-v3-alevel.jsonl"),
    path.join("distillation", "train-v3-alevel-polish.jsonl"),
    "SUMMARY.v1-3644.json",
  ];
  for (const relPath of artifactsToPreserve) {
    const srcArtifact = path.join(args.sourceBankDir, relPath);
    const dstArtifact = path.join(args.outDir, relPath);
    if (fs.existsSync(srcArtifact)) {
      fs.mkdirSync(path.dirname(dstArtifact), { recursive: true });
      fs.copyFileSync(srcArtifact, dstArtifact);
      preservedArtifacts.push(relPath.replace(/\\/g, "/"));
    }
  }

  // 5. Write standalone distillation/train-v3-ib.jsonl alongside updated train.jsonl
  newIbTraces.sort((a, b) => a.itemId.localeCompare(b.itemId));
  for (const trace of newIbTraces) {
    const check = validateQwenDistillationTrace(trace);
    if (!check.valid) {
      throw new Error(
        `Invalid IB v3 trace "${trace.traceId}": ${check.issues.join("; ")}`,
      );
    }
  }
  const trainV3IbPath = path.join(
    args.outDir,
    "distillation",
    "train-v3-ib.jsonl",
  );
  fs.writeFileSync(
    trainV3IbPath,
    newIbTraces.length > 0
      ? newIbTraces.map((t) => JSON.stringify(t)).join("\n") + "\n"
      : "",
    "utf8",
  );

  // Write fresh deterministic domain-tool-schemas.json into outDir
  const domainSchemasPath = path.join(args.outDir, "domain-tool-schemas.json");
  const schemaDoc = buildDeterministicDomainToolSchemas();
  fs.writeFileSync(
    domainSchemasPath,
    JSON.stringify(schemaDoc, null, 2) + "\n",
    "utf8",
  );

  // 6. HARD-ASSERT exact SHA-256 parity of frozen-eval-manifest.json, val.jsonl,
  //    and test.jsonl vs --source-dir and official frozen lock hashes.
  const outManifestSha = sha256File(
    path.join(args.outDir, "frozen-eval-manifest.json"),
  );
  const outDistManifestSha = sha256File(
    path.join(args.outDir, "distillation", "frozen-eval-manifest.json"),
  );
  const outValSha = sha256File(
    path.join(args.outDir, "distillation", "val.jsonl"),
  );
  const outTestSha = sha256File(
    path.join(args.outDir, "distillation", "test.jsonl"),
  );
  const outTrainSha = sha256File(
    path.join(args.outDir, "distillation", "train.jsonl"),
  );
  const outTrainV3IbSha = sha256File(trainV3IbPath);

  const optionalSha = (fileName: string): string | undefined => {
    const p = path.join(args.outDir, "distillation", fileName);
    return fs.existsSync(p) ? sha256File(p) : undefined;
  };

  if (
    outManifestSha !== srcManifestSha ||
    outDistManifestSha !== srcManifestSha
  ) {
    throw new Error(
      `v3-ib frozen-eval-manifest.json SHA-256 parity failure: source=${srcManifestSha}, out=${outManifestSha}, dist=${outDistManifestSha}`,
    );
  }
  if (outValSha !== srcValSha) {
    throw new Error(
      `v3-ib distillation/val.jsonl SHA-256 parity failure: source=${srcValSha}, out=${outValSha}`,
    );
  }
  if (outTestSha !== srcTestSha) {
    throw new Error(
      `v3-ib distillation/test.jsonl SHA-256 parity failure: source=${srcTestSha}, out=${outTestSha}`,
    );
  }
  if (!args.allowCustomManifest) {
    if (outManifestSha !== EXPECTED_FROZEN_MANIFEST_SHA256) {
      throw new Error(
        `v3-ib frozen-eval-manifest.json lock mismatch: expected ${EXPECTED_FROZEN_MANIFEST_SHA256}, got ${outManifestSha}`,
      );
    }
    if (outValSha !== EXPECTED_VAL_JSONL_SHA256) {
      throw new Error(
        `v3-ib distillation/val.jsonl lock mismatch: expected ${EXPECTED_VAL_JSONL_SHA256}, got ${outValSha}`,
      );
    }
    if (outTestSha !== EXPECTED_TEST_JSONL_SHA256) {
      throw new Error(
        `v3-ib distillation/test.jsonl lock mismatch: expected ${EXPECTED_TEST_JSONL_SHA256}, got ${outTestSha}`,
      );
    }
  }
  if (!compiledSummary.splitSummary.zeroContaminationVerified) {
    throw new Error("v3-ib zeroContaminationVerified is false!");
  }
  if (
    compiledSummary.deduplication.duplicateIdsSkipped.length > 0 ||
    compiledSummary.deduplication.nearDuplicateIdsSkipped.length > 0
  ) {
    throw new Error(
      `v3-ib deduplication skipped items unexpectedly: dupIds=${compiledSummary.deduplication.duplicateIdsSkipped.length}, nearDup=${compiledSummary.deduplication.nearDuplicateIdsSkipped.length}`,
    );
  }
  if (
    compiledSummary.splitSummary.itemCounts.val !== heldOutValIds.size ||
    compiledSummary.splitSummary.itemCounts.test !== heldOutTestIds.size
  ) {
    throw new Error(
      `Held-out item counts changed unexpectedly: val=${compiledSummary.splitSummary.itemCounts.val} (expected ${heldOutValIds.size}), test=${compiledSummary.splitSummary.itemCounts.test} (expected ${heldOutTestIds.size})`,
    );
  }

  return {
    outDir: args.outDir,
    sourceShardCount,
    sourceItemCount,
    heldOutRecordsPreservedUntouched,
    trainRepairs,
    newIbItemCount: newIbTraces.length,
    totalCompiledItems: compiledSummary.totalCompiledItems,
    overallPassRate: compiledSummary.attemptMetrics.overallPassRate,
    zeroContaminationVerified:
      compiledSummary.splitSummary.zeroContaminationVerified,
    preservedArtifacts,
    ibShardReports,
    splitItemCounts: compiledSummary.splitSummary.itemCounts,
    sha256Receipts: {
      frozenEvalManifest: outManifestSha,
      valJsonl: outValSha,
      testJsonl: outTestSha,
      trainJsonl: outTrainSha,
      trainV3IbJsonl: outTrainV3IbSha,
      trainV3AlevelPolishJsonl: optionalSha("train-v3-alevel-polish.jsonl"),
      trainV3AlevelJsonl: optionalSha("train-v3-alevel.jsonl"),
      trainV3NcukJsonl: optionalSha("train-v3-ncuk.jsonl"),
    },
  };
}

function main(): void {
  const args = parseBuildBankV3IbArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  const result = runBuildBankV3Ib(args);
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  }
}
