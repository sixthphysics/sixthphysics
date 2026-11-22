import {
  ALEVEL_PHYSICS_SYLLABUS,
  IB_PHYSICS_SYLLABUS,
  NCUK_DATA_BOOKLET_CONSTANTS,
  NCUK_PHYSICS_SYLLABUS,
  type EquationSpec,
  type SyllabusId,
  type SyllabusSpecificationCatalogue,
} from '@/lib/constants/syllabi';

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
 * Official IB Physics 2025 Data Booklet reference notes: SI metric multipliers,
 * electromagnetic spectrum wavelength orders of magnitude, unit conversions,
 * and geometry/trigonometry identities.
 */
export const IB_DATA_BOOKLET_REFERENCE_NOTES: readonly BookletReferenceNote[] =
  [
    {
      id: 'ib-2025-si-prefixes',
      title: 'Metric (SI) Multipliers (2025 Booklet)',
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
 * Concise AQA Data and Formulae Sheet v1.7 (pp. 1–2) geometry, astronomical
 * body data, particle rest energies, and quark/lepton property notes.
 */
export const ALEVEL_DATA_BOOKLET_REFERENCE_NOTES: readonly BookletReferenceNote[] =
  [
    {
      id: 'aqa-v17-geometry-astro',
      title: 'Geometry & Astronomical Data (v1.7 p.1)',
      summary:
        'arc length = rθ; circumference of circle = 2πr; area of circle = πr²; curved surface area of cylinder = 2πrh; surface area of sphere = 4πr²; volume of sphere = 4/3 πr³; Sun: M = 1.99 × 10³⁰ kg, R = 6.96 × 10⁸ m; Earth: M = 5.97 × 10²⁴ kg, R = 6.37 × 10⁶ m.',
    },
    {
      id: 'aqa-v17-particles-rest-energy',
      title: 'Particle Rest Energies (v1.7 p.2 · MeV)',
      summary:
        'γ, ν_e, ν_μ: 0; e±: 0.510999; μ±: 105.659; π±: 139.576; π⁰: 134.972; K±: 493.821; K⁰: 497.762; p: 938.257; n: 939.551.',
    },
    {
      id: 'aqa-v17-quarks-leptons',
      title: 'Quarks & Leptons (v1.7 p.2)',
      summary:
        'u (Q = +2/3 e, B = +1/3, S = 0), d (Q = −1/3 e, B = +1/3, S = 0), s (Q = −1/3 e, B = +1/3, S = −1); antiquarks have opposite signs. Leptons e⁻, ν_e, μ⁻, ν_μ: L = +1; antileptons e⁺, ν̄_e, μ⁺, ν̄_μ: L = −1.',
    },
  ];

const NCUK_SYMBOL_LATEX_MAP: Record<string, string> = {
  m_e: 'm_{\\text{e}}',
  m_p: 'm_{\\text{p}}',
  m_n: 'm_{\\text{n}}',
  '1 eV': '1\\,\\text{eV}',
  ε_0: '\\varepsilon_0',
  k_e: 'k_{\\text{e}}',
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

export const SYLLABUS_CATALOGUES: Record<
  SyllabusId,
  SyllabusSpecificationCatalogue
> = {
  ib: IB_PHYSICS_SYLLABUS,
  alevel: ALEVEL_PHYSICS_SYLLABUS,
  ncuk: NCUK_PHYSICS_SYLLABUS,
};

export const SYLLABUS_CONSTANTS: Record<
  SyllabusId,
  readonly BookletConstantRow[]
> = {
  ib: IB_DATA_BOOKLET_CONSTANTS,
  alevel: ALEVEL_DATA_BOOKLET_CONSTANTS,
  ncuk: NCUK_MAPPED_CONSTANTS,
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
