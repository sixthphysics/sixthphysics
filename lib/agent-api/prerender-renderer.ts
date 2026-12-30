/**
 * Build-time & local-CLI pre-renderer for SixthPhysics Agent API.
 *
 * NEVER imported by the Cloudflare Worker bundle! Uses `katex` (`output: "mathml"`),
 * `math-text-core.ts` (handles both `$...$` LaTeX and the 53.2% plain-text `_`/`^`
 * physics subscripts), `svg-figure-core.ts` (strict XSS/SSRF sanitizer + typesetting
 * + auto-framing with `__SP_SCOPE__` placeholder), and `formula-reference.ts`
 * (SixthPhysics Domain 01-08 equation grouping).
 */

import katex from 'katex';

import {
  ALEVEL_DATA_BOOKLET_REFERENCE_NOTES,
  IB_DATA_BOOKLET_REFERENCE_NOTES,
  SIXTHPHYSICS_FORMULA_DOMAINS,
  SYLLABUS_CATALOGUES,
  SYLLABUS_CONSTANTS,
  getSixthPhysicsDomainIdForSubtopic,
} from '@/lib/sixthphysics-web/formula-reference';
import {
  polishPhysicsProse,
  splitLatexSegments,
  tokenizePlainPhysics,
} from '@/lib/sixthphysics-web/math-text-core';
import {
  prepareSvgFigureParts,
  sanitizeSvgMarkup,
} from '@/lib/sixthphysics-web/svg-figure-core';
import type { PublicBankItem, SyllabusId } from '@/lib/sixthphysics-web/types';
import { escapeHtml } from './html-paper-renderer';
import { BOARD_EXAM_METADATA } from './paper-assembler';
import type {
  AgentPreRenderedQuestionHtml,
  AgentPrebuiltFormulaEquation,
  AgentPrebuiltFormulaSheet,
} from './types';

export interface PrerenderStats {
  katexErrors: number;
  sanitizedSvgStrips: number;
}

const DOMAIN_INFO_BY_ID = new Map(
  SIXTHPHYSICS_FORMULA_DOMAINS.map((d) => [d.id, d]),
);

/**
 * Renders a single LaTeX string to self-contained native MathML via KaTeX,
 * stripping `<annotation encoding="application/x-tex">...</annotation>` so
 * raw TeX never leaks into accessible text or PDF copy-paste.
 */
export function renderLatexToMathml(
  latex: string,
  displayMode = false,
  stats?: PrerenderStats,
): string {
  const cleaned = latex.trim();
  if (!cleaned) return '';
  try {
    const html = katex.renderToString(cleaned, {
      displayMode,
      output: 'mathml',
      throwOnError: true,
      strict: false,
      trust: false,
    });
    return html.replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g, '');
  } catch {
    if (stats) stats.katexErrors += 1;
    try {
      const fallback = katex.renderToString(cleaned, {
        displayMode,
        output: 'mathml',
        throwOnError: false,
        strict: false,
        trust: false,
      });
      return fallback.replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g, '');
    } catch {
      return `<code>${escapeHtml(cleaned)}</code>`;
    }
  }
}

/**
 * Renders plain-physics prose (subscripts like `R_p`, `10^-3`, Unicode `⁻²`)
 * into strictly escaped HTML with `<sub>`/`<sup>` elements.
 */
export function renderPlainPhysicsToHtml(raw: string): string {
  if (!raw) return '';
  const polished = polishPhysicsProse(raw);
  const tokens = tokenizePlainPhysics(polished);
  let out = '';
  for (const tok of tokens) {
    switch (tok.type) {
      case 'text':
        out += escapeHtml(tok.text);
        break;
      case 'sci':
        out += `${escapeHtml(tok.prefix)}10<sup>${escapeHtml(tok.exponent)}</sup>`;
        break;
      case 'sub':
        out += `${escapeHtml(tok.base)}<sub>${escapeHtml(tok.sub)}</sub>`;
        break;
      case 'sup':
        out += `<sup>${escapeHtml(tok.sup)}</sup>`;
        break;
      case 'usub':
        out += `<sub>${escapeHtml(tok.sub)}</sub>`;
        break;
    }
  }
  return out;
}

/**
 * Renders rich SixthPhysics text (mixing `$...$`, `$$...$$`, `\frac`, and
 * legacy plain-text `_`/`^` physics notation) into self-contained HTML+MathML.
 */
export function renderPhysicsTextToHtml(
  raw: string,
  options: { block?: boolean; preserveLineBreaks?: boolean; stats?: PrerenderStats } = {},
): string {
  if (!raw) return '';
  const segments = splitLatexSegments(raw, options.block ?? false);
  let html = '';
  for (const seg of segments) {
    if (seg.kind === 'latex') {
      html += renderLatexToMathml(seg.latex, seg.displayMode, options.stats);
    } else {
      const rendered = renderPlainPhysicsToHtml(seg.value);
      html += options.preserveLineBreaks ? rendered.replace(/\n/g, '<br>') : rendered;
    }
  }
  return html;
}

function estimateLinesForPart(marks: number, prompt: string): number {
  const base = Math.max(3, Math.min(11, marks * 2 + 1));
  if (/\b(?:sketch|draw|plot|derive|show\s+that|explain\s+in\s+detail)\b/i.test(prompt)) {
    return Math.min(12, base + 2);
  }
  return base;
}

/**
 * Pre-renders a single `PublicBankItem` into an `AgentPreRenderedQuestionHtml`
 * ready for `< 0.1 ms` assembly in Cloudflare Workers or offline CLI PDF export.
 */
export function prerenderQuestionItem(
  item: PublicBankItem,
  stats?: PrerenderStats,
): AgentPreRenderedQuestionHtml {
  const topicIdsByBoard: Record<string, string[]> = {};
  const subtopicIdsByBoard: Record<string, string[]> = {};

  for (const tag of item.syllabi) {
    const tList = (topicIdsByBoard[tag.syllabus] ??= []);
    if (tag.topicId && !tList.includes(tag.topicId)) tList.push(tag.topicId);
    const sList = (subtopicIdsByBoard[tag.syllabus] ??= []);
    if (tag.subtopicId && !sList.includes(tag.subtopicId)) sList.push(tag.subtopicId);
  }

  let svgTemplate: string | undefined;
  let svgCaptionsHtml: string[] | undefined;
  let svgFootnoteHtml: string | undefined;

  if (item.svgMarkup && item.svgMarkup.trim().length > 0) {
    const sanitized = sanitizeSvgMarkup(item.svgMarkup);
    if (stats && sanitized !== item.svgMarkup && /<(?:script|iframe|foreignobject|object|embed|image|feimage)\b|\son[a-z]+\s*=/i.test(item.svgMarkup)) {
      stats.sanitizedSvgStrips += 1;
    }
    const prepared = prepareSvgFigureParts(sanitized, '__SP_SCOPE__', {
      typeset: true,
      autoFrame: true,
    });
    // Defense-in-depth sanitize post-transform as well
    svgTemplate = sanitizeSvgMarkup(prepared.markup);
    if (prepared.captions.length > 0) {
      svgCaptionsHtml = prepared.captions.map((c) =>
        renderPhysicsTextToHtml(c, { stats }),
      );
    }
    if (prepared.footnote) {
      svgFootnoteHtml = escapeHtml(prepared.footnote);
    }
  }

  const record: AgentPreRenderedQuestionHtml = {
    id: item.id,
    format: item.format,
    difficulty: item.difficulty,
    totalMarks: item.totalMarks,
    stemHtml: renderPhysicsTextToHtml(item.stem, {
      preserveLineBreaks: true,
      stats,
    }),
    workedSolutionHtml: renderPhysicsTextToHtml(item.workedSolution, {
      preserveLineBreaks: true,
      stats,
    }),
    markSchemeHtml: item.markScheme.map((pt) => ({
      code: pt.code,
      criterionHtml: renderPhysicsTextToHtml(pt.criterion, { stats }),
      marks: pt.marks,
      ...(pt.partId ? { partId: pt.partId } : {}),
    })),
    topicIdsByBoard,
    subtopicIdsByBoard,
  };

  if (svgTemplate) record.svgTemplate = svgTemplate;
  if (svgCaptionsHtml) record.svgCaptionsHtml = svgCaptionsHtml;
  if (svgFootnoteHtml) record.svgFootnoteHtml = svgFootnoteHtml;

  if (item.options && item.options.length > 0) {
    record.optionsHtml = item.options.map((opt) => ({
      label: opt.label,
      textHtml: renderPhysicsTextToHtml(opt.text, { stats }),
      isCorrect: opt.isCorrect,
      ...(opt.distractorRationale
        ? { rationaleHtml: renderPhysicsTextToHtml(opt.distractorRationale, { stats }) }
        : {}),
    }));
  }

  if (typeof item.correctOptionIndex === 'number') {
    record.correctOptionIndex = item.correctOptionIndex;
  }

  if (item.parts && item.parts.length > 0) {
    record.partsHtml = item.parts.map((part) => {
      // Strip trailing redundant inline mark suffix (e.g. `[2]`, `[6 marks]`, `(2 marks)`) since the right-margin badge already displays marks
      const cleanPrompt = part.prompt.replace(
        /\s*(?:\[\d+\s*(?:marks?)?\]|\(\d+\s*marks?\))\s*$/i,
        '',
      );
      return {
        partId: part.partId,
        promptHtml: renderPhysicsTextToHtml(cleanPrompt, {
          preserveLineBreaks: true,
          stats,
        }),
        marks: part.marks,
        expectedAnswerHtml: renderPhysicsTextToHtml(part.expectedAnswer, { stats }),
        ...(part.workingSteps && part.workingSteps.length > 0
          ? {
              workingStepsHtml: part.workingSteps.map((s) =>
                renderPhysicsTextToHtml(s, { stats }),
              ),
            }
          : {}),
        estimatedLines: estimateLinesForPart(part.marks, part.prompt),
      };
    });
  }

  return record;
}

/**
 * Pre-compiles a board's `AgentPrebuiltFormulaSheet` with every constant symbol
 * and `inDataBooklet` equation converted to self-contained MathML and tagged with
 * SixthPhysics Domains 01-08 (never reproducing official board booklet layout).
 */
export function buildPrebuiltFormulaSheet(
  board: SyllabusId,
  bankVersion: string,
  stats?: PrerenderStats,
): AgentPrebuiltFormulaSheet {
  const catalogue = SYLLABUS_CATALOGUES[board];
  const constantsRaw = SYLLABUS_CONSTANTS[board] ?? [];
  const meta = BOARD_EXAM_METADATA[board];

  const constants = constantsRaw.map((c) => ({
    symbolHtml: renderLatexToMathml(c.symbolLatex, false, stats),
    name: renderPhysicsTextToHtml(c.name, { stats }),
    valueText: renderPhysicsTextToHtml(c.valueText, { stats }),
    siUnit: renderPhysicsTextToHtml(c.siUnit, { stats }),
    ...(c.highlight ? { highlight: true } : {}),
  }));

  const refNotesSource =
    board === 'ib'
      ? IB_DATA_BOOKLET_REFERENCE_NOTES
      : board === 'alevel'
        ? ALEVEL_DATA_BOOKLET_REFERENCE_NOTES
        : [];

  const referenceNotes = refNotesSource.map(
    (n) => `<strong>${escapeHtml(n.title)}:</strong> ${renderPhysicsTextToHtml(n.summary, { stats })}`,
  );

  const equations: AgentPrebuiltFormulaEquation[] = [];
  if (catalogue) {
    for (const topic of catalogue.topics) {
      for (const subtopic of topic.subtopics) {
        const domainId = getSixthPhysicsDomainIdForSubtopic(subtopic.id, topic.id);
        const domainInfo = DOMAIN_INFO_BY_ID.get(domainId) ?? SIXTHPHYSICS_FORMULA_DOMAINS[1];
        for (const eq of subtopic.equations) {
          if (!eq.inDataBooklet) continue;
          equations.push({
            name: eq.label,
            mathml: renderLatexToMathml(eq.latex, false, stats),
            level: eq.level,
            topicId: topic.id,
            subtopicId: subtopic.id,
            domainCode: domainInfo.code,
            domainTitle: domainInfo.title,
          });
        }
      }
    }
  }

  return {
    board,
    bankVersion,
    gravityConvention: meta.gravityConvention,
    constants,
    referenceNotes,
    equations,
  };
}
