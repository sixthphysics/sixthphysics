/**
 * Pre-compiles SixthPhysics Agent API Layer-1 static discovery docs and
 * Layer-3 sub-3ms Cloudflare Workers Static Assets from a compiled public bank
 * (`public/sixthphysics-data/manifest.json` + `chunks/*.json`).
 *
 * Outputs:
 *   Layer-1 (`--out-public-discovery`, e.g. `public/`):
 *     - `llms.txt`                 (<= 4,096 B)
 *     - `.well-known/agent.json`   (<= 2,048 B)
 *     - `api/v1/catalog.json`      (<= 20,480 B)
 *     - `api/v1/openapi.json`      (<= 16,384 B)
 *     - `skill.md`                 (<= 6,144 B)
 *
 *   Layer-3 (`--out-worker-assets`, e.g. `workers/agent-api/assets/`):
 *     - Public discovery docs (same 5 files)
 *     - `_internal/index-<board>.json`          (compact string-interned per-board index)
 *     - `_internal/formula-sheets-<board>.json` (pre-rendered MathML Domain 01-08 sheets)
 *     - `_internal/items/<id>.json`             (4,421 combined raw JSON + pre-rendered HTML/MathML/SVG assets)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  DISCOVERY_BYTE_LIMITS,
  buildAgentJson,
  buildLlmsTxt,
  buildOpenApiJson,
  buildSkillMd,
} from '../../lib/agent-api/discovery-docs';
import { BOARD_EXAM_METADATA } from '../../lib/agent-api/paper-assembler';
import {
  buildPrebuiltFormulaSheet,
  prerenderQuestionItem,
  type PrerenderStats,
} from '../../lib/agent-api/prerender-renderer';
import { CANONICAL_TOPIC_ALIAS_DESCRIPTIONS } from '../../lib/agent-api/topic-resolver';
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
  type AgentCombinedItemAsset,
  type AgentCompactBoardIndex,
  type AgentCompactSubtopicCatalog,
  type AgentCompactTopicCatalog,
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

export interface ExportAgentAssetsOptions {
  manifestPath?: string;
  chunksDir?: string;
  outWorkerAssetsDir?: string;
  outPublicDiscoveryDir?: string;
  apiBaseUrl?: string;
  siteBaseUrl?: string;
}

export interface ExportAgentAssetsReport {
  bankVersion: string;
  totalItems: number;
  purgedIbItems: string[];
  availableBoards: SyllabusId[];
  boardCounts: Record<string, number>;
  itemFileCount: number;
  avgItemBytes: number;
  maxItemBytes: number;
  katexErrors: number;
  sanitizedSvgStrips: number;
  discoveryBytes: Record<string, number>;
  outWorkerAssetsDir?: string;
  outPublicDiscoveryDir?: string;
}

const DIFF_TO_IDX: Record<QuestionDifficulty, number> = {
  foundation: 0,
  standard: 1,
  higher: 2,
};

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

function writeUtf8(filePath: string, content: string): number {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  return Buffer.byteLength(content, 'utf8');
}

function assertUnderLimit(name: string, content: string, limit: number): number {
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > limit) {
    throw new Error(
      `Discovery artifact "${name}" exceeded byte budget: ${bytes} B > ${limit} B`,
    );
  }
  return bytes;
}

export function exportAgentAssets(
  options: ExportAgentAssetsOptions = {},
): ExportAgentAssetsReport {
  const repoRoot = process.cwd();
  const manifestPath = path.resolve(
    repoRoot,
    options.manifestPath ?? 'public/sixthphysics-data/manifest.json',
  );
  const chunksDir = path.resolve(
    repoRoot,
    options.chunksDir ?? path.join(path.dirname(manifestPath), 'chunks'),
  );
  const outWorkerAssetsDir = options.outWorkerAssetsDir
    ? path.resolve(repoRoot, options.outWorkerAssetsDir)
    : undefined;
  const outPublicDiscoveryDir = options.outPublicDiscoveryDir
    ? path.resolve(repoRoot, options.outPublicDiscoveryDir)
    : undefined;

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing manifest file: ${manifestPath}`);
  }

  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, 'utf8'),
  ) as PublicBankManifest;

  // Load all chunks so we inspect full items (catches full-item IB exclusions like standing-wave prose)
  const domainByItemId = new Map<string, string>();
  for (const row of manifest.items) {
    domainByItemId.set(row.id, row.chunkKey);
  }

  const allItemsById = new Map<string, PublicBankItem>();
  const chunkFiles = fs
    .readdirSync(chunksDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  for (const fileName of chunkFiles) {
    const chunk = JSON.parse(
      fs.readFileSync(path.join(chunksDir, fileName), 'utf8'),
    ) as PublicBankChunkFile;
    for (const item of chunk.items) {
      if (!domainByItemId.has(item.id)) {
        domainByItemId.set(item.id, chunk.chunkKey);
      }
      allItemsById.set(item.id, item);
    }
  }

  // Purge full-item IB exclusions cleanly before building catalog, indexes, and shards
  const purgedIbItems: string[] = [];
  const cleanItems: PublicBankItem[] = [];

  for (const item of [...allItemsById.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    let nextSyllabi = item.syllabi;
    const hasIb = item.syllabi.some((t) => t.syllabus === 'ib');
    if (hasIb && isExcludedFromIbPublicBank(item)) {
      purgedIbItems.push(item.id);
      nextSyllabi = item.syllabi.filter((t) => t.syllabus !== 'ib');
    }
    if (nextSyllabi.length === 0) continue;
    cleanItems.push(
      nextSyllabi === item.syllabi ? item : { ...item, syllabi: nextSyllabi },
    );
  }

  // Compute deterministic short bankVersion hash over manifest generatedAt + item IDs
  const versionHash = crypto
    .createHash('sha256')
    .update(manifest.generatedAt)
    .update('\n')
    .update(cleanItems.map((i) => i.id).join(','))
    .digest('hex')
    .slice(0, 12);
  const bankVersion = `${manifest.generatedAt.slice(0, 10)}-${versionHash}`;

  // Build clean per-board catalog & compact per-board indexes
  const boardCatalogs: Record<string, AgentBoardCatalog> = {};
  const boardIndexes = new Map<SyllabusId, AgentCompactBoardIndex>();
  const availableBoards: SyllabusId[] = [];
  const boardCounts: Record<string, number> = {};

  for (const [boardKey, rawSummary] of Object.entries(manifest.syllabi)) {
    const board = boardKey as SyllabusId;
    if (!rawSummary || rawSummary.questionCount === 0) continue;

    const boardItems = cleanItems.filter((item) =>
      item.syllabi.some((t) => t.syllabus === board),
    );
    if (boardItems.length === 0) continue;

    availableBoards.push(board);
    boardCounts[board] = boardItems.length;

    const meta = BOARD_EXAM_METADATA[board];
    const levels = [...(rawSummary.levels ?? meta.levels)];

    // Build intern tables for compact index
    const topicIds: string[] = [];
    const topicIdxMap = new Map<string, number>();
    const subtopicIds: string[] = [];
    const subtopicIdxMap = new Map<string, number>();
    const families: string[] = [];
    const familyIdxMap = new Map<string, number>();
    const domains: string[] = [];
    const domainIdxMap = new Map<string, number>();

    const intern = (arr: string[], map: Map<string, number>, val: string): number => {
      const existing = map.get(val);
      if (existing !== undefined) return existing;
      const idx = arr.length;
      arr.push(val);
      map.set(val, idx);
      return idx;
    };

    // Per-topic & per-subtopic live counts recomputed from cleanItems (exact post-purge truth!)
    const topicCountMap = new Map<string, { count: number; mcq: number; structured: number }>();
    const subtopicCountMap = new Map<string, { count: number; mcq: number; structured: number }>();

    let boardMcq = 0;
    let boardStructured = 0;
    const rows: CompactIndexRowTuple[] = [];

    for (const item of boardItems) {
      if (item.format === 'mcq') boardMcq += 1;
      else boardStructured += 1;

      const tags = item.syllabi.filter((t) => t.syllabus === board);
      const effLevels = effectiveLevelsForBoard(board, item, tags);
      let levelMask = 0;
      for (let li = 0; li < levels.length; li += 1) {
        if (effLevels.has(levels[li])) {
          levelMask |= 1 << li;
        }
      }

      const itemTopics = new Set<string>();
      const itemSubtopics = new Set<string>();
      for (const tag of tags) {
        if (tag.topicId) itemTopics.add(tag.topicId);
        if (tag.subtopicId) itemSubtopics.add(tag.subtopicId);
      }

      for (const tid of itemTopics) {
        const c = (topicCountMap.get(tid) ?? { count: 0, mcq: 0, structured: 0 });
        c.count += 1;
        if (item.format === 'mcq') c.mcq += 1;
        else c.structured += 1;
        topicCountMap.set(tid, c);
      }
      for (const sid of itemSubtopics) {
        const c = (subtopicCountMap.get(sid) ?? { count: 0, mcq: 0, structured: 0 });
        c.count += 1;
        if (item.format === 'mcq') c.mcq += 1;
        else c.structured += 1;
        subtopicCountMap.set(sid, c);
      }

      const formatBit = item.format === 'mcq' ? 0 : 1;
      const diffIdx = DIFF_TO_IDX[item.difficulty] ?? 1;
      const hasSvgBit = item.svgMarkup && item.svgMarkup.trim().length > 0 ? 1 : 0;
      const aqaExcludedBit =
        board === 'alevel' && isAqaExcludedCrossboardRow(item) ? 1 : 0;
      const familyIdx = intern(families, familyIdxMap, item.familyGroupKey);
      const domain = domainByItemId.get(item.id) ?? 'mechanics';
      const domainIdx = intern(domains, domainIdxMap, domain);

      const tIdxs = [...itemTopics].sort().map((tid) => intern(topicIds, topicIdxMap, tid));
      const sIdxs = [...itemSubtopics]
        .sort()
        .map((sid) => intern(subtopicIds, subtopicIdxMap, sid));

      rows.push([
        item.id,
        formatBit,
        diffIdx,
        item.totalMarks,
        hasSvgBit,
        aqaExcludedBit,
        familyIdx,
        levelMask,
        tIdxs,
        sIdxs,
        domainIdx,
      ]);
    }

    const compactTopics: AgentCompactTopicCatalog[] = rawSummary.topics
      .map((t) => {
        const tc = topicCountMap.get(t.id) ?? { count: 0, mcq: 0, structured: 0 };
        const subtopics: AgentCompactSubtopicCatalog[] = t.subtopics
          .map((st) => {
            const sc = subtopicCountMap.get(st.id) ?? {
              count: 0,
              mcq: 0,
              structured: 0,
            };
            const narrowLevels = st.levelsCovered.filter((l) => l !== 'IFY');
            const isNarrow =
              narrowLevels.length > 0 && narrowLevels.length < levels.length;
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

    boardCatalogs[board] = {
      board,
      title: rawSummary.title,
      shortLabel: rawSummary.shortLabel,
      specificationCode: rawSummary.specificationCode,
      gravityConvention: rawSummary.gravityConvention,
      levels,
      questionCount: boardItems.length,
      mcqCount: boardMcq,
      structuredCount: boardStructured,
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
    attribution: `SixthPhysics (${options.siteBaseUrl ?? AGENT_SITE_BASE_URL})`,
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
      rateLimitsPerMinute: {
        paper: 60,
        questions: 120,
        discovery: 300,
      },
    },
    boards: boardCatalogs,
  };

  // Build discovery docs & strictly verify byte budgets
  const discoveryUrls = {
    apiBaseUrl: options.apiBaseUrl ?? AGENT_API_BASE_URL,
    siteBaseUrl: options.siteBaseUrl ?? AGENT_SITE_BASE_URL,
  };
  const catalogJson = JSON.stringify(catalog);
  const llmsTxt = buildLlmsTxt(catalog, discoveryUrls);
  const agentJson = buildAgentJson(catalog, discoveryUrls);
  const openApiJson = buildOpenApiJson(catalog, discoveryUrls);
  const skillMd = buildSkillMd(catalog, discoveryUrls);

  const discoveryBytes: Record<string, number> = {
    'llms.txt': assertUnderLimit('llms.txt', llmsTxt, DISCOVERY_BYTE_LIMITS.llmsTxt),
    '.well-known/agent.json': assertUnderLimit(
      '.well-known/agent.json',
      agentJson,
      DISCOVERY_BYTE_LIMITS.agentJson,
    ),
    'api/v1/catalog.json': assertUnderLimit(
      'api/v1/catalog.json',
      catalogJson,
      DISCOVERY_BYTE_LIMITS.catalogJson,
    ),
    'api/v1/openapi.json': assertUnderLimit(
      'api/v1/openapi.json',
      openApiJson,
      DISCOVERY_BYTE_LIMITS.openApiJson,
    ),
    'skill.md': assertUnderLimit('skill.md', skillMd, DISCOVERY_BYTE_LIMITS.skillMd),
  };

  const writeDiscoveryTo = (baseDir: string) => {
    writeUtf8(path.join(baseDir, 'llms.txt'), llmsTxt);
    writeUtf8(path.join(baseDir, '.well-known', 'agent.json'), agentJson);
    writeUtf8(path.join(baseDir, 'api', 'v1', 'catalog.json'), catalogJson);
    writeUtf8(path.join(baseDir, 'api', 'v1', 'openapi.json'), openApiJson);
    writeUtf8(path.join(baseDir, 'skill.md'), skillMd);
  };

  if (outPublicDiscoveryDir) {
    writeDiscoveryTo(outPublicDiscoveryDir);
  }

  const stats: PrerenderStats = { katexErrors: 0, sanitizedSvgStrips: 0 };
  let itemFileCount = 0;
  let totalItemBytes = 0;
  let maxItemBytes = 0;

  if (outWorkerAssetsDir) {
    // Clean previous internal artifacts cleanly so no stale boards/items linger
    fs.rmSync(path.join(outWorkerAssetsDir, '_internal'), {
      recursive: true,
      force: true,
    });
    writeDiscoveryTo(outWorkerAssetsDir);

    const internalDir = path.join(outWorkerAssetsDir, '_internal');
    const itemsDir = path.join(internalDir, 'items');
    fs.mkdirSync(itemsDir, { recursive: true });

    // Write compact per-board indexes & pre-compiled MathML formula sheets
    for (const board of availableBoards) {
      const idxPayload = boardIndexes.get(board);
      if (idxPayload) {
        writeUtf8(
          path.join(internalDir, `index-${board}.json`),
          JSON.stringify(idxPayload),
        );
      }
      const formulaSheet = buildPrebuiltFormulaSheet(board, bankVersion, stats);
      writeUtf8(
        path.join(internalDir, `formula-sheets-${board}.json`),
        JSON.stringify(formulaSheet),
      );
    }

    // Save canonical catalog in _internal/catalog.json so Worker can filter `?board=` cleanly
    writeUtf8(path.join(internalDir, 'catalog.json'), catalogJson);

    // Emit one combined per-item asset (`_internal/items/<id>.json`) for O(k) hydration
    for (const item of cleanItems) {
      if (!/^[A-Za-z0-9._-]+$/.test(item.id)) {
        throw new Error(`Unsafe item ID for static asset filename: "${item.id}"`);
      }
      const domain = domainByItemId.get(item.id) ?? 'mechanics';

      const jsonRecord: AgentQuestionRecord = {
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

      const htmlRecord = prerenderQuestionItem(item, stats);
      const combined: AgentCombinedItemAsset = { r: jsonRecord, h: htmlRecord };
      const bytes = writeUtf8(
        path.join(itemsDir, `${item.id}.json`),
        JSON.stringify(combined),
      );
      itemFileCount += 1;
      totalItemBytes += bytes;
      if (bytes > maxItemBytes) maxItemBytes = bytes;
    }
  }

  return {
    bankVersion,
    totalItems: cleanItems.length,
    purgedIbItems,
    availableBoards,
    boardCounts,
    itemFileCount,
    avgItemBytes: itemFileCount > 0 ? Math.round(totalItemBytes / itemFileCount) : 0,
    maxItemBytes,
    katexErrors: stats.katexErrors,
    sanitizedSvgStrips: stats.sanitizedSvgStrips,
    discoveryBytes,
    ...(outWorkerAssetsDir ? { outWorkerAssetsDir } : {}),
    ...(outPublicDiscoveryDir ? { outPublicDiscoveryDir } : {}),
  };
}

function parseCliArgs(argv: readonly string[]): ExportAgentAssetsOptions {
  const opts: ExportAgentAssetsOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--manifest' && argv[i + 1]) {
      opts.manifestPath = argv[++i];
    } else if (arg === '--chunks-dir' && argv[i + 1]) {
      opts.chunksDir = argv[++i];
    } else if (arg === '--out-worker-assets' && argv[i + 1]) {
      opts.outWorkerAssetsDir = argv[++i];
    } else if (arg === '--out-public-discovery' && argv[i + 1]) {
      opts.outPublicDiscoveryDir = argv[++i];
    } else if (arg === '--api-base-url' && argv[i + 1]) {
      opts.apiBaseUrl = argv[++i];
    } else if (arg === '--site-base-url' && argv[i + 1]) {
      opts.siteBaseUrl = argv[++i];
    }
  }
  if (!opts.outWorkerAssetsDir && !opts.outPublicDiscoveryDir) {
    opts.outWorkerAssetsDir = 'workers/agent-api/assets';
    opts.outPublicDiscoveryDir = 'public';
  }
  return opts;
}

if (require.main === module) {
  const opts = parseCliArgs(process.argv.slice(2));
  const report = exportAgentAssets(opts);
  console.log(JSON.stringify(report, null, 2));
}
