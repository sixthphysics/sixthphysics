import {
  getCrosswalkEntry,
  getSubtopicById,
  getSyllabusCatalogue,
  getTopicById,
  SYLLABUS_IDS,
  SyllabusId,
  SyllabusLevel,
} from "@/lib/constants/syllabi";
import {
  SyllabusAlignmentCheckInput,
  SyllabusAlignmentCheckResult,
  SyllabusAlignmentIssue,
} from "@/lib/benchmark/types";

const RETIRED_IB_2016_CONCEPTS = new Set<string>([
  "capacitor-networks-energy",
  "capacitor-rc-decay",
  "thin-lenses-geometric-optics",
  "fundamental-particles-quarks-leptons",
  "cosmology-hubble-law",
]);

const RETIRED_IB_2016_SPEC_KINDS = new Set<string>([
  "parallel-plate-capacitor",
  "capacitor-network",
  "capacitor-series-parallel",
  "rc-charging",
  "rc-discharging",
  "rc-transient",
  "thin-lens",
  "converging-lens",
  "diverging-lens",
  "lens-ray-diagram",
  "optical-fiber",
  "malus-polarization",
  "transformer",
  "cosmological-redshift",
  "quark-decay",
  "feynman-diagram",
]);

const RETIRED_IB_2016_SPEC_KEYS = new Set<string>([
  "capacitanceF",
  "capacitanceUf",
  "capacitanceMf",
  "c1Uf",
  "c2Uf",
  "c3Uf",
  "focalLengthM",
  "focalLengthCm",
  "focalLengthMm",
  "objectDistanceCm",
  "imageDistanceCm",
  "hubbleConstantKmSMpc",
  "hubbleConstantSI",
  "hubbleTimeGyr",
  "redshiftZ",
  "scaleFactorRatio",
  "analyzerAngleDegrees",
  "incidentPolarization",
  "primaryTurns",
  "secondaryTurns",
  "primaryVoltageRmsV",
  "secondaryVoltageRmsV",
  "youngModulusPa",
  "youngModulusGPa",
  "tensileStressPa",
  "tensileStrain",
  "nCore",
  "nCladding",
  "numericalAperture",
  "acceptanceAngleDeg",
  "modalDispersionDelayS",
]);

const RETIRED_IB_2016_PROSE_PATTERNS: ReadonlyArray<{
  pattern: RegExp;
  label: string;
}> = [
  {
    pattern:
      /(?<![A-Za-z0-9_])[+-]?(?:\d+\.?\d*|\.\d+)\s*(?:[μunpm]?F\b|farads?\b)/,
    label: "quantitative capacitance in farads (retired IB 2016 Topic 11.3)",
  },
  {
    pattern:
      /\b(?:capacitors?|capacitance|RC\s+(?:circuit|time\s+constant|decay|charging|discharging))\b/i,
    label: "capacitors / RC circuits (retired IB 2016 Topic 11.3)",
  },
  {
    pattern:
      /\b(?:polari[sz]ation|polari[sz]ed|polari[sz]er|unpolari[sz]ed|malus'?s?\s+law|brewster'?s?\s+angle)\b|\bI\s*=\s*I_?0\s*\\?cos\^?2/i,
    label: "polarization / Malus's law (retired IB 2016 Topic 4.3)",
  },
  {
    pattern:
      /\b(?:rayleigh\s+criterion|resolvance)\b|1\.22\s*(?:\\?lambda|λ)\s*(?:\/|\\over)\s*[bDd]\b/i,
    label: "Rayleigh criterion 1.22 λ/b / resolvance (retired IB 2016 Topic 9.4)",
  },
  {
    pattern: /\b(?:thin[- ]film|soap[- ]film)\s+interference\b/i,
    label: "thin-film interference (retired IB 2016 Topic 9.3)",
  },
  {
    pattern:
      /\b(?:heisenberg|uncertainty\s+principle)\b|(?:Δ|Delta|\\Delta)\s*[xE]\s*(?:Δ|Delta|\\Delta)\s*[pt]\s*(?:>=|≥|\\ge|\\geq)|\bh\s*\/\s*\(?4\s*(?:π|pi|\\pi)\)?/i,
    label: "Heisenberg uncertainty h/(4π) (retired IB 2016 Topic 12.1)",
  },
  {
    pattern:
      /\b(?:hubble'?s?\s+(?:law|constant|time|parameter)|cosmological\s+(?:redshift|principle|constant)|cosmic\s+microwave\s+background|\bCMB\b|cepheid\s+variables?|jeans\s+(?:mass|criterion|instability)|friedmann|scale\s+factor\s+of\s+the\s+universe)\b|\bv\s*=\s*H_?0\s*d\b/i,
    label:
      "Hubble law / cosmology / Cepheids / Jeans mass (retired IB 2016 Option D; not in IB 2025 E.5)",
  },
  {
    pattern:
      /\b(?:transformers?|(?:half-wave|full-wave|bridge)\s+rectifi(?:er|cation)|diode\s+bridge|(?:root[- ]mean[- ]square|r\.?m\.?s\.?)\s+(?:voltage|current|emf|potential\s+difference|power)|(?:V|I)_?rms)\b/i,
    label: "transformers / AC RMS / rectification (retired IB 2016 Topic 11.2)",
  },
  {
    pattern:
      /\b(?:weak\s+(?:nuclear\s+)?(?:force|interaction)|quarks?|antiquarks?|hadrons?|baryons?|mesons?|gluons?|strangeness|baryon\s+number|lepton\s+number|feynman\s+diagrams?|exchange\s+particles?)\b/i,
    label:
      "weak nuclear force / quarks / hadrons / Feynman diagrams (retired IB 2016 Topic 7.3; excluded in 2025 E.3)",
  },
  {
    pattern:
      /\b(?:young'?s?\s+modulus|tensile\s+stress|tensile\s+strain|ultimate\s+tensile\s+strength|breaking\s+stress|stress[- ]strain\s+(?:graph|curve))\b/i,
    label: "Young's modulus / bulk stress-strain (absent from IB Physics 2025)",
  },
  {
    pattern: /\bbanked\s+(?:curve|road|track|turn|surface|corner|highway|bend)s?\b/i,
    label: "quantitative banked curves (excluded in IB Physics 2025 A.2, p. 35)",
  },
  {
    pattern: /\b1\s*\/\s*f\s*=\s*1\s*\/\s*[uvd]/i,
    label: "thin-lens equation 1/f = 1/u + 1/v (retired IB 2016 Option C)",
  },
  {
    pattern:
      /\b(?:converging|diverging|biconvex|biconcave|thin)\s+lens(?:es)?\b|\b(?:concave|convex|spherical)\s+mirrors?\b/i,
    label: "thin-lens / spherical-mirror geometric optics (retired IB 2016 Option C)",
  },
  {
    pattern:
      /\b(?:optical\s+fib(?:re|er)s?|step[- ]index\s+fib(?:re|er)s?|graded[- ]index\s+fib(?:re|er)s?|modal\s+dispersion|waveguide\s+dispersion|numerical\s+aperture|acceptance\s+angle)\b/i,
    label: "optical fibres / modal dispersion / acceptance angle (retired IB 2016 Option C)",
  },
  {
    pattern: /\bend\s+corrections?\b/i,
    label: "open-pipe end corrections (excluded in IB Physics 2025 C.4, p. 49)",
  },
  {
    pattern: /\bovertones?\b/i,
    label:
      'standing-wave "overtone" terminology (banned in IB Physics 2025 C.4, p. 49 — use "nth harmonic")',
  },
  {
    pattern:
      /\bfundamental\s+(?:frequency|frequencies|mode|modes|harmonic|harmonics|wavelength|wavelengths|vibration|vibrations|tone|tones|note|notes|resonance|standing\s+wave|stationary\s+wave)\b|\b(?:standing\s+wave|stationary\s+wave|pipe|string|harmonic|antinode|node)[^.?!\n]{0,80}\bfundamental\b(?!\s+(?:forces?|particles?|constants?|units?|si\s+units?|charge|laws?|principles?|quantities|quantity|interactions?|properties|property|nature|understanding|concepts?))\b/i,
    label:
      'standing-wave "fundamental" terminology (banned in IB Physics 2025 C.4, p. 49 — use "first harmonic")',
  },
  {
    pattern: /\bpaper\s*3\s+option\s+[a-e]\b/i,
    label: "legacy IB Paper 3 Option reference (eliminated in IB 2025)",
  },
];

const SHM_SPEC_KINDS = new Set<string>([
  "mass-spring-shm",
  "simple-pendulum-shm",
  "kinematic-shm",
]);

const IB_HL_ONLY_SPEC_KEYS = new Set<string>([
  // A.4 Rigid body mechanics (HL only)
  "momentOfInertiaKgM2",
  "angularImpulseNs",
  // A.5 Galilean & special relativity (HL only)
  "lorentzFactor",
  "properTimeS",
  "properLengthM",
  // B.4 Thermodynamics (HL only)
  "entropyChangeJK",
  "carnotEfficiency",
  // C.1 Simple harmonic motion (AHL: phase angle φ & quantitative energy)
  "phaseAngleRad",
  "shmPhaseAngleRad",
  "phiRad",
  "phi",
  "shmTotalEnergyJ",
  "shmPotentialEnergyJ",
  // C.3 Wave phenomena (AHL: single-slit diffraction & diffraction gratings)
  "slitWidthM",
  "linesPerMm",
  "linesPerMeter",
  "slitSpacingM",
  "gratingSpacingM",
  "firstMinimumAngleRad",
  // C.5 Doppler effect (AHL: moving source / observer sound equations)
  "sourceSpeedMs",
  "observerSpeedMs",
  "sourceMotion",
  "observerMotion",
  // D.1 Gravitational fields (AHL: V_g, escape speed, orbital speed/energy)
  "gravitationalPotentialJkg",
  "Vg",
  "v_g",
  "escapeSpeedMs",
  "v_esc",
  "orbitalSpeedMs",
  "v_orb",
  "targetOrbitRadiusM",
  // D.2 Electric & magnetic fields (AHL: V_e & equipotentials)
  "electricPotentialV",
  "Ve",
  "v_e",
  "equipotentialSpacingM",
  // D.4 Induction (HL only)
  "fluxLinkageWb",
  "inducedEmfV",
  // E.1 Structure of the atom (AHL: Bohr quantization, Fermi nuclear radius R_0, closest approach)
  // Note: `maxPrincipalN` is NOT listed here because it is a diagram/level-count parameter
  // (valid on IB SL when `atomModel === "custom"`); Bohr `atomModel === "bohr-hydrogen"` is
  // explicitly guarded as IB HL-only below.
  "bohrPrincipalN",
  "bohrN",
  "bohrGroundStateEv",
  "bohrOrbitRadiusM",
  "angularMomentumJs",
  "fermiRadiusConstantM",
  "r0M",
  "r0Fm",
  "R_0",
  "closestApproachM",
  "closestApproachFm",
  "nuclearRadiusM",
  "nuclearRadiusFm",
  // E.2 Quantum physics (HL only: photoelectric, de Broglie, Compton)
  "comptonShiftM",
  "comptonShiftPm",
  "comptonAngleDeg",
  "comptonAngleRad",
  "comptonScatterAngleDeg",
  "workFunctionEv",
  "workFunctionJ",
  "stoppingPotentialV",
  "deBroglieWavelengthM",
  "deBroglieWavelengthNm",
  // E.3 Radioactive decay (AHL: exponential decay constant)
  "decayConstantPerS",
  "decayConstant",
]);

/**
 * Deterministic canonical `conceptId -> allowed scenarioSpec.kind[]` routing guard.
 * Covers all 56 core `SYLLABUS_CROSSWALK` concepts plus all v3 specialist concepts
 * verified across the 9,762-item live bank, `val.jsonl`, `test.jsonl`, and all 253
 * registered scenario kinds while rejecting off-concept substitutions (e.g.,
 * `capacitor-rc-decay -> motional-emf-rails`, `work-energy-power -> suvat-motion`,
 * `radioactive-decay-half-life -> al-cg-iterative-rate-modelling`,
 * `electric-potential-equipotentials -> two-charge-field-graph / charge-field`,
 * `uncertainties-error-propagation -> hydrostatic-pressure-base-force`).
 */
const CONCEPT_ALLOWED_SCENARIO_KINDS_RAW: Readonly<
  Record<string, readonly string[]>
> = {
  // --- 56 Canonical Crosswalk Concepts ---
  "si-units-dimensional-analysis": [
    "al-as-si-base-fermi-estimation",
    "al-cg-units-repeatability-rp-polish",
    "conceptual-classification",
    "uncertainty-power-product",
  ],
  "uncertainties-error-propagation": [
    "al-cg-units-repeatability-rp-polish",
    "al-prac-instruments-cro",
    "al-prac-worst-fit-error-bars",
    "ap-eda-qqt-linearization",
    "caie-p3-p5-uncertainty-validity",
    "conceptual-classification",
    "false-origin-gradient-experiment",
    "ib-tools-paper1b-experiment-suite",
    "piecewise-linear-graph",
    "uncertainty-power-product",
  ],
  "graphical-linearization-gradients": [
    "al-prac-log-linearization",
    "al-prac-worst-fit-error-bars",
    "ap-eda-qqt-linearization",
    "caie-p3-p5-uncertainty-validity",
    "false-origin-gradient-experiment",
    "ib-tools-paper1b-experiment-suite",
    "piecewise-linear-graph",
    "rc-ln-linearization",
  ],
  "vectors-equilibrium-moments": [
    "beam-single-pivot-moments",
    "beam-two-support-overhang",
    "conceptual-classification",
    "hinged-rod-angled-wire",
    "power-efficiency",
    "suvat-motion",
    "synoptic-density-statics-energy-10m",
    "truck",
    "two-wire-suspended-bar",
  ],
  "kinematics-suvat": [
    "al-prac-rp3-freefall-g",
    "al-xb-stopping-distance-springs",
    "ib-a1-elevated-projectile-drag",
    "lift-acceleration",
    "projectile-flight",
    "projectile-kinematics",
    "rover-distance",
    "shuttle-motion",
    "suvat-motion",
  ],
  "motion-graphs": [
    "al-cg-curved-tangent-quadratic-recoil",
    "lift-acceleration",
    "piecewise-linear-graph",
    "rover-distance",
    "shuttle-motion",
  ],
  "projectile-motion": [
    "ib-a1-elevated-projectile-drag",
    "projectile-flight",
    "projectile-kinematics",
  ],
  "newtonian-dynamics-friction": [
    "al-as-terminal-velocity-n3l-impulse",
    "al-xb-stopping-distance-springs",
    "conceptual-classification",
    "ib-a2-fbd-buoyancy-stokes-var",
    "incline-friction",
    "ramp-resistance",
    "short-ramp",
    "truck",
  ],
  "fluid-drag-buoyancy": [
    "al-as-terminal-velocity-n3l-impulse",
    "al-xb-stokes-viscosity-flow",
    "alloy-composite-density",
    "ap1-fluids-bernoulli-continuity",
    "conceptual-classification",
    "hydrostatic-pressure-base-force",
    "hydrostatic-tank-brownian",
    "ib-a1-elevated-projectile-drag",
    "ib-a2-fbd-buoyancy-stokes-var",
    "uncertainty-power-product",
  ],
  "linear-momentum-impulse": [
    "al-as-terminal-velocity-n3l-impulse",
    "al-cg-curved-tangent-quadratic-recoil",
    "al-xb-2d-momentum-p2-over-2m",
    "cart-collision",
    "collision-loss",
    "conceptual-classification",
    "elastic-rope",
    "glider-momentum",
    "momentum-impulse",
    "pendulum-collision",
    "pendulum-loss",
    "piecewise-linear-graph",
  ],
  "work-energy-power": [
    "cart-work",
    "conceptual-classification",
    "elastic-rope",
    "ib-a3-sankey-fuel-energy-balance",
    "pendulum-collision",
    "pendulum-loss",
    "piecewise-linear-graph",
    "power-efficiency",
    "ramp-heating",
    "synoptic-density-statics-energy-10m",
  ],
  "elasticity-young-modulus": [
    "al-as-stress-strain-materials",
    "al-prac-rp4-young-modulus",
    "al-xb-stopping-distance-springs",
    "conceptual-classification",
    "elastic-rope",
    "piecewise-linear-graph",
    "uncertainty-power-product",
  ],
  "rigid-body-rotational-dynamics": [
    "al-og-eng-nonuniform-angular-graphs",
    "al-opt-eng-angular-momentum-impulse",
    "al-opt-eng-flywheel-kers",
    "al-opt-eng-moment-inertia-suvat",
    "ib-a4-rolling-rotational-dynamics",
  ],
  "uniform-circular-motion": [
    "banked-curve",
    "circle-bottom",
    "circle-limit",
    "conceptual-classification",
    "conical-pendulum",
    "flat-curve",
    "pendulum-collision",
    "vertical-circle",
  ],
  "gravitational-force-field": [
    "al-a2-grav-vs-electric-fields",
    "al-cg-radial-field-potential-graphs",
    "circular-orbit-energy",
    "equipotential-gradient",
    "ib-d1-kepler-drag-launch-energetics",
    "planetary-field-potential",
    "two-body-gravitational-potential",
    "two-body-null-point",
    "zero-field-mass-ratio",
  ],
  "gravitational-potential-orbits": [
    "al-a2-grav-vs-electric-fields",
    "al-a2-satellite-orbits-comparison",
    "al-cg-radial-field-potential-graphs",
    "al-opt-astro-exoplanets-blackholes",
    "al-xb-kepler-xray-mechanisms",
    "circular-orbit-energy",
    "equipotential-gradient",
    "ib-d1-kepler-drag-launch-energetics",
    "planetary-field-potential",
    "two-body-gravitational-potential",
    "two-body-null-point",
    "zero-field-mass-ratio",
  ],
  "stellar-radiation-hr-diagram": [
    "al-og-astro-hr-blackbody-aqa",
    "al-og-astro-spectral-balmer",
    "al-opt-astro-magnitude-supernovae",
    "hr-diagram",
    "ib-e5-hr-instability-stellar-evolution",
    "stellar-parallax",
    "stellar-radiation",
  ],
  "cosmology-hubble-law": [
    "al-og-astro-bigbang-cmbr-binaries",
    "al-opt-astro-magnitude-supernovae",
    "al-xb-kepler-xray-mechanisms",
    "cosmological-redshift",
  ],
  "specific-heat-latent-heat": [
    "al-a2-continuous-flow-calorimetry",
    "calorimetry-mixing",
    "conceptual-classification",
    "phase-change-curve",
    "power-efficiency",
    "thermal-phase-cooling-gas-10m",
  ],
  "thermal-conduction-radiation": [
    "ib-b1-thermal-conduction-convection",
    "thermal-radiation",
  ],
  "greenhouse-albedo-energy-balance": [
    "ib-b2-greenhouse-albedo-balance",
    "thermal-radiation",
  ],
  "ideal-gas-kinetic-theory": [
    "al-a2-kinetic-theory-assumptions-lor",
    "al-prac-rp8-boyle-charles",
    "conceptual-classification",
    "kinetic-theory",
    "thermodynamic-process",
  ],
  "ideal-gas-pv-cycles": [
    "al-opt-eng-first-law-adiabatic",
    "al-prac-rp8-boyle-charles",
    "carnot-cycle",
    "thermodynamic-process",
  ],
  "thermodynamics-entropy-engines": [
    "al-opt-eng-carnot-cop-heatpump",
    "al-opt-eng-first-law-adiabatic",
    "al-opt-eng-otto-diesel-engines",
    "carnot-cycle",
    "ib-b4-entropy-microstates-second-law",
    "thermodynamic-process",
  ],
  "charge-current-potential-difference": [
    "battery-energy",
    "branch-heater",
    "bypass-equivalent",
    "charge-electron-count",
    "conceptual-classification",
    "dc-series-parallel",
    "drift-velocity-conduction",
    "lamp-failure",
    "resistance-order",
    "resistor-network",
    "sensor-current",
    "switched-power",
  ],
  "ohms-law-iv-characteristics": [
    "al-as-nonohmic-iv-microscopic",
    "component-iv-curve",
    "conceptual-classification",
    "ib-b5-cells-solar-nonohmic",
    "piecewise-linear-graph",
    "series-components",
    "symbolic-resistor-ladder",
  ],
  "resistivity-ohmic-conductors": [
    "al-as-superconductivity-tc",
    "al-prac-rp5-rp6-resistivity-emf",
    "branch-heater",
    "bypass-equivalent",
    "component-iv-curve",
    "conceptual-classification",
    "cuboid-remelt-resistivity",
    "dc-series-parallel",
    "lamp-failure",
    "piecewise-linear-graph",
    "resistance-order",
    "resistor-network",
    "sensor-current",
    "switched-power",
    "uncertainty-power-product",
  ],
  "kirchhoff-dc-circuits": [
    "al-opt-elec-adc-pcm-comms",
    "al-opt-elec-combinational-logic",
    "al-opt-elec-discrete-semiconductors",
    "al-opt-elec-lc-resonance-filters",
    "al-opt-elec-opamp-inverting-noninv",
    "al-opt-elec-opamp-summing-diff",
    "al-opt-elec-sequential-counters",
    "battery-energy",
    "branch-heater",
    "bypass-equivalent",
    "conceptual-classification",
    "dc-series-parallel",
    "ib-b5-cells-solar-nonohmic",
    "lamp-failure",
    "ldr-divider",
    "light-alarm",
    "multi-loop-kirchhoff-cells",
    "resistance-order",
    "resistor-network",
    "sensor-current",
    "series-components",
    "switched-power",
    "symbolic-resistor-ladder",
    "thermistor-divider",
    "two-load-battery-bulb",
  ],
  "potential-divider-sensors": [
    "conceptual-classification",
    "dc-series-parallel",
    "ib-b5-cells-solar-nonohmic",
    "ldr-divider",
    "light-alarm",
    "thermistor-divider",
  ],
  "emf-internal-resistance": [
    "al-prac-rp5-rp6-resistivity-emf",
    "battery-energy",
    "conceptual-classification",
    "dc-series-parallel",
    "ib-b5-cells-solar-nonohmic",
    "internal-resistance",
    "internal-resistance-experiment",
    "multi-loop-kirchhoff-cells",
    "piecewise-linear-graph",
    "two-load-battery-bulb",
  ],
  "capacitor-networks-energy": [
    "al-a2-capacitor-polar-dielectric",
    "al-xb-spherical-capacitor",
    "capacitor-breakdown-rating",
    "capacitor-network",
    "capacitor-qv-area",
    "conceptual-classification",
    "parallel-plate-capacitor",
  ],
  "capacitor-rc-decay": [
    "al-opt-elec-timing-astable-555",
    "al-prac-rp9-capacitor-rc-log",
    "capacitor-network",
    "conceptual-classification",
    "rc-ln-linearization",
    "rc-transient",
    "switched-rc-multistage",
  ],
  "electrostatic-coulomb-uniform-fields": [
    "al-a2-grav-vs-electric-fields",
    "al-cg-radial-field-potential-graphs",
    "al-opt-tp-millikan-oildrop",
    "charge-field",
    "collinear-charges",
    "electric-deflection",
    "electric-superposition",
    "field-line-choice",
    "ib-d2-magnetic-fields-electrostatics",
    "negative-probe",
    "null-potential",
    "parallel-plates-particle",
    "piecewise-linear-graph",
    "two-charge-field-graph",
    "zero-field-mass-ratio",
    "zero-field-stability",
  ],
  "electric-potential-equipotentials": [
    "al-a2-grav-vs-electric-fields",
    "al-cg-radial-field-potential-graphs",
    "collinear-charges",
    "equipotential-gradient",
    "field-work",
    "guided-bead",
    "ib-d2-magnetic-fields-electrostatics",
    "negative-probe",
    "nuclear-potential",
    "null-potential",
    "parallel-plates-particle",
  ],
  "magnetic-force-charges-currents": [
    "al-cg-cyclotron-cro-mains",
    "al-opt-tp-thomson-em",
    "al-prac-rp10-mag-force-balance",
    "al-xb-linac-bubble-chamber",
    "bainbridge-mass-spectrometer",
    "ib-d3-wire-force-parallel-wires",
    "magnetic-cyclotron",
    "velocity-selector",
  ],
  "electromagnetic-induction-faraday-lenz": [
    "ac-generator",
    "al-a2-lenz-law-energy-conservation",
    "al-prac-rp11-search-coil-hall",
    "conceptual-classification",
    "flux-faraday",
    "ib-d4-induction-coil-entry-freq-self",
    "motional-emf-rails",
  ],
  "ac-generators-transformers": [
    "ac-generator",
    "al-a2-oscilloscope-ac-rms",
    "al-a2-transformer-losses-design",
    "transformer",
  ],
  "simple-harmonic-motion": [
    "al-cg-shm-time-domain-graphs",
    "al-prac-rp7-shm-pendulum-spring",
    "conceptual-classification",
    "ib-c1-shm-phase-angle-graphs",
    "kinematic-shm",
    "mass-spring-shm",
    "simple-pendulum-shm",
  ],
  "forced-oscillations-resonance": [
    "al-a2-damped-oscillation-decay",
    "al-a2-damping-resonance-curves",
    "ib-c4-boundary-pipes-resonance-apps",
  ],
  "refraction-snell-tir": [
    "al-as-optical-fibre-dispersion",
    "multi-layer-slab",
    "optical-fiber",
    "planar-refraction",
  ],
  "thin-lenses-geometric-optics": [
    "al-opt-astro-telescope-optics",
    "al-opt-med-eye-defects",
    "thin-lens",
  ],
  "progressive-waves-polarization": [
    "al-as-polarisation-stationary-waves",
    "al-opt-med-retina-ear-db",
    "al-opt-med-ultrasound-ascan",
    "al-opt-tp-light-hertz-maxwell",
    "ib-c2-wave-model-em-sound",
    "malus-polarization",
    "progressive-wave",
  ],
  "double-slit-interference": [
    "al-cg-white-light-interference-grating",
    "al-prac-rp2-slits-grating",
    "double-slit",
    "ib-c3-wavefronts-diffraction-multislit",
  ],
  "single-slit-diffraction-gratings": [
    "al-as-white-light-diffraction",
    "al-cg-white-light-interference-grating",
    "al-opt-astro-resolution-ccd",
    "al-prac-rp2-slits-grating",
    "diffraction-grating",
    "ib-c3-wavefronts-diffraction-multislit",
    "single-slit",
  ],
  "standing-waves-harmonics": [
    "al-as-polarisation-stationary-waves",
    "al-cg-stationary-wave-superposition",
    "al-prac-rp1-stationary-string",
    "ib-c4-boundary-pipes-resonance-apps",
    "standing-wave",
  ],
  "doppler-effect": [
    "al-xb-doppler-ultrasound-blood",
    "doppler-effect",
    "ib-c5-doppler-light-wavefronts",
  ],
  "atomic-spectra-energy-levels": [
    "al-as-fluorescent-spectra-ediff",
    "energy-levels",
    "ib-e1-bohr-mvr-spectra-notation",
  ],
  "rutherford-scattering-nuclear-radius": [
    "al-a2-electron-diffraction-vs-rutherford",
    "al-a2-nz-nuclear-stability-curve",
    "rutherford-scattering",
  ],
  "photoelectric-effect": [
    "al-as-photoelectric-wave-failure",
    "al-og-tp-uv-catastrophe-planck",
    "al-xb-led-planck-constant",
    "photoelectric-effect",
  ],
  "wave-particle-duality-de-broglie": [
    "al-a2-electron-diffraction-vs-rutherford",
    "al-opt-tp-electron-microscopy",
    "ib-e2-compton-scattering-duality",
    "matter-waves",
  ],
  "compton-scattering-heisenberg-uncertainty": [
    "conceptual-classification",
    "ib-e2-compton-scattering-duality",
    "matter-waves",
  ],
  "radioactive-decay-half-life": [
    "al-a2-nz-nuclear-stability-curve",
    "al-cg-molar-decay-c14-critical-mass",
    "al-cg-nuclear-energy-levels",
    "al-cg-radiation-absorption-hazards",
    "al-opt-med-nuclear-imaging",
    "al-opt-med-xray-attenuation",
    "al-prac-rp12-gamma-inverse-square",
    "ib-e3-e4-nuclear-decay-fission-plant",
    "nuclear-decay-chain",
    "piecewise-linear-graph",
    "radioactive-decay",
  ],
  "mass-defect-binding-energy": [
    "al-cg-binding-energy-per-nucleon",
    "ib-e3-e4-nuclear-decay-fission-plant",
    "nuclear-binding",
  ],
  "nuclear-fission-fusion": [
    "al-a2-thermal-nuclear-reactor-lor",
    "al-cg-binding-energy-per-nucleon",
    "al-cg-molar-decay-c14-critical-mass",
    "ib-e3-e4-nuclear-decay-fission-plant",
    "nuclear-binding",
  ],
  "fundamental-particles-quarks-leptons": [
    "al-as-feynman-interactions",
    "al-as-hadron-lepton-conservation",
    "al-as-pair-prod-annihilation",
    "al-as-specific-charge-nuclide",
    "al-as-strong-nuclear-force",
    "nuclear-decay-chain",
  ],
  "special-relativity-spacetime": [
    "al-og-tp-discharge-rel-mass",
    "al-opt-tp-michelson-relativity",
    "ib-a5-minkowski-events-galilean",
    "special-relativity",
  ],

  // --- v3 Specialist Concepts (A-Level Core/Options/Practicals/Crossboard & IB 2025) ---
  "astro-bigbang-cmbr-binaries-telescopes": [
    "al-og-astro-bigbang-cmbr-binaries",
  ],
  "astro-hr-diagram-blackbody-aqa": ["al-og-astro-hr-blackbody-aqa"],
  "astro-spectral-classes-balmer": ["al-og-astro-spectral-balmer"],
  "binding-energy-per-nucleon-curve": ["al-cg-binding-energy-per-nucleon"],
  "compton-scattering-de-broglie-duality": [
    "ib-e2-compton-scattering-duality",
  ],
  "curved-tangent-quadratic-recoil": [
    "al-cg-curved-tangent-quadratic-recoil",
  ],
  "cyclotron-cro-mains": ["al-cg-cyclotron-cro-mains"],
  "de-broglie-matter-waves": ["al-opt-tp-electron-microscopy"],
  "doppler-ultrasound-blood-flow": ["al-xb-doppler-ultrasound-blood"],
  "elec-comms-block-bode-amfm-waveforms": [
    "al-og-elec-comms-bode-waveforms",
  ],
  "elec-hall-sensor-mosfet-photodiode": ["al-og-elec-hall-mosfet-curves"],
  "eng-nonuniform-angular-graphs-analogy": [
    "al-og-eng-nonuniform-angular-graphs",
  ],
  "ib-a1-elevated-projectile-fluid-drag": [
    "ib-a1-elevated-projectile-drag",
  ],
  "ib-a2-fbd-buoyancy-stokes-variable-mass": [
    "ib-a2-fbd-buoyancy-stokes-var",
  ],
  "ib-a3-sankey-fuel-energy-conservation": [
    "ib-a3-sankey-fuel-energy-balance",
  ],
  "ib-b5-solar-cells-nonohmic-potentiometer": [
    "ib-b5-cells-solar-nonohmic",
  ],
  "ib-bohr-quantization-nuclear-notation-spectra": [
    "ib-e1-bohr-mvr-spectra-notation",
  ],
  "ib-c1-shm-phase-angle-energy-graphs": ["ib-c1-shm-phase-angle-graphs"],
  "ib-c2-travelling-wave-sound-em-spectrum": ["ib-c2-wave-model-em-sound"],
  "ib-c3-wavefronts-superposition-multislit": [
    "ib-c3-wavefronts-diffraction-multislit",
  ],
  "ib-c4-boundary-standing-waves-resonance": [
    "ib-c4-boundary-pipes-resonance-apps",
  ],
  "ib-d1-kepler-satellite-drag-launch": [
    "ib-d1-kepler-drag-launch-energetics",
  ],
  "ib-d4-coil-flux-pulse-double-freq-self": [
    "ib-d4-induction-coil-entry-freq-self",
  ],
  "ib-doppler-wavefronts-spectral-shifts": [
    "ib-c5-doppler-light-wavefronts",
  ],
  "ib-e3-e4-nuclear-decay-fission-reactor": [
    "ib-e3-e4-nuclear-decay-fission-plant",
  ],
  "ib-entropy-microstates-second-law": [
    "ib-b4-entropy-microstates-second-law",
  ],
  "ib-greenhouse-albedo-balance": ["ib-b2-greenhouse-albedo-balance"],
  "ib-hr-diagram-instability-stellar-evolution": [
    "ib-e5-hr-instability-stellar-evolution",
  ],
  "ib-magnetic-fields-electrostatic-charging-equipotentials": [
    "ib-d2-magnetic-fields-electrostatics",
  ],
  "ib-magnetic-force-conductor-parallel-wires": [
    "ib-d3-wire-force-parallel-wires",
  ],
  "ib-minkowski-events-galilean": ["ib-a5-minkowski-events-galilean"],
  "ib-rolling-rotational-dynamics": ["ib-a4-rolling-rotational-dynamics"],
  "ib-thermal-conduction-convection": [
    "ib-b1-thermal-conduction-convection",
  ],
  "ib-tools-paper-experiment-suite": ["ib-tools-paper1b-experiment-suite"],
  "isolated-spherical-capacitor": ["al-xb-spherical-capacitor"],
  "iterative-rate-modelling": ["al-cg-iterative-rate-modelling"],
  "kepler-laws-cosmological-principle": ["al-xb-kepler-xray-mechanisms"],
  "led-planck-constant-pag": ["al-xb-led-planck-constant"],
  "linac-bubble-chamber-tracks": ["al-xb-linac-bubble-chamber"],
  "log-linearization-false-origin": ["al-prac-log-linearization"],
  "magnetic-forces-charged-particles": ["al-opt-tp-thomson-em"],
  "medical-ear-ossicles-loudness": ["al-og-med-ear-ossicles-curves"],
  "medical-ecg-waveform-action-potential": [
    "al-og-med-ecg-action-potential",
  ],
  "medical-fibre-optic-endoscopy": ["al-og-med-fibre-endoscopy"],
  "medical-mri-proton-precession-rf": ["al-og-med-mri-larmor-rf"],
  "medical-tracers-pmt-radiotherapy": ["al-og-med-tracers-pmt-radiotherapy"],
  "medical-xray-ftp-fluoroscopy-ct": ["al-og-med-xray-ftp-fluoroscopy"],
  "molar-decay-radiocarbon-critical-mass": [
    "al-cg-molar-decay-c14-critical-mass",
  ],
  "nuclear-energy-levels": ["al-cg-nuclear-energy-levels"],
  "precision-instruments-cro": ["al-prac-instruments-cro"],
  "precision-instruments-micrometer-vernier": ["al-prac-instruments-cro"],
  "radial-field-potential-graphs": ["al-cg-radial-field-potential-graphs"],
  "radiation-absorption-hazards": ["al-cg-radiation-absorption-hazards"],
  "rp1-stationary-waves-string": ["al-prac-rp1-stationary-string"],
  "rp10-magnetic-force-balance": ["al-prac-rp10-mag-force-balance"],
  "rp11-search-coil-flux-linkage": ["al-prac-rp11-search-coil-hall"],
  "rp12-gamma-inverse-square": ["al-prac-rp12-gamma-inverse-square"],
  "rp2-diffraction-grating": ["al-prac-rp2-slits-grating"],
  "rp2-young-double-slit": ["al-prac-rp2-slits-grating"],
  "rp3-freefall-g-linearization": ["al-prac-rp3-freefall-g"],
  "rp3-freefall-g-trapdoor": ["al-prac-rp3-freefall-g"],
  "rp4-young-modulus-searle": ["al-prac-rp4-young-modulus"],
  "rp5-resistivity-wire": ["al-prac-rp5-rp6-resistivity-emf"],
  "rp6-emf-internal-resistance": ["al-prac-rp5-rp6-resistivity-emf"],
  "rp7-shm-mass-spring": ["al-prac-rp7-shm-pendulum-spring"],
  "rp7-shm-pendulum": ["al-prac-rp7-shm-pendulum-spring"],
  "rp8-boyles-law-isothermal": ["al-prac-rp8-boyle-charles"],
  "rp8-charles-law-absolute-zero": ["al-prac-rp8-boyle-charles"],
  "rp9-capacitor-discharge-rc": ["al-prac-rp9-capacitor-rc-log"],
  "rutherford-alpha-scattering": ["al-cg-radiation-absorption-hazards"],
  "shm-time-domain-graphs": ["al-cg-shm-time-domain-graphs"],
  "springs-series-parallel": ["al-xb-stopping-distance-springs"],
  "stationary-wave-superposition": ["al-cg-stationary-wave-superposition"],
  "stokes-law-viscosity-flow": ["al-xb-stokes-viscosity-flow"],
  "turning-points-discharge-tube-relativistic-mass": [
    "al-og-tp-discharge-rel-mass",
  ],
  "turning-points-uv-catastrophe-planck-light": [
    "al-og-tp-uv-catastrophe-planck",
  ],
  "two-dimensional-momentum-energy": ["al-xb-2d-momentum-p2-over-2m"],
  "uncertainties-error-bars-worst-fit": ["al-prac-worst-fit-error-bars"],
  "uniform-electric-fields": ["al-opt-tp-millikan-oildrop"],
  "units-repeatability-rp-polish": ["al-cg-units-repeatability-rp-polish"],
  "vehicle-stopping-distance": ["al-xb-stopping-distance-springs"],
  "white-light-interference-grating": [
    "al-cg-white-light-interference-grating",
  ],
  "xray-attenuation-mechanisms": ["al-xb-kepler-xray-mechanisms"],
};

const CONCEPT_ALLOWED_SCENARIO_KINDS: Readonly<
  Record<string, ReadonlySet<string>>
> = Object.fromEntries(
  Object.entries(CONCEPT_ALLOWED_SCENARIO_KINDS_RAW).map(([cid, kinds]) => [
    cid,
    new Set(kinds),
  ]),
);

/**
 * Syllabus-exclusive & cross-syllabus allow-list for syllabus-prefixed v3 kinds
 * (`al-*`, `ib-*`, `ncuk-*`) and NCUK-only synoptic kinds.
 *
 * - Any `ib-*` kind is strictly `["ib"]`.
 * - Any `ncuk-*` kind (and NCUK synoptic `*-10m` kinds) is strictly `["ncuk"]`.
 * - Any `al-*` kind defaults to `["alevel"]` UNLESS explicitly listed below as
 *   genuinely cross-syllabus (`["alevel", "ib"]`, `["alevel", "ncuk"]`, or
 *   `["alevel", "ib", "ncuk"]`).
 */
const EXPLICIT_KIND_ALLOWED_SYLLABI: Readonly<
  Record<string, readonly SyllabusId[]>
> = {
  // Cross-syllabus A-Level + IB + NCUK (+ CAIE / IAL / AP where applicable) kinds
  "al-a2-damped-oscillation-decay": ["alevel", "ib", "ncuk", "caie", "edexcel-ial"],
  "al-a2-damping-resonance-curves": ["alevel", "ib", "ncuk", "caie", "edexcel-ial"],
  "al-a2-grav-vs-electric-fields": ["alevel", "ib", "ncuk", "caie", "edexcel-ial"],
  "al-a2-lenz-law-energy-conservation": ["alevel", "ib", "ncuk", "caie", "edexcel-ial", "ap2"],
  "al-a2-nz-nuclear-stability-curve": ["alevel", "ib", "ncuk", "caie", "edexcel-ial"],
  "al-a2-satellite-orbits-comparison": ["alevel", "ib", "ncuk", "caie", "edexcel-ial", "ap1"],
  "al-a2-thermal-nuclear-reactor-lor": ["alevel", "ib", "ncuk"],
  // Cross-syllabus A-Level + IB (+ CAIE / IAL / AP2) kinds (excluded from NCUK IFY)
  "al-a2-continuous-flow-calorimetry": ["alevel", "ib", "caie", "edexcel-ial"],
  "ap1-fluids-bernoulli-continuity": ["ap1"],
  "caie-p3-p5-uncertainty-validity": ["caie", "ib", "alevel", "ncuk"],
  "ap-eda-qqt-linearization": ["ap1", "ap2", "ib", "alevel", "ncuk", "caie", "edexcel-ial"],
  "al-a2-kinetic-theory-assumptions-lor": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-as-photoelectric-wave-failure": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-as-si-base-fermi-estimation": ["alevel", "ib", "caie", "edexcel-ial"],
  "al-as-white-light-diffraction": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-cg-binding-energy-per-nucleon": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-cg-iterative-rate-modelling": ["alevel", "ib"],
  "al-cg-molar-decay-c14-critical-mass": ["alevel", "ib", "caie", "edexcel-ial"],
  "al-cg-nuclear-energy-levels": ["alevel", "ib", "caie"],
  "al-cg-radial-field-potential-graphs": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-cg-radiation-absorption-hazards": ["alevel", "ib", "caie", "edexcel-ial"],
  "al-cg-stationary-wave-superposition": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-cg-white-light-interference-grating": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-og-astro-hr-blackbody-aqa": ["alevel", "ib", "edexcel-ial"],
  "al-og-eng-nonuniform-angular-graphs": ["alevel", "ib", "ap1"],
  "al-opt-eng-angular-momentum-impulse": ["alevel", "ib", "ap1"],
  "al-opt-eng-moment-inertia-suvat": ["alevel", "ib", "ap1"],
  "al-opt-tp-electron-microscopy": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-opt-tp-thomson-em": ["alevel", "ib", "caie", "edexcel-ial", "ap2"],
  "al-prac-instruments-cro": ["alevel", "ib", "caie", "edexcel-ial"],
  "al-prac-log-linearization": ["alevel", "ib", "caie", "edexcel-ial"],
  "al-xb-2d-momentum-p2-over-2m": ["alevel", "ib", "caie", "edexcel-ial", "ap1"],
  "al-xb-stokes-viscosity-flow": ["alevel", "ib", "edexcel-ial"],
  // Cross-syllabus A-Level + NCUK (+ CAIE / IAL) kinds (excluded from IB 2025)
  "al-a2-electron-diffraction-vs-rutherford": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-a2-transformer-losses-design": ["alevel", "ncuk"],
  "al-prac-rp10-mag-force-balance": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-rp3-freefall-g": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-rp4-young-modulus": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-rp5-rp6-resistivity-emf": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-rp7-shm-pendulum-spring": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-rp9-capacitor-rc-log": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "al-prac-worst-fit-error-bars": ["alevel", "ncuk", "caie"],
  // NCUK-exclusive 10-mark synoptic kinds
  "synoptic-density-statics-energy-10m": ["ncuk"],
  "thermal-phase-cooling-gas-10m": ["ncuk"],
  // Unprefixed & cross-board restricted core kinds
  "carnot-cycle": ["ib", "alevel"],
  "thin-lens": ["alevel", "ap2"],
  "special-relativity": ["ib", "alevel"],
  "hr-diagram": ["ib", "alevel", "ncuk", "edexcel-ial"],
  "transformer": ["alevel", "ncuk"],
  "rc-transient": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "switched-rc-multistage": ["alevel", "ncuk", "caie", "edexcel-ial"],
  "rc-ln-linearization": ["alevel", "ncuk", "caie", "edexcel-ial"],
};

export function getAllowedScenarioKindsForConcept(
  conceptId: string,
): ReadonlySet<string> | undefined {
  return CONCEPT_ALLOWED_SCENARIO_KINDS[conceptId.trim()];
}

export function getAllowedSyllabiForSpecKind(
  specKind: string,
): readonly SyllabusId[] | undefined {
  const normalized = specKind.trim().toLowerCase();
  if (!normalized) return undefined;
  const explicit = EXPLICIT_KIND_ALLOWED_SYLLABI[normalized];
  if (explicit) return explicit;
  if (normalized.startsWith("ib-")) return ["ib"];
  if (normalized.startsWith("al-")) return ["alevel"];
  if (normalized.startsWith("ncuk-")) return ["ncuk"];
  if (normalized.startsWith("caie-")) return ["caie"];
  if (normalized.startsWith("ial-")) return ["edexcel-ial"];
  if (normalized.startsWith("ap1-")) return ["ap1"];
  if (normalized.startsWith("ap2-")) return ["ap2"];
  if (normalized.startsWith("ap-")) return ["ap1", "ap2"];
  return undefined;
}

const CAIE_EXCLUDED_SPEC_KINDS = new Set<string>([
  "transformer",
  "planar-refraction",
  "optical-fiber",
  "thin-lens",
  "hr-diagram",
  "al-og-astro-hr-blackbody-aqa",
  "al-xb-stokes-viscosity-flow",
]);

const EDEXCEL_IAL_EXCLUDED_SPEC_KINDS = new Set<string>([
  "transformer",
  "thin-lens",
  "double-slit",
  "al-prac-worst-fit-error-bars",
]);

const NCUK_EXCLUDED_SPEC_KINDS = new Set<string>([
  "ap1-fluids-bernoulli-continuity",
  "thin-lens",
  "carnot-cycle",
]);

const AP1_EXCLUDED_SPEC_KINDS = new Set<string>([
  "al-as-stress-strain-materials",
  "al-prac-rp4-young-modulus",
  "al-xb-stokes-viscosity-flow",
]);

const AP2_EXCLUDED_SPEC_KINDS = new Set<string>([
  "hydrostatic-pressure-base-force",
  "hydrostatic-tank-brownian",
  "transformer",
  "rc-transient",
  "switched-rc-multistage",
  "rc-ln-linearization",
]);

/**
 * Single source of truth for whether a deterministic `scenarioSpec.kind` is
 * permitted on `syllabus` (unifying prefix allow-lists, IB 2025 retired kinds,
 * and CAIE / Edexcel IAL / NCUK / AP1 / AP2 spec-kind exclusions).
 */
export function isScenarioKindAllowedOnSyllabus(
  specKind: string,
  syllabus: SyllabusId,
): boolean {
  const normalized = specKind.trim().toLowerCase();
  if (!normalized) return false;
  const allowedSyllabi = getAllowedSyllabiForSpecKind(normalized);
  if (allowedSyllabi && !allowedSyllabi.includes(syllabus)) {
    return false;
  }
  if (syllabus === "ib" && RETIRED_IB_2016_SPEC_KINDS.has(normalized)) {
    return false;
  }
  if (syllabus === "caie" && CAIE_EXCLUDED_SPEC_KINDS.has(normalized)) {
    return false;
  }
  if (
    syllabus === "edexcel-ial" &&
    EDEXCEL_IAL_EXCLUDED_SPEC_KINDS.has(normalized)
  ) {
    return false;
  }
  if (syllabus === "ncuk" && NCUK_EXCLUDED_SPEC_KINDS.has(normalized)) {
    return false;
  }
  if (syllabus === "ap1" && AP1_EXCLUDED_SPEC_KINDS.has(normalized)) {
    return false;
  }
  if (
    syllabus === "ap2" &&
    (normalized.startsWith("ap1-fluids-") ||
      AP2_EXCLUDED_SPEC_KINDS.has(normalized))
  ) {
    return false;
  }
  return true;
}

function buildAllowedFormatsByLevel(
  syllabus: SyllabusId,
): Record<string, Set<string>> {
  const cat = getSyllabusCatalogue(syllabus);
  const byLevel: Record<string, Set<string>> = {};
  for (const lvl of cat.levels) {
    byLevel[lvl] = new Set<string>();
  }
  for (const paper of cat.papers) {
    for (const lvl of paper.levels) {
      if (!byLevel[lvl]) {
        byLevel[lvl] = new Set<string>();
      }
      for (const fmt of paper.formats) {
        byLevel[lvl].add(fmt);
      }
    }
  }
  return byLevel;
}

const ALLOWED_PAPER_FORMATS: Readonly<
  Record<SyllabusId, Readonly<Record<string, ReadonlySet<string>>>>
> = {
  ib: buildAllowedFormatsByLevel("ib"),
  alevel: buildAllowedFormatsByLevel("alevel"),
  ncuk: buildAllowedFormatsByLevel("ncuk"),
  caie: buildAllowedFormatsByLevel("caie"),
  "edexcel-ial": buildAllowedFormatsByLevel("edexcel-ial"),
  ap1: buildAllowedFormatsByLevel("ap1"),
  ap2: buildAllowedFormatsByLevel("ap2"),
};

function extractExplicitEarthGravityMentions(text: string): {
  mentions98: boolean;
  mentions981: boolean;
  mentions10: boolean;
} {
  const normalized = text.replace(/[\u2212\u2013]/g, "-");
  // Match explicit `g = 9.8`, `g ≈ 9.8`, `acceleration of free fall 9.8` etc.
  const mentions981 =
    /\bg\s*(?:=|≈)\s*9\.81(?!\d)/i.test(normalized) ||
    /\b(?:free[- ]fall|gravitational field strength|acceleration due to gravity)[^.;,\n]{0,30}\b9\.81(?!\d)/i.test(
      normalized,
    );
  const mentions98 =
    /\bg\s*(?:=|≈)\s*9\.80?(?!\d)/i.test(normalized) ||
    /\b(?:free[- ]fall|gravitational field strength|acceleration due to gravity)[^.;,\n]{0,30}\b9\.80?(?!\d)/i.test(
      normalized,
    );
  const mentions10 =
    /\bg\s*(?:=|≈)\s*10(?:\.0+)?\s*(?:m\s*(?:\/|\s)\s*s|N\s*(?:\/|\s)\s*kg)/i.test(
      normalized,
    );
  return { mentions98, mentions981, mentions10 };
}

function extractScenarioEarthGravity(
  spec: Record<string, unknown> | undefined,
): number | undefined {
  if (!spec) return undefined;
  const candidateKeys = [
    "gravityMs2",
    "gMs2",
    "g",
    "gravity",
    "gravitationalFieldStrength",
  ];
  for (const key of candidateKeys) {
    const val = spec[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      // Only treat values in [9.7, 10.1] as Earth standard surface gravity conventions
      // (so Mars 3.7 m s^-2 or Moon 1.6 m s^-2 planetary items are permitted).
      if (val >= 9.7 && val <= 10.1) {
        return val;
      }
    }
  }
  return undefined;
}

/**
 * Deterministically checks a question package against official SixthPhysics
 * syllabus catalogues (`IB 2025`, `UK A-Level`, `NCUK IFY`) and `crosswalk.ts`.
 */
export function checkSyllabusAlignment(
  input: SyllabusAlignmentCheckInput,
): SyllabusAlignmentCheckResult {
  const issues: SyllabusAlignmentIssue[] = [];
  const checkedSyllabiSet = new Set<SyllabusId>();

  if (!Array.isArray(input.syllabi) || input.syllabi.length === 0) {
    return {
      aligned: false,
      issues: [
        {
          code: "empty-syllabi",
          message: "Item must declare at least one syllabus tag",
        },
      ],
      checkedSyllabi: [],
    };
  }

  const conceptEntry = input.conceptId?.trim()
    ? getCrosswalkEntry(input.conceptId.trim())
    : undefined;

  if (input.conceptId !== undefined && !conceptEntry) {
    issues.push({
      code: "unknown-concept-id",
      message: `Unknown canonical conceptId "${input.conceptId}" (not in SYLLABUS_CROSSWALK)`,
    });
  }

  const studentProse = [
    input.stem ?? "",
    ...(input.parts?.map((p) => p.prompt ?? "") ?? []),
  ].join(" ");
  const fullText = [
    studentProse,
    input.workedSolution ?? "",
    ...(input.options?.map((o) => o.text ?? "") ?? []),
    ...(input.markScheme?.map((m) => m.criterion ?? "") ?? []),
  ].join(" ");

  const specKind =
    typeof input.scenarioSpec?.kind === "string"
      ? input.scenarioSpec.kind.trim().toLowerCase()
      : "";

  // 0. Concept-to-ScenarioKind routing guard
  const normalizedConceptId = input.conceptId?.trim() ?? "";
  if (normalizedConceptId && specKind) {
    const allowedKinds = getAllowedScenarioKindsForConcept(normalizedConceptId);
    if (allowedKinds && !allowedKinds.has(specKind)) {
      issues.push({
        code: "concept-subtopic-mismatch",
        message: `Scenario kind "${specKind}" does not align with conceptId "${normalizedConceptId}" (allowed kinds: ${[...allowedKinds].join(", ")})`,
      });
    }
  }

  const allowedSyllabiForKind = specKind
    ? getAllowedSyllabiForSpecKind(specKind)
    : undefined;

  for (const tag of input.syllabi) {
    const sylRaw: string = String(tag.syllabus ?? "");
    if (!(SYLLABUS_IDS as readonly string[]).includes(sylRaw)) {
      issues.push({
        code: "invalid-syllabus-id",
        message: `Unsupported syllabus ID "${sylRaw}"`,
      });
      continue;
    }

    const syl: SyllabusId = sylRaw as SyllabusId;
    checkedSyllabiSet.add(syl);
    const catalogue = getSyllabusCatalogue(syl);
    const level = tag.level?.trim() ?? "";

    if (!catalogue.levels.includes(level as SyllabusLevel)) {
      issues.push({
        code: "invalid-level-for-syllabus",
        syllabus: syl,
        level,
        message: `Level "${level}" is not valid for syllabus "${syl}" (allowed: ${catalogue.levels.join(", ")})`,
      });
      continue;
    }

    // 1. Paper format & mark bounds rules
    const allowedFormatsAtLevel = ALLOWED_PAPER_FORMATS[syl][level];
    if (allowedFormatsAtLevel && !allowedFormatsAtLevel.has(input.format)) {
      issues.push({
        code: "paper-format-disallowed",
        syllabus: syl,
        level,
        message: `Format "${input.format}" is not assessed at ${syl.toUpperCase()} level "${level}"`,
      });
    }

    if (input.totalMarks !== undefined) {
      if (input.format === "mcq" && input.totalMarks !== 1) {
        issues.push({
          code: "paper-marks-out-of-bounds",
          syllabus: syl,
          level,
          message: `Single-best-answer MCQ in ${syl.toUpperCase()} Paper 1 must carry exactly 1 mark (received totalMarks=${String(input.totalMarks)})`,
        });
      } else if (
        input.format === "structured" &&
        (!Number.isInteger(input.totalMarks) ||
          input.totalMarks < 2 ||
          input.totalMarks > 20)
      ) {
        issues.push({
          code: "paper-marks-out-of-bounds",
          syllabus: syl,
          level,
          message: `Structured multipart question in ${syl.toUpperCase()} must carry an integer mark total in [2, 20] (received totalMarks=${String(input.totalMarks)})`,
        });
      }
    }

    // 2. Topic & Subtopic catalogue membership + Level leakage check
    const topicSpec = tag.topicId?.trim() ? getTopicById(tag.topicId.trim()) : undefined;
    if (!topicSpec) {
      issues.push({
        code: "unknown-topic-id",
        syllabus: syl,
        level,
        message: `Unknown topicId "${String(tag.topicId)}"`,
      });
    } else {
      if (topicSpec.syllabus !== syl) {
        issues.push({
          code: "topic-syllabus-mismatch",
          syllabus: syl,
          level,
          message: `Topic "${topicSpec.id}" belongs to syllabus "${topicSpec.syllabus}", not "${syl}"`,
        });
      }
      if (!topicSpec.levelsCovered.includes(level as SyllabusLevel)) {
        issues.push({
          code: "level-leakage",
          syllabus: syl,
          level,
          message: `Topic "${topicSpec.id}" (${topicSpec.code}: ${topicSpec.title}) is only assessed at [${topicSpec.levelsCovered.join(", ")}] and leaks higher-tier content into "${level}"`,
        });
      }
    }

    if (tag.subtopicId?.trim()) {
      const subId = tag.subtopicId.trim();
      const subSpec = getSubtopicById(subId);
      if (!subSpec) {
        issues.push({
          code: "unknown-subtopic-id",
          syllabus: syl,
          level,
          message: `Unknown subtopicId "${subId}"`,
        });
      } else {
        if (subSpec.syllabus !== syl) {
          issues.push({
            code: "topic-syllabus-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subId}" belongs to syllabus "${subSpec.syllabus}", not "${syl}"`,
          });
        }
        if (
          topicSpec &&
          !topicSpec.subtopics.some((s) => s.id === subSpec.id)
        ) {
          issues.push({
            code: "subtopic-topic-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subId}" does not belong to topic "${topicSpec.id}"`,
          });
        }
        if (!subSpec.levelsCovered.includes(level as SyllabusLevel)) {
          issues.push({
            code: "level-leakage",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" (${subSpec.code}: ${subSpec.title}) is strictly [${subSpec.levelsCovered.join(", ")}]-only and cannot appear at "${level}"`,
          });
        }
        const isCrossBoardOptionFormat =
          syl === "alevel" &&
          Boolean(subSpec.isOption || topicSpec?.isOption) &&
          (input.format === "mcq" || input.format === "structured");
        if (
          !subSpec.questionFormats.includes(input.format) &&
          !isCrossBoardOptionFormat
        ) {
          issues.push({
            code: "paper-format-disallowed",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" does not permit format "${input.format}"`,
          });
        }
        const mappingSubtopics = conceptEntry?.mappings[syl]?.subtopicIds ?? [];
        if (
          conceptEntry &&
          !subSpec.canonicalConcepts.includes(conceptEntry.conceptId) &&
          !mappingSubtopics.includes(subSpec.id)
        ) {
          issues.push({
            code: "concept-subtopic-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" does not cover concept "${conceptEntry.conceptId}" (covers: ${subSpec.canonicalConcepts.join(", ")})`,
          });
        }
      }
    }

    // 3. Crosswalk Concept Inclusion, Retired IB 2016 Exclusions & HL/Y13 Leakage
    if (conceptEntry) {
      if (syl === "ib" && RETIRED_IB_2016_CONCEPTS.has(conceptEntry.conceptId)) {
        issues.push({
          code: "retired-ib-2016-exclusion",
          syllabus: "ib",
          level,
          message: `Concept "${conceptEntry.conceptId}" was retired in IB Physics 2025 (${conceptEntry.mappings.ib.assumptionAndSignNotes})`,
        });
      }

      const mapping = conceptEntry.mappings[syl];
      if (!mapping.included) {
        issues.push({
          code: "concept-excluded-from-syllabus",
          syllabus: syl,
          level,
          message: `Concept "${conceptEntry.conceptId}" is excluded from syllabus "${syl}": ${mapping.assumptionAndSignNotes}`,
        });
      } else {
        if (!mapping.levels.includes(level as SyllabusLevel)) {
          const isHigherTierLeak =
            (syl === "ib" && level === "SL") ||
            (syl === "alevel" && level === "Y12") ||
            (syl === "ncuk" && level === "IFY-S1") ||
            (syl === "caie" && level === "AS") ||
            (syl === "edexcel-ial" && level === "IAS");
          issues.push({
            code: isHigherTierLeak ? "level-leakage" : "concept-level-mismatch",
            syllabus: syl,
            level,
            message: `Concept "${conceptEntry.conceptId}" is restricted to [${mapping.levels.join(", ")}] in ${syl.toUpperCase()} and cannot be assigned to "${level}"`,
          });
        }
        const isCrossBoardConceptOption =
          syl === "alevel" &&
          mapping.topicIds.includes("alevel-options-9-13") &&
          (input.format === "mcq" || input.format === "structured");
        if (
          !mapping.questionFormats.includes(input.format) &&
          !isCrossBoardConceptOption
        ) {
          issues.push({
            code: "paper-format-disallowed",
            syllabus: syl,
            level,
            message: `Concept "${conceptEntry.conceptId}" does not support format "${input.format}" in ${syl.toUpperCase()}`,
          });
        }
      }
    }

    // 3b. Syllabus-exclusive v3 ScenarioKind guard (e.g. al-cg-* / al-opt-* / ib-* leaks)
    if (
      specKind &&
      allowedSyllabiForKind &&
      !allowedSyllabiForKind.includes(syl)
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: syl,
        level,
        message: `Scenario kind "${specKind}" is restricted to [${allowedSyllabiForKind.join(", ")}] and is excluded from syllabus "${syl}"`,
      });
    }

    // 4. IB 2025 Retired Content & HL-into-SL Spec/Prose Guards
    if (syl === "ib") {
      if (specKind && RETIRED_IB_2016_SPEC_KINDS.has(specKind)) {
        issues.push({
          code: "retired-ib-2016-exclusion",
          syllabus: "ib",
          level,
          message: `Scenario kind "${specKind}" assesses retired IB 2016 content excluded from IB Physics 2025`,
        });
      }
      if (input.scenarioSpec) {
        if (level === "SL" && specKind === "energy-levels") {
          const rawAtomModel =
            typeof input.scenarioSpec.atomModel === "string"
              ? input.scenarioSpec.atomModel.trim().toLowerCase()
              : undefined;
          const resolvedAtomModel =
            rawAtomModel ??
            (Array.isArray(input.scenarioSpec.levels)
              ? "custom"
              : "bohr-hydrogen");
          if (resolvedAtomModel === "bohr-hydrogen") {
            issues.push({
              code: "level-leakage",
              syllabus: "ib",
              level: "SL",
              message:
                'energy-levels with atomModel="bohr-hydrogen" (quantitative Bohr E_n = -13.6/n^2 eV quantization) requires IB HL (E.1 AHL); IB SL must use atomModel="custom" with explicit discrete levels',
            });
          }
        }
        for (const key of Object.keys(input.scenarioSpec)) {
          if (RETIRED_IB_2016_SPEC_KEYS.has(key)) {
            issues.push({
              code: "retired-ib-2016-exclusion",
              syllabus: "ib",
              level,
              message: `scenarioSpec parameter "${key}" assesses retired IB 2016 content excluded from IB Physics 2025`,
            });
          }
          if (
            key === "endCorrectionM" &&
            typeof input.scenarioSpec.endCorrectionM === "number" &&
            input.scenarioSpec.endCorrectionM > 0
          ) {
            issues.push({
              code: "retired-ib-2016-exclusion",
              syllabus: "ib",
              level,
              message:
                'scenarioSpec parameter "endCorrectionM" > 0 uses open-pipe end corrections excluded from IB Physics 2025 C.4',
            });
          }
          if (
            level === "SL" &&
            (IB_HL_ONLY_SPEC_KEYS.has(key) ||
              (key === "initialPhaseRad" &&
                SHM_SPEC_KINDS.has(specKind) &&
                typeof input.scenarioSpec.initialPhaseRad === "number" &&
                Math.abs(input.scenarioSpec.initialPhaseRad) > 1e-12))
          ) {
            issues.push({
              code: "level-leakage",
              syllabus: "ib",
              level: "SL",
              message: `scenarioSpec parameter "${key}" requires IB HL-only equations on an SL item`,
            });
          }
        }
      }
      for (const rule of RETIRED_IB_2016_PROSE_PATTERNS) {
        if (rule.pattern.test(studentProse)) {
          issues.push({
            code: "retired-ib-2016-exclusion",
            syllabus: "ib",
            level,
            message: `IB 2025 student question references ${rule.label}`,
          });
        }
      }
    }
  }

  // 4b. Multi-Board Specific Exclusions (IB 2025, NCUK IFY, CAIE 9702, Edexcel IAL, AP Physics 1 & 2 Fall 2024 CED)
  if (checkedSyllabiSet.has("ib")) {
    if (
      specKind === "ap1-fluids-bernoulli-continuity" ||
      /\bbernoulli'?s?\s+(?:equation|principle)\b|\bequation\s+of\s+continuity\b|\bA_?1\s*v_?1\s*=\s*A_?2\s*v_?2\b/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "retired-ib-2016-exclusion",
        syllabus: "ib",
        message:
          "Fluid dynamics continuity (A1*v1 = A2*v2) and Bernoulli equations were retired with IB 2016 Option B.3 (only Stokes drag and Archimedes buoyancy remain in IB 2025 A.2)",
      });
    }
  }

  if (checkedSyllabiSet.has("ncuk")) {
    if (
      specKind === "ap1-fluids-bernoulli-continuity" ||
      /\bbernoulli'?s?\s+(?:equation|principle)\b|\bequation\s+of\s+continuity\b|\bA_?1\s*v_?1\s*=\s*A_?2\s*v_?2\b/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ncuk",
        message:
          "Bernoulli and continuity fluid dynamics equations are excluded from NCUK IFY Physics (IFYPH005)",
      });
    }
    if (
      specKind === "thin-lens" ||
      /\bthin[- ]lens\s+equation\b|\b1\s*\/\s*f\s*=\s*1\s*\/\s*[uo]/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ncuk",
        message:
          "Thin lenses (1/f = 1/u + 1/v) are excluded from NCUK IFY Physics (IFYPH005)",
      });
    }
    if (
      specKind === "carnot-cycle" ||
      /\bcarnot\s+(?:cycle|efficiency|engine)\b/i.test(studentProse)
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ncuk",
        message:
          "Carnot cycles and adiabatic PV^γ engines are excluded from NCUK IFY Physics (IFYPH005)",
      });
    }
  }

  if (checkedSyllabiSet.has("caie")) {
    if (specKind === "transformer" || /\btransformers?\b|\bturns\s+ratio\b/i.test(studentProse)) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "caie",
        message:
          "Ideal transformers and turns-ratio equations were retired from CAIE 9702 (2022+ syllabus revision)",
      });
    }
    if (
      specKind === "planar-refraction" ||
      specKind === "optical-fiber" ||
      specKind === "thin-lens" ||
      /\bsnell'?s?\s+law\b|\bthin[- ]lens\s+equation\b/i.test(studentProse)
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "caie",
        message:
          "Geometric optics (Snell's law, optical fibres, and thin lenses) is excluded from CAIE 9702 AS/A2",
      });
    }
    if (
      specKind === "hr-diagram" ||
      specKind === "al-og-astro-hr-blackbody-aqa" ||
      /\bhertzsprung[-– ]russell\b|\bH[-–]?\s*R\s+diagrams?\b/i.test(fullText)
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "caie",
        message:
          "Hertzsprung-Russell (HR) diagrams are excluded from CAIE 9702 Topic 25 Astronomy and Cosmology",
      });
    }
    if (
      specKind === "al-xb-stokes-viscosity-flow" ||
      /\bstokes'?s?\s+law\b|\b6\s*(?:π|\\pi)\s*(?:η|\\eta)\s*r\s*v\b/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "caie",
        message:
          "Quantitative Stokes' law viscous drag F = 6πηrv is excluded from CAIE 9702",
      });
    }
  }

  const acRmsElectricalSymbolCsRe =
    /(?:\b[VI]|\\varepsilon(?![A-Za-z])|(?<![A-Za-z0-9_])ε)\s*_\s*(?:\{\s*(?:\\(?:text|mathrm|rm)\s*\{\s*|\\rm\s+)?r\.?m\.?s\.?(?:\s*\})?\s*\}|r\.?m\.?s\.?(?![A-Za-z0-9_]))|\b[VI]r\.?m\.?s\.?(?![A-Za-z0-9_])|\b\d+(?:\.\d+)?(?:\s|~|\\,)*(?:\\(?:text|mathrm|rm)\s*\{\s*)?[VA](?:\s*\})?\$?(?:\s|~|\\,)+r\.?m\.?s\.?(?![A-Za-z0-9_])|\b\d+(?:\.\d+)?(?:\s|~|\\,)*\\(?:text|mathrm|rm)\s*\{\s*[VA]\s+r\.?m\.?s\.?\s*\}/;
  const acRmsOrTransformerProseCiRe =
    /\btransformers?\b|\bturns\s+ratio\b|\b(?:step[- ]up|step[- ]down)\s+coil\b|\b(?:root[- ]mean[- ]square|r\.?m\.?s\.?)\s+(?:voltage|current|p\.?d\.?|potential\s+difference|e\.?m\.?f\.?|power|a\.?c\.?|alternating\s+(?:voltage|current|supply)|mains|supply)\b|\ba\.?c\.?\s+(?:root[- ]mean[- ]square|r\.?m\.?s\.?)\b/i;
  const hasExcludedAcRmsOrTransformer =
    acRmsElectricalSymbolCsRe.test(fullText) ||
    acRmsOrTransformerProseCiRe.test(fullText);

  if (checkedSyllabiSet.has("edexcel-ial")) {
    if (
      specKind === "transformer" ||
      hasExcludedAcRmsOrTransformer
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "edexcel-ial",
        message:
          "AC r.m.s. equations and ideal transformers are excluded from Pearson Edexcel IAL WPH11–WPH16",
      });
    }
    if (
      specKind === "thin-lens" ||
      /\bthin[- ]lens\s+equation\b|\b1\s*\/\s*f\s*=\s*1\s*\/\s*[uo]/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "edexcel-ial",
        message:
          "Thin lenses (1/u + 1/v = 1/f) are excluded from Pearson Edexcel IAL WPH12",
      });
    }
    if (
      specKind === "double-slit" ||
      /\byoung'?s?\s+double[- ]slit\b|\bdouble[- ]slit\s+fringe\s+spacing\b/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "edexcel-ial",
        message:
          "Young's double-slit fringe-spacing formula is excluded from Pearson Edexcel IAL WPH12",
      });
    }
    if (
      specKind === "al-prac-worst-fit-error-bars" ||
      /\bworst[- ](?:fit|acceptable)\s+line\b/i.test(studentProse)
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "edexcel-ial",
        message:
          "Worst-fit error-bar gradient uncertainty lines are excluded from Pearson Edexcel IAL WPH13/WPH16",
      });
    }
  }

  if (checkedSyllabiSet.has("ap1")) {
    if (
      /\byoung'?s?\s+modulus\b|\btensile\s+stress\b|\btensile\s+strain\b/i.test(
        studentProse,
      ) ||
      specKind === "al-as-stress-strain-materials" ||
      specKind === "al-prac-rp4-young-modulus"
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap1",
        message:
          "AP Physics 1 covers ideal spring Hooke's law only; bulk tensile stress/strain and Young's modulus are excluded",
      });
    }
    if (
      /\bstokes'?s?\s+law\b|\b6\s*(?:π|\\pi)\s*(?:η|\\eta)\s*r\s*v\b/i.test(
        studentProse,
      ) ||
      specKind === "al-xb-stokes-viscosity-flow"
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap1",
        message:
          "Stokes' viscous drag F = 6πηrv is excluded from AP Physics 1 Unit 8 Fluids (ideal non-viscous flow only)",
      });
    }
  }

  if (checkedSyllabiSet.has("ap2")) {
    if (
      specKind === "hydrostatic-pressure-base-force" ||
      specKind === "hydrostatic-tank-brownian" ||
      specKind.startsWith("ap1-fluids-") ||
      /\bbernoulli'?s?\s+(?:equation|principle)\b|\barchimedes'?s?\s+principle\b|\bbuoyant\s+force\b|\bhydrostatic\s+pressure\b/i.test(
        studentProse,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap2",
        message:
          "Unit 8 Fluids (hydrostatics, buoyancy, continuity, Bernoulli) migrated out of AP Physics 2 into AP Physics 1 effective Fall 2024 CED",
      });
    }
    if (
      specKind === "transformer" ||
      hasExcludedAcRmsOrTransformer
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap2",
        message:
          "AC r.m.s. circuits and ideal transformers are excluded from AP Physics 2 Unit 12",
      });
    }
    if (
      /\bmalus'?s?\s+law\b|\bI(?:_(?:\{\s*(?:[0-9n]|\\?(?:max|mathrm\{max\}|text\{max\}))\s*\}|[0-9n]|max)|[0-9])?\s*(?:\\?cos\s*(?:\^\s*(?:\{\s*2\s*\}|2)|²)|(?:\\left\s*)?\(\s*\\?cos\b[^()\n]{1,35}(?:\\right\s*)?\)\s*(?:\^\s*(?:\{\s*2\s*\}|2)|²))/i.test(
        fullText,
      )
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap2",
        message:
          "Quantitative Malus's law (I = I_0 cos^2 θ) is excluded from AP Physics 2 CED 14.3 (qualitative polarization only)",
      });
    }
    const normalizedAp2Text = fullText.replace(/[\u2212\u2013]/g, "-");
    const ap2RcDenomSrc = String.raw`(?:\(\s*)?(?:R(?:_?(?:\{(?:[^{}]|\{[^{}]*\})*\}|[A-Za-z0-9]+))?\s*C(?:_?(?:\{(?:[^{}]|\{[^{}]*\})*\}|[A-Za-z0-9]+))?)(?:\s*\))?`;
    const ap2RcTauDenomSrc = String.raw`(?:\(\s*)?(?:\\tau\b|τ)(?:\s*\))?`;
    const buildAp2ExpRe = (denomSrc: string): RegExp => {
      const negBody = String.raw`(?:-\s*(?:\\(?:d|t)?frac\s*\{\s*t\s*\}\s*\{\s*${denomSrc}\s*\}|t\s*\/\s*${denomSrc})|\\(?:d|t)?frac\s*\{\s*-\s*t\s*\}\s*\{\s*${denomSrc}\s*\})`;
      return new RegExp(
        String.raw`(?:(?:(?<![A-Za-z])e|\\(?:mathrm|text|rm)\s*\{\s*e\s*\})\s*\^\s*[\(\{]\s*${negBody}|\\?\bexp\s*(?:\\left\s*)?[\(\{]\s*${negBody})`,
        "i",
      );
    };
    const ap2ExpRcRe = buildAp2ExpRe(ap2RcDenomSrc);
    const ap2ExpTauRe = buildAp2ExpRe(ap2RcTauDenomSrc);
    if (
      specKind === "rc-transient" ||
      specKind === "switched-rc-multistage" ||
      specKind === "rc-ln-linearization" ||
      ap2ExpRcRe.test(normalizedAp2Text) ||
      (input.domain !== "quantum-nuclear" && ap2ExpTauRe.test(normalizedAp2Text))
    ) {
      issues.push({
        code: "concept-excluded-from-syllabus",
        syllabus: "ap2",
        message:
          "Quantitative exponential RC time-function equations (e^{-t/RC}) are excluded from AP Physics 2 CED 11.8 (algebra-based t = 0, steady-state, and τ = RC only)",
      });
    }
  }

  // 5. Multi-Board Gravity Convention Check
  //    - 9.81 m s^-2 boards: 'alevel', 'ncuk', 'caie', 'edexcel-ial'
  //    - 9.8 m s^-2 strict board: 'ib'
  //    - 9.8 or 10 m s^-2 boards: 'ap1', 'ap2'
  const specEarthG = extractScenarioEarthGravity(input.scenarioSpec);
  const proseG = extractExplicitEarthGravityMentions(fullText);
  const hasIb = checkedSyllabiSet.has("ib");
  const boards981 = (
    ["alevel", "ncuk", "caie", "edexcel-ial"] as const
  ).filter((b) => checkedSyllabiSet.has(b));
  const has981Board = boards981.length > 0;
  const boardsAp = (["ap1", "ap2"] as const).filter((b) =>
    checkedSyllabiSet.has(b),
  );
  const hasApBoard = boardsAp.length > 0;

  if ((hasIb || hasApBoard) && has981Board) {
    if (
      specEarthG !== undefined ||
      proseG.mentions98 ||
      proseG.mentions981 ||
      proseG.mentions10
    ) {
      issues.push({
        code: "gravity-convention-mismatch",
        message: `Earth-gravity item cannot simultaneously tag 9.8 m s^-2 board(s) (${[...(hasIb ? ["ib"] : []), ...boardsAp].join(", ")}) and 9.81 m s^-2 board(s) (${boards981.join(", ")})`,
      });
    }
  } else if (hasIb) {
    if (specEarthG !== undefined && Math.abs(specEarthG - 9.8) > 1e-6) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: "ib",
        message: `IB Physics 2025 Data Booklet specifies g = 9.8 m s^-2, but scenarioSpec sets g = ${String(specEarthG)}`,
      });
    }
    if (proseG.mentions981 || proseG.mentions10) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: "ib",
        message:
          "IB Physics 2025 question prose/solution states non-IB gravity convention (g = 9.81 or g = 10 instead of g = 9.8 m s^-2)",
      });
    }
  } else if (has981Board) {
    const targetSyl: SyllabusId = boards981[0];
    if (specEarthG !== undefined && Math.abs(specEarthG - 9.81) > 1e-6) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message: `${targetSyl.toUpperCase()} Data Booklet specifies g = 9.81 m s^-2, but scenarioSpec sets g = ${String(specEarthG)}`,
      });
    }
    if (proseG.mentions98 || proseG.mentions10) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message: `${targetSyl.toUpperCase()} question prose/solution states g = 9.8 or g = 10 instead of Booklet value g = 9.81 m s^-2`,
      });
    }
  } else if (hasApBoard) {
    const targetSyl: SyllabusId = boardsAp[0];
    if (
      specEarthG !== undefined &&
      Math.abs(specEarthG - 9.8) > 1e-6 &&
      Math.abs(specEarthG - 10) > 1e-6
    ) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message: `${targetSyl.toUpperCase()} Equations Sheet specifies g = 9.8 m s^-2 (or 10 m s^-2 accepted), but scenarioSpec sets g = ${String(specEarthG)}`,
      });
    }
    if (proseG.mentions981) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message: `${targetSyl.toUpperCase()} question prose/solution states g = 9.81 m s^-2 instead of AP Equations Sheet value g = 9.8 m s^-2 (or 10 m s^-2)`,
      });
    }
  }

  // 6. Kelvin Offset Convention Check (`+ 273.2` NCUK-only vs `+ 273.15` CAIE / `+ 273` IB & AP)
  const normalizedFull = fullText.replace(/[\u2212\u2013]/g, "-");
  const thinSpaceSrc = String.raw`(?:\s|~|\\,|\\!)*`;
  const kelvinSubscriptSrc = String.raw`(?:_(?:\{(?:[^{}]|\{[^{}]*\})+\}|[A-Za-z0-9]+)|[0-9]+)?`;
  const celsiusUnitSrc = String.raw`(?:(?:°|\^\s*(?:\{\s*\\circ\s*\}|\\circ))${thinSpaceSrc}(?:\\(?:text|mathrm|rm)\s*\{\s*C\s*\}|C(?![A-Za-z]))|\bdeg(?:rees?)?\s*C\b)`;
  const kelvinUnitCsSrc = String.raw`(?:\\(?:text|mathrm|rm)\s*\{\s*K\s*\}|K\b)`;
  const hasThermalKelvinContext =
    /\b(?:kelvin|celsius|centigrade|temperature|ideal\s+gas|charles|boyle|gay[- ]lussac|pressure\s+law|thermodynamic|calorimetr|internal\s+energy|specific\s+heat|latent\s+heat)/i.test(
      normalizedFull,
    ) ||
    new RegExp(
      String.raw`(?:${celsiusUnitSrc}|\b\d+(?:\.\d+)?${thinSpaceSrc}${kelvinUnitCsSrc}|\bT${kelvinSubscriptSrc}\s*(?:\/\s*${kelvinUnitCsSrc}|\(\s*K\s*\))\s*=)`,
    ).test(normalizedFull);
  const usesExplicitOffset2732 =
    hasThermalKelvinContext &&
    (/[+−-]\s*273\.2(?!\d)/.test(normalizedFull) ||
      /\b273\.2\s*\+/.test(normalizedFull));

  const matchesExplicitKelvinOffset = (offsetSrc: string): boolean => {
    if (
      new RegExp(
        String.raw`\bT\s*(?:\/\s*${kelvinUnitCsSrc}|\(\s*K\s*\))\s*=\s*(?:θ|\\theta|T(?:\s*\/\s*${celsiusUnitSrc})?)\s*\+\s*${offsetSrc}`,
      ).test(normalizedFull)
    ) {
      return true;
    }
    if (!hasThermalKelvinContext) {
      return false;
    }
    const tempLhsC2K = String.raw`(?:\bT${kelvinSubscriptSrc}(?:\s*(?:\/\s*${kelvinUnitCsSrc}|\(\s*K\s*\)))?|\b[Tt]emperature\b)`;
    const celsiusOperand = String.raw`(?:(?:θ|\\theta)${kelvinSubscriptSrc}|T${kelvinSubscriptSrc}(?:\s*\/\s*${celsiusUnitSrc})?|-?\d+(?:\.\d+)?(?:${thinSpaceSrc}${celsiusUnitSrc})?)`;
    if (
      new RegExp(
        String.raw`${tempLhsC2K}\s*=\s*(?:${celsiusOperand}\s*\+\s*${offsetSrc}|${offsetSrc}\s*\+\s*${celsiusOperand})`,
      ).test(normalizedFull)
    ) {
      return true;
    }
    if (
      new RegExp(
        String.raw`-?\d+(?:\.\d+)?${thinSpaceSrc}${celsiusUnitSrc}\s*\+\s*${offsetSrc}|\b${offsetSrc}\s*\+\s*-?\d+(?:\.\d+)?${thinSpaceSrc}${celsiusUnitSrc}|-?\d+(?:\.\d+)?\s*\+\s*${offsetSrc}\s*=\s*\d+(?:\.\d+)?${thinSpaceSrc}${kelvinUnitCsSrc}`,
      ).test(normalizedFull)
    ) {
      return true;
    }
    if (
      new RegExp(
        String.raw`\(\s*(?:-?\d+(?:\.\d+)?(?:${thinSpaceSrc}${celsiusUnitSrc})?|(?:θ|\\theta)${kelvinSubscriptSrc})\s*\+\s*${offsetSrc}\s*\)|\(\s*${offsetSrc}\s*\+\s*(?:-?\d+(?:\.\d+)?(?:${thinSpaceSrc}${celsiusUnitSrc})?|(?:θ|\\theta)${kelvinSubscriptSrc})\s*\)`,
      ).test(normalizedFull)
    ) {
      return true;
    }
    const tempLhsK2C = String.raw`(?:(?:θ|\\theta)${kelvinSubscriptSrc}(?:\s*(?:\/\s*${celsiusUnitSrc}|\(\s*${celsiusUnitSrc}\s*\)))?|\bT${kelvinSubscriptSrc}\s*(?:\/\s*${celsiusUnitSrc}|\(\s*${celsiusUnitSrc}\s*\))|\bT_(?:\{\s*(?:\\(?:text|mathrm|rm)\s*\{\s*)?(?:C|c|cel|celsius)(?:\s*\})?\s*\}|(?:C|c)\b)|\b[Tt]emperature\b)`;
    const kelvinOperand = String.raw`(?:\bT${kelvinSubscriptSrc}|\d+(?:\.\d+)?(?:${thinSpaceSrc}${kelvinUnitCsSrc})?)`;
    return new RegExp(
      String.raw`${tempLhsK2C}\s*=\s*${kelvinOperand}\s*-\s*${offsetSrc}|\b\d+(?:\.\d+)?${thinSpaceSrc}${kelvinUnitCsSrc}\s*-\s*${offsetSrc}|\b\d+(?:\.\d+)?\s*-\s*${offsetSrc}\s*=\s*-?\d+(?:\.\d+)?${thinSpaceSrc}${celsiusUnitSrc}|\(\s*\d+(?:\.\d+)?\s*-\s*${offsetSrc}\s*\)${thinSpaceSrc}${celsiusUnitSrc}`,
    ).test(normalizedFull);
  };

  const usesExplicitIntegerOffset273Formula =
    matchesExplicitKelvinOffset(String.raw`273(?!\.\d|\d)`);
  const usesExplicitOffset27315Formula =
    matchesExplicitKelvinOffset(String.raw`273\.15(?!\d)`);
  const usesExplicitFormulaOffsetNon2732 =
    usesExplicitIntegerOffset273Formula || usesExplicitOffset27315Formula;

  const nonNcukBoards = [...checkedSyllabiSet].filter((s) => s !== "ncuk");
  if (usesExplicitOffset2732 && nonNcukBoards.length > 0) {
    issues.push({
      code: "kelvin-convention-mismatch",
      syllabus: nonNcukBoards[0],
      message: `Kelvin offset 273.2 is specific to the NCUK IFYPH005 Data Booklet and must not be used on ${nonNcukBoards.join(", ").toUpperCase()}`,
    });
  }
  if (
    checkedSyllabiSet.has("ncuk") &&
    usesExplicitFormulaOffsetNon2732
  ) {
    issues.push({
      code: "kelvin-convention-mismatch",
      syllabus: "ncuk",
      message:
        "NCUK IFYPH005 Data Booklet specifies T / K = θ / °C + 273.2, not + 273 or + 273.15 in explicit Celsius-to-Kelvin conversion formulas",
    });
  }
  if (
    checkedSyllabiSet.has("caie") &&
    usesExplicitIntegerOffset273Formula
  ) {
    issues.push({
      code: "kelvin-convention-mismatch",
      syllabus: "caie",
      message:
        "CAIE 9702 Data and Formulae sheet specifies T / K = T / °C + 273.15 (not integer + 273)",
    });
  }

  // 7. First Law of Thermodynamics Sign Convention & Exclusion Check
  //    - Work BY gas (`Q = ΔU + W` / `ΔU = Q - W`): 'ib', 'alevel'
  //    - Work ON gas (`ΔU = Q + W` / `ΔU = ΔQ + ΔW` / `ΔU = q + w`): 'ncuk', 'caie', 'ap2'
  //    - Excluded: 'edexcel-ial' (0/116 QPs), 'ap1'
  const statesWorkByGasFormula =
    /\bQ\s*=\s*(?:Δ|\\Delta)\s*U\s*\+\s*W\b|(?:(?<![A-Za-z0-9_])Δ|\\Delta\b)\s*U\s*=\s*(?:Δ|\\Delta)?\s*Q\s*-\s*(?:Δ|\\Delta)?\s*W\b|\bW\s*(?:is|=)[^.;\n]{0,35}\bwork\s+done\s+by\s+(?:the\s+)?(?:gas|system)\b/i.test(
      normalizedFull,
    );
  const statesWorkOnGasFormula =
    /(?:(?<![A-Za-z0-9_])Δ|\\Delta\b)\s*U\s*=\s*(?:(?:Δ|\\Delta)?\s*Q|q)\s*\+\s*(?:(?:Δ|\\Delta)?\s*W|w)\b|\b(?:W|w)\s*=\s*-\s*[pP]\s*(?:Δ|\\Delta)\s*V\b|\b(?:W|w)\s*(?:is|=)[^.;\n]{0,35}\bwork\s+done\s+on\s+(?:the\s+)?(?:gas|system)\b/i.test(
      normalizedFull,
    );

  if (
    checkedSyllabiSet.has("edexcel-ial") &&
    (statesWorkByGasFormula ||
      statesWorkOnGasFormula ||
      /\bfirst\s+law\s+of\s+thermodynamics\b/i.test(normalizedFull))
  ) {
    issues.push({
      code: "concept-excluded-from-syllabus",
      syllabus: "edexcel-ial",
      message:
        "Quantitative First Law of Thermodynamics (ΔU = Q ± W) and P-V cycle work are excluded from Pearson Edexcel IAL WPH15",
    });
  }

  const workOnBoards = (["ncuk", "caie", "ap2"] as const).filter((b) =>
    checkedSyllabiSet.has(b),
  );
  const workByBoards = (["ib", "alevel"] as const).filter((b) =>
    checkedSyllabiSet.has(b),
  );

  if (
    workOnBoards.length > 0 &&
    workByBoards.length > 0 &&
    (statesWorkByGasFormula || statesWorkOnGasFormula)
  ) {
    issues.push({
      code: "first-law-sign-mismatch",
      syllabus: workByBoards[0],
      message: `Item with explicit First Law formula cannot co-tag opposing work-sign boards (${workByBoards.join(", ").toUpperCase()} work BY gas vs ${workOnBoards.join(", ").toUpperCase()} work ON gas)`,
    });
  } else {
    if (
      workOnBoards.length > 0 &&
      statesWorkByGasFormula &&
      !statesWorkOnGasFormula
    ) {
      issues.push({
        code: "first-law-sign-mismatch",
        syllabus: workOnBoards[0],
        message: `${workOnBoards[0].toUpperCase()} defines the First Law of Thermodynamics as ΔU = Q + W (or ΔU = q + w) where +W is work done ON the system, contradicting Q = ΔU + W (work done BY the gas)`,
      });
    }
    if (
      workByBoards.length > 0 &&
      statesWorkOnGasFormula &&
      !statesWorkByGasFormula
    ) {
      issues.push({
        code: "first-law-sign-mismatch",
        syllabus: workByBoards[0],
        message: `${workByBoards[0].toUpperCase()} defines the First Law of Thermodynamics as Q = ΔU + W where +W = +PΔV is work done BY the gas, contradicting ΔU = Q + W / W = -PΔV`,
      });
    }
  }

  return {
    aligned: issues.length === 0,
    issues,
    checkedSyllabi: [...checkedSyllabiSet],
  };
}
