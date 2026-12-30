'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  ChevronRight,
  Flame,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FormulaDrawer } from '@/components/sixthphysics/formula-drawer';
import { LocalStorageSettingsModal } from '@/components/sixthphysics/local-storage-controls';
import { MockExamView } from '@/components/sixthphysics/mock-exam-view';
import { OnboardingModal } from '@/components/sixthphysics/onboarding-modal';
import { PdfPaperStudio } from '@/components/sixthphysics/pdf-paper-studio';
import { QuestionCard } from '@/components/sixthphysics/question-card';
import { StreakModal } from '@/components/sixthphysics/streak-modal';
import {
  TopNav,
  type ThemeMode,
  type WorkspaceMode,
} from '@/components/sixthphysics/top-nav';
import { TopicRail } from '@/components/sixthphysics/topic-rail';
import {
  SIXTHPHYSICS_EXTERNAL_LINKS,
  SIXTHPHYSICS_INDEPENDENCE_DISCLAIMER,
  SIXTHPHYSICS_LEGAL_EMAIL,
  SIXTHPHYSICS_LEGAL_PATH,
  SIXTHPHYSICS_LICENSE_NOTICE,
  SIXTHPHYSICS_LICENSE_URLS,
  SYLLABUS_SEO_LIST,
} from '@/lib/sixthphysics-web/seo';
import {
  IB_HL_ONLY_SUBTOPIC_IDS,
  applyOnboardingResult,
  clearAllSixthPhysicsStorage,
  computeGraduationCountdown,
  computeOverallSyllabusMastery,
  computeTopicMasteryStats,
  createDefaultProgressState,
  filterIndexRows,
  getFallbackManifest,
  getFallbackQuestionById,
  getFallbackQuestions,
  isLocalStorageDisabled,
  loadBankManifest,
  loadProgressState,
  loadQuestionById,
  parseUrlPracticeState,
  prefetchChunk,
  recordCompletedMock,
  recordQuestionAttempt,
  resolveDailyStreakStatus,
  saveProgressState,
  saveThemePreference,
  setLastQuestionForSyllabus,
  setLocalStorageDisabled,
  shouldAutoOpenOnboarding,
  toLocalCalendarDateKey,
  toggleBookmark,
  updateActiveFilters,
  updateStudentProfile,
  type MockPaperSession,
  type OnboardingCompletionInput,
  type PublicBankItem,
  type PublicBankManifest,
  type QuestionAttemptInput,
  type QuestionFilterCriteria,
  type StudentProgressState,
  type StudyFocusPreference,
  type SyllabusId,
} from '@/lib/sixthphysics-web';
import { cn } from '@/lib/utils';

const VALID_SYLLABI = new Set<SyllabusId>(['ib', 'alevel', 'ncuk']);

export function SixthPhysicsShell() {
  const initialFallbackQuestions = useMemo(() => getFallbackQuestions(), []);

  const [manifest, setManifest] = useState<PublicBankManifest>(() =>
    getFallbackManifest()
  );
  const [progress, setProgress] = useState<StudentProgressState>(() =>
    createDefaultProgressState('2026-11-18T00:00:00.000Z')
  );
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('practice');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    null
  );
  const [loadedItem, setLoadedItem] = useState<PublicBankItem | null>(
    () => initialFallbackQuestions[0] ?? null
  );
  const [loadingQuestion, setLoadingQuestion] = useState(false);

  const [formulaDrawerOpen, setFormulaDrawerOpen] = useState(false);
  const [storageModalOpen, setStorageModalOpen] = useState(false);
  const [streakModalOpen, setStreakModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingIsEditing, setOnboardingIsEditing] = useState(false);
  const [onboardingInitialSyllabus, setOnboardingInitialSyllabus] =
    useState<SyllabusId | null>(null);
  const [onboardingPreselectedFromLink, setOnboardingPreselectedFromLink] =
    useState(false);
  const [onboardingInitialFocus, setOnboardingInitialFocus] =
    useState<StudyFocusPreference>('mixed');
  const [storageDisabled, setStorageDisabled] = useState(false);
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [hasActiveMockSession, setHasActiveMockSession] = useState(false);
  const [pdfImportedSession, setPdfImportedSession] =
    useState<MockPaperSession | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [hydrated, setHydrated] = useState(false);
  const [calendarTick, setCalendarTick] = useState(0);

  const initialUrlModeRef = useRef<WorkspaceMode | null>(null);
  const lastCalendarKeyRef = useRef<string>('');

  const activeFilters = progress.activeFilters;
  const activeSyllabus: SyllabusId = VALID_SYLLABI.has(activeFilters.syllabus)
    ? activeFilters.syllabus
    : 'ib';
  const effectiveFilters = useMemo<QuestionFilterCriteria>(
    () =>
      activeFilters.syllabus === activeSyllabus
        ? activeFilters
        : {
            ...activeFilters,
            syllabus: activeSyllabus,
            level: 'all',
            topicId: 'all',
            subtopicId: 'all',
          },
    [activeFilters, activeSyllabus]
  );
  const syllabusSummary = manifest.syllabi[activeSyllabus];
  const topics = useMemo(
    () => syllabusSummary?.topics ?? [],
    [syllabusSummary]
  );

  // Hydrate localStorage progress, PECR storage opt-out state, theme, URL query state, onboarding, and full bank manifest
  useEffect(() => {
    let cancelled = false;

    const disabled = isLocalStorageDisabled();
    setStorageDisabled(disabled);

    if (typeof document !== 'undefined') {
      const isDark =
        !disabled && document.documentElement.classList.contains('dark');
      if (disabled) {
        document.documentElement.classList.remove('dark');
      }
      setTheme(isDark ? 'dark' : 'light');
    }

    lastCalendarKeyRef.current = toLocalCalendarDateKey();

    const storedProgress = loadProgressState();
    const urlState =
      typeof window !== 'undefined'
        ? parseUrlPracticeState(window.location.search)
        : parseUrlPracticeState('');

    const rawMergedFilters: QuestionFilterCriteria = {
      ...storedProgress.activeFilters,
      ...urlState.filterPatch,
    };
    const mergedFilters: QuestionFilterCriteria = VALID_SYLLABI.has(
      rawMergedFilters.syllabus
    )
      ? rawMergedFilters
      : {
          ...rawMergedFilters,
          syllabus: 'ib',
          level: 'all',
          topicId: 'all',
          subtopicId: 'all',
        };
    const mergedProgress: StudentProgressState = {
      ...storedProgress,
      activeFilters: mergedFilters,
    };

    setProgress(mergedProgress);
    if (urlState.mode) {
      initialUrlModeRef.current = urlState.mode;
      setWorkspaceMode(urlState.mode);
    }

    if (urlState.questionId) {
      setSelectedQuestionId(urlState.questionId);
    } else {
      const remembered =
        mergedProgress.lastQuestionIdBySyllabus[mergedFilters.syllabus];
      if (remembered) {
        setSelectedQuestionId(remembered);
      } else {
        setSelectedQuestionId(null);
      }
    }

    if (urlState.forceOpenOnboarding || shouldAutoOpenOnboarding(mergedProgress)) {
      const linkFocus: StudyFocusPreference =
        urlState.mode === 'mock'
          ? 'mock'
          : urlState.explicitFormat === 'mcq'
            ? 'mcq'
            : urlState.explicitFormat === 'structured'
              ? 'structured'
              : mergedProgress.profile.studyFocus ?? 'mixed';

      setOnboardingIsEditing(
        Boolean(urlState.forceOpenOnboarding && mergedProgress.profile.onboardingCompleted)
      );
      setOnboardingInitialSyllabus(
        urlState.explicitSyllabus && VALID_SYLLABI.has(urlState.explicitSyllabus)
          ? urlState.explicitSyllabus
          : urlState.forceOpenOnboarding
            ? mergedFilters.syllabus
            : null
      );
      setOnboardingPreselectedFromLink(
        Boolean(
          urlState.explicitSyllabus && VALID_SYLLABI.has(urlState.explicitSyllabus)
        )
      );
      setOnboardingInitialFocus(linkFocus);
      setOnboardingOpen(true);
    }

    void loadBankManifest().then((fullManifest) => {
      if (cancelled) return;
      setManifest(fullManifest);
      setHydrated(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Keep local calendar day up to date across midnight / focus changes
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const syncLocalDay = () => {
      const nowKey = toLocalCalendarDateKey();
      if (nowKey !== lastCalendarKeyRef.current) {
        lastCalendarKeyRef.current = nowKey;
        setCalendarTick((t) => t + 1);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLocalDay();
      }
    };

    window.addEventListener('focus', syncLocalDay);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(syncLocalDay, 60_000);

    return () => {
      window.removeEventListener('focus', syncLocalDay);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, []);

  const filteredRows = useMemo(
    () => filterIndexRows(manifest.items, effectiveFilters, progress),
    [manifest.items, effectiveFilters, progress]
  );

  const effectiveQuestionIndex = useMemo(() => {
    if (filteredRows.length === 0) {
      return -1;
    }
    if (selectedQuestionId) {
      const foundIdx = filteredRows.findIndex(
        (row) => row.id === selectedQuestionId
      );
      if (foundIdx >= 0) {
        return foundIdx;
      }
    }
    const rememberedId = progress.lastQuestionIdBySyllabus[activeSyllabus];
    if (rememberedId) {
      const rememberedIdx = filteredRows.findIndex(
        (row) => row.id === rememberedId
      );
      if (rememberedIdx >= 0) {
        return rememberedIdx;
      }
    }
    return 0;
  }, [
    filteredRows,
    selectedQuestionId,
    progress.lastQuestionIdBySyllabus,
    activeSyllabus,
  ]);

  const effectiveRow =
    effectiveQuestionIndex >= 0 ? filteredRows[effectiveQuestionIndex] : null;
  const effectiveQuestionId = effectiveRow?.id ?? null;

  // Load active question item + prefetch next question's domain chunk
  useEffect(() => {
    let cancelled = false;

    if (!effectiveQuestionId) {
      return;
    }

    const immediateFallback = getFallbackQuestionById(effectiveQuestionId);
    if (immediateFallback && loadedItem?.id !== effectiveQuestionId) {
      setLoadedItem(immediateFallback);
    }

    if (loadedItem?.id !== effectiveQuestionId) {
      setLoadingQuestion(true);
    }

    void loadQuestionById(effectiveQuestionId, manifest).then((resolved) => {
      if (cancelled) return;
      if (resolved) {
        setLoadedItem(resolved);
      }
      setLoadingQuestion(false);
    });

    if (filteredRows.length > 1 && effectiveQuestionIndex >= 0) {
      const nextRow =
        filteredRows[(effectiveQuestionIndex + 1) % filteredRows.length];
      if (nextRow) {
        void prefetchChunk(nextRow.chunkKey);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [
    effectiveQuestionId,
    effectiveQuestionIndex,
    filteredRows,
    loadedItem?.id,
    manifest,
  ]);

  // Sync URL query params cleanly via window.history.replaceState
  useEffect(() => {
    if (
      !hydrated ||
      typeof window === 'undefined' ||
      (onboardingOpen && !onboardingIsEditing)
    ) {
      return;
    }

    const params = new URLSearchParams();
    params.set('syllabus', activeSyllabus);

    if (workspaceMode === 'mock') {
      params.set('mode', 'mock');
    } else if (workspaceMode === 'pdf') {
      params.set('mode', 'pdf');
    }
    if (activeFilters.level && activeFilters.level !== 'all') {
      params.set('level', activeFilters.level);
    }
    if (activeFilters.topicId && activeFilters.topicId !== 'all') {
      params.set('topic', activeFilters.topicId);
    }
    if (activeFilters.subtopicId && activeFilters.subtopicId !== 'all') {
      params.set('subtopic', activeFilters.subtopicId);
    }
    if (activeFilters.format && activeFilters.format !== 'all') {
      params.set('format', activeFilters.format);
    }
    if (activeFilters.difficulty && activeFilters.difficulty !== 'all') {
      params.set('difficulty', activeFilters.difficulty);
    }
    if (activeFilters.status && activeFilters.status !== 'all') {
      params.set('status', activeFilters.status);
    }
    if (workspaceMode === 'practice' && effectiveQuestionId) {
      params.set('q', effectiveQuestionId);
    }

    const query = params.toString();
    const nextUrl = query
      ? `${window.location.pathname}?${query}${window.location.hash}`
      : `${window.location.pathname}${window.location.hash}`;

    try {
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignore replaceState restrictions in sandboxed environments
    }
  }, [
    hydrated,
    onboardingOpen,
    onboardingIsEditing,
    activeSyllabus,
    activeFilters,
    workspaceMode,
    effectiveQuestionId,
  ]);

  const commitProgress = useCallback(
    (updater: (prev: StudentProgressState) => StudentProgressState) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveProgressState(next);
        return next;
      });
    },
    []
  );

  // Remember current question per syllabus once hydrated and outside initial onboarding
  const lastSavedQuestionRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !hydrated ||
      !effectiveQuestionId ||
      workspaceMode !== 'practice' ||
      (onboardingOpen && !onboardingIsEditing)
    ) {
      return;
    }
    const key = `${activeSyllabus}:${effectiveQuestionId}`;
    if (lastSavedQuestionRef.current === key) {
      return;
    }
    lastSavedQuestionRef.current = key;
    commitProgress((prev) =>
      setLastQuestionForSyllabus(prev, activeSyllabus, effectiveQuestionId)
    );
  }, [
    hydrated,
    onboardingOpen,
    onboardingIsEditing,
    activeSyllabus,
    effectiveQuestionId,
    workspaceMode,
    commitProgress,
  ]);

  const topicMastery = useMemo(
    () =>
      computeTopicMasteryStats(
        activeSyllabus,
        manifest.items,
        progress,
        topics
      ),
    [activeSyllabus, manifest.items, progress, topics]
  );

  const overallMastery = useMemo(
    () =>
      computeOverallSyllabusMastery(activeSyllabus, manifest.items, progress),
    [activeSyllabus, manifest.items, progress]
  );

  const streakStatus = useMemo(() => {
    void calendarTick;
    return resolveDailyStreakStatus(
      progress.streak,
      progress.attempts,
      progress.profile.dailyGoalQuestions,
      new Date(),
      'local'
    );
  }, [
    progress.streak,
    progress.attempts,
    progress.profile.dailyGoalQuestions,
    calendarTick,
  ]);

  const graduationCountdown = useMemo(() => {
    void calendarTick;
    if (progress.profile.graduationDatePreference === 'prefer-not-to-say') {
      return null;
    }
    return computeGraduationCountdown(
      progress.profile.graduationDate,
      new Date(),
      'local'
    );
  }, [
    progress.profile.graduationDate,
    progress.profile.graduationDatePreference,
    calendarTick,
  ]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      saveThemePreference(next);
      return next;
    });
  }, []);

  const handleToggleStorageDisabled = useCallback((nextDisabled: boolean) => {
    setLocalStorageDisabled(nextDisabled);
    setStorageDisabled(nextDisabled);
    if (nextDisabled) {
      setProgress((prev) => {
        const fresh = createDefaultProgressState();
        return {
          ...fresh,
          activeFilters: prev.activeFilters,
          profile: {
            ...fresh.profile,
            onboardingCompleted: prev.profile.onboardingCompleted,
          },
        };
      });
    } else {
      setProgress((prev) => {
        saveProgressState(prev);
        return prev;
      });
      saveThemePreference(theme);
    }
  }, [theme]);

  const handleClearAllSavedData = useCallback(() => {
    clearAllSixthPhysicsStorage();
    setProgress((prev) => {
      const fresh = createDefaultProgressState();
      return {
        ...fresh,
        activeFilters: prev.activeFilters,
        profile: {
          ...fresh.profile,
          onboardingCompleted: prev.profile.onboardingCompleted,
        },
      };
    });
  }, []);

  const handleSelectSyllabus = useCallback(
    (nextSyllabus: SyllabusId) => {
      if (
        nextSyllabus === activeSyllabus &&
        progress.activeFilters.syllabus === nextSyllabus
      ) {
        return;
      }
      const remembered = progress.lastQuestionIdBySyllabus[nextSyllabus] ?? null;
      setSelectedQuestionId(remembered);
      commitProgress((prev) =>
        updateActiveFilters(prev, {
          syllabus: nextSyllabus,
          level: 'all',
          topicId: 'all',
          subtopicId: 'all',
          searchQuery: '',
        })
      );
    },
    [
      activeSyllabus,
      progress.activeFilters.syllabus,
      progress.lastQuestionIdBySyllabus,
      commitProgress,
    ]
  );

  const handlePreviewOnboardingSyllabus = useCallback(
    (nextSyllabus: SyllabusId, nextLevel: string) => {
      setProgress((prev) => {
        const syllabusChanged = prev.activeFilters.syllabus !== nextSyllabus;
        return updateActiveFilters(prev, {
          syllabus: nextSyllabus,
          level: nextLevel,
          ...(syllabusChanged
            ? {
                topicId: 'all',
                subtopicId: 'all',
                searchQuery: '',
              }
            : {}),
        });
      });
    },
    []
  );

  const handleOnboardingComplete = useCallback(
    (result: OnboardingCompletionInput) => {
      const targetRemembered =
        progress.lastQuestionIdBySyllabus[result.syllabus] ?? null;
      const syllabusChanged = activeSyllabus !== result.syllabus;
      if (syllabusChanged) {
        setSelectedQuestionId(targetRemembered);
      }

      const { nextProgress, targetWorkspaceMode } = applyOnboardingResult(
        progress,
        result
      );
      setProgress(nextProgress);
      saveProgressState(nextProgress);

      if (
        !onboardingIsEditing &&
        initialUrlModeRef.current === 'pdf' &&
        result.studyFocus === 'mixed'
      ) {
        setWorkspaceMode('pdf');
      } else if (onboardingIsEditing && workspaceMode === 'pdf' && result.studyFocus === 'mixed') {
        setWorkspaceMode('pdf');
      } else {
        setWorkspaceMode(targetWorkspaceMode);
      }

      setOnboardingOpen(false);
      setOnboardingIsEditing(false);
    },
    [progress, activeSyllabus, onboardingIsEditing, workspaceMode]
  );

  const handleOnboardingSkipOrClose = useCallback(() => {
    if (onboardingIsEditing) {
      setOnboardingOpen(false);
      setOnboardingIsEditing(false);
      return;
    }

    commitProgress((prev) =>
      updateStudentProfile(prev, {
        onboardingCompleted: true,
        onboardingCompletedAt: new Date().toISOString(),
        preferredSyllabus: prev.activeFilters.syllabus,
        preferredLevel: prev.activeFilters.level ?? 'all',
        graduationDate: prev.profile.graduationDate ?? null,
        graduationDatePreference:
          prev.profile.graduationDatePreference ?? 'prefer-not-to-say',
      })
    );
    setOnboardingOpen(false);
    setOnboardingIsEditing(false);
  }, [onboardingIsEditing, commitProgress]);

  const handleOpenEditPreferences = useCallback(() => {
    setStreakModalOpen(false);
    setOnboardingIsEditing(true);
    setOnboardingInitialSyllabus(activeSyllabus);
    setOnboardingPreselectedFromLink(false);
    setOnboardingInitialFocus(
      progress.profile.studyFocus ??
        (workspaceMode === 'mock'
          ? 'mock'
          : activeFilters.format === 'mcq'
            ? 'mcq'
            : activeFilters.format === 'structured'
              ? 'structured'
              : 'mixed')
    );
    setOnboardingOpen(true);
  }, [activeSyllabus, activeFilters.format, progress.profile.studyFocus, workspaceMode]);

  const handleSelectLevel = useCallback(
    (nextLevel: string) => {
      commitProgress((prev) => {
        const shouldResetHlSubtopic =
          activeSyllabus === 'ib' &&
          nextLevel.toUpperCase() === 'SL' &&
          Boolean(
            prev.activeFilters.subtopicId &&
              IB_HL_ONLY_SUBTOPIC_IDS.includes(prev.activeFilters.subtopicId)
          );
        return updateActiveFilters(prev, {
          syllabus: activeSyllabus,
          level: nextLevel,
          ...(shouldResetHlSubtopic ? { subtopicId: 'all' } : {}),
        });
      });
    },
    [activeSyllabus, commitProgress]
  );

  const handleChangeFilters = useCallback(
    (nextFilters: QuestionFilterCriteria) => {
      commitProgress((prev) => updateActiveFilters(prev, nextFilters));
    },
    [commitProgress]
  );

  const handleSearchChange = useCallback(
    (query: string) => {
      commitProgress((prev) =>
        updateActiveFilters(prev, {
          searchQuery: query,
        })
      );
    },
    [commitProgress]
  );

  const handleNavigateOffset = useCallback(
    (delta: number) => {
      if (filteredRows.length === 0) return;
      const baseIndex = effectiveQuestionIndex >= 0 ? effectiveQuestionIndex : 0;
      const nextIndex =
        (baseIndex + delta + filteredRows.length) % filteredRows.length;
      const targetRow = filteredRows[nextIndex];
      if (targetRow) {
        setSelectedQuestionId(targetRow.id);
        if (typeof window !== 'undefined' && window.scrollY > 120) {
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    },
    [filteredRows, effectiveQuestionIndex]
  );

  const handlePreviousQuestion = useCallback(() => {
    handleNavigateOffset(-1);
  }, [handleNavigateOffset]);

  const handleNextQuestion = useCallback(() => {
    handleNavigateOffset(1);
  }, [handleNavigateOffset]);

  const handleRandomUnseen = useCallback(() => {
    if (filteredRows.length === 0) return;

    const unseenCandidates = filteredRows.filter(
      (row) => row.id !== effectiveQuestionId && !progress.attempts[row.id]
    );
    const pool =
      unseenCandidates.length > 0
        ? unseenCandidates
        : filteredRows.filter((row) => row.id !== effectiveQuestionId);

    if (pool.length === 0) {
      return;
    }

    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      setSelectedQuestionId(picked.id);
      if (typeof window !== 'undefined' && window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  }, [filteredRows, effectiveQuestionId, progress.attempts]);

  const handleToggleBookmark = useCallback(
    (questionId: string) => {
      commitProgress((prev) => toggleBookmark(prev, questionId));
    },
    [commitProgress]
  );

  const handleRecordAttempt = useCallback(
    (attempt: QuestionAttemptInput) => {
      commitProgress((prev) =>
        recordQuestionAttempt(prev, attempt, new Date(), 'local')
      );
    },
    [commitProgress]
  );

  const handleCompleteMock = useCallback(
    (attempts: QuestionAttemptInput[]) => {
      commitProgress((prev) =>
        recordCompletedMock(prev, attempts, new Date(), 'local')
      );
    },
    [commitProgress]
  );

  const handlePracticeWeakTopics = useCallback(
    (weakTopicIds: string[], targetSyllabus: SyllabusId) => {
      const primaryWeakTopic = weakTopicIds[0] ?? 'all';
      setSelectedQuestionId(null);
      commitProgress((prev) =>
        updateActiveFilters(prev, {
          syllabus: targetSyllabus,
          level: 'all',
          topicId: primaryWeakTopic,
          subtopicId: 'all',
          format: 'all',
          difficulty: 'all',
          status: 'all',
          searchQuery: '',
        })
      );
      setWorkspaceMode('practice');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [commitProgress]
  );

  const handleClearAllFilters = useCallback(() => {
    commitProgress((prev) =>
      updateActiveFilters(prev, {
        syllabus: activeSyllabus,
        level: 'all',
        topicId: 'all',
        subtopicId: 'all',
        format: 'all',
        difficulty: 'all',
        status: 'all',
        searchQuery: '',
      })
    );
  }, [activeSyllabus, commitProgress]);

  const handleOpenPdfStudio = useCallback((session?: MockPaperSession) => {
    if (session) {
      setPdfImportedSession(session);
    } else {
      setPdfImportedSession(null);
    }
    setWorkspaceMode('pdf');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const activeItemForCard =
    loadedItem &&
    (!effectiveQuestionId || loadedItem.id === effectiveQuestionId)
      ? loadedItem
      : loadedItem;

  const isBookmarked = Boolean(
    activeItemForCard && progress.bookmarkedIds.includes(activeItemForCard.id)
  );
  const existingAttempt = activeItemForCard
    ? (progress.attempts[activeItemForCard.id] ?? null)
    : null;

  const attemptedInSet = useMemo(
    () => filteredRows.reduce((sum, row) => sum + (progress.attempts[row.id] ? 1 : 0), 0),
    [filteredRows, progress.attempts]
  );
  const setProgressPct =
    filteredRows.length > 0
      ? Math.min(100, Math.round((attemptedInSet / filteredRows.length) * 100))
      : 0;
  const canNavigate = filteredRows.length > 1;

  const levelSyncedTotalCount =
    activeFilters.level &&
    activeFilters.level !== 'all' &&
    typeof syllabusSummary?.countsByLevel?.[activeFilters.level] === 'number'
      ? syllabusSummary.countsByLevel[activeFilters.level]
      : syllabusSummary?.questionCount;

  return (
    <div className="sp-app-shell min-h-screen bg-[var(--sp-bg)] text-[var(--sp-ink)]">
      <TopNav
        activeSyllabus={activeSyllabus}
        activeLevel={activeFilters.level ?? 'all'}
        workspaceMode={workspaceMode}
        totalBankItems={manifest.totalItems}
        overallMastery={overallMastery}
        streakDays={streakStatus.effectiveCurrentDays}
        practicedToday={streakStatus.practicedToday}
        todayQuestionsCount={streakStatus.todayQuestionsCount}
        dailyGoalQuestions={streakStatus.dailyGoalQuestions}
        hasActiveMockSession={hasActiveMockSession}
        theme={theme}
        onSelectSyllabus={handleSelectSyllabus}
        onSelectLevel={handleSelectLevel}
        onSelectWorkspaceMode={setWorkspaceMode}
        onOpenFormulaDrawer={() => setFormulaDrawerOpen(true)}
        onOpenStreakModal={() => setStreakModalOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

      <main
        id="main-content"
        className="mx-auto max-w-[1400px] px-3 py-3.5 sm:px-5 sm:py-5"
      >
        {hydrated && !onboardingOpen && !hasActiveMockSession && (
          <div
            data-testid="personalized-study-strip"
            className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-3.5 py-2 shadow-[0_2px_0_var(--sp-lip)]"
          >
            <button
              type="button"
              data-testid="study-plan-strip-button"
              onClick={() => setStreakModalOpen(true)}
              className="flex min-w-0 flex-wrap items-center gap-2 text-left cursor-pointer"
            >
              <span
                className={cn(
                  'sp-chip tabular-nums',
                  streakStatus.dailyGoalMet
                    ? 'sp-chip--success'
                    : streakStatus.practicedToday || streakStatus.isAtRisk
                      ? 'sp-chip--warn'
                      : 'sp-chip--accent'
                )}
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                {streakStatus.effectiveCurrentDays > 0
                  ? `${streakStatus.effectiveCurrentDays}-day streak`
                  : 'Start streak'}
              </span>

              <span className="text-[13px] font-bold tabular-nums text-[var(--sp-ink)]">
                {streakStatus.todayQuestionsCount}/
                {streakStatus.dailyGoalQuestions} today
              </span>

              {graduationCountdown && (
                <span
                  data-testid="study-strip-countdown"
                  className="sp-chip text-[12px] tabular-nums"
                >
                  <Calendar
                    className="h-3 w-3 text-[var(--sp-accent)]"
                    aria-hidden="true"
                  />
                  {graduationCountdown.formattedDate} ·{' '}
                  {graduationCountdown.badgeText}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="open-onboarding-button"
              onClick={handleOpenEditPreferences}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1 text-[12.5px] font-bold text-[var(--sp-muted)] transition-colors hover:bg-[var(--sp-surface-subtle)] hover:text-[var(--sp-ink)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Personalise</span>
            </button>
          </div>
        )}
        {workspaceMode === 'pdf' ? (
          <PdfPaperStudio
            manifest={manifest}
            activeSyllabus={activeSyllabus}
            activeLevel={activeFilters.level}
            topics={topics}
            importedMockSession={pdfImportedSession}
            onClearImportedSession={() => setPdfImportedSession(null)}
          />
        ) : workspaceMode === 'mock' ? (
          <MockExamView
            manifest={manifest}
            activeSyllabus={activeSyllabus}
            activeLevel={activeFilters.level}
            topics={topics}
            bookmarkedIds={progress.bookmarkedIds}
            onToggleBookmark={handleToggleBookmark}
            onCompleteMock={handleCompleteMock}
            onRecordQuestionAttempt={handleRecordAttempt}
            onPracticeWeakTopics={handlePracticeWeakTopics}
            onSessionActiveChange={setHasActiveMockSession}
            onOpenPdfStudio={handleOpenPdfStudio}
          />
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-start lg:gap-6">
            <TopicRail
              activeSyllabus={activeSyllabus}
              topics={topics}
              filters={activeFilters}
              onChangeFilters={handleChangeFilters}
              topicMastery={topicMastery}
              totalQuestionCount={levelSyncedTotalCount}
              filteredQuestionCount={filteredRows.length}
              selectedTopicId={activeFilters.topicId}
              selectedSubtopicId={activeFilters.subtopicId}
              mobileOpen={mobileRailOpen}
              onMobileOpenChange={setMobileRailOpen}
            />

            <div className="min-w-0 flex-1 space-y-3.5">
              {/* Session desk: where am I, how far through, where next */}
              <div className="sp-card flex flex-col gap-3 px-3.5 py-2.5 sm:px-4 md:flex-row md:items-center md:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    data-testid="practice-question-counter"
                    className="shrink-0 text-[15px] font-extrabold tabular-nums text-[var(--sp-ink)]"
                  >
                    {filteredRows.length > 0 ? (
                      <>
                        Question {(effectiveQuestionIndex + 1).toLocaleString()}
                        <span className="font-semibold text-[var(--sp-muted)]">
                          {' '}
                          of {filteredRows.length.toLocaleString()}
                        </span>
                      </>
                    ) : (
                      'No matches'
                    )}
                  </span>

                  <div
                    role="progressbar"
                    aria-label="Questions attempted in this set"
                    aria-valuemin={0}
                    aria-valuemax={filteredRows.length}
                    aria-valuenow={attemptedInSet}
                    title={`${attemptedInSet.toLocaleString()} of ${filteredRows.length.toLocaleString()} attempted`}
                    className="sp-progress min-w-[60px] flex-1"
                  >
                    <div
                      className="sp-progress-fill"
                      style={{
                        width: `${Math.max(setProgressPct, attemptedInSet > 0 ? 4 : 0)}%`,
                      }}
                    />
                  </div>

                  <span className="hidden shrink-0 text-[12.5px] font-bold tabular-nums text-[var(--sp-muted)] sm:inline">
                    {attemptedInSet.toLocaleString()} done
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canNavigate}
                    onClick={handlePreviousQuestion}
                    aria-label="Previous question"
                    className={cn(
                      'sp-key sp-key--sm inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      canNavigate ? 'sp-key--neutral' : 'sp-key--idle'
                    )}
                  >
                    <ChevronRight
                      className="h-5 w-5 rotate-180"
                      strokeWidth={2.75}
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    disabled={!canNavigate}
                    onClick={handleRandomUnseen}
                    className={cn(
                      'sp-key sp-key--sm inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13.5px] font-bold',
                      canNavigate ? 'sp-key--neutral' : 'sp-key--idle'
                    )}
                  >
                    <RefreshCw
                      className="h-4 w-4 text-[var(--sp-accent)]"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">Random</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canNavigate}
                    onClick={handleNextQuestion}
                    aria-label="Next question"
                    className={cn(
                      'sp-key sp-key--sm inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      canNavigate ? 'sp-key--neutral' : 'sp-key--idle'
                    )}
                  >
                    <ChevronRight
                      className="h-5 w-5"
                      strokeWidth={2.75}
                      aria-hidden="true"
                    />
                  </button>

                  <div className="relative min-w-0 flex-1 md:w-44 md:flex-initial xl:w-56">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--sp-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={activeFilters.searchQuery ?? ''}
                      onChange={(event) =>
                        handleSearchChange(event.target.value)
                      }
                      placeholder="Search concepts"
                      aria-label="Filter questions by concept or ID"
                      className="h-10 w-full rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] pr-8 pl-9 text-[13.5px] font-medium text-[var(--sp-ink)] transition-colors placeholder:text-[var(--sp-muted)] focus:border-[var(--sp-accent)] focus:bg-[var(--sp-surface)] focus:outline-none"
                    />
                    {activeFilters.searchQuery && (
                      <button
                        type="button"
                        onClick={() => handleSearchChange('')}
                        aria-label="Clear concept filter"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-md p-0.5 text-[var(--sp-muted)] hover:text-[var(--sp-ink)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Main practice question card or empty-filter direction */}
              {filteredRows.length === 0 ? (
                <div className="sp-card px-6 py-10 text-center">
                  <span
                    aria-hidden="true"
                    className="mx-auto mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--sp-accent-tint)] text-[var(--sp-accent)] shadow-[0_3px_0_var(--sp-border)]"
                  >
                    <Search className="h-6 w-6" strokeWidth={2.5} />
                  </span>
                  <h2 className="text-[18px] font-extrabold text-[var(--sp-ink)]">
                    {activeFilters.status === 'saved'
                      ? 'No saved questions in this view yet'
                      : activeFilters.status === 'needs-review'
                        ? 'Nothing needs review in this filter'
                        : activeFilters.status === 'unseen'
                          ? "You've tried every question in this filter"
                          : 'No questions match these filters'}
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-[46ch] text-[14.5px] text-[var(--sp-muted)]">
                    {activeFilters.status === 'saved'
                      ? 'Tap Save on any question to keep it here for revision.'
                      : activeFilters.status === 'needs-review'
                        ? 'Missed multiple-choice questions and written answers below 70% show up here automatically.'
                        : 'Broaden the topic, difficulty or status filters to keep practising.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="sp-key sp-key--primary mt-5 inline-flex h-11 items-center justify-center rounded-2xl px-6 text-[15px] font-extrabold"
                  >
                    Show all {syllabusSummary?.shortLabel ?? 'syllabus'}{' '}
                    questions
                  </button>
                </div>
              ) : activeItemForCard ? (
                <div
                  className={cn(
                    'transition-opacity duration-150',
                    loadingQuestion &&
                      activeItemForCard.id !== effectiveQuestionId &&
                      'opacity-65'
                  )}
                >
                  <QuestionCard
                    item={activeItemForCard}
                    mode="practice"
                    activeSyllabus={activeSyllabus}
                    topics={topics}
                    isBookmarked={isBookmarked}
                    onToggleBookmark={handleToggleBookmark}
                    existingAttempt={existingAttempt}
                    onRecordAttempt={handleRecordAttempt}
                    onNextQuestion={canNavigate ? handleNextQuestion : undefined}
                    onPreviousQuestion={
                      canNavigate ? handlePreviousQuestion : undefined
                    }
                    enableKeyboardShortcuts={
                      !formulaDrawerOpen &&
                      !storageModalOpen &&
                      !mobileRailOpen &&
                      !onboardingOpen &&
                      !streakModalOpen
                    }
                  />
                </div>
              ) : (
                <div className="sp-card flex min-h-[300px] items-center justify-center p-8 text-[14.5px] font-semibold text-[var(--sp-muted)]">
                  <Loader2
                    className="mr-2 h-5 w-5 animate-spin text-[var(--sp-accent)]"
                    aria-hidden="true"
                  />
                  Loading question...
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <OnboardingModal
        open={onboardingOpen}
        isEditing={onboardingIsEditing}
        initialSyllabus={onboardingInitialSyllabus}
        preselectedFromLink={onboardingPreselectedFromLink}
        initialLevel={activeFilters.level ?? 'all'}
        initialGraduationDate={progress.profile.graduationDate}
        initialGraduationPreference={progress.profile.graduationDatePreference}
        initialDailyGoal={progress.profile.dailyGoalQuestions}
        initialStudyFocus={onboardingInitialFocus}
        manifestSyllabi={manifest.syllabi}
        storageDisabled={storageDisabled}
        onPreviewSyllabus={
          onboardingIsEditing ? undefined : handlePreviewOnboardingSyllabus
        }
        onComplete={handleOnboardingComplete}
        onSkipOrClose={handleOnboardingSkipOrClose}
      />

      <StreakModal
        open={streakModalOpen}
        onClose={() => setStreakModalOpen(false)}
        onEditPreferences={handleOpenEditPreferences}
        activeSyllabus={activeSyllabus}
        activeLevel={activeFilters.level ?? 'all'}
        streakStatus={streakStatus}
        profile={progress.profile}
        overallMastery={overallMastery}
        completedMockCount={progress.completedMockCount}
        storageDisabled={storageDisabled}
      />

      <FormulaDrawer
        open={formulaDrawerOpen}
        onClose={() => setFormulaDrawerOpen(false)}
        activeSyllabus={activeSyllabus}
        activeLevel={activeFilters.level}
      />

      <LocalStorageSettingsModal
        open={storageModalOpen}
        onClose={() => setStorageModalOpen(false)}
        storageDisabled={storageDisabled}
        onToggleStorageDisabled={handleToggleStorageDisabled}
        onClearAllSavedData={handleClearAllSavedData}
      />

      <footer className="mt-10 border-t border-[var(--sp-border)] bg-[var(--sp-surface)]/70 print:hidden">
        <div className="mx-auto max-w-[1400px] space-y-3 px-4 py-4 text-[12.5px] text-[var(--sp-muted)] sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <nav
              aria-label="Syllabus topic guides"
              className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
            >
              <span className="font-bold text-[var(--sp-ink)]">
                Syllabus guides:
              </span>
              {SYLLABUS_SEO_LIST.map((item) => (
                <Link
                  key={item.syllabus}
                  href={item.path}
                  className="font-semibold transition-colors hover:text-[var(--sp-accent)]"
                >
                  {item.navLabel}
                </Link>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <Link
                href={SIXTHPHYSICS_LEGAL_PATH}
                className="font-semibold transition-colors hover:text-[var(--sp-accent)]"
              >
                Legal &amp; Privacy
              </Link>
              <Link
                href={`${SIXTHPHYSICS_LEGAL_PATH}#copyright-takedown`}
                className="font-semibold transition-colors hover:text-[var(--sp-accent)]"
              >
                Copyright &amp; Takedown
              </Link>
              <button
                type="button"
                data-testid="footer-storage-settings-button"
                onClick={() => setStorageModalOpen(true)}
                className="cursor-pointer font-semibold transition-colors hover:text-[var(--sp-accent)]"
              >
                Local Storage Settings{storageDisabled ? ' (Off)' : ''}
              </button>
              <a
                href={`mailto:${SIXTHPHYSICS_LEGAL_EMAIL}`}
                className="font-semibold transition-colors hover:text-[var(--sp-ink)]"
              >
                {SIXTHPHYSICS_LEGAL_EMAIL}
              </a>
              <a
                href="/llms.txt"
                className="font-semibold transition-colors hover:text-[var(--sp-accent)]"
              >
                Agent API
              </a>
              <a
                href={SIXTHPHYSICS_EXTERNAL_LINKS.githubRepo}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold transition-colors hover:text-[var(--sp-ink)]"
              >
                GitHub
              </a>
              <a
                href={SIXTHPHYSICS_EXTERNAL_LINKS.huggingFaceGguf}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold transition-colors hover:text-[var(--sp-ink)]"
              >
                Qwen3.5-9B GGUF
              </a>
              <a
                href={SIXTHPHYSICS_EXTERNAL_LINKS.huggingFaceDataset}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold transition-colors hover:text-[var(--sp-ink)]"
              >
                Dataset
              </a>
              <a
                href={SIXTHPHYSICS_LICENSE_URLS.repoLicense}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold transition-colors hover:text-[var(--sp-ink)]"
              >
                License
              </a>
            </div>
          </div>
          <div className="space-y-1 border-t border-[var(--sp-border)]/70 pt-3 text-[11.5px] leading-relaxed text-[var(--sp-muted)]">
            <p>{SIXTHPHYSICS_LICENSE_NOTICE}</p>
            <p>{SIXTHPHYSICS_INDEPENDENCE_DISCLAIMER}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
