/**
 * Ultra-fast (< 0.1 ms) standalone print-ready HTML/MathML/SVG exam paper renderer.
 *
 * Strictly zero `katex`, zero DOM, zero Node, and zero syllabus-catalogue imports!
 * Operates exclusively on build-time pre-rendered `AgentPreRenderedQuestionHtml`
 * records and `AgentPrebuiltFormulaSheet` files so Cloudflare Workers Free can
 * render complete 25-question print-ready exam papers + mark schemes in < 1 ms CPU.
 *
 * Security & legal guarantees:
 *   - Strict HTML escaping on all user-supplied metadata (`title`, `subtitle`, `institutionLabel`).
 *   - Strict CSP `<meta>` (zero external URLs, zero scripts, zero fonts over network).
 *   - Globally unique SVG `<defs>` ID scoping per question (`__SP_SCOPE__` -> `sp-qNN`).
 *   - All three `UNOFFICIAL SYNTHETIC PRACTICE RESOURCE` banners (cover, formula sheet, strips).
 *   - Formula sheet grouped strictly by SixthPhysics Domains 01-08 (never official board sequence).
 */

import type { SyllabusId } from '@/lib/sixthphysics-web/types';
import {
  BOARD_EXAM_METADATA,
  buildDefaultAgentPaperSubtitle,
  buildDefaultAgentPaperTitle,
} from './paper-assembler';
import {
  AGENT_API_LICENSE,
  AGENT_MAX_INSTITUTION_CHARS,
  AGENT_MAX_SUBTITLE_CHARS,
  AGENT_MAX_TITLE_CHARS,
  AGENT_UNOFFICIAL_NOTICE,
  type AgentPaperDensity,
  type AgentPaperPageSize,
  type AgentPaperPrintMode,
  type AgentPreRenderedQuestionHtml,
  type AgentPrebuiltFormulaEquation,
  type AgentPrebuiltFormulaSheet,
  type AgentTopicSelection,
} from './types';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampString(raw: string | undefined, maxLen: number): string {
  if (!raw) return '';
  return raw.trim().slice(0, maxLen);
}

function formatDurationHuman(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const h = Math.floor(minutes / 60);
  const rem = minutes % 60;
  const hLabel = h === 1 ? '1 hour' : `${h} hours`;
  return rem === 0 ? hLabel : `${hLabel} ${rem} minutes`;
}

function formatMarkTag(board: SyllabusId, marks: number): string {
  if (board === 'ib') return `[${marks}]`;
  return marks === 1 ? '(1 mark)' : `(${marks} marks)`;
}

function renderUnofficialBanner(variant: 'cover' | 'formula' | 'strip'): string {
  if (variant === 'strip') {
    return `<div class="sp-unofficial-strip"><strong>UNOFFICIAL SYNTHETIC PRACTICE RESOURCE · SIXTHPHYSICS (sixthphysics.co.uk)</strong> — Independently generated study material (${AGENT_API_LICENSE}). Not affiliated with or endorsed by IBO, AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK.</div>`;
  }
  const attr =
    variant === 'formula'
      ? 'data-banner="unofficial-formula"'
      : 'data-banner="unofficial-cover"';
  return `<div class="sp-unofficial-banner" ${attr}>
  <p class="sp-unofficial-banner-title">UNOFFICIAL SYNTHETIC PRACTICE RESOURCE — SIXTHPHYSICS (sixthphysics.co.uk)</p>
  <p class="sp-unofficial-banner-body">${escapeHtml(AGENT_UNOFFICIAL_NOTICE)} Not an official examination paper or official data booklet. Licensed under ${AGENT_API_LICENSE}.</p>
</div>`;
}

function equationMatchesLevel(
  board: SyllabusId,
  level: string,
  eqLevel: string,
): boolean {
  if (!level || level.toLowerCase() === 'all') return true;
  const norm = level.trim().toUpperCase();
  const eq = eqLevel.trim().toUpperCase();
  if (board === 'ib') {
    if (norm === 'SL') return eq === 'SL';
    return true;
  }
  if (board === 'alevel') {
    if (norm === 'Y12' || norm === 'AS') return eq === 'Y12';
    return true;
  }
  if (board === 'ncuk') {
    if (norm === 'IFY-S1' || norm === 'S1') return eq === 'IFY-S1' || eq === 'IFY';
    if (norm === 'IFY-S2' || norm === 'S2') return eq === 'IFY-S2' || eq === 'IFY';
    return true;
  }
  if (board === 'caie') {
    if (norm === 'AS') return eq === 'AS';
    return true;
  }
  if (board === 'edexcel-ial') {
    if (norm === 'IAS') return eq === 'IAS';
    return true;
  }
  return true;
}

function selectFormulaEquationsForQuestions(
  formulaSheet: AgentPrebuiltFormulaSheet,
  board: SyllabusId,
  level: string,
  questions: readonly AgentPreRenderedQuestionHtml[],
): Array<{ domainCode: string; domainTitle: string; equations: AgentPrebuiltFormulaEquation[] }> {
  const subtopicSet = new Set<string>();
  const topicSet = new Set<string>();
  for (const q of questions) {
    for (const s of q.subtopicIdsByBoard[board] ?? []) subtopicSet.add(s);
    for (const t of q.topicIdsByBoard[board] ?? []) topicSet.add(t);
  }

  const matched = formulaSheet.equations.filter((eq) => {
    if (!equationMatchesLevel(board, level, eq.level)) return false;
    if (subtopicSet.size > 0 && subtopicSet.has(eq.subtopicId)) return true;
    if (subtopicSet.size === 0 && topicSet.size > 0 && topicSet.has(eq.topicId)) return true;
    return false;
  });

  const pool =
    matched.length > 0
      ? matched
      : formulaSheet.equations.filter((eq) => equationMatchesLevel(board, level, eq.level));

  const byDomain = new Map<
    string,
    { domainCode: string; domainTitle: string; equations: AgentPrebuiltFormulaEquation[]; seen: Set<string> }
  >();

  for (const eq of pool) {
    let bucket = byDomain.get(eq.domainCode);
    if (!bucket) {
      bucket = {
        domainCode: eq.domainCode,
        domainTitle: eq.domainTitle,
        equations: [],
        seen: new Set(),
      };
      byDomain.set(eq.domainCode, bucket);
    }
    const perDomainCap = formulaSheet.constants.length > 18 ? 6 : 8;
    if (bucket.seen.has(eq.mathml) || bucket.equations.length >= perDomainCap) continue;
    bucket.seen.add(eq.mathml);
    bucket.equations.push(eq);
  }

  return [...byDomain.values()]
    .sort((a, b) => a.domainCode.localeCompare(b.domainCode))
    .map(({ domainCode, domainTitle, equations }) => ({
      domainCode,
      domainTitle,
      equations,
    }));
}

export interface RenderPrebuiltPaperHtmlInput {
  board: SyllabusId;
  level: string;
  paperCode: string;
  seed: number;
  bankVersion: string;
  durationMinutes: number;
  totalMarks: number;
  resolvedTopics: readonly AgentTopicSelection[];
  coverageByTopic: Readonly<Record<string, { mcq: number; structured: number; total: number }>>;
  mcqQuestions: readonly AgentPreRenderedQuestionHtml[];
  structuredQuestions: readonly AgentPreRenderedQuestionHtml[];
  formulaSheet?: AgentPrebuiltFormulaSheet;
  mode: AgentPaperPrintMode;
  pageSize?: AgentPaperPageSize;
  density?: AgentPaperDensity;
  includeCoverSheet?: boolean;
  includeFormulaSheet?: boolean;
  includeBubbleSheet?: boolean;
  includeWorkedSolutions?: boolean;
  includeSvg?: boolean;
  title?: string;
  subtitle?: string;
  institutionLabel?: string;
}

const PAPER_CSS = `
:root {
  --sp-ink: #111111;
  --sp-muted: #4b5563;
  --sp-border: #111111;
  --sp-subtle: #d1d5db;
  --sp-tint: #f3f4f6;
  --sp-fig-max-h: 240px;
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  color: var(--sp-ink);
  background: #ffffff;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  font-size: 10.2pt;
  line-height: 1.48;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
math {
  font-family: 'STIX Two Math', 'Cambria Math', 'Latin Modern Math', 'Times New Roman', serif;
  font-size: 1.04em;
}
.sp-doc {
  max-width: 190mm;
  margin: 0 auto;
  padding: 8mm 6mm 14mm;
}
.sp-page-break {
  page-break-before: always;
  break-before: page;
}
.sp-unofficial-banner {
  border: 1.25px solid var(--sp-border);
  background: var(--sp-tint);
  padding: 7px 10px;
  margin-bottom: 12px;
  font-size: 7.8pt;
  line-height: 1.38;
}
.sp-unofficial-banner-title {
  margin: 0 0 2px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  font-size: 7.9pt;
}
.sp-unofficial-banner-body {
  margin: 0;
  color: #1f2937;
}
.sp-unofficial-strip {
  border: 1px solid var(--sp-subtle);
  background: #f9fafb;
  padding: 4px 8px;
  margin-bottom: 10px;
  font-size: 7.4pt;
  color: #374151;
}
.sp-cover-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 14px;
  border-bottom: 2px solid var(--sp-border);
  padding-bottom: 10px;
}
.sp-masthead {
  font-size: 8.6pt;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #374151;
  margin: 0 0 3px;
}
.sp-subject {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 20pt;
  line-height: 1.15;
  font-weight: 700;
  margin: 0 0 3px;
}
.sp-level-badge {
  font-size: 10pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #1f2937;
  margin: 0;
}
.sp-code-box {
  border: 1.25px solid var(--sp-border);
  padding: 6px 10px;
  text-align: right;
  white-space: nowrap;
}
.sp-code-box .code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  font-size: 9.8pt;
}
.sp-code-box .spec {
  font-size: 8pt;
  color: var(--sp-muted);
  margin-top: 2px;
}
.sp-title-block {
  margin-top: 12px;
}
.sp-title-block h2 {
  font-size: 13.5pt;
  margin: 0 0 3px;
}
.sp-title-block p {
  margin: 0;
  color: #374151;
  font-size: 9.6pt;
}
.sp-candidate-box {
  margin-top: 12px;
  border: 1px solid var(--sp-border);
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 14px;
}
.sp-field-label {
  font-size: 7.8pt;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #374151;
  margin-bottom: 6px;
}
.sp-write-line {
  border-bottom: 1px solid var(--sp-border);
  height: 18px;
}
.sp-id-grid {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  border-top: 1px solid var(--sp-border);
  border-left: 1px solid var(--sp-border);
}
.sp-id-grid div {
  height: 22px;
  border-right: 1px solid var(--sp-border);
  border-bottom: 1px solid var(--sp-border);
}
.sp-meta-bar {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid var(--sp-border);
  background: var(--sp-tint);
}
.sp-meta-bar > div {
  padding: 7px 10px;
  border-right: 1px solid var(--sp-border);
}
.sp-meta-bar > div:last-child { border-right: none; }
.sp-meta-bar .k {
  font-size: 7.4pt;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--sp-muted);
}
.sp-meta-bar .v {
  font-size: 10.5pt;
  font-weight: 700;
  margin-top: 2px;
}
.sp-box {
  margin-top: 11px;
  border: 1px solid var(--sp-border);
  padding: 9px 12px;
}
.sp-box h3 {
  margin: 0 0 6px;
  font-size: 8.8pt;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.sp-box ul {
  margin: 0;
  padding-left: 18px;
  font-size: 9.2pt;
}
.sp-box li { margin-bottom: 3px; }
.sp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.7pt;
  margin-top: 6px;
}
.sp-table th, .sp-table td {
  border: 1px solid #9ca3af;
  padding: 4px 7px;
  text-align: left;
  vertical-align: top;
}
.sp-table th {
  background: var(--sp-tint);
  font-weight: 700;
}
.sp-cover--compact .sp-banner--cover { margin-bottom: 8px; padding: 6px 9px; }
.sp-cover--compact .sp-cover-head { padding-bottom: 8px; }
.sp-cover--compact .sp-subject { font-size: 16pt; }
.sp-cover--compact .sp-title-block { margin-top: 9px; }
.sp-cover--compact .sp-candidate-box { margin-top: 8px; padding: 7px 10px; }
.sp-cover--compact .sp-write-line { height: 15px; }
.sp-cover--compact .sp-meta-bar { margin-top: 8px; }
.sp-cover--compact .sp-meta-bar > div { padding: 5px 8px; }
.sp-cover--compact .sp-box { margin-top: 7px; padding: 6px 10px; }
.sp-cover--compact .sp-box ul { font-size: 8.6pt; }
.sp-cover--compact .sp-box li { margin-bottom: 2px; }
.sp-cover--compact .sp-table { font-size: 8.0pt; margin-top: 4px; }
.sp-cover--compact .sp-table th,
.sp-cover--compact .sp-table td { padding: 2.5px 6px; }
.sp-section-header {
  border-top: 2px solid var(--sp-border);
  border-bottom: 1px solid var(--sp-border);
  background: var(--sp-tint);
  padding: 6px 10px;
  margin: 0 0 12px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  break-after: avoid;
  page-break-after: avoid;
}
h2, h3, h4 {
  break-after: avoid;
  page-break-after: avoid;
}
.sp-q-intro {
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}
.sp-section-header h2 {
  margin: 0;
  font-size: 11.5pt;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.sp-section-header span {
  font-size: 9pt;
  font-weight: 700;
}
.sp-question {
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid #e5e7eb;
  break-inside: avoid;
  page-break-inside: avoid;
}
.sp-question--structured {
  break-inside: auto;
  page-break-inside: auto;
}
.sp-q-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 4px;
}
.sp-q-num {
  font-weight: 800;
  font-size: 10.6pt;
}
.sp-q-marks {
  font-weight: 700;
  font-size: 9pt;
  white-space: nowrap;
}
.sp-stem {
  margin: 0 0 7px;
}
.sp-figure {
  margin: 8px auto 9px;
  text-align: center;
  break-inside: avoid;
  page-break-inside: avoid;
}
.sp-figure-host {
  display: inline-block;
  max-width: 100%;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 5px 8px;
  background: #ffffff;
}
.sp-figure-host svg {
  width: 100%;
  height: auto;
  max-width: 155mm;
  max-height: var(--sp-fig-max-h);
  display: block;
  margin: 0 auto;
}
.sp-figcaption {
  margin-top: 4px;
  font-size: 8.2pt;
  color: #374151;
}
.sp-options {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 14px;
}
.sp-options--single {
  grid-template-columns: 1fr;
}
.sp-option {
  display: flex;
  gap: 7px;
  align-items: baseline;
  font-size: 9.7pt;
}
.sp-opt-letter {
  font-weight: 700;
  min-width: 16px;
}
.sp-part {
  margin: 8px 0 10px 14px;
  break-inside: avoid;
  page-break-inside: avoid;
}
.sp-part-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
}
.sp-part-id {
  font-weight: 700;
  margin-right: 4px;
}
.sp-answer-lines {
  margin-top: 6px;
}
.sp-answer-line {
  height: 7.4mm;
  border-bottom: 0.75px dotted #6b7280;
}
.sp-bubble-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
  margin-top: 8px;
}
.sp-bubble-row {
  border: 1px solid #9ca3af;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 8.6pt;
}
.sp-bubbles {
  display: flex;
  gap: 4px;
}
.sp-bubble {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 1px solid #111111;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 7.3pt;
  font-weight: 700;
}
.sp-formula-sheet .sp-table {
  font-size: 7.35pt;
  line-height: 1.24;
  margin-top: 3px;
}
.sp-formula-sheet .sp-table th,
.sp-formula-sheet .sp-table td {
  padding: 2px 5px;
}
.sp-formula-sheet .sp-table td:nth-child(1),
.sp-formula-sheet .sp-table td:nth-child(3) {
  white-space: nowrap;
}
.sp-formula-sheet .sp-box {
  margin-top: 5px;
  padding: 4px 8px;
  font-size: 7.4pt;
  line-height: 1.28;
}
.sp-formula-sheet .sp-box h3 {
  margin: 0 0 3px;
  font-size: 7.7pt;
}
.sp-formula-sheet .sp-box ul {
  font-size: 7.3pt;
  line-height: 1.26;
}
.sp-formula-sheet .sp-box li {
  margin-bottom: 1.5px;
}
.sp-formula-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 9px;
  margin-top: 5px;
}
.sp-formula-domain {
  border: 1px solid #9ca3af;
  padding: 4px 7px;
  break-inside: avoid;
  page-break-inside: avoid;
}
.sp-formula-domain h4 {
  margin: 0 0 3px;
  font-size: 7.7pt;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-bottom: 1px solid #d1d5db;
  padding-bottom: 2px;
}
.sp-eq-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px 0;
  border-bottom: 0.5px dotted #e5e7eb;
}
.sp-eq-row:last-child { border-bottom: none; }
.sp-eq-name { color: #374151; font-size: 7.2pt; line-height: 1.2; }
.sp-eq-math { font-size: 8.4pt; line-height: 1.3; }
.sp-constants-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 10px;
}
.sp-ms-key-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 5px;
  margin: 8px 0 12px;
}
.sp-ms-key-cell {
  border: 1px solid #9ca3af;
  padding: 4px 7px;
  font-size: 9pt;
  display: flex;
  justify-content: space-between;
}
.sp-ms-block {
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid #d1d5db;
  break-inside: avoid;
  page-break-inside: avoid;
}
.sp-ms-solution {
  margin-top: 5px;
  padding: 6px 9px;
  background: #f9fafb;
  border-left: 2.5px solid #374151;
  font-size: 8.8pt;
}
.sp-footer-note {
  margin-top: 16px;
  padding-top: 6px;
  border-top: 1px solid #d1d5db;
  font-size: 7.5pt;
  color: var(--sp-muted);
  display: flex;
  justify-content: space-between;
}
@media print {
  .sp-doc { max-width: none; padding: 0; }
}
`;

export function renderPrebuiltPaperHtml(input: RenderPrebuiltPaperHtmlInput): string {
  const meta = BOARD_EXAM_METADATA[input.board];
  const pageSizeCss = input.pageSize === 'letter' ? 'letter' : 'A4';
  const density = input.density ?? 'exam-lines';
  const includeCoverSheet = input.includeCoverSheet !== false;
  const includeFormulaSheet = input.includeFormulaSheet !== false;
  const includeBubbleSheet = input.includeBubbleSheet !== false;
  const includeWorkedSolutions = input.includeWorkedSolutions !== false;
  const includeSvg = input.includeSvg !== false;

  const title =
    clampString(input.title, AGENT_MAX_TITLE_CHARS) ||
    buildDefaultAgentPaperTitle(input.board);
  const docTitle =
    input.mode === 'markscheme'
      ? `Mark Scheme — ${title} (${input.paperCode})`
      : `${title} (${input.paperCode})`;
  const topicSummaryText = buildDefaultAgentPaperSubtitle(input.resolvedTopics);
  const subtitle =
    clampString(input.subtitle, AGENT_MAX_SUBTITLE_CHARS) || topicSummaryText;
  const institutionLabel =
    clampString(input.institutionLabel, AGENT_MAX_INSTITUTION_CHARS) ||
    `SIXTHPHYSICS PRACTICE PAPER · ${meta.shortLabel.toUpperCase()} STYLE`;

  const allQuestions = [...input.mcqQuestions, ...input.structuredQuestions];
  const mcqCount = input.mcqQuestions.length;
  const structuredCount = input.structuredQuestions.length;
  const mcqMarks = input.mcqQuestions.reduce((s, q) => s + q.totalMarks, 0);
  const structuredMarks = input.structuredQuestions.reduce((s, q) => s + q.totalMarks, 0);

  const chunks: string[] = [];
  chunks.push(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(docTitle)}</title>
<style>
@page { size: ${pageSizeCss}; margin: 13mm 12mm 14mm; }
${PAPER_CSS}
</style>
</head>
<body>
<main class="sp-doc">`);

  let hasEmittedSection = false;
  const pushPageBreakIfNeeded = () => {
    if (hasEmittedSection) {
      chunks.push('<div class="sp-page-break"></div>');
    }
    hasEmittedSection = true;
  };

  // 1. Cover Sheet (when rendering paper or both)
  if (input.mode !== 'markscheme' && includeCoverSheet) {
    pushPageBreakIfNeeded();
    const labelByKey = new Map(
      input.resolvedTopics.map((t) => [t.requested, `${t.resolvedLabel} (${t.requested})`]),
    );
    const coverageEntries = Object.entries(input.coverageByTopic);
    const coverageRows = coverageEntries
      .map(
        ([k, v]) =>
          `<tr><td>${escapeHtml(labelByKey.get(k) ?? k)}</td><td>${v.mcq}</td><td>${v.structured}</td><td><strong>${v.total}</strong></td></tr>`,
      )
      .join('');
    const coverClass = coverageEntries.length >= 5 ? 'sp-cover sp-cover--compact' : 'sp-cover';

    chunks.push(`<section class="${coverClass}">
${renderUnofficialBanner('cover')}
<div class="sp-cover-head">
  <div>
    <p class="sp-masthead">${escapeHtml(institutionLabel)}</p>
    <h1 class="sp-subject">${escapeHtml(meta.fullTitle)}</h1>
    <p class="sp-level-badge">Level: ${escapeHtml(input.level.toUpperCase())} · ${escapeHtml(meta.gravityConvention)}</p>
  </div>
  <div class="sp-code-box">
    <div class="code">${escapeHtml(input.paperCode)}</div>
    <div class="spec">${escapeHtml(meta.specificationCode)}</div>
    <div class="spec">Seed ${input.seed}</div>
  </div>
</div>

<div class="sp-title-block">
  <h2>${escapeHtml(title)}</h2>
  <p>${escapeHtml(subtitle)}</p>
</div>

<div class="sp-candidate-box">
  <div>
    <div class="sp-field-label">Candidate Name</div>
    <div class="sp-write-line"></div>
    <div class="sp-field-label" style="margin-top:8px">Date</div>
    <div class="sp-write-line"></div>
  </div>
  <div>
    <div class="sp-field-label">Candidate / Student ID</div>
    <div class="sp-id-grid">${'<div></div>'.repeat(8)}</div>
  </div>
</div>

<div class="sp-meta-bar">
  <div><div class="k">Time Allowed</div><div class="v">${escapeHtml(formatDurationHuman(input.durationMinutes))}</div></div>
  <div><div class="k">Maximum Marks</div><div class="v">${input.totalMarks} marks (${mcqCount} MCQ · ${structuredCount} Struct)</div></div>
  <div><div class="k">Gravity Convention</div><div class="v">${escapeHtml(meta.gravityConvention)}</div></div>
</div>

<div class="sp-box">
  <h3>Instructions to Candidates</h3>
  <ul>
    ${meta.defaultInstructions.map((line) => `<li>${escapeHtml(line)}</li>`).join('\n    ')}
    <li>The total mark for this paper is <strong>${input.totalMarks}</strong>.</li>
  </ul>
</div>

${
  coverageRows
    ? `<div class="sp-box">
  <h3>Paper Composition &amp; Topic Coverage</h3>
  <table class="sp-table">
    <thead><tr><th>Topic / Selector</th><th>Section A (MCQ)</th><th>Section B (Structured)</th><th>Total Questions</th></tr></thead>
    <tbody>${coverageRows}</tbody>
  </table>
</div>`
    : ''
}

<div class="sp-box">
  <h3>For Examiner / Self-Marking Use</h3>
  <table class="sp-table">
    <thead><tr><th>Section</th><th>Available Marks</th><th>Candidate Score</th></tr></thead>
    <tbody>
      ${mcqCount > 0 ? `<tr><td>Section A — Multiple-Choice Questions (Q1–Q${mcqCount})</td><td>${mcqMarks}</td><td></td></tr>` : ''}
      ${structuredCount > 0 ? `<tr><td>Section B — Structured Questions (Q${mcqCount + 1}–Q${mcqCount + structuredCount})</td><td>${structuredMarks}</td><td></td></tr>` : ''}
      <tr><td><strong>Total</strong></td><td><strong>${input.totalMarks}</strong></td><td></td></tr>
    </tbody>
  </table>
</div>
</section>`);
  }

  // 2. Quick-Reference Data & Formulae Sheet (SixthPhysics Domains 01-08)
  if (input.mode !== 'markscheme' && includeFormulaSheet && input.formulaSheet) {
    pushPageBreakIfNeeded();
    const domainGroups = selectFormulaEquationsForQuestions(
      input.formulaSheet,
      input.board,
      input.level,
      allQuestions,
    );
    const consts = input.formulaSheet.constants;
    const half = Math.ceil(consts.length / 2);
    const renderConstTable = (rows: typeof consts) =>
      `<table class="sp-table"><thead><tr><th>Symbol</th><th>Quantity</th><th>Value</th><th>Unit</th></tr></thead><tbody>${rows
        .map(
          (c) =>
            `<tr${c.highlight ? ' style="background:#f3f4f6;font-weight:700"' : ''}><td>${c.symbolHtml}</td><td>${c.name}</td><td>${c.valueText}</td><td>${c.siUnit}</td></tr>`,
        )
        .join('')}</tbody></table>`;

    chunks.push(`<section class="sp-formula-sheet">
${renderUnofficialBanner('formula')}
<div class="sp-section-header">
  <h2>Quick-Reference Data &amp; Formulae (${escapeHtml(meta.shortLabel)} Conventions)</h2>
  <span>SixthPhysics Domains 01–08</span>
</div>
<div class="sp-constants-grid">
  ${renderConstTable(consts.slice(0, half))}
  ${renderConstTable(consts.slice(half))}
</div>
${
  domainGroups.length > 0
    ? `<div class="sp-formula-grid">
  ${domainGroups
    .map(
      (g) => `<div class="sp-formula-domain">
    <h4>Domain ${escapeHtml(g.domainCode)} — ${escapeHtml(g.domainTitle)}</h4>
    ${g.equations
      .map(
        (eq) =>
          `<div class="sp-eq-row"><div class="sp-eq-name">${escapeHtml(eq.name)}</div><div class="sp-eq-math">${eq.mathml}</div></div>`,
      )
      .join('\n    ')}
  </div>`,
    )
    .join('\n  ')}
</div>`
    : ''
}
${
  input.formulaSheet.referenceNotes.length > 0
    ? `<div class="sp-box"><h3>Reference Notes</h3><ul>${input.formulaSheet.referenceNotes
        .map((n) => `<li>${n}</li>`)
        .join('')}</ul></div>`
    : ''
}
</section>`);
  }

  // Helper for question SVG rendering with unique per-question ID scoping
  let figureCounter = 0;
  const renderFigure = (q: AgentPreRenderedQuestionHtml, qNum: number): string => {
    if (!includeSvg || !q.svgTemplate) return '';
    figureCounter += 1;
    const scopeId = `sp-q${String(qNum).padStart(2, '0')}`;
    const scopedSvg = q.svgTemplate.replaceAll('__SP_SCOPE__', scopeId);
    const captionBits: string[] = [];
    if (q.svgCaptionsHtml && q.svgCaptionsHtml.length > 0) {
      captionBits.push(q.svgCaptionsHtml.join(' &middot; '));
    }
    if (q.svgFootnoteHtml) {
      captionBits.push(`<em>${q.svgFootnoteHtml}</em>`);
    }
    const figcaption =
      captionBits.length > 0
        ? `<figcaption class="sp-figcaption"><strong>Figure ${figureCounter}.</strong> ${captionBits.join(' — ')}</figcaption>`
        : `<figcaption class="sp-figcaption"><strong>Figure ${figureCounter}.</strong></figcaption>`;
    return `<figure class="sp-figure"><div class="sp-figure-host">${scopedSvg}</div>${figcaption}</figure>`;
  };

  // 3. Question Paper Sections (paper or both)
  if (input.mode !== 'markscheme') {
    if (mcqCount > 0) {
      pushPageBreakIfNeeded();
      chunks.push(`<section class="sp-section-a">
${renderUnofficialBanner('strip')}
<div class="sp-section-header">
  <h2>Section A — Multiple-Choice Questions</h2>
  <span>${mcqCount} question${mcqCount === 1 ? '' : 's'} · ${mcqMarks} mark${mcqMarks === 1 ? '' : 's'}</span>
</div>`);

      for (let i = 0; i < mcqCount; i += 1) {
        const q = input.mcqQuestions[i];
        const qNum = i + 1;
        const opts = q.optionsHtml ?? [];
        const useSingleCol = opts.some(
          (o) => o.textHtml.replace(/<[^>]+>/g, '').trim().length > 55,
        );
        chunks.push(`<article class="sp-question" data-question-id="${escapeHtml(q.id)}">
  <div class="sp-q-head">
    <span class="sp-q-num">Question ${qNum}</span>
    <span class="sp-q-marks">${escapeHtml(formatMarkTag(input.board, q.totalMarks))}</span>
  </div>
  <div class="sp-stem">${q.stemHtml}</div>
  ${renderFigure(q, qNum)}
  <ol class="sp-options${useSingleCol ? ' sp-options--single' : ''}">
    ${opts
      .map(
        (opt) =>
          `<li class="sp-option"><span class="sp-opt-letter">${escapeHtml(opt.label)}.</span><span>${opt.textHtml}</span></li>`,
      )
      .join('\n    ')}
  </ol>
</article>`);
      }

      if (includeBubbleSheet) {
        chunks.push(`<div class="sp-box" style="break-inside:avoid;page-break-inside:avoid">
  <h3>Section A — Multiple-Choice Answer Sheet (Shade one letter per question)</h3>
  <div class="sp-bubble-grid">
    ${input.mcqQuestions
      .map(
        (_, i) =>
          `<div class="sp-bubble-row"><strong>Q${i + 1}</strong><span class="sp-bubbles"><span class="sp-bubble">A</span><span class="sp-bubble">B</span><span class="sp-bubble">C</span><span class="sp-bubble">D</span></span></div>`,
      )
      .join('')}
  </div>
</div>`);
      }

      chunks.push('</section>');
    }

    if (structuredCount > 0) {
      pushPageBreakIfNeeded();
      chunks.push(`<section class="sp-section-b">
${renderUnofficialBanner('strip')}
<div class="sp-section-header">
  <h2>${mcqCount > 0 ? 'Section B — Structured Questions' : 'Structured Questions'}</h2>
  <span>${structuredCount} question${structuredCount === 1 ? '' : 's'} · ${structuredMarks} mark${structuredMarks === 1 ? '' : 's'}</span>
</div>`);

      for (let i = 0; i < structuredCount; i += 1) {
        const q = input.structuredQuestions[i];
        const qNum = mcqCount + i + 1;
        const parts = q.partsHtml ?? [];
        chunks.push(`<article class="sp-question sp-question--structured" data-question-id="${escapeHtml(q.id)}">
  <div class="sp-q-intro">
    <div class="sp-q-head">
      <span class="sp-q-num">Question ${qNum}</span>
      <span class="sp-q-marks">${escapeHtml(formatMarkTag(input.board, q.totalMarks))}</span>
    </div>
    <div class="sp-stem">${q.stemHtml}</div>
    ${renderFigure(q, qNum)}
  </div>
  ${parts
    .map((part) => {
      const lineCount =
        density === 'compact' ? Math.max(2, Math.min(4, part.marks)) : part.estimatedLines;
      return `<div class="sp-part">
    <div class="sp-part-head">
      <div><span class="sp-part-id">(${escapeHtml(part.partId)})</span>${part.promptHtml}</div>
      <span class="sp-q-marks">${escapeHtml(formatMarkTag(input.board, part.marks))}</span>
    </div>
    <div class="sp-answer-lines">${'<div class="sp-answer-line"></div>'.repeat(lineCount)}</div>
  </div>`;
    })
    .join('\n  ')}
</article>`);
      }

      chunks.push('</section>');
    }
  }

  // 4. Mark Scheme & Worked Solutions (`markscheme` or `both`)
  if (input.mode === 'markscheme' || input.mode === 'both') {
    pushPageBreakIfNeeded();
    chunks.push(`<section class="sp-mark-scheme">
${renderUnofficialBanner('strip')}
<div class="sp-section-header">
  <h2>Mark Scheme &amp; Worked Solutions — ${escapeHtml(title)}</h2>
  <span>${escapeHtml(input.paperCode)} · Seed ${input.seed} · ${input.totalMarks} marks</span>
</div>`);

    if (mcqCount > 0) {
      chunks.push(`<h3 style="margin:6px 0 4px;font-size:10pt">Section A — Multiple-Choice Answer Key</h3>
<div class="sp-ms-key-grid">
${input.mcqQuestions
  .map((q, i) => {
    const correctIdx =
      typeof q.correctOptionIndex === 'number'
        ? q.correctOptionIndex
        : Math.max(0, (q.optionsHtml ?? []).findIndex((o) => o.isCorrect));
    const letter = q.optionsHtml?.[correctIdx]?.label ?? ['A', 'B', 'C', 'D'][correctIdx] ?? 'A';
    return `  <div class="sp-ms-key-cell"><span>Q${i + 1}</span><strong>${escapeHtml(letter)}</strong></div>`;
  })
  .join('\n')}
</div>`);

      if (includeWorkedSolutions) {
        for (let i = 0; i < mcqCount; i += 1) {
          const q = input.mcqQuestions[i];
          const correctIdx =
            typeof q.correctOptionIndex === 'number'
              ? q.correctOptionIndex
              : Math.max(0, (q.optionsHtml ?? []).findIndex((o) => o.isCorrect));
          const letter = q.optionsHtml?.[correctIdx]?.label ?? 'A';
          chunks.push(`<div class="sp-ms-block">
  <div><strong>Q${i + 1}</strong> — Correct answer: <strong>${escapeHtml(letter)}</strong> <span style="color:#6b7280;font-size:8.2pt">(${escapeHtml(q.id)})</span></div>
  <div class="sp-ms-solution">${q.workedSolutionHtml}</div>
</div>`);
        }
      }
    }

    if (structuredCount > 0) {
      chunks.push(`<h3 style="margin:10px 0 6px;font-size:10pt">${mcqCount > 0 ? 'Section B — Structured Mark Scheme' : 'Structured Mark Scheme'}</h3>`);
      for (let i = 0; i < structuredCount; i += 1) {
        const q = input.structuredQuestions[i];
        const qNum = mcqCount + i + 1;
        chunks.push(`<div class="sp-ms-block">
  <div style="display:flex;justify-content:space-between;align-items:baseline">
    <strong>Question ${qNum} <span style="color:#6b7280;font-weight:400;font-size:8.2pt">(${escapeHtml(q.id)})</span></strong>
    <strong>${escapeHtml(formatMarkTag(input.board, q.totalMarks))}</strong>
  </div>
  ${
    q.markSchemeHtml.length > 0
      ? `<table class="sp-table">
    <thead><tr><th style="width:46px">Part</th><th style="width:46px">Code</th><th>Marking Criterion</th><th style="width:48px">Marks</th></tr></thead>
    <tbody>
      ${q.markSchemeHtml
        .map(
          (m) =>
            `<tr><td>${escapeHtml(m.partId ?? '—')}</td><td><strong>${escapeHtml(m.code)}</strong></td><td>${m.criterionHtml}</td><td>${m.marks}</td></tr>`,
        )
        .join('\n      ')}
    </tbody>
  </table>`
      : ''
  }
  ${includeWorkedSolutions ? `<div class="sp-ms-solution"><strong>Worked Solution:</strong> ${q.workedSolutionHtml}</div>` : ''}
</div>`);
      }
    }

    chunks.push('</section>');
  }

  chunks.push(`<footer class="sp-footer-note">
  <span>${escapeHtml(input.paperCode)} · Seed ${input.seed} · Bank ${escapeHtml(input.bankVersion)}</span>
  <span>SixthPhysics (sixthphysics.co.uk) · Unofficial Practice Resource · ${AGENT_API_LICENSE}</span>
</footer>
</main>
</body>
</html>`);

  return chunks.join('\n');
}
