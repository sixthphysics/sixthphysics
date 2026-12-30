import {
  IB_CDE_COULOMB_K,
  IB_CDE_ELEMENTARY_CHARGE_C,
  IB_CDE_ELECTRON_MASS_KG,
  IB_CDE_EPSILON_0,
  IB_CDE_LY_PER_PC,
  IB_CDE_MU_0,
  IB_CDE_PC_M,
  IB_CDE_PLANCK_JS,
  IB_CDE_SOLAR_LUMINOSITY_W,
  IB_CDE_SOLAR_RADIUS_M,
  IB_CDE_SPEED_OF_LIGHT_MS,
  IB_CDE_STEFAN_SIGMA,
  IB_CDE_WIEN_CONST_MK,
  IB_CORE_CDE_PLUGINS_BY_KIND,
  type IbCoreCdeKind,
} from "@/lib/visuals/ib-core-cde";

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

export const IB_CORE_CDE_DEFAULT_BASE_SEED = 82_000_000;
export const IB_CORE_CDE_ID_PREFIX = "sp-v3-ib-cde";
export const IB_CORE_CDE_DEFAULT_MODEL =
  "deterministic-ib-core-cde-v3/1.0.0";

export interface GenerateIbCoreCdeOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

type IbCdeLevel = "SL" | "HL";

type IbCdeTopicId = "ib-theme-c" | "ib-theme-d" | "ib-theme-e";

type IbCdeSubtopicId =
  | "ib-c5-doppler-effect"
  | "ib-d2-electric-magnetic-fields"
  | "ib-d3-motion-em-fields"
  | "ib-e1-structure-atom"
  | "ib-e2-quantum-physics"
  | "ib-e5-fusion-stars";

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

function fmtInt(value: number, unit?: string): string {
  const n = Math.round(value);
  return unit ? `${n} ${unit}` : String(n);
}

function solveKind(
  kind: IbCoreCdeKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  const plugin = IB_CORE_CDE_PLUGINS_BY_KIND[kind];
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

function ibTag(
  level: IbCdeLevel,
  topicId: IbCdeTopicId,
  subtopicId: IbCdeSubtopicId,
): SyllabusTag[] {
  return [{ syllabus: "ib", level, topicId, subtopicId }];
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
  if (Math.abs(a - b) / scale < 0.03) return false;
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
  kind: IbCoreCdeKind;
  domain: PhysicsDomainId;
  level: IbCdeLevel;
  topicId: IbCdeTopicId;
  subtopicId: IbCdeSubtopicId;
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
    id: `${IB_CORE_CDE_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: ibTag(args.level, args.topicId, args.subtopicId),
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
        "prefix or unit conversion error",
        "sign or trigonometric factor omission",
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
  kind: IbCoreCdeKind;
  domain: PhysicsDomainId;
  level: IbCdeLevel;
  topicId: IbCdeTopicId;
  subtopicId: IbCdeSubtopicId;
  difficulty: QuestionDifficulty;
  questionStyle?: "qualitative" | "definition";
  scenarioSpec: Record<string, unknown>;
  targetQuantityKey: string;
  extraHidden?: string[];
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
    id: `${IB_CORE_CDE_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: ibTag(args.level, args.topicId, args.subtopicId),
    format: "mcq",
    questionStyle: args.questionStyle ?? "qualitative",
    difficulty: args.difficulty,
    domain: args.domain,
    scenarioSpec: args.scenarioSpec,
    hiddenQuantities: [args.targetQuantityKey, ...(args.extraHidden ?? [])],
    requiredGivens: [],
    questionPlan: {
      targetSummary: args.planSummary,
      distractorStrategy: [
        "reversed physical relationship",
        "confused wave or field mechanism",
        "common conceptual misconception",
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
        criterion: `Correctly identifies that ${anchor}.`,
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
  kind: IbCoreCdeKind;
  domain: PhysicsDomainId;
  level: IbCdeLevel;
  topicId: IbCdeTopicId;
  subtopicId: IbCdeSubtopicId;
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
    id: `${IB_CORE_CDE_ID_PREFIX}-${args.slug}`,
    conceptId: args.conceptId,
    templateArchetype: args.kind,
    seed,
    syllabi: ibTag(args.level, args.topicId, args.subtopicId),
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

/* ========================================================================== */
/*  1. ib-c5-doppler-light-wavefronts (12 items: 7 SL + 5 HL — C.5)           */
/* ========================================================================== */

function addC5DopplerItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-c5-doppler-light-wavefronts";
  const domain: PhysicsDomainId = "waves";
  const topicId: IbCdeTopicId = "ib-theme-c";
  const subtopicId: IbCdeSubtopicId = "ib-c5-doppler-effect";
  const conceptId = "ib-doppler-wavefronts-spectral-shifts";

  // 1 (SL Calc MCQ): Radial recession speed from stellar H-alpha shift
  pushCalcMcq(ctx, {
    slug: "c5-mcq-01",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "spectral-line-shift",
      direction: "receding",
      waveSpeedMs: 340,
      sourceFreqHz: 500,
      moverSpeedMs: 25,
      restWavelengthNm: 656.0,
      radialSpeedKms: 732,
    },
    hiddenQuantities: ["radialSpeedKms", "radialSpeedMs"],
    requiredGivens: [
      { name: "restWavelengthNm", value: 656.0, unit: "nm", source: "either" },
      { name: "deltaLambdaNm", value: 1.6, unit: "nm", source: "stem" },
    ],
    targetQuantityKey: "radialSpeedKms",
    unit: "km s⁻¹",
    stem: "A hydrogen absorption line measured at rest in a laboratory at $\\lambda = 656.0\\text{ nm}$ is observed in the spectrum of a distant star shifted toward longer wavelengths by $\\Delta\\lambda = 1.60\\text{ nm}$. Using $\\frac{\\Delta\\lambda}{\\lambda} \\approx \\frac{v}{c}$, what is the recession speed $v$ of the star relative to Earth?",
    distractors: (q) => [
      {
        value: numQ(q, "radialSpeedKms") * 0.5,
        rationale: "Applies an unrequired factor of two as if the light were reflected by radar.",
      },
      {
        value: numQ(q, "radialSpeedKms") * 10,
        rationale: "Misplaces a power of ten when converting between metres and kilometres.",
      },
      {
        value: (656.0 / 1.6) * 3.0e5 / 1e3,
        rationale: "Inverts the wavelength ratio before multiplying by the speed of light.",
      },
    ],
    workedSolution: (_q, ans) =>
      `From $\\frac{\\Delta\\lambda}{\\lambda} \\approx \\frac{v}{c}$, we have $v = c\\frac{\\Delta\\lambda}{\\lambda} = 3.00 \\times 10^8 \\times \\frac{1.60}{656.0} = 7.32 \\times 10^5\\text{ m s}^{-1} = ${ans}$.`,
    planSummary: "Compute stellar radial speed from optical spectral line redshift",
  });

  // 2 (SL Calc MCQ): Wavelength shift of approaching star
  pushCalcMcq(ctx, {
    slug: "c5-mcq-02",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "spectral-line-shift",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 500,
      moverSpeedMs: 25,
      restWavelengthNm: 486.0,
      radialSpeedKms: 460,
    },
    hiddenQuantities: ["deltaLambdaNm", "shiftedWavelengthNm"],
    requiredGivens: [
      { name: "restWavelengthNm", value: 486.0, unit: "nm", source: "either" },
      { name: "radialSpeedKms", value: 460, unit: "km s⁻¹", source: "either" },
    ],
    targetQuantityKey: "deltaLambdaNm",
    unit: "nm",
    stem: "A star approaches an observer on Earth with a radial speed of $460\\text{ km s}^{-1}$. A spectral absorption line has a laboratory wavelength of $486.0\\text{ nm}$. What is the magnitude of the wavelength shift $\\Delta\\lambda$ observed?",
    distractors: (q) => [
      {
        value: numQ(q, "deltaLambdaNm") * 1000,
        rationale: "Omits the conversion from kilometres per second to metres per second.",
      },
      {
        value: numQ(q, "deltaLambdaNm") * 0.5,
        rationale: "Divides the non-relativistic Doppler shift by two.",
      },
      {
        value: numQ(q, "deltaLambdaNm") * 2,
        rationale: "Doubles the shift as if analysing a reflected radar pulse.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Convert $v = 4.60 \\times 10^5\\text{ m s}^{-1}$. Then $\\Delta\\lambda \\approx \\lambda\\frac{v}{c} = 486.0 \\times \\frac{4.60 \\times 10^5}{3.00 \\times 10^8} = ${ans}$.`,
    planSummary: "Calculate electromagnetic wavelength shift for an approaching star",
  });

  // 3 (HL Calc MCQ): Strictly single-mover acoustic moving source approaching
  pushCalcMcq(ctx, {
    slug: "c5-mcq-03",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "moving-source-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 680,
      moverSpeedMs: 28,
      restWavelengthNm: 656,
      radialSpeedKms: 520,
    },
    hiddenQuantities: ["approachSourceFreqHz", "recedeSourceFreqHz"],
    requiredGivens: [
      { name: "sourceFreqHz", value: 680, unit: "Hz", source: "either" },
      { name: "moverSpeedMs", value: 28, unit: "m s⁻¹", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    targetQuantityKey: "approachSourceFreqHz",
    unit: "Hz",
    stem: "An emergency vehicle emits a constant siren tone of frequency $680\\text{ Hz}$ while travelling directly toward a stationary pedestrian at $28.0\\text{ m s}^{-1}$. Taking the speed of sound in air as $340\\text{ m s}^{-1}$, what frequency does the pedestrian hear?",
    distractors: (q) => [
      {
        value: numQ(q, "recedeSourceFreqHz"),
        rationale: "Uses the receding-source plus sign in the denominator instead of the approaching minus sign.",
      },
      {
        value: numQ(q, "approachObserverFreqHz"),
        rationale: "Applies the moving-observer equation instead of the moving-source equation.",
      },
      {
        value: 680 * (340 - 28) / 340,
        rationale: "Uses the receding-observer factor, lowering the pitch instead of raising it.",
      },
    ],
    workedSolution: (_q, ans) =>
      `For a moving source approaching a stationary observer, $f' = f\\frac{v}{v - u_{\\text{s}}} = 680 \\times \\frac{340}{340 - 28.0} = ${ans}$.`,
    planSummary: "Calculate observed acoustic frequency for a single approaching sound source",
  });

  // 4 (HL Calc MCQ): Strictly single-mover acoustic moving observer receding
  pushCalcMcq(ctx, {
    slug: "c5-mcq-04",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "moving-observer-wavefronts",
      direction: "receding",
      waveSpeedMs: 340,
      sourceFreqHz: 440,
      moverSpeedMs: 34,
      restWavelengthNm: 589,
      radialSpeedKms: 520,
    },
    hiddenQuantities: ["recedeObserverFreqHz", "approachObserverFreqHz"],
    requiredGivens: [
      { name: "sourceFreqHz", value: 440, unit: "Hz", source: "either" },
      { name: "moverSpeedMs", value: 34, unit: "m s⁻¹", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    targetQuantityKey: "recedeObserverFreqHz",
    unit: "Hz",
    stem: "A stationary coastal foghorn sounds continuously at $440\\text{ Hz}$ while a boat moves directly away from it at $34.0\\text{ m s}^{-1}$. Given the speed of sound in air is $340\\text{ m s}^{-1}$, what frequency is detected on the boat?",
    distractors: (q) => [
      {
        value: numQ(q, "approachObserverFreqHz"),
        rationale: "Adds the observer speed instead of subtracting it for recession.",
      },
      {
        value: numQ(q, "recedeSourceFreqHz"),
        rationale: "Applies the moving-source formula instead of the moving-observer formula.",
      },
      {
        value: 440 * (340 / (340 - 34)),
        rationale: "Applies the approaching-source formula, raising the frequency instead of lowering it.",
      },
    ],
    workedSolution: (_q, ans) =>
      `For a moving observer receding from a stationary source, $f' = f\\frac{v - u_{\\text{o}}}{v} = 440 \\times \\frac{340 - 34.0}{340} = ${ans}$.`,
    planSummary: "Calculate observed acoustic frequency for a single receding observer",
  });

  // 5 (SL Qual MCQ): Moving-source wavefront diagram
  pushQualMcq(ctx, {
    slug: "c5-qual-05",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "moving-source-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 520,
      moverSpeedMs: 30,
      restWavelengthNm: 656,
      radialSpeedKms: 520,
    },
    targetQuantityKey: "movingSourceMechanism",
    stem: "The wavefront diagram shows a sound source S moving steadily toward stationary Observer A while moving away from stationary Observer B. Why does Observer A detect a higher frequency than the emitted frequency?",
    correctOption: (a) =>
      `Motion of the source creates ${a}, so more wavefronts reach Observer A each second at unchanged wave speed in air.`,
    distractors: [
      {
        text: "The speed of sound in air increases ahead of the source while the wavelength stays constant.",
        rationale: "Wave speed in air depends only on the medium, not the speed of the source.",
      },
      {
        text: "The source oscillates at a higher intrinsic frequency in the forward direction than in the backward direction.",
        rationale: "The source emits wavefronts at one constant intrinsic frequency in all directions.",
      },
      {
        text: "Wavefronts stretch further apart ahead of the source so each crest carries greater energy.",
        rationale: "Wavefronts are stretched behind the source (toward B), not ahead of it.",
      },
    ],
    workedSolution: (a) =>
      `Because the source advances between consecutive emissions while each wavefront travels outward at fixed speed $v$ in air, ${a}, increasing the observed frequency $f' = v/\\lambda'$.`,
    planSummary: "Interpret moving-source circular wavefront spacing qualitatively",
  });

  // 6 (SL Qual MCQ): Moving-observer wavefront diagram
  pushQualMcq(ctx, {
    slug: "c5-qual-06",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "moving-observer-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 600,
      moverSpeedMs: 24,
      restWavelengthNm: 589,
      radialSpeedKms: 520,
    },
    targetQuantityKey: "movingObserverMechanism",
    stem: "A stationary loudspeaker emits sound waves uniformly in all directions while Observer O moves directly toward it. How does this moving-observer situation differ physically from a moving-source Doppler shift?",
    correctOption: (a) =>
      `The stationary source produces concentric wavefronts of ${a} because the relative speed between wave and observer increases.`,
    distractors: [
      {
        text: "The wavelength of the sound in the air becomes shorter ahead of the observer while relative wave speed stays unchanged.",
        rationale: "Wavelength in the air changes only when the source moves, not when the observer moves.",
      },
      {
        text: "No Doppler shift is detected because the source itself remains at rest in the air.",
        rationale: "Moving through stationary wavefronts changes the rate of wavefront arrival, producing a Doppler shift.",
      },
      {
        text: "The observer detects a lower pitch because advancing toward the source increases the period between crests.",
        rationale: "Advancing toward the source reduces the time between wavefront encounters, raising pitch.",
      },
    ],
    workedSolution: (a) =>
      `Since the source is stationary, wavefronts remain evenly spaced with ${a}, raising the observed frequency.`,
    planSummary: "Contrast moving-observer wavefront physics with moving-source compression",
  });

  // 7 (SL Qual MCQ): Stellar spectral line shift qualitative interpretation (ZERO Hubble!)
  pushQualMcq(ctx, {
    slug: "c5-qual-07",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      kind,
      mode: "spectral-line-shift",
      direction: "receding",
      waveSpeedMs: 340,
      sourceFreqHz: 500,
      moverSpeedMs: 25,
      restWavelengthNm: 589,
      radialSpeedKms: 680,
    },
    targetQuantityKey: "spectralShiftInterpretation",
    stem: "The diagram compares a laboratory reference absorption spectrum with the observed absorption spectrum of a star. What does the displacement of the dark lines tell an astronomer about the star's radial motion relative to Earth?",
    correctOption: (a) =>
      `The lines show a ${a} from Earth along the line of sight.`,
    distractors: [
      {
        text: "A blueshift toward shorter wavelength indicating the star is approaching Earth rapidly.",
        rationale: "The observed absorption lines are displaced to the right (longer wavelengths), not toward the violet/blue end.",
      },
      {
        text: "The star is moving purely perpendicularly to the line of sight with zero radial velocity.",
        rationale: "A measurable non-relativistic Doppler wavelength shift indicates a non-zero velocity component along the line of sight.",
      },
      {
        text: "The star contains completely different chemical elements because its wavelengths do not match the laboratory rest values.",
        rationale: "The entire characteristic pattern of lines shifts uniformly by the same fractional amount, confirming the same element is present.",
      },
    ],
    workedSolution: (a) =>
      `All characteristic absorption lines are displaced toward the red (longer-wavelength) end of the spectrum, corresponding to a ${a}.`,
    planSummary: "Deduce stellar radial motion from shifted optical absorption lines",
  });

  // 8 (SL Qual MCQ): Medical ultrasound & radar Doppler applications
  pushQualMcq(ctx, {
    slug: "c5-qual-08",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      kind,
      mode: "moving-source-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 750,
      moverSpeedMs: 22,
      restWavelengthNm: 656,
      radialSpeedKms: 520,
    },
    targetQuantityKey: "medicalRadarApplication",
    stem: "Which pair of practical technologies directly relies on the Doppler effect to measure motion?",
    correctOption: (a) =>
      `Medical ultrasound and speed-monitoring radar, ${a}.`,
    distractors: [
      {
        text: "Determining the refractive index of glass slabs and measuring static atmospheric pressure with a mercury barometer.",
        rationale: "Snell refraction and barometric pressure do not depend on relative motion between source and detector.",
      },
      {
        text: "Measuring electrical resistance of a wire and counting radioactive decay events with a Geiger counter.",
        rationale: "Ohm's law and radioactive count rates do not involve Doppler shifts of travelling waves.",
      },
      {
        text: "Focusing white light with a converging mirror and heating water using microwave absorption at rest.",
        rationale: "Reflection from stationary surfaces and dielectric heating do not use Doppler frequency shifts.",
      },
    ],
    workedSolution: (a) =>
      `Both clinical Doppler ultrasonography and traffic/weather radar operate by ${a}.`,
    planSummary: "Identify practical medical and radar applications of the Doppler effect",
  });

  // 9 (SL Structured, 6 marks): Approaching star spectral shift + validity + applications
  pushStructured(ctx, {
    slug: "c5-str-09",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "spectral-line-shift",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 500,
      moverSpeedMs: 25,
      restWavelengthNm: 589.0,
      radialSpeedKms: 458,
    },
    hiddenQuantities: [
      "radialSpeedKms",
      "radialSpeedMs",
      "spectralShiftInterpretation",
      "medicalRadarApplication",
    ],
    requiredGivens: [
      { name: "restWavelengthNm", value: 589.0, unit: "nm", source: "either" },
      { name: "deltaLambdaNm", value: 0.9, unit: "nm", source: "stem" },
    ],
    stem: "In a laboratory spectrum, a sodium absorption line lies at $\\lambda = 589.0\\text{ nm}$. In the spectrum of a nearby star, the same line is observed at $588.1\\text{ nm}$, giving a shift magnitude of $\\Delta\\lambda = 0.900\\text{ nm}$.",
    planSummary: "Analyse stellar blueshift, compute radial speed, and explain Doppler applications",
    subpartPlan: [
      "deduce radial motion direction from wavelength shift",
      "calculate radial speed using light Doppler approximation",
      "state condition for approximation and outline medical or radar application",
    ],
    build: (q) => {
      const vKms = fmt3(numQ(q, "radialSpeedKms"), "km s⁻¹");
      const interp = strQ(q, "spectralShiftInterpretation");
      const app = strQ(q, "medicalRadarApplication");
      return {
        parts: [
          {
            partId: "a",
            prompt:
              "Deduce whether the star is approaching or receding from Earth, justifying your answer from the spectral shift.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "spectralShiftInterpretation",
            expectedAnswer: `The observed wavelength is shorter than the laboratory value, which is a ${interp}.`,
            workingSteps: [
              "Compare observed wavelength $588.1\\text{ nm}$ with rest wavelength $589.0\\text{ nm}$.",
              `Conclude this represents a ${interp}.`,
            ],
          },
          {
            partId: "b",
            prompt:
              "Calculate the radial speed of the star relative to Earth in $\\text{km s}^{-1}$.",
            marks: 2,
            targetQuantityKey: "radialSpeedKms",
            expectedAnswer: vKms,
            workingSteps: [
              "Use $\\frac{\\Delta\\lambda}{\\lambda} \\approx \\frac{v}{c}$.",
              `Compute $v = 3.00 \\times 10^8 \\times \\frac{0.900}{589.0} = 4.58 \\times 10^5\\text{ m s}^{-1} = ${vKms}$.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "State why the relation $\\frac{\\Delta\\lambda}{\\lambda} \\approx \\frac{v}{c}$ is valid here, and outline one practical use of the Doppler effect in medical physics or radar.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "medicalRadarApplication",
            expectedAnswer: `The approximation holds because $v \\ll c$ ($v/c \\approx 1.5 \\times 10^{-3}$). Practical applications include ${app}.`,
            workingSteps: [
              "Note that the star's radial speed is much smaller than the speed of light ($v \\ll c$).",
              `Outline Doppler sensing: ${app}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "Notes observed wavelength decreases (shifts toward shorter/blue end).", marks: 1 },
          { partId: "a", code: "B1", criterion: `States ${interp}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $v = c\\Delta\\lambda / \\lambda$ with $\\Delta\\lambda = 0.900\\text{ nm}$ and $\\lambda = 589.0\\text{ nm}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct radial speed ${vKms} (or $4.58 \\times 10^5\\text{ m s}^{-1}$).`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States $v \\ll c$ justifies the linear approximation.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Outlines ${app}.`, marks: 1 },
        ],
        workedSolution: `(a) Since $588.1\\text{ nm} < 589.0\\text{ nm}$, this is a ${interp}. (b) $v = c\\frac{\\Delta\\lambda}{\\lambda} = 3.00 \\times 10^8 \\times \\frac{0.900}{589.0} = ${vKms}$. (c) The equation is valid because $v \\ll c$. In practice, the Doppler effect is used for ${app}.`,
      };
    },
  });

  // 10 (HL Structured, 7 marks): Moving train horn approaching & receding
  pushStructured(ctx, {
    slug: "c5-str-10",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "moving-source-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 510,
      moverSpeedMs: 30,
      restWavelengthNm: 656,
      radialSpeedKms: 520,
    },
    hiddenQuantities: [
      "approachSourceFreqHz",
      "recedeSourceFreqHz",
      "approachSourceLambdaM",
      "movingSourceMechanism",
    ],
    requiredGivens: [
      { name: "sourceFreqHz", value: 510, unit: "Hz", source: "either" },
      { name: "moverSpeedMs", value: 30, unit: "m s⁻¹", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A high-speed train sounds a $510\\text{ Hz}$ horn while travelling at a constant speed of $30.0\\text{ m s}^{-1}$ past a stationary platform observer. The speed of sound in still air is $340\\text{ m s}^{-1}$.",
    planSummary: "Calculate approaching and receding frequencies and compressed wavelength for a moving source",
    subpartPlan: [
      "calculate observed frequency during approach",
      "calculate observed frequency during recession",
      "determine compressed wavelength ahead of the train",
      "explain wavefront compression mechanism",
    ],
    build: (q) => {
      const fApp = fmt3(numQ(q, "approachSourceFreqHz"), "Hz");
      const fRec = fmt3(numQ(q, "recedeSourceFreqHz"), "Hz");
      const lamApp = fmt3(numQ(q, "approachSourceLambdaM"), "m");
      const mech = strQ(q, "movingSourceMechanism");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the frequency heard by the stationary observer as the train approaches.",
            marks: 2,
            targetQuantityKey: "approachSourceFreqHz",
            expectedAnswer: fApp,
            workingSteps: [
              "Apply $f' = f\\frac{v}{v - u_{\\text{s}}}$.",
              `Substitute $f = 510\\text{ Hz}$, $v = 340\\text{ m s}^{-1}$, $u_{\\text{s}} = 30.0\\text{ m s}^{-1}$ to obtain ${fApp}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the frequency heard by the stationary observer after the train has passed and is receding.",
            marks: 2,
            targetQuantityKey: "recedeSourceFreqHz",
            expectedAnswer: fRec,
            workingSteps: [
              "Apply $f' = f\\frac{v}{v + u_{\\text{s}}}$.",
              `Substitute values to obtain $f' = 510 \\times \\frac{340}{370} = ${fRec}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Determine the wavelength of the sound waves in air directly ahead of the moving train.",
            marks: 1,
            targetQuantityKey: "approachSourceLambdaM",
            expectedAnswer: lamApp,
            workingSteps: [
              `Use $\\lambda' = \\frac{v - u_{\\text{s}}}{f} = \\frac{310}{510} = ${lamApp}$.`,
            ],
          },
          {
            partId: "d",
            prompt: "Explain, in terms of wavefronts, why the observer hears a higher pitch during approach and why the upward frequency shift exceeds the downward shift.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "movingSourceMechanism",
            expectedAnswer: `Forward motion of the train produces ${mech}, and because $f' \\propto \\frac{1}{v \\mp u_{\\text{s}}}$, decreasing the denominator by $u_{\\text{s}}$ increases $f'$ more than increasing it by $u_{\\text{s}}$ decreases $f'$.`,
            workingSteps: [
              `Describe ${mech}.`,
              "Compare the denominators $(v - u_{\\text{s}})$ and $(v + u_{\\text{s}})$ in the inverse relationship.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $f' = f v / (v - u_{\\text{s}})$ with $340 - 30.0$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct approaching frequency ${fApp}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $f' = f v / (v + u_{\\text{s}})$ with $340 + 30.0$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct receding frequency ${fRec}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct compressed wavelength ${lamApp}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${mech}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Notes the asymmetric change in $1/(v \\mp u_{\\text{s}})$ produces a larger upward shift than downward shift.", marks: 1 },
        ],
        workedSolution: `(a) $f'_{\\text{app}} = 510 \\times \\frac{340}{340 - 30.0} = ${fApp}$. (b) $f'_{\\text{rec}} = 510 \\times \\frac{340}{340 + 30.0} = ${fRec}$. (c) $\\lambda' = \\frac{340 - 30.0}{510} = ${lamApp}$. (d) Train motion causes ${mech}; the non-linear inverse dependence on $v \\mp u_{\\text{s}}$ makes the upward shift larger in magnitude than the downward shift.`,
      };
    },
  });

  // 11 (HL Structured, 6 marks): Determine unknown observer speed u_o + wavelength in air
  pushStructured(ctx, {
    slug: "c5-str-11",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "moving-observer-wavefronts",
      direction: "approaching",
      waveSpeedMs: 340,
      sourceFreqHz: 800,
      moverSpeedMs: 17,
      restWavelengthNm: 589,
      radialSpeedKms: 520,
    },
    hiddenQuantities: [
      "moverSpeedMs",
      "sourceWavelengthM",
      "movingObserverMechanism",
    ],
    requiredGivens: [
      { name: "sourceFreqHz", value: 800, unit: "Hz", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
      { name: "approachObserverFreqHz", value: 840, unit: "Hz", source: "stem" },
    ],
    stem: "A stationary fire-station siren emits sound of frequency $800\\text{ Hz}$ in still air where the speed of sound is $340\\text{ m s}^{-1}$. A cyclist rides directly toward the siren and detects an apparent frequency of $840\\text{ Hz}$.",
    planSummary: "Determine unknown observer velocity and acoustic wavelength for a moving observer",
    subpartPlan: [
      "calculate wavelength of sound in still air",
      "determine cyclist speed using moving-observer equation",
      "explain why wavelength in air stays unchanged",
    ],
    build: (q) => {
      const lam = fmt3(numQ(q, "sourceWavelengthM"), "m");
      const uo = fmt3(numQ(q, "moverSpeedMs"), "m s⁻¹");
      const mech = strQ(q, "movingObserverMechanism");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the wavelength of the sound waves travelling through the air.",
            marks: 2,
            targetQuantityKey: "sourceWavelengthM",
            expectedAnswer: lam,
            workingSteps: [
              "Apply $\\lambda = v / f$.",
              `Compute $\\lambda = 340 / 800 = ${lam}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Determine the speed $u_{\\text{o}}$ of the cyclist.",
            marks: 2,
            targetQuantityKey: "moverSpeedMs",
            expectedAnswer: uo,
            workingSteps: [
              "Rearrange $f' = f\\frac{v + u_{\\text{o}}}{v}$ to $u_{\\text{o}} = v\\left(\\frac{f'}{f} - 1\\right)$.",
              `Substitute $u_{\\text{o}} = 340 \\times \\left(\\frac{840}{800} - 1\\right) = ${uo}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain why the detected frequency rises even though the source is stationary.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "movingObserverMechanism",
            expectedAnswer: `There is an ${mech} because the relative speed of the waves with respect to the cyclist becomes $v + u_{\\text{o}}$.`,
            workingSteps: [
              "State that a stationary source produces uniformly spaced concentric wavefronts in air.",
              `Explain that there is an ${mech}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $\\lambda = v / f = 340 / 800$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct wavelength ${lam}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $840 = 800 (340 + u_{\\text{o}}) / 340$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct observer speed ${uo}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States wavelength in air is unchanged because the source is at rest.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${mech}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\lambda = \\frac{340}{800} = ${lam}$. (b) From $f' = f\\frac{v + u_{\\text{o}}}{v}$, $u_{\\text{o}} = 340\\left(\\frac{840}{800} - 1\\right) = ${uo}$. (c) Motion of the observer results in an ${mech}.`,
      };
    },
  });

  // 12 (HL Extended Paper 2 Structured, 9 marks): Unknown u_s + moving-observer comparison + light vs sound synthesis
  pushStructured(ctx, {
    slug: "c5-str-12",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind,
      mode: "moving-source-wavefronts",
      direction: "approaching",
      waveSpeedMs: 330,
      sourceFreqHz: 600,
      moverSpeedMs: 30,
      restWavelengthNm: 656,
      radialSpeedKms: 520,
    },
    hiddenQuantities: [
      "moverSpeedMs",
      "approachObserverFreqHz",
      "lightVsSoundDifference",
    ],
    requiredGivens: [
      { name: "sourceFreqHz", value: 600, unit: "Hz", source: "either" },
      { name: "waveSpeedMs", value: 330, unit: "m s⁻¹", source: "either" },
      { name: "approachSourceFreqHz", value: 660, unit: "Hz", source: "stem" },
    ],
    stem: "A test vehicle carrying a $600\\text{ Hz}$ acoustic beacon drives directly toward a stationary roadside microphone. The microphone records a frequency of $660\\text{ Hz}$ when the speed of sound in still air is $330\\text{ m s}^{-1}$.",
    planSummary: "Determine unknown source speed, compare moving-observer case, and contrast acoustic with electromagnetic Doppler physics",
    subpartPlan: [
      "determine unknown source speed from approaching frequency",
      "calculate frequency for equivalent moving-observer single-mover scenario",
      "compare physical origins of acoustic and electromagnetic Doppler effects",
    ],
    build: (q) => {
      const us = fmt3(numQ(q, "moverSpeedMs"), "m s⁻¹");
      const fObs = fmt3(numQ(q, "approachObserverFreqHz"), "Hz");
      const diff = strQ(q, "lightVsSoundDifference");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Determine the speed $u_{\\text{s}}$ of the test vehicle.",
            marks: 3,
            targetQuantityKey: "moverSpeedMs",
            expectedAnswer: us,
            workingSteps: [
              "Write $f' = f\\frac{v}{v - u_{\\text{s}}}$.",
              "Rearrange to $v - u_{\\text{s}} = v\\frac{f}{f'} = 330 \\times \\frac{600}{660} = 300\\text{ m s}^{-1}$.",
              `Subtract to obtain $u_{\\text{s}} = 330 - 300 = ${us}$.`,
            ],
          },
          {
            partId: "b",
            prompt:
              "In a separate trial, the $600\\text{ Hz}$ beacon is kept stationary while the microphone is carried directly toward it at the same speed found in (a). Calculate the frequency recorded by the moving microphone.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "approachObserverFreqHz",
            expectedAnswer: fObs,
            workingSteps: [
              "Apply the single-mover moving-observer equation $f' = f\\frac{v + u_{\\text{o}}}{v}$.",
              `Substitute $u_{\\text{o}} = 30.0\\text{ m s}^{-1}$ to obtain $f' = 600 \\times \\frac{360}{330} = ${fObs}$.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "Compare and explain why the two acoustic frequencies in (a) and (b) are not identical despite the same relative approach speed, whereas no such distinction exists for light waves travelling through a vacuum.",
            marks: 4,
            dependsOnPartIds: ["a", "b"],
            targetMode: "qualitative",
            targetQuantityKey: "lightVsSoundDifference",
            expectedAnswer: `In air, the medium defines a preferred reference frame: a moving source compresses $\\lambda$ whereas a moving observer changes relative wave speed. By contrast, ${diff} because light needs no medium and always travels at $c$ in vacuum for all observers.`,
            workingSteps: [
              "Identify air as the material medium that sets a rest frame for sound waves.",
              "Contrast moving-source wavelength compression ($\\lambda' = (v - u_{\\text{s}})/f$) with moving-observer relative speed ($v + u_{\\text{o}}$).",
              "Explain that electromagnetic waves require no medium and travel at invariant speed $c$ in vacuum.",
              `Conclude that ${diff}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $660 = 600 \\times 330 / (330 - u_{\\text{s}})$.", marks: 1 },
          { partId: "a", code: "M1", criterion: "Correctly rearranges to $330 - u_{\\text{s}} = 300\\text{ m s}^{-1}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct vehicle speed ${us}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $f' = 600 (330 + 30.0) / 330$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct moving-observer frequency ${fObs}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States sound requires a material medium providing a rest reference frame.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Contrasts compressed wavelength for moving source with unchanged wavelength for moving observer.", marks: 1 },
          { partId: "c", code: "B1", criterion: "States electromagnetic waves require no medium and travel at invariant speed $c$ in vacuum.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Concludes ${diff}.`, marks: 1 },
        ],
        workedSolution: `(a) $330 - u_{\\text{s}} = 330 \\times \\frac{600}{660} = 300\\text{ m s}^{-1} \\Rightarrow u_{\\text{s}} = ${us}$. (b) $f' = 600 \\times \\frac{330 + 30.0}{330} = ${fObs}$. (c) Sound propagates through air, so moving relative to the air compresses wavefronts when the source moves but keeps $\\lambda$ constant when the observer moves. In vacuum, ${diff}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  2. ib-d2-magnetic-fields-electrostatics (12 items: 6 SL + 6 HL — D.2)     */
/* ========================================================================== */

function addD2FieldsItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-d2-magnetic-fields-electrostatics";
  const domain: PhysicsDomainId = "fields";
  const topicId: IbCdeTopicId = "ib-theme-d";
  const subtopicId: IbCdeSubtopicId = "ib-d2-electric-magnetic-fields";
  const conceptId = "ib-magnetic-fields-electrostatic-charging-equipotentials";

  const baseSpec = {
    kind,
    mode: "dielectric-coulomb" as const,
    magneticGeometry: "straight-wire" as const,
    wireCurrentDir: "out" as const,
    q1MicroC: 4.0,
    q2MicroC: 6.0,
    separationCm: 10.0,
    relativePermittivity: 2.5,
    sphereChargeNanoC: 24.0,
    sphereRadiusCm: 8.0,
    testRadiusCm: 20.0,
    plateVoltageV: 1200,
    plateSeparationMm: 30,
    quadChargeNanoC: 6.0,
    quadHalfDiagCm: 10.0,
    quadPattern: "all-positive" as const,
  };

  // 1 (SL Calc MCQ): Coulomb force in dielectric transformer oil
  pushCalcMcq(ctx, {
    slug: "d2-mcq-01",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "dielectric-coulomb",
      q1MicroC: 4.0,
      q2MicroC: 6.0,
      separationCm: 10.0,
      relativePermittivity: 2.5,
    },
    hiddenQuantities: ["coulombForceMediumN", "coulombForceVacuumN"],
    requiredGivens: [
      { name: "q1MicroC", value: 4.0, unit: "μC", source: "either" },
      { name: "q2MicroC", value: 6.0, unit: "μC", source: "either" },
      { name: "separationCm", value: 10.0, unit: "cm", source: "either" },
      { name: "relativePermittivity", value: 2.5, source: "either" },
    ],
    targetQuantityKey: "coulombForceMediumN",
    unit: "N",
    stem: "Two small charged spheres carrying $+4.0\\text{ }\\mu\\text{C}$ and $+6.0\\text{ }\\mu\\text{C}$ are separated by $10.0\\text{ cm}$ inside insulating oil of permittivity $\\varepsilon = 2.50\\,\\varepsilon_0$. What is the magnitude of the electrostatic force between them?",
    distractors: (q) => [
      {
        value: numQ(q, "coulombForceVacuumN"),
        rationale: "Uses vacuum permittivity instead of dividing by the relative permittivity of the oil.",
      },
      {
        value: numQ(q, "coulombForceVacuumN") * 2.5,
        rationale: "Multiplies by relative permittivity instead of placing permittivity in the denominator.",
      },
      {
        value: numQ(q, "coulombForceMediumN") * 0.1,
        rationale: "Forgets to square the separation distance when converting centimetres to metres.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Using $F = \\frac{q_1 q_2}{4\\pi\\varepsilon r^2}$ with $\\varepsilon = 2.50 \\times 8.85 \\times 10^{-12}\\text{ C}^2\\text{ N}^{-1}\\text{ m}^{-2}$ and $r = 0.100\\text{ m}$ gives $F = ${ans}$.`,
    planSummary: "Compute Coulomb force between point charges immersed in a dielectric medium",
  });

  // 2 (SL Calc MCQ): Coulomb force inside dielectric liquid with given permittivity
  pushCalcMcq(ctx, {
    slug: "d2-mcq-02",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "dielectric-coulomb",
      q1MicroC: 3.0,
      q2MicroC: 5.0,
      separationCm: 6.0,
      relativePermittivity: 4.0,
    },
    hiddenQuantities: ["coulombForceMediumN", "coulombForceVacuumN"],
    requiredGivens: [
      { name: "q1MicroC", value: 3.0, unit: "μC", source: "either" },
      { name: "q2MicroC", value: 5.0, unit: "μC", source: "either" },
      { name: "separationCm", value: 6.0, unit: "cm", source: "either" },
      { name: "relativePermittivity", value: 4.0, source: "either" },
    ],
    targetQuantityKey: "coulombForceMediumN",
    unit: "N",
    stem: "Two point charges of $+3.0\\text{ }\\mu\\text{C}$ and $+5.0\\text{ }\\mu\\text{C}$ are held $6.0\\text{ cm}$ apart inside a non-conducting fluid of permittivity $\\varepsilon = 4.00\\,\\varepsilon_0$. Calculate the electrostatic repulsive force acting on each charge.",
    distractors: (q) => [
      {
        value: numQ(q, "coulombForceVacuumN"),
        rationale: "Evaluates Coulomb's law in vacuum, omitting the medium permittivity factor.",
      },
      {
        value: numQ(q, "coulombForceMediumN") / 4,
        rationale: "Squares the relative permittivity factor in the denominator.",
      },
      {
        value: numQ(q, "coulombForceMediumN") * 0.06,
        rationale: "Divides by separation $r$ rather than $r^2$.",
      },
    ],
    workedSolution: (_q, ans) =>
      `In the medium, $F = \\frac{q_1 q_2}{4\\pi (4.00\\varepsilon_0) r^2} = \\frac{(3.0 \\times 10^{-6})(5.0 \\times 10^{-6})}{4\\pi (4.00 \\times 8.85 \\times 10^{-12})(0.060)^2} = ${ans}$.`,
    planSummary: "Evaluate non-vacuum Coulomb repulsion using dielectric permittivity",
  });

  // 3 (HL Calc MCQ): Electric potential inside a hollow charged conducting sphere
  pushCalcMcq(ctx, {
    slug: "d2-mcq-03",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "conducting-sphere-equipotentials",
      sphereChargeNanoC: 24.0,
      sphereRadiusCm: 8.0,
      testRadiusCm: 20.0,
    },
    hiddenQuantities: [
      "sphereInteriorPotentialV",
      "sphereSurfacePotentialV",
      "sphereExteriorPotentialV",
    ],
    requiredGivens: [
      { name: "sphereChargeNanoC", value: 24.0, unit: "nC", source: "either" },
      { name: "sphereRadiusCm", value: 8.0, unit: "cm", source: "either" },
    ],
    targetQuantityKey: "sphereInteriorPotentialV",
    unit: "V",
    stem: "An isolated hollow conducting sphere of radius $R = 8.0\\text{ cm}$ carries a total charge of $+24.0\\text{ nC}$ distributed over its outer surface. Taking zero potential at infinity, what is the electric potential at a point $3.0\\text{ cm}$ from the centre inside the hollow cavity?",
    distractors: (q) => [
      {
        value: (IB_CDE_COULOMB_K * 24e-9) / 0.03,
        rationale: "Substitutes the interior radial distance $3.0\\text{ cm}$ into $kQ/r$ as though charge were concentrated at the centre.",
      },
      {
        value: numQ(q, "sphereSurfacePotentialV") * 0.5,
        rationale: "Assumes potential decreases linearly toward zero inside the cavity.",
      },
      {
        value: numQ(q, "sphereExteriorPotentialV"),
        rationale: "Computes potential at an external test radius rather than the conducting sphere surface radius.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Inside a charged conducting sphere $E = 0$, so the potential is uniform everywhere inside and equals the surface potential: $V_{\\text{e}} = \\frac{kQ}{R} = \\frac{8.99 \\times 10^9 \\times 24.0 \\times 10^{-9}}{0.080} = ${ans}$.`,
    planSummary: "Determine constant electric potential inside a hollow charged conducting sphere",
  });

  // 4 (HL Calc MCQ): Four point charges on a square corners scalar potential sum
  pushCalcMcq(ctx, {
    slug: "d2-mcq-04",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "four-point-charges",
      quadChargeNanoC: 6.0,
      quadHalfDiagCm: 10.0,
      quadPattern: "all-positive",
    },
    hiddenQuantities: ["quadCentrePotentialV", "quadSingleChargePotentialV"],
    requiredGivens: [
      { name: "quadChargeNanoC", value: 6.0, unit: "nC", source: "either" },
      { name: "quadHalfDiagCm", value: 10.0, unit: "cm", source: "either" },
    ],
    targetQuantityKey: "quadCentrePotentialV",
    unit: "V",
    stem: "Four identical point charges, each of $+6.0\\text{ nC}$, are fixed at the four corners of a square in a vacuum. Each corner lies at a distance of $10.0\\text{ cm}$ from the geometric centre P of the square. What is the total electric potential at P?",
    distractors: (q) => [
      {
        value: numQ(q, "quadSingleChargePotentialV"),
        rationale: "Calculates the potential from only a single corner charge instead of summing all four.",
      },
      {
        value: numQ(q, "quadSingleChargePotentialV") * 2,
        rationale: "Sums only two of the four corner contributions.",
      },
      {
        value: numQ(q, "quadCentrePotentialV") / 0.1,
        rationale: "Uses an inverse-square distance factor as if computing electric field strength.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Electric potential is a scalar quantity, so the four equal contributions add directly: $V_{\\text{P}} = 4 \\times \\frac{k q}{r} = 4 \\times \\frac{8.99 \\times 10^9 \\times 6.0 \\times 10^{-9}}{0.100} = ${ans}$.`,
    planSummary: "Sum scalar electric potentials from four point charges at the centre of a square",
  });

  // 5 (SL Qual MCQ): Right-hand grip rule for straight current-carrying wire
  pushQualMcq(ctx, {
    slug: "d2-qual-05",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "straight-wire-coil-solenoid",
      magneticGeometry: "straight-wire",
      wireCurrentDir: "out",
    },
    targetQuantityKey: "straightWireDirectionRule",
    stem: "The diagram shows the cross-section of a long straight conductor carrying conventional current directly out of the page (indicated by $\\odot$). Which description correctly identifies the magnetic field lines in the plane of the page?",
    correctOption: (a) =>
      `They form ${a} whose spacing increases with radial distance from the conductor.`,
    distractors: [
      {
        text: "They form clockwise concentric circular magnetic field lines whose spacing decreases away from the wire.",
        rationale: "Current out of the page gives an anticlockwise field by the right-hand grip rule, and spacing increases as the field weakens.",
      },
      {
        text: "They radiate straight outward from the wire like electric field lines around a positive line charge.",
        rationale: "Magnetic field lines form closed loops without monopoles; they never radiate straight outward from a current.",
      },
      {
        text: "They run as uniform parallel straight lines across the page independent of distance from the wire.",
        rationale: "Magnetic flux density around a straight wire falls off with radial distance and circles the wire.",
      },
    ],
    workedSolution: (a) =>
      `Pointing the right-hand thumb out of the page along the conventional current curls the fingers anticlockwise, giving ${a}.`,
    planSummary: "Apply right-hand grip rule to a long straight current-carrying wire",
  });

  // 6 (SL Qual MCQ): Air-core solenoid magnetic field pattern
  pushQualMcq(ctx, {
    slug: "d2-qual-06",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "straight-wire-coil-solenoid",
      magneticGeometry: "solenoid",
      wireCurrentDir: "into",
    },
    targetQuantityKey: "solenoidFieldPattern",
    stem: "A long air-core solenoid carries a steady direct current as shown in cross-section. Which statement best describes the magnetic field line pattern produced by this solenoid?",
    correctOption: (a) =>
      `It consists of ${a}, with closed loops returning from one end to the other.`,
    distractors: [
      {
        text: "The magnetic field is strictly zero inside the air core and uniform everywhere outside the windings.",
        rationale: "The field is strongest and uniform inside the solenoid core, not zero.",
      },
      {
        text: "Field lines form isolated concentric circles strictly perpendicular to the solenoid axis with zero axial field.",
        rationale: "Superposition of adjacent turns cancels radial components inside and reinforces a strong axial field.",
      },
      {
        text: "Field lines start on one end of the solenoid and terminate permanently at infinity without closing.",
        rationale: "Magnetic field lines always form continuous closed loops.",
      },
    ],
    workedSolution: (a) =>
      `Superposing the circular fields of all closely wound turns yields ${a}.`,
    planSummary: "Describe the magnetic field pattern inside and outside an air-core solenoid",
  });

  // 7 (SL Qual MCQ): Electrostatic charging by induction & earthing (grounding)
  pushQualMcq(ctx, {
    slug: "d2-qual-07",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "charging-induction",
    },
    targetQuantityKey: "electrostaticInductionGrounding",
    stem: "A negatively charged insulating rod is brought close to (without touching) a neutral metal sphere on an insulating stand. The sphere is briefly connected to Earth, the Earth wire is disconnected, and finally the rod is removed. What is the role of grounding in this charging-by-induction sequence?",
    correctOption: (a) =>
      `Brief ${a} on the sphere (positive in this case) once the Earth link and rod are removed in order.`,
    distractors: [
      {
        text: "Grounding transfers positive nuclei from Earth onto the sphere so it acquires the same negative sign as the rod.",
        rationale: "Only mobile electrons move through the metal conductor and Earth lead; positive ions remain fixed in the lattice.",
      },
      {
        text: "Grounding permanently neutralizes the sphere so it always ends with zero net charge after the rod is withdrawn.",
        rationale: "Because the Earth link is broken while the charged rod is still nearby, the repelled electrons cannot return.",
      },
      {
        text: "Grounding creates electrostatic friction that strips protons directly from the negatively charged insulating rod.",
        rationale: "The rod never contacts the sphere and protons do not transfer in electrostatic charging.",
      },
    ],
    workedSolution: (a) =>
      `The negative rod repels free electrons on the sphere to Earth through the grounding wire; removing the Earth link before removing the rod traps a positive deficit of electrons, illustrating that ${a}.`,
    planSummary: "Explain the role of earthing during electrostatic charging by induction",
  });

  // 8 (HL Qual MCQ): Parallel-plate edge (fringing) effects
  pushQualMcq(ctx, {
    slug: "d2-qual-08",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-plates-fringing",
    },
    targetQuantityKey: "parallelPlateFringingRule",
    stem: "The diagram shows electric field lines and equipotential surfaces between two large oppositely charged parallel plates. What do the field lines near the outer edges of the plates indicate?",
    correctOption: (a) =>
      `Edge effects occur where ${a} compared with the uniform central region.`,
    distractors: [
      {
        text: "Electric field lines bunch closer together near the edges, showing a stronger uniform field than at the centre.",
        rationale: "Wider spacing near the edges indicates weaker, not stronger, field strength.",
      },
      {
        text: "Field lines cross over one another at the plate edges while equipotentials become parallel to the field lines.",
        rationale: "Electric field lines never cross, and equipotentials always intersect field lines orthogonally.",
      },
      {
        text: "The electric field drops instantaneously to zero outside the geometric boundary of the plates.",
        rationale: "Real finite parallel plates exhibit smooth outward fringing fields beyond their geometric edges.",
      },
    ],
    workedSolution: (a) =>
      `Between the central sections the field is uniform ($E = V/d$), whereas near the ends ${a}.`,
    planSummary: "Interpret electric field line curvature and spacing at parallel-plate edges",
  });

  // 9 (SL Structured, 6 marks): Magnetic patterns + dielectric permittivity + charging by friction/induction
  pushStructured(ctx, {
    slug: "d2-str-09",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "dielectric-coulomb",
      magneticGeometry: "bar-magnet",
      q1MicroC: 3.0,
      q2MicroC: 3.0,
      separationCm: 12.0,
      relativePermittivity: 6.0,
    },
    hiddenQuantities: [
      "coulombForceMediumN",
      "solenoidFieldPattern",
      "electrostaticInductionGrounding",
    ],
    requiredGivens: [
      { name: "q1MicroC", value: 3.0, unit: "μC", source: "either" },
      { name: "separationCm", value: 12.0, unit: "cm", source: "either" },
      { name: "relativePermittivity", value: 6.0, source: "either" },
    ],
    stem: "Two identical small spheres, each carrying a charge of $+3.0\\text{ }\\mu\\text{C}$, are held $12.0\\text{ cm}$ apart inside a solid dielectric slab of relative permittivity $\\varepsilon_{\\text{r}} = 6.00$ ($\\varepsilon = \\varepsilon_{\\text{r}}\\varepsilon_0$).",
    planSummary: "Combine dielectric Coulomb calculation with solenoid magnetic field patterns and electrostatic charging",
    subpartPlan: [
      "calculate electrostatic force in dielectric medium",
      "describe magnetic field pattern of an air-core solenoid",
      "explain charging by friction and induction with earthing",
    ],
    build: (q) => {
      const fMed = fmt3(numQ(q, "coulombForceMediumN"), "N");
      const solPat = strQ(q, "solenoidFieldPattern");
      const indRule = strQ(q, "electrostaticInductionGrounding");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the magnitude of the electrostatic force between the two charged spheres inside the dielectric slab.",
            marks: 2,
            targetQuantityKey: "coulombForceMediumN",
            expectedAnswer: fMed,
            workingSteps: [
              "Apply $F = \\frac{q_1 q_2}{4\\pi\\varepsilon_{\\text{r}}\\varepsilon_0 r^2}$.",
              `Substitute $q_1 = q_2 = 3.0 \\times 10^{-6}\\text{ C}$, $r = 0.120\\text{ m}$, $\\varepsilon_{\\text{r}} = 6.00$ to obtain ${fMed}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Describe the magnetic field line pattern inside and outside a long air-core solenoid carrying steady current.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "solenoidFieldPattern",
            expectedAnswer: `The field shows ${solPat}, with denser lines along the interior axis indicating a stronger field there.`,
            workingSteps: [
              "State that interior lines are parallel, straight, and evenly spaced (uniform field).",
              `Note ${solPat}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Outline how an uncharged insulated metal sphere can be given a net positive charge using a negatively charged rod charged by friction, without touching the sphere with the rod.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "electrostaticInductionGrounding",
            expectedAnswer: `Hold the negative rod nearby to polarize the sphere, earth the far side so electrons flow to Earth, break the Earth connection, and then remove the rod; ${indRule}.`,
            workingSteps: [
              "Bring negative rod near sphere to repel free electrons to far side.",
              `Earth sphere briefly and disconnect before removing rod so ${indRule}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $F = q_1 q_2 / (4\\pi \\varepsilon_{\\text{r}} \\varepsilon_0 r^2)$ with $\\varepsilon = 6.00\\,\\varepsilon_0$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct force ${fMed}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Describes ${solPat}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Notes closed field loops emerging from N end and returning to S end.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Describes bringing rod near sphere and momentarily connecting sphere to Earth before removing rod.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${indRule}.`, marks: 1 },
        ],
        workedSolution: `(a) $F = \\frac{(3.0 \\times 10^{-6})^2}{4\\pi (6.00 \\times 8.85 \\times 10^{-12})(0.120)^2} = ${fMed}$. (b) A steady-current solenoid generates ${solPat}. (c) Bring the negative rod near the sphere, momentarily earth it so repelled electrons drain away, remove the Earth link first, then withdraw the rod: ${indRule}.`,
      };
    },
  });

  // 10 (HL Structured, 7 marks): Solid & hollow conducting spheres E & V inside/outside
  pushStructured(ctx, {
    slug: "d2-str-10",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "conducting-sphere-equipotentials",
      sphereChargeNanoC: 40.0,
      sphereRadiusCm: 10.0,
      testRadiusCm: 25.0,
    },
    hiddenQuantities: [
      "sphereInteriorPotentialV",
      "sphereSurfacePotentialV",
      "sphereExteriorFieldVPerM",
      "sphereExteriorPotentialV",
      "conductingSphereInteriorRule",
    ],
    requiredGivens: [
      { name: "sphereChargeNanoC", value: 40.0, unit: "nC", source: "either" },
      { name: "sphereRadiusCm", value: 10.0, unit: "cm", source: "either" },
      { name: "testRadiusCm", value: 25.0, unit: "cm", source: "either" },
    ],
    stem: "An isolated conducting sphere of radius $R = 10.0\\text{ cm}$ in vacuum carries a charge of $+40.0\\text{ nC}$. A test point A lies outside the sphere at a radial distance $r = 25.0\\text{ cm}$ from the centre.",
    planSummary: "Evaluate interior and exterior electric potential and field for solid and hollow conducting spheres",
    subpartPlan: [
      "calculate uniform electric potential inside conducting sphere",
      "calculate exterior electric field strength and potential at test radius",
      "explain why solid and hollow charged conducting spheres share identical interior E and V",
    ],
    build: (q) => {
      const vIn = fmt3(numQ(q, "sphereInteriorPotentialV"), "V");
      const eOut = fmt3(numQ(q, "sphereExteriorFieldVPerM"), "N C⁻¹");
      const vOut = fmt3(numQ(q, "sphereExteriorPotentialV"), "V");
      const rule = strQ(q, "conductingSphereInteriorRule");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the electric potential at a point $4.0\\text{ cm}$ from the centre inside the conducting sphere.",
            marks: 2,
            targetQuantityKey: "sphereInteriorPotentialV",
            expectedAnswer: vIn,
            workingSteps: [
              "Inside a conductor in electrostatic equilibrium, $E = 0$ so potential equals the surface potential $V = kQ/R$.",
              `Calculate $V = \\frac{8.99 \\times 10^9 \\times 40.0 \\times 10^{-9}}{0.100} = ${vIn}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the electric field strength at point A ($r = 25.0\\text{ cm}$) outside the sphere.",
            marks: 2,
            targetQuantityKey: "sphereExteriorFieldVPerM",
            expectedAnswer: eOut,
            workingSteps: [
              "Outside the sphere, the field behaves as if all charge were at the centre: $E = kQ/r^2$.",
              `Substitute $r = 0.250\\text{ m}$ to obtain $E = ${eOut}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the electric potential at point A ($r = 25.0\\text{ cm}$).",
            marks: 1,
            targetQuantityKey: "sphereExteriorPotentialV",
            expectedAnswer: vOut,
            workingSteps: [
              `Apply $V = \\frac{kQ}{r} = \\frac{8.99 \\times 10^9 \\times 40.0 \\times 10^{-9}}{0.250} = ${vOut}$.`,
            ],
          },
          {
            partId: "d",
            prompt: "Explain why the electric field strength and potential inside the sphere would remain identical if the solid metal sphere were replaced by a hollow conducting shell of the same radius and charge.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "conductingSphereInteriorRule",
            expectedAnswer: `Mutual repulsion forces all excess charge solely onto the outer conducting surface, producing ${rule}.`,
            workingSteps: [
              "State that free charges migrate until all excess charge resides on the outer surface.",
              `Link $E = -\\Delta V_{\\text{e}}/\\Delta r = 0$ to ${rule}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses surface radius $R = 0.100\\text{ m}$ in $V = kQ/R$ because interior potential is constant.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct interior potential ${vIn}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $E = kQ/r^2$ with $r = 0.250\\text{ m}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct field strength ${eOut}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct exterior potential ${vOut}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "States excess charge resides exclusively on the outer surface in both solid and hollow conductors.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${rule}.`, marks: 1 },
        ],
        workedSolution: `(a) Inside the conductor $E = 0$, so $V = kQ/R = ${vIn}$. (b) At $r = 0.250\\text{ m}$, $E = kQ/r^2 = ${eOut}$. (c) $V = kQ/r = ${vOut}$. (d) In electrostatic equilibrium all excess charge sits on the outer surface, yielding ${rule}.`,
      };
    },
  });

  // 11 (HL Structured, 6 marks): Parallel plates E = V/d, edge effects, equipotential orthogonality
  pushStructured(ctx, {
    slug: "d2-str-11",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-plates-fringing",
      plateVoltageV: 1200,
      plateSeparationMm: 30,
    },
    hiddenQuantities: [
      "plateUniformFieldVPerM",
      "parallelPlateFringingRule",
      "equipotentialFieldOrthogonality",
    ],
    requiredGivens: [
      { name: "plateVoltageV", value: 1200, unit: "V", source: "either" },
      { name: "plateSeparationMm", value: 30, unit: "mm", source: "either" },
    ],
    stem: "Two oppositely charged parallel metal plates separated by $30.0\\text{ mm}$ have a potential difference of $1200\\text{ V}$ between them, as shown in the field and equipotential diagram.",
    planSummary: "Calculate central uniform electric field and explain parallel-plate edge effects and equipotentials",
    subpartPlan: [
      "calculate uniform central electric field strength",
      "describe edge fringing effects in field lines",
      "explain perpendicularity and zero work along equipotentials",
    ],
    build: (q) => {
      const eField = fmt3(numQ(q, "plateUniformFieldVPerM"), "V m⁻¹");
      const fringe = strQ(q, "parallelPlateFringingRule");
      const ortho = strQ(q, "equipotentialFieldOrthogonality");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the uniform electric field strength in the central region between the plates.",
            marks: 2,
            targetQuantityKey: "plateUniformFieldVPerM",
            expectedAnswer: eField,
            workingSteps: [
              "Apply $E = V / d$ with $d = 0.0300\\text{ m}$.",
              `Compute $E = 1200 / 0.0300 = ${eField}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Describe how the electric field near the outer edges differs from the central region, referring to the diagram.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "parallelPlateFringingRule",
            expectedAnswer: `Near the edges, ${fringe} because the field line density decreases.`,
            workingSteps: [
              "Point out outward curvature of field lines near the ends of the plates.",
              `Relate wider spacing to weaker field: ${fringe}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain why equipotential surfaces always meet electric field lines at right angles and state the work done when moving a charge along a single equipotential.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "equipotentialFieldOrthogonality",
            expectedAnswer: `Because ${ortho}; if any field component lay along the surface, work $W = q\\Delta V_{\\text{e}}$ would be non-zero, contradicting constant potential.`,
            workingSteps: [
              "Use $W = q\\Delta V_{\\text{e}} = 0$ along an equipotential surface.",
              `Conclude ${ortho}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Converts $30.0\\text{ mm} = 0.0300\\text{ m}$ and uses $E = V/d$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct field strength ${eField}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: `Describes ${fringe}.`, marks: 1 },
          { partId: "b", code: "B1", criterion: "Links greater field line separation to smaller field magnitude.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${ortho}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Justifies orthogonality from zero force component parallel to constant-potential surface.", marks: 1 },
        ],
        workedSolution: `(a) $E = \\frac{V}{d} = \\frac{1200}{3.00 \\times 10^{-2}} = ${eField}$. (b) At the plate boundaries, ${fringe}. (c) Since $W = q\\Delta V_{\\text{e}}$, ${ortho}.`,
      };
    },
  });

  // 12 (HL Extended Paper 2 Structured, 9 marks): Four-point-charge equipotentials & conducting sphere synthesis
  pushStructured(ctx, {
    slug: "d2-str-12",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "four-point-charges",
      quadChargeNanoC: 8.0,
      quadHalfDiagCm: 8.0,
      quadPattern: "all-positive",
    },
    hiddenQuantities: [
      "quadSingleChargePotentialV",
      "quadCentrePotentialV",
      "equipotentialFieldOrthogonality",
      "conductingSphereInteriorRule",
    ],
    requiredGivens: [
      { name: "quadChargeNanoC", value: 8.0, unit: "nC", source: "either" },
      { name: "quadHalfDiagCm", value: 8.0, unit: "cm", source: "either" },
    ],
    stem: "Four identical point charges, each $+8.0\\text{ nC}$, are placed at the four corners of a square in vacuum such that each charge is at a distance of $8.0\\text{ cm}$ from the centre P.",
    planSummary: "Synthesize four-charge electric potential superposition, field symmetry, and conducting-sphere equipotentials",
    subpartPlan: [
      "calculate single-charge potential at centre",
      "calculate total scalar potential from all four charges",
      "contrast zero centre electric field vector with non-zero scalar potential and quadrupole sign flip",
      "compare four-charge equipotentials with charged conducting sphere interior",
    ],
    build: (q) => {
      const vOne = fmt3(numQ(q, "quadSingleChargePotentialV"), "V");
      const vTot = fmt3(numQ(q, "quadCentrePotentialV"), "V");
      const ortho = strQ(q, "equipotentialFieldOrthogonality");
      const sphRule = strQ(q, "conductingSphereInteriorRule");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the electric potential at P due to one $+8.0\\text{ nC}$ corner charge alone.",
            marks: 2,
            targetQuantityKey: "quadSingleChargePotentialV",
            expectedAnswer: vOne,
            workingSteps: [
              "Apply $V_{\\text{e}} = kq / r$ with $r = 0.080\\text{ m}$.",
              `Compute $V_1 = \\frac{8.99 \\times 10^9 \\times 8.0 \\times 10^{-9}}{0.080} = ${vOne}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Hence calculate the total electric potential at P due to all four $+8.0\\text{ nC}$ charges.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "quadCentrePotentialV",
            expectedAnswer: vTot,
            workingSteps: [
              `Multiply scalar potential by four: $V_{\\text{P}} = 4 \\times ${vOne} = ${vTot}$.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "Explain why the resultant electric field strength at P is zero even though the electric potential is non-zero, and state how $V_{\\text{P}}$ changes if two opposite corner charges are changed to $-8.0\\text{ nC}$.",
            marks: 3,
            dependsOnPartIds: ["b"],
            targetMode: "qualitative",
            targetQuantityKey: "equipotentialFieldOrthogonality",
            expectedAnswer: `Electric field is a vector so opposite corner fields cancel symmetrically to zero, whereas potential is a scalar so four positive terms sum. Replacing two opposite corners with $-8.0\\text{ nC}$ makes $V_{\\text{P}} = 0\\text{ V}$ along nodal equipotentials; throughout, ${ortho}.`,
            workingSteps: [
              "Contrast vector cancellation of equal opposite $E$ contributions with scalar addition of $V$.",
              "Show two $+q$ and two $-q$ charges at equal distance give $V_{\\text{P}} = 0$.",
              `Relate contour geometry: ${ortho}.`,
            ],
          },
          {
            partId: "d",
            prompt:
              "Compare the region around P in this four-charge array with the interior of a charged solid or hollow conducting sphere.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "conductingSphereInteriorRule",
            expectedAnswer: `In the four-charge square, $E = 0$ only at the isolated centre point P (a saddle point of $V$), whereas there is ${sphRule} throughout the entire interior volume.`,
            workingSteps: [
              "Note that for four discrete charges, $E = 0$ holds only at the central point P and $V$ varies away from P.",
              `Contrast with a conductor where there is ${sphRule}.`,
              "Note that zero work is needed to move a test charge anywhere inside the conducting sphere because the whole interior is one equipotential volume.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $V = kq/r$ with $q = 8.0 \\times 10^{-9}\\text{ C}$ and $r = 0.080\\text{ m}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct single-charge potential ${vOne}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct total potential ${vTot}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Explains electric field vectors from opposite corners cancel while scalar potentials add.", marks: 1 },
          { partId: "c", code: "B1", criterion: "States replacing two corners with $-8.0\\text{ nC}$ yields $V_{\\text{P}} = 0\\text{ V}$.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Links equipotentials and field lines: ${ortho}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Notes $E = 0$ occurs only at the single symmetry point P in the four-charge array.", marks: 1 },
          { partId: "d", code: "B1", criterion: `States ${sphRule}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Concludes the entire conducting interior is an equipotential volume requiring zero work to move a charge inside.", marks: 1 },
        ],
        workedSolution: `(a) $V_1 = \\frac{8.99 \\times 10^9 \\times 8.0 \\times 10^{-9}}{0.080} = ${vOne}$. (b) $V_{\\text{P}} = 4 V_1 = ${vTot}$. (c) Opposite electric field vectors cancel at P while positive scalar potentials add; replacing two opposite charges with $-8.0\\text{ nC}$ gives $V_{\\text{P}} = 0\\text{ V}$, and ${ortho}. (d) Unlike the isolated zero-field point P here, a conductor exhibits ${sphRule}.`,
      };
    },
  });
}

/* ========================================================================== */
/*  3. ib-d3-wire-force-parallel-wires (12 items: ALL SL — D.3)               */
/* ========================================================================== */

function addD3ForcesItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-d3-wire-force-parallel-wires";
  const domain: PhysicsDomainId = "em-induction";
  const topicId: IbCdeTopicId = "ib-theme-d";
  const subtopicId: IbCdeSubtopicId = "ib-d3-motion-em-fields";
  const conceptId = "ib-magnetic-force-conductor-parallel-wires";

  const baseSpec = {
    kind,
    mode: "angled-conductor" as const,
    bFieldT: 0.4,
    current1A: 6.0,
    current2A: 12.0,
    wireLengthM: 0.45,
    angleDeg: 35,
    wireSeparationCm: 4.0,
    sameDirection: true,
    particleSpeedMs: 2.5e6,
    chargeMultipleE: 1,
  };

  // 1 (SL Calc MCQ): Angled wire F = BIL sin theta
  pushCalcMcq(ctx, {
    slug: "d3-mcq-01",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-conductor",
      bFieldT: 0.4,
      current1A: 6.0,
      wireLengthM: 0.45,
      angleDeg: 35,
    },
    hiddenQuantities: ["wireForceN", "wireMaxForceN"],
    requiredGivens: [
      { name: "bFieldT", value: 0.4, unit: "T", source: "either" },
      { name: "current1A", value: 6.0, unit: "A", source: "either" },
      { name: "wireLengthM", value: 0.45, unit: "m", source: "either" },
      { name: "angleDeg", value: 35, unit: "°", source: "either" },
    ],
    targetQuantityKey: "wireForceN",
    unit: "N",
    stem: "A straight copper conductor of length $0.45\\text{ m}$ carries a steady current of $6.0\\text{ A}$ inside a uniform magnetic field of flux density $0.40\\text{ T}$. The wire makes an angle of $35^{\\circ}$ with the magnetic field lines. What is the magnitude of the magnetic force on the conductor?",
    distractors: (q) => [
      {
        value: numQ(q, "wireMaxForceN"),
        rationale: "Omits the $\\sin\\theta$ factor and computes $BIL$ as if the wire were perpendicular to $B$.",
      },
      {
        value: numQ(q, "wireMaxForceN") * Math.cos((35 * Math.PI) / 180),
        rationale: "Uses $\\cos 35^{\\circ}$ instead of $\\sin 35^{\\circ}$ in $F = BIL\\sin\\theta$.",
      },
      {
        value: numQ(q, "wireForceN") / 0.45,
        rationale: "Computes force per unit length instead of multiplying by conductor length $L$.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Apply $F = BIL\\sin\\theta = 0.40 \\times 6.0 \\times 0.45 \\times \\sin 35^{\\circ} = ${ans}$.`,
    planSummary: "Calculate magnetic force on an angled current-carrying conductor",
  });

  // 2 (SL Calc MCQ): Force per unit length between two parallel wires
  pushCalcMcq(ctx, {
    slug: "d3-mcq-02",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 8.0,
      current2A: 12.0,
      wireSeparationCm: 4.0,
      sameDirection: true,
    },
    hiddenQuantities: ["forcePerLengthNPerM", "parallelWireTotalForceN"],
    requiredGivens: [
      { name: "current1A", value: 8.0, unit: "A", source: "either" },
      { name: "current2A", value: 12.0, unit: "A", source: "either" },
      { name: "wireSeparationCm", value: 4.0, unit: "cm", source: "either" },
    ],
    targetQuantityKey: "forcePerLengthNPerM",
    unit: "N m⁻¹",
    stem: "Two long, parallel conducting cables in air carry currents $I_1 = 8.0\\text{ A}$ and $I_2 = 12.0\\text{ A}$ in the same direction and are separated by $r = 4.0\\text{ cm}$. What is the magnitude of the magnetic force per unit length between the cables?",
    distractors: (q) => [
      {
        value: numQ(q, "forcePerLengthNPerM") * 2 * Math.PI,
        rationale: "Omits the factor of $2\\pi$ in the denominator of $\\mu_0 I_1 I_2 / (2\\pi r)$.",
      },
      {
        value: numQ(q, "forcePerLengthNPerM") / 0.04,
        rationale: "Uses an inverse-square separation $r^2$ instead of $r$.",
      },
      {
        value: numQ(q, "forcePerLengthNPerM") * 0.01,
        rationale: "Substitutes $r = 4.0\\text{ cm}$ directly without converting to metres.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Using $\\frac{F}{L} = \\mu_0\\frac{I_1 I_2}{2\\pi r} = \\frac{(4\\pi \\times 10^{-7})(8.0)(12.0)}{2\\pi(0.040)} = ${ans}$.`,
    planSummary: "Calculate magnetic force per unit length between two parallel current-carrying wires",
  });

  // 3 (SL Calc MCQ): Total repulsive force on length L of parallel busbars
  pushCalcMcq(ctx, {
    slug: "d3-mcq-03",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 15.0,
      current2A: 20.0,
      wireLengthM: 1.5,
      wireSeparationCm: 5.0,
      sameDirection: false,
    },
    hiddenQuantities: ["parallelWireTotalForceN", "forcePerLengthNPerM"],
    requiredGivens: [
      { name: "current1A", value: 15.0, unit: "A", source: "either" },
      { name: "current2A", value: 20.0, unit: "A", source: "either" },
      { name: "wireLengthM", value: 1.5, unit: "m", source: "stem" },
      { name: "wireSeparationCm", value: 5.0, unit: "cm", source: "either" },
    ],
    targetQuantityKey: "parallelWireTotalForceN",
    unit: "N",
    stem: "Two straight parallel power busbars of length $1.50\\text{ m}$ are separated by $5.0\\text{ cm}$ and carry currents of $15.0\\text{ A}$ and $20.0\\text{ A}$ in opposite directions. Calculate the total magnetic repulsive force acting on one busbar.",
    distractors: (q) => [
      {
        value: numQ(q, "forcePerLengthNPerM"),
        rationale: "Finds the force per unit length and forgets to multiply by the $1.50\\text{ m}$ length.",
      },
      {
        value: numQ(q, "parallelWireTotalForceN") * 2,
        rationale: "Applies an extraneous factor of two by adding forces on both busbars.",
      },
      {
        value: numQ(q, "parallelWireTotalForceN") * 0.5,
        rationale: "Divides by two in $\\mu_0 / (2\\pi)$ twice.",
      },
    ],
    workedSolution: (_q, ans) =>
      `First find $\\frac{F}{L} = \\frac{\\mu_0 I_1 I_2}{2\\pi r} = \\frac{4\\pi \\times 10^{-7} \\times 15.0 \\times 20.0}{2\\pi \\times 0.050} = 1.20 \\times 10^{-3}\\text{ N m}^{-1}$. Over $L = 1.50\\text{ m}$, $F = 1.20 \\times 10^{-3} \\times 1.50 = ${ans}$.`,
    planSummary: "Compute total magnetic force on a finite length of parallel current busbars",
  });

  // 4 (SL Calc MCQ): Non-90 deg Lorentz force F = qvB sin theta (in piconewtons)
  pushCalcMcq(ctx, {
    slug: "d3-mcq-04",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-charge-lorentz",
      bFieldT: 1.5,
      angleDeg: 30,
      particleSpeedMs: 6.0e6,
      chargeMultipleE: 2,
    },
    hiddenQuantities: ["lorentzForcePn"],
    requiredGivens: [
      { name: "bFieldT", value: 1.5, unit: "T", source: "either" },
      { name: "particleSpeedMs", value: 6.0e6, unit: "m s⁻¹", source: "either" },
      { name: "angleDeg", value: 30, unit: "°", source: "either" },
    ],
    targetQuantityKey: "lorentzForcePn",
    unit: "pN",
    stem: "An alpha particle ($q = +2e = 3.20 \\times 10^{-19}\\text{ C}$) enters a uniform magnetic field of flux density $1.50\\text{ T}$ at speed $6.00 \\times 10^{6}\\text{ m s}^{-1}$ directed at $30.0^{\\circ}$ to the field lines. What is the magnitude of the magnetic force on the alpha particle in piconewtons ($1\\text{ pN} = 10^{-12}\\text{ N}$)?",
    distractors: (q) => [
      {
        value: numQ(q, "lorentzForcePn") * 2,
        rationale: "Omits $\\sin 30^{\\circ} = 0.5$ and calculates $qvB$ directly.",
      },
      {
        value: numQ(q, "lorentzForcePn") * Math.sqrt(3),
        rationale: "Uses $\\cos 30^{\\circ}$ instead of $\\sin 30^{\\circ}$.",
      },
      {
        value: numQ(q, "lorentzForcePn") * 0.5,
        rationale: "Uses a single elementary charge $+e$ instead of $+2e$ for an alpha particle.",
      },
    ],
    workedSolution: (_q, ans) =>
      `From $F = qvB\\sin\\theta = (3.20 \\times 10^{-19})(6.00 \\times 10^6)(1.50)\\sin 30.0^{\\circ} = 1.44 \\times 10^{-12}\\text{ N} = ${ans}$.`,
    planSummary: "Calculate magnetic Lorentz force on an alpha particle entering a field obliquely",
  });

  // 5 (SL Qual MCQ): Direction of force between parallel wires (same direction -> attractive)
  pushQualMcq(ctx, {
    slug: "d3-qual-05",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 6.0,
      current2A: 6.0,
      wireSeparationCm: 5.0,
      sameDirection: true,
    },
    targetQuantityKey: "parallelWireInteraction",
    stem: "Two long parallel conductors carry steady conventional currents in the same direction to the right. Using the right-hand grip rule for the magnetic field of wire 1 at wire 2 and the force rule on wire 2, what interaction occurs between the wires?",
    correctOption: (a) =>
      `They experience an ${a} to each other.`,
    distractors: [
      {
        text: "They experience a repulsive magnetic force because like currents repel in the same way as like electric charges.",
        rationale: "Parallel currents in the same direction attract magnetically; unlike electrostatics, like-direction currents attract.",
      },
      {
        text: "They experience zero magnetic force because the magnetic field lines of both wires run parallel to the currents.",
        rationale: "The magnetic field of wire 1 circles the wire and is strictly perpendicular to wire 2, producing a non-zero force.",
      },
      {
        text: "They experience forces purely parallel to the wires trying to stretch each conductor lengthwise.",
        rationale: "The magnetic force is perpendicular to both current and field, acting directly toward the other wire.",
      },
    ],
    workedSolution: (a) =>
      `By the right-hand grip rule, wire 1 produces a field into the page at wire 2; applying the force rule to the rightward current in wire 2 yields an upward force toward wire 1, giving an ${a}.`,
    planSummary: "Deduce attractive interaction between parallel currents flowing in the same direction",
  });

  // 6 (SL Qual MCQ): Newton 3rd law on unequal parallel currents
  pushQualMcq(ctx, {
    slug: "d3-qual-06",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 4.0,
      current2A: 16.0,
      wireSeparationCm: 6.0,
      sameDirection: false,
    },
    targetQuantityKey: "parallelWireNewton3",
    stem: "Two long parallel wires carry antiparallel currents of $I_1 = 4.0\\text{ A}$ and $I_2 = 16.0\\text{ A}$. How does the magnetic force per unit length acting on wire 1 compare with that acting on wire 2?",
    correctOption: (a) =>
      `The magnetic forces are ${a}, obeying Newton's third law.`,
    distractors: [
      {
        text: "Wire 2 experiences four times the magnetic force per unit length because it carries four times the current.",
        rationale: "Wire 2 sits in the weaker field of wire 1 while wire 1 sits in the stronger field of wire 2; the product $I_1 I_2$ is identical for both.",
      },
      {
        text: "Wire 1 experiences four times the magnetic force per unit length because it lies in the stronger magnetic field created by wire 2.",
        rationale: "Although $B_2 = 4B_1$, the force on wire 1 is $B_2 I_1 L$, which equals $B_1 I_2 L$ on wire 2.",
      },
      {
        text: "Both wires experience forces in the same direction perpendicular to the plane containing the wires.",
        rationale: "Antiparallel currents push directly away from each other in opposite directions.",
      },
    ],
    workedSolution: (a) =>
      `Because $\\frac{F}{L} = \\mu_0\\frac{I_1 I_2}{2\\pi r}$ is symmetric in $I_1$ and $I_2$, the forces are ${a}.`,
    planSummary: "Apply Newton third law to parallel conductors carrying unequal currents",
  });

  // 7 (SL Qual MCQ): Zero work done by static magnetic force (constant KE)
  pushQualMcq(ctx, {
    slug: "d3-qual-07",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-charge-lorentz",
      bFieldT: 0.5,
      angleDeg: 45,
      particleSpeedMs: 3.0e6,
      chargeMultipleE: 1,
    },
    targetQuantityKey: "zeroMagneticWorkReason",
    stem: "A beam of protons enters a region of uniform static magnetic field in a vacuum. Why does the speed and kinetic energy of each proton stay constant while it moves through the magnetic field?",
    correctOption: (a) =>
      `Because the ${a}.`,
    distractors: [
      {
        text: "Because the magnetic force acts parallel to velocity and balances the proton's electrostatic drag.",
        rationale: "A magnetic force is never parallel to velocity, and there is no drag in vacuum.",
      },
      {
        text: "Because a uniform magnetic field exerts zero force on any positively charged particle once it is inside.",
        rationale: "A moving charge with a velocity component perpendicular to $B$ experiences a continuous deflecting force.",
      },
      {
        text: "Because magnetic potential energy increases by the exact amount of work done on the proton.",
        rationale: "No work is done by a static magnetic force since $\\vec{F} \\perp \\vec{v}$ at every instant.",
      },
    ],
    workedSolution: (a) =>
      `Work done is $W = Fs\\cos 90^{\\circ} = 0$: the ${a}, so the field changes only the direction of velocity.`,
    planSummary: "Explain why a static magnetic field keeps charged particle kinetic energy constant",
  });

  // 8 (SL Qual MCQ): Zero force condition on straight conductor
  pushQualMcq(ctx, {
    slug: "d3-qual-08",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-conductor",
      bFieldT: 0.3,
      current1A: 5.0,
      wireLengthM: 0.4,
      angleDeg: 45,
    },
    targetQuantityKey: "angledWireZeroForceCondition",
    stem: "A straight wire carrying a steady direct current is rotated inside a uniform magnetic field. Under what orientation does the wire experience zero magnetic force?",
    correctOption: (a) =>
      `There is ${a}, where $\\sin\\theta = 0$.`,
    distractors: [
      {
        text: "Zero magnetic force occurs when the conductor is aligned perpendicular to the magnetic field lines.",
        rationale: "Perpendicular orientation ($\\theta = 90^{\\circ}$) maximizes the force at $F = BIL$.",
      },
      {
        text: "Zero magnetic force occurs when the conductor is placed at an angle of forty-five degrees to the field lines.",
        rationale: "At $45^{\\circ}$, $F = BIL\\sin 45^{\\circ} \\approx 0.707 BIL$, which is non-zero.",
      },
      {
        text: "A current-carrying wire always experiences a non-zero magnetic force regardless of orientation inside a magnetic field.",
        rationale: "When $\\theta = 0^{\\circ}$ or $180^{\\circ}$, $\\sin\\theta = 0$ so $F = 0$.",
      },
    ],
    workedSolution: (a) =>
      `From $F = BIL\\sin\\theta$, there is ${a}.`,
    planSummary: "Identify the orientation yielding zero magnetic force on a current-carrying wire",
  });

  // 9 (SL Structured, 6 marks): Angled copper rod F = BIL sin theta + max force + zero force orientation
  pushStructured(ctx, {
    slug: "d3-str-09",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-conductor",
      bFieldT: 0.5,
      current1A: 8.5,
      wireLengthM: 0.6,
      angleDeg: 53,
    },
    hiddenQuantities: [
      "wireForceN",
      "wireMaxForceN",
      "angledWireZeroForceCondition",
    ],
    requiredGivens: [
      { name: "bFieldT", value: 0.5, unit: "T", source: "either" },
      { name: "current1A", value: 8.5, unit: "A", source: "either" },
      { name: "wireLengthM", value: 0.6, unit: "m", source: "either" },
      { name: "angleDeg", value: 53, unit: "°", source: "either" },
    ],
    stem: "A rigid copper rod of length $0.60\\text{ m}$ carries a steady current of $8.5\\text{ A}$ inside a uniform horizontal magnetic field of $0.50\\text{ T}$. The rod is inclined at $53.0^{\\circ}$ to the field lines in the plane of the page.",
    planSummary: "Analyse angled and perpendicular magnetic forces on a current-carrying rod",
    subpartPlan: [
      "calculate magnetic force on inclined rod",
      "calculate maximum force when perpendicular to field",
      "state zero-force orientation and force direction rule",
    ],
    build: (q) => {
      const fAng = fmt3(numQ(q, "wireForceN"), "N");
      const fMax = fmt3(numQ(q, "wireMaxForceN"), "N");
      const zeroCond = strQ(q, "angledWireZeroForceCondition");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the magnitude of the magnetic force acting on the inclined rod.",
            marks: 2,
            targetQuantityKey: "wireForceN",
            expectedAnswer: fAng,
            workingSteps: [
              "Apply $F = BIL\\sin\\theta$.",
              `Compute $F = 0.50 \\times 8.5 \\times 0.60 \\times \\sin 53.0^{\\circ} = ${fAng}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the maximum magnetic force obtainable by rotating the rod within the same magnetic field.",
            marks: 2,
            targetQuantityKey: "wireMaxForceN",
            expectedAnswer: fMax,
            workingSteps: [
              "Maximum force occurs at $\\theta = 90^{\\circ}$ where $\\sin 90^{\\circ} = 1$.",
              `Compute $F_{\\max} = BIL = 0.50 \\times 8.5 \\times 0.60 = ${fMax}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the orientation of the rod that gives zero magnetic force and state the direction of the force on the inclined rod relative to the plane of the page.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "angledWireZeroForceCondition",
            expectedAnswer: `There is ${zeroCond}. For the inclined rod shown in the diagram, the force acts perpendicular to the plane of the page (into the page by the right-hand palm / left-hand motor rule).`,
            workingSteps: [
              `State ${zeroCond}.`,
              "Apply the perpendicular force rule to rightward $B$ and up-right current $I$ to find direction into the page.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $F = BIL\\sin 53.0^{\\circ}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct force ${fAng}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $\\theta = 90^{\\circ}$ ($F_{\\max} = BIL$).", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct maximum force ${fMax}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${zeroCond}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Identifies force acts perpendicular to (into) the plane of the page.", marks: 1 },
        ],
        workedSolution: `(a) $F = 0.50 \\times 8.5 \\times 0.60 \\times \\sin 53.0^{\\circ} = ${fAng}$. (b) $F_{\\max} = 0.50 \\times 8.5 \\times 0.60 = ${fMax}$. (c) There is ${zeroCond}; for the shown up-right current in a rightward $B$-field, the force points perpendicularly into the page.`,
      };
    },
  });

  // 10 (SL Structured, 7 marks): Parallel overhead cables B1 at wire 2 + F/L + F + attraction/Newton 3
  pushStructured(ctx, {
    slug: "d3-str-10",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 18.0,
      current2A: 10.0,
      wireLengthM: 2.0,
      wireSeparationCm: 6.0,
      sameDirection: true,
    },
    hiddenQuantities: [
      "bFromWire1AtWire2T",
      "forcePerLengthNPerM",
      "parallelWireTotalForceN",
      "parallelWireInteraction",
    ],
    requiredGivens: [
      { name: "current1A", value: 18.0, unit: "A", source: "either" },
      { name: "current2A", value: 10.0, unit: "A", source: "either" },
      { name: "wireLengthM", value: 2.0, unit: "m", source: "stem" },
      { name: "wireSeparationCm", value: 6.0, unit: "cm", source: "either" },
    ],
    stem: "Two long parallel conductors of length $2.00\\text{ m}$ are separated by $6.0\\text{ cm}$ in air. Wire 1 carries $I_1 = 18.0\\text{ A}$ and wire 2 carries $I_2 = 10.0\\text{ A}$ in the same direction.",
    planSummary: "Derive and evaluate magnetic flux density, force per unit length, total force, and interaction direction for parallel cables",
    subpartPlan: [
      "calculate magnetic flux density produced by wire one at wire two",
      "calculate force per unit length between the wires",
      "calculate total force on the cable section",
      "state attraction and compare force magnitudes on both wires",
    ],
    build: (q) => {
      const b1 = fmt3(numQ(q, "bFromWire1AtWire2T"), "T");
      const fPerL = fmt3(numQ(q, "forcePerLengthNPerM"), "N m⁻¹");
      const fTot = fmt3(numQ(q, "parallelWireTotalForceN"), "N");
      const inter = strQ(q, "parallelWireInteraction");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the magnetic flux density $B_1$ produced by wire 1 at the position of wire 2 using $B = \\frac{\\mu_0 I}{2\\pi r}$.",
            marks: 2,
            targetQuantityKey: "bFromWire1AtWire2T",
            expectedAnswer: b1,
            workingSteps: [
              "Substitute $\\mu_0 = 4\\pi \\times 10^{-7}\\text{ T m A}^{-1}$, $I_1 = 18.0\\text{ A}$, $r = 0.060\\text{ m}$.",
              `Obtain $B_1 = \\frac{4\\pi \\times 10^{-7} \\times 18.0}{2\\pi \\times 0.060} = ${b1}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the magnetic force per unit length between the two wires.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "forcePerLengthNPerM",
            expectedAnswer: fPerL,
            workingSteps: [
              "Apply $\\frac{F}{L} = B_1 I_2 = \\mu_0\\frac{I_1 I_2}{2\\pi r}$.",
              `Compute $\\frac{F}{L} = ${b1} \\times 10.0\\text{ A} = ${fPerL}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the total magnetic force acting on the $2.00\\text{ m}$ section of wire 2.",
            marks: 1,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "parallelWireTotalForceN",
            expectedAnswer: fTot,
            workingSteps: [`Multiply ${fPerL} by $2.00\\text{ m}$ to obtain ${fTot}.`],
          },
          {
            partId: "d",
            prompt: "State whether the force between the conductors is attractive or repulsive, and state the magnitude of the force acting on wire 1.",
            marks: 2,
            dependsOnPartIds: ["c"],
            targetMode: "qualitative",
            targetQuantityKey: "parallelWireInteraction",
            expectedAnswer: `The wires experience an ${inter}, and by Newton's third law wire 1 experiences an equal-magnitude opposite force toward wire 2.`,
            workingSteps: [
              `State ${inter}.`,
              "Apply Newton's third law to conclude both wires experience equal-magnitude opposite forces.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $B_1 = \\mu_0 I_1 / (2\\pi r)$ with $r = 0.060\\text{ m}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct magnetic flux density ${b1}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $F/L = \\mu_0 I_1 I_2 / (2\\pi r)$ or $B_1 I_2$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct force per unit length ${fPerL}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct total force ${fTot}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: `States ${inter}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "States force on wire 1 has the exact same magnitude in the opposite direction.", marks: 1 },
        ],
        workedSolution: `(a) $B_1 = \\frac{\\mu_0 I_1}{2\\pi r} = ${b1}$. (b) $\\frac{F}{L} = B_1 I_2 = ${fPerL}$. (c) $F = (F/L)L = ${fTot}$. (d) This is an ${inter}, and by Newton's third law wire 1 experiences the same magnitude of force toward wire 2.`,
      };
    },
  });

  // 11 (SL Structured, 6 marks): Mid-plane B superposition between opposite parallel wires
  pushStructured(ctx, {
    slug: "d3-str-11",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "parallel-wires",
      current1A: 12.0,
      current2A: 8.0,
      wireLengthM: 1.0,
      wireSeparationCm: 8.0,
      sameDirection: false,
    },
    hiddenQuantities: [
      "midpointBFieldT",
      "forcePerLengthNPerM",
      "midplaneSuperposition",
    ],
    requiredGivens: [
      { name: "current1A", value: 12.0, unit: "A", source: "either" },
      { name: "current2A", value: 8.0, unit: "A", source: "either" },
      { name: "wireSeparationCm", value: 8.0, unit: "cm", source: "either" },
    ],
    stem: "Two long parallel conductors separated by $8.0\\text{ cm}$ carry currents $I_1 = 12.0\\text{ A}$ to the right and $I_2 = 8.0\\text{ A}$ to the left. Point M lies at the exact midpoint $4.0\\text{ cm}$ from each wire.",
    planSummary: "Superpose magnetic fields at the midpoint between antiparallel wires and determine force per unit length",
    subpartPlan: [
      "explain field reinforcement at midpoint using right-hand grip rule",
      "calculate resultant magnetic flux density at midpoint",
      "calculate repulsive force per unit length between wires",
    ],
    build: (q) => {
      const bMid = fmt3(numQ(q, "midpointBFieldT"), "T");
      const fPerL = fmt3(numQ(q, "forcePerLengthNPerM"), "N m⁻¹");
      const superpos = strQ(q, "midplaneSuperposition");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Use the right-hand grip rule to explain whether the magnetic fields from the two wires add or subtract at the midpoint M.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "midplaneSuperposition",
            expectedAnswer: `Wire 1 (rightward current above M) produces a field into the page at M, and wire 2 (leftward current below M) also produces a field into the page at M; therefore the ${superpos}.`,
            workingSteps: [
              "Apply right-hand grip rule below wire 1: field points into the page.",
              `Apply right-hand grip rule above wire 2: field also points into the page, so ${superpos}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the resultant magnetic flux density at the midpoint M.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "midpointBFieldT",
            expectedAnswer: bMid,
            workingSteps: [
              "At distance $r/2 = 0.040\\text{ m}$, $B_{\\text{M}} = \\frac{\\mu_0 (I_1 + I_2)}{2\\pi (r/2)}$.",
              `Substitute $I_1 + I_2 = 20.0\\text{ A}$ and $0.040\\text{ m}$ to obtain $B_{\\text{M}} = ${bMid}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the magnetic force per unit length between the two wires and state whether it is attractive or repulsive.",
            marks: 2,
            targetQuantityKey: "forcePerLengthNPerM",
            expectedAnswer: `${fPerL} (repulsive)`,
            workingSteps: [
              `Apply $\\frac{F}{L} = \\mu_0\\frac{I_1 I_2}{2\\pi r} = \\frac{4\\pi \\times 10^{-7} \\times 12.0 \\times 8.0}{2\\pi \\times 0.080} = ${fPerL}$.`,
              "Opposite currents repel each other.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "Applies right-hand grip rule to show both fields point into the page at M.", marks: 1 },
          { partId: "a", code: "B1", criterion: `Concludes ${superpos}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Uses $r/2 = 0.040\\text{ m}$ and sums $B_1 + B_2$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct resultant midpoint field ${bMid}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct force per unit length ${fPerL}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Identifies the interaction as repulsive.", marks: 1 },
        ],
        workedSolution: `(a) Both wires generate fields directed into the page at M, so ${superpos}. (b) $B_{\\text{M}} = \\frac{4\\pi \\times 10^{-7} \\times (12.0 + 8.0)}{2\\pi \\times 0.040} = ${bMid}$. (c) $\\frac{F}{L} = \\frac{4\\pi \\times 10^{-7} \\times 12.0 \\times 8.0}{2\\pi \\times 0.080} = ${fPerL}$, which is repulsive because the currents flow in opposite directions.`,
      };
    },
  });

  // 12 (SL Extended Paper 2 Structured, 8 marks): Oblique alpha particle F = qvB sin theta + components + constant KE proof
  pushStructured(ctx, {
    slug: "d3-str-12",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "angled-charge-lorentz",
      bFieldT: 0.8,
      angleDeg: 40,
      particleSpeedMs: 4.0e6,
      chargeMultipleE: 2,
    },
    hiddenQuantities: [
      "vPerpMs",
      "vParallelMs",
      "lorentzForceN",
      "zeroMagneticWorkReason",
    ],
    requiredGivens: [
      { name: "bFieldT", value: 0.8, unit: "T", source: "either" },
      { name: "particleSpeedMs", value: 4.0e6, unit: "m s⁻¹", source: "either" },
      { name: "angleDeg", value: 40, unit: "°", source: "either" },
    ],
    stem: "An alpha particle (charge $q = +2e = 3.20 \\times 10^{-19}\\text{ C}$) enters a large uniform static magnetic field of flux density $0.80\\text{ T}$ with speed $4.00 \\times 10^{6}\\text{ m s}^{-1}$ at an angle of $40.0^{\\circ}$ to the magnetic field lines.",
    planSummary: "Resolve oblique velocity components, compute Lorentz force, and prove constant kinetic energy in a static magnetic field",
    subpartPlan: [
      "calculate perpendicular and parallel velocity components",
      "calculate magnitude of magnetic force on alpha particle",
      "explain constant kinetic energy and resulting helical path",
    ],
    build: (q) => {
      const vPerp = fmt3(numQ(q, "vPerpMs"), "m s⁻¹");
      const vPar = fmt3(numQ(q, "vParallelMs"), "m s⁻¹");
      const fLor = fmt3(numQ(q, "lorentzForceN"), "N");
      const zeroW = strQ(q, "zeroMagneticWorkReason");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the component of velocity perpendicular to the magnetic field, $v_{\\perp}$.",
            marks: 1,
            targetQuantityKey: "vPerpMs",
            expectedAnswer: vPerp,
            workingSteps: [`$v_{\\perp} = v\\sin 40.0^{\\circ} = 4.00 \\times 10^6 \\times \\sin 40.0^{\\circ} = ${vPerp}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the component of velocity parallel to the magnetic field, $v_{\\parallel}$.",
            marks: 1,
            targetQuantityKey: "vParallelMs",
            expectedAnswer: vPar,
            workingSteps: [`$v_{\\parallel} = v\\cos 40.0^{\\circ} = 4.00 \\times 10^6 \\times \\cos 40.0^{\\circ} = ${vPar}$.`],
          },
          {
            partId: "c",
            prompt: "Calculate the magnitude of the magnetic force acting on the alpha particle.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "lorentzForceN",
            expectedAnswer: fLor,
            workingSteps: [
              "Apply $F = qvB\\sin\\theta = q v_{\\perp} B$ with $q = 3.20 \\times 10^{-19}\\text{ C}$.",
              `Compute $F = (3.20 \\times 10^{-19})(${vPerp})(0.80) = ${fLor}$.`,
            ],
          },
          {
            partId: "d",
            prompt:
              "Explain why the kinetic energy of the alpha particle remains constant inside the static magnetic field, and describe the resulting three-dimensional path qualitatively.",
            marks: 4,
            dependsOnPartIds: ["a", "b", "c"],
            targetMode: "qualitative",
            targetQuantityKey: "zeroMagneticWorkReason",
            expectedAnswer: `The ${zeroW} since $W = Fs\\cos 90^{\\circ} = 0$. The perpendicular component drives uniform circular motion around the field lines while the unaffected parallel component produces steady drift along $B$, combining into a uniform helix.`,
            workingSteps: [
              "Note that the magnetic force acts at right angles to velocity at all times.",
              `Deduce zero work done ($W = 0$), so ${zeroW}.`,
              "Explain circular motion from $v_{\\perp}$ combined with constant velocity $v_{\\parallel}$ parallel to $B$.",
              "Name the resulting trajectory as a uniform helix.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct perpendicular component ${vPerp}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct parallel component ${vPar}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Uses $q = 2e = 3.20 \\times 10^{-19}\\text{ C}$ in $F = qvB\\sin 40.0^{\\circ}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct magnetic force ${fLor}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "States magnetic force is always perpendicular to instantaneous velocity.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${zeroW}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Notes $v_{\\parallel}$ is unaffected (zero parallel force) while $v_{\\perp}$ gives circular motion.", marks: 1 },
          { partId: "d", code: "B1", criterion: "Identifies the combined path as a uniform helix.", marks: 1 },
        ],
        workedSolution: `(a) $v_{\\perp} = 4.00 \\times 10^6 \\sin 40.0^{\\circ} = ${vPerp}$. (b) $v_{\\parallel} = 4.00 \\times 10^6 \\cos 40.0^{\\circ} = ${vPar}$. (c) $F = (3.20 \\times 10^{-19})(4.00 \\times 10^6)(0.80)\\sin 40.0^{\\circ} = ${fLor}$. (d) The ${zeroW}. Because $v_{\\perp}$ executes circular motion and $v_{\\parallel}$ remains constant along $B$, the particle traces a uniform helix.`,
      };
    },
  });
}

/* ========================================================================== */
/*  4. ib-e2-compton-scattering-duality (12 items: ALL HL — E.2)              */
/* ========================================================================== */

function addE2ComptonItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-e2-compton-scattering-duality";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const topicId: IbCdeTopicId = "ib-theme-e";
  const subtopicId: IbCdeSubtopicId = "ib-e2-quantum-physics";
  const conceptId = "compton-scattering-de-broglie-duality";

  const baseSpec = {
    kind,
    mode: "compton-collision" as const,
    incidentWavelengthPm: 40.0,
    scatterAngleDeg: 90,
    acceleratingVoltageV: 2500,
    apertureOrSpacingNm: 0.2,
    screenDistanceM: 0.25,
  };

  // 1 (HL Calc MCQ): Scattered wavelength at theta = 90 deg
  pushCalcMcq(ctx, {
    slug: "e2-mcq-01",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 40.0,
      scatterAngleDeg: 90,
    },
    hiddenQuantities: ["scatteredWavelengthPm", "deltaLambdaPm"],
    requiredGivens: [
      { name: "incidentWavelengthPm", value: 40.0, unit: "pm", source: "either" },
      { name: "scatterAngleDeg", value: 90, unit: "°", source: "either" },
    ],
    targetQuantityKey: "scatteredWavelengthPm",
    unit: "pm",
    stem: "Monochromatic X-rays of wavelength $\\lambda_{\\text{i}} = 40.0\\text{ pm}$ undergo Compton scattering off stationary free electrons through a scattering angle of $\\theta = 90.0^{\\circ}$. What is the scattered wavelength $\\lambda_{\\text{f}}$?",
    distractors: (q) => [
      {
        value: 40.0 - numQ(q, "deltaLambdaPm"),
        rationale: "Subtracts the Compton shift instead of adding it, violating energy conservation.",
      },
      {
        value: 40.0 + 2 * numQ(q, "deltaLambdaPm"),
        rationale: "Uses $(1 - \\cos 180^{\\circ}) = 2$ instead of $(1 - \\cos 90^{\\circ}) = 1$.",
      },
      {
        value: numQ(q, "deltaLambdaPm"),
        rationale: "Reports only the wavelength shift $\\Delta\\lambda$ rather than the final scattered wavelength $\\lambda_{\\text{f}}$.",
      },
    ],
    workedSolution: (q, ans) =>
      `The Compton shift is $\\Delta\\lambda = \\frac{h}{m_{\\text{e}} c}(1 - \\cos 90.0^{\\circ}) = ${fmt3(numQ(q, "deltaLambdaPm"), "pm")}$. Adding to $\\lambda_{\\text{i}} = 40.0\\text{ pm}$ gives $\\lambda_{\\text{f}} = ${ans}$.`,
    planSummary: "Compute scattered X-ray wavelength in right-angle Compton scattering",
  });

  // 2 (HL Calc MCQ): Compton wavelength shift at theta = 120 deg
  pushCalcMcq(ctx, {
    slug: "e2-mcq-02",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 30.0,
      scatterAngleDeg: 120,
    },
    hiddenQuantities: ["deltaLambdaPm", "scatteredWavelengthPm"],
    requiredGivens: [
      { name: "incidentWavelengthPm", value: 30.0, unit: "pm", source: "either" },
      { name: "scatterAngleDeg", value: 120, unit: "°", source: "either" },
    ],
    targetQuantityKey: "deltaLambdaPm",
    unit: "pm",
    stem: "An X-ray photon of initial wavelength $30.0\\text{ pm}$ scatters from an electron initially at rest through an angle of $120^{\\circ}$. What is the Compton wavelength shift $\\Delta\\lambda = \\lambda_{\\text{f}} - \\lambda_{\\text{i}}$?",
    distractors: (q) => [
      {
        value: numQ(q, "comptonWavelengthPm") * 0.5,
        rationale: "Evaluates $1 - (+0.5)$ instead of $1 - (-0.5)$ because $\\cos 120^{\\circ} = -0.5$.",
      },
      {
        value: numQ(q, "comptonWavelengthPm"),
        rationale: "Omits the $(1 - \\cos\\theta)$ angular factor completely.",
      },
      {
        value: numQ(q, "comptonWavelengthPm") * 2,
        rationale: "Uses the maximum backscattering factor of two instead of $1.5$.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Since $\\cos 120^{\\circ} = -0.500$, $1 - \\cos 120^{\\circ} = 1.50$. Thus $\\Delta\\lambda = \\frac{6.63 \\times 10^{-34}}{(9.11 \\times 10^{-31})(3.00 \\times 10^8)} \\times 1.50 = ${ans}$.`,
    planSummary: "Calculate Compton wavelength shift for obtuse scattering angle",
  });

  // 3 (HL Calc MCQ): Recoil electron kinetic energy in keV at 180 deg backscattering
  pushCalcMcq(ctx, {
    slug: "e2-mcq-03",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 25.0,
      scatterAngleDeg: 180,
    },
    hiddenQuantities: [
      "recoilElectronKeKev",
      "deltaLambdaPm",
      "scatteredWavelengthPm",
    ],
    requiredGivens: [
      { name: "incidentWavelengthPm", value: 25.0, unit: "pm", source: "either" },
      { name: "scatterAngleDeg", value: 180, unit: "°", source: "either" },
    ],
    targetQuantityKey: "recoilElectronKeKev",
    unit: "keV",
    stem: "An X-ray photon of wavelength $\\lambda_{\\text{i}} = 25.0\\text{ pm}$ is scattered directly backward ($\\theta = 180^{\\circ}$) by a stationary free electron. What kinetic energy is transferred to the recoil electron?",
    distractors: (q) => [
      {
        value: numQ(q, "incidentPhotonEnergyKev"),
        rationale: "Assumes the electron absorbs the entire incident photon energy instead of the difference $E_{\\text{i}} - E_{\\text{f}}$.",
      },
      {
        value: numQ(q, "scatteredPhotonEnergyKev"),
        rationale: "Reports the remaining energy of the scattered photon instead of the recoil electron kinetic energy.",
      },
      {
        value: numQ(q, "recoilElectronKeKev") * 0.5,
        rationale: "Uses $(1 - \\cos 90^{\\circ}) = 1$ instead of $(1 - \\cos 180^{\\circ}) = 2$ for backscattering.",
      },
    ],
    workedSolution: (q, ans) =>
      `At $180^{\\circ}$, $\\Delta\\lambda = 2\\frac{h}{m_{\\text{e}} c} = ${fmt3(numQ(q, "deltaLambdaPm"), "pm")}$, so $\\lambda_{\\text{f}} = ${fmt3(numQ(q, "scatteredWavelengthPm"), "pm")}$. By energy conservation, $E_{\\text{k}} = hc\\left(\\frac{1}{\\lambda_{\\text{i}}} - \\frac{1}{\\lambda_{\\text{f}}}\\right) = ${fmt3(numQ(q, "incidentPhotonEnergyKev"), "keV")} - ${fmt3(numQ(q, "scatteredPhotonEnergyKev"), "keV")} = ${ans}$.`,
    planSummary: "Determine recoil electron kinetic energy during head-on Compton backscattering",
  });

  // 4 (HL Calc MCQ): de Broglie wavelength of accelerated electrons
  pushCalcMcq(ctx, {
    slug: "e2-mcq-04",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "de-broglie-diffraction",
      acceleratingVoltageV: 2500,
      apertureOrSpacingNm: 0.2,
      screenDistanceM: 0.25,
    },
    hiddenQuantities: ["deBroglieWavelengthPm", "electronMomentumNs"],
    requiredGivens: [
      { name: "acceleratingVoltageV", value: 2500, unit: "V", source: "either" },
    ],
    targetQuantityKey: "deBroglieWavelengthPm",
    unit: "pm",
    stem: "In an electron diffraction tube, electrons are accelerated from rest through a potential difference of $2500\\text{ V}$. Ignoring relativistic effects, what is the de Broglie wavelength of these electrons?",
    distractors: (q) => [
      {
        value: numQ(q, "deBroglieWavelengthPm") * Math.SQRT2,
        rationale: "Omits the factor of $2$ inside $p = \\sqrt{2 m_{\\text{e}} e V}$.",
      },
      {
        value: numQ(q, "deBroglieWavelengthPm") * 0.5,
        rationale: "Divides the wavelength by two through a kinetic-energy rearrangement slip.",
      },
      {
        value: (IB_CDE_PLANCK_JS / (2 * IB_CDE_ELECTRON_MASS_KG * IB_CDE_ELEMENTARY_CHARGE_C * 2500)) * 1e12,
        rationale: "Forgets to take the square root when obtaining momentum from kinetic energy.",
      },
    ],
    workedSolution: (q, ans) =>
      `Momentum $p = \\sqrt{2 m_{\\text{e}} e V} = \\sqrt{2(9.11 \\times 10^{-31})(1.60 \\times 10^{-19})(2500)} = ${fmt3(numQ(q, "electronMomentumNs"), "kg m s⁻¹")}$. Thus $\\lambda = \\frac{h}{p} = ${ans}$.`,
    planSummary: "Calculate electron de Broglie wavelength from accelerating potential difference",
  });

  // 5 (HL Qual MCQ): Why scattered photon has longer wavelength
  pushQualMcq(ctx, {
    slug: "e2-qual-05",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 45.0,
      scatterAngleDeg: 60,
    },
    targetQuantityKey: "comptonWavelengthShiftRule",
    stem: "In Compton scattering, X-ray photons collide elastically with free stationary electrons. Why does the scattered radiation always emerge with a longer wavelength than the incident radiation for any non-zero scattering angle?",
    correctOption: (a) =>
      `By conservation of energy, the ${a}.`,
    distractors: [
      {
        text: "The photon slows down below the speed of light in vacuum after losing energy to the electron.",
        rationale: "Photons always travel at speed $c$ in vacuum; losing energy reduces frequency and increases wavelength.",
      },
      {
        text: "Classical electromagnetic wave diffraction stretches the wave crest spacing as it bends around the electron.",
        rationale: "Classical wave scattering predicts radiation re-emitted at the exact same frequency and wavelength.",
      },
      {
        text: "The electron absorbs the incident photon completely and emits two lower-energy photons in opposite directions.",
        rationale: "Compton scattering is a one-to-one elastic collision between a single photon and a free electron.",
      },
    ],
    workedSolution: (a) =>
      `Because $E = hc/\\lambda$ and total energy is conserved, the ${a}.`,
    planSummary: "Explain the wavelength increase in Compton scattering via photon energy conservation",
  });

  // 6 (HL Qual MCQ): Why Compton scattering is stronger particle-model evidence than photoelectric effect
  pushQualMcq(ctx, {
    slug: "e2-qual-06",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 35.0,
      scatterAngleDeg: 90,
    },
    targetQuantityKey: "comptonVsPhotoelectricEvidence",
    stem: "Why is Compton scattering regarded as even more convincing evidence for the particle model of electromagnetic radiation than the photoelectric effect alone?",
    correctOption: (a) =>
      `Because ${a}, directly confirming billiard-ball-like conservation of linear momentum.`,
    distractors: [
      {
        text: "Compton scattering shows light travels slower than $c$ inside graphite targets, contradicting Maxwell's equations.",
        rationale: "Compton scattering concerns photon–electron momentum transfer, not refractive speed reduction.",
      },
      {
        text: "Compton scattering requires visible red light rather than ultraviolet or X-ray frequencies.",
        rationale: "Compton shifts are measurable precisely at short X-ray or gamma wavelengths, not visible light.",
      },
      {
        text: "The photoelectric effect can be fully explained by classical wave theory whereas Compton scattering cannot.",
        rationale: "Neither effect is explained by classical wave theory, but Compton scattering uniquely proves quantized photon momentum $p = h/\\lambda$.",
      },
    ],
    workedSolution: (a) =>
      `While the photoelectric effect established quantized energy packets $E = hf$, ${a}, matching $p = h/\\lambda$ in two-dimensional momentum conservation.`,
    planSummary: "Evaluate why Compton scattering strengthens particle-model evidence beyond the photoelectric effect",
  });

  // 7 (HL Qual MCQ): Maximum Compton shift angle & independence of incident wavelength
  pushQualMcq(ctx, {
    slug: "e2-qual-07",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 50.0,
      scatterAngleDeg: 180,
    },
    targetQuantityKey: "comptonMaxShiftAngle",
    stem: "According to the Compton scattering equation $\\Delta\\lambda = \\frac{h}{m_{\\text{e}} c}(1 - \\cos\\theta)$, how does the maximum possible wavelength shift $\\Delta\\lambda_{\\max}$ behave?",
    correctOption: (a) =>
      `The ${a}.`,
    distractors: [
      {
        text: "Maximum wavelength shift occurs at ninety degrees and increases proportionally with the incident wavelength.",
        rationale: "At $90^{\\circ}$, $(1 - \\cos\\theta) = 1$, which is only half the maximum at $180^{\\circ}$, and $\\Delta\\lambda$ does not depend on $\\lambda_{\\text{i}}$.",
      },
      {
        text: "Maximum wavelength shift occurs in the forward zero-degree direction where the electron receives maximum impulse.",
        rationale: "At $\\theta = 0^{\\circ}$, $1 - \\cos 0^{\\circ} = 0$, giving zero shift and no deflection.",
      },
      {
        text: "Maximum wavelength shift decreases to zero as incident photon energy increases into the gamma-ray region.",
        rationale: "$\\Delta\\lambda_{\\max} = 2h/(m_{\\text{e}}c)$ is fixed by universal physical constants regardless of incident wavelength.",
      },
    ],
    workedSolution: (a) =>
      `Since $(1 - \\cos\\theta)$ peaks at $2$ when $\\theta = 180^{\\circ}$ and $\\frac{h}{m_{\\text{e}} c}$ contains no $\\lambda_{\\text{i}}$, the ${a}.`,
    planSummary: "Analyse angular maximum and wavelength independence of Compton shift",
  });

  // 8 (HL Qual MCQ): Effect of increasing accelerating voltage on electron diffraction minimum
  pushQualMcq(ctx, {
    slug: "e2-qual-08",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "de-broglie-diffraction",
      acceleratingVoltageV: 2000,
      apertureOrSpacingNm: 0.21,
      screenDistanceM: 0.2,
    },
    targetQuantityKey: "deBroglieMinimumShift",
    stem: "In a particle diffraction experiment, monoenergetic electrons pass through a thin polycrystalline foil and form concentric rings with a first intensity minimum at angle $\\theta_1$. What happens to $\\theta_1$ when the accelerating potential difference $V$ is increased?",
    correctOption: (a) =>
      `Higher kinetic energy means greater momentum, so ${a} toward the centre of the screen.`,
    distractors: [
      {
        text: "Increasing accelerating potential lengthens the de Broglie wavelength and expands the diffraction minimum outward.",
        rationale: "Since $\\lambda = h/\\sqrt{2m_{\\text{e}} e V}$, raising $V$ decreases $\\lambda$ and shrinks the diffraction angle.",
      },
      {
        text: "The diffraction minimum angle remains fixed because it depends solely on the atomic spacing of the target.",
        rationale: "Minimum location scales with $\\lambda/b$, so changing electron momentum changes $\\theta_1$.",
      },
      {
        text: "The rings disappear completely at higher voltage because fast electrons stop displaying wave properties.",
        rationale: "Electrons retain wave behaviour; the rings simply contract to smaller angles as $\\lambda$ decreases.",
      },
    ],
    workedSolution: (a) =>
      `From $\\lambda = h / \\sqrt{2m_{\\text{e}} e V}$ and $\\theta_1 \\approx \\lambda / b$, ${a}.`,
    planSummary: "Predict change in electron diffraction minimum angle when accelerating voltage increases",
  });

  // 9 (HL Structured, 7 marks): Photon momentum p = h/lambda + Compton shift + classical failure
  pushStructured(ctx, {
    slug: "e2-str-09",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 50.0,
      scatterAngleDeg: 60,
    },
    hiddenQuantities: [
      "incidentPhotonMomentumNs",
      "deltaLambdaPm",
      "scatteredWavelengthPm",
      "comptonWavelengthShiftRule",
    ],
    requiredGivens: [
      { name: "incidentWavelengthPm", value: 50.0, unit: "pm", source: "either" },
      { name: "scatterAngleDeg", value: 60, unit: "°", source: "either" },
    ],
    stem: "An X-ray beam of wavelength $\\lambda_{\\text{i}} = 50.0\\text{ pm}$ is directed at a carbon target where photons scatter off loosely bound stationary electrons through an angle of $\\theta = 60.0^{\\circ}$.",
    planSummary: "Calculate incident X-ray photon momentum, Compton wavelength shift, and explain classical wave failure",
    subpartPlan: [
      "calculate incident photon momentum",
      "calculate Compton shift and scattered wavelength",
      "explain wavelength increase and classical wave theory failure",
    ],
    build: (q) => {
      const pInc = fmt3(numQ(q, "incidentPhotonMomentumNs"), "kg m s⁻¹");
      const dLam = fmt3(numQ(q, "deltaLambdaPm"), "pm");
      const lamF = fmt3(numQ(q, "scatteredWavelengthPm"), "pm");
      const rule = strQ(q, "comptonWavelengthShiftRule");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the linear momentum of an incident X-ray photon.",
            marks: 2,
            targetQuantityKey: "incidentPhotonMomentumNs",
            expectedAnswer: pInc,
            workingSteps: [
              "Apply $p = h / \\lambda_{\\text{i}}$ with $\\lambda_{\\text{i}} = 50.0 \\times 10^{-12}\\text{ m}$.",
              `Compute $p = \\frac{6.63 \\times 10^{-34}}{50.0 \\times 10^{-12}} = ${pInc}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the Compton wavelength shift $\\Delta\\lambda$ at $\\theta = 60.0^{\\circ}$.",
            marks: 2,
            targetQuantityKey: "deltaLambdaPm",
            expectedAnswer: dLam,
            workingSteps: [
              "Use $\\Delta\\lambda = \\frac{h}{m_{\\text{e}} c}(1 - \\cos 60.0^{\\circ})$ with $1 - 0.500 = 0.500$.",
              `Obtain $\\Delta\\lambda = 2.43\\text{ pm} \\times 0.500 = ${dLam}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "State the scattered photon wavelength $\\lambda_{\\text{f}}$.",
            marks: 1,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "scatteredWavelengthPm",
            expectedAnswer: lamF,
            workingSteps: [`Add $\\lambda_{\\text{f}} = 50.0\\text{ pm} + ${dLam} = ${lamF}$.`],
          },
          {
            partId: "d",
            prompt: "Explain why classical electromagnetic wave theory cannot account for this shift in wavelength.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "comptonWavelengthShiftRule",
            expectedAnswer: `Classical wave theory predicts electrons oscillate at the exact incident wave frequency and re-radiate unchanged wavelength, whereas in the photon collision the ${rule}.`,
            workingSteps: [
              "State classical prediction: forced electron oscillation re-emits light at the same frequency and wavelength.",
              `State quantum explanation: ${rule}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $p = h / \\lambda_{\\text{i}}$ with $50.0 \\times 10^{-12}\\text{ m}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct photon momentum ${pInc}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $\\Delta\\lambda = (h / m_{\\text{e}} c)(1 - \\cos 60.0^{\\circ})$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct Compton shift ${dLam}.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct scattered wavelength ${lamF}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "States classical wave theory predicts scattered radiation at the same wavelength.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${rule}.`, marks: 1 },
        ],
        workedSolution: `(a) $p = \\frac{6.63 \\times 10^{-34}}{50.0 \\times 10^{-12}} = ${pInc}$. (b) $\\Delta\\lambda = \\frac{6.63 \\times 10^{-34}}{(9.11 \\times 10^{-31})(3.00 \\times 10^8)}(1 - \\cos 60.0^{\\circ}) = ${dLam}$. (c) $\\lambda_{\\text{f}} = 50.0 + 1.21 = ${lamF}$. (d) Classical wave theory predicts no wavelength change, whereas the ${rule}.`,
      };
    },
  });

  // 10 (HL Structured, 7 marks): 180 deg backscattering recoil KE + visible light negligible + vs photoelectric
  pushStructured(ctx, {
    slug: "e2-str-10",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "compton-collision",
      incidentWavelengthPm: 20.0,
      scatterAngleDeg: 180,
    },
    hiddenQuantities: [
      "deltaLambdaPm",
      "recoilElectronKeKev",
      "comptonVsPhotoelectricEvidence",
    ],
    requiredGivens: [
      { name: "incidentWavelengthPm", value: 20.0, unit: "pm", source: "either" },
      { name: "scatterAngleDeg", value: 180, unit: "°", source: "either" },
    ],
    stem: "High-energy X-ray photons of wavelength $20.0\\text{ pm}$ backscatter through $180^{\\circ}$ from stationary free electrons in a detector.",
    planSummary: "Compute maximum Compton shift and recoil kinetic energy and evaluate photon momentum evidence",
    subpartPlan: [
      "calculate maximum Compton shift at backscattering",
      "calculate recoil kinetic energy transferred to electron",
      "explain visibility in X-rays vs visible light and comparison with photoelectric effect",
    ],
    build: (q) => {
      const dLam = fmt3(numQ(q, "deltaLambdaPm"), "pm");
      const keKev = fmt3(numQ(q, "recoilElectronKeKev"), "keV");
      const ev = strQ(q, "comptonVsPhotoelectricEvidence");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the wavelength shift $\\Delta\\lambda$ of the backscattered photon.",
            marks: 2,
            targetQuantityKey: "deltaLambdaPm",
            expectedAnswer: dLam,
            workingSteps: [
              "Apply $\\Delta\\lambda = \\frac{h}{m_{\\text{e}} c}(1 - \\cos 180^{\\circ}) = \\frac{2h}{m_{\\text{e}} c}$.",
              `Compute $\\Delta\\lambda = ${dLam}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the kinetic energy gained by the recoil electron in $\\text{keV}$.",
            marks: 3,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "recoilElectronKeKev",
            expectedAnswer: keKev,
            workingSteps: [
              `Find scattered wavelength $\\lambda_{\\text{f}} = 20.0\\text{ pm} + ${dLam} = ${fmt3(numQ(q, "scatteredWavelengthPm"), "pm")}$.`,
              "Apply $E_{\\text{k}} = hc\\left(\\frac{1}{\\lambda_{\\text{i}}} - \\frac{1}{\\lambda_{\\text{f}}}\\right)$ in joules.",
              `Divide by $1.60 \\times 10^{-16}\\text{ J keV}^{-1}$ to obtain ${keKev}.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "Explain why the fractional Compton shift is negligible for visible light, and outline why Compton scattering gives stronger evidence for the photon model than the photoelectric effect.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "comptonVsPhotoelectricEvidence",
            expectedAnswer: `For visible light ($\\lambda \\approx 500\\text{ nm}$), $\\Delta\\lambda / \\lambda \\approx 10^{-5}$ is unobservably tiny compared with X-rays. Furthermore, ${ev}.`,
            workingSteps: [
              "Compare fixed $\\Delta\\lambda \\sim 2.4\\text{ pm}$ with visible wavelength $\\sim 5 \\times 10^5\\text{ pm}$.",
              `Explain that ${ev}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $(1 - \\cos 180^{\\circ}) = 2$ with $h/(m_{\\text{e}}c)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct wavelength shift ${dLam}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Calculates $\\lambda_{\\text{f}} = \\lambda_{\\text{i}} + \\Delta\\lambda$.", marks: 1 },
          { partId: "b", code: "M1", criterion: "Computes $E_{\\text{k}} = hc(1/\\lambda_{\\text{i}} - 1/\\lambda_{\\text{f}})$ and converts to keV.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct recoil kinetic energy ${keKev}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes $\\Delta\\lambda / \\lambda$ is tiny for visible light because $\\lambda_{\\text{visible}} \\gg 2.4\\text{ pm}$.", marks: 1 },
          { partId: "c", code: "B1", criterion: `States ${ev}.`, marks: 1 },
        ],
        workedSolution: `(a) $\\Delta\\lambda = \\frac{2h}{m_{\\text{e}} c} = ${dLam}$. (b) $\\lambda_{\\text{f}} = ${fmt3(numQ(q, "scatteredWavelengthPm"), "pm")}$, giving $E_{\\text{k}} = hc\\left(\\frac{1}{\\lambda_{\\text{i}}} - \\frac{1}{\\lambda_{\\text{f}}}\\right) = ${keKev}$. (c) Visible wavelengths are roughly $10^5$ times larger than $2.4\\text{ pm}$ so $\\Delta\\lambda/\\lambda$ is negligible; additionally, ${ev}.`,
      };
    },
  });

  // 11 (HL Structured, 7 marks): Electron diffraction minimum angle location from de Broglie wavelength
  pushStructured(ctx, {
    slug: "e2-str-11",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "de-broglie-diffraction",
      acceleratingVoltageV: 1600,
      apertureOrSpacingNm: 0.2,
      screenDistanceM: 0.25,
    },
    hiddenQuantities: [
      "deBroglieWavelengthPm",
      "firstMinAngleDeg",
      "deBroglieMinimumShift",
    ],
    requiredGivens: [
      { name: "acceleratingVoltageV", value: 1600, unit: "V", source: "either" },
      { name: "apertureOrSpacingNm", value: 0.2, unit: "nm", source: "either" },
    ],
    stem: "In a matter-wave scattering experiment, electrons accelerated from rest through $1600\\text{ V}$ pass through a thin aperture structure of effective width $b = 0.20\\text{ nm}$ to form a diffraction pattern on a screen.",
    planSummary: "Calculate electron de Broglie wavelength, locate first diffraction minimum, and predict voltage scaling",
    subpartPlan: [
      "calculate de Broglie wavelength of electrons",
      "determine angular position of first diffraction minimum",
      "predict effect of doubling accelerating potential on minimum angle",
    ],
    build: (q) => {
      const lamPm = fmt3(numQ(q, "deBroglieWavelengthPm"), "pm");
      const angDeg = fmt3(numQ(q, "firstMinAngleDeg"), "°");
      const shift = strQ(q, "deBroglieMinimumShift");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the de Broglie wavelength of the accelerated electrons in picometres.",
            marks: 3,
            targetQuantityKey: "deBroglieWavelengthPm",
            expectedAnswer: lamPm,
            workingSteps: [
              "Set $\\frac{p^2}{2m_{\\text{e}}} = eV$ to get $p = \\sqrt{2 m_{\\text{e}} e V}$.",
              `Evaluate $p = ${fmt3(numQ(q, "electronMomentumNs"), "kg m s⁻¹")}$.`,
              `Compute $\\lambda = h / p = ${lamPm}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Determine the angular location $\\theta_1$ (in degrees) of the first minimum of diffracted intensity using $\\theta_1 \\approx \\frac{\\lambda}{b}$ (in radians).",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "firstMinAngleDeg",
            expectedAnswer: angDeg,
            workingSteps: [
              `Compute $\\theta_1 = \\frac{${lamPm}}{0.20\\text{ nm}} = ${fmt3(numQ(q, "firstMinAngleRad"), "rad")}$.`,
              `Convert radians to degrees: $\\theta_1 = ${angDeg}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Predict and explain how the position of the first intensity minimum changes if the accelerating potential difference is doubled.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "deBroglieMinimumShift",
            expectedAnswer: `Because $\\lambda \\propto V^{-1/2}$, ${shift} by a factor of $1/\\sqrt{2}$.`,
            workingSteps: [
              "State $\\lambda = h / \\sqrt{2m_{\\text{e}} e V}$ decreases by $\\sqrt{2}$ when $V$ doubles.",
              `Conclude ${shift}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Uses $p = \\sqrt{2 m_{\\text{e}} e V}$ with $V = 1600\\text{ V}$.", marks: 1 },
          { partId: "a", code: "M1", criterion: "Substitutes into $\\lambda = h / p$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct de Broglie wavelength ${lamPm}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $\\theta_1 = \\lambda / b$ in radians and converts to degrees.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct minimum angle ${angDeg}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${shift}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes $\\theta_1$ decreases by a factor of $\\sqrt{2}$.", marks: 1 },
        ],
        workedSolution: `(a) $p = \\sqrt{2(9.11 \\times 10^{-31})(1.60 \\times 10^{-19})(1600)} = ${fmt3(numQ(q, "electronMomentumNs"), "kg m s⁻¹")}$, giving $\\lambda = h/p = ${lamPm}$. (b) $\\theta_1 = \\lambda / b = ${fmt3(numQ(q, "firstMinAngleRad"), "rad")} = ${angDeg}$. (c) Since $\\lambda \\propto V^{-1/2}$, ${shift}.`,
      };
    },
  });

  // 12 (HL Extended Paper 2 Structured, 9 marks): Wave-particle duality synthesis
  pushStructured(ctx, {
    slug: "e2-str-12",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "de-broglie-diffraction",
      acceleratingVoltageV: 3600,
      apertureOrSpacingNm: 0.25,
      screenDistanceM: 0.2,
    },
    hiddenQuantities: [
      "electronMomentumNs",
      "deBroglieWavelengthPm",
      "firstMinRadiusMm",
      "particleDiffractionEvidence",
    ],
    requiredGivens: [
      { name: "acceleratingVoltageV", value: 3600, unit: "V", source: "either" },
      { name: "apertureOrSpacingNm", value: 0.25, unit: "nm", source: "either" },
      { name: "screenDistanceM", value: 0.2, unit: "m", source: "either" },
    ],
    stem: "Electrons in a vacuum tube are accelerated from rest through $3600\\text{ V}$ and pass through an effective diffracting width $b = 0.25\\text{ nm}$ located $0.20\\text{ m}$ from a fluorescent detector screen.",
    planSummary: "Synthesize electron momentum, de Broglie diffraction minimum radius, and wave-particle duality evidence",
    subpartPlan: [
      "calculate electron momentum",
      "calculate de Broglie wavelength",
      "determine radius of first intensity minimum on screen",
      "evaluate combined evidence of particle diffraction and Compton scattering for wave-particle duality",
    ],
    build: (q) => {
      const pEl = fmt3(numQ(q, "electronMomentumNs"), "kg m s⁻¹");
      const lamPm = fmt3(numQ(q, "deBroglieWavelengthPm"), "pm");
      const rMm = fmt3(numQ(q, "firstMinRadiusMm"), "mm");
      const evid = strQ(q, "particleDiffractionEvidence");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the linear momentum of each electron reaching the target.",
            marks: 2,
            targetQuantityKey: "electronMomentumNs",
            expectedAnswer: pEl,
            workingSteps: [
              "Apply $p = \\sqrt{2 m_{\\text{e}} e V}$.",
              `Compute $p = \\sqrt{2(9.11 \\times 10^{-31})(1.60 \\times 10^{-19})(3600)} = ${pEl}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the de Broglie wavelength of these electrons in picometres.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "deBroglieWavelengthPm",
            expectedAnswer: lamPm,
            workingSteps: [`Divide $\\lambda = \\frac{6.63 \\times 10^{-34}}{${pEl}} = ${lamPm}$.`],
          },
          {
            partId: "c",
            prompt: "Determine the radial distance $r$ from the central bright spot to the first diffraction minimum on the screen.",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "firstMinRadiusMm",
            expectedAnswer: rMm,
            workingSteps: [
              `Find $\\theta_1 = \\lambda / b = ${fmt3(numQ(q, "firstMinAngleRad"), "rad")}$.`,
              `Compute $r = L\\tan\\theta_1 = 0.20\\text{ m} \\times \\tan(${fmt3(numQ(q, "firstMinAngleRad"))}) = ${rMm}$.`,
            ],
          },
          {
            partId: "d",
            prompt:
              "Explain how this electron scattering pattern and Compton scattering of X-rays together establish wave–particle duality across both matter and radiation.",
            marks: 4,
            targetMode: "qualitative",
            targetQuantityKey: "particleDiffractionEvidence",
            expectedAnswer: `In electron scattering, ${evid} because electrons undergo constructive and destructive interference governed by $\\lambda = h/p$. Conversely, Compton scattering shows electromagnetic waves exchange discrete energy and momentum $p = h/\\lambda$ in one-to-one collisions with electrons, demonstrating particle behaviour of light.`,
            workingSteps: [
              `Link observed electron interference minima to ${evid}.`,
              "Note that diffraction occurs noticeably when $\\lambda$ is comparable to atomic spacing $b$.",
              "Contrast with Compton scattering demonstrating quantized photon energy and momentum transfer to recoil electrons.",
              "Conclude that both radiation and matter exhibit complementary wave and particle properties depending on the interaction probed.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $p = \\sqrt{2 m_{\\text{e}} e V}$ with $V = 3600\\text{ V}$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct momentum ${pEl}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct de Broglie wavelength ${lamPm}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Computes $\\theta_1 = \\lambda / b$ and $r = L\\tan\\theta_1$ (or $L\\lambda/b$).", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct minimum radius ${rMm}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${evid}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Notes noticeable diffraction requires $\\lambda$ comparable to $b$.", marks: 1 },
          { partId: "d", code: "B1", criterion: "Explains Compton scattering proves light carries quantized energy and momentum in collisions.", marks: 1 },
          { partId: "d", code: "B1", criterion: "Synthesizes wave–particle duality across both matter and electromagnetic radiation.", marks: 1 },
        ],
        workedSolution: `(a) $p = \\sqrt{2 m_{\\text{e}} e V} = ${pEl}$. (b) $\\lambda = h/p = ${lamPm}$. (c) $\\theta_1 = \\lambda / b = ${fmt3(numQ(q, "firstMinAngleRad"), "rad")}$, giving $r = L\\tan\\theta_1 = ${rMm}$. (d) In electron diffraction, ${evid}; paired with Compton scattering confirming quantized photon momentum and energy, both matter and radiation exhibit wave–particle duality.`,
      };
    },
  });
}

/* ========================================================================== */
/*  5. ib-e5-hr-instability-stellar-evolution (12 items: ALL SL — E.5)        */
/* ========================================================================== */

function addE5StarsItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-e5-hr-instability-stellar-evolution";
  const domain: PhysicsDomainId = "grav-astro";
  const topicId: IbCdeTopicId = "ib-theme-e";
  const subtopicId: IbCdeSubtopicId = "ib-e5-fusion-stars";
  const conceptId = "ib-hr-diagram-instability-stellar-evolution";

  const baseSpec = {
    kind,
    mode: "hr-diagram-full" as const,
    starTempK: 3600,
    starLumSolar: 400,
    parallaxArcsec: 0.25,
    distanceLyInput: 16.3,
    starClass: "red-giant" as const,
    stellarMassClass: "low-mass" as const,
  };

  // 1 (SL Calc MCQ): Stellar radius R / R_sun from HR diagram L and T
  pushCalcMcq(ctx, {
    slug: "e5-mcq-01",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "hr-diagram-full",
      starTempK: 2900,
      starLumSolar: 100,
      starClass: "red-giant",
    },
    hiddenQuantities: ["starRadiusSolar", "starRadiusM"],
    requiredGivens: [
      { name: "starLumSolar", value: 100, source: "stem" },
      { name: "starTempK", value: 2900, unit: "K", source: "stem" },
    ],
    targetQuantityKey: "starRadiusSolar",
    unit: "R⊙",
    stem: "Star X plotted in the red giant region of the Hertzsprung–Russell diagram has luminosity $L = 100\\,L_{\\odot}$ ($3.83 \\times 10^{28}\\text{ W}$) and surface temperature $T = 2900\\text{ K}$. Given the Sun has radius $R_{\\odot} = 6.96 \\times 10^8\\text{ m}$, what is the radius of Star X expressed in solar radii?",
    distractors: (q) => [
      {
        value: numQ(q, "starRadiusSolar") * 0.5,
        rationale: "Uses $T^2$ instead of $T^4$ in Stefan–Boltzmann's law, underestimating the radius.",
      },
      {
        value: numQ(q, "starRadiusSolar") * 4,
        rationale: "Forgets to take the square root of luminosity when solving for $R$.",
      },
      {
        value: Math.sqrt(100),
        rationale: "Ignores the surface temperature ratio and evaluates $\\sqrt{L/L_{\\odot}}$ alone.",
      },
    ],
    workedSolution: (q, ans) =>
      `From $L = 4\\pi R^2 \\sigma T^4$, $R = \\sqrt{\\frac{3.83 \\times 10^{28}}{4\\pi (5.67 \\times 10^{-8})(2900)^4}} = ${fmt3(numQ(q, "starRadiusM"), "m")}$. Dividing by $R_{\\odot} = 6.96 \\times 10^8\\text{ m}$ gives ${ans}.`,
    planSummary: "Determine red giant stellar radius in solar radii from luminosity and temperature",
  });

  // 2 (SL Calc MCQ): Parallax angle to distance in light-years
  pushCalcMcq(ctx, {
    slug: "e5-mcq-02",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hydrostatic-parallax",
      parallaxArcsec: 0.25,
    },
    hiddenQuantities: ["parallaxDistLy", "parallaxDistPc"],
    requiredGivens: [
      { name: "parallaxArcsec", value: 0.25, unit: "arc-second", source: "either" },
    ],
    targetQuantityKey: "parallaxDistLy",
    unit: "ly",
    stem: "A nearby main-sequence star exhibits an annual stellar parallax angle of $p = 0.250\\text{ arc-second}$. Using $d\\,(\\text{pc}) = \\frac{1}{p\\,(\\text{arc-second})}$ and $1\\text{ pc} = 3.26\\text{ ly}$, what is the distance to the star in light-years?",
    distractors: (q) => [
      {
        value: numQ(q, "parallaxDistPc"),
        rationale: "Leaves the distance in parsecs instead of converting to light-years.",
      },
      {
        value: numQ(q, "parallaxDistPc") / IB_CDE_LY_PER_PC,
        rationale: "Divides by $3.26$ instead of multiplying by $3.26\\text{ ly pc}^{-1}$.",
      },
      {
        value: 0.25 * IB_CDE_LY_PER_PC,
        rationale: "Multiplies parallax angle directly by $3.26$ instead of taking its reciprocal first.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Distance in parsecs is $d = \\frac{1}{0.250} = 4.00\\text{ pc}$. Converting to light-years: $d = 4.00 \\times 3.26 = ${ans}$.`,
    planSummary: "Calculate stellar distance in light-years from annual parallax angle",
  });

  // 3 (SL Calc MCQ): Distance conversion ly -> pc
  pushCalcMcq(ctx, {
    slug: "e5-mcq-03",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hydrostatic-parallax",
      parallaxArcsec: 0.2,
      distanceLyInput: 16.3,
    },
    hiddenQuantities: ["inputDistPc", "inputDistAu"],
    requiredGivens: [
      { name: "distanceLyInput", value: 16.3, unit: "ly", source: "stem" },
    ],
    targetQuantityKey: "inputDistPc",
    unit: "pc",
    stem: "A solar-neighbourhood star lies at a distance of $16.3\\text{ ly}$ from Earth. Given $1\\text{ pc} = 3.26\\text{ ly}$, express this distance in parsecs.",
    distractors: () => [
      {
        value: 16.3 * IB_CDE_LY_PER_PC,
        rationale: "Multiplies by $3.26$ instead of dividing by $3.26\\text{ ly pc}^{-1}$.",
      },
      {
        value: 1 / 16.3,
        rationale: "Takes the reciprocal of distance in light-years as though it were a parallax angle.",
      },
      {
        value: (16.3 / IB_CDE_LY_PER_PC) * 2,
        rationale: "Doubles the parsec value through a full-baseline vs semi-baseline confusion.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Divide by $3.26\\text{ ly pc}^{-1}$: $d = \\frac{16.3}{3.26} = ${ans}$.`,
    planSummary: "Convert astronomical distance from light-years to parsecs",
  });

  // 4 (SL Calc MCQ): Wien peak wavelength of a hot white dwarf
  pushCalcMcq(ctx, {
    slug: "e5-mcq-04",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hr-diagram-full",
      starTempK: 14500,
      starLumSolar: 0.01,
      starClass: "white-dwarf",
    },
    hiddenQuantities: ["wienPeakNm"],
    requiredGivens: [
      { name: "starTempK", value: 14500, unit: "K", source: "stem" },
    ],
    targetQuantityKey: "wienPeakNm",
    unit: "nm",
    stem: "A white dwarf plotted on the bottom-left of the HR diagram has a surface temperature of $1.45 \\times 10^4\\text{ K}$. Using Wien's displacement law $\\lambda_{\\max} T = 2.90 \\times 10^{-3}\\text{ m K}$, what is the peak wavelength emitted by this star?",
    distractors: (q) => [
      {
        value: numQ(q, "wienPeakNm") * 10,
        rationale: "Misplaces a power of ten when converting metres to nanometres.",
      },
      {
        value: numQ(q, "wienPeakNm") * 2,
        rationale: "Uses an approximate solar temperature ratio instead of Wien's law.",
      },
      {
        value: 14500 / 2.9e-3 / 1e5,
        rationale: "Inverts Wien's constant and temperature.",
      },
    ],
    workedSolution: (_q, ans) =>
      `$\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}}{1.45 \\times 10^4} = 2.00 \\times 10^{-7}\\text{ m} = ${ans}$.`,
    planSummary: "Compute peak black-body emission wavelength for a hot white dwarf",
  });

  // 5 (SL Qual MCQ): Hydrostatic equilibrium in a stable star
  pushQualMcq(ctx, {
    slug: "e5-qual-05",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hydrostatic-parallax",
    },
    targetQuantityKey: "hydrostaticEquilibriumRule",
    stem: "What physical balance maintains the stable radius of a main-sequence star over billions of years?",
    correctOption: (a) =>
      `Hydrostatic equilibrium, in which ${a}.`,
    distractors: [
      {
        text: "Outward gravitational repulsion balances inward radiation pressure from the star's corona.",
        rationale: "Gravity always acts inward toward the centre of mass, while radiation pressure acts outward.",
      },
      {
        text: "Electrostatic repulsion between protons in the photosphere balances the strong nuclear force across the star.",
        rationale: "The strong nuclear force is strictly short-range inside nuclei and cannot act across stellar scales.",
      },
      {
        text: "Magnetic field lines generated by sunspots hold up the entire stellar mass against nuclear fission.",
        rationale: "Main-sequence stars are powered by nuclear fusion and supported by outward thermal/radiation pressure against gravity.",
      },
    ],
    workedSolution: (a) =>
      `A main-sequence star neither collapses nor expands rapidly because ${a}.`,
    planSummary: "Identify the force balance maintaining stellar hydrostatic equilibrium",
  });

  // 6 (SL Qual MCQ): Density and temperature conditions for stellar core fusion
  pushQualMcq(ctx, {
    slug: "e5-qual-06",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hydrostatic-parallax",
    },
    targetQuantityKey: "fusionConditionsRule",
    stem: "Why does sustained hydrogen nuclear fusion occur only in the core of a main-sequence star and not in its cooler outer layers?",
    correctOption: (a) =>
      `Fusion requires ${a} so nuclei approach close enough for the strong nuclear force to bind them.`,
    distractors: [
      {
        text: "Fusion requires low core temperature and very low density so protons avoid colliding with electrons.",
        rationale: "Low temperature and low density prevent nuclei from overcoming Coulomb repulsion or colliding frequently.",
      },
      {
        text: "Fusion requires extreme temperature solely to break gravitational bonds while density has no effect on reaction rate.",
        rationale: "Both high temperature (to overcome electrostatic repulsion) and high density (for frequent collisions) are essential.",
      },
      {
        text: "Fusion occurs only where neutral hydrogen atoms remain un-ionized at low kinetic energy.",
        rationale: "Stellar cores are completely ionized hot plasma where bare nuclei collide at high kinetic energy.",
      },
    ],
    workedSolution: (a) =>
      `Positively charged nuclei repel electrostatically; sustained stellar fusion therefore demands ${a}.`,
    planSummary: "Explain core temperature and density requirements for stellar nuclear fusion",
  });

  // 7 (SL Qual MCQ): Interpreting white dwarf region & lines of constant radius on IB HR diagram
  pushQualMcq(ctx, {
    slug: "e5-qual-07",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hr-diagram-full",
      starTempK: 15000,
      starLumSolar: 0.005,
      starClass: "white-dwarf",
    },
    targetQuantityKey: "hrRegionSummary",
    stem: "Star X lies in the bottom-left region of the IB Hertzsprung–Russell diagram (near the $0.01\\,R_{\\odot}$ constant-radius line). Which set of physical properties characterizes Star X?",
    correctOption: (a) =>
      `It is a white dwarf with ${a}.`,
    distractors: [
      {
        text: "It is a cool red giant with low surface temperature, very high luminosity, and enormous radius.",
        rationale: "Red giants occupy the upper-right region (cool, luminous, large radius), opposite to white dwarfs.",
      },
      {
        text: "It is a main-sequence blue supergiant with high luminosity and a radius exceeding one hundred solar radii.",
        rationale: "High-luminosity stars sit near the top of the HR diagram, far above $0.01\\,R_{\\odot}$.",
      },
      {
        text: "It is a cool red dwarf with very low surface temperature and low luminosity on the lower-right main sequence.",
        rationale: "Since temperature decreases from left to right on an HR diagram, the bottom-left region is hot, not cool.",
      },
    ],
    workedSolution: (a) =>
      `Because $L = 4\\pi R^2 \\sigma T^4$ and temperature decreases to the right, a star in the bottom-left has ${a}.`,
    planSummary: "Classify a star in the white dwarf region of an IB HR diagram",
  });

  // 8 (SL Qual MCQ): Surface temperature & composition from stellar spectrum
  pushQualMcq(ctx, {
    slug: "e5-qual-08",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "hr-diagram-full",
      starTempK: 6500,
      starLumSolar: 400,
      starClass: "instability-strip",
    },
    targetQuantityKey: "stellarSpectrumInfo",
    stem: "How do astronomers use the light spectrum emitted by a star to determine both its surface temperature and the elements present in its outer atmosphere?",
    correctOption: (a) =>
      `The continuous black-body ${a} via characteristic wavelengths matching laboratory reference lines.`,
    distractors: [
      {
        text: "Dark absorption lines measure the star's distance in parsecs while the overall brightness alone gives its exact chemical composition.",
        rationale: "Distance is found via parallax (for nearby stars), and overall brightness does not identify elements.",
      },
      {
        text: "Surface temperature is determined purely from the number of dark absorption lines while peak wavelength identifies individual elements.",
        rationale: "Peak wavelength gives surface temperature through Wien's law, whereas specific absorption wavelengths identify elements.",
      },
      {
        text: "Stellar spectra show only bright emission lines from the fusion core without any continuous radiation.",
        rationale: "Stars produce a continuous photospheric spectrum crossed by dark absorption lines from the cooler outer atmosphere.",
      },
    ],
    workedSolution: (a) =>
      `In stellar spectroscopy, the ${a}.`,
    planSummary: "Explain how stellar spectra reveal both surface temperature and chemical composition",
  });

  // 9 (SL Structured, 7 marks): Red giant L, R, R/R_sun, constant-radius line slope on IB HR diagram
  pushStructured(ctx, {
    slug: "e5-str-09",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "hr-diagram-full",
      starTempK: 3600,
      starLumSolar: 400,
      starClass: "red-giant",
    },
    hiddenQuantities: [
      "starLuminosityW",
      "starRadiusM",
      "starRadiusSolar",
      "hrRegionSummary",
    ],
    requiredGivens: [
      { name: "starLumSolar", value: 400, source: "stem" },
      { name: "starTempK", value: 3600, unit: "K", source: "stem" },
    ],
    stem: "Star X on the Hertzsprung–Russell diagram has luminosity $L = 400\\,L_{\\odot}$ and surface temperature $T = 3600\\text{ K}$. Take $L_{\\odot} = 3.83 \\times 10^{26}\\text{ W}$ and $R_{\\odot} = 6.96 \\times 10^8\\text{ m}$.",
    planSummary: "Calculate red giant luminosity and radius and interpret lines of constant radius on the HR diagram",
    subpartPlan: [
      "calculate stellar luminosity in watts",
      "calculate stellar radius in metres",
      "express radius in solar radii",
      "explain red giant region and slope of lines of constant radius",
    ],
    build: (q) => {
      const lumW = fmt3(numQ(q, "starLuminosityW"), "W");
      const radM = fmt3(numQ(q, "starRadiusM"), "m");
      const radSol = fmt3(numQ(q, "starRadiusSolar"), "R⊙");
      const reg = strQ(q, "hrRegionSummary");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the luminosity of Star X in watts.",
            marks: 1,
            targetQuantityKey: "starLuminosityW",
            expectedAnswer: lumW,
            workingSteps: [`$L = 400 \\times 3.83 \\times 10^{26}\\text{ W} = ${lumW}$.`],
          },
          {
            partId: "b",
            prompt: "Calculate the radius of Star X in metres using $L = 4\\pi R^2 \\sigma T^4$.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "starRadiusM",
            expectedAnswer: radM,
            workingSteps: [
              "Rearrange to $R = \\sqrt{\\frac{L}{4\\pi\\sigma T^4}}$.",
              `Substitute $L = ${lumW}$, $\\sigma = 5.67 \\times 10^{-8}\\text{ W m}^{-2}\\text{ K}^{-4}$, $T = 3600\\text{ K}$ to obtain ${radM}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Express the radius of Star X as a multiple of the solar radius $R_{\\odot}$.",
            marks: 2,
            dependsOnPartIds: ["b"],
            targetQuantityKey: "starRadiusSolar",
            expectedAnswer: radSol,
            workingSteps: [`Divide $R / R_{\\odot} = ${radM} / (6.96 \\times 10^8\\text{ m}) = ${radSol}$.`],
          },
          {
            partId: "d",
            prompt:
              "Identify the HR diagram region occupied by Star X and explain why lines of constant radius slope downward from top-left to bottom-right.",
            marks: 2,
            dependsOnPartIds: ["c"],
            targetMode: "qualitative",
            targetQuantityKey: "hrRegionSummary",
            expectedAnswer: `Star X is a red giant characterized by ${reg}. Along constant $R$, $L \\propto T^4$; because temperature decreases from left to right, luminosity falls sharply moving rightward.`,
            workingSteps: [
              `Identify Star X as a red giant: ${reg}.`,
              "Use $L = 4\\pi R^2 \\sigma T^4$ with decreasing horizontal $T$ axis to explain downward rightward slope.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct luminosity ${lumW}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Rearranges $L = 4\\pi R^2 \\sigma T^4$ for $R$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct radius ${radM}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Divides $R$ by $R_{\\odot} = 6.96 \\times 10^8\\text{ m}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct ratio ${radSol}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: `Identifies red giant region with ${reg}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Explains constant $R$ gives $L \\propto T^4$, so luminosity drops as $T$ decreases to the right.", marks: 1 },
        ],
        workedSolution: `(a) $L = 400 \\times 3.83 \\times 10^{26} = ${lumW}$. (b) $R = \\sqrt{\\frac{${lumW}}{4\\pi(5.67 \\times 10^{-8})(3600)^4}} = ${radM}$. (c) $R / R_{\\odot} = ${radSol}$. (d) Star X lies in the red giant region (${reg}); since $L \\propto T^4$ for fixed $R$ and $T$ decreases rightward, constant-radius lines slope down toward the bottom-right.`,
      };
    },
  });

  // 10 (SL Structured, 6 marks): Parallax -> pc, ly, AU conversions + parallax limit & spectra
  pushStructured(ctx, {
    slug: "e5-str-10",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "hydrostatic-parallax",
      parallaxArcsec: 0.08,
    },
    hiddenQuantities: [
      "parallaxDistPc",
      "parallaxDistLy",
      "parallaxDistAu",
      "stellarSpectrumInfo",
    ],
    requiredGivens: [
      { name: "parallaxArcsec", value: 0.08, unit: "arc-second", source: "either" },
    ],
    stem: "Astronomers measure an annual stellar parallax angle of $p = 0.080\\text{ arc-second}$ for a nearby star. Use $1\\text{ pc} = 3.26\\text{ ly} = 3.09 \\times 10^{16}\\text{ m}$ and $1\\text{ AU} = 1.50 \\times 10^{11}\\text{ m}$.",
    planSummary: "Convert stellar parallax into parsecs, light-years, and astronomical units and explain spectral data",
    subpartPlan: [
      "calculate distance in parsecs",
      "convert distance to light-years",
      "convert distance to astronomical units",
      "state parallax limitation and spectral diagnostics",
    ],
    build: (q) => {
      const dPc = fmt3(numQ(q, "parallaxDistPc"), "pc");
      const dLy = fmt3(numQ(q, "parallaxDistLy"), "ly");
      const dAu = fmt3(numQ(q, "parallaxDistAu"), "AU");
      const specInfo = strQ(q, "stellarSpectrumInfo");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the distance to the star in parsecs.",
            marks: 1,
            targetQuantityKey: "parallaxDistPc",
            expectedAnswer: dPc,
            workingSteps: [`$d = \\frac{1}{0.080} = ${dPc}$.`],
          },
          {
            partId: "b",
            prompt: "Convert this distance into light-years.",
            marks: 1,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "parallaxDistLy",
            expectedAnswer: dLy,
            workingSteps: [`$d = 12.5 \\times 3.26 = ${dLy}$.`],
          },
          {
            partId: "c",
            prompt: "Convert this distance into astronomical units ($\\text{AU}$).",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "parallaxDistAu",
            expectedAnswer: dAu,
            workingSteps: [
              `Convert parsecs to metres: $d = 12.5 \\times 3.09 \\times 10^{16}\\text{ m} = ${fmt3(numQ(q, "parallaxDistM"), "m")}$.`,
              `Divide by $1.50 \\times 10^{11}\\text{ m AU}^{-1}$ to obtain ${dAu}.`,
            ],
          },
          {
            partId: "d",
            prompt: "State why stellar parallax cannot measure distances to very distant stars, and state what additional information the star's optical spectrum provides.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "stellarSpectrumInfo",
            expectedAnswer: `For very distant stars the parallax angle becomes too small to resolve accurately above measurement uncertainty. From the spectrum, ${specInfo}.`,
            workingSteps: [
              "Note tiny parallax angles fall below angular resolution limits at large distances.",
              `State that ${specInfo}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "A1", criterion: `Correct distance ${dPc}.`, marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct distance ${dLy}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Converts parsecs to metres and divides by $1.50 \\times 10^{11}\\text{ m}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct distance ${dAu}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "States parallax angle becomes too small to measure accurately for very distant stars.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${specInfo}.`, marks: 1 },
        ],
        workedSolution: `(a) $d = 1 / 0.080 = ${dPc}$. (b) $d = 12.5 \\times 3.26 = ${dLy}$. (c) $d = \\frac{12.5 \\times 3.09 \\times 10^{16}}{1.50 \\times 10^{11}} = ${dAu}$. (d) Parallax fails at huge distances because $p$ becomes immeasurably small; meanwhile, ${specInfo}.`,
      };
    },
  });

  // 11 (SL Structured, 7 marks): Low-mass Sun-like star evolution on HR diagram
  pushStructured(ctx, {
    slug: "e5-str-11",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "stellar-evolution-tracks",
      starTempK: 3500,
      starLumSolar: 160,
      starClass: "red-giant",
      stellarMassClass: "low-mass",
    },
    hiddenQuantities: [
      "wienPeakNm",
      "starRadiusSolar",
      "lowMassEvolutionPath",
    ],
    requiredGivens: [
      { name: "starTempK", value: 3500, unit: "K", source: "stem" },
      { name: "starLumSolar", value: 160, source: "stem" },
    ],
    stem: "When a Sun-like star ($1\\,M_{\\odot}$) evolves off the main sequence into its red giant phase, its surface temperature falls to $3500\\text{ K}$ while its luminosity rises to $160\\,L_{\\odot}$ ($6.13 \\times 10^{28}\\text{ W}$).",
    planSummary: "Calculate red giant peak wavelength and radius and trace low-mass stellar evolution",
    subpartPlan: [
      "calculate peak emission wavelength in red giant phase",
      "calculate red giant radius in solar radii",
      "trace and explain full evolutionary path of a low-mass star on the HR diagram",
    ],
    build: (q) => {
      const peakNm = fmt3(numQ(q, "wienPeakNm"), "nm");
      const rSol = fmt3(numQ(q, "starRadiusSolar"), "R⊙");
      const path = strQ(q, "lowMassEvolutionPath");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the peak black-body emission wavelength $\\lambda_{\\max}$ of the star during its red giant phase.",
            marks: 2,
            targetQuantityKey: "wienPeakNm",
            expectedAnswer: peakNm,
            workingSteps: [
              "Apply Wien's law $\\lambda_{\\max} = 2.90 \\times 10^{-3} / T$.",
              `Compute $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 3500 = ${peakNm}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the radius of the star in this red giant phase as a multiple of $R_{\\odot} = 6.96 \\times 10^8\\text{ m}$.",
            marks: 2,
            targetQuantityKey: "starRadiusSolar",
            expectedAnswer: rSol,
            workingSteps: [
              `Compute $R = \\sqrt{\\frac{6.13 \\times 10^{28}}{4\\pi(5.67 \\times 10^{-8})(3500)^4}} = ${fmt3(numQ(q, "starRadiusM"), "m")}$.`,
              `Divide by $6.96 \\times 10^8\\text{ m}$ to obtain ${rSol}.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "Describe the complete post-main-sequence evolutionary path of this low-mass star on the HR diagram, including its final remnant.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "lowMassEvolutionPath",
            expectedAnswer: `The star evolves from the ${path}. As core hydrogen is exhausted, the core contracts while outer layers expand and cool (moving up and right); after helium burning ends, outer layers are ejected as a planetary nebula exposing the hot, small, dense white dwarf in the bottom-left.`,
            workingSteps: [
              `State the full sequence: ${path}.`,
              "Explain expansion and cooling into upper-right red giant region.",
              "Explain ejection of planetary nebula leaving a hot, low-luminosity white dwarf cooling slowly.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Applies $\\lambda_{\\max} = 2.90 \\times 10^{-3} / 3500$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct peak wavelength ${peakNm}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Computes $R$ from $L = 4\\pi R^2 \\sigma T^4$ and divides by $R_{\\odot}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct radius ratio ${rSol}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Describes sequence: ${path}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links core contraction and envelope expansion to movement up-right on HR diagram.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Identifies exposed hot dense white dwarf in the bottom-left region.", marks: 1 },
        ],
        workedSolution: `(a) $\\lambda_{\\max} = \\frac{2.90 \\times 10^{-3}}{3500} = ${peakNm}$. (b) $R / R_{\\odot} = ${rSol}$. (c) A Sun-like star evolves from the ${path}, moving up-right as its outer envelope expands and cools before shedding a planetary nebula to leave a hot, tiny white dwarf.`,
      };
    },
  });

  // 12 (SL Extended Paper 2 Structured, 9 marks): High-mass supergiant evolution + instability strip + fusion conditions
  pushStructured(ctx, {
    slug: "e5-str-12",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "stellar-evolution-tracks",
      starTempK: 20000,
      starLumSolar: 25000,
      parallaxArcsec: 0.0125,
      starClass: "supergiant",
      stellarMassClass: "high-mass",
    },
    hiddenQuantities: [
      "parallaxDistPc",
      "parallaxDistLy",
      "starRadiusSolar",
      "fusionConditionsRule",
      "highMassEvolutionPath",
    ],
    requiredGivens: [
      { name: "parallaxArcsec", value: 0.0125, unit: "arc-second", source: "stem" },
      { name: "starTempK", value: 20000, unit: "K", source: "stem" },
      { name: "starLumSolar", value: 25000, source: "stem" },
    ],
    stem: "A massive hot star ($M > 10\\,M_{\\odot}$) has surface temperature $2.00 \\times 10^4\\text{ K}$, luminosity $2.50 \\times 10^{4}\\,L_{\\odot}$ ($9.58 \\times 10^{30}\\text{ W}$), and annual parallax $p = 0.0125\\text{ arc-second}$.",
    planSummary: "Synthesize parallax distance, stellar radius, core fusion conditions, instability strip, and high-mass stellar evolution",
    subpartPlan: [
      "calculate distance in parsecs and light-years",
      "calculate stellar radius in solar radii",
      "explain core fusion conditions and hydrostatic stability",
      "compare high-mass stellar evolution and instability strip transit with low-mass evolution",
    ],
    build: (q) => {
      const dPc = fmt3(numQ(q, "parallaxDistPc"), "pc");
      const dLy = fmt3(numQ(q, "parallaxDistLy"), "ly");
      const rSol = fmt3(numQ(q, "starRadiusSolar"), "R⊙");
      const fus = strQ(q, "fusionConditionsRule");
      const highPath = strQ(q, "highMassEvolutionPath");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the distance to this star in parsecs and convert it to light-years.",
            marks: 2,
            targetQuantityKey: "parallaxDistLy",
            expectedAnswer: `${dLy} (${dPc})`,
            workingSteps: [
              `Distance in parsecs: $d = 1 / 0.0125 = ${dPc}$.`,
              `Convert to light-years: $d = 80.0 \\times 3.26 = ${dLy}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the radius of this star in solar radii ($R_{\\odot} = 6.96 \\times 10^8\\text{ m}$).",
            marks: 2,
            targetQuantityKey: "starRadiusSolar",
            expectedAnswer: rSol,
            workingSteps: [
              `Apply $R = \\sqrt{\\frac{9.58 \\times 10^{30}}{4\\pi(5.67 \\times 10^{-8})(20\\,000)^4}} = ${fmt3(numQ(q, "starRadiusM"), "m")}$.`,
              `Divide by $6.96 \\times 10^8\\text{ m}$ to obtain ${rSol}.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain the core physical conditions required for nuclear fusion in this star and why it remains stable on the main sequence.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "fusionConditionsRule",
            expectedAnswer: `Core fusion requires ${fus}. On the main sequence, outward radiation pressure from fusion balances inward gravitational force.`,
            workingSteps: [
              `State core conditions: ${fus}.`,
              "Explain hydrostatic equilibrium between outward radiation pressure and inward gravity.",
            ],
          },
          {
            partId: "d",
            prompt:
              "Compare the post-main-sequence evolutionary fate of this massive star with that of the Sun, noting its passage across the instability strip on the HR diagram.",
            marks: 3,
            targetMode: "qualitative",
            targetQuantityKey: "highMassEvolutionPath",
            expectedAnswer: `Unlike a low-mass star that becomes a red giant and white dwarf, a massive star evolves rapidly from the ${highPath}, crossing the instability strip horizontally at high luminosity where pulsating variable phases occur before core collapse.`,
            workingSteps: [
              `Trace high-mass path: ${highPath}.`,
              "Contrast final remnants (neutron star / black hole after supernova vs white dwarf after planetary nebula).",
              "Note horizontal high-luminosity crossing through the instability strip on the HR diagram.",
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: `Calculates $d = 1 / 0.0125 = ${dPc}$.`, marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct distance ${dLy}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Applies $L = 4\\pi R^2 \\sigma T^4$ and divides by $R_{\\odot}$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct radius ${rSol}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${fus}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "States outward radiation pressure balances inward gravity.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Describes high-mass evolution: ${highPath}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Contrasts supernova + neutron star/black hole against Sun's red giant + white dwarf fate.", marks: 1 },
          { partId: "d", code: "B1", criterion: "Notes the massive star traverses the instability strip at high luminosity.", marks: 1 },
        ],
        workedSolution: `(a) $d = 1/0.0125 = ${dPc} = ${dLy}$. (b) $R/R_{\\odot} = ${rSol}$. (c) Fusion requires ${fus}, and outward radiation pressure balances inward gravity. (d) This massive star evolves from the ${highPath}, crossing the instability strip at high luminosity, whereas a low-mass star like the Sun ends as a white dwarf.`,
      };
    },
  });
}

/* ========================================================================== */
/*  6. ib-e1-bohr-mvr-spectra-notation (12 items: 6 SL + 6 HL — E.1)          */
/* ========================================================================== */

function addE1BohrItems(ctx: BuilderCtx): void {
  const kind: IbCoreCdeKind = "ib-e1-bohr-mvr-spectra-notation";
  const domain: PhysicsDomainId = "quantum-nuclear";
  const topicId: IbCdeTopicId = "ib-theme-e";
  const subtopicId: IbCdeSubtopicId = "ib-e1-structure-atom";
  const conceptId = "ib-bohr-quantization-nuclear-notation-spectra";

  const baseSpec = {
    kind,
    mode: "bohr-orbits-ladder" as const,
    nUpper: 4,
    nLower: 2,
    bohrOrbitN: 3,
    bohrR1Pm: 52.9,
    nucleonA: 235,
    protonZ: 92,
    elementSymbol: "U" as const,
    unknownMatchElement: "Element Q" as const,
  };

  // 1 (SL Calc MCQ): Nuclear notation ^A_Z X neutron count
  pushCalcMcq(ctx, {
    slug: "e1-mcq-01",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "nuclide-notation-card",
      nucleonA: 235,
      protonZ: 92,
      elementSymbol: "U",
    },
    hiddenQuantities: ["neutronN"],
    requiredGivens: [
      { name: "nucleonA", value: 235, source: "either" },
      { name: "protonZ", value: 92, source: "either" },
    ],
    targetQuantityKey: "neutronN",
    formatter: fmtInt,
    stem: "A nuclide of uranium is represented in standard nuclear notation as ${}^{235}_{92}\\text{U}$. How many neutrons are contained inside one nucleus of this isotope?",
    distractors: () => [
      { value: 92, rationale: "Reports the proton number $Z$ instead of subtracting $Z$ from $A$." },
      { value: 235, rationale: "Reports the total nucleon number $A$ instead of only neutrons." },
      { value: 327, rationale: "Adds $A$ and $Z$ instead of subtracting $A - Z$." },
    ],
    workedSolution: (_q, ans) =>
      `The nucleon number is $A = 235$ (protons plus neutrons) and proton number is $Z = 92$. Therefore neutron number $N = A - Z = 235 - 92 = ${ans}$.`,
    planSummary: "Determine neutron count from standard IB nuclear notation",
  });

  // 2 (SL Calc MCQ): SL photon transition wavelength from given energy difference (E = hc/lambda)
  pushCalcMcq(ctx, {
    slug: "e1-mcq-02",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 3,
      nLower: 2,
      bohrOrbitN: 2,
    },
    hiddenQuantities: ["photonWavelengthNm", "photonFreqHz"],
    requiredGivens: [
      { name: "deltaEEv", value: 1.89, unit: "eV", source: "stem" },
    ],
    targetQuantityKey: "photonWavelengthNm",
    unit: "nm",
    stem: "An atom transitions between two discrete energy levels separated by $\\Delta E = 1.89\\text{ eV}$, emitting a single visible photon. Calculate the wavelength of the emitted photon in nanometres.",
    distractors: (q) => [
      {
        value: numQ(q, "photonWavelengthNm") * 0.5,
        rationale: "Applies an erroneous factor of two to the energy difference.",
      },
      {
        value: numQ(q, "photonWavelengthNm") * 1.6,
        rationale: "Omits the $1.60 \\times 10^{-19}\\text{ J eV}^{-1}$ conversion factor correctly.",
      },
      {
        value: numQ(q, "photonWavelengthNm") * 2,
        rationale: "Halves the photon energy before dividing into $hc$.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Convert $\\Delta E = 1.89 \\times 1.60 \\times 10^{-19} = 3.02 \\times 10^{-19}\\text{ J}$. Then $\\lambda = \\frac{hc}{\\Delta E} = \\frac{(6.63 \\times 10^{-34})(3.00 \\times 10^8)}{3.02 \\times 10^{-19}} = ${ans}$.`,
    planSummary: "Calculate emitted photon wavelength from an atomic energy level transition",
  });

  // 3 (HL Calc MCQ): Bohr angular momentum quantization mvr = nh/(2pi) -> orbital speed v_3
  pushCalcMcq(ctx, {
    slug: "e1-mcq-03",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 3,
      nLower: 1,
      bohrOrbitN: 3,
      bohrR1Pm: 52.9,
    },
    hiddenQuantities: ["orbitSpeedMs", "angularMomentumJs"],
    requiredGivens: [
      { name: "bohrOrbitN", value: 3, source: "either" },
      { name: "orbitRadiusM", value: 4.76e-10, unit: "m", source: "stem" },
    ],
    targetQuantityKey: "orbitSpeedMs",
    unit: "m s⁻¹",
    stem: "In the Bohr model of the hydrogen atom, an electron occupies the $n = 3$ stationary orbit of radius $r_3 = 4.76 \\times 10^{-10}\\text{ m}$. Using $mvr = \\frac{nh}{2\\pi}$, what is the orbital speed $v_3$ of the electron?",
    distractors: (q) => [
      {
        value: numQ(q, "orbitSpeedMs") * 2 * Math.PI,
        rationale: "Omits the $2\\pi$ denominator in $nh / (2\\pi)$.",
      },
      {
        value: numQ(q, "orbitSpeedMs") / 3,
        rationale: "Uses $n = 1$ instead of $n = 3$ in the numerator of $nh / (2\\pi m_{\\text{e}} r)$.",
      },
      {
        value: numQ(q, "orbitSpeedMs") * 3,
        rationale: "Evaluates the ground-state speed $v_1$ instead of dividing by $n = 3$.",
      },
    ],
    workedSolution: (_q, ans) =>
      `Rearranging $m_{\\text{e}} v_3 r_3 = \\frac{3h}{2\\pi}$ gives $v_3 = \\frac{3 \\times 6.63 \\times 10^{-34}}{2\\pi (9.11 \\times 10^{-31})(4.76 \\times 10^{-10})} = ${ans}$.`,
    planSummary: "Calculate Bohr electron orbital speed from angular momentum quantization",
  });

  // 4 (HL Calc MCQ): Bohr hydrogen E_n = -13.6/n^2 eV transition frequency (n=4 -> 2)
  pushCalcMcq(ctx, {
    slug: "e1-mcq-04",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 4,
      nLower: 2,
      bohrOrbitN: 4,
    },
    hiddenQuantities: [
      "photonFreqHz",
      "deltaEEv",
      "eUpperEv",
      "eLowerEv",
    ],
    requiredGivens: [
      { name: "nUpper", value: 4, source: "either" },
      { name: "nLower", value: 2, source: "either" },
    ],
    targetQuantityKey: "photonFreqHz",
    unit: "Hz",
    stem: "Using the Bohr hydrogen energy level equation $E = -\\frac{13.6}{n^2}\\text{ eV}$, calculate the frequency of the photon emitted when a hydrogen electron transitions from $n = 4$ to $n = 2$.",
    distractors: (q) => [
      {
        value: numQ(q, "photonFreqHz") * (13.6 / 4 / 2.55),
        rationale: "Uses the $n = 2$ level energy directly instead of the difference $E_4 - E_2$.",
      },
      {
        value: numQ(q, "photonFreqHz") * 0.5,
        rationale: "Computes $\\frac{1}{4} - \\frac{1}{16}$ incorrectly as a factor of two smaller.",
      },
      {
        value: ((13.6 / 2 - 13.6 / 4) * IB_CDE_ELEMENTARY_CHARGE_C) / IB_CDE_PLANCK_JS,
        rationale: "Uses $1/n$ instead of $1/n^2$ in the Bohr energy formula.",
      },
    ],
    workedSolution: (_q, ans) =>
      `$E_4 = -\\frac{13.6}{16} = -0.850\\text{ eV}$ and $E_2 = -\\frac{13.6}{4} = -3.40\\text{ eV}$, so $\\Delta E = 2.55\\text{ eV} = 4.08 \\times 10^{-19}\\text{ J}$. Then $f = \\frac{\\Delta E}{h} = \\frac{4.08 \\times 10^{-19}}{6.63 \\times 10^{-34}} = ${ans}$.`,
    planSummary: "Calculate hydrogen emission photon frequency from Bohr energy levels",
  });

  // 5 (SL Qual MCQ): Visual absorption vs emission spectral barcode matching
  pushQualMcq(ctx, {
    slug: "e1-qual-05",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "spectral-barcode-match",
      unknownMatchElement: "Element Q",
    },
    targetQuantityKey: "spectralCompositionMatch",
    stem: "The figure compares the dark-line absorption spectrum of an unknown cool gas cloud with laboratory emission spectra of three reference elements P, Q, and R. Which element is confirmed to be present in the gas cloud?",
    correctOption: (a) =>
      `${a}.`,
    distractors: [
      {
        text: "Element P is present because its emission lines sit closest to the violet end of the spectrum.",
        rationale: "The dark absorption lines of the unknown gas do not match the wavelengths of Element P.",
      },
      {
        text: "Element R is present because it contains the largest total number of bright emission lines.",
        rationale: "Matching requires exact wavelength alignment for every line, not merely a higher count of lines.",
      },
      {
        text: "None of the reference elements can be identified because absorption spectra cannot be matched against emission spectra.",
        rationale: "Each element absorbs and emits the exact same characteristic wavelengths.",
      },
    ],
    workedSolution: (a) =>
      `Comparing wavelength positions vertically down the diagram shows that ${a}.`,
    planSummary: "Match dark absorption barcode against reference emission spectra to identify composition",
  });

  // 6 (SL Qual MCQ): Why absorption and emission lines share identical wavelengths
  pushQualMcq(ctx, {
    slug: "e1-qual-06",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "spectral-barcode-match",
      unknownMatchElement: "Element P",
    },
    targetQuantityKey: "absorptionVsEmissionRule",
    stem: "Why do the dark lines in the absorption spectrum of a cool monatomic gas appear at the exact same wavelengths as the bright lines in the emission spectrum of the same heated gas?",
    correctOption: (a) =>
      `Because ${a}.`,
    distractors: [
      {
        text: "Absorption lines always appear at half the wavelength of emission lines because electrons absorb twice the energy.",
        rationale: "Upward and downward transitions between the same pair of levels involve identical energy differences $\\Delta E = hc/\\lambda$.",
      },
      {
        text: "Dark absorption lines occur at random wavelengths independent of atomic structure whenever light passes through gas.",
        rationale: "Absorption wavelengths are strictly fixed by each element's unique discrete energy levels.",
      },
      {
        text: "Emission lines come from nuclear transitions while absorption lines come exclusively from molecular vibrations.",
        rationale: "Both optical emission and absorption spectra arise from electronic transitions between atomic energy levels.",
      },
    ],
    workedSolution: (a) =>
      `Since photon wavelength satisfies $\\lambda = hc/\\Delta E$, ${a}.`,
    planSummary: "Explain exact wavelength correspondence between atomic absorption and emission spectra",
  });

  // 7 (SL Qual MCQ): Line spectra as evidence for discrete energy levels
  pushQualMcq(ctx, {
    slug: "e1-qual-07",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "foundation",
    scenarioSpec: {
      ...baseSpec,
      mode: "nuclide-notation-card",
      nucleonA: 14,
      protonZ: 6,
      elementSymbol: "C",
    },
    targetQuantityKey: "discreteLevelsEvidence",
    stem: "What essential feature of atomic structure is directly evidenced by observing sharp, isolated coloured lines in the emission spectrum of a low-pressure gas?",
    correctOption: (a) =>
      `The ${a}, corresponding to electrons transitioning between discrete atomic energy levels.`,
    distractors: [
      {
        text: "Electrons can spiral continuously at any radius and radiate a smooth unbroken rainbow of energies.",
        rationale: "Continuous radiation would produce a continuous spectrum, not isolated sharp lines.",
      },
      {
        text: "Atomic nuclei have zero positive charge until struck by ultraviolet photons.",
        rationale: "Rutherford scattering showed nuclei carry permanent positive charge independent of illumination.",
      },
      {
        text: "All chemical elements share identical atomic energy levels and identical spectral wavelengths.",
        rationale: "Each element has its own unique set of energy levels and spectral fingerprint.",
      },
    ],
    workedSolution: (a) =>
      `Because $E = hf$, observing only isolated frequencies implies ${a}.`,
    planSummary: "Explain how atomic line spectra establish discrete electronic energy levels",
  });

  // 8 (HL Qual MCQ): Bohr quantization of angular momentum mvr = nh/(2pi)
  pushQualMcq(ctx, {
    slug: "e1-qual-08",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 4,
      nLower: 2,
      bohrOrbitN: 2,
    },
    targetQuantityKey: "bohrQuantizationOrigin",
    stem: "In the Bohr model of the hydrogen atom, how does the postulate $mvr = \\frac{nh}{2\\pi}$ account for the discrete energy levels $E_n = -\\frac{13.6}{n^2}\\text{ eV}$?",
    correctOption: (a) =>
      `Combining Coulomb's law with ${a}, preventing continuous orbital decay.`,
    distractors: [
      {
        text: "It assumes the proton's mass is quantized in steps of $n$ while the electron moves at any arbitrary radius.",
        rationale: "Bohr's postulate quantizes the electron's orbital angular momentum $mvr$, not the proton mass.",
      },
      {
        text: "It replaces electrostatic attraction with gravitational attraction between the electron and proton.",
        rationale: "The centripetal force in the Bohr atom is purely electrostatic Coulomb attraction.",
      },
      {
        text: "It requires electron kinetic energy to be zero in every stationary orbit except the ground state.",
        rationale: "Orbiting electrons have non-zero kinetic energy $E_{\\text{k}} = +13.6/n^2\\text{ eV}$ in every bound state.",
      },
    ],
    workedSolution: (a) =>
      `Solving $mvr = nh/(2\\pi)$ jointly with $\\frac{mv^2}{r} = \\frac{ke^2}{r^2}$ shows that ${a}.`,
    planSummary: "Explain how Bohr angular momentum quantization yields discrete hydrogen orbits and energies",
  });

  // 9 (SL Structured, 6 marks): Nuclide notation + SL photon wavelength + absorption spectra composition
  pushStructured(ctx, {
    slug: "e1-str-09",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "nuclide-notation-card",
      nUpper: 4,
      nLower: 2,
      nucleonA: 60,
      protonZ: 27,
      elementSymbol: "Co",
    },
    hiddenQuantities: [
      "neutronN",
      "photonWavelengthNm",
      "absorptionVsEmissionRule",
    ],
    requiredGivens: [
      { name: "nucleonA", value: 60, source: "either" },
      { name: "protonZ", value: 27, source: "either" },
      { name: "deltaEEv", value: 2.55, unit: "eV", source: "stem" },
    ],
    stem: "An isotope of cobalt is written in nuclear notation as ${}^{60}_{27}\\text{Co}$. In a separate spectroscopic observation, an atom emits a visible photon of energy $2.55\\text{ eV}$.",
    planSummary: "Determine nuclide composition from notation, calculate photon wavelength, and explain absorption spectroscopy",
    subpartPlan: [
      "determine proton nucleon and neutron numbers from notation",
      "calculate emitted photon wavelength in nanometres",
      "explain how absorption spectra identify chemical composition",
    ],
    build: (q) => {
      const nNeut = fmtInt(numQ(q, "neutronN"));
      const lamNm = fmt3(numQ(q, "photonWavelengthNm"), "nm");
      const absRule = strQ(q, "absorptionVsEmissionRule");
      return {
        parts: [
          {
            partId: "a",
            prompt: "State the number of protons and the number of nucleons in ${}^{60}_{27}\\text{Co}$, and calculate its number of neutrons.",
            marks: 2,
            targetQuantityKey: "neutronN",
            expectedAnswer: `${nNeut} neutrons (27 protons, 60 nucleons)`,
            workingSteps: [
              "Read proton number $Z = 27$ and nucleon number $A = 60$.",
              `Calculate neutron number $N = 60 - 27 = ${nNeut}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the wavelength of the emitted $2.55\\text{ eV}$ photon in nanometres.",
            marks: 2,
            targetQuantityKey: "photonWavelengthNm",
            expectedAnswer: lamNm,
            workingSteps: [
              "Convert $2.55\\text{ eV} = 2.55 \\times 1.60 \\times 10^{-19} = 4.08 \\times 10^{-19}\\text{ J}$.",
              `Apply $\\lambda = \\frac{hc}{E} = \\frac{(6.63 \\times 10^{-34})(3.00 \\times 10^8)}{4.08 \\times 10^{-19}} = ${lamNm}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain how dark lines in an absorption spectrum allow astronomers to identify the chemical composition of a cool gas cloud.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "absorptionVsEmissionRule",
            expectedAnswer: `Each element possesses a unique set of discrete atomic energy levels, and ${absRule}, allowing direct matching against laboratory spectra.`,
            workingSteps: [
              "State every chemical element has unique discrete energy levels.",
              `Explain that ${absRule}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "States $27$ protons and $60$ nucleons.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct neutron number ${nNeut}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts $2.55\\text{ eV}$ to joules and applies $\\lambda = hc / E$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct wavelength ${lamNm}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Notes each element has unique discrete energy levels.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${absRule}.`, marks: 1 },
        ],
        workedSolution: `(a) $Z = 27$ protons, $A = 60$ nucleons, so $N = 60 - 27 = ${nNeut}$ neutrons. (b) $E = 2.55 \\times 1.60 \\times 10^{-19} = 4.08 \\times 10^{-19}\\text{ J}$, giving $\\lambda = hc/E = ${lamNm}$. (c) Every element has unique discrete atomic energy levels, and ${absRule}, enabling exact identification against laboratory reference lines.`,
      };
    },
  });

  // 10 (SL Structured, 6 marks): Spectral barcode identification (Element R) + photon frequency + discrete levels
  pushStructured(ctx, {
    slug: "e1-str-10",
    conceptId,
    kind,
    domain,
    level: "SL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "spectral-barcode-match",
      nUpper: 2,
      nLower: 1,
      unknownMatchElement: "Element R",
    },
    hiddenQuantities: [
      "spectralCompositionMatch",
      "photonFreqHz",
      "discreteLevelsEvidence",
    ],
    requiredGivens: [
      { name: "deltaEEv", value: 10.2, unit: "eV", source: "stem" },
    ],
    stem: "The spectral barcode diagram compares the dark-line absorption spectrum of an unknown vapour with the laboratory emission spectra of reference elements P, Q, and R. In an ultraviolet transition, an atom emits a photon of energy $10.2\\text{ eV}$.",
    planSummary: "Identify element from spectral barcode, compute transition frequency, and explain discrete energy levels",
    subpartPlan: [
      "identify matching reference element from absorption barcode",
      "calculate frequency of ultraviolet photon",
      "explain evidence of line spectra for discrete atomic energy levels",
    ],
    build: (q) => {
      const matchStr = strQ(q, "spectralCompositionMatch");
      const freq = fmt3(numQ(q, "photonFreqHz"), "Hz");
      const disc = strQ(q, "discreteLevelsEvidence");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Identify which reference element (P, Q, or R) is present in the unknown vapour and justify your choice from the diagram.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "spectralCompositionMatch",
            expectedAnswer: `${matchStr}, whereas Elements P and Q lack matching lines at these exact wavelengths.`,
            workingSteps: [
              "Align every dark absorption line vertically down to the three emission strips.",
              `Confirm ${matchStr}.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the frequency of the emitted $10.2\\text{ eV}$ ultraviolet photon.",
            marks: 2,
            targetQuantityKey: "photonFreqHz",
            expectedAnswer: freq,
            workingSteps: [
              "Convert $10.2\\text{ eV} = 10.2 \\times 1.60 \\times 10^{-19} = 1.63 \\times 10^{-18}\\text{ J}$.",
              `Divide by $h = 6.63 \\times 10^{-34}\\text{ J s}$ to get $f = ${freq}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Explain how observing line emission spectra provides evidence for discrete energy levels in atoms.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "discreteLevelsEvidence",
            expectedAnswer: `Since each emitted photon satisfies $E = hf$, ${disc}, proving electrons can only occupy fixed quantized energy states.`,
            workingSteps: [
              "Connect isolated spectral frequencies to discrete photon energies via $E = hf$.",
              `State ${disc}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "B1", criterion: "Identifies Element R.", marks: 1 },
          { partId: "a", code: "B1", criterion: `Justifies: ${matchStr}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts $10.2\\text{ eV}$ to joules and divides by $h$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct frequency ${freq}.`, marks: 1 },
          { partId: "c", code: "B1", criterion: "Links fixed frequency to fixed photon energy via $E = hf$.", marks: 1 },
          { partId: "c", code: "B1", criterion: `Explains ${disc}.`, marks: 1 },
        ],
        workedSolution: `(a) ${matchStr}. (b) $f = \\frac{10.2 \\times 1.60 \\times 10^{-19}}{6.63 \\times 10^{-34}} = ${freq}$. (c) Via $E = hf$, ${disc}.`,
      };
    },
  });

  // 11 (HL Structured, 7 marks): Bohr hydrogen n=2 angular momentum, orbital speed, ionization energy
  pushStructured(ctx, {
    slug: "e1-str-11",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "standard",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 3,
      nLower: 2,
      bohrOrbitN: 2,
      bohrR1Pm: 52.9,
    },
    hiddenQuantities: [
      "angularMomentumJs",
      "orbitSpeedMs",
      "ionizationEnergyFromNEv",
      "bohrEnergyEv",
    ],
    requiredGivens: [
      { name: "bohrOrbitN", value: 2, source: "either" },
      { name: "orbitRadiusM", value: 2.12e-10, unit: "m", source: "stem" },
    ],
    stem: "In the Bohr model of the hydrogen atom, an electron occupies the $n = 2$ stationary orbit of radius $r_2 = 2.12 \\times 10^{-10}\\text{ m}$ ($4 r_1$).",
    planSummary: "Compute Bohr angular momentum, electron orbital speed, and ionization energy for excited hydrogen",
    subpartPlan: [
      "calculate quantized angular momentum in second orbit",
      "calculate electron orbital speed from mvr",
      "calculate minimum energy required to ionize hydrogen from second level",
    ],
    build: (q) => {
      const angMom = fmt3(numQ(q, "angularMomentumJs"), "J s");
      const vOrb = fmt3(numQ(q, "orbitSpeedMs"), "m s⁻¹");
      const ionEv = fmt3(numQ(q, "ionizationEnergyFromNEv"), "eV");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the orbital angular momentum of the electron in the $n = 2$ state using $mvr = \\frac{nh}{2\\pi}$.",
            marks: 2,
            targetQuantityKey: "angularMomentumJs",
            expectedAnswer: angMom,
            workingSteps: [
              "Substitute $n = 2$ and $h = 6.63 \\times 10^{-34}\\text{ J s}$.",
              `Compute $L_2 = \\frac{2 \\times 6.63 \\times 10^{-34}}{2\\pi} = ${angMom}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Hence calculate the orbital speed $v_2$ of the electron in the $n = 2$ orbit.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "orbitSpeedMs",
            expectedAnswer: vOrb,
            workingSteps: [
              "Rearrange $m_{\\text{e}} v_2 r_2 = L_2$ to $v_2 = \\frac{L_2}{m_{\\text{e}} r_2}$.",
              `Substitute $m_{\\text{e}} = 9.11 \\times 10^{-31}\\text{ kg}$ and $r_2 = 2.12 \\times 10^{-10}\\text{ m}$ to obtain ${vOrb}.`,
            ],
          },
          {
            partId: "c",
            prompt:
              "Using $E = -\\frac{13.6}{n^2}\\text{ eV}$, calculate the minimum photon energy in $\\text{eV}$ needed to ionize the hydrogen atom from the $n = 2$ state.",
            marks: 3,
            targetQuantityKey: "ionizationEnergyFromNEv",
            expectedAnswer: ionEv,
            workingSteps: [
              "Calculate $E_2 = -\\frac{13.6}{2^2} = -3.40\\text{ eV}$.",
              "At ionization ($n = \\infty$), $E_{\\infty} = 0\\text{ eV}$.",
              `Minimum photon energy required is $E_{\\infty} - E_2 = 0 - (-3.40) = ${ionEv}$.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: "Substitutes $n = 2$ into $mvr = nh/(2\\pi)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct angular momentum ${angMom}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Divides $L_2$ by $m_{\\text{e}} r_2 = (9.11 \\times 10^{-31})(2.12 \\times 10^{-10})$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct orbital speed ${vOrb}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: "Computes $E_2 = -13.6 / 4 = -3.40\\text{ eV}$.", marks: 1 },
          { partId: "c", code: "B1", criterion: "Identifies ionization level as $E_{\\infty} = 0\\text{ eV}$.", marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct ionization energy ${ionEv}.`, marks: 1 },
        ],
        workedSolution: `(a) $L_2 = \\frac{2 \\times 6.63 \\times 10^{-34}}{2\\pi} = ${angMom}$. (b) $v_2 = \\frac{L_2}{m_{\\text{e}} r_2} = ${vOrb}$. (c) $E_2 = -13.6/4 = -3.40\\text{ eV}$; raising the electron to $E_{\\infty} = 0\\text{ eV}$ requires ${ionEv}.`,
      };
    },
  });

  // 12 (HL Extended Paper 2 Structured, 9 marks): Full Bohr hydrogen synthesis (n=3 -> n=1 + L_3 + v_3 + quantization origin)
  pushStructured(ctx, {
    slug: "e1-str-12",
    conceptId,
    kind,
    domain,
    level: "HL",
    topicId,
    subtopicId,
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      ...baseSpec,
      mode: "bohr-orbits-ladder",
      nUpper: 3,
      nLower: 1,
      bohrOrbitN: 3,
      bohrR1Pm: 52.9,
    },
    hiddenQuantities: [
      "eUpperEv",
      "deltaEEv",
      "photonWavelengthNm",
      "angularMomentumJs",
      "orbitSpeedMs",
      "bohrQuantizationOrigin",
    ],
    requiredGivens: [
      { name: "nUpper", value: 3, source: "either" },
      { name: "nLower", value: 1, source: "either" },
      { name: "orbitRadiusM", value: 4.76e-10, unit: "m", source: "stem" },
    ],
    stem: "An electron in a Bohr hydrogen atom initially occupies the $n = 3$ orbit of radius $r_3 = 4.76 \\times 10^{-10}\\text{ m}$ before making a single downward transition to the ground state ($n = 1$).",
    planSummary: "Synthesize Bohr hydrogen level energy, ultraviolet transition wavelength, angular momentum speed, and quantization theory",
    subpartPlan: [
      "calculate energy of third level and transition photon energy in electronvolts",
      "calculate emitted ultraviolet wavelength",
      "calculate orbital angular momentum and speed in third orbit",
      "explain how angular momentum quantization produces discrete orbits and energies",
    ],
    build: (q) => {
      const e3 = fmt3(numQ(q, "eUpperEv"), "eV");
      const dE = fmt3(numQ(q, "deltaEEv"), "eV");
      const lamNm = fmt3(numQ(q, "photonWavelengthNm"), "nm");
      const l3 = fmt3(numQ(q, "angularMomentumJs"), "J s");
      const v3 = fmt3(numQ(q, "orbitSpeedMs"), "m s⁻¹");
      const orig = strQ(q, "bohrQuantizationOrigin");
      return {
        parts: [
          {
            partId: "a",
            prompt: "Calculate the energy $E_3$ of the $n = 3$ level and the energy (in $\\text{eV}$) of the photon emitted in the $n = 3 \\to n = 1$ transition.",
            marks: 3,
            targetQuantityKey: "deltaEEv",
            expectedAnswer: `${dE} (from E₃ = ${e3} to E₁ = -13.6 eV)`,
            workingSteps: [
              `Evaluate $E_3 = -\\frac{13.6}{3^2} = ${e3}$.`,
              "Ground state energy is $E_1 = -13.6\\text{ eV}$.",
              `Subtract: $\\Delta E = E_3 - E_1 = -1.51 - (-13.6) = ${dE}$.`,
            ],
          },
          {
            partId: "b",
            prompt: "Calculate the wavelength of the emitted photon in nanometres.",
            marks: 2,
            dependsOnPartIds: ["a"],
            targetQuantityKey: "photonWavelengthNm",
            expectedAnswer: lamNm,
            workingSteps: [
              `Convert $\\Delta E = ${dE} = ${fmt3(numQ(q, "deltaEJ"), "J")}$.`,
              `Apply $\\lambda = hc / \\Delta E = ${lamNm}$.`,
            ],
          },
          {
            partId: "c",
            prompt: "Calculate the electron's orbital angular momentum $L_3$ and orbital speed $v_3$ while in the $n = 3$ state.",
            marks: 2,
            targetQuantityKey: "orbitSpeedMs",
            expectedAnswer: `${v3} (with L₃ = ${l3})`,
            workingSteps: [
              `Calculate $L_3 = \\frac{3h}{2\\pi} = ${l3}$.`,
              `Divide by $m_{\\text{e}} r_3 = (9.11 \\times 10^{-31})(4.76 \\times 10^{-10})$ to obtain $v_3 = ${v3}$.`,
            ],
          },
          {
            partId: "d",
            prompt:
              "Explain how Bohr's condition $mvr = \\frac{nh}{2\\pi}$ accounts for the existence of discrete orbital radii and discrete energy levels in hydrogen.",
            marks: 2,
            targetMode: "qualitative",
            targetQuantityKey: "bohrQuantizationOrigin",
            expectedAnswer: `Combined with the Coulomb centripetal condition $\\frac{m_{\\text{e}} v^2}{r} = \\frac{ke^2}{r^2}$, ${orig} proportional to $n^2$ and $-1/n^2$ respectively.`,
            workingSteps: [
              "Eliminate $v$ between $mvr = nh/(2\\pi)$ and $mv^2/r = ke^2/r^2$ to show $r_n \\propto n^2$.",
              `State that ${orig}.`,
            ],
          },
        ],
        markScheme: [
          { partId: "a", code: "M1", criterion: `Calculates $E_3 = -13.6/9 = ${e3}$.`, marks: 1 },
          { partId: "a", code: "M1", criterion: "Subtracts $E_3 - E_1 = -1.51 - (-13.6)$.", marks: 1 },
          { partId: "a", code: "A1", criterion: `Correct transition photon energy ${dE}.`, marks: 1 },
          { partId: "b", code: "M1", criterion: "Converts $\\Delta E$ to joules and applies $\\lambda = hc / \\Delta E$.", marks: 1 },
          { partId: "b", code: "A1", criterion: `Correct wavelength ${lamNm}.`, marks: 1 },
          { partId: "c", code: "M1", criterion: `Calculates $L_3 = 3h/(2\\pi) = ${l3}$ and uses $v_3 = L_3/(m_{\\text{e}} r_3)$.`, marks: 1 },
          { partId: "c", code: "A1", criterion: `Correct orbital speed ${v3}.`, marks: 1 },
          { partId: "d", code: "B1", criterion: "Links $mvr = nh/(2\\pi)$ with electrostatic centripetal force $ke^2/r^2$.", marks: 1 },
          { partId: "d", code: "B1", criterion: `Explains ${orig}.`, marks: 1 },
        ],
        workedSolution: `(a) $E_3 = -13.6/9 = ${e3}$, so $\\Delta E = E_3 - E_1 = ${dE}$. (b) $\\lambda = \\frac{hc}{\\Delta E} = ${lamNm}$. (c) $L_3 = \\frac{3h}{2\\pi} = ${l3}$, giving $v_3 = \\frac{L_3}{m_{\\text{e}} r_3} = ${v3}$. (d) Solving $mvr = nh/(2\\pi)$ with $\\frac{mv^2}{r} = \\frac{ke^2}{r^2}$ shows that ${orig}.`,
      };
    },
  });
}

/* -------------------------------------------------------------------------- */
/*  Public Generator Entrypoint (72 IB Physics 2025 Items Across 6 Plugins)   */
/* -------------------------------------------------------------------------- */

export function generateIbCoreCdeCandidates(
  options: GenerateIbCoreCdeOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? IB_CORE_CDE_DEFAULT_BASE_SEED;
  const generatorModel =
    options.generatorModel ?? IB_CORE_CDE_DEFAULT_MODEL;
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

  addC5DopplerItems(ctx);
  addD2FieldsItems(ctx);
  addD3ForcesItems(ctx);
  addE2ComptonItems(ctx);
  addE5StarsItems(ctx);
  addE1BohrItems(ctx);

  return ctx.items;
}

// Re-export IB constants used in analytical checks
export {
  IB_CDE_COULOMB_K,
  IB_CDE_EPSILON_0,
  IB_CDE_MU_0,
  IB_CDE_PC_M,
  IB_CDE_SOLAR_LUMINOSITY_W,
  IB_CDE_SOLAR_RADIUS_M,
  IB_CDE_SPEED_OF_LIGHT_MS,
  IB_CDE_STEFAN_SIGMA,
  IB_CDE_WIEN_CONST_MK,
};
