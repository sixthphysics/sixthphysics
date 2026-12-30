import {
  IB_CORE_AB_TOOLS_PLUGINS_BY_KIND,
  IbCoreAbToolsScenarioKind,
} from "@/lib/visuals/ib-core-ab-tools";

import { buildOptionEquivalenceKey } from "../numeric-checker";
import {
  CandidateQuestionInput,
  MCQ_OPTION_LABELS,
  McqOptionItem,
  PhysicsDomainId,
  QuestionDifficulty,
  QuestionStyleTag,
  RequiredGivenSpec,
  SyllabusTag,
} from "../types";

export const IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED = 81_000_000;
export const IB_CORE_AB_TOOLS_ID_PREFIX = "sp-v3-ib-abt";
export const IB_CORE_AB_TOOLS_DEFAULT_MODEL =
  "deterministic-ib-core-ab-tools-v3/1.0.0";

export interface GenerateIbCoreAbToolsOptions {
  readonly baseSeed?: number;
  readonly generatorModel?: string;
}

/* -------------------------------------------------------------------------- */
/*  Formatting, Solver Dispatch & IB Syllabus Tag Helpers                     */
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
  if (Object.is(value, -0) || Math.abs(value) < 1e-35) {
    if (!unit) return "0";
    return unit === "%" || unit === "°" ? `0${unit}` : `0 ${unit}`;
  }
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const rounded = Number(abs.toPrecision(sigFigs));
  let numStr: string;
  let usedSci = false;
  if (rounded >= 1e4 || rounded < 1e-2) {
    let exp = Math.floor(Math.log10(abs));
    let mant = abs / 10 ** exp;
    if (Number(mant.toPrecision(sigFigs)) >= 10) {
      exp += 1;
      mant /= 10;
    }
    numStr = `${sign}${mant.toPrecision(sigFigs)} × 10${toSup(exp)}`;
    usedSci = true;
  } else if (rounded >= 10 ** sigFigs) {
    numStr = `${sign}${Math.round(rounded)}`;
  } else {
    numStr = `${sign}${abs.toPrecision(sigFigs)}`;
  }
  if (!unit) return numStr;
  if (unit === "°") {
    return usedSci ? `(${numStr})°` : `${numStr}°`;
  }
  if (unit === "%") {
    return `${numStr}%`;
  }
  return `${numStr} ${unit}`;
}

function fmt3(value: number, unit?: string): string {
  return fmtSig(value, 3, unit);
}

function solveKind(
  kind: IbCoreAbToolsScenarioKind,
  spec: Record<string, unknown>,
): Record<string, number | string | boolean> {
  const plugin = IB_CORE_AB_TOOLS_PLUGINS_BY_KIND[kind];
  const check = plugin.validate(spec);
  if (!check.valid) {
    throw new Error(`Invalid spec for "${kind}": ${check.issues.join("; ")}`);
  }
  return plugin.solve(spec).quantities;
}

function domainForKind(kind: IbCoreAbToolsScenarioKind): PhysicsDomainId {
  return IB_CORE_AB_TOOLS_PLUGINS_BY_KIND[kind].domain;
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

const KIND_META: Readonly<
  Record<
    IbCoreAbToolsScenarioKind,
    {
      conceptId: string;
      topicId: string;
      subtopicId: string;
      level: "SL" | "HL";
      planDomainLabel: string;
    }
  >
> = {
  "ib-b2-greenhouse-albedo-balance": {
    conceptId: "ib-greenhouse-albedo-balance",
    topicId: "ib-theme-b",
    subtopicId: "ib-b2-greenhouse-effect",
    level: "SL",
    planDomainLabel: "greenhouse effect and planetary radiative energy balance",
  },
  "ib-a4-rolling-rotational-dynamics": {
    conceptId: "ib-rolling-rotational-dynamics",
    topicId: "ib-theme-a",
    subtopicId: "ib-a4-rigid-body-mechanics",
    level: "HL",
    planDomainLabel: "rigid body rotational dynamics and rolling without slipping",
  },
  "ib-b1-thermal-conduction-convection": {
    conceptId: "ib-thermal-conduction-convection",
    topicId: "ib-theme-b",
    subtopicId: "ib-b1-thermal-energy-transfers",
    level: "SL",
    planDomainLabel: "thermal conduction, convection, phase change, and stellar radiation",
  },
  "ib-b4-entropy-microstates-second-law": {
    conceptId: "ib-entropy-microstates-second-law",
    topicId: "ib-theme-b",
    subtopicId: "ib-b4-thermodynamics",
    level: "HL",
    planDomainLabel: "statistical and macroscopic entropy and the second law of thermodynamics",
  },
  "ib-a5-minkowski-events-galilean": {
    conceptId: "ib-minkowski-events-galilean",
    topicId: "ib-theme-a",
    subtopicId: "ib-a5-galilean-special-relativity",
    level: "HL",
    planDomainLabel: "Galilean and Lorentz transformations, spacetime intervals, and Minkowski diagrams",
  },
  "ib-tools-paper1b-experiment-suite": {
    conceptId: "ib-tools-paper-experiment-suite",
    topicId: "ib-tools",
    subtopicId: "ib-tools-measurement-uncertainties",
    level: "SL",
    planDomainLabel: "experimental design, uncertainty propagation, linearization, and graphical analysis",
  },
};

function ibTag(kind: IbCoreAbToolsScenarioKind): SyllabusTag[] {
  const m = KIND_META[kind];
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
      rationale: "Applies an erroneous factor of one-half during rearrangement.",
    },
    {
      value: correctValue * 2.0,
      rationale: "Introduces an extraneous factor of two in the final calculation.",
    },
    {
      value: correctValue * 1.414,
      rationale: "Applies an incorrect square-root scaling factor.",
    },
    {
      value: correctValue * 0.707,
      rationale: "Divides erroneously by root two when combining quantities.",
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
/*  Compact Spec Interfaces                                                   */
/* -------------------------------------------------------------------------- */

interface QualMcqSpec {
  readonly slug: string;
  readonly kind: IbCoreAbToolsScenarioKind;
  readonly difficulty: QuestionDifficulty;
  readonly questionStyle: QuestionStyleTag;
  readonly scenarioSpec: Record<string, unknown>;
  readonly targetQuantityKey: string;
  readonly stem: string;
  readonly correctPrefix?: string;
  readonly correctSuffix?: string;
  readonly distractors: readonly [
    VerbalDistractor,
    VerbalDistractor,
    VerbalDistractor,
  ];
  readonly workedNote: string;
}

interface QuantMcqSpec {
  readonly slug: string;
  readonly kind: IbCoreAbToolsScenarioKind;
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

/* ========================================================================== */
/*  BANK 1: 24 PURE QUALITATIVE PAPER 1A MCQs (4 PER PLUGIN)                  */
/* ========================================================================== */

const QUAL_MCQ_SPECS: readonly QualMcqSpec[] = [
  /* --- Plugin 1: B.2 Greenhouse Effect (4 qual MCQs) --- */
  {
    slug: "b2-albedo-definition",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    },
    targetQuantityKey: "albedoDefinitionAnchor",
    stem: "Which statement correctly defines Earth's planetary albedo and explains why its global value is not constant from day to day?",
    correctPrefix: "Planetary albedo is defined as ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Planetary albedo is defined as the ratio of absorbed solar intensity to emitted infrared intensity, remaining fixed by Earth's orbital radius.",
        rationale: "Confuses albedo with energy-balance equilibrium ratios and ignores surface/cloud reflectivity changes.",
      },
      {
        text: "Planetary albedo is defined as the total infrared power emitted per square metre divided by the Stefan-Boltzmann blackbody flux, varying only with solar activity.",
        rationale: "Describes surface emissivity rather than reflected short-wave albedo.",
      },
      {
        text: "Planetary albedo is defined as the ratio of incident solar power to scattered solar power, taking values strictly greater than one over oceans.",
        rationale: "Inverts the definition fraction; albedo is scattered divided by incident power and lies between 0 and 1.",
      },
    ],
    workedNote:
      "By definition α = P_scattered / P_incident, and because clouds, snow cover, and solar incidence angle change with weather and latitude, Earth's albedo varies daily.",
  },
  {
    slug: "b2-projected-area-s-over-4",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1840,
      albedo: 0.35,
      emissivity: 0.85,
      planetLabel: "Exoplanet",
    },
    targetQuantityKey: "projectedAreaFactorAnchor",
    stem: "A spherical planet orbits a star where the local parallel radiation intensity is S. Why is the average incoming intensity distributed over the planet's surface equal to S/4?",
    correctPrefix: "Averaged over the whole globe, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Averaged over the whole globe, three-quarters of incoming solar rays miss the atmosphere because of gravitational bending around the poles.",
        rationale: "Solar radiation travels in straight lines; the factor of 4 is purely geometric (πR² / 4πR²).",
      },
      {
        text: "Averaged over the whole globe, planetary rotation cuts the incoming intensity by half during daytime and by another half because of atmospheric scattering.",
        rationale: "Confuses planetary albedo reflection with the pure cross-section-to-surface-area geometric ratio.",
      },
      {
        text: "Averaged over the whole globe, only one hemisphere faces the star so the geometric factor equals one-half rather than one-quarter unless albedo is 0.5.",
        rationale: "A hemisphere has curved surface area 2πR², whereas the projected area perpendicular to parallel rays is πR², giving πR² / 4πR² = 1/4.",
      },
    ],
    workedNote:
      "The total power intercepted is S(πR²), which distributes over the full radiating spherical surface area 4πR², yielding mean incoming intensity S(πR²)/(4πR²) = S/4.",
  },
  {
    slug: "b2-ir-molecular-resonance",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "molecular-ir-resonance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    },
    targetQuantityKey: "irResonanceMechanismAnchor",
    stem: "How do greenhouse gas molecules such as H₂O, CO₂, CH₄, and N₂O produce the natural greenhouse effect in Earth's atmosphere?",
    correctPrefix: "At the molecular scale, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "At the molecular scale, greenhouse gases absorb incoming visible sunlight by resonance and reflect all outgoing infrared radiation downward without re-emitting upward.",
        rationale: "Atmosphere is largely transparent to short-wave solar radiation, and re-emission is isotropic (both upward to space and downward to the surface).",
      },
      {
        text: "At the molecular scale, nitrogen and oxygen absorb all outgoing infrared photons and permanently store the energy as nuclear binding energy.",
        rationale: "Diatomic N₂ and O₂ do not absorb terrestrial infrared strongly, and absorbed IR is re-emitted rather than converted into nuclear energy.",
      },
      {
        text: "At the molecular scale, greenhouse molecules trap warm air physically like glass roof panes by blocking vertical atmospheric convection.",
        rationale: "Describes a horticultural glasshouse suppressing convection rather than atmospheric radiative IR absorption and re-emission.",
      },
    ],
    workedNote:
      "Terrestrial thermal IR frequencies match vibrational transitions (resonance) of H₂O, CO₂, CH₄, and N₂O; isotropic re-emission sends a substantial downward flux back to the surface.",
  },
  {
    slug: "b2-enhanced-greenhouse-effect",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.82,
      planetLabel: "Earth",
    },
    targetQuantityKey: "enhancedGreenhouseAnchor",
    stem: "In the one-layer Earth–atmosphere radiative energy balance model shown, what physical process characterizes the enhanced greenhouse effect?",
    correctPrefix: "In climate physics, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "In climate physics, depletion of stratospheric ozone increases incoming short-wave solar constant S directly above the equator.",
        rationale: "Confuses stratospheric ozone depletion with infrared radiative trapping by greenhouse gases.",
      },
      {
        text: "In climate physics, human emissions eliminate all outgoing infrared transmission to space so Earth can never reach a new radiative equilibrium.",
        rationale: "Higher atmospheric emissivity raises equilibrium surface temperature until outgoing top-of-atmosphere IR again balances absorbed solar flux.",
      },
      {
        text: "In climate physics, burning fossil fuels increases planetary albedo toward one, reducing absorbed solar flux and cooling the lower atmosphere.",
        rationale: "Reverses the sign of greenhouse warming and confuses greenhouse gas emissions with high-albedo reflection.",
      },
    ],
    workedNote:
      "Anthropogenic emissions (chiefly CO₂ and CH₄ from fossil fuels) raise atmospheric IR emissivity e, increasing downward back-radiation and raising equilibrium T_s.",
  },

  /* --- Plugin 2: A.4 Rigid Body Mechanics (4 qual MCQs) --- */
  {
    slug: "a4-rolling-race-sphere-hoop",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 2.0,
      radiusM: 0.1,
      shape: "solid-sphere",
      inclineDeg: 20,
      heightM: 1.5,
    },
    targetQuantityKey: "rollingRaceOrderAnchor",
    stem: "A solid sphere (I = 2/5 mR²) and a thin hollow hoop (I = mR²) of identical mass and radius are released simultaneously from rest to roll without slipping down the same incline. Which reaches the bottom first and why?",
    correctPrefix: "Comparing their energy split, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Comparing their energy split, the hollow hoop reaches the bottom first because distributing mass at the rim maximizes angular momentum and forward push.",
        rationale: "A larger moment of inertia diverts a larger share (50% vs 29%) of gravitational PE into rotational KE, leaving less translational speed.",
      },
      {
        text: "Comparing their energy split, both reach the bottom at the exact same instant because gravitational acceleration g = 9.8 m s⁻² is independent of mass distribution.",
        rationale: "True for frictionless sliding, but for rolling without slipping a = g sin θ / (1 + I/(mR²)) depends explicitly on mass distribution.",
      },
      {
        text: "Comparing their energy split, the solid sphere reaches the bottom first only if its mass exceeds the hoop's mass, since translational speed scales with √m.",
        rationale: "Both mass m and radius R cancel out of v = √(2gh / (1 + k_I)); only the dimensionless shape factor k_I matters.",
      },
    ],
    workedNote:
      "Because v = √(2gh / (1 + k_I)), the solid sphere (k_I = 0.40) retains 5/7 of mgΔh as translational KE whereas the hollow hoop (k_I = 1.0) retains only 1/2.",
  },
  {
    slug: "a4-static-friction-rolling",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 3.0,
      radiusM: 0.14,
      shape: "solid-cylinder",
      inclineDeg: 28,
      heightM: 2.0,
    },
    targetQuantityKey: "staticFrictionRollingAnchor",
    stem: "A uniform solid cylinder accelerates down an inclined plane while rolling without slipping. Which statement accurately describes the frictional force acting on the cylinder?",
    correctPrefix: "During pure rolling down the ramp, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "During pure rolling down the ramp, dynamic friction acts down the incline and dissipates half of the cylinder's gravitational potential energy as heat.",
        rationale: "Pure rolling involves static (not dynamic) friction acting up the incline with zero mechanical dissipation.",
      },
      {
        text: "During pure rolling down the ramp, static friction is zero because the cylinder rolls freely without any sliding motion.",
        rationale: "Without static friction there would be zero torque about the centre of mass and the cylinder would slide without rotating.",
      },
      {
        text: "During pure rolling down the ramp, static friction acts downward along the slope to increase the linear acceleration above g sin θ.",
        rationale: "Friction opposes the tendency of the bottom point to slide down the ramp, so it acts up the slope and reduces linear acceleration below g sin θ.",
      },
    ],
    workedNote:
      "At the contact point there is no relative slipping, so static friction points up the ramp, provides torque τ = F_f r about the centre of mass, and does zero dissipative work.",
  },
  {
    slug: "a4-torque-definition",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "pivoted-rod-torque",
      massKg: 2.0,
      radiusM: 0.5,
      shape: "solid-cylinder",
      forceN: 24,
      leverArmM: 0.5,
      forceAngleDeg: 55,
      momentOfInertiaKgM2: 0.6,
      initialOmegaRadS: 0,
      durationS: 4.0,
    },
    targetQuantityKey: "torqueDefinitionAnchor",
    stem: "Which statement correctly describes the torque τ of a constant force F acting on a rigid body pivoted at O?",
    correctPrefix: "About any chosen axis O, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "About any chosen axis O, torque equals force divided by distance from the pivot, reaching a maximum when the force acts directly toward the pivot.",
        rationale: "Torque is F r sin θ (not F/r), and a force directed through the pivot has θ = 0° or 180°, giving zero torque.",
      },
      {
        text: "About any chosen axis O, torque equals F r cos θ, so applying a force perpendicular to the lever arm produces zero turning effect.",
        rationale: "Confuses mechanical work W = Fs cos θ with torque τ = Fr sin θ; perpendicular forces maximize torque (sin 90° = 1).",
      },
      {
        text: "About any chosen axis O, torque is identical to rotational kinetic energy because both are expressed in units equivalent to newton metres.",
        rationale: "Although N m and J share base units, torque is a rotational turning effect whereas kinetic energy is a scalar energy store.",
      },
    ],
    workedNote:
      "Torque is defined as τ = Fr sin θ, where r sin θ is the perpendicular lever arm from the pivot to the line of action of F.",
  },
  {
    slug: "a4-ang-momentum-ke-increase",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "point-masses-inertia",
      massKg: 1.4,
      radiusM: 0.45,
      shape: "hollow-hoop",
      mass2Kg: 1.4,
      radius2M: 0.45,
      initialOmegaRadS: 5.0,
      finalRadiusFactor: 0.5,
    },
    targetQuantityKey: "angularMomentumConservationAnchor",
    stem: "Two masses mounted on a light frictionless rotating horizontal rod are pulled radially inward toward the central vertical axis by an internal cord. How do angular momentum L, angular speed ω, and rotational kinetic energy E_k change?",
    correctPrefix: "During this inward radial pull, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "During this inward radial pull, both angular momentum L and rotational kinetic energy E_k remain strictly constant while angular speed ω decreases.",
        rationale: "Decreasing I requires ω = L/I to increase and E_k = L²/(2I) to increase as internal tension does positive work pulling the masses inward.",
      },
      {
        text: "During this inward radial pull, angular momentum L increases because the inward cord exerts a large external torque about the rotation axis.",
        rationale: "A purely radial internal force passes through the rotation axis (sin θ = 0) and produces zero external torque, so L is conserved.",
      },
      {
        text: "During this inward radial pull, angular speed ω stays constant while rotational kinetic energy drops proportionally to the smaller moment of inertia.",
        rationale: "Violates conservation of angular momentum L = Iω when net external torque is zero.",
      },
    ],
    workedNote:
      "Because τ_ext = 0, L = Iω is constant; reducing I raises ω = L/I and raises E_k = L²/(2I) via positive internal work done against the radial inertia of the masses.",
  },

  /* --- Plugin 3: B.1 Thermal Energy Transfers (4 qual MCQs) --- */
  {
    slug: "b1-conduction-microscopic",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "single-slab",
      hotTempK: 360,
      coldTempK: 295,
      areaM2: 0.04,
      thickness1M: 0.2,
      k1WmK: 210,
      material1Label: "Aluminium bar",
    },
    targetQuantityKey: "conductionMicroscopicAnchor",
    stem: "One end of a solid metallic bar is held in boiling water while the opposite end sits in an ice-water bath. Which microscopic description accurately explains thermal conduction along the bar?",
    correctPrefix: "Inside the solid bar, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Inside the solid bar, hot metal atoms detach from the lattice and flow in bulk currents toward the cold end like a heated fluid.",
        rationale: "Bulk migration of atoms describes convection in fluids; atoms in solids remain bound around fixed lattice positions.",
      },
      {
        text: "Inside the solid bar, thermal energy travels exclusively as vacuum infrared photons passing unobstructed between lattice nuclei.",
        rationale: "Describes radiative transfer rather than solid thermal conduction via lattice vibrations and free electrons.",
      },
      {
        text: "Inside the solid bar, cold slower particles gain potential energy spontaneously from empty space until the temperature gradient reverses.",
        rationale: "Violates conservation of energy and the direction of spontaneous thermal transfer from hot to cold.",
      },
    ],
    workedNote:
      "In all solids thermal conduction proceeds via vibrational KE transfer between adjacent particles; metals conduct far faster due to mobile delocalized electrons.",
  },
  {
    slug: "b1-convection-density-loop",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "foundation",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "convection-phase-stellar",
      hotTempK: 335,
      coldTempK: 292,
      areaM2: 1.0,
      thickness1M: 0.1,
      k1WmK: 0.6,
    },
    targetQuantityKey: "convectionDensityLoopAnchor",
    stem: "A fluid-filled rectangular tank is heated at the bottom left and cooled near the top right as shown. Why does a sustained circulating convection current form?",
    correctPrefix: "In the gravitational field, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "In the gravitational field, heated fluid molecules become individually lighter in mass so gravity pulls them upward while heavier cool molecules sink.",
        rationale: "Heating does not alter individual molecular mass; thermal expansion increases volume so bulk density ρ = m/V decreases.",
      },
      {
        text: "In the gravitational field, warm fluid contracts to a higher density and rises because heat always travels vertically upward in any medium.",
        rationale: "Heated fluid expands to a lower density, and buoyancy (not an intrinsic upward pull on heat) drives upward motion.",
      },
      {
        text: "In the gravitational field, convection occurs identically in vacuum and in rigid crystalline solids whenever a temperature gradient exists.",
        rationale: "Convection strictly requires a deformable fluid (liquid or gas) capable of bulk flow.",
      },
    ],
    workedNote:
      "Thermal expansion lowers local fluid density ρ = m/V, creating upward buoyant displacement while cooler denser fluid descends to close the circulation loop.",
  },
  {
    slug: "b1-evaporation-vs-boiling",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "convection-phase-stellar",
      hotTempK: 373,
      coldTempK: 298,
      areaM2: 0.5,
      thickness1M: 0.05,
      k1WmK: 0.6,
    },
    targetQuantityKey: "evaporationVsBoilingAnchor",
    stem: "Which statement accurately distinguishes evaporation from boiling for a pure liquid open to atmospheric pressure?",
    correctPrefix: "At the molecular level, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "At the molecular level, evaporation occurs throughout the entire liquid volume at a fixed temperature, whereas boiling takes place only at the upper surface.",
        rationale: "Swaps the defining locations and temperature conditions of evaporation and boiling.",
      },
      {
        text: "At the molecular level, evaporation raises the temperature of the remaining liquid because low-energy molecules preferentially escape into the air.",
        rationale: "The highest-kinetic-energy molecules overcome surface intermolecular forces, lowering the average KE and temperature of the remaining liquid.",
      },
      {
        text: "At the molecular level, neither evaporation nor boiling involves breaking intermolecular bonds, so both require zero latent heat.",
        rationale: "Both liquid-to-vapour transitions increase intermolecular potential energy and require latent heat of vaporization.",
      },
    ],
    workedNote:
      "Evaporation is a surface phenomenon occurring below the boiling point that cools the remaining liquid; boiling forms vapour bubbles throughout the bulk at a fixed temperature.",
  },
  {
    slug: "b1-composite-steady-gradient",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 300,
      coldTempK: 270,
      areaM2: 3.0,
      thickness1M: 0.1,
      k1WmK: 0.8,
      thickness2M: 0.05,
      k2WmK: 0.04,
      material1Label: "Brick",
      material2Label: "Insulation",
    },
    targetQuantityKey: "compositeSteadyStateAnchor",
    stem: "A two-layer insulated exterior wall consists of brick (higher k₁) bonded directly to foam insulation (much lower k₂) with identical cross-sectional area A. Once steady state is reached, how do the heat transfer rate and temperature gradient compare across the two layers?",
    correctPrefix: "Comparing the two bonded layers, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Comparing the two bonded layers, thermal energy flows much faster through the brick than through the foam so energy builds up permanently at the interface.",
        rationale: "In steady state no energy accumulates at the interface, so ΔQ/Δt must be equal through both layers.",
      },
      {
        text: "Comparing the two bonded layers, the temperature gradient ΔT/Δx is identical across both layers because the temperature profile is a single straight line.",
        rationale: "Since k₁(ΔT₁/Δx₁) = k₂(ΔT₂/Δx₂), unequal conductivities produce a kinked piecewise-linear profile with steeper slope where k is smaller.",
      },
      {
        text: "Comparing the two bonded layers, the layer with higher thermal conductivity always exhibits the steeper temperature gradient to maintain equilibrium.",
        rationale: "Inverts the inverse relation ΔT/Δx = (ΔQ/Δt)/(kA); lower k requires a larger temperature gradient.",
      },
    ],
    workedNote:
      "By Fourier's law ΔQ/Δt = kA(ΔT/Δx), equal steady-state heat flux means ΔT/Δx ∝ 1/k, so the insulating foam displays a much steeper temperature drop.",
  },

  /* --- Plugin 4: B.4 Entropy & Second Law (4 qual MCQs) --- */
  {
    slug: "b4-boltzmann-microstates-direction",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 10,
      state1LeftCount: 8,
      state2LeftCount: 5,
      modelLabel: "Two-Chamber Gas Particles",
    },
    targetQuantityKey: "boltzmannMicrostateAnchor",
    stem: "An isolated container divided into two equal connected chambers initially holds most gas molecules on the left side. Using Boltzmann's statistical interpretation S = k_B ln Ω, why do the molecules spread roughly evenly between both chambers?",
    correctPrefix: "Statistically, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Statistically, balanced microstates have individually higher probability than lopsided microstates because intermolecular forces repel particles into the empty half.",
        rationale: "All individual microstates are equally probable; the even macrostate dominates purely because vastly more microstates correspond to it.",
      },
      {
        text: "Statistically, once molecules occupy both chambers, conservation of energy physically forbids any molecule from ever crossing back into the left chamber.",
        rationale: "Molecules cross freely in both directions; spontaneous return to a lopsided macrostate is merely overwhelmingly improbable, not energy-forbidden.",
      },
      {
        text: "Statistically, the number of accessible microstates Ω is minimized at thermal equilibrium so entropy S approaches zero.",
        rationale: "Equilibrium maximizes Ω and therefore maximizes Boltzmann entropy S = k_B ln Ω.",
      },
    ],
    workedNote:
      "Under the equal a priori probability postulate, the macrostate with the largest combinatorial multiplicity Ω is overwhelmingly most likely to be observed.",
  },
  {
    slug: "b4-clausius-statement-definition",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 550,
      coldTempK: 300,
      heatTransferJ: 3300,
    },
    targetQuantityKey: "clausiusStatementAnchor",
    stem: "Which statement accurately expresses the Clausius form of the second law of thermodynamics?",
    correctPrefix: "According to the Clausius statement, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "According to the Clausius statement, thermal energy can never be transferred from a colder object to a hotter object under any circumstances, even with electrical work.",
        rationale: "Refrigerators routinely transfer heat from cold to hot by supplying external mechanical or electrical work; Clausius forbids only spontaneous transfer without work.",
      },
      {
        text: "According to the Clausius statement, total thermal energy in a closed cylinder always equals the internal energy plus pressure times temperature.",
        rationale: "Confuses the second law with a misstated version of the first law of thermodynamics.",
      },
      {
        text: "According to the Clausius statement, a Carnot engine operating between two unequal temperatures achieves 100% thermal efficiency.",
        rationale: "Carnot efficiency 1 − T_C/T_H is strictly less than 100% for any T_C > 0 K.",
      },
    ],
    workedNote:
      "The Clausius formulation forbids spontaneous net heat transfer from cold to hot without external work input, corresponding directly to ΔS_univ = Q(1/T_C − 1/T_H) ≥ 0.",
  },
  {
    slug: "b4-local-entropy-decrease",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 420,
      coldTempK: 270,
      heatTransferJ: 2100,
    },
    targetQuantityKey: "localEntropyDecreaseAnchor",
    stem: "Liquid water inside an operating kitchen freezer solidifies into ordered ice crystals, decreasing the entropy of the water. Why does this process remain fully consistent with the second law of thermodynamics?",
    correctPrefix: "Applying the second law to the full isolated system, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Applying the second law to the full isolated system, freezing water actually increases the entropy of the water because ice occupies greater volume than liquid water.",
        rationale: "Freezing removes latent heat (ΔQ < 0), so the entropy of the water itself definitely decreases.",
      },
      {
        text: "Applying the second law to the full isolated system, the second law applies exclusively to monatomic ideal gases and does not govern phase changes.",
        rationale: "The second law applies universally to all thermodynamic systems and phase transitions.",
      },
      {
        text: "Applying the second law to the full isolated system, the entropy of the kitchen air decreases by the exact same amount so total entropy stays zero.",
        rationale: "Heat rejected into the warmer room increases the surroundings' entropy by a greater magnitude than the water's entropy decrease.",
      },
    ],
    workedNote:
      "The water is non-isolated; the freezer rejects heat Q_H > Q_C to the warmer room so ΔS_room + ΔS_water > 0.",
  },
  {
    slug: "b4-closed-vs-isolated-system",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 500,
      coldTempK: 300,
      heatTransferJ: 3000,
    },
    targetQuantityKey: "closedVsIsolatedAnchor",
    stem: "In IB thermodynamics, what is the exact distinction between a closed system and an isolated system?",
    correctPrefix: "Across the system boundary, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Across the system boundary, a closed system exchanges neither mass nor energy, whereas an isolated system exchanges mass freely while blocking thermal energy.",
        rationale: "Reverses the definitions and misstates isolated systems as open to mass transfer.",
      },
      {
        text: "Across the system boundary, both closed and isolated systems permit mass flow as long as the internal gas pressure remains constant.",
        rationale: "Neither closed nor isolated systems allow mass transfer across the boundary.",
      },
      {
        text: "Across the system boundary, a closed system can exchange work only while an isolated system can exchange thermal energy only.",
        rationale: "A closed system can exchange both heat Q and work W, while an isolated system exchanges neither Q, W, nor mass.",
      },
    ],
    workedNote:
      "The first law Q = ΔU + W applies to closed systems (fixed mass, energy exchange allowed); the second law ΔS ≥ 0 strictly constrains isolated systems (zero mass and energy exchange).",
  },

  /* --- Plugin 5: A.5 Minkowski & Galilean Relativity (4 qual MCQs) --- */
  {
    slug: "a5-einstein-postulates",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "foundation",
    questionStyle: "definition",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "galilean-vs-lorentz",
      beta: 0.6,
      event1X: 3.0,
      event1Ct: 4.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "einsteinPostulatesAnchor",
    stem: "Which statement accurately expresses Einstein's two postulates of special relativity?",
    correctPrefix: "Special relativity rests on the two postulates that ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Special relativity rests on the two postulates that Newton's laws hold only in a universal stationary ether frame and the speed of light increases linearly with source speed.",
        rationale: "Contradicts both postulates by reintroducing a preferred ether frame and Galilean light-speed addition.",
      },
      {
        text: "Special relativity rests on the two postulates that time intervals and lengths are absolute across all inertial frames while momentum depends on observer speed.",
        rationale: "Time and length are frame-dependent in special relativity; only the spacetime interval and c are invariant.",
      },
      {
        text: "Special relativity rests on the two postulates that the laws of physics hold identically in all accelerating frames and gravity travels instantaneously.",
        rationale: "Special relativity applies specifically to inertial (non-accelerating) reference frames and limits all signals to speed c.",
      },
    ],
    workedNote:
      "Postulate 1 extends the principle of relativity to all physical laws (including electromagnetism) in inertial frames; Postulate 2 asserts universal constancy of c in vacuum.",
  },
  {
    slug: "a5-galilean-failure",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "galilean-vs-lorentz",
      beta: 0.5,
      event1X: 2.0,
      event1Ct: 4.0,
      particleSpeedBeta: 0.8,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "galileanFailureAnchor",
    stem: "Why must the classical Galilean transformations x′ = x − vt, t′ = t, and u′ = u − v be replaced by the Lorentz transformations at high relative speeds?",
    correctPrefix: "When applied to electromagnetic waves, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "When applied to electromagnetic waves, Galilean transformations violate Newton's first law by predicting curved trajectories for free particles.",
        rationale: "Newton's laws are invariant under Galilean transformations; the conflict specifically concerns the speed of light and Maxwell's equations.",
      },
      {
        text: "When applied to electromagnetic waves, Galilean velocity addition predicts that every moving observer measures the speed of light to be zero.",
        rationale: "Galilean addition yields c − v or c + v, which equals zero only when v = c rather than for every observer.",
      },
      {
        text: "When applied to electromagnetic waves, Galilean transformations require the Lorentz factor γ to become imaginary for all speeds below c.",
        rationale: "Galilean relativity does not contain the Lorentz factor γ at all (effectively γ = 1).",
      },
    ],
    workedNote:
      "Applying u′ = u − v to a light beam (u = c) predicts u′ = c − v ≠ c, directly contradicting Einstein's second postulate.",
  },
  {
    slug: "a5-calibration-hyperbolae-role",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "higher",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "calibration-hyperbola",
      beta: 0.6,
      event1X: 3.0,
      event1Ct: 5.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "calibrationHyperbolaAnchor",
    stem: "On the 1:1 Minkowski spacetime diagram shown, why are invariant hyperbolae drawn across the orthogonal (x, ct) axes and the tilted (x′, ct′) axes?",
    correctPrefix: "Because Euclidean ruler length on paper does not equal spacetime interval, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Because Euclidean ruler length on paper does not equal spacetime interval, circles centred on the origin calibrate the primed axes so unit ticks on ct′ lie closer together than on ct.",
        rationale: "Circular arcs would make unit ticks shorter; Minkowski geometry has a minus sign (ct)² − x² = ±s₀², producing hyperbolae whose ticks are spaced further apart.",
      },
      {
        text: "Because Euclidean ruler length on paper does not equal spacetime interval, the unit tick marks on ct′ and x′ have the exact same paper spacing as on ct and x.",
        rationale: "Because x² + (ct)² along the tilted axis equals s₀²(1+β²)/(1−β²) > s₀², primed unit ticks are strictly stretched on paper.",
      },
      {
        text: "Because Euclidean ruler length on paper does not equal spacetime interval, hyperbolae represent the accelerating worldlines of photons bending inside the light cone.",
        rationale: "Photons follow straight 45° lines; hyperbolae represent loci of constant invariant spacetime interval ±s₀².",
      },
    ],
    workedNote:
      "Per the IB Physics 2025 guide, scales on ct/ct′ and x/x′ are unequal on paper and are defined by invariant hyperbolae (ct)² − x² = ±s₀².",
  },
  {
    slug: "a5-relativity-of-simultaneity",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.6,
      event1X: 2.0,
      event1Ct: 4.0,
      event2X: 6.0,
      event2Ct: 4.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "simultaneityOrderAnchor",
    stem: "In the Minkowski diagram, Events A and B occur at the same time ct = 4.0 ls in frame S, with Event B at a larger positive x-coordinate than Event A. Frame S′ moves in the +x direction at v = 0.60c. Which time ordering is observed in frame S′?",
    correctPrefix: "Reading along the dashed simultaneity lines parallel to x′, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Reading along the dashed simultaneity lines parallel to x′, events A and B remain strictly simultaneous in frame S′ because they share the same horizontal line.",
        rationale: "Horizontal lines represent simultaneity only in frame S; simultaneity lines in S′ are tilted parallel to x′.",
      },
      {
        text: "Reading along the dashed simultaneity lines parallel to x′, event A occurs before event B in frame S′ because lines parallel to ct′ reach the x-axis further left.",
        rationale: "Projecting parallel to ct′ finds x′ (position), not ct′ (time); time ordering comes from projecting parallel to x′ onto ct′.",
      },
      {
        text: "Reading along the dashed simultaneity lines parallel to x′, event A occurs before event B in frame S′ because both events lie outside the light cone.",
        rationale: "For v > 0 and x_B > x_A at equal t, t′ = γ(t − vx/c²) is smaller for Event B, so Event B occurs first in S′.",
      },
    ],
    workedNote:
      "Lines of constant t′ are parallel to the tilted x′ axis (slope +v/c); the line through Event B (larger x) cuts the ct′ axis lower than Event A, so B precedes A in S′.",
  },

  /* --- Plugin 6: Tools 1-3 Paper 1B Suite (4 qual MCQs) --- */
  {
    slug: "tools-systematic-zero-error",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Extension x (m)",
      yLabel: "Force F (N)",
      experimentContext: "IB Paper 1B Force–Extension Graph with Zero Offset",
      points: [
        { x: 0.04, y: 1.5, dy: 0.25 },
        { x: 0.08, y: 2.7, dy: 0.25 },
        { x: 0.12, y: 3.9, dy: 0.25 },
        { x: 0.16, y: 5.1, dy: 0.25 },
        { x: 0.2, y: 6.3, dy: 0.25 },
      ],
    },
    targetQuantityKey: "systematicZeroErrorAnchor",
    stem: "A student investigates Hooke's law (F = kx) using a spring balance and obtains a clean straight-line graph whose best-fit line and extreme lines all miss the origin, crossing the vertical axis above zero. What does this graphical feature indicate?",
    correctPrefix: "In IB experimental evaluation, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "In IB experimental evaluation, a non-zero vertical intercept proves Hooke's law is false and that the gradient can no longer equal the spring constant k.",
        rationale: "A constant zero offset shifts y by +c without altering Δy/Δx, so the gradient still equals k accurately.",
      },
      {
        text: "In IB experimental evaluation, a non-zero vertical intercept is caused by random scatter and can be eliminated by taking ten repeat trials at each load.",
        rationale: "Repeating measurements reduces random uncertainty, never a constant systematic zero error.",
      },
      {
        text: "In IB experimental evaluation, a student should force the line of best fit through (0, 0) even if it misses all error bars so the law is satisfied.",
        rationale: "A best-fit line must pass through the uncertainty bars of the valid data rather than being forced arbitrarily through the origin.",
      },
    ],
    workedNote:
      "When the origin falls outside the uncertainty band of the vertical intercept, a constant systematic zero error (e.g. unzeroed force sensor) is present while the gradient remains unaffected.",
  },
  {
    slug: "tools-random-vs-systematic",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "foundation",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "tool2-sensor-and-nonsi",
      xLabel: "Squared time t² (s²)",
      yLabel: "Drop height h (m)",
      experimentContext: "IB Paper 1B Free-Fall Timing Uncertainty Analysis",
      sensorRateHz: 60,
      points: [
        { x: 0.04, y: 0.21, dy: 0.05 },
        { x: 0.09, y: 0.45, dy: 0.05 },
        { x: 0.16, y: 0.79, dy: 0.05 },
        { x: 0.25, y: 1.24, dy: 0.05 },
        { x: 0.36, y: 1.77, dy: 0.05 },
      ],
    },
    targetQuantityKey: "randomVsSystematicAnchor",
    stem: "Which statement accurately contrasts random uncertainties and systematic errors in an IB Physics investigation?",
    correctPrefix: "When processing experimental measurements, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "When processing experimental measurements, systematic errors scatter points equally above and below the trend line and vanish when the mean of five trials is calculated.",
        rationale: "Describes random uncertainties; systematic errors shift every measurement in one consistent direction.",
      },
      {
        text: "When processing experimental measurements, random uncertainties shift all data points by a fixed constant offset and can only be removed by zeroing the meter.",
        rationale: "Swaps random uncertainties and systematic zero errors.",
      },
      {
        text: "When processing experimental measurements, both random and systematic errors are completely eliminated whenever uncertainty bars are plotted on the graph.",
        rationale: "Uncertainty bars quantify estimated uncertainty visually; they do not eliminate underlying experimental errors.",
      },
    ],
    workedNote:
      "Averaging repeated trials narrows random scatter (improving precision), whereas identifying calibration/zero offsets is required to remove systematic bias (improving accuracy).",
  },
  {
    slug: "tools-outlier-justification",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Extension x (m)",
      yLabel: "Force F (N)",
      experimentContext: "IB Paper 1B Scatter Plot with Anomalous Datum",
      points: [
        { x: 0.04, y: 1.5, dy: 0.25 },
        { x: 0.08, y: 2.7, dy: 0.25 },
        { x: 0.12, y: 3.9, dy: 0.25 },
        { x: 0.16, y: 6.4, dy: 0.25, isOutlier: true },
        { x: 0.2, y: 6.3, dy: 0.25 },
        { x: 0.24, y: 7.5, dy: 0.25 },
      ],
    },
    targetQuantityKey: "outlierJustificationAnchor",
    stem: "Five of the six plotted data points on the IB Paper 1B graph align linearly within their uncertainty bars, while the fourth point (circled) lies far above the trend. What is the scientifically valid way to handle this point?",
    correctPrefix: "Under IB Inquiry data-processing standards, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Under IB Inquiry data-processing standards, the anomalous point must be erased from the raw data table without mention so the lab report looks tidy.",
        rationale: "Silently deleting raw data violates scientific integrity; anomalous points remain recorded and are explicitly justified when excluded.",
      },
      {
        text: "Under IB Inquiry data-processing standards, the best-fit, maximum, and minimum gradient lines must be bent sharply to pass through the circled outlier.",
        rationale: "Forcing linear fits through a clear anomalous outlier severely distorts the true physical gradient and uncertainty.",
      },
      {
        text: "Under IB Inquiry data-processing standards, every uncertainty bar on the graph should be enlarged tenfold until the anomalous point touches the line.",
        rationale: "Uncertainty bars must reflect real instrument/trial uncertainties, not artificial inflation to hide an outlier.",
      },
    ],
    workedNote:
      "IB Inquiry 2 requires identifying outliers transparently (circling them on the plot) and justifying their exclusion from the best-fit and extreme gradient lines.",
  },
  {
    slug: "tools-log-log-linearization",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "standard",
    questionStyle: "qualitative",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "log-linearization",
      linearizationType: "power-log-log",
      xLabel: "ln(L / m)",
      yLabel: "ln(T / s)",
      experimentContext: "IB Paper 1B Power-Law Log–Log Linearization",
      points: [
        { x: -1.6, y: -0.1, dy: 0.06 },
        { x: -1.2, y: 0.1, dy: 0.06 },
        { x: -0.8, y: 0.3, dy: 0.06 },
        { x: -0.4, y: 0.5, dy: 0.06 },
        { x: 0.0, y: 0.7, dy: 0.06 },
      ],
    },
    targetQuantityKey: "logLogLinearizationAnchor",
    stem: "An investigation tests a proposed power-law relationship y = kxⁿ where both k and n are unknown positive constants. How does plotting ln y against ln x allow both constants to be determined?",
    correctPrefix: "Linearizing the power law by logarithms, ",
    correctSuffix: ".",
    distractors: [
      {
        text: "Linearizing the power law by logarithms, the gradient equals the prefactor k directly and the vertical intercept equals the exponent n.",
        rationale: "Swaps the roles of gradient (n) and vertical intercept (ln k).",
      },
      {
        text: "Linearizing the power law by logarithms, plotting ln y against x gives a straight line of gradient n for every power-law relationship.",
        rationale: "A semi-log plot (ln y vs x) linearizes an exponential function y = y₀e^(−λx), not a power law y = kxⁿ.",
      },
      {
        text: "Linearizing the power law by logarithms, the vertical intercept equals k directly without needing to take the exponential function e^c.",
        rationale: "Because the intercept is c = ln k, the constant k must be recovered via k = e^c.",
      },
    ],
    workedNote:
      "Taking natural logarithms of y = kxⁿ yields ln y = n ln x + ln k, matching Y = mX + c with m = n and c = ln k (so k = e^c).",
  },
];

/* ========================================================================== */
/*  BANK 2: 24 QUANTITATIVE PAPER 1A MCQs (4 PER PLUGIN)                      */
/* ========================================================================== */

const QUANT_MCQ_SPECS: readonly QuantMcqSpec[] = [
  /* --- Plugin 1: B.2 Greenhouse Effect (4 quant MCQs) --- */
  {
    slug: "b2-albedo-from-powers",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1360,
      albedo: 0.34,
      emissivity: 0.8,
      incidentPowerW: 2500,
      scatteredPowerW: 850,
      planetLabel: "Glacier Region",
    },
    targetQuantityKey: "albedoFromPowers",
    hiddenQuantities: ["albedoFromPowers", "albedo"],
    requiredGivens: [
      { name: "incidentPowerW", value: 2500, unit: "W", source: "stem" },
      { name: "scatteredPowerW", value: 850, unit: "W", source: "stem" },
    ],
    stem: "A satellite radiometer measures 2500 W of incident solar radiation striking a polar glacier patch, of which 850 W is scattered back into space. What is the albedo of this region?",
    buildDistractors: (q) => {
      const a = numQ(q, "albedoFromPowers");
      return [
        {
          value: 1 - a,
          rationale: "Computes the absorbed fraction (1 − α) instead of the scattered fraction α.",
        },
        {
          value: 1 / a,
          rationale: "Inverts the albedo definition as P_incident / P_scattered.",
        },
        {
          value: a / 2,
          rationale: "Erroneously divides the scattered-to-incident ratio by two.",
        },
      ];
    },
    buildWorked: (q) => {
      const a = numQ(q, "albedoFromPowers");
      return {
        worked: `α = P_scattered / P_incident = 850 / 2500 = ${fmt3(a)}.`,
        markCriterion: `Applies α = P_scattered / P_incident to obtain ${fmt3(a)}.`,
      };
    },
  },
  {
    slug: "b2-mean-absorbed-intensity",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1920,
      albedo: 0.35,
      emissivity: 0.85,
      planetLabel: "Exoplanet",
    },
    targetQuantityKey: "absorbedIntensityWm2",
    hiddenQuantities: ["absorbedIntensityWm2"],
    requiredGivens: [
      { name: "solarConstantWm2", value: 1920, unit: "W m⁻²", source: "either" },
      { name: "albedo", value: 0.35, source: "either" },
    ],
    unit: "W m⁻²",
    stem: "An exoplanet orbits a star where the incident parallel radiation intensity is S = 1920 W m⁻². The planet has a global albedo of α = 0.35. What is the mean solar radiation intensity absorbed over the planet's surface?",
    buildDistractors: (q) => {
      const absI = numQ(q, "absorbedIntensityWm2");
      const refI = numQ(q, "reflectedIntensityWm2");
      return [
        {
          value: refI,
          rationale: "Calculates the reflected intensity α(S/4) rather than the absorbed intensity (1 − α)(S/4).",
        },
        {
          value: absI * 4,
          rationale: "Omits the spherical projected-area factor of 1/4.",
        },
        {
          value: absI * 2,
          rationale: "Divides by 2 instead of 4 for the spherical surface-to-disc ratio.",
        },
      ];
    },
    buildWorked: (q) => {
      const absI = numQ(q, "absorbedIntensityWm2");
      return {
        worked: `Mean absorbed intensity = (1 − α)(S/4) = (1 − 0.35)(1920 / 4) = 0.65 × 480 = ${fmt3(absI, "W m⁻²")}.`,
        markCriterion: `Computes (1 − α)(S/4) = ${fmt3(absI, "W m⁻²")}.`,
      };
    },
  },
  {
    slug: "b2-bare-planet-equilibrium-temp",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 1.0,
      planetLabel: "Airless Earth",
    },
    targetQuantityKey: "bareBlackbodyTempK",
    hiddenQuantities: ["bareBlackbodyTempK"],
    requiredGivens: [
      { name: "solarConstantWm2", value: 1360, unit: "W m⁻²", source: "either" },
      { name: "albedo", value: 0.3, source: "either" },
    ],
    unit: "K",
    stem: "Modelling Earth without an atmosphere as a blackbody radiator (e = 1.00) with solar constant S = 1360 W m⁻² and albedo α = 0.30, what is its radiative equilibrium temperature? (Take σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴.)",
    buildDistractors: (q) => {
      const t0 = numQ(q, "bareBlackbodyTempK");
      return [
        {
          value: t0 * Math.pow(4, 0.25),
          rationale: "Omits the geometric S/4 factor before taking the fourth root.",
        },
        {
          value: t0 * Math.pow(1 / 0.7, 0.25),
          rationale: "Neglects the reflected fraction (albedo α = 0.30) and sets absorbed intensity to S/4.",
        },
        {
          value: Math.pow((0.3 * 340) / 5.67e-8, 0.25),
          rationale: "Substitutes α instead of (1 − α) for the absorbed fraction.",
        },
      ];
    },
    buildWorked: (q) => {
      const t0 = numQ(q, "bareBlackbodyTempK");
      return {
        worked: `σT⁴ = (1 − α)(S/4) = 0.70 × 340 = 238 W m⁻², so T = (238 / 5.67 × 10⁻⁸)^(1/4) = ${fmt3(t0, "K")}.`,
        markCriterion: `Solves ((1 − α)S / (4σ))^(1/4) = ${fmt3(t0, "K")}.`,
      };
    },
  },
  {
    slug: "b2-one-layer-surface-temp",
    kind: "ib-b2-greenhouse-albedo-balance",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    },
    targetQuantityKey: "oneLayerSurfaceTempK",
    hiddenQuantities: ["oneLayerSurfaceTempK", "bareBlackbodyTempK"],
    requiredGivens: [
      { name: "solarConstantWm2", value: 1360, unit: "W m⁻²", source: "either" },
      { name: "albedo", value: 0.3, source: "either" },
      { name: "emissivity", value: 0.78, source: "either" },
    ],
    unit: "K",
    stem: "In the one-layer radiative energy balance model shown for Earth (S = 1360 W m⁻², α = 0.30), the atmosphere is transparent to incoming solar radiation and has infrared emissivity e = 0.78. Assuming the surface radiates as a blackbody and atmospheric balance gives T_a⁴ = ½T_s⁴, what is the equilibrium surface temperature T_s?",
    buildDistractors: (q) => {
      const t0 = numQ(q, "bareBlackbodyTempK");
      const ta = numQ(q, "oneLayerAtmosphereTempK");
      return [
        {
          value: t0,
          rationale: "Calculates the bare-planet temperature without atmospheric back-radiation.",
        },
        {
          value: ta,
          rationale: "Stops at the atmospheric layer temperature T_a rather than surface temperature T_s.",
        },
        {
          value: Math.pow(238 / (5.67e-8 * 0.78), 0.25),
          rationale: "Divides by e instead of (1 − e/2) in the top-of-atmosphere energy balance.",
        },
      ];
    },
    buildWorked: (q) => {
      const ts = numQ(q, "oneLayerSurfaceTempK");
      return {
        worked: `(1 − e/2)σT_s⁴ = (1 − α)(S/4) = 238 W m⁻² ⇒ σT_s⁴ = 238 / 0.61 = 390.2 W m⁻² ⇒ T_s = ${fmt3(ts, "K")}.`,
        markCriterion: `Applies (1 − e/2)σT_s⁴ = (1 − α)(S/4) to obtain T_s = ${fmt3(ts, "K")}.`,
      };
    },
  },

  /* --- Plugin 2: A.4 Rigid Body Mechanics (4 quant MCQs) --- */
  {
    slug: "a4-pivoted-rod-torque-calc",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "pivoted-rod-torque",
      massKg: 2.0,
      radiusM: 0.6,
      shape: "solid-cylinder",
      forceN: 32,
      leverArmM: 0.65,
      forceAngleDeg: 52,
      momentOfInertiaKgM2: 0.9,
      initialOmegaRadS: 0,
      durationS: 3.0,
    },
    targetQuantityKey: "torqueNm",
    hiddenQuantities: ["torqueNm"],
    requiredGivens: [
      { name: "forceN", value: 32, unit: "N", source: "either" },
      { name: "leverArmM", value: 0.65, unit: "m", source: "either" },
      { name: "forceAngleDeg", value: 52, unit: "°", source: "either" },
    ],
    unit: "N m",
    stem: "A constant force F = 32 N is applied to a pivoted rigid bar at distance r = 0.65 m from pivot O at an angle θ = 52° to the bar as shown. What is the magnitude of the torque τ about O?",
    buildDistractors: () => [
      {
        value: 32 * 0.65 * Math.cos((52 * Math.PI) / 180),
        rationale: "Uses cos θ instead of sin θ for the perpendicular component of force.",
      },
      {
        value: 32 * 0.65,
        rationale: "Omits the sin 52° geometric factor and multiplies F by r directly.",
      },
      {
        value: (32 / 0.65) * Math.sin((52 * Math.PI) / 180),
        rationale: "Divides force by lever arm instead of multiplying F by r sin θ.",
      },
    ],
    buildWorked: (q) => {
      const tau = numQ(q, "torqueNm");
      return {
        worked: `τ = Fr sin θ = 32 × 0.65 × sin 52° = ${fmt3(tau, "N m")}.`,
        markCriterion: `Applies τ = Fr sin θ to obtain ${fmt3(tau, "N m")}.`,
      };
    },
  },
  {
    slug: "a4-point-masses-inertia-calc",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "point-masses-inertia",
      massKg: 1.8,
      radiusM: 0.3,
      shape: "hollow-hoop",
      mass2Kg: 2.4,
      radius2M: 0.5,
      initialOmegaRadS: 4.0,
      finalRadiusFactor: 0.5,
    },
    targetQuantityKey: "initialInertiaKgM2",
    hiddenQuantities: ["initialInertiaKgM2"],
    requiredGivens: [
      { name: "massKg", value: 1.8, unit: "kg", source: "either" },
      { name: "radiusM", value: 0.3, unit: "m", source: "either" },
      { name: "mass2Kg", value: 2.4, unit: "kg", source: "either" },
      { name: "radius2M", value: 0.5, unit: "m", source: "either" },
    ],
    unit: "kg m²",
    stem: "Two compact point masses m₁ = 1.8 kg and m₂ = 2.4 kg are fixed to a light rigid rod at distances r₁ = 0.30 m and r₂ = 0.50 m on opposite sides of a vertical rotation axis. What is the total moment of inertia I of the system about this axis?",
    buildDistractors: () => [
      {
        value: 1.8 * 0.3 + 2.4 * 0.5,
        rationale: "Computes Σmr instead of Σmr², forgetting to square each radius.",
      },
      {
        value: Math.abs(2.4 * 0.25 - 1.8 * 0.09),
        rationale: "Subtracts the two mr² terms as if opposite sides of the axis had negative moment of inertia.",
      },
      {
        value: (1.8 + 2.4) * Math.pow((0.3 + 0.5) / 2, 2),
        rationale: "Applies the mean radius squared to the total mass instead of summing mr² individually.",
      },
    ],
    buildWorked: (q) => {
      const I = numQ(q, "initialInertiaKgM2");
      return {
        worked: `I = Σmr² = (1.8)(0.30)² + (2.4)(0.50)² = 0.162 + 0.600 = ${fmt3(I, "kg m²")}.`,
        markCriterion: `Applies I = Σmr² to obtain ${fmt3(I, "kg m²")}.`,
      };
    },
  },
  {
    slug: "a4-rolling-sphere-speed",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 1.5,
      radiusM: 0.08,
      shape: "solid-sphere",
      inclineDeg: 22,
      heightM: 2.1,
    },
    targetQuantityKey: "bottomLinearSpeedMS",
    hiddenQuantities: ["bottomLinearSpeedMS"],
    requiredGivens: [
      { name: "heightM", value: 2.1, unit: "m", source: "either" },
    ],
    unit: "m s⁻¹",
    stem: "A uniform solid sphere (I = 2/5 mR²) is released from rest and rolls without slipping down an inclined plane through a vertical drop of h = 2.1 m. Taking g = 9.8 m s⁻², what is the linear speed of its centre of mass at the bottom?",
    buildDistractors: () => [
      {
        value: Math.sqrt(2 * 9.8 * 2.1),
        rationale: "Neglects rotational kinetic energy and uses the frictionless sliding formula v = √(2gh).",
      },
      {
        value: Math.sqrt((2 * 9.8 * 2.1) / 2),
        rationale: "Uses the hollow-hoop factor (1 + 1 = 2) instead of the solid-sphere factor (1 + 2/5 = 7/5).",
      },
      {
        value: (2 * 9.8 * 2.1) / 1.4,
        rationale: "Forgets to take the square root after solving for v².",
      },
    ],
    buildWorked: (q) => {
      const v = numQ(q, "bottomLinearSpeedMS");
      return {
        worked: `mgh = ½mv² + ½(2/5 mR²)(v/R)² = (7/10)mv² ⇒ v = √(10gh / 7) = √(10 × 9.8 × 2.1 / 7) = ${fmt3(v, "m s⁻¹")}.`,
        markCriterion: `Applies conservation of mechanical energy with g = 9.8 m s⁻² to obtain v = ${fmt3(v, "m s⁻¹")}.`,
      };
    },
  },
  {
    slug: "a4-angular-impulse-suvat",
    kind: "ib-a4-rolling-rotational-dynamics",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "pivoted-rod-torque",
      massKg: 4.0,
      radiusM: 0.4,
      shape: "solid-cylinder",
      forceN: 20,
      leverArmM: 0.4,
      forceAngleDeg: 90,
      momentOfInertiaKgM2: 1.6,
      initialOmegaRadS: 3.0,
      durationS: 4.0,
    },
    targetQuantityKey: "angularDispRad",
    hiddenQuantities: ["angularDispRad", "finalOmegaRadS", "angularAccelRadS2"],
    requiredGivens: [
      { name: "forceN", value: 20, unit: "N", source: "either" },
      { name: "leverArmM", value: 0.4, unit: "m", source: "either" },
      { name: "momentOfInertiaKgM2", value: 1.6, unit: "kg m²", source: "stem" },
      { name: "initialOmegaRadS", value: 3.0, unit: "rad s⁻¹", source: "stem" },
      { name: "durationS", value: 4.0, unit: "s", source: "stem" },
    ],
    unit: "rad",
    stem: "A flywheel of moment of inertia I = 1.6 kg m² initially rotates at ω_i = 3.0 rad s⁻¹. A tangential force F = 20 N is applied perpendicularly (θ = 90°) at radius r = 0.40 m for Δt = 4.0 s. What is the angular displacement Δθ during this 4.0 s interval?",
    buildDistractors: (q) => {
      const dth = numQ(q, "angularDispRad");
      return [
        {
          value: 0.5 * 5.0 * 16,
          rationale: "Omits the initial angular velocity term ω_i t when applying rotational kinematics.",
        },
        {
          value: 23 * 4,
          rationale: "Multiplies the final angular speed ω_f by time instead of the average angular speed (ω_f + ω_i)/2.",
        },
        {
          value: dth / 2,
          rationale: "Divides the total angular displacement erroneously by two.",
        },
      ];
    },
    buildWorked: (q) => {
      const dth = numQ(q, "angularDispRad");
      const wf = numQ(q, "finalOmegaRadS");
      return {
        worked: `τ = 20 × 0.40 = 8.0 N m, α = τ/I = 5.0 rad s⁻², ω_f = 3.0 + 5.0(4.0) = ${fmt3(wf, "rad s⁻¹")}, Δθ = ((ω_f + ω_i)/2)t = ((23 + 3)/2)(4.0) = ${fmt3(dth, "rad")}.`,
        markCriterion: `Finds ω_f and applies Δθ = ((ω_f + ω_i)/2)t to obtain ${fmt3(dth, "rad")}.`,
      };
    },
  },

  /* --- Plugin 3: B.1 Thermal Energy Transfers (4 quant MCQs) --- */
  {
    slug: "b1-single-slab-heat-rate",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "single-slab",
      hotTempK: 298,
      coldTempK: 274,
      areaM2: 2.0,
      thickness1M: 0.008,
      k1WmK: 0.84,
      material1Label: "Window glass",
    },
    targetQuantityKey: "singleHeatRateW",
    hiddenQuantities: ["singleHeatRateW"],
    requiredGivens: [
      { name: "hotTempK", value: 298, unit: "K", source: "either" },
      { name: "coldTempK", value: 274, unit: "K", source: "either" },
      { name: "areaM2", value: 2.0, unit: "m²", source: "either" },
      { name: "thickness1M", value: 0.008, unit: "m", source: "either" },
      { name: "k1WmK", value: 0.84, unit: "W m⁻¹ K⁻¹", source: "either" },
    ],
    unit: "W",
    stem: "A uniform glass window pane has area A = 2.0 m², thickness Δx = 0.0080 m, and thermal conductivity k = 0.84 W m⁻¹ K⁻¹. Its inner face is at 298 K and its outer face is at 274 K. What is the steady-state rate of thermal energy conduction ΔQ/Δt through the glass?",
    buildDistractors: (q) => {
      const p = numQ(q, "singleHeatRateW");
      return [
        {
          value: p / 1000,
          rationale: "Substitutes thickness in millimetres (8.0) instead of converting to metres (0.0080 m).",
        },
        {
          value: 0.84 * 2.0 * 24 * 0.008,
          rationale: "Multiplies by thickness Δx instead of dividing by Δx in Fourier's law.",
        },
        {
          value: p / 2,
          rationale: "Omits the cross-sectional area factor A = 2.0 m².",
        },
      ];
    },
    buildWorked: (q) => {
      const p = numQ(q, "singleHeatRateW");
      return {
        worked: `ΔQ/Δt = kA(ΔT/Δx) = 0.84 × 2.0 × (298 − 274) / 0.0080 = ${fmt3(p, "W")}.`,
        markCriterion: `Applies ΔQ/Δt = kA(ΔT/Δx) to obtain ${fmt3(p, "W")}.`,
      };
    },
  },
  {
    slug: "b1-composite-interface-temp",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 360,
      coldTempK: 280,
      areaM2: 0.5,
      thickness1M: 0.1,
      k1WmK: 150,
      thickness2M: 0.1,
      k2WmK: 50,
      material1Label: "Alloy A",
      material2Label: "Alloy B",
    },
    targetQuantityKey: "interfaceTempK",
    hiddenQuantities: ["interfaceTempK"],
    requiredGivens: [
      { name: "hotTempK", value: 360, unit: "K", source: "either" },
      { name: "coldTempK", value: 280, unit: "K", source: "either" },
      { name: "thickness1M", value: 0.1, unit: "m", source: "either" },
      { name: "k1WmK", value: 150, unit: "W m⁻¹ K⁻¹", source: "either" },
      { name: "thickness2M", value: 0.1, unit: "m", source: "either" },
      { name: "k2WmK", value: 50, unit: "W m⁻¹ K⁻¹", source: "either" },
    ],
    unit: "K",
    stem: "Two slabs of identical thickness Δx₁ = Δx₂ = 0.10 m and identical area A = 0.50 m² are joined in thermal series between 360 K and 280 K. Layer 1 has k₁ = 150 W m⁻¹ K⁻¹ and Layer 2 has k₂ = 50 W m⁻¹ K⁻¹. What is the steady-state interface temperature T_int?",
    buildDistractors: () => [
      {
        value: 320,
        rationale: "Takes the simple midpoint average (360 + 280)/2, ignoring the unequal thermal conductivities.",
      },
      {
        value: 300,
        rationale: "Assigns the larger temperature drop to the higher-conductivity slab instead of the lower-conductivity slab.",
      },
      {
        value: 350,
        rationale: "Misweights the thermal conductance ratio when balancing k₁(T_H − T_int) = k₂(T_int − T_C).",
      },
    ],
    buildWorked: (q) => {
      const tint = numQ(q, "interfaceTempK");
      return {
        worked: `In steady state k₁(T_H − T_int)/Δx = k₂(T_int − T_C)/Δx ⇒ 150(360 − T_int) = 50(T_int − 280) ⇒ 3(360 − T_int) = T_int − 280 ⇒ T_int = ${fmt3(tint, "K")}.`,
        markCriterion: `Equates heat rates across both layers to obtain T_int = ${fmt3(tint, "K")}.`,
      };
    },
  },
  {
    slug: "b1-composite-heat-rate",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 298,
      coldTempK: 273,
      areaM2: 6.0,
      thickness1M: 0.15,
      k1WmK: 0.75,
      thickness2M: 0.05,
      k2WmK: 0.04,
      material1Label: "Brick",
      material2Label: "Foam",
    },
    targetQuantityKey: "compositeHeatRateW",
    hiddenQuantities: ["compositeHeatRateW", "interfaceTempK"],
    requiredGivens: [
      { name: "hotTempK", value: 298, unit: "K", source: "either" },
      { name: "coldTempK", value: 273, unit: "K", source: "either" },
      { name: "areaM2", value: 6.0, unit: "m²", source: "either" },
      { name: "thickness1M", value: 0.15, unit: "m", source: "either" },
      { name: "k1WmK", value: 0.75, unit: "W m⁻¹ K⁻¹", source: "either" },
      { name: "thickness2M", value: 0.05, unit: "m", source: "either" },
      { name: "k2WmK", value: 0.04, unit: "W m⁻¹ K⁻¹", source: "either" },
    ],
    unit: "W",
    stem: "A composite wall of area A = 6.0 m² separates a 298 K room from 273 K outside air. It consists of 0.15 m of brick (k₁ = 0.75 W m⁻¹ K⁻¹) in series with 0.050 m of foam (k₂ = 0.040 W m⁻¹ K⁻¹). What is the steady-state rate of heat loss ΔQ/Δt through the wall?",
    buildDistractors: (q) => {
      const p = numQ(q, "compositeHeatRateW");
      return [
        {
          value: (0.75 * 6.0 * 25) / 0.15,
          rationale: "Calculates heat flow through the brick layer alone while ignoring the insulating foam.",
        },
        {
          value: (0.04 * 6.0 * 25) / 0.05 + (0.75 * 6.0 * 25) / 0.15,
          rationale: "Adds individual layer heat rates in parallel rather than combining thermal resistances in series.",
        },
        {
          value: p / 6.0,
          rationale: "Computes heat flux per square metre without multiplying by wall area A = 6.0 m².",
        },
      ];
    },
    buildWorked: (q) => {
      const p = numQ(q, "compositeHeatRateW");
      return {
        worked: `Series thermal resistance per unit area = Δx₁/k₁ + Δx₂/k₂ = 0.20 + 1.25 = 1.45 m² K W⁻¹. Thus ΔQ/Δt = AΔT / 1.45 = (6.0 × 25) / 1.45 = ${fmt3(p, "W")}.`,
        markCriterion: `Combines series layers correctly to obtain ΔQ/Δt = ${fmt3(p, "W")}.`,
      };
    },
  },
  {
    slug: "b1-stellar-luminosity-lsun",
    kind: "ib-b1-thermal-conduction-convection",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "convection-phase-stellar",
      hotTempK: 350,
      coldTempK: 295,
      areaM2: 1.0,
      thickness1M: 0.1,
      k1WmK: 1.0,
      starRadiusM: 1.2e9,
      starTempK: 7200,
      starDistanceM: 3.0e17,
    },
    targetQuantityKey: "starLuminositySolar",
    hiddenQuantities: ["starLuminositySolar", "starLuminosityW"],
    requiredGivens: [
      { name: "starRadiusM", value: 1.2e9, unit: "m", source: "stem" },
      { name: "starTempK", value: 7200, unit: "K", source: "stem" },
    ],
    unit: "$L_{\\odot}$",
    stem: "A main-sequence star radiates as a blackbody with radius R = 1.20 × 10⁹ m and surface temperature T = 7200 K. Taking σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴ and solar luminosity $L_{\\odot} = 3.83 \\times 10^{26}$ W, what is the star's luminosity expressed in solar luminosities?",
    buildDistractors: (q) => {
      const lSun = numQ(q, "starLuminositySolar");
      return [
        {
          value: lSun / 4,
          rationale: "Uses disc area πR² instead of spherical surface area 4πR² in Stefan-Boltzmann's law.",
        },
        {
          value: lSun * 2,
          rationale: "Introduces an erroneous factor of two when computing spherical surface area.",
        },
        {
          value: lSun / 7200,
          rationale: "Applies T³ instead of T⁴ in L = 4πR²σT⁴.",
        },
      ];
    },
    buildWorked: (q) => {
      const lW = numQ(q, "starLuminosityW");
      const lSun = numQ(q, "starLuminositySolar");
      return {
        worked: `L = 4πR²σT⁴ = 4π(1.20 × 10⁹)²(5.67 × 10⁻⁸)(7200)⁴ = ${fmt3(lW, "W")}. Dividing by 3.83 × 10²⁶ W gives ${fmt3(lSun)} $L_{\\odot}$.`,
        markCriterion: `Applies L = 4πR²σT⁴ and divides by solar luminosity to obtain ${fmt3(lSun)} $L_{\\odot}$.`,
      };
    },
  },

  /* --- Plugin 4: B.4 Entropy & Second Law (4 quant MCQs) --- */
  {
    slug: "b4-combinatorial-omega",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 8,
      state1LeftCount: 7,
      state2LeftCount: 4,
      modelLabel: "Eight-Coin Combinatorial Model",
    },
    targetQuantityKey: "microstatesState2",
    hiddenQuantities: ["microstatesState2"],
    requiredGivens: [
      { name: "totalParticlesN", value: 8, source: "either" },
      { name: "state2LeftCount", value: 4, source: "either" },
    ],
    stem: "In a simple combinatorial entropy model, N = 8 distinguishable coins are tossed simultaneously. How many distinct microstates Ω correspond to the macrostate with exactly 4 heads and 4 tails?",
    buildDistractors: () => [
      {
        value: 256,
        rationale: "Computes total microstates 2⁸ across all macrostates instead of the specific (4, 4) macrostate.",
      },
      {
        value: 16,
        rationale: "Multiplies 4 × 4 instead of evaluating the binomial coefficient 8! / (4! 4!).",
      },
      {
        value: 56,
        rationale: "Evaluates 8! / (5! 3!) corresponding to a (5, 3) split rather than (4, 4).",
      },
    ],
    buildWorked: (q) => {
      const om2 = numQ(q, "microstatesState2");
      return {
        worked: `Ω = 8! / (4! 4!) = (8 × 7 × 6 × 5) / (4 × 3 × 2 × 1) = ${fmt3(om2)}.`,
        markCriterion: `Evaluates 8! / (4! 4!) = ${fmt3(om2)}.`,
      };
    },
  },
  {
    slug: "b4-boltzmann-entropy-change",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 10,
      state1LeftCount: 8,
      state2LeftCount: 5,
      modelLabel: "Two-Chamber Gas Particles",
    },
    targetQuantityKey: "deltaEntropyInKb",
    hiddenQuantities: [
      "deltaEntropyInKb",
      "deltaEntropyJK",
      "microstatesState1",
      "microstatesState2",
    ],
    requiredGivens: [
      { name: "totalParticlesN", value: 10, source: "either" },
      { name: "state1LeftCount", value: 8, source: "either" },
      { name: "state2LeftCount", value: 5, source: "either" },
    ],
    unit: "$k_{\\text{B}}$",
    stem: "Ten distinguishable particles in an isolated two-chamber box evolve from Macrostate 1 (8 left, 2 right) to Macrostate 2 (5 left, 5 right). Using S = $k_{\\text{B}}$ ln Ω, what is the statistical entropy change ΔS = S₂ − S₁ expressed as a multiple of $k_{\\text{B}}$?",
    buildDistractors: (q) => {
      const dsKb = numQ(q, "deltaEntropyInKb");
      const s2Kb = numQ(q, "entropyState2InKb");
      return [
        {
          value: s2Kb,
          rationale: "Computes absolute entropy S₂ = k_B ln Ω₂ instead of the change ΔS = k_B ln(Ω₂/Ω₁).",
        },
        {
          value: dsKb / Math.LN10,
          rationale: "Uses base-10 logarithm log₁₀ instead of natural logarithm ln in Boltzmann's formula.",
        },
        {
          value: 252 - 45,
          rationale: "Takes the raw difference (Ω₂ − Ω₁) without applying the natural logarithm.",
        },
      ];
    },
    buildWorked: (q) => {
      const dsKb = numQ(q, "deltaEntropyInKb");
      const dsSi = numQ(q, "deltaEntropyJK");
      return {
        worked: `Ω₁ = 10!/(8!2!) = 45 and Ω₂ = 10!/(5!5!) = 252. ΔS = $k_{\\text{B}}$ ln(252 / 45) = ${fmt3(dsKb)} $k_{\\text{B}}$ (which equals ${fmt3(dsSi, "J K⁻¹")}).`,
        markCriterion: `Applies ΔS = k_B ln(Ω₂/Ω₁) to obtain ${fmt3(dsKb)} $k_{\\text{B}}$ (${fmt3(dsSi, "J K⁻¹")}).`,
      };
    },
  },
  {
    slug: "b4-two-reservoir-universe-entropy",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 750,
      coldTempK: 300,
      heatTransferJ: 4500,
    },
    targetQuantityKey: "deltaSUniverseJK",
    hiddenQuantities: ["deltaSUniverseJK", "deltaSHotJK", "deltaSColdJK"],
    requiredGivens: [
      { name: "hotTempK", value: 750, unit: "K", source: "either" },
      { name: "coldTempK", value: 300, unit: "K", source: "either" },
      { name: "heatTransferJ", value: 4500, unit: "J", source: "either" },
    ],
    unit: "J K⁻¹",
    stem: "Inside an isolated boundary, 4500 J of thermal energy conducts irreversibly from a hot reservoir at T_H = 750 K to a cold reservoir at T_C = 300 K. What is the net entropy change of the isolated system ΔS_univ?",
    buildDistractors: (q) => {
      const dsC = numQ(q, "deltaSColdJK");
      const dsH = Math.abs(numQ(q, "deltaSHotJK"));
      return [
        {
          value: dsC + dsH,
          rationale: "Adds the magnitudes |ΔS_H| + |ΔS_C| instead of accounting for the negative sign of heat leaving T_H.",
        },
        {
          value: dsC,
          rationale: "Computes only the cold reservoir entropy gain Q/T_C and omits −Q/T_H.",
        },
        {
          value: 4500 / (750 - 300),
          rationale: "Divides Q by (T_H − T_C) rather than evaluating Q(1/T_C − 1/T_H).",
        },
      ];
    },
    buildWorked: (q) => {
      const dsU = numQ(q, "deltaSUniverseJK");
      return {
        worked: `ΔS_univ = −Q/T_H + Q/T_C = −4500/750 + 4500/300 = −6.0 + 15.0 = ${fmt3(dsU, "J K⁻¹")}.`,
        markCriterion: `Applies ΔS_univ = Q(1/T_C − 1/T_H) to obtain ${fmt3(dsU, "J K⁻¹")}.`,
      };
    },
  },
  {
    slug: "b4-clausius-first-law-work",
    kind: "ib-b4-entropy-microstates-second-law",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 640,
      coldTempK: 320,
      heatTransferJ: 3600,
      gasWorkByGasJ: 1450,
    },
    targetQuantityKey: "firstLawDeltaUJ",
    hiddenQuantities: ["firstLawDeltaUJ"],
    requiredGivens: [
      { name: "heatTransferJ", value: 3600, unit: "J", source: "either" },
      { name: "gasWorkByGasJ", value: 1450, unit: "J", source: "stem" },
    ],
    unit: "J",
    stem: "A monatomic ideal gas absorbs Q = 3600 J of thermal energy from a hot reservoir while expanding to do W = 1450 J of work on its surroundings. Using the IB Clausius convention Q = ΔU + W, what is the change in internal energy ΔU of the gas?",
    buildDistractors: () => [
      {
        value: 3600 + 1450,
        rationale: "Uses the wrong work sign convention and adds W instead of subtracting work done by the gas.",
      },
      {
        value: -2150,
        rationale: "Reverses the sign of ΔU during net energy gain.",
      },
      {
        value: 1450,
        rationale: "Confuses work done by the gas W with internal energy change ΔU.",
      },
    ],
    buildWorked: (q) => {
      const du = numQ(q, "firstLawDeltaUJ");
      return {
        worked: `In Clausius convention Q = ΔU + W (W > 0 for expansion): ΔU = Q − W = 3600 − 1450 = ${fmt3(du, "J")}.`,
        markCriterion: `Applies Clausius Q = ΔU + W with W = +1450 J to obtain ΔU = ${fmt3(du, "J")}.`,
      };
    },
  },

  /* --- Plugin 5: A.5 Minkowski & Galilean Relativity (4 quant MCQs) --- */
  {
    slug: "a5-minkowski-axis-angle",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.72,
      event1X: 2.0,
      event1Ct: 4.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "axisAngleDeg",
    hiddenQuantities: ["axisAngleDeg"],
    requiredGivens: [{ name: "beta", value: 0.72, source: "either" }],
    unit: "°",
    stem: "A spacecraft frame S′ travels at constant speed v = 0.72c relative to frame S. On a 1:1 Minkowski diagram (ct vs x), what is the angle θ between the ct axis and the tilted ct′ axis?",
    buildDistractors: () => [
      {
        value: (Math.asin(0.72) * 180) / Math.PI,
        rationale: "Applies sin θ = v/c instead of tan θ = v/c.",
      },
      {
        value: 90 - (Math.atan(0.72) * 180) / Math.PI,
        rationale: "Computes the complementary angle measured from the x axis rather than the ct axis.",
      },
      {
        value: 45 * 0.72,
        rationale: "Assumes the axis tilt angle scales linearly as 45° × (v/c) instead of arctan(v/c).",
      },
    ],
    buildWorked: (q) => {
      const ang = numQ(q, "axisAngleDeg");
      return {
        worked: `tan θ = v/c = 0.72 ⇒ θ = arctan(0.72) = ${fmt3(ang, "°")}.`,
        markCriterion: `Applies tan θ = v/c to obtain θ = ${fmt3(ang, "°")}.`,
      };
    },
  },
  {
    slug: "a5-lorentz-event-xprime",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.6,
      event1X: 5.0,
      event1Ct: 3.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "event1XPrime",
    hiddenQuantities: ["event1XPrime", "event1GalileanXPrime"],
    requiredGivens: [
      { name: "beta", value: 0.6, source: "either" },
      { name: "event1X", value: 5.0, unit: "ls", source: "either" },
      { name: "event1Ct", value: 3.0, unit: "ls", source: "either" },
    ],
    unit: "ls",
    stem: "Frame S′ moves in the +x direction at v = 0.60c (γ = 1.25) relative to frame S, with origins coinciding at t = t′ = 0. Event A occurs at x = 5.0 ls and ct = 3.0 ls in frame S. What is the Lorentz-transformed coordinate x′ of Event A in frame S′?",
    buildDistractors: (q) => {
      const xGal = numQ(q, "event1GalileanXPrime");
      return [
        {
          value: xGal,
          rationale: "Applies the Galilean formula x′ = x − vt without multiplying by the Lorentz factor γ = 1.25.",
        },
        {
          value: 1.25 * (5.0 + 0.6 * 3.0),
          rationale: "Uses a plus sign instead of a minus sign in x′ = γ(x − βct).",
        },
        {
          value: xGal / 1.25,
          rationale: "Divides by γ instead of multiplying by γ in the Lorentz coordinate transformation.",
        },
      ];
    },
    buildWorked: (q) => {
      const xp = numQ(q, "event1XPrime");
      return {
        worked: `x′ = γ(x − βct) = 1.25 × (5.0 − 0.60 × 3.0) = 1.25 × 3.2 = ${fmt3(xp, "ls")}.`,
        markCriterion: `Applies x′ = γ(x − vt) to obtain ${fmt3(xp, "ls")}.`,
      };
    },
  },
  {
    slug: "a5-invariant-spacetime-interval",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.6,
      event1X: 1.0,
      event1Ct: 2.0,
      event2X: 4.0,
      event2Ct: 7.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "pairIntervalSq",
    hiddenQuantities: ["pairIntervalSq"],
    requiredGivens: [
      { name: "event1X", value: 1.0, unit: "ls", source: "either" },
      { name: "event1Ct", value: 2.0, unit: "ls", source: "either" },
      { name: "event2X", value: 4.0, unit: "ls", source: "either" },
      { name: "event2Ct", value: 7.0, unit: "ls", source: "either" },
    ],
    unit: "ls²",
    stem: "In inertial frame S, Event A occurs at (x = 1.0 ls, ct = 2.0 ls) and Event B occurs at (x = 4.0 ls, ct = 7.0 ls). What is the invariant squared spacetime interval (Δs)² = (cΔt)² − (Δx)² measured by any inertial observer?",
    buildDistractors: () => [
      {
        value: 25 + 9,
        rationale: "Uses a Euclidean plus sign (cΔt)² + (Δx)² instead of the Minkowski minus sign.",
      },
      {
        value: 5 - 3,
        rationale: "Subtracts cΔt − Δx without squaring each coordinate separation.",
      },
      {
        value: 4,
        rationale: "Takes the square root Δs instead of reporting the requested squared interval (Δs)².",
      },
    ],
    buildWorked: (q) => {
      const ds2 = numQ(q, "pairIntervalSq");
      return {
        worked: `cΔt = 7.0 − 2.0 = 5.0 ls, Δx = 4.0 − 1.0 = 3.0 ls. (Δs)² = (5.0)² − (3.0)² = 25 − 9 = ${fmt3(ds2, "ls²")}.`,
        markCriterion: `Evaluates (Δs)² = (cΔt)² − (Δx)² = ${fmt3(ds2, "ls²")}.`,
      };
    },
  },
  {
    slug: "a5-relativistic-velocity-addition",
    kind: "ib-a5-minkowski-events-galilean",
    difficulty: "higher",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "galilean-vs-lorentz",
      beta: 0.5,
      event1X: 3.0,
      event1Ct: 4.0,
      particleSpeedBeta: 0.9,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    targetQuantityKey: "lorentzUPrimeBeta",
    hiddenQuantities: ["lorentzUPrimeBeta", "galileanUPrimeBeta"],
    requiredGivens: [
      { name: "beta", value: 0.5, source: "either" },
      { name: "particleSpeedBeta", value: 0.9, source: "stem" },
    ],
    unit: "c",
    stem: "Relative to a space station frame S, a shuttle S′ moves along +x at v = 0.50c while a fast particle travels in the same +x direction at u = 0.90c. What is the particle's velocity u′ measured in the shuttle frame S′?",
    buildDistractors: (q) => {
      const uGal = numQ(q, "galileanUPrimeBeta");
      const uApp = numQ(q, "lorentzApproachBeta");
      return [
        {
          value: uGal,
          rationale: "Applies classical Galilean subtraction u′ = u − v without the relativistic denominator (1 − uv/c²).",
        },
        {
          value: uApp,
          rationale: "Adds velocities instead of subtracting when both motions share the +x direction.",
        },
        {
          value: (0.9 - 0.5) / (1 + 0.9 * 0.5),
          rationale: "Uses a plus sign in the denominator (1 + uv/c²) instead of (1 − uv/c²).",
        },
      ];
    },
    buildWorked: (q) => {
      const up = numQ(q, "lorentzUPrimeBeta");
      return {
        worked: `u′/c = (0.90 − 0.50) / (1 − 0.90 × 0.50) = 0.40 / 0.55 = ${fmt3(up, "c")}.`,
        markCriterion: `Applies u′ = (u − v)/(1 − uv/c²) to obtain ${fmt3(up, "c")}.`,
      };
    },
  },

  /* --- Plugin 6: Tools 1-3 Paper 1B Suite (4 quant MCQs) --- */
  {
    slug: "tools-gradient-uncertainty",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "standard",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Current I (A)",
      yLabel: "Potential difference V (V)",
      experimentContext: "IB Paper 1B Ohmic Resistor V–I Extreme Lines",
      points: [
        { x: 0.2, y: 2.0, dy: 0.3 },
        { x: 0.4, y: 3.6, dy: 0.3 },
        { x: 0.6, y: 5.2, dy: 0.3 },
        { x: 0.8, y: 6.8, dy: 0.3 },
        { x: 1.0, y: 8.4, dy: 0.3 },
      ],
    },
    targetQuantityKey: "gradientUncertainty",
    hiddenQuantities: [
      "gradientUncertainty",
      "maxGradient",
      "minGradient",
      "bestGradient",
    ],
    requiredGivens: [
      { name: "xFirst", value: 0.2, unit: "A", source: "either" },
      { name: "yFirst", value: 2.0, unit: "V", source: "either" },
      { name: "xLast", value: 1.0, unit: "A", source: "either" },
      { name: "yLast", value: 8.4, unit: "V", source: "either" },
      { name: "dy", value: 0.3, unit: "V", source: "either" },
    ],
    unit: "Ω",
    stem: "An IB Paper 1B V–I graph spans from (0.20 A, 2.00 ± 0.30 V) to (1.00 A, 8.40 ± 0.30 V), with all intermediate uncertainty bars straddling the dashed maximum and minimum gradient lines anchored at the endpoint bars. What is the absolute uncertainty Δm in the gradient?",
    buildDistractors: (q) => {
      const dm = numQ(q, "gradientUncertainty");
      const mMax = numQ(q, "maxGradient");
      return [
        {
          value: dm * 2,
          rationale: "Reports the full range (m_max − m_min) without dividing by two.",
        },
        {
          value: mMax,
          rationale: "Reports the maximum gradient m_max itself instead of the half-range uncertainty.",
        },
        {
          value: 0.3 / 0.8,
          rationale: "Uses only one endpoint uncertainty Δy instead of 2Δy across opposite bar ends.",
        },
      ];
    },
    buildWorked: (q) => {
      const mMax = numQ(q, "maxGradient");
      const mMin = numQ(q, "minGradient");
      const dm = numQ(q, "gradientUncertainty");
      return {
        worked: `m_max = (8.70 − 1.70)/0.80 = ${fmt3(mMax, "Ω")}, m_min = (8.10 − 2.30)/0.80 = ${fmt3(mMin, "Ω")}. Δm = (m_max − m_min)/2 = ${fmt3(dm, "Ω")}.`,
        markCriterion: `Computes Δm = (m_max − m_min)/2 = ${fmt3(dm, "Ω")}.`,
      };
    },
  },
  {
    slug: "tools-intercept-uncertainty",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "higher",
    questionStyle: "experimental",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Temperature θ (°C)",
      yLabel: "Resistance R (Ω)",
      experimentContext: "IB Paper 1B Wire Resistance vs Temperature Intercept",
      points: [
        { x: 20, y: 12.0, dy: 0.6 },
        { x: 40, y: 14.0, dy: 0.6 },
        { x: 60, y: 16.0, dy: 0.6 },
        { x: 80, y: 18.0, dy: 0.6 },
        { x: 100, y: 20.0, dy: 0.6 },
      ],
    },
    targetQuantityKey: "yInterceptUncertainty",
    hiddenQuantities: [
      "yInterceptUncertainty",
      "maxLineIntercept",
      "minLineIntercept",
      "bestIntercept",
    ],
    requiredGivens: [
      { name: "xFirst", value: 20, unit: "°C", source: "either" },
      { name: "yFirst", value: 12.0, unit: "Ω", source: "either" },
      { name: "xLast", value: 100, unit: "°C", source: "either" },
      { name: "yLast", value: 20.0, unit: "Ω", source: "either" },
      { name: "dy", value: 0.6, unit: "Ω", source: "either" },
    ],
    unit: "Ω",
    stem: "Resistance R of a metal wire is plotted against temperature θ from (20 °C, 12.0 ± 0.6 Ω) to (100 °C, 20.0 ± 0.6 Ω). Using the dashed maximum and minimum gradient lines passing through opposite ends of the first and last uncertainty bars, what is the uncertainty Δc in the vertical intercept at θ = 0 °C?",
    buildDistractors: (q) => {
      const dc = numQ(q, "yInterceptUncertainty");
      return [
        {
          value: dc * 2,
          rationale: "Calculates the full intercept spread (c_max − c_min) without dividing by two.",
        },
        {
          value: 0.6,
          rationale: "Assumes the y-intercept uncertainty equals the single-point bar Δy without accounting for extrapolation back to θ = 0 °C.",
        },
        {
          value: 10.0,
          rationale: "Reports the best-fit y-intercept value itself instead of its uncertainty Δc.",
        },
      ];
    },
    buildWorked: (q) => {
      const cLow = numQ(q, "maxLineIntercept");
      const cHigh = numQ(q, "minLineIntercept");
      const dc = numQ(q, "yInterceptUncertainty");
      return {
        worked: `m_max = (20.6 − 11.4)/80 = 0.115 Ω °C⁻¹ ⇒ c_min = 11.4 − 0.115(20) = ${fmt3(cLow, "Ω")}; m_min = (19.4 − 12.6)/80 = 0.085 Ω °C⁻¹ ⇒ c_max = 12.6 − 0.085(20) = ${fmt3(cHigh, "Ω")}. Δc = (c_max − c_min)/2 = ${fmt3(dc, "Ω")}.`,
        markCriterion: `Extrapolates both extreme lines to θ = 0 °C and computes Δc = ${fmt3(dc, "Ω")}.`,
      };
    },
  },
  {
    slug: "tools-power-uncertainty-prop",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "standard",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "tool2-sensor-and-nonsi",
      xLabel: "Radius squared r² (cm²)",
      yLabel: "Volume V (cm³)",
      experimentContext: "IB Tool 3 Compound Power Uncertainty Propagation",
      sensorRateHz: 50,
      valueA: 8.0,
      uncA: 0.24,
      valueB: 2.5,
      uncB: 0.05,
      powerB: 3,
      points: [
        { x: 1.0, y: 4.0, dy: 0.4 },
        { x: 2.0, y: 8.0, dy: 0.4 },
        { x: 3.0, y: 12.0, dy: 0.4 },
        { x: 4.0, y: 16.0, dy: 0.4 },
      ],
    },
    targetQuantityKey: "propagatedPctUnc",
    hiddenQuantities: ["propagatedPctUnc", "propagatedFracUnc"],
    requiredGivens: [
      { name: "valueA", value: 8.0, source: "stem" },
      { name: "uncA", value: 0.24, source: "stem" },
      { name: "valueB", value: 2.5, source: "stem" },
      { name: "uncB", value: 0.05, source: "stem" },
    ],
    unit: "%",
    stem: "A physical quantity is calculated using Q = a b³ from measured values a = 8.00 ± 0.24 and b = 2.50 ± 0.05. Applying the IB Data Booklet uncertainty propagation rules, what is the percentage uncertainty in Q?",
    buildDistractors: () => [
      {
        value: 5.0,
        rationale: "Adds percentage uncertainties (3% + 2%) without multiplying Δb/b by the power |n| = 3.",
      },
      {
        value: 11.0,
        rationale: "Cubes the percentage uncertainty of b (2³ = 8%) instead of multiplying by 3.",
      },
      {
        value: 3.0 + 0.05 * 3,
        rationale: "Mixes percentage uncertainty for a with raw absolute uncertainty for b.",
      },
    ],
    buildWorked: (q) => {
      const pct = numQ(q, "propagatedPctUnc");
      return {
        worked: `ΔQ/Q = Δa/a + 3(Δb/b) = (0.24/8.00) + 3(0.05/2.50) = 0.030 + 3(0.020) = 0.090 = ${fmt3(pct, "%")}.`,
        markCriterion: `Propagates Δa/a + 3(Δb/b) to obtain ${fmt3(pct, "%")}.`,
      };
    },
  },
  {
    slug: "tools-nonsi-conversion-pc",
    kind: "ib-tools-paper1b-experiment-suite",
    difficulty: "foundation",
    questionStyle: "calculation",
    scenarioSpec: {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "tool2-sensor-and-nonsi",
      xLabel: "Parallax p (arcsec)",
      yLabel: "Inverse distance (pc⁻¹)",
      experimentContext: "IB Tool 3 Non-SI Astronomical Distance Conversion",
      sensorRateHz: 10,
      nonSiValue: 4.2,
      nonSiUnit: "pc",
      points: [
        { x: 0.1, y: 0.1, dy: 0.02 },
        { x: 0.2, y: 0.2, dy: 0.02 },
        { x: 0.3, y: 0.3, dy: 0.02 },
        { x: 0.4, y: 0.4, dy: 0.02 },
      ],
    },
    targetQuantityKey: "convertedSiValue",
    hiddenQuantities: ["convertedSiValue"],
    requiredGivens: [
      { name: "nonSiValue", value: 4.2, unit: "pc", source: "stem" },
    ],
    unit: "m",
    stem: "A nearby star lies at a distance of 4.20 pc from Earth. Using the IB Data Booklet conversion 1 pc = 3.09 × 10¹⁶ m, what is this distance expressed in metres?",
    buildDistractors: (q) => {
      const mVal = numQ(q, "convertedSiValue");
      return [
        {
          value: 4.2 * 9.46e15,
          rationale: "Applies the light-year conversion (9.46 × 10¹⁵ m) instead of parsecs (3.09 × 10¹⁶ m).",
        },
        {
          value: 3.09e16 / 4.2,
          rationale: "Divides 3.09 × 10¹⁶ m by 4.20 instead of multiplying.",
        },
        {
          value: mVal * 10,
          rationale: "Makes a power-of-ten slip when multiplying in scientific notation.",
        },
      ];
    },
    buildWorked: (q) => {
      const mVal = numQ(q, "convertedSiValue");
      return {
        worked: `d = 4.20 × (3.09 × 10¹⁶ m) = ${fmt3(mVal, "m")}.`,
        markCriterion: `Multiplies 4.20 pc by 3.09 × 10¹⁶ m pc⁻¹ to obtain ${fmt3(mVal, "m")}.`,
      };
    },
  },
];

/* ========================================================================== */
/*  BANK 3: 24 STRUCTURED IB PAPER 2 & PAPER 1B QUESTIONS (4 PER PLUGIN)      */
/* ========================================================================== */

function buildStructuredQuestions(
  startSeed: number,
  model: string,
): CandidateQuestionInput[] {
  const out: CandidateQuestionInput[] = [];
  let seed = startSeed;
  const nextSeed = () => {
    const s = seed;
    seed += 1;
    return s;
  };

  /* ------------------------------------------------------------------------ */
  /*  Plugin 1 Structured: B.2 Greenhouse Effect (4 Paper 2 items: 9,8,6,9m)  */
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    };
    const q = solveKind("ib-b2-greenhouse-albedo-balance", spec);
    const absI = numQ(q, "absorbedIntensityWm2");
    const t0 = numQ(q, "bareBlackbodyTempK");
    const ts = numQ(q, "oneLayerSurfaceTempK");
    const dt = numQ(q, "greenhouseWarmingDeltaK");
    const irA = strQ(q, "irResonanceMechanismAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b2-earth-balance`,
      conceptId: KIND_META["ib-b2-greenhouse-albedo-balance"].conceptId,
      templateArchetype: "ib-b2-greenhouse-albedo-balance",
      seed: nextSeed(),
      syllabi: ibTag("ib-b2-greenhouse-albedo-balance"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b2-greenhouse-albedo-balance"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "absorbedIntensityWm2",
        "bareBlackbodyTempK",
        "oneLayerSurfaceTempK",
        "greenhouseWarmingDeltaK",
      ],
      requiredGivens: [
        { name: "solarConstantWm2", value: 1360, unit: "W m⁻²", source: "either" },
        { name: "albedo", value: 0.3, source: "either" },
        { name: "emissivity", value: 0.78, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Paper Two extended radiative energy balance for a planet with a single infrared-absorbing atmospheric layer",
        subpartStrategy: [
          "Calculate mean absorbed solar intensity over the spherical surface",
          "Calculate bare-planet blackbody equilibrium temperature",
          "Determine equilibrium surface temperature and greenhouse warming with atmospheric emissivity",
          "Explain molecular infrared resonance absorption and isotropic re-emission",
        ],
      },
      stem: "Earth is modelled using the one-layer radiative energy balance shown, with solar constant S = 1360 W m⁻², global albedo α = 0.30, and atmospheric infrared emissivity e = 0.78. The atmosphere is transparent to short-wave solar radiation, while Earth's surface radiates as an ideal blackbody (σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the mean solar radiation intensity absorbed by Earth's surface.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "absorbedIntensityWm2",
          expectedAnswer: fmt3(absI, "W m⁻²"),
          workingSteps: [
            `Mean incoming intensity = S/4 = 1360 / 4 = 340 W m⁻²`,
            `Absorbed intensity = (1 − 0.30) × 340 = ${fmt3(absI, "W m⁻²")}`,
          ],
        },
        {
          partId: "b",
          prompt: "Determine the equilibrium temperature T₀ of Earth if the atmosphere were completely absent (e = 0).",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "bareBlackbodyTempK",
          expectedAnswer: fmt3(t0, "K"),
          workingSteps: [
            `σT₀⁴ = ${fmt3(absI, "W m⁻²")}`,
            `T₀ = (${fmt3(absI)} / 5.67 × 10⁻⁸)^(1/4) = ${fmt3(t0, "K")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Using top-of-atmosphere balance (1 − e/2)σT_s⁴ = (1 − α)(S/4), calculate the equilibrium surface temperature T_s.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "oneLayerSurfaceTempK",
          expectedAnswer: fmt3(ts, "K"),
          workingSteps: [
            `1 − e/2 = 1 − 0.39 = 0.61`,
            `T_s = (238 / (0.61 × 5.67 × 10⁻⁸))^(1/4) = ${fmt3(ts, "K")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Deduce the greenhouse warming ΔT = T_s − T₀ produced by this atmospheric layer.",
          marks: 1,
          dependsOnPartIds: ["b", "c"],
          targetMode: "quantitative",
          targetQuantityKey: "greenhouseWarmingDeltaK",
          expectedAnswer: fmt3(dt, "K"),
          workingSteps: [`ΔT = ${fmt3(ts)} − ${fmt3(t0)} = ${fmt3(dt, "K")}`],
        },
        {
          partId: "e",
          prompt: "Explain, in terms of molecular energy levels and resonance, how greenhouse gases maintain this higher equilibrium surface temperature.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "irResonanceMechanismAnchor",
          expectedAnswer: `${irA}.`,
          workingSteps: [irA],
        },
      ],
      workedSolution: `(a) ${fmt3(absI, "W m⁻²")}. (b) T₀ = ${fmt3(t0, "K")}. (c) T_s = ${fmt3(ts, "K")}. (d) ΔT = ${fmt3(dt, "K")}. (e) ${irA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies (1 − α)(S/4) with α = 0.30 and S = 1360 W m⁻².", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains absorbed intensity = ${fmt3(absI, "W m⁻²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Equates σT₀⁴ to absorbed solar intensity.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains bare-planet temperature T₀ = ${fmt3(t0, "K")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Substitutes e = 0.78 into (1 − e/2)σT_s⁴ = 238 W m⁻².", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains surface temperature T_s = ${fmt3(ts, "K")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Calculates greenhouse warming ΔT = ${fmt3(dt, "K")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States outgoing infrared frequencies match vibrational molecular energy levels (resonance).", marks: 1, partId: "e" },
        { code: "B1", criterion: "Notes isotropic re-emission returns part of the IR flux back to the surface.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 1840,
      albedo: 0.42,
      emissivity: 0.64,
      planetLabel: "Temperate Exoplanet",
    };
    const q = solveKind("ib-b2-greenhouse-albedo-balance", spec);
    const refI = numQ(q, "reflectedIntensityWm2");
    const ts = numQ(q, "oneLayerSurfaceTempK");
    const ta = numQ(q, "oneLayerAtmosphereTempK");
    const iceA = strQ(q, "iceAlbedoFeedbackAnchor");
    const projA = strQ(q, "projectedAreaFactorAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b2-exoplanet-climate`,
      conceptId: KIND_META["ib-b2-greenhouse-albedo-balance"].conceptId,
      templateArchetype: "ib-b2-greenhouse-albedo-balance",
      seed: nextSeed(),
      syllabi: ibTag("ib-b2-greenhouse-albedo-balance"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b2-greenhouse-albedo-balance"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "reflectedIntensityWm2",
        "oneLayerSurfaceTempK",
        "oneLayerAtmosphereTempK",
      ],
      requiredGivens: [
        { name: "solarConstantWm2", value: 1840, unit: "W m⁻²", source: "either" },
        { name: "albedo", value: 0.42, source: "either" },
        { name: "emissivity", value: 0.64, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess geometric interception, reflected flux, surface and atmosphere equilibrium temperatures, and ice-albedo climate feedback",
        subpartStrategy: [
          "Explain geometric projected-area interception factor",
          "Calculate mean reflected intensity",
          "Calculate equilibrium surface temperature and atmospheric layer temperature",
          "Discuss positive ice-albedo climate feedback",
        ],
      },
      stem: "A temperate rocky exoplanet receives parallel stellar radiation of intensity S = 1840 W m⁻². Its icy continents and clouds give a planetary albedo α = 0.42, and its single-layer greenhouse atmosphere has infrared emissivity e = 0.64 (σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴).",
      parts: [
        {
          partId: "a",
          prompt: "Explain why the average stellar intensity incident over the spherical planet is S/4.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "projectedAreaFactorAnchor",
          expectedAnswer: `${projA}.`,
          workingSteps: [projA],
        },
        {
          partId: "b",
          prompt: "Calculate the mean stellar intensity reflected back to space.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "reflectedIntensityWm2",
          expectedAnswer: fmt3(refI, "W m⁻²"),
          workingSteps: [`α(S/4) = 0.42 × (1840/4) = ${fmt3(refI, "W m⁻²")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the equilibrium surface temperature T_s using the one-layer radiative model.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "oneLayerSurfaceTempK",
          expectedAnswer: fmt3(ts, "K"),
          workingSteps: [
            `Absorbed = (1 − 0.42)(460) = 266.8 W m⁻²`,
            `T_s = (266.8 / ((1 − 0.32) × 5.67 × 10⁻⁸))^(1/4) = ${fmt3(ts, "K")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Determine the equilibrium temperature T_a of the atmospheric layer.",
          marks: 1,
          dependsOnPartIds: ["c"],
          targetMode: "quantitative",
          targetQuantityKey: "oneLayerAtmosphereTempK",
          expectedAnswer: fmt3(ta, "K"),
          workingSteps: [`T_a = T_s / 2^(1/4) = ${fmt3(ts)} / 1.189 = ${fmt3(ta, "K")}`],
        },
        {
          partId: "e",
          prompt: "Suggest and explain how melting of polar ice caps alters the exoplanet's equilibrium temperature.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "iceAlbedoFeedbackAnchor",
          expectedAnswer: `${iceA}.`,
          workingSteps: [iceA],
        },
      ],
      workedSolution: `(a) ${projA}. (b) ${fmt3(refI, "W m⁻²")}. (c) T_s = ${fmt3(ts, "K")}. (d) T_a = ${fmt3(ta, "K")}. (e) ${iceA}.`,
      markScheme: [
        { code: "B1", criterion: "Identifies circular cross-sectional intercepting area πR².", marks: 1, partId: "a" },
        { code: "B1", criterion: "Divides intercepted power SπR² by full spherical radiating area 4πR² to obtain S/4.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains reflected intensity = ${fmt3(refI, "W m⁻²")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies (1 − e/2)σT_s⁴ = (1 − α)(S/4).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains T_s = ${fmt3(ts, "K")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Applies T_a = T_s / 2^(1/4) to obtain ${fmt3(ta, "K")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States melting ice exposes darker ocean/rock and lowers albedo α.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Links greater absorbed flux to further warming (positive feedback loop).", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "molecular-ir-resonance",
      solarConstantWm2: 1360,
      albedo: 0.28,
      emissivity: 0.86,
      surfaceTempK: 295,
      planetLabel: "Terrestrial Surface",
    };
    const q = solveKind("ib-b2-greenhouse-albedo-balance", spec);
    const bb = numQ(q, "givenSurfaceBlackbodyWm2");
    const rad = numQ(q, "givenSurfaceRadiatedWm2");
    const gasesA = strQ(q, "mainGreenhouseGasesAnchor");
    const enhA = strQ(q, "enhancedGreenhouseAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b2-emissivity-gases`,
      conceptId: KIND_META["ib-b2-greenhouse-albedo-balance"].conceptId,
      templateArchetype: "ib-b2-greenhouse-albedo-balance",
      seed: nextSeed(),
      syllabi: ibTag("ib-b2-greenhouse-albedo-balance"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("ib-b2-greenhouse-albedo-balance"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "givenSurfaceBlackbodyWm2",
        "givenSurfaceRadiatedWm2",
      ],
      requiredGivens: [
        { name: "surfaceTempK", value: 295, unit: "K", source: "stem" },
        { name: "emissivity", value: 0.86, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess grey-body emissivity flux calculations, primary atmospheric greenhouse gases, and enhanced greenhouse warming",
        subpartStrategy: [
          "Calculate ideal blackbody radiated intensity",
          "Calculate actual surface radiated intensity from emissivity",
          "State the four principal greenhouse gases and outline the enhanced greenhouse effect",
        ],
      },
      stem: "A patch of vegetated ground at surface temperature T = 295 K has an infrared emissivity of e = 0.86 (σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the power per unit area that would be radiated by an ideal blackbody at 295 K.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "givenSurfaceBlackbodyWm2",
          expectedAnswer: fmt3(bb, "W m⁻²"),
          workingSteps: [`I_bb = σT⁴ = (5.67 × 10⁻⁸)(295)⁴ = ${fmt3(bb, "W m⁻²")}`],
        },
        {
          partId: "b",
          prompt: "Determine the actual infrared intensity emitted by the vegetated ground.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "givenSurfaceRadiatedWm2",
          expectedAnswer: fmt3(rad, "W m⁻²"),
          workingSteps: [`I = eσT⁴ = 0.86 × ${fmt3(bb)} = ${fmt3(rad, "W m⁻²")}`],
        },
        {
          partId: "c",
          prompt: "State the four main greenhouse gases in Earth's atmosphere and outline how human activity drives the enhanced greenhouse effect.",
          marks: 3,
          targetMode: "qualitative",
          targetQuantityKey: "mainGreenhouseGasesAnchor",
          expectedAnswer: `The four main greenhouse gases are ${gasesA}. ${enhA}.`,
          workingSteps: [gasesA, enhA],
        },
      ],
      workedSolution: `(a) ${fmt3(bb, "W m⁻²")}. (b) ${fmt3(rad, "W m⁻²")}. (c) ${gasesA}. ${enhA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates σT⁴ = ${fmt3(bb, "W m⁻²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies emissivity definition e = (P/A) / (σT⁴).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains emitted intensity = ${fmt3(rad, "W m⁻²")}.`, marks: 1, partId: "b" },
        { code: "B1", criterion: "Names H₂O, CO₂, CH₄, and N₂O as the four main greenhouse gases.", marks: 1, partId: "c" },
        { code: "B1", criterion: "Notes each has both natural and anthropogenic sources (especially fossil-fuel combustion).", marks: 1, partId: "c" },
        { code: "B1", criterion: "Links raised atmospheric IR absorption/emissivity to higher equilibrium surface temperature.", marks: 1, partId: "c" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 2200,
      albedo: 0.62,
      emissivity: 0.7,
      planetLabel: "High-Albedo World",
    };
    const q = solveKind("ib-b2-greenhouse-albedo-balance", spec);
    const meanIn = numQ(q, "meanIncomingIntensityWm2");
    const t0 = numQ(q, "bareBlackbodyTempK");
    const backRad = numQ(q, "modelBackRadiationWm2");
    const transIr = numQ(q, "modelTransmittedIrWm2");
    const enhA = strQ(q, "enhancedGreenhouseAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b2-backradiation-budget`,
      conceptId: KIND_META["ib-b2-greenhouse-albedo-balance"].conceptId,
      templateArchetype: "ib-b2-greenhouse-albedo-balance",
      seed: nextSeed(),
      syllabi: ibTag("ib-b2-greenhouse-albedo-balance"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b2-greenhouse-albedo-balance"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "meanIncomingIntensityWm2",
        "bareBlackbodyTempK",
        "modelBackRadiationWm2",
        "modelTransmittedIrWm2",
      ],
      requiredGivens: [
        { name: "solarConstantWm2", value: 2200, unit: "W m⁻²", source: "either" },
        { name: "albedo", value: 0.62, source: "either" },
        { name: "emissivity", value: 0.7, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess full radiative flux budget including transmitted infrared flux and atmospheric back-radiation for a high-albedo planet",
        subpartStrategy: [
          "Calculate mean incident stellar intensity",
          "Determine bare-planet equilibrium temperature",
          "Calculate downward atmospheric back-radiation and directly transmitted surface infrared flux",
          "Explain how increasing greenhouse gas concentration modifies equilibrium temperature",
        ],
      },
      stem: "A bright cloud-covered planet receives parallel stellar intensity S = 2200 W m⁻² and has a high albedo α = 0.62. Its one-layer atmosphere has infrared emissivity e = 0.70 (σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the mean incoming stellar intensity S/4 at the top of the atmosphere.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "meanIncomingIntensityWm2",
          expectedAnswer: fmt3(meanIn, "W m⁻²"),
          workingSteps: [`S/4 = 2200 / 4 = ${fmt3(meanIn, "W m⁻²")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the planet's bare-surface equilibrium temperature without an atmosphere.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "bareBlackbodyTempK",
          expectedAnswer: fmt3(t0, "K"),
          workingSteps: [
            `Absorbed = (1 − 0.62)(550) = 209 W m⁻²`,
            `T₀ = (209 / 5.67 × 10⁻⁸)^(1/4) = ${fmt3(t0, "K")}`,
          ],
        },
        {
          partId: "c",
          prompt: "In the one-layer equilibrium model, calculate the downward infrared back-radiation intensity eσT_a⁴ returned from the atmosphere to the surface.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "modelBackRadiationWm2",
          expectedAnswer: fmt3(backRad, "W m⁻²"),
          workingSteps: [
            `Surface upward flux σT_s⁴ = 209 / (1 − 0.35) = 321.5 W m⁻²`,
            `Back-radiation = (e/2)σT_s⁴ = 0.35 × 321.5 = ${fmt3(backRad, "W m⁻²")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Determine the infrared intensity (1 − e)σT_s⁴ transmitted directly from the surface through the atmosphere to space.",
          marks: 2,
          dependsOnPartIds: ["c"],
          targetMode: "quantitative",
          targetQuantityKey: "modelTransmittedIrWm2",
          expectedAnswer: fmt3(transIr, "W m⁻²"),
          workingSteps: [`(1 − 0.70) × 321.5 = ${fmt3(transIr, "W m⁻²")}`],
        },
        {
          partId: "e",
          prompt: "Explain why an increase in greenhouse gas concentration enhances warming of the planetary surface.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "enhancedGreenhouseAnchor",
          expectedAnswer: `${enhA}.`,
          workingSteps: [enhA],
        },
      ],
      workedSolution: `(a) ${fmt3(meanIn, "W m⁻²")}. (b) ${fmt3(t0, "K")}. (c) ${fmt3(backRad, "W m⁻²")}. (d) ${fmt3(transIr, "W m⁻²")}. (e) ${enhA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates S/4 = ${fmt3(meanIn, "W m⁻²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes absorbed flux (1 − 0.62)(550) = 209 W m⁻².", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains bare-planet T₀ = ${fmt3(t0, "K")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Finds surface upward flux σT_s⁴ = 209 / (1 − e/2) = 321.5 W m⁻².", marks: 1, partId: "c" },
        { code: "A1", criterion: `Computes back-radiation (e/2)σT_s⁴ = ${fmt3(backRad, "W m⁻²")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Applies (1 − e)σT_s⁴ for direct infrared transmission.", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains transmitted IR intensity = ${fmt3(transIr, "W m⁻²")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States higher greenhouse gas concentration raises atmospheric IR emissivity e.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Links reduced direct transmission and larger back-radiation to higher equilibrium T_s.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Plugin 2 Structured: A.4 Rigid Body Mechanics (4 Paper 2 items: 9,8,8,8m)*/
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 2.5,
      radiusM: 0.12,
      shape: "solid-cylinder",
      inclineDeg: 25,
      heightM: 1.8,
    };
    const q = solveKind("ib-a4-rolling-rotational-dynamics", spec);
    const I = numQ(q, "momentOfInertiaKgM2");
    const v = numQ(q, "bottomLinearSpeedMS");
    const rotKe = numQ(q, "rotationalKeJ");
    const acc = numQ(q, "linearAccelMS2");
    const ff = numQ(q, "staticFrictionN");
    const fricA = strQ(q, "staticFrictionRollingAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a4-rolling-cylinder`,
      conceptId: KIND_META["ib-a4-rolling-rotational-dynamics"].conceptId,
      templateArchetype: "ib-a4-rolling-rotational-dynamics",
      seed: nextSeed(),
      syllabi: ibTag("ib-a4-rolling-rotational-dynamics"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a4-rolling-rotational-dynamics"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "momentOfInertiaKgM2",
        "bottomLinearSpeedMS",
        "rotationalKeJ",
        "linearAccelMS2",
        "staticFrictionN",
      ],
      requiredGivens: [
        { name: "massKg", value: 2.5, unit: "kg", source: "either" },
        { name: "radiusM", value: 0.12, unit: "m", source: "either" },
        { name: "inclineDeg", value: 25, unit: "°", source: "either" },
        { name: "heightM", value: 1.8, unit: "m", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Paper Two rigid-body rolling without slipping down an inclined plane using energy and rotational dynamics",
        subpartStrategy: [
          "Calculate moment of inertia of the solid cylinder",
          "Determine linear speed at the bottom using mechanical energy conservation",
          "Calculate rotational kinetic energy at the bottom",
          "Determine linear acceleration and required static friction force",
          "Explain why static friction provides torque while doing zero dissipative work",
        ],
      },
      stem: "A uniform solid cylinder of mass m = 2.5 kg and radius r = 0.12 m (moment of inertia I = ½mr²) is released from rest to roll without slipping down an incline at θ = 25° through a vertical drop of h = 1.8 m. Take g = 9.8 m s⁻².",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the moment of inertia I of the solid cylinder about its central axis.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "momentOfInertiaKgM2",
          expectedAnswer: fmt3(I, "kg m²"),
          workingSteps: [`I = ½(2.5)(0.12)² = ${fmt3(I, "kg m²")}`],
        },
        {
          partId: "b",
          prompt: "Determine the linear speed v of the cylinder's centre of mass at the bottom of the incline.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "bottomLinearSpeedMS",
          expectedAnswer: fmt3(v, "m s⁻¹"),
          workingSteps: [
            `mgh = ½mv² + ½(½mr²)(v/r)² = (3/4)mv²`,
            `v = √(4gh / 3) = √(4 × 9.8 × 1.8 / 3) = ${fmt3(v, "m s⁻¹")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Calculate the rotational kinetic energy of the cylinder at the bottom of the incline.",
          marks: 2,
          dependsOnPartIds: ["a", "b"],
          targetMode: "quantitative",
          targetQuantityKey: "rotationalKeJ",
          expectedAnswer: fmt3(rotKe, "J"),
          workingSteps: [
            `ω = v/r = ${fmt3(v)} / 0.12 = ${fmt3(v / 0.12, "rad s⁻¹")}`,
            `E_k,rot = ½Iω² = ${fmt3(rotKe, "J")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Calculate the linear acceleration a of the cylinder along the incline and the static frictional force F_f acting on it.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "staticFrictionN",
          expectedAnswer: `a = ${fmt3(acc, "m s⁻²")}, F_f = ${fmt3(ff, "N")}`,
          workingSteps: [
            `a = g sin 25° / (1 + 0.5) = ${fmt3(acc, "m s⁻²")}`,
            `F_f = (I/r²)a = ½ma = ${fmt3(ff, "N")}`,
          ],
        },
        {
          partId: "e",
          prompt: "Explain the role of static friction during pure rolling without slipping and why mechanical energy is conserved.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "staticFrictionRollingAnchor",
          expectedAnswer: `${fricA}.`,
          workingSteps: [fricA],
        },
      ],
      workedSolution: `(a) I = ${fmt3(I, "kg m²")}. (b) v = ${fmt3(v, "m s⁻¹")}. (c) E_k,rot = ${fmt3(rotKe, "J")}. (d) a = ${fmt3(acc, "m s⁻²")}, F_f = ${fmt3(ff, "N")}. (e) ${fricA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates I = ½mr² = ${fmt3(I, "kg m²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies mgh = ½mv² + ½Iω² with ω = v/r and g = 9.8 m s⁻².", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains bottom speed v = ${fmt3(v, "m s⁻¹")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies E_k,rot = ½Iω² (or 1/3 mgh).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains rotational KE = ${fmt3(rotKe, "J")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Calculates a = (2/3)g sin 25° = ${fmt3(acc, "m s⁻²")}.`, marks: 1, partId: "d" },
        { code: "A1", criterion: `Applies τ = F_f r = Iα to obtain F_f = ${fmt3(ff, "N")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States static friction acts up the incline to exert the accelerating torque.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Explains the contact point has zero instantaneous velocity so friction does zero net work.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 1.6,
      radiusM: 0.15,
      shape: "hollow-hoop",
      inclineDeg: 30,
      heightM: 2.4,
    };
    const q = solveKind("ib-a4-rolling-rotational-dynamics", spec);
    const acc = numQ(q, "linearAccelMS2");
    const alpha = numQ(q, "angularAccelRadS2");
    const v = numQ(q, "bottomLinearSpeedMS");
    const muMin = numQ(q, "minStaticMu");
    const raceA = strQ(q, "rollingRaceOrderAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a4-hollow-hoop-incline`,
      conceptId: KIND_META["ib-a4-rolling-rotational-dynamics"].conceptId,
      templateArchetype: "ib-a4-rolling-rotational-dynamics",
      seed: nextSeed(),
      syllabi: ibTag("ib-a4-rolling-rotational-dynamics"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a4-rolling-rotational-dynamics"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "linearAccelMS2",
        "angularAccelRadS2",
        "bottomLinearSpeedMS",
        "minStaticMu",
      ],
      requiredGivens: [
        { name: "massKg", value: 1.6, unit: "kg", source: "either" },
        { name: "radiusM", value: 0.15, unit: "m", source: "either" },
        { name: "inclineDeg", value: 30, unit: "°", source: "either" },
        { name: "heightM", value: 2.4, unit: "m", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess hollow-hoop rolling acceleration, angular acceleration, minimum static friction coefficient, and shape race comparison",
        subpartStrategy: [
          "Calculate linear acceleration down the incline",
          "Calculate angular acceleration from no-slip condition",
          "Determine bottom translational speed and minimum static friction coefficient",
          "Explain why a solid sphere defeats a hollow hoop in a rolling race",
        ],
      },
      stem: "A thin hollow hoop of mass m = 1.6 kg and radius r = 0.15 m (I = mr²) rolls from rest without slipping down a 30° incline through a vertical height of h = 2.4 m. Take g = 9.8 m s⁻².",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the linear acceleration a of the hoop along the incline.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "linearAccelMS2",
          expectedAnswer: fmt3(acc, "m s⁻²"),
          workingSteps: [`a = g sin 30° / (1 + 1) = (9.8 × 0.50) / 2 = ${fmt3(acc, "m s⁻²")}`],
        },
        {
          partId: "b",
          prompt: "Determine the angular acceleration α of the hoop.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "angularAccelRadS2",
          expectedAnswer: fmt3(alpha, "rad s⁻²"),
          workingSteps: [`α = a / r = ${fmt3(acc)} / 0.15 = ${fmt3(alpha, "rad s⁻²")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the translational speed v at the bottom of the incline.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "bottomLinearSpeedMS",
          expectedAnswer: fmt3(v, "m s⁻¹"),
          workingSteps: [`v = √(gh) = √(9.8 × 2.4) = ${fmt3(v, "m s⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Determine the minimum coefficient of static friction μ_s required to prevent slipping.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "minStaticMu",
          expectedAnswer: fmt3(muMin),
          workingSteps: [`μ_s ≥ F_f / F_N = (½mg sin 30°) / (mg cos 30°) = ½ tan 30° = ${fmt3(muMin)}`],
        },
        {
          partId: "e",
          prompt: "Compare the arrival time of this hollow hoop with that of a solid sphere (I = 2/5 mr²) of identical mass and radius released simultaneously.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "rollingRaceOrderAnchor",
          expectedAnswer: `${raceA}.`,
          workingSteps: [raceA],
        },
      ],
      workedSolution: `(a) a = ${fmt3(acc, "m s⁻²")}. (b) α = ${fmt3(alpha, "rad s⁻²")}. (c) v = ${fmt3(v, "m s⁻¹")}. (d) μ_s = ${fmt3(muMin)}. (e) ${raceA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies mg sin θ − F_f = ma and F_f r = mr²(a/r) with g = 9.8 m s⁻².", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains a = ${fmt3(acc, "m s⁻²")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Applies α = a/r to obtain ${fmt3(alpha, "rad s⁻²")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Applies mgh = ½mv² + ½Iω² to obtain v = ${fmt3(v, "m s⁻¹")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Sets F_f ≤ μ_s F_N with F_f = ½mg sin θ and F_N = mg cos θ.", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains minimum μ_s = ½ tan 30° = ${fmt3(muMin)}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States solid sphere arrives first due to its smaller moment of inertia factor.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Links smaller rotational KE share to larger translational KE and higher speed.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "pivoted-rod-torque",
      massKg: 3.0,
      radiusM: 0.45,
      shape: "solid-cylinder",
      forceN: 18,
      leverArmM: 0.45,
      forceAngleDeg: 60,
      momentOfInertiaKgM2: 0.8,
      initialOmegaRadS: 4.0,
      durationS: 5.0,
    };
    const q = solveKind("ib-a4-rolling-rotational-dynamics", spec);
    const tau = numQ(q, "torqueNm");
    const alpha = numQ(q, "angularAccelRadS2");
    const dL = numQ(q, "angularImpulseJs");
    const wf = numQ(q, "finalOmegaRadS");
    const ekf = numQ(q, "finalRotationalKeJ");
    const tauA = strQ(q, "torqueDefinitionAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a4-torque-impulse`,
      conceptId: KIND_META["ib-a4-rolling-rotational-dynamics"].conceptId,
      templateArchetype: "ib-a4-rolling-rotational-dynamics",
      seed: nextSeed(),
      syllabi: ibTag("ib-a4-rolling-rotational-dynamics"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a4-rolling-rotational-dynamics"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "torqueNm",
        "angularAccelRadS2",
        "angularImpulseJs",
        "finalOmegaRadS",
        "finalRotationalKeJ",
      ],
      requiredGivens: [
        { name: "forceN", value: 18, unit: "N", source: "either" },
        { name: "leverArmM", value: 0.45, unit: "m", source: "either" },
        { name: "forceAngleDeg", value: 60, unit: "°", source: "either" },
        { name: "momentOfInertiaKgM2", value: 0.8, unit: "kg m²", source: "stem" },
        { name: "initialOmegaRadS", value: 4.0, unit: "rad s⁻¹", source: "stem" },
        { name: "durationS", value: 5.0, unit: "s", source: "stem" },
      ],
      questionPlan: {
        targetSummary:
          "Assess torque from an angled force, rotational acceleration, angular impulse, final angular speed, and rotational kinetic energy",
        subpartStrategy: [
          "Calculate torque and angular acceleration",
          "Calculate angular impulse over the time interval",
          "Determine final angular speed and final rotational kinetic energy",
          "Define torque about a pivot",
        ],
      },
      stem: "A rigid turntable arm of moment of inertia I = 0.80 kg m² rotates counter-clockwise at ω_i = 4.0 rad s⁻¹. A constant force F = 18 N is applied at r = 0.45 m from pivot O at angle θ = 60° for Δt = 5.0 s, accelerating it in the same sense.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the applied torque τ about pivot O.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "torqueNm",
          expectedAnswer: fmt3(tau, "N m"),
          workingSteps: [`τ = Fr sin θ = 18 × 0.45 × sin 60° = ${fmt3(tau, "N m")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the resulting angular acceleration α of the turntable.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "angularAccelRadS2",
          expectedAnswer: fmt3(alpha, "rad s⁻²"),
          workingSteps: [`α = τ / I = ${fmt3(tau)} / 0.80 = ${fmt3(alpha, "rad s⁻²")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the angular impulse ΔL delivered during Δt = 5.0 s and deduce the final angular speed ω_f.",
          marks: 2,
          dependsOnPartIds: ["a", "b"],
          targetMode: "quantitative",
          targetQuantityKey: "finalOmegaRadS",
          expectedAnswer: `ΔL = ${fmt3(dL, "N m s")}, ω_f = ${fmt3(wf, "rad s⁻¹")}`,
          workingSteps: [
            `ΔL = τΔt = ${fmt3(tau)} × 5.0 = ${fmt3(dL, "N m s")}`,
            `ω_f = ω_i + ΔL/I = 4.0 + ${fmt3(dL / 0.8)} = ${fmt3(wf, "rad s⁻¹")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Calculate the final rotational kinetic energy using E_k = ½Iω_f² = L_f²/(2I).",
          marks: 2,
          dependsOnPartIds: ["c"],
          targetMode: "quantitative",
          targetQuantityKey: "finalRotationalKeJ",
          expectedAnswer: fmt3(ekf, "J"),
          workingSteps: [`E_k = ½(0.80)(${fmt3(wf)})² = ${fmt3(ekf, "J")}`],
        },
        {
          partId: "e",
          prompt: "Define torque about an axis and state the condition under which a non-zero force produces zero torque.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "torqueDefinitionAnchor",
          expectedAnswer: `${tauA}.`,
          workingSteps: [tauA],
        },
      ],
      workedSolution: `(a) τ = ${fmt3(tau, "N m")}. (b) α = ${fmt3(alpha, "rad s⁻²")}. (c) ΔL = ${fmt3(dL, "N m s")}, ω_f = ${fmt3(wf, "rad s⁻¹")}. (d) E_k = ${fmt3(ekf, "J")}. (e) ${tauA}.`,
      markScheme: [
        { code: "A1", criterion: `Applies τ = Fr sin θ to obtain ${fmt3(tau, "N m")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Applies τ = Iα to obtain α = ${fmt3(alpha, "rad s⁻²")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: `Computes angular impulse ΔL = τΔt = ${fmt3(dL, "N m s")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains final angular speed ω_f = ${fmt3(wf, "rad s⁻¹")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Applies E_k = ½Iω_f² or L_f²/(2I).", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains final rotational KE = ${fmt3(ekf, "J")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "Defines torque as force multiplied by perpendicular distance from pivot to line of action.", marks: 1, partId: "e" },
        { code: "B1", criterion: "States zero torque occurs when the line of action passes through the pivot (sin θ = 0).", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "point-masses-inertia",
      massKg: 1.5,
      radiusM: 0.4,
      shape: "hollow-hoop",
      mass2Kg: 2.0,
      radius2M: 0.5,
      initialOmegaRadS: 6.0,
      finalRadiusFactor: 0.5,
    };
    const q = solveKind("ib-a4-rolling-rotational-dynamics", spec);
    const Ii = numQ(q, "initialInertiaKgM2");
    const Li = numQ(q, "initialAngularMomentumJs");
    const wf = numQ(q, "finalOmegaRadS");
    const wInt = numQ(q, "workDoneInternalJ");
    const amA = strQ(q, "angularMomentumConservationAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a4-variable-inertia`,
      conceptId: KIND_META["ib-a4-rolling-rotational-dynamics"].conceptId,
      templateArchetype: "ib-a4-rolling-rotational-dynamics",
      seed: nextSeed(),
      syllabi: ibTag("ib-a4-rolling-rotational-dynamics"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a4-rolling-rotational-dynamics"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "initialInertiaKgM2",
        "initialAngularMomentumJs",
        "finalOmegaRadS",
        "workDoneInternalJ",
      ],
      requiredGivens: [
        { name: "massKg", value: 1.5, unit: "kg", source: "either" },
        { name: "radiusM", value: 0.4, unit: "m", source: "either" },
        { name: "mass2Kg", value: 2.0, unit: "kg", source: "either" },
        { name: "radius2M", value: 0.5, unit: "m", source: "either" },
        { name: "initialOmegaRadS", value: 6.0, unit: "rad s⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess discrete point-mass moment of inertia, conservation of angular momentum during radial contraction, and internal work done",
        subpartStrategy: [
          "Calculate initial moment of inertia and angular momentum",
          "Determine final angular speed after radii are halved",
          "Calculate internal work done from kinetic energy change",
          "Explain why rotational kinetic energy increases when moment of inertia decreases",
        ],
      },
      stem: "Two point masses m₁ = 1.5 kg and m₂ = 2.0 kg slide on a light frictionless horizontal rod rotating about a vertical axis at ω_i = 6.0 rad s⁻¹. Initially r₁ = 0.40 m and r₂ = 0.50 m. An internal mechanism then pulls both masses inward simultaneously to half their initial radii.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the initial moment of inertia I_i of the two-mass system.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "initialInertiaKgM2",
          expectedAnswer: fmt3(Ii, "kg m²"),
          workingSteps: [`I_i = (1.5)(0.40)² + (2.0)(0.50)² = 0.24 + 0.50 = ${fmt3(Ii, "kg m²")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the initial angular momentum L of the system.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "initialAngularMomentumJs",
          expectedAnswer: fmt3(Li, "J s"),
          workingSteps: [`L = I_i ω_i = ${fmt3(Ii)} × 6.0 = ${fmt3(Li, "J s")}`],
        },
        {
          partId: "c",
          prompt: "Determine the final angular speed ω_f once both radii are halved.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "finalOmegaRadS",
          expectedAnswer: fmt3(wf, "rad s⁻¹"),
          workingSteps: [
            `Halving both radii reduces I by factor (0.50)² = 0.25 to I_f = ${fmt3(Ii * 0.25, "kg m²")}`,
            `ω_f = L / I_f = 4 × 6.0 = ${fmt3(wf, "rad s⁻¹")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Calculate the work done by the internal pulling mechanism during this contraction.",
          marks: 2,
          dependsOnPartIds: ["a", "c"],
          targetMode: "quantitative",
          targetQuantityKey: "workDoneInternalJ",
          expectedAnswer: fmt3(wInt, "J"),
          workingSteps: [
            `E_k,i = ½I_i ω_i² = ${fmt3(0.5 * Ii * 36, "J")}; E_k,f = L²/(2I_f) = 4 E_k,i`,
            `W_int = E_k,f − E_k,i = ${fmt3(wInt, "J")}`,
          ],
        },
        {
          partId: "e",
          prompt: "Explain why rotational kinetic energy increases even though angular momentum remains constant.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "angularMomentumConservationAnchor",
          expectedAnswer: `${amA}.`,
          workingSteps: [amA],
        },
      ],
      workedSolution: `(a) I_i = ${fmt3(Ii, "kg m²")}. (b) L = ${fmt3(Li, "J s")}. (c) ω_f = ${fmt3(wf, "rad s⁻¹")}. (d) W_int = ${fmt3(wInt, "J")}. (e) ${amA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates I_i = Σmr² = ${fmt3(Ii, "kg m²")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Applies L = I_i ω_i to obtain ${fmt3(Li, "J s")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Recognizes I_f = I_i / 4 and applies I_i ω_i = I_f ω_f.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains ω_f = ${fmt3(wf, "rad s⁻¹")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Computes ΔE_k = ½I_f ω_f² − ½I_i ω_i².", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains internal work done = ${fmt3(wInt, "J")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "Notes zero external torque conserves L so E_k = L²/(2I) rises as I falls.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Identifies positive mechanical work done by internal radial forces.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Plugin 3 Structured: B.1 Thermal Transfers (4 Paper 2 items: 9,8,6,8m)  */
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 296,
      coldTempK: 272,
      areaM2: 4.0,
      thickness1M: 0.12,
      k1WmK: 0.72,
      thickness2M: 0.04,
      k2WmK: 0.036,
      material1Label: "Brick",
      material2Label: "Foam",
    };
    const q = solveKind("ib-b1-thermal-conduction-convection", spec);
    const pRate = numQ(q, "compositeHeatRateW");
    const tint = numQ(q, "interfaceTempK");
    const ratio = numQ(q, "gradientRatio2To1");
    const condA = strQ(q, "conductionMicroscopicAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b1-composite-wall`,
      conceptId: KIND_META["ib-b1-thermal-conduction-convection"].conceptId,
      templateArchetype: "ib-b1-thermal-conduction-convection",
      seed: nextSeed(),
      syllabi: ibTag("ib-b1-thermal-conduction-convection"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b1-thermal-conduction-convection"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "compositeHeatRateW",
        "interfaceTempK",
        "gradientRatio2To1",
      ],
      requiredGivens: [
        { name: "hotTempK", value: 296, unit: "K", source: "either" },
        { name: "coldTempK", value: 272, unit: "K", source: "either" },
        { name: "areaM2", value: 4.0, unit: "m²", source: "either" },
        { name: "thickness1M", value: 0.12, unit: "m", source: "either" },
        { name: "k1WmK", value: 0.72, unit: "W m⁻¹ K⁻¹", source: "either" },
        { name: "thickness2M", value: 0.04, unit: "m", source: "either" },
        { name: "k2WmK", value: 0.036, unit: "W m⁻¹ K⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess two-layer steady-state Fourier conduction, interface temperature, gradient ratio, and microscopic conduction",
        subpartStrategy: [
          "Calculate steady-state thermal conduction power across the composite wall",
          "Determine interface temperature between brick and foam",
          "Calculate ratio of foam to brick temperature gradients",
          "Explain solid thermal conduction microscopically",
        ],
      },
      stem: "An insulated building wall of area A = 4.0 m² separates an interior at T_H = 296 K from exterior air at T_C = 272 K. The wall consists of brick (Δx₁ = 0.12 m, k₁ = 0.72 W m⁻¹ K⁻¹) bonded to foam (Δx₂ = 0.040 m, k₂ = 0.036 W m⁻¹ K⁻¹).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the steady-state rate of thermal energy transfer ΔQ/Δt through the composite wall.",
          marks: 3,
          targetMode: "quantitative",
          targetQuantityKey: "compositeHeatRateW",
          expectedAnswer: fmt3(pRate, "W"),
          workingSteps: [
            `R₁ = Δx₁/(k₁A) = 0.12/(0.72 × 4.0) = 0.0417 K W⁻¹`,
            `R₂ = Δx₂/(k₂A) = 0.040/(0.036 × 4.0) = 0.2778 K W⁻¹`,
            `ΔQ/Δt = (296 − 272) / (0.0417 + 0.2778) = ${fmt3(pRate, "W")}`,
          ],
        },
        {
          partId: "b",
          prompt: "Determine the steady-state temperature T_int at the brick–foam interface.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "interfaceTempK",
          expectedAnswer: fmt3(tint, "K"),
          workingSteps: [
            `ΔT₁ = (ΔQ/Δt)R₁ = ${fmt3(pRate)} × 0.0417 = 3.13 K`,
            `T_int = 296 − 3.13 = ${fmt3(tint, "K")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Calculate the ratio (ΔT₂/Δx₂) / (ΔT₁/Δx₁) of the temperature gradient in the foam to that in the brick.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "gradientRatio2To1",
          expectedAnswer: fmt3(ratio),
          workingSteps: [`(ΔT₂/Δx₂)/(ΔT₁/Δx₁) = k₁/k₂ = 0.72 / 0.036 = ${fmt3(ratio)}`],
        },
        {
          partId: "d",
          prompt: "Explain microscopically how thermal energy conducts across a solid material.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "conductionMicroscopicAnchor",
          expectedAnswer: `${condA}.`,
          workingSteps: [condA],
        },
      ],
      workedSolution: `(a) ΔQ/Δt = ${fmt3(pRate, "W")}. (b) T_int = ${fmt3(tint, "K")}. (c) Gradient ratio = ${fmt3(ratio)}. (d) ${condA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies equal steady-state heat flux k₁(T_H − T_int)/Δx₁ = k₂(T_int − T_C)/Δx₂.", marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes series thermal resistance R_tot = Δx₁/(k₁A) + Δx₂/(k₂A).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains ΔQ/Δt = ${fmt3(pRate, "W")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Substitutes heat rate into single-layer Fourier relation for brick.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains interface temperature T_int = ${fmt3(tint, "K")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Identifies gradient ratio equals inverse conductivity ratio k₁/k₂.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains ratio = ${fmt3(ratio)}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Describes vibrational kinetic energy transfer between neighbouring lattice particles via collisions.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Mentions rapid thermal transport by delocalized free electrons in metallic conductors.", marks: 1, partId: "d" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 380,
      coldTempK: 290,
      areaM2: 0.002,
      thickness1M: 0.25,
      k1WmK: 390,
      thickness2M: 0.15,
      k2WmK: 45,
      material1Label: "Copper",
      material2Label: "Steel",
    };
    const q = solveKind("ib-b1-thermal-conduction-convection", spec);
    const pRate = numQ(q, "compositeHeatRateW");
    const tint = numQ(q, "interfaceTempK");
    const g2 = numQ(q, "gradient2KPerM");
    const stA = strQ(q, "compositeSteadyStateAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b1-copper-steel-rod`,
      conceptId: KIND_META["ib-b1-thermal-conduction-convection"].conceptId,
      templateArchetype: "ib-b1-thermal-conduction-convection",
      seed: nextSeed(),
      syllabi: ibTag("ib-b1-thermal-conduction-convection"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("ib-b1-thermal-conduction-convection"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "compositeHeatRateW",
        "interfaceTempK",
        "gradient2KPerM",
      ],
      requiredGivens: [
        { name: "hotTempK", value: 380, unit: "K", source: "either" },
        { name: "coldTempK", value: 290, unit: "K", source: "either" },
        { name: "areaM2", value: 0.002, unit: "m²", source: "either" },
        { name: "thickness1M", value: 0.25, unit: "m", source: "either" },
        { name: "k1WmK", value: 390, unit: "W m⁻¹ K⁻¹", source: "either" },
        { name: "thickness2M", value: 0.15, unit: "m", source: "either" },
        { name: "k2WmK", value: 45, unit: "W m⁻¹ K⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess composite metallic bar conduction rate, interface temperature, steel gradient, and qualitative kinked temperature profile",
        subpartStrategy: [
          "Calculate steady heat transfer rate along the composite rod",
          "Determine junction temperature between copper and steel",
          "Calculate temperature gradient in the steel section",
          "Explain why the steady-state temperature profile is steeper in steel",
        ],
      },
      stem: "A well-lagged cylindrical composite rod of cross-sectional area A = 2.00 × 10⁻³ m² connects a 380 K steam chest to a 290 K cooling block. It consists of 0.25 m of copper (k₁ = 390 W m⁻¹ K⁻¹) welded end-to-end to 0.15 m of steel (k₂ = 45 W m⁻¹ K⁻¹).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the steady-state rate of thermal energy conduction along the composite rod.",
          marks: 3,
          targetMode: "quantitative",
          targetQuantityKey: "compositeHeatRateW",
          expectedAnswer: fmt3(pRate, "W"),
          workingSteps: [
            `Δx₁/k₁ + Δx₂/k₂ = 0.25/390 + 0.15/45 = 6.41 × 10⁻⁴ + 3.33 × 10⁻³ = 3.97 × 10⁻³ m² K W⁻¹`,
            `ΔQ/Δt = (2.00 × 10⁻³)(90) / (3.97 × 10⁻³) = ${fmt3(pRate, "W")}`,
          ],
        },
        {
          partId: "b",
          prompt: "Determine the temperature T_int at the copper–steel weld.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "interfaceTempK",
          expectedAnswer: fmt3(tint, "K"),
          workingSteps: [`T_int = 380 − (${fmt3(pRate)} × 0.25)/(390 × 0.0020) = ${fmt3(tint, "K")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the temperature gradient ΔT₂/Δx₂ in the steel section.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "gradient2KPerM",
          expectedAnswer: fmt3(g2, "K m⁻¹"),
          workingSteps: [`(${fmt3(tint)} − 290) / 0.15 = ${fmt3(g2, "K m⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Explain why the steady-state temperature profile T(x) drops much more steeply across the steel section than across the copper section.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "compositeSteadyStateAnchor",
          expectedAnswer: `${stA}.`,
          workingSteps: [stA],
        },
      ],
      workedSolution: `(a) ${fmt3(pRate, "W")}. (b) T_int = ${fmt3(tint, "K")}. (c) ${fmt3(g2, "K m⁻¹")}. (d) ${stA}.`,
      markScheme: [
        { code: "M1", criterion: "Evaluates Δx₁/k₁ and Δx₂/k₂ for series layers.", marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies ΔQ/Δt = A(T_H − T_C)/(Δx₁/k₁ + Δx₂/k₂).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains ΔQ/Δt = ${fmt3(pRate, "W")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Solves for T_int using Fourier's law across copper or steel.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains T_int = ${fmt3(tint, "K")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Calculates steel temperature gradient = ${fmt3(g2, "K m⁻¹")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States ΔQ/Δt and A are equal in both metals in steady state.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Links lower thermal conductivity of steel to a proportionally steeper gradient ΔT/Δx.", marks: 1, partId: "d" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "single-slab",
      hotTempK: 295,
      coldTempK: 278,
      areaM2: 1.5,
      thickness1M: 0.006,
      k1WmK: 0.96,
      material1Label: "Glass pane",
    };
    const q = solveKind("ib-b1-thermal-conduction-convection", spec);
    const grad = numQ(q, "tempGradientKPerM");
    const e1m = numQ(q, "energyTransferred1MinJ");
    const kelvA = strQ(q, "kelvinDeltaTEqualityAnchor");
    const convA = strQ(q, "convectionDensityLoopAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b1-window-convection`,
      conceptId: KIND_META["ib-b1-thermal-conduction-convection"].conceptId,
      templateArchetype: "ib-b1-thermal-conduction-convection",
      seed: nextSeed(),
      syllabi: ibTag("ib-b1-thermal-conduction-convection"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "foundation",
      domain: domainForKind("ib-b1-thermal-conduction-convection"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "tempGradientKPerM",
        "singleHeatRateW",
        "energyTransferred1MinJ",
      ],
      requiredGivens: [
        { name: "hotTempK", value: 295, unit: "K", source: "either" },
        { name: "coldTempK", value: 278, unit: "K", source: "either" },
        { name: "areaM2", value: 1.5, unit: "m²", source: "either" },
        { name: "thickness1M", value: 0.006, unit: "m", source: "either" },
        { name: "k1WmK", value: 0.96, unit: "W m⁻¹ K⁻¹", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Kelvin versus Celsius temperature interval equivalence, single-slab Fourier conduction, and room convection",
        subpartStrategy: [
          "State why temperature difference is identical in Kelvin and degrees Celsius",
          "Calculate temperature gradient across the glass pane",
          "Calculate total thermal energy conducted in sixty seconds",
          "Outline density-driven convection currents in room air",
        ],
      },
      stem: "A classroom window pane of area A = 1.5 m², thickness Δx = 0.0060 m, and thermal conductivity k = 0.96 W m⁻¹ K⁻¹ separates indoor air at 295 K from outdoor air at 278 K.",
      parts: [
        {
          partId: "a",
          prompt: "State why the temperature difference ΔT across the glass has the exact same numerical value in K and in °C.",
          marks: 1,
          targetMode: "qualitative",
          targetQuantityKey: "kelvinDeltaTEqualityAnchor",
          expectedAnswer: `${kelvA}.`,
          workingSteps: [kelvA],
        },
        {
          partId: "b",
          prompt: "Calculate the magnitude of the temperature gradient ΔT/Δx inside the glass.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "tempGradientKPerM",
          expectedAnswer: fmt3(grad, "K m⁻¹"),
          workingSteps: [`ΔT/Δx = (295 − 278) / 0.0060 = ${fmt3(grad, "K m⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the total thermal energy conducted through the window in 60 s.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "energyTransferred1MinJ",
          expectedAnswer: fmt3(e1m, "J"),
          workingSteps: [
            `ΔQ/Δt = 0.96 × 1.5 × ${fmt3(grad)} = 4080 W`,
            `Q = 4080 × 60 = ${fmt3(e1m, "J")}`,
          ],
        },
        {
          partId: "d",
          prompt: "Outline how a convection current circulates thermal energy through air in the heated room.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "convectionDensityLoopAnchor",
          expectedAnswer: `${convA}.`,
          workingSteps: [convA],
        },
      ],
      workedSolution: `(a) ${kelvA}. (b) ${fmt3(grad, "K m⁻¹")}. (c) Q = ${fmt3(e1m, "J")}. (d) ${convA}.`,
      markScheme: [
        { code: "B1", criterion: "States both scales share identical unit step size (1 K interval equals 1 °C interval).", marks: 1, partId: "a" },
        { code: "A1", criterion: `Calculates ΔT/Δx = ${fmt3(grad, "K m⁻¹")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies ΔQ = kA(ΔT/Δx)Δt with Δt = 60 s.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains total thermal energy Q = ${fmt3(e1m, "J")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States warm air expands, lowers density, and rises due to buoyancy.", marks: 1, partId: "d" },
        { code: "B1", criterion: "States cooler denser air sinks near the cold glass to sustain circulation.", marks: 1, partId: "d" },
      ],
      totalMarks: 6,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "convection-phase-stellar",
      hotTempK: 340,
      coldTempK: 290,
      areaM2: 1.0,
      thickness1M: 0.1,
      k1WmK: 1.0,
      starRadiusM: 1.4e9,
      starTempK: 6500,
      starDistanceM: 4.5e17,
    };
    const q = solveKind("ib-b1-thermal-conduction-convection", spec);
    const lSun = numQ(q, "starLuminositySolar");
    const lPeak = numQ(q, "starPeakWavelengthNm");
    const appB = numQ(q, "apparentBrightnessWm2");
    const evapA = strQ(q, "evaporationVsBoilingAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b1-stellar-evap`,
      conceptId: KIND_META["ib-b1-thermal-conduction-convection"].conceptId,
      templateArchetype: "ib-b1-thermal-conduction-convection",
      seed: nextSeed(),
      syllabi: ibTag("ib-b1-thermal-conduction-convection"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("ib-b1-thermal-conduction-convection"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "starLuminositySolar",
        "starLuminosityW",
        "starPeakWavelengthNm",
        "apparentBrightnessWm2",
      ],
      requiredGivens: [
        { name: "starRadiusM", value: 1.4e9, unit: "m", source: "stem" },
        { name: "starTempK", value: 6500, unit: "K", source: "stem" },
        { name: "starDistanceM", value: 4.5e17, unit: "m", source: "stem" },
      ],
      questionPlan: {
        targetSummary:
          "Assess stellar luminosity in solar units, Wien peak wavelength, apparent brightness, and phase-change molecular distinctions",
        subpartStrategy: [
          "Calculate stellar luminosity in solar luminosities",
          "Calculate blackbody peak emission wavelength",
          "Calculate apparent brightness at the observer distance",
          "Distinguish evaporation from boiling at the molecular level",
        ],
      },
      stem: "A distant F-type star radiates as a blackbody with radius R = 1.40 × 10⁹ m and surface temperature T = 6500 K at distance d = 4.50 × 10¹⁷ m from Earth (σ = 5.67 × 10⁻⁸ W m⁻² K⁻⁴, $L_{\\odot} = 3.83 \\times 10^{26}$ W).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the star's luminosity expressed in solar luminosities ($L_{\\odot}$).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "starLuminositySolar",
          expectedAnswer: `${fmt3(lSun)} $L_{\\odot}$`,
          workingSteps: [
            `L = 4π(1.40 × 10⁹)²(5.67 × 10⁻⁸)(6500)⁴ = 2.49 × 10²⁷ W`,
            `L / $L_{\\odot}$ = 2.49 × 10²⁷ / 3.83 × 10²⁶ = ${fmt3(lSun)} $L_{\\odot}$`,
          ],
        },
        {
          partId: "b",
          prompt: "Determine the peak emission wavelength λ_max of the star's spectrum in nanometres using Wien's displacement law.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "starPeakWavelengthNm",
          expectedAnswer: fmt3(lPeak, "nm"),
          workingSteps: [`λ_max = (2.90 × 10⁻³) / 6500 = 4.46 × 10⁻⁷ m = ${fmt3(lPeak, "nm")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the apparent brightness b of the star as observed from Earth.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "apparentBrightnessWm2",
          expectedAnswer: fmt3(appB, "W m⁻²"),
          workingSteps: [`b = L / (4πd²) = (2.49 × 10²⁷) / (4π(4.50 × 10¹⁷)²) = ${fmt3(appB, "W m⁻²")}`],
        },
        {
          partId: "d",
          prompt: "In the context of thermal energy transfers on planetary oceans, distinguish between evaporation and boiling.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "evaporationVsBoilingAnchor",
          expectedAnswer: `${evapA}.`,
          workingSteps: [evapA],
        },
      ],
      workedSolution: `(a) ${fmt3(lSun)} $L_{\\odot}$. (b) λ_max = ${fmt3(lPeak, "nm")}. (c) b = ${fmt3(appB, "W m⁻²")}. (d) ${evapA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies L = 4πR²σT⁴ and divides by solar luminosity.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains luminosity = ${fmt3(lSun)} $L_{\\odot}$.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies λ_max T = 2.90 × 10⁻³ m K.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains λ_max = ${fmt3(lPeak, "nm")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies inverse-square apparent brightness b = L / (4πd²).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains b = ${fmt3(appB, "W m⁻²")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States evaporation occurs only at the surface at any temperature and cools remaining liquid.", marks: 1, partId: "d" },
        { code: "B1", criterion: "States boiling forms vapour throughout the bulk liquid at a fixed boiling point.", marks: 1, partId: "d" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Plugin 4 Structured: B.4 Entropy & Second Law (4 Paper 2 items: 8,9,8,8)*/
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 10,
      state1LeftCount: 8,
      state2LeftCount: 5,
      modelLabel: "Two-Chamber Gas Particles",
    };
    const q = solveKind("ib-b4-entropy-microstates-second-law", spec);
    const om1 = numQ(q, "microstatesState1");
    const om2 = numQ(q, "microstatesState2");
    const s2 = numQ(q, "entropyState2JK");
    const ds = numQ(q, "deltaEntropyJK");
    const p2 = numQ(q, "probState2");
    const boltzA = strQ(q, "boltzmannMicrostateAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b4-two-chamber-boltzmann`,
      conceptId: KIND_META["ib-b4-entropy-microstates-second-law"].conceptId,
      templateArchetype: "ib-b4-entropy-microstates-second-law",
      seed: nextSeed(),
      syllabi: ibTag("ib-b4-entropy-microstates-second-law"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b4-entropy-microstates-second-law"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "microstatesState1",
        "microstatesState2",
        "entropyState2JK",
        "deltaEntropyJK",
        "probState2",
      ],
      requiredGivens: [
        { name: "totalParticlesN", value: 10, source: "either" },
        { name: "state1LeftCount", value: 8, source: "either" },
        { name: "state2LeftCount", value: 5, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess combinatorial microstate counting, Boltzmann entropy change, equilibrium probability, and statistical irreversibility",
        subpartStrategy: [
          "Calculate microstate counts for initial and final macrostates",
          "Calculate Boltzmann entropy of the balanced macrostate",
          "Determine statistical entropy change between macrostates",
          "Determine probability of the balanced macrostate and explain spontaneous evolution",
        ],
      },
      stem: "An isolated container divided into two equal chambers holds N = 10 distinguishable gas particles. The system evolves from Macrostate 1 (8 left, 2 right) to Macrostate 2 (5 left, 5 right). Take k_B = 1.38 × 10⁻²³ J K⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the number of accessible microstates Ω₁ for Macrostate 1 and Ω₂ for Macrostate 2.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "microstatesState2",
          expectedAnswer: `Ω₁ = ${fmt3(om1)}, Ω₂ = ${fmt3(om2)}`,
          workingSteps: [
            `Ω₁ = 10! / (8! 2!) = ${fmt3(om1)}`,
            `Ω₂ = 10! / (5! 5!) = ${fmt3(om2)}`,
          ],
        },
        {
          partId: "b",
          prompt: "Calculate the Boltzmann statistical entropy S₂ of Macrostate 2.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "entropyState2JK",
          expectedAnswer: fmt3(s2, "J K⁻¹"),
          workingSteps: [`S₂ = (1.38 × 10⁻²³) ln(252) = ${fmt3(s2, "J K⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Determine the statistical entropy change ΔS = S₂ − S₁.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "deltaEntropyJK",
          expectedAnswer: fmt3(ds, "J K⁻¹"),
          workingSteps: [`ΔS = k_B ln(252 / 45) = ${fmt3(ds, "J K⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Determine the probability of observing Macrostate 2 among all 2¹⁰ = 1024 equally probable microstates.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "probState2",
          expectedAnswer: fmt3(p2),
          workingSteps: [`P = 252 / 1024 = ${fmt3(p2)}`],
        },
        {
          partId: "e",
          prompt: "Explain in statistical terms why an isolated macroscopic gas never spontaneously returns to an uneven distribution.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "boltzmannMicrostateAnchor",
          expectedAnswer: `${boltzA}.`,
          workingSteps: [boltzA],
        },
      ],
      workedSolution: `(a) Ω₁ = ${fmt3(om1)}, Ω₂ = ${fmt3(om2)}. (b) S₂ = ${fmt3(s2, "J K⁻¹")}. (c) ΔS = ${fmt3(ds, "J K⁻¹")}. (d) P = ${fmt3(p2)}. (e) ${boltzA}.`,
      markScheme: [
        { code: "A1", criterion: `Evaluates Ω₁ = 10!/(8!2!) = ${fmt3(om1)}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Evaluates Ω₂ = 10!/(5!5!) = ${fmt3(om2)}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Applies S = k_B ln Ω to obtain S₂ = ${fmt3(s2, "J K⁻¹")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies ΔS = k_B ln(Ω₂/Ω₁).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains ΔS = ${fmt3(ds, "J K⁻¹")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Computes P = 252/1024 = ${fmt3(p2)}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States every individual microstate is equally probable.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Notes the balanced macrostate has vastly greater Ω and highest entropy.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 600,
      coldTempK: 300,
      heatTransferJ: 4800,
    };
    const q = solveKind("ib-b4-entropy-microstates-second-law", spec);
    const dsH = numQ(q, "deltaSHotJK");
    const dsC = numQ(q, "deltaSColdJK");
    const dsU = numQ(q, "deltaSUniverseJK");
    const wMax = numQ(q, "maxWorkFromHotQJ");
    const clA = strQ(q, "clausiusStatementAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b4-two-reservoir-carnot`,
      conceptId: KIND_META["ib-b4-entropy-microstates-second-law"].conceptId,
      templateArchetype: "ib-b4-entropy-microstates-second-law",
      seed: nextSeed(),
      syllabi: ibTag("ib-b4-entropy-microstates-second-law"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b4-entropy-microstates-second-law"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "deltaSHotJK",
        "deltaSColdJK",
        "deltaSUniverseJK",
        "maxWorkFromHotQJ",
      ],
      requiredGivens: [
        { name: "hotTempK", value: 600, unit: "K", source: "either" },
        { name: "coldTempK", value: 300, unit: "K", source: "either" },
        { name: "heatTransferJ", value: 4800, unit: "J", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess macroscopic reservoir entropy changes, irreversible universe entropy production, Carnot work limit, and Clausius second law",
        subpartStrategy: [
          "Calculate entropy changes of hot and cold reservoirs",
          "Determine net universe entropy increase",
          "Calculate maximum work extractable by a reversible Carnot engine",
          "State the Clausius formulation of the second law",
        ],
      },
      stem: "Within an isolated enclosure, Q = 4800 J of thermal energy transfers irreversibly through a conducting metal bridge from a hot reservoir at T_H = 600 K to a cold reservoir at T_C = 300 K.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the entropy change ΔS_H of the hot reservoir.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "deltaSHotJK",
          expectedAnswer: fmt3(dsH, "J K⁻¹"),
          workingSteps: [`ΔS_H = −4800 / 600 = ${fmt3(dsH, "J K⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the entropy change ΔS_C of the cold reservoir.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "deltaSColdJK",
          expectedAnswer: fmt3(dsC, "J K⁻¹"),
          workingSteps: [`ΔS_C = +4800 / 300 = ${fmt3(dsC, "J K⁻¹")}`],
        },
        {
          partId: "c",
          prompt: "Deduce the net entropy change ΔS_univ of the isolated system and state what its sign demonstrates.",
          marks: 2,
          dependsOnPartIds: ["a", "b"],
          targetMode: "quantitative",
          targetQuantityKey: "deltaSUniverseJK",
          expectedAnswer: `${fmt3(dsU, "J K⁻¹")} (positive, confirming an irreversible spontaneous process)`,
          workingSteps: [`ΔS_univ = ${fmt3(dsC)} + (${fmt3(dsH)}) = ${fmt3(dsU, "J K⁻¹")} > 0`],
        },
        {
          partId: "d",
          prompt: "If instead a reversible Carnot engine extracted Q = 4800 J from the 600 K reservoir and exhausted heat to the 300 K reservoir, calculate the maximum useful work it could perform.",
          marks: 3,
          targetMode: "quantitative",
          targetQuantityKey: "maxWorkFromHotQJ",
          expectedAnswer: fmt3(wMax, "J"),
          workingSteps: [
            `η_Carnot = 1 − 300/600 = 0.50`,
            `W_max = 0.50 × 4800 = ${fmt3(wMax, "J")}`,
          ],
        },
        {
          partId: "e",
          prompt: "State the Clausius form of the second law of thermodynamics.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "clausiusStatementAnchor",
          expectedAnswer: `${clA}.`,
          workingSteps: [clA],
        },
      ],
      workedSolution: `(a) ${fmt3(dsH, "J K⁻¹")}. (b) ${fmt3(dsC, "J K⁻¹")}. (c) ΔS_univ = ${fmt3(dsU, "J K⁻¹")}. (d) W_max = ${fmt3(wMax, "J")}. (e) ${clA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates ΔS_H = −Q/T_H = ${fmt3(dsH, "J K⁻¹")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Calculates ΔS_C = +Q/T_C = ${fmt3(dsC, "J K⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Sums to ΔS_univ = ${fmt3(dsU, "J K⁻¹")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Notes ΔS_univ > 0 confirms irreversibility under the second law.", marks: 1, partId: "c" },
        { code: "M1", criterion: "Calculates Carnot efficiency η_Carnot = 1 − T_C/T_H = 0.50.", marks: 1, partId: "d" },
        { code: "M1", criterion: "Multiplies η_Carnot by Q_H = 4800 J.", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains W_max = ${fmt3(wMax, "J")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States thermal energy cannot transfer spontaneously from colder to hotter body.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Specifies 'without external work being done on the system'.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 800,
      coldTempK: 320,
      heatTransferJ: 6400,
      gasWorkByGasJ: 2200,
    };
    const q = solveKind("ib-b4-entropy-microstates-second-law", spec);
    const dU = numQ(q, "firstLawDeltaUJ");
    const etaPct = numQ(q, "carnotEfficiencyPct");
    const qMin = numQ(q, "minRejectedHeatJ");
    const kpA = strQ(q, "kelvinPlanckStatementAnchor");
    const fLawA = strQ(q, "clausiusFirstLawSignAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b4-clausius-kelvin-engine`,
      conceptId: KIND_META["ib-b4-entropy-microstates-second-law"].conceptId,
      templateArchetype: "ib-b4-entropy-microstates-second-law",
      seed: nextSeed(),
      syllabi: ibTag("ib-b4-entropy-microstates-second-law"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-b4-entropy-microstates-second-law"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "firstLawDeltaUJ",
        "carnotEfficiencyPct",
        "minRejectedHeatJ",
      ],
      requiredGivens: [
        { name: "hotTempK", value: 800, unit: "K", source: "either" },
        { name: "coldTempK", value: 320, unit: "K", source: "either" },
        { name: "heatTransferJ", value: 6400, unit: "J", source: "either" },
        { name: "gasWorkByGasJ", value: 2200, unit: "J", source: "stem" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Clausius first law sign convention, Carnot efficiency limit, minimum rejected heat, and Kelvin-Planck statement",
        subpartStrategy: [
          "Explain Clausius first law sign convention and compute internal energy change",
          "Calculate Carnot efficiency limit as a percentage",
          "Calculate minimum thermal energy rejected to the cold reservoir",
          "State the Kelvin-Planck form of the second law",
        ],
      },
      stem: "A monatomic ideal gas inside a cyclic heat engine operates between a hot reservoir at T_H = 800 K and a cold sink at T_C = 320 K. During an expansion stroke, the gas absorbs Q = 6400 J of thermal energy and performs W = 2200 J of work on the piston.",
      parts: [
        {
          partId: "a",
          prompt: "State the Clausius sign convention for Q = ΔU + W.",
          marks: 1,
          targetMode: "qualitative",
          targetQuantityKey: "clausiusFirstLawSignAnchor",
          expectedAnswer: `${fLawA}.`,
          workingSteps: [fLawA],
        },
        {
          partId: "b",
          prompt: "Calculate the change in internal energy ΔU of the gas during this expansion stroke.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "firstLawDeltaUJ",
          expectedAnswer: fmt3(dU, "J"),
          workingSteps: [`ΔU = Q − W = 6400 − 2200 = ${fmt3(dU, "J")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the maximum theoretical percentage efficiency (Carnot efficiency) of any heat engine operating between 800 K and 320 K.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "carnotEfficiencyPct",
          expectedAnswer: fmt3(etaPct, "%"),
          workingSteps: [`η_Carnot = (1 − 320/800) × 100% = ${fmt3(etaPct, "%")}`],
        },
        {
          partId: "d",
          prompt: "Determine the minimum thermal energy Q_C that must be rejected to the 320 K sink per 6400 J absorbed at 800 K.",
          marks: 1,
          dependsOnPartIds: ["c"],
          targetMode: "quantitative",
          targetQuantityKey: "minRejectedHeatJ",
          expectedAnswer: fmt3(qMin, "J"),
          workingSteps: [`Q_C,min = 6400 × (320/800) = ${fmt3(qMin, "J")}`],
        },
        {
          partId: "e",
          prompt: "State the Kelvin-Planck form of the second law of thermodynamics.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "kelvinPlanckStatementAnchor",
          expectedAnswer: `${kpA}.`,
          workingSteps: [kpA],
        },
      ],
      workedSolution: `(a) ${fLawA}. (b) ΔU = ${fmt3(dU, "J")}. (c) η_Carnot = ${fmt3(etaPct, "%")}. (d) Q_C,min = ${fmt3(qMin, "J")}. (e) ${kpA}.`,
      markScheme: [
        { code: "B1", criterion: "Defines Q > 0 as heat supplied to gas and W > 0 as work done by expanding gas.", marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies ΔU = Q − W with positive W = 2200 J.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ΔU = ${fmt3(dU, "J")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies η_Carnot = 1 − T_C/T_H in kelvin.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains Carnot efficiency = ${fmt3(etaPct, "%")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Calculates minimum rejected heat = ${fmt3(qMin, "J")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States no cyclic engine can convert heat from a single reservoir entirely into work.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Notes some heat must always be rejected to a colder thermal sink.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 12,
      state1LeftCount: 10,
      state2LeftCount: 6,
      modelLabel: "Twelve-Coin Combinatorial Model",
    };
    const q = solveKind("ib-b4-entropy-microstates-second-law", spec);
    const om1 = numQ(q, "microstatesState1");
    const om2 = numQ(q, "microstatesState2");
    const tot = numQ(q, "totalMicrostates");
    const s1 = numQ(q, "entropyState1JK");
    const ds = numQ(q, "deltaEntropyJK");
    const locA = strQ(q, "localEntropyDecreaseAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-b4-twelve-coin-model`,
      conceptId: KIND_META["ib-b4-entropy-microstates-second-law"].conceptId,
      templateArchetype: "ib-b4-entropy-microstates-second-law",
      seed: nextSeed(),
      syllabi: ibTag("ib-b4-entropy-microstates-second-law"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("ib-b4-entropy-microstates-second-law"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "microstatesState1",
        "microstatesState2",
        "totalMicrostates",
        "entropyState1JK",
        "deltaEntropyJK",
      ],
      requiredGivens: [
        { name: "totalParticlesN", value: 12, source: "either" },
        { name: "state1LeftCount", value: 10, source: "either" },
        { name: "state2LeftCount", value: 6, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess combinatorial coin-flip microstates, total state space, Boltzmann entropy difference, and local entropy decreases",
        subpartStrategy: [
          "Calculate total possible microstates for twelve coins",
          "Calculate microstates for initial and balanced macrostates",
          "Calculate initial entropy and entropy increase",
          "Explain local entropy decreases in non-isolated systems",
        ],
      },
      stem: "A physics class models thermodynamic microstates using N = 12 distinguishable fair coins tossed in a tray. The tray changes from Macrostate 1 (10 heads, 2 tails) to Macrostate 2 (6 heads, 6 tails). Take k_B = 1.38 × 10⁻²³ J K⁻¹.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the total number of possible microstates 2^N across all macrostates of the 12 coins.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "totalMicrostates",
          expectedAnswer: fmt3(tot),
          workingSteps: [`2¹² = ${fmt3(tot)}`],
        },
        {
          partId: "b",
          prompt: "Calculate the number of microstates Ω₁ for (10 heads, 2 tails) and Ω₂ for (6 heads, 6 tails).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "microstatesState2",
          expectedAnswer: `Ω₁ = ${fmt3(om1)}, Ω₂ = ${fmt3(om2)}`,
          workingSteps: [
            `Ω₁ = 12! / (10! 2!) = ${fmt3(om1)}`,
            `Ω₂ = 12! / (6! 6!) = ${fmt3(om2)}`,
          ],
        },
        {
          partId: "c",
          prompt: "Calculate the initial Boltzmann entropy S₁ = k_B ln Ω₁.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "entropyState1JK",
          expectedAnswer: fmt3(s1, "J K⁻¹"),
          workingSteps: [`S₁ = (1.38 × 10⁻²³) ln(66) = ${fmt3(s1, "J K⁻¹")}`],
        },
        {
          partId: "d",
          prompt: "Calculate the entropy increase ΔS = k_B ln(Ω₂/Ω₁) from Macrostate 1 to Macrostate 2.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "deltaEntropyJK",
          expectedAnswer: fmt3(ds, "J K⁻¹"),
          workingSteps: [`ΔS = (1.38 × 10⁻²³) ln(924 / 66) = (1.38 × 10⁻²³) ln(14) = ${fmt3(ds, "J K⁻¹")}`],
        },
        {
          partId: "e",
          prompt: "If a student manually flips coins back into the ordered (10 heads, 2 tails) state, explain why this local entropy decrease does not violate the second law of thermodynamics.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "localEntropyDecreaseAnchor",
          expectedAnswer: `${locA}.`,
          workingSteps: [locA],
        },
      ],
      workedSolution: `(a) 2¹² = ${fmt3(tot)}. (b) Ω₁ = ${fmt3(om1)}, Ω₂ = ${fmt3(om2)}. (c) S₁ = ${fmt3(s1, "J K⁻¹")}. (d) ΔS = ${fmt3(ds, "J K⁻¹")}. (e) ${locA}.`,
      markScheme: [
        { code: "A1", criterion: `Computes 2¹² = ${fmt3(tot)}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Computes Ω₁ = ${fmt3(om1)}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes Ω₂ = ${fmt3(om2)}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes S₁ = ${fmt3(s1, "J K⁻¹")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Applies ΔS = k_B ln(Ω₂/Ω₁).", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains ΔS = ${fmt3(ds, "J K⁻¹")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "Identifies the tray of coins as a non-isolated system once acted on externally.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Explains the student's metabolic heat raises surroundings' entropy by an equal or greater amount.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Plugin 5 Structured: A.5 Minkowski & Galilean (4 Paper 2 items:10,9,8,8)*/
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.6,
      event1X: 2.0,
      event1Ct: 4.0,
      event2X: 6.0,
      event2Ct: 4.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    };
    const q = solveKind("ib-a5-minkowski-events-galilean", spec);
    const ang = numQ(q, "axisAngleDeg");
    const ctA = numQ(q, "event1CtPrime");
    const ctB = numQ(q, "event2CtPrime");
    const dct = numQ(q, "deltaCtPrime");
    const ds2 = numQ(q, "pairIntervalSq");
    const simA = strQ(q, "simultaneityOrderAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a5-simultaneity-full`,
      conceptId: KIND_META["ib-a5-minkowski-events-galilean"].conceptId,
      templateArchetype: "ib-a5-minkowski-events-galilean",
      seed: nextSeed(),
      syllabi: ibTag("ib-a5-minkowski-events-galilean"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a5-minkowski-events-galilean"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "axisAngleDeg",
        "event1CtPrime",
        "event2CtPrime",
        "deltaCtPrime",
        "pairIntervalSq",
      ],
      requiredGivens: [
        { name: "beta", value: 0.6, source: "either" },
        { name: "event1X", value: 2.0, unit: "ls", source: "either" },
        { name: "event1Ct", value: 4.0, unit: "ls", source: "either" },
        { name: "event2X", value: 6.0, unit: "ls", source: "either" },
        { name: "event2Ct", value: 4.0, unit: "ls", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Minkowski axis angle, Lorentz event times, relativity of simultaneity ordering, and invariant spacetime interval",
        subpartStrategy: [
          "Calculate Lorentz axis tilt angle on the Minkowski diagram",
          "Calculate primed time coordinates for both events",
          "Determine primed time difference and explain time ordering via simultaneity lines",
          "Calculate invariant spacetime interval squared between the events",
        ],
      },
      stem: "In inertial frame S, two signal beacons flash simultaneously at ct = 4.0 ls: Event A at x = 2.0 ls and Event B at x = 6.0 ls. Inertial frame S′ moves along +x at v = 0.60c (γ = 1.25) with coinciding origins at t = t′ = 0.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the angle θ between the ct and ct′ axes on the 1:1 Minkowski diagram.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "axisAngleDeg",
          expectedAnswer: fmt3(ang, "°"),
          workingSteps: [`tan θ = 0.60 ⇒ θ = arctan(0.60) = ${fmt3(ang, "°")}`],
        },
        {
          partId: "b",
          prompt: "Use the Lorentz transformation ct′ = γ(ct − βx) to calculate ct′_A for Event A and ct′_B for Event B.",
          marks: 3,
          targetMode: "quantitative",
          targetQuantityKey: "event1CtPrime",
          expectedAnswer: `ct′_A = ${fmt3(ctA, "ls")}, ct′_B = ${fmt3(ctB, "ls")}`,
          workingSteps: [
            `ct′_A = 1.25(4.0 − 0.60 × 2.0) = 1.25(2.8) = ${fmt3(ctA, "ls")}`,
            `ct′_B = 1.25(4.0 − 0.60 × 6.0) = 1.25(0.4) = ${fmt3(ctB, "ls")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Determine the time difference Δ(ct′) = ct′_B − ct′_A in frame S′.",
          marks: 1,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "deltaCtPrime",
          expectedAnswer: fmt3(dct, "ls"),
          workingSteps: [`Δ(ct′) = ${fmt3(ctB)} − ${fmt3(ctA)} = ${fmt3(dct, "ls")}`],
        },
        {
          partId: "d",
          prompt: "Explain graphically using the dashed simultaneity lines on the Minkowski diagram which event occurs first in frame S′.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "qualitative",
          targetQuantityKey: "simultaneityOrderAnchor",
          expectedAnswer: `${simA}.`,
          workingSteps: [simA],
        },
        {
          partId: "e",
          prompt: "Calculate the invariant squared spacetime interval (Δs)² = (cΔt)² − (Δx)² between Events A and B.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "pairIntervalSq",
          expectedAnswer: fmt3(ds2, "ls²"),
          workingSteps: [`(Δs)² = (4.0 − 4.0)² − (6.0 − 2.0)² = ${fmt3(ds2, "ls²")}`],
        },
      ],
      workedSolution: `(a) θ = ${fmt3(ang, "°")}. (b) ct′_A = ${fmt3(ctA, "ls")}, ct′_B = ${fmt3(ctB, "ls")}. (c) Δ(ct′) = ${fmt3(dct, "ls")}. (d) ${simA}. (e) (Δs)² = ${fmt3(ds2, "ls²")}.`,
      markScheme: [
        { code: "M1", criterion: "Applies tan θ = v/c = 0.60.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains θ = ${fmt3(ang, "°")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Substitutes into ct′ = γ(ct − βx) with γ = 1.25.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ct′_A = ${fmt3(ctA, "ls")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ct′_B = ${fmt3(ctB, "ls")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Calculates Δ(ct′) = ${fmt3(dct, "ls")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Constructs lines of simultaneity parallel to the tilted x′ axis through A and B.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Concludes Event B occurs first in S′ because its line cuts ct′ lower than Event A.", marks: 1, partId: "d" },
        { code: "M1", criterion: "Applies (Δs)² = (cΔt)² − (Δx)².", marks: 1, partId: "e" },
        { code: "A1", criterion: `Obtains (Δs)² = ${fmt3(ds2, "ls²")}.`, marks: 1, partId: "e" },
      ],
      totalMarks: 10,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "calibration-hyperbola",
      beta: 0.8,
      event1X: 4.0,
      event1Ct: 5.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    };
    const q = solveKind("ib-a5-minkowski-events-galilean", spec);
    const gam = numQ(q, "gamma");
    const tickCt = numQ(q, "ctPrimeTickCtCoord");
    const tickX = numQ(q, "ctPrimeTickXCoord");
    const stretch = numQ(q, "primedAxisStretchFactor");
    const hypA = strQ(q, "calibrationHyperbolaAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a5-calibration-hyperbola`,
      conceptId: KIND_META["ib-a5-minkowski-events-galilean"].conceptId,
      templateArchetype: "ib-a5-minkowski-events-galilean",
      seed: nextSeed(),
      syllabi: ibTag("ib-a5-minkowski-events-galilean"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a5-minkowski-events-galilean"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "gamma",
        "ctPrimeTickCtCoord",
        "ctPrimeTickXCoord",
        "primedAxisStretchFactor",
      ],
      requiredGivens: [
        { name: "beta", value: 0.8, source: "either" },
        { name: "calibrationS0", value: 2.0, unit: "ls", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess hyperbolic calibration of primed axes on a Minkowski spacetime diagram using invariant curves",
        subpartStrategy: [
          "Calculate Lorentz factor for the moving frame",
          "Determine unprimed time and space coordinates of the calibration tick on ct prime",
          "Calculate Euclidean paper stretch factor of primed unit ticks",
          "Explain why invariant hyperbolae calibrate unequal axis scales",
        ],
      },
      stem: "A 1:1 Minkowski spacetime diagram displays frame S′ moving at v = 0.80c relative to frame S, together with the invariant calibration hyperbolae (ct)² − x² = ±s₀² where s₀ = 2.0 ls.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the Lorentz factor γ for v = 0.80c.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "gamma",
          expectedAnswer: fmt3(gam),
          workingSteps: [`γ = 1 / √(1 − 0.80²) = 1 / 0.60 = ${fmt3(gam)}`],
        },
        {
          partId: "b",
          prompt: "Determine the unprimed coordinate ct where the timelike hyperbola (ct)² − x² = +(2.0 ls)² intersects the ct′ axis (at ct′ = 2.0 ls, x′ = 0).",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "ctPrimeTickCtCoord",
          expectedAnswer: fmt3(tickCt, "ls"),
          workingSteps: [`Along x′ = 0, ct = γ s₀ = ${fmt3(gam)} × 2.0 = ${fmt3(tickCt, "ls")}`],
        },
        {
          partId: "c",
          prompt: "Determine the corresponding unprimed position coordinate x of that calibration intersection point.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "ctPrimeTickXCoord",
          expectedAnswer: fmt3(tickX, "ls"),
          workingSteps: [`x = β ct = 0.80 × ${fmt3(tickCt)} = ${fmt3(tickX, "ls")}`],
        },
        {
          partId: "d",
          prompt: "Calculate the geometric stretch ratio √(x² + (ct)²) / s₀ comparing paper tick spacing on ct′ to that on ct.",
          marks: 2,
          dependsOnPartIds: ["b", "c"],
          targetMode: "quantitative",
          targetQuantityKey: "primedAxisStretchFactor",
          expectedAnswer: fmt3(stretch),
          workingSteps: [
            `Stretch factor = √((1 + β²)/(1 − β²)) = √(1.64 / 0.36) = ${fmt3(stretch)}`,
          ],
        },
        {
          partId: "e",
          prompt: "Explain why invariant calibration hyperbolae are needed to read primed coordinates on a Minkowski diagram.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "calibrationHyperbolaAnchor",
          expectedAnswer: `${hypA}.`,
          workingSteps: [hypA],
        },
      ],
      workedSolution: `(a) γ = ${fmt3(gam)}. (b) ct = ${fmt3(tickCt, "ls")}. (c) x = ${fmt3(tickX, "ls")}. (d) Stretch ratio = ${fmt3(stretch)}. (e) ${hypA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates γ = 1/√(1 − 0.80²) = ${fmt3(gam)}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Applies x = βct into (ct)² − x² = s₀² (or inverse Lorentz transform ct = γct′).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains ct = ${fmt3(tickCt, "ls")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies x = βct = γβs₀.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains x = ${fmt3(tickX, "ls")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Computes Euclidean paper distance √(x² + (ct)²) divided by s₀.", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains stretch factor = ${fmt3(stretch)}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States unit ticks on tilted ct′ and x′ are spaced further apart on paper than on ct and x.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Explains the invariant hyperbolae (ct)² − x² = ±s₀² define equal proper intervals across frames.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "galilean-vs-lorentz",
      beta: 0.6,
      event1X: 5.0,
      event1Ct: 4.0,
      particleSpeedBeta: 0.9,
      calibrationS0: 2.0,
      unitLabel: "ls",
    };
    const q = solveKind("ib-a5-minkowski-events-galilean", spec);
    const xGal = numQ(q, "event1GalileanXPrime");
    const uGal = numQ(q, "galileanUPrimeBeta");
    const xLor = numQ(q, "event1XPrime");
    const uLor = numQ(q, "lorentzUPrimeBeta");
    const postA = strQ(q, "einsteinPostulatesAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a5-galilean-vs-lorentz`,
      conceptId: KIND_META["ib-a5-minkowski-events-galilean"].conceptId,
      templateArchetype: "ib-a5-minkowski-events-galilean",
      seed: nextSeed(),
      syllabi: ibTag("ib-a5-minkowski-events-galilean"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "standard",
      domain: domainForKind("ib-a5-minkowski-events-galilean"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "event1GalileanXPrime",
        "galileanUPrimeBeta",
        "event1XPrime",
        "lorentzUPrimeBeta",
      ],
      requiredGivens: [
        { name: "beta", value: 0.6, source: "either" },
        { name: "event1X", value: 5.0, unit: "ls", source: "either" },
        { name: "event1Ct", value: 4.0, unit: "ls", source: "either" },
        { name: "particleSpeedBeta", value: 0.9, source: "stem" },
      ],
      questionPlan: {
        targetSummary:
          "Assess direct quantitative contrast between Galilean and Lorentz coordinate and velocity transformations alongside special relativity postulates",
        subpartStrategy: [
          "Calculate classical Galilean event position and relative velocity",
          "Calculate relativistic Lorentz event position and velocity",
          "State Einstein's two postulates of special relativity",
        ],
      },
      stem: "A cruiser S′ moves along +x at v = 0.60c (γ = 1.25) relative to station frame S. In frame S, Event A occurs at x = 5.0 ls, ct = 4.0 ls, and a probe travels in the +x direction at u = 0.90c.",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the Galilean position x′_G of Event A using x′ = x − vt.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "event1GalileanXPrime",
          expectedAnswer: fmt3(xGal, "ls"),
          workingSteps: [`x′_G = 5.0 − 0.60(4.0) = ${fmt3(xGal, "ls")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the classical Galilean velocity u′_G of the probe relative to cruiser S′.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "galileanUPrimeBeta",
          expectedAnswer: fmt3(uGal, "c"),
          workingSteps: [`u′_G = 0.90c − 0.60c = ${fmt3(uGal, "c")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the correct Lorentz coordinate x′ of Event A in frame S′.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "event1XPrime",
          expectedAnswer: fmt3(xLor, "ls"),
          workingSteps: [`x′ = γ(x − βct) = 1.25 × ${fmt3(xGal)} = ${fmt3(xLor, "ls")}`],
        },
        {
          partId: "d",
          prompt: "Calculate the correct relativistic velocity u′ of the probe in frame S′.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "lorentzUPrimeBeta",
          expectedAnswer: fmt3(uLor, "c"),
          workingSteps: [`u′/c = (0.90 − 0.60) / (1 − 0.90 × 0.60) = 0.30 / 0.46 = ${fmt3(uLor, "c")}`],
        },
        {
          partId: "e",
          prompt: "State Einstein's two postulates of special relativity.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "einsteinPostulatesAnchor",
          expectedAnswer: `${postA}.`,
          workingSteps: [postA],
        },
      ],
      workedSolution: `(a) ${fmt3(xGal, "ls")}. (b) ${fmt3(uGal, "c")}. (c) x′ = ${fmt3(xLor, "ls")}. (d) u′ = ${fmt3(uLor, "c")}. (e) ${postA}.`,
      markScheme: [
        { code: "A1", criterion: `Calculates Galilean x′_G = ${fmt3(xGal, "ls")}.`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Calculates Galilean u′_G = ${fmt3(uGal, "c")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies x′ = γ(x − vt) with γ = 1.25.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains Lorentz x′ = ${fmt3(xLor, "ls")}.`, marks: 1, partId: "c" },
        { code: "M1", criterion: "Applies u′ = (u − v)/(1 − uv/c²).", marks: 1, partId: "d" },
        { code: "A1", criterion: `Obtains relativistic u′ = ${fmt3(uLor, "c")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States physical laws have the same form in all inertial reference frames.", marks: 1, partId: "e" },
        { code: "B1", criterion: "States speed of light in vacuum c is invariant for all inertial observers.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "calibration-hyperbola",
      beta: 0.8,
      event1X: 4.0,
      event1Ct: 5.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    };
    const q = solveKind("ib-a5-minkowski-events-galilean", spec);
    const ds2 = numQ(q, "event1IntervalSq");
    const cdt0 = numQ(q, "event1ProperTimeLs");
    const ang = numQ(q, "axisAngleDeg");
    const lcA = strQ(q, "lightConeCausalityAnchor");
    const invA = strQ(q, "spacetimeIntervalInvarianceAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-a5-proper-time-lightcone`,
      conceptId: KIND_META["ib-a5-minkowski-events-galilean"].conceptId,
      templateArchetype: "ib-a5-minkowski-events-galilean",
      seed: nextSeed(),
      syllabi: ibTag("ib-a5-minkowski-events-galilean"),
      format: "structured",
      questionStyle: "mixed-exam",
      difficulty: "higher",
      domain: domainForKind("ib-a5-minkowski-events-galilean"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "event1IntervalSq",
        "event1ProperTimeLs",
        "axisAngleDeg",
      ],
      requiredGivens: [
        { name: "beta", value: 0.8, source: "either" },
        { name: "event1X", value: 4.0, unit: "ls", source: "either" },
        { name: "event1Ct", value: 5.0, unit: "ls", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess invariant timelike spacetime interval, proper time on a worldline, worldline tilt angle, and light-cone causality",
        subpartStrategy: [
          "Calculate invariant spacetime interval squared from origin to decay event",
          "Determine proper time elapsed along the particle worldline",
          "Calculate angle between worldline and time axis",
          "Explain invariance of spacetime interval and role of the light cone",
        ],
      },
      stem: "An unstable particle created at the origin O (x = 0, ct = 0) travels at constant speed v = 0.80c along +x in laboratory frame S and decays at Event A (x = 4.0 ls, ct = 5.0 ls).",
      parts: [
        {
          partId: "a",
          prompt: "Calculate the invariant squared spacetime interval (Δs)² between creation at O and decay at Event A.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "event1IntervalSq",
          expectedAnswer: fmt3(ds2, "ls²"),
          workingSteps: [`(Δs)² = (5.0)² − (4.0)² = 25 − 16 = ${fmt3(ds2, "ls²")}`],
        },
        {
          partId: "b",
          prompt: "Deduce the proper time interval cΔt₀ (in ls) recorded by a clock co-moving with the particle.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "event1ProperTimeLs",
          expectedAnswer: fmt3(cdt0, "ls"),
          workingSteps: [`In particle rest frame Δx′ = 0, so cΔt₀ = √(Δs)² = √9.0 = ${fmt3(cdt0, "ls")}`],
        },
        {
          partId: "c",
          prompt: "Calculate the angle θ between the particle's worldline (ct′ axis) and the laboratory ct axis.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "axisAngleDeg",
          expectedAnswer: fmt3(ang, "°"),
          workingSteps: [`θ = arctan(0.80) = ${fmt3(ang, "°")}`],
        },
        {
          partId: "d",
          prompt: "Outline what is meant by an invariant spacetime interval and explain the significance of the 45° light cone on a Minkowski diagram.",
          marks: 3,
          targetMode: "qualitative",
          targetQuantityKey: "lightConeCausalityAnchor",
          expectedAnswer: `${invA}. Furthermore, ${lcA}.`,
          workingSteps: [invA, lcA],
        },
      ],
      workedSolution: `(a) (Δs)² = ${fmt3(ds2, "ls²")}. (b) cΔt₀ = ${fmt3(cdt0, "ls")}. (c) θ = ${fmt3(ang, "°")}. (d) ${invA}. ${lcA}.`,
      markScheme: [
        { code: "M1", criterion: "Applies (Δs)² = (cΔt)² − (Δx)².", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains (Δs)² = ${fmt3(ds2, "ls²")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Sets Δx′ = 0 in the particle rest frame so cΔt₀ = √((Δs)²).", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains cΔt₀ = ${fmt3(cdt0, "ls")} (matching Δt / γ = 5.0 / 1.67).`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Applies tan θ = 0.80 to obtain θ = ${fmt3(ang, "°")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "States (Δs)² has the identical value for all inertial observers.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Notes 45° light cone bisects both orthogonal and primed axes (invariant speed c).", marks: 1, partId: "d" },
        { code: "B1", criterion: "States massive particles and causal signals remain inside the light cone (v < c).", marks: 1, partId: "d" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Plugin 6 Structured: Tools 1-3 Paper 1B (4 Data-Based items: 9,9,8,8m)  */
  /* ------------------------------------------------------------------------ */
  {
    const spec: Record<string, unknown> = {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Extension x (m)",
      yLabel: "Force F (N)",
      experimentContext: "IB Paper 1B Hooke's Law Force–Extension Investigation",
      points: [
        { x: 0.04, y: 1.5, dy: 0.25 },
        { x: 0.08, y: 2.7, dy: 0.25 },
        { x: 0.12, y: 3.9, dy: 0.25 },
        { x: 0.16, y: 6.4, dy: 0.25, isOutlier: true },
        { x: 0.2, y: 6.3, dy: 0.25 },
        { x: 0.24, y: 7.5, dy: 0.25 },
      ],
    };
    const q = solveKind("ib-tools-paper1b-experiment-suite", spec);
    const mBest = numQ(q, "bestGradient");
    const dm = numQ(q, "gradientUncertainty");
    const pct = numQ(q, "gradientPctUncertainty");
    const dc = numQ(q, "yInterceptUncertainty");
    const sysA = strQ(q, "systematicZeroErrorAnchor");
    const outA = strQ(q, "outlierJustificationAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-tools-p1b-spring`,
      conceptId: KIND_META["ib-tools-paper1b-experiment-suite"].conceptId,
      templateArchetype: "ib-tools-paper1b-experiment-suite",
      seed: nextSeed(),
      syllabi: ibTag("ib-tools-paper1b-experiment-suite"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: domainForKind("ib-tools-paper1b-experiment-suite"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "bestGradient",
        "maxGradient",
        "minGradient",
        "gradientUncertainty",
        "gradientPctUncertainty",
        "yInterceptUncertainty",
      ],
      requiredGivens: [
        { name: "xFirst", value: 0.04, unit: "m", source: "either" },
        { name: "yFirst", value: 1.5, unit: "N", source: "either" },
        { name: "xLast", value: 0.24, unit: "m", source: "either" },
        { name: "yLast", value: 7.5, unit: "N", source: "either" },
        { name: "dy", value: 0.25, unit: "N", source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Paper One B graphical gradient, extreme-line gradient and intercept uncertainties, systematic zero offset, and outlier handling",
        subpartStrategy: [
          "Determine best-fit spring constant gradient excluding the anomalous datum",
          "Calculate absolute and percentage uncertainty in gradient from extreme lines",
          "Determine vertical intercept uncertainty and diagnose systematic zero error",
          "Justify excluding the circled anomalous point",
        ],
      },
      stem: "In an IB Paper 1B investigation of a helical spring, force F is plotted against extension x with symmetric ±0.25 N uncertainty bars from (0.040 m, 1.50 N) to (0.240 m, 7.50 N). Point 4 at (0.160 m, 6.40 N) is circled as an anomalous datum.",
      parts: [
        {
          partId: "a",
          prompt: "Determine the best-fit gradient k of the valid linear data (excluding the circled outlier).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "bestGradient",
          expectedAnswer: fmt3(mBest, "N m⁻¹"),
          workingSteps: [`k = (7.50 − 1.50) / (0.240 − 0.040) = 6.00 / 0.200 = ${fmt3(mBest, "N m⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Using the dashed maximum and minimum gradient lines anchored at the first and last valid uncertainty bars, calculate the absolute uncertainty Δk and percentage uncertainty in k.",
          marks: 3,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "gradientPctUncertainty",
          expectedAnswer: `Δk = ${fmt3(dm, "N m⁻¹")} (${fmt3(pct, "%")})`,
          workingSteps: [
            `m_max = (7.75 − 1.25)/0.200 = 32.5 N m⁻¹, m_min = (7.25 − 1.75)/0.200 = 27.5 N m⁻¹`,
            `Δk = (32.5 − 27.5)/2 = ${fmt3(dm, "N m⁻¹")}; percentage uncertainty = (${fmt3(dm)} / ${fmt3(mBest)}) × 100% = ${fmt3(pct, "%")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Determine the uncertainty Δc in the vertical intercept and explain what the positive y-intercept (c = +0.30 N) indicates physically.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "yInterceptUncertainty",
          expectedAnswer: `Δc = ${fmt3(dc, "N")}; ${sysA}`,
          workingSteps: [
            `c_min = 1.25 − 32.5(0.040) = −0.05 N; c_max = 1.75 − 27.5(0.040) = +0.65 N`,
            `Δc = (0.65 − (−0.05)) / 2 = ${fmt3(dc, "N")}`,
            sysA,
          ],
        },
        {
          partId: "d",
          prompt: "Evaluate how the circled anomalous datum at x = 0.160 m should be treated in data processing.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "outlierJustificationAnchor",
          expectedAnswer: `${outA}.`,
          workingSteps: [outA],
        },
      ],
      workedSolution: `(a) k = ${fmt3(mBest, "N m⁻¹")}. (b) Δk = ${fmt3(dm, "N m⁻¹")}, ${fmt3(pct, "%")}. (c) Δc = ${fmt3(dc, "N")}; ${sysA}. (d) ${outA}.`,
      markScheme: [
        { code: "M1", criterion: "Uses wide triangle along best-fit line excluding the circled outlier.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains best-fit gradient k = ${fmt3(mBest, "N m⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Evaluates m_max = 32.5 N m⁻¹ and m_min = 27.5 N m⁻¹.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains Δk = ${fmt3(dm, "N m⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Computes percentage uncertainty = ${fmt3(pct, "%")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains intercept uncertainty Δc = ${fmt3(dc, "N")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Identifies a positive vertical intercept as evidence of a constant systematic zero offset.", marks: 1, partId: "c" },
        { code: "B1", criterion: "States outlier lies well outside uncertainty bars of the trend and is circled/excluded from best-fit line.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Notes the raw datum must remain documented with experimental justification rather than silently deleted.", marks: 1, partId: "d" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "log-linearization",
      linearizationType: "power-log-log",
      xLabel: "ln(L / m)",
      yLabel: "ln(T / s)",
      experimentContext: "IB Paper 1B Log–Log Linearization of Pendulum Period",
      points: [
        { x: -1.6, y: -0.1, dy: 0.06 },
        { x: -1.2, y: 0.1, dy: 0.06 },
        { x: -0.8, y: 0.3, dy: 0.06 },
        { x: -0.4, y: 0.5, dy: 0.06 },
        { x: 0.0, y: 0.7, dy: 0.06 },
      ],
    };
    const q = solveKind("ib-tools-paper1b-experiment-suite", spec);
    const nExp = numQ(q, "powerExponentN");
    const dn = numQ(q, "gradientUncertainty");
    const kPref = numQ(q, "powerPrefactorK");
    const logA = strQ(q, "logLogLinearizationAnchor");
    const randA = strQ(q, "randomVsSystematicAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-tools-p1b-loglog`,
      conceptId: KIND_META["ib-tools-paper1b-experiment-suite"].conceptId,
      templateArchetype: "ib-tools-paper1b-experiment-suite",
      seed: nextSeed(),
      syllabi: ibTag("ib-tools-paper1b-experiment-suite"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "higher",
      domain: domainForKind("ib-tools-paper1b-experiment-suite"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "powerExponentN",
        "bestGradient",
        "gradientUncertainty",
        "powerPrefactorK",
      ],
      requiredGivens: [
        { name: "xFirst", value: -1.6, source: "either" },
        { name: "yFirst", value: -0.1, source: "either" },
        { name: "xLast", value: 0.0, source: "either" },
        { name: "yLast", value: 0.7, source: "either" },
        { name: "dy", value: 0.06, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Paper One B power-law logarithmic linearization, exponent determination with extreme-line uncertainty, prefactor extraction, and error analysis",
        subpartStrategy: [
          "Show algebraically how natural logarithms linearize the power law",
          "Determine exponent and uncertainty from best-fit and extreme gradients",
          "Determine constant prefactor from the vertical intercept",
          "Distinguish random and systematic errors in timing oscillations",
        ],
      },
      stem: "A student tests whether pendulum period T and length L follow the power law T = k Lⁿ by plotting ln(T / s) against ln(L / m) from (−1.60, −0.10 ± 0.06) to (0.00, 0.70 ± 0.06).",
      parts: [
        {
          partId: "a",
          prompt: "Explain how plotting ln T against ln L linearizes T = k Lⁿ and state the physical meaning of the gradient and vertical intercept.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "logLogLinearizationAnchor",
          expectedAnswer: `${logA}.`,
          workingSteps: [logA],
        },
        {
          partId: "b",
          prompt: "Determine the experimental exponent n from the best-fit line.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "powerExponentN",
          expectedAnswer: fmt3(nExp),
          workingSteps: [`n = (0.70 − (−0.10)) / (0.00 − (−1.60)) = 0.80 / 1.60 = ${fmt3(nExp)}`],
        },
        {
          partId: "c",
          prompt: "Calculate the absolute uncertainty Δn in the exponent using the dashed maximum and minimum gradient lines.",
          marks: 2,
          dependsOnPartIds: ["b"],
          targetMode: "quantitative",
          targetQuantityKey: "gradientUncertainty",
          expectedAnswer: fmt3(dn),
          workingSteps: [
            `m_max = (0.76 − (−0.16))/1.60 = 0.575, m_min = (0.64 − (−0.04))/1.60 = 0.425`,
            `Δn = (0.575 − 0.425) / 2 = ${fmt3(dn)}`,
          ],
        },
        {
          partId: "d",
          prompt: "Determine the constant k from the vertical intercept ln k = 0.70 (note theoretical 2π/√g with g = 9.8 m s⁻² equals 2.01 s m⁻¹/²).",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "powerPrefactorK",
          expectedAnswer: fmt3(kPref, "s m⁻¹/²"),
          workingSteps: [`k = e^(0.70) = ${fmt3(kPref, "s m⁻¹/²")}`],
        },
        {
          partId: "e",
          prompt: "Distinguish between random uncertainties and systematic errors when measuring pendulum period with a handheld stopwatch and metre rule.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "randomVsSystematicAnchor",
          expectedAnswer: `${randA}.`,
          workingSteps: [randA],
        },
      ],
      workedSolution: `(a) ${logA}. (b) n = ${fmt3(nExp)}. (c) Δn = ${fmt3(dn)}. (d) k = ${fmt3(kPref, "s m⁻¹/²")}. (e) ${randA}.`,
      markScheme: [
        { code: "B1", criterion: "Writes ln T = n ln L + ln k.", marks: 1, partId: "a" },
        { code: "B1", criterion: "Identifies gradient = n and vertical intercept = ln k.", marks: 1, partId: "a" },
        { code: "M1", criterion: "Computes Δ(ln T)/Δ(ln L) over the plotted line.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains exponent n = ${fmt3(nExp)}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Computes m_max = 0.575 and m_min = 0.425 from endpoint uncertainty bars.", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains Δn = ${fmt3(dn)}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Evaluates k = e^(0.70) = ${fmt3(kPref, "s m⁻¹/²")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "Links stopwatch reaction scatter to random uncertainty reduced by timing 20 oscillations and averaging.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Links measuring to the top rather than centre of mass of the bob to constant systematic error.", marks: 1, partId: "e" },
      ],
      totalMarks: 9,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "log-linearization",
      linearizationType: "exp-semi-log",
      xLabel: "Time t (s)",
      yLabel: "ln(Δθ / K)",
      experimentContext: "IB Paper 1B Semi-Log Thermal Cooling Sensor Investigation",
      points: [
        { x: 0, y: 3.6, dy: 0.1 },
        { x: 20, y: 3.2, dy: 0.1 },
        { x: 40, y: 2.8, dy: 0.1 },
        { x: 60, y: 2.4, dy: 0.1 },
        { x: 80, y: 2.0, dy: 0.1 },
      ],
    };
    const q = solveKind("ib-tools-paper1b-experiment-suite", spec);
    const lam = numQ(q, "expDecayConstant");
    const dLam = numQ(q, "gradientUncertainty");
    const dTheta0 = numQ(q, "powerPrefactorK");
    const varA = strQ(q, "variableControlDesignAnchor");
    const sensA = strQ(q, "tool2SensorSamplingAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-tools-p1b-semilog`,
      conceptId: KIND_META["ib-tools-paper1b-experiment-suite"].conceptId,
      templateArchetype: "ib-tools-paper1b-experiment-suite",
      seed: nextSeed(),
      syllabi: ibTag("ib-tools-paper1b-experiment-suite"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "higher",
      domain: domainForKind("ib-tools-paper1b-experiment-suite"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "expDecayConstant",
        "bestGradient",
        "gradientUncertainty",
        "powerPrefactorK",
      ],
      requiredGivens: [
        { name: "xFirst", value: 0, unit: "s", source: "either" },
        { name: "yFirst", value: 3.6, source: "either" },
        { name: "xLast", value: 80, unit: "s", source: "either" },
        { name: "yLast", value: 2.0, source: "either" },
        { name: "dy", value: 0.1, source: "either" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Paper One B semi-log exponential cooling linearization, decay-rate uncertainty, digital sensor sampling, and variable control",
        subpartStrategy: [
          "Determine cooling decay constant from the negative semi-log gradient",
          "Calculate absolute uncertainty in decay constant from extreme lines",
          "Determine initial excess temperature from vertical intercept",
          "Evaluate variable control and digital temperature sensor benefits",
        ],
      },
      stem: "A digital temperature probe logs the excess temperature Δθ of cooling water above room temperature, modelled by Δθ = Δθ₀ e^(−λt). Plotting ln(Δθ / K) against time t yields five points from (0 s, 3.60 ± 0.10) to (80 s, 2.00 ± 0.10).",
      parts: [
        {
          partId: "a",
          prompt: "Determine the cooling decay constant λ from the gradient of the semi-log best-fit line.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "expDecayConstant",
          expectedAnswer: fmt3(lam, "s⁻¹"),
          workingSteps: [`gradient = (2.00 − 3.60) / 80 = −0.0200 s⁻¹ ⇒ λ = ${fmt3(lam, "s⁻¹")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the absolute uncertainty Δλ in the decay constant using the extreme gradient lines.",
          marks: 2,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "gradientUncertainty",
          expectedAnswer: fmt3(dLam, "s⁻¹"),
          workingSteps: [
            `m_max = (2.10 − 3.50)/80 = −0.0175 s⁻¹, m_min = (1.90 − 3.70)/80 = −0.0225 s⁻¹`,
            `Δλ = |m_max − m_min| / 2 = ${fmt3(dLam, "s⁻¹")}`,
          ],
        },
        {
          partId: "c",
          prompt: "Determine the initial excess temperature Δθ₀ at t = 0 s from the vertical intercept.",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "powerPrefactorK",
          expectedAnswer: fmt3(dTheta0, "K"),
          workingSteps: [`Δθ₀ = e^(3.60) = ${fmt3(dTheta0, "K")}`],
        },
        {
          partId: "d",
          prompt: "Explain the experimental role of independent, dependent, and control variables (such as water mass and draughts) and outline why a calibrated digital sensor improves data quality.",
          marks: 3,
          targetMode: "qualitative",
          targetQuantityKey: "variableControlDesignAnchor",
          expectedAnswer: `${varA}. In addition, ${sensA}.`,
          workingSteps: [varA, sensA],
        },
      ],
      workedSolution: `(a) λ = ${fmt3(lam, "s⁻¹")}. (b) Δλ = ${fmt3(dLam, "s⁻¹")}. (c) Δθ₀ = ${fmt3(dTheta0, "K")}. (d) ${varA}. ${sensA}.`,
      markScheme: [
        { code: "M1", criterion: "Takes natural log: ln(Δθ) = −λt + ln(Δθ₀), so λ = −gradient.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains λ = ${fmt3(lam, "s⁻¹")}.`, marks: 1, partId: "a" },
        { code: "M1", criterion: "Determines extreme slopes −0.0175 s⁻¹ and −0.0225 s⁻¹.", marks: 1, partId: "b" },
        { code: "A1", criterion: `Obtains Δλ = ${fmt3(dLam, "s⁻¹")}.`, marks: 1, partId: "b" },
        { code: "A1", criterion: `Evaluates Δθ₀ = e^(3.60) = ${fmt3(dTheta0, "K")}.`, marks: 1, partId: "c" },
        { code: "B1", criterion: "Identifies time as IV, excess temperature as DV, and ambient temperature/water mass as control variables.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Notes digital logging removes parallax/reaction timing scatter and supports rapid sampling.", marks: 1, partId: "d" },
        { code: "B1", criterion: "Notes sensor calibration is essential to eliminate systematic zero offset.", marks: 1, partId: "d" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  {
    const spec: Record<string, unknown> = {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "tool2-sensor-and-nonsi",
      xLabel: "Squared time t² (s²)",
      yLabel: "Drop height h (m)",
      experimentContext: "IB Tool 2 High-Speed Video Drop Investigation (60 Hz)",
      sensorRateHz: 60,
      valueA: 1.8,
      uncA: 0.036,
      valueB: 0.6,
      uncB: 0.015,
      powerB: -2,
      nonSiValue: 4.5,
      nonSiUnit: "eV",
      points: [
        { x: 0.04, y: 0.22, dy: 0.05 },
        { x: 0.09, y: 0.46, dy: 0.05 },
        { x: 0.16, y: 0.8, dy: 0.05 },
        { x: 0.25, y: 1.24, dy: 0.05 },
        { x: 0.36, y: 1.78, dy: 0.05 },
      ],
    };
    const q = solveKind("ib-tools-paper1b-experiment-suite", spec);
    const mBest = numQ(q, "bestGradient");
    const dm = numQ(q, "gradientUncertainty");
    const pctProp = numQ(q, "propagatedPctUnc");
    const eJ = numQ(q, "convertedSiValue");
    const sensA = strQ(q, "tool2SensorSamplingAnchor");

    out.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-struct-tools-p1b-video-nonsi`,
      conceptId: KIND_META["ib-tools-paper1b-experiment-suite"].conceptId,
      templateArchetype: "ib-tools-paper1b-experiment-suite",
      seed: nextSeed(),
      syllabi: ibTag("ib-tools-paper1b-experiment-suite"),
      format: "structured",
      questionStyle: "experimental",
      difficulty: "standard",
      domain: domainForKind("ib-tools-paper1b-experiment-suite"),
      scenarioSpec: spec,
      hiddenQuantities: [
        "bestGradient",
        "gradientUncertainty",
        "propagatedPctUnc",
        "convertedSiValue",
      ],
      requiredGivens: [
        { name: "valueA", value: 1.8, unit: "m", source: "stem" },
        { name: "uncA", value: 0.036, unit: "m", source: "stem" },
        { name: "valueB", value: 0.6, unit: "s", source: "stem" },
        { name: "uncB", value: 0.015, unit: "s", source: "stem" },
        { name: "nonSiValue", value: 4.5, unit: "eV", source: "stem" },
      ],
      questionPlan: {
        targetSummary:
          "Assess Tool Two video-tracking motion graph, extreme-line gradient uncertainty, quotient-power uncertainty propagation, and non-SI energy conversion",
        subpartStrategy: [
          "Determine best-fit gradient and uncertainty from the video-tracked drop graph",
          "Propagate percentage uncertainty for acceleration from height and squared time",
          "Convert non-SI electronvolt energy into joules",
          "Evaluate video tracking for random uncertainty reduction and calibration",
        ],
      },
      stem: "Using IB Tool 2 video-analysis software at 60 Hz, a student tracks a falling steel sphere and plots drop height h against t² from (0.040 s², 0.22 ± 0.05 m) to (0.360 s², 1.78 ± 0.05 m). For a single check trial, h = 1.800 ± 0.036 m and t = 0.600 ± 0.015 s.",
      parts: [
        {
          partId: "a",
          prompt: "Determine the best-fit gradient of the h versus t² graph (which represents ½g, where standard IB g = 9.8 m s⁻²).",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "bestGradient",
          expectedAnswer: fmt3(mBest, "m s⁻²"),
          workingSteps: [`gradient = (1.78 − 0.22) / (0.360 − 0.040) = 1.56 / 0.320 = ${fmt3(mBest, "m s⁻²")}`],
        },
        {
          partId: "b",
          prompt: "Calculate the absolute uncertainty Δm in the gradient from the dashed extreme lines.",
          marks: 1,
          dependsOnPartIds: ["a"],
          targetMode: "quantitative",
          targetQuantityKey: "gradientUncertainty",
          expectedAnswer: fmt3(dm, "m s⁻²"),
          workingSteps: [
            `m_max = (1.83 − 0.17)/0.320 = 5.19 m s⁻², m_min = (1.73 − 0.27)/0.320 = 4.56 m s⁻²`,
            `Δm = (5.19 − 4.56)/2 = ${fmt3(dm, "m s⁻²")}`,
          ],
        },
        {
          partId: "c",
          prompt: "For the single check trial using g = 2h / t² with h = 1.800 ± 0.036 m and t = 0.600 ± 0.015 s, calculate the percentage uncertainty in g.",
          marks: 2,
          targetMode: "quantitative",
          targetQuantityKey: "propagatedPctUnc",
          expectedAnswer: fmt3(pctProp, "%"),
          workingSteps: [
            `Δg/g = Δh/h + 2(Δt/t) = (0.036/1.800) + 2(0.015/0.600) = 2.0% + 5.0% = ${fmt3(pctProp, "%")}`,
          ],
        },
        {
          partId: "d",
          prompt: "In an auxiliary optical trigger check, a UV photon has energy 4.50 eV. Convert 4.50 eV into joules (e = 1.60 × 10⁻¹⁹ C).",
          marks: 1,
          targetMode: "quantitative",
          targetQuantityKey: "convertedSiValue",
          expectedAnswer: fmt3(eJ, "J"),
          workingSteps: [`E = 4.50 × 1.60 × 10⁻¹⁹ = ${fmt3(eJ, "J")}`],
        },
        {
          partId: "e",
          prompt: "Evaluate how using 60 Hz video-analysis tracking affects random and systematic uncertainties compared with manual stopwatch timing.",
          marks: 2,
          targetMode: "qualitative",
          targetQuantityKey: "tool2SensorSamplingAnchor",
          expectedAnswer: `${sensA}.`,
          workingSteps: [sensA],
        },
      ],
      workedSolution: `(a) ${fmt3(mBest, "m s⁻²")}. (b) Δm = ${fmt3(dm, "m s⁻²")}. (c) ${fmt3(pctProp, "%")}. (d) ${fmt3(eJ, "J")}. (e) ${sensA}.`,
      markScheme: [
        { code: "M1", criterion: "Evaluates Δh/Δ(t²) across full linear span.", marks: 1, partId: "a" },
        { code: "A1", criterion: `Obtains gradient = ${fmt3(mBest, "m s⁻²")} (implying g ≈ 9.75 m s⁻², consistent with 9.8 m s⁻²).`, marks: 1, partId: "a" },
        { code: "A1", criterion: `Calculates Δm = (m_max − m_min)/2 = ${fmt3(dm, "m s⁻²")}.`, marks: 1, partId: "b" },
        { code: "M1", criterion: "Applies fractional uncertainty rule Δh/h + 2(Δt/t).", marks: 1, partId: "c" },
        { code: "A1", criterion: `Obtains percentage uncertainty = ${fmt3(pctProp, "%")}.`, marks: 1, partId: "c" },
        { code: "A1", criterion: `Converts 4.50 eV to ${fmt3(eJ, "J")}.`, marks: 1, partId: "d" },
        { code: "B1", criterion: "States high-frame-rate video tracking eliminates human reaction-time random scatter.", marks: 1, partId: "e" },
        { code: "B1", criterion: "Notes scale/zero calibration in the plane of motion is needed to prevent systematic bias.", marks: 1, partId: "e" },
      ],
      totalMarks: 8,
      generatorModel: model,
    });
  }

  return out;
}

/* ========================================================================== */
/*  Public Generator Entry Point (72 Candidates: 12/Plugin Across 6 Plugins)  */
/* ========================================================================== */

export function generateIbCoreAbToolsCandidates(
  options: GenerateIbCoreAbToolsOptions = {},
): CandidateQuestionInput[] {
  const baseSeed = options.baseSeed ?? IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED;
  const generatorModel =
    options.generatorModel ?? IB_CORE_AB_TOOLS_DEFAULT_MODEL;

  const candidates: CandidateQuestionInput[] = [];
  let cursor = 1;

  // 1. Bank 1: 24 Pure Qualitative Paper 1A MCQs
  for (const bp of QUAL_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const meta = KIND_META[bp.kind];
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const anchorText = strQ(solved, bp.targetQuantityKey);
    const correctText =
      `${bp.correctPrefix ?? ""}${anchorText}${bp.correctSuffix ?? ""}`.trim();
    const optionsList = buildVerbalOptions(correctText, bp.distractors, seed);

    candidates.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-qual-${bp.slug}`,
      conceptId: meta.conceptId,
      templateArchetype: bp.kind,
      seed,
      syllabi: ibTag(bp.kind),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [bp.targetQuantityKey],
      requiredGivens: [],
      questionPlan: {
        targetSummary: `Assess qualitative conceptual understanding in ${meta.planDomainLabel}`,
        distractorStrategy: [
          "Reversing physical cause-and-effect or sign convention",
          "Confusing neighbouring thermodynamic, rotational, or relativistic definitions",
          "Applying a typical examination misconception",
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

  // 2. Bank 2: 24 Quantitative Paper 1A MCQs
  for (const bp of QUANT_MCQ_SPECS) {
    const seed = baseSeed + cursor;
    cursor += 1;
    const meta = KIND_META[bp.kind];
    const solved = solveKind(bp.kind, bp.scenarioSpec);
    const truth = numQ(solved, bp.targetQuantityKey);
    const distractors = bp.buildDistractors(solved);
    const optionsList = buildNumericOptions(truth, bp.unit, distractors, seed);
    const { worked, markCriterion } = bp.buildWorked(solved);

    candidates.push({
      id: `${IB_CORE_AB_TOOLS_ID_PREFIX}-quant-${bp.slug}`,
      conceptId: meta.conceptId,
      templateArchetype: bp.kind,
      seed,
      syllabi: ibTag(bp.kind),
      format: "mcq",
      questionStyle: bp.questionStyle,
      difficulty: bp.difficulty,
      domain: domainForKind(bp.kind),
      scenarioSpec: bp.scenarioSpec,
      hiddenQuantities: [...bp.hiddenQuantities],
      requiredGivens: [...bp.requiredGivens],
      questionPlan: {
        targetSummary: `Assess quantitative calculation in ${meta.planDomainLabel}`,
        distractorStrategy: [
          "Omitting a required geometric factor or constant",
          "Substituting an intermediate or unconverted quantity",
          "Applying an inverted sign or classical approximation",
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

  // 3. Bank 3: 24 Structured Paper 2 & Paper 1B Questions
  const structuredItems = buildStructuredQuestions(
    baseSeed + cursor,
    generatorModel,
  );
  candidates.push(...structuredItems);

  return candidates;
}
