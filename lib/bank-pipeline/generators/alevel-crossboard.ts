import { buildOptionEquivalenceKey } from "@/lib/bank-pipeline/numeric-checker";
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
} from "@/lib/bank-pipeline/types";
import {
  ALEVEL_CROSSBOARD_PLUGINS_BY_KIND,
  ALEVEL_ELEMENTARY_E,
  ALEVEL_EPSILON_0,
  ALEVEL_G_MS2,
  ALEVEL_PLANCK_H,
  ALEVEL_SPEED_C,
  AlevelCrossboardScenarioKind,
} from "@/lib/visuals/alevel-crossboard";

export const ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED = 80_000_000;
export const ALEVEL_CROSSBOARD_ID_PREFIX = "sp-v3-al-xb";
export const ALEVEL_CROSSBOARD_DEFAULT_MODEL =
  "deterministic-alevel-crossboard-v3/1.0.0";

export interface GenerateAlevelCrossboardOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

/* -------------------------------------------------------------------------- */
/*  Formatting, Solver Dispatch & Syllabus Helpers                            */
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
  kind: AlevelCrossboardScenarioKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  return ALEVEL_CROSSBOARD_PLUGINS_BY_KIND[kind].solve(spec).quantities;
}

function domainForKind(kind: AlevelCrossboardScenarioKind): PhysicsDomainId {
  return ALEVEL_CROSSBOARD_PLUGINS_BY_KIND[kind].domain;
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

type XbSubtopicKey =
  | "3.10-Y13"
  | "3.4.2-Y12"
  | "3.4.1-Y13"
  | "3.4.1-Y12"
  | "3.7.5-Y13"
  | "3.7.4-Y13"
  | "3.2.2-Y12"
  | "3.7.2-Y13";

const XB_SYLLABUS_MAP: Readonly<
  Record<XbSubtopicKey, { level: "Y12" | "Y13"; topicId: string; subtopicId: string }>
> = {
  "3.10-Y13": {
    level: "Y13",
    topicId: "alevel-options-9-13",
    subtopicId: "alevel-3-10-medical-physics",
  },
  "3.4.2-Y12": {
    level: "Y12",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-2-materials-young-modulus",
  },
  "3.4.1-Y13": {
    level: "Y13",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-1-force-energy-momentum",
  },
  "3.4.1-Y12": {
    level: "Y12",
    topicId: "alevel-sec4-mechanics-materials",
    subtopicId: "alevel-3-4-1-force-energy-momentum",
  },
  "3.7.5-Y13": {
    level: "Y13",
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-5-magnetic-fields-induction-ac",
  },
  "3.7.4-Y13": {
    level: "Y13",
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-4-capacitance",
  },
  "3.2.2-Y12": {
    level: "Y12",
    topicId: "alevel-sec2-particles-radiation",
    subtopicId: "alevel-3-2-2-quantum-phenomena",
  },
  "3.7.2-Y13": {
    level: "Y13",
    topicId: "alevel-sec7-fields-consequences",
    subtopicId: "alevel-3-7-2-gravitational-fields",
  },
};

function xbTags(key: XbSubtopicKey): SyllabusTag[] {
  const m = XB_SYLLABUS_MAP[key];
  return [
    {
      syllabus: "alevel",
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
      rationale: "Introduces an extraneous factor of two when rearranging the governing equation.",
    },
    {
      value: correctValue * 1.414,
      rationale: "Applies an incorrect square-root-of-two scaling factor.",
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
/*  BANK 1: 32 PURE QUALITATIVE MCQs (4 PER PLUGIN × 8)                       */
/* ========================================================================== */

interface QualMcqBlueprint {
  readonly slug: string;
  readonly kind: AlevelCrossboardScenarioKind;
  readonly subtopic: XbSubtopicKey;
  readonly conceptId: string;
  readonly planTopicPhrase: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly extraHidden?: readonly string[];
  readonly stem: string;
  readonly correctPrefix?: string;
  readonly distractors: readonly [
    VerbalDistractor,
    VerbalDistractor,
    VerbalDistractor,
  ];
  readonly workedNote: string;
}

const QUAL_MCQ_SPECS: readonly QualMcqBlueprint[] = [
  // ---- 1. al-xb-doppler-ultrasound-blood (4 qual MCQs) ----
  {
    slug: "dop-q1",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "double Doppler frequency shift in arterial ultrasound",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 5.0,
      bloodSpeedMs: 0.45,
      angleDeg: 60,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "doubleShiftAnchor",
    stem: "In Doppler ultrasound monitoring of an artery, the frequency shift obeys $\\Delta f / f = (2v\\cos\\theta)/c$. Why does the factor of 2 appear in this expression?",
    correctPrefix: "Because ",
    distractors: [
      {
        text: "Because two separate piezoelectric crystals must transmit simultaneously from opposite sides of the limb.",
        rationale: "A single transducer probe transmits and receives; the factor of two comes from reflection off moving scatterers.",
      },
      {
        text: "Because ultrasound waves travel at twice the speed in arterial blood compared with surrounding soft tissue.",
        rationale: "Ultrasound speed is nearly identical (~1540 m s⁻¹) in soft tissue and blood.",
      },
      {
        text: "Because blood flows simultaneously in two opposite directions along the same uniform artery.",
        rationale: "Arterial blood flows in one bulk direction during systole; the factor of two arises from receiving and re-emitting the wave.",
      },
    ],
    workedNote:
      "Moving red blood cells encounter a Doppler-shifted wave as moving observers and then reflect it back as moving sources, producing a double shift.",
  },
  {
    slug: "dop-q2",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "acoustic impedance matching with ultrasound coupling gel",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 4.5,
      bloodSpeedMs: 0.35,
      angleDeg: 50,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "couplingGelAnchor",
    stem: "Before placing a Doppler ultrasound transducer against a patient's neck over the carotid artery, a sonographer applies a thin layer of water-based gel. What is the primary physical role of this gel?",
    distractors: [
      {
        text: "It absorbs reflected ultrasound echoes so that only the transmitted beam reaches the arterial wall.",
        rationale: "Reflected echoes are essential for measuring the Doppler shift and must transmit back into the probe.",
      },
      {
        text: "It cools the skin so that the speed of ultrasound in red blood cells drops by half.",
        rationale: "Coupling gel is used for acoustic impedance matching, not for significantly changing wave speed in blood.",
      },
      {
        text: "It refracts the ultrasound beam to 90° so that the beam strikes the blood flow perpendicularly.",
        rationale: "A 90° beam gives cos 90° = 0 and therefore zero Doppler frequency shift.",
      },
    ],
    workedNote:
      "Air has an acoustic impedance roughly four orders of magnitude below soft tissue, so air gaps reflect almost 100% of incident ultrasound.",
  },
  {
    slug: "dop-q3",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "effect of transducer angle on measured Doppler shift",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 6.0,
      bloodSpeedMs: 0.6,
      angleDeg: 55,
      ultrasoundSpeedMs: 1550,
      direction: "away",
    },
    targetQuantityKey: "angleEffectAnchor",
    stem: "A clinician tilts a Doppler ultrasound probe from 65° to 35° relative to the axis of a blood vessel carrying steady blood flow. Which statement correctly explains how the angle affects the measured frequency shift?",
    distractors: [
      {
        text: "Only the velocity component perpendicular to the ultrasound beam causes a shift, so holding the probe at 90° maximises the signal.",
        rationale: "Confuses cos θ with sin θ; at 90° there is no velocity component along the beam so Δf = 0.",
      },
      {
        text: "Changing the probe angle leaves the measured frequency shift unchanged because red blood cells scatter waves isotropically.",
        rationale: "Although scattering occurs in many directions, the Doppler shift depends directly on cos θ along the beam axis.",
      },
      {
        text: "Decreasing the beam angle reduces the measured frequency shift because cos θ falls towards zero as θ decreases.",
        rationale: "Reverses the behaviour of cosine: cos θ increases towards 1 as θ approaches 0°.",
      },
    ],
    workedNote:
      "Since Δf = (2 f v cos θ)/c, lowering θ increases cos θ and enlarges the component v cos θ along the ultrasound beam.",
  },
  {
    slug: "dop-q4",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "direction of frequency shift for receding arterial flow",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 8.0,
      bloodSpeedMs: 0.5,
      angleDeg: 45,
      ultrasoundSpeedMs: 1540,
      direction: "away",
    },
    targetQuantityKey: "directionSignAnchor",
    stem: "In the venous scan shown, blood flows steadily away from the angled ultrasound transducer. How does the frequency of the reflected ultrasound returning to the probe compare with the emitted frequency?",
    distractors: [
      {
        text: "Blood moving away from the transducer reflects ultrasound at a higher received frequency than the emitted frequency.",
        rationale: "Receding scatterers stretch the wavefront spacing, decreasing rather than increasing received frequency.",
      },
      {
        text: "The received frequency equals the emitted frequency because the double shift cancels on the return path.",
        rationale: "Both shifts are in the same downward direction, doubling rather than cancelling the shift.",
      },
      {
        text: "The received frequency alternates randomly above and below the emitted frequency for steady laminar flow.",
        rationale: "Steady flow away from the probe produces a consistent negative frequency shift.",
      },
    ],
    workedNote:
      "When scatterers move away from the probe, the reflected wavelength increases and the received frequency is lower than f.",
  },

  // ---- 2. al-xb-stokes-viscosity-flow (4 qual MCQs) ----
  {
    slug: "stk-q1",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "validity conditions for Stokes viscous drag law",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.41,
      flowMode: "laminar",
    },
    targetQuantityKey: "stokesConditionsAnchor",
    stem: "A student uses Stokes' law $F = 6\\pi\\eta r v$ to analyse a ball bearing descending through glycerol. Which condition is required for Stokes' law to remain valid?",
    distractors: [
      {
        text: "Stokes law requires a rough irregular sphere moving rapidly in turbulent flow close to the cylinder wall.",
        rationale: "High speed, roughness, turbulence, and wall proximity all invalidate F = 6πηrv.",
      },
      {
        text: "Stokes law applies at any speed provided the fluid density exceeds the sphere density.",
        rationale: "If fluid density exceeds sphere density the sphere floats upwards, and turbulent wakes break Stokes' law at high speeds.",
      },
      {
        text: "Stokes law holds only when upthrust is zero and the sphere accelerates uniformly throughout the cylinder.",
        rationale: "Upthrust is always present in a liquid and terminal velocity requires zero acceleration.",
      },
    ],
    workedNote:
      "Stokes' equation F = 6πηrv is derived for small smooth spheres moving slowly enough to maintain laminar flow without wall interference.",
  },
  {
    slug: "stk-q2",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "distinguishing laminar and turbulent fluid flow streamlines",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 3.0,
      sphereDensityKgM3: 7850,
      fluidDensityKgM3: 920,
      viscosityPaS: 0.85,
      flowMode: "turbulent",
    },
    targetQuantityKey: "laminarVsTurbulentAnchor",
    stem: "The figure compares fluid streamlines around a sphere in two regimes. Which statement accurately contrasts laminar flow with turbulent flow?",
    distractors: [
      {
        text: "Laminar flow contains rapidly spinning eddies and lateral mixing whereas turbulent flow follows smooth parallel paths.",
        rationale: "Swaps the physical definitions of laminar and turbulent flow.",
      },
      {
        text: "In laminar flow fluid velocity fluctuates unpredictably with time at every fixed point while turbulent flow is strictly steady.",
        rationale: "Steady velocity at each point is a hallmark of laminar flow, not turbulent flow.",
      },
      {
        text: "Laminar flow occurs only in gases while turbulent flow occurs exclusively in dense liquids.",
        rationale: "Both gases and liquids can exhibit either laminar or turbulent flow depending on speed, size, and viscosity.",
      },
    ],
    workedNote:
      "Laminar flow has ordered, non-crossing streamlines; turbulent flow involves unsteady vortices and mixing between layers.",
  },
  {
    slug: "stk-q3",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "effect of temperature on liquid viscosity and terminal speed",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.5,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1250,
      viscosityPaS: 1.15,
      flowMode: "laminar",
    },
    targetQuantityKey: "temperatureLiquidViscosityAnchor",
    stem: "A column of syrup used in a falling-ball viscosity practical is warmed from 18 °C to 35 °C while using the same steel ball bearing. What happens to the liquid's viscosity and the sphere's terminal speed?",
    distractors: [
      {
        text: "Increasing liquid temperature strengthens intermolecular bonds so liquid viscosity increases and terminal speed decreases.",
        rationale: "Applies the gas-viscosity trend to a liquid; warming a liquid reduces its viscosity.",
      },
      {
        text: "Liquid viscosity stays constant with temperature so the sphere reaches the exact same terminal speed.",
        rationale: "Liquid viscosity is strongly temperature-sensitive and must be controlled during viscometry.",
      },
      {
        text: "Liquid viscosity decreases so upthrust vanishes and the sphere accelerates at 9.81 m s⁻².",
        rationale: "Upthrust depends on fluid density rather than viscosity and does not vanish when warmed.",
      },
    ],
    workedNote:
      "In liquids, higher thermal kinetic energy helps molecules overcome cohesive forces, reducing η and raising v_t = 2r²(ρ_s − ρ_f)g/(9η).",
  },
  {
    slug: "stk-q4",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "placement of timing markers in falling-sphere viscometry",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 1.5,
      sphereDensityKgM3: 7900,
      fluidDensityKgM3: 1180,
      viscosityPaS: 0.95,
      flowMode: "laminar",
    },
    targetQuantityKey: "cp4ProcedureAnchor",
    stem: "In the falling-sphere viscosity practical shown, why is the upper rubber timing band placed several centimetres beneath the liquid meniscus rather than right at the surface?",
    correctPrefix: "To ",
    distractors: [
      {
        text: "To prevent the liquid from exerting any Archimedes upthrust while the stopwatch is running.",
        rationale: "Upthrust acts whenever the sphere is submerged and is explicitly included in the Stokes terminal-speed equation.",
      },
      {
        text: "To ensure the ball bearing accelerates uniformly between the two bands so SUVAT equations apply.",
        rationale: "Timing must take place at constant terminal velocity, not during acceleration.",
      },
      {
        text: "To increase the turbulence in the wake so that viscous drag becomes independent of radius.",
        rationale: "Turbulence invalidates Stokes' law, which requires slow laminar descent.",
      },
    ],
    workedNote:
      "Immediately after release the sphere accelerates until drag grows to balance W − U; timing begins below the surface so v = d/t measures terminal speed.",
  },

  // ---- 3. al-xb-2d-momentum-p2-over-2m (4 qual MCQs) ----
  {
    slug: "m2d-q1",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "component-wise conservation of two-dimensional linear momentum",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.2,
      mass2Kg: 0.2,
      initialSpeed1Ms: 5.0,
      finalSpeed1Ms: 4.0,
      scatterAngle1Deg: 36.87,
    },
    targetQuantityKey: "vectorConservationAnchor",
    stem: "Two pucks collide obliquely on a horizontal frictionless air table as illustrated. Which statement correctly expresses the principle of momentum conservation in two dimensions?",
    distractors: [
      {
        text: "Only the scalar magnitudes of momentum add after the collision so p₁ + p₂ always equals p₀.",
        rationale: "Momentum is a vector; scalar sums exceed the resultant whenever post-collision velocities diverge at an angle.",
      },
      {
        text: "Momentum is conserved along the initial direction of motion but perpendicular momentum components can take any non-zero sum.",
        rationale: "With zero initial y-momentum and no net external force, the perpendicular components must sum to zero.",
      },
      {
        text: "Two-dimensional momentum is conserved only when the collision is completely elastic.",
        rationale: "Vector momentum is conserved in both elastic and inelastic isolated collisions.",
      },
    ],
    workedNote:
      "Because momentum is a vector, zero net external force guarantees Σp_x and Σp_y are conserved separately.",
  },
  {
    slug: "m2d-q2",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "scaling of kinetic energy with momentum squared over twice mass",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.4,
      mass2Kg: 0.6,
      initialSpeed1Ms: 6.0,
      finalSpeed1Ms: 3.0,
      scatterAngle1Deg: 30,
    },
    targetQuantityKey: "p2Over2mRelationAnchor",
    stem: "A particle's kinetic energy can be written in terms of momentum $p$ and mass $m$ as $E_k = p^2/(2m)$. Which conclusion follows directly from this relation?",
    distractors: [
      {
        text: "For a particle of fixed mass doubling its momentum merely doubles its kinetic energy.",
        rationale: "Kinetic energy varies as the square of momentum (p²), not linearly with p.",
      },
      {
        text: "Two particles carrying the same momentum always possess the same kinetic energy regardless of their masses.",
        rationale: "At identical momentum p, the lighter particle has greater kinetic energy since E_k ∝ 1/m.",
      },
      {
        text: "Halving a particle's mass at fixed momentum halves its kinetic energy.",
        rationale: "Mass sits in the denominator of p²/(2m), so halving mass doubles kinetic energy.",
      },
    ],
    workedNote:
      "From E_k = p²/(2m), for constant mass E_k ∝ p², so doubling p increases E_k by a factor of 2² = 4.",
  },
  {
    slug: "m2d-q3",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "right-angle scattering in equal-mass elastic oblique collisions",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.25,
      mass2Kg: 0.25,
      initialSpeed1Ms: 6.0,
      finalSpeed1Ms: 3.0,
      scatterAngle1Deg: 60,
    },
    targetQuantityKey: "equalMassRightAngleAnchor",
    stem: "A moving snooker ball makes a glancing, frictionless elastic collision with an identical stationary ball. Using both vector momentum conservation and $E_k = p^2/(2m)$, what geometric outcome must hold?",
    distractors: [
      {
        text: "Both identical spheres must rebound straight backwards along the incident line at half the original speed.",
        rationale: "Rebounding straight back violates forward x-momentum conservation.",
      },
      {
        text: "The angle between their post-collision paths is always strictly less than forty-five degrees.",
        rationale: "Since p₀² = p₁² + p₂² by energy conservation for equal masses, the closed momentum triangle must be right-angled.",
      },
      {
        text: "The two identical spheres always separate symmetrically at sixty degrees on each side of the original line.",
        rationale: "Angles depend on the impact parameter, though their sum θ₁ + θ₂ is always 90° for equal-mass elastic glancing collisions.",
      },
    ],
    workedNote:
      "Equal masses m yield p₀²/(2m) = p₁²/(2m) + p₂²/(2m) ⇒ p₀² = p₁² + p₂², which by Pythagoras forces a 90° angle between p₁ and p₂.",
  },
  {
    slug: "m2d-q4",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "distinguishing elastic and inelastic collisions via momentum and energy",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.5,
      mass2Kg: 0.5,
      initialSpeed1Ms: 8.0,
      finalSpeed1Ms: 4.0,
      scatterAngle1Deg: 35,
    },
    targetQuantityKey: "elasticVsInelasticAnchor",
    stem: "When analysing an isolated oblique collision recorded on a stroboscopic video, how do elastic and inelastic collisions compare?",
    distractors: [
      {
        text: "An elastic collision conserves kinetic energy without conserving momentum whereas an inelastic collision conserves only momentum.",
        rationale: "All isolated collisions obey Newton's third law and conserve total vector momentum.",
      },
      {
        text: "Total energy is destroyed in an inelastic collision while momentum doubles to compensate.",
        rationale: "Total energy is always conserved; in an inelastic collision kinetic energy transfers into thermal or sound stores.",
      },
      {
        text: "Neither kinetic energy nor vector momentum is conserved whenever particles deflect in two dimensions.",
        rationale: "Vector momentum is always conserved in an isolated two-dimensional collision.",
      },
    ],
    workedNote:
      "Vector momentum is conserved in every isolated collision; checking Σp²/(2m) before and after identifies whether kinetic energy was conserved.",
  },

  // ---- 4. al-xb-linac-bubble-chamber (4 qual MCQs: 2 linac + 2 bubble-chamber) ----
  {
    slug: "lin-q1",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "increasing drift-tube lengths in radio-frequency linear accelerators",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 40,
      gapVoltageKV: 50,
      tubeNumberN: 4,
    },
    targetQuantityKey: "linacDriftTubeAnchor",
    stem: "In the radio-frequency linear accelerator (linac) shown, successive cylindrical drift tubes connected alternately to a fixed-frequency AC supply are made progressively longer. Why is this necessary?",
    correctPrefix: "Because ",
    distractors: [
      {
        text: "Because longer tubes generate a stronger uniform electric field inside the metal cylinder to accelerate the beam continuously.",
        rationale: "Inside a hollow conductor the electric field is zero; acceleration occurs strictly across the gaps.",
      },
      {
        text: "Because the frequency of the radio-frequency supply must decrease steadily along the length of the linac.",
        rationale: "The RF supply runs at a single fixed frequency f, requiring tube lengths to grow as Lₙ = vₙ/(2f).",
      },
      {
        text: "Because protons lose kinetic energy inside each tube and need extra distance to slow down before the next gap.",
        rationale: "Protons travel at constant speed in vacuum inside each shielded tube and gain energy across every gap.",
      },
    ],
    workedNote:
      "At fixed RF frequency f, each polarity reversal occurs every T/2 = 1/(2f). As speed grows as √n, tube length Lₙ = vₙ/(2f) must scale as √n.",
  },
  {
    slug: "lin-q2",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "shielded zero-field motion inside linac drift tubes",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 30,
      gapVoltageKV: 60,
      tubeNumberN: 6,
    },
    targetQuantityKey: "linacZeroFieldAnchor",
    stem: "Why does a proton travelling along the central axis of a linac experience acceleration only between adjacent drift tubes and not while passing through the interior of a tube?",
    correctPrefix: "Because ",
    distractors: [
      {
        text: "Because a strong transverse magnetic field inside each tube cancels the forward electric force.",
        rationale: "Linac drift tubes rely on electrostatic shielding, not cancelling magnetic fields.",
      },
      {
        text: "Because the AC supply is switched off completely whenever protons enter a drift tube.",
        rationale: "The AC voltage reverses polarity smoothly while the beam is shielded inside the tube.",
      },
      {
        text: "Because protons become electrically neutral inside a metal cylinder and regain charge in the vacuum gaps.",
        rationale: "Proton charge +e is invariant; the interior electric field is zero inside a Faraday-shielded conductor.",
      },
    ],
    workedNote:
      "Hollow metallic drift tubes act as Faraday cages with zero internal electric field, shielding particles while the RF polarity reverses.",
  },
  {
    slug: "lin-q3",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "inward spiralling of charged particle tracks in a bubble chamber",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "electron",
      magneticFieldT: 0.12,
      trackRadiusCm: 8.5,
    },
    targetQuantityKey: "bubbleChamberSpiralAnchor",
    stem: "In a liquid-hydrogen bubble chamber placed inside a uniform magnetic field, an electron track curves into a tightening inward spiral rather than a closed circle. What physical process causes the radius to decrease?",
    distractors: [
      {
        text: "The magnetic force does continuous negative work on the electron so its speed decreases along the track.",
        rationale: "Magnetic Lorentz force is always perpendicular to velocity and therefore does zero work.",
      },
      {
        text: "The uniform magnetic field strength steadily doubles as the particle moves through the chamber.",
        rationale: "The applied magnetic field is uniform and constant; radius falls because momentum p drops in r = p/(BQ).",
      },
      {
        text: "The electron gains mass from absorbing hydrogen nuclei while keeping constant momentum.",
        rationale: "Radius r = p/(BQ) falls because momentum decreases via ionising collisions, not by absorbing nuclei.",
      },
    ],
    workedNote:
      "Since r = p/(BQ), collisions that ionise liquid hydrogen remove kinetic energy and momentum p, progressively shrinking track radius r.",
  },
  {
    slug: "lin-q4",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "interpreting gamma pair-creation tracks in a magnetic field",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "electron",
      magneticFieldT: 0.18,
      trackRadiusCm: 6.0,
    },
    targetQuantityKey: "pairCreationTrackAnchor",
    stem: "A bubble-chamber photograph shows two symmetric spirals emerging suddenly from an empty point in the liquid and curving in opposite directions. Which physical interpretation explains this signature?",
    distractors: [
      {
        text: "A single negatively charged proton splits spontaneously into two neutrons that curve apart in the magnetic field.",
        rationale: "Protons are positive, neutrons are uncharged and leave no curved tracks, and charge conservation would fail.",
      },
      {
        text: "An incoming gamma photon leaves a thick straight ionisation track before bouncing off an electron at rest.",
        rationale: "Uncharged photons cannot directly ionise along a continuous track and therefore leave no visible trail before the vertex.",
      },
      {
        text: "Two electrons enter from opposite ends of the chamber and annihilate at the vertex to produce a stationary proton.",
        rationale: "Two identical charges moving in the same direction curve the same way, and two electrons cannot annihilate into a proton.",
      },
    ],
    workedNote:
      "An invisible neutral photon undergoes pair production γ → e⁻ + e⁺; equal-magnitude opposite charges curve oppositely with matched initial radii.",
  },

  // ---- 5. al-xb-spherical-capacitor (4 qual MCQs) ----
  {
    slug: "sph-q1",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "derivation of isolated conducting sphere capacitance",
    difficulty: "foundation",
    questionStyle: "derivation",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 15.0,
      potential1KV: 20.0,
      showSharing: false,
    },
    targetQuantityKey: "sphericalCapDerivationAnchor",
    stem: "An isolated hollow metal dome of radius $R$ stands on an insulating column in air. How is its capacitance formula derived from electrostatics?",
    distractors: [
      {
        text: "Equating surface field E = Q/(4πε₀R²) to Q/V gives C = 4πε₀R², proportional to surface area.",
        rationale: "Confuses electric field strength E with electric potential V; capacitance depends on V = Q/(4πε₀R), not E.",
      },
      {
        text: "Using the parallel-plate formula with area 4πR² and separation R gives C = 4πε₀/R, inversely proportional to radius.",
        rationale: "Inverts the dependence on R; a larger sphere stores more charge per volt so C increases linearly with R.",
      },
      {
        text: "Because there is no second nearby plate, an isolated conducting sphere has strictly zero capacitance.",
        rationale: "An isolated sphere stores charge relative to zero potential at infinity, giving finite capacitance C = 4πε₀R.",
      },
    ],
    workedNote:
      "From V = Q/(4πε₀R) and C = Q/V, dividing Q by V yields C = 4πε₀R directly proportional to sphere radius R.",
  },
  {
    slug: "sph-q2",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "charge redistribution equilibrium between connected conducting spheres",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 18.0,
      potential1KV: 30.0,
      radius2Cm: 12.0,
      showSharing: true,
    },
    targetQuantityKey: "chargeSharingEquilibriumAnchor",
    stem: "Two widely separated conducting spheres of unequal radii $R_1$ and $R_2$ are linked by closing switch S on a thin conducting wire. What condition determines the final equilibrium state?",
    distractors: [
      {
        text: "Charge flows until both spheres hold equal amounts of charge regardless of their radii.",
        rationale: "Equal charge would place the smaller sphere at a higher potential V = Q/(4πε₀R), driving charge back towards the larger sphere.",
      },
      {
        text: "All excess charge drains onto the smaller sphere because its surface curvature produces a stronger field.",
        rationale: "Charge flows until potentials equalise, leaving more charge on the larger sphere (Q ∝ R).",
      },
      {
        text: "Charge flows until both spheres have identical electric field strength at their surfaces.",
        rationale: "Equilibrium requires zero potential difference (equal V), not equal surface field E = V/R.",
      },
    ],
    workedNote:
      "Electrons move along the connecting wire until ΔV = 0, so V₁ = V₂ and total charge Q = Q₁' + Q₂' is conserved.",
  },
  {
    slug: "sph-q3",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "electrostatic energy dissipation during spherical capacitor charge sharing",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 20.0,
      potential1KV: 25.0,
      radius2Cm: 10.0,
      showSharing: true,
    },
    targetQuantityKey: "energyLossOnSharingAnchor",
    stem: "When a charged isolated conducting sphere is connected by a thin wire to an initially uncharged conducting sphere, total charge is conserved. What happens to the total stored electrostatic energy?",
    distractors: [
      {
        text: "Total stored electrostatic energy stays strictly unchanged because charge conservation forbids any energy loss.",
        rationale: "Since E_f = Q²/[2(C₁ + C₂)] < Q²/(2C₁), stored electrostatic energy always drops when charge redistributes.",
      },
      {
        text: "Total stored electrostatic energy increases because the combined capacitance C₁ + C₂ is larger than C₁.",
        rationale: "For fixed total charge Q, E = Q²/(2C_tot) decreases when total capacitance increases.",
      },
      {
        text: "All stored electrostatic energy vanishes completely as soon as the spheres share charge.",
        rationale: "A non-zero fraction R₁/(R₁ + R₂) of the initial electrostatic energy remains stored on the two spheres.",
      },
    ],
    workedNote:
      "At fixed total charge Q, increasing total capacitance from C₁ to C₁ + C₂ lowers E = Q²/(2C), dissipating ΔE as heat in the wire and EM radiation.",
  },
  {
    slug: "sph-q4",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "interior electric field and equipotential property of a charged dome",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 12.0,
      potential1KV: 18.0,
      showSharing: false,
    },
    targetQuantityKey: "zeroFieldInsideAnchor",
    stem: "A Van de Graaff dome is charged to a steady high positive potential on an insulating stand. Which statement accurately describes the electric field and potential inside the hollow metal dome?",
    distractors: [
      {
        text: "The electric potential drops to zero immediately inside the shell while the electric field reaches its maximum at the centre.",
        rationale: "Reverses field and potential: inside a conductor E = 0, which makes V constant (equal to the surface potential), not zero.",
      },
      {
        text: "Charge distributes uniformly throughout the air volume inside the dome so electric field increases linearly with radius.",
        rationale: "Mutual repulsion drives all net excess charge onto the exterior conducting surface.",
      },
      {
        text: "Electric field lines point radially inward inside the dome to balance the outward field outside.",
        rationale: "In electrostatic equilibrium no electric field can exist inside a conductor.",
      },
    ],
    workedNote:
      "Excess charge sits on the outer surface; E = 0 throughout the interior, so ΔV = 0 and the whole conductor is at uniform surface potential.",
  },

  // ---- 6. al-xb-led-planck-constant (4 qual MCQs) ----
  {
    slug: "led-q1",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "energy conservation condition at LED threshold voltage",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 590, 525, 470],
      measuredPlanckE34: 6.63,
      probeIndex: 2,
    },
    targetQuantityKey: "ledThresholdConditionAnchor",
    stem: "In the LED Planck constant experiment shown, a student slowly increases the potential difference across a forward-biased LED until it just begins to glow at $V_0$. What energy relation describes this threshold?",
    distractors: [
      {
        text: "Each emitted photon carries kinetic energy equal to half the supply current squared times resistance.",
        rationale: "Photon energy is set by the electron energy transfer eV₀ across the junction, not by I²R heating.",
      },
      {
        text: "Threshold voltage is directly proportional to LED wavelength because longer wavelengths require higher voltage.",
        rationale: "Longer wavelengths have lower photon energy hc/λ and therefore require smaller threshold voltages (red < blue).",
      },
      {
        text: "One electron produces thousands of visible photons simultaneously as soon as V₀ exceeds zero.",
        rationale: "In the threshold model each electron crossing the junction emits one photon of energy hf = eV₀.",
      },
    ],
    workedNote:
      "At switch-on threshold, electrical work eV₀ done per electron matches the emitted photon energy hf = hc/λ.",
  },
  {
    slug: "led-q2",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "extracting Planck constant from threshold voltage graph gradient",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [650, 590, 530, 470],
      measuredPlanckE34: 6.55,
      probeIndex: 1,
    },
    targetQuantityKey: "graphGradientAnchor",
    stem: "A student measures the switch-on voltage $V_0$ for five LEDs of known wavelengths $\\lambda$ and plots a graph to determine the Planck constant $h$. Which graph interpretation is correct?",
    distractors: [
      {
        text: "Plotting threshold voltage against wavelength yields a straight line through the origin with gradient hc divided by e.",
        rationale: "V₀ is inversely proportional to λ, so plotting V₀ against λ produces a curve rather than a straight line.",
      },
      {
        text: "Plotting threshold voltage against reciprocal wavelength gives a gradient equal directly to Planck constant h.",
        rationale: "Omits the constants c and e; the gradient is hc/e, so h = (e × gradient)/c.",
      },
      {
        text: "The y-intercept of V₀ against reciprocal wavelength gives the value of h divided by e.",
        rationale: "Ideally V₀ = (hc/e)(1/λ) passes through the origin; h is determined from the gradient, not the intercept.",
      },
    ],
    workedNote:
      "Rearranging eV₀ = hc/λ into y = mx gives V₀ = (hc/e)(1/λ), so plotting V₀ against 1/λ produces a line of gradient hc/e.",
  },
  {
    slug: "led-q3",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "reducing ambient-light error with a dark viewing tube",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [635, 585, 520, 465],
      measuredPlanckE34: 6.72,
      probeIndex: 0,
    },
    targetQuantityKey: "darkTubeObservationAnchor",
    stem: "During the LED Planck constant investigation in a lit classroom, why is the student advised to observe each LED through a matte black cardboard tube?",
    distractors: [
      {
        text: "The black tube cools the semiconductor junction so that the emitted wavelength shifts into the ultraviolet.",
        rationale: "A cardboard viewing tube shields against stray room light and does not cool the junction.",
      },
      {
        text: "The black tube acts as a diffraction grating to separate the LED light into discrete spectral orders.",
        rationale: "No diffraction grating is involved; the tube simply darkens the background around the LED.",
      },
      {
        text: "The black tube increases the series resistance so that the voltmeter draws larger current.",
        rationale: "A cardboard tube is optically shielding the eye and is not electrically connected to the circuit.",
      },
    ],
    workedNote:
      "Room lighting masks the very faint onset of LED emission, causing students to record a systematically high threshold voltage V₀.",
  },
  {
    slug: "led-q4",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "role of potential divider and protective resistor in LED testing",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 595, 525, 460],
      measuredPlanckE34: 6.63,
      probeIndex: 3,
    },
    targetQuantityKey: "potentialDividerControlAnchor",
    stem: "Look at the LED circuit on the left of the diagram. Why is a potentiometer wired as a potential divider together with a fixed series resistor $R$?",
    distractors: [
      {
        text: "A simple variable resistor in series always gives zero minimum voltage across the LED whereas a potential divider cannot reach zero.",
        rationale: "Reverses the two circuits: a potential divider reaches 0 V smoothly while a simple series rheostat cannot reduce p.d. to zero.",
      },
      {
        text: "The protective series resistor doubles the voltmeter reading so small threshold voltages become easier to read.",
        rationale: "The voltmeter is connected across the LED only, and R serves to protect the LED from excessive forward current.",
      },
      {
        text: "The potential divider converts the direct-current supply into high-frequency alternating current required by LEDs.",
        rationale: "LEDs operate on forward-biased DC; a potentiometer simply divides DC potential smoothly.",
      },
    ],
    workedNote:
      "A potential divider smoothly sweeps p.d. from 0 V upwards, while the series resistor limits current once the LED conducts sharply above V₀.",
  },

  // ---- 7. al-xb-stopping-distance-springs (4 qual MCQs: 2 stopping + 2 springs) ----
  {
    slug: "stp-q1",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.1-Y12",
    conceptId: "vehicle-stopping-distance",
    planTopicPhrase: "speed scaling of vehicle thinking and braking distances",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 20,
      reactionTimeS: 0.65,
      decelerationMs2: 6.25,
      vehicleMassKg: 1400,
    },
    targetQuantityKey: "stoppingScalingAnchor",
    stem: "The graph plots thinking distance, braking distance, and total stopping distance against initial vehicle speed $v$ for constant reaction time and constant braking force. Which statement accurately describes their speed dependence?",
    distractors: [
      {
        text: "Both thinking distance and braking distance are directly proportional to speed so doubling speed doubles stopping distance.",
        rationale: "While thinking distance doubles (vt_r), braking distance quadruples (v²/(2a)), so total stopping distance more than doubles.",
      },
      {
        text: "Thinking distance is proportional to speed squared whereas braking distance increases linearly with speed.",
        rationale: "Swaps the linear and quadratic terms of d_stop = vt_r + v²/(2a).",
      },
      {
        text: "Thinking distance is independent of speed because driver reaction time is constant.",
        rationale: "Although reaction time t_r is constant, distance travelled during reaction is vt_r, which increases linearly with v.",
      },
    ],
    workedNote:
      "During reaction time the car moves at constant speed (d_think = vt_r ∝ v); during braking F d_brake = ½mv² gives d_brake ∝ v².",
  },
  {
    slug: "stp-q2",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.1-Y12",
    conceptId: "vehicle-stopping-distance",
    planTopicPhrase: "separation of road-surface factors from driver-reaction factors",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 25,
      reactionTimeS: 0.7,
      decelerationMs2: 5.5,
      vehicleMassKg: 1500,
    },
    targetQuantityKey: "brakingFactorsAnchor",
    stem: "Heavy rain wets an asphalt motorway while an alert driver maintains the same cruise speed. How do the car's thinking distance and braking distance respond?",
    distractors: [
      {
        text: "Wet roads double the driver's physiological reaction time while leaving maximum tyre braking force unaffected.",
        rationale: "Road wetness reduces tyre-road friction (affecting braking), not driver nerve reaction time.",
      },
      {
        text: "Both thinking distance and braking distance decrease because water drag slows the vehicle rapidly.",
        rationale: "Water lowers static friction between tyres and tarmac, substantially lengthening braking distance.",
      },
      {
        text: "Neither thinking distance nor braking distance changes if the vehicle's mass stays constant.",
        rationale: "Reduced road friction lowers braking force F_b and deceleration a, increasing d_brake = v²/(2a).",
      },
    ],
    workedNote:
      "Road condition and tyre tread govern frictional braking force (braking distance), whereas driver alertness governs reaction time (thinking distance).",
  },
  {
    slug: "spr-q3",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.2-Y12",
    conceptId: "springs-series-parallel",
    planTopicPhrase: "derivation of effective spring constant for springs in series",
    difficulty: "standard",
    questionStyle: "derivation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 40,
      k2Nm: 60,
      loadN: 12,
    },
    targetQuantityKey: "seriesDerivationAnchor",
    stem: "Two light Hookean springs with constants $k_1$ and $k_2$ are connected end-to-end in series and support a load $F$, as shown on the left of the figure. Which reasoning gives the combined spring constant $k_s$?",
    distractors: [
      {
        text: "Springs in series share the same extension while the load splits equally between them, giving kₛ = k₁ + k₂.",
        rationale: "Applies the parallel-spring condition to a series arrangement.",
      },
      {
        text: "Only the upper spring supports load F while the lower spring carries zero tension, giving kₛ = k₁.",
        rationale: "Neglecting spring mass, static equilibrium requires every link in series to carry the full tension F.",
      },
      {
        text: "Tension doubles across the second spring so extensions cancel and kₛ = 2(k₁ + k₂).",
        rationale: "Both springs carry tension F and their extensions add: x = F/k₁ + F/k₂.",
      },
    ],
    workedNote:
      "In series each light spring carries tension F, so x = x₁ + x₂ = F/k₁ + F/k₂ ⇒ 1/k_s = 1/k₁ + 1/k₂.",
  },
  {
    slug: "spr-q4",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.2-Y12",
    conceptId: "springs-series-parallel",
    planTopicPhrase: "comparing stiffness and extension of parallel versus series springs",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 30,
      k2Nm: 60,
      loadN: 15,
    },
    targetQuantityKey: "stiffnessComparisonAnchor",
    stem: "Two springs $k_1$ and $k_2$ are tested first in series and then in parallel under the same hanging weight $F$. Which comparison between the two arrangements is always true?",
    distractors: [
      {
        text: "Connecting two springs in series always produces a stiffer combination with smaller extension than connecting them in parallel.",
        rationale: "Confuses springs with electrical resistors; parallel springs add stiffness (k₁ + k₂) while series springs reduce stiffness.",
      },
      {
        text: "Both series and parallel arrangements extend by the exact same distance because the hanging load F is identical.",
        rationale: "Series extension is F/k₁ + F/k₂, which is strictly larger than parallel extension F/(k₁ + k₂).",
      },
      {
        text: "The parallel system stores more elastic strain energy than the series system under the same hanging load F.",
        rationale: "Since E = ½Fx and F is identical, the larger series extension stores more elastic energy than the parallel system.",
      },
    ],
    workedNote:
      "Because k_p = k₁ + k₂ > k₁k₂/(k₁ + k₂) = k_s for all positive k₁, k₂, the parallel combination is always stiffer and extends less.",
  },

  // ---- 8. al-xb-kepler-xray-mechanisms (4 qual MCQs: 2 kepler/cosmo + 2 xray) ----
  {
    slug: "kep-q1",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.7.2-Y13",
    conceptId: "kepler-laws-cosmological-principle",
    planTopicPhrase: "planetary speed variation under Kepler second law",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 2.5,
      eccentricity: 0.4,
      perihelionSpeedKmS: 42.0,
    },
    targetQuantityKey: "perihelionSpeedAnchor",
    stem: "A comet orbits the Sun along the elliptical trajectory shown, sweeping out Area 1 near perihelion and an equal Area 2 near aphelion in identical time intervals $\\Delta t$. Which statement correctly explains its speed variation?",
    distractors: [
      {
        text: "The comet moves slowest at perihelion because the Sun's stronger gravitational pull acts backwards to brake the comet.",
        rationale: "Closer to the Sun gravitational potential energy is lower, so kinetic energy and orbital speed are highest at perihelion.",
      },
      {
        text: "The comet moves at constant orbital speed all around the ellipse because no external work is done over a complete orbit.",
        rationale: "Speed is constant only in a circular orbit; in an elliptical orbit r₁v₁ = r₂v₂ requires higher speed at smaller r.",
      },
      {
        text: "The comet sweeps out a larger area per second at aphelion because its radial distance r₂ is longer.",
        rationale: "Kepler's second law states that equal areas are swept in equal times throughout the orbit.",
      },
    ],
    workedNote:
      "By Kepler's 2nd law (and conservation of angular momentum r₁v₁ = r₂v₂), smaller radius r₁ at perihelion demands greater orbital speed v₁.",
  },
  {
    slug: "kep-q2",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.7.2-Y13",
    conceptId: "kepler-laws-cosmological-principle",
    planTopicPhrase: "meaning of homogeneity and isotropy in the Cosmological Principle",
    difficulty: "standard",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 4.0,
      eccentricity: 0.5,
      perihelionSpeedKmS: 36.0,
    },
    targetQuantityKey: "cosmologicalPrincipleAnchor",
    stem: "Modern Big Bang cosmology builds upon the Cosmological Principle. Which statement accurately defines the Cosmological Principle?",
    distractors: [
      {
        text: "The universe has a unique central galaxy from which matter density drops smoothly to zero at a physical boundary edge.",
        rationale: "Homogeneity and isotropy imply no privileged centre and no physical edge.",
      },
      {
        text: "Homogeneous means looking identical in all directions while isotropic means having the same chemical elements in every planet.",
        rationale: "Swaps homogeneous (uniform average density everywhere) and isotropic (same in all viewing directions).",
      },
      {
        text: "The universe is strictly static in time so the average distance between galaxy clusters never changes.",
        rationale: "The Cosmological Principle applies spatially at a given cosmic epoch; it does not forbid cosmic expansion.",
      },
    ],
    workedNote:
      "Homogeneous = same large-scale average density everywhere; isotropic = looks the same in every direction; plus universal physical laws.",
  },
  {
    slug: "xry-q3",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.10-Y13",
    conceptId: "xray-attenuation-mechanisms",
    planTopicPhrase: "role of high atomic number contrast media in photoelectric imaging",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 55,
      muCmInv: 0.35,
      thicknessCm: 4.0,
      atomicNumberHigh: 56,
      atomicNumberLow: 7,
    },
    targetQuantityKey: "contrastMediaAnchor",
    extraHidden: ["dominantMechanism"],
    stem: "Patients undergoing diagnostic X-ray imaging of the digestive tract often swallow a barium sulfate meal ($Z = 56$). Why does barium dramatically improve soft-tissue image contrast at diagnostic photon energies (~50 keV)?",
    distractors: [
      {
        text: "Barium nuclei emit bright visible fluorescence directly through the skin onto the photographic detector.",
        rationale: "Barium improves contrast by strongly absorbing incident X-rays via the photoelectric effect, not by emitting visible light.",
      },
      {
        text: "Barium has a lower atomic number than soft tissue so it lets more X-rays pass through the gut unhindered.",
        rationale: "Barium (Z = 56) has a far higher atomic number than soft tissue (Z ≈ 7) and absorbs strongly.",
      },
      {
        text: "At 50 keV barium triggers intense electron-positron pair production which blocks the X-ray beam.",
        rationale: "Pair production requires photon energy at least 1.02 MeV and cannot occur at 50 keV.",
      },
    ],
    workedNote:
      "At diagnostic energies (~20–100 keV) photoelectric absorption dominates with μ ∝ Z³, so high-Z barium or iodine casts a crisp X-ray shadow.",
  },
  {
    slug: "xry-q4",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.10-Y13",
    conceptId: "xray-attenuation-mechanisms",
    planTopicPhrase: "distinguishing Compton scattering from photoelectric absorption and pair production",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 600,
      muCmInv: 0.22,
      thicknessCm: 5.0,
      atomicNumberHigh: 20,
      atomicNumberLow: 7,
    },
    targetQuantityKey: "comptonScatterAnchor",
    extraHidden: ["dominantMechanism", "pairThresholdMeV"],
    stem: "When an intermediate-energy X-ray photon (~0.6 MeV) interacts with body tissue via Compton scattering, what happens to the photon and the atomic electron?",
    distractors: [
      {
        text: "The X-ray photon bounces elastically off an electron with zero energy transfer and unchanged wavelength.",
        rationale: "Describes simple (coherent) scattering at very low energies (< 20 keV), not Compton scattering.",
      },
      {
        text: "The X-ray photon disappears completely and converts into an electron and positron pair near the nucleus.",
        rationale: "Describes pair production, which requires at least 1.02 MeV.",
      },
      {
        text: "The X-ray photon is absorbed completely by an inner electron so no scattered photon emerges.",
        rationale: "Complete photon absorption describes the photoelectric effect, not Compton scattering.",
      },
    ],
    workedNote:
      "In Compton scattering, the photon transfers part of its energy and momentum to eject an outer electron and leaves with lower energy (longer λ).",
  },
];

/* ========================================================================== */
/*  BANK 2: 32 QUANTITATIVE CALCULATION MCQs (4 PER PLUGIN × 8)               */
/* ========================================================================== */

interface QuantMcqBlueprint {
  readonly slug: string;
  readonly kind: AlevelCrossboardScenarioKind;
  readonly subtopic: XbSubtopicKey;
  readonly conceptId: string;
  readonly planTopicPhrase: string;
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

const QUANT_MCQ_SPECS: readonly QuantMcqBlueprint[] = [
  // ---- 1. al-xb-doppler-ultrasound-blood (4 quant MCQs) ----
  {
    slug: "dop-c1",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "computing Doppler ultrasound frequency shift from blood flow speed",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 5.0,
      bloodSpeedMs: 0.45,
      angleDeg: 60,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "deltaFHz",
    hiddenQuantities: ["deltaFHz", "deltaFkHz"],
    requiredGivens: [
      { name: "transducerFreqMHz", value: 5.0, unit: "MHz", source: "either" },
      { name: "bloodSpeedMs", value: 0.45, unit: "m s⁻¹", source: "either" },
      { name: "angleDeg", value: 60, unit: "°", source: "either" },
      { name: "ultrasoundSpeedMs", value: 1540, unit: "m s⁻¹", source: "either" },
    ],
    unit: "Hz",
    stem: "A Doppler ultrasound probe emits waves of frequency 5.00 MHz at an angle of 60.0° to a femoral artery in which blood flows towards the probe at 0.450 m s⁻¹. Taking the speed of ultrasound in blood as 1540 m s⁻¹ and using $\\Delta f / f = (2v\\cos\\theta)/c$, calculate the magnitude of the frequency shift $\\Delta f$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "singleShiftTrapHz"),
        rationale: "Omits the factor of 2 required for the double Doppler shift upon reflection.",
      },
      {
        value: numVal(q, "sinAngleTrapHz"),
        rationale: "Uses sin θ instead of cos θ for the velocity component along the ultrasound beam.",
      },
      {
        value: numVal(q, "deltaFHz") * 2,
        rationale: "Multiplies by an extra factor of two when computing Δf.",
      },
    ],
    buildWorked: (q) => {
      const df = numVal(q, "deltaFHz");
      return {
        worked: `Δf = (2 f v cos θ) / c = (2 × 5.00 × 10⁶ × 0.450 × cos 60.0°) / 1540 = ${fmt3(df, "Hz")}.`,
        markCriterion: `Applies Δf = (2 f v cos θ) / c to obtain ${fmt3(df, "Hz")}.`,
      };
    },
  },
  {
    slug: "dop-c2",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "determining arterial blood speed from measured Doppler shift",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 4.0,
      bloodSpeedMs: 0.65,
      angleDeg: 45,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "bloodSpeedMs",
    hiddenQuantities: ["bloodSpeedMs"],
    requiredGivens: [
      { name: "transducerFreqMHz", value: 4.0, unit: "MHz", source: "either" },
      { name: "angleDeg", value: 45, unit: "°", source: "either" },
      { name: "ultrasoundSpeedMs", value: 1540, unit: "m s⁻¹", source: "either" },
      { name: "deltaFHz", value: 2388, unit: "Hz", source: "stem" },
    ],
    unit: "m s⁻¹",
    stem: "During a carotid ultrasound examination, a 4.00 MHz transducer angled at 45.0° to the vessel axis records a Doppler shift of 2390 Hz as blood moves towards the probe ($c = 1540\\text{ m s}^{-1}$). Using $\\Delta f / f = (2v\\cos\\theta)/c$, determine the speed $v$ of the blood.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "doubleSpeedTrapMs"),
        rationale: "Forgets the factor of 2 in the denominator when rearranging v = c Δf / (2 f cos θ).",
      },
      {
        value: numVal(q, "bloodSpeedMs") * 0.5,
        rationale: "Divides by an extra factor of 2 when solving for blood speed.",
      },
      {
        value: numVal(q, "bloodSpeedMs") * Math.cos((45 * Math.PI) / 180) ** 2,
        rationale: "Multiplies by cos θ instead of dividing by cos θ during rearrangement.",
      },
    ],
    buildWorked: (q) => {
      const v = numVal(q, "bloodSpeedMs");
      return {
        worked: `v = c Δf / (2 f cos θ) = (1540 × 2388) / (2 × 4.00 × 10⁶ × cos 45.0°) = ${fmt3(v, "m s⁻¹")}.`,
        markCriterion: `Rearranges v = c Δf / (2 f cos θ) to obtain ${fmt3(v, "m s⁻¹")}.`,
      };
    },
  },
  {
    slug: "dop-c3",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "calculating kilohertz Doppler shift in a brachial artery",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 8.0,
      bloodSpeedMs: 0.8,
      angleDeg: 30,
      ultrasoundSpeedMs: 1560,
      direction: "away",
    },
    targetQuantityKey: "deltaFkHz",
    hiddenQuantities: ["deltaFHz", "deltaFkHz"],
    requiredGivens: [
      { name: "transducerFreqMHz", value: 8.0, unit: "MHz", source: "either" },
      { name: "bloodSpeedMs", value: 0.8, unit: "m s⁻¹", source: "either" },
      { name: "angleDeg", value: 30, unit: "°", source: "either" },
      { name: "ultrasoundSpeedMs", value: 1560, unit: "m s⁻¹", source: "either" },
    ],
    unit: "kHz",
    stem: "An 8.00 MHz Doppler scanner is directed at 30.0° to a brachial artery in which blood flows away from the probe at 0.800 m s⁻¹ ($c = 1560\\text{ m s}^{-1}$). Calculate the frequency shift magnitude $\\Delta f$ in kilohertz using $\\Delta f/f = (2v\\cos\\theta)/c$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "deltaFkHz") * 0.5,
        rationale: "Applies a single Doppler shift instead of the double reflection shift.",
      },
      {
        value: numVal(q, "sinAngleTrapHz") / 1000,
        rationale: "Substitutes sin 30° in place of cos 30°.",
      },
      {
        value: numVal(q, "deltaFkHz") / Math.cos((30 * Math.PI) / 180),
        rationale: "Ignores the beam angle projection factor cos θ.",
      },
    ],
    buildWorked: (q) => {
      const dfk = numVal(q, "deltaFkHz");
      return {
        worked: `Δf = (2 × 8.00 × 10⁶ × 0.800 × cos 30.0°) / 1560 = ${fmt3(numVal(q, "deltaFHz"), "Hz")} = ${fmt3(dfk, "kHz")}.`,
        markCriterion: `Computes Δf = ${fmt3(dfk, "kHz")}.`,
      };
    },
  },
  {
    slug: "dop-c4",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "solving for beam angle from arterial speed and Doppler shift",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 6.0,
      bloodSpeedMs: 0.9,
      angleDeg: 52,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "angleDeg",
    hiddenQuantities: ["angleDeg", "cosTheta"],
    requiredGivens: [
      { name: "transducerFreqMHz", value: 6.0, unit: "MHz", source: "either" },
      { name: "bloodSpeedMs", value: 0.9, unit: "m s⁻¹", source: "either" },
      { name: "ultrasoundSpeedMs", value: 1540, unit: "m s⁻¹", source: "either" },
      { name: "deltaFHz", value: 4318, unit: "Hz", source: "stem" },
    ],
    unit: "°",
    stem: "A 6.00 MHz ultrasound transducer detects a Doppler shift of 4320 Hz from blood flowing at 0.900 m s⁻¹ towards the probe ($c = 1540\\text{ m s}^{-1}$). Using $\\Delta f/f = (2v\\cos\\theta)/c$, determine the angle $\\theta$ between the ultrasound beam and the artery.",
    buildDistractors: (q) => [
      {
        value: 90 - numVal(q, "angleDeg"),
        rationale: "Takes arcsin instead of arccos, returning the complementary angle 90° − θ.",
      },
      {
        value: 72.1,
        rationale: "Divides cos θ by an extra factor of 2 before applying arccos.",
      },
      {
        value: 31.0,
        rationale: "Uses single-shift formula without factor of 2, producing a distorted angle estimate.",
      },
    ],
    buildWorked: (q) => {
      const cth = numVal(q, "cosTheta");
      const ang = numVal(q, "angleDeg");
      return {
        worked: `cos θ = (c Δf) / (2 f v) = (1540 × 4318) / (2 × 6.00 × 10⁶ × 0.900) = ${fmt3(cth)}, so θ = arccos(${fmt3(cth)}) = ${fmt3(ang, "°")}.`,
        markCriterion: `Computes cos θ = ${fmt3(cth)} and θ = ${fmt3(ang, "°")}.`,
      };
    },
  },

  // ---- 2. al-xb-stokes-viscosity-flow (4 quant MCQs) ----
  {
    slug: "stk-c1",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "computing fluid viscosity from terminal speed of a falling sphere",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.41,
      flowMode: "laminar",
    },
    targetQuantityKey: "viscosityPaS",
    hiddenQuantities: ["viscosityPaS"],
    requiredGivens: [
      { name: "radiusMm", value: 2.0, unit: "mm", source: "either" },
      { name: "sphereDensityKgM3", value: 7800, unit: "kg m⁻³", source: "either" },
      { name: "fluidDensityKgM3", value: 1260, unit: "kg m⁻³", source: "either" },
      { name: "terminalSpeedMs", value: 0.0404, unit: "m s⁻¹", source: "stem" },
    ],
    unit: "Pa s",
    stem: "A steel sphere of radius 2.00 mm and density 7800 kg m⁻³ falls at a steady terminal speed of 0.0404 m s⁻¹ through glycerol of density 1260 kg m⁻³. Taking $g = 9.81\\text{ m s}^{-2}$ and using $\\eta = 2r^2(\\rho_s - \\rho_f)g/(9v)$, calculate the viscosity $\\eta$ of the glycerol.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noUpthrustTrapViscosityPaS"),
        rationale: "Neglects Archimedes upthrust by substituting ρ_s instead of (ρ_s − ρ_f).",
      },
      {
        value: numVal(q, "diameterTrapViscosityPaS"),
        rationale: "Substitutes sphere diameter 2r in place of radius r in r².",
      },
      {
        value: numVal(q, "viscosityPaS") * 0.5,
        rationale: "Omits the factor of 2 in the numerator of η = 2r²(ρ_s − ρ_f)g / (9v).",
      },
    ],
    buildWorked: (q) => {
      const eta = numVal(q, "viscosityPaS");
      return {
        worked: `η = 2 × (2.00 × 10⁻³)² × (7800 − 1260) × 9.81 / (9 × 0.0404) = ${fmt3(eta, "Pa s")}.`,
        markCriterion: `Substitutes r in metres and (ρ_s − ρ_f) to obtain η = ${fmt3(eta, "Pa s")}.`,
      };
    },
  },
  {
    slug: "stk-c2",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "calculating terminal velocity of a sphere in viscous motor oil",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.5,
      sphereDensityKgM3: 7850,
      fluidDensityKgM3: 890,
      viscosityPaS: 0.65,
      flowMode: "laminar",
    },
    targetQuantityKey: "terminalSpeedMs",
    hiddenQuantities: ["terminalSpeedMs", "terminalSpeedMmS"],
    requiredGivens: [
      { name: "radiusMm", value: 2.5, unit: "mm", source: "either" },
      { name: "sphereDensityKgM3", value: 7850, unit: "kg m⁻³", source: "either" },
      { name: "fluidDensityKgM3", value: 890, unit: "kg m⁻³", source: "either" },
      { name: "viscosityPaS", value: 0.65, unit: "Pa s", source: "either" },
    ],
    unit: "m s⁻¹",
    stem: "A small steel ball of radius 2.50 mm and density 7850 kg m⁻³ descends through synthetic oil of density 890 kg m⁻³ and viscosity 0.650 Pa s under laminar conditions ($g = 9.81\\text{ m s}^{-2}$). Using $v = 2r^2(\\rho_s - \\rho_f)g/(9\\eta)$, calculate its terminal speed $v$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noUpthrustTrapSpeedMs"),
        rationale: "Ignores fluid upthrust by using ρ_s alone rather than (ρ_s − ρ_f).",
      },
      {
        value: numVal(q, "terminalSpeedMs") * 4,
        rationale: "Uses diameter instead of radius in r², inflating terminal speed by four.",
      },
      {
        value: numVal(q, "terminalSpeedMs") * 0.5,
        rationale: "Drops the factor of 2 from the Stokes terminal-speed expression.",
      },
    ],
    buildWorked: (q) => {
      const vt = numVal(q, "terminalSpeedMs");
      return {
        worked: `v = 2 × (2.50 × 10⁻³)² × (7850 − 890) × 9.81 / (9 × 0.650) = ${fmt3(vt, "m s⁻¹")}.`,
        markCriterion: `Evaluates v = ${fmt3(vt, "m s⁻¹")}.`,
      };
    },
  },
  {
    slug: "stk-c3",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "computing Archimedes upthrust on a submerged falling sphere",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 4.0,
      sphereDensityKgM3: 2700,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.2,
      flowMode: "laminar",
    },
    targetQuantityKey: "upthrustMN",
    hiddenQuantities: ["upthrustN", "upthrustMN", "dragAtTerminalN", "dragAtTerminalMN"],
    requiredGivens: [
      { name: "radiusMm", value: 4.0, unit: "mm", source: "either" },
      { name: "fluidDensityKgM3", value: 1260, unit: "kg m⁻³", source: "either" },
    ],
    unit: "mN",
    stem: "An aluminium sphere of radius 4.00 mm (density 2700 kg m⁻³) is completely submerged in glycerol of density 1260 kg m⁻³ ($g = 9.81\\text{ m s}^{-2}$). Using $U = \\frac{4}{3}\\pi r^3 \\rho_f g$, calculate the upthrust $U$ acting on the sphere in millinewtons.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "weightMN"),
        rationale: "Substitutes the sphere density ρ_s instead of the displaced fluid density ρ_f, computing weight rather than upthrust.",
      },
      {
        value: numVal(q, "upthrustMN") * 0.75,
        rationale: "Uses πr³ instead of (4/3)πr³ for the sphere volume.",
      },
      {
        value: numVal(q, "dragAtTerminalMN"),
        rationale: "Computes net downward force W − U instead of the upthrust U.",
      },
    ],
    buildWorked: (q) => {
      const uMN = numVal(q, "upthrustMN");
      return {
        worked: `U = (4/3)π × (4.00 × 10⁻³)³ × 1260 × 9.81 = ${fmt3(numVal(q, "upthrustN"), "N")} = ${fmt3(uMN, "mN")}.`,
        markCriterion: `Applies U = (4/3)πr³ρ_f g to obtain ${fmt3(uMN, "mN")}.`,
      };
    },
  },
  {
    slug: "stk-c4",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "computing initial downward acceleration of a sphere released in liquid",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 3.0,
      sphereDensityKgM3: 4500,
      fluidDensityKgM3: 1350,
      viscosityPaS: 0.9,
      flowMode: "laminar",
    },
    targetQuantityKey: "initialAccelMs2",
    hiddenQuantities: ["initialAccelMs2"],
    requiredGivens: [
      { name: "sphereDensityKgM3", value: 4500, unit: "kg m⁻³", source: "either" },
      { name: "fluidDensityKgM3", value: 1350, unit: "kg m⁻³", source: "either" },
    ],
    unit: "m s⁻²",
    stem: "A titanium sphere of radius 3.00 mm and density 4500 kg m⁻³ is released from rest just below the surface of a dense liquid of density 1350 kg m⁻³ ($g = 9.81\\text{ m s}^{-2}$). At the instant of release ($v = 0$, zero viscous drag), calculate its initial downward acceleration.",
    buildDistractors: () => [
      {
        value: ALEVEL_G_MS2,
        rationale: "Ignores the upward buoyancy force U and assumes free-fall acceleration g.",
      },
      {
        value: ALEVEL_G_MS2 * (1350 / 4500),
        rationale: "Calculates U/m instead of (W − U)/m = g(1 − ρ_f/ρ_s).",
      },
      {
        value: ALEVEL_G_MS2 * (1 + 1350 / 4500),
        rationale: "Adds upthrust to weight instead of subtracting it.",
      },
    ],
    buildWorked: (q) => {
      const a0 = numVal(q, "initialAccelMs2");
      return {
        worked: `At v = 0, F_drag = 0 so a₀ = (W − U)/m = g(1 − ρ_f/ρ_s) = 9.81 × (1 − 1350/4500) = ${fmt3(a0, "m s⁻²")}.`,
        markCriterion: `Uses a₀ = g(1 − ρ_f/ρ_s) to find ${fmt3(a0, "m s⁻²")}.`,
      };
    },
  },

  // ---- 3. al-xb-2d-momentum-p2-over-2m (4 quant MCQs) ----
  {
    slug: "m2d-c1",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "computing recoil momentum magnitude in a two-dimensional oblique collision",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.4,
      mass2Kg: 0.6,
      initialSpeed1Ms: 6.0,
      finalSpeed1Ms: 3.0,
      scatterAngle1Deg: 30,
    },
    targetQuantityKey: "p2AfterKgMs",
    hiddenQuantities: ["p2AfterKgMs", "p2xKgMs", "p2yMagKgMs", "finalSpeed2Ms", "recoilAngle2Deg"],
    requiredGivens: [
      { name: "mass1Kg", value: 0.4, unit: "kg", source: "either" },
      { name: "mass2Kg", value: 0.6, unit: "kg", source: "either" },
      { name: "initialSpeed1Ms", value: 6.0, unit: "m s⁻¹", source: "either" },
      { name: "finalSpeed1Ms", value: 3.0, unit: "m s⁻¹", source: "either" },
      { name: "scatterAngle1Deg", value: 30, unit: "°", source: "either" },
    ],
    unit: "kg m s⁻¹",
    stem: "Puck A (mass 0.400 kg) travels along the $+x$ direction at 6.00 m s⁻¹ and strikes stationary puck B (mass 0.600 kg) on a frictionless table. After impact, puck A moves at 3.00 m s⁻¹ at 30.0° above the $+x$ axis. Calculate the magnitude of puck B's momentum $p_2$ after the collision.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "scalarAddTrapP2KgMs"),
        rationale: "Subtracts scalar momenta p₀ − p₁ instead of resolving x and y vector components.",
      },
      {
        value: numVal(q, "p2xKgMs"),
        rationale: "Reports only the x-component p₂ₓ and omits the transverse y-component p₂ᵧ.",
      },
      {
        value: numVal(q, "finalSpeed2Ms"),
        rationale: "Divides momentum by mass m₂, giving recoil speed rather than momentum.",
      },
    ],
    buildWorked: (q) => {
      const p2 = numVal(q, "p2AfterKgMs");
      return {
        worked: `p₀ = 2.40 kg m s⁻¹; p₁ₓ = 1.20 cos 30° = 1.039 kg m s⁻¹, p₁ᵧ = 1.20 sin 30° = 0.600 kg m s⁻¹. Hence p₂ₓ = 1.361 kg m s⁻¹, p₂ᵧ = −0.600 kg m s⁻¹, and p₂ = √(1.361² + 0.600²) = ${fmt3(p2, "kg m s⁻¹")}.`,
        markCriterion: `Resolves p₂ₓ and p₂ᵧ and combines via Pythagoras to obtain p₂ = ${fmt3(p2, "kg m s⁻¹")}.`,
      };
    },
  },
  {
    slug: "m2d-c2",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "evaluating recoil kinetic energy using momentum squared over twice mass",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.5,
      mass2Kg: 0.8,
      initialSpeed1Ms: 8.0,
      finalSpeed1Ms: 4.5,
      scatterAngle1Deg: 35,
    },
    targetQuantityKey: "kineticAfter2J",
    hiddenQuantities: ["kineticAfter2J", "kineticAfterTotalJ", "kineticLossJ"],
    requiredGivens: [
      { name: "mass2Kg", value: 0.8, unit: "kg", source: "either" },
      { name: "p2AfterKgMs", value: 2.51, unit: "kg m s⁻¹", source: "stem" },
    ],
    unit: "J",
    stem: "Following an oblique air-table collision, target glider B of mass 0.800 kg recoils with vector momentum of magnitude $p_2 = 2.51\\text{ kg m s}^{-1}$. Using $E_k = p^2/(2m)$, calculate the kinetic energy of glider B.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noTwoTrapEkJ"),
        rationale: "Omits the factor of 2 in the denominator of E_k = p²/(2m).",
      },
      {
        value: numVal(q, "finalSpeed2Ms"),
        rationale: "Computes speed p₂/m₂ instead of kinetic energy p₂²/(2m₂).",
      },
      {
        value: numVal(q, "p2AfterKgMs") / (2 * 0.8),
        rationale: "Forgets to square momentum p₂ before dividing by 2m₂.",
      },
    ],
    buildWorked: (q) => {
      const ek2 = numVal(q, "kineticAfter2J");
      return {
        worked: `E_k2 = p₂² / (2m₂) = (2.51)² / (2 × 0.800) = ${fmt3(ek2, "J")}.`,
        markCriterion: `Applies E_k = p²/(2m) to obtain ${fmt3(ek2, "J")}.`,
      };
    },
  },
  {
    slug: "m2d-c3",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "determining recoil angle in an oblique puck collision",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.2,
      mass2Kg: 0.2,
      initialSpeed1Ms: 5.0,
      finalSpeed1Ms: 4.0,
      scatterAngle1Deg: 36.87,
    },
    targetQuantityKey: "recoilAngle2Deg",
    hiddenQuantities: ["recoilAngle2Deg", "angleSumDeg"],
    requiredGivens: [
      { name: "mass1Kg", value: 0.2, unit: "kg", source: "either" },
      { name: "mass2Kg", value: 0.2, unit: "kg", source: "either" },
      { name: "initialSpeed1Ms", value: 5.0, unit: "m s⁻¹", source: "either" },
      { name: "finalSpeed1Ms", value: 4.0, unit: "m s⁻¹", source: "either" },
      { name: "scatterAngle1Deg", value: 36.9, unit: "°", source: "either" },
    ],
    unit: "°",
    stem: "Two identical 0.200 kg steel discs collide elastically on a smooth horizontal table. Disc A arrives along $+x$ at 5.00 m s⁻¹, strikes stationary disc B, and departs at 4.00 m s⁻¹ at $\\theta_1 = 36.9^\\circ$ above $+x$. Calculate the recoil angle $\\theta_2$ of disc B below the $+x$ axis.",
    buildDistractors: () => [
      {
        value: 36.9,
        rationale: "Assumes symmetric scattering θ₂ = θ₁ despite unequal post-collision speeds.",
      },
      {
        value: 73.8,
        rationale: "Doubles the incident scattering angle instead of computing arctan(|p₂ᵧ|/p₂ₓ).",
      },
      {
        value: 26.6,
        rationale: "Inverts the x and y momentum components when applying arctan.",
      },
    ],
    buildWorked: (q) => {
      const th2 = numVal(q, "recoilAngle2Deg");
      return {
        worked: `p₀ = 1.00 kg m s⁻¹; p₁ₓ = 0.800 × cos 36.87° = 0.640, p₁ᵧ = 0.800 × sin 36.87° = 0.480. Thus p₂ₓ = 0.360, |p₂ᵧ| = 0.480, giving θ₂ = arctan(0.480 / 0.360) = ${fmt3(th2, "°")}.`,
        markCriterion: `Finds θ₂ = arctan(|p₂ᵧ|/p₂ₓ) = ${fmt3(th2, "°")}.`,
      };
    },
  },
  {
    slug: "m2d-c4",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "computing kinetic energy dissipated in an inelastic oblique impact",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.3,
      mass2Kg: 0.5,
      initialSpeed1Ms: 10.0,
      finalSpeed1Ms: 5.0,
      scatterAngle1Deg: 40,
    },
    targetQuantityKey: "kineticLossJ",
    hiddenQuantities: ["kineticLossJ", "kineticAfterTotalJ"],
    requiredGivens: [
      { name: "mass1Kg", value: 0.3, unit: "kg", source: "either" },
      { name: "mass2Kg", value: 0.5, unit: "kg", source: "either" },
      { name: "initialSpeed1Ms", value: 10.0, unit: "m s⁻¹", source: "either" },
      { name: "finalSpeed1Ms", value: 5.0, unit: "m s⁻¹", source: "either" },
      { name: "scatterAngle1Deg", value: 40, unit: "°", source: "either" },
    ],
    unit: "J",
    stem: "Ball A (0.300 kg) moving along $+x$ at 10.0 m s⁻¹ collides obliquely with stationary ball B (0.500 kg). After impact, ball A travels at 5.00 m s⁻¹ at 40.0° above $+x$. Using momentum conservation and $E_k = p^2/(2m)$, calculate the total kinetic energy dissipated during the collision.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "kineticAfterTotalJ"),
        rationale: "Reports the total remaining kinetic energy after collision instead of the kinetic energy lost.",
      },
      {
        value: numVal(q, "kineticBeforeJ") - numVal(q, "kineticAfter1J"),
        rationale: "Subtracts only ball A's final kinetic energy and ignores ball B's recoil kinetic energy.",
      },
      {
        value: numVal(q, "kineticAfter2J"),
        rationale: "Reports ball B's recoil kinetic energy rather than the overall kinetic energy loss.",
      },
    ],
    buildWorked: (q) => {
      const ek0 = numVal(q, "kineticBeforeJ");
      const ekTot = numVal(q, "kineticAfterTotalJ");
      const loss = numVal(q, "kineticLossJ");
      return {
        worked: `E_k0 = ${fmt3(ek0, "J")}. From vector momentum conservation p₂ = ${fmt3(numVal(q, "p2AfterKgMs"), "kg m s⁻¹")}, so E_k,after = ${fmt3(numVal(q, "kineticAfter1J"), "J")} + ${fmt3(numVal(q, "kineticAfter2J"), "J")} = ${fmt3(ekTot, "J")}. Loss = ${fmt3(ek0)} − ${fmt3(ekTot)} = ${fmt3(loss, "J")}.`,
        markCriterion: `Computes kinetic energy loss ΔE_k = ${fmt3(loss, "J")}.`,
      };
    },
  },

  // ---- 4. al-xb-linac-bubble-chamber (4 quant MCQs: 2 linac + 2 bubble-chamber) ----
  {
    slug: "lin-c1",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "computing proton drift-tube length in a radio-frequency linac",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 40,
      gapVoltageKV: 50,
      tubeNumberN: 4,
    },
    targetQuantityKey: "tubeLengthCm",
    hiddenQuantities: ["tubeLengthM", "tubeLengthCm", "particleSpeedMs"],
    requiredGivens: [
      { name: "rfFreqMHz", value: 40, unit: "MHz", source: "either" },
      { name: "gapVoltageKV", value: 50, unit: "kV", source: "either" },
      { name: "tubeNumberN", value: 4, source: "either" },
    ],
    unit: "cm",
    stem: "Protons ($m_p = 1.673 \\times 10^{-27}\\text{ kg}$, $e = 1.60 \\times 10^{-19}\\text{ C}$) enter a 40.0 MHz linear accelerator from rest and pass through 4 accelerating gaps, each of peak potential difference 50.0 kV. Using $L_n = \\frac{1}{2f}\\sqrt{2neV/m_p}$, calculate the required length $L_4$ of the fourth drift tube in centimetres.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "fullPeriodTrapCm"),
        rationale: "Uses a full RF period 1/f instead of half a period 1/(2f) for the drift time inside the tube.",
      },
      {
        value: numVal(q, "tube1LengthCm"),
        rationale: "Omits the gap count n = 4 inside the square root, giving the length of tube 1 instead.",
      },
      {
        value: numVal(q, "linearNTrapCm"),
        rationale: "Assumes drift-tube length scales linearly with n rather than with √n.",
      },
    ],
    buildWorked: (q) => {
      const lenCm = numVal(q, "tubeLengthCm");
      return {
        worked: `v₄ = √(2 × 4 × 1.60 × 10⁻¹⁹ × 50.0 × 10³ / 1.673 × 10⁻²⁷) = ${fmt3(numVal(q, "particleSpeedMs"), "m s⁻¹")}; L₄ = v₄ / (2 × 40.0 × 10⁶) = ${fmt3(numVal(q, "tubeLengthM"), "m")} = ${fmt3(lenCm, "cm")}.`,
        markCriterion: `Applies L_n = (1/(2f))√(2neV/m_p) to obtain ${fmt3(lenCm, "cm")}.`,
      };
    },
  },
  {
    slug: "lin-c2",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "scaling ratio between drift tubes in a proton linac",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 25,
      gapVoltageKV: 80,
      tubeNumberN: 9,
    },
    targetQuantityKey: "tubeLengthCm",
    hiddenQuantities: ["tubeLengthM", "tubeLengthCm"],
    requiredGivens: [
      { name: "rfFreqMHz", value: 25, unit: "MHz", source: "either" },
      { name: "gapVoltageKV", value: 80, unit: "kV", source: "either" },
      { name: "tubeNumberN", value: 9, source: "either" },
    ],
    unit: "cm",
    stem: "A 25.0 MHz proton linac accelerates protons from rest across identical 80.0 kV RF gaps ($m_p = 1.673 \\times 10^{-27}\\text{ kg}$, $e = 1.60 \\times 10^{-19}\\text{ C}$). Given that drift-tube length satisfies $L_n = \\frac{1}{2f}\\sqrt{2neV/m_p}$, calculate the length $L_9$ of the ninth drift tube in centimetres.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "fullPeriodTrapCm"),
        rationale: "Multiplies speed by full period T instead of half-period T/2.",
      },
      {
        value: numVal(q, "tube1LengthCm"),
        rationale: "Computes L₁ rather than L₉ = 3 L₁.",
      },
      {
        value: numVal(q, "linearNTrapCm"),
        rationale: "Scales L₁ by n = 9 instead of √n = 3.",
      },
    ],
    buildWorked: (q) => {
      const lenCm = numVal(q, "tubeLengthCm");
      return {
        worked: `L₁ = ${fmt3(numVal(q, "tube1LengthCm"), "cm")}; since Lₙ ∝ √n, L₉ = √9 × L₁ = 3 × ${fmt3(numVal(q, "tube1LengthCm"), "cm")} = ${fmt3(lenCm, "cm")}.`,
        markCriterion: `Finds L₉ = ${fmt3(lenCm, "cm")}.`,
      };
    },
  },
  {
    slug: "lin-c3",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "computing particle momentum in MeV per c from bubble-chamber curvature radius",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "electron",
      magneticFieldT: 0.15,
      trackRadiusCm: 9.2,
    },
    targetQuantityKey: "momentumMeVPerC",
    hiddenQuantities: ["momentumMeVPerC"],
    requiredGivens: [
      { name: "magneticFieldT", value: 0.15, unit: "T", source: "either" },
      { name: "trackRadiusCm", value: 9.2, unit: "cm", source: "either" },
    ],
    unit: "MeV/c",
    stem: "In a bubble chamber permeated by a uniform 0.150 T magnetic field perpendicular to the tracks, a freshly created positron ($e = 1.60 \\times 10^{-19}\\text{ C}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$) has an initial track radius of 9.20 cm. Using $r = p/(BQ)$, calculate the positron's initial momentum in $\\text{MeV}/c$ (where $1\\text{ MeV}/c = 5.33 \\times 10^{-22}\\text{ kg m s}^{-1}$).",
    buildDistractors: (q) => [
      {
        value: numVal(q, "momentumMeVPerC") * 100,
        rationale: "Forgets to convert track radius from centimetres into metres.",
      },
      {
        value: numVal(q, "momentumMeVPerC") * 0.5,
        rationale: "Halves the radius mistakenly assuming 9.20 cm is a diameter.",
      },
      {
        value: numVal(q, "momentumMeVPerC") * 2,
        rationale: "Doubles the radius when applying p = BQr.",
      },
    ],
    buildWorked: (q) => {
      const pSi = numVal(q, "momentumKgMs");
      const pMev = numVal(q, "momentumMeVPerC");
      return {
        worked: `p = B Q r = 0.150 × 1.60 × 10⁻¹⁹ × 0.0920 = ${fmt3(pSi, "kg m s⁻¹")}. Converting via pc / (1.60 × 10⁻¹³) gives ${fmt3(pMev, "MeV/c")}.`,
        markCriterion: `Converts r to 0.0920 m and computes p = ${fmt3(pMev, "MeV/c")}.`,
      };
    },
  },
  {
    slug: "lin-c4",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "finding proton speed from magnetic cloud-chamber track radius",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "proton",
      magneticFieldT: 0.6,
      trackRadiusCm: 14.0,
    },
    targetQuantityKey: "nonRelSpeedMs",
    hiddenQuantities: ["particleSpeedMs", "nonRelSpeedMs", "momentumKgMs"],
    requiredGivens: [
      { name: "magneticFieldT", value: 0.6, unit: "T", source: "either" },
      { name: "trackRadiusCm", value: 14.0, unit: "cm", source: "either" },
    ],
    unit: "m s⁻¹",
    stem: "A non-relativistic proton ($m_p = 1.673 \\times 10^{-27}\\text{ kg}$, $e = 1.60 \\times 10^{-19}\\text{ C}$) enters a cloud chamber with uniform magnetic flux density 0.600 T and curves along a track of initial radius 14.0 cm. Using $r = mv/(BQ)$, calculate the proton's speed $v$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "nonRelSpeedMs") * 100,
        rationale: "Substitutes r = 14.0 cm without converting to metres.",
      },
      {
        value: numVal(q, "nonRelSpeedMs") * 0.5,
        rationale: "Halves the radius mistakenly treating 14.0 cm as the diameter.",
      },
      {
        value: numVal(q, "nonRelSpeedMs") / (0.6 * 0.6),
        rationale: "Divides by magnetic flux density B instead of multiplying by B.",
      },
    ],
    buildWorked: (q) => {
      const v = numVal(q, "nonRelSpeedMs");
      return {
        worked: `v = B e r / m_p = (0.600 × 1.60 × 10⁻¹⁹ × 0.140) / (1.673 × 10⁻²⁷) = ${fmt3(v, "m s⁻¹")}.`,
        markCriterion: `Rearranges v = BQr/m_p to obtain ${fmt3(v, "m s⁻¹")}.`,
      };
    },
  },

  // ---- 5. al-xb-spherical-capacitor (4 quant MCQs) ----
  {
    slug: "sph-c1",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "computing capacitance of an isolated Van de Graaff sphere",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 15.0,
      potential1KV: 20.0,
      showSharing: false,
    },
    targetQuantityKey: "capacitance1PF",
    hiddenQuantities: ["capacitance1PF"],
    requiredGivens: [
      { name: "radius1Cm", value: 15.0, unit: "cm", source: "either" },
    ],
    unit: "pF",
    stem: "An isolated conducting dome of a Van de Graaff generator has radius 15.0 cm. Taking $\\varepsilon_0 = 8.85 \\times 10^{-12}\\text{ F m}^{-1}$ and using $C = 4\\pi\\varepsilon_0 R$, calculate its capacitance in picofarads.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "cmTrapCapPF"),
        rationale: "Forgets to convert radius from centimetres into metres.",
      },
      {
        value: numVal(q, "capacitance1PF") * 0.5,
        rationale: "Halves the radius mistakenly treating 15.0 cm as the sphere's diameter.",
      },
      {
        value: numVal(q, "capacitance1PF") / (4 * Math.PI),
        rationale: "Omits the geometric factor 4π in C = 4πε₀R.",
      },
    ],
    buildWorked: (q) => {
      const cPF = numVal(q, "capacitance1PF");
      return {
        worked: `C = 4π × 8.85 × 10⁻¹² × 0.150 = ${fmt3(numVal(q, "capacitance1F"), "F")} = ${fmt3(cPF, "pF")}.`,
        markCriterion: `Applies C = 4πε₀R to obtain ${fmt3(cPF, "pF")}.`,
      };
    },
  },
  {
    slug: "sph-c2",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "computing stored electrostatic energy of a charged conducting sphere",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 20.0,
      potential1KV: 45.0,
      showSharing: false,
    },
    targetQuantityKey: "energy1mJ",
    hiddenQuantities: ["energy1mJ"],
    requiredGivens: [
      { name: "radius1Cm", value: 20.0, unit: "cm", source: "either" },
      { name: "potential1KV", value: 45.0, unit: "kV", source: "either" },
    ],
    unit: "mJ",
    stem: "An isolated metal sphere of radius 20.0 cm is charged to a potential of 45.0 kV ($\\varepsilon_0 = 8.85 \\times 10^{-12}\\text{ F m}^{-1}$). Using $C = 4\\pi\\varepsilon_0 R$ and $E = \\frac{1}{2}CV^2$, calculate the electrostatic energy stored on the sphere in millijoules.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "noHalfTrapEnergyMJ"),
        rationale: "Omits the factor of one-half, computing QV rather than ½QV.",
      },
      {
        value: numVal(q, "energy1mJ") * 0.5,
        rationale: "Applies an erroneous extra factor of one-half.",
      },
      {
        value: numVal(q, "capacitance1PF"),
        rationale: "Reports the sphere capacitance in picofarads instead of stored energy.",
      },
    ],
    buildWorked: (q) => {
      const cF = numVal(q, "capacitance1F");
      const eMJ = numVal(q, "energy1mJ");
      return {
        worked: `C = 4π × 8.85 × 10⁻¹² × 0.200 = ${fmt3(cF, "F")}; E = ½CV² = 0.5 × ${fmt3(cF)} × (45.0 × 10³)² = ${fmt3(numVal(q, "energy1J"), "J")} = ${fmt3(eMJ, "mJ")}.`,
        markCriterion: `Finds C = ${fmt3(numVal(q, "capacitance1PF"), "pF")} and E = ${fmt3(eMJ, "mJ")}.`,
      };
    },
  },
  {
    slug: "sph-c3",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "finding common potential after charge sharing between two spheres",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 18.0,
      potential1KV: 30.0,
      radius2Cm: 12.0,
      showSharing: true,
    },
    targetQuantityKey: "sharedPotentialKV",
    hiddenQuantities: ["sharedPotentialKV", "sharedCharge1NC", "sharedCharge2NC"],
    requiredGivens: [
      { name: "radius1Cm", value: 18.0, unit: "cm", source: "either" },
      { name: "potential1KV", value: 30.0, unit: "kV", source: "either" },
      { name: "radius2Cm", value: 12.0, unit: "cm", source: "either" },
    ],
    unit: "kV",
    stem: "Conducting sphere 1 (radius 18.0 cm) is charged to 30.0 kV and then connected via a long thin wire to initially uncharged conducting sphere 2 (radius 12.0 cm). Using $C = 4\\pi\\varepsilon_0 R$ and charge conservation, calculate the final common potential of both spheres.",
    buildDistractors: (q) => [
      {
        value: 15.0,
        rationale: "Assumes potential simply halves to 15.0 kV regardless of the unequal radii.",
      },
      {
        value: 30.0 * (12 / 30),
        rationale: "Uses R₂/(R₁ + R₂) instead of R₁/(R₁ + R₂) when scaling the initial potential.",
      },
      {
        value: numVal(q, "sharedPotentialKV") * 1.25,
        rationale: "Combines the two spheres as series capacitors instead of parallel equipotential capacitors.",
      },
    ],
    buildWorked: (q) => {
      const vf = numVal(q, "sharedPotentialKV");
      return {
        worked: `Since C ∝ R, V_f = Q / (C₁ + C₂) = V₁ R₁ / (R₁ + R₂) = 30.0 × 18.0 / (18.0 + 12.0) = ${fmt3(vf, "kV")}.`,
        markCriterion: `Applies V_f = V₁ R₁ / (R₁ + R₂) to obtain ${fmt3(vf, "kV")}.`,
      };
    },
  },
  {
    slug: "sph-c4",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "computing electrostatic energy dissipated during sphere charge sharing",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 24.0,
      potential1KV: 40.0,
      radius2Cm: 16.0,
      showSharing: true,
    },
    targetQuantityKey: "energyDissipatedMJ",
    hiddenQuantities: ["energyDissipatedMJ", "finalTotalEnergyMJ"],
    requiredGivens: [
      { name: "radius1Cm", value: 24.0, unit: "cm", source: "either" },
      { name: "potential1KV", value: 40.0, unit: "kV", source: "either" },
      { name: "radius2Cm", value: 16.0, unit: "cm", source: "either" },
    ],
    unit: "mJ",
    stem: "Isolated sphere 1 (radius 24.0 cm) is charged to 40.0 kV and then joined by closing switch S to initially uncharged sphere 2 (radius 16.0 cm). Taking $\\varepsilon_0 = 8.85 \\times 10^{-12}\\text{ F m}^{-1}$ and $C = 4\\pi\\varepsilon_0 R$, calculate the total electrostatic energy dissipated in the wire and spark in millijoules.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "finalTotalEnergyMJ"),
        rationale: "Reports the remaining stored electrostatic energy E_f rather than the dissipated energy E_i − E_f.",
      },
      {
        value: numVal(q, "energy1mJ"),
        rationale: "Reports the entire initial stored energy E_i as if both spheres discharged completely to earth.",
      },
      {
        value: numVal(q, "energyDissipatedMJ") * 2,
        rationale: "Omits the factor of one-half in E = ½CV².",
      },
    ],
    buildWorked: (q) => {
      const ei = numVal(q, "energy1mJ");
      const ef = numVal(q, "finalTotalEnergyMJ");
      const lost = numVal(q, "energyDissipatedMJ");
      return {
        worked: `E_i = ½C₁V₁² = ${fmt3(ei, "mJ")}; V_f = 40.0 × 24/40 = 24.0 kV, so E_f = ½(C₁ + C₂)V_f² = ${fmt3(ef, "mJ")}. Energy dissipated ΔE = ${fmt3(ei)} − ${fmt3(ef)} = ${fmt3(lost, "mJ")}.`,
        markCriterion: `Computes ΔE = E_i − E_f = ${fmt3(lost, "mJ")}.`,
      };
    },
  },

  // ---- 6. al-xb-led-planck-constant (4 quant MCQs) ----
  {
    slug: "led-c1",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "computing theoretical LED threshold voltage from wavelength",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 590, 525, 470],
      measuredPlanckE34: 6.63,
      probeIndex: 2,
    },
    targetQuantityKey: "probeThresholdV",
    hiddenQuantities: ["probeThresholdV", "probePhotonEnergyEV", "gradientVM", "gradientVUm"],
    requiredGivens: [
      { name: "probeWavelengthNm", value: 525, unit: "nm", source: "stem" },
    ],
    unit: "V",
    stem: "A green LED emits monochromatic light of peak wavelength 525 nm. Taking $h = 6.63 \\times 10^{-34}\\text{ J s}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$, and $e = 1.60 \\times 10^{-19}\\text{ C}$, use $eV_0 = hc/\\lambda$ to calculate its theoretical threshold voltage $V_0$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "probeThresholdV") * 0.5,
        rationale: "Applies an erroneous factor of one-half from kinetic energy formulae.",
      },
      {
        value: numVal(q, "probeThresholdV") * 1.6,
        rationale: "Multiplies by 1.6 instead of dividing by e = 1.60 × 10⁻¹⁹ C.",
      },
      {
        value: 1.9,
        rationale: "Computes reciprocal wavelength 1/λ in 10⁶ m⁻¹ instead of V₀ = hc/(eλ).",
      },
    ],
    buildWorked: (q) => {
      const v0 = numVal(q, "probeThresholdV");
      return {
        worked: `V₀ = hc / (eλ) = (6.63 × 10⁻³⁴ × 3.00 × 10⁸) / (1.60 × 10⁻¹⁹ × 525 × 10⁻⁹) = ${fmt3(v0, "V")}.`,
        markCriterion: `Applies V₀ = hc/(eλ) to obtain ${fmt3(v0, "V")}.`,
      };
    },
  },
  {
    slug: "led-c2",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "determining experimental Planck constant from threshold voltage versus reciprocal wavelength gradient",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [650, 585, 530, 465],
      measuredPlanckE34: 6.48,
      probeIndex: 0,
    },
    targetQuantityKey: "planckH34",
    hiddenQuantities: ["planckH34", "probeThresholdV"],
    requiredGivens: [
      { name: "gradientVM", value: 1.215e-6, unit: "V m", source: "stem" },
    ],
    stem: "In an LED practical investigation, a student plots threshold voltage $V_0$ against reciprocal wavelength $1/\\lambda$ and obtains a straight line through the origin of gradient $1.215 \\times 10^{-6}\\text{ V m}$. Using $eV_0 = hc/\\lambda$ with $e = 1.60 \\times 10^{-19}\\text{ C}$ and $c = 3.00 \\times 10^8\\text{ m s}^{-1}$, express the experimental Planck constant as $h = A \\times 10^{-34}\\text{ J s}$. What is the numerical value of $A$?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "planckH34") * 0.5,
        rationale: "Applies an erroneous factor of one-half during algebraic rearrangement.",
      },
      {
        value: numVal(q, "planckH34") * 1.5,
        rationale: "Applies an inverted scaling factor when computing h = (e × gradient)/c.",
      },
      {
        value: numVal(q, "planckH34") * 0.75,
        rationale: "Uses an inaccurate constant ratio when multiplying gradient by e/c.",
      },
    ],
    buildWorked: (q) => {
      const h = numVal(q, "planckHJs");
      const h34 = numVal(q, "planckH34");
      return {
        worked: `Gradient m = hc/e ⇒ h = m e / c = (1.215 × 10⁻⁶ × 1.60 × 10⁻¹⁹) / (3.00 × 10⁸) = ${fmt3(h, "J s")}, so A = ${fmt3(h34)}.`,
        markCriterion: `Applies h = (e × gradient)/c to obtain A = ${fmt3(h34)} (h = ${fmt3(h, "J s")}).`,
      };
    },
  },
  {
    slug: "led-c3",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "computing emitted photon wavelength from measured LED switch-on voltage",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 590, 525, 470],
      measuredPlanckE34: 6.63,
      probeIndex: 3,
    },
    targetQuantityKey: "probeWavelengthNm",
    hiddenQuantities: ["probeWavelengthNm", "probeInvLambdaPerUm"],
    requiredGivens: [
      { name: "probeThresholdV", value: 2.64, unit: "V", source: "stem" },
    ],
    unit: "nm",
    stem: "An unlabelled blue LED in a school practical kit begins to emit light at a threshold potential difference of 2.64 V. Using $eV_0 = hc/\\lambda$ with $h = 6.63 \\times 10^{-34}\\text{ J s}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$, and $e = 1.60 \\times 10^{-19}\\text{ C}$, calculate the peak wavelength $\\lambda$ of the LED in nanometres.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "probeWavelengthNm") * 0.5,
        rationale: "Applies an erroneous factor of one-half when rearranging λ = hc/(eV₀).",
      },
      {
        value: numVal(q, "probeWavelengthNm") * 1.4,
        rationale: "Confuses blue LED threshold voltage with a red/yellow wavelength.",
      },
      {
        value: numVal(q, "probeFreqTHz"),
        rationale: "Reports photon frequency in THz instead of wavelength in nm.",
      },
    ],
    buildWorked: (q) => {
      const nm = numVal(q, "probeWavelengthNm");
      return {
        worked: `λ = hc / (eV₀) = (6.63 × 10⁻³⁴ × 3.00 × 10⁸) / (1.60 × 10⁻¹⁹ × 2.64) = 4.70 × 10⁻⁷ m = ${fmt3(nm, "nm")}.`,
        markCriterion: `Rearranges λ = hc/(eV₀) to obtain ${fmt3(nm, "nm")}.`,
      };
    },
  },
  {
    slug: "led-c4",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "evaluating percentage difference of experimental Planck constant from accepted value",
    difficulty: "higher",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [645, 595, 520, 455],
      measuredPlanckE34: 6.84,
      probeIndex: 1,
    },
    targetQuantityKey: "planckPctDiff",
    hiddenQuantities: ["planckPctDiff", "planckH34", "probeThresholdV"],
    requiredGivens: [
      { name: "gradientVUm", value: 1.283, unit: "V μm", source: "stem" },
    ],
    unit: "%",
    stem: "A student plots LED threshold voltage $V_0 / \\text{V}$ against $1/\\lambda / 10^6\\text{ m}^{-1}$ and obtains a best-fit gradient of 1.283 V per $10^6\\text{ m}^{-1}$ ($1.283 \\times 10^{-6}\\text{ V m}$). Using $e = 1.60 \\times 10^{-19}\\text{ C}$ and $c = 3.00 \\times 10^8\\text{ m s}^{-1}$, calculate the percentage difference between the student's value of $h$ and the accepted value $6.63 \\times 10^{-34}\\text{ J s}$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "planckPctDiff") * 0.5,
        rationale: "Halves the deviation before dividing by the accepted Planck constant.",
      },
      {
        value: numVal(q, "planckPctDiff") * 2.0,
        rationale: "Doubles the fractional discrepancy during percentage evaluation.",
      },
      {
        value: numVal(q, "planckH34"),
        rationale: "Reports the numerical mantissa of h instead of its percentage difference from 6.63 × 10⁻³⁴ J s.",
      },
    ],
    buildWorked: (q) => {
      const h = numVal(q, "planckHJs");
      const pct = numVal(q, "planckPctDiff");
      return {
        worked: `h_exp = (1.283 × 10⁻⁶ × 1.60 × 10⁻¹⁹) / (3.00 × 10⁸) = ${fmt3(h, "J s")}. Percentage difference = |6.84 − 6.63| / 6.63 × 100% = ${fmt3(pct, "%")}.`,
        markCriterion: `Finds h_exp = ${fmt3(h, "J s")} and percentage difference ${fmt3(pct, "%")}.`,
      };
    },
  },

  // ---- 7. al-xb-stopping-distance-springs (4 quant MCQs: 2 stopping + 2 springs) ----
  {
    slug: "stp-c1",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.1-Y12",
    conceptId: "vehicle-stopping-distance",
    planTopicPhrase: "computing total vehicle stopping distance from reaction time and deceleration",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 20,
      reactionTimeS: 0.65,
      decelerationMs2: 6.25,
      vehicleMassKg: 1400,
    },
    targetQuantityKey: "stoppingDistM",
    hiddenQuantities: ["thinkingDistM", "brakingDistM", "stoppingDistM"],
    requiredGivens: [
      { name: "speedMs", value: 20, unit: "m s⁻¹", source: "either" },
      { name: "reactionTimeS", value: 0.65, unit: "s", source: "either" },
      { name: "decelerationMs2", value: 6.25, unit: "m s⁻²", source: "either" },
    ],
    unit: "m",
    stem: "A 1400 kg saloon car travels along a straight dry road at 20.0 m s⁻¹. The driver has a reaction time of 0.650 s and then applies uniform braking deceleration of 6.25 m s⁻² until rest. Using $d_{\\text{stop}} = vt_r + v^2/(2a)$, calculate the total stopping distance.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "brakingDistM"),
        rationale: "Calculates braking distance only and omits the thinking distance vt_r.",
      },
      {
        value: numVal(q, "thinkingDistM") + numVal(q, "forgetTwoTrapBrakingM"),
        rationale: "Omits the factor of 2 in v²/(2a), doubling the braking distance.",
      },
      {
        value: numVal(q, "thinkingDistM"),
        rationale: "Reports only the thinking distance during driver reaction.",
      },
    ],
    buildWorked: (q) => {
      const dT = numVal(q, "thinkingDistM");
      const dB = numVal(q, "brakingDistM");
      const dS = numVal(q, "stoppingDistM");
      return {
        worked: `d_think = 20.0 × 0.650 = ${fmt3(dT, "m")}; d_brake = 20.0² / (2 × 6.25) = ${fmt3(dB, "m")}; d_stop = ${fmt3(dT)} + ${fmt3(dB)} = ${fmt3(dS, "m")}.`,
        markCriterion: `Sums thinking and braking distances to obtain ${fmt3(dS, "m")}.`,
      };
    },
  },
  {
    slug: "stp-c2",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.1-Y12",
    conceptId: "vehicle-stopping-distance",
    planTopicPhrase: "scaling stopping distance when initial vehicle speed doubles",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 15,
      reactionTimeS: 0.6,
      decelerationMs2: 5.0,
      vehicleMassKg: 1200,
    },
    targetQuantityKey: "doubledSpeedStoppingM",
    hiddenQuantities: ["doubledSpeedBrakingM", "doubledSpeedStoppingM"],
    requiredGivens: [
      { name: "speedMs", value: 15, unit: "m s⁻¹", source: "either" },
      { name: "reactionTimeS", value: 0.6, unit: "s", source: "either" },
      { name: "decelerationMs2", value: 5.0, unit: "m s⁻²", source: "either" },
    ],
    unit: "m",
    stem: "At 15.0 m s⁻¹, a 1200 kg hatchback has a reaction time of 0.600 s (thinking distance 9.00 m) and brakes at 5.00 m s⁻² (braking distance 22.5 m). If the same driver doubles the speed to 30.0 m s⁻¹ on the same road, what is the new total stopping distance?",
    buildDistractors: (q) => [
      {
        value: numVal(q, "linearDoubledTrapStopM"),
        rationale: "Erroneously doubles the total stopping distance instead of quadrupling the braking component.",
      },
      {
        value: numVal(q, "doubledSpeedBrakingM"),
        rationale: "Calculates the new braking distance (4 × 22.5 m) and omits the new thinking distance.",
      },
      {
        value: numVal(q, "stoppingDistM") * 4,
        rationale: "Quadruples both thinking distance and braking distance instead of doubling thinking distance.",
      },
    ],
    buildWorked: (q) => {
      const ds2 = numVal(q, "doubledSpeedStoppingM");
      return {
        worked: `At doubled speed: d_think' = 2 × 9.00 = 18.0 m and d_brake' = 4 × 22.5 = 90.0 m, so d_stop' = 18.0 + 90.0 = ${fmt3(ds2, "m")}.`,
        markCriterion: `Doubles thinking distance and quadruples braking distance to obtain ${fmt3(ds2, "m")}.`,
      };
    },
  },
  {
    slug: "spr-c3",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.2-Y12",
    conceptId: "springs-series-parallel",
    planTopicPhrase: "computing extension of two dissimilar springs in series",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 40,
      k2Nm: 60,
      loadN: 12,
    },
    targetQuantityKey: "extSeriesMm",
    hiddenQuantities: ["kSeriesNm", "extSeriesM", "extSeriesMm"],
    requiredGivens: [
      { name: "k1Nm", value: 40, unit: "N m⁻¹", source: "either" },
      { name: "k2Nm", value: 60, unit: "N m⁻¹", source: "either" },
      { name: "loadN", value: 12, unit: "N", source: "either" },
    ],
    unit: "mm",
    stem: "Two light springs of spring constants $k_1 = 40.0\\text{ N m}^{-1}$ and $k_2 = 60.0\\text{ N m}^{-1}$ are connected in series and loaded with 12.0 N within their elastic limits. Using $1/k_s = 1/k_1 + 1/k_2$, calculate the total extension of the series combination in millimetres.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "extParallelMm"),
        rationale: "Uses the parallel spring constant k₁ + k₂ = 100 N m⁻¹ instead of the series value.",
      },
      {
        value: (12 / 40) * 1000,
        rationale: "Calculates the extension of spring 1 alone and omits spring 2's extension.",
      },
      {
        value: (12 / 60) * 1000,
        rationale: "Calculates the extension of spring 2 alone.",
      },
    ],
    buildWorked: (q) => {
      const ks = numVal(q, "kSeriesNm");
      const xsMm = numVal(q, "extSeriesMm");
      return {
        worked: `1/k_s = 1/40.0 + 1/60.0 ⇒ k_s = ${fmt3(ks, "N m⁻¹")}; x_s = F / k_s = 12.0 / ${fmt3(ks)} = 0.500 m = ${fmt3(xsMm, "mm")}.`,
        markCriterion: `Finds k_s = ${fmt3(ks, "N m⁻¹")} and total extension ${fmt3(xsMm, "mm")}.`,
      };
    },
  },
  {
    slug: "spr-c4",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.2-Y12",
    conceptId: "springs-series-parallel",
    planTopicPhrase: "computing elastic strain energy of parallel springs under load",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 30,
      k2Nm: 50,
      loadN: 20,
    },
    targetQuantityKey: "energyParallelJ",
    hiddenQuantities: ["kParallelNm", "extParallelM", "extParallelMm", "energyParallelJ"],
    requiredGivens: [
      { name: "k1Nm", value: 30, unit: "N m⁻¹", source: "either" },
      { name: "k2Nm", value: 50, unit: "N m⁻¹", source: "either" },
      { name: "loadN", value: 20, unit: "N", source: "either" },
    ],
    unit: "J",
    stem: "Two springs with constants $k_1 = 30.0\\text{ N m}^{-1}$ and $k_2 = 50.0\\text{ N m}^{-1}$ are mounted side-by-side in parallel across a light horizontal bar supporting a load of 20.0 N. Using $k_p = k_1 + k_2$, calculate the total elastic strain energy stored in the two springs.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "energyParallelJ") * 2,
        rationale: "Computes Fx instead of ½Fx, omitting the triangular area factor.",
      },
      {
        value: numVal(q, "energySeriesJ"),
        rationale: "Applies the series spring constant instead of the parallel stiffness k₁ + k₂.",
      },
      {
        value: numVal(q, "extParallelM"),
        rationale: "Reports the parallel extension in metres instead of the stored elastic energy.",
      },
    ],
    buildWorked: (q) => {
      const kp = numVal(q, "kParallelNm");
      const xp = numVal(q, "extParallelM");
      const ep = numVal(q, "energyParallelJ");
      return {
        worked: `k_p = 30.0 + 50.0 = ${fmt3(kp, "N m⁻¹")}; x_p = 20.0 / 80.0 = ${fmt3(xp, "m")}; E_p = ½ F x_p = 0.5 × 20.0 × 0.250 = ${fmt3(ep, "J")}.`,
        markCriterion: `Computes k_p = ${fmt3(kp, "N m⁻¹")} and elastic strain energy ${fmt3(ep, "J")}.`,
      };
    },
  },

  // ---- 8. al-xb-kepler-xray-mechanisms (4 quant MCQs: 2 kepler + 2 xray) ----
  {
    slug: "kep-c1",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.7.2-Y13",
    conceptId: "kepler-laws-cosmological-principle",
    planTopicPhrase: "computing aphelion orbital speed from Kepler equal-areas conservation",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 2.5,
      eccentricity: 0.4,
      perihelionSpeedKmS: 42.0,
    },
    targetQuantityKey: "aphelionSpeedKmS",
    hiddenQuantities: ["aphelionSpeedKmS", "speedRatio"],
    requiredGivens: [
      { name: "perihelionAu", value: 1.5, unit: "AU", source: "either" },
      { name: "aphelionAu", value: 3.5, unit: "AU", source: "either" },
      { name: "perihelionSpeedKmS", value: 42.0, unit: "km s⁻¹", source: "either" },
    ],
    unit: "km s⁻¹",
    stem: "An asteroid orbits the Sun in an ellipse with perihelion distance $r_1 = 1.50\\text{ AU}$ and aphelion distance $r_2 = 3.50\\text{ AU}$. Its orbital speed at perihelion is $v_1 = 42.0\\text{ km s}^{-1}$. Using Kepler's second law ($r_1 v_1 = r_2 v_2$), calculate its orbital speed $v_2$ at aphelion.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "invertedRatioTrapV2KmS"),
        rationale: "Inverts the radius ratio r₂/r₁, predicting a faster speed at aphelion than at perihelion.",
      },
      {
        value: numVal(q, "sqrtRatioTrapV2KmS"),
        rationale: "Uses √(r₁/r₂) from circular-orbit scaling instead of angular-momentum conservation r₁/r₂.",
      },
      {
        value: numVal(q, "aphelionSpeedKmS") * 0.5,
        rationale: "Applies an extra factor of one-half to the aphelion speed.",
      },
    ],
    buildWorked: (q) => {
      const v2 = numVal(q, "aphelionSpeedKmS");
      return {
        worked: `r₁v₁ = r₂v₂ ⇒ v₂ = v₁ (r₁ / r₂) = 42.0 × (1.50 / 3.50) = ${fmt3(v2, "km s⁻¹")}.`,
        markCriterion: `Applies r₁v₁ = r₂v₂ to obtain v₂ = ${fmt3(v2, "km s⁻¹")}.`,
      };
    },
  },
  {
    slug: "kep-c2",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.7.2-Y13",
    conceptId: "kepler-laws-cosmological-principle",
    planTopicPhrase: "computing orbital period and perihelion speed for a solar comet",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 4.0,
      eccentricity: 0.5,
      perihelionSpeedKmS: 36.0,
    },
    targetQuantityKey: "aphelionSpeedKmS",
    hiddenQuantities: ["aphelionSpeedKmS", "periodYears"],
    requiredGivens: [
      { name: "perihelionAu", value: 2.0, unit: "AU", source: "either" },
      { name: "aphelionAu", value: 6.0, unit: "AU", source: "either" },
      { name: "perihelionSpeedKmS", value: 36.0, unit: "km s⁻¹", source: "either" },
    ],
    unit: "km s⁻¹",
    stem: "A short-period comet travels in an elliptical solar orbit with closest approach $r_1 = 2.00\\text{ AU}$ at speed $v_1 = 36.0\\text{ km s}^{-1}$ and furthest distance $r_2 = 6.00\\text{ AU}$. Apply $r_1 v_1 = r_2 v_2$ to find its speed at aphelion.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "sqrtRatioTrapV2KmS"),
        rationale: "Applies √(r₁/r₂) rather than r₁/r₂.",
      },
      {
        value: numVal(q, "invertedRatioTrapV2KmS"),
        rationale: "Multiplies by r₂/r₁ instead of dividing.",
      },
      {
        value: 18.0,
        rationale: "Halves the perihelion speed instead of dividing by the radius ratio r₂/r₁ = 3.",
      },
    ],
    buildWorked: (q) => {
      const v2 = numVal(q, "aphelionSpeedKmS");
      return {
        worked: `v₂ = 36.0 × (2.00 / 6.00) = ${fmt3(v2, "km s⁻¹")}.`,
        markCriterion: `Evaluates v₂ = ${fmt3(v2, "km s⁻¹")}.`,
      };
    },
  },
  {
    slug: "xry-c3",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.10-Y13",
    conceptId: "xray-attenuation-mechanisms",
    planTopicPhrase: "computing photoelectric attenuation Z-cubed contrast ratio for contrast media",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 50,
      muCmInv: 0.4,
      thicknessCm: 3.0,
      atomicNumberHigh: 56,
      atomicNumberLow: 7,
    },
    targetQuantityKey: "zCubedRatio",
    hiddenQuantities: ["zCubedRatio"],
    requiredGivens: [
      { name: "atomicNumberHigh", value: 56, source: "stem" },
      { name: "atomicNumberLow", value: 7, source: "stem" },
    ],
    stem: "At diagnostic X-ray photon energies (~50 keV), photoelectric attenuation scales approximately as $Z^3$. Comparing barium contrast medium ($Z = 56$) with surrounding soft tissue (effective $Z = 7$), estimate the ratio of photoelectric absorption probability per atom $(Z_{\\text{Ba}} / Z_{\\text{tissue}})^3$.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "linearZTrapRatio"),
        rationale: "Uses a linear ratio Z₁/Z₂ instead of the cubic Z³ photoelectric scaling.",
      },
      {
        value: numVal(q, "squaredZTrapRatio"),
        rationale: "Squares the atomic number ratio instead of cubing it.",
      },
      {
        value: 24,
        rationale: "Multiplies Z₁/Z₂ by 3 instead of raising it to the third power.",
      },
    ],
    buildWorked: (q) => {
      const ratio = numVal(q, "zCubedRatio");
      return {
        worked: `(Z_Ba / Z_tissue)³ = (56 / 7)³ = 8³ = ${fmt3(ratio)}.`,
        markCriterion: `Applies cubic scaling (56/7)³ = ${fmt3(ratio)}.`,
      };
    },
  },
  {
    slug: "xry-c4",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.10-Y13",
    conceptId: "xray-attenuation-mechanisms",
    planTopicPhrase: "calculating X-ray half-value thickness from exponential attenuation coefficient",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 80,
      muCmInv: 0.35,
      thicknessCm: 4.0,
      atomicNumberHigh: 20,
      atomicNumberLow: 7,
    },
    targetQuantityKey: "halfValueCm",
    hiddenQuantities: ["halfValueCm", "transmissionFraction"],
    requiredGivens: [
      { name: "muCmInv", value: 0.35, unit: "cm⁻¹", source: "either" },
    ],
    unit: "cm",
    stem: "A diagnostic 80.0 keV X-ray beam passes through cortical bone with linear attenuation coefficient $\\mu = 0.350\\text{ cm}^{-1}$. Using $I = I_0 e^{-\\mu x}$, calculate the half-value thickness $x_{1/2}$ of this bone in centimetres.",
    buildDistractors: (q) => [
      {
        value: numVal(q, "oneOverMuTrapCm"),
        rationale: "Computes mean free path 1/μ instead of half-value thickness (ln 2)/μ.",
      },
      {
        value: 0.5 / 0.35,
        rationale: "Divides 0.5 by μ instead of ln 2 by μ.",
      },
      {
        value: Math.LN2 * 0.35,
        rationale: "Multiplies ln 2 by μ rather than dividing by μ.",
      },
    ],
    buildWorked: (q) => {
      const hvt = numVal(q, "halfValueCm");
      return {
        worked: `0.5 = exp(−μ x₁/₂) ⇒ x₁/₂ = ln 2 / μ = 0.6931 / 0.350 = ${fmt3(hvt, "cm")}.`,
        markCriterion: `Applies x₁/₂ = ln 2 / μ to obtain ${fmt3(hvt, "cm")}.`,
      };
    },
  },
];

/* ========================================================================== */
/*  BANK 3: 16 AUTHENTIC 6-MARK LoR STRUCTURED QUESTIONS (2 PER PLUGIN × 8)   */
/* ========================================================================== */

interface LorBlueprint {
  readonly slug: string;
  readonly kind: AlevelCrossboardScenarioKind;
  readonly subtopic: XbSubtopicKey;
  readonly conceptId: string;
  readonly planTopicPhrase: string;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly extraHidden?: readonly string[];
  readonly stem: string;
  readonly partPrompt: string;
  readonly expectedAnswerSuffix: string;
  readonly workingSteps: readonly string[];
  readonly criteria6: readonly [string, string, string, string, string, string];
}

const LOR_BLUEPRINTS: readonly LorBlueprint[] = [
  // ---- 1. Doppler ultrasound blood flow (2 × 6-mark LoRs) ----
  {
    slug: "dop-lor-1",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "extended explanation of Doppler ultrasound arterial blood speed measurement",
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 5.0,
      bloodSpeedMs: 0.55,
      angleDeg: 55,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    targetQuantityKey: "lorDopplerBloodAnchor",
    stem: "Hospital vascular clinics use handheld Doppler ultrasound probes to check for narrowing (stenosis) in leg and neck arteries.",
    partPrompt:
      "Explain in detail how a Doppler ultrasound probe measures blood flow speed in an artery. Include the role of the piezoelectric transducer and coupling gel, why the factor of 2 and cos θ appear in Δf/f = (2v cos θ)/c, and two clinical advantages over invasive methods. [6 marks]",
    expectedAnswerSuffix:
      "Acoustic coupling gel matches tissue acoustic impedance to eliminate air reflection at the skin; the piezoelectric crystal transmits MHz pulses and detects reflected echoes from moving red blood cells. Moving cells both receive and re-emit the wave (producing the factor of 2), and only the velocity component v cos θ along the beam contributes to Δf. Flow speed is obtained non-invasively in real time with zero ionising radiation.",
    workingSteps: [
      "Describe piezoelectric generation/reception of MHz ultrasound and impedance-matching coupling gel.",
      "Derive/explain the double Doppler shift (factor of 2) and beam-angle projection (cos θ).",
      "State clinical benefits: non-invasive, real-time, portable, no ionising radiation.",
    ],
    criteria6: [
      "L1: Identifies piezoelectric transducer generating and detecting MHz ultrasound waves.",
      "L1: States that acoustic coupling gel removes air pockets and matches acoustic impedance at the skin.",
      "L2: Explains the factor of 2 arises from a double Doppler shift (cells act as moving receivers then moving reflectors).",
      "L2: Explains cos θ selects the blood velocity component parallel to the ultrasound beam (zero shift at 90°).",
      "L3: Links higher received frequency to flow towards probe (lower for away) and rearrangement v = cΔf/(2f cos θ).",
      "L3: Identifies non-invasive real-time measurement with zero ionising radiation hazard.",
    ],
  },
  {
    slug: "dop-lor-2",
    kind: "al-xb-doppler-ultrasound-blood",
    subtopic: "3.10-Y13",
    conceptId: "doppler-ultrasound-blood-flow",
    planTopicPhrase: "evaluating clinical uncertainties and angle sensitivity in Doppler blood scans",
    difficulty: "higher",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 7.5,
      bloodSpeedMs: 0.9,
      angleDeg: 68,
      ultrasoundSpeedMs: 1540,
      direction: "away",
    },
    targetQuantityKey: "nonInvasiveAdvantageAnchor",
    stem: "A trainee sonographer holds a Doppler ultrasound transducer almost perpendicular to a deep artery (θ ≈ 80°) without applying sufficient coupling gel and obtains a noisy, inaccurate blood speed reading.",
    partPrompt:
      "Evaluate the physical errors in this scan technique and explain how a clinician modifies the setup to obtain accurate arterial flow speeds while retaining the benefits of Doppler ultrasound. [6 marks]",
    expectedAnswerSuffix:
      "Insufficient gel leaves air gaps with huge acoustic impedance mismatch, reflecting most energy at the skin. Near 80°, cos θ is very small and changes rapidly with tiny angle errors, yielding weak Δf and huge percentage uncertainty in v = cΔf/(2f cos θ). Applying ample gel, reducing θ to roughly 30°–60°, and measuring θ accurately via B-scan imaging restores reliable non-invasive flow speeds.",
    workingSteps: [
      "Explain acoustic impedance reflection loss from air gaps when coupling gel is inadequate.",
      "Analyse why large θ near 90° shrinks Δf ∝ cos θ and amplifies angle uncertainty.",
      "Recommend practical improvements (gel, smaller known θ via B-mode, steady probe) and summarise non-invasive advantages.",
    ],
    criteria6: [
      "L1: Notes that missing gel traps air with much lower acoustic impedance than soft tissue.",
      "L1: Explains large acoustic impedance mismatch reflects nearly all ultrasound at the skin boundary.",
      "L2: Uses Δf/f = (2v cos θ)/c to show cos θ approaches zero near 90°, giving a tiny Doppler shift.",
      "L2: Explains that small errors in estimating θ near 80° cause large fractional errors in cos θ and calculated v.",
      "L3: Recommends generous coupling gel and positioning beam at moderate known angle (30°–60°).",
      "L3: Highlights safe, real-time, non-invasive vascular diagnosis without ionising radiation.",
    ],
  },

  // ---- 2. Stokes viscosity & laminar/turbulent flow (2 × 6-mark LoRs) ----
  {
    slug: "stk-lor-1",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "experimental design for falling-sphere liquid viscosity practical",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.41,
      flowMode: "laminar",
    },
    targetQuantityKey: "lorStokesCp4Anchor",
    stem: "A student must determine the viscosity η of a clear viscous liquid in the laboratory using small steel ball bearings of several different diameters.",
    partPrompt:
      "Plan a precise falling-sphere experiment to determine the viscosity η of the liquid graphically. Include apparatus, measurements, how terminal velocity and laminar flow are ensured, the equation and linear graph plotted, and temperature control. [6 marks]",
    expectedAnswerSuffix:
      "Measure ball diameter d in orthogonal directions using a micrometer (r = d/2), determine densities ρ_s and ρ_f via balance and volume, and release each sphere gently along the centre of a wide tall cylinder. Time descent between two rubber markers placed well below the meniscus (verify equal intervals across three markers so terminal speed is reached). Plot v against r²: the straight-line gradient equals 2(ρ_s − ρ_f)g/(9η), yielding η while keeping liquid temperature constant.",
    workingSteps: [
      "Detail micrometer measurement of r and density measurements of sphere and fluid.",
      "Specify wide cylinder, submerged timing markers, parallax reduction, and repeated timings.",
      "Show terminal balance W = U + 6πηrv ⇒ v = [2(ρ_s − ρ_f)g/(9η)] r², plot v vs r², and control temperature.",
    ],
    criteria6: [
      "L1: Measures sphere diameter at multiple orientations with a micrometer to find radius r = d/2.",
      "L1: Places upper timing band well below liquid surface (and checks equal times across markers) to ensure terminal velocity.",
      "L2: Releases spheres centrally in a wide cylinder to avoid wall drag and maintain slow laminar flow.",
      "L2: Applies terminal force equilibrium W = U + 6πηrv to derive v = 2r²(ρ_s − ρ_f)g / (9η).",
      "L3: Plots v against r² for multiple sphere sizes and extracts η from the gradient 2(ρ_s − ρ_f)g / (9η).",
      "L3: Records and controls liquid temperature because liquid viscosity drops markedly as temperature rises.",
    ],
  },
  {
    slug: "stk-lor-2",
    kind: "al-xb-stokes-viscosity-flow",
    subtopic: "3.4.2-Y12",
    conceptId: "stokes-law-viscosity-flow",
    planTopicPhrase: "force evolution and flow regime transition for a falling sphere",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 3.5,
      sphereDensityKgM3: 7850,
      fluidDensityKgM3: 920,
      viscosityPaS: 0.75,
      flowMode: "turbulent",
    },
    targetQuantityKey: "terminalForceBalanceAnchor",
    stem: "A steel sphere is released from rest just beneath the surface of a deep column of oil, and the experiment is later repeated with a much larger steel sphere in water.",
    partPrompt:
      "Describe and explain how the forces and acceleration of the small sphere evolve from release until terminal velocity, and explain why Stokes' law breaks down for the much larger sphere falling through low-viscosity water. [6 marks]",
    expectedAnswerSuffix:
      "At release v = 0 so viscous drag is zero and net downward force W − U gives maximum initial acceleration. As speed rises, Stokes drag 6πηrv increases linearly with v, decreasing resultant force W − U − F and acceleration until F + U = W and acceleration reaches zero at constant terminal velocity. For a large sphere in low-viscosity water, speed grows high enough to trigger turbulent wake eddies where streamlines cross and drag no longer follows F = 6πηrv.",
    workingSteps: [
      "Analyse forces at t = 0 (W down, U up, drag = 0, maximum initial acceleration).",
      "Trace rising drag F = 6πηrv reducing net downward force and acceleration asymptotically to zero.",
      "Contrast laminar flow with turbulent eddies in water where Stokes' law fails.",
    ],
    criteria6: [
      "L1: Identifies three vertical forces: constant weight W downwards, constant upthrust U upwards, and speed-dependent drag F upwards.",
      "L1: States that at release v = 0 so F = 0 and initial resultant force W − U produces maximum acceleration.",
      "L2: Explains that as v increases, drag F = 6πηrv grows, reducing resultant force and acceleration.",
      "L2: States terminal velocity occurs when F + U = W so resultant force and acceleration are zero.",
      "L3: Explains that a larger sphere in low-viscosity water accelerates to high speed producing turbulent flow with eddies.",
      "L3: Concludes Stokes' law fails in turbulent flow because drag scales nonlinearly (approximately with v²) instead of 6πηrv.",
    ],
  },

  // ---- 3. 2D momentum & E_k = p²/(2m) (2 × 6-mark LoRs) ----
  {
    slug: "m2d-lor-1",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "experimental investigation of two-dimensional sphere collisions using video",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.2,
      mass2Kg: 0.2,
      initialSpeed1Ms: 5.0,
      finalSpeed1Ms: 4.0,
      scatterAngle1Deg: 36.87,
    },
    targetQuantityKey: "lor2dMomentumAnchor",
    stem: "Students use a high-frame-rate overhead camera above a level air table to test two-dimensional momentum conservation and elasticity during an oblique collision between two pucks.",
    partPrompt:
      "Explain how the students collect measurements from the video, verify two-dimensional conservation of linear momentum using components or a vector triangle, and determine whether the collision is elastic using E_k = p²/(2m). [6 marks]",
    expectedAnswerSuffix:
      "Measure masses m₁, m₂ on a top-pan balance and place a calibrated metre rule in the horizontal plane of the pucks to avoid parallax. Track frame-by-frame displacements over known Δt = 1/f_frame to compute velocities u₁, v₁, v₂ and scattering angles θ₁, θ₂. Check Σp_x = m₁u₁ = m₁v₁cosθ₁ + m₂v₂cosθ₂ and Σp_y = 0 = m₁v₁sinθ₁ − m₂v₂sinθ₂ (or closed momentum triangle). Compare p₀²/(2m₁) with p₁²/(2m₁) + p₂²/(2m₂) to test elasticity.",
    workingSteps: [
      "Detail mass measurement, level frictionless table, overhead camera calibration scale, and frame-rate timing.",
      "Resolve initial and final momenta into orthogonal x and y axes (or construct a closed vector triangle).",
      "Evaluate initial and final kinetic energy via E_k = p²/(2m) to distinguish elastic from inelastic impact.",
    ],
    criteria6: [
      "L1: Measures both puck masses on a balance and levels the air table to minimise net external horizontal force.",
      "L1: Places a calibration scale in the puck plane and mounts camera vertically overhead to prevent parallax error.",
      "L2: Computes speed magnitudes from frame displacements divided by frame interval Δt and measures angles θ₁ and θ₂.",
      "L2: Verifies vector conservation along perpendicular axes: m₁u₁ = m₁v₁cosθ₁ + m₂v₂cosθ₂ and m₁v₁sinθ₁ = m₂v₂sinθ₂.",
      "L3: Notes that vector conservation equivalently forms a closed momentum triangle p₀ = p₁ + p₂.",
      "L3: Compares total kinetic energy before and after using E_k = p²/(2m) to test whether the collision is elastic.",
    ],
  },
  {
    slug: "m2d-lor-2",
    kind: "al-xb-2d-momentum-p2-over-2m",
    subtopic: "3.4.1-Y13",
    conceptId: "two-dimensional-momentum-energy",
    planTopicPhrase: "proving ninety-degree separation and contrasting particle recoil energy",
    difficulty: "higher",
    questionStyle: "derivation",
    scenarioSpec: {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.3,
      mass2Kg: 0.3,
      initialSpeed1Ms: 6.0,
      finalSpeed1Ms: 4.8,
      scatterAngle1Deg: 36.87,
    },
    targetQuantityKey: "equalMassRightAngleAnchor",
    stem: "In nuclear and atomic scattering experiments, an incident particle collides elastically and obliquely with an identical stationary target particle, whereas in radioactive alpha decay a stationary heavy nucleus splits into an alpha particle and a heavy daughter nucleus.",
    partPrompt:
      "Using vector momentum conservation and E_k = p²/(2m), prove why identical particles separate at 90° in an elastic glancing collision, and explain why the lighter alpha particle carries almost all the kinetic energy in alpha decay. [6 marks]",
    expectedAnswerSuffix:
      "For identical masses m, vector momentum conservation forms a closed triangle p₀ = p₁ + p₂ while elastic kinetic energy conservation gives p₀²/(2m) = p₁²/(2m) + p₂²/(2m), simplifying to p₀² = p₁² + p₂². By the converse of Pythagoras' theorem, p₁ and p₂ must be perpendicular (θ₁ + θ₂ = 90°). In decay from rest, equal and opposite momenta |p_α| = |p_daughter| make E_k = p²/(2m) inversely proportional to mass, so the much lighter alpha particle takes nearly all the kinetic energy.",
    workingSteps: [
      "Write vector momentum triangle p₀ = p₁ + p₂ for equal masses m.",
      "Apply E_k = p²/(2m) for an elastic collision to deduce p₀² = p₁² + p₂² and invoke Pythagoras for 90° separation.",
      "Apply equal-magnitude recoil momenta in decay to show E_k ∝ 1/m favours the lighter fragment.",
    ],
    criteria6: [
      "L1: Writes vector momentum conservation p₀ = p₁ + p₂ forming a closed vector triangle.",
      "L1: States kinetic energy is conserved in an elastic collision and uses E_k = p²/(2m).",
      "L2: Cancels common factor 1/(2m) for equal masses to derive p₀² = p₁² + p₂².",
      "L2: Applies Pythagoras' theorem to prove the angle between p₁ and p₂ is exactly 90°.",
      "L3: Applies momentum conservation from rest in alpha decay to show |p_α| = |p_daughter|.",
      "L3: Uses E_k = p²/(2m) at equal p to deduce E_k ∝ 1/m, explaining why the much lighter alpha particle gets most kinetic energy.",
    ],
  },

  // ---- 4. Linac & bubble chamber (2 × 6-mark LoRs) ----
  {
    slug: "lin-lor-1",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "explaining radio-frequency linac drift tubes and relativistic limit",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 40,
      gapVoltageKV: 50,
      tubeNumberN: 4,
    },
    targetQuantityKey: "lorLinacBubbleAnchor",
    stem: "High-energy particle physics facilities begin acceleration with a radio-frequency linear accelerator (linac) before injecting beams into detectors or synchrotrons.",
    partPrompt:
      "Explain how a radio-frequency linac accelerates a beam of protons using alternating drift tubes, why the tubes lengthen as √n at non-relativistic speeds, and how the tube spacing changes once protons approach the speed of light c. [6 marks]",
    expectedAnswerSuffix:
      "Adjacent hollow metal drift tubes connect to opposite terminals of a fixed-frequency RF AC supply. Protons accelerate across each gap when the field points forward and travel at constant speed inside each tube (E = 0 inside a conductor) while polarity reverses over half a period T/2 = 1/(2f). At non-relativistic speeds E_k = neV gives v_n ∝ √n so L_n = v_n/(2f) ∝ √n. Near c, kinetic energy rises via relativistic mass-energy while speed approaches c asymptotically, so drift tubes approach a constant maximum length c/(2f).",
    workingSteps: [
      "Explain alternating RF connection across adjacent tubes and gap-only acceleration with E = 0 inside tubes.",
      "Link constant drift time T/2 = 1/(2f) with v_n = √(2neV/m) to show L_n ∝ √n.",
      "Explain relativistic saturation: v → c so tube length approaches constant c/(2f).",
    ],
    criteria6: [
      "L1: States adjacent hollow metal drift tubes connect alternately to a fixed-frequency RF AC supply.",
      "L1: Explains electric field is zero inside each conducting tube so protons coast at constant speed inside and accelerate across gaps.",
      "L2: Explains polarity reverses every half-period T/2 = 1/(2f) so the field always accelerates protons forward at each gap.",
      "L2: Combines ½mv² = neV and L_n = v_n/(2f) to deduce non-relativistic tube lengths grow as L_n ∝ √n.",
      "L3: Notes that as proton speeds approach c, relativistic effects limit speed below c despite increasing energy/momentum.",
      "L3: Concludes that at ultra-relativistic speeds drift-tube length approaches a constant value c/(2f).",
    ],
  },
  {
    slug: "lin-lor-2",
    kind: "al-xb-linac-bubble-chamber",
    subtopic: "3.7.5-Y13",
    conceptId: "linac-bubble-chamber-tracks",
    planTopicPhrase: "interpreting particle tracks charge sign momentum and energy loss in bubble chambers",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "electron",
      magneticFieldT: 0.16,
      trackRadiusCm: 7.5,
    },
    targetQuantityKey: "flhrDeflectionAnchor",
    stem: "Physicists inspect a bubble-chamber photograph taken in a uniform magnetic field directed into the page showing a pair-creation event.",
    partPrompt:
      "Explain how physicists deduce (i) that the incident particle was neutral, (ii) the sign of each created particle's charge, (iii) each particle's initial momentum, and (iv) why both tracks spiral inwards. [6 marks]",
    expectedAnswerSuffix:
      "Neutral photons cannot ionise liquid hydrogen directly, so no track precedes the vertex. Applying Fleming's left-hand rule with B into the page shows opposite curvature identifies opposite charges: rightward positrons deflect upwards while rightward electrons deflect downwards. Measuring initial curvature radius r determines momentum via p = BQr. Ionising collisions transfer kinetic energy to liquid hydrogen, reducing momentum p and shrinking radius r into inward spirals.",
    workingSteps: [
      "Explain why neutral particles leave no ionisation track before the pair-production vertex.",
      "Apply Fleming's left-hand rule with B into the page to identify e⁺ (curving up) vs e⁻ (curving down).",
      "Use r = p/(BQ) for initial momentum and link ionisation energy loss to decreasing radius (inward spiral).",
    ],
    criteria6: [
      "L1: Explains neutral particles (such as gamma photons) do not ionise liquid hydrogen and therefore leave no track.",
      "L1: States charged particles create trails of vapour bubbles by ionising liquid hydrogen along their paths.",
      "L2: Uses Fleming's left-hand rule with B into the page to link opposite deflection directions to opposite charges (e⁺ up, e⁻ down).",
      "L2: Equates magnetic centripetal force BQv = mv²/r to obtain r = p/(BQ) for calculating momentum.",
      "L3: Explains that equal initial radii imply equal initial magnitudes of momentum for the created e⁻/e⁺ pair.",
      "L3: Explains inward spiralling is caused by continuous kinetic energy and momentum loss via ionising collisions.",
    ],
  },

  // ---- 5. Spherical capacitor (2 × 6-mark LoRs) ----
  {
    slug: "sph-lor-1",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "explaining spherical capacitor derivation energy storage and charge sharing",
    difficulty: "higher",
    questionStyle: "mixed-exam",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 18.0,
      potential1KV: 30.0,
      radius2Cm: 12.0,
      showSharing: true,
    },
    targetQuantityKey: "lorSphericalCapAnchor",
    stem: "A charged Van de Graaff dome of radius R₁ is mounted on an insulating pillar and then briefly touched with a long thin wire connected to an initially uncharged metal sphere of radius R₂.",
    partPrompt:
      "Derive the capacitance of an isolated conducting sphere, explain what determines the final distribution of charge and potential after the two spheres are connected, and account for the change in total stored electrostatic energy. [6 marks]",
    expectedAnswerSuffix:
      "Outside a charged sphere, charge acts as if concentrated at the centre so surface potential is V = Q/(4πε₀R); substituting into C = Q/V gives C = 4πε₀R. Connecting the spheres allows electrons to flow until both share the same potential V_f = Q/(C₁ + C₂) while total charge Q = Q₁' + Q₂' is conserved, so charge divides in proportion to radius (Q ∝ R). Because E_f = Q²/[2(C₁ + C₂)] < Q²/(2C₁), stored electrostatic energy decreases, with the difference dissipated as heating in the wire and EM radiation in the spark.",
    workingSteps: [
      "Derive C = 4πε₀R from V = Q/(4πε₀R) and C = Q/V.",
      "Apply charge conservation and equal final potential to show Q₁'/Q₂' = R₁/R₂.",
      "Compare initial and final electrostatic energy E = Q²/(2C) and explain energy dissipation.",
    ],
    criteria6: [
      "L1: States surface electric potential of an isolated charged sphere is V = Q/(4πε₀R).",
      "L1: Combines C = Q/V with V = Q/(4πε₀R) to derive C = 4πε₀R.",
      "L2: Explains charge flows along the connecting wire until both spheres reach equal electric potential V_f.",
      "L2: Applies conservation of total charge Q = Q₁' + Q₂' to show final charge divides proportionally to radius (Q ∝ R).",
      "L3: Uses E = Q²/(2C) to prove total stored electrostatic energy decreases because combined capacitance C₁ + C₂ > C₁.",
      "L3: Accounts for energy conservation via resistive thermal heating in the wire and spark/electromagnetic radiation.",
    ],
  },
  {
    slug: "sph-lor-2",
    kind: "al-xb-spherical-capacitor",
    subtopic: "3.7.4-Y13",
    conceptId: "isolated-spherical-capacitor",
    planTopicPhrase: "linking sphere radius to maximum stored potential energy and air breakdown",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 25.0,
      potential1KV: 60.0,
      showSharing: false,
    },
    targetQuantityKey: "zeroFieldInsideAnchor",
    stem: "High-voltage electrostatic generators use large, smoothly polished spherical domes rather than small or sharp-pointed terminals.",
    partPrompt:
      "Explain why a large, smooth conducting sphere can reach a much higher potential and store far more electrostatic energy before air breaks down into a spark, referencing interior field, surface field E = V/R, and C = 4πε₀R. [6 marks]",
    expectedAnswerSuffix:
      "Inside the conductor E = 0 and excess charge spreads uniformly across the smooth outer surface. Outside, surface field strength is E_surf = Q/(4πε₀R²) = V/R. Air ionises and sparks once E_surf reaches the dielectric breakdown field E_max (~3 × 10⁶ V m⁻¹). Therefore maximum potential V_max = E_max R scales linearly with R, capacitance C = 4πε₀R scales with R, and maximum stored energy E = ½CV_max² = 2πε₀ E_max² R³ scales as R³. Smooth curvature avoids sharp points where local field concentration triggers premature corona discharge.",
    workingSteps: [
      "Describe uniform surface charge distribution and E = 0 inside a smooth conducting sphere.",
      "Relate surface field E = V/R to dielectric breakdown limit of air, giving V_max = E_max R.",
      "Combine with C = 4πε₀R to show E_max_stored ∝ R³ and explain why sharp points cause corona leakage.",
    ],
    criteria6: [
      "L1: States excess charge resides on the outer surface with zero electric field inside the conducting dome.",
      "L1: Links surface field strength to potential and radius via E = V/R = Q/(4πε₀R²).",
      "L2: Explains air breaks down (ionises and sparks) when surface field reaches a fixed threshold E_max.",
      "L2: Deduces maximum achievable potential V_max = E_max R increases linearly with sphere radius R.",
      "L3: Combines C = 4πε₀R with E = ½CV² to show maximum stored energy scales rapidly as R³.",
      "L3: Explains sharp points have tiny local radius of curvature creating intense local electric fields and premature corona discharge.",
    ],
  },

  // ---- 6. LED Planck constant (2 × 6-mark LoRs) ----
  {
    slug: "led-lor-1",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "full laboratory plan for determining Planck constant with coloured LEDs",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 590, 525, 470],
      measuredPlanckE34: 6.63,
      probeIndex: 2,
    },
    targetQuantityKey: "lorLedPlanckAnchor",
    stem: "A physics class is asked to determine an experimental value for the Planck constant h using five LEDs of different known peak wavelengths.",
    partPrompt:
      "Describe the circuit, measurement procedure, graphical analysis, and key uncertainty controls required to obtain an accurate value of h using LEDs. [6 marks]",
    expectedAnswerSuffix:
      "Connect each forward-biased LED in series with a protective resistor across the variable output of a potential divider, with a digital voltmeter directly across the LED. Observe the LED through an opaque black tube in a darkened room while slowly increasing voltage until emission just begins, repeating readings to mean V₀ for each wavelength λ. Plot V₀ against 1/λ: from eV₀ = hc/λ the best-fit line through the origin has gradient m = hc/e, so h = em/c.",
    workingSteps: [
      "Specify potential divider, protective series resistor, forward-biased LED, and parallel voltmeter.",
      "Explain dark viewing tube, gradual voltage sweep, and repeated threshold measurements across 4–5 LEDs.",
      "Show eV₀ = hc/λ ⇒ plot V₀ vs 1/λ, find gradient m = hc/e, and compute h = em/c.",
    ],
    criteria6: [
      "L1: Draws/describes a potential divider circuit giving 0 V upwards with a protective series resistor and voltmeter across the LED.",
      "L1: States LED must be forward biased and tested across at least four to five different known wavelengths.",
      "L2: Uses a dark viewing tube or darkened room to judge the onset of light emission reliably and repeats readings for a mean V₀.",
      "L2: Links electron energy transfer to photon emission via eV₀ = hf = hc/λ.",
      "L3: Plots threshold voltage V₀ against 1/λ (or frequency f = c/λ) and draws a line of best fit.",
      "L3: Calculates h = (e × gradient)/c (or h = e × gradient for V₀ vs f) and checks percentage difference from 6.63 × 10⁻³⁴ J s.",
    ],
  },
  {
    slug: "led-lor-2",
    kind: "al-xb-led-planck-constant",
    subtopic: "3.2.2-Y12",
    conceptId: "led-planck-constant-pag",
    planTopicPhrase: "evaluating systematic and random errors in the LED Planck constant experiment",
    difficulty: "higher",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [650, 595, 530, 465],
      measuredPlanckE34: 6.85,
      probeIndex: 1,
    },
    targetQuantityKey: "systematicErrorAnchor",
    stem: "Two lab groups perform the LED Planck constant experiment: Group A estimates turn-on visually in daylight, while Group B records full I–V curves and extrapolates the linear conducting section back to the voltage axis.",
    partPrompt:
      "Evaluate the sources of random and systematic error in determining V₀ visually, explain why Group B's I–V extrapolation improves accuracy, and discuss how LED spectral bandwidth affects uncertainty in h. [6 marks]",
    expectedAnswerSuffix:
      "Visual observation in daylight delays detection until the LED is bright enough to overcome ambient light, producing a positive systematic overestimate of V₀; eye spectral sensitivity also varies with colour (highest in green, lower in red/blue), adding colour-dependent bias and random judgement scatter. Recording I–V curves with a milliammeter and extrapolating the steep linear region to I = 0 removes visual subjectivity and improves repeatability. LEDs also emit a narrow band of wavelengths Δλ (~20–30 nm) rather than a single line, limiting precision in 1/λ and contributing uncertainty in the gradient hc/e.",
    workingSteps: [
      "Identify visual turn-on systematic overestimate and colour-dependent human eye sensitivity.",
      "Explain why objective I–V tangent extrapolation removes observer subjectivity.",
      "Discuss non-zero LED spectral bandwidth Δλ and thermal junction losses affecting gradient uncertainty.",
    ],
    criteria6: [
      "L1: Explains ambient room light causes visual detection to systematically overestimate threshold voltage V₀.",
      "L1: Identifies subjective judgement of 'first glow' as a major source of random variation between observers.",
      "L2: Notes human eye sensitivity varies across wavelengths (peaking in green), distorting the slope across colours.",
      "L2: Explains measuring an I–V curve and extrapolating the steep linear section to I = 0 gives an objective threshold V₀.",
      "L3: Notes LEDs emit a finite band of wavelengths rather than strictly monochromatic light, adding horizontal uncertainty in 1/λ.",
      "L3: Explains thermal/band-gap energy losses inside the semiconductor shift V₀ slightly above the ideal hf/e line.",
    ],
  },

  // ---- 7. Stopping distance & springs combo (2 × 6-mark LoRs: 1 stopping + 1 springs) ----
  {
    slug: "stp-lor-1",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.1-Y12",
    conceptId: "vehicle-stopping-distance",
    planTopicPhrase: "work-energy analysis of vehicle stopping distance and road-safety factors",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 22,
      reactionTimeS: 0.7,
      decelerationMs2: 6.0,
      vehicleMassKg: 1450,
    },
    targetQuantityKey: "lorStoppingDistanceAnchor",
    stem: "Highway safety campaigns emphasise that small increases in urban driving speed dramatically increase stopping distance and collision severity.",
    partPrompt:
      "Using kinematics and the work-energy theorem, derive how thinking distance and braking distance depend on speed v, and explain clearly which human, vehicle, and road factors affect each component separately. [6 marks]",
    expectedAnswerSuffix:
      "Total stopping distance is d_stop = d_think + d_brake. During reaction time t_r the car moves at constant speed v, so d_think = v t_r (proportional to v). Under constant braking force F, work done against friction equals initial kinetic energy: F d_brake = ½mv², giving d_brake = mv²/(2F) = v²/(2a) (proportional to v²). Doubling speed doubles thinking distance but quadruples braking distance. Driver fatigue, alcohol, drugs, and distractions lengthen t_r (thinking distance only), whereas wet/icy roads, worn tyres, defective brakes, and greater vehicle mass increase braking distance.",
    workingSteps: [
      "Define stopping distance = thinking distance + braking distance.",
      "Derive d_think = vt_r (∝ v) and d_brake = mv²/(2F) = v²/(2a) (∝ v²) from work-energy theorem.",
      "Classify factors affecting thinking distance vs factors affecting braking distance.",
    ],
    criteria6: [
      "L1: Defines stopping distance as the sum of thinking distance and braking distance.",
      "L1: Shows thinking distance d_think = v t_r is directly proportional to speed v for constant reaction time.",
      "L2: Equates braking work F d_brake to kinetic energy ½mv² to derive d_brake = mv²/(2F) = v²/(2a).",
      "L2: Explains doubling speed doubles thinking distance while quadrupling braking distance.",
      "L3: Correctly assigns driver factors (tiredness, alcohol, drugs, mobile distractions) exclusively to thinking distance.",
      "L3: Correctly assigns vehicle/road factors (wet or icy surface, worn tyres/brakes, heavy load) exclusively to braking distance.",
    ],
  },
  {
    slug: "spr-lor-2",
    kind: "al-xb-stopping-distance-springs",
    subtopic: "3.4.2-Y12",
    conceptId: "springs-series-parallel",
    planTopicPhrase: "deriving and experimentally verifying springs in series and parallel",
    difficulty: "standard",
    questionStyle: "derivation",
    scenarioSpec: {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 35,
      k2Nm: 70,
      loadN: 14,
    },
    targetQuantityKey: "lorSpringsComboAnchor",
    stem: "Two Hookean helical springs of known spring constants k₁ and k₂ can be combined either in series or in parallel to suspend a load F within their elastic limits.",
    partPrompt:
      "Derive the effective spring constant for both series and parallel combinations from Hooke's law, compare their extensions and stored elastic strain energies under identical load F, and outline how to verify both equations accurately in the laboratory. [6 marks]",
    expectedAnswerSuffix:
      "In series, neglecting spring weight, both springs experience the same tension F while total extension adds: x_s = x₁ + x₂ = F/k₁ + F/k₂, giving 1/k_s = 1/k₁ + 1/k₂. In parallel, a rigid horizontal crossbar enforces identical extension x_p while tensions add: F = F₁ + F₂ = (k₁ + k₂)x_p, giving k_p = k₁ + k₂. Since k_p > k_s, for fixed load F the series arrangement stretches further (x_s > x_p) and stores more strain energy (E = ½Fx). Experimentally, measure extension with a clamped vertical metre rule and optical pin/set square to prevent parallax, check unloading to stay below the elastic limit, and extract k_s and k_p from F–x gradients.",
    workingSteps: [
      "Derive 1/k_s = 1/k₁ + 1/k₂ using equal tension and additive extensions.",
      "Derive k_p = k₁ + k₂ using equal extension and additive tensions.",
      "Compare x and E = ½Fx at fixed F, and describe parallax-free graphical F–x verification.",
    ],
    criteria6: [
      "L1: States Hooke's law F = kx within the limit of proportionality for each spring.",
      "L1: Identifies equal tension F and additive extensions x_s = x₁ + x₂ in series to derive 1/k_s = 1/k₁ + 1/k₂.",
      "L2: Identifies equal extension x_p and additive forces F = F₁ + F₂ in parallel to derive k_p = k₁ + k₂.",
      "L2: Proves parallel stiffness always exceeds series stiffness so series extension x_s > x_p for fixed load F.",
      "L3: Uses E = ½Fx to show series combination stores greater elastic strain energy under the same load F.",
      "L3: Describes vertical ruler + pointer/set-square parallax control, elastic-limit check on unloading, and F–x graph gradient analysis.",
    ],
  },

  // ---- 8. Kepler / Cosmology & X-ray mechanisms (2 × 6-mark LoRs) ----
  {
    slug: "kep-lor-1",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.7.2-Y13",
    conceptId: "kepler-laws-cosmological-principle",
    planTopicPhrase: "synthesising Kepler laws of planetary motion and the Cosmological Principle",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 3.0,
      eccentricity: 0.45,
      perihelionSpeedKmS: 40.0,
    },
    targetQuantityKey: "lorKeplerCosmoAnchor",
    stem: "Astrophysics bridges precision orbital mechanics inside the Solar System with large-scale models of the entire universe.",
    partPrompt:
      "State Kepler's first and second laws of planetary motion, explain in terms of energy and angular momentum why a planet's speed varies around an elliptical orbit (including r₁v₁ = r₂v₂), and define the Cosmological Principle explaining why it applies only on very large scales. [6 marks]",
    expectedAnswerSuffix:
      "Kepler's first law states planets move in elliptical orbits with the Sun at one focus; Kepler's second law states the radius vector from Sun to planet sweeps out equal areas in equal intervals of time. Because gravitational force acts purely radially (zero torque about the Sun), angular momentum L = mrv is conserved at apsides giving r₁v₁ = r₂v₂, while total mechanical energy converts from gravitational potential to kinetic energy as the planet falls towards perihelion (fastest) and back at aphelion (slowest). The Cosmological Principle asserts that on large cosmological scales (> 100 Mpc) the universe is homogeneous (uniform average density everywhere) and isotropic (same in all directions) with universal laws of physics; locally, planets, stars, and galaxies are visibly clumped and non-uniform.",
    workingSteps: [
      "State Kepler's 1st law (ellipses with Sun at one focus) and 2nd law (equal areas in equal times).",
      "Connect speed variation to radial gravity (r₁v₁ = r₂v₂) and GPE ↔ KE exchange between perihelion and aphelion.",
      "Define homogeneity, isotropy, and universal physical laws, noting the large-scale averaging requirement.",
    ],
    criteria6: [
      "L1: States Kepler's 1st law: planets follow elliptical orbits with the Sun at one focus.",
      "L1: States Kepler's 2nd law: line joining planet and Sun sweeps equal areas in equal times.",
      "L2: Explains radial gravitational force conserves angular momentum (r₁v₁ = r₂v₂) so speed is maximum at perihelion and minimum at aphelion.",
      "L2: Explains GPE decreases and KE increases as the planet approaches perihelion (constant total orbital energy).",
      "L3: Defines Cosmological Principle: universe is homogeneous (uniform average density) and isotropic (looks the same in all directions) with universal laws.",
      "L3: Explains why the principle holds only on vast intergalactic scales rather than locally where stars/galaxies clump.",
    ],
  },
  {
    slug: "xry-lor-2",
    kind: "al-xb-kepler-xray-mechanisms",
    subtopic: "3.10-Y13",
    conceptId: "xray-attenuation-mechanisms",
    planTopicPhrase: "comparing all four X-ray attenuation mechanisms across photon energy regimes",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 65,
      muCmInv: 0.35,
      thicknessCm: 4.0,
      atomicNumberHigh: 56,
      atomicNumberLow: 7,
    },
    targetQuantityKey: "lorXrayMechanismsAnchor",
    extraHidden: ["dominantMechanism", "pairThresholdMeV"],
    stem: "Medical physicists select X-ray tube accelerating voltages carefully depending on whether they are acquiring diagnostic radiographs or delivering high-energy radiotherapy.",
    partPrompt:
      "Describe the four mechanisms by which X-ray photons are attenuated in matter as photon energy rises from below 20 keV to above 2 MeV, and explain why photoelectric absorption and contrast media are vital for diagnostic imaging. [6 marks]",
    expectedAnswerSuffix:
      "Below ~20 keV, simple (elastic) scatter deflects low-energy photons off electrons without energy loss. Between ~20 keV and ~100 keV, the photoelectric effect dominates: the entire X-ray photon is absorbed to eject an inner-shell electron, with attenuation coefficient scaling strongly as Z³. Between ~0.1 MeV and ~5 MeV, Compton scattering becomes dominant: photons scatter inelastically off outer electrons, ejecting an electron and emerging at lower energy (longer wavelength), which blurs images. Above the 1.02 MeV threshold (2m_e c²), pair production occurs near nuclei converting the photon into an e⁻/e⁺ pair. Diagnostic X-rays (~30–100 keV) exploit the Z³ photoelectric effect to produce sharp contrast between bone (high-Z calcium) and soft tissue, enhanced further by swallowing barium (Z = 56) or injecting iodine (Z = 53).",
    workingSteps: [
      "Describe simple scatter (< 20 keV) and photoelectric effect (20–100 keV, complete absorption, μ ∝ Z³).",
      "Describe Compton scattering (0.1–5 MeV, lower-energy scattered photon + recoil electron) and pair production (≥ 1.02 MeV, γ → e⁻ + e⁺).",
      "Link Z³ photoelectric scaling to bone/soft-tissue image contrast and barium/iodine contrast media.",
    ],
    criteria6: [
      "L1: Describes simple scatter (< 20 keV): elastic deflection of X-ray photon with no energy loss.",
      "L1: Describes photoelectric effect (~20–100 keV): complete photon absorption ejecting an electron.",
      "L2: Describes Compton scattering (~0.1–5 MeV): photon ejects outer electron and leaves with lower energy/longer wavelength.",
      "L2: Describes pair production (threshold ≥ 1.02 MeV = 2m_e c²): photon converts near nucleus into electron-positron pair.",
      "L3: Links diagnostic contrast to photoelectric μ ∝ Z³, separating high-Z bone from low-Z soft tissue.",
      "L3: Explains use of high-Z barium or iodine contrast media to outline soft-tissue organs sharply.",
    ],
  },
];

/* ========================================================================== */
/*  BANK 4: 16 MULTI-PART MIXED-EXAM STRUCTURED QUESTIONS (2 PER PLUGIN × 8)  */
/* ========================================================================== */

function buildDopplerStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const configs = [
    {
      slug: "dop-st-1",
      fMHz: 5.0,
      v: 0.6,
      theta: 45,
      c: 1540,
      dir: "towards" as const,
      context:
        "A vascular clinic uses a 5.00 MHz Doppler ultrasound transducer angled at 45.0° to a patient's brachial artery, where blood flows towards the probe at 0.600 m s⁻¹ ($c = 1540\\text{ m s}^{-1}$).",
    },
    {
      slug: "dop-st-2",
      fMHz: 4.0,
      v: 0.48,
      theta: 60,
      c: 1560,
      dir: "away" as const,
      context:
        "During a post-operative assessment, a 4.00 MHz Doppler ultrasound probe is held at 60.0° to a femoral vein carrying blood away from the probe at 0.480 m s⁻¹ ($c = 1560\\text{ m s}^{-1}$).",
    },
  ];

  return configs.map((cfg, idx) => {
    const spec: Record<string, unknown> = {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: cfg.fMHz,
      bloodSpeedMs: cfg.v,
      angleDeg: cfg.theta,
      ultrasoundSpeedMs: cfg.c,
      direction: cfg.dir,
    };
    const q = solveKind("al-xb-doppler-ultrasound-blood", spec);
    const dfHz = numVal(q, "deltaFHz");
    const dfkHz = numVal(q, "deltaFkHz");
    const anchorDouble = strVal(q, "doubleShiftAnchor");
    const anchorGel = strVal(q, "couplingGelAnchor");

    const parts: StructuredQuestionPart[] = [
      {
        partId: "a",
        prompt: "Using $\\Delta f / f = (2v\\cos\\theta)/c$, calculate the Doppler frequency shift $\\Delta f$ in hertz.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "deltaFHz",
        expectedAnswer: fmt3(dfHz, "Hz"),
        workingSteps: [
          `Δf = (2 × ${fmt3(cfg.fMHz)} × 10⁶ × ${fmt3(cfg.v)} × cos ${cfg.theta}°) / ${cfg.c}`,
          `Δf = ${fmt3(dfHz, "Hz")}`,
        ],
      },
      {
        partId: "b",
        prompt: "Express this frequency shift in kilohertz and state whether the received frequency is higher or lower than the emitted frequency.",
        marks: 1,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "deltaFkHz",
        expectedAnswer: `${fmt3(dfkHz, "kHz")} (${cfg.dir === "towards" ? "higher than emitted frequency" : "lower than emitted frequency"})`,
        workingSteps: [
          `Δf = ${fmt3(dfHz)} Hz / 1000 = ${fmt3(dfkHz, "kHz")}`,
          `Blood flows ${cfg.dir} probe, so received frequency is ${cfg.dir === "towards" ? "higher" : "lower"}.`,
        ],
      },
      {
        partId: "c",
        prompt: "Explain why the factor of 2 appears in the Doppler ultrasound equation.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "doubleShiftAnchor",
        expectedAnswer: `The factor of 2 arises because ${anchorDouble}.`,
        workingSteps: [
          "Red blood cells act first as moving receivers intercepting shifted wavefronts.",
          `They then reflect the wave back as moving emitters (${anchorDouble}).`,
        ],
      },
      {
        partId: "d",
        prompt: "Explain why acoustic coupling gel must be applied between the transducer and the patient's skin.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "couplingGelAnchor",
        expectedAnswer: `Gel is needed because ${anchorGel}.`,
        workingSteps: [
          "Air has much lower acoustic impedance than skin/soft tissue, causing nearly total reflection.",
          `${anchorGel}.`,
        ],
      },
    ];

    const markScheme: MarkSchemePoint[] = [
      { code: "M1", criterion: "Substitutes f in Hz, v, cos θ, c, and factor of 2 into Δf = (2fv cos θ)/c.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains Δf = ${fmt3(dfHz, "Hz")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Converts to ${fmt3(dfkHz, "kHz")} and states received frequency is ${cfg.dir === "towards" ? "higher" : "lower"}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States moving red blood cells receive a Doppler-shifted frequency.", marks: 1, partId: "c" },
      { code: "B2", criterion: `States reflected wave undergoes a second shift back to probe (${anchorDouble}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States gel displaces air from the transducer-skin gap.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Explains acoustic impedance matching enables transmission into tissue (${anchorGel}).`, marks: 1, partId: "d" },
    ];

    return {
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${cfg.slug}`,
      conceptId: "doppler-ultrasound-blood-flow",
      templateArchetype: "al-xb-doppler-ultrasound-blood",
      seed: baseSeed + idx,
      syllabi: xbTags("3.10-Y13"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: "waves",
      scenarioSpec: spec,
      hiddenQuantities: [
        "deltaFHz",
        "deltaFkHz",
        "doubleShiftAnchor",
        "couplingGelAnchor",
      ],
      requiredGivens: [
        { name: "transducerFreqMHz", value: cfg.fMHz, unit: "MHz", source: "either" },
        { name: "bloodSpeedMs", value: cfg.v, unit: "m s⁻¹", source: "either" },
        { name: "angleDeg", value: cfg.theta, unit: "°", source: "either" },
        { name: "ultrasoundSpeedMs", value: cfg.c, unit: "m s⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess Doppler ultrasound shift calculation, frequency sign, double shift origin, and coupling gel physics",
        subpartStrategy: [
          "Compute Doppler frequency shift in hertz",
          "Convert shift to kilohertz and identify direction sign",
          "Explain physical origin of double shift factor",
          "Explain acoustic impedance matching by coupling gel",
        ],
      },
      stem: cfg.context,
      parts,
      workedSolution: `(a) Δf = ${fmt3(dfHz, "Hz")}. (b) ${fmt3(dfkHz, "kHz")}. (c) ${anchorDouble}. (d) ${anchorGel}.`,
      markScheme,
      totalMarks: 7,
      generatorModel: model,
    };
  });
}

function buildStokesStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const configs = [
    {
      slug: "stk-st-1",
      rMm: 2.2,
      rhoS: 7800,
      rhoF: 1260,
      eta: 1.35,
      context:
        "A steel ball bearing of radius 2.20 mm and density 7800 kg m⁻³ falls vertically through a tall measuring cylinder of glycerol (density 1260 kg m⁻³, viscosity 1.35 Pa s) under laminar flow ($g = 9.81\\text{ m s}^{-2}$).",
    },
    {
      slug: "stk-st-2",
      rMm: 3.0,
      rhoS: 7850,
      rhoF: 910,
      eta: 0.78,
      context:
        "A spherical steel bearing of radius 3.00 mm and density 7850 kg m⁻³ is dropped gently into a deep column of castor oil (density 910 kg m⁻³, viscosity 0.780 Pa s) under laminar conditions ($g = 9.81\\text{ m s}^{-2}$).",
    },
  ];

  return configs.map((cfg, idx) => {
    const spec: Record<string, unknown> = {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: cfg.rMm,
      sphereDensityKgM3: cfg.rhoS,
      fluidDensityKgM3: cfg.rhoF,
      viscosityPaS: cfg.eta,
      flowMode: "laminar",
    };
    const q = solveKind("al-xb-stokes-viscosity-flow", spec);
    const uMN = numVal(q, "upthrustMN");
    const dragMN = numVal(q, "dragAtTerminalMN");
    const vt = numVal(q, "terminalSpeedMs");
    const anchorTemp = strVal(q, "temperatureLiquidViscosityAnchor");

    const parts: StructuredQuestionPart[] = [
      {
        partId: "a",
        prompt: "Calculate the Archimedes upthrust $U = \\frac{4}{3}\\pi r^3 \\rho_f g$ on the sphere in millinewtons.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "upthrustMN",
        expectedAnswer: fmt3(uMN, "mN"),
        workingSteps: [
          `V = (4/3)π(${fmt3(cfg.rMm)} × 10⁻³)³ = ${fmt3(numVal(q, "volumeM3"), "m³")}`,
          `U = V ρ_f g = ${fmt3(numVal(q, "upthrustN"), "N")} = ${fmt3(uMN, "mN")}`,
        ],
      },
      {
        partId: "b",
        prompt: "Determine the viscous drag force $F$ acting on the sphere once it reaches terminal velocity, in millinewtons.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "dragAtTerminalMN",
        expectedAnswer: fmt3(dragMN, "mN"),
        workingSteps: [
          `W = V ρ_s g = ${fmt3(numVal(q, "weightMN"), "mN")}`,
          `At terminal velocity F = W − U = ${fmt3(dragMN, "mN")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Using Stokes' law $F = 6\\pi\\eta r v$, calculate the terminal velocity $v$ of the sphere.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "terminalSpeedMs",
        expectedAnswer: fmt3(vt, "m s⁻¹"),
        workingSteps: [`v = F / (6πηr) = ${fmt3(numVal(q, "dragAtTerminalN"))} / (6π × ${cfg.eta} × ${fmt3(cfg.rMm)} × 10⁻³) = ${fmt3(vt, "m s⁻¹")}`],
      },
      {
        partId: "d",
        prompt: "State and explain how warming the liquid affects both its viscosity and the sphere's terminal velocity.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "temperatureLiquidViscosityAnchor",
        expectedAnswer: `Warming changes flow because ${anchorTemp}.`,
        workingSteps: [`${anchorTemp}.`],
      },
    ];

    const markScheme: MarkSchemePoint[] = [
      { code: "M1", criterion: "Calculates sphere volume V = (4/3)πr³ with r in metres.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains upthrust U = ${fmt3(uMN, "mN")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Computes weight W and applies equilibrium F = W − U.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains terminal drag F = ${fmt3(dragMN, "mN")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Rearranges Stokes' law v = F / (6πηr).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains terminal speed v = ${fmt3(vt, "m s⁻¹")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States higher temperature lowers liquid viscosity due to reduced intermolecular cohesion.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Concludes terminal velocity increases (${anchorTemp}).`, marks: 1, partId: "d" },
    ];

    return {
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${cfg.slug}`,
      conceptId: "stokes-law-viscosity-flow",
      templateArchetype: "al-xb-stokes-viscosity-flow",
      seed: baseSeed + idx,
      syllabi: xbTags("3.4.2-Y12"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: "mechanics",
      scenarioSpec: spec,
      hiddenQuantities: [
        "upthrustN",
        "upthrustMN",
        "dragAtTerminalN",
        "dragAtTerminalMN",
        "terminalSpeedMs",
        "terminalSpeedMmS",
        "temperatureLiquidViscosityAnchor",
      ],
      requiredGivens: [
        { name: "radiusMm", value: cfg.rMm, unit: "mm", source: "either" },
        { name: "sphereDensityKgM3", value: cfg.rhoS, unit: "kg m⁻³", source: "either" },
        { name: "fluidDensityKgM3", value: cfg.rhoF, unit: "kg m⁻³", source: "either" },
        { name: "viscosityPaS", value: cfg.eta, unit: "Pa s", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess falling-sphere upthrust, terminal Stokes drag, terminal speed, and temperature viscosity dependence",
        subpartStrategy: [
          "Compute Archimedes upthrust on sphere",
          "Find terminal viscous drag from force balance",
          "Evaluate terminal velocity via Stokes drag equation",
          "Explain effect of temperature on liquid viscosity",
        ],
      },
      stem: cfg.context,
      parts,
      workedSolution: `(a) U = ${fmt3(uMN, "mN")}. (b) F = ${fmt3(dragMN, "mN")}. (c) v = ${fmt3(vt, "m s⁻¹")}. (d) ${anchorTemp}.`,
      markScheme,
      totalMarks: 8,
      generatorModel: model,
    };
  });
}

function buildMomentum2dStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const configs = [
    {
      slug: "m2d-st-1",
      m1: 0.4,
      m2: 0.5,
      u1: 7.5,
      v1: 4.0,
      th1: 35,
      context:
        "On a frictionless horizontal air table, puck A (mass 0.400 kg) approaches stationary puck B (mass 0.500 kg) along $+x$ at 7.50 m s⁻¹. After colliding obliquely, puck A moves at 4.00 m s⁻¹ at 35.0° above the $+x$ axis.",
    },
    {
      slug: "m2d-st-2",
      m1: 0.25,
      m2: 0.25,
      u1: 8.0,
      v1: 4.0,
      th1: 60,
      context:
        "Two identical 0.250 kg air-table discs undergo a glancing impact. Disc A travels along $+x$ at 8.00 m s⁻¹, strikes stationary disc B, and departs at 4.00 m s⁻¹ at 60.0° above the $+x$ axis.",
    },
  ];

  return configs.map((cfg, idx) => {
    const spec: Record<string, unknown> = {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: cfg.m1,
      mass2Kg: cfg.m2,
      initialSpeed1Ms: cfg.u1,
      finalSpeed1Ms: cfg.v1,
      scatterAngle1Deg: cfg.th1,
    };
    const q = solveKind("al-xb-2d-momentum-p2-over-2m", spec);
    const p2 = numVal(q, "p2AfterKgMs");
    const th2 = numVal(q, "recoilAngle2Deg");
    const ekAfter = numVal(q, "kineticAfterTotalJ");
    const colClass = strVal(q, "collisionClass");

    const parts: StructuredQuestionPart[] = [
      {
        partId: "a",
        prompt: "Resolve linear momentum along the $x$ and $y$ axes to calculate the magnitude $p_2$ of puck B's momentum after impact.",
        marks: 3,
        targetMode: "quantitative",
        targetQuantityKey: "p2AfterKgMs",
        expectedAnswer: fmt3(p2, "kg m s⁻¹"),
        workingSteps: [
          `p₀ = ${fmt3(numVal(q, "initialMomentumKgMs"), "kg m s⁻¹")}; p₁ₓ = ${fmt3(numVal(q, "p1xKgMs"), "kg m s⁻¹")}; p₁ᵧ = ${fmt3(numVal(q, "p1yKgMs"), "kg m s⁻¹")}`,
          `p₂ₓ = p₀ − p₁ₓ = ${fmt3(numVal(q, "p2xKgMs"), "kg m s⁻¹")}, |p₂ᵧ| = p₁ᵧ = ${fmt3(numVal(q, "p2yMagKgMs"), "kg m s⁻¹")}`,
          `p₂ = √(p₂ₓ² + p₂ᵧ²) = ${fmt3(p2, "kg m s⁻¹")}`,
        ],
      },
      {
        partId: "b",
        prompt: "Calculate the recoil angle $\\theta_2$ of puck B below the $+x$ axis.",
        marks: 1,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "recoilAngle2Deg",
        expectedAnswer: fmt3(th2, "°"),
        workingSteps: [
          `θ₂ = arctan(|p₂ᵧ| / p₂ₓ) = ${fmt3(th2, "°")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Using $E_k = p^2/(2m)$, calculate the total kinetic energy of both pucks immediately after the collision.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "kineticAfterTotalJ",
        expectedAnswer: fmt3(ekAfter, "J"),
        workingSteps: [
          `E_k1 = p₁² / (2m₁) = ${fmt3(numVal(q, "kineticAfter1J"), "J")}`,
          `E_k2 = p₂² / (2m₂) = ${fmt3(numVal(q, "kineticAfter2J"), "J")}; E_k,total = ${fmt3(ekAfter, "J")}`,
        ],
      },
      {
        partId: "d",
        prompt: "Compare your answer to part (c) with the initial kinetic energy to classify the collision as elastic or inelastic.",
        marks: 1,
        dependsOnPartIds: ["c"],
        targetMode: "qualitative",
        targetQuantityKey: "collisionClass",
        expectedAnswer: `Comparing with initial kinetic energy ${fmt3(numVal(q, "kineticBeforeJ"), "J")} shows this is an ${colClass}.`,
        workingSteps: [
          `E_k,before = ${fmt3(numVal(q, "kineticBeforeJ"), "J")} vs E_k,after = ${fmt3(ekAfter, "J")} ⇒ ${colClass}.`,
        ],
      },
    ];

    const markScheme: MarkSchemePoint[] = [
      { code: "M1", criterion: "Computes p₀, p₁ₓ = m₁v₁cosθ₁, and p₁ᵧ = m₁v₁sinθ₁.", marks: 1, partId: "a" },
      { code: "M2", criterion: "Applies x and y momentum conservation to find p₂ₓ and p₂ᵧ.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Combines components via Pythagoras to obtain p₂ = ${fmt3(p2, "kg m s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Calculates recoil angle θ₂ = ${fmt3(th2, "°")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies E_k = p²/(2m) to both pucks after impact.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Sums kinetic energies to obtain ${fmt3(ekAfter, "J")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: `Compares against initial E_k = ${fmt3(numVal(q, "kineticBeforeJ"), "J")} and classifies as ${colClass}.`, marks: 1, partId: "d" },
    ];

    return {
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${cfg.slug}`,
      conceptId: "two-dimensional-momentum-energy",
      templateArchetype: "al-xb-2d-momentum-p2-over-2m",
      seed: baseSeed + idx,
      syllabi: xbTags("3.4.1-Y13"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: "mechanics",
      scenarioSpec: spec,
      hiddenQuantities: [
        "p2AfterKgMs",
        "p2xKgMs",
        "p2yMagKgMs",
        "recoilAngle2Deg",
        "kineticAfterTotalJ",
        "kineticLossJ",
        "collisionClass",
      ],
      requiredGivens: [
        { name: "mass1Kg", value: cfg.m1, unit: "kg", source: "either" },
        { name: "mass2Kg", value: cfg.m2, unit: "kg", source: "either" },
        { name: "initialSpeed1Ms", value: cfg.u1, unit: "m s⁻¹", source: "either" },
        { name: "finalSpeed1Ms", value: cfg.v1, unit: "m s⁻¹", source: "either" },
        { name: "scatterAngle1Deg", value: cfg.th1, unit: "°", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess orthogonal momentum resolution, recoil angle, p-squared energy calculation, and collision elasticity test",
        subpartStrategy: [
          "Resolve two-dimensional momentum components to find recoil momentum",
          "Determine recoil angle below incident axis",
          "Evaluate final kinetic energy via momentum squared over twice mass",
          "Classify collision elasticity against initial kinetic energy",
        ],
      },
      stem: cfg.context,
      parts,
      workedSolution: `(a) p₂ = ${fmt3(p2, "kg m s⁻¹")}. (b) θ₂ = ${fmt3(th2, "°")}. (c) E_k,after = ${fmt3(ekAfter, "J")}. (d) ${colClass}.`,
      markScheme,
      totalMarks: 7,
      generatorModel: model,
    };
  });
}

function buildLinacBubbleStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  // 1 linac structured + 1 bubble-chamber structured
  const linacSpec: Record<string, unknown> = {
    kind: "al-xb-linac-bubble-chamber",
    viewMode: "linac",
    particleType: "proton",
    rfFreqMHz: 32,
    gapVoltageKV: 60,
    tubeNumberN: 5,
  };
  const qL = solveKind("al-xb-linac-bubble-chamber", linacSpec);
  const ekKeV = numVal(qL, "kineticEnergyKeV");
  const speedL = numVal(qL, "particleSpeedMs");
  const lenCm = numVal(qL, "tubeLengthCm");
  const anchorLinac = strVal(qL, "linacDriftTubeAnchor");

  const linacCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-lin-st-1`,
    conceptId: "linac-bubble-chamber-tracks",
    templateArchetype: "al-xb-linac-bubble-chamber",
    seed: baseSeed,
    syllabi: xbTags("3.7.5-Y13"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "em-induction",
    scenarioSpec: linacSpec,
    hiddenQuantities: [
      "kineticEnergyKeV",
      "kineticEnergyJ",
      "particleSpeedMs",
      "tubeLengthM",
      "tubeLengthCm",
      "linacDriftTubeAnchor",
    ],
    requiredGivens: [
      { name: "rfFreqMHz", value: 32, unit: "MHz", source: "either" },
      { name: "gapVoltageKV", value: 60, unit: "kV", source: "either" },
      { name: "tubeNumberN", value: 5, source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess proton linac kinetic energy, speed, drift tube length, and alternating RF timing physics",
      subpartStrategy: [
        "Compute proton kinetic energy after accelerating gaps",
        "Calculate non-relativistic proton speed",
        "Determine drift tube length from half RF period",
        "Explain why drift tubes lengthen along the linac",
      ],
    },
    stem: "A radio-frequency linear accelerator operating at 32.0 MHz accelerates protons from rest across successive 60.0 kV gaps ($m_p = 1.673 \\times 10^{-27}\\text{ kg}$, $e = 1.60 \\times 10^{-19}\\text{ C}$). Consider a proton entering the 5th drift tube.",
    parts: [
      {
        partId: "a",
        prompt: "State the kinetic energy of the proton in kiloelectronvolts after crossing 5 accelerating gaps.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "kineticEnergyKeV",
        expectedAnswer: fmt3(ekKeV, "keV"),
        workingSteps: [`E_k = n e V = 5 × 60.0 keV = ${fmt3(ekKeV, "keV")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the non-relativistic speed $v_5$ of the proton inside the 5th drift tube.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "particleSpeedMs",
        expectedAnswer: fmt3(speedL, "m s⁻¹"),
        workingSteps: [
          `E_k = ${fmt3(numVal(qL, "kineticEnergyJ"), "J")}`,
          `v₅ = √(2E_k / m_p) = ${fmt3(speedL, "m s⁻¹")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Calculate the required length $L_5$ of the 5th drift tube in centimetres.",
        marks: 2,
        dependsOnPartIds: ["b"],
        targetMode: "quantitative",
        targetQuantityKey: "tubeLengthCm",
        expectedAnswer: fmt3(lenCm, "cm"),
        workingSteps: [
          `t = T/2 = 1 / (2 × 32.0 × 10⁶) = ${fmt3(numVal(qL, "halfPeriodNs"), "ns")}`,
          `L₅ = v₅ t = ${fmt3(numVal(qL, "tubeLengthM"), "m")} = ${fmt3(lenCm, "cm")}`,
        ],
      },
      {
        partId: "d",
        prompt: "Explain why successive drift tubes in a fixed-frequency linac must increase in length.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "linacDriftTubeAnchor",
        expectedAnswer: `Successive tubes lengthen because ${anchorLinac}.`,
        workingSteps: [`${anchorLinac}.`],
      },
    ],
    workedSolution: `(a) E_k = ${fmt3(ekKeV, "keV")}. (b) v₅ = ${fmt3(speedL, "m s⁻¹")}. (c) L₅ = ${fmt3(lenCm, "cm")}. (d) ${anchorLinac}.`,
    markScheme: [
      { code: "A1", criterion: `Calculates E_k = 5 × 60.0 = ${fmt3(ekKeV, "keV")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Converts keV to joules and applies v = √(2E_k/m_p).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains speed v₅ = ${fmt3(speedL, "m s⁻¹")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies L = v / (2f) using half an RF period.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains drift-tube length L₅ = ${fmt3(lenCm, "cm")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States RF supply has fixed frequency so polarity flips every T/2.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Links higher speed √n to proportionally longer tube length (${anchorLinac}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  const bubbleSpec: Record<string, unknown> = {
    kind: "al-xb-linac-bubble-chamber",
    viewMode: "bubble-chamber",
    particleType: "electron",
    magneticFieldT: 0.24,
    trackRadiusCm: 6.5,
  };
  const qB = solveKind("al-xb-linac-bubble-chamber", bubbleSpec);
  const pKgMs = numVal(qB, "momentumKgMs");
  const pMev = numVal(qB, "momentumMeVPerC");
  const rDoubleB = numVal(qB, "doubledBRadiusCm");
  const anchorSpiral = strVal(qB, "bubbleChamberSpiralAnchor");
  const anchorPair = strVal(qB, "pairCreationTrackAnchor");

  const bubbleCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-lin-st-2`,
    conceptId: "linac-bubble-chamber-tracks",
    templateArchetype: "al-xb-linac-bubble-chamber",
    seed: baseSeed + 1,
    syllabi: xbTags("3.7.5-Y13"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "em-induction",
    scenarioSpec: bubbleSpec,
    hiddenQuantities: [
      "momentumMeVPerC",
      "doubledBRadiusCm",
      "bubbleChamberSpiralAnchor",
      "pairCreationTrackAnchor",
    ],
    requiredGivens: [
      { name: "magneticFieldT", value: 0.24, unit: "T", source: "either" },
      { name: "trackRadiusCm", value: 6.5, unit: "cm", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess bubble-chamber pair-creation track momentum, magnetic field scaling, opposite curvature, and spiralling",
      subpartStrategy: [
        "Compute initial particle momentum from magnetic curvature radius",
        "Predict new radius if magnetic flux density is doubled",
        "Explain opposite curvature from invisible photon vertex",
        "Explain inward spiralling caused by ionisation energy loss",
      ],
    },
    stem: "Inside a liquid-hydrogen bubble chamber with a uniform 0.240 T magnetic field directed into the page, a high-energy gamma photon undergoes pair production. Each created particle ($|Q| = 1.60 \\times 10^{-19}\\text{ C}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$) begins along a track of curvature radius 6.50 cm.",
    parts: [
      {
        partId: "a",
        prompt: "Using $r = p/(BQ)$, calculate the initial momentum of the created electron in $\\text{MeV}/c$ (where $1\\text{ MeV}/c = 5.33 \\times 10^{-22}\\text{ kg m s}^{-1}$).",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "momentumMeVPerC",
        expectedAnswer: fmt3(pMev, "MeV/c"),
        workingSteps: [
          `p = B Q r = 0.240 × 1.60 × 10⁻¹⁹ × 0.0650 = ${fmt3(pKgMs, "kg m s⁻¹")}`,
          `p = pc / (1.60 × 10⁻¹³) = ${fmt3(pMev, "MeV/c")}`,
        ],
      },
      {
        partId: "b",
        prompt: "State the initial radius of curvature in centimetres if the same pair were produced in a magnetic field of twice the flux density (0.480 T).",
        marks: 1,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "doubledBRadiusCm",
        expectedAnswer: fmt3(rDoubleB, "cm"),
        workingSteps: [`Since r ∝ 1/B at fixed p, r' = 6.50 / 2 = ${fmt3(rDoubleB, "cm")}`],
      },
      {
        partId: "c",
        prompt: "Explain why no track enters the vertex and why the two emerging tracks curve in opposite directions with matched initial radii.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "pairCreationTrackAnchor",
        expectedAnswer: `The track geometry occurs because ${anchorPair}.`,
        workingSteps: [`${anchorPair}.`],
      },
      {
        partId: "d",
        prompt: "Explain why both tracks spiral tightly inwards instead of forming closed circles.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "bubbleChamberSpiralAnchor",
        expectedAnswer: `The tracks spiral inwards because ${anchorSpiral}.`,
        workingSteps: [`${anchorSpiral}.`],
      },
    ],
    workedSolution: `(a) p = ${fmt3(pKgMs, "kg m s⁻¹")} = ${fmt3(pMev, "MeV/c")}. (b) r' = ${fmt3(rDoubleB, "cm")}. (c) ${anchorPair}. (d) ${anchorSpiral}.`,
    markScheme: [
      { code: "M1", criterion: "Converts 6.50 cm to 0.0650 m and applies p = BQr.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains p = ${fmt3(pMev, "MeV/c")} (${fmt3(pKgMs, "kg m s⁻¹")}).`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Halves radius to ${fmt3(rDoubleB, "cm")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "Explains uncharged gamma photon produces no ionisation track.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links opposite charges of e⁻/e⁺ to opposite deflections (${anchorPair}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States particles lose energy and momentum by ionising liquid hydrogen.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Links falling p in r = p/(BQ) to shrinking radius (${anchorSpiral}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  return [linacCand, bubbleCand];
}

function buildSphericalCapStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const configs = [
    {
      slug: "sph-st-1",
      r1: 16.0,
      v1: 25.0,
      r2: 8.0,
      context:
        "An isolated conducting sphere of radius 16.0 cm is charged to 25.0 kV ($\\varepsilon_0 = 8.85 \\times 10^{-12}\\text{ F m}^{-1}$). It is later connected via switch S and a long thin wire to an initially uncharged metal sphere of radius 8.00 cm.",
    },
    {
      slug: "sph-st-2",
      r1: 22.0,
      v1: 36.0,
      r2: 14.0,
      context:
        "A smooth Van de Graaff dome of radius 22.0 cm stands at 36.0 kV ($\\varepsilon_0 = 8.85 \\times 10^{-12}\\text{ F m}^{-1}$) before being linked by a thin conducting lead to a distant uncharged sphere of radius 14.0 cm.",
    },
  ];

  return configs.map((cfg, idx) => {
    const spec: Record<string, unknown> = {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: cfg.r1,
      potential1KV: cfg.v1,
      radius2Cm: cfg.r2,
      showSharing: true,
    };
    const q = solveKind("al-xb-spherical-capacitor", spec);
    const c1PF = numVal(q, "capacitance1PF");
    const e1mJ = numVal(q, "energy1mJ");
    const vfKV = numVal(q, "sharedPotentialKV");
    const anchorLoss = strVal(q, "energyLossOnSharingAnchor");

    const parts: StructuredQuestionPart[] = [
      {
        partId: "a",
        prompt: "Using $C = 4\\pi\\varepsilon_0 R$, calculate the capacitance $C_1$ of sphere 1 in picofarads.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "capacitance1PF",
        expectedAnswer: fmt3(c1PF, "pF"),
        workingSteps: [`C₁ = 4π × ${fmt3(ALEVEL_EPSILON_0)} × ${fmt3(cfg.r1 / 100)} = ${fmt3(c1PF, "pF")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the electrostatic energy stored on sphere 1 before closing switch S, in millijoules.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "energy1mJ",
        expectedAnswer: fmt3(e1mJ, "mJ"),
        workingSteps: [`E₁ = ½ C₁ V₁² = ${fmt3(e1mJ, "mJ")}`],
      },
      {
        partId: "c",
        prompt: "Switch S is closed so the two spheres share charge until equilibrium. Calculate their final common potential in kilovolts.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "sharedPotentialKV",
        expectedAnswer: fmt3(vfKV, "kV"),
        workingSteps: [`V_f = V₁ R₁ / (R₁ + R₂) = ${cfg.v1} × ${cfg.r1} / (${cfg.r1} + ${cfg.r2}) = ${fmt3(vfKV, "kV")}`],
      },
      {
        partId: "d",
        prompt: "Explain why the total electrostatic energy stored on both spheres after closing S is less than your answer to part (b).",
        marks: 2,
        dependsOnPartIds: ["b", "c"],
        targetMode: "qualitative",
        targetQuantityKey: "energyLossOnSharingAnchor",
        expectedAnswer: `Energy is not retained electrostatically because ${anchorLoss}.`,
        workingSteps: [`${anchorLoss}.`],
      },
    ];

    const markScheme: MarkSchemePoint[] = [
      { code: "M1", criterion: "Converts radius to metres and applies C = 4πε₀R.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains C₁ = ${fmt3(c1PF, "pF")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies E = ½CV² (or Q²/(8πε₀R)).", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains E₁ = ${fmt3(e1mJ, "mJ")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies charge conservation Q = (C₁ + C₂)V_f with C ∝ R.", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains common potential V_f = ${fmt3(vfKV, "kV")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Notes total capacitance increases at fixed Q so E = Q²/(2C) drops.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Explains transfer to heat in wire and EM radiation (${anchorLoss}).`, marks: 1, partId: "d" },
    ];

    return {
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${cfg.slug}`,
      conceptId: "isolated-spherical-capacitor",
      templateArchetype: "al-xb-spherical-capacitor",
      seed: baseSeed + idx,
      syllabi: xbTags("3.7.4-Y13"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: "fields",
      scenarioSpec: spec,
      hiddenQuantities: [
        "capacitance1PF",
        "energy1mJ",
        "sharedPotentialKV",
        "finalTotalEnergyMJ",
        "energyDissipatedMJ",
        "energyLossOnSharingAnchor",
      ],
      requiredGivens: [
        { name: "radius1Cm", value: cfg.r1, unit: "cm", source: "either" },
        { name: "potential1KV", value: cfg.v1, unit: "kV", source: "either" },
        { name: "radius2Cm", value: cfg.r2, unit: "cm", source: "either" },
      ],
      questionPlan: {
        targetSummary: "Assess spherical capacitance, stored energy, charge-sharing potential, and energy dissipation",
        subpartStrategy: [
          "Compute isolated sphere capacitance in picofarads",
          "Evaluate stored electrostatic energy",
          "Determine common final potential after charge sharing",
          "Account for dissipated electrostatic energy during redistribution",
        ],
      },
      stem: cfg.context,
      parts,
      workedSolution: `(a) C₁ = ${fmt3(c1PF, "pF")}. (b) E₁ = ${fmt3(e1mJ, "mJ")}. (c) V_f = ${fmt3(vfKV, "kV")}. (d) ${anchorLoss}.`,
      markScheme,
      totalMarks: 8,
      generatorModel: model,
    };
  });
}

function buildLedPlanckStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const configs = [
    {
      slug: "led-st-1",
      waves: [640, 590, 525, 470],
      h34: 6.52,
      idx: 0,
      context:
        "A student determines the Planck constant $h$ using four LEDs of known wavelengths in a potential-divider circuit ($e = 1.60 \\times 10^{-19}\\text{ C}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$). The best-fit graph of threshold voltage $V_0$ against $1/\\lambda$ has gradient $1.223 \\times 10^{-6}\\text{ V m}$, and the red LED has wavelength 640 nm.",
    },
    {
      slug: "led-st-2",
      waves: [650, 585, 530, 460],
      h34: 6.76,
      idx: 3,
      context:
        "During an optical quantum practical ($e = 1.60 \\times 10^{-19}\\text{ C}$, $c = 3.00 \\times 10^8\\text{ m s}^{-1}$), a group plots LED turn-on voltage $V_0$ against $1/\\lambda$ and finds a straight line through the origin of gradient $1.268 \\times 10^{-6}\\text{ V m}$. The blue LED has wavelength 460 nm.",
    },
  ];

  return configs.map((cfg, idx) => {
    const spec: Record<string, unknown> = {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: cfg.waves,
      measuredPlanckE34: cfg.h34,
      probeIndex: cfg.idx,
    };
    const q = solveKind("al-xb-led-planck-constant", spec);
    const hJs = numVal(q, "planckHJs");
    const h34 = numVal(q, "planckH34");
    const v0 = numVal(q, "probeThresholdV");
    const grad = numVal(q, "gradientVM");
    const anchorDark = strVal(q, "darkTubeObservationAnchor");

    const parts: StructuredQuestionPart[] = [
      {
        partId: "a",
        prompt: "Using $eV_0 = hc/\\lambda$, determine the experimental Planck constant and state the numerical coefficient $A$ when written as $h = A \\times 10^{-34}\\text{ J s}$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "planckH34",
        expectedAnswer: `${fmt3(h34)} (so h = ${fmt3(hJs, "J s")})`,
        workingSteps: [
          `Gradient m = hc/e = ${fmt3(grad, "V m")}`,
          `h = e m / c = (1.60 × 10⁻¹⁹ × ${fmt3(grad)}) / (3.00 × 10⁸) = ${fmt3(hJs, "J s")} ⇒ A = ${fmt3(h34)}`,
        ],
      },
      {
        partId: "b",
        prompt: `Using the best-fit line gradient, calculate the threshold voltage $V_0$ predicted for the ${cfg.waves[cfg.idx]} nm LED.`,
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "probeThresholdV",
        expectedAnswer: fmt3(v0, "V"),
        workingSteps: [
          `1/λ = 1 / (${cfg.waves[cfg.idx]} × 10⁻⁹) = ${fmt3(numVal(q, "probeInvLambdaPerM"), "m⁻¹")}`,
          `V₀ = gradient × (1/λ) = ${fmt3(v0, "V")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Explain why viewing each LED through an opaque dark tube improves the accuracy of the measured value of $h$.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "darkTubeObservationAnchor",
        expectedAnswer: `The tube improves accuracy because ${anchorDark}.`,
        workingSteps: [`${anchorDark}.`],
      },
    ];

    const markScheme: MarkSchemePoint[] = [
      { code: "M1", criterion: "Identifies gradient = hc/e and rearranges h = e × gradient / c.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains A = ${fmt3(h34)} (h = ${fmt3(hJs, "J s")}).`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Converts wavelength from nm to m and evaluates V₀ = gradient / λ.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains threshold voltage V₀ = ${fmt3(v0, "V")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States ambient room light masks faint initial emission causing overestimation of V₀.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links dark tube to reduced systematic error (${anchorDark}).`, marks: 1, partId: "c" },
    ];

    return {
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${cfg.slug}`,
      conceptId: "led-planck-constant-pag",
      templateArchetype: "al-xb-led-planck-constant",
      seed: baseSeed + idx,
      syllabi: xbTags("3.2.2-Y12"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: "quantum-nuclear",
      scenarioSpec: spec,
      hiddenQuantities: [
        "planckH34",
        "probeThresholdV",
        "probePhotonEnergyEV",
        "darkTubeObservationAnchor",
      ],
      requiredGivens: [
        { name: "gradientVM", value: grad, unit: "V m", source: "stem" },
        { name: "probeWavelengthNm", value: cfg.waves[cfg.idx], unit: "nm", source: "stem" },
      ],
      questionPlan: {
        targetSummary: "Assess graphical determination of Planck constant from LED threshold voltages and optical shielding error control",
        subpartStrategy: [
          "Compute experimental Planck constant from linear graph gradient",
          "Evaluate threshold voltage for a specified LED wavelength",
          "Explain reduction of ambient-light systematic error using a dark viewing tube",
        ],
      },
      stem: cfg.context,
      parts,
      workedSolution: `(a) A = ${fmt3(h34)}, giving h = ${fmt3(hJs, "J s")} (accepted ${fmt3(ALEVEL_PLANCK_H, "J s")}). (b) V₀ = ${fmt3(v0, "V")}. (c) ${anchorDark}.`,
      markScheme,
      totalMarks: 6,
      generatorModel: model,
    };
  });
}

function buildStoppingSpringsStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  // 1 stopping-distance structured + 1 springs-combo structured
  const stopSpec: Record<string, unknown> = {
    kind: "al-xb-stopping-distance-springs",
    mode: "stopping-distance",
    speedMs: 24,
    reactionTimeS: 0.75,
    decelerationMs2: 6.0,
    vehicleMassKg: 1500,
  };
  const qS = solveKind("al-xb-stopping-distance-springs", stopSpec);
  const dThink = numVal(qS, "thinkingDistM");
  const dBrake = numVal(qS, "brakingDistM");
  const dStop = numVal(qS, "stoppingDistM");
  const fBrake = numVal(qS, "brakingForceN");
  const anchorWork = strVal(qS, "workEnergyBrakingAnchor");

  const stopCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-stp-st-1`,
    conceptId: "vehicle-stopping-distance",
    templateArchetype: "al-xb-stopping-distance-springs",
    seed: baseSeed,
    syllabi: xbTags("3.4.1-Y12"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: stopSpec,
    hiddenQuantities: [
      "thinkingDistM",
      "brakingDistM",
      "stoppingDistM",
      "brakingForceN",
      "workEnergyBrakingAnchor",
    ],
    requiredGivens: [
      { name: "speedMs", value: 24, unit: "m s⁻¹", source: "either" },
      { name: "reactionTimeS", value: 0.75, unit: "s", source: "either" },
      { name: "decelerationMs2", value: 6.0, unit: "m s⁻²", source: "either" },
      { name: "vehicleMassKg", value: 1500, unit: "kg", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess vehicle thinking distance, total stopping distance, braking force, and work-energy speed scaling",
      subpartStrategy: [
        "Compute thinking distance during reaction time",
        "Calculate total stopping distance summing thinking and braking terms",
        "Determine average braking force from vehicle mass and deceleration",
        "Explain quadratic speed scaling of braking distance via work-energy theorem",
      ],
    },
    stem: "A 1500 kg family estate car travels at 24.0 m s⁻¹ along a level highway. Seeing a hazard ahead, the driver reacts in 0.750 s and brakes uniformly at 6.00 m s⁻² to a complete halt.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the thinking distance $d_{\\text{think}}$ travelled before the brakes engage.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "thinkingDistM",
        expectedAnswer: fmt3(dThink, "m"),
        workingSteps: [`d_think = v t_r = 24.0 × 0.750 = ${fmt3(dThink, "m")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the total stopping distance $d_{\\text{stop}} = vt_r + v^2/(2a)$ of the car.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "stoppingDistM",
        expectedAnswer: fmt3(dStop, "m"),
        workingSteps: [
          `d_brake = 24.0² / (2 × 6.00) = ${fmt3(dBrake, "m")}`,
          `d_stop = ${fmt3(dThink)} + ${fmt3(dBrake)} = ${fmt3(dStop, "m")}`,
        ],
      },
      {
        partId: "c",
        prompt: "Calculate the resultant braking force $F_b$ acting on the car during deceleration.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "brakingForceN",
        expectedAnswer: fmt3(fBrake, "N"),
        workingSteps: [`F_b = m a = 1500 × 6.00 = ${fmt3(fBrake, "N")}`],
      },
      {
        partId: "d",
        prompt: "Using the work-energy theorem, explain why braking distance is proportional to $v^2$ for a constant braking force.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "workEnergyBrakingAnchor",
        expectedAnswer: `Braking distance scales as speed squared because ${anchorWork}.`,
        workingSteps: [`${anchorWork}.`],
      },
    ],
    workedSolution: `(a) d_think = ${fmt3(dThink, "m")}. (b) d_stop = ${fmt3(dStop, "m")}. (c) F_b = ${fmt3(fBrake, "N")}. (d) ${anchorWork}.`,
    markScheme: [
      { code: "A1", criterion: `Calculates thinking distance ${fmt3(dThink, "m")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: `Computes braking distance v²/(2a) = ${fmt3(dBrake, "m")}.`, marks: 1, partId: "b" },
      { code: "A1", criterion: `Sums to total stopping distance ${fmt3(dStop, "m")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Applies F = ma (or F d_brake = ½mv²).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains braking force ${fmt3(fBrake, "N")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Equates work done by braking force F d_brake to kinetic energy ½mv².", marks: 1, partId: "d" },
      { code: "B2", criterion: `Deduces d_brake = mv²/(2F) ∝ v² (${anchorWork}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  const sprSpec: Record<string, unknown> = {
    kind: "al-xb-stopping-distance-springs",
    mode: "springs-combo",
    k1Nm: 45,
    k2Nm: 90,
    loadN: 18,
  };
  const qSp = solveKind("al-xb-stopping-distance-springs", sprSpec);
  const kSer = numVal(qSp, "kSeriesNm");
  const kPar = numVal(qSp, "kParallelNm");
  const eSer = numVal(qSp, "energySeriesJ");
  const anchorPar = strVal(qSp, "parallelDerivationAnchor");

  const sprCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-spr-st-2`,
    conceptId: "springs-series-parallel",
    templateArchetype: "al-xb-stopping-distance-springs",
    seed: baseSeed + 1,
    syllabi: xbTags("3.4.2-Y12"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "mechanics",
    scenarioSpec: sprSpec,
    hiddenQuantities: [
      "kSeriesNm",
      "kParallelNm",
      "extSeriesM",
      "extSeriesMm",
      "energySeriesJ",
      "parallelDerivationAnchor",
    ],
    requiredGivens: [
      { name: "k1Nm", value: 45, unit: "N m⁻¹", source: "either" },
      { name: "k2Nm", value: 90, unit: "N m⁻¹", source: "either" },
      { name: "loadN", value: 18, unit: "N", source: "either" },
    ],
    questionPlan: {
      targetSummary: "Assess series and parallel effective spring constants, series strain energy, and Hooke law derivation",
      subpartStrategy: [
        "Calculate effective spring constant in series",
        "Calculate effective spring constant in parallel",
        "Compute elastic strain energy stored in the series assembly",
        "Derive parallel spring stiffness from equal extension and additive forces",
      ],
    },
    stem: "Two light helical springs of constants $k_1 = 45.0\\text{ N m}^{-1}$ and $k_2 = 90.0\\text{ N m}^{-1}$ obey Hooke's law and are each tested supporting a 18.0 N weight, first in series and then in parallel.",
    parts: [
      {
        partId: "a",
        prompt: "Calculate the combined spring constant $k_s$ of the series arrangement using $1/k_s = 1/k_1 + 1/k_2$.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "kSeriesNm",
        expectedAnswer: fmt3(kSer, "N m⁻¹"),
        workingSteps: [`1/k_s = 1/45.0 + 1/90.0 = 3/90.0 ⇒ k_s = ${fmt3(kSer, "N m⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Calculate the combined spring constant $k_p$ of the parallel arrangement.",
        marks: 1,
        targetMode: "quantitative",
        targetQuantityKey: "kParallelNm",
        expectedAnswer: fmt3(kPar, "N m⁻¹"),
        workingSteps: [`k_p = 45.0 + 90.0 = ${fmt3(kPar, "N m⁻¹")}`],
      },
      {
        partId: "c",
        prompt: "Calculate the total elastic strain energy stored in the series combination under the 18.0 N load.",
        marks: 2,
        dependsOnPartIds: ["a"],
        targetMode: "quantitative",
        targetQuantityKey: "energySeriesJ",
        expectedAnswer: fmt3(eSer, "J"),
        workingSteps: [
          `x_s = F / k_s = 18.0 / ${fmt3(kSer)} = ${fmt3(numVal(qSp, "extSeriesM"), "m")}`,
          `E_s = ½ F x_s = ${fmt3(eSer, "J")}`,
        ],
      },
      {
        partId: "d",
        prompt: "Show from Hooke's law why two springs in parallel have effective stiffness $k_p = k_1 + k_2$.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "parallelDerivationAnchor",
        expectedAnswer: `The formula follows because ${anchorPar}.`,
        workingSteps: [`${anchorPar}.`],
      },
    ],
    workedSolution: `(a) k_s = ${fmt3(kSer, "N m⁻¹")}. (b) k_p = ${fmt3(kPar, "N m⁻¹")}. (c) E_s = ${fmt3(eSer, "J")}. (d) ${anchorPar}.`,
    markScheme: [
      { code: "M1", criterion: "Applies reciprocal sum 1/k_s = 1/k₁ + 1/k₂.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains k_s = ${fmt3(kSer, "N m⁻¹")}.`, marks: 1, partId: "a" },
      { code: "A1", criterion: `Adds k₁ + k₂ to obtain k_p = ${fmt3(kPar, "N m⁻¹")}.`, marks: 1, partId: "b" },
      { code: "M1", criterion: "Finds series extension x_s = F/k_s and applies E = ½Fx_s (or F²/(2k_s)).", marks: 1, partId: "c" },
      { code: "A1", criterion: `Obtains stored energy E_s = ${fmt3(eSer, "J")}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States parallel springs undergo the same extension x and share total load F = F₁ + F₂.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Substitutes F₁ = k₁x, F₂ = k₂x to obtain k_p = k₁ + k₂ (${anchorPar}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  return [stopCand, sprCand];
}

function buildKeplerXrayStructured(
  baseSeed: number,
  model: string,
): CandidateQuestionInput[] {
  // 1 kepler-cosmo structured + 1 xray-mechanisms structured
  const kepSpec: Record<string, unknown> = {
    kind: "al-xb-kepler-xray-mechanisms",
    mode: "kepler-cosmo",
    semiMajorAu: 3.2,
    eccentricity: 0.375,
    perihelionSpeedKmS: 44.0,
  };
  const qK = solveKind("al-xb-kepler-xray-mechanisms", kepSpec);
  const v2 = numVal(qK, "aphelionSpeedKmS");
  const periodYr = numVal(qK, "periodYears");
  const anchorK2 = strVal(qK, "keplerSecondLawAnchor");
  const anchorCosmo = strVal(qK, "cosmologicalPrincipleAnchor");

  const kepCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-kep-st-1`,
    conceptId: "kepler-laws-cosmological-principle",
    templateArchetype: "al-xb-kepler-xray-mechanisms",
    seed: baseSeed,
    syllabi: xbTags("3.7.2-Y13"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "standard",
    domain: "grav-astro",
    scenarioSpec: kepSpec,
    hiddenQuantities: [
      "aphelionSpeedKmS",
      "periodYears",
      "keplerSecondLawAnchor",
      "cosmologicalPrincipleAnchor",
    ],
    requiredGivens: [
      { name: "perihelionAu", value: 2.0, unit: "AU", source: "either" },
      { name: "aphelionAu", value: 4.4, unit: "AU", source: "either" },
      { name: "perihelionSpeedKmS", value: 44.0, unit: "km s⁻¹", source: "either" },
      { name: "semiMajorAu", value: 3.2, unit: "AU", source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess Kepler equal-area aphelion speed, orbital period, second-law statement, and Cosmological Principle",
      subpartStrategy: [
        "Compute aphelion speed using angular-momentum relation",
        "Compute solar orbital period from semi-major axis",
        "State Kepler second law of planetary motion",
        "State the two spatial assumptions of the Cosmological Principle",
      ],
    },
    stem: "A minor planet orbits the Sun with semi-major axis $a = 3.20\\text{ AU}$, perihelion distance $r_1 = 2.00\\text{ AU}$, aphelion distance $r_2 = 4.40\\text{ AU}$, and perihelion speed $v_1 = 44.0\\text{ km s}^{-1}$.",
    parts: [
      {
        partId: "a",
        prompt: "Using $r_1 v_1 = r_2 v_2$, calculate the minor planet's orbital speed $v_2$ at aphelion.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "aphelionSpeedKmS",
        expectedAnswer: fmt3(v2, "km s⁻¹"),
        workingSteps: [`v₂ = 44.0 × (2.00 / 4.40) = ${fmt3(v2, "km s⁻¹")}`],
      },
      {
        partId: "b",
        prompt: "Using Kepler's third law in solar units ($T^2 = a^3$, where $T$ is in years and $a$ is in AU), calculate its orbital period in years.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "periodYears",
        expectedAnswer: fmt3(periodYr, "yr"),
        workingSteps: [`T = a^(3/2) = (3.20)^(3/2) = ${fmt3(periodYr, "yr")}`],
      },
      {
        partId: "c",
        prompt: "State Kepler's second law of planetary motion.",
        marks: 1,
        targetMode: "qualitative",
        targetQuantityKey: "keplerSecondLawAnchor",
        expectedAnswer: `Kepler's second law states that ${anchorK2}.`,
        workingSteps: [`${anchorK2}.`],
      },
      {
        partId: "d",
        prompt: "State what is meant by the Cosmological Principle in modern astrophysics.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "cosmologicalPrincipleAnchor",
        expectedAnswer: `The Cosmological Principle states that ${anchorCosmo}.`,
        workingSteps: [`${anchorCosmo}.`],
      },
    ],
    workedSolution: `(a) v₂ = ${fmt3(v2, "km s⁻¹")}. (b) T = ${fmt3(periodYr, "yr")}. (c) ${anchorK2}. (d) ${anchorCosmo}.`,
    markScheme: [
      { code: "M1", criterion: "Applies r₁v₁ = r₂v₂ from Kepler's second law.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains v₂ = ${fmt3(v2, "km s⁻¹")}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Applies T² = a³ with a = 3.20 AU.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains T = ${fmt3(periodYr, "yr")}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: `States ${anchorK2}.`, marks: 1, partId: "c" },
      { code: "B1", criterion: "Defines homogeneous (uniform average density on large scales).", marks: 1, partId: "d" },
      { code: "B2", criterion: `Defines isotropic (same in all directions) with universal laws (${anchorCosmo}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 7,
    generatorModel: model,
  };

  const xrSpec: Record<string, unknown> = {
    kind: "al-xb-kepler-xray-mechanisms",
    mode: "xray-mechanisms",
    photonEnergyKeV: 70,
    muCmInv: 0.42,
    thicknessCm: 3.5,
    atomicNumberHigh: 53,
    atomicNumberLow: 7,
  };
  const qX = solveKind("al-xb-kepler-xray-mechanisms", xrSpec);
  const transFrac = numVal(qX, "transmissionFraction");
  const zRatio = numVal(qX, "zCubedRatio");
  const anchorPE = strVal(qX, "photoelectricZ3Anchor");
  const anchorPair = strVal(qX, "pairProductionAnchor");

  const xrCand: CandidateQuestionInput = {
    id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-xry-st-2`,
    conceptId: "xray-attenuation-mechanisms",
    templateArchetype: "al-xb-kepler-xray-mechanisms",
    seed: baseSeed + 1,
    syllabi: xbTags("3.10-Y13"),
    format: "structured",
    questionStyle: "mixed-exam",
    difficulty: "higher",
    domain: "grav-astro",
    scenarioSpec: xrSpec,
    hiddenQuantities: [
      "transmissionFraction",
      "transmissionPct",
      "attenuatedPct",
      "zCubedRatio",
      "photoelectricZ3Anchor",
      "pairProductionAnchor",
      "pairThresholdMeV",
    ],
    requiredGivens: [
      { name: "muCmInv", value: 0.42, unit: "cm⁻¹", source: "either" },
      { name: "thicknessCm", value: 3.5, unit: "cm", source: "either" },
      { name: "atomicNumberHigh", value: 53, source: "stem" },
      { name: "atomicNumberLow", value: 7, source: "stem" },
    ],
    questionPlan: {
      targetSummary: "Assess X-ray exponential transmission, photoelectric atomic-number cubed contrast, and pair production threshold",
      subpartStrategy: [
        "Evaluate transmitted X-ray intensity fraction",
        "Compute cubic atomic-number ratio for iodine contrast medium",
        "Explain why diagnostic X-rays achieve strong bone-tissue contrast",
        "Explain pair production and its minimum photon energy threshold",
      ],
    },
    stem: "A monochromatic 70.0 keV diagnostic X-ray beam passes through a 3.50 cm layer of tissue infused with iodine contrast medium ($Z = 53$; effective attenuation coefficient $\\mu = 0.420\\text{ cm}^{-1}$; unstained soft tissue effective $Z = 7$).",
    parts: [
      {
        partId: "a",
        prompt: "Using $I = I_0 e^{-\\mu x}$, calculate the fraction $I / I_0$ of X-ray intensity transmitted through the 3.50 cm layer.",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "transmissionFraction",
        expectedAnswer: fmt3(transFrac),
        workingSteps: [`I / I₀ = exp(−0.420 × 3.50) = exp(−1.47) = ${fmt3(transFrac)}`],
      },
      {
        partId: "b",
        prompt: "Assuming photoelectric attenuation scales as $Z^3$, estimate the contrast ratio $(Z_{\\text{I}} / Z_{\\text{tissue}})^3$ between iodine ($Z = 53$) and soft tissue ($Z = 7$).",
        marks: 2,
        targetMode: "quantitative",
        targetQuantityKey: "zCubedRatio",
        expectedAnswer: fmt3(zRatio),
        workingSteps: [`(53 / 7)³ = (7.571)³ = ${fmt3(zRatio)}`],
      },
      {
        partId: "c",
        prompt: "Explain why photoelectric absorption is the preferred attenuation mechanism for diagnostic radiographs.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "photoelectricZ3Anchor",
        expectedAnswer: `Photoelectric absorption is ideal because ${anchorPE}.`,
        workingSteps: [`${anchorPE}.`],
      },
      {
        partId: "d",
        prompt: "Explain why pair production cannot occur at this diagnostic beam energy of 70.0 keV.",
        marks: 2,
        targetMode: "qualitative",
        targetQuantityKey: "pairProductionAnchor",
        expectedAnswer: `Pair production is forbidden at 70.0 keV because ${anchorPair}.`,
        workingSteps: [`${anchorPair}.`],
      },
    ],
    workedSolution: `(a) I/I₀ = ${fmt3(transFrac)}. (b) (53/7)³ = ${fmt3(zRatio)}. (c) ${anchorPE}. (d) ${anchorPair}.`,
    markScheme: [
      { code: "M1", criterion: "Applies I/I₀ = exp(−μx) with consistent cm units.", marks: 1, partId: "a" },
      { code: "A1", criterion: `Obtains transmitted fraction ${fmt3(transFrac)}.`, marks: 1, partId: "a" },
      { code: "M1", criterion: "Raises ratio 53/7 to the third power.", marks: 1, partId: "b" },
      { code: "A1", criterion: `Obtains ratio ${fmt3(zRatio)}.`, marks: 1, partId: "b" },
      { code: "B1", criterion: "States photon is completely absorbed with μ ∝ Z³.", marks: 1, partId: "c" },
      { code: "B2", criterion: `Links strong Z³ dependence to sharp contrast between bone/contrast media and soft tissue (${anchorPE}).`, marks: 1, partId: "c" },
      { code: "B1", criterion: "States pair production requires photon energy ≥ 2m_e c² = 1.02 MeV.", marks: 1, partId: "d" },
      { code: "B2", criterion: `Notes 70.0 keV is far below threshold (${anchorPair}).`, marks: 1, partId: "d" },
    ],
    totalMarks: 8,
    generatorModel: model,
  };

  return [kepCand, xrCand];
}

/* ========================================================================== */
/*  Public Generator Entry Point (96 Verified Candidates: 12 × 8 Plugins)     */
/* ========================================================================== */

export function generateAlevelCrossboardCandidates(
  options: GenerateAlevelCrossboardOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED;
  const generatorModel =
    options.generatorModel ?? ALEVEL_CROSSBOARD_DEFAULT_MODEL;

  const candidates: CandidateQuestionInput[] = [];
  let cursor = 1;

  // 1. Bank 1: 32 Pure Qualitative MCQs (4 per plugin × 8)
  for (const bp of QUAL_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchorText = strVal(solved, bp.targetQuantityKey);
    const rawCorrect = `${bp.correctPrefix ?? ""}${anchorText}`.trim();
    const correctText =
      rawCorrect.charAt(0).toUpperCase() + rawCorrect.slice(1) + (rawCorrect.endsWith(".") ? "" : ".");
    const optionsList = buildVerbalOptions(correctText, bp.distractors, seed);
    const hiddenList = [bp.targetQuantityKey, ...(bp.extraHidden ?? [])];

    candidates.push({
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-qual-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.kind,
      seed,
      syllabi: xbTags(bp.subtopic),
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
          "Reversing physical direction or scaling proportionality in conceptual reasoning",
          "Confusing neighbouring regimes or apparatus functions",
          "Applying a common cross-board examination misconception",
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

  // 2. Bank 2: 32 Quantitative Calculation MCQs (4 per plugin × 8)
  for (const bp of QUANT_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const truth = numVal(solved, bp.targetQuantityKey);
    const distractors = bp.buildDistractors(solved);
    const optionsList = buildNumericOptions(truth, bp.unit, distractors, seed);
    const { worked, markCriterion } = bp.buildWorked(solved);

    candidates.push({
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-quant-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.kind,
      seed,
      syllabi: xbTags(bp.subtopic),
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
          "Omitting a required numerical factor or trigonometric projection",
          "Failing to convert centimetre, millimetre, or megahertz prefixes into SI units",
          "Applying an inverted ratio or neighbouring regime equation",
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

  // 3. Bank 3: 16 Authentic 6-Mark LoR Structured Questions (2 per plugin × 8)
  const lorCodes = ["L1a", "L1b", "L2a", "L2b", "L3a", "L3b"] as const;
  for (const bp of LOR_BLUEPRINTS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchor = strVal(solved, bp.targetQuantityKey);
    const fullExpected = `${anchor.charAt(0).toUpperCase() + anchor.slice(1)}. ${bp.expectedAnswerSuffix}`;
    const hiddenList = [bp.targetQuantityKey, ...(bp.extraHidden ?? [])];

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
      id: `${ALEVEL_CROSSBOARD_ID_PREFIX}-${bp.slug}`,
      conceptId: bp.conceptId,
      templateArchetype: bp.kind,
      seed,
      syllabi: xbTags(bp.subtopic),
      format: "structured",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: hiddenList,
      requiredGivens: [],
      questionPlan: {
        targetSummary: `Assess extended level-of-response reasoning for ${bp.planTopicPhrase}`,
        subpartStrategy: [
          "Award level one marks for foundational physical principle and apparatus roles",
          "Award level two marks for linked causal mechanism and algebraic derivation",
          "Award level three marks for full synoptic precision and evaluation",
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

  // 4. Bank 4: 16 Multi-Part Mixed-Exam Structured Questions (2 per plugin × 8)
  const mixedGroups = [
    buildDopplerStructured(baseSeed + cursor, generatorModel),
    buildStokesStructured(baseSeed + cursor + 10, generatorModel),
    buildMomentum2dStructured(baseSeed + cursor + 20, generatorModel),
    buildLinacBubbleStructured(baseSeed + cursor + 30, generatorModel),
    buildSphericalCapStructured(baseSeed + cursor + 40, generatorModel),
    buildLedPlanckStructured(baseSeed + cursor + 50, generatorModel),
    buildStoppingSpringsStructured(baseSeed + cursor + 60, generatorModel),
    buildKeplerXrayStructured(baseSeed + cursor + 70, generatorModel),
  ];
  for (const grp of mixedGroups) {
    candidates.push(...grp);
  }

  // Verify constant imports stay referenced for deterministic parity checks
  void ALEVEL_ELEMENTARY_E;
  void ALEVEL_SPEED_C;

  return candidates;
}
