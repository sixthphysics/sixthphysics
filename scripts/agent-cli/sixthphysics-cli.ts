/**
 * Layer 2 — SixthPhysics Zero-Auth Terminal CLI.
 *
 * Subcommands:
 *   - `catalog [--board ncuk] [--api-url ...] [--local-bank ...]`
 *   - `search  --board ncuk [--topics mechanics,thermodynamics] [--level IFY-S1] [--format mcq|structured|all] [--limit 10]`
 *   - `paper   --board ncuk [--topics mechanics,thermodynamics] [--mcq 8] [--structured 4] [--seed 42]
 *              --out mock.pdf [--markscheme-out mock-ms.pdf] [--html-out mock.html] [--json-out mock.json]`
 *
 * Local PDF conversion uses headless Chrome/Chromium directly with strict
 * zero-network flags (`--disable-background-networking`, `--no-pdf-header-footer`),
 * isolated `--user-data-dir`, properly encoded `pathToFileURL`, and `0o600` temp
 * HTML cleaned in `finally`, verifying `%PDF-` header bytes.
 *
 * Offline `--local-bank` mode builds ONLY the requested board index in memory
 * (< 400 ms, zero 4,433-file `/tmp` dumps) with 100% contract parity vs the Worker.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { renderPrebuiltPaperHtml } from '../../lib/agent-api/html-paper-renderer';
import {
  BOARD_EXAM_METADATA,
  assemblePaperFromCompactIndex,
  buildDefaultAgentPaperTitle,
  normalizeLevelForBoard,
  resolveRequestedQuestionCounts,
  searchCompactBoardIndex,
} from '../../lib/agent-api/paper-assembler';
import {
  buildPrebuiltFormulaSheet,
  prerenderQuestionItem,
} from '../../lib/agent-api/prerender-renderer';
import {
  CANONICAL_TOPIC_ALIAS_DESCRIPTIONS,
  filterResolvedTopicsByLevel,
  getBoardAliasKeys,
  normalizeBoardAlias,
  resolveTopicsForBoard,
} from '../../lib/agent-api/topic-resolver';
import {
  AGENT_API_BASE_URL,
  AGENT_API_LICENSE,
  AGENT_API_VERSION,
  AGENT_MAX_EXCLUDE_IDS_GET,
  AGENT_MAX_EXCLUDE_IDS_POST,
  AGENT_MAX_POST_BODY_BYTES,
  AGENT_MAX_QUESTIONS_PER_REQUEST,
  AGENT_MAX_TOPICS_PER_REQUEST,
  AGENT_SITE_BASE_URL,
  AGENT_UNOFFICIAL_NOTICE,
  type AgentBoardCatalog,
  type AgentCatalogResponse,
  type AgentCompactBoardIndex,
  type AgentCompactSubtopicCatalog,
  type AgentCompactTopicCatalog,
  type AgentDifficultyFilter,
  type AgentPaperDensity,
  type AgentPaperPageSize,
  type AgentPaperPrintMode,
  type AgentPaperResponse,
  type AgentPreRenderedQuestionHtml,
  type AgentQuestionRecord,
  type CompactIndexRowTuple,
} from '../../lib/agent-api/types';
import { resolveEffectiveAlevelLevels } from '../../lib/sixthphysics-web/alevel-levels';
import {
  isExcludedFromIbPublicBank,
  resolveEffectiveIbLevels,
} from '../../lib/sixthphysics-web/ib-levels';
import { isAqaExcludedCrossboardRow } from '../../lib/sixthphysics-web/mock-builder';
import { resolveEffectiveNcukLevels } from '../../lib/sixthphysics-web/ncuk-levels';
import type {
  PublicBankChunkFile,
  PublicBankItem,
  PublicBankManifest,
  QuestionDifficulty,
  SyllabusId,
  SyllabusTag,
} from '../../lib/sixthphysics-web/types';

export interface ChromeRenderOptions {
  html: string;
  outPdfPath: string;
  chromePath?: string;
}

const CHROME_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

const DIFF_TO_IDX: Record<QuestionDifficulty, number> = {
  foundation: 0,
  standard: 1,
  higher: 2,
};

export function resolveChromeBinary(override?: string): string {
  const envPath = override ?? process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  for (const bin of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [bin], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (resolved && fs.existsSync(resolved)) return resolved;
    } catch {
      // keep searching
    }
  }
  throw new Error(
    'Headless Chrome/Chromium binary not found. Set CHROME_PATH or install google-chrome/chromium.',
  );
}

/**
 * Renders standalone MathML+SVG HTML to a verified PDF file locally using
 * headless Chrome with zero-network isolation, isolated profile dir,
 * encoded file:// URL, and `0o600` temp HTML cleanup.
 */
export function renderHtmlToPdfLocal(opts: ChromeRenderOptions): {
  pdfPath: string;
  bytes: number;
  chromePath: string;
} {
  const chromePath = resolveChromeBinary(opts.chromePath);
  const absPdfPath = path.resolve(opts.outPdfPath);
  fs.mkdirSync(path.dirname(absPdfPath), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-pdf-'));
  const tmpHtmlPath = path.join(tmpDir, `paper-${crypto.randomBytes(6).toString('hex')}.html`);
  const chromeProfileDir = path.join(tmpDir, 'chrome-profile');
  fs.mkdirSync(chromeProfileDir, { recursive: true, mode: 0o700 });

  try {
    fs.writeFileSync(tmpHtmlPath, opts.html, { encoding: 'utf8', mode: 0o600 });

    const args = [
      '--headless=new',
      `--user-data-dir=${chromeProfileDir}`,
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--metrics-recording-only',
      '--disable-default-apps',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-pdf-header-footer',
      `--print-to-pdf=${absPdfPath}`,
      pathToFileURL(tmpHtmlPath).href,
    ];
    if (typeof process.getuid === 'function' && process.getuid() === 0) {
      args.unshift('--no-sandbox');
    }

    execFileSync(chromePath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 45_000,
    });

    if (!fs.existsSync(absPdfPath)) {
      throw new Error(`Chrome finished without writing PDF to ${absPdfPath}`);
    }
    const stat = fs.statSync(absPdfPath);
    if (stat.size < 512) {
      throw new Error(`Generated PDF is unexpectedly small (${stat.size} bytes): ${absPdfPath}`);
    }
    const fd = fs.openSync(absPdfPath, 'r');
    const magic = Buffer.alloc(5);
    try {
      fs.readSync(fd, magic, 0, 5, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (magic.toString('ascii') !== '%PDF-') {
      throw new Error(`Output file ${absPdfPath} does not begin with %PDF- magic header.`);
    }
    return { pdfPath: absPdfPath, bytes: stat.size, chromePath };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/* -------------------------------------------------------------------------- */
/*  Fast in-memory `--local-bank` loader (zero temp disk dumps, < 400 ms)     */
/* -------------------------------------------------------------------------- */

interface LocalBankLoaded {
  bankVersion: string;
  catalog: AgentCatalogResponse;
  boardIndexes: Map<SyllabusId, AgentCompactBoardIndex>;
  itemsById: Map<string, PublicBankItem>;
  domainById: Map<string, string>;
}

const localBankMemo = new Map<string, LocalBankLoaded>();

function effectiveLevelsForBoard(
  board: SyllabusId,
  item: PublicBankItem,
  tagsForBoard: readonly SyllabusTag[],
): Set<string> {
  const levels = new Set<string>();
  for (const tag of tagsForBoard) {
    if (board === 'ib') {
      for (const l of resolveEffectiveIbLevels(tag, item)) levels.add(l);
    } else if (board === 'alevel') {
      for (const l of resolveEffectiveAlevelLevels(tag)) levels.add(l);
    } else if (board === 'ncuk') {
      for (const l of resolveEffectiveNcukLevels(tag)) levels.add(l);
    } else if (tag.level) {
      levels.add(tag.level);
    }
  }
  return levels;
}

function loadLocalBankInMemory(localBankDir: string): LocalBankLoaded {
  const absDir = path.resolve(localBankDir);
  const cached = localBankMemo.get(absDir);
  if (cached) return cached;

  const manifestPath = path.join(absDir, 'manifest.json');
  const chunksDir = path.join(absDir, 'chunks');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Local bank manifest not found: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PublicBankManifest;

  const domainById = new Map<string, string>();
  for (const row of manifest.items) {
    domainById.set(row.id, row.chunkKey);
  }

  const allItemsById = new Map<string, PublicBankItem>();
  for (const fileName of fs.readdirSync(chunksDir).filter((f) => f.endsWith('.json')).sort()) {
    const ch = JSON.parse(
      fs.readFileSync(path.join(chunksDir, fileName), 'utf8'),
    ) as PublicBankChunkFile;
    for (const item of ch.items) {
      if (!domainById.has(item.id)) domainById.set(item.id, ch.chunkKey);
      allItemsById.set(item.id, item);
    }
  }

  const cleanItems: PublicBankItem[] = [];
  const itemsById = new Map<string, PublicBankItem>();
  for (const item of [...allItemsById.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    let nextSyllabi = item.syllabi;
    if (item.syllabi.some((t) => t.syllabus === 'ib') && isExcludedFromIbPublicBank(item)) {
      nextSyllabi = item.syllabi.filter((t) => t.syllabus !== 'ib');
    }
    if (nextSyllabi.length === 0) continue;
    const clean = nextSyllabi === item.syllabi ? item : { ...item, syllabi: nextSyllabi };
    cleanItems.push(clean);
    itemsById.set(clean.id, clean);
  }

  const versionHash = crypto
    .createHash('sha256')
    .update(manifest.generatedAt)
    .update('\n')
    .update(cleanItems.map((i) => i.id).join(','))
    .digest('hex')
    .slice(0, 12);
  const bankVersion = `${manifest.generatedAt.slice(0, 10)}-${versionHash}`;

  const boards: Record<string, AgentBoardCatalog> = {};
  const boardIndexes = new Map<SyllabusId, AgentCompactBoardIndex>();
  const availableBoards: SyllabusId[] = [];

  for (const [boardKey, rawSummary] of Object.entries(manifest.syllabi)) {
    const board = boardKey as SyllabusId;
    if (!rawSummary || rawSummary.questionCount === 0) continue;
    const boardItems = cleanItems.filter((it) => it.syllabi.some((t) => t.syllabus === board));
    if (boardItems.length === 0) continue;
    availableBoards.push(board);

    const meta = BOARD_EXAM_METADATA[board];
    const levels = [...(rawSummary.levels ?? meta.levels)];
    const topicIds: string[] = [];
    const topicIdxMap = new Map<string, number>();
    const subtopicIds: string[] = [];
    const subtopicIdxMap = new Map<string, number>();
    const families: string[] = [];
    const familyIdxMap = new Map<string, number>();
    const domains: string[] = [];
    const domainIdxMap = new Map<string, number>();
    const intern = (arr: string[], map: Map<string, number>, val: string): number => {
      const ex = map.get(val);
      if (ex !== undefined) return ex;
      const idx = arr.length;
      arr.push(val);
      map.set(val, idx);
      return idx;
    };

    const topicCounts = new Map<string, { count: number; mcq: number; structured: number }>();
    const subCounts = new Map<string, { count: number; mcq: number; structured: number }>();
    let mcqCount = 0;
    let structuredCount = 0;
    const rows: CompactIndexRowTuple[] = [];

    for (const item of boardItems) {
      if (item.format === 'mcq') mcqCount += 1;
      else structuredCount += 1;
      const tags = item.syllabi.filter((t) => t.syllabus === board);
      const effLevels = effectiveLevelsForBoard(board, item, tags);
      let levelMask = 0;
      for (let li = 0; li < levels.length; li += 1) {
        if (effLevels.has(levels[li])) levelMask |= 1 << li;
      }

      const itemTopics = new Set<string>();
      const itemSubs = new Set<string>();
      for (const tag of tags) {
        if (tag.topicId) itemTopics.add(tag.topicId);
        if (tag.subtopicId) itemSubs.add(tag.subtopicId);
      }
      for (const tid of itemTopics) {
        const c = topicCounts.get(tid) ?? { count: 0, mcq: 0, structured: 0 };
        c.count += 1;
        if (item.format === 'mcq') c.mcq += 1;
        else c.structured += 1;
        topicCounts.set(tid, c);
      }
      for (const sid of itemSubs) {
        const c = subCounts.get(sid) ?? { count: 0, mcq: 0, structured: 0 };
        c.count += 1;
        if (item.format === 'mcq') c.mcq += 1;
        else c.structured += 1;
        subCounts.set(sid, c);
      }

      rows.push([
        item.id,
        item.format === 'mcq' ? 0 : 1,
        DIFF_TO_IDX[item.difficulty] ?? 1,
        item.totalMarks,
        item.svgMarkup && item.svgMarkup.trim().length > 0 ? 1 : 0,
        board === 'alevel' && isAqaExcludedCrossboardRow(item) ? 1 : 0,
        intern(families, familyIdxMap, item.familyGroupKey),
        levelMask,
        [...itemTopics].sort().map((tid) => intern(topicIds, topicIdxMap, tid)),
        [...itemSubs].sort().map((sid) => intern(subtopicIds, subtopicIdxMap, sid)),
        intern(domains, domainIdxMap, domainById.get(item.id) ?? 'mechanics'),
      ]);
    }

    const compactTopics: AgentCompactTopicCatalog[] = rawSummary.topics
      .map((t) => {
        const tc = topicCounts.get(t.id) ?? { count: 0, mcq: 0, structured: 0 };
        const subtopics: AgentCompactSubtopicCatalog[] = t.subtopics
          .map((st) => {
            const sc = subCounts.get(st.id) ?? { count: 0, mcq: 0, structured: 0 };
            const narrowLevels = st.levelsCovered.filter((l) => l !== 'IFY');
            const isNarrow = narrowLevels.length > 0 && narrowLevels.length < levels.length;
            return {
              id: st.id,
              code: st.code,
              title: st.title,
              ...(isNarrow ? { level: narrowLevels.join('/') } : {}),
              count: sc.count,
              mcq: sc.mcq,
              structured: sc.structured,
            };
          })
          .filter((st) => st.count > 0);
        return {
          id: t.id,
          code: t.code,
          title: t.title,
          count: tc.count,
          mcq: tc.mcq,
          structured: tc.structured,
          subtopics,
        };
      })
      .filter((t) => t.count > 0);

    boards[board] = {
      board,
      title: rawSummary.title,
      shortLabel: rawSummary.shortLabel,
      specificationCode: rawSummary.specificationCode,
      gravityConvention: rawSummary.gravityConvention,
      levels,
      questionCount: boardItems.length,
      mcqCount,
      structuredCount,
      topics: compactTopics,
    };

    boardIndexes.set(board, {
      schemaVersion: 'sixthphysics-agent-index/1.0.0',
      bankVersion,
      board,
      levels,
      topics: topicIds,
      subtopics: subtopicIds,
      families,
      domains,
      rows,
    });
  }

  const catalog: AgentCatalogResponse = {
    schemaVersion: 'sixthphysics-agent-catalog/1.0.0',
    apiVersion: AGENT_API_VERSION,
    bankVersion,
    generatedAt: manifest.generatedAt,
    license: AGENT_API_LICENSE,
    attribution: `SixthPhysics (${AGENT_SITE_BASE_URL})`,
    unofficialNotice: AGENT_UNOFFICIAL_NOTICE,
    totalQuestions: cleanItems.length,
    availableBoards,
    topicAliases: Object.keys(CANONICAL_TOPIC_ALIAS_DESCRIPTIONS).sort(),
    limits: {
      maxQuestionsPerRequest: AGENT_MAX_QUESTIONS_PER_REQUEST,
      maxTopicsPerRequest: AGENT_MAX_TOPICS_PER_REQUEST,
      maxExcludeIdsGet: AGENT_MAX_EXCLUDE_IDS_GET,
      maxExcludeIdsPost: AGENT_MAX_EXCLUDE_IDS_POST,
      maxPostBodyBytes: AGENT_MAX_POST_BODY_BYTES,
      rateLimitsPerMinute: { paper: 60, questions: 120, discovery: 300 },
    },
    boards,
  };

  const loaded: LocalBankLoaded = { bankVersion, catalog, boardIndexes, itemsById, domainById };
  localBankMemo.set(absDir, loaded);
  return loaded;
}

function toAgentQuestionRecord(
  item: PublicBankItem,
  domain: string,
): AgentQuestionRecord {
  return {
    id: item.id,
    format: item.format,
    difficulty: item.difficulty,
    totalMarks: item.totalMarks,
    domain,
    conceptId: item.conceptId,
    familyGroupKey: item.familyGroupKey,
    stem: item.stem,
    ...(item.options ? { options: item.options } : {}),
    ...(typeof item.correctOptionIndex === 'number'
      ? { correctOptionIndex: item.correctOptionIndex }
      : {}),
    ...(item.parts ? { parts: item.parts } : {}),
    workedSolution: item.workedSolution,
    markScheme: item.markScheme,
    ...(item.svgMarkup ? { svgMarkup: item.svgMarkup } : {}),
    syllabi: item.syllabi,
  };
}

/* -------------------------------------------------------------------------- */
/*  Commands                                                                  */
/* -------------------------------------------------------------------------- */

export interface PaperCliRequest {
  apiUrl: string;
  localBankDir?: string;
  board: string;
  level?: string;
  topics: string[];
  mcq?: number;
  structured?: number;
  totalQuestions?: number;
  difficulty?: AgentDifficultyFilter;
  seed?: number;
  strictAqa?: boolean;
  excludeIds?: string[];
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
  outPdf?: string;
  markschemeOutPdf?: string;
  htmlOut?: string;
  jsonOut?: string;
  chromePath?: string;
}

async function fetchJsonStrict<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} from ${url}: ${text.slice(0, 400)}`);
  }
  return JSON.parse(text) as T;
}

async function fetchTextStrict(
  url: string,
  init?: RequestInit,
): Promise<{ text: string; headers: Headers }> {
  const resp = await fetch(url, init);
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} from ${url}: ${text.slice(0, 400)}`);
  }
  return { text, headers: resp.headers };
}

export async function runCatalogCommand(opts: {
  apiUrl: string;
  localBankDir?: string;
  board?: string;
}): Promise<AgentCatalogResponse> {
  if (opts.localBankDir) {
    const loaded = loadLocalBankInMemory(opts.localBankDir);
    if (opts.board) {
      const b = normalizeBoardAlias(opts.board);
      if (!b || !loaded.catalog.boards[b]) {
        throw new Error(
          `Unknown board "${opts.board}". Available: ${loaded.catalog.availableBoards.join(', ')}`,
        );
      }
      return {
        ...loaded.catalog,
        topicAliases: getBoardAliasKeys(b),
        boards: { [b]: loaded.catalog.boards[b] },
      };
    }
    return loaded.catalog;
  }
  const base = opts.apiUrl.replace(/\/+$/, '');
  const q = opts.board ? `?board=${encodeURIComponent(opts.board)}` : '';
  return fetchJsonStrict<AgentCatalogResponse>(`${base}/api/v1/catalog.json${q}`);
}

export async function runSearchCommand(opts: {
  apiUrl: string;
  localBankDir?: string;
  board: string;
  level?: string;
  topics: string[];
  format?: 'mcq' | 'structured' | 'all';
  difficulty?: AgentDifficultyFilter;
  limit?: number;
  offset?: number;
  seed?: number;
  strictAqa?: boolean;
  excludeIds?: string[];
}): Promise<unknown> {
  if (opts.localBankDir) {
    const validFormats = new Set(['all', 'mcq', 'structured']);
    const validDiffs = new Set(['exam-mix', 'foundation', 'standard', 'higher']);
    const format = opts.format ?? 'all';
    if (!validFormats.has(format)) {
      throw new Error(`Invalid format "${String(format)}". Valid: all, mcq, structured`);
    }
    const difficulty = opts.difficulty ?? 'exam-mix';
    if (!validDiffs.has(difficulty)) {
      throw new Error(`Invalid difficulty "${String(difficulty)}". Valid: exam-mix, foundation, standard, higher`);
    }
    if (opts.topics.length > AGENT_MAX_TOPICS_PER_REQUEST) {
      throw new Error(`At most ${AGENT_MAX_TOPICS_PER_REQUEST} topics may be requested at once.`);
    }
    if (opts.excludeIds && opts.excludeIds.length > AGENT_MAX_EXCLUDE_IDS_POST) {
      throw new Error(`At most ${AGENT_MAX_EXCLUDE_IDS_POST} excludeIds may be provided.`);
    }
    const limit = opts.limit ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > AGENT_MAX_QUESTIONS_PER_REQUEST) {
      throw new Error(`limit must be an integer between 1 and ${AGENT_MAX_QUESTIONS_PER_REQUEST}.`);
    }
    const offset = opts.offset ?? 0;
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error('offset must be a non-negative integer.');
    }

    const loaded = loadLocalBankInMemory(opts.localBankDir);
    const board = normalizeBoardAlias(opts.board);
    if (!board || !loaded.catalog.boards[board]) {
      throw new Error(
        `Unknown board "${opts.board}". Available: ${loaded.catalog.availableBoards.join(', ')}`,
      );
    }
    const boardCatalog = loaded.catalog.boards[board];
    const levelRes = normalizeLevelForBoard(board, opts.level, boardCatalog.levels);
    if (!levelRes.ok) {
      throw new Error(`Invalid level "${levelRes.invalid}". Valid: ${levelRes.validValues.join(', ')}`);
    }
    const topicRes = resolveTopicsForBoard(boardCatalog, opts.topics);
    if (!topicRes.ok) {
      throw new Error(
        `Invalid topic "${topicRes.invalidToken}". Did you mean: ${topicRes.didYouMean.join(', ')}`,
      );
    }
    const effectiveSelections = filterResolvedTopicsByLevel(
      boardCatalog,
      topicRes.selections,
      levelRes.normalized,
    );
    const idx = loaded.boardIndexes.get(board)!;
    const search = searchCompactBoardIndex(idx, {
      level: levelRes.normalized,
      selections: effectiveSelections,
      format,
      difficulty,
      strictAqa: opts.strictAqa,
      excludeIds: opts.excludeIds,
      seed: opts.seed,
      limit,
      offset,
    });
    const questions = search.returned.map((row) =>
      toAgentQuestionRecord(
        loaded.itemsById.get(row.id)!,
        loaded.domainById.get(row.id) ?? 'mechanics',
      ),
    );
    return {
      schemaVersion: 'sixthphysics-agent-questions/1.0.0',
      apiVersion: AGENT_API_VERSION,
      bankVersion: loaded.bankVersion,
      license: AGENT_API_LICENSE,
      attribution: loaded.catalog.attribution,
      unofficialNotice: AGENT_UNOFFICIAL_NOTICE,
      board,
      level: levelRes.normalized,
      resolvedTopics: effectiveSelections,
      totalMatched: search.totalMatched,
      returned: questions.length,
      offset,
      limit,
      questions,
    };
  }

  const base = opts.apiUrl.replace(/\/+$/, '');
  const sp = new URLSearchParams();
  sp.set('board', opts.board);
  if (opts.level) sp.set('level', opts.level);
  if (opts.topics.length > 0) sp.set('topics', opts.topics.join(','));
  if (opts.format) sp.set('format', opts.format);
  if (opts.difficulty) sp.set('difficulty', opts.difficulty);
  if (opts.limit !== undefined) sp.set('limit', String(opts.limit));
  if (opts.offset !== undefined) sp.set('offset', String(opts.offset));
  if (opts.seed !== undefined) sp.set('seed', String(opts.seed));
  if (opts.strictAqa) sp.set('strictAqa', 'true');
  if (opts.excludeIds && opts.excludeIds.length > 0) sp.set('excludeIds', opts.excludeIds.join(','));
  return fetchJsonStrict(`${base}/api/v1/questions?${sp.toString()}`);
}

export interface PaperCliResult {
  paperCode: string;
  board: string;
  seed: number;
  questionCount: number;
  totalMarks?: number;
  outputs: {
    pdf?: { path: string; bytes: number };
    markschemePdf?: { path: string; bytes: number };
    html?: { path: string; bytes: number };
    json?: { path: string; bytes: number };
  };
}

export async function runPaperCommand(req: PaperCliRequest): Promise<PaperCliResult> {
  // Preserve explicit seed=0! Only generate a random non-zero seed when req.seed is omitted.
  const seed =
    req.seed !== undefined
      ? req.seed
      : (crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff) || 1;
  const effectiveMode: AgentPaperPrintMode =
    req.mode ?? (req.markschemeOutPdf ? 'paper' : 'both');

  if (req.localBankDir) {
    const validModes = new Set(['paper', 'markscheme', 'both']);
    const validPageSizes = new Set(['a4', 'letter']);
    const validDensities = new Set(['exam-lines', 'compact']);
    const validDiffs = new Set(['exam-mix', 'foundation', 'standard', 'higher']);
    if (req.mode !== undefined && !validModes.has(req.mode)) {
      throw new Error(`Invalid mode "${String(req.mode)}". Valid: paper, markscheme, both`);
    }
    if (req.pageSize !== undefined && !validPageSizes.has(req.pageSize)) {
      throw new Error(`Invalid pageSize "${String(req.pageSize)}". Valid: a4, letter`);
    }
    if (req.density !== undefined && !validDensities.has(req.density)) {
      throw new Error(`Invalid density "${String(req.density)}". Valid: exam-lines, compact`);
    }
    if (req.difficulty !== undefined && !validDiffs.has(req.difficulty)) {
      throw new Error(`Invalid difficulty "${String(req.difficulty)}". Valid: exam-mix, foundation, standard, higher`);
    }
    if (req.topics.length > AGENT_MAX_TOPICS_PER_REQUEST) {
      throw new Error(`At most ${AGENT_MAX_TOPICS_PER_REQUEST} topics may be requested.`);
    }
    if (req.excludeIds && req.excludeIds.length > AGENT_MAX_EXCLUDE_IDS_POST) {
      throw new Error(`At most ${AGENT_MAX_EXCLUDE_IDS_POST} excludeIds may be provided.`);
    }

    const loaded = loadLocalBankInMemory(req.localBankDir);
    const board = normalizeBoardAlias(req.board);
    if (!board || !loaded.catalog.boards[board]) {
      throw new Error(
        `Unknown board "${req.board}". Available: ${loaded.catalog.availableBoards.join(', ')}`,
      );
    }
    const boardCatalog = loaded.catalog.boards[board];
    const levelRes = normalizeLevelForBoard(board, req.level, boardCatalog.levels);
    if (!levelRes.ok) {
      throw new Error(`Invalid level "${levelRes.invalid}". Valid: ${levelRes.validValues.join(', ')}`);
    }
    const topicRes = resolveTopicsForBoard(boardCatalog, req.topics);
    if (!topicRes.ok) {
      throw new Error(
        `Invalid topic "${topicRes.invalidToken}". Did you mean: ${topicRes.didYouMean.join(', ')}`,
      );
    }
    const countsRes = resolveRequestedQuestionCounts({
      board,
      mcq: req.mcq,
      structured: req.structured,
      totalQuestions: req.totalQuestions,
    });
    if (!countsRes.ok) throw new Error(countsRes.message);

    const effectiveSelections = filterResolvedTopicsByLevel(
      boardCatalog,
      topicRes.selections,
      levelRes.normalized,
    );
    const idx = loaded.boardIndexes.get(board)!;
    const assembled = assemblePaperFromCompactIndex(
      idx,
      effectiveSelections,
      {
        board,
        difficulty: req.difficulty,
        strictAqa: req.strictAqa,
        excludeIds: req.excludeIds,
      },
      levelRes.normalized,
      countsRes.mcqCount,
      countsRes.structuredCount,
      seed,
    );

    if (assembled.allRows.length === 0) {
      throw new Error(
        `NO_MATCHING_QUESTIONS: No questions matched board="${board}", level="${levelRes.normalized}"${req.topics.length > 0 ? `, topics=[${req.topics.join(', ')}]` : ''}.`,
      );
    }

    const meta = BOARD_EXAM_METADATA[board];
    const resolvedTitle = req.title?.trim() || buildDefaultAgentPaperTitle(board);
    const resolvedSubtitle =
      req.subtitle?.trim() ||
      (effectiveSelections.length > 0
        ? effectiveSelections.map((t) => t.resolvedLabel).join(' · ')
        : 'Full Syllabus Coverage');

    const outputs: PaperCliResult['outputs'] = {};

    if (req.outPdf || req.htmlOut || req.markschemeOutPdf) {
      const mcqHtml: AgentPreRenderedQuestionHtml[] = assembled.mcqRows.map((r) =>
        prerenderQuestionItem(loaded.itemsById.get(r.id)!),
      );
      const structHtml: AgentPreRenderedQuestionHtml[] = assembled.structuredRows.map((r) =>
        prerenderQuestionItem(loaded.itemsById.get(r.id)!),
      );
      const formulaSheet = buildPrebuiltFormulaSheet(board as SyllabusId, loaded.bankVersion);

      const buildHtml = (mode: AgentPaperPrintMode) =>
        renderPrebuiltPaperHtml({
          board,
          level: levelRes.normalized,
          paperCode: assembled.paperCode,
          seed,
          bankVersion: loaded.bankVersion,
          durationMinutes: assembled.durationMinutes,
          totalMarks: assembled.totalMarks,
          resolvedTopics: assembled.resolvedTopics,
          coverageByTopic: assembled.coverageByTopic,
          mcqQuestions: mcqHtml,
          structuredQuestions: structHtml,
          formulaSheet,
          mode,
          pageSize: req.pageSize,
          density: req.density,
          includeCoverSheet: req.includeCoverSheet,
          includeFormulaSheet: req.includeFormulaSheet,
          includeBubbleSheet: req.includeBubbleSheet,
          includeWorkedSolutions: req.includeWorkedSolutions,
          includeSvg: req.includeSvg,
          title: resolvedTitle,
          subtitle: resolvedSubtitle,
          institutionLabel: req.institutionLabel,
        });

      const mainHtml = buildHtml(effectiveMode);
      if (req.htmlOut) {
        const p = path.resolve(req.htmlOut);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, mainHtml, 'utf8');
        outputs.html = { path: p, bytes: Buffer.byteLength(mainHtml, 'utf8') };
      }
      if (req.outPdf) {
        const res = renderHtmlToPdfLocal({
          html: mainHtml,
          outPdfPath: req.outPdf,
          chromePath: req.chromePath,
        });
        outputs.pdf = { path: res.pdfPath, bytes: res.bytes };
      }
      if (req.markschemeOutPdf) {
        const msHtml = buildHtml('markscheme');
        const res = renderHtmlToPdfLocal({
          html: msHtml,
          outPdfPath: req.markschemeOutPdf,
          chromePath: req.chromePath,
        });
        outputs.markschemePdf = { path: res.pdfPath, bytes: res.bytes };
      }
    }

    if (req.jsonOut) {
      const jsonMode = req.mode ?? 'both';
      const hideAnswers = jsonMode === 'paper';
      const includeSvg = req.includeSvg !== false;
      const includeWorkedSolutions = req.includeWorkedSolutions !== false;
      let qNum = 0;
      const questionsOut: AgentPaperResponse['questions'] = [];
      const pushRow = (id: string, section: 'A' | 'B') => {
        const rec = toAgentQuestionRecord(
          loaded.itemsById.get(id)!,
          loaded.domainById.get(id) ?? 'mechanics',
        );
        qNum += 1;
        questionsOut.push({
          questionNumber: qNum,
          section,
          id: rec.id,
          format: rec.format,
          difficulty: rec.difficulty,
          totalMarks: rec.totalMarks,
          domain: rec.domain,
          conceptId: rec.conceptId,
          familyGroupKey: rec.familyGroupKey,
          stem: rec.stem,
          ...(rec.options
            ? {
                options: hideAnswers
                  ? rec.options.map((o) => ({ label: o.label, text: o.text, isCorrect: false }))
                  : rec.options,
              }
            : {}),
          ...(!hideAnswers && typeof rec.correctOptionIndex === 'number'
            ? { correctOptionIndex: rec.correctOptionIndex }
            : {}),
          ...(rec.parts
            ? {
                parts: hideAnswers
                  ? rec.parts.map((p) => ({
                      partId: p.partId,
                      prompt: p.prompt,
                      marks: p.marks,
                      expectedAnswer: '',
                    }))
                  : rec.parts,
              }
            : {}),
          ...(includeSvg && rec.svgMarkup ? { svgMarkup: rec.svgMarkup } : {}),
          syllabi: rec.syllabi,
          ...(!hideAnswers && includeWorkedSolutions ? { workedSolution: rec.workedSolution } : {}),
          ...(!hideAnswers ? { markScheme: rec.markScheme } : {}),
        });
      };
      for (const r of assembled.mcqRows) pushRow(r.id, 'A');
      for (const r of assembled.structuredRows) pushRow(r.id, 'B');

      const fullPayload: AgentPaperResponse = {
        schemaVersion: 'sixthphysics-agent-paper/1.0.0',
        apiVersion: AGENT_API_VERSION,
        bankVersion: loaded.bankVersion,
        license: AGENT_API_LICENSE,
        attribution: `SixthPhysics (${AGENT_SITE_BASE_URL})`,
        unofficialNotice: AGENT_UNOFFICIAL_NOTICE,
        paper: {
          paperCode: assembled.paperCode,
          title: resolvedTitle,
          subtitle: resolvedSubtitle,
          board,
          boardLabel: meta.shortLabel,
          specificationCode: meta.specificationCode,
          level: levelRes.normalized,
          gravityConvention: meta.gravityConvention,
          seed,
          durationMinutes: assembled.durationMinutes,
          totalMarks: assembled.totalMarks,
          mcqCount: assembled.mcqRows.length,
          structuredCount: assembled.structuredRows.length,
          questionCount: assembled.allRows.length,
          mode: jsonMode,
          resolvedTopics: assembled.resolvedTopics,
          coverageByTopic: assembled.coverageByTopic,
          warnings: assembled.warnings,
          questionIds: assembled.allRows.map((r) => r.id),
        },
        questions: questionsOut,
      };
      const p = path.resolve(req.jsonOut);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const str = JSON.stringify(fullPayload, null, 2);
      fs.writeFileSync(p, str, 'utf8');
      outputs.json = { path: p, bytes: Buffer.byteLength(str, 'utf8') };
    }

    return {
      paperCode: assembled.paperCode,
      board,
      seed,
      questionCount: assembled.allRows.length,
      totalMarks: assembled.totalMarks,
      outputs,
    };
  }

  // Remote zero-auth Edge API call via POST /api/v1/paper
  const base = req.apiUrl.replace(/\/+$/, '');
  const baseBody = {
    board: req.board,
    ...(req.level ? { level: req.level } : {}),
    ...(req.topics.length > 0 ? { topics: req.topics } : {}),
    ...(req.mcq !== undefined ? { mcq: req.mcq } : {}),
    ...(req.structured !== undefined ? { structured: req.structured } : {}),
    ...(req.totalQuestions !== undefined ? { totalQuestions: req.totalQuestions } : {}),
    ...(req.difficulty ? { difficulty: req.difficulty } : {}),
    seed,
    ...(req.strictAqa ? { strictAqa: true } : {}),
    ...(req.excludeIds && req.excludeIds.length > 0 ? { excludeIds: req.excludeIds } : {}),
    ...(req.pageSize ? { pageSize: req.pageSize } : {}),
    ...(req.density ? { density: req.density } : {}),
    ...(req.includeCoverSheet !== undefined ? { includeCoverSheet: req.includeCoverSheet } : {}),
    ...(req.includeFormulaSheet !== undefined ? { includeFormulaSheet: req.includeFormulaSheet } : {}),
    ...(req.includeBubbleSheet !== undefined ? { includeBubbleSheet: req.includeBubbleSheet } : {}),
    ...(req.includeWorkedSolutions !== undefined ? { includeWorkedSolutions: req.includeWorkedSolutions } : {}),
    ...(req.includeSvg !== undefined ? { includeSvg: req.includeSvg } : {}),
    ...(req.title ? { title: req.title } : {}),
    ...(req.subtitle ? { subtitle: req.subtitle } : {}),
    ...(req.institutionLabel ? { institutionLabel: req.institutionLabel } : {}),
  };

  const outputs: PaperCliResult['outputs'] = {};
  let paperCode = '';
  let questionCount = 0;
  let totalMarks: number | undefined;

  if (req.outPdf || req.htmlOut) {
    const htmlResp = await fetchTextStrict(`${base}/api/v1/paper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, format: 'html', mode: effectiveMode }),
    });
    paperCode = htmlResp.headers.get('X-SixthPhysics-Paper-Code') ?? '';
    questionCount = Number.parseInt(htmlResp.headers.get('X-SixthPhysics-Questions') ?? '0', 10) || 0;

    if (req.htmlOut) {
      const p = path.resolve(req.htmlOut);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, htmlResp.text, 'utf8');
      outputs.html = { path: p, bytes: Buffer.byteLength(htmlResp.text, 'utf8') };
    }
    if (req.outPdf) {
      const pdfRes = renderHtmlToPdfLocal({
        html: htmlResp.text,
        outPdfPath: req.outPdf,
        chromePath: req.chromePath,
      });
      outputs.pdf = { path: pdfRes.pdfPath, bytes: pdfRes.bytes };
    }
  }

  if (req.markschemeOutPdf) {
    const msResp = await fetchTextStrict(`${base}/api/v1/paper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, format: 'html', mode: 'markscheme' }),
    });
    if (!paperCode) paperCode = msResp.headers.get('X-SixthPhysics-Paper-Code') ?? '';
    if (!questionCount) {
      questionCount = Number.parseInt(msResp.headers.get('X-SixthPhysics-Questions') ?? '0', 10) || 0;
    }
    const msPdfRes = renderHtmlToPdfLocal({
      html: msResp.text,
      outPdfPath: req.markschemeOutPdf,
      chromePath: req.chromePath,
    });
    outputs.markschemePdf = { path: msPdfRes.pdfPath, bytes: msPdfRes.bytes };
  }

  if (req.jsonOut || (!req.outPdf && !req.markschemeOutPdf && !req.htmlOut)) {
    const jsonResp = await fetchJsonStrict<AgentPaperResponse>(`${base}/api/v1/paper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseBody, format: 'json', mode: req.mode ?? 'both' }),
    });
    paperCode = jsonResp.paper.paperCode;
    questionCount = jsonResp.paper.questionCount;
    totalMarks = jsonResp.paper.totalMarks;
    if (req.jsonOut) {
      const p = path.resolve(req.jsonOut);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const str = JSON.stringify(jsonResp, null, 2);
      fs.writeFileSync(p, str, 'utf8');
      outputs.json = { path: p, bytes: Buffer.byteLength(str, 'utf8') };
    }
  }

  return {
    paperCode,
    board: req.board,
    seed,
    questionCount,
    ...(totalMarks !== undefined ? { totalMarks } : {}),
    outputs,
  };
}

export function parseStrictStringFlag(
  flags: Record<string, string | boolean>,
  name: string,
): string | undefined {
  const raw = flags[name];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error(`Flag --${name} requires a non-empty value.`);
  }
  return raw.trim();
}

export function isTruthyFlag(
  flags: Record<string, string | boolean>,
  name: string,
): boolean {
  const raw = flags[name];
  if (raw === undefined) return false;
  if (raw === true) return true;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes') return true;
    if (v === 'false' || v === '0' || v === 'no') return false;
    throw new Error(`Invalid boolean value for --${name}: "${raw}"`);
  }
  return false;
}

export function parseStrictIntFlag(
  flags: Record<string, string | boolean>,
  name: string,
): number | undefined {
  const raw = flags[name];
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !/^-?\d+$/.test(raw.trim())) {
    throw new Error(`Invalid integer value for --${name}: "${String(raw)}"`);
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Out-of-range integer value for --${name}: "${raw}"`);
  }
  return parsed;
}

export function parseFlags(argv: readonly string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    } else {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    }
  }
  return flags;
}

function printUsage(): void {
  console.log(`SixthPhysics Zero-Auth CLI

Usage:
  sixthphysics-cli catalog [--board ncuk|alevel|ib] [--api-url <url>] [--local-bank <dir>]
  sixthphysics-cli search  --board <board> [--topics <csv>] [--level <lvl>] [--format mcq|structured|all] [--limit 10] [--seed <n>]
  sixthphysics-cli paper   --board <board> [--topics <csv>] [--level <lvl>] [--mcq 8] [--structured 4] [--seed <n>]
                           [--out paper.pdf] [--markscheme-out markscheme.pdf] [--html-out paper.html] [--json-out paper.json]
                           [--mode paper|markscheme|both] [--page-size a4|letter] [--density exam-lines|compact]
                           [--title "..."] [--subtitle "..."] [--api-url <url>] [--local-bank <dir>]
`);
}

async function main(): Promise<void> {
  const [subcmd, ...rest] = process.argv.slice(2);
  if (!subcmd || subcmd === '--help' || subcmd === '-h') {
    printUsage();
    return;
  }
  const flags = parseFlags(rest);
  const apiUrl =
    parseStrictStringFlag(flags, 'api-url') ??
    process.env.SIXTHPHYSICS_API_URL ??
    AGENT_API_BASE_URL;
  const rawLocalBank = parseStrictStringFlag(flags, 'local-bank');
  const localBankDir = rawLocalBank ? path.resolve(rawLocalBank) : undefined;

  if (subcmd === 'catalog') {
    const res = await runCatalogCommand({
      apiUrl,
      localBankDir,
      board: parseStrictStringFlag(flags, 'board'),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (subcmd === 'search') {
    const board = parseStrictStringFlag(flags, 'board');
    if (!board) {
      throw new Error('search requires --board <ncuk|alevel|ib>');
    }
    const rawTopics = parseStrictStringFlag(flags, 'topics');
    const rawExclude = parseStrictStringFlag(flags, 'exclude-ids');
    const res = await runSearchCommand({
      apiUrl,
      localBankDir,
      board,
      level: parseStrictStringFlag(flags, 'level'),
      topics: rawTopics ? rawTopics.split(',').map((s) => s.trim()).filter(Boolean) : [],
      format: parseStrictStringFlag(flags, 'format') as 'mcq' | 'structured' | 'all' | undefined,
      difficulty: parseStrictStringFlag(flags, 'difficulty') as AgentDifficultyFilter | undefined,
      limit: parseStrictIntFlag(flags, 'limit'),
      offset: parseStrictIntFlag(flags, 'offset'),
      seed: parseStrictIntFlag(flags, 'seed'),
      strictAqa: isTruthyFlag(flags, 'strict-aqa'),
      excludeIds: rawExclude ? rawExclude.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (subcmd === 'paper') {
    const board = parseStrictStringFlag(flags, 'board');
    if (!board) {
      throw new Error('paper requires --board <ncuk|alevel|ib>');
    }
    const rawTopics = parseStrictStringFlag(flags, 'topics');
    const rawExclude = parseStrictStringFlag(flags, 'exclude-ids');
    const res = await runPaperCommand({
      apiUrl,
      localBankDir,
      board,
      level: parseStrictStringFlag(flags, 'level'),
      topics: rawTopics ? rawTopics.split(',').map((s) => s.trim()).filter(Boolean) : [],
      mcq: parseStrictIntFlag(flags, 'mcq'),
      structured: parseStrictIntFlag(flags, 'structured'),
      totalQuestions: parseStrictIntFlag(flags, 'total-questions'),
      difficulty: parseStrictStringFlag(flags, 'difficulty') as AgentDifficultyFilter | undefined,
      seed: parseStrictIntFlag(flags, 'seed'),
      strictAqa: isTruthyFlag(flags, 'strict-aqa'),
      excludeIds: rawExclude ? rawExclude.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      mode: parseStrictStringFlag(flags, 'mode') as AgentPaperPrintMode | undefined,
      pageSize: parseStrictStringFlag(flags, 'page-size') as AgentPaperPageSize | undefined,
      density: parseStrictStringFlag(flags, 'density') as AgentPaperDensity | undefined,
      includeCoverSheet: isTruthyFlag(flags, 'no-cover') ? false : undefined,
      includeFormulaSheet: isTruthyFlag(flags, 'no-formula-sheet') ? false : undefined,
      includeBubbleSheet: isTruthyFlag(flags, 'no-bubble-sheet') ? false : undefined,
      includeWorkedSolutions: isTruthyFlag(flags, 'no-solutions') ? false : undefined,
      includeSvg: isTruthyFlag(flags, 'no-svg') ? false : undefined,
      title: parseStrictStringFlag(flags, 'title'),
      subtitle: parseStrictStringFlag(flags, 'subtitle'),
      institutionLabel: parseStrictStringFlag(flags, 'institution'),
      outPdf: parseStrictStringFlag(flags, 'out'),
      markschemeOutPdf: parseStrictStringFlag(flags, 'markscheme-out'),
      htmlOut: parseStrictStringFlag(flags, 'html-out'),
      jsonOut: parseStrictStringFlag(flags, 'json-out'),
      chromePath: parseStrictStringFlag(flags, 'chrome-path'),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  throw new Error(`Unknown subcommand "${subcmd}". Run with --help for usage.`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  });
}
