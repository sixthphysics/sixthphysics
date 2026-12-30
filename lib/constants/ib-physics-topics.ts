/**
 * Official IB Physics 2025 topic constants and mappings
 * Specification: IB Diploma Programme Physics Guide (First assessment May 2025)
 * 5 Themes, 24 official subtopics (all retired 2016 Option Topics / Paper 3 removed)
 */

import { IBPhysicsSubtopic } from '../types/question-generation';

// Topic display names for UI — All 24 official IB Physics 2025 subtopics in Guide order
export const TOPIC_DISPLAY_NAMES: Record<IBPhysicsSubtopic, string> = {
  // Theme A: Space, time and motion
  [IBPhysicsSubtopic.KINEMATICS]: 'Kinematics',
  [IBPhysicsSubtopic.FORCES_MOMENTUM]: 'Forces and Momentum',
  [IBPhysicsSubtopic.WORK_ENERGY_POWER]: 'Work, Energy and Power',
  [IBPhysicsSubtopic.RIGID_BODY_MECHANICS]: 'Rigid Body Mechanics (HL)',
  [IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY]:
    'Galilean and Special Relativity (HL)',

  // Theme B: The particulate nature of matter
  [IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS]: 'Thermal Energy Transfers',
  [IBPhysicsSubtopic.GREENHOUSE_EFFECT]: 'Greenhouse Effect',
  [IBPhysicsSubtopic.GAS_LAWS]: 'Gas Laws',
  [IBPhysicsSubtopic.THERMODYNAMICS]: 'Thermodynamics (HL)',
  [IBPhysicsSubtopic.CURRENT_CIRCUITS]: 'Current and Circuits',

  // Theme C: Wave behaviour
  [IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION]: 'Simple Harmonic Motion',
  [IBPhysicsSubtopic.WAVE_MODEL]: 'Wave Model',
  [IBPhysicsSubtopic.WAVE_PHENOMENA]: 'Wave Phenomena',
  [IBPhysicsSubtopic.STANDING_WAVES_RESONANCE]: 'Standing Waves and Resonance',
  [IBPhysicsSubtopic.DOPPLER_EFFECT]: 'Doppler Effect',

  // Theme D: Fields
  [IBPhysicsSubtopic.GRAVITATIONAL_FIELDS]: 'Gravitational Fields',
  [IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS]: 'Electric and Magnetic Fields',
  [IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS]:
    'Motion in Electromagnetic Fields',
  [IBPhysicsSubtopic.INDUCTION]: 'Induction (HL)',

  // Theme E: Nuclear and quantum physics
  [IBPhysicsSubtopic.STRUCTURE_ATOM]: 'Structure of the Atom',
  [IBPhysicsSubtopic.QUANTUM_PHYSICS]: 'Quantum Physics (HL)',
  [IBPhysicsSubtopic.RADIOACTIVE_DECAY]: 'Radioactive Decay',
  [IBPhysicsSubtopic.FISSION]: 'Fission',
  [IBPhysicsSubtopic.FUSION_STARS]: 'Fusion and Stars',
};

// Topic categories organized by the 5 official IB Physics 2025 themes (exact Guide order)
export const TOPIC_CATEGORIES = {
  THEME_A_SPACE_TIME_MOTION: [
    IBPhysicsSubtopic.KINEMATICS, // A.1
    IBPhysicsSubtopic.FORCES_MOMENTUM, // A.2
    IBPhysicsSubtopic.WORK_ENERGY_POWER, // A.3
    IBPhysicsSubtopic.RIGID_BODY_MECHANICS, // A.4 (HL only)
    IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY, // A.5 (HL only)
  ],
  THEME_B_PARTICULATE_MATTER: [
    IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS, // B.1
    IBPhysicsSubtopic.GREENHOUSE_EFFECT, // B.2
    IBPhysicsSubtopic.GAS_LAWS, // B.3
    IBPhysicsSubtopic.THERMODYNAMICS, // B.4 (HL only)
    IBPhysicsSubtopic.CURRENT_CIRCUITS, // B.5
  ],
  THEME_C_WAVE_BEHAVIOUR: [
    IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION, // C.1
    IBPhysicsSubtopic.WAVE_MODEL, // C.2
    IBPhysicsSubtopic.WAVE_PHENOMENA, // C.3
    IBPhysicsSubtopic.STANDING_WAVES_RESONANCE, // C.4
    IBPhysicsSubtopic.DOPPLER_EFFECT, // C.5
  ],
  THEME_D_FIELDS: [
    IBPhysicsSubtopic.GRAVITATIONAL_FIELDS, // D.1
    IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS, // D.2
    IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS, // D.3
    IBPhysicsSubtopic.INDUCTION, // D.4 (HL only)
  ],
  THEME_E_NUCLEAR_QUANTUM: [
    IBPhysicsSubtopic.STRUCTURE_ATOM, // E.1
    IBPhysicsSubtopic.QUANTUM_PHYSICS, // E.2 (HL only)
    IBPhysicsSubtopic.RADIOACTIVE_DECAY, // E.3
    IBPhysicsSubtopic.FISSION, // E.4
    IBPhysicsSubtopic.FUSION_STARS, // E.5 (SL + HL; no AHL)
  ],
} as const;

export type IBThemeKey = keyof typeof TOPIC_CATEGORIES;

// Official 2025 theme display names (no 2016 Option Topics)
export const THEME_NAMES: Record<IBThemeKey, string> = {
  THEME_A_SPACE_TIME_MOTION: 'Theme A: Space, time and motion',
  THEME_B_PARTICULATE_MATTER: 'Theme B: The particulate nature of matter',
  THEME_C_WAVE_BEHAVIOUR: 'Theme C: Wave behaviour',
  THEME_D_FIELDS: 'Theme D: Fields',
  THEME_E_NUCLEAR_QUANTUM: 'Theme E: Nuclear and quantum physics',
};

// Strictly HL-only IB Physics 2025 subtopics (Guide Table 4, p. 25)
export const HL_ONLY_SUBTOPICS: readonly IBPhysicsSubtopic[] = [
  IBPhysicsSubtopic.RIGID_BODY_MECHANICS, // A.4
  IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY, // A.5
  IBPhysicsSubtopic.THERMODYNAMICS, // B.4
  IBPhysicsSubtopic.INDUCTION, // D.4
  IBPhysicsSubtopic.QUANTUM_PHYSICS, // E.2
] as const;

export interface IBSubtopicMetadata {
  readonly code: string;
  readonly theme: IBThemeKey;
  readonly level: 'SL+HL' | 'HL';
  readonly hasAhlExtension: boolean;
}

// Structured IB Physics 2025 Guide Table 4 metadata (A.1–E.5)
export const TOPIC_METADATA: Record<IBPhysicsSubtopic, IBSubtopicMetadata> = {
  // Theme A
  [IBPhysicsSubtopic.KINEMATICS]: {
    code: 'A.1',
    theme: 'THEME_A_SPACE_TIME_MOTION',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.FORCES_MOMENTUM]: {
    code: 'A.2',
    theme: 'THEME_A_SPACE_TIME_MOTION',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.WORK_ENERGY_POWER]: {
    code: 'A.3',
    theme: 'THEME_A_SPACE_TIME_MOTION',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.RIGID_BODY_MECHANICS]: {
    code: 'A.4',
    theme: 'THEME_A_SPACE_TIME_MOTION',
    level: 'HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY]: {
    code: 'A.5',
    theme: 'THEME_A_SPACE_TIME_MOTION',
    level: 'HL',
    hasAhlExtension: true,
  },

  // Theme B
  [IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS]: {
    code: 'B.1',
    theme: 'THEME_B_PARTICULATE_MATTER',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.GREENHOUSE_EFFECT]: {
    code: 'B.2',
    theme: 'THEME_B_PARTICULATE_MATTER',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.GAS_LAWS]: {
    code: 'B.3',
    theme: 'THEME_B_PARTICULATE_MATTER',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.THERMODYNAMICS]: {
    code: 'B.4',
    theme: 'THEME_B_PARTICULATE_MATTER',
    level: 'HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.CURRENT_CIRCUITS]: {
    code: 'B.5',
    theme: 'THEME_B_PARTICULATE_MATTER',
    level: 'SL+HL',
    hasAhlExtension: false,
  },

  // Theme C
  [IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION]: {
    code: 'C.1',
    theme: 'THEME_C_WAVE_BEHAVIOUR',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.WAVE_MODEL]: {
    code: 'C.2',
    theme: 'THEME_C_WAVE_BEHAVIOUR',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.WAVE_PHENOMENA]: {
    code: 'C.3',
    theme: 'THEME_C_WAVE_BEHAVIOUR',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.STANDING_WAVES_RESONANCE]: {
    code: 'C.4',
    theme: 'THEME_C_WAVE_BEHAVIOUR',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.DOPPLER_EFFECT]: {
    code: 'C.5',
    theme: 'THEME_C_WAVE_BEHAVIOUR',
    level: 'SL+HL',
    hasAhlExtension: true,
  },

  // Theme D
  [IBPhysicsSubtopic.GRAVITATIONAL_FIELDS]: {
    code: 'D.1',
    theme: 'THEME_D_FIELDS',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS]: {
    code: 'D.2',
    theme: 'THEME_D_FIELDS',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS]: {
    code: 'D.3',
    theme: 'THEME_D_FIELDS',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.INDUCTION]: {
    code: 'D.4',
    theme: 'THEME_D_FIELDS',
    level: 'HL',
    hasAhlExtension: true,
  },

  // Theme E
  [IBPhysicsSubtopic.STRUCTURE_ATOM]: {
    code: 'E.1',
    theme: 'THEME_E_NUCLEAR_QUANTUM',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.QUANTUM_PHYSICS]: {
    code: 'E.2',
    theme: 'THEME_E_NUCLEAR_QUANTUM',
    level: 'HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.RADIOACTIVE_DECAY]: {
    code: 'E.3',
    theme: 'THEME_E_NUCLEAR_QUANTUM',
    level: 'SL+HL',
    hasAhlExtension: true,
  },
  [IBPhysicsSubtopic.FISSION]: {
    code: 'E.4',
    theme: 'THEME_E_NUCLEAR_QUANTUM',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
  [IBPhysicsSubtopic.FUSION_STARS]: {
    code: 'E.5',
    theme: 'THEME_E_NUCLEAR_QUANTUM',
    level: 'SL+HL',
    hasAhlExtension: false,
  },
};

// Topic-specific prompt contexts aligned to the official IB Physics 2025 Guide
export const TOPIC_CONTEXTS: Record<IBPhysicsSubtopic, string> = {
  // Theme A: Space, time and motion
  [IBPhysicsSubtopic.KINEMATICS]:
    'Focus on displacement, velocity, acceleration, equations of motion, projectile motion, and graphical analysis of motion.',
  [IBPhysicsSubtopic.FORCES_MOMENTUM]:
    "Include Newton's laws, force analysis, friction, Hooke's law, buoyancy, viscous drag, circular motion, momentum conservation, impulse, and collisions.",
  [IBPhysicsSubtopic.WORK_ENERGY_POWER]:
    'Cover work done by forces, kinetic and potential energy, elastic energy, Sankey diagrams, conservation of energy, efficiency, and power calculations.',
  [IBPhysicsSubtopic.RIGID_BODY_MECHANICS]:
    'Rotational kinematics, torque, rotational equilibrium, moment of inertia, angular momentum, angular impulse, rotational kinetic energy, and rolling without slipping.',
  [IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY]:
    'Galilean transformations, Einstein postulates, Lorentz transformations, velocity addition, time dilation, length contraction, spacetime intervals, and Minkowski diagrams.',

  // Theme B: The particulate nature of matter
  [IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS]:
    'Density, internal thermal energy, specific heat capacity, specific latent heat, thermal conduction, convection, Stefan-Boltzmann radiation, and Wien displacement law.',
  [IBPhysicsSubtopic.GREENHOUSE_EFFECT]:
    'Solar constant, planetary albedo, emissivity, infrared absorption by greenhouse gases, and planetary radiative energy balance.',
  [IBPhysicsSubtopic.GAS_LAWS]:
    'Pressure, moles, ideal gas law, kinetic theory of gases, internal energy of monatomic ideal gases, and ideal versus real gas behaviour.',
  [IBPhysicsSubtopic.THERMODYNAMICS]:
    'First and second laws of thermodynamics (Q = ΔU + W), P-V diagrams, monatomic adiabatic processes, heat engines, Carnot efficiency, and entropy.',
  [IBPhysicsSubtopic.CURRENT_CIRCUITS]:
    "Electric current, potential difference, resistance, Ohm's law, resistivity, cells, emf, internal resistance, potential dividers, and DC circuit analysis.",

  // Theme C: Wave behaviour
  [IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION]:
    'Oscillatory motion, defining SHM equation, period, frequency, amplitude, phase angle, and energy changes in mass-spring systems and simple pendulums.',
  [IBPhysicsSubtopic.WAVE_MODEL]:
    'Transverse and longitudinal travelling waves, wave equation, wavelength, frequency, period, wave speed, sound waves, and electromagnetic waves.',
  [IBPhysicsSubtopic.WAVE_PHENOMENA]:
    "Wavefronts and rays, reflection, refraction, Snell's law, critical angle, total internal reflection, superposition, double-slit interference, single-slit diffraction, and diffraction gratings.",
  [IBPhysicsSubtopic.STANDING_WAVES_RESONANCE]:
    'Standing waves in strings and pipes, nodes and antinodes, first and higher harmonics, damping, and driven resonance.',
  [IBPhysicsSubtopic.DOPPLER_EFFECT]:
    'Wavefront diagrams, electromagnetic Doppler shift for light and spectral lines, and acoustic Doppler shifts for a moving source or moving observer.',

  // Theme D: Fields
  [IBPhysicsSubtopic.GRAVITATIONAL_FIELDS]:
    "Gravitational field strength, Newton's law of gravitation, gravitational potential, equipotentials, orbital motion, escape speed, satellite energy, and Kepler's laws.",
  [IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS]:
    "Coulomb's law, electric field strength, electric potential, equipotentials, uniform parallel-plate fields, and magnetic field line patterns.",
  [IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS]:
    'Charged particle motion in uniform electric and magnetic fields, magnetic forces on current-carrying wires, and parallel current-carrying conductors.',
  [IBPhysicsSubtopic.INDUCTION]:
    "Magnetic flux, electromagnetic induction, Faraday's law, Lenz's law, motional emf, rotating coils, and qualitative self-induction.",

  // Theme E: Nuclear and quantum physics
  [IBPhysicsSubtopic.STRUCTURE_ATOM]:
    'Geiger-Marsden-Rutherford scattering, nuclear notation, discrete atomic energy levels, emission and absorption spectra, nuclear radius, and the Bohr model of hydrogen.',
  [IBPhysicsSubtopic.QUANTUM_PHYSICS]:
    'Photoelectric effect, work function, threshold frequency, wave-particle duality, de Broglie matter waves, particle diffraction, and Compton scattering.',
  [IBPhysicsSubtopic.RADIOACTIVE_DECAY]:
    'Isotopes, binding energy, mass defect, strong nuclear force, alpha, beta-minus, beta-plus and gamma decay, neutrinos, half-life, activity, and exponential decay.',
  [IBPhysicsSubtopic.FISSION]:
    'Spontaneous and neutron-induced nuclear fission, chain reactions, binding energy release, moderators, control rods, heat exchangers, shielding, and waste management.',
  [IBPhysicsSubtopic.FUSION_STARS]:
    'Nuclear fusion in stars, hydrostatic equilibrium, stellar evolution, Hertzsprung-Russell diagrams, stellar parallax, distance conversions, and stellar radii.',
};

// Default configuration values
export const GENERATION_CONFIG = {
  DEFAULT_DIFFICULTY: 'standard' as const,
  DEFAULT_TYPE: 'multiple-choice' as const,
  MAX_RETRY_ATTEMPTS: 3,
  GENERATION_TIMEOUT_MS: 30000,
  REFINEMENT_TIMEOUT_MS: 15000,
} as const;
