/**
 * Multi-Board Crosswalk Extensions for CAIE 9702, Pearson Edexcel IAL (WPH11–WPH16),
 * AP Physics 1 (Fall 2024 CED Units 1–8 incl. Fluids), and AP Physics 2 (Fall 2024 CED Units 9–15).
 *
 * Every canonical conceptId from `SYLLABUS_CROSSWALK` (all 56 physics primitives) is mapped
 * with exact board inclusions/exclusions, levels, topicIds, subtopicIds, equations, sign/constant
 * conventions (`g = 9.81` vs `9.8`/`10`, Kelvin `273.15` vs `273`, First Law `ΔU = q + w` /
 * `ΔU = Q + W` work ON gas), and algebra-vs-calculus boundaries.
 */

import { AP_PHYSICS_1_TOPICS } from '@/lib/constants/syllabi/ap-physics-1';
import { AP_PHYSICS_2_TOPICS } from '@/lib/constants/syllabi/ap-physics-2';
import { CAIE_PHYSICS_TOPICS } from '@/lib/constants/syllabi/caie-physics';
import { EDEXCEL_IAL_PHYSICS_TOPICS } from '@/lib/constants/syllabi/edexcel-ial-physics';
import type {
  CrosswalkSyllabusMapping,
  QuestionFormat,
  SyllabusId,
  SyllabusLevel,
  SyllabusTopicSpec,
} from '@/lib/constants/syllabi/types';

export type ExtendedBoardId = 'caie' | 'edexcel-ial' | 'ap1' | 'ap2';

export interface MultiboardConceptExtension {
  mappings: Record<ExtendedBoardId, CrosswalkSyllabusMapping>;
  additionalDivergenceNotes?: readonly string[];
}

interface ConceptRuleOverride {
  levels?: SyllabusLevel[];
  questionFormats?: QuestionFormat[];
  equationsUsed: string[];
  assumptionAndSignNotes: string;
  calculusOrExponentialRequired?: boolean;
  relativisticRequired?: boolean;
}

const BOARD_TOPICS: Record<ExtendedBoardId, readonly SyllabusTopicSpec[]> = {
  caie: CAIE_PHYSICS_TOPICS,
  'edexcel-ial': EDEXCEL_IAL_PHYSICS_TOPICS,
  ap1: AP_PHYSICS_1_TOPICS,
  ap2: AP_PHYSICS_2_TOPICS,
};

function excluded(
  syllabus: SyllabusId,
  reason: string,
): CrosswalkSyllabusMapping {
  return {
    syllabus,
    included: false,
    levels: [],
    topicIds: [],
    subtopicIds: [],
    questionFormats: [],
    equationsUsed: [],
    assumptionAndSignNotes: reason,
    calculusOrExponentialRequired: false,
    relativisticRequired: false,
  };
}

function deriveIncludedMapping(
  board: ExtendedBoardId,
  conceptId: string,
  override: ConceptRuleOverride,
): CrosswalkSyllabusMapping {
  const topics = BOARD_TOPICS[board];
  const matchedTopicIds: string[] = [];
  const matchedSubtopicIds: string[] = [];
  const levelSet = new Set<SyllabusLevel>();
  const formatSet = new Set<QuestionFormat>();

  for (const topic of topics) {
    let topicHit = false;
    for (const sub of topic.subtopics) {
      if (sub.canonicalConcepts.includes(conceptId)) {
        topicHit = true;
        matchedSubtopicIds.push(sub.id);
        for (const lvl of sub.levelsCovered) {
          levelSet.add(lvl);
        }
        for (const fmt of sub.questionFormats) {
          formatSet.add(fmt);
        }
      }
    }
    if (topicHit) {
      matchedTopicIds.push(topic.id);
    }
  }

  if (matchedSubtopicIds.length === 0) {
    throw new Error(
      `Multiboard crosswalk internal invariant failed: concept "${conceptId}" marked included for "${board}" but no subtopic lists it in canonicalConcepts`,
    );
  }

  const levels = override.levels ?? [...levelSet];
  const questionFormats = override.questionFormats ?? [...formatSet];

  return {
    syllabus: board,
    included: true,
    levels,
    topicIds: matchedTopicIds,
    subtopicIds: matchedSubtopicIds,
    questionFormats,
    equationsUsed: override.equationsUsed,
    assumptionAndSignNotes: override.assumptionAndSignNotes,
    calculusOrExponentialRequired:
      override.calculusOrExponentialRequired ?? false,
    relativisticRequired: override.relativisticRequired ?? false,
  };
}

const RAW_OVERRIDES: Readonly<
  Record<
    string,
    {
      caie?: ConceptRuleOverride | string;
      'edexcel-ial'?: ConceptRuleOverride | string;
      ap1?: ConceptRuleOverride | string;
      ap2?: ConceptRuleOverride | string;
      notes?: readonly string[];
    }
  >
> = {
  'si-units-dimensional-analysis': {
    caie: {
      equationsUsed: ['[F] = kg m s^-2', '[p] = kg m^-1 s^-2', '[E] = kg m^2 s^-2'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 1 assesses SI base-unit homogeneity, pico-to-tera prefixes, and reasonable physical estimates across Paper 1 and Paper 2.',
    },
    'edexcel-ial': {
      equationsUsed: ['[F] = kg m s^-2', '[η] = Pa s = kg m^-1 s^-1'],
      assumptionAndSignNotes:
        'Assessed across WPH11–WPH16 including base-unit homogeneity and metric prefixes.',
    },
    ap1: {
      equationsUsed: ['[F] = kg m / s^2', '[K] = kg m^2 / s^2'],
      assumptionAndSignNotes:
        'Assessed via unit dimensional consistency checks on symbolic derivations across AP Physics 1 FRQs.',
    },
    ap2: {
      equationsUsed: ['[E] = N / C = V / m', '[RC] = Ω F = s'],
      assumptionAndSignNotes:
        'Assessed via dimensional consistency of electromagnetic, thermal, and optical derivations in AP Physics 2.',
    },
  },
  'uncertainties-error-propagation': {
    caie: {
      equationsUsed: ['Δ(a ± b) = Δa + Δb', 'Δy / y = |n|(Δa / a) + |m|(Δb / b)'],
      assumptionAndSignNotes:
        'Assessed in Topic 1, Paper 3 (percentage uncertainty & |k_1 - k_2|/k_mean validity test), and Paper 5 (absolute uncertainties in ln y and 1/y).',
    },
    'edexcel-ial': {
      equationsUsed: ['Δx = (x_max - x_min) / 2', '%U(y) = Σ |n_i| %U(x_i)'],
      assumptionAndSignNotes:
        'Heavily examined in WPH13 and WPH16: apparatus selection to achieve target percentage uncertainty and half-range repeat analysis.',
    },
    ap1: {
      equationsUsed: ['slope = Δy / Δx (best-fit line)'],
      assumptionAndSignNotes:
        'AP Physics 1 FRQ 3 (EDA) assesses experimental error sources and systematic directional bias on slope/calculated constants rather than formal worst-case propagation rules.',
    },
    ap2: {
      equationsUsed: ['slope = Δy / Δx (best-fit line)'],
      assumptionAndSignNotes:
        'AP Physics 2 FRQ 3 (EDA) assesses experimental uncertainty sources (e.g. non-ideal meter resistance, heat loss) and their directional impact on derived constants.',
    },
  },
  'graphical-linearization-gradients': {
    caie: {
      equationsUsed: ['y = mx + c', 'ln y = n ln x + ln k', 'Δm = |m_best - m_worst|'],
      assumptionAndSignNotes:
        'Paper 3 Q1 assesses linear graph plotting/gradients (AS); Paper 5 Q2 assesses log-log/semi-log linearization, error bars, and worst-acceptable line uncertainties (A2).',
      calculusOrExponentialRequired: true,
    },
    'edexcel-ial': {
      equationsUsed: ['y = mx + c', 'ln V = -(1/RC)t + ln V_0'],
      assumptionAndSignNotes:
        'Algebraic linearization in WPH13 (IAS); natural-logarithm linearization in WPH16 (IA2).',
      calculusOrExponentialRequired: true,
    },
    ap1: {
      equationsUsed: ['y = mx + b (e.g. T^2 vs m or v^2 vs h)'],
      assumptionAndSignNotes:
        'Compulsory every year in AP Physics 1 FRQ 3 (Experimental Design and Analysis); strictly algebraic power/reciprocal linearization without logarithms.',
      calculusOrExponentialRequired: false,
    },
    ap2: {
      equationsUsed: ['y = mx + b (e.g. 1/s_i vs 1/s_o or sin θ_2 vs sin θ_1)'],
      assumptionAndSignNotes:
        'Compulsory every year in AP Physics 2 FRQ 3 (Experimental Design and Analysis); algebraic axis transformation and best-fit slope extraction.',
      calculusOrExponentialRequired: false,
    },
    notes: [
      'AP Physics 1 & 2 require algebraic linearization on FRQ 3 every year without logarithmic calculus, whereas CAIE Paper 5 and Edexcel IAL WPH16 require ln/lg linearization with error bars.',
    ],
  },
  'vectors-equilibrium-moments': {
    caie: {
      equationsUsed: ['M = Fd_⊥', 'torque of couple = Fd', 'ΣF = 0, ΣM = 0'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 4 covers 2D vector triangles, moments, torque of a couple, and multi-support equilibrium at AS (g = 9.81 m s^-2).',
    },
    'edexcel-ial': {
      equationsUsed: ['moment = Fx', 'ΣF = 0, ΣM = 0'],
      assumptionAndSignNotes:
        'WPH11 assesses coplanar vector resolution, centre of gravity, and beam moments at IAS (g = 9.81 m s^-2).',
    },
    ap1: {
      equationsUsed: ['τ = rF sin θ', 'ΣF = 0, Στ = 0'],
      assumptionAndSignNotes:
        'AP Physics 1 Unit 5 covers torque τ = rF sin θ and static rotational equilibrium (g = 9.8 or 10 m s^-2).',
    },
    ap2: 'Translational mechanics and static torque equilibrium belong to AP Physics 1, not AP Physics 2.',
  },
  'kinematics-suvat': {
    caie: {
      equationsUsed: ['v = u + at', 's = ut + (1/2)at^2', 'v^2 = u^2 + 2as', 's = (u + v)t / 2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 2 uses g = 9.81 m s^-2.',
    },
    'edexcel-ial': {
      equationsUsed: ['v = u + at', 's = ut + (1/2)at^2', 'v^2 = u^2 + 2as', 's = (u + v)t / 2'],
      assumptionAndSignNotes: 'Edexcel IAL WPH11 uses g = 9.81 m s^-2.',
    },
    ap1: {
      equationsUsed: ['v_x = v_x0 + a_x t', 'x = x_0 + v_x0 t + (1/2)a_x t^2', 'v_x^2 = v_x0^2 + 2a_x(x - x_0)'],
      assumptionAndSignNotes: 'AP Physics 1 Unit 1 uses g = 9.8 m s^-2 (10 m s^-2 accepted).',
    },
    ap2: 'Rectilinear kinematics is assessed in AP Physics 1 Unit 1, not AP Physics 2.',
  },
  'motion-graphs': {
    caie: {
      equationsUsed: ['v = ds/dt (gradient)', 'a = dv/dt (gradient)', 'Δs = area under v-t'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 2 includes rebound v-t graphs and curved drag profiles.',
    },
    'edexcel-ial': {
      equationsUsed: ['gradient of s-t = v', 'gradient of v-t = a', 'area under v-t = Δs'],
      assumptionAndSignNotes: 'Edexcel IAL WPH11 tests tangent gradients and piecewise areas.',
    },
    ap1: {
      equationsUsed: ['v = Δx/Δt', 'a = Δv/Δt', 'Δx = area under v-t'],
      assumptionAndSignNotes: 'Core representation-translation skill in AP Physics 1 Unit 1 and FRQ 2 (TBR).',
    },
    ap2: 'Kinematics motion graphs belong to AP Physics 1 Unit 1.',
  },
  'projectile-motion': {
    caie: {
      equationsUsed: ['v_x = u cos θ', 'v_y = u sin θ - gt', 'y = (u sin θ)t - (1/2)gt^2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 2 uses g = 9.81 m s^-2 and includes qualitative drag trajectory shifts.',
    },
    'edexcel-ial': {
      equationsUsed: ['v_H = u cos θ', 'v_V = u sin θ - gt', 's_V = (u sin θ)t - (1/2)gt^2'],
      assumptionAndSignNotes: 'WPH11 often pairs projectile calculations (g = 9.81 m s^-2) with "Assess whether the ball clears the net/wall" conclusions.',
    },
    ap1: {
      equationsUsed: ['x = (v_0 cos θ)t', 'y = y_0 + (v_0 sin θ)t - (1/2)gt^2'],
      assumptionAndSignNotes: 'AP Physics 1 Unit 1 uses g = 9.8 m s^-2 (10 m s^-2 accepted); vacuum parabolic trajectories only.',
    },
    ap2: '2D projectile kinematics belongs to AP Physics 1 Unit 1.',
  },
  'newtonian-dynamics-friction': {
    caie: {
      equationsUsed: ['F = ma', 'F = Δp / Δt', 'W_parallel = mg sin θ'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 3 uses g = 9.81 m s^-2; friction force is usually given directly unless μ is defined.',
    },
    'edexcel-ial': {
      equationsUsed: ['ΣF = ma', 'W_parallel = mg sin θ', 'R = mg cos θ'],
      assumptionAndSignNotes: 'Edexcel IAL WPH11 uses g = 9.81 m s^-2.',
    },
    ap1: {
      equationsUsed: ['a_sys = ΣF / m_sys', '|F_f| <= μ |F_N|'],
      assumptionAndSignNotes: 'AP Physics 1 Unit 2 explicitly tests static vs kinetic friction |F_f| <= μ|F_N| and multi-body Atwood systems (g = 9.8 or 10 m s^-2).',
    },
    ap2: 'Newtonian translational dynamics and friction belong to AP Physics 1 Unit 2.',
  },
  'fluid-drag-buoyancy': {
    caie: {
      equationsUsed: ['ρ = m / V', 'Δp = ρgΔh', 'F_upthrust = ρgV'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 4 covers density, hydrostatic pressure Δp = ρgΔh, Archimedes upthrust F = ρgV, and qualitative viscous drag terminal velocity (Stokes 6πηrv is NOT in 9702; g = 9.81 m s^-2).',
    },
    'edexcel-ial': {
      equationsUsed: ['ρ = m / V', 'U = ρ_fluid V g', 'F = 6πηrv'],
      assumptionAndSignNotes:
        'Edexcel IAL WPH11 includes quantitative Stokes’ law F = 6πηrv (Core Practical 2 falling-sphere viscometry) and Archimedes upthrust in IAS Unit 1 (g = 9.81 m s^-2).',
    },
    ap1: {
      equationsUsed: [
        'ρ = m / V',
        'P = P_0 + ρgh',
        'F_b = ρVg',
        'A_1 v_1 = A_2 v_2',
        'P_1 + ρgy_1 + (1/2)ρv_1^2 = P_2 + ρgy_2 + (1/2)ρv_2^2',
      ],
      assumptionAndSignNotes:
        'CRITICAL 2024 CED UPDATE: Unit 8 Fluids moved INTO AP Physics 1 effective Fall 2024, covering density, hydrostatics, Archimedes buoyancy, continuity A_1v_1 = A_2v_2, and Bernoulli’s equation (no Stokes 6πηrv; g = 9.8 or 10 m s^-2).',
    },
    ap2: 'CRITICAL 2024 CED UPDATE: Fluid statics and fluid dynamics (Continuity & Bernoulli) moved out of AP Physics 2 into AP Physics 1 Unit 8 effective Fall 2024.',
    notes: [
      'AP Physics 1 (Fall 2024 CED Unit 8) uniquely assesses incompressible continuity A_1v_1 = A_2v_2 and Bernoulli’s equation, whereas AP Physics 2 no longer includes Fluids.',
      'Stokes’ law F = 6πηrv is compulsory IAS in Edexcel IAL WPH11 and SL in IB 2025, optional in AQA 7408 (3.12), and excluded from CAIE 9702, NCUK, and AP Physics 1.',
    ],
  },
  'linear-momentum-impulse': {
    caie: {
      equationsUsed: ['p = mv', 'FΔt = Δp', 'u_1 - u_2 = v_2 - v_1 (elastic 1D)'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 3 explicitly requires relative speed of approach = relative speed of separation for 1D elastic collisions alongside 1D/2D momentum conservation.',
    },
    'edexcel-ial': {
      equationsUsed: ['p = mv', 'FΔt = Δ(mv)', 'E_k = p^2 / (2m) (WPH14 IA2)'],
      assumptionAndSignNotes:
        '1D momentum conservation is IAS (WPH11); 2D glancing collisions and E_k = p^2/(2m) are IA2 (WPH14).',
    },
    ap1: {
      equationsUsed: ['p = mv', 'J = F_avg Δt = Δp', 'v_cm = Σ(m_i v_i) / Σm_i'],
      assumptionAndSignNotes:
        'AP Physics 1 Unit 4 assesses 1D/2D collisions, F-t impulse areas, and constant centre-of-mass velocity.',
    },
    ap2: 'Linear momentum and mechanical collisions belong to AP Physics 1 Unit 4.',
  },
  'work-energy-power': {
    caie: {
      equationsUsed: ['W = Fs cos θ', 'E_k = (1/2)mv^2', 'ΔE_p = mgΔh', 'P = Fv'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 5 uses g = 9.81 m s^-2.',
    },
    'edexcel-ial': {
      equationsUsed: ['ΔW = FΔs', 'E_k = (1/2)mv^2', 'ΔE_grav = mgΔh', 'P = W / t'],
      assumptionAndSignNotes: 'Edexcel IAL WPH11 uses g = 9.81 m s^-2.',
    },
    ap1: {
      equationsUsed: ['W = Fd cos θ', 'K = (1/2)mv^2', 'ΔU_g = mgΔy', 'P_avg = ΔE / Δt', 'P_inst = Fv cos θ'],
      assumptionAndSignNotes:
        'AP Physics 1 Unit 3 heavily emphasizes energy bar charts and open vs closed system definitions (g = 9.8 or 10 m s^-2).',
    },
    ap2: 'Mechanical work, energy, and power belong to AP Physics 1 Unit 3.',
  },
  'elasticity-young-modulus': {
    caie: {
      equationsUsed: ['F = kx', 'E_p = (1/2)Fx = (1/2)kx^2', 'E = σ / ε = FL / (Ax)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 6 covers both spring combinations and bulk Young modulus at AS.',
    },
    'edexcel-ial': {
      equationsUsed: ['ΔF = kΔx', 'ΔE_el = (1/2)FΔx', 'E = σ / ε'],
      assumptionAndSignNotes: 'Edexcel IAL WPH11 covers Hooke’s law, F-x hysteresis, and Young modulus Core Practical 3 at IAS.',
    },
    ap1: {
      equationsUsed: ['F_s = -kΔx', 'U_s = (1/2)k(Δx)^2'],
      assumptionAndSignNotes:
        'SCOPE RESTRICTION: AP Physics 1 Units 2–3 cover ONLY ideal spring Hooke’s law and spring potential energy (including series/parallel springs); bulk tensile stress, strain, and Young’s modulus are NOT in AP Physics 1.',
    },
    ap2: 'Elastic springs belong to AP Physics 1; bulk Young’s modulus is not in AP Physics 2.',
  },
  'rigid-body-rotational-dynamics': {
    caie: 'Moment of inertia, rotational kinetic energy (1/2)Iω^2, and angular momentum L = Iω are excluded from CAIE 9702.',
    'edexcel-ial': 'Moment of inertia and rigid-body rotational dynamics are excluded from Pearson Edexcel IAL Physics.',
    ap1: {
      equationsUsed: [
        'ω = ω_0 + αt',
        'τ = rF sin θ',
        'α_sys = Στ / I_sys',
        'K_rot = (1/2)Iω^2',
        'L = Iω = rmv sin θ',
        'ΔL = τΔt',
      ],
      assumptionAndSignNotes:
        'Major core emphasis in AP Physics 1 Units 5 & 6 (~20–25% of exam): rotational kinematics, parallel-axis theorem, rolling without slipping (v_cm = Rω), and angular momentum conservation.',
    },
    ap2: 'Rotational dynamics and angular momentum belong to AP Physics 1 Units 5–6.',
  },
  'uniform-circular-motion': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['v = rω', 'a = rω^2 = v^2 / r', 'F = mrω^2 = mv^2 / r'],
      assumptionAndSignNotes: 'Assessed at A2 only (Topic 12) in CAIE 9702 (g = 9.81 m s^-2).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['v = ωr', 'a = v^2 / r = ω^2 r', 'F = mv^2 / r'],
      assumptionAndSignNotes: 'Assessed at IA2 only (WPH14 Unit 4) in Edexcel IAL (g = 9.81 m s^-2).',
    },
    ap1: {
      equationsUsed: ['a_c = v^2 / r = ω^2 r'],
      assumptionAndSignNotes: 'Assessed in AP Physics 1 Unit 2 including vertical circles and banked/unbanked curves (g = 9.8 or 10 m s^-2).',
    },
    ap2: 'Uniform mechanical circular motion belongs to AP Physics 1 Unit 2 (magnetic cyclotron orbits sit under magnetic-force-charges-currents in AP2 Unit 12).',
  },
  'gravitational-force-field': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['F = GMm / r^2', 'g = GM / r^2'],
      assumptionAndSignNotes: 'Assessed at A2 Topic 13 in CAIE 9702.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['F = GMm / r^2', 'g = GM / r^2'],
      assumptionAndSignNotes: 'Assessed at IA2 WPH15 (Unit 5) in Edexcel IAL.',
    },
    ap1: {
      equationsUsed: ['|F_g| = G m_1 m_2 / r^2', 'g = GM / r^2'],
      assumptionAndSignNotes: 'Assessed in AP Physics 1 Unit 2.',
    },
    ap2: 'Newtonian gravitation belongs to AP Physics 1 Units 2–3.',
  },
  'gravitational-potential-orbits': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['φ = -GM / r', 'E_p = -GMm / r', 'v_orb = sqrt(GM / r)', 'T^2 = (4π^2 / GM) r^3'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 13 (A2) includes geostationary orbits, φ = -GM/r, escape speed, and total orbital energy.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['V_grav = -GM / r', 'v_orb = sqrt(GM / r)', 'v_esc = sqrt(2GM / r)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) includes V_grav = -GM/r, satellite orbits, and escape speed.',
    },
    ap1: {
      equationsUsed: ['U_g = -G m_1 m_2 / r', 'E_mech = K + U_g'],
      assumptionAndSignNotes:
        'AP Physics 1 Units 2, 3 & 6 cover two-body gravitational potential energy U_g = -Gm_1m_2/r, circular/elliptical satellite energy & angular momentum conservation, and escape speed (note: scalar potential V_g in J/kg is not used; AP1 uses U_g in J).',
    },
    ap2: 'Orbital mechanics and gravitational potential energy belong to AP Physics 1.',
  },
  'stellar-radiation-hr-diagram': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['F = L / (4πd^2)', 'λ_max T = const', 'L = 4πσr^2 T^4'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 25 (A2, added 2022+) covers luminosity, radiant flux intensity F = L/(4πd^2), standard candles, Wien’s law, and Stefan-Boltzmann stellar radius estimation (HR diagram morphology itself is not examined in 9702).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['I = L / (4πd^2)', 'λ_max T = 2.898 × 10^-3 m K', 'L = σAT^4'],
      assumptionAndSignNotes:
        'Edexcel IAL WPH15 (IA2) covers trigonometric parallax, standard candles, Wien’s law, Stefan-Boltzmann law, and full HR diagram stellar evolution.',
    },
    ap1: 'Blackbody radiation and stellar astrophysics are not in AP Physics 1.',
    ap2: {
      equationsUsed: ['λ_max T = b', 'P = eσAT^4'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 15 covers blackbody radiation spectra, Wien’s displacement law λ_max T = b, and Stefan-Boltzmann power (stellar HR evolution is not in AP2).',
    },
  },
  'cosmology-hubble-law': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['Δλ / λ ≈ Δf / f ≈ v / c', 'v ≈ H_0 d'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 25 (A2) assesses Doppler redshift and Hubble’s law v ≈ H_0 d in SI units.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['z = Δλ / λ ≈ v / c', 'v = H_0 d'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) assesses cosmological redshift, Hubble age 1/H_0, dark matter, and dark energy.',
    },
    ap1: 'Cosmology and Hubble’s law are excluded from AP Physics 1.',
    ap2: 'Cosmology and Hubble’s law are excluded from AP Physics 2.',
  },
  'specific-heat-latent-heat': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['q = mcΔT', 'q = mL'],
      assumptionAndSignNotes:
        'CAIE 9702 Topic 14 (A2) heavily examines two-rate electrical continuous-flow calorimetry (eliminating thermal loss rate h) alongside mixing/phase-change calorimetry; T / K = T / °C + 273.15.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['ΔE = mcΔθ', 'ΔE = LΔm'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) assesses specific heat and specific latent heat calorimetry.',
    },
    ap1: 'Thermal physics and calorimetry belong to AP Physics 2 Unit 9.',
    ap2: {
      equationsUsed: ['Q = mcΔT'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 9 assesses specific heat equilibration Q = mcΔT (quantitative latent-heat formula Q = mL is not printed on the AP2 Equations Sheet; supply L if phase-change heat is calculated).',
    },
  },
  'thermal-conduction-radiation': {
    caie: 'Fourier slab thermal conduction Q/Δt = kAΔT/L is not in CAIE 9702 (blackbody Stefan-Boltzmann/Wien sits in Topic 25 stellar-radiation-hr-diagram).',
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['L = σAT^4', 'λ_max T = 2.898 × 10^-3 m K'],
      assumptionAndSignNotes:
        'Edexcel IAL WPH15 (IA2) assesses blackbody Stefan-Boltzmann and Wien radiation (Fourier slab conduction kAΔT/L is excluded).',
    },
    ap1: 'Thermal conduction and blackbody radiation belong to AP Physics 2.',
    ap2: {
      equationsUsed: ['Q / Δt = kAΔT / L', 'λ_max T = b'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 9 explicitly includes steady-state Fourier thermal conduction Q/Δt = kAΔT/L, and Unit 15 includes blackbody Wien/Stefan-Boltzmann radiation.',
    },
  },
  'greenhouse-albedo-energy-balance': {
    caie: 'Planetary albedo and greenhouse radiative-balance models are IB-specific and excluded from CAIE 9702.',
    'edexcel-ial': 'Planetary albedo and greenhouse energy-balance models are excluded from Edexcel IAL.',
    ap1: 'Planetary albedo and greenhouse models are excluded from AP Physics 1.',
    ap2: 'Planetary albedo and greenhouse radiative balance are excluded from AP Physics 2.',
  },
  'ideal-gas-kinetic-theory': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['pV = nRT = NkT', 'pV = (1/3)Nm<c^2>', 'E_k = (3/2)kT'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 15 (A2) uses T / K = T / °C + 273.15.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['pV = NkT', 'pV = (1/3)Nm<c^2>', '(1/2)m<c^2> = (3/2)kT'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) emphasizes pV = NkT (particle count N and Boltzmann k) and r.m.s. molecular speeds.',
    },
    ap1: 'Ideal gas law and molecular kinetic theory belong to AP Physics 2 Unit 9.',
    ap2: {
      equationsUsed: ['PV = nRT = Nk_B T', 'K_avg = (3/2)k_B T'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 9 assesses ideal gases, momentum-collision origin of pressure, and Maxwell-Boltzmann speed distributions.',
    },
  },
  'ideal-gas-pv-cycles': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['ΔU = q + w', 'w = -pΔV (constant pressure)'],
      assumptionAndSignNotes:
        'CRITICAL SIGN CONVENTION: CAIE 9702 Topic 16 (A2) defines First Law as ΔU = q + w where +w is work done ON the gas (expansion gives w < 0; matches NCUK and AP Physics 2, opposite to IB 2025 Q = ΔU + W).',
    },
    'edexcel-ial': 'First Law P-V work cycles (ΔU = Q ± W) are excluded from Pearson Edexcel IAL Unit 5.',
    ap1: 'Thermodynamic P-V cycles belong to AP Physics 2 Unit 9.',
    ap2: {
      equationsUsed: ['ΔU = Q + W', 'W = -PΔV', 'U = (3/2)nRT'],
      assumptionAndSignNotes:
        'CRITICAL SIGN CONVENTION: AP Physics 2 Unit 9 defines First Law as ΔU = Q + W where W = -PΔV is work done ON the gas (area under P-V expansion curve gives negative W on gas). Algebra-based (no nRT ln(V_2/V_1) integral required unless work/heat given).',
      calculusOrExponentialRequired: false,
    },
    notes: [
      'First Law work sign split across all 7 boards: IB 2025 & AQA 7408 (Eng) use Q = ΔU + W (W = +PΔV work BY gas), whereas NCUK IFY, CAIE 9702, and AP Physics 2 use ΔU = Q + W / ΔU = q + w (W = -PΔV work ON gas).',
    ],
  },
  'thermodynamics-entropy-engines': {
    caie: 'Adiabatic PV^γ processes, Carnot efficiency, and quantitative entropy ΔS are excluded from CAIE 9702.',
    'edexcel-ial': 'Heat-engine cycles, Carnot efficiency, and entropy are excluded from Pearson Edexcel IAL.',
    ap1: 'Thermodynamics and entropy belong to AP Physics 2 Unit 9.',
    ap2: {
      equationsUsed: ['ΔU = Q + W (closed cycle ΔU_cycle = 0)'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 9 covers qualitative Second Law (irreversible heat flow, entropy & microstate spreading) and closed P-V cycle net work/heat balance without adiabatic PV^(5/3) calculus or quantitative ΔS = Q/T formulas.',
      calculusOrExponentialRequired: false,
    },
  },
  'charge-current-potential-difference': {
    caie: {
      equationsUsed: ['Q = It', 'I = Anvq', 'V = W / Q', 'P = VI'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 9 (AS+A2) explicitly includes drift velocity I = Anvq.',
    },
    'edexcel-ial': {
      equationsUsed: ['ΔQ = IΔt', 'I = nqvA', 'V = W / Q', 'P = VI'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 (IAS+IA2) explicitly includes transport equation I = nqvA.',
    },
    ap1: 'Electric charge, current, and circuits belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['I = ΔQ / Δt', 'P = IΔV = I^2 R = (ΔV)^2 / R'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 covers current, potential difference, and electrical power dissipation (microscopic drift I = nAve is not on the AP2 Equations Sheet).',
    },
  },
  'ohms-law-iv-characteristics': {
    caie: {
      equationsUsed: ['R = V / I'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 9 distinguishes static V/I (NEVER tangent gradient dV/dI!) on ohmic, filament-lamp, diode, and thermistor I-V curves.',
    },
    'edexcel-ial': {
      equationsUsed: ['V = IR'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 assesses I-V curves for ohmic resistors, filament lamps, diodes, and NTC thermistors.',
    },
    ap1: 'Ohm’s law and I-V characteristics belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['I = ΔV / R'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 assesses ohmic and non-ohmic (bulb temperature-dependent resistance) I-ΔV curves.',
    },
  },
  'resistivity-ohmic-conductors': {
    caie: {
      equationsUsed: ['R = ρL / A'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 9 (AS+A2).',
    },
    'edexcel-ial': {
      equationsUsed: ['R = ρl / A'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 & Core Practical 8 (IAS+IA2).',
    },
    ap1: 'Resistivity belongs to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['R = ρℓ / A'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 assesses wire geometry scaling (length, radius/diameter, constant-volume stretching).',
    },
  },
  'kirchhoff-dc-circuits': {
    caie: {
      equationsUsed: ['ΣI_in = ΣI_out', 'ΣE = ΣIR', 'R_s = R_1 + R_2', '1/R_p = 1/R_1 + 1/R_2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 10 assesses multi-cell two-loop Kirchhoff networks at AS+A2.',
    },
    'edexcel-ial': {
      equationsUsed: ['ΣI_in = ΣI_out', 'ΣV_loop = 0', 'R_s = R_1 + R_2', '1/R_p = 1/R_1 + 1/R_2'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 assesses series/parallel DC networks, conservation of charge/energy, and switch/lamp brightness changes.',
    },
    ap1: 'DC circuits and Kirchhoff’s rules belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['ΣI_in = ΣI_out', 'ΣΔV_loop = 0', 'R_eq,s = ΣR_i', '1/R_eq,p = Σ(1/R_i)'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 heavily tests qualitative bulb-brightness ranking alongside Kirchhoff loop/junction equations and non-ideal meter placement.',
    },
  },
  'potential-divider-sensors': {
    caie: {
      equationsUsed: ['V_out = (R_2 / (R_1 + R_2)) V_in', 'E_1 / E_2 = L_1 / L_2 (potentiometer)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 10 uniquely emphasizes null-galvanometer slide-wire potentiometers alongside LDR and NTC thermistor dividers.',
    },
    'edexcel-ial': {
      equationsUsed: ['V_out = (R_2 / (R_1 + R_2)) V_in'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 examines NTC thermistor and LDR automatic sensing potential dividers.',
    },
    ap1: 'Potential dividers belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['ΔV_i = I R_i'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 assesses voltage division across series/variable resistors.',
    },
  },
  'emf-internal-resistance': {
    caie: {
      equationsUsed: ['V = E - Ir'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 9/10 assesses V-I intercept/gradient and maximum power transfer.',
    },
    'edexcel-ial': {
      equationsUsed: ['E = I(R + r)', 'V = E - Ir'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 & Core Practical 7 (V vs I graph gradient = -r, y-intercept = E).',
    },
    ap1: 'Battery EMF and internal resistance belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['ΔV_terminal = ε - Ir'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 11 tests non-ideal batteries and terminal voltage vs current graphs.',
    },
  },
  'capacitor-networks-energy': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['C = Q / V', 'C_sphere = 4πε_0 r', '1/C_s = 1/C_1 + 1/C_2', 'C_p = C_1 + C_2', 'W = (1/2)QV = (1/2)CV^2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 19 (A2) includes isolated-sphere capacitance C = 4πε_0 r, series/parallel capacitor networks, and charge redistribution energy losses.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['C = Q / V', 'W = (1/2)QV = (1/2)CV^2 = Q^2 / (2C)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2) covers capacitor energy and series/parallel combinations.',
    },
    ap1: 'Capacitors belong to AP Physics 2 Units 10–11.',
    ap2: {
      equationsUsed: ['C = Q / ΔV', 'C = κε_0 A / d', 'U_C = (1/2)QΔV = (1/2)C(ΔV)^2', 'C_eq,p = ΣC_i', '1/C_eq,s = Σ(1/C_i)'],
      assumptionAndSignNotes: 'AP Physics 2 Units 10–11 cover dielectric parallel-plate geometry scaling (isolated vs battery-connected) and series/parallel capacitor networks.',
    },
  },
  'capacitor-rc-decay': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['x = x_0 e^{-t/(RC)}', 'τ = RC'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 19 (A2) covers quantitative exponential discharge for Q, V, and I.',
      calculusOrExponentialRequired: true,
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['Q = Q_0 e^{-t/(RC)}', 'ln Q = ln Q_0 - t/(RC)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 & WPH16 Core Practical 9 (IA2) cover exponential RC discharge and ln V vs t linearization.',
      calculusOrExponentialRequired: true,
    },
    ap1: 'RC circuits belong to AP Physics 2 Unit 11.',
    ap2: {
      equationsUsed: ['τ = R_eq C_eq'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 11 assesses RC time constant τ = R_eq C_eq, Kirchhoff initial (t = 0) and steady-state (t -> ∞) currents/voltages, and qualitative charging/discharging curves without requiring exponential e^{-t/RC} algebraic solving.',
      calculusOrExponentialRequired: false,
    },
  },
  'electrostatic-coulomb-uniform-fields': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['E = ΔV / Δd', 'F = qE', 'F = Q_1 Q_2 / (4πε_0 r^2)', 'E = Q / (4πε_0 r^2)'],
      assumptionAndSignNotes: 'Note 2022+ CAIE 9702 migration: BOTH uniform E = ΔV/Δd and radial Coulomb fields sit in A2 Topic 18 (removed from AS).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['E = F / Q', 'E = V / d', 'F = Q_1 Q_2 / (4πε_0 r^2)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2).',
    },
    ap1: 'Electrostatics belongs to AP Physics 2 Unit 10.',
    ap2: {
      equationsUsed: ['|F_E| = k|q_1 q_2| / r^2', 'E = F_E / q', '|E_avg| = |ΔV / Δr|'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 10 covers 1D/2D vector Coulomb & electric-field superposition and parallel-plate particle motion.',
    },
  },
  'electric-potential-equipotentials': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['V = Q / (4πε_0 r)', 'E_p = Q_1 Q_2 / (4πε_0 r)', 'E = -dV / dr'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 18 (A2) emphasizes E = -gradient of V-r graphs and signed scalar potential superposition.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['V = Q / (4πε_0 r)', 'E = V / d'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2) includes radial electric potential and orthogonal equipotential surfaces.',
    },
    ap1: 'Electric potential belongs to AP Physics 2 Unit 10.',
    ap2: {
      equationsUsed: ['V = k Σ(q_i / r_i)', 'U_E = qV = k q_1 q_2 / r', 'E_avg = -ΔV / Δr'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 10 heavily assesses equipotential isoline maps and work ΔU_E = qΔV.',
    },
  },
  'magnetic-force-charges-currents': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['F = BIL sin θ', 'F = BQv sin θ', 'V_H = BI / (ntq)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 20 (A2) includes current balance, cyclotron orbits, velocity selector v = E/B, and Hall voltage V_H = BI/(ntq).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['F = BIl sin θ', 'F = Bqv sin θ', 'r = p / (BQ)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2) connects r = p/(BQ) directly to particle-detector track curvature.',
    },
    ap1: 'Magnetism belongs to AP Physics 2 Unit 12.',
    ap2: {
      equationsUsed: ['B = μ_0 I / (2πr)', '|F_B| = |q|vB sin θ', '|F_B| = IℓB sin θ'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 12 includes straight-wire magnetic field superposition, parallel-wire forces, velocity selectors, and circular magnetic orbits.',
    },
  },
  'electromagnetic-induction-faraday-lenz': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['Φ = BA cos θ', 'NΦ = BAN cos θ', 'E = -Δ(NΦ) / Δt'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 20 (A2).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['Φ = BA cos θ', 'ε = -d(NΦ) / dt'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2) frequently tests 6-mark Lenz’s law energy-conservation arguments (e.g. magnet falling through copper tube).',
    },
    ap1: 'Electromagnetic induction belongs to AP Physics 2 Unit 12.',
    ap2: {
      equationsUsed: ['Φ_B = BA cos θ', '|ε| = |ΔΦ_B / Δt|', '|ε| = Bℓv'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 12 assesses motional emf rails, loops entering/exiting uniform B-fields, and Lenz’s law.',
    },
  },
  'ac-generators-transformers': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['x = x_0 sin(ωt)', 'I_rms = I_0 / sqrt(2)', 'V_rms = V_0 / sqrt(2)'],
      assumptionAndSignNotes:
        'SCOPE NOTE: CAIE 9702 Topic 21 (A2) assesses sinusoidal AC, r.m.s. current/voltage, mean power = (1/2)P_0, half/full-wave diode bridge rectification, and capacitor smoothing; ideal transformers N_p/N_s were removed in the 2022+ syllabus revision.',
    },
    'edexcel-ial':
      'AC r.m.s. equations (I_rms = I_0 / sqrt(2)) and transformers (N_s / N_p = V_s / V_p) are excluded from Pearson Edexcel IAL WPH11–WPH16 (2018 Spec Issue 3).',
    ap1: 'Electromagnetic induction belongs to AP Physics 2 Unit 12.',
    ap2:
      'AC r.m.s. circuits and ideal transformers (N_s / N_p = V_s / V_p) are excluded from AP Physics 2 (Fall 2024 CED Unit 12 covers DC Faraday/motional emf only).',
  },
  'simple-harmonic-motion': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['a = -ω^2 x', 'x = x_0 sin(ωt)', 'v = ±ω sqrt(x_0^2 - x^2)', 'E = (1/2)mω^2 x_0^2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 17 (A2).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['a = -ω^2 x', 'x = A cos(ωt)', 'T = 2π sqrt(m/k)', 'T = 2π sqrt(l/g)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 & WPH16 Core Practical 16 (IA2) use g = 9.81 m s^-2.',
    },
    ap1: {
      equationsUsed: ['T_s = 2π sqrt(m/k)', 'T_p = 2π sqrt(ℓ/g)', 'x(t) = A cos(2πft)'],
      assumptionAndSignNotes: 'AP Physics 1 Unit 7 covers mass-spring and simple-pendulum SHM kinematics and mechanical energy (g = 9.8 or 10 m s^-2).',
    },
    ap2: 'Simple harmonic motion belongs to AP Physics 1 Unit 7.',
  },
  'forced-oscillations-resonance': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['f_driver ≈ f_0 at resonance'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 17 (A2) assesses light/critical/heavy damping and resonance amplitude-frequency curves.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['f_driver = f_0'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) assesses free/damped/forced oscillations, plastic deformation damping, and resonance.',
    },
    ap1: 'Damped and driven resonance curves are excluded from AP Physics 1 Unit 7.',
    ap2: 'Mechanical damped/forced resonance is excluded from AP Physics 2.',
  },
  'refraction-snell-tir': {
    caie: 'Planar Snell’s law refraction, critical angle TIR, and optical fibres are IGCSE 0625 content and are NOT examined in CAIE 9702 AS/A2.',
    'edexcel-ial': {
      equationsUsed: ['n_1 sin θ_1 = n_2 sin θ_2', 'sin C = 1 / n'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 (IAS+IA2) covers Snell’s law, refractive index measurement, and total internal reflection.',
    },
    ap1: 'Optics belongs to AP Physics 2 Unit 13.',
    ap2: {
      equationsUsed: ['n = c / v', 'n_1 sin θ_1 = n_2 sin θ_2', 'sin θ_c = n_2 / n_1'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 13 covers planar refraction, dispersion, and total internal reflection.',
    },
  },
  'thin-lenses-geometric-optics': {
    caie: 'Geometric thin-lens and spherical-mirror optics are excluded from CAIE 9702.',
    'edexcel-ial':
      'Thin lenses (1/u + 1/v = 1/f, P = 1/f) are excluded from Pearson Edexcel IAL WPH12 (2018 Spec Issue 3; present only in UK domestic Edexcel 9PH0).',
    ap1: 'Geometric optics belongs to AP Physics 2 Unit 13.',
    ap2: {
      equationsUsed: ['1/s_i + 1/s_o = 1/f', 'M = h_i / h_o = -s_i / s_o'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 13 covers both spherical mirrors (concave/convex) and thin lenses (converging/diverging) with signed magnification M = -s_i / s_o.',
    },
  },
  'progressive-waves-polarization': {
    caie: {
      equationsUsed: ['v = fλ', 'I ∝ A^2', 'I = I_0 cos^2 θ'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 7 (AS+A2) includes quantitative Malus’s law I = I_0 cos^2 θ; Topic 24 (A2) adds ultrasound reflection I_r/I_0 = (Z_2 - Z_1)^2/(Z_2 + Z_1)^2.',
    },
    'edexcel-ial': {
      equationsUsed: ['v = fλ', 'I = P / A'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 (IAS+IA2) covers progressive waves, qualitative plane polarisation (no Malus cos^2 θ equation), and pulse-echo ultrasound/sonar.',
    },
    ap1: 'Wave mechanics and physical optics moved entirely to AP Physics 2 Unit 14.',
    ap2: {
      equationsUsed: ['v = λf'],
      assumptionAndSignNotes:
        'AP Physics 2 Unit 14 (CED 14.1–14.3) covers mechanical/EM progressive waves and qualitative linear polarization only (quantitative Malus’s law I = I_0 cos^2 θ is excluded).',
    },
  },
  'double-slit-interference': {
    caie: {
      equationsUsed: ['x = λD / a'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 8 (AS+A2) writes fringe separation as x = λD / a (where a is slit separation).',
    },
    'edexcel-ial':
      'Young’s double-slit fringe-spacing equation (w = λD / s) is excluded from Pearson Edexcel IAL WPH12 (2018 Spec Issue 3 assesses diffraction gratings nλ = d sin θ in Core Practical 5; 0/116 QPs examine double-slit fringe spacing).',
    ap1: 'Wave interference belongs to AP Physics 2 Unit 14.',
    ap2: {
      equationsUsed: ['d sin θ = mλ', 'Δy ≈ mλL / d'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 14 covers Young double-slit and thin-film interference.',
    },
  },
  'single-slit-diffraction-gratings': {
    caie: {
      equationsUsed: ['d sin θ = nλ'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 8 (AS+A2) covers transmission diffraction gratings d sin θ = nλ and qualitative single-slit gap-width diffraction.',
    },
    'edexcel-ial': {
      equationsUsed: ['nλ = d sin θ'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 & Core Practical 5 (laser wavelength via diffraction grating).',
    },
    ap1: 'Diffraction belongs to AP Physics 2 Unit 14.',
    ap2: {
      equationsUsed: ['d sin θ = mλ', 'a sin θ = mλ (single-slit minima)'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 14 covers both diffraction gratings and quantitative single-slit minima a sin θ = mλ.',
    },
  },
  'standing-waves-harmonics': {
    caie: {
      equationsUsed: ['L = nλ / 2 (string / open pipe)', 'L = (2n - 1)λ / 4 (closed pipe)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 8 (AS+A2) covers stretched strings and open/closed air columns (without v = sqrt(T/μ) on the formula sheet).',
    },
    'edexcel-ial': {
      equationsUsed: ['v = sqrt(T / μ)', 'L = nλ / 2'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 & Core Practical 4 explicitly examine v = sqrt(T / μ) on stretched strings alongside pipe harmonics.',
    },
    ap1: 'Standing waves and sound moved to AP Physics 2 Unit 14.',
    ap2: {
      equationsUsed: ['v = λf', 'L = mλ / 2', 'L = (2m - 1)λ / 4'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 14 covers standing waves on strings and open/closed pipes plus beat frequency |f_1 - f_2|.',
    },
  },
  'doppler-effect': {
    caie: {
      equationsUsed: ['f_o = f_s v / (v ± v_s) (AS Topic 7)', 'Δλ / λ ≈ v / c (A2 Topic 25)'],
      assumptionAndSignNotes: 'CAIE 9702 assesses moving-source sound Doppler at AS (Topic 7.3) and electromagnetic redshift at A2 (Topic 25).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['z = Δλ / λ ≈ Δf / f ≈ v / c'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 covers qualitative Doppler shifts while quantitative z = Δλ/λ ≈ v/c sits in IA2 WPH15.',
    },
    ap1: 'Doppler effect belongs to AP Physics 2 Unit 14.',
    ap2: {
      equationsUsed: ['λ_obs < λ_s approaching; λ_obs > λ_s receding'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 14 assesses wavefront diagrams and qualitative frequency/wavelength Doppler shifts (moving-source algebraic equation is not on the AP2 Equations Sheet).',
    },
  },
  'atomic-spectra-energy-levels': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['hf = E_2 - E_1', 'E = hc / λ'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 22 (A2) covers discrete electron energy levels and emission/absorption line spectra.',
    },
    'edexcel-ial': {
      equationsUsed: ['hf = E_2 - E_1'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 assesses discrete atomic energy levels and line spectra at IAS+IA2.',
    },
    ap1: 'Atomic energy levels belong to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['E = hf', 'ΔE = E_f - E_i'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers Bohr orbits (standing de Broglie waves 2πr = nλ) and discrete emission/absorption transitions.',
    },
  },
  'rutherford-scattering-nuclear-radius': {
    caie: {
      equationsUsed: ['E_k = Q_1 Q_2 / (4πε_0 r_min) (A2 Topic 18 synoptic)'],
      assumptionAndSignNotes: 'Qualitative Rutherford α-scattering sits in AS Topic 11; closest-approach electrostatic energy sits in A2 Topic 18 (nuclear Fermi radius R = R_0 A^(1/3) is not in 9702).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['E_k = Q_1 Q_2 / (4πε_0 r_min)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH14 (IA2) covers large-angle α-scattering conclusions and electrostatic closest approach.',
    },
    ap1: 'Atomic/nuclear structure belongs to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['K_α = k q_α q_nucleus / r_min'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers Rutherford nuclear model evidence and Coulomb closest-approach energy conservation.',
    },
  },
  'photoelectric-effect': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['hf = Φ + (1/2)mv_max^2', 'eV_s = E_k,max'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 22 (A2).',
    },
    'edexcel-ial': {
      equationsUsed: ['hf = φ + (1/2)mv_max^2'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 (IAS+IA2).',
    },
    ap1: 'Photoelectric effect belongs to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['K_max = hf - φ', 'K_max = eΔV_s'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15.',
    },
  },
  'wave-particle-duality-de-broglie': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['λ = h / p', 'p = E / c'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 22 (A2) includes electron diffraction and photon momentum p = E/c.',
    },
    'edexcel-ial': {
      equationsUsed: ['λ = h / p'],
      assumptionAndSignNotes: 'Edexcel IAL WPH12 (IAS) & WPH14 (IA2 high-energy electron probing).',
    },
    ap1: 'Matter waves belong to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['λ = h / p'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers electron diffraction and de Broglie wavelength.',
    },
  },
  'compton-scattering-heisenberg-uncertainty': {
    caie: 'Quantitative Compton wavelength-shift equation and Heisenberg’s uncertainty principle are excluded from CAIE 9702.',
    'edexcel-ial': 'Compton wavelength-shift formula and Heisenberg uncertainty are excluded from Pearson Edexcel IAL.',
    ap1: 'Quantum physics belongs to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['Δλ = (h / (m_e c))(1 - cos θ)', 'p = h / λ'],
      assumptionAndSignNotes:
        'SCOPE NOTE: AP Physics 2 Unit 15 explicitly includes quantitative Compton scattering Δλ = (h/(m_e c))(1 - cos θ) on the Equations Sheet; Heisenberg uncertainty ΔxΔp >= h/(4π) is NOT in AP2.',
    },
  },
  'radioactive-decay-half-life': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['A = λN', 'N = N_0 e^{-λt}', 'λ = 0.693 / t_(1/2)', 'I = I_0 e^{-μx} (Topic 24)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 23 (A2) covers exponential radioactive decay (plus Topic 24 X-ray exponential attenuation).',
      calculusOrExponentialRequired: true,
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['A = λN', 'dN/dt = -λN', 'N = N_0 e^{-λt}', 'λ = ln 2 / t_(1/2)'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 & Core Practical 15 (γ-absorption / inverse-square safety) at IA2.',
      calculusOrExponentialRequired: true,
    },
    ap1: 'Radioactive decay belongs to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['N = N_0 e^{-λt}', 't_(1/2) = ln 2 / λ'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers α, β, γ conservation laws, half-life fractions, and N = N_0 e^{-λt} (printed on © 2026 AP2 Equations Sheet).',
      calculusOrExponentialRequired: false,
    },
  },
  'mass-defect-binding-energy': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['ΔE = Δm c^2', '1 u = 1.66 × 10^-27 kg (≈ 931.5 MeV)'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 23 (A2); note 1 u -> MeV conversion is derived from u c^2 / e unless given.',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['ΔE = c^2 Δm'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2).',
    },
    ap1: 'Nuclear mass-energy equivalence belongs to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['E = mc^2'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers mass defect and mass-energy equivalence E = (Δm)c^2.',
    },
  },
  'nuclear-fission-fusion': {
    caie: {
      levels: ['A2'],
      equationsUsed: ['Q = (m_reactants - m_products) c^2'],
      assumptionAndSignNotes: 'CAIE 9702 Topic 23 (A2) relates fission and fusion energy release to the binding-energy-per-nucleon curve (detailed reactor moderator/control-rod engineering is not emphasized).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['ΔE = c^2 Δm'],
      assumptionAndSignNotes: 'Edexcel IAL WPH15 (IA2) covers binding-energy-per-nucleon stability and extreme temperature/density conditions for fusion.',
    },
    ap1: 'Nuclear reactions belong to AP Physics 2 Unit 15.',
    ap2: {
      equationsUsed: ['E = (Δm) c^2'],
      assumptionAndSignNotes: 'AP Physics 2 Unit 15 covers nucleon/charge conservation and mass-deficit Q-values in fission and fusion.',
    },
  },
  'fundamental-particles-quarks-leptons': {
    caie: {
      equationsUsed: ['u, c, t (+2/3 e); d, s, b (-1/3 e)', 'n -> p + e^- + anti-ν_e'],
      assumptionAndSignNotes:
        'LEVEL NOTE: CAIE 9702 assesses all six Standard Model quark flavours (u, d, s, c, b, t), hadrons (baryons qqq and mesons qq̄), leptons, and quark-level β⁻/β⁺ decay at AS Topic 11 (Feynman diagrams and exchange bosons other than qualitative weak interaction are NOT examined).',
    },
    'edexcel-ial': {
      levels: ['IA2'],
      equationsUsed: ['baryon qqq, meson qq̄', 'ΔQ = 0, ΔB = 0, ΔL = 0'],
      assumptionAndSignNotes:
        'Edexcel IAL assesses Standard Model quarks (all 6 flavours), leptons, antimatter, and conservation laws at IA2 Unit 4 (WPH14), not IAS.',
    },
    ap1: 'Subatomic quark/lepton particle taxonomy is excluded from AP Physics 1.',
    ap2: 'Quark/hadron Standard Model taxonomy is excluded from AP Physics 2 Unit 15 (which stops at nucleons, electrons/positrons, photons, and neutrinos in β decay).',
  },
  'special-relativity-spacetime': {
    caie: 'Special relativity (Lorentz factor, time dilation, length contraction, Minkowski diagrams) is excluded from CAIE 9702.',
    'edexcel-ial': 'Quantitative special relativity Lorentz transformations are excluded from Pearson Edexcel IAL (only qualitative relativistic muon lifetime / cyclotron mass limits are mentioned in WPH14).',
    ap1: 'Special relativity is excluded from AP Physics 1.',
    ap2: 'Lorentz transformations and spacetime diagrams are excluded from AP Physics 2 (only rest-mass energy E = mc^2 is in Unit 15).',
  },
};

export const MULTIBOARD_CROSSWALK_EXTENSIONS: Readonly<
  Record<string, MultiboardConceptExtension>
> = Object.freeze(
  Object.fromEntries(
    Object.entries(RAW_OVERRIDES).map(([conceptId, spec]) => {
      const buildForBoard = (
        board: ExtendedBoardId,
        rule: ConceptRuleOverride | string | undefined,
      ): CrosswalkSyllabusMapping => {
        if (!rule || typeof rule === 'string') {
          return excluded(
            board,
            rule ?? `Concept "${conceptId}" is not included in ${board}.`,
          );
        }
        return deriveIncludedMapping(board, conceptId, rule);
      };

      return [
        conceptId,
        {
          mappings: {
            caie: buildForBoard('caie', spec.caie),
            'edexcel-ial': buildForBoard('edexcel-ial', spec['edexcel-ial']),
            ap1: buildForBoard('ap1', spec.ap1),
            ap2: buildForBoard('ap2', spec.ap2),
          },
          ...(spec.notes ? { additionalDivergenceNotes: spec.notes } : {}),
        },
      ];
    }),
  ),
);
