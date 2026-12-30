/**
 * SixthPhysics Zero-Auth Agentic Practice Paper Edge API (Cloudflare Worker).
 *
 * Performance & Security Properties:
 *   - ZERO `katex`, ZERO DOM, ZERO Node, ZERO syllabus-catalogue imports.
 *   - < 5 ms pure Worker CPU: parses compact per-board index (~180-240 KB) +
 *     hydrates ONLY the exact <= 25 requested combined item files (`_internal/items/<id>.json`)
 *     in bounded concurrency batches of <= 5 (leaving headroom for concurrent formula-sheet
 *     load strictly <= Cloudflare's 6 simultaneous outgoing connections limit).
 *   - Native Cloudflare `[[ratelimits]]` bindings (`RL_PAPER` 60/min,
 *     `RL_QUESTIONS` 120/min, `RL_DISCOVERY` 300/min), keyed strictly by
 *     normalized `CF-Connecting-IP` (IPv4 or IPv6 /64, NEVER `X-Forwarded-For`),
 *     evaluated BEFORE cache or static asset reads.
 *   - Strict `/_internal/*` and `/data/*` firewall returning `404` BEFORE `env.ASSETS`.
 *   - RFC 9110 compliant `HEAD` (empty body after caching full GET) and `405` + `Allow` on all routes.
 *   - Streaming POST body cutoff at `16,384` bytes (`413 Payload Too Large`) + strict JSON field typing (`400`).
 *   - GET-only `caches.default` keyed on canonical URL including ALL response-shaping
 *     parameters + `bankVersion`; never caches POST or non-200 responses.
 *   - True dual asset loader: `env.ASSETS` primary with live fallback to `env.BANK_ORIGIN_URL`
 *     and origin-scoped settled-JSON isolate caching with 5-minute TTL on remote origins
 *     (zero cross-request in-flight I/O Promise sharing for `workerd` IoContext isolation).
 */

import { renderPrebuiltPaperHtml } from '../../../lib/agent-api/html-paper-renderer';
import {
  BOARD_EXAM_METADATA,
  assemblePaperFromCompactIndex,
  buildDefaultAgentPaperTitle,
  normalizeLevelForBoard,
  resolveRequestedQuestionCounts,
  searchCompactBoardIndex,
  type DecodedIndexRow,
} from '../../../lib/agent-api/paper-assembler';
import {
  filterResolvedTopicsByLevel,
  getBoardAliasKeys,
  normalizeBoardAlias,
  resolveTopicsForBoard,
} from '../../../lib/agent-api/topic-resolver';
import {
  AGENT_API_LICENSE,
  AGENT_API_VERSION,
  AGENT_MAX_EXCLUDE_IDS_GET,
  AGENT_MAX_EXCLUDE_IDS_POST,
  AGENT_MAX_INSTITUTION_CHARS,
  AGENT_MAX_POST_BODY_BYTES,
  AGENT_MAX_QUESTIONS_PER_REQUEST,
  AGENT_MAX_SUBTITLE_CHARS,
  AGENT_MAX_TITLE_CHARS,
  AGENT_MAX_TOPICS_PER_REQUEST,
  AGENT_SITE_BASE_URL,
  AGENT_UNOFFICIAL_NOTICE,
  type AgentCatalogResponse,
  type AgentCombinedItemAsset,
  type AgentCompactBoardIndex,
  type AgentDifficultyFilter,
  type AgentErrorResponse,
  type AgentPaperDensity,
  type AgentPaperOutputFormat,
  type AgentPaperPageSize,
  type AgentPaperPrintMode,
  type AgentPaperRequest,
  type AgentPaperResponse,
  type AgentPreRenderedQuestionHtml,
  type AgentPrebuiltFormulaSheet,
  type AgentQuestionRecord,
} from '../../../lib/agent-api/types';
import type { SyllabusId } from '../../../lib/sixthphysics-web/types';

export interface WorkerRateLimitBinding {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface WorkerAssetsBinding {
  fetch(input: Request | string): Promise<Response>;
}

export interface AgentApiEnv {
  ASSETS?: WorkerAssetsBinding;
  BANK_ORIGIN_URL?: string;
  RL_PAPER?: WorkerRateLimitBinding;
  RL_QUESTIONS?: WorkerRateLimitBinding;
  RL_DISCOVERY?: WorkerRateLimitBinding;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

const PAPER_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const DEFAULT_DOCS_URL = 'https://api.sixthphysics.co.uk/llms.txt';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, HEAD',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Expose-Headers':
    'X-SixthPhysics-Latency-Ms, X-SixthPhysics-Cache, X-SixthPhysics-Seed, X-SixthPhysics-Paper-Code, X-SixthPhysics-Questions, Retry-After',
};

const VALID_DIFFICULTIES = new Set<AgentDifficultyFilter>([
  'exam-mix',
  'foundation',
  'standard',
  'higher',
]);

/* -------------------------------------------------------------------------- */
/*  Origin-scoped per-isolate settled-JSON memoization with TTL               */
/* -------------------------------------------------------------------------- */

const REMOTE_CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number; // Infinity for immutable env.ASSETS deployment, epoch ms for remote BANK_ORIGIN_URL
}

const cachedCatalogByKey = new Map<string, CacheEntry<AgentCatalogResponse>>();
const cachedBoardIndexes = new Map<string, CacheEntry<AgentCompactBoardIndex>>();
const cachedFormulaSheets = new Map<string, CacheEntry<AgentPrebuiltFormulaSheet>>();

export function resetWorkerIsolateCaches(): void {
  cachedCatalogByKey.clear();
  cachedBoardIndexes.clear();
  cachedFormulaSheets.clear();
}

function getEnvCacheNamespace(env: AgentApiEnv): string {
  return `${env.ASSETS ? 'A' : '0'}|${env.BANK_ORIGIN_URL?.replace(/\/+$/, '') ?? ''}`;
}

async function fetchAssetResponseWithFallback(
  env: AgentApiEnv,
  absPath: string,
): Promise<{ resp: Response; fromRemote: boolean }> {
  const normalizedPath = absPath.startsWith('/') ? absPath : `/${absPath}`;

  if (env.ASSETS) {
    try {
      const assetsResp = await env.ASSETS.fetch(
        new Request(`https://assets.local${normalizedPath}`, { method: 'GET' }),
      );
      if (assetsResp.ok) {
        return { resp: assetsResp, fromRemote: false };
      }
      await assetsResp.body?.cancel().catch(() => {});
      if (!env.BANK_ORIGIN_URL) {
        throw new Error(`ASSETS_HTTP_${assetsResp.status}`);
      }
    } catch (err) {
      if (!env.BANK_ORIGIN_URL) {
        throw err;
      }
    }
  }

  if (env.BANK_ORIGIN_URL) {
    const origin = env.BANK_ORIGIN_URL.replace(/\/+$/, '');
    const remoteResp = await fetch(`${origin}${normalizedPath}`, { method: 'GET' });
    if (remoteResp.ok) {
      return { resp: remoteResp, fromRemote: true };
    }
    await remoteResp.body?.cancel().catch(() => {});
    throw new Error(`ORIGIN_HTTP_${remoteResp.status}`);
  }

  throw new Error('ASSET_BACKEND_UNCONFIGURED');
}

async function fetchInternalAssetJson<T>(
  env: AgentApiEnv,
  internalRelPath: string,
): Promise<{ value: T; fromRemote: boolean }> {
  const cleanPath = internalRelPath.replace(/^\/+/, '');
  // Never share in-flight I/O Promises across Cloudflare Worker requests (workerd IoContext isolation).
  const { resp, fromRemote } = await fetchAssetResponseWithFallback(
    env,
    `/_internal/${cleanPath}`,
  );
  const value = (await resp.json()) as T;
  return { value, fromRemote };
}

function getFreshEntry<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

async function loadCatalog(env: AgentApiEnv): Promise<AgentCatalogResponse> {
  const key = getEnvCacheNamespace(env);
  const cached = getFreshEntry(cachedCatalogByKey, key);
  if (cached) return cached;
  const { value, fromRemote } = await fetchInternalAssetJson<AgentCatalogResponse>(
    env,
    'catalog.json',
  );
  if (cachedCatalogByKey.size >= 4) {
    const oldest = cachedCatalogByKey.keys().next().value;
    if (oldest) cachedCatalogByKey.delete(oldest);
  }
  cachedCatalogByKey.set(key, {
    value,
    expiresAt: fromRemote ? Date.now() + REMOTE_CACHE_TTL_MS : Number.POSITIVE_INFINITY,
  });
  return value;
}

async function loadBoardIndex(
  env: AgentApiEnv,
  board: SyllabusId,
): Promise<AgentCompactBoardIndex> {
  const key = `${getEnvCacheNamespace(env)}:${board}`;
  const cached = getFreshEntry(cachedBoardIndexes, key);
  if (cached) return cached;
  const { value, fromRemote } = await fetchInternalAssetJson<AgentCompactBoardIndex>(
    env,
    `index-${board}.json`,
  );
  if (cachedBoardIndexes.size >= 4) {
    const oldest = cachedBoardIndexes.keys().next().value;
    if (oldest) cachedBoardIndexes.delete(oldest);
  }
  cachedBoardIndexes.set(key, {
    value,
    expiresAt: fromRemote ? Date.now() + REMOTE_CACHE_TTL_MS : Number.POSITIVE_INFINITY,
  });
  return value;
}

async function loadFormulaSheet(
  env: AgentApiEnv,
  board: SyllabusId,
): Promise<AgentPrebuiltFormulaSheet> {
  const key = `${getEnvCacheNamespace(env)}:${board}`;
  const cached = getFreshEntry(cachedFormulaSheets, key);
  if (cached) return cached;
  const { value, fromRemote } = await fetchInternalAssetJson<AgentPrebuiltFormulaSheet>(
    env,
    `formula-sheets-${board}.json`,
  );
  if (cachedFormulaSheets.size >= 4) {
    const oldest = cachedFormulaSheets.keys().next().value;
    if (oldest) cachedFormulaSheets.delete(oldest);
  }
  cachedFormulaSheets.set(key, {
    value,
    expiresAt: fromRemote ? Date.now() + REMOTE_CACHE_TTL_MS : Number.POSITIVE_INFINITY,
  });
  return value;
}

async function hydrateCombinedItems(
  env: AgentApiEnv,
  rows: readonly DecodedIndexRow[],
): Promise<Map<string, AgentCombinedItemAsset>> {
  const uniqueIds = [...new Set(rows.map((r) => r.id))];
  const result = new Map<string, AgentCombinedItemAsset>();

  // Hydrate ONLY the exact <= 25 requested items in batches of <= 5 so concurrent
  // formula-sheet fetch stays strictly <= Cloudflare's 6 simultaneous outgoing connections limit.
  const BATCH_SIZE = 5;
  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    const loaded = await Promise.all(
      batch.map(async (id) => {
        if (!/^[A-Za-z0-9._-]+$/.test(id)) {
          throw new Error('INVALID_ITEM_ID');
        }
        const { value } = await fetchInternalAssetJson<AgentCombinedItemAsset>(
          env,
          `items/${id}.json`,
        );
        return [id, value] as const;
      }),
    );
    for (const [id, asset] of loaded) {
      result.set(id, asset);
    }
  }

  return result;
}

/* -------------------------------------------------------------------------- */
/*  Security: IP normalization, Rate Limiting, Streaming Body Cutoff          */
/* -------------------------------------------------------------------------- */

/**
 * Normalizes `CF-Connecting-IP` (full IPv4 or IPv6 /64 prefix) for rate limiting.
 * NEVER trusts spoofable `X-Forwarded-For` headers.
 */
export function normalizeClientRateLimitKey(request: Request): string {
  const raw = request.headers.get('CF-Connecting-IP')?.trim();
  if (!raw) return 'unknown';

  const mappedV4 = raw.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mappedV4) return `v4:${mappedV4[1]}`;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(raw)) {
    return `v4:${raw}`;
  }

  if (raw.includes(':')) {
    const parts = raw.toLowerCase().split('::');
    const left = parts[0] ? parts[0].split(':').filter(Boolean) : [];
    const right = parts.length > 1 && parts[1] ? parts[1].split(':').filter(Boolean) : [];
    const fillCount = Math.max(0, 8 - left.length - right.length);
    const expanded = [
      ...left,
      ...Array.from({ length: fillCount }, () => '0'),
      ...right,
    ]
      .slice(0, 8)
      .map((h) => h.padStart(4, '0'));
    return `v6:${expanded.slice(0, 4).join(':')}/64`;
  }

  return `raw:${raw.slice(0, 64)}`;
}

async function enforceRateLimit(
  request: Request,
  binding: WorkerRateLimitBinding | undefined,
  bucketName: string,
  t0: number,
  docsUrl: string,
): Promise<Response | null> {
  if (!binding) return null;
  const ipKey = normalizeClientRateLimitKey(request);
  const verdict = await binding.limit({ key: `${bucketName}:${ipKey}` });
  if (verdict.success) return null;

  return buildErrorResponse(
    {
      code: 'RATE_LIMITED',
      message: `Per-IP rate limit exceeded for ${bucketName}. Please wait before retrying.`,
      status: 429,
      retryAfterSeconds: 60,
      docsUrl,
    },
    t0,
    { 'Retry-After': '60' },
  );
}

async function readBoundedTextBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: 413 | 400; message: string }> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        message: `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
      };
    }
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        return {
          ok: false,
          status: 413,
          message: `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
        };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

/* -------------------------------------------------------------------------- */
/*  Response & Validation helpers                                             */
/* -------------------------------------------------------------------------- */

function buildErrorResponse(
  err: {
    code: string;
    message: string;
    status: number;
    didYouMean?: string[];
    validValues?: string[];
    retryAfterSeconds?: number;
    docsUrl?: string;
  },
  t0: number,
  extraHeaders: Record<string, string> = {},
): Response {
  const body: AgentErrorResponse = {
    schemaVersion: 'sixthphysics-agent-error/1.0.0',
    error: {
      code: err.code,
      message: err.message,
      status: err.status,
      ...(err.didYouMean && err.didYouMean.length > 0 ? { didYouMean: err.didYouMean } : {}),
      ...(err.validValues && err.validValues.length > 0 ? { validValues: err.validValues } : {}),
      ...(err.retryAfterSeconds !== undefined ? { retryAfterSeconds: err.retryAfterSeconds } : {}),
      docsUrl: err.docsUrl ?? DEFAULT_DOCS_URL,
    },
  };
  return new Response(JSON.stringify(body, null, 2), {
    status: err.status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      ...extraHeaders,
    },
  });
}

function parseOptionalInt(raw: string | null): number | undefined | 'invalid' {
  if (raw === null || raw.trim() === '') return undefined;
  if (!/^-?\d+$/.test(raw.trim())) return 'invalid';
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(parsed) ? parsed : 'invalid';
}

function parseOptionalBool(raw: string | null, defaultVal: boolean): boolean | 'invalid' {
  if (raw === null || raw.trim() === '') return defaultVal;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return 'invalid';
}

function parseCsvList(raw: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function generateRandomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] & 0x7fffffff) || 1;
}

function getDefaultCache(): Cache | null {
  try {
    const cachesGlobal = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return cachesGlobal?.default ?? null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Strict POST /api/v1/paper body parser                                     */
/* -------------------------------------------------------------------------- */

const ALLOWED_POST_KEYS = new Set([
  'board',
  'level',
  'topics',
  'mcq',
  'structured',
  'totalQuestions',
  'difficulty',
  'seed',
  'strictAqa',
  'excludeIds',
  'format',
  'mode',
  'pageSize',
  'density',
  'includeCoverSheet',
  'includeFormulaSheet',
  'includeBubbleSheet',
  'includeWorkedSolutions',
  'includeSvg',
  'title',
  'subtitle',
  'institutionLabel',
]);

function parseStrictPostPaperBody(
  obj: Record<string, unknown>,
  availableBoards: readonly SyllabusId[],
):
  | { ok: true; req: Partial<AgentPaperRequest>; hasExplicitSeed: boolean }
  | { ok: false; code: string; message: string; validValues?: string[] } {
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_POST_KEYS.has(key)) {
      return {
        ok: false,
        code: 'UNKNOWN_FIELD',
        message: `Unknown JSON field "${key}".`,
        validValues: [...ALLOWED_POST_KEYS],
      };
    }
  }

  if (typeof obj.board !== 'string' || !obj.board.trim()) {
    return {
      ok: false,
      code: 'MISSING_BOARD',
      message: 'JSON field "board" is required and must be a non-empty string.',
      validValues: [...availableBoards],
    };
  }
  const board = normalizeBoardAlias(obj.board);
  if (!board) {
    return {
      ok: false,
      code: 'INVALID_BOARD',
      message: `Unknown board "${obj.board}".`,
      validValues: [...availableBoards],
    };
  }

  const expectOptionalString = (field: string): { ok: true; value?: string } | { ok: false; message: string } => {
    const v = obj[field];
    if (v === undefined) return { ok: true, value: undefined };
    if (typeof v !== 'string') {
      return { ok: false, message: `JSON field "${field}" must be a string.` };
    }
    return { ok: true, value: v };
  };

  const expectOptionalInt = (field: string): { ok: true; value?: number } | { ok: false; message: string } => {
    const v = obj[field];
    if (v === undefined) return { ok: true, value: undefined };
    if (typeof v !== 'number' || !Number.isSafeInteger(v)) {
      return { ok: false, message: `JSON field "${field}" must be an integer.` };
    }
    return { ok: true, value: v };
  };

  const expectOptionalBool = (
    field: string,
    defaultVal: boolean,
  ): { ok: true; value: boolean } | { ok: false; message: string } => {
    const v = obj[field];
    if (v === undefined) return { ok: true, value: defaultVal };
    if (typeof v !== 'boolean') {
      return { ok: false, message: `JSON field "${field}" must be a boolean (true or false).` };
    }
    return { ok: true, value: v };
  };

  // Validate string fields
  const levelF = expectOptionalString('level');
  if (!levelF.ok) return { ok: false, code: 'INVALID_LEVEL', message: levelF.message };
  const formatF = expectOptionalString('format');
  if (!formatF.ok) return { ok: false, code: 'INVALID_FORMAT', message: formatF.message, validValues: ['json', 'html'] };
  const modeF = expectOptionalString('mode');
  if (!modeF.ok) return { ok: false, code: 'INVALID_MODE', message: modeF.message, validValues: ['paper', 'markscheme', 'both'] };
  const pageSizeF = expectOptionalString('pageSize');
  if (!pageSizeF.ok) return { ok: false, code: 'INVALID_PAGE_SIZE', message: pageSizeF.message, validValues: ['a4', 'letter'] };
  const densityF = expectOptionalString('density');
  if (!densityF.ok) return { ok: false, code: 'INVALID_DENSITY', message: densityF.message, validValues: ['exam-lines', 'compact'] };
  const diffF = expectOptionalString('difficulty');
  if (!diffF.ok) return { ok: false, code: 'INVALID_DIFFICULTY', message: diffF.message, validValues: [...VALID_DIFFICULTIES] };
  const titleF = expectOptionalString('title');
  if (!titleF.ok) return { ok: false, code: 'INVALID_TITLE', message: titleF.message };
  const subtitleF = expectOptionalString('subtitle');
  if (!subtitleF.ok) return { ok: false, code: 'INVALID_SUBTITLE', message: subtitleF.message };
  const instF = expectOptionalString('institutionLabel');
  if (!instF.ok) return { ok: false, code: 'INVALID_INSTITUTION', message: instF.message };

  // Validate integer fields
  const mcqF = expectOptionalInt('mcq');
  if (!mcqF.ok) return { ok: false, code: 'INVALID_MCQ', message: mcqF.message };
  const structF = expectOptionalInt('structured');
  if (!structF.ok) return { ok: false, code: 'INVALID_STRUCTURED', message: structF.message };
  const totalF = expectOptionalInt('totalQuestions');
  if (!totalF.ok) return { ok: false, code: 'INVALID_TOTAL_QUESTIONS', message: totalF.message };
  const seedF = expectOptionalInt('seed');
  if (!seedF.ok) return { ok: false, code: 'INVALID_SEED', message: seedF.message };

  // Validate boolean fields
  const strictAqaF = expectOptionalBool('strictAqa', false);
  if (!strictAqaF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: strictAqaF.message };
  const coverF = expectOptionalBool('includeCoverSheet', true);
  if (!coverF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: coverF.message };
  const formulaF = expectOptionalBool('includeFormulaSheet', true);
  if (!formulaF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: formulaF.message };
  const bubbleF = expectOptionalBool('includeBubbleSheet', true);
  if (!bubbleF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: bubbleF.message };
  const solutionsF = expectOptionalBool('includeWorkedSolutions', true);
  if (!solutionsF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: solutionsF.message };
  const svgF = expectOptionalBool('includeSvg', true);
  if (!svgF.ok) return { ok: false, code: 'INVALID_BOOLEAN', message: svgF.message };

  // Validate topics (optional string[] or comma-separated string; reject non-string array elements)
  let topics: string[] = [];
  if (obj.topics !== undefined) {
    if (Array.isArray(obj.topics)) {
      for (const el of obj.topics) {
        if (typeof el !== 'string') {
          return {
            ok: false,
            code: 'INVALID_TOPIC',
            message: 'Every element of "topics" must be a string.',
          };
        }
        const trimmed = el.trim();
        if (trimmed) topics.push(trimmed);
      }
    } else if (typeof obj.topics === 'string') {
      topics = parseCsvList(obj.topics);
    } else {
      return {
        ok: false,
        code: 'INVALID_TOPIC',
        message: 'JSON field "topics" must be an array of strings (or comma-separated string).',
      };
    }
  }

  // Validate excludeIds (optional string[]; strictly reject non-arrays and non-string elements)
  const excludeIds: string[] = [];
  if (obj.excludeIds !== undefined) {
    if (!Array.isArray(obj.excludeIds)) {
      return {
        ok: false,
        code: 'INVALID_EXCLUDE_IDS',
        message: 'JSON field "excludeIds" must be an array of question ID strings.',
      };
    }
    for (const el of obj.excludeIds) {
      if (typeof el !== 'string') {
        return {
          ok: false,
          code: 'INVALID_EXCLUDE_IDS',
          message: 'Every element of "excludeIds" must be a string.',
        };
      }
      const trimmed = el.trim();
      if (trimmed) excludeIds.push(trimmed);
    }
  }
  if (excludeIds.length > AGENT_MAX_EXCLUDE_IDS_POST) {
    return {
      ok: false,
      code: 'TOO_MANY_EXCLUDE_IDS',
      message: `POST /api/v1/paper supports at most ${AGENT_MAX_EXCLUDE_IDS_POST} excludeIds.`,
    };
  }

  // Validate enums
  const rawFormat = (formatF.value ?? 'json').trim().toLowerCase();
  if (rawFormat !== 'json' && rawFormat !== 'html') {
    return { ok: false, code: 'INVALID_FORMAT', message: `Invalid format "${rawFormat}".`, validValues: ['json', 'html'] };
  }
  const rawMode = (modeF.value ?? 'both').trim().toLowerCase();
  if (rawMode !== 'paper' && rawMode !== 'markscheme' && rawMode !== 'both') {
    return { ok: false, code: 'INVALID_MODE', message: `Invalid mode "${rawMode}".`, validValues: ['paper', 'markscheme', 'both'] };
  }
  const rawPageSize = (pageSizeF.value ?? 'a4').trim().toLowerCase();
  if (rawPageSize !== 'a4' && rawPageSize !== 'letter') {
    return { ok: false, code: 'INVALID_PAGE_SIZE', message: `Invalid pageSize "${rawPageSize}".`, validValues: ['a4', 'letter'] };
  }
  const rawDensity = (densityF.value ?? 'exam-lines').trim().toLowerCase();
  if (rawDensity !== 'exam-lines' && rawDensity !== 'compact') {
    return { ok: false, code: 'INVALID_DENSITY', message: `Invalid density "${rawDensity}".`, validValues: ['exam-lines', 'compact'] };
  }
  const rawDiff = (diffF.value ?? 'exam-mix').trim().toLowerCase();
  if (!VALID_DIFFICULTIES.has(rawDiff as AgentDifficultyFilter)) {
    return { ok: false, code: 'INVALID_DIFFICULTY', message: `Invalid difficulty "${rawDiff}".`, validValues: [...VALID_DIFFICULTIES] };
  }

  return {
    ok: true,
    hasExplicitSeed: seedF.value !== undefined,
    req: {
      board,
      level: levelF.value,
      topics,
      mcq: mcqF.value,
      structured: structF.value,
      totalQuestions: totalF.value,
      difficulty: rawDiff as AgentDifficultyFilter,
      seed: seedF.value,
      strictAqa: strictAqaF.value,
      excludeIds,
      format: rawFormat as AgentPaperOutputFormat,
      mode: rawMode as AgentPaperPrintMode,
      pageSize: rawPageSize as AgentPaperPageSize,
      density: rawDensity as AgentPaperDensity,
      includeCoverSheet: coverF.value,
      includeFormulaSheet: formulaF.value,
      includeBubbleSheet: bubbleF.value,
      includeWorkedSolutions: solutionsF.value,
      includeSvg: svgF.value,
      title: titleF.value,
      subtitle: subtitleF.value,
      institutionLabel: instF.value,
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Endpoint handlers                                                         */
/* -------------------------------------------------------------------------- */

async function handleDiscoveryStatic(
  env: AgentApiEnv,
  assetPath: string,
  contentType: string,
  docsUrl: string,
  t0: number,
): Promise<Response> {
  try {
    const { resp } = await fetchAssetResponseWithFallback(env, assetPath);
    const text = await resp.text();
    return new Response(text, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'X-SixthPhysics-Cache': 'STATIC',
        'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      },
    });
  } catch {
    return buildErrorResponse(
      {
        code: 'DISCOVERY_ASSET_UNAVAILABLE',
        message: `Discovery document ${assetPath} is temporarily unavailable.`,
        status: 503,
        docsUrl,
      },
      t0,
    );
  }
}

async function handleCatalog(
  url: URL,
  env: AgentApiEnv,
  docsUrl: string,
  t0: number,
): Promise<Response> {
  const catalog = await loadCatalog(env);
  const rawBoard = url.searchParams.get('board');
  if (!rawBoard || !rawBoard.trim()) {
    return new Response(JSON.stringify(catalog), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'X-SixthPhysics-Cache': 'MEM',
        'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      },
    });
  }

  const board = normalizeBoardAlias(rawBoard);
  if (!board || !catalog.boards[board]) {
    return buildErrorResponse(
      {
        code: 'INVALID_BOARD',
        message: `Unknown or unavailable board "${rawBoard}".`,
        status: 400,
        validValues: catalog.availableBoards,
        docsUrl,
      },
      t0,
    );
  }

  const filtered: AgentCatalogResponse = {
    ...catalog,
    topicAliases: getBoardAliasKeys(board),
    boards: { [board]: catalog.boards[board] },
  };
  return new Response(JSON.stringify(filtered), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'X-SixthPhysics-Cache': 'MEM',
      'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
    },
  });
}

async function handleQuestions(
  url: URL,
  env: AgentApiEnv,
  docsUrl: string,
  t0: number,
): Promise<Response> {
  const catalog = await loadCatalog(env);
  const rawBoard = url.searchParams.get('board');
  if (!rawBoard || !rawBoard.trim()) {
    return buildErrorResponse(
      {
        code: 'MISSING_BOARD',
        message: 'Query parameter "board" is required (e.g. ?board=ncuk).',
        status: 400,
        validValues: catalog.availableBoards,
        docsUrl,
      },
      t0,
    );
  }

  const board = normalizeBoardAlias(rawBoard);
  if (!board || !catalog.boards[board]) {
    return buildErrorResponse(
      {
        code: 'INVALID_BOARD',
        message: `Unknown or unavailable board "${rawBoard}".`,
        status: 400,
        validValues: catalog.availableBoards,
        docsUrl,
      },
      t0,
    );
  }

  const boardCatalog = catalog.boards[board];
  const levelRes = normalizeLevelForBoard(
    board,
    url.searchParams.get('level') ?? undefined,
    boardCatalog.levels,
  );
  if (!levelRes.ok) {
    return buildErrorResponse(
      {
        code: 'INVALID_LEVEL',
        message: `Unknown level "${levelRes.invalid}" for board "${board}".`,
        status: 400,
        validValues: levelRes.validValues,
        docsUrl,
      },
      t0,
    );
  }

  const rawTopics = parseCsvList(url.searchParams.get('topics'));
  if (rawTopics.length > AGENT_MAX_TOPICS_PER_REQUEST) {
    return buildErrorResponse(
      {
        code: 'TOO_MANY_TOPICS',
        message: `At most ${AGENT_MAX_TOPICS_PER_REQUEST} topics may be requested at once.`,
        status: 400,
        docsUrl,
      },
      t0,
    );
  }
  const topicRes = resolveTopicsForBoard(boardCatalog, rawTopics);
  if (!topicRes.ok) {
    return buildErrorResponse(
      {
        code: 'INVALID_TOPIC',
        message: `Unknown topic "${topicRes.invalidToken}" for board "${board}".`,
        status: 400,
        didYouMean: topicRes.didYouMean,
        validValues: topicRes.validAliases,
        docsUrl,
      },
      t0,
    );
  }

  const rawFormat = (url.searchParams.get('format') ?? 'all').trim().toLowerCase();
  if (rawFormat !== 'all' && rawFormat !== 'mcq' && rawFormat !== 'structured') {
    return buildErrorResponse(
      {
        code: 'INVALID_FORMAT',
        message: `Invalid question format "${rawFormat}".`,
        status: 400,
        validValues: ['all', 'mcq', 'structured'],
        docsUrl,
      },
      t0,
    );
  }

  const rawDiff = (url.searchParams.get('difficulty') ?? 'exam-mix').trim().toLowerCase();
  if (!VALID_DIFFICULTIES.has(rawDiff as AgentDifficultyFilter)) {
    return buildErrorResponse(
      {
        code: 'INVALID_DIFFICULTY',
        message: `Invalid difficulty "${rawDiff}".`,
        status: 400,
        validValues: [...VALID_DIFFICULTIES],
        docsUrl,
      },
      t0,
    );
  }

  const limitParsed = parseOptionalInt(url.searchParams.get('limit'));
  if (limitParsed === 'invalid' || (limitParsed !== undefined && (limitParsed < 1 || limitParsed > AGENT_MAX_QUESTIONS_PER_REQUEST))) {
    return buildErrorResponse(
      {
        code: 'INVALID_LIMIT',
        message: `limit must be an integer between 1 and ${AGENT_MAX_QUESTIONS_PER_REQUEST}.`,
        status: 400,
        docsUrl,
      },
      t0,
    );
  }
  const limit = limitParsed ?? 10;

  const offsetParsed = parseOptionalInt(url.searchParams.get('offset'));
  if (offsetParsed === 'invalid' || (offsetParsed !== undefined && offsetParsed < 0)) {
    return buildErrorResponse(
      {
        code: 'INVALID_OFFSET',
        message: 'offset must be a non-negative integer.',
        status: 400,
        docsUrl,
      },
      t0,
    );
  }
  const offset = offsetParsed ?? 0;

  const seedParsed = parseOptionalInt(url.searchParams.get('seed'));
  if (seedParsed === 'invalid') {
    return buildErrorResponse(
      { code: 'INVALID_SEED', message: 'seed must be an integer.', status: 400, docsUrl },
      t0,
    );
  }

  const strictAqa = parseOptionalBool(url.searchParams.get('strictAqa'), false);
  if (strictAqa === 'invalid') {
    return buildErrorResponse(
      { code: 'INVALID_BOOLEAN', message: 'strictAqa must be true or false.', status: 400, docsUrl },
      t0,
    );
  }

  const excludeIds = parseCsvList(url.searchParams.get('excludeIds'));
  if (excludeIds.length > AGENT_MAX_EXCLUDE_IDS_GET) {
    return buildErrorResponse(
      {
        code: 'TOO_MANY_EXCLUDE_IDS',
        message: `GET requests support at most ${AGENT_MAX_EXCLUDE_IDS_GET} excludeIds (use POST /api/v1/paper for up to ${AGENT_MAX_EXCLUDE_IDS_POST}).`,
        status: 400,
        docsUrl,
      },
      t0,
    );
  }

  const effectiveSelections = filterResolvedTopicsByLevel(
    boardCatalog,
    topicRes.selections,
    levelRes.normalized,
  );
  const boardIndex = await loadBoardIndex(env, board);
  const search = searchCompactBoardIndex(boardIndex, {
    level: levelRes.normalized,
    selections: effectiveSelections,
    format: rawFormat,
    difficulty: rawDiff as AgentDifficultyFilter,
    strictAqa,
    excludeIds,
    seed: seedParsed,
    limit,
    offset,
  });

  const hydrated = await hydrateCombinedItems(env, search.returned);

  const questions: AgentQuestionRecord[] = [];
  for (const row of search.returned) {
    const rec = hydrated.get(row.id)?.r;
    if (!rec) {
      return buildErrorResponse(
        {
          code: 'BANK_ITEM_MISSING',
          message: `Question "${row.id}" could not be loaded from static assets.`,
          status: 503,
          docsUrl,
        },
        t0,
      );
    }
    questions.push(rec);
  }

  const payload = {
    schemaVersion: 'sixthphysics-agent-questions/1.0.0',
    apiVersion: AGENT_API_VERSION,
    bankVersion: catalog.bankVersion,
    license: AGENT_API_LICENSE,
    attribution: catalog.attribution,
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

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'X-SixthPhysics-Cache': 'MISS',
      'X-SixthPhysics-Questions': String(questions.length),
      'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
    },
  });
}

function parsePaperQueryParams(
  url: URL,
):
  | { ok: true; req: Partial<AgentPaperRequest>; hasExplicitSeed: boolean }
  | { ok: false; code: string; message: string; validValues?: string[] } {
  const sp = url.searchParams;
  const rawBoard = sp.get('board');
  if (!rawBoard || !rawBoard.trim()) {
    return { ok: false, code: 'MISSING_BOARD', message: 'Parameter "board" is required (e.g. board=ncuk).' };
  }
  const board = normalizeBoardAlias(rawBoard);
  if (!board) {
    return { ok: false, code: 'INVALID_BOARD', message: `Unknown board "${rawBoard}".` };
  }

  const mcq = parseOptionalInt(sp.get('mcq'));
  if (mcq === 'invalid') return { ok: false, code: 'INVALID_MCQ', message: 'mcq must be a non-negative integer.' };
  const structured = parseOptionalInt(sp.get('structured'));
  if (structured === 'invalid') return { ok: false, code: 'INVALID_STRUCTURED', message: 'structured must be a non-negative integer.' };
  const totalQuestions = parseOptionalInt(sp.get('totalQuestions'));
  if (totalQuestions === 'invalid') return { ok: false, code: 'INVALID_TOTAL_QUESTIONS', message: 'totalQuestions must be an integer.' };
  const seed = parseOptionalInt(sp.get('seed'));
  if (seed === 'invalid') return { ok: false, code: 'INVALID_SEED', message: 'seed must be an integer.' };

  const rawFormat = (sp.get('format') ?? 'json').trim().toLowerCase();
  if (rawFormat !== 'json' && rawFormat !== 'html') {
    return { ok: false, code: 'INVALID_FORMAT', message: `Invalid format "${rawFormat}".`, validValues: ['json', 'html'] };
  }
  const rawMode = (sp.get('mode') ?? 'both').trim().toLowerCase();
  if (rawMode !== 'paper' && rawMode !== 'markscheme' && rawMode !== 'both') {
    return { ok: false, code: 'INVALID_MODE', message: `Invalid mode "${rawMode}".`, validValues: ['paper', 'markscheme', 'both'] };
  }
  const rawPageSize = (sp.get('pageSize') ?? 'a4').trim().toLowerCase();
  if (rawPageSize !== 'a4' && rawPageSize !== 'letter') {
    return { ok: false, code: 'INVALID_PAGE_SIZE', message: `Invalid pageSize "${rawPageSize}".`, validValues: ['a4', 'letter'] };
  }
  const rawDensity = (sp.get('density') ?? 'exam-lines').trim().toLowerCase();
  if (rawDensity !== 'exam-lines' && rawDensity !== 'compact') {
    return { ok: false, code: 'INVALID_DENSITY', message: `Invalid density "${rawDensity}".`, validValues: ['exam-lines', 'compact'] };
  }
  const rawDiff = (sp.get('difficulty') ?? 'exam-mix').trim().toLowerCase();
  if (!VALID_DIFFICULTIES.has(rawDiff as AgentDifficultyFilter)) {
    return { ok: false, code: 'INVALID_DIFFICULTY', message: `Invalid difficulty "${rawDiff}".`, validValues: [...VALID_DIFFICULTIES] };
  }

  const strictAqa = parseOptionalBool(sp.get('strictAqa'), false);
  const includeCoverSheet = parseOptionalBool(sp.get('includeCoverSheet'), true);
  const includeFormulaSheet = parseOptionalBool(sp.get('includeFormulaSheet'), true);
  const includeBubbleSheet = parseOptionalBool(sp.get('includeBubbleSheet'), true);
  const includeWorkedSolutions = parseOptionalBool(sp.get('includeWorkedSolutions'), true);
  const includeSvg = parseOptionalBool(sp.get('includeSvg'), true);
  if (
    strictAqa === 'invalid' ||
    includeCoverSheet === 'invalid' ||
    includeFormulaSheet === 'invalid' ||
    includeBubbleSheet === 'invalid' ||
    includeWorkedSolutions === 'invalid' ||
    includeSvg === 'invalid'
  ) {
    return { ok: false, code: 'INVALID_BOOLEAN', message: 'Boolean query parameters must be true or false.' };
  }

  const topics = parseCsvList(sp.get('topics'));
  const excludeIds = parseCsvList(sp.get('excludeIds'));
  if (excludeIds.length > AGENT_MAX_EXCLUDE_IDS_GET) {
    return {
      ok: false,
      code: 'TOO_MANY_EXCLUDE_IDS',
      message: `GET /api/v1/paper supports at most ${AGENT_MAX_EXCLUDE_IDS_GET} excludeIds (use POST for up to ${AGENT_MAX_EXCLUDE_IDS_POST}).`,
    };
  }

  return {
    ok: true,
    hasExplicitSeed: seed !== undefined,
    req: {
      board,
      level: sp.get('level') ?? undefined,
      topics,
      mcq,
      structured,
      totalQuestions,
      difficulty: rawDiff as AgentDifficultyFilter,
      seed,
      strictAqa,
      excludeIds,
      format: rawFormat as AgentPaperOutputFormat,
      mode: rawMode as AgentPaperPrintMode,
      pageSize: rawPageSize as AgentPaperPageSize,
      density: rawDensity as AgentPaperDensity,
      includeCoverSheet,
      includeFormulaSheet,
      includeBubbleSheet,
      includeWorkedSolutions,
      includeSvg,
      title: sp.get('title') ?? undefined,
      subtitle: sp.get('subtitle') ?? undefined,
      institutionLabel: sp.get('institutionLabel') ?? undefined,
    },
  };
}

function buildCanonicalPaperCacheUrl(
  origin: string,
  req: Required<
    Pick<
      AgentPaperRequest,
      | 'board'
      | 'level'
      | 'difficulty'
      | 'seed'
      | 'strictAqa'
      | 'format'
      | 'mode'
      | 'pageSize'
      | 'density'
      | 'includeCoverSheet'
      | 'includeFormulaSheet'
      | 'includeBubbleSheet'
      | 'includeWorkedSolutions'
      | 'includeSvg'
    >
  > & {
    mcq: number;
    structured: number;
    topics: string[];
    excludeIds: string[];
    title: string;
    subtitle: string;
    institutionLabel: string;
  },
  bankVersion: string,
): string {
  const params = new URLSearchParams();
  params.set('v', bankVersion);
  params.set('board', req.board);
  params.set('level', req.level);
  params.set('topics', req.topics.join(','));
  params.set('mcq', String(req.mcq));
  params.set('structured', String(req.structured));
  params.set('difficulty', req.difficulty);
  params.set('seed', String(req.seed));
  params.set('strictAqa', req.strictAqa ? '1' : '0');
  params.set('excludeIds', [...req.excludeIds].sort().join(','));
  params.set('format', req.format);
  params.set('mode', req.mode);
  params.set('pageSize', req.pageSize);
  params.set('density', req.density);
  params.set('cover', req.includeCoverSheet ? '1' : '0');
  params.set('formula', req.includeFormulaSheet ? '1' : '0');
  params.set('bubble', req.includeBubbleSheet ? '1' : '0');
  params.set('solutions', req.includeWorkedSolutions ? '1' : '0');
  params.set('svg', req.includeSvg ? '1' : '0');
  if (req.title) params.set('title', req.title);
  if (req.subtitle) params.set('subtitle', req.subtitle);
  if (req.institutionLabel) params.set('institution', req.institutionLabel);
  return `${origin}/api/v1/paper?${params.toString()}`;
}

async function handlePaper(
  request: Request,
  url: URL,
  env: AgentApiEnv,
  ctx: WorkerExecutionContext | undefined,
  docsUrl: string,
  t0: number,
): Promise<Response> {
  const catalog = await loadCatalog(env);
  const isPost = request.method === 'POST';

  let rawReq: Partial<AgentPaperRequest>;
  let hasExplicitSeed = false;

  if (isPost) {
    const bodyRes = await readBoundedTextBody(request, AGENT_MAX_POST_BODY_BYTES);
    if (!bodyRes.ok) {
      return buildErrorResponse(
        { code: 'PAYLOAD_TOO_LARGE', message: bodyRes.message, status: bodyRes.status, docsUrl },
        t0,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyRes.text || '{}');
    } catch {
      return buildErrorResponse(
        { code: 'INVALID_JSON', message: 'Request body must be valid JSON.', status: 400, docsUrl },
        t0,
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return buildErrorResponse(
        { code: 'INVALID_JSON', message: 'Request body must be a JSON object.', status: 400, docsUrl },
        t0,
      );
    }
    const postRes = parseStrictPostPaperBody(
      parsed as Record<string, unknown>,
      catalog.availableBoards,
    );
    if (!postRes.ok) {
      return buildErrorResponse(
        {
          code: postRes.code,
          message: postRes.message,
          status: 400,
          validValues: postRes.validValues,
          docsUrl,
        },
        t0,
      );
    }
    rawReq = postRes.req;
    hasExplicitSeed = postRes.hasExplicitSeed;
  } else {
    const qRes = parsePaperQueryParams(url);
    if (!qRes.ok) {
      return buildErrorResponse(
        {
          code: qRes.code,
          message: qRes.message,
          status: 400,
          validValues: qRes.validValues ?? (qRes.code.includes('BOARD') ? catalog.availableBoards : undefined),
          docsUrl,
        },
        t0,
      );
    }
    rawReq = qRes.req;
    hasExplicitSeed = qRes.hasExplicitSeed;
  }

  const board = rawReq.board!;
  const boardCatalog = catalog.boards[board];
  if (!boardCatalog) {
    return buildErrorResponse(
      {
        code: 'INVALID_BOARD',
        message: `Board "${board}" is not available in the current question bank.`,
        status: 400,
        validValues: catalog.availableBoards,
        docsUrl,
      },
      t0,
    );
  }

  const levelRes = normalizeLevelForBoard(board, rawReq.level, boardCatalog.levels);
  if (!levelRes.ok) {
    return buildErrorResponse(
      {
        code: 'INVALID_LEVEL',
        message: `Unknown level "${levelRes.invalid}" for board "${board}".`,
        status: 400,
        validValues: levelRes.validValues,
        docsUrl,
      },
      t0,
    );
  }

  const topics = rawReq.topics ?? [];
  if (topics.length > AGENT_MAX_TOPICS_PER_REQUEST) {
    return buildErrorResponse(
      {
        code: 'TOO_MANY_TOPICS',
        message: `At most ${AGENT_MAX_TOPICS_PER_REQUEST} topics may be requested.`,
        status: 400,
        docsUrl,
      },
      t0,
    );
  }

  const topicRes = resolveTopicsForBoard(boardCatalog, topics);
  if (!topicRes.ok) {
    return buildErrorResponse(
      {
        code: 'INVALID_TOPIC',
        message: `Unknown topic "${topicRes.invalidToken}" for board "${board}".`,
        status: 400,
        didYouMean: topicRes.didYouMean,
        validValues: topicRes.validAliases,
        docsUrl,
      },
      t0,
    );
  }

  const countsRes = resolveRequestedQuestionCounts(rawReq as AgentPaperRequest);
  if (!countsRes.ok) {
    return buildErrorResponse(
      { code: 'INVALID_COUNTS', message: countsRes.message, status: 400, docsUrl },
      t0,
    );
  }

  const seed = hasExplicitSeed && rawReq.seed !== undefined ? rawReq.seed : generateRandomSeed();
  const format: AgentPaperOutputFormat = rawReq.format ?? 'json';
  const mode: AgentPaperPrintMode = rawReq.mode ?? 'both';
  const pageSize: AgentPaperPageSize = rawReq.pageSize ?? 'a4';
  const density: AgentPaperDensity = rawReq.density ?? 'exam-lines';
  const difficulty: AgentDifficultyFilter = rawReq.difficulty ?? 'exam-mix';
  const strictAqa = rawReq.strictAqa === true;
  const includeCoverSheet = rawReq.includeCoverSheet !== false;
  const includeFormulaSheet = rawReq.includeFormulaSheet !== false;
  const includeBubbleSheet = rawReq.includeBubbleSheet !== false;
  const includeWorkedSolutions = rawReq.includeWorkedSolutions !== false;
  const includeSvg = rawReq.includeSvg !== false;
  const title = (rawReq.title ?? '').trim().slice(0, AGENT_MAX_TITLE_CHARS);
  const subtitle = (rawReq.subtitle ?? '').trim().slice(0, AGENT_MAX_SUBTITLE_CHARS);
  const institutionLabel = (rawReq.institutionLabel ?? '').trim().slice(0, AGENT_MAX_INSTITUTION_CHARS);

  // GET/HEAD edge cache check (ONLY when explicit seed is supplied; NEVER cache POST!)
  const edgeCache = !isPost && hasExplicitSeed ? getDefaultCache() : null;
  const cacheKeyReq =
    edgeCache !== null
      ? new Request(
          buildCanonicalPaperCacheUrl(
            url.origin,
            {
              board,
              level: levelRes.normalized,
              topics,
              mcq: countsRes.mcqCount,
              structured: countsRes.structuredCount,
              difficulty,
              seed,
              strictAqa,
              excludeIds: rawReq.excludeIds ?? [],
              format,
              mode,
              pageSize,
              density,
              includeCoverSheet,
              includeFormulaSheet,
              includeBubbleSheet,
              includeWorkedSolutions,
              includeSvg,
              title,
              subtitle,
              institutionLabel,
            },
            catalog.bankVersion,
          ),
          { method: 'GET' },
        )
      : null;

  if (edgeCache && cacheKeyReq) {
    const cached = await edgeCache.match(cacheKeyReq);
    if (cached) {
      const cloned = new Response(cached.body, cached);
      cloned.headers.set('X-SixthPhysics-Cache', 'HIT');
      cloned.headers.set(
        'X-SixthPhysics-Latency-Ms',
        String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      );
      return cloned;
    }
  }

  const boardIndex = await loadBoardIndex(env, board);
  const effectiveSelections = filterResolvedTopicsByLevel(
    boardCatalog,
    topicRes.selections,
    levelRes.normalized,
  );
  const assembled = assemblePaperFromCompactIndex(
    boardIndex,
    effectiveSelections,
    {
      ...(rawReq as AgentPaperRequest),
      strictAqa,
      difficulty,
    },
    levelRes.normalized,
    countsRes.mcqCount,
    countsRes.structuredCount,
    seed,
  );

  if (assembled.allRows.length === 0) {
    return buildErrorResponse(
      {
        code: 'NO_MATCHING_QUESTIONS',
        message: `No questions matched board="${board}", level="${levelRes.normalized}"${topics.length > 0 ? `, topics=[${topics.join(', ')}]` : ''}.`,
        status: 422,
        docsUrl,
      },
      t0,
    );
  }

  const meta = BOARD_EXAM_METADATA[board];
  const resolvedTitle = title || buildDefaultAgentPaperTitle(board);
  const resolvedSubtitle =
    subtitle ||
    (effectiveSelections.length > 0
      ? effectiveSelections.map((t) => t.resolvedLabel).join(' · ')
      : 'Full Syllabus Coverage');

  let response: Response;
  const cacheControl = !isPost && hasExplicitSeed ? 'public, max-age=300' : 'no-store';

  if (format === 'html') {
    // Run up to 5 item fetches + 1 formula-sheet fetch = strictly <= 6 simultaneous outgoing connections!
    const [hydratedItems, formulaSheet] = await Promise.all([
      hydrateCombinedItems(env, assembled.allRows),
      includeFormulaSheet && mode !== 'markscheme'
        ? loadFormulaSheet(env, board)
        : Promise.resolve(undefined),
    ]);

    const mcqHtml: AgentPreRenderedQuestionHtml[] = [];
    for (const row of assembled.mcqRows) {
      const rec = hydratedItems.get(row.id)?.h;
      if (!rec) {
        return buildErrorResponse(
          {
            code: 'BANK_ITEM_MISSING',
            message: `Pre-rendered HTML for "${row.id}" missing in static assets.`,
            status: 503,
            docsUrl,
          },
          t0,
        );
      }
      mcqHtml.push(rec);
    }

    const structuredHtml: AgentPreRenderedQuestionHtml[] = [];
    for (const row of assembled.structuredRows) {
      const rec = hydratedItems.get(row.id)?.h;
      if (!rec) {
        return buildErrorResponse(
          {
            code: 'BANK_ITEM_MISSING',
            message: `Pre-rendered HTML for "${row.id}" missing in static assets.`,
            status: 503,
            docsUrl,
          },
          t0,
        );
      }
      structuredHtml.push(rec);
    }

    const html = renderPrebuiltPaperHtml({
      board,
      level: levelRes.normalized,
      paperCode: assembled.paperCode,
      seed,
      bankVersion: catalog.bankVersion,
      durationMinutes: assembled.durationMinutes,
      totalMarks: assembled.totalMarks,
      resolvedTopics: assembled.resolvedTopics,
      coverageByTopic: assembled.coverageByTopic,
      mcqQuestions: mcqHtml,
      structuredQuestions: structuredHtml,
      formulaSheet,
      mode,
      pageSize,
      density,
      includeCoverSheet,
      includeFormulaSheet,
      includeBubbleSheet,
      includeWorkedSolutions,
      includeSvg,
      title: resolvedTitle,
      subtitle: resolvedSubtitle,
      institutionLabel,
    });

    response = new Response(html, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': PAPER_CSP,
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        'X-SixthPhysics-Cache': 'MISS',
        'X-SixthPhysics-Seed': String(seed),
        'X-SixthPhysics-Paper-Code': assembled.paperCode,
        'X-SixthPhysics-Questions': String(assembled.allRows.length),
        'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      },
    });
  } else {
    const hydratedItems = await hydrateCombinedItems(env, assembled.allRows);

    const hideAnswers = mode === 'paper';
    const questionsOut: AgentPaperResponse['questions'] = [];
    let qNum = 0;

    const pushRow = (row: DecodedIndexRow, section: 'A' | 'B'): boolean => {
      const rec = hydratedItems.get(row.id)?.r;
      if (!rec) return false;
      qNum += 1;

      const options = rec.options
        ? hideAnswers
          ? rec.options.map((o) => ({ label: o.label, text: o.text, isCorrect: false }))
          : rec.options
        : undefined;

      const parts = rec.parts
        ? hideAnswers
          ? rec.parts.map((p) => ({
              partId: p.partId,
              prompt: p.prompt,
              marks: p.marks,
              expectedAnswer: '',
            }))
          : rec.parts
        : undefined;

      const entry: AgentPaperResponse['questions'][number] = {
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
        ...(options ? { options } : {}),
        ...(!hideAnswers && typeof rec.correctOptionIndex === 'number'
          ? { correctOptionIndex: rec.correctOptionIndex }
          : {}),
        ...(parts ? { parts } : {}),
        ...(includeSvg && rec.svgMarkup ? { svgMarkup: rec.svgMarkup } : {}),
        syllabi: rec.syllabi,
        ...(!hideAnswers && includeWorkedSolutions ? { workedSolution: rec.workedSolution } : {}),
        ...(!hideAnswers ? { markScheme: rec.markScheme } : {}),
      };
      questionsOut.push(entry);
      return true;
    };

    for (const row of assembled.mcqRows) {
      if (!pushRow(row, 'A')) {
        return buildErrorResponse(
          {
            code: 'BANK_ITEM_MISSING',
            message: `Question "${row.id}" missing in static assets.`,
            status: 503,
            docsUrl,
          },
          t0,
        );
      }
    }
    for (const row of assembled.structuredRows) {
      if (!pushRow(row, 'B')) {
        return buildErrorResponse(
          {
            code: 'BANK_ITEM_MISSING',
            message: `Question "${row.id}" missing in static assets.`,
            status: 503,
            docsUrl,
          },
          t0,
        );
      }
    }

    const payload: AgentPaperResponse = {
      schemaVersion: 'sixthphysics-agent-paper/1.0.0',
      apiVersion: AGENT_API_VERSION,
      bankVersion: catalog.bankVersion,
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
        mode,
        resolvedTopics: assembled.resolvedTopics,
        coverageByTopic: assembled.coverageByTopic,
        warnings: assembled.warnings,
        questionIds: assembled.allRows.map((r) => r.id),
      },
      questions: questionsOut,
    };

    response = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        'X-SixthPhysics-Cache': 'MISS',
        'X-SixthPhysics-Seed': String(seed),
        'X-SixthPhysics-Paper-Code': assembled.paperCode,
        'X-SixthPhysics-Questions': String(assembled.allRows.length),
        'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
      },
    });
  }

  // Only cache complete GET responses with explicit seed & HTTP 200 (BEFORE any HEAD stripping!)
  if (edgeCache && cacheKeyReq && response.status === 200) {
    const putPromise = edgeCache.put(cacheKeyReq, response.clone());
    if (ctx) ctx.waitUntil(putPromise);
    else await putPromise;
  }

  return response;
}

/* -------------------------------------------------------------------------- */
/*  Main Worker Entrypoint                                                    */
/* -------------------------------------------------------------------------- */

async function finalizeHeadIfNeeded(method: string, response: Response): Promise<Response> {
  if (method !== 'HEAD') return response;
  await response.body?.cancel().catch(() => {});
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

const worker = {
  async fetch(
    request: Request,
    env: AgentApiEnv,
    ctx?: WorkerExecutionContext,
  ): Promise<Response> {
    const t0 = performance.now();
    const url = new URL(request.url);
    const docsUrl = `${url.origin}/llms.txt`;
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 1. Hard firewall: NEVER expose `/_internal/*` or `/data/*` assets directly
    if (pathname.startsWith('/_internal') || pathname.startsWith('/data')) {
      return await finalizeHeadIfNeeded(
        method,
        buildErrorResponse(
          {
            code: 'NOT_FOUND',
            message: `Route "${pathname}" does not exist.`,
            status: 404,
            docsUrl,
          },
          t0,
        ),
      );
    }

    const requireGetOrHead = (routeDesc: string): Response | null => {
      if (method === 'GET' || method === 'HEAD') return null;
      return buildErrorResponse(
        {
          code: 'METHOD_NOT_ALLOWED',
          message: `Use GET or HEAD for ${routeDesc}.`,
          status: 405,
          docsUrl,
        },
        t0,
        { Allow: 'GET, HEAD, OPTIONS' },
      );
    };

    try {
      let resp: Response;

      // 2. Route + enforce native POP-wide rate limits BEFORE cache or asset reads
      if (pathname === '/' || pathname === '/llms.txt') {
        const badMethod = requireGetOrHead('/llms.txt');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        resp = limited ?? (await handleDiscoveryStatic(env, '/llms.txt', 'text/plain; charset=utf-8', docsUrl, t0));
      } else if (pathname === '/skill.md') {
        const badMethod = requireGetOrHead('/skill.md');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        resp = limited ?? (await handleDiscoveryStatic(env, '/skill.md', 'text/markdown; charset=utf-8', docsUrl, t0));
      } else if (pathname === '/.well-known/agent.json') {
        const badMethod = requireGetOrHead('/.well-known/agent.json');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        resp =
          limited ??
          (await handleDiscoveryStatic(
            env,
            '/.well-known/agent.json',
            'application/json; charset=utf-8',
            docsUrl,
            t0,
          ));
      } else if (pathname === '/api/v1/openapi.json') {
        const badMethod = requireGetOrHead('/api/v1/openapi.json');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        resp =
          limited ??
          (await handleDiscoveryStatic(
            env,
            '/api/v1/openapi.json',
            'application/json; charset=utf-8',
            docsUrl,
            t0,
          ));
      } else if (pathname === '/api/v1/catalog' || pathname === '/api/v1/catalog.json') {
        const badMethod = requireGetOrHead('/api/v1/catalog.json');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        resp = limited ?? (await handleCatalog(url, env, docsUrl, t0));
      } else if (pathname === '/health' || pathname === '/api/v1/health') {
        const badMethod = requireGetOrHead('/health');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_DISCOVERY, 'discovery', t0, docsUrl);
        if (limited) {
          resp = limited;
        } else {
          const catalog = await loadCatalog(env);
          resp = new Response(
            JSON.stringify({
              ok: true,
              apiVersion: AGENT_API_VERSION,
              bankVersion: catalog.bankVersion,
              totalQuestions: catalog.totalQuestions,
              availableBoards: catalog.availableBoards,
            }),
            {
              status: 200,
              headers: {
                ...CORS_HEADERS,
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-SixthPhysics-Latency-Ms': String(Math.max(0, Math.round((performance.now() - t0) * 100) / 100)),
              },
            },
          );
        }
      } else if (pathname === '/api/v1/questions') {
        const badMethod = requireGetOrHead('/api/v1/questions');
        if (badMethod) return badMethod;
        const limited = await enforceRateLimit(request, env.RL_QUESTIONS, 'questions', t0, docsUrl);
        resp = limited ?? (await handleQuestions(url, env, docsUrl, t0));
      } else if (pathname === '/api/v1/paper') {
        if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') {
          return buildErrorResponse(
            { code: 'METHOD_NOT_ALLOWED', message: 'Use GET, POST, or HEAD for /api/v1/paper.', status: 405, docsUrl },
            t0,
            { Allow: 'GET, POST, HEAD, OPTIONS' },
          );
        }
        const limited = await enforceRateLimit(request, env.RL_PAPER, 'paper', t0, docsUrl);
        resp = limited ?? (await handlePaper(request, url, env, ctx, docsUrl, t0));
      } else {
        resp = buildErrorResponse(
          {
            code: 'NOT_FOUND',
            message: `Unknown route "${pathname}". See ${docsUrl} for available endpoints.`,
            status: 404,
            docsUrl,
            validValues: [
              '/llms.txt',
              '/.well-known/agent.json',
              '/skill.md',
              '/api/v1/catalog.json',
              '/api/v1/openapi.json',
              '/api/v1/questions',
              '/api/v1/paper',
              '/health',
            ],
          },
          t0,
        );
      }

      return await finalizeHeadIfNeeded(method, resp);
    } catch {
      // Never leak internal asset paths, stack traces, or backend origin URLs on 503
      return await finalizeHeadIfNeeded(
        method,
        buildErrorResponse(
          {
            code: 'INTERNAL_ERROR',
            message: 'SixthPhysics Edge API is temporarily unable to fulfill this request.',
            status: 503,
            docsUrl,
          },
          t0,
        ),
      );
    }
  },
};

export default worker;
