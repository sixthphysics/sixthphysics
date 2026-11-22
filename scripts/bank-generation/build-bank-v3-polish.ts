import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED,
  ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED,
  ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED,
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
  generateAlevelCoreGapsCandidates,
  generateAlevelCrossboardCandidates,
  generateAlevelOptionsGapsCandidates,
  getDomainAdapter,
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
import {
  formatMicroScientificUnicode,
  sanitizePublicItemText,
} from "../../lib/sixthphysics-web/public-item-sanitizer";
import { ALEVEL_V3_SHARD_SPECS } from "./build-bank-v3-alevel";
import { buildDeterministicDomainToolSchemas } from "./export-domain-schemas";

export const EXPECTED_FROZEN_MANIFEST_SHA256 =
  "0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67" as const;
export const EXPECTED_VAL_JSONL_SHA256 =
  "a094cab46b48ea1c08300ed172fc13d8660a0a1cc5fe1021e273552d1ac6c846" as const;
export const EXPECTED_TEST_JSONL_SHA256 =
  "fd6888e53f0c98ccd0b5f792e1f6bf223f6067ef400b270dd2cb9463310b1252" as const;

export const DEFAULT_SOURCE_BANK_DIR = "dataset/sixthphysics-bank";
export const DEFAULT_V3_POLISH_BANK_OUT_DIR =
  "dataset/sixthphysics-bank-v3-polish";
export const DEFAULT_V3_POLISH_TIMESTAMP = "2026-11-21T16:00:00.000Z";

export interface AlevelPolishShardSpec {
  readonly shardId: string;
  readonly baseSeed: number;
  readonly generate: (options: {
    baseSeed: number;
    generatorModel: string;
  }) => CandidateQuestionInput[];
}

export const EXPECTED_REGENERATED_ALEVEL_V3_ITEM_COUNT = 869 as const;

/**
 * Existing 100%-train UK A-Level v3 shards regenerated from their fixed
 * generators (5 shards = 869 items, 0 held-out items) so structural fixes
 * (AQA 3.13 exclusions + SVGs, log-linearization Y13 tags, g = 9.81,
 * standing-wave terminology, etc.) land in both shards and distillation JSONL.
 */
export const ALEVEL_V3_REGENERATE_SHARD_SPECS: readonly AlevelPolishShardSpec[] =
  ALEVEL_V3_SHARD_SPECS;

/**
 * Registered UK A-Level v3 polish shard generators (disjoint seed ranges 78_000_000+):
 *   - alevel-v3-core-gaps    (baseSeed: 78_000_000, 144 items)
 *   - alevel-v3-options-gaps (baseSeed: 79_000_000, 168 items)
 *   - alevel-v3-crossboard   (baseSeed: 80_000_000, 96 items)
 */
export const ALEVEL_POLISH_SHARD_SPECS: readonly AlevelPolishShardSpec[] = [
  {
    shardId: "alevel-v3-core-gaps",
    baseSeed: ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED,
    generate: ({ baseSeed, generatorModel }) =>
      generateAlevelCoreGapsCandidates({ baseSeed, generatorModel }),
  },
  {
    shardId: "alevel-v3-options-gaps",
    baseSeed: ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED,
    generate: ({ baseSeed, generatorModel }) =>
      generateAlevelOptionsGapsCandidates({ baseSeed, generatorModel }),
  },
  {
    shardId: "alevel-v3-crossboard",
    baseSeed: ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED,
    generate: ({ baseSeed, generatorModel }) =>
      generateAlevelCrossboardCandidates({ baseSeed, generatorModel }),
  },
];

const ALEVEL_PRACTICAL_HINT_RE =
  /\b(?:required practical|rp\d+|error bar|worst[- ]fit|micrometer|vernier|oscilloscope|uncertainty|percentage uncertainty|precaution|log[- ]linear|lineariz|search coil|top[- ]pan|inverse[- ]square)\b/i;

export function inferAlevelPolishQuestionStyle(
  candidate: CandidateQuestionInput,
): QuestionStyleTag {
  if (candidate.questionStyle) {
    return candidate.questionStyle;
  }

  const kind = String(candidate.scenarioSpec.kind ?? "").toLowerCase();
  const archetype = candidate.templateArchetype.toLowerCase();
  const isPracticalKind =
    kind.startsWith("al-prac-") ||
    archetype.startsWith("al-prac-") ||
    ALEVEL_PRACTICAL_HINT_RE.test(archetype);

  if (candidate.format === "mcq") {
    if (candidate.targetMode === "qualitative") {
      if (
        /\b(?:define|definition of|best defines|state what is meant by)\b/i.test(
          candidate.stem,
        )
      ) {
        return "definition";
      }
      if (isPracticalKind || ALEVEL_PRACTICAL_HINT_RE.test(candidate.stem)) {
        return "experimental";
      }
      if (/\bsketch\b/i.test(candidate.stem) || archetype.includes("sketch")) {
        return "sketch";
      }
      return "qualitative";
    }
    if (isPracticalKind) {
      return "experimental";
    }
    return "calculation";
  }

  const parts = candidate.parts ?? [];
  const hasQualPart = parts.some((p) => p.targetMode === "qualitative");
  const allQual =
    candidate.targetMode === "qualitative" ||
    (parts.length > 0 && parts.every((p) => p.targetMode === "qualitative"));
  const firstPrompt = parts[0]?.prompt ?? "";
  const allPrompts = [candidate.stem, ...parts.map((p) => p.prompt)].join(" ");

  if (allQual) {
    if (isPracticalKind || ALEVEL_PRACTICAL_HINT_RE.test(allPrompts)) {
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

  if (isPracticalKind) {
    return "experimental";
  }
  if (candidate.totalMarks >= 8 || hasQualPart) {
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

export interface ParsedBuildBankV3PolishArgs {
  sourceBankDir: string;
  outDir: string;
  generatorModel: string;
  nearDuplicateThreshold: number;
  allowCustomManifest: boolean;
  help: boolean;
}

export interface BuildBankV3PolishOptions {
  readonly shardSpecs?: readonly AlevelPolishShardSpec[];
  readonly regenerateShardSpecs?: readonly AlevelPolishShardSpec[];
  readonly compiledAt?: string;
}

export interface TrainRepairCounters {
  totalRepairedRecords: number;
  textSanitized: number;
  accelerometerReroutedTo361: number;
  croVrmsSetToY13: number;
  isobaricFirstLawReroutedTo311: number;
  opt311AdiabaticWonFixed: number;
  ncukCrossTaggedToAlevel: number;
}

export interface BuildBankV3PolishResult {
  outDir: string;
  sourceShardCount: number;
  sourceItemCount: number;
  heldOutRecordsPreservedUntouched: number;
  trainRepairs: TrainRepairCounters;
  regeneratedAlevelV3ItemCount: number;
  regeneratedShardReports: Array<{
    shardId: string;
    sourceCount: number;
    generatedCount: number;
    ingestedCount: number;
  }>;
  newPolishItemCount: number;
  totalCompiledItems: number;
  overallPassRate: number;
  zeroContaminationVerified: boolean;
  preservedArtifacts: string[];
  polishShardReports: Array<{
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
    trainV3AlevelPolishJsonl: string;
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

const NCUK_CROSSTAG_TARGETS: Readonly<Record<string, SyllabusTag>> = {
  "archimedes-upthrust-and-solution-density": {
    syllabus: "alevel",
    level: "Y12",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-2-materials-young-modulus",
  },
  "hydrostatic-gauge-absolute-base-force": {
    syllabus: "alevel",
    level: "Y12",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-2-materials-young-modulus",
  },
  "layered-tank-and-utube-hydrostatics": {
    syllabus: "alevel",
    level: "Y12",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-2-materials-young-modulus",
  },
  "brownian-motion-smoke-cell-evidence": {
    syllabus: "alevel",
    level: "Y13",
    topicId: "alevel-sec6-further-mechanics-thermal",
    subtopicId: "alevel-3-6-2-thermal-physics",
  },
};

function repairZeroClampedEnergiesInText(
  text: string,
  vq: Record<string, unknown>,
): string {
  let out = text;
  const replaceVal = (
    key: string,
    pattern: RegExp,
    unitSuffix: string,
  ): void => {
    const val = vq[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      const formatted = formatMicroScientificUnicode(val);
      out = out.replace(pattern, `$1${formatted}${unitSuffix}`);
    }
  };
  replaceVal("ionizationEnergyJ", /(ΔE(?:[^.\n]|\.\d)*?=\s*)0\.00\s*J\b/g, " J");
  replaceVal(
    "photonEnergyJ",
    /(E(?:_J)?\s*=\s*hc\s*\/\s*λ(?:[^.\n]|\.\d)*?=\s*)0\.00\s*J\b/g,
    " J",
  );
  replaceVal("workFunctionJ", /(Φ\s*=\s*(?:[^.\n;]|\.\d)*?=\s*)0\.00\s*J\b/g, " J");
  replaceVal("maxKineticEnergyJ", /(Eₖ,ₘₐₓ\s*=\s*)0\.00\s*J\b/g, " J");
  replaceVal(
    "kineticEnergyJ",
    /(Eₖ(?:,J)?\s*=\s*(?:qV|½\([^)]+\)\([^)]+\)²)\s*=\s*)0\.00\s*J\b/g,
    " J",
  );
  replaceVal(
    "momentumNs",
    /(p\s*=\s*(?:√\([^)]+\)|mv|mₙv)(?:[^.\n]|\.\d)*?=\s*)0\.00\s*N\s*s\b/g,
    " N s",
  );
  return out;
}

function fixAdiabaticOpt311WonSign(text: string): string {
  // Align train Option 3.11 adiabatic work statements to AQA Q = ΔU + W (work BY gas)
  // while keeping magnitudes identical to solver-verified values.
  let out = text;
  out = out.replace(
    /\bWith Q = 0,\s*W_on = \+?ΔU\b/g,
    "With Q = 0 and AQA sign convention Q = ΔU + W (work done by gas), |W| = ΔU (work done on gas = −W)",
  );
  out = out.replace(
    /\bW_on = \+?ΔU\b/g,
    "−W_by = ΔU",
  );
  return out;
}

function inferMcqTargetKeyAndMode(
  bankItem: SixthPhysicsBankItem,
  hiddenQuantities: readonly string[],
  questionPlan?: CandidateQuestionPlan,
): { targetQuantityKey?: string; targetMode: "quantitative" | "qualitative" } {
  const vq = bankItem.verifiedQuantities;

  // 1. Check questionPlan.targetSummary ("... targeting <key>"), preserving colon-delimited keys like `leg:0:workOnGasJ`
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

  // 2. Single hidden quantity
  if (hiddenQuantities.length === 1 && hiddenQuantities[0] in vq) {
    const key = hiddenQuantities[0];
    return {
      targetQuantityKey: key,
      targetMode: typeof vq[key] === "number" ? "quantitative" : "qualitative",
    };
  }

  // 3. Match correct option against hiddenQuantities first, then all verifiedQuantities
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

    // Pass A: exact signed numeric match first so `workOnGasJ = +1458` beats `netWorkJ = -1458`
    for (const key of searchOrder) {
      const val = vq[key];
      if (
        typeof val === "number" &&
        Number.isFinite(val) &&
        textContainsNumericValue(correctOpt.text, val, {
          significantFigures: 3,
          relativeTolerance: 0.01,
          allowMagnitudeMatch: false,
        })
      ) {
        return { targetQuantityKey: key, targetMode: "quantitative" };
      }
    }

    // Pass B: magnitude match fallback (for directional prose answers)
    for (const key of searchOrder) {
      const val = vq[key];
      if (
        typeof val === "number" &&
        Number.isFinite(val) &&
        textContainsNumericValue(correctOpt.text, val, {
          significantFigures: 3,
          relativeTolerance: 0.01,
          allowMagnitudeMatch: true,
        })
      ) {
        return { targetQuantityKey: key, targetMode: "quantitative" };
      }
    }

    // Pass C: qualitative classification match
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
    if (Math.abs(value) > 1e-12) {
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

  // 1. All nested SI-unit numbers in scenarioSpec that appear in the verified original stem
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

  // 2. Also preserve literal numeric values stated directly in the verified original stem
  const extracted = extractNumbersFromPhysicsText(originalStem);
  for (let i = 0; i < extracted.length; i += 1) {
    const entry = extracted[i];
    const candidates = [
      entry.rawValue,
      ...(typeof entry.siBaseValue === "number" ? [entry.siBaseValue] : []),
    ];
    for (const val of candidates) {
      if (!Number.isFinite(val) || Math.abs(val) <= 1e-12) continue;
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

/**
 * Deterministically repairs a single **train-split** `VerifiedShardRecord`
 * (never called on held-out val/test records!) and re-verifies every modified
 * item through `verifyCandidateWithGate` + `validateQwenDistillationTrace`.
 *
 * Returns `{ modified: false, record }` when no defect applies so untouched
 * train records remain byte-for-byte identical.
 */
export function repairTrainShardRecord(
  rec: VerifiedShardRecord,
  counters: TrainRepairCounters,
  nearDuplicateThreshold: number,
): { modified: boolean; record: VerifiedShardRecord } {
  const item = rec.bankItem;
  const archetype = item.provenance.templateArchetype.toLowerCase();
  const step1 = extractStep1Payload(rec);

  let syllabiChanged = false;
  let nextSyllabi: SyllabusTag[] = item.syllabi.map((tag) => ({ ...tag }));

  // 1. Re-route accelerometer-plumb-line-and-curve-skid A-Level tag -> 3.6.1 Y13
  if (archetype === "accelerometer-plumb-line-and-curve-skid") {
    nextSyllabi = nextSyllabi.map((tag) => {
      if (
        tag.syllabus === "alevel" &&
        (tag.topicId !== "alevel-sec6-further-mechanics-thermal" ||
          tag.subtopicId !== "alevel-3-6-1-periodic-motion-shm" ||
          tag.level !== "Y13")
      ) {
        syllabiChanged = true;
        counters.accelerometerReroutedTo361 += 1;
        return {
          syllabus: "alevel",
          level: "Y13",
          topicId: "alevel-sec6-further-mechanics-thermal",
          subtopicId: "alevel-3-6-1-periodic-motion-shm",
        };
      }
      return tag;
    });
  }

  // 2. Fix al-prac-instruments-cro V_rms items -> Y13 (preventing Y12 AS leak)
  if (archetype === "al-prac-instruments-cro") {
    const joinedCheck = [
      item.id,
      item.stem,
      item.workedSolution,
      ...(item.parts ?? []).map((p) => p.prompt),
    ].join(" ");
    const testsVrms =
      /\b(?:v_?(?:rms|\\mathrm\{rms\}|\\text\{rms\})|vrms|root[- ]mean[- ]square)\b/i.test(
        joinedCheck,
      ) || joinedCheck.includes("V_{\\mathrm{rms}}");
    if (testsVrms) {
      nextSyllabi = nextSyllabi.map((tag) => {
        if (tag.syllabus === "alevel" && tag.level !== "Y13") {
          syllabiChanged = true;
          counters.croVrmsSetToY13 += 1;
          return { ...tag, level: "Y13" };
        }
        return tag;
      });
    }
  }

  // 3. Re-route isobaric-isochoric-open-first-law A-Level tag from Core 3.6.2 -> Option 3.11
  if (archetype === "isobaric-isochoric-open-first-law") {
    nextSyllabi = nextSyllabi.map((tag) => {
      if (
        tag.syllabus === "alevel" &&
        (tag.topicId !== "alevel-options-9-13" ||
          tag.subtopicId !== "alevel-3-11-engineering-physics")
      ) {
        syllabiChanged = true;
        counters.isobaricFirstLawReroutedTo311 += 1;
        return {
          syllabus: "alevel",
          level: "Y13",
          topicId: "alevel-options-9-13",
          subtopicId: "alevel-3-11-engineering-physics",
        };
      }
      return tag;
    });
  }

  // 4. Cross-tag the 56 NCUK Archimedes/hydrostatics/Brownian train items into A-Level 3.4.2/3.6.2
  const crossTagTarget = NCUK_CROSSTAG_TARGETS[archetype];
  if (
    crossTagTarget &&
    !nextSyllabi.some((tag) => tag.syllabus === "alevel")
  ) {
    nextSyllabi.push({ ...crossTagTarget });
    syllabiChanged = true;
    counters.ncukCrossTaggedToAlevel += 1;
  }

  // 5. Text sanitization & Option 3.11 W_on fix
  const isAlevel = nextSyllabi.some((t) => t.syllabus === "alevel");
  const isNcuk = nextSyllabi.some((t) => t.syllabus === "ncuk");
  const isStandingWaves331 = nextSyllabi.some(
    (t) =>
      t.syllabus === "alevel" &&
      t.subtopicId === "alevel-3-3-1-progressive-stationary-waves",
  );
  const isOpt311Adiabatic =
    archetype === "adiabatic-monatomic-expansion-compression" &&
    nextSyllabi.some(
      (t) =>
        t.syllabus === "alevel" &&
        t.subtopicId === "alevel-3-11-engineering-physics",
    );

  let adiabaticWonTouched = false;
  const cleanField = (value: string): string => {
    let out = sanitizePublicItemText(value, {
      isAlevel,
      // Scrub AQA 3.3.1.3 forbidden standing-wave terminology across all A-Level 3.3.1 items
      isNcuk: isStandingWaves331 ? false : isNcuk,
      scenarioSpec: step1.scenarioSpec,
      verifiedQuantities: item.verifiedQuantities,
    });
    out = repairZeroClampedEnergiesInText(out, item.verifiedQuantities);
    if (isAlevel) {
      out = out.replace(
        /\ban AC3\.1 matter practical\b/gi,
        "a laboratory kinetic-theory practical",
      );
    }
    if (isOpt311Adiabatic && /\bW_on\s*=\s*\+?ΔU\b/.test(out)) {
      const fixed = fixAdiabaticOpt311WonSign(out);
      if (fixed !== out) {
        adiabaticWonTouched = true;
        out = fixed;
      }
    }
    return out;
  };

  const nextStem = cleanField(item.stem);
  const nextWorkedSolution = cleanField(item.workedSolution);
  const nextMarkScheme = item.markScheme.map((pt) => ({
    ...pt,
    criterion: cleanField(pt.criterion),
  }));
  const nextOptions = item.options
    ? (item.options.map((opt) => ({
        ...opt,
        text: cleanField(opt.text),
        ...(typeof opt.distractorRationale === "string"
          ? { distractorRationale: cleanField(opt.distractorRationale) }
          : {}),
      })) as [McqOptionItem, McqOptionItem, McqOptionItem, McqOptionItem])
    : undefined;
  const nextParts = item.parts
    ? item.parts.map((part) => ({
        ...part,
        prompt: cleanField(part.prompt),
        expectedAnswer: cleanField(part.expectedAnswer),
        workingSteps: part.workingSteps.map((s) => cleanField(s)),
      }))
    : undefined;

  const textChanged =
    nextStem !== item.stem ||
    nextWorkedSolution !== item.workedSolution ||
    JSON.stringify(nextMarkScheme) !== JSON.stringify(item.markScheme) ||
    JSON.stringify(nextOptions) !== JSON.stringify(item.options) ||
    JSON.stringify(nextParts) !== JSON.stringify(item.parts);

  if (!syllabiChanged && !textChanged) {
    return { modified: false, record: rec };
  }

  if (textChanged) {
    counters.textSanitized += 1;
  }
  if (adiabaticWonTouched) {
    counters.opt311AdiabaticWonFixed += 1;
  }

  // Reconstruct CandidateQuestionInput and verify through the full deterministic package gate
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
    ...(item.questionStyle ? { questionStyle: item.questionStyle } : {}),
    difficulty: item.difficulty,
    domain: item.provenance.domain,
    scenarioSpec: step1.scenarioSpec,
    hiddenQuantities: step1.hiddenQuantities,
    // Preserve all numeric givens already verified in the original student stem
    // (stripping the non-physical syllabus code "AC3.1" when scrubbed from prose)
    requiredGivens: derivePreservedStemGivens(
      isAlevel
        ? item.stem.replace(
            /\ban AC3\.1 matter practical\b/gi,
            "a laboratory kinetic-theory practical",
          )
        : item.stem,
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
          ...(structuredAllQualitative ? { targetMode: "qualitative" as const } : {}),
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
      `Repaired train record "${item.id}" in shard "${rec.shardId}" failed verifyCandidateWithGate: ${JSON.stringify(gateExec.evaluation.issues)}`,
    );
  }

  const nextBankItem: SixthPhysicsBankItem = {
    ...item,
    syllabi: nextSyllabi,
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
      `Repaired train trace "${nextTrace.traceId}" failed validation: ${traceCheck.issues.join("; ")}`,
    );
  }

  counters.totalRepairedRecords += 1;

  return {
    modified: true,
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
    "  npx tsx scripts/bank-generation/build-bank-v3-polish.ts [options]",
    "",
    "Options:",
    `  --source-dir <dir>         Source locked bank directory (default: ${DEFAULT_SOURCE_BANK_DIR})`,
    `  --out-dir <dir>            Target v3 polish bank directory (default: ${DEFAULT_V3_POLISH_BANK_OUT_DIR})`,
    "  --generator-model <id>     Provenance generator model tag (default: gemini-4-carbon-high)",
    "  --allow-custom-manifest    Skip official SHA-256 constants check (still asserts exact parity with --source-dir)",
    "  --help                     Show this usage message",
  ].join("\n");
  console.log(usage);
}

export function parseBuildBankV3PolishArgs(
  argv: readonly string[],
): ParsedBuildBankV3PolishArgs {
  const parsed: ParsedBuildBankV3PolishArgs = {
    sourceBankDir: path.resolve(process.cwd(), DEFAULT_SOURCE_BANK_DIR),
    outDir: path.resolve(process.cwd(), DEFAULT_V3_POLISH_BANK_OUT_DIR),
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

export function runBuildBankV3Polish(
  args: ParsedBuildBankV3PolishArgs,
  options: BuildBankV3PolishOptions = {},
): BuildBankV3PolishResult {
  if (path.resolve(args.sourceBankDir) === path.resolve(args.outDir)) {
    throw new Error(
      "--source-dir and --out-dir must be distinct so concurrent readers of the source bank are undisturbed",
    );
  }

  const shardSpecs = options.shardSpecs ?? ALEVEL_POLISH_SHARD_SPECS;
  const regenerateShardSpecs =
    options.regenerateShardSpecs ?? ALEVEL_V3_REGENERATE_SHARD_SPECS;
  const regenerateMap = new Map<string, AlevelPolishShardSpec>(
    regenerateShardSpecs.map((spec) => [spec.shardId, spec]),
  );
  const compiledAt = options.compiledAt ?? DEFAULT_V3_POLISH_TIMESTAMP;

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

  // 1. Copy all existing shards (30 shards = 9,140 items):
  //    - Every held-out val (645) and test (586) record is copied 100% byte-for-byte untouched.
  //    - Train-split records with known defects are deterministically repaired & verified
  //      through verifyCandidateWithGate + validateQwenDistillationTrace.
  const seenIds = new Set<string>();
  const seenSeeds = new Set<number>();
  const seenStemFingerprints = new Set<string>();
  const globalShinglesPool: Array<ReadonlySet<string>> = [];
  const copiedShardIds = new Set<string>();
  let sourceShardCount = 0;
  let sourceItemCount = 0;
  let heldOutRecordsPreservedUntouched = 0;

  const trainRepairs: TrainRepairCounters = {
    totalRepairedRecords: 0,
    textSanitized: 0,
    accelerometerReroutedTo361: 0,
    croVrmsSetToY13: 0,
    isobaricFirstLawReroutedTo311: 0,
    opt311AdiabaticWonFixed: 0,
    ncukCrossTaggedToAlevel: 0,
  };

  const replacedSourceCounts = new Map<string, number>();

  const srcShardFiles = fs.readdirSync(srcShardsDir).sort();
  for (const fileName of srcShardFiles) {
    if (!fileName.endsWith(".jsonl")) continue;
    const srcFile = path.join(srcShardsDir, fileName);
    const dstFile = path.join(outShardsDir, fileName);

    if (fileName.endsWith(".attempts.jsonl")) {
      const attemptShardId = fileName.slice(0, -".attempts.jsonl".length);
      if (regenerateMap.has(attemptShardId)) {
        // Fresh attempts log will be produced when this train shard is regenerated.
        continue;
      }
      fs.copyFileSync(srcFile, dstFile);
      continue;
    }

    const shardId = fileName.slice(0, -".jsonl".length);
    sourceShardCount += 1;

    const rawLines = fs
      .readFileSync(srcFile, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0);

    if (regenerateMap.has(shardId)) {
      // Strictly assert 0 held-out items before scheduling full shard regeneration.
      for (const rawLine of rawLines) {
        const rec = JSON.parse(rawLine) as VerifiedShardRecord;
        sourceItemCount += 1;
        const isHeldOut =
          heldOutIds.has(rec.bankItem.id) ||
          rec.distillationTrace.split === "val" ||
          rec.distillationTrace.split === "test";
        if (isHeldOut) {
          throw new Error(
            `Refusing to regenerate shard "${shardId}" because item "${rec.bankItem.id}" belongs to locked held-out split "${rec.distillationTrace.split}"`,
          );
        }
      }
      replacedSourceCounts.set(shardId, rawLines.length);
      continue;
    }

    copiedShardIds.add(shardId);

    let shardHasModifiedTrainRecord = false;
    const outLines: string[] = [];

    for (const rawLine of rawLines) {
      const rec = JSON.parse(rawLine) as VerifiedShardRecord;
      sourceItemCount += 1;

      const isHeldOut =
        heldOutIds.has(rec.bankItem.id) ||
        rec.distillationTrace.split === "val" ||
        rec.distillationTrace.split === "test";

      if (isHeldOut) {
        // Strict lock: keep EVERY held-out record 100% byte-for-byte untouched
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

      const repaired = repairTrainShardRecord(
        rec,
        trainRepairs,
        args.nearDuplicateThreshold,
      );
      if (repaired.modified) {
        shardHasModifiedTrainRecord = true;
        outLines.push(JSON.stringify(repaired.record));
      } else {
        outLines.push(rawLine);
      }

      const effectiveRec = repaired.record;
      seenIds.add(effectiveRec.bankItem.id);
      seenSeeds.add(effectiveRec.bankItem.provenance.seed);
      seenStemFingerprints.add(effectiveRec.bankItem.provenance.stemFingerprint);
      globalShinglesPool.push(computeShingleSet(effectiveRec.bankItem.stem));
    }

    if (shardHasModifiedTrainRecord) {
      fs.writeFileSync(dstFile, outLines.join("\n") + "\n", "utf8");
    } else {
      fs.copyFileSync(srcFile, dstFile);
    }
  }

  const generateAndIngestShard = (
    spec: AlevelPolishShardSpec,
    label: string,
  ): {
    generatedCount: number;
    ingestedCount: number;
    records: VerifiedShardRecord[];
  } => {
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
          rawCand.questionStyle ?? inferAlevelPolishQuestionStyle(rawCand),
        generatorModel: rawCand.generatorModel ?? args.generatorModel,
      };
      const familyGroupKey = buildFamilyGroupKey({
        conceptId: candidate.conceptId,
        templateArchetype: candidate.templateArchetype,
        sourceParentId: candidate.sourceParentId,
      });
      const sourceGroupKey = buildSourceGroupKey(candidate.sourceParentId);

      // Strict held-out isolation: never collide with frozen val/test families
      if (
        heldOutGroups.has(familyGroupKey) ||
        (sourceGroupKey !== undefined && heldOutGroups.has(sourceGroupKey))
      ) {
        throw new Error(
          `${label} candidate "${candidate.id}" in shard "${spec.shardId}" collides with locked held-out family "${familyGroupKey}"`,
        );
      }
      if (seenIds.has(candidate.id)) {
        throw new Error(
          `Duplicate candidate id "${candidate.id}" in ${label} shard "${spec.shardId}"`,
        );
      }
      if (seenSeeds.has(candidate.seed)) {
        throw new Error(
          `Duplicate seed ${candidate.seed} on candidate "${candidate.id}" in ${label} shard "${spec.shardId}"`,
        );
      }

      const stemFp = computeStemFingerprint(candidate.stem);
      if (seenStemFingerprints.has(stemFp)) {
        throw new Error(
          `Duplicate stem fingerprint on ${label} candidate "${candidate.id}" in shard "${spec.shardId}"`,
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
          `Near-duplicate stem (>= ${args.nearDuplicateThreshold}) on ${label} candidate "${candidate.id}" in shard "${spec.shardId}"`,
        );
      }

      const gateExec = verifyCandidateWithGate(candidate, {
        existingShardItems: [],
        nearDuplicateSimilarityThreshold: args.nearDuplicateThreshold,
      });
      if (!gateExec.evaluation.valid || !gateExec.solveOutput) {
        throw new Error(
          `${label} candidate "${candidate.id}" in shard "${spec.shardId}" failed package-gate: ${JSON.stringify(gateExec.evaluation.issues)}`,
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

    return {
      generatedCount: generated.length,
      ingestedCount: ingestSummary.ingestedCount,
      records: finalRecords,
    };
  };

  // 1b. Regenerate modified existing A-Level v3 train shards from their fixed generators
  const regeneratedShardReports: Array<{
    shardId: string;
    sourceCount: number;
    generatedCount: number;
    ingestedCount: number;
  }> = [];
  const regeneratedAlevelV3Traces: QwenDistillationTrace[] = [];

  for (const spec of regenerateShardSpecs) {
    const expectedSourceCount = replacedSourceCounts.get(spec.shardId);
    if (expectedSourceCount === undefined) {
      continue;
    }

    const regen = generateAndIngestShard(spec, "Regenerated A-Level v3");
    if (regen.ingestedCount !== expectedSourceCount) {
      throw new Error(
        `Regenerated shard "${spec.shardId}" count mismatch: source=${expectedSourceCount}, regenerated=${regen.ingestedCount}`,
      );
    }

    if (spec.shardId === "alevel-v3-practicals") {
      for (const rec of regen.records) {
        if (
          rec.bankItem.provenance.templateArchetype.startsWith(
            "al-prac-log-linearization-",
          )
        ) {
          const allY13 = rec.bankItem.syllabi.every(
            (t) => t.syllabus !== "alevel" || t.level === "Y13",
          );
          if (!allY13) {
            throw new Error(
              `Regenerated log-linearization item "${rec.bankItem.id}" does not have level: "Y13"`,
            );
          }
        }
      }
    }

    for (const rec of regen.records) {
      regeneratedAlevelV3Traces.push(rec.distillationTrace);
    }
    copiedShardIds.add(spec.shardId);
    regeneratedShardReports.push({
      shardId: spec.shardId,
      sourceCount: expectedSourceCount,
      generatedCount: regen.generatedCount,
      ingestedCount: regen.ingestedCount,
    });
  }

  if (!args.allowCustomManifest && regenerateShardSpecs.length > 0) {
    if (regeneratedShardReports.length !== regenerateShardSpecs.length) {
      throw new Error(
        `Expected all ${regenerateShardSpecs.length} existing A-Level v3 shards to regenerate, got ${regeneratedShardReports.length}`,
      );
    }
    if (
      regeneratedAlevelV3Traces.length !==
      EXPECTED_REGENERATED_ALEVEL_V3_ITEM_COUNT
    ) {
      throw new Error(
        `Regenerated A-Level v3 item parity mismatch: expected ${EXPECTED_REGENERATED_ALEVEL_V3_ITEM_COUNT}, got ${regeneratedAlevelV3Traces.length}`,
      );
    }
  }

  // 2. Generate, gate-verify, and ingest all registered A-Level polish shards
  const polishShardReports: Array<{
    shardId: string;
    generatedCount: number;
    ingestedCount: number;
  }> = [];
  const newPolishTraces: QwenDistillationTrace[] = [];

  for (const spec of shardSpecs) {
    if (copiedShardIds.has(spec.shardId)) {
      throw new Error(
        `A-Level polish shard "${spec.shardId}" collides with an existing copied source shard in ${srcShardsDir}`,
      );
    }

    const polishResult = generateAndIngestShard(spec, "A-Level polish");
    for (const rec of polishResult.records) {
      newPolishTraces.push(rec.distillationTrace);
    }

    polishShardReports.push({
      shardId: spec.shardId,
      generatedCount: polishResult.generatedCount,
      ingestedCount: polishResult.ingestedCount,
    });
  }

  // 3. Compile full polished bank with locked held-out evaluation splits
  const compiledSummary = compileBankFromShards({
    shardsDir: outShardsDir,
    outDir: args.outDir,
    frozenManifest,
    lockHeldOut: true,
    compiledAt,
    nearDuplicateSimilarityThreshold: args.nearDuplicateThreshold,
  });

  // 4. Preserve historical & v3 baseline artifacts from --source-dir
  const preservedArtifacts: string[] = [];
  const artifactsToPreserve = [
    path.join("distillation", "train-v1-2413.jsonl"),
    path.join("distillation", "train-v3-ncuk.jsonl"),
    ...(regeneratedAlevelV3Traces.length === 0
      ? [path.join("distillation", "train-v3-alevel.jsonl")]
      : []),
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

  // 4b. When existing alevel-v3-* shards were regenerated, rewrite
  //     distillation/train-v3-alevel.jsonl from their clean regenerated traces.
  if (regeneratedAlevelV3Traces.length > 0) {
    regeneratedAlevelV3Traces.sort((a, b) => a.itemId.localeCompare(b.itemId));
    for (const trace of regeneratedAlevelV3Traces) {
      const check = validateQwenDistillationTrace(trace);
      if (!check.valid) {
        throw new Error(
          `Invalid regenerated A-Level v3 trace "${trace.traceId}": ${check.issues.join("; ")}`,
        );
      }
    }
    const trainV3AlevelPath = path.join(
      args.outDir,
      "distillation",
      "train-v3-alevel.jsonl",
    );
    fs.writeFileSync(
      trainV3AlevelPath,
      regeneratedAlevelV3Traces.map((t) => JSON.stringify(t)).join("\n") + "\n",
      "utf8",
    );
  }

  // 5. Write standalone distillation/train-v3-alevel-polish.jsonl alongside updated train.jsonl
  newPolishTraces.sort((a, b) => a.itemId.localeCompare(b.itemId));
  for (const trace of newPolishTraces) {
    const check = validateQwenDistillationTrace(trace);
    if (!check.valid) {
      throw new Error(
        `Invalid A-Level polish trace "${trace.traceId}": ${check.issues.join("; ")}`,
      );
    }
  }
  const trainV3PolishPath = path.join(
    args.outDir,
    "distillation",
    "train-v3-alevel-polish.jsonl",
  );
  fs.writeFileSync(
    trainV3PolishPath,
    newPolishTraces.length > 0
      ? newPolishTraces.map((t) => JSON.stringify(t)).join("\n") + "\n"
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
  const outTrainV3PolishSha = sha256File(trainV3PolishPath);
  const preservedAlevelPath = path.join(
    args.outDir,
    "distillation",
    "train-v3-alevel.jsonl",
  );
  const outTrainV3AlevelSha = fs.existsSync(preservedAlevelPath)
    ? sha256File(preservedAlevelPath)
    : undefined;
  const preservedNcukPath = path.join(
    args.outDir,
    "distillation",
    "train-v3-ncuk.jsonl",
  );
  const outTrainV3NcukSha = fs.existsSync(preservedNcukPath)
    ? sha256File(preservedNcukPath)
    : undefined;

  if (
    outManifestSha !== srcManifestSha ||
    outDistManifestSha !== srcManifestSha
  ) {
    throw new Error(
      `v3-polish frozen-eval-manifest.json SHA-256 parity failure: source=${srcManifestSha}, out=${outManifestSha}, dist=${outDistManifestSha}`,
    );
  }
  if (outValSha !== srcValSha) {
    throw new Error(
      `v3-polish distillation/val.jsonl SHA-256 parity failure: source=${srcValSha}, out=${outValSha}`,
    );
  }
  if (outTestSha !== srcTestSha) {
    throw new Error(
      `v3-polish distillation/test.jsonl SHA-256 parity failure: source=${srcTestSha}, out=${outTestSha}`,
    );
  }
  if (!args.allowCustomManifest) {
    if (outManifestSha !== EXPECTED_FROZEN_MANIFEST_SHA256) {
      throw new Error(
        `v3-polish frozen-eval-manifest.json lock mismatch: expected ${EXPECTED_FROZEN_MANIFEST_SHA256}, got ${outManifestSha}`,
      );
    }
    if (outValSha !== EXPECTED_VAL_JSONL_SHA256) {
      throw new Error(
        `v3-polish distillation/val.jsonl lock mismatch: expected ${EXPECTED_VAL_JSONL_SHA256}, got ${outValSha}`,
      );
    }
    if (outTestSha !== EXPECTED_TEST_JSONL_SHA256) {
      throw new Error(
        `v3-polish distillation/test.jsonl lock mismatch: expected ${EXPECTED_TEST_JSONL_SHA256}, got ${outTestSha}`,
      );
    }
  }
  if (!compiledSummary.splitSummary.zeroContaminationVerified) {
    throw new Error("v3-polish zeroContaminationVerified is false!");
  }
  if (
    compiledSummary.deduplication.duplicateIdsSkipped.length > 0 ||
    compiledSummary.deduplication.nearDuplicateIdsSkipped.length > 0
  ) {
    throw new Error(
      `v3-polish deduplication skipped items unexpectedly: dupIds=${compiledSummary.deduplication.duplicateIdsSkipped.length}, nearDup=${compiledSummary.deduplication.nearDuplicateIdsSkipped.length}`,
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
    regeneratedAlevelV3ItemCount: regeneratedAlevelV3Traces.length,
    regeneratedShardReports,
    newPolishItemCount: newPolishTraces.length,
    totalCompiledItems: compiledSummary.totalCompiledItems,
    overallPassRate: compiledSummary.attemptMetrics.overallPassRate,
    zeroContaminationVerified:
      compiledSummary.splitSummary.zeroContaminationVerified,
    preservedArtifacts,
    polishShardReports,
    splitItemCounts: compiledSummary.splitSummary.itemCounts,
    sha256Receipts: {
      frozenEvalManifest: outManifestSha,
      valJsonl: outValSha,
      testJsonl: outTestSha,
      trainJsonl: outTrainSha,
      trainV3AlevelPolishJsonl: outTrainV3PolishSha,
      ...(outTrainV3AlevelSha
        ? { trainV3AlevelJsonl: outTrainV3AlevelSha }
        : {}),
      ...(outTrainV3NcukSha ? { trainV3NcukJsonl: outTrainV3NcukSha } : {}),
    },
  };
}

export function runBuildBankV3PolishCli(argv: readonly string[]): number {
  const args = parseBuildBankV3PolishArgs(argv);
  if (args.help) {
    printUsage();
    return 0;
  }

  const result = runBuildBankV3Polish(args);
  console.log(JSON.stringify(result, null, 2));
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = runBuildBankV3PolishCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
