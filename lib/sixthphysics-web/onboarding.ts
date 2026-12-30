import {
  DEFAULT_DAILY_GOAL_QUESTIONS,
  clampDailyGoalQuestions,
  diffCalendarDays,
  hasPriorStudyActivity,
  normalizeGraduationDateInput,
  toCalendarDateKey,
  updateActiveFilters,
  updateStudentProfile,
} from "./progress-store";

export { normalizeGraduationDateInput };
import type {
  OnboardingGraduationPreference,
  QuestionDifficulty,
  QuestionFilterCriteria,
  QuestionFormat,
  QuestionStatusFilter,
  StreakCalendarMode,
  StudentProgressState,
  StudyFocusPreference,
  SyllabusId,
} from "./types";

export interface SyllabusLevelOption {
  value: string;
  label: string;
  detail: string;
}

export interface SyllabusOnboardingCardMeta {
  id: SyllabusId;
  title: string;
  shortLabel: string;
  tagline: string;
  gravityConvention: string;
  highlights: string;
  levelOptions: ReadonlyArray<SyllabusLevelOption>;
}

export interface DailyGoalPreset {
  value: number;
  label: string;
  detail: string;
  recommended?: boolean;
}

export interface StudyFocusOption {
  value: StudyFocusPreference;
  label: string;
  detail: string;
}

export interface ExamSessionPreset {
  id: string;
  label: string;
  sublabel: string;
  dateKey: string;
}

export interface GraduationCountdownInfo {
  dateKey: string;
  formattedDate: string;
  daysRemaining: number;
  weeksRemaining: number;
  badgeText: string;
  helperText: string;
  isPast: boolean;
}

export interface ParsedUrlPracticeState {
  hasUrlOverrides: boolean;
  explicitSyllabus: SyllabusId | null;
  explicitLevel: string | null;
  explicitFormat: QuestionFormat | "all" | null;
  mode?: "practice" | "mock" | "pdf";
  questionId?: string;
  forceOpenOnboarding: boolean;
  filterPatch: Partial<QuestionFilterCriteria>;
}

export interface OnboardingCompletionInput {
  syllabus: SyllabusId;
  level?: string;
  graduationDate: string | null;
  graduationDatePreference: OnboardingGraduationPreference;
  dailyGoalQuestions: number;
  studyFocus: StudyFocusPreference;
  preserveDeepLinkedTopic?: boolean;
}

export const SYLLABUS_ONBOARDING_CARDS: ReadonlyArray<SyllabusOnboardingCardMeta> =
  [
    {
      id: "ib",
      title: "IB Physics (2025)",
      shortLabel: "IB Physics",
      tagline: "First Assessment 2025 · Themes A–E & Tools",
      gravityConvention: "g = 9.8 m s⁻²",
      highlights: "SL & HL tracks · Paper 1A, 1B & Paper 2",
      levelOptions: [
        { value: "all", label: "All (SL + HL)", detail: "Full IB bank" },
        { value: "SL", label: "Standard Level (SL)", detail: "Core SL only" },
        { value: "HL", label: "Higher Level (HL)", detail: "SL core + AHL" },
      ],
    },
    {
      id: "alevel",
      title: "UK A-Level Physics",
      shortLabel: "UK A-Level",
      tagline: "DfE Core & AQA 7407/7408 · OCR / Edexcel overlap",
      gravityConvention: "g = 9.81 m s⁻²",
      highlights: "Year 12 AS & Year 13 · Sections 1–8 + Options",
      levelOptions: [
        { value: "all", label: "All (Y12 + Y13)", detail: "Full AS & A2" },
        { value: "Y12", label: "Year 12 (AS)", detail: "AS foundations" },
        { value: "Y13", label: "Year 13 (A-Level)", detail: "Full A-Level" },
      ],
    },
    {
      id: "ncuk",
      title: "NCUK IFY Physics",
      shortLabel: "NCUK IFY",
      tagline: "IFYPH005 Specification · Modules AC1–AC8",
      gravityConvention: "g = 9.81 m s⁻²",
      highlights: "Semester 1, Semester 2 & Full-Year IFY",
      levelOptions: [
        { value: "all", label: "All IFY", detail: "Full IFYPH005" },
        { value: "IFY", label: "Full Year (IFY)", detail: "Core IFY papers" },
        { value: "IFY-S1", label: "Semester 1 (S1)", detail: "AC1–AC4 focus" },
        { value: "IFY-S2", label: "Semester 2 (S2)", detail: "AC5–AC8 focus" },
      ],
    },
  ];

export const DAILY_GOAL_PRESETS: ReadonlyArray<DailyGoalPreset> = [
  { value: 3, label: "3 / day", detail: "Light 10-min habit" },
  {
    value: DEFAULT_DAILY_GOAL_QUESTIONS,
    label: "5 / day",
    detail: "Steady daily rhythm",
    recommended: true,
  },
  { value: 10, label: "10 / day", detail: "Focused revision" },
  { value: 15, label: "15 / day", detail: "Exam sprint" },
];

export const STUDY_FOCUS_OPTIONS: ReadonlyArray<StudyFocusOption> = [
  {
    value: "mixed",
    label: "Mixed practice",
    detail: "MCQs and written questions side by side",
  },
  {
    value: "mcq",
    label: "Multiple choice",
    detail: "Fast concept & trap checks",
  },
  {
    value: "structured",
    label: "Written answers",
    detail: "Multi-step working & mark schemes",
  },
  {
    value: "mock",
    label: "Timed mock exam",
    detail: "Jump straight into a timed paper",
  },
];

const VALID_SYLLABI = new Set<SyllabusId>([
  "ib",
  "alevel",
  "ncuk",
  "caie",
  "edexcel-ial",
  "ap1",
  "ap2",
]);
const VALID_FORMATS = new Set<QuestionFormat | "all">([
  "all",
  "mcq",
  "structured",
]);
const VALID_DIFFICULTIES = new Set<QuestionDifficulty | "all">([
  "all",
  "foundation",
  "standard",
  "higher",
]);
const VALID_STATUSES = new Set<QuestionStatusFilter>([
  "all",
  "unseen",
  "needs-review",
  "saved",
]);

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function parseSyllabusQueryParam(
  raw: string | null | undefined,
): SyllabusId | null {
  if (!raw) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (VALID_SYLLABI.has(normalized as SyllabusId)) {
    return normalized as SyllabusId;
  }
  if (normalized === "ib-physics" || normalized === "ibdp") {
    return "ib";
  }
  if (
    normalized === "a-level" ||
    normalized === "a_level" ||
    normalized === "a-level-physics" ||
    normalized === "aqa"
  ) {
    return "alevel";
  }
  if (
    normalized === "ify" ||
    normalized === "ncuk-ify" ||
    normalized === "ncuk-ify-physics" ||
    normalized === "ifyph005"
  ) {
    return "ncuk";
  }
  if (
    normalized === "caie-9702" ||
    normalized === "cie" ||
    normalized === "cambridge" ||
    normalized === "9702"
  ) {
    return "caie";
  }
  if (
    normalized === "ial" ||
    normalized === "wph" ||
    normalized === "edexcel_ial"
  ) {
    return "edexcel-ial";
  }
  if (normalized === "ap-physics-1" || normalized === "ap_1") {
    return "ap1";
  }
  if (normalized === "ap-physics-2" || normalized === "ap_2") {
    return "ap2";
  }
  return null;
}

export function parseLevelQueryParam(
  syllabus: SyllabusId,
  raw: string | null | undefined,
): string {
  if (!raw) {
    return "all";
  }
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (!upper || upper === "ALL") {
    return "all";
  }

  if (syllabus === "ib") {
    if (upper === "SL" || upper === "HL") {
      return upper;
    }
    return "all";
  }

  if (syllabus === "alevel") {
    if (upper === "Y12" || upper === "AS" || upper === "YEAR 12") {
      return "Y12";
    }
    if (upper === "Y13" || upper === "A2" || upper === "YEAR 13") {
      return "Y13";
    }
    return "all";
  }

  if (syllabus === "caie") {
    if (upper === "AS") return "AS";
    if (upper === "A2" || upper === "A-LEVEL" || upper === "ALEVEL") {
      return "A2";
    }
    return "all";
  }

  if (syllabus === "edexcel-ial") {
    if (upper === "IAS" || upper === "AS") return "IAS";
    if (upper === "IA2" || upper === "IAL" || upper === "A2") return "IA2";
    return "all";
  }

  if (syllabus === "ap1") {
    if (upper === "AP1" || upper === "AP-1" || upper === "1") return "AP1";
    return "all";
  }

  if (syllabus === "ap2") {
    if (upper === "AP2" || upper === "AP-2" || upper === "2") return "AP2";
    return "all";
  }

  if (upper === "IFY") return "IFY";
  if (upper === "S1" || upper === "IFY-S1") return "IFY-S1";
  if (upper === "S2" || upper === "IFY-S2") return "IFY-S2";
  return "all";
}

export function parseUrlPracticeState(search: string): ParsedUrlPracticeState {
  const params = new URLSearchParams(search);
  const filterPatch: Partial<QuestionFilterCriteria> = {};
  let hasUrlOverrides = false;

  const rawMode = params.get("mode")?.trim().toLowerCase();
  const mode: "practice" | "mock" | "pdf" | undefined =
    rawMode === "mock"
      ? "mock"
      : rawMode === "pdf"
        ? "pdf"
        : rawMode === "practice"
          ? "practice"
          : undefined;
  if (mode) {
    hasUrlOverrides = true;
  }

  const explicitSyllabus = parseSyllabusQueryParam(params.get("syllabus"));
  if (explicitSyllabus) {
    filterPatch.syllabus = explicitSyllabus;
    filterPatch.level = "all";
    filterPatch.topicId = "all";
    filterPatch.subtopicId = "all";
    filterPatch.searchQuery = "";
    hasUrlOverrides = true;
  }

  const rawLevel = params.get("level");
  let explicitLevel: string | null = null;
  if (rawLevel) {
    explicitLevel = explicitSyllabus
      ? parseLevelQueryParam(explicitSyllabus, rawLevel)
      : rawLevel.trim();
    filterPatch.level = explicitLevel;
    hasUrlOverrides = true;
  }

  const rawTopic = params.get("topic")?.trim();
  if (rawTopic) {
    filterPatch.topicId = rawTopic;
    hasUrlOverrides = true;
  }

  const rawSubtopic = params.get("subtopic")?.trim();
  if (rawSubtopic) {
    filterPatch.subtopicId = rawSubtopic;
    hasUrlOverrides = true;
  }

  const rawFormat = params.get("format")?.trim().toLowerCase() as
    | QuestionFormat
    | "all"
    | undefined;
  let explicitFormat: QuestionFormat | "all" | null = null;
  if (rawFormat && VALID_FORMATS.has(rawFormat)) {
    filterPatch.format = rawFormat;
    explicitFormat = rawFormat;
    hasUrlOverrides = true;
  }

  const rawDifficulty = params.get("difficulty")?.trim().toLowerCase() as
    | QuestionDifficulty
    | "all"
    | undefined;
  if (rawDifficulty && VALID_DIFFICULTIES.has(rawDifficulty)) {
    filterPatch.difficulty = rawDifficulty;
    hasUrlOverrides = true;
  }

  const rawStatus = params.get("status")?.trim().toLowerCase() as
    | QuestionStatusFilter
    | undefined;
  if (rawStatus && VALID_STATUSES.has(rawStatus)) {
    filterPatch.status = rawStatus;
    hasUrlOverrides = true;
  }

  const rawQuestionId = params.get("q")?.trim() || undefined;
  if (rawQuestionId) {
    hasUrlOverrides = true;
  }

  const rawOnboarding = params.get("onboarding")?.trim().toLowerCase();
  const forceOpenOnboarding =
    rawOnboarding === "1" || rawOnboarding === "true";

  return {
    hasUrlOverrides,
    explicitSyllabus,
    explicitLevel,
    explicitFormat,
    mode,
    questionId: rawQuestionId,
    forceOpenOnboarding,
    filterPatch,
  };
}

export function getUpcomingExamSessionPresets(
  syllabus: SyllabusId,
  now: Date = new Date(),
  calendar: StreakCalendarMode = "local",
): ExamSessionPreset[] {
  const todayKey = toCalendarDateKey(now, calendar);
  const startYear = Number(todayKey.slice(0, 4)) || 2026;

  const candidates: ExamSessionPreset[] = [];
  for (let year = startYear; year <= startYear + 3; year += 1) {
    if (syllabus === "ib") {
      candidates.push(
        {
          id: `ib-may-${year}`,
          label: `May ${year}`,
          sublabel: "IB May session",
          dateKey: `${year}-05-05`,
        },
        {
          id: `ib-nov-${year}`,
          label: `Nov ${year}`,
          sublabel: "IB Nov session",
          dateKey: `${year}-11-03`,
        },
      );
    } else if (syllabus === "alevel") {
      candidates.push(
        {
          id: `alevel-jan-${year}`,
          label: `Jan ${year}`,
          sublabel: "Winter mocks / Jan unit",
          dateKey: `${year}-01-15`,
        },
        {
          id: `alevel-summer-${year}`,
          label: `May / Jun ${year}`,
          sublabel: "Summer A-Level exams",
          dateKey: `${year}-05-24`,
        },
      );
    } else {
      candidates.push(
        {
          id: `ncuk-jan-${year}`,
          label: `Jan ${year}`,
          sublabel: "Semester 1 exams",
          dateKey: `${year}-01-18`,
        },
        {
          id: `ncuk-may-${year}`,
          label: `May / Jun ${year}`,
          sublabel: "Final IFY & graduation",
          dateKey: `${year}-05-24`,
        },
        {
          id: `ncuk-aug-${year}`,
          label: `Aug ${year}`,
          sublabel: "Summer intake / resits",
          dateKey: `${year}-08-10`,
        },
      );
    }
  }

  return candidates
    .filter((item) => diffCalendarDays(todayKey, item.dateKey) >= 0)
    .slice(0, 4);
}

export function formatShortCalendarDate(dateKey: string): string {
  const normalized = normalizeGraduationDateInput(dateKey);
  if (!normalized) {
    return dateKey;
  }
  const [yearStr, monthStr, dayStr] = normalized.split("-");
  const monthIdx = Number(monthStr) - 1;
  const dayNum = Number(dayStr);
  const monthLabel = MONTH_NAMES_SHORT[monthIdx] ?? monthStr;
  return `${dayNum} ${monthLabel} ${yearStr}`;
}

export function computeGraduationCountdown(
  graduationDate: string | null | undefined,
  now: Date = new Date(),
  calendar: StreakCalendarMode = "local",
): GraduationCountdownInfo | null {
  const dateKey = normalizeGraduationDateInput(graduationDate);
  if (!dateKey) {
    return null;
  }

  const todayKey = toCalendarDateKey(now, calendar);
  const daysRemaining = diffCalendarDays(todayKey, dateKey);
  const weeksRemaining =
    daysRemaining > 0 ? Math.max(1, Math.ceil(daysRemaining / 7)) : 0;
  const formattedDate = formatShortCalendarDate(dateKey);

  if (daysRemaining < 0) {
    return {
      dateKey,
      formattedDate,
      daysRemaining,
      weeksRemaining: 0,
      badgeText: "Date passed",
      helperText: `Target date was ${formattedDate}`,
      isPast: true,
    };
  }

  if (daysRemaining === 0) {
    return {
      dateKey,
      formattedDate,
      daysRemaining: 0,
      weeksRemaining: 0,
      badgeText: "Exam day",
      helperText: `Scheduled for today (${formattedDate})`,
      isPast: false,
    };
  }

  const dayUnit = daysRemaining === 1 ? "day" : "days";
  const weekUnit = weeksRemaining === 1 ? "week" : "weeks";

  return {
    dateKey,
    formattedDate,
    daysRemaining,
    weeksRemaining,
    badgeText: `${daysRemaining} ${dayUnit} left`,
    helperText:
      daysRemaining <= 21
        ? `${daysRemaining} ${dayUnit} until ${formattedDate}`
        : `${weeksRemaining} ${weekUnit} (${daysRemaining} ${dayUnit}) until ${formattedDate}`,
    isPast: false,
  };
}

export function shouldAutoOpenOnboarding(state: StudentProgressState): boolean {
  if (state.profile.onboardingCompleted) {
    return false;
  }
  return !hasPriorStudyActivity(state);
}

export function applyOnboardingResult(
  state: StudentProgressState,
  input: OnboardingCompletionInput,
  now: Date = new Date(),
): {
  nextProgress: StudentProgressState;
  targetWorkspaceMode: "practice" | "mock";
} {
  const normalizedLevel = parseLevelQueryParam(input.syllabus, input.level);
  const normalizedGradDate =
    input.graduationDatePreference === "prefer-not-to-say"
      ? null
      : normalizeGraduationDateInput(input.graduationDate);
  const effectiveGradPref: OnboardingGraduationPreference =
    normalizedGradDate && input.graduationDatePreference === "date"
      ? "date"
      : "prefer-not-to-say";
  const safeGoal = clampDailyGoalQuestions(input.dailyGoalQuestions);
  const syllabusChanged = state.activeFilters.syllabus !== input.syllabus;

  let next = updateStudentProfile(
    state,
    {
      onboardingCompleted: true,
      onboardingCompletedAt: now.toISOString(),
      preferredSyllabus: input.syllabus,
      preferredLevel: normalizedLevel,
      graduationDate: normalizedGradDate,
      graduationDatePreference: effectiveGradPref,
      dailyGoalQuestions: safeGoal,
      studyFocus: input.studyFocus,
    },
    now,
  );

  const nextFormat: QuestionFormat | "all" =
    input.studyFocus === "mcq"
      ? "mcq"
      : input.studyFocus === "structured"
        ? "structured"
        : "all";

  const keepTopics = Boolean(input.preserveDeepLinkedTopic && !syllabusChanged);

  next = updateActiveFilters(
    next,
    {
      syllabus: input.syllabus,
      level: normalizedLevel,
      format: nextFormat,
      ...(keepTopics
        ? {}
        : {
            topicId: "all",
            subtopicId: "all",
            searchQuery: "",
          }),
    },
    now,
  );

  return {
    nextProgress: next,
    targetWorkspaceMode: input.studyFocus === "mock" ? "mock" : "practice",
  };
}
