import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExamPaperSheet } from '@/components/sixthphysics/exam-paper-sheet';
import { PdfPaperStudio } from '@/components/sixthphysics/pdf-paper-studio';
import { TopNav } from '@/components/sixthphysics/top-nav';
import {
  buildExamPaperDraft,
  createDefaultExamPaperOptions,
  getFallbackManifest,
  getFallbackQuestions,
  type PublicBankItem,
} from '@/lib/sixthphysics-web';

describe('ExamPaperSheet and PdfPaperStudio components', () => {
  const manifest = getFallbackManifest();
  const fallbackItems = getFallbackQuestions();
  const itemsById: Record<string, PublicBankItem> = Object.fromEntries(
    fallbackItems.map((item) => [item.id, item])
  );

  it('renders an authentic IB Physics Question Paper + Mark Scheme with zero KaTeX errors', () => {
    const draft = buildExamPaperDraft(manifest, {
      syllabus: 'ib',
      level: 'all',
      formatMode: 'mixed',
      mcqCount: 3,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 1001,
    });
    const options = createDefaultExamPaperOptions('ib', 'HL', 'mixed');

    const html = renderToStaticMarkup(
      <ExamPaperSheet
        draft={draft}
        itemsById={itemsById}
        options={options}
        mode="both"
      />
    );

    expect(html).toContain('Candidate session number');
    expect(html).toContain('Instructions to candidates');
    expect(html).toContain('Multiple-Choice Answer Grid');
    expect(html).toContain('End of Examination Paper');
    expect(html).toContain('Examiner Mark Scheme');
    expect(html).toContain('Quick Answer Key');
    expect(html).toContain(draft.paperCode);
    expect(html).not.toContain('katex-error');
  });

  it('renders UK A-Level cover with For Examiner Use table and g = 9.81', () => {
    const draft = buildExamPaperDraft(manifest, {
      syllabus: 'alevel',
      level: 'all',
      formatMode: 'mixed',
      mcqCount: 2,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 2002,
    });
    const options = createDefaultExamPaperOptions('alevel', 'Y13', 'mixed');

    const html = renderToStaticMarkup(
      <ExamPaperSheet
        draft={draft}
        itemsById={itemsById}
        options={options}
        mode="paper"
      />
    );

    expect(html).toContain('Please write clearly in block capitals.');
    expect(html).toContain('For Examiner&#x27;s Use');
    expect(html).toContain('9.81');
    // All AQA Data Sheet v1.7 constants render (NOT sliced at 14: Stefan σ & Wien α must appear!)
    expect(html).toContain('Stefan constant');
    expect(html).toContain('Wien constant');
    expect(html).toContain('H m⁻¹');
    expect(html).toContain('surface area of sphere = 4πr');
    expect(html).not.toContain('Examiner Mark Scheme');
    expect(html).not.toContain('katex-error');
  });

  it('renders official AQA 7408/1 PDF with Structured Section A FIRST, MCQ Section B SECOND, continuous numbering, and Paper 3 Option 3.13 equations', () => {
    const structItem: PublicBankItem = {
      id: 'aqa-p1-struct-1',
      syllabi: [
        {
          syllabus: 'alevel',
          level: 'Y13',
          topicId: 'alevel-sec6-further-mechanics-thermal',
          subtopicId: 'alevel-3-6-1-periodic-motion-shm',
        },
      ],
      format: 'structured',
      difficulty: 'standard',
      visualFamily: 'optics-shm',
      stem: 'A mass-spring oscillator performs SHM with amplitude 0.040 m.',
      parts: [
        {
          partId: 'a',
          prompt: 'Calculate the maximum acceleration.',
          marks: 3,
          expectedAnswer: '4.0 m s⁻²',
          workingSteps: ['a_max = ω²A = 4.0 m s⁻²'],
        },
      ],
      workedSolution: 'a_max = ω²A = 4.0 m s⁻².',
      markScheme: [{ partId: 'a', code: 'A1', criterion: '4.0 m s⁻²', marks: 3 }],
      totalMarks: 3,
      conceptId: 'simple-harmonic-motion',
      familyGroupKey: 'shm::aqa-p1-struct-1',
    };
    const mcqItem: PublicBankItem = {
      id: 'aqa-p1-mcq-1',
      syllabi: [
        {
          syllabus: 'alevel',
          level: 'Y12',
          topicId: 'alevel-sec3-waves',
          subtopicId: 'alevel-3-3-1-progressive-stationary-waves',
        },
      ],
      format: 'mcq',
      difficulty: 'standard',
      visualFamily: 'waves',
      stem: 'Which quantity is constant across all points between two adjacent nodes?',
      options: [
        { label: 'A', text: 'Phase', isCorrect: true },
        { label: 'B', text: 'Amplitude', isCorrect: false },
        { label: 'C', text: 'Maximum speed', isCorrect: false },
        { label: 'D', text: 'Displacement', isCorrect: false },
      ],
      correctOptionIndex: 0,
      workedSolution: 'All particles between adjacent nodes oscillate in phase.',
      markScheme: [{ code: 'A1', criterion: 'A (Phase)', marks: 1 }],
      totalMarks: 1,
      conceptId: 'standing-waves-harmonics',
      familyGroupKey: 'waves::aqa-p1-mcq-1',
    };

    const aqaP1Draft = {
      draftId: 'pdf-alevel-aqa1',
      paperCode: 'SP-AL74-AQA1',
      syllabus: 'alevel' as const,
      level: 'Y13',
      presetId: 'alevel-a2-paper1-official',
      formatMode: 'mixed' as const,
      difficultyMix: 'exam-mix' as const,
      topicIds: [],
      seed: 1,
      questionRows: [
        {
          id: structItem.id,
          syllabi: structItem.syllabi,
          format: 'structured' as const,
          difficulty: 'standard' as const,
          visualFamily: 'optics-shm',
          totalMarks: 3,
          hasSvg: false,
          chunkKey: 'optics-shm' as const,
          conceptId: structItem.conceptId,
          familyGroupKey: structItem.familyGroupKey,
        },
        {
          id: mcqItem.id,
          syllabi: mcqItem.syllabi,
          format: 'mcq' as const,
          difficulty: 'standard' as const,
          visualFamily: 'waves',
          totalMarks: 1,
          hasSvg: false,
          chunkKey: 'waves' as const,
          conceptId: mcqItem.conceptId,
          familyGroupKey: mcqItem.familyGroupKey,
        },
      ],
      mcqRows: [
        {
          id: mcqItem.id,
          syllabi: mcqItem.syllabi,
          format: 'mcq' as const,
          difficulty: 'standard' as const,
          visualFamily: 'waves',
          totalMarks: 1,
          hasSvg: false,
          chunkKey: 'waves' as const,
          conceptId: mcqItem.conceptId,
          familyGroupKey: mcqItem.familyGroupKey,
        },
      ],
      structuredRows: [
        {
          id: structItem.id,
          syllabi: structItem.syllabi,
          format: 'structured' as const,
          difficulty: 'standard' as const,
          visualFamily: 'optics-shm',
          totalMarks: 3,
          hasSvg: false,
          chunkKey: 'optics-shm' as const,
          conceptId: structItem.conceptId,
          familyGroupKey: structItem.familyGroupKey,
        },
      ],
      totalMarks: 4,
      mcqMarks: 1,
      structuredMarks: 3,
      durationMinutes: 120,
      autoDuration: false,
      estimatedPaperPages: 4,
      createdAt: '2026-11-21T16:00:00.000Z',
    };

    const aqaHtml = renderToStaticMarkup(
      <ExamPaperSheet
        draft={aqaP1Draft}
        itemsById={{
          [structItem.id]: structItem,
          [mcqItem.id]: mcqItem,
        }}
        options={createDefaultExamPaperOptions('alevel', 'Y13', 'mixed')}
        mode="both"
      />
    );

    // Structured Section A MUST render BEFORE MCQ Section B in both Question Paper and Mark Scheme
    const secAHeadingIdx = aqaHtml.indexOf('Section A — Short &amp; Long Structured Questions');
    const secBHeadingIdx = aqaHtml.indexOf('Section B — Multiple-Choice Questions');
    expect(secAHeadingIdx).toBeGreaterThan(-1);
    expect(secBHeadingIdx).toBeGreaterThan(secAHeadingIdx);

    // Continuous numbering: Structured is Question 1, MCQ is Question 2 (cover table & mark scheme match!)
    expect(aqaHtml).toContain('Total for Question 1');
    expect(aqaHtml).toContain('Sec B (2–2)');
    expect(aqaHtml).toContain('Q2. Correct answer: A');
    expect(aqaHtml).not.toContain('katex-error');

    // Paper 3 Option 3.13 Data Sheet prints Option 3.13 Electronics equations (NOT 3.9/3.10!)
    const elecItem: PublicBankItem = {
      ...structItem,
      id: 'aqa-p3-elec-1',
      syllabi: [
        {
          syllabus: 'alevel',
          level: 'Y13',
          topicId: 'alevel-options-9-13',
          subtopicId: 'alevel-3-13-electronics',
        },
      ],
      stem: 'An inverting operational amplifier uses Rf = 100 kΩ and Rin = 10 kΩ.',
      familyGroupKey: 'electronics::aqa-p3-elec-1',
    };
    const p3Draft = {
      ...aqaP1Draft,
      presetId: 'alevel-a2-paper3-official',
      formatMode: 'structured' as const,
      topicIds: ['alevel-3-13-electronics'],
      questionRows: [
        {
          id: elecItem.id,
          syllabi: elecItem.syllabi,
          format: 'structured' as const,
          difficulty: 'standard' as const,
          visualFamily: 'circuits',
          totalMarks: 3,
          hasSvg: false,
          chunkKey: 'circuits' as const,
          conceptId: elecItem.conceptId,
          familyGroupKey: elecItem.familyGroupKey,
        },
      ],
      mcqRows: [],
      structuredRows: [
        {
          id: elecItem.id,
          syllabi: elecItem.syllabi,
          format: 'structured' as const,
          difficulty: 'standard' as const,
          visualFamily: 'circuits',
          totalMarks: 3,
          hasSvg: false,
          chunkKey: 'circuits' as const,
          conceptId: elecItem.conceptId,
          familyGroupKey: elecItem.familyGroupKey,
        },
      ],
      mcqMarks: 0,
      structuredMarks: 3,
      totalMarks: 3,
    };
    const p3Html = renderToStaticMarkup(
      <ExamPaperSheet
        draft={p3Draft}
        itemsById={{ [elecItem.id]: elecItem }}
        options={createDefaultExamPaperOptions('alevel', 'Y13', 'structured')}
        mode="paper"
      />
    );
    expect(p3Html).toContain('LC resonant frequency and Q-factor');
    expect(p3Html).toContain('AM and FM communication bandwidth');
    expect(p3Html).not.toContain('Schwarzschild radius');
    expect(p3Html).not.toContain('katex-error');
  });

  it('renders NCUK IFYPH005 cover table and standalone Mark Scheme mode cleanly', () => {
    const draft = buildExamPaperDraft(manifest, {
      syllabus: 'ncuk',
      level: 'all',
      formatMode: 'mixed',
      mcqCount: 2,
      structuredCount: 2,
      difficultyMix: 'exam-mix',
      seed: 3003,
    });
    const options = createDefaultExamPaperOptions('ncuk', 'IFY', 'mixed');

    const paperHtml = renderToStaticMarkup(
      <ExamPaperSheet
        draft={draft}
        itemsById={itemsById}
        options={options}
        mode="paper"
      />
    );
    expect(paperHtml).toContain('IFYPH005 PHYSICS');
    expect(paperHtml).toContain('Study Centre');

    const msHtml = renderToStaticMarkup(
      <ExamPaperSheet
        draft={draft}
        itemsById={itemsById}
        options={options}
        mode="markscheme"
      />
    );
    expect(msHtml).toContain('Examiner Mark Scheme');
    expect(msHtml).not.toContain('Study Centre');
    expect(msHtml).not.toContain('katex-error');
  });

  it('renders PdfPaperStudio and TopNav PDF paper tab cleanly', () => {
    const studioHtml = renderToStaticMarkup(
      <PdfPaperStudio
        manifest={manifest}
        activeSyllabus="ib"
        activeLevel="HL"
        topics={manifest.syllabi.ib.topics}
      />
    );
    expect(studioHtml).toContain('Exam-style PDF mock paper maker');
    expect(studioHtml).toContain('Save Question Paper PDF');
    expect(studioHtml).toContain('Mark Scheme PDF');
    expect(studioHtml).toContain('Full Pack');
    expect(studioHtml).toContain('Quick templates');

    const navHtml = renderToStaticMarkup(
      <TopNav
        activeSyllabus="ib"
        activeLevel="HL"
        workspaceMode="pdf"
        totalBankItems={7643}
        theme="light"
        onSelectSyllabus={() => {}}
        onSelectLevel={() => {}}
        onSelectWorkspaceMode={() => {}}
        onOpenFormulaDrawer={() => {}}
        onToggleTheme={() => {}}
      />
    );
    expect(navHtml).toContain('PDF');
    expect(navHtml).toContain('paper');
  });
});
