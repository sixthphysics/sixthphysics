/**
 * Official College Board AP Physics 1: Algebra-Based Syllabus Catalogue
 * Specification: AP Physics 1 Course and Exam Description (Effective Fall 2024 / May 2025+ Exam)
 *
 * Key structural facts verified against the Fall 2024 AP Physics 1 CED & © 2025 Equations Sheet:
 * - Eight compulsory algebra-based units (Units 1–8):
 *   Unit 1 Kinematics, Unit 2 Force & Translational Dynamics, Unit 3 Work/Energy/Power,
 *   Unit 4 Linear Momentum, Unit 5 Torque & Rotational Dynamics, Unit 6 Energy & Momentum of
 *   Rotating Systems, Unit 7 Oscillations, and Unit 8 Fluids (migrated FROM AP Physics 2 into
 *   AP Physics 1 starting Fall 2024 / May 2025: density, hydrostatic pressure, buoyancy,
 *   continuity A_1 v_1 = A_2 v_2, and Bernoulli's equation P + ρgy + (1/2)ρv^2 = const).
 * - Updated May 2025+ Exam Blueprint (3 hours total):
 *   - Section I: 40 single-select 4-option MCQs (80 minutes, 50% exam score; multi-select retired).
 *   - Section II: 4 Free-Response Questions (100 minutes, 50% exam score, 40 raw points):
 *     FRQ 1 Mathematical Routines (10 pts), FRQ 2 Translation Between Representations (12 pts),
 *     FRQ 3 Experimental Design and Analysis (10 pts), FRQ 4 Qualitative/Quantitative Translation (8 pts).
 * - Conventions: Algebra-based (no calculus required); g = 9.8 m s^-2 on the Table of Information
 *   (with g = 10 m s^-2 permitted for numerical calculations/estimations on AP Scoring Guidelines).
 */

import type {
  AssessmentPaperSpec,
  SyllabusConventionsSpec,
  SyllabusSpecificationCatalogue,
  SyllabusTopicSpec,
} from '@/lib/constants/syllabi/types';

export interface AP1PhysicalConstantSpec {
  symbol: string;
  name: string;
  valueText: string;
  numericValue: number;
  siUnit: string;
  notes?: string;
}

export const AP1_EQUATIONS_SHEET_CONSTANTS: readonly AP1PhysicalConstantSpec[] = [
  {
    symbol: 'g',
    name: 'Acceleration due to gravity at Earth’s surface',
    valueText: '9.8 (10 accepted)',
    numericValue: 9.8,
    siUnit: 'm s^-2',
    notes: 'Table of Information lists 9.8 m/s^2; AP Scoring Guidelines accept g = 9.8 or 10 m/s^2 consistently.',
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
] as const;

export const AP_PHYSICS_1_PAPERS: AssessmentPaperSpec[] = [
  {
    paperId: 'ap1-section-1-mcq',
    title: 'Section I: Multiple-Choice Questions (40 Single-Select MCQs)',
    levels: ['AP1'],
    formats: ['mcq'],
    durationMinutes: 80,
    maxMarks: 40,
    weightingPercent: 50,
    calculatorAllowed: true,
    dataBookletProvided: true,
    notes:
      '40 four-option single-select multiple-choice questions across Units 1–8 (multi-select MCQs retired effective May 2025). Heavy emphasis on proportional scaling, multi-representation graphs/FBDs, and conceptual reasoning.',
  },
  {
    paperId: 'ap1-section-2-frq',
    title: 'Section II: Free-Response Questions (MR, TBR, EDA, QQT)',
    levels: ['AP1'],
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

export const AP_PHYSICS_1_CONVENTIONS: SyllabusConventionsSpec = {
  gravitationalAccelerationStandard:
    'g = 9.8 m s^-2 (printed on AP Physics 1 Equations Sheet; g = 10 m s^-2 is explicitly permitted by College Board Scoring Guidelines for numerical calculations and estimations)',
  unitFormattingStyle:
    'Standard SI units (accepting both solidus m/s^2 and negative-exponent m s^-2 notation); symbolic expressions must use ONLY the exact variable symbols specified in the prompt ("in terms of M, L, θ, and physical constants, as appropriate").',
  significantFiguresRule:
    'Algebraic/symbolic derivations dominate FRQs; numerical FRQ parts typically accept 2–4 significant figures without strict sig-fig deduction unless explicitly assessing measurement precision.',
  uncertaintyAndGraphConventions: [
    'FRQ 3 (Experimental Design and Analysis) requires selecting transformed axes that linearize raw experimental data so a physical constant is extracted from the best-fit line slope or intercept (never from a single unplotted data point).',
    'Free-body diagrams must draw force vectors originating on the object/dot with distinct labels (e.g. F_g or mg, F_N, F_f, F_T) and NEVER include force components or resultant ma vectors alongside the actual forces.',
    'Algebra-based mathematical boundary: zero differential/integral calculus or exponential RC/decay calculus required.',
  ],
  signConventions: [
    'Work done by a constant force: W = F_parallel d = Fd cos θ.',
    'Spring force: F_s = -k Δx (bulk tensile stress/strain and Young’s modulus are NOT in AP Physics 1).',
    'Universal gravitational potential energy: U_g = -G m_1 m_2 / r (zero at infinity) alongside near-Earth ΔU_g = mg Δy.',
    'Fluid mechanics (Unit 8): P = P_0 + ρgh, F_b = ρVg, A_1 v_1 = A_2 v_2, and P_1 + ρgy_1 + (1/2)ρv_1^2 = P_2 + ρgy_2 + (1/2)ρv_2^2 for ideal incompressible non-viscous flow (Stokes’ law is excluded).',
  ],
};

export const AP_PHYSICS_1_TOPICS: SyllabusTopicSpec[] = [
  {
    id: 'ap1-u1-kinematics-experimental',
    code: 'Unit 1 & SP3',
    title: 'Unit 1: Kinematics and Experimental Data Linearization',
    syllabus: 'ap1',
    levelsCovered: ['AP1'],
    summary:
      'Scalars and vectors in 1D/2D, displacement/velocity/acceleration, motion representations (x-t, v-t, a-t), projectile motion, relative reference frames, and FRQ 3 experimental linearization.',
    subtopics: [
      {
        id: 'ap1-1-kinematics-and-data-analysis',
        code: '1.1–1.5 & EDA',
        title: '1D/2D Kinematics, Motion Graphs, Projectiles and Experimental Linearization',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: [
          'si-units-dimensional-analysis',
          'uncertainties-error-propagation',
          'graphical-linearization-gradients',
          'kinematics-suvat',
          'motion-graphs',
          'projectile-motion',
        ],
        equations: [
          {
            id: 'ap1-eq-kinematics',
            label: 'Constant-acceleration kinematics (AP1 Equations Sheet)',
            latex: 'v_x = v_{x0} + a_x t, \\quad x = x_0 + v_{x0}t + \\tfrac{1}{2}a_x t^2, \\quad v_x^2 = v_{x0}^2 + 2a_x(x - x_0)',
            plainText: 'v_x = v_x0 + a_x t; x = x_0 + v_x0 t + (1/2)a_x t^2; v_x^2 = v_x0^2 + 2a_x(x - x_0)',
            siUnitsSummary: 'x in m, v in m/s, a in m/s^2, t in s',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['m', 's', 'm s^-1', 'm s^-2'],
        quantitativeSkills: [
          'Translate quantitatively among x-t, v-t, and a-t graphs using slopes and signed areas.',
          'Solve 2D projectile motion symbolically and numerically (g = 9.8 or 10 m s^-2) and linearize algebraic power relationships for FRQ 3.',
        ],
        qualitativeSkills: [
          'Design laboratory procedures using motion sensors, photogates, or metersticks and justify functional dependence in QQT prompts.',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap1-u2-dynamics-gravitation',
    code: 'Unit 2',
    title: 'Unit 2: Force and Translational Dynamics',
    syllabus: 'ap1',
    levelsCovered: ['AP1'],
    summary:
      'Systems and centre of mass, free-body diagrams, Newton’s three laws, static/kinetic friction, spring Hooke’s law, uniform circular motion, and Newton’s universal gravitation.',
    subtopics: [
      {
        id: 'ap1-2-forces-circular-gravitation',
        code: '2.1–2.9',
        title: 'Free-Body Diagrams, Friction, Springs, Circular Motion and Universal Gravitation',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: [
          'newtonian-dynamics-friction',
          'elasticity-young-modulus',
          'uniform-circular-motion',
          'gravitational-force-field',
        ],
        equations: [
          {
            id: 'ap1-eq-newton-friction-spring',
            label: 'Newton’s second law, friction and ideal spring force',
            latex: '\\vec{a}_{\\text{sys}} = \\frac{\\sum \\vec{F}}{m_{\\text{sys}}}, \\quad |\\vec{F}_f| \\le \\mu |\\vec{F}_N|, \\quad \\vec{F}_s = -k\\Delta\\vec{x}',
            plainText: 'a_sys = ΣF / m_sys; |F_f| <= μ |F_N|; F_s = -k Δx',
            siUnitsSummary: 'F in N, m in kg, k in N/m, μ dimensionless',
            inDataBooklet: true,
            level: 'AP1',
          },
          {
            id: 'ap1-eq-circular-gravitation',
            label: 'Centripetal acceleration and universal gravitational force',
            latex: 'a_c = \\frac{v^2}{r}, \\quad |\\vec{F}_g| = G\\frac{m_1 m_2}{r^2}',
            plainText: 'a_c = v^2 / r; |F_g| = G m_1 m_2 / r^2',
            siUnitsSummary: 'a_c in m/s^2, r in m, F_g in N',
            inDataBooklet: true,
            level: 'AP1',
          },
          {
            id: 'ap1-eq-circular-omega-derived',
            label: 'Angular-speed centripetal acceleration (derived from v = rω)',
            latex: 'a_c = \\omega^2 r',
            plainText: 'a_c = ω^2 r',
            siUnitsSummary: 'a_c in m/s^2, ω in rad/s, r in m',
            inDataBooklet: false,
            level: 'AP1',
          },
        ],
        siUnits: ['N', 'kg', 'm s^-2', 'N m^-1', 'N kg^-1'],
        quantitativeSkills: [
          'Analyze multi-body Atwood/incline systems, series/parallel ideal springs (Hooke’s law only), frictionless banked and vertical circular motion (CED 2.9 quantitative banked curves exclude friction), and radial gravitational fields.',
        ],
        qualitativeSkills: [
          'Draw clean unsplit force vectors on free-body diagrams and distinguish internal vs external system forces.',
        ],
        visualFamilies: ['mechanics', 'grav-astro'],
        questionFormats: ['mcq', 'structured'],
        boardNotes: 'Covers ideal spring Hooke’s law F_s = -kΔx; bulk Young’s modulus σ/ε is not assessed in AP Physics 1.',
      },
    ],
  },
  {
    id: 'ap1-u3-u4-energy-momentum',
    code: 'Units 3–4',
    title: 'Units 3 & 4: Work, Energy, Power and Linear Momentum',
    syllabus: 'ap1',
    levelsCovered: ['AP1'],
    summary:
      'Translational kinetic energy, mechanical work, gravitational (mgΔy and -Gm_1m_2/r) and spring potential energies, conservation of system energy, power, linear momentum, F-t impulse, and 1D/2D elastic/inelastic collisions.',
    subtopics: [
      {
        id: 'ap1-3-work-energy-orbits',
        code: '3.1–3.5',
        title: 'Work-Energy Theorem, System Potential Energy, Orbits and Power',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: ['work-energy-power', 'gravitational-potential-orbits'],
        equations: [
          {
            id: 'ap1-eq-energy-work',
            label: 'Kinetic, spring, near-Earth and universal gravitational potential energy',
            latex: 'K = \\tfrac{1}{2}mv^2, \\quad W = Fd\\cos\\theta, \\quad U_s = \\tfrac{1}{2}k(\\Delta x)^2, \\quad \\Delta U_g = mg\\Delta y, \\quad U_g = -G\\frac{m_1 m_2}{r}',
            plainText: 'K = (1/2)mv^2; W = Fd cos θ; U_s = (1/2)k(Δx)^2; ΔU_g = mgΔy; U_g = -Gm_1m_2/r',
            siUnitsSummary: 'K, W, U in J',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['J', 'W', 'N', 'm'],
        quantitativeSkills: [
          'Construct energy bar charts depending on open vs closed system boundaries (object-only vs object-Earth-spring system), calculate escape/orbital energies, and compute P = Fv cos θ.',
        ],
        qualitativeSkills: [
          'Explain why a single object without Earth in the system has zero gravitational potential energy (gravity does external work instead).',
        ],
        visualFamilies: ['mechanics', 'grav-astro', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ap1-4-linear-momentum',
        code: '4.1–4.4',
        title: 'Linear Momentum, Impulse-Momentum Theorem and 1D/2D Collisions',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: ['linear-momentum-impulse'],
        equations: [
          {
            id: 'ap1-eq-impulse-momentum',
            label: 'Linear momentum and impulse',
            latex: '\\vec{p} = m\\vec{v}, \\quad \\vec{J} = \\vec{F}_{\\text{avg}}\\Delta t = \\Delta\\vec{p}',
            plainText: 'p = mv; J = F_avg Δt = Δp',
            siUnitsSummary: 'p in kg m/s, J in N s',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['kg m s^-1', 'N s'],
        quantitativeSkills: [
          'Determine impulse from F-t graph areas, solve 1D/2D collisions and ballistic pendulums, and track constant centre-of-mass velocity when ΣF_ext = 0.',
        ],
        qualitativeSkills: [
          'Contrast momentum conservation vs kinetic energy conservation across elastic, inelastic, and perfectly inelastic collisions.',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap1-u5-u6-rotation',
    code: 'Units 5–6',
    title: 'Units 5 & 6: Torque, Rotational Dynamics, Rotational Energy and Angular Momentum',
    syllabus: 'ap1',
    levelsCovered: ['AP1'],
    summary:
      'Rotational kinematics, torque, rotational inertia & parallel-axis theorem, rotational equilibrium, Newton’s second law in rotational form, rotational kinetic energy, rolling without slipping, and angular momentum/impulse.',
    subtopics: [
      {
        id: 'ap1-5-6-torque-rotational-dynamics',
        code: '5.1–6.6',
        title: 'Torque, Rotational Equilibrium, Rolling Motion and Angular Momentum',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: [
          'vectors-equilibrium-moments',
          'rigid-body-rotational-dynamics',
        ],
        equations: [
          {
            id: 'ap1-eq-torque-rotational-n2l',
            label: 'Torque, rotational Newton’s second law and parallel-axis theorem',
            latex: '\\tau = rF\\sin\\theta, \\quad \\alpha_{\\text{sys}} = \\frac{\\sum\\tau}{I_{\\text{sys}}}, \\quad I\' = I_{\\text{cm}} + Md^2',
            plainText: 'τ = rF sin θ; α_sys = Στ / I_sys; I\' = I_cm + Md^2',
            siUnitsSummary: 'τ in N m, I in kg m^2, α in rad/s^2',
            inDataBooklet: true,
            level: 'AP1',
          },
          {
            id: 'ap1-eq-rotational-ke-angmom',
            label: 'Rotational kinetic energy and angular momentum/impulse',
            latex: 'K = \\tfrac{1}{2}I\\omega^2, \\quad L = I\\omega = rmv\\sin\\theta, \\quad \\Delta L = \\tau\\Delta t',
            plainText: 'K = (1/2)Iω^2; L = Iω = rmv sin θ; ΔL = τΔt',
            siUnitsSummary: 'K in J, L in kg m^2/s, ω in rad/s',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['rad', 'rad s^-1', 'rad s^-2', 'N m', 'kg m^2', 'kg m^2 s^-1'],
        quantitativeSkills: [
          'Solve static beam torque equilibrium, pulley-with-rotational-inertia systems, rolling-down-incline energy partitioning (mgΔh = ½mv^2 + ½Iω^2), and point-mass-striking-pivoted-rod angular momentum collisions.',
        ],
        qualitativeSkills: [
          'Explain why static friction does zero net work during rolling without slipping on an incline yet provides the torque needed for angular acceleration (and why spheres beat hoops down a rough ramp, whereas both tie on a frictionless ramp!).',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
    ],
  },
  {
    id: 'ap1-u7-u8-oscillations-fluids',
    code: 'Units 7–8',
    title: 'Units 7 & 8: Oscillations (SHM) and Fluids (Fall 2024 CED Addition)',
    syllabus: 'ap1',
    levelsCovered: ['AP1'],
    summary:
      'Simple harmonic motion of mass-spring and simple-pendulum oscillators (Unit 7), plus fluid density, hydrostatic pressure, Archimedes buoyancy, volume-flow continuity, and Bernoulli’s equation (Unit 8).',
    subtopics: [
      {
        id: 'ap1-7-oscillations-shm',
        code: '7.1–7.4',
        title: 'Simple Harmonic Motion: Period, Kinematics and Energy',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: ['simple-harmonic-motion'],
        equations: [
          {
            id: 'ap1-eq-shm-periods',
            label: 'Mass-spring and simple-pendulum periods and SHM position',
            latex: 'T_s = 2\\pi\\sqrt{\\frac{m}{k}}, \\quad T_p = 2\\pi\\sqrt{\\frac{\\ell}{g}}, \\quad x(t) = A\\cos(2\\pi ft)',
            plainText: 'T_s = 2π sqrt(m/k); T_p = 2π sqrt(l/g); x(t) = A cos(2πft)',
            siUnitsSummary: 'T in s, A, l in m, k in N/m',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['s', 'Hz', 'm', 'N m^-1', 'J'],
        quantitativeSkills: [
          'Calculate SHM periods, frequencies, maximum speeds/accelerations, and kinetic-potential energy exchanges for horizontal/vertical springs and small-angle pendulums.',
        ],
        qualitativeSkills: [
          'Explain why mass-spring period is independent of g and amplitude while simple-pendulum period is independent of bob mass.',
        ],
        visualFamilies: ['optics-shm', 'graphs'],
        questionFormats: ['mcq', 'structured'],
      },
      {
        id: 'ap1-8-fluids',
        code: '8.1–8.4',
        title: 'Unit 8 Fluids: Hydrostatic Pressure, Buoyancy, Continuity and Bernoulli’s Equation',
        syllabus: 'ap1',
        level: 'AP1',
        levelsCovered: ['AP1'],
        canonicalConcepts: ['fluid-drag-buoyancy'],
        equations: [
          {
            id: 'ap1-eq-fluids-hydrostatics',
            label: 'Hydrostatic absolute pressure and Archimedes buoyant force',
            latex: 'P = P_0 + \\rho gh, \\quad F_b = \\rho Vg',
            plainText: 'P = P_0 + ρgh; F_b = ρVg',
            siUnitsSummary: 'P in Pa, ρ in kg/m^3, V in m^3, F_b in N',
            inDataBooklet: true,
            level: 'AP1',
          },
          {
            id: 'ap1-eq-fluids-bernoulli',
            label: 'Continuity equation and Bernoulli’s equation for ideal fluid flow',
            latex: 'A_1 v_1 = A_2 v_2, \\quad P_1 + \\rho gy_1 + \\tfrac{1}{2}\\rho v_1^2 = P_2 + \\rho gy_2 + \\tfrac{1}{2}\\rho v_2^2',
            plainText: 'A_1 v_1 = A_2 v_2; P_1 + ρgy_1 + (1/2)ρv_1^2 = P_2 + ρgy_2 + (1/2)ρv_2^2',
            siUnitsSummary: 'A in m^2, v in m/s, P in Pa, y in m',
            inDataBooklet: true,
            level: 'AP1',
          },
        ],
        siUnits: ['kg m^-3', 'Pa', 'N', 'm^3 s^-1'],
        quantitativeSkills: [
          'Solve submerged/floating Archimedes buoyancy FBDs, hydrostatic gauge/absolute pressure, pipe-constriction continuity & Venturi pressure drops, and Torricelli open-tank efflux speed v = sqrt(2gh).',
        ],
        qualitativeSkills: [
          'Connect continuity to conservation of mass and Bernoulli’s equation to conservation of mechanical energy density in incompressible laminar flow.',
        ],
        visualFamilies: ['mechanics', 'graphs'],
        questionFormats: ['mcq', 'structured'],
        boardNotes: 'Migrated from AP Physics 2 into AP Physics 1 effective Fall 2024 CED.',
      },
    ],
  },
];

export const AP_PHYSICS_1_SYLLABUS: SyllabusSpecificationCatalogue = {
  syllabus: 'ap1',
  title: 'AP Physics 1: Algebra-Based (Fall 2024 CED)',
  awardingBody: 'College Board Advanced Placement',
  specificationCode: 'CB-AP-PHYSICS-1-2024',
  specificationVersion: 'Effective Fall 2024 (Units 1–8 incl. Fluids)',
  levels: ['AP1'],
  papers: AP_PHYSICS_1_PAPERS,
  conventions: AP_PHYSICS_1_CONVENTIONS,
  topics: AP_PHYSICS_1_TOPICS,
};
