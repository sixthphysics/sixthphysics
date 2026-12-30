/**
 * Official College Board AP Physics 2: Algebra-Based Syllabus Catalogue
 * Specification: AP Physics 2 Course and Exam Description (Effective Fall 2024 / May 2025+ Exam)
 *
 * Key structural facts verified against the Fall 2024 AP Physics 2 CED & © 2026 Equations Sheet:
 * - Seven compulsory algebra-based units (Units 9–15; Fluids moved OUT to AP Physics 1!):
 *   Unit 9 Thermodynamics, Unit 10 Electric Force/Field/Potential, Unit 11 Electric Circuits (DC + RC),
 *   Unit 12 Magnetism & Electromagnetism, Unit 13 Geometric Optics, Unit 14 Waves, Sound & Physical
 *   Optics (newly expanded in AP2!), and Unit 15 Modern Physics.
 * - Updated May 2025+ Exam Blueprint (3 hours total):
 *   - Section I: 40 single-select 4-option MCQs (80 minutes, 50% exam score).
 *   - Section II: 4 Free-Response Questions (100 minutes, 50% exam score, 40 raw points):
 *     FRQ 1 Mathematical Routines (10 pts), FRQ 2 Translation Between Representations (12 pts),
 *     FRQ 3 Experimental Design and Analysis (10 pts), FRQ 4 Qualitative/Quantitative Translation (8 pts).
 * - Conventions: First Law of Thermodynamics is strictly ΔU = Q + W where W = -PΔV is work done ON
 *   the gas; g = 9.8 m s^-2 (10 m s^-2 permitted); algebra-based (no calculus required).
 */

import type {
  AssessmentPaperSpec,
  SyllabusConventionsSpec,
  SyllabusSpecificationCatalogue,
  SyllabusTopicSpec,
} from '@/lib/constants/syllabi/types';

export interface AP2PhysicalConstantSpec {
  symbol: string;
  name: string;
  valueText: string;
  numericValue: number;
  siUnit: string;
}

export const AP2_EQUATIONS_SHEET_CONSTANTS: readonly AP2PhysicalConstantSpec[] = [
  {
    symbol: 'g',
    name: 'Acceleration due to gravity at Earth’s surface',
    valueText: '9.8 (10 accepted)',
    numericValue: 9.8,
    siUnit: 'm s^-2',
  },
  {
    symbol: 'G',
    name: 'Universal gravitational constant',
    valueText: '6.67 × 10^-11',
    numericValue: 6.67e-11,
    siUnit: 'm^3 kg^-1 s^-2',
  },
  {
    symbol: '1 atm',
    name: 'Standard atmospheric pressure',
    valueText: '1.0 × 10^5',
    numericValue: 1.0e5,
    siUnit: 'Pa',
  },
  {
    symbol: 'c',
    name: 'Speed of light in vacuum',
    valueText: '3.00 × 10^8',
    numericValue: 3.0e8,
    siUnit: 'm s^-1',
  },
  {
    symbol: 'e',
    name: 'Electron charge magnitude',
    valueText: '1.60 × 10^-19',
    numericValue: 1.6e-19,
    siUnit: 'C',
  },
  {
    symbol: '1 eV',
    name: 'Electron-volt',
    valueText: '1.60 × 10^-19',
    numericValue: 1.6e-19,
    siUnit: 'J',
  },
  {
    symbol: 'h',
    name: 'Planck’s constant',
    valueText: '6.63 × 10^-34',
    numericValue: 6.63e-34,
    siUnit: 'J s',
  },
  {
    symbol: 'k_B',
    name: 'Boltzmann’s constant',
    valueText: '1.38 × 10^-23',
    numericValue: 1.38e-23,
    siUnit: 'J K^-1',
  },
  {
    symbol: 'R',
    name: 'Universal gas constant',
    valueText: '8.31',
    numericValue: 8.31,
    siUnit: 'J mol^-1 K^-1',
  },
  {
    symbol: 'N_A',
    name: 'Avogadro’s number',
    valueText: '6.02 × 10^23',
    numericValue: 6.02e23,
    siUnit: 'mol^-1',
  },
  {
    symbol: 'ε_0',
    name: 'Vacuum permittivity',
    valueText: '8.85 × 10^-12',
    numericValue: 8.85e-12,
    siUnit: 'C^2 N^-1 m^-2',
  },
  {
    symbol: 'k',
    name: 'Coulomb’s law constant 1/(4πε_0)',
    valueText: '9.0 × 10^9',
    numericValue: 9.0e9,
    siUnit: 'N m^2 C^-2',
  },
  {
    symbol: 'μ_0',
    name: 'Vacuum permeability',
    valueText: '4π × 10^-7',
    numericValue: 4 * Math.PI * 1e-7,
    siUnit: 'T m A^-1',
  },
  {
    symbol: 'm_e',
    name: 'Electron mass',
    valueText: '9.11 × 10^-31',
    numericValue: 9.11e-31,
    siUnit: 'kg',
  },
  {
    symbol: 'm_p',
    name: 'Proton mass',
    valueText: '1.67 × 10^-27',
    numericValue: 1.67e-27,
    siUnit: 'kg',
  },
  {
    symbol: 'm_n',
    name: 'Neutron mass',
    valueText: '1.67 × 10^-27',
    numericValue: 1.67e-27,
    siUnit: 'kg',
  },
  {
    symbol: 'u',
    name: 'Unified atomic mass unit',
    valueText: '1.66 × 10^-27',
    numericValue: 1.66e-27,
    siUnit: 'kg',
  },
  {
    symbol: 'σ',
    name: 'Stefan-Boltzmann constant',
    valueText: '5.67 × 10^-8',
    numericValue: 5.67e-8,
    siUnit: 'W m^-2 K^-4',
  },
  {
    symbol: 'b',
    name: 'Wien’s constant',
    valueText: '2.90 × 10^-3',
    numericValue: 2.9e-3,
    siUnit: 'm K',
  },
] as const;

export const AP_PHYSICS_2_PAPERS: AssessmentPaperSpec[] = [
  {
    paperId: 'ap2-section-1-mcq',
    title: 'Section I: Multiple-Choice Questions (40 Single-Select MCQs)',
    levels: ['AP2'],
    formats: ['mcq'],
    durationMinutes: 80,
    maxMarks: 40,
    weightingPercent: 50,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      '40 four-option single-select MCQs across Units 9–15 (Thermodynamics, E&M, Circuits, Geometric & Physical Optics, Waves/Sound, Modern Physics; Fluids excluded).',
  },
  {
    paperId: 'ap2-section-2-frq',
    title: 'Section II: Free-Response Questions (MR, TBR, EDA, QQT)',
    levels: ['AP2'],
    formats: ['structured'],
    durationMinutes: 100,
    maxMarks: 40,
    weightingPercent: 50,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Four compulsory FRQs (40 points total): Q1 Mathematical Routines (10 pts), Q2 Translation Between Representations (12 pts), Q3 Experimental Design and Analysis (10 pts), and Q4 Qualitative/Quantitative Translation (8 pts).',
  },
];

export const AP_PHYSICS_2_CONVENTIONS: SyllabusConventionsSpec = {
  gravitationalAccelerationStandard:
    'g = 9.8 m s^-2 (printed on AP Physics 2 Equations Sheet; g = 10 m s^-2 accepted by Scoring Guidelines)',
  unitFormattingStyle:
    'SI units (both solidus and negative-exponent forms accepted) plus eV and u in Unit 15 Modern Physics; symbolic FRQ derivations restricted to given variable symbols and fundamental constants.',
  significantFiguresRule:
    'Symbolic expressions preferred on FRQ derivations; numerical calculations typically reported to 2–3 significant figures with unrounded intermediate steps.',
  uncertaintyAndGraphConventions: [
    'FRQ 3 (Experimental Design and Analysis) assesses experimental setups (e.g. circuits, Snell/thin-lens benches, gas laws, diffraction) and algebraic data linearization to extract constants from best-fit slopes.',
    'Algebra-based boundary: RC circuits are analyzed via Kirchhoff rules at t = 0 (uncharged capacitor acts as zero-p.d. wire) and steady state t -> ∞ (fully charged capacitor acts as open switch) plus qualitative exponential curves without differential equations.',
    'Fluids exclusion: Fluid statics and Bernoulli fluid dynamics moved to AP Physics 1 in Fall 2024 and are NOT tested on AP Physics 2.',
  ],
  signConventions: [
    'First Law of Thermodynamics (Unit 9): ΔU = Q + W, where W = -PΔV is work done ON the gas (expansion gives W < 0; compression gives W > 0).',
    'Electric potential difference and uniform field: E_avg = -ΔV / Δr; electrostatic potential energy U_E = qV = k q_1 q_2 / r.',
    'Geometric optics (Unit 13): 1/s_i + 1/s_o = 1/f and M = h_i / h_o = -s_i / s_o (f > 0 for converging lens / concave mirror; f < 0 for diverging lens / convex mirror; s_i > 0 real image, s_i < 0 virtual image).',
  ],
};

export const AP_PHYSICS_2_TOPICS: SyllabusTopicSpec[] = [
  {
    id: 'ap2-u9-thermodynamics-experimental',
    code: 'Unit 9 & SP3',
    title: 'Unit 9: Thermodynamics and Experimental Linearization',
    syllabus: 'ap2',
    levelsCovered: ['AP2'],
    summary:
      'Kinetic theory of gases, ideal gas law, specific heat calorimetry, thermal conductivity Q/Δt = kAΔT/L, P-V state diagrams, First Law ΔU = Q + W (W = -PΔV), Second Law/entropy, and FRQ 3 data linearization.',
    subtopics: [
      {
        id: 'ap2-9-thermodynamics',
        code: '9.1–9.6 & EDA',
        title: 'Kinetic Theory, Calorimetry, Conduction, Ideal Gases and First Law (ΔU = Q + W)',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'si-units-dimensional-analysis',
          'uncertainties-error-propagation',
          'graphical-linearization-gradients',
          'specific-heat-latent-heat',
          'thermal-conduction-radiation',
          'ideal-gas-kinetic-theory',
          'ideal-gas-pv-cycles',
          'thermodynamics-entropy-engines',
        ],
        equations: [
          {
            id: 'ap2-eq-ideal-gas-first-law',
            label: 'Ideal gas law, molecular kinetic energy and First Law of Thermodynamics',
            latex: 'PV = nRT = Nk_B T, \\quad K_{\\text{avg}} = \\tfrac{3}{2}k_B T, \\quad \\Delta U = Q + W, \\quad W = -P\\Delta V',
            plainText: 'PV = nRT = Nk_B T; K_avg = (3/2)k_B T; ΔU = Q + W; W = -PΔV',
            siUnitsSummary: 'P in Pa, V in m^3, T in K, ΔU, Q, W in J',
            inDataBooklet: true,
            level: 'AP2',
            notes: 'AP Physics 2 strictly defines +W as work done ON the gas (W = -PΔV).',
          },
          {
            id: 'ap2-eq-conduction-calorimetry',
            label: 'Specific heat transfer and steady-state thermal conduction rate',
            latex: 'Q = mc\\Delta T, \\quad \\frac{Q}{\\Delta t} = \\frac{kA\\Delta T}{L}',
            plainText: 'Q = mcΔT; Q / Δt = kAΔT / L',
            siUnitsSummary: 'Q in J, k in W m^-1 K^-1, A in m^2, L in m',
            inDataBooklet: true,
            level: 'AP2',
          },
        ],
        siUnits: ['K', 'Pa', 'm^3', 'J', 'W', 'W m^-1 K^-1'],
        quantitativeSkills: [
          'Evaluate signed work W = -area under P-V curves, ΔU = (3/2)nRΔT, and heat Q = ΔU - W across multi-step gas cycles, thermal conduction slabs, and calorimetry.',
        ],
        qualitativeSkills: [
          'Compare Maxwell-Boltzmann speed distributions at different temperatures/masses and explain irreversible thermal equilibration via the Second Law and entropy.',
        ],
        visualFamilies: ['thermal', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap2-u10-u11-electrostatics-circuits',
    code: 'Units 10–11',
    title: 'Units 10 & 11: Electric Force, Field, Potential, Capacitance and DC/RC Circuits',
    syllabus: 'ap2',
    levelsCovered: ['AP2'],
    summary:
      'Coulomb’s law, electric field vectors & equipotential maps, electric potential energy, parallel-plate dielectric capacitors, resistivity, Ohm’s law, Kirchhoff’s junction & loop rules, non-ideal batteries, and algebra-based RC circuits.',
    subtopics: [
      {
        id: 'ap2-10-electric-force-field-potential',
        code: '10.1–10.7',
        title: 'Coulomb’s Law, Electric Fields, Equipotentials and Parallel-Plate Capacitors',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'electrostatic-coulomb-uniform-fields',
          'electric-potential-equipotentials',
          'capacitor-networks-energy',
        ],
        equations: [
          {
            id: 'ap2-eq-coulomb-potential',
            label: 'Coulomb force, electric potential and uniform-field gradient',
            latex: '|\\vec{F}_E| = k\\frac{|q_1 q_2|}{r^2}, \\quad V = k\\sum_i \\frac{q_i}{r_i}, \\quad E_{\\text{avg}} = -\\frac{\\Delta V}{\\Delta r}',
            plainText: '|F_E| = k|q_1 q_2|/r^2; V = k Σ(q_i / r_i); E_avg = -ΔV / Δr',
            siUnitsSummary: 'F_E in N, E in N/C (V/m), V in V',
            inDataBooklet: true,
            level: 'AP2',
          },
          {
            id: 'ap2-eq-capacitance',
            label: 'Parallel-plate dielectric capacitance and stored energy',
            latex: 'C = \\kappa\\varepsilon_0\\frac{A}{d}, \\quad U_C = \\tfrac{1}{2}Q\\Delta V',
            plainText: 'C = κ ε_0 A / d; U_C = (1/2)QΔV',
            siUnitsSummary: 'C in F, κ dimensionless, U_C in J',
            inDataBooklet: true,
            level: 'AP2',
          },
          {
            id: 'ap2-eq-capacitance-derived-energy',
            label: 'Derived capacitor stored-energy forms',
            latex: 'U_C = \\tfrac{1}{2}C(\\Delta V)^2 = \\frac{Q^2}{2C}',
            plainText: 'U_C = (1/2)C(ΔV)^2 = Q^2 / (2C)',
            siUnitsSummary: 'U_C in J, C in F, Q in C, ΔV in V',
            inDataBooklet: false,
            level: 'AP2',
          },
        ],
        siUnits: ['C', 'N C^-1', 'V m^-1', 'V', 'F', 'J'],
        quantitativeSkills: [
          'Superpose 1D/2D vector electric fields and scalar electric potentials, sketch field lines orthogonal to equipotentials, and analyze plate separation/dielectric changes under isolated-Q vs battery-connected constant-ΔV constraints.',
        ],
        qualitativeSkills: [
          'Distinguish charging by conduction vs induction and relate charged-particle motion to equipotential contours.',
        ],
        visualFamilies: ['fields', 'circuits'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ap2-11-dc-and-rc-circuits',
        code: '11.1–11.8',
        title: 'Resistivity, Ohm’s Law, Kirchhoff Networks, Internal Resistance and RC Transients',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'charge-current-potential-difference',
          'ohms-law-iv-characteristics',
          'resistivity-ohmic-conductors',
          'kirchhoff-dc-circuits',
          'potential-divider-sensors',
          'emf-internal-resistance',
          'capacitor-rc-decay',
        ],
        equations: [
          {
            id: 'ap2-eq-circuits-resistivity-rc',
            label: 'Resistivity, Ohm’s law, power and RC time constant',
            latex: 'R = \\frac{\\rho\\ell}{A}, \\quad I = \\frac{\\Delta V}{R}, \\quad P = I\\Delta V, \\quad \\tau = R_{\\text{eq}} C_{\\text{eq}}',
            plainText: 'R = ρl / A; I = ΔV / R; P = IΔV; τ = R_eq C_eq',
            siUnitsSummary: 'R in Ω, I in A, ΔV in V, τ in s',
            inDataBooklet: true,
            level: 'AP2',
          },
          {
            id: 'ap2-eq-circuits-kirchhoff',
            label: 'Kirchhoff’s junction and loop conservation rules',
            latex: '\\sum I_{\\text{in}} = \\sum I_{\\text{out}}, \\quad \\sum \\Delta V_{\\text{loop}} = 0',
            plainText: 'ΣI_in = ΣI_out; ΣΔV_loop = 0',
            siUnitsSummary: 'I in A, ΔV in V',
            inDataBooklet: false,
            level: 'AP2',
          },
        ],
        siUnits: ['A', 'V', 'Ω', 'Ω m', 'W', 'F', 's'],
        quantitativeSkills: [
          'Rank bulb brightness across switch changes, solve multi-branch Kirchhoff loops and non-ideal battery V = ε - Ir graphs, and determine t = 0 and t -> ∞ currents/voltages in resistor-capacitor networks.',
        ],
        qualitativeSkills: [
          'Sketch charging and discharging I-t and ΔV-t exponential curves and explain ammeter/voltmeter placement effects.',
        ],
        visualFamilies: ['circuits', 'em-induction', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap2-u12-u13-u14-magnetism-optics-waves',
    code: 'Units 12–14',
    title: 'Units 12–14: Electromagnetism, Geometric Optics, and Waves, Sound & Physical Optics',
    syllabus: 'ap2',
    levelsCovered: ['AP2'],
    summary:
      'Wire magnetic fields, Lorentz force on moving charges & wires, Faraday/Lenz electromagnetic induction, Snell’s law/TIR, spherical mirrors & thin lenses, mechanical/standing waves, Doppler, interference/diffraction, and polarization.',
    subtopics: [
      {
        id: 'ap2-12-magnetism-induction',
        code: '12.1–12.4',
        title: 'Magnetic Fields, Lorentz Forces and Faraday-Lenz Electromagnetic Induction',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'magnetic-force-charges-currents',
          'electromagnetic-induction-faraday-lenz',
        ],
        equations: [
          {
            id: 'ap2-eq-magnetism-induction',
            label: 'Straight-wire B-field, magnetic forces and Faraday’s law / motional emf',
            latex: 'B = \\frac{\\mu_0 I}{2\\pi r}, \\quad |\\vec{F}_B| = |q|vB\\sin\\theta, \\quad |\\vec{F}_B| = I\\ell B\\sin\\theta, \\quad |\\mathcal{E}| = \\left|\\frac{\\Delta\\Phi_B}{\\Delta t}\\right| = B\\ell v',
            plainText: 'B = μ_0 I / (2πr); |F_B| = |q|vB sin θ = IlB sin θ; |ε| = |ΔΦ_B / Δt| = Blv',
            siUnitsSummary: 'B in T, Φ_B in Wb (T m^2), ε in V',
            inDataBooklet: true,
            level: 'AP2',
          },
        ],
        siUnits: ['T', 'Wb', 'V', 'A', 'N'],
        quantitativeSkills: [
          'Calculate net B-field from parallel current-carrying wires, cyclotron circular radii, velocity-selector E/B ratios, and induced current/braking force on conducting loops/rails.',
        ],
        qualitativeSkills: [
          'Apply right-hand rules and Lenz’s law to determine induced current directions opposing magnetic flux change.',
        ],
        visualFamilies: ['em-induction', 'fields'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ap2-13-geometric-optics',
        code: '13.1–13.4',
        title: 'Reflection, Snell’s Law Refraction, Critical Angle TIR, Mirrors and Thin Lenses',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: ['refraction-snell-tir', 'thin-lenses-geometric-optics'],
        equations: [
          {
            id: 'ap2-eq-snell-thin-lens',
            label: 'Snell’s law and mirror / thin-lens image & magnification equations',
            latex: 'n_1\\sin\\theta_1 = n_2\\sin\\theta_2, \\quad \\frac{1}{s_i} + \\frac{1}{s_o} = \\frac{1}{f}, \\quad M = \\frac{h_i}{h_o} = -\\frac{s_i}{s_o}',
            plainText: 'n_1 sin θ_1 = n_2 sin θ_2; 1/s_i + 1/s_o = 1/f; M = h_i / h_o = -s_i / s_o',
            siUnitsSummary: 'n dimensionless, s_i, s_o, f, h in m',
            inDataBooklet: true,
            level: 'AP2',
          },
        ],
        siUnits: ['m', 'rad'],
        quantitativeSkills: [
          'Solve Snell refraction, critical-angle total internal reflection, and converging/diverging thin-lens and concave/convex mirror image locations and magnifications.',
        ],
        qualitativeSkills: [
          'Trace principal rays to classify images as real vs virtual, upright vs inverted, and enlarged vs reduced (and predict brightness/completeness when half a lens is covered!).',
        ],
        visualFamilies: ['optics-shm'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ap2-14-waves-sound-physical-optics',
        code: '14.1–14.9',
        title: 'Mechanical & EM Waves, Polarisation, Doppler, Standing Waves and Interference/Diffraction',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'progressive-waves-polarization',
          'standing-waves-harmonics',
          'doppler-effect',
          'double-slit-interference',
          'single-slit-diffraction-gratings',
        ],
        equations: [
          {
            id: 'ap2-eq-waves-interference',
            label: 'Wave speed and slit/grating interference',
            latex: 'v = \\lambda f, \\quad d\\sin\\theta = m\\lambda, \\quad \\Delta y \\approx \\frac{m\\lambda L}{d}',
            plainText: 'v = λf; d sin θ = mλ; Δy ≈ mλL / d',
            siUnitsSummary: 'v in m/s, f in Hz, λ, d, L, Δy in m',
            inDataBooklet: true,
            level: 'AP2',
            notes: 'AP Physics 2 CED 14.3 assesses qualitative linear polarization only; Malus’s law I = I_0 cos^2 θ is excluded.',
          },
        ],
        siUnits: ['Hz', 'm', 'm s^-1', 'W m^-2'],
        quantitativeSkills: [
          'Calculate string/pipe standing-wave harmonics, beat frequencies, double-slit/grating fringe positions, and single-slit/thin-film path differences.',
        ],
        qualitativeSkills: [
          'Explain Doppler wavefront compression/expansion and 180° reflection phase inversions in thin-film interference.',
        ],
        visualFamilies: ['waves', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap2-u15-modern-physics',
    code: 'Unit 15',
    title: 'Unit 15: Modern Physics (Quantum, Atomic and Nuclear)',
    syllabus: 'ap2',
    levelsCovered: ['AP2'],
    summary:
      'Wave-particle duality & de Broglie wavelength, Bohr & discrete atomic energy levels, blackbody Wien/Stefan-Boltzmann radiation, photoelectric effect, Compton scattering, nuclear mass-energy equivalence, fission/fusion, and radioactive half-life decay.',
    subtopics: [
      {
        id: 'ap2-15-quantum-atomic-nuclear',
        code: '15.1–15.8',
        title: 'Blackbody Radiation, Photoelectric, Compton, de Broglie, Atomic Spectra and Nuclear Decay',
        syllabus: 'ap2',
        level: 'AP2',
        levelsCovered: ['AP2'],
        canonicalConcepts: [
          'stellar-radiation-hr-diagram',
          'atomic-spectra-energy-levels',
          'rutherford-scattering-nuclear-radius',
          'photoelectric-effect',
          'wave-particle-duality-de-broglie',
          'compton-scattering-heisenberg-uncertainty',
          'radioactive-decay-half-life',
          'mass-defect-binding-energy',
          'nuclear-fission-fusion',
        ],
        equations: [
          {
            id: 'ap2-eq-quantum-compton',
            label: 'Photoelectric equation, de Broglie wavelength, Wien’s law and Compton shift',
            latex: 'K_{\\max} = hf - \\phi, \\quad \\lambda = \\frac{h}{p}, \\quad \\lambda_{\\max} T = b, \\quad \\Delta\\lambda = \\frac{h}{m_e c}(1 - \\cos\\theta)',
            plainText: 'K_max = hf - φ; λ = h / p; λ_max T = b; Δλ = (h / (m_e c))(1 - cos θ)',
            siUnitsSummary: 'K_max, φ in J or eV, λ in m, T in K',
            inDataBooklet: true,
            level: 'AP2',
          },
          {
            id: 'ap2-eq-nuclear-half-life',
            label: 'Mass-energy equivalence and radioactive decay law',
            latex: 'E = mc^2, \\quad N = N_0 e^{-\\lambda t}, \\quad t_{1/2} = \\frac{\\ln 2}{\\lambda}',
            plainText: 'E = mc^2; N = N_0 exp(-λt); t_(1/2) = ln(2) / λ',
            siUnitsSummary: 'E in J or MeV, m in kg or u, λ in s^-1',
            inDataBooklet: true,
            level: 'AP2',
          },
        ],
        siUnits: ['eV', 'MeV', 'J', 'Hz', 'm', 'u', 'Bq', 's^-1'],
        quantitativeSkills: [
          'Solve K_max = eV_s = hf - φ stopping-potential graphs, Compton scattered photon wavelengths, electron de Broglie wavelengths, atomic transition spectra, E = Δmc^2 nuclear reaction Q-values, and radioactive half-life decay.',
        ],
        qualitativeSkills: [
          'Explain how Compton photon-electron collisions demonstrate photon momentum p = h/λ conservation alongside energy conservation.',
        ],
        visualFamilies: ['quantum-nuclear', 'thermal', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
];

export const AP_PHYSICS_2_SYLLABUS: SyllabusSpecificationCatalogue = {
  syllabus: 'ap2',
  title: 'AP Physics 2: Algebra-Based (Fall 2024 CED)',
  awardingBody: 'College Board Advanced Placement',
  specificationCode: 'CB-AP-PHYSICS-2-2024',
  specificationVersion: 'Effective Fall 2024 (Units 9–15; Fluids in AP1)',
  levels: ['AP2'],
  papers: AP_PHYSICS_2_PAPERS,
  conventions: AP_PHYSICS_2_CONVENTIONS,
  topics: AP_PHYSICS_2_TOPICS,
};
