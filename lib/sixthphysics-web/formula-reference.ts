import { ALEVEL_PHYSICS_SYLLABUS } from '@/lib/constants/syllabi/a-level-physics';
import {
  AP1_EQUATIONS_SHEET_CONSTANTS,
  AP_PHYSICS_1_SYLLABUS,
} from '@/lib/constants/syllabi/ap-physics-1';
import {
  AP2_EQUATIONS_SHEET_CONSTANTS,
  AP_PHYSICS_2_SYLLABUS,
} from '@/lib/constants/syllabi/ap-physics-2';
import {
  CAIE_DATA_BOOKLET_CONSTANTS,
  CAIE_PHYSICS_SYLLABUS,
} from '@/lib/constants/syllabi/caie-physics';
import {
  EDEXCEL_IAL_DATA_BOOKLET_CONSTANTS,
  EDEXCEL_IAL_PHYSICS_SYLLABUS,
} from '@/lib/constants/syllabi/edexcel-ial-physics';
import { IB_PHYSICS_SYLLABUS } from '@/lib/constants/syllabi/ib-physics';
import {
  NCUK_DATA_BOOKLET_CONSTANTS,
  NCUK_PHYSICS_SYLLABUS,
} from '@/lib/constants/syllabi/ncuk-physics';
import type {
  EquationSpec,
  SyllabusId,
  SyllabusSpecificationCatalogue,
} from '@/lib/constants/syllabi/types';

export interface BookletConstantRow {
  symbolLatex: string;
  name: string;
  valueText: string;
  siUnit: string;
  highlight?: boolean;
}

export const IB_DATA_BOOKLET_CONSTANTS: readonly BookletConstantRow[] = [
  {
    symbolLatex: 'g',
    name: 'Acceleration of free fall (Earth surface)',
    valueText: '9.8',
    siUnit: 'm s⁻²',
    highlight: true,
  },
  {
    symbolLatex: 'G',
    name: 'Gravitational constant',
    valueText: '6.67 × 10⁻¹¹',
    siUnit: 'N m² kg⁻²',
  },
  {
    symbolLatex: 'c',
    name: 'Speed of light in vacuum',
    valueText: '3.00 × 10⁸',
    siUnit: 'm s⁻¹',
  },
  {
    symbolLatex: 'h',
    name: 'Planck constant',
    valueText: '6.63 × 10⁻³⁴',
    siUnit: 'J s',
  },
  {
    symbolLatex: 'e',
    name: 'Elementary charge',
    valueText: '1.60 × 10⁻¹⁹',
    siUnit: 'C',
  },
  {
    symbolLatex: '1\\,\\text{eV}',
    name: 'Electronvolt',
    valueText: '1.60 × 10⁻¹⁹',
    siUnit: 'J',
  },
  {
    symbolLatex: 'N_{\\text{A}}',
    name: 'Avogadro constant',
    valueText: '6.02 × 10²³',
    siUnit: 'mol⁻¹',
  },
  {
    symbolLatex: 'R',
    name: 'Gas constant',
    valueText: '8.31',
    siUnit: 'J K⁻¹ mol⁻¹',
  },
  {
    symbolLatex: 'k_{\\text{B}}',
    name: 'Boltzmann constant',
    valueText: '1.38 × 10⁻²³',
    siUnit: 'J K⁻¹',
  },
  {
    symbolLatex: '\\sigma',
    name: 'Stefan-Boltzmann constant',
    valueText: '5.67 × 10⁻⁸',
    siUnit: 'W m⁻² K⁻⁴',
  },
  {
    symbolLatex: 'S',
    name: 'Solar constant',
    valueText: '1.36 × 10³',
    siUnit: 'W m⁻²',
  },
  {
    symbolLatex: '\\lambda_{\\max}T',
    name: 'Wien displacement constant',
    valueText: '2.9 × 10⁻³',
    siUnit: 'm K',
  },
  {
    symbolLatex: 'k',
    name: 'Coulomb constant',
    valueText: '8.99 × 10⁹',
    siUnit: 'N m² C⁻²',
  },
  {
    symbolLatex: '\\varepsilon_0',
    name: 'Permittivity of free space',
    valueText: '8.85 × 10⁻¹²',
    siUnit: 'C² N⁻¹ m⁻²',
  },
  {
    symbolLatex: '\\mu_0',
    name: 'Permeability of free space',
    valueText: '4π × 10⁻⁷',
    siUnit: 'T m A⁻¹',
  },
  {
    symbolLatex: 'R_0',
    name: 'Fermi nuclear radius constant',
    valueText: '1.20 × 10⁻¹⁵',
    siUnit: 'm',
  },
  {
    symbolLatex: 'm_{\\text{e}}',
    name: 'Electron rest mass (0.000549 u · 0.511 MeV c⁻²)',
    valueText: '9.110 × 10⁻³¹',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'm_{\\text{p}}',
    name: 'Proton rest mass (1.007276 u · 938 MeV c⁻²)',
    valueText: '1.673 × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'm_{\\text{n}}',
    name: 'Neutron rest mass (1.008665 u · 939 MeV c⁻²)',
    valueText: '1.675 × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'u',
    name: 'Unified atomic mass unit (931.5 MeV c⁻²)',
    valueText: '1.661 × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: '1\\,\\text{AU}',
    name: 'Astronomical unit',
    valueText: '1.50 × 10¹¹',
    siUnit: 'm',
  },
  {
    symbolLatex: '1\\,\\text{ly}',
    name: 'Light year',
    valueText: '9.46 × 10¹⁵',
    siUnit: 'm',
  },
  {
    symbolLatex: '1\\,\\text{pc}',
    name: 'Parsec (3.26 ly)',
    valueText: '3.09 × 10¹⁶',
    siUnit: 'm',
  },
];

export const ALEVEL_DATA_BOOKLET_CONSTANTS: readonly BookletConstantRow[] = [
  {
    symbolLatex: 'g',
    name: 'Gravitational field strength / acceleration due to gravity',
    valueText: '9.81',
    siUnit: 'N kg⁻¹ (m s⁻²)',
    highlight: true,
  },
  {
    symbolLatex: 'c',
    name: 'Speed of light in vacuo',
    valueText: '3.00 × 10⁸',
    siUnit: 'm s⁻¹',
  },
  {
    symbolLatex: '\\mu_0',
    name: 'Permeability of free space',
    valueText: '4π × 10⁻⁷',
    siUnit: 'H m⁻¹',
  },
  {
    symbolLatex: '\\varepsilon_0',
    name: 'Permittivity of free space',
    valueText: '8.85 × 10⁻¹²',
    siUnit: 'F m⁻¹',
  },
  {
    symbolLatex: 'e',
    name: 'Magnitude of the charge of electron',
    valueText: '1.60 × 10⁻¹⁹',
    siUnit: 'C',
  },
  {
    symbolLatex: 'h',
    name: 'Planck constant',
    valueText: '6.63 × 10⁻³⁴',
    siUnit: 'J s',
  },
  {
    symbolLatex: 'G',
    name: 'Gravitational constant',
    valueText: '6.67 × 10⁻¹¹',
    siUnit: 'N m² kg⁻²',
  },
  {
    symbolLatex: 'N_{\\text{A}}',
    name: 'Avogadro constant',
    valueText: '6.02 × 10²³',
    siUnit: 'mol⁻¹',
  },
  {
    symbolLatex: 'R',
    name: 'Molar gas constant',
    valueText: '8.31',
    siUnit: 'J K⁻¹ mol⁻¹',
  },
  {
    symbolLatex: 'k',
    name: 'Boltzmann constant',
    valueText: '1.38 × 10⁻²³',
    siUnit: 'J K⁻¹',
  },
  {
    symbolLatex: '\\sigma',
    name: 'Stefan constant',
    valueText: '5.67 × 10⁻⁸',
    siUnit: 'W m⁻² K⁻⁴',
  },
  {
    symbolLatex: '\\alpha',
    name: 'Wien constant',
    valueText: '2.90 × 10⁻³',
    siUnit: 'm K',
  },
  {
    symbolLatex: 'm_{\\text{e}}',
    name: 'Electron rest mass (5.5 × 10⁻⁴ u)',
    valueText: '9.11 × 10⁻³¹',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'e/m_{\\text{e}}',
    name: 'Magnitude of electron charge/mass ratio',
    valueText: '1.76 × 10¹¹',
    siUnit: 'C kg⁻¹',
  },
  {
    symbolLatex: 'm_{\\text{p}}',
    name: 'Proton rest mass (1.00728 u)',
    valueText: '1.67(3) × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'e/m_{\\text{p}}',
    name: 'Proton charge/mass ratio',
    valueText: '9.58 × 10⁷',
    siUnit: 'C kg⁻¹',
  },
  {
    symbolLatex: 'm_{\\text{n}}',
    name: 'Neutron rest mass (1.00867 u)',
    valueText: '1.67(5) × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: 'u',
    name: 'Atomic mass unit (1 u = 931.5 MeV)',
    valueText: '1.661 × 10⁻²⁷',
    siUnit: 'kg',
  },
  {
    symbolLatex: '1\\,\\text{AU}',
    name: 'Astronomical unit',
    valueText: '1.50 × 10¹¹',
    siUnit: 'm',
  },
  {
    symbolLatex: '1\\,\\text{ly}',
    name: 'Light year',
    valueText: '9.46 × 10¹⁵',
    siUnit: 'm',
  },
  {
    symbolLatex: '1\\,\\text{pc}',
    name: 'Parsec (2.06 × 10⁵ AU = 3.26 ly)',
    valueText: '3.08 × 10¹⁶',
    siUnit: 'm',
  },
  {
    symbolLatex: 'H',
    name: 'Hubble constant (Option 3.9)',
    valueText: '65',
    siUnit: 'km s⁻¹ Mpc⁻¹',
  },
  {
    symbolLatex: 'I_0',
    name: 'Threshold of hearing (Option 3.10)',
    valueText: '1.0 × 10⁻¹²',
    siUnit: 'W m⁻²',
  },
];

export interface BookletReferenceNote {
  id: string;
  title: string;
  summary: string;
}

/**
 * Quick-reference SI metric multipliers, electromagnetic spectrum wavelength
 * orders of magnitude, unit conversions, and geometry/trigonometry identities
 * aligned with IB Physics numerical conventions.
 */
export const IB_DATA_BOOKLET_REFERENCE_NOTES: readonly BookletReferenceNote[] =
  [
    {
      id: 'ib-2025-si-prefixes',
      title: 'Metric (SI) Multipliers',
      summary:
        'T (10¹²), G (10⁹), M (10⁶), k (10³), c (10⁻²), m (10⁻³), μ (10⁻⁶), n (10⁻⁹), p (10⁻¹²), f (10⁻¹⁵).',
    },
    {
      id: 'ib-2025-em-spectrum',
      title: 'EM Spectrum Wavelength Orders of Magnitude',
      summary:
        'Radio (> 10⁻¹ m), Microwave (10⁻¹–10⁻³ m), Infrared (10⁻³–7 × 10⁻⁷ m), Visible (7 × 10⁻⁷–4 × 10⁻⁷ m), Ultraviolet (4 × 10⁻⁷–10⁻⁸ m), X-rays (10⁻⁸–10⁻¹² m), Gamma rays (< 10⁻¹² m).',
    },
    {
      id: 'ib-2025-units-conversions',
      title: 'Unit Conversions & Astronomical Scales',
      summary:
        '1 eV = 1.60 × 10⁻¹⁹ J; 1 u = 1.661 × 10⁻²⁷ kg = 931.5 MeV c⁻²; 1 kW h = 3.60 × 10⁶ J; 1 year = 3.16 × 10⁷ s; 1 AU = 1.50 × 10¹¹ m; 1 ly = 9.46 × 10¹⁵ m; 1 pc = 3.26 ly = 3.09 × 10¹⁶ m; T(K) = t(°C) + 273.',
    },
    {
      id: 'ib-2025-geometry',
      title: 'Geometry & Trigonometry',
      summary:
        'Circumference of circle = 2πr; area of circle = πr²; surface area of sphere = 4πr²; volume of sphere = 4/3 πr³; volume of cylinder = πr²h; 2π rad = 360°.',
    },
  ];

/**
 * Concise UK A-Level quick-reference geometry, astronomical body data,
 * particle rest energies, and quark/lepton property notes.
 */
export const ALEVEL_DATA_BOOKLET_REFERENCE_NOTES: readonly BookletReferenceNote[] =
  [
    {
      id: 'aqa-v17-geometry-astro',
      title: 'Geometry & Astronomical Data',
      summary:
        'arc length = rθ; circumference of circle = 2πr; area of circle = πr²; curved surface area of cylinder = 2πrh; surface area of sphere = 4πr²; volume of sphere = 4/3 πr³; Sun: M = 1.99 × 10³⁰ kg, R = 6.96 × 10⁸ m; Earth: M = 5.97 × 10²⁴ kg, R = 6.37 × 10⁶ m.',
    },
    {
      id: 'aqa-v17-particles-rest-energy',
      title: 'Particle Rest Energies (MeV)',
      summary:
        'γ, ν_e, ν_μ: 0; e±: 0.510999; μ±: 105.659; π±: 139.576; π⁰: 134.972; K±: 493.821; K⁰: 497.762; p: 938.257; n: 939.551.',
    },
    {
      id: 'aqa-v17-quarks-leptons',
      title: 'Quarks & Leptons',
      summary:
        'u (Q = +2/3 e, B = +1/3, S = 0), d (Q = −1/3 e, B = +1/3, S = 0), s (Q = −1/3 e, B = +1/3, S = −1); antiquarks have opposite signs. Leptons e⁻, ν_e, μ⁻, ν_μ: L = +1; antileptons e⁺, ν̄_e, μ⁺, ν̄_μ: L = −1.',
    },
  ];

const NCUK_SYMBOL_LATEX_MAP: Record<string, string> = {
  m_e: 'm_{\\text{e}}',
  m_p: 'm_{\\text{p}}',
  m_n: 'm_{\\text{n}}',
  '1 eV': '1\\,\\text{eV}',
  '1 atm': '1\\,\\text{atm}',
  ε_0: '\\varepsilon_0',
  μ_0: '\\mu_0',
  k_e: 'k_{\\text{e}}',
  k_B: 'k_{\\text{B}}',
  N_A: 'N_{\\text{A}}',
  σ: '\\sigma',
};

export const NCUK_MAPPED_CONSTANTS: readonly BookletConstantRow[] =
  NCUK_DATA_BOOKLET_CONSTANTS.map((row) => ({
    symbolLatex: NCUK_SYMBOL_LATEX_MAP[row.symbol] ?? row.symbol,
    name: row.name,
    valueText: row.valueText,
    siUnit: row.siUnit,
    highlight: row.symbol === 'g',
  }));

export const CAIE_MAPPED_CONSTANTS: readonly BookletConstantRow[] =
  CAIE_DATA_BOOKLET_CONSTANTS.map((row) => ({
    symbolLatex: NCUK_SYMBOL_LATEX_MAP[row.symbol] ?? row.symbol,
    name: row.name,
    valueText: row.valueText,
    siUnit: row.siUnit,
    highlight: row.symbol === 'g',
  }));

export const EDEXCEL_IAL_MAPPED_CONSTANTS: readonly BookletConstantRow[] =
  EDEXCEL_IAL_DATA_BOOKLET_CONSTANTS.map((row) => ({
    symbolLatex: NCUK_SYMBOL_LATEX_MAP[row.symbol] ?? row.symbol,
    name: row.name,
    valueText: row.valueText,
    siUnit: row.siUnit,
    highlight: row.symbol === 'g',
  }));

export const AP1_MAPPED_CONSTANTS: readonly BookletConstantRow[] =
  AP1_EQUATIONS_SHEET_CONSTANTS.map((row) => ({
    symbolLatex: NCUK_SYMBOL_LATEX_MAP[row.symbol] ?? row.symbol,
    name: row.name,
    valueText: row.valueText,
    siUnit: row.siUnit,
    highlight: row.symbol === 'g',
  }));

export const AP2_MAPPED_CONSTANTS: readonly BookletConstantRow[] =
  AP2_EQUATIONS_SHEET_CONSTANTS.map((row) => ({
    symbolLatex: NCUK_SYMBOL_LATEX_MAP[row.symbol] ?? row.symbol,
    name: row.name,
    valueText: row.valueText,
    siUnit: row.siUnit,
    highlight: row.symbol === 'g',
  }));

export const SYLLABUS_CATALOGUES: Record<
  SyllabusId,
  SyllabusSpecificationCatalogue
> = {
  ib: IB_PHYSICS_SYLLABUS,
  alevel: ALEVEL_PHYSICS_SYLLABUS,
  ncuk: NCUK_PHYSICS_SYLLABUS,
  caie: CAIE_PHYSICS_SYLLABUS,
  'edexcel-ial': EDEXCEL_IAL_PHYSICS_SYLLABUS,
  ap1: AP_PHYSICS_1_SYLLABUS,
  ap2: AP_PHYSICS_2_SYLLABUS,
};

export const SYLLABUS_CONSTANTS: Record<
  SyllabusId,
  readonly BookletConstantRow[]
> = {
  ib: IB_DATA_BOOKLET_CONSTANTS,
  alevel: ALEVEL_DATA_BOOKLET_CONSTANTS,
  ncuk: NCUK_MAPPED_CONSTANTS,
  caie: CAIE_MAPPED_CONSTANTS,
  'edexcel-ial': EDEXCEL_IAL_MAPPED_CONSTANTS,
  ap1: AP1_MAPPED_CONSTANTS,
  ap2: AP2_MAPPED_CONSTANTS,
};

export interface PaperFormulaGroup {
  topicId: string;
  topicCode: string;
  topicTitle: string;
  equations: EquationSpec[];
}

function equationMatchesPaperLevel(
  syllabus: SyllabusId,
  level: string | undefined,
  eq: EquationSpec
): boolean {
  if (!level || level.toLowerCase() === 'all') {
    return true;
  }
  const normalized = level.trim().toUpperCase();
  if (syllabus === 'ib') {
    if (normalized === 'SL') return eq.level === 'SL';
    return true; // HL includes both SL core and HL equations
  }
  if (syllabus === 'alevel') {
    if (normalized === 'Y12' || normalized === 'AS') return eq.level === 'Y12';
    return true; // Y13 includes both Y12 and Y13
  }
  if (syllabus === 'ncuk') {
    if (normalized === 'S1' || normalized === 'IFY-S1') {
      return eq.level === 'IFY-S1' || eq.level === 'IFY';
    }
    if (normalized === 'S2' || normalized === 'IFY-S2') {
      return eq.level === 'IFY-S2' || eq.level === 'IFY';
    }
    return true;
  }
  if (syllabus === 'caie') {
    if (normalized === 'AS') return eq.level === 'AS';
    return true; // A2 includes both AS and A2 equations
  }
  if (syllabus === 'edexcel-ial') {
    if (normalized === 'IAS' || normalized === 'AS') return eq.level === 'IAS';
    return true; // IA2 includes both IAS and IA2 equations
  }
  if (syllabus === 'ap1') {
    return eq.level === 'AP1';
  }
  if (syllabus === 'ap2') {
    return eq.level === 'AP2';
  }
  return true;
}

/**
 * Selects syllabus-accurate `inDataBooklet` equations matching the topics (and
 * optional specific subtopics such as a single AQA Paper 3 Option) appearing
 * on a generated exam paper, grouped by topic and capped cleanly so the
 * printed Data & Formulae sheet fits neatly on one page.
 */
export function selectBookletEquationsForPaper(
  syllabus: SyllabusId,
  level: string | undefined,
  topicIds: readonly string[],
  maxPerTopic?: number,
  subtopicIds?: readonly string[]
): PaperFormulaGroup[] {
  const catalogue = SYLLABUS_CATALOGUES[syllabus];
  if (!catalogue) return [];

  const defaultCap = syllabus === 'ib' ? 24 : 6;
  const requestedCap = maxPerTopic ?? defaultCap;

  const subtopicToParentTopic = new Map<string, string>();
  for (const topic of catalogue.topics) {
    for (const subtopic of topic.subtopics) {
      subtopicToParentTopic.set(subtopic.id, topic.id);
    }
  }

  const explicitSubtopicSet = new Set<string>(subtopicIds ?? []);
  const effectiveTopicSet = new Set<string>();

  for (const id of topicIds) {
    const parentTopicId = subtopicToParentTopic.get(id);
    if (parentTopicId) {
      explicitSubtopicSet.add(id);
      effectiveTopicSet.add(parentTopicId);
    } else {
      effectiveTopicSet.add(id);
    }
  }

  for (const subId of explicitSubtopicSet) {
    const parentTopicId = subtopicToParentTopic.get(subId);
    if (parentTopicId) {
      effectiveTopicSet.add(parentTopicId);
    }
  }

  const filterByTopic = effectiveTopicSet.size > 0;
  const groups: PaperFormulaGroup[] = [];

  for (const topic of catalogue.topics) {
    if (filterByTopic && !effectiveTopicSet.has(topic.id)) {
      continue;
    }

    const matchedSubtopics = topic.subtopics.filter((st) =>
      explicitSubtopicSet.has(st.id)
    );
    const subtopicsToScan =
      matchedSubtopics.length > 0 ? matchedSubtopics : topic.subtopics;

    const subtopicBuckets = subtopicsToScan.map((subtopic, subIdx) =>
      subtopic.equations
        .filter(
          (eq) =>
            eq.inDataBooklet && equationMatchesPaperLevel(syllabus, level, eq)
        )
        .map((eq, eqIdx) => ({ eq, subIdx, eqIdx }))
    );

    const effectiveCap =
      topic.isOption && matchedSubtopics.length === 1
        ? Math.max(requestedCap, 6)
        : requestedCap;

    // Allocate equations round-robin across matched subtopics so multi-subtopic
    // IB themes (A.1-A.5, B.1-B.5, C.1-C.5, D.1-D.4, E.1-E.5) never starve
    // later subtopics, then restore canonical subtopic order.
    const seenLatex = new Set<string>();
    const collectedEntries: Array<{
      eq: EquationSpec;
      subIdx: number;
      eqIdx: number;
    }> = [];
    const cursors = subtopicBuckets.map(() => 0);

    while (collectedEntries.length < effectiveCap) {
      let addedInRound = false;
      for (let bucketIdx = 0; bucketIdx < subtopicBuckets.length; bucketIdx += 1) {
        if (collectedEntries.length >= effectiveCap) break;
        const bucket = subtopicBuckets[bucketIdx];
        while (cursors[bucketIdx] < bucket.length) {
          const entry = bucket[cursors[bucketIdx]];
          cursors[bucketIdx] += 1;
          if (seenLatex.has(entry.eq.latex)) {
            continue;
          }
          seenLatex.add(entry.eq.latex);
          collectedEntries.push(entry);
          addedInRound = true;
          break;
        }
      }
      if (!addedInRound) break;
    }

    collectedEntries.sort((a, b) => a.subIdx - b.subIdx || a.eqIdx - b.eqIdx);
    const collected = collectedEntries.map((entry) => entry.eq);

    if (collected.length > 0) {
      const singleSelectedOption =
        topic.isOption && matchedSubtopics.length === 1
          ? matchedSubtopics[0]
          : null;
      groups.push({
        topicId: topic.id,
        topicCode: singleSelectedOption
          ? singleSelectedOption.code
          : topic.code,
        topicTitle: singleSelectedOption
          ? singleSelectedOption.title
          : topic.title,
        equations: collected,
      });
    }
  }

  return groups;
}

export type SixthPhysicsFormulaDomainId =
  | 'measurements'
  | 'mechanics'
  | 'thermal'
  | 'waves'
  | 'electricity'
  | 'fields'
  | 'quantum-nuclear'
  | 'astrophysics-applied';

export interface SixthPhysicsFormulaDomainInfo {
  id: SixthPhysicsFormulaDomainId;
  code: string;
  title: string;
}

export const SIXTHPHYSICS_FORMULA_DOMAINS: readonly SixthPhysicsFormulaDomainInfo[] =
  [
    {
      id: 'measurements',
      code: '01',
      title: 'Measurements, Uncertainties & Experimental Tools',
    },
    {
      id: 'mechanics',
      code: '02',
      title: 'Mechanics, Materials & Motion',
    },
    {
      id: 'thermal',
      code: '03',
      title: 'Thermal Physics & Ideal Gases',
    },
    {
      id: 'waves',
      code: '04',
      title: 'Oscillations, Waves & Optics',
    },
    {
      id: 'electricity',
      code: '05',
      title: 'Electricity, Circuits & Capacitors',
    },
    {
      id: 'fields',
      code: '06',
      title: 'Fields, Gravitation & Electromagnetism',
    },
    {
      id: 'quantum-nuclear',
      code: '07',
      title: 'Atomic, Quantum & Nuclear Physics',
    },
    {
      id: 'astrophysics-applied',
      code: '08',
      title: 'Relativity, Astrophysics & Applied Physics',
    },
  ];

const SUBTOPIC_OR_TOPIC_DOMAIN_MAP: Readonly<
  Record<string, SixthPhysicsFormulaDomainId>
> = {
  // Measurements & tools
  'ib-tools': 'measurements',
  'ib-tools-measurement-uncertainties': 'measurements',
  'alevel-sec1-measurements-errors': 'measurements',
  'alevel-3-1-si-uncertainties-estimation': 'measurements',
  'ncuk-ac1': 'measurements',
  'ncuk-ac1-1': 'measurements',
  'ncuk-ac1-2': 'measurements',
  'ncuk-ac1-3': 'measurements',
  // Mechanics & materials
  'ib-theme-a': 'mechanics',
  'ib-a1-kinematics': 'mechanics',
  'ib-a2-forces-momentum': 'mechanics',
  'ib-a3-work-energy-power': 'mechanics',
  'ib-a4-rigid-body-mechanics': 'mechanics',
  'alevel-sec4-mechanics-materials': 'mechanics',
  'alevel-3-4-1-force-energy-momentum': 'mechanics',
  'alevel-3-4-2-materials-young-modulus': 'mechanics',
  'alevel-3-11-engineering-physics': 'mechanics',
  'ncuk-ac2': 'mechanics',
  'ncuk-ac2-1': 'mechanics',
  'ncuk-ac2-2': 'mechanics',
  'ncuk-ac2-3': 'mechanics',
  'ncuk-ac2-4': 'mechanics',
  'ncuk-ac2-5': 'mechanics',
  'ncuk-ac2-6': 'mechanics',
  'ncuk-ac3-1': 'mechanics',
  'ncuk-ac3-2': 'mechanics',
  // Thermal physics & gases
  'ib-theme-b': 'thermal',
  'ib-b1-thermal-energy-transfers': 'thermal',
  'ib-b2-greenhouse-effect': 'thermal',
  'ib-b3-gas-laws': 'thermal',
  'ib-b4-thermodynamics': 'thermal',
  'alevel-3-6-2-thermal-physics': 'thermal',
  'ncuk-ac3': 'thermal',
  'ncuk-ac3-3': 'thermal',
  'ncuk-ac3-4': 'thermal',
  // Oscillations, waves & optics
  'ib-theme-c': 'waves',
  'ib-c1-shm': 'waves',
  'ib-c2-wave-model': 'waves',
  'ib-c3-wave-phenomena': 'waves',
  'ib-c4-standing-waves-resonance': 'waves',
  'ib-c5-doppler-effect': 'waves',
  'alevel-sec3-waves': 'waves',
  'alevel-3-3-1-progressive-stationary-waves': 'waves',
  'alevel-3-3-2-refraction-diffraction-interference': 'waves',
  'alevel-3-6-1-periodic-motion-shm': 'waves',
  'ncuk-ac6': 'waves',
  'ncuk-ac6-1': 'waves',
  'ncuk-ac6-2': 'waves',
  'ncuk-ac6-3': 'waves',
  'ncuk-ac6-4': 'waves',
  'ncuk-ac6-5': 'waves',
  // Electricity, circuits & capacitors
  'ib-b5-current-circuits': 'electricity',
  'alevel-sec5-electricity': 'electricity',
  'alevel-3-5-1-current-electricity': 'electricity',
  'alevel-3-7-4-capacitance': 'electricity',
  'alevel-3-13-electronics': 'electricity',
  'ncuk-ac4': 'electricity',
  'ncuk-ac4-1': 'electricity',
  'ncuk-ac4-2': 'electricity',
  'ncuk-ac4-3': 'electricity',
  'ncuk-ac4-4': 'electricity',
  // Fields, gravitation & electromagnetism
  'ib-theme-d': 'fields',
  'ib-d1-gravitational-fields': 'fields',
  'ib-d2-electric-magnetic-fields': 'fields',
  'ib-d3-motion-em-fields': 'fields',
  'ib-d4-induction': 'fields',
  'alevel-sec7-fields-consequences': 'fields',
  'alevel-3-7-2-gravitational-fields': 'fields',
  'alevel-3-7-3-electric-fields': 'fields',
  'alevel-3-7-5-magnetic-fields-induction-ac': 'fields',
  'ncuk-ac4-5': 'fields',
  'ncuk-ac4-6': 'fields',
  'ncuk-ac5-1': 'fields',
  // Atomic, quantum & nuclear
  'ib-theme-e': 'quantum-nuclear',
  'ib-e1-structure-atom': 'quantum-nuclear',
  'ib-e2-quantum-physics': 'quantum-nuclear',
  'ib-e3-radioactive-decay': 'quantum-nuclear',
  'ib-e4-fission': 'quantum-nuclear',
  'alevel-sec2-particles-radiation': 'quantum-nuclear',
  'alevel-3-2-1-particles-quarks': 'quantum-nuclear',
  'alevel-3-2-2-quantum-phenomena': 'quantum-nuclear',
  'alevel-sec8-nuclear-physics': 'quantum-nuclear',
  'alevel-3-8-nuclear-decay-energy': 'quantum-nuclear',
  'ncuk-ac7': 'quantum-nuclear',
  'ncuk-ac7-1': 'quantum-nuclear',
  'ncuk-ac7-2': 'quantum-nuclear',
  'ncuk-ac7-3': 'quantum-nuclear',
  'ncuk-ac8': 'quantum-nuclear',
  'ncuk-ac8-1': 'quantum-nuclear',
  'ncuk-ac8-2': 'quantum-nuclear',
  'ncuk-ac8-3': 'quantum-nuclear',
  // Relativity, astrophysics & applied options
  'ib-a5-galilean-special-relativity': 'astrophysics-applied',
  'ib-e5-fusion-stars': 'astrophysics-applied',
  'alevel-3-9-astrophysics': 'astrophysics-applied',
  'alevel-3-10-medical-physics': 'astrophysics-applied',
  'alevel-3-12-turning-points': 'astrophysics-applied',
  'ncuk-ac5': 'astrophysics-applied',
  'ncuk-ac5-2': 'astrophysics-applied',
  'ncuk-ac5-3': 'astrophysics-applied',
};

let cachedEquationDomainMap: Map<string, SixthPhysicsFormulaDomainId> | null =
  null;

function getEquationDomainLookup(): Map<string, SixthPhysicsFormulaDomainId> {
  if (cachedEquationDomainMap) {
    return cachedEquationDomainMap;
  }
  const map = new Map<string, SixthPhysicsFormulaDomainId>();
  for (const catalogue of Object.values(SYLLABUS_CATALOGUES)) {
    for (const topic of catalogue.topics) {
      for (const subtopic of topic.subtopics) {
        const domainId = getSixthPhysicsDomainIdForSubtopic(
          subtopic.id,
          topic.id
        );
        for (const eq of subtopic.equations) {
          map.set(eq.id, domainId);
        }
      }
    }
  }
  cachedEquationDomainMap = map;
  return map;
}

export function getSixthPhysicsDomainIdForSubtopic(
  subtopicId: string,
  topicId?: string
): SixthPhysicsFormulaDomainId {
  const direct = SUBTOPIC_OR_TOPIC_DOMAIN_MAP[subtopicId];
  if (direct) return direct;
  if (topicId && SUBTOPIC_OR_TOPIC_DOMAIN_MAP[topicId]) {
    return SUBTOPIC_OR_TOPIC_DOMAIN_MAP[topicId];
  }
  const probe = `${subtopicId} ${topicId ?? ''}`.toLowerCase();
  if (probe.includes('uncert') || probe.includes('tool') || probe.includes('3-1-')) {
    return 'measurements';
  }
  if (probe.includes('circuit') || probe.includes('capacit') || probe.includes('electr')) {
    return 'electricity';
  }
  if (probe.includes('therm') || probe.includes('gas') || probe.includes('greenhouse')) {
    return 'thermal';
  }
  if (probe.includes('wave') || probe.includes('shm') || probe.includes('doppler')) {
    return 'waves';
  }
  if (probe.includes('field') || probe.includes('grav') || probe.includes('induct')) {
    return 'fields';
  }
  if (probe.includes('astro') || probe.includes('star') || probe.includes('relativ') || probe.includes('medical') || probe.includes('turning')) {
    return 'astrophysics-applied';
  }
  if (probe.includes('quant') || probe.includes('nucl') || probe.includes('atom') || probe.includes('quark') || probe.includes('decay')) {
    return 'quantum-nuclear';
  }
  return 'mechanics';
}

export interface SixthPhysicsDomainEquationEntry {
  equation: EquationSpec;
  subtopicId: string;
  subtopicCode: string;
  subtopicTitle: string;
  topicId: string;
  topicCode: string;
  topicTitle: string;
}

export interface SixthPhysicsFormulaDomainGroup {
  domainId: SixthPhysicsFormulaDomainId;
  domainCode: string;
  domainTitle: string;
  entries: SixthPhysicsDomainEquationEntry[];
}

export function groupEquationsBySixthPhysicsDomain(
  entries: readonly SixthPhysicsDomainEquationEntry[]
): SixthPhysicsFormulaDomainGroup[] {
  const buckets = new Map<
    SixthPhysicsFormulaDomainId,
    SixthPhysicsDomainEquationEntry[]
  >();
  for (const domain of SIXTHPHYSICS_FORMULA_DOMAINS) {
    buckets.set(domain.id, []);
  }
  for (const entry of entries) {
    const domainId = getSixthPhysicsDomainIdForSubtopic(
      entry.subtopicId,
      entry.topicId
    );
    buckets.get(domainId)?.push(entry);
  }
  return SIXTHPHYSICS_FORMULA_DOMAINS.map((domain) => ({
    domainId: domain.id,
    domainCode: domain.code,
    domainTitle: domain.title,
    entries: buckets.get(domain.id) ?? [],
  })).filter((group) => group.entries.length > 0);
}

/**
 * Regroups paper-selected equations into SixthPhysics's physics-discipline
 * domains so printed quick-reference sheets do not reproduce official board
 * data-booklet page layouts or section sequences.
 */
export function groupPaperFormulaGroupsBySixthPhysicsDomain(
  groups: readonly PaperFormulaGroup[]
): PaperFormulaGroup[] {
  const lookup = getEquationDomainLookup();
  const domainBuckets = new Map<SixthPhysicsFormulaDomainId, EquationSpec[]>();
  const seenLatexByDomain = new Map<SixthPhysicsFormulaDomainId, Set<string>>();

  for (const domain of SIXTHPHYSICS_FORMULA_DOMAINS) {
    domainBuckets.set(domain.id, []);
    seenLatexByDomain.set(domain.id, new Set());
  }

  for (const group of groups) {
    for (const eq of group.equations) {
      const domainId =
        lookup.get(eq.id) ?? getSixthPhysicsDomainIdForSubtopic(group.topicId);
      const seen = seenLatexByDomain.get(domainId);
      if (seen?.has(eq.latex)) continue;
      seen?.add(eq.latex);
      domainBuckets.get(domainId)?.push(eq);
    }
  }

  return SIXTHPHYSICS_FORMULA_DOMAINS.map((domain) => ({
    topicId: `domain-${domain.id}`,
    topicCode: domain.code,
    topicTitle: domain.title,
    equations: domainBuckets.get(domain.id) ?? [],
  })).filter((group) => group.equations.length > 0);
}
