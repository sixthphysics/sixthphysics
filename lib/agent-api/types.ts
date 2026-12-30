/**
 * Standardized v1 contract types for the SixthPhysics Zero-Auth Agentic Paper API,
 * Terminal CLI, MCP server, and Cloudflare Workers Edge runtime.
 *
 * Strictly DOM-free and Node-free so the exact same types run in Next.js,
 * Node CLI/MCP, and Cloudflare Workers.
 */

import type {
  QuestionDifficulty,
  QuestionFormat,
  SyllabusId,
} from '@/lib/sixthphysics-web/types';

export const AGENT_API_VERSION = '1.0.0' as const;
export const AGENT_API_LICENSE = 'CC-BY-NC-SA-4.0' as const;
export const AGENT_API_CODE_LICENSE = 'PolyForm-Noncommercial-1.0.0' as const;
export const AGENT_API_BASE_URL = 'https://api.sixthphysics.co.uk' as const;
export const AGENT_SITE_BASE_URL = 'https://sixthphysics.co.uk' as const;

export const AGENT_UNOFFICIAL_NOTICE =
  'UNOFFICIAL SYNTHETIC PRACTICE RESOURCE — Independently generated and solver-verified by SixthPhysics (sixthphysics.co.uk) for non-commercial study practice only. Not affiliated with or endorsed by IBO, AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK.' as const;

export const AGENT_MAX_QUESTIONS_PER_REQUEST = 25 as const;
export const AGENT_MAX_TOPICS_PER_REQUEST = 10 as const;
export const AGENT_MAX_EXCLUDE_IDS_GET = 50 as const;
export const AGENT_MAX_EXCLUDE_IDS_POST = 200 as const;
export const AGENT_MAX_POST_BODY_BYTES = 16_384 as const;
export const AGENT_MAX_TITLE_CHARS = 120 as const;
export const AGENT_MAX_SUBTITLE_CHARS = 200 as const;
export const AGENT_MAX_INSTITUTION_CHARS = 100 as const;

export type AgentPaperOutputFormat = 'json' | 'html';
export type AgentPaperPrintMode = 'paper' | 'markscheme' | 'both';
export type AgentPaperPageSize = 'a4' | 'letter';
export type AgentPaperDensity = 'exam-lines' | 'compact';
export type AgentDifficultyFilter = 'exam-mix' | QuestionDifficulty;

export interface AgentBoardExamMeta {
  board: SyllabusId;
  shortLabel: string;
  fullTitle: string;
  specificationCode: string;
  paperPrefix: string;
  gravityConvention: string;
  levels: readonly string[];
  minutesPerMark: number;
  defaultInstructions: readonly string[];
}

export interface AgentCompactSubtopicCatalog {
  id: string;
  code: string;
  title: string;
  /** Present when narrower than board-wide levels (e.g. "HL", "Y13", "IFY-S1"). */
  level?: string;
  count: number;
  mcq: number;
  structured: number;
}

export interface AgentCompactTopicCatalog {
  id: string;
  code: string;
  title: string;
  count: number;
  mcq: number;
  structured: number;
  subtopics: AgentCompactSubtopicCatalog[];
}

export interface AgentBoardCatalog {
  board: SyllabusId;
  title: string;
  shortLabel: string;
  specificationCode: string;
  gravityConvention: string;
  levels: string[];
  questionCount: number;
  mcqCount: number;
  structuredCount: number;
  topics: AgentCompactTopicCatalog[];
}

export interface AgentCatalogResponse {
  schemaVersion: 'sixthphysics-agent-catalog/1.0.0';
  apiVersion: typeof AGENT_API_VERSION;
  bankVersion: string;
  generatedAt: string;
  license: typeof AGENT_API_LICENSE;
  attribution: string;
  unofficialNotice: typeof AGENT_UNOFFICIAL_NOTICE;
  totalQuestions: number;
  availableBoards: SyllabusId[];
  topicAliases: string[];
  limits: {
    maxQuestionsPerRequest: number;
    maxTopicsPerRequest: number;
    maxExcludeIdsGet: number;
    maxExcludeIdsPost: number;
    maxPostBodyBytes: number;
    rateLimitsPerMinute: {
      paper: number;
      questions: number;
      discovery: number;
    };
  };
  boards: Record<string, AgentBoardCatalog>;
}

/**
 * Compact string-interned per-board index stored in `/_internal/index-<board>.json`
 * (`~140–240 KB`, parses in `< 1.5 ms` on Cloudflare Workers Free).
 *
 * Row tuple layout:
 * `[id, formatBit(0=mcq,1=structured), diffIdx(0=foundation,1=standard,2=higher), totalMarks, hasSvgBit, aqaExcludedBit, familyIdx, levelMask, topicIdxs[], subtopicIdxs[], domainIdx]`
 */
export type CompactIndexRowTuple = [
  string, // 0: id
  number, // 1: formatBit (0=mcq, 1=structured)
  number, // 2: diffIdx (0=foundation, 1=standard, 2=higher)
  number, // 3: totalMarks
  number, // 4: hasSvgBit (0|1)
  number, // 5: aqaExcludedBit (0|1)
  number, // 6: familyIdx -> families[]
  number, // 7: levelMask (bitmask over levels[])
  number[], // 8: topicIdxs -> topics[]
  number[], // 9: subtopicIdxs -> subtopics[]
  number, // 10: domainIdx -> domains[]
];

export interface AgentCompactBoardIndex {
  schemaVersion: 'sixthphysics-agent-index/1.0.0';
  bankVersion: string;
  board: SyllabusId;
  levels: string[];
  topics: string[];
  subtopics: string[];
  families: string[];
  domains: string[];
  rows: CompactIndexRowTuple[];
}

export interface AgentMcqOption {
  label: string;
  text: string;
  isCorrect: boolean;
  distractorRationale?: string;
}

export interface AgentStructuredPart {
  partId: string;
  prompt: string;
  marks: number;
  expectedAnswer: string;
  workingSteps?: string[];
}

export interface AgentMarkSchemePoint {
  code: string;
  criterion: string;
  marks: number;
  partId?: string;
}

export interface AgentQuestionRecord {
  id: string;
  format: QuestionFormat;
  difficulty: QuestionDifficulty;
  totalMarks: number;
  domain: string;
  conceptId: string;
  familyGroupKey: string;
  stem: string;
  options?: AgentMcqOption[];
  correctOptionIndex?: number;
  parts?: AgentStructuredPart[];
  workedSolution: string;
  markScheme: AgentMarkSchemePoint[];
  svgMarkup?: string;
  syllabi: Array<{
    syllabus: SyllabusId;
    level: string;
    topicId: string;
    subtopicId?: string;
  }>;
}

/**
 * Pre-rendered HTML+MathML+SVG representation per question stored inside
 * `/_internal/items/<id>.json` so Cloudflare Workers assembles 25-Q
 * print-ready HTML papers in `< 5 ms` CPU without bundling `katex` or SVG parsers.
 */
export interface AgentPreRenderedQuestionHtml {
  id: string;
  format: QuestionFormat;
  difficulty: QuestionDifficulty;
  totalMarks: number;
  stemHtml: string;
  /** Pre-sanitized, pre-typeset, pre-framed SVG with `__SP_SCOPE__` placeholder. */
  svgTemplate?: string;
  svgCaptionsHtml?: string[];
  svgFootnoteHtml?: string;
  optionsHtml?: Array<{
    label: string;
    textHtml: string;
    isCorrect: boolean;
    rationaleHtml?: string;
  }>;
  correctOptionIndex?: number;
  partsHtml?: Array<{
    partId: string;
    promptHtml: string;
    marks: number;
    expectedAnswerHtml: string;
    workingStepsHtml?: string[];
    estimatedLines: number;
  }>;
  workedSolutionHtml: string;
  markSchemeHtml: Array<{
    code: string;
    criterionHtml: string;
    marks: number;
    partId?: string;
  }>;
  subtopicIdsByBoard: Record<string, string[]>;
  topicIdsByBoard: Record<string, string[]>;
}

/**
 * Combined per-question static asset (`_internal/items/<id>.json`, ~15 KB avg)
 * so Cloudflare Workers hydrates ONLY the exact <= 25 requested items (~380 KB
 * total instead of 4.8 MB of multi-item shards) while staying well under the
 * 20,000-file Static Assets Free limit.
 */
export interface AgentCombinedItemAsset {
  r: AgentQuestionRecord;
  h: AgentPreRenderedQuestionHtml;
}

export interface AgentPrebuiltFormulaEquation {
  name: string;
  mathml: string;
  level: string;
  topicId: string;
  subtopicId: string;
  domainCode: string;
  domainTitle: string;
}

export interface AgentPrebuiltFormulaSheet {
  board: SyllabusId;
  bankVersion: string;
  gravityConvention: string;
  constants: Array<{
    symbolHtml: string;
    name: string;
    valueText: string;
    siUnit: string;
    highlight?: boolean;
  }>;
  referenceNotes: string[];
  equations: AgentPrebuiltFormulaEquation[];
}

export interface AgentPaperRequest {
  board: SyllabusId;
  level?: string;
  topics?: string[];
  mcq?: number;
  structured?: number;
  totalQuestions?: number;
  difficulty?: AgentDifficultyFilter;
  seed?: number;
  strictAqa?: boolean;
  excludeIds?: string[];
  format?: AgentPaperOutputFormat;
  mode?: AgentPaperPrintMode;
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

export interface AgentTopicSelection {
  requested: string;
  resolvedLabel: string;
  topicIds: string[];
  subtopicIds: string[];
}

export interface AgentPaperResponse {
  schemaVersion: 'sixthphysics-agent-paper/1.0.0';
  apiVersion: typeof AGENT_API_VERSION;
  bankVersion: string;
  license: typeof AGENT_API_LICENSE;
  attribution: string;
  unofficialNotice: typeof AGENT_UNOFFICIAL_NOTICE;
  paper: {
    paperCode: string;
    title: string;
    subtitle: string;
    board: SyllabusId;
    boardLabel: string;
    specificationCode: string;
    level: string;
    gravityConvention: string;
    seed: number;
    durationMinutes: number;
    totalMarks: number;
    mcqCount: number;
    structuredCount: number;
    questionCount: number;
    mode: AgentPaperPrintMode;
    resolvedTopics: AgentTopicSelection[];
    coverageByTopic: Record<string, { mcq: number; structured: number; total: number }>;
    warnings: string[];
    questionIds: string[];
  };
  questions: Array<
    Omit<AgentQuestionRecord, 'workedSolution' | 'markScheme'> & {
      questionNumber: number;
      section: 'A' | 'B';
      workedSolution?: string;
      markScheme?: AgentMarkSchemePoint[];
    }
  >;
}

export interface AgentErrorResponse {
  schemaVersion: 'sixthphysics-agent-error/1.0.0';
  error: {
    code: string;
    message: string;
    status: number;
    didYouMean?: string[];
    validValues?: string[];
    docsUrl: string;
    retryAfterSeconds?: number;
  };
}
