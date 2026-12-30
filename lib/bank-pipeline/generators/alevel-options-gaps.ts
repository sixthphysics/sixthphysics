import {
  ALEVEL_OG_ELECTRON_REST_MEV,
  ALEVEL_OG_GRAVITY_MS2,
  ALEVEL_OG_PROTON_REST_MEV,
  ALEVEL_OG_SOLAR_MASS_KG,
  ALEVEL_OG_SOLAR_RADIUS_M,
  ALEVEL_OPTIONS_GAPS_PLUGINS_BY_KIND,
  type AlevelOptionsGapsKind,
} from "@/lib/visuals/alevel-options-gaps";

import { buildOptionEquivalenceKey } from "../numeric-checker";
import {
  CandidateQuestionInput,
  MarkSchemePoint,
  MCQ_OPTION_LABELS,
  McqOptionItem,
  PhysicsDomainId,
  QuestionDifficulty,
  QuestionStyleTag,
  RequiredGivenSpec,
  StructuredQuestionPart,
  SyllabusTag,
} from "../types";

export const ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED = 79_000_000;
export const ALEVEL_OPTIONS_GAPS_ID_PREFIX = "sp-v3-al-og";
export const ALEVEL_OPTIONS_GAPS_DEFAULT_MODEL =
  "deterministic-alevel-options-gaps-v3/1.0.0";

export interface GenerateAlevelOptionsGapsOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

type OptionSubtopicId =
  | "alevel-3-9-astrophysics"
  | "alevel-3-10-medical-physics"
  | "alevel-3-11-engineering-physics"
  | "alevel-3-12-turning-points"
  | "alevel-3-13-electronics";

/* -------------------------------------------------------------------------- */
/*  Formatting, solving & deterministic option builder helpers                */
/* -------------------------------------------------------------------------- */

const SUP_DIGITS: Readonly<Record<string, string>> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

function toSupInt(exp: number): string {
  return [...String(exp)].map((ch) => SUP_DIGITS[ch] ?? ch).join("");
}

function fmtSig(value: number, sf = 3, unit?: string): string {
  if (!Number.isFinite(value)) {
    throw new Error(`Non-finite numeric value: ${String(value)}`);
  }
  if (Object.is(value, -0) || Math.abs(value) < 1e-35) {
    if (!unit) return "0";
    return unit === "%" ? "0%" : `0 ${unit}`;
  }
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const rounded = Number(abs.toPrecision(sf));
  let numStr: string;
  if (rounded >= 10 ** sf || rounded < 1e-2) {
    let exp = Math.floor(Math.log10(abs));
    let mant = abs / 10 ** exp;
    if (Number(mant.toPrecision(sf)) >= 10) {
      exp += 1;
      mant /= 10;
    }
    numStr = `${sign}${mant.toPrecision(sf)} × 10${toSupInt(exp)}`;
  } else {
    numStr = `${sign}${abs.toPrecision(sf)}`;
  }
  if (!unit) return numStr;
  return unit === "%" ? `${numStr}%` : `${numStr} ${unit}`;
}

function fmt3(value: number, unit?: string): string {
  return fmtSig(value, 3, unit);
}

function fmtTex(value: number, sf = 3): string {
  if (!Number.isFinite(value) || Math.abs(value) < 1e-35) return "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const rounded = Number(abs.toPrecision(sf));
  if (rounded >= 10 ** sf || rounded < 1e-2) {
    let exp = Math.floor(Math.log10(abs));
    let mant = abs / 10 ** exp;
    if (Number(mant.toPrecision(sf)) >= 10) {
      exp += 1;
      mant /= 10;
    }
    return `${sign}${mant.toPrecision(sf)} \\times 10^{${exp}}`;
  }
  return `${sign}${abs.toPrecision(sf)}`;
}

function solveKind(
  kind: AlevelOptionsGapsKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  const plugin = ALEVEL_OPTIONS_GAPS_PLUGINS_BY_KIND[kind];
  const check = plugin.validate(spec);
  if (!check.valid) {
    throw new Error(`Invalid spec for "${kind}": ${check.issues.join("; ")}`);
  }
  return plugin.solve(spec).quantities;
}

function numQ(
  q: Record<string, number | string | boolean>,
  key: string,
): number {
  const v = q[key];
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`Expected finite number for "${key}", got ${String(v)}`);
  }
  return v;
}

function strQ(
  q: Record<string, number | string | boolean>,
  key: string,
): string {
  const v = q[key];
  if (typeof v !== "string" || !v.trim()) {
    throw new Error(`Expected non-empty string for "${key}", got ${String(v)}`);
  }
  return v;
}

function optionTag(subtopicId: OptionSubtopicId): SyllabusTag[] {
  return [
    {
      syllabus: "alevel",
      level: "Y13",
      topicId: "alevel-options-9-13",
      subtopicId,
    },
  ];
}

interface NumDistractor {
  readonly value: number;
  readonly rationale: string;
}

interface VerbalDistractor {
  readonly text: string;
  readonly rationale: string;
}

function distinct3sf(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-35);
  if (Math.abs(a - b) / scale < 0.04) return false;
  return a.toPrecision(3) !== b.toPrecision(3);
}

function buildNumericOptions(
  correctValue: number,
  unit: string | undefined,
  distractors: readonly NumDistractor[],
  seed: number,
  formatter: (v: number, u?: string) => string = fmt3,
): McqOptionItem[] {
  const correctText = formatter(correctValue, unit);
  const usedKeys = new Set<string>([buildOptionEquivalenceKey(correctText)]);
  const usedVals: number[] = [correctValue];
  const chosen: Array<{ text: string; rationale: string }> = [];

  const fallbacks: NumDistractor[] = [
    {
      value: correctValue * 2,
      rationale: "Applies an extra factor of two during rearrangement.",
    },
    {
      value: correctValue * 0.5,
      rationale: "Halves the expression through a factor-of-two slip.",
    },
    {
      value: correctValue * 1.48,
      rationale: "Uses a mismatched prefix or scaling factor.",
    },
    {
      value: correctValue * 0.67,
      rationale: "Applies an inverted intermediate ratio.",
    },
  ];

  for (const cand of [...distractors, ...fallbacks]) {
    if (chosen.length >= 3) break;
    if (!Number.isFinite(cand.value) || Math.abs(cand.value) < 1e-35) continue;
    if (!usedVals.every((v) => distinct3sf(cand.value, v))) continue;
    const text = formatter(cand.value, unit);
    const key = buildOptionEquivalenceKey(text);
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    usedVals.push(cand.value);
    chosen.push({ text, rationale: cand.rationale });
  }

  const slot = ((seed % 4) + 4) % 4;
  const out: McqOptionItem[] = [];
  let dIdx = 0;
  for (let i = 0; i < 4; i += 1) {
    if (i === slot) {
      out.push({
        label: MCQ_OPTION_LABELS[i],
        text: correctText,
        isCorrect: true,
      });
    } else {
      const d = chosen[dIdx];
      dIdx += 1;
      out.push({
        label: MCQ_OPTION_LABELS[i],
        text: d.text,
        isCorrect: false,
        distractorRationale: d.rationale,
      });
    }
  }
  return out;
}

function buildVerbalOptions(
  correctText: string,
  distractors: readonly [VerbalDistractor, VerbalDistractor, VerbalDistractor],
  seed: number,
): McqOptionItem[] {
  const slot = ((seed % 4) + 4) % 4;
  const out: McqOptionItem[] = [];
  let dIdx = 0;
  for (let i = 0; i < 4; i += 1) {
    if (i === slot) {
      out.push({
        label: MCQ_OPTION_LABELS[i],
        text: correctText,
        isCorrect: true,
      });
    } else {
      const d = distractors[dIdx];
      dIdx += 1;
      out.push({
        label: MCQ_OPTION_LABELS[i],
        text: d.text,
        isCorrect: false,
        distractorRationale: d.rationale,
      });
    }
  }
  return out;
}

interface BuilderCtx {
  nextSeed: () => number;
  generatorModel: string;
  items: CandidateQuestionInput[];
}

interface CalcMcqArgs {
  slug: string;
  conceptId: string;
  kind: AlevelOptionsGapsKind;
  domain: PhysicsDomainId;
  subtopicId: OptionSubtopicId;
  difficulty: QuestionDifficulty;
  scenarioSpec: Record<string, unknown>;
  hiddenQuantities: string[];
  requiredGivens: RequiredGivenSpec[];
  targetQuantityKey: string;
  unit?: string;
  stem: string;
  distractors: (q: Record<string, number | string | boolean>) => NumDistractor[];
  workedSolution: (
    q: Record<string, number | string | boolean>,
    ansText: string,
  ) => string;
  planSummary: string;
  formatter?: (v: number, u?: string) => string;
}

function pushCalcMcq(ctx: BuilderCtx, args: CalcMcqArgs): void {
  const seed = ctx.nextSeed();
  const q = solveKind(args.kind, args.scenarioSpec);
  const val = numQ(q, args.targetQuantityKey);
  const fmt = args.formatter ?? fmt3;
  const ansText = fmt(val, args.unit);
  const options = buildNumericOptions(
    val,
    args.unit,
    args.distractors(q),
    seed,
    fmt,
  );
  ctx.items.push({
    id: `${ALEVEL_OPTIONS_GAPS_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: optionTag(args.subtopicId),
    format: "mcq",
    questionStyle: "calculation",
    difficulty: args.difficulty,
    domain: args.domain,
    scenarioSpec: args.scenarioSpec,
    hiddenQuantities: args.hiddenQuantities,
    requiredGivens: args.requiredGivens,
    questionPlan: {
      targetSummary: args.planSummary,
      distractorStrategy: [
        "algebraic inversion slip",
        "prefix or factor conversion error",
        "incomplete intermediate substitution",
      ],
    },
    stem: args.stem,
    options,
    targetMode: "quantitative",
    targetQuantityKey: args.targetQuantityKey,
    workedSolution: args.workedSolution(q, ansText),
    markScheme: [
      {
        code: "A1",
        criterion: `Correct calculated value ${ansText}.`,
        marks: 1,
      },
    ],
    totalMarks: 1,
    generatorModel: ctx.generatorModel,
  });
}

interface QualMcqArgs {
  slug: string;
  conceptId: string;
  kind: AlevelOptionsGapsKind;
  domain: PhysicsDomainId;
  subtopicId: OptionSubtopicId;
  difficulty: QuestionDifficulty;
  questionStyle?: "qualitative" | "definition";
  scenarioSpec: Record<string, unknown>;
  targetQuantityKey: string;
  stem: string;
  correctOption: (anchor: string) => string;
  distractors: readonly [VerbalDistractor, VerbalDistractor, VerbalDistractor];
  workedSolution: (anchor: string) => string;
  planSummary: string;
}

function pushQualMcq(ctx: BuilderCtx, args: QualMcqArgs): void {
  const seed = ctx.nextSeed();
  const q = solveKind(args.kind, args.scenarioSpec);
  const anchor = strQ(q, args.targetQuantityKey);
  const correctText = args.correctOption(anchor);
  const options = buildVerbalOptions(correctText, args.distractors, seed);
  ctx.items.push({
    id: `${ALEVEL_OPTIONS_GAPS_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: optionTag(args.subtopicId),
    format: "mcq",
    questionStyle: args.questionStyle ?? "qualitative",
    difficulty: args.difficulty,
    domain: args.domain,
    scenarioSpec: args.scenarioSpec,
    hiddenQuantities: [args.targetQuantityKey],
    requiredGivens: [],
    questionPlan: {
      targetSummary: args.planSummary,
      distractorStrategy: [
        "reversed physical relationship",
        "confused experimental mechanism",
        "common syllabus misconception",
      ],
    },
    stem: args.stem,
    options,
    targetMode: "qualitative",
    targetQuantityKey: args.targetQuantityKey,
    workedSolution: args.workedSolution(anchor),
    markScheme: [
      {
        code: "B1",
        criterion: `Identifies that ${anchor}.`,
        marks: 1,
      },
    ],
    totalMarks: 1,
    generatorModel: ctx.generatorModel,
  });
}

interface StructuredArgs {
  slug: string;
  conceptId: string;
  kind: AlevelOptionsGapsKind;
  domain: PhysicsDomainId;
  subtopicId: OptionSubtopicId;
  difficulty: QuestionDifficulty;
  questionStyle: QuestionStyleTag;
  scenarioSpec: Record<string, unknown>;
  hiddenQuantities: string[];
  requiredGivens: RequiredGivenSpec[];
  stem: string;
  build: (q: Record<string, number | string | boolean>) => {
    parts: StructuredQuestionPart[];
    markScheme: MarkSchemePoint[];
    workedSolution: string;
  };
  planSummary: string;
  subpartPlan: string[];
}

function pushStructured(ctx: BuilderCtx, args: StructuredArgs): void {
  const seed = ctx.nextSeed();
  const q = solveKind(args.kind, args.scenarioSpec);
  const built = args.build(q);
  const totalMarks = built.parts.reduce((acc, p) => acc + p.marks, 0);
  ctx.items.push({
    id: `${ALEVEL_OPTIONS_GAPS_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: optionTag(args.subtopicId),
    format: "structured",
    questionStyle: args.questionStyle,
    targetMode:
      args.questionStyle === "qualitative" ? "qualitative" : "quantitative",
    difficulty: args.difficulty,
    domain: args.domain,
    scenarioSpec: args.scenarioSpec,
    hiddenQuantities: args.hiddenQuantities,
    requiredGivens: args.requiredGivens,
    questionPlan: {
      targetSummary: args.planSummary,
      subpartStrategy: args.subpartPlan,
    },
    stem: args.stem,
    parts: built.parts,
    workedSolution: built.workedSolution,
    markScheme: built.markScheme,
    totalMarks,
    generatorModel: ctx.generatorModel,
  });
}

interface SixMarkLorArgs {
  slug: string;
  conceptId: string;
  kind: AlevelOptionsGapsKind;
  domain: PhysicsDomainId;
  subtopicId: OptionSubtopicId;
  scenarioSpec: Record<string, unknown>;
  targetQuantityKey: string;
  stem: string;
  prompt: string;
  expectedAnswer: (anchor: string) => string;
  workingSteps: string[];
  criteriaSix: readonly [string, string, string, string, string, string];
  workedSolution: (anchor: string) => string;
  planSummary: string;
}

function pushSixMarkLor(ctx: BuilderCtx, args: SixMarkLorArgs): void {
  const seed = ctx.nextSeed();
  const q = solveKind(args.kind, args.scenarioSpec);
  const anchor = strQ(q, args.targetQuantityKey);
  const codes = ["L1", "L1", "L2", "L2", "L3", "L3"] as const;
  const markScheme: MarkSchemePoint[] = args.criteriaSix.map((crit, idx) => ({
    code: codes[idx],
    criterion: crit,
    marks: 1,
    partId: "a",
  }));

  ctx.items.push({
    id: `${ALEVEL_OPTIONS_GAPS_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: optionTag(args.subtopicId),
    format: "structured",
    questionStyle: "qualitative",
    difficulty: "higher",
    domain: args.domain,
    scenarioSpec: args.scenarioSpec,
    hiddenQuantities: [args.targetQuantityKey],
    requiredGivens: [],
    targetMode: "qualitative",
    questionPlan: {
      targetSummary: args.planSummary,
      subpartStrategy: [
        "extended level of response qualitative synthesis across physical mechanisms and experimental principles",
      ],
    },
    stem: args.stem,
    parts: [
      {
        partId: "a",
        prompt: args.prompt,
        marks: 6,
        targetMode: "qualitative",
        targetQuantityKey: args.targetQuantityKey,
        expectedAnswer: args.expectedAnswer(anchor),
        workingSteps: args.workingSteps,
      },
    ],
    workedSolution: args.workedSolution(anchor),
    markScheme,
    totalMarks: 6,
    generatorModel: ctx.generatorModel,
  });
}

/* ========================================================================== */
/*  1. al-og-med-ecg-action-potential (12 items — Option 3.10.3.1)            */
/* ========================================================================== */

function addMedEcgItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-ecg-action-potential";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "graphs";
  const conceptId = "medical-ecg-waveform-action-potential";

  // 1-4: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "ecg-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.8,
      rPeakMv: 1.2,
      pPeakMv: 0.16,
      tPeakMv: 0.32,
      qrsDurationS: 0.08,
      ampGain: 800,
    },
    hiddenQuantities: ["heartRateBpm"],
    requiredGivens: [{ name: "rrIntervalS", value: 0.8, unit: "s", source: "either" }],
    targetQuantityKey: "heartRateBpm",
    unit: "beats min⁻¹",
    stem: "The normal resting electrocardiogram (ECG) trace of a patient shows a regular R–R peak separation of $T_{\\text{RR}} = 0.80\\text{ s}$. What is the patient's resting heart rate in beats per minute?",
    distractors: (q) => [
      { value: numQ(q, "beatFrequencyHz"), rationale: "Computes beat frequency in Hz rather than multiplying by 60 to obtain beats per minute." },
      { value: 60 * 0.8, rationale: "Multiplies 60 by the period instead of dividing 60 by the R–R interval." },
      { value: 120 / 0.8, rationale: "Doubles the cardiac rate by counting two waves per cardiac cycle." },
    ],
    workedSolution: (_q, ans) =>
      `Heart rate is given by $\\text{HR} = \\frac{60}{T_{\\text{RR}}} = \\frac{60}{0.80} = ${ans}$.`,
    planSummary: "Compute resting heart rate in beats per minute from ECG peak separation",
  });

  pushCalcMcq(ctx, {
    slug: "ecg-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.625,
      rPeakMv: 1.4,
      pPeakMv: 0.18,
      tPeakMv: 0.35,
      qrsDurationS: 0.08,
      ampGain: 900,
    },
    hiddenQuantities: ["beatFrequencyHz"],
    requiredGivens: [{ name: "rrIntervalS", value: 0.625, unit: "s", source: "either" }],
    targetQuantityKey: "beatFrequencyHz",
    unit: "Hz",
    stem: "During light exercise on a clinical treadmill, a volunteer's ECG trace records an R–R interval of $0.625\\text{ s}$. Calculate the cardiac beat frequency in hertz.",
    distractors: (q) => [
      { value: numQ(q, "heartRateBpm"), rationale: "Reports heart rate in beats per minute instead of frequency in hertz." },
      { value: 0.625, rationale: "Confuses the time period directly with the frequency." },
      { value: 1 / (2 * 0.625), rationale: "Divides by twice the R–R period." },
    ],
    workedSolution: (_q, ans) =>
      `Frequency $f = \\frac{1}{T_{\\text{RR}}} = \\frac{1}{0.625\\text{ s}} = ${ans}$.`,
    planSummary: "Determine cardiac beat frequency in hertz from ECG cycle duration",
  });

  pushCalcMcq(ctx, {
    slug: "ecg-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "electrode-setup",
      rrIntervalS: 0.85,
      rPeakMv: 1.35,
      pPeakMv: 0.15,
      tPeakMv: 0.3,
      qrsDurationS: 0.09,
      ampGain: 1200,
    },
    hiddenQuantities: ["amplifiedRPeakV"],
    requiredGivens: [
      { name: "rPeakMv", value: 1.35, unit: "mV", source: "either" },
      { name: "ampGain", value: 1200, source: "either" },
    ],
    targetQuantityKey: "amplifiedRPeakV",
    unit: "V",
    stem: "Surface chest electrodes detect an ECG R-wave peak of $1.35\\text{ mV}$, which is fed into a differential amplifier of voltage gain $1200$. What peak output voltage reaches the monitor?",
    distractors: (q) => [
      { value: numQ(q, "amplifiedRPeakV") * 1000, rationale: "Forgets to convert millivolts to volts before multiplying by voltage gain." },
      { value: 1200 / 1.35, rationale: "Divides gain by input voltage instead of multiplying." },
      { value: numQ(q, "amplifiedRPeakV") * 0.5, rationale: "Halves the amplified amplitude unnecessarily." },
    ],
    workedSolution: (_q, ans) =>
      `Convert $1.35\\text{ mV} = 1.35 \\times 10^{-3}\\text{ V}$. Output $V_{\\text{out}} = 1200 \\times 1.35 \\times 10^{-3} = ${ans}$.`,
    planSummary: "Calculate amplified ECG monitor voltage from millivolt skin signal and differential gain",
  });

  pushCalcMcq(ctx, {
    slug: "ecg-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.92,
      rPeakMv: 1.5,
      pPeakMv: 0.15,
      tPeakMv: 0.34,
      qrsDurationS: 0.08,
      ampGain: 750,
    },
    hiddenQuantities: ["heartRateBpm"],
    requiredGivens: [{ name: "rrIntervalS", value: 0.92, unit: "s", source: "either" }],
    targetQuantityKey: "heartRateBpm",
    unit: "beats min⁻¹",
    stem: "An endurance athlete's resting ECG shows an R–R period of $0.92\\text{ s}$ with an R-wave amplitude of $1.50\\text{ mV}$. Determine the athlete's resting pulse rate.",
    distractors: () => [
      { value: 60 * 0.92, rationale: "Multiplies sixty by the period instead of dividing." },
      { value: 1 / 0.92, rationale: "Leaves the answer in hertz rather than beats per minute." },
      { value: 60 / (0.92 / 2), rationale: "Assumes two beats occur per R–R interval." },
    ],
    workedSolution: (_q, ans) =>
      `Resting pulse rate $= \\frac{60}{0.92\\text{ s}} = ${ans}$.`,
    planSummary: "Find resting athletic heart rate from measured R-R interval",
  });

  // 5-8: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "ecg-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.8,
      rPeakMv: 1.2,
      pPeakMv: 0.16,
      tPeakMv: 0.32,
      qrsDurationS: 0.08,
      ampGain: 800,
    },
    targetQuantityKey: "pWaveProcess",
    stem: "On a normal human ECG waveform, which electrical event in cardiac muscle produces the small initial upward P wave?",
    correctOption: (a) =>
      `The wave of ${a} spreading across the upper chambers just before they contract.`,
    distractors: [
      { text: "Rapid ventricular depolarisation spreading down the thick ventricular walls.", rationale: "Rapid ventricular depolarisation produces the large sharp QRS complex, not the P wave." },
      { text: "Ventricular repolarisation as the lower chambers return to resting potential.", rationale: "Ventricular repolarisation produces the broader T wave following the QRS complex." },
      { text: "Closing of the semilunar valves after systole without electrical activity.", rationale: "Valve closure causes heart sounds rather than surface action-potential waves." },
    ],
    workedSolution: (a) =>
      `The sinoatrial node triggers ${a}, generating the small positive P wave ahead of atrial contraction.`,
    planSummary: "Identify electrical cardiac event responsible for P wave on normal ECG",
  });

  pushQualMcq(ctx, {
    slug: "ecg-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.78,
      rPeakMv: 1.3,
      pPeakMv: 0.14,
      tPeakMv: 0.3,
      qrsDurationS: 0.09,
      ampGain: 850,
    },
    targetQuantityKey: "qrsProcess",
    stem: "Why is the sharp R spike of the QRS complex much larger in amplitude than the P wave on a normal ECG trace?",
    correctOption: (a) =>
      `It reflects ${a} through a far greater mass of heart muscle than the thin-walled atria.`,
    distractors: [
      { text: "It arises from slow atrial repolarisation occurring after blood enters the aorta.", rationale: "Atrial repolarisation is tiny and masked inside the QRS complex." },
      { text: "It is caused by mains interference induced in the patient leads during each heartbeat.", rationale: "Mains interference occurs at 50 Hz continuously rather than synchronously with systole." },
      { text: "It marks ventricular relaxation when muscle cells hyperpolarise below resting potential.", rationale: "Ventricular repolarisation produces the broader, lower-amplitude T wave." },
    ],
    workedSolution: (a) =>
      `Because the ventricles contain much thicker muscular walls than the atria, ${a} produces the largest surface potential change (typically $\\approx 1\\text{ mV}$).`,
    planSummary: "Explain large amplitude of QRS complex in terms of ventricular muscle mass",
  });

  pushQualMcq(ctx, {
    slug: "ecg-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.84,
      rPeakMv: 1.15,
      pPeakMv: 0.15,
      tPeakMv: 0.34,
      qrsDurationS: 0.08,
      ampGain: 800,
    },
    targetQuantityKey: "tWaveProcess",
    stem: "Following the QRS complex on a normal human ECG, what physiological event produces the smooth, broader T wave?",
    correctOption: (a) =>
      `The slower wave of ${a} restoring ventricular cells to their resting potential.`,
    distractors: [
      { text: "Atrial depolarisation initiated by the sinoatrial node at the start of the beat.", rationale: "Atrial depolarisation corresponds to the initial P wave." },
      { text: "Simultaneous contraction of both atria and ventricles in a single pulse.", rationale: "Atria and ventricles contract sequentially rather than simultaneously." },
      { text: "Electrical conduction delay across the atrioventricular node before ventricular firing.", rationale: "AV-node delay corresponds to the flat P–R segment, not the T wave." },
    ],
    workedSolution: (a) =>
      `The T wave corresponds to ${a}; it is wider and lower than the QRS spike because recovery occurs more gradually across the ventricular wall.`,
    planSummary: "Identify physiological recovery process producing the ECG T wave",
  });

  pushQualMcq(ctx, {
    slug: "ecg-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "electrode-setup",
      rrIntervalS: 0.8,
      rPeakMv: 1.1,
      pPeakMv: 0.15,
      tPeakMv: 0.28,
      qrsDurationS: 0.08,
      ampGain: 1000,
    },
    targetQuantityKey: "electrodePrepPrinciple",
    stem: "When attaching surface electrodes to record a clean ECG trace, why are conducting gel and a high-input-resistance differential amplifier both essential?",
    correctOption: (a) =>
      `Because ${a} of the tiny millivolt cardiac potential difference.`,
    distractors: [
      { text: "Conducting gel insulates the skin completely while low input resistance boosts current drawn from the heart.", rationale: "Gel reduces rather than increases skin impedance, and drawing current would collapse the tiny voltage signal." },
      { text: "Conducting gel generates the cardiac action potential while low input resistance blocks radio waves.", rationale: "The heart's pacemaker generates the action potential; shielded cables and differential rejection suppress interference." },
      { text: "Gel prevents thermal conduction while the amplifier converts AC mains directly into heart pulses.", rationale: "Mains pickup is unwanted noise rejected by differential amplification and shielding." },
    ],
    workedSolution: (a) =>
      `Abrading dead skin and applying ${a}, while shielded leads and patient stillness suppress mains hum and skeletal muscle EMG potentials.`,
    planSummary: "Explain role of conducting gel and high input resistance in ECG acquisition",
  });

  // 9-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "ecg-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.72,
      rPeakMv: 1.25,
      pPeakMv: 0.16,
      tPeakMv: 0.3,
      qrsDurationS: 0.08,
      ampGain: 800,
    },
    hiddenQuantities: ["heartRateBpm", "amplifiedRPeakV", "qrsProcess"],
    requiredGivens: [
      { name: "rrIntervalS", value: 0.72, unit: "s", source: "either" },
      { name: "rPeakMv", value: 1.25, unit: "mV", source: "stem" },
      { name: "ampGain", value: 800, source: "stem" },
    ],
    stem: "A clinical ECG trace recorded from a resting adult shows an R–R separation of $0.72\\text{ s}$ and an R-wave peak amplitude of $1.25\\text{ mV}$ at the skin surface before passing through an amplifier of voltage gain $800$.",
    planSummary: "Analyse normal ECG trace heart rate, amplified voltage and QRS origin",
    subpartPlan: [
      "calculate heart rate from R-R period",
      "compute amplifier output peak voltage",
      "explain cardiac origin of the QRS complex",
    ],
    build: (q) => {
      const hr = fmt3(numQ(q, "heartRateBpm"), "beats min⁻¹");
      const vOut = fmt3(numQ(q, "amplifiedRPeakV"), "V");
      const qrsTxt = strQ(q, "qrsProcess");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the patient's heart rate in beats per minute.",
            marks: 2,
            targetQuantityKey: "heartRateBpm",
            expectedAnswer: hr,
            workingSteps: [
              "Use $\\text{heart rate} = \\frac{60}{T_{\\text{RR}}}$.",
              `Substitute $T_{\\text{RR}} = 0.72\\text{ s}$ to obtain ${hr}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the peak output voltage from the ECG amplifier.",
            marks: 2,
            targetQuantityKey: "amplifiedRPeakV",
            expectedAnswer: vOut,
            workingSteps: [
              "Convert $V_{\\text{in}} = 1.25\\text{ mV} = 1.25 \\times 10^{-3}\\text{ V}$.",
              `Multiply by gain $800$: $V_{\\text{out}} = ${vOut}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the electrical event responsible for the QRS complex and explain why its peak exceeds the P wave.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "qrsProcess",
            expectedAnswer: `Rapid ${qrsTxt} across the much thicker ventricular muscle walls generates a larger potential difference than atrial depolarisation.`,
            workingSteps: [
              `Identify the QRS complex with ${qrsTxt}.`,
              "Link the larger amplitude to the greater muscle mass of the ventricles compared with the atria.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $\\text{HR} = 60 / T_{\\text{RR}}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct heart rate ${hr}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts $1.25\\text{ mV}$ to volts and multiplies by gain $800$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct output peak voltage ${vOut}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States QRS arises from ${qrsTxt}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Explains greater ventricular muscle mass produces a larger surface potential change.", marks: 1 },
        ],
        workedSolution: `(a) $\\text{HR} = \\frac{60}{0.72} = ${hr}$. (b) $V_{\\text{out}} = 800 \\times 1.25 \\times 10^{-3} = ${vOut}$. (c) The QRS complex is produced by ${qrsTxt}; because ventricular walls are far thicker than atrial walls, the resulting potential spike is much larger than the P wave.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "ecg-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind,
      mode: "electrode-setup",
      rrIntervalS: 0.96,
      rPeakMv: 1.05,
      pPeakMv: 0.14,
      tPeakMv: 0.28,
      qrsDurationS: 0.08,
      ampGain: 1500,
    },
    hiddenQuantities: ["amplifiedRPeakV", "electrodePrepPrinciple"],
    requiredGivens: [
      { name: "rPeakMv", value: 1.05, unit: "mV", source: "either" },
      { name: "ampGain", value: 1500, source: "either" },
    ],
    stem: "A hospital ECG unit uses Ag/AgCl skin electrodes connected by shielded cables to a differential amplifier of voltage gain $1500$. The measured skin R-wave potential is $1.05\\text{ mV}$.",
    planSummary: "Evaluate ECG electrode preparation, noise suppression and differential output",
    subpartPlan: [
      "explain skin preparation and high amplifier input resistance",
      "state two noise sources and how they are minimised",
      "calculate the amplified peak voltage",
    ],
    build: (q) => {
      const vOut = fmt3(numQ(q, "amplifiedRPeakV"), "V");
      const prep = strQ(q, "electrodePrepPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain why conducting gel is applied beneath the electrodes and why the amplifier must have a very high input resistance.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "electrodePrepPrinciple",
            expectedAnswer: `Because ${prep} of the small cardiac voltage signal.`,
            workingSteps: [
              "Conducting gel fills air gaps and lowers electrode–skin contact resistance.",
              "High input resistance ensures negligible current is drawn so almost all potential appears across the amplifier input.",
            ],
          },
          {
            partId: "b",
            prompt: "Identify two unwanted electrical signals that can corrupt an ECG trace and state how each is reduced.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "50 Hz mains interference (reduced by shielded leads and differential amplification) and skeletal muscle action potentials (reduced by keeping the patient still and relaxed).",
            workingSteps: [
              "State mains hum reduced via screened cables and differential cancellation.",
              "State skeletal muscle EMG artefacts reduced by keeping the patient relaxed and stationary.",
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the peak voltage delivered to the monitor display for the $1.05\\text{ mV}$ R wave.",
            marks: 2,
            targetQuantityKey: "amplifiedRPeakV",
            expectedAnswer: vOut,
            workingSteps: [
              "Multiply $1.05 \\times 10^{-3}\\text{ V}$ by $1500$.",
              `Obtain $V_{\\text{out}} = ${vOut}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: `Explains that ${prep}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: "Notes negligible current prevents potential drop across skin resistance.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Identifies 50 Hz mains pickup mitigated by shielding and differential amplifier.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Identifies skeletal muscle potentials mitigated by patient remaining still and relaxed.", marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes $1.05 \\times 10^{-3}\\text{ V} \\times 1500$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct peak output ${vOut}.`, marks: 1 },
        ],
        workedSolution: `(a) ${prep}, ensuring the full millivolt cardiac signal reaches the input. (b) Shielded cables and differential rejection suppress 50 Hz mains hum, while keeping the patient relaxed prevents skeletal EMG noise. (c) $V_{\\text{out}} = 1500 \\times 1.05 \\times 10^{-3} = ${vOut}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "ecg-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.6,
      rPeakMv: 1.44,
      pPeakMv: 0.16,
      tPeakMv: 0.36,
      qrsDurationS: 0.08,
      ampGain: 600,
    },
    hiddenQuantities: ["heartRateBpm", "rToPRatio", "tWaveProcess"],
    requiredGivens: [
      { name: "rrIntervalS", value: 0.6, unit: "s", source: "either" },
      { name: "rPeakMv", value: 1.44, unit: "mV", source: "stem" },
      { name: "pPeakMv", value: 0.16, unit: "mV", source: "stem" },
    ],
    stem: "An ECG recorded from a patient after climbing stairs displays an R–R interval of $0.60\\text{ s}$, an R-wave height of $1.44\\text{ mV}$, and a P-wave height of $0.16\\text{ mV}$.",
    planSummary: "Compare ECG peak amplitudes, calculate elevated heart rate and interpret T wave",
    subpartPlan: [
      "calculate heart rate during recovery",
      "compute ratio of R-peak to P-peak amplitude",
      "explain origin and timing of the T wave",
    ],
    build: (q) => {
      const hr = fmt3(numQ(q, "heartRateBpm"), "beats min⁻¹");
      const ratio = fmt3(numQ(q, "rToPRatio"));
      const tProc = strQ(q, "tWaveProcess");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the heart rate during this recording.",
            marks: 2,
            targetQuantityKey: "heartRateBpm",
            expectedAnswer: hr,
            workingSteps: [
              "Apply $\\text{HR} = 60 / T_{\\text{RR}}$.",
              `Calculate $60 / 0.60 = ${hr}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Determine the ratio of the R-wave peak potential to the P-wave peak potential.",
            marks: 1,
            targetQuantityKey: "rToPRatio",
            expectedAnswer: ratio,
            workingSteps: [`Divide $1.44\\text{ mV}$ by $0.16\\text{ mV}$ to obtain ${ratio}.`],
          },
          {
            partId: "c",
            prompt: "Identify the electrical process producing the T wave and explain why it lasts longer than the QRS complex.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "tWaveProcess",
            expectedAnswer: `The T wave arises from ${tProc}, which progresses more slowly across the ventricular myocardium than rapid conduction through Purkinje fibres.`,
            workingSteps: [
              `Link T wave to ${tProc}.`,
              "Contrast slower repolarisation with rapid bundle-of-His/Purkinje depolarisation.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $\\text{HR} = 60 / 0.60$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct heart rate ${hr}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct amplitude ratio ${ratio}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Identifies ${tProc}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Explains repolarisation spreads more slowly than rapid ventricular depolarisation.", marks: 1 },
        ],
        workedSolution: `(a) $\\text{HR} = 60 / 0.60 = ${hr}$. (b) Ratio $= 1.44 / 0.16 = ${ratio}$. (c) The T wave represents ${tProc}, taking longer than the QRS spike because recovery across ventricular muscle occurs more gradually.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (AQA 3.10.3.1)
  pushSixMarkLor(ctx, {
    slug: "ecg-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "normal-sinus",
      rrIntervalS: 0.82,
      rPeakMv: 1.2,
      pPeakMv: 0.15,
      tPeakMv: 0.32,
      qrsDurationS: 0.08,
      ampGain: 1000,
    },
    targetQuantityKey: "ecgLorSummary",
    stem: "An electrocardiogram (ECG) records tiny millivolt potential changes at the skin surface during each cardiac cycle, displaying the characteristic P, Q, R, S, and T waveform.",
    prompt: "Describe the practical principles used to obtain a reliable surface ECG trace and explain the physical origin of each major feature (P wave, QRS complex, and T wave) of a normal waveform.",
    expectedAnswer: (anchor) =>
      `A clean ECG uses cleaned skin, conducting gel, non-polarising electrodes, shielded leads, a relaxed stationary patient, and a high-input-resistance differential amplifier (~1000 gain) to detect millivolt cardiac potentials while rejecting mains and muscle noise. The waveform reflects ${anchor}, with the large QRS amplitude caused by thick ventricular walls and the broader T wave by slower recovery.`,
    workingSteps: [
      "Detail skin preparation, conducting gel, electrode attachment, patient stillness, shielded cables, and high-input-resistance differential amplification.",
      "Explain P wave as atrial depolarisation triggered by the sinoatrial node.",
      "Explain QRS complex as rapid ventricular depolarisation across thick ventricular muscle (large ~1 mV spike) after AV-node delay.",
      "Explain T wave as slower ventricular repolarisation returning cells to resting potential, and note heart rate equals $60 / T_{\\text{RR}}$.",
    ],
    criteriaSix: [
      "L1: Describes attaching surface electrodes to cleaned skin with conducting gel to lower contact resistance.",
      "L1: States the patient remains still and relaxed to minimise competing skeletal-muscle (EMG) electrical signals.",
      "L2: Explains use of shielded leads and a high-input-resistance differential amplifier to amplify the ~1 mV signal without loading or 50 Hz mains interference.",
      "L2: Correctly links the P wave to atrial depolarisation spreading from the sinoatrial node prior to atrial contraction.",
      "L3: Links the sharp, high-amplitude QRS complex to rapid ventricular depolarisation through the much larger ventricular muscle mass (following AV delay).",
      "L3: Links the broader T wave to slower ventricular repolarisation restoring resting potential and notes heart rate follows from the R–R time interval.",
    ],
    workedSolution: (anchor) =>
      `Reliable ECG acquisition cleans/abrades the skin, applies conducting gel beneath Ag/AgCl electrodes to minimise contact resistance, keeps the patient still to avoid skeletal EMG artefacts, and feeds shielded leads into a high-input-resistance differential amplifier to reject 50 Hz interference and amplify the $\\approx 1\\text{ mV}$ signal. Physiologically, the trace shows ${anchor}: the small P wave corresponds to atrial depolarisation, the large sharp QRS spike reflects rapid depolarisation across the thick ventricular walls, and the wider T wave marks gradual ventricular repolarisation.`,
    planSummary: "Extended level-of-response synthesis of ECG acquisition principles and PQRST physiological origins",
  });
}

/* ========================================================================== */
/*  2. al-og-med-fibre-endoscopy (12 items — Option 3.10.4.2)                 */
/* ========================================================================== */

function addMedEndoscopyItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-fibre-endoscopy";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "optics-shm";
  const conceptId = "medical-fibre-optic-endoscopy";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "endo-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.54,
      nCladding: 1.44,
      coreDiameterUm: 12,
      bundleLengthM: 1.2,
    },
    hiddenQuantities: ["criticalAngleDeg"],
    requiredGivens: [
      { name: "nCore", value: 1.54, source: "either" },
      { name: "nCladding", value: 1.44, source: "either" },
    ],
    targetQuantityKey: "criticalAngleDeg",
    unit: "°",
    stem: "A single step-index glass fibre in a flexible gastroscope has a core refractive index $n_1 = 1.54$ and a cladding refractive index $n_2 = 1.44$. Calculate the critical angle $\\theta_{\\text{c}}$ at the core–cladding boundary.",
    distractors: () => [
      { value: (Math.asin(1 / 1.54) * 180) / Math.PI, rationale: "Uses air ($n_2 = 1.00$) outside the core instead of the cladding index $1.44$." },
      { value: (Math.acos(1.44 / 1.54) * 180) / Math.PI, rationale: "Computes $\\arccos(n_2/n_1)$ instead of $\\arcsin(n_2/n_1)$." },
      { value: 90 - (Math.asin(1 / 1.44) * 180) / Math.PI, rationale: "Uses the complement of the cladding-to-air critical angle." },
    ],
    workedSolution: (_q, ans) =>
      `Using $\\sin\\theta_{\\text{c}} = \\frac{n_2}{n_1} = \\frac{1.44}{1.54} = 0.9351$, we obtain $\\theta_{\\text{c}} = \\arcsin(0.9351) = ${ans}$.`,
    planSummary: "Calculate core-cladding critical angle for a medical endoscope optical fibre",
  });

  pushCalcMcq(ctx, {
    slug: "endo-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.62,
      nCladding: 1.46,
      coreDiameterUm: 10,
      bundleLengthM: 1.0,
    },
    hiddenQuantities: ["speedInCoreMs"],
    requiredGivens: [{ name: "nCore", value: 1.62, source: "either" }],
    targetQuantityKey: "speedInCoreMs",
    unit: "m s⁻¹",
    stem: "Light from a cold illumination lamp travels along an endoscope fibre whose glass core has refractive index $n_1 = 1.62$. Taking $c = 3.00 \\times 10^8\\text{ m s}^{-1}$, what is the speed of light inside the core?",
    distractors: () => [
      { value: 3.0e8 * 1.62, rationale: "Multiplies by $n_1$ instead of dividing $c$ by $n_1$." },
      { value: 3.0e8 / 1.46, rationale: "Divides $c$ by the cladding refractive index rather than the core index." },
      { value: 3.0e8 / (1.62 * 1.62), rationale: "Divides by $n_1^2$ instead of $n_1$." },
    ],
    workedSolution: (_q, ans) =>
      `From $n_1 = c / c_{\\text{s}}$, $c_{\\text{s}} = \\frac{3.00 \\times 10^8}{1.62} = ${ans}$.`,
    planSummary: "Determine speed of light in an endoscope fibre glass core",
  });

  pushCalcMcq(ctx, {
    slug: "endo-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.56,
      nCladding: 1.42,
      coreDiameterUm: 15,
      bundleLengthM: 1.8,
    },
    hiddenQuantities: ["minTransitTimeNs"],
    requiredGivens: [
      { name: "nCore", value: 1.56, source: "either" },
      { name: "bundleLengthM", value: 1.8, unit: "m", source: "stem" },
    ],
    targetQuantityKey: "minTransitTimeNs",
    unit: "ns",
    stem: "An endoscope optical fibre of length $1.80\\text{ m}$ has a glass core of refractive index $1.56$ and cladding of index $1.42$. Calculate the minimum time taken for a light pulse to travel straight along the axis of the fibre.",
    distractors: (q) => [
      { value: (1.8 / 3.0e8) * 1e9, rationale: "Uses the speed of light in vacuum instead of the reduced speed in the glass core." },
      { value: numQ(q, "maxTransitTimeNs"), rationale: "Calculates the longest ray path at the critical angle rather than the axial minimum." },
      { value: ((1.8 / 1.56) / 3.0e8) * 1e9, rationale: "Divides by $n_1$ instead of multiplying by $n_1$." },
    ],
    workedSolution: (_q, ans) =>
      `Axial transit time $t_{\\min} = \\frac{L n_1}{c} = \\frac{1.80 \\times 1.56}{3.00 \\times 10^8} = ${ans}$.`,
    planSummary: "Compute axial light transit time along a medical endoscope fibre",
  });

  pushCalcMcq(ctx, {
    slug: "endo-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.58,
      nCladding: 1.45,
      coreDiameterUm: 12,
      bundleLengthM: 1.4,
    },
    hiddenQuantities: ["maxAcceptanceAngleDeg"],
    requiredGivens: [
      { name: "nCore", value: 1.58, source: "either" },
      { name: "nCladding", value: 1.45, source: "either" },
    ],
    targetQuantityKey: "maxAcceptanceAngleDeg",
    unit: "°",
    stem: "A step-index imaging fibre ($n_1 = 1.58$, $n_2 = 1.45$) accepts light from air ($n = 1.00$) at its flat end face. What is the maximum angle of incidence in air for which the refracted ray still undergoes total internal reflection at the core–cladding boundary?",
    distractors: (q) => [
      { value: numQ(q, "criticalAngleDeg"), rationale: "Gives the internal core–cladding critical angle rather than the external air acceptance angle." },
      { value: 90 - numQ(q, "criticalAngleDeg"), rationale: "Gives the refracted angle inside the core without applying Snell's law back into air." },
      { value: (Math.asin(1.58 - 1.45) * 180) / Math.PI, rationale: "Takes $\\arcsin(n_1 - n_2)$ instead of $\\arcsin(\\sqrt{n_1^2 - n_2^2})$." },
    ],
    workedSolution: (q, ans) =>
      `At the critical boundary $\\sin\\theta_{\\text{c}} = \\frac{1.45}{1.58}$, so the internal angle to the axis is $90^\\circ - \\theta_{\\text{c}}$. Applying Snell's law at the end face gives $\\sin\\theta_{\\text{a}} = \\sqrt{n_1^2 - n_2^2} = ${fmtTex(numQ(q, "numericalAperture"))}$, hence $\\theta_{\\text{a}} = ${ans}$.`,
    planSummary: "Calculate external air acceptance half-angle of a step-index endoscope fibre",
  });

  pushCalcMcq(ctx, {
    slug: "endo-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.65,
      nCladding: 1.5,
      coreDiameterUm: 8,
      bundleLengthM: 1.5,
    },
    hiddenQuantities: ["criticalAngleDeg"],
    requiredGivens: [
      { name: "nCore", value: 1.65, source: "either" },
      { name: "nCladding", value: 1.5, source: "either" },
    ],
    targetQuantityKey: "criticalAngleDeg",
    unit: "°",
    stem: "An arthroscope imaging fibre is manufactured with core refractive index $1.65$ and cladding index $1.50$. Calculate the minimum angle of incidence at the core–cladding wall required for total internal reflection.",
    distractors: () => [
      { value: (Math.asin(1 / 1.65) * 180) / Math.PI, rationale: "Uses an air boundary instead of the $1.50$ cladding layer." },
      { value: (Math.acos(1.5 / 1.65) * 180) / Math.PI, rationale: "Uses cosine instead of sine for the critical angle." },
      { value: (Math.atan(1.5 / 1.65) * 180) / Math.PI, rationale: "Uses tangent rather than sine." },
    ],
    workedSolution: (_q, ans) =>
      `$\\sin\\theta_{\\text{c}} = \\frac{1.50}{1.65} = 0.9091 \\Rightarrow \\theta_{\\text{c}} = ${ans}$.`,
    planSummary: "Find critical angle for total internal reflection inside arthroscope optical fibre",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "endo-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "endoscope-bundles",
      nCore: 1.58,
      nCladding: 1.46,
      coreDiameterUm: 10,
      bundleLengthM: 1.4,
    },
    targetQuantityKey: "coherentRole",
    stem: "In a flexible medical endoscope, why must the imaging bundle be coherent whereas the illumination bundle can be non-coherent?",
    correctOption: (a) =>
      `A ${a} without scrambling the scene, whereas illumination only needs to deliver light.`,
    distractors: [
      { text: "A coherent bundle transmits monochromatic laser light only, whereas non-coherent bundles carry white light.", rationale: "Coherence in endoscopy refers to identical geometric arrangement of fibre ends, not optical phase coherence." },
      { text: "A coherent bundle removes the need for glass cladding because ordered fibres cannot leak light.", rationale: "Even ordered fibres require lower-index cladding to prevent cross-talk between neighbouring cores." },
      { text: "Non-coherent bundles produce sharper images because fibres cross over to average out optical noise.", rationale: "Crossing fibres would scramble the image completely." },
    ],
    workedSolution: (a) =>
      `In medical endoscopy, a ${a}: each fibre occupies the exact same relative coordinates at the distal and proximal ends.`,
    planSummary: "Distinguish coherent imaging fibre bundle from non-coherent illumination bundle",
  });

  pushQualMcq(ctx, {
    slug: "endo-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.54,
      nCladding: 1.44,
      coreDiameterUm: 12,
      bundleLengthM: 1.2,
    },
    targetQuantityKey: "claddingPurpose",
    stem: "Each glass core in a coherent endoscope bundle is surrounded by thin cladding of lower refractive index. Which statement best explains why this cladding is essential?",
    correctOption: (a) =>
      `The ${a} between adjacent fibres while protecting the core surface from scratches.`,
    distractors: [
      { text: "Cladding increases the refractive index outside the core so light refracts smoothly into neighbouring fibres.", rationale: "Higher cladding index would destroy total internal reflection and blur the image." },
      { text: "Cladding absorbs all light striking the core wall so only rays parallel to the axis reach the camera.", rationale: "Cladding enables lossless total internal reflection rather than absorption." },
      { text: "Cladding converts ultraviolet photons into visible light along the length of the endoscope.", rationale: "No fluorescence occurs in standard step-index cladding." },
    ],
    workedSolution: (a) =>
      `Without cladding, contacting glass cores would allow light to cross into neighbouring fibres; ${a}.`,
    planSummary: "Explain optical and mechanical functions of lower-index cladding in endoscope bundles",
  });

  pushQualMcq(ctx, {
    slug: "endo-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.56,
      nCladding: 1.46,
      coreDiameterUm: 12,
      bundleLengthM: 1.3,
    },
    targetQuantityKey: "bendingLimitReason",
    stem: "A clinician must avoid bending a flexible endoscope beyond its minimum safe bend radius. What optical failure occurs if a fibre is bent too sharply?",
    correctOption: (a) =>
      `At a tight bend, ${a} into the cladding and dimming the image.`,
    distractors: [
      { text: "The glass core refractive index rises sharply so total internal reflection traps light permanently inside the bend.", rationale: "Light escapes through refraction rather than being trapped." },
      { text: "The frequency of the light decreases so photons fall into the infrared and cannot be detected.", rationale: "Bending a fibre does not change photon frequency." },
      { text: "Coherent fibres automatically swap positions so the image inverts upside down.", rationale: "Fibre ends remain fixed in their bundle matrix even when bent." },
    ],
    workedSolution: (a) =>
      `On the outer wall of a tight curve, rays strike more steeply toward the normal; ${a}.`,
    planSummary: "Explain light leakage when an optical endoscope is bent beyond its minimum bend radius",
  });

  pushQualMcq(ctx, {
    slug: "endo-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "endoscope-bundles",
      nCore: 1.6,
      nCladding: 1.48,
      coreDiameterUm: 10,
      bundleLengthM: 1.5,
    },
    targetQuantityKey: "endoscopyAdvantage",
    stem: "Which statement identifies a major clinical advantage of flexible fibre-optic endoscopy over exploratory open surgery or X-ray imaging?",
    correctOption: (a) =>
      `Direct ${a}, lowering infection risk and shortening hospital recovery.`,
    distractors: [
      { text: "Endoscopy penetrates solid bone with high-energy gamma photons to reconstruct three-dimensional CT volumes.", rationale: "Endoscopes use visible light inside body cavities, not penetrating gamma or X-rays." },
      { text: "Endoscopy produces higher magnetic field contrast of deep brain tissue than an MRI scanner.", rationale: "Endoscopy inspects internal cavity surfaces optically rather than deep closed tissues like the brain." },
      { text: "Endoscopy requires no illumination because internal organs emit intense visible black-body radiation.", rationale: "Body tissues at 310 K emit infrared, not visible light, so an illumination bundle is required." },
    ],
    workedSolution: (a) =>
      `Flexible endoscopy provides real-time colour optical inspection and keyhole biopsy channels: ${a}.`,
    planSummary: "Identify clinical advantages of flexible fibre-optic endoscopy",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "endo-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.6,
      nCladding: 1.48,
      coreDiameterUm: 10,
      bundleLengthM: 1.2,
    },
    hiddenQuantities: ["criticalAngleDeg", "claddingPurpose", "bendingLimitReason"],
    requiredGivens: [
      { name: "nCore", value: 1.6, source: "either" },
      { name: "nCladding", value: 1.48, source: "either" },
    ],
    stem: "An imaging fibre inside a flexible bronchoscope has a glass core of refractive index $n_1 = 1.60$ surrounded by cladding of refractive index $n_2 = 1.48$.",
    planSummary: "Calculate critical angle and explain cladding and bend radius constraints in endoscopy",
    subpartPlan: [
      "calculate core-cladding critical angle",
      "explain why cladding is essential in a tightly packed coherent bundle",
      "explain effect of excessive bending on image brightness",
    ],
    build: (q) => {
      const crit = fmt3(numQ(q, "criticalAngleDeg"), "°");
      const clad = strQ(q, "claddingPurpose");
      const bend = strQ(q, "bendingLimitReason");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the critical angle at the core–cladding boundary.",
            marks: 2,
            targetQuantityKey: "criticalAngleDeg",
            expectedAnswer: crit,
            workingSteps: [
              "Apply $\\sin\\theta_{\\text{c}} = n_2 / n_1 = 1.48 / 1.60 = 0.925$.",
              `Take $\\arcsin(0.925) = ${crit}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Explain why each core in a coherent bundle must be coated with lower-index cladding.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "claddingPurpose",
            expectedAnswer: `The ${clad} while protecting the glass core boundary from surface defects.`,
            workingSteps: [
              "State $n_2 < n_1$ enables TIR at the boundary.",
              "Explain cladding keeps adjacent cores optically isolated so light cannot cross between pixels.",
            ],
          },
          {
            partId: "c",
            prompt: "Explain why bending the bronchoscope too tightly dims the transmitted image.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "bendingLimitReason",
            expectedAnswer: `At a tight curve, ${bend}, so light refracts out of the core instead of undergoing TIR.`,
            workingSteps: [
              "Note sharper curvature reduces the angle of incidence at the outer wall.",
              "Once $\\theta < \\theta_{\\text{c}}$, light refracts into the cladding and is lost.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes $\\sin\\theta_{\\text{c}} = 1.48 / 1.60$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct critical angle ${crit}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Explains ${clad}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes protection of core surface from scratches/dirt.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${bend}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Concludes refracted rays leave the core, reducing image intensity.", marks: 1 },
        ],
        workedSolution: `(a) $\\sin\\theta_{\\text{c}} = 1.48 / 1.60 = 0.925 \\Rightarrow \\theta_{\\text{c}} = ${crit}$. (b) ${clad}. (c) ${bend}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "endo-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "endoscope-bundles",
      nCore: 1.55,
      nCladding: 1.43,
      coreDiameterUm: 8,
      bundleLengthM: 1.5,
    },
    hiddenQuantities: ["speedInCoreMs", "coherentRole", "nonCoherentRole"],
    requiredGivens: [{ name: "nCore", value: 1.55, source: "stem" }],
    stem: "A flexible gastroscope contains two separate bundles of glass optical fibres ($n_1 = 1.55$, $n_2 = 1.43$) alongside an instrument channel for taking tissue biopsies.",
    planSummary: "Contrast coherent and non-coherent bundles and calculate speed in glass core",
    subpartPlan: [
      "distinguish roles of coherent and non-coherent fibre bundles",
      "explain how fibre diameter affects spatial image resolution",
      "calculate speed of light in the glass core",
    ],
    build: (q) => {
      const spd = fmt3(numQ(q, "speedInCoreMs"), "m s⁻¹");
      const coh = strQ(q, "coherentRole");
      const non = strQ(q, "nonCoherentRole");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Compare the structure and function of the coherent and non-coherent fibre bundles inside the endoscope.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "coherentRole",
            expectedAnswer: `The ${coh} with identically aligned ends, while the ${non} without requiring ordered ends.`,
            workingSteps: [
              `State ${coh}.`,
              `State ${non}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Explain how using thinner individual fibres improves image quality in the coherent bundle.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Thinner fibres pack more independent picture elements (pixels) into the same cross-sectional area, improving spatial resolution of fine tissue detail.",
            workingSteps: [
              "Each fibre transmits one averaged colour/intensity pixel.",
              "Smaller diameter increases fibre count per unit area, improving spatial resolution.",
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the speed of light inside the glass core of refractive index $1.55$.",
            marks: 2,
            targetQuantityKey: "speedInCoreMs",
            expectedAnswer: spd,
            workingSteps: [
              "Use $c_{\\text{s}} = c / n_1 = 3.00 \\times 10^8 / 1.55$.",
              `Obtain ${spd}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: `Explains ${coh}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: `Explains ${non}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes each fibre carries a single image pixel.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Concludes thinner fibres allow more pixels per unit area, raising resolution.", marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes $3.00 \\times 10^8 / 1.55$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct speed ${spd}.`, marks: 1 },
        ],
        workedSolution: `(a) The ${coh}; the ${non}. (b) Each fibre acts as one pixel, so thinner fibres pack more pixels into the bundle cross-section and sharpen resolution. (c) $c_{\\text{s}} = 3.00 \\times 10^8 / 1.55 = ${spd}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "endo-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "tir-fibre",
      nCore: 1.62,
      nCladding: 1.47,
      coreDiameterUm: 12,
      bundleLengthM: 1.6,
    },
    hiddenQuantities: ["criticalAngleDeg", "maxAcceptanceAngleDeg", "endoscopyAdvantage"],
    requiredGivens: [
      { name: "nCore", value: 1.62, source: "either" },
      { name: "nCladding", value: 1.47, source: "either" },
    ],
    stem: "A surgical laparoscope uses an imaging bundle whose fibres have core index $n_1 = 1.62$ and cladding index $n_2 = 1.47$, viewing tissue through air ($n = 1.00$).",
    planSummary: "Solve critical angle and air acceptance cone for surgical laparoscope fibre",
    subpartPlan: [
      "calculate core-cladding critical angle",
      "determine maximum acceptance angle in air at the fibre end face",
      "state two clinical advantages of keyhole endoscopy",
    ],
    build: (q) => {
      const crit = fmt3(numQ(q, "criticalAngleDeg"), "°");
      const acc = fmt3(numQ(q, "maxAcceptanceAngleDeg"), "°");
      const adv = strQ(q, "endoscopyAdvantage");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the critical angle $\\theta_{\\text{c}}$ at the core–cladding boundary.",
            marks: 2,
            targetQuantityKey: "criticalAngleDeg",
            expectedAnswer: crit,
            workingSteps: [
              "Apply $\\sin\\theta_{\\text{c}} = 1.47 / 1.62 = 0.9074$.",
              `Obtain $\\theta_{\\text{c}} = ${crit}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the maximum angle of incidence in air at the end face that still undergoes TIR inside the fibre.",
            marks: 3,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "maxAcceptanceAngleDeg",
            expectedAnswer: acc,
            workingSteps: [
              `Internal angle to axis is $r = 90^\\circ - ${crit}$.`,
              `Apply Snell's law $\\sin i = n_1 \\sin r = \\sqrt{1.62^2 - 1.47^2}$.`,
              `Obtain $i_{\\max} = ${acc}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Give two clinical advantages of using a flexible endoscope for internal inspection and biopsy.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "endoscopyAdvantage",
            expectedAnswer: `Direct ${adv}, allowing faster patient recovery and lower infection risk.`,
            workingSteps: [
              `State ${adv}.`,
              "Link small incision / natural orifice access to faster recovery and real-time biopsy.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $\\sin\\theta_{\\text{c}} = 1.47 / 1.62$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct critical angle ${crit}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Finds refracted angle $r = 90^\\circ - \\theta_{\\text{c}}$.", marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies Snell's law $1.00 \\sin i = 1.62 \\sin r$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct acceptance angle ${acc}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${adv}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes shorter recovery time or real-time biopsy capability.", marks: 1 },
        ],
        workedSolution: `(a) $\\theta_{\\text{c}} = \\arcsin(1.47 / 1.62) = ${crit}$. (b) $\\sin i_{\\max} = \\sqrt{1.62^2 - 1.47^2} \\Rightarrow i_{\\max} = ${acc}$. (c) ${adv}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  3. al-og-med-mri-larmor-rf (12 items — Option 3.10.4.3)                   */
/*  Strictly obeys AQA v1.4 exclusion: NO magnet production or T1/T2 testing! */
/* ========================================================================== */

function addMedMriItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-mri-larmor-rf";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "em-induction";
  const conceptId = "medical-mri-proton-precession-rf";

  // 1-4: Quantitative MCQs (given proton precession constant 42.6 MHz T^-1 in stem)
  pushCalcMcq(ctx, {
    slug: "mri-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["larmorFrequencyMHz"],
    requiredGivens: [
      { name: "mainFieldT", value: 1.5, unit: "T", source: "either" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    targetQuantityKey: "larmorFrequencyMHz",
    unit: "MHz",
    stem: "Hydrogen protons in an MR scanner precess about the main superconducting magnetic field of flux density $B_0 = 1.50\\text{ T}$. Given that the proton precession frequency obeys $f = (42.6\\text{ MHz T}^{-1}) B_0$, calculate the required RF pulse frequency.",
    distractors: () => [
      { value: 42.6 / 1.5, rationale: "Divides the constant by $B_0$ instead of multiplying." },
      { value: 42.6 * 1.5 * 2, rationale: "Applies an erroneous factor of two." },
      { value: 42.6 * 1.5 * 1.5, rationale: "Squares the magnetic flux density." },
    ],
    workedSolution: (_q, ans) =>
      `Larmor frequency $f = 42.6\\text{ MHz T}^{-1} \\times 1.50\\text{ T} = ${ans}$.`,
    planSummary: "Compute hydrogen proton Larmor RF resonance frequency from given main field",
  });

  pushCalcMcq(ctx, {
    slug: "mri-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "rf-excitation",
      mainFieldT: 3.0,
      gradientFieldTm: 0.03,
      sliceOffsetM: 0.08,
      sliceThicknessMm: 3.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["rfWavelengthM"],
    requiredGivens: [
      { name: "mainFieldT", value: 3.0, unit: "T", source: "either" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    targetQuantityKey: "rfWavelengthM",
    unit: "m",
    stem: "A clinical $3.00\\text{ T}$ MR scanner excites hydrogen protons precessing at $f = (42.6\\text{ MHz T}^{-1}) B_0$. Calculate the free-space wavelength of the RF pulses used ($c = 3.00 \\times 10^8\\text{ m s}^{-1}$).",
    distractors: (q) => [
      { value: 3.0e8 / (42.6e6), rationale: "Omits the $3.00\\text{ T}$ factor when finding the Larmor frequency." },
      { value: numQ(q, "larmorFrequencyMHz"), rationale: "Reports frequency in MHz rather than wavelength in metres." },
      { value: numQ(q, "rfWavelengthM") * 2, rationale: "Uses half the actual resonance frequency." },
    ],
    workedSolution: (q, ans) =>
      `First $f = 42.6 \\times 3.00 = ${fmtTex(numQ(q, "larmorFrequencyMHz"))}\\text{ MHz}$. Then $\\lambda = \\frac{c}{f} = \\frac{3.00 \\times 10^8}{${fmtTex(numQ(q, "larmorFrequencyHz"))}} = ${ans}$.`,
    planSummary: "Determine free-space wavelength of MRI excitation radio frequency pulses",
  });

  pushCalcMcq(ctx, {
    slug: "mri-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "rf-excitation",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.05,
      sliceThicknessMm: 2.5,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["rfPhotonEnergyEv"],
    requiredGivens: [
      { name: "mainFieldT", value: 1.5, unit: "T", source: "either" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    targetQuantityKey: "rfPhotonEnergyEv",
    unit: "eV",
    stem: "In a $1.50\\text{ T}$ MR scanner where proton precession follows $f = (42.6\\text{ MHz T}^{-1}) B_0$, calculate the energy of a single RF excitation photon in electron-volts (confirming MRI radiation is non-ionising).",
    distractors: (q) => [
      { value: numQ(q, "rfPhotonEnergyJ"), rationale: "Leaves the photon energy in joules instead of converting to electron-volts." },
      { value: numQ(q, "rfPhotonEnergyEv") * 1e-6, rationale: "Forgets the mega ($10^6$) prefix on the frequency in MHz." },
      { value: numQ(q, "rfPhotonEnergyEv") / 1.5, rationale: "Omits the $1.50\\text{ T}$ flux density factor." },
    ],
    workedSolution: (q, ans) =>
      `$f = 42.6 \\times 1.50 = 63.9\\text{ MHz}$. $E = hf = 6.63 \\times 10^{-34} \\times 6.39 \\times 10^7 = ${fmtTex(numQ(q, "rfPhotonEnergyJ"))}\\text{ J}$. Dividing by $1.60 \\times 10^{-19}\\text{ J eV}^{-1}$ gives ${ans}, orders of magnitude below ionisation energies.`,
    planSummary: "Calculate MRI RF photon energy in electron-volts to verify non-ionising nature",
  });

  pushCalcMcq(ctx, {
    slug: "mri-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.025,
      sliceOffsetM: 0.12,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["sliceFrequencyShiftKHz"],
    requiredGivens: [
      { name: "gradientFieldTm", value: 0.025, unit: "T m⁻¹", source: "stem" },
      { name: "sliceOffsetM", value: 0.12, unit: "m", source: "stem" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    targetQuantityKey: "sliceFrequencyShiftKHz",
    unit: "kHz",
    stem: "To locate a patient cross-section $0.120\\text{ m}$ from the bore centre, gradient coils add a uniform magnetic-field gradient of $0.0250\\text{ T m}^{-1}$. Using $f = (42.6\\text{ MHz T}^{-1}) B$, calculate the frequency shift $\\Delta f$ of protons in that slice relative to the centre.",
    distractors: (q) => [
      { value: numQ(q, "sliceFrequencyShiftKHz") * 0.5, rationale: "Halves the slice offset erroneously." },
      { value: (42.6 * 0.025 * 1e3) / 0.12, rationale: "Divides by slice offset instead of multiplying." },
      { value: numQ(q, "larmorFrequencyMHz"), rationale: "Computes the centre Larmor frequency in MHz rather than the gradient shift." },
    ],
    workedSolution: (_q, ans) =>
      `Field offset $\\Delta B = G x = 0.0250 \\times 0.120 = 3.00 \\times 10^{-3}\\text{ T}$. Frequency shift $\\Delta f = 42.6 \\times 10^3\\text{ kHz T}^{-1} \\times 3.00 \\times 10^{-3}\\text{ T} = ${ans}$.`,
    planSummary: "Compute gradient-coil Larmor frequency shift for MRI spatial slice localisation",
  });

  // 5-8: Pure qualitative MCQs (strictly aligned with AQA 3.10.4.3 bullets)
  pushQualMcq(ctx, {
    slug: "mri-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "rf-excitation",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    targetQuantityKey: "protonPrecessionPrinciple",
    stem: "Before an RF excitation pulse is transmitted in an MR scanner, how do hydrogen nuclei inside the patient's soft tissue behave in the main magnetic field?",
    correctOption: (a) =>
      `The ${a} lines at their characteristic resonant frequency.`,
    distractors: [
      { text: "Hydrogen nuclei emit continuous X-ray photons as they accelerate linearly toward the scanner walls.", rationale: "MR scanners use non-ionising RF radiation, not X-rays, and protons precess in place." },
      { text: "Hydrogen atoms ionise completely into free electrons that drift around the bore as an electric current.", rationale: "The static magnetic field does not ionise hydrogen atoms." },
      { text: "Only calcium nuclei in solid bone align with the field while water protons remain unaffected.", rationale: "MRI primarily images abundant hydrogen nuclei (protons) in water and soft tissue." },
    ],
    workedSolution: (a) =>
      `Inside the bore, ${a}, enabling selective excitation by resonant RF pulses.`,
    planSummary: "Describe proton alignment and precession inside an MR superconducting magnet",
  });

  pushQualMcq(ctx, {
    slug: "mri-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    targetQuantityKey: "gradientCoilRole",
    stem: "What is the primary function of the gradient field coils positioned inside the bore of an MR scanner?",
    correctOption: (a) =>
      `The ${a} so RF pulses excite only one known location at a time.`,
    distractors: [
      { text: "Gradient coils generate the primary multi-tesla static field required to align all protons initially.", rationale: "The superconducting main magnet supplies the primary static field; gradient coils add small spatial variations." },
      { text: "Gradient coils collimate high-energy X-rays into a narrow fan beam across the patient.", rationale: "MR scanners do not use X-rays." },
      { text: "Gradient coils cool the patient's skin to prevent acoustic heating from ultrasound waves.", rationale: "MRI uses radio frequency electromagnetic pulses rather than ultrasound." },
    ],
    workedSolution: (a) =>
      `Because precession frequency depends on local $B$, ${a}.`,
    planSummary: "Explain role of MRI gradient coils in scanning a patient cross-section",
  });

  pushQualMcq(ctx, {
    slug: "mri-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "rf-excitation",
      mainFieldT: 3.0,
      gradientFieldTm: 0.025,
      sliceOffsetM: 0.08,
      sliceThicknessMm: 3.0,
      gyromagneticMHzPerT: 42.6,
    },
    targetQuantityKey: "rfExcitationCycle",
    stem: "How does an MR scanner obtain the signals needed by its computer to form a cross-sectional image of soft tissue?",
    correctOption: (a) =>
      `Successive ${a} after detection by the receiver coils.`,
    distractors: [
      { text: "A rotating X-ray tube measures exponential photon attenuation across an opposing ring of detectors.", rationale: "That describes a CT scanner rather than an MR scanner." },
      { text: "Piezoelectric crystals detect ultrasound echoes reflected from acoustic impedance boundaries.", rationale: "That describes medical ultrasound B-scanning." },
      { text: "A gamma camera counts 140 keV gamma photons emitted by an injected technetium tracer.", rationale: "That describes radionuclide scintigraphy rather than MRI." },
    ],
    workedSolution: (a) =>
      `During an MR scan, ${a} as computer processing maps signal position and intensity across the slice.`,
    planSummary: "Explain RF excitation and de-excitation signal detection in an MR scanner",
  });

  pushQualMcq(ctx, {
    slug: "mri-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    targetQuantityKey: "mriSafetyProfile",
    stem: "Why is MRI often preferred to CT for repeated brain and soft-tissue scans, yet strictly contraindicated for certain patients?",
    correctOption: (a) =>
      `MRI uses ${a} due to the intense static and switching magnetic fields.`,
    distractors: [
      { text: "MRI delivers a small ionising beta dose that damages pacemakers but avoids bone artefacts.", rationale: "MRI uses strictly non-ionising RF radiation; pacemakers fail due to magnetic forces and induced emfs." },
      { text: "MRI is far cheaper and faster than plain X-rays, though it cannot image organs containing water.", rationale: "MRI is slower and more expensive than plain X-rays, and it relies specifically on water protons." },
      { text: "MRI exposes patients to high-intensity ultraviolet radiation that overheats titanium implants.", rationale: "MRI uses radio-frequency waves, not ultraviolet radiation." },
    ],
    workedSolution: (a) =>
      `Because ${a}, patients are screened carefully for ferromagnetic clips, shrapnel, or cardiac pacemakers before entering the scanner room.`,
    planSummary: "Evaluate non-ionising MRI safety benefits and ferromagnetic contraindications",
  });

  // 9-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "mri-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.15,
      sliceThicknessMm: 5.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["larmorFrequencyMHz", "sliceBandwidthKHz", "gradientCoilRole"],
    requiredGivens: [
      { name: "mainFieldT", value: 1.5, unit: "T", source: "either" },
      { name: "gradientFieldTm", value: 0.02, unit: "T m⁻¹", source: "stem" },
      { name: "sliceThicknessMm", value: 5.0, unit: "mm", source: "stem" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    stem: "A clinical $1.50\\text{ T}$ MR scanner applies a field gradient of $0.0200\\text{ T m}^{-1}$ along the patient axis to isolate a $5.00\\text{ mm}$ thick cross-section. The proton precession frequency is $f = (42.6\\text{ MHz T}^{-1}) B$.",
    planSummary: "Calculate MRI centre resonance frequency and slice bandwidth and explain gradient coil role",
    subpartPlan: [
      "calculate centre Larmor frequency",
      "calculate frequency bandwidth across the selected slice thickness",
      "explain how gradient coils enable spatial cross-section scanning",
    ],
    build: (q) => {
      const f0 = fmt3(numQ(q, "larmorFrequencyMHz"), "MHz");
      const bw = fmt3(numQ(q, "sliceBandwidthKHz"), "kHz");
      const gradRole = strQ(q, "gradientCoilRole");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the precession frequency of hydrogen protons at the $1.50\\text{ T}$ bore centre.",
            marks: 1,
            targetQuantityKey: "larmorFrequencyMHz",
            expectedAnswer: f0,
            workingSteps: [`Multiply $42.6\\text{ MHz T}^{-1} \\times 1.50\\text{ T} = ${f0}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the range of resonant frequencies (bandwidth in kHz) across the $5.00\\text{ mm}$ slice.",
            marks: 2,
            targetQuantityKey: "sliceBandwidthKHz",
            expectedAnswer: bw,
            workingSteps: [
              "Find $\\Delta B = 0.0200\\text{ T m}^{-1} \\times 5.00 \\times 10^{-3}\\text{ m} = 1.00 \\times 10^{-4}\\text{ T}$.",
              `Multiply by $42.6 \\times 10^3\\text{ kHz T}^{-1}$ to obtain ${bw}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain why gradient coils are needed in addition to the main superconducting magnet.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "gradientCoilRole",
            expectedAnswer: `The ${gradRole}, ensuring each region precesses at a unique resonant frequency.`,
            workingSteps: [
              "In a uniform field alone, all protons precess at the same frequency so position cannot be distinguished.",
              `State ${gradRole}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct frequency ${f0}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Calculates $\\Delta B = 0.0200 \\times 5.00 \\times 10^{-3} = 1.00 \\times 10^{-4}\\text{ T}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct slice bandwidth ${bw}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${gradRole}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes unique local $B$ gives a unique resonant RF frequency for spatial mapping.", marks: 1 },
        ],
        workedSolution: `(a) $f_0 = 42.6 \\times 1.50 = ${f0}$. (b) $\\Delta B = 0.0200 \\times 5.00 \\times 10^{-3} = 1.00 \\times 10^{-4}\\text{ T}$, giving $\\Delta f = ${bw}$. (c) ${gradRole}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "mri-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "rf-excitation",
      mainFieldT: 3.0,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 3.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["larmorFrequencyMHz", "rfPhotonEnergyEv", "mriSafetyProfile"],
    requiredGivens: [
      { name: "mainFieldT", value: 3.0, unit: "T", source: "either" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    stem: "A high-field $3.00\\text{ T}$ MR scanner excites water protons precessing according to $f = (42.6\\text{ MHz T}^{-1}) B_0$.",
    planSummary: "Verify non-ionising RF photon energy in a clinical scanner and compare safety constraints",
    subpartPlan: [
      "calculate RF resonance frequency",
      "calculate photon energy in eV and justify non-ionising status",
      "state safety advantages and two contraindications",
    ],
    build: (q) => {
      const fMHz = fmt3(numQ(q, "larmorFrequencyMHz"), "MHz");
      const eEv = fmt3(numQ(q, "rfPhotonEnergyEv"), "eV");
      const safe = strQ(q, "mriSafetyProfile");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the RF excitation frequency for protons in the $3.00\\text{ T}$ field.",
            marks: 1,
            targetQuantityKey: "larmorFrequencyMHz",
            expectedAnswer: fMHz,
            workingSteps: [`$f = 42.6 \\times 3.00 = ${fMHz}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the energy of each RF photon in eV and explain why this radiation cannot ionise living cells.",
            marks: 3,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "rfPhotonEnergyEv",
            expectedAnswer: `${eEv} (far below the ~10 eV required for atomic ionisation)`,
            workingSteps: [
              `Compute $E = hf = 6.63 \\times 10^{-34} \\times ${fmtTex(numQ(q, "larmorFrequencyHz"))}$.`,
              `Divide by $1.60 \\times 10^{-19}$ to obtain ${eEv}.`,
              "Compare with atomic ionisation energies (~10 eV) to confirm non-ionising nature.",
            ],
          },
          {
            partId: "c",
            prompt: "State one major clinical advantage of MRI over CT and identify patients for whom MRI is unsafe.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "mriSafetyProfile",
            expectedAnswer: `Superior soft-tissue contrast using ${safe}.`,
            workingSteps: [
              "State high soft-tissue contrast with zero ionising radiation dose.",
              "State patients with ferromagnetic implants, vascular clips, or pacemakers are excluded.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct frequency ${fMHz}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $E = hf$ and divides by $1.60 \\times 10^{-19}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct photon energy ${eEv}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes photon energy is millions of times smaller than atomic ionisation energy.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${safe}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes superior soft-tissue contrast compared with CT.", marks: 1 },
        ],
        workedSolution: `(a) $f = ${fMHz}$. (b) $E = hf / e = ${eEv}$, vastly below ionisation energies (~10 eV). (c) MRI provides high soft-tissue contrast using ${safe}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "mri-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 2.0,
      gradientFieldTm: 0.03,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    hiddenQuantities: ["sliceFieldT", "sliceLarmorFrequencyMHz", "rfExcitationCycle"],
    requiredGivens: [
      { name: "mainFieldT", value: 2.0, unit: "T", source: "either" },
      { name: "gradientFieldTm", value: 0.03, unit: "T m⁻¹", source: "stem" },
      { name: "sliceOffsetM", value: 0.1, unit: "m", source: "stem" },
      { name: "gyromagneticMHzPerT", value: 42.6, source: "stem" },
    ],
    stem: "An MR scanner with main field $B_0 = 2.00\\text{ T}$ switches on a linear gradient of $0.0300\\text{ T m}^{-1}$. Consider a small tissue region located $0.100\\text{ m}$ in the positive gradient direction ($f = (42.6\\text{ MHz T}^{-1}) B$).",
    planSummary: "Compute local magnetic flux density and resonant frequency at a shifted slice",
    subpartPlan: [
      "calculate total magnetic flux density in the target region",
      "calculate exact resonant RF frequency for that region",
      "describe what occurs during and after the short RF pulse",
    ],
    build: (q) => {
      const bSlice = fmt3(numQ(q, "sliceFieldT"), "T");
      const fSlice = fmt3(numQ(q, "sliceLarmorFrequencyMHz"), "MHz");
      const rfTxt = strQ(q, "rfExcitationCycle");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the total magnetic flux density $B$ at the selected region.",
            marks: 1,
            targetQuantityKey: "sliceFieldT",
            expectedAnswer: bSlice,
            workingSteps: [`$B = 2.00 + 0.0300 \\times 0.100 = ${bSlice}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the RF excitation frequency needed to excite protons specifically in that region.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "sliceLarmorFrequencyMHz",
            expectedAnswer: fSlice,
            workingSteps: [`Multiply $42.6\\text{ MHz T}^{-1} \\times ${bSlice} = ${fSlice}$.`],
          },
          {
            partId: "c",
            prompt: "Describe how the short RF pulse produces data for computer image reconstruction.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "rfExcitationCycle",
            expectedAnswer: `The ${rfTxt} after the receiver detects the emitted signals.`,
            workingSteps: [
              "State short RF pulse excites protons to change spin state.",
              "State excited protons emit RF signals on de-excitation, detected and processed by a computer.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct total flux density ${bSlice}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Multiplies local $B$ by $42.6\\text{ MHz T}^{-1}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct resonant frequency ${fSlice}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${rfTxt}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links detected signal strengths across successive regions to computer image reconstruction.", marks: 1 },
        ],
        workedSolution: `(a) $B = 2.00 + 0.003 = ${bSlice}$. (b) $f = 42.6 \\times 2.003 = ${fSlice}$. (c) ${rfTxt}.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (strictly aligned with AQA 3.10.4.3 — no magnet production or relaxation times!)
  pushSixMarkLor(ctx, {
    slug: "mri-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "scanner-bore",
      mainFieldT: 1.5,
      gradientFieldTm: 0.02,
      sliceOffsetM: 0.1,
      sliceThicknessMm: 4.0,
      gyromagneticMHzPerT: 42.6,
    },
    targetQuantityKey: "mriLorSummary",
    stem: "Magnetic resonance (MR) scanners produce detailed cross-sectional images of soft tissues such as the brain and spinal cord without exposing patients to ionising radiation.",
    prompt: "Explain the basic physical principles by which an MR scanner produces a cross-sectional image of a patient, and discuss its key safety advantages and patient contraindications.",
    expectedAnswer: (anchor) =>
      `In an MR scanner, ${anchor}. Because radio-frequency photons are non-ionising it avoids radiation damage and offers excellent soft-tissue contrast, though intense magnetic fields prohibit ferromagnetic implants and pacemakers.`,
    workingSteps: [
      "State that spinning hydrogen nuclei (protons) align with spins parallel and precess about the field lines of the superconducting magnet.",
      "Explain that gradient field coils vary magnetic flux density across the patient cross-section to isolate successive small regions.",
      "Explain that short RF pulses at the local resonant frequency excite protons and change their spin state in those small regions.",
      "Explain that excited protons emit RF signals as they de-excite, which are detected and processed by a computer to build a cross-sectional image.",
      "Evaluate non-ionising safety/soft-tissue contrast versus ferromagnetic implant/pacemaker exclusions, scan duration, and cost.",
    ],
    criteriaSix: [
      "L1: States that spinning hydrogen nuclei (protons) in tissue align with spins parallel in the strong field of a superconducting magnet.",
      "L1: States that the aligned protons precess about the magnetic field lines at a frequency proportional to local flux density.",
      "L2: Explains that gradient field coils vary the magnetic field across the patient to scan a cross-section in successive small regions.",
      "L2: Explains that short radio frequency (RF) pulses cause excitation and a change of spin state specifically in the matched region.",
      "L3: Explains that excited protons emit RF signals as they de-excite, which are detected by coils and processed by a computer into a visual image.",
      "L3: Evaluates safety accurately: non-ionising RF gives high soft-tissue contrast without radiation dose, but ferromagnetic implants and pacemakers are excluded (plus claustrophobia/long scan time).",
    ],
    workedSolution: (anchor) =>
      `An MR scanner relies on ${anchor}: spinning hydrogen nuclei align parallel and precess in the superconducting magnet's field; gradient coils vary the field across the cross-section so short RF pulses excite spin states in successive small regions; as protons de-excite they emit RF signals detected and reconstructed by a computer. MRI avoids ionising radiation and delivers high soft-tissue contrast, but cannot scan patients with pacemakers or ferromagnetic metallic implants.`,
    planSummary: "Extended level-of-response account of MR scanner principles and clinical safety profile",
  });
}

/* ========================================================================== */
/*  4. al-og-med-ear-ossicles-curves (12 items — Option 3.10.2.1–3.10.2.3)    */
/* ========================================================================== */

function addMedEarItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-ear-ossicles-curves";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "waves";
  const conceptId = "medical-ear-ossicles-loudness";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "ear-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ossicles-pressure",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.04,
      incidentIntensityWm2: 1.0e-6,
      hearingProfile: "normal",
    },
    hiddenQuantities: ["pressureAmplificationFactor"],
    requiredGivens: [
      { name: "eardrumAreaMm2", value: 64, unit: "mm²", source: "either" },
      { name: "ovalWindowAreaMm2", value: 3.2, unit: "mm²", source: "either" },
      { name: "leverRatio", value: 1.3, source: "either" },
    ],
    targetQuantityKey: "pressureAmplificationFactor",
    stem: "In a model of the human middle ear, the eardrum has effective area $A_1 = 64.0\\text{ mm}^2$, the oval window has area $A_2 = 3.20\\text{ mm}^2$, and the ossicles act as a lever increasing force by a factor $F_2 / F_1 = 1.30$. Calculate the overall pressure amplification factor $P_{\\text{oval}} / P_{\\text{drum}}$.",
    distractors: () => [
      { value: 64 / 3.2, rationale: "Includes the area ratio $A_1 / A_2$ but omits the ossicles lever gain $1.30$." },
      { value: (64 / 3.2) / 1.3, rationale: "Divides by the lever ratio instead of multiplying." },
      { value: 64 / (3.2 * 3.2), rationale: "Squares the oval window area in the denominator." },
    ],
    workedSolution: (_q, ans) =>
      `$\\frac{P_{\\text{oval}}}{P_{\\text{drum}}} = \\left(\\frac{F_2}{F_1}\\right)\\left(\\frac{A_1}{A_2}\\right) = 1.30 \\times \\frac{64.0}{3.20} = ${ans}$.`,
    planSummary: "Calculate middle-ear pressure amplification from lever ratio and eardrum-to-oval-window area ratio",
  });

  pushCalcMcq(ctx, {
    slug: "ear-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "ossicles-pressure",
      eardrumAreaMm2: 60,
      ovalWindowAreaMm2: 3.0,
      leverRatio: 1.4,
      eardrumPressurePa: 0.05,
      incidentIntensityWm2: 2.0e-5,
      hearingProfile: "normal",
    },
    hiddenQuantities: ["ovalWindowPressurePa"],
    requiredGivens: [
      { name: "eardrumAreaMm2", value: 60, unit: "mm²", source: "either" },
      { name: "ovalWindowAreaMm2", value: 3.0, unit: "mm²", source: "either" },
      { name: "leverRatio", value: 1.4, source: "either" },
      { name: "eardrumPressurePa", value: 0.05, unit: "Pa", source: "stem" },
    ],
    targetQuantityKey: "ovalWindowPressurePa",
    unit: "Pa",
    stem: "A sound wave exerts a peak pressure variation of $0.0500\\text{ Pa}$ across an eardrum of area $60.0\\text{ mm}^2$. If the ossicles have a force-amplification lever ratio of $1.40$ and transmit to an oval window of area $3.00\\text{ mm}^2$, what pressure amplitude acts on the cochlear fluid at the oval window?",
    distractors: () => [
      { value: 0.05 * (60 / 3.0), rationale: "Omits the $1.40$ ossicles lever force ratio." },
      { value: 0.05 * 1.4, rationale: "Applies only the lever ratio and ignores the area reduction." },
      { value: 0.05 / (1.4 * 20), rationale: "Divides by the amplification factor instead of multiplying." },
    ],
    workedSolution: (_q, ans) =>
      `Amplification factor $= 1.40 \\times \\frac{60.0}{3.00} = 28.0$. Oval-window pressure $= 28.0 \\times 0.0500 = ${ans}$.`,
    planSummary: "Compute pressure amplitude transmitted to cochlear fluid via middle-ear ossicles",
  });

  pushCalcMcq(ctx, {
    slug: "ear-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.02,
      incidentIntensityWm2: 3.16e-5,
      hearingProfile: "normal",
    },
    hiddenQuantities: ["intensityLevelDb"],
    requiredGivens: [
      { name: "incidentIntensityWm2", value: 3.16e-5, unit: "W m⁻²", source: "stem" },
    ],
    targetQuantityKey: "intensityLevelDb",
    unit: "dB",
    stem: "At a $1.0\\text{ kHz}$ reference tone, the acoustic intensity reaching a listener's ear is $3.16 \\times 10^{-5}\\text{ W m}^{-2}$. Taking the threshold of hearing $I_0 = 1.0 \\times 10^{-12}\\text{ W m}^{-2}$, calculate the sound intensity level in decibels.",
    distractors: (q) => [
      { value: numQ(q, "intensityLevelDb") / 10, rationale: "Computes $\\log_{10}(I/I_0)$ in bels rather than multiplying by 10 for decibels." },
      { value: 10 * Math.log(3.16e-5 / 1.0e-12), rationale: "Uses natural logarithm $\\ln$ instead of base-10 logarithm $\\log_{10}$." },
      { value: 20 * Math.log10(3.16e-5 / 1.0e-12), rationale: "Uses a factor of 20 (amplitude) instead of 10 (intensity)." },
    ],
    workedSolution: (_q, ans) =>
      `$\\text{Intensity level} = 10\\log_{10}\\left(\\frac{3.16 \\times 10^{-5}}{1.0 \\times 10^{-12}}\\right) = 10\\log_{10}(3.16 \\times 10^7) = ${ans}$.`,
    planSummary: "Calculate decibel sound intensity level relative to hearing threshold",
  });

  pushCalcMcq(ctx, {
    slug: "ear-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.04,
      incidentIntensityWm2: 2.5e-4,
      hearingProfile: "noise-induced",
    },
    hiddenQuantities: ["intensityLevelDb"],
    requiredGivens: [
      { name: "incidentIntensityWm2", value: 2.5e-4, unit: "W m⁻²", source: "stem" },
    ],
    targetQuantityKey: "intensityLevelDb",
    unit: "dB",
    stem: "Workshop machinery exposes an unprotected operator to a $4.0\\text{ kHz}$ sound wave of intensity $2.50 \\times 10^{-4}\\text{ W m}^{-2}$. Using $I_0 = 1.0 \\times 10^{-12}\\text{ W m}^{-2}$, find the intensity level in dB.",
    distractors: (q) => [
      { value: numQ(q, "intensityLevelDb") / 10, rationale: "Omits the factor of 10 converting bels to decibels." },
      { value: 10 * Math.log(2.5e-4 / 1.0e-12), rationale: "Uses natural log instead of $\\log_{10}$." },
      { value: 10 * Math.log10(2.5e-4 / 1.0e-10), rationale: "Uses an incorrect threshold value $10^{-10}\\text{ W m}^{-2}$." },
    ],
    workedSolution: (_q, ans) =>
      `$\\text{Intensity level} = 10\\log_{10}\\left(\\frac{2.50 \\times 10^{-4}}{1.0 \\times 10^{-12}}\\right) = ${ans}$.`,
    planSummary: "Compute industrial workshop noise level in dB from sound intensity",
  });

  pushCalcMcq(ctx, {
    slug: "ear-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "ossicles-pressure",
      eardrumAreaMm2: 72,
      ovalWindowAreaMm2: 3.6,
      leverRatio: 1.5,
      eardrumPressurePa: 0.08,
      incidentIntensityWm2: 1.0e-4,
      hearingProfile: "normal",
    },
    hiddenQuantities: ["pressureAmplificationFactor"],
    requiredGivens: [
      { name: "eardrumAreaMm2", value: 72, unit: "mm²", source: "either" },
      { name: "ovalWindowAreaMm2", value: 3.6, unit: "mm²", source: "either" },
      { name: "leverRatio", value: 1.5, source: "either" },
    ],
    targetQuantityKey: "pressureAmplificationFactor",
    stem: "A mammal's middle ear has an eardrum area of $72.0\\text{ mm}^2$, an oval window area of $3.60\\text{ mm}^2$, and an ossicles lever force gain of $1.50$. By what factor is acoustic pressure amplified between the eardrum and the oval window?",
    distractors: () => [
      { value: 72 / 3.6, rationale: "Computes only the area ratio without multiplying by the lever gain." },
      { value: (72 / 3.6) / 1.5, rationale: "Divides the area ratio by the lever gain." },
      { value: 72 / 3.6 + 1.5, rationale: "Adds the lever gain and area ratio instead of multiplying them." },
    ],
    workedSolution: (_q, ans) =>
      `Pressure amplification $= 1.50 \\times \\frac{72.0}{3.60} = 1.50 \\times 20.0 = ${ans}$.`,
    planSummary: "Calculate total pressure gain across ossicles and oval window",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "ear-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ossicles-pressure",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.04,
      incidentIntensityWm2: 1.0e-6,
      hearingProfile: "normal",
    },
    targetQuantityKey: "ossiclesMechanism",
    stem: "Why would almost all airborne sound energy be reflected if waves struck the fluid-filled cochlea directly without the middle ear, and how do the ossicles and oval window overcome this?",
    correctOption: (a) =>
      `Because air and fluid have mismatched acoustic impedances, the ${a} to drive fluid vibrations efficiently.`,
    distractors: [
      { text: "The ossicles reduce force while spreading vibration over a wider oval window to slow the sound wave down.", rationale: "The ossicles increase force and concentrate it onto a much smaller oval window area." },
      { text: "The ossicles convert longitudinal air waves directly into transverse electrical pulses before the oval window.", rationale: "Transduction to nerve impulses happens inside the cochlea hair cells, not in the bony ossicles." },
      { text: "The ossicles act as a low-pass filter blocking all frequencies above 1 kHz from entering the cochlea.", rationale: "Human hearing peaks in sensitivity around 3 kHz and extends up to ~20 kHz." },
    ],
    workedSolution: (a) =>
      `To overcome the large impedance mismatch between air and cochlear fluid, the ${a}.`,
    planSummary: "Explain acoustic impedance matching via middle-ear ossicles lever and oval window area",
  });

  pushQualMcq(ctx, {
    slug: "ear-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.02,
      incidentIntensityWm2: 1.0e-6,
      hearingProfile: "normal",
    },
    targetQuantityKey: "logarithmicRationale",
    stem: "Why is sound intensity level measured on the logarithmic decibel scale rather than on a simple linear scale of $\\text{W m}^{-2}$?",
    correctOption: (a) =>
      `Because ${a}, so equal increments in dB match roughly equal perceived loudness steps.`,
    distractors: [
      { text: "Because sound waves cannot propagate linearly above 1 W m⁻² without becoming transverse waves.", rationale: "Sound remains longitudinal; the decibel scale reflects human sensory perception and dynamic range." },
      { text: "Because the threshold of hearing is zero watts per square metre, making linear ratios impossible.", rationale: "The threshold of hearing is finite ($I_0 = 1.0 \\times 10^{-12}\\text{ W m}^{-2}$)." },
      { text: "Because perceived loudness is directly proportional to the square of sound intensity.", rationale: "Perceived loudness follows a logarithmic, not quadratic, dependence on intensity." },
    ],
    workedSolution: (a) =>
      `The ear detects intensities spanning roughly twelve orders of magnitude ($10^{-12}$ to $1\\text{ W m}^{-2}$) and ${a}.`,
    planSummary: "Justify use of logarithmic decibel scale from human loudness perception",
  });

  pushQualMcq(ctx, {
    slug: "ear-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.02,
      incidentIntensityWm2: 1.0e-5,
      hearingProfile: "noise-induced",
    },
    targetQuantityKey: "hearingDefectEffect",
    stem: "An audiologist plots a factory worker's threshold of hearing (patient curve P on the equal-loudness chart). What characteristic defect is revealed by the sharp upward notch centred near $4\\text{ kHz}$?",
    correctOption: (a) =>
      `The trace shows that ${a} following prolonged exposure to loud industrial noise.`,
    distractors: [
      { text: "Normal healthy hearing, which always has its poorest sensitivity at 4 kHz.", rationale: "Normal hearing is actually most sensitive around 3–4 kHz, not least sensitive." },
      { text: "Purely age-related hearing loss, which only raises thresholds below 100 Hz.", rationale: "Age-related loss elevates thresholds progressively across all high frequencies rather than only below 100 Hz." },
      { text: "A flat 40 dB elevation at all frequencies caused exclusively by ear canal resonance.", rationale: "A sharp localised notch near 4 kHz is the hallmark of noise-induced hearing loss." },
    ],
    workedSolution: (a) =>
      `Prolonged loud noise damages cochlear hair cells tuned near $4\\text{ kHz}$: ${a}.`,
    planSummary: "Interpret noise-induced mid-high frequency threshold notch on an equal-loudness curve",
  });

  pushQualMcq(ctx, {
    slug: "ear-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.02,
      incidentIntensityWm2: 1.0e-5,
      hearingProfile: "age-related",
    },
    targetQuantityKey: "hearingDefectEffect",
    stem: "An elderly patient's threshold curve (patient curve P) matches the normal curve at low frequencies but rises steadily across all higher frequencies. Which defect does this illustrate?",
    correctOption: (a) =>
      `It demonstrates that ${a}, reducing the upper audible frequency limit.`,
    distractors: [
      { text: "Noise-induced loss confined strictly to a narrow band near 200 Hz.", rationale: "Noise-induced loss typically forms a distinct notch near 4 kHz." },
      { text: "Improved sensitivity to treble frequencies as the ossicles stiffen with age.", rationale: "A higher threshold curve means greater intensity is needed to hear—worse sensitivity, not improved." },
      { text: "Complete loss of sound detection at 1 kHz while ultrasonic frequencies remain audible.", rationale: "High-frequency hearing deteriorates first with age." },
    ],
    workedSolution: (a) =>
      `On equal-loudness charts, ${a}, whereas low-frequency thresholds remain closer to normal.`,
    planSummary: "Interpret age-related high-frequency hearing loss on equal-loudness curves",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "ear-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "ossicles-pressure",
      eardrumAreaMm2: 66,
      ovalWindowAreaMm2: 3.3,
      leverRatio: 1.35,
      eardrumPressurePa: 0.06,
      incidentIntensityWm2: 1.0e-5,
      hearingProfile: "normal",
    },
    hiddenQuantities: [
      "pressureAmplificationFactor",
      "ovalWindowPressurePa",
      "ossiclesMechanism",
    ],
    requiredGivens: [
      { name: "eardrumAreaMm2", value: 66, unit: "mm²", source: "either" },
      { name: "ovalWindowAreaMm2", value: 3.3, unit: "mm²", source: "either" },
      { name: "leverRatio", value: 1.35, source: "either" },
      { name: "eardrumPressurePa", value: 0.06, unit: "Pa", source: "stem" },
    ],
    stem: "Sound waves enter the outer auditory canal and vibrate an eardrum of area $66.0\\text{ mm}^2$ with a pressure amplitude of $0.0600\\text{ Pa}$. The middle-ear ossicles provide a lever force ratio of $1.35$ and drive an oval window of area $3.30\\text{ mm}^2$.",
    planSummary: "Analyse middle-ear mechanical pressure gain and transmission into the cochlea",
    subpartPlan: [
      "calculate total pressure amplification factor",
      "calculate oval window pressure amplitude",
      "explain role of middle ear transmission and cochlea frequency response",
    ],
    build: (q) => {
      const amp = fmt3(numQ(q, "pressureAmplificationFactor"));
      const pOval = fmt3(numQ(q, "ovalWindowPressurePa"), "Pa");
      const mech = strQ(q, "ossiclesMechanism");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the overall pressure amplification factor between the eardrum and oval window.",
            marks: 2,
            targetQuantityKey: "pressureAmplificationFactor",
            expectedAnswer: amp,
            workingSteps: [
              "Apply $P_{\\text{oval}} / P_{\\text{drum}} = (F_2 / F_1)(A_1 / A_2)$.",
              `Evaluate $1.35 \\times (66.0 / 3.30) = ${amp}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the resulting pressure amplitude acting on the cochlear fluid.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "ovalWindowPressurePa",
            expectedAnswer: pOval,
            workingSteps: [`Multiply ${amp} by $0.0600\\text{ Pa}$ to get ${pOval}.`],
          },
          {
            partId: "c",
            prompt: "Explain why this mechanical amplification is necessary when transferring sound from air into the inner ear.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "ossiclesMechanism",
            expectedAnswer: `The ${mech}, overcoming the acoustic impedance mismatch between air and fluid so waves are transmitted rather than reflected.`,
            workingSteps: [
              `State ${mech}.`,
              "Explain this matches the acoustic impedance of air to dense cochlear fluid.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Multiplies lever ratio $1.35$ by area ratio $66.0 / 3.30$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct pressure amplification factor ${amp}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct oval-window pressure ${pOval}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${mech}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes impedance matching prevents excessive reflection at the air–fluid boundary.", marks: 1 },
        ],
        workedSolution: `(a) Pressure gain $= 1.35 \\times (66.0 / 3.30) = ${amp}$. (b) $P_{\\text{oval}} = ${amp} \\times 0.0600 = ${pOval}$. (c) The ${mech} to match air to fluid impedance.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "ear-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.03,
      incidentIntensityWm2: 5.0e-6,
      hearingProfile: "normal",
    },
    hiddenQuantities: ["intensityLevelDb", "dbaScaleRole"],
    requiredGivens: [
      { name: "incidentIntensityWm2", value: 5.0e-6, unit: "W m⁻²", source: "stem" },
    ],
    stem: "An acoustic engineer measures a steady tone of intensity $5.00 \\times 10^{-6}\\text{ W m}^{-2}$ while calibrating equal-loudness curves using a $1.0\\text{ kHz}$ reference tone ($I_0 = 1.0 \\times 10^{-12}\\text{ W m}^{-2}$).",
    planSummary: "Compute dB level and explain production of equal-loudness curves and dBA weighting",
    subpartPlan: [
      "define acoustic intensity and compute decibel level",
      "outline how an equal-loudness curve is produced experimentally",
      "distinguish dB and dBA measurement scales",
    ],
    build: (q) => {
      const db = fmt3(numQ(q, "intensityLevelDb"), "dB");
      const dba = strQ(q, "dbaScaleRole");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the sound intensity level in dB for an intensity of $5.00 \\times 10^{-6}\\text{ W m}^{-2}$.",
            marks: 2,
            targetQuantityKey: "intensityLevelDb",
            expectedAnswer: db,
            workingSteps: [
              "Apply $\\text{level} = 10\\log_{10}(I / I_0)$.",
              `Evaluate $10\\log_{10}(5.00 \\times 10^{-6} / 1.0 \\times 10^{-12}) = ${db}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Outline how an equal-loudness curve (e.g. 40 phon) is produced experimentally.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "A listener compares a pure test tone at each frequency against a 1 kHz reference tone at fixed intensity level (e.g. 40 dB) and adjusts the test tone's intensity until both sound equally loud; plotting the required dB against log frequency produces the curve.",
            workingSteps: [
              "Use a 1 kHz reference tone fixed at a known dB level.",
              "Adjust intensity of test tones across frequencies until perceived loudness matches the reference and plot dB vs frequency.",
            ],
          },
          {
            partId: "c",
            prompt: "Explain the difference between the unweighted dB scale and the dBA scale used in environmental noise meters.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "dbaScaleRole",
            expectedAnswer: `Unweighted dB treats all frequencies equally, whereas the ${dba}, attenuating very low and very high frequencies where hearing is less sensitive.`,
            workingSteps: [
              "Note dB has flat frequency response across all frequencies.",
              `State ${dba}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes $I = 5.00 \\times 10^{-6}$ and $I_0 = 1.0 \\times 10^{-12}$ into $10\\log_{10}(I/I_0)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct intensity level ${db}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Uses a 1 kHz reference tone at fixed dB level.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Matches perceived loudness across frequencies and plots required intensity level against frequency.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes dB is unweighted across frequency.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${dba}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\text{Level} = 10\\log_{10}(5.00 \\times 10^6) = ${db}$. (b) Subjects match the loudness of test tones at different frequencies to a fixed $1\\text{ kHz}$ reference tone. (c) Unweighted dB measures raw physical intensity level, while the ${dba}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "ear-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "equal-loudness",
      eardrumAreaMm2: 64,
      ovalWindowAreaMm2: 3.2,
      leverRatio: 1.3,
      eardrumPressurePa: 0.02,
      incidentIntensityWm2: 1.0e-7,
      hearingProfile: "noise-induced",
    },
    hiddenQuantities: ["intensityLevelDb", "hearingDefectEffect"],
    requiredGivens: [
      { name: "incidentIntensityWm2", value: 1.0e-7, unit: "W m⁻²", source: "stem" },
    ],
    stem: "At $4.0\\text{ kHz}$, a patient with suspected hearing damage can only just detect a sound wave of intensity $1.00 \\times 10^{-7}\\text{ W m}^{-2}$ (shown as patient curve P on the equal-loudness graph), compared with $1.0 \\times 10^{-12}\\text{ W m}^{-2}$ for a normal ear.",
    planSummary: "Quantify threshold elevation at peak noise notch and distinguish noise-induced from age-related hearing loss",
    subpartPlan: [
      "calculate the patient threshold intensity level in dB at the notch frequency",
      "identify the hearing defect shown by curve P",
      "contrast curve P with the curve expected for age-related hearing deterioration",
    ],
    build: (q) => {
      const db = fmt3(numQ(q, "intensityLevelDb"), "dB");
      const def = strQ(q, "hearingDefectEffect");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the patient's threshold intensity level in dB at $4.0\\text{ kHz}$.",
            marks: 2,
            targetQuantityKey: "intensityLevelDb",
            expectedAnswer: db,
            workingSteps: [
              "Apply $10\\log_{10}(1.00 \\times 10^{-7} / 1.0 \\times 10^{-12})$.",
              `Obtain ${db}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Identify the cause of the hearing defect indicated by patient curve P.",
            marks: 1,
            targetMode: "qualitative",
            targetQuantityKey: "hearingDefectEffect",
            expectedAnswer: `Exposure to excessive noise, since ${def}.`,
            workingSteps: [`Recognise the localised 4 kHz notch: ${def}.`],
          },
          {
            partId: "c",
            prompt: "Describe how the threshold curve for age-related hearing deterioration differs from patient curve P.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Age-related deterioration raises the threshold progressively across all high frequencies above about 4 kHz and lowers the upper audible frequency limit, rather than creating a narrow notch around 4 kHz with recovery at higher frequencies.",
            workingSteps: [
              "Note progressive elevation across all higher frequencies.",
              "Contrast with the localised 4 kHz notch of noise injury.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes into $10\\log_{10}(I/I_0)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct threshold level ${db}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Identifies ${def}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Describes progressive high-frequency threshold rise for age-related loss.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes lowered upper frequency cutoff rather than an isolated 4 kHz notch.", marks: 1 },
        ],
        workedSolution: `(a) $10\\log_{10}(10^5) = ${db}$. (b) ${def}. (c) Age-related loss raises threshold steadily across all high frequencies without recovering above $4\\text{ kHz}$.`,
      };
    },
  });
}

/* ========================================================================== */
/*  5. al-og-med-xray-ftp-fluoroscopy (12 items — Option 3.10.5.1, .2, .4)    */
/* ========================================================================== */

function addMedXrayFtpCtItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-xray-ftp-fluoroscopy";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const conceptId = "medical-xray-ftp-fluoroscopy-ct";

  // 1-4: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "xrftp-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 80,
      pixelPitchUm: 150,
      detectorSideCm: 30,
      muTissuePerM: 22,
      muContrastPerM: 180,
      thicknessM: 0.03,
    },
    hiddenQuantities: ["totalPixelsMillions"],
    requiredGivens: [
      { name: "detectorSideCm", value: 30, unit: "cm", source: "stem" },
      { name: "pixelPitchUm", value: 150, unit: "µm", source: "either" },
    ],
    targetQuantityKey: "totalPixelsMillions",
    unit: "million pixels",
    stem: "A square flat-panel (FTP) amorphous-silicon X-ray detector measures $30.0\\text{ cm} \\times 30.0\\text{ cm}$ and uses square photodiode pixels of pitch $150\\text{ }\\mu\\text{m}$. How many million pixels make up the active detector array?",
    distractors: () => [
      { value: (30 * 1e4) / 150 / 1e6, rationale: "Calculates pixels along one side only instead of squaring for the 2D array." },
      { value: ((30 * 1e3) / 150) ** 2 / 1e6, rationale: "Uses $10^3$ instead of $10^4\\text{ }\\mu\\text{m cm}^{-1}$ when converting centimetres to micrometres." },
      { value: (((30 * 1e4) / 150) ** 2 / 1e6) * 2, rationale: "Doubles the pixel count erroneously." },
    ],
    workedSolution: (_q, ans) =>
      `Pixels per side $= \\frac{0.300\\text{ m}}{150 \\times 10^{-6}\\text{ m}} = 2000$. Total pixels $= 2000^2 = ${ans}$.`,
    planSummary: "Calculate total photodiode pixel count of a flat-panel X-ray detector",
  });

  pushCalcMcq(ctx, {
    slug: "xrftp-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 75,
      pixelPitchUm: 160,
      detectorSideCm: 32,
      muTissuePerM: 24,
      muContrastPerM: 184,
      thicknessM: 0.025,
    },
    hiddenQuantities: ["contrastTransmissionRatio"],
    requiredGivens: [
      { name: "muTissuePerM", value: 24, unit: "m⁻¹", source: "stem" },
      { name: "muContrastPerM", value: 184, unit: "m⁻¹", source: "stem" },
      { name: "thicknessM", value: 0.025, unit: "m", source: "stem" },
    ],
    targetQuantityKey: "contrastTransmissionRatio",
    stem: "During a barium-meal radiograph, a diagnostic X-ray beam passes through $0.0250\\text{ m}$ of either soft tissue ($\\mu_{\\text{t}} = 24.0\\text{ m}^{-1}$) or barium-coated gut ($\\mu_{\\text{b}} = 184\\text{ m}^{-1}$). Calculate the transmitted intensity ratio $I_{\\text{tissue}} / I_{\\text{barium}}$.",
    distractors: () => [
      { value: 184 / 24, rationale: "Divides the attenuation coefficients directly instead of applying $e^{-\\mu x}$." },
      { value: Math.exp(-160 * 0.025), rationale: "Inverts the ratio, computing $I_{\\text{barium}} / I_{\\text{tissue}}$." },
      { value: Math.exp(184 * 0.025), rationale: "Neglects soft-tissue attenuation $\\mu_{\\text{t}} x$." },
    ],
    workedSolution: (_q, ans) =>
      `From $I = I_0 e^{-\\mu x}$, $\\frac{I_{\\text{tissue}}}{I_{\\text{barium}}} = e^{(\\mu_{\\text{b}} - \\mu_{\\text{t}})x} = e^{(184 - 24.0) \\times 0.0250} = e^{4.00} = ${ans}$.`,
    planSummary: "Compute X-ray transmitted intensity contrast ratio produced by barium contrast medium",
  });

  pushCalcMcq(ctx, {
    slug: "xrftp-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ct-scanner",
      tubeVoltageKv: 120,
      pixelPitchUm: 125,
      detectorSideCm: 36,
      muTissuePerM: 20,
      muContrastPerM: 140,
      thicknessM: 0.04,
    },
    hiddenQuantities: ["minWavelengthPm"],
    requiredGivens: [{ name: "tubeVoltageKv", value: 120, unit: "kV", source: "either" }],
    targetQuantityKey: "minWavelengthPm",
    unit: "pm",
    stem: "A CT scanner X-ray tube operates at an accelerating potential difference of $120\\text{ kV}$ before filtering to form a narrow monochromatic beam. Calculate the minimum X-ray wavelength emitted by the tube in picometres.",
    distractors: (q) => [
      { value: numQ(q, "minWavelengthPm") * 1e-3, rationale: "Misconverts metres to nanometres instead of picometres." },
      { value: numQ(q, "minWavelengthPm") * 2, rationale: "Halves the maximum photon energy erroneously." },
      { value: numQ(q, "minWavelengthPm") * 0.5, rationale: "Doubles the electron accelerating energy." },
    ],
    workedSolution: (_q, ans) =>
      `$E_{\\max} = eV = 1.60 \\times 10^{-19} \\times 1.20 \\times 10^5 = 1.92 \\times 10^{-14}\\text{ J}$. Then $\\lambda_{\\min} = \\frac{hc}{E_{\\max}} = \\frac{6.63 \\times 10^{-34} \\times 3.00 \\times 10^8}{1.92 \\times 10^{-14}} = ${ans}$.`,
    planSummary: "Compute minimum X-ray wavelength produced by a CT scanner tube voltage",
  });

  pushCalcMcq(ctx, {
    slug: "xrftp-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "ct-scanner",
      tubeVoltageKv: 100,
      pixelPitchUm: 100,
      detectorSideCm: 30,
      muTissuePerM: 25,
      muContrastPerM: 125,
      thicknessM: 0.05,
    },
    hiddenQuantities: ["tissueTransmission"],
    requiredGivens: [
      { name: "muTissuePerM", value: 25, unit: "m⁻¹", source: "stem" },
      { name: "thicknessM", value: 0.05, unit: "m", source: "stem" },
    ],
    targetQuantityKey: "tissueTransmission",
    stem: "A narrow monochromatic CT X-ray beam passes through $0.0500\\text{ m}$ of homogeneous soft tissue with linear attenuation coefficient $\\mu = 25.0\\text{ m}^{-1}$. Calculate the transmitted intensity fraction $I / I_0$ reaching the opposing detector array.",
    distractors: () => [
      { value: 1 - Math.exp(-25 * 0.05), rationale: "Calculates the absorbed fraction $1 - e^{-\\mu x}$ instead of the transmitted fraction." },
      { value: Math.exp(-25 / 0.05), rationale: "Divides $\\mu$ by $x$ in the exponent instead of multiplying." },
      { value: 1 / (25 * 0.05), rationale: "Computes $1/(\\mu x)$ rather than an exponential decay." },
    ],
    workedSolution: (_q, ans) =>
      `$\\frac{I}{I_0} = e^{-\\mu x} = e^{-25.0 \\times 0.0500} = e^{-1.25} = ${ans}$.`,
    planSummary: "Calculate monochromatic CT beam transmission fraction through soft tissue",
  });

  // 5-8: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "xrftp-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 80,
      pixelPitchUm: 150,
      detectorSideCm: 30,
      muTissuePerM: 22,
      muContrastPerM: 180,
      thicknessM: 0.03,
    },
    targetQuantityKey: "ftpOperation",
    stem: "How does an indirect flat-panel (FTP) X-ray detector form a digital radiograph?",
    correctOption: (a) =>
      `A ${a} via a thin-film transistor (TFT) array to build the image.`,
    distractors: [
      { text: "X-ray photons directly darken silver-halide chemical film which must be developed in a darkroom.", rationale: "That describes conventional photographic film rather than an electronic FTP detector." },
      { text: "Piezoelectric crystals convert incoming X-rays into standing acoustic waves timed by a computer.", rationale: "Piezoelectric transducers detect ultrasound echoes, not X-rays." },
      { text: "A rotating lead disc reflects X-rays into an eyepiece viewed directly by the radiologist.", rationale: "X-rays are absorbed by lead and cannot be focused with optical eyepieces." },
    ],
    workedSolution: (a) =>
      `In an FTP detector, a ${a}, delivering instant digital images at lower patient radiation dose.`,
    planSummary: "Describe operating stages of an X-ray flat-panel TFT detector",
  });

  pushQualMcq(ctx, {
    slug: "xrftp-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 70,
      pixelPitchUm: 150,
      detectorSideCm: 30,
      muTissuePerM: 22,
      muContrastPerM: 180,
      thicknessM: 0.03,
    },
    targetQuantityKey: "sharpnessContrastControls",
    stem: "A radiographer needs to increase both the edge sharpness and soft-tissue contrast of a diagnostic X-ray radiograph. Which pair of adjustments achieves this?",
    correctOption: (a) =>
      `A ${a} because lower-energy photons are attenuated more differentially across tissues.`,
    distractors: [
      { text: "Increasing focal spot size improves sharpness while raising tube kV increases soft-tissue contrast.", rationale: "A larger focal spot worsens geometric penumbra blur, and higher kV penetrates tissues more uniformly, lowering contrast." },
      { text: "Removing the anti-scatter lead grid sharpens edges while increasing filament current hardens photon energy.", rationale: "Removing the lead grid allows scattered X-rays to fog the image, and filament current changes intensity, not photon energy." },
      { text: "Moving the detector far from the patient sharpens edges while removing the aluminium filter improves contrast.", rationale: "Increasing object–detector distance enlarges penumbra blur, and removing the aluminium filter increases unnecessary skin dose." },
    ],
    workedSolution: (a) =>
      `In diagnostic radiography, a ${a}.`,
    planSummary: "Identify physical controls governing X-ray image sharpness and soft-tissue contrast",
  });

  pushQualMcq(ctx, {
    slug: "xrftp-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 85,
      pixelPitchUm: 150,
      detectorSideCm: 30,
      muTissuePerM: 22,
      muContrastPerM: 180,
      thicknessM: 0.03,
    },
    targetQuantityKey: "contrastFluoroscopyRole",
    stem: "Why are barium meals used to image the digestive tract, and why is an image intensifier essential during fluoroscopic real-time X-ray viewing?",
    correctOption: (a) =>
      `High atomic number ${a} without giving a dangerously high continuous X-ray dose.`,
    distractors: [
      { text: "Barium emits beta particles that light up the stomach while fluoroscopy converts X-rays into MRI radio signals.", rationale: "Barium sulfate is non-radioactive and attenuates external X-rays strongly via its high Z." },
      { text: "Barium lowers soft-tissue density so more X-rays pass through, while image intensifiers increase tube kV.", rationale: "Barium increases attenuation strongly; image intensifiers amplify faint X-ray signals electronically." },
      { text: "Barium is used strictly for bone fractures while fluoroscopy records only static photographic stills.", rationale: "Bone already has high natural contrast; fluoroscopy provides continuous moving X-ray images." },
    ],
    workedSolution: (a) =>
      `Soft organs have similar $\\mu$, so ${a}.`,
    planSummary: "Explain role of barium contrast media and fluoroscopic image intensification",
  });

  pushQualMcq(ctx, {
    slug: "xrftp-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ct-scanner",
      tubeVoltageKv: 120,
      pixelPitchUm: 125,
      detectorSideCm: 36,
      muTissuePerM: 20,
      muContrastPerM: 140,
      thicknessM: 0.04,
    },
    targetQuantityKey: "ctScannerPrinciple",
    stem: "Which description accurately states the basic physical principles of a hospital Computed Tomography (CT) scanner?",
    correctOption: (a) =>
      `A ${a} of attenuation values across the patient's body.`,
    distractors: [
      { text: "A stationary broad polychromatic X-ray beam exposes a single sheet of film behind the patient.", rationale: "That describes a plain 2D radiograph rather than a CT scanner." },
      { text: "A superconducting magnet aligns hydrogen protons excited by short radio frequency pulses.", rationale: "That describes an MR scanner rather than a CT scanner." },
      { text: "An injected positron emitter produces back-to-back 511 keV gamma photons detected in coincidence.", rationale: "That describes a PET scanner rather than an X-ray CT scanner." },
    ],
    workedSolution: (a) =>
      `Per AQA principles of CT scanning, a ${a}, which can be stacked into a 3D view as the patient couch advances.`,
    planSummary: "Identify core physical operating components of an axial CT scanner",
  });

  // 9-11: Structured multi-part items (including dedicated 3.10.5.4 CT structured!)
  pushStructured(ctx, {
    slug: "xrftp-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 80,
      pixelPitchUm: 120,
      detectorSideCm: 24,
      muTissuePerM: 20,
      muContrastPerM: 170,
      thicknessM: 0.02,
    },
    hiddenQuantities: ["contrastTransmissionRatio", "ftpAdvantages"],
    requiredGivens: [
      { name: "muTissuePerM", value: 20, unit: "m⁻¹", source: "stem" },
      { name: "muContrastPerM", value: 170, unit: "m⁻¹", source: "stem" },
      { name: "thicknessM", value: 0.02, unit: "m", source: "stem" },
    ],
    stem: "A patient drinks a barium sulfate suspension prior to a stomach radiograph captured on a flat-panel (FTP) detector. Over a $0.0200\\text{ m}$ path, soft tissue has $\\mu_{\\text{t}} = 20.0\\text{ m}^{-1}$ and the barium-lined region has $\\mu_{\\text{b}} = 170\\text{ m}^{-1}$.",
    planSummary: "Calculate barium contrast ratio and explain advantages of FTP detectors and intensifying screens",
    subpartPlan: [
      "calculate ratio of transmitted intensity through soft tissue to barium region",
      "state why intensifying screens were used with photographic film",
      "explain three advantages of an FTP detector over photographic film",
    ],
    build: (q) => {
      const ratio = fmt3(numQ(q, "contrastTransmissionRatio"));
      const adv = strQ(q, "ftpAdvantages");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the ratio of transmitted X-ray intensity through soft tissue to that through the barium-filled region.",
            marks: 2,
            targetQuantityKey: "contrastTransmissionRatio",
            expectedAnswer: ratio,
            workingSteps: [
              "Apply $I_{\\text{t}} / I_{\\text{b}} = e^{(\\mu_{\\text{b}} - \\mu_{\\text{t}})x}$.",
              `Evaluate $e^{(170 - 20.0) \\times 0.0200} = e^{3.00} = ${ratio}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Explain why photographic X-ray film is sandwiched between fluorescent intensifying screens.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Photographic emulsion absorbs very few X-rays directly; intensifying screens convert each absorbed X-ray photon into thousands of visible light photons that expose the film efficiently, greatly reducing exposure time and patient radiation dose.",
            workingSteps: [
              "State film alone is insensitive to X-rays.",
              "Explain scintillating screen converts X-rays to many visible photons, lowering required X-ray dose.",
            ],
          },
          {
            partId: "c",
            prompt: "State advantages of replacing photographic film with a flat-panel (FTP) TFT detector.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "ftpAdvantages",
            expectedAnswer: `Electronic ${adv}, and images can be digitally enhanced, stored, and shared immediately.`,
            workingSteps: [
              `State ${adv}.`,
              "Add digital contrast post-processing and rapid electronic storage/transmission.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $I_{\\text{t}}/I_{\\text{b}} = e^{(170 - 20.0)\\times 0.0200}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct contrast ratio ${ratio}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes X-ray film absorbs only a tiny fraction of X-rays directly.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Explains fluorescent screen converts each X-ray into many visible photons, cutting patient dose.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${adv}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes digital image enhancement/archiving without chemical development.", marks: 1 },
        ],
        workedSolution: `(a) $I_{\\text{t}}/I_{\\text{b}} = e^{150 \\times 0.0200} = ${ratio}$. (b) Fluorescent screens convert X-rays into many visible photons, dramatically reducing the radiation dose needed to expose film. (c) ${adv}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "xrftp-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "ct-scanner",
      tubeVoltageKv: 120,
      pixelPitchUm: 125,
      detectorSideCm: 36,
      muTissuePerM: 22,
      muContrastPerM: 142,
      thicknessM: 0.05,
    },
    hiddenQuantities: ["tissueTransmission", "ctScannerPrinciple", "ctTradeOffs"],
    requiredGivens: [
      { name: "muTissuePerM", value: 22, unit: "m⁻¹", source: "stem" },
      { name: "thicknessM", value: 0.05, unit: "m", source: "stem" },
    ],
    stem: "A hospital uses an axial CT scanner to obtain cross-sectional slices of a patient's abdomen. Along one beam direction, a narrow monochromatic X-ray beam passes through $0.0500\\text{ m}$ of tissue with $\\mu = 22.0\\text{ m}^{-1}$.",
    planSummary: "Explain CT scanner operation, compute beam transmission and evaluate resolution cost and dose",
    subpartPlan: [
      "describe how a CT scanner acquires and constructs a cross-sectional slice",
      "calculate the transmitted intensity fraction for the tissue path",
      "compare CT against plain X-ray and MRI on resolution cost and safety",
    ],
    build: (q) => {
      const frac = fmt3(numQ(q, "tissueTransmission"));
      const ctP = strQ(q, "ctScannerPrinciple");
      const ctT = strQ(q, "ctTradeOffs");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Outline the main stages by which the CT scanner produces a cross-sectional visual image.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "ctScannerPrinciple",
            expectedAnswer: `A ${ctP} from measurements taken at many angles around the patient.`,
            workingSteps: [
              "State the X-ray tube rotates around the patient emitting a narrow monochromatic beam.",
              "State an opposing array of detectors measures transmitted intensities at each angle.",
              "State a computer processes attenuation data from all projections to reconstruct the cross-sectional slice.",
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the fraction $I / I_0$ transmitted through $0.0500\\text{ m}$ of tissue with $\\mu = 22.0\\text{ m}^{-1}$.",
            marks: 2,
            targetQuantityKey: "tissueTransmission",
            expectedAnswer: frac,
            workingSteps: [
              "Apply $I / I_0 = e^{-\\mu x}$.",
              `Evaluate $e^{-22.0 \\times 0.0500} = e^{-1.10} = ${frac}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Evaluate the advantages and disadvantages of CT compared with a plain X-ray radiograph in terms of image resolution, safety, and cost.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "ctTradeOffs",
            expectedAnswer: `${ctT} compared with a single plain X-ray, while eliminating overlapping shadows and resolving small soft-tissue attenuation differences.`,
            workingSteps: [
              "Advantage: eliminates superimposed structures and distinguishes subtle soft-tissue density differences in 3D slices.",
              "Disadvantage: much higher ionising radiation dose and greater equipment/operating cost than plain X-rays.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "Mentions rotating X-ray tube moving around the patient.", marks: 1 },
          { partId: "a", code: "B1", criterion: "Mentions narrow monochromatic X-ray beam hitting an array of detectors.", marks: 1 },
          { partId: "a", code: "B1", criterion: `Explains ${ctP}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Substitutes into $e^{-22.0 \\times 0.0500}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct transmitted fraction ${frac}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${ctT}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes elimination of overlapping tissue shadows compared with 2D radiographs.", marks: 1 },
        ],
        workedSolution: `(a) ${ctP}. (b) $I/I_0 = e^{-22.0 \\times 0.0500} = ${frac}$. (c) ${ctT}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "xrftp-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "ftp-detector",
      tubeVoltageKv: 90,
      pixelPitchUm: 100,
      detectorSideCm: 25,
      muTissuePerM: 20,
      muContrastPerM: 160,
      thicknessM: 0.03,
    },
    hiddenQuantities: ["minWavelengthPm", "totalPixelsMillions", "sharpnessContrastControls"],
    requiredGivens: [
      { name: "tubeVoltageKv", value: 90, unit: "kV", source: "either" },
      { name: "detectorSideCm", value: 25, unit: "cm", source: "stem" },
      { name: "pixelPitchUm", value: 100, unit: "µm", source: "either" },
    ],
    stem: "An orthopaedic clinic operates a $90.0\\text{ kV}$ X-ray unit with a $25.0\\text{ cm} \\times 25.0\\text{ cm}$ flat-panel detector having pixel pitch $100\\text{ }\\mu\\text{m}$.",
    planSummary: "Compute minimum tube wavelength, FTP array size and image sharpness controls",
    subpartPlan: [
      "calculate minimum X-ray wavelength produced at the tube anode",
      "calculate total pixel count in millions",
      "explain how focal spot size, lead grid, and tube kV control sharpness and contrast",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "minWavelengthPm"), "pm");
      const mpix = fmt3(numQ(q, "totalPixelsMillions"), "million pixels");
      const sc = strQ(q, "sharpnessContrastControls");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the minimum wavelength of X-rays emitted at an anode voltage of $90.0\\text{ kV}$.",
            marks: 2,
            targetQuantityKey: "minWavelengthPm",
            expectedAnswer: lam,
            workingSteps: [
              "Apply $\\lambda_{\\min} = hc / (eV)$.",
              `Evaluate $\\frac{6.63 \\times 10^{-34} \\times 3.00 \\times 10^8}{1.60 \\times 10^{-19} \\times 9.00 \\times 10^4} = ${lam}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the total number of photodiode pixels across the $25.0\\text{ cm} \\times 25.0\\text{ cm}$ detector.",
            marks: 2,
            targetQuantityKey: "totalPixelsMillions",
            expectedAnswer: mpix,
            workingSteps: [
              "Pixels per side $= 0.250 / (100 \\times 10^{-6}) = 2500$.",
              `Total $= 2500^2 = ${mpix}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain how the focal spot size, anti-scatter lead grid, and tube kV each affect image sharpness or contrast.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "sharpnessContrastControls",
            expectedAnswer: `A ${sc}, while collimating the beam further reduces scatter fogging.`,
            workingSteps: [
              "Small focal spot reduces geometric penumbra blurring.",
              "Anti-scatter lead grid absorbs obliquely scattered photons so only primary straight rays reach the detector.",
              "Lower tube kV produces softer X-rays with stronger differential attenuation across tissues, boosting contrast.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes into $\\lambda_{\\min} = hc / (eV)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct minimum wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Calculates $2500$ pixels per side and squares.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct pixel count ${mpix}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links small focal spot to reduced penumbra blur (better sharpness).", marks: 1 },
          { partId: "c", code: "B1", criterion: "Links lead grid to absorbing scattered X-rays.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Links lower tube kV to greater tissue contrast (${sc}).`, marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\min} = hc/(eV) = ${lam}$. (b) $2500^2 = ${mpix}$. (c) ${sc}.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR comparing Plain X-ray (FTP) vs CT Scanner (3.10.5.2 & 3.10.5.4)
  pushSixMarkLor(ctx, {
    slug: "xrftp-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "ct-scanner",
      tubeVoltageKv: 120,
      pixelPitchUm: 125,
      detectorSideCm: 36,
      muTissuePerM: 20,
      muContrastPerM: 140,
      thicknessM: 0.04,
    },
    targetQuantityKey: "xrayCtLorSummary",
    stem: "Hospitals choose between a plain digital X-ray radiograph using a flat-panel (FTP) detector and a Computed Tomography (CT) scan depending on the diagnostic need.",
    prompt: "Compare the physical principles of image formation in an FTP plain X-ray system and a CT scanner, and evaluate their relative advantages and disadvantages in terms of image resolution, safety, and cost.",
    expectedAnswer: (anchor) =>
      `Plain digital radiography uses a stationary X-ray beam onto a ${anchor} in a CT scanner. CT achieves superior three-dimensional cross-sectional resolution separating overlapping tissues and subtle density differences, but delivers a significantly higher ionising radiation dose and costs far more than a quick, low-dose FTP plain X-ray.`,
    workingSteps: [
      "Describe FTP detector stages: scintillator converts X-rays to visible light, amorphous-silicon photodiode pixels generate proportional charge, TFT matrix scans readout electronically.",
      "Mention contrast enhancement (barium/iodine) and lead grid/small focal spot for plain X-ray quality.",
      "Describe CT scanner stages: rotating X-ray tube, narrow monochromatic fan beam, opposing detector array, computer processing projections into a cross-sectional slice.",
      "Compare image resolution/depth (2D superimposed shadow vs 3D slices distinguishing subtle soft-tissue attenuation).",
      "Compare safety and cost (higher cumulative ionising dose and expensive gantry/running cost for CT vs fast, cheap, low-dose plain X-ray).",
    ],
    criteriaSix: [
      "L1: Describes FTP detector operation: scintillator converts X-rays to light detected by photodiode pixels and read out electronically.",
      "L1: States plain X-ray captures a single 2D projection where overlapping structures are superimposed (contrast aided by barium/iodine or kV choice).",
      "L2: Explains CT scanner geometry: rotating X-ray tube directing a narrow monochromatic X-ray beam onto an array of detectors.",
      "L2: Explains that a CT computer processes attenuation measurements from many angles to reconstruct cross-sectional 2D/3D slices.",
      "L3: Evaluates image resolution: CT resolves small attenuation differences in soft tissue and removes overlapping shadows, giving far better spatial depth detail than plain X-rays.",
      "L3: Evaluates safety and cost: CT delivers a much larger ionising radiation dose (greater cancer risk) and has significantly higher equipment/running cost and scan time than plain FTP radiography.",
    ],
    workedSolution: (anchor) =>
      `Both modalities use differential X-ray attenuation ($I = I_0 e^{-\\mu x}$), combining ${anchor}: plain radiography projects through the patient onto an FTP scintillator–photodiode–TFT array, whereas CT rotates a narrow monochromatic beam around the body onto a detector array so a computer reconstructs thin slices. CT offers superior 3D soft-tissue resolution without shadow overlap, at the cost of substantially higher ionising radiation dose and expense.`,
    planSummary: "Extended level-of-response comparison of FTP X-ray radiography and CT scanner principles and trade-offs",
  });
}

/* ========================================================================== */
/*  6. al-og-med-tracers-pmt-radiotherapy (12 items — Option 3.10.6.1–.5)     */
/* ========================================================================== */

function addMedTracersPmtRadioItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-med-tracers-pmt-radiotherapy";
  const sub: OptionSubtopicId = "alevel-3-10-medical-physics";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const conceptId = "medical-tracers-pmt-radiotherapy";

  // 1-4: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "rad-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "pmt-dynodes",
      dynodeStages: 10,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 6.0,
      biologicalHalfLifeHours: 12.0,
    },
    hiddenQuantities: ["pmtGain"],
    requiredGivens: [
      { name: "dynodeStages", value: 10, source: "either" },
      { name: "secondaryYieldPerStage", value: 4.0, source: "stem" },
    ],
    targetQuantityKey: "pmtGain",
    stem: "A photomultiplier tube (PMT) inside a gamma camera contains $10$ dynode stages. If each incident electron liberates an average of $4.00$ secondary electrons at every dynode, how many electrons reach the anode for each single photoelectron released at the photocathode?",
    distractors: () => [
      { value: 10 * 4.0, rationale: "Multiplies $10 \\times 4$ instead of raising $4$ to the power $10$." },
      { value: 10 ** 4, rationale: "Swaps base and exponent, computing $10^4$ instead of $4^{10}$." },
      { value: 4 ** 9, rationale: "Uses $N - 1$ stages instead of $N = 10$ dynode stages." },
    ],
    workedSolution: (_q, ans) =>
      `Each dynode multiplies the electron pulse by $\\delta = 4.00$, giving total gain $G = \\delta^N = 4.00^{10} = ${ans}$.`,
    planSummary: "Calculate photomultiplier tube electron multiplication gain across dynode stages",
  });

  pushCalcMcq(ctx, {
    slug: "rad-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "mo-tc-generator",
      dynodeStages: 9,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 192,
      biologicalHalfLifeHours: 96,
    },
    hiddenQuantities: ["effectiveHalfLifeHours"],
    requiredGivens: [
      { name: "physicalHalfLifeHours", value: 192, unit: "h", source: "stem" },
      { name: "biologicalHalfLifeHours", value: 96, unit: "h", source: "stem" },
    ],
    targetQuantityKey: "effectiveHalfLifeHours",
    unit: "h",
    stem: "Iodine-131 ($^{131}\\text{I}$) administered to evaluate thyroid function has a physical half-life $T_{\\text{P}} = 192\\text{ h}$ and a biological half-life $T_{\\text{B}} = 96.0\\text{ h}$. Calculate the effective half-life $T_{\\text{E}}$ inside the patient.",
    distractors: () => [
      { value: 192 + 96, rationale: "Adds $T_{\\text{P}} + T_{\\text{B}}$ instead of adding reciprocals." },
      { value: (192 + 96) / 2, rationale: "Takes the arithmetic mean of the two half-lives." },
      { value: 1 / (1 / 192 + 1 / 96) / 2, rationale: "Applies an erroneous factor of one half." },
    ],
    workedSolution: (_q, ans) =>
      `Using $\\frac{1}{T_{\\text{E}}} = \\frac{1}{T_{\\text{B}}} + \\frac{1}{T_{\\text{P}}} = \\frac{1}{96.0} + \\frac{1}{192} = \\frac{3}{192}$, we get $T_{\\text{E}} = ${ans}$.`,
    planSummary: "Compute effective half-life of iodine tracer from physical and biological half-lives",
  });

  pushCalcMcq(ctx, {
    slug: "rad-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "radiotherapy-beams",
      dynodeStages: 8,
      secondaryYieldPerStage: 3.5,
      beamCount: 8,
      tumourDoseGy: 56,
      fractionCount: 28,
      physicalHalfLifeHours: 67.2,
      biologicalHalfLifeHours: 48,
    },
    hiddenQuantities: ["entryDosePerBeamGy"],
    requiredGivens: [
      { name: "tumourDoseGy", value: 56, unit: "Gy", source: "stem" },
      { name: "beamCount", value: 8, source: "either" },
    ],
    targetQuantityKey: "entryDosePerBeamGy",
    unit: "Gy",
    stem: "In an external-beam radiotherapy plan, $8$ equally weighted collimated high-energy X-ray beams converge from different angles on a deep tumour to deliver a cumulative target dose of $56.0\\text{ Gy}$. Assuming uniform non-overlapping entry paths, what total dose does healthy tissue along any single beam path receive?",
    distractors: () => [
      { value: 56 * 8, rationale: "Multiplies total dose by the number of beams instead of dividing." },
      { value: 56 / 28, rationale: "Computes dose per daily fraction instead of dose per spatial beam path." },
      { value: 56 / 4, rationale: "Divides by half the number of beams." },
    ],
    workedSolution: (_q, ans) =>
      `Splitting $56.0\\text{ Gy}$ across $8$ non-overlapping entry paths gives $\\frac{56.0}{8} = ${ans}$ per healthy-tissue path.`,
    planSummary: "Calculate healthy-tissue dose reduction via multiple intersecting radiotherapy beams",
  });

  pushCalcMcq(ctx, {
    slug: "rad-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "mo-tc-generator",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 67.2,
      biologicalHalfLifeHours: 100.8,
    },
    hiddenQuantities: ["effectiveHalfLifeHours"],
    requiredGivens: [
      { name: "physicalHalfLifeHours", value: 67.2, unit: "h", source: "stem" },
      { name: "biologicalHalfLifeHours", value: 100.8, unit: "h", source: "stem" },
    ],
    targetQuantityKey: "effectiveHalfLifeHours",
    unit: "h",
    stem: "Indium-111 ($^{111}\\text{In}$) labelled onto white blood cells to locate deep infections has physical half-life $T_{\\text{P}} = 67.2\\text{ h}$ and biological half-life $T_{\\text{B}} = 100.8\\text{ h}$. Calculate its effective half-life $T_{\\text{E}}$.",
    distractors: () => [
      { value: 67.2 + 100.8, rationale: "Adds the two half-lives instead of combining reciprocals." },
      { value: 100.8 - 67.2, rationale: "Subtracts the physical half-life from the biological half-life." },
      { value: (67.2 + 100.8) / 2, rationale: "Computes the arithmetic average of $T_{\\text{P}}$ and $T_{\\text{B}}$." },
    ],
    workedSolution: (_q, ans) =>
      `$\\frac{1}{T_{\\text{E}}} = \\frac{1}{67.2} + \\frac{1}{100.8} \\Rightarrow T_{\\text{E}} = \\frac{67.2 \\times 100.8}{67.2 + 100.8} = ${ans}$.`,
    planSummary: "Determine effective half-life of indium-labelled tracer inside the body",
  });

  // 5-8: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "rad-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "mo-tc-generator",
      dynodeStages: 10,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 6.0,
      biologicalHalfLifeHours: 12.0,
    },
    targetQuantityKey: "moTcGeneratorRole",
    stem: "Technetium-99m has a short $6\\text{ h}$ half-life ideal for diagnostic imaging, which makes long-distance delivery impractical. How does a hospital maintain a continuous daily supply?",
    correctOption: (a) =>
      `Parent ${a} by flushing sterile saline through the alumina column whenever scans are scheduled.`,
    distractors: [
      { text: "Hospitals run a nuclear fission reactor beneath the ward to fuse technetium directly from lead.", rationale: "Hospitals do not operate on-site fission reactors; they receive shielded $^{99}\\text{Mo}$ elution generators." },
      { text: "Technetium-99m is frozen in liquid nitrogen to halt radioactive decay until needed.", rationale: "Radioactive decay is spontaneous and unaffected by temperature." },
      { text: "A hospital linear accelerator bombards patient tissue to create technetium inside the bloodstream.", rationale: "Linear accelerators deliver radiotherapy X-rays/electrons rather than producing $^{99\\text{m}}\\text{Tc}$ in vivo." },
    ],
    workedSolution: (a) =>
      `Because $^{99}\\text{Mo}$ has a convenient $66\\text{ h}$ half-life, ${a}.`,
    planSummary: "Explain hospital use and importance of the molybdenum-technetium elution generator",
  });

  pushQualMcq(ctx, {
    slug: "rad-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "mo-tc-generator",
      dynodeStages: 10,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 6.0,
      biologicalHalfLifeHours: 12.0,
    },
    targetQuantityKey: "tracerSelectionPrinciple",
    stem: "Which combination of properties makes radionuclides such as $^{99\\text{m}}\\text{Tc}$, $^{131}\\text{I}$, and $^{111}\\text{In}$ effective for diagnostic nuclear imaging?",
    correctOption: (a) =>
      `Suitable ${a} with an appropriate half-life and penetrating gamma energy detectable outside the body.`,
    distractors: [
      { text: "Alpha-emitting isotopes with century-long half-lives are preferred because alpha particles exit the body easily.", rationale: "Alpha particles are absorbed within millimetres of tissue, causing severe damage without reaching the gamma camera." },
      { text: "Tracers must remain chemically inert so they distribute uniformly everywhere rather than binding to any organ.", rationale: "Chemically labelling a compound with organ affinity concentrates the tracer in the target organ." },
      { text: "Tracers are chosen solely for emitting low-frequency radio waves that cannot ionise tissue.", rationale: "Radionuclide tracers emit penetrating gamma photons (typically $100\\text{–}400\\text{ keV}$)." },
    ],
    workedSolution: (a) =>
      `Diagnostic tracers are selected so that ${a}, balancing image count rate against minimal patient dose.`,
    planSummary: "Identify required properties of diagnostic gamma tracers and organ-affinity labelling",
  });

  pushQualMcq(ctx, {
    slug: "rad-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "pmt-dynodes",
      dynodeStages: 10,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 6.0,
      biologicalHalfLifeHours: 12.0,
    },
    targetQuantityKey: "pmtMechanism",
    stem: "Inside a gamma camera's photomultiplier tube (PMT), how does a faint flash of scintillation light become a measurable electrical voltage pulse?",
    correctOption: (a) =>
      `Light strikes the photocathode and each ${a}, producing a detectable voltage pulse.`,
    distractors: [
      { text: "Gamma photons directly heat a tungsten filament until thermionic electrons boil across to the collimator.", rationale: "PMTs rely on the photoelectric effect at a cold photocathode followed by secondary emission at positive dynodes." },
      { text: "Scintillation light undergoes nuclear fission inside each dynode to double the photon frequency.", rationale: "No nuclear reactions occur inside a PMT; electrons multiply via kinetic impact on dynodes." },
      { text: "Dynodes are kept at progressively more negative potentials to repel electrons back to the crystal.", rationale: "Each successive dynode must be MORE positive to accelerate negatively charged electrons onward." },
    ],
    workedSolution: (a) =>
      `Inside the evacuated PMT, a scintillation photon releases a photoelectron via the photoelectric effect; then the ${a}.`,
    planSummary: "Explain internal electron multiplication mechanism of a photomultiplier tube",
  });

  pushQualMcq(ctx, {
    slug: "rad-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "radiotherapy-beams",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.0,
      beamCount: 8,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 67.2,
      biologicalHalfLifeHours: 48,
    },
    targetQuantityKey: "betaImplantPrinciple",
    stem: "In internal radiotherapy (brachytherapy) for localised tumours such as prostate or eye cancers, why are sealed beta-emitting implants often chosen rather than gamma-emitting sources?",
    correctOption: (a) =>
      `Because ${a} outside the immediate tumour volume.`,
    distractors: [
      { text: "Beta particles pass cleanly through the entire torso so external detectors can focus them onto the tumour.", rationale: "Beta particles have a short range of only a few millimetres in tissue—that is precisely why they spare distant organs." },
      { text: "Beta particles are non-ionising and destroy cancer cells purely by heating the implant capsule.", rationale: "Beta radiation kills tumour DNA via intense ionisation within its short tissue range." },
      { text: "Beta emitters cannot be sealed inside capsules and must circulate freely through the bloodstream.", rationale: "Brachytherapy implants are sealed seeds or wires placed directly in or adjacent to the tumour." },
    ],
    workedSolution: (a) =>
      `Unlike penetrating gamma rays that irradiate healthy organs far from the site, ${a}.`,
    planSummary: "Explain clinical physics rationale for internal beta-emitting radioactive implants",
  });

  // 9-11: Structured multi-part items (covering PMT/tracers, 3.10.6.4 external X-ray radiotherapy, AND 3.10.6.5 beta implants!)
  pushStructured(ctx, {
    slug: "rad-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "pmt-dynodes",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.5,
      beamCount: 6,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 6.0,
      biologicalHalfLifeHours: 18.0,
    },
    hiddenQuantities: ["pmtGain", "effectiveHalfLifeHours", "pmtMechanism"],
    requiredGivens: [
      { name: "dynodeStages", value: 8, source: "either" },
      { name: "secondaryYieldPerStage", value: 4.5, source: "stem" },
      { name: "physicalHalfLifeHours", value: 6.0, unit: "h", source: "stem" },
      { name: "biologicalHalfLifeHours", value: 18.0, unit: "h", source: "stem" },
    ],
    stem: "A gamma camera images a patient injected with technetium-99m ($T_{\\text{P}} = 6.00\\text{ h}$, biological half-life $T_{\\text{B}} = 18.0\\text{ h}$). Each photomultiplier tube behind its NaI scintillator has $8$ dynode stages with an average secondary emission yield of $4.50$ electrons per stage.",
    planSummary: "Calculate PMT gain and effective half-life and describe dynode cascade workings",
    subpartPlan: [
      "describe internal structure and action of the photomultiplier tube",
      "calculate total electron multiplication gain of the PMT",
      "calculate effective half-life of the technetium tracer",
    ],
    build: (q) => {
      const gain = fmt3(numQ(q, "pmtGain"));
      const te = fmt3(numQ(q, "effectiveHalfLifeHours"), "h");
      const mech = strQ(q, "pmtMechanism");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain how the photomultiplier tube converts a single visible photon from the NaI crystal into a measurable anode current pulse.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "pmtMechanism",
            expectedAnswer: `The photon frees a photoelectron from the photocathode via the photoelectric effect; this ${mech}, producing an electrical pulse whose size helps locate the gamma impact.`,
            workingSteps: [
              "Visible photon ejects a photoelectron from the photocathode.",
              `Electron accelerates through successive increasingly positive dynodes (${mech}).`,
              "Final electron avalanche arrives at the anode as a measurable pulse.",
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the total number of electrons reaching the anode per initial photoelectron.",
            marks: 1,
            targetQuantityKey: "pmtGain",
            expectedAnswer: gain,
            workingSteps: [`Evaluate $4.50^8 = ${gain}$.`],
          },
          {
            partId: "c",
            prompt: "Calculate the effective half-life $T_{\\text{E}}$ of the $^{99\\text{m}}\\text{Tc}$ compound inside the patient.",
            marks: 2,
            targetQuantityKey: "effectiveHalfLifeHours",
            expectedAnswer: te,
            workingSteps: [
              "Use $1/T_{\\text{E}} = 1/6.00 + 1/18.0 = 4/18.0$.",
              `Invert to obtain $T_{\\text{E}} = ${te}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "Photoelectric emission of electron from photocathode.", marks: 1 },
          { partId: "a", code: "B1", criterion: `Describes ${mech}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: "Anode collects amplified pulse for position/energy processing.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct gain ${gain}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes into $1/T_{\\text{E}} = 1/T_{\\text{B}} + 1/T_{\\text{P}}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct effective half-life ${te}.`, marks: 1 },
        ],
        workedSolution: `(a) Light liberates a photoelectron at the photocathode; the ${mech}. (b) Gain $= 4.50^8 = ${gain}$. (c) $T_{\\text{E}} = (6.00 \\times 18.0)/(6.00 + 18.0) = ${te}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "rad-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "radiotherapy-beams",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.0,
      beamCount: 10,
      tumourDoseGy: 66,
      fractionCount: 33,
      physicalHalfLifeHours: 67.2,
      biologicalHalfLifeHours: 48,
    },
    hiddenQuantities: ["dosePerFractionGy", "entryDosePerBeamGy", "xrayRadiotherapyPrinciple"],
    requiredGivens: [
      { name: "tumourDoseGy", value: 66, unit: "Gy", source: "stem" },
      { name: "fractionCount", value: 33, source: "stem" },
      { name: "beamCount", value: 10, source: "either" },
    ],
    stem: "A patient receives external-beam radiotherapy using high-energy X-rays from a rotating linear accelerator. A total tumour dose of $66.0\\text{ Gy}$ is delivered across $33$ equal daily sessions (fractions), using $10$ intersecting collimated beam directions around the patient.",
    planSummary: "Analyse external-beam high-energy X-ray radiotherapy dose fractionation and healthy-cell protection",
    subpartPlan: [
      "calculate radiation dose delivered to the tumour in each daily fraction",
      "calculate cumulative dose along any single healthy-tissue entry path",
      "explain three physical methods used to limit damage to healthy cells",
    ],
    build: (q) => {
      const fracGy = fmt3(numQ(q, "dosePerFractionGy"), "Gy");
      const entryGy = fmt3(numQ(q, "entryDosePerBeamGy"), "Gy");
      const xrt = strQ(q, "xrayRadiotherapyPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the tumour radiation dose delivered during each daily fraction.",
            marks: 1,
            targetQuantityKey: "dosePerFractionGy",
            expectedAnswer: fracGy,
            workingSteps: [`Divide $66.0\\text{ Gy}$ by $33$ fractions to obtain ${fracGy}.`],
          },
          {
            partId: "b",
            prompt: "Assuming the $10$ beam paths overlap only at the tumour, calculate the total dose received by healthy tissue along a single beam entry path.",
            marks: 1,
            targetQuantityKey: "entryDosePerBeamGy",
            expectedAnswer: entryGy,
            workingSteps: [`Divide $66.0\\text{ Gy}$ by $10$ beams to obtain ${entryGy}.`],
          },
          {
            partId: "c",
            prompt: "Explain three methods used during high-energy X-ray radiotherapy to limit exposure and damage to surrounding healthy cells.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "xrayRadiotherapyPrinciple",
            expectedAnswer: `Using ${xrt}; shaping the beam tightly with lead collimators to match the tumour profile; and splitting total dose into daily fractions so healthy cells repair DNA between treatments faster than tumour cells.`,
            workingSteps: [
              `Rotating / multiple intersecting beams (${xrt}).`,
              "Precision collimation & patient immobilisation to conform beam to tumour silhouette.",
              "Fractionation over weeks allowing healthy tissue recovery between sessions.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct dose per fraction ${fracGy}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct single-path healthy dose ${entryGy}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${xrt}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Mentions tight collimation / beam shaping and accurate patient alignment.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Mentions fractionation so healthy cells repair damage between sessions.", marks: 1 },
        ],
        workedSolution: `(a) $66.0 / 33 = ${fracGy}$. (b) $66.0 / 10 = ${entryGy}$. (c) Healthy tissue is protected via ${xrt}, tight beam collimation, and daily fractionation allowing normal cells to recover.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "rad-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "radiotherapy-beams",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.0,
      beamCount: 6,
      tumourDoseGy: 45,
      fractionCount: 15,
      physicalHalfLifeHours: 64.0,
      biologicalHalfLifeHours: 192.0,
    },
    hiddenQuantities: ["effectiveHalfLifeHours", "betaImplantPrinciple"],
    requiredGivens: [
      { name: "physicalHalfLifeHours", value: 64.0, unit: "h", source: "stem" },
      { name: "biologicalHalfLifeHours", value: 192.0, unit: "h", source: "stem" },
    ],
    stem: "An oncologist treats a small localised tumour using sealed beta-emitting radioactive implants placed directly inside the malignant mass. A separate diagnostic isotope has $T_{\\text{P}} = 64.0\\text{ h}$ and $T_{\\text{B}} = 192\\text{ h}$.",
    planSummary: "Explain internal beta-emitting implant therapy versus alpha and gamma and calculate effective half-life",
    subpartPlan: [
      "explain why beta emitters are chosen for internal tumour implants",
      "state why neither alpha nor high-energy gamma implants are generally preferred",
      "calculate effective half-life of the comparison radionuclide",
    ],
    build: (q) => {
      const te = fmt3(numQ(q, "effectiveHalfLifeHours"), "h");
      const betaP = strQ(q, "betaImplantPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain why sealed beta-emitting radioactive implants are effective for destroying localised tumours.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "betaImplantPrinciple",
            expectedAnswer: `Sealed ${betaP}, depositing high therapeutic energy over a few millimetres directly within the tumour.`,
            workingSteps: [
              `State ${betaP}.`,
              "Link millimetre tissue range to concentrated dose inside the tumour volume.",
            ],
          },
          {
            partId: "b",
            prompt: "Explain why pure alpha emitters and penetrating gamma emitters are each less suitable for a sealed implant capsule.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Alpha particles cannot even penetrate the metal capsule wall or travel beyond a few cell diameters, whereas penetrating gamma rays travel far beyond the tumour and irradiate surrounding healthy organs and nearby staff.",
            workingSteps: [
              "Alpha range is too short (absorbed by capsule itself).",
              "Gamma range is too long (exposes surrounding healthy tissue and staff).",
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the effective half-life of a radionuclide with $T_{\\text{P}} = 64.0\\text{ h}$ and $T_{\\text{B}} = 192\\text{ h}$.",
            marks: 2,
            targetQuantityKey: "effectiveHalfLifeHours",
            expectedAnswer: te,
            workingSteps: [
              "Use $1/T_{\\text{E}} = 1/64.0 + 1/192 = 4/192$.",
              `Invert to obtain $T_{\\text{E}} = ${te}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: `Explains ${betaP}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: "Notes millimetre range matches small tumour dimensions.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes alpha particles are stopped by capsule/very tiny range.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes gamma rays penetrate far beyond the tumour, increasing healthy-organ dose.", marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes into $1/T_{\\text{E}} = 1/T_{\\text{P}} + 1/T_{\\text{B}}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct effective half-life ${te}.`, marks: 1 },
        ],
        workedSolution: `(a) ${betaP}. (b) Alpha radiation cannot escape the sealed casing, whereas gamma radiation irradiates distant healthy tissues. (c) $T_{\\text{E}} = (64.0 \\times 192)/(64.0 + 192) = ${te}$.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR comparing External High-Energy X-ray Radiotherapy (3.10.6.4) & Internal Beta Implants (3.10.6.5)
  pushSixMarkLor(ctx, {
    slug: "rad-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "radiotherapy-beams",
      dynodeStages: 8,
      secondaryYieldPerStage: 4.0,
      beamCount: 8,
      tumourDoseGy: 60,
      fractionCount: 30,
      physicalHalfLifeHours: 67.2,
      biologicalHalfLifeHours: 48,
    },
    targetQuantityKey: "radiotherapyLorSummary",
    stem: "Ionising radiation is widely used in oncology to destroy malignant cells while minimising harm to surrounding healthy tissue, using either external high-energy X-ray beams or internal beta-emitting radioactive implants.",
    prompt: "Compare external-beam high-energy X-ray radiotherapy and internal beta-emitting radioactive implants, explaining the physical principles of each method and how healthy-cell exposure is minimised in both cases.",
    expectedAnswer: (anchor) =>
      `Radiotherapy achieves tumour control through ${anchor}. External linear accelerators direct penetrating MeV X-rays from rotating collimated angles over fractionated sessions so healthy entry paths receive small recoverable doses while the tumour receives the summed lethal dose; internal brachytherapy places sealed beta emitters inside or beside a localised tumour so millimetre-range beta particles ionise tumour DNA while sparing surrounding organs.`,
    workingSteps: [
      "Explain external-beam radiotherapy: high-energy X-rays (MeV) penetrate deeply to reach internal tumours.",
      "Detail healthy-tissue protection in external therapy: rotating gantry / multiple intersecting beams, tight lead collimation, patient immobilisation, and dose fractionation.",
      "Explain internal therapy (brachytherapy): sealed beta-emitting seeds/wires implanted directly inside or next to a localised tumour.",
      "Detail healthy-tissue protection in beta implants: short tissue range (~mm) confines intense ionisation to the tumour volume without irradiating distant organs.",
      "Contrast clinical suitability, surgical placement/radiation-handling precautions, and staff/patient safety.",
    ],
    criteriaSix: [
      "L1: States external radiotherapy directs penetrating high-energy X-rays from outside the body onto deep tumours.",
      "L1: States internal therapy places sealed beta-emitting radioactive implants directly inside or adjacent to a localised tumour.",
      "L2: Explains external healthy-tissue protection via rotating or multiple intersecting collimated beams so only the tumour receives the summed high dose.",
      "L2: Explains dose fractionation in external radiotherapy so healthy cells repair DNA damage between sessions more effectively than cancer cells.",
      "L3: Explains beta implants succeed because beta particles are strongly ionising with a short (~mm) tissue range, destroying local tumour cells while sparing surrounding healthy tissue.",
      "L3: Evaluates trade-offs: external beams are non-invasive and reach deep/irregular tumours but irradiate entry/exit paths, whereas beta implants require invasive placement and handling precautions but keep external/distant organ dose minimal.",
    ],
    workedSolution: (anchor) =>
      `Effective tumour therapy contrasts ${anchor}. External high-energy X-rays penetrate deep tumours; rotating collimated beams spread entry dose across healthy paths while concentrating dose at the intersection, and fractionation aids healthy-cell repair. Sealed internal beta implants exploit the millimetre range of beta particles to confine lethal ionisation strictly within a localised tumour while sparing nearby organs.`,
    planSummary: "Extended level-of-response comparison of external X-ray radiotherapy and internal beta-emitting implants",
  });
}

/* ========================================================================== */
/*  7. al-og-astro-spectral-balmer (12 items — Option 3.9.2.4)                */
/* ========================================================================== */

function addAstroSpectralBalmerItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-astro-spectral-balmer";
  const sub: OptionSubtopicId = "alevel-3-9-astrophysics";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const conceptId = "astro-spectral-classes-balmer";

  // 1-4: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "spec-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "A",
      surfaceTempK: 9500,
      balmerUpperN: 3,
    },
    hiddenQuantities: ["wienPeakWavelengthNm"],
    requiredGivens: [{ name: "surfaceTempK", value: 9500, unit: "K", source: "stem" }],
    targetQuantityKey: "wienPeakWavelengthNm",
    unit: "nm",
    stem: "A blue-white class A star showing the strongest Hydrogen Balmer absorption lines has a surface black-body temperature of $9500\\text{ K}$. Using AQA Wien's displacement law $\\lambda_{\\max} T = \\alpha = 2.90 \\times 10^{-3}\\text{ m K}$, calculate its peak emission wavelength in nanometres.",
    distractors: () => [
      { value: (2.9e-3 * 9500) * 1e9, rationale: "Multiplies $\\alpha$ by $T$ instead of dividing $\\alpha$ by $T$." },
      { value: (2.9e-3 / 9500) * 1e6, rationale: "Converts metres to micrometres instead of nanometres." },
      { value: (9500 / 2.9e-3) * 1e-6, rationale: "Inverts the Wien ratio $T/\\alpha$." },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{\\alpha}{T} = \\frac{2.90 \\times 10^{-3}\\text{ m K}}{9500\\text{ K}} = 3.05 \\times 10^{-7}\\text{ m} = ${ans}$.`,
    planSummary: "Compute Wien peak wavelength of a class A star using AQA Wien constant",
  });

  pushCalcMcq(ctx, {
    slug: "spec-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "balmer-absorption",
      spectralClass: "A",
      surfaceTempK: 9600,
      balmerUpperN: 3,
    },
    hiddenQuantities: ["balmerPhotonEnergyEv"],
    requiredGivens: [{ name: "balmerUpperN", value: 3, source: "stem" }],
    targetQuantityKey: "balmerPhotonEnergyEv",
    unit: "eV",
    stem: "In the atmosphere of a class A star, a hydrogen electron in the $n = 2$ state ($E_2 = -3.40\\text{ eV}$) absorbs a photon and jumps to the $n = 3$ state ($E_3 = -1.51\\text{ eV}$) producing the red $\\text{H}\\alpha$ Balmer absorption line. Calculate the absorbed photon energy in eV.",
    distractors: () => [
      { value: 3.4 + 1.51, rationale: "Adds the magnitudes of the two energy levels instead of taking their difference." },
      { value: 13.6 - 1.51, rationale: "Computes the Lyman transition from $n = 1$ instead of Balmer from $n = 2$." },
      { value: 13.6 - 3.4, rationale: "Computes the $n = 1 \\to n = 2$ transition energy." },
    ],
    workedSolution: (_q, ans) =>
      `$\\Delta E = E_3 - E_2 = -1.51 - (-3.40) = ${ans}$.`,
    planSummary: "Calculate Balmer alpha photon absorption energy from hydrogen energy levels",
  });

  pushCalcMcq(ctx, {
    slug: "spec-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "balmer-absorption",
      spectralClass: "A",
      surfaceTempK: 10000,
      balmerUpperN: 4,
    },
    hiddenQuantities: ["balmerWavelengthNm"],
    requiredGivens: [{ name: "balmerUpperN", value: 4, source: "stem" }],
    targetQuantityKey: "balmerWavelengthNm",
    unit: "nm",
    stem: "The blue-green $\\text{H}\\beta$ Balmer absorption line corresponds to an electron transition in atomic hydrogen from $n = 2$ ($-3.40\\text{ eV}$) up to $n = 4$ ($-0.850\\text{ eV}$). Calculate the wavelength of this absorption line in nanometres.",
    distractors: (q) => [
      { value: numQ(q, "balmerWavelengthNm") * 0.5, rationale: "Applies an erroneous factor of one half." },
      { value: (6.63e-34 * 3.0e8) / (3.4 * 1.6e-19) * 1e9, rationale: "Uses the ionisation energy from $n = 2$ ($3.40\\text{ eV}$) instead of $E_4 - E_2$." },
      { value: (6.63e-34 * 3.0e8) / (12.75 * 1.6e-19) * 1e9, rationale: "Uses the $n = 1 \\to n = 4$ ultraviolet Lyman transition." },
    ],
    workedSolution: (q, ans) =>
      `$\\Delta E = -0.850 - (-3.40) = 2.55\\text{ eV} = ${fmtTex(numQ(q, "balmerPhotonEnergyJ"))}\\text{ J}$. Thus $\\lambda = \\frac{hc}{\\Delta E} = ${ans}$.`,
    planSummary: "Calculate Balmer beta absorption wavelength from hydrogen n-two to n-four transition",
  });

  pushCalcMcq(ctx, {
    slug: "spec-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "M",
      surfaceTempK: 3100,
      balmerUpperN: 3,
    },
    hiddenQuantities: ["wienPeakWavelengthNm"],
    requiredGivens: [{ name: "surfaceTempK", value: 3100, unit: "K", source: "stem" }],
    targetQuantityKey: "wienPeakWavelengthNm",
    unit: "nm",
    stem: "A cool red class M star displays strong TiO molecular absorption bands and has a surface temperature of $3100\\text{ K}$. Using $\\alpha = 2.90 \\times 10^{-3}\\text{ m K}$, determine its peak black-body wavelength in nanometres.",
    distractors: () => [
      { value: (2.9e-3 / 3100) * 1e6, rationale: "Converts to micrometres rather than nanometres." },
      { value: (2.9e-3 / 6200) * 1e9, rationale: "Uses twice the actual surface temperature." },
      { value: (2.9e-3 / 3100) * 1e9 * 1.5, rationale: "Applies an erroneous factor of 1.5." },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}}{3100} = 9.35 \\times 10^{-7}\\text{ m} = ${ans}$ (in the near-infrared).`,
    planSummary: "Determine near-infrared peak emission wavelength of a cool class M star",
  });

  // 5-8: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "spec-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "M",
      surfaceTempK: 3200,
      balmerUpperN: 3,
    },
    targetQuantityKey: "prominentLines",
    stem: "A star is classified in spectral class M (intrinsic colour red, surface temperature below $3500\\text{ K}$). Which prominent absorption features distinguish its spectrum in the AQA classification table?",
    correctOption: (a) =>
      `Strong lines from ${a}, which survive without dissociating at low stellar temperatures.`,
    distractors: [
      { text: "Prominent ionised helium (He⁺) and neutral helium (He) lines with negligible metal lines.", rationale: "He⁺ and He lines require extreme temperatures of class O (25 000 – 50 000 K)." },
      { text: "The strongest Hydrogen Balmer absorption lines in the entire spectral sequence.", rationale: "Hydrogen Balmer lines peak in blue-white class A stars (7 500 – 11 000 K)." },
      { text: "Ionised metals only, because all neutral atoms are stripped of electrons below 3500 K.", rationale: "At < 3500 K thermal energy is too low to ionise most atoms, allowing neutral atoms and TiO molecules to persist." },
    ],
    workedSolution: (a) =>
      `At surface temperatures below $3500\\text{ K}$, molecules do not break apart, so class M spectra show ${a}.`,
    planSummary: "Identify prominent absorption lines of cool red class M stars",
  });

  pushQualMcq(ctx, {
    slug: "spec-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "balmer-absorption",
      spectralClass: "A",
      surfaceTempK: 9500,
      balmerUpperN: 3,
    },
    targetQuantityKey: "balmerPeakReason",
    stem: "Although nearly all stars consist predominantly of hydrogen, visible Hydrogen Balmer absorption lines are strongest in class A stars ($7500\\text{–}11\\,000\\text{ K}$). Why is this temperature band optimal?",
    correctOption: (a) =>
      `Because ${a}, where thermal collisions excite many atoms to $n = 2$ without ionising most of them.`,
    distractors: [
      { text: "Class A stars contain ten times more hydrogen by mass than class O or class M stars.", rationale: "Hydrogen abundance is similar across normal stars; line strength is governed by surface temperature." },
      { text: "Visible Balmer absorption occurs only when ground-state electrons jump directly from n = 1 to n = 2.", rationale: "The $n = 1 \\to n = 2$ jump is an ultraviolet Lyman transition; Balmer lines originate from $n = 2$." },
      { text: "Class A stars are the hottest stars on the HR diagram so their Balmer photons undergo no absorption.", rationale: "Classes O and B are hotter than class A, and absorption lines require atoms in $n = 2$ to absorb photons." },
    ],
    workedSolution: (a) =>
      `Visible ${a}: thermal energy is high enough to populate $n = 2$ yet low enough to avoid widespread ionisation.`,
    planSummary: "Explain why Hydrogen Balmer absorption lines peak in spectral class A",
  });

  pushQualMcq(ctx, {
    slug: "spec-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "balmer-absorption",
      spectralClass: "O",
      surfaceTempK: 35000,
      balmerUpperN: 3,
    },
    targetQuantityKey: "hotStarBalmerReason",
    stem: "Why are Hydrogen Balmer absorption lines noticeably weak in the spectrum of a hot blue class O star ($35\\,000\\text{ K}$) even though its atmosphere is rich in hydrogen?",
    correctOption: (a) =>
      `Because ${a} to absorb visible Balmer photons.`,
    distractors: [
      { text: "Because class O stars are too cool to excite hydrogen electrons out of the n = 1 ground state.", rationale: "That explains weak Balmer lines in cool class M stars, not hot class O stars." },
      { text: "Because hydrogen molecules fuse into titanium oxide bands at 35 000 K.", rationale: "Molecules like TiO dissociate completely above ~4000 K." },
      { text: "Because class O stars emit zero visible continuum light for hydrogen to absorb.", rationale: "A 35 000 K black body emits strongly across UV and visible wavelengths." },
    ],
    workedSolution: (a) =>
      `At $35\\,000\\text{ K}$, energetic collisions strip electrons away: ${a}.`,
    planSummary: "Explain why Hydrogen Balmer lines weaken in very hot class O stars",
  });

  pushQualMcq(ctx, {
    slug: "spec-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "G",
      surfaceTempK: 5800,
      balmerUpperN: 4,
    },
    targetQuantityKey: "intrinsicColour",
    stem: "The Sun has a surface temperature of about $5800\\text{ K}$ and exhibits prominent lines of ionised and neutral metals, placing it in spectral class G. What is the official AQA intrinsic colour of a class G star?",
    correctOption: (a) =>
      `A class G star has an intrinsic colour of ${a} across the $5000\\text{–}6000\\text{ K}$ band.`,
    distractors: [
      { text: "Deep blue-white, matching surface temperatures between 7500 K and 11 000 K.", rationale: "Blue-white corresponds to spectral class A." },
      { text: "Pure orange, matching surface temperatures between 3500 K and 5000 K.", rationale: "Orange corresponds to spectral class K." },
      { text: "Red, matching surface temperatures below 3500 K.", rationale: "Red corresponds to spectral class M." },
    ],
    workedSolution: (a) =>
      `From the AQA spectral class table, class G ($5000\\text{–}6000\\text{ K}$) has intrinsic colour ${a} with ionised and neutral metal lines.`,
    planSummary: "Recall intrinsic colour and temperature band of a class G star like the Sun",
  });

  // 9-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "spec-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "B",
      surfaceTempK: 16000,
      balmerUpperN: 3,
    },
    hiddenQuantities: ["wienPeakWavelengthNm", "spectralClassName", "prominentLines"],
    requiredGivens: [{ name: "surfaceTempK", value: 16000, unit: "K", source: "stem" }],
    stem: "An astronomer determines that a distant blue main-sequence star has a surface temperature of $1.60 \\times 10^4\\text{ K}$ ($\\alpha = 2.90 \\times 10^{-3}\\text{ m K}$).",
    planSummary: "Classify a hot blue star via Wien wavelength and AQA spectral table",
    subpartPlan: [
      "calculate Wien peak emission wavelength",
      "identify its spectral class in the O B A F G K M sequence",
      "state the prominent absorption lines expected in its spectrum",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "wienPeakWavelengthNm"), "nm");
      const cls = strQ(q, "spectralClassName");
      const lines = strQ(q, "prominentLines");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak black-body wavelength $\\lambda_{\\max}$ of this star in nanometres.",
            marks: 2,
            targetQuantityKey: "wienPeakWavelengthNm",
            expectedAnswer: lam,
            workingSteps: [
              "Apply $\\lambda_{\\max} = \\alpha / T = 2.90 \\times 10^{-3} / 16\\,000$.",
              `Convert to nanometres to get ${lam} (ultraviolet).`,
            ],
          },
          {
            partId: "b",
            prompt: "State which spectral class ($\\text{O B A F G K M}$) this star belongs to.",
            marks: 1,
            targetMode: "qualitative",
            targetQuantityKey: "spectralClassName",
            expectedAnswer: `It belongs to ${cls} ($11\\,000\\text{–}25\\,000\\text{ K}$, intrinsic colour blue).`,
            workingSteps: [`Match $16\\,000\\text{ K}$ to the $11\\,000\\text{–}25\\,000\\text{ K}$ band: ${cls}.`],
          },
          {
            partId: "c",
            prompt: "State the prominent absorption lines seen in the spectrum of this class.",
            marks: 1,
            targetMode: "qualitative",
            targetQuantityKey: "prominentLines",
            expectedAnswer: `Prominent neutral helium and hydrogen lines (${lines}).`,
            workingSteps: [`Recall class B prominent lines: ${lines}.`],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes into $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 16\\,000$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct peak wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Identifies ${cls}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States prominent lines ${lines}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 16\\,000 = ${lam}$. (b) $16\\,000\\text{ K}$ lies in ${cls} ($11\\,000\\text{–}25\\,000\\text{ K}$). (c) Prominent lines are ${lines}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "spec-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "balmer-absorption",
      spectralClass: "A",
      surfaceTempK: 9200,
      balmerUpperN: 5,
    },
    hiddenQuantities: ["balmerPhotonEnergyEv", "balmerWavelengthNm", "coolStarBalmerReason"],
    requiredGivens: [{ name: "balmerUpperN", value: 5, source: "stem" }],
    stem: "The violet $\\text{H}\\gamma$ Balmer absorption line in a class A star corresponds to a hydrogen electron jumping from $n = 2$ ($-3.40\\text{ eV}$) to $n = 5$ ($-0.544\\text{ eV}$).",
    planSummary: "Compute Balmer gamma transition energy and wavelength and explain absence in cool stars",
    subpartPlan: [
      "calculate absorbed photon energy in eV",
      "calculate absorption line wavelength in nm",
      "explain why Balmer lines are weak in cool class M stars",
    ],
    build: (q) => {
      const eEv = fmt3(numQ(q, "balmerPhotonEnergyEv"), "eV");
      const lam = fmt3(numQ(q, "balmerWavelengthNm"), "nm");
      const cool = strQ(q, "coolStarBalmerReason");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the energy of the absorbed $\\text{H}\\gamma$ photon in eV.",
            marks: 1,
            targetQuantityKey: "balmerPhotonEnergyEv",
            expectedAnswer: eEv,
            workingSteps: [`$\\Delta E = -0.544 - (-3.40) = ${eEv}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the wavelength of the $\\text{H}\\gamma$ absorption line in nanometres.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "balmerWavelengthNm",
            expectedAnswer: lam,
            workingSteps: [
              `Convert ${eEv} to joules: $\\Delta E = ${fmtTex(numQ(q, "balmerPhotonEnergyJ"))}\\text{ J}$.`,
              `Apply $\\lambda = hc / \\Delta E = ${lam}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain why this absorption line is extremely weak in a cool red class M star ($< 3500\\text{ K}$).",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "coolStarBalmerReason",
            expectedAnswer: `Visible Balmer absorption requires electrons to start in $n = 2$; ${cool}, so almost all hydrogen remains in the ground state.`,
            workingSteps: [
              "State Balmer absorption requires initial population of $n = 2$.",
              `State ${cool}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct transition energy ${eEv}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts eV to J and applies $\\lambda = hc/\\Delta E$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct wavelength ${lam}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes Balmer absorption requires hydrogen atoms in the $n = 2$ state.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${cool}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\Delta E = ${eEv}$. (b) $\\lambda = hc/\\Delta E = ${lam}$. (c) ${cool}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "spec-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "K",
      surfaceTempK: 4200,
      balmerUpperN: 3,
    },
    hiddenQuantities: ["wienPeakWavelengthNm", "spectralClassName", "intrinsicColour"],
    requiredGivens: [{ name: "surfaceTempK", value: 4200, unit: "K", source: "stem" }],
    stem: "Spectroscopy of a nearby star reveals strong absorption lines of neutral metals and a black-body surface temperature of $4200\\text{ K}$.",
    planSummary: "Identify class K star colour and lines and compute its Wien peak wavelength",
    subpartPlan: [
      "calculate Wien peak emission wavelength",
      "identify spectral class and intrinsic colour",
      "explain why neutral metal lines replace He+ lines at cooler temperatures",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "wienPeakWavelengthNm"), "nm");
      const cls = strQ(q, "spectralClassName");
      const col = strQ(q, "intrinsicColour");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak black-body wavelength $\\lambda_{\\max}$ in nanometres.",
            marks: 2,
            targetQuantityKey: "wienPeakWavelengthNm",
            expectedAnswer: lam,
            workingSteps: [`$\\lambda_{\\max} = 2.90 \\times 10^{-3} / 4200 = ${lam}$.`],
          },
          {
            partId: "b",
            prompt: "Identify the star's spectral class and intrinsic colour.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "spectralClassName",
            expectedAnswer: `It is in ${cls} ($3500\\text{–}5000\\text{ K}$) with an intrinsic colour of ${col}.`,
            workingSteps: [`Match $4200\\text{ K}$ and neutral metals to ${cls} (${col}).`],
          },
          {
            partId: "c",
            prompt: "Explain why ionised helium ($\\text{He}^+$) lines are absent from this star's spectrum.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Helium has a very high ionisation energy, so at 4200 K thermal collisions lack enough energy to ionise helium atoms into He⁺ ions.",
            workingSteps: [
              "State helium requires very high temperature (> 25 000 K, class O) to become ionised.",
              "At 4200 K average kinetic energy of particles is far too low to produce He⁺.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 4200$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Identifies ${cls}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `States intrinsic colour ${col}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes helium has very high ionisation energy requiring class O temperatures.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Concludes 4200 K collisions cannot ionise helium.", marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\max} = ${lam}$. (b) ${cls}, intrinsic colour ${col}. (c) $4200\\text{ K}$ is far too cool to ionise helium into $\\text{He}^+$.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (AQA 3.9.2.4)
  pushSixMarkLor(ctx, {
    slug: "spec-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "obafgkm-chart",
      spectralClass: "A",
      surfaceTempK: 9500,
      balmerUpperN: 3,
    },
    targetQuantityKey: "spectralLorSummary",
    stem: "Astronomers classify stars into seven principal spectral classes (O, B, A, F, G, K, M) using their surface temperatures, intrinsic colours, and prominent absorption lines.",
    prompt: "Describe how the O B A F G K M spectral classes vary in temperature, intrinsic colour, and prominent absorption lines, and explain in terms of atomic energy levels why Hydrogen Balmer absorption lines peak in class A stars.",
    expectedAnswer: (anchor) =>
      `Stellar classification orders stars by decreasing surface temperature through ${anchor}. Classes progress from blue O ($25\\,000\\text{–}50\\,000\\text{ K}$, $\\text{He}^+, \\text{He}, \\text{H}$) and B ($11\\,000\\text{–}25\\,000\\text{ K}$, $\\text{He}, \\text{H}$) to blue-white A ($7500\\text{–}11\\,000\\text{ K}$, strongest H Balmer), white F, yellow-white G (ionised/neutral metals), orange K (neutral metals), and red M ($<3500\\text{ K}$, neutral atoms and TiO bands). Visible Balmer lines require hydrogen electrons in $n = 2$, which is maximally populated in class A because hotter O/B stars ionise hydrogen while cooler K/M stars leave electrons in $n = 1$.`,
    workingSteps: [
      "State the temperature sequence O B A F G K M from 50 000 K down to < 3 500 K and the corresponding intrinsic colour progression blue → blue-white → white → yellow-white → orange → red.",
      "List representative prominent absorption lines across the sequence (He+/He in O/B, strongest H Balmer in A, ionised/neutral metals in F–K, TiO molecules in M).",
      "State that visible Hydrogen Balmer absorption occurs when electrons jump upward from the excited n = 2 energy level.",
      "Explain why Balmer lines are weak in cool stars (insufficient thermal energy to excite electrons from n = 1 to n = 2).",
      "Explain why Balmer lines are weak in very hot O stars (most hydrogen is ionised so few bound electrons occupy n = 2), leaving a peak in class A.",
    ],
    criteriaSix: [
      "L1: Orders the spectral classes O B A F G K M in decreasing surface temperature from ~50 000 K down to < 3 500 K.",
      "L1: Matches the intrinsic colour progression accurately (blue for O/B, blue-white A, white F, yellow-white G, orange K, red M).",
      "L2: Identifies prominent absorption species across the sequence (He+/He in O/B, strongest H Balmer in A, ionised/neutral metals in F–K, neutral atoms & TiO bands in M).",
      "L2: Explains that visible Hydrogen Balmer absorption lines require hydrogen electrons to already occupy the excited n = 2 level.",
      "L3: Explains weak Balmer lines in cool stars (K/M) because thermal collisions lack energy to excite electrons from n = 1 to n = 2.",
      "L3: Explains weak Balmer lines in very hot O stars because hydrogen is mostly ionised, hence Balmer absorption peaks at intermediate class A temperatures (7 500 – 11 000 K).",
    ],
    workedSolution: (anchor) =>
      `The classification links ${anchor}: surface temperature drops from blue O ($25\\,000\\text{–}50\\,000\\text{ K}$, $\\text{He}^+, \\text{He}, \\text{H}$) through blue-white A ($7500\\text{–}11\\,000\\text{ K}$, strongest H Balmer) and yellow-white G ($5000\\text{–}6000\\text{ K}$, metals) to red M ($<3500\\text{ K}$, neutral atoms and TiO). Balmer absorption originates from $n = 2$: cool M stars rarely excite atoms above $n = 1$, whereas hot O stars ionise hydrogen, producing maximum Balmer strength in class A.`,
    planSummary: "Extended level-of-response synthesis of stellar spectral classes and Hydrogen Balmer physics",
  });
}

/* ========================================================================== */
/*  8. al-og-astro-hr-blackbody-aqa (12 items — Option 3.9.2.3 & 3.9.2.5)     */
/* ========================================================================== */

function addAstroHrBlackbodyItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-astro-hr-blackbody-aqa";
  const sub: OptionSubtopicId = "alevel-3-9-astrophysics";
  const domain: PhysicsDomainId = "grav-astro";
  const conceptId = "astro-hr-diagram-blackbody-aqa";

  // 1-5: Quantitative MCQs (exact AQA symbols alpha and P = sigma A T^4!)
  pushCalcMcq(ctx, {
    slug: "hrbb-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 9000,
      starRadiusSolar: 2.0,
      refTempK: 4500,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 1.2,
      starRegion: "main-sequence",
    },
    hiddenQuantities: ["powerRatioToRef"],
    requiredGivens: [
      { name: "starTempK", value: 9000, unit: "K", source: "either" },
      { name: "starRadiusSolar", value: 2.0, source: "stem" },
      { name: "refTempK", value: 4500, unit: "K", source: "either" },
      { name: "refRadiusSolar", value: 1.0, source: "stem" },
    ],
    targetQuantityKey: "powerRatioToRef",
    stem: "Star A has surface temperature $9000\\text{ K}$ and radius $2.00 R_{\\odot}$, whereas Star B has surface temperature $4500\\text{ K}$ and radius $1.00 R_{\\odot}$. Treating both stars as spherical black bodies ($P = \\sigma A T^4$), calculate the power output ratio $P_{\\text{A}} / P_{\\text{B}}$.",
    distractors: () => [
      { value: 2 * 2 ** 4, rationale: "Uses linear radius ratio $R_{\\text{A}}/R_{\\text{B}}$ instead of surface-area ratio $(R_{\\text{A}}/R_{\\text{B}})^2$." },
      { value: 2 ** 2 * 2, rationale: "Omits the fourth power on the temperature ratio." },
      { value: 2 ** 4, rationale: "Accounts for $T^4$ but neglects the difference in stellar radii." },
    ],
    workedSolution: (_q, ans) =>
      `From $P = 4\\pi R^2 \\sigma T^4$, $\\frac{P_{\\text{A}}}{P_{\\text{B}}} = \\left(\\frac{2.00}{1.00}\\right)^2 \\left(\\frac{9000}{4500}\\right)^4 = 4 \\times 16 = ${ans}$.`,
    planSummary: "Compute two-star Stefan-Boltzmann power output ratio from radius and temperature",
  });

  pushCalcMcq(ctx, {
    slug: "hrbb-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 3800,
      starRadiusSolar: 40,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: -0.5,
      starRegion: "red-giant",
    },
    hiddenQuantities: ["starPowerW"],
    requiredGivens: [
      { name: "starTempK", value: 3800, unit: "K", source: "stem" },
      { name: "starRadiusSolar", value: 40, source: "stem" },
    ],
    targetQuantityKey: "starPowerW",
    unit: "W",
    stem: "A red giant star on the HR diagram has a surface temperature of $3800\\text{ K}$ and a radius equal to $40.0$ solar radii ($R_{\\odot} = 6.96 \\times 10^8\\text{ m}$). Taking $\\sigma = 5.67 \\times 10^{-8}\\text{ W m}^{-2}\\text{ K}^{-4}$, calculate its total radiated power output $P$.",
    distractors: (q) => [
      { value: numQ(q, "starPowerW") / 4, rationale: "Uses $\\pi R^2$ instead of spherical surface area $4\\pi R^2$." },
      { value: numQ(q, "starPowerW") / 40, rationale: "Forgets to square the $40.0$ solar-radius factor." },
      { value: numQ(q, "starPowerW") / 3800, rationale: "Uses $T^3$ instead of $T^4$." },
    ],
    workedSolution: (q, ans) =>
      `Radius $R = 40.0 \\times 6.96 \\times 10^8 = ${fmtTex(numQ(q, "starRadiusM"))}\\text{ m}$. Then $P = \\sigma (4\\pi R^2) T^4 = ${ans}$.`,
    planSummary: "Calculate total Stefan power output of a red giant star on the HR diagram",
  });

  pushCalcMcq(ctx, {
    slug: "hrbb-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 7250,
      starRadiusSolar: 1.5,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 2.8,
      starRegion: "main-sequence",
    },
    hiddenQuantities: ["starPeakWavelengthNm"],
    requiredGivens: [{ name: "starTempK", value: 7250, unit: "K", source: "either" }],
    targetQuantityKey: "starPeakWavelengthNm",
    unit: "nm",
    stem: "The black-body emission curve of a white F-type star corresponds to a surface temperature of $7250\\text{ K}$. Using AQA Wien's law $\\lambda_{\\max} T = \\alpha = 2.90 \\times 10^{-3}\\text{ m K}$, find $\\lambda_{\\max}$ in nanometres.",
    distractors: () => [
      { value: (2.9e-3 / 5800) * 1e9, rationale: "Substitutes the cooler reference star's temperature ($5800\\text{ K}$) instead of $7250\\text{ K}$." },
      { value: (2.9e-3 / 7250) * 1e6, rationale: "Converts to micrometres instead of nanometres." },
      { value: 7250 / (2.9e-3 * 1e4), rationale: "Inverts Wien's equation." },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}}{7250} = 4.00 \\times 10^{-7}\\text{ m} = ${ans}$.`,
    planSummary: "Calculate black-body peak wavelength from stellar surface temperature",
  });

  pushCalcMcq(ctx, {
    slug: "hrbb-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 11600,
      starRadiusSolar: 0.012,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 11.4,
      starRegion: "white-dwarf",
    },
    hiddenQuantities: ["powerRatioToRef"],
    requiredGivens: [
      { name: "starTempK", value: 11600, unit: "K", source: "stem" },
      { name: "starRadiusSolar", value: 0.012, source: "stem" },
      { name: "refTempK", value: 5800, unit: "K", source: "stem" },
      { name: "refRadiusSolar", value: 1.0, source: "stem" },
    ],
    targetQuantityKey: "powerRatioToRef",
    stem: "A white dwarf has surface temperature $1.16 \\times 10^4\\text{ K}$ (twice that of the Sun at $5800\\text{ K}$) but radius only $0.0120 R_{\\odot}$ compared with the Sun's $1.00 R_{\\odot}$. Calculate the power output ratio $P_{\\text{WD}} / P_{\\odot}$.",
    distractors: () => [
      { value: 0.012 * 16, rationale: "Forgets to square the tiny radius ratio $(0.0120)^2$." },
      { value: 0.012 ** 2 * 2, rationale: "Raises temperature ratio to power $1$ instead of power $4$." },
      { value: 0.012 ** 2, rationale: "Omits the $2^4 = 16$ temperature factor completely." },
    ],
    workedSolution: (_q, ans) =>
      `$\\frac{P_{\\text{WD}}}{P_{\\odot}} = (0.0120)^2 \\times \\left(\\frac{11\\,600}{5800}\\right)^4 = 1.44 \\times 10^{-4} \\times 16 = ${ans}$.`,
    planSummary: "Compare white dwarf total power output with the Sun using Stefan ratio",
  });

  pushCalcMcq(ctx, {
    slug: "hrbb-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 12000,
      starRadiusSolar: 3.0,
      refTempK: 6000,
      refRadiusSolar: 1.5,
      starAbsoluteMag: -1.0,
      starRegion: "main-sequence",
    },
    hiddenQuantities: ["powerRatioToRef"],
    requiredGivens: [
      { name: "starTempK", value: 12000, unit: "K", source: "either" },
      { name: "starRadiusSolar", value: 3.0, source: "stem" },
      { name: "refTempK", value: 6000, unit: "K", source: "either" },
      { name: "refRadiusSolar", value: 1.5, source: "stem" },
    ],
    targetQuantityKey: "powerRatioToRef",
    stem: "Star P ($T = 12\\,000\\text{ K}$, $R = 3.00 R_{\\odot}$) and Star Q ($T = 6000\\text{ K}$, $R = 1.50 R_{\\odot}$) both radiate as spherical black bodies. Find the ratio of their total power outputs $P_{\\text{P}} / P_{\\text{Q}}$.",
    distractors: () => [
      { value: 2 * 16, rationale: "Uses $R_{\\text{P}}/R_{\\text{Q}}$ instead of $(R_{\\text{P}}/R_{\\text{Q}})^2$." },
      { value: 4 * 4, rationale: "Squares the temperature ratio instead of raising it to the fourth power." },
      { value: 16, rationale: "Ignores the factor of two difference in radii." },
    ],
    workedSolution: (_q, ans) =>
      `$\\frac{P_{\\text{P}}}{P_{\\text{Q}}} = \\left(\\frac{3.00}{1.50}\\right)^2 \\left(\\frac{12\\,000}{6000}\\right)^4 = 4 \\times 16 = ${ans}$.`,
    planSummary: "Evaluate two-star Stefan-Boltzmann power ratio across temperature and radius scales",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "hrbb-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 5800,
      starRadiusSolar: 1.0,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 4.8,
      starRegion: "main-sequence",
    },
    targetQuantityKey: "sunEvolutionTrack",
    stem: "On the official AQA Hertzsprung–Russell diagram (absolute magnitude $M$ from $-10$ to $+15$; temperature decreasing from $50\\,000\\text{ K}$ to $2500\\text{ K}$), what evolutionary track does a Sun-like star follow after leaving the main sequence?",
    correctOption: (a) =>
      `After spending billions of years fusing hydrogen, it moves from the ${a} at the bottom left.`,
    distractors: [
      { text: "It cools straight down the main sequence to become a red dwarf and eventually explodes as a Type Ia supernova.", rationale: "Single Sun-like stars expand into red giants before shedding a planetary nebula to leave a white dwarf." },
      { text: "It moves straight up to blue supergiants and collapses directly into a stellar-mass black hole.", rationale: "Only very massive stars ($> 8 M_{\\odot}$) become supergiants and end as neutron stars or black holes." },
      { text: "It moves left to hotter main-sequence class O stars before shrinking back to its starting point.", rationale: "Core hydrogen exhaustion causes the outer envelope to expand and cool into the red giant region." },
    ],
    workedSolution: (a) =>
      `A $1 M_{\\odot}$ star starts on the main sequence ($M \\approx +4.8, T \\approx 5800\\text{ K}$) and evolves along the path ${a}.`,
    planSummary: "Trace evolutionary track of a Sun-like star on the AQA HR diagram",
  });

  pushQualMcq(ctx, {
    slug: "hrbb-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 9000,
      starRadiusSolar: 2.0,
      refTempK: 4500,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 1.2,
      starRegion: "main-sequence",
    },
    targetQuantityKey: "blackBodyCurveTrend",
    stem: "Two black-body radiation curves are plotted on the same intensity-against-wavelength axes for a hotter star and a cooler star. How does the curve of the hotter star differ?",
    correctOption: (a) =>
      `A ${a} so the hotter curve lies strictly above the cooler curve everywhere.`,
    distractors: [
      { text: "Higher temperature shifts the peak to longer red wavelengths while keeping the total area under the curve constant.", rationale: "Wien's law gives $\\lambda_{\\max} \\propto 1/T$ (shorter wavelength) and area scales as $T^4$." },
      { text: "The hotter curve peaks at shorter wavelength but crosses below the cooler curve in the infrared.", rationale: "A hotter black body radiates greater intensity at EVERY wavelength; black-body curves never cross." },
      { text: "Both curves peak at the same visible wavelength, with only the peak height changing.", rationale: "The peak wavelength shifts inversely with absolute temperature." },
    ],
    workedSolution: (a) =>
      `By Wien's and Stefan's laws, ${a}, with total area proportional to $T^4$.`,
    planSummary: "Compare black-body spectral intensity curves at different stellar temperatures",
  });

  pushQualMcq(ctx, {
    slug: "hrbb-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 8000,
      starRadiusSolar: 1.8,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 2.0,
      starRegion: "main-sequence",
    },
    targetQuantityKey: "blackBodyAssumptions",
    stem: "When astronomers combine Wien's law, Stefan's law ($P = \\sigma A T^4$), and the inverse-square law ($I = P / (4\\pi d^2)$) to calculate a star's radius from Earth measurements, what key physical assumptions are made?",
    correctOption: (a) =>
      `They assume the ${a} between the star and Earth.`,
    distractors: [
      { text: "They assume the star radiates only monochromatic visible light along a narrow beam directed at Earth.", rationale: "Stars emit continuous broad black-body spectra isotropically in all directions." },
      { text: "They assume interstellar dust amplifies apparent brightness while stars behave as perfect reflectors.", rationale: "Interstellar dust absorbs/scatters starlight, and stars are modelled as black-body emitters." },
      { text: "They assume Stefan's law applies only to stars on the main sequence and fails for red giants.", rationale: "Stefan's law applies to all spherical black-body emitters including giants and dwarfs." },
    ],
    workedSolution: (a) =>
      `Combining Stefan's law with the inverse-square law requires that the ${a}.`,
    planSummary: "State physical assumptions underlying black-body and inverse-square stellar analysis",
  });

  pushQualMcq(ctx, {
    slug: "hrbb-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 14000,
      starRadiusSolar: 0.015,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 11.8,
      starRegion: "white-dwarf",
    },
    targetQuantityKey: "hrRegionLabel",
    stem: "Star X plotted on the AQA Hertzsprung–Russell diagram has a high surface temperature of $14\\,000\\text{ K}$ yet a very faint absolute magnitude of $M = +11.8$. To which stellar region does Star X belong?",
    correctOption: (a) =>
      `Star X is a ${a}, whose very small surface area produces low total power output despite its high temperature.`,
    distractors: [
      { text: "Star X is a red giant located in the bright cool top-right corner of the diagram.", rationale: "Red giants are cool (3000–5000 K) and luminous ($M \\approx 0$), opposite to Star X." },
      { text: "Star X is a blue supergiant because all stars hotter than 10 000 K are extremely luminous.", rationale: "High temperature with very faint $M = +11.8$ implies tiny surface area via $P = \\sigma A T^4$." },
      { text: "Star X is a main-sequence class M red dwarf at the cool bottom-right end.", rationale: "Red dwarfs have temperatures below 3500 K, not 14 000 K." },
    ],
    workedSolution: (a) =>
      `High $T$ combined with very large positive (dim) $M = +11.8$ places Star X in the bottom-left ${a} region.`,
    planSummary: "Identify white dwarf region from high temperature and dim absolute magnitude on HR diagram",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "hrbb-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 3600,
      starRadiusSolar: 50,
      refTempK: 5800,
      refRadiusSolar: 1.0,
      starAbsoluteMag: -1.0,
      starRegion: "red-giant",
    },
    hiddenQuantities: ["starPeakWavelengthNm", "powerRatioToRef", "sunEvolutionTrack"],
    requiredGivens: [
      { name: "starTempK", value: 3600, unit: "K", source: "stem" },
      { name: "starRadiusSolar", value: 50, source: "stem" },
      { name: "refTempK", value: 5800, unit: "K", source: "stem" },
      { name: "refRadiusSolar", value: 1.0, source: "stem" },
    ],
    stem: "Star X on the AQA HR diagram is a cool luminous star ($M = -1.0$) with surface temperature $3600\\text{ K}$ and radius $50.0 R_{\\odot}$, compared with the Sun ($T_{\\odot} = 5800\\text{ K}$, $R_{\\odot} = 1.00 R_{\\odot}$, $M \\approx +4.8$).",
    planSummary: "Analyse HR diagram red giant via Wien peak wavelength, Stefan ratio and Sun evolution",
    subpartPlan: [
      "calculate Wien peak wavelength of Star X",
      "calculate ratio of Star X power output to solar power output",
      "describe the position of the Sun and its full evolutionary track on the HR diagram",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "starPeakWavelengthNm"), "nm");
      const ratio = fmt3(numQ(q, "powerRatioToRef"));
      const track = strQ(q, "sunEvolutionTrack");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak emission wavelength $\\lambda_{\\max}$ of Star X in nanometres.",
            marks: 2,
            targetQuantityKey: "starPeakWavelengthNm",
            expectedAnswer: lam,
            workingSteps: [`$\\lambda_{\\max} = 2.90 \\times 10^{-3} / 3600 = ${lam}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the power output ratio $P_{\\text{X}} / P_{\\odot}$ using Stefan's law $P = \\sigma A T^4$.",
            marks: 2,
            targetQuantityKey: "powerRatioToRef",
            expectedAnswer: ratio,
            workingSteps: [
              "Apply $P_{\\text{X}} / P_{\\odot} = (50.0 / 1.00)^2 (3600 / 5800)^4$.",
              `Evaluate $2500 \\times 0.1484 = ${ratio}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the Sun's current position on the AQA HR diagram and trace its future evolutionary track.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "sunEvolutionTrack",
            expectedAnswer: `The Sun currently lies on the main sequence near $M \\approx +4.8$ and $T \\approx 5800\\text{ K}$ (class G); it will evolve from the ${track} in the bottom-left region.`,
            workingSteps: [
              "Locate Sun on main sequence at $M \\approx +4.8$, $T \\approx 5800\\text{ K}$ (class G).",
              `Trace track upward-right to red giant, then across left and down to white dwarf (${track}).`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 3600$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct peak wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $(R_{\\text{X}}/R_{\\odot})^2 (T_{\\text{X}}/T_{\\odot})^4$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct power ratio ${ratio}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States Sun is on the main sequence at $M \\approx +4.8$, $T \\approx 5800\\text{ K}$.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Moves up and right to red giant region as envelope expands and cools.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Moves down-left to white dwarf (${track}).`, marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\max} = ${lam}$. (b) $P_{\\text{X}}/P_{\\odot} = 50^2 (3600/5800)^4 = ${ratio}$. (c) From main sequence ($M \\approx +4.8, 5800\\text{ K}$), the Sun evolves from ${track}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "hrbb-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "blackbody-curves",
      starTempK: 10000,
      starRadiusSolar: 2.5,
      refTempK: 5000,
      refRadiusSolar: 1.0,
      starAbsoluteMag: 0.4,
      starRegion: "main-sequence",
    },
    hiddenQuantities: ["starPeakWavelengthNm", "refPeakWavelengthNm", "blackBodyCurveTrend"],
    requiredGivens: [
      { name: "starTempK", value: 10000, unit: "K", source: "either" },
      { name: "refTempK", value: 5000, unit: "K", source: "either" },
    ],
    stem: "Two main-sequence stars are modelled as black bodies with surface temperatures $T_1 = 10\\,000\\text{ K}$ and $T_2 = 5000\\text{ K}$.",
    planSummary: "Compare peak wavelengths and shapes of two stellar black-body radiation curves",
    subpartPlan: [
      "calculate peak wavelength of the hotter star",
      "calculate peak wavelength of the cooler star",
      "describe how the overall black-body curve shape changes when temperature doubles",
    ],
    build: (q) => {
      const l1 = fmt3(numQ(q, "starPeakWavelengthNm"), "nm");
      const l2 = fmt3(numQ(q, "refPeakWavelengthNm"), "nm");
      const trend = strQ(q, "blackBodyCurveTrend");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate $\\lambda_{\\max}$ for the $10\\,000\\text{ K}$ star in nanometres.",
            marks: 1,
            targetQuantityKey: "starPeakWavelengthNm",
            expectedAnswer: l1,
            workingSteps: [`$2.90 \\times 10^{-3} / 10\\,000 = ${l1}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate $\\lambda_{\\max}$ for the $5000\\text{ K}$ star in nanometres.",
            marks: 1,
            targetQuantityKey: "refPeakWavelengthNm",
            expectedAnswer: l2,
            workingSteps: [`$2.90 \\times 10^{-3} / 5000 = ${l2}$.`],
          },
          {
            partId: "c",
            prompt: "Describe two differences in shape between the two black-body intensity–wavelength curves.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "blackBodyCurveTrend",
            expectedAnswer: `Doubling temperature shows that ${trend}, with total area under the curve increasing by a factor of $2^4 = 16$.`,
            workingSteps: [
              `State ${trend}.`,
              "State the total area under the intensity–wavelength curve increases by $2^4 = 16$ per unit surface area.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct peak wavelength ${l1}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct peak wavelength ${l2}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Describes ${trend}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes area under curve increases by $T^4$ (factor of 16) and curves never cross.", marks: 1 },
        ],
        workedSolution: `(a) ${l1}. (b) ${l2}. (c) ${trend}, and total radiated power per unit area grows by $16\\times$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "hrbb-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "hr-diagram-aqa",
      starTempK: 4000,
      starRadiusSolar: 120,
      refTempK: 16000,
      refRadiusSolar: 4.0,
      starAbsoluteMag: -5.2,
      starRegion: "supergiant",
    },
    hiddenQuantities: ["starPowerW", "powerRatioToRef", "blackBodyAssumptions"],
    requiredGivens: [
      { name: "starTempK", value: 4000, unit: "K", source: "stem" },
      { name: "starRadiusSolar", value: 120, source: "stem" },
      { name: "refTempK", value: 16000, unit: "K", source: "stem" },
      { name: "refRadiusSolar", value: 4.0, source: "stem" },
    ],
    stem: "A red supergiant ($T = 4000\\text{ K}$, $R = 120 R_{\\odot}$) and a hot blue main-sequence star ($T = 1.60 \\times 10^4\\text{ K}$, $R = 4.00 R_{\\odot}$) are compared on the AQA HR diagram ($R_{\\odot} = 6.96 \\times 10^8\\text{ m}$).",
    planSummary: "Compare supergiant and blue main-sequence powers and state inverse-square assumptions",
    subpartPlan: [
      "calculate total power output of the red supergiant",
      "determine the power ratio of the supergiant to the blue star",
      "state two assumptions made when estimating distance or power from Earth flux",
    ],
    build: (q) => {
      const pSup = fmt3(numQ(q, "starPowerW"), "W");
      const ratio = fmt3(numQ(q, "powerRatioToRef"));
      const assump = strQ(q, "blackBodyAssumptions");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the total radiated power $P$ of the red supergiant.",
            marks: 2,
            targetQuantityKey: "starPowerW",
            expectedAnswer: pSup,
            workingSteps: [
              `$R = 120 \\times 6.96 \\times 10^8 = ${fmtTex(120 * ALEVEL_OG_SOLAR_RADIUS_M)}\\text{ m}$.`,
              `Evaluate $P = 5.67 \\times 10^{-8} \\times 4\\pi R^2 \\times 4000^4 = ${pSup}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the ratio $P_{\\text{supergiant}} / P_{\\text{blue}}$.",
            marks: 2,
            targetQuantityKey: "powerRatioToRef",
            expectedAnswer: ratio,
            workingSteps: [
              "Use $(120 / 4.00)^2 (4000 / 16\\,000)^4 = 900 / 256$.",
              `Obtain ${ratio}.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the assumptions required when applying Stefan's law and the inverse-square law to observations of these stars from Earth.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "blackBodyAssumptions",
            expectedAnswer: `The analysis assumes each ${assump}.`,
            workingSteps: [
              "Assumption 1: each star behaves as a spherical black-body radiator.",
              "Assumption 2: radiation spreads isotropically with negligible absorption/scattering by interstellar dust.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $P = 4\\pi R^2 \\sigma T^4$ with $R = 120 R_{\\odot}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct power output ${pSup}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Substitutes $(120/4.00)^2 (4000/16\\,000)^4$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct power ratio ${ratio}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Assumes star behaves as a black-body radiator.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${assump}.`, marks: 1 },
        ],
        workedSolution: `(a) $P = ${pSup}$. (b) Ratio $= 30^2 \\times (1/4)^4 = ${ratio}$. (c) Assumes each ${assump}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  9. al-og-astro-bigbang-cmbr-binaries (12 items — Option 3.9.1.3/.2.6/.3)  */
/* ========================================================================== */

function addAstroBigBangBinariesItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-astro-bigbang-cmbr-binaries";
  const sub: OptionSubtopicId = "alevel-3-9-astrophysics";
  const domain: PhysicsDomainId = "grav-astro";
  const conceptId = "astro-bigbang-cmbr-binaries-telescopes";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "bbin-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "spectroscopic-binary",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.22,
      orbitalPeriodDays: 4.5,
      radioFreqMHz: 1420,
      radialSpeedKmS: 150,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    hiddenQuantities: ["orbitalSpeedKmS"],
    requiredGivens: [
      { name: "restWavelengthNm", value: 656.3, unit: "nm", source: "either" },
      { name: "maxDeltaLambdaNm", value: 0.22, unit: "nm", source: "either" },
    ],
    targetQuantityKey: "orbitalSpeedKmS",
    unit: "km s⁻¹",
    stem: "A spectroscopic binary star system is viewed edge-on in its orbital plane. The $\\text{H}\\alpha$ line (rest wavelength $656.3\\text{ nm}$) shifts periodically by up to $\\pm 0.220\\text{ nm}$ about its mean position. Calculate the orbital speed of the star in $\\text{km s}^{-1}$.",
    distractors: (q) => [
      { value: numQ(q, "orbitalSpeedMs"), rationale: "Leaves the speed in $\\text{m s}^{-1}$ instead of converting to $\\text{km s}^{-1}$." },
      { value: numQ(q, "orbitalSpeedKmS") * 2, rationale: "Uses the full peak-to-peak shift $2\\Delta\\lambda$ instead of the maximum shift from rest." },
      { value: numQ(q, "orbitalSpeedKmS") * 0.5, rationale: "Halves the single-sided wavelength shift." },
    ],
    workedSolution: (_q, ans) =>
      `From $\\frac{\\Delta\\lambda}{\\lambda} = \\frac{v}{c}$, $v = \\frac{0.220}{656.3} \\times 3.00 \\times 10^8 = 1.01 \\times 10^5\\text{ m s}^{-1} = ${ans}$.`,
    planSummary: "Compute circular orbital speed of a spectroscopic binary star from Doppler shift",
  });

  pushCalcMcq(ctx, {
    slug: "bbin-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "spectroscopic-binary",
      restWavelengthNm: 486.1,
      maxDeltaLambdaNm: 0.18,
      orbitalPeriodDays: 6.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 120,
      neutronStarMassSolar: 1.5,
      neutronStarRadiusKm: 11.0,
    },
    hiddenQuantities: ["orbitalRadiusM"],
    requiredGivens: [
      { name: "restWavelengthNm", value: 486.1, unit: "nm", source: "either" },
      { name: "maxDeltaLambdaNm", value: 0.18, unit: "nm", source: "either" },
      { name: "orbitalPeriodDays", value: 6.0, unit: "days", source: "stem" },
    ],
    targetQuantityKey: "orbitalRadiusM",
    unit: "m",
    stem: "One star in an edge-on circular spectroscopic binary orbits with period $6.00\\text{ days}$ ($1\\text{ day} = 86\\,400\\text{ s}$). Its $\\text{H}\\beta$ line at $486.1\\text{ nm}$ exhibits a maximum Doppler shift of $0.180\\text{ nm}$. Calculate its orbital radius about the common centre of mass.",
    distractors: (q) => [
      { value: numQ(q, "orbitalRadiusM") * 2 * Math.PI, rationale: "Computes the orbital circumference $vT$ without dividing by $2\\pi$." },
      { value: numQ(q, "orbitalRadiusM") / 86400, rationale: "Forgets to convert orbital period from days to seconds." },
      { value: numQ(q, "orbitalRadiusM") * 2, rationale: "Reports orbital diameter instead of radius." },
    ],
    workedSolution: (q, ans) =>
      `Orbital speed $v = \\frac{0.180}{486.1} \\times 3.00 \\times 10^8 = ${fmtTex(numQ(q, "orbitalSpeedMs"))}\\text{ m s}^{-1}$. Then $r = \\frac{vT}{2\\pi} = \\frac{${fmtTex(numQ(q, "orbitalSpeedMs"))} \\times 6.00 \\times 86\\,400}{2\\pi} = ${ans}$.`,
    planSummary: "Determine binary star orbital radius from Doppler shift and orbital period",
  });

  pushCalcMcq(ctx, {
    slug: "bbin-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "spectroscopic-binary",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.2,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 180,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    hiddenQuantities: ["radioDeltaFreqKHz"],
    requiredGivens: [
      { name: "radioFreqMHz", value: 1420, unit: "MHz", source: "stem" },
      { name: "radialSpeedKmS", value: 180, unit: "km s⁻¹", source: "stem" },
    ],
    targetQuantityKey: "radioDeltaFreqKHz",
    unit: "kHz",
    stem: "A radio telescope monitors the $1420\\text{ MHz}$ neutral-hydrogen emission line from a gas cloud moving radially at $180\\text{ km s}^{-1}$ relative to Earth. Using $\\frac{\\Delta f}{f} = \\frac{v}{c}$, calculate the magnitude of the frequency shift $\\Delta f$ in kHz.",
    distractors: (q) => [
      { value: numQ(q, "radioDeltaFreqKHz") * 2, rationale: "Doubles the Doppler shift by applying both approach and recession." },
      { value: numQ(q, "radioDeltaFreqKHz") * 10, rationale: "Misplaces a power of ten when converting $\\text{km s}^{-1}$ to $\\text{m s}^{-1}$." },
      { value: numQ(q, "radioDeltaFreqKHz") * 0.5, rationale: "Applies an erroneous factor of one half." },
    ],
    workedSolution: (_q, ans) =>
      `$\\Delta f = \\frac{v}{c} f = \\frac{1.80 \\times 10^5}{3.00 \\times 10^8} \\times 1420 \\times 10^3\\text{ kHz} = ${ans}$.`,
    planSummary: "Calculate radio-astronomy Doppler frequency shift for neutral hydrogen emission",
  });

  pushCalcMcq(ctx, {
    slug: "bbin-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "neutron-star-grb",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 100,
      neutronStarMassSolar: 1.5,
      neutronStarRadiusKm: 12.0,
    },
    hiddenQuantities: ["neutronStarDensityKgM3"],
    requiredGivens: [
      { name: "neutronStarMassSolar", value: 1.5, source: "stem" },
      { name: "neutronStarRadiusKm", value: 12.0, unit: "km", source: "stem" },
    ],
    targetQuantityKey: "neutronStarDensityKgM3",
    unit: "kg m⁻³",
    stem: "A newly formed neutron star has a mass of $1.50 M_{\\odot}$ ($M_{\\odot} = 1.99 \\times 10^{30}\\text{ kg}$) compressed into a sphere of radius $12.0\\text{ km}$. Calculate its mean density.",
    distractors: (q) => [
      { value: numQ(q, "neutronStarDensityKgM3") / 3, rationale: "Uses $4\\pi R^3$ instead of $\\frac{4}{3}\\pi R^3$ for spherical volume." },
      { value: numQ(q, "neutronStarDensityKgM3") * 1e9, rationale: "Forgets to convert radius from kilometres to metres before cubing." },
      { value: (1.5 * ALEVEL_OG_SOLAR_MASS_KG) / (4 * Math.PI * (12e3) ** 2), rationale: "Divides mass by surface area $4\\pi R^2$ instead of volume." },
    ],
    workedSolution: (_q, ans) =>
      `$M = 1.50 \\times 1.99 \\times 10^{30} = 2.99 \\times 10^{30}\\text{ kg}$, $V = \\frac{4}{3}\\pi (1.20 \\times 10^4)^3 = 7.24 \\times 10^{12}\\text{ m}^3$. Thus $\\rho = M / V = ${ans}$, comparable to nuclear density.`,
    planSummary: "Compute nuclear-scale mean density of a compact neutron star",
  });

  pushCalcMcq(ctx, {
    slug: "bbin-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "cmbr-bigbang",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 100,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    hiddenQuantities: ["cmbrPeakWavelengthMm"],
    requiredGivens: [],
    targetQuantityKey: "cmbrPeakWavelengthMm",
    unit: "mm",
    stem: "The Cosmological Microwave Background Radiation (CMBR) closely matches a black-body spectrum at temperature $2.70\\text{ K}$. Using Wien's law ($\\alpha = 2.90 \\times 10^{-3}\\text{ m K}$), calculate the peak wavelength of the CMBR in millimetres.",
    distractors: () => [
      { value: (2.9e-3 * 2.7) * 1e3, rationale: "Multiplies $\\alpha$ by $2.70\\text{ K}$ instead of dividing." },
      { value: (2.9e-3 / 2.7), rationale: "Leaves the wavelength in metres instead of converting to millimetres." },
      { value: (2.9e-3 / 270) * 1e3, rationale: "Misreads $2.70\\text{ K}$ as $270\\text{ K}$." },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}\\text{ m K}}{2.70\\text{ K}} = 1.07 \\times 10^{-3}\\text{ m} = ${ans}$ (microwave region).`,
    planSummary: "Calculate peak microwave wavelength of the cosmological microwave background",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "bbin-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "ir-xray-telescopes",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 90,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    targetQuantityKey: "irXrayTelescopePrinciple",
    stem: "How do the design and siting of infrared (I-R) and X-ray telescopes differ from ground-based visible reflectors?",
    correctOption: (a) =>
      `Astronomical ${a} because Earth's atmosphere absorbs X-rays and water vapour absorbs I-R.`,
    distractors: [
      { text: "Infrared telescopes use wide wire-mesh dishes at sea level while X-ray telescopes use thick glass refracting lenses.", rationale: "Wire mesh is for radio wavelengths, and thick glass absorbs X-rays completely." },
      { text: "X-ray telescopes work best on low humid plains using parabolic silver mirrors at normal incidence.", rationale: "High-energy X-rays penetrate normal-incidence mirrors and are completely absorbed by the atmosphere." },
      { text: "Infrared telescopes must be heated above 1000 K to emit reference radiation while X-ray scopes use plastic lenses.", rationale: "I-R telescopes must be cooled cryogenically so their own thermal I-R glow does not swamp faint targets." },
    ],
    workedSolution: (a) =>
      `Observing outside the optical window requires specialist engineering: ${a}.`,
    planSummary: "Contrast design and siting of cooled infrared and grazing-incidence X-ray telescopes",
  });

  pushQualMcq(ctx, {
    slug: "bbin-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "neutron-star-grb",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 90,
      neutronStarMassSolar: 1.8,
      neutronStarRadiusKm: 11.5,
    },
    targetQuantityKey: "neutronGrbPrinciple",
    stem: "Which statement accurately describes the defining properties of neutron stars and gamma-ray bursts (GRBs)?",
    correctOption: (a) =>
      `Compact ${a} releasing energy comparable to the Sun's entire lifetime output in seconds.`,
    distractors: [
      { text: "Neutron stars consist of solid iron at terrestrial rock density and emit GRBs only when planets collide.", rationale: "Neutron stars have nuclear density ($\\sim 10^{17}\\text{ kg m}^{-3}$), and long GRBs stem from supergiant core collapse." },
      { text: "Neutron stars are low-density hydrogen clouds on the main sequence that never rotate.", rationale: "Neutron stars are ultra-dense collapsed cores that spin rapidly as pulsars." },
      { text: "Gamma-ray bursts are weak radio pulses emitted exclusively by white dwarfs in our solar neighbourhood.", rationale: "GRBs are the most luminous electromagnetic bursts observed, occurring at cosmological distances." },
    ],
    workedSolution: (a) =>
      `Following a core-collapse supernova, ${a}.`,
    planSummary: "State defining composition and density of neutron stars and origin of gamma-ray bursts",
  });

  pushQualMcq(ctx, {
    slug: "bbin-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "neutron-star-grb",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 90,
      neutronStarMassSolar: 1.8,
      neutronStarRadiusKm: 11.5,
    },
    targetQuantityKey: "blackHoleEscapePrinciple",
    stem: "What is the defining physical property of a black hole's event horizon (at the Schwarzschild radius $R_{\\text{s}} \\approx 2GM / c^2$)?",
    correctOption: (a) =>
      `The ${a}, so no matter or electromagnetic radiation can escape from inside it.`,
    distractors: [
      { text: "Gravitational field strength drops to zero inside the event horizon so photons drift freely away.", rationale: "Gravity grows even stronger inside the event horizon." },
      { text: "A black hole has zero mass and reflects all incident visible light with 100 percent efficiency.", rationale: "Black holes possess huge mass and trap all incoming radiation." },
      { text: "The escape velocity equals the speed of sound in interstellar hydrogen gas.", rationale: "The defining boundary is where escape velocity reaches the speed of light $c$." },
    ],
    workedSolution: (a) =>
      `Setting $\\frac{1}{2}mv_{\\text{esc}}^2 = \\frac{GMm}{R_{\\text{s}}}$ with $v_{\\text{esc}} = c$ yields $R_{\\text{s}} \\approx 2GM/c^2$: the ${a}.`,
    planSummary: "Define black hole event horizon in terms of escape velocity exceeding c",
  });

  pushQualMcq(ctx, {
    slug: "bbin-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "spectroscopic-binary",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.22,
      orbitalPeriodDays: 4.5,
      radioFreqMHz: 1420,
      radialSpeedKmS: 150,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    targetQuantityKey: "binaryOrbitPrinciple",
    stem: "Two stars orbit their common centre of mass so closely that a telescope cannot resolve them spatially. How does spectroscopy reveal they are a binary system when viewed edge-on?",
    correctOption: (a) =>
      `A ${a} as each star alternately moves toward and away from Earth.`,
    distractors: [
      { text: "Both stars remain permanently blue-shifted by the same constant wavelength regardless of orbital phase.", rationale: "Circular orbital motion reverses each star's radial velocity every half period." },
      { text: "Their spectral classes cycle continuously from O to M every few hours.", rationale: "Surface temperature does not cycle across all spectral classes during an orbit; Doppler shifts move line wavelengths." },
      { text: "No Doppler shift occurs edge-on because orbital velocity is strictly perpendicular to the line of sight.", rationale: "Edge-on (in the orbital plane) gives the MAXIMUM radial velocity component along the line of sight." },
    ],
    workedSolution: (a) =>
      `Viewed in the plane of orbit, a ${a}, allowing orbital speed and radius to be measured.`,
    planSummary: "Explain periodic spectral line splitting in an edge-on spectroscopic binary",
  });

  // 10-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "bbin-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "spectroscopic-binary",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.3,
      orbitalPeriodDays: 8.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 137,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    hiddenQuantities: ["orbitalSpeedKmS", "orbitalRadiusM", "binaryOrbitPrinciple"],
    requiredGivens: [
      { name: "restWavelengthNm", value: 656.3, unit: "nm", source: "either" },
      { name: "maxDeltaLambdaNm", value: 0.3, unit: "nm", source: "either" },
      { name: "orbitalPeriodDays", value: 8.0, unit: "days", source: "stem" },
    ],
    stem: "A spectroscopic binary system is viewed in the plane of its circular orbit. For the brighter star, the $\\text{H}\\alpha$ line (rest wavelength $656.3\\text{ nm}$) oscillates between $656.00\\text{ nm}$ and $656.60\\text{ nm}$ (maximum shift $0.300\\text{ nm}$) with an orbital period of $8.00\\text{ days}$.",
    planSummary: "Analyse spectroscopic binary orbital velocity, radius and Doppler phase variation",
    subpartPlan: [
      "explain why the absorption line wavelength oscillates sinusoidally",
      "calculate the star's orbital speed in km per second",
      "calculate the star's circular orbital radius in metres",
    ],
    build: (q) => {
      const vKmS = fmt3(numQ(q, "orbitalSpeedKmS"), "km s⁻¹");
      const rM = fmt3(numQ(q, "orbitalRadiusM"), "m");
      const binP = strQ(q, "binaryOrbitPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain why the observed $\\text{H}\\alpha$ wavelength shifts alternately shorter and longer over one orbital period.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "binaryOrbitPrinciple",
            expectedAnswer: `A ${binP}: when moving toward Earth the line is blue-shifted ($-\\Delta\\lambda$), and half a period later when receding it is red-shifted ($+\\Delta\\lambda$).`,
            workingSteps: [
              `State ${binP}.`,
              "Connect approaching motion to shorter wavelength and receding motion to longer wavelength.",
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the orbital speed of the star in $\\text{km s}^{-1}$.",
            marks: 2,
            targetQuantityKey: "orbitalSpeedKmS",
            expectedAnswer: vKmS,
            workingSteps: [
              "Apply $v = c (\\Delta\\lambda / \\lambda)$.",
              `Substitute $3.00 \\times 10^8 \\times (0.300 / 656.3) = ${fmtTex(numQ(q, "orbitalSpeedMs"))}\\text{ m s}^{-1} = ${vKmS}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the radius of the star's circular orbit about the centre of mass ($1\\text{ day} = 86\\,400\\text{ s}$).",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "orbitalRadiusM",
            expectedAnswer: rM,
            workingSteps: [
              "Convert $T = 8.00 \\times 86\\,400 = 6.912 \\times 10^5\\text{ s}$.",
              `Apply $r = vT / (2\\pi) = ${rM}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: `Explains ${binP}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: "Correctly links approach to blue-shift and recession to red-shift.", marks: 1 },
          { partId: "b", code: "M1", criterion: "Substitutes into $\\Delta\\lambda / \\lambda = v / c$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct orbital speed ${vKmS}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Converts $8.00\\text{ days}$ to seconds and applies $r = vT/(2\\pi)$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct orbital radius ${rM}.`, marks: 1 },
        ],
        workedSolution: `(a) ${binP}. (b) $v = 3.00 \\times 10^8 \\times (0.300 / 656.3) = ${vKmS}$. (c) $r = vT/(2\\pi) = ${rM}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "bbin-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "neutron-star-grb",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 100,
      neutronStarMassSolar: 1.8,
      neutronStarRadiusKm: 11.0,
    },
    hiddenQuantities: [
      "neutronStarDensityKgM3",
      "schwarzschildRadiusKm",
      "irXrayTelescopePrinciple",
    ],
    requiredGivens: [
      { name: "neutronStarMassSolar", value: 1.8, source: "stem" },
      { name: "neutronStarRadiusKm", value: 11.0, unit: "km", source: "stem" },
    ],
    stem: "Space-based X-ray and gamma-ray observatories detect a compact neutron star of mass $1.80 M_{\\odot}$ ($M_{\\odot} = 1.99 \\times 10^{30}\\text{ kg}$) and radius $11.0\\text{ km}$ at the heart of a supernova remnant.",
    planSummary: "Evaluate neutron star density, Schwarzschild radius comparison and X-ray space telescope optics",
    subpartPlan: [
      "calculate mean density of the neutron star",
      "calculate Schwarzschild radius for this mass and comment on why it is not a black hole",
      "explain why X-ray telescopes must orbit in space and use grazing-incidence mirrors",
    ],
    build: (q) => {
      const rho = fmt3(numQ(q, "neutronStarDensityKgM3"), "kg m⁻³");
      const rs = fmt3(numQ(q, "schwarzschildRadiusKm"), "km");
      const irx = strQ(q, "irXrayTelescopePrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the mean density of this neutron star.",
            marks: 2,
            targetQuantityKey: "neutronStarDensityKgM3",
            expectedAnswer: rho,
            workingSteps: [
              `Compute $M = 1.80 \\times 1.99 \\times 10^{30} = ${fmtTex(1.8 * ALEVEL_OG_SOLAR_MASS_KG)}\\text{ kg}$ and $V = \\frac{4}{3}\\pi (1.10 \\times 10^4)^3$.`,
              `Divide $M / V = ${rho}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the Schwarzschild radius $R_{\\text{s}} \\approx 2GM/c^2$ for this mass in km and explain why the star is not a black hole.",
            marks: 2,
            targetQuantityKey: "schwarzschildRadiusKm",
            expectedAnswer: `${rs}; because the physical radius (11.0 km) exceeds $R_{\\text{s}}$, light can still escape from its surface.`,
            workingSteps: [
              `Evaluate $R_{\\text{s}} = \\frac{2 \\times 6.67 \\times 10^{-11} \\times ${fmtTex(1.8 * ALEVEL_OG_SOLAR_MASS_KG)}}{(3.00 \\times 10^8)^2} = ${rs}$.`,
              "Compare $11.0\\text{ km} > R_{\\text{s}}$ to conclude it is not a black hole.",
            ],
          },
          {
            partId: "c",
            prompt: "Explain why X-ray and infrared telescopes require specialist optics and siting compared with optical telescopes.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "irXrayTelescopePrinciple",
            expectedAnswer: `Specialist ${irx} because X-rays penetrate normal-incidence mirrors and are absorbed by Earth's atmosphere.`,
            workingSteps: [
              `State ${irx}.`,
              "Explain atmospheric absorption and shallow grazing reflection preventing X-ray penetration.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $\\rho = M / (\\frac{4}{3}\\pi R^3)$ in SI units.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct mean density ${rho}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct Schwarzschild radius ${rs}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes physical radius $11.0\\text{ km} > R_{\\text{s}}$, so escape velocity $< c$.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${irx}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes atmospheric absorption of X-rays and water-vapour absorption/thermal noise for I-R.", marks: 1 },
        ],
        workedSolution: `(a) $\\rho = ${rho}$. (b) $R_{\\text{s}} = ${rs} < 11.0\\text{ km}$, so it is not a black hole. (c) ${irx}.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (AQA 3.9.3.2 Big Bang Theory Evidence — CMBR & H/He relative abundance!)
  pushSixMarkLor(ctx, {
    slug: "bbin-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "cmbr-bigbang",
      restWavelengthNm: 656.3,
      maxDeltaLambdaNm: 0.15,
      orbitalPeriodDays: 5.0,
      radioFreqMHz: 1420,
      radialSpeedKmS: 100,
      neutronStarMassSolar: 1.4,
      neutronStarRadiusKm: 12.0,
    },
    targetQuantityKey: "bigBangLorSummary",
    stem: "The Big Bang model proposes that the Universe began from an extremely hot, dense state and has been expanding and cooling ever since.",
    prompt: "Explain how observations of the Cosmological Microwave Background Radiation (CMBR) and the relative primordial abundance of hydrogen and helium provide compelling qualitative evidence for the Big Bang theory.",
    expectedAnswer: (anchor) =>
      `Two independent pillars support the Big Bang model: ${anchor}. High-energy short-wavelength gamma radiation filling the hot early Universe has been cosmologically redshifted by the expansion of space into uniform, isotropic 2.7 K black-body microwaves arriving from every direction. Meanwhile, during the brief hot early era, protons and neutrons fused into helium nuclei until expansion cooled the Universe below fusion temperatures, locking in roughly 75% hydrogen and 25% helium by mass (a 3:1 mass ratio) that stellar fusion alone cannot account for.`,
    workingSteps: [
      "Identify CMBR as isotropic black-body microwave radiation at ~2.7 K arriving uniformly from all directions in space.",
      "Explain CMBR origin: high-energy short-wavelength radiation from the hot dense early Universe stretched (cosmologically redshifted) to microwaves as space expanded and cooled.",
      "State the observed primordial element abundance: approximately 75% hydrogen and 25% helium by mass (~3:1 mass ratio / ~12:1 nuclear ratio).",
      "Explain why early fusion produced this ratio: temperatures were initially high enough for hydrogen fusion into helium, then expansion rapidly cooled the Universe halting further fusion into heavier elements.",
      "Note that fusion inside stars over the age of the Universe cannot produce nearly as much helium as observed, reinforcing Big Bang nucleosynthesis alongside Hubble's recession law.",
    ],
    criteriaSix: [
      "L1: Identifies Cosmological Microwave Background Radiation (CMBR) as uniform/isotropic microwave radiation detected from all directions in the sky.",
      "L1: States the observed primordial elemental composition is roughly 75% hydrogen and 25% helium by mass (about 3:1 by mass).",
      "L2: Explains that CMBR corresponds to a ~2.7 K black-body spectrum originating as high-energy short-wavelength radiation in the hot, dense early Universe.",
      "L2: Explains that expansion of space stretched (cosmologically redshifted) the radiation's wavelength into the microwave region as the Universe cooled.",
      "L3: Explains that during a brief hot early phase nuclear fusion converted protons/neutrons into helium before rapid expansion cooled the Universe too far for further fusion.",
      "L3: Links both observations to the Big Bang: stellar fusion alone cannot explain the high universal helium fraction, and uniform CMBR + Hubble expansion confirm an expanding hot origin.",
    ],
    workedSolution: (anchor) =>
      `The Big Bang model is strongly supported by ${anchor}. Isotropic $2.7\\text{ K}$ black-body microwaves represent primordial high-energy photons stretched by expanding space as the Universe cooled. Furthermore, the observed $\\approx 75\\%$ hydrogen and $\\approx 25\\%$ helium mass ratio reflects brief primordial fusion halted by rapid cooling—far more helium than stars alone could have synthesised.`,
    planSummary: "Extended level-of-response account of Big Bang evidence from CMBR and primordial H and He abundance",
  });
}

/* ========================================================================== */
/*  10. al-og-tp-uv-catastrophe-planck (12 items — Option 3.12.2.1, .2, .4)   */
/* ========================================================================== */

function addTpUvPlanckItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-tp-uv-catastrophe-planck";
  const sub: OptionSubtopicId = "alevel-3-12-turning-points";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const conceptId = "turning-points-uv-catastrophe-planck-light";

  // 1-4: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "uvp-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4500,
      photonFreqHz: 1.0e15,
      workFunctionEv: 2.3,
    },
    hiddenQuantities: ["photonEnergyEv"],
    requiredGivens: [
      { name: "photonFreqHz", value: 1.0e15, unit: "Hz", source: "stem" },
    ],
    targetQuantityKey: "photonEnergyEv",
    unit: "eV",
    stem: "According to Planck's quantum hypothesis ($E = hf$), calculate the energy in electron-volts of a single ultraviolet radiation quantum of frequency $1.00 \\times 10^{15}\\text{ Hz}$ ($h = 6.63 \\times 10^{-34}\\text{ J s}$, $e = 1.60 \\times 10^{-19}\\text{ C}$).",
    distractors: (q) => [
      { value: numQ(q, "photonEnergyJ"), rationale: "Leaves the quantum energy in joules instead of converting to electron-volts." },
      { value: numQ(q, "photonEnergyEv") * 2, rationale: "Applies an erroneous factor of two." },
      { value: 1.6e-19 / (6.63e-34 * 1.0e15), rationale: "Inverts the eV conversion fraction $e / (hf)$." },
    ],
    workedSolution: (q, ans) =>
      `$E = hf = 6.63 \\times 10^{-34} \\times 1.00 \\times 10^{15} = ${fmtTex(numQ(q, "photonEnergyJ"))}\\text{ J}$. Dividing by $1.60 \\times 10^{-19}\\text{ J eV}^{-1}$ gives ${ans}.`,
    planSummary: "Compute Planck quantum energy in electron-volts for ultraviolet radiation",
  });

  pushCalcMcq(ctx, {
    slug: "uvp-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4800,
      photonFreqHz: 1.2e15,
      workFunctionEv: 3.2,
    },
    hiddenQuantities: ["thresholdFreqHz"],
    requiredGivens: [
      { name: "workFunctionEv", value: 3.2, unit: "eV", source: "stem" },
    ],
    targetQuantityKey: "thresholdFreqHz",
    unit: "Hz",
    stem: "Einstein's photoelectric equation explains the existence of a sharp threshold frequency $f_0 = \\phi / h$ below which no electrons are emitted regardless of intensity. Calculate $f_0$ for a clean metal surface of work function $\\phi = 3.20\\text{ eV}$.",
    distractors: (q) => [
      { value: 3.2 / 6.63e-34, rationale: "Forgets to convert the work function from electron-volts to joules." },
      { value: numQ(q, "thresholdFreqHz") * 2, rationale: "Doubles the threshold frequency erroneously." },
      { value: numQ(q, "thresholdFreqHz") * 0.5, rationale: "Halves the threshold frequency erroneously." },
    ],
    workedSolution: (q, ans) =>
      `Convert $\\phi = 3.20 \\times 1.60 \\times 10^{-19} = ${fmtTex(numQ(q, "workFunctionJ"))}\\text{ J}$. Then $f_0 = \\frac{\\phi}{h} = \\frac{${fmtTex(numQ(q, "workFunctionJ"))}}{6.63 \\times 10^{-34}} = ${ans}$.`,
    planSummary: "Calculate photoelectric threshold frequency from metallic work function",
  });

  pushCalcMcq(ctx, {
    slug: "uvp-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 5000,
      photonFreqHz: 1.25e15,
      workFunctionEv: 2.3,
    },
    hiddenQuantities: ["maxKeEv"],
    requiredGivens: [
      { name: "photonFreqHz", value: 1.25e15, unit: "Hz", source: "stem" },
      { name: "workFunctionEv", value: 2.3, unit: "eV", source: "stem" },
    ],
    targetQuantityKey: "maxKeEv",
    unit: "eV",
    stem: "Monochromatic ultraviolet light of frequency $1.25 \\times 10^{15}\\text{ Hz}$ illuminates a sodium surface of work function $2.30\\text{ eV}$. Using Einstein's photon equation $hf = \\phi + E_{\\text{k(max)}}$, calculate the maximum photoelectron kinetic energy in eV.",
    distractors: (q) => [
      { value: numQ(q, "photonEnergyEv"), rationale: "Reports total incident photon energy without subtracting the work function." },
      { value: numQ(q, "photonEnergyEv") + 2.3, rationale: "Adds the work function to $hf$ instead of subtracting it." },
      { value: numQ(q, "maxKeJ"), rationale: "Leaves the kinetic energy in joules instead of electron-volts." },
    ],
    workedSolution: (q, ans) =>
      `Photon energy $hf = \\frac{6.63 \\times 10^{-34} \\times 1.25 \\times 10^{15}}{1.60 \\times 10^{-19}} = ${fmtTex(numQ(q, "photonEnergyEv"))}\\text{ eV}$. Hence $E_{\\text{k(max)}} = ${fmtTex(numQ(q, "photonEnergyEv"))} - 2.30 = ${ans}$.`,
    planSummary: "Compute maximum photoelectron kinetic energy from Einstein photoelectric equation",
  });

  pushCalcMcq(ctx, {
    slug: "uvp-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 5800,
      photonFreqHz: 1.0e15,
      workFunctionEv: 2.5,
    },
    hiddenQuantities: ["peakWavelengthNm"],
    requiredGivens: [
      { name: "blackBodyTempK", value: 5800, unit: "K", source: "either" },
    ],
    targetQuantityKey: "peakWavelengthNm",
    unit: "nm",
    stem: "Unlike the diverging classical Rayleigh–Jeans curve, Planck's black-body distribution for a cavity at $5800\\text{ K}$ has a finite peak obeying $\\lambda_{\\max} T = 2.90 \\times 10^{-3}\\text{ m K}$. Calculate $\\lambda_{\\max}$ in nanometres.",
    distractors: () => [
      { value: (2.9e-3 / 5800) * 1e6, rationale: "Converts to micrometres instead of nanometres." },
      { value: (2.9e-3 / 2900) * 1e9, rationale: "Uses half the cavity temperature." },
      { value: (2.9e-3 / 5800) * 1e9 * 0.5, rationale: "Halves the peak wavelength erroneously." },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}}{5800} = 5.00 \\times 10^{-7}\\text{ m} = ${ans}$.`,
    planSummary: "Determine peak black-body emission wavelength on Planck curve",
  });

  // 5-8: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "uvp-qual-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4500,
      photonFreqHz: 1.0e15,
      workFunctionEv: 2.3,
    },
    targetQuantityKey: "uvCatastrophePrinciple",
    stem: "In the late nineteenth century, what was the 'ultraviolet catastrophe' that challenged classical wave physics?",
    correctOption: (a) =>
      `The failure in which ${a}, contradicting experimental black-body curves that fall to zero at short wavelengths.`,
    distractors: [
      { text: "The prediction that hot objects could emit only radio waves and never emit visible or ultraviolet light.", rationale: "Classical theory predicted too MUCH (infinite) UV radiation, not zero UV radiation." },
      { text: "The observation that ultraviolet light travels slower in a vacuum than red light.", rationale: "All electromagnetic waves travel at $c$ in free space." },
      { text: "The disappearance of interference fringes whenever ultraviolet light passed through Young's double slits.", rationale: "Ultraviolet waves still diffract and interfere normally." },
    ],
    workedSolution: (a) =>
      `Equipartition of continuous classical wave energy gave $I \\propto \\lambda^{-4}$, meaning ${a}.`,
    planSummary: "Define the classical ultraviolet catastrophe in black-body radiation",
  });

  pushQualMcq(ctx, {
    slug: "uvp-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4500,
      photonFreqHz: 1.0e15,
      workFunctionEv: 2.3,
    },
    targetQuantityKey: "planckQuantaPrinciple",
    stem: "How did Max Planck resolve the ultraviolet catastrophe in 1900 so that theoretical black-body curves matched experiment across all wavelengths?",
    correctOption: (a) =>
      `By breaking with continuous classical energy: ${a} because high-frequency oscillators rarely receive a full quantum.`,
    distractors: [
      { text: "Planck assumed ultraviolet light is completely absorbed by the luminiferous ether before leaving the cavity.", rationale: "Planck introduced quantised oscillator energy packets $E = hf$, not ether absorption." },
      { text: "Planck replaced Maxwell's equations with Newton's corpuscular theory of gravity inside the furnace.", rationale: "Gravity does not govern thermal cavity radiation." },
      { text: "Planck assumed cavity walls could only oscillate at wavelengths longer than 1 mm.", rationale: "High-frequency modes exist geometrically but are suppressed probabilistically because $hf \\gg kT$." },
    ],
    workedSolution: (a) =>
      `Because thermal energy $kT$ is unlikely to excite a large discrete packet $hf$ at short wavelengths, ${a}.`,
    planSummary: "Explain how Planck's quantum hypothesis resolved the ultraviolet catastrophe",
  });

  pushQualMcq(ctx, {
    slug: "uvp-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "newton-huygens-young",
      blackBodyTempK: 5500,
      photonFreqHz: 1.2e15,
      workFunctionEv: 3.1,
    },
    targetQuantityKey: "newtonPreferredReason",
    stem: "In the seventeenth and eighteenth centuries, why was Newton's corpuscular theory of light preferred over Huygens' wave theory for over a century?",
    correctOption: (a) =>
      `Because ${a}, and no experiment could yet measure the speed of light inside glass or water.`,
    distractors: [
      { text: "Because Foucault had already measured light travelling faster in glass than in air in 1690.", rationale: "Foucault's 1850 measurement actually showed light travels SLOWER in water, refuting Newton." },
      { text: "Because Huygens' wave theory could not explain straight-line reflection off plane mirrors.", rationale: "Huygens' wavelet principle explained both reflection and refraction cleanly." },
      { text: "Because Young's double-slit fringes directly confirmed Newton's corpuscles in 1704.", rationale: "Young's 1801 double-slit experiment contradicted corpuscles and supported waves." },
    ],
    workedSolution: (a) =>
      `Historically, ${a}, delaying acceptance of wave theory until after Young (1801) and Foucault (1850).`,
    planSummary: "Explain historical reasons why Newton's corpuscular theory was initially preferred",
  });

  pushQualMcq(ctx, {
    slug: "uvp-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "newton-huygens-young",
      blackBodyTempK: 5500,
      photonFreqHz: 1.2e15,
      workFunctionEv: 3.1,
    },
    targetQuantityKey: "youngSlitsSignificance",
    stem: "Why was Thomas Young's double-slit experiment (1801) a decisive blow against Newton's corpuscular theory of light?",
    correctOption: (a) =>
      `Because ${a}, which would only produce two bright patches opposite the slits.`,
    distractors: [
      { text: "Because corpuscles always bend away from the normal when passing through two narrow slits.", rationale: "Corpuscles travelling straight through two slits would form two bright lines, not alternating dark/bright fringes." },
      { text: "Because Young measured the exact speed of light in water to be 2.25 × 10⁸ m s⁻¹.", rationale: "Foucault measured the speed of light in water in 1850; Young demonstrated interference fringes." },
      { text: "Because Young proved that light emits electrons from zinc only above a threshold frequency.", rationale: "Photoelectricity was investigated by Hertz, Lenard, and Einstein a century later." },
    ],
    workedSolution: (a) =>
      `Two streams of classical particles cannot cancel each other to produce darkness: ${a}.`,
    planSummary: "Explain significance of Young's double-slit fringes in establishing wave theory",
  });

  // 9-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "uvp-str-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4200,
      photonFreqHz: 1.4e15,
      workFunctionEv: 4.3,
    },
    hiddenQuantities: ["photonEnergyEv", "maxKeEv", "einsteinPhotoelectricSignificance"],
    requiredGivens: [
      { name: "photonFreqHz", value: 1.4e15, unit: "Hz", source: "stem" },
      { name: "workFunctionEv", value: 4.3, unit: "eV", source: "stem" },
    ],
    stem: "Ultraviolet radiation of frequency $1.40 \\times 10^{15}\\text{ Hz}$ falls on a clean zinc plate of work function $4.30\\text{ eV}$ in a vacuum photocell.",
    planSummary: "Calculate UV photon energy and photoelectron kinetic energy and explain Einstein's paradigm shift",
    subpartPlan: [
      "calculate incident photon energy in eV",
      "calculate maximum kinetic energy of emitted photoelectrons in eV",
      "explain the historical significance of Einstein's explanation for the nature of EM radiation",
    ],
    build: (q) => {
      const ePh = fmt3(numQ(q, "photonEnergyEv"), "eV");
      const ke = fmt3(numQ(q, "maxKeEv"), "eV");
      const ein = strQ(q, "einsteinPhotoelectricSignificance");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the energy of each incident UV photon in eV.",
            marks: 2,
            targetQuantityKey: "photonEnergyEv",
            expectedAnswer: ePh,
            workingSteps: [
              "Evaluate $E = hf = 6.63 \\times 10^{-34} \\times 1.40 \\times 10^{15} = 9.28 \\times 10^{-19}\\text{ J}$.",
              `Divide by $1.60 \\times 10^{-19}\\text{ J eV}^{-1}$ to obtain ${ePh}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the maximum kinetic energy of emitted photoelectrons in eV.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "maxKeEv",
            expectedAnswer: ke,
            workingSteps: [`Subtract work function: ${ePh} $- 4.30\\text{ eV} = $ ${ke}.`],
          },
          {
            partId: "c",
            prompt: "Explain why classical wave theory failed to account for photoelectricity and state the significance of Einstein's explanation.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "einsteinPhotoelectricSignificance",
            expectedAnswer: `Wave theory predicted any frequency could eventually free electrons given enough time and that intensity would raise maximum kinetic energy; instead ${ein}, establishing wave–particle duality of electromagnetic radiation.`,
            workingSteps: [
              "Wave theory wrongly predicted no threshold frequency and an intensity-dependent $E_{\\text{k(max)}}$ or time delay.",
              `State ${ein}.`,
              "Conclude EM radiation exhibits particle-like photon behaviour as well as wave interference.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $E = hf / e$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct photon energy ${ePh}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct maximum kinetic energy ${ke}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Explains classical wave failure on threshold frequency or instantaneous emission.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${ein}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States significance: light/EM radiation has quantised particle-like nature (wave–particle duality).", marks: 1 },
        ],
        workedSolution: `(a) $hf / e = ${ePh}$. (b) $E_{\\text{k(max)}} = ${ePh} - 4.30\\text{ eV} = ${ke}$. (c) ${ein}, overturning purely classical wave physics.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "uvp-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind,
      mode: "newton-huygens-young",
      blackBodyTempK: 5500,
      photonFreqHz: 1.2e15,
      workFunctionEv: 3.1,
    },
    hiddenQuantities: ["youngSlitsSignificance", "newtonPreferredReason"],
    requiredGivens: [],
    stem: "The debate between Newton's corpuscular theory and Huygens' wave theory of light shaped optics for more than 150 years before Thomas Young performed his double-slit experiment.",
    planSummary: "Explain Young's fringes qualitatively, Newton's preference and delayed acceptance of wave theory",
    subpartPlan: [
      "explain in general terms how Young's double slits produce alternating bright and dark fringes",
      "state two reasons why Newton's theory was preferred over Huygens' theory originally",
      "explain why acceptance of Huygens' wave theory remained delayed even after Young's double-slit experiment",
    ],
    build: (q) => {
      const yng = strQ(q, "youngSlitsSignificance");
      const nwt = strQ(q, "newtonPreferredReason");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain in general terms how coherent light passing through Young's double slits produces alternating bright and dark fringes on a screen.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "youngSlitsSignificance",
            expectedAnswer: `${yng}: where waves from the two slits arrive in phase (whole-wavelength path difference) constructive interference forms a bright fringe, and where they arrive in antiphase (odd half-wavelength path difference) destructive interference forms a dark fringe.`,
            workingSteps: [
              `State ${yng}.`,
              "Link in-phase constructive superposition to bright fringes and antiphase destructive superposition to dark fringes.",
            ],
          },
          {
            partId: "b",
            prompt: "Give two reasons why Newton's corpuscular theory was widely preferred over Huygens' wave theory during the eighteenth century.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "newtonPreferredReason",
            expectedAnswer: `${nwt}, whereas waves were expected to bend noticeably around everyday obstacles.`,
            workingSteps: [
              `State ${nwt}.`,
              "Note Newton's scientific prestige and straight-line shadow propagation.",
            ],
          },
          {
            partId: "c",
            prompt: "Explain why full acceptance of Huygens' wave theory was delayed until the mid-nineteenth century despite Young's 1801 fringes.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Newton's authority remained dominant and longitudinal-wave models struggled to explain polarisation until Fresnel developed transverse wave theory and Foucault (1850) directly measured light travelling slower in water than in air.",
            workingSteps: [
              "Note continuing reverence for Newton and scepticism of Young's apparatus/longitudinal wave assumptions.",
              "Note decisive confirmation arrived only when Foucault measured $v_{\\text{water}} < v_{\\text{air}}$ (opposite to Newton's refraction prediction).",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: `Explains ${yng}.`, marks: 1 },
          { partId: "a", code: "B1", criterion: "Correctly connects constructive interference to bright fringes and destructive interference to dark fringes.", marks: 1 },
          { partId: "b", code: "B1", criterion: `States ${nwt}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes inability at the time to measure light's speed inside glass or water.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Cites Newton's lasting prestige or early difficulty explaining polarisation.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Cites Foucault's 1850 measurement showing light travels slower in water than in air.", marks: 1 },
        ],
        workedSolution: `(a) ${yng}: constructive superposition yields bright fringes and destructive superposition yields dark fringes. (b) ${nwt}. (c) Full acceptance waited for transverse wave theory and Foucault's 1850 measurement confirming $v_{\\text{water}} < v_{\\text{air}}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "uvp-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 3625,
      photonFreqHz: 9.0e14,
      workFunctionEv: 2.1,
    },
    hiddenQuantities: ["peakWavelengthNm", "thresholdFreqHz", "planckQuantaPrinciple"],
    requiredGivens: [
      { name: "blackBodyTempK", value: 3625, unit: "K", source: "either" },
      { name: "workFunctionEv", value: 2.1, unit: "eV", source: "stem" },
    ],
    stem: "A black-body furnace maintained at $3625\\text{ K}$ radiates energy whose spectrum matches Planck's formula. Elsewhere in the laboratory, a caesium photocathode has a work function of $2.10\\text{ eV}$.",
    planSummary: "Link Planck black-body peak wavelength to threshold frequency and quantised emission",
    subpartPlan: [
      "calculate peak wavelength of the black-body furnace",
      "calculate threshold frequency of the caesium surface",
      "explain how Planck's quantisation suppresses short-wavelength black-body intensity",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "peakWavelengthNm"), "nm");
      const f0 = fmt3(numQ(q, "thresholdFreqHz"), "Hz");
      const pl = strQ(q, "planckQuantaPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak wavelength $\\lambda_{\\max}$ of the $3625\\text{ K}$ black body in nanometres.",
            marks: 1,
            targetQuantityKey: "peakWavelengthNm",
            expectedAnswer: lam,
            workingSteps: [`$\\lambda_{\\max} = 2.90 \\times 10^{-3} / 3625 = ${lam}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the threshold frequency $f_0$ of the caesium photocathode ($\\phi = 2.10\\text{ eV}$).",
            marks: 2,
            targetQuantityKey: "thresholdFreqHz",
            expectedAnswer: f0,
            workingSteps: [
              "Convert $\\phi = 2.10 \\times 1.60 \\times 10^{-19} = 3.36 \\times 10^{-19}\\text{ J}$.",
              `Divide by $6.63 \\times 10^{-34}\\text{ J s}$ to obtain ${f0}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain why Planck's hypothesis causes the intensity of black-body radiation to fall toward zero at short UV wavelengths.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "planckQuantaPrinciple",
            expectedAnswer: `${pl}: at short wavelengths the minimum quantum energy $hf$ is much larger than typical thermal energies $kT$, so very few oscillators can emit UV photons.`,
            workingSteps: [
              `State ${pl}.`,
              "Explain high-frequency oscillators require huge single quanta $hf \\gg kT$, suppressing emission.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct peak wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts $2.10\\text{ eV}$ to joules and divides by $h$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct threshold frequency ${f0}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${pl}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links large quantum size $hf \\gg kT$ to negligible probability of UV excitation.", marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\max} = ${lam}$. (b) $f_0 = (2.10 \\times 1.60 \\times 10^{-19})/6.63 \\times 10^{-34} = ${f0}$. (c) ${pl}.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (AQA 3.12.2.4 UV catastrophe, Planck quanta & Einstein photoelectricity)
  pushSixMarkLor(ctx, {
    slug: "uvp-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "uv-catastrophe",
      blackBodyTempK: 4500,
      photonFreqHz: 1.0e15,
      workFunctionEv: 2.3,
    },
    targetQuantityKey: "uvPlanckLorSummary",
    stem: "Around 1900, two major experimental anomalies—the black-body radiation spectrum and the photoelectric effect—exposed fundamental breakdowns in classical wave physics.",
    prompt: "Explain the ultraviolet catastrophe and how Max Planck's quantum hypothesis resolved it, then explain why classical wave theory failed to account for photoelectricity and the significance of Albert Einstein's photon explanation.",
    expectedAnswer: (anchor) =>
      `The birth of quantum physics links ${anchor}. Classical Rayleigh–Jeans theory assumed continuous thermal wave energy and predicted intensity diverging to infinity in the ultraviolet, contradicting observed black-body curves that peak and drop to zero at short wavelengths. Planck resolved this by quantising oscillator energies in discrete packets $E = hf$, making high-frequency UV emission improbable. Classical wave theory likewise failed to explain photoelectric threshold frequency, instantaneous emission, and intensity-independent maximum kinetic energy; Einstein extended quantisation to light itself as photons interacting one-to-one with electrons ($hf = \\phi + E_{\\text{k(max)}}$), establishing the quantum particle nature of electromagnetic radiation.`,
    workingSteps: [
      "Define the ultraviolet catastrophe: classical continuous-energy equipartition predicted infinite spectral intensity at short UV wavelengths, contradicting experimental curves.",
      "Explain Planck's resolution (1900): oscillators emit/absorb discrete energy quanta E = hf, suppressing high-frequency UV modes because hf >> kT.",
      "State classical wave failures in photoelectricity: predicted any frequency should emit electrons if intense enough (no threshold frequency), expected a time delay at low intensity, and predicted $E_{\\text{k(max)}}$ should rise with intensity.",
      "State Einstein's photon model (1905): EM radiation travels as discrete quanta (photons) of energy $hf$ absorbed one-to-one by surface electrons ($hf = \\phi + E_{\\text{k(max)}}$), explaining threshold frequency $f_0 = \\phi / h$, instant emission, and intensity affecting current only.",
      "Highlight paradigm significance: electromagnetic radiation exhibits particle-like quantised behaviour alongside wave interference (wave–particle duality).",
    ],
    criteriaSix: [
      "L1: Describes the ultraviolet catastrophe: classical wave theory predicted black-body intensity rising toward infinity at short (UV) wavelengths, contradicting observed curves.",
      "L1: States Planck's resolution: radiation energy is emitted/absorbed in discrete packets (quanta) of size $E = hf$.",
      "L2: Explains why Planck's quanta suppress UV divergence: at high frequencies $hf$ is much larger than typical thermal energy, so short-wavelength emission becomes vanishingly unlikely.",
      "L2: Identifies at least two failures of classical wave theory in photoelectricity (existence of threshold frequency $f_0$, instantaneous emission at low intensity, or $E_{\\text{k(max)}}$ independent of intensity).",
      "L3: Explains Einstein's photon mechanism: each single photon of energy $hf$ transfers all its energy one-to-one to one electron, obeying $hf = \\phi + E_{\\text{k(max)}}$ so emission occurs instantaneously only if $hf \\ge \\phi$.",
      "L3: States historical significance: Einstein extended quantisation from matter oscillators to electromagnetic radiation itself, establishing the particle aspect of light (wave–particle duality).",
    ],
    workedSolution: (anchor) =>
      `Modern quantum physics emerged from ${anchor}. Classical black-body theory predicted infinite UV intensity; Planck resolved this with discrete quanta $E = hf$ suppressing high-frequency emission. Einstein then explained photoelectric threshold frequency, instant emission, and intensity-independent $E_{\\text{k(max)}}$ via one-to-one photon absorption ($hf = \\phi + E_{\\text{k(max)}}$), demonstrating the quantised nature of light.`,
    planSummary: "Extended level-of-response synthesis of UV catastrophe, Planck quanta and Einstein photoelectricity",
  });
}

/* ========================================================================== */
/*  11. al-og-tp-discharge-rel-mass (12 items — Option 3.12.1.1 & 3.12.3.5)   */
/* ========================================================================== */

function addTpDischargeRelMassItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-tp-discharge-rel-mass";
  const sub: OptionSubtopicId = "alevel-3-12-turning-points";
  const domain: PhysicsDomainId = "fields";
  const conceptId = "turning-points-discharge-tube-relativistic-mass";

  // 1-5: Quantitative MCQs (exact AQA 0.511 MeV / 0.510999 MeV!)
  pushCalcMcq(ctx, {
    slug: "drm-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "gas-discharge-tube",
      tubeVoltageKv: 4.5,
      speedFractionC: 0.6,
      particleType: "electron",
    },
    hiddenQuantities: ["dischargeElectronSpeedMs"],
    requiredGivens: [
      { name: "tubeVoltageKv", value: 4.5, unit: "kV", source: "either" },
    ],
    targetQuantityKey: "dischargeElectronSpeedMs",
    unit: "m s⁻¹",
    stem: "Electrons liberated from the cold cathode of a low-pressure gas-discharge tube are accelerated across a potential difference of $4.50\\text{ kV}$ toward the perforated anode. Neglecting relativistic effects and gas collisions, calculate the maximum speed of the cathode-ray electrons.",
    distractors: (q) => [
      { value: numQ(q, "dischargeElectronSpeedMs") / Math.SQRT2, rationale: "Omits the factor of $2$ in $v = \\sqrt{2eV/m}$." },
      { value: numQ(q, "dischargeElectronSpeedMs") / Math.sqrt(1000), rationale: "Forgets to convert $4.50\\text{ kV}$ to $4500\\text{ V}$." },
      { value: (2 * 1.6e-19 * 4500) / 9.11e-31, rationale: "Forgets to take the square root of $v^2$." },
    ],
    workedSolution: (_q, ans) =>
      `From $\\frac{1}{2}m_{\\text{e}}v^2 = eV$, $v = \\sqrt{\\frac{2 \\times 1.60 \\times 10^{-19} \\times 4500}{9.11 \\times 10^{-31}}} = ${ans}$.`,
    planSummary: "Compute cathode-ray electron speed accelerated in a low-pressure discharge tube",
  });

  pushCalcMcq(ctx, {
    slug: "drm-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 6.0,
      speedFractionC: 0.8,
      particleType: "electron",
    },
    hiddenQuantities: ["lorentzFactor"],
    requiredGivens: [
      { name: "speedFractionC", value: 0.8, source: "either" },
    ],
    targetQuantityKey: "lorentzFactor",
    stem: "An electron in a linear accelerator reaches speed $v = 0.800c$. Using the relativistic mass relation $m = \\frac{m_0}{\\sqrt{1 - v^2/c^2}}$, calculate the relativistic mass ratio $m / m_0$ plotted on the vertical axis.",
    distractors: () => [
      { value: 0.6, rationale: "Evaluates $\\sqrt{1 - v^2/c^2}$ instead of its reciprocal." },
      { value: 1 / (1 - 0.64), rationale: "Forgets the square root in the Lorentz denominator." },
      { value: 1 / Math.sqrt(1 - 0.8), rationale: "Forgets to square $v/c = 0.800$ inside the square root." },
    ],
    workedSolution: (_q, ans) =>
      `Relativistic mass ratio $\\frac{m}{m_0} = \\frac{1}{\\sqrt{1 - 0.800^2}} = \\frac{1}{0.600} = ${ans}$.`,
    planSummary: "Calculate relativistic mass ratio of a high-speed electron from Lorentz factor",
  });

  pushCalcMcq(ctx, {
    slug: "drm-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 6.0,
      speedFractionC: 0.866,
      particleType: "electron",
    },
    hiddenQuantities: ["totalEnergyMev"],
    requiredGivens: [
      { name: "speedFractionC", value: 0.866, source: "either" },
    ],
    targetQuantityKey: "totalEnergyMev",
    unit: "MeV",
    stem: "Using the exact AQA Data Sheet electron rest energy $m_0 c^2 = 0.511\\text{ MeV}$ ($0.510999\\text{ MeV}$), calculate the total relativistic energy $E = \\frac{m_0 c^2}{\\sqrt{1 - v^2/c^2}}$ of an electron travelling at $v = 0.866c$.",
    distractors: (q) => [
      { value: numQ(q, "kineticEnergyMev"), rationale: "Computes kinetic energy $(\\gamma - 1)m_0 c^2$ instead of total energy $\\gamma m_0 c^2$." },
      { value: ALEVEL_OG_ELECTRON_REST_MEV / (1 - 0.866 ** 2), rationale: "Omits the square root on $1 - v^2/c^2$." },
      { value: ALEVEL_OG_ELECTRON_REST_MEV * Math.sqrt(1 - 0.866 ** 2), rationale: "Multiplies by $\\sqrt{1 - v^2/c^2}$ instead of dividing." },
    ],
    workedSolution: (q, ans) =>
      `$\\gamma = \\frac{1}{\\sqrt{1 - 0.866^2}} = ${fmtTex(numQ(q, "lorentzFactor"))}$. Total energy $E = \\gamma m_0 c^2 = ${fmtTex(numQ(q, "lorentzFactor"))} \\times 0.511\\text{ MeV} = ${ans}$.`,
    planSummary: "Compute total relativistic energy of an electron in MeV using AQA rest energy",
  });

  pushCalcMcq(ctx, {
    slug: "drm-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 6.0,
      speedFractionC: 0.92,
      particleType: "electron",
    },
    hiddenQuantities: ["kineticEnergyMev"],
    requiredGivens: [
      { name: "speedFractionC", value: 0.92, source: "either" },
    ],
    targetQuantityKey: "kineticEnergyMev",
    unit: "MeV",
    stem: "An electron has rest energy $0.511\\text{ MeV}$ and travels at $v = 0.920c$. Calculate its relativistic kinetic energy $E_{\\text{k}} = E - m_0 c^2$ in MeV.",
    distractors: (q) => [
      { value: numQ(q, "totalEnergyMev"), rationale: "Reports total energy $\\gamma m_0 c^2$ without subtracting rest energy $m_0 c^2$." },
      { value: 0.5 * ALEVEL_OG_ELECTRON_REST_MEV * 0.92 ** 2, rationale: "Uses the classical expression $\\frac{1}{2}m_0 v^2$ instead of relativistic $(\\gamma - 1)m_0 c^2$." },
      { value: 0.5 * numQ(q, "totalEnergyMev") * 0.92 ** 2, rationale: "Substitutes relativistic mass into the classical $\\frac{1}{2}mv^2$ formula." },
    ],
    workedSolution: (q, ans) =>
      `$\\gamma = \\frac{1}{\\sqrt{1 - 0.920^2}} = ${fmtTex(numQ(q, "lorentzFactor"))}$. Kinetic energy $E_{\\text{k}} = (\\gamma - 1)(0.511\\text{ MeV}) = ${ans}$.`,
    planSummary: "Calculate relativistic kinetic energy of a fast electron in MeV",
  });

  pushCalcMcq(ctx, {
    slug: "drm-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 8.0,
      speedFractionC: 0.8,
      particleType: "proton",
    },
    hiddenQuantities: ["kineticEnergyMev"],
    requiredGivens: [
      { name: "speedFractionC", value: 0.8, source: "either" },
    ],
    targetQuantityKey: "kineticEnergyMev",
    unit: "MeV",
    stem: "A synchrotron accelerates protons (AQA Data Sheet rest energy $938.3\\text{ MeV}$) to a speed of $0.800c$. Calculate the relativistic kinetic energy of each proton in MeV.",
    distractors: (q) => [
      { value: numQ(q, "totalEnergyMev"), rationale: "Forgets to subtract the proton rest energy $938.3\\text{ MeV}$." },
      { value: 0.5 * ALEVEL_OG_PROTON_REST_MEV * 0.8 ** 2, rationale: "Applies the classical formula $\\frac{1}{2}m_0 v^2$." },
      { value: numQ(q, "kineticEnergyMev") * 2, rationale: "Doubles the relativistic kinetic energy erroneously." },
    ],
    workedSolution: (_q, ans) =>
      `$\\gamma = \\frac{1}{\\sqrt{1 - 0.800^2}} = \\frac{5}{3} = 1.667$. Thus $E_{\\text{k}} = (\\frac{5}{3} - 1) \\times 938.3\\text{ MeV} = \\frac{2}{3} \\times 938.3 = ${ans}$.`,
    planSummary: "Compute relativistic kinetic energy of a synchrotron proton in MeV",
  });

  // 6-9: Pure qualitative MCQs (dedicated to 3.12.1.1 gas discharge & 3.12.3.5 relativistic mass curve!)
  pushQualMcq(ctx, {
    slug: "drm-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "gas-discharge-tube",
      tubeVoltageKv: 4.5,
      speedFractionC: 0.6,
      particleType: "electron",
    },
    targetQuantityKey: "dischargeCathodeMechanism",
    stem: "In a traditional low-pressure gas-discharge tube with an unheated (cold) metal cathode and a high potential difference of several kilovolts, how are the cathode-ray electrons initially liberated from the cathode?",
    correctOption: (a) =>
      `High electric field ionises residual gas atoms so ${a} toward the anode.`,
    distractors: [
      { text: "A heated tungsten filament boils electrons off purely by thermionic emission in an ultra-high vacuum.", rationale: "Thermionic emission uses a heated filament in a vacuum; cold-cathode discharge tubes rely on gas ionisation and positive-ion bombardment." },
      { text: "Positive ions pass straight through the solid cathode and turn into negative electrons inside the wire.", rationale: "Positive ions strike the cathode surface and knock out surface electrons rather than turning into electrons." },
      { text: "Gamma rays from the glass wall cause pair production strictly at the anode.", rationale: "No gamma pair production occurs at kilovolt discharge voltages." },
    ],
    workedSolution: (a) =>
      `Unlike thermionic electron guns, a cold-cathode gas-discharge tube operates because ${a}.`,
    planSummary: "Explain production of cathode rays in a cold-cathode gas-discharge tube",
  });

  pushQualMcq(ctx, {
    slug: "drm-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "gas-discharge-tube",
      tubeVoltageKv: 5.0,
      speedFractionC: 0.6,
      particleType: "electron",
    },
    targetQuantityKey: "dischargeGlowCause",
    stem: "What physical process produces the characteristic coloured glow observed inside the positive column of a low-pressure gas-discharge tube?",
    correctOption: (a) =>
      `Accelerated ${a} into the visible spectrum.`,
    distractors: [
      { text: "Thermal incandescence of the cold glass walls heated to 5000 K by conduction.", rationale: "The glass tube remains relatively cool; the glow is atomic line emission from excited gas atoms." },
      { text: "Reflection of laboratory ceiling light off the perforated metal anode.", rationale: "The tube glows brightly even in a completely darkened room." },
      { text: "Nuclear fusion of residual gas nuclei triggered by the kilovolt DC supply.", rationale: "Kilovolt collisions excite atomic electrons rather than fusing nuclei." },
    ],
    workedSolution: (a) =>
      `Inside the discharge tube, ${a}, giving each gas its signature colour.`,
    planSummary: "Explain origin of visible glow inside a low-pressure gas discharge tube",
  });

  pushQualMcq(ctx, {
    slug: "drm-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "gas-discharge-tube",
      tubeVoltageKv: 4.5,
      speedFractionC: 0.6,
      particleType: "electron",
    },
    targetQuantityKey: "lowPressureReason",
    stem: "Why must a gas-discharge cathode-ray tube be pumped down to low gas pressure (neither atmospheric pressure nor a perfect hard vacuum) for a steady discharge glow to be sustained?",
    correctOption: (a) =>
      `At atmospheric pressure frequent collisions stop acceleration, whereas ${a}, while enough gas remains to supply ionising positive ions.`,
    distractors: [
      { text: "Low pressure is needed only to stop the glass tube exploding under atmospheric pressure.", rationale: "Low pressure actually creates an inward pressure difference on the glass; its electrical role is lengthening the electron mean free path." },
      { text: "A perfect vacuum produces the brightest gas glow because no atoms block the cathode rays.", rationale: "With zero gas atoms in a cold-cathode tube there are no positive ions to bombard the cathode and no gas atoms to emit glow." },
      { text: "Gas molecules only become electrically conductive above 10 atmospheres of pressure.", rationale: "High pressure shortens the mean free path so electrons cannot reach ionisation energy between collisions." },
    ],
    workedSolution: (a) =>
      `A cold-cathode discharge needs a Goldilocks pressure: ${a}, yet sufficient atoms remain to ionise and sustain bombardment.`,
    planSummary: "Explain why gas discharge tubes require low pressure rather than atmospheric pressure or hard vacuum",
  });

  pushQualMcq(ctx, {
    slug: "drm-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 6.0,
      speedFractionC: 0.85,
      particleType: "electron",
    },
    targetQuantityKey: "relativisticMassLimit",
    stem: "Looking at the graph of relativistic mass $m / m_0$ against speed $v / c$, what physical consequence follows from the vertical asymptote at $v = c$?",
    correctOption: (a) =>
      `Because ${a}, no particle with non-zero rest mass can ever be accelerated to or beyond the speed of light $c$.`,
    distractors: [
      { text: "A particle's mass drops smoothly to zero at v = c so it glides past c effortlessly.", rationale: "Mass increases without bound as $v \\to c$, rather than dropping to zero." },
      { text: "Relativistic mass grows linearly with speed so doubling kinetic energy always doubles speed.", rationale: "The curve bends sharply upward toward infinity at $v = c$, deviating drastically from classical mechanics." },
      { text: "Particles exceed c once their mass reaches 5 m₀ in a particle accelerator.", rationale: "Even when $m \\gg 5 m_0$, speed remains strictly less than $c$." },
    ],
    workedSolution: (a) =>
      `As $v \\to c$, $\\sqrt{1 - v^2/c^2} \\to 0$ so ${a}.`,
    planSummary: "Interpret vertical asymptote on relativistic mass versus speed graph",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "drm-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "gas-discharge-tube",
      tubeVoltageKv: 5.4,
      speedFractionC: 0.6,
      particleType: "electron",
    },
    hiddenQuantities: [
      "dischargeElectronSpeedMs",
      "dischargeCathodeMechanism",
      "dischargeGlowCause",
    ],
    requiredGivens: [
      { name: "tubeVoltageKv", value: 5.4, unit: "kV", source: "either" },
    ],
    stem: "A cold-cathode gas-discharge tube containing neon at low pressure is connected to a $5.40\\text{ kV}$ DC supply. A bright glow appears in the tube and cathode rays pass through a hole in the anode.",
    planSummary: "Explain cold-cathode gas discharge mechanism, glow origin and cathode-ray speed",
    subpartPlan: [
      "explain how cathode rays are produced without heating the cathode",
      "explain why the gas inside the tube glows and why low pressure is essential",
      "calculate the maximum non-relativistic speed of an electron accelerated across the tube pd",
    ],
    build: (q) => {
      const spd = fmt3(numQ(q, "dischargeElectronSpeedMs"), "m s⁻¹");
      const mech = strQ(q, "dischargeCathodeMechanism");
      const glow = strQ(q, "dischargeGlowCause");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Explain how cathode rays are produced inside this cold-cathode gas-discharge tube.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "dischargeCathodeMechanism",
            expectedAnswer: `The high potential difference ionises some gas atoms, and ${mech} toward the anode.`,
            workingSteps: [
              "High pd ionises residual gas molecules creating electrons and positive ions.",
              `State ${mech}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Explain why the gas in the tube emits visible light and contrast this cold-cathode process with thermionic emission.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "dischargeGlowCause",
            expectedAnswer: `Fast ${glow}; unlike a thermionic tube (which boils electrons from a hot filament in a hard vacuum), this cold-cathode tube relies on residual low-pressure gas ionisation.`,
            workingSteps: [
              `State ${glow}.`,
              "Contrast cold-cathode ion bombardment in low-pressure gas with heated-filament thermionic emission in vacuum.",
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the maximum speed an electron could gain across $5.40\\text{ kV}$ assuming no collisions and negligible relativistic mass change.",
            marks: 2,
            targetQuantityKey: "dischargeElectronSpeedMs",
            expectedAnswer: spd,
            workingSteps: [
              "Apply $\\frac{1}{2}m_{\\text{e}}v^2 = eV$.",
              `Evaluate $v = \\sqrt{\\frac{2 \\times 1.60 \\times 10^{-19} \\times 5400}{9.11 \\times 10^{-31}}} = ${spd}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "High pd ionises low-pressure gas atoms into positive ions and electrons.", marks: 1 },
          { partId: "a", code: "B1", criterion: `Explains ${mech}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Explains ${glow}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Contrasts cold-cathode gas ion bombardment with heated-filament thermionic emission.", marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes $V = 5400\\text{ V}$ into $v = \\sqrt{2eV/m_{\\text{e}}}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct maximum electron speed ${spd}.`, marks: 1 },
        ],
        workedSolution: `(a) High pd ionises gas so ${mech}. (b) ${glow}, whereas thermionic emission heats a cathode filament in a vacuum. (c) $v = \\sqrt{2eV/m_{\\text{e}}} = ${spd}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "drm-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 6.0,
      speedFractionC: 0.9,
      particleType: "electron",
    },
    hiddenQuantities: [
      "relativisticMassKg",
      "kineticEnergyMev",
      "relativisticMassLimit",
    ],
    requiredGivens: [
      { name: "speedFractionC", value: 0.9, source: "either" },
    ],
    stem: "The graph shows how relativistic mass $m / m_0$ varies with $v / c$. An electron (rest mass $9.11 \\times 10^{-31}\\text{ kg}$, rest energy $0.511\\text{ MeV}$) is accelerated to speed $v = 0.900c$.",
    planSummary: "Compute relativistic electron mass and kinetic energy and interpret the asymptotic mass-speed curve",
    subpartPlan: [
      "calculate the electron's relativistic mass in kg",
      "calculate its relativistic kinetic energy in MeV",
      "explain the shape of the m-v graph near low speed and near c",
    ],
    build: (q) => {
      const mRel = fmt3(numQ(q, "relativisticMassKg"), "kg");
      const keMev = fmt3(numQ(q, "kineticEnergyMev"), "MeV");
      const lim = strQ(q, "relativisticMassLimit");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the relativistic mass $m$ of the electron at $v = 0.900c$.",
            marks: 2,
            targetQuantityKey: "relativisticMassKg",
            expectedAnswer: mRel,
            workingSteps: [
              `$\\gamma = 1 / \\sqrt{1 - 0.900^2} = ${fmtTex(numQ(q, "lorentzFactor"))}$.`,
              `Multiply by $9.11 \\times 10^{-31}\\text{ kg}$ to obtain ${mRel}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the relativistic kinetic energy of this electron in MeV using $m_0 c^2 = 0.511\\text{ MeV}$.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "kineticEnergyMev",
            expectedAnswer: keMev,
            workingSteps: [
              "Apply $E_{\\text{k}} = (\\gamma - 1) m_0 c^2$.",
              `Evaluate $(${fmtTex(numQ(q, "lorentzFactor"))} - 1) \\times 0.511\\text{ MeV} = ${keMev}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Describe how the relativistic mass graph behaves for $v \\ll c$ and as $v \\to c$, explaining the physical consequence.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "relativisticMassLimit",
            expectedAnswer: `For $v \\ll c$ mass stays almost constant at $m_0$ (agreeing with Newtonian mechanics), whereas ${lim}, setting $c$ as an unreachable speed limit for massive particles.`,
            workingSteps: [
              "For $v \\ll c$, $m \\approx m_0$ matching classical mechanics.",
              `State ${lim}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Calculates $\\gamma = 1/\\sqrt{1 - 0.900^2} = 2.294$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct relativistic mass ${mRel}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $E_{\\text{k}} = (\\gamma - 1) \\times 0.511\\text{ MeV}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct kinetic energy ${keMev}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes $m \\approx m_0$ at low speeds ($v \\ll c$).", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${lim}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\gamma = 2.294 \\Rightarrow m = ${mRel}$. (b) $E_{\\text{k}} = 1.294 \\times 0.511 = ${keMev}$. (c) At low speeds $m \\approx m_0$, while ${lim}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "drm-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "relativistic-mass-curve",
      tubeVoltageKv: 10.0,
      speedFractionC: 0.95,
      particleType: "electron",
    },
    hiddenQuantities: ["lorentzFactor", "totalEnergyMev", "kineticEnergyJ"],
    requiredGivens: [
      { name: "speedFractionC", value: 0.95, source: "either" },
    ],
    stem: "In a modern radiotherapy linear accelerator, electrons (rest energy $0.511\\text{ MeV}$) emerge at $v = 0.950c$.",
    planSummary: "Determine Lorentz mass ratio, total energy in MeV and kinetic energy in joules for a relativistic beam",
    subpartPlan: [
      "calculate the relativistic mass ratio",
      "calculate total energy in MeV",
      "calculate kinetic energy in joules",
    ],
    build: (q) => {
      const gam = fmt3(numQ(q, "lorentzFactor"));
      const eTot = fmt3(numQ(q, "totalEnergyMev"), "MeV");
      const keJ = fmt3(numQ(q, "kineticEnergyJ"), "J");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the relativistic mass ratio $m / m_0$ at $v = 0.950c$.",
            marks: 1,
            targetQuantityKey: "lorentzFactor",
            expectedAnswer: gam,
            workingSteps: [`$m/m_0 = 1/\\sqrt{1 - 0.950^2} = ${gam}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the total relativistic energy $E$ of one electron in MeV.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "totalEnergyMev",
            expectedAnswer: eTot,
            workingSteps: [`$E = ${gam} \\times 0.511\\text{ MeV} = ${eTot}$.`],
          },
          {
            partId: "c",
            prompt: "Calculate the relativistic kinetic energy of one electron in joules.",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "kineticEnergyJ",
            expectedAnswer: keJ,
            workingSteps: [
              `Subtract rest energy: $E_{\\text{k}} = ${fmtTex(numQ(q, "kineticEnergyMev"))}\\text{ MeV}$.`,
              `Multiply by $1.60 \\times 10^{-13}\\text{ J MeV}^{-1}$ to obtain ${keJ}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct mass ratio ${gam}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct total energy ${eTot}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Subtracts $0.511\\text{ MeV}$ and converts MeV to joules via $\\times 1.60 \\times 10^{-13}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct kinetic energy ${keJ}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\gamma = ${gam}$. (b) $E = ${eTot}$. (c) $E_{\\text{k}} = (${fmtTex(numQ(q, "kineticEnergyMev"))}\\text{ MeV})(1.60 \\times 10^{-13}) = ${keJ}$.`,
      };
    },
  });
}

/* ========================================================================== */
/*  12. al-og-elec-hall-mosfet-curves (12 items — Option 3.13.1.1–3.13.1.4)   */
/* ========================================================================== */

function addElecHallMosfetItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-elec-hall-mosfet-curves";
  const sub: OptionSubtopicId = "alevel-3-13-electronics";
  const domain: PhysicsDomainId = "circuits";
  const conceptId = "elec-hall-sensor-mosfet-photodiode";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "hmc-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "hall-tachometer",
      magnetsOnShaft: 4,
      pulseFreqHz: 120,
      hallSensitivityMvPerMt: 10,
      fieldStrengthMt: 40,
      tiltAngleDeg: 30,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 100,
      vSupplyV: 12,
      loadResistanceOhm: 80,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.2,
    },
    hiddenQuantities: ["shaftRpm"],
    requiredGivens: [
      { name: "magnetsOnShaft", value: 4, source: "either" },
      { name: "pulseFreqHz", value: 120, unit: "Hz", source: "either" },
    ],
    targetQuantityKey: "shaftRpm",
    unit: "rev min⁻¹",
    stem: "A non-contact Hall effect tachometer monitors a rotating motor disc fitted with $4$ equally spaced permanent magnets. The stationary Hall probe outputs a square pulse train at frequency $120\\text{ Hz}$. Calculate the rotational speed of the shaft in revolutions per minute ($\\text{rev min}^{-1}$).",
    distractors: () => [
      { value: 120 / 4, rationale: "Calculates shaft frequency in rev s⁻¹ without multiplying by 60." },
      { value: 120 * 60, rationale: "Forgets to divide by the $4$ magnets mounted around the disc." },
      { value: 120 * 4 * 60, rationale: "Multiplies by $4$ magnets instead of dividing." },
    ],
    workedSolution: (_q, ans) =>
      `Shaft frequency $= \\frac{120\\text{ Hz}}{4} = 30.0\\text{ rev s}^{-1}$. Speed $= 30.0 \\times 60 = ${ans}$.`,
    planSummary: "Calculate shaft rotational speed in rpm from Hall tachometer pulse frequency",
  });

  pushCalcMcq(ctx, {
    slug: "hmc-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "hall-attitude",
      magnetsOnShaft: 2,
      pulseFreqHz: 80,
      hallSensitivityMvPerMt: 12,
      fieldStrengthMt: 50,
      tiltAngleDeg: 60,
      vThV: 2.2,
      vGsV: 6.0,
      drainCurrentMa: 120,
      vSupplyV: 12,
      loadResistanceOhm: 60,
      photodiodeRespAMw: 0.55,
      incidentOpticalPowerMw: 2.0,
    },
    hiddenQuantities: ["hallOutputMv"],
    requiredGivens: [
      { name: "hallSensitivityMvPerMt", value: 12, unit: "mV mT⁻¹", source: "stem" },
      { name: "fieldStrengthMt", value: 50, unit: "mT", source: "stem" },
      { name: "tiltAngleDeg", value: 60, unit: "°", source: "either" },
    ],
    targetQuantityKey: "hallOutputMv",
    unit: "mV",
    stem: "An attitude-monitoring Hall sensor with sensitivity $12.0\\text{ mV mT}^{-1}$ is placed in a uniform magnetic field of $50.0\\text{ mT}$. When the craft tilts so the sensor normal lies at $60.0^\\circ$ to the field ($V = S B \\cos\\theta$), what output voltage does the Hall probe produce?",
    distractors: () => [
      { value: 12 * 50, rationale: "Omits the $\\cos 60.0^\\circ$ orientation factor." },
      { value: 12 * 50 * Math.sin(Math.PI / 3), rationale: "Uses $\\sin 60^\\circ$ instead of $\\cos 60^\\circ$." },
      { value: (50 / 12) * Math.cos(Math.PI / 3), rationale: "Divides flux density by sensitivity instead of multiplying." },
    ],
    workedSolution: (_q, ans) =>
      `$V = 12.0\\text{ mV mT}^{-1} \\times 50.0\\text{ mT} \\times \\cos 60.0^\\circ = 600 \\times 0.500 = ${ans}$.`,
    planSummary: "Compute Hall sensor attitude output voltage for a tilted magnetic probe",
  });

  pushCalcMcq(ctx, {
    slug: "hmc-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "mosfet-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.4,
      vGsV: 6.4,
      drainCurrentMa: 150,
      vSupplyV: 15,
      loadResistanceOhm: 60,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.5,
    },
    hiddenQuantities: ["mosfetVdsV"],
    requiredGivens: [
      { name: "vSupplyV", value: 15, unit: "V", source: "stem" },
      { name: "drainCurrentMa", value: 150, unit: "mA", source: "stem" },
      { name: "loadResistanceOhm", value: 60, unit: "Ω", source: "stem" },
    ],
    targetQuantityKey: "mosfetVdsV",
    unit: "V",
    stem: "An N-channel enhancement MOSFET drives a $60.0\\text{ }\\Omega$ drain load resistor connected to a $15.0\\text{ V}$ supply. At gate–source voltage $V_{\\text{GS}} = 6.40\\text{ V}$ (above $V_{\\text{th}} = 2.40\\text{ V}$), the drain current read from its characteristic curve is $I_{\\text{D}} = 150\\text{ mA}$. Calculate the drain–source voltage $V_{\\text{DS}}$.",
    distractors: () => [
      { value: 0.15 * 60, rationale: "Computes the voltage dropped across the load resistor ($9.00\\text{ V}$) instead of $V_{\\text{DS}} = V_{\\text{DD}} - I_{\\text{D}} R_{\\text{L}}$." },
      { value: 15 - 6.4, rationale: "Subtracts $V_{\\text{GS}}$ from the supply voltage." },
      { value: 6.4 - 2.4, rationale: "Computes overdrive voltage $V_{\\text{GS}} - V_{\\text{th}}$ instead of $V_{\\text{DS}}$." },
    ],
    workedSolution: (_q, ans) =>
      `Load resistor drop $= I_{\\text{D}} R_{\\text{L}} = 0.150 \\times 60.0 = 9.00\\text{ V}$. Therefore $V_{\\text{DS}} = 15.0 - 9.00 = ${ans}$.`,
    planSummary: "Calculate drain-source voltage of an N-channel enhancement MOSFET switching stage",
  });

  pushCalcMcq(ctx, {
    slug: "hmc-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "photodiode-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 80,
      vSupplyV: 12,
      loadResistanceOhm: 100,
      photodiodeRespAMw: 0.6,
      incidentOpticalPowerMw: 1.8,
    },
    hiddenQuantities: ["photocurrentUa"],
    requiredGivens: [
      { name: "photodiodeRespAMw", value: 0.6, unit: "A W⁻¹", source: "stem" },
      { name: "incidentOpticalPowerMw", value: 1.8, unit: "mW", source: "stem" },
    ],
    targetQuantityKey: "photocurrentUa",
    unit: "µA",
    stem: "From its spectral response curve at $850\\text{ nm}$, a reverse-biased silicon photodiode has a responsivity of $0.600\\text{ A W}^{-1}$ in photoconductive mode. Calculate the reverse photocurrent in microamperes when $1.80\\text{ mW}$ of $850\\text{ nm}$ optical power strikes its active area.",
    distractors: () => [
      { value: 0.6 * 1.8, rationale: "Reports the answer in mA ($1.08\\text{ mA}$) instead of converting to microamperes." },
      { value: (1.8 / 0.6) * 1e3, rationale: "Divides optical power by responsivity instead of multiplying." },
      { value: (0.6 * 1.8) * 1e2, rationale: "Applies a factor of $10^2$ instead of $10^3\\text{ }\\mu\\text{A mA}^{-1}$." },
    ],
    workedSolution: (_q, ans) =>
      `$I = 0.600\\text{ A W}^{-1} \\times 1.80 \\times 10^{-3}\\text{ W} = 1.08 \\times 10^{-3}\\text{ A} = ${ans}$.`,
    planSummary: "Compute reverse-biased photodiode photocurrent from spectral responsivity curve",
  });

  pushCalcMcq(ctx, {
    slug: "hmc-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "hall-tachometer",
      magnetsOnShaft: 6,
      pulseFreqHz: 240,
      hallSensitivityMvPerMt: 10,
      fieldStrengthMt: 40,
      tiltAngleDeg: 30,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 100,
      vSupplyV: 12,
      loadResistanceOhm: 80,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.2,
    },
    hiddenQuantities: ["shaftRpm"],
    requiredGivens: [
      { name: "magnetsOnShaft", value: 6, source: "either" },
      { name: "pulseFreqHz", value: 240, unit: "Hz", source: "either" },
    ],
    targetQuantityKey: "shaftRpm",
    unit: "rev min⁻¹",
    stem: "An industrial turbine shaft carries $6$ evenly spaced magnets past a Hall effect tachometer probe, producing $240\\text{ pulses s}^{-1}$. What is the turbine speed in $\\text{rev min}^{-1}$?",
    distractors: () => [
      { value: 240 / 6, rationale: "Leaves speed in $\\text{rev s}^{-1}$ instead of converting to $\\text{rev min}^{-1}$." },
      { value: 240 * 60, rationale: "Assumes only $1$ magnet per revolution instead of $6$." },
      { value: (240 / 3) * 60, rationale: "Divides by half the number of magnets." },
    ],
    workedSolution: (_q, ans) =>
      `Revolutions per second $= 240 / 6 = 40.0\\text{ Hz}$, so speed $= 40.0 \\times 60 = ${ans}$.`,
    planSummary: "Determine turbine shaft rpm from multi-magnet Hall tachometer output",
  });

  // 6-9: Pure qualitative MCQs (obeying AQA 3.13.1.4 no semiconductor Hall drift derivation!)
  pushQualMcq(ctx, {
    slug: "hmc-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "hall-tachometer",
      magnetsOnShaft: 4,
      pulseFreqHz: 120,
      hallSensitivityMvPerMt: 10,
      fieldStrengthMt: 40,
      tiltAngleDeg: 30,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 100,
      vSupplyV: 12,
      loadResistanceOhm: 80,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.2,
    },
    targetQuantityKey: "hallTachometerPrinciple",
    stem: "Why is a Hall effect sensor preferred over a mechanical contact switch in a high-speed engine tachometer?",
    correctOption: (a) =>
      `A ${a} with no mechanical wear, contact bounce, or frictional drag on the shaft.`,
    distractors: [
      { text: "A Hall sensor physically brakes the rotating shaft every revolution to read torque directly.", rationale: "Hall sensors operate across an air gap with zero physical contact." },
      { text: "A Hall sensor relies on visible laser beams that work even when covered in opaque oil and grease.", rationale: "Optical sensors are blocked by grease; Hall sensors detect magnetic fields cleanly through oil or dirt." },
      { text: "A Hall sensor emits high-frequency radio waves that bounce off plastic gears.", rationale: "Hall sensors respond to magnetic flux density from magnets or ferromagnetic teeth, not radio echoes." },
    ],
    workedSolution: (a) =>
      `In tachometer systems, a ${a}, remaining immune to dust, oil, and mechanical contact wear.`,
    planSummary: "Explain advantages of Hall effect sensors in non-contact rotational tachometers",
  });

  pushQualMcq(ctx, {
    slug: "hmc-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "hall-attitude",
      magnetsOnShaft: 2,
      pulseFreqHz: 80,
      hallSensitivityMvPerMt: 12,
      fieldStrengthMt: 50,
      tiltAngleDeg: 45,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 100,
      vSupplyV: 12,
      loadResistanceOhm: 80,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.2,
    },
    targetQuantityKey: "hallAttitudePrinciple",
    stem: "How does a set of orthogonal Hall effect sensors monitor the attitude (pitch, roll, and yaw orientation) of a small satellite or autonomous craft?",
    correctOption: (a) =>
      `Each ${a} as the component of ambient magnetic flux passing perpendicularly through the sensor varies with angle.`,
    distractors: [
      { text: "Each Hall sensor measures gravitational acceleration g directly using a suspended brass pendulum.", rationale: "Hall sensors measure magnetic flux density, not gravitational force." },
      { text: "Hall sensors emit alpha particles to detect nearby atmospheric oxygen molecules.", rationale: "Hall probes are solid-state magnetic field sensors." },
      { text: "Hall sensors produce a constant output voltage independent of orientation angle.", rationale: "Output depends directly on the perpendicular magnetic field component ($\\propto B\\cos\\theta$)." },
    ],
    workedSolution: (a) =>
      `Because output varies with $\\cos\\theta$ relative to the ambient field, a ${a}.`,
    planSummary: "Describe use of Hall effect magnetic sensors for craft attitude monitoring",
  });

  pushQualMcq(ctx, {
    slug: "hmc-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "mosfet-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.2,
      vGsV: 6.0,
      drainCurrentMa: 120,
      vSupplyV: 12,
      loadResistanceOhm: 60,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.5,
    },
    targetQuantityKey: "mosfetStructurePrinciple",
    stem: "From the simplified structure of an N-channel enhancement MOSFET, why does its gate draw virtually zero steady current and why does drain current remain zero until $V_{\\text{GS}} > V_{\\text{th}}$?",
    correctOption: (a) =>
      `Its ${a} where the positive gate electric field induces a conducting n-type channel between source and drain.`,
    distractors: [
      { text: "The gate is soldered directly to the source via a copper bridge so current bypasses the substrate.", rationale: "An insulating silicon dioxide layer isolates the gate electrode completely from the semiconductor." },
      { text: "Drain current flows continuously at $V_{\\text{GS}} = 0\\text{ V}$ and is switched off only when $V_{\\text{GS}}$ exceeds $V_{\\text{th}}$.", rationale: "An ENHANCEMENT MOSFET is normally OFF at $V_{\\text{GS}} = 0\\text{ V}$ and conducts only when $V_{\\text{GS}} > V_{\\text{th}}$." },
      { text: "The gate requires a large base current to inject minority holes into the silicon dioxide layer.", rationale: "Large base current applies to bipolar junction transistors (BJTs), not voltage-controlled MOSFETs." },
    ],
    workedSolution: (a) =>
      `In an N-channel enhancement MOSFET, the ${a}.`,
    planSummary: "Link simplified MOSFET oxide-gate structure to high input resistance and threshold switching",
  });

  pushQualMcq(ctx, {
    slug: "hmc-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "photodiode-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 80,
      vSupplyV: 12,
      loadResistanceOhm: 100,
      photodiodeRespAMw: 0.6,
      incidentOpticalPowerMw: 1.8,
    },
    targetQuantityKey: "photodiodeScintillatorPrinciple",
    stem: "Why is a silicon photodiode normally operated in reverse-biased photoconductive mode in optical receivers, and how is it adapted to detect atomic/ionising particles?",
    correctOption: (a) =>
      `A ${a} that converts incoming nuclear particle energy into visible light flashes.`,
    distractors: [
      { text: "Forward bias maximizes reverse dark resistance while direct alpha impacts shatter the diode into a speaker.", rationale: "Forward bias produces large exponential conduction swamping the tiny photocurrent." },
      { text: "Reverse bias ensures photocurrent is strictly independent of light intensity across all wavelengths.", rationale: "In photoconductive mode reverse photocurrent scales linearly with light intensity." },
      { text: "Silicon photodiodes detect atomic particles purely by measuring their magnetic field like a Hall probe.", rationale: "They detect light flashes emitted by a coupled scintillator crystal." },
    ],
    workedSolution: (a) =>
      `Reverse bias widens the depletion region for fast response: ${a}.`,
    planSummary: "Explain photodiode photoconductive mode and coupling with a scintillator particle detector",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "hmc-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "hall-tachometer",
      magnetsOnShaft: 5,
      pulseFreqHz: 150,
      hallSensitivityMvPerMt: 15,
      fieldStrengthMt: 40,
      tiltAngleDeg: 36.87,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 100,
      vSupplyV: 12,
      loadResistanceOhm: 80,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.2,
    },
    hiddenQuantities: ["shaftRpm", "hallOutputMv", "hallAttitudePrinciple"],
    requiredGivens: [
      { name: "magnetsOnShaft", value: 5, source: "either" },
      { name: "pulseFreqHz", value: 150, unit: "Hz", source: "either" },
      { name: "hallSensitivityMvPerMt", value: 15, unit: "mV mT⁻¹", source: "stem" },
      { name: "fieldStrengthMt", value: 40, unit: "mT", source: "stem" },
      { name: "tiltAngleDeg", value: 36.87, unit: "°", source: "stem" },
    ],
    stem: "An autonomous drone uses Hall effect sensors in two subsystems: (i) a non-contact rotor tachometer with $5$ magnets on the hub giving a pulse frequency of $150\\text{ Hz}$, and (ii) a magnetic attitude probe ($S = 15.0\\text{ mV mT}^{-1}$) tilted at $36.9^\\circ$ to a $40.0\\text{ mT}$ reference field ($V = S B \\cos\\theta$).",
    planSummary: "Solve Hall effect tachometer speed and attitude orientation voltage applications",
    subpartPlan: [
      "calculate rotor speed in revolutions per minute",
      "calculate output voltage of the tilted attitude sensor",
      "explain how Hall probes enable attitude monitoring without mechanical gyroscopes",
    ],
    build: (q) => {
      const rpm = fmt3(numQ(q, "shaftRpm"), "rev min⁻¹");
      const vHall = fmt3(numQ(q, "hallOutputMv"), "mV");
      const att = strQ(q, "hallAttitudePrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the rotor rotational speed in $\\text{rev min}^{-1}$.",
            marks: 2,
            targetQuantityKey: "shaftRpm",
            expectedAnswer: rpm,
            workingSteps: [
              "Shaft frequency $= 150 / 5 = 30.0\\text{ Hz}$.",
              `Multiply by $60$: speed $= ${rpm}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the output voltage of the attitude probe in mV at $\\theta = 36.9^\\circ$.",
            marks: 2,
            targetQuantityKey: "hallOutputMv",
            expectedAnswer: vHall,
            workingSteps: [
              "Apply $V = S B \\cos\\theta = 15.0 \\times 40.0 \\times \\cos 36.9^\\circ$.",
              `Evaluate $600 \\times 0.800 = ${vHall}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain how a Hall sensor monitors attitude relative to an external magnetic field and state one advantage of using it as a tachometer.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "hallAttitudePrinciple",
            expectedAnswer: `The ${att} because its voltage output tracks the perpendicular field component ($\\propto \\cos\\theta$); in a tachometer it requires zero physical contact, avoiding friction and wear.`,
            workingSteps: [
              `State ${att}.`,
              "State non-contact operation eliminates mechanical wear and works reliably in dirty/oily environments.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Divides $150\\text{ Hz}$ by $5$ magnets and multiplies by $60$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct rotor speed ${rpm}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Substitutes $15.0 \\times 40.0 \\times \\cos 36.9^\\circ$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct Hall voltage ${vHall}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${att}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes non-contact tachometer advantage (no friction/wear/bounce).", marks: 1 },
        ],
        workedSolution: `(a) $(150/5) \\times 60 = ${rpm}$. (b) $V = 15.0 \\times 40.0 \\times 0.800 = ${vHall}$. (c) ${att}, and non-contact operation eliminates mechanical wear.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "hmc-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "mosfet-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.2,
      vGsV: 6.2,
      drainCurrentMa: 200,
      vSupplyV: 12,
      loadResistanceOhm: 45,
      photodiodeRespAMw: 0.5,
      incidentOpticalPowerMw: 1.5,
    },
    hiddenQuantities: ["mosfetVdsV", "mosfetPowerMw", "mosfetStructurePrinciple"],
    requiredGivens: [
      { name: "vThV", value: 2.2, unit: "V", source: "either" },
      { name: "vGsV", value: 6.2, unit: "V", source: "stem" },
      { name: "drainCurrentMa", value: 200, unit: "mA", source: "stem" },
      { name: "vSupplyV", value: 12, unit: "V", source: "stem" },
      { name: "loadResistanceOhm", value: 45, unit: "Ω", source: "stem" },
    ],
    stem: "An N-channel enhancement MOSFET ($V_{\\text{th}} = 2.20\\text{ V}$) switches a $45.0\\text{ }\\Omega$ lamp connected to a $12.0\\text{ V}$ rail. When driven at $V_{\\text{GS}} = 6.20\\text{ V}$, the drain current read from its $I_{\\text{D}}$–$V_{\\text{DS}}$ characteristic is $200\\text{ mA}$.",
    planSummary: "Analyse N-channel MOSFET drain-source voltage, power dissipation and insulated-gate structure",
    subpartPlan: [
      "calculate drain-source voltage across the MOSFET",
      "calculate power dissipated inside the MOSFET in milliwatts",
      "describe the simplified MOSFET structure and why input resistance is extremely high",
    ],
    build: (q) => {
      const vds = fmt3(numQ(q, "mosfetVdsV"), "V");
      const pMw = fmt3(numQ(q, "mosfetPowerMw"), "mW");
      const struct = strQ(q, "mosfetStructurePrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the drain–source potential difference $V_{\\text{DS}}$ across the MOSFET.",
            marks: 2,
            targetQuantityKey: "mosfetVdsV",
            expectedAnswer: vds,
            workingSteps: [
              "Lamp voltage $= 0.200\\text{ A} \\times 45.0\\text{ }\\Omega = 9.00\\text{ V}$.",
              `Subtract from supply: $V_{\\text{DS}} = 12.0 - 9.00 = ${vds}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the thermal power dissipated in the MOSFET in milliwatts.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "mosfetPowerMw",
            expectedAnswer: pMw,
            workingSteps: [`$P = V_{\\text{DS}} I_{\\text{D}} = 3.00\\text{ V} \\times 200\\text{ mA} = ${pMw}$.`],
          },
          {
            partId: "c",
            prompt: "Describe the simplified structure of an N-channel enhancement MOSFET and explain its very high input resistance and switching threshold.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "mosfetStructurePrinciple",
            expectedAnswer: `Two n-type drain and source regions sit in a p-type substrate beneath an ${struct} by attracting electrons to form a conducting channel.`,
            workingSteps: [
              "Name drain (n-type), source (n-type), p-type substrate, and SiO₂ insulating oxide under the metal gate.",
              `Explain ${struct}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Calculates $V_{\\text{load}} = 0.200 \\times 45.0 = 9.00\\text{ V}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct $V_{\\text{DS}} = ${vds}$.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct dissipation ${pMw}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Identifies n-type drain and source regions in a p-type substrate.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes insulating silicon-oxide gate layer causes very high input resistance.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${struct}.`, marks: 1 },
        ],
        workedSolution: `(a) $V_{\\text{DS}} = 12.0 - 9.00 = ${vds}$. (b) $P = 3.00 \\times 200 = ${pMw}$. (c) ${struct}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "hmc-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "photodiode-curves",
      magnetsOnShaft: 4,
      pulseFreqHz: 100,
      hallSensitivityMvPerMt: 8,
      fieldStrengthMt: 35,
      tiltAngleDeg: 45,
      vThV: 2.0,
      vGsV: 5.0,
      drainCurrentMa: 80,
      vSupplyV: 12,
      loadResistanceOhm: 100,
      photodiodeRespAMw: 0.52,
      incidentOpticalPowerMw: 2.5,
    },
    hiddenQuantities: ["photocurrentUa", "photodiodeScintillatorPrinciple"],
    requiredGivens: [
      { name: "photodiodeRespAMw", value: 0.52, unit: "A W⁻¹", source: "stem" },
      { name: "incidentOpticalPowerMw", value: 2.5, unit: "mW", source: "stem" },
    ],
    stem: "A silicon photodiode operated in reverse-biased photoconductive mode receives $2.50\\text{ mW}$ of optical radiation at a wavelength where its spectral response curve gives a responsivity of $0.520\\text{ A W}^{-1}$.",
    planSummary: "Interpret photodiode reverse I-V and spectral response curves and scintillator detection",
    subpartPlan: [
      "calculate the reverse photocurrent in microamperes",
      "describe how reverse-bias I-V curves depend on illumination and reverse voltage",
      "explain how a photodiode combined with a scintillator detects atomic particles",
    ],
    build: (q) => {
      const iUa = fmt3(numQ(q, "photocurrentUa"), "µA");
      const phP = strQ(q, "photodiodeScintillatorPrinciple");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the reverse photocurrent produced in $\\mu\\text{A}$.",
            marks: 2,
            targetQuantityKey: "photocurrentUa",
            expectedAnswer: iUa,
            workingSteps: [
              "Multiply $0.520\\text{ A W}^{-1} \\times 2.50 \\times 10^{-3}\\text{ W} = 1.30 \\times 10^{-3}\\text{ A}$.",
              `Convert to microamperes: ${iUa}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Describe what the reverse-bias $I$–$V$ characteristic curves show about the dependence of photocurrent on (i) reverse voltage and (ii) light intensity.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "In reverse bias the curves are almost flat (photocurrent is nearly independent of reverse bias voltage), and evenly spaced vertically showing that reverse photocurrent is directly proportional to incident light intensity.",
            workingSteps: [
              "Flat horizontal region → current nearly independent of reverse voltage.",
              "Equal spacing for equal power steps → linear response to light intensity.",
            ],
          },
          {
            partId: "c",
            prompt: "Explain how a photodiode can be combined with a scintillator crystal to detect energetic atomic particles.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "photodiodeScintillatorPrinciple",
            expectedAnswer: `The ${phP}: each atomic particle excites the scintillator to emit a flash of visible photons, generating a proportional electrical current pulse in the photodiode.`,
            workingSteps: [
              `State ${phP}.`,
              "Link scintillator light flash to a countable electrical pulse proportional to particle energy.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Multiplies $0.520 \\times 2.50 \\times 10^{-3}\\text{ A}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct photocurrent ${iUa}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes reverse current is nearly independent of reverse bias voltage.", marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes reverse current is directly proportional to light intensity.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${phP}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links flash intensity to a countable electrical pulse.", marks: 1 },
        ],
        workedSolution: `(a) $I = 0.520 \\times 2.50 \\times 10^{-3} = ${iUa}$. (b) Curves are flat vs reverse voltage and evenly spaced vs optical power. (c) ${phP}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  13. al-og-elec-comms-bode-waveforms (12 items — Option 3.13.4.4, .6.1–4)  */
/* ========================================================================== */

function addElecCommsBodeItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-elec-comms-bode-waveforms";
  const sub: OptionSubtopicId = "alevel-3-13-electronics";
  const domain: PhysicsDomainId = "waves";
  const conceptId = "elec-comms-block-bode-amfm-waveforms";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "cbw-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "bode-gain-bandwidth",
      carrierFreqKHz: 100,
      infoFreqKHz: 4,
      fmDeviationKHz: 20,
      gbpMHz: 1.5,
      closedLoopGain: 75,
      uplinkGHz: 14.0,
      downlinkGHz: 12.0,
    },
    hiddenQuantities: ["closedLoopBandwidthKHz"],
    requiredGivens: [
      { name: "gbpMHz", value: 1.5, unit: "MHz", source: "either" },
      { name: "closedLoopGain", value: 75, source: "either" },
    ],
    targetQuantityKey: "closedLoopBandwidthKHz",
    unit: "kHz",
    stem: "The Bode frequency-response curve of a real operational amplifier shows a constant gain–bandwidth product (GBP) of $1.50\\text{ MHz}$. When wired with negative feedback to give a closed-loop voltage gain of $75.0$, what is its usable bandwidth in kHz?",
    distractors: () => [
      { value: 1.5e3 * 75, rationale: "Multiplies GBP by closed-loop gain instead of dividing." },
      { value: 1.5e3 / 15, rationale: "Divides by one fifth of the closed-loop gain." },
      { value: (1.5e3 / 75) * 0.5, rationale: "Halves the cutoff frequency erroneously." },
    ],
    workedSolution: (_q, ans) =>
      `Since $\\text{gain} \\times \\text{bandwidth} = \\text{constant}$, $\\text{bandwidth} = \\frac{1.50 \\times 10^3\\text{ kHz}}{75.0} = ${ans}$.`,
    planSummary: "Determine closed-loop bandwidth of a real op-amp from its Bode gain-bandwidth product",
  });

  pushCalcMcq(ctx, {
    slug: "cbw-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "am-fm-waveforms",
      carrierFreqKHz: 80,
      infoFreqKHz: 4,
      fmDeviationKHz: 16,
      gbpMHz: 4.0,
      closedLoopGain: 40,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    hiddenQuantities: ["carrierFreqKHz"],
    requiredGivens: [
      { name: "carrierPeriodUs", value: 12.5, unit: "µs", source: "stem" },
    ],
    targetQuantityKey: "carrierFreqKHz",
    unit: "kHz",
    stem: "An oscilloscope trace of an amplitude-modulated (AM) $V$–$t$ waveform shows rapid carrier oscillations with a single carrier cycle period of $T_{\\text{c}} = 12.5\\text{ }\\mu\\text{s}$ inside a slower information envelope. What is the carrier frequency $f_{\\text{c}}$ in kHz?",
    distractors: () => [
      { value: 1000 / (12.5 * 0.5), rationale: "Uses half a carrier cycle period instead of a full cycle." },
      { value: 12.5 * 4, rationale: "Multiplies the period by the information frequency." },
      { value: (1000 / 12.5) * 0.5, rationale: "Measures two carrier cycles instead of one." },
    ],
    workedSolution: (_q, ans) =>
      `$f_{\\text{c}} = \\frac{1}{T_{\\text{c}}} = \\frac{1}{12.5 \\times 10^{-6}\\text{ s}} = 8.00 \\times 10^4\\text{ Hz} = ${ans}$.`,
    planSummary: "Identify carrier frequency from period measured on an AM voltage-time waveform",
  });

  pushCalcMcq(ctx, {
    slug: "cbw-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "am-fm-waveforms",
      carrierFreqKHz: 120,
      infoFreqKHz: 5.0,
      fmDeviationKHz: 25,
      gbpMHz: 2.0,
      closedLoopGain: 50,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    hiddenQuantities: ["amBandwidthKHz"],
    requiredGivens: [
      { name: "infoPeriodMs", value: 0.2, unit: "ms", source: "either" },
    ],
    targetQuantityKey: "amBandwidthKHz",
    unit: "kHz",
    stem: "On an AM $V$–$t$ waveform trace, one complete cycle of the modulating amplitude envelope lasts $T_{\\text{M}} = 0.200\\text{ ms}$. Calculate the minimum channel bandwidth required for this AM transmission ($\\text{bandwidth} = 2 f_{\\text{M}}$).",
    distractors: () => [
      { value: 5.0, rationale: "Computes the information frequency $f_{\\text{M}} = 5.00\\text{ kHz}$ without multiplying by $2$ for both sidebands." },
      { value: 2 * (25 + 5.0), rationale: "Applies the FM bandwidth formula instead of the AM bandwidth formula." },
      { value: 2 * 0.2, rationale: "Substitutes period $T_{\\text{M}}$ directly in place of frequency $f_{\\text{M}}$." },
    ],
    workedSolution: (_q, ans) =>
      `Information frequency $f_{\\text{M}} = \\frac{1}{0.200 \\times 10^{-3}\\text{ s}} = 5.00\\text{ kHz}$. AM bandwidth $= 2 f_{\\text{M}} = 2 \\times 5.00 = ${ans}$.`,
    planSummary: "Extract information frequency from AM envelope period and compute AM bandwidth",
  });

  pushCalcMcq(ctx, {
    slug: "cbw-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "am-fm-waveforms",
      carrierFreqKHz: 250,
      infoFreqKHz: 15,
      fmDeviationKHz: 60,
      gbpMHz: 3.0,
      closedLoopGain: 30,
      uplinkGHz: 14.0,
      downlinkGHz: 12.0,
    },
    hiddenQuantities: ["fmBandwidthKHz"],
    requiredGivens: [
      { name: "infoFreqKHz", value: 15, unit: "kHz", source: "stem" },
      { name: "fmDeviationKHz", value: 60, unit: "kHz", source: "stem" },
    ],
    targetQuantityKey: "fmBandwidthKHz",
    unit: "kHz",
    stem: "An FM broadcast transmitter carries high-fidelity audio up to $f_{\\text{M}} = 15.0\\text{ kHz}$ with a maximum carrier frequency deviation of $\\Delta f = 60.0\\text{ kHz}$. Using the AQA Data Sheet equation $\\text{bandwidth} = 2(\\Delta f + f_{\\text{M}})$, calculate the required FM channel bandwidth.",
    distractors: () => [
      { value: 60 + 15, rationale: "Forgets the factor of $2$ outside the bracket." },
      { value: 2 * 15, rationale: "Uses the AM bandwidth formula $2 f_{\\text{M}}$ instead of FM." },
      { value: 2 * 60 + 15, rationale: "Multiplies only $\\Delta f$ by $2$, failing to double $f_{\\text{M}}$." },
    ],
    workedSolution: (_q, ans) =>
      `FM bandwidth $= 2(\\Delta f + f_{\\text{M}}) = 2(60.0 + 15.0) = ${ans}$.`,
    planSummary: "Calculate required FM channel bandwidth from frequency deviation and maximum audio frequency",
  });

  pushCalcMcq(ctx, {
    slug: "cbw-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "bode-gain-bandwidth",
      carrierFreqKHz: 100,
      infoFreqKHz: 4,
      fmDeviationKHz: 20,
      gbpMHz: 4.8,
      closedLoopGain: 120,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    hiddenQuantities: ["closedLoopBandwidthKHz"],
    requiredGivens: [
      { name: "gbpMHz", value: 4.8, unit: "MHz", source: "either" },
      { name: "closedLoopGain", value: 120, source: "either" },
    ],
    targetQuantityKey: "closedLoopBandwidthKHz",
    unit: "kHz",
    stem: "An instrumentation op-amp has a gain–bandwidth product of $4.80\\text{ MHz}$ on its Bode plot. It is configured as a non-inverting amplifier with closed-loop gain $120$. Calculate the upper cutoff frequency (bandwidth) in kHz.",
    distractors: () => [
      { value: 4.8e3 / 240, rationale: "Doubles the closed-loop gain erroneously." },
      { value: 4.8e3 * 120, rationale: "Multiplies GBP by gain instead of dividing." },
      { value: 4.8e3 / 60, rationale: "Uses half the closed-loop gain." },
    ],
    workedSolution: (_q, ans) =>
      `$\\text{Bandwidth} = \\frac{4.80 \\times 10^3\\text{ kHz}}{120} = ${ans}$.`,
    planSummary: "Compute upper cutoff bandwidth of a high-gain op-amp stage from Bode response",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "cbw-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "comms-block-diagram",
      carrierFreqKHz: 200,
      infoFreqKHz: 5,
      fmDeviationKHz: 25,
      gbpMHz: 2.0,
      closedLoopGain: 50,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    targetQuantityKey: "commsStageSequence",
    stem: "In the block diagram of a 'real-time' communication system, which sequence correctly orders the functional stages from source to destination?",
    correctOption: (a) =>
      `The signal passes sequentially through ${a}.`,
    distractors: [
      { text: "Output transducer, demodulator, transmission medium, transmitter, modulator, receiver, input transducer.", rationale: "Reverses transmitter and receiver stages completely." },
      { text: "Input transducer, transmission medium, modulator, decoder, transmitter, receiver, output transducer.", rationale: "Modulation and transmission must happen BEFORE entering the transmission medium, and decoding AFTER reception." },
      { text: "Encoder, output transducer, receiver, medium, transmitter, decoder, input transducer.", rationale: "Places transducers and receiver/transmitter out of physical order." },
    ],
    workedSolution: (a) =>
      `A real-time communication link operates in the causal order ${a}.`,
    planSummary: "Identify correct stage sequence of a real-time communication system block diagram",
  });

  pushQualMcq(ctx, {
    slug: "cbw-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "comms-block-diagram",
      carrierFreqKHz: 200,
      infoFreqKHz: 5,
      fmDeviationKHz: 25,
      gbpMHz: 2.0,
      closedLoopGain: 50,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    targetQuantityKey: "satelliteAntiDesense",
    stem: "A geostationary communications satellite receives an up-link signal around $6\\text{ GHz}$ and re-transmits the down-link around $4\\text{ GHz}$. Why must satellite up-links and down-links use different carrier frequencies?",
    correctOption: (a) =>
      `Because ${a} onboard the satellite, where the outgoing broadcast is vastly stronger than the weak incoming beam.`,
    distractors: [
      { text: "Because Earth's ionosphere reflects 6 GHz back to space whereas 4 GHz travels only through copper wire.", rationale: "Both 4 GHz and 6 GHz microwaves penetrate the ionosphere cleanly via space waves." },
      { text: "Because geostationary satellites double their speed relative to Earth, causing a 2 GHz Doppler shift.", rationale: "Geostationary satellites have zero radial velocity relative to fixed ground stations." },
      { text: "Because 4 GHz waves carry no information until modulated at 6 GHz on the ground.", rationale: "Both bands carry identical modulated data; frequency separation prevents receiver de-sensing." },
    ],
    workedSolution: (a) =>
      `The signal arriving from Earth is tiny compared with the satellite's amplified broadcast; ${a}.`,
    planSummary: "Explain why satellite up-links and down-links operate on different frequencies",
  });

  pushQualMcq(ctx, {
    slug: "cbw-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "bode-gain-bandwidth",
      carrierFreqKHz: 100,
      infoFreqKHz: 4,
      fmDeviationKHz: 20,
      gbpMHz: 2.0,
      closedLoopGain: 50,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    targetQuantityKey: "bodePlotMeaning",
    stem: "How does negative feedback alter the voltage-gain versus frequency (Bode) curve of a real operational amplifier?",
    correctOption: (a) =>
      `The ${a}, trading reduced voltage gain for a proportionally wider usable bandwidth.`,
    distractors: [
      { text: "Negative feedback increases both voltage gain and bandwidth simultaneously above the open-loop curve.", rationale: "A real op-amp's closed-loop gain can never exceed the open-loop boundary; $\\text{gain} \\times \\text{bandwidth}$ stays fixed." },
      { text: "Negative feedback makes the bandwidth collapse to 10 Hz regardless of resistor values.", rationale: "Lowering closed-loop gain WIDENS bandwidth proportionally." },
      { text: "Negative feedback eliminates power-supply saturation limits so output voltage can exceed the supply rails.", rationale: "Real op-amp output still saturates near the DC power supply rails." },
    ],
    workedSolution: (a) =>
      `On the log–log Bode plot, the ${a}.`,
    planSummary: "Interpret real op-amp Bode gain-versus-frequency response with negative feedback",
  });

  pushQualMcq(ctx, {
    slug: "cbw-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "am-fm-waveforms",
      carrierFreqKHz: 80,
      infoFreqKHz: 4,
      fmDeviationKHz: 16,
      gbpMHz: 4.0,
      closedLoopGain: 40,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    targetQuantityKey: "amFmWaveformDistinction",
    stem: "Two modulated radio signals are displayed on voltage–time ($V$–$t$) graphs. How do you distinguish an AM waveform from an FM waveform visually?",
    correctOption: (a) =>
      `On a $V$–$t$ trace, ${a} while keeping peak-to-peak amplitude constant.`,
    distractors: [
      { text: "AM maintains constant amplitude with bunching crests, whereas FM varies the outer envelope height.", rationale: "That reverses AM and FM completely." },
      { text: "AM consists exclusively of digital binary pulses whereas FM uses continuous sine waves.", rationale: "Both standard AM and FM modulate continuous sinusoidal carriers." },
      { text: "AM has zero carrier cycles inside the envelope while FM has constant wavelength throughout.", rationale: "AM has uniform carrier frequency inside a varying envelope, while FM compresses and stretches carrier cycles." },
    ],
    workedSolution: (a) =>
      `Comparing $V$–$t$ traces directly shows that ${a}.`,
    planSummary: "Distinguish AM and FM voltage-time modulated waveforms visually",
  });

  // 10-11: Structured multi-part items
  pushStructured(ctx, {
    slug: "cbw-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "bode-gain-bandwidth",
      carrierFreqKHz: 100,
      infoFreqKHz: 4,
      fmDeviationKHz: 20,
      gbpMHz: 2.4,
      closedLoopGain: 60,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    hiddenQuantities: ["closedLoopBandwidthKHz", "bodePlotMeaning"],
    requiredGivens: [
      { name: "gbpMHz", value: 2.4, unit: "MHz", source: "either" },
      { name: "closedLoopGain", value: 60, source: "either" },
    ],
    stem: "The Bode frequency-response curve for a real operational amplifier gives a gain–bandwidth product of $2.40\\text{ MHz}$. An engineer configures it with negative feedback to provide a closed-loop voltage gain of $60.0$.",
    planSummary: "Analyse real op-amp Bode cutoff frequency and practical limitations beyond ideal model",
    subpartPlan: [
      "calculate closed-loop bandwidth in kHz",
      "describe how the Bode plot changes if closed-loop gain is reduced to half",
      "state two additional limitations of a real op-amp compared with an ideal op-amp",
    ],
    build: (q) => {
      const bw = fmt3(numQ(q, "closedLoopBandwidthKHz"), "kHz");
      const bode = strQ(q, "bodePlotMeaning");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the closed-loop bandwidth of this amplifier in kHz.",
            marks: 2,
            targetQuantityKey: "closedLoopBandwidthKHz",
            expectedAnswer: bw,
            workingSteps: [
              "Apply $\\text{bandwidth} = \\text{GBP} / A_{\\text{CL}}$.",
              `Calculate $2.40 \\times 10^3\\text{ kHz} / 60.0 = ${bw}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Explain how the Bode plot curve changes when the closed-loop gain is halved using feedback resistors.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "bodePlotMeaning",
            expectedAnswer: `Because the ${bode}, halving the closed-loop gain shifts the flat plateau downward and doubles the usable bandwidth.`,
            workingSteps: [
              `State ${bode}.`,
              "Conclude halving gain doubles cutoff bandwidth (to 80.0 kHz).",
            ],
          },
          {
            partId: "c",
            prompt: "State two limitations of a real operational amplifier besides its finite gain–bandwidth product.",
            marks: 2,
            targetMode: "qualitative",
            expectedAnswer: "Output voltage saturates near the DC power supply rails (clipping), and real op-amps have finite open-loop gain, finite input resistance, and non-zero output resistance (plus finite slew rate).",
            workingSteps: [
              "Limitation 1: output saturation/clipping at the power supply rails.",
              "Limitation 2: finite open-loop gain $A_{\\text{OL}}$, finite input resistance, or non-zero output resistance.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $\\text{bandwidth} = 2.40 \\times 10^6 / 60.0$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct closed-loop bandwidth ${bw}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Explains ${bode}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Concludes bandwidth doubles when gain halves.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Mentions output saturation at supply rails.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Mentions finite $A_{\\text{OL}}$, finite $R_{\\text{in}}$, or non-zero $R_{\\text{out}}$.", marks: 1 },
        ],
        workedSolution: `(a) $\\text{BW} = 2.40 \\times 10^3 / 60.0 = ${bw}$. (b) ${bode}, so halving gain doubles bandwidth. (c) Real op-amps saturate near the supply rails and have finite $A_{\\text{OL}}$, finite $R_{\\text{in}}$, and non-zero $R_{\\text{out}}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "cbw-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "am-fm-waveforms",
      carrierFreqKHz: 160,
      infoFreqKHz: 8.0,
      fmDeviationKHz: 32,
      gbpMHz: 3.0,
      closedLoopGain: 50,
      uplinkGHz: 14.0,
      downlinkGHz: 12.0,
    },
    hiddenQuantities: ["carrierFreqKHz", "amBandwidthKHz", "fmBandwidthKHz"],
    requiredGivens: [
      { name: "carrierPeriodUs", value: 6.25, unit: "µs", source: "stem" },
      { name: "infoPeriodMs", value: 0.125, unit: "ms", source: "either" },
      { name: "fmDeviationKHz", value: 32, unit: "kHz", source: "stem" },
    ],
    stem: "From a modulated radio $V$–$t$ waveform, a student measures one carrier cycle period $T_{\\text{c}} = 6.25\\text{ }\\mu\\text{s}$ and one modulating information cycle period $T_{\\text{M}} = 0.125\\text{ ms}$. The same audio signal is alternatively transmitted by FM with frequency deviation $\\Delta f = 32.0\\text{ kHz}$.",
    planSummary: "Extract carrier and information frequencies from modulated waveform and compare AM and FM bandwidths",
    subpartPlan: [
      "calculate carrier frequency in kHz from carrier period",
      "calculate AM channel bandwidth from envelope period",
      "calculate FM channel bandwidth and compare station capacity",
    ],
    build: (q) => {
      const fc = fmt3(numQ(q, "carrierFreqKHz"), "kHz");
      const bwAm = fmt3(numQ(q, "amBandwidthKHz"), "kHz");
      const bwFm = fmt3(numQ(q, "fmBandwidthKHz"), "kHz");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the carrier frequency $f_{\\text{c}}$ in kHz.",
            marks: 1,
            targetQuantityKey: "carrierFreqKHz",
            expectedAnswer: fc,
            workingSteps: [`$f_{\\text{c}} = 1 / (6.25 \\times 10^{-6}\\text{ s}) = ${fc}$.`],
          },
          {
            partId: "b",
            prompt: "Find the information frequency $f_{\\text{M}}$ and hence calculate the required AM bandwidth.",
            marks: 2,
            targetQuantityKey: "amBandwidthKHz",
            expectedAnswer: bwAm,
            workingSteps: [
              "$f_{\\text{M}} = 1 / (0.125 \\times 10^{-3}\\text{ s}) = 8.00\\text{ kHz}$.",
              `AM bandwidth $= 2 f_{\\text{M}} = ${bwAm}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the FM channel bandwidth for $\\Delta f = 32.0\\text{ kHz}$ and state one trade-off between AM and FM.",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "fmBandwidthKHz",
            expectedAnswer: `${bwFm}; FM offers much stronger noise immunity than AM because noise mostly spikes amplitude, but FM requires a much wider bandwidth so fewer channels fit in a given frequency band.`,
            workingSteps: [
              `Apply $2(\\Delta f + f_{\\text{M}}) = 2(32.0 + 8.00) = ${bwFm}$.`,
              "Contrast FM noise immunity with AM bandwidth economy.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct carrier frequency ${fc}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Finds $f_{\\text{M}} = 8.00\\text{ kHz}$ and doubles for AM.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct AM bandwidth ${bwAm}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct FM bandwidth ${bwFm}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes FM resists amplitude noise better while AM uses narrower bandwidth allowing more stations.", marks: 1 },
        ],
        workedSolution: `(a) $f_{\\text{c}} = ${fc}$. (b) $f_{\\text{M}} = 8.00\\text{ kHz} \\Rightarrow \\text{BW}_{\\text{AM}} = ${bwAm}$. (c) $\\text{BW}_{\\text{FM}} = 2(32.0 + 8.00) = ${bwFm}$; FM rejects amplitude noise better at the cost of wider channel bandwidth.`,
      };
    },
  });

  // 12: Authentic 6-mark LoR (AQA 3.13.6.1–3.13.6.4 Real-time comms, satellite anti-desensing, media & AM/FM)
  pushSixMarkLor(ctx, {
    slug: "cbw-lor-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    scenarioSpec: {
      kind,
      mode: "comms-block-diagram",
      carrierFreqKHz: 200,
      infoFreqKHz: 5,
      fmDeviationKHz: 25,
      gbpMHz: 2.0,
      closedLoopGain: 50,
      uplinkGHz: 6.0,
      downlinkGHz: 4.0,
    },
    targetQuantityKey: "commsLorSummary",
    stem: "Modern global data networks combine real-time communication chains, geostationary microwave satellites, optical fibres, and modulated radio links.",
    prompt: "Describe the purpose of each stage in a real-time communication system block diagram, explain why satellite transponders use different up-link and down-link frequencies, and compare optical fibre with satellite/radio transmission in terms of data capacity, cost, and security.",
    expectedAnswer: (anchor) =>
      `A complete telecommunications link integrates ${anchor}. An input transducer converts sound or data into an electrical signal, an encoder/modulator impresses it onto a carrier (AM or FM), a transmitter boosts power into the medium, and a receiver, demodulator/decoder, and output transducer recover the original information. Satellites separate up-link (e.g. 6 GHz) and down-link (e.g. 4 GHz) bands so the powerful outgoing transmitter does not de-sense the sensitive incoming receiver. Optical fibre delivers enormous bandwidth/data capacity and high security (very hard to tap) with low attenuation, whereas satellites/radio cost less to reach remote or mobile users over vast coverage areas but offer lower per-channel security and finite shared RF bandwidth.`,
    workingSteps: [
      "Outline all real-time block-diagram stages: input transducer, encoder/modulator, transmitter, transmission medium, receiver, decoder/demodulator, output transducer.",
      "Explain satellite frequency separation: strong re-transmitted down-link would overwhelm (de-sense) the satellite's sensitive up-link receiver if both used the same frequency.",
      "Compare AM vs FM modulation principles and bandwidth requirements ($2 f_{\\text{M}}$ vs $2(\\Delta f + f_{\\text{M}})$).",
      "Compare transmission media (optic fibre vs copper wire vs radio/satellite) explicitly across data transmission rate/bandwidth, installation/operating cost, and security.",
    ],
    criteriaSix: [
      "L1: Identifies the transmitter-side stages and their purposes: input transducer (converts information to electrical signal), encoder/modulator (impresses signal on carrier), and transmitter (amplifies/launches signal).",
      "L1: Identifies the medium and receiver-side stages: transmission medium carries signal to receiver, decoder/demodulator extracts information, and output transducer reproduces original form.",
      "L2: Explains satellite anti-desensing: up-link and down-link use different frequencies (e.g. 6 GHz / 4 GHz) so the high-power transmitter does not swamp/de-sense the sensitive receiver.",
      "L2: Distinguishes AM (amplitude varies, bandwidth $2 f_{\\text{M}}$) and FM (frequency varies, bandwidth $2(\\Delta f + f_{\\text{M}})$, better noise immunity).",
      "L3: Evaluates data capacity and bandwidth: optic fibre provides vastly higher carrier frequency and bandwidth/data capacity than copper wire or shared RF/satellite channels.",
      "L3: Evaluates cost and security: optic fibre is highly secure against eavesdropping (no radiated EM leakage) but expensive to lay to remote/mobile sites, whereas radio/satellite links reach remote/mobile users widely at lower local infrastructure cost but require encryption for security.",
    ],
    workedSolution: (anchor) =>
      `Real-time telecommunications unite ${anchor}: input transducer $\\to$ encoder/modulator $\\to$ transmitter $\\to$ medium $\\to$ receiver $\\to$ demodulator/decoder $\\to$ output transducer. Satellites separate up-link and down-link bands so the powerful transmitter does not de-sense the sensitive receiver. Comparing media, optic fibre achieves supreme bandwidth/data rate and security, while radio/satellite links offer wide remote/mobile coverage with shared spectrum and greater interception risk.`,
    planSummary: "Extended level-of-response synthesis of real-time comms block stages, satellite links and media trade-offs",
  });
}

/* ========================================================================== */
/*  14. al-og-eng-nonuniform-angular-graphs (12 items — Option 3.11.1.3)      */
/*  Closes the sole remaining PARTIAL in 3.11 Engineering -> 12/12 FULL!      */
/* ========================================================================== */

function addEngNonuniformAngularItems(ctx: BuilderCtx): void {
  const kind: AlevelOptionsGapsKind = "al-og-eng-nonuniform-angular-graphs";
  const sub: OptionSubtopicId = "alevel-3-11-engineering-physics";
  const domain: PhysicsDomainId = "mechanics";
  const conceptId = "eng-nonuniform-angular-graphs-analogy";

  // 1-5: Quantitative MCQs
  pushCalcMcq(ctx, {
    slug: "nua-mcq-01",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "alpha-t-torque-impulse",
      omega0RadS: 5,
      omegaPeakRadS: 50,
      t1S: 4.0,
      t2S: 10.0,
      tangentTimeS: 1.5,
      alphaPeakRadS2: 8.0,
      momentOfInertiaKgM2: 3.0,
    },
    hiddenQuantities: ["deltaOmegaFromAlphaGraph"],
    requiredGivens: [
      { name: "alphaPeakRadS2", value: 8.0, unit: "rad s⁻²", source: "either" },
      { name: "t2S", value: 10.0, unit: "s", source: "either" },
    ],
    targetQuantityKey: "deltaOmegaFromAlphaGraph",
    unit: "rad s⁻¹",
    stem: "A rotor undergoes a non-uniform angular acceleration pulse whose $\\alpha$–$t$ graph forms a triangle rising from $0$ to a peak of $8.00\\text{ rad s}^{-2}$ at $t = 4.00\\text{ s}$ and returning linearly to $0$ at $t = 10.0\\text{ s}$. Calculate the total change in angular velocity $\\Delta\\omega$ over the $10.0\\text{ s}$ pulse.",
    distractors: () => [
      { value: 8.0 * 10.0, rationale: "Uses rectangular area $\\alpha_{\\text{peak}} t_2$ instead of triangular area $\\frac{1}{2}\\alpha_{\\text{peak}} t_2$." },
      { value: 8.0 / 4.0, rationale: "Takes the gradient $\\Delta\\alpha / \\Delta t$ instead of the area under the $\\alpha$–$t$ graph." },
      { value: 0.5 * 8.0 * 4.0, rationale: "Integrates only the rising leg ($0$ to $4.00\\text{ s}$) instead of the full $10.0\\text{ s}$ triangle." },
    ],
    workedSolution: (_q, ans) =>
      `Area beneath an $\\alpha$–$t$ graph equals $\\Delta\\omega$: $\\Delta\\omega = \\frac{1}{2} \\times 10.0\\text{ s} \\times 8.00\\text{ rad s}^{-2} = ${ans}$.`,
    planSummary: "Compute change in angular velocity from triangular area under alpha-time graph",
  });

  pushCalcMcq(ctx, {
    slug: "nua-mcq-02",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "alpha-t-torque-impulse",
      omega0RadS: 6,
      omegaPeakRadS: 60,
      t1S: 3.0,
      t2S: 8.0,
      tangentTimeS: 1.5,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.5,
    },
    hiddenQuantities: ["angularImpulseNms"],
    requiredGivens: [
      { name: "alphaPeakRadS2", value: 12.0, unit: "rad s⁻²", source: "either" },
      { name: "t2S", value: 8.0, unit: "s", source: "either" },
      { name: "momentOfInertiaKgM2", value: 2.5, unit: "kg m²", source: "stem" },
    ],
    targetQuantityKey: "angularImpulseNms",
    unit: "N m s",
    stem: "A flywheel of moment of inertia $I = 2.50\\text{ kg m}^2$ experiences the triangular non-uniform $\\alpha$–$t$ pulse shown (peak $\\alpha = 12.0\\text{ rad s}^{-2}$, total duration $8.00\\text{ s}$). Calculate the net angular impulse delivered to the flywheel.",
    distractors: () => [
      { value: 0.5 * 12.0 * 8.0, rationale: "Computes $\\Delta\\omega = 48.0\\text{ rad s}^{-1}$ without multiplying by $I = 2.50\\text{ kg m}^2$." },
      { value: 2.5 * 12.0 * 8.0, rationale: "Forgets the $\\frac{1}{2}$ factor for the triangular area." },
      { value: 2.5 * 12.0, rationale: "Calculates peak torque $I\\alpha_{\\text{peak}}$ instead of angular impulse $I\\Delta\\omega$." },
    ],
    workedSolution: (_q, ans) =>
      `$\\Delta\\omega = \\frac{1}{2} \\times 8.00 \\times 12.0 = 48.0\\text{ rad s}^{-1}$. Angular impulse $= \\Delta(I\\omega) = 2.50 \\times 48.0 = ${ans}$.`,
    planSummary: "Calculate angular impulse delivered to a flywheel from non-uniform alpha-time area",
  });

  pushCalcMcq(ctx, {
    slug: "nua-mcq-03",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 10,
      omegaPeakRadS: 70,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.5,
    },
    hiddenQuantities: ["instantaneousAlphaRadS2"],
    requiredGivens: [
      { name: "omega0RadS", value: 10, unit: "rad s⁻¹", source: "either" },
      { name: "omegaPeakRadS", value: 70, unit: "rad s⁻¹", source: "either" },
      { name: "t1S", value: 6.0, unit: "s", source: "stem" },
      { name: "tangentTimeS", value: 2.0, unit: "s", source: "stem" },
    ],
    targetQuantityKey: "instantaneousAlphaRadS2",
    unit: "rad s⁻²",
    stem: "A motor shaft accelerates non-uniformly from $\\omega_0 = 10.0\\text{ rad s}^{-1}$ to steady speed $\\omega_{\\text{p}} = 70.0\\text{ rad s}^{-1}$ over $t_1 = 6.00\\text{ s}$ along the smooth curve $\\omega(t) = 10.0 + 60.0\\left[2(t/6.00) - (t/6.00)^2\\right]$. A tangent drawn at $t = 2.00\\text{ s}$ rises by $\\Delta\\omega = 40.0\\text{ rad s}^{-1}$ over $\\Delta t = 3.00\\text{ s}$. What is the instantaneous angular acceleration at $t = 2.00\\text{ s}$?",
    distractors: () => [
      { value: (70 - 10) / 6.0, rationale: "Calculates the average acceleration over $[0, 6.00\\text{ s}]$ instead of the tangent gradient at $2.00\\text{ s}$." },
      { value: (2 * 60) / 6.0, rationale: "Computes the initial angular acceleration at $t = 0$ rather than at $t = 2.00\\text{ s}$." },
      { value: 3.0 / 40.0, rationale: "Inverts the tangent gradient as $\\Delta t / \\Delta\\omega$." },
    ],
    workedSolution: (_q, ans) =>
      `Instantaneous angular acceleration equals the gradient of the tangent to the $\\omega$–$t$ curve: $\\alpha = \\frac{\\Delta\\omega}{\\Delta t} = \\frac{40.0}{3.00} = ${ans}$ (matching $\\frac{2(60.0)}{6.00}(1 - 2.00/6.00) = ${ans}$).`,
    planSummary: "Find instantaneous angular acceleration from tangent gradient on non-uniform omega-time curve",
  });

  pushCalcMcq(ctx, {
    slug: "nua-mcq-04",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 0,
      omegaPeakRadS: 60,
      t1S: 6.0,
      t2S: 10.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 10.0,
      momentOfInertiaKgM2: 4.0,
    },
    hiddenQuantities: ["totalThetaRad"],
    requiredGivens: [
      { name: "omegaPeakRadS", value: 60, unit: "rad s⁻¹", source: "either" },
      { name: "t1S", value: 6.0, unit: "s", source: "stem" },
      { name: "t2S", value: 10.0, unit: "s", source: "either" },
    ],
    targetQuantityKey: "totalThetaRad",
    unit: "rad",
    stem: "Starting from rest, a turntable follows the concave-down curve shown reaching $\\omega = 60.0\\text{ rad s}^{-1}$ at $t = 6.00\\text{ s}$ (area under the curved section $= 240\\text{ rad}$), then spins steadily at $60.0\\text{ rad s}^{-1}$ until $t = 10.0\\text{ s}$. Calculate the total angular displacement $\\theta$ over the full $10.0\\text{ s}$.",
    distractors: () => [
      { value: 0.5 * 60 * 6 + 60 * 4, rationale: "Approximates the curved section as a straight triangle ($180\\text{ rad}$) instead of using the curved area ($240\\text{ rad}$)." },
      { value: 60 * 10, rationale: "Treats angular speed as constant at $60.0\\text{ rad s}^{-1}$ from $t = 0$." },
      { value: 240, rationale: "Reports only the curved-section displacement without adding the steady-speed cruise phase." },
    ],
    workedSolution: (_q, ans) =>
      `Cruise area from $6.00\\text{ s}$ to $10.0\\text{ s}$ is $60.0 \\times 4.00 = 240\\text{ rad}$. Total $\\theta = 240 + 240 = ${ans}$.`,
    planSummary: "Determine total angular displacement from combined curved and steady areas under omega-time graph",
  });

  pushCalcMcq(ctx, {
    slug: "nua-mcq-05",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 0,
      omegaPeakRadS: 45,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 15.0,
      momentOfInertiaKgM2: 2.0,
    },
    hiddenQuantities: ["totalRevolutions"],
    requiredGivens: [
      { name: "omegaPeakRadS", value: 45, unit: "rad s⁻¹", source: "either" },
      { name: "t1S", value: 6.0, unit: "s", source: "stem" },
      { name: "t2S", value: 12.0, unit: "s", source: "either" },
    ],
    targetQuantityKey: "totalRevolutions",
    unit: "rev",
    stem: "A centrifugal separator speeds smoothly from rest to $45.0\\text{ rad s}^{-1}$ in $6.00\\text{ s}$ (curved $\\omega$–$t$ area $= 180\\text{ rad}$) and runs at $45.0\\text{ rad s}^{-1}$ for a further $6.00\\text{ s}$ up to $t = 12.0\\text{ s}$. How many complete revolutions does it complete during the $12.0\\text{ s}$ interval?",
    distractors: (q) => [
      { value: numQ(q, "totalThetaRad"), rationale: "Reports angular displacement in radians instead of dividing by $2\\pi$ for revolutions." },
      { value: numQ(q, "totalThetaRad") / Math.PI, rationale: "Divides by $\\pi$ instead of $2\\pi$." },
      { value: (45 * 6) / (2 * Math.PI), rationale: "Counts only the steady-speed cruise phase." },
    ],
    workedSolution: (q, ans) =>
      `Total area $\\theta = 180 + (45.0 \\times 6.00) = ${fmtTex(numQ(q, "totalThetaRad"))}\\text{ rad}$. Revolutions $= \\frac{\\theta}{2\\pi} = ${ans}$.`,
    planSummary: "Convert total area under a non-uniform omega-time graph into revolutions",
  });

  // 6-9: Pure qualitative MCQs
  pushQualMcq(ctx, {
    slug: "nua-qual-06",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 10,
      omegaPeakRadS: 70,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.5,
    },
    targetQuantityKey: "omegaGraphMeaning",
    stem: "For any rotating shaft undergoing non-uniform angular acceleration, what physical quantities are represented by the gradient of the tangent and the area beneath its $\\omega$–$t$ graph?",
    correctOption: (a) =>
      `On an $\\omega$–$t$ plot, the ${a} in radians.`,
    distractors: [
      { text: "Gradient gives total angular displacement and area gives instantaneous angular acceleration.", rationale: "Swaps differentiation (gradient) and integration (area)." },
      { text: "Gradient gives moment of inertia and area gives rotational kinetic energy.", rationale: "Kinematics graphs of $\\omega$ vs $t$ encode $\\alpha = d\\omega/dt$ and $\\theta = \\int \\omega\\,dt$ directly." },
      { text: "Gradient gives rotational frequency and area gives net torque directly without knowing moment of inertia.", rationale: "Torque requires multiplying angular acceleration by $I$." },
    ],
    workedSolution: (a) =>
      `Just as for linear $v$–$t$ graphs, the ${a}.`,
    planSummary: "Identify physical meanings of tangent gradient and area on an omega-time graph",
  });

  pushQualMcq(ctx, {
    slug: "nua-qual-07",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "alpha-t-torque-impulse",
      omega0RadS: 5,
      omegaPeakRadS: 50,
      t1S: 4.0,
      t2S: 10.0,
      tangentTimeS: 1.5,
      alphaPeakRadS2: 8.0,
      momentOfInertiaKgM2: 3.0,
    },
    targetQuantityKey: "alphaGraphMeaning",
    stem: "What physical quantity is directly equal to the area enclosed between a non-uniform angular acceleration–time ($\\alpha$–$t$) graph and the time axis?",
    correctOption: (a) =>
      `The ${a} ($\\Delta\\omega$), which multiplied by $I$ yields the angular impulse.`,
    distractors: [
      { text: "Total angular displacement θ turned through by the shaft in radians.", rationale: "Angular displacement is the area under an $\\omega$–$t$ graph, not an $\\alpha$–$t$ graph." },
      { text: "Total rotational kinetic energy stored inside the spinning flywheel.", rationale: "Kinetic energy is $\\frac{1}{2}I\\omega^2$, not the area under $\\alpha$–$t$." },
      { text: "Instantaneous driving power delivered by the electric motor.", rationale: "Power is $P = T\\omega$." },
    ],
    workedSolution: (a) =>
      `Since $\\alpha = \\Delta\\omega / \\Delta t$, integrating gives ${a}.`,
    planSummary: "Identify physical quantity given by area under an angular acceleration-time graph",
  });

  pushQualMcq(ctx, {
    slug: "nua-qual-08",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 10,
      omegaPeakRadS: 70,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.5,
    },
    targetQuantityKey: "rotationalAnalogy",
    stem: "In the analogy between translational and rotational dynamics required by AQA Engineering Physics, which correspondence is completely correct?",
    correctOption: (a) =>
      `Across the dynamics equations, ${a}.`,
    distractors: [
      { text: "Torque parallels mass, moment of inertia parallels force, and angular speed parallels acceleration.", rationale: "Torque $T$ parallels force $F$, and moment of inertia $I$ parallels mass $m$." },
      { text: "Angular displacement parallels linear velocity while angular acceleration parallels linear impulse.", rationale: "$\\theta \\leftrightarrow s$, $\\omega \\leftrightarrow v$, and $\\alpha \\leftrightarrow a$." },
      { text: "Rotational work Tθ parallels linear power Fv while Iω parallels kinetic energy.", rationale: "$W = T\\theta \\leftrightarrow Fs$, $P = T\\omega \\leftrightarrow Fv$, and $I\\omega \\leftrightarrow mv$." },
    ],
    workedSolution: (a) =>
      `Every linear law maps directly onto its rotational counterpart: ${a} ($T = I\\alpha$, $W = T\\theta$, $P = T\\omega$, $E_{\\text{k}} = \\frac{1}{2}I\\omega^2$).`,
    planSummary: "Verify rotational-translational analogy between linear and angular dynamical quantities",
  });

  pushQualMcq(ctx, {
    slug: "nua-qual-09",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 10,
      omegaPeakRadS: 70,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.5,
    },
    targetQuantityKey: "nonUniformShapeReason",
    stem: "An electric motor applies a constant driving torque to a fan blade starting from rest, producing a concave-down $\\omega$–$t$ curve whose slope flattens to zero at steady cruise speed. Why is the angular acceleration non-uniform?",
    correctOption: (a) =>
      `The ${a} until resultant torque reaches zero at terminal angular speed.`,
    distractors: [
      { text: "The moment of inertia of the rigid steel fan increases exponentially with angular speed.", rationale: "A rigid rotor maintains constant moment of inertia $I$." },
      { text: "Angular acceleration stays strictly constant while time intervals expand nonlinearly.", rationale: "A curving slope on an $\\omega$–$t$ plot directly means $\\alpha = d\\omega/dt$ is changing." },
      { text: "Air resistance torque decreases to zero as the fan spins faster.", rationale: "Aerodynamic drag torque increases with angular speed, opposing the driving torque." },
    ],
    workedSolution: (a) =>
      `From $T_{\\text{drive}} - T_{\\text{drag}} = I\\alpha$, the ${a}.`,
    planSummary: "Explain concave-down shape of non-uniform omega-time curve via opposing drag torque",
  });

  // 10-12: Structured multi-part items
  pushStructured(ctx, {
    slug: "nua-str-10",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "omega-t-nonuniform",
      omega0RadS: 10,
      omegaPeakRadS: 70,
      t1S: 6.0,
      t2S: 12.0,
      tangentTimeS: 3.0,
      alphaPeakRadS2: 12.0,
      momentOfInertiaKgM2: 2.4,
    },
    hiddenQuantities: [
      "instantaneousAlphaRadS2",
      "netTorqueAtTangentNm",
      "nonUniformShapeReason",
    ],
    requiredGivens: [
      { name: "omega0RadS", value: 10, unit: "rad s⁻¹", source: "either" },
      { name: "omegaPeakRadS", value: 70, unit: "rad s⁻¹", source: "either" },
      { name: "t1S", value: 6.0, unit: "s", source: "stem" },
      { name: "tangentTimeS", value: 3.0, unit: "s", source: "stem" },
      { name: "momentOfInertiaKgM2", value: 2.4, unit: "kg m²", source: "stem" },
    ],
    stem: "A wind-tunnel fan of moment of inertia $I = 2.40\\text{ kg m}^2$ speeds non-uniformly from $10.0\\text{ rad s}^{-1}$ to $70.0\\text{ rad s}^{-1}$ over $t_1 = 6.00\\text{ s}$ along $\\omega(t) = 10.0 + 60.0\\left[2(t/6.00) - (t/6.00)^2\\right]$. At $t = 3.00\\text{ s}$, the tangent rises by $30.0\\text{ rad s}^{-1}$ across a $3.00\\text{ s}$ horizontal run.",
    planSummary: "Determine tangent acceleration, resultant torque and drag-torque curve shape from omega-time graph",
    subpartPlan: [
      "calculate instantaneous angular acceleration from the tangent at midpoint",
      "calculate net resultant torque acting on the fan at that instant",
      "explain qualitatively why the gradient decreases to zero by cruise speed",
    ],
    build: (q) => {
      const al = fmt3(numQ(q, "instantaneousAlphaRadS2"), "rad s⁻²");
      const torq = fmt3(numQ(q, "netTorqueAtTangentNm"), "N m");
      const why = strQ(q, "nonUniformShapeReason");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the instantaneous angular acceleration $\\alpha$ at $t = 3.00\\text{ s}$ from the tangent gradient.",
            marks: 2,
            targetQuantityKey: "instantaneousAlphaRadS2",
            expectedAnswer: al,
            workingSteps: [
              "Apply $\\alpha = \\Delta\\omega / \\Delta t$ along the tangent line.",
              `Evaluate $30.0 / 3.00 = ${al}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the net resultant torque acting on the fan at $t = 3.00\\text{ s}$.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "netTorqueAtTangentNm",
            expectedAnswer: torq,
            workingSteps: [`Use $T = I\\alpha = 2.40 \\times 10.0 = ${torq}$.`],
          },
          {
            partId: "c",
            prompt: "Explain why the gradient of the $\\omega$–$t$ curve decreases smoothly to zero by $t = 6.00\\text{ s}$ even though the motor supplies a constant driving torque.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "nonUniformShapeReason",
            expectedAnswer: `As speed increases, aerodynamic drag torque increases so the ${why}, making resultant torque and $\\alpha$ zero at steady cruise speed.`,
            workingSteps: [
              "State resistive air-drag torque rises with angular speed $\\omega$.",
              `Explain ${why}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses tangent gradient $\\Delta\\omega / \\Delta t = 30.0 / 3.00$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct angular acceleration ${al}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Substitutes into $T = I\\alpha$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct net torque ${torq}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes resistive drag torque increases as $\\omega$ rises.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${why}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\alpha = 30.0 / 3.00 = ${al}$. (b) $T = 2.40 \\times 10.0 = ${torq}$. (c) ${why}.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "nua-str-11",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "alpha-t-torque-impulse",
      omega0RadS: 10,
      omegaPeakRadS: 50,
      t1S: 4.0,
      t2S: 8.0,
      tangentTimeS: 2.0,
      alphaPeakRadS2: 10.0,
      momentOfInertiaKgM2: 3.0,
    },
    hiddenQuantities: [
      "deltaOmegaFromAlphaGraph",
      "finalOmegaFromAlphaGraph",
      "deltaRotationalKeJ",
    ],
    requiredGivens: [
      { name: "omega0RadS", value: 10, unit: "rad s⁻¹", source: "stem" },
      { name: "alphaPeakRadS2", value: 10.0, unit: "rad s⁻²", source: "either" },
      { name: "t2S", value: 8.0, unit: "s", source: "either" },
      { name: "momentOfInertiaKgM2", value: 3.0, unit: "kg m²", source: "stem" },
    ],
    stem: "A press flywheel of moment of inertia $3.00\\text{ kg m}^2$ is initially spinning at $\\omega_0 = 10.0\\text{ rad s}^{-1}$. A drive clutch applies a non-uniform triangular $\\alpha$–$t$ pulse peaking at $10.0\\text{ rad s}^{-2}$ and lasting $8.00\\text{ s}$.",
    planSummary: "Integrate triangular alpha-time graph to find final angular velocity and rotational energy gain",
    subpartPlan: [
      "calculate change in angular velocity from area under the alpha-time pulse",
      "determine final angular speed after the pulse",
      "calculate increase in rotational kinetic energy of the flywheel",
    ],
    build: (q) => {
      const dW = fmt3(numQ(q, "deltaOmegaFromAlphaGraph"), "rad s⁻¹");
      const wFin = fmt3(numQ(q, "finalOmegaFromAlphaGraph"), "rad s⁻¹");
      const dKe = fmt3(numQ(q, "deltaRotationalKeJ"), "J");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the change in angular velocity $\\Delta\\omega$ from the area under the $\\alpha$–$t$ graph.",
            marks: 2,
            targetQuantityKey: "deltaOmegaFromAlphaGraph",
            expectedAnswer: dW,
            workingSteps: [`Area $= \\frac{1}{2} \\times 8.00 \\times 10.0 = ${dW}$.`],
          },
          {
            partId: "b",
            prompt: "Determine the final angular velocity of the flywheel at $t = 8.00\\text{ s}$.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "finalOmegaFromAlphaGraph",
            expectedAnswer: wFin,
            workingSteps: [`$\\omega_{\\text{final}} = 10.0 + 40.0 = ${wFin}$.`],
          },
          {
            partId: "c",
            prompt: "Calculate the gain in rotational kinetic energy $\\Delta E_{\\text{k}}$ of the flywheel during the pulse.",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "deltaRotationalKeJ",
            expectedAnswer: dKe,
            workingSteps: [
              "Apply $\\Delta E_{\\text{k}} = \\frac{1}{2}I(\\omega_{\\text{final}}^2 - \\omega_0^2)$.",
              `Evaluate $0.5 \\times 3.00 \\times (50.0^2 - 10.0^2) = 1.50 \\times 2400 = ${dKe}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses triangular area $\\frac{1}{2} \\times 8.00 \\times 10.0$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct change in angular velocity ${dW}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct final angular velocity ${wFin}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Substitutes into $\\frac{1}{2}I(\\omega_{\\text{final}}^2 - \\omega_0^2)$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct rotational KE gain ${dKe}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\Delta\\omega = \\frac{1}{2}(8.00)(10.0) = ${dW}$. (b) $\\omega_{\\text{final}} = ${wFin}$. (c) $\\Delta E_{\\text{k}} = \\frac{1}{2}(3.00)(2500 - 100) = ${dKe}$.`,
      };
    },
  });

  pushStructured(ctx, {
    slug: "nua-str-12",
    conceptId,
    kind,
    domain,
    subtopicId: sub,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "alpha-t-torque-impulse",
      omega0RadS: 0,
      omegaPeakRadS: 48,
      t1S: 3.0,
      t2S: 6.0,
      tangentTimeS: 1.5,
      alphaPeakRadS2: 16.0,
      momentOfInertiaKgM2: 4.5,
    },
    hiddenQuantities: ["peakTorqueNm", "angularImpulseNms", "rotationalAnalogy"],
    requiredGivens: [
      { name: "alphaPeakRadS2", value: 16.0, unit: "rad s⁻²", source: "either" },
      { name: "t2S", value: 6.0, unit: "s", source: "either" },
      { name: "momentOfInertiaKgM2", value: 4.5, unit: "kg m²", source: "stem" },
    ],
    stem: `A winch drum of moment of inertia $I = 4.50\\text{ kg m}^2$ lifts a load in a laboratory test rig ($g = ${ALEVEL_OG_GRAVITY_MS2}\\text{ m s}^{-2}$). Starting from rest, its non-uniform $\\alpha$–$t$ pulse forms a triangle peaking at $16.0\\text{ rad s}^{-2}$ and returning to zero at $t = 6.00\\text{ s}$.`,
    planSummary: "Calculate peak torque and angular impulse and complete rotational-translational analogy table",
    subpartPlan: [
      "calculate peak resultant torque on the winch drum",
      "calculate total angular impulse delivered during the pulse",
      "state the linear-motion analogues of torque, moment of inertia, and angular momentum",
    ],
    build: (q) => {
      const tPeak = fmt3(numQ(q, "peakTorqueNm"), "N m");
      const imp = fmt3(numQ(q, "angularImpulseNms"), "N m s");
      const ana = strQ(q, "rotationalAnalogy");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak resultant torque $T_{\\text{peak}}$ acting on the drum.",
            marks: 1,
            targetQuantityKey: "peakTorqueNm",
            expectedAnswer: tPeak,
            workingSteps: [`$T_{\\text{peak}} = I\\alpha_{\\text{peak}} = 4.50 \\times 16.0 = ${tPeak}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the total angular impulse delivered to the drum over the $6.00\\text{ s}$ pulse.",
            marks: 2,
            targetQuantityKey: "angularImpulseNms",
            expectedAnswer: imp,
            workingSteps: [
              "Area under $\\alpha$–$t$: $\\Delta\\omega = \\frac{1}{2} \\times 6.00 \\times 16.0 = 48.0\\text{ rad s}^{-1}$.",
              `Angular impulse $= I\\Delta\\omega = 4.50 \\times 48.0 = ${imp}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the translational dynamics analogues of torque ($T$), moment of inertia ($I$), and angular momentum ($I\\omega$).",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "rotationalAnalogy",
            expectedAnswer: `In the translational–rotational analogy, ${ana} ($mv$).`,
            workingSteps: [
              `State ${ana}.`,
              "Link $T = I\\alpha$ to $F = ma$ and $T\\Delta t = \\Delta(I\\omega)$ to $F\\Delta t = \\Delta(mv)$.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct peak torque ${tPeak}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Calculates $\\Delta\\omega = 48.0\\text{ rad s}^{-1}$ and multiplies by $I = 4.50\\text{ kg m}^2$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct angular impulse ${imp}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${ana}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Matches angular impulse $T\\Delta t = \\Delta(I\\omega)$ to linear impulse $F\\Delta t = \\Delta(mv)$.", marks: 1 },
        ],
        workedSolution: `(a) $T_{\\text{peak}} = 4.50 \\times 16.0 = ${tPeak}$. (b) $\\Delta\\omega = 48.0\\text{ rad s}^{-1} \\Rightarrow \\text{impulse} = ${imp}$. (c) ${ana}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  Public Generator Entrypoint (168 Verified Candidates = 14 x 12)           */
/* ========================================================================== */

export function generateAlevelOptionsGapsCandidates(
  options: GenerateAlevelOptionsGapsOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED;
  const generatorModel =
    options.generatorModel ?? ALEVEL_OPTIONS_GAPS_DEFAULT_MODEL;
  let offset = 0;

  const ctx: BuilderCtx = {
    nextSeed: () => {
      const s = baseSeed + offset;
      offset += 1;
      return s;
    },
    generatorModel,
    items: [],
  };

  // Option 3.10 Medical Physics (6 plugins x 12 = 72 items — closes all 7 missing subsections)
  addMedEcgItems(ctx);
  addMedEndoscopyItems(ctx);
  addMedMriItems(ctx);
  addMedEarItems(ctx);
  addMedXrayFtpCtItems(ctx);
  addMedTracersPmtRadioItems(ctx);

  // Option 3.9 Astrophysics (3 plugins x 12 = 36 items — closes 3.9.2.4, 3.9.3.2 & partials)
  addAstroSpectralBalmerItems(ctx);
  addAstroHrBlackbodyItems(ctx);
  addAstroBigBangBinariesItems(ctx);

  // Option 3.12 Turning Points (2 plugins x 12 = 24 items — closes 3.12.1.1 & 3.12.2.4 + 3.12.3.5)
  addTpUvPlanckItems(ctx);
  addTpDischargeRelMassItems(ctx);

  // Option 3.13 Electronics (2 plugins x 12 = 24 items — closes 3.13.1.4 & 3.13.6.1 + Bode/MOSFET/AM-FM)
  addElecHallMosfetItems(ctx);
  addElecCommsBodeItems(ctx);

  // Option 3.11 Engineering Physics (1 plugin x 12 = 12 items — closes 3.11.1.3 -> 12/12 FULL)
  addEngNonuniformAngularItems(ctx);

  return ctx.items;
}
