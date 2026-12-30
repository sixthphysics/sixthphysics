import { ALEVEL_OPTION_SUBTOPIC_IDS } from './alevel-levels';
import { filterIndexRows } from './client-loader';
import {
  isExcludedFromIbPublicBank,
  isIbPaper1bEligible,
  isStrongIbPaper1bRow,
} from './ib-levels';
import {
  ALEVEL_PAPER1_SUBTOPIC_IDS,
  ALEVEL_PAPER2_SUBTOPIC_IDS,
  assembleOfficialAlevelBlueprint,
  assembleOfficialIbBlueprint,
  assembleOfficialNcukBlueprint,
  isAqaExcludedCrossboardRow,
  isOfficialAlevelBlueprintId,
  isOfficialIbBlueprintId,
  isOfficialNcukBlueprintId,
  type OfficialAlevelBlueprintId,
  type OfficialIbBlueprintId,
  type OfficialNcukBlueprintId,
} from './mock-builder';
import type {
  MockPaperFormatMode,
  MockPaperSession,
  PublicBankManifest,
  PublicQuestionIndexRow,
  QuestionDifficulty,
  SyllabusId,
} from './types';

export type ExamPaperDensity = 'exam-lines' | 'compact';
export type ExamPaperPageSize = 'a4' | 'letter';
export type ExamPaperPrintMode = 'paper' | 'markscheme' | 'both';
export type ExamPaperDifficultyMix =
  | 'exam-mix'
  | 'foundation'
  | 'standard'
  | 'higher';

export interface ExamPaperPreset {
  id: string;
  syllabus: SyllabusId;
  shortTitle: string;
  paperLabel: string;
  description: string;
  badgeLabel: string;
  formatMode: MockPaperFormatMode;
  level?: string;
  mcqCount: number;
  structuredCount: number;
  targetTotalMarks?: number;
  durationMinutes: number;
  recommended?: boolean;
}

export interface ExamPaperBuildRequest {
  syllabus: SyllabusId;
  level?: string;
  presetId?: string;
  formatMode: MockPaperFormatMode;
  mcqCount: number;
  structuredCount: number;
  difficultyMix: ExamPaperDifficultyMix;
  topicIds?: string[];
  durationMinutes?: number;
  autoDuration?: boolean;
  seed?: number;
  excludeQuestionIds?: string[];
}

export interface ExamPaperOptions {
  title: string;
  customTitleEdited: boolean;
  subtitle: string;
  institutionLabel: string;
  includeCoverSheet: boolean;
  includeFormulaSheet: boolean;
  includeMcqBubbleSheet: boolean;
  includeDistractorNotes: boolean;
  density: ExamPaperDensity;
  pageSize: ExamPaperPageSize;
}

export interface ExamPaperDraft {
  draftId: string;
  paperCode: string;
  syllabus: SyllabusId;
  level: string;
  presetId?: string;
  formatMode: MockPaperFormatMode;
  difficultyMix: ExamPaperDifficultyMix;
  topicIds: string[];
  seed: number;
  questionRows: PublicQuestionIndexRow[];
  mcqRows: PublicQuestionIndexRow[];
  structuredRows: PublicQuestionIndexRow[];
  totalMarks: number;
  mcqMarks: number;
  structuredMarks: number;
  durationMinutes: number;
  autoDuration: boolean;
  estimatedPaperPages: number;
  createdAt: string;
}

export interface OfficialExamSectionHeader {
  title: string;
  questionRange: string;
  marks: number;
}

export interface SyllabusExamMetadata {
  syllabus: SyllabusId;
  boardMasthead: string;
  subjectTitle: string;
  levelBadge: string;
  specSubtitle: string;
  gravityText: string;
  dataBookletName: string;
  sectionATitle: string;
  sectionBTitle: string;
  /** True for official AQA papers (7407/2, 7408/1, 7408/2, etc.) where Structured questions appear FIRST and MCQs SECOND. */
  structuredFirst?: boolean;
  officialSections?: readonly OfficialExamSectionHeader[];
  materials: string[];
  instructions: string[];
  formatMarkTag: (marks: number) => string;
}

export const EXAM_PAPER_PRESETS: readonly ExamPaperPreset[] = [
  // IB Physics (First Assessment 2025)
  {
    id: 'ib-pdf-full-mock',
    syllabus: 'ib',
    shortTitle: 'Full Practice Paper',
    paperLabel: 'Mixed Paper 1A + 2',
    description:
      'Balanced mix of Paper 1A multiple-choice and Paper 2 structured multipart questions across Themes A–E.',
    badgeLabel: '12 MCQ + 4 Struct',
    formatMode: 'mixed',
    mcqCount: 12,
    structuredCount: 4,
    durationMinutes: 50,
    recommended: true,
  },
  {
    id: 'ib-sl-paper1-official',
    syllabus: 'ib',
    shortTitle: 'IB SL Paper 1 (1A + 1B)',
    paperLabel: 'SL Paper 1 (1A + 1B) · 45 marks',
    description:
      'Official IB 2025 SL Paper 1 combined sitting (Tools & Themes A–E): 25×1m Paper 1A MCQs plus ~20m Paper 1B Data-Based & Experimental questions.',
    badgeLabel: '45 marks · 90 min',
    formatMode: 'mixed',
    level: 'SL',
    mcqCount: 25,
    structuredCount: 4,
    targetTotalMarks: 45,
    durationMinutes: 90,
  },
  {
    id: 'ib-hl-paper1-official',
    syllabus: 'ib',
    shortTitle: 'IB HL Paper 1 (1A + 1B)',
    paperLabel: 'HL Paper 1 (1A + 1B) · 60 marks',
    description:
      'Official IB 2025 HL Paper 1 combined sitting (SL core + AHL): 40×1m Paper 1A MCQs plus ~20m Paper 1B Data-Based & Experimental questions.',
    badgeLabel: '60 marks · 120 min',
    formatMode: 'mixed',
    level: 'HL',
    mcqCount: 40,
    structuredCount: 4,
    targetTotalMarks: 60,
    durationMinutes: 120,
  },
  {
    id: 'ib-sl-paper1b-official',
    syllabus: 'ib',
    shortTitle: 'IB SL Paper 1B Data-Based',
    paperLabel: 'SL Paper 1B · 20 marks',
    description:
      'Official IB 2025 SL Paper 1B experimental design, uncertainty propagation, error bars, and graphical data-analysis booklet (~20 marks).',
    badgeLabel: '20 marks · 45 min',
    formatMode: 'structured',
    level: 'SL',
    mcqCount: 0,
    structuredCount: 4,
    targetTotalMarks: 20,
    durationMinutes: 45,
  },
  {
    id: 'ib-hl-paper1b-official',
    syllabus: 'ib',
    shortTitle: 'IB HL Paper 1B Data-Based',
    paperLabel: 'HL Paper 1B · 20 marks',
    description:
      'Official IB 2025 HL Paper 1B experimental design, log-linearization, error bars, and graphical data-analysis booklet (~20 marks).',
    badgeLabel: '20 marks · 45 min',
    formatMode: 'structured',
    level: 'HL',
    mcqCount: 0,
    structuredCount: 4,
    targetTotalMarks: 20,
    durationMinutes: 45,
  },
  {
    id: 'ib-sl-paper2-official',
    syllabus: 'ib',
    shortTitle: 'IB SL Paper 2',
    paperLabel: 'SL Paper 2 · 55 marks',
    description:
      'Official IB 2025 SL Paper 2 blueprint (Themes A–E): short-answer and extended-response structured questions totalling ~55 marks.',
    badgeLabel: '55 marks · 90 min',
    formatMode: 'structured',
    level: 'SL',
    mcqCount: 0,
    structuredCount: 10,
    targetTotalMarks: 55,
    durationMinutes: 90,
  },
  {
    id: 'ib-hl-paper2-official',
    syllabus: 'ib',
    shortTitle: 'IB HL Paper 2',
    paperLabel: 'HL Paper 2 · 90 marks',
    description:
      'Official IB 2025 HL Paper 2 blueprint (SL core + AHL Themes A–E): short-answer and extended-response structured questions totalling ~90 marks.',
    badgeLabel: '90 marks · 150 min',
    formatMode: 'structured',
    level: 'HL',
    mcqCount: 0,
    structuredCount: 16,
    targetTotalMarks: 90,
    durationMinutes: 150,
  },
  {
    id: 'ib-pdf-paper1a',
    syllabus: 'ib',
    shortTitle: 'Paper 1A · MCQs',
    paperLabel: 'Paper 1A',
    description:
      '20 multiple-choice questions with a printable A/B/C/D answer grid and g = 9.8 m s⁻² conventions.',
    badgeLabel: '20 MCQs · 30 min',
    formatMode: 'mcq',
    mcqCount: 20,
    structuredCount: 0,
    durationMinutes: 30,
  },
  {
    id: 'ib-pdf-paper2',
    syllabus: 'ib',
    shortTitle: 'Paper 2 · Structured',
    paperLabel: 'Paper 2',
    description:
      '5 extended multipart questions with ruled answer lines and full M1/A1 examiner mark schemes.',
    badgeLabel: '5 Qs · 40 min',
    formatMode: 'structured',
    mcqCount: 0,
    structuredCount: 5,
    durationMinutes: 40,
  },
  {
    id: 'ib-pdf-topic-quiz',
    syllabus: 'ib',
    shortTitle: 'Quick Revision Test',
    paperLabel: 'Short Assessment',
    description:
      'Compact 25-minute classroom quiz or homework check combining 6 MCQs and 2 structured questions.',
    badgeLabel: '8 Qs · 25 min',
    formatMode: 'mixed',
    mcqCount: 6,
    structuredCount: 2,
    durationMinutes: 25,
  },

  // UK A-Level Physics (DfE Core + AQA 7407/7408)
  {
    id: 'alevel-pdf-paper1',
    syllabus: 'alevel',
    shortTitle: 'Core Mock Paper',
    paperLabel: 'Sections A & B',
    description:
      'Authentic UK A-Level booklet combining structured written problems and synoptic multiple-choice items.',
    badgeLabel: '12 MCQ + 4 Struct',
    formatMode: 'mixed',
    mcqCount: 12,
    structuredCount: 4,
    durationMinutes: 50,
    recommended: true,
  },
  {
    id: 'alevel-as-paper1-official',
    syllabus: 'alevel',
    shortTitle: 'AQA AS Paper 1 (7407/1)',
    paperLabel: 'AS Paper 1 (7407/1) · 70 marks',
    description:
      'Official AQA 7407/1 AS blueprint (Sections 1–5, Year 12): short and long structured questions totalling ~70 marks.',
    badgeLabel: '70 marks · 90 min',
    formatMode: 'structured',
    level: 'Y12',
    mcqCount: 0,
    structuredCount: 12,
    targetTotalMarks: 70,
    durationMinutes: 90,
  },
  {
    id: 'alevel-as-paper2-official',
    syllabus: 'alevel',
    shortTitle: 'AQA AS Paper 2 (7407/2)',
    paperLabel: 'AS Paper 2 (7407/2) · 70 marks',
    description:
      'Official AQA 7407/2 AS blueprint (Sections 1–5, Year 12): Practical/Data Analysis (~20m), Synoptic Structured (~20m), and 30×1m MCQs.',
    badgeLabel: '70 marks · 90 min',
    formatMode: 'mixed',
    level: 'Y12',
    mcqCount: 30,
    structuredCount: 8,
    targetTotalMarks: 70,
    durationMinutes: 90,
  },
  {
    id: 'alevel-a2-paper1-official',
    syllabus: 'alevel',
    shortTitle: 'AQA A-Level Paper 1 (7408/1)',
    paperLabel: 'Paper 1 (7408/1) · 85 marks',
    description:
      'Official AQA 7408/1 blueprint (Sections 1–5 & 6.1 Periodic Motion): ~60m structured questions plus 25×1m MCQs.',
    badgeLabel: '85 marks · 120 min',
    formatMode: 'mixed',
    level: 'Y13',
    mcqCount: 25,
    structuredCount: 10,
    targetTotalMarks: 85,
    durationMinutes: 120,
  },
  {
    id: 'alevel-a2-paper2-official',
    syllabus: 'alevel',
    shortTitle: 'AQA A-Level Paper 2 (7408/2)',
    paperLabel: 'Paper 2 (7408/2) · 85 marks',
    description:
      'Official AQA 7408/2 blueprint (Sections 6.2 Thermal, 7 Fields & 8 Nuclear): ~60m structured questions plus 25×1m MCQs.',
    badgeLabel: '85 marks · 120 min',
    formatMode: 'mixed',
    level: 'Y13',
    mcqCount: 25,
    structuredCount: 10,
    targetTotalMarks: 85,
    durationMinutes: 120,
  },
  {
    id: 'alevel-a2-paper3-official',
    syllabus: 'alevel',
    shortTitle: 'AQA A-Level Paper 3 (7408/3)',
    paperLabel: 'Paper 3 (7408/3) · 80 marks',
    description:
      'Official AQA 7408/3 blueprint: Section A Practical Skills & Data Analysis (~45m) plus Section B single Option topic (3.9–3.13, ~35m).',
    badgeLabel: '80 marks · 120 min',
    formatMode: 'structured',
    level: 'Y13',
    mcqCount: 0,
    structuredCount: 14,
    targetTotalMarks: 80,
    durationMinutes: 120,
  },
  {
    id: 'alevel-pdf-structured',
    syllabus: 'alevel',
    shortTitle: 'Structured Paper',
    paperLabel: 'Section A Written',
    description:
      '5 multi-step written calculations and derivations with Examiner Use cover table and lined space.',
    badgeLabel: '5 Qs · 40 min',
    formatMode: 'structured',
    mcqCount: 0,
    structuredCount: 5,
    durationMinutes: 40,
  },
  {
    id: 'alevel-pdf-mcq',
    syllabus: 'alevel',
    shortTitle: 'Multiple-Choice Sprint',
    paperLabel: 'Section B MCQs',
    description:
      '20 synoptic A-Level multiple-choice questions with detachable bubble sheet and g = 9.81 m s⁻².',
    badgeLabel: '20 MCQs · 30 min',
    formatMode: 'mcq',
    mcqCount: 20,
    structuredCount: 0,
    durationMinutes: 30,
  },
  {
    id: 'alevel-pdf-topic-quiz',
    syllabus: 'alevel',
    shortTitle: 'Quick Topic Test',
    paperLabel: 'Short Assessment',
    description:
      '25-minute end-of-topic test with 6 MCQs and 2 structured problems, ideal for class or homework.',
    badgeLabel: '8 Qs · 25 min',
    formatMode: 'mixed',
    mcqCount: 6,
    structuredCount: 2,
    durationMinutes: 25,
  },

  // NCUK International Foundation Year (IFYPH005)
  {
    id: 'ncuk-pdf-full-exam',
    syllabus: 'ncuk',
    shortTitle: 'IFY Exam Paper',
    paperLabel: 'Section A + Section B',
    description:
      'Full IFYPH005 mock paper combining Section A MCQs and Section B structured questions across AC1–AC8.',
    badgeLabel: '15 MCQ + 4 Struct',
    formatMode: 'mixed',
    mcqCount: 15,
    structuredCount: 4,
    durationMinutes: 55,
    recommended: true,
  },
  {
    id: 'ncuk-eos1-official',
    syllabus: 'ncuk',
    shortTitle: 'NCUK IFY EoS1 Exam',
    paperLabel: 'IFYPH005 EoS1 · 60 marks',
    description:
      'Official Semester 1 blueprint (AC1–AC4.4): 10 MCQs, 5×2m short, 5×4m application, and 2×10m longer structured questions.',
    badgeLabel: '60 marks · 90 min',
    formatMode: 'mixed',
    level: 'IFY-S1',
    mcqCount: 10,
    structuredCount: 12,
    targetTotalMarks: 60,
    durationMinutes: 90,
  },
  {
    id: 'ncuk-final-official',
    syllabus: 'ncuk',
    shortTitle: 'NCUK IFY Cumulative Final',
    paperLabel: 'IFYPH005 Final · 100 marks',
    description:
      'Official cumulative exam (AC1–AC8): 20 MCQs, 7 short (15m), 10 application (35m), and 3×10m longer structured questions.',
    badgeLabel: '100 marks · 150 min',
    formatMode: 'mixed',
    level: 'all',
    mcqCount: 20,
    structuredCount: 20,
    targetTotalMarks: 100,
    durationMinutes: 150,
  },
  {
    id: 'ncuk-pdf-sec-a',
    syllabus: 'ncuk',
    shortTitle: 'Section A · MCQs',
    paperLabel: 'Section A',
    description:
      '20 Section A multiple-choice questions aligned to the NCUK Data, Formulae & Relationships booklet.',
    badgeLabel: '20 MCQs · 30 min',
    formatMode: 'mcq',
    mcqCount: 20,
    structuredCount: 0,
    durationMinutes: 30,
  },
  {
    id: 'ncuk-pdf-sec-b',
    syllabus: 'ncuk',
    shortTitle: 'Section B · Structured',
    paperLabel: 'Section B',
    description:
      '5 multipart Section B problems with lined working space and step-by-step M1/A1 mark schemes.',
    badgeLabel: '5 Qs · 40 min',
    formatMode: 'structured',
    mcqCount: 0,
    structuredCount: 5,
    durationMinutes: 40,
  },
  {
    id: 'ncuk-pdf-module-quiz',
    syllabus: 'ncuk',
    shortTitle: 'Quick Module Test',
    paperLabel: 'Short Assessment',
    description:
      'Focused 25-minute module check with 6 Section A MCQs and 2 Section B structured questions.',
    badgeLabel: '8 Qs · 25 min',
    formatMode: 'mixed',
    mcqCount: 6,
    structuredCount: 2,
    durationMinutes: 25,
  },
  // --- CAIE 9702, Edexcel IAL, AP Physics 1 & 2 PDF Paper Presets ---
  {
    id: 'pdf-caie-9702-p1-p2',
    syllabus: 'caie',
    level: 'AS',
    shortTitle: 'CAIE 9702 AS Paper',
    paperLabel: 'Paper 1 & Paper 2',
    description:
      'Cambridge International AS Physics 9702 combined practice paper with 20 AS MCQs and 5 structured questions (g = 9.81 m s⁻², +273.15 K).',
    badgeLabel: '25 Qs · 90 min',
    formatMode: 'mixed',
    mcqCount: 20,
    structuredCount: 5,
    durationMinutes: 90,
    recommended: true,
  },
  {
    id: 'pdf-caie-9702-p4-a2',
    syllabus: 'caie',
    level: 'A2',
    shortTitle: 'CAIE 9702 Paper 4',
    paperLabel: 'Paper 4 (A2 Structured)',
    description:
      '100-mark Cambridge International A2 structured paper covering Topics 12–25 (no MCQs on A2 topics).',
    badgeLabel: '100 marks · 120 min',
    formatMode: 'structured',
    mcqCount: 0,
    structuredCount: 12,
    targetTotalMarks: 100,
    durationMinutes: 120,
  },
  {
    id: 'pdf-edexcel-ial-unit-paper',
    syllabus: 'edexcel-ial',
    level: 'IAS',
    shortTitle: 'Edexcel IAL Unit Paper',
    paperLabel: 'Unit Examination',
    description:
      '80-mark Pearson Edexcel IAL unit paper opening with 10 Section A MCQs followed by Section B structured & conclusion-driven questions.',
    badgeLabel: '80 marks · 90 min',
    formatMode: 'mixed',
    mcqCount: 10,
    structuredCount: 8,
    targetTotalMarks: 80,
    durationMinutes: 90,
    recommended: true,
  },
  {
    id: 'pdf-ap1-full-exam',
    syllabus: 'ap1',
    level: 'AP1',
    shortTitle: 'AP Physics 1 Exam',
    paperLabel: 'Section I & Section II',
    description:
      'College Board AP Physics 1 practice paper (Units 1–8 including Unit 8 Fluids) with single-select MCQs and MR/TBR/EDA/QQT free-response questions.',
    badgeLabel: '44 Qs · 180 min',
    formatMode: 'mixed',
    mcqCount: 40,
    structuredCount: 4,
    durationMinutes: 180,
    recommended: true,
  },
  {
    id: 'pdf-ap2-full-exam',
    syllabus: 'ap2',
    level: 'AP2',
    shortTitle: 'AP Physics 2 Exam',
    paperLabel: 'Section I & Section II',
    description:
      'College Board AP Physics 2 practice paper (Units 9–15, ΔU = Q + W with W = −PΔV) with single-select MCQs and MR/TBR/EDA/QQT free-response questions.',
    badgeLabel: '44 Qs · 180 min',
    formatMode: 'mixed',
    mcqCount: 40,
    structuredCount: 4,
    durationMinutes: 180,
    recommended: true,
  },
];

export function getExamPaperPresetsForSyllabus(
  syllabus: SyllabusId
): ExamPaperPreset[] {
  return EXAM_PAPER_PRESETS.filter((preset) => preset.syllabus === syllabus);
}

export function getDefaultPresetForSyllabus(
  syllabus: SyllabusId
): ExamPaperPreset {
  const presets = getExamPaperPresetsForSyllabus(syllabus);
  return presets.find((p) => p.recommended) ?? presets[0] ?? EXAM_PAPER_PRESETS[0];
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(
  items: readonly T[],
  rng: () => number
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

const DIFFICULTY_RANK: Record<QuestionDifficulty, number> = {
  foundation: 0,
  standard: 1,
  higher: 2,
};

export function generatePaperCode(syllabus: SyllabusId, seed: number): string {
  const prefix =
    syllabus === 'ib'
      ? 'SP-IB25'
      : syllabus === 'alevel'
        ? 'SP-AL74'
        : syllabus === 'caie'
          ? 'SP-CA97'
          : syllabus === 'edexcel-ial'
            ? 'SP-EI11'
            : syllabus === 'ap1'
              ? 'SP-AP01'
              : syllabus === 'ap2'
                ? 'SP-AP02'
                : 'SP-NC05';
  const token = ((seed >>> 0) % 1679616)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  return `${prefix}-${token}`;
}

export function formatLevelDisplay(
  syllabus: SyllabusId,
  level?: string
): string {
  const norm = (level ?? 'all').trim().toUpperCase();
  if (syllabus === 'ib') {
    if (norm === 'SL') return 'Standard Level (SL)';
    if (norm === 'HL') return 'Higher Level (HL)';
    return 'SL & HL Combined';
  }
  if (syllabus === 'alevel') {
    if (norm === 'Y12' || norm === 'AS') return 'AS / Year 12';
    if (norm === 'Y13') return 'A-Level / Year 13';
    return 'AS & A-Level';
  }
  if (syllabus === 'caie') {
    if (norm === 'AS') return 'AS Level (Topics 1–11)';
    if (norm === 'A2') return 'Full A Level (Topics 1–25)';
    return 'AS & A Level (9702)';
  }
  if (syllabus === 'edexcel-ial') {
    if (norm === 'IAS' || norm === 'AS') return 'International AS (Units 1–3)';
    if (norm === 'IA2' || norm === 'IAL') return 'International A-Level (Units 1–6)';
    return 'IAS & IAL (WPH11–16)';
  }
  if (syllabus === 'ap1') {
    return 'AP Physics 1 (Units 1–8)';
  }
  if (syllabus === 'ap2') {
    return 'AP Physics 2 (Units 9–15)';
  }
  if (norm === 'IFY-S1' || norm === 'S1') return 'Semester 1 (IFY-S1)';
  if (norm === 'IFY-S2' || norm === 'S2') return 'Semester 2 (IFY-S2)';
  if (norm === 'IFY') return 'Full IFY Core';
  return 'IFY Full Course';
}

export function buildDefaultPaperTitle(
  syllabus: SyllabusId,
  level: string | undefined,
  formatMode: MockPaperFormatMode,
  presetPaperLabel?: string
): string {
  const normLevel = (level ?? 'all').trim().toUpperCase();
  const levelToken =
    normLevel && normLevel !== 'ALL'
      ? syllabus === 'ncuk'
        ? normLevel.replace('IFY-', '')
        : normLevel
      : '';

  if (syllabus === 'ib') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Paper 1A'
        : formatMode === 'structured'
          ? 'Paper 2'
          : 'Practice Mock Paper');
    return ['IB Physics', levelToken, paperSuffix].filter(Boolean).join(' · ');
  }

  if (syllabus === 'alevel') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Multiple-Choice Paper'
        : formatMode === 'structured'
          ? 'Structured Paper'
          : 'Core Mock Paper');
    return ['A-Level Physics', levelToken, paperSuffix]
      .filter(Boolean)
      .join(' · ');
  }

  if (syllabus === 'caie') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Paper 1 (MCQ)'
        : formatMode === 'structured'
          ? normLevel === 'A2'
            ? 'Paper 4 (Structured)'
            : 'Paper 2 (Structured)'
          : 'Practice Paper');
    return ['CAIE 9702 Physics', levelToken, paperSuffix]
      .filter(Boolean)
      .join(' · ');
  }

  if (syllabus === 'edexcel-ial') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Section A (MCQ)'
        : formatMode === 'structured'
          ? 'Section B (Structured)'
          : 'Unit Examination');
    return ['Edexcel IAL Physics', levelToken, paperSuffix]
      .filter(Boolean)
      .join(' · ');
  }

  if (syllabus === 'ap1') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Section I (MCQ)'
        : formatMode === 'structured'
          ? 'Section II (FRQ)'
          : 'Practice Exam');
    return ['AP Physics 1', paperSuffix].filter(Boolean).join(' · ');
  }

  if (syllabus === 'ap2') {
    const paperSuffix =
      presetPaperLabel ??
      (formatMode === 'mcq'
        ? 'Section I (MCQ)'
        : formatMode === 'structured'
          ? 'Section II (FRQ)'
          : 'Practice Exam');
    return ['AP Physics 2', paperSuffix].filter(Boolean).join(' · ');
  }

  const paperSuffix =
    presetPaperLabel ??
    (formatMode === 'mcq'
      ? 'Section A (MCQ)'
      : formatMode === 'structured'
        ? 'Section B (Structured)'
        : 'Mock Examination');
  return ['NCUK IFY Physics', levelToken, paperSuffix]
    .filter(Boolean)
    .join(' · ');
}

export function createDefaultExamPaperOptions(
  syllabus: SyllabusId,
  level: string | undefined,
  formatMode: MockPaperFormatMode,
  presetPaperLabel?: string
): ExamPaperOptions {
  return {
    title: buildDefaultPaperTitle(syllabus, level, formatMode, presetPaperLabel),
    customTitleEdited: false,
    subtitle: '',
    institutionLabel: '',
    includeCoverSheet: true,
    includeFormulaSheet: true,
    includeMcqBubbleSheet: formatMode !== 'structured',
    includeDistractorNotes: true,
    density: 'exam-lines',
    pageSize: 'a4',
  };
}

/**
 * Estimates authentic exam timing from the selected questions:
 * ~1.5 min per MCQ mark + ~1.35 min per structured mark, rounded to nearest 5 minutes.
 */
export function calculateRecommendedMinutes(
  rows: readonly PublicQuestionIndexRow[]
): number {
  if (rows.length === 0) return 15;
  let rawMinutes = 0;
  for (const row of rows) {
    if (row.format === 'mcq') {
      rawMinutes += Math.max(1, row.totalMarks) * 1.5;
    } else {
      rawMinutes += Math.max(2, row.totalMarks) * 1.35;
    }
  }
  const rounded = Math.round(rawMinutes / 5) * 5;
  return Math.max(10, Math.min(180, rounded));
}

/**
 * Rough page-count estimate for the live summary badge (cover + data sheet + questions).
 */
export function estimateExamPaperPages(
  draft: Pick<ExamPaperDraft, 'mcqRows' | 'structuredRows'>,
  options: Pick<
    ExamPaperOptions,
    | 'includeCoverSheet'
    | 'includeFormulaSheet'
    | 'includeMcqBubbleSheet'
    | 'density'
  >
): number {
  let pages = 0;
  if (options.includeCoverSheet) pages += 1;
  if (options.includeFormulaSheet) pages += 1;

  const mcqsPerPage = options.density === 'compact' ? 3.2 : 2.3;
  if (draft.mcqRows.length > 0) {
    pages += Math.max(1, Math.ceil(draft.mcqRows.length / mcqsPerPage));
    if (options.includeMcqBubbleSheet) {
      pages += 1;
    }
  }

  const structPerPage = options.density === 'compact' ? 1.8 : 1.05;
  if (draft.structuredRows.length > 0) {
    pages += Math.max(1, Math.ceil(draft.structuredRows.length / structPerPage));
  }

  return Math.max(1, pages);
}

/**
 * Computes dotted answer-line count for a structured subpart based on its marks
 * and the chosen print density.
 */
export function estimateStructuredLineCount(
  marks: number,
  density: ExamPaperDensity
): number {
  const safeMarks = Math.max(1, Math.round(marks));
  if (density === 'compact') {
    return Math.min(4, Math.max(2, safeMarks + 1));
  }
  if (safeMarks === 1) return 3;
  if (safeMarks === 2) return 5;
  if (safeMarks === 3) return 7;
  return Math.min(10, safeMarks * 2 + 1);
}

function selectStratifiedUniqueFamiliesForPdf(
  pool: readonly PublicQuestionIndexRow[],
  syllabus: SyllabusId,
  desiredCount: number,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
  rng: () => number
): PublicQuestionIndexRow[] {
  if (desiredCount <= 0 || pool.length === 0) return [];

  const shuffled = deterministicShuffle(pool, rng);
  const buckets = new Map<string, PublicQuestionIndexRow[]>();

  for (const row of shuffled) {
    const tag = row.syllabi.find((t) => t.syllabus === syllabus);
    const topicKey = tag?.topicId ?? 'general';
    const list = buckets.get(topicKey);
    if (list) {
      list.push(row);
    } else {
      buckets.set(topicKey, [row]);
    }
  }

  const topicKeys = deterministicShuffle([...buckets.keys()], rng);
  const selected: PublicQuestionIndexRow[] = [];

  let madeProgress = true;
  while (selected.length < desiredCount && madeProgress) {
    madeProgress = false;
    for (const topicKey of topicKeys) {
      if (selected.length >= desiredCount) break;
      const bucket = buckets.get(topicKey);
      if (!bucket || bucket.length === 0) continue;

      while (bucket.length > 0) {
        const candidate = bucket.shift()!;
        if (
          usedIds.has(candidate.id) ||
          usedFamilies.has(candidate.familyGroupKey)
        ) {
          continue;
        }
        selected.push(candidate);
        usedIds.add(candidate.id);
        usedFamilies.add(candidate.familyGroupKey);
        madeProgress = true;
        break;
      }
    }
  }

  return selected;
}

function selectWithDifficultyMix(
  pool: readonly PublicQuestionIndexRow[],
  syllabus: SyllabusId,
  desiredCount: number,
  difficultyMix: ExamPaperDifficultyMix,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
  rng: () => number
): PublicQuestionIndexRow[] {
  if (desiredCount <= 0 || pool.length === 0) return [];

  if (difficultyMix !== 'exam-mix') {
    return selectStratifiedUniqueFamiliesForPdf(
      pool,
      syllabus,
      desiredCount,
      usedFamilies,
      usedIds,
      rng
    );
  }

  // Real exam difficulty ramp: ~30% foundation, ~45% standard, ~25% higher
  const foundationTarget = Math.max(
    desiredCount >= 3 ? 1 : 0,
    Math.round(desiredCount * 0.3)
  );
  const higherTarget = Math.max(
    desiredCount >= 4 ? 1 : 0,
    Math.round(desiredCount * 0.25)
  );
  const standardTarget = Math.max(
    0,
    desiredCount - foundationTarget - higherTarget
  );

  const foundationPool = pool.filter((r) => r.difficulty === 'foundation');
  const standardPool = pool.filter((r) => r.difficulty === 'standard');
  const higherPool = pool.filter((r) => r.difficulty === 'higher');

  const chosen: PublicQuestionIndexRow[] = [
    ...selectStratifiedUniqueFamiliesForPdf(
      foundationPool,
      syllabus,
      foundationTarget,
      usedFamilies,
      usedIds,
      rng
    ),
    ...selectStratifiedUniqueFamiliesForPdf(
      standardPool,
      syllabus,
      standardTarget,
      usedFamilies,
      usedIds,
      rng
    ),
    ...selectStratifiedUniqueFamiliesForPdf(
      higherPool,
      syllabus,
      higherTarget,
      usedFamilies,
      usedIds,
      rng
    ),
  ];

  // Top up from full pool if any difficulty tier was underrepresented in a narrow topic filter
  const shortfall = desiredCount - chosen.length;
  if (shortfall > 0) {
    chosen.push(
      ...selectStratifiedUniqueFamiliesForPdf(
        pool,
        syllabus,
        shortfall,
        usedFamilies,
        usedIds,
        rng
      )
    );
  }

  chosen.sort(
    (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]
  );

  return chosen;
}

function buildDraftTotals(
  questionRows: PublicQuestionIndexRow[]
): Pick<
  ExamPaperDraft,
  'mcqRows' | 'structuredRows' | 'totalMarks' | 'mcqMarks' | 'structuredMarks'
> {
  const mcqRows = questionRows.filter((row) => row.format === 'mcq');
  const structuredRows = questionRows.filter(
    (row) => row.format === 'structured'
  );
  const mcqMarks = mcqRows.reduce((sum, r) => sum + r.totalMarks, 0);
  const structuredMarks = structuredRows.reduce(
    (sum, r) => sum + r.totalMarks,
    0
  );
  return {
    mcqRows,
    structuredRows,
    mcqMarks,
    structuredMarks,
    totalMarks: mcqMarks + structuredMarks,
  };
}

/**
 * Builds an exam-style PDF draft with strict family-group deduplication,
 * topic stratification, and authentic difficulty ramping.
 */
export function buildExamPaperDraft(
  manifest: PublicBankManifest,
  request: ExamPaperBuildRequest,
  now: Date = new Date()
): ExamPaperDraft {
  const seed =
    typeof request.seed === 'number'
      ? request.seed >>> 0
      : (now.getTime() ^ 0x9e3779b9) >>> 0;
  const rng = createMulberry32(seed);

  const officialNcukBlueprintId: OfficialNcukBlueprintId | null =
    request.syllabus === 'ncuk' && isOfficialNcukBlueprintId(request.presetId)
      ? request.presetId
      : null;
  const officialAlevelBlueprintId: OfficialAlevelBlueprintId | null =
    request.syllabus === 'alevel' && isOfficialAlevelBlueprintId(request.presetId)
      ? request.presetId
      : null;
  const officialIbBlueprintId: OfficialIbBlueprintId | null =
    request.syllabus === 'ib' && isOfficialIbBlueprintId(request.presetId)
      ? request.presetId
      : null;

  const optionSubtopicSet = new Set<string>(ALEVEL_OPTION_SUBTOPIC_IDS);
  const requestedPaper3OptionId =
    officialAlevelBlueprintId === 'alevel-a2-paper3-official'
      ? request.topicIds?.find((id) => optionSubtopicSet.has(id))
      : undefined;

  const normalizedLevel =
    officialNcukBlueprintId === 'ncuk-eos1-official'
      ? 'IFY-S1'
      : officialNcukBlueprintId === 'ncuk-final-official'
        ? 'all'
        : officialAlevelBlueprintId === 'alevel-as-paper1-official' ||
            officialAlevelBlueprintId === 'alevel-as-paper2-official'
          ? 'Y12'
          : officialAlevelBlueprintId !== null
            ? 'Y13'
            : officialIbBlueprintId === 'ib-sl-paper1-official' ||
                officialIbBlueprintId === 'ib-sl-paper1b-official' ||
                officialIbBlueprintId === 'ib-sl-paper2-official'
              ? 'SL'
              : officialIbBlueprintId !== null
                ? 'HL'
                : request.level && request.level.trim() !== ''
                  ? request.level
                  : 'all';

  const baseFiltered = filterIndexRows(manifest.items, {
    syllabus: request.syllabus,
    level: normalizedLevel,
    difficulty:
      request.difficultyMix === 'exam-mix' ? 'all' : request.difficultyMix,
  });

  const excludedSet = new Set(request.excludeQuestionIds ?? []);
  const nonOptionTopics = (request.topicIds ?? []).filter(
    (id) => !optionSubtopicSet.has(id)
  );
  const allowedTopics =
    nonOptionTopics.length > 0 ? new Set(nonOptionTopics) : null;

  const eligibleRows = baseFiltered.filter((row) => {
    if (excludedSet.has(row.id)) return false;
    if (allowedTopics) {
      const hasMatchingTopic = row.syllabi.some(
        (tag) =>
          tag.syllabus === request.syllabus && allowedTopics.has(tag.topicId)
      );
      if (!hasMatchingTopic) return false;
    }
    return true;
  });

  const officialNcukPresetSpec = officialNcukBlueprintId
    ? EXAM_PAPER_PRESETS.find((p) => p.id === officialNcukBlueprintId)
    : undefined;
  const useOfficialNcukBlueprint =
    officialNcukBlueprintId !== null &&
    officialNcukPresetSpec !== undefined &&
    request.formatMode === 'mixed' &&
    Math.round(request.mcqCount) === officialNcukPresetSpec.mcqCount &&
    Math.round(request.structuredCount) ===
      officialNcukPresetSpec.structuredCount;

  const officialAlevelPresetSpec = officialAlevelBlueprintId
    ? EXAM_PAPER_PRESETS.find((p) => p.id === officialAlevelBlueprintId)
    : undefined;
  const useOfficialAlevelBlueprint =
    officialAlevelBlueprintId !== null &&
    officialAlevelPresetSpec !== undefined &&
    request.formatMode === officialAlevelPresetSpec.formatMode &&
    Math.round(request.mcqCount) === officialAlevelPresetSpec.mcqCount &&
    Math.round(request.structuredCount) ===
      officialAlevelPresetSpec.structuredCount;

  const officialIbPresetSpec = officialIbBlueprintId
    ? EXAM_PAPER_PRESETS.find((p) => p.id === officialIbBlueprintId)
    : undefined;
  const useOfficialIbBlueprint =
    officialIbBlueprintId !== null &&
    officialIbPresetSpec !== undefined &&
    request.formatMode === officialIbPresetSpec.formatMode &&
    Math.round(request.mcqCount) === officialIbPresetSpec.mcqCount &&
    Math.round(request.structuredCount) ===
      officialIbPresetSpec.structuredCount;

  let orderedRows: PublicQuestionIndexRow[];

  if (useOfficialNcukBlueprint && officialNcukBlueprintId) {
    const assembled = assembleOfficialNcukBlueprint(
      eligibleRows,
      officialNcukBlueprintId,
      rng
    );
    orderedRows = assembled.orderedRows;
  } else if (useOfficialAlevelBlueprint && officialAlevelBlueprintId) {
    const assembled = assembleOfficialAlevelBlueprint(
      eligibleRows,
      officialAlevelBlueprintId,
      rng,
      { optionSubtopicId: requestedPaper3OptionId }
    );
    orderedRows = assembled.orderedRows;
  } else if (useOfficialIbBlueprint && officialIbBlueprintId) {
    const assembled = assembleOfficialIbBlueprint(
      eligibleRows,
      officialIbBlueprintId,
      rng
    );
    orderedRows = assembled.orderedRows;
  } else {
    const mcqPool = eligibleRows.filter((r) => r.format === 'mcq');
    const structuredPool = eligibleRows.filter(
      (r) => r.format === 'structured'
    );

    const usedFamilies = new Set<string>();
    const usedIds = new Set<string>();

    const desiredMcq =
      request.formatMode === 'structured'
        ? 0
        : Math.max(0, Math.min(40, Math.round(request.mcqCount)));
    const desiredStructured =
      request.formatMode === 'mcq'
        ? 0
        : Math.max(0, Math.min(25, Math.round(request.structuredCount)));

    const chosenMcqs = selectWithDifficultyMix(
      mcqPool,
      request.syllabus,
      desiredMcq,
      request.difficultyMix,
      usedFamilies,
      usedIds,
      rng
    );
    const chosenStructured = selectWithDifficultyMix(
      structuredPool,
      request.syllabus,
      desiredStructured,
      request.difficultyMix,
      usedFamilies,
      usedIds,
      rng
    );

    orderedRows = [...chosenMcqs, ...chosenStructured];
  }

  const totals = buildDraftTotals(orderedRows);
  const autoDuration = request.autoDuration ?? true;
  const durationMinutes =
    !autoDuration && typeof request.durationMinutes === 'number'
      ? Math.max(5, Math.min(240, Math.round(request.durationMinutes)))
      : useOfficialNcukBlueprint && officialNcukPresetSpec
        ? officialNcukPresetSpec.durationMinutes
        : useOfficialAlevelBlueprint && officialAlevelPresetSpec
          ? officialAlevelPresetSpec.durationMinutes
          : useOfficialIbBlueprint && officialIbPresetSpec
            ? officialIbPresetSpec.durationMinutes
            : calculateRecommendedMinutes(orderedRows);

  const paperCode = generatePaperCode(request.syllabus, seed);

  return {
    draftId: `pdf-${request.syllabus}-${seed.toString(36)}`,
    paperCode,
    syllabus: request.syllabus,
    level: normalizedLevel,
    presetId: request.presetId,
    formatMode: request.formatMode,
    difficultyMix: request.difficultyMix,
    topicIds: request.topicIds ? [...request.topicIds] : [],
    seed,
    questionRows: orderedRows,
    ...totals,
    durationMinutes,
    autoDuration,
    estimatedPaperPages: estimateExamPaperPages(totals, {
      includeCoverSheet: true,
      includeFormulaSheet: true,
      includeMcqBubbleSheet: totals.mcqRows.length > 0,
      density: 'exam-lines',
    }),
    createdAt: now.toISOString(),
  };
}

/**
 * Converts an existing interactive `MockPaperSession` into an `ExamPaperDraft`
 * preserving the exact questions, order, syllabus, and timer.
 */
export function buildExamPaperDraftFromSession(
  session: MockPaperSession
): ExamPaperDraft {
  const orderedRows = [...session.questionRows];
  const totals = buildDraftTotals(orderedRows);
  const seed =
    typeof session.config.seed === 'number'
      ? session.config.seed >>> 0
      : Math.abs(
          Array.from(session.sessionId).reduce(
            (acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0,
            7
          )
        );
  const paperCode = generatePaperCode(session.config.syllabus, seed);
  const difficultyMix: ExamPaperDifficultyMix =
    session.config.difficulty && session.config.difficulty !== 'all'
      ? session.config.difficulty
      : 'exam-mix';

  return {
    draftId: `pdf-from-${session.sessionId}`,
    paperCode,
    syllabus: session.config.syllabus,
    level: session.config.level ?? 'all',
    presetId: session.config.presetId,
    formatMode: session.config.formatMode,
    difficultyMix,
    topicIds: session.config.topicIds ? [...session.config.topicIds] : [],
    seed,
    questionRows: orderedRows,
    ...totals,
    durationMinutes: Math.max(5, Math.round(session.durationSeconds / 60)),
    autoDuration: false,
    estimatedPaperPages: estimateExamPaperPages(totals, {
      includeCoverSheet: true,
      includeFormulaSheet: true,
      includeMcqBubbleSheet: totals.mcqRows.length > 0,
      density: 'exam-lines',
    }),
    createdAt: session.startedAt,
  };
}

function resolveOfficialPresetDuration(
  draft: Pick<ExamPaperDraft, 'syllabus' | 'presetId'>
): number | null {
  if (!draft.presetId) return null;
  const isOfficial =
    (draft.syllabus === 'ib' && isOfficialIbBlueprintId(draft.presetId)) ||
    (draft.syllabus === 'alevel' &&
      isOfficialAlevelBlueprintId(draft.presetId)) ||
    (draft.syllabus === 'ncuk' && isOfficialNcukBlueprintId(draft.presetId));
  if (!isOfficial) return null;
  const preset = EXAM_PAPER_PRESETS.find((p) => p.id === draft.presetId);
  return preset ? preset.durationMinutes : null;
}

/**
 * Replaces a single question in `draft` with a fresh, unique-family candidate
 * matching the same format (and preferring the same topic), updating marks and
 * auto-duration cleanly (while preserving official preset exam durations and
 * IB Paper 1B experimental/data-based isolation). Returns `null` if no valid
 * replacement exists.
 */
export function swapQuestionInDraft(
  manifest: PublicBankManifest,
  draft: ExamPaperDraft,
  indexToSwap: number,
  seed: number = Date.now()
): ExamPaperDraft | null {
  const target = draft.questionRows[indexToSwap];
  if (!target) return null;

  const usedIds = new Set(draft.questionRows.map((r) => r.id));
  const usedFamilies = new Set(draft.questionRows.map((r) => r.familyGroupKey));

  const baseCandidates = filterIndexRows(manifest.items, {
    syllabus: draft.syllabus,
    level: draft.level,
    format: target.format,
    difficulty:
      draft.difficultyMix === 'exam-mix' ? 'all' : draft.difficultyMix,
  });

  const allowedTopics =
    draft.topicIds.length > 0 ? new Set(draft.topicIds) : null;
  const optionSubtopicSet = new Set<string>(ALEVEL_OPTION_SUBTOPIC_IDS);
  const paper1SubtopicSet = new Set<string>(ALEVEL_PAPER1_SUBTOPIC_IDS);
  const paper2SubtopicSet = new Set<string>(ALEVEL_PAPER2_SUBTOPIC_IDS);
  const isOfficialAlevel =
    draft.syllabus === 'alevel' && isOfficialAlevelBlueprintId(draft.presetId);
  const isOfficialPaper3 =
    draft.syllabus === 'alevel' && draft.presetId === 'alevel-a2-paper3-official';
  const requiresIbPaper1bIsolation =
    draft.syllabus === 'ib' &&
    target.format === 'structured' &&
    (draft.presetId === 'ib-sl-paper1b-official' ||
      draft.presetId === 'ib-hl-paper1b-official' ||
      draft.presetId === 'ib-sl-paper1-official' ||
      draft.presetId === 'ib-hl-paper1-official');
  const targetAlevelTag = target.syllabi.find(
    (tag) => tag.syllabus === draft.syllabus
  );
  const targetIsAlevelOption =
    draft.syllabus === 'alevel' &&
    target.syllabi.some(
      (tag) =>
        tag.syllabus === 'alevel' &&
        (tag.topicId === 'alevel-options-9-13' ||
          Boolean(tag.subtopicId && optionSubtopicSet.has(tag.subtopicId)))
    );

  const nonOptionAllowedTopics = allowedTopics
    ? new Set([...allowedTopics].filter((id) => !optionSubtopicSet.has(id)))
    : null;

  const validCandidates = baseCandidates.filter((row) => {
    if (usedIds.has(row.id) || usedFamilies.has(row.familyGroupKey)) {
      return false;
    }
    if (draft.syllabus === 'ib' && isExcludedFromIbPublicBank(row)) {
      return false;
    }
    if (requiresIbPaper1bIsolation && !isIbPaper1bEligible(row)) {
      return false;
    }
    if (isOfficialAlevel && isAqaExcludedCrossboardRow(row)) {
      return false;
    }
    if (draft.presetId === 'alevel-a2-paper1-official') {
      const inPaper1Scope = row.syllabi.some(
        (tag) =>
          tag.syllabus === 'alevel' &&
          Boolean(tag.subtopicId && paper1SubtopicSet.has(tag.subtopicId))
      );
      if (!inPaper1Scope) return false;
    } else if (draft.presetId === 'alevel-a2-paper2-official') {
      const inPaper2Scope = row.syllabi.some(
        (tag) =>
          tag.syllabus === 'alevel' &&
          Boolean(tag.subtopicId && paper2SubtopicSet.has(tag.subtopicId))
      );
      if (!inPaper2Scope) return false;
    } else if (isOfficialPaper3) {
      const rowIsOption = row.syllabi.some(
        (tag) =>
          tag.syllabus === 'alevel' &&
          (tag.topicId === 'alevel-options-9-13' ||
            Boolean(tag.subtopicId && optionSubtopicSet.has(tag.subtopicId)))
      );
      if (targetIsAlevelOption) {
        if (!rowIsOption) return false;
        if (allowedTopics) {
          return row.syllabi.some(
            (tag) =>
              tag.syllabus === draft.syllabus &&
              (allowedTopics.has(tag.topicId) ||
                Boolean(tag.subtopicId && allowedTopics.has(tag.subtopicId)))
          );
        }
        if (targetAlevelTag?.subtopicId) {
          return row.syllabi.some(
            (tag) =>
              tag.syllabus === 'alevel' &&
              tag.subtopicId === targetAlevelTag.subtopicId
          );
        }
        return true;
      }
      // Paper 3 Section A (practical / non-option)
      if (rowIsOption) return false;
      if (nonOptionAllowedTopics && nonOptionAllowedTopics.size > 0) {
        return row.syllabi.some(
          (tag) =>
            tag.syllabus === draft.syllabus &&
            (nonOptionAllowedTopics.has(tag.topicId) ||
              Boolean(
                tag.subtopicId && nonOptionAllowedTopics.has(tag.subtopicId)
              ))
        );
      }
      return true;
    }

    if (allowedTopics) {
      return row.syllabi.some(
        (tag) =>
          tag.syllabus === draft.syllabus &&
          (allowedTopics.has(tag.topicId) ||
            Boolean(tag.subtopicId && allowedTopics.has(tag.subtopicId)))
      );
    }
    return true;
  });

  if (validCandidates.length === 0) {
    return null;
  }

  const prioritizedCandidates = requiresIbPaper1bIsolation
    ? (() => {
        const strong = validCandidates.filter((row) =>
          isStrongIbPaper1bRow(row)
        );
        return strong.length > 0 ? strong : validCandidates;
      })()
    : validCandidates;

  const targetTopicId = targetAlevelTag?.topicId;
  const targetSubtopicId = targetAlevelTag?.subtopicId;
  const sameSubtopicCandidates = targetSubtopicId
    ? prioritizedCandidates.filter((row) =>
        row.syllabi.some(
          (tag) =>
            tag.syllabus === draft.syllabus &&
            tag.subtopicId === targetSubtopicId
        )
      )
    : [];
  const sameTopicCandidates = targetTopicId
    ? prioritizedCandidates.filter((row) =>
        row.syllabi.some(
          (tag) =>
            tag.syllabus === draft.syllabus && tag.topicId === targetTopicId
        )
      )
    : [];

  const pool =
    sameSubtopicCandidates.length > 0
      ? sameSubtopicCandidates
      : sameTopicCandidates.length > 0
        ? sameTopicCandidates
        : prioritizedCandidates;
  const rng = createMulberry32(seed ^ (indexToSwap * 2654435761));
  const replacement = pool[Math.floor(rng() * pool.length)];
  if (!replacement) return null;

  const nextRows = [...draft.questionRows];
  nextRows[indexToSwap] = replacement;
  const totals = buildDraftTotals(nextRows);
  const officialDuration = resolveOfficialPresetDuration(draft);

  return {
    ...draft,
    questionRows: nextRows,
    ...totals,
    durationMinutes:
      officialDuration !== null
        ? officialDuration
        : draft.autoDuration
          ? calculateRecommendedMinutes(nextRows)
          : draft.durationMinutes,
  };
}

/**
 * Reorders a question within its section (or across the list) cleanly.
 */
export function moveQuestionInDraft(
  draft: ExamPaperDraft,
  fromIndex: number,
  toIndex: number
): ExamPaperDraft {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= draft.questionRows.length ||
    toIndex >= draft.questionRows.length ||
    fromIndex === toIndex
  ) {
    return draft;
  }

  const nextRows = [...draft.questionRows];
  const [moved] = nextRows.splice(fromIndex, 1);
  if (!moved) return draft;
  nextRows.splice(toIndex, 0, moved);
  const totals = buildDraftTotals(nextRows);

  return {
    ...draft,
    questionRows: nextRows,
    ...totals,
  };
}

/**
 * Removes a single question from `draft` (refusing to empty the paper below 1 question),
 * preserving official preset exam durations when applicable.
 */
export function removeQuestionFromDraft(
  draft: ExamPaperDraft,
  indexToRemove: number
): ExamPaperDraft {
  if (
    draft.questionRows.length <= 1 ||
    indexToRemove < 0 ||
    indexToRemove >= draft.questionRows.length
  ) {
    return draft;
  }

  const nextRows = draft.questionRows.filter((_, idx) => idx !== indexToRemove);
  const totals = buildDraftTotals(nextRows);
  const officialDuration = resolveOfficialPresetDuration(draft);

  return {
    ...draft,
    questionRows: nextRows,
    ...totals,
    durationMinutes:
      officialDuration !== null
        ? officialDuration
        : draft.autoDuration
          ? calculateRecommendedMinutes(nextRows)
          : draft.durationMinutes,
  };
}

/**
 * Builds a clean, OS-safe suggested PDF filename (assigned to `document.title`
 * during `window.print()` so Save as PDF proposes a clear filename).
 */
export function buildExamPdfFilename(
  draft: Pick<ExamPaperDraft, 'syllabus' | 'paperCode'>,
  title: string,
  printMode: ExamPaperPrintMode
): string {
  const slug = title
    .replace(/[·/\\:?*"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9-_]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const suffix =
    printMode === 'markscheme'
      ? 'Mark-Scheme'
      : printMode === 'both'
        ? 'Complete-Pack'
        : 'Question-Paper';

  const base = slug || `SixthPhysics-${draft.syllabus.toUpperCase()}-Mock`;
  return `${base}-${draft.paperCode}-${suffix}`;
}

/**
 * Returns authentic exam-board cover metadata, instructions, permitted materials,
 * and mark formatting conventions for IB 2025, UK A-Level, or NCUK IFY.
 */
export function getSyllabusExamMetadata(
  syllabus: SyllabusId,
  level: string | undefined,
  counts: { mcqCount: number; structuredCount: number; totalMarks: number },
  includeFormulaSheet: boolean,
  presetId?: string
): SyllabusExamMetadata {
  const hasMcq = counts.mcqCount > 0;
  const hasStructured = counts.structuredCount > 0;
  const levelBadge = formatLevelDisplay(syllabus, level);

  if (syllabus === 'ib') {
    const ibMaterials = [
      'A calculator is required for this paper.',
      'SixthPhysics Unofficial Quick-Reference Sheet (IB 2025 conventions)',
      'Ruler, pencil, and black or blue ink pen',
    ];
    const formatMarkTag = (marks: number) => `[${marks}]`;
    const bookletInstruction = includeFormulaSheet
      ? 'A SixthPhysics unofficial quick-reference equation & constant sheet (IB 2025 conventions) is attached to this practice paper.'
      : 'An official IB Physics data booklet or quick-reference equation sheet is recommended for this paper.';

    if (
      presetId === 'ib-sl-paper1-official' ||
      presetId === 'ib-hl-paper1-official'
    ) {
      const isSl = presetId === 'ib-sl-paper1-official';
      const mcqTarget = isSl ? 25 : 40;
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Section A (Paper 1A — Multiple Choice)',
          questionRange: `Q1–Q${mcqTarget}`,
          marks: mcqTarget,
        },
        {
          title: 'Section B (Paper 1B — Data-Based & Experimental)',
          questionRange: `Q${mcqTarget + 1}–Q${mcqTarget + 4}`,
          marks: 20,
        },
      ];
      return {
        syllabus,
        boardMasthead: `SIXTHPHYSICS PRACTICE PAPER · IB PHYSICS PAPER 1 STYLE (${isSl ? 'SL' : 'HL'})`,
        subjectTitle: 'PHYSICS — PAPER 1',
        levelBadge: formatLevelDisplay('ib', isSl ? 'SL' : 'HL'),
        specSubtitle: `First Assessment 2025 Style · Paper 1A (${mcqTarget} marks) & Paper 1B (20 marks) · ${isSl ? '1 hour 30 minutes' : '2 hours'}`,
        gravityText: 'g = 9.8 m s⁻²',
        dataBookletName:
          'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (IB 2025 Conventions)',
        sectionATitle: 'Section A (Paper 1A — Multiple Choice)',
        sectionBTitle: 'Section B (Paper 1B — Data-Based & Experimental)',
        officialSections,
        materials: ibMaterials,
        instructions: [
          'Do not open this examination paper until instructed to do so.',
          'Paper 1A and Paper 1B are to be completed together without interruption.',
          'Answer all questions in Section A (Paper 1A — Multiple Choice) and Section B (Paper 1B — Data-Based & Experimental).',
          'No marks are deducted for incorrect answers in Paper 1A.',
          'A calculator is required for this paper.',
          bookletInstruction,
          'Unless otherwise stated, take the acceleration of free fall g = 9.8 m s⁻².',
          `The maximum mark for this examination paper is [${counts.totalMarks} marks].`,
        ],
        formatMarkTag,
      };
    }

    if (
      presetId === 'ib-sl-paper1b-official' ||
      presetId === 'ib-hl-paper1b-official'
    ) {
      const isSl = presetId === 'ib-sl-paper1b-official';
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Section B (Paper 1B — Data-Based & Experimental)',
          questionRange: 'Q1–Q4',
          marks: 20,
        },
      ];
      return {
        syllabus,
        boardMasthead: `SIXTHPHYSICS PRACTICE PAPER · IB PHYSICS PAPER 1B STYLE (${isSl ? 'SL' : 'HL'})`,
        subjectTitle: 'PHYSICS — PAPER 1B',
        levelBadge: formatLevelDisplay('ib', isSl ? 'SL' : 'HL'),
        specSubtitle:
          'First Assessment 2025 Style · Data-Based & Experimental Questions (20 marks · 45 minutes)',
        gravityText: 'g = 9.8 m s⁻²',
        dataBookletName:
          'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (IB 2025 Conventions)',
        sectionATitle: 'Section A (Paper 1A — Multiple Choice)',
        sectionBTitle: 'Section B (Paper 1B — Data-Based & Experimental)',
        officialSections,
        materials: ibMaterials,
        instructions: [
          'Do not open this examination paper until instructed to do so.',
          'Answer all data-based and experimental questions in the spaces provided, showing clear uncertainty propagation and graphical analysis.',
          'A calculator is required for this paper.',
          bookletInstruction,
          'Unless otherwise stated, take the acceleration of free fall g = 9.8 m s⁻².',
          `The maximum mark for this examination paper is [${counts.totalMarks} marks].`,
        ],
        formatMarkTag,
      };
    }

    if (
      presetId === 'ib-sl-paper2-official' ||
      presetId === 'ib-hl-paper2-official'
    ) {
      const isSl = presetId === 'ib-sl-paper2-official';
      const targetMarks = isSl ? 55 : 90;
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Paper 2 — Short-Answer & Extended-Response Questions (Themes A–E)',
          questionRange: isSl ? 'Q1–Q10' : 'Q1–Q16',
          marks: targetMarks,
        },
      ];
      return {
        syllabus,
        boardMasthead: `SIXTHPHYSICS PRACTICE PAPER · IB PHYSICS PAPER 2 STYLE (${isSl ? 'SL' : 'HL'})`,
        subjectTitle: 'PHYSICS — PAPER 2',
        levelBadge: formatLevelDisplay('ib', isSl ? 'SL' : 'HL'),
        specSubtitle: `First Assessment 2025 Style · Short-Answer & Extended-Response (${targetMarks} marks · ${isSl ? '1 hour 30 minutes' : '2 hours 30 minutes'})`,
        gravityText: 'g = 9.8 m s⁻²',
        dataBookletName:
          'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (IB 2025 Conventions)',
        sectionATitle: 'Section A (Paper 1A — Multiple Choice)',
        sectionBTitle: 'Paper 2 — Short-Answer and Extended-Response Questions',
        officialSections,
        materials: ibMaterials,
        instructions: [
          'Do not open this examination paper until instructed to do so.',
          'Answer all short-answer and extended-response questions in the spaces provided across Themes A–E, showing clear working and SI units.',
          'A calculator is required for this paper.',
          bookletInstruction,
          'Unless otherwise stated, take the acceleration of free fall g = 9.8 m s⁻².',
          `The maximum mark for this examination paper is [${counts.totalMarks} marks].`,
        ],
        formatMarkTag,
      };
    }

    const instructions = [
      'Do not open this examination paper until instructed to do so.',
      hasMcq && hasStructured
        ? 'Answer all questions in Section A (multiple-choice) and Section B (structured).'
        : hasMcq
          ? 'Answer all multiple-choice questions. For each question, choose the answer you consider to be the best.'
          : 'Answer all structured questions in the spaces provided, showing clear working.',
      ...(hasMcq ? ['No marks are deducted for incorrect answers.'] : []),
      'A calculator is required for this paper.',
      bookletInstruction,
      'Unless otherwise stated, take the acceleration of free fall g = 9.8 m s⁻².',
      `The maximum mark for this examination paper is [${counts.totalMarks} marks].`,
    ];

    return {
      syllabus,
      boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · IB PHYSICS STYLE',
      subjectTitle: 'PHYSICS',
      levelBadge,
      specSubtitle: 'First Assessment 2025 Style · Unofficial Practice Resource',
      gravityText: 'g = 9.8 m s⁻²',
      dataBookletName:
        'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (IB 2025 Conventions)',
      sectionATitle: hasStructured
        ? 'Section A (Paper 1A — Multiple Choice)'
        : 'Paper 1A — Multiple-Choice Questions',
      sectionBTitle: hasMcq
        ? 'Section B — Paper 2 Structured Questions'
        : 'Paper 2 — Structured Questions',
      materials: ibMaterials,
      instructions,
      formatMarkTag,
    };
  }

  if (syllabus === 'alevel') {
    const normLevel = (level ?? 'all').trim().toUpperCase();
    const isAsLevel = normLevel === 'Y12' || normLevel === 'AS';
    const baseMaterials = [
      'A pencil and a ruler',
      'A scientific calculator',
      includeFormulaSheet
        ? 'SixthPhysics Unofficial Quick-Reference Sheet (included in this booklet)'
        : 'Official exam board Data and Formulae Sheet (for revision cross-check)',
    ];
    const formatMarkTag = (marks: number) =>
      marks === 1 ? '[1 mark]' : `[${marks} marks]`;
    const alevelBookletName =
      'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (UK A-Level Conventions)';

    const isAsPaper1 =
      presetId === 'alevel-as-paper1-official' ||
      (isAsLevel && counts.mcqCount === 0 && counts.structuredCount === 12);
    const isAsPaper2 =
      presetId === 'alevel-as-paper2-official' ||
      (isAsLevel && counts.mcqCount === 30 && counts.structuredCount === 8);
    const isA2Paper1 = presetId === 'alevel-a2-paper1-official';
    const isA2Paper2 = presetId === 'alevel-a2-paper2-official';
    const isA2Paper3 =
      presetId === 'alevel-a2-paper3-official' ||
      (normLevel === 'Y13' &&
        counts.mcqCount === 0 &&
        counts.structuredCount === 14);

    if (isAsPaper1) {
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Short and Long Structured Questions (Sections 1–5)',
          questionRange: 'Q1–Q12',
          marks: 70,
        },
      ];
      return {
        syllabus,
        boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · AS PHYSICS (7407/1) STYLE · PAPER 1',
        subjectTitle: 'AS PHYSICS — PAPER 1',
        levelBadge: formatLevelDisplay('alevel', 'Y12'),
        specSubtitle:
          'UK AS Physics 7407/1 Style · Sections 1–5 (90 minutes · 70 marks)',
        gravityText: 'g = 9.81 m s⁻²',
        dataBookletName: alevelBookletName,
        sectionATitle: 'Multiple-Choice Questions',
        sectionBTitle:
          'Short and Long Structured Questions — Sections 1–5 (70 marks)',
        structuredFirst: true,
        officialSections,
        materials: baseMaterials,
        instructions: [
          'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
          'Answer all structured questions in the spaces provided across Sections 1–5 (Measurements, Particles & Radiation, Waves, Mechanics & Materials, Electricity).',
          'Time allowed: 1 hour 30 minutes (90 minutes). Take g = 9.81 N kg⁻¹ (m s⁻²).',
          'Show full working and quote numerical answers to an appropriate number of significant figures with SI units.',
          `The maximum mark for this paper is ${counts.totalMarks}.`,
        ],
        formatMarkTag,
      };
    }

    if (isAsPaper2) {
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Section A — Practical Skills and Data Analysis',
          questionRange: 'Q1–Q4',
          marks: 20,
        },
        {
          title: 'Section B — Synoptic Structured Questions (Sections 1–5)',
          questionRange: 'Q5–Q8',
          marks: 20,
        },
        {
          title: 'Section C — Multiple-Choice Questions (Sections 1–5)',
          questionRange: 'Q9–Q38',
          marks: 30,
        },
      ];
      return {
        syllabus,
        boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · AS PHYSICS (7407/2) STYLE · PAPER 2',
        subjectTitle: 'AS PHYSICS — PAPER 2',
        levelBadge: formatLevelDisplay('alevel', 'Y12'),
        specSubtitle:
          'UK AS Physics 7407/2 Style · Practical Skills, Data Analysis & Sections 1–5 (90 minutes · 70 marks)',
        gravityText: 'g = 9.81 m s⁻²',
        dataBookletName: alevelBookletName,
        sectionATitle: 'Section C — Multiple-Choice Questions (30 marks)',
        sectionBTitle:
          'Sections A & B — Practical Skills, Data Analysis & Synoptic Structured Questions (40 marks)',
        structuredFirst: true,
        officialSections,
        materials: baseMaterials,
        instructions: [
          'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
          'This paper comprises Section A (Practical Skills & Data Analysis, ~20 marks), Section B (Synoptic Structured Questions, ~20 marks), and Section C (30 Multiple-Choice Questions, 30 marks). Answer all questions.',
          'Time allowed: 1 hour 30 minutes (90 minutes). Take g = 9.81 N kg⁻¹ (m s⁻²).',
          'Give final numerical answers to an appropriate number of significant figures with correct SI units.',
          `The maximum mark for this paper is ${counts.totalMarks}.`,
        ],
        formatMarkTag,
      };
    }

    if (isA2Paper1) {
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title:
            'Section A — Short & Long Structured Questions (Sections 1–5 & 6.1 Periodic Motion)',
          questionRange: 'Q1–Q10',
          marks: 60,
        },
        {
          title:
            'Section B — Multiple-Choice Questions (Sections 1–5 & 6.1 Periodic Motion)',
          questionRange: 'Q11–Q35',
          marks: 25,
        },
      ];
      return {
        syllabus,
        boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · A-LEVEL PHYSICS (7408/1) STYLE · PAPER 1',
        subjectTitle: 'A-LEVEL PHYSICS — PAPER 1',
        levelBadge: formatLevelDisplay('alevel', 'Y13'),
        specSubtitle:
          'UK A-Level Physics 7408/1 Style · Sections 1–5 & 6.1 Periodic Motion (120 minutes · 85 marks)',
        gravityText: 'g = 9.81 m s⁻²',
        dataBookletName: alevelBookletName,
        sectionATitle: 'Section B — Multiple-Choice Questions (25 marks)',
        sectionBTitle:
          'Section A — Short & Long Structured Questions: Sections 1–5 & 6.1 (60 marks)',
        structuredFirst: true,
        officialSections,
        materials: baseMaterials,
        instructions: [
          'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
          'This paper assesses Sections 1–5 and Section 6.1 (Periodic Motion): Section A (~60 marks structured questions) and Section B (25 multiple-choice questions, 25 marks). Answer all questions.',
          'Time allowed: 2 hours (120 minutes). Take g = 9.81 N kg⁻¹ (m s⁻²).',
          'Give final numerical answers to an appropriate number of significant figures with correct SI units.',
          `The maximum mark for this paper is ${counts.totalMarks}.`,
        ],
        formatMarkTag,
      };
    }

    if (isA2Paper2) {
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title:
            'Section A — Short & Long Structured Questions (Sections 6.2 Thermal, 7 Fields & 8 Nuclear)',
          questionRange: 'Q1–Q10',
          marks: 60,
        },
        {
          title:
            'Section B — Multiple-Choice Questions (Sections 6.2 Thermal, 7 Fields & 8 Nuclear)',
          questionRange: 'Q11–Q35',
          marks: 25,
        },
      ];
      return {
        syllabus,
        boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · A-LEVEL PHYSICS (7408/2) STYLE · PAPER 2',
        subjectTitle: 'A-LEVEL PHYSICS — PAPER 2',
        levelBadge: formatLevelDisplay('alevel', 'Y13'),
        specSubtitle:
          'UK A-Level Physics 7408/2 Style · Sections 6.2 Thermal, 7 Fields & 8 Nuclear (120 minutes · 85 marks)',
        gravityText: 'g = 9.81 m s⁻²',
        dataBookletName: alevelBookletName,
        sectionATitle: 'Section B — Multiple-Choice Questions (25 marks)',
        sectionBTitle:
          'Section A — Short & Long Structured Questions: Sections 6.2, 7 & 8 (60 marks)',
        structuredFirst: true,
        officialSections,
        materials: baseMaterials,
        instructions: [
          'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
          'This paper assesses Section 6.2 (Thermal Physics), Section 7 (Fields), and Section 8 (Nuclear Physics): Section A (~60 marks structured questions) and Section B (25 multiple-choice questions, 25 marks). Answer all questions.',
          'Time allowed: 2 hours (120 minutes). Take g = 9.81 N kg⁻¹ (m s⁻²).',
          'Give final numerical answers to an appropriate number of significant figures with correct SI units.',
          `The maximum mark for this paper is ${counts.totalMarks}.`,
        ],
        formatMarkTag,
      };
    }

    if (isA2Paper3) {
      const officialSections: OfficialExamSectionHeader[] = [
        {
          title: 'Section A — Practical Skills and Data Analysis',
          questionRange: 'Q1–Q8',
          marks: 45,
        },
        {
          title: 'Section B — Optional Topic (One Option from Sections 9–13)',
          questionRange: 'Q9–Q14',
          marks: 35,
        },
      ];
      return {
        syllabus,
        boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · A-LEVEL PHYSICS (7408/3) STYLE · PAPER 3',
        subjectTitle: 'A-LEVEL PHYSICS — PAPER 3',
        levelBadge: formatLevelDisplay('alevel', 'Y13'),
        specSubtitle:
          'UK A-Level Physics 7408/3 Style · Practical Skills, Data Analysis & Option Topic (120 minutes · 80 marks)',
        gravityText: 'g = 9.81 m s⁻²',
        dataBookletName: alevelBookletName,
        sectionATitle: 'Multiple-Choice Questions',
        sectionBTitle:
          'Section A (Practical Skills & Data Analysis · 45 marks) & Section B (Optional Topic · 35 marks)',
        structuredFirst: true,
        officialSections,
        materials: baseMaterials,
        instructions: [
          'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
          'Answer all questions in Section A (Practical Skills & Data Analysis, ~45 marks) and all questions for your single chosen Optional Topic in Section B (~35 marks).',
          'Time allowed: 2 hours (120 minutes). Take g = 9.81 N kg⁻¹ (m s⁻²).',
          'Give final numerical answers to an appropriate number of significant figures with correct SI units.',
          `The maximum mark for this paper is ${counts.totalMarks}.`,
        ],
        formatMarkTag,
      };
    }

    const instructions = [
      'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
      hasMcq && hasStructured
        ? 'Answer all questions in Section A (multiple choice) and Section B (written response).'
        : hasMcq
          ? 'Answer all multiple-choice questions by shading or circling one letter (A, B, C, or D).'
          : 'Answer all questions in the spaces provided. Show full numerical working to earn method marks.',
      'Unless otherwise stated, take gravitational field strength g = 9.81 N kg⁻¹ (m s⁻²).',
      'Give final numerical answers to an appropriate number of significant figures with correct SI units.',
      `The marks for questions are shown in brackets. The maximum mark for this paper is ${counts.totalMarks}.`,
    ];

    return {
      syllabus,
      boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · UK A-LEVEL STYLE',
      subjectTitle: 'A-LEVEL PHYSICS',
      levelBadge,
      specSubtitle:
        'DfE Core Subject Content · AQA / Cambridge OCR / Pearson Edexcel / Cambridge International Aligned',
      gravityText: 'g = 9.81 m s⁻²',
      dataBookletName: alevelBookletName,
      sectionATitle: hasStructured
        ? 'Section A — Multiple-Choice Questions'
        : 'Multiple-Choice Questions',
      sectionBTitle: hasMcq
        ? 'Section B — Structured Questions'
        : 'Structured Questions',
      materials: baseMaterials,
      instructions,
      formatMarkTag,
    };
  }

  // NCUK IFY Physics (IFYPH005)
  const normLevel = (level ?? 'all').trim().toUpperCase();
  const isOfficialEoS1 =
    presetId === 'ncuk-eos1-official' ||
    ((normLevel === 'IFY-S1' || normLevel === 'S1') &&
      counts.mcqCount === 10 &&
      counts.structuredCount === 12);
  const isOfficialFinal =
    presetId === 'ncuk-final-official' ||
    (counts.mcqCount === 20 && counts.structuredCount === 20);
  const ncukBookletName =
    'SixthPhysics Unofficial Quick-Reference Equation & Constant Sheet (NCUK IFYPH005 Conventions)';
  const ncukMaterials = [
    'Approved non-programmable scientific calculator',
    'Ruler, protractor, pencil, and black/blue pen',
    includeFormulaSheet
      ? 'SixthPhysics Unofficial Quick-Reference Sheet (included in this booklet)'
      : 'Official NCUK IFYPH005 Data & Formulae Sheet (for revision cross-check)',
  ];

  if (isOfficialEoS1) {
    const officialSections: OfficialExamSectionHeader[] = [
      { title: 'Section 1 — Multiple-Choice Questions', questionRange: 'Q1–Q10', marks: 10 },
      { title: 'Section 2 — Short Structured Questions', questionRange: 'Q11–Q15', marks: 10 },
      { title: 'Section 3 — Application & Calculation Questions', questionRange: 'Q16–Q20', marks: 20 },
      { title: 'Section 4 — Longer Structured Questions', questionRange: 'Q21–Q22', marks: 20 },
    ];
    return {
      syllabus,
      boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · NCUK IFYPH005 STYLE · END OF SEMESTER 1',
      subjectTitle: 'IFYPH005 PHYSICS',
      levelBadge: formatLevelDisplay('ncuk', 'IFY-S1'),
      specSubtitle:
        'IFYPH005 End of Semester 1 Style (Modules AC1–AC4.4 · 90 minutes · 60 marks)',
      gravityText: 'g = 9.81 m s⁻²',
      dataBookletName: ncukBookletName,
      sectionATitle: 'Section 1 — Multiple-Choice Questions (Q1–Q10 · 10 marks)',
      sectionBTitle:
        'Sections 2–4 — Short, Application & Longer Structured Questions (Q11–Q22 · 50 marks)',
      officialSections,
      materials: ncukMaterials,
      instructions: [
        'Write clearly in dark blue or black ink. Diagrams may be drawn in pencil.',
        'This End of Semester 1 paper comprises Section 1 (10 MCQs, 10 marks), Section 2 (5 short questions, 10 marks), Section 3 (5 application questions, 20 marks), and Section 4 (2 longer structured questions, 20 marks). Answer all questions.',
        'Time allowed: 1 hour 30 minutes (90 minutes). Take g = 9.81 m s⁻² unless told otherwise, and give numerical answers to 3 significant figures.',
        includeFormulaSheet
          ? 'A SixthPhysics unofficial quick-reference equation & constant sheet is provided inside this practice paper.'
          : 'An official NCUK IFYPH005 Data & Formulae Sheet is recommended for reference.',
        `Total marks available for this paper: ${counts.totalMarks} marks.`,
      ],
      formatMarkTag: (marks: number) =>
        marks === 1 ? '(1 mark)' : `(${marks} marks)`,
    };
  }

  if (isOfficialFinal) {
    const officialSections: OfficialExamSectionHeader[] = [
      { title: 'Section 1 — Multiple-Choice Questions', questionRange: 'Q1–Q20', marks: 20 },
      { title: 'Section 2 — Short Structured Questions', questionRange: 'Q21–Q27', marks: 15 },
      { title: 'Section 3 — Application & Calculation Questions', questionRange: 'Q28–Q37', marks: 35 },
      { title: 'Section 4 — Longer Structured Questions', questionRange: 'Q38–Q40', marks: 30 },
    ];
    return {
      syllabus,
      boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · NCUK IFYPH005 STYLE · CUMULATIVE FINAL',
      subjectTitle: 'IFYPH005 PHYSICS',
      levelBadge: formatLevelDisplay('ncuk', 'all'),
      specSubtitle:
        'IFYPH005 Cumulative Final Style (Modules AC1–AC8 · 150 minutes · 100 marks)',
      gravityText: 'g = 9.81 m s⁻²',
      dataBookletName: ncukBookletName,
      sectionATitle: 'Section 1 — Multiple-Choice Questions (Q1–Q20 · 20 marks)',
      sectionBTitle:
        'Sections 2–4 — Short, Application & Longer Structured Questions (Q21–Q40 · 80 marks)',
      officialSections,
      materials: ncukMaterials,
      instructions: [
        'Write clearly in dark blue or black ink. Diagrams may be drawn in pencil.',
        'This Cumulative Final paper comprises Section 1 (20 MCQs, 20 marks), Section 2 (7 short questions, 15 marks), Section 3 (10 application questions, 35 marks), and Section 4 (3 longer structured questions, 30 marks). Answer all questions.',
        'Time allowed: 2 hours 30 minutes (150 minutes). Take g = 9.81 m s⁻² unless told otherwise, and give numerical answers to 3 significant figures.',
        includeFormulaSheet
          ? 'A SixthPhysics unofficial quick-reference equation & constant sheet is provided inside this practice paper.'
          : 'An official NCUK IFYPH005 Data & Formulae Sheet is recommended for reference.',
        `Total marks available for this paper: ${counts.totalMarks} marks.`,
      ],
      formatMarkTag: (marks: number) =>
        marks === 1 ? '(1 mark)' : `(${marks} marks)`,
    };
  }

  const instructions = [
    'Write clearly in dark blue or black ink. Diagrams may be drawn in pencil.',
    hasMcq && hasStructured
      ? 'This paper consists of Section A (Multiple Choice) and Section B (Structured Questions). Answer all questions.'
      : hasMcq
        ? 'Answer all Section A multiple-choice questions. Each question carries 1 mark.'
        : 'Answer all Section B structured questions. Show all intermediate steps clearly to earn method marks.',
    'Take the acceleration due to gravity g = 9.81 m s⁻² unless told otherwise, and give answers to 3 significant figures.',
    includeFormulaSheet
      ? 'A SixthPhysics unofficial quick-reference equation & constant sheet is provided inside this practice paper.'
      : 'An official NCUK IFYPH005 Data & Formulae Sheet is recommended for reference.',
    `Total marks available for this paper: ${counts.totalMarks} marks.`,
  ];

  return {
    syllabus,
    boardMasthead: 'SIXTHPHYSICS PRACTICE PAPER · NCUK IFYPH005 STYLE',
    subjectTitle: 'IFYPH005 PHYSICS',
    levelBadge,
    specSubtitle: 'IFYPH005 Syllabus Coverage (Modules AC1–AC8) · Unofficial Practice',
    gravityText: 'g = 9.81 m s⁻²',
    dataBookletName: ncukBookletName,
    sectionATitle: 'Section A — Multiple-Choice Questions',
    sectionBTitle: 'Section B — Structured Questions',
    materials: ncukMaterials,
    instructions,
    formatMarkTag: (marks: number) =>
      marks === 1 ? '(1 mark)' : `(${marks} marks)`,
  };
}
