'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  GraduationCap,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  DAILY_GOAL_PRESETS,
  STUDY_FOCUS_OPTIONS,
  SYLLABUS_ONBOARDING_CARDS,
  computeGraduationCountdown,
  getUpcomingExamSessionPresets,
  normalizeGraduationDateInput,
  parseLevelQueryParam,
  type OnboardingCompletionInput,
} from '@/lib/sixthphysics-web/onboarding';
import { DEFAULT_DAILY_GOAL_QUESTIONS } from '@/lib/sixthphysics-web/progress-store';
import type {
  OnboardingGraduationPreference,
  PublicBankManifest,
  StudyFocusPreference,
  SyllabusId,
} from '@/lib/sixthphysics-web/types';
import { cn } from '@/lib/utils';

export interface OnboardingModalProps {
  open: boolean;
  isEditing?: boolean;
  initialSyllabus?: SyllabusId | null;
  preselectedFromLink?: boolean;
  initialLevel?: string;
  initialGraduationDate?: string | null;
  initialGraduationPreference?: OnboardingGraduationPreference | null;
  initialDailyGoal?: number;
  initialStudyFocus?: StudyFocusPreference;
  manifestSyllabi?: PublicBankManifest['syllabi'];
  storageDisabled?: boolean;
  onPreviewSyllabus?: (syllabus: SyllabusId, level: string) => void;
  onComplete: (result: OnboardingCompletionInput) => void;
  onSkipOrClose: () => void;
}

type OnboardingStep = 1 | 2 | 3;

export function OnboardingModal({
  open,
  isEditing = false,
  initialSyllabus = null,
  preselectedFromLink = false,
  initialLevel = 'all',
  initialGraduationDate = null,
  initialGraduationPreference = null,
  initialDailyGoal = DEFAULT_DAILY_GOAL_QUESTIONS,
  initialStudyFocus = 'mixed',
  manifestSyllabi,
  storageDisabled = false,
  onPreviewSyllabus,
  onComplete,
  onSkipOrClose,
}: OnboardingModalProps) {
  const [step, setStep] = useState<OnboardingStep>(1);
  const [selectedSyllabus, setSelectedSyllabus] = useState<SyllabusId | null>(
    initialSyllabus
  );
  const [selectedLevel, setSelectedLevel] = useState<string>(
    initialSyllabus ? parseLevelQueryParam(initialSyllabus, initialLevel) : 'all'
  );
  const [graduationDate, setGraduationDate] = useState<string>(
    normalizeGraduationDateInput(initialGraduationDate) ?? ''
  );
  const [graduationPref, setGraduationPref] =
    useState<OnboardingGraduationPreference | null>(initialGraduationPreference);
  const [dailyGoal, setDailyGoal] = useState<number>(
    initialDailyGoal || DEFAULT_DAILY_GOAL_QUESTIONS
  );
  const [studyFocus, setStudyFocus] =
    useState<StudyFocusPreference>(initialStudyFocus);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setStep(1);
      setSelectedSyllabus(initialSyllabus ?? null);
      setSelectedLevel(
        initialSyllabus
          ? parseLevelQueryParam(initialSyllabus, initialLevel)
          : 'all'
      );
      setGraduationDate(
        normalizeGraduationDateInput(initialGraduationDate) ?? ''
      );
      setGraduationPref(initialGraduationPreference ?? null);
      setDailyGoal(initialDailyGoal || DEFAULT_DAILY_GOAL_QUESTIONS);
      setStudyFocus(initialStudyFocus ?? 'mixed');
    }
    wasOpenRef.current = open;
  }, [
    open,
    initialSyllabus,
    initialLevel,
    initialGraduationDate,
    initialGraduationPreference,
    initialDailyGoal,
    initialStudyFocus,
  ]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkipOrClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onSkipOrClose]);

  const effectiveSyllabusForDates: SyllabusId = selectedSyllabus ?? 'ib';

  const examPresets = useMemo(
    () =>
      getUpcomingExamSessionPresets(
        effectiveSyllabusForDates,
        new Date(),
        'local'
      ),
    [effectiveSyllabusForDates]
  );

  const normalizedDraftGradDate = normalizeGraduationDateInput(graduationDate);
  const datePreview = useMemo(
    () =>
      normalizedDraftGradDate
        ? computeGraduationCountdown(normalizedDraftGradDate, new Date(), 'local')
        : null,
    [normalizedDraftGradDate]
  );

  if (!open) {
    return null;
  }

  const handlePickSyllabus = (syllabusId: SyllabusId) => {
    const nextLevel =
      syllabusId === selectedSyllabus
        ? selectedLevel
        : syllabusId === initialSyllabus
          ? parseLevelQueryParam(syllabusId, initialLevel)
          : 'all';
    setSelectedSyllabus(syllabusId);
    setSelectedLevel(nextLevel);
    onPreviewSyllabus?.(syllabusId, nextLevel);
  };

  const handlePickLevel = (syllabusId: SyllabusId, levelValue: string) => {
    const normalized = parseLevelQueryParam(syllabusId, levelValue);
    setSelectedSyllabus(syllabusId);
    setSelectedLevel(normalized);
    onPreviewSyllabus?.(syllabusId, normalized);
  };

  const handleStep2PreferNotToSay = () => {
    setGraduationDate('');
    setGraduationPref('prefer-not-to-say');
    setStep(3);
  };

  const handleStep2Continue = () => {
    if (normalizedDraftGradDate) {
      setGraduationPref('date');
      setStep(3);
      return;
    }
    setGraduationDate('');
    setGraduationPref('prefer-not-to-say');
    setStep(3);
  };

  const handleFinish = (useDefaultRhythm = false) => {
    const finalSyllabus: SyllabusId = selectedSyllabus ?? initialSyllabus ?? 'ib';
    const finalGradPref: OnboardingGraduationPreference =
      graduationPref === 'date' && normalizedDraftGradDate
        ? 'date'
        : 'prefer-not-to-say';

    onComplete({
      syllabus: finalSyllabus,
      level: parseLevelQueryParam(finalSyllabus, selectedLevel),
      graduationDate: finalGradPref === 'date' ? normalizedDraftGradDate : null,
      graduationDatePreference: finalGradPref,
      dailyGoalQuestions: useDefaultRhythm
        ? DEFAULT_DAILY_GOAL_QUESTIONS
        : dailyGoal,
      studyFocus: useDefaultRhythm ? initialStudyFocus : studyFocus,
      preserveDeepLinkedTopic: !isEditing,
    });
  };

  const progressPercent = step === 1 ? 33 : step === 2 ? 67 : 100;
  const activeCardMeta = SYLLABUS_ONBOARDING_CARDS.find(
    (card) => card.id === selectedSyllabus
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-onboarding-title"
      data-testid="onboarding-modal"
      onClick={onSkipOrClose}
    >
      <section
        className="sp-card flex max-h-[92vh] w-full max-w-[630px] flex-col overflow-hidden rounded-3xl text-[var(--sp-ink)]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Top bar: brand mark, step progress, skip */}
        <div className="border-b-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-5 pt-4 pb-3.5 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--sp-accent)] text-white shadow-[0_3px_0_var(--sp-accent-lip)]"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  className="h-4 w-4"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="10" cy="10" r="6.5" strokeOpacity="0.45" />
                  <path d="M4.2 10c1.8-3.4 3.9-3.4 5.8 0s4 3.4 5.8 0" />
                </svg>
              </span>
              <span className="text-[14px] font-extrabold tracking-tight text-[var(--sp-ink)]">
                SixthPhysics
              </span>
              <span
                data-testid="onboarding-step-indicator"
                className="sp-chip text-[12px]"
              >
                Step {step} of 3
              </span>
            </div>

            {isEditing ? (
              <button
                type="button"
                onClick={onSkipOrClose}
                aria-label="Close study preferences"
                className="sp-key sp-key--neutral sp-key--sm inline-flex h-8 w-8 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" strokeWidth={2.75} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="onboarding-skip-button"
                onClick={onSkipOrClose}
                className="cursor-pointer rounded-xl px-2.5 py-1 text-[13px] font-bold text-[var(--sp-muted)] transition-colors hover:bg-[var(--sp-surface-subtle)] hover:text-[var(--sp-ink)]"
              >
                Skip setup
              </button>
            )}
          </div>

          <div
            className="sp-progress sp-progress--sm mt-3"
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={1}
            aria-valuemax={3}
            aria-valuenow={step}
          >
            <div
              className="sp-progress-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Scrollable step content */}
        <div className="flex-1 overflow-y-auto bg-[var(--sp-bg)] px-5 py-5 sm:px-6 sm:py-6">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2
                  id="sp-onboarding-title"
                  className="text-[22px] leading-tight font-extrabold tracking-tight text-[var(--sp-ink)] sm:text-[24px]"
                >
                  Which physics syllabus do you want to see?
                </h2>
                <p className="mt-1.5 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
                  Questions, examiner mark schemes, formulas, and constants like{' '}
                  <span className="font-mono font-semibold text-[var(--sp-ink)]">
                    g
                  </span>{' '}
                  adapt immediately to your syllabus.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Choose your physics syllabus"
                className="space-y-3"
              >
                {SYLLABUS_ONBOARDING_CARDS.map((card) => {
                  const isSelected = selectedSyllabus === card.id;
                  const isPreselected =
                    preselectedFromLink && initialSyllabus === card.id;
                  const liveCount = manifestSyllabi?.[card.id]?.questionCount;

                  return (
                    <div
                      key={card.id}
                      data-testid={`onboarding-syllabus-card-${card.id}`}
                      data-selected={isSelected ? 'true' : 'false'}
                      className={cn(
                        'rounded-2xl border-2 transition-colors',
                        isSelected
                          ? 'border-[var(--sp-accent)] bg-[var(--sp-surface)] shadow-[0_4px_0_var(--sp-accent-lip)]'
                          : 'border-[var(--sp-border)] bg-[var(--sp-surface)] shadow-[0_3px_0_var(--sp-lip)] hover:border-[var(--sp-accent)]/50'
                      )}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        data-testid={`onboarding-syllabus-option-${card.id}`}
                        onClick={() => handlePickSyllabus(card.id)}
                        className="flex w-full cursor-pointer items-start justify-between gap-3 p-4 text-left"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[16px] font-extrabold text-[var(--sp-ink)]">
                              {card.title}
                            </span>
                            <span className="sp-chip font-mono text-[11.5px]">
                              {card.gravityConvention}
                            </span>
                            {isPreselected && (
                              <span
                                data-testid="onboarding-link-preselected-badge"
                                className="sp-chip sp-chip--accent text-[11.5px]"
                              >
                                Selected from link
                              </span>
                            )}
                          </div>
                          <p className="text-[13.5px] font-medium text-[var(--sp-muted)]">
                            {card.tagline}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-semibold text-[var(--sp-muted)]">
                            <span>{card.highlights}</span>
                            {typeof liveCount === 'number' && liveCount > 0 && (
                              <span className="tabular-nums text-[var(--sp-accent-ink)]">
                                {liveCount.toLocaleString()} questions
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          aria-hidden="true"
                          className={cn(
                            'sp-keycap mt-0.5',
                            isSelected && 'sp-keycap--selected'
                          )}
                        >
                          {isSelected ? (
                            <Check className="h-4 w-4" strokeWidth={3.25} />
                          ) : (
                            card.shortLabel.slice(0, 2).toUpperCase()
                          )}
                        </span>
                      </button>

                      {isSelected && (
                        <div className="border-t-2 border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12.5px] font-bold text-[var(--sp-muted)]">
                              Track or year (optional)
                            </span>
                            <div
                              role="group"
                              aria-label={`${card.title} level`}
                              className="flex flex-wrap gap-1.5"
                            >
                              {card.levelOptions.map((lvl) => {
                                const active = selectedLevel === lvl.value;
                                return (
                                  <button
                                    key={lvl.value}
                                    type="button"
                                    aria-pressed={active}
                                    data-testid={`onboarding-level-${card.id}-${lvl.value}`}
                                    onClick={() =>
                                      handlePickLevel(card.id, lvl.value)
                                    }
                                    className={cn(
                                      'sp-key sp-key--sm rounded-xl px-2.5 py-1 text-[12.5px] font-bold',
                                      active
                                        ? 'sp-key--selected text-[var(--sp-accent-ink)]'
                                        : 'sp-key--neutral text-[var(--sp-muted)]'
                                    )}
                                  >
                                    {lvl.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <div className="inline-flex items-center gap-2 text-[13px] font-bold text-[var(--sp-accent-ink)]">
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {activeCardMeta?.title ?? 'Physics study plan'}
                  </span>
                </div>
                <h2
                  id="sp-onboarding-title"
                  className="mt-1.5 text-[22px] leading-tight font-extrabold tracking-tight text-[var(--sp-ink)] sm:text-[24px]"
                >
                  When is your graduation or final exam date?
                </h2>
                <p className="mt-1.5 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
                  Optional — adds a calm days-left countdown on your desk so you
                  can pace topics cleanly.
                </p>
              </div>

              <div className="space-y-2.5">
                <span className="block text-[13px] font-bold text-[var(--sp-muted)]">
                  Common {activeCardMeta?.shortLabel ?? 'exam'} sessions
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {examPresets.map((preset) => {
                    const isPicked =
                      graduationPref === 'date' &&
                      normalizedDraftGradDate === preset.dateKey;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isPicked}
                        data-testid={`onboarding-date-preset-${preset.id}`}
                        onClick={() => {
                          setGraduationDate(preset.dateKey);
                          setGraduationPref('date');
                        }}
                        className={cn(
                          'sp-key sp-key--sm flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left',
                          isPicked ? 'sp-key--selected' : 'sp-key--neutral'
                        )}
                      >
                        <div>
                          <span className="block text-[15px] font-extrabold text-[var(--sp-ink)]">
                            {preset.label}
                          </span>
                          <span className="block text-[12.5px] font-medium text-[var(--sp-muted)]">
                            {preset.sublabel}
                          </span>
                        </div>
                        {isPicked && (
                          <span className="sp-keycap sp-keycap--selected h-7 w-7 rounded-lg">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sp-well space-y-2.5 p-4">
                <label
                  htmlFor="sp-onboarding-exact-date"
                  className="flex items-center gap-2 text-[13.5px] font-bold text-[var(--sp-ink)]"
                >
                  <Calendar
                    className="h-4 w-4 text-[var(--sp-accent)]"
                    aria-hidden="true"
                  />
                  <span>Or enter your exact exam / graduation date</span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id="sp-onboarding-exact-date"
                    data-testid="onboarding-date-input"
                    type="date"
                    value={graduationDate}
                    onChange={(event) => {
                      const val = event.target.value;
                      setGraduationDate(val);
                      setGraduationPref(
                        normalizeGraduationDateInput(val) ? 'date' : null
                      );
                    }}
                    className="h-11 min-w-[190px] flex-1 rounded-xl border-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-3.5 text-[14.5px] font-bold text-[var(--sp-ink)] focus:border-[var(--sp-accent)] focus:outline-none"
                  />

                  {datePreview && (
                    <span
                      data-testid="onboarding-date-countdown-preview"
                      className={cn(
                        'sp-chip tabular-nums',
                        datePreview.isPast
                          ? 'sp-chip--warn'
                          : 'sp-chip--success'
                      )}
                    >
                      {datePreview.badgeText}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2
                  id="sp-onboarding-title"
                  className="text-[22px] leading-tight font-extrabold tracking-tight text-[var(--sp-ink)] sm:text-[24px]"
                >
                  Personalise your daily study rhythm
                </h2>
                <p className="mt-1.5 max-w-[58ch] text-[14.5px] leading-relaxed text-[var(--sp-muted)]">
                  Set a daily target for your streak and pick how you&apos;d like
                  to start today. Everything saves locally in your browser.
                </p>
              </div>

              <div className="space-y-2.5">
                <span className="flex items-center gap-2 text-[13.5px] font-bold text-[var(--sp-ink)]">
                  <Flame
                    className="h-4 w-4 text-amber-500"
                    aria-hidden="true"
                  />
                  <span>Daily question goal</span>
                </span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {DAILY_GOAL_PRESETS.map((goal) => {
                    const active = dailyGoal === goal.value;
                    return (
                      <button
                        key={goal.value}
                        type="button"
                        aria-pressed={active}
                        data-testid={`onboarding-goal-${goal.value}`}
                        onClick={() => setDailyGoal(goal.value)}
                        className={cn(
                          'sp-key sp-key--sm flex flex-col items-start gap-1 rounded-2xl p-3 text-left',
                          active ? 'sp-key--selected' : 'sp-key--neutral'
                        )}
                      >
                        <span className="text-[15.5px] font-extrabold tabular-nums text-[var(--sp-ink)]">
                          {goal.label}
                        </span>
                        <span className="text-[12px] font-medium text-[var(--sp-muted)]">
                          {goal.detail}
                        </span>
                        {goal.recommended && (
                          <span className="sp-chip sp-chip--accent mt-0.5 px-2 py-0 text-[10.5px]">
                            Popular
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <span className="flex items-center gap-2 text-[13.5px] font-bold text-[var(--sp-ink)]">
                  <Target
                    className="h-4 w-4 text-[var(--sp-accent)]"
                    aria-hidden="true"
                  />
                  <span>How do you want to start?</span>
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STUDY_FOCUS_OPTIONS.map((focusOpt) => {
                    const active = studyFocus === focusOpt.value;
                    return (
                      <button
                        key={focusOpt.value}
                        type="button"
                        aria-pressed={active}
                        data-testid={`onboarding-focus-${focusOpt.value}`}
                        onClick={() => setStudyFocus(focusOpt.value)}
                        className={cn(
                          'sp-key sp-key--sm flex items-start justify-between gap-2 rounded-2xl p-3.5 text-left',
                          active ? 'sp-key--selected' : 'sp-key--neutral'
                        )}
                      >
                        <div>
                          <span className="block text-[14.5px] font-extrabold text-[var(--sp-ink)]">
                            {focusOpt.label}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] font-medium text-[var(--sp-muted)]">
                            {focusOpt.detail}
                          </span>
                        </div>
                        {active && (
                          <span className="sp-keycap sp-keycap--selected h-7 w-7 rounded-lg">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {step === 1 ? (
              <div className="text-[12px] font-medium text-[var(--sp-muted)]">
                {storageDisabled
                  ? 'Local saving is off — applies for this session only.'
                  : 'Saves locally on your device — no account needed.'}
              </div>
            ) : (
              <button
                type="button"
                data-testid="onboarding-back-button"
                onClick={() => setStep(step === 3 ? 2 : 1)}
                className="sp-key sp-key--neutral sp-key--sm inline-flex h-10 items-center gap-1 rounded-xl px-3.5 text-[13.5px] font-bold"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {step === 2 && (
                <button
                  type="button"
                  data-testid="onboarding-prefer-not-to-say"
                  onClick={handleStep2PreferNotToSay}
                  className="sp-key sp-key--neutral sp-key--sm inline-flex h-10 items-center rounded-xl px-4 text-[13.5px] font-bold text-[var(--sp-muted)]"
                >
                  Prefer not to say
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  data-testid="onboarding-step3-prefer-not-to-say"
                  onClick={() => handleFinish(true)}
                  className="sp-key sp-key--neutral sp-key--sm inline-flex h-10 items-center rounded-xl px-4 text-[13.5px] font-bold text-[var(--sp-muted)]"
                >
                  Prefer not to say
                </button>
              )}

              {step === 1 && (
                <button
                  type="button"
                  disabled={!selectedSyllabus}
                  data-testid="onboarding-next-step1"
                  onClick={() => setStep(2)}
                  className={cn(
                    'sp-key inline-flex h-11 items-center gap-1.5 rounded-2xl px-5 text-[14.5px] font-extrabold',
                    selectedSyllabus ? 'sp-key--primary' : 'sp-key--idle'
                  )}
                >
                  Continue
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  data-testid="onboarding-next-step2"
                  onClick={handleStep2Continue}
                  className={cn(
                    'sp-key inline-flex h-11 items-center gap-1.5 rounded-2xl px-5 text-[14.5px] font-extrabold',
                    normalizedDraftGradDate
                      ? 'sp-key--primary'
                      : 'sp-key--neutral'
                  )}
                >
                  {normalizedDraftGradDate ? 'Continue' : 'Skip date'}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  data-testid="onboarding-finish-button"
                  onClick={() => handleFinish(false)}
                  className="sp-key sp-key--primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-[14.5px] font-extrabold"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {isEditing ? 'Save preferences' : 'Start practising'}
                </button>
              )}
            </div>
          </div>

          {step > 1 && (
            <p className="mt-2.5 text-[11.5px] text-[var(--sp-muted)]">
              {storageDisabled
                ? 'Local saving is off — preferences apply for this visit only.'
                : 'Stored locally in your browser only — never sent to a server.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
