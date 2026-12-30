import {
  STUDENT_PROGRESS_STORAGE_KEY,
  advanceDailyStreak,
  applyOnboardingResult,
  computeGraduationCountdown,
  createDefaultProgressState,
  getUpcomingExamSessionPresets,
  loadProgressState,
  normalizeGraduationDateInput,
  parseLevelQueryParam,
  parseSyllabusQueryParam,
  parseUrlPracticeState,
  recordCompletedMock,
  recordQuestionAttempt,
  resolveDailyStreakStatus,
  saveProgressState,
  setLocalStorageDisabled,
  shouldAutoOpenOnboarding,
  toCalendarDateKey,
} from "@/lib/sixthphysics-web";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("SixthPhysics onboarding, URL syllabus auto-selection, and local streak system", () => {
  it("parses syllabus tags and aliases from incoming links accurately", () => {
    expect(parseSyllabusQueryParam("ncuk")).toBe("ncuk");
    expect(parseSyllabusQueryParam("NCUK")).toBe("ncuk");
    expect(parseSyllabusQueryParam("ify")).toBe("ncuk");
    expect(parseSyllabusQueryParam("ncuk-ify-physics")).toBe("ncuk");

    expect(parseSyllabusQueryParam("ib")).toBe("ib");
    expect(parseSyllabusQueryParam("ib-physics")).toBe("ib");

    expect(parseSyllabusQueryParam("alevel")).toBe("alevel");
    expect(parseSyllabusQueryParam("a-level")).toBe("alevel");
    expect(parseSyllabusQueryParam("a-level-physics")).toBe("alevel");

    expect(parseSyllabusQueryParam("unknown")).toBeNull();
    expect(parseSyllabusQueryParam(null)).toBeNull();

    const ncukLink = parseUrlPracticeState("?syllabus=ncuk");
    expect(ncukLink.explicitSyllabus).toBe("ncuk");
    expect(ncukLink.filterPatch).toEqual({
      syllabus: "ncuk",
      level: "all",
      topicId: "all",
      subtopicId: "all",
      searchQuery: "",
    });

    const ncukLevelLink = parseUrlPracticeState(
      "?mode=mock&syllabus=ncuk&level=s1",
    );
    expect(ncukLevelLink.explicitSyllabus).toBe("ncuk");
    expect(ncukLevelLink.explicitLevel).toBe("IFY-S1");
    expect(ncukLevelLink.mode).toBe("mock");

    expect(parseLevelQueryParam("ib", "hl")).toBe("HL");
    expect(parseLevelQueryParam("alevel", "as")).toBe("Y12");
    expect(parseLevelQueryParam("ncuk", "S2")).toBe("IFY-S2");
  });

  it("detects new users vs returning users and migrates legacy active storage without forced re-onboarding", () => {
    const fresh = createDefaultProgressState("2026-12-02T10:00:00.000Z");
    expect(shouldAutoOpenOnboarding(fresh)).toBe(true);

    const storage = createMemoryStorage();
    // Legacy user storage without `profile` field but with prior attempts
    storage.setItem(
      STUDENT_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: STUDENT_PROGRESS_STORAGE_KEY,
        attempts: {
          "q-1": {
            questionId: "q-1",
            format: "mcq",
            earnedMarks: 1,
            totalMarks: 1,
            isCorrect: true,
            attemptCount: 1,
            updatedAt: "2026-12-01T10:00:00.000Z",
            needsReview: false,
          },
        },
        bookmarkedIds: [],
        streak: {
          currentDays: 1,
          longestDays: 1,
          lastActiveDate: "2026-12-01",
          activeDates: ["2026-12-01"],
        },
        activeFilters: { syllabus: "ib" },
        lastQuestionIdBySyllabus: {},
        completedMockCount: 0,
        updatedAt: "2026-12-01T10:00:00.000Z",
      }),
    );

    const migrated = loadProgressState(storage);
    expect(migrated.profile.onboardingCompleted).toBe(true);
    expect(shouldAutoOpenOnboarding(migrated)).toBe(false);
  });

  it("applies onboarding results (including graduation date or prefer-not-to-say) and persists locally while respecting PECR opt-out", () => {
    const storage = createMemoryStorage();
    const initial = createDefaultProgressState("2026-12-02T10:00:00.000Z");

    const withDate = applyOnboardingResult(
      initial,
      {
        syllabus: "ncuk",
        level: "IFY-S1",
        graduationDate: "2027-05-24",
        graduationDatePreference: "date",
        dailyGoalQuestions: 10,
        studyFocus: "mcq",
      },
      new Date("2026-12-02T10:05:00.000Z"),
    );

    expect(withDate.targetWorkspaceMode).toBe("practice");
    expect(withDate.nextProgress.profile).toMatchObject({
      onboardingCompleted: true,
      preferredSyllabus: "ncuk",
      preferredLevel: "IFY-S1",
      graduationDate: "2027-05-24",
      graduationDatePreference: "date",
      dailyGoalQuestions: 10,
      studyFocus: "mcq",
    });
    expect(withDate.nextProgress.activeFilters).toMatchObject({
      syllabus: "ncuk",
      level: "IFY-S1",
      format: "mcq",
    });

    saveProgressState(withDate.nextProgress, storage);
    const reloaded = loadProgressState(storage);
    expect(shouldAutoOpenOnboarding(reloaded)).toBe(false);
    expect(reloaded.profile.graduationDate).toBe("2027-05-24");
    expect(reloaded.profile.dailyGoalQuestions).toBe(10);

    // Prefer not to say clears graduationDate and sets preference cleanly
    const preferNotToSay = applyOnboardingResult(
      reloaded,
      {
        syllabus: "alevel",
        level: "Y13",
        graduationDate: "2027-05-24",
        graduationDatePreference: "prefer-not-to-say",
        dailyGoalQuestions: 5,
        studyFocus: "mock",
      },
      new Date("2026-12-02T10:10:00.000Z"),
    );

    expect(preferNotToSay.targetWorkspaceMode).toBe("mock");
    expect(preferNotToSay.nextProgress.profile.graduationDate).toBeNull();
    expect(
      preferNotToSay.nextProgress.profile.graduationDatePreference,
    ).toBe("prefer-not-to-say");

    // Opt-out blocks writes cleanly
    setLocalStorageDisabled(true, storage);
    saveProgressState(preferNotToSay.nextProgress, storage);
    expect(storage.getItem(STUDENT_PROGRESS_STORAGE_KEY)).toBeNull();
  });

  it("validates graduation dates, generates upcoming presets, and computes accurate countdowns", () => {
    expect(normalizeGraduationDateInput("2027-05-24")).toBe("2027-05-24");
    expect(normalizeGraduationDateInput("2027-05")).toBe("2027-05-15");
    expect(normalizeGraduationDateInput("2027-02-30")).toBeNull();
    expect(normalizeGraduationDateInput("not-a-date")).toBeNull();

    const now = new Date(2026, 11, 2, 12, 0, 0); // 2 Dec 2026 local
    const ncukPresets = getUpcomingExamSessionPresets("ncuk", now, "local");
    expect(ncukPresets.length).toBe(4);
    expect(ncukPresets[0]?.dateKey).toBe("2027-01-18");

    const countdown = computeGraduationCountdown("2027-05-24", now, "local");
    expect(countdown).not.toBeNull();
    expect(countdown?.formattedDate).toBe("24 May 2027");
    expect(countdown?.daysRemaining).toBe(173);
    expect(countdown?.badgeText).toBe("173 days left");
    expect(countdown?.isPast).toBe(false);

    const sameDay = computeGraduationCountdown("2026-12-02", now, "local");
    expect(sameDay?.daysRemaining).toBe(0);
    expect(sameDay?.badgeText).toBe("Exam day");

    const pastDay = computeGraduationCountdown("2026-11-01", now, "local");
    expect(pastDay?.isPast).toBe(true);
    expect(pastDay?.badgeText).toBe("Date passed");
  });

  it("computes accurate local streaks, resets displayed effectiveCurrentDays after missed days, and counts distinct questions toward daily goal", () => {
    const day1Morning = new Date(2026, 11, 1, 9, 15, 0);
    const day1Evening = new Date(2026, 11, 1, 23, 30, 0);
    const day2 = new Date(2026, 11, 2, 18, 0, 0);
    const day3 = new Date(2026, 11, 3, 10, 0, 0);
    const day5AfterMiss = new Date(2026, 11, 5, 10, 0, 0);

    let state = createDefaultProgressState(day1Morning.toISOString());

    // Empty blank MCQ mock submission must NOT grant a streak
    state = recordCompletedMock(
      state,
      [
        {
          questionId: "blank-mcq",
          format: "mcq",
          earnedMarks: 0,
          totalMarks: 1,
          isCorrect: false,
        },
      ],
      day1Morning,
      "local",
    );
    expect(state.streak.currentDays).toBe(0);

    // Practice 2 distinct questions on day 1
    state = recordQuestionAttempt(
      state,
      {
        questionId: "q-1",
        format: "mcq",
        earnedMarks: 1,
        totalMarks: 1,
        selectedOptionIndex: 0,
        isCorrect: true,
      },
      day1Morning,
      "local",
    );
    state = recordQuestionAttempt(
      state,
      {
        questionId: "q-2",
        format: "structured",
        earnedMarks: 2,
        totalMarks: 4,
      },
      day1Evening,
      "local",
    );
    // Re-toggling a rubric criterion on q-2 must NOT inflate today's distinct question count
    state = recordQuestionAttempt(
      state,
      {
        questionId: "q-2",
        format: "structured",
        earnedMarks: 4,
        totalMarks: 4,
      },
      day1Evening,
      "local",
    );

    const statusDay1 = resolveDailyStreakStatus(
      state.streak,
      state.attempts,
      3,
      day1Evening,
      "local",
    );
    expect(statusDay1.effectiveCurrentDays).toBe(1);
    expect(statusDay1.practicedToday).toBe(true);
    expect(statusDay1.isAtRisk).toBe(false);
    expect(statusDay1.todayQuestionsCount).toBe(2);
    expect(statusDay1.dailyGoalMet).toBe(false);

    // Next day before answering: streak is still 1 and marked atRisk until today's question
    const statusDay2Before = resolveDailyStreakStatus(
      state.streak,
      state.attempts,
      3,
      day2,
      "local",
    );
    expect(statusDay2Before.effectiveCurrentDays).toBe(1);
    expect(statusDay2Before.practicedToday).toBe(false);
    expect(statusDay2Before.isAtRisk).toBe(true);
    expect(statusDay2Before.todayQuestionsCount).toBe(0);

    // Practice on day 2 extends streak to 2
    state = recordQuestionAttempt(
      state,
      {
        questionId: "q-3",
        format: "mcq",
        earnedMarks: 1,
        totalMarks: 1,
        selectedOptionIndex: 1,
        isCorrect: true,
      },
      day2,
      "local",
    );
    const statusDay2After = resolveDailyStreakStatus(
      state.streak,
      state.attempts,
      1,
      day2,
      "local",
    );
    expect(statusDay2After.effectiveCurrentDays).toBe(2);
    expect(statusDay2After.longestDays).toBe(2);
    expect(statusDay2After.practicedToday).toBe(true);
    expect(statusDay2After.dailyGoalMet).toBe(true);
    expect(statusDay2After.recentDays).toHaveLength(7);
    expect(statusDay2After.recentDays[6]?.isToday).toBe(true);
    expect(statusDay2After.recentDays[6]?.isActive).toBe(true);
    expect(statusDay2After.recentDays[5]?.isActive).toBe(true);

    // Day 3 before answering: streak 2 still alive
    const statusDay3Before = resolveDailyStreakStatus(
      state.streak,
      state.attempts,
      3,
      day3,
      "local",
    );
    expect(statusDay3Before.effectiveCurrentDays).toBe(2);
    expect(statusDay3Before.isAtRisk).toBe(true);

    // Day 5 (missed Day 3 & Day 4): effectiveCurrentDays resets to 0 on display while longestDays stays 2!
    const statusDay5Expired = resolveDailyStreakStatus(
      state.streak,
      state.attempts,
      3,
      day5AfterMiss,
      "local",
    );
    expect(statusDay5Expired.effectiveCurrentDays).toBe(0);
    expect(statusDay5Expired.longestDays).toBe(2);
    expect(statusDay5Expired.practicedToday).toBe(false);
    expect(statusDay5Expired.isAtRisk).toBe(false);

    // Answering on Day 5 restarts streak cleanly at 1 while preserving longestDays = 2
    const restarted = advanceDailyStreak(state.streak, day5AfterMiss, "local");
    expect(restarted.currentDays).toBe(1);
    expect(restarted.longestDays).toBe(2);
    expect(restarted.lastActiveDate).toBe(
      toCalendarDateKey(day5AfterMiss, "local"),
    );
  });
});
