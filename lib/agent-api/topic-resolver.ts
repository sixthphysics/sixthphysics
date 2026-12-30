/**
 * Deterministic subtopic-granular Topic & Alias Resolver for SixthPhysics Agent API.
 *
 * Every topicId and subtopicId below is verified against the live public bank
 * manifest and prevents coarse-topic contamination across all boards:
 *   - NCUK `thermal`/`thermodynamics`   -> `ncuk-ac3-3`, `ncuk-ac3-4` (never `ac3-1`/`ac3-2` fluids/materials)
 *   - NCUK `energy`/`work`/`power`      -> `ncuk-ac2-5` (never `ac2-3` statics/moments/torque)
 *   - A-Level `thermal`/`thermodynamics`-> `alevel-3-6-2-thermal-physics` (never `3-6-1` SHM)
 *   - IB `thermal`/`thermodynamics`     -> `ib-b1`, `ib-b2`, `ib-b3`, `ib-b4` (never `ib-b5` circuits; SL still gets b1..b3)
 *   - IB `mechanics`                    -> `ib-a1`, `ib-a2`, `ib-a3`, `ib-a4` (never `ib-a5` relativity)
 */

import type { SyllabusId } from '@/lib/sixthphysics-web/types';
import type {
  AgentBoardCatalog,
  AgentTopicSelection,
} from './types';

export interface ResolvedBoardTopics {
  ok: true;
  selections: AgentTopicSelection[];
}

export interface FailedBoardTopics {
  ok: false;
  invalidToken: string;
  didYouMean: string[];
  validTopics: string[];
  validAliases: string[];
}

export type TopicResolutionResult = ResolvedBoardTopics | FailedBoardTopics;

export const CANONICAL_TOPIC_ALIAS_DESCRIPTIONS: Readonly<Record<string, string>> = {
  mechanics: 'Kinematics, forces, momentum, work/energy/power (board-specific core mechanics subtopics)',
  kinematics: 'Motion graphs, SUVAT equations, projectile motion',
  forces: 'Newton laws, friction, dynamics, equilibrium',
  dynamics: 'Newton laws, friction, dynamics, equilibrium',
  statics: 'Moments, torque, couples, static equilibrium',
  moments: 'Moments, torque, couples, static equilibrium',
  energy: 'Work, energy conservation, power, efficiency',
  work: 'Work, energy conservation, power, efficiency',
  power: 'Work, energy conservation, power, efficiency',
  momentum: 'Linear momentum, impulse, elastic/inelastic collisions',
  collisions: 'Linear momentum, impulse, elastic/inelastic collisions',
  circular: 'Uniform circular motion, centripetal force, banked curves',
  materials: 'Stress, strain, Young modulus, Hooke law, fluids/hydrostatics',
  fluids: 'Pressure, upthrust, buoyancy, Archimedes, fluid flow',
  thermal: 'Specific/latent heat, ideal gas laws, kinetic theory, thermodynamics',
  thermodynamics: 'Specific/latent heat, ideal gas laws, kinetic theory, thermodynamics',
  waves: 'Progressive waves, superposition, diffraction, interference, standing waves',
  optics: 'Refraction, diffraction, interference, polarization, lenses',
  shm: 'Simple harmonic motion, mass-spring, pendulum, resonance',
  oscillations: 'Simple harmonic motion, mass-spring, pendulum, resonance',
  circuits: 'Current, potential difference, resistance, EMF, internal resistance, potential dividers',
  electricity: 'Current, potential difference, resistance, EMF, internal resistance, potential dividers',
  fields: 'Gravitational, electric, and magnetic fields, capacitors',
  gravity: 'Gravitational fields, orbits, Kepler laws, satellites',
  astrophysics: 'Orbits, stellar physics, cosmology, astrophysics',
  magnetism: 'Magnetic fields, Lorentz force, electromagnetic induction',
  induction: 'Faraday law, Lenz law, transformers, AC generators',
  capacitors: 'Capacitance, RC charging/discharging, stored energy',
  quantum: 'Photoelectric effect, wave-particle duality, energy levels, spectra',
  nuclear: 'Radioactive decay, binding energy, fission, fusion, nuclear physics',
  particles: 'Particle physics, leptons, hadrons, quarks, conservation laws',
  relativity: 'Galilean and special relativity (HL / optional)',
  practical: 'Measurements, uncertainties, error bars, graph linearization',
  uncertainties: 'Measurements, uncertainties, error bars, graph linearization',
};

export interface SubtopicAliasSpec {
  label: string;
  topicIds?: readonly string[];
  subtopicIds?: readonly string[];
}

/**
 * Exact subtopic-granular alias rules per board, verified 1-to-1 against live
 * `public/sixthphysics-data/manifest.json`.
 */
export const BOARD_ALIAS_RULES: Readonly<Record<string, Readonly<Record<string, SubtopicAliasSpec>>>> = {
  ncuk: {
    mechanics: {
      label: 'NCUK Mechanics (AC2)',
      topicIds: ['ncuk-ac2'],
    },
    kinematics: {
      label: 'NCUK Kinematics & Projectile Motion (AC2.1)',
      subtopicIds: ['ncuk-ac2-1'],
    },
    forces: {
      label: 'NCUK Dynamics & Newton Laws (AC2.2)',
      subtopicIds: ['ncuk-ac2-2'],
    },
    dynamics: {
      label: 'NCUK Dynamics & Newton Laws (AC2.2)',
      subtopicIds: ['ncuk-ac2-2'],
    },
    statics: {
      label: 'NCUK Statics, Moments & Torque (AC2.3)',
      subtopicIds: ['ncuk-ac2-3'],
    },
    moments: {
      label: 'NCUK Statics, Moments & Torque (AC2.3)',
      subtopicIds: ['ncuk-ac2-3'],
    },
    torque: {
      label: 'NCUK Statics, Moments & Torque (AC2.3)',
      subtopicIds: ['ncuk-ac2-3'],
    },
    circular: {
      label: 'NCUK Circular Motion (AC2.4)',
      subtopicIds: ['ncuk-ac2-4'],
    },
    energy: {
      label: 'NCUK Energy, Work & Power (AC2.5)',
      subtopicIds: ['ncuk-ac2-5'],
    },
    work: {
      label: 'NCUK Energy, Work & Power (AC2.5)',
      subtopicIds: ['ncuk-ac2-5'],
    },
    power: {
      label: 'NCUK Energy, Work & Power (AC2.5)',
      subtopicIds: ['ncuk-ac2-5'],
    },
    momentum: {
      label: 'NCUK Linear Momentum & Collisions (AC2.6)',
      subtopicIds: ['ncuk-ac2-6'],
    },
    impulse: {
      label: 'NCUK Linear Momentum & Collisions (AC2.6)',
      subtopicIds: ['ncuk-ac2-6'],
    },
    collisions: {
      label: 'NCUK Linear Momentum & Collisions (AC2.6)',
      subtopicIds: ['ncuk-ac2-6'],
    },
    fluids: {
      label: 'NCUK Density & Hydrostatics (AC3.1)',
      subtopicIds: ['ncuk-ac3-1'],
    },
    materials: {
      label: 'NCUK Materials & Hydrostatics (AC3.1–AC3.2)',
      subtopicIds: ['ncuk-ac3-1', 'ncuk-ac3-2'],
    },
    thermal: {
      label: 'NCUK Thermal Physics & Ideal Gases (AC3.3–AC3.4)',
      subtopicIds: ['ncuk-ac3-3', 'ncuk-ac3-4'],
    },
    thermodynamics: {
      label: 'NCUK Thermal Physics & Ideal Gases (AC3.3–AC3.4)',
      subtopicIds: ['ncuk-ac3-3', 'ncuk-ac3-4'],
    },
    circuits: {
      label: 'NCUK Electricity & DC Circuits (AC4.1–AC4.3)',
      subtopicIds: ['ncuk-ac4-1', 'ncuk-ac4-2', 'ncuk-ac4-3'],
    },
    electricity: {
      label: 'NCUK Electricity, DC Circuits & Capacitance (AC4.1–AC4.4)',
      subtopicIds: ['ncuk-ac4-1', 'ncuk-ac4-2', 'ncuk-ac4-3', 'ncuk-ac4-4'],
    },
    capacitors: {
      label: 'NCUK Capacitance & Exponential RC Circuits (AC4.4)',
      subtopicIds: ['ncuk-ac4-4'],
    },
    fields: {
      label: 'NCUK Electric, Magnetic & Gravitational Fields (AC4.5, AC5.1)',
      subtopicIds: ['ncuk-ac4-5', 'ncuk-ac5-1'],
    },
    magnetism: {
      label: 'NCUK Electric & Magnetic Fields and EM Induction (AC4.5–AC4.6)',
      subtopicIds: ['ncuk-ac4-5', 'ncuk-ac4-6'],
    },
    induction: {
      label: 'NCUK Electromagnetic Induction & Transformers (AC4.6)',
      subtopicIds: ['ncuk-ac4-6'],
    },
    gravity: {
      label: 'NCUK Gravitational Fields, Orbits & Kepler Laws (AC5.1)',
      subtopicIds: ['ncuk-ac5-1'],
    },
    astrophysics: {
      label: 'NCUK Astronomy, Stellar Evolution & Cosmology (AC5.2–AC5.3)',
      subtopicIds: ['ncuk-ac5-2', 'ncuk-ac5-3'],
    },
    shm: {
      label: 'NCUK Simple Harmonic Motion & Resonance (AC6.1)',
      subtopicIds: ['ncuk-ac6-1'],
    },
    oscillations: {
      label: 'NCUK Simple Harmonic Motion & Resonance (AC6.1)',
      subtopicIds: ['ncuk-ac6-1'],
    },
    waves: {
      label: 'NCUK Waves, Optics & Stationary Waves (AC6.2–AC6.5)',
      subtopicIds: ['ncuk-ac6-2', 'ncuk-ac6-3', 'ncuk-ac6-4', 'ncuk-ac6-5'],
    },
    optics: {
      label: 'NCUK Refraction, Interference & Diffraction (AC6.3–AC6.4)',
      subtopicIds: ['ncuk-ac6-3', 'ncuk-ac6-4'],
    },
    nuclear: {
      label: 'NCUK Atomic Nucleus, Radioactivity, Fission & Fusion (AC7)',
      topicIds: ['ncuk-ac7'],
    },
    quantum: {
      label: 'NCUK Photons, Photoelectric Effect & Wave-Particle Duality (AC8.1–AC8.2)',
      subtopicIds: ['ncuk-ac8-1', 'ncuk-ac8-2'],
    },
    particles: {
      label: 'NCUK Standard Model, Quarks & Beta Decay (AC8.3)',
      subtopicIds: ['ncuk-ac8-3'],
    },
    practical: {
      label: 'NCUK Units, Uncertainties, Graphs & Vectors (AC1)',
      topicIds: ['ncuk-ac1'],
    },
    uncertainties: {
      label: 'NCUK Units, Uncertainties & Error Propagation (AC1.1–AC1.2)',
      subtopicIds: ['ncuk-ac1-1', 'ncuk-ac1-2'],
    },
    vectors: {
      label: 'NCUK Scalars & Vectors (AC1.3)',
      subtopicIds: ['ncuk-ac1-3'],
    },
  },
  alevel: {
    mechanics: {
      label: 'UK A-Level Mechanics (3.4.1 Force, Energy & Momentum)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    kinematics: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    forces: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    dynamics: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    statics: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    moments: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    energy: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    work: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    power: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    momentum: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    collisions: {
      label: 'UK A-Level Force, Energy & Momentum (3.4.1)',
      subtopicIds: ['alevel-3-4-1-force-energy-momentum'],
    },
    materials: {
      label: 'UK A-Level Materials & Young Modulus (3.4.2)',
      subtopicIds: ['alevel-3-4-2-materials-young-modulus'],
    },
    fluids: {
      label: 'UK A-Level Materials & Bulk Properties (3.4.2)',
      subtopicIds: ['alevel-3-4-2-materials-young-modulus'],
    },
    circular: {
      label: 'UK A-Level Periodic Motion, Circular & SHM (3.6.1)',
      subtopicIds: ['alevel-3-6-1-periodic-motion-shm'],
    },
    shm: {
      label: 'UK A-Level Periodic Motion & SHM (3.6.1)',
      subtopicIds: ['alevel-3-6-1-periodic-motion-shm'],
    },
    oscillations: {
      label: 'UK A-Level Periodic Motion & SHM (3.6.1)',
      subtopicIds: ['alevel-3-6-1-periodic-motion-shm'],
    },
    thermal: {
      label: 'UK A-Level Thermal Physics (3.6.2)',
      subtopicIds: ['alevel-3-6-2-thermal-physics'],
    },
    thermodynamics: {
      label: 'UK A-Level Thermal Physics (3.6.2)',
      subtopicIds: ['alevel-3-6-2-thermal-physics'],
    },
    waves: {
      label: 'UK A-Level Waves (3.3)',
      topicIds: ['alevel-sec3-waves'],
    },
    optics: {
      label: 'UK A-Level Refraction, Diffraction & Interference (3.3.2)',
      subtopicIds: ['alevel-3-3-2-refraction-diffraction-interference'],
    },
    circuits: {
      label: 'UK A-Level Electricity (3.5)',
      topicIds: ['alevel-sec5-electricity'],
    },
    electricity: {
      label: 'UK A-Level Electricity (3.5)',
      topicIds: ['alevel-sec5-electricity'],
    },
    fields: {
      label: 'UK A-Level Fields & Consequences (3.7)',
      topicIds: ['alevel-sec7-fields-consequences'],
    },
    gravity: {
      label: 'UK A-Level Gravitational Fields (3.7.2)',
      subtopicIds: ['alevel-3-7-2-gravitational-fields'],
    },
    'electric-fields': {
      label: 'UK A-Level Electric Fields (3.7.3)',
      subtopicIds: ['alevel-3-7-3-electric-fields'],
    },
    capacitors: {
      label: 'UK A-Level Capacitance (3.7.4)',
      subtopicIds: ['alevel-3-7-4-capacitance'],
    },
    magnetism: {
      label: 'UK A-Level Magnetic Fields, EM Induction & AC (3.7.5)',
      subtopicIds: ['alevel-3-7-5-magnetic-fields-induction-ac'],
    },
    induction: {
      label: 'UK A-Level Magnetic Fields, EM Induction & AC (3.7.5)',
      subtopicIds: ['alevel-3-7-5-magnetic-fields-induction-ac'],
    },
    particles: {
      label: 'UK A-Level Particles, Hadrons, Leptons & Quarks (3.2.1)',
      subtopicIds: ['alevel-3-2-1-particles-quarks'],
    },
    quantum: {
      label: 'UK A-Level Quantum Phenomena (3.2.2)',
      subtopicIds: ['alevel-3-2-2-quantum-phenomena'],
    },
    nuclear: {
      label: 'UK A-Level Nuclear Physics (3.8)',
      topicIds: ['alevel-sec8-nuclear-physics'],
    },
    astrophysics: {
      label: 'UK A-Level Astrophysics Option (3.9)',
      subtopicIds: ['alevel-3-9-astrophysics'],
    },
    medical: {
      label: 'UK A-Level Medical Physics Option (3.10)',
      subtopicIds: ['alevel-3-10-medical-physics'],
    },
    engineering: {
      label: 'UK A-Level Engineering Physics Option (3.11)',
      subtopicIds: ['alevel-3-11-engineering-physics'],
    },
    relativity: {
      label: 'UK A-Level Turning Points in Physics Option (3.12)',
      subtopicIds: ['alevel-3-12-turning-points'],
    },
    electronics: {
      label: 'UK A-Level Electronics Option (3.13)',
      subtopicIds: ['alevel-3-13-electronics'],
    },
    practical: {
      label: 'UK A-Level Measurements & Errors (3.1)',
      topicIds: ['alevel-sec1-measurements-errors'],
    },
    uncertainties: {
      label: 'UK A-Level Measurements & Errors (3.1)',
      topicIds: ['alevel-sec1-measurements-errors'],
    },
  },
  ib: {
    mechanics: {
      label: 'IB Mechanics (A.1–A.4, excluding Relativity)',
      subtopicIds: [
        'ib-a1-kinematics',
        'ib-a2-forces-momentum',
        'ib-a3-work-energy-power',
        'ib-a4-rigid-body-mechanics',
      ],
    },
    kinematics: {
      label: 'IB Kinematics (A.1)',
      subtopicIds: ['ib-a1-kinematics'],
    },
    forces: {
      label: 'IB Forces & Momentum (A.2)',
      subtopicIds: ['ib-a2-forces-momentum'],
    },
    dynamics: {
      label: 'IB Forces & Momentum (A.2)',
      subtopicIds: ['ib-a2-forces-momentum'],
    },
    momentum: {
      label: 'IB Forces & Momentum (A.2)',
      subtopicIds: ['ib-a2-forces-momentum'],
    },
    collisions: {
      label: 'IB Forces & Momentum (A.2)',
      subtopicIds: ['ib-a2-forces-momentum'],
    },
    energy: {
      label: 'IB Work, Energy & Power (A.3)',
      subtopicIds: ['ib-a3-work-energy-power'],
    },
    work: {
      label: 'IB Work, Energy & Power (A.3)',
      subtopicIds: ['ib-a3-work-energy-power'],
    },
    power: {
      label: 'IB Work, Energy & Power (A.3)',
      subtopicIds: ['ib-a3-work-energy-power'],
    },
    statics: {
      label: 'IB Rigid Body Mechanics (A.4 HL)',
      subtopicIds: ['ib-a4-rigid-body-mechanics'],
    },
    moments: {
      label: 'IB Rigid Body Mechanics (A.4 HL)',
      subtopicIds: ['ib-a4-rigid-body-mechanics'],
    },
    circular: {
      label: 'IB Forces, Circular Motion & Orbits (A.2, D.1)',
      subtopicIds: ['ib-a2-forces-momentum', 'ib-d1-gravitational-fields'],
    },
    relativity: {
      label: 'IB Galilean & Special Relativity (A.5 HL)',
      subtopicIds: ['ib-a5-galilean-special-relativity'],
    },
    thermal: {
      label: 'IB Thermal Physics & Thermodynamics (B.1–B.4, excluding Circuits)',
      subtopicIds: [
        'ib-b1-thermal-energy-transfers',
        'ib-b2-greenhouse-effect',
        'ib-b3-gas-laws',
        'ib-b4-thermodynamics',
      ],
    },
    thermodynamics: {
      label: 'IB Thermal Physics & Thermodynamics (B.1–B.4, excluding Circuits)',
      subtopicIds: [
        'ib-b1-thermal-energy-transfers',
        'ib-b2-greenhouse-effect',
        'ib-b3-gas-laws',
        'ib-b4-thermodynamics',
      ],
    },
    circuits: {
      label: 'IB Current & Circuits (B.5)',
      subtopicIds: ['ib-b5-current-circuits'],
    },
    electricity: {
      label: 'IB Current & Circuits (B.5)',
      subtopicIds: ['ib-b5-current-circuits'],
    },
    shm: {
      label: 'IB Simple Harmonic Motion (C.1)',
      subtopicIds: ['ib-c1-shm'],
    },
    oscillations: {
      label: 'IB Simple Harmonic Motion (C.1)',
      subtopicIds: ['ib-c1-shm'],
    },
    waves: {
      label: 'IB Wave Behaviour (C.2–C.5)',
      subtopicIds: [
        'ib-c2-wave-model',
        'ib-c3-wave-phenomena',
        'ib-c4-standing-waves-resonance',
        'ib-c5-doppler-effect',
      ],
    },
    optics: {
      label: 'IB Wave Phenomena & Optics (C.3)',
      subtopicIds: ['ib-c3-wave-phenomena'],
    },
    fields: {
      label: 'IB Fields (D.1–D.4)',
      topicIds: ['ib-theme-d'],
    },
    gravity: {
      label: 'IB Gravitational Fields (D.1)',
      subtopicIds: ['ib-d1-gravitational-fields'],
    },
    magnetism: {
      label: 'IB Electric, Magnetic Fields & Induction (D.2–D.4)',
      subtopicIds: ['ib-d2-electric-magnetic-fields', 'ib-d3-motion-em-fields', 'ib-d4-induction'],
    },
    induction: {
      label: 'IB Electromagnetic Induction (D.4 HL)',
      subtopicIds: ['ib-d4-induction'],
    },
    quantum: {
      label: 'IB Atomic & Quantum Physics (E.1–E.2)',
      subtopicIds: ['ib-e1-structure-atom', 'ib-e2-quantum-physics'],
    },
    nuclear: {
      label: 'IB Nuclear Physics, Fission & Fusion (E.3–E.5)',
      subtopicIds: ['ib-e3-radioactive-decay', 'ib-e4-fission', 'ib-e5-fusion-stars'],
    },
    astrophysics: {
      label: 'IB Fusion & Stars (E.5)',
      subtopicIds: ['ib-e5-fusion-stars'],
    },
    practical: {
      label: 'IB Tools: Measurement, Uncertainties & Graphs',
      topicIds: ['ib-tools'],
    },
    uncertainties: {
      label: 'IB Tools: Measurement, Uncertainties & Graphs',
      topicIds: ['ib-tools'],
    },
  },
};

function normalizeLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9.-]+/g, '');
}

function expandShortCodeKeys(code: string): string[] {
  const keys = new Set<string>();
  const full = normalizeLookupKey(code);
  if (full) keys.add(full);
  // Split compound codes like "AC2 / LO2" or "Section 4 (3.4)"
  for (const part of code.split(/[\/()]+/)) {
    const k = normalizeLookupKey(part);
    if (k) keys.add(k);
  }
  return [...keys];
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost));
    }
    prev = cur;
  }
  return prev[n];
}

export function normalizeBoardAlias(raw: string): SyllabusId | null {
  const k = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  const map: Record<string, SyllabusId> = {
    ib: 'ib',
    'ib-physics': 'ib',
    'ib-dp': 'ib',
    alevel: 'alevel',
    'a-level': 'alevel',
    'a-levels': 'alevel',
    'uk-a-level': 'alevel',
    'uk-alevel': 'alevel',
    aqa: 'alevel',
    ocr: 'alevel',
    edexcel: 'alevel',
    ncuk: 'ncuk',
    'ncuk-ify': 'ncuk',
    ify: 'ncuk',
    ifyph005: 'ncuk',
    caie: 'caie',
    cambridge: 'caie',
    '9702': 'caie',
    'caie-9702': 'caie',
    'edexcel-ial': 'edexcel-ial',
    ial: 'edexcel-ial',
    ap1: 'ap1',
    'ap-1': 'ap1',
    'ap-physics-1': 'ap1',
    ap2: 'ap2',
    'ap-2': 'ap2',
    'ap-physics-2': 'ap2',
  };
  return map[k] ?? null;
}

export function resolveTopicsForBoard(
  boardCatalog: AgentBoardCatalog,
  requestedTopics: readonly string[],
): TopicResolutionResult {
  const board = boardCatalog.board;
  const boardAliases = BOARD_ALIAS_RULES[board] ?? {};

  const topicById = new Map(boardCatalog.topics.map((t) => [t.id.toLowerCase(), t]));
  const topicByCode = new Map<string, (typeof boardCatalog.topics)[number]>();
  const subtopicById = new Map<string, { id: string; code: string; title: string }>();
  const subtopicByCode = new Map<string, { id: string; code: string; title: string }>();

  for (const t of boardCatalog.topics) {
    for (const k of expandShortCodeKeys(t.code)) {
      if (!topicByCode.has(k)) topicByCode.set(k, t);
    }
    for (const st of t.subtopics) {
      subtopicById.set(st.id.toLowerCase(), st);
      for (const k of expandShortCodeKeys(st.code)) {
        if (!subtopicByCode.has(k)) subtopicByCode.set(k, st);
      }
    }
  }

  const validTopicIds = boardCatalog.topics.map((t) => t.id);
  const validAliasKeys = Object.keys(boardAliases).sort();
  const allCandidates = [
    ...validAliasKeys,
    ...validTopicIds,
    ...[...subtopicById.keys()],
    ...[...topicByCode.keys()],
    ...[...subtopicByCode.keys()],
  ];

  const selections: AgentTopicSelection[] = [];

  for (const rawTok of requestedTopics) {
    const trimmed = rawTok.trim();
    if (!trimmed) continue;
    const norm = normalizeLookupKey(trimmed);
    const bareAlias = norm.replace(/[^a-z0-9]/g, '');

    // 1. Exact subtopic ID
    const exactSub = subtopicById.get(norm);
    if (exactSub) {
      selections.push({
        requested: trimmed,
        resolvedLabel: `${exactSub.code} ${exactSub.title}`,
        topicIds: [],
        subtopicIds: [exactSub.id],
      });
      continue;
    }

    // 2. Exact topic ID
    const exactTopic = topicById.get(norm);
    if (exactTopic) {
      selections.push({
        requested: trimmed,
        resolvedLabel: `${exactTopic.code} ${exactTopic.title}`,
        topicIds: [exactTopic.id],
        subtopicIds: [],
      });
      continue;
    }

    // 3. Short subtopic code (e.g. "AC3.3", "A.1", "B.3", "3.6.2")
    const codeSub = subtopicByCode.get(norm);
    if (codeSub) {
      selections.push({
        requested: trimmed,
        resolvedLabel: `${codeSub.code} ${codeSub.title}`,
        topicIds: [],
        subtopicIds: [codeSub.id],
      });
      continue;
    }

    // 4. Short topic code (e.g. "AC2", "LO3", "Theme A", "Section 4", "3.4")
    const codeTopic = topicByCode.get(norm);
    if (codeTopic) {
      selections.push({
        requested: trimmed,
        resolvedLabel: `${codeTopic.code} ${codeTopic.title}`,
        topicIds: [codeTopic.id],
        subtopicIds: [],
      });
      continue;
    }

    // 5. Board-specific subtopic-granular alias (e.g. "mechanics", "thermodynamics", "energy")
    const aliasRule = boardAliases[norm] ?? boardAliases[bareAlias];
    if (aliasRule) {
      const validT = (aliasRule.topicIds ?? []).filter((id) => topicById.has(id.toLowerCase()));
      const validS = (aliasRule.subtopicIds ?? []).filter((id) => subtopicById.has(id.toLowerCase()));
      if (validT.length > 0 || validS.length > 0) {
        selections.push({
          requested: trimmed,
          resolvedLabel: aliasRule.label,
          topicIds: validT,
          subtopicIds: validS,
        });
        continue;
      }
    }

    // 6. Substring match on subtopic titles (only if unambiguous >= 4 chars)
    if (norm.length >= 4) {
      const titleMatches = [...subtopicById.values()].filter((st) =>
        st.title.toLowerCase().includes(trimmed.toLowerCase()),
      );
      if (titleMatches.length > 0 && titleMatches.length <= 4) {
        selections.push({
          requested: trimmed,
          resolvedLabel: titleMatches.map((s) => `${s.code} ${s.title}`).join('; '),
          topicIds: [],
          subtopicIds: titleMatches.map((s) => s.id),
        });
        continue;
      }
    }

    // Unknown token -> structured didYouMean suggestions
    const ranked = [...new Set(allCandidates)]
      .map((cand) => ({ cand, d: levenshtein(norm, cand) }))
      .sort((a, b) => a.d - b.d || a.cand.localeCompare(b.cand))
      .slice(0, 5)
      .map((x) => x.cand);

    return {
      ok: false,
      invalidToken: trimmed,
      didYouMean: ranked,
      validTopics: validTopicIds,
      validAliases: validAliasKeys,
    };
  }

  return { ok: true, selections };
}

export function filterResolvedTopicsByLevel(
  boardCatalog: AgentBoardCatalog,
  selections: readonly AgentTopicSelection[],
  normalizedLevel: string,
): AgentTopicSelection[] {
  if (!normalizedLevel || normalizedLevel === 'all') {
    return [...selections];
  }
  const subById = new Map<string, { id: string; code: string; title: string; level?: string }>();
  for (const t of boardCatalog.topics) {
    for (const st of t.subtopics) {
      subById.set(st.id, st);
    }
  }

  const subMatchesLevel = (subId: string): boolean => {
    const st = subById.get(subId);
    if (!st || !st.level) return true;
    const allowed = st.level.split('/').map((s) => s.trim().toUpperCase());
    const req = normalizedLevel.toUpperCase();
    // Cumulative boards: HL sees SL+HL; Y13 sees Y12+Y13; IFY sees IFY-S1+IFY-S2; A2 sees AS+A2; IA2 sees IAS+IA2
    if (boardCatalog.board === 'ib' && req === 'HL') return true;
    if (boardCatalog.board === 'alevel' && req === 'Y13') return true;
    if (boardCatalog.board === 'ncuk' && req === 'IFY') return true;
    if (boardCatalog.board === 'caie' && req === 'A2') return true;
    if (boardCatalog.board === 'edexcel-ial' && req === 'IA2') return true;
    return allowed.includes(req);
  };

  return selections.map((sel) => {
    if (sel.subtopicIds.length === 0) return sel;
    const filteredSubs = sel.subtopicIds.filter(subMatchesLevel);
    if (filteredSubs.length === sel.subtopicIds.length || filteredSubs.length === 0) {
      return sel;
    }
    const codes = filteredSubs
      .map((id) => subById.get(id)?.code)
      .filter((c): c is string => Boolean(c));
    const rangeLabel =
      codes.length > 1 ? `${codes[0]}–${codes[codes.length - 1]}` : codes[0] ?? '';
    return {
      ...sel,
      resolvedLabel: `${boardCatalog.shortLabel} ${sel.requested} (${rangeLabel}, ${normalizedLevel})`,
      subtopicIds: filteredSubs,
    };
  });
}

export function getBoardAliasKeys(board: string): string[] {
  return Object.keys(BOARD_ALIAS_RULES[board] ?? {}).sort();
}
