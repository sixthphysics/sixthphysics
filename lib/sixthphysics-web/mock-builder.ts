import {
  ALEVEL_AS_SUBTOPIC_IDS,
  ALEVEL_AS_TOPIC_IDS,
  ALEVEL_OPTION_SUBTOPIC_IDS,
} from "./alevel-levels";
import { filterIndexRows } from "./client-loader";
import {
  IB_HL_ONLY_SUBTOPIC_IDS,
  isExcludedFromIbPublicBank,
  isIbPaper1bEligible,
  isStrongIbPaper1bRow,
} from "./ib-levels";
import { resolveNcukSemester } from "./ncuk-levels";
import type {
  MockPaperConfig,
  MockPaperPreset,
  MockPaperResultSummary,
  MockPaperSession,
  MockQuestionResponse,
  MockTopicBreakdown,
  PublicBankItem,
  PublicBankManifest,
  PublicQuestionIndexRow,
  QuestionDifficulty,
  SyllabusId,
} from "./types";

export const MOCK_PAPER_PRESETS: readonly MockPaperPreset[] = [
  // IB Physics (First Assessment 2025)
  {
    id: "ib-sl-paper1-official",
    syllabus: "ib",
    title: "IB SL Paper 1 (1A + 1B) · 45 marks · 90 min",
    subtitle:
      "Official IB 2025 SL Paper 1 combined sitting (Tools & Themes A–E, g = 9.8 m s⁻²): 25×1m Paper 1A MCQs plus ~20m Paper 1B Data-Based & Experimental questions.",
    badgeLabel: "45 marks · 90 min",
    formatMode: "mixed",
    level: "SL",
    questionCount: 29,
    targetTotalMarks: 45,
    durationMinutes: 90,
    mcqCount: 25,
    structuredCount: 4,
  },
  {
    id: "ib-sl-paper2-official",
    syllabus: "ib",
    title: "IB SL Paper 2 · 55 marks · 90 min",
    subtitle:
      "Official IB 2025 SL Paper 2 blueprint (Themes A–E): short-answer and extended-response structured questions totalling ~55 marks with M1/A1 rubrics.",
    badgeLabel: "55 marks · 90 min",
    formatMode: "structured",
    level: "SL",
    questionCount: 10,
    targetTotalMarks: 55,
    durationMinutes: 90,
    mcqCount: 0,
    structuredCount: 10,
  },
  {
    id: "ib-hl-paper1-official",
    syllabus: "ib",
    title: "IB HL Paper 1 (1A + 1B) · 60 marks · 120 min",
    subtitle:
      "Official IB 2025 HL Paper 1 combined sitting (SL core + AHL, g = 9.8 m s⁻²): 40×1m Paper 1A MCQs plus ~20m Paper 1B Data-Based & Experimental questions.",
    badgeLabel: "60 marks · 120 min",
    formatMode: "mixed",
    level: "HL",
    questionCount: 44,
    targetTotalMarks: 60,
    durationMinutes: 120,
    mcqCount: 40,
    structuredCount: 4,
  },
  {
    id: "ib-hl-paper2-official",
    syllabus: "ib",
    title: "IB HL Paper 2 · 90 marks · 150 min",
    subtitle:
      "Official IB 2025 HL Paper 2 blueprint (SL core + AHL Themes A–E): short-answer and extended-response structured questions totalling ~90 marks.",
    badgeLabel: "90 marks · 150 min",
    formatMode: "structured",
    level: "HL",
    questionCount: 16,
    targetTotalMarks: 90,
    durationMinutes: 150,
    mcqCount: 0,
    structuredCount: 16,
  },
  {
    id: "ib-sl-paper1b-official",
    syllabus: "ib",
    title: "IB SL Paper 1B Data-Based · 20 marks · 45 min",
    subtitle:
      "Focused IB 2025 SL Paper 1B experimental design, uncertainty propagation, error bars, and graphical data-analysis practice (~20 marks).",
    badgeLabel: "20 marks · 45 min",
    formatMode: "structured",
    level: "SL",
    questionCount: 4,
    targetTotalMarks: 20,
    durationMinutes: 45,
    mcqCount: 0,
    structuredCount: 4,
  },
  {
    id: "ib-hl-paper1b-official",
    syllabus: "ib",
    title: "IB HL Paper 1B Data-Based · 20 marks · 45 min",
    subtitle:
      "Focused IB 2025 HL Paper 1B experimental design, log-linearization, error bars, and graphical data-analysis practice (~20 marks).",
    badgeLabel: "20 marks · 45 min",
    formatMode: "structured",
    level: "HL",
    questionCount: 4,
    targetTotalMarks: 20,
    durationMinutes: 45,
    mcqCount: 0,
    structuredCount: 4,
  },
  {
    id: "ib-paper-1a-sprint",
    syllabus: "ib",
    title: "IB Paper 1A Sprint · 20 MCQs · 30 min",
    subtitle:
      "20 four-option Paper 1A multiple-choice questions across Themes A–E with Data Booklet conventions (g = 9.8 m s⁻²).",
    badgeLabel: "20 MCQs · 30 min",
    formatMode: "mcq",
    questionCount: 20,
    durationMinutes: 30,
    mcqCount: 20,
    structuredCount: 0,
  },
  {
    id: "ib-paper-2-structured",
    syllabus: "ib",
    title: "IB Paper 2 Structured · ~25 marks · 40 min",
    subtitle:
      "Multipart extended-response Paper 2 questions with step-by-step examiner mark schemes (M1/A1).",
    badgeLabel: "~25 marks · 40 min",
    formatMode: "structured",
    questionCount: 5,
    targetTotalMarks: 25,
    durationMinutes: 40,
    mcqCount: 0,
    structuredCount: 5,
  },
  {
    id: "ib-full-mixed",
    syllabus: "ib",
    title: "IB Full Mixed Exam · 45 min",
    subtitle:
      "Combined Paper 1A multiple-choice sprint plus Paper 2 multipart structured problems across Themes A–E.",
    badgeLabel: "20 Qs · 45 min",
    formatMode: "mixed",
    questionCount: 20,
    durationMinutes: 45,
    mcqCount: 16,
    structuredCount: 4,
  },

  // UK A-Level Physics (DfE Core + AQA 7407/7408)
  {
    id: "alevel-as-paper1-official",
    syllabus: "alevel",
    title: "AQA AS Paper 1 (7407/1) · 70 marks · 90 min",
    subtitle:
      "Official AQA 7407/1 blueprint (Sections 1–5, Year 12): short and long structured questions totalling ~70 marks (g = 9.81 m s⁻²).",
    badgeLabel: "70 marks · 90 min",
    formatMode: "structured",
    level: "Y12",
    questionCount: 12,
    targetTotalMarks: 70,
    durationMinutes: 90,
    mcqCount: 0,
    structuredCount: 12,
  },
  {
    id: "alevel-as-paper2-official",
    syllabus: "alevel",
    title: "AQA AS Paper 2 (7407/2) · 70 marks · 90 min",
    subtitle:
      "Official AQA 7407/2 blueprint (Sections 1–5, Year 12): Practical/Data Analysis (~20m), Synoptic Structured (~20m), and 30×1m MCQs (30m).",
    badgeLabel: "70 marks · 90 min",
    formatMode: "mixed",
    level: "Y12",
    questionCount: 38,
    targetTotalMarks: 70,
    durationMinutes: 90,
    mcqCount: 30,
    structuredCount: 8,
  },
  {
    id: "alevel-a2-paper1-official",
    syllabus: "alevel",
    title: "AQA A-Level Paper 1 (7408/1) · 85 marks · 120 min",
    subtitle:
      "Official AQA 7408/1 blueprint (Sections 1–5 & 6.1 Periodic Motion): ~60m structured questions plus 25×1m MCQs (25m).",
    badgeLabel: "85 marks · 120 min",
    formatMode: "mixed",
    level: "Y13",
    questionCount: 35,
    targetTotalMarks: 85,
    durationMinutes: 120,
    mcqCount: 25,
    structuredCount: 10,
  },
  {
    id: "alevel-a2-paper2-official",
    syllabus: "alevel",
    title: "AQA A-Level Paper 2 (7408/2) · 85 marks · 120 min",
    subtitle:
      "Official AQA 7408/2 blueprint (Sections 6.2 Thermal, 7 Fields & 8 Nuclear): ~60m structured questions plus 25×1m MCQs (25m).",
    badgeLabel: "85 marks · 120 min",
    formatMode: "mixed",
    level: "Y13",
    questionCount: 35,
    targetTotalMarks: 85,
    durationMinutes: 120,
    mcqCount: 25,
    structuredCount: 10,
  },
  {
    id: "alevel-a2-paper3-official",
    syllabus: "alevel",
    title: "AQA A-Level Paper 3 (7408/3) · 80 marks · 120 min",
    subtitle:
      "Official AQA 7408/3 blueprint: Section A Practical Skills & Data Analysis (~45m) plus Section B single Option topic from 3.9–3.13 (~35m).",
    badgeLabel: "80 marks · 120 min",
    formatMode: "structured",
    level: "Y13",
    questionCount: 14,
    targetTotalMarks: 80,
    durationMinutes: 120,
    mcqCount: 0,
    structuredCount: 14,
  },
  {
    id: "alevel-core-mock",
    syllabus: "alevel",
    title: "UK A-Level Core Mock · 25 Qs · 40 min",
    subtitle:
      "Balanced Section A/B structured questions and multiple-choice items across Sections 1–8 (g = 9.81 m s⁻²).",
    badgeLabel: "25 Qs · 40 min",
    formatMode: "mixed",
    questionCount: 25,
    durationMinutes: 40,
    mcqCount: 21,
    structuredCount: 4,
  },
  {
    id: "alevel-mcq-sprint",
    syllabus: "alevel",
    title: "A-Level MCQ Sprint · 20 Qs · 30 min",
    subtitle:
      "20 synoptic UK A-Level multiple-choice questions testing quantitative fluency and experimental skills.",
    badgeLabel: "20 MCQs · 30 min",
    formatMode: "mcq",
    questionCount: 20,
    durationMinutes: 30,
    mcqCount: 20,
    structuredCount: 0,
  },
  {
    id: "alevel-paper-2-structured",
    syllabus: "alevel",
    title: "A-Level Structured Practice · ~25 marks · 40 min",
    subtitle:
      "Multi-step UK A-Level structured calculations and derivations with point-by-point rubric marking.",
    badgeLabel: "~25 marks · 40 min",
    formatMode: "structured",
    questionCount: 5,
    targetTotalMarks: 25,
    durationMinutes: 40,
    mcqCount: 0,
    structuredCount: 5,
  },

  // NCUK International Foundation Year (IFYPH005)
  {
    id: "ncuk-eos1-official",
    syllabus: "ncuk",
    title: "NCUK IFY EoS1 Exam · 22 Qs · 60 marks · 90 min",
    subtitle:
      "Official IFYPH005 Semester 1 blueprint (AC1–AC4.4): 10 MCQs, 5×2m short, 5×4m application, and 2×10m longer structured questions.",
    badgeLabel: "60 marks · 90 min",
    formatMode: "mixed",
    level: "IFY-S1",
    questionCount: 22,
    targetTotalMarks: 60,
    durationMinutes: 90,
    mcqCount: 10,
    structuredCount: 12,
  },
  {
    id: "ncuk-final-official",
    syllabus: "ncuk",
    title: "NCUK IFY Cumulative Final · 40 Qs · 100 marks · 150 min",
    subtitle:
      "Official IFYPH005 cumulative exam (AC1–AC8): 20 MCQs, 7 short (15m), 10 application (35m), and 3×10m longer structured questions.",
    badgeLabel: "100 marks · 150 min",
    formatMode: "mixed",
    level: "all",
    questionCount: 40,
    targetTotalMarks: 100,
    durationMinutes: 150,
    mcqCount: 20,
    structuredCount: 20,
  },
  {
    id: "ncuk-exam-simulation",
    syllabus: "ncuk",
    title: "NCUK IFY Exam Simulation · 25 Qs · 40 min",
    subtitle:
      "Cumulative IFYPH005 exam simulation combining 20 Section A MCQs and 5 structured problems across AC1–AC8.",
    badgeLabel: "25 Qs · 40 min",
    formatMode: "mixed",
    questionCount: 25,
    durationMinutes: 40,
    mcqCount: 20,
    structuredCount: 5,
  },
  {
    id: "ncuk-mcq-sprint",
    syllabus: "ncuk",
    title: "NCUK Section A Sprint · 20 MCQs · 30 min",
    subtitle:
      "20 Section A multiple-choice questions aligned to the NCUK Data, Formulae & Relationships booklet (g = 9.81 m s⁻²).",
    badgeLabel: "20 MCQs · 30 min",
    formatMode: "mcq",
    questionCount: 20,
    durationMinutes: 30,
    mcqCount: 20,
    structuredCount: 0,
  },
  {
    id: "ncuk-structured-paper",
    syllabus: "ncuk",
    title: "NCUK Section B Structured · ~25 marks · 40 min",
    subtitle:
      "Multipart Section B calculation and application problems with explicit M1/A1 mark-scheme criteria.",
    badgeLabel: "~25 marks · 40 min",
    formatMode: "structured",
    questionCount: 5,
    targetTotalMarks: 25,
    durationMinutes: 40,
    mcqCount: 0,
    structuredCount: 5,
  },
];

export const EXTENDED_BOARD_MOCK_PAPER_PRESETS: readonly MockPaperPreset[] = [
  // Cambridge International AS & A Level Physics (9702)
  {
    id: "caie-as-paper1-official",
    syllabus: "caie",
    title: "CAIE 9702 Paper 1 AS Multiple Choice · 40 marks · 75 min",
    subtitle:
      "Official Cambridge International 9702/12 AS blueprint (Topics 1–11, g = 9.81 m s⁻², T/K = T/°C + 273.15): 40×1m four-option MCQs.",
    badgeLabel: "40 MCQs · 75 min",
    formatMode: "mcq",
    level: "AS",
    questionCount: 40,
    targetTotalMarks: 40,
    durationMinutes: 75,
    mcqCount: 40,
    structuredCount: 0,
  },
  {
    id: "caie-as-paper2-official",
    syllabus: "caie",
    title: "CAIE 9702 Paper 2 AS Structured · 60 marks · 75 min",
    subtitle:
      "Official Cambridge International 9702/22 AS structured paper (Topics 1–11): multipart calculation, 'Show that', and qualitative questions.",
    badgeLabel: "60 marks · 75 min",
    formatMode: "structured",
    level: "AS",
    questionCount: 8,
    targetTotalMarks: 60,
    durationMinutes: 75,
    mcqCount: 0,
    structuredCount: 8,
  },
  {
    id: "caie-a2-paper4-official",
    syllabus: "caie",
    title: "CAIE 9702 Paper 4 A2 Structured · 100 marks · 120 min",
    subtitle:
      "Official Cambridge International 9702/42 A Level structured paper (Topics 12–25, ΔU = q + W): deep multi-step structured questions.",
    badgeLabel: "100 marks · 120 min",
    formatMode: "structured",
    level: "A2",
    questionCount: 11,
    targetTotalMarks: 100,
    durationMinutes: 120,
    mcqCount: 0,
    structuredCount: 11,
  },
  {
    id: "caie-a2-paper5-official",
    syllabus: "caie",
    title: "CAIE 9702 Paper 5 Planning, Analysis & Evaluation · 30 marks · 75 min",
    subtitle:
      "Official Cambridge International 9702/52 blueprint: Q1 Experimental Planning (15m) + Q2 Linearized Data, Error Bars & Worst-Fit Line (15m).",
    badgeLabel: "30 marks · 75 min",
    formatMode: "structured",
    level: "A2",
    questionCount: 2,
    targetTotalMarks: 30,
    durationMinutes: 75,
    mcqCount: 0,
    structuredCount: 2,
  },
  // Pearson Edexcel International Advanced Level (WPH11–WPH16)
  {
    id: "edexcel-ial-wph11-official",
    syllabus: "edexcel-ial",
    title: "Edexcel IAL Unit 1 (WPH11) Mechanics & Materials · 80 marks · 90 min",
    subtitle:
      "Official Pearson Edexcel IAL WPH11 blueprint (g = 9.81 m s⁻²): 10×1m Section A MCQs plus 70m Section B structured & 6-mark linkage questions.",
    badgeLabel: "80 marks · 90 min",
    formatMode: "mixed",
    level: "IAS",
    questionCount: 18,
    targetTotalMarks: 80,
    durationMinutes: 90,
    mcqCount: 10,
    structuredCount: 8,
  },
  {
    id: "edexcel-ial-wph14-official",
    syllabus: "edexcel-ial",
    title: "Edexcel IAL Unit 4 (WPH14) Further Mechanics, Fields & Particles · 90 marks · 105 min",
    subtitle:
      "Official Pearson Edexcel IAL WPH14 IA2 blueprint: 10×1m Section A MCQs plus 80m Section B synoptic structured problems.",
    badgeLabel: "90 marks · 105 min",
    formatMode: "mixed",
    level: "IA2",
    questionCount: 18,
    targetTotalMarks: 90,
    durationMinutes: 105,
    mcqCount: 10,
    structuredCount: 8,
  },
  // College Board AP Physics 1 & 2 (Fall 2024 CED)
  {
    id: "ap1-full-exam-official",
    syllabus: "ap1",
    title: "AP Physics 1 (Fall 2024 CED Units 1–8 incl. Fluids) · 44 Qs · 180 min",
    subtitle:
      "Updated AP Physics 1 exam blueprint (g = 9.8 m/s²): 40 four-option MCQs (80 min) + 4 FRQs (MR, TBR, Experimental Design & Analysis, QQT; 100 min).",
    badgeLabel: "40 MCQ + 4 FRQ · 180 min",
    formatMode: "mixed",
    level: "AP1",
    questionCount: 44,
    targetTotalMarks: 80,
    durationMinutes: 180,
    mcqCount: 40,
    structuredCount: 4,
  },
  {
    id: "ap2-full-exam-official",
    syllabus: "ap2",
    title: "AP Physics 2 (Fall 2024 CED Units 9–15) · 44 Qs · 180 min",
    subtitle:
      "Updated AP Physics 2 exam blueprint (Thermo ΔU = Q + W, E&M, Circuits/RC, Waves/Sound, Optics, Modern; Fluids excluded): 40 MCQs + 4 FRQs.",
    badgeLabel: "40 MCQ + 4 FRQ · 180 min",
    formatMode: "mixed",
    level: "AP2",
    questionCount: 44,
    targetTotalMarks: 80,
    durationMinutes: 180,
    mcqCount: 40,
    structuredCount: 4,
  },
];

export function getMockPresetsForSyllabus(
  syllabus: SyllabusId,
): MockPaperPreset[] {
  return [
    ...MOCK_PAPER_PRESETS,
    ...EXTENDED_BOARD_MOCK_PAPER_PRESETS,
  ].filter((preset) => preset.syllabus === syllabus);
}

export function createConfigFromPreset(
  preset: MockPaperPreset,
  overrides: Partial<MockPaperConfig> = {},
): MockPaperConfig {
  return {
    presetId: preset.id,
    title: preset.title,
    syllabus: preset.syllabus,
    level: preset.level ?? "all",
    formatMode: preset.formatMode,
    questionCount: preset.questionCount,
    targetTotalMarks: preset.targetTotalMarks,
    durationMinutes: preset.durationMinutes,
    mcqCount: preset.mcqCount,
    structuredCount: preset.structuredCount,
    ...overrides,
  };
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
  rng: () => number,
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

export type OfficialNcukBlueprintId =
  | "ncuk-eos1-official"
  | "ncuk-final-official";

export function isOfficialNcukBlueprintId(
  presetId?: string,
): presetId is OfficialNcukBlueprintId {
  return (
    presetId === "ncuk-eos1-official" || presetId === "ncuk-final-official"
  );
}

interface NcukBlueprintSlot {
  format: "mcq" | "structured";
  targetMarks: number;
  preferredTopics?: readonly string[];
  semester?: "S1" | "S2";
  preferQualitative?: boolean;
  /** Prefer staying inside the requested semester even when relaxing exact marks slightly (e.g. S2 8-9m vs S1 10m) */
  preferSemesterNearRange?: readonly [number, number];
}

const QUALITATIVE_STYLES = new Set([
  "qualitative",
  "definition",
  "sketch",
  "experimental",
]);

const QUALITATIVE_FAMILY_HINT_RE =
  /qualitative|definition|conceptual|brownian|ideal-meters|iv-curve|couples-equilibrium/i;

function isQualitativeIndexRow(row: PublicQuestionIndexRow): boolean {
  if (row.questionStyle) {
    return QUALITATIVE_STYLES.has(row.questionStyle.toLowerCase());
  }
  return QUALITATIVE_FAMILY_HINT_RE.test(row.familyGroupKey);
}

function rowMatchesNcukSemester(
  row: PublicQuestionIndexRow,
  semester: "S1" | "S2",
): boolean {
  return row.syllabi.some((tag) => {
    const resolved = resolveNcukSemester(tag);
    return resolved === semester || resolved === "both";
  });
}

function rowMatchesNcukTopic(
  row: PublicQuestionIndexRow,
  topics: readonly string[],
): boolean {
  return row.syllabi.some(
    (tag) => tag.syllabus === "ncuk" && topics.includes(tag.topicId),
  );
}

function pickNcukBlueprintSlot(
  shuffledPool: readonly PublicQuestionIndexRow[],
  slot: NcukBlueprintSlot,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
): PublicQuestionIndexRow | null {
  const candidates = shuffledPool.filter(
    (row) =>
      row.format === slot.format &&
      !usedIds.has(row.id) &&
      !usedFamilies.has(row.familyGroupKey),
  );
  if (candidates.length === 0) {
    return null;
  }

  let bestRow: PublicQuestionIndexRow | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const row = candidates[idx];
    const markDelta = Math.abs(row.totalMarks - slot.targetMarks);
    const semesterMatch = slot.semester
      ? rowMatchesNcukSemester(row, slot.semester)
      : true;
    const topicMatch =
      slot.preferredTopics && slot.preferredTopics.length > 0
        ? rowMatchesNcukTopic(row, slot.preferredTopics)
        : true;
    const styleMatch =
      typeof slot.preferQualitative === "boolean"
        ? isQualitativeIndexRow(row) === slot.preferQualitative
        : true;

    // Tiered penalty:
    // 1. Exact mark tier (or S2 near-range 8-10m when explicitly configured for Final Section 4)
    // 2. Semester alignment
    // 3. Topic quota alignment
    // 4. Qualitative/quantitative balance
    // Deterministic shuffled index breaks ties.
    let markPenalty: number;
    if (markDelta === 0) {
      markPenalty = 0;
    } else if (
      semesterMatch &&
      slot.preferSemesterNearRange &&
      row.totalMarks >= slot.preferSemesterNearRange[0] &&
      row.totalMarks <= slot.preferSemesterNearRange[1]
    ) {
      markPenalty = 400 + markDelta * 50;
    } else {
      markPenalty = 1000 + markDelta * 1000;
    }

    const semesterPenalty = semesterMatch ? 0 : 600;
    const topicPenalty = topicMatch ? 0 : 120;
    const stylePenalty = styleMatch ? 0 : 30;
    const score =
      markPenalty + semesterPenalty + topicPenalty + stylePenalty + idx * 1e-4;

    if (score < bestScore) {
      bestScore = score;
      bestRow = row;
    }
  }

  if (bestRow) {
    usedIds.add(bestRow.id);
    usedFamilies.add(bestRow.familyGroupKey);
  }
  return bestRow;
}

const NCUK_EOS1_SECTIONS: {
  section1Mcq: readonly NcukBlueprintSlot[];
  section2Short: readonly NcukBlueprintSlot[];
  section3Application: readonly NcukBlueprintSlot[];
  section4Longer: readonly NcukBlueprintSlot[];
} = {
  // Section 1 (Q1-10): 10 x 1m MCQs (AC1:1, AC2:3, AC3:3, AC4:3; 5 qual + 5 calc)
  section1Mcq: [
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac1"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: false },
  ],
  // Section 2 (Q11-15): 5 x 2m short structured (AC2:2, AC3:2, AC4:1)
  section2Short: [
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: true },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: true },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: true },
  ],
  // Section 3 (Q16-20): 5 x 4m application/calculation (AC2:2, AC3:2, AC4:1)
  section3Application: [
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac3", "ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: false },
  ],
  // Section 4 (Q21-22): 2 x 10m longer structured (1 AC4 + 1 AC3/AC2)
  section4Longer: [
    { format: "structured", targetMarks: 10, preferredTopics: ["ncuk-ac4"], semester: "S1" },
    { format: "structured", targetMarks: 10, preferredTopics: ["ncuk-ac3", "ncuk-ac2"], semester: "S1" },
  ],
};

const NCUK_FINAL_SECTIONS: {
  section1Mcq: readonly NcukBlueprintSlot[];
  section2Short: readonly NcukBlueprintSlot[];
  section3Application: readonly NcukBlueprintSlot[];
  section4Longer: readonly NcukBlueprintSlot[];
} = {
  // Section 1 (Q1-20): 20 x 1m MCQs (10 S1 + 10 S2, ~45% qualitative)
  section1Mcq: [
    // 10 S1
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac1"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S1", preferQualitative: false },
    // 10 S2
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S2", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac4"], semester: "S2", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac5"], semester: "S2", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac5"], semester: "S2", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac6"], semester: "S2", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac6"], semester: "S2", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac7"], semester: "S2", preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac7"], semester: "S2", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac8"], semester: "S2", preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredTopics: ["ncuk-ac8"], semester: "S2", preferQualitative: false },
  ],
  // Section 2 (Q21-27): 7 short structured (15m: 6 x 2m + 1 x 3m across S1 & S2)
  section2Short: [
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac1"], semester: "S1", preferQualitative: true },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac2"], semester: "S1", preferQualitative: false },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac3"], semester: "S1", preferQualitative: true },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac5"], semester: "S2", preferQualitative: true },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac6"], semester: "S2", preferQualitative: false },
    { format: "structured", targetMarks: 2, preferredTopics: ["ncuk-ac7"], semester: "S2", preferQualitative: true },
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac8", "ncuk-ac4"], semester: "S2", preferQualitative: false },
  ],
  // Section 3 (Q28-37): 10 application/calculation (35m: 5 x 3m + 5 x 4m across AC1-AC8)
  section3Application: [
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac1", "ncuk-ac2"], semester: "S1" },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac2"], semester: "S1" },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac3"], semester: "S1" },
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac3", "ncuk-ac2"], semester: "S1" },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac4"], semester: "S1" },
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac4"], semester: "S2" },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac5"], semester: "S2" },
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac6"], semester: "S2" },
    { format: "structured", targetMarks: 4, preferredTopics: ["ncuk-ac7"], semester: "S2" },
    { format: "structured", targetMarks: 3, preferredTopics: ["ncuk-ac8"], semester: "S2" },
  ],
  // Section 4 (Q38-40): 3 x 10m longer structured (30m: 1-2 S1 10m + 1-2 S2 8-10m fallback)
  section4Longer: [
    { format: "structured", targetMarks: 10, preferredTopics: ["ncuk-ac4"], semester: "S1" },
    { format: "structured", targetMarks: 10, preferredTopics: ["ncuk-ac3", "ncuk-ac2"], semester: "S1" },
    {
      format: "structured",
      targetMarks: 10,
      preferredTopics: ["ncuk-ac5", "ncuk-ac6", "ncuk-ac7", "ncuk-ac8", "ncuk-ac4"],
      semester: "S2",
      preferSemesterNearRange: [8, 10],
    },
  ],
};

export interface OfficialNcukBlueprintAssembly {
  mcqRows: PublicQuestionIndexRow[];
  shortStructuredRows: PublicQuestionIndexRow[];
  applicationStructuredRows: PublicQuestionIndexRow[];
  longerStructuredRows: PublicQuestionIndexRow[];
  orderedRows: PublicQuestionIndexRow[];
}

/**
 * Assembles an authentic NCUK `IFYPH005` 4-section paper (`ncuk-eos1-official`
 * or `ncuk-final-official`) with strict unique-`familyGroupKey` enforcement,
 * module & qualitative/quantitative quotas, and graceful nearest-tier fallback
 * when run against partial banks.
 */
export function assembleOfficialNcukBlueprint(
  eligibleRows: readonly PublicQuestionIndexRow[],
  blueprintId: OfficialNcukBlueprintId,
  rng: () => number,
): OfficialNcukBlueprintAssembly {
  const blueprint =
    blueprintId === "ncuk-eos1-official"
      ? NCUK_EOS1_SECTIONS
      : NCUK_FINAL_SECTIONS;

  const shuffled = deterministicShuffle(eligibleRows, rng);
  const usedFamilies = new Set<string>();
  const usedIds = new Set<string>();

  // Fill rarest mark tiers first (Section 4 -> Section 2 -> Section 3 -> Section 1)
  // so shared families never starve the 10-mark or 2-mark tiers.
  const longerStructuredRows: PublicQuestionIndexRow[] = [];
  for (const slot of blueprint.section4Longer) {
    const picked = pickNcukBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
    if (picked) longerStructuredRows.push(picked);
  }

  const shortStructuredRows: PublicQuestionIndexRow[] = [];
  for (const slot of blueprint.section2Short) {
    const picked = pickNcukBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
    if (picked) shortStructuredRows.push(picked);
  }

  const applicationStructuredRows: PublicQuestionIndexRow[] = [];
  for (const slot of blueprint.section3Application) {
    const picked = pickNcukBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
    if (picked) applicationStructuredRows.push(picked);
  }

  const mcqRows: PublicQuestionIndexRow[] = [];
  for (const slot of blueprint.section1Mcq) {
    const picked = pickNcukBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
    if (picked) mcqRows.push(picked);
  }

  const targetTotalCount =
    blueprint.section1Mcq.length +
    blueprint.section2Short.length +
    blueprint.section3Application.length +
    blueprint.section4Longer.length;

  // Graceful top-up if a partial bank lacked enough unique structured families
  // while unused unique-family items remain in the other format.
  const currentTotal =
    mcqRows.length +
    shortStructuredRows.length +
    applicationStructuredRows.length +
    longerStructuredRows.length;
  const shortfall = targetTotalCount - currentTotal;
  if (shortfall > 0) {
    const topUp = selectStratifiedUniqueFamilies(
      eligibleRows,
      "ncuk",
      shortfall,
      usedFamilies,
      usedIds,
      rng,
    );
    for (const row of topUp) {
      if (row.format === "mcq") {
        mcqRows.push(row);
      } else {
        applicationStructuredRows.push(row);
      }
    }
  }

  mcqRows.sort(
    (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty],
  );
  const sortStructuredByMarksThenDifficulty = (
    a: PublicQuestionIndexRow,
    b: PublicQuestionIndexRow,
  ): number =>
    a.totalMarks - b.totalMarks ||
    DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty];

  shortStructuredRows.sort(sortStructuredByMarksThenDifficulty);
  applicationStructuredRows.sort(sortStructuredByMarksThenDifficulty);
  longerStructuredRows.sort(sortStructuredByMarksThenDifficulty);

  return {
    mcqRows,
    shortStructuredRows,
    applicationStructuredRows,
    longerStructuredRows,
    orderedRows: [
      ...mcqRows,
      ...shortStructuredRows,
      ...applicationStructuredRows,
      ...longerStructuredRows,
    ],
  };
}

export type OfficialAlevelBlueprintId =
  | "alevel-as-paper1-official"
  | "alevel-as-paper2-official"
  | "alevel-a2-paper1-official"
  | "alevel-a2-paper2-official"
  | "alevel-a2-paper3-official";

const OFFICIAL_ALEVEL_BLUEPRINT_IDS = new Set<string>([
  "alevel-as-paper1-official",
  "alevel-as-paper2-official",
  "alevel-a2-paper1-official",
  "alevel-a2-paper2-official",
  "alevel-a2-paper3-official",
]);

export function isOfficialAlevelBlueprintId(
  presetId?: string,
): presetId is OfficialAlevelBlueprintId {
  return Boolean(presetId && OFFICIAL_ALEVEL_BLUEPRINT_IDS.has(presetId));
}

/**
 * Cross-board (OCR-A / Edexcel / CIE / IB / NCUK) families that are explicitly
 * excluded from Official AQA 7407/7408 mock & PDF presets while remaining
 * visible in general UK A-Level practice for OCR-A and Edexcel students.
 * Any family whose `templateArchetype` starts with `al-xb-` is also excluded
 * from Official AQA presets.
 */
export const AQA_EXCLUDED_CROSSBOARD_FAMILIES: ReadonlySet<string> = new Set([
  "malus-polarized-analyzer-transmission",
  "malus-unpolarized-two-filter-chain",
  "dimensional-homogeneity-tension-wave-speed",
  "incline-dynamic-friction-coefficient",
  "bohr-hydrogenic-ion-series-limit",
  "ncuk-drift-velocity-conductor-wire",
  "series-parallel-capacitor-network-analysis",
  "ncuk-capacitor-voltage-breakdown-rating",
  "hydrostatic-depth-pressure-uncertainty",
  "planetary-exterior-interior-field",
  "bainbridge-mass-spectrometer-isotope-separation",
  "crossed-fields-wein-velocity-selector",
  "archimedes-upthrust-and-solution-density",
  "hydrostatic-gauge-absolute-base-force",
  "layered-tank-and-utube-hydrostatics",
  "brownian-motion-smoke-cell-evidence",
]);

export function extractTemplateArchetypeFromFamilyKey(
  familyGroupKey: string,
): string {
  const sepIdx = familyGroupKey.lastIndexOf("::");
  const archetype =
    sepIdx >= 0 ? familyGroupKey.slice(sepIdx + 2) : familyGroupKey;
  return archetype.trim().toLowerCase();
}

export function isAqaExcludedCrossboardRow(
  row: Pick<PublicQuestionIndexRow, "familyGroupKey">,
): boolean {
  const normalizedKey = row.familyGroupKey.trim().toLowerCase();
  const archetype = extractTemplateArchetypeFromFamilyKey(normalizedKey);
  if (archetype.startsWith("al-xb-")) {
    return true;
  }
  return (
    AQA_EXCLUDED_CROSSBOARD_FAMILIES.has(archetype) ||
    AQA_EXCLUDED_CROSSBOARD_FAMILIES.has(normalizedKey)
  );
}

export const ALEVEL_PAPER1_SUBTOPIC_IDS: readonly string[] = [
  ...ALEVEL_AS_SUBTOPIC_IDS,
  "alevel-3-6-1-periodic-motion-shm",
];

export const ALEVEL_PAPER2_SUBTOPIC_IDS: readonly string[] = [
  "alevel-3-6-2-thermal-physics",
  "alevel-3-7-2-gravitational-fields",
  "alevel-3-7-3-electric-fields",
  "alevel-3-7-4-capacitance",
  "alevel-3-7-5-magnetic-fields-induction-ac",
  "alevel-3-8-nuclear-decay-energy",
];

const ALEVEL_AS_SUBTOPIC_SET = new Set<string>(ALEVEL_AS_SUBTOPIC_IDS);
const ALEVEL_AS_TOPIC_SET = new Set<string>(ALEVEL_AS_TOPIC_IDS);
const ALEVEL_PAPER1_SUBTOPIC_SET = new Set<string>(ALEVEL_PAPER1_SUBTOPIC_IDS);
const ALEVEL_PAPER2_SUBTOPIC_SET = new Set<string>(ALEVEL_PAPER2_SUBTOPIC_IDS);
const ALEVEL_PAPER2_FALLBACK_TOPIC_SET = new Set<string>([
  "alevel-sec7-fields-consequences",
  "alevel-sec8-nuclear-physics",
]);
const ALEVEL_OPTION_SUBTOPIC_SET = new Set<string>(ALEVEL_OPTION_SUBTOPIC_IDS);

const PRACTICAL_FAMILY_HINT_RE =
  /al-prac-|practical|rp\d+|uncertainty|uncertainties|error-bar|worst-fit|lineariz|vernier|micrometer|oscilloscope|precaution|gradient|false-origin/i;

interface AlevelBlueprintSlot {
  format: "mcq" | "structured";
  targetMarks: number;
  preferredSubtopics?: readonly string[];
  preferQualitative?: boolean;
  preferPractical?: boolean;
}

function rowMatchesAlevelSubtopicScope(
  row: PublicQuestionIndexRow,
  allowedSubtopics: ReadonlySet<string>,
  fallbackTopics?: ReadonlySet<string>,
): boolean {
  return row.syllabi.some((tag) => {
    if (tag.syllabus !== "alevel") return false;
    if (tag.subtopicId) {
      return allowedSubtopics.has(tag.subtopicId);
    }
    return fallbackTopics ? fallbackTopics.has(tag.topicId) : false;
  });
}

function rowMatchesPreferredAlevelSubtopics(
  row: PublicQuestionIndexRow,
  preferredSubtopics: readonly string[],
): boolean {
  return row.syllabi.some(
    (tag) =>
      tag.syllabus === "alevel" &&
      Boolean(tag.subtopicId && preferredSubtopics.includes(tag.subtopicId)),
  );
}

function rowIsAlevelOption(row: PublicQuestionIndexRow): boolean {
  return row.syllabi.some(
    (tag) =>
      tag.syllabus === "alevel" &&
      (tag.topicId === "alevel-options-9-13" ||
        Boolean(tag.subtopicId && ALEVEL_OPTION_SUBTOPIC_SET.has(tag.subtopicId))),
  );
}

function isStrongPracticalAlevelRow(row: PublicQuestionIndexRow): boolean {
  if (row.questionStyle?.toLowerCase() === "experimental") {
    return true;
  }
  if (
    row.syllabi.some(
      (tag) =>
        tag.syllabus === "alevel" &&
        (tag.subtopicId === "alevel-3-1-si-uncertainties-estimation" ||
          tag.topicId === "alevel-sec1-measurements-errors"),
    )
  ) {
    return true;
  }
  return PRACTICAL_FAMILY_HINT_RE.test(row.familyGroupKey);
}

function isPracticalAlevelRow(row: PublicQuestionIndexRow): boolean {
  if (isStrongPracticalAlevelRow(row)) {
    return true;
  }
  return (
    row.chunkKey === "graphs" ||
    row.visualFamily === "graphs" ||
    row.visualFamily === "cartesian_plot"
  );
}

function pickAlevelBlueprintSlot(
  shuffledPool: readonly PublicQuestionIndexRow[],
  slot: AlevelBlueprintSlot,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
): PublicQuestionIndexRow | null {
  const candidates = shuffledPool.filter(
    (row) =>
      row.format === slot.format &&
      !usedIds.has(row.id) &&
      !usedFamilies.has(row.familyGroupKey),
  );
  if (candidates.length === 0) {
    return null;
  }

  let bestRow: PublicQuestionIndexRow | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const row = candidates[idx];
    const markDelta = Math.abs(row.totalMarks - slot.targetMarks);
    const subtopicMatch =
      slot.preferredSubtopics && slot.preferredSubtopics.length > 0
        ? rowMatchesPreferredAlevelSubtopics(row, slot.preferredSubtopics)
        : true;
    const styleMatch =
      typeof slot.preferQualitative === "boolean"
        ? isQualitativeIndexRow(row) === slot.preferQualitative
        : true;

    let practicalPenalty = 0;
    if (slot.preferPractical) {
      if (isStrongPracticalAlevelRow(row)) {
        practicalPenalty = 0;
      } else if (isPracticalAlevelRow(row)) {
        practicalPenalty = 180;
      } else {
        practicalPenalty = 50_000;
      }
    }

    const markPenalty = markDelta === 0 ? 0 : 1000 + markDelta * 1000;
    const subtopicPenalty = subtopicMatch ? 0 : 300;
    const stylePenalty = styleMatch ? 0 : 60;
    const score =
      practicalPenalty +
      markPenalty +
      subtopicPenalty +
      stylePenalty +
      idx * 1e-4;

    if (score < bestScore) {
      bestScore = score;
      bestRow = row;
    }
  }

  if (bestRow) {
    usedIds.add(bestRow.id);
    usedFamilies.add(bestRow.familyGroupKey);
  }
  return bestRow;
}

const ALEVEL_AS_PAPER1_SLOTS: readonly AlevelBlueprintSlot[] = [
  // 12 structured questions across Sections 1-5 summing to 70 marks (2 x 5m + 10 x 6m)
  { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
  { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-2-1-particles-quarks"] },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: false },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference", "alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum", "alevel-3-5-1-current-electricity"], preferQualitative: false },
];

const ALEVEL_AS_PAPER2_SECTIONS: {
  sectionAPractical: readonly AlevelBlueprintSlot[];
  sectionBSynoptic: readonly AlevelBlueprintSlot[];
  sectionCMcq: readonly AlevelBlueprintSlot[];
} = {
  // Section A (~20m): Practical skills & data analysis across Sections 1-5
  sectionAPractical: [
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
    { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation", "alevel-3-4-2-materials-young-modulus"], preferPractical: true },
    { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-5-1-current-electricity", "alevel-3-3-1-progressive-stationary-waves"], preferPractical: true },
    { format: "structured", targetMarks: 4, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum", "alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
  ],
  // Section B (~20m): Synoptic structured across Sections 1-5
  sectionBSynoptic: [
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena", "alevel-3-2-1-particles-quarks"], preferQualitative: true },
    { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference", "alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
    { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum", "alevel-3-4-2-materials-young-modulus"], preferQualitative: true },
    { format: "structured", targetMarks: 4, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
  ],
  // Section C (30m): 30 x 1m MCQs across Sections 1-5 (~40% qualitative when available)
  sectionCMcq: [
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-1-particles-quarks"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-1-particles-quarks"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-1-particles-quarks"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
  ],
};

const ALEVEL_A2_PAPER1_SECTIONS: {
  sectionAStructured: readonly AlevelBlueprintSlot[];
  sectionBMcq: readonly AlevelBlueprintSlot[];
} = {
  // Section A (~60m): 10 x 6m across 3.1-3.5 + 3.6.1 (qualitative/LoR + calculation mix)
  sectionAStructured: [
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-2-1-particles-quarks", "alevel-3-2-2-quantum-phenomena"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: false },
  ],
  // Section B (25m): 25 x 1m MCQs across 3.1-3.5 + 3.6.1 (10/25 = 40% qualitative when available)
  sectionBMcq: [
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-1-particles-quarks"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-1-particles-quarks"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-2-2-quantum-phenomena"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-3-2-refraction-diffraction-interference"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-4-2-materials-young-modulus"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-5-1-current-electricity"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm"], preferQualitative: false },
  ],
};

const ALEVEL_A2_PAPER2_SECTIONS: {
  sectionAStructured: readonly AlevelBlueprintSlot[];
  sectionBMcq: readonly AlevelBlueprintSlot[];
} = {
  // Section A (~60m): 10 x 6m across 3.6.2 Thermal + 3.7 Fields + 3.8 Nuclear
  sectionAStructured: [
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-2-gravitational-fields"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-4-capacitance"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: false },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: true },
    { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: false },
  ],
  // Section B (25m): 25 x 1m MCQs across 3.6.2, 3.7.2-3.7.5, 3.8 (10/25 = 40% qualitative)
  sectionBMcq: [
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-6-2-thermal-physics"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-2-gravitational-fields"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-2-gravitational-fields"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-2-gravitational-fields"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-3-electric-fields"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-4-capacitance"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-4-capacitance"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-4-capacitance"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-4-capacitance"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: true },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: false },
    { format: "mcq", targetMarks: 1, preferredSubtopics: ["alevel-3-8-nuclear-decay-energy"], preferQualitative: false },
  ],
};

const ALEVEL_A2_PAPER3_SECTION_A_SLOTS: readonly AlevelBlueprintSlot[] = [
  // Section A (~45m): 8 structured practical / data-analysis / Required Practical questions (5 x 6m + 3 x 5m = 45m)
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-3-1-progressive-stationary-waves", "alevel-3-3-2-refraction-diffraction-interference"], preferPractical: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-4-1-force-energy-momentum", "alevel-3-4-2-materials-young-modulus"], preferPractical: true },
  { format: "structured", targetMarks: 6, preferredSubtopics: ["alevel-3-6-1-periodic-motion-shm", "alevel-3-6-2-thermal-physics"], preferPractical: true },
  { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-5-1-current-electricity", "alevel-3-7-4-capacitance"], preferPractical: true },
  { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-7-5-magnetic-fields-induction-ac", "alevel-3-8-nuclear-decay-energy"], preferPractical: true },
  { format: "structured", targetMarks: 5, preferredSubtopics: ["alevel-3-1-si-uncertainties-estimation"], preferPractical: true },
];

const ALEVEL_A2_PAPER3_SECTION_B_TARGET_MARKS: readonly number[] = [
  6, 6, 6, 6, 6, 5,
];

export interface OfficialAlevelBlueprintOptions {
  /** Optional AQA Paper 3 Section B option subtopic ID (`alevel-3-9-astrophysics` .. `alevel-3-13-electronics`). */
  optionSubtopicId?: string;
}

export interface OfficialAlevelBlueprintAssembly {
  sectionAStructuredRows: PublicQuestionIndexRow[];
  sectionBStructuredRows: PublicQuestionIndexRow[];
  structuredRows: PublicQuestionIndexRow[];
  mcqRows: PublicQuestionIndexRow[];
  selectedOptionSubtopicId: string | null;
  orderedRows: PublicQuestionIndexRow[];
}

function choosePaper3OptionSubtopic(
  structuredRows: readonly PublicQuestionIndexRow[],
  rng: () => number,
  requestedOptionSubtopicId?: string,
): string | null {
  if (
    requestedOptionSubtopicId &&
    ALEVEL_OPTION_SUBTOPIC_SET.has(requestedOptionSubtopicId)
  ) {
    return requestedOptionSubtopicId;
  }

  const familyCountByOption = new Map<string, Set<string>>();
  for (const optId of ALEVEL_OPTION_SUBTOPIC_IDS) {
    familyCountByOption.set(optId, new Set<string>());
  }

  for (const row of structuredRows) {
    for (const tag of row.syllabi) {
      if (
        tag.syllabus === "alevel" &&
        tag.subtopicId &&
        familyCountByOption.has(tag.subtopicId)
      ) {
        familyCountByOption.get(tag.subtopicId)!.add(row.familyGroupKey);
      }
    }
  }

  const fullCandidates = ALEVEL_OPTION_SUBTOPIC_IDS.filter(
    (optId) =>
      (familyCountByOption.get(optId)?.size ?? 0) >=
      ALEVEL_A2_PAPER3_SECTION_B_TARGET_MARKS.length,
  );
  if (fullCandidates.length > 0) {
    return fullCandidates[Math.floor(rng() * fullCandidates.length)] ?? fullCandidates[0];
  }

  let maxFamilies = 0;
  for (const optId of ALEVEL_OPTION_SUBTOPIC_IDS) {
    const count = familyCountByOption.get(optId)?.size ?? 0;
    if (count > maxFamilies) {
      maxFamilies = count;
    }
  }
  if (maxFamilies === 0) {
    return null;
  }

  const bestCandidates = ALEVEL_OPTION_SUBTOPIC_IDS.filter(
    (optId) => (familyCountByOption.get(optId)?.size ?? 0) === maxFamilies,
  );
  return (
    bestCandidates[Math.floor(rng() * bestCandidates.length)] ??
    bestCandidates[0]
  );
}

/**
 * Assembles any of the 5 official AQA GCE Physics (`7407/1`, `7407/2`,
 * `7408/1`, `7408/2`, `7408/3`) papers with strict subtopic isolation (e.g.
 * Paper 1 includes `3.6.1` and never `3.6.2`; Paper 2 includes `3.6.2` and
 * never `3.6.1`; Paper 3 Section B selects one single Option from `3.9`–`3.13`),
 * unique `familyGroupKey` enforcement, and graceful nearest-tier fallback on
 * partial banks.
 */
export function assembleOfficialAlevelBlueprint(
  eligibleRows: readonly PublicQuestionIndexRow[],
  blueprintId: OfficialAlevelBlueprintId,
  rng: () => number,
  options: OfficialAlevelBlueprintOptions = {},
): OfficialAlevelBlueprintAssembly {
  const aqaEligibleRows = eligibleRows.filter(
    (row) => !isAqaExcludedCrossboardRow(row),
  );
  const usedFamilies = new Set<string>();
  const usedIds = new Set<string>();
  const sectionAStructuredRows: PublicQuestionIndexRow[] = [];
  const sectionBStructuredRows: PublicQuestionIndexRow[] = [];
  const mcqRows: PublicQuestionIndexRow[] = [];
  let selectedOptionSubtopicId: string | null = null;

  const sortByDifficulty = (
    a: PublicQuestionIndexRow,
    b: PublicQuestionIndexRow,
  ): number => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty];

  if (blueprintId === "alevel-as-paper1-official") {
    const scopedPool = aqaEligibleRows.filter((row) =>
      rowMatchesAlevelSubtopicScope(
        row,
        ALEVEL_AS_SUBTOPIC_SET,
        ALEVEL_AS_TOPIC_SET,
      ),
    );
    const shuffled = deterministicShuffle(scopedPool, rng);

    for (const slot of ALEVEL_AS_PAPER1_SLOTS) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) sectionAStructuredRows.push(picked);
    }

    sectionAStructuredRows.sort(sortByDifficulty);
    return {
      sectionAStructuredRows,
      sectionBStructuredRows,
      structuredRows: [...sectionAStructuredRows],
      mcqRows,
      selectedOptionSubtopicId: null,
      orderedRows: [...sectionAStructuredRows],
    };
  }

  if (blueprintId === "alevel-as-paper2-official") {
    const scopedPool = aqaEligibleRows.filter((row) =>
      rowMatchesAlevelSubtopicScope(
        row,
        ALEVEL_AS_SUBTOPIC_SET,
        ALEVEL_AS_TOPIC_SET,
      ),
    );
    const shuffled = deterministicShuffle(scopedPool, rng);

    // Fill structured sections first so shared families never starve Section A/B
    for (const slot of ALEVEL_AS_PAPER2_SECTIONS.sectionAPractical) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) sectionAStructuredRows.push(picked);
    }
    for (const slot of ALEVEL_AS_PAPER2_SECTIONS.sectionBSynoptic) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) sectionBStructuredRows.push(picked);
    }
    for (const slot of ALEVEL_AS_PAPER2_SECTIONS.sectionCMcq) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) mcqRows.push(picked);
    }

    const targetTotal =
      ALEVEL_AS_PAPER2_SECTIONS.sectionAPractical.length +
      ALEVEL_AS_PAPER2_SECTIONS.sectionBSynoptic.length +
      ALEVEL_AS_PAPER2_SECTIONS.sectionCMcq.length;
    const shortfall =
      targetTotal -
      (sectionAStructuredRows.length +
        sectionBStructuredRows.length +
        mcqRows.length);
    if (shortfall > 0) {
      const topUp = selectStratifiedUniqueFamilies(
        scopedPool,
        "alevel",
        shortfall,
        usedFamilies,
        usedIds,
        rng,
      );
      for (const row of topUp) {
        if (row.format === "mcq") mcqRows.push(row);
        else sectionBStructuredRows.push(row);
      }
    }

    sectionAStructuredRows.sort(sortByDifficulty);
    sectionBStructuredRows.sort(sortByDifficulty);
    mcqRows.sort(sortByDifficulty);
    const structuredRows = [
      ...sectionAStructuredRows,
      ...sectionBStructuredRows,
    ];
    return {
      sectionAStructuredRows,
      sectionBStructuredRows,
      structuredRows,
      mcqRows,
      selectedOptionSubtopicId: null,
      orderedRows: [...structuredRows, ...mcqRows],
    };
  }

  if (
    blueprintId === "alevel-a2-paper1-official" ||
    blueprintId === "alevel-a2-paper2-official"
  ) {
    const isPaper1 = blueprintId === "alevel-a2-paper1-official";
    const allowedSubtopics = isPaper1
      ? ALEVEL_PAPER1_SUBTOPIC_SET
      : ALEVEL_PAPER2_SUBTOPIC_SET;
    const fallbackTopics = isPaper1
      ? ALEVEL_AS_TOPIC_SET
      : ALEVEL_PAPER2_FALLBACK_TOPIC_SET;
    const blueprint = isPaper1
      ? ALEVEL_A2_PAPER1_SECTIONS
      : ALEVEL_A2_PAPER2_SECTIONS;

    const scopedPool = aqaEligibleRows.filter((row) =>
      rowMatchesAlevelSubtopicScope(row, allowedSubtopics, fallbackTopics),
    );
    const shuffled = deterministicShuffle(scopedPool, rng);

    for (const slot of blueprint.sectionAStructured) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) sectionAStructuredRows.push(picked);
    }
    for (const slot of blueprint.sectionBMcq) {
      const picked = pickAlevelBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) mcqRows.push(picked);
    }

    const targetTotal =
      blueprint.sectionAStructured.length + blueprint.sectionBMcq.length;
    const shortfall =
      targetTotal - (sectionAStructuredRows.length + mcqRows.length);
    if (shortfall > 0) {
      const topUp = selectStratifiedUniqueFamilies(
        scopedPool,
        "alevel",
        shortfall,
        usedFamilies,
        usedIds,
        rng,
      );
      for (const row of topUp) {
        if (row.format === "mcq") mcqRows.push(row);
        else sectionAStructuredRows.push(row);
      }
    }

    sectionAStructuredRows.sort(sortByDifficulty);
    mcqRows.sort(sortByDifficulty);
    return {
      sectionAStructuredRows,
      sectionBStructuredRows,
      structuredRows: [...sectionAStructuredRows],
      mcqRows,
      selectedOptionSubtopicId: null,
      orderedRows: [...sectionAStructuredRows, ...mcqRows],
    };
  }

  // alevel-a2-paper3-official: Section A (~45m Practical Skills/Data Analysis)
  // + Section B (~35m single Option subtopic from 3.9-3.13)
  const structuredOnly = aqaEligibleRows.filter((row) => row.format === "structured");
  const sectionAPool = deterministicShuffle(
    structuredOnly.filter((row) => !rowIsAlevelOption(row)),
    rng,
  );

  for (const slot of ALEVEL_A2_PAPER3_SECTION_A_SLOTS) {
    const picked = pickAlevelBlueprintSlot(sectionAPool, slot, usedFamilies, usedIds);
    if (picked) sectionAStructuredRows.push(picked);
  }

  selectedOptionSubtopicId = choosePaper3OptionSubtopic(
    structuredOnly,
    rng,
    options.optionSubtopicId,
  );

  if (selectedOptionSubtopicId) {
    const singleOptionSet = new Set<string>([selectedOptionSubtopicId]);
    const optionPool = deterministicShuffle(
      structuredOnly.filter((row) =>
        rowMatchesAlevelSubtopicScope(row, singleOptionSet),
      ),
      rng,
    );

    for (let idx = 0; idx < ALEVEL_A2_PAPER3_SECTION_B_TARGET_MARKS.length; idx += 1) {
      const targetMarks = ALEVEL_A2_PAPER3_SECTION_B_TARGET_MARKS[idx];
      const slot: AlevelBlueprintSlot = {
        format: "structured",
        targetMarks,
        preferredSubtopics: [selectedOptionSubtopicId],
        preferQualitative: idx === 1 || idx === 4,
      };
      const picked = pickAlevelBlueprintSlot(optionPool, slot, usedFamilies, usedIds);
      if (picked) sectionBStructuredRows.push(picked);
    }
  }

  sectionAStructuredRows.sort(sortByDifficulty);
  sectionBStructuredRows.sort(sortByDifficulty);
  const structuredRows = [
    ...sectionAStructuredRows,
    ...sectionBStructuredRows,
  ];

  return {
    sectionAStructuredRows,
    sectionBStructuredRows,
    structuredRows,
    mcqRows,
    selectedOptionSubtopicId,
    orderedRows: [...structuredRows],
  };
}

export type OfficialIbBlueprintId =
  | "ib-sl-paper1-official"
  | "ib-hl-paper1-official"
  | "ib-sl-paper1b-official"
  | "ib-hl-paper1b-official"
  | "ib-sl-paper2-official"
  | "ib-hl-paper2-official";

const OFFICIAL_IB_BLUEPRINT_IDS = new Set<string>([
  "ib-sl-paper1-official",
  "ib-hl-paper1-official",
  "ib-sl-paper1b-official",
  "ib-hl-paper1b-official",
  "ib-sl-paper2-official",
  "ib-hl-paper2-official",
]);

export function isOfficialIbBlueprintId(
  presetId?: string,
): presetId is OfficialIbBlueprintId {
  return Boolean(presetId && OFFICIAL_IB_BLUEPRINT_IDS.has(presetId));
}

const IB_HL_ONLY_SUBTOPIC_SET = new Set<string>(IB_HL_ONLY_SUBTOPIC_IDS);

interface IbBlueprintSlot {
  format: "mcq" | "structured";
  targetMarks: number;
  preferredTopics?: readonly string[];
  preferredSubtopics?: readonly string[];
  preferQualitative?: boolean;
  preferPaper1b?: boolean;
  preferHlOnly?: boolean;
}

function rowMatchesIbTopics(
  row: PublicQuestionIndexRow,
  topics: readonly string[],
): boolean {
  return row.syllabi.some(
    (tag) => tag.syllabus === "ib" && topics.includes(tag.topicId),
  );
}

function rowMatchesIbSubtopics(
  row: PublicQuestionIndexRow,
  subtopics: readonly string[],
): boolean {
  return row.syllabi.some(
    (tag) =>
      tag.syllabus === "ib" &&
      Boolean(tag.subtopicId && subtopics.includes(tag.subtopicId)),
  );
}

function rowIsIbHlOnly(row: PublicQuestionIndexRow): boolean {
  return row.syllabi.some(
    (tag) =>
      tag.syllabus === "ib" &&
      (tag.level.trim().toUpperCase() === "HL" ||
        Boolean(tag.subtopicId && IB_HL_ONLY_SUBTOPIC_SET.has(tag.subtopicId))),
  );
}

function pickIbBlueprintSlot(
  shuffledPool: readonly PublicQuestionIndexRow[],
  slot: IbBlueprintSlot,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
): PublicQuestionIndexRow | null {
  const candidates = shuffledPool.filter(
    (row) =>
      row.format === slot.format &&
      !usedIds.has(row.id) &&
      !usedFamilies.has(row.familyGroupKey),
  );
  if (candidates.length === 0) {
    return null;
  }

  let bestRow: PublicQuestionIndexRow | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const row = candidates[idx];
    const markDelta = Math.abs(row.totalMarks - slot.targetMarks);
    const topicMatch =
      slot.preferredTopics && slot.preferredTopics.length > 0
        ? rowMatchesIbTopics(row, slot.preferredTopics)
        : true;
    const subtopicMatch =
      slot.preferredSubtopics && slot.preferredSubtopics.length > 0
        ? rowMatchesIbSubtopics(row, slot.preferredSubtopics)
        : true;
    const styleMatch =
      typeof slot.preferQualitative === "boolean"
        ? isQualitativeIndexRow(row) === slot.preferQualitative
        : true;
    const hlMatch =
      typeof slot.preferHlOnly === "boolean"
        ? rowIsIbHlOnly(row) === slot.preferHlOnly
        : true;

    let paper1bPenalty = 0;
    if (slot.preferPaper1b) {
      if (isStrongIbPaper1bRow(row)) {
        paper1bPenalty = 0;
      } else if (isIbPaper1bEligible(row)) {
        paper1bPenalty = 180;
      } else {
        paper1bPenalty = 50_000;
      }
    }

    const markPenalty = markDelta === 0 ? 0 : 1000 + markDelta * 1000;
    const topicPenalty = topicMatch ? 0 : 300;
    const subtopicPenalty = subtopicMatch ? 0 : 140;
    const hlPenalty = hlMatch ? 0 : 120;
    const stylePenalty = styleMatch ? 0 : 50;

    const score =
      paper1bPenalty +
      markPenalty +
      topicPenalty +
      subtopicPenalty +
      hlPenalty +
      stylePenalty +
      idx * 1e-4;

    if (score < bestScore) {
      bestScore = score;
      bestRow = row;
    }
  }

  if (bestRow) {
    usedIds.add(bestRow.id);
    usedFamilies.add(bestRow.familyGroupKey);
  }
  return bestRow;
}

const IB_SL_PAPER1B_SLOTS: readonly IbBlueprintSlot[] = [
  // ~20 marks across Tools / experimental / graphing data analysis (6 + 5 + 5 + 4 = 20)
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-tools", "ib-theme-a"], preferPaper1b: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-tools", "ib-theme-b"], preferPaper1b: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-c", "ib-theme-d", "ib-tools"], preferPaper1b: true },
  { format: "structured", targetMarks: 4, preferredTopics: ["ib-tools", "ib-theme-e", "ib-theme-a"], preferPaper1b: true },
];

const IB_HL_PAPER1B_SLOTS: readonly IbBlueprintSlot[] = [
  // ~20 marks across Tools (incl. log linearization) + Themes A-E experimental data analysis
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-tools", "ib-theme-a"], preferPaper1b: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-tools", "ib-theme-b"], preferPaper1b: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-c", "ib-theme-d", "ib-tools"], preferPaper1b: true },
  { format: "structured", targetMarks: 4, preferredTopics: ["ib-tools", "ib-theme-e", "ib-theme-b"], preferPaper1b: true },
];

const IB_SL_PAPER1A_MCQ_SLOTS: readonly IbBlueprintSlot[] = [
  // 25 x 1m SL MCQs across Tools (2) + Theme A (6) + Theme B (6) + Theme C (4) + Theme D (4) + Theme E (3)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-tools"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-tools"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a2-forces-momentum"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a2-forces-momentum"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a3-work-energy-power"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a3-work-energy-power"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b2-greenhouse-effect"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b3-gas-laws"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c1-shm", "ib-c2-wave-model"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c3-wave-phenomena"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c4-standing-waves-resonance"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c5-doppler-effect", "ib-c2-wave-model"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d1-gravitational-fields"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d2-electric-magnetic-fields"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d2-electric-magnetic-fields"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d3-motion-em-fields"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e1-structure-atom"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e3-radioactive-decay", "ib-e4-fission"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e5-fusion-stars"], preferQualitative: false },
];

const IB_HL_PAPER1A_MCQ_SLOTS: readonly IbBlueprintSlot[] = [
  // 40 x 1m SL+HL MCQs across Tools (2) + Theme A (9) + Theme B (9) + Theme C (7) + Theme D (7) + Theme E (6)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-tools"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-tools"], preferQualitative: false },
  // Theme A (9: A.1, A.2, A.3 SL core + A.4, A.5 HL)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a2-forces-momentum"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a2-forces-momentum"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a3-work-energy-power"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a4-rigid-body-mechanics"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a4-rigid-body-mechanics"], preferHlOnly: true, preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a5-galilean-special-relativity"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a5-galilean-special-relativity"], preferHlOnly: true, preferQualitative: true },
  // Theme B (9: B.1, B.2, B.3, B.5 SL core + B.4 HL)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b2-greenhouse-effect"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b3-gas-laws"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b4-thermodynamics"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b4-thermodynamics"], preferHlOnly: true, preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits", "ib-b3-gas-laws"], preferQualitative: false },
  // Theme C (7)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c1-shm"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c1-shm"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c2-wave-model"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c3-wave-phenomena"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c3-wave-phenomena"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c4-standing-waves-resonance"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c5-doppler-effect"], preferHlOnly: true, preferQualitative: false },
  // Theme D (7: D.1, D.2, D.3 + D.4 HL)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d1-gravitational-fields"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d1-gravitational-fields"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d2-electric-magnetic-fields"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d2-electric-magnetic-fields"], preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d3-motion-em-fields"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d4-induction"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d4-induction"], preferHlOnly: true, preferQualitative: true },
  // Theme E (6: E.1, E.2 HL, E.3, E.4, E.5)
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e1-structure-atom"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e2-quantum-physics"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e2-quantum-physics"], preferHlOnly: true, preferQualitative: true },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e3-radioactive-decay"], preferHlOnly: true, preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e4-fission"], preferQualitative: false },
  { format: "mcq", targetMarks: 1, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e5-fusion-stars"], preferQualitative: true },
];

const IB_SL_PAPER2_SLOTS: readonly IbBlueprintSlot[] = [
  // 10 structured questions across SL Themes A-E summing to 55 marks (5 x 6m + 5 x 5m = 55)
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics", "ib-a2-forces-momentum"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a3-work-energy-power", "ib-a2-forces-momentum"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers", "ib-b3-gas-laws"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits", "ib-b2-greenhouse-effect"] },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c3-wave-phenomena", "ib-c4-standing-waves-resonance"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c1-shm", "ib-c2-wave-model", "ib-c5-doppler-effect"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d1-gravitational-fields", "ib-d2-electric-magnetic-fields"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d3-motion-em-fields", "ib-d2-electric-magnetic-fields"] },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e1-structure-atom", "ib-e3-radioactive-decay"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e4-fission", "ib-e5-fusion-stars"] },
];

const IB_HL_PAPER2_SLOTS: readonly IbBlueprintSlot[] = [
  // 16 structured questions across SL+HL Themes A-E summing to 90 marks (10 x 6m + 6 x 5m = 90)
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a1-kinematics", "ib-a2-forces-momentum"] },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a4-rigid-body-mechanics"], preferHlOnly: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-a"], preferredSubtopics: ["ib-a5-galilean-special-relativity"], preferHlOnly: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b1-thermal-energy-transfers", "ib-b3-gas-laws"] },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b4-thermodynamics"], preferHlOnly: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b5-current-circuits"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-b"], preferredSubtopics: ["ib-b2-greenhouse-effect", "ib-b5-current-circuits"], preferQualitative: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c1-shm"], preferHlOnly: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c3-wave-phenomena"], preferHlOnly: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-c"], preferredSubtopics: ["ib-c4-standing-waves-resonance", "ib-c5-doppler-effect"] },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d1-gravitational-fields"], preferHlOnly: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d2-electric-magnetic-fields", "ib-d3-motion-em-fields"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-d"], preferredSubtopics: ["ib-d4-induction"], preferHlOnly: true },
  { format: "structured", targetMarks: 6, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e2-quantum-physics"], preferHlOnly: true },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e3-radioactive-decay", "ib-e1-structure-atom"] },
  { format: "structured", targetMarks: 5, preferredTopics: ["ib-theme-e"], preferredSubtopics: ["ib-e4-fission", "ib-e5-fusion-stars"] },
];

export interface OfficialIbBlueprintAssembly {
  paper1aMcqRows: PublicQuestionIndexRow[];
  paper1bStructuredRows: PublicQuestionIndexRow[];
  paper2StructuredRows: PublicQuestionIndexRow[];
  mcqRows: PublicQuestionIndexRow[];
  structuredRows: PublicQuestionIndexRow[];
  orderedRows: PublicQuestionIndexRow[];
}

/**
 * Assembles any of the 6 official IB Diploma Programme Physics (First
 * Assessment 2025) papers (`ib-sl-paper1-official`, `ib-hl-paper1-official`,
 * `ib-sl-paper1b-official`, `ib-hl-paper1b-official`, `ib-sl-paper2-official`,
 * `ib-hl-paper2-official`) with strict retired-2016 ghost exclusion, unique
 * `familyGroupKey` enforcement, authentic Paper 1B experimental/data-based
 * isolation, and graceful nearest-tier fallback on partial banks.
 */
export function assembleOfficialIbBlueprint(
  eligibleRows: readonly PublicQuestionIndexRow[],
  blueprintId: OfficialIbBlueprintId,
  rng: () => number,
): OfficialIbBlueprintAssembly {
  const cleanEligible = eligibleRows.filter(
    (row) => !isExcludedFromIbPublicBank(row),
  );
  const shuffled = deterministicShuffle(cleanEligible, rng);
  const usedFamilies = new Set<string>();
  const usedIds = new Set<string>();

  const paper1aMcqRows: PublicQuestionIndexRow[] = [];
  const paper1bStructuredRows: PublicQuestionIndexRow[] = [];
  const paper2StructuredRows: PublicQuestionIndexRow[] = [];

  const sortByDifficulty = (
    a: PublicQuestionIndexRow,
    b: PublicQuestionIndexRow,
  ): number => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty];

  if (
    blueprintId === "ib-sl-paper1-official" ||
    blueprintId === "ib-hl-paper1-official"
  ) {
    const isSl = blueprintId === "ib-sl-paper1-official";
    const p1bSlots = isSl ? IB_SL_PAPER1B_SLOTS : IB_HL_PAPER1B_SLOTS;
    const p1aSlots = isSl ? IB_SL_PAPER1A_MCQ_SLOTS : IB_HL_PAPER1A_MCQ_SLOTS;

    // Fill rarest Paper 1B experimental/data-based slots first so shared families
    // never starve Section B (Paper 1B).
    for (const slot of p1bSlots) {
      const picked = pickIbBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) paper1bStructuredRows.push(picked);
    }
    for (const slot of p1aSlots) {
      const picked = pickIbBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) paper1aMcqRows.push(picked);
    }

    const targetTotal = p1aSlots.length + p1bSlots.length;
    const shortfall =
      targetTotal - (paper1aMcqRows.length + paper1bStructuredRows.length);
    if (shortfall > 0) {
      const topUp = selectStratifiedUniqueFamilies(
        cleanEligible,
        "ib",
        shortfall,
        usedFamilies,
        usedIds,
        rng,
      );
      for (const row of topUp) {
        if (row.format === "mcq") paper1aMcqRows.push(row);
        else paper1bStructuredRows.push(row);
      }
    }

    paper1aMcqRows.sort(sortByDifficulty);
    paper1bStructuredRows.sort(sortByDifficulty);
    return {
      paper1aMcqRows,
      paper1bStructuredRows,
      paper2StructuredRows,
      mcqRows: [...paper1aMcqRows],
      structuredRows: [...paper1bStructuredRows],
      orderedRows: [...paper1aMcqRows, ...paper1bStructuredRows],
    };
  }

  if (
    blueprintId === "ib-sl-paper1b-official" ||
    blueprintId === "ib-hl-paper1b-official"
  ) {
    const slots =
      blueprintId === "ib-sl-paper1b-official"
        ? IB_SL_PAPER1B_SLOTS
        : IB_HL_PAPER1B_SLOTS;
    for (const slot of slots) {
      const picked = pickIbBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
      if (picked) paper1bStructuredRows.push(picked);
    }

    paper1bStructuredRows.sort(sortByDifficulty);
    return {
      paper1aMcqRows,
      paper1bStructuredRows,
      paper2StructuredRows,
      mcqRows: [],
      structuredRows: [...paper1bStructuredRows],
      orderedRows: [...paper1bStructuredRows],
    };
  }

  // ib-sl-paper2-official (~55m) or ib-hl-paper2-official (~90m)
  const slots =
    blueprintId === "ib-sl-paper2-official"
      ? IB_SL_PAPER2_SLOTS
      : IB_HL_PAPER2_SLOTS;
  for (const slot of slots) {
    const picked = pickIbBlueprintSlot(shuffled, slot, usedFamilies, usedIds);
    if (picked) paper2StructuredRows.push(picked);
  }

  paper2StructuredRows.sort(sortByDifficulty);
  return {
    paper1aMcqRows,
    paper1bStructuredRows,
    paper2StructuredRows,
    mcqRows: [],
    structuredRows: [...paper2StructuredRows],
    orderedRows: [...paper2StructuredRows],
  };
}

function selectStratifiedUniqueFamilies(
  pool: readonly PublicQuestionIndexRow[],
  syllabus: SyllabusId,
  desiredCount: number,
  usedFamilies: Set<string>,
  usedIds: Set<string>,
  rng: () => number,
  targetTotalMarks?: number,
): PublicQuestionIndexRow[] {
  if (desiredCount <= 0 || pool.length === 0) {
    return [];
  }

  const shuffled = deterministicShuffle(pool, rng);
  const buckets = new Map<string, PublicQuestionIndexRow[]>();

  for (const row of shuffled) {
    const tag = row.syllabi.find((t) => t.syllabus === syllabus);
    const topicKey = tag?.topicId ?? "general";
    const list = buckets.get(topicKey);
    if (list) {
      list.push(row);
    } else {
      buckets.set(topicKey, [row]);
    }
  }

  const topicKeys = deterministicShuffle([...buckets.keys()], rng);
  const selected: PublicQuestionIndexRow[] = [];
  let accumulatedMarks = 0;

  let madeProgress = true;
  while (selected.length < desiredCount && madeProgress) {
    madeProgress = false;

    for (const topicKey of topicKeys) {
      if (selected.length >= desiredCount) break;
      if (
        typeof targetTotalMarks === "number" &&
        selected.length >= 2 &&
        accumulatedMarks >= targetTotalMarks
      ) {
        madeProgress = false;
        break;
      }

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

        if (
          typeof targetTotalMarks === "number" &&
          selected.length >= 2 &&
          accumulatedMarks + candidate.totalMarks > targetTotalMarks + 4
        ) {
          // Prefer a tighter mark fit if other candidates remain
          continue;
        }

        selected.push(candidate);
        usedIds.add(candidate.id);
        usedFamilies.add(candidate.familyGroupKey);
        accumulatedMarks += candidate.totalMarks;
        madeProgress = true;
        break;
      }
    }
  }

  // Second pass without mark-cap overshoot guard if targetTotalMarks left us short of minimum items
  if (
    typeof targetTotalMarks === "number" &&
    accumulatedMarks < targetTotalMarks - 3 &&
    selected.length < desiredCount
  ) {
    for (const row of shuffled) {
      if (selected.length >= desiredCount) break;
      if (usedIds.has(row.id) || usedFamilies.has(row.familyGroupKey)) {
        continue;
      }
      selected.push(row);
      usedIds.add(row.id);
      usedFamilies.add(row.familyGroupKey);
      accumulatedMarks += row.totalMarks;
      if (accumulatedMarks >= targetTotalMarks) {
        break;
      }
    }
  }

  return selected;
}

/**
 * Builds a timed `MockPaperSession` from `manifest`, enforcing strict
 * `familyGroupKey` deduplication so two parametric variants of the same
 * physics template never appear together in the same mock paper.
 */
export function buildMockPaperSession(
  manifest: PublicBankManifest,
  config: MockPaperConfig,
  now: Date = new Date(),
): MockPaperSession {
  const seed =
    typeof config.seed === "number"
      ? config.seed
      : (now.getTime() ^ 0x5f3759df) >>> 0;
  const rng = createMulberry32(seed);

  const officialNcukBlueprintId =
    config.syllabus === "ncuk" && isOfficialNcukBlueprintId(config.presetId)
      ? config.presetId
      : null;
  const officialAlevelBlueprintId =
    config.syllabus === "alevel" && isOfficialAlevelBlueprintId(config.presetId)
      ? config.presetId
      : null;
  const officialIbBlueprintId =
    config.syllabus === "ib" && isOfficialIbBlueprintId(config.presetId)
      ? config.presetId
      : null;

  const requestedPaper3OptionId =
    officialAlevelBlueprintId === "alevel-a2-paper3-official"
      ? config.topicIds?.find((id) => ALEVEL_OPTION_SUBTOPIC_SET.has(id))
      : undefined;

  const effectiveLevel =
    officialNcukBlueprintId === "ncuk-eos1-official"
      ? "IFY-S1"
      : officialNcukBlueprintId === "ncuk-final-official"
        ? "all"
        : officialAlevelBlueprintId === "alevel-as-paper1-official" ||
            officialAlevelBlueprintId === "alevel-as-paper2-official"
          ? "Y12"
          : officialAlevelBlueprintId !== null
            ? "Y13"
            : officialIbBlueprintId === "ib-sl-paper1-official" ||
                officialIbBlueprintId === "ib-sl-paper1b-official" ||
                officialIbBlueprintId === "ib-sl-paper2-official"
              ? "SL"
              : officialIbBlueprintId !== null
                ? "HL"
                : config.level;

  const baseFiltered = filterIndexRows(manifest.items, {
    syllabus: config.syllabus,
    level: effectiveLevel,
    difficulty: config.difficulty,
  });

  const excludedSet = new Set(config.excludeQuestionIds ?? []);
  const nonOptionTopicIds = (config.topicIds ?? []).filter(
    (id) => !ALEVEL_OPTION_SUBTOPIC_SET.has(id),
  );
  const allowedTopics =
    nonOptionTopicIds.length > 0 ? new Set(nonOptionTopicIds) : null;

  const eligibleRows = baseFiltered.filter((row) => {
    if (excludedSet.has(row.id)) {
      return false;
    }
    if (allowedTopics) {
      const tag = row.syllabi.find((t) => t.syllabus === config.syllabus);
      if (!tag || !allowedTopics.has(tag.topicId)) {
        return false;
      }
    }
    return true;
  });

  const avoidFamilySet = new Set<string>(
    (config.avoidFamilyGroupKeys ?? []).map((s) => s.trim()).filter(Boolean),
  );
  const weakSubSet = new Set(
    (config.weakSubtopicIds ?? []).map((s) => s.trim()).filter(Boolean),
  );
  const weakConceptSet = new Set(
    (config.weakConceptIds ?? []).map((s) => s.trim()).filter(Boolean),
  );
  const hasWeakTargeting = weakSubSet.size > 0 || weakConceptSet.size > 0;

  const nonAvoidedEligibleRows =
    avoidFamilySet.size > 0
      ? eligibleRows.filter((row) => !avoidFamilySet.has(row.familyGroupKey))
      : eligibleRows;
  const presetEligibleRows =
    nonAvoidedEligibleRows.length >= Math.max(2, config.questionCount)
      ? nonAvoidedEligibleRows
      : eligibleRows;

  const officialNcukPresetSpec = officialNcukBlueprintId
    ? MOCK_PAPER_PRESETS.find((p) => p.id === officialNcukBlueprintId)
    : undefined;
  const useOfficialNcukBlueprint =
    !hasWeakTargeting &&
    officialNcukBlueprintId !== null &&
    officialNcukPresetSpec !== undefined &&
    config.formatMode === "mixed" &&
    config.questionCount === officialNcukPresetSpec.questionCount &&
    (config.mcqCount === undefined ||
      config.mcqCount === officialNcukPresetSpec.mcqCount) &&
    (config.structuredCount === undefined ||
      config.structuredCount === officialNcukPresetSpec.structuredCount);

  const officialAlevelPresetSpec = officialAlevelBlueprintId
    ? MOCK_PAPER_PRESETS.find((p) => p.id === officialAlevelBlueprintId)
    : undefined;
  const useOfficialAlevelBlueprint =
    !hasWeakTargeting &&
    officialAlevelBlueprintId !== null &&
    officialAlevelPresetSpec !== undefined &&
    config.formatMode === officialAlevelPresetSpec.formatMode &&
    config.questionCount === officialAlevelPresetSpec.questionCount &&
    (config.mcqCount === undefined ||
      config.mcqCount === officialAlevelPresetSpec.mcqCount) &&
    (config.structuredCount === undefined ||
      config.structuredCount === officialAlevelPresetSpec.structuredCount);

  const officialIbPresetSpec = officialIbBlueprintId
    ? MOCK_PAPER_PRESETS.find((p) => p.id === officialIbBlueprintId)
    : undefined;
  const useOfficialIbBlueprint =
    !hasWeakTargeting &&
    officialIbBlueprintId !== null &&
    officialIbPresetSpec !== undefined &&
    config.formatMode === officialIbPresetSpec.formatMode &&
    config.questionCount === officialIbPresetSpec.questionCount &&
    (config.mcqCount === undefined ||
      config.mcqCount === officialIbPresetSpec.mcqCount) &&
    (config.structuredCount === undefined ||
      config.structuredCount === officialIbPresetSpec.structuredCount);

  let orderedRows: PublicQuestionIndexRow[];

  if (useOfficialNcukBlueprint && officialNcukBlueprintId) {
    const assembled = assembleOfficialNcukBlueprint(
      presetEligibleRows,
      officialNcukBlueprintId,
      rng,
    );
    orderedRows = assembled.orderedRows;
  } else if (useOfficialAlevelBlueprint && officialAlevelBlueprintId) {
    const assembled = assembleOfficialAlevelBlueprint(
      presetEligibleRows,
      officialAlevelBlueprintId,
      rng,
      { optionSubtopicId: requestedPaper3OptionId },
    );
    orderedRows = assembled.orderedRows;
  } else if (useOfficialIbBlueprint && officialIbBlueprintId) {
    const assembled = assembleOfficialIbBlueprint(
      presetEligibleRows,
      officialIbBlueprintId,
      rng,
    );
    orderedRows = assembled.orderedRows;
  } else {
    const mcqPool = eligibleRows.filter((row) => row.format === "mcq");
    const structuredPool = eligibleRows.filter(
      (row) => row.format === "structured",
    );

    const usedFamilies = new Set<string>(avoidFamilySet);
    const usedIds = new Set<string>();

    const rowMatchesWeakTarget = (row: PublicQuestionIndexRow): boolean => {
      if (weakConceptSet.has(row.conceptId)) return true;
      return row.syllabi.some(
        (tag) =>
          tag.syllabus === config.syllabus &&
          Boolean(tag.subtopicId && weakSubSet.has(tag.subtopicId)),
      );
    };

    const selectWithOptionalWeakPriority = (
      pool: readonly PublicQuestionIndexRow[],
      desiredCount: number,
      targetMarks?: number,
    ): PublicQuestionIndexRow[] => {
      if (!hasWeakTargeting || desiredCount <= 0) {
        return selectStratifiedUniqueFamilies(
          pool,
          config.syllabus,
          desiredCount,
          usedFamilies,
          usedIds,
          rng,
          targetMarks,
        );
      }
      const weakPool = pool.filter(rowMatchesWeakTarget);
      const weakQuota = Math.min(
        weakPool.length,
        Math.max(1, Math.ceil(desiredCount * 0.6)),
      );
      const weakTargetMarks =
        typeof targetMarks === "number"
          ? Math.max(1, Math.round(targetMarks * 0.6))
          : undefined;
      const prioritized = selectStratifiedUniqueFamilies(
        weakPool,
        config.syllabus,
        weakQuota,
        usedFamilies,
        usedIds,
        rng,
        weakTargetMarks,
      );
      const usedMarks = prioritized.reduce((s, r) => s + r.totalMarks, 0);
      const remainingCount = Math.max(0, desiredCount - prioritized.length);
      if (
        remainingCount === 0 ||
        (typeof targetMarks === "number" && usedMarks >= targetMarks - 1)
      ) {
        return prioritized;
      }
      const remainingMarks =
        typeof targetMarks === "number"
          ? Math.max(1, targetMarks - usedMarks)
          : undefined;
      const remainder = selectStratifiedUniqueFamilies(
        pool,
        config.syllabus,
        remainingCount,
        usedFamilies,
        usedIds,
        rng,
        remainingMarks,
      );
      // Trim trailing non-weak additions if they overshoot targetMarks unnecessarily
      const combined = [...prioritized];
      let runningMarks = usedMarks;
      for (const row of remainder) {
        if (
          typeof targetMarks === "number" &&
          combined.length >= 1 &&
          runningMarks >= targetMarks - 1
        ) {
          break;
        }
        combined.push(row);
        runningMarks += row.totalMarks;
      }
      return combined;
    };

    const requestedTotal = Math.max(1, config.questionCount);
    let chosenMcqs: PublicQuestionIndexRow[] = [];
    let chosenStructured: PublicQuestionIndexRow[] = [];

    if (config.formatMode === "mcq") {
      chosenMcqs = selectWithOptionalWeakPriority(mcqPool, requestedTotal);
    } else if (config.formatMode === "structured") {
      const maxStructuredCount = config.targetTotalMarks
        ? Math.max(requestedTotal, Math.ceil(config.targetTotalMarks / 3))
        : requestedTotal;
      chosenStructured = selectWithOptionalWeakPriority(
        structuredPool,
        maxStructuredCount,
        config.targetTotalMarks,
      );
    } else {
      const desiredStructured =
        typeof config.structuredCount === "number"
          ? config.structuredCount
          : Math.max(1, Math.round(requestedTotal * 0.2));
      const desiredMcq =
        typeof config.mcqCount === "number"
          ? config.mcqCount
          : Math.max(1, requestedTotal - desiredStructured);

      chosenMcqs = selectWithOptionalWeakPriority(mcqPool, desiredMcq);
      chosenStructured = selectWithOptionalWeakPriority(
        structuredPool,
        desiredStructured,
      );

      // Top up with remaining unique-family items if one format pool was smaller than requested
      const shortfall =
        requestedTotal - (chosenMcqs.length + chosenStructured.length);
      if (shortfall > 0) {
        const topUp = selectWithOptionalWeakPriority(eligibleRows, shortfall);
        for (const item of topUp) {
          if (item.format === "mcq") {
            chosenMcqs.push(item);
          } else {
            chosenStructured.push(item);
          }
        }
      }
    }

    // Order paper cleanly: MCQs (Foundation -> Standard -> Higher), then Structured (Foundation -> Standard -> Higher)
    chosenMcqs.sort(
      (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty],
    );
    chosenStructured.sort(
      (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty],
    );

    orderedRows = [...chosenMcqs, ...chosenStructured];
  }
  const questionIds = orderedRows.map((row) => row.id);
  const totalMarks = orderedRows.reduce((sum, row) => sum + row.totalMarks, 0);

  const responses: Record<string, MockQuestionResponse> = {};
  for (const id of questionIds) {
    responses[id] = {
      questionId: id,
      flagged: false,
    };
  }

  const durationSeconds = Math.max(60, Math.round(config.durationMinutes * 60));

  return {
    sessionId: `mock-${config.syllabus}-${seed.toString(36)}`,
    config,
    questionRows: orderedRows,
    questionIds,
    totalMarks,
    durationSeconds,
    remainingSeconds: durationSeconds,
    status: "live",
    currentIndex: 0,
    responses,
    startedAt: now.toISOString(),
  };
}

/**
 * Scores a completed or in-review `MockPaperSession`, grading MCQs automatically,
 * aggregating guided Paper 2 self-marked scores, and identifying weak topics.
 */
export function scoreMockPaperSession(
  session: MockPaperSession,
  itemsById: Readonly<Record<string, PublicBankItem>>,
  manifest?: PublicBankManifest,
): MockPaperResultSummary {
  const syllabus = session.config.syllabus;
  const topicTitles = new Map<string, { code: string; title: string }>();

  if (manifest?.syllabi[syllabus]) {
    for (const t of manifest.syllabi[syllabus].topics) {
      topicTitles.set(t.id, { code: t.code, title: t.title });
    }
  }

  const breakdownMap = new Map<string, MockTopicBreakdown>();

  let answeredCount = 0;
  let unmarkedStructuredCount = 0;
  let earnedMarks = 0;
  let totalMarks = 0;
  let mcqCorrect = 0;
  let mcqTotal = 0;
  let structuredEarnedMarks = 0;
  let structuredTotalMarks = 0;

  for (const row of session.questionRows) {
    const item = itemsById[row.id];
    const response = session.responses[row.id];
    const qTotal = item?.totalMarks ?? row.totalMarks;
    totalMarks += qTotal;

    let qEarned = 0;
    let qAnswered = false;

    if (row.format === "mcq") {
      mcqTotal += 1;
      if (typeof response?.selectedOptionIndex === "number") {
        qAnswered = true;
        if (
          item &&
          typeof item.correctOptionIndex === "number" &&
          response.selectedOptionIndex === item.correctOptionIndex
        ) {
          qEarned = qTotal;
          mcqCorrect += 1;
        }
      }
    } else {
      structuredTotalMarks += qTotal;
      const hasNotes =
        response?.partNotes &&
        Object.values(response.partNotes).some(
          (val) => val.trim().length > 0,
        );
      if (
        response?.isSelfMarked ||
        typeof response?.selfMarkedEarnedMarks === "number"
      ) {
        qAnswered = true;
        qEarned = Math.min(
          qTotal,
          Math.max(0, Number(response.selfMarkedEarnedMarks ?? 0)),
        );
        structuredEarnedMarks += qEarned;
      } else {
        unmarkedStructuredCount += 1;
        if (hasNotes) {
          qAnswered = true;
        }
      }
    }

    if (qAnswered) {
      answeredCount += 1;
    }
    earnedMarks += qEarned;

    const tag = row.syllabi.find((t) => t.syllabus === syllabus);
    const topicId = tag?.topicId ?? "general";
    const meta = topicTitles.get(topicId) ?? {
      code: topicId,
      title: topicId,
    };

    const existing = breakdownMap.get(topicId) ?? {
      topicId,
      topicCode: meta.code,
      topicTitle: meta.title,
      questionCount: 0,
      answeredCount: 0,
      earnedMarks: 0,
      totalMarks: 0,
      accuracyPercent: 0,
    };

    existing.questionCount += 1;
    if (qAnswered) {
      existing.answeredCount += 1;
    }
    existing.earnedMarks += qEarned;
    existing.totalMarks += qTotal;
    breakdownMap.set(topicId, existing);
  }

  const topicBreakdown: MockTopicBreakdown[] = [];
  for (const entry of breakdownMap.values()) {
    entry.accuracyPercent =
      entry.totalMarks > 0
        ? Math.round((entry.earnedMarks / entry.totalMarks) * 100)
        : 0;
    topicBreakdown.push(entry);
  }

  topicBreakdown.sort((a, b) => a.accuracyPercent - b.accuracyPercent);

  const weakTopicIds = topicBreakdown
    .filter((t) => t.accuracyPercent < 70)
    .map((t) => t.topicId);

  const percentage =
    totalMarks > 0 ? Math.round((earnedMarks / totalMarks) * 100) : 0;

  return {
    totalQuestions: session.questionRows.length,
    answeredCount,
    unmarkedStructuredCount,
    earnedMarks,
    totalMarks,
    percentage,
    mcqCorrect,
    mcqTotal,
    structuredEarnedMarks,
    structuredTotalMarks,
    topicBreakdown,
    weakTopicIds,
  };
}
