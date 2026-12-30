import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LegalPage from '@/app/legal/page';
import { ExamPaperSheet } from '@/components/sixthphysics/exam-paper-sheet';
import { FormulaDrawer } from '@/components/sixthphysics/formula-drawer';
import { LocalStorageSettingsModal } from '@/components/sixthphysics/local-storage-controls';
import { StructuredInteraction } from '@/components/sixthphysics/structured-interaction';
import { SyllabusLandingPage } from '@/components/sixthphysics/syllabus-landing-page';
import {
  STORAGE_DISABLED_KEY,
  STUDENT_PROGRESS_STORAGE_KEY,
  THEME_STORAGE_KEY,
  buildExamPaperDraft,
  clearAllSixthPhysicsStorage,
  createDefaultExamPaperOptions,
  createDefaultProgressState,
  getFallbackManifest,
  getFallbackQuestions,
  groupPaperFormulaGroupsBySixthPhysicsDomain,
  isLocalStorageDisabled,
  loadProgressState,
  loadThemePreference,
  saveProgressState,
  saveThemePreference,
  selectBookletEquationsForPaper,
  setLocalStorageDisabled,
  type PublicBankItem,
} from '@/lib/sixthphysics-web';
import {
  SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER,
  SIXTHPHYSICS_LEGAL_EMAIL,
  SIXTHPHYSICS_LICENSE_NOTICE,
  SYLLABUS_SEO_CONFIGS,
} from '@/lib/sixthphysics-web/seo';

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

describe('SixthPhysics legal, trademark, privacy, and unofficial disclaimer controls', () => {
  const manifest = getFallbackManifest();
  const fallbackItems = getFallbackQuestions();
  const itemsById: Record<string, PublicBankItem> = Object.fromEntries(
    fallbackItems.map((item) => [item.id, item])
  );

  it('renders /legal/ with all five statutory sections, UCTA/CRA carve-out, verbatim IBO notice, and legal@sixthphysics.co.uk', () => {
    const html = renderToStaticMarkup(<LegalPage />);
    expect(html).toContain('id="trademarks"');
    expect(html).toContain('id="copyright-takedown"');
    expect(html).toContain('id="privacy"');
    expect(html).toContain('id="disclaimer"');
    expect(html).toContain('id="licensing"');
    expect(html).toContain(SIXTHPHYSICS_IBO_VERBATIM_DISCLAIMER);
    expect(html).toContain(SIXTHPHYSICS_LEGAL_EMAIL);
    expect(html).toContain('Cambridge OCR');
    expect(html).toContain('Cambridge International');
    expect(html).toContain('24 hours');
    expect(html).toContain('48 hours');
    expect(html).toContain('Unfair Contract Terms Act 1977');
    expect(html).toContain('Consumer Rights Act 2015');
    expect(html).toContain('PolyForm Noncommercial License 1.0.0');
    expect(html).toContain('Source-available');
    expect(html).toContain('Open-weight');
    expect(html).toContain('data-testid="local-storage-toggle"');
    expect(html).toContain('Clear All Saved Progress');
    expect(html.toLowerCase()).not.toContain('commercial licensing on request');

    const modalHtml = renderToStaticMarkup(
      <LocalStorageSettingsModal
        open
        onClose={() => {}}
        storageDisabled={false}
        onToggleStorageDisabled={() => {}}
        onClearAllSavedData={() => {}}
      />
    );
    expect(modalHtml).toContain('Local Storage &amp; Privacy Settings');
    expect(modalHtml).toContain('data-testid="local-storage-toggle"');
  });

  it('enforces PECR localStorage opt-out by clearing existing keys and halting subsequent writes', () => {
    const storage = createMemoryStorage();
    const sampleState = createDefaultProgressState('2026-12-02T00:00:00.000Z');
    sampleState.bookmarkedIds = ['q-test-1'];

    saveProgressState(sampleState, storage);
    expect(saveThemePreference('dark', storage)).toBe(true);
    expect(storage.getItem(STUDENT_PROGRESS_STORAGE_KEY)).not.toBeNull();
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(isLocalStorageDisabled(storage)).toBe(false);

    // Turning off storage clears saved progress & theme and sets the opt-out marker
    expect(setLocalStorageDisabled(true, storage)).toBe(true);
    expect(isLocalStorageDisabled(storage)).toBe(true);
    expect(storage.getItem(STORAGE_DISABLED_KEY)).toBe('1');
    expect(storage.getItem(STUDENT_PROGRESS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();

    // Subsequent saves are no-ops while opted out
    saveProgressState(sampleState, storage);
    expect(saveThemePreference('light', storage)).toBe(false);
    expect(storage.getItem(STUDENT_PROGRESS_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(loadProgressState(storage).bookmarkedIds).toEqual([]);
    expect(loadThemePreference(storage)).toBeNull();

    // Re-enabling storage removes the opt-out marker cleanly
    expect(setLocalStorageDisabled(false, storage)).toBe(false);
    expect(isLocalStorageDisabled(storage)).toBe(false);
    expect(storage.getItem(STORAGE_DISABLED_KEY)).toBeNull();
    expect(saveThemePreference('dark', storage)).toBe(true);
    expect(loadThemePreference(storage)).toBe('dark');

    clearAllSixthPhysicsStorage(storage, { resetOptOut: true });
    expect(storage.length).toBe(0);
  });

  it('renders unofficial quick-reference banner, SixthPhysics domains, neutral chips, and official board links in FormulaDrawer', () => {
    for (const syllabus of ['ib', 'alevel', 'ncuk'] as const) {
      const html = renderToStaticMarkup(
        <FormulaDrawer
          open
          onClose={() => {}}
          activeSyllabus={syllabus}
          activeLevel="all"
        />
      );
      expect(html).toContain('data-testid="formula-drawer-unofficial-banner"');
      expect(html).toContain('Unofficial Quick-Reference Physics Equations');
      expect(html).toContain('Always verify against your official exam board data booklet');
      expect(html).toContain('data-testid="formula-drawer-official-links"');
      expect(html).toContain('Domain 01');
      expect(html).not.toContain('Data booklet &amp; formulas');
      expect(html).not.toContain('>In booklet<');
      expect(html).not.toContain('>Memorise<');
    }

    // IB B.5 circuits should be grouped into Domain 05 (Electricity) instead of Thermal
    const paperGroups = selectBookletEquationsForPaper(
      'ib',
      'SL',
      ['ib-theme-b'],
      24
    );
    const domainGroups = groupPaperFormulaGroupsBySixthPhysicsDomain(paperGroups);
    const domainTitles = domainGroups.map((g) => g.topicTitle);
    expect(domainTitles).toContain('Thermal Physics & Ideal Gases');
    expect(domainTitles).toContain('Electricity, Circuits & Capacitors');
  });

  it('renders prominent Unofficial Synthetic Practice banners across all three syllabi in ExamPaperSheet', () => {
    for (const syllabus of ['ib', 'alevel', 'ncuk'] as const) {
      const draft = buildExamPaperDraft(manifest, {
        syllabus,
        level: 'all',
        formatMode: 'mixed',
        mcqCount: 2,
        structuredCount: 1,
        difficultyMix: 'exam-mix',
        seed: 4242,
      });
      const options = createDefaultExamPaperOptions(syllabus, 'all', 'mixed');
      const html = renderToStaticMarkup(
        <ExamPaperSheet
          draft={draft}
          itemsById={itemsById}
          options={options}
          mode="both"
        />
      );
      expect(html).toContain('data-testid="exam-unofficial-cover-banner"');
      expect(html).toContain('data-testid="exam-unofficial-formula-banner"');
      expect(html).toContain('data-testid="exam-unofficial-strip"');
      expect(html).toContain('SIXTHPHYSICS PRACTICE PAPER');
      expect(html).toContain('Not an official examination paper or official data booklet');
    }
  });

  it('includes privacy notice hint beside optional AI grading controls and removes commercial licensing language from footers', () => {
    const structuredItem = fallbackItems.find(
      (item) => item.format === 'structured'
    );
    expect(structuredItem).toBeDefined();
    if (!structuredItem) return;

    const structuredHtml = renderToStaticMarkup(
      <StructuredInteraction
        item={structuredItem}
        activeSyllabus="ib"
        mode="practice"
        enableAiGrader
      />
    );
    expect(structuredHtml).toContain('data-testid="ai-grader-privacy-hint"');
    expect(structuredHtml).toContain('/legal#privacy');

    expect(SIXTHPHYSICS_LICENSE_NOTICE.toLowerCase()).not.toContain(
      'commercial licensing'
    );
    for (const cfg of Object.values(SYLLABUS_SEO_CONFIGS)) {
      const landingHtml = renderToStaticMarkup(
        <SyllabusLandingPage syllabus={cfg.syllabus} counts={cfg.defaultCounts} />
      );
      expect(landingHtml).toContain('/legal');
      expect(landingHtml).toContain(SIXTHPHYSICS_LEGAL_EMAIL);
      expect(landingHtml.toLowerCase()).not.toContain('commercial licensing');
    }
  });
});
