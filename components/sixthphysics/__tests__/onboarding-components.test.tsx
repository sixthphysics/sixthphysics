import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocalStorageControls } from '@/components/sixthphysics/local-storage-controls';
import { OnboardingModal } from '@/components/sixthphysics/onboarding-modal';
import { StreakModal } from '@/components/sixthphysics/streak-modal';
import { TopNav } from '@/components/sixthphysics/top-nav';
import {
  createDefaultProgressState,
  getFallbackManifest,
  resolveDailyStreakStatus,
} from '@/lib/sixthphysics-web';

describe('OnboardingModal, StreakModal, and TopNav integration', () => {
  const manifest = getFallbackManifest();

  it('auto-selects NCUK in OnboardingModal Step 1 when preselected from a ?syllabus=ncuk link', () => {
    const html = renderToStaticMarkup(
      <OnboardingModal
        open={true}
        initialSyllabus="ncuk"
        preselectedFromLink={true}
        initialLevel="IFY-S1"
        manifestSyllabi={manifest.syllabi}
        onComplete={() => {}}
        onSkipOrClose={() => {}}
      />
    );

    expect(html).toContain('Which physics syllabus do you want to see?');
    expect(html).toContain('NCUK IFY Physics');
    expect(html).toContain('Selected from link');
    expect(html).toContain('data-testid="onboarding-syllabus-card-ncuk" data-selected="true"');
    expect(html).toContain('data-testid="onboarding-syllabus-card-ib" data-selected="false"');
    expect(html).toContain('Semester 1 (S1)');
    expect(html).toContain('Continue');
    expect(html).toContain('Skip setup');
  });

  it('renders StreakModal with 7-day calendar, daily goal progress, and graduation date or Prefer not to say', () => {
    const now = new Date(2026, 11, 2, 14, 0, 0);
    const baseState = createDefaultProgressState(now.toISOString());
    const streakStatus = resolveDailyStreakStatus(
      {
        currentDays: 3,
        longestDays: 6,
        lastActiveDate: '2026-12-02',
        activeDates: ['2026-11-30', '2026-12-01', '2026-12-02'],
      },
      {
        'q-1': {
          questionId: 'q-1',
          format: 'mcq',
          earnedMarks: 1,
          totalMarks: 1,
          selectedOptionIndex: 0,
          isCorrect: true,
          attemptCount: 1,
          updatedAt: now.toISOString(),
          needsReview: false,
        },
      },
      5,
      now,
      'local'
    );

    const withGradHtml = renderToStaticMarkup(
      <StreakModal
        open={true}
        onClose={() => {}}
        onEditPreferences={() => {}}
        activeSyllabus="ncuk"
        activeLevel="IFY-S1"
        streakStatus={streakStatus}
        profile={{
          ...baseState.profile,
          onboardingCompleted: true,
          graduationDate: '2027-05-24',
          graduationDatePreference: 'date',
          dailyGoalQuestions: 5,
        }}
        completedMockCount={2}
      />
    );

    expect(withGradHtml).toContain('3-day streak active today');
    expect(withGradHtml).toContain('1 / 5 questions');
    expect(withGradHtml).toContain('6d');
    expect(withGradHtml).toContain('24 May 2027');
    expect(withGradHtml).toContain('Edit preferences');

    const preferNotHtml = renderToStaticMarkup(
      <StreakModal
        open={true}
        onClose={() => {}}
        onEditPreferences={() => {}}
        activeSyllabus="ib"
        activeLevel="HL"
        streakStatus={streakStatus}
        profile={{
          ...baseState.profile,
          onboardingCompleted: true,
          graduationDate: null,
          graduationDatePreference: 'prefer-not-to-say',
          dailyGoalQuestions: 5,
        }}
        completedMockCount={0}
      />
    );

    expect(preferNotHtml).toContain('Prefer not to say');
  });

  it('renders interactive streak pill in TopNav and updated preference notice in LocalStorageControls', () => {
    const navHtml = renderToStaticMarkup(
      <TopNav
        activeSyllabus="ncuk"
        activeLevel="IFY"
        workspaceMode="practice"
        totalBankItems={3931}
        streakDays={4}
        practicedToday={true}
        todayQuestionsCount={3}
        dailyGoalQuestions={5}
        theme="light"
        onSelectSyllabus={() => {}}
        onSelectLevel={() => {}}
        onSelectWorkspaceMode={() => {}}
        onOpenFormulaDrawer={() => {}}
        onOpenStreakModal={() => {}}
        onToggleTheme={() => {}}
      />
    );

    expect(navHtml).toContain('<button type="button" data-testid="mastery-streak-pill"');
    expect(navHtml).toContain('3 of 5 today');

    const privacyHtml = renderToStaticMarkup(<LocalStorageControls />);
    expect(privacyHtml).toContain('exam date, and daily question goal');
  });
});
