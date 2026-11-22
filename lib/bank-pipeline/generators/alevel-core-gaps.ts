import {
  ALEVEL_CORE_GAPS_PLUGINS_BY_KIND,
  ALEVEL_G_MS2,
  AlevelCoreGapsScenarioKind,
} from "@/lib/visuals/alevel-core-gaps";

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

export const ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED = 78_000_000;
export const ALEVEL_CORE_GAPS_ID_PREFIX = "sp-v3-al-cg";
export const ALEVEL_CORE_GAPS_DEFAULT_MODEL =
  "deterministic-alevel-core-gaps-v3/1.0.0";

export interface GenerateAlevelCoreGapsOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

/* -------------------------------------------------------------------------- */
/*  Formatting, Solver Dispatch & Syllabus Helpers                            */
/* -------------------------------------------------------------------------- */

const SUPERSCRIPT_DIGITS: Readonly<Record<string, string>> = {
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

function toSup(exp: number): string {
  return [...String(exp)].map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch).join("");
}

function fmtSig(value: number, sigFigs: number, unit?: string): string {
  if (Object.is(value, -0) || Math.abs(value) < 1e-35) {
    if (!unit) return "0";
    return unit === "%" || unit === "°" ? `0${unit}` : `0 ${unit}`;
  }
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const rounded = Number(abs.toPrecision(sigFigs));
  let numStr: string;
  if (rounded >= 1e4 || rounded < 1e-2) {
    let exp = Math.floor(Math.log10(abs));
    let mant = abs / 10 ** exp;
    if (Number(mant.toPrecision(sigFigs)) >= 10) {
      exp += 1;
      mant /= 10;
    }
    numStr = `${sign}${mant.toPrecision(sigFigs)} × 10${toSup(exp)}`;
  } else if (rounded >= 10 ** sigFigs) {
    numStr = `${sign}${Math.round(rounded)}`;
  } else {
    numStr = `${sign}${abs.toPrecision(sigFigs)}`;
  }
  if (!unit) return numStr;
  return unit === "%" || unit === "°" ? `${numStr}${unit}` : `${numStr} ${unit}`;
}

function fmt3(value: number, unit?: string): string {
  return fmtSig(value, 3, unit);
}

function solveKind(
  kind: AlevelCoreGapsScenarioKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  const plugin = ALEVEL_CORE_GAPS_PLUGINS_BY_KIND[kind];
  const check = plugin.validate(spec);
  if (!check.valid) {
    throw new Error(`Invalid spec for "${kind}": ${check.issues.join("; ")}`);
  }
  return plugin.solve(spec).quantities;
}

function domainForKind(kind: AlevelCoreGapsScenarioKind): PhysicsDomainId {
  return ALEVEL_CORE_GAPS_PLUGINS_BY_KIND[kind].domain;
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

type CoreSubtopicKey =
  | "3.1"
  | "3.3.1"
  | "3.3.2"
  | "3.4.1"
  | "3.5.1"
  | "3.6.1"
  | "3.7.2"
  | "3.7.3"
  | "3.7.4"
  | "3.7.5"
  | "3.8";

const SYLLABUS_MAP: Readonly<
  Record<CoreSubtopicKey, { topicId: string; subtopicId: string; level: "Y12" | "Y13" }>
> = {
  "3.1": {
    topicId: "alevel-sec1-measurements-errors",
    subtopicId: "alevel-3-1-si-uncertainties-estimation",
    level: "Y12",
  },
  "3.3.1": {
    topicId: "alevel-sec3-waves",
    subtopicId: "alevel-3-3-1-progressive-stationary-waves",
    level: "Y12",
  },
  "3.3.2": {
    topicId: "alevel-sec3-waves",
    subtopicId: "alevel-3-3-2-refraction-diffraction-interference",
    level: "Y12",
  },
  "3.4.1": {
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-1-force-energy-momentum",
    level: "Y12",
  },
  "3.5.1": {
    topicId: "alevel-sec5-electricity",
    subtopicId: "alevel-3-5-1-current-electricity",
    level: "Y12",
  },
  "3.6.1": {
    topicId: "alevel-sec6-further-mechanics-thermal",
    subtopicId: "alevel-3-6-1-periodic-motion-shm",
    level: "Y13",
  },
  "3.7.2": {
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-2-gravitational-fields",
    level: "Y13",
  },
  "3.7.3": {
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-3-electric-fields",
    level: "Y13",
  },
  "3.7.4": {
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-4-capacitance",
    level: "Y13",
  },
  "3.7.5": {
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-5-magnetic-fields-induction-ac",
    level: "Y13",
  },
  "3.8": {
    topicId: "alevel-sec8-nuclear-physics",
    subtopicId: "alevel-3-8-nuclear-decay-energy",
    level: "Y13",
  },
};

function alTag(key: CoreSubtopicKey, extra?: CoreSubtopicKey): SyllabusTag[] {
  const m = SYLLABUS_MAP[key];
  const tags: SyllabusTag[] = [
    {
      syllabus: "alevel",
      level: m.level,
      topicId: m.topicId,
      subtopicId: m.subtopicId,
    },
  ];
  if (extra) {
    const e = SYLLABUS_MAP[extra];
    tags.push({
      syllabus: "alevel",
      level: e.level,
      topicId: e.topicId,
      subtopicId: e.subtopicId,
    });
  }
  return tags;
}

interface VerbalDistractor {
  readonly text: string;
  readonly rationale: string;
}

interface NumericDistractor {
  readonly value: number;
  readonly rationale: string;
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

function valuesDistinct3sf(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-30);
  if (Math.abs(a - b) / scale < 0.04) return false;
  return a.toPrecision(3) !== b.toPrecision(3);
}

function buildNumericOptions(
  correctValue: number,
  unit: string | undefined,
  distractors: readonly NumericDistractor[],
  seed: number,
): McqOptionItem[] {
  const correctText = fmt3(correctValue, unit);
  const usedKeys = new Set<string>([buildOptionEquivalenceKey(correctText)]);
  const usedVals: number[] = [correctValue];
  const chosen: Array<{ text: string; rationale: string }> = [];

  const fallbacks: NumericDistractor[] = [
    {
      value: correctValue * 0.5,
      rationale: "Applies an erroneous factor of one-half during algebraic rearrangement.",
    },
    {
      value: correctValue * 2.0,
      rationale: "Introduces an extraneous factor of two in the final calculation.",
    },
    {
      value: correctValue * 1.414,
      rationale: "Applies an incorrect root-two scaling factor.",
    },
    {
      value: correctValue * 0.707,
      rationale: "Divides erroneously by root two when converting quantities.",
    },
  ];

  for (const cand of [...distractors, ...fallbacks]) {
    if (chosen.length >= 3) break;
    if (!Number.isFinite(cand.value) || Math.abs(cand.value) < 1e-35) continue;
    if (!usedVals.every((v) => valuesDistinct3sf(cand.value, v))) continue;
    const text = fmt3(cand.value, unit);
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

/* -------------------------------------------------------------------------- */
/*  Compact Spec Builders                                                     */
/* -------------------------------------------------------------------------- */

interface QualMcqSpec {
  readonly slug: string;
  readonly kind: AlevelCoreGapsScenarioKind;
  readonly subtopic: CoreSubtopicKey;
  readonly extraSubtopic?: CoreSubtopicKey;
  readonly conceptId: string;
  readonly templateArchetype: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly stem: string;
  readonly correctPrefix?: string;
  readonly correctSuffix?: string;
  readonly distractors: readonly [VerbalDistractor, VerbalDistractor, VerbalDistractor];
  readonly workedNote: string;
}

interface QuantMcqSpec {
  readonly slug: string;
  readonly kind: AlevelCoreGapsScenarioKind;
  readonly subtopic: CoreSubtopicKey;
  readonly conceptId: string;
  readonly templateArchetype: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly hiddenQuantities: readonly string[];
  readonly requiredGivens: readonly RequiredGivenSpec[];
  readonly unit?: string;
  readonly stem: string;
  readonly buildDistractors: (
    q: Record<string, number | string | boolean>,
  ) => readonly NumericDistractor[];
  readonly buildWorked: (
    q: Record<string, number | string | boolean>,
  ) => { worked: string; markCriterion: string };
}

interface LorSpec {
  readonly slug: string;
  readonly kind: AlevelCoreGapsScenarioKind;
  readonly subtopic: CoreSubtopicKey;
  readonly extraSubtopic?: CoreSubtopicKey;
  readonly conceptId: string;
  readonly templateArchetype: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly stem: string;
  readonly partPrompt: string;
  readonly expectedAnswerSuffix: string;
  readonly workingSteps: readonly string[];
  readonly criteria6: readonly [string, string, string, string, string, string];
}

/* ========================================================================== */
/*  BANK 1: 53 PURE QUALITATIVE / CONCEPTUAL MCQs                             */
/* ========================================================================== */

const QUAL_MCQ_SPECS: readonly QualMcqSpec[] = [
  /* --- Plugin 1: al-cg-radiation-absorption-hazards (6 qual MCQs) --- */
  {
    slug: "rutherford-empty-space",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "rutherford-alpha-scattering",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "rutherford-foil",
      backgroundCpm: 18,
      openCpm: 518,
      paperCpm: 18,
      aluminiumCpm: 18,
      leadCpm: 18,
      alphaEnergyMeV: 5.5,
    },
    targetQuantityKey: "rutherfordEmptySpaceAnchor",
    stem: "In Rutherford's gold-foil alpha-scattering experiment inside an evacuated chamber, which observation and deduction correctly describe the overall structure of the atom?",
    correctPrefix: "Observations show that ",
    correctSuffix: ".",
    distractors: [
      {
        text: "All alpha particles are absorbed uniformly across the foil, showing positive charge is spread evenly throughout the atom.",
        rationale: "Describes the refuted plum-pudding expectation rather than the observed unobstructed transmission.",
      },
      {
        text: "About half of the alpha particles rebound directly backward, proving that atomic nuclei occupy half the atomic volume.",
        rationale: "Greatly overstates the rare back-scattering fraction, which is roughly 1 in 10 000.",
      },
      {
        text: "Alpha particles are strongly deflected by orbital electrons, showing electrons carry nearly all the atomic mass.",
        rationale: "Electrons are thousands of times less massive than alpha particles and cannot cause significant alpha deflection.",
      },
    ],
    workedNote:
      "Because roughly 99% of incident alpha particles pass through the thin gold foil undeflected, the nucleus must occupy a tiny fraction of the atomic volume.",
  },
  {
    slug: "rutherford-backscatter-nucleus",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "rutherford-alpha-scattering",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "rutherford-foil",
      backgroundCpm: 20,
      openCpm: 620,
      paperCpm: 20,
      aluminiumCpm: 20,
      leadCpm: 20,
      alphaEnergyMeV: 5.2,
    },
    targetQuantityKey: "rutherfordNucleusAnchor",
    stem: "Why did Rutherford's observation of rare large-angle alpha scattering decisively refute the plum-pudding model of the atom?",
    correctPrefix: "Experiments revealed that ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Uniformly distributed positive charge produces intense localised electric fields strong enough to reverse fast alpha particles.",
        rationale: "A diffuse positive charge produces far too weak an electric field to cause deflections exceeding 90°.",
      },
      {
        text: "Large-angle deflections arise from gravitational attraction between alpha particles and gold valence electrons.",
        rationale: "Gravitational forces are negligible compared with electrostatic repulsion from the positively charged nucleus.",
      },
      {
        text: "Neutral gold atoms magnetise the alpha beam, steering a small fraction into backward circular paths.",
        rationale: "Alpha scattering is governed by radial Coulomb electrostatic repulsion, not magnetic steering.",
      },
    ],
    workedNote:
      "Only a concentrated, massive, positively charged nucleus can exert a Coulomb repulsive force large enough to deflect an energetic alpha particle through more than 90°.",
  },
  {
    slug: "abg-ionising-range-hierarchy",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 24,
      openCpm: 924,
      paperCpm: 424,
      aluminiumCpm: 144,
      leadCpm: 54,
    },
    targetQuantityKey: "ionisingRangeAnchor",
    stem: "Which statement accurately compares the ionising power and range in air of alpha, beta, and gamma emissions from radioactive nuclei?",
    correctPrefix: "Across the three emissions, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Gamma photons are the most strongly ionising and stop within a few centimetres of air, whereas alpha particles travel several metres.",
        rationale: "Inverts the inverse link between ionising density and range in air.",
      },
      {
        text: "Beta particles have the highest ionising power because their small mass lets them transfer energy rapidly in every collision.",
        rationale: "Alpha particles carry twice the charge (+2e) and move much more slowly, creating far denser ionisation tracks than beta particles.",
      },
      {
        text: "All three emissions have identical range in air once corrected for background radiation because they travel at the speed of light.",
        rationale: "Only gamma photons travel at c; massive alpha and beta particles lose kinetic energy via frequent ionising collisions.",
      },
    ],
    workedNote:
      "Greater ionising power means faster energy loss per centimetre in air, producing a correspondingly shorter range.",
  },
  {
    slug: "abg-absorber-id-alpha-gamma",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 22,
      openCpm: 722,
      paperCpm: 322,
      aluminiumCpm: 318,
      leadCpm: 88,
    },
    targetQuantityKey: "dominantEmission",
    stem: "The diagram shows count rates recorded from an unknown sealed source with a background of 22 counts min⁻¹: 722 counts min⁻¹ open, 322 counts min⁻¹ through thin paper, 318 counts min⁻¹ through 3 mm aluminium, and 88 counts min⁻¹ through 5 cm lead. Which emissions are produced by this source?",
    correctPrefix: "The absorber drops show that the source emits ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The absorber drops show that the source emits beta and gamma radiation.",
        rationale: "Thin paper cannot stop beta particles, yet the count rate dropped sharply by 400 counts min⁻¹ with paper alone.",
      },
      {
        text: "The absorber drops show that the source emits alpha and beta radiation.",
        rationale: "A substantial count rate (296 net counts min⁻¹) persists through 3 mm aluminium and even partially penetrates 5 cm lead, proving gamma emission.",
      },
      {
        text: "The absorber drops show that the source emits pure beta radiation only.",
        rationale: "Pure beta radiation would not drop strongly with paper and would fall to background behind 3 mm aluminium.",
      },
    ],
    workedNote:
      "Paper causes a major drop (alpha present), 3 mm aluminium causes negligible further drop (no significant beta), and 5 cm lead attenuates the remaining penetration (gamma present).",
  },
  {
    slug: "abg-thickness-gauge-foil",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "thickness-gauge",
      backgroundCpm: 20,
      openCpm: 620,
      paperCpm: 615,
      aluminiumCpm: 22,
      leadCpm: 20,
      materialLabel: "Aluminium foil",
      sheetThicknessMm: 0.45,
    },
    targetQuantityKey: "thicknessGaugeAnchor",
    stem: "An automated rolling mill monitors the thickness of 0.45 mm aluminium foil using a radioactive source and GM detector as shown. Which source choice and physical justification are correct?",
    correctPrefix: "In this feedback loop, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Alpha radiation is ideal because alpha particles pass cleanly through thin aluminium and show sharp sensitivity to small thickness changes.",
        rationale: "Alpha particles are completely stopped by a sheet of paper and cannot penetrate 0.45 mm aluminium foil.",
      },
      {
        text: "Gamma radiation is ideal because thin aluminium foil absorbs nearly half the incident gamma flux for every 0.1 mm change in thickness.",
        rationale: "Gamma rays are weakly attenuated by sub-millimetre aluminium, giving almost zero sensitivity to foil thickness changes.",
      },
      {
        text: "A short-half-life alpha source of a few minutes is chosen so the detector count rate rises rapidly whenever the foil becomes thicker.",
        rationale: "Industrial gauges require a long half-life for stable calibration, and thicker foil decreases rather than increases transmitted count rate.",
      },
    ],
    workedNote:
      "Thin aluminium foil partially absorbs beta particles, so small thickness variations cause clear changes in GM count rate that drive roller pressure feedback.",
  },
  {
    slug: "abg-background-and-hazards",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 26,
      openCpm: 826,
      paperCpm: 426,
      aluminiumCpm: 226,
      leadCpm: 76,
    },
    targetQuantityKey: "internalExternalHazardAnchor",
    stem: "When evaluating radiation safety and risk–benefit in school laboratories and hospitals, why do internal and external exposure hazards differ markedly between alpha and gamma emitters?",
    correctPrefix: "Regarding biological tissue damage, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Gamma sources are harmless externally because they are weakly ionising, whereas alpha sources penetrate clothing and skin from across a room.",
        rationale: "Alpha particles cannot penetrate the outer dead layer of skin or travel far in air, whereas external gamma rays penetrate deep organs.",
      },
      {
        text: "Alpha and gamma emitters carry identical internal and external hazards whenever their activities in becquerels are equal.",
        rationale: "Equal activities do not mean equal localised dose because ionising power and penetration differ drastically.",
      },
      {
        text: "Beta emitters are completely safe both internally and externally because electrons are already present inside human atoms.",
        rationale: "High-energy beta particles ionise cellular DNA and cause tissue damage both externally on skin/eyes and internally.",
      },
    ],
    workedNote:
      "Alpha's intense localised ionisation causes severe cellular damage inside the body, while gamma's high penetrating power creates the dominant external risk.",
  },

  /* --- Plugin 2: al-cg-iterative-rate-modelling (4 qual MCQs) --- */
  {
    slug: "iter-underestimate-reason",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 2000,
      rateConstant: 0.1,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "underestimateReasonAnchor",
    stem: "The graph compares a spreadsheet Euler model of ΔN/Δt = −λN using finite time steps Δt against the smooth analytical curve N = N₀e^(−λt). Why do the plotted Euler points always lie slightly below the exact exponential curve?",
    correctPrefix: "Across each finite interval, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The iterative step method overestimates the decay constant λ automatically at every second spreadsheet row.",
        rationale: "λ stays constant in the spreadsheet; the error arises from holding the gradient fixed over Δt.",
      },
      {
        text: "Exponential decay curves are concave downward, so any straight-line tangent segment drops beneath the true curve.",
        rationale: "An exponential decay curve is concave upward (gradient becomes less negative with time), which is why tangent steps drop below it.",
      },
      {
        text: "Random statistical fluctuations inside the spreadsheet always force negative rounding bias below the analytical solution.",
        rationale: "Euler stepping is fully deterministic; the systematic underestimate is numerical truncation error.",
      },
    ],
    workedNote:
      "Because |ΔN/Δt| decreases continuously as N drops, applying the steeper initial slope for the whole interval Δt subtracts slightly too many nuclei.",
  },
  {
    slug: "iter-step-size-accuracy",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 1600,
      rateConstant: 0.08,
      stepDtS: 2.5,
      steps: 4,
      tangentTimeS: 2.5,
    },
    targetQuantityKey: "stepSizeAccuracyAnchor",
    stem: "A student refines their spreadsheet decay model by reducing the step interval Δt from 2.5 s to 0.25 s while keeping N₀ and λ unchanged. How and why does this affect the modelled curve?",
    correctPrefix: "In numerical modelling, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Reducing Δt increases the total error because ten times as many subtraction rows compound the underestimate.",
        rationale: "Global Euler truncation error scales linearly with Δt, so smaller steps converge toward the exact exponential.",
      },
      {
        text: "Changing Δt has no effect on the calculated value of N at t = 10 s because Δt cancels out of ΔN = −λNΔt.",
        rationale: "Updating N more frequently changes the intermediate decay rates and yields a noticeably more accurate result.",
      },
      {
        text: "Reducing Δt causes the modelled points to rise above the analytical curve because the gradient becomes steeper.",
        rationale: "Euler points approach the exact exponential curve from below as Δt → 0.",
      },
    ],
    workedNote:
      "Halving or tenth-ing Δt updates the rate ΔN/Δt = −λN much more often so each linear step tracks the curvature closely.",
  },
  {
    slug: "iter-spreadsheet-formula",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.7.4",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 400,
      rateConstant: 0.2,
      stepDtS: 1.0,
      steps: 4,
      tangentTimeS: 1.0,
    },
    targetQuantityKey: "spreadsheetFormulaAnchor",
    stem: "A student builds a spreadsheet to model a capacitor discharging through a resistor via ΔQ/Δt = −Q/(RC) with columns for t, Q, and ΔQ. Which iterative rule correctly generates each successive row?",
    correctPrefix: "To step forward cleanly in time, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Each spreadsheet row subtracts the constant initial charge loss ΔQ₀ repeatedly from every subsequent row.",
        rationale: "Subtracting a constant ΔQ₀ produces linear decay rather than exponential discharge.",
      },
      {
        text: "Each spreadsheet row divides Q by the elapsed total time t rather than the fixed step size Δt.",
        rationale: "The incremental change depends on the small time step Δt, not the cumulative time t.",
      },
      {
        text: "Each spreadsheet row multiplies Q by RC instead of dividing by RC to find the charge lost in Δt.",
        rationale: "Because ΔQ = −(Q/RC)Δt, multiplying by RC has wrong units and inverts the discharge rate.",
      },
    ],
    workedNote:
      "At row k, ΔQ_k = −(1/RC)·Q_k·Δt, and row k+1 sets Q_{k+1} = Q_k + ΔQ_k.",
  },
  {
    slug: "iter-exponential-condition",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    extraSubtopic: "3.7.4",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 500,
      rateConstant: 0.15,
      stepDtS: 1.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "exponentialConditionAnchor",
    stem: "Why do radioactive decay (ΔN/Δt = −λN) and capacitor discharge (ΔQ/Δt = −Q/(RC)) share the exact same mathematical exponential decay curve shape?",
    correctPrefix: "In both physical systems, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Both processes remove a fixed constant amount of charge or nuclei during every equal time interval until reaching zero.",
        rationale: "Removing a constant absolute amount per second gives a straight line reaching zero in finite time.",
      },
      {
        text: "Both systems experience a rate of decrease proportional to the square of the remaining quantity.",
        rationale: "Exponential decay specifically requires direct proportionality to the first power of the remaining quantity.",
      },
      {
        text: "Both processes obey an inverse-square law with elapsed time so the half-life doubles after every cycle.",
        rationale: "A defining property of exponential decay is a constant half-life independent of starting value.",
      },
    ],
    workedNote:
      "Constant fractional change per unit time (Δx/Δt = −kx) is the exact mathematical signature of exponential decay.",
  },

  /* --- Plugin 3: al-cg-binding-energy-per-nucleon (4 qual MCQs) --- */
  {
    slug: "be-definition",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
    },
    targetQuantityKey: "bindingEnergyDefinitionAnchor",
    stem: "Which statement gives the exact AQA Physics definition of the binding energy of an atomic nucleus?",
    correctPrefix: "By definition, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Binding energy is the kinetic energy released when a nucleus absorbs a thermal neutron and splits into two equal fragments.",
        rationale: "Confuses binding energy of a nucleus with the Q-value of induced fission.",
      },
      {
        text: "Binding energy is the electrostatic energy required to remove all orbital electrons from a neutral atom.",
        rationale: "Describes total atomic ionisation energy rather than nuclear binding energy.",
      },
      {
        text: "Binding energy is the energy stored inside a nucleus that can be extracted by pulling its nucleons apart.",
        rationale: "Work must be supplied to separate a bound nucleus into free nucleons; energy is released during assembly, not separation.",
      },
    ],
    workedNote:
      "The assembled nucleus has less mass (mass defect Δm) than its separated nucleons; Δm c² is the work needed to pull it completely apart.",
  },
  {
    slug: "be-iron56-peak",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 141,
      product1BePerAMeV: 8.33,
      product2A: 92,
      product2BePerAMeV: 8.51,
      extraNeutrons: 3,
    },
    targetQuantityKey: "peakStabilityAnchor",
    stem: "From the average binding energy per nucleon (BE/A) versus nucleon number A graph shown, what is the physical significance of the maximum near A = 56?",
    correctPrefix: "The graph indicates that ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Iron-56 has the greatest total binding energy of any element in the periodic table, exceeding uranium-235.",
        rationale: "Total binding energy increases with A (U-235 has ~1780 MeV vs Fe-56 ~492 MeV); Fe-56 maximizes binding energy *per nucleon*.",
      },
      {
        text: "Iron-56 sits at the peak because nuclei near A = 56 are the most radioactive and readily undergo both fission and fusion.",
        rationale: "Highest BE/A corresponds to maximum nuclear stability, meaning neither fission nor fusion of Fe-56 releases energy.",
      },
      {
        text: "Iron-56 has zero mass defect because the strong nuclear force exactly cancels electrostatic proton repulsion.",
        rationale: "Highest BE/A corresponds to the largest mass defect per nucleon, not zero.",
      },
    ],
    workedNote:
      "Nuclei near Fe-56 (~8.8 MeV per nucleon) require the greatest work per nucleon to dismantle, making them the most tightly bound.",
  },
  {
    slug: "be-fission-fusion-regions",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 144,
      product1BePerAMeV: 8.28,
      product2A: 89,
      product2BePerAMeV: 8.62,
      extraNeutrons: 3,
    },
    targetQuantityKey: "fissionVsFusionAnchor",
    stem: "How does the BE/A versus A graph explain why energy can be released by two opposite nuclear processes—joining very light nuclei and splitting very heavy nuclei?",
    correctPrefix: "Referring to the curve, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Fusion increases total binding energy whereas fission decreases total binding energy, releasing the surplus directly as heat.",
        rationale: "In ANY exothermic nuclear reaction, total binding energy of the products is greater than that of the reactants.",
      },
      {
        text: "Products in both reactions have greater total mass than reactants, and the extra mass converts into kinetic energy.",
        rationale: "Exothermic reactions always have a net decrease in total mass (mass of products < mass of reactants).",
      },
      {
        text: "Heavy nuclei fuse toward A = 240 while light nuclei split toward A = 1 to lower their average binding energy per nucleon.",
        rationale: "Moving down the BE/A curve absorbs energy rather than releasing it.",
      },
    ],
    workedNote:
      "Higher BE/A means more tightly bound products with smaller total mass; the mass reduction appears as kinetic energy and gamma radiation.",
  },
  {
    slug: "be-fusion-more-energy-per-kg",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
    },
    targetQuantityKey: "fusionPerKgAnchor",
    stem: "A single uranium-235 fission releases roughly 200 MeV whereas a single deuterium–tritium fusion releases 17.6 MeV. Using the BE/A curve, why does fusion nevertheless release much more energy per kilogram of fuel?",
    correctPrefix: "Comparing the two slopes of the curve, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Fusion releases more energy per kilogram only because deuterium nuclei are heavier than uranium nuclei.",
        rationale: "Uranium-235 is roughly 100 times heavier than deuterium, so 1 kg of fusion fuel contains far more reacting nuclei.",
      },
      {
        text: "The high-A side of the curve is much steeper than the low-A side, giving fission a smaller energy jump per reaction.",
        rationale: "The low-A fusion side is vastly steeper (~1.1 MeV to 7.1 MeV per nucleon) than the gentle high-A fission slope (~7.6 to 8.5 MeV).",
      },
      {
        text: "Fusion violates nucleon conservation by converting whole protons directly into photons.",
        rationale: "Nucleon number A is strictly conserved in fusion; the energy comes from the steep rise in BE/A.",
      },
    ],
    workedNote:
      "D–T fusion releases ~3.5 MeV per nucleon versus ~0.85 MeV per nucleon for U-235 fission, giving ~4× higher energy per kilogram.",
  },

  /* --- Plugin 4: al-cg-nuclear-energy-levels (4 qual MCQs) --- */
  {
    slug: "nuc-levels-discrete-gamma",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    },
    targetQuantityKey: "discreteGammaAnchor",
    stem: "When excited nickel-60 daughter nuclei de-excite to the ground state, why are gamma photons detected only at sharply defined energies (such as 1.17 MeV and 1.33 MeV) rather than across a continuous spectrum?",
    correctPrefix: "As illustrated by the level diagram, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Gamma photons are produced by decelerating atomic electrons whose orbital energies are continuous above 1 MeV.",
        rationale: "Nuclear gamma rays come from transitions between quantised nuclear states, not atomic electron Bremsstrahlung.",
      },
      {
        text: "Every gamma transition shares its energy with an antineutrino, forcing the photon to carry only fixed discrete fractions.",
        rationale: "Gamma de-excitation emits a single photon (no neutrino); sharing with a neutrino produces a *continuous* spectrum.",
      },
      {
        text: "The Geiger-Müller detector filters out intermediate gamma frequencies and counts only resonant crystal energies.",
        rationale: "The discrete line spectrum is an intrinsic property of quantised nuclear energy levels.",
      },
    ],
    workedNote:
      "Just like atomic electrons, nucleons exist in quantised energy states, so γ transitions emit photons with exact energies hf = ΔE.",
  },
  {
    slug: "nuc-levels-tc99m-metastable",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Mo-99",
      daughterLabel: "Tc-99",
      parentEnergyMeV: 1.36,
      excited2MeV: 0.92,
      excited1MeV: 0.14,
      metastable: true,
    },
    targetQuantityKey: "tc99mMetastableAnchor",
    stem: "Why is the metastable isomer technetium-99m (Tc-99m), formed following beta-minus decay of molybdenum-99, widely used as a medical diagnostic tracer?",
    correctPrefix: "Its nuclear level scheme shows that ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Technetium-99m emits strongly ionising alpha particles that remain inside the target organ for several weeks.",
        rationale: "Alpha emitters inside a patient cause severe localised tissue damage and cannot exit the body to be imaged.",
      },
      {
        text: "Technetium-99m decays instantly in less than a picosecond, eliminating any need for a hospital molybdenum generator.",
        rationale: "A metastable state has an unusually long half-life (6 hours), specifically allowing separation and patient scanning.",
      },
      {
        text: "Technetium-99m emits high-energy beta-minus particles that escape the body cleanly to form sharp gamma-camera images.",
        rationale: "Pure gamma emission (140 keV) exits the body with low ionisation dose; beta particles would be absorbed in tissue.",
      },
    ],
    workedNote:
      "Tc-99m's 6 h half-life is long enough for imaging yet short enough to limit patient dose, and it emits pure 140 keV gamma rays.",
  },
  {
    slug: "nuc-levels-beta-neutrino-energy",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    },
    targetQuantityKey: "betaNeutrinoAnchor",
    stem: "In the Co-60 decay scheme, beta-minus particles emitted in the transition to the 2.50 MeV Ni-60 level have kinetic energies ranging smoothly from zero up to 0.32 MeV. How did this continuous energy spectrum lead to the neutrino hypothesis?",
    correctPrefix: "To uphold conservation of energy, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Beta particles always lose variable random fractions of their kinetic energy by colliding with orbital electrons before leaving the nucleus.",
        rationale: "Atomic electron scattering does not account for the missing energy observed in vacuum beta-decay calorimetry.",
      },
      {
        text: "The parent Co-60 nucleus occupies a continuous band of unstable energies rather than a single discrete ground state.",
        rationale: "Nuclear ground states have sharply defined rest energies; a third unseen particle carries away the missing energy.",
      },
      {
        text: "Conservation of energy holds only on average across large samples of beta decays, not for individual nuclear events.",
        rationale: "Pauli proposed the neutrino specifically so energy, momentum, and lepton number are strictly conserved in every single decay.",
      },
    ],
    workedNote:
      "A two-body decay produces monoenergetic particles (like α); a continuous β⁻ spectrum requires a three-body decay sharing energy with an electron antineutrino.",
  },
  {
    slug: "nuc-levels-gamma-no-az-change",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "alpha",
      parentLabel: "Am-241",
      daughterLabel: "Np-237",
      parentEnergyMeV: 5.64,
      excited2MeV: 0.16,
      excited1MeV: 0.06,
    },
    targetQuantityKey: "gammaNuclideAnchor",
    stem: "When an excited daughter nucleus de-excites via the vertical gamma transitions shown on the right of the decay scheme, how do its proton number Z and nucleon number A change?",
    correctPrefix: "During the vertical transition, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Proton number Z decreases by 1 and nucleon number A stays constant because a proton converts into a neutron.",
        rationale: "Describes beta-plus decay or electron capture, not gamma de-excitation.",
      },
      {
        text: "Both proton number Z and nucleon number A decrease by 2 as a neutral pair of nucleons leaves the nucleus.",
        rationale: "Gamma rays are massless, uncharged electromagnetic photons carrying energy only.",
      },
      {
        text: "Nucleon number A decreases by 1 because the emitted gamma photon removes one atomic mass unit of energy.",
        rationale: "Nuclear mass decreases slightly by ΔE/c², but the integer count of protons and neutrons does not change.",
      },
    ],
    workedNote:
      "Gamma photons carry zero charge and zero baryon number, so the nuclide remains the same isotope with lower internal energy.",
  },

  /* --- Plugin 5: al-cg-radial-field-potential-graphs (4 qual MCQs) --- */
  {
    slug: "rad-field-area-meaning",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 8.0,
      r2: 12.0,
      testValue: 500,
    },
    targetQuantityKey: "areaUnderFieldAnchor",
    stem: "The left-hand graph plots radial gravitational field strength g against distance r from a planet's centre, with a shaded strip between r₁ and r₂. What physical quantity is represented by the shaded area?",
    correctPrefix: "From g = −ΔV/Δr, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The shaded area equals the gravitational force acting on a 1 kg mass averaged between r₁ and r₂.",
        rationale: "Force per kilogram is g itself (the y-value), not the area g × Δr (which has units J kg⁻¹).",
      },
      {
        text: "The shaded area equals the orbital speed squared needed for a circular orbit at radius r₂.",
        rationale: "Area ∫g dr = GM(1/r₁ − 1/r₂) is the potential difference ΔV, not v² = GM/r₂.",
      },
      {
        text: "The shaded area equals the change in gravitational field strength Δg between the two radii.",
        rationale: "The change in g is read vertically from the y-axis; the area gives ΔV.",
      },
    ],
    workedNote:
      "Units check: (N kg⁻¹) × m = J kg⁻¹, confirming that area under g–r equals the change in gravitational potential ΔV.",
  },
  {
    slug: "rad-field-gradient-meaning",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.3",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "electric-positive",
      sourceStrength: 18000,
      rSurface: 0.1,
      r1: 0.2,
      r2: 0.4,
      testValue: 2.5,
    },
    targetQuantityKey: "potentialGradientAnchor",
    stem: "The right-hand graph shows electric potential V against radial distance r outside a positively charged conducting sphere. How is the electric field strength E determined from this curve?",
    correctPrefix: "Relating the two graphs, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Electric field strength equals the area enclosed beneath the potential versus distance curve from the sphere surface to r.",
        rationale: "Reverses differentiation and integration: area under E–r gives ΔV, whereas gradient of V–r gives E.",
      },
      {
        text: "Electric field strength equals the ratio V/r at every point along a radial field curve.",
        rationale: "Although V/r happens to match kQ/r² for a single isolated point charge, the general physical relation from any V–r graph is the tangent gradient −ΔV/Δr.",
      },
      {
        text: "Electric field strength equals the reciprocal of the tangent gradient, −Δr/ΔV.",
        rationale: "Units of Δr/ΔV are m V⁻¹, the inverse of field strength V m⁻¹.",
      },
    ],
    workedNote:
      "Because E = −ΔV/Δr (magnitude ΔV/Δr on the AQA Data Sheet), the steepness of the V–r curve gives field strength directly.",
  },
  {
    slug: "rad-field-grav-vs-elec-sign",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    extraSubtopic: "3.7.3",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 4.28e13,
      rSurface: 3.4,
      r1: 4.0,
      r2: 7.0,
      testValue: 300,
    },
    targetQuantityKey: "signComparisonAnchor",
    stem: "Comparing the V–r graph outside a planet with the V–r graph outside a positively charged isolated sphere, why do the two curves lie on opposite sides of the horizontal V = 0 axis?",
    correctPrefix: "Using the zero-at-infinity convention, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Gravitational potential is positive near a planet because work is released as a mass is lifted away to infinity.",
        rationale: "External work must be done ON a mass to lift it against attractive gravity to infinity (V = 0), so V must be negative everywhere finite.",
      },
      {
        text: "Electric potential around a positive charge is negative because a positive test charge is attracted inward toward the source.",
        rationale: "Like positive charges repel, so work is done pushing a positive test charge inward from infinity, making V positive.",
      },
      {
        text: "Both potentials are actually positive, but gravitational potential is plotted downward solely to prevent the curves overlapping.",
        rationale: "The negative sign of V = −GM/r is physically essential, not an arbitrary plotting choice.",
      },
    ],
    workedNote:
      "At infinity V = 0: gravity is always attractive (V < 0), while a positive source repels a positive test charge (V > 0).",
  },
  {
    slug: "rad-field-trapezium-overestimate",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 8.0,
      r2: 14.0,
      testValue: 400,
    },
    targetQuantityKey: "trapeziumOverestimateAnchor",
    stem: "A student estimates the shaded area under the radial g–r graph between r₁ and r₂ using a single trapezium joining (r₁, g₁) and (r₂, g₂) as indicated by the dashed chord. How does this estimate compare with the exact value of |ΔV|?",
    correctPrefix: "Because g is proportional to 1/r², ",
    correctSuffix: ".",
    distractors: [
      {
        text: "A single trapezium gives the exact value of ΔV because the inverse-square curvature cancels symmetrically about the midpoint.",
        rationale: "Only a linear function has exact single-trapezium area; 1/r² is strictly convex upward.",
      },
      {
        text: "A single trapezium underestimates ΔV because the curve bows upward above the straight chord joining its endpoints.",
        rationale: "An inverse-square decay curve bows downward below the straight chord, so the chord encloses extra area above the curve.",
      },
      {
        text: "A single trapezium can only estimate Δg and cannot be improved by subdividing into narrower strips.",
        rationale: "Using narrower trapezium strips or counting fine grid squares converges closely to exact |ΔV|.",
      },
    ],
    workedNote:
      "Since d²g/dr² = 6GM/r⁴ > 0, the g–r curve is concave up, placing any straight chord slightly above the true curve.",
  },

  /* --- Plugin 6: al-cg-shm-time-domain-graphs (4 qual MCQs) --- */
  {
    slug: "shm-phase-v-x",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 40,
      periodS: 0.8,
      massKg: 0.25,
      queryTimeS: 0.15,
    },
    targetQuantityKey: "phaseVelocityAnchor",
    stem: "The three stacked graphs display displacement x, velocity v, and acceleration a against time t for an undamped oscillator starting from +A at t = 0. What is the phase relationship between v and x?",
    correctPrefix: "Comparing the top two sinusoidal curves, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Velocity is always in phase with displacement so speed reaches its maximum at the amplitude extremes ±A.",
        rationale: "At x = ±A the oscillator momentarily stops (v = 0); maximum speed occurs at x = 0.",
      },
      {
        text: "Velocity is in antiphase with displacement with a phase difference of pi radians.",
        rationale: "Acceleration (not velocity) is in antiphase (π rad) with displacement.",
      },
      {
        text: "Velocity oscillates at twice the frequency of displacement so its phase difference changes continuously.",
        rationale: "x, v, and a all share the exact same oscillation frequency f; only E_k and E_p oscillate at 2f.",
      },
    ],
    workedNote:
      "For x = A cos(ωt), v = −ωA sin(ωt) = ωA cos(ωt + π/2), so velocity leads displacement by π/2 rad (a quarter period).",
  },
  {
    slug: "shm-phase-a-x",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 35,
      periodS: 1.0,
      massKg: 0.3,
      queryTimeS: 0.2,
    },
    targetQuantityKey: "phaseAccelAnchor",
    stem: "Inspecting the top (x–t) and bottom (a–t) traces for undamped simple harmonic motion, how does acceleration vary in phase relative to displacement?",
    correctPrefix: "Directly from the defining SHM law, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Acceleration is in phase with displacement so maximum positive acceleration occurs at x = +A.",
        rationale: "A restoring force always points back toward equilibrium, so at x = +A acceleration is maximum negative (−ω²A).",
      },
      {
        text: "Acceleration lags displacement by pi/2 radians so acceleration is maximum as the mass crosses equilibrium.",
        rationale: "At equilibrium x = 0, restoring force and acceleration are instantaneously zero.",
      },
      {
        text: "Acceleration stays constant in magnitude between −A and +A and flips sign instantaneously at equilibrium.",
        rationale: "Acceleration varies smoothly and sinusoidally in direct proportion to −x.",
      },
    ],
    workedNote:
      "Because a = −ω²x = −ω²A cos(ωt) = ω²A cos(ωt + π), acceleration and displacement are exactly π rad out of phase.",
  },
  {
    slug: "shm-gradient-link",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 50,
      periodS: 1.2,
      massKg: 0.4,
      queryTimeS: 0.25,
    },
    targetQuantityKey: "gradientLinkAnchor",
    stem: "How are the shapes of the x–t, v–t, and a–t graphs mathematically connected across each quarter-period T/4?",
    correctPrefix: "At every instant during the oscillation, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Displacement equals the gradient of the velocity-time graph and velocity equals the gradient of the acceleration-time graph.",
        rationale: "Reverses the derivative/area relationship: area under v–t gives Δx, whereas gradient of x–t gives v.",
      },
      {
        text: "Acceleration equals the gradient of the displacement-time graph whenever the oscillator crosses equilibrium.",
        rationale: "The gradient of x–t is velocity v (maximum at x = 0), where acceleration is zero.",
      },
      {
        text: "All three graphs have zero gradient at the same instants t = 0, T/2, and T.",
        rationale: "At t = 0, x–t and a–t have zero gradient, while v–t has its steepest negative gradient (−a_max).",
      },
    ],
    workedNote:
      "Steepest negative slope on x–t at t = T/4 matches the negative trough of v–t; zero slope on v–t at t = T/4 matches a = 0.",
  },
  {
    slug: "shm-energy-time-period",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "energy-time",
      amplitudeMm: 30,
      periodS: 1.2,
      massKg: 0.4,
      queryTimeS: 0.2,
    },
    targetQuantityKey: "energyTimePeriodAnchor",
    stem: "The graph plots kinetic energy Eₖ, potential energy Eₚ, and total mechanical energy Eₜₒₜ against time t over one full oscillation period T of an undamped oscillator. Which description of the energy–time curves is correct?",
    correctPrefix: "As energy exchanges continuously without damping, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Kinetic energy and potential energy each complete exactly one cycle in period T and become negative during the return half-cycle.",
        rationale: "Energies depend on v² and x², so they are always non-negative and reach maxima twice per oscillation.",
      },
      {
        text: "Total mechanical energy oscillates sinusoidally at frequency f while Eₖ and Eₚ remain constant.",
        rationale: "Without damping, total energy E_tot = E_k + E_p is strictly constant.",
      },
      {
        text: "Kinetic energy and potential energy reach their maxima simultaneously at t = T/4 and t = 3T/4.",
        rationale: "When E_k peaks at equilibrium (T/4, 3T/4), E_p is instantaneously zero.",
      },
    ],
    workedNote:
      "Since cos²(ωt) = ½(1 + cos 2ωt) and sin²(ωt) = ½(1 − cos 2ωt), both energy curves oscillate at frequency 2f with period T/2.",
  },

  /* --- Plugin 7: al-cg-white-light-interference-grating (5 qual MCQs) --- */
  {
    slug: "white-slit-central-white",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.4,
      screenDistanceM: 2.0,
      violetNm: 420,
      redNm: 680,
      gratingLinesPerMm: 300,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    targetQuantityKey: "whiteCentralFringeAnchor",
    stem: "Monochromatic laser light in Young's double-slit apparatus is replaced by a white-light source as shown. Why is the central (n = 0) fringe pure white?",
    correctPrefix: "At the central axis of symmetry, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The central fringe is white because white light does not diffract until it reaches the first-order angle.",
        rationale: "All wavelengths diffract through both slits; it is zero path difference that brings all colours into constructive overlap at the centre.",
      },
      {
        text: "The central fringe is white because red and violet wavelengths undergo destructive interference there, leaving yellow light.",
        rationale: "Zero path difference produces constructive interference for every visible wavelength simultaneously.",
      },
      {
        text: "The central fringe is white because the slit separation s equals the average wavelength of visible white light.",
        rationale: "Slit separation s (~0.4 mm) is nearly a thousand times larger than visible wavelengths.",
      },
    ],
    workedNote:
      "At the exact centre of the screen Δl = 0 for every wavelength λ, so all colours superpose constructively to form a bright white fringe.",
  },
  {
    slug: "white-slit-violet-inner-red-outer",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.45,
      screenDistanceM: 2.2,
      violetNm: 410,
      redNm: 670,
      gratingLinesPerMm: 300,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    targetQuantityKey: "whiteSpectrumOrderAnchor",
    stem: "How do the colours appear in the first-order fringes on either side of the central white maximum in a white-light Young's double-slit experiment?",
    correctPrefix: "Away from the centre, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Outer fringes show red on the inner edge and violet on the outer edge because violet has a higher frequency and bends more.",
        rationale: "Diffraction/interference angle increases with *wavelength* (w = λD/s), not frequency, so red lies further from the centre.",
      },
      {
        text: "Every outer fringe remains pure white because all colours share the same speed in air.",
        rationale: "Equal speed in air does not make wavelengths equal; longer wavelengths have larger fringe spacing w.",
      },
      {
        text: "Only violet and red lines appear with complete darkness between them because intermediate colours cancel out.",
        rationale: "White light contains a continuous visible spectrum, producing a continuous rainbow across each outer fringe before higher orders overlap.",
      },
    ],
    workedNote:
      "From w = λD/s, shorter-wavelength violet has the smallest fringe separation (inner edge) and longer-wavelength red has the widest (outer edge).",
  },
  {
    slug: "single-slit-white-light",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.35,
      screenDistanceM: 1.8,
      violetNm: 400,
      redNm: 690,
      gratingLinesPerMm: 400,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    targetQuantityKey: "singleSlitWhiteAnchor",
    stem: "One slit is covered so that white light now illuminates a single narrow slit. Which description matches the resulting single-slit white-light diffraction pattern on the screen?",
    correctPrefix: "Compared with double-slit fringes, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "A single slit produces equally wide, equally bright white fringes across the entire screen with no colour separation.",
        rationale: "Single-slit diffraction has a central maximum twice as wide as outer maxima, rapidly dropping intensity, and coloured outer fringes.",
      },
      {
        text: "A single slit eliminates all diffraction so only a sharp white geometric shadow of the slit appears.",
        rationale: "A narrow slit produces a broad diffraction envelope with coloured outer fringes.",
      },
      {
        text: "A single slit makes the central fringe dark while the first-order fringes are twice as wide and brightest.",
        rationale: "The central maximum is always the brightest and widest feature of a single-slit pattern.",
      },
    ],
    workedNote:
      "Single-slit diffraction features a central white maximum twice the width of secondary maxima, bordered by rapidly fading coloured spectra.",
  },
  {
    slug: "two-source-sound-coherence",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "two-source-sound",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 410,
      redNm: 650,
      gratingLinesPerMm: 400,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    targetQuantityKey: "twoSourceCoherenceAnchor",
    stem: "Two identical loudspeakers S₁ and S₂ are connected in parallel to a single signal generator in an open hall. Why does a listener walking parallel to the line S₁S₂ hear alternating loud and quiet positions?",
    correctPrefix: "Because of superposition from a shared source, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Sound waves are longitudinal, so they only interfere constructively when the two speakers emit different frequencies.",
        rationale: "Stable interference fringes require identical frequency and constant phase relationship (coherence).",
      },
      {
        text: "Quiet positions occur wherever the path difference equals an integer multiple of the wavelength n lambda.",
        rationale: "Path difference nλ gives constructive interference (loud maximum); (n + 0.5)λ gives destructive interference (quiet minimum).",
      },
      {
        text: "Two separate battery-powered oscillators set to slightly different frequencies produce sharper stationary maxima.",
        rationale: "Independent oscillators drift in phase and are incoherent, washing out a stationary interference pattern.",
      },
    ],
    workedNote:
      "Driving both speakers from one generator guarantees coherence, so path difference Δl = |S₂P − S₁P| directly sets maxima (nλ) and minima ((n + 0.5)λ).",
  },
  {
    slug: "grating-spectroscopy-advantage",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 400,
      redNm: 660,
      gratingLinesPerMm: 500,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    },
    targetQuantityKey: "gratingSpectroscopyAnchor",
    stem: "Why do astronomers and analytical chemists use a transmission diffraction grating rather than a Young's double slit to measure atomic spectral wavelengths?",
    correctPrefix: "Because thousands of narrow slits superpose simultaneously, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Diffraction gratings require no coherent light and display only a single zero-order white image.",
        rationale: "Spectral analysis relies specifically on the dispersed higher-order maxima n = 1, 2, ... where d sin θ = nλ.",
      },
      {
        text: "Diffraction gratings reduce the angular separation between red and violet so the whole spectrum fits into a 1° camera aperture.",
        rationale: "Grating spacing d is tiny, giving much larger angular dispersion θ and lower percentage uncertainty in θ.",
      },
      {
        text: "Double slits cannot diffract visible wavelengths shorter than 550 nm.",
        rationale: "Double slits diffract all visible wavelengths, but their broad, dim fringes yield poorer wavelength resolution.",
      },
    ],
    workedNote:
      "Many slits produce intense, razor-sharp maxima at large diffraction angles θ, minimizing measurement uncertainty in λ.",
  },

  /* --- Plugin 8: al-cg-stationary-wave-superposition (5 qual MCQs) --- */
  {
    slug: "stat-wave-formation-conditions",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 40,
      amplitudeCm: 2.5,
      nodeCountSpan: 3,
      waveSpeedMPerS: 80,
    },
    targetQuantityKey: "superpositionFormationAnchor",
    stem: "The three snapshots show two progressive waves combining along a stretched string. Which exact condition is required to form a stationary wave with permanent zero-displacement nodes?",
    correctPrefix: "To establish a stationary wave pattern, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Two progressive waves of different frequencies travel in the same direction with unequal amplitudes.",
        rationale: "Waves travelling in the same direction with different frequencies produce moving beats, not fixed nodes.",
      },
      {
        text: "A single progressive wave slows down continuously until its speed reaches zero at fixed positions.",
        rationale: "The wave speed v on the string stays constant; nodes arise from continuous destructive superposition of two opposite waves.",
      },
      {
        text: "Two progressive waves of identical speed travel in the same direction with a fixed phase difference of pi/2 radians.",
        rationale: "Superposing two same-direction waves simply produces another progressive wave.",
      },
    ],
    workedNote:
      "Opposite travel directions with matching frequency, wavelength, and amplitude keep nodes locked in fixed spatial positions.",
  },
  {
    slug: "stat-wave-quarter-period-flat",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 36,
      amplitudeCm: 2.0,
      nodeCountSpan: 3,
      waveSpeedMPerS: 72,
    },
    targetQuantityKey: "quarterPeriodFlatAnchor",
    stem: "Inspect the middle snapshot at t = T/4 in the superposition diagram. Why is the resultant stationary wave momentarily a completely flat horizontal line?",
    correctPrefix: "From the principle of superposition, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "At t = T/4 both progressive waves momentarily stop oscillating and lose all their mechanical energy to the supports.",
        rationale: "At t = T/4 the antinode particles have maximum transverse speed, storing the wave's full energy as kinetic energy.",
      },
      {
        text: "At t = T/4 every point along the string becomes a permanent node for the rest of the oscillation.",
        rationale: "One quarter-period later (t = T/2) the antinodes reach maximum opposite displacement.",
      },
      {
        text: "At t = T/4 the two opposite progressive waves arrive in phase everywhere, doubling the displacement to zero.",
        rationale: "In-phase arrival doubles the amplitude (t = 0 and t = T/2); cancellation at t = T/4 occurs because they are in antiphase.",
      },
    ],
    workedNote:
      "During T/4 each opposite progressive wave shifts by λ/4 in opposite directions, bringing their crests directly over each other's troughs.",
  },
  {
    slug: "stat-wave-phase-between-nodes",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 44,
      amplitudeCm: 3.0,
      nodeCountSpan: 3,
      waveSpeedMPerS: 88,
    },
    targetQuantityKey: "phaseStationaryAnchor",
    stem: "How does the phase of oscillation vary along a stationary wave vibrating in its third harmonic compared with a progressive wave?",
    correctPrefix: "In contrast to a progressive wave's continuous phase lag, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Phase changes smoothly by 2 pi radians over every wavelength between adjacent nodes along a stationary wave.",
        rationale: "Continuous spatial phase progression describes a progressive wave, not a stationary wave.",
      },
      {
        text: "All points along the entire string oscillate completely in phase regardless of how many nodes lie between them.",
        rationale: "Adjacent loops move in opposite vertical directions, giving a phase difference of π radians across every node.",
      },
      {
        text: "Points in the same loop between two nodes differ in phase by pi/2 radians.",
        rationale: "All points within one internodal loop reach maximum displacement and zero simultaneously (phase difference 0).",
      },
    ],
    workedNote:
      "Points within one loop have phase difference 0; points separated by an odd number of nodes have phase difference π rad.",
  },
  {
    slug: "stat-wave-no-net-energy",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 48,
      amplitudeCm: 2.5,
      nodeCountSpan: 3,
      waveSpeedMPerS: 96,
    },
    targetQuantityKey: "noNetEnergyTransferAnchor",
    stem: "Which statement accurately contrasts energy transfer in a stationary wave vibrating in its first harmonic against a progressive wave of the same frequency?",
    correctPrefix: "Considering energy flow along the medium, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "A stationary wave transfers energy at twice the wave speed because two progressive waves carry energy together.",
        rationale: "The two opposite progressive waves carry equal energy fluxes in opposite directions, giving zero net energy transfer.",
      },
      {
        text: "A stationary wave has zero kinetic and potential energy at every instant because the wave profile does not advance.",
        rationale: "Energy oscillates continuously between kinetic and potential forms within each loop.",
      },
      {
        text: "Every point along a stationary wave oscillates with the same maximum amplitude as a progressive wave.",
        rationale: "Amplitude varies continuously from zero at nodes to maximum at antinodes in a stationary wave.",
      },
    ],
    workedNote:
      "Zero net energy propagation and spatially varying amplitude (0 at nodes, max at antinodes) are core hallmarks of stationary waves.",
  },
  {
    slug: "stat-wave-microwave-reflector",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "microwave-reflector",
      wavelengthCm: 2.8,
      amplitudeCm: 1.0,
      nodeCountSpan: 5,
      waveSpeedMPerS: 3.0e8,
    },
    targetQuantityKey: "microwaveSetupAnchor",
    stem: "In the laboratory microwave apparatus shown, a transmitter directs plane-polarised microwaves toward a flat metal sheet while a probe detector slides along a metre rule between them. Why does the probe meter reading rise and fall periodically?",
    correctPrefix: "Along the axis between transmitter and sheet, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Adjacent minima detected by the probe are separated by one full wavelength because reflection doubles the frequency.",
        rationale: "Reflection preserves frequency and wavelength, and adjacent nodes (minima) are always separated by λ/2.",
      },
      {
        text: "The metal plate absorbs all incident microwaves so the maxima arise purely from diffraction around the transmitter horn.",
        rationale: "A conducting metal plate reflects microwaves efficiently to create the returning opposite-travelling wave.",
      },
      {
        text: "The meter reading drops to zero at every position whenever the probe moves closer to the reflector because microwaves are longitudinal.",
        rationale: "Microwaves are transverse electromagnetic waves; minima occur specifically at fixed nodal planes spaced by λ/2.",
      },
    ],
    workedNote:
      "Measuring the distance across k consecutive minima (k × λ/2) cuts percentage uncertainty when finding microwave wavelength λ.",
  },

  /* --- Plugin 9: al-cg-cyclotron-cro-mains (4 qual MCQs) --- */
  {
    slug: "tesla-definition",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.2,
      deeRadiusM: 0.45,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 40,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "teslaDefinitionAnchor",
    stem: "Which statement gives the formal AQA Physics definition of the SI unit of magnetic flux density, the tesla (T)?",
    correctPrefix: "From F = BIl, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "One tesla is the magnetic flux density that exerts a force of one newton on a one-metre wire carrying one ampere parallel to the magnetic field.",
        rationale: "A current parallel to B experiences zero magnetic force; the wire must be perpendicular to the field.",
      },
      {
        text: "One tesla is the total magnetic flux passing through one square metre when a coil rotates at one radian per second.",
        rationale: "Confuses magnetic flux density (T = Wb m⁻²) with Faraday's law of induction.",
      },
      {
        text: "One tesla is the force per unit charge acting on a stationary one-coulomb charge placed inside a uniform magnetic field.",
        rationale: "Magnetic fields exert zero force on stationary charges (F = BQv = 0 when v = 0).",
      },
    ],
    workedNote:
      "Setting F = 1 N, I = 1 A, and l = 1 m perpendicular to B in F = BIl yields B = 1 N A⁻¹ m⁻¹ = 1 T.",
  },
  {
    slug: "cyclotron-dees-operation",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.4,
      deeRadiusM: 0.5,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 50,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "cyclotronDeesAnchor",
    stem: "The diagram shows a proton cyclotron with two hollow metal D-shaped electrodes (dees) in a uniform perpendicular magnetic field. What are the distinct roles of the magnetic field and the electric field?",
    correctPrefix: "During acceleration, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The uniform magnetic field does work on the protons inside the dees to increase their speed while the electric field bends them into semicircles.",
        rationale: "Magnetic force is always perpendicular to velocity and does zero work; only the electric field across the gap increases kinetic energy.",
      },
      {
        text: "A steady direct voltage between the dees accelerates the protons continuously around every circular turn inside the hollow metal.",
        rationale: "Inside a hollow metal conductor E = 0, and a steady DC voltage would decelerate ions on every alternate crossing.",
      },
      {
        text: "The magnetic field reverses direction every half-turn so that ions spiral outward at constant radius.",
        rationale: "The magnetic field stays constant while the electric p.d. across the gap alternates; radius grows with speed.",
      },
    ],
    workedNote:
      "Inside the shielded metal dees, B provides centripetal force without changing speed; across the gap, the alternating electric field does work qV.",
  },
  {
    slug: "cyclotron-constant-frequency",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.1,
      deeRadiusM: 0.42,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 35,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "cyclotronConstantFreqAnchor",
    stem: "As protons gain kinetic energy and spiral into wider semicircles inside a non-relativistic cyclotron, why does the alternating RF supply frequency NOT need to be increased?",
    correctPrefix: "From r = mv/(BQ) and t = πr/v, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "The magnetic flux density automatically weakens near the outer rim to hold the semicircular path length constant.",
        rationale: "B is uniform across the dees, and path length πr increases linearly with speed.",
      },
      {
        text: "Protons travel at the same speed inside every semicircle while gaining potential energy instead of kinetic energy.",
        rationale: "Protons gain kinetic energy across every gap crossing, increasing both v and r in lockstep.",
      },
      {
        text: "The half-period is proportional to speed squared, which cancels the widening gap between the dees.",
        rationale: "t_half = πm/(BQ) is strictly independent of both v and r in the non-relativistic regime.",
      },
    ],
    workedNote:
      "Since r = mv/(BQ), the time for a semicircle πr/v = πm/(BQ) cancels v, so a fixed RF frequency f = BQ/(2πm) maintains exact synchronisation.",
  },
  {
    slug: "cro-dc-voltmeter-trace",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-dc",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 2.5,
      croDcShiftDiv: 2.8,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "croDcVoltmeterAnchor",
    stem: "A cathode-ray oscilloscope is calibrated so the horizontal trace sits on the central 0 V line with zero input. How does the screen display a steady DC cell voltage when used as a voltmeter?",
    correctPrefix: "In DC voltmeter mode, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "A steady DC voltage produces a sinusoidal trace whose peak-to-peak height equals the cell emf divided by the time-base setting.",
        rationale: "DC voltage is constant in time (flat horizontal line), and vertical deflection depends on Y-gain, not time-base.",
      },
      {
        text: "Switching the time-base off turns a steady DC voltage into a vertical line spanning both above and below the 0 V axis.",
        rationale: "With time-base off, a steady DC input shows a single stationary bright dot displaced vertically from the centre.",
      },
      {
        text: "Increasing the time-base setting from 5 ms div⁻¹ to 10 ms div⁻¹ halves the vertical displacement of the DC trace.",
        rationale: "Time-base controls horizontal sweep speed only and does not affect vertical voltage deflection.",
      },
    ],
    workedNote:
      "Multiply the vertical shift (in divisions) from the 0 V line by the Y-gain (V div⁻¹) to read the steady DC potential difference.",
  },

  /* --- Plugin 10: al-cg-molar-decay-c14-critical-mass (4 qual MCQs) --- */
  {
    slug: "decay-random-probability",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 2.4,
      molarMassGPerMol: 60,
      halfLifeSeconds: 1.66e8,
      c14LivingCpm: 16.0,
      c14SampleCpm: 6.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    targetQuantityKey: "randomProbabilityAnchor",
    stem: "What is the statistical meaning of the decay constant λ in radioactive decay, and how does it reflect the spontaneous and random nature of nuclear decay?",
    correctPrefix: "At the single-nucleus level, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "A nucleus that has survived for three half-lives becomes progressively more likely to decay in the next second than a newly formed nucleus.",
        rationale: "Radioactive nuclei have no 'memory' of age; their decay probability per second λ remains strictly constant.",
      },
      {
        text: "Heating or chemically oxidising a radioactive sample increases its decay constant λ by raising nuclear kinetic energy.",
        rationale: "Spontaneous decay is unaffected by temperature, pressure, or chemical bonding.",
      },
      {
        text: "The decay constant λ gives the exact time at which a particular chosen nucleus will emit an alpha or beta particle.",
        rationale: "Decay is random; it is impossible to predict when any specific individual nucleus will decay.",
      },
    ],
    workedNote:
      "λ is the constant probability per unit time of decay for any undecayed nucleus, leading to expected rate A = λN for large N.",
  },
  {
    slug: "c14-dating-assumptions",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "c14-dating",
      sampleMassMg: 5.0,
      molarMassGPerMol: 14,
      halfLifeSeconds: 1.81e11,
      c14LivingCpm: 15.6,
      c14SampleCpm: 5.2,
      c14HalfLifeYr: 5730,
      probWindowS: 60,
    },
    targetQuantityKey: "c14AssumptionAnchor",
    stem: "Archaeologists use the carbon-14 decay curve shown (T₁/₂ = 5730 yr) to date ancient wooden artefacts. Which statement correctly identifies a key assumption and the upper age limitation of radiocarbon dating?",
    correctPrefix: "When interpreting a radiocarbon age, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Radiocarbon dating works accurately on billion-year-old granite rocks because carbon-14 is locked inside silicate crystals.",
        rationale: "Radiocarbon dating applies only to once-living organic matter younger than ~50 000–60 000 years.",
      },
      {
        text: "Carbon-14 continues to be absorbed at the same rate after the tree dies, so the ratio of C-14 to C-12 stays constant.",
        rationale: "Carbon uptake stops at death, which is why the C-14 activity subsequently decays exponentially.",
      },
      {
        text: "Radiocarbon dating fails for samples younger than 10 000 years because the activity is too high for GM detectors.",
        rationale: "Living carbon activity is tiny (~15 counts min⁻¹ per gram); the problem occurs in *very old* samples where activity blends into background.",
      },
    ],
    workedNote:
      "After ~10 half-lives (~57 000 yr), activity falls below 0.1% of A₀, becoming indistinguishable from background fluctuations.",
  },
  {
    slug: "u235-critical-mass-definition",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "critical-mass",
      sampleMassMg: 100,
      molarMassGPerMol: 235,
      halfLifeSeconds: 2.22e16,
      c14LivingCpm: 16.0,
      c14SampleCpm: 8.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    targetQuantityKey: "criticalMassAnchor",
    stem: "In nuclear fission physics, what is meant by the critical mass of a fissile isotope such as uranium-235?",
    correctPrefix: "Referring to the chain-reaction diagram, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Critical mass is the maximum mass of moderator water that can surround a fuel rod without stopping thermal neutrons.",
        rationale: "Critical mass refers to the fissile fuel itself, not the moderator.",
      },
      {
        text: "Critical mass is the mass defect lost when one mole of uranium-235 undergoes complete induced fission.",
        rationale: "Confuses critical mass for sustaining a chain reaction with nuclear mass defect Δm.",
      },
      {
        text: "Critical mass is the minimum mass of control-rod boron needed to shut down a thermal reactor immediately.",
        rationale: "Control rods absorb neutrons to regulate or halt the reaction; critical mass is the minimum fissile fuel mass needed to sustain it.",
      },
    ],
    workedNote:
      "At critical mass, neutron production balances neutron loss via escape and non-fission capture so the fission rate stays steady.",
  },
  {
    slug: "u235-surface-volume-neutron-escape",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "critical-mass",
      sampleMassMg: 80,
      molarMassGPerMol: 235,
      halfLifeSeconds: 2.22e16,
      c14LivingCpm: 16.0,
      c14SampleCpm: 8.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    targetQuantityKey: "surfaceVolumeCriticalAnchor",
    stem: "Why can a small sphere of pure uranium-235 NOT sustain a nuclear chain reaction even though each induced fission releases two or three neutrons?",
    correctPrefix: "Geometrically, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Small spheres of uranium-235 cannot undergo induced fission because their binding energy per nucleon exceeds iron-56.",
        rationale: "Binding energy per nucleon is an intrinsic nuclear property independent of sample size.",
      },
      {
        text: "Small spheres have a lower surface-area-to-volume ratio, trapping neutrons inside so they decay before striking nuclei.",
        rationale: "Surface-area-to-volume ratio scales as 3/r, which is *larger* for smaller spheres.",
      },
      {
        text: "Fission neutrons are attracted back to the centre by gravity only when the fuel mass exceeds critical mass.",
        rationale: "Gravity has negligible effect on fission neutrons; neutron mean free path versus sphere radius governs escape.",
      },
    ],
    workedNote:
      "Because S/V = 3/r increases as radius r shrinks, a sub-critical piece loses too high a fraction of neutrons across its outer surface.",
  },

  /* --- Plugin 11: al-cg-curved-tangent-quadratic-recoil (4 qual MCQs) --- */
  {
    slug: "mech-tangent-vs-chord",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "curved-tangent",
      vTerminalMPerS: 32,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 18,
      launchAngleDeg: 35,
      cliffHeightM: 25,
      weightN: 120,
      angleLeftDeg: 40,
      angleRightDeg: 50,
      mass1Kg: 1.2,
      mass2Kg: 3.0,
      speed1MPerS: 2.5,
    },
    targetQuantityKey: "tangentGradientAnchor",
    stem: "A skydiver accelerates downward with increasing air drag, producing the curved velocity–time graph shown. How is the skydiver's instantaneous acceleration at t = 2.0 s determined from the graph?",
    correctPrefix: "For non-uniform acceleration, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Instantaneous acceleration equals the velocity at t = 2.0 s divided by 2.0 s, which gives the chord from the origin.",
        rationale: "v/t gives the *average* acceleration over [0, 2.0 s], which overestimates the instantaneous acceleration on a concave-down v–t curve.",
      },
      {
        text: "Instantaneous acceleration equals the area shaded beneath the curve from t = 0 to t = 2.0 s.",
        rationale: "Area under a velocity–time graph represents displacement, not acceleration.",
      },
      {
        text: "Instantaneous acceleration remains constant at 9.81 m s⁻² until the curve becomes completely horizontal at terminal velocity.",
        rationale: "Drag rises immediately with speed, causing acceleration to fall continuously from 9.81 m s⁻² toward zero.",
      },
    ],
    workedNote:
      "On any curved v–t graph, instantaneous acceleration a = Δv/Δt is found by drawing a long tangent at the chosen instant and measuring its gradient.",
  },
  {
    slug: "mech-air-resistance-trajectory",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "quadratic-projectile",
      vTerminalMPerS: 30,
      tauS: 5.0,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 20,
      launchAngleDeg: 30,
      cliffHeightM: 35,
      weightN: 150,
      angleLeftDeg: 35,
      angleRightDeg: 55,
      mass1Kg: 0.8,
      mass2Kg: 2.4,
      speed1MPerS: 3.0,
    },
    targetQuantityKey: "airResistanceTrajectoryAnchor",
    stem: "The diagram contrasts the path of a projectile launched from a cliff in vacuum (solid blue) with its actual path in air (dashed red). How does air resistance alter the projectile's trajectory?",
    correctPrefix: "Comparing the two curves, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Air resistance decreases the horizontal range only, leaving maximum height and the symmetric parabolic shape unchanged.",
        rationale: "Air drag has both horizontal and vertical components, reducing maximum height and breaking symmetry.",
      },
      {
        text: "Air resistance makes the downward descent shallower than the ascent because horizontal speed increases while falling.",
        rationale: "Drag continuously reduces horizontal velocity throughout flight, making the final descent noticeably steeper than the ascent.",
      },
      {
        text: "Air resistance increases the peak height because upward drag adds lift during the rising phase.",
        rationale: "Drag opposes upward motion during ascent, acting downward alongside weight to reduce peak height.",
      },
    ],
    workedNote:
      "Because drag opposes velocity throughout flight, both peak height and range fall, and horizontal slowdown steepens the descent.",
  },
  {
    slug: "mech-closed-force-triangle",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "force-triangle",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.5,
      mass2Kg: 4.5,
      speed1MPerS: 2.4,
    },
    targetQuantityKey: "closedTriangleAnchor",
    stem: "A heavy lantern hangs at rest from two angled cables as shown on the left, alongside a vector diagram of weight W and cable tensions T₁ and T₂. What geometric condition guarantees translational equilibrium?",
    correctPrefix: "Using a scale vector drawing, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "All three force arrows must point outward from the same vertex and have equal magnitudes.",
        rationale: "Equilibrium requires a *closed head-to-tail* loop (vector sum = 0); magnitudes need not be equal unless all angles are 120°.",
      },
      {
        text: "The scalar sum T₁ + T₂ must always equal the weight W regardless of the cable angles.",
        rationale: "Only the vertical components sum to W (T₁ sin α₁ + T₂ sin α₂ = W); T₁ + T₂ exceeds W for angled cables.",
      },
      {
        text: "Two forces must meet tail-to-tail while the third force points opposite to the sum of the first two with double the length.",
        rationale: "To cancel the resultant of two forces, the third force must have equal magnitude and opposite direction, closing the triangle head-to-tail.",
      },
    ],
    workedNote:
      "Placing W, T₂, and T₁ head-to-tail in a closed loop geometrically enforces ΣF_x = 0 and ΣF_y = 0 simultaneously.",
  },
  {
    slug: "mech-recoil-ke-split",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "recoil-explosion",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.2,
      mass2Kg: 3.6,
      speed1MPerS: 3.0,
    },
    targetQuantityKey: "recoilKeSplitAnchor",
    stem: "Two stationary dynamics trolleys of unequal mass (m₁ < m₂) are pushed apart by a compressed internal spring on a frictionless track. How do their momenta and kinetic energies compare after separation?",
    correctPrefix: "By conservation of linear momentum, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Both trolleys gain equal kinetic energies because the spring exerts equal and opposite forces on each trolley.",
        rationale: "Although forces and impulses are equal in magnitude, the lighter trolley moves further while the spring pushes, gaining more kinetic energy (E_k = p²/(2m)).",
      },
      {
        text: "The heavier trolley gains a larger momentum magnitude and more kinetic energy because it has greater inertia.",
        rationale: "Total initial momentum is zero, so both trolleys must have strictly equal momentum magnitudes in opposite directions.",
      },
      {
        text: "Total kinetic energy before and after release is zero because momentum is conserved.",
        rationale: "Elastic potential energy stored in the spring converts into positive kinetic energy for both trolleys.",
      },
    ],
    workedNote:
      "Since |p₁| = |p₂| = p and E_k = p²/(2m), the kinetic energy ratio is E_k1 / E_k2 = m₂ / m₁ > 1, so the lighter trolley gets more kinetic energy.",
  },

  /* --- Plugin 12: al-cg-units-repeatability-rp-polish (5 qual MCQs) --- */
  {
    slug: "repeatability-vs-reproducibility",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.5,
      durationHours: 4.0,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 150,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
    targetQuantityKey: "repeatabilityAnchor",
    stem: "Which statement accurately distinguishes repeatability from reproducibility in AQA A-Level Physics practical work (Section 3.1.2)?",
    correctPrefix: "According to standard experimental terminology, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Repeatability requires a second laboratory to use different instruments, whereas reproducibility means one student repeats the same reading.",
        rationale: "Swaps the official definitions of repeatability and reproducibility.",
      },
      {
        text: "Repeatability proves that systematic zero errors are absent, whereas reproducibility measures instrument resolution.",
        rationale: "Consistent repeated readings can still share a hidden systematic offset; reproducibility helps expose systematic bias.",
      },
      {
        text: "Repeatability and reproducibility both mean that a measurement agrees closely with the published textbook true value.",
        rationale: "Agreement with the true value defines accuracy, not repeatability or reproducibility.",
      },
    ],
    workedNote:
      "Same person + same apparatus + same method = repeatable; different person/apparatus/method achieving consistent results = reproducible.",
  },
  {
    slug: "ps33-sig-figs-uncertainty",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 150,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
    targetQuantityKey: "sigFigsUncertaintyAnchor",
    stem: "A student calculates a mean wire diameter of 0.3426 mm with an absolute uncertainty of ±0.0084 mm. Following AQA PS 3.3 / MS 1.1 conventions, how should the value and uncertainty be rounded?",
    correctPrefix: "To report precision consistently, ",
    correctSuffix: " (giving 0.343 ± 0.008 mm).",
    distractors: [
      {
        text: "Always keep four significant figures in both the mean value and the uncertainty so zero calculator information is lost (0.3426 ± 0.0084 mm).",
        rationale: "Quoting unrounded calculator digits beyond the uncertain decimal place implies false precision.",
      },
      {
        text: "Round both the mean value and the absolute uncertainty independently to one significant figure (0.3 ± 0.008 mm).",
        rationale: "Only the absolute uncertainty is rounded to 1 s.f. (or 2 s.f. if leading digit is 1); the mean value is matched to the same *decimal place*, not 1 s.f.",
      },
      {
        text: "Match the number of significant figures of the mean value to the uncertainty regardless of decimal places.",
        rationale: "Value and absolute uncertainty must align in *decimal places*, not significant figure counts.",
      },
    ],
    workedNote:
      "±0.0084 mm rounds to ±0.008 mm (3 decimal places), so the mean 0.3426 mm is rounded to 3 decimal places: 0.343 ± 0.008 mm.",
  },
  {
    slug: "rp1-vary-mu-qual",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.3.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.0,
      durationHours: 2.0,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 150,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
    targetQuantityKey: "rp1VaryMuAnchor",
    stem: "In AQA Required Practical 1 (stationary waves on a string), a student investigates how changing the string's mass per unit length μ affects the first-harmonic frequency f₁ while keeping bridge separation L and suspended tension T fixed. What relationship is observed?",
    correctPrefix: "From f₁ = (1 / 2L) √(T / μ), ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Increasing mass per unit length μ increases the first-harmonic frequency proportionally to √μ because heavier strings carry greater momentum.",
        rationale: "Larger μ lowers wave speed v = √(T/μ) and therefore lowers f₁.",
      },
      {
        text: "Doubling mass per unit length μ halves the first-harmonic frequency because f₁ is inversely proportional to μ.",
        rationale: "f₁ is proportional to μ^(−1/2), not μ^(−1), so quadrupling μ halves f₁.",
      },
      {
        text: "Changing μ has no effect on the first-harmonic frequency because L sets the wavelength uniquely.",
        rationale: "Although λ = 2L stays fixed, wave speed v = √(T/μ) changes, altering f₁ = v/λ.",
      },
    ],
    workedNote:
      "With L and T held constant, plotting f₁ against 1/√μ yields a straight line through the origin.",
  },
  {
    slug: "rp5-ammeter-voltmeter-circuit",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.5.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp5-ammeter-voltmeter",
      supplyVoltageV: 6.0,
      resistanceKOhm: 100,
      capacitanceUf: 470,
      chargeTimeS: 30,
      powerKw: 1.8,
      durationHours: 2.5,
      rp10CurrentA: 2.5,
      rp10LengthCm: 8.0,
      rp10FieldMt: 60,
      rp1MuRatio: 2.25,
      rp1Freq1Hz: 120,
      rp5AmmeterA: 0.32,
      rp5VoltmeterV: 1.92,
      rp5LengthM: 0.8,
      rp5DiameterMm: 0.28,
    },
    targetQuantityKey: "rp5MetersAnchor",
    stem: "In AQA Required Practical 5 (determining the resistivity of a wire), which meter arrangement and measurement precaution produce an accurate resistivity value?",
    correctPrefix: "As shown in the RP5 schematic, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Connect the voltmeter in series and the ammeter in parallel across the wire, using the largest possible current to maximise readings.",
        rationale: "Inverts meter connections (blocking current / short-circuiting the wire) and heats the wire, raising its resistivity.",
      },
      {
        text: "Measure diameter once at one end using a metre rule and omit the variable resistor so temperature stays uniform.",
        rationale: "A metre rule lacks resolution for a 0.3 mm wire, and a variable resistor limits current to prevent Joule heating.",
      },
      {
        text: "Connect the ammeter in parallel with the power supply so contact resistance at the crocodile clip is eliminated.",
        rationale: "Placing an ammeter in parallel with a supply creates a dangerous short circuit.",
      },
    ],
    workedNote:
      "Series ammeter + parallel voltmeter give R = V/I, a low current avoids temperature rise, and perpendicular micrometer checks detect non-uniform cross-section.",
  },
  {
    slug: "rp9-charging-linearization-qual",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.7.4",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp9-charging",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 25,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 45,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 140,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.8,
      rp5LengthM: 0.6,
      rp5DiameterMm: 0.32,
    },
    targetQuantityKey: "rp9ChargingLinearAnchor",
    stem: "In AQA Required Practical 9, a student records capacitor potential difference V_C against time t while charging an initially uncharged capacitor through a resistor R from a steady supply V₀. How are the charging curve and its linear log plot interpreted?",
    correctPrefix: "From V_C = V₀(1 − e^(−t/RC)), ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Plotting ln(V_C) directly against time t produces a straight line of gradient −1/(RC) during charging.",
        rationale: "ln(V_C) is linear only during *discharging*; during charging, V₀ − V_C = V₀ e^(−t/RC), so ln(V₀ − V_C) vs t is linear.",
      },
      {
        text: "The area under the capacitor voltage–time curve equals the total charge stored on the plates.",
        rationale: "Total charge Q equals the area under the *current–time* (I–t) curve, and gradient of Q–t equals I.",
      },
      {
        text: "The gradient of the V_C–t charging graph stays constant until V_C reaches V₀ and then abruptly drops to zero.",
        rationale: "As V_C rises, V_R = V₀ − V_C and charging current I = V_R/R decay exponentially, making the V_C–t curve progressively shallower.",
      },
    ],
    workedNote:
      "Rearranging V_C = V₀(1 − e^(−t/RC)) gives V₀ − V_C = V₀ e^(−t/RC), so ln(V₀ − V_C) = ln(V₀) − t/(RC).",
  },
];

/* ========================================================================== */
/*  BANK 2: 55 QUANTITATIVE / GRAPH / PRACTICAL MCQs                          */
/* ========================================================================== */

const QUANT_MCQ_SPECS: readonly QuantMcqSpec[] = [
  /* --- Plugin 1: al-cg-radiation-absorption-hazards (3 quant MCQs) --- */
  {
    slug: "abg-net-open-cpm",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 28,
      openCpm: 868,
      paperCpm: 508,
      aluminiumCpm: 188,
      leadCpm: 68,
    },
    targetQuantityKey: "netOpenCpm",
    hiddenQuantities: ["netOpenCpm"],
    requiredGivens: [
      { name: "backgroundCpm", value: 28, source: "either" },
      { name: "openCpm", value: 868, source: "either" },
    ],
    unit: "counts min⁻¹",
    stem: "An absorber bench records an open-source count rate of 868 counts min⁻¹ when the steady laboratory background count rate is 28 counts min⁻¹. What is the background-corrected count rate of the source with no absorber?",
    buildDistractors: (q) => [
      { value: numQ(q, "netOpenCpm") + 56, rationale: "Adds background count rate instead of subtracting it." },
      { value: numQ(q, "netPaperCpm"), rationale: "Subtracts the paper absorber reading instead of background." },
      { value: numQ(q, "netOpenCpm") / 60, rationale: "Converts to counts per second while leaving units in counts min⁻¹." },
    ],
    buildWorked: (q) => ({
      worked: `Corrected count rate = 868 − 28 = ${fmt3(numQ(q, "netOpenCpm"), "counts min⁻¹")}.`,
      markCriterion: `Subtracts background to obtain ${fmt3(numQ(q, "netOpenCpm"), "counts min⁻¹")}.`,
    }),
  },
  {
    slug: "abg-beta-percentage",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 24,
      openCpm: 984,
      paperCpm: 584,
      aluminiumCpm: 224,
      leadCpm: 64,
    },
    targetQuantityKey: "betaPercent",
    hiddenQuantities: ["betaPercent", "betaCpm", "netOpenCpm"],
    requiredGivens: [
      { name: "backgroundCpm", value: 24, source: "either" },
      { name: "openCpm", value: 984, source: "either" },
      { name: "paperCpm", value: 584, source: "either" },
      { name: "aluminiumCpm", value: 224, source: "either" },
    ],
    unit: "%",
    stem: "With a background of 24 counts min⁻¹, a mixed source gives 984 counts min⁻¹ open, 584 counts min⁻¹ behind thin paper, and 224 counts min⁻¹ behind 3 mm aluminium. What percentage of the corrected total emission count rate is due to beta radiation?",
    buildDistractors: () => [
      { value: ((984 - 584) / 960) * 100, rationale: "Calculates the alpha percentage (dropped by paper) instead of the beta share." },
      { value: (224 / 984) * 100, rationale: "Divides raw aluminium reading by raw open reading without isolating the beta drop." },
      { value: ((584 - 224) / 984) * 100, rationale: "Forgets to subtract background from the open count rate denominator." },
    ],
    buildWorked: (q) => ({
      worked: `Net total = 984 − 24 = 960 counts min⁻¹; beta component = 584 − 224 = 360 counts min⁻¹; percentage = (360 / 960) × 100 = ${fmt3(numQ(q, "betaPercent"), "%")}.`,
      markCriterion: `Finds beta fraction = ${fmt3(numQ(q, "betaPercent"), "%")}.`,
    }),
  },
  {
    slug: "abg-gamma-lead-transmission",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 20,
      openCpm: 720,
      paperCpm: 718,
      aluminiumCpm: 420,
      leadCpm: 112,
    },
    targetQuantityKey: "gammaTransmissionPct",
    hiddenQuantities: ["gammaTransmissionPct", "netLeadCpm", "netAluminiumCpm"],
    requiredGivens: [
      { name: "backgroundCpm", value: 20, source: "either" },
      { name: "aluminiumCpm", value: 420, source: "either" },
      { name: "leadCpm", value: 112, source: "either" },
    ],
    unit: "%",
    stem: "In a shielding check with background 20 counts min⁻¹, a source gives 420 counts min⁻¹ behind 3 mm aluminium (stopping all beta) and 112 counts min⁻¹ behind 5 cm lead. What percentage of the corrected gamma count rate passes through the 5 cm lead block?",
    buildDistractors: (q) => [
      { value: (112 / 420) * 100, rationale: "Omits background subtraction from numerator and denominator." },
      { value: 100 - numQ(q, "gammaTransmissionPct"), rationale: "Computes the percentage absorbed by the lead rather than transmitted." },
      { value: (92 / 700) * 100, rationale: "Divides by total open beta+gamma count rate instead of the pure gamma count rate." },
    ],
    buildWorked: (q) => ({
      worked: `Corrected gamma before lead = 420 − 20 = 400 counts min⁻¹; behind lead = 112 − 20 = 92 counts min⁻¹; transmission = (92 / 400) × 100 = ${fmt3(numQ(q, "gammaTransmissionPct"), "%")}.`,
      markCriterion: `Calculates gamma transmission through lead = ${fmt3(numQ(q, "gammaTransmissionPct"), "%")}.`,
    }),
  },

  /* --- Plugin 2: al-cg-iterative-rate-modelling (5 quant MCQs) --- */
  {
    slug: "iter-euler-step1-nuclei",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 2500,
      rateConstant: 0.08,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "valueAfterStep1",
    hiddenQuantities: ["valueAfterStep1", "deltaStep1Mag"],
    requiredGivens: [
      { name: "initialValue", value: 2500, source: "either" },
      { name: "rateConstant", value: 0.08, source: "stem" },
      { name: "stepDtS", value: 2.0, source: "either" },
    ],
    stem: "A radioactive sample starts with N₀ = 2500 undecayed nuclei and decay constant λ = 0.080 s⁻¹. Using the iterative Euler equation ΔN = −λNΔt with step size Δt = 2.0 s, what is the modelled number of undecayed nuclei at t = 2.0 s?",
    buildDistractors: (q) => [
      { value: 2500 - 2500 * 0.08, rationale: "Forgets to multiply by the time step Δt = 2.0 s." },
      { value: 2500 + numQ(q, "deltaStep1Mag"), rationale: "Adds ΔN instead of subtracting it." },
      { value: numQ(q, "valueAfterStep2"), rationale: "Reports the value after two iterations instead of one." },
    ],
    buildWorked: (q) => ({
      worked: `ΔN = −(0.080)(2500)(2.0) = −400; N(2.0 s) = 2500 − 400 = ${fmt3(numQ(q, "valueAfterStep1"))}.`,
      markCriterion: `Computes single Euler step N = ${fmt3(numQ(q, "valueAfterStep1"))}.`,
    }),
  },
  {
    slug: "iter-euler-step2-nuclei",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 3000,
      rateConstant: 0.1,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "valueAfterStep2",
    hiddenQuantities: ["valueAfterStep2", "deltaStep2Mag"],
    requiredGivens: [
      { name: "initialValue", value: 3000, source: "either" },
      { name: "rateConstant", value: 0.1, source: "stem" },
      { name: "stepDtS", value: 2.0, source: "either" },
    ],
    stem: "A spreadsheet models radioactive decay from N₀ = 3000 nuclei with λ = 0.10 s⁻¹ and time step Δt = 2.0 s using ΔN = −λNΔt. What is the iterative estimate of N after two steps at t = 4.0 s?",
    buildDistractors: (q) => [
      { value: 3000 - 2 * 600, rationale: "Subtracts the constant initial ΔN = 600 twice instead of recalculating ΔN from N(2.0 s)." },
      { value: numQ(q, "valueAfterStep1"), rationale: "Stops after the first iteration at t = 2.0 s." },
      { value: 3000 * Math.exp(-0.4), rationale: "Uses the analytical exponential rather than the requested two-step Euler model." },
    ],
    buildWorked: (q) => ({
      worked: `Step 1: N₁ = 3000 − 0.10×3000×2.0 = 2400. Step 2: ΔN₂ = −0.10×2400×2.0 = −480; N₂ = 2400 − 480 = ${fmt3(numQ(q, "valueAfterStep2"))}.`,
      markCriterion: `Completes two Euler steps to find N = ${fmt3(numQ(q, "valueAfterStep2"))}.`,
    }),
  },
  {
    slug: "iter-cap-euler-step2",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.7.4",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 500,
      rateConstant: 0.125,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "valueAfterStep2",
    hiddenQuantities: ["valueAfterStep2", "deltaStep2Mag"],
    requiredGivens: [
      { name: "initialValue", value: 500, source: "either" },
      { name: "stepDtS", value: 2.0, source: "either" },
    ],
    unit: "μC",
    stem: "A capacitor initially storing Q₀ = 500 μC discharges through a circuit of time constant RC = 8.0 s. Using the iterative model ΔQ = −(Q / RC) Δt with step interval Δt = 2.0 s, what charge remains at t = 4.0 s?",
    buildDistractors: (q) => [
      { value: 500 - 2 * 125, rationale: "Uses linear discharge subtracting 125 μC twice without updating Q." },
      { value: numQ(q, "valueAfterStep1"), rationale: "Stops at t = 2.0 s after one iteration." },
      { value: 500 * Math.exp(-0.5), rationale: "Evaluates the analytical exponential formula instead of the two-step Euler iteration." },
    ],
    buildWorked: (q) => ({
      worked: `Step 1: ΔQ₁ = −(500/8.0)×2.0 = −125 μC → Q₁ = 375 μC. Step 2: ΔQ₂ = −(375/8.0)×2.0 = −93.75 μC → Q₂ = ${fmt3(numQ(q, "valueAfterStep2"), "μC")}.`,
      markCriterion: `Evaluates two RC Euler iterations to obtain ${fmt3(numQ(q, "valueAfterStep2"), "μC")}.`,
    }),
  },
  {
    slug: "iter-tangent-decay-constant",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 4000,
      rateConstant: 0.065,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 4.0,
    },
    targetQuantityKey: "rateConstantPerS",
    hiddenQuantities: ["rateConstantPerS"],
    requiredGivens: [{ name: "tangentTimeS", value: 4.0, source: "either" }],
    unit: "s⁻¹",
    stem: "A tangent drawn to a smooth radioactive decay curve at t = 4.0 s, where N = 3084 nuclei remain, has a gradient of −200.5 s⁻¹. Calculate the decay constant λ of this nuclide.",
    buildDistractors: (q) => [
      { value: 200.5 / 4000, rationale: "Divides the gradient by initial N₀ = 4000 instead of N(4.0 s) = 3084." },
      { value: 3084 / 200.5, rationale: "Inverts the ratio N / |ΔN/Δt|, obtaining the mean lifetime 1/λ." },
      { value: numQ(q, "rateConstantPerS") * Math.LN2, rationale: "Multiplies erroneously by ln 2." },
    ],
    buildWorked: (q) => ({
      worked: `From |ΔN/Δt| = λN, λ = 200.5 / 3084 = ${fmt3(numQ(q, "rateConstantPerS"), "s⁻¹")}.`,
      markCriterion: `Computes λ = |gradient| / N = ${fmt3(numQ(q, "rateConstantPerS"), "s⁻¹")}.`,
    }),
  },
  {
    slug: "iter-tangent-subtangent-tau",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.7.4",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 600,
      rateConstant: 0.16,
      stepDtS: 1.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "timeConstantTauS",
    hiddenQuantities: ["timeConstantTauS", "rateConstantPerS"],
    requiredGivens: [{ name: "tangentTimeS", value: 2.0, source: "either" }],
    unit: "s",
    stem: "On a capacitor discharge Q–t curve, a tangent drawn at t = 2.0 s meets the horizontal time axis at t = 8.25 s. What is the RC time constant of the discharge circuit?",
    buildDistractors: (q) => [
      { value: 8.25, rationale: "Reads the x-intercept directly instead of subtracting the tangency time t = 2.0 s." },
      { value: numQ(q, "timeConstantTauS") * Math.LN2, rationale: "Multiplies time constant by ln 2, computing half-life instead of RC." },
      { value: 1 / numQ(q, "timeConstantTauS"), rationale: "Computes 1/(RC) instead of RC." },
    ],
    buildWorked: (q) => ({
      worked: `For an exponential Q = Q₀e^(−t/RC), the subtangent along the time axis equals RC: τ = 8.25 − 2.0 = ${fmt3(numQ(q, "timeConstantTauS"), "s")}.`,
      markCriterion: `Determines time constant RC = ${fmt3(numQ(q, "timeConstantTauS"), "s")}.`,
    }),
  },

  /* --- Plugin 3: al-cg-binding-energy-per-nucleon (4 quant MCQs) --- */
  {
    slug: "be-fusion-energy-mev",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
      reactant1Label: "H-2",
      product1Label: "He-4",
    },
    targetQuantityKey: "energyReleasedMeV",
    hiddenQuantities: ["energyReleasedMeV", "reactantsTotalBeMeV", "productsTotalBeMeV"],
    requiredGivens: [
      { name: "reactant1BePerAMeV", value: 1.11, unit: "MeV", source: "stem" },
      { name: "reactant2BePerAMeV", value: 2.83, unit: "MeV", source: "stem" },
      { name: "product1BePerAMeV", value: 7.07, unit: "MeV", source: "stem" },
    ],
    unit: "MeV",
    stem: "Using average binding energies per nucleon read from the BE/A curve — ²H: 1.11 MeV, ³H: 2.83 MeV, and ⁴He: 7.07 MeV (with zero for a free neutron) — calculate the energy released in the fusion reaction ²H + ³H → ⁴He + n.",
    buildDistractors: (q) => [
      { value: 7.07 - 1.11 - 2.83, rationale: "Subtracts BE/A values directly without multiplying each by its nucleon number A." },
      { value: numQ(q, "productsTotalBeMeV") + numQ(q, "reactantsTotalBeMeV"), rationale: "Adds reactant and product total binding energies instead of taking the difference." },
      { value: numQ(q, "productsTotalBeMeV"), rationale: "Forgets to subtract the binding energy of the reactant nuclei." },
    ],
    buildWorked: (q) => ({
      worked: `BE(reactants) = 2(1.11) + 3(2.83) = 10.71 MeV; BE(products) = 4(7.07) = 28.28 MeV; ΔE = 28.28 − 10.71 = ${fmt3(numQ(q, "energyReleasedMeV"), "MeV")}.`,
      markCriterion: `Computes fusion energy released = ${fmt3(numQ(q, "energyReleasedMeV"), "MeV")}.`,
    }),
  },
  {
    slug: "be-fission-energy-mev",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 141,
      product1BePerAMeV: 8.33,
      product2A: 92,
      product2BePerAMeV: 8.51,
      extraNeutrons: 3,
      reactant1Label: "U-235",
      product1Label: "Ba-141",
    },
    targetQuantityKey: "energyReleasedMeV",
    hiddenQuantities: ["energyReleasedMeV", "reactantsTotalBeMeV", "productsTotalBeMeV"],
    requiredGivens: [
      { name: "reactant1BePerAMeV", value: 7.59, unit: "MeV", source: "stem" },
      { name: "product1BePerAMeV", value: 8.33, unit: "MeV", source: "stem" },
      { name: "product2BePerAMeV", value: 8.51, unit: "MeV", source: "stem" },
    ],
    unit: "MeV",
    stem: "In the thermal-neutron fission ²³⁵U + n → ¹⁴¹Ba + ⁹²Kr + 3n, the BE/A values are 7.59 MeV for ²³⁵U, 8.33 MeV for ¹⁴¹Ba, and 8.51 MeV for ⁹²Kr. Calculate the total energy released in MeV.",
    buildDistractors: (q) => [
      { value: numQ(q, "energyReleasedMeV") + 3 * 7.59, rationale: "Incorrectly assigns binding energy to the three emitted free neutrons." },
      { value: (8.33 + 8.51) / 2 - 7.59, rationale: "Finds average change per nucleon instead of total energy across all nucleons." },
      { value: 141 * 8.33 - 235 * 7.59, rationale: "Omits the krypton-92 fission fragment." },
    ],
    buildWorked: (q) => ({
      worked: `BE(products) = 141(8.33) + 92(8.51) = 1957.45 MeV; BE(reactants) = 235(7.59) = 1783.65 MeV; ΔE = 1957.45 − 1783.65 = ${fmt3(numQ(q, "energyReleasedMeV"), "MeV")}.`,
      markCriterion: `Calculates fission Q-value = ${fmt3(numQ(q, "energyReleasedMeV"), "MeV")}.`,
    }),
  },
  {
    slug: "be-mass-defect-u",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 144,
      product1BePerAMeV: 8.28,
      product2A: 89,
      product2BePerAMeV: 8.62,
      extraNeutrons: 3,
    },
    targetQuantityKey: "massDefectU",
    hiddenQuantities: ["massDefectU", "energyReleasedMeV"],
    requiredGivens: [
      { name: "reactant1BePerAMeV", value: 7.59, unit: "MeV", source: "stem" },
      { name: "product1BePerAMeV", value: 8.28, unit: "MeV", source: "stem" },
      { name: "product2BePerAMeV", value: 8.62, unit: "MeV", source: "stem" },
    ],
    unit: "u",
    stem: "A ²³⁵U fission (BE/A = 7.59 MeV) yields ¹⁴⁴Ba (8.28 MeV), ⁸⁹Kr (8.62 MeV), and three free neutrons. Taking 1 u = 931.5 MeV, calculate the mass decrease Δm in atomic mass units u for one fission event.",
    buildDistractors: (q) => [
      { value: numQ(q, "energyReleasedMeV") * 931.5, rationale: "Multiplies MeV by 931.5 instead of dividing." },
      { value: numQ(q, "massDefectU") * 10, rationale: "Makes a decimal-place error when dividing by 931.5." },
      { value: (144 * 8.28 - 235 * 7.59) / 931.5, rationale: "Omits the krypton-89 product nucleus." },
    ],
    buildWorked: (q) => ({
      worked: `ΔE = 144(8.28) + 89(8.62) − 235(7.59) = 175.85 MeV; Δm = 175.85 / 931.5 = ${fmt3(numQ(q, "massDefectU"), "u")}.`,
      markCriterion: `Finds mass defect Δm = ${fmt3(numQ(q, "massDefectU"), "u")}.`,
    }),
  },
  {
    slug: "be-energy-per-nucleon-fusion",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 2,
      reactant2BePerAMeV: 1.11,
      product1A: 3,
      product1BePerAMeV: 2.57,
      product2A: 1,
      product2BePerAMeV: 0,
      reactant1Label: "H-2",
      product1Label: "He-3",
    },
    targetQuantityKey: "energyPerNucleonMeV",
    hiddenQuantities: ["energyPerNucleonMeV", "energyReleasedMeV"],
    requiredGivens: [
      { name: "reactant1BePerAMeV", value: 1.11, unit: "MeV", source: "stem" },
      { name: "product1BePerAMeV", value: 2.57, unit: "MeV", source: "stem" },
    ],
    unit: "MeV",
    stem: "Two deuterium nuclei (²H, BE/A = 1.11 MeV) fuse to form helium-3 (³He, BE/A = 2.57 MeV) and a free neutron. What is the average energy released per participating nucleon in MeV?",
    buildDistractors: (q) => [
      { value: numQ(q, "energyReleasedMeV"), rationale: "Reports total energy released without dividing by all 4 participating nucleons." },
      { value: 2.57 - 1.11, rationale: "Subtracts BE/A directly without weighting by A = 3 versus A = 4." },
      { value: numQ(q, "energyReleasedMeV") / 3, rationale: "Divides by 3 nucleons in He-3 instead of all 4 nucleons." },
    ],
    buildWorked: (q) => ({
      worked: `ΔE = 3(2.57) − 4(1.11) = 3.27 MeV across 4 nucleons; ΔE/A = 3.27 / 4 = ${fmt3(numQ(q, "energyPerNucleonMeV"), "MeV")}.`,
      markCriterion: `Computes energy per nucleon = ${fmt3(numQ(q, "energyPerNucleonMeV"), "MeV")}.`,
    }),
  },

  /* --- Plugin 4: al-cg-nuclear-energy-levels (5 quant MCQs) --- */
  {
    slug: "nuc-levels-co60-gamma1-mev",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    },
    targetQuantityKey: "gammaUpperMeV",
    hiddenQuantities: ["gammaUpperMeV"],
    requiredGivens: [
      { name: "excited2MeV", value: 2.5, unit: "MeV", source: "either" },
      { name: "excited1MeV", value: 1.33, unit: "MeV", source: "either" },
    ],
    unit: "MeV",
    stem: "In the Co-60 → Ni-60 nuclear decay scheme shown, an excited Ni-60 nucleus transitions from the 2.50 MeV state down to the 1.33 MeV state by emitting photon γ₁. What is the energy of photon γ₁?",
    buildDistractors: () => [
      { value: 2.82 - 1.33, rationale: "Subtracts 1.33 MeV from the parent Co-60 energy 2.82 MeV." },
      { value: 2.5 + 1.33, rationale: "Adds the two excited level energies instead of taking their difference." },
      { value: 2.82 - 2.5, rationale: "Calculates the maximum β⁻ kinetic energy instead of the γ₁ transition." },
    ],
    buildWorked: (q) => ({
      worked: `E(γ₁) = 2.50 − 1.33 = ${fmt3(numQ(q, "gammaUpperMeV"), "MeV")}.`,
      markCriterion: `Finds γ₁ photon energy = ${fmt3(numQ(q, "gammaUpperMeV"), "MeV")}.`,
    }),
  },
  {
    slug: "nuc-levels-gamma-freq-hz",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    },
    targetQuantityKey: "gammaLowerFreqHz",
    hiddenQuantities: ["gammaLowerFreqHz", "gammaLowerJ"],
    requiredGivens: [{ name: "excited1MeV", value: 1.33, unit: "MeV", source: "either" }],
    unit: "Hz",
    stem: "An excited Ni-60 nucleus de-excites from the 1.33 MeV level directly to the 0 MeV ground state by emitting photon γ₂. Taking h = 6.63 × 10⁻³⁴ J s and e = 1.60 × 10⁻¹⁹ C, calculate the frequency of γ₂.",
    buildDistractors: (q) => [
      { value: numQ(q, "gammaUpperFreqHz"), rationale: "Uses the 1.17 MeV transition instead of the 1.33 MeV ground-state transition." },
      { value: numQ(q, "gammaLowerFreqHz") * 1e-6, rationale: "Treats MeV as eV, missing the factor of 10⁶." },
      { value: numQ(q, "gammaLowerFreqHz") / 1.6e-19, rationale: "Omits conversion from electronvolts to joules." },
    ],
    buildWorked: (q) => ({
      worked: `ΔE = 1.33 × 10⁶ × 1.60 × 10⁻¹⁹ = 2.13 × 10⁻¹³ J; f = ΔE / h = ${fmt3(numQ(q, "gammaLowerFreqHz"), "Hz")}.`,
      markCriterion: `Computes gamma frequency f = ${fmt3(numQ(q, "gammaLowerFreqHz"), "Hz")}.`,
    }),
  },
  {
    slug: "nuc-levels-tc99m-wavelength-pm",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Mo-99",
      daughterLabel: "Tc-99",
      parentEnergyMeV: 1.36,
      excited2MeV: 0.92,
      excited1MeV: 0.14,
      metastable: true,
    },
    targetQuantityKey: "gammaLowerWavelengthPm",
    hiddenQuantities: ["gammaLowerWavelengthPm", "gammaLowerJ"],
    requiredGivens: [{ name: "excited1MeV", value: 0.14, unit: "MeV", source: "either" }],
    unit: "pm",
    stem: "Metastable technetium-99m de-excites from the 0.14 MeV level to the ground state (0 MeV) by emitting a diagnostic gamma photon. Taking h = 6.63 × 10⁻³⁴ J s, c = 3.00 × 10⁸ m s⁻¹, and e = 1.60 × 10⁻¹⁹ C, calculate the photon wavelength in picometres (1 pm = 10⁻¹² m).",
    buildDistractors: (q) => [
      { value: numQ(q, "gammaUpperWavelengthPm"), rationale: "Uses the 0.78 MeV upper transition rather than the 0.14 MeV metastable transition." },
      { value: numQ(q, "gammaLowerWavelengthPm") * 10, rationale: "Makes a power-of-ten slip converting metres to picometres." },
      { value: numQ(q, "gammaLowerWavelengthPm") * 0.5, rationale: "Applies an erroneous factor of one-half." },
    ],
    buildWorked: (q) => ({
      worked: `E = 0.14 × 10⁶ × 1.60 × 10⁻¹⁹ = 2.24 × 10⁻¹⁴ J; λ = hc / E = ${fmt3(numQ(q, "gammaLowerWavelengthPm"), "pm")}.`,
      markCriterion: `Calculates Tc-99m gamma wavelength = ${fmt3(numQ(q, "gammaLowerWavelengthPm"), "pm")}.`,
    }),
  },
  {
    slug: "nuc-levels-max-beta-ke",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Cs-137",
      daughterLabel: "Ba-137",
      parentEnergyMeV: 1.17,
      excited2MeV: 0.94,
      excited1MeV: 0.66,
    },
    targetQuantityKey: "maxParticleKeMeV",
    hiddenQuantities: ["maxParticleKeMeV"],
    requiredGivens: [
      { name: "parentEnergyMeV", value: 1.17, unit: "MeV", source: "either" },
      { name: "excited2MeV", value: 0.94, unit: "MeV", source: "either" },
    ],
    unit: "MeV",
    stem: "In the Cs-137 → Ba-137 decay scheme, parent nuclei at 1.17 MeV undergo beta-minus decay to an excited Ba-137 state at 0.94 MeV. Neglecting nuclear recoil, what is the maximum kinetic energy of the emitted beta-minus particle?",
    buildDistractors: () => [
      { value: 1.17 - 0.66, rationale: "Calculates the transition to the lower 0.66 MeV state instead of 0.94 MeV." },
      { value: 0.94 - 0.66, rationale: "Calculates the upper gamma photon energy instead of the beta transition." },
      { value: 1.17, rationale: "Assumes the beta decay goes directly to the 0 MeV ground state." },
    ],
    buildWorked: (q) => ({
      worked: `Maximum β⁻ KE occurs when the antineutrino takes negligible energy: E_k(max) = 1.17 − 0.94 = ${fmt3(numQ(q, "maxParticleKeMeV"), "MeV")}.`,
      markCriterion: `Finds maximum β⁻ kinetic energy = ${fmt3(numQ(q, "maxParticleKeMeV"), "MeV")}.`,
    }),
  },
  {
    slug: "nuc-levels-direct-gamma-wavelength",
    kind: "al-cg-nuclear-energy-levels",
    subtopic: "3.8",
    conceptId: "nuclear-energy-levels",
    templateArchetype: "al-cg-nuclear-energy-levels",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "alpha",
      parentLabel: "Ra-226",
      daughterLabel: "Rn-222",
      parentEnergyMeV: 4.87,
      excited2MeV: 0.6,
      excited1MeV: 0.19,
    },
    targetQuantityKey: "gammaUpperWavelengthPm",
    hiddenQuantities: ["gammaUpperWavelengthPm", "gammaUpperMeV"],
    requiredGivens: [
      { name: "excited2MeV", value: 0.6, unit: "MeV", source: "either" },
      { name: "excited1MeV", value: 0.19, unit: "MeV", source: "either" },
    ],
    unit: "pm",
    stem: "Following alpha decay of Ra-226, an excited Rn-222 nucleus drops from 0.60 MeV to 0.19 MeV by emitting photon γ₁. Taking h = 6.63 × 10⁻³⁴ J s, c = 3.00 × 10⁸ m s⁻¹, and e = 1.60 × 10⁻¹⁹ C, calculate the wavelength of γ₁ in picometres.",
    buildDistractors: (q) => [
      { value: numQ(q, "gammaLowerWavelengthPm"), rationale: "Uses the 0.19 MeV ground transition instead of the 0.41 MeV γ₁ transition." },
      { value: ((6.63e-34 * 3e8) / (0.6 * 1e6 * 1.6e-19)) * 1e12, rationale: "Uses 0.60 MeV directly without subtracting the 0.19 MeV lower level." },
      { value: numQ(q, "gammaUpperWavelengthPm") * 2, rationale: "Introduces an erroneous factor of two." },
    ],
    buildWorked: (q) => ({
      worked: `ΔE = 0.60 − 0.19 = 0.41 MeV = 6.56 × 10⁻¹⁴ J; λ = hc / ΔE = ${fmt3(numQ(q, "gammaUpperWavelengthPm"), "pm")}.`,
      markCriterion: `Determines γ₁ wavelength = ${fmt3(numQ(q, "gammaUpperWavelengthPm"), "pm")}.`,
    }),
  },

  /* --- Plugin 5: al-cg-radial-field-potential-graphs (5 quant MCQs) --- */
  {
    slug: "rad-grav-trapezium-area",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 8.0,
      r2: 12.0,
      testValue: 500,
    },
    targetQuantityKey: "trapeziumDeltaVMJPerKg",
    hiddenQuantities: ["trapeziumDeltaVMJPerKg", "trapeziumDeltaVMag", "exactDeltaVMag", "exactDeltaVMJPerKg"],
    requiredGivens: [
      { name: "r1", value: 8.0, source: "either" },
      { name: "r2", value: 12.0, source: "either" },
    ],
    unit: "MJ kg⁻¹",
    stem: "From Earth's radial g–r graph (GM = 3.99 × 10¹⁴ m³ s⁻²), g = 6.23 N kg⁻¹ at r₁ = 8.0 × 10⁶ m and g = 2.77 N kg⁻¹ at r₂ = 12.0 × 10⁶ m. Using a single trapezium strip between r₁ and r₂, estimate the change in gravitational potential |ΔV| in MJ kg⁻¹.",
    buildDistractors: () => [
      { value: (6.23 + 2.77) * 4.0, rationale: "Forgets the factor of ½ in the trapezium area formula." },
      { value: 0.5 * (6.23 - 2.77) * 4.0, rationale: "Uses the triangle difference (g₁ − g₂) instead of the trapezium sum (g₁ + g₂)." },
      { value: 2.77 * 4.0, rationale: "Uses only the lower rectangle g₂ Δr, severely underestimating the area." },
    ],
    buildWorked: (q) => ({
      worked: `|ΔV| ≈ ½(6.23 + 2.77) × (12.0 − 8.0) × 10⁶ = ${fmt3(numQ(q, "trapeziumDeltaVMJPerKg"), "MJ kg⁻¹")}.`,
      markCriterion: `Estimates trapezium area |ΔV| = ${fmt3(numQ(q, "trapeziumDeltaVMJPerKg"), "MJ kg⁻¹")}.`,
    }),
  },
  {
    slug: "rad-grav-exact-delta-v",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 7.0,
      r2: 14.0,
      testValue: 600,
    },
    targetQuantityKey: "exactDeltaVMJPerKg",
    hiddenQuantities: ["exactDeltaVMJPerKg", "exactDeltaVMag", "potentialAtR1", "potentialAtR2"],
    requiredGivens: [
      { name: "r1", value: 7.0, source: "either" },
      { name: "r2", value: 14.0, source: "either" },
    ],
    unit: "MJ kg⁻¹",
    stem: "For Earth (GM = 3.99 × 10¹⁴ m³ s⁻²), calculate the exact change in gravitational potential ΔV (in MJ kg⁻¹) when moving from r₁ = 7.0 × 10⁶ m to r₂ = 14.0 × 10⁶ m.",
    buildDistractors: (q) => [
      { value: (3.99e14 / 7.0e6) / 1e6, rationale: "Evaluates |V₁| alone without subtracting |V₂|." },
      { value: numQ(q, "trapeziumDeltaVMJPerKg"), rationale: "Uses a coarse single trapezium instead of exact ΔV = GM(1/r₁ − 1/r₂)." },
      { value: (3.99e14 / (7.0e6 * 7.0e6)) * 7.0, rationale: "Assumes constant surface field strength g₁ across the whole 7.0 × 10⁶ m interval." },
    ],
    buildWorked: (q) => ({
      worked: `ΔV = 3.99 × 10¹⁴ × (1/(7.0×10⁶) − 1/(14.0×10⁶)) = ${fmt3(numQ(q, "exactDeltaVMJPerKg"), "MJ kg⁻¹")}.`,
      markCriterion: `Calculates exact ΔV = ${fmt3(numQ(q, "exactDeltaVMJPerKg"), "MJ kg⁻¹")}.`,
    }),
  },
  {
    slug: "rad-grav-work-done",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.2",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 4.28e13,
      rSurface: 3.4,
      r1: 4.0,
      r2: 8.0,
      testValue: 450,
    },
    targetQuantityKey: "workDoneJ",
    hiddenQuantities: ["workDoneJ", "exactDeltaVMag", "exactDeltaVMJPerKg"],
    requiredGivens: [
      { name: "r1", value: 4.0, source: "either" },
      { name: "r2", value: 8.0, source: "either" },
      { name: "testValue", value: 450, unit: "kg", source: "stem" },
    ],
    unit: "J",
    stem: "For Mars (GM = 4.28 × 10¹³ m³ s⁻²), how much work must be done against gravity to move a 450 kg probe from radius r₁ = 4.0 × 10⁶ m to r₂ = 8.0 × 10⁶ m?",
    buildDistractors: (q) => [
      { value: numQ(q, "exactDeltaVMag"), rationale: "Calculates potential difference ΔV per kilogram without multiplying by m = 450 kg." },
      { value: numQ(q, "workDoneJ") * 2, rationale: "Uses |V₁| alone instead of ΔV = V₂ − V₁." },
      { value: 450 * 9.81 * 4.0e6, rationale: "Applies uniform Earth surface gravity g = 9.81 m s⁻² on Mars." },
    ],
    buildWorked: (q) => ({
      worked: `ΔV = 4.28 × 10¹³ (1/(4.0×10⁶) − 1/(8.0×10⁶)) = 5.35 × 10⁶ J kg⁻¹; W = mΔV = 450 × 5.35 × 10⁶ = ${fmt3(numQ(q, "workDoneJ"), "J")}.`,
      markCriterion: `Computes work done W = mΔV = ${fmt3(numQ(q, "workDoneJ"), "J")}.`,
    }),
  },
  {
    slug: "rad-elec-trapezium-area",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.3",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "electric-positive",
      sourceStrength: 18000,
      rSurface: 0.1,
      r1: 0.2,
      r2: 0.4,
      testValue: 2.5,
    },
    targetQuantityKey: "trapeziumDeltaVMag",
    hiddenQuantities: ["trapeziumDeltaVMag", "exactDeltaVMag"],
    requiredGivens: [
      { name: "r1", value: 0.2, unit: "m", source: "either" },
      { name: "r2", value: 0.4, unit: "m", source: "either" },
    ],
    unit: "V",
    stem: "Outside a charged conducting dome, the radial electric field strength is E = 4.50 × 10⁵ V m⁻¹ at r₁ = 0.20 m and E = 1.125 × 10⁵ V m⁻¹ at r₂ = 0.40 m. Estimate the potential difference |ΔV| between r₁ and r₂ using the area of a single trapezium strip.",
    buildDistractors: () => [
      { value: (4.5e5 + 1.125e5) * 0.2, rationale: "Omits the factor of ½ in the trapezium area formula." },
      { value: 0.5 * (4.5e5 - 1.125e5) * 0.2, rationale: "Subtracts E₂ from E₁ instead of adding them." },
      { value: 1.125e5 * 0.2, rationale: "Uses only the lower rectangle E₂ Δr." },
    ],
    buildWorked: (q) => ({
      worked: `|ΔV| ≈ ½(4.50 × 10⁵ + 1.125 × 10⁵) × (0.40 − 0.20) = ${fmt3(numQ(q, "trapeziumDeltaVMag"), "V")}.`,
      markCriterion: `Finds trapezium estimate |ΔV| = ${fmt3(numQ(q, "trapeziumDeltaVMag"), "V")}.`,
    }),
  },
  {
    slug: "rad-elec-work-done",
    kind: "al-cg-radial-field-potential-graphs",
    subtopic: "3.7.3",
    conceptId: "radial-field-potential-graphs",
    templateArchetype: "al-cg-radial-field-potential-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "electric-positive",
      sourceStrength: 27000,
      rSurface: 0.15,
      r1: 0.3,
      r2: 0.6,
      testValue: 4.0,
    },
    targetQuantityKey: "workDoneJ",
    hiddenQuantities: ["workDoneJ", "exactDeltaVMag"],
    requiredGivens: [
      { name: "r1", value: 0.3, unit: "m", source: "either" },
      { name: "r2", value: 0.6, unit: "m", source: "either" },
      { name: "testValue", value: 4.0, unit: "μC", source: "stem" },
    ],
    unit: "J",
    stem: "Around a positive dome with Q/(4πε₀) = 2.70 × 10⁴ V m, a +4.0 μC test charge is moved radially inward from r₂ = 0.60 m to r₁ = 0.30 m. Calculate the electrical work ΔW = QΔV done on the test charge.",
    buildDistractors: (q) => [
      { value: numQ(q, "workDoneJ") * 2, rationale: "Uses V(0.30 m) alone without subtracting V(0.60 m)." },
      { value: numQ(q, "workDoneJ") * 1e6, rationale: "Forgets to convert 4.0 μC into coulombs (× 10⁻⁶)." },
      { value: numQ(q, "workDoneJ") * 0.5, rationale: "Halves the potential difference erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `ΔV = 2.70 × 10⁴ (1/0.30 − 1/0.60) = 4.50 × 10⁴ V; ΔW = 4.0 × 10⁻⁶ × 4.50 × 10⁴ = ${fmt3(numQ(q, "workDoneJ"), "J")}.`,
      markCriterion: `Computes work done ΔW = ${fmt3(numQ(q, "workDoneJ"), "J")}.`,
    }),
  },

  /* --- Plugin 6: al-cg-shm-time-domain-graphs (5 quant MCQs) --- */
  {
    slug: "shm-x-acos-wt",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 48,
      periodS: 1.2,
      massKg: 0.3,
      queryTimeS: 0.25,
    },
    targetQuantityKey: "displacementAtTMm",
    hiddenQuantities: ["displacementAtTMm", "displacementAtTM"],
    requiredGivens: [
      { name: "amplitudeMm", value: 48, unit: "mm", source: "either" },
      { name: "periodS", value: 1.2, unit: "s", source: "either" },
      { name: "queryTimeS", value: 0.25, unit: "s", source: "stem" },
    ],
    unit: "mm",
    stem: "An undamped mass-spring system oscillates with amplitude A = 48 mm and period T = 1.20 s, released from x = +A at t = 0 so that x = A cos(ωt). Calculate its displacement x at t = 0.25 s.",
    buildDistractors: () => [
      { value: 48 * Math.sin(((2 * Math.PI) / 1.2) * 0.25), rationale: "Uses sin(ωt) instead of cos(ωt)." },
      { value: 48 * Math.cos(((2 * Math.PI * 0.25) / 1.2) * (Math.PI / 180)), rationale: "Evaluates cos(ωt) with calculator left in degree mode instead of radians." },
      { value: 48 * (1 - 0.25 / 0.3), rationale: "Assumes linear displacement drop from +A to 0 over T/4." },
    ],
    buildWorked: (q) => ({
      worked: `ω = 2π / 1.20 = 5.236 rad s⁻¹; x = 48 cos(5.236 × 0.25) = ${fmt3(numQ(q, "displacementAtTMm"), "mm")}.`,
      markCriterion: `Evaluates x = A cos(ωt) in radians = ${fmt3(numQ(q, "displacementAtTMm"), "mm")}.`,
    }),
  },
  {
    slug: "shm-vmax-omega-a",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 60,
      periodS: 0.75,
      massKg: 0.2,
      queryTimeS: 0.15,
    },
    targetQuantityKey: "vMaxMPerS",
    hiddenQuantities: ["vMaxMPerS"],
    requiredGivens: [
      { name: "amplitudeMm", value: 60, unit: "mm", source: "either" },
      { name: "periodS", value: 0.75, unit: "s", source: "either" },
    ],
    unit: "m s⁻¹",
    stem: "From the SHM time graphs with amplitude A = 60 mm and period T = 0.75 s, calculate the maximum speed v_max of the oscillator as it crosses equilibrium.",
    buildDistractors: (q) => [
      { value: 0.06 / 0.75, rationale: "Uses A/T and omits the 2π angular-frequency factor." },
      { value: numQ(q, "aMaxMPerS2"), rationale: "Computes ω²A (maximum acceleration) instead of ωA." },
      { value: (4 * 0.06) / 0.75, rationale: "Computes average speed 4A/T over a full cycle instead of peak speed ωA." },
    ],
    buildWorked: (q) => ({
      worked: `ω = 2π / 0.75 = 8.38 rad s⁻¹; v_max = ωA = 8.38 × 0.060 = ${fmt3(numQ(q, "vMaxMPerS"), "m s⁻¹")}.`,
      markCriterion: `Calculates v_max = ωA = ${fmt3(numQ(q, "vMaxMPerS"), "m s⁻¹")}.`,
    }),
  },
  {
    slug: "shm-amax-omega2-a",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 35,
      periodS: 0.5,
      massKg: 0.25,
      queryTimeS: 0.1,
    },
    targetQuantityKey: "aMaxMPerS2",
    hiddenQuantities: ["aMaxMPerS2"],
    requiredGivens: [
      { name: "amplitudeMm", value: 35, unit: "mm", source: "either" },
      { name: "periodS", value: 0.5, unit: "s", source: "either" },
    ],
    unit: "m s⁻²",
    stem: "An undamped oscillator executes SHM with amplitude A = 35 mm and period T = 0.50 s. Calculate the magnitude of its maximum acceleration a_max shown at the peaks of the a–t graph.",
    buildDistractors: (q) => [
      { value: numQ(q, "vMaxMPerS"), rationale: "Computes ωA (maximum speed) instead of squaring ω." },
      { value: (1 / 0.5) ** 2 * 0.035, rationale: "Uses f²A instead of (2πf)²A." },
      { value: numQ(q, "aMaxMPerS2") * 2, rationale: "Uses peak-to-peak distance 2A instead of amplitude A." },
    ],
    buildWorked: (q) => ({
      worked: `ω = 2π / 0.50 = 12.57 rad s⁻¹; a_max = ω²A = (12.57)² × 0.035 = ${fmt3(numQ(q, "aMaxMPerS2"), "m s⁻²")}.`,
      markCriterion: `Computes a_max = ω²A = ${fmt3(numQ(q, "aMaxMPerS2"), "m s⁻²")}.`,
    }),
  },
  {
    slug: "shm-total-energy-mj",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "energy-time",
      amplitudeMm: 45,
      periodS: 0.9,
      massKg: 0.36,
      queryTimeS: 0.2,
    },
    targetQuantityKey: "totalEnergyMJ",
    hiddenQuantities: ["totalEnergyMJ", "totalEnergyJ"],
    requiredGivens: [
      { name: "amplitudeMm", value: 45, unit: "mm", source: "either" },
      { name: "periodS", value: 0.9, unit: "s", source: "either" },
      { name: "massKg", value: 0.36, unit: "kg", source: "stem" },
    ],
    unit: "mJ",
    stem: "A 0.36 kg trolley oscillates with undamped SHM of amplitude A = 45 mm and period T = 0.90 s. Calculate the constant total mechanical energy E_tot represented by the dashed horizontal line on the energy–time graph, in millijoules (mJ).",
    buildDistractors: (q) => [
      { value: numQ(q, "totalEnergyMJ") * 2, rationale: "Omits the factor of ½ in E_tot = ½mω²A²." },
      { value: numQ(q, "totalEnergyMJ") / (2 * Math.PI), rationale: "Fails to square ω in the kinetic energy formula." },
      { value: 0.5 * 0.36 * 0.045 * 0.045 * 1e3, rationale: "Omits ω² completely." },
    ],
    buildWorked: (q) => ({
      worked: `ω = 2π / 0.90 = 6.98 rad s⁻¹; E_tot = ½mω²A² = ½(0.36)(6.98)²(0.045)² = ${fmt3(numQ(q, "totalEnergyMJ"), "mJ")}.`,
      markCriterion: `Finds total SHM energy E_tot = ${fmt3(numQ(q, "totalEnergyMJ"), "mJ")}.`,
    }),
  },
  {
    slug: "shm-energy-oscillation-freq",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "energy-time",
      amplitudeMm: 30,
      periodS: 0.64,
      massKg: 0.25,
      queryTimeS: 0.16,
    },
    targetQuantityKey: "energyFrequencyHz",
    hiddenQuantities: ["energyFrequencyHz", "frequencyHz"],
    requiredGivens: [{ name: "periodS", value: 0.64, unit: "s", source: "either" }],
    unit: "Hz",
    stem: "An undamped oscillator has oscillation period T = 0.64 s. What is the frequency with which its kinetic energy E_k oscillates between zero and E_tot?",
    buildDistractors: (q) => [
      { value: numQ(q, "frequencyHz"), rationale: "Gives the displacement frequency f = 1/T instead of 2f." },
      { value: numQ(q, "frequencyHz") / 2, rationale: "Halves f instead of doubling it." },
      { value: 2 * Math.PI * numQ(q, "frequencyHz"), rationale: "Computes angular frequency ω rather than linear energy frequency." },
    ],
    buildWorked: (q) => ({
      worked: `Displacement frequency f = 1 / 0.64 = 1.56 Hz; kinetic energy reaches maximum twice per oscillation, so f_E = 2f = ${fmt3(numQ(q, "energyFrequencyHz"), "Hz")}.`,
      markCriterion: `Determines kinetic energy oscillation frequency = ${fmt3(numQ(q, "energyFrequencyHz"), "Hz")}.`,
    }),
  },

  /* --- Plugin 7: al-cg-white-light-interference-grating (4 quant MCQs) --- */
  {
    slug: "white-slit-red-spacing",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.4,
      screenDistanceM: 2.2,
      violetNm: 420,
      redNm: 680,
      gratingLinesPerMm: 300,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    targetQuantityKey: "fringeSpacingRedMm",
    hiddenQuantities: ["fringeSpacingRedMm"],
    requiredGivens: [
      { name: "slitSeparationMm", value: 0.4, unit: "mm", source: "either" },
      { name: "screenDistanceM", value: 2.2, unit: "m", source: "either" },
      { name: "redNm", value: 680, unit: "nm", source: "stem" },
    ],
    unit: "mm",
    stem: "White light illuminates a Young's double slit of separation s = 0.40 mm located D = 2.20 m from a screen. Using w = λD / s, calculate the distance from the central white maximum to the first-order red fringe (λ = 680 nm).",
    buildDistractors: (q) => [
      { value: numQ(q, "fringeSpacingVioletMm"), rationale: "Substitutes the violet wavelength instead of red." },
      { value: (680e-9 * 0.4e-3) / 2.2 * 1e3, rationale: "Inverts D and s in w = λD/s." },
      { value: numQ(q, "fringeSpacingRedMm") * 0.5, rationale: "Halves the fringe spacing erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `w = λD / s = (680 × 10⁻⁹ × 2.20) / (0.40 × 10⁻³) = ${fmt3(numQ(q, "fringeSpacingRedMm"), "mm")}.`,
      markCriterion: `Calculates red fringe spacing w = ${fmt3(numQ(q, "fringeSpacingRedMm"), "mm")}.`,
    }),
  },
  {
    slug: "grating-first-order-spread",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 400,
      redNm: 700,
      gratingLinesPerMm: 600,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    },
    targetQuantityKey: "firstOrderSpreadDeg",
    hiddenQuantities: ["firstOrderSpreadDeg", "firstOrderVioletDeg", "firstOrderRedDeg"],
    requiredGivens: [
      { name: "gratingLinesPerMm", value: 600, source: "either" },
      { name: "violetNm", value: 400, unit: "nm", source: "stem" },
      { name: "redNm", value: 700, unit: "nm", source: "stem" },
    ],
    unit: "°",
    stem: "White light (400 nm violet to 700 nm red) strikes a diffraction grating with 600 lines mm⁻¹ at normal incidence. Calculate the angular width Δθ = θ_red − θ_violet of the entire first-order (n = 1) visible spectrum.",
    buildDistractors: (q) => [
      { value: numQ(q, "firstOrderRedDeg"), rationale: "Gives the red diffraction angle alone without subtracting the violet angle." },
      { value: numQ(q, "firstOrderVioletDeg"), rationale: "Gives the violet diffraction angle alone." },
      { value: numQ(q, "firstOrderRedDeg") + numQ(q, "firstOrderVioletDeg"), rationale: "Adds the two angles instead of finding their difference." },
    ],
    buildWorked: (q) => ({
      worked: `d = 1 / (600 × 10³) = 1.667 × 10⁻⁶ m; θ_violet = sin⁻¹(400 × 10⁻⁹ / d) = 13.9°; θ_red = sin⁻¹(700 × 10⁻⁹ / d) = 24.8°; Δθ = ${fmt3(numQ(q, "firstOrderSpreadDeg"), "°")}.`,
      markCriterion: `Finds first-order angular spread = ${fmt3(numQ(q, "firstOrderSpreadDeg"), "°")}.`,
    }),
  },
  {
    slug: "two-source-sound-wavelength",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "two-source-sound",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 410,
      redNm: 650,
      gratingLinesPerMm: 400,
      sourceFreqHz: 1360,
      waveSpeedMPerS: 340,
      pathDiffM: 0.625,
    },
    targetQuantityKey: "pathDiffWavelengths",
    hiddenQuantities: ["pathDiffWavelengths", "twoSourceWavelengthM"],
    requiredGivens: [
      { name: "sourceFreqHz", value: 1360, unit: "Hz", source: "stem" },
      { name: "waveSpeedMPerS", value: 340, unit: "m s⁻¹", source: "stem" },
      { name: "pathDiffM", value: 0.625, unit: "m", source: "stem" },
    ],
    unit: "λ",
    stem: "Two coherent loudspeakers emit 1360 Hz sound waves (speed 340 m s⁻¹). At detector position P, the path difference |S₂P − S₁P| is 0.625 m. Express this path difference in wavelengths λ (identifying a destructive minimum).",
    buildDistractors: (q) => [
      { value: 0.625 * (340 / 1360), rationale: "Multiplies path difference by λ instead of dividing by λ." },
      { value: 0.625 / (1360 / 340), rationale: "Inverts c/f when computing wavelength." },
      { value: numQ(q, "pathDiffWavelengths") * 2, rationale: "Doubles the path difference ratio." },
    ],
    buildWorked: (q) => ({
      worked: `λ = c / f = 340 / 1360 = 0.250 m; Δl / λ = 0.625 / 0.250 = ${fmt3(numQ(q, "pathDiffWavelengths"), "λ")} (half-integer → destructive minimum).`,
      markCriterion: `Finds path difference = ${fmt3(numQ(q, "pathDiffWavelengths"), "λ")}.`,
    }),
  },
  {
    slug: "grating-max-order-red",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 410,
      redNm: 640,
      gratingLinesPerMm: 450,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    },
    targetQuantityKey: "firstOrderRedDeg",
    hiddenQuantities: ["firstOrderRedDeg"],
    requiredGivens: [
      { name: "gratingLinesPerMm", value: 450, source: "either" },
      { name: "redNm", value: 640, unit: "nm", source: "stem" },
    ],
    unit: "°",
    stem: "Red light of wavelength 640 nm is incident normally on a diffraction grating ruled with 450 lines mm⁻¹. Calculate the diffraction angle θ₁ of the first-order (n = 1) maximum.",
    buildDistractors: (q) => [
      { value: numQ(q, "firstOrderVioletDeg"), rationale: "Substitutes violet wavelength instead of 640 nm red." },
      { value: (Math.asin(2 * 640e-9 * 450e3) * 180) / Math.PI, rationale: "Calculates the second-order angle (n = 2) instead of first order." },
      { value: 640e-9 * 450e3 * 100, rationale: "Forgets to take the inverse sine." },
    ],
    buildWorked: (q) => ({
      worked: `d = 1 / (450 × 10³) = 2.22 × 10⁻⁶ m; sin θ₁ = 640 × 10⁻⁹ / (2.22 × 10⁻⁶) = 0.288; θ₁ = ${fmt3(numQ(q, "firstOrderRedDeg"), "°")}.`,
      markCriterion: `Finds θ₁ = ${fmt3(numQ(q, "firstOrderRedDeg"), "°")}.`,
    }),
  },

  /* --- Plugin 8: al-cg-stationary-wave-superposition (4 quant MCQs) --- */
  {
    slug: "stat-wave-microwave-wavelength",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "microwave-reflector",
      wavelengthCm: 3.2,
      amplitudeCm: 1.0,
      nodeCountSpan: 5,
      waveSpeedMPerS: 3.0e8,
    },
    targetQuantityKey: "wavelengthCm",
    hiddenQuantities: ["wavelengthCm", "nodeSpacingCm"],
    requiredGivens: [
      { name: "nodeCountSpan", value: 5, source: "either" },
    ],
    unit: "cm",
    stem: "In the microwave stationary-wave setup shown, a probe moves 8.0 cm between the 1st minimum and the 6th minimum (spanning 5 consecutive node-to-node intervals). Calculate the wavelength λ of the microwaves.",
    buildDistractors: () => [
      { value: 8.0 / 5, rationale: "Confuses node-to-node separation (λ/2) with full wavelength λ." },
      { value: (2 * 8.0) / 6, rationale: "Divides by the number of minima (6) instead of the number of intervals (5)." },
      { value: 8.0 / 2, rationale: "Assumes the entire 8.0 cm span equals two wavelengths." },
    ],
    buildWorked: (q) => ({
      worked: `5 × (λ/2) = 8.0 cm → λ/2 = 1.60 cm → λ = ${fmt3(numQ(q, "wavelengthCm"), "cm")}.`,
      markCriterion: `Determines microwave wavelength λ = ${fmt3(numQ(q, "wavelengthCm"), "cm")}.`,
    }),
  },
  {
    slug: "stat-wave-microwave-freq-ghz",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "microwave-reflector",
      wavelengthCm: 2.8,
      amplitudeCm: 1.0,
      nodeCountSpan: 6,
      waveSpeedMPerS: 3.0e8,
    },
    targetQuantityKey: "frequencyGHz",
    hiddenQuantities: ["frequencyGHz", "frequencyHz", "wavelengthCm"],
    requiredGivens: [{ name: "nodeCountSpan", value: 6, source: "either" }],
    unit: "GHz",
    stem: "A microwave probe moves 8.4 cm across 6 consecutive node-to-node intervals in front of a flat metal reflector. Taking c = 3.00 × 10⁸ m s⁻¹, calculate the frequency of the microwave transmitter in GHz.",
    buildDistractors: (q) => [
      { value: numQ(q, "frequencyGHz") * 2, rationale: "Treats node-to-node spacing 1.4 cm as a full wavelength, doubling the frequency." },
      { value: numQ(q, "frequencyGHz") / 2, rationale: "Halves the frequency erroneously." },
      { value: (3.0e8 / 0.084) / 1e9, rationale: "Uses the entire 8.4 cm span as one wavelength." },
    ],
    buildWorked: (q) => ({
      worked: `λ/2 = 8.4 / 6 = 1.40 cm → λ = 2.80 cm = 0.0280 m; f = 3.00 × 10⁸ / 0.0280 = ${fmt3(numQ(q, "frequencyGHz"), "GHz")}.`,
      markCriterion: `Finds microwave frequency f = ${fmt3(numQ(q, "frequencyGHz"), "GHz")}.`,
    }),
  },
  {
    slug: "stat-wave-antinode-amplitude",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 40,
      amplitudeCm: 3.4,
      nodeCountSpan: 3,
      waveSpeedMPerS: 80,
    },
    targetQuantityKey: "antinodeAmplitudeCm",
    hiddenQuantities: ["antinodeAmplitudeCm"],
    requiredGivens: [{ name: "amplitudeCm", value: 3.4, unit: "cm", source: "stem" }],
    unit: "cm",
    stem: "Two identical progressive waves, each of amplitude 3.4 cm, travel in opposite directions along a string and superpose to form the stationary wave shown. What is the maximum amplitude of oscillation at an antinode?",
    buildDistractors: () => [
      { value: 3.4, rationale: "Assumes antinode amplitude equals a single progressive wave amplitude." },
      { value: 3.4 * 4, rationale: "Confuses amplitude with peak-to-peak excursion (4A_p)." },
      { value: 3.4 * Math.SQRT2, rationale: "Uses a √2 factor instead of direct constructive superposition 2A_p." },
    ],
    buildWorked: (q) => ({
      worked: `At an antinode, both waves arrive in phase at t = 0 and t = T/2, giving A_antinode = 2 × 3.4 = ${fmt3(numQ(q, "antinodeAmplitudeCm"), "cm")}.`,
      markCriterion: `Computes antinode amplitude = ${fmt3(numQ(q, "antinodeAmplitudeCm"), "cm")}.`,
    }),
  },
  {
    slug: "stat-wave-first-harmonic-freq",
    kind: "al-cg-stationary-wave-superposition",
    subtopic: "3.3.1",
    conceptId: "stationary-wave-superposition",
    templateArchetype: "al-cg-stationary-wave-superposition",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 75,
      amplitudeCm: 2.0,
      nodeCountSpan: 3,
      waveSpeedMPerS: 105,
    },
    targetQuantityKey: "frequencyHz",
    hiddenQuantities: ["frequencyHz", "wavelengthCm"],
    requiredGivens: [{ name: "waveSpeedMPerS", value: 105, unit: "m s⁻¹", source: "stem" }],
    unit: "Hz",
    stem: "Transverse waves travel along a taut guitar string of vibrating length 37.5 cm at speed 105 m s⁻¹. Calculate the first-harmonic frequency of the string.",
    buildDistractors: (q) => [
      { value: 105 / 0.375, rationale: "Sets λ = L instead of λ = 2L for the first harmonic." },
      { value: numQ(q, "frequencyHz") / 2, rationale: "Sets λ = 4L (closed-pipe condition) instead of λ = 2L." },
      { value: 105 * 0.75, rationale: "Multiplies wave speed by wavelength instead of dividing." },
    ],
    buildWorked: (q) => ({
      worked: `For the first harmonic on a string fixed at both ends, λ = 2L = 0.750 m; f₁ = v / λ = 105 / 0.750 = ${fmt3(numQ(q, "frequencyHz"), "Hz")}.`,
      markCriterion: `Calculates first-harmonic frequency = ${fmt3(numQ(q, "frequencyHz"), "Hz")}.`,
    }),
  },

  /* --- Plugin 9: al-cg-cyclotron-cro-mains (5 quant MCQs) --- */
  {
    slug: "cyclotron-rf-freq-mhz",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.25,
      deeRadiusM: 0.48,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 45,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "cyclotronFreqMHz",
    hiddenQuantities: ["cyclotronFreqMHz", "cyclotronFreqHz"],
    requiredGivens: [{ name: "magneticFieldT", value: 1.25, unit: "T", source: "either" }],
    unit: "MHz",
    stem: "A hospital cyclotron accelerates protons (m = 1.673 × 10⁻²⁷ kg, Q = 1.60 × 10⁻¹⁹ C) in a uniform magnetic flux density B = 1.25 T. Calculate the constant RF alternating frequency f = BQ / (2πm) in MHz.",
    buildDistractors: (q) => [
      { value: numQ(q, "cyclotronFreqMHz") * 2, rationale: "Uses BQ/(πm), confusing half-period with full period." },
      { value: numQ(q, "cyclotronFreqMHz") * 2 * Math.PI, rationale: "Computes angular frequency ω = BQ/m instead of linear frequency f." },
      { value: numQ(q, "cyclotronFreqMHz") * 0.5, rationale: "Halves the frequency erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `f = (1.25 × 1.60 × 10⁻¹⁹) / (2π × 1.673 × 10⁻²⁷) = ${fmt3(numQ(q, "cyclotronFreqMHz"), "MHz")}.`,
      markCriterion: `Computes cyclotron RF frequency f = ${fmt3(numQ(q, "cyclotronFreqMHz"), "MHz")}.`,
    }),
  },
  {
    slug: "cyclotron-exit-ke-mev",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.1,
      deeRadiusM: 0.45,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 40,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "exitKeMeV",
    hiddenQuantities: ["exitKeMeV", "exitKeJ", "exitSpeedMPerS"],
    requiredGivens: [
      { name: "magneticFieldT", value: 1.1, unit: "T", source: "either" },
      { name: "deeRadiusM", value: 0.45, unit: "m", source: "either" },
    ],
    unit: "MeV",
    stem: "Protons (m = 1.673 × 10⁻²⁷ kg, Q = 1.60 × 10⁻¹⁹ C) spiral inside a cyclotron with B = 1.10 T and exit at maximum dee radius R = 0.45 m. Calculate the non-relativistic exit kinetic energy of each proton in MeV.",
    buildDistractors: (q) => [
      { value: numQ(q, "exitKeMeV") * 2, rationale: "Omits the factor of ½ in E_k = ½mv² = B²Q²R²/(2m)." },
      { value: numQ(q, "exitKeMeV") / 0.45, rationale: "Fails to square the exit radius R." },
      { value: numQ(q, "exitKeMeV") * 0.5, rationale: "Halves the exit energy erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `v = BQR/m = 4.73 × 10⁷ m s⁻¹; E_k = ½mv² / (1.60 × 10⁻¹³) = ${fmt3(numQ(q, "exitKeMeV"), "MeV")}.`,
      markCriterion: `Finds proton exit kinetic energy = ${fmt3(numQ(q, "exitKeMeV"), "MeV")}.`,
    }),
  },
  {
    slug: "cro-dc-voltage-reading",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-dc",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 2.5,
      croDcShiftDiv: 2.8,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "croDcVoltageV",
    hiddenQuantities: ["croDcVoltageV"],
    requiredGivens: [
      { name: "croYGainVPerDiv", value: 2.5, source: "either" },
      { name: "croDcShiftDiv", value: 2.8, source: "either" },
    ],
    unit: "V",
    stem: "When a DC battery pack is connected to a CRO set to a Y-gain of 2.5 V div⁻¹, the horizontal trace shifts upward by 2.8 divisions above the 0 V line. What is the DC potential difference of the battery pack?",
    buildDistractors: () => [
      { value: 2.8 / 2.5, rationale: "Divides divisions by Y-gain instead of multiplying." },
      { value: 2.5 * 2.8 / Math.SQRT2, rationale: "Divides a steady DC reading by √2 as if it were sinusoidal AC." },
      { value: 2.5 * 2.8 * 2, rationale: "Doubles the deflection erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `V_DC = (2.8 div) × (2.5 V div⁻¹) = ${fmt3(numQ(q, "croDcVoltageV"), "V")}.`,
      markCriterion: `Determines DC voltage = ${fmt3(numQ(q, "croDcVoltageV"), "V")}.`,
    }),
  },
  {
    slug: "uk-mains-peak-voltage",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-mains",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 100,
      croDcShiftDiv: 0,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "mainsPeakV",
    hiddenQuantities: ["mainsPeakV", "mainsPeakToPeakV"],
    requiredGivens: [{ name: "mainsVrmsV", value: 230, unit: "V", source: "stem" }],
    unit: "V",
    stem: "The UK domestic mains electricity supply has an RMS voltage of 230 V at 50 Hz. Calculate the peak voltage V₀ reached on each half-cycle of the oscilloscope waveform.",
    buildDistractors: (q) => [
      { value: 230 / Math.SQRT2, rationale: "Divides by √2 instead of multiplying by √2." },
      { value: numQ(q, "mainsPeakToPeakV"), rationale: "Calculates the peak-to-peak voltage (2V₀) instead of peak voltage V₀." },
      { value: 230 * 2, rationale: "Doubles V_rms instead of multiplying by √2." },
    ],
    buildWorked: (q) => ({
      worked: `V₀ = √2 × V_rms = √2 × 230 = ${fmt3(numQ(q, "mainsPeakV"), "V")}.`,
      markCriterion: `Computes UK mains peak voltage V₀ = ${fmt3(numQ(q, "mainsPeakV"), "V")}.`,
    }),
  },
  {
    slug: "uk-mains-peak-to-peak-voltage",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-mains",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 100,
      croDcShiftDiv: 0,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "mainsPeakToPeakV",
    hiddenQuantities: ["mainsPeakToPeakV", "mainsPeakV"],
    requiredGivens: [{ name: "mainsVrmsV", value: 230, unit: "V", source: "stem" }],
    unit: "V",
    stem: "An isolation probe displays the UK 230 V RMS, 50 Hz sinusoidal mains waveform on an oscilloscope screen. What is the full peak-to-peak voltage swing from negative trough to positive crest?",
    buildDistractors: (q) => [
      { value: numQ(q, "mainsPeakV"), rationale: "Reports peak voltage V₀ instead of peak-to-peak 2V₀." },
      { value: 230 * 2, rationale: "Doubles V_rms without converting to peak amplitude via √2." },
      { value: 230 / Math.SQRT2, rationale: "Divides V_rms by √2." },
    ],
    buildWorked: (q) => ({
      worked: `V_p-p = 2 V₀ = 2√2 × 230 = ${fmt3(numQ(q, "mainsPeakToPeakV"), "V")}.`,
      markCriterion: `Calculates UK mains peak-to-peak voltage = ${fmt3(numQ(q, "mainsPeakToPeakV"), "V")}.`,
    }),
  },

  /* --- Plugin 10: al-cg-molar-decay-c14-critical-mass (5 quant MCQs) --- */
  {
    slug: "molar-nuclei-count",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 3.6,
      molarMassGPerMol: 60,
      halfLifeSeconds: 1.66e8,
      c14LivingCpm: 16.0,
      c14SampleCpm: 6.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    targetQuantityKey: "numberOfNuclei",
    hiddenQuantities: ["numberOfNuclei", "moles"],
    requiredGivens: [
      { name: "sampleMassMg", value: 3.6, unit: "mg", source: "either" },
      { name: "molarMassGPerMol", value: 60, source: "either" },
    ],
    stem: "A pure cobalt-60 sample has mass 3.6 mg and molar mass 60 g mol⁻¹. Taking N_A = 6.02 × 10²³ mol⁻¹, calculate the number of undecayed Co-60 nuclei N in the sample.",
    buildDistractors: (q) => [
      { value: numQ(q, "numberOfNuclei") * 1000, rationale: "Forgets to convert milligrams into grams before dividing by 60 g mol⁻¹." },
      { value: (60 / 3.6e-3) * 6.02e23, rationale: "Inverts m/M as M/m." },
      { value: numQ(q, "numberOfNuclei") * 60, rationale: "Multiplies by molar mass instead of dividing." },
    ],
    buildWorked: (q) => ({
      worked: `n = (3.6 × 10⁻³ g) / (60 g mol⁻¹) = 6.0 × 10⁻⁵ mol; N = n N_A = ${fmt3(numQ(q, "numberOfNuclei"))}.`,
      markCriterion: `Computes number of nuclei N = ${fmt3(numQ(q, "numberOfNuclei"))}.`,
    }),
  },
  {
    slug: "molar-initial-activity-bq",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 1.5,
      molarMassGPerMol: 90,
      halfLifeSeconds: 9.09e8,
      c14LivingCpm: 16.0,
      c14SampleCpm: 6.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    targetQuantityKey: "initialActivityBq",
    hiddenQuantities: ["initialActivityBq", "numberOfNuclei", "decayConstantPerS"],
    requiredGivens: [
      { name: "sampleMassMg", value: 1.5, unit: "mg", source: "either" },
      { name: "molarMassGPerMol", value: 90, source: "either" },
      { name: "halfLifeSeconds", value: 9.09e8, unit: "s", source: "stem" },
    ],
    unit: "Bq",
    stem: "A 1.50 mg sample of strontium-90 (molar mass 90 g mol⁻¹) has half-life 9.09 × 10⁸ s. Taking N_A = 6.02 × 10²³ mol⁻¹, calculate the activity of the sample in becquerels (Bq).",
    buildDistractors: (q) => [
      { value: numQ(q, "initialActivityBq") / Math.LN2, rationale: "Uses N / T₁/₂ and omits ln 2." },
      { value: numQ(q, "initialActivityBq") * 1000, rationale: "Fails to convert 1.50 mg into grams." },
      { value: numQ(q, "numberOfNuclei"), rationale: "Stops at N without multiplying by λ." },
    ],
    buildWorked: (q) => ({
      worked: `N = (1.50 × 10⁻³ / 90) × 6.02 × 10²³ = 1.003 × 10¹⁹; λ = ln 2 / (9.09 × 10⁸) = 7.625 × 10⁻¹⁰ s⁻¹; A = λN = ${fmt3(numQ(q, "initialActivityBq"), "Bq")}.`,
      markCriterion: `Calculates activity A = λN = ${fmt3(numQ(q, "initialActivityBq"), "Bq")}.`,
    }),
  },
  {
    slug: "c14-archaeological-age",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "c14-dating",
      sampleMassMg: 5.0,
      molarMassGPerMol: 14,
      halfLifeSeconds: 1.81e11,
      c14LivingCpm: 16.0,
      c14SampleCpm: 5.4,
      c14HalfLifeYr: 5730,
      probWindowS: 60,
    },
    targetQuantityKey: "c14AgeYears",
    hiddenQuantities: ["c14AgeYears", "c14LambdaPerYr"],
    requiredGivens: [
      { name: "c14LivingCpm", value: 16.0, source: "either" },
      { name: "c14SampleCpm", value: 5.4, source: "either" },
      { name: "c14HalfLifeYr", value: 5730, unit: "yr", source: "either" },
    ],
    unit: "yr",
    stem: "Living wood exhibits a carbon-14 count rate of 16.0 min⁻¹ per gram of carbon. An ancient oak beam gives a corrected count rate of 5.40 min⁻¹ per gram. Taking T₁/₂ = 5730 yr, calculate the age of the oak beam.",
    buildDistractors: (q) => [
      { value: (16.0 / 5.4) * 5730, rationale: "Treats the ratio A₀/A linearly as the number of half-lives instead of taking logarithms." },
      { value: Math.log10(16.0 / 5.4) / (Math.LN2 / 5730), rationale: "Uses log₁₀ instead of natural logarithm ln." },
      { value: numQ(q, "c14AgeYears") * Math.LN2, rationale: "Omits division by ln 2 when converting half-lives to years." },
    ],
    buildWorked: (q) => ({
      worked: `λ = ln 2 / 5730 = 1.210 × 10⁻⁴ yr⁻¹; t = ln(16.0 / 5.40) / λ = ${fmt3(numQ(q, "c14AgeYears"), "yr")}.`,
      markCriterion: `Determines radiocarbon age = ${fmt3(numQ(q, "c14AgeYears"), "yr")}.`,
    }),
  },
  {
    slug: "prob-expected-decays-window",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 0.2,
      molarMassGPerMol: 238,
      halfLifeSeconds: 1.41e17,
      c14LivingCpm: 16.0,
      c14SampleCpm: 8.0,
      c14HalfLifeYr: 5730,
      probWindowS: 600,
    },
    targetQuantityKey: "expectedDecaysInWindow",
    hiddenQuantities: ["expectedDecaysInWindow", "initialActivityBq", "numberOfNuclei"],
    requiredGivens: [
      { name: "sampleMassMg", value: 0.2, unit: "mg", source: "either" },
      { name: "molarMassGPerMol", value: 238, source: "either" },
      { name: "halfLifeSeconds", value: 1.41e17, unit: "s", source: "stem" },
      { name: "probWindowS", value: 600, unit: "s", source: "stem" },
    ],
    stem: "A 0.20 mg sample of uranium-238 (molar mass 238 g mol⁻¹, T₁/₂ = 1.41 × 10¹⁷ s) is monitored for 600 s. Taking N_A = 6.02 × 10²³ mol⁻¹, calculate the expected number of nuclear decays during this 600 s window.",
    buildDistractors: (q) => [
      { value: numQ(q, "initialActivityBq"), rationale: "Gives decays per second (activity in Bq) without multiplying by 600 s." },
      { value: numQ(q, "expectedDecaysInWindow") / Math.LN2, rationale: "Omits ln 2 when computing λ = ln 2 / T₁/₂." },
      { value: numQ(q, "expectedDecaysInWindow") * 1000, rationale: "Fails to convert 0.20 mg into grams." },
    ],
    buildWorked: (q) => ({
      worked: `N = (0.20×10⁻³/238)×6.02×10²³ = 5.06 × 10¹⁷; λ = ln 2 / (1.41×10¹⁷) = 4.92 × 10⁻¹⁸ s⁻¹; ΔN = λNΔt = ${fmt3(numQ(q, "expectedDecaysInWindow"))}.`,
      markCriterion: `Finds expected number of decays = ${fmt3(numQ(q, "expectedDecaysInWindow"))}.`,
    }),
  },
  {
    slug: "c14-remaining-fraction-age",
    kind: "al-cg-molar-decay-c14-critical-mass",
    subtopic: "3.8",
    conceptId: "molar-decay-radiocarbon-critical-mass",
    templateArchetype: "al-cg-molar-decay-c14-critical-mass",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "c14-dating",
      sampleMassMg: 4.0,
      molarMassGPerMol: 14,
      halfLifeSeconds: 1.81e11,
      c14LivingCpm: 15.2,
      c14SampleCpm: 3.1,
      c14HalfLifeYr: 5730,
      probWindowS: 60,
    },
    targetQuantityKey: "c14AgeYears",
    hiddenQuantities: ["c14AgeYears"],
    requiredGivens: [
      { name: "c14LivingCpm", value: 15.2, source: "either" },
      { name: "c14SampleCpm", value: 3.1, source: "either" },
      { name: "c14HalfLifeYr", value: 5730, unit: "yr", source: "either" },
    ],
    unit: "yr",
    stem: "A sample of charred prehistoric bone gives a corrected carbon-14 count rate of 3.10 min⁻¹ per gram of carbon compared with 15.2 min⁻¹ per gram for modern bone. Given T₁/₂ = 5730 yr, calculate the age of the sample.",
    buildDistractors: (q) => [
      { value: (15.2 / 3.1) * 5730, rationale: "Multiplies A₀/A directly by T₁/₂ instead of using ln(A₀/A) / ln 2." },
      { value: Math.log10(15.2 / 3.1) * 5730 / Math.LN2, rationale: "Uses base-10 log instead of natural logarithm." },
      { value: numQ(q, "c14AgeYears") * 0.5, rationale: "Halves the elapsed age erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `t = 5730 × ln(15.2 / 3.10) / ln 2 = ${fmt3(numQ(q, "c14AgeYears"), "yr")}.`,
      markCriterion: `Calculates prehistoric bone age = ${fmt3(numQ(q, "c14AgeYears"), "yr")}.`,
    }),
  },

  /* --- Plugin 11: al-cg-curved-tangent-quadratic-recoil (5 quant MCQs) --- */
  {
    slug: "mech-curved-tangent-accel",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "curved-tangent",
      vTerminalMPerS: 36,
      tauS: 4.5,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 18,
      launchAngleDeg: 35,
      cliffHeightM: 25,
      weightN: 120,
      angleLeftDeg: 40,
      angleRightDeg: 50,
      mass1Kg: 1.2,
      mass2Kg: 3.0,
      speed1MPerS: 2.5,
    },
    targetQuantityKey: "instantaneousAccelMPerS2",
    hiddenQuantities: ["instantaneousAccelMPerS2", "averageAccelFromZeroMPerS2"],
    requiredGivens: [{ name: "tangentTimeS", value: 3.0, unit: "s", source: "either" }],
    unit: "m s⁻²",
    stem: "A tangent drawn to the curved velocity–time graph at t = 3.0 s passes through the points (0.0 s, 6.26 m s⁻¹) and (7.0 s, 34.99 m s⁻¹). Calculate the instantaneous acceleration of the falling body at t = 3.0 s.",
    buildDistractors: (q) => [
      { value: numQ(q, "averageAccelFromZeroMPerS2"), rationale: "Uses the origin chord v(3.0)/3.0 (average acceleration) instead of the tangent slope." },
      { value: 34.99 / 7.0, rationale: "Forgets to subtract the non-zero y-intercept 6.26 m s⁻¹ of the tangent." },
      { value: 7.0 / (34.99 - 6.26), rationale: "Inverts Δv/Δt as Δt/Δv." },
    ],
    buildWorked: (q) => ({
      worked: `a = Δv / Δt = (34.99 − 6.26) / (7.0 − 0.0) = ${fmt3(numQ(q, "instantaneousAccelMPerS2"), "m s⁻²")}.`,
      markCriterion: `Finds tangent gradient a = ${fmt3(numQ(q, "instantaneousAccelMPerS2"), "m s⁻²")}.`,
    }),
  },
  {
    slug: "mech-quadratic-cliff-time",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "quadratic-projectile",
      vTerminalMPerS: 30,
      tauS: 5.0,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 20,
      launchAngleDeg: 30,
      cliffHeightM: 35,
      weightN: 150,
      angleLeftDeg: 35,
      angleRightDeg: 55,
      mass1Kg: 0.8,
      mass2Kg: 2.4,
      speed1MPerS: 3.0,
    },
    targetQuantityKey: "quadraticFlightTimeS",
    hiddenQuantities: ["quadraticFlightTimeS", "horizontalRangeM"],
    requiredGivens: [
      { name: "launchSpeedMPerS", value: 20, unit: "m s⁻¹", source: "either" },
      { name: "launchAngleDeg", value: 30, unit: "°", source: "either" },
      { name: "cliffHeightM", value: 35, unit: "m", source: "either" },
    ],
    unit: "s",
    stem: "A rescue flare is launched at 20 m s⁻¹ at 30° above the horizontal from the edge of a 35 m high cliff overlooking the sea. Neglecting air resistance and taking g = 9.81 m s⁻², use the quadratic formula on s = ut + ½at² to find the total flight time until sea impact.",
    buildDistractors: () => [
      { value: Math.sqrt((2 * 35) / ALEVEL_G_MS2), rationale: "Ignores the upward initial vertical velocity u_y = 10 m s⁻¹ and uses √(2h/g)." },
      { value: (2 * 10) / ALEVEL_G_MS2, rationale: "Calculates only the time to return to cliff level (2u_y/g)." },
      { value: (-10 + Math.sqrt(100 + 4 * 4.905 * 35)) / 9.81, rationale: "Takes the magnitude of the negative root (reversing the sign of u_y)." },
    ],
    buildWorked: (q) => ({
      worked: `u_y = 20 sin 30° = 10.0 m s⁻¹; −35 = 10.0t − 4.905t² → 4.905t² − 10.0t − 35 = 0; t = (10.0 + √(100 + 686.7)) / 9.81 = ${fmt3(numQ(q, "quadraticFlightTimeS"), "s")}.`,
      markCriterion: `Solves quadratic SUVAT equation to find t = ${fmt3(numQ(q, "quadraticFlightTimeS"), "s")}.`,
    }),
  },
  {
    slug: "mech-quadratic-cliff-range",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "quadratic-projectile",
      vTerminalMPerS: 30,
      tauS: 5.0,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 28,
      weightN: 150,
      angleLeftDeg: 35,
      angleRightDeg: 55,
      mass1Kg: 0.8,
      mass2Kg: 2.4,
      speed1MPerS: 3.0,
    },
    targetQuantityKey: "horizontalRangeM",
    hiddenQuantities: ["horizontalRangeM", "quadraticFlightTimeS"],
    requiredGivens: [
      { name: "launchSpeedMPerS", value: 16, unit: "m s⁻¹", source: "either" },
      { name: "launchAngleDeg", value: 40, unit: "°", source: "either" },
      { name: "cliffHeightM", value: 28, unit: "m", source: "either" },
    ],
    unit: "m",
    stem: "A stone is thrown from a 28 m cliff at 16 m s⁻¹ at 40° above the horizontal (g = 9.81 m s⁻², no air resistance). By solving the vertical quadratic equation for flight time, calculate the horizontal distance from the cliff base where the stone hits the water.",
    buildDistractors: (q) => [
      { value: (16 * 16 * Math.sin((80 * Math.PI) / 180)) / ALEVEL_G_MS2, rationale: "Uses the level-ground range formula u² sin(2θ)/g, ignoring the 28 m cliff drop." },
      { value: 16 * Math.cos((40 * Math.PI) / 180) * Math.sqrt((2 * 28) / ALEVEL_G_MS2), rationale: "Uses drop time √(2h/g) instead of solving the quadratic with upward u_y." },
      { value: 16 * Math.sin((40 * Math.PI) / 180) * numQ(q, "quadraticFlightTimeS"), rationale: "Multiplies flight time by u sin θ instead of u cos θ." },
    ],
    buildWorked: (q) => ({
      worked: `u_y = 16 sin 40° = 10.28 m s⁻¹, u_x = 16 cos 40° = 12.26 m s⁻¹; 4.905t² − 10.28t − 28 = 0 → t = 3.66 s; range = 12.26 × 3.66 = ${fmt3(numQ(q, "horizontalRangeM"), "m")}.`,
      markCriterion: `Calculates horizontal range = ${fmt3(numQ(q, "horizontalRangeM"), "m")}.`,
    }),
  },
  {
    slug: "mech-force-triangle-tension1",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "force-triangle",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 240,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.5,
      mass2Kg: 4.5,
      speed1MPerS: 2.4,
    },
    targetQuantityKey: "tension1N",
    hiddenQuantities: ["tension1N", "tension2N"],
    requiredGivens: [
      { name: "weightN", value: 240, unit: "N", source: "either" },
      { name: "angleLeftDeg", value: 30, unit: "°", source: "either" },
      { name: "angleRightDeg", value: 60, unit: "°", source: "either" },
    ],
    unit: "N",
    stem: "A 240 N traffic signal hangs in equilibrium from two cables making angles of 30° (left cable T₁) and 60° (right cable T₂) below the horizontal ceiling, forming a closed right-angled vector triangle. Calculate the tension T₁ in the left cable.",
    buildDistractors: (q) => [
      { value: numQ(q, "tension2N"), rationale: "Computes T₂ = W cos 30° instead of T₁ = W cos 60°." },
      { value: 240 / Math.sin((30 * Math.PI) / 180), rationale: "Assumes T₁ supports the entire 240 N weight vertically alone." },
      { value: 240 * Math.tan((30 * Math.PI) / 180), rationale: "Uses tan 30° instead of sin 30° in the closed right-angled force triangle." },
    ],
    buildWorked: (q) => ({
      worked: `Since 30° + 60° = 90°, the two cables meet at 90° and T₁ = W sin 30° = 240 × 0.500 = ${fmt3(numQ(q, "tension1N"), "N")}.`,
      markCriterion: `Finds cable tension T₁ = ${fmt3(numQ(q, "tension1N"), "N")}.`,
    }),
  },
  {
    slug: "mech-recoil-speed2",
    kind: "al-cg-curved-tangent-quadratic-recoil",
    subtopic: "3.4.1",
    conceptId: "curved-tangent-quadratic-recoil",
    templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "recoil-explosion",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.4,
      mass2Kg: 3.5,
      speed1MPerS: 2.8,
    },
    targetQuantityKey: "recoilSpeed2MPerS",
    hiddenQuantities: ["recoilSpeed2MPerS", "ke2J"],
    requiredGivens: [
      { name: "mass1Kg", value: 1.4, unit: "kg", source: "either" },
      { name: "mass2Kg", value: 3.5, unit: "kg", source: "either" },
      { name: "speed1MPerS", value: 2.8, unit: "m s⁻¹", source: "either" },
    ],
    unit: "m s⁻¹",
    stem: "Two stationary trolleys of masses m₁ = 1.4 kg and m₂ = 3.5 kg on a frictionless track are pushed apart by an internal spring. Trolley 1 moves left at 2.8 m s⁻¹. Calculate the recoil speed v₂ of trolley 2 to the right.",
    buildDistractors: () => [
      { value: (3.5 * 2.8) / 1.4, rationale: "Inverts the mass ratio m₂/m₁ instead of m₁/m₂." },
      { value: 2.8 * Math.sqrt(1.4 / 3.5), rationale: "Assumes equal kinetic energies rather than equal momentum magnitudes." },
      { value: (1.4 * 2.8) / (1.4 + 3.5), rationale: "Divides by total mass m₁ + m₂ as if this were an inelastic coalescence." },
    ],
    buildWorked: (q) => ({
      worked: `By momentum conservation from rest, m₁v₁ = m₂v₂ → v₂ = (1.4 × 2.8) / 3.5 = ${fmt3(numQ(q, "recoilSpeed2MPerS"), "m s⁻¹")}.`,
      markCriterion: `Calculates recoil speed v₂ = ${fmt3(numQ(q, "recoilSpeed2MPerS"), "m s⁻¹")}.`,
    }),
  },

  /* --- Plugin 12: al-cg-units-repeatability-rp-polish (5 quant MCQs) --- */
  {
    slug: "units-kwh-to-mj",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 150,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
    targetQuantityKey: "energyMJ",
    hiddenQuantities: ["energyMJ", "energyJ", "energyKwh"],
    requiredGivens: [
      { name: "powerKw", value: 2.4, unit: "kW", source: "either" },
      { name: "durationHours", value: 3.5, unit: "h", source: "either" },
    ],
    unit: "MJ",
    stem: "An electric workshop heater rated at 2.4 kW operates continuously for 3.5 hours. Convert the total electrical energy transferred into megajoules (MJ).",
    buildDistractors: (q) => [
      { value: numQ(q, "energyKwh"), rationale: "Leaves the answer in kilowatt-hours without multiplying by 3.6 MJ (kW h)⁻¹." },
      { value: 2.4 * 3.5 * 60 / 1000, rationale: "Multiplies hours by 60 instead of 3600 seconds." },
      { value: numQ(q, "energyMJ") / 3.6, rationale: "Divides by 3.6 instead of multiplying." },
    ],
    buildWorked: (q) => ({
      worked: `E = 2.4 kW × 3.5 h = 8.40 kW h; since 1 kW h = 3.60 MJ, E = 8.40 × 3.60 = ${fmt3(numQ(q, "energyMJ"), "MJ")}.`,
      markCriterion: `Converts kW h to MJ accurately: ${fmt3(numQ(q, "energyMJ"), "MJ")}.`,
    }),
  },
  {
    slug: "rp1-varying-mu-freq",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.3.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.0,
      durationHours: 2.0,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 2.25,
      rp1Freq1Hz: 180,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
    targetQuantityKey: "rp1Freq2Hz",
    hiddenQuantities: ["rp1Freq2Hz"],
    requiredGivens: [
      { name: "rp1Freq1Hz", value: 180, unit: "Hz", source: "stem" },
      { name: "rp1MuRatio", value: 2.25, source: "stem" },
    ],
    unit: "Hz",
    stem: "In AQA Required Practical 1, a light nylon string vibrates at a first-harmonic frequency of 180 Hz. It is replaced by a thicker string of mass per unit length 2.25 times greater while keeping the vibrating length L and tension T identical. Calculate the new first-harmonic frequency.",
    buildDistractors: () => [
      { value: 180 / 2.25, rationale: "Assumes f₁ ∝ 1/μ instead of f₁ ∝ 1/√μ." },
      { value: 180 * Math.sqrt(2.25), rationale: "Multiplies by √2.25 instead of dividing." },
      { value: 180 * 2.25, rationale: "Assumes f₁ is directly proportional to μ." },
    ],
    buildWorked: (q) => ({
      worked: `Since f₁ = (1/2L)√(T/μ) ∝ 1/√μ, f₁' = 180 / √2.25 = 180 / 1.50 = ${fmt3(numQ(q, "rp1Freq2Hz"), "Hz")}.`,
      markCriterion: `Finds new first-harmonic frequency = ${fmt3(numQ(q, "rp1Freq2Hz"), "Hz")}.`,
    }),
  },
  {
    slug: "rp5-resistivity-calc",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.5.1",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp5-ammeter-voltmeter",
      supplyVoltageV: 6.0,
      resistanceKOhm: 100,
      capacitanceUf: 470,
      chargeTimeS: 30,
      powerKw: 1.8,
      durationHours: 2.5,
      rp10CurrentA: 2.5,
      rp10LengthCm: 8.0,
      rp10FieldMt: 60,
      rp1MuRatio: 2.25,
      rp1Freq1Hz: 120,
      rp5AmmeterA: 0.32,
      rp5VoltmeterV: 1.92,
      rp5LengthM: 0.8,
      rp5DiameterMm: 0.28,
    },
    targetQuantityKey: "rp5ResistivityOhmM",
    hiddenQuantities: ["rp5ResistivityOhmM", "rp5ResistanceOhm", "rp5AreaM2"],
    requiredGivens: [
      { name: "rp5AmmeterA", value: 0.32, unit: "A", source: "either" },
      { name: "rp5VoltmeterV", value: 1.92, unit: "V", source: "either" },
      { name: "rp5LengthM", value: 0.8, unit: "m", source: "either" },
      { name: "rp5DiameterMm", value: 0.28, unit: "mm", source: "either" },
    ],
    unit: "Ω m",
    stem: "In the RP5 circuit shown, a 0.80 m length of uniform wire of micrometer diameter 0.28 mm carries a series ammeter reading of 0.32 A and has a parallel voltmeter reading of 1.92 V across it. Calculate the resistivity ρ of the wire.",
    buildDistractors: (q) => [
      { value: numQ(q, "rp5ResistivityOhmM") * 4, rationale: "Uses diameter d as radius r in A = πr², inflating area by a factor of 4." },
      { value: (1.92 / 0.32) * 0.8 / (Math.PI * 0.14e-3 ** 2), rationale: "Inverts RA/L as RL/A." },
      { value: numQ(q, "rp5ResistivityOhmM") * 0.5, rationale: "Halves the cross-sectional area erroneously." },
    ],
    buildWorked: (q) => ({
      worked: `R = 1.92 / 0.32 = 6.00 Ω; A = π(0.14 × 10⁻³)² = 6.16 × 10⁻⁸ m²; ρ = RA / L = ${fmt3(numQ(q, "rp5ResistivityOhmM"), "Ω m")}.`,
      markCriterion: `Computes wire resistivity ρ = ${fmt3(numQ(q, "rp5ResistivityOhmM"), "Ω m")}.`,
    }),
  },
  {
    slug: "rp9-charging-vc-at-t",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.7.4",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp9-charging",
      supplyVoltageV: 12.0,
      resistanceKOhm: 50,
      capacitanceUf: 800,
      chargeTimeS: 30,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 45,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 140,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.8,
      rp5LengthM: 0.6,
      rp5DiameterMm: 0.32,
    },
    targetQuantityKey: "vcAtTV",
    hiddenQuantities: ["vcAtTV", "residualVoltageV", "timeConstantTauS"],
    requiredGivens: [
      { name: "supplyVoltageV", value: 12.0, unit: "V", source: "either" },
      { name: "resistanceKOhm", value: 50, unit: "kΩ", source: "either" },
      { name: "capacitanceUf", value: 800, unit: "μF", source: "either" },
      { name: "chargeTimeS", value: 30, unit: "s", source: "stem" },
    ],
    unit: "V",
    stem: "In RP9, an uncharged 800 μF capacitor charges through a 50 kΩ resistor from a 12.0 V DC supply. Using V_C = V₀(1 − e^(−t/RC)), calculate the potential difference across the capacitor after 30 s.",
    buildDistractors: (q) => [
      { value: numQ(q, "residualVoltageV"), rationale: "Evaluates V₀ e^(−t/RC) (resistor p.d. / discharging formula) instead of V₀(1 − e^(−t/RC))." },
      { value: 12.0 * (30 / 40), rationale: "Assumes linear charging V_C = V₀(t/RC)." },
      { value: 12.0 * (1 - Math.exp(-40 / 30)), rationale: "Inverts the exponent t/(RC) as (RC)/t." },
    ],
    buildWorked: (q) => ({
      worked: `RC = (50 × 10³)(800 × 10⁻⁶) = 40.0 s; V_C = 12.0(1 − e^(−30/40)) = ${fmt3(numQ(q, "vcAtTV"), "V")}.`,
      markCriterion: `Calculates charging capacitor p.d. V_C = ${fmt3(numQ(q, "vcAtTV"), "V")}.`,
    }),
  },
  {
    slug: "rp9-charging-log-gradient-tau",
    kind: "al-cg-units-repeatability-rp-polish",
    subtopic: "3.7.4",
    conceptId: "units-repeatability-rp-polish",
    templateArchetype: "al-cg-units-repeatability-rp-polish",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp9-charging",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 25,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 45,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 140,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.8,
      rp5LengthM: 0.6,
      rp5DiameterMm: 0.32,
    },
    targetQuantityKey: "timeConstantTauS",
    hiddenQuantities: ["timeConstantTauS", "linearSlopeMagPerS"],
    requiredGivens: [{ name: "supplyVoltageV", value: 9.0, unit: "V", source: "either" }],
    unit: "s",
    stem: "During an RP9 charging experiment with a 9.0 V supply, a student plots ln(V₀ − V_C) against time t and obtains a straight line of gradient −0.03129 s⁻¹. Determine the RC time constant of the charging circuit.",
    buildDistractors: () => [
      { value: Math.LN2 / 0.03129, rationale: "Computes charging half-time (ln 2)/|gradient| instead of time constant 1/|gradient|." },
      { value: 0.03129 * 9.0, rationale: "Multiplies gradient by supply voltage V₀." },
      { value: 1 / (0.03129 * Math.LN2), rationale: "Divides erroneously by ln 2." },
    ],
    buildWorked: (q) => ({
      worked: `Since ln(V₀ − V_C) = ln(V₀) − t/(RC), gradient = −1/(RC) → RC = 1 / 0.03129 = ${fmt3(numQ(q, "timeConstantTauS"), "s")}.`,
      markCriterion: `Extracts time constant RC = ${fmt3(numQ(q, "timeConstantTauS"), "s")}.`,
    }),
  },
];

/* ========================================================================== */
/*  BANK 3: 7 AUTHENTIC 6-MARK LEVEL-OF-RESPONSE (LoR) QUESTIONS              */
/* ========================================================================== */

const LOR_SPECS: readonly LorSpec[] = [
  {
    slug: "rad-hazards-lor-01",
    kind: "al-cg-radiation-absorption-hazards",
    subtopic: "3.8",
    conceptId: "radiation-absorption-hazards",
    templateArchetype: "al-cg-radiation-absorption-hazards-lor",
    difficulty: "higher",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 24,
      openCpm: 924,
      paperCpm: 424,
      aluminiumCpm: 144,
      leadCpm: 54,
    },
    targetQuantityKey: "radiationHazardsLorAnchor",
    stem: "A technician receives an unlabelled radioactive source and uses the paper, aluminium, and lead absorber bench shown to identify its emissions before assessing industrial applications and safety controls.",
    partPrompt:
      "Describe how to identify whether the source emits alpha, beta, and/or gamma radiation using the absorber bench (including background correction), explain which emission suits thin aluminium-foil thickness monitoring, and evaluate key safety precautions and internal versus external hazards. [6 marks]",
    expectedAnswerSuffix:
      "Measure background count rate with the source removed and subtract it from every reading. A drop behind thin paper proves alpha emission; a further drop behind 3 mm aluminium proves beta emission; counts persisting behind aluminium and attenuated by 5 cm lead prove gamma emission. Beta radiation suits aluminium-foil monitoring because alpha is blocked and gamma is barely attenuated. Handle with long tongs, minimise exposure time, keep sources in lead-lined storage, and weigh medical diagnostic benefits against DNA ionisation risks (alpha most dangerous internally, gamma most dangerous externally).",
    workingSteps: [
      "Record background count rate over several minutes with source removed and subtract from all readings.",
      "Compare sequential drops behind thin paper (stops α), 3 mm Al (stops β), and 5 cm Pb (attenuates γ).",
      "Justify beta emitter for thin Al foil thickness gauging and long half-life stability.",
      "Contrast internal α hazard vs external γ hazard and state tongs/distance/shielding/time controls.",
    ],
    criteria6: [
      "L1: States measurement of background radiation with the source removed and subtraction from every count rate.",
      "L1: Correctly matches thin paper stopping α, ~3 mm aluminium stopping β, and thick lead attenuating γ.",
      "L2: Explains ionising power vs range in air hierarchy (α strongly ionising / ~5 cm; β moderate / ~1 m; γ weak / inverse-square).",
      "L2: Justifies beta radiation for thin aluminium-foil monitoring because α cannot penetrate and γ is barely attenuated.",
      "L3: Contrasts severe internal hazard of strongly ionising α against penetrating external hazard of γ and names natural background origins (radon, cosmic rays, rocks).",
      "L3: Specifies ALARA safety handling (long tongs, shielding, distance, brief exposure, lead-lined lockable box) and risk–benefit evaluation.",
    ],
  },
  {
    slug: "iter-modelling-lor-01",
    kind: "al-cg-iterative-rate-modelling",
    subtopic: "3.8",
    extraSubtopic: "3.7.4",
    conceptId: "iterative-rate-modelling",
    templateArchetype: "al-cg-iterative-rate-modelling-lor",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 2000,
      rateConstant: 0.1,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "iterativeLorAnchor",
    stem: "The figure illustrates a spreadsheet iterative model of radioactive decay (ΔN/Δt = −λN) alongside the analytical exponential curve N = N₀e^(−λt) and a tangent drawn to the curve.",
    partPrompt:
      "Explain how constant decay probability per unit time leads to exponential decay, describe how a spreadsheet iteratively solves ΔN/Δt = −λN step by step, explain why the iterative curve systematically underestimates the exact curve, and explain how to improve accuracy and extract λ graphically from a tangent. [6 marks]",
    expectedAnswerSuffix:
      "Because radioactive decay is spontaneous and random, every undecayed nucleus has the same constant decay probability λ per second, so the rate of decay ΔN/Δt is proportional to N. A spreadsheet fixes a small step Δt, computes ΔN = −λNΔt from the current row, and sets N_next = N + ΔN. Because the gradient becomes shallower during Δt, holding the steeper initial rate constant over Δt subtracts too many nuclei. Reducing Δt updates the rate more frequently and reduces truncation error. Graphically, drawing a tangent at any point (t, N) gives λ = |gradient| / N or subtangent 1/λ.",
    workingSteps: [
      "Link constant decay probability λ to ΔN/Δt = −λN and constant half-life exponential decay.",
      "Write exact spreadsheet recursion ΔN_k = −λ N_k Δt and N_{k+1} = N_k + ΔN_k.",
      "Explain why finite Δt systematically underestimates convex exponential N(t) and improves as Δt decreases.",
      "Show tangent extraction λ = |ΔN/Δt| / N (or capacitor RC subtangent analogy).",
    ],
    criteria6: [
      "L1: States that decay is spontaneous and random with constant decay probability λ per second per undecayed nucleus.",
      "L1: Links proportionality ΔN/Δt = −λN (and capacitor analogy ΔQ/Δt = −Q/(RC)) to exponential decay with constant half-life.",
      "L2: Clearly states the spreadsheet iteration rule: compute ΔN = −λNΔt from current N, then update N_next = N + ΔN at t + Δt.",
      "L2: Explains why the Euler model systematically underestimates exact N(t) by assuming the steeper initial rate holds across the whole interval Δt.",
      "L3: Explains that decreasing Δt recalculates the rate more frequently, converging smoothly toward N₀e^(−λt).",
      "L3: Describes extracting λ from the gradient of a tangent at a chosen point via λ = |gradient| / N (or subtangent = 1/λ).",
    ],
  },
  {
    slug: "be-curve-lor-01",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon-lor",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 141,
      product1BePerAMeV: 8.33,
      product2A: 92,
      product2BePerAMeV: 8.51,
      extraNeutrons: 3,
    },
    targetQuantityKey: "beCurveLorAnchor",
    stem: "The graph shows average binding energy per nucleon (BE/A) plotted against nucleon number A from hydrogen-2 to uranium-238.",
    partPrompt:
      "Using the curve, define nuclear binding energy, describe the key features of the BE/A versus A graph (including Fe-56 and He-4), and explain why both fusion of light nuclei and fission of heavy nuclei release energy while fusion yields much more energy per kilogram. [6 marks]",
    expectedAnswerSuffix:
      "Binding energy is the work required to separate a nucleus completely into individual nucleons (equivalent to Δmc²). The curve rises steeply from low A (with a sharp local stability spike at He-4) to a maximum near Fe-56 (~8.8 MeV per nucleon, the most stable nucleus), then decreases gradually toward U-235 (~7.6 MeV). Moving upward on the curve toward Fe-56 increases total binding energy and decreases total nuclear mass, releasing ΔE = ΣBE(products) − ΣBE(reactants). Because the low-A fusion slope is far steeper than the high-A fission slope, fusion releases far more energy per nucleon and per kilogram.",
    workingSteps: [
      "Define binding energy and relate it to mass defect ΔE = Δm c².",
      "Describe curve shape: steep rise at low A, He-4 spike, Fe-56 peak at ~8.8 MeV, gradual decline to U-235.",
      "Explain why both light fusion and heavy fission move upward toward Fe-56, raising total BE and lowering mass.",
      "Compare steep fusion jump per nucleon vs shallow fission jump per nucleon to justify higher energy per kg.",
    ],
    criteria6: [
      "L1: Correctly defines nuclear binding energy as the work required to completely separate a nucleus into individual protons and neutrons.",
      "L1: Identifies Fe-56 (~8.8 MeV per nucleon) at the peak as the most stable nucleus (and notes the local He-4 spike).",
      "L2: Locates fusion on the steep left side (A < 56) and fission on the gentle right side (A > 56).",
      "L2: Explains that in both reactions products have higher BE/A and greater total binding energy than reactants.",
      "L3: Links higher total binding energy to a net decrease in total mass (mass defect) converted into kinetic energy via ΔE = Δmc².",
      "L3: Explains why fusion releases much more energy per nucleon and per kg due to the far steeper gradient on the low-A side.",
    ],
  },
  {
    slug: "be-curve-lor-02",
    kind: "al-cg-binding-energy-per-nucleon",
    subtopic: "3.8",
    conceptId: "binding-energy-per-nucleon-curve",
    templateArchetype: "al-cg-binding-energy-per-nucleon-lor",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
    },
    targetQuantityKey: "beCurveLorAnchor",
    stem: "Nuclear engineers compare controlled deuterium–tritium fusion reactors against conventional thermal uranium-235 fission reactors using the binding energy per nucleon curve.",
    partPrompt:
      "Explain how the BE/A curve predicts energy release in both reactors, why fusion requires extreme temperatures and high plasma densities unlike thermal-neutron fission, and compare radioactive waste and fuel sustainability across the two technologies. [6 marks]",
    expectedAnswerSuffix:
      "Both D–T fusion and U-235 fission move products closer to the Fe-56 peak, increasing total binding energy so mass decreases and energy ΔE = Δmc² is released. Induced fission uses uncharged thermal neutrons that enter U-235 without electrostatic repulsion, whereas fusion forces two positively charged hydrogen nuclei close enough (~10⁻¹⁵ m) for the short-range strong nuclear force to overcome Coulomb repulsion, requiring temperatures exceeding 10⁸ K and dense magnetic/inertial confinement. Fusion avoids long-lived high-level fission-fragment waste and uses abundant deuterium, though reactor walls become neutron-activated.",
    workingSteps: [
      "State how both reactions increase BE/A toward Fe-56 and calculate ΔE from ΣBE(products) − ΣBE(reactants).",
      "Contrast neutral thermal-neutron capture in fission against Coulomb repulsion between positive nuclei in fusion.",
      "State extreme kinetic energy / temperature (~10⁸ K) and high density needed for fusion collisions within ~10⁻¹⁵ m.",
      "Evaluate waste profiles (short-lived activated walls vs long-lived HLW fission daughters) and abundant fuel.",
    ],
    criteria6: [
      "L1: States that both fission and fusion move products higher up the BE/A curve toward Fe-56, releasing ΔE = Δmc².",
      "L1: Notes that thermal neutrons are uncharged and readily captured by U-235 without electrostatic repulsion.",
      "L2: Explains that fusing light nuclei experience strong electrostatic Coulomb repulsion between positive charges.",
      "L2: States that extreme temperature (~10⁸ K) gives high mean kinetic energy so nuclei approach within ~10⁻¹⁵ m for the strong nuclear force to bind them.",
      "L3: Notes high plasma density and magnetic/inertial confinement are needed to sustain a high collision rate.",
      "L3: Compares waste and fuel realistically: fission creates long-lived HLW requiring deep geological storage, whereas fusion uses abundant hydrogen isotopes and produces no long-lived actinide HLW.",
    ],
  },
  {
    slug: "shm-time-graphs-lor-01",
    kind: "al-cg-shm-time-domain-graphs",
    subtopic: "3.6.1",
    conceptId: "shm-time-domain-graphs",
    templateArchetype: "al-cg-shm-time-domain-graphs-lor",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 40,
      periodS: 0.8,
      massKg: 0.25,
      queryTimeS: 0.15,
    },
    targetQuantityKey: "shmTimeLorAnchor",
    stem: "An undamped mass-spring system is displaced to x = +A and released from rest at t = 0 so its motion obeys x = A cos(ωt), as depicted in the time-domain kinematics curves.",
    partPrompt:
      "Explain in full how the displacement–time, velocity–time, acceleration–time, and kinetic/potential/total energy–time graphs relate to one another over one full period T, including exact phase differences, gradients, maxima, and energy oscillation frequency. [6 marks]",
    expectedAnswerSuffix:
      "Starting from x = +A at t = 0, displacement follows a cosine curve x = A cos(ωt). Velocity is the gradient of x–t, giving v = −v_max sin(ωt) with v_max = ωA, leading displacement by π/2 rad (a quarter period) so speed peaks at x = 0 (T/4 and 3T/4) and is zero at ±A. Acceleration is the gradient of v–t and obeys a = −ω²x, so a–t is an inverted cosine in antiphase (π rad) with x–t, peaking at ±ω²A at the extremes. Potential energy E_p = ½mω²x² peaks at 0, T/2, T while kinetic energy E_k peaks at T/4, 3T/4; both stay non-negative and oscillate at frequency 2f (period T/2) while E_k + E_p = E_tot stays constant.",
    workingSteps: [
      "Identify x = A cos(ωt) starting at +A with period T and ω = 2π/T.",
      "Link v–t to gradient of x–t, π/2 phase lead, v = 0 at ±A, |v|_max = ωA at x = 0.",
      "Link a–t to gradient of v–t and a = −ω²x, π antiphase, |a|_max = ω²A at ±A.",
      "Explain E_p and E_k oscillating at 2f (period T/2) between 0 and constant E_tot = ½mω²A².",
    ],
    criteria6: [
      "L1: Identifies x = A cos(ωt) starting at +A at t = 0 and correctly states a = −ω²x.",
      "L1: Links velocity to the gradient of the x–t graph and acceleration to the gradient of the v–t graph.",
      "L2: States exact π/2 rad (quarter-period) phase difference between v and x, with v = 0 at ±A and v_max = ωA at equilibrium.",
      "L2: States exact π rad antiphase relationship between a and x, with a = 0 at equilibrium and a_max = ω²A at ±A.",
      "L3: Explains that E_k and E_p are always non-negative and exchange smoothly so E_tot = E_k + E_p = ½mω²A² stays constant.",
      "L3: Explicitly explains why E_k and E_p complete two cycles per oscillation (period T/2, frequency 2f), peaking twice per period.",
    ],
  },
  {
    slug: "wave-optics-grating-lor-01",
    kind: "al-cg-white-light-interference-grating",
    subtopic: "3.3.2",
    conceptId: "white-light-interference-grating",
    templateArchetype: "al-cg-white-light-interference-grating-lor",
    difficulty: "higher",
    questionStyle: "derivation",
    scenarioSpec: {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 400,
      redNm: 680,
      gratingLinesPerMm: 500,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    },
    targetQuantityKey: "waveOpticsLorAnchor",
    stem: "The diagram shows monochromatic plane wavefronts striking a transmission diffraction grating of slit spacing d at normal incidence.",
    partPrompt:
      "Derive the diffraction-grating equation d sin θ = nλ from the path difference between rays from adjacent slits, then compare the white-light patterns produced by a single slit, Young's double slit, and a diffraction grating, explaining why gratings are used in stellar spectroscopy. [6 marks]",
    expectedAnswerSuffix:
      "Consider parallel rays emerging at angle θ from two adjacent slits separated by distance d. Dropping a perpendicular wavefront from one slit onto the neighbouring ray forms a right-angled triangle of hypotenuse d and angle θ, so the path difference is Δl = d sin θ. Constructive interference occurs when Δl = nλ (integer order n), yielding d sin θ = nλ. With white light, all three arrangements give a central white maximum (Δl = 0) with violet inner and red outer edges because longer wavelength λ diffracts through larger angle. A single slit has a broad central maximum twice as wide as dim outer fringes; double slits give equally spaced dim overlapping spectra; a grating gives intense, razor-sharp, widely dispersed spectra enabling precise measurement of stellar atomic wavelengths.",
    workingSteps: [
      "Draw perpendicular wavefront between adjacent rays at angle θ with slit separation d as hypotenuse.",
      "Identify path difference Δl = d sin θ and set Δl = nλ for constructive interference.",
      "Explain central white fringe (Δl = 0) and violet-inner / red-outer ordering from larger λ → larger θ.",
      "Contrast single-slit (2× central width), double-slit (broad/dim), and grating (sharp/bright/high dispersion for spectroscopy).",
    ],
    criteria6: [
      "L1: Identifies adjacent slit separation d and parallel rays diffracted at angle θ to the normal.",
      "L1: Uses the right-angled wavefront triangle to establish path difference Δl = d sin θ.",
      "L2: Applies the constructive interference condition Δl = nλ (integer n) to conclude d sin θ = nλ.",
      "L2: Explains why the central fringe is white (zero path difference for all λ) and why violet appears closer to the centre than red.",
      "L3: Contrasts single-slit diffraction (central max twice as wide as outer fringes, rapid intensity drop) against double-slit fringes.",
      "L3: Explains why gratings produce sharper, brighter, more widely separated orders suited to measuring atomic and stellar spectra.",
    ],
  },
  {
    slug: "cyclotron-dees-lor-01",
    kind: "al-cg-cyclotron-cro-mains",
    subtopic: "3.7.5",
    conceptId: "cyclotron-cro-mains",
    templateArchetype: "al-cg-cyclotron-cro-mains-lor",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.2,
      deeRadiusM: 0.45,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 40,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    targetQuantityKey: "cyclotronLorAnchor",
    stem: "Medical cyclotrons accelerate protons to produce short-lived PET radioisotopes using two hollow D-shaped metal dees placed in an evacuated chamber between the poles of a large electromagnet.",
    partPrompt:
      "Explain the physical operation of a cyclotron, deriving the required alternating supply frequency f = BQ / (2πm), explaining why the frequency remains constant as proton speed increases, and showing how exit radius R and field B set maximum exit kinetic energy. [6 marks]",
    expectedAnswerSuffix:
      "Protons enter near the centre and are accelerated across the narrow gap by the alternating electric field, gaining kinetic energy Q V_gap per crossing. Inside the hollow metal dees the electric field is zero, while the uniform perpendicular magnetic field exerts a centripetal force BQv = mv²/r, bending protons into semicircular paths of radius r = mv/(BQ) without changing their speed. The time in each dee is t = πr/v = πm/(BQ), independent of both v and r. Hence a constant RF frequency f = 1/(2t) = BQ/(2πm) reverses polarity every half-revolution to keep protons accelerating outward until exiting at radius R with v_max = BQR/m and E_k(max) = B²Q²R²/(2m) (limited at high energy by relativistic mass increase).",
    workingSteps: [
      "Describe hollow D-dees (E = 0 inside), perpendicular uniform B providing centripetal force BQv = mv²/r.",
      "Explain alternating RF p.d. across gap doing work Q V_gap every half-turn.",
      "Derive half-period t = πr/v = πm/(BQ) independent of speed, giving constant f = BQ/(2πm).",
      "Derive exit speed v = BQR/m and E_k = B²Q²R²/(2m), noting relativistic limit at very high speeds.",
    ],
    criteria6: [
      "L1: States that ions are accelerated by the electric field across the gap between the hollow metal dees (where E = 0 inside).",
      "L1: States that the perpendicular magnetic field provides centripetal force BQv = mv²/r, bending ions in semicircles without doing work.",
      "L2: Derives r = mv/(BQ), showing orbit radius increases proportionally with speed after each gap crossing.",
      "L2: Derives semicircular transit time t = πr/v = πm/(BQ) and shows v and r cancel out.",
      "L3: Deduces constant RF alternating frequency f = BQ/(2πm) so polarity reverses synchronously every half-revolution.",
      "L3: Relates maximum exit kinetic energy E_k = B²Q²R²/(2m) to dee radius R and field B (and optionally notes relativistic frequency mismatch at very high energy).",
    ],
  },
];

/* ========================================================================== */
/*  BANK 4: 29 MULTI-PART MIXED-EXAM STRUCTURED QUESTIONS                     */
/* ========================================================================== */

function buildStructuredQuestions(
  startSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const out: CandidateQuestionInput[] = [];
  let s = startSeed;
  const nextSeed = () => {
    const v = s;
    s += 1;
    return v;
  };

  /* --- Plugin 1 Structured (2 items: Rutherford 3.8.1.1 + Absorber Bench 3.8.1.2) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "rutherford-foil",
      backgroundCpm: 18,
      openCpm: 518,
      paperCpm: 18,
      aluminiumCpm: 18,
      leadCpm: 18,
      alphaEnergyMeV: 5.5,
    };
    const q = solveKind("al-cg-radiation-absorption-hazards", spec);
    const emptyA = strQ(q, "rutherfordEmptySpaceAnchor");
    const nucA = strQ(q, "rutherfordNucleusAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rutherford-gold-foil`,
      conceptId: "rutherford-alpha-scattering",
      templateArchetype: "al-cg-radiation-absorption-hazards",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "qualitative",
      difficulty: "standard",
      domain: domainForKind("al-cg-radiation-absorption-hazards"),
      scenarioSpec: spec,
      hiddenQuantities: ["rutherfordEmptySpaceAnchor", "rutherfordNucleusAnchor"],
      requiredGivens: [],
      questionPlan: {
        targetSummary: "Assess Rutherford alpha scattering experimental design, observations, nuclear deductions, and plum-pudding refutation",
        subpartStrategy: [
          "Justify evacuated chamber and ultra-thin gold foil",
          "Link straight-through majority to empty atomic volume",
          "Link large-angle rebound to tiny dense positive nucleus",
        ],
      },
      stem: "The diagram shows Rutherford, Geiger, and Marsden's gold-foil alpha-scattering apparatus with a collimated alpha source, thin gold foil, and rotatable ZnS fluorescent detector.",
      targetMode: "qualitative",
      parts: [
        {
          partId: "a",
          prompt: "State why the chamber must be evacuated and why the gold foil must be only a few atoms thick.",
          marks: 2,
          targetMode: "qualitative",
          expectedAnswer: "The chamber is evacuated so air molecules do not absorb or scatter the short-range alpha particles before they reach the foil or screen; the foil is ultra-thin so each alpha particle undergoes at most a single nuclear scattering event and is not absorbed inside the gold.",
          workingSteps: [
            "Alpha range in air is only a few cm, so vacuum prevents air ionisation/absorption.",
            "Thin foil ensures single-scattering encounters without absorption.",
          ],
        },
        {
          partId: "b",
          prompt: "State the observation for the vast majority of alpha particles and the conclusion drawn about atomic structure.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "rutherfordEmptySpaceAnchor",
          expectedAnswer: `Observations showed that ${emptyA}.`,
          workingSteps: [emptyA],
        },
        {
          partId: "c",
          prompt: "Explain what the rare deflections through angles greater than 90° revealed and why they disproved Thomson's plum-pudding model.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "rutherfordNucleusAnchor",
          expectedAnswer: `Experiments showed that ${nucA}, which cannot occur if positive charge and mass are spread diffusely as in the plum-pudding model.`,
          workingSteps: [nucA],
        },
      ],
      workedSolution: `(a) Vacuum prevents air absorption of alpha particles; ultra-thin foil avoids multiple scattering and absorption. (b) ${emptyA}. (c) ${nucA}.`,
      markScheme: [
        { code: "B1", criterion: "Vacuum prevents alpha particles being absorbed or scattered by air molecules.", marks: 1, partId: "a" },
        { code: "B2", criterion: "Thin foil avoids alpha absorption and ensures single-nucleus scattering.", marks: 1, partId: "a" },
        { code: "B1", criterion: "Notes vast majority of alpha particles pass straight through with negligible deflection.", marks: 1, partId: "b" },
        { code: "B2", criterion: "Concludes that the atom is mostly empty space.", marks: 1, partId: "b" },
        { code: "B1", criterion: "Links >90° deflections to strong electrostatic repulsion by a tiny, dense, positive nucleus.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Explains why a diffuse plum-pudding charge distribution could never produce large-angle back-scattering.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 25,
      openCpm: 975,
      paperCpm: 625,
      aluminiumCpm: 225,
      leadCpm: 65,
    };
    const q = solveKind("al-cg-radiation-absorption-hazards", spec);
    const netOpen = numQ(q, "netOpenCpm");
    const alphaC = numQ(q, "alphaCpm");
    const betaC = numQ(q, "betaCpm");
    const dom = strQ(q, "dominantEmission");
    const bgSrc = strQ(q, "backgroundSourcesAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-absorber-bench-id`,
      conceptId: "radiation-absorption-hazards",
      templateArchetype: "al-cg-radiation-absorption-hazards",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-radiation-absorption-hazards"),
      scenarioSpec: spec,
      hiddenQuantities: ["netOpenCpm", "alphaCpm", "betaCpm", "dominantEmission", "backgroundSourcesAnchor"],
      requiredGivens: [
        { name: "backgroundCpm", value: 25, source: "either" },
        { name: "openCpm", value: 975, source: "either" },
        { name: "paperCpm", value: 625, source: "either" },
        { name: "aluminiumCpm", value: 225, source: "either" },
        { name: "leadCpm", value: 65, source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess absorber bench background subtraction, alpha and beta component extraction, source identification, and background radiation origins",
        subpartStrategy: [
          "Subtract background to obtain corrected open count rate",
          "Extract alpha and beta count-rate components",
          "Identify all emissions present in the mixed source",
          "Name natural and artificial sources of background radiation",
        ],
      },
      stem: "A student investigates an unlabelled radioactive source using a GM tube and absorbers. With the source locked away, the background count rate is 25 counts min⁻¹. With the source placed 3 cm from the tube, readings are 975 counts min⁻¹ (open), 625 counts min⁻¹ (thin paper), 225 counts min⁻¹ (3 mm Al), and 65 counts min⁻¹ (5 cm Pb).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the background-corrected open count rate of the source.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "netOpenCpm",
          expectedAnswer: fmt3(netOpen, "counts min⁻¹"),
          workingSteps: [`975 − 25 = ${fmt3(netOpen, "counts min⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Determine the count rates attributable to alpha radiation and beta radiation respectively.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "betaCpm",
          expectedAnswer: `Alpha = ${fmt3(alphaC, "counts min⁻¹")}; Beta = ${fmt3(betaC, "counts min⁻¹")}.`,
          workingSteps: [
            `Alpha stopped by paper: 975 − 625 = ${fmt3(alphaC, "counts min⁻¹")}`,
            `Beta stopped by 3 mm Al: 625 − 225 = ${fmt3(betaC, "counts min⁻¹")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Deduce which types of radiation the source emits, justifying each from the absorber readings.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "dominantEmission",
          expectedAnswer: `The source emits ${dom}: paper stops alpha, 3 mm aluminium stops beta, and 200 corrected counts min⁻¹ still penetrate aluminium before falling behind 5 cm lead, proving gamma.`,
          workingSteps: [dom],
        },
        {
          partId: "d",
          prompt: "Identify the largest contributor to UK natural background radiation and state two additional sources.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "backgroundSourcesAnchor",
          expectedAnswer: `${bgSrc}.`,
          workingSteps: [bgSrc],
        },
      ],
      workedSolution: `(a) ${fmt3(netOpen, "counts min⁻¹")}. (b) Alpha = ${fmt3(alphaC, "counts min⁻¹")}, Beta = ${fmt3(betaC, "counts min⁻¹")}. (c) ${dom}. (d) ${bgSrc}.`,
      markScheme: [
        { code: "A1", criterion: `Obtains corrected open count rate = ${fmt3(netOpen, "counts min⁻¹")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Finds alpha drop = ${fmt3(alphaC, "counts min⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Finds beta drop = ${fmt3(betaC, "counts min⁻¹")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "Concludes alpha, beta, and gamma are all emitted.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Links each drop to paper (α), 3 mm Al (β), and 5 cm Pb attenuation of remaining counts (γ).", marks: 1, partId: "c" },
        { code: "B1", criterion: "Identifies radon gas from rocks/soil as the largest UK contributor.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Names two other valid sources (e.g., cosmic rays, food/drink, building rocks, medical X-rays).", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 2 Structured (2 items: Decay Euler + Capacitor Euler) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 2000,
      rateConstant: 0.1,
      stepDtS: 2.0,
      steps: 3,
      tangentTimeS: 2.0,
    };
    const q = solveKind("al-cg-iterative-rate-modelling", spec);
    const v1 = numQ(q, "valueAfterStep1");
    const v3 = numQ(q, "valueAfterStep3");
    const ex = numQ(q, "exactAfterFinalStep");
    const underA = strQ(q, "underestimateReasonAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-iter-decay-euler`,
      conceptId: "iterative-rate-modelling",
      templateArchetype: "al-cg-iterative-rate-modelling",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-iterative-rate-modelling"),
      scenarioSpec: spec,
      hiddenQuantities: ["valueAfterStep1", "valueAfterStep2", "valueAfterStep3", "valueAfterFinalStep", "exactAfterFinalStep"],
      requiredGivens: [
        { name: "initialValue", value: 2000, source: "either" },
        { name: "rateConstant", value: 0.1, source: "stem" },
        { name: "stepDtS", value: 2.0, unit: "s", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess three-step Euler radioactive decay modelling, comparison to analytical exponential, and truncation error analysis",
        subpartStrategy: [
          "Compute first Euler iteration at two seconds",
          "Continue iteration to six seconds",
          "Compare against analytical exponential N = N zero e to minus lambda t",
          "Explain why Euler systematically underestimates",
        ],
      },
      stem: "A sample initially contains N₀ = 2000 undecayed nuclei with decay constant λ = 0.10 s⁻¹. A spreadsheet models the decay iteratively using ΔN = −λNΔt with fixed time step Δt = 2.0 s.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the iterative value of N at t = 2.0 s.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "valueAfterStep1",
          expectedAnswer: fmt3(v1),
          workingSteps: [`ΔN = −0.10 × 2000 × 2.0 = −400; N(2.0 s) = ${fmt3(v1)}`],
        },
        {
          partId: "b",
          prompt: "Continue the iteration for two further steps to determine the modelled value of N at t = 6.0 s.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "valueAfterStep3",
          expectedAnswer: fmt3(v3),
          workingSteps: [
            `t = 4.0 s: 1600 − 0.10×1600×2.0 = 1280`,
            `t = 6.0 s: 1280 − 0.10×1280×2.0 = ${fmt3(v3)}`,
          ],
        },
        {
          partId: "c",
          prompt: "Calculate the exact analytical number of undecayed nuclei at t = 6.0 s using N = N₀e^(−λt).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "exactAfterFinalStep",
          expectedAnswer: fmt3(ex),
          workingSteps: [`N = 2000 e^(−0.10 × 6.0) = ${fmt3(ex)}`],
        },
        {
          partId: "d",
          prompt: "Explain why the Euler model yields a smaller value than the exact exponential and state how to make the spreadsheet model more accurate.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "underestimateReasonAnchor",
          expectedAnswer: `The iterative value is lower because ${underA}; reducing Δt brings the model closer to the exact curve.`,
          workingSteps: [underA],
        },
      ],
      workedSolution: `(a) ${fmt3(v1)}. (b) ${fmt3(v3)}. (c) ${fmt3(ex)}. (d) ${underA}.`,
      markScheme: [
        { code: "A1", criterion: `Obtains N(2.0 s) = ${fmt3(v1)}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes N(4.0 s) = 1280 using updated ΔN = −320.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains N(6.0 s) = ${fmt3(v3)}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Substitutes N₀ = 2000, λ = 0.10, t = 6.0 into N₀e^(−λt).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains exact N = ${fmt3(ex)}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Explains steeper initial decay rate is held constant across finite Δt.", marks: 1, partId: "d" },
        { code: "B2", criterion: "States reducing the step size Δt improves agreement with the analytical curve.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 400,
      rateConstant: 0.2,
      stepDtS: 1.0,
      steps: 3,
      tangentTimeS: 1.0,
    };
    const q = solveKind("al-cg-iterative-rate-modelling", spec);
    const v1 = numQ(q, "valueAfterStep1");
    const v3 = numQ(q, "valueAfterStep3");
    const tau = numQ(q, "timeConstantTauS");
    const stepA = strQ(q, "stepSizeAccuracyAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-iter-cap-euler`,
      conceptId: "iterative-rate-modelling",
      templateArchetype: "al-cg-iterative-rate-modelling",
      seed: nextSeed(),
      syllabi: alTag("3.7.4"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-iterative-rate-modelling"),
      scenarioSpec: spec,
      hiddenQuantities: ["valueAfterStep1", "valueAfterStep2", "valueAfterStep3", "valueAfterFinalStep", "timeConstantTauS"],
      requiredGivens: [
        { name: "initialValue", value: 400, unit: "μC", source: "either" },
        { name: "stepDtS", value: 1.0, unit: "s", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess iterative capacitor discharge Euler stepping, time constant extraction, and step-size convergence",
        subpartStrategy: [
          "Compute time constant from rate constant",
          "Evaluate first Euler step for charge",
          "Evaluate third Euler step at three seconds",
          "Explain effect of reducing time step interval",
        ],
      },
      stem: "A capacitor storing initial charge Q₀ = 400 μC discharges through a resistor such that ΔQ/Δt = −(0.20 s⁻¹)Q. A spreadsheet models the discharge using fixed steps Δt = 1.0 s.",
      parts: [
        {
          partId: "a",
          prompt: "Determine the RC time constant τ of the discharge circuit.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "timeConstantTauS",
          expectedAnswer: fmt3(tau, "s"),
          workingSteps: [`τ = 1 / 0.20 = ${fmt3(tau, "s")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the charge remaining after the first step at t = 1.0 s.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "valueAfterStep1",
          expectedAnswer: fmt3(v1, "μC"),
          workingSteps: [`Q(1.0 s) = 400 − 0.20 × 400 × 1.0 = ${fmt3(v1, "μC")}`],
        },
        {
          partId: "c",
          prompt: "Iterate two more steps to calculate the modelled charge at t = 3.0 s.",
          marks: 3,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "valueAfterStep3",
          expectedAnswer: fmt3(v3, "μC"),
          workingSteps: [
            `Q(2.0 s) = 320 − 64 = 256 μC`,
            `Q(3.0 s) = 256 − 51.2 = ${fmt3(v3, "μC")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Explain how changing Δt from 1.0 s to 0.10 s affects the accuracy of the spreadsheet prediction.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "stepSizeAccuracyAnchor",
          expectedAnswer: `Accuracy improves because ${stepA}.`,
          workingSteps: [stepA],
        },
      ],
      workedSolution: `(a) τ = ${fmt3(tau, "s")}. (b) ${fmt3(v1, "μC")}. (c) ${fmt3(v3, "μC")}. (d) ${stepA}.`,
      markScheme: [
        { code: "A1", criterion: `Finds τ = RC = ${fmt3(tau, "s")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains Q(1.0 s) = ${fmt3(v1, "μC")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Calculates Q(2.0 s) = 256 μC with updated ΔQ = −64 μC.", marks: 1, partId: "c" },
        { code: "M1", criterion: "Calculates third-step loss ΔQ = −51.2 μC.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains Q(3.0 s) = ${fmt3(v3, "μC")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States accuracy improves and modelled values move up closer to exact exponential.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Explains current/rate is updated more frequently as the discharge curve flattens.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 3 Structured (2 items: Fusion + Fission BE/A Curve) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
      reactant1Label: "H-2",
      product1Label: "He-4",
    };
    const q = solveKind("al-cg-binding-energy-per-nucleon", spec);
    const eMeV = numQ(q, "energyReleasedMeV");
    const dmKg = numQ(q, "massDefectKg");
    const ePerA = numQ(q, "energyPerNucleonMeV");
    const fusKg = strQ(q, "fusionPerKgAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-be-fusion-dt`,
      conceptId: "binding-energy-per-nucleon-curve",
      templateArchetype: "al-cg-binding-energy-per-nucleon",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-binding-energy-per-nucleon"),
      scenarioSpec: spec,
      hiddenQuantities: ["energyReleasedMeV", "massDefectKg", "energyPerNucleonMeV", "reactantsTotalBeMeV", "productsTotalBeMeV"],
      requiredGivens: [
        { name: "reactant1BePerAMeV", value: 1.11, unit: "MeV", source: "stem" },
        { name: "reactant2BePerAMeV", value: 2.83, unit: "MeV", source: "stem" },
        { name: "product1BePerAMeV", value: 7.07, unit: "MeV", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess deuterium-tritium fusion energy release from BE per nucleon curve, mass defect in kilograms, and energy per nucleon comparison",
        subpartStrategy: [
          "Compute energy released in MeV from BE per nucleon",
          "Convert released energy to mass defect in kilograms",
          "Calculate energy released per participating nucleon",
          "Explain why fusion yields greater energy per kilogram than fission",
        ],
      },
      stem: "In a fusion plasma, deuterium (²H, BE/A = 1.11 MeV) and tritium (³H, BE/A = 2.83 MeV) fuse to produce helium-4 (⁴He, BE/A = 7.07 MeV) and a free neutron. Take e = 1.60 × 10⁻¹⁹ C and c = 3.00 × 10⁸ m s⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the total energy released in MeV by one fusion event.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "energyReleasedMeV",
          expectedAnswer: fmt3(eMeV, "MeV"),
          workingSteps: [`4(7.07) − [2(1.11) + 3(2.83)] = ${fmt3(eMeV, "MeV")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the corresponding decrease in total nuclear mass Δm in kilograms.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "massDefectKg",
          expectedAnswer: fmt3(dmKg, "kg"),
          workingSteps: [`Δm = (${fmt3(eMeV)} × 10⁶ × 1.60 × 10⁻¹⁹) / (3.00 × 10⁸)² = ${fmt3(dmKg, "kg")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the energy released per participating nucleon in MeV.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "energyPerNucleonMeV",
          expectedAnswer: fmt3(ePerA, "MeV"),
          workingSteps: [`${fmt3(eMeV)} / 5 = ${fmt3(ePerA, "MeV")}`],
        },
        {
          partId: "d",
          prompt: "Using the shape of the BE/A graph, explain why fusion releases more energy per kilogram of fuel than uranium fission.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "fusionPerKgAnchor",
          expectedAnswer: `From the graph, ${fusKg}.`,
          workingSteps: [fusKg],
        },
      ],
      workedSolution: `(a) ${fmt3(eMeV, "MeV")}. (b) ${fmt3(dmKg, "kg")}. (c) ${fmt3(ePerA, "MeV")}. (d) ${fusKg}.`,
      markScheme: [
        { code: "M1", criterion: "Computes total binding energies of reactants (10.71 MeV) and products (28.28 MeV).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Subtracts to obtain ΔE = ${fmt3(eMeV, "MeV")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Converts MeV to joules and applies Δm = ΔE / c².", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains mass decrease Δm = ${fmt3(dmKg, "kg")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Divides by 5 nucleons to obtain ${fmt3(ePerA, "MeV")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Notes the curve rises much more steeply on the low-A fusion side than on the high-A fission side.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Links greater Δ(BE/A) per nucleon directly to larger energy release per kilogram of fuel.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 141,
      product1BePerAMeV: 8.33,
      product2A: 92,
      product2BePerAMeV: 8.51,
      extraNeutrons: 3,
      reactant1Label: "U-235",
      product1Label: "Ba-141",
    };
    const q = solveKind("al-cg-binding-energy-per-nucleon", spec);
    const eMeV = numQ(q, "energyReleasedMeV");
    const eJ = numQ(q, "energyReleasedJ");
    const dmU = numQ(q, "massDefectU");
    const fisA = strQ(q, "fissionVsFusionAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-be-fission-u235`,
      conceptId: "binding-energy-per-nucleon-curve",
      templateArchetype: "al-cg-binding-energy-per-nucleon",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-binding-energy-per-nucleon"),
      scenarioSpec: spec,
      hiddenQuantities: ["energyReleasedMeV", "energyReleasedJ", "massDefectU"],
      requiredGivens: [
        { name: "reactant1BePerAMeV", value: 7.59, unit: "MeV", source: "stem" },
        { name: "product1BePerAMeV", value: 8.33, unit: "MeV", source: "stem" },
        { name: "product2BePerAMeV", value: 8.51, unit: "MeV", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess uranium induced fission Q-value from BE per nucleon curve, conversion to joules and atomic mass units, and curve interpretation",
        subpartStrategy: [
          "Compute fission energy released in MeV",
          "Convert released energy into joules",
          "Compute mass decrease in atomic mass units",
          "Explain how movement toward iron peak releases energy",
        ],
      },
      stem: "A thermal neutron induces fission in uranium-235: ²³⁵U + n → ¹⁴¹Ba + ⁹²Kr + 3n. Average binding energies per nucleon are 7.59 MeV (²³⁵U), 8.33 MeV (¹⁴¹Ba), and 8.51 MeV (⁹²Kr). Take e = 1.60 × 10⁻¹⁹ C and 1 u = 931.5 MeV.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the energy released in MeV by one induced fission event.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "energyReleasedMeV",
          expectedAnswer: fmt3(eMeV, "MeV"),
          workingSteps: [`141(8.33) + 92(8.51) − 235(7.59) = ${fmt3(eMeV, "MeV")}`],
        },
        {
          partId: "b",
          prompt: "Express this energy release in joules.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "energyReleasedJ",
          expectedAnswer: fmt3(eJ, "J"),
          workingSteps: [`${fmt3(eMeV)} × 10⁶ × 1.60 × 10⁻¹⁹ = ${fmt3(eJ, "J")}`],
        },
        {
          partId: "c",
          prompt: "Determine the net mass decrease Δm in atomic mass units (u).",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "massDefectU",
          expectedAnswer: fmt3(dmU, "u"),
          workingSteps: [`Δm = ${fmt3(eMeV)} / 931.5 = ${fmt3(dmU, "u")}`],
        },
        {
          partId: "d",
          prompt: "Explain with reference to the BE/A versus A graph why splitting U-235 releases energy even though total binding energy increases.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "fissionVsFusionAnchor",
          expectedAnswer: `${fisA}; larger binding energy means the products are more tightly bound and have lower total rest mass.`,
          workingSteps: [fisA],
        },
      ],
      workedSolution: `(a) ${fmt3(eMeV, "MeV")}. (b) ${fmt3(eJ, "J")}. (c) ${fmt3(dmU, "u")}. (d) ${fisA}.`,
      markScheme: [
        { code: "M1", criterion: "Computes total binding energies of products (1957.45 MeV) and U-235 (1783.65 MeV).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains ΔE = ${fmt3(eMeV, "MeV")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Converts to joules: ${fmt3(eJ, "J")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Divides energy in MeV by 931.5 MeV u⁻¹.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains mass defect = ${fmt3(dmU, "u")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States daughter fragments lie closer to the Fe-56 peak with higher BE/A.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Explains higher binding energy means smaller total nuclear mass, with Δm converted to kinetic energy.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 4 Structured (3 items: Co-60, Mo-99/Tc-99m, Am-241) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    };
    const q = solveKind("al-cg-nuclear-energy-levels", spec);
    const maxB = numQ(q, "maxParticleKeMeV");
    const g1 = numQ(q, "gammaUpperMeV");
    const f1 = numQ(q, "gammaUpperFreqHz");
    const disc = strQ(q, "discreteGammaAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-nuc-levels-co60`,
      conceptId: "nuclear-energy-levels",
      templateArchetype: "al-cg-nuclear-energy-levels",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-nuclear-energy-levels"),
      scenarioSpec: spec,
      hiddenQuantities: ["maxParticleKeMeV", "gammaUpperMeV", "gammaUpperFreqHz"],
      requiredGivens: [
        { name: "parentEnergyMeV", value: 2.82, unit: "MeV", source: "either" },
        { name: "excited2MeV", value: 2.5, unit: "MeV", source: "either" },
        { name: "excited1MeV", value: 1.33, unit: "MeV", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess cobalt-sixty beta-minus decay and cascade gamma photon energy and frequency from nuclear energy levels",
        subpartStrategy: [
          "Find maximum beta-minus kinetic energy",
          "Find upper cascade gamma photon energy",
          "Compute gamma photon frequency",
          "Explain discrete line spectrum from nuclear energy levels",
        ],
      },
      stem: "The nuclear energy-level diagram shows Co-60 (2.82 MeV above the Ni-60 ground state) undergoing beta-minus decay to the 2.50 MeV excited state of Ni-60, followed by cascade gamma emission via the 1.33 MeV state. Take h = 6.63 × 10⁻³⁴ J s and e = 1.60 × 10⁻¹⁹ C.",
      parts: [
        {
          partId: "a",
          prompt: "State the maximum kinetic energy in MeV of a beta-minus particle emitted in the transition to the 2.50 MeV level.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "maxParticleKeMeV",
          expectedAnswer: fmt3(maxB, "MeV"),
          workingSteps: [`2.82 − 2.50 = ${fmt3(maxB, "MeV")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the energy in MeV of photon γ₁ emitted between the 2.50 MeV and 1.33 MeV states.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "gammaUpperMeV",
          expectedAnswer: fmt3(g1, "MeV"),
          workingSteps: [`2.50 − 1.33 = ${fmt3(g1, "MeV")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the frequency of photon γ₁.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "gammaUpperFreqHz",
          expectedAnswer: fmt3(f1, "Hz"),
          workingSteps: [`f = (${fmt3(g1)} × 10⁶ × 1.60 × 10⁻¹⁹) / (6.63 × 10⁻³⁴) = ${fmt3(f1, "Hz")}`],
        },
        {
          partId: "d",
          prompt: "Explain why Ni-60 emits gamma rays only at discrete wavelengths whereas the beta-minus particles have a continuous range of energies.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "discreteGammaAnchor",
          expectedAnswer: `${disc}; by contrast, beta-minus decay shares transition energy randomly with an electron antineutrino.`,
          workingSteps: [disc],
        },
      ],
      workedSolution: `(a) ${fmt3(maxB, "MeV")}. (b) ${fmt3(g1, "MeV")}. (c) ${fmt3(f1, "Hz")}. (d) ${disc}.`,
      markScheme: [
        { code: "A1", criterion: `Obtains max β⁻ KE = ${fmt3(maxB, "MeV")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Finds E(γ₁) = ${fmt3(g1, "MeV")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Converts MeV to joules and applies f = ΔE / h.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Computes f = ${fmt3(f1, "Hz")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States nuclear levels are discrete/quantised so γ photons have fixed ΔE.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Explains β⁻ energy is shared continuously with an electron antineutrino.", marks: 1, partId: "d" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Mo-99",
      daughterLabel: "Tc-99",
      parentEnergyMeV: 1.36,
      excited2MeV: 0.92,
      excited1MeV: 0.14,
      metastable: true,
    };
    const q = solveKind("al-cg-nuclear-energy-levels", spec);
    const fLow = numQ(q, "gammaLowerFreqHz");
    const lamLow = numQ(q, "gammaLowerWavelengthPm");
    const tcA = strQ(q, "tc99mMetastableAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-nuc-levels-tc99m`,
      conceptId: "nuclear-energy-levels",
      templateArchetype: "al-cg-nuclear-energy-levels",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-nuclear-energy-levels"),
      scenarioSpec: spec,
      hiddenQuantities: ["gammaLowerFreqHz", "gammaLowerWavelengthPm"],
      requiredGivens: [{ name: "excited1MeV", value: 0.14, unit: "MeV", source: "either" }],
      questionPlan: {
        targetSummary: "Assess metastable technetium nuclear de-excitation photon frequency, wavelength, and medical diagnostic suitability",
        subpartStrategy: [
          "Compute gamma photon frequency from metastable level",
          "Calculate photon wavelength in picometres",
          "Explain medical advantages of metastable pure gamma decay",
        ],
      },
      stem: "Molybdenum-99 undergoes beta-minus decay to form excited technetium-99, populating the metastable 0.14 MeV state Tc-99m which de-excites to the 0 MeV ground state with a 6.0-hour half-life. Take h = 6.63 × 10⁻³⁴ J s, c = 3.00 × 10⁸ m s⁻¹, and e = 1.60 × 10⁻¹⁹ C.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the frequency of the gamma photon emitted when Tc-99m de-excites to the ground state.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "gammaLowerFreqHz",
          expectedAnswer: fmt3(fLow, "Hz"),
          workingSteps: [`f = (0.14 × 10⁶ × 1.60 × 10⁻¹⁹) / (6.63 × 10⁻³⁴) = ${fmt3(fLow, "Hz")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the wavelength of this gamma photon in picometres (pm).",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "gammaLowerWavelengthPm",
          expectedAnswer: fmt3(lamLow, "pm"),
          workingSteps: [`λ = c / f = ${fmt3(lamLow, "pm")}`],
        },
        {
          partId: "c",
          prompt: "Explain two nuclear properties that make Tc-99m an ideal diagnostic medical tracer.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "tc99mMetastableAnchor",
          expectedAnswer: `${tcA}.`,
          workingSteps: [tcA],
        },
      ],
      workedSolution: `(a) ${fmt3(fLow, "Hz")}. (b) ${fmt3(lamLow, "pm")}. (c) ${tcA}.`,
      markScheme: [
        { code: "M1", criterion: "Converts 0.14 MeV into 2.24 × 10⁻¹⁴ J and divides by h.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains f = ${fmt3(fLow, "Hz")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies λ = c / f and converts to picometres.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains λ = ${fmt3(lamLow, "pm")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States pure gamma emission escapes the patient for external detection without tissue-damaging α/β.", marks: 1, partId: "c" },
        { code: "B2", criterion: "States 6 h metastable half-life is long enough to image yet short enough to limit patient dose.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "alpha",
      parentLabel: "Am-241",
      daughterLabel: "Np-237",
      parentEnergyMeV: 5.64,
      excited2MeV: 0.27,
      excited1MeV: 0.06,
    };
    const q = solveKind("al-cg-nuclear-energy-levels", spec);
    const gUp = numQ(q, "gammaUpperMeV");
    const fLow = numQ(q, "gammaLowerFreqHz");
    const gNuc = strQ(q, "gammaNuclideAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-nuc-levels-am241`,
      conceptId: "nuclear-energy-levels",
      templateArchetype: "al-cg-nuclear-energy-levels",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-nuclear-energy-levels"),
      scenarioSpec: spec,
      hiddenQuantities: ["gammaUpperMeV", "gammaLowerFreqHz"],
      requiredGivens: [
        { name: "excited2MeV", value: 0.27, unit: "MeV", source: "either" },
        { name: "excited1MeV", value: 0.06, unit: "MeV", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess americium alpha-gamma nuclear de-excitation energies, photon frequency, and nuclide conservation",
        subpartStrategy: [
          "Compute gamma energy between excited states",
          "Compute frequency of low-energy gamma photon",
          "State effect of gamma emission on proton and nucleon numbers",
        ],
      },
      stem: "Americium-241 (Z = 95) undergoes alpha decay to excited neptunium-237 states at 0.27 MeV and 0.060 MeV above the Np-237 ground state. Take h = 6.63 × 10⁻³⁴ J s and e = 1.60 × 10⁻¹⁹ C.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the energy in MeV of the gamma photon emitted in the transition from 0.27 MeV to 0.060 MeV.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "gammaUpperMeV",
          expectedAnswer: fmt3(gUp, "MeV"),
          workingSteps: [`0.27 − 0.060 = ${fmt3(gUp, "MeV")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the frequency of the 0.060 MeV gamma photon emitted to the Np-237 ground state.",
          marks: 3,
          targetMode: "quantitative",
          targetQuantityKey: "gammaLowerFreqHz",
          expectedAnswer: fmt3(fLow, "Hz"),
          workingSteps: [
            `E = 0.060 × 10⁶ × 1.60 × 10⁻¹⁹ = 9.60 × 10⁻¹⁵ J`,
            `f = E / h = ${fmt3(fLow, "Hz")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Explain how the nucleon number A and proton number Z of Np-237 behave during gamma de-excitation.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "gammaNuclideAnchor",
          expectedAnswer: `${gNuc}.`,
          workingSteps: [gNuc],
        },
      ],
      workedSolution: `(a) ${fmt3(gUp, "MeV")}. (b) ${fmt3(fLow, "Hz")}. (c) ${gNuc}.`,
      markScheme: [
        { code: "A1", criterion: `Obtains ΔE = ${fmt3(gUp, "MeV")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Converts 0.060 MeV to 9.60 × 10⁻¹⁵ J.", marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies f = E / h.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains f = ${fmt3(fLow, "Hz")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States both A = 237 and Z = 93 remain unchanged.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Notes the gamma photon carries energy only with zero charge and zero nucleons.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  /* --- Plugin 5 Structured (3 items: Earth g-r, Mars g-r, Electric E-r) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 8.0,
      r2: 12.0,
      testValue: 650,
    };
    const q = solveKind("al-cg-radial-field-potential-graphs", spec);
    const trapMJ = numQ(q, "trapeziumDeltaVMJPerKg");
    const exMJ = numQ(q, "exactDeltaVMJPerKg");
    const work = numQ(q, "workDoneJ");
    const trapA = strQ(q, "trapeziumOverestimateAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rad-earth-gr`,
      conceptId: "radial-field-potential-graphs",
      templateArchetype: "al-cg-radial-field-potential-graphs",
      seed: nextSeed(),
      syllabi: alTag("3.7.2"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-radial-field-potential-graphs"),
      scenarioSpec: spec,
      hiddenQuantities: ["trapeziumDeltaVMJPerKg", "exactDeltaVMJPerKg", "workDoneJ"],
      requiredGivens: [
        { name: "r1", value: 8.0, source: "either" },
        { name: "r2", value: 12.0, source: "either" },
        { name: "testValue", value: 650, unit: "kg", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess Earth radial gravitational field area estimation, exact potential difference, work done lifting satellite, and trapezium overestimate",
        subpartStrategy: [
          "Estimate potential change using trapezium strip area",
          "Compute exact potential difference from GM and radii",
          "Calculate work done lifting satellite mass",
          "Explain why single trapezium overestimates convex curve area",
        ],
      },
      stem: "For Earth (GM = 3.99 × 10¹⁴ m³ s⁻²), the radial field strength is g₁ = 6.23 N kg⁻¹ at r₁ = 8.0 × 10⁶ m and g₂ = 2.77 N kg⁻¹ at r₂ = 12.0 × 10⁶ m. A 650 kg weather satellite is lifted from r₁ to r₂.",
      parts: [
        {
          partId: "a",
          prompt: "Estimate |ΔV| (in MJ kg⁻¹) from the shaded strip on the g–r graph using a single trapezium.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "trapeziumDeltaVMJPerKg",
          expectedAnswer: fmt3(trapMJ, "MJ kg⁻¹"),
          workingSteps: [`½(6.23 + 2.77) × 4.0 × 10⁶ = ${fmt3(trapMJ, "MJ kg⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the exact change in gravitational potential ΔV (in MJ kg⁻¹) between r₁ and r₂.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "exactDeltaVMJPerKg",
          expectedAnswer: fmt3(exMJ, "MJ kg⁻¹"),
          workingSteps: [`3.99 × 10¹⁴ (1/(8.0×10⁶) − 1/(12.0×10⁶)) = ${fmt3(exMJ, "MJ kg⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Using the exact ΔV, calculate the gravitational work required to lift the 650 kg satellite from r₁ to r₂.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "workDoneJ",
          expectedAnswer: fmt3(work, "J"),
          workingSteps: [`W = 650 × ${fmt3(exMJ)} × 10⁶ = ${fmt3(work, "J")}`],
        },
        {
          partId: "d",
          prompt: "Explain why your trapezium estimate in (a) exceeds the exact value in (b).",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "trapeziumOverestimateAnchor",
          expectedAnswer: `${trapA}.`,
          workingSteps: [trapA],
        },
      ],
      workedSolution: `(a) ${fmt3(trapMJ, "MJ kg⁻¹")}. (b) ${fmt3(exMJ, "MJ kg⁻¹")}. (c) ${fmt3(work, "J")}. (d) ${trapA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies trapezium area ½(g₁ + g₂)(r₂ − r₁).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains ${fmt3(trapMJ, "MJ kg⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies ΔV = GM(1/r₁ − 1/r₂).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains exact ΔV = ${fmt3(exMJ, "MJ kg⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Calculates W = mΔV = ${fmt3(work, "J")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Notes g ∝ 1/r² curves downward (concave up).", marks: 1, partId: "d" },
        { code: "B2", criterion: "Explains the straight chord lies above the curve, enclosing excess area.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 4.28e13,
      rSurface: 3.4,
      r1: 4.0,
      r2: 6.0,
      testValue: 320,
    };
    const q = solveKind("al-cg-radial-field-potential-graphs", spec);
    const g1 = numQ(q, "fieldAtR1");
    const exMJ = numQ(q, "exactDeltaVMJPerKg");
    const areaA = strQ(q, "areaUnderFieldAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rad-mars-gr`,
      conceptId: "radial-field-potential-graphs",
      templateArchetype: "al-cg-radial-field-potential-graphs",
      seed: nextSeed(),
      syllabi: alTag("3.7.2"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-radial-field-potential-graphs"),
      scenarioSpec: spec,
      hiddenQuantities: ["fieldAtR1", "exactDeltaVMJPerKg"],
      requiredGivens: [
        { name: "r1", value: 4.0, source: "either" },
        { name: "r2", value: 6.0, source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess Mars gravitational field strength, potential difference between two orbital radii, and graphical area relation",
        subpartStrategy: [
          "Calculate gravitational field strength at inner radius",
          "Calculate gravitational potential change between inner and outer radii",
          "Explain physical meaning of area under field graph",
        ],
      },
      stem: "A planetary probe orbits Mars (GM = 4.28 × 10¹³ m³ s⁻²) and transfers radially from r₁ = 4.0 × 10⁶ m to r₂ = 6.0 × 10⁶ m.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the gravitational field strength g₁ at r₁ = 4.0 × 10⁶ m.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "fieldAtR1",
          expectedAnswer: fmt3(g1, "N kg⁻¹"),
          workingSteps: [`g₁ = 4.28 × 10¹³ / (4.0 × 10⁶)² = ${fmt3(g1, "N kg⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the change in gravitational potential ΔV (in MJ kg⁻¹) between r₁ and r₂.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "exactDeltaVMJPerKg",
          expectedAnswer: fmt3(exMJ, "MJ kg⁻¹"),
          workingSteps: [`ΔV = 4.28 × 10¹³ (1/(4.0×10⁶) − 1/(6.0×10⁶)) = ${fmt3(exMJ, "MJ kg⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "State the graphical relationship linking the g–r graph and the V–r graph between r₁ and r₂.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "areaUnderFieldAnchor",
          expectedAnswer: `${areaA}, and g = −ΔV/Δr equals the negative gradient of V–r.`,
          workingSteps: [areaA],
        },
      ],
      workedSolution: `(a) ${fmt3(g1, "N kg⁻¹")}. (b) ${fmt3(exMJ, "MJ kg⁻¹")}. (c) ${areaA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies g = GM / r².", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains g₁ = ${fmt3(g1, "N kg⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies ΔV = GM(1/r₁ − 1/r₂).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ΔV = ${fmt3(exMJ, "MJ kg⁻¹")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States area under g–r graph between r₁ and r₂ equals |ΔV|.", marks: 1, partId: "c" },
        { code: "B2", criterion: "States g = −ΔV/Δr (negative gradient of V–r).", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "electric-positive",
      sourceStrength: 22500,
      rSurface: 0.12,
      r1: 0.25,
      r2: 0.5,
      testValue: 3.0,
    };
    const q = solveKind("al-cg-radial-field-potential-graphs", spec);
    const e1 = numQ(q, "fieldAtR1");
    const exV = numQ(q, "exactDeltaVMag");
    const wJ = numQ(q, "workDoneJ");
    const gradA = strQ(q, "potentialGradientAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rad-electric-dome`,
      conceptId: "radial-field-potential-graphs",
      templateArchetype: "al-cg-radial-field-potential-graphs",
      seed: nextSeed(),
      syllabi: alTag("3.7.3"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-radial-field-potential-graphs"),
      scenarioSpec: spec,
      hiddenQuantities: ["fieldAtR1", "exactDeltaVMag", "workDoneJ"],
      requiredGivens: [
        { name: "r1", value: 0.25, unit: "m", source: "either" },
        { name: "r2", value: 0.5, unit: "m", source: "either" },
        { name: "testValue", value: 3.0, unit: "μC", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess radial electric field strength, potential difference from E-r area, work done on positive charge, and potential gradient link",
        subpartStrategy: [
          "Compute radial electric field at inner point",
          "Compute potential difference between two radial points",
          "Compute electrical work moving test charge",
          "Relate field strength to potential gradient",
        ],
      },
      stem: "An isolated positively charged dome of radius 0.12 m produces a radial field characterized by Q/(4πε₀) = 2.25 × 10⁴ V m. A +3.0 μC test charge moves radially from r₂ = 0.50 m to r₁ = 0.25 m.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the radial electric field strength E₁ at r₁ = 0.25 m.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "fieldAtR1",
          expectedAnswer: fmt3(e1, "V m⁻¹"),
          workingSteps: [`E₁ = 2.25 × 10⁴ / 0.25² = ${fmt3(e1, "V m⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the magnitude of the electric potential difference |ΔV| between r₁ = 0.25 m and r₂ = 0.50 m.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "exactDeltaVMag",
          expectedAnswer: fmt3(exV, "V"),
          workingSteps: [`|ΔV| = 2.25 × 10⁴ (1/0.25 − 1/0.50) = ${fmt3(exV, "V")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the work ΔW = QΔV required to move the +3.0 μC test charge from r₂ to r₁.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "workDoneJ",
          expectedAnswer: fmt3(wJ, "J"),
          workingSteps: [`ΔW = 3.0 × 10⁻⁶ × ${fmt3(exV)} = ${fmt3(wJ, "J")}`],
        },
        {
          partId: "d",
          prompt: "Explain how E is read from the V–r graph and why E is largest near the dome surface.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "potentialGradientAnchor",
          expectedAnswer: `${gradA}.`,
          workingSteps: [gradA],
        },
      ],
      workedSolution: `(a) ${fmt3(e1, "V m⁻¹")}. (b) ${fmt3(exV, "V")}. (c) ${fmt3(wJ, "J")}. (d) ${gradA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies E = (Q/4πε₀) / r².", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains E₁ = ${fmt3(e1, "V m⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes ΔV = (Q/4πε₀)(1/r₁ − 1/r₂).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains |ΔV| = ${fmt3(exV, "V")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes ΔW = ${fmt3(wJ, "J")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States E equals magnitude of potential gradient ΔV/Δr.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Notes the 1/r potential curve is steepest closest to the surface.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 6 Structured (2 items: SHM Kinematics + SHM Energy-Time) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 42,
      periodS: 0.8,
      massKg: 0.25,
      queryTimeS: 0.15,
    };
    const q = solveKind("al-cg-shm-time-domain-graphs", spec);
    const xT = numQ(q, "displacementAtTMm");
    const vMax = numQ(q, "vMaxMPerS");
    const aMax = numQ(q, "aMaxMPerS2");
    const phV = strQ(q, "phaseVelocityAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-shm-kinematics`,
      conceptId: "shm-time-domain-graphs",
      templateArchetype: "al-cg-shm-time-domain-graphs",
      seed: nextSeed(),
      syllabi: alTag("3.6.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-shm-time-domain-graphs"),
      scenarioSpec: spec,
      hiddenQuantities: ["displacementAtTMm", "vMaxMPerS", "aMaxMPerS2"],
      requiredGivens: [
        { name: "amplitudeMm", value: 42, unit: "mm", source: "either" },
        { name: "periodS", value: 0.8, unit: "s", source: "either" },
        { name: "queryTimeS", value: 0.15, unit: "s", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess direct SHM cosine displacement evaluation, peak speed, peak acceleration, and velocity-displacement phase shift",
        subpartStrategy: [
          "Evaluate displacement using cosine law in radians",
          "Calculate maximum speed from angular frequency and amplitude",
          "Calculate maximum acceleration magnitude",
          "State phase shift between velocity and displacement graphs",
        ],
      },
      stem: "An undamped mass on a spring is released from x = +42 mm at t = 0 and oscillates with period T = 0.80 s obeying x = A cos(ωt).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the displacement x (in mm) at t = 0.15 s.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "displacementAtTMm",
          expectedAnswer: fmt3(xT, "mm"),
          workingSteps: [`ω = 2π/0.80 = 7.854 rad s⁻¹; x = 42 cos(7.854 × 0.15) = ${fmt3(xT, "mm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the maximum speed v_max of the mass.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "vMaxMPerS",
          expectedAnswer: fmt3(vMax, "m s⁻¹"),
          workingSteps: [`v_max = ωA = 7.854 × 0.042 = ${fmt3(vMax, "m s⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the maximum acceleration magnitude a_max of the mass.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "aMaxMPerS2",
          expectedAnswer: fmt3(aMax, "m s⁻²"),
          workingSteps: [`a_max = ω²A = (7.854)² × 0.042 = ${fmt3(aMax, "m s⁻²")}`],
        },
        {
          partId: "d",
          prompt: "State the phase difference between the v–t and x–t graphs and identify the instants in [0, T] when speed is maximum.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "phaseVelocityAnchor",
          expectedAnswer: `${phV} (at t = T/4 = 0.20 s and t = 3T/4 = 0.60 s).`,
          workingSteps: [phV],
        },
      ],
      workedSolution: `(a) ${fmt3(xT, "mm")}. (b) ${fmt3(vMax, "m s⁻¹")}. (c) ${fmt3(aMax, "m s⁻²")}. (d) ${phV}.`,
      markScheme: [
        { code: "M1", criterion: "Computes ω = 2π / 0.80 = 7.85 rad s⁻¹ and evaluates cos(ωt) in radians.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains x = ${fmt3(xT, "mm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies v_max = ωA with A = 0.042 m.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains v_max = ${fmt3(vMax, "m s⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes a_max = ω²A = ${fmt3(aMax, "m s⁻²")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States velocity leads displacement by π/2 rad (quarter period).", marks: 1, partId: "d" },
        { code: "B2", criterion: "Identifies equilibrium crossings at t = T/4 (0.20 s) and t = 3T/4 (0.60 s).", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "energy-time",
      amplitudeMm: 50,
      periodS: 1.0,
      massKg: 0.4,
      queryTimeS: 0.125,
    };
    const q = solveKind("al-cg-shm-time-domain-graphs", spec);
    const eTot = numQ(q, "totalEnergyMJ");
    const eFreq = numQ(q, "energyFrequencyHz");
    const enA = strQ(q, "energyTimePeriodAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-shm-energy-time`,
      conceptId: "shm-time-domain-graphs",
      templateArchetype: "al-cg-shm-time-domain-graphs",
      seed: nextSeed(),
      syllabi: alTag("3.6.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-shm-time-domain-graphs"),
      scenarioSpec: spec,
      hiddenQuantities: ["totalEnergyMJ", "totalEnergyJ", "energyFrequencyHz"],
      requiredGivens: [
        { name: "amplitudeMm", value: 50, unit: "mm", source: "either" },
        { name: "periodS", value: 1.0, unit: "s", source: "either" },
        { name: "massKg", value: 0.4, unit: "kg", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess undamped SHM total energy calculation, energy oscillation frequency, and graphical energy exchange explanation",
        subpartStrategy: [
          "Calculate total mechanical energy in millijoules",
          "Determine oscillation frequency of kinetic energy",
          "Explain period and phase of kinetic and potential energy curves",
        ],
      },
      stem: "A 0.40 kg glider on a frictionless air track executes undamped SHM of amplitude A = 50 mm and period T = 1.00 s, starting from x = +A at t = 0.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the constant total mechanical energy E_tot of the glider in millijoules (mJ).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "totalEnergyMJ",
          expectedAnswer: fmt3(eTot, "mJ"),
          workingSteps: [`ω = 2π rad s⁻¹; E_tot = ½(0.40)(2π)²(0.050)² = ${fmt3(eTot, "mJ")}`],
        },
        {
          partId: "b",
          prompt: "State the frequency with which kinetic energy E_k oscillates.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "energyFrequencyHz",
          expectedAnswer: fmt3(eFreq, "Hz"),
          workingSteps: [`f = 1/T = 1.00 Hz → f_E = 2f = ${fmt3(eFreq, "Hz")}`],
        },
        {
          partId: "c",
          prompt: "Describe how E_k, E_p, and E_tot vary over one full period T on the energy–time graph.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "energyTimePeriodAnchor",
          expectedAnswer: `${enA}.`,
          workingSteps: [enA],
        },
      ],
      workedSolution: `(a) ${fmt3(eTot, "mJ")}. (b) ${fmt3(eFreq, "Hz")}. (c) ${enA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies E_tot = ½mω²A² with ω = 2π / 1.00 and A = 0.050 m.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains E_tot = ${fmt3(eTot, "mJ")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Recognises kinetic energy peaks twice per period (f_E = 2f).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ${fmt3(eFreq, "Hz")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States E_k and E_p oscillate between 0 and E_tot with period T/2.", marks: 1, partId: "c" },
        { code: "B2", criterion: "States E_k + E_p = E_tot remains horizontal and constant throughout.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  /* --- Plugin 7 Structured (2 items: White-Light Double Slit + Grating Spectroscopy) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.45,
      screenDistanceM: 2.0,
      violetNm: 410,
      redNm: 690,
      gratingLinesPerMm: 300,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    };
    const q = solveKind("al-cg-white-light-interference-grating", spec);
    const wV = numQ(q, "fringeSpacingVioletMm");
    const wR = numQ(q, "fringeSpacingRedMm");
    const ordA = strQ(q, "whiteSpectrumOrderAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-white-double-slit`,
      conceptId: "white-light-interference-grating",
      templateArchetype: "al-cg-white-light-interference-grating",
      seed: nextSeed(),
      syllabi: alTag("3.3.2"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-white-light-interference-grating"),
      scenarioSpec: spec,
      hiddenQuantities: ["fringeSpacingVioletMm", "fringeSpacingRedMm"],
      requiredGivens: [
        { name: "slitSeparationMm", value: 0.45, unit: "mm", source: "either" },
        { name: "screenDistanceM", value: 2.0, unit: "m", source: "either" },
        { name: "violetNm", value: 410, unit: "nm", source: "stem" },
        { name: "redNm", value: 690, unit: "nm", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess white-light Young double-slit fringe spacing for violet and red wavelengths and colour ordering",
        subpartStrategy: [
          "Compute first-order violet fringe position",
          "Compute first-order red fringe position",
          "Explain central white fringe and violet-to-red outer spectra",
        ],
      },
      stem: "White light containing wavelengths from 410 nm (violet) to 690 nm (red) illuminates a double slit of separation s = 0.45 mm placed D = 2.00 m from a screen.",
      parts: [
        {
          partId: "a",
          prompt: "Using w = λD / s, calculate the distance from the central fringe to the first-order violet maximum (410 nm) in mm.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "fringeSpacingVioletMm",
          expectedAnswer: fmt3(wV, "mm"),
          workingSteps: [`w_v = (410 × 10⁻⁹ × 2.00) / (0.45 × 10⁻³) = ${fmt3(wV, "mm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the distance from the central fringe to the first-order red maximum (690 nm) in mm.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "fringeSpacingRedMm",
          expectedAnswer: fmt3(wR, "mm"),
          workingSteps: [`w_r = (690 × 10⁻⁹ × 2.00) / (0.45 × 10⁻³) = ${fmt3(wR, "mm")}`],
        },
        {
          partId: "c",
          prompt: "Describe the appearance of the central fringe and the outer fringes on the screen.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "whiteSpectrumOrderAnchor",
          expectedAnswer: `The central fringe is bright white (Δl = 0 for all λ), while ${ordA}.`,
          workingSteps: [ordA],
        },
      ],
      workedSolution: `(a) ${fmt3(wV, "mm")}. (b) ${fmt3(wR, "mm")}. (c) Central white fringe; ${ordA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies w = λD / s with SI conversions.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains w_violet = ${fmt3(wV, "mm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Substitutes λ = 690 nm into w = λD / s.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains w_red = ${fmt3(wR, "mm")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States central fringe is white because all colours have zero path difference.", marks: 1, partId: "c" },
        { code: "B2", criterion: "States outer fringes are spectra with violet inner and red outer edges.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 420,
      redNm: 660,
      gratingLinesPerMm: 500,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    };
    const q = solveKind("al-cg-white-light-interference-grating", spec);
    const dUm = numQ(q, "gratingSpacingUm");
    const thR = numQ(q, "firstOrderRedDeg");
    const maxN = numQ(q, "maxOrderRed");
    const derA = strQ(q, "gratingDerivationAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-grating-derivation`,
      conceptId: "white-light-interference-grating",
      templateArchetype: "al-cg-white-light-interference-grating",
      seed: nextSeed(),
      syllabi: alTag("3.3.2"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-white-light-interference-grating"),
      scenarioSpec: spec,
      hiddenQuantities: ["gratingSpacingUm", "firstOrderRedDeg", "maxOrderRed"],
      requiredGivens: [
        { name: "gratingLinesPerMm", value: 500, source: "either" },
        { name: "redNm", value: 660, unit: "nm", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess diffraction grating slit spacing, first-order angle, maximum integer order, and geometric derivation",
        subpartStrategy: [
          "Calculate slit spacing d in micrometres",
          "Calculate first-order diffraction angle for red light",
          "Determine highest observable integer order",
          "Explain geometric origin of d sin theta equals n lambda",
        ],
      },
      stem: "A diffraction grating ruled with 500 lines mm⁻¹ is illuminated at normal incidence by red laser light of wavelength 660 nm.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the slit separation d in micrometres (μm).",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "gratingSpacingUm",
          expectedAnswer: fmt3(dUm, "μm"),
          workingSteps: [`d = 1000 μm / 500 = ${fmt3(dUm, "μm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the diffraction angle θ₁ for the first-order (n = 1) maximum.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "firstOrderRedDeg",
          expectedAnswer: fmt3(thR, "°"),
          workingSteps: [`sin θ₁ = 0.660 / 2.00 = 0.330 → θ₁ = ${fmt3(thR, "°")}`],
        },
        {
          partId: "c",
          prompt: "Determine the highest order n observable on either side of the zero-order maximum.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "maxOrderRed",
          expectedAnswer: `${maxN}`,
          workingSteps: [`n_max = floor(d / λ) = floor(2.00 / 0.660) = floor(3.03) = ${maxN}`],
        },
        {
          partId: "d",
          prompt: "Explain geometrically how the condition d sin θ = nλ arises for rays leaving adjacent slits.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "gratingDerivationAnchor",
          expectedAnswer: `${derA}.`,
          workingSteps: [derA],
        },
      ],
      workedSolution: `(a) ${fmt3(dUm, "μm")}. (b) ${fmt3(thR, "°")}. (c) n = ${maxN}. (d) ${derA}.`,
      markScheme: [
        { code: "A1", criterion: `Finds d = ${fmt3(dUm, "μm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies sin θ₁ = λ / d.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains θ₁ = ${fmt3(thR, "°")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Uses sin θ ≤ 1 to evaluate d / λ = 3.03.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Rounds down to integer maximum order n = ${maxN}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Identifies path difference d sin θ from right-angled triangle between adjacent slits.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Sets path difference equal to integer multiple nλ for constructive superposition.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 8 Structured (3 items: Superposition Snapshots, Microwave Lab, First Harmonic) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 44,
      amplitudeCm: 2.8,
      nodeCountSpan: 3,
      waveSpeedMPerS: 88,
    };
    const q = solveKind("al-cg-stationary-wave-superposition", spec);
    const nSpace = numQ(q, "nodeSpacingCm");
    const antA = numQ(q, "antinodeAmplitudeCm");
    const flatA = strQ(q, "quarterPeriodFlatAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-stat-superposition`,
      conceptId: "stationary-wave-superposition",
      templateArchetype: "al-cg-stationary-wave-superposition",
      seed: nextSeed(),
      syllabi: alTag("3.3.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-stationary-wave-superposition"),
      scenarioSpec: spec,
      hiddenQuantities: ["nodeSpacingCm", "antinodeAmplitudeCm"],
      requiredGivens: [
        { name: "wavelengthCm", value: 44, unit: "cm", source: "stem" },
        { name: "amplitudeCm", value: 2.8, unit: "cm", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess stationary wave graphical superposition node spacing, antinode amplitude, and quarter-period cancellation",
        subpartStrategy: [
          "Calculate spacing between adjacent nodes",
          "Calculate maximum antinode amplitude",
          "Explain momentary flat profile at quarter period",
        ],
      },
      stem: "Two identical progressive waves of wavelength 44 cm and amplitude 2.8 cm travel in opposite directions along a taut string and superpose to form the stationary wave shown at t = 0, T/4, and T/2.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the distance between two adjacent nodes along the string.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "nodeSpacingCm",
          expectedAnswer: fmt3(nSpace, "cm"),
          workingSteps: [`Node spacing = λ / 2 = 44 / 2 = ${fmt3(nSpace, "cm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the amplitude of oscillation at an antinode.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "antinodeAmplitudeCm",
          expectedAnswer: fmt3(antA, "cm"),
          workingSteps: [`A_antinode = 2 × 2.8 = ${fmt3(antA, "cm")}`],
        },
        {
          partId: "c",
          prompt: "Explain why the resultant string profile is completely flat at t = T/4 yet continues oscillating at t = T/2.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "quarterPeriodFlatAnchor",
          expectedAnswer: `${flatA}, while particles at antinodes pass through equilibrium with maximum speed and kinetic energy.`,
          workingSteps: [flatA],
        },
      ],
      workedSolution: `(a) ${fmt3(nSpace, "cm")}. (b) ${fmt3(antA, "cm")}. (c) ${flatA}.`,
      markScheme: [
        { code: "M1", criterion: "Uses node-to-node separation = λ / 2.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains ${fmt3(nSpace, "cm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies constructive superposition A_max = 2 A_progressive.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ${fmt3(antA, "cm")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States opposite progressive waves are in antiphase everywhere at t = T/4.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Notes wave energy is temporarily wholly kinetic so the string overshoots into t = T/2.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-stationary-wave-superposition",
      mode: "microwave-reflector",
      wavelengthCm: 3.0,
      amplitudeCm: 1.0,
      nodeCountSpan: 5,
      waveSpeedMPerS: 3.0e8,
    };
    const q = solveKind("al-cg-stationary-wave-superposition", spec);
    const lam = numQ(q, "wavelengthCm");
    const fGhz = numQ(q, "frequencyGHz");
    const mwA = strQ(q, "microwaveSetupAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-stat-microwave-lab`,
      conceptId: "stationary-wave-superposition",
      templateArchetype: "al-cg-stationary-wave-superposition",
      seed: nextSeed(),
      syllabi: alTag("3.3.1"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: domainForKind("al-cg-stationary-wave-superposition"),
      scenarioSpec: spec,
      hiddenQuantities: ["wavelengthCm", "frequencyGHz", "nodeSpacingCm"],
      requiredGivens: [{ name: "nodeCountSpan", value: 5, source: "either" }],
      questionPlan: {
        targetSummary: "Assess microwave reflector stationary wave wavelength, frequency determination, and experimental uncertainty reduction",
        subpartStrategy: [
          "Calculate microwave wavelength from five half-wavelength intervals",
          "Calculate microwave transmitter frequency in gigahertz",
          "Explain formation of alternating probe minima and measurement advantage",
        ],
      },
      stem: "A microwave transmitter directs microwaves onto a vertical metal plate. Moving a probe detector along a metre rule records a span of 7.5 cm across 5 consecutive node-to-node intervals (between the 1st and 6th minima). Take c = 3.00 × 10⁸ m s⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the wavelength λ of the microwaves in cm.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "wavelengthCm",
          expectedAnswer: fmt3(lam, "cm"),
          workingSteps: [`5(λ/2) = 7.5 cm → λ = ${fmt3(lam, "cm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the frequency of the microwaves in GHz.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "frequencyGHz",
          expectedAnswer: fmt3(fGhz, "GHz"),
          workingSteps: [`f = 3.00 × 10⁸ / 0.030 = ${fmt3(fGhz, "GHz")}`],
        },
        {
          partId: "c",
          prompt: "Explain why alternating maxima and minima appear and why measuring across 5 intervals reduces percentage uncertainty.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "microwaveSetupAnchor",
          expectedAnswer: `${mwA}; measuring 5 intervals increases the measured distance fivefold for the same ruler uncertainty, cutting percentage uncertainty by a factor of five.`,
          workingSteps: [mwA],
        },
      ],
      workedSolution: `(a) ${fmt3(lam, "cm")}. (b) ${fmt3(fGhz, "GHz")}. (c) ${mwA}.`,
      markScheme: [
        { code: "M1", criterion: "Sets 5(λ/2) = 7.5 cm.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains λ = ${fmt3(lam, "cm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies f = c / λ in SI units.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains f = ${fmt3(fGhz, "GHz")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "Explains incident and reflected microwaves superpose to form stationary nodes spaced by λ/2.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Explains larger measured span lowers percentage uncertainty.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 64,
      amplitudeCm: 1.5,
      nodeCountSpan: 3,
      waveSpeedMPerS: 128,
    };
    const q = solveKind("al-cg-stationary-wave-superposition", spec);
    const l1 = numQ(q, "firstHarmonicLengthCm");
    const f1 = numQ(q, "frequencyHz");
    const phA = strQ(q, "phaseStationaryAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-stat-first-harmonic-phase`,
      conceptId: "stationary-wave-superposition",
      templateArchetype: "al-cg-stationary-wave-superposition",
      seed: nextSeed(),
      syllabi: alTag("3.3.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-stationary-wave-superposition"),
      scenarioSpec: spec,
      hiddenQuantities: ["firstHarmonicLengthCm", "frequencyHz"],
      requiredGivens: [
        { name: "wavelengthCm", value: 64, unit: "cm", source: "stem" },
        { name: "waveSpeedMPerS", value: 128, unit: "m s⁻¹", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess stationary string first-harmonic length, frequency, and internodal phase differences",
        subpartStrategy: [
          "Determine vibrating length for first harmonic",
          "Calculate first-harmonic frequency",
          "Contrast phase inside one loop versus across a node",
        ],
      },
      stem: "A stretched string supports a stationary wave of wavelength 64 cm with transverse wave speed 128 m s⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "State the vibrating length of string needed for this wavelength to correspond to the first harmonic.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "firstHarmonicLengthCm",
          expectedAnswer: fmt3(l1, "cm"),
          workingSteps: [`L = λ / 2 = 64 / 2 = ${fmt3(l1, "cm")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the first-harmonic frequency of the string.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "frequencyHz",
          expectedAnswer: fmt3(f1, "Hz"),
          workingSteps: [`f = 128 / 0.64 = ${fmt3(f1, "Hz")}`],
        },
        {
          partId: "c",
          prompt: "When the string instead vibrates in its third harmonic, compare the phase of two points within the same loop and two points in adjacent loops.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "phaseStationaryAnchor",
          expectedAnswer: `${phA}.`,
          workingSteps: [phA],
        },
      ],
      workedSolution: `(a) ${fmt3(l1, "cm")}. (b) ${fmt3(f1, "Hz")}. (c) ${phA}.`,
      markScheme: [
        { code: "M1", criterion: "Uses L = λ / 2 for the first harmonic.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains L = ${fmt3(l1, "cm")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies f = v / λ.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains f = ${fmt3(f1, "Hz")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States points within the same loop oscillate in phase (0 rad).", marks: 1, partId: "c" },
        { code: "B2", criterion: "States points in adjacent loops across a node oscillate in antiphase (π rad).", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  /* --- Plugin 9 Structured (2 items: Proton Cyclotron + CRO DC & UK Mains) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.5,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 45,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    };
    const q = solveKind("al-cg-cyclotron-cro-mains", spec);
    const fMHz = numQ(q, "cyclotronFreqMHz");
    const vExit = numQ(q, "exitSpeedMPerS");
    const keMeV = numQ(q, "exitKeMeV");
    const tDef = strQ(q, "teslaDefinitionAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-cyclotron-proton`,
      conceptId: "cyclotron-cro-mains",
      templateArchetype: "al-cg-cyclotron-cro-mains",
      seed: nextSeed(),
      syllabi: alTag("3.7.5"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("al-cg-cyclotron-cro-mains"),
      scenarioSpec: spec,
      hiddenQuantities: ["cyclotronFreqMHz", "exitSpeedMPerS", "exitKeMeV"],
      requiredGivens: [
        { name: "magneticFieldT", value: 1.5, unit: "T", source: "either" },
        { name: "deeRadiusM", value: 0.4, unit: "m", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess medical proton cyclotron RF frequency, exit speed, exit kinetic energy in MeV, and formal definition of the tesla",
        subpartStrategy: [
          "Calculate constant RF alternating frequency in megahertz",
          "Calculate proton speed at outer dee radius",
          "Calculate exit kinetic energy in MeV",
          "Define one tesla formally",
        ],
      },
      stem: "A medical cyclotron uses a uniform magnetic flux density B = 1.50 T and hollow metal dees of maximum radius R = 0.40 m to accelerate protons (m = 1.673 × 10⁻²⁷ kg, Q = 1.60 × 10⁻¹⁹ C).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the alternating RF supply frequency f in MHz.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "cyclotronFreqMHz",
          expectedAnswer: fmt3(fMHz, "MHz"),
          workingSteps: [`f = (1.50 × 1.60 × 10⁻¹⁹) / (2π × 1.673 × 10⁻²⁷) = ${fmt3(fMHz, "MHz")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the speed of a proton as it exits at radius R = 0.40 m.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "exitSpeedMPerS",
          expectedAnswer: fmt3(vExit, "m s⁻¹"),
          workingSteps: [`v = BQR / m = ${fmt3(vExit, "m s⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the non-relativistic exit kinetic energy of each proton in MeV.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "exitKeMeV",
          expectedAnswer: fmt3(keMeV, "MeV"),
          workingSteps: [`E_k = ½mv² / (1.60 × 10⁻¹³) = ${fmt3(keMeV, "MeV")}`],
        },
        {
          partId: "d",
          prompt: "State the formal definition of the tesla (T).",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "teslaDefinitionAnchor",
          expectedAnswer: `${tDef}.`,
          workingSteps: [tDef],
        },
      ],
      workedSolution: `(a) ${fmt3(fMHz, "MHz")}. (b) ${fmt3(vExit, "m s⁻¹")}. (c) ${fmt3(keMeV, "MeV")}. (d) ${tDef}.`,
      markScheme: [
        { code: "M1", criterion: "Applies f = BQ / (2πm).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains f = ${fmt3(fMHz, "MHz")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Rearranges BQv = mv²/R to v = BQR/m.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains v = ${fmt3(vExit, "m s⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes exit KE = ${fmt3(keMeV, "MeV")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Defines 1 T via 1 N per metre on a 1 A wire.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Explicitly specifies the wire is perpendicular to the magnetic field.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-mains",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 100,
      croDcShiftDiv: 3.1,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    };
    const q = solveKind("al-cg-cyclotron-cro-mains", spec);
    const vPeak = numQ(q, "mainsPeakV");
    const vPP = numQ(q, "mainsPeakToPeakV");
    const divs = numQ(q, "mainsCycleDivs");
    const croA = strQ(q, "croDcVoltmeterAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-cro-uk-mains`,
      conceptId: "cyclotron-cro-mains",
      templateArchetype: "al-cg-cyclotron-cro-mains",
      seed: nextSeed(),
      syllabi: alTag("3.7.5"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-cyclotron-cro-mains"),
      scenarioSpec: spec,
      hiddenQuantities: ["mainsPeakV", "mainsPeakToPeakV", "mainsCycleDivs"],
      requiredGivens: [
        { name: "mainsVrmsV", value: 230, unit: "V", source: "stem" },
        { name: "mainsFreqHz", value: 50, unit: "Hz", source: "stem" },
        { name: "croTimebaseMsPerDiv", value: 5.0, source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess UK mains peak voltage, peak-to-peak swing, oscilloscope horizontal cycle divisions, and DC voltmeter interpretation",
        subpartStrategy: [
          "Calculate UK mains peak voltage from RMS value",
          "Calculate peak-to-peak voltage swing",
          "Find horizontal graticule divisions per cycle",
          "Explain how oscilloscope measures a steady DC voltage",
        ],
      },
      stem: "An oscilloscope with Y-gain 100 V div⁻¹ and time-base 5.0 ms div⁻¹ displays the UK 230 V RMS, 50 Hz mains waveform via a safe isolating transformer.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the peak voltage V₀ of the UK mains supply.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "mainsPeakV",
          expectedAnswer: fmt3(vPeak, "V"),
          workingSteps: [`V₀ = √2 × 230 = ${fmt3(vPeak, "V")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the peak-to-peak voltage of the waveform.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "mainsPeakToPeakV",
          expectedAnswer: fmt3(vPP, "V"),
          workingSteps: [`V_p-p = 2 × ${fmt3(vPeak)} = ${fmt3(vPP, "V")}`],
        },
        {
          partId: "c",
          prompt: "Calculate how many horizontal grid divisions correspond to one complete 50 Hz mains cycle.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "mainsCycleDivs",
          expectedAnswer: fmt3(divs, "div"),
          workingSteps: [`T = 1 / 50 = 20.0 ms; divisions = 20.0 / 5.0 = ${fmt3(divs, "div")}`],
        },
        {
          partId: "d",
          prompt: "Explain how the same oscilloscope is used as a DC voltmeter to measure a steady direct potential difference.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "croDcVoltmeterAnchor",
          expectedAnswer: `${croA}.`,
          workingSteps: [croA],
        },
      ],
      workedSolution: `(a) ${fmt3(vPeak, "V")}. (b) ${fmt3(vPP, "V")}. (c) ${fmt3(divs, "div")}. (d) ${croA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies V₀ = √2 V_rms.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains V₀ = ${fmt3(vPeak, "V")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Computes V_p-p = ${fmt3(vPP, "V")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Finds period T = 20.0 ms and divides by 5.0 ms div⁻¹.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains ${fmt3(divs, "div")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States steady DC shifts the horizontal line vertically from the 0 V baseline.", marks: 1, partId: "d" },
        { code: "B2", criterion: "States V = vertical divisions × Y-gain setting.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 10 Structured (3 items: Co-60 Molar, C-14 Ship Timber, U-235 Critical Mass) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 2.4,
      molarMassGPerMol: 60,
      halfLifeSeconds: 1.66e8,
      c14LivingCpm: 16.0,
      c14SampleCpm: 6.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    };
    const q = solveKind("al-cg-molar-decay-c14-critical-mass", spec);
    const nNuc = numQ(q, "numberOfNuclei");
    const lam = numQ(q, "decayConstantPerS");
    const act = numQ(q, "initialActivityBq");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-molar-co60`,
      conceptId: "molar-decay-radiocarbon-critical-mass",
      templateArchetype: "al-cg-molar-decay-c14-critical-mass",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-molar-decay-c14-critical-mass"),
      scenarioSpec: spec,
      hiddenQuantities: ["numberOfNuclei", "decayConstantPerS", "initialActivityBq"],
      requiredGivens: [
        { name: "sampleMassMg", value: 2.4, unit: "mg", source: "either" },
        { name: "molarMassGPerMol", value: 60, source: "either" },
        { name: "halfLifeSeconds", value: 1.66e8, unit: "s", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess molar calculation of undecayed nuclei, decay constant, and initial becquerel activity",
        subpartStrategy: [
          "Compute number of nuclei from milligram mass and Avogadro constant",
          "Calculate decay constant from half-life",
          "Calculate initial sample activity",
        ],
      },
      stem: "A freshly sealed 2.40 mg sample of pure cobalt-60 (molar mass 60 g mol⁻¹) has half-life 1.66 × 10⁸ s. Take N_A = 6.02 × 10²³ mol⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the number of undecayed Co-60 nuclei N initially present.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "numberOfNuclei",
          expectedAnswer: fmt3(nNuc),
          workingSteps: [`N = (2.40 × 10⁻³ / 60) × 6.02 × 10²³ = ${fmt3(nNuc)}`],
        },
        {
          partId: "b",
          prompt: "Calculate the decay constant λ of Co-60 in s⁻¹.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "decayConstantPerS",
          expectedAnswer: fmt3(lam, "s⁻¹"),
          workingSteps: [`λ = ln 2 / (1.66 × 10⁸) = ${fmt3(lam, "s⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the initial activity A of the Co-60 source in becquerels (Bq).",
          marks: 2,
          dependsOnPartIds: ["a", "b"],
          targetMode: "quantitative",
          targetQuantityKey: "initialActivityBq",
          expectedAnswer: fmt3(act, "Bq"),
          workingSteps: [`A = λN = ${fmt3(act, "Bq")}`],
        },
      ],
      workedSolution: `(a) N = ${fmt3(nNuc)}. (b) λ = ${fmt3(lam, "s⁻¹")}. (c) A = ${fmt3(act, "Bq")}.`,
      markScheme: [
        { code: "M1", criterion: "Converts 2.40 mg to grams and multiplies (m/M) by N_A.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains N = ${fmt3(nNuc)}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies λ = ln 2 / T₁/₂.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains λ = ${fmt3(lam, "s⁻¹")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies A = λN.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains A = ${fmt3(act, "Bq")}.`, marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "c14-dating",
      sampleMassMg: 5.0,
      molarMassGPerMol: 14,
      halfLifeSeconds: 1.81e11,
      c14LivingCpm: 15.6,
      c14SampleCpm: 9.8,
      c14HalfLifeYr: 5730,
      probWindowS: 60,
    };
    const q = solveKind("al-cg-molar-decay-c14-critical-mass", spec);
    const lamYr = numQ(q, "c14LambdaPerYr");
    const ageYr = numQ(q, "c14AgeYears");
    const c14A = strQ(q, "c14AssumptionAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-c14-ship-timber`,
      conceptId: "molar-decay-radiocarbon-critical-mass",
      templateArchetype: "al-cg-molar-decay-c14-critical-mass",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-molar-decay-c14-critical-mass"),
      scenarioSpec: spec,
      hiddenQuantities: ["c14LambdaPerYr", "c14AgeYears"],
      requiredGivens: [
        { name: "c14LivingCpm", value: 15.6, source: "either" },
        { name: "c14SampleCpm", value: 9.8, source: "either" },
        { name: "c14HalfLifeYr", value: 5730, unit: "yr", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess carbon-fourteen decay constant per year, archaeological timber age, and radiocarbon limitations",
        subpartStrategy: [
          "Calculate annual carbon-fourteen decay constant",
          "Determine age of ship timber using natural logarithm",
          "State assumption and upper age limit of radiocarbon dating",
        ],
      },
      stem: "A wooden plank excavated from a sunken merchant vessel yields a corrected carbon-14 activity of 9.80 min⁻¹ per gram of carbon. Modern living oak has an activity of 15.6 min⁻¹ per gram, and the half-life of C-14 is 5730 yr.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the decay constant λ of carbon-14 in yr⁻¹.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "c14LambdaPerYr",
          expectedAnswer: fmt3(lamYr, "yr⁻¹"),
          workingSteps: [`λ = ln 2 / 5730 = ${fmt3(lamYr, "yr⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the age of the wooden plank in years.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "c14AgeYears",
          expectedAnswer: fmt3(ageYr, "yr"),
          workingSteps: [`t = ln(15.6 / 9.80) / ${fmt3(lamYr)} = ${fmt3(ageYr, "yr")}`],
        },
        {
          partId: "c",
          prompt: "State one key assumption of carbon-14 dating and explain why the method cannot accurately date artefacts older than about 60 000 years.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "c14AssumptionAnchor",
          expectedAnswer: `${c14A}.`,
          workingSteps: [c14A],
        },
      ],
      workedSolution: `(a) λ = ${fmt3(lamYr, "yr⁻¹")}. (b) t = ${fmt3(ageYr, "yr")}. (c) ${c14A}.`,
      markScheme: [
        { code: "M1", criterion: "Applies λ = ln 2 / 5730.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains λ = ${fmt3(lamYr, "yr⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Rearranges A = A₀e^(−λt) to t = ln(A₀/A) / λ.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains age t = ${fmt3(ageYr, "yr")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States assumption that atmospheric C-14/C-12 ratio was constant.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Explains after ~10 half-lives count rate is too close to background for reliable subtraction.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "critical-mass",
      sampleMassMg: 100,
      molarMassGPerMol: 235,
      halfLifeSeconds: 2.22e16,
      c14LivingCpm: 16.0,
      c14SampleCpm: 8.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    };
    const q = solveKind("al-cg-molar-decay-c14-critical-mass", spec);
    const critA = strQ(q, "criticalMassAnchor");
    const svA = strQ(q, "surfaceVolumeCriticalAnchor");
    const randA = strQ(q, "randomProbabilityAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-u235-critical-mass`,
      conceptId: "molar-decay-radiocarbon-critical-mass",
      templateArchetype: "al-cg-molar-decay-c14-critical-mass",
      seed: nextSeed(),
      syllabi: alTag("3.8"),
      format: "structured",
      questionStyle: "qualitative",
      difficulty: "standard",
      domain: domainForKind("al-cg-molar-decay-c14-critical-mass"),
      scenarioSpec: spec,
      hiddenQuantities: ["criticalMassAnchor", "surfaceVolumeCriticalAnchor", "randomProbabilityAnchor"],
      requiredGivens: [],
      questionPlan: {
        targetSummary: "Assess critical mass definition, surface-to-volume neutron escape geometry, and random nuclear decay probability",
        subpartStrategy: [
          "Define critical mass of fissile uranium",
          "Explain geometric surface-to-volume ratio effect on neutron escape",
          "Explain constant decay probability in spontaneous nuclear decay",
        ],
      },
      stem: "The diagram compares a sub-critical sphere of uranium-235 against a sphere at or above critical mass.",
      targetMode: "qualitative",
      parts: [
        {
          partId: "a",
          prompt: "Define what is meant by the critical mass of a fissile material such as uranium-235.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "criticalMassAnchor",
          expectedAnswer: `${critA}.`,
          workingSteps: [critA],
        },
        {
          partId: "b",
          prompt: "Explain in terms of surface-area-to-volume ratio why a sphere below critical mass cannot sustain a chain reaction.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "surfaceVolumeCriticalAnchor",
          expectedAnswer: `${svA}.`,
          workingSteps: [svA],
        },
        {
          partId: "c",
          prompt: "Distinguish between induced fission and spontaneous radioactive decay, stating the meaning of the decay constant λ.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "randomProbabilityAnchor",
          expectedAnswer: `Induced fission is triggered by neutron absorption, whereas ${randA}.`,
          workingSteps: [randA],
        },
      ],
      workedSolution: `(a) ${critA}. (b) ${svA}. (c) ${randA}.`,
      markScheme: [
        { code: "B1", criterion: "Defines critical mass as minimum mass of fissile material for a self-sustaining chain reaction.", marks: 1, partId: "a" },
        { code: "B2", criterion: "States on average at least one neutron per fission must trigger a subsequent fission.", marks: 1, partId: "a" },
        { code: "B1", criterion: "Notes smaller sphere has a higher surface-area-to-volume ratio (∝ 1/r).", marks: 1, partId: "b" },
        { code: "B2", criterion: "Explains a larger proportion of neutrons escape through the surface without hitting U-235 nuclei.", marks: 1, partId: "b" },
        { code: "B1", criterion: "Contrasts neutron-triggered fission with spontaneous random decay unaffected by environment.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Defines λ as constant probability of decay per nucleus per unit time.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  /* --- Plugin 11 Structured (3 items: Curved Tangent, Quadratic Projectile, Recoil & Triangle) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "curved-tangent",
      vTerminalMPerS: 32,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 18,
      launchAngleDeg: 35,
      cliffHeightM: 25,
      weightN: 120,
      angleLeftDeg: 40,
      angleRightDeg: 50,
      mass1Kg: 1.2,
      mass2Kg: 3.0,
      speed1MPerS: 2.5,
    };
    const q = solveKind("al-cg-curved-tangent-quadratic-recoil", spec);
    const aInst = numQ(q, "instantaneousAccelMPerS2");
    const aAvg = numQ(q, "averageAccelFromZeroMPerS2");
    const tanA = strQ(q, "tangentGradientAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-mech-curved-tangent`,
      conceptId: "curved-tangent-quadratic-recoil",
      templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
      seed: nextSeed(),
      syllabi: alTag("3.4.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-curved-tangent-quadratic-recoil"),
      scenarioSpec: spec,
      hiddenQuantities: ["instantaneousAccelMPerS2", "averageAccelFromZeroMPerS2"],
      requiredGivens: [{ name: "tangentTimeS", value: 2.0, unit: "s", source: "either" }],
      questionPlan: {
        targetSummary: "Assess curved velocity-time graph tangent acceleration versus average acceleration and terminal velocity explanation",
        subpartStrategy: [
          "Calculate instantaneous acceleration from tangent points",
          "Calculate average acceleration over initial two seconds",
          "Explain why instantaneous tangent slope differs from origin chord",
        ],
      },
      stem: "A probe descends through air following the curved v–t graph shown, approaching terminal velocity v_T = 32 m s⁻¹. At t = 2.0 s, its velocity is 12.59 m s⁻¹, and the tangent drawn at t = 2.0 s passes through (0.0 s, 2.89 m s⁻¹) and (6.0 s, 32.00 m s⁻¹).",
      parts: [
        {
          partId: "a",
          prompt: "Use the tangent line coordinates to calculate the instantaneous acceleration at t = 2.0 s.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "instantaneousAccelMPerS2",
          expectedAnswer: fmt3(aInst, "m s⁻²"),
          workingSteps: [`a = (32.00 − 2.89) / (6.0 − 0.0) = ${fmt3(aInst, "m s⁻²")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the average acceleration of the probe between t = 0 and t = 2.0 s.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "averageAccelFromZeroMPerS2",
          expectedAnswer: fmt3(aAvg, "m s⁻²"),
          workingSteps: [`a_avg = 12.59 / 2.0 = ${fmt3(aAvg, "m s⁻²")}`],
        },
        {
          partId: "c",
          prompt: "Explain why the instantaneous acceleration at t = 2.0 s is smaller than the average acceleration over [0, 2.0 s].",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "tangentGradientAnchor",
          expectedAnswer: `${tanA}; as speed rises, air drag increases so resultant downward force and acceleration steadily decrease.`,
          workingSteps: [tanA],
        },
      ],
      workedSolution: `(a) ${fmt3(aInst, "m s⁻²")}. (b) ${fmt3(aAvg, "m s⁻²")}. (c) ${tanA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies gradient Δv/Δt to the tangent points.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains instantaneous a = ${fmt3(aInst, "m s⁻²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Divides Δv = 12.59 m s⁻¹ by Δt = 2.0 s.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains average a = ${fmt3(aAvg, "m s⁻²")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "States drag increases with speed, reducing resultant force and slope of the v–t curve.", marks: 1, partId: "c" },
        { code: "B2", criterion: "Links instantaneous acceleration to tangent gradient rather than origin chord.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "quadratic-projectile",
      vTerminalMPerS: 30,
      tauS: 5.0,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 22,
      launchAngleDeg: 35,
      cliffHeightM: 40,
      weightN: 150,
      angleLeftDeg: 35,
      angleRightDeg: 55,
      mass1Kg: 0.8,
      mass2Kg: 2.4,
      speed1MPerS: 3.0,
    };
    const q = solveKind("al-cg-curved-tangent-quadratic-recoil", spec);
    const tFl = numQ(q, "quadraticFlightTimeS");
    const rng = numQ(q, "horizontalRangeM");
    const vImp = numQ(q, "impactSpeedMPerS");
    const airA = strQ(q, "airResistanceTrajectoryAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-mech-quadratic-cliff`,
      conceptId: "curved-tangent-quadratic-recoil",
      templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
      seed: nextSeed(),
      syllabi: alTag("3.4.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("al-cg-curved-tangent-quadratic-recoil"),
      scenarioSpec: spec,
      hiddenQuantities: ["quadraticFlightTimeS", "horizontalRangeM", "impactSpeedMPerS"],
      requiredGivens: [
        { name: "launchSpeedMPerS", value: 22, unit: "m s⁻¹", source: "either" },
        { name: "launchAngleDeg", value: 35, unit: "°", source: "either" },
        { name: "cliffHeightM", value: 40, unit: "m", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess quadratic-formula cliff projectile flight time, horizontal range, impact speed, and air resistance trajectory comparison",
        subpartStrategy: [
          "Solve quadratic SUVAT equation for flight time",
          "Calculate horizontal distance to sea impact",
          "Determine impact speed via energy or components",
          "Describe effect of air resistance on projectile path",
        ],
      },
      stem: "A signal canister is fired at 22 m s⁻¹ at 35° above the horizontal from the top of a 40 m vertical cliff above the sea. Take g = 9.81 m s⁻².",
      parts: [
        {
          partId: "a",
          prompt: "Neglecting air resistance, form a quadratic equation in t from s = ut + ½at² and calculate the total flight time until sea impact.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "quadraticFlightTimeS",
          expectedAnswer: fmt3(tFl, "s"),
          workingSteps: [
            `u_y = 22 sin 35° = 12.62 m s⁻¹; 4.905t² − 12.62t − 40 = 0`,
            `t = (12.62 + √(159.2 + 784.8)) / 9.81 = ${fmt3(tFl, "s")}`,
          ],
        },
        {
          partId: "b",
          prompt: "Calculate the horizontal distance from the foot of the cliff to the impact point.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "horizontalRangeM",
          expectedAnswer: fmt3(rng, "m"),
          workingSteps: [`range = (22 cos 35°) × ${fmt3(tFl)} = ${fmt3(rng, "m")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the speed of the canister immediately before striking the water.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "impactSpeedMPerS",
          expectedAnswer: fmt3(vImp, "m s⁻¹"),
          workingSteps: [`v = √(22² + 2 × 9.81 × 40) = ${fmt3(vImp, "m s⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Describe how air resistance alters the actual trajectory compared with the vacuum parabola shown.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "airResistanceTrajectoryAnchor",
          expectedAnswer: `${airA}.`,
          workingSteps: [airA],
        },
      ],
      workedSolution: `(a) t = ${fmt3(tFl, "s")}. (b) range = ${fmt3(rng, "m")}. (c) v = ${fmt3(vImp, "m s⁻¹")}. (d) ${airA}.`,
      markScheme: [
        { code: "M1", criterion: "Resolves u_y = 22 sin 35° and forms 4.905t² − 12.62t − 40 = 0.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Solves quadratic for positive root t = ${fmt3(tFl, "s")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Multiplies u_x = 22 cos 35° by flight time.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains range = ${fmt3(rng, "m")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Calculates impact speed v = ${fmt3(vImp, "m s⁻¹")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States both maximum height and horizontal range decrease.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Notes the trajectory becomes asymmetric with a steeper final descent.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "recoil-explosion",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.2,
      mass2Kg: 3.6,
      speed1MPerS: 2.7,
    };
    const q = solveKind("al-cg-curved-tangent-quadratic-recoil", spec);
    const v2 = numQ(q, "recoilSpeed2MPerS");
    const totKe = numQ(q, "totalKeReleasedJ");
    const keRatio = numQ(q, "keRatio1To2");
    const recA = strQ(q, "recoilKeSplitAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-mech-recoil-explosion`,
      conceptId: "curved-tangent-quadratic-recoil",
      templateArchetype: "al-cg-curved-tangent-quadratic-recoil",
      seed: nextSeed(),
      syllabi: alTag("3.4.1"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("al-cg-curved-tangent-quadratic-recoil"),
      scenarioSpec: spec,
      hiddenQuantities: ["recoilSpeed2MPerS", "totalKeReleasedJ", "keRatio1To2"],
      requiredGivens: [
        { name: "mass1Kg", value: 1.2, unit: "kg", source: "either" },
        { name: "mass2Kg", value: 3.6, unit: "kg", source: "either" },
        { name: "speed1MPerS", value: 2.7, unit: "m s⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess recoil speed from momentum conservation, total kinetic energy released, and kinetic energy ratio between fragments",
        subpartStrategy: [
          "Calculate recoil speed of heavier trolley",
          "Calculate total elastic energy converted to kinetic energy",
          "Compute ratio of lighter to heavier trolley kinetic energy",
          "Explain why lighter fragment receives more kinetic energy",
        ],
      },
      stem: "Two dynamics trolleys of masses m₁ = 1.2 kg and m₂ = 3.6 kg are held at rest against a compressed spring on a smooth horizontal track. When released, the 1.2 kg trolley moves left at 2.7 m s⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the recoil speed v₂ of the 3.6 kg trolley to the right.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "recoilSpeed2MPerS",
          expectedAnswer: fmt3(v2, "m s⁻¹"),
          workingSteps: [`v₂ = (1.2 × 2.7) / 3.6 = ${fmt3(v2, "m s⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the total kinetic energy released from the compressed spring.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "totalKeReleasedJ",
          expectedAnswer: fmt3(totKe, "J"),
          workingSteps: [`E_k1 + E_k2 = ½(1.2)(2.7)² + ½(3.6)(0.90)² = 4.374 + 1.458 = ${fmt3(totKe, "J")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the ratio E_k1 / E_k2 of the lighter trolley's kinetic energy to the heavier trolley's kinetic energy.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "keRatio1To2",
          expectedAnswer: fmt3(keRatio),
          workingSteps: [`4.374 / 1.458 = ${fmt3(keRatio)}`],
        },
        {
          partId: "d",
          prompt: "Explain in terms of momentum why the lighter trolley always receives the larger share of kinetic energy in a 1D explosion from rest.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "recoilKeSplitAnchor",
          expectedAnswer: `${recA}.`,
          workingSteps: [recA],
        },
      ],
      workedSolution: `(a) ${fmt3(v2, "m s⁻¹")}. (b) ${fmt3(totKe, "J")}. (c) ${fmt3(keRatio)}. (d) ${recA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies 0 = m₁v₁ + m₂v₂.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains v₂ = ${fmt3(v2, "m s⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes ½m₁v₁² + ½m₂v₂².", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains total KE = ${fmt3(totKe, "J")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Finds ratio = ${fmt3(keRatio)}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States equal momentum magnitudes p₁ = p₂.", marks: 1, partId: "d" },
        { code: "B2", criterion: "Links smaller mass to greater speed and larger E_k = p²/(2m).", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  /* --- Plugin 12 Structured (2 items: RP9 Charging Y13 + RP10 Varying L & B Y13) --- */
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp9-charging",
      supplyVoltageV: 9.0,
      resistanceKOhm: 68,
      capacitanceUf: 820,
      chargeTimeS: 45,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 45,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 140,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.8,
      rp5LengthM: 0.6,
      rp5DiameterMm: 0.32,
    };
    const q = solveKind("al-cg-units-repeatability-rp-polish", spec);
    const tau = numQ(q, "timeConstantTauS");
    const vc = numQ(q, "vcAtTV");
    const i0 = numQ(q, "initialCurrentMa");
    const rp9A = strQ(q, "rp9ChargingLinearAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rp9-charging`,
      conceptId: "units-repeatability-rp-polish",
      templateArchetype: "al-cg-units-repeatability-rp-polish",
      seed: nextSeed(),
      syllabi: alTag("3.7.4"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: domainForKind("al-cg-units-repeatability-rp-polish"),
      scenarioSpec: spec,
      hiddenQuantities: ["timeConstantTauS", "vcAtTV", "initialCurrentMa"],
      requiredGivens: [
        { name: "supplyVoltageV", value: 9.0, unit: "V", source: "either" },
        { name: "resistanceKOhm", value: 68, unit: "kΩ", source: "either" },
        { name: "capacitanceUf", value: 820, unit: "μF", source: "either" },
        { name: "chargeTimeS", value: 45, unit: "s", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess Required Practical nine capacitor charging time constant, voltage at time t, initial current, and logarithmic linearization",
        subpartStrategy: [
          "Calculate RC time constant",
          "Calculate capacitor potential difference during charging",
          "Calculate initial charging current in milliamperes",
          "Explain logarithmic plot linearization and I-t area",
        ],
      },
      stem: "In AQA Required Practical 9, a student charges an initially uncharged 820 μF capacitor through a 68 kΩ resistor from a 9.0 V supply, logging capacitor potential difference V_C against time t.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the time constant τ = RC of the charging circuit.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "timeConstantTauS",
          expectedAnswer: fmt3(tau, "s"),
          workingSteps: [`τ = (68 × 10³)(820 × 10⁻⁶) = ${fmt3(tau, "s")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the capacitor potential difference V_C at t = 45 s.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "vcAtTV",
          expectedAnswer: fmt3(vc, "V"),
          workingSteps: [`V_C = 9.0(1 − e^(−45/55.8)) = ${fmt3(vc, "V")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the initial charging current I₀ in mA immediately after closing the switch.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "initialCurrentMa",
          expectedAnswer: fmt3(i0, "mA"),
          workingSteps: [`I₀ = 9.0 / (68 × 10³) = ${fmt3(i0, "mA")}`],
        },
        {
          partId: "d",
          prompt: "Explain how to linearise the charging data to verify τ graphically and state the physical meaning of the area under the charging I–t graph.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "rp9ChargingLinearAnchor",
          expectedAnswer: `${rp9A}.`,
          workingSteps: [rp9A],
        },
      ],
      workedSolution: `(a) ${fmt3(tau, "s")}. (b) ${fmt3(vc, "V")}. (c) ${fmt3(i0, "mA")}. (d) ${rp9A}.`,
      markScheme: [
        { code: "A1", criterion: `Obtains τ = ${fmt3(tau, "s")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies V_C = V₀(1 − e^(−t/RC)).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains V_C = ${fmt3(vc, "V")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Uses I₀ = V₀ / R at t = 0 when V_C = 0.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains I₀ = ${fmt3(i0, "mA")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States plotting ln(V₀ − V_C) vs t yields a straight line of gradient −1/(RC).", marks: 1, partId: "d" },
        { code: "B2", criterion: "States area under I–t curve equals total charge Q stored.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }
  {
    const spec: Record<string, unknown> = {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp10-length-field",
      supplyVoltageV: 12.0,
      resistanceKOhm: 68,
      capacitanceUf: 1000,
      chargeTimeS: 40,
      powerKw: 3.0,
      durationHours: 4.0,
      rp10CurrentA: 4.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 55,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 160,
      rp5AmmeterA: 0.5,
      rp5VoltmeterV: 2.2,
      rp5LengthM: 0.75,
      rp5DiameterMm: 0.36,
    };
    const q = solveKind("al-cg-units-repeatability-rp-polish", spec);
    const fMn = numQ(q, "magForceMn");
    const mG = numQ(q, "balanceMassReadingG");
    const grad = numQ(q, "forcePerLengthNPerM");
    const rp10A = strQ(q, "rp10VaryLBAnchor");

    out.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-struct-rp10-length-field`,
      conceptId: "units-repeatability-rp-polish",
      templateArchetype: "al-cg-units-repeatability-rp-polish",
      seed: nextSeed(),
      syllabi: alTag("3.7.5"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: domainForKind("al-cg-units-repeatability-rp-polish"),
      scenarioSpec: spec,
      hiddenQuantities: ["magForceMn", "balanceMassReadingG", "forcePerLengthNPerM"],
      requiredGivens: [
        { name: "rp10CurrentA", value: 4.0, unit: "A", source: "either" },
        { name: "rp10LengthCm", value: 6.0, unit: "cm", source: "either" },
        { name: "rp10FieldMt", value: 55, unit: "mT", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess Required Practical ten magnetic force varying active wire length and flux density on a tared top-pan balance",
        subpartStrategy: [
          "Calculate magnetic force in millinewtons",
          "Calculate top-pan balance mass reading in grams using standard UK gravity",
          "Determine gradient of force versus active length graph",
          "Explain Newton third law reaction and direct proportionality to L and B",
        ],
      },
      stem: "In AQA Required Practical 10, a stiff copper wire carrying a steady current I = 4.0 A passes horizontally perpendicular to a uniform magnetic field B = 55 mT between magnadur poles mounted on a tared top-pan balance. The active length of wire inside the field is L = 6.0 cm. Take g = 9.81 m s⁻².",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the magnitude of the magnetic force F on the wire in millinewtons (mN).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "magForceMn",
          expectedAnswer: fmt3(fMn, "mN"),
          workingSteps: [`F = (55 × 10⁻³)(4.0)(0.060) = ${fmt3(fMn, "mN")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the change in balance mass reading Δm in grams when the current is switched on.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "balanceMassReadingG",
          expectedAnswer: fmt3(mG, "g"),
          workingSteps: [`Δm = F / g = (${fmt3(fMn)} × 10⁻³) / 9.81 = ${fmt3(mG, "g")}`],
        },
        {
          partId: "c",
          prompt: "The student repeats the measurement for several yoke lengths L while holding I = 4.0 A and B = 55 mT fixed. Calculate the expected gradient of the F versus L graph in N m⁻¹.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "forcePerLengthNPerM",
          expectedAnswer: fmt3(grad, "N m⁻¹"),
          workingSteps: [`gradient = B I = (55 × 10⁻³)(4.0) = ${fmt3(grad, "N m⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Explain why the balance reading increases and how the F–L graph changes when stronger magnets of higher flux density B are substituted.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "rp10VaryLBAnchor",
          expectedAnswer: `By Newton's third law, an upward magnetic force on the wire produces an equal downward force on the magnet yoke; ${rp10A}.`,
          workingSteps: [rp10A],
        },
      ],
      workedSolution: `(a) ${fmt3(fMn, "mN")}. (b) ${fmt3(mG, "g")}. (c) ${fmt3(grad, "N m⁻¹")}. (d) ${rp10A}.`,
      markScheme: [
        { code: "M1", criterion: "Applies F = BIL in SI units.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains F = ${fmt3(fMn, "mN")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Divides F by g = 9.81 m s⁻² and converts kg to g.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains Δm = ${fmt3(mG, "g")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Calculates F–L gradient BI = ${fmt3(grad, "N m⁻¹")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Applies Newton's third law: equal and opposite downward force acts on the magnet yoke.", marks: 1, partId: "d" },
        { code: "B2", criterion: "States F–L line remains straight through origin with steeper gradient proportional to B.", marks: 1, partId: "d" },
      ],
      totalMarks: 7,
      generatorModel: model,
    });
  }

  return out;
}

/* ========================================================================== */
/*  Public Generator Entry Point (144 Candidates: 12/Plugin Across 12 Plugins)*/
/* ========================================================================== */

export function generateAlevelCoreGapsCandidates(
  options: GenerateAlevelCoreGapsOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED;
  const generatorModel = options.generatorModel ?? ALEVEL_CORE_GAPS_DEFAULT_MODEL;

  const candidates: CandidateQuestionInput[] = [];
  let cursor = 1;

  // 1. Bank 1: 53 Pure Qualitative / Conceptual MCQs
  for (const bp of QUAL_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchorText = strQ(solved, bp.targetQuantityKey);
    const correctText =
      `${bp.correctPrefix ?? ""}${anchorText}${bp.correctSuffix ?? ""}`.trim();
    const optionsList = buildVerbalOptions(correctText, bp.distractors, seed);

    candidates.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-qual-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.templateArchetype,
      seed,
      syllabi: alTag(bp.subtopic, bp.extraSubtopic),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [bp.targetQuantityKey],
      requiredGivens: [],
      questionPlan: {
        targetSummary: `Assess qualitative core concept for ${bp.conceptId}`,
        distractorStrategy: [
          "Reversing physical causal direction or sign convention",
          "Confusing neighbouring A-Level syllabus regimes or apparatus",
          "Applying a common exam mark-scheme misconception",
        ],
      },
      stem: bp.stem,
      options: optionsList,
      targetMode: "qualitative",
      targetQuantityKey: bp.targetQuantityKey,
      workedSolution: `${bp.workedNote} Therefore the correct statement is: ${correctText}`,
      markScheme: [
        {
          code: "B1",
          criterion: `Selects correct conceptual explanation: ${anchorText}.`,
          marks: 1,
        },
      ],
      totalMarks: 1,
      generatorModel,
    });
  }

  // 2. Bank 2: 55 Quantitative / Graph / Practical MCQs
  for (const bp of QUANT_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const truth = numQ(solved, bp.targetQuantityKey);
    const distractors = bp.buildDistractors(solved);
    const optionsList = buildNumericOptions(truth, bp.unit, distractors, seed);
    const { worked, markCriterion } = bp.buildWorked(solved);

    candidates.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-quant-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.templateArchetype,
      seed,
      syllabi: alTag(bp.subtopic),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [...bp.hiddenQuantities],
      requiredGivens: [...bp.requiredGivens],
      questionPlan: {
        targetSummary: `Assess quantitative calculation for ${bp.conceptId}`,
        distractorStrategy: [
          "Omitting a required numerical scaling factor or constant",
          "Substituting an intermediate or unconverted non-SI value",
          "Applying an inverted or complementary algebraic relation",
        ],
      },
      stem: bp.stem,
      options: optionsList,
      targetMode: "quantitative",
      targetQuantityKey: bp.targetQuantityKey,
      workedSolution: worked,
      markScheme: [
        {
          code: "A1",
          criterion: markCriterion,
          marks: 1,
        },
      ],
      totalMarks: 1,
      generatorModel,
    });
  }

  // 3. Bank 3: 7 Authentic 6-Mark Level-of-Response (LoR) Structured Questions
  const lorCodes = ["L1a", "L1b", "L2a", "L2b", "L3a", "L3b"] as const;
  for (const bp of LOR_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchor = strQ(solved, bp.targetQuantityKey);
    const fullExpected = `${anchor}. ${bp.expectedAnswerSuffix}`;

    const part: StructuredQuestionPart = {
      partId: "a",
      prompt: bp.partPrompt,
      marks: 6,
      targetMode: "qualitative",
      targetQuantityKey: bp.targetQuantityKey,
      expectedAnswer: fullExpected,
      workingSteps: [...bp.workingSteps],
    };

    const markScheme: MarkSchemePoint[] = lorCodes.map((code, i) => ({
      code,
      criterion: bp.criteria6[i],
      marks: 1,
      partId: "a",
    }));

    candidates.push({
      id: `${ALEVEL_CORE_GAPS_ID_PREFIX}-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.templateArchetype,
      seed,
      syllabi: alTag(bp.subtopic, bp.extraSubtopic),
      format: "structured",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [bp.targetQuantityKey],
      requiredGivens: [],
      questionPlan: {
        targetSummary: `Assess extended level-of-response reasoning for ${bp.conceptId}`,
        subpartStrategy: [
          "Award level one marks for foundational physical definitions and apparatus",
          "Award level two marks for linked causal mechanism and graphical or algebraic relations",
          "Award level three marks for full synoptic synthesis and exam mark-scheme precision",
        ],
      },
      stem: bp.stem,
      targetMode: "qualitative",
      parts: [part],
      workedSolution: fullExpected,
      markScheme,
      totalMarks: 6,
      generatorModel,
    });
  }

  // 4. Bank 4: 29 Multi-Part Mixed-Exam Structured Questions
  const structuredItems = buildStructuredQuestions(baseSeed + cursor, generatorModel);
  candidates.push(...structuredItems);

  return candidates;
}
