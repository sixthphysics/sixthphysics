import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MathText, renderLatexToHtml } from '@/components/sixthphysics/math-text';
import { IB_PHYSICS_SYLLABUS } from '@/lib/constants/syllabi';
import {
  ALEVEL_OPTION_SUBTOPIC_IDS,
  ALEVEL_PAPER1_SUBTOPIC_IDS,
  ALEVEL_PAPER2_SUBTOPIC_IDS,
  IB_DATA_BOOKLET_CONSTANTS,
  IB_DATA_BOOKLET_REFERENCE_NOTES,
  IB_HL_ONLY_SUBTOPIC_IDS,
  buildDefaultPaperTitle,
  buildExamPaperDraft,
  buildExamPaperDraftFromSession,
  buildExamPdfFilename,
  buildMockPaperSession,
  calculateRecommendedMinutes,
  createDefaultExamPaperOptions,
  estimateExamPaperPages,
  estimateStructuredLineCount,
  getDefaultPresetForSyllabus,
  getExamPaperPresetsForSyllabus,
  getFallbackManifest,
  getSyllabusExamMetadata,
  isIbPaper1bEligible,
  moveQuestionInDraft,
  removeQuestionFromDraft,
  selectBookletEquationsForPaper,
  swapQuestionInDraft,
  type PublicBankManifest,
  type PublicQuestionIndexRow,
  type SyllabusId,
} from '@/lib/sixthphysics-web';
import { buildPublicBankManifest } from '../../../scripts/static-site/compile-public-bank';

describe('pdf-paper generator logic', () => {
  const manifest = getFallbackManifest();

  it('provides course-matched presets for every syllabus including official NCUK IFYPH005 papers', () => {
    const syllabi: SyllabusId[] = ['ib', 'alevel', 'ncuk'];
    for (const syllabus of syllabi) {
      const presets = getExamPaperPresetsForSyllabus(syllabus);
      expect(presets.length).toBeGreaterThanOrEqual(4);
      const recommended = getDefaultPresetForSyllabus(syllabus);
      expect(recommended.syllabus).toBe(syllabus);
      expect(recommended.recommended).toBe(true);
    }

    const ncukPresets = getExamPaperPresetsForSyllabus('ncuk');
    const eos1 = ncukPresets.find((p) => p.id === 'ncuk-eos1-official');
    const finalPaper = ncukPresets.find((p) => p.id === 'ncuk-final-official');
    expect(eos1).toMatchObject({
      shortTitle: 'NCUK IFY EoS1 Exam',
      durationMinutes: 90,
      targetTotalMarks: 60,
      mcqCount: 10,
      structuredCount: 12,
      level: 'IFY-S1',
    });
    expect(finalPaper).toMatchObject({
      shortTitle: 'NCUK IFY Cumulative Final',
      durationMinutes: 150,
      targetTotalMarks: 100,
      mcqCount: 20,
      structuredCount: 20,
    });
  });

  it('builds a family-deduplicated mixed paper with deterministic seed', () => {
    const draftA = buildExamPaperDraft(manifest, {
      syllabus: 'ib',
      level: 'all',
      formatMode: 'mixed',
      mcqCount: 4,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 123456,
    });
    const draftB = buildExamPaperDraft(manifest, {
      syllabus: 'ib',
      level: 'all',
      formatMode: 'mixed',
      mcqCount: 4,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 123456,
    });

    expect(draftA.questionRows.map((r) => r.id)).toEqual(
      draftB.questionRows.map((r) => r.id)
    );
    expect(draftA.paperCode).toBe(draftB.paperCode);
    expect(draftA.paperCode).toMatch(/^SP-IB25-[A-Z0-9]{4}$/);

    const uniqueFamilies = new Set(
      draftA.questionRows.map((r) => r.familyGroupKey)
    );
    expect(uniqueFamilies.size).toBe(draftA.questionRows.length);
    expect(draftA.mcqRows.length).toBeGreaterThan(0);
    expect(draftA.structuredRows.length).toBeGreaterThan(0);
    expect(draftA.totalMarks).toBe(draftA.mcqMarks + draftA.structuredMarks);
  });

  it('respects formatMode mcq-only and structured-only', () => {
    const mcqOnly = buildExamPaperDraft(manifest, {
      syllabus: 'alevel',
      formatMode: 'mcq',
      mcqCount: 5,
      structuredCount: 4,
      difficultyMix: 'exam-mix',
      seed: 99,
    });
    expect(mcqOnly.structuredRows).toHaveLength(0);
    expect(mcqOnly.mcqRows.length).toBeGreaterThan(0);

    const structuredOnly = buildExamPaperDraft(manifest, {
      syllabus: 'ncuk',
      formatMode: 'structured',
      mcqCount: 10,
      structuredCount: 3,
      difficultyMix: 'exam-mix',
      seed: 99,
    });
    expect(structuredOnly.mcqRows).toHaveLength(0);
    expect(structuredOnly.structuredRows.length).toBeGreaterThan(0);
  });

  it('swaps, moves, and removes questions while preserving uniqueness and invariants', () => {
    const draft = buildExamPaperDraft(manifest, {
      syllabus: 'ib',
      formatMode: 'mixed',
      mcqCount: 3,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 4242,
    });

    expect(draft.questionRows.length).toBeGreaterThanOrEqual(3);

    const swapped = swapQuestionInDraft(manifest, draft, 0, 7777);
    if (swapped) {
      expect(swapped.questionRows).toHaveLength(draft.questionRows.length);
      expect(swapped.questionRows[0].id).not.toBe(draft.questionRows[0].id);
      const famSet = new Set(swapped.questionRows.map((r) => r.familyGroupKey));
      expect(famSet.size).toBe(swapped.questionRows.length);
    }

    const moved = moveQuestionInDraft(draft, 0, 1);
    expect(moved.questionRows[0].id).toBe(draft.questionRows[1].id);
    expect(moved.questionRows[1].id).toBe(draft.questionRows[0].id);

    const removed = removeQuestionFromDraft(draft, 0);
    expect(removed.questionRows).toHaveLength(draft.questionRows.length - 1);

    // Refuses to remove the last remaining question
    let single = removed;
    while (single.questionRows.length > 1) {
      single = removeQuestionFromDraft(single, 0);
    }
    expect(single.questionRows).toHaveLength(1);
    expect(removeQuestionFromDraft(single, 0).questionRows).toHaveLength(1);
  });

  it('converts an interactive MockPaperSession cleanly into an ExamPaperDraft', () => {
    const session = buildMockPaperSession(manifest, {
      title: 'IB HL Custom Mock',
      syllabus: 'ib',
      level: 'all',
      formatMode: 'mixed',
      questionCount: 5,
      durationMinutes: 35,
      seed: 888,
    });

    const draft = buildExamPaperDraftFromSession(session);
    expect(draft.questionRows.map((r) => r.id)).toEqual(session.questionIds);
    expect(draft.totalMarks).toBe(session.totalMarks);
    expect(draft.durationMinutes).toBe(35);
    expect(draft.syllabus).toBe('ib');
  });

  it('calculates smart timing, line counts, page estimates, and safe PDF filenames', () => {
    const draft = buildExamPaperDraft(manifest, {
      syllabus: 'alevel',
      formatMode: 'mixed',
      mcqCount: 4,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 101,
    });

    const mins = calculateRecommendedMinutes(draft.questionRows);
    expect(mins).toBeGreaterThanOrEqual(10);
    expect(mins % 5).toBe(0);

    expect(estimateStructuredLineCount(1, 'exam-lines')).toBe(3);
    expect(estimateStructuredLineCount(3, 'exam-lines')).toBe(7);
    expect(estimateStructuredLineCount(3, 'compact')).toBeLessThan(
      estimateStructuredLineCount(3, 'exam-lines')
    );

    const opts = createDefaultExamPaperOptions('alevel', 'Y13', 'mixed');
    const pages = estimateExamPaperPages(draft, opts);
    expect(pages).toBeGreaterThanOrEqual(3);

    const paperFile = buildExamPdfFilename(
      draft,
      'A-Level Physics · Y13 · Core Mock Paper',
      'paper'
    );
    const msFile = buildExamPdfFilename(
      draft,
      'A-Level Physics · Y13 · Core Mock Paper',
      'markscheme'
    );
    expect(paperFile).toContain(draft.paperCode);
    expect(paperFile).toMatch(/Question-Paper$/);
    expect(msFile).toMatch(/Mark-Scheme$/);
    expect(paperFile).not.toMatch(/[·/:*?"<>|]/);
  });

  it('returns course-accurate gravity conventions and mark brackets for all three syllabi', () => {
    const ib = getSyllabusExamMetadata(
      'ib',
      'HL',
      { mcqCount: 10, structuredCount: 3, totalMarks: 28 },
      true
    );
    expect(ib.gravityText).toContain('9.8 m');
    expect(ib.formatMarkTag(3)).toBe('[3]');

    const alevel = getSyllabusExamMetadata(
      'alevel',
      'Y13',
      { mcqCount: 10, structuredCount: 3, totalMarks: 28 },
      true
    );
    expect(alevel.gravityText).toContain('9.81 m');
    expect(alevel.formatMarkTag(1)).toBe('[1 mark]');
    expect(alevel.formatMarkTag(3)).toBe('[3 marks]');

    const ncuk = getSyllabusExamMetadata(
      'ncuk',
      'IFY-S1',
      { mcqCount: 10, structuredCount: 3, totalMarks: 28 },
      false
    );
    expect(ncuk.gravityText).toContain('9.81 m');
    expect(ncuk.formatMarkTag(2)).toBe('(2 marks)');
    expect(buildDefaultPaperTitle('ncuk', 'IFY-S1', 'mcq')).toContain('S1');

    const eos1Meta = getSyllabusExamMetadata(
      'ncuk',
      'IFY-S1',
      { mcqCount: 10, structuredCount: 12, totalMarks: 60 },
      true,
      'ncuk-eos1-official'
    );
    expect(eos1Meta.boardMasthead).toContain('END OF SEMESTER 1');
    expect(eos1Meta.sectionATitle).toContain('Section 1');
    expect(eos1Meta.sectionATitle).toContain('Q1–Q10');
    expect(eos1Meta.sectionBTitle).toContain('Sections 2–4');
    expect(eos1Meta.specSubtitle).toContain('90 minutes');
    expect(eos1Meta.specSubtitle).toContain('60 marks');
    expect(eos1Meta.officialSections).toHaveLength(4);

    const finalMeta = getSyllabusExamMetadata(
      'ncuk',
      'all',
      { mcqCount: 20, structuredCount: 20, totalMarks: 100 },
      true,
      'ncuk-final-official'
    );
    expect(finalMeta.boardMasthead).toContain('CUMULATIVE FINAL');
    expect(finalMeta.sectionATitle).toContain('Q1–Q20');
    expect(finalMeta.sectionBTitle).toContain('Q21–Q40');
    expect(finalMeta.specSubtitle).toContain('150 minutes');
    expect(finalMeta.specSubtitle).toContain('100 marks');
    expect(finalMeta.officialSections).toHaveLength(4);

    const eos1Draft = buildExamPaperDraft(manifest, {
      syllabus: 'ncuk',
      level: 'all',
      presetId: 'ncuk-eos1-official',
      formatMode: 'mixed',
      mcqCount: 10,
      structuredCount: 12,
      difficultyMix: 'exam-mix',
      seed: 2026,
    });
    expect(eos1Draft.durationMinutes).toBe(90);
    expect(eos1Draft.level).toBe('IFY-S1');

    const finalDraft = buildExamPaperDraft(manifest, {
      syllabus: 'ncuk',
      level: 'IFY-S1',
      presetId: 'ncuk-final-official',
      formatMode: 'mixed',
      mcqCount: 20,
      structuredCount: 20,
      difficultyMix: 'exam-mix',
      seed: 2026,
    });
    expect(finalDraft.durationMinutes).toBe(150);
    expect(finalDraft.level).toBe('all');
  });

  it('selects only in-booklet equations matching the paper topics and level', () => {
    const ibSlGroups = selectBookletEquationsForPaper(
      'ib',
      'SL',
      ['ib-theme-a', 'ib-theme-c'],
      4
    );
    expect(ibSlGroups.length).toBeGreaterThan(0);
    for (const group of ibSlGroups) {
      expect(['ib-theme-a', 'ib-theme-c']).toContain(group.topicId);
      for (const eq of group.equations) {
        expect(eq.inDataBooklet).toBe(true);
        expect(eq.level).toBe('SL');
      }
    }
  });

  it('exposes all 5 official AQA 7407/7408 PDF presets, exam metadata, section headers, and subtopic-isolated drafts', () => {
    const alevelPresets = getExamPaperPresetsForSyllabus('alevel');
    const as1 = alevelPresets.find((p) => p.id === 'alevel-as-paper1-official');
    const as2 = alevelPresets.find((p) => p.id === 'alevel-as-paper2-official');
    const a2p1 = alevelPresets.find((p) => p.id === 'alevel-a2-paper1-official');
    const a2p2 = alevelPresets.find((p) => p.id === 'alevel-a2-paper2-official');
    const a2p3 = alevelPresets.find((p) => p.id === 'alevel-a2-paper3-official');

    expect(as1).toMatchObject({
      shortTitle: 'AQA AS Paper 1 (7407/1)',
      formatMode: 'structured',
      level: 'Y12',
      durationMinutes: 90,
      targetTotalMarks: 70,
      mcqCount: 0,
      structuredCount: 12,
    });
    expect(as2).toMatchObject({
      shortTitle: 'AQA AS Paper 2 (7407/2)',
      formatMode: 'mixed',
      level: 'Y12',
      durationMinutes: 90,
      targetTotalMarks: 70,
      mcqCount: 30,
      structuredCount: 8,
    });
    expect(a2p1).toMatchObject({
      shortTitle: 'AQA A-Level Paper 1 (7408/1)',
      formatMode: 'mixed',
      level: 'Y13',
      durationMinutes: 120,
      targetTotalMarks: 85,
      mcqCount: 25,
      structuredCount: 10,
    });
    expect(a2p2).toMatchObject({
      shortTitle: 'AQA A-Level Paper 2 (7408/2)',
      formatMode: 'mixed',
      level: 'Y13',
      durationMinutes: 120,
      targetTotalMarks: 85,
      mcqCount: 25,
      structuredCount: 10,
    });
    expect(a2p3).toMatchObject({
      shortTitle: 'AQA A-Level Paper 3 (7408/3)',
      formatMode: 'structured',
      level: 'Y13',
      durationMinutes: 120,
      targetTotalMarks: 80,
      mcqCount: 0,
      structuredCount: 14,
    });

    // Metadata & official section headers for all 5 official AQA papers
    const as1Meta = getSyllabusExamMetadata(
      'alevel',
      'Y12',
      { mcqCount: 0, structuredCount: 12, totalMarks: 70 },
      true,
      'alevel-as-paper1-official'
    );
    expect(as1Meta.boardMasthead).toContain('7407/1');
    expect(as1Meta.officialSections).toHaveLength(1);
    expect(as1Meta.officialSections?.[0].marks).toBe(70);

    const as2Meta = getSyllabusExamMetadata(
      'alevel',
      'Y12',
      { mcqCount: 30, structuredCount: 8, totalMarks: 70 },
      true,
      'alevel-as-paper2-official'
    );
    expect(as2Meta.boardMasthead).toContain('7407/2');
    expect(as2Meta.officialSections).toHaveLength(3);

    const a2p1Meta = getSyllabusExamMetadata(
      'alevel',
      'Y13',
      { mcqCount: 25, structuredCount: 10, totalMarks: 85 },
      true,
      'alevel-a2-paper1-official'
    );
    expect(a2p1Meta.boardMasthead).toContain('7408/1');
    expect(a2p1Meta.specSubtitle).toContain('6.1 Periodic Motion');
    expect(a2p1Meta.officialSections).toHaveLength(2);

    const a2p2Meta = getSyllabusExamMetadata(
      'alevel',
      'Y13',
      { mcqCount: 25, structuredCount: 10, totalMarks: 85 },
      true,
      'alevel-a2-paper2-official'
    );
    expect(a2p2Meta.boardMasthead).toContain('7408/2');
    expect(a2p2Meta.specSubtitle).toContain('6.2 Thermal');
    expect(a2p2Meta.officialSections).toHaveLength(2);

    const a2p3Meta = getSyllabusExamMetadata(
      'alevel',
      'Y13',
      { mcqCount: 0, structuredCount: 14, totalMarks: 80 },
      true,
      'alevel-a2-paper3-official'
    );
    expect(a2p3Meta.boardMasthead).toContain('7408/3');
    expect(a2p3Meta.officialSections).toHaveLength(2);
    expect(a2p3Meta.officialSections?.[0].marks).toBe(45);
    expect(a2p3Meta.officialSections?.[1].marks).toBe(35);

    // Build synthetic full A-Level bank to verify PDF draft subtopic isolation
    const rows: PublicQuestionIndexRow[] = [];
    const specs: Array<{
      topicId: string;
      subtopicId: string;
      level: string;
      chunkKey: PublicQuestionIndexRow['chunkKey'];
    }> = [
      { topicId: 'alevel-sec1-measurements-errors', subtopicId: 'alevel-3-1-si-uncertainties-estimation', level: 'Y12', chunkKey: 'graphs' },
      { topicId: 'alevel-sec2-particles-radiation', subtopicId: 'alevel-3-2-1-particles-quarks', level: 'Y12', chunkKey: 'quantum-nuclear' },
      { topicId: 'alevel-sec3-waves', subtopicId: 'alevel-3-3-1-progressive-stationary-waves', level: 'Y12', chunkKey: 'waves' },
      { topicId: 'alevel-sec4-mechanics-materials', subtopicId: 'alevel-3-4-1-force-energy-momentum', level: 'Y12', chunkKey: 'mechanics' },
      { topicId: 'alevel-sec5-electricity', subtopicId: 'alevel-3-5-1-current-electricity', level: 'Y12', chunkKey: 'circuits' },
      { topicId: 'alevel-sec6-further-mechanics-thermal', subtopicId: 'alevel-3-6-1-periodic-motion-shm', level: 'Y13', chunkKey: 'optics-shm' },
      { topicId: 'alevel-sec6-further-mechanics-thermal', subtopicId: 'alevel-3-6-2-thermal-physics', level: 'Y13', chunkKey: 'thermal' },
      { topicId: 'alevel-sec7-fields-consequences', subtopicId: 'alevel-3-7-3-electric-fields', level: 'Y13', chunkKey: 'fields' },
      { topicId: 'alevel-sec7-fields-consequences', subtopicId: 'alevel-3-7-5-magnetic-fields-induction-ac', level: 'Y13', chunkKey: 'em-induction' },
      { topicId: 'alevel-sec8-nuclear-physics', subtopicId: 'alevel-3-8-nuclear-decay-energy', level: 'Y13', chunkKey: 'quantum-nuclear' },
      { topicId: 'alevel-options-9-13', subtopicId: 'alevel-3-9-astrophysics', level: 'Y13', chunkKey: 'grav-astro' },
      { topicId: 'alevel-options-9-13', subtopicId: 'alevel-3-11-engineering-physics', level: 'Y13', chunkKey: 'mechanics' },
    ];
    let seq = 0;
    for (const spec of specs) {
      for (let i = 0; i < 8; i += 1) {
        seq += 1;
        rows.push({
          id: `pdf-al-m-${seq}`,
          syllabi: [{ syllabus: 'alevel', level: spec.level, topicId: spec.topicId, subtopicId: spec.subtopicId }],
          format: 'mcq',
          difficulty: 'standard',
          visualFamily: spec.chunkKey,
          totalMarks: 1,
          hasSvg: true,
          chunkKey: spec.chunkKey,
          conceptId: spec.subtopicId,
          familyGroupKey: `pdf-fam-m-${spec.subtopicId}-${seq}`,
          questionStyle: i % 2 === 0 ? 'qualitative' : 'calculation',
        });
      }
      for (let i = 0; i < 6; i += 1) {
        seq += 1;
        rows.push({
          id: `pdf-al-s-${seq}`,
          syllabi: [{ syllabus: 'alevel', level: spec.level, topicId: spec.topicId, subtopicId: spec.subtopicId }],
          format: 'structured',
          difficulty: 'standard',
          visualFamily: spec.chunkKey,
          totalMarks: i === 5 ? 5 : 6,
          hasSvg: true,
          chunkKey: spec.chunkKey,
          conceptId: spec.subtopicId,
          familyGroupKey: `pdf-fam-s-${spec.subtopicId}-${seq}`,
          questionStyle:
            (i === 0 || i === 5) && spec.topicId !== 'alevel-options-9-13'
              ? 'experimental'
              : 'calculation',
        });
      }
    }

    const fullManifest: PublicBankManifest = buildPublicBankManifest(
      rows,
      '2026-11-21T00:00:00.000Z'
    );
    const getSub = (row: PublicQuestionIndexRow) =>
      row.syllabi.find((t) => t.syllabus === 'alevel')!.subtopicId!;

    const p1Draft = buildExamPaperDraft(fullManifest, {
      syllabus: 'alevel',
      level: 'Y12',
      presetId: 'alevel-a2-paper1-official',
      formatMode: 'mixed',
      mcqCount: 25,
      structuredCount: 10,
      difficultyMix: 'exam-mix',
      seed: 2026,
    });
    expect(p1Draft.durationMinutes).toBe(120);
    expect(p1Draft.level).toBe('Y13');
    expect(p1Draft.totalMarks).toBe(85);
    expect(new Set(p1Draft.questionRows.map((r) => r.familyGroupKey)).size).toBe(35);
    expect(p1Draft.questionRows.some((r) => getSub(r) === 'alevel-3-6-1-periodic-motion-shm')).toBe(true);
    expect(p1Draft.questionRows.every((r) => ALEVEL_PAPER1_SUBTOPIC_IDS.includes(getSub(r)))).toBe(true);

    const p2Draft = buildExamPaperDraft(fullManifest, {
      syllabus: 'alevel',
      level: 'Y12',
      presetId: 'alevel-a2-paper2-official',
      formatMode: 'mixed',
      mcqCount: 25,
      structuredCount: 10,
      difficultyMix: 'exam-mix',
      seed: 2026,
    });
    expect(p2Draft.durationMinutes).toBe(120);
    expect(p2Draft.level).toBe('Y13');
    expect(p2Draft.totalMarks).toBe(85);
    expect(new Set(p2Draft.questionRows.map((r) => r.familyGroupKey)).size).toBe(35);
    expect(p2Draft.questionRows.some((r) => getSub(r) === 'alevel-3-6-2-thermal-physics')).toBe(true);
    expect(p2Draft.questionRows.every((r) => ALEVEL_PAPER2_SUBTOPIC_IDS.includes(getSub(r)))).toBe(true);

    const p3Draft = buildExamPaperDraft(fullManifest, {
      syllabus: 'alevel',
      level: 'Y13',
      presetId: 'alevel-a2-paper3-official',
      formatMode: 'structured',
      mcqCount: 0,
      structuredCount: 14,
      difficultyMix: 'exam-mix',
      topicIds: ['alevel-3-11-engineering-physics'],
      seed: 2026,
    });
    expect(p3Draft.durationMinutes).toBe(120);
    expect(p3Draft.mcqRows).toHaveLength(0);
    expect(p3Draft.structuredRows).toHaveLength(14);
    expect(p3Draft.totalMarks).toBe(80);
    expect(new Set(p3Draft.questionRows.map((r) => r.familyGroupKey)).size).toBe(14);
    const p3OptionRows = p3Draft.structuredRows.filter((r) =>
      ALEVEL_OPTION_SUBTOPIC_IDS.includes(getSub(r))
    );
    expect(p3OptionRows).toHaveLength(6);
    expect(p3OptionRows.every((r) => getSub(r) === 'alevel-3-11-engineering-physics')).toBe(true);

    // Paper 3 swap works reliably when draft.topicIds holds an Option subtopicId (e.g. alevel-3-11-engineering-physics)!
    const extraOptRow: PublicQuestionIndexRow = {
      id: 'pdf-al-s-extra-eng',
      syllabi: [
        {
          syllabus: 'alevel',
          level: 'Y13',
          topicId: 'alevel-options-9-13',
          subtopicId: 'alevel-3-11-engineering-physics',
        },
      ],
      format: 'structured',
      difficulty: 'standard',
      visualFamily: 'mechanics',
      totalMarks: 6,
      hasSvg: true,
      chunkKey: 'mechanics',
      conceptId: 'alevel-3-11-engineering-physics',
      familyGroupKey: 'pdf-fam-s-extra-eng-unique',
      questionStyle: 'calculation',
    };
    const swapManifest = buildPublicBankManifest(
      [...rows, extraOptRow],
      '2026-11-21T00:00:00.000Z'
    );
    const optIndex = p3Draft.questionRows.findIndex(
      (r) => getSub(r) === 'alevel-3-11-engineering-physics'
    );
    expect(optIndex).toBeGreaterThanOrEqual(0);
    const swappedP3 = swapQuestionInDraft(swapManifest, p3Draft, optIndex, 9001);
    expect(swappedP3).not.toBeNull();
    expect(swappedP3!.questionRows[optIndex].id).toBe('pdf-al-s-extra-eng');

    // Option-specific Data Sheet selection prints THAT Option's equations (3.11 / 3.12 / 3.13), NOT 3.9/3.10!
    const engGroups = selectBookletEquationsForPaper(
      'alevel',
      'Y13',
      ['alevel-options-9-13'],
      6,
      ['alevel-3-11-engineering-physics']
    );
    expect(engGroups).toHaveLength(1);
    expect(engGroups[0].topicCode).toBe('3.11');
    expect(engGroups[0].equations.some((eq) => eq.latex.includes('COP'))).toBe(true);
    expect(engGroups[0].equations.some((eq) => eq.latex.includes('R_{\\text{s}}'))).toBe(false);

    const tpGroups = selectBookletEquationsForPaper(
      'alevel',
      'Y13',
      ['alevel-3-12-turning-points'],
      6
    );
    expect(tpGroups).toHaveLength(1);
    expect(tpGroups[0].topicCode).toBe('3.12');
    expect(tpGroups[0].equations.some((eq) => eq.latex.includes('6\\pi\\eta'))).toBe(true);

    const elecGroups = selectBookletEquationsForPaper(
      'alevel',
      'Y13',
      ['alevel-options-9-13'],
      6,
      ['alevel-3-13-electronics']
    );
    expect(elecGroups).toHaveLength(1);
    expect(elecGroups[0].topicCode).toBe('3.13');
    expect(elecGroups[0].equations.some((eq) => eq.latex.includes('A_{\\text{OL}}'))).toBe(true);
    expect(elecGroups[0].equations.some((eq) => eq.latex.includes('f_0 = \\frac{1}{2\\pi\\sqrt{LC}}'))).toBe(true);
  });

  it('exposes all 6 official IB Physics 2025 PDF presets, cover metadata, Paper 1B swap isolation, official durations, and full IB Data Booklet coverage with 0 KaTeX errors', () => {
    const ibPresets = getExamPaperPresetsForSyllabus('ib');
    const sl1 = ibPresets.find((p) => p.id === 'ib-sl-paper1-official');
    const hl1 = ibPresets.find((p) => p.id === 'ib-hl-paper1-official');
    const sl1b = ibPresets.find((p) => p.id === 'ib-sl-paper1b-official');
    const hl1b = ibPresets.find((p) => p.id === 'ib-hl-paper1b-official');
    const sl2 = ibPresets.find((p) => p.id === 'ib-sl-paper2-official');
    const hl2 = ibPresets.find((p) => p.id === 'ib-hl-paper2-official');

    expect(sl1).toMatchObject({
      formatMode: 'mixed',
      level: 'SL',
      mcqCount: 25,
      structuredCount: 4,
      targetTotalMarks: 45,
      durationMinutes: 90,
    });
    expect(hl1).toMatchObject({
      formatMode: 'mixed',
      level: 'HL',
      mcqCount: 40,
      structuredCount: 4,
      targetTotalMarks: 60,
      durationMinutes: 120,
    });
    expect(sl1b).toMatchObject({
      formatMode: 'structured',
      level: 'SL',
      mcqCount: 0,
      structuredCount: 4,
      targetTotalMarks: 20,
      durationMinutes: 45,
    });
    expect(hl1b).toMatchObject({
      formatMode: 'structured',
      level: 'HL',
      mcqCount: 0,
      structuredCount: 4,
      targetTotalMarks: 20,
      durationMinutes: 45,
    });
    expect(sl2).toMatchObject({
      formatMode: 'structured',
      level: 'SL',
      mcqCount: 0,
      structuredCount: 10,
      targetTotalMarks: 55,
      durationMinutes: 90,
    });
    expect(hl2).toMatchObject({
      formatMode: 'structured',
      level: 'HL',
      mcqCount: 0,
      structuredCount: 16,
      targetTotalMarks: 90,
      durationMinutes: 150,
    });

    // Official IB cover metadata checks
    const sl1Meta = getSyllabusExamMetadata(
      'ib',
      'SL',
      { mcqCount: 25, structuredCount: 4, totalMarks: 45 },
      true,
      'ib-sl-paper1-official'
    );
    expect(sl1Meta.materials).toContain('A calculator is required for this paper.');
    expect(sl1Meta.materials).toContain(
      'SixthPhysics Unofficial Quick-Reference Sheet (IB 2025 conventions)'
    );
    expect(sl1Meta.sectionATitle).toBe('Section A (Paper 1A — Multiple Choice)');
    expect(sl1Meta.sectionBTitle).toBe('Section B (Paper 1B — Data-Based & Experimental)');
    expect(
      sl1Meta.instructions.some((line) =>
        line.includes('Paper 1A and Paper 1B are to be completed together without interruption')
      )
    ).toBe(true);
    expect(
      sl1Meta.instructions.some((line) =>
        line.includes('No marks are deducted for incorrect answers')
      )
    ).toBe(true);

    const sl2Meta = getSyllabusExamMetadata(
      'ib',
      'SL',
      { mcqCount: 0, structuredCount: 10, totalMarks: 55 },
      true,
      'ib-sl-paper2-official'
    );
    expect(sl2Meta.specSubtitle).toContain('55 marks');
    expect(sl2Meta.specSubtitle).toContain('1 hour 30 minutes');

    // Synthetic full IB 2025 bank including ghosts & HL-only v_orbital traps
    const ibRows: PublicQuestionIndexRow[] = [];
    const ibSpecs: Array<{
      topicId: string;
      subtopicId: string;
      level: 'SL' | 'HL';
      chunkKey: PublicQuestionIndexRow['chunkKey'];
    }> = [
      { topicId: 'ib-tools', subtopicId: 'ib-tools-measurement-uncertainties', level: 'SL', chunkKey: 'graphs' },
      { topicId: 'ib-theme-a', subtopicId: 'ib-a1-kinematics', level: 'SL', chunkKey: 'mechanics' },
      { topicId: 'ib-theme-a', subtopicId: 'ib-a2-forces-momentum', level: 'SL', chunkKey: 'mechanics' },
      { topicId: 'ib-theme-a', subtopicId: 'ib-a3-work-energy-power', level: 'SL', chunkKey: 'mechanics' },
      { topicId: 'ib-theme-a', subtopicId: 'ib-a4-rigid-body-mechanics', level: 'HL', chunkKey: 'mechanics' },
      { topicId: 'ib-theme-a', subtopicId: 'ib-a5-galilean-special-relativity', level: 'HL', chunkKey: 'quantum-nuclear' },
      { topicId: 'ib-theme-b', subtopicId: 'ib-b1-thermal-energy-transfers', level: 'SL', chunkKey: 'thermal' },
      { topicId: 'ib-theme-b', subtopicId: 'ib-b4-thermodynamics', level: 'HL', chunkKey: 'thermal' },
      { topicId: 'ib-theme-b', subtopicId: 'ib-b5-current-circuits', level: 'SL', chunkKey: 'circuits' },
      { topicId: 'ib-theme-c', subtopicId: 'ib-c1-shm', level: 'SL', chunkKey: 'optics-shm' },
      { topicId: 'ib-theme-c', subtopicId: 'ib-c3-wave-phenomena', level: 'SL', chunkKey: 'waves' },
      { topicId: 'ib-theme-d', subtopicId: 'ib-d1-gravitational-fields', level: 'SL', chunkKey: 'grav-astro' },
      { topicId: 'ib-theme-d', subtopicId: 'ib-d2-electric-magnetic-fields', level: 'SL', chunkKey: 'fields' },
      { topicId: 'ib-theme-d', subtopicId: 'ib-d4-induction', level: 'HL', chunkKey: 'em-induction' },
      { topicId: 'ib-theme-e', subtopicId: 'ib-e2-quantum-physics', level: 'HL', chunkKey: 'quantum-nuclear' },
      { topicId: 'ib-theme-e', subtopicId: 'ib-e3-radioactive-decay', level: 'SL', chunkKey: 'quantum-nuclear' },
      { topicId: 'ib-theme-e', subtopicId: 'ib-e4-fission', level: 'SL', chunkKey: 'quantum-nuclear' },
      { topicId: 'ib-theme-e', subtopicId: 'ib-e5-fusion-stars', level: 'SL', chunkKey: 'grav-astro' },
    ];
    let seq = 0;
    for (const spec of ibSpecs) {
      for (let i = 0; i < 4; i += 1) {
        seq += 1;
        ibRows.push({
          id: `ib-syn-m-${seq}`,
          syllabi: [{ syllabus: 'ib', level: spec.level, topicId: spec.topicId, subtopicId: spec.subtopicId }],
          format: 'mcq',
          difficulty: 'standard',
          visualFamily: spec.chunkKey,
          totalMarks: 1,
          hasSvg: true,
          chunkKey: spec.chunkKey,
          conceptId: spec.subtopicId,
          familyGroupKey: `ib-fam-m-${spec.subtopicId}-${seq}`,
          questionStyle: i % 2 === 0 ? 'qualitative' : 'calculation',
        });
      }
      for (const mk of [4, 5, 6]) {
        seq += 1;
        ibRows.push({
          id: `ib-syn-s-${seq}`,
          syllabi: [{ syllabus: 'ib', level: spec.level, topicId: spec.topicId, subtopicId: spec.subtopicId }],
          format: 'structured',
          difficulty: 'standard',
          visualFamily: spec.chunkKey,
          totalMarks: mk,
          hasSvg: true,
          chunkKey: spec.chunkKey,
          conceptId: spec.subtopicId,
          familyGroupKey: `ib-fam-s-${spec.subtopicId}-${seq}`,
          questionStyle: spec.topicId === 'ib-tools' ? 'experimental' : 'calculation',
        });
      }
    }
    // Add extra Paper 1B experimental items for swap isolation verification
    for (let i = 0; i < 4; i += 1) {
      seq += 1;
      ibRows.push({
        id: `ib-syn-p1b-extra-${i}`,
        syllabi: [
          {
            syllabus: 'ib',
            level: 'SL',
            topicId: 'ib-tools',
            subtopicId: 'ib-tools-measurement-uncertainties',
          },
        ],
        format: 'structured',
        difficulty: 'standard',
        visualFamily: 'graphs',
        totalMarks: i === 0 ? 4 : i === 3 ? 6 : 5,
        hasSvg: true,
        chunkKey: 'graphs',
        conceptId: 'uncertainties-error-propagation',
        familyGroupKey: `ib-paper1b-error-bar-${i}`,
        questionStyle: 'experimental',
      });
    }
    // Inject retired 2016 ghost + HL-only v_orbital mis-tagged SL to confirm hard guards
    ibRows.push(
      {
        id: 'ib-ghost-hubble',
        syllabi: [{ syllabus: 'ib', level: 'SL', topicId: 'ib-theme-e', subtopicId: 'ib-e5-fusion-stars' }],
        format: 'mcq',
        difficulty: 'standard',
        visualFamily: 'grav-astro',
        totalMarks: 1,
        hasSvg: false,
        chunkKey: 'grav-astro',
        conceptId: 'cosmology-hubble-law',
        familyGroupKey: 'cosmology-hubble-law::cosmological-redshift-hubble-expansion',
      },
      {
        id: 'ib-hl-vorb-trap',
        syllabi: [{ syllabus: 'ib', level: 'SL', topicId: 'ib-theme-d', subtopicId: 'ib-d1-gravitational-fields' }],
        format: 'mcq',
        difficulty: 'standard',
        visualFamily: 'grav-astro',
        totalMarks: 1,
        hasSvg: false,
        chunkKey: 'grav-astro',
        conceptId: 'gravitational-potential-orbits',
        familyGroupKey: 'gravitational-potential-orbits::circular-orbit-velocity-and-kepler',
      }
    );

    const ibManifest: PublicBankManifest = buildPublicBankManifest(
      ibRows,
      '2026-11-22T00:00:00.000Z'
    );

    // SL Paper 1 (1A + 1B): enforces SL even when called with level 'HL', 45 marks, 90 min, 0 ghosts, 0 HL subtopics
    const sl1Draft = buildExamPaperDraft(ibManifest, {
      syllabus: 'ib',
      level: 'HL',
      presetId: 'ib-sl-paper1-official',
      formatMode: 'mixed',
      mcqCount: 25,
      structuredCount: 4,
      difficultyMix: 'exam-mix',
      seed: 2025,
    });
    expect(sl1Draft.level).toBe('SL');
    expect(sl1Draft.durationMinutes).toBe(90);
    expect(sl1Draft.mcqRows).toHaveLength(25);
    expect(sl1Draft.structuredRows).toHaveLength(4);
    expect(sl1Draft.totalMarks).toBe(45);
    expect(sl1Draft.questionRows.every((r) => r.id !== 'ib-ghost-hubble' && r.id !== 'ib-hl-vorb-trap')).toBe(true);
    expect(
      sl1Draft.questionRows.every((r) =>
        r.syllabi.every((t) => !IB_HL_ONLY_SUBTOPIC_IDS.includes(t.subtopicId ?? ''))
      )
    ).toBe(true);
    expect(sl1Draft.structuredRows.every((r) => isIbPaper1bEligible(r))).toBe(true);

    // Swapping a Paper 1B slot on ib-sl-paper1-official keeps Paper 1B eligibility AND preserves 90 min duration!
    const p1bIdx = sl1Draft.questionRows.findIndex((r) => r.format === 'structured');
    expect(p1bIdx).toBeGreaterThanOrEqual(0);
    const swappedP1 = swapQuestionInDraft(ibManifest, sl1Draft, p1bIdx, 999);
    expect(swappedP1).not.toBeNull();
    expect(swappedP1!.durationMinutes).toBe(90);
    expect(isIbPaper1bEligible(swappedP1!.questionRows[p1bIdx])).toBe(true);
    const removedP1 = removeQuestionFromDraft(sl1Draft, 0);
    expect(removedP1.durationMinutes).toBe(90);

    // HL Paper 1 (1A + 1B): cumulative HL, 40 MCQ + 4 P1B = 60 marks, 120 min
    const hl1Draft = buildExamPaperDraft(ibManifest, {
      syllabus: 'ib',
      level: 'SL',
      presetId: 'ib-hl-paper1-official',
      formatMode: 'mixed',
      mcqCount: 40,
      structuredCount: 4,
      difficultyMix: 'exam-mix',
      seed: 2025,
    });
    expect(hl1Draft.level).toBe('HL');
    expect(hl1Draft.durationMinutes).toBe(120);
    expect(hl1Draft.mcqRows).toHaveLength(40);
    expect(hl1Draft.structuredRows).toHaveLength(4);
    expect(hl1Draft.totalMarks).toBe(60);

    // SL Paper 2 (55m, 90 min) & HL Paper 2 (90m, 150 min)
    const sl2Draft = buildExamPaperDraft(ibManifest, {
      syllabus: 'ib',
      level: 'HL',
      presetId: 'ib-sl-paper2-official',
      formatMode: 'structured',
      mcqCount: 0,
      structuredCount: 10,
      difficultyMix: 'exam-mix',
      seed: 2025,
    });
    expect(sl2Draft.level).toBe('SL');
    expect(sl2Draft.durationMinutes).toBe(90);
    expect(sl2Draft.totalMarks).toBe(55);

    const hl2Draft = buildExamPaperDraft(ibManifest, {
      syllabus: 'ib',
      level: 'SL',
      presetId: 'ib-hl-paper2-official',
      formatMode: 'structured',
      mcqCount: 0,
      structuredCount: 16,
      difficultyMix: 'exam-mix',
      seed: 2025,
    });
    expect(hl2Draft.level).toBe('HL');
    expect(hl2Draft.durationMinutes).toBe(150);
    expect(hl2Draft.totalMarks).toBe(90);

    // IB Data Booklet round-robin coverage: full IB HL paper prints A.1-E.5 without truncation
    const allIbTopicIds = IB_PHYSICS_SYLLABUS.topics.map((t) => t.id);
    const fullIbBooklet = selectBookletEquationsForPaper('ib', 'HL', allIbTopicIds);
    const allPrintedIds = new Set(
      fullIbBooklet.flatMap((g) => g.equations.map((eq) => eq.id))
    );
    for (const requiredEqId of [
      'ib-a2-weight',
      'ib-a4-rot-suvat-avg',
      'ib-b1-kelvin',
      'ib-b3-combined-gas',
      'ib-b4-delta-u',
      'ib-b5-series-parallel-iv',
      'ib-b5-cell-emf',
      'ib-c1-hl-kinematics-energy',
      'ib-d1-hl-potential-orbits',
      'ib-d2-hl-potential',
      'ib-e2-compton',
      'ib-e5-parallax-luminosity',
    ]) {
      expect(allPrintedIds.has(requiredEqId)).toBe(true);
    }
    expect(allPrintedIds.has('ib-b5-emf-divider')).toBe(false);
    expect(allPrintedIds.has('ib-e2-heisenberg')).toBe(false);
    expect(allPrintedIds.has('ib-e5-hl-cosmology')).toBe(false);

    // Tight cap (5) on Theme A HL round-robins across all 5 subtopics A.1..A.5!
    const cappedThemeA = selectBookletEquationsForPaper('ib', 'HL', ['ib-theme-a'], 5);
    expect(cappedThemeA).toHaveLength(1);
    const subPrefixes = new Set(
      cappedThemeA[0].equations.map((eq) => eq.id.split('-').slice(0, 2).join('-'))
    );
    expect(subPrefixes).toEqual(new Set(['ib-a1', 'ib-a2', 'ib-a3', 'ib-a4', 'ib-a5']));

    // 0 .katex-error across EVERY IB equation, IB constant, and IB reference note!
    for (const topic of IB_PHYSICS_SYLLABUS.topics) {
      for (const sub of topic.subtopics) {
        for (const eq of sub.equations) {
          expect(renderLatexToHtml(eq.latex)).not.toContain('katex-error');
        }
      }
    }
    for (const constant of IB_DATA_BOOKLET_CONSTANTS) {
      expect(renderLatexToHtml(constant.symbolLatex)).not.toContain('katex-error');
      const renderedVal = renderToStaticMarkup(
        React.createElement(MathText, {
          text: `${constant.valueText} ${constant.siUnit}`,
        })
      );
      expect(renderedVal).not.toContain('katex-error');
    }
    for (const note of IB_DATA_BOOKLET_REFERENCE_NOTES) {
      const renderedNote = renderToStaticMarkup(
        React.createElement(MathText, { text: note.summary })
      );
      expect(renderedNote).not.toContain('katex-error');
    }
  });
});
