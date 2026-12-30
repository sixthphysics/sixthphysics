import { buildOptionEquivalenceKey } from "@/lib/bank-pipeline/numeric-checker";
import {
  CandidateQuestionInput,
  MCQ_OPTION_LABELS,
  McqOptionItem,
  PhysicsDomainId,
  QuestionDifficulty,
  QuestionStyleTag,
  RequiredGivenSpec,
  SyllabusTag,
} from "@/lib/bank-pipeline/types";
import {
  IB_ATOMIC_MASS_U_MEV,
  IB_ELEMENTARY_E,
  IB_G_CONST,
  IB_G_MS2,
  IB_PARTIAL_COMPLETE_PLUGINS_BY_KIND,
  IB_PLANCK_H,
  IB_SPEED_C,
  IbPartialCompleteScenarioKind,
} from "@/lib/visuals/ib-partial-complete";

export const IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED = 83_000_000;
export const IB_PARTIAL_COMPLETE_ID_PREFIX = "sp-v3-ib-pc";
export const IB_PARTIAL_COMPLETE_DEFAULT_MODEL =
  "deterministic-ib-partial-complete-v3/1.0.0";

export interface GenerateIbPartialCompleteOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

/* -------------------------------------------------------------------------- */
/*  Formatting, Solver Dispatch & Canonical IB 2025 Syllabus Helpers          */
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

function toSup(exp: number): string {
  return [...String(exp)].map((ch) => SUP_DIGITS[ch] ?? ch).join("");
}

function fmtSig(value: number, sigFigs: number, unit?: string): string {
  if (Object.is(value, -0) || Math.abs(value) < 1e-45) {
    if (!unit) return "0";
    return unit === "%" || unit === "°" ? `0${unit}` : `0 ${unit}`;
  }
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const rounded = Number(abs.toPrecision(sigFigs));
  let numStr: string;
  if (rounded >= 1e3 || rounded < 1e-2) {
    let exp = Math.floor(Math.log10(abs));
    let mant = abs / 10 ** exp;
    if (Number(mant.toPrecision(sigFigs)) >= 10) {
      exp += 1;
      mant /= 10;
    }
    numStr = `${sign}${mant.toPrecision(sigFigs)} × 10${toSup(exp)}`;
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
  kind: IbPartialCompleteScenarioKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  return IB_PARTIAL_COMPLETE_PLUGINS_BY_KIND[kind].solve(spec).quantities;
}

function domainForKind(kind: IbPartialCompleteScenarioKind): PhysicsDomainId {
  return IB_PARTIAL_COMPLETE_PLUGINS_BY_KIND[kind].domain;
}

function numVal(
  q: Record<string, number | string | boolean>,
  key: string,
): number {
  const v = q[key];
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`Expected finite number for solver key "${key}", got ${String(v)}`);
  }
  return v;
}

function strVal(
  q: Record<string, number | string | boolean>,
  key: string,
): string {
  const v = q[key];
  if (typeof v !== "string" || !v.trim()) {
    throw new Error(`Expected non-empty string for solver key "${key}", got ${String(v)}`);
  }
  return v;
}

type IbSubtopicKey =
  | "A.1-SL"
  | "A.2-SL"
  | "A.3-SL"
  | "B.5-SL"
  | "C.1-SL"
  | "C.1-HL"
  | "C.2-SL"
  | "C.3-SL"
  | "C.3-HL"
  | "C.4-SL"
  | "D.1-SL"
  | "D.1-HL"
  | "D.4-HL"
  | "E.3-SL"
  | "E.3-HL"
  | "E.4-SL";

const IB_SYLLABUS_MAP: Readonly<
  Record<IbSubtopicKey, { level: "SL" | "HL"; topicId: string; subtopicId: string }>
> = {
  "A.1-SL": { level: "SL", topicId: "ib-theme-a", subtopicId: "ib-a1-kinematics" },
  "A.2-SL": { level: "SL", topicId: "ib-theme-a", subtopicId: "ib-a2-forces-momentum" },
  "A.3-SL": { level: "SL", topicId: "ib-theme-a", subtopicId: "ib-a3-work-energy-power" },
  "B.5-SL": { level: "SL", topicId: "ib-theme-b", subtopicId: "ib-b5-current-circuits" },
  "C.1-SL": { level: "SL", topicId: "ib-theme-c", subtopicId: "ib-c1-shm" },
  "C.1-HL": { level: "HL", topicId: "ib-theme-c", subtopicId: "ib-c1-shm" },
  "C.2-SL": { level: "SL", topicId: "ib-theme-c", subtopicId: "ib-c2-wave-model" },
  "C.3-SL": { level: "SL", topicId: "ib-theme-c", subtopicId: "ib-c3-wave-phenomena" },
  "C.3-HL": { level: "HL", topicId: "ib-theme-c", subtopicId: "ib-c3-wave-phenomena" },
  "C.4-SL": { level: "SL", topicId: "ib-theme-c", subtopicId: "ib-c4-standing-waves-resonance" },
  "D.1-SL": { level: "SL", topicId: "ib-theme-d", subtopicId: "ib-d1-gravitational-fields" },
  "D.1-HL": { level: "HL", topicId: "ib-theme-d", subtopicId: "ib-d1-gravitational-fields" },
  "D.4-HL": { level: "HL", topicId: "ib-theme-d", subtopicId: "ib-d4-induction" },
  "E.3-SL": { level: "SL", topicId: "ib-theme-e", subtopicId: "ib-e3-radioactive-decay" },
  "E.3-HL": { level: "HL", topicId: "ib-theme-e", subtopicId: "ib-e3-radioactive-decay" },
  "E.4-SL": { level: "SL", topicId: "ib-theme-e", subtopicId: "ib-e4-fission" },
};

const PLUGIN_CONCEPT_ID: Readonly<Record<IbPartialCompleteScenarioKind, string>> = {
  "ib-a1-elevated-projectile-drag": "ib-a1-elevated-projectile-fluid-drag",
  "ib-a2-fbd-buoyancy-stokes-var": "ib-a2-fbd-buoyancy-stokes-variable-mass",
  "ib-a3-sankey-fuel-energy-balance": "ib-a3-sankey-fuel-energy-conservation",
  "ib-b5-cells-solar-nonohmic": "ib-b5-solar-cells-nonohmic-potentiometer",
  "ib-c1-shm-phase-angle-graphs": "ib-c1-shm-phase-angle-energy-graphs",
  "ib-c2-wave-model-em-sound": "ib-c2-travelling-wave-sound-em-spectrum",
  "ib-c3-wavefronts-diffraction-multislit": "ib-c3-wavefronts-superposition-multislit",
  "ib-c4-boundary-pipes-resonance-apps": "ib-c4-boundary-standing-waves-resonance",
  "ib-d1-kepler-drag-launch-energetics": "ib-d1-kepler-satellite-drag-launch",
  "ib-d4-induction-coil-entry-freq-self": "ib-d4-coil-flux-pulse-double-freq-self",
  "ib-e3-e4-nuclear-decay-fission-plant": "ib-e3-e4-nuclear-decay-fission-reactor",
};

function ibTags(key: IbSubtopicKey): SyllabusTag[] {
  const m = IB_SYLLABUS_MAP[key];
  return [
    {
      syllabus: "ib",
      level: m.level,
      topicId: m.topicId,
      subtopicId: m.subtopicId,
    },
  ];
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
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-45);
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
      rationale: "Introduces an extraneous factor of two when rearranging the governing relation.",
    },
    {
      value: correctValue * 1.414,
      rationale: "Applies an incorrect square-root-of-two factor.",
    },
    {
      value: correctValue * 0.707,
      rationale: "Divides instead of multiplying by a square-root-of-two factor.",
    },
  ];

  for (const cand of [...distractors, ...fallbacks]) {
    if (chosen.length >= 3) break;
    if (!Number.isFinite(cand.value) || Math.abs(cand.value) < 1e-45) continue;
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

/* ========================================================================== */
/*  BANK 1: 44 PURE QUALITATIVE PAPER 1A MCQs (4 PER PLUGIN × 11)             */
/* ========================================================================== */

interface QualMcqBlueprint {
  readonly slug: string;
  readonly kind: IbPartialCompleteScenarioKind;
  readonly subtopic: IbSubtopicKey;
  readonly planTopicPhrase: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly extraHidden?: readonly string[];
  readonly stem: string;
  readonly correctPrefix?: string;
  readonly distractors: readonly [VerbalDistractor, VerbalDistractor, VerbalDistractor];
  readonly workedNote: string;
}

const QUAL_MCQ_SPECS: readonly QualMcqBlueprint[] = [
  // ---- 1. ib-a1-elevated-projectile-drag (4 SL qual MCQs) ----
  {
    slug: "a1-q1",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "qualitative effect of fluid resistance on projectile trajectory shape",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "drag-comparison",
      launchSpeedMs: 26,
      launchAngleDeg: 48,
      dragFactor: 0.28,
    },
    targetQuantityKey: "asymmetricTrajectoryAnchor",
    stem: "A ball is launched obliquely from level ground in air. Compared with its ideal parabolic path in vacuum, how does fluid resistance modify the trajectory shown?",
    distractors: [
      {
        text: "Fluid resistance lowers the maximum height while leaving the trajectory symmetric about the midpoint of the horizontal range.",
        rationale: "Drag reduces horizontal speed continuously, breaking symmetry and making the descent steeper than the ascent.",
      },
      {
        text: "Fluid resistance increases the time spent rising so the projectile reaches a higher apex and longer horizontal range.",
        rationale: "Drag opposes upward motion as well as horizontal motion, lowering the apex and shortening the range.",
      },
      {
        text: "Fluid resistance affects only the vertical component so the ball travels horizontally at constant speed until landing.",
        rationale: "Fluid drag acts opposite to the total velocity vector and decelerates the horizontal component throughout flight.",
      },
    ],
    workedNote:
      "Fluid resistance opposes motion along the path, dissipating mechanical energy so peak height and range shrink while descent becomes steeper.",
  },
  {
    slug: "a1-q2",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "continuous horizontal deceleration of a projectile under fluid drag",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "drag-comparison",
      launchSpeedMs: 22,
      launchAngleDeg: 40,
      dragFactor: 0.22,
    },
    targetQuantityKey: "horizontalDecelAnchor",
    stem: "A shuttlecock is projected obliquely upwards across a sports hall where air resistance is significant. Which statement describes its horizontal velocity component during flight?",
    distractors: [
      {
        text: "The horizontal velocity component remains strictly constant because gravity acts solely in the vertical direction.",
        rationale: "Constant horizontal velocity holds only when fluid resistance is negligible.",
      },
      {
        text: "The horizontal velocity component decreases during the ascent and then increases back to its launch value during the descent.",
        rationale: "Air resistance always has a backward horizontal component whenever horizontal velocity is forward, so horizontal speed never recovers.",
      },
      {
        text: "The horizontal velocity component drops instantaneously to zero at the highest point of the path.",
        rationale: "At the apex only the vertical velocity component is zero; horizontal motion continues forwards while decelerating.",
      },
    ],
    workedNote:
      "Because drag always opposes the instantaneous velocity, its horizontal component acts backwards throughout both ascent and descent.",
  },
  {
    slug: "a1-q3",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "resultant acceleration at the apex of a projectile with air drag",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "drag-comparison",
      launchSpeedMs: 30,
      launchAngleDeg: 55,
      dragFactor: 0.32,
    },
    targetQuantityKey: "apexAccelDragAnchor",
    stem: "A foam sphere launched obliquely through air reaches the very highest point of its asymmetric trajectory. Which statement correctly describes its resultant acceleration at this apex?",
    distractors: [
      {
        text: "Resultant acceleration at the highest point is zero because the sphere pauses momentarily before falling.",
        rationale: "Gravity still acts downwards at the apex and horizontal drag acts backwards.",
      },
      {
        text: "Resultant acceleration equals g vertically downwards because fluid resistance vanishes at the highest point.",
        rationale: "Only vertical velocity is zero at the apex; non-zero horizontal velocity produces a horizontal drag force.",
      },
      {
        text: "Resultant acceleration is smaller than g because upward fluid drag partially cancels weight at the apex.",
        rationale: "At the apex vertical velocity is zero so drag is purely horizontal, combining perpendicularly with weight to give magnitude greater than g.",
      },
    ],
    workedNote:
      "Combining downward weight mg with perpendicular backward horizontal drag gives a resultant force exceeding mg and angled backwards below horizontal.",
  },
  {
    slug: "a1-q4",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "determining instantaneous acceleration from a curved velocity-time graph",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "curved-vt-tangent",
      terminalSpeedMs: 32,
      tauS: 4.0,
      tangentTimeS: 2.0,
    },
    targetQuantityKey: "tangentGradientAnchor",
    extraHidden: ["instAccelMs2"],
    stem: "A skydiver falls vertically through air and produces the curved velocity–time graph shown. How is the skydiver's instantaneous acceleration at point P correctly determined from this graph?",
    distractors: [
      {
        text: "By dividing the velocity coordinate at point P by the time coordinate at point P.",
        rationale: "v/t gives the average acceleration from t = 0 to t, which overestimates the instantaneous acceleration on a concave-down curve.",
      },
      {
        text: "By calculating the total area enclosed beneath the velocity–time curve from t = 0 up to point P.",
        rationale: "The area under a velocity–time graph equals displacement, not acceleration.",
      },
      {
        text: "By taking the reciprocal of the vertical velocity coordinate at point P.",
        rationale: "Acceleration is the time rate of change of velocity, dv/dt, not 1/v.",
      },
    ],
    workedNote:
      "For non-uniform acceleration, a = dv/dt is represented geometrically by the gradient of the tangent line touching the v–t curve at point P.",
  },

  // ---- 2. ib-a2-fbd-buoyancy-stokes-var (4 SL qual MCQs) ----
  {
    slug: "a2-q1",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "identifying a Newton third-law force pair between interacting bodies",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "fbd-equilibrium",
      massKg: 8,
      angleLeftDeg: 40,
      angleRightDeg: 50,
    },
    targetQuantityKey: "newtonThirdLawPairAnchor",
    stem: "A heavy lamp hangs stationary from two cables attached to a ceiling. Which statement correctly defines a Newton third-law force pair in this system?",
    distractors: [
      {
        text: "Two opposing forces acting on the same body whose vector sum equals zero in translational equilibrium.",
        rationale: "Balanced forces on one body illustrate Newton's first law, not a third-law interaction pair.",
      },
      {
        text: "Gravitational weight of the lamp and upward tension in the vertical cable acting on the lamp.",
        rationale: "Weight (gravitational) and tension (contact) are different force types acting on the same body, so they are not a third-law pair.",
      },
      {
        text: "Two unequal forces of the same type acting in the same direction on a single accelerating object.",
        rationale: "Third-law pairs are always equal in magnitude, opposite in direction, and act on two distinct interacting bodies.",
      },
    ],
    workedNote:
      "Newton's third law describes mutual interactions: equal magnitude, opposite direction, identical force nature, acting on two separate bodies.",
  },
  {
    slug: "a2-q2",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "perpendicular force resolution for three-force translational equilibrium",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "fbd-equilibrium",
      massKg: 14,
      angleLeftDeg: 30,
      angleRightDeg: 60,
    },
    targetQuantityKey: "translationalEquilibriumAnchor",
    stem: "A traffic signal of mass m hangs at rest from two asymmetrical cables shown in the free-body diagram. Which condition must hold for the knot to remain in translational equilibrium?",
    distractors: [
      {
        text: "The scalar sum of the two cable tensions must equal the gravitational weight regardless of cable angles.",
        rationale: "Only vertical components sum to weight; scalar tension magnitudes exceed weight when cables are angled.",
      },
      {
        text: "Both cables must carry identical tensions even when the left and right angles to the horizontal differ.",
        rationale: "Horizontal equilibrium T₁ cos α = T₂ cos β forces the steeper cable to carry greater tension.",
      },
      {
        text: "The resultant horizontal force must equal the weight while vertical forces cancel to zero.",
        rationale: "Both horizontal and vertical resultant force components must independently vanish in equilibrium.",
      },
    ],
    workedNote:
      "By Newton's first law, translational equilibrium requires ΣF = 0, so both ΣF_x = 0 and ΣF_y = 0 simultaneously.",
  },
  {
    slug: "a2-q3",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "force balance of buoyancy Stokes drag and weight at terminal velocity",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "buoyancy-stokes",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.4,
      sphereSpeedMs: 0.04,
    },
    targetQuantityKey: "stokesBuoyancyTerminalAnchor",
    stem: "A small smooth steel sphere is released from rest into a tall cylinder of viscous oil and reaches constant terminal velocity. Which force relationship describes the sphere at terminal velocity?",
    distractors: [
      {
        text: "Upward viscous drag Fd alone balances downward weight Fg because buoyancy vanishes once the sphere moves.",
        rationale: "Archimedes buoyancy Fb = ρVg depends on displaced volume and remains active whether the sphere is moving or stationary.",
      },
      {
        text: "Downward weight Fg strictly exceeds the sum of buoyancy Fb and viscous drag Fd to keep the sphere moving downwards.",
        rationale: "Constant velocity implies zero resultant force; no net downward force is required to sustain steady motion.",
      },
      {
        text: "Upward buoyancy Fb grows linearly with speed until it equals gravitational weight Fg while drag remains negligible.",
        rationale: "Buoyancy is constant for a fully submerged sphere; it is Stokes viscous drag Fd = 6πηrv that grows linearly with speed.",
      },
    ],
    workedNote:
      "As speed increases, F_d = 6πηrv rises until F_b + F_d = F_g, giving zero net force and constant terminal speed.",
  },
  {
    slug: "a2-q4",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "momentum and kinetic energy sharing in a one-dimensional explosion",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "variable-mass-recoil",
      subCase: "recoil-explosion",
      massAKg: 1.5,
      massBKg: 4.5,
      speedAMs: 6.0,
    },
    targetQuantityKey: "explosionEnergyAnchor",
    stem: "Two stationary trolleys of unequal mass held together by a compressed spring are released on a frictionless horizontal track. How do their momenta and kinetic energies compare after separation?",
    distractors: [
      {
        text: "Both trolleys gain identical speeds and identical kinetic energies so total mechanical energy before and after release is equal.",
        rationale: "Equal momentum magnitude p gives v = p/m and E_k = p²/(2m), so the lighter trolley moves faster and receives more kinetic energy.",
      },
      {
        text: "The heavier trolley receives both greater momentum magnitude and greater kinetic energy because of its larger inertia.",
        rationale: "Momentum magnitudes are equal and opposite (p_A = p_B), so the lighter mass takes the larger share of kinetic energy.",
      },
      {
        text: "Total linear momentum increases from zero to a large positive value as stored elastic energy converts into motion.",
        rationale: "Internal spring forces occur in Newton third-law pairs, so total linear momentum of the isolated system stays zero.",
      },
    ],
    workedNote:
      "With zero external impulse, p_A + p_B = 0 gives equal momentum magnitudes p, so E_k = p²/(2m) implies E_k ∝ 1/m.",
  },

  // ---- 3. ib-a3-sankey-fuel-energy-balance (4 SL qual MCQs) ----
  {
    slug: "a3-q1",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "width proportionality conservation rule in Sankey energy diagrams",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "sankey-fuel",
      inputPowerMW: 500,
      usefulPowerMW: 175,
      exhaustLossMW: 225,
      fuelSpecificEnergyMJkg: 42,
      fuelDensityKgM3: 820,
    },
    targetQuantityKey: "sankeyWidthAnchor",
    stem: "The figure displays a Sankey diagram for a fossil-fuel power station. Which geometric rule governs the construction and reading of a Sankey diagram?",
    distractors: [
      {
        text: "The horizontal length of each arrow represents the power transferred while arrow widths are chosen purely for readability.",
        rationale: "In a Sankey diagram, energy or power magnitude is encoded strictly by arrow width, never by arrow length.",
      },
      {
        text: "The width of the useful output arrow always equals the input width because energy is conserved.",
        rationale: "Conservation of energy means the input width equals the sum of useful plus all wasted output widths.",
      },
      {
        text: "The area of each curved arrow is proportional to fuel density while vertical height represents efficiency.",
        rationale: "Sankey diagrams encode energy or power flow via perpendicular band width at every branch.",
      },
    ],
    workedNote:
      "Energy conservation requires that the width of the input trunk equals the exact sum of the widths of all output branches.",
  },
  {
    slug: "a3-q2",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "distinguishing volumetric energy density from specific energy of fuels",
    difficulty: "standard",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "sankey-fuel",
      inputPowerMW: 300,
      usefulPowerMW: 120,
      exhaustLossMW: 120,
      fuelSpecificEnergyMJkg: 46,
      fuelDensityKgM3: 750,
    },
    targetQuantityKey: "fuelEnergyDensityAnchor",
    stem: "Aircraft engineers compare aviation kerosene and liquid hydrogen using both specific energy and volumetric energy density. Which statement accurately distinguishes these two quantities?",
    distractors: [
      {
        text: "Volumetric energy density is measured in joules per kilogram whereas specific energy is measured in joules per cubic metre.",
        rationale: "Swaps the SI definitions of volumetric energy density (J m⁻³) and specific energy (J kg⁻¹).",
      },
      {
        text: "Both volumetric energy density and specific energy measure power output per unit mass in watts per kilogram.",
        rationale: "Both quantify stored energy per unit volume or mass, not rate of transfer (power).",
      },
      {
        text: "Volumetric energy density equals specific energy divided by fuel density rather than multiplied by fuel density.",
        rationale: "Since E/V = (E/m)(m/V), volumetric energy density equals specific energy multiplied by density ρ.",
      },
    ],
    workedNote:
      "Energy density (E/V, in J m⁻³) governs fuel-tank volume, while specific energy (E/m, in J kg⁻¹) governs fuel mass; they are linked by ρ.",
  },
  {
    slug: "a3-q3",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "mechanical work done by parallel and perpendicular force components",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "angled-work",
      pullForceN: 90,
      angleDeg: 35,
      displacementM: 10,
      frictionForceN: 20,
      massKg: 20,
    },
    targetQuantityKey: "angledWorkAnchor",
    stem: "A student drags a heavy suitcase horizontally across a level floor by pulling on a strap inclined at angle $\\theta$ above the horizontal. How do the components of the pulling force contribute to mechanical work?",
    distractors: [
      {
        text: "Only the vertical component of the pulling force does work because it opposes gravity while the horizontal component does zero work.",
        rationale: "The suitcase moves purely horizontally, so the vertical force component is perpendicular to displacement and does zero work.",
      },
      {
        text: "Both horizontal and vertical components do positive work equal to Fs regardless of the strap angle.",
        rationale: "Work W = Fs cos θ depends strictly on the component F cos θ along the line of displacement.",
      },
      {
        text: "The perpendicular component does negative work equal to minus Fs sin theta that cancels part of the horizontal work.",
        rationale: "A force perpendicular to displacement has cos 90° = 0 and therefore does zero work.",
      },
    ],
    workedNote:
      "From W = Fs cos θ, F cos θ along displacement transfers energy while F sin θ perpendicular to horizontal displacement does zero work.",
  },
  {
    slug: "a3-q4",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "work done by non-conservative forces and mechanical energy change",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "spring-nonconservative",
      springConstantNm: 900,
      compressionM: 0.2,
      massKg: 1.5,
      rampRiseM: 0.8,
      resistiveLossJ: 2.5,
    },
    targetQuantityKey: "nonConservativeWorkAnchor",
    stem: "A compressed spring launches a block along a rough track and up a ramp. How is the change in total mechanical energy ($E_{\\text{k}} + E_{\\text{p}} + E_{\\text{H}}$) of the block-spring-Earth system interpreted?",
    distractors: [
      {
        text: "Total mechanical energy always remains strictly constant even when dynamic friction acts along the track.",
        rationale: "Total energy of the universe is conserved, but mechanical energy decreases as thermal energy is dissipated by friction.",
      },
      {
        text: "Total mechanical energy increases by the work done against friction because thermal energy adds to kinetic energy.",
        rationale: "Friction opposes motion (doing negative mechanical work), reducing total mechanical energy.",
      },
      {
        text: "Elastic potential energy cannot convert into gravitational potential energy when friction is present.",
        rationale: "Elastic potential energy still converts into gravitational PE and KE, minus the thermal energy transferred via friction.",
      },
    ],
    workedNote:
      "By the work-energy principle, W_nc = Δ(E_k + E_p + E_H), so resistive friction reduces mechanical energy by the work done against it.",
  },

  // ---- 4. ib-b5-cells-solar-nonohmic (4 SL qual MCQs) ----
  {
    slug: "b5-q1",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "comparing conductors and insulators via charge-carrier mobility",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "nonohmic-iv",
      deviceType: "filament-lamp",
      v1V: 2.0,
      i1A: 0.4,
      v2V: 10.0,
      i2A: 1.2,
    },
    targetQuantityKey: "conductorInsulatorMobilityAnchor",
    stem: "Copper wire readily sustains a steady direct current under a small potential difference, whereas dry polythene insulation around the wire does not. What is the microscopic reason for this difference?",
    distractors: [
      {
        text: "Insulators contain no electrons inside their atoms whereas metals contain excess positive protons free to move.",
        rationale: "Both metals and insulators contain abundant electrons; in insulators those electrons are tightly bound rather than mobile.",
      },
      {
        text: "Conductors have zero atomic lattice ions so electrons never collide, whereas insulators have closely packed nuclei.",
        rationale: "Metallic conductors have a dense lattice of positive ions, which is why metals still possess non-zero electrical resistance.",
      },
      {
        text: "Insulators carry current exclusively through migrating positive nuclei moving faster than electrons.",
        rationale: "Atoms remain bound in the solid structure; negligible charge-carrier mobility prevents conduction in insulators.",
      },
    ],
    workedNote:
      "Electrical conductivity depends on the availability and mobility of free charge carriers able to drift under an applied electric field.",
  },
  {
    slug: "b5-q2",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "microscopic lattice-collision origin of electrical resistance and heating",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "nonohmic-iv",
      deviceType: "filament-lamp",
      v1V: 3.0,
      i1A: 0.5,
      v2V: 12.0,
      i2A: 1.2,
    },
    targetQuantityKey: "resistanceLatticeOriginAnchor",
    stem: "When a steady direct current passes through a metallic resistor, the resistor warms up. What is the microscopic origin of this electrical resistance and heating effect?",
    distractors: [
      {
        text: "Free electrons are permanently destroyed inside the resistor so current leaving the resistor is smaller than current entering.",
        rationale: "Charge is conserved and current is identical throughout a series resistor; electrons transfer kinetic energy, not charge.",
      },
      {
        text: "Electric charge is converted directly into photons without interacting with the metal atoms.",
        rationale: "Joule heating arises from inelastic energy transfer between drifting electrons and vibrating lattice ions.",
      },
      {
        text: "Resistance arises solely from gravitational attraction pulling electrons downwards against the potential difference.",
        rationale: "Gravitational force on an electron is negligible compared with electrostatic and lattice-collision forces.",
      },
    ],
    workedNote:
      "Accelerated charge carriers collide repeatedly with vibrating lattice ions, increasing the ions' random thermal vibrational energy.",
  },
  {
    slug: "b5-q3",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "advantages and limitations of photovoltaic solar cells versus chemical cells",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "solar-iv",
      vocV: 12.0,
      iscA: 3.0,
      vmpRatio: 0.8,
      impRatio: 0.85,
      panelAreaM2: 0.2,
      irradianceWm2: 900,
    },
    targetQuantityKey: "solarVsChemicalAnchor",
    stem: "Engineers designing an autonomous mountain weather station evaluate photovoltaic solar cells alongside chemical cells. Which comparison accurately contrasts these two sources of emf?",
    distractors: [
      {
        text: "Solar cells deliver constant maximum emf in complete darkness whereas chemical cells operate only in direct sunlight.",
        rationale: "Reverses their dependence on incident irradiance; solar cells require light while chemical cells rely on internal chemical reactions.",
      },
      {
        text: "Chemical cells convert thermal radiation directly into electricity with zero chemical change inside the electrodes.",
        rationale: "Chemical cells generate emf via redox reactions that gradually deplete reactants (or must be reversed in rechargeable cells).",
      },
      {
        text: "Solar cells have zero internal resistance and always operate at one hundred percent conversion efficiency.",
        rationale: "Real photovoltaic cells have finite efficiency (typically 15%–25%) and curved I–V characteristics.",
      },
    ],
    workedNote:
      "Solar cells harvest renewable irradiance without consuming chemical fuel but vary with weather/night; chemical cells provide steady portable emf.",
  },
  {
    slug: "b5-q4",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "non-ohmic I-V behaviour of a metallic filament lamp under Joule heating",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "nonohmic-iv",
      deviceType: "filament-lamp",
      v1V: 2.0,
      i1A: 0.5,
      v2V: 12.0,
      i2A: 1.5,
    },
    targetQuantityKey: "filamentNonOhmicAnchor",
    stem: "The I–V graph for a tungsten filament lamp curves progressively towards the voltage axis as potential difference increases. Why does the filament behave as a non-ohmic conductor?",
    distractors: [
      {
        text: "Higher voltage destroys free electrons in tungsten so the charge carrier count drops to zero at full brightness.",
        rationale: "Free electron density in a metal remains nearly constant; increased lattice vibration amplitude increases scattering.",
      },
      {
        text: "Heating the filament reduces lattice vibrations so resistance falls steeply as current increases.",
        rationale: "Confuses a metallic filament with an NTC semiconductor thermistor; metal resistance rises with temperature.",
      },
      {
        text: "The filament obeys Ohm's law at every temperature because its resistance equals the constant slope of the chord.",
        rationale: "Ohm's law requires constant R = V/I (a straight line through the origin at constant temperature).",
      },
    ],
    workedNote:
      "As power dissipation raises filament temperature, lattice ions oscillate with larger amplitude, increasing electron scattering and raising R = V/I.",
  },

  // ---- 5. ib-c1-shm-phase-angle-graphs (3 SL + 1 HL qual MCQs) ----
  {
    slug: "c1-q1",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-SL",
    planTopicPhrase: "physical meaning of the minus sign in the SHM defining equation",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "stacked-kinematics-sl",
      amplitudeX0Cm: 10,
      periodS: 2.0,
    },
    targetQuantityKey: "minusSignAnchor",
    stem: "Simple harmonic motion is defined by the equation $a = -\\omega^2 x$. What is the physical significance of the minus sign in this defining equation?",
    distractors: [
      {
        text: "It indicates that the oscillating particle is always decelerating and losing mechanical energy during every cycle.",
        rationale: "The particle accelerates towards equilibrium and decelerates away from equilibrium; ideal SHM conserves total energy.",
      },
      {
        text: "It shows that angular frequency squared is always negative whenever displacement is positive.",
        rationale: "ω² is strictly positive; the minus sign specifies the vector direction of acceleration relative to displacement.",
      },
      {
        text: "It signifies that displacement can only take negative values below the equilibrium point.",
        rationale: "Displacement oscillates symmetrically between −x₀ and +x₀; acceleration always points in the opposite direction to x.",
      },
    ],
    workedNote:
      "Because ω² > 0, the negative sign guarantees that a points towards x = 0 whenever x > 0 or x < 0, ensuring a restoring motion.",
  },
  {
    slug: "c1-q2",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-SL",
    planTopicPhrase: "defining physical conditions required for simple harmonic motion",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "stacked-kinematics-sl",
      amplitudeX0Cm: 6,
      periodS: 1.2,
    },
    targetQuantityKey: "shmConditionsAnchor",
    stem: "A ball bounces repeatedly and elastically off a hard horizontal floor, while a mass oscillates on an ideal light spring. Why does the spring-mass system execute simple harmonic motion whereas the bouncing ball does not?",
    distractors: [
      {
        text: "Simple harmonic motion requires constant downward acceleration independent of position throughout the entire cycle.",
        rationale: "Constant gravitational acceleration produces parabolic arcs, not SHM; SHM requires acceleration proportional to −x.",
      },
      {
        text: "Simple harmonic motion occurs whenever any motion repeats periodically with a constant time period.",
        rationale: "Periodicity alone is insufficient; the restoring acceleration must vary linearly with displacement from equilibrium.",
      },
      {
        text: "Simple harmonic motion requires acceleration to be maximum at the equilibrium position and zero at maximum displacement.",
        rationale: "Reverses SHM kinematics: acceleration is zero at x = 0 and maximum in magnitude at x = ±x₀.",
      },
    ],
    workedNote:
      "The bouncing ball experiences constant downward g in air rather than a restoring acceleration proportional to displacement from equilibrium.",
  },
  {
    slug: "c1-q3",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-SL",
    planTopicPhrase: "qualitative kinetic potential and total energy variation over one SHM cycle",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "energy-cycle-sl",
      amplitudeX0Cm: 8,
      periodS: 1.6,
    },
    targetQuantityKey: "energyCycleQualAnchor",
    stem: "An undamped mass–spring oscillator completes one full simple harmonic oscillation of period $T$ as shown in the energy graphs. Which statement accurately describes the energy transfers during one cycle?",
    distractors: [
      {
        text: "Kinetic energy reaches its maximum value once per oscillation at one amplitude extreme while total energy oscillates sinusoidally.",
        rationale: "Kinetic energy peaks twice per cycle (passing equilibrium in both directions), and total energy stays constant.",
      },
      {
        text: "Potential energy is maximum at the equilibrium position where the mass moves fastest.",
        rationale: "At equilibrium displacement x = 0 so potential energy is minimum and kinetic energy is maximum.",
      },
      {
        text: "Kinetic energy and potential energy reach their maximum values simultaneously at the midpoint of the motion.",
        rationale: "Since E_k + E_p = E_T (constant), kinetic energy is maximum precisely when potential energy is zero.",
      },
    ],
    workedNote:
      "Energy exchanges continuously between E_k and E_p twice per mechanical cycle (at frequency 2f) while their sum E_T remains constant.",
  },
  {
    slug: "c1-q4",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-HL",
    planTopicPhrase: "effect of non-zero phase angle phi in radians on HL SHM displacement",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "phase-angle-hl",
      amplitudeX0Cm: 10,
      omegaRadS: 3.0,
      phasePhiRad: 1.047,
      evalTimeS: 0.5,
      massKg: 0.2,
    },
    targetQuantityKey: "phaseAngleMeaningAnchor",
    stem: "In HL simple harmonic motion, displacement is modelled by $x = x_0 \\sin(\\omega t + \\phi)$ where $\\phi$ is measured in radians. Compared with $x = x_0 \\sin(\\omega t)$, what is the effect of introducing a positive phase angle $0 < \\phi < \\pi/2$?",
    distractors: [
      {
        text: "It increases the maximum amplitude above x₀ while leaving the displacement at t = 0 equal to zero.",
        rationale: "Amplitude remains strictly x₀ because sin(ωt + ϕ) stays bounded in [−1, +1]; at t = 0, x(0) = x₀ sin ϕ ≠ 0.",
      },
      {
        text: "It doubles the angular frequency of the oscillation and halves the oscillation period.",
        rationale: "Phase angle ϕ shifts the waveform horizontally in time without changing ω or period T = 2π/ω.",
      },
      {
        text: "It converts the oscillation into a heavily damped decay that stops after one quarter cycle.",
        rationale: "Phase angle sets the initial condition of an undamped harmonic oscillation and causes no damping.",
      },
    ],
    workedNote:
      "At t = 0, x(0) = x₀ sin ϕ > 0 and v(0) = ωx₀ cos ϕ > 0; adding positive ϕ shifts the sine curve leftward (earlier in time).",
  },

  // ---- 6. ib-c2-wave-model-em-sound (4 SL qual MCQs) ----
  {
    slug: "c2-q1",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "distinguishing particle oscillation directions in transverse and longitudinal waves",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "transverse-particle",
      wavelengthCm: 20,
      periodMs: 25,
      amplitudeMm: 8,
      travelDirection: "right",
    },
    targetQuantityKey: "transverseVsLongitudinalAnchor",
    stem: "A wave propagates horizontally from left to right along a medium. Which statement correctly distinguishes a transverse travelling wave from a longitudinal travelling wave?",
    distractors: [
      {
        text: "Transverse waves carry matter permanently forward along the wave whereas longitudinal waves transfer only energy.",
        rationale: "Neither travelling wave type produces net transport of medium particles over complete cycles.",
      },
      {
        text: "In a transverse wave particles oscillate parallel to energy transfer whereas in a longitudinal wave they oscillate perpendicular to energy transfer.",
        rationale: "Swaps the geometric definitions of transverse and longitudinal particle oscillations.",
      },
      {
        text: "Transverse waves travel only through gases whereas longitudinal waves can travel only through vacuum.",
        rationale: "Sound (longitudinal) cannot travel through vacuum, while electromagnetic waves (transverse) do travel through vacuum.",
      },
    ],
    workedNote:
      "Transverse displacement is perpendicular to propagation direction (e.g. string/EM waves); longitudinal displacement is parallel (e.g. sound).",
  },
  {
    slug: "c2-q2",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "compressions and rarefactions in longitudinal sound waves",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "longitudinal-sound",
      frequencyHz: 500,
      soundSpeedMs: 340,
      amplitudeMm: 0.4,
    },
    targetQuantityKey: "compressionRarefactionAnchor",
    stem: "A loudspeaker emits a steady sinusoidal sound wave through air as illustrated by the particle positions and displacement graph. How does a compression differ from a rarefaction?",
    distractors: [
      {
        text: "At a compression air particles have maximum positive displacement from equilibrium whereas at a rarefaction displacement is maximum negative.",
        rationale: "Both compressions and rarefactions occur at zero-displacement points where neighbouring particles converge or diverge.",
      },
      {
        text: "A compression is a region of minimum air density and pressure whereas a rarefaction is a region of maximum pressure.",
        rationale: "Swaps the definitions of compression (high pressure/density) and rarefaction (low pressure/density).",
      },
      {
        text: "The distance between a compression and the immediately adjacent rarefaction equals two full wavelengths.",
        rationale: "Adjacent compression and rarefaction centres are separated by half a wavelength (λ/2).",
      },
    ],
    workedNote:
      "Particles to the left move right and particles to the right move left at a compression, bunching molecules at maximum pressure; the opposite occurs at a rarefaction.",
  },
  {
    slug: "c2-q3",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "comparing mechanical waves and electromagnetic waves",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "em-spectrum",
      emBand: "infrared",
      emWavelengthMantissa: 2.0,
      emWavelengthExp: -5,
    },
    targetQuantityKey: "mechVsEmAnchor",
    stem: "Astronauts outside a spacecraft communicate via radio signals rather than shouting through space. Which physical difference between mechanical waves and electromagnetic waves explains this?",
    distractors: [
      {
        text: "Electromagnetic waves are longitudinal pressure disturbances that travel faster in vacuum than in solids.",
        rationale: "Electromagnetic waves are transverse electric and magnetic field oscillations, not pressure waves.",
      },
      {
        text: "Mechanical waves require no medium and travel at the speed of light whereas electromagnetic waves require air molecules.",
        rationale: "Reverses the essential requirement of a material medium between mechanical and electromagnetic waves.",
      },
      {
        text: "Both sound and radio waves propagate freely across empty space, but sound has a wavelength too long to detect.",
        rationale: "Sound cannot propagate across vacuum at all because there are no particles to transmit compressions.",
      },
    ],
    workedNote:
      "Mechanical waves depend on restoring forces between particles of a medium; EM waves are self-propagating transverse E and B fields requiring no medium.",
  },
  {
    slug: "c2-q4",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "identifying electromagnetic spectrum region from Data Booklet wavelength order",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "em-spectrum",
      emBand: "xray",
      emWavelengthMantissa: 1.5,
      emWavelengthExp: -10,
    },
    targetQuantityKey: "emBandAnchor",
    stem: "An electromagnetic wave in vacuum has a wavelength of $1.5 \\times 10^{-10}\\text{ m}$. Using the electromagnetic spectrum orders of magnitude shown, to which spectral region does this radiation belong?",
    distractors: [
      {
        text: "Infrared radiation with approximate wavelength order around ten to the minus five metres.",
        rationale: "Infrared wavelengths are roughly five orders of magnitude longer (around 10⁻⁵ m) than 10⁻¹⁰ m.",
      },
      {
        text: "Visible light with wavelength between four hundred and seven hundred nanometres.",
        rationale: "Visible wavelengths lie near 4 × 10⁻⁷ m to 7 × 10⁻⁷ m, more than three orders of magnitude longer.",
      },
      {
        text: "Microwaves with approximate wavelength order around ten to the minus two metres.",
        rationale: "Microwaves lie in the millimetre-to-centimetre band (order 10⁻² m), far longer than 10⁻¹⁰ m.",
      },
    ],
    workedNote:
      "In the IB Physics Data Booklet EM spectrum, wavelengths of order 10⁻¹⁰ m (0.1 nm, atomic scale) belong to X-rays.",
  },

  // ---- 7. ib-c3-wavefronts-diffraction-multislit (3 SL + 1 HL qual MCQs) ----
  {
    slug: "c3-q1",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-SL",
    planTopicPhrase: "wavefront-ray geometry during refraction into a slower optical medium",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "wavefront-refract-diffract",
      subCase: "refraction",
      n1: 1.0,
      n2: 1.5,
      theta1Deg: 42,
      lambda1Nm: 600,
      apertureRatio: 1.2,
    },
    targetQuantityKey: "wavefrontPerpendicularAnchor",
    stem: "Plane wavefronts of monochromatic light cross obliquely from air into glass of higher refractive index as shown. How are rays oriented relative to wavefronts and how do wave properties change upon entering glass?",
    distractors: [
      {
        text: "Rays are drawn parallel to wavefronts and entering glass increases frequency while keeping wavelength constant.",
        rationale: "Rays are always perpendicular to wavefronts, and frequency stays constant across a boundary while speed and wavelength decrease.",
      },
      {
        text: "Rays bend away from the normal in glass because wave speed increases while wavelength shrinks.",
        rationale: "Entering higher refractive index lowers wave speed and wavelength, bending the ray towards the normal.",
      },
      {
        text: "Wavefront spacing increases in glass because frequency drops while speed remains equal to c.",
        rationale: "Frequency is fixed by the source; lower speed v = fλ produces closer wavefront spacing (shorter λ).",
      },
    ],
    workedNote:
      "Rays point perpendicular to wavefronts; in higher-n medium v decreases at fixed f, so λ decreases and rays refract towards the normal.",
  },
  {
    slug: "c3-q2",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-SL",
    planTopicPhrase: "condition for prominent wavefront diffraction through an aperture",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "wavefront-refract-diffract",
      subCase: "diffraction",
      n1: 1.0,
      n2: 1.33,
      theta1Deg: 30,
      lambda1Nm: 550,
      apertureRatio: 1.0,
    },
    targetQuantityKey: "diffractionApertureAnchor",
    stem: "Water waves of fixed wavelength travel towards a harbour barrier containing an opening of adjustable width $b$. Under what condition is diffraction spreading beyond the gap most pronounced?",
    distractors: [
      {
        text: "Diffraction spreading is greatest when the aperture width is hundreds of times larger than the wavelength.",
        rationale: "When b ≫ λ waves pass almost straight through with minimal spreading at the edges.",
      },
      {
        text: "Diffraction occurs only when the wave speed changes across the aperture and is independent of wavelength.",
        rationale: "Wave speed does not change across an open aperture; diffraction depends critically on the ratio λ/b.",
      },
      {
        text: "Diffraction vanishes completely around solid obstacles and occurs exclusively through narrow slits.",
        rationale: "Waves diffract both through apertures and around obstacles whose dimensions are comparable to λ.",
      },
    ],
    workedNote:
      "Significant angular spreading occurs whenever the aperture or obstacle size is similar in scale to (or smaller than) the wavelength λ.",
  },
  {
    slug: "c3-q3",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-SL",
    planTopicPhrase: "principle of linear superposition for overlapping wave pulses",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "pulse-superposition",
      amp1Cm: 5.0,
      amp2Cm: -3.0,
      pulseSpeedCmS: 6.0,
      initialSepCm: 18,
    },
    targetQuantityKey: "superpositionPrincipleAnchor",
    stem: "Two triangular wave pulses travelling in opposite directions along a taut string meet and overlap as shown. Which statement correctly states what happens during and immediately after overlap?",
    distractors: [
      {
        text: "The two pulses collide elastically and bounce back in reversed directions with exchanged amplitudes.",
        rationale: "Wave pulses do not bounce off each other; they superpose linearly and pass straight through unchanged.",
      },
      {
        text: "When an upward pulse meets a smaller downward pulse both pulses are permanently annihilated into thermal energy.",
        rationale: "Destructive superposition is instantaneous at overlap; the wave energy and shapes continue undisturbed afterwards.",
      },
      {
        text: "The resultant displacement at overlap equals the product of the two individual displacements.",
        rationale: "Superposition adds individual displacements algebraically (y = y₁ + y₂), never multiplies them.",
      },
    ],
    workedNote:
      "By linear superposition, y_total = y₁ + y₂ at every overlapping point, after which both pulses emerge with original velocity and shape.",
  },
  {
    slug: "c3-q4",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-HL",
    planTopicPhrase: "effect of increasing slit number N on HL multiple-slit interference patterns",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "multislit-hl",
      numSlitsN: 5,
      wavelengthNm: 600,
      slitSepUm: 120,
      slitWidthUm: 20,
      screenDistM: 2.0,
    },
    targetQuantityKey: "multislitScalingAnchor",
    stem: "Monochromatic light illuminates a mask of $N$ identical equally spaced slits of fixed separation $d$ and fixed individual slit width $b$. How does the interference pattern change as $N$ is increased from $2$ to $5$?",
    distractors: [
      {
        text: "Principal maxima move further apart in angle while their peak intensity grows linearly with N and no secondary maxima appear.",
        rationale: "Angular positions obey d sin θ = nλ (unchanged for fixed d), intensity scales as N², and N − 2 secondary maxima appear.",
      },
      {
        text: "Principal maxima become broader and dimmer while the single-slit envelope disappears completely.",
        rationale: "More slits sharpen principal maxima, boost peak intensity as N², and retain the fixed single-slit envelope for fixed b.",
      },
      {
        text: "Principal maxima shift closer together while the number of secondary maxima between them equals N squared.",
        rationale: "Fixed slit separation d fixes principal maximum angles, and there are exactly N − 2 secondary maxima between adjacent principal peaks.",
      },
    ],
    workedNote:
      "With N coherent slits of fixed d, amplitudes add to NA so peak intensity I ∝ N², principal peaks sharpen at fixed d sin θ = nλ, and N − 2 faint secondary maxima form.",
  },

  // ---- 8. ib-c4-boundary-pipes-resonance-apps (4 SL qual MCQs) ----
  {
    slug: "c4-q1",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "odd-harmonic restriction for a one-fixed one-free standing-wave boundary",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-fixed-free",
      lengthM: 0.8,
      waveSpeedMs: 120,
      harmonicN: 3,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "oddHarmonicsOnlyAnchor",
    stem: "A uniform vibrating string is clamped at one end and attached to a light frictionless ring free to slide transversely on a smooth vertical rod at the other end. Why can this string sustain only odd harmonics (first, third, fifth, ...)?",
    distractors: [
      {
        text: "Because both ends act as displacement nodes so only even multiples of a half-wavelength fit along the string.",
        rationale: "The free ring is a displacement antinode, not a node, so the string fits odd quarter-wavelengths L = (2k − 1)λ/4.",
      },
      {
        text: "Because wave speed on the string doubles for even harmonics so they cannot reflect from the fixed end.",
        rationale: "Wave speed is set by the medium, not the harmonic number; even harmonics violate the node–antinode boundary condition.",
      },
      {
        text: "Because standing waves on a string with a free end require superposition of three travelling waves instead of two.",
        rationale: "Standing waves form from the superposition of two identical travelling waves moving in opposite directions.",
      },
    ],
    workedNote:
      "A displacement node at x = 0 and antinode at x = L requires L = n(λ/4) with odd integer n = 1, 3, 5, ..., permitting only odd harmonics.",
  },
  {
    slug: "c4-q2",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "displacement node boundary conditions in a pipe closed at both ends",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-closed-closed",
      lengthM: 1.2,
      waveSpeedMs: 340,
      harmonicN: 2,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "boundaryDisplacementAnchor",
    stem: "Air oscillates in a cylindrical pipe sealed rigidly at both ends, neglecting end effects. Which statement correctly describes the displacement boundary conditions and allowed harmonics?",
    distractors: [
      {
        text: "A pipe closed at both ends forms displacement antinodes at both rigid caps and supports only odd harmonics.",
        rationale: "Air particles cannot move through rigid walls, so closed ends are displacement nodes and all integer harmonics are supported.",
      },
      {
        text: "A pipe closed at both ends cannot form standing waves because sound waves cannot reflect from rigid boundaries.",
        rationale: "Sound waves reflect strongly from rigid closed caps, establishing node–node standing waves with λ_n = 2L/n.",
      },
      {
        text: "A pipe closed at both ends forms a displacement node at one end and an antinode at the other with wavelength four L.",
        rationale: "Node–antinode symmetry applies to a pipe closed at one end and open at the other, not a two-closed pipe.",
      },
    ],
    workedNote:
      "Rigid walls force zero air displacement (nodes) at both ends, giving L = n(λ/2) so λ_n = 2L/n for all harmonics n = 1, 2, 3, ...",
  },
  {
    slug: "c4-q3",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "useful and destructive real-world applications of mechanical resonance",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-open-open",
      lengthM: 0.85,
      waveSpeedMs: 340,
      harmonicN: 1,
      resonanceContext: "destructive-application",
    },
    targetQuantityKey: "destructiveResonanceAnchor",
    stem: "Civil engineers install tuned mass dampers inside tall suspension bridges and skyscrapers located in windy or seismic zones. Why is damping necessary to prevent destructive resonance?",
    distractors: [
      {
        text: "Because resonance stops structures from vibrating altogether unless damping forces them to oscillate.",
        rationale: "Resonance causes excessive oscillation amplitude; damping dissipates mechanical energy to limit amplitude.",
      },
      {
        text: "Because periodic wind or seismic driving transfers zero energy whenever its frequency matches the natural frequency.",
        rationale: "Maximum energy transfer occurs precisely when the driving frequency matches the structure's natural frequency.",
      },
      {
        text: "Because adding damping eliminates the structure's mass so its natural frequency becomes infinite.",
        rationale: "Damping dissipates vibrational energy as thermal energy rather than eliminating mass.",
      },
    ],
    workedNote:
      "When driving frequency matches natural frequency, energy input accumulates every cycle; dampers dissipate energy so amplitudes stay safe.",
  },
  {
    slug: "c4-q4",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "qualitative effect of increased damping on driven resonance curves",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-free-free",
      lengthM: 1.0,
      waveSpeedMs: 140,
      harmonicN: 2,
      resonanceContext: "damping-effect",
    },
    targetQuantityKey: "dampingResonanceCurveAnchor",
    stem: "The resonance response graph compares a lightly damped oscillator with a more heavily damped oscillator driven at constant force amplitude. How does increasing damping modify the resonance curve?",
    distractors: [
      {
        text: "Increasing damping raises the peak amplitude, makes the peak sharper, and shifts the resonant frequency upwards.",
        rationale: "Reverses all three effects of damping on a driven oscillator's amplitude-frequency response.",
      },
      {
        text: "Increasing damping lowers the peak amplitude while keeping the resonant frequency strictly unchanged and narrowing the peak.",
        rationale: "Damping broadens the resonance peak and slightly lowers the frequency at which maximum amplitude occurs.",
      },
      {
        text: "Increasing damping leaves the peak height unchanged at f₀ while increasing amplitude at every other driving frequency.",
        rationale: "Greater damping dissipates more energy per cycle, lowering amplitude across the resonance region.",
      },
    ],
    workedNote:
      "Heavier damping reduces maximum steady-state amplitude at all driving frequencies, flattens/broadens the peak, and shifts peak frequency slightly below f₀.",
  },

  // ---- 9. ib-d1-kepler-drag-launch-energetics (2 SL + 2 HL qual MCQs) ----
  {
    slug: "d1-q1",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-SL",
    planTopicPhrase: "conditions for modelling an extended spherical mass as a point mass",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "kepler-field-sl",
      radius1Au: 1.0,
      radius2Au: 2.5,
      period1Yr: 1.0,
      eccentricity: 0.35,
    },
    targetQuantityKey: "pointMassConditionAnchor",
    stem: "When applying Newton's universal law of gravitation $F = G m_1 m_2 / r^2$ to an orbiting satellite outside a planet, under what physical condition can the planet be treated as a point mass?",
    distractors: [
      {
        text: "Only when the planet has an irregular rocky shape and the satellite orbits closer than one planetary radius.",
        rationale: "Point-mass equivalence requires spherical symmetry (uniform or radially symmetric density) and evaluation outside the surface.",
      },
      {
        text: "Only when the satellite mass equals the planet mass so their mutual gravitational forces cancel.",
        rationale: "The point-mass approximation depends on the spherical symmetry of the attracting body, not equal masses.",
      },
      {
        text: "Only when the planet stops rotating and carries zero atmosphere.",
        rationale: "The shell theorem requires spherical symmetry of mass distribution, regardless of atmosphere.",
      },
    ],
    workedNote:
      "A uniform-density (or spherically symmetric) sphere creates an external radial gravitational field identical to a point mass at its centre.",
  },
  {
    slug: "d1-q2",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-SL",
    planTopicPhrase: "Kepler second law of equal areas and orbital speed variation",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "kepler-field-sl",
      radius1Au: 0.8,
      radius2Au: 3.2,
      period1Yr: 0.72,
      eccentricity: 0.45,
    },
    targetQuantityKey: "keplerEqualAreaAnchor",
    stem: "A comet follows the elliptical orbit around the Sun illustrated in the figure, where the two shaded sectors have equal area. What does Kepler's second law tell us about the comet's motion?",
    distractors: [
      {
        text: "The comet travels at constant linear speed around the entire ellipse so it spends equal times at perihelion and aphelion.",
        rationale: "At smaller radius (perihelion) a longer arc is needed to sweep the same area, so speed must be greater.",
      },
      {
        text: "The comet moves slowest at perihelion where solar gravity is strongest and fastest at aphelion.",
        rationale: "Reverses the speed relationship: closer to the Sun, gravitational PE is lower and kinetic energy / speed is greatest.",
      },
      {
        text: "The Sun lies at the geometric centre of the ellipse rather than at one of the two foci.",
        rationale: "By Kepler's first law, the Sun sits at one focus of the elliptical orbit.",
      },
    ],
    workedNote:
      "Equal areas swept in equal times require a larger arc length per second at smaller r (perihelion) than at larger r (aphelion).",
  },
  {
    slug: "d1-q3",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-HL",
    planTopicPhrase: "HL satellite orbital height speed and energy under atmospheric viscous drag",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "satellite-drag-hl",
      planetMass1e24Kg: 5.97,
      initialRadiusKm: 6900,
      finalRadiusKm: 6650,
      satelliteMassKg: 600,
    },
    targetQuantityKey: "satelliteDragParadoxAnchor",
    stem: "A low-Earth-orbit satellite experiences a small continuous viscous drag force from the tenuous upper atmosphere. How do its total mechanical energy, orbital height, and orbital speed evolve over time?",
    distractors: [
      {
        text: "Atmospheric drag reduces total energy so the satellite climbs to a higher orbit where its orbital speed decreases.",
        rationale: "Lower total energy E_tot = −GMm/(2r) corresponds to a smaller (not larger) orbital radius r.",
      },
      {
        text: "Atmospheric drag slows the satellite directly so both its orbital height and its orbital speed decrease continuously.",
        rationale: "As the satellite falls to smaller r, half the lost gravitational PE converts into kinetic energy, increasing v = √(GM/r).",
      },
      {
        text: "Atmospheric drag leaves total mechanical energy constant while converting orbital kinetic energy into gravitational potential energy.",
        rationale: "Drag dissipates mechanical energy as thermal energy, making E_tot more negative while E_k actually rises.",
      },
    ],
    workedNote:
      "Negative work by drag lowers E_tot = −GMm/(2r), so r decreases; since v = √(GM/r), orbital speed and E_k increase while 2|ΔE_tot| of E_p is released.",
  },
  {
    slug: "d1-q4",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-HL",
    planTopicPhrase: "HL energetics of launching a satellite from rest on a non-rotating planet",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "launch-energetics-hl",
      planetMass1e24Kg: 5.97,
      planetRadiusKm: 6370,
      orbitAltitudeKm: 500,
      satelliteMassKg: 400,
    },
    targetQuantityKey: "launchEnergeticsAnchor",
    stem: "A rocket launches a scientific satellite from rest on the surface of a non-rotating airless planet into a circular orbit of radius $r$. Which statement accurately describes the minimum mechanical energy required?",
    distractors: [
      {
        text: "The minimum energy equals only the increase in gravitational potential energy because orbital motion requires zero kinetic energy.",
        rationale: "A circular orbit requires kinetic energy E_k = +GMm/(2r) in addition to the potential energy gain.",
      },
      {
        text: "The minimum energy equals the full escape energy GMm/R regardless of the target orbital radius.",
        rationale: "Escape energy brings total energy to zero at infinity; a bound orbit has negative total energy −GMm/(2r).",
      },
      {
        text: "The minimum energy is zero because gravitational force does all the work needed to lift the satellite into orbit.",
        rationale: "Gravity acts radially inwards, so work must be done against gravity plus kinetic energy supplied for orbital speed.",
      },
    ],
    workedNote:
      "ΔE = E_orbit − E_surface = (−GMm/(2r)) − (−GMm/R) = ΔE_p + E_k,orbit.",
  },

  // ---- 10. ib-d4-induction-coil-entry-freq-self (4 HL qual MCQs) ----
  {
    slug: "d4-q1",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL zero induced emf when a rectangular coil moves completely inside uniform B",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "coil-entry-exit",
      turnsN: 15,
      fieldBT: 0.5,
      coilWidthCm: 8,
      coilLengthCm: 10,
      regionWidthCm: 26,
      speedMs: 1.2,
      coilResistanceOhm: 3.0,
    },
    targetQuantityKey: "coilInsideZeroEmfAnchor",
    stem: "A rectangular conducting coil is pulled at steady velocity through a wider region of uniform magnetic field as shown. Why is the induced emf strictly zero during the middle interval of its motion?",
    correctPrefix: "Because ",
    distractors: [
      {
        text: "Because the magnetic flux enclosed by the coil drops to zero as soon as all four sides enter the field.",
        rationale: "Magnetic flux is at its maximum constant value inside the field, not zero; it is the rate of change ΔΦ/Δt that is zero.",
      },
      {
        text: "Because magnetic forces stop acting on the conduction electrons once the coil moves at constant velocity.",
        rationale: "Equal and opposite motional emfs are induced in the leading and trailing sides, cancelling around the loop.",
      },
      {
        text: "Because Lenz's law applies only while the coil is accelerating and never during constant-speed motion.",
        rationale: "Faraday's and Lenz's laws depend on ΔΦ/Δt, producing emf during constant-speed entry and exit.",
      },
    ],
    workedNote:
      "By Faraday's law ε = −N ΔΦ/Δt, constant maximum flux Φ = BA completely inside a uniform field gives ΔΦ/Δt = 0 and ε = 0.",
  },
  {
    slug: "d4-q2",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL effect of doubling rotation frequency on sinusoidal generator emf waveform",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "rotating-2f",
      turnsN: 60,
      fieldBT: 0.2,
      areaCm2: 40,
      baseFreqHz: 20,
      freqFactor: 2,
    },
    targetQuantityKey: "doubledFreqWaveformAnchor",
    stem: "A coil rotates uniformly in a constant magnetic field at frequency $f$, producing a sinusoidal induced emf. If the rotation frequency is doubled to $2f$ with all other quantities unchanged, how does the emf–time graph change?",
    distractors: [
      {
        text: "Doubling the rotation frequency halves the period while leaving the peak induced emf unchanged because maximum magnetic flux is unchanged.",
        rationale: "Although maximum flux Φ_max = BA is unchanged, it changes twice as fast so peak emf ε₀ = NBA(2πf) doubles.",
      },
      {
        text: "Doubling the rotation frequency doubles both the period and the peak induced emf.",
        rationale: "Since T = 1/f, doubling frequency halves the period rather than doubling it.",
      },
      {
        text: "Doubling the rotation frequency halves the period and quadruples the peak induced emf.",
        rationale: "Peak emf is directly proportional to ω = 2πf (not f²), so doubling f doubles peak emf.",
      },
    ],
    workedNote:
      "Since ε(t) = NBA(2πf) sin(2πft), replacing f by 2f halves T = 1/f and doubles the peak amplitude ε₀.",
  },
  {
    slug: "d4-q3",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL Lenz damping of a magnet oscillating on a spring above a closed coil",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "oscillating-magnet-self",
      oscFreqHz: 1.5,
      peakEmfMV: 90,
      turnsN: 300,
      circuitClosed: true,
    },
    targetQuantityKey: "oscillatingMagnetDampingAnchor",
    stem: "A bar magnet oscillates vertically on a light spring directly above a solenoid coil. When a switch closes the coil through a resistor, the magnet's oscillation dies down much more rapidly than when the coil is open. Why does this occur?",
    distractors: [
      {
        text: "Closing the switch eliminates the magnetic field of the bar magnet so the spring loses its restoring force.",
        rationale: "The permanent magnet retains its magnetic field; energy is extracted by opposing electromagnetic braking forces.",
      },
      {
        text: "In a closed coil the induced current pulls the magnet faster towards equilibrium on every half-cycle, destroying its energy.",
        rationale: "By Lenz's law the induced current's magnetic force always opposes the relative motion of the magnet.",
      },
      {
        text: "Closing the switch causes the coil to absorb the spring's mass, halting the oscillation immediately without heating.",
        rationale: "Mechanical oscillation energy transfers into electrical energy and dissipates as thermal energy I²R in the closed circuit.",
      },
    ],
    workedNote:
      "Closed-circuit induced currents experience Lenz repulsion/attraction opposing the magnet's motion, converting mechanical energy into Joule heat.",
  },
  {
    slug: "d4-q4",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL qualitative physical mechanism of self-induction in a single coil",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "oscillating-magnet-self",
      oscFreqHz: 2.0,
      peakEmfMV: 60,
      turnsN: 200,
      circuitClosed: true,
    },
    targetQuantityKey: "qualitativeSelfInductionAnchor",
    stem: "When a switch in a circuit containing a many-turn air-core solenoid is suddenly opened or closed, the current does not change instantaneously. Which qualitative explanation accounts for this phenomenon of self-induction?",
    distractors: [
      {
        text: "A steady constant current through the coil continuously induces an opposing emf that permanently blocks all charge flow.",
        rationale: "A steady constant current produces constant magnetic flux (ΔΦ/Δt = 0) and zero self-induced emf.",
      },
      {
        text: "Changing current in the coil induces an emf in the same direction as the change so current jumps instantly to infinity.",
        rationale: "Violates Lenz's law and conservation of energy; the self-induced emf opposes the change in current.",
      },
      {
        text: "Self-induction occurs only when a second moving bar magnet is brought near the coil from outside.",
        rationale: "Self-induction arises from the coil's own time-varying magnetic flux linked through its own turns.",
      },
    ],
    workedNote:
      "By Faraday's and Lenz's laws, a changing current alters the coil's own magnetic flux, inducing a back-emf opposing that change.",
  },

  // ---- 11. ib-e3-e4-nuclear-decay-fission-plant (2 E.3 SL + 1 E.3 HL + 1 E.4 SL qual MCQs) ----
  {
    slug: "e3e4-q1",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-SL",
    planTopicPhrase: "isotopes and spontaneous random nature of radioactive decay",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "beta-plus-isotopes-sl",
      parentA: 18,
      parentZ: 9,
      decayType: "beta-plus",
      halfLifeHours: 2.0,
      elapsedHalfLives: 2,
      initialActivityMBq: 200,
      backgroundMBq: 8,
    },
    targetQuantityKey: "isotopeSpontaneousAnchor",
    stem: "Fluorine-18 and fluorine-19 are two isotopes of fluorine, and fluorine-18 undergoes radioactive decay. Which statement correctly defines isotopes and the spontaneous, random nature of radioactive decay?",
    distractors: [
      {
        text: "Isotopes have the same neutron number and different proton numbers, and heating a sample speeds up its radioactive decay.",
        rationale: "Isotopes share proton number Z (not neutron number), and spontaneous decay is unaffected by temperature or pressure.",
      },
      {
        text: "Isotopes have identical nucleon numbers, and random decay means the exact decay instant of every nucleus is predetermined by age.",
        rationale: "Isotopes differ in nucleon number A, and random decay means any undecayed nucleus has the same probability of decaying regardless of age.",
      },
      {
        text: "Spontaneous decay requires bombardment by thermal neutrons while random decay means half-life changes unpredictably every hour.",
        rationale: "Spontaneous decay occurs without external triggering, and the half-life of a given nuclide is a fixed constant.",
      },
    ],
    workedNote:
      "Isotopes share Z (chemical element) with differing N; spontaneous means unaffected by external factors, and random means individual decay times are unpredictable.",
  },
  {
    slug: "e3e4-q2",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-SL",
    planTopicPhrase: "selecting radioactive isotopes for medical imaging and underground pipe leaks",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "beta-plus-isotopes-sl",
      parentA: 24,
      parentZ: 11,
      decayType: "beta-minus",
      halfLifeHours: 15,
      elapsedHalfLives: 2,
      initialActivityMBq: 400,
      backgroundMBq: 10,
    },
    targetQuantityKey: "pipeMedicalIsotopeAnchor",
    stem: "Water engineers inject a radioactive tracer into a buried pipeline to locate an underground leak from the surface, while clinicians use a tracer for organ imaging. Which combination of emission type and half-life is most suitable?",
    distractors: [
      {
        text: "An alpha emitter with a half-life of several thousand years so the radiation stays strongly ionizing inside the pipe forever.",
        rationale: "Alpha particles cannot penetrate soil or body tissue to reach an external detector, and a long half-life creates severe contamination.",
      },
      {
        text: "A pure alpha emitter with a half-life of one millisecond so it decays before entering the pipe or patient.",
        rationale: "Both negligible penetration and an overly brief half-life prevent detection at the leak or target organ.",
      },
      {
        text: "A beta emitter with a half-life of fifty years so the signal remains strong for decades after repair.",
        rationale: "Beta particles are absorbed by soil/tissue and a 50-year half-life causes persistent environmental or patient dose.",
      },
    ],
    workedNote:
      "Gamma rays penetrate soil/tissue cleanly for external detection with low ionization damage, while a short half-life avoids prolonged contamination.",
  },
  {
    slug: "e3e4-q3",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-HL",
    planTopicPhrase: "HL discrete alpha-particle kinetic energies as evidence for nuclear energy levels",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "alpha-levels-lambda-hl",
      alphaEnergyMainMeV: 5.49,
      gammaEnergyMeV: 0.24,
      decayConstantSInv: 0.002,
      shortIntervalS: 4,
      longIntervalS: 500,
    },
    targetQuantityKey: "discreteAlphaLevelsAnchor",
    stem: "Unlike beta particles whose kinetic energies form a continuous spectrum, alpha particles emitted from a given nuclide appear only at sharp, specific kinetic energies accompanied by specific gamma photon energies. What physical conclusion does this establish?",
    distractors: [
      {
        text: "Alpha particles share kinetic energy continuously with emitted neutrinos so nuclear energy levels form a smooth continuum.",
        rationale: "No neutrino is emitted in alpha decay; two-body recoil plus quantized nuclear levels yields sharp discrete alpha energies.",
      },
      {
        text: "Atomic electrons alone determine alpha-particle energies while the nucleus itself has no quantized energy states.",
        rationale: "MeV alpha and gamma transitions arise from discrete energy states inside the nucleus, far larger than eV atomic transitions.",
      },
      {
        text: "Every alpha particle from any element always carries the exact same kinetic energy regardless of the parent nuclide.",
        rationale: "Each nuclide has its own characteristic set of discrete nuclear energy levels and alpha line energies.",
      },
    ],
    workedNote:
      "Sharp alpha kinetic energy lines plus matching gamma-ray energies directly demonstrate quantized discrete nuclear energy levels.",
  },
  {
    slug: "e3e4-q4",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.4-SL",
    planTopicPhrase: "role of heat exchangers in a nuclear fission power plant",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "fission-plant-sl",
      massDefectU: 0.21,
      electricalPowerMW: 800,
      thermalEfficiencyPct: 35,
    },
    targetQuantityKey: "heatExchangerReactorAnchor",
    stem: "In the nuclear fission power plant schematic shown, pressurized fluid circulates through the reactor core and passes through a heat exchanger rather than flowing directly into the steam turbine. What is the primary role of the heat exchanger?",
    distractors: [
      {
        text: "Heat exchangers slow down fast fission neutrons into thermal neutrons so uranium-235 can sustain a chain reaction.",
        rationale: "Slowing fast neutrons is the role of the moderator inside the reactor core, not the heat exchanger.",
      },
      {
        text: "Heat exchangers absorb excess neutrons to shut down the nuclear chain reaction during emergencies.",
        rationale: "Absorbing excess neutrons is the role of the boron/cadmium control rods, not the heat exchanger.",
      },
      {
        text: "Heat exchangers convert nuclear binding energy directly into alternating electrical current without turbines.",
        rationale: "Heat exchangers transfer thermal energy to boil clean secondary water into steam that drives the turbine and generator.",
      },
    ],
    workedNote:
      "The heat exchanger transfers thermal energy from the radioactive primary core coolant to an isolated secondary steam loop driving the turbines.",
  },
];

/* ========================================================================== */
/*  BANK 2: 44 CALCULATION PAPER 1A MCQs (4 PER PLUGIN × 11)                  */
/* ========================================================================== */

interface QuantMcqBlueprint {
  readonly slug: string;
  readonly kind: IbPartialCompleteScenarioKind;
  readonly subtopic: IbSubtopicKey;
  readonly planTopicPhrase: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly unit?: string;
  readonly hiddenQuantities: readonly string[];
  readonly requiredGivens: readonly RequiredGivenSpec[];
  readonly stem: string;
  readonly buildDistractors: (
    q: Record<string, number | string | boolean>,
  ) => readonly NumericDistractor[];
  readonly buildWorked: (
    q: Record<string, number | string | boolean>,
  ) => { worked: string; markCriterion: string };
}

const QUANT_MCQ_SPECS: readonly QuantMcqBlueprint[] = [
  // ---- 1. ib-a1-elevated-projectile-drag (4 SL quant MCQs) ----
  {
    slug: "a1-c1",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "horizontal range of a projectile launched horizontally from a cliff",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "elevated-projectile",
      launchSpeedMs: 16,
      launchAngleDeg: 0,
      cliffHeightM: 44.1,
    },
    targetQuantityKey: "rangeM",
    unit: "m",
    hiddenQuantities: ["rangeM", "flightTimeS", "impactSpeedMs", "vyImpactMs"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 16, unit: "m s⁻¹", source: "either" },
      { name: "cliffHeightM", value: 44.1, unit: "m", source: "either" },
    ],
    stem: "A stone is projected horizontally at $16.0\\text{ m s}^{-1}$ from the top of a vertical cliff of height $44.1\\text{ m}$ above a calm lake, taking $g = 9.8\\text{ m s}^{-2}$ and neglecting fluid resistance. What horizontal distance from the base of the cliff does the stone travel before striking the water?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "rangeM") * 0.707,
        rationale: "Omits the factor of two inside t = √(2h/g), yielding a shorter range.",
      },
      {
        value: numVal(q, "launchSpeedMs") * (44.1 / IB_G_MS2),
        rationale: "Forgets to take the square root when solving h = ½gt² for flight time.",
      },
      {
        value: numVal(q, "vyImpactMs"),
        rationale: "Confuses final vertical impact speed magnitude with horizontal range.",
      },
    ],
    buildWorked: (q) => {
      const t = numVal(q, "flightTimeS");
      const r = numVal(q, "rangeM");
      return {
        worked: `Vertically from rest, $h = \\frac{1}{2}gt^2 \\Rightarrow t = \\sqrt{2(44.1)/9.8} = ${fmt3(t, "s")}$. Horizontally, $R = u t = 16.0 \\times ${fmt3(t)} = ${fmt3(r, "m")}$.`,
        markCriterion: `Computes $t = ${fmt3(t, "s")}$ and horizontal range $R = ${fmt3(r, "m")}$.`,
      };
    },
  },
  {
    slug: "a1-c2",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "time of flight of a downward-angled cliff projectile",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "elevated-projectile",
      launchSpeedMs: 20,
      launchAngleDeg: -30,
      cliffHeightM: 35,
    },
    targetQuantityKey: "flightTimeS",
    unit: "s",
    hiddenQuantities: ["flightTimeS", "rangeM", "impactSpeedMs", "vyImpactMs"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 20, unit: "m s⁻¹", source: "either" },
      { name: "depressionAngleDeg", value: 30, unit: "°", source: "either" },
      { name: "cliffHeightM", value: 35, unit: "m", source: "either" },
    ],
    stem: "A probe is launched from a cliff edge $35.0\\text{ m}$ above level ground at $20.0\\text{ m s}^{-1}$ directed $30.0^\\circ$ below the horizontal. Using $g = 9.8\\text{ m s}^{-2}$ and neglecting air resistance, what is the probe's time of flight to reach the ground?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "horizOnlyTimeTrapS"),
        rationale: "Ignores the initial downward vertical velocity component u sin 30° and uses t = √(2h/g).",
      },
      {
        value: (35 - 10) / IB_G_MS2,
        rationale: "Applies an incorrect linear kinematic substitution instead of solving the vertical quadratic equation.",
      },
      {
        value: numVal(q, "flightTimeS") * 2,
        rationale: "Doubles the flight time as if the projectile rose and fell symmetrically.",
      },
    ],
    buildWorked: (q) => {
      const uy = numVal(q, "uyDownMs");
      const t = numVal(q, "flightTimeS");
      return {
        worked: `Initial downward speed $u_y = 20.0 \\sin 30.0^\\circ = ${fmt3(uy, "m s⁻¹")}$. Solving $35.0 = 10.0 t + 4.9 t^2$ gives positive root $t = ${fmt3(t, "s")}$.`,
        markCriterion: `Solves vertical quadratic with $u_y = ${fmt3(uy, "m s⁻¹")}$ and $g = 9.8\\text{ m s}^{-2}$ to obtain $t = ${fmt3(t, "s")}$.`,
      };
    },
  },
  {
    slug: "a1-c3",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "impact speed of an elevated projectile launched below horizontal",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "elevated-projectile",
      launchSpeedMs: 14,
      launchAngleDeg: -36.9,
      cliffHeightM: 25,
    },
    targetQuantityKey: "impactSpeedMs",
    unit: "m s⁻¹",
    hiddenQuantities: ["impactSpeedMs", "vyImpactMs", "flightTimeS", "rangeM"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 14, unit: "m s⁻¹", source: "either" },
      { name: "depressionAngleDeg", value: 36.9, unit: "°", source: "either" },
      { name: "cliffHeightM", value: 25, unit: "m", source: "either" },
    ],
    stem: "A metal sphere is thrown from a balcony $25.0\\text{ m}$ high at $14.0\\text{ m s}^{-1}$ angled $36.9^\\circ$ below the horizontal ($g = 9.8\\text{ m s}^{-2}$, negligible fluid resistance). What is the speed of the sphere immediately before hitting the pavement?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "vyImpactMs"),
        rationale: "Reports only the final vertical velocity component without combining it orthogonally with horizontal speed.",
      },
      {
        value: numVal(q, "linearSumImpactTrapMs"),
        rationale: "Adds horizontal and vertical speed components algebraically rather than using Pythagoras.",
      },
      {
        value: Math.sqrt(2 * IB_G_MS2 * 25),
        rationale: "Assumes release from rest and omits initial kinetic energy.",
      },
    ],
    buildWorked: (q) => {
      const vf = numVal(q, "impactSpeedMs");
      return {
        worked: `Combining components (or energy conservation), $v^2 = u^2 + 2gh = 14.0^2 + 2(9.8)(25.0) = 686\\text{ m}^2\\text{ s}^{-2}$, so $v = ${fmt3(vf, "m s⁻¹")}$.`,
        markCriterion: `Finds resultant impact speed $v = ${fmt3(vf, "m s⁻¹")}$.`,
      };
    },
  },
  {
    slug: "a1-c4",
    kind: "ib-a1-elevated-projectile-drag",
    subtopic: "A.1-SL",
    planTopicPhrase: "instantaneous acceleration from the tangent to a curved velocity-time graph",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "curved-vt-tangent",
      terminalSpeedMs: 40,
      tauS: 5.0,
      tangentTimeS: 4.0,
    },
    targetQuantityKey: "instAccelMs2",
    unit: "m s⁻²",
    hiddenQuantities: ["instAccelMs2", "avgAccel0ToT0Ms2", "initialAccelMs2"],
    requiredGivens: [
      { name: "tangentTimeS", value: 4.0, unit: "s", source: "either" },
      { name: "speedAtTangentMs", value: 40 * (1 - Math.exp(-0.8)), unit: "m s⁻¹", source: "either" },
      { name: "tangentInterceptMs", value: 40 * (1 - Math.exp(-0.8)) - 8 * Math.exp(-0.8) * 4.0, unit: "m s⁻¹", source: "either" },
    ],
    stem: "For the curved velocity–time graph of a falling parcel, point P lies at $t = 4.00\\text{ s}$ where $v = 22.0\\text{ m s}^{-1}$. The straight tangent line drawn at P crosses the vertical velocity axis ($t = 0$) at $v = 7.65\\text{ m s}^{-1}$. What is the parcel's instantaneous acceleration at $t = 4.00\\text{ s}$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "chordTrapAccelMs2"),
        rationale: "Divides v by t directly (chord from the origin) instead of using the tangent gradient.",
      },
      {
        value: numVal(q, "initialAccelMs2"),
        rationale: "Uses the initial slope at t = 0 rather than the reduced tangent slope at t = 4.00 s.",
      },
      {
        value: numVal(q, "ratioTrapAccelMs2"),
        rationale: "Divides terminal velocity by elapsed time t instead of evaluating Δv/Δt along the tangent.",
      },
    ],
    buildWorked: (q) => {
      const a = numVal(q, "instAccelMs2");
      return {
        worked: `The tangent passes through $(0, 7.65\\text{ m s}^{-1})$ and $(4.00\\text{ s}, 22.0\\text{ m s}^{-1})$, so $a = \\frac{\\Delta v}{\\Delta t} = \\frac{22.0 - 7.65}{4.00 - 0} = ${fmt3(a, "m s⁻²")}$.`,
        markCriterion: `Evaluates tangent gradient $(22.0 - 7.65)/4.00 = ${fmt3(a, "m s⁻²")}$.`,
      };
    },
  },

  // ---- 2. ib-a2-fbd-buoyancy-stokes-var (4 SL quant MCQs) ----
  {
    slug: "a2-c1",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "cable tension in three-force translational equilibrium",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "fbd-equilibrium",
      massKg: 10,
      angleLeftDeg: 30,
      angleRightDeg: 60,
    },
    targetQuantityKey: "tension1N",
    unit: "N",
    hiddenQuantities: ["tension1N", "tension2N", "horizontalComponentN"],
    requiredGivens: [
      { name: "massKg", value: 10, unit: "kg", source: "either" },
      { name: "angleLeftDeg", value: 30, unit: "°", source: "either" },
      { name: "angleRightDeg", value: 60, unit: "°", source: "either" },
    ],
    stem: "A $10.0\\text{ kg}$ crate hangs in translational equilibrium from two light cords attached to a horizontal beam at angles $\\alpha = 30.0^\\circ$ (left cord, tension $T_1$) and $\\beta = 60.0^\\circ$ (right cord, tension $T_2$) to the horizontal ($g = 9.8\\text{ m s}^{-2}$). What is the tension $T_1$ in the left cord?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "tension2N"),
        rationale: "Solves for the steeper right cord tension T₂ instead of the shallower left cord tension T₁.",
      },
      {
        value: numVal(q, "weightFgN"),
        rationale: "Sets cable tension equal to the entire gravitational weight mg.",
      },
      {
        value: numVal(q, "sinSwapTrapT1N"),
        rationale: "Assumes the left cord supports the full weight vertically without the right cord's upward component.",
      },
    ],
    buildWorked: (q) => {
      const w = numVal(q, "weightFgN");
      const t1 = numVal(q, "tension1N");
      return {
        worked: `Since $\\alpha + \\beta = 90^\\circ$, resolving parallel to cord 1 (or solving $T_1 \\cos 30^\\circ = T_2 \\cos 60^\\circ$ and $T_1 \\sin 30^\\circ + T_2 \\sin 60^\\circ = ${fmt3(w, "N")}$) yields $T_1 = mg \\cos 60^\\circ = 98.0 \\times 0.500 = ${fmt3(t1, "N")}$.`,
        markCriterion: `Resolves perpendicular components at $g = 9.8\\text{ m s}^{-2}$ to obtain $T_1 = ${fmt3(t1, "N")}$.`,
      };
    },
  },
  {
    slug: "a2-c2",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "Archimedes buoyancy force on a submerged small sphere at standard IB gravity",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "buoyancy-stokes",
      radiusMm: 3.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.4,
      sphereSpeedMs: 0.05,
    },
    targetQuantityKey: "buoyancyFbMN",
    unit: "mN",
    hiddenQuantities: ["buoyancyFbMN", "buoyancyFbN", "weightFgMN", "terminalSpeedMmS"],
    requiredGivens: [
      { name: "radiusMm", value: 3.0, unit: "mm", source: "either" },
      { name: "fluidDensityKgM3", value: 1260, unit: "kg m⁻³", source: "either" },
    ],
    stem: "A solid steel sphere of radius $r = 3.00\\text{ mm}$ is fully submerged in glycerol of density $\\rho = 1260\\text{ kg m}^{-3}$. Taking $g = 9.8\\text{ m s}^{-2}$, what is the magnitude of the Archimedes buoyancy force $F_{\\text{b}}$ acting on the sphere?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "weightFgMN"),
        rationale: "Substitutes the steel sphere density instead of the displaced fluid density into F_b = ρVg.",
      },
      {
        value: numVal(q, "buoyancyFbMN") * 0.75,
        rationale: "Uses πr³ instead of the sphere volume formula (4/3)πr³.",
      },
      {
        value: numVal(q, "buoyancyFbMN") * 3,
        rationale: "Uses 4πr³ (surface-area factor 4π) instead of (4/3)πr³.",
      },
    ],
    buildWorked: (q) => {
      const vol = numVal(q, "volumeM3");
      const fbMN = numVal(q, "buoyancyFbMN");
      return {
        worked: `Displaced volume $V = \\frac{4}{3}\\pi (3.00 \\times 10^{-3})^3 = ${fmt3(vol, "m³")}$. Hence $F_{\\text{b}} = \\rho V g = 1260 \\times ${fmt3(vol)} \\times 9.8 = ${fmt3(fbMN, "mN")}$.`,
        markCriterion: `Applies $F_{\\text{b}} = \\rho V g$ at $g = 9.8\\text{ m s}^{-2}$ to obtain $${fmt3(fbMN, "mN")}$.`,
      };
    },
  },
  {
    slug: "a2-c3",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "terminal velocity of a falling sphere under buoyancy and Stokes drag",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "buoyancy-stokes",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1200,
      viscosityPaS: 1.5,
      sphereSpeedMs: 0.03,
    },
    targetQuantityKey: "terminalSpeedMmS",
    unit: "mm s⁻¹",
    hiddenQuantities: ["terminalSpeedMmS", "terminalSpeedMs", "dragFdMN"],
    requiredGivens: [
      { name: "radiusMm", value: 2.0, unit: "mm", source: "either" },
      { name: "sphereDensityKgM3", value: 7800, unit: "kg m⁻³", source: "either" },
      { name: "fluidDensityKgM3", value: 1200, unit: "kg m⁻³", source: "either" },
      { name: "viscosityPaS", value: 1.5, unit: "Pa s", source: "either" },
    ],
    stem: "A small smooth sphere of radius $2.00\\text{ mm}$ and density $7800\\text{ kg m}^{-3}$ falls slowly in laminar flow through oil of density $1200\\text{ kg m}^{-3}$ and viscosity $\\eta = 1.50\\text{ Pa s}$ ($g = 9.8\\text{ m s}^{-2}$). Using $F_{\\text{b}} = \\rho V g$ and $F_{\\text{d}} = 6\\pi\\eta r v$, what is its terminal speed?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noBuoyancyTrapVTermMmS"),
        rationale: "Omits Archimedes buoyancy F_b and balances Stokes drag directly against full weight F_g.",
      },
      {
        value: numVal(q, "diameterTrapVTermMmS"),
        rationale: "Substitutes sphere diameter 2r in place of radius r, multiplying speed by four.",
      },
      {
        value: numVal(q, "terminalSpeedMmS") * 1.5,
        rationale: "Uses factor 1/3 instead of 2/9 when rearranging (4/3)πr³ against 6πηrv.",
      },
    ],
    buildWorked: (q) => {
      const vt = numVal(q, "terminalSpeedMmS");
      return {
        worked: `Balancing $F_{\\text{d}} + F_{\\text{b}} = F_{\\text{g}}$ gives $v = \\frac{2r^2(\\rho_{\\text{s}} - \\rho_{\\text{f}})g}{9\\eta} = \\frac{2(2.00 \\times 10^{-3})^2(6600)(9.8)}{9(1.50)} = ${fmt3(vt, "mm s⁻¹")}$.`,
        markCriterion: `Applies $F_{\\text{d}} + F_{\\text{b}} = F_{\\text{g}}$ at $g = 9.8\\text{ m s}^{-2}$ to obtain $${fmt3(vt, "mm s⁻¹")}$.`,
      };
    },
  },
  {
    slug: "a2-c4",
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    subtopic: "A.2-SL",
    planTopicPhrase: "average force exerted by a horizontal water jet via variable-mass momentum rate",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "variable-mass-recoil",
      subCase: "water-jet",
      massRateKgS: 6.5,
      jetSpeedMs: 18,
    },
    targetQuantityKey: "forceWallN",
    unit: "N",
    hiddenQuantities: ["forceWallN", "reboundForceN", "jetPowerW"],
    requiredGivens: [
      { name: "massRateKgS", value: 6.5, unit: "kg s⁻¹", source: "either" },
      { name: "jetSpeedMs", value: 18, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A firefighter's hose delivers a horizontal stream of water at mass flow rate $6.50\\text{ kg s}^{-1}$ and speed $18.0\\text{ m s}^{-1}$ perpendicularly against a flat vertical wall. The water runs vertically down the wall with zero horizontal rebound. What horizontal force does the jet exert on the wall?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "reboundForceN"),
        rationale: "Applies factor 2v appropriate for elastic perpendicular rebound rather than stopping horizontally.",
      },
      {
        value: numVal(q, "halfForceTrapN"),
        rationale: "Applies a kinetic-energy half factor ½(Δm/Δt)v instead of F = (Δm/Δt)v.",
      },
      {
        value: numVal(q, "jetPowerW"),
        rationale: "Computes kinetic power ½(Δm/Δt)v² in watts instead of momentum-transfer force in newtons.",
      },
    ],
    buildWorked: (q) => {
      const f = numVal(q, "forceWallN");
      return {
        worked: `By Newton's second law for changing mass, $F = \\frac{\\Delta p}{\\Delta t} = v \\frac{\\Delta m}{\\Delta t} = 18.0 \\times 6.50 = ${fmt3(f, "N")}$.`,
        markCriterion: `Applies $F = \\Delta p / \\Delta t = v (\\Delta m / \\Delta t) = ${fmt3(f, "N")}$.`,
      };
    },
  },

  // ---- 3. ib-a3-sankey-fuel-energy-balance (4 SL quant MCQs) ----
  {
    slug: "a3-c1",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "percentage efficiency calculated from a Sankey power diagram",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "sankey-fuel",
      inputPowerMW: 640,
      usefulPowerMW: 240,
      exhaustLossMW: 280,
      fuelSpecificEnergyMJkg: 40,
      fuelDensityKgM3: 800,
    },
    targetQuantityKey: "efficiencyPct",
    unit: "%",
    hiddenQuantities: ["efficiencyPct", "efficiencyFraction", "frictionThermalLossMW"],
    requiredGivens: [
      { name: "inputPowerMW", value: 640, unit: "MW", source: "either" },
      { name: "usefulPowerMW", value: 240, unit: "MW", source: "either" },
    ],
    stem: "A gas-fired generating station represented by the Sankey diagram receives $640\\text{ MW}$ of fuel chemical power and delivers $240\\text{ MW}$ of useful electrical output while losing $280\\text{ MW}$ in exhaust gases and the remainder in cooling water. What is the overall efficiency $\\eta$ of the station?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "wastedPctTrap"),
        rationale: "Divides total wasted power by input power instead of useful electrical output by input power.",
      },
      {
        value: (280 / 640) * 100,
        rationale: "Divides exhaust loss power by input power instead of useful output power.",
      },
      {
        value: (240 / 400) * 100,
        rationale: "Divides useful output power by wasted power instead of total input power.",
      },
    ],
    buildWorked: (q) => {
      const eff = numVal(q, "efficiencyPct");
      return {
        worked: `$\\eta = \\frac{P_{\\text{output}}}{P_{\\text{input}}} \\times 100\\% = \\frac{240}{640} \\times 100\\% = ${fmt3(eff)}\\%$.`,
        markCriterion: `Computes $\\eta = 240/640 = ${fmt3(eff)}\\%$.`,
      };
    },
  },
  {
    slug: "a3-c2",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "volumetric energy density of liquid fuel from specific energy and density",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "sankey-fuel",
      inputPowerMW: 450,
      usefulPowerMW: 180,
      exhaustLossMW: 190,
      fuelSpecificEnergyMJkg: 45,
      fuelDensityKgM3: 840,
    },
    targetQuantityKey: "volumetricEnergyDensityGJM3",
    unit: "GJ m⁻³",
    hiddenQuantities: ["volumetricEnergyDensityGJM3", "volumetricEnergyDensityJM3", "fuelMassRateKgS"],
    requiredGivens: [
      { name: "fuelSpecificEnergyMJkg", value: 45, unit: "MJ kg⁻¹", source: "stem" },
      { name: "fuelDensityKgM3", value: 840, unit: "kg m⁻³", source: "stem" },
    ],
    stem: "Marine diesel fuel has a specific energy of $45.0\\text{ MJ kg}^{-1}$ and a density of $840\\text{ kg m}^{-3}$. What is the volumetric energy density of this fuel in $\\text{GJ m}^{-3}$?",
    buildDistractors: (q) => [
      {
        value: 840 / 45,
        rationale: "Divides density by specific energy instead of multiplying specific energy by density.",
      },
      {
        value: numVal(q, "volumetricEnergyDensityGJM3") * 1000,
        rationale: "Reports the value in MJ m⁻³ without converting mega-joules to giga-joules.",
      },
      {
        value: numVal(q, "volumetricEnergyDensityGJM3") * 0.5,
        rationale: "Introduces an extraneous factor of one-half.",
      },
    ],
    buildWorked: (q) => {
      const ed = numVal(q, "volumetricEnergyDensityGJM3");
      return {
        worked: `Volumetric energy density $= (45.0 \\times 10^6\\text{ J kg}^{-1})(840\\text{ kg m}^{-3}) = 3.78 \\times 10^{10}\\text{ J m}^{-3} = ${fmt3(ed, "GJ m⁻³")}$.`,
        markCriterion: `Multiplies specific energy by density to obtain $${fmt3(ed, "GJ m⁻³")}$.`,
      };
    },
  },
  {
    slug: "a3-c3",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "work done by a constant angled pulling force along a horizontal floor",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "angled-work",
      pullForceN: 120,
      angleDeg: 35,
      displacementM: 15,
      frictionForceN: 30,
      massKg: 25,
    },
    targetQuantityKey: "workByPullJ",
    unit: "J",
    hiddenQuantities: ["workByPullJ", "netWorkJ", "finalSpeedMs"],
    requiredGivens: [
      { name: "pullForceN", value: 120, unit: "N", source: "either" },
      { name: "angleDeg", value: 35, unit: "°", source: "either" },
      { name: "displacementM", value: 15, unit: "m", source: "either" },
    ],
    stem: "A crate is towed horizontally through $15.0\\text{ m}$ across a warehouse floor by a rope pulling with constant tension $120\\text{ N}$ at $35.0^\\circ$ above the horizontal. How much mechanical work is done on the crate by the rope tension?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "fullForceTrapWorkJ"),
        rationale: "Multiplies full force by displacement (Fs) and omits the projection cos θ.",
      },
      {
        value: numVal(q, "sinTrapWorkJ"),
        rationale: "Uses sin 35° (vertical component) instead of cos 35° (component parallel to displacement).",
      },
      {
        value: numVal(q, "netWorkJ"),
        rationale: "Computes net work after subtracting friction instead of the work done by the rope tension alone.",
      },
    ],
    buildWorked: (q) => {
      const w = numVal(q, "workByPullJ");
      return {
        worked: `$W = Fs\\cos\\theta = 120 \\times 15.0 \\times \\cos 35.0^\\circ = ${fmt3(w, "J")}$.`,
        markCriterion: `Applies $W = Fs\\cos\\theta$ to obtain $${fmt3(w, "J")}$.`,
      };
    },
  },
  {
    slug: "a3-c4",
    kind: "ib-a3-sankey-fuel-energy-balance",
    subtopic: "A.3-SL",
    planTopicPhrase: "final speed of a spring-launched block up a ramp with resistive losses",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "spring-nonconservative",
      springConstantNm: 1600,
      compressionM: 0.25,
      massKg: 2.0,
      rampRiseM: 1.5,
      resistiveLossJ: 6.6,
    },
    targetQuantityKey: "finalSpeedMs",
    unit: "m s⁻¹",
    hiddenQuantities: ["finalSpeedMs", "elasticPeEHJ", "gravPeGainJ", "finalKeJ"],
    requiredGivens: [
      { name: "springConstantNm", value: 1600, unit: "N m⁻¹", source: "either" },
      { name: "compressionM", value: 0.25, unit: "m", source: "either" },
      { name: "massKg", value: 2.0, unit: "kg", source: "either" },
      { name: "rampRiseM", value: 1.5, unit: "m", source: "either" },
      { name: "resistiveLossJ", value: 6.6, unit: "J", source: "either" },
    ],
    stem: "A spring of constant $k = 1600\\text{ N m}^{-1}$ compressed by $\\Delta x = 0.250\\text{ m}$ launches a $2.00\\text{ kg}$ block along a rough track and up a vertical rise $h = 1.50\\text{ m}$ ($g = 9.8\\text{ m s}^{-2}$). If $6.60\\text{ J}$ is dissipated against resistive forces during the climb, what is the block's speed at the top?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "idealSpeedNoLossMs"),
        rationale: "Neglects the 6.60 J resistive energy dissipation during the climb.",
      },
      {
        value: Math.sqrt((2 * numVal(q, "elasticPeEHJ")) / 2.0),
        rationale: "Converts all stored elastic energy into kinetic energy, omitting gravitational potential energy gain and resistive loss.",
      },
      {
        value: numVal(q, "finalKeJ"),
        rationale: "Reports final kinetic energy in joules instead of solving ½mv² for speed.",
      },
    ],
    buildWorked: (q) => {
      const eH = numVal(q, "elasticPeEHJ");
      const eP = numVal(q, "gravPeGainJ");
      const ek = numVal(q, "finalKeJ");
      const v = numVal(q, "finalSpeedMs");
      return {
        worked: `Stored elastic energy $E_{\\text{H}} = \\frac{1}{2}k(\\Delta x)^2 = ${fmt3(eH, "J")}$. Gravitational PE gain $\\Delta E_{\\text{p}} = mgh = 2.00(9.8)(1.50) = ${fmt3(eP, "J")}$. Remaining $E_{\\text{k}} = ${fmt3(eH)} - ${fmt3(eP)} - 6.60 = ${fmt3(ek, "J")}$, giving $v = \\sqrt{2E_{\\text{k}}/m} = ${fmt3(v, "m s⁻¹")}$.`,
        markCriterion: `Applies $E_{\\text{H}} = \\Delta E_{\\text{p}} + E_{\\text{k}} + W_{\\text{loss}}$ at $g = 9.8\\text{ m s}^{-2}$ to obtain $v = ${fmt3(v, "m s⁻¹")}$.`,
      };
    },
  },

  // ---- 4. ib-b5-cells-solar-nonohmic (4 SL quant MCQs) ----
  {
    slug: "b5-c1",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "efficiency of a photovoltaic solar panel at its maximum power point",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "solar-iv",
      vocV: 20.0,
      iscA: 5.0,
      vmpRatio: 0.8,
      impRatio: 0.88,
      panelAreaM2: 0.4,
      irradianceWm2: 900,
    },
    targetQuantityKey: "efficiencyPct",
    unit: "%",
    hiddenQuantities: ["efficiencyPct", "pMaxW", "incidentPowerW"],
    requiredGivens: [
      { name: "vmpV", value: 16.0, unit: "V", source: "either" },
      { name: "impA", value: 4.4, unit: "A", source: "either" },
      { name: "panelAreaM2", value: 0.4, unit: "m²", source: "either" },
      { name: "irradianceWm2", value: 900, unit: "W m⁻²", source: "either" },
    ],
    stem: "A photovoltaic solar panel of area $0.400\\text{ m}^2$ receives solar radiation of intensity $900\\text{ W m}^{-2}$. At its maximum power point shown on the $I$–$V$ curve, the panel delivers $V_{\\text{mp}} = 16.0\\text{ V}$ and $I_{\\text{mp}} = 4.40\\text{ A}$. What is its power conversion efficiency?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "vocIscEffTrapPct"),
        rationale: "Multiplies open-circuit voltage V_oc by short-circuit current I_sc instead of using maximum-power-point coordinates.",
      },
      {
        value: (numVal(q, "pMaxW") / 900) * 100,
        rationale: "Divides output power by intensity alone without multiplying intensity by panel area A.",
      },
      {
        value: numVal(q, "efficiencyPct") * 0.5,
        rationale: "Halves the MPP rectangle area as if it were a triangle.",
      },
    ],
    buildWorked: (q) => {
      const pMax = numVal(q, "pMaxW");
      const pInc = numVal(q, "incidentPowerW");
      const eff = numVal(q, "efficiencyPct");
      return {
        worked: `$P_{\\max} = V_{\\text{mp}} I_{\\text{mp}} = 16.0 \\times 4.40 = ${fmt3(pMax, "W")}$, incident power $P_{\\text{in}} = 900 \\times 0.400 = ${fmt3(pInc, "W")}$, so $\\eta = \\frac{${fmt3(pMax)}}{${fmt3(pInc)}} \\times 100\\% = ${fmt3(eff)}\\%$.`,
        markCriterion: `Computes $P_{\\max} = ${fmt3(pMax, "W")}$ and efficiency ${fmt3(eff, "%")}.`,
      };
    },
  },
  {
    slug: "b5-c2",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "optimal load resistance matching a solar cell maximum power point",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "solar-iv",
      vocV: 15.0,
      iscA: 3.0,
      vmpRatio: 0.8,
      impRatio: 0.85,
      panelAreaM2: 0.25,
      irradianceWm2: 800,
    },
    targetQuantityKey: "optimalLoadOhm",
    unit: "Ω",
    hiddenQuantities: ["optimalLoadOhm", "pMaxW", "efficiencyPct"],
    requiredGivens: [
      { name: "vmpV", value: 12.0, unit: "V", source: "either" },
      { name: "impA", value: 2.55, unit: "A", source: "either" },
    ],
    stem: "For the photovoltaic module whose $I$–$V$ curve has maximum power point coordinates $V_{\\text{mp}} = 12.0\\text{ V}$ and $I_{\\text{mp}} = 2.55\\text{ A}$, what external load resistance must be connected so the module operates at maximum output power?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "invertedLoadTrapOhm"),
        rationale: "Calculates I_mp / V_mp instead of R = V_mp / I_mp.",
      },
      {
        value: numVal(q, "pMaxW"),
        rationale: "Multiplies V_mp by I_mp to compute power in watts instead of resistance in ohms.",
      },
      {
        value: 15.0 / 3.0,
        rationale: "Uses open-circuit V_oc divided by short-circuit I_sc instead of maximum-power-point values.",
      },
    ],
    buildWorked: (q) => {
      const rOpt = numVal(q, "optimalLoadOhm");
      return {
        worked: `At the maximum power point, $R = \\frac{V_{\\text{mp}}}{I_{\\text{mp}}} = \\frac{12.0}{2.55} = ${fmt3(rOpt, "Ω")}$.`,
        markCriterion: `Applies $R = V_{\\text{mp}}/I_{\\text{mp}} = ${fmt3(rOpt, "Ω")}$.`,
      };
    },
  },
  {
    slug: "b5-c3",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "instantaneous resistance R = V/I versus chord gradient on a non-ohmic I-V curve",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "nonohmic-iv",
      deviceType: "ntc-thermistor",
      v1V: 4.0,
      i1A: 0.25,
      v2V: 8.0,
      i2A: 1.25,
    },
    targetQuantityKey: "r2Ohm",
    unit: "Ω",
    hiddenQuantities: ["r2Ohm", "r1Ohm", "power2W"],
    requiredGivens: [
      { name: "v1V", value: 4.0, unit: "V", source: "either" },
      { name: "i1A", value: 0.25, unit: "A", source: "either" },
      { name: "v2V", value: 8.0, unit: "V", source: "either" },
      { name: "i2A", value: 1.25, unit: "A", source: "either" },
    ],
    stem: "The non-ohmic $I$–$V$ curve of an NTC thermistor passes through $P_1 (4.00\\text{ V},\\,0.250\\text{ A})$ and $P_2 (8.00\\text{ V},\\,1.25\\text{ A})$. What is the electrical resistance of the thermistor at operating point $P_2$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "chordGradientTrapOhm"),
        rationale: "Computes incremental slope ΔV / ΔI = (8.00 − 4.00)/(1.25 − 0.25) instead of the point ratio V / I.",
      },
      {
        value: numVal(q, "r1Ohm"),
        rationale: "Evaluates resistance at point P₁ instead of point P₂.",
      },
      {
        value: numVal(q, "invertedR2TrapOhm"),
        rationale: "Calculates conductance I₂ / V₂ instead of resistance V₂ / I₂.",
      },
    ],
    buildWorked: (q) => {
      const r2 = numVal(q, "r2Ohm");
      return {
        worked: `Resistance at any point on a non-ohmic curve is defined strictly as $R = \\frac{V}{I}$, not $\\frac{\\Delta V}{\\Delta I}$. Thus $R_2 = \\frac{8.00}{1.25} = ${fmt3(r2, "Ω")}$.`,
        markCriterion: `Uses $R = V_2/I_2 = 8.00/1.25 = ${fmt3(r2, "Ω")}$ (avoiding $\\Delta V/\\Delta I$).`,
      };
    },
  },
  {
    slug: "b5-c4",
    kind: "ib-b5-cells-solar-nonohmic",
    subtopic: "B.5-SL",
    planTopicPhrase: "output potential difference of a uniform slide-wire potentiometer",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "potentiometer",
      emfV: 12.0,
      wireLengthM: 1.0,
      sliderPosM: 0.35,
      wireTotalOhm: 24.0,
    },
    targetQuantityKey: "vOutV",
    unit: "V",
    hiddenQuantities: ["vOutV", "segmentOhm", "wireCurrentA"],
    requiredGivens: [
      { name: "emfV", value: 12.0, unit: "V", source: "either" },
      { name: "wireLengthM", value: 1.0, unit: "m", source: "either" },
      { name: "sliderPosM", value: 0.35, unit: "m", source: "either" },
    ],
    stem: "A uniform slide-wire potentiometer of length $L = 1.00\\text{ m}$ and total resistance $24.0\\text{ }\\Omega$ is connected across an ideal $12.0\\text{ V}$ cell. When the sliding contact J is placed at $x = 0.350\\text{ m}$ from end A, what is the reading on the ideal voltmeter?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "complementVoltageTrapV"),
        rationale: "Calculates the potential difference across the remaining segment (L − x) rather than across segment x.",
      },
      {
        value: numVal(q, "segmentOhm"),
        rationale: "Reports the resistance of segment AJ in ohms rather than the potential difference in volts.",
      },
      {
        value: numVal(q, "wireCurrentA"),
        rationale: "Reports the wire current in amperes instead of the voltmeter reading.",
      },
    ],
    buildWorked: (q) => {
      const vOut = numVal(q, "vOutV");
      return {
        worked: `For a uniform wire of negligible supply internal resistance, $V_{\\text{out}} = \\varepsilon \\frac{x}{L} = 12.0 \\times \\frac{0.350}{1.00} = ${fmt3(vOut, "V")}$.`,
        markCriterion: `Applies $V_{\\text{out}} = \\varepsilon (x/L) = ${fmt3(vOut, "V")}$.`,
      };
    },
  },

  // ---- 5. ib-c1-shm-phase-angle-graphs (1 SL + 3 HL quant MCQs) ----
  {
    slug: "c1-c1",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-SL",
    planTopicPhrase: "SL maximum acceleration magnitude from stacked SHM amplitude and period",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "stacked-kinematics-sl",
      amplitudeX0Cm: 8.0,
      periodS: 1.25,
    },
    targetQuantityKey: "aMaxMs2",
    unit: "m s⁻²",
    hiddenQuantities: ["aMaxMs2", "vMaxMs", "omegaRadS"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 8.0, unit: "cm", source: "either" },
      { name: "periodS", value: 1.25, unit: "s", source: "either" },
    ],
    stem: "From the stacked SHM graphs shown, a particle oscillates with amplitude $x_0 = 8.00\\text{ cm}$ and time period $T = 1.25\\text{ s}$. What is the maximum magnitude of its acceleration?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noSquareOmegaTrapAMax"),
        rationale: "Computes ωx₀ (maximum speed) instead of ω²x₀ (maximum acceleration).",
      },
      {
        value: numVal(q, "cmUnitsTrapAMax"),
        rationale: "Fails to convert amplitude x₀ from centimetres into metres.",
      },
      {
        value: numVal(q, "aMaxMs2") / (4 * Math.PI * Math.PI),
        rationale: "Omits the (2π)² factor when substituting ω = 2π/T.",
      },
    ],
    buildWorked: (q) => {
      const w = numVal(q, "omegaRadS");
      const aMax = numVal(q, "aMaxMs2");
      return {
        worked: `$\\omega = \\frac{2\\pi}{T} = \\frac{2\\pi}{1.25} = ${fmt3(w, "rad s⁻¹")}$. Maximum acceleration $a_{\\max} = \\omega^2 x_0 = (${fmt3(w)})^2 (0.0800) = ${fmt3(aMax, "m s⁻²")}$.`,
        markCriterion: `Computes $\\omega = 2\\pi/T$ and $a_{\\max} = \\omega^2 x_0 = ${fmt3(aMax, "m s⁻²")}$.`,
      };
    },
  },
  {
    slug: "c1-c2",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-HL",
    planTopicPhrase: "HL displacement calculation with non-zero phase angle in radians",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "phase-angle-hl",
      amplitudeX0Cm: 12.0,
      omegaRadS: 2.5,
      phasePhiRad: 0.7854,
      evalTimeS: 0.3,
      massKg: 0.2,
    },
    targetQuantityKey: "xAtTCm",
    unit: "cm",
    hiddenQuantities: ["xAtTCm", "xAtTM", "vAtTMs", "totalEnergyMJ"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 12.0, unit: "cm", source: "either" },
      { name: "omegaRadS", value: 2.5, unit: "rad s⁻¹", source: "either" },
      { name: "phasePhiRad", value: 0.7854, unit: "rad", source: "either" },
      { name: "evalTimeS", value: 0.3, unit: "s", source: "stem" },
    ],
    stem: "An HL oscillator follows $x = x_0 \\sin(\\omega t + \\phi)$ with amplitude $x_0 = 12.0\\text{ cm}$, angular frequency $\\omega = 2.50\\text{ rad s}^{-1}$, and phase angle $\\phi = 0.785\\text{ rad}$ ($\\pi/4$). What is the displacement $x$ at $t = 0.300\\text{ s}$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noPhaseTrapXCm"),
        rationale: "Omits the phase angle ϕ and evaluates x₀ sin(ωt).",
      },
      {
        value: 12.0 * Math.cos(2.5 * 0.3 + 0.7854),
        rationale: "Evaluates cosine instead of sine for displacement.",
      },
      {
        value: 12.0 * Math.sin(0.7854),
        rationale: "Evaluates initial displacement x(0) at t = 0 rather than at t = 0.300 s.",
      },
    ],
    buildWorked: (q) => {
      const x = numVal(q, "xAtTCm");
      return {
        worked: `Phase $\\omega t + \\phi = 2.50(0.300) + 0.7854 = 1.535\\text{ rad}$. Hence $x = 12.0 \\sin(1.535) = ${fmt3(x, "cm")}$.`,
        markCriterion: `Evaluates $x = 12.0 \\sin(1.535\\text{ rad}) = ${fmt3(x, "cm")}$.`,
      };
    },
  },
  {
    slug: "c1-c3",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-HL",
    planTopicPhrase: "HL velocity calculation from sinusoidal phase-angle velocity equation in radians",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "phase-angle-hl",
      amplitudeX0Cm: 15.0,
      omegaRadS: 4.0,
      phasePhiRad: 0.5236,
      evalTimeS: 0.15,
      massKg: 0.3,
    },
    targetQuantityKey: "vAtTMs",
    unit: "m s⁻¹",
    hiddenQuantities: ["vAtTMs", "vAtTMagMs", "xAtTCm", "vMaxMs"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 15.0, unit: "cm", source: "either" },
      { name: "omegaRadS", value: 4.0, unit: "rad s⁻¹", source: "either" },
      { name: "phasePhiRad", value: 0.5236, unit: "rad", source: "either" },
      { name: "evalTimeS", value: 0.15, unit: "s", source: "stem" },
    ],
    stem: "A particle executes SHM according to $x = x_0 \\sin(\\omega t + \\phi)$ with $x_0 = 15.0\\text{ cm}$, $\\omega = 4.00\\text{ rad s}^{-1}$, and $\\phi = 0.524\\text{ rad}$. Using $v = \\omega x_0 \\cos(\\omega t + \\phi)$, what is the particle's velocity at $t = 0.150\\text{ s}$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noPhaseTrapVMs"),
        rationale: "Drops the phase angle ϕ and evaluates ωx₀ cos(ωt).",
      },
      {
        value: numVal(q, "vMaxMs"),
        rationale: "Reports maximum speed ωx₀ without multiplying by cos(ωt + ϕ).",
      },
      {
        value: 4.0 * 0.15 * Math.sin(4.0 * 0.15 + 0.5236),
        rationale: "Uses sin instead of cos in the velocity expression.",
      },
    ],
    buildWorked: (q) => {
      const v = numVal(q, "vAtTMs");
      return {
        worked: `With $x_0 = 0.150\\text{ m}$ and $\\omega t + \\phi = 4.00(0.150) + 0.5236 = 1.124\\text{ rad}$, $v = (4.00)(0.150)\\cos(1.124) = ${fmt3(v, "m s⁻¹")}$.`,
        markCriterion: `Applies $v = \\omega x_0 \\cos(\\omega t + \\phi)$ in radians to obtain $${fmt3(v, "m s⁻¹")}$.`,
      };
    },
  },
  {
    slug: "c1-c4",
    kind: "ib-c1-shm-phase-angle-graphs",
    subtopic: "C.1-HL",
    planTopicPhrase: "HL total mechanical energy of a simple harmonic oscillator",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "phase-angle-hl",
      amplitudeX0Cm: 10.0,
      omegaRadS: 6.0,
      phasePhiRad: 1.047,
      evalTimeS: 0.2,
      massKg: 0.4,
    },
    targetQuantityKey: "totalEnergyMJ",
    unit: "mJ",
    hiddenQuantities: ["totalEnergyMJ", "totalEnergyJ", "ekAtTMJ", "epAtTMJ"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 10.0, unit: "cm", source: "either" },
      { name: "omegaRadS", value: 6.0, unit: "rad s⁻¹", source: "either" },
      { name: "massKg", value: 0.4, unit: "kg", source: "stem" },
    ],
    stem: "A $0.400\\text{ kg}$ glider undergoes SHM described by $x = x_0 \\sin(\\omega t + \\phi)$ with amplitude $x_0 = 10.0\\text{ cm}$, angular frequency $\\omega = 6.00\\text{ rad s}^{-1}$, and phase angle $\\phi = 1.05\\text{ rad}$. What is the total mechanical energy $E_{\\text{T}}$ of the oscillation?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noHalfEnergyTrapMJ"),
        rationale: "Omits the factor of one-half in E_T = ½mω²x₀².",
      },
      {
        value: numVal(q, "totalEnergyMJ") / 6.0,
        rationale: "Uses ω rather than ω² in the energy equation.",
      },
      {
        value: numVal(q, "epAtTMJ"),
        rationale: "Evaluates instantaneous potential energy at one instant instead of constant total energy.",
      },
    ],
    buildWorked: (q) => {
      const et = numVal(q, "totalEnergyMJ");
      return {
        worked: `Total energy is independent of phase angle: $E_{\\text{T}} = \\frac{1}{2}m\\omega^2 x_0^2 = \\frac{1}{2}(0.400)(6.00)^2(0.100)^2 = 0.0720\\text{ J} = ${fmt3(et, "mJ")}$.`,
        markCriterion: `Applies $E_{\\text{T}} = \\frac{1}{2}m\\omega^2 x_0^2$ to obtain $${fmt3(et, "mJ")}$.`,
      };
    },
  },

  // ---- 6. ib-c2-wave-model-em-sound (4 SL quant MCQs) ----
  {
    slug: "c2-c1",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "wave speed determined from coupled y(x) and y(t) travelling wave graphs",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "transverse-particle",
      wavelengthCm: 24,
      periodMs: 15,
      amplitudeMm: 6,
      travelDirection: "right",
    },
    targetQuantityKey: "waveSpeedMs",
    unit: "m s⁻¹",
    hiddenQuantities: ["waveSpeedMs", "frequencyHz"],
    requiredGivens: [
      { name: "wavelengthCm", value: 24, unit: "cm", source: "either" },
      { name: "periodMs", value: 15, unit: "ms", source: "either" },
    ],
    stem: "The coupled $y(x)$ and $y(t)$ graphs of a transverse travelling wave show a wavelength $\\lambda = 24.0\\text{ cm}$ and period $T = 15.0\\text{ ms}$. What is the wave speed?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "cmMsTrapSpeedMs"),
        rationale: "Divides centimetres directly by milliseconds without converting to base SI units (m and s), losing a factor of ten.",
      },
      {
        value: numVal(q, "waveSpeedMs") * 0.5,
        rationale: "Mistakes half-wavelength for full wavelength.",
      },
      {
        value: numVal(q, "frequencyHz"),
        rationale: "Calculates frequency f = 1/T instead of wave speed v = λ/T.",
      },
    ],
    buildWorked: (q) => {
      const v = numVal(q, "waveSpeedMs");
      return {
        worked: `Converting to SI units: $\\lambda = 0.240\\text{ m}$ and $T = 0.0150\\text{ s}$, so $v = \\frac{\\lambda}{T} = \\frac{0.240}{0.0150} = ${fmt3(v, "m s⁻¹")}$.`,
        markCriterion: `Applies $v = \\lambda / T$ in SI units to obtain $${fmt3(v, "m s⁻¹")}$.`,
      };
    },
  },
  {
    slug: "c2-c2",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "distance between an adjacent compression and rarefaction in a sound wave",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "longitudinal-sound",
      frequencyHz: 850,
      soundSpeedMs: 340,
      amplitudeMm: 0.4,
    },
    targetQuantityKey: "compressionToRarefactionCm",
    unit: "cm",
    hiddenQuantities: ["compressionToRarefactionCm", "compressionToRarefactionM", "wavelengthCm", "wavelengthM"],
    requiredGivens: [
      { name: "frequencyHz", value: 850, unit: "Hz", source: "either" },
      { name: "soundSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A tuning fork produces a longitudinal sound wave of frequency $850\\text{ Hz}$ travelling through air at $340\\text{ m s}^{-1}$. What is the distance between the centre of a compression and the centre of the immediately adjacent rarefaction?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "wavelengthCm"),
        rationale: "Calculates the full wavelength (compression to next compression) instead of half a wavelength.",
      },
      {
        value: numVal(q, "wavelengthCm") / 4,
        rationale: "Uses a quarter-wavelength instead of λ/2 between adjacent compression and rarefaction.",
      },
      {
        value: numVal(q, "wavelengthCm") * 2,
        rationale: "Doubles the wavelength rather than halving it.",
      },
    ],
    buildWorked: (q) => {
      const lam = numVal(q, "wavelengthCm");
      const dist = numVal(q, "compressionToRarefactionCm");
      return {
        worked: `$\\lambda = \\frac{v}{f} = \\frac{340}{850} = 0.400\\text{ m} = ${fmt3(lam, "cm")}$. Compression to adjacent rarefaction is $\\frac{\\lambda}{2} = ${fmt3(dist, "cm")}$.`,
        markCriterion: `Finds $\\lambda = ${fmt3(lam, "cm")}$ and halves it to obtain $${fmt3(dist, "cm")}$.`,
      };
    },
  },
  {
    slug: "c2-c3",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "frequency of an infrared electromagnetic wave in vacuum",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "em-spectrum",
      emBand: "infrared",
      emWavelengthMantissa: 1.5,
      emWavelengthExp: -5,
    },
    targetQuantityKey: "emFrequencyHz",
    unit: "Hz",
    hiddenQuantities: ["emFrequencyHz", "emPeriodS"],
    requiredGivens: [
      { name: "emWavelengthM", value: 1.5e-5, unit: "m", source: "either" },
    ],
    stem: "A thermal imaging camera detects infrared electromagnetic radiation of wavelength $\\lambda = 1.50 \\times 10^{-5}\\text{ m}$ in vacuum ($c = 3.00 \\times 10^8\\text{ m s}^{-1}$). What is the frequency of this radiation?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "emFrequencyHz") * 0.1,
        rationale: "Makes a single power-of-ten exponent error when dividing 10⁸ by 10⁻⁵.",
      },
      {
        value: numVal(q, "emFrequencyHz") * 10,
        rationale: "Overestimates the power of ten by one order of magnitude.",
      },
      {
        value: 3.0e8 * 1.5e-5,
        rationale: "Multiplies c by λ instead of dividing c by λ.",
      },
    ],
    buildWorked: (q) => {
      const f = numVal(q, "emFrequencyHz");
      return {
        worked: `Using $c = f\\lambda$, $f = \\frac{3.00 \\times 10^8}{1.50 \\times 10^{-5}} = ${fmt3(f, "Hz")}$.`,
        markCriterion: `Applies $f = c/\\lambda = ${fmt3(f, "Hz")}$.`,
      };
    },
  },
  {
    slug: "c2-c4",
    kind: "ib-c2-wave-model-em-sound",
    subtopic: "C.2-SL",
    planTopicPhrase: "wavelength of an underwater sonar pulse travelling at higher speed",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c2-wave-model-em-sound",
      mode: "longitudinal-sound",
      frequencyHz: 1200,
      soundSpeedMs: 1480,
      amplitudeMm: 0.2,
    },
    targetQuantityKey: "wavelengthM",
    unit: "m",
    hiddenQuantities: ["wavelengthM", "wavelengthCm", "compressionToRarefactionM"],
    requiredGivens: [
      { name: "frequencyHz", value: 1200, unit: "Hz", source: "either" },
      { name: "soundSpeedMs", value: 1480, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A marine sonar transducer emits a longitudinal sound wave of frequency $1200\\text{ Hz}$ into seawater where the speed of sound is $1480\\text{ m s}^{-1}$. What is the wavelength of this sound wave in seawater?",
    buildDistractors: (q) => [
      {
        value: 1200 / 1480,
        rationale: "Inverts the wave equation and calculates f / v instead of v / f.",
      },
      {
        value: 340 / 1200,
        rationale: "Substitutes the speed of sound in air (340 m s⁻¹) instead of the given speed in seawater.",
      },
      {
        value: numVal(q, "compressionToRarefactionM"),
        rationale: "Computes half the wavelength rather than the full wavelength.",
      },
    ],
    buildWorked: (q) => {
      const lam = numVal(q, "wavelengthM");
      return {
        worked: `$\\lambda = \\frac{v}{f} = \\frac{1480}{1200} = ${fmt3(lam, "m")}$.`,
        markCriterion: `Applies $\\lambda = v/f = ${fmt3(lam, "m")}$.`,
      };
    },
  },

  // ---- 7. ib-c3-wavefronts-diffraction-multislit (1 SL + 3 HL quant MCQs) ----
  {
    slug: "c3-c1",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-SL",
    planTopicPhrase: "SL refracted wavelength across an air-glass optical boundary",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "wavefront-refract-diffract",
      subCase: "refraction",
      n1: 1.0,
      n2: 1.6,
      theta1Deg: 40,
      lambda1Nm: 640,
      apertureRatio: 1.2,
    },
    targetQuantityKey: "lambda2Nm",
    unit: "nm",
    hiddenQuantities: ["lambda2Nm", "theta2Deg", "speedRatioV2OverV1"],
    requiredGivens: [
      { name: "n1", value: 1.0, source: "either" },
      { name: "n2", value: 1.6, source: "either" },
      { name: "lambda1Nm", value: 640, unit: "nm", source: "either" },
    ],
    stem: "Monochromatic red light of wavelength $640\\text{ nm}$ in air ($n_1 = 1.00$) refracts into flint glass of refractive index $n_2 = 1.60$ as illustrated by the wavefronts. What is the wavelength of the light inside the glass?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "invertedLambdaTrapNm"),
        rationale: "Multiplies wavelength by n₂/n₁ instead of dividing by refractive index ratio.",
      },
      {
        value: 640,
        rationale: "Assumes wavelength remains unchanged upon entering a denser optical medium.",
      },
      {
        value: 640 * Math.sin((40 * Math.PI) / 180),
        rationale: "Multiplies wavelength by sin θ₁ instead of applying n₁/n₂ = λ₂/λ₁.",
      },
    ],
    buildWorked: (q) => {
      const l2 = numVal(q, "lambda2Nm");
      return {
        worked: `Since frequency is constant across the boundary, $\\frac{\\lambda_2}{\\lambda_1} = \\frac{n_1}{n_2} \\Rightarrow \\lambda_2 = 640 \\times \\frac{1.00}{1.60} = ${fmt3(l2, "nm")}$.`,
        markCriterion: `Applies $\\lambda_2 = \\lambda_1 (n_1/n_2) = ${fmt3(l2, "nm")}$.`,
      };
    },
  },
  {
    slug: "c3-c2",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-HL",
    planTopicPhrase: "HL multiple-slit principal maximum intensity scaling with N squared",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "multislit-hl",
      numSlitsN: 4,
      wavelengthNm: 580,
      slitSepUm: 120,
      slitWidthUm: 24,
      screenDistM: 2.0,
    },
    targetQuantityKey: "peakIntensityRatio",
    hiddenQuantities: ["peakIntensityRatio", "fringeSpacingMm"],
    requiredGivens: [
      { name: "numSlitsN", value: 4, source: "either" },
    ],
    stem: "Coherent monochromatic light illuminates $N = 4$ identical parallel slits, each individually producing intensity $I_1$ at the centre of a distant screen. What is the ratio $I_{\\max} / I_1$ of the central principal maximum intensity to the single-slit intensity?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "linearIntensityTrap"),
        rationale: "Assumes peak intensity scales linearly as N instead of quadratically as N².",
      },
      {
        value: 8,
        rationale: "Uses 2N rather than N² for coherent amplitude superposition.",
      },
      {
        value: 64,
        rationale: "Cubes N instead of squaring the summed amplitude NA.",
      },
    ],
    buildWorked: (q) => {
      const ratio = numVal(q, "peakIntensityRatio");
      return {
        worked: `At the central principal maximum all $4$ waves arrive in phase, so amplitude is $4A_1$ and intensity $I_{\\max} = N^2 I_1 = 4^2 I_1 = ${fmt3(ratio)} I_1$.`,
        markCriterion: `Applies $I_{\\max}/I_1 = N^2 = ${fmt3(ratio)}$.`,
      };
    },
  },
  {
    slug: "c3-c3",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-HL",
    planTopicPhrase: "HL first single-slit diffraction minimum angle using θ = λ/b",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "multislit-hl",
      numSlitsN: 3,
      wavelengthNm: 600,
      slitSepUm: 150,
      slitWidthUm: 25,
      screenDistM: 2.0,
    },
    targetQuantityKey: "singleSlitMinMrad",
    unit: "mrad",
    hiddenQuantities: ["singleSlitMinMrad", "singleSlitMinRad", "centralMaxWidthMm"],
    requiredGivens: [
      { name: "wavelengthNm", value: 600, unit: "nm", source: "either" },
      { name: "slitWidthUm", value: 25, unit: "μm", source: "either" },
    ],
    stem: "Light of wavelength $\\lambda = 600\\text{ nm}$ passes normally through a $3$-slit mask whose slit separation is $d = 150\\text{ }\\mu\\text{m}$ and individual slit width is $b = 25.0\\text{ }\\mu\\text{m}$. Using the IB single-slit diffraction relation $\\theta = \\lambda / b$, at what angle does the first minimum of the modulating single-slit envelope occur?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "useDForSingleSlitTrapMrad"),
        rationale: "Substitutes slit separation d = 150 μm instead of individual slit width b = 25.0 μm.",
      },
      {
        value: numVal(q, "singleSlitMinMrad") * 2,
        rationale: "Computes full angular width 2λ/b of the central envelope rather than the first minimum angle λ/b.",
      },
      {
        value: numVal(q, "singleSlitMinMrad") * 0.5,
        rationale: "Applies an incorrect factor of one-half to θ = λ/b.",
      },
    ],
    buildWorked: (q) => {
      const mrad = numVal(q, "singleSlitMinMrad");
      return {
        worked: `$\\theta = \\frac{\\lambda}{b} = \\frac{600 \\times 10^{-9}}{25.0 \\times 10^{-6}} = 2.40 \\times 10^{-2}\\text{ rad} = ${fmt3(mrad, "mrad")}$.`,
        markCriterion: `Applies $\\theta = \\lambda / b$ with $b = 25.0\\text{ }\\mu\\text{m}$ to obtain $${fmt3(mrad, "mrad")}$.`,
      };
    },
  },
  {
    slug: "c3-c4",
    kind: "ib-c3-wavefronts-diffraction-multislit",
    subtopic: "C.3-HL",
    planTopicPhrase: "HL spacing between adjacent principal maxima using s = λD/d",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "multislit-hl",
      numSlitsN: 5,
      wavelengthNm: 540,
      slitSepUm: 180,
      slitWidthUm: 30,
      screenDistM: 2.5,
    },
    targetQuantityKey: "fringeSpacingMm",
    unit: "mm",
    hiddenQuantities: ["fringeSpacingMm", "singleSlitMinMrad", "centralMaxWidthMm"],
    requiredGivens: [
      { name: "wavelengthNm", value: 540, unit: "nm", source: "either" },
      { name: "slitSepUm", value: 180, unit: "μm", source: "either" },
      { name: "screenDistM", value: 2.5, unit: "m", source: "either" },
    ],
    stem: "Green laser light of wavelength $\\lambda = 540\\text{ nm}$ illuminates $5$ parallel slits spaced by $d = 180\\text{ }\\mu\\text{m}$ (each of width $b = 30.0\\text{ }\\mu\\text{m}$), forming an interference pattern on a screen $D = 2.50\\text{ m}$ away. What is the spacing $s$ between adjacent principal maxima near the centre of the screen?",
    buildDistractors: (q) => [
      {
        value: ((540e-9 * 2.5) / 30e-6) * 1000,
        rationale: "Uses individual slit width b instead of slit separation d in s = λD/d.",
      },
      {
        value: numVal(q, "fringeSpacingMm") / 5,
        rationale: "Divides fringe spacing by the number of slits N = 5, confusing fringe width with fringe separation.",
      },
      {
        value: numVal(q, "fringeSpacingMm") * 0.5,
        rationale: "Introduces an extraneous factor of one-half.",
      },
    ],
    buildWorked: (q) => {
      const s = numVal(q, "fringeSpacingMm");
      return {
        worked: `Principal maxima occur at the same positions as double-slit fringes: $s = \\frac{\\lambda D}{d} = \\frac{(540 \\times 10^{-9})(2.50)}{180 \\times 10^{-6}} = ${fmt3(s, "mm")}$.`,
        markCriterion: `Applies $s = \\lambda D / d$ independent of $N$ to obtain $${fmt3(s, "mm")}$.`,
      };
    },
  },

  // ---- 8. ib-c4-boundary-pipes-resonance-apps (4 SL quant MCQs) ----
  {
    slug: "c4-c1",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "third harmonic frequency on a string with one fixed and one free end",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-fixed-free",
      lengthM: 1.2,
      waveSpeedMs: 144,
      harmonicN: 3,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "harmonicFreqHz",
    unit: "Hz",
    hiddenQuantities: ["harmonicFreqHz", "firstHarmonicFreqHz", "harmonicWavelengthM"],
    requiredGivens: [
      { name: "lengthM", value: 1.2, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 144, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A uniform string of length $L = 1.20\\text{ m}$ carries transverse waves at speed $144\\text{ m s}^{-1}$ with one end clamped fixed and the other end attached to a light frictionless sliding ring (free boundary). What is the frequency of the third harmonic ($n = 3$)?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "wrongFactorTrapFreqHz"),
        rationale: "Applies the fixed–fixed formula nv/(2L) instead of the fixed–free formula nv/(4L).",
      },
      {
        value: numVal(q, "firstHarmonicFreqHz"),
        rationale: "Calculates the first harmonic frequency instead of the third harmonic frequency.",
      },
      {
        value: numVal(q, "evenNextHarmonicTrapFreqHz"),
        rationale: "Uses n = 4 instead of n = 3 in nv/(4L).",
      },
    ],
    buildWorked: (q) => {
      const f = numVal(q, "harmonicFreqHz");
      return {
        worked: `For one fixed and one free end, $\\lambda_n = \\frac{4L}{n}$ for odd $n$. At $n = 3$, $\\lambda_3 = \\frac{4(1.20)}{3} = 1.60\\text{ m}$, so $f_3 = \\frac{144}{1.60} = ${fmt3(f, "Hz")}$.`,
        markCriterion: `Uses $f_3 = 3v/(4L) = ${fmt3(f, "Hz")}$.`,
      };
    },
  },
  {
    slug: "c4-c2",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "second harmonic frequency on a string with two free ends",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-free-free",
      lengthM: 0.8,
      waveSpeedMs: 128,
      harmonicN: 2,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "harmonicFreqHz",
    unit: "Hz",
    hiddenQuantities: ["harmonicFreqHz", "firstHarmonicFreqHz", "harmonicWavelengthM"],
    requiredGivens: [
      { name: "lengthM", value: 0.8, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 128, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A stretched string of length $0.800\\text{ m}$ has both ends fitted to frictionless rings that oscillate freely (two free boundaries, displacement antinodes at both ends). If wave speed is $128\\text{ m s}^{-1}$, what is the frequency of the second harmonic?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "firstHarmonicFreqHz"),
        rationale: "Computes the first harmonic frequency v/(2L) instead of the second harmonic 2v/(2L).",
      },
      {
        value: numVal(q, "wrongFactorTrapFreqHz"),
        rationale: "Uses the asymmetric denominator 4L instead of the symmetric antinode–antinode denominator 2L.",
      },
      {
        value: numVal(q, "nextAllowedFreqHz"),
        rationale: "Computes the third harmonic frequency instead of the second harmonic.",
      },
    ],
    buildWorked: (q) => {
      const f = numVal(q, "harmonicFreqHz");
      return {
        worked: `With displacement antinodes at both ends, $L = n\\frac{\\lambda_n}{2}$. For the second harmonic ($n = 2$), $\\lambda_2 = L = 0.800\\text{ m}$ and $f_2 = \\frac{128}{0.800} = ${fmt3(f, "Hz")}$.`,
        markCriterion: `Applies antinode–antinode condition $\\lambda_2 = L$ to obtain $f_2 = ${fmt3(f, "Hz")}$.`,
      };
    },
  },
  {
    slug: "c4-c3",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "third harmonic frequency inside a pipe closed at both ends",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-closed-closed",
      lengthM: 1.2,
      waveSpeedMs: 342,
      harmonicN: 3,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "harmonicFreqHz",
    unit: "Hz",
    hiddenQuantities: ["harmonicFreqHz", "firstHarmonicFreqHz", "harmonicWavelengthM"],
    requiredGivens: [
      { name: "lengthM", value: 1.2, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 342, unit: "m s⁻¹", source: "either" },
    ],
    stem: "An air-filled acoustic cavity of length $1.20\\text{ m}$ is sealed rigidly at both ends (two closed ends, speed of sound $342\\text{ m s}^{-1}$). What is the frequency of the third harmonic standing wave inside this pipe?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "wrongFactorTrapFreqHz"),
        rationale: "Uses the closed–open pipe formula 3v/(4L) instead of the two-closed pipe formula 3v/(2L).",
      },
      {
        value: numVal(q, "firstHarmonicFreqHz"),
        rationale: "Calculates the first harmonic frequency instead of the third harmonic.",
      },
      {
        value: (2 * 342) / (2 * 1.2),
        rationale: "Computes the second harmonic instead of the third harmonic.",
      },
    ],
    buildWorked: (q) => {
      const f = numVal(q, "harmonicFreqHz");
      return {
        worked: `Two closed ends impose displacement nodes at both ends, so $f_n = \\frac{nv}{2L}$. Thus $f_3 = \\frac{3 \\times 342}{2 \\times 1.20} = ${fmt3(f, "Hz")}$.`,
        markCriterion: `Applies $f_3 = 3v/(2L) = ${fmt3(f, "Hz")}$ for a two-closed pipe.`,
      };
    },
  },
  {
    slug: "c4-c4",
    kind: "ib-c4-boundary-pipes-resonance-apps",
    subtopic: "C.4-SL",
    planTopicPhrase: "next allowed harmonic frequency in a pipe closed at one end and open at the other",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-closed-open",
      lengthM: 0.68,
      waveSpeedMs: 340,
      harmonicN: 1,
      resonanceContext: "useful-application",
    },
    targetQuantityKey: "nextAllowedFreqHz",
    unit: "Hz",
    hiddenQuantities: ["nextAllowedFreqHz", "firstHarmonicFreqHz", "harmonicFreqHz"],
    requiredGivens: [
      { name: "lengthM", value: 0.68, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A cylindrical pipe of length $0.680\\text{ m}$ is closed at one end and open at the other (speed of sound $340\\text{ m s}^{-1}$, neglecting end effects). What is the next resonant frequency immediately above the first harmonic?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "evenNextHarmonicTrapFreqHz"),
        rationale: "Assumes the second harmonic (2f₁) is allowed in a closed–open pipe; only odd harmonics exist.",
      },
      {
        value: numVal(q, "firstHarmonicFreqHz"),
        rationale: "Calculates the first harmonic frequency f₁ rather than the next allowed harmonic (third harmonic 3f₁).",
      },
      {
        value: (5 * 340) / (4 * 0.68),
        rationale: "Skips ahead to the fifth harmonic instead of the third harmonic.",
      },
    ],
    buildWorked: (q) => {
      const f1 = numVal(q, "firstHarmonicFreqHz");
      const f3 = numVal(q, "nextAllowedFreqHz");
      return {
        worked: `First harmonic $f_1 = \\frac{v}{4L} = \\frac{340}{4(0.680)} = ${fmt3(f1, "Hz")}$. Because only odd harmonics form in a closed–open pipe, the next allowed mode is the third harmonic: $f_3 = 3f_1 = ${fmt3(f3, "Hz")}$.`,
        markCriterion: `Identifies third harmonic $f_3 = 3v/(4L) = ${fmt3(f3, "Hz")}$.`,
      };
    },
  },

  // ---- 9. ib-d1-kepler-drag-launch-energetics (2 SL + 2 HL quant MCQs) ----
  {
    slug: "d1-c1",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-SL",
    planTopicPhrase: "SL Kepler third law orbital period scaling with radius cubed",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "kepler-field-sl",
      radius1Au: 1.0,
      radius2Au: 4.0,
      period1Yr: 1.0,
      eccentricity: 0.3,
    },
    targetQuantityKey: "period2Yr",
    unit: "yr",
    hiddenQuantities: ["period2Yr", "perihelionToAphelionSpeedRatio"],
    requiredGivens: [
      { name: "radius1Au", value: 1.0, unit: "AU", source: "stem" },
      { name: "radius2Au", value: 4.0, unit: "AU", source: "stem" },
      { name: "period1Yr", value: 1.0, unit: "yr", source: "stem" },
    ],
    stem: "Planet P orbits a star in a circular orbit of radius $1.00\\text{ AU}$ with orbital period $1.00\\text{ yr}$. A second planet Q orbits the same star at orbital radius $4.00\\text{ AU}$. Using Kepler's third law, what is the orbital period of planet Q?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "linearTrapT2Yr"),
        rationale: "Assumes period scales linearly with radius instead of r^(3/2).",
      },
      {
        value: numVal(q, "squareTrapT2Yr"),
        rationale: "Applies T ∝ r² instead of T² ∝ r³.",
      },
      {
        value: numVal(q, "twoThirdsTrapT2Yr"),
        rationale: "Inverts the exponent and computes (r₂/r₁)^(2/3) instead of (r₂/r₁)^(3/2).",
      },
    ],
    buildWorked: (q) => {
      const t2 = numVal(q, "period2Yr");
      return {
        worked: `By Kepler's third law, $\\left(\\frac{T_2}{T_1}\\right)^2 = \\left(\\frac{r_2}{r_1}\\right)^3 = 4.00^3 = 64.0 \\Rightarrow T_2 = 1.00 \\times \\sqrt{64.0} = ${fmt3(t2, "yr")}$.`,
        markCriterion: `Applies $T_2 = T_1 (r_2/r_1)^{3/2} = ${fmt3(t2, "yr")}$.`,
      };
    },
  },
  {
    slug: "d1-c2",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-SL",
    planTopicPhrase: "SL Kepler second law speed ratio between perihelion and aphelion",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "kepler-field-sl",
      radius1Au: 0.6,
      radius2Au: 1.8,
      period1Yr: 0.5,
      eccentricity: 0.5,
    },
    targetQuantityKey: "perihelionToAphelionSpeedRatio",
    hiddenQuantities: ["perihelionToAphelionSpeedRatio", "period2Yr"],
    requiredGivens: [
      { name: "radius1Au", value: 0.6, unit: "AU", source: "stem" },
      { name: "radius2Au", value: 1.8, unit: "AU", source: "stem" },
    ],
    stem: "An asteroid follows an elliptical orbit around the Sun with perihelion distance $r_{\\text{p}} = 0.600\\text{ AU}$ and aphelion distance $r_{\\text{a}} = 1.80\\text{ AU}$. Using Kepler's second law of equal areas in equal times, what is the ratio $v_{\\text{p}} / v_{\\text{a}}$ of its speed at perihelion to its speed at aphelion?",
    buildDistractors: (q) => [
      {
        value: 1 / numVal(q, "perihelionToAphelionSpeedRatio"),
        rationale: "Inverts the ratio, claiming the asteroid moves slower at perihelion than at aphelion.",
      },
      {
        value: numVal(q, "perihelionToAphelionSpeedRatio") ** 2,
        rationale: "Squares the radius ratio instead of equating r_p v_p = r_a v_a.",
      },
      {
        value: Math.sqrt(numVal(q, "perihelionToAphelionSpeedRatio")),
        rationale: "Applies circular orbital scaling √(r_a/r_p) rather than equal-area angular momentum conservation r_p v_p = r_a v_a.",
      },
    ],
    buildWorked: (q) => {
      const ratio = numVal(q, "perihelionToAphelionSpeedRatio");
      return {
        worked: `Equal areas in small time $\\Delta t$ give $\\frac{1}{2}r_{\\text{p}}(v_{\\text{p}}\\Delta t) = \\frac{1}{2}r_{\\text{a}}(v_{\\text{a}}\\Delta t)$, so $\\frac{v_{\\text{p}}}{v_{\\text{a}}} = \\frac{r_{\\text{a}}}{r_{\\text{p}}} = \\frac{1.80}{0.600} = ${fmt3(ratio)}$.`,
        markCriterion: `Applies $v_{\\text{p}}/v_{\\text{a}} = r_{\\text{a}}/r_{\\text{p}} = ${fmt3(ratio)}$.`,
      };
    },
  },
  {
    slug: "d1-c3",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-HL",
    planTopicPhrase: "HL minimum launch energy from rest on a non-rotating planet into circular orbit",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "launch-energetics-hl",
      planetMass1e24Kg: 5.97,
      planetRadiusKm: 6370,
      orbitAltitudeKm: 630,
      satelliteMassKg: 500,
    },
    targetQuantityKey: "minLaunchEnergyGJ",
    unit: "GJ",
    hiddenQuantities: ["minLaunchEnergyGJ", "eSurfaceGJ", "eOrbitGJ", "orbitalSpeedMs"],
    requiredGivens: [
      { name: "planetMassKg", value: 5.97e24, unit: "kg", source: "either" },
      { name: "planetRadiusKm", value: 6370, unit: "km", source: "either" },
      { name: "orbitAltitudeKm", value: 630, unit: "km", source: "either" },
      { name: "satelliteMassKg", value: 500, unit: "kg", source: "either" },
    ],
    stem: "A $500\\text{ kg}$ satellite is launched from rest on the surface of a non-rotating planet of mass $M = 5.97 \\times 10^{24}\\text{ kg}$ and radius $R = 6370\\text{ km}$ into a circular orbit at altitude $h = 630\\text{ km}$ ($G = 6.67 \\times 10^{-11}\\text{ N m}^2\\text{ kg}^{-2}$). What is the minimum energy required to place the satellite into this orbit?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "peOnlyTrapGJ"),
        rationale: "Computes only the gain in gravitational potential energy GMm(1/R − 1/r) and forgets orbital kinetic energy.",
      },
      {
        value: numVal(q, "keOnlyTrapGJ"),
        rationale: "Computes only the orbital kinetic energy GMm/(2r) and omits the work done climbing from R to r.",
      },
      {
        value: numVal(q, "fullEscapeTrapGJ"),
        rationale: "Computes the full surface escape energy GMm/R rather than the bound circular orbit launch energy.",
      },
    ],
    buildWorked: (q) => {
      const eSurf = numVal(q, "eSurfaceGJ");
      const eOrb = numVal(q, "eOrbitGJ");
      const dE = numVal(q, "minLaunchEnergyGJ");
      return {
        worked: `Surface energy $E_{\\text{s}} = -\\frac{GMm}{R} = ${fmt3(eSurf, "GJ")}$. Circular orbit ($r = 7000\\text{ km}$) total energy $E_{\\text{o}} = -\\frac{GMm}{2r} = ${fmt3(eOrb, "GJ")}$. Minimum energy $\\Delta E = E_{\\text{o}} - E_{\\text{s}} = ${fmt3(dE, "GJ")}$.`,
        markCriterion: `Applies $\\Delta E = GMm\\left(\\frac{1}{R} - \\frac{1}{2r}\\right) = ${fmt3(dE, "GJ")}$.`,
      };
    },
  },
  {
    slug: "d1-c4",
    kind: "ib-d1-kepler-drag-launch-energetics",
    subtopic: "D.1-HL",
    planTopicPhrase: "HL thermal energy dissipated during satellite orbital decay under drag",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "satellite-drag-hl",
      planetMass1e24Kg: 5.97,
      initialRadiusKm: 7000,
      finalRadiusKm: 6600,
      satelliteMassKg: 800,
    },
    targetQuantityKey: "thermalDissipatedGJ",
    unit: "GJ",
    hiddenQuantities: ["thermalDissipatedGJ", "eTot1GJ", "eTot2GJ", "keGainGJ", "peDropMagGJ"],
    requiredGivens: [
      { name: "planetMassKg", value: 5.97e24, unit: "kg", source: "stem" },
      { name: "initialRadiusKm", value: 7000, unit: "km", source: "either" },
      { name: "finalRadiusKm", value: 6600, unit: "km", source: "either" },
      { name: "satelliteMassKg", value: 800, unit: "kg", source: "either" },
    ],
    stem: "Atmospheric viscous drag causes an $800\\text{ kg}$ Earth satellite ($M = 5.97 \\times 10^{24}\\text{ kg}$) to spiral slowly from a circular orbit of radius $r_1 = 7000\\text{ km}$ down to a circular orbit of radius $r_2 = 6600\\text{ km}$. How much mechanical energy is dissipated as thermal energy during this decay?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "doubleLossTrapGJ"),
        rationale: "Calculates the full drop in gravitational potential energy |ΔE_p| without accounting for the half that converts into increased orbital kinetic energy.",
      },
      {
        value: numVal(q, "halfLossTrapGJ"),
        rationale: "Applies an extraneous factor of one-half to |ΔE_tot|.",
      },
      {
        value: Math.abs(numVal(q, "eTot2GJ")),
        rationale: "Reports the magnitude of final total energy rather than the change between orbits.",
      },
    ],
    buildWorked: (q) => {
      const loss = numVal(q, "thermalDissipatedGJ");
      return {
        worked: `Thermal energy dissipated equals the decrease in total mechanical energy: $Q = E_{\\text{tot},1} - E_{\\text{tot},2} = \\frac{GMm}{2}\\left(\\frac{1}{r_2} - \\frac{1}{r_1}\\right) = ${fmt3(loss, "GJ")}$.`,
        markCriterion: `Computes $\\frac{GMm}{2}(r_2^{-1} - r_1^{-1}) = ${fmt3(loss, "GJ")}$.`,
      };
    },
  },

  // ---- 10. ib-d4-induction-coil-entry-freq-self (4 HL quant MCQs) ----
  {
    slug: "d4-c1",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL induced emf as a rectangular multi-turn coil enters a uniform B-field",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "coil-entry-exit",
      turnsN: 25,
      fieldBT: 0.4,
      coilWidthCm: 12,
      coilLengthCm: 10,
      regionWidthCm: 28,
      speedMs: 1.5,
      coilResistanceOhm: 5.0,
    },
    targetQuantityKey: "entryEmfV",
    unit: "V",
    hiddenQuantities: ["entryEmfV", "entryEmfMV", "brakingForceMN"],
    requiredGivens: [
      { name: "turnsN", value: 25, source: "either" },
      { name: "fieldBT", value: 0.4, unit: "T", source: "either" },
      { name: "coilWidthCm", value: 12, unit: "cm", source: "either" },
      { name: "speedMs", value: 1.5, unit: "m s⁻¹", source: "either" },
    ],
    stem: "A rectangular coil of $N = 25$ turns and vertical edge width $w = 12.0\\text{ cm}$ moves perpendicularly at constant speed $v = 1.50\\text{ m s}^{-1}$ into a uniform $0.400\\text{ T}$ magnetic field directed into the page. What is the magnitude of the induced emf while the leading edge is inside the field and the trailing edge is outside?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noTurnsTrapEmfV"),
        rationale: "Omits the factor N = 25 turns from Faraday's law ε = N B v w.",
      },
      {
        value: numVal(q, "cmTrapEmfV"),
        rationale: "Substitutes coil width in centimetres (12 cm) without converting to metres.",
      },
      {
        value: numVal(q, "entryEmfV") * (10 / 12),
        rationale: "Uses the coil length parallel to motion instead of the side width perpendicular to motion.",
      },
    ],
    buildWorked: (q) => {
      const eps = numVal(q, "entryEmfV");
      return {
        worked: `Rate of flux linkage change while entering is $|\\varepsilon| = N\\frac{\\Delta \\Phi}{\\Delta t} = NBwv = 25(0.400)(0.120)(1.50) = ${fmt3(eps, "V")}$.`,
        markCriterion: `Applies $\\varepsilon = NBwv = ${fmt3(eps, "V")}$.`,
      };
    },
  },
  {
    slug: "d4-c2",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL magnetic braking force opposing a closed coil entering a B-field",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "coil-entry-exit",
      turnsN: 24,
      fieldBT: 0.45,
      coilWidthCm: 10,
      coilLengthCm: 12,
      regionWidthCm: 30,
      speedMs: 2.5,
      coilResistanceOhm: 3.6,
    },
    targetQuantityKey: "brakingForceN",
    unit: "N",
    hiddenQuantities: ["brakingForceN", "brakingForceMN", "entryEmfV", "inducedCurrentA"],
    requiredGivens: [
      { name: "turnsN", value: 24, source: "either" },
      { name: "fieldBT", value: 0.45, unit: "T", source: "either" },
      { name: "coilWidthCm", value: 10, unit: "cm", source: "either" },
      { name: "speedMs", value: 2.5, unit: "m s⁻¹", source: "either" },
      { name: "coilResistanceOhm", value: 3.6, unit: "Ω", source: "either" },
    ],
    stem: "A closed $24$-turn rectangular coil of vertical width $10.0\\text{ cm}$ and total resistance $3.60\\text{ }\\Omega$ is pulled at constant speed $2.50\\text{ m s}^{-1}$ into a uniform $0.450\\text{ T}$ magnetic field. What constant external pulling force is required to overcome the opposing magnetic braking force during entry?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "brakingForceN") / 24,
        rationale: "Forgets the factor N turns when applying F = N B I w to the leading side.",
      },
      {
        value: numVal(q, "entryEmfV"),
        rationale: "Reports the induced emf in volts rather than the magnetic braking force in newtons.",
      },
      {
        value: numVal(q, "powerDissipatedW"),
        rationale: "Computes electrical power dissipated P = Fv in watts instead of force F in newtons.",
      },
    ],
    buildWorked: (q) => {
      const eps = numVal(q, "entryEmfV");
      const cur = numVal(q, "inducedCurrentA");
      const f = numVal(q, "brakingForceN");
      return {
        worked: `$\\varepsilon = NBwv = 24(0.450)(0.100)(2.50) = ${fmt3(eps, "V")}$, current $I = \\varepsilon/R = ${fmt3(cur, "A")}$, opposing force $F = NBIw = 24(0.450)(${fmt3(cur)})(0.100) = ${fmt3(f, "N")}$.`,
        markCriterion: `Finds $\\varepsilon = ${fmt3(eps, "V")}$, $I = ${fmt3(cur, "A")}$, and braking force $F = ${fmt3(f, "N")}$.`,
      };
    },
  },
  {
    slug: "d4-c3",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL peak induced emf of a rotating coil when rotation frequency doubles",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "rotating-2f",
      turnsN: 100,
      fieldBT: 0.2,
      areaCm2: 50,
      baseFreqHz: 25,
      freqFactor: 2,
    },
    targetQuantityKey: "peakEmf2V",
    unit: "V",
    hiddenQuantities: ["peakEmf2V", "peakEmf1V", "period2Ms"],
    requiredGivens: [
      { name: "turnsN", value: 100, source: "either" },
      { name: "fieldBT", value: 0.2, unit: "T", source: "either" },
      { name: "areaCm2", value: 50, unit: "cm²", source: "either" },
      { name: "baseFreqHz", value: 25, unit: "Hz", source: "either" },
    ],
    stem: "A generator coil of $100$ turns and cross-sectional area $50.0\\text{ cm}^2$ rotates uniformly in a $0.200\\text{ T}$ magnetic field initially at $f = 25.0\\text{ Hz}$. If its rotation frequency is doubled to $2f$, what is the new peak induced emf?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "unchangedAmpTrapEmf2V"),
        rationale: "Calculates the baseline peak emf at 25.0 Hz instead of doubling it for 2f = 50.0 Hz.",
      },
      {
        value: numVal(q, "quadScaleTrapEmf2V"),
        rationale: "Scales peak emf by 2² = 4 instead of linearly by 2.",
      },
      {
        value: numVal(q, "noTwoPiTrapEmf1V") * 2,
        rationale: "Substitutes frequency f directly in place of angular velocity ω = 2πf.",
      },
    ],
    buildWorked: (q) => {
      const e2 = numVal(q, "peakEmf2V");
      return {
        worked: `With $A = 50.0 \\times 10^{-4}\\text{ m}^2$ and $f_2 = 50.0\\text{ Hz}$, $\\varepsilon_0 = NBA(2\\pi f_2) = 100(0.200)(5.00 \\times 10^{-3})(2\\pi \\times 50.0) = ${fmt3(e2, "V")}$.`,
        markCriterion: `Applies $\\varepsilon_0 = NBA(2\\pi f_2)$ with doubled frequency to obtain $${fmt3(e2, "V")}$.`,
      };
    },
  },
  {
    slug: "d4-c4",
    kind: "ib-d4-induction-coil-entry-freq-self",
    subtopic: "D.4-HL",
    planTopicPhrase: "HL maximum rate of change of magnetic flux through a coil beneath an oscillating magnet",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "oscillating-magnet-self",
      oscFreqHz: 2.5,
      peakEmfMV: 180,
      turnsN: 450,
      circuitClosed: false,
    },
    targetQuantityKey: "maxFluxRateUWbS",
    unit: "μWb s⁻¹",
    hiddenQuantities: ["maxFluxRateUWbS", "maxFluxRateWbS"],
    requiredGivens: [
      { name: "peakEmfMV", value: 180, unit: "mV", source: "either" },
      { name: "turnsN", value: 450, source: "either" },
    ],
    stem: "A bar magnet oscillates vertically on a spring above an open $450$-turn conducting coil, producing a peak induced emf of $180\\text{ mV}$. What is the maximum rate of change of magnetic flux $|\\Delta \\Phi / \\Delta t|$ through a single turn of the coil?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noMilliTrapUWbS"),
        rationale: "Fails to convert 180 mV to volts before dividing by N.",
      },
      {
        value: numVal(q, "maxFluxRateUWbS") * 2.5,
        rationale: "Multiplies erroneously by the oscillation frequency 2.5 Hz.",
      },
      {
        value: numVal(q, "maxFluxRateUWbS") * 0.5,
        rationale: "Introduces an extraneous factor of one-half.",
      },
    ],
    buildWorked: (q) => {
      const rate = numVal(q, "maxFluxRateUWbS");
      return {
        worked: `From $|\\varepsilon| = N|\\Delta \\Phi / \\Delta t|$, $|\\Delta \\Phi / \\Delta t|_{\\max} = \\frac{0.180}{450} = 4.00 \\times 10^{-4}\\text{ Wb s}^{-1} = ${fmt3(rate, "μWb s⁻¹")}$.`,
        markCriterion: `Divides peak emf by $N = 450$ to obtain $${fmt3(rate, "μWb s⁻¹")}$.`,
      };
    },
  },

  // ---- 11. ib-e3-e4-nuclear-decay-fission-plant (1 E.3 SL + 2 E.3 HL + 1 E.4 SL quant MCQs) ----
  {
    slug: "e3e4-c1",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-SL",
    planTopicPhrase: "SL integer half-life decay with constant background count rate",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "beta-plus-isotopes-sl",
      parentA: 18,
      parentZ: 9,
      decayType: "beta-plus",
      halfLifeHours: 2.0,
      elapsedHalfLives: 3,
      initialActivityMBq: 320,
      backgroundMBq: 15,
    },
    targetQuantityKey: "measuredTotalMBq",
    unit: "MBq",
    hiddenQuantities: ["measuredTotalMBq", "remainingSourceMBq"],
    requiredGivens: [
      { name: "halfLifeHours", value: 2.0, unit: "h", source: "either" },
      { name: "elapsedHours", value: 6.0, unit: "h", source: "stem" },
      { name: "initialActivityMBq", value: 320, unit: "MBq", source: "either" },
      { name: "backgroundMBq", value: 15, unit: "MBq", source: "either" },
    ],
    stem: "A pure radioactive sample has initial source activity $320\\text{ MBq}$ and a half-life of $2.00\\text{ h}$. A detector records both the sample and a constant background equivalent to $15.0\\text{ MBq}$. What total activity does the detector record after $6.00\\text{ h}$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "remainingSourceMBq"),
        rationale: "Calculates remaining source activity without adding the constant background reading.",
      },
      {
        value: numVal(q, "noBgSubtractTrapMBq"),
        rationale: "Halves the background radiation along with the decaying sample.",
      },
      {
        value: numVal(q, "linearHalfTrapMBq") + 15,
        rationale: "Divides initial activity by 2n = 6 instead of 2ⁿ = 8.",
      },
    ],
    buildWorked: (q) => {
      const rem = numVal(q, "remainingSourceMBq");
      const tot = numVal(q, "measuredTotalMBq");
      return {
        worked: `Elapsed time $6.00\\text{ h} = 3$ half-lives. Remaining source activity $= 320 / 2^3 = ${fmt3(rem, "MBq")}$. Adding constant background gives $${fmt3(rem)} + 15.0 = ${fmt3(tot, "MBq")}$.`,
        markCriterion: `Applies $3$ half-lives to source only and adds $15.0\\text{ MBq}$ background to obtain $${fmt3(tot, "MBq")}$.`,
      };
    },
  },
  {
    slug: "e3e4-c2",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-HL",
    planTopicPhrase: "HL discrete excited-state alpha kinetic energy from main alpha and gamma energies",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "alpha-levels-lambda-hl",
      alphaEnergyMainMeV: 5.49,
      gammaEnergyMeV: 0.24,
      decayConstantSInv: 0.002,
      shortIntervalS: 5,
      longIntervalS: 500,
    },
    targetQuantityKey: "alphaEnergyExcitedMeV",
    unit: "MeV",
    hiddenQuantities: ["alphaEnergyExcitedMeV", "gammaFreqHz"],
    requiredGivens: [
      { name: "alphaEnergyMainMeV", value: 5.49, unit: "MeV", source: "either" },
      { name: "gammaEnergyMeV", value: 0.24, unit: "MeV", source: "either" },
    ],
    stem: "As shown in the nuclear energy-level diagram, a parent nucleus emits either a direct ground-state alpha particle $\\alpha_1$ of energy $5.49\\text{ MeV}$, or an alpha particle $\\alpha_2$ to an excited daughter state followed by a $0.240\\text{ MeV}$ gamma photon. Neglecting daughter recoil difference, what is the kinetic energy of $\\alpha_2$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "addedGammaTrapMeV"),
        rationale: "Adds the gamma-photon energy to α₁ instead of subtracting it.",
      },
      {
        value: 5.49 - 0.48,
        rationale: "Subtracts twice the gamma-photon energy.",
      },
      {
        value: 5.49 * 0.5,
        rationale: "Assumes the alpha particle and gamma photon share energy equally.",
      },
    ],
    buildWorked: (q) => {
      const ea2 = numVal(q, "alphaEnergyExcitedMeV");
      return {
        worked: `By energy conservation between discrete nuclear levels, $E_{\\alpha 2} = E_{\\alpha 1} - E_\\gamma = 5.49 - 0.240 = ${fmt3(ea2, "MeV")}$.`,
        markCriterion: `Subtracts $E_\\gamma$ from $E_{\\alpha 1}$ to obtain $${fmt3(ea2, "MeV")}$.`,
      };
    },
  },
  {
    slug: "e3e4-c3",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.3-HL",
    planTopicPhrase: "HL exact nuclear decay probability versus breakdown of small-lambda-t approximation",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "alpha-levels-lambda-hl",
      alphaEnergyMainMeV: 5.2,
      gammaEnergyMeV: 0.18,
      decayConstantSInv: 0.002,
      shortIntervalS: 5,
      longIntervalS: 600,
    },
    targetQuantityKey: "exactProbLong",
    hiddenQuantities: ["exactProbLong", "halfLifeS"],
    requiredGivens: [
      { name: "decayConstantSInv", value: 0.002, unit: "s⁻¹", source: "either" },
      { name: "longIntervalS", value: 600, unit: "s", source: "stem" },
    ],
    stem: "A nuclide has decay constant $\\lambda = 2.00 \\times 10^{-3}\\text{ s}^{-1}$. Over an interval $t = 600\\text{ s}$, the linear product $\\lambda t = 1.20$ exceeds unity and fails as a probability. What is the exact probability that a given nucleus decays during this $600\\text{ s}$ interval?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "survivalProbTrapLong"),
        rationale: "Calculates survival probability e^(−λt) instead of decay probability 1 − e^(−λt).",
      },
      {
        value: 0.5,
        rationale: "Assumes 600 s equals exactly one half-life rather than computing 1 − e^(−1.20).",
      },
      {
        value: 0.918,
        rationale: "Uses base-10 exponential 1 − 10^(−λt) instead of natural exponential 1 − e^(−λt).",
      },
    ],
    buildWorked: (q) => {
      const pExact = numVal(q, "exactProbLong");
      return {
        worked: `Survival fraction is $e^{-\\lambda t} = e^{-1.20} = 0.301$. Hence exact decay probability is $P = 1 - e^{-\\lambda t} = 1 - 0.301 = ${fmt3(pExact)}$.`,
        markCriterion: `Applies $1 - e^{-\\lambda t} = 1 - e^{-1.20} = ${fmt3(pExact)}$.`,
      };
    },
  },
  {
    slug: "e3e4-c4",
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    subtopic: "E.4-SL",
    planTopicPhrase: "SL fission rate in a nuclear power plant from electrical power efficiency and mass defect",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "fission-plant-sl",
      massDefectU: 0.215,
      electricalPowerMW: 900,
      thermalEfficiencyPct: 36,
    },
    targetQuantityKey: "fissionsPerSec",
    unit: "s⁻¹",
    hiddenQuantities: ["fissionsPerSec", "thermalPowerMW", "energyPerFissionMeV", "energyPerFissionJ"],
    requiredGivens: [
      { name: "massDefectU", value: 0.215, unit: "u", source: "either" },
      { name: "electricalPowerMW", value: 900, unit: "MW", source: "either" },
      { name: "thermalEfficiencyPct", value: 36, unit: "%", source: "either" },
    ],
    stem: "A nuclear fission power station delivers $900\\text{ MW}$ of electrical power at overall thermal efficiency $36.0\\%$. Each neutron-induced fission event has a mass defect of $0.215\\text{ u}$ ($1\\text{ u} = 931.5\\text{ MeV }c^{-2}$). How many fission reactions occur per second in the reactor core?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "electricalOnlyRateTrapSInv"),
        rationale: "Uses electrical output power 900 MW directly instead of dividing by efficiency 0.36 to get core thermal power.",
      },
      {
        value: numVal(q, "multEffRateTrapSInv"),
        rationale: "Multiplies electrical power by 0.36 instead of dividing by 0.36.",
      },
      {
        value: numVal(q, "fissionsPerSec") * 0.5,
        rationale: "Applies an extraneous factor of one-half.",
      },
    ],
    buildWorked: (q) => {
      const qMeV = numVal(q, "energyPerFissionMeV");
      const qJ = numVal(q, "energyPerFissionJ");
      const pTh = numVal(q, "thermalPowerMW");
      const rate = numVal(q, "fissionsPerSec");
      return {
        worked: `Core thermal power $P_{\\text{th}} = 900 / 0.360 = ${fmt3(pTh, "MW")}$. Energy per fission $Q = 0.215 \\times 931.5 = ${fmt3(qMeV, "MeV")} = ${fmt3(qJ, "J")}$. Fission rate $= (2.50 \\times 10^9) / (${fmt3(qJ)}) = ${fmt3(rate, "s⁻¹")}$.`,
        markCriterion: `Computes $P_{\\text{th}} = ${fmt3(pTh, "MW")}$, $Q = ${fmt3(qJ, "J")}$, and rate $${fmt3(rate, "s⁻¹")}$.`,
      };
    },
  },
];

/* ========================================================================== */
/*  BANK 3: 44 STRUCTURED PAPER 2 QUESTIONS (4 PER PLUGIN × 11)               */
/*  Includes 22 focused 6–7 mark items + 22 extended 8–10 mark IB Paper 2     */
/* ========================================================================== */

function buildA1Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. Horizontal elevated launch (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-a1-elevated-projectile-drag",
    mode: "elevated-projectile",
    launchSpeedMs: 15,
    launchAngleDeg: 0,
    cliffHeightM: 19.6,
  };
  const q1 = solveKind("ib-a1-elevated-projectile-drag", s1);
  const t1 = numVal(q1, "flightTimeS");
  const r1 = numVal(q1, "rangeM");
  const v1 = numVal(q1, "impactSpeedMs");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a1-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a1-elevated-projectile-drag"],
    templateArchetype: "ib-a1-elevated-projectile-drag",
    seed: baseSeed,
    syllabi: ibTags("A.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "mechanics",
    scenarioSpec: s1,
    hiddenQuantities: ["flightTimeS", "rangeM", "impactSpeedMs", "vyImpactMs"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 15, unit: "m s⁻¹", source: "either" },
      { name: "cliffHeightM", value: 19.6, unit: "m", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess horizontal elevated cliff launch time of flight horizontal range and impact speed",
      subpartStrategy: [
        "Calculate vertical fall time from cliff height under constant free-fall acceleration",
        "Determine horizontal distance travelled during flight",
        "Calculate resultant impact speed by combining orthogonal velocity components",
      ],
    },
    stem: "A rescue flare is fired horizontally at $15.0\\text{ m s}^{-1}$ from a lighthouse deck $19.6\\text{ m}$ above the sea ($g = 9.8\\text{ m s}^{-2}$, negligible fluid resistance).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the time taken for the flare to reach the sea surface.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "flightTimeS",
        expectedAnswer: fmt3(t1, "s"),
        workingSteps: [`h = ½gt² ⇒ t = √(2 × 19.6 / 9.8) = ${fmt3(t1, "s")}`],
      },
      {
        partId: "b",
        prompt: "Determine the horizontal distance from the lighthouse base where the flare enters the water.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "rangeM",
        expectedAnswer: fmt3(r1, "m"),
        workingSteps: [`R = u_x t = 15.0 × ${fmt3(t1)} = ${fmt3(r1, "m")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the magnitude of the flare's resultant velocity immediately before hitting the water.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "impactSpeedMs",
        expectedAnswer: fmt3(v1, "m s⁻¹"),
        workingSteps: [`v_y = gt = ${fmt3(numVal(q1, "vyImpactMs"), "m s⁻¹")}`, `v = √(15.0² + v_y²) = ${fmt3(v1, "m s⁻¹")}`],
      },
    ],
    workedSolution: `(a) $t = \\sqrt{2(19.6)/9.8} = ${fmt3(t1, "s")}$. (b) $R = 15.0 \\times ${fmt3(t1)} = ${fmt3(r1, "m")}$. (c) $v = \\sqrt{15.0^2 + (9.8 \\times ${fmt3(t1)})^2} = ${fmt3(v1, "m s⁻¹")}$.`,
    markScheme: [
      { code: "M1", criterion: "Applies vertical SUVAT h = ½gt² with g = 9.8 m s⁻².", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains flight time t = ${fmt3(t1, "s")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies constant horizontal velocity R = u_x t.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains horizontal range R = ${fmt3(r1, "m")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Finds vertical impact speed v_y = gt and combines via v = √(u_x² + v_y²).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains resultant impact speed ${fmt3(v1, "m s⁻¹")}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Curved v-t tangent & terminal speed (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-a1-elevated-projectile-drag",
    mode: "curved-vt-tangent",
    terminalSpeedMs: 30,
    tauS: 4.0,
    tangentTimeS: 3.0,
  };
  const q2 = solveKind("ib-a1-elevated-projectile-drag", s2);
  const a2 = numVal(q2, "instAccelMs2");
  const avg2 = numVal(q2, "avgAccel0ToT0Ms2");
  const vAt3 = numVal(q2, "speedAtTangentMs");
  const yInt2 = numVal(q2, "tangentInterceptMs");
  const termAnc = strVal(q2, "terminalSpeedAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a1-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a1-elevated-projectile-drag"],
    templateArchetype: "ib-a1-elevated-projectile-drag",
    seed: baseSeed + 1,
    syllabi: ibTags("A.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: s2,
    hiddenQuantities: ["instAccelMs2", "avgAccel0ToT0Ms2", "terminalSpeedAnchor"],
    requiredGivens: [
      { name: "tangentTimeS", value: 3.0, unit: "s", source: "either" },
      { name: "speedAtTangentMs", value: vAt3, unit: "m s⁻¹", source: "either" },
      { name: "tangentInterceptMs", value: yInt2, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess instantaneous versus average acceleration on a curved velocity-time graph and terminal speed",
      subpartStrategy: [
        "Determine instantaneous acceleration from tangent endpoints on the velocity-time graph",
        "Calculate average acceleration over the initial interval",
        "Explain qualitatively why the acceleration decreases to zero at terminal speed",
      ],
    },
    stem: `A weather sensor released from a hovering balloon reaches terminal velocity $30.0\\text{ m s}^{-1}$ along the curved velocity–time graph shown. At point P ($t = 3.00\\text{ s}$), the sensor's speed is $${fmt3(vAt3, "m s⁻¹")}$ and the tangent at P meets the vertical velocity axis at $${fmt3(yInt2, "m s⁻¹")}$.`,
    parts: [
      {
        partId: "a",
        prompt: "Determine the instantaneous acceleration of the sensor at $t = 3.00\\text{ s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "instAccelMs2",
        expectedAnswer: fmt3(a2, "m s⁻²"),
        workingSteps: [`a = (${fmt3(vAt3)} − ${fmt3(yInt2)}) / 3.00 = ${fmt3(a2, "m s⁻²")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the average acceleration of the sensor between $t = 0$ and $t = 3.00\\text{ s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "avgAccel0ToT0Ms2",
        expectedAnswer: fmt3(avg2, "m s⁻²"),
        workingSteps: [`a_avg = Δv / Δt = ${fmt3(vAt3)} / 3.00 = ${fmt3(avg2, "m s⁻²")}`],
      },
      {
        partId: "c",
        prompt: "Explain, in terms of the forces acting on the sensor, why the gradient of the graph decreases to zero as speed approaches $30.0\\text{ m s}^{-1}$.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "terminalSpeedAnchor",
        expectedAnswer: `The gradient decreases because ${termAnc}.`,
        workingSteps: [`${termAnc}.`],
      },
    ],
    workedSolution: `(a) Tangent slope gives $a = ${fmt3(a2, "m s⁻²")}$. (b) Average acceleration $a_{\\text{avg}} = ${fmt3(avg2, "m s⁻²")}$. (c) ${termAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Uses tangent coordinates to evaluate gradient Δv/Δt.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains instantaneous acceleration ${fmt3(a2, "m s⁻²")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes average acceleration as total Δv divided by 3.00 s.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains average acceleration ${fmt3(avg2, "m s⁻²")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States weight remains constant downwards while upward fluid resistance grows with speed.", marks: 1, partId: "c" },
      { code: "B2", criterion: "Deduces resultant downward force and acceleration decrease continuously.", marks: 1, partId: "c" },
      { code: "B3", criterion: `Concludes zero resultant force at terminal velocity (${termAnc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (8 marks, SL): Downward elevated projectile + qualitative fluid drag
  const s3: Record<string, unknown> = {
    kind: "ib-a1-elevated-projectile-drag",
    mode: "elevated-projectile",
    launchSpeedMs: 18,
    launchAngleDeg: -25,
    cliffHeightM: 42,
  };
  const q3 = solveKind("ib-a1-elevated-projectile-drag", s3);
  const t3 = numVal(q3, "flightTimeS");
  const r3 = numVal(q3, "rangeM");
  const impAng3 = numVal(q3, "impactAngleDeg");
  const dragAnc3 = strVal(q3, "asymmetricTrajectoryAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a1-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a1-elevated-projectile-drag"],
    templateArchetype: "ib-a1-elevated-projectile-drag",
    seed: baseSeed + 2,
    syllabi: ibTags("A.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "mechanics",
    scenarioSpec: s3,
    hiddenQuantities: ["flightTimeS", "rangeM", "impactAngleDeg", "impactSpeedMs", "asymmetricTrajectoryAnchor"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 18, unit: "m s⁻¹", source: "either" },
      { name: "depressionAngleDeg", value: 25, unit: "°", source: "either" },
      { name: "cliffHeightM", value: 42, unit: "m", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess downward-angled elevated cliff projectile kinematics impact angle and qualitative drag comparison",
      subpartStrategy: [
        "Resolve initial velocity and solve vertical quadratic for flight time",
        "Calculate horizontal distance travelled from the cliff base",
        "Determine impact angle below horizontal from final velocity components",
        "Outline qualitative changes when air resistance is no longer negligible",
      ],
    },
    stem: "A geology drone releases a marker dart from a canyon rim $42.0\\text{ m}$ above the canyon floor at initial speed $18.0\\text{ m s}^{-1}$ directed $25.0^\\circ$ below the horizontal ($g = 9.8\\text{ m s}^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Neglecting air resistance, show that the time of flight to reach the canyon floor is approximately $2.25\\text{ s}$ and determine it to three significant figures.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "flightTimeS",
        expectedAnswer: fmt3(t3, "s"),
        workingSteps: [`u_y = 18.0 sin 25.0° = ${fmt3(numVal(q3, "uyDownMs"), "m s⁻¹")}`, `42.0 = u_y t + 4.9 t² ⇒ t = ${fmt3(t3, "s")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the horizontal range covered by the marker dart.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "rangeM",
        expectedAnswer: fmt3(r3, "m"),
        workingSteps: [`u_x = 18.0 cos 25.0° = ${fmt3(numVal(q3, "uxMs"), "m s⁻¹")}`, `R = u_x t = ${fmt3(r3, "m")}`],
      },
      {
        partId: "c",
        prompt: "Determine the angle below the horizontal at which the dart strikes the canyon floor.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "impactAngleDeg",
        expectedAnswer: fmt3(impAng3, "°"),
        workingSteps: [`v_y = u_y + gt = ${fmt3(numVal(q3, "vyImpactMs"), "m s⁻¹")}`, `θ = arctan(v_y / u_x) = ${fmt3(impAng3, "°")}`],
      },
      {
        partId: "d",
        prompt: "Outline how significant fluid resistance alters the trajectory of a projectile compared with its ideal vacuum path.",
        marks: 1,
        targetMode: "qualitative",
        targetQuantityKey: "asymmetricTrajectoryAnchor",
        expectedAnswer: `With air resistance, ${dragAnc3}.`,
        workingSteps: [`${dragAnc3}.`],
      },
    ],
    workedSolution: `(a) $t = ${fmt3(t3, "s")}$. (b) $R = ${fmt3(r3, "m")}$. (c) Impact angle $= ${fmt3(impAng3, "°")}$ below horizontal. (d) ${dragAnc3}.`,
    markScheme: [
      { code: "M1", criterion: "Resolves initial downward velocity u_y = 18.0 sin 25.0° = 7.61 m s⁻¹.", marks: 1, partId: "a" },
      { code: "M2", criterion: "Substitutes into 42.0 = 7.61t + 4.9t² with g = 9.8 m s⁻².", marks: 1, partId: "a" },
      { code: "A1", criterion: `Solves quadratic for positive root t = ${fmt3(t3, "s")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes u_x = 18.0 cos 25.0° and multiplies by flight time.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains horizontal range R = ${fmt3(r3, "m")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Finds v_y = u_y + gt and uses tan θ = v_y / u_x.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains impact angle ${fmt3(impAng3, "°")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: `States ${dragAnc3}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (9 marks, SL): Oblique vacuum vs drag comparison
  const s4: Record<string, unknown> = {
    kind: "ib-a1-elevated-projectile-drag",
    mode: "drag-comparison",
    launchSpeedMs: 28,
    launchAngleDeg: 40,
    dragFactor: 0.25,
  };
  const q4 = solveKind("ib-a1-elevated-projectile-drag", s4);
  const tVac = numVal(q4, "vacuumFlightTimeS");
  const hVac = numVal(q4, "vacuumApexHeightM");
  const rVac = numVal(q4, "vacuumRangeM");
  const horizAnc = strVal(q4, "horizontalDecelAnchor");
  const apexAnc = strVal(q4, "apexAccelDragAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a1-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a1-elevated-projectile-drag"],
    templateArchetype: "ib-a1-elevated-projectile-drag",
    seed: baseSeed + 3,
    syllabi: ibTags("A.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "mechanics",
    scenarioSpec: s4,
    hiddenQuantities: ["vacuumFlightTimeS", "vacuumApexHeightM", "vacuumRangeM", "horizontalDecelAnchor", "apexAccelDragAnchor"],
    requiredGivens: [
      { name: "launchSpeedMs", value: 28, unit: "m s⁻¹", source: "either" },
      { name: "launchAngleDeg", value: 40, unit: "°", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess oblique vacuum projectile benchmarks paired with qualitative air resistance trajectory mechanics",
      subpartStrategy: [
        "Calculate maximum height reached in the absence of fluid resistance",
        "Calculate total time of flight and horizontal range on level ground",
        "Explain the effect of air resistance on horizontal velocity throughout flight",
        "Explain the direction and magnitude of resultant acceleration at the highest point with drag",
      ],
    },
    stem: "A golf ball is struck from level ground at speed $28.0\\text{ m s}^{-1}$ at an elevation angle of $40.0^\\circ$ above the horizontal ($g = 9.8\\text{ m s}^{-2}$). The figure contrasts its ideal vacuum trajectory with its real trajectory in air.",
    parts: [
      {
        partId: "a",
        prompt: "Assuming negligible fluid resistance, calculate the maximum height reached by the golf ball.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "vacuumApexHeightM",
        expectedAnswer: fmt3(hVac, "m"),
        workingSteps: [`u_y = 28.0 sin 40.0° = ${fmt3(numVal(q4, "uyMs"), "m s⁻¹")}`, `H = u_y²/(2g) = ${fmt3(hVac, "m")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the horizontal range of the golf ball on level ground in the absence of fluid resistance.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "vacuumRangeM",
        expectedAnswer: fmt3(rVac, "m"),
        workingSteps: [`t = 2 u_y / g = ${fmt3(tVac, "s")}`, `R = (28.0 cos 40.0°) t = ${fmt3(rVac, "m")}`],
      },
      {
        partId: "c",
        prompt: "Explain qualitatively why the real trajectory in air has a shorter horizontal range and a steeper descent than the dashed vacuum parabola.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "horizontalDecelAnchor",
        expectedAnswer: `The range is shorter and descent steeper because ${horizAnc}.`,
        workingSteps: [`${horizAnc}.`],
      },
      {
        partId: "d",
        prompt: "Explain how the magnitude and direction of the golf ball's resultant acceleration at the highest point in air compare with $g$ vertically downwards.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "apexAccelDragAnchor",
        expectedAnswer: `At the apex in air, ${apexAnc}.`,
        workingSteps: [`${apexAnc}.`],
      },
    ],
    workedSolution: `(a) $H = ${fmt3(hVac, "m")}$. (b) $t = ${fmt3(tVac, "s")}$, $R = ${fmt3(rVac, "m")}$. (c) ${horizAnc}. (d) ${apexAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Finds u_y = 28.0 sin 40.0° and applies H = u_y²/(2g) with g = 9.8 m s⁻².", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains vacuum apex height H = ${fmt3(hVac, "m")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: `Calculates total flight time t = 2u_y/g = ${fmt3(tVac, "s")}.`, marks: 1, partId: "b" },
      { code: "M2", criterion: "Multiplies horizontal speed u_x = 28.0 cos 40.0° by flight time.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains vacuum range R = ${fmt3(rVac, "m")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States horizontal drag decelerates the ball continuously throughout flight.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links reduced horizontal velocity on descent to shorter range and steeper descent (${horizAnc}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Identifies non-zero horizontal drag acting backwards perpendicular to downward weight at the apex.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Concludes resultant acceleration exceeds g and tilts backwards (${apexAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildA2Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. 3-force equilibrium FBD (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    mode: "fbd-equilibrium",
    massKg: 15,
    angleLeftDeg: 40,
    angleRightDeg: 50,
  };
  const q1 = solveKind("ib-a2-fbd-buoyancy-stokes-var", s1);
  const t1 = numVal(q1, "tension1N");
  const t2 = numVal(q1, "tension2N");
  const n3Anc = strVal(q1, "newtonThirdLawPairAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a2-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a2-fbd-buoyancy-stokes-var"],
    templateArchetype: "ib-a2-fbd-buoyancy-stokes-var",
    seed: baseSeed,
    syllabi: ibTags("A.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: s1,
    hiddenQuantities: ["tension1N", "tension2N", "weightFgN", "newtonThirdLawPairAnchor"],
    requiredGivens: [
      { name: "massKg", value: 15, unit: "kg", source: "either" },
      { name: "angleLeftDeg", value: 40, unit: "°", source: "either" },
      { name: "angleRightDeg", value: 50, unit: "°", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess three-force cable equilibrium tensions and Newton third-law force pair identification",
      subpartStrategy: [
        "Resolve perpendicular force components to compute tension in the shallower cable",
        "Determine tension in the steeper cable",
        "State the properties of a Newton third-law force pair for the gravitational weight",
      ],
    },
    stem: "A sculpture of mass $15.0\\text{ kg}$ hangs in translational equilibrium from two cords angled at $\\alpha = 40.0^\\circ$ and $\\beta = 50.0^\\circ$ to a rigid ceiling ($g = 9.8\\text{ m s}^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the tension $T_1$ in the cord angled at $40.0^\\circ$ to the horizontal.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "tension1N",
        expectedAnswer: fmt3(t1, "N"),
        workingSteps: [`F_g = 15.0 × 9.8 = 147 N`, `T₁ = F_g cos 50.0° / sin 90.0° = ${fmt3(t1, "N")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the tension $T_2$ in the cord angled at $50.0^\\circ$ to the horizontal.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "tension2N",
        expectedAnswer: fmt3(t2, "N"),
        workingSteps: [`T₂ = T₁ cos 40.0° / cos 50.0° = ${fmt3(t2, "N")}`],
      },
      {
        partId: "c",
        prompt: "Explain why the upward tension in the vertical support wire and the downward weight $F_{\\text{g}}$ of the sculpture do not form a Newton third-law pair, stating what defines such a pair.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "newtonThirdLawPairAnchor",
        expectedAnswer: `They act on the same sculpture and have different types, whereas ${n3Anc}.`,
        workingSteps: [`${n3Anc}.`],
      },
    ],
    workedSolution: `(a) $T_1 = ${fmt3(t1, "N")}$. (b) $T_2 = ${fmt3(t2, "N")}$. (c) ${n3Anc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies ΣF_x = 0 and ΣF_y = 0 with F_g = 15.0 × 9.8 = 147 N.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains T₁ = ${fmt3(t1, "N")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Substitutes T₁ into horizontal or vertical equilibrium condition.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains T₂ = ${fmt3(t2, "N")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Notes weight and tension act on the same body and are different interaction types.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States ${n3Anc}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Variable-mass water jet & recoil (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    mode: "variable-mass-recoil",
    subCase: "recoil-explosion",
    massAKg: 2.0,
    massBKg: 5.0,
    speedAMs: 7.5,
  };
  const q2 = solveKind("ib-a2-fbd-buoyancy-stokes-var", s2);
  const vB2 = numVal(q2, "speedBMs");
  const totKe2 = numVal(q2, "totalKeReleasedJ");
  const expAnc = strVal(q2, "explosionEnergyAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a2-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a2-fbd-buoyancy-stokes-var"],
    templateArchetype: "ib-a2-fbd-buoyancy-stokes-var",
    seed: baseSeed + 1,
    syllabi: ibTags("A.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: s2,
    hiddenQuantities: ["speedBMs", "totalKeReleasedJ", "keAJ", "keBJ", "explosionEnergyAnchor"],
    requiredGivens: [
      { name: "massAKg", value: 2.0, unit: "kg", source: "either" },
      { name: "massBKg", value: 5.0, unit: "kg", source: "either" },
      { name: "speedAMs", value: 7.5, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess one-dimensional recoil velocity total kinetic energy released and mass-inverse energy sharing",
      subpartStrategy: [
        "Apply conservation of linear momentum to find recoil speed of the heavier trolley",
        "Calculate total kinetic energy transferred from the compressed spring",
        "Explain why the lighter trolley receives the greater share of kinetic energy",
      ],
    },
    stem: "Two stationary dynamics trolleys A ($2.00\\text{ kg}$) and B ($5.00\\text{ kg}$) are pushed apart on a frictionless horizontal track by releasing an internal spring. Trolley A moves to the left at $7.50\\text{ m s}^{-1}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the recoil speed of trolley B to the right.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "speedBMs",
        expectedAnswer: fmt3(vB2, "m s⁻¹"),
        workingSteps: [`m_A v_A = m_B v_B ⇒ v_B = (2.00 × 7.50) / 5.00 = ${fmt3(vB2, "m s⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Determine the total kinetic energy released to both trolleys by the spring.",
        marks: 3,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "totalKeReleasedJ",
        expectedAnswer: fmt3(totKe2, "J"),
        workingSteps: [
          `E_kA = ½(2.00)(7.50)² = ${fmt3(numVal(q2, "keAJ"), "J")}`,
          `E_kB = ½(5.00)(${fmt3(vB2)})² = ${fmt3(numVal(q2, "keBJ"), "J")}`,
          `E_total = ${fmt3(totKe2, "J")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Explain why total momentum stays zero while the lighter trolley receives a larger fraction of the kinetic energy.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "explosionEnergyAnchor",
        expectedAnswer: `Because internal spring forces are equal and opposite, ${expAnc}.`,
        workingSteps: [`${expAnc}.`],
      },
    ],
    workedSolution: `(a) $v_{\\text{B}} = ${fmt3(vB2, "m s⁻¹")}$. (b) $E_{\\text{total}} = ${fmt3(totKe2, "J")}$. (c) ${expAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies conservation of momentum 0 = −m_A v_A + m_B v_B.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains v_B = ${fmt3(vB2, "m s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes E_kA = ½m_A v_A² = 56.3 J.", marks: 1, partId: "b" },
      { code: "M2", criterion: "Computes E_kB = ½m_B v_B² = 22.5 J and adds both energies.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains total kinetic energy ${fmt3(totKe2, "J")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Notes equal opposite momentum magnitudes p = m_A v_A = m_B v_B.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Uses E_k = p²/(2m) to explain inverse mass sharing (${expAnc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (9 marks, SL): Full IB Buoyancy F_b & Stokes Drag F_d at g = 9.8
  const s3: Record<string, unknown> = {
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    mode: "buoyancy-stokes",
    radiusMm: 2.5,
    sphereDensityKgM3: 7800,
    fluidDensityKgM3: 1260,
    viscosityPaS: 1.4,
    sphereSpeedMs: 0.05,
  };
  const q3 = solveKind("ib-a2-fbd-buoyancy-stokes-var", s3);
  const fb3 = numVal(q3, "buoyancyFbMN");
  const fd3 = numVal(q3, "dragFdMN");
  const vt3 = numVal(q3, "terminalSpeedMmS");
  const stokesAnc = strVal(q3, "stokesBuoyancyTerminalAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a2-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a2-fbd-buoyancy-stokes-var"],
    templateArchetype: "ib-a2-fbd-buoyancy-stokes-var",
    seed: baseSeed + 2,
    syllabi: ibTags("A.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "mechanics",
    scenarioSpec: s3,
    hiddenQuantities: ["buoyancyFbMN", "dragFdMN", "terminalSpeedMmS", "weightFgMN", "stokesBuoyancyTerminalAnchor"],
    requiredGivens: [
      { name: "radiusMm", value: 2.5, unit: "mm", source: "either" },
      { name: "sphereDensityKgM3", value: 7800, unit: "kg m⁻³", source: "either" },
      { name: "fluidDensityKgM3", value: 1260, unit: "kg m⁻³", source: "either" },
      { name: "viscosityPaS", value: 1.4, unit: "Pa s", source: "either" },
      { name: "sphereSpeedMs", value: 0.05, unit: "m s⁻¹", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess Archimedes buoyancy Stokes viscous drag terminal velocity and force balance in a fluid",
      subpartStrategy: [
        "Calculate Archimedes buoyancy force on the submerged sphere",
        "Calculate Stokes viscous drag force at an intermediate descent speed",
        "Determine terminal speed of the sphere in laminar flow",
        "Explain qualitatively how forces evolve from release until terminal velocity",
      ],
    },
    stem: "A small smooth steel sphere of radius $r = 2.50\\text{ mm}$ and density $7800\\text{ kg m}^{-3}$ is released from rest into a wide vertical cylinder of glycerol (density $1260\\text{ kg m}^{-3}$, viscosity $\\eta = 1.40\\text{ Pa s}$, $g = 9.8\\text{ m s}^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the upward buoyancy force $F_{\\text{b}} = \\rho V g$ acting on the submerged sphere in $\\text{mN}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "buoyancyFbMN",
        expectedAnswer: fmt3(fb3, "mN"),
        workingSteps: [`V = (4/3)π(2.50 × 10⁻³)³ = ${fmt3(numVal(q3, "volumeM3"), "m³")}`, `F_b = 1260 × V × 9.8 = ${fmt3(fb3, "mN")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the viscous drag force $F_{\\text{d}} = 6\\pi\\eta r v$ acting on the sphere when its downward speed is $0.0500\\text{ m s}^{-1}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "dragFdMN",
        expectedAnswer: fmt3(fd3, "mN"),
        workingSteps: [`F_d = 6π(1.40)(2.50 × 10⁻³)(0.0500) = ${fmt3(fd3, "mN")}`],
      },
      {
        partId: "c",
        prompt: "Determine the terminal speed of the steel sphere in $\\text{mm s}^{-1}$.",
        marks: 3,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "terminalSpeedMmS",
        expectedAnswer: fmt3(vt3, "mm s⁻¹"),
        workingSteps: [`v_t = 2r²(ρ_s − ρ_f)g / (9η) = ${fmt3(vt3, "mm s⁻¹")}`],
      },
      {
        partId: "d",
        prompt: "Describe and explain the changes in acceleration of the sphere from release until terminal velocity is reached.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "stokesBuoyancyTerminalAnchor",
        expectedAnswer: `Initially net downward force accelerates the sphere so drag grows until ${stokesAnc}.`,
        workingSteps: [`${stokesAnc}.`],
      },
    ],
    workedSolution: `(a) $F_{\\text{b}} = ${fmt3(fb3, "mN")}$. (b) $F_{\\text{d}} = ${fmt3(fd3, "mN")}$. (c) $v_{\\text{t}} = ${fmt3(vt3, "mm s⁻¹")}$. (d) ${stokesAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Computes sphere volume V = (4/3)πr³ with r = 2.50 × 10⁻³ m.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Computes buoyancy F_b = ρVg = ${fmt3(fb3, "mN")} at g = 9.8 m s⁻².`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Substitutes η = 1.40 Pa s, r = 2.50 × 10⁻³ m, v = 0.0500 m s⁻¹ into F_d = 6πηrv.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains F_d = ${fmt3(fd3, "mN")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Sets F_d + F_b = F_g using (ρ_s − ρ_f) = 6540 kg m⁻³.", marks: 1, partId: "c" },
      { code: "M2", criterion: "Rearranges v = 2r²(ρ_s − ρ_f)g/(9η).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains terminal speed ${fmt3(vt3, "mm s⁻¹")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States acceleration decreases as v and F_d increase while F_g and F_b stay constant.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States equilibrium condition (${stokesAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (8 marks, SL): Variable-mass water jet + rebound comparison + Newton 2nd law
  const s4: Record<string, unknown> = {
    kind: "ib-a2-fbd-buoyancy-stokes-var",
    mode: "variable-mass-recoil",
    subCase: "water-jet",
    massRateKgS: 8.0,
    jetSpeedMs: 15,
  };
  const q4 = solveKind("ib-a2-fbd-buoyancy-stokes-var", s4);
  const fWall4 = numVal(q4, "forceWallN");
  const fReb4 = numVal(q4, "reboundForceN");
  const pJet4 = numVal(q4, "jetPowerW");
  const varAnc = strVal(q4, "variableMassLawAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a2-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a2-fbd-buoyancy-stokes-var"],
    templateArchetype: "ib-a2-fbd-buoyancy-stokes-var",
    seed: baseSeed + 3,
    syllabi: ibTags("A.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: s4,
    hiddenQuantities: ["forceWallN", "reboundForceN", "jetPowerW", "variableMassLawAnchor"],
    requiredGivens: [
      { name: "massRateKgS", value: 8.0, unit: "kg s⁻¹", source: "either" },
      { name: "jetSpeedMs", value: 15, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess variable-mass Newton second law water-jet impact force rebound force and jet kinetic power",
      subpartStrategy: [
        "Explain why Newton second law must be written in momentum-rate form for a fluid jet",
        "Calculate the horizontal force on the flat vertical barrier when water stops horizontally",
        "Determine the force if curved vanes reverse the jet horizontally at the same speed",
        "Calculate the kinetic energy delivered per second by the nozzle",
      ],
    },
    stem: "A high-pressure cleaning nozzle directs a horizontal jet of water at $15.0\\text{ m s}^{-1}$ and mass flow rate $8.00\\text{ kg s}^{-1}$ perpendicularly onto a flat vertical concrete wall.",
    parts: [
      {
        partId: "a",
        prompt: "Outline why $F = \\Delta p / \\Delta t$ rather than $F = ma$ is required to model the force exerted by a steady fluid jet.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "variableMassLawAnchor",
        expectedAnswer: `The form F = ma assumes constant mass, whereas ${varAnc}.`,
        workingSteps: [`${varAnc}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the horizontal force exerted on the flat wall assuming the water leaves parallel to the wall with zero horizontal velocity.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "forceWallN",
        expectedAnswer: fmt3(fWall4, "N"),
        workingSteps: [`F = v (Δm / Δt) = 15.0 × 8.00 = ${fmt3(fWall4, "N")}`],
      },
      {
        partId: "c",
        prompt: "Determine the horizontal force exerted if the flat wall were replaced by curved turbine cups that reverse the water directly backwards at $15.0\\text{ m s}^{-1}$.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "reboundForceN",
        expectedAnswer: fmt3(fReb4, "N"),
        workingSteps: [`Δv = 2v = 30.0 m s⁻¹ ⇒ F = 30.0 × 8.00 = ${fmt3(fReb4, "N")}`],
      },
      {
        partId: "d",
        prompt: "Calculate the kinetic power delivered by the water jet leaving the nozzle.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "jetPowerW",
        expectedAnswer: fmt3(pJet4, "W"),
        workingSteps: [`P = ½(Δm/Δt)v² = ½(8.00)(15.0)² = ${fmt3(pJet4, "W")}`],
      },
    ],
    workedSolution: `(a) ${varAnc}. (b) $F = ${fmt3(fWall4, "N")}$. (c) $F_{\\text{rev}} = ${fmt3(fReb4, "N")}$. (d) $P = ${fmt3(pJet4, "W")}$.`,
    markScheme: [
      { code: "B1", criterion: "States F = ma requires constant mass.", marks: 1, partId: "a" },
      { code: "B2", criterion: `Explains F = Δp/Δt accommodates continuous mass flow (${varAnc}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies F = (Δm/Δt)Δv with Δv = 15.0 m s⁻¹.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains F = ${fmt3(fWall4, "N")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Recognizes velocity reversal doubles momentum change Δv = 2v.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains rebound force ${fmt3(fReb4, "N")}.`, marks: 1, partId: "c" },
      { code: "M1", criterion: "Applies P = ½(Δm/Δt)v².", marks: 1, partId: "d" },
      { code: "A1", criterion: `Obtains kinetic power ${fmt3(pJet4, "W")}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildA3Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. Angled pulling work + kinetic speed (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-a3-sankey-fuel-energy-balance",
    mode: "angled-work",
    pullForceN: 100,
    angleDeg: 30,
    displacementM: 10,
    frictionForceN: 25,
    massKg: 20,
  };
  const q1 = solveKind("ib-a3-sankey-fuel-energy-balance", s1);
  const wPull = numVal(q1, "workByPullJ");
  const wNet = numVal(q1, "netWorkJ");
  const vFin = numVal(q1, "finalSpeedMs");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a3-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a3-sankey-fuel-energy-balance"],
    templateArchetype: "ib-a3-sankey-fuel-energy-balance",
    seed: baseSeed,
    syllabi: ibTags("A.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "mechanics",
    scenarioSpec: s1,
    hiddenQuantities: ["workByPullJ", "netWorkJ", "finalSpeedMs", "normalForceN"],
    requiredGivens: [
      { name: "pullForceN", value: 100, unit: "N", source: "either" },
      { name: "angleDeg", value: 30, unit: "°", source: "either" },
      { name: "displacementM", value: 10, unit: "m", source: "either" },
      { name: "frictionForceN", value: 25, unit: "N", source: "either" },
      { name: "massKg", value: 20, unit: "kg", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess angled pulling work resultant mechanical work and final speed via work-energy theorem",
      subpartStrategy: [
        "Calculate work done by the angled pulling force",
        "Determine resultant work after accounting for horizontal dynamic friction",
        "Calculate final speed of the crate starting from rest",
      ],
    },
    stem: "A $20.0\\text{ kg}$ crate initially at rest on a rough horizontal floor is pulled $10.0\\text{ m}$ by a constant $100\\text{ N}$ rope inclined at $30.0^\\circ$ above the horizontal against a constant $25.0\\text{ N}$ frictional force.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the mechanical work done on the crate by the $100\\text{ N}$ tension force.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "workByPullJ",
        expectedAnswer: fmt3(wPull, "J"),
        workingSteps: [`W = 100 × 10.0 × cos 30.0° = ${fmt3(wPull, "J")}`],
      },
      {
        partId: "b",
        prompt: "Determine the net work done on the crate by all forces acting on it.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "netWorkJ",
        expectedAnswer: fmt3(wNet, "J"),
        workingSteps: [`W_f = 25.0 × 10.0 = 250 J`, `W_net = ${fmt3(wPull)} − 250 = ${fmt3(wNet, "J")}`],
      },
      {
        partId: "c",
        prompt: "Using the work–energy principle, calculate the final speed of the crate after $10.0\\text{ m}$.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "finalSpeedMs",
        expectedAnswer: fmt3(vFin, "m s⁻¹"),
        workingSteps: [`v = √(2 W_net / m) = √(2 × ${fmt3(wNet)} / 20.0) = ${fmt3(vFin, "m s⁻¹")}`],
      },
    ],
    workedSolution: `(a) $W = ${fmt3(wPull, "J")}$. (b) $W_{\\text{net}} = ${fmt3(wNet, "J")}$. (c) $v = ${fmt3(vFin, "m s⁻¹")}$.`,
    markScheme: [
      { code: "M1", criterion: "Applies W = Fs cos θ with θ = 30.0°.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains W = ${fmt3(wPull, "J")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Subtracts work done against friction F_f s = 250 J.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains net work ${fmt3(wNet, "J")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Equates net work to ½mv².", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains final speed ${fmt3(vFin, "m s⁻¹")}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Sankey & fuel consumption rate (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-a3-sankey-fuel-energy-balance",
    mode: "sankey-fuel",
    inputPowerMW: 800,
    usefulPowerMW: 300,
    exhaustLossMW: 360,
    fuelSpecificEnergyMJkg: 50,
    fuelDensityKgM3: 720,
  };
  const q2 = solveKind("ib-a3-sankey-fuel-energy-balance", s2);
  const oth2 = numVal(q2, "frictionThermalLossMW");
  const eff2 = numVal(q2, "efficiencyPct");
  const rate2 = numVal(q2, "fuelMassRateKgS");
  const sankAnc = strVal(q2, "sankeyWidthAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a3-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a3-sankey-fuel-energy-balance"],
    templateArchetype: "ib-a3-sankey-fuel-energy-balance",
    seed: baseSeed + 1,
    syllabi: ibTags("A.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: s2,
    hiddenQuantities: ["frictionThermalLossMW", "efficiencyPct", "fuelMassRateKgS", "sankeyWidthAnchor"],
    requiredGivens: [
      { name: "inputPowerMW", value: 800, unit: "MW", source: "either" },
      { name: "usefulPowerMW", value: 300, unit: "MW", source: "either" },
      { name: "exhaustLossMW", value: 360, unit: "MW", source: "either" },
      { name: "fuelSpecificEnergyMJkg", value: 50, unit: "MJ kg⁻¹", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess Sankey power balance efficiency fuel burn rate and proportional arrow width rule",
      subpartStrategy: [
        "Determine missing cooling and friction loss power from Sankey conservation",
        "Calculate percentage thermal efficiency of the station",
        "Calculate fuel mass burned per second from specific energy",
        "State how conservation of energy is displayed geometrically in a Sankey diagram",
      ],
    },
    stem: "A natural-gas power plant shown in the Sankey diagram consumes fuel of specific energy $50.0\\text{ MJ kg}^{-1}$ at an input power of $800\\text{ MW}$, outputting $300\\text{ MW}$ of electrical power and losing $360\\text{ MW}$ in hot exhaust gases.",
    parts: [
      {
        partId: "a",
        prompt: "Determine the thermal power lost to cooling water and mechanical friction.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "frictionThermalLossMW",
        expectedAnswer: fmt3(oth2, "MW"),
        workingSteps: [`P_other = 800 − 300 − 360 = ${fmt3(oth2, "MW")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the percentage efficiency of the power plant.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "efficiencyPct",
        expectedAnswer: fmt3(eff2, "%"),
        workingSteps: [`η = (300 / 800) × 100% = ${fmt3(eff2, "%")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the mass of fuel burned per second.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "fuelMassRateKgS",
        expectedAnswer: fmt3(rate2, "kg s⁻¹"),
        workingSteps: [`Δm / Δt = 800 MW / 50.0 MJ kg⁻¹ = ${fmt3(rate2, "kg s⁻¹")}`],
      },
      {
        partId: "d",
        prompt: "State how a Sankey diagram visually encodes energy conservation.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "sankeyWidthAnchor",
        expectedAnswer: `In a Sankey diagram, ${sankAnc}.`,
        workingSteps: [`${sankAnc}.`],
      },
    ],
    workedSolution: `(a) $P_{\\text{cool}} = ${fmt3(oth2, "MW")}$. (b) $\\eta = ${fmt3(eff2)}\\%$. (c) $\\Delta m/\\Delta t = ${fmt3(rate2, "kg s⁻¹")}$. (d) ${sankAnc}.`,
    markScheme: [
      { code: "A1", criterion: `Applies energy conservation to find ${fmt3(oth2, "MW")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies η = P_output / P_input.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains efficiency ${fmt3(eff2, "%")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Divides input power (not electrical output) by specific energy.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains mass burn rate ${fmt3(rate2, "kg s⁻¹")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States arrow width is proportional to energy or power flow.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States sum of output widths equals input width (${sankAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (8 marks, SL): Spring elastic PE E_H + ramp + non-conservative friction
  const s3: Record<string, unknown> = {
    kind: "ib-a3-sankey-fuel-energy-balance",
    mode: "spring-nonconservative",
    springConstantNm: 1000,
    compressionM: 0.3,
    massKg: 2.5,
    rampRiseM: 1.0,
    resistiveLossJ: 5.5,
  };
  const q3 = solveKind("ib-a3-sankey-fuel-energy-balance", s3);
  const eh3 = numVal(q3, "elasticPeEHJ");
  const ep3 = numVal(q3, "gravPeGainJ");
  const v3 = numVal(q3, "finalSpeedMs");
  const ncAnc = strVal(q3, "nonConservativeWorkAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a3-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a3-sankey-fuel-energy-balance"],
    templateArchetype: "ib-a3-sankey-fuel-energy-balance",
    seed: baseSeed + 2,
    syllabi: ibTags("A.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "mechanics",
    scenarioSpec: s3,
    hiddenQuantities: ["elasticPeEHJ", "gravPeGainJ", "finalKeJ", "finalSpeedMs", "nonConservativeWorkAnchor"],
    requiredGivens: [
      { name: "springConstantNm", value: 1000, unit: "N m⁻¹", source: "either" },
      { name: "compressionM", value: 0.3, unit: "m", source: "either" },
      { name: "massKg", value: 2.5, unit: "kg", source: "either" },
      { name: "rampRiseM", value: 1.0, unit: "m", source: "either" },
      { name: "resistiveLossJ", value: 5.5, unit: "J", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess elastic potential energy gravitational gain final speed and non-conservative work interpretation",
      subpartStrategy: [
        "Calculate initial elastic potential energy stored in the compressed spring",
        "Calculate increase in gravitational potential energy up the track",
        "Calculate final block speed accounting for resistive dissipation",
        "Explain the change in total mechanical energy in terms of non-conservative work",
      ],
    },
    stem: "A horizontal spring ($k = 1000\\text{ N m}^{-1}$) compressed by $\\Delta x = 0.300\\text{ m}$ launches a $2.50\\text{ kg}$ block up a track to a plateau $1.00\\text{ m}$ higher ($g = 9.8\\text{ m s}^{-2}$). Resistive forces dissipate $5.50\\text{ J}$ along the track.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the elastic potential energy $E_{\\text{H}} = \\frac{1}{2}k(\\Delta x)^2$ initially stored in the spring.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "elasticPeEHJ",
        expectedAnswer: fmt3(eh3, "J"),
        workingSteps: [`E_H = ½(1000)(0.300)² = ${fmt3(eh3, "J")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the increase in gravitational potential energy $\\Delta E_{\\text{p}}$ of the block.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "gravPeGainJ",
        expectedAnswer: fmt3(ep3, "J"),
        workingSteps: [`ΔE_p = 2.50 × 9.8 × 1.00 = ${fmt3(ep3, "J")}`],
      },
      {
        partId: "c",
        prompt: "Determine the speed of the block as it reaches the upper plateau.",
        marks: 2,
        dependsOnPartIds: ["a", "b"],
        targetMode: "quantitative",
        targetQuantityKey: "finalSpeedMs",
        expectedAnswer: fmt3(v3, "m s⁻¹"),
        workingSteps: [`E_k = ${fmt3(eh3)} − ${fmt3(ep3)} − 5.50 = ${fmt3(numVal(q3, "finalKeJ"), "J")}`, `v = √(2E_k/2.50) = ${fmt3(v3, "m s⁻¹")}`],
      },
      {
        partId: "d",
        prompt: "Explain how the work done by the non-conservative resistive force accounts for the change in total mechanical energy of the system.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "nonConservativeWorkAnchor",
        expectedAnswer: `Total energy is conserved, and ${ncAnc}.`,
        workingSteps: [`${ncAnc}.`],
      },
    ],
    workedSolution: `(a) $E_{\\text{H}} = ${fmt3(eh3, "J")}$. (b) $\\Delta E_{\\text{p}} = ${fmt3(ep3, "J")}$. (c) $v = ${fmt3(v3, "m s⁻¹")}$. (d) ${ncAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies E_H = ½k(Δx)².", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains E_H = ${fmt3(eh3, "J")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies ΔE_p = mgΔh with g = 9.8 m s⁻².", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains ΔE_p = ${fmt3(ep3, "J")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Computes E_k = E_H − ΔE_p − 5.50 J and applies v = √(2E_k/m).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains final speed ${fmt3(v3, "m s⁻¹")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Identifies negative work done by friction converting mechanical energy into thermal energy.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States ${ncAnc}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (9 marks, SL): Fuel volumetric energy density + Sankey power plant synthesis
  const s4: Record<string, unknown> = {
    kind: "ib-a3-sankey-fuel-energy-balance",
    mode: "sankey-fuel",
    inputPowerMW: 500,
    usefulPowerMW: 190,
    exhaustLossMW: 210,
    fuelSpecificEnergyMJkg: 44,
    fuelDensityKgM3: 850,
  };
  const q4 = solveKind("ib-a3-sankey-fuel-energy-balance", s4);
  const volEd4 = numVal(q4, "volumetricEnergyDensityGJM3");
  const rate4 = numVal(q4, "fuelMassRateKgS");
  const eff4 = numVal(q4, "efficiencyPct");
  const fuelAnc = strVal(q4, "fuelEnergyDensityAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-a3-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-a3-sankey-fuel-energy-balance"],
    templateArchetype: "ib-a3-sankey-fuel-energy-balance",
    seed: baseSeed + 3,
    syllabi: ibTags("A.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "mechanics",
    scenarioSpec: s4,
    hiddenQuantities: ["volumetricEnergyDensityGJM3", "fuelMassRateKgS", "efficiencyPct", "frictionThermalLossMW", "fuelEnergyDensityAnchor"],
    requiredGivens: [
      { name: "inputPowerMW", value: 500, unit: "MW", source: "either" },
      { name: "usefulPowerMW", value: 190, unit: "MW", source: "either" },
      { name: "fuelSpecificEnergyMJkg", value: 44, unit: "MJ kg⁻¹", source: "stem" },
      { name: "fuelDensityKgM3", value: 850, unit: "kg m⁻³", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess fuel volumetric energy density specific energy distinction plant efficiency and burn rate",
      subpartStrategy: [
        "Distinguish volumetric energy density from specific energy with SI units",
        "Calculate volumetric energy density of liquid fuel oil",
        "Calculate overall station efficiency from the Sankey power flows",
        "Determine mass of fuel consumed each second",
      ],
    },
    stem: "A coastal generating station burns liquid fuel oil of specific energy $44.0\\text{ MJ kg}^{-1}$ and density $850\\text{ kg m}^{-3}$. Its Sankey diagram shows $500\\text{ MW}$ fuel input, $190\\text{ MW}$ electrical output, and $210\\text{ MW}$ exhaust heat loss.",
    parts: [
      {
        partId: "a",
        prompt: "Distinguish between the volumetric energy density and the specific energy of a fuel, stating the SI unit of each.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "fuelEnergyDensityAnchor",
        expectedAnswer: `The two quantities differ because ${fuelAnc}.`,
        workingSteps: [`${fuelAnc}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the volumetric energy density of this fuel oil in $\\text{GJ m}^{-3}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "volumetricEnergyDensityGJM3",
        expectedAnswer: fmt3(volEd4, "GJ m⁻³"),
        workingSteps: [`(44.0 MJ kg⁻¹)(850 kg m⁻³) = 37400 MJ m⁻³ = ${fmt3(volEd4, "GJ m⁻³")}`],
      },
      {
        partId: "c",
        prompt: "Determine the percentage efficiency of the generating station.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "efficiencyPct",
        expectedAnswer: fmt3(eff4, "%"),
        workingSteps: [`η = (190 / 500) × 100% = ${fmt3(eff4, "%")}`],
      },
      {
        partId: "d",
        prompt: "Calculate the mass of fuel oil burned per second to sustain this $500\\text{ MW}$ thermal input.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "fuelMassRateKgS",
        expectedAnswer: fmt3(rate4, "kg s⁻¹"),
        workingSteps: [`Δm/Δt = 500 × 10⁶ / (44.0 × 10⁶) = ${fmt3(rate4, "kg s⁻¹")}`],
      },
    ],
    workedSolution: `(a) ${fuelAnc}. (b) Energy density $= ${fmt3(volEd4, "GJ m⁻³")}$. (c) $\\eta = ${fmt3(eff4)}\\%$. (d) $\\Delta m/\\Delta t = ${fmt3(rate4, "kg s⁻¹")}$.`,
    markScheme: [
      { code: "B1", criterion: "Defines volumetric energy density as energy per unit volume (J m⁻³).", marks: 1, partId: "a" },
      { code: "B2", criterion: `Defines specific energy as energy per unit mass (J kg⁻¹) (${fuelAnc}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Multiplies specific energy by density ρ = 850 kg m⁻³.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains ${fmt3(volEd4, "GJ m⁻³")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies η = P_output / P_input.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains efficiency ${fmt3(eff4, "%")}.`, marks: 1, partId: "c" },
      { code: "M1", criterion: "Recognizes input power = (Δm/Δt) × specific energy.", marks: 1, partId: "d" },
      { code: "M2", criterion: "Substitutes 500 MW and 44.0 MJ kg⁻¹ consistently.", marks: 1, partId: "d" },
      { code: "A1", criterion: `Obtains mass rate ${fmt3(rate4, "kg s⁻¹")}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildB5Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. Potentiometer circuit analysis (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-b5-cells-solar-nonohmic",
    mode: "potentiometer",
    emfV: 9.0,
    wireLengthM: 1.0,
    sliderPosM: 0.6,
    wireTotalOhm: 15.0,
  };
  const q1 = solveKind("ib-b5-cells-solar-nonohmic", s1);
  const vOut1 = numVal(q1, "vOutV");
  const cur1 = numVal(q1, "wireCurrentA");
  const potAnc = strVal(q1, "potentiometerControlAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-b5-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-b5-cells-solar-nonohmic"],
    templateArchetype: "ib-b5-cells-solar-nonohmic",
    seed: baseSeed,
    syllabi: ibTags("B.5-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "circuits",
    scenarioSpec: s1,
    hiddenQuantities: ["vOutV", "wireCurrentA", "segmentOhm", "potentiometerControlAnchor"],
    requiredGivens: [
      { name: "emfV", value: 9.0, unit: "V", source: "either" },
      { name: "wireLengthM", value: 1.0, unit: "m", source: "either" },
      { name: "sliderPosM", value: 0.6, unit: "m", source: "either" },
      { name: "wireTotalOhm", value: 15.0, unit: "Ω", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess slide-wire potentiometer current output potential difference and smooth voltage control",
      subpartStrategy: [
        "Calculate steady current flowing along the uniform resistance wire",
        "Determine potential difference read by the ideal voltmeter across the selected wire length",
        "Explain how a potentiometer varies potential difference smoothly across its full range",
      ],
    },
    stem: "A uniform resistance wire AB of length $1.00\\text{ m}$ and total resistance $15.0\\text{ }\\Omega$ is connected across an ideal $9.00\\text{ V}$ cell to form a slide-wire potentiometer. The sliding contact J sits at $x = 0.600\\text{ m}$ from end A.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the direct current flowing through the uniform resistance wire.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "wireCurrentA",
        expectedAnswer: fmt3(cur1, "A"),
        workingSteps: [`I = ε / R = 9.00 / 15.0 = ${fmt3(cur1, "A")}`],
      },
      {
        partId: "b",
        prompt: "Determine the potential difference displayed by the ideal voltmeter across AJ.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "vOutV",
        expectedAnswer: fmt3(vOut1, "V"),
        workingSteps: [`V_out = 9.00 × (0.600 / 1.00) = ${fmt3(vOut1, "V")}`],
      },
      {
        partId: "c",
        prompt: "Outline how moving contact J from A to B allows continuous control of the output potential difference.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "potentiometerControlAnchor",
        expectedAnswer: `Continuous control works because ${potAnc}.`,
        workingSteps: [`${potAnc}.`],
      },
    ],
    workedSolution: `(a) $I = ${fmt3(cur1, "A")}$. (b) $V_{\\text{out}} = ${fmt3(vOut1, "V")}$. (c) ${potAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies I = ε / R_total (ideal voltmeter draws zero current).", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains I = ${fmt3(cur1, "A")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies uniform potential drop V_out = ε(x/L).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains V_out = ${fmt3(vOut1, "V")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Notes resistance of uniform wire is directly proportional to length x.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States ${potAnc}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Non-ohmic filament vs thermistor microscopic physics (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-b5-cells-solar-nonohmic",
    mode: "nonohmic-iv",
    deviceType: "filament-lamp",
    v1V: 2.0,
    i1A: 0.5,
    v2V: 12.0,
    i2A: 1.5,
  };
  const q2 = solveKind("ib-b5-cells-solar-nonohmic", s2);
  const r1 = numVal(q2, "r1Ohm");
  const r2 = numVal(q2, "r2Ohm");
  const p2 = numVal(q2, "power2W");
  const filAnc = strVal(q2, "filamentNonOhmicAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-b5-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-b5-cells-solar-nonohmic"],
    templateArchetype: "ib-b5-cells-solar-nonohmic",
    seed: baseSeed + 1,
    syllabi: ibTags("B.5-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "circuits",
    scenarioSpec: s2,
    hiddenQuantities: ["r1Ohm", "r2Ohm", "power2W", "filamentNonOhmicAnchor"],
    requiredGivens: [
      { name: "v1V", value: 2.0, unit: "V", source: "either" },
      { name: "i1A", value: 0.5, unit: "A", source: "either" },
      { name: "v2V", value: 12.0, unit: "V", source: "either" },
      { name: "i2A", value: 1.5, unit: "A", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess non-ohmic filament lamp resistance at two points power dissipation and microscopic heating mechanism",
      subpartStrategy: [
        "Calculate filament resistance at low voltage operating point",
        "Calculate filament resistance and electrical power dissipated at high voltage",
        "Explain microscopically why the metallic filament resistance increases with current",
      ],
    },
    stem: "The $I$–$V$ curve of a metallic filament lamp passes through $P_1 (2.00\\text{ V},\\,0.500\\text{ A})$ and $P_2 (12.0\\text{ V},\\,1.50\\text{ A})$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the electrical resistance of the filament at operating point $P_1$.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "r1Ohm",
        expectedAnswer: fmt3(r1, "Ω"),
        workingSteps: [`R₁ = 2.00 / 0.500 = ${fmt3(r1, "Ω")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the electrical resistance of the filament at operating point $P_2$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "r2Ohm",
        expectedAnswer: fmt3(r2, "Ω"),
        workingSteps: [`R₂ = 12.0 / 1.50 = ${fmt3(r2, "Ω")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the electrical power dissipated by the lamp at $P_2$.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "power2W",
        expectedAnswer: fmt3(p2, "W"),
        workingSteps: [`P₂ = V₂ I₂ = 12.0 × 1.50 = ${fmt3(p2, "W")}`],
      },
      {
        partId: "d",
        prompt: "Explain, in terms of charge carriers and lattice ions, why the filament is non-ohmic.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "filamentNonOhmicAnchor",
        expectedAnswer: `The filament is non-ohmic because ${filAnc}.`,
        workingSteps: [`${filAnc}.`],
      },
    ],
    workedSolution: `(a) $R_1 = ${fmt3(r1, "Ω")}$. (b) $R_2 = ${fmt3(r2, "Ω")}$. (c) $P_2 = ${fmt3(p2, "W")}$. (d) ${filAnc}.`,
    markScheme: [
      { code: "A1", criterion: `Computes R₁ = V₁/I₁ = ${fmt3(r1, "Ω")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Uses point ratio R₂ = V₂/I₂ rather than gradient ΔV/ΔI.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains R₂ = ${fmt3(r2, "Ω")}.`, marks: 1, partId: "b" },
      { code: "A1", criterion: `Computes P₂ = IV = ${fmt3(p2, "W")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States higher current increases power dissipation and filament temperature.", marks: 1, partId: "d" },
      { code: "B2", criterion: "Links higher temperature to greater lattice ion vibration amplitude and collision rate.", marks: 1, partId: "d" },
      { code: "B3", criterion: `Concludes R = V/I rises (${filAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (8 marks, SL): Photovoltaic solar panel I-V MPP + efficiency + cell comparison
  const s3: Record<string, unknown> = {
    kind: "ib-b5-cells-solar-nonohmic",
    mode: "solar-iv",
    vocV: 18.0,
    iscA: 4.5,
    vmpRatio: 0.8,
    impRatio: 0.88,
    panelAreaM2: 0.35,
    irradianceWm2: 850,
  };
  const q3 = solveKind("ib-b5-cells-solar-nonohmic", s3);
  const pMax3 = numVal(q3, "pMaxW");
  const rOpt3 = numVal(q3, "optimalLoadOhm");
  const eff3 = numVal(q3, "efficiencyPct");
  const solarAnc = strVal(q3, "solarVsChemicalAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-b5-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-b5-cells-solar-nonohmic"],
    templateArchetype: "ib-b5-cells-solar-nonohmic",
    seed: baseSeed + 2,
    syllabi: ibTags("B.5-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "circuits",
    scenarioSpec: s3,
    hiddenQuantities: ["pMaxW", "optimalLoadOhm", "efficiencyPct", "incidentPowerW", "solarVsChemicalAnchor"],
    requiredGivens: [
      { name: "vmpV", value: 14.4, unit: "V", source: "either" },
      { name: "impA", value: 3.96, unit: "A", source: "either" },
      { name: "panelAreaM2", value: 0.35, unit: "m²", source: "either" },
      { name: "irradianceWm2", value: 850, unit: "W m⁻²", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess photovoltaic maximum power point load matching panel efficiency and chemical cell comparison",
      subpartStrategy: [
        "Calculate maximum electrical output power from the shaded MPP rectangle",
        "Determine optimal external load resistance at the maximum power point",
        "Calculate overall solar-to-electrical conversion efficiency",
        "Compare advantages and disadvantages of solar cells versus chemical cells",
      ],
    },
    stem: "A rooftop photovoltaic module of active area $0.350\\text{ m}^2$ is illuminated by sunlight of intensity $850\\text{ W m}^{-2}$. From its $I$–$V$ curve, its maximum power point occurs at $V_{\\text{mp}} = 14.4\\text{ V}$ and $I_{\\text{mp}} = 3.96\\text{ A}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the maximum electrical power output represented by the shaded rectangle on the $I$–$V$ curve.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "pMaxW",
        expectedAnswer: fmt3(pMax3, "W"),
        workingSteps: [`P_max = 14.4 × 3.96 = ${fmt3(pMax3, "W")}`],
      },
      {
        partId: "b",
        prompt: "Determine the optimal external load resistance that draws this maximum power.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "optimalLoadOhm",
        expectedAnswer: fmt3(rOpt3, "Ω"),
        workingSteps: [`R = 14.4 / 3.96 = ${fmt3(rOpt3, "Ω")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the percentage efficiency of the solar module.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "efficiencyPct",
        expectedAnswer: fmt3(eff3, "%"),
        workingSteps: [`P_in = 850 × 0.350 = ${fmt3(numVal(q3, "incidentPowerW"), "W")}`, `η = (${fmt3(pMax3)} / ${fmt3(numVal(q3, "incidentPowerW"))}) × 100% = ${fmt3(eff3, "%")}`],
      },
      {
        partId: "d",
        prompt: "Compare one advantage and one limitation of using solar cells instead of chemical cells to power a remote monitoring station.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "solarVsChemicalAnchor",
        expectedAnswer: `Comparing the two sources, ${solarAnc}.`,
        workingSteps: [`${solarAnc}.`],
      },
    ],
    workedSolution: `(a) $P_{\\max} = ${fmt3(pMax3, "W")}$. (b) $R = ${fmt3(rOpt3, "Ω")}$. (c) $\\eta = ${fmt3(eff3)}\\%$. (d) ${solarAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies P = V_mp I_mp.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains P_max = ${fmt3(pMax3, "W")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies R = V_mp / I_mp.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains optimal load ${fmt3(rOpt3, "Ω")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Computes incident solar power I × A = 298 W and divides P_max by P_in.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains efficiency ${fmt3(eff3, "%")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Identifies renewable fuel-free solar operation as advantage and darkness/weather intermittency as limitation.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Contrasts with chemical cell portability/on-demand emf (${solarAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (9 marks, SL): NTC thermistor non-ohmic curve + mobility & resistance origin
  const s4: Record<string, unknown> = {
    kind: "ib-b5-cells-solar-nonohmic",
    mode: "nonohmic-iv",
    deviceType: "ntc-thermistor",
    v1V: 3.0,
    i1A: 0.2,
    v2V: 9.0,
    i2A: 1.8,
  };
  const q4 = solveKind("ib-b5-cells-solar-nonohmic", s4);
  const r1_4 = numVal(q4, "r1Ohm");
  const r2_4 = numVal(q4, "r2Ohm");
  const p2_4 = numVal(q4, "power2W");
  const thermAnc = strVal(q4, "thermistorNonOhmicAnchor");
  const mobAnc = strVal(q4, "conductorInsulatorMobilityAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-b5-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-b5-cells-solar-nonohmic"],
    templateArchetype: "ib-b5-cells-solar-nonohmic",
    seed: baseSeed + 3,
    syllabi: ibTags("B.5-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "circuits",
    scenarioSpec: s4,
    hiddenQuantities: ["r1Ohm", "r2Ohm", "power2W", "thermistorNonOhmicAnchor", "conductorInsulatorMobilityAnchor"],
    requiredGivens: [
      { name: "v1V", value: 3.0, unit: "V", source: "either" },
      { name: "i1A", value: 0.2, unit: "A", source: "either" },
      { name: "v2V", value: 9.0, unit: "V", source: "either" },
      { name: "i2A", value: 1.8, unit: "A", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess NTC thermistor resistance drop self-heating power and microscopic charge-carrier mobility contrast",
      subpartStrategy: [
        "Calculate thermistor resistance at low current and at high current",
        "Calculate thermal power dissipated at the higher current point",
        "Explain microscopically why an NTC thermistor resistance falls as it warms up",
        "Distinguish metallic conductors from electrical insulators in terms of charge-carrier mobility",
      ],
    },
    stem: "An NTC semiconductor thermistor produces the upward-curving $I$–$V$ graph passing through $P_1 (3.00\\text{ V},\\,0.200\\text{ A})$ and $P_2 (9.00\\text{ V},\\,1.80\\text{ A})$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the thermistor's resistance at $P_1$ and at $P_2$, showing that resistance decreases as current increases.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "r2Ohm",
        expectedAnswer: `At P₁, R₁ = ${fmt3(r1_4, "Ω")}; at P₂, R₂ = ${fmt3(r2_4, "Ω")}.`,
        workingSteps: [`R₁ = 3.00 / 0.200 = ${fmt3(r1_4, "Ω")}`, `R₂ = 9.00 / 1.80 = ${fmt3(r2_4, "Ω")}`],
      },
      {
        partId: "b",
        prompt: "Determine the rate of thermal energy transfer in the thermistor at $P_2$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "power2W",
        expectedAnswer: fmt3(p2_4, "W"),
        workingSteps: [`P = V₂ I₂ = 9.00 × 1.80 = ${fmt3(p2_4, "W")}`],
      },
      {
        partId: "c",
        prompt: "Explain why self-heating causes the resistance of an NTC thermistor to decrease whereas a metallic filament's resistance increases.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "thermistorNonOhmicAnchor",
        expectedAnswer: `In contrast to metals, ${thermAnc}.`,
        workingSteps: [`${thermAnc}.`],
      },
      {
        partId: "d",
        prompt: "Explain the difference between an electrical conductor and an electrical insulator in terms of charge-carrier mobility.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "conductorInsulatorMobilityAnchor",
        expectedAnswer: `Microscopically, ${mobAnc}.`,
        workingSteps: [`${mobAnc}.`],
      },
    ],
    workedSolution: `(a) $R_1 = ${fmt3(r1_4, "Ω")}$, $R_2 = ${fmt3(r2_4, "Ω")}$. (b) $P_2 = ${fmt3(p2_4, "W")}$. (c) ${thermAnc}. (d) ${mobAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies R = V/I at both points.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains R₁ = ${fmt3(r1_4, "Ω")}.`, marks: 1, partId: "a" },
      { code: "A2", criterion: `Obtains R₂ = ${fmt3(r2_4, "Ω")} (< R₁).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies P = IV.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains power ${fmt3(p2_4, "W")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States thermal excitation frees many additional charge carriers in the semiconductor.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Notes carrier increase outweighs lattice vibration scattering (${thermAnc}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Identifies delocalized mobile carriers in conductors.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Contrasts with tightly bound immobile electrons in insulators (${mobAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildC1Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. SL stacked x-t / v-t / a-t graphs (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-c1-shm-phase-angle-graphs",
    mode: "stacked-kinematics-sl",
    amplitudeX0Cm: 10.0,
    periodS: 1.6,
  };
  const q1 = solveKind("ib-c1-shm-phase-angle-graphs", s1);
  const w1 = numVal(q1, "omegaRadS");
  const aMax1 = numVal(q1, "aMaxMs2");
  const phaseAnc = strVal(q1, "phaseLeadStackedAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c1-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c1-shm-phase-angle-graphs"],
    templateArchetype: "ib-c1-shm-phase-angle-graphs",
    seed: baseSeed,
    syllabi: ibTags("C.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "optics-shm",
    scenarioSpec: s1,
    hiddenQuantities: ["omegaRadS", "aMaxMs2", "vMaxMs", "phaseLeadStackedAnchor"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 10.0, unit: "cm", source: "either" },
      { name: "periodS", value: 1.6, unit: "s", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL stacked SHM displacement velocity and acceleration phase relationships and peak acceleration",
      subpartStrategy: [
        "Calculate angular frequency from the period shown on the stacked graphs",
        "Determine maximum magnitude of acceleration using a = -omega squared x",
        "Describe phase relationships among displacement velocity and acceleration graphs",
      ],
    },
    stem: "The stacked graphs represent the displacement $x$, velocity $v$, and acceleration $a$ of a particle undergoing simple harmonic motion with amplitude $x_0 = 10.0\\text{ cm}$ and period $T = 1.60\\text{ s}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the angular frequency $\\omega$ of the oscillation.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "omegaRadS",
        expectedAnswer: fmt3(w1, "rad s⁻¹"),
        workingSteps: [`ω = 2π / 1.60 = ${fmt3(w1, "rad s⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the maximum magnitude of the particle's acceleration.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "aMaxMs2",
        expectedAnswer: fmt3(aMax1, "m s⁻²"),
        workingSteps: [`a_max = ω² x₀ = (${fmt3(w1)})²(0.100) = ${fmt3(aMax1, "m s⁻²")}`],
      },
      {
        partId: "c",
        prompt: "Describe the phase relationships between $x(t)$, $v(t)$, and $a(t)$ visible in the stacked graphs.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "phaseLeadStackedAnchor",
        expectedAnswer: `Comparing the stacked waveforms, ${phaseAnc}.`,
        workingSteps: [`${phaseAnc}.`],
      },
    ],
    workedSolution: `(a) $\\omega = ${fmt3(w1, "rad s⁻¹")}$. (b) $a_{\\max} = ${fmt3(aMax1, "m s⁻²")}$. (c) ${phaseAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies ω = 2π/T.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains ω = ${fmt3(w1, "rad s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies a_max = ω²x₀ with x₀ = 0.100 m.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains a_max = ${fmt3(aMax1, "m s⁻²")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States velocity leads displacement by T/4 (π/2 rad).", marks: 1, partId: "c" },
      { code: "B2", criterion: `States acceleration is in antiphase with displacement (${phaseAnc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Extended SL Paper 2 (8 marks, SL): SHM conditions, minus sign & qualitative energy cycle
  const s2: Record<string, unknown> = {
    kind: "ib-c1-shm-phase-angle-graphs",
    mode: "energy-cycle-sl",
    amplitudeX0Cm: 12.0,
    periodS: 0.8,
  };
  const q2 = solveKind("ib-c1-shm-phase-angle-graphs", s2);
  const fOsc2 = numVal(q2, "freqHz");
  const fEn2 = numVal(q2, "energyOscFreqHz");
  const condAnc = strVal(q2, "shmConditionsAnchor");
  const minAnc = strVal(q2, "minusSignAnchor");
  const enAnc = strVal(q2, "energyCycleQualAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c1-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c1-shm-phase-angle-graphs"],
    templateArchetype: "ib-c1-shm-phase-angle-graphs",
    seed: baseSeed + 1,
    syllabi: ibTags("C.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "optics-shm",
    scenarioSpec: s2,
    hiddenQuantities: ["freqHz", "energyOscFreqHz", "shmConditionsAnchor", "minusSignAnchor", "energyCycleQualAnchor"],
    requiredGivens: [
      { name: "periodS", value: 0.8, unit: "s", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess SL SHM defining conditions minus sign meaning and qualitative energy cycle frequency",
      subpartStrategy: [
        "State the defining physical conditions for simple harmonic motion",
        "Explain the physical meaning of the negative sign in a equals minus omega squared x",
        "Calculate the oscillation frequency of kinetic energy from the mechanical period",
        "Describe qualitatively how kinetic potential and total energies vary during one cycle",
      ],
    },
    stem: "An undamped horizontal mass–spring oscillator completes one full simple harmonic oscillation every $T = 0.800\\text{ s}$ with amplitude $x_0 = 12.0\\text{ cm}$.",
    parts: [
      {
        partId: "a",
        prompt: "State the conditions required for a particle to undergo simple harmonic motion.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "shmConditionsAnchor",
        expectedAnswer: `By definition, ${condAnc}.`,
        workingSteps: [`${condAnc}.`],
      },
      {
        partId: "b",
        prompt: "Explain the significance of the minus sign in the defining equation $a = -\\omega^2 x$.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "minusSignAnchor",
        expectedAnswer: `Physically, ${minAnc}.`,
        workingSteps: [`${minAnc}.`],
      },
      {
        partId: "c",
        prompt: "Calculate the frequency with which the kinetic energy of the oscillating mass reaches maximum values.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "energyOscFreqHz",
        expectedAnswer: fmt3(fEn2, "Hz"),
        workingSteps: [`f = 1 / 0.800 = ${fmt3(fOsc2, "Hz")}`, `f_energy = 2f = ${fmt3(fEn2, "Hz")}`],
      },
      {
        partId: "d",
        prompt: "Describe qualitatively how kinetic energy, potential energy, and total mechanical energy vary across one complete cycle.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "energyCycleQualAnchor",
        expectedAnswer: `Over one cycle, ${enAnc}.`,
        workingSteps: [`${enAnc}.`],
      },
    ],
    workedSolution: `(a) ${condAnc}. (b) ${minAnc}. (c) $f = ${fmt3(fOsc2, "Hz")}$ so $f_{E_k} = 2f = ${fmt3(fEn2, "Hz")}$. (d) ${enAnc}.`,
    markScheme: [
      { code: "B1", criterion: "States acceleration is proportional to displacement from equilibrium.", marks: 1, partId: "a" },
      { code: "B2", criterion: `States restoring direction towards equilibrium (${condAnc}).`, marks: 1, partId: "a" },
      { code: "B1", criterion: "Notes acceleration vector always opposes displacement vector.", marks: 1, partId: "b" },
      { code: "B2", criterion: `Links minus sign to restoring nature towards equilibrium (${minAnc}).`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Finds oscillator frequency f = 1/T = 1.25 Hz and doubles for two equilibrium passes per cycle.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains energy frequency ${fmt3(fEn2, "Hz")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Identifies max E_k / zero E_p at x = 0 and max E_p / zero E_k at ±x₀.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States total energy remains constant (${enAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 3. HL Phase-angle kinematics (7 marks, HL)
  const s3: Record<string, unknown> = {
    kind: "ib-c1-shm-phase-angle-graphs",
    mode: "phase-angle-hl",
    amplitudeX0Cm: 8.0,
    omegaRadS: 5.0,
    phasePhiRad: 1.0472,
    evalTimeS: 0.2,
    massKg: 0.25,
  };
  const q3 = solveKind("ib-c1-shm-phase-angle-graphs", s3);
  const xInit3 = numVal(q3, "xInitialCm");
  const xT3 = numVal(q3, "xAtTCm");
  const vT3 = numVal(q3, "vAtTMs");
  const phiAnc3 = strVal(q3, "phaseAngleMeaningAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c1-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c1-shm-phase-angle-graphs"],
    templateArchetype: "ib-c1-shm-phase-angle-graphs",
    seed: baseSeed + 2,
    syllabi: ibTags("C.1-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "optics-shm",
    scenarioSpec: s3,
    hiddenQuantities: ["xInitialCm", "xAtTCm", "vAtTMs", "phaseAngleMeaningAnchor"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 8.0, unit: "cm", source: "either" },
      { name: "omegaRadS", value: 5.0, unit: "rad s⁻¹", source: "either" },
      { name: "phasePhiRad", value: 1.0472, unit: "rad", source: "either" },
      { name: "evalTimeS", value: 0.2, unit: "s", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess HL sinusoidal SHM displacement and velocity equations with non-zero phase angle in radians",
      subpartStrategy: [
        "Determine initial displacement at zero time from amplitude and phase angle",
        "Calculate displacement at the specified time in radians",
        "Calculate instantaneous velocity at the specified time using cosine phase equation",
        "Outline how a positive phase angle shifts the displacement-time graph",
      ],
    },
    stem: "An HL oscillator obeys $x = x_0 \\sin(\\omega t + \\phi)$ with amplitude $x_0 = 8.00\\text{ cm}$, angular frequency $\\omega = 5.00\\text{ rad s}^{-1}$, and phase angle $\\phi = 1.05\\text{ rad}$ ($\\pi/3$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the initial displacement $x(0)$ at $t = 0$.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "xInitialCm",
        expectedAnswer: fmt3(xInit3, "cm"),
        workingSteps: [`x(0) = 8.00 sin(1.047) = ${fmt3(xInit3, "cm")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the displacement $x$ at $t = 0.200\\text{ s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "xAtTCm",
        expectedAnswer: fmt3(xT3, "cm"),
        workingSteps: [`ωt + ϕ = 1.00 + 1.047 = 2.047 rad`, `x = 8.00 sin(2.047) = ${fmt3(xT3, "cm")}`],
      },
      {
        partId: "c",
        prompt: "Using $v = \\omega x_0 \\cos(\\omega t + \\phi)$, calculate the velocity $v$ at $t = 0.200\\text{ s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "vAtTMs",
        expectedAnswer: fmt3(vT3, "m s⁻¹"),
        workingSteps: [`v = (5.00)(0.0800) cos(2.047) = ${fmt3(vT3, "m s⁻¹")}`],
      },
      {
        partId: "d",
        prompt: "Outline the graphical effect of the positive phase angle $\\phi$ compared with $x = x_0 \\sin(\\omega t)$.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "phaseAngleMeaningAnchor",
        expectedAnswer: `On the x–t graph, ${phiAnc3}.`,
        workingSteps: [`${phiAnc3}.`],
      },
    ],
    workedSolution: `(a) $x(0) = ${fmt3(xInit3, "cm")}$. (b) $x(0.200) = ${fmt3(xT3, "cm")}$. (c) $v(0.200) = ${fmt3(vT3, "m s⁻¹")}$. (d) ${phiAnc3}.`,
    markScheme: [
      { code: "A1", criterion: `Evaluates x(0) = 8.00 sin(π/3) = ${fmt3(xInit3, "cm")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Evaluates total phase ωt + ϕ = 2.047 rad in radians.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains x = ${fmt3(xT3, "cm")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies v = ωx₀ cos(ωt + ϕ) with x₀ = 0.0800 m.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains v = ${fmt3(vT3, "m s⁻¹")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States curve shifts leftwards (earlier in time) by ϕ/ω.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Notes non-zero initial displacement (${phiAnc3}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 4. Extended HL Paper 2 (9 marks, HL): Phase angle + quantitative energy E_T, E_p, E_k
  const s4: Record<string, unknown> = {
    kind: "ib-c1-shm-phase-angle-graphs",
    mode: "phase-angle-hl",
    amplitudeX0Cm: 14.0,
    omegaRadS: 4.5,
    phasePhiRad: 0.5236,
    evalTimeS: 0.25,
    massKg: 0.3,
  };
  const q4 = solveKind("ib-c1-shm-phase-angle-graphs", s4);
  const xT4 = numVal(q4, "xAtTCm");
  const et4 = numVal(q4, "totalEnergyMJ");
  const ep4 = numVal(q4, "epAtTMJ");
  const ek4 = numVal(q4, "ekAtTMJ");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c1-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c1-shm-phase-angle-graphs"],
    templateArchetype: "ib-c1-shm-phase-angle-graphs",
    seed: baseSeed + 3,
    syllabi: ibTags("C.1-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "optics-shm",
    scenarioSpec: s4,
    hiddenQuantities: ["xAtTCm", "totalEnergyMJ", "epAtTMJ", "ekAtTMJ", "vAtTMs"],
    requiredGivens: [
      { name: "amplitudeX0Cm", value: 14.0, unit: "cm", source: "either" },
      { name: "omegaRadS", value: 4.5, unit: "rad s⁻¹", source: "either" },
      { name: "phasePhiRad", value: 0.5236, unit: "rad", source: "either" },
      { name: "evalTimeS", value: 0.25, unit: "s", source: "stem" },
      { name: "massKg", value: 0.3, unit: "kg", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess HL phase-angle displacement total SHM energy instantaneous potential energy and kinetic energy",
      subpartStrategy: [
        "Calculate displacement from x equals x zero sine omega t plus phi in radians",
        "Calculate constant total mechanical energy in millijoules",
        "Calculate instantaneous potential energy at the evaluated displacement",
        "Deduce instantaneous kinetic energy from energy conservation",
      ],
    },
    stem: "A $0.300\\text{ kg}$ block executes HL simple harmonic motion given by $x = x_0 \\sin(\\omega t + \\phi)$ where $x_0 = 14.0\\text{ cm}$, $\\omega = 4.50\\text{ rad s}^{-1}$, and $\\phi = 0.524\\text{ rad}$ ($\\pi/6$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the block's displacement $x$ at $t = 0.250\\text{ s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "xAtTCm",
        expectedAnswer: fmt3(xT4, "cm"),
        workingSteps: [`ωt + ϕ = 4.50(0.250) + 0.5236 = 1.649 rad`, `x = 14.0 sin(1.649) = ${fmt3(xT4, "cm")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the total mechanical energy $E_{\\text{T}} = \\frac{1}{2}m\\omega^2 x_0^2$ in $\\text{mJ}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "totalEnergyMJ",
        expectedAnswer: fmt3(et4, "mJ"),
        workingSteps: [`E_T = ½(0.300)(4.50)²(0.140)² = ${fmt3(et4, "mJ")}`],
      },
      {
        partId: "c",
        prompt: "Determine the elastic potential energy $E_{\\text{p}} = \\frac{1}{2}m\\omega^2 x^2$ at $t = 0.250\\text{ s}$ in $\\text{mJ}$.",
        marks: 3,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "epAtTMJ",
        expectedAnswer: fmt3(ep4, "mJ"),
        workingSteps: [`x = ${fmt3(numVal(q4, "xAtTM"), "m")}`, `E_p = ½(0.300)(4.50)²x² = ${fmt3(ep4, "mJ")}`],
      },
      {
        partId: "d",
        prompt: "Deduce the kinetic energy $E_{\\text{k}}$ of the block at $t = 0.250\\text{ s}$ in $\\text{mJ}$.",
        marks: 2,
        dependsOnPartIds: ["b", "c"],
        targetMode: "quantitative",
        targetQuantityKey: "ekAtTMJ",
        expectedAnswer: fmt3(ek4, "mJ"),
        workingSteps: [`E_k = E_T − E_p = ${fmt3(et4)} − ${fmt3(ep4)} = ${fmt3(ek4, "mJ")}`],
      },
    ],
    workedSolution: `(a) $x = ${fmt3(xT4, "cm")}$. (b) $E_{\\text{T}} = ${fmt3(et4, "mJ")}$. (c) $E_{\\text{p}} = ${fmt3(ep4, "mJ")}$. (d) $E_{\\text{k}} = ${fmt3(ek4, "mJ")}$.`,
    markScheme: [
      { code: "M1", criterion: "Computes total phase in radians ωt + ϕ = 1.649 rad.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains x = ${fmt3(xT4, "cm")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies E_T = ½mω²x₀² in SI units.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains E_T = ${fmt3(et4, "mJ")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Converts x from part (a) into metres.", marks: 1, partId: "c" },
      { code: "M2", criterion: "Substitutes into E_p = ½mω²x².", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains E_p = ${fmt3(ep4, "mJ")}.`, marks: 1, partId: "c" },
      { code: "M1", criterion: "Applies E_k = E_T − E_p.", marks: 1, partId: "d" },
      { code: "A1", criterion: `Obtains E_k = ${fmt3(ek4, "mJ")}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildC2Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. Transverse y(x) & y(t) wave + particle motion direction (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-c2-wave-model-em-sound",
    mode: "transverse-particle",
    wavelengthCm: 32,
    periodMs: 20,
    amplitudeMm: 10,
    travelDirection: "right",
  };
  const q1 = solveKind("ib-c2-wave-model-em-sound", s1);
  const f1 = numVal(q1, "frequencyHz");
  const v1 = numVal(q1, "waveSpeedMs");
  const pDir1 = strVal(q1, "particleAtHalfLamAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c2-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c2-wave-model-em-sound"],
    templateArchetype: "ib-c2-wave-model-em-sound",
    seed: baseSeed,
    syllabi: ibTags("C.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "waves",
    scenarioSpec: s1,
    hiddenQuantities: ["frequencyHz", "waveSpeedMs", "particleAtHalfLamAnchor"],
    requiredGivens: [
      { name: "wavelengthCm", value: 32, unit: "cm", source: "either" },
      { name: "periodMs", value: 20, unit: "ms", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess transverse travelling wave frequency speed and instantaneous medium particle velocity direction",
      subpartStrategy: [
        "Calculate wave frequency from the particle oscillation period",
        "Determine travelling wave speed from wavelength and frequency",
        "Deduce instantaneous direction of motion of the marked particle as the wave travels right",
      ],
    },
    stem: "The coupled $y(x)$ and $y(t)$ graphs show a transverse wave travelling to the right along a stretched rope with wavelength $\\lambda = 32.0\\text{ cm}$ and period $T = 20.0\\text{ ms}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the frequency of the wave.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "frequencyHz",
        expectedAnswer: fmt3(f1, "Hz"),
        workingSteps: [`f = 1 / 0.0200 = ${fmt3(f1, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the speed of propagation of the wave along the rope.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "waveSpeedMs",
        expectedAnswer: fmt3(v1, "m s⁻¹"),
        workingSteps: [`v = fλ = 50.0 × 0.320 = ${fmt3(v1, "m s⁻¹")}`],
      },
      {
        partId: "c",
        prompt: "Deduce the instantaneous direction of motion of particle P (at $x = \\lambda/2$) at the instant shown.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "particleAtHalfLamAnchor",
        expectedAnswer: `Particle P is ${pDir1}.`,
        workingSteps: [`${pDir1}.`],
      },
    ],
    workedSolution: `(a) $f = ${fmt3(f1, "Hz")}$. (b) $v = ${fmt3(v1, "m s⁻¹")}$. (c) Particle P is ${pDir1}.`,
    markScheme: [
      { code: "M1", criterion: "Converts T = 20.0 ms = 0.0200 s and applies f = 1/T.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f = ${fmt3(f1, "Hz")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies v = fλ with λ = 0.320 m.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains v = ${fmt3(v1, "m s⁻¹")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Shifts waveform slightly rightwards to predict particle motion a short instant later.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Concludes particle P is ${pDir1}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Longitudinal sound wave compressions/rarefactions (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-c2-wave-model-em-sound",
    mode: "longitudinal-sound",
    frequencyHz: 425,
    soundSpeedMs: 340,
    amplitudeMm: 0.5,
  };
  const q2 = solveKind("ib-c2-wave-model-em-sound", s2);
  const lam2 = numVal(q2, "wavelengthM");
  const half2 = numVal(q2, "compressionToRarefactionM");
  const compAnc = strVal(q2, "compressionRarefactionAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c2-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c2-wave-model-em-sound"],
    templateArchetype: "ib-c2-wave-model-em-sound",
    seed: baseSeed + 1,
    syllabi: ibTags("C.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "waves",
    scenarioSpec: s2,
    hiddenQuantities: ["wavelengthM", "compressionToRarefactionM", "periodMs", "compressionRarefactionAnchor"],
    requiredGivens: [
      { name: "frequencyHz", value: 425, unit: "Hz", source: "either" },
      { name: "soundSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess longitudinal sound wavelength compression-rarefaction spacing and particle pressure physics",
      subpartStrategy: [
        "Calculate the wavelength of the sound wave in air",
        "Determine the spatial separation between a compression and an adjacent rarefaction",
        "Explain compressions and rarefactions in terms of particle displacement and pressure",
      ],
    },
    stem: "A signal generator drives a loudspeaker at $425\\text{ Hz}$, sending a longitudinal sound wave through air at $340\\text{ m s}^{-1}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the wavelength of the sound wave in air.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "wavelengthM",
        expectedAnswer: fmt3(lam2, "m"),
        workingSteps: [`λ = 340 / 425 = ${fmt3(lam2, "m")}`],
      },
      {
        partId: "b",
        prompt: "Determine the distance between the centre of a compression and the centre of the adjacent rarefaction.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "compressionToRarefactionM",
        expectedAnswer: fmt3(half2, "m"),
        workingSteps: [`d = λ / 2 = ${fmt3(lam2)} / 2 = ${fmt3(half2, "m")}`],
      },
      {
        partId: "c",
        prompt: "Distinguish between a compression and a rarefaction in terms of air particle spacing and local pressure.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "compressionRarefactionAnchor",
        expectedAnswer: `In a longitudinal sound wave, ${compAnc}.`,
        workingSteps: [`${compAnc}.`],
      },
    ],
    workedSolution: `(a) $\\lambda = ${fmt3(lam2, "m")}$. (b) $d = \\lambda/2 = ${fmt3(half2, "m")}$. (c) ${compAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies λ = v/f.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains λ = ${fmt3(lam2, "m")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Recognizes compression-to-rarefaction spacing equals λ/2.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains ${fmt3(half2, "m")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Describes compression as closer particle spacing / maximum pressure.", marks: 1, partId: "c" },
      { code: "B2", criterion: "Describes rarefaction as wider particle spacing / minimum pressure.", marks: 1, partId: "c" },
      { code: "B3", criterion: `Links particle oscillation direction parallel to propagation (${compAnc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (8 marks, SL): EM spectrum orders of magnitude + vacuum propagation + frequency
  const s3: Record<string, unknown> = {
    kind: "ib-c2-wave-model-em-sound",
    mode: "em-spectrum",
    emBand: "ultraviolet",
    emWavelengthMantissa: 2.5,
    emWavelengthExp: -8,
  };
  const q3 = solveKind("ib-c2-wave-model-em-sound", s3);
  const f3 = numVal(q3, "emFrequencyHz");
  const t3 = numVal(q3, "emPeriodS");
  const bandAnc3 = strVal(q3, "emBandAnchor");
  const mechAnc3 = strVal(q3, "mechVsEmAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c2-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c2-wave-model-em-sound"],
    templateArchetype: "ib-c2-wave-model-em-sound",
    seed: baseSeed + 2,
    syllabi: ibTags("C.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "waves",
    scenarioSpec: s3,
    hiddenQuantities: ["emFrequencyHz", "emPeriodS", "emBandAnchor", "mechVsEmAnchor"],
    requiredGivens: [
      { name: "emWavelengthM", value: 2.5e-8, unit: "m", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess electromagnetic spectrum classification frequency period and mechanical versus EM wave comparison",
      subpartStrategy: [
        "Identify the electromagnetic spectrum region from the wavelength order of magnitude",
        "Calculate the frequency of the radiation in vacuum",
        "Calculate the period of oscillation of the electric field",
        "Compare the physical nature of mechanical waves and electromagnetic waves",
      ],
    },
    stem: "A space telescope observes radiation in vacuum with wavelength $\\lambda = 2.50 \\times 10^{-8}\\text{ m}$ ($c = 3.00 \\times 10^8\\text{ m s}^{-1}$).",
    parts: [
      {
        partId: "a",
        prompt: "Identify the region of the electromagnetic spectrum to which this radiation belongs.",
        marks: 1,
        targetMode: "qualitative",
        targetQuantityKey: "emBandAnchor",
        expectedAnswer: `This wavelength lies in ${bandAnc3}.`,
        workingSteps: [`${bandAnc3}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the frequency of this radiation.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "emFrequencyHz",
        expectedAnswer: fmt3(f3, "Hz"),
        workingSteps: [`f = c / λ = (3.00 × 10⁸) / (2.50 × 10⁻⁸) = ${fmt3(f3, "Hz")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the time period of one oscillation of this wave.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "emPeriodS",
        expectedAnswer: fmt3(t3, "s"),
        workingSteps: [`T = 1 / f = ${fmt3(t3, "s")}`],
      },
      {
        partId: "d",
        prompt: "Distinguish between mechanical waves (such as sound) and electromagnetic waves in terms of their physical nature and propagation through space.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "mechVsEmAnchor",
        expectedAnswer: `Fundamentally, ${mechAnc3}.`,
        workingSteps: [`${mechAnc3}.`],
      },
    ],
    workedSolution: `(a) ${bandAnc3}. (b) $f = ${fmt3(f3, "Hz")}$. (c) $T = ${fmt3(t3, "s")}$. (d) ${mechAnc3}.`,
    markScheme: [
      { code: "A1", criterion: `Identifies ultraviolet (${bandAnc3}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies f = c/λ with c = 3.00 × 10⁸ m s⁻¹.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains f = ${fmt3(f3, "Hz")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies T = 1/f (or λ/c).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains T = ${fmt3(t3, "s")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States mechanical waves require a material medium and involve particle oscillations.", marks: 1, partId: "d" },
      { code: "B2", criterion: "States EM waves are transverse oscillating electric and magnetic fields.", marks: 1, partId: "d" },
      { code: "B3", criterion: `Notes EM waves propagate through vacuum at speed c (${mechAnc3}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (9 marks, SL): Wave energy transfer without net matter transport + leftward transverse wave
  const s4: Record<string, unknown> = {
    kind: "ib-c2-wave-model-em-sound",
    mode: "transverse-particle",
    wavelengthCm: 18,
    periodMs: 12,
    amplitudeMm: 5,
    travelDirection: "left",
  };
  const q4 = solveKind("ib-c2-wave-model-em-sound", s4);
  const f4 = numVal(q4, "frequencyHz");
  const v4 = numVal(q4, "waveSpeedMs");
  const pDir4 = strVal(q4, "particleAtHalfLamAnchor");
  const enMat4 = strVal(q4, "energyWithoutMatterAnchor");
  const trLong4 = strVal(q4, "transverseVsLongitudinalAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c2-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c2-wave-model-em-sound"],
    templateArchetype: "ib-c2-wave-model-em-sound",
    seed: baseSeed + 3,
    syllabi: ibTags("C.2-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "waves",
    scenarioSpec: s4,
    hiddenQuantities: ["frequencyHz", "waveSpeedMs", "particleAtHalfLamAnchor", "energyWithoutMatterAnchor", "transverseVsLongitudinalAnchor"],
    requiredGivens: [
      { name: "wavelengthCm", value: 18, unit: "cm", source: "either" },
      { name: "periodMs", value: 12, unit: "ms", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess leftward travelling wave kinematics particle motion direction and energy versus matter transfer",
      subpartStrategy: [
        "Calculate wave frequency and wave speed from coupled spatial and temporal profiles",
        "Deduce instantaneous velocity direction of the marked particle for a leftward-travelling wave",
        "Explain how travelling waves transfer energy without net displacement of the medium",
        "Contrast particle oscillation orientation in transverse versus longitudinal waves",
      ],
    },
    stem: "A transverse travelling wave moves to the left along a flexible cord with wavelength $\\lambda = 18.0\\text{ cm}$ and period $T = 12.0\\text{ ms}$, as represented by the $y(x)$ and $y(t)$ profiles.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the frequency of oscillation of any particle on the cord.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "frequencyHz",
        expectedAnswer: fmt3(f4, "Hz"),
        workingSteps: [`f = 1 / 0.0120 = ${fmt3(f4, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Determine the speed of the wave along the cord.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "waveSpeedMs",
        expectedAnswer: fmt3(v4, "m s⁻¹"),
        workingSteps: [`v = 0.180 / 0.0120 = ${fmt3(v4, "m s⁻¹")}`],
      },
      {
        partId: "c",
        prompt: "Predict the instantaneous direction of motion of particle P (at $x = \\lambda/2$) given that the wave travels to the left.",
        marks: 1,
        targetMode: "qualitative",
        targetQuantityKey: "particleAtHalfLamAnchor",
        expectedAnswer: `Particle P is ${pDir4}.`,
        workingSteps: [`${pDir4}.`],
      },
      {
        partId: "d",
        prompt: "Explain how a travelling wave transfers energy across the cord without causing a net displacement of matter, and contrast transverse with longitudinal particle oscillation.",
        marks: 4,
        targetMode: "qualitative",
        targetQuantityKey: "energyWithoutMatterAnchor",
        expectedAnswer: `In wave propagation, ${enMat4}. Furthermore, ${trLong4}.`,
        workingSteps: [`${enMat4}.`, `${trLong4}.`],
      },
    ],
    workedSolution: `(a) $f = ${fmt3(f4, "Hz")}$. (b) $v = ${fmt3(v4, "m s⁻¹")}$. (c) Particle P is ${pDir4}. (d) ${enMat4}; ${trLong4}.`,
    markScheme: [
      { code: "M1", criterion: "Applies f = 1/T with T = 0.0120 s.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f = ${fmt3(f4, "Hz")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies v = fλ = λ/T in SI units.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains v = ${fmt3(v4, "m s⁻¹")}.`, marks: 1, partId: "b" },
      { code: "A1", criterion: `Deduces particle P is ${pDir4}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States energy propagates through local coupling between neighbouring oscillators.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States particles oscillate about fixed equilibrium with zero net transport (${enMat4}).`, marks: 1, partId: "d" },
      { code: "B3", criterion: "Defines transverse oscillation perpendicular to energy transfer.", marks: 1, partId: "d" },
      { code: "B4", criterion: `Defines longitudinal oscillation parallel to energy transfer (${trLong4}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildC3Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. SL Wavefront refraction + diffraction (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-c3-wavefronts-diffraction-multislit",
    mode: "wavefront-refract-diffract",
    subCase: "refraction",
    n1: 1.0,
    n2: 1.5,
    theta1Deg: 45,
    lambda1Nm: 600,
    apertureRatio: 1.1,
  };
  const q1 = solveKind("ib-c3-wavefronts-diffraction-multislit", s1);
  const th2 = numVal(q1, "theta2Deg");
  const lam2 = numVal(q1, "lambda2Nm");
  const wfAnc = strVal(q1, "wavefrontPerpendicularAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c3-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c3-wavefronts-diffraction-multislit"],
    templateArchetype: "ib-c3-wavefronts-diffraction-multislit",
    seed: baseSeed,
    syllabi: ibTags("C.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "waves",
    scenarioSpec: s1,
    hiddenQuantities: ["theta2Deg", "lambda2Nm", "speedRatioV2OverV1", "wavefrontPerpendicularAnchor"],
    requiredGivens: [
      { name: "n1", value: 1.0, source: "either" },
      { name: "n2", value: 1.5, source: "either" },
      { name: "theta1Deg", value: 45, unit: "°", source: "either" },
      { name: "lambda1Nm", value: 600, unit: "nm", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL Snell refraction angle refracted wavelength and wavefront-ray geometric orientation",
      subpartStrategy: [
        "Calculate angle of refraction using Snell law across the air-glass boundary",
        "Determine wavelength of light inside the denser optical medium",
        "Explain the relationship between wavefronts rays speed and wavelength during refraction",
      ],
    },
    stem: "Monochromatic light of wavelength $600\\text{ nm}$ in air ($n_1 = 1.00$) strikes a flat glass block ($n_2 = 1.50$) at an angle of incidence $\\theta_1 = 45.0^\\circ$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the angle of refraction $\\theta_2$ inside the glass.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "theta2Deg",
        expectedAnswer: fmt3(th2, "°"),
        workingSteps: [`sin θ₂ = (1.00 / 1.50) sin 45.0° = 0.4714 ⇒ θ₂ = ${fmt3(th2, "°")}`],
      },
      {
        partId: "b",
        prompt: "Determine the wavelength of this monochromatic light inside the glass.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "lambda2Nm",
        expectedAnswer: fmt3(lam2, "nm"),
        workingSteps: [`λ₂ = 600 × (1.00 / 1.50) = ${fmt3(lam2, "nm")}`],
      },
      {
        partId: "c",
        prompt: "Outline how rays are drawn relative to wavefronts and why the wavefront spacing decreases inside the glass.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "wavefrontPerpendicularAnchor",
        expectedAnswer: `In a wavefront-ray diagram, ${wfAnc}.`,
        workingSteps: [`${wfAnc}.`],
      },
    ],
    workedSolution: `(a) $\\theta_2 = ${fmt3(th2, "°")}$. (b) $\\lambda_2 = ${fmt3(lam2, "nm")}$. (c) ${wfAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies Snell's law n₁/n₂ = sin θ₂ / sin θ₁.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains θ₂ = ${fmt3(th2, "°")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies λ₂ = λ₁ (n₁/n₂) at constant frequency.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains λ₂ = ${fmt3(lam2, "nm")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States rays are perpendicular to wavefronts.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Explains slower speed at constant frequency shortens λ (${wfAnc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Extended SL Paper 2 (8 marks, SL): 1D pulse superposition & aperture diffraction
  const s2: Record<string, unknown> = {
    kind: "ib-c3-wavefronts-diffraction-multislit",
    mode: "pulse-superposition",
    amp1Cm: 7.0,
    amp2Cm: -3.0,
    pulseSpeedCmS: 5.0,
    initialSepCm: 25,
  };
  const q2 = solveKind("ib-c3-wavefronts-diffraction-multislit", s2);
  const tOv = numVal(q2, "overlapTimeS");
  const yOv = numVal(q2, "overlapDisplacementCm");
  const supAnc = strVal(q2, "superpositionPrincipleAnchor");
  const diffAnc = strVal(q2, "diffractionApertureAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c3-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c3-wavefronts-diffraction-multislit"],
    templateArchetype: "ib-c3-wavefronts-diffraction-multislit",
    seed: baseSeed + 1,
    syllabi: ibTags("C.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "waves",
    scenarioSpec: s2,
    hiddenQuantities: ["overlapTimeS", "overlapDisplacementCm", "superpositionPrincipleAnchor", "diffractionApertureAnchor"],
    requiredGivens: [
      { name: "amp1Cm", value: 7.0, unit: "cm", source: "either" },
      { name: "amp2Cm", value: -3.0, unit: "cm", source: "either" },
      { name: "pulseSpeedCmS", value: 5.0, unit: "cm s⁻¹", source: "either" },
      { name: "initialSepCm", value: 25, unit: "cm", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL one-dimensional wave pulse overlap timing resultant displacement superposition and diffraction condition",
      subpartStrategy: [
        "Calculate elapsed time until the peaks of two opposite-moving pulses coincide",
        "Determine resultant peak displacement during complete overlap",
        "State the principle of superposition and describe post-overlap pulse shapes",
        "Explain the aperture-to-wavelength condition governing diffraction spreading",
      ],
    },
    stem: "Two triangular pulses of peak displacements $+7.00\\text{ cm}$ and $-3.00\\text{ cm}$ travel towards each other along a stretched slinky at equal speeds of $5.00\\text{ cm s}^{-1}$. At $t = 0$, their peaks are $25.0\\text{ cm}$ apart.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the time elapsed before the peaks of the two pulses completely coincide.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "overlapTimeS",
        expectedAnswer: fmt3(tOv, "s"),
        workingSteps: [`Relative closing speed = 2v = 10.0 cm s⁻¹`, `t = 25.0 / 10.0 = ${fmt3(tOv, "s")}`],
      },
      {
        partId: "b",
        prompt: "Determine the resultant displacement at the midpoint at the instant of complete overlap.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "overlapDisplacementCm",
        expectedAnswer: `+${fmt3(yOv, "cm")}`,
        workingSteps: [`y = (+7.00) + (−3.00) = +${fmt3(yOv, "cm")}`],
      },
      {
        partId: "c",
        prompt: "State the principle of superposition and describe what happens to the two pulses after they pass through each other.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "superpositionPrincipleAnchor",
        expectedAnswer: `According to superposition, ${supAnc}.`,
        workingSteps: [`${supAnc}.`],
      },
      {
        partId: "d",
        prompt: "Explain how the ratio of aperture width $b$ to wavelength $\\lambda$ affects the diffraction of plane waves passing through a gap.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "diffractionApertureAnchor",
        expectedAnswer: `For wavefront diffraction, ${diffAnc}.`,
        workingSteps: [`${diffAnc}.`],
      },
    ],
    workedSolution: `(a) $t = ${fmt3(tOv, "s")}$. (b) $y = +${fmt3(yOv, "cm")}$. (c) ${supAnc}. (d) ${diffAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Uses relative approach speed 2v = 10.0 cm s⁻¹.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains overlap time ${fmt3(tOv, "s")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Adds signed displacements (+7.00) + (−3.00).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains +${fmt3(yOv, "cm")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States resultant displacement equals algebraic/vector sum of individual displacements.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States pulses continue unchanged after overlap (${supAnc}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States little spreading when b ≫ λ and strong spreading when b ≈ λ.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States ${diffAnc}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 3. HL Multiple-slit N=5 intensity & fringe spacing (7 marks, HL)
  const s3: Record<string, unknown> = {
    kind: "ib-c3-wavefronts-diffraction-multislit",
    mode: "multislit-hl",
    numSlitsN: 5,
    wavelengthNm: 620,
    slitSepUm: 155,
    slitWidthUm: 31,
    screenDistM: 2.0,
  };
  const q3 = solveKind("ib-c3-wavefronts-diffraction-multislit", s3);
  const sMm3 = numVal(q3, "fringeSpacingMm");
  const pk3 = numVal(q3, "peakIntensityRatio");
  const sec3 = numVal(q3, "secondaryMaximaCount");
  const msAnc3 = strVal(q3, "multislitScalingAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c3-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c3-wavefronts-diffraction-multislit"],
    templateArchetype: "ib-c3-wavefronts-diffraction-multislit",
    seed: baseSeed + 2,
    syllabi: ibTags("C.3-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "waves",
    scenarioSpec: s3,
    hiddenQuantities: ["fringeSpacingMm", "peakIntensityRatio", "secondaryMaximaCount", "multislitScalingAnchor"],
    requiredGivens: [
      { name: "numSlitsN", value: 5, source: "either" },
      { name: "wavelengthNm", value: 620, unit: "nm", source: "either" },
      { name: "slitSepUm", value: 155, unit: "μm", source: "either" },
      { name: "screenDistM", value: 2.0, unit: "m", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL five-slit interference principal fringe separation peak intensity scaling and secondary maxima",
      subpartStrategy: [
        "Calculate linear spacing between adjacent principal maxima on the screen",
        "Determine central principal peak intensity ratio relative to a single slit",
        "State how many secondary maxima appear between adjacent principal maxima",
        "Explain how increasing slit number alters sharpness intensity and secondary peaks",
      ],
    },
    stem: "Coherent monochromatic light of wavelength $\\lambda = 620\\text{ nm}$ is incident normally on $N = 5$ parallel identical slits separated by $d = 155\\text{ }\\mu\\text{m}$ (each of width $b = 31.0\\text{ }\\mu\\text{m}$). The interference pattern is viewed on a screen $D = 2.00\\text{ m}$ away.",
    parts: [
      {
        partId: "a",
        prompt: "Using $s = \\lambda D / d$, calculate the separation $s$ between adjacent principal maxima near the centre of the screen.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "fringeSpacingMm",
        expectedAnswer: fmt3(sMm3, "mm"),
        workingSteps: [`s = (620 × 10⁻⁹)(2.00) / (155 × 10⁻⁶) = ${fmt3(sMm3, "mm")}`],
      },
      {
        partId: "b",
        prompt: "Determine the ratio $I_{\\max} / I_1$ of the central maximum intensity to the intensity from one slit alone.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "peakIntensityRatio",
        expectedAnswer: fmt3(pk3),
        workingSteps: [`I_max / I₁ = N² = 5² = ${fmt3(pk3)}`],
      },
      {
        partId: "c",
        prompt: "State the number of secondary maxima located between two adjacent principal maxima.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "secondaryMaximaCount",
        expectedAnswer: fmt3(sec3),
        workingSteps: [`Secondary maxima = N − 2 = 5 − 2 = ${fmt3(sec3)}`],
      },
      {
        partId: "d",
        prompt: "Explain how increasing $N$ from $2$ to $5$ at fixed $d$ and $b$ alters the intensity distribution of the pattern.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "multislitScalingAnchor",
        expectedAnswer: `Raising the number of slits changes the pattern because ${msAnc3}.`,
        workingSteps: [`${msAnc3}.`],
      },
    ],
    workedSolution: `(a) $s = ${fmt3(sMm3, "mm")}$. (b) $I_{\\max}/I_1 = ${fmt3(pk3)}$. (c) $N - 2 = ${fmt3(sec3)}$ secondary maxima. (d) ${msAnc3}.`,
    markScheme: [
      { code: "M1", criterion: "Applies s = λD/d in SI units.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains s = ${fmt3(sMm3, "mm")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Computes N² = ${fmt3(pk3)}.`, marks: 1, partId: "b" },
      { code: "A1", criterion: `States N − 2 = ${fmt3(sec3)} secondary maxima.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Notes principal maxima stay at same angles d sin θ = nλ.", marks: 1, partId: "d" },
      { code: "B2", criterion: "Notes principal peaks become sharper/narrower and scale as I ∝ N².", marks: 1, partId: "d" },
      { code: "B3", criterion: `Notes N − 2 faint secondary maxima appear (${msAnc3}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 4. Extended HL Paper 2 (9 marks, HL): Single-slit envelope θ = λ/b modulating multi-slit pattern
  const s4: Record<string, unknown> = {
    kind: "ib-c3-wavefronts-diffraction-multislit",
    mode: "multislit-hl",
    numSlitsN: 3,
    wavelengthNm: 500,
    slitSepUm: 100,
    slitWidthUm: 20,
    screenDistM: 2.4,
  };
  const q4 = solveKind("ib-c3-wavefronts-diffraction-multislit", s4);
  const thMin4 = numVal(q4, "singleSlitMinMrad");
  const wCent4 = numVal(q4, "centralMaxWidthMm");
  const s4Mm = numVal(q4, "fringeSpacingMm");
  const miss4 = numVal(q4, "missingOrder");
  const modAnc4 = strVal(q4, "singleSlitModulationAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c3-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c3-wavefronts-diffraction-multislit"],
    templateArchetype: "ib-c3-wavefronts-diffraction-multislit",
    seed: baseSeed + 3,
    syllabi: ibTags("C.3-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "waves",
    scenarioSpec: s4,
    hiddenQuantities: ["singleSlitMinMrad", "centralMaxWidthMm", "fringeSpacingMm", "missingOrder", "singleSlitModulationAnchor"],
    requiredGivens: [
      { name: "wavelengthNm", value: 500, unit: "nm", source: "either" },
      { name: "slitSepUm", value: 100, unit: "μm", source: "either" },
      { name: "slitWidthUm", value: 20, unit: "μm", source: "either" },
      { name: "screenDistM", value: 2.4, unit: "m", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL single-slit diffraction minimum central width missing interference order and envelope modulation",
      subpartStrategy: [
        "Calculate first single-slit diffraction minimum angle using theta equals lambda over b",
        "Determine full linear width of the central diffraction maximum on the screen",
        "Deduce the first missing interference order caused by single-slit modulation",
        "Explain qualitatively how finite slit width modulates the multi-slit interference pattern",
      ],
    },
    stem: "Monochromatic light of wavelength $\\lambda = 500\\text{ nm}$ illuminates $3$ rectangular slits of individual width $b = 20.0\\text{ }\\mu\\text{m}$ and centre-to-centre separation $d = 100\\text{ }\\mu\\text{m}$. The modulated intensity pattern is projected onto a screen $D = 2.40\\text{ m}$ away.",
    parts: [
      {
        partId: "a",
        prompt: "Using $\\theta = \\lambda / b$, calculate the angular position of the first minimum of the single-slit diffraction envelope in $\\text{mrad}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "singleSlitMinMrad",
        expectedAnswer: fmt3(thMin4, "mrad"),
        workingSteps: [`θ = (500 × 10⁻⁹) / (20.0 × 10⁻⁶) = 0.0250 rad = ${fmt3(thMin4, "mrad")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the full linear width of the central maximum of the single-slit envelope on the screen.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "centralMaxWidthMm",
        expectedAnswer: fmt3(wCent4, "mm"),
        workingSteps: [`Width = 2θD = 2(0.0250)(2.40) = 0.120 m = ${fmt3(wCent4, "mm")}`],
      },
      {
        partId: "c",
        prompt: "Determine the separation $s = \\lambda D / d$ of principal maxima and hence deduce which order $n$ is the first missing principal maximum.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "missingOrder",
        expectedAnswer: `Fringe spacing s = ${fmt3(s4Mm, "mm")}; first missing order n = ${fmt3(miss4)}.`,
        workingSteps: [`s = (500 × 10⁻⁹)(2.40)/(100 × 10⁻⁶) = ${fmt3(s4Mm, "mm")}`, `n = d / b = 100 / 20.0 = ${fmt3(miss4)}`],
      },
      {
        partId: "d",
        prompt: "Explain qualitatively why the intensity of successive principal maxima falls off away from the centre and why order $n = d/b$ vanishes.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "singleSlitModulationAnchor",
        expectedAnswer: `The decreasing peak heights occur because ${modAnc4}.`,
        workingSteps: [`${modAnc4}.`],
      },
    ],
    workedSolution: `(a) $\\theta = ${fmt3(thMin4, "mrad")}$. (b) Central width $= ${fmt3(wCent4, "mm")}$. (c) $s = ${fmt3(s4Mm, "mm")}$, missing order $n = d/b = ${fmt3(miss4)}$. (d) ${modAnc4}.`,
    markScheme: [
      { code: "M1", criterion: "Applies θ = λ/b with b = 20.0 μm.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains θ = ${fmt3(thMin4, "mrad")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies full central width = 2θD.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains central width ${fmt3(wCent4, "mm")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: `Calculates fringe spacing s = λD/d = ${fmt3(s4Mm, "mm")}.`, marks: 1, partId: "c" },
      { code: "M2", criterion: "Equates d sin θ = nλ with b sin θ = λ ⇒ n = d/b.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains first missing order n = ${fmt3(miss4)}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States multi-slit intensity is multiplied by single-slit diffraction envelope.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Explains envelope zero at θ = λ/b suppresses order d/b (${modAnc4}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildC4Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. String fixed-fixed vs fixed-free comparison (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-c4-boundary-pipes-resonance-apps",
    boundaryCase: "string-fixed-fixed",
    lengthM: 1.2,
    waveSpeedMs: 192,
    harmonicN: 3,
    resonanceContext: "useful-application",
  };
  const q1 = solveKind("ib-c4-boundary-pipes-resonance-apps", s1);
  const f1_1 = numVal(q1, "firstHarmonicFreqHz");
  const f3_1 = numVal(q1, "harmonicFreqHz");
  const bcAnc1 = strVal(q1, "boundaryDisplacementAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c4-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c4-boundary-pipes-resonance-apps"],
    templateArchetype: "ib-c4-boundary-pipes-resonance-apps",
    seed: baseSeed,
    syllabi: ibTags("C.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "waves",
    scenarioSpec: s1,
    hiddenQuantities: ["firstHarmonicFreqHz", "harmonicFreqHz", "harmonicWavelengthM", "boundaryDisplacementAnchor"],
    requiredGivens: [
      { name: "lengthM", value: 1.2, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 192, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess standing wave first harmonic third harmonic and two-fixed-ends displacement boundary condition",
      subpartStrategy: [
        "Calculate the first harmonic frequency of a string fixed at both ends",
        "Calculate the third harmonic frequency",
        "Outline the displacement boundary conditions and allowed harmonics for two fixed ends",
      ],
    },
    stem: "A guitar string of vibrating length $L = 1.20\\text{ m}$ is clamped firmly at both ends (two fixed boundaries) and carries transverse waves at speed $192\\text{ m s}^{-1}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the frequency of the first harmonic on this string.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "firstHarmonicFreqHz",
        expectedAnswer: fmt3(f1_1, "Hz"),
        workingSteps: [`λ₁ = 2L = 2.40 m`, `f₁ = 192 / 2.40 = ${fmt3(f1_1, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Determine the frequency of the third harmonic.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "harmonicFreqHz",
        expectedAnswer: fmt3(f3_1, "Hz"),
        workingSteps: [`f₃ = 3 f₁ = ${fmt3(f3_1, "Hz")}`],
      },
      {
        partId: "c",
        prompt: "Describe the displacement boundary conditions at the ends of this string and state which integer harmonics are allowed.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "boundaryDisplacementAnchor",
        expectedAnswer: `For this boundary geometry, ${bcAnc1}.`,
        workingSteps: [`${bcAnc1}.`],
      },
    ],
    workedSolution: `(a) $f_1 = ${fmt3(f1_1, "Hz")}$. (b) $f_3 = ${fmt3(f3_1, "Hz")}$. (c) ${bcAnc1}.`,
    markScheme: [
      { code: "M1", criterion: "Identifies λ₁ = 2L = 2.40 m and applies f₁ = v/λ₁.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains first harmonic f₁ = ${fmt3(f1_1, "Hz")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies f₃ = 3f₁.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains third harmonic f₃ = ${fmt3(f3_1, "Hz")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States displacement nodes form at both fixed ends.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States all integer harmonics with λ_n = 2L/n (${bcAnc1}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Open-open pipe & useful resonance (7 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-c4-boundary-pipes-resonance-apps",
    boundaryCase: "pipe-open-open",
    lengthM: 0.85,
    waveSpeedMs: 340,
    harmonicN: 2,
    resonanceContext: "useful-application",
  };
  const q2 = solveKind("ib-c4-boundary-pipes-resonance-apps", s2);
  const f1_2 = numVal(q2, "firstHarmonicFreqHz");
  const f2_2 = numVal(q2, "harmonicFreqHz");
  const bcAnc2 = strVal(q2, "boundaryDisplacementAnchor");
  const useAnc = strVal(q2, "usefulResonanceAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c4-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c4-boundary-pipes-resonance-apps"],
    templateArchetype: "ib-c4-boundary-pipes-resonance-apps",
    seed: baseSeed + 1,
    syllabi: ibTags("C.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "waves",
    scenarioSpec: s2,
    hiddenQuantities: ["firstHarmonicFreqHz", "harmonicFreqHz", "boundaryDisplacementAnchor", "usefulResonanceAnchor"],
    requiredGivens: [
      { name: "lengthM", value: 0.85, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess open-open air pipe displacement antinodes harmonic frequencies and useful resonance applications",
      subpartStrategy: [
        "Calculate the first harmonic and second harmonic frequencies of an open-open pipe",
        "State displacement node and antinode boundary conditions for an open-open pipe",
        "Explain useful resonance in musical instruments and practical physics contexts",
      ],
    },
    stem: "A concert flute modelled as a cylindrical air pipe open at both ends has length $L = 0.850\\text{ m}$ (speed of sound $340\\text{ m s}^{-1}$, neglecting end effects).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the frequency of the first harmonic in this open–open pipe.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "firstHarmonicFreqHz",
        expectedAnswer: fmt3(f1_2, "Hz"),
        workingSteps: [`λ₁ = 2L = 1.70 m ⇒ f₁ = 340 / 1.70 = ${fmt3(f1_2, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the frequency of the second harmonic.",
        marks: 1,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "harmonicFreqHz",
        expectedAnswer: fmt3(f2_2, "Hz"),
        workingSteps: [`f₂ = 2 f₁ = ${fmt3(f2_2, "Hz")}`],
      },
      {
        partId: "c",
        prompt: "Describe the displacement boundary condition at both ends of an open–open pipe.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "boundaryDisplacementAnchor",
        expectedAnswer: `In terms of air displacement, ${bcAnc2}.`,
        workingSteps: [`${bcAnc2}.`],
      },
      {
        partId: "d",
        prompt: "Explain what is meant by useful resonance, giving two practical examples.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "usefulResonanceAnchor",
        expectedAnswer: `In practical physics, ${useAnc}.`,
        workingSteps: [`${useAnc}.`],
      },
    ],
    workedSolution: `(a) $f_1 = ${fmt3(f1_2, "Hz")}$. (b) $f_2 = ${fmt3(f2_2, "Hz")}$. (c) ${bcAnc2}. (d) ${useAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies λ₁ = 2L and f₁ = v/(2L).", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f₁ = ${fmt3(f1_2, "Hz")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f₂ = ${fmt3(f2_2, "Hz")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States displacement antinodes form at both open ends.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links antinode–antinode ends to all integer harmonics (${bcAnc2}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Defines maximum energy transfer when driving frequency matches natural frequency.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Gives valid examples (${useAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended Paper 2 (8 marks, SL): 1-fixed / 1-free string + damping resonance curve
  const s3: Record<string, unknown> = {
    kind: "ib-c4-boundary-pipes-resonance-apps",
    boundaryCase: "string-fixed-free",
    lengthM: 0.9,
    waveSpeedMs: 108,
    harmonicN: 3,
    resonanceContext: "damping-effect",
  };
  const q3 = solveKind("ib-c4-boundary-pipes-resonance-apps", s3);
  const f1_3 = numVal(q3, "firstHarmonicFreqHz");
  const f3_3 = numVal(q3, "harmonicFreqHz");
  const f5_3 = numVal(q3, "nextAllowedFreqHz");
  const bcAnc3 = strVal(q3, "boundaryDisplacementAnchor");
  const dampAnc = strVal(q3, "dampingResonanceCurveAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c4-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c4-boundary-pipes-resonance-apps"],
    templateArchetype: "ib-c4-boundary-pipes-resonance-apps",
    seed: baseSeed + 2,
    syllabi: ibTags("C.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "waves",
    scenarioSpec: s3,
    hiddenQuantities: ["firstHarmonicFreqHz", "harmonicFreqHz", "nextAllowedFreqHz", "boundaryDisplacementAnchor", "dampingResonanceCurveAnchor"],
    requiredGivens: [
      { name: "lengthM", value: 0.9, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 108, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess one-fixed one-free string odd harmonics boundary conditions and qualitative damping effects on resonance",
      subpartStrategy: [
        "Calculate the first harmonic frequency of a string with one fixed and one free end",
        "Determine the third and fifth harmonic frequencies",
        "Explain why even harmonics cannot form under fixed-free boundary conditions",
        "Describe how increasing damping alters the driven resonance amplitude-frequency curve",
      ],
    },
    stem: "An elastic string of length $L = 0.900\\text{ m}$ (wave speed $108\\text{ m s}^{-1}$) is rigidly clamped at one end while its other end is attached to a massless ring sliding freely on a frictionless vertical rod.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the frequency of the first harmonic of this fixed–free string.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "firstHarmonicFreqHz",
        expectedAnswer: fmt3(f1_3, "Hz"),
        workingSteps: [`λ₁ = 4L = 3.60 m ⇒ f₁ = 108 / 3.60 = ${fmt3(f1_3, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the frequencies of the third harmonic and the next allowed harmonic above it (the fifth harmonic).",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "nextAllowedFreqHz",
        expectedAnswer: `Third harmonic f₃ = ${fmt3(f3_3, "Hz")}; fifth harmonic f₅ = ${fmt3(f5_3, "Hz")}.`,
        workingSteps: [`f₃ = 3f₁ = ${fmt3(f3_3, "Hz")}`, `f₅ = 5f₁ = ${fmt3(f5_3, "Hz")}`],
      },
      {
        partId: "c",
        prompt: "Explain in terms of displacement nodes and antinodes why this string cannot support even harmonics.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "boundaryDisplacementAnchor",
        expectedAnswer: `Even harmonics are forbidden because ${bcAnc3}.`,
        workingSteps: [`${bcAnc3}.`],
      },
      {
        partId: "d",
        prompt: "When a sinusoidal vibrator drives this string through air of increasing viscosity, describe the three qualitative changes to the resonance amplitude–frequency curve.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "dampingResonanceCurveAnchor",
        expectedAnswer: `As damping grows, ${dampAnc}.`,
        workingSteps: [`${dampAnc}.`],
      },
    ],
    workedSolution: `(a) $f_1 = ${fmt3(f1_3, "Hz")}$. (b) $f_3 = ${fmt3(f3_3, "Hz")}$, $f_5 = ${fmt3(f5_3, "Hz")}$. (c) ${bcAnc3}. (d) ${dampAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies λ₁ = 4L and f₁ = v/(4L).", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f₁ = ${fmt3(f1_3, "Hz")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains f₃ = ${fmt3(f3_3, "Hz")}.`, marks: 1, partId: "b" },
      { code: "A2", criterion: `Obtains f₅ = ${fmt3(f5_3, "Hz")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Identifies node at fixed end and antinode at free end.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links odd quarter-wavelengths to odd harmonics only (${bcAnc3}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States lower peak amplitude and broader peak.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States slight downward shift in resonant frequency (${dampAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended Paper 2 (9 marks, SL): 2-closed pipe vs closed-open pipe + destructive resonance
  const s4: Record<string, unknown> = {
    kind: "ib-c4-boundary-pipes-resonance-apps",
    boundaryCase: "pipe-closed-closed",
    lengthM: 1.7,
    waveSpeedMs: 340,
    harmonicN: 2,
    resonanceContext: "destructive-application",
  };
  const q4 = solveKind("ib-c4-boundary-pipes-resonance-apps", s4);
  const f1_4 = numVal(q4, "firstHarmonicFreqHz");
  const f2_4 = numVal(q4, "harmonicFreqHz");
  const lam2_4 = numVal(q4, "harmonicWavelengthM");
  const bcAnc4 = strVal(q4, "boundaryDisplacementAnchor");
  const destAnc4 = strVal(q4, "destructiveResonanceAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-c4-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-c4-boundary-pipes-resonance-apps"],
    templateArchetype: "ib-c4-boundary-pipes-resonance-apps",
    seed: baseSeed + 3,
    syllabi: ibTags("C.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "waves",
    scenarioSpec: s4,
    hiddenQuantities: ["firstHarmonicFreqHz", "harmonicFreqHz", "harmonicWavelengthM", "boundaryDisplacementAnchor", "destructiveResonanceAnchor"],
    requiredGivens: [
      { name: "lengthM", value: 1.7, unit: "m", source: "either" },
      { name: "waveSpeedMs", value: 340, unit: "m s⁻¹", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess two-closed air pipe standing wave displacement nodes harmonics and destructive structural resonance mitigation",
      subpartStrategy: [
        "Explain the displacement boundary conditions inside a pipe closed at both ends",
        "Calculate the first harmonic frequency of the closed-closed pipe",
        "Determine the wavelength and frequency of the second harmonic",
        "Explain destructive resonance in engineering structures and how damping mitigates it",
      ],
    },
    stem: "A rigid cylindrical acoustic duct of length $L = 1.70\\text{ m}$ is closed at both ends and filled with air in which the speed of sound is $340\\text{ m s}^{-1}$.",
    parts: [
      {
        partId: "a",
        prompt: "State the displacement boundary conditions at the ends of a pipe closed at both ends and explain why all integer harmonics are permitted.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "boundaryDisplacementAnchor",
        expectedAnswer: `Inside the sealed duct, ${bcAnc4}.`,
        workingSteps: [`${bcAnc4}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the frequency of the first harmonic in this closed–closed pipe.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "firstHarmonicFreqHz",
        expectedAnswer: fmt3(f1_4, "Hz"),
        workingSteps: [`λ₁ = 2L = 3.40 m ⇒ f₁ = 340 / 3.40 = ${fmt3(f1_4, "Hz")}`],
      },
      {
        partId: "c",
        prompt: "Determine the wavelength and frequency of the second harmonic.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "harmonicFreqHz",
        expectedAnswer: `Wavelength λ₂ = ${fmt3(lam2_4, "m")}; frequency f₂ = ${fmt3(f2_4, "Hz")}.`,
        workingSteps: [`λ₂ = L = ${fmt3(lam2_4, "m")}`, `f₂ = 2f₁ = ${fmt3(f2_4, "Hz")}`],
      },
      {
        partId: "d",
        prompt: "Explain how periodic external vibrations can cause destructive resonance in ducts or bridges, and outline how engineers prevent structural failure.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "destructiveResonanceAnchor",
        expectedAnswer: `In mechanical structures, ${destAnc4}.`,
        workingSteps: [`${destAnc4}.`],
      },
    ],
    workedSolution: `(a) ${bcAnc4}. (b) $f_1 = ${fmt3(f1_4, "Hz")}$. (c) $\\lambda_2 = ${fmt3(lam2_4, "m")}$, $f_2 = ${fmt3(f2_4, "Hz")}$. (d) ${destAnc4}.`,
    markScheme: [
      { code: "B1", criterion: "Identifies displacement nodes at both rigid closed ends.", marks: 1, partId: "a" },
      { code: "B2", criterion: `States λ_n = 2L/n allows all integer harmonics (${bcAnc4}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies f₁ = v/(2L).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains f₁ = ${fmt3(f1_4, "Hz")}.`, marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains λ₂ = ${fmt3(lam2_4, "m")}.`, marks: 1, partId: "c" },
      { code: "A2", criterion: `Obtains f₂ = ${fmt3(f2_4, "Hz")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Links matching driving and natural frequencies to large energy accumulation.", marks: 1, partId: "d" },
      { code: "B2", criterion: "Notes excessive oscillation amplitudes cause fatigue or collapse.", marks: 1, partId: "d" },
      { code: "B3", criterion: `Explains role of damping in dissipating vibrational energy (${destAnc4}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildD1Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. SL Kepler's 3 laws (6 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-d1-kepler-drag-launch-energetics",
    mode: "kepler-field-sl",
    radius1Au: 1.0,
    radius2Au: 5.2,
    period1Yr: 1.0,
    eccentricity: 0.4,
  };
  const q1 = solveKind("ib-d1-kepler-drag-launch-energetics", s1);
  const t2_1 = numVal(q1, "period2Yr");
  const sr1 = numVal(q1, "perihelionToAphelionSpeedRatio");
  const k2Anc = strVal(q1, "keplerEqualAreaAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d1-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d1-kepler-drag-launch-energetics"],
    templateArchetype: "ib-d1-kepler-drag-launch-energetics",
    seed: baseSeed,
    syllabi: ibTags("D.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "grav-astro",
    scenarioSpec: s1,
    hiddenQuantities: ["period2Yr", "perihelionToAphelionSpeedRatio", "keplerEqualAreaAnchor"],
    requiredGivens: [
      { name: "radius1Au", value: 1.0, unit: "AU", source: "stem" },
      { name: "radius2Au", value: 5.2, unit: "AU", source: "stem" },
      { name: "period1Yr", value: 1.0, unit: "yr", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess SL Kepler orbital period scaling equal-area law and perihelion-aphelion speed ratio",
      subpartStrategy: [
        "Calculate orbital period of a distant planet using Kepler third law",
        "State Kepler second law and link equal areas to orbital speed variation",
        "Determine perihelion-to-aphelion speed ratio for an elliptical comet orbit",
      ],
    },
    stem: "Earth orbits the Sun at mean radius $1.00\\text{ AU}$ with period $1.00\\text{ yr}$, while Jupiter orbits at mean radius $5.20\\text{ AU}$. In the same solar system, a comet follows an ellipse of eccentricity $e = 0.400$ with $r_{\\text{a}}/r_{\\text{p}} = (1 + e)/(1 - e)$.",
    parts: [
      {
        partId: "a",
        prompt: "Using Kepler's third law, calculate the orbital period of Jupiter in years.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "period2Yr",
        expectedAnswer: fmt3(t2_1, "yr"),
        workingSteps: [`T_J = 1.00 × (5.20)^(3/2) = ${fmt3(t2_1, "yr")}`],
      },
      {
        partId: "b",
        prompt: "State Kepler's second law and explain where along its elliptical orbit the comet moves fastest.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "keplerEqualAreaAnchor",
        expectedAnswer: `Kepler's second law states that ${k2Anc}.`,
        workingSteps: [`${k2Anc}.`],
      },
      {
        partId: "c",
        prompt: "Calculate the ratio $v_{\\text{p}} / v_{\\text{a}}$ of the comet's speed at perihelion to its speed at aphelion for $e = 0.400$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "perihelionToAphelionSpeedRatio",
        expectedAnswer: fmt3(sr1),
        workingSteps: [`v_p / v_a = (1 + 0.400)/(1 − 0.400) = ${fmt3(sr1)}`],
      },
    ],
    workedSolution: `(a) $T_{\\text{J}} = ${fmt3(t2_1, "yr")}$. (b) ${k2Anc}. (c) $v_{\\text{p}}/v_{\\text{a}} = ${fmt3(sr1)}$.`,
    markScheme: [
      { code: "M1", criterion: "Applies T² ∝ r³ ⇒ T₂ = T₁(r₂/r₁)^(3/2).", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains orbital period ${fmt3(t2_1, "yr")}.`, marks: 1, partId: "a" },
      { code: "B1", criterion: "States equal areas are swept in equal time intervals.", marks: 1, partId: "b" },
      { code: "B2", criterion: `Concludes greatest speed at perihelion (${k2Anc}).`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies r_p v_p = r_a v_a = (1+e)/(1−e).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains speed ratio ${fmt3(sr1)}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. Extended SL Paper 2 (8 marks, SL): Uniform sphere point-mass + near-surface uniform field lines + Kepler 3rd law
  const s2: Record<string, unknown> = {
    kind: "ib-d1-kepler-drag-launch-energetics",
    mode: "kepler-field-sl",
    radius1Au: 1.5,
    radius2Au: 6.0,
    period1Yr: 1.84,
    eccentricity: 0.25,
  };
  const q2 = solveKind("ib-d1-kepler-drag-launch-energetics", s2);
  const t2_2 = numVal(q2, "period2Yr");
  const pmAnc = strVal(q2, "pointMassConditionAnchor");
  const nsAnc = strVal(q2, "nearSurfaceFieldLinesAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d1-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d1-kepler-drag-launch-energetics"],
    templateArchetype: "ib-d1-kepler-drag-launch-energetics",
    seed: baseSeed + 1,
    syllabi: ibTags("D.1-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "grav-astro",
    scenarioSpec: s2,
    hiddenQuantities: ["period2Yr", "pointMassConditionAnchor", "nearSurfaceFieldLinesAnchor"],
    requiredGivens: [
      { name: "radius1Au", value: 1.5, unit: "AU", source: "stem" },
      { name: "radius2Au", value: 6.0, unit: "AU", source: "stem" },
      { name: "period1Yr", value: 1.84, unit: "yr", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess SL spherical point-mass gravitational condition radial versus near-surface field lines and Kepler scaling",
      subpartStrategy: [
        "State the symmetry condition allowing a spherical planet to be modelled as a point mass",
        "Describe how gravitational field lines look far outside a planet versus close to its surface",
        "Calculate the orbital period of an outer exoplanet from an inner exoplanet period",
        "Explain why gravitational field strength is nearly constant near the surface",
      ],
    },
    stem: "Two exoplanets orbit a Sun-like star in circular orbits: exoplanet X orbits at $1.50\\text{ AU}$ with period $1.84\\text{ yr}$, and exoplanet Y orbits at $6.00\\text{ AU}$. The diagram compares the exterior radial gravitational field of a uniform spherical planet with its near-surface field.",
    parts: [
      {
        partId: "a",
        prompt: "State the physical condition under which an extended planet can be treated as a point mass when computing its external gravitational field.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "pointMassConditionAnchor",
        expectedAnswer: `The point-mass model applies because ${pmAnc}.`,
        workingSteps: [`${pmAnc}.`],
      },
      {
        partId: "b",
        prompt: "Describe the pattern of gravitational field lines close to a planet's surface and explain what this pattern represents.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "nearSurfaceFieldLinesAnchor",
        expectedAnswer: `At low altitudes, ${nsAnc}.`,
        workingSteps: [`${nsAnc}.`],
      },
      {
        partId: "c",
        prompt: "Using Kepler's third law, calculate the orbital period of exoplanet Y in years.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "period2Yr",
        expectedAnswer: fmt3(t2_2, "yr"),
        workingSteps: [`r₂ / r₁ = 6.00 / 1.50 = 4.00`, `T_Y = 1.84 × 4.00^(3/2) = ${fmt3(t2_2, "yr")}`],
      },
    ],
    workedSolution: `(a) ${pmAnc}. (b) ${nsAnc}. (c) $T_{\\text{Y}} = 1.84 \\times 8 = ${fmt3(t2_2, "yr")}$.`,
    markScheme: [
      { code: "B1", criterion: "Specifies spherical symmetry / uniform density distribution.", marks: 1, partId: "a" },
      { code: "B2", criterion: `Specifies exterior evaluation as if mass lies at centre (${pmAnc}).`, marks: 1, partId: "a" },
      { code: "B1", criterion: "States field lines are vertical and directed downwards towards the surface.", marks: 1, partId: "b" },
      { code: "B2", criterion: "States lines are parallel and equally spaced.", marks: 1, partId: "b" },
      { code: "B3", criterion: `Links equal line density to a uniform field strength g (${nsAnc}).`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Identifies radius ratio r₂/r₁ = 4.00.", marks: 1, partId: "c" },
      { code: "M2", criterion: "Applies T₂ = T₁ (r₂/r₁)^(3/2).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains T_Y = ${fmt3(t2_2, "yr")}.`, marks: 1, partId: "c" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 3. HL Atmospheric viscous drag on orbiting satellite (7 marks, HL)
  const s3: Record<string, unknown> = {
    kind: "ib-d1-kepler-drag-launch-energetics",
    mode: "satellite-drag-hl",
    planetMass1e24Kg: 5.97,
    initialRadiusKm: 7200,
    finalRadiusKm: 6700,
    satelliteMassKg: 1200,
  };
  const q3 = solveKind("ib-d1-kepler-drag-launch-energetics", s3);
  const v1_3 = numVal(q3, "initialSpeedMs");
  const v2_3 = numVal(q3, "finalSpeedMs");
  const qLoss3 = numVal(q3, "thermalDissipatedGJ");
  const dragAnc3 = strVal(q3, "satelliteDragParadoxAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d1-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d1-kepler-drag-launch-energetics"],
    templateArchetype: "ib-d1-kepler-drag-launch-energetics",
    seed: baseSeed + 2,
    syllabi: ibTags("D.1-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "grav-astro",
    scenarioSpec: s3,
    hiddenQuantities: ["initialSpeedMs", "finalSpeedMs", "thermalDissipatedGJ", "keGainGJ", "satelliteDragParadoxAnchor"],
    requiredGivens: [
      { name: "planetMassKg", value: 5.97e24, unit: "kg", source: "stem" },
      { name: "initialRadiusKm", value: 7200, unit: "km", source: "either" },
      { name: "finalRadiusKm", value: 6700, unit: "km", source: "either" },
      { name: "satelliteMassKg", value: 1200, unit: "kg", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL satellite orbital decay speed increase thermal dissipation and qualitative drag paradox",
      subpartStrategy: [
        "Calculate initial and final circular orbital speeds showing speed increases as radius drops",
        "Calculate thermal energy dissipated by atmospheric viscous drag between the two orbits",
        "Explain qualitatively why a drag force opposing velocity causes orbital speed to increase",
      ],
    },
    stem: "A $1200\\text{ kg}$ Earth observation satellite ($M_{\\text{E}} = 5.97 \\times 10^{24}\\text{ kg}$, $G = 6.67 \\times 10^{-11}\\text{ N m}^2\\text{ kg}^{-2}$) loses orbital altitude under weak atmospheric drag, descending from circular radius $r_1 = 7200\\text{ km}$ to $r_2 = 6700\\text{ km}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the circular orbital speed at $r_1 = 7200\\text{ km}$ and at $r_2 = 6700\\text{ km}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "finalSpeedMs",
        expectedAnswer: `At r₁, v₁ = ${fmt3(v1_3, "m s⁻¹")}; at r₂, v₂ = ${fmt3(v2_3, "m s⁻¹")}.`,
        workingSteps: [`v₁ = √(GM/r₁) = ${fmt3(v1_3, "m s⁻¹")}`, `v₂ = √(GM/r₂) = ${fmt3(v2_3, "m s⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the total mechanical energy dissipated as thermal energy during this orbital decay in $\\text{GJ}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "thermalDissipatedGJ",
        expectedAnswer: fmt3(qLoss3, "GJ"),
        workingSteps: [`Q = E_tot1 − E_tot2 = (GMm/2)(1/r₂ − 1/r₁) = ${fmt3(qLoss3, "GJ")}`],
      },
      {
        partId: "c",
        prompt: "Explain qualitatively why atmospheric viscous drag causes the satellite's height to decrease while its orbital speed increases.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "satelliteDragParadoxAnchor",
        expectedAnswer: `This seemingly paradoxical speed-up happens because ${dragAnc3}.`,
        workingSteps: [`${dragAnc3}.`],
      },
    ],
    workedSolution: `(a) $v_1 = ${fmt3(v1_3, "m s⁻¹")}$, $v_2 = ${fmt3(v2_3, "m s⁻¹")}$. (b) Thermal energy dissipated $= ${fmt3(qLoss3, "GJ")}$. (c) ${dragAnc3}.`,
    markScheme: [
      { code: "A1", criterion: `Applies v = √(GM/r) to obtain v₁ = ${fmt3(v1_3, "m s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "A2", criterion: `Obtains higher final speed v₂ = ${fmt3(v2_3, "m s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies ΔE_tot = −(GMm/2)(1/r₂ − 1/r₁).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains thermal energy dissipated ${fmt3(qLoss3, "GJ")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States drag does negative work, making total energy E_tot = −GMm/(2r) more negative.", marks: 1, partId: "c" },
      { code: "B2", criterion: "Deduces orbital radius r decreases and gravitational PE drops by twice |ΔE_tot|.", marks: 1, partId: "c" },
      { code: "B3", criterion: `Concludes half of released PE increases kinetic energy and speed (${dragAnc3}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 4. Extended HL Paper 2 (9 marks, HL): Launching a satellite from rest on a non-rotating planet into orbit + escape
  const s4: Record<string, unknown> = {
    kind: "ib-d1-kepler-drag-launch-energetics",
    mode: "launch-energetics-hl",
    planetMass1e24Kg: 4.87,
    planetRadiusKm: 6050,
    orbitAltitudeKm: 950,
    satelliteMassKg: 600,
  };
  const q4 = solveKind("ib-d1-kepler-drag-launch-energetics", s4);
  const eSurf4 = numVal(q4, "eSurfaceGJ");
  const eOrb4 = numVal(q4, "eOrbitGJ");
  const dELaunch4 = numVal(q4, "minLaunchEnergyGJ");
  const escOrb4 = numVal(q4, "escapeFromOrbitGJ");
  const launchAnc = strVal(q4, "launchEnergeticsAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d1-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d1-kepler-drag-launch-energetics"],
    templateArchetype: "ib-d1-kepler-drag-launch-energetics",
    seed: baseSeed + 3,
    syllabi: ibTags("D.1-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "grav-astro",
    scenarioSpec: s4,
    hiddenQuantities: ["eSurfaceGJ", "eOrbitGJ", "minLaunchEnergyGJ", "escapeFromOrbitGJ", "orbitalSpeedMs", "launchEnergeticsAnchor"],
    requiredGivens: [
      { name: "planetMassKg", value: 4.87e24, unit: "kg", source: "either" },
      { name: "planetRadiusKm", value: 6050, unit: "km", source: "either" },
      { name: "orbitAltitudeKm", value: 950, unit: "km", source: "either" },
      { name: "satelliteMassKg", value: 600, unit: "kg", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL launch energetics from rest on a non-rotating planet surface circular orbit energy and orbital escape",
      subpartStrategy: [
        "Calculate initial gravitational potential energy on the planet surface",
        "Calculate total mechanical energy in the target circular orbit",
        "Determine minimum launch energy required from rest on the surface and explain its components",
        "Determine additional energy required for the orbiting satellite to escape to infinity",
      ],
    },
    stem: "A $600\\text{ kg}$ probe is to be launched from rest on the surface of a non-rotating planet of mass $M = 4.87 \\times 10^{24}\\text{ kg}$ and radius $R = 6050\\text{ km}$ into a circular orbit at altitude $h = 950\\text{ km}$ ($r = 7000\\text{ km}$, $G = 6.67 \\times 10^{-11}\\text{ N m}^2\\text{ kg}^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the gravitational potential energy of the probe at rest on the planet's surface in $\\text{GJ}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "eSurfaceGJ",
        expectedAnswer: fmt3(eSurf4, "GJ"),
        workingSteps: [`E_p = −GMm / R = ${fmt3(eSurf4, "GJ")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the total mechanical energy of the probe once established in the circular orbit at $r = 7000\\text{ km}$ in $\\text{GJ}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "eOrbitGJ",
        expectedAnswer: fmt3(eOrb4, "GJ"),
        workingSteps: [`E_orbit = −GMm / (2r) = ${fmt3(eOrb4, "GJ")}`],
      },
      {
        partId: "c",
        prompt: "Determine the minimum energy required to launch the probe from rest on the surface into this circular orbit.",
        marks: 2,
        dependsOnPartIds: ["a", "b"],
        targetMode: "quantitative",
        targetQuantityKey: "minLaunchEnergyGJ",
        expectedAnswer: fmt3(dELaunch4, "GJ"),
        workingSteps: [`ΔE = E_orbit − E_surface = ${fmt3(eOrb4)} − (${fmt3(eSurf4)}) = ${fmt3(dELaunch4, "GJ")}`],
      },
      {
        partId: "d",
        prompt: "Calculate the extra energy needed for the probe to escape completely from this circular orbit to infinity, and outline the two energy terms supplied during launch.",
        marks: 3,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "escapeFromOrbitGJ",
        expectedAnswer: `Extra energy to escape is ${fmt3(escOrb4, "GJ")}; ${launchAnc}.`,
        workingSteps: [`E_escape = 0 − E_orbit = ${fmt3(escOrb4, "GJ")}`, `${launchAnc}.`],
      },
    ],
    workedSolution: `(a) $E_{\\text{surface}} = ${fmt3(eSurf4, "GJ")}$. (b) $E_{\\text{orbit}} = ${fmt3(eOrb4, "GJ")}$. (c) $\\Delta E_{\\text{launch}} = ${fmt3(dELaunch4, "GJ")}$. (d) Escape from orbit requires $${fmt3(escOrb4, "GJ")}$; ${launchAnc}.`,
    markScheme: [
      { code: "M1", criterion: "Applies E_p = −GMm/R with negative sign.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains E_surface = ${fmt3(eSurf4, "GJ")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies circular orbit total energy E_orbit = −GMm/(2r) with r = R + h = 7000 km.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains E_orbit = ${fmt3(eOrb4, "GJ")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Computes ΔE = E_orbit − E_surface.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains minimum launch energy ${fmt3(dELaunch4, "GJ")}.`, marks: 1, partId: "c" },
      { code: "M1", criterion: "Sets total energy at infinity to zero: ΔE_esc = 0 − E_orbit.", marks: 1, partId: "d" },
      { code: "A1", criterion: `Obtains escape energy from orbit ${fmt3(escOrb4, "GJ")}.`, marks: 1, partId: "d" },
      { code: "B1", criterion: `Explains launch supplies ΔE_p plus orbital E_k (${launchAnc}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildD4Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. HL Rotating coil doubled-frequency 2f comparison (6 marks, HL)
  const s1: Record<string, unknown> = {
    kind: "ib-d4-induction-coil-entry-freq-self",
    mode: "rotating-2f",
    turnsN: 80,
    fieldBT: 0.25,
    areaCm2: 60,
    baseFreqHz: 20,
    freqFactor: 2,
  };
  const q1 = solveKind("ib-d4-induction-coil-entry-freq-self", s1);
  const e1 = numVal(q1, "peakEmf1V");
  const e2 = numVal(q1, "peakEmf2V");
  const f2Anc = strVal(q1, "doubledFreqWaveformAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d4-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d4-induction-coil-entry-freq-self"],
    templateArchetype: "ib-d4-induction-coil-entry-freq-self",
    seed: baseSeed,
    syllabi: ibTags("D.4-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "em-induction",
    scenarioSpec: s1,
    hiddenQuantities: ["peakEmf1V", "peakEmf2V", "period1Ms", "period2Ms", "doubledFreqWaveformAnchor"],
    requiredGivens: [
      { name: "turnsN", value: 80, source: "either" },
      { name: "fieldBT", value: 0.25, unit: "T", source: "either" },
      { name: "areaCm2", value: 60, unit: "cm²", source: "either" },
      { name: "baseFreqHz", value: 20, unit: "Hz", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL rotating coil sinusoidal peak induced emf and doubled-frequency waveform comparison",
      subpartStrategy: [
        "Calculate baseline peak induced emf of the rotating coil at initial frequency",
        "Determine new peak induced emf when rotation frequency is doubled",
        "Explain both period and amplitude changes on the emf-time waveform at double frequency",
      ],
    },
    stem: "An $80$-turn rectangular generator coil of cross-sectional area $60.0\\text{ cm}^2$ rotates uniformly at $f = 20.0\\text{ Hz}$ inside a uniform $0.250\\text{ T}$ magnetic field.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the peak induced emf at rotation frequency $f = 20.0\\text{ Hz}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "peakEmf1V",
        expectedAnswer: fmt3(e1, "V"),
        workingSteps: [`ε₀ = NBA(2πf) = 80(0.250)(6.00 × 10⁻³)(2π × 20.0) = ${fmt3(e1, "V")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the peak induced emf if the coil's rotation frequency is doubled to $2f = 40.0\\text{ Hz}$.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "peakEmf2V",
        expectedAnswer: fmt3(e2, "V"),
        workingSteps: [`ε₀' = 2 ε₀ = ${fmt3(e2, "V")}`],
      },
      {
        partId: "c",
        prompt: "Explain how doubling the rotation frequency alters both the period and the peak amplitude of the induced emf waveform.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "doubledFreqWaveformAnchor",
        expectedAnswer: `Comparing the two waveforms, ${f2Anc}.`,
        workingSteps: [`${f2Anc}.`],
      },
    ],
    workedSolution: `(a) $\\varepsilon_0 = ${fmt3(e1, "V")}$. (b) $\\varepsilon_0' = ${fmt3(e2, "V")}$. (c) ${f2Anc}.`,
    markScheme: [
      { code: "M1", criterion: "Converts 60.0 cm² = 6.00 × 10⁻³ m² and applies ε₀ = NBA(2πf).", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains peak emf ${fmt3(e1, "V")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Scales peak emf linearly with frequency (factor of 2).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains doubled peak emf ${fmt3(e2, "V")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States period halves because T = 1/f.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links twice-as-fast flux change to doubled peak emf (${f2Anc}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 2. HL Oscillating magnet on spring above coil + qualitative self-induction (7 marks, HL)
  const s2: Record<string, unknown> = {
    kind: "ib-d4-induction-coil-entry-freq-self",
    mode: "oscillating-magnet-self",
    oscFreqHz: 1.6,
    peakEmfMV: 144,
    turnsN: 360,
    circuitClosed: true,
  };
  const q2 = solveKind("ib-d4-induction-coil-entry-freq-self", s2);
  const rate2 = numVal(q2, "maxFluxRateUWbS");
  const dampAnc2 = strVal(q2, "oscillatingMagnetDampingAnchor");
  const selfAnc2 = strVal(q2, "qualitativeSelfInductionAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d4-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d4-induction-coil-entry-freq-self"],
    templateArchetype: "ib-d4-induction-coil-entry-freq-self",
    seed: baseSeed + 1,
    syllabi: ibTags("D.4-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "em-induction",
    scenarioSpec: s2,
    hiddenQuantities: ["maxFluxRateUWbS", "maxFluxRateWbS", "oscillatingMagnetDampingAnchor", "qualitativeSelfInductionAnchor"],
    requiredGivens: [
      { name: "peakEmfMV", value: 144, unit: "mV", source: "either" },
      { name: "turnsN", value: 360, source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL oscillating magnet flux rate Lenz electromagnetic damping and qualitative self-induction",
      subpartStrategy: [
        "Calculate maximum rate of change of magnetic flux per turn from Faraday law",
        "Explain using Lenz law and energy conservation why closing the coil damps the magnet oscillation",
        "Explain qualitatively what is meant by self-induction when current changes in a coil",
      ],
    },
    stem: "A bar magnet oscillates vertically at $1.60\\text{ Hz}$ on a light spring above a $360$-turn conducting solenoid coil connected across a resistor. The initial peak induced emf across the coil is $144\\text{ mV}$.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the maximum rate of change of magnetic flux $|\\Delta \\Phi / \\Delta t|$ through one turn of the coil in $\\mu\\text{Wb s}^{-1}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "maxFluxRateUWbS",
        expectedAnswer: fmt3(rate2, "μWb s⁻¹"),
        workingSteps: [`|ΔΦ/Δt| = 0.144 / 360 = 4.00 × 10⁻⁴ Wb s⁻¹ = ${fmt3(rate2, "μWb s⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Explain, with reference to Lenz's law and conservation of energy, why the oscillation amplitude decays rapidly when the coil circuit is closed.",
        marks: 3,
        targetMode: "qualitative",
        targetQuantityKey: "oscillatingMagnetDampingAnchor",
        expectedAnswer: `Closing the coil introduces electromagnetic damping because ${dampAnc2}.`,
        workingSteps: [`${dampAnc2}.`],
      },
      {
        partId: "c",
        prompt: "Explain qualitatively the phenomenon of self-induction in a conducting coil carrying a changing current.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "qualitativeSelfInductionAnchor",
        expectedAnswer: `Self-induction occurs because ${selfAnc2}.`,
        workingSteps: [`${selfAnc2}.`],
      },
    ],
    workedSolution: `(a) $|\\Delta\\Phi/\\Delta t|_{\\max} = ${fmt3(rate2, "μWb s⁻¹")}$. (b) ${dampAnc2}. (c) ${selfAnc2}.`,
    markScheme: [
      { code: "M1", criterion: "Applies |ε| = N|ΔΦ/Δt| converting 144 mV to 0.144 V.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains ${fmt3(rate2, "μWb s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "B1", criterion: "States induced current creates a magnetic pole opposing magnet motion (Lenz's law).", marks: 1, partId: "b" },
      { code: "B2", criterion: "States mechanical oscillation energy converts to electrical energy and dissipates as thermal energy I²R.", marks: 1, partId: "b" },
      { code: "B3", criterion: `Concludes amplitude decays (${dampAnc2}).`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States changing current produces a changing magnetic flux linking the coil's own turns.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States induced opposing emf resists the change in current (${selfAnc2}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 3. Extended HL Paper 2 (8 marks, HL): Rectangular coil entry/inside/exit Φ(t) & ε(t)
  const s3: Record<string, unknown> = {
    kind: "ib-d4-induction-coil-entry-freq-self",
    mode: "coil-entry-exit",
    turnsN: 30,
    fieldBT: 0.6,
    coilWidthCm: 8,
    coilLengthCm: 10,
    regionWidthCm: 25,
    speedMs: 1.25,
    coilResistanceOhm: 4.5,
  };
  const q3 = solveKind("ib-d4-induction-coil-entry-freq-self", s3);
  const fluxLink3 = numVal(q3, "maxFluxLinkageMWb");
  const emf3 = numVal(q3, "entryEmfV");
  const cur3 = numVal(q3, "inducedCurrentA");
  const insideAnc3 = strVal(q3, "coilInsideZeroEmfAnchor");
  const exitAnc3 = strVal(q3, "coilExitOppositePolarityAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d4-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d4-induction-coil-entry-freq-self"],
    templateArchetype: "ib-d4-induction-coil-entry-freq-self",
    seed: baseSeed + 2,
    syllabi: ibTags("D.4-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "em-induction",
    scenarioSpec: s3,
    hiddenQuantities: ["maxFluxLinkageMWb", "entryEmfV", "inducedCurrentA", "coilInsideZeroEmfAnchor", "coilExitOppositePolarityAnchor"],
    requiredGivens: [
      { name: "turnsN", value: 30, source: "either" },
      { name: "fieldBT", value: 0.6, unit: "T", source: "either" },
      { name: "coilWidthCm", value: 8, unit: "cm", source: "either" },
      { name: "coilLengthCm", value: 10, unit: "cm", source: "either" },
      { name: "speedMs", value: 1.25, unit: "m s⁻¹", source: "either" },
      { name: "coilResistanceOhm", value: 4.5, unit: "Ω", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL rectangular coil flux linkage entry emf induced current zero interior emf and reversed exit pulse",
      subpartStrategy: [
        "Calculate maximum magnetic flux linkage when the coil is completely inside the uniform field",
        "Calculate magnitude of induced emf and induced current during entry",
        "Explain why induced emf falls to zero while completely inside the field region",
        "Explain using Lenz law why the exit emf pulse has opposite polarity to the entry pulse",
      ],
    },
    stem: "A $30$-turn rectangular coil ($8.00\\text{ cm}$ tall by $10.0\\text{ cm}$ long, resistance $4.50\\text{ }\\Omega$) is moved at constant velocity $1.25\\text{ m s}^{-1}$ completely through a $25.0\\text{ cm}$ wide region of uniform $0.600\\text{ T}$ magnetic field directed into the page.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the maximum magnetic flux linkage $N\\Phi$ through the coil in $\\text{mWb}$ when it lies completely inside the field.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "maxFluxLinkageMWb",
        expectedAnswer: fmt3(fluxLink3, "mWb"),
        workingSteps: [`NΦ = 30 × 0.600 × (0.0800 × 0.100) = 0.144 Wb = ${fmt3(fluxLink3, "mWb")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the magnitude of the induced emf and the induced current while the coil is entering the field.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "inducedCurrentA",
        expectedAnswer: `Induced emf ε = ${fmt3(emf3, "V")}; induced current I = ${fmt3(cur3, "A")}.`,
        workingSteps: [`ε = NBwv = 30(0.600)(0.0800)(1.25) = ${fmt3(emf3, "V")}`, `I = ε / R = ${fmt3(cur3, "A")}`],
      },
      {
        partId: "c",
        prompt: "Explain why the induced emf drops to zero while the coil travels completely inside the uniform field region.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "coilInsideZeroEmfAnchor",
        expectedAnswer: `The emf vanishes because ${insideAnc3}.`,
        workingSteps: [`${insideAnc3}.`],
      },
      {
        partId: "d",
        prompt: "Explain using Lenz's law why the emf pulse recorded as the coil exits the right boundary has the opposite sign to the entry pulse.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "coilExitOppositePolarityAnchor",
        expectedAnswer: `The polarity reverses because ${exitAnc3}.`,
        workingSteps: [`${exitAnc3}.`],
      },
    ],
    workedSolution: `(a) $N\\Phi = ${fmt3(fluxLink3, "mWb")}$. (b) $\\varepsilon = ${fmt3(emf3, "V")}$, $I = ${fmt3(cur3, "A")}$. (c) ${insideAnc3}. (d) ${exitAnc3}.`,
    markScheme: [
      { code: "M1", criterion: "Applies NΦ = NBA with A = 8.00 × 10⁻³ m².", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains flux linkage ${fmt3(fluxLink3, "mWb")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Computes ε = NBwv = ${fmt3(emf3, "V")}.`, marks: 1, partId: "b" },
      { code: "A2", criterion: `Computes I = ε/R = ${fmt3(cur3, "A")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Notes magnetic flux through coil remains constant at maximum value.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Applies Faraday's law ε = −N ΔΦ/Δt = 0 (${insideAnc3}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Contrasts increasing flux on entry with decreasing flux on exit.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Applies Lenz's law to deduce reversed induced polarity (${exitAnc3}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  // 4. Extended HL Paper 2 (10 marks, HL): Full energy-conservation proof Fv = I²R for coil entry + exit timing
  const s4: Record<string, unknown> = {
    kind: "ib-d4-induction-coil-entry-freq-self",
    mode: "coil-entry-exit",
    turnsN: 20,
    fieldBT: 0.5,
    coilWidthCm: 12,
    coilLengthCm: 15,
    regionWidthCm: 36,
    speedMs: 1.5,
    coilResistanceOhm: 3.0,
  };
  const q4 = solveKind("ib-d4-induction-coil-entry-freq-self", s4);
  const emf4 = numVal(q4, "entryEmfV");
  const fBrk4 = numVal(q4, "brakingForceN");
  const pow4 = numVal(q4, "powerDissipatedW");
  const tPlat4 = numVal(q4, "plateauTimeS");
  const insideAnc4 = strVal(q4, "coilInsideZeroEmfAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-d4-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-d4-induction-coil-entry-freq-self"],
    templateArchetype: "ib-d4-induction-coil-entry-freq-self",
    seed: baseSeed + 3,
    syllabi: ibTags("D.4-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "em-induction",
    scenarioSpec: s4,
    hiddenQuantities: ["entryEmfV", "brakingForceN", "powerDissipatedW", "plateauTimeS", "inducedCurrentA", "coilInsideZeroEmfAnchor"],
    requiredGivens: [
      { name: "turnsN", value: 20, source: "either" },
      { name: "fieldBT", value: 0.5, unit: "T", source: "either" },
      { name: "coilWidthCm", value: 12, unit: "cm", source: "either" },
      { name: "coilLengthCm", value: 15, unit: "cm", source: "either" },
      { name: "regionWidthCm", value: 36, unit: "cm", source: "stem" },
      { name: "speedMs", value: 1.5, unit: "m s⁻¹", source: "either" },
      { name: "coilResistanceOhm", value: 3.0, unit: "Ω", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess HL Faraday entry emf magnetic braking force Joule power conservation and zero-emf plateau duration",
      subpartStrategy: [
        "Calculate magnitude of induced emf while the rectangular coil enters the uniform field",
        "Calculate the opposing magnetic braking force on the leading edge of the coil",
        "Verify conservation of energy by calculating electrical thermal dissipation power",
        "Determine the duration of the zero-emf plateau inside the field and explain why no external pulling force is needed then",
      ],
    },
    stem: "A $20$-turn closed rectangular coil of vertical width $12.0\\text{ cm}$, horizontal length $15.0\\text{ cm}$, and total resistance $3.00\\text{ }\\Omega$ is pulled steadily at $1.50\\text{ m s}^{-1}$ across a $36.0\\text{ cm}$ wide uniform $0.500\\text{ T}$ magnetic field region.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the magnitude of the induced emf while the coil enters the magnetic field.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "entryEmfV",
        expectedAnswer: fmt3(emf4, "V"),
        workingSteps: [`ε = NBwv = 20(0.500)(0.120)(1.50) = ${fmt3(emf4, "V")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the constant horizontal pulling force required to balance the opposing magnetic braking force during entry.",
        marks: 3,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "brakingForceN",
        expectedAnswer: fmt3(fBrk4, "N"),
        workingSteps: [`I = ${fmt3(emf4)} / 3.00 = ${fmt3(numVal(q4, "inducedCurrentA"), "A")}`, `F = NBIw = ${fmt3(fBrk4, "N")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the electrical power dissipated as thermal energy in the coil during entry and verify that it equals the mechanical power $Fv$.",
        marks: 2,
        dependsOnPartIds: ["a", "b"],
        targetMode: "quantitative",
        targetQuantityKey: "powerDissipatedW",
        expectedAnswer: fmt3(pow4, "W"),
        workingSteps: [`P_elec = ε² / R = ${fmt3(pow4, "W")} = Fv`],
      },
      {
        partId: "d",
        prompt: "Calculate the duration for which the induced emf remains zero completely inside the field, and explain why zero external pulling force is needed during this plateau.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "plateauTimeS",
        expectedAnswer: `The zero-emf plateau lasts ${fmt3(tPlat4, "s")} because ${insideAnc4}.`,
        workingSteps: [`Δt = (0.360 − 0.150) / 1.50 = ${fmt3(tPlat4, "s")}`, `${insideAnc4}.`],
      },
    ],
    workedSolution: `(a) $\\varepsilon = ${fmt3(emf4, "V")}$. (b) $F = ${fmt3(fBrk4, "N")}$. (c) $P = \\varepsilon^2/R = Fv = ${fmt3(pow4, "W")}$. (d) Plateau duration $= ${fmt3(tPlat4, "s")}$; ${insideAnc4}.`,
    markScheme: [
      { code: "M1", criterion: "Applies ε = NBwv in SI units.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains ε = ${fmt3(emf4, "V")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes induced current I = ε/R = 0.600 A.", marks: 1, partId: "b" },
      { code: "M2", criterion: "Applies F = NBIw on the N-turn leading side.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains braking force F = ${fmt3(fBrk4, "N")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies P = ε²/R (or I²R) and compares with Fv.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains P = ${fmt3(pow4, "W")} confirming conservation of energy.`, marks: 1, partId: "c" },
      { code: "M1", criterion: "Uses interior travel distance (36.0 − 15.0) cm = 0.210 m divided by 1.50 m s⁻¹.", marks: 1, partId: "d" },
      { code: "A1", criterion: `Obtains plateau time ${fmt3(tPlat4, "s")}.`, marks: 1, partId: "d" },
      { code: "B1", criterion: `Explains zero current gives zero magnetic drag (${insideAnc4}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 10,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

function buildE3E4Structured(baseSeed: number, model: string): CandidateQuestionInput[] {
  // 1. E.3 SL: β⁺ decay equation + neutrino + background-corrected integer half-life + medical isotope (7 marks, SL)
  const s1: Record<string, unknown> = {
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    mode: "beta-plus-isotopes-sl",
    parentA: 11,
    parentZ: 6,
    decayType: "beta-plus",
    halfLifeHours: 3.0,
    elapsedHalfLives: 4,
    initialActivityMBq: 480,
    backgroundMBq: 10,
  };
  const q1 = solveKind("ib-e3-e4-nuclear-decay-fission-plant", s1);
  const dZ1 = numVal(q1, "daughterZ");
  const totAct1 = numVal(q1, "measuredTotalMBq");
  const bpAnc1 = strVal(q1, "betaPlusNeutrinoAnchor");
  const medAnc1 = strVal(q1, "pipeMedicalIsotopeAnchor");
  const c1: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-e3e4-st-1`,
    conceptId: PLUGIN_CONCEPT_ID["ib-e3-e4-nuclear-decay-fission-plant"],
    templateArchetype: "ib-e3-e4-nuclear-decay-fission-plant",
    seed: baseSeed,
    syllabi: ibTags("E.3-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "quantum-nuclear",
    scenarioSpec: s1,
    hiddenQuantities: ["daughterZ", "remainingSourceMBq", "measuredTotalMBq", "betaPlusNeutrinoAnchor", "pipeMedicalIsotopeAnchor"],
    requiredGivens: [
      { name: "parentA", value: 11, source: "either" },
      { name: "parentZ", value: 6, source: "either" },
      { name: "halfLifeHours", value: 3.0, unit: "h", source: "either" },
      { name: "elapsedHours", value: 12.0, unit: "h", source: "stem" },
      { name: "initialActivityMBq", value: 480, unit: "MBq", source: "either" },
      { name: "backgroundMBq", value: 10, unit: "MBq", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL beta-plus nuclear decay neutrino emission integer half-life with background and tracer selection",
      subpartStrategy: [
        "Deduce daughter proton number and particles emitted in beta-plus decay",
        "Calculate total measured activity after four half-lives including constant background",
        "Justify choice of short half-life gamma emitter for medical imaging and underground pipe leaks",
      ],
    },
    stem: "Carbon-11 ($^{11}_{6}\\text{C}$) undergoes $\\beta^+$ decay. A separate medical tracer sample has initial source activity $480\\text{ MBq}$, half-life $3.00\\text{ h}$, and is measured in a room with constant background equivalent to $10.0\\text{ MBq}$.",
    parts: [
      {
        partId: "a",
        prompt: "Deduce the proton number $Z$ of the daughter nucleus formed when $^{11}_{6}\\text{C}$ undergoes $\\beta^+$ decay, and describe the nucleon change and emitted particles.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "daughterZ",
        expectedAnswer: `Daughter proton number Z = ${fmt3(dZ1)} (boron-11); ${bpAnc1}.`,
        workingSteps: [`11_6 C → 11_5 B + β⁺ + ν`, `${bpAnc1}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the total activity recorded by the detector after $12.0\\text{ h}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "measuredTotalMBq",
        expectedAnswer: fmt3(totAct1, "MBq"),
        workingSteps: [`12.0 h = 4 half-lives`, `Source = 480 / 16 = 30.0 MBq`, `Total = 30.0 + 10.0 = ${fmt3(totAct1, "MBq")}`],
      },
      {
        partId: "c",
        prompt: "Suggest and justify the emission type and half-life properties required for a tracer used in underground pipe leak detection or medical imaging.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "pipeMedicalIsotopeAnchor",
        expectedAnswer: `For external detection and safety, ${medAnc1}.`,
        workingSteps: [`${medAnc1}.`],
      },
    ],
    workedSolution: `(a) $Z = ${fmt3(dZ1)}$; ${bpAnc1}. (b) After 4 half-lives, $A_{\\text{meas}} = 480/16 + 10.0 = ${fmt3(totAct1, "MBq")}$. (c) ${medAnc1}.`,
    markScheme: [
      { code: "A1", criterion: `Conserves charge to obtain daughter Z = ${fmt3(dZ1)} with unchanged A = 11.`, marks: 1, partId: "a" },
      { code: "B1", criterion: "Identifies emission of both positron β⁺ and electron neutrino ν.", marks: 1, partId: "a" },
      { code: "B2", criterion: `States proton transforms into neutron (${bpAnc1}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Identifies 4 half-lives giving source activity 480/2⁴ = 30.0 MBq.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Adds constant background 10.0 MBq to obtain ${fmt3(totAct1, "MBq")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Selects gamma emitter for penetration through soil or tissue.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Selects short half-life to limit contamination/dose (${medAnc1}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  // 2. E.4 SL: Spontaneous vs neutron-induced fission + mass defect Q-value (6 marks, SL)
  const s2: Record<string, unknown> = {
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    mode: "fission-plant-sl",
    massDefectU: 0.2,
    electricalPowerMW: 600,
    thermalEfficiencyPct: 32,
  };
  const q2 = solveKind("ib-e3-e4-nuclear-decay-fission-plant", s2);
  const qMeV2 = numVal(q2, "energyPerFissionMeV");
  const qPJ2 = numVal(q2, "energyPerFissionPJ");
  const qJ2 = numVal(q2, "energyPerFissionJ");
  const fissAnc2 = strVal(q2, "spontaneousVsInducedFissionAnchor");
  const c2: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-e3e4-st-2`,
    conceptId: PLUGIN_CONCEPT_ID["ib-e3-e4-nuclear-decay-fission-plant"],
    templateArchetype: "ib-e3-e4-nuclear-decay-fission-plant",
    seed: baseSeed + 1,
    syllabi: ibTags("E.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "foundation",
    domain: "quantum-nuclear",
    scenarioSpec: s2,
    hiddenQuantities: ["energyPerFissionMeV", "energyPerFissionPJ", "thermalPowerMW", "fissionsPerSec", "spontaneousVsInducedFissionAnchor"],
    requiredGivens: [
      { name: "massDefectU", value: 0.2, unit: "u", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL spontaneous versus neutron-induced fission and mass-defect energy release calculation",
      subpartStrategy: [
        "Distinguish spontaneous nuclear fission from neutron-induced nuclear fission",
        "Calculate energy released per fission event in mega-electronvolts",
        "Convert energy released per fission event into picojoules",
      ],
    },
    stem: "In a nuclear reactor core, uranium-235 nuclei undergo neutron-induced fission with a mass defect of $\\Delta m = 0.200\\text{ u}$ per fission event ($1\\text{ u} = 931.5\\text{ MeV }c^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Distinguish between spontaneous fission and neutron-induced fission.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "spontaneousVsInducedFissionAnchor",
        expectedAnswer: `Comparing the two processes, ${fissAnc2}.`,
        workingSteps: [`${fissAnc2}.`],
      },
      {
        partId: "b",
        prompt: "Calculate the energy released in one fission event in $\\text{MeV}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "energyPerFissionMeV",
        expectedAnswer: fmt3(qMeV2, "MeV"),
        workingSteps: [`Q = 0.200 × 931.5 = ${fmt3(qMeV2, "MeV")}`],
      },
      {
        partId: "c",
        prompt: "Express the energy released per fission event in picojoules ($\\text{pJ}$).",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "energyPerFissionPJ",
        expectedAnswer: `${fmt3(qPJ2, "pJ")} (${fmt3(qJ2, "J")})`,
        workingSteps: [`Q = (${fmt3(qMeV2)} × 10⁶)(1.60 × 10⁻¹⁹) = ${fmt3(qJ2, "J")} = ${fmt3(qPJ2, "pJ")}`],
      },
    ],
    workedSolution: `(a) ${fissAnc2}. (b) $Q = ${fmt3(qMeV2, "MeV")}$. (c) $Q = ${fmt3(qJ2, "J")} = ${fmt3(qPJ2, "pJ")}$.`,
    markScheme: [
      { code: "B1", criterion: "Defines spontaneous fission as splitting without external particle absorption.", marks: 1, partId: "a" },
      { code: "B2", criterion: `Defines neutron-induced fission via thermal neutron capture sustaining chain reactions (${fissAnc2}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies Q = Δm × 931.5 MeV.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains Q = ${fmt3(qMeV2, "MeV")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Multiplies MeV value by 1.60 × 10⁻¹³ J MeV⁻¹.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains Q = ${fmt3(qPJ2, "pJ")} (${fmt3(qJ2, "J")}).`, marks: 1, partId: "c" },
    ],
    totalMarks: 6,
    generatorModel: model,
  };

  // 3. Extended E.3 HL Paper 2 (9 marks, HL): Discrete α/γ nuclear energy levels & small-λt probability limit
  const s3: Record<string, unknown> = {
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    mode: "alpha-levels-lambda-hl",
    alphaEnergyMainMeV: 5.8,
    gammaEnergyMeV: 0.32,
    decayConstantSInv: 0.0025,
    shortIntervalS: 4,
    longIntervalS: 400,
  };
  const q3 = solveKind("ib-e3-e4-nuclear-decay-fission-plant", s3);
  const ea2_3 = numVal(q3, "alphaEnergyExcitedMeV");
  const fg3 = numVal(q3, "gammaFreqHz");
  const pExact3 = numVal(q3, "exactProbLong");
  const discAnc3 = strVal(q3, "discreteAlphaLevelsAnchor");
  const limAnc3 = strVal(q3, "smallLambdaTLimitAnchor");
  const c3: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-e3e4-st-3`,
    conceptId: PLUGIN_CONCEPT_ID["ib-e3-e4-nuclear-decay-fission-plant"],
    templateArchetype: "ib-e3-e4-nuclear-decay-fission-plant",
    seed: baseSeed + 2,
    syllabi: ibTags("E.3-HL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "quantum-nuclear",
    scenarioSpec: s3,
    hiddenQuantities: ["alphaEnergyExcitedMeV", "gammaFreqHz", "exactProbLong", "discreteAlphaLevelsAnchor", "smallLambdaTLimitAnchor"],
    requiredGivens: [
      { name: "alphaEnergyMainMeV", value: 5.8, unit: "MeV", source: "either" },
      { name: "gammaEnergyMeV", value: 0.32, unit: "MeV", source: "either" },
      { name: "decayConstantSInv", value: 0.0025, unit: "s⁻¹", source: "either" },
      { name: "longIntervalS", value: 400, unit: "s", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess HL discrete alpha-gamma nuclear energy level evidence photon frequency and small-lambda-t probability breakdown",
      subpartStrategy: [
        "Calculate excited-state alpha energy and accompanying gamma photon frequency",
        "Explain why discrete alpha kinetic energies provide evidence for quantized nuclear energy levels",
        "Calculate exact decay probability over a long time interval where lambda times t equals unity",
        "Explain why decay constant approximates decay probability per unit time only in the small-lambda-t limit",
      ],
    },
    stem: "An alpha-emitting nuclide with decay constant $\\lambda = 2.50 \\times 10^{-3}\\text{ s}^{-1}$ emits ground-state $\\alpha_1$ particles of energy $5.80\\text{ MeV}$ and an alternative $\\alpha_2$ branch followed by a $0.320\\text{ MeV}$ gamma photon ($h = 6.63 \\times 10^{-34}\\text{ J s}$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the kinetic energy of the $\\alpha_2$ particles in $\\text{MeV}$ and the frequency of the emitted $0.320\\text{ MeV}$ gamma photon.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "gammaFreqHz",
        expectedAnswer: `E_α2 = ${fmt3(ea2_3, "MeV")}; gamma photon frequency f = ${fmt3(fg3, "Hz")}.`,
        workingSteps: [`E_α2 = 5.80 − 0.320 = ${fmt3(ea2_3, "MeV")}`, `f = (0.320 × 10⁶ × 1.60 × 10⁻¹⁹) / (6.63 × 10⁻³⁴) = ${fmt3(fg3, "Hz")}`],
      },
      {
        partId: "b",
        prompt: "Explain how the observation of sharp alpha-particle kinetic energies and accompanying gamma rays supports the existence of discrete nuclear energy levels.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "discreteAlphaLevelsAnchor",
        expectedAnswer: `Nuclear quantization is established because ${discAnc3}.`,
        workingSteps: [`${discAnc3}.`],
      },
      {
        partId: "c",
        prompt: "Calculate the exact probability that a given nucleus decays within a $400\\text{ s}$ interval.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "exactProbLong",
        expectedAnswer: fmt3(pExact3),
        workingSteps: [`λt = 2.50 × 10⁻³ × 400 = 1.00`, `P = 1 − exp(−1.00) = ${fmt3(pExact3)}`],
      },
      {
        partId: "d",
        prompt: "Using your result from part (c), explain why $\\lambda$ approximates the probability of decay per unit time only in the limit $\\lambda t \\ll 1$.",
        marks: 2,
        dependsOnPartIds: ["c"],
        targetMode: "qualitative",
        targetQuantityKey: "smallLambdaTLimitAnchor",
        expectedAnswer: `At t = 400 s the linear formula gives λt = 1.00 (certainty) rather than 0.632, showing that ${limAnc3}.`,
        workingSteps: [`${limAnc3}.`],
      },
    ],
    workedSolution: `(a) $E_{\\alpha 2} = ${fmt3(ea2_3, "MeV")}$, $f = ${fmt3(fg3, "Hz")}$. (b) ${discAnc3}. (c) $P = 1 - e^{-1.00} = ${fmt3(pExact3)}$. (d) ${limAnc3}.`,
    markScheme: [
      { code: "A1", criterion: `Obtains E_α2 = ${fmt3(ea2_3, "MeV")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Converts 0.320 MeV to J and applies f = E/h.", marks: 1, partId: "a" },
      { code: "A2", criterion: `Obtains gamma frequency ${fmt3(fg3, "Hz")}.`, marks: 1, partId: "a" },
      { code: "B1", criterion: "Notes energy difference between α₁ and α₂ equals emitted γ photon energy.", marks: 1, partId: "b" },
      { code: "B2", criterion: `Links discrete energies to quantized nuclear states (${discAnc3}).`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies P = 1 − exp(−λt) with λt = 1.00.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains exact probability ${fmt3(pExact3)}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Notes 1 − e^(−λt) ≈ λt only when λt ≪ 1 and fails badly at λt = 1.", marks: 1, partId: "d" },
      { code: "B2", criterion: `States ${limAnc3}.`, marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  // 4. Extended E.4 SL Paper 2 (9 marks, SL): Full Nuclear Fission Power Plant Schematic (Heat Exchanger, Moderator, Control Rods, Waste)
  const s4: Record<string, unknown> = {
    kind: "ib-e3-e4-nuclear-decay-fission-plant",
    mode: "fission-plant-sl",
    massDefectU: 0.22,
    electricalPowerMW: 1050,
    thermalEfficiencyPct: 35,
  };
  const q4 = solveKind("ib-e3-e4-nuclear-decay-fission-plant", s4);
  const pTh4 = numVal(q4, "thermalPowerMW");
  const rate4 = numVal(q4, "fissionsPerSec");
  const hxAnc4 = strVal(q4, "heatExchangerReactorAnchor");
  const c4: CandidateQuestionInput = {
    id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-e3e4-st-4`,
    conceptId: PLUGIN_CONCEPT_ID["ib-e3-e4-nuclear-decay-fission-plant"],
    templateArchetype: "ib-e3-e4-nuclear-decay-fission-plant",
    seed: baseSeed + 3,
    syllabi: ibTags("E.4-SL"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "quantum-nuclear",
    scenarioSpec: s4,
    hiddenQuantities: ["thermalPowerMW", "fissionsPerSec", "energyPerFissionMeV", "energyPerFissionJ", "heatExchangerReactorAnchor"],
    requiredGivens: [
      { name: "massDefectU", value: 0.22, unit: "u", source: "either" },
      { name: "electricalPowerMW", value: 1050, unit: "MW", source: "either" },
      { name: "thermalEfficiencyPct", value: 35, unit: "%", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess SL nuclear fission power plant thermal power fission rate heat exchanger moderator control rods and waste management",
      subpartStrategy: [
        "Calculate thermal power generated inside the reactor core from electrical output and efficiency",
        "Determine the required number of nuclear fissions per second from mass defect",
        "Explain the specific role of the heat exchanger shown in the power plant schematic",
        "Outline the roles of moderator control rods biological shielding and long-term waste storage",
      ],
    },
    stem: "The schematic shows a pressurized-water nuclear fission power plant producing $1050\\text{ MW}$ of electrical power at $35.0\\%$ efficiency. Each fission event releases energy corresponding to a mass defect of $0.220\\text{ u}$ ($1\\text{ u} = 931.5\\text{ MeV }c^{-2}$).",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the thermal power produced inside the reactor core in $\\text{MW}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "thermalPowerMW",
        expectedAnswer: fmt3(pTh4, "MW"),
        workingSteps: [`P_th = 1050 / 0.350 = ${fmt3(pTh4, "MW")}`],
      },
      {
        partId: "b",
        prompt: "Determine the number of fission reactions occurring per second in the reactor core.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "fissionsPerSec",
        expectedAnswer: fmt3(rate4, "s⁻¹"),
        workingSteps: [`Q = 0.220 × 931.5 × 1.60 × 10⁻¹³ = ${fmt3(numVal(q4, "energyPerFissionJ"), "J")}`, `Rate = (3.00 × 10⁹) / Q = ${fmt3(rate4, "s⁻¹")}`],
      },
      {
        partId: "c",
        prompt: "Explain the essential role of the heat exchanger highlighted in the power plant schematic.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "heatExchangerReactorAnchor",
        expectedAnswer: `Within the power station, ${hxAnc4}.`,
        workingSteps: [`${hxAnc4}.`],
      },
      {
        partId: "d",
        prompt: "Outline the roles of the moderator, control rods, and biological shielding, and state one major challenge in managing spent fission products.",
        marks: 3,
        targetMode: "qualitative",
        expectedAnswer:
          "The moderator slows fast neutrons to thermal energies to sustain uranium-235 fission, control rods absorb excess neutrons to regulate criticality, thick concrete shielding absorbs escaping gamma and neutron radiation, and spent fission products remain highly radioactive with long half-lives requiring secure deep geological containment.",
        workingSteps: [
          "Moderator slows fast neutrons; control rods absorb neutrons; concrete shielding attenuates radiation.",
          "Spent fuel contains long-lived radioactive fission products needing cooling ponds and secure long-term storage.",
        ],
      },
    ],
    workedSolution: `(a) $P_{\\text{th}} = ${fmt3(pTh4, "MW")}$. (b) Fission rate $= ${fmt3(rate4, "s⁻¹")}$. (c) ${hxAnc4}. (d) Moderator thermalizes fast neutrons, control rods absorb excess neutrons to keep the chain reaction critical, shielding absorbs gamma/neutron flux, and high-level long-lived radioactive waste requires isolated deep storage.`,
    markScheme: [
      { code: "M1", criterion: "Applies P_th = P_el / η = 1050 / 0.350.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains thermal power ${fmt3(pTh4, "MW")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes energy per fission Q = 0.220 × 931.5 MeV in joules and divides P_th by Q.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains fission rate ${fmt3(rate4, "s⁻¹")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States heat exchanger transfers thermal energy from hot primary coolant to boil secondary water into steam.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States heat exchanger isolates radioactive primary loop from turbines (${hxAnc4}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Correctly states role of moderator (slows fast neutrons to thermal speeds).", marks: 1, partId: "d" },
      { code: "B2", criterion: "Correctly states roles of control rods (absorb neutrons) and biological shielding (absorbs radiation).", marks: 1, partId: "d" },
      { code: "B3", criterion: "Identifies long half-lives / high radioactivity requiring secure long-term geological storage.", marks: 1, partId: "d" },
    ],
    totalMarks: 9,
    generatorModel: model,
  };

  return [c1, c2, c3, c4];
}

/* ========================================================================== */
/*  Public Generator Entry Point (132 Verified Candidates: 12 × 11 Plugins)   */
/* ========================================================================== */

export function generateIbPartialCompleteCandidates(
  options: GenerateIbPartialCompleteOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED;
  const generatorModel =
    options.generatorModel ?? IB_PARTIAL_COMPLETE_DEFAULT_MODEL;

  const candidates: CandidateQuestionInput[] = [];
  let cursor = 1;

  // 1. Bank 1: 44 Pure Qualitative Paper 1A MCQs (4 per plugin × 11)
  for (const bp of QUAL_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchorText = strVal(solved, bp.targetQuantityKey);
    const rawCorrect = `${bp.correctPrefix ?? ""}${anchorText}`.trim();
    const correctText =
      rawCorrect.charAt(0).toUpperCase() +
      rawCorrect.slice(1) +
      (rawCorrect.endsWith(".") ? "" : ".");
    const optionsList = buildVerbalOptions(correctText, bp.distractors, seed);
    const hiddenList = [bp.targetQuantityKey, ...(bp.extraHidden ?? [])];

    candidates.push({
      id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-qual-${bp.slug}`,
      conceptId: PLUGIN_CONCEPT_ID[bp.kind],
      templateArchetype: bp.kind,
      seed,
      syllabi: ibTags(bp.subtopic),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: hiddenList,
      requiredGivens: [],
      questionPlan: {
        targetSummary: `Assess qualitative physics understanding of ${bp.planTopicPhrase}`,
        distractorStrategy: [
          "Reversing physical direction or scaling law in conceptual reasoning",
          "Confusing neighbouring regimes or boundary conditions",
          "Applying a common conceptual examination misconception",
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

  // 2. Bank 2: 44 Calculation Paper 1A MCQs (4 per plugin × 11)
  for (const bp of QUANT_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const truth = numVal(solved, bp.targetQuantityKey);
    const distractors = bp.buildDistractors(solved);
    const optionsList = buildNumericOptions(truth, bp.unit, distractors, seed);
    const { worked, markCriterion } = bp.buildWorked(solved);

    candidates.push({
      id: `${IB_PARTIAL_COMPLETE_ID_PREFIX}-quant-${bp.slug}`,
      conceptId: PLUGIN_CONCEPT_ID[bp.kind],
      templateArchetype: bp.kind,
      seed,
      syllabi: ibTags(bp.subtopic),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [...bp.hiddenQuantities],
      requiredGivens: [...bp.requiredGivens],
      questionPlan: {
        targetSummary: `Assess quantitative calculation for ${bp.planTopicPhrase}`,
        distractorStrategy: [
          "Omitting a required trigonometric component or boundary factor",
          "Failing to convert metric prefixes consistently into base SI units",
          "Applying an inverted ratio or incorrect power scaling law",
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

  // 3. Bank 3: 44 Structured Paper 2 Items (4 per plugin × 11; 22 focused 6–7m + 22 extended 8–10m)
  const structuredGroups = [
    buildA1Structured(baseSeed + cursor, generatorModel),
    buildA2Structured(baseSeed + cursor + 10, generatorModel),
    buildA3Structured(baseSeed + cursor + 20, generatorModel),
    buildB5Structured(baseSeed + cursor + 30, generatorModel),
    buildC1Structured(baseSeed + cursor + 40, generatorModel),
    buildC2Structured(baseSeed + cursor + 50, generatorModel),
    buildC3Structured(baseSeed + cursor + 60, generatorModel),
    buildC4Structured(baseSeed + cursor + 70, generatorModel),
    buildD1Structured(baseSeed + cursor + 80, generatorModel),
    buildD4Structured(baseSeed + cursor + 90, generatorModel),
    buildE3E4Structured(baseSeed + cursor + 100, generatorModel),
  ];
  for (const grp of structuredGroups) {
    candidates.push(...grp);
  }

  // Keep verified IB Data Booklet constant imports referenced cleanly
  void IB_ATOMIC_MASS_U_MEV;
  void IB_ELEMENTARY_E;
  void IB_G_CONST;
  void IB_PLANCK_H;
  void IB_SPEED_C;

  return candidates;
}
