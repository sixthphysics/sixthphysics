/**
 * Official Pearson Edexcel International Advanced Level (IAL) Physics Catalogue
 * Specification: Pearson Edexcel International Advanced Subsidiary (XPH11) &
 *                International Advanced Level (YPH11) in Physics (2018 Issue 3, Units WPH11–WPH16)
 *
 * Key structural facts verified against official Pearson Edexcel IAL specification & Equations Sheet:
 * - Modular 6-unit architecture:
 *   - IAS ('IAS', also cumulative in 'IA2'): WPH11 (Unit 1: Mechanics & Materials incl. Stokes' law & upthrust),
 *     WPH12 (Unit 2: Waves & Electricity incl. pulse-echo, photoelectric & duality), WPH13 (Unit 3: Practical Skills I).
 *   - IA2 ('IA2' only): WPH14 (Unit 4: Further Mechanics, Fields & Particles), WPH15 (Unit 5: Thermodynamics,
 *     Radiation, Oscillations & Cosmology), WPH16 (Unit 6: Practical Skills II).
 * - Signature assessment features:
 *   - Units 1, 2, 4, 5 open with 10×1m MCQs followed by structured and conclusion-driven ("Assess" /
 *     "Comment on" / "Criticise" / "Deduce") problems plus a 6-mark '*' Indicative Content + Linkage question.
 *   - Units 3 & 6 (WPH13, WPH16) are dedicated 50-mark written practical examinations testing Core Practicals 1–16.
 * - Numerical conventions: g = 9.81 m s^-2; Kelvin conversion T / K = θ / °C + 273 (or 273.15).
 */

import type {
  AssessmentPaperSpec,
  SyllabusConventionsSpec,
  SyllabusSpecificationCatalogue,
  SyllabusTopicSpec,
} from '@/lib/constants/syllabi/types';

export interface EdexcelIALConstantSpec {
  symbol: string;
  name: string;
  valueText: string;
  numericValue: number;
  siUnit: string;
}

export const EDEXCEL_IAL_DATA_BOOKLET_CONSTANTS: readonly EdexcelIALConstantSpec[] = [
  {
    symbol: 'g',
    name: 'Acceleration of free fall',
    valueText: '9.81',
    numericValue: 9.81,
    siUnit: 'm s^-2',
  },
  {
    symbol: 'e',
    name: 'Electron charge',
    valueText: '-1.60 × 10^-19',
    numericValue: -1.6e-19,
    siUnit: 'C',
  },
  {
    symbol: 'm_e',
    name: 'Electron mass',
    valueText: '9.11 × 10^-31',
    numericValue: 9.11e-31,
    siUnit: 'kg',
  },
  {
    symbol: '1 eV',
    name: 'Electronvolt',
    valueText: '1.60 × 10^-19',
    numericValue: 1.6e-19,
    siUnit: 'J',
  },
  {
    symbol: 'G',
    name: 'Gravitational constant',
    valueText: '6.67 × 10^-11',
    numericValue: 6.67e-11,
    siUnit: 'N m^2 kg^-2',
  },
  {
    symbol: 'h',
    name: 'Planck constant',
    valueText: '6.63 × 10^-34',
    numericValue: 6.63e-34,
    siUnit: 'J s',
  },
  {
    symbol: 'ε_0',
    name: 'Permittivity of free space',
    valueText: '8.85 × 10^-12',
    numericValue: 8.85e-12,
    siUnit: 'F m^-1',
  },
  {
    symbol: 'k_e',
    name: 'Coulomb’s law constant 1/(4πε_0)',
    valueText: '8.99 × 10^9',
    numericValue: 8.99e9,
    siUnit: 'N m^2 C^-2',
  },
  {
    symbol: 'c',
    name: 'Speed of light in a vacuum',
    valueText: '3.00 × 10^8',
    numericValue: 3.0e8,
    siUnit: 'm s^-1',
  },
  {
    symbol: 'm_p',
    name: 'Proton mass',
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
    symbol: 'k',
    name: 'Boltzmann constant',
    valueText: '1.38 × 10^-23',
    numericValue: 1.38e-23,
    siUnit: 'J K^-1',
  },
] as const;

export const EDEXCEL_IAL_PHYSICS_PAPERS: AssessmentPaperSpec[] = [
  {
    paperId: 'ial-wph11-unit-1',
    title: 'Unit 1 (WPH11/01): Mechanics and Materials',
    levels: ['IAS', 'IA2'],
    formats: ['mcq', 'structured'],
    durationMinutes: 90,
    maxMarks: 80,
    weightingPercent: 20,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Section A: 10×1m MCQs; Section B: 70 marks structured, conclusion-driven ("Assess"/"Comment on"), and 6-mark "*" Linkage questions covering kinematics, dynamics, moments, energy, density/upthrust, Stokes’ law, and Hooke/Young modulus (40% of IAS, 20% of IAL).',
  },
  {
    paperId: 'ial-wph12-unit-2',
    title: 'Unit 2 (WPH12/01): Waves and Electricity',
    levels: ['IAS', 'IA2'],
    formats: ['mcq', 'structured'],
    durationMinutes: 90,
    maxMarks: 80,
    weightingPercent: 20,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Section A: 10×1m MCQs; Section B: 70 marks structured & 6-mark "*" Linkage questions covering DC electricity, internal resistance, potential dividers, progressive/stationary waves, refraction/TIR, pulse-echo, photoelectric effect, atomic spectra, and de Broglie duality (40% of IAS, 20% of IAL).',
  },
  {
    paperId: 'ial-wph13-unit-3',
    title: 'Unit 3 (WPH13/01): Practical Skills in Physics I',
    levels: ['IAS', 'IA2'],
    formats: ['structured'],
    durationMinutes: 80,
    maxMarks: 50,
    weightingPercent: 10,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Written practical paper (50 marks; 20% of IAS, 10% of IAL) assessing experimental planning, apparatus selection against percentage-uncertainty targets, critique of student tables/graphs ("Criticise"), and data analysis across IAS Core Practicals 1–8.',
  },
  {
    paperId: 'ial-wph14-unit-4',
    title: 'Unit 4 (WPH14/01): Further Mechanics, Fields and Particles',
    levels: ['IA2'],
    formats: ['mcq', 'structured'],
    durationMinutes: 105,
    maxMarks: 90,
    weightingPercent: 20,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Section A: 10×1m MCQs; Section B: 80 marks structured & 6-mark "*" Linkage questions covering 2D momentum, E_k = p^2/(2m), circular motion, electric fields, capacitance & RC decay, magnetic fields & Faraday/Lenz induction, particle accelerators/detectors, and Standard Model quarks/leptons (20% of IAL).',
  },
  {
    paperId: 'ial-wph15-unit-5',
    title: 'Unit 5 (WPH15/01): Thermodynamics, Radiation, Oscillations and Cosmology',
    levels: ['IA2'],
    formats: ['mcq', 'structured'],
    durationMinutes: 105,
    maxMarks: 90,
    weightingPercent: 20,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Section A: 10×1m MCQs; Section B: 80 marks structured & 6-mark "*" Linkage questions covering specific/latent heat, ideal gases & kinetic theory, nuclear binding energy & exponential decay, SHM/damping/resonance, gravitational fields, and HR/Wien/Stefan-Boltzmann/Hubble astrophysics (20% of IAL).',
  },
  {
    paperId: 'ial-wph16-unit-6',
    title: 'Unit 6 (WPH16/01): Practical Skills in Physics II',
    levels: ['IA2'],
    formats: ['structured'],
    durationMinutes: 80,
    maxMarks: 50,
    weightingPercent: 10,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      'Advanced written practical paper (50 marks; 10% of IAL) assessing full experimental planning, log-linearization (ln y vs t and ln y vs ln x), uncertainty propagation, half-range repeat analysis, and validity testing across Core Practicals 9–16.',
  },
];

export const EDEXCEL_IAL_PHYSICS_CONVENTIONS: SyllabusConventionsSpec = {
  gravitationalAccelerationStandard:
    'g = 9.81 m s^-2 (printed in Pearson Edexcel IAL List of Data, Formulae and Relationships)',
  unitFormattingStyle:
    'Negative-index SI notation (e.g. m s^-1, N kg^-1, W m^-2, Bq, Pa s for viscosity η); solidus (/) used on table and graph axis headers (e.g. t / s, ln(V / V)).',
  significantFiguresRule:
    'Final numerical answers typically match the minimum significant figures of input data (2 or 3 s.f.), with intermediate unrounded values retained; in WPH13/WPH16 tables, all values in a column must have consistent decimal places matching instrument resolution.',
  uncertaintyAndGraphConventions: [
    'Single measurement uncertainty (analogue or digital) = ± 0.5 × instrument resolution (half the smallest scale division / least count; 2025 PEF penalises ± 1.0 × resolution on single readings); repeated readings uncertainty = ± half the range, (max - min) / 2.',
    'Percentage uncertainty combinations add for products/quotients and multiply by power index for exponents.',
    'WPH16 requires natural-logarithm linearization (ln V vs t, ln R vs t, ln T vs ln L) and evaluation of physical constants from gradients with matching units.',
    'Conclusion-driven validity checks ("Assess"/"Comment on") require an explicit quantitative comparison (or percentage difference comparison against percentage uncertainty) followed by a clear verdict.',
    '6-mark "*" extended responses are scored via 6 Indicative Content (IC) points (up to 4 marks) PLUS up to 2 Linkage marks for coherent causal logical chains.',
  ],
  signConventions: [
    'Gravitational potential V_grav = -GM / r is negative with zero at infinity; radial electric potential V = Q / (4πε_0 r).',
    'Stokes’ viscous drag F = 6πηrv acts opposite to relative velocity through a laminar fluid alongside upthrust U = ρ_fluid V g.',
    'Faraday-Lenz law ε = -d(NΦ)/dt encodes opposition to flux linkage change; SHM acceleration a = -ω^2 x.',
    'Edexcel IAL Unit 5 covers internal energy, ΔE = mcΔθ, ΔE = LΔm, pV = NkT, and (1/2)m<c^2> = (3/2)kT without examining signed P-V cycle First Law heat-engine tables.',
  ],
};

export const EDEXCEL_IAL_PHYSICS_TOPICS: SyllabusTopicSpec[] = [
  {
    id: 'ial-wph11-mechanics-materials',
    code: 'WPH11 (Unit 1)',
    title: 'Unit 1: Mechanics and Materials',
    syllabus: 'edexcel-ial',
    levelsCovered: ['IAS', 'IA2'],
    summary:
      'Rectilinear and 2D projectile kinematics, motion graphs, Newton’s laws, moments, 1D momentum, work-energy-power, laminar viscosity & Stokes’ law, Archimedes upthrust, Hooke’s law, and Young modulus.',
    subtopics: [
      {
        id: 'ial-u1-mechanics',
        code: 'WPH11.1',
        title: 'Kinematics, Motion Graphs, Forces, Moments, Momentum and Energy',
        syllabus: 'edexcel-ial',
        level: 'IAS',
        levelsCovered: ['IAS', 'IA2'],
        canonicalConcepts: [
          'vectors-equilibrium-moments',
          'kinematics-suvat',
          'motion-graphs',
          'projectile-motion',
          'newtonian-dynamics-friction',
          'linear-momentum-impulse',
          'work-energy-power',
        ],
        equations: [
          {
            id: 'ial-eq-u1-suvat',
            label: 'Uniformly accelerated motion and momentum',
            latex: 's = ut + \\tfrac{1}{2}at^2, \\quad v^2 = u^2 + 2as, \\quad p = mv',
            plainText: 's = ut + (1/2)at^2; v^2 = u^2 + 2as; p = mv',
            siUnitsSummary: 's in m, u, v in m s^-1, a in m s^-2, p in kg m s^-1',
            inDataBooklet: true,
            level: 'IAS',
          },
          {
            id: 'ial-eq-u1-work-power',
            label: 'Work, gravitational/kinetic energy and efficiency',
            latex: '\\Delta W = F\\Delta s, \\quad E_{\\text{k}} = \\tfrac{1}{2}mv^2, \\quad \\Delta E_{\\text{grav}} = mg\\Delta h',
            plainText: 'ΔW = FΔs; E_k = (1/2)mv^2; ΔE_grav = mgΔh',
            siUnitsSummary: 'W, E in J, F in N, g = 9.81 m s^-2',
            inDataBooklet: true,
            level: 'IAS',
          },
        ],
        siUnits: ['m', 's', 'm s^-1', 'm s^-2', 'N', 'N m', 'J', 'W'],
        quantitativeSkills: [
          'Solve 1D SUVAT, 2D projectile trajectories, inclined-plane FBD problems, principle of moments with centre of gravity, 1D collisions, and energy-power-efficiency balances.',
        ],
        qualitativeSkills: [
          'Construct logical 6-mark causal chains linking Newton’s laws, free-body diagrams, and motion graphs.',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ial-u1-materials-fluids',
        code: 'WPH11.2',
        title: 'Fluids (Density, Upthrust, Stokes’ Law) and Solid Materials (Hooke & Young Modulus)',
        syllabus: 'edexcel-ial',
        level: 'IAS',
        levelsCovered: ['IAS', 'IA2'],
        canonicalConcepts: ['fluid-drag-buoyancy', 'elasticity-young-modulus'],
        equations: [
          {
            id: 'ial-eq-u1-stokes',
            label: 'Stokes’ viscous drag',
            latex: 'F = 6\\pi\\eta rv',
            plainText: 'F = 6πηrv',
            siUnitsSummary: 'F in N, η in Pa s, r in m, v in m s^-1',
            inDataBooklet: true,
            level: 'IAS',
          },
          {
            id: 'ial-eq-u1-terminal-balance',
            label: 'Terminal-speed force balance in a viscous fluid',
            latex: 'W = U + F_{\\text{drag}}',
            plainText: 'W = U + F_drag',
            siUnitsSummary: 'W, U, F_drag in N',
            inDataBooklet: false,
            level: 'IAS',
          },
          {
            id: 'ial-eq-u1-young-modulus',
            label: 'Hooke’s law, elastic strain energy and Young modulus',
            latex: '\\Delta F = k\\Delta x, \\quad \\Delta E_{\\text{el}} = \\tfrac{1}{2}F\\Delta x, \\quad E = \\frac{\\sigma}{\\varepsilon}',
            plainText: 'ΔF = kΔx; ΔE_el = (1/2)FΔx; E = σ / ε',
            siUnitsSummary: 'k in N m^-1, σ, E in Pa, ε dimensionless',
            inDataBooklet: true,
            level: 'IAS',
          },
        ],
        siUnits: ['kg m^-3', 'Pa', 'Pa s', 'N m^-1'],
        quantitativeSkills: [
          'Calculate terminal velocity of spheres falling in viscous liquids via Core Practical 2 (mg = ρ_f V g + 6πηrv) and determine Young modulus via Core Practical 3.',
        ],
        qualitativeSkills: [
          'State the laminar-flow, small-sphere, and infinite-fluid assumptions of Stokes’ law and explain temperature dependence of viscosity.',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ial-wph12-waves-electricity',
    code: 'WPH12 (Unit 2)',
    title: 'Unit 2: Waves and Electricity',
    syllabus: 'edexcel-ial',
    levelsCovered: ['IAS', 'IA2'],
    summary:
      'Progressive and stationary waves, refraction/TIR, superposition/diffraction, pulse-echo ultrasound, DC circuits, resistivity, I-V characteristics, internal resistance, potential dividers, photoelectric effect, atomic spectra, and de Broglie duality.',
    subtopics: [
      {
        id: 'ial-u2-waves-optics-quantum',
        code: 'WPH12.1',
        title: 'Waves, Superposition, Refraction and Wave-Particle Nature of Light',
        syllabus: 'edexcel-ial',
        level: 'IAS',
        levelsCovered: ['IAS', 'IA2'],
        canonicalConcepts: [
          'progressive-waves-polarization',
          'standing-waves-harmonics',
          'single-slit-diffraction-gratings',
          'refraction-snell-tir',
          'photoelectric-effect',
          'atomic-spectra-energy-levels',
          'wave-particle-duality-de-broglie',
        ],
        equations: [
          {
            id: 'ial-eq-u2-string-grating',
            label: 'Wave speed on a string, Snell’s law and diffraction grating',
            latex: 'v = \\sqrt{\\frac{T}{\\mu}}, \\quad n_1\\sin\\theta_1 = n_2\\sin\\theta_2, \\quad n\\lambda = d\\sin\\theta',
            plainText: 'v = sqrt(T / μ); n_1 sin θ_1 = n_2 sin θ_2; nλ = d sin θ',
            siUnitsSummary: 'T in N, μ in kg m^-1, d, λ in m',
            inDataBooklet: true,
            level: 'IAS',
          },
          {
            id: 'ial-eq-u2-photoelectric-debroglie',
            label: 'Photon energy, photoelectric equation and de Broglie wavelength',
            latex: 'E = hf, \\quad hf = \\phi + \\tfrac{1}{2}mv_{\\max}^2, \\quad \\lambda = \\frac{h}{p}',
            plainText: 'E = hf; hf = φ + (1/2)mv_max^2; λ = h/p',
            siUnitsSummary: 'E, φ in J (or eV), λ in m',
            inDataBooklet: true,
            level: 'IAS',
          },
        ],
        siUnits: ['Hz', 'm', 'W m^-2', 'eV', 'J'],
        quantitativeSkills: [
          'Solve standing-wave string harmonics v = sqrt(T/μ), Snell/critical-angle TIR, diffraction gratings nλ = d sin θ, pulse-echo resolution limits, photoelectric stopping potentials, discrete line spectra, and electron diffraction de Broglie wavelengths.',
        ],
        qualitativeSkills: [
          'Contrast wave theory predictions with photoelectric observations and explain how pulse length and wavelength constrain pulse-echo ultrasound imaging.',
        ],
        visualFamilies: ['waves', 'optics-shm', 'quantum-nuclear'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ial-u2-dc-electricity',
        code: 'WPH12.2',
        title: 'Electric Current, Drift Velocity, Resistivity, I-V Curves, Dividers and EMF',
        syllabus: 'edexcel-ial',
        level: 'IAS',
        levelsCovered: ['IAS', 'IA2'],
        canonicalConcepts: [
          'charge-current-potential-difference',
          'ohms-law-iv-characteristics',
          'resistivity-ohmic-conductors',
          'kirchhoff-dc-circuits',
          'potential-divider-sensors',
          'emf-internal-resistance',
        ],
        equations: [
          {
            id: 'ial-eq-u2-electricity',
            label: 'Transport current and resistivity',
            latex: 'I = nqvA, \\quad R = \\frac{\\rho l}{A}',
            plainText: 'I = nqvA; R = ρl / A',
            siUnitsSummary: 'I in A, n in m^-3, v in m s^-1, R in Ω',
            inDataBooklet: true,
            level: 'IAS',
          },
          {
            id: 'ial-eq-u2-internal-resistance',
            label: 'Electromotive force and internal resistance',
            latex: '\\mathcal{E} = I(R + r)',
            plainText: 'E = I(R + r)',
            siUnitsSummary: 'E in V, I in A, R, r in Ω',
            inDataBooklet: false,
            level: 'IAS',
          },
        ],
        siUnits: ['A', 'C', 'V', 'Ω', 'Ω m', 'W'],
        quantitativeSkills: [
          'Apply I = nqvA, R = ρl/A, series/parallel DC rules, sensor potential dividers (NTC thermistor & LDR), and V = E - Ir graphical intercept/gradient determination.',
        ],
        qualitativeSkills: [
          'Explain charge-carrier density vs lattice-ion scattering in metals vs negative-temperature-coefficient semiconductors as temperature increases.',
        ],
        visualFamilies: ['circuits', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ial-wph13-wph16-practical-skills',
    code: 'WPH13 & WPH16 (Units 3 & 6)',
    title: 'Units 3 & 6: Practical Skills in Physics I & II (Core Practicals 1–16)',
    syllabus: 'edexcel-ial',
    levelsCovered: ['IAS', 'IA2'],
    summary:
      'SI homogeneity, apparatus choice, half-range repeat uncertainties, error propagation, graph critique, and algebraic/logarithmic linearization assessed in WPH13 (IAS) and WPH16 (IA2).',
    subtopics: [
      {
        id: 'ial-u3-u6-uncertainties-linearization',
        code: 'WPH13 / WPH16',
        title: 'Experimental Design, Uncertainties, Table/Graph Critique and Log Linearization',
        syllabus: 'edexcel-ial',
        level: 'IAS',
        levelsCovered: ['IAS', 'IA2'],
        canonicalConcepts: [
          'si-units-dimensional-analysis',
          'uncertainties-error-propagation',
          'graphical-linearization-gradients',
        ],
        equations: [
          {
            id: 'ial-eq-prac-uncertainty',
            label: 'Half-range repeat uncertainty and percentage uncertainty propagation',
            latex: '\\Delta x = \\frac{x_{\\max} - x_{\\min}}{2}, \\quad \\%U(y) = \\sum |n_i| \\%U(x_i)',
            plainText: 'Δx = (x_max - x_min) / 2; %U(y) = Σ |n_i| %U(x_i)',
            siUnitsSummary: 'Same unit as measured quantity; % dimensionless',
            inDataBooklet: false,
            level: 'IAS',
          },
        ],
        siUnits: ['m', 'kg', 's', 'A', 'K', 'V', 'Ω', 'Hz'],
        quantitativeSkills: [
          'Compute percentage uncertainties from instrument resolution and repeat half-ranges, justify micrometer vs vernier callipers vs metre rule, and linearize power/exponential laws via natural logarithms (WPH16).',
        ],
        qualitativeSkills: [
          'Identify systematic/random errors, parallax/zero-error mitigations, fiducial markers for oscillations, and flaws in inconsistent student data tables and graphs.',
        ],
        visualFamilies: ['graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ial-wph14-further-mechanics-fields-particles',
    code: 'WPH14 (Unit 4)',
    title: 'Unit 4: Further Mechanics, Fields and Particles',
    syllabus: 'edexcel-ial',
    levelsCovered: ['IA2'],
    summary:
      '2D momentum & E_k = p^2/(2m), circular motion, uniform & radial electric fields, capacitors & RC transients, magnetic forces & Faraday/Lenz induction, linac/cyclotron accelerators, and Standard Model quarks/leptons.',
    subtopics: [
      {
        id: 'ial-u4-further-mechanics-fields',
        code: 'WPH14.1',
        title: '2D Momentum, Circular Motion, Electric Fields, Capacitance and Electromagnetism',
        syllabus: 'edexcel-ial',
        level: 'IA2',
        levelsCovered: ['IA2'],
        canonicalConcepts: [
          'uniform-circular-motion',
          'electrostatic-coulomb-uniform-fields',
          'electric-potential-equipotentials',
          'capacitor-networks-energy',
          'capacitor-rc-decay',
          'magnetic-force-charges-currents',
          'electromagnetic-induction-faraday-lenz',
        ],
        equations: [
          {
            id: 'ial-eq-u4-ek-circ-cap',
            label: 'Momentum-energy relation, circular force and RC exponential decay',
            latex: 'E_{\\text{k}} = \\frac{p^2}{2m}, \\quad F = \\frac{mv^2}{r} = m\\omega^2 r, \\quad Q = Q_0 e^{-t/(RC)}',
            plainText: 'E_k = p^2 / (2m); F = mv^2 / r = mω^2 r; Q = Q_0 exp(-t / (RC))',
            siUnitsSummary: 'E_k in J, F in N, Q in C, R in Ω, C in F',
            inDataBooklet: true,
            level: 'IA2',
          },
          {
            id: 'ial-eq-u4-fields-induction',
            label: 'Coulomb field/potential, Lorentz force and Faraday flux linkage',
            latex: 'E = \\frac{Q}{4\\pi\\varepsilon_0 r^2}, \\quad F = Bqv\\sin\\theta, \\quad \\mathcal{E} = -\\frac{\\text{d}(N\\phi)}{\\text{d}t}',
            plainText: 'E = Q / (4πε_0 r^2); F = Bqv sin θ; ε = -d(NΦ)/dt',
            siUnitsSummary: 'E in V m^-1, B in T, Φ in Wb, ε in V',
            inDataBooklet: true,
            level: 'IA2',
          },
        ],
        siUnits: ['rad s^-1', 'V m^-1', 'F', 'T', 'Wb', 'V'],
        quantitativeSkills: [
          'Solve 2D glancing collisions with E_k = p^2/(2m), vertical/banked circular motion, radial/uniform electric fields, RC ln(V) vs t discharge curves, cyclotron r = p/(Bq), and Faraday flux-linkage induction.',
        ],
        qualitativeSkills: [
          'Explain how alternating drift-tube p.d. and increasing tube lengths maintain synchronisation in a linac and why relativistic mass increase limits a classical cyclotron.',
        ],
        visualFamilies: ['em-induction', 'fields', 'circuits', 'grav-astro'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ial-u4-nuclear-particle-physics',
        code: 'WPH14.2',
        title: 'Alpha Scattering, Accelerators, Detectors and Standard Model Quarks & Leptons',
        syllabus: 'edexcel-ial',
        level: 'IA2',
        levelsCovered: ['IA2'],
        canonicalConcepts: [
          'rutherford-scattering-nuclear-radius',
          'fundamental-particles-quarks-leptons',
        ],
        equations: [
          {
            id: 'ial-eq-u4-pair-production',
            label: 'Mass-energy conversion in pair production / annihilation (eV to J)',
            latex: '\\Delta E = c^2 \\Delta m',
            plainText: 'ΔE = c^2 Δm',
            siUnitsSummary: 'ΔE in J (convert MeV/GeV via 1.60 × 10^-19 J eV^-1), Δm in kg',
            inDataBooklet: true,
            level: 'IA2',
          },
        ],
        siUnits: ['eV', 'MeV', 'GeV', 'eV c^-2', 'C', 'T'],
        quantitativeSkills: [
          'Convert particle masses and kinetic energies between GeV/c^2, MeV, and SI units, deduce track curvature directions/momenta in bubble-chamber B-fields, and verify charge, baryon, and lepton number conservation.',
        ],
        qualitativeSkills: [
          'Explain why high-energy electrons must have de Broglie wavelengths comparable to ~10^-15 m to probe nucleon substructure.',
        ],
        visualFamilies: ['quantum-nuclear', 'em-induction'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ial-wph15-thermo-radiation-oscillations-cosmology',
    code: 'WPH15 (Unit 5)',
    title: 'Unit 5: Thermodynamics, Radiation, Oscillations and Cosmology',
    syllabus: 'edexcel-ial',
    levelsCovered: ['IA2'],
    summary:
      'Calorimetry, ideal gases and kinetic theory, nuclear binding energy, fission/fusion, exponential radioactive decay, SHM/damping/resonance, Newton’s gravitation, and stellar/cosmological astrophysics.',
    subtopics: [
      {
        id: 'ial-u5-thermal-kinetic-theory',
        code: 'WPH15.1',
        title: 'Specific Heat, Latent Heat, Ideal Gases and Molecular Kinetic Theory',
        syllabus: 'edexcel-ial',
        level: 'IA2',
        levelsCovered: ['IA2'],
        canonicalConcepts: ['specific-heat-latent-heat', 'ideal-gas-kinetic-theory'],
        equations: [
          {
            id: 'ial-eq-u5-thermal-gas',
            label: 'Calorimetry, ideal gas law and molecular kinetic energy',
            latex: '\\Delta E = mc\\Delta\\theta, \\quad \\Delta E = L\\Delta m, \\quad pV = NkT, \\quad \\tfrac{1}{2}m\\langle c^2 \\rangle = \\tfrac{3}{2}kT',
            plainText: 'ΔE = mcΔθ; ΔE = LΔm; pV = NkT; (1/2)m<c^2> = (3/2)kT',
            siUnitsSummary: 'ΔE in J, p in Pa, V in m^3, T in K',
            inDataBooklet: true,
            level: 'IA2',
          },
          {
            id: 'ial-eq-u5-kinetic-theory-pressure',
            label: 'Molecular kinetic theory pressure relation',
            latex: 'pV = \\tfrac{1}{3}Nm\\langle c^2 \\rangle',
            plainText: 'pV = (1/3)Nm<c^2>',
            siUnitsSummary: 'p in Pa, V in m^3, <c^2> in m^2 s^-2',
            inDataBooklet: false,
            level: 'IA2',
          },
        ],
        siUnits: ['J', 'K', 'J kg^-1 K^-1', 'J kg^-1', 'Pa'],
        quantitativeSkills: [
          'Solve multi-stage electrical/mixing calorimetry with phase changes, ideal gas pV = NkT state comparisons, and r.m.s. molecular speeds.',
        ],
        qualitativeSkills: [
          'Explain gas pressure and temperature changes microscopically using Newton’s laws and momentum transfer at container walls.',
        ],
        visualFamilies: ['thermal', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ial-u5-nuclear-decay-oscillations',
        code: 'WPH15.2',
        title: 'Nuclear Decay, Fission & Fusion, Simple Harmonic Motion and Resonance',
        syllabus: 'edexcel-ial',
        level: 'IA2',
        levelsCovered: ['IA2'],
        canonicalConcepts: [
          'radioactive-decay-half-life',
          'mass-defect-binding-energy',
          'nuclear-fission-fusion',
          'simple-harmonic-motion',
          'forced-oscillations-resonance',
        ],
        equations: [
          {
            id: 'ial-eq-u5-decay-shm',
            label: 'Exponential nuclear decay and SHM periods',
            latex: 'A = \\lambda N, \\quad N = N_0 e^{-\\lambda t}, \\quad T = 2\\pi\\sqrt{\\frac{m}{k}}, \\quad T = 2\\pi\\sqrt{\\frac{l}{g}}',
            plainText: 'A = λN; N = N_0 exp(-λt); T = 2π sqrt(m/k); T = 2π sqrt(l/g)',
            siUnitsSummary: 'A in Bq, λ in s^-1, T in s, k in N m^-1',
            inDataBooklet: true,
            level: 'IA2',
          },
        ],
        siUnits: ['Bq', 's^-1', 'u', 'MeV', 'Hz', 'rad s^-1'],
        quantitativeSkills: [
          'Compute mass defect/binding energy in u and MeV, radioactive dating/count-rate decay with background correction, and mass-spring/pendulum SHM kinematics and energy.',
        ],
        qualitativeSkills: [
          'Explain high-temperature/high-density plasma confinement conditions needed to overcome electrostatic repulsion in fusion and evaluate constructive vs destructive resonance.',
        ],
        visualFamilies: ['quantum-nuclear', 'optics-shm', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ial-u5-gravitation-astrophysics-cosmology',
        code: 'WPH15.3',
        title: 'Gravitational Fields, Stellar Radiation, HR Diagram and Cosmology',
        syllabus: 'edexcel-ial',
        level: 'IA2',
        levelsCovered: ['IA2'],
        canonicalConcepts: [
          'gravitational-force-field',
          'gravitational-potential-orbits',
          'thermal-conduction-radiation',
          'stellar-radiation-hr-diagram',
          'doppler-effect',
          'cosmology-hubble-law',
        ],
        equations: [
          {
            id: 'ial-eq-u5-grav-astro',
            label: 'Gravitation, Stefan-Boltzmann, Wien’s law and Hubble redshift',
            latex: 'V_{\\text{grav}} = -\\frac{GM}{r}, \\quad L = \\sigma A T^4, \\quad \\lambda_{\\max} T = 2.898 \\times 10^{-3}\\text{ m K}, \\quad z = \\frac{\\Delta\\lambda}{\\lambda} \\approx \\frac{v}{c}, \\quad v = H_0 d',
            plainText: 'V_grav = -GM/r; L = σAT^4; λ_max T = 2.898e-3 m K; z ≈ v/c; v = H_0 d',
            siUnitsSummary: 'V_grav in J kg^-1, L in W, T in K, d in m (or pc)',
            inDataBooklet: true,
            level: 'IA2',
          },
        ],
        siUnits: ['N kg^-1', 'J kg^-1', 'W', 'W m^-2', 'K', 'pc'],
        quantitativeSkills: [
          'Calculate orbital speeds, escape velocity, trigonometrical parallax distances, standard-candle luminosities I = L/(4πd^2), stellar radii on the HR diagram, and Hubble recession velocities/age of the universe.',
        ],
        qualitativeSkills: [
          'Trace stellar evolution across the Hertzsprung-Russell diagram and discuss dark matter (flat galactic rotation curves) and dark energy (accelerating expansion).',
        ],
        visualFamilies: ['grav-astro', 'thermal', 'waves'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
];

export const EDEXCEL_IAL_PHYSICS_SYLLABUS: SyllabusSpecificationCatalogue = {
  syllabus: 'edexcel-ial',
  title: 'Pearson Edexcel International Advanced Level Physics',
  awardingBody: 'Pearson Edexcel International Advanced Level',
  specificationCode: 'PEARSON-EDEXCEL-IAL-XPH11-YPH11',
  specificationVersion: '2018 Issue 3 (Units WPH11–WPH16)',
  levels: ['IAS', 'IA2'],
  papers: EDEXCEL_IAL_PHYSICS_PAPERS,
  conventions: EDEXCEL_IAL_PHYSICS_CONVENTIONS,
  topics: EDEXCEL_IAL_PHYSICS_TOPICS,
};
