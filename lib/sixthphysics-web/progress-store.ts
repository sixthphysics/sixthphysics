import {
  STORAGE_DISABLED_KEY,
  STUDENT_PROGRESS_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type DailyStreakState,
  type OnboardingGraduationPreference,
  type PublicQuestionIndexRow,
  type PublicTopicSummary,
  type QuestionAttemptInput,
  type QuestionAttemptRecord,
  type QuestionFilterCriteria,
  type ResolvedDailyStreak,
  type StreakActivityDay,
  type StreakCalendarMode,
  type StudentProfilePreferences,
  type StudentProgressState,
  type StudyFocusPreference,
  type SyllabusId,
  type TopicMasteryStat,
} from "./types";

const STRUCTURED_MASTERY_THRESHOLD = 0.7;
export const DEFAULT_DAILY_GOAL_QUESTIONS = 5;
const MAX_STREAK_HISTORY_DAYS = 90;
const WEEKDAY_SHORT_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export function toCalendarDateKey(
  date: Date = new Date(),
  calendar: StreakCalendarMode = "utc",
): string {
  const year =
    calendar === "local" ? date.getFullYear() : date.getUTCFullYear();
  const month = String(
    (calendar === "local" ? date.getMonth() : date.getUTCMonth()) + 1,
  ).padStart(2, "0");
  const day = String(
    calendar === "local" ? date.getDate() : date.getUTCDate(),
  ).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function toLocalCalendarDateKey(date: Date = new Date()): string {
  return toCalendarDateKey(date, "local");
}

export function diffCalendarDays(earlierKey: string, laterKey: string): number {
  const earlierMs = Date.parse(`${earlierKey}T00:00:00Z`);
  const laterMs = Date.parse(`${laterKey}T00:00:00Z`);
  if (!Number.isFinite(earlierMs) || !Number.isFinite(laterMs)) {
    return 0;
  }
  return Math.round((laterMs - earlierMs) / 86_400_000);
}

export function shiftCalendarDateKey(
  dateKey: string,
  deltaDays: number,
): string {
  const baseMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) {
    return dateKey;
  }
  const shifted = new Date(baseMs + deltaDays * 86_400_000);
  return toCalendarDateKey(shifted, "utc");
}

export function normalizeGraduationDateInput(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    candidate = `${trimmed}-15`;
  }
  const match = candidate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return candidate;
}

export function clampDailyGoalQuestions(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_DAILY_GOAL_QUESTIONS;
  }
  return Math.min(50, Math.max(1, Math.round(raw)));
}

export function createDefaultProfilePreferences(): StudentProfilePreferences {
  return {
    onboardingCompleted: false,
    graduationDate: null,
    graduationDatePreference: null,
    dailyGoalQuestions: DEFAULT_DAILY_GOAL_QUESTIONS,
  };
}

function normalizeActiveDatesList(dates: readonly string[]): string[] {
  const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  return [...new Set(valid)].sort().slice(-MAX_STREAK_HISTORY_DAYS);
}

export function advanceDailyStreak(
  streak: DailyStreakState,
  now: Date = new Date(),
  calendar: StreakCalendarMode = "utc",
): DailyStreakState {
  const todayKey = toCalendarDateKey(now, calendar);
  const existingDates = normalizeActiveDatesList(streak.activeDates);

  if (streak.lastActiveDate === todayKey) {
    const safeCurrent = Math.max(1, streak.currentDays);
    const safeLongest = Math.max(streak.longestDays, safeCurrent);
    const hasToday = existingDates.includes(todayKey);
    if (
      safeCurrent === streak.currentDays &&
      safeLongest === streak.longestDays &&
      hasToday
    ) {
      return streak;
    }
    return {
      currentDays: safeCurrent,
      longestDays: safeLongest,
      lastActiveDate: todayKey,
      activeDates: hasToday
        ? existingDates
        : normalizeActiveDatesList([...existingDates, todayKey]),
    };
  }

  let nextCurrent = 1;
  if (streak.lastActiveDate) {
    const gap = diffCalendarDays(streak.lastActiveDate, todayKey);
    if (gap === 1) {
      nextCurrent = Math.max(0, streak.currentDays) + 1;
    } else if (gap < 0) {
      // Clock skew or local/UTC boundary overlap: preserve streak without resetting
      nextCurrent = Math.max(1, streak.currentDays);
    }
  }

  const nextLongest = Math.max(streak.longestDays, nextCurrent);
  const nextDates = normalizeActiveDatesList([...existingDates, todayKey]);

  return {
    currentDays: nextCurrent,
    longestDays: nextLongest,
    lastActiveDate: todayKey,
    activeDates: nextDates,
  };
}

function isEngagedAttemptRecord(record: QuestionAttemptRecord): boolean {
  return (
    record.format !== "mcq" ||
    typeof record.selectedOptionIndex === "number" ||
    record.earnedMarks > 0
  );
}

export function countPracticedQuestionsOnDate(
  attempts: Readonly<Record<string, QuestionAttemptRecord>>,
  dateKey: string,
  calendar: StreakCalendarMode = "local",
): number {
  let count = 0;
  for (const record of Object.values(attempts)) {
    if (!record || typeof record.updatedAt !== "string") {
      continue;
    }
    if (!isEngagedAttemptRecord(record)) {
      continue;
    }
    const parsed = new Date(record.updatedAt);
    if (Number.isNaN(parsed.getTime())) {
      continue;
    }
    if (toCalendarDateKey(parsed, calendar) === dateKey) {
      count += 1;
    }
  }
  return count;
}

export function resolveDailyStreakStatus(
  streak: DailyStreakState,
  attempts: Readonly<Record<string, QuestionAttemptRecord>> = {},
  dailyGoalQuestions: number = DEFAULT_DAILY_GOAL_QUESTIONS,
  now: Date = new Date(),
  calendar: StreakCalendarMode = "local",
  windowDays: number = 7,
): ResolvedDailyStreak {
  const todayKey = toCalendarDateKey(now, calendar);
  const safeGoal = clampDailyGoalQuestions(dailyGoalQuestions);
  const todayQuestionsCount = countPracticedQuestionsOnDate(
    attempts,
    todayKey,
    calendar,
  );
  const activeDates = normalizeActiveDatesList(streak.activeDates);
  const activeSet = new Set(activeDates);

  let effectiveCurrentDays = 0;
  let practicedToday = false;

  if (streak.lastActiveDate) {
    const gap = diffCalendarDays(streak.lastActiveDate, todayKey);
    if (gap === 0) {
      effectiveCurrentDays = Math.max(1, streak.currentDays);
      practicedToday = true;
    } else if (gap === 1) {
      effectiveCurrentDays = Math.max(0, streak.currentDays);
      practicedToday = false;
    } else if (gap < 0) {
      effectiveCurrentDays = Math.max(0, streak.currentDays);
      practicedToday = todayQuestionsCount > 0;
    } else {
      effectiveCurrentDays = 0;
      practicedToday = false;
    }
  }

  if (todayQuestionsCount > 0 && effectiveCurrentDays === 0) {
    effectiveCurrentDays = 1;
    practicedToday = true;
  }

  if (practicedToday) {
    activeSet.add(todayKey);
  }

  const normalizedRecentCount = Math.max(1, Math.min(30, windowDays));
  const recentDays: StreakActivityDay[] = [];
  for (let offset = normalizedRecentCount - 1; offset >= 0; offset -= 1) {
    const key = shiftCalendarDateKey(todayKey, -offset);
    const utcDate = new Date(`${key}T00:00:00Z`);
    const weekday = WEEKDAY_SHORT_LABELS[utcDate.getUTCDay()] ?? "";
    const dayNumber = utcDate.getUTCDate();
    recentDays.push({
      dateKey: key,
      shortLabel: weekday,
      dayNumber,
      isActive: activeSet.has(key),
      isToday: offset === 0,
    });
  }

  const longestDays = Math.max(streak.longestDays, effectiveCurrentDays);

  return {
    effectiveCurrentDays,
    longestDays,
    lastActiveDate: streak.lastActiveDate,
    practicedToday,
    isAtRisk: !practicedToday && effectiveCurrentDays > 0,
    todayQuestionsCount,
    dailyGoalQuestions: safeGoal,
    dailyGoalMet: todayQuestionsCount >= safeGoal,
    activeDates: [...activeSet].sort().slice(-MAX_STREAK_HISTORY_DAYS),
    recentDays,
  };
}

export function hasPriorStudyActivity(
  state: Pick<
    StudentProgressState,
    "attempts" | "bookmarkedIds" | "completedMockCount" | "streak"
  >,
): boolean {
  return (
    Object.keys(state.attempts).length > 0 ||
    state.bookmarkedIds.length > 0 ||
    state.completedMockCount > 0 ||
    state.streak.lastActiveDate !== null
  );
}

export function createDefaultProgressState(
  nowIso: string = new Date().toISOString(),
): StudentProgressState {
  return {
    schemaVersion: STUDENT_PROGRESS_STORAGE_KEY,
    attempts: {},
    bookmarkedIds: [],
    streak: {
      currentDays: 0,
      longestDays: 0,
      lastActiveDate: null,
      activeDates: [],
    },
    profile: createDefaultProfilePreferences(),
    activeFilters: {
      syllabus: "ib",
      level: "all",
      topicId: "all",
      format: "all",
      difficulty: "all",
      status: "all",
    },
    lastQuestionIdBySyllabus: {},
    completedMockCount: 0,
    updatedAt: nowIso,
  };
}

function resolveBrowserStorage(customStorage?: Storage | null): Storage | null {
  if (customStorage !== undefined) {
    return customStorage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const VALID_SYLLABUS_IDS = new Set<SyllabusId>([
  "ib",
  "alevel",
  "ncuk",
  "caie",
  "edexcel-ial",
  "ap1",
  "ap2",
]);
const VALID_STUDY_FOCUSES = new Set<StudyFocusPreference>([
  "mixed",
  "mcq",
  "structured",
  "mock",
]);

function sanitizeProfilePreferences(
  rawProfile: unknown,
  hasActivity: boolean,
): StudentProfilePreferences {
  const defaults = createDefaultProfilePreferences();
  if (!rawProfile || typeof rawProfile !== "object") {
    return hasActivity
      ? { ...defaults, onboardingCompleted: true }
      : defaults;
  }

  const candidate = rawProfile as Partial<StudentProfilePreferences>;
  const normalizedGradDate = normalizeGraduationDateInput(
    candidate.graduationDate,
  );
  const gradPref: OnboardingGraduationPreference | null =
    candidate.graduationDatePreference === "prefer-not-to-say"
      ? "prefer-not-to-say"
      : normalizedGradDate
        ? "date"
        : candidate.graduationDatePreference === "date"
          ? null
          : null;

  const preferredSyllabus =
    candidate.preferredSyllabus &&
    VALID_SYLLABUS_IDS.has(candidate.preferredSyllabus)
      ? candidate.preferredSyllabus
      : undefined;

  const studyFocus =
    candidate.studyFocus && VALID_STUDY_FOCUSES.has(candidate.studyFocus)
      ? candidate.studyFocus
      : undefined;

  return {
    onboardingCompleted:
      typeof candidate.onboardingCompleted === "boolean"
        ? candidate.onboardingCompleted
        : hasActivity,
    ...(typeof candidate.onboardingCompletedAt === "string"
      ? { onboardingCompletedAt: candidate.onboardingCompletedAt }
      : {}),
    ...(preferredSyllabus ? { preferredSyllabus } : {}),
    ...(typeof candidate.preferredLevel === "string" &&
    candidate.preferredLevel.trim().length > 0
      ? { preferredLevel: candidate.preferredLevel.trim() }
      : {}),
    graduationDate: gradPref === "prefer-not-to-say" ? null : normalizedGradDate,
    graduationDatePreference: gradPref,
    dailyGoalQuestions: clampDailyGoalQuestions(candidate.dailyGoalQuestions),
    ...(studyFocus ? { studyFocus } : {}),
  };
}

function sanitizeLoadedProgress(raw: unknown): StudentProgressState {
  const fallback = createDefaultProgressState();
  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const candidate = raw as Partial<StudentProgressState>;
  const attempts: Record<string, QuestionAttemptRecord> =
    candidate.attempts && typeof candidate.attempts === "object"
      ? { ...candidate.attempts }
      : {};

  const bookmarkedIds = Array.isArray(candidate.bookmarkedIds)
    ? candidate.bookmarkedIds.filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      )
    : [];

  const streak: DailyStreakState =
    candidate.streak && typeof candidate.streak === "object"
      ? {
          currentDays:
            typeof candidate.streak.currentDays === "number"
              ? Math.max(0, candidate.streak.currentDays)
              : 0,
          longestDays:
            typeof candidate.streak.longestDays === "number"
              ? Math.max(0, candidate.streak.longestDays)
              : 0,
          lastActiveDate:
            typeof candidate.streak.lastActiveDate === "string"
              ? candidate.streak.lastActiveDate
              : null,
          activeDates: Array.isArray(candidate.streak.activeDates)
            ? normalizeActiveDatesList(
                candidate.streak.activeDates.filter(
                  (d): d is string => typeof d === "string",
                ),
              )
            : [],
        }
      : fallback.streak;

  const activeFilters: QuestionFilterCriteria =
    candidate.activeFilters && typeof candidate.activeFilters === "object"
      ? {
          ...fallback.activeFilters,
          ...candidate.activeFilters,
        }
      : fallback.activeFilters;

  const lastQuestionIdBySyllabus =
    candidate.lastQuestionIdBySyllabus &&
    typeof candidate.lastQuestionIdBySyllabus === "object"
      ? { ...candidate.lastQuestionIdBySyllabus }
      : {};

  const completedMockCount =
    typeof candidate.completedMockCount === "number"
      ? Math.max(0, candidate.completedMockCount)
      : 0;

  const hasActivity = hasPriorStudyActivity({
    attempts,
    bookmarkedIds,
    completedMockCount,
    streak,
  });
  const profile = sanitizeProfilePreferences(candidate.profile, hasActivity);

  return {
    schemaVersion: STUDENT_PROGRESS_STORAGE_KEY,
    attempts,
    bookmarkedIds: [...new Set(bookmarkedIds)],
    streak,
    profile,
    activeFilters,
    lastQuestionIdBySyllabus,
    completedMockCount,
    updatedAt:
      typeof candidate.updatedAt === "string"
        ? candidate.updatedAt
        : fallback.updatedAt,
  };
}

/**
 * Returns `true` when the user has opted out of non-essential browser `localStorage`
 * persistence (PECR Reg. 6 / Schedule A1 objection control).
 */
export function isLocalStorageDisabled(storage?: Storage | null): boolean {
  const store = resolveBrowserStorage(storage);
  if (!store) {
    return false;
  }
  try {
    return store.getItem(STORAGE_DISABLED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Enables or disables browser `localStorage` persistence for study progress and
 * theme preferences. Disabling immediately wipes stored progress and theme keys
 * while recording the user's objection marker.
 */
export function setLocalStorageDisabled(
  disabled: boolean,
  storage?: Storage | null,
): boolean {
  const store = resolveBrowserStorage(storage);
  if (store) {
    try {
      if (disabled) {
        store.removeItem(STUDENT_PROGRESS_STORAGE_KEY);
        store.removeItem(THEME_STORAGE_KEY);
        store.setItem(STORAGE_DISABLED_KEY, "1");
      } else {
        store.removeItem(STORAGE_DISABLED_KEY);
      }
    } catch {
      // Ignore storage quota / private-browsing errors safely.
    }
  }
  return disabled;
}

/**
 * SSR-safe reader for `localStorage['sixthphysics.theme']`.
 */
export function loadThemePreference(
  storage?: Storage | null,
): "light" | "dark" | null {
  const store = resolveBrowserStorage(storage);
  if (!store || isLocalStorageDisabled(store)) {
    return null;
  }
  try {
    const val = store.getItem(THEME_STORAGE_KEY);
    return val === "dark" || val === "light" ? val : null;
  } catch {
    return null;
  }
}

/**
 * SSR-safe writer for `localStorage['sixthphysics.theme']`.
 * No-ops when local storage persistence is disabled.
 */
export function saveThemePreference(
  theme: "light" | "dark",
  storage?: Storage | null,
): boolean {
  const store = resolveBrowserStorage(storage);
  if (!store || isLocalStorageDisabled(store)) {
    return false;
  }
  try {
    store.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

/**
 * SSR-safe reader for `localStorage['sixthphysics.progress.v1']`.
 */
export function loadProgressState(
  storage?: Storage | null,
): StudentProgressState {
  const store = resolveBrowserStorage(storage);
  if (!store || isLocalStorageDisabled(store)) {
    return createDefaultProgressState();
  }

  try {
    const rawJson = store.getItem(STUDENT_PROGRESS_STORAGE_KEY);
    if (!rawJson) {
      return createDefaultProgressState();
    }
    const parsed: unknown = JSON.parse(rawJson);
    return sanitizeLoadedProgress(parsed);
  } catch {
    return createDefaultProgressState();
  }
}

/**
 * SSR-safe writer for `localStorage['sixthphysics.progress.v1']`.
 * No-ops when local storage persistence is disabled.
 */
export function saveProgressState(
  state: StudentProgressState,
  storage?: Storage | null,
): StudentProgressState {
  const store = resolveBrowserStorage(storage);
  if (store && !isLocalStorageDisabled(store)) {
    try {
      store.setItem(STUDENT_PROGRESS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota / private-browsing storage errors safely.
    }
  }
  return state;
}

export function clearProgressState(
  storage?: Storage | null,
): StudentProgressState {
  const store = resolveBrowserStorage(storage);
  if (store) {
    try {
      store.removeItem(STUDENT_PROGRESS_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors safely.
    }
  }
  return createDefaultProgressState();
}

/**
 * Removes all SixthPhysics study progress and theme keys from `localStorage`.
 */
export function clearAllSixthPhysicsStorage(
  storage?: Storage | null,
  options: { resetOptOut?: boolean } = {},
): StudentProgressState {
  const store = resolveBrowserStorage(storage);
  if (store) {
    try {
      store.removeItem(STUDENT_PROGRESS_STORAGE_KEY);
      store.removeItem(THEME_STORAGE_KEY);
      if (options.resetOptOut) {
        store.removeItem(STORAGE_DISABLED_KEY);
      }
    } catch {
      // Ignore storage removal errors safely.
    }
  }
  return createDefaultProgressState();
}

function buildAttemptRecord(
  previous: QuestionAttemptRecord | undefined,
  input: QuestionAttemptInput,
  nowIso: string,
): QuestionAttemptRecord {
  const safeTotal = Math.max(1, Math.round(input.totalMarks));
  const clampedEarned = Math.min(
    safeTotal,
    Math.max(0, Number(input.earnedMarks) || 0),
  );

  let isCorrect: boolean;
  if (typeof input.isCorrect === "boolean") {
    isCorrect = input.isCorrect;
  } else if (input.format === "mcq") {
    isCorrect = clampedEarned >= safeTotal;
  } else {
    isCorrect = clampedEarned / safeTotal >= STRUCTURED_MASTERY_THRESHOLD;
  }

  const record: QuestionAttemptRecord = {
    questionId: input.questionId,
    format: input.format,
    earnedMarks: clampedEarned,
    totalMarks: safeTotal,
    isCorrect,
    attemptCount: (previous?.attemptCount ?? 0) + 1,
    updatedAt: nowIso,
    needsReview: !isCorrect,
  };

  if (typeof input.selectedOptionIndex === "number") {
    record.selectedOptionIndex = input.selectedOptionIndex;
  } else if (typeof previous?.selectedOptionIndex === "number") {
    record.selectedOptionIndex = previous.selectedOptionIndex;
  }

  if (input.checkedCriterionKeys) {
    record.checkedCriterionKeys = [...input.checkedCriterionKeys];
  } else if (previous?.checkedCriterionKeys) {
    record.checkedCriterionKeys = [...previous.checkedCriterionKeys];
  }

  if (input.partNotes) {
    record.partNotes = { ...input.partNotes };
  } else if (previous?.partNotes) {
    record.partNotes = { ...previous.partNotes };
  }

  return record;
}

export function recordQuestionAttempt(
  state: StudentProgressState,
  input: QuestionAttemptInput,
  now: Date = new Date(),
  calendar: StreakCalendarMode = "utc",
): StudentProgressState {
  const nowIso = now.toISOString();
  const nextRecord = buildAttemptRecord(
    state.attempts[input.questionId],
    input,
    nowIso,
  );

  return {
    ...state,
    attempts: {
      ...state.attempts,
      [input.questionId]: nextRecord,
    },
    streak: advanceDailyStreak(state.streak, now, calendar),
    updatedAt: nowIso,
  };
}

export function isQuestionBookmarked(
  state: Pick<StudentProgressState, "bookmarkedIds">,
  questionId: string,
): boolean {
  return state.bookmarkedIds.includes(questionId);
}

export function toggleBookmark(
  state: StudentProgressState,
  questionId: string,
  now: Date = new Date(),
): StudentProgressState {
  const exists = state.bookmarkedIds.includes(questionId);
  const nextBookmarks = exists
    ? state.bookmarkedIds.filter((id) => id !== questionId)
    : [...state.bookmarkedIds, questionId];

  return {
    ...state,
    bookmarkedIds: nextBookmarks,
    updatedAt: now.toISOString(),
  };
}

export function updateActiveFilters(
  state: StudentProgressState,
  patch: Partial<QuestionFilterCriteria>,
  now: Date = new Date(),
): StudentProgressState {
  return {
    ...state,
    activeFilters: {
      ...state.activeFilters,
      ...patch,
    },
    updatedAt: now.toISOString(),
  };
}

export function updateStudentProfile(
  state: StudentProgressState,
  patch: Partial<StudentProfilePreferences>,
  now: Date = new Date(),
): StudentProgressState {
  const hasActivity = hasPriorStudyActivity(state);
  const merged = sanitizeProfilePreferences(
    {
      ...state.profile,
      ...patch,
    },
    hasActivity,
  );

  return {
    ...state,
    profile: merged,
    updatedAt: now.toISOString(),
  };
}

export function setLastQuestionForSyllabus(
  state: StudentProgressState,
  syllabus: SyllabusId,
  questionId: string,
  now: Date = new Date(),
): StudentProgressState {
  return {
    ...state,
    lastQuestionIdBySyllabus: {
      ...state.lastQuestionIdBySyllabus,
      [syllabus]: questionId,
    },
    updatedAt: now.toISOString(),
  };
}

export function recordCompletedMock(
  state: StudentProgressState,
  attempts: readonly QuestionAttemptInput[],
  now: Date = new Date(),
  calendar: StreakCalendarMode = "utc",
): StudentProgressState {
  const nowIso = now.toISOString();
  const nextAttempts = { ...state.attempts };
  let hasEngagedAttempt = false;

  for (const attemptInput of attempts) {
    const built = buildAttemptRecord(
      nextAttempts[attemptInput.questionId],
      attemptInput,
      nowIso,
    );
    nextAttempts[attemptInput.questionId] = built;
    if (isEngagedAttemptRecord(built)) {
      hasEngagedAttempt = true;
    }
  }

  return {
    ...state,
    attempts: nextAttempts,
    streak: hasEngagedAttempt
      ? advanceDailyStreak(state.streak, now, calendar)
      : state.streak,
    completedMockCount: state.completedMockCount + 1,
    updatedAt: nowIso,
  };
}

function createEmptyMasteryStat(
  syllabus: SyllabusId,
  topicId: string,
): TopicMasteryStat {
  return {
    syllabus,
    topicId,
    totalQuestions: 0,
    attemptedCount: 0,
    masteredCount: 0,
    needsReviewCount: 0,
    savedCount: 0,
    earnedMarksTotal: 0,
    possibleMarksTotal: 0,
    accuracyPercent: 0,
    coveragePercent: 0,
  };
}

function finalizeMasteryStat(stat: TopicMasteryStat): TopicMasteryStat {
  const accuracyPercent =
    stat.possibleMarksTotal > 0
      ? Math.round((stat.earnedMarksTotal / stat.possibleMarksTotal) * 100)
      : 0;
  const coveragePercent =
    stat.totalQuestions > 0
      ? Math.round((stat.masteredCount / stat.totalQuestions) * 100)
      : 0;

  return {
    ...stat,
    accuracyPercent,
    coveragePercent,
  };
}

/**
 * Computes per-topic mastery statistics across a syllabus for `<TopicRail />`
 * and post-mock review dashboards.
 */
export function computeTopicMasteryStats(
  syllabus: SyllabusId,
  rows: readonly PublicQuestionIndexRow[],
  state: Pick<StudentProgressState, "attempts" | "bookmarkedIds">,
  topicSummaryList?: readonly PublicTopicSummary[],
): Record<string, TopicMasteryStat> {
  const statsByTopic: Record<string, TopicMasteryStat> = {};
  const bookmarkedSet = new Set(state.bookmarkedIds);

  if (topicSummaryList) {
    for (const topic of topicSummaryList) {
      statsByTopic[topic.id] = createEmptyMasteryStat(syllabus, topic.id);
    }
  }

  for (const row of rows) {
    const tag = row.syllabi.find((t) => t.syllabus === syllabus);
    if (!tag) continue;

    if (!statsByTopic[tag.topicId]) {
      statsByTopic[tag.topicId] = createEmptyMasteryStat(syllabus, tag.topicId);
    }
    const stat = statsByTopic[tag.topicId];
    stat.totalQuestions += 1;

    if (bookmarkedSet.has(row.id)) {
      stat.savedCount += 1;
    }

    const attempt = state.attempts[row.id];
    if (attempt) {
      stat.attemptedCount += 1;
      stat.earnedMarksTotal += attempt.earnedMarks;
      stat.possibleMarksTotal += attempt.totalMarks;
      if (attempt.needsReview) {
        stat.needsReviewCount += 1;
      } else {
        stat.masteredCount += 1;
      }
    }
  }

  for (const topicId of Object.keys(statsByTopic)) {
    statsByTopic[topicId] = finalizeMasteryStat(statsByTopic[topicId]);
  }

  return statsByTopic;
}

/**
 * Computes aggregate syllabus mastery across all questions in `syllabus`.
 */
export function computeOverallSyllabusMastery(
  syllabus: SyllabusId,
  rows: readonly PublicQuestionIndexRow[],
  state: Pick<StudentProgressState, "attempts" | "bookmarkedIds">,
): TopicMasteryStat {
  const overall = createEmptyMasteryStat(syllabus, "all");
  const bookmarkedSet = new Set(state.bookmarkedIds);

  for (const row of rows) {
    const inSyllabus = row.syllabi.some((t) => t.syllabus === syllabus);
    if (!inSyllabus) continue;

    overall.totalQuestions += 1;
    if (bookmarkedSet.has(row.id)) {
      overall.savedCount += 1;
    }

    const attempt = state.attempts[row.id];
    if (attempt) {
      overall.attemptedCount += 1;
      overall.earnedMarksTotal += attempt.earnedMarks;
      overall.possibleMarksTotal += attempt.totalMarks;
      if (attempt.needsReview) {
        overall.needsReviewCount += 1;
      } else {
        overall.masteredCount += 1;
      }
    }
  }

  return finalizeMasteryStat(overall);
}
