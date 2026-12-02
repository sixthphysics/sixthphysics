'use client';

import React, { useEffect, useMemo } from 'react';
import {
  Award,
  Calendar,
  Check,
  Flame,
  SlidersHorizontal,
  Target,
  X,
  Zap,
} from 'lucide-react';
import {
  SYLLABUS_ONBOARDING_CARDS,
  computeGraduationCountdown,
} from '@/lib/sixthphysics-web/onboarding';
import type {
  ResolvedDailyStreak,
  StudentProfilePreferences,
  SyllabusId,
  TopicMasteryStat,
} from '@/lib/sixthphysics-web/types';
import { cn } from '@/lib/utils';

export interface StreakModalProps {
  open: boolean;
  onClose: () => void;
  onEditPreferences: () => void;
  activeSyllabus: SyllabusId;
  activeLevel: string;
  streakStatus: ResolvedDailyStreak;
  profile: StudentProfilePreferences;
  overallMastery?: TopicMasteryStat;
  completedMockCount: number;
  storageDisabled?: boolean;
}

export function StreakModal({
  open,
  onClose,
  onEditPreferences,
  activeSyllabus,
  activeLevel,
  streakStatus,
  profile,
  overallMastery,
  completedMockCount,
  storageDisabled = false,
}: StreakModalProps) {
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const countdown = useMemo(
    () =>
      profile.graduationDatePreference === 'prefer-not-to-say'
        ? null
        : computeGraduationCountdown(
            profile.graduationDate,
            new Date(),
            'local'
          ),
    [profile.graduationDate, profile.graduationDatePreference]
  );

  if (!open) {
    return null;
  }

  const syllabusCard = SYLLABUS_ONBOARDING_CARDS.find(
    (card) => card.id === activeSyllabus
  );
  const goalPct =
    streakStatus.dailyGoalQuestions > 0
      ? Math.min(
          100,
          Math.round(
            (streakStatus.todayQuestionsCount /
              streakStatus.dailyGoalQuestions) *
              100
          )
        )
      : 0;

  const streakHeadline = streakStatus.practicedToday
    ? streakStatus.effectiveCurrentDays === 1
      ? '1-day streak started today'
      : `${streakStatus.effectiveCurrentDays}-day streak active today`
    : streakStatus.isAtRisk
      ? `${streakStatus.effectiveCurrentDays}-day streak waiting for today`
      : 'Start a daily study streak';

  const streakSubline = streakStatus.practicedToday
    ? streakStatus.dailyGoalMet
      ? "You've hit today's question target."
      : `${Math.max(
          0,
          streakStatus.dailyGoalQuestions - streakStatus.todayQuestionsCount
        )} more question${
          streakStatus.dailyGoalQuestions - streakStatus.todayQuestionsCount ===
          1
            ? ''
            : 's'
        } to hit today's goal.`
    : streakStatus.isAtRisk
      ? 'Answer 1 question before midnight local time to extend your streak.'
      : 'Check an MCQ or mark a written question to light up today.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-streak-modal-title"
      data-testid="streak-modal"
      onClick={onClose}
    >
      <section
        className="sp-card flex max-h-[92vh] w-full max-w-[580px] flex-col overflow-hidden rounded-3xl text-[var(--sp-ink)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-[var(--sp-border)] bg-[var(--sp-surface)] px-5 py-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-[0_3px_0_var(--sp-warn-lip)]',
                streakStatus.effectiveCurrentDays > 0
                  ? 'bg-[var(--sp-warn)]'
                  : 'bg-[var(--sp-accent)] shadow-[0_3px_0_var(--sp-accent-lip)]'
              )}
            >
              <Zap
                className={cn(
                  'h-5 w-5',
                  streakStatus.effectiveCurrentDays > 0
                    ? 'fill-[#451a03] text-[#451a03]'
                    : 'text-white'
                )}
                aria-hidden="true"
              />
            </span>
            <div>
              <h2
                id="sp-streak-modal-title"
                className="text-[18px] font-extrabold tracking-tight text-[var(--sp-ink)]"
              >
                {streakHeadline}
              </h2>
              <p className="mt-0.5 text-[13px] font-medium text-[var(--sp-muted)]">
                {streakSubline}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close streak and study plan"
            className="sp-key sp-key--neutral sp-key--sm inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" strokeWidth={2.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--sp-bg)] p-5">
          {/* Today's daily goal bar */}
          <div className="sp-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Flame
                  className={cn(
                    'h-4 w-4',
                    streakStatus.dailyGoalMet
                      ? 'text-emerald-500'
                      : 'text-amber-500'
                  )}
                  aria-hidden="true"
                />
                <span className="text-[14.5px] font-extrabold text-[var(--sp-ink)]">
                  Today&apos;s goal
                </span>
              </div>
              <span
                data-testid="streak-today-progress"
                className={cn(
                  'sp-chip tabular-nums',
                  streakStatus.dailyGoalMet ? 'sp-chip--success' : 'sp-chip--accent'
                )}
              >
                {streakStatus.todayQuestionsCount} /{' '}
                {streakStatus.dailyGoalQuestions} questions
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Today's daily question goal progress"
              aria-valuemin={0}
              aria-valuemax={streakStatus.dailyGoalQuestions}
              aria-valuenow={streakStatus.todayQuestionsCount}
              className="sp-progress mt-3"
            >
              <div
                className="sp-progress-fill"
                style={{
                  width: `${Math.max(
                    goalPct,
                    streakStatus.todayQuestionsCount > 0 ? 6 : 0
                  )}%`,
                  background: streakStatus.dailyGoalMet ? '#10B981' : undefined,
                }}
              />
            </div>

            {/* 7-day local streak calendar */}
            <div
              className="mt-4 grid grid-cols-7 gap-1.5"
              aria-label="Last 7 days activity"
            >
              {streakStatus.recentDays.map((day) => (
                <div
                  key={day.dateKey}
                  data-testid={`streak-day-${day.dateKey}`}
                  data-active={day.isActive ? 'true' : 'false'}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-xl border-2 px-1 py-2 text-center transition-colors',
                    day.isActive
                      ? 'border-[var(--sp-success)] bg-[var(--sp-success-tint)] text-[var(--sp-success-ink)]'
                      : day.isToday
                        ? 'border-[var(--sp-accent)] bg-[var(--sp-accent-tint)]/60 text-[var(--sp-ink)]'
                        : 'border-[var(--sp-border)] bg-[var(--sp-surface-subtle)] text-[var(--sp-muted)]'
                  )}
                >
                  <span className="text-[11px] font-bold">{day.shortLabel}</span>
                  <span className="mt-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-extrabold tabular-nums">
                    {day.isActive ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3.25} />
                    ) : (
                      day.dayNumber
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="sp-well p-3 text-center">
              <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--sp-muted)]">
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Best streak
              </span>
              <p
                data-testid="streak-longest-days"
                className="mt-1 text-[20px] font-extrabold tabular-nums text-[var(--sp-ink)]"
              >
                {streakStatus.longestDays}d
              </p>
            </div>
            <div className="sp-well p-3 text-center">
              <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--sp-muted)]">
                <Target
                  className="h-3.5 w-3.5 text-[var(--sp-accent)]"
                  aria-hidden="true"
                />
                Mastered
              </span>
              <p className="mt-1 text-[20px] font-extrabold tabular-nums text-[var(--sp-ink)]">
                {overallMastery?.masteredCount ?? 0}
              </p>
            </div>
            <div className="sp-well p-3 text-center">
              <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--sp-muted)]">
                <Award
                  className="h-3.5 w-3.5 text-emerald-500"
                  aria-hidden="true"
                />
                Mocks done
              </span>
              <p className="mt-1 text-[20px] font-extrabold tabular-nums text-[var(--sp-ink)]">
                {completedMockCount}
              </p>
            </div>
          </div>

          {/* Study plan & graduation countdown */}
          <div className="sp-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[14.5px] font-extrabold text-[var(--sp-ink)]">
                Your personalised study setup
              </h3>
              <button
                type="button"
                data-testid="streak-edit-preferences-button"
                onClick={onEditPreferences}
                className="sp-key sp-key--neutral sp-key--sm inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-bold"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Edit preferences
              </button>
            </div>

            <dl className="grid grid-cols-1 gap-2.5 text-[13.5px] sm:grid-cols-2">
              <div className="sp-well px-3.5 py-2.5">
                <dt className="text-[11.5px] font-bold text-[var(--sp-muted)]">
                  Syllabus &amp; track
                </dt>
                <dd className="mt-0.5 font-bold text-[var(--sp-ink)]">
                  {syllabusCard?.shortLabel ?? activeSyllabus.toUpperCase()}
                  {activeLevel && activeLevel !== 'all'
                    ? ` · ${activeLevel}`
                    : ' · All levels'}
                </dd>
              </div>

              <div className="sp-well px-3.5 py-2.5">
                <dt className="flex items-center gap-1 text-[11.5px] font-bold text-[var(--sp-muted)]">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Exam / graduation date
                </dt>
                <dd
                  data-testid="streak-graduation-summary"
                  className="mt-0.5 font-bold text-[var(--sp-ink)]"
                >
                  {countdown ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span>{countdown.formattedDate}</span>
                      <span className="sp-chip sp-chip--success px-2 py-0 text-[11px] tabular-nums">
                        {countdown.badgeText}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[var(--sp-muted)]">
                      Prefer not to say
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <p className="text-[12px] text-[var(--sp-muted)]">
              {storageDisabled
                ? 'Local browser storage is turned off — streak and preferences reset on refresh.'
                : 'Streak and preferences are saved locally in your browser using your device clock.'}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
