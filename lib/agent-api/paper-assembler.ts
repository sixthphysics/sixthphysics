/**
 * Sub-millisecond deterministic paper assembler operating directly on compact
 * per-board indexes (`AgentCompactBoardIndex`).
 *
 * Strictly zero Node, DOM, KaTeX, or syllabus-catalogue imports so the exact
 * same module runs inside Cloudflare Workers Free (10 ms CPU cap), Node CLI,
 * and Next.js server/tests.
 */

import type {
  QuestionDifficulty,
  QuestionFormat,
  SyllabusId,
} from '@/lib/sixthphysics-web/types';
import {
  AGENT_MAX_QUESTIONS_PER_REQUEST,
  type AgentBoardExamMeta,
  type AgentCompactBoardIndex,
  type AgentDifficultyFilter,
  type AgentPaperRequest,
  type AgentTopicSelection,
  type CompactIndexRowTuple,
} from './types';

export const BOARD_EXAM_METADATA: Readonly<Record<SyllabusId, AgentBoardExamMeta>> = {
  ib: {
    board: 'ib',
    shortLabel: 'IB Physics',
    fullTitle: 'IB Physics (First Assessment 2025)',
    specificationCode: 'IB-DP-PHYSICS-2025',
    paperPrefix: 'SP-IB25',
    gravityConvention: 'g = 9.8 m s⁻²',
    levels: ['SL', 'HL'],
    minutesPerMark: 1.4,
    defaultInstructions: [
      'Answer all questions. For Section A, choose one option (A, B, C, or D).',
      'For Section B, show full working clearly in the spaces provided.',
      'Unless otherwise stated, take acceleration of free fall g = 9.8 m s⁻².',
      'Give final numerical answers to an appropriate number of significant figures with SI units.',
    ],
  },
  alevel: {
    board: 'alevel',
    shortLabel: 'UK A-Level',
    fullTitle: 'UK A-Level Physics (DfE Core · AQA / OCR / Edexcel)',
    specificationCode: 'AQA-7407-7408',
    paperPrefix: 'SP-AL74',
    gravityConvention: 'g = 9.81 m s⁻²',
    levels: ['Y12', 'Y13'],
    minutesPerMark: 1.4,
    defaultInstructions: [
      'Use black ink or black ball-point pen. Use pencil for diagrams and graphs.',
      'Answer all questions in Section A (multiple choice) and Section B (structured written response).',
      'Unless otherwise stated, take gravitational field strength g = 9.81 N kg⁻¹ (m s⁻²).',
      'Show full numerical working to earn method marks and include SI units.',
    ],
  },
  ncuk: {
    board: 'ncuk',
    shortLabel: 'NCUK IFY',
    fullTitle: 'NCUK International Foundation Year Physics (IFYPH005)',
    specificationCode: 'NCUK-IFYPH005',
    paperPrefix: 'SP-NC05',
    gravityConvention: 'g = 9.81 m s⁻²',
    levels: ['IFY', 'IFY-S1', 'IFY-S2'],
    minutesPerMark: 1.45,
    defaultInstructions: [
      'Write clearly in dark blue or black ink. Diagrams may be drawn in pencil.',
      'Answer all Section A (Multiple Choice) and Section B (Structured) questions.',
      'Take acceleration due to gravity g = 9.81 m s⁻² unless told otherwise.',
      'Show all intermediate working clearly and quote numerical answers to 3 significant figures with SI units.',
    ],
  },
  caie: {
    board: 'caie',
    shortLabel: 'CAIE 9702',
    fullTitle: 'Cambridge International AS & A Level Physics (9702)',
    specificationCode: 'CAIE-9702',
    paperPrefix: 'SP-CA97',
    gravityConvention: 'g = 9.81 m s⁻²',
    levels: ['AS', 'A2'],
    minutesPerMark: 1.35,
    defaultInstructions: [
      'Answer all questions. Show full working and quote numerical values to an appropriate number of significant figures.',
      'Take g = 9.81 m s⁻² and T / K = θ / °C + 273.15 unless stated otherwise.',
    ],
  },
  'edexcel-ial': {
    board: 'edexcel-ial',
    shortLabel: 'Edexcel IAL',
    fullTitle: 'Pearson Edexcel International A-Level Physics (WPH11–16)',
    specificationCode: 'EDEXCEL-IAL-WPH',
    paperPrefix: 'SP-EI11',
    gravityConvention: 'g = 9.81 m s⁻²',
    levels: ['IAS', 'IA2'],
    minutesPerMark: 1.3,
    defaultInstructions: [
      'Answer all questions in Section A and Section B.',
      'Take g = 9.81 m s⁻² unless otherwise stated and show all working clearly.',
    ],
  },
  ap1: {
    board: 'ap1',
    shortLabel: 'AP Physics 1',
    fullTitle: 'AP Physics 1: Algebra-Based (Units 1–8)',
    specificationCode: 'CB-AP-PHYS-1',
    paperPrefix: 'SP-AP01',
    gravityConvention: 'g = 9.8 m s⁻²',
    levels: ['AP1'],
    minutesPerMark: 1.6,
    defaultInstructions: [
      'Answer all multiple-choice and free-response questions.',
      'Take g = 9.8 m s⁻² (or 10 m s⁻² where specified) and justify reasoning clearly.',
    ],
  },
  ap2: {
    board: 'ap2',
    shortLabel: 'AP Physics 2',
    fullTitle: 'AP Physics 2: Algebra-Based (Units 9–15)',
    specificationCode: 'CB-AP-PHYS-2',
    paperPrefix: 'SP-AP02',
    gravityConvention: 'g = 9.8 m s⁻²',
    levels: ['AP2'],
    minutesPerMark: 1.6,
    defaultInstructions: [
      'Answer all multiple-choice and free-response questions.',
      'Take g = 9.8 m s⁻² and follow ΔU = Q + W (W = −PΔV) thermodynamic sign convention.',
    ],
  },
};

const DIFF_LABELS: readonly QuestionDifficulty[] = ['foundation', 'standard', 'higher'];

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function buildDefaultAgentPaperTitle(board: SyllabusId): string {
  const meta = BOARD_EXAM_METADATA[board];
  if (/\bphysics\b/i.test(meta.shortLabel)) {
    return `${meta.shortLabel} Practice Paper`;
  }
  return `${meta.shortLabel} Physics Practice Paper`;
}

export function buildDefaultAgentPaperSubtitle(
  selections: readonly AgentTopicSelection[],
): string {
  if (selections.length === 0) return 'Full Syllabus Coverage';
  if (selections.length <= 3) {
    const joined = selections.map((t) => t.resolvedLabel).join(' · ');
    if (joined.length <= 160) return joined;
  }
  const compactCodes = selections.map((t) => t.requested).join(', ');
  const summary = `Targeted Topics (${selections.length}): ${compactCodes}`;
  return summary.length <= 160 ? summary : `${summary.slice(0, 157).trimEnd()}…`;
}

export function generateAgentPaperCode(
  board: SyllabusId,
  seed: number,
  questionIds?: readonly string[],
): string {
  const meta = BOARD_EXAM_METADATA[board];
  let hash = (seed >>> 0) ^ 0x811c9dc5;
  if (questionIds && questionIds.length > 0) {
    const key = `${board}|${seed}|${questionIds.join(',')}`;
    hash = 0x811c9dc5;
    for (let i = 0; i < key.length; i += 1) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  }
  const token = ((hash >>> 0) % 1679616)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  return `${meta.paperPrefix}-${token}`;
}

export function normalizeLevelForBoard(
  board: SyllabusId,
  rawLevel: string | undefined,
  availableLevels: readonly string[],
): { ok: true; normalized: string } | { ok: false; invalid: string; validValues: string[] } {
  if (!rawLevel || !rawLevel.trim() || rawLevel.trim().toLowerCase() === 'all') {
    return { ok: true, normalized: 'all' };
  }
  const upper = rawLevel.trim().toUpperCase().replace(/[\s_]+/g, '-');
  let mapped = upper;

  if (board === 'ib') {
    if (upper === 'STANDARD' || upper === 'STANDARD-LEVEL') mapped = 'SL';
    else if (upper === 'HIGHER' || upper === 'HIGHER-LEVEL' || upper === 'AHL') mapped = 'HL';
  } else if (board === 'alevel') {
    if (upper === 'AS' || upper === 'YEAR-12' || upper === 'AS-Y12') mapped = 'Y12';
    else if (upper === 'A2' || upper === 'YEAR-13' || upper === 'A-LEVEL' || upper === 'A2-Y13') mapped = 'Y13';
  } else if (board === 'ncuk') {
    if (upper === 'S1' || upper === 'SEMESTER-1' || upper === 'EOS1') mapped = 'IFY-S1';
    else if (upper === 'S2' || upper === 'SEMESTER-2' || upper === 'EOS2') mapped = 'IFY-S2';
    else if (upper === 'FULL') mapped = 'IFY';
  } else if (board === 'edexcel-ial') {
    if (upper === 'AS') mapped = 'IAS';
    else if (upper === 'A2' || upper === 'IAL') mapped = 'IA2';
  }

  if (availableLevels.includes(mapped)) {
    return { ok: true, normalized: mapped };
  }

  return {
    ok: false,
    invalid: rawLevel.trim(),
    validValues: ['all', ...availableLevels],
  };
}

export interface DecodedIndexRow {
  id: string;
  format: QuestionFormat;
  difficulty: QuestionDifficulty;
  diffIdx: number;
  totalMarks: number;
  hasSvg: boolean;
  aqaExcluded: boolean;
  familyGroupKey: string;
  levelMask: number;
  topicIdxs: number[];
  subtopicIdxs: number[];
  domain: string;
}

export function decodeCompactRow(
  index: AgentCompactBoardIndex,
  tuple: CompactIndexRowTuple,
): DecodedIndexRow {
  return {
    id: tuple[0],
    format: tuple[1] === 0 ? 'mcq' : 'structured',
    difficulty: DIFF_LABELS[tuple[2]] ?? 'standard',
    diffIdx: tuple[2],
    totalMarks: tuple[3],
    hasSvg: tuple[4] === 1,
    aqaExcluded: tuple[5] === 1,
    familyGroupKey: index.families[tuple[6]] ?? '',
    levelMask: tuple[7],
    topicIdxs: tuple[8],
    subtopicIdxs: tuple[9],
    domain: index.domains[tuple[10]] ?? 'mechanics',
  };
}

export interface SearchQuestionsOptions {
  level?: string;
  selections: readonly AgentTopicSelection[];
  format?: 'mcq' | 'structured' | 'all';
  difficulty?: AgentDifficultyFilter;
  hasSvg?: boolean;
  strictAqa?: boolean;
  excludeIds?: readonly string[];
  seed?: number;
  limit: number;
  offset?: number;
}

export interface SearchQuestionsResult {
  totalMatched: number;
  returned: DecodedIndexRow[];
}

function buildSelectionIndexMatchers(
  index: AgentCompactBoardIndex,
  selections: readonly AgentTopicSelection[],
): Array<{ topicSet: Set<number>; subtopicSet: Set<number>; label: string; key: string }> {
  const topicIdxById = new Map(index.topics.map((id, i) => [id, i]));
  const subtopicIdxById = new Map(index.subtopics.map((id, i) => [id, i]));

  return selections.map((sel) => {
    const topicSet = new Set<number>();
    for (const tid of sel.topicIds) {
      const idx = topicIdxById.get(tid);
      if (idx !== undefined) topicSet.add(idx);
    }
    const subtopicSet = new Set<number>();
    for (const sid of sel.subtopicIds) {
      const idx = subtopicIdxById.get(sid);
      if (idx !== undefined) subtopicSet.add(idx);
    }
    return { topicSet, subtopicSet, label: sel.resolvedLabel, key: sel.requested };
  });
}

function tupleMatchesMatcher(
  tuple: CompactIndexRowTuple,
  matcher: { topicSet: Set<number>; subtopicSet: Set<number> },
): boolean {
  if (matcher.subtopicSet.size > 0) {
    for (const si of tuple[9]) {
      if (matcher.subtopicSet.has(si)) return true;
    }
  }
  if (matcher.topicSet.size > 0) {
    for (const ti of tuple[8]) {
      if (matcher.topicSet.has(ti)) return true;
    }
  }
  return false;
}

export function searchCompactBoardIndex(
  index: AgentCompactBoardIndex,
  opts: SearchQuestionsOptions,
): SearchQuestionsResult {
  const excludeSet = new Set(opts.excludeIds ?? []);
  const levelIdx =
    opts.level && opts.level !== 'all' ? index.levels.indexOf(opts.level) : -1;
  const levelBit = levelIdx >= 0 ? 1 << levelIdx : 0;
  const formatFilterBit =
    opts.format === 'mcq' ? 0 : opts.format === 'structured' ? 1 : -1;
  const diffFilterIdx =
    opts.difficulty && opts.difficulty !== 'exam-mix'
      ? DIFF_LABELS.indexOf(opts.difficulty)
      : -1;
  const matchers = buildSelectionIndexMatchers(index, opts.selections);

  const matched: CompactIndexRowTuple[] = [];
  for (const tuple of index.rows) {
    if (excludeSet.has(tuple[0])) continue;
    if (opts.strictAqa && tuple[5] === 1) continue;
    if (levelBit !== 0 && (tuple[7] & levelBit) === 0) continue;
    if (formatFilterBit !== -1 && tuple[1] !== formatFilterBit) continue;
    if (diffFilterIdx !== -1 && tuple[2] !== diffFilterIdx) continue;
    if (opts.hasSvg === true && tuple[4] !== 1) continue;
    if (opts.hasSvg === false && tuple[4] !== 0) continue;
    if (matchers.length > 0 && !matchers.some((m) => tupleMatchesMatcher(tuple, m))) {
      continue;
    }
    matched.push(tuple);
  }

  // Stable order: deterministic shuffle if seed is provided, else sorted by ID (fast ASCII compare, never slow ICU localeCompare!)
  const ordered =
    typeof opts.seed === 'number'
      ? deterministicShuffle(
          [...matched].sort((a, b) => compareAscii(a[0], b[0])),
          createMulberry32(opts.seed),
        )
      : [...matched].sort((a, b) => compareAscii(a[0], b[0]));

  const offset = Math.max(0, opts.offset ?? 0);
  const limit = Math.max(1, Math.min(AGENT_MAX_QUESTIONS_PER_REQUEST, opts.limit));
  return {
    totalMatched: matched.length,
    returned: ordered.slice(offset, offset + limit).map((t) => decodeCompactRow(index, t)),
  };
}

export interface AssembledPaperSelection {
  paperCode: string;
  board: SyllabusId;
  level: string;
  seed: number;
  mcqRows: DecodedIndexRow[];
  structuredRows: DecodedIndexRow[];
  allRows: DecodedIndexRow[];
  totalMarks: number;
  durationMinutes: number;
  coverageByTopic: Record<string, { mcq: number; structured: number; total: number }>;
  warnings: string[];
  resolvedTopics: AgentTopicSelection[];
}

export function resolveRequestedQuestionCounts(req: AgentPaperRequest): {
  ok: true;
  mcqCount: number;
  structuredCount: number;
} | {
  ok: false;
  message: string;
} {
  if (req.totalQuestions !== undefined) {
    if (
      !Number.isInteger(req.totalQuestions) ||
      req.totalQuestions < 1 ||
      req.totalQuestions > AGENT_MAX_QUESTIONS_PER_REQUEST
    ) {
      return {
        ok: false,
        message: `totalQuestions must be an integer between 1 and ${AGENT_MAX_QUESTIONS_PER_REQUEST}.`,
      };
    }
  }

  let mcqCount = req.mcq;
  let structuredCount = req.structured;

  if (mcqCount === undefined && structuredCount === undefined) {
    if (req.totalQuestions !== undefined) {
      mcqCount = req.totalQuestions === 1 ? 1 : Math.round(req.totalQuestions * 0.6);
      structuredCount = req.totalQuestions - mcqCount;
    } else {
      // Clean balanced default exam practice paper
      mcqCount = 8;
      structuredCount = 4;
    }
  } else {
    mcqCount = mcqCount ?? 0;
    structuredCount = structuredCount ?? 0;
    if (req.totalQuestions !== undefined && mcqCount + structuredCount !== req.totalQuestions) {
      return {
        ok: false,
        message: `mcq (${mcqCount}) + structured (${structuredCount}) must equal totalQuestions (${req.totalQuestions}).`,
      };
    }
  }

  if (!Number.isInteger(mcqCount) || mcqCount < 0 || !Number.isInteger(structuredCount) || structuredCount < 0) {
    return {
      ok: false,
      message: 'mcq and structured counts must be non-negative integers.',
    };
  }

  const total = mcqCount + structuredCount;
  if (total < 1 || total > AGENT_MAX_QUESTIONS_PER_REQUEST) {
    return {
      ok: false,
      message: `Total questions (mcq + structured = ${total}) must be between 1 and ${AGENT_MAX_QUESTIONS_PER_REQUEST}.`,
    };
  }

  return { ok: true, mcqCount, structuredCount };
}

export function assemblePaperFromCompactIndex(
  index: AgentCompactBoardIndex,
  resolvedTopics: readonly AgentTopicSelection[],
  req: AgentPaperRequest,
  normalizedLevel: string,
  mcqTarget: number,
  structuredTarget: number,
  seed: number,
): AssembledPaperSelection {
  const rng = createMulberry32(seed);
  const excludeSet = new Set(req.excludeIds ?? []);
  const strictAqa = req.strictAqa === true;
  const levelIdx = normalizedLevel !== 'all' ? index.levels.indexOf(normalizedLevel) : -1;
  const levelBit = levelIdx >= 0 ? 1 << levelIdx : 0;
  const diffFilterIdx =
    req.difficulty && req.difficulty !== 'exam-mix'
      ? DIFF_LABELS.indexOf(req.difficulty)
      : -1;

  const baseCandidates: CompactIndexRowTuple[] = [];
  for (const tuple of index.rows) {
    if (excludeSet.has(tuple[0])) continue;
    if (strictAqa && tuple[5] === 1) continue;
    if (levelBit !== 0 && (tuple[7] & levelBit) === 0) continue;
    if (diffFilterIdx !== -1 && tuple[2] !== diffFilterIdx) continue;
    baseCandidates.push(tuple);
  }

  // Sort deterministically by ID before shuffling (fast ASCII compare — 50x faster than ICU localeCompare in V8!)
  baseCandidates.sort((a, b) => compareAscii(a[0], b[0]));

  const matchers = buildSelectionIndexMatchers(index, resolvedTopics);
  const warnings: string[] = [];
  const usedIds = new Set<string>();
  const usedFamilyIdxs = new Set<number>();

  // Helper: pick `count` rows of a given formatBit (`0` mcq, `1` structured) using
  // balanced round-robin across requested topic groups (or across board topics if unfiltered),
  // strictly enforcing zero duplicate familyGroupKey.
  // When `bucketOrder` is provided for explicit matchers, traversal follows that balanced order
  // so trailing subtopics are never starved when `matchers.length > count`.
  const pickFormat = (
    formatBit: 0 | 1,
    count: number,
    explicitBucketOrder?: readonly number[],
  ): Array<{ tuple: CompactIndexRowTuple; bucketKey: string }> => {
    if (count <= 0) return [];

    const pool = baseCandidates.filter((t) => t[1] === formatBit);

    let buckets: Array<{ key: string; rows: CompactIndexRowTuple[] }>;
    if (matchers.length > 0) {
      const built = matchers.map((m) => ({
        key: m.key,
        rows: deterministicShuffle(
          pool.filter((t) => tupleMatchesMatcher(t, m)),
          rng,
        ),
      }));
      buckets =
        explicitBucketOrder && explicitBucketOrder.length === built.length
          ? explicitBucketOrder.map((idx) => built[idx])
          : built;
    } else {
      // Unfiltered paper: balance across board topics cleanly
      const byTopic = new Map<number, CompactIndexRowTuple[]>();
      for (const t of pool) {
        const primaryTopic = t[8][0] ?? 0;
        const arr = byTopic.get(primaryTopic);
        if (arr) arr.push(t);
        else byTopic.set(primaryTopic, [t]);
      }
      const topicKeys = [...byTopic.keys()].sort((a, b) => a - b);
      buckets = deterministicShuffle(topicKeys, rng).map((ti) => ({
        key: index.topics[ti] ?? `topic-${ti}`,
        rows: deterministicShuffle(byTopic.get(ti) ?? [], rng),
      }));
    }

    const cursors = buckets.map(() => 0);
    const picked: Array<{ tuple: CompactIndexRowTuple; bucketKey: string }> = [];

    while (picked.length < count) {
      let progress = false;
      for (let b = 0; b < buckets.length && picked.length < count; b += 1) {
        const bucket = buckets[b];
        while (cursors[b] < bucket.rows.length) {
          const cand = bucket.rows[cursors[b]];
          cursors[b] += 1;
          if (usedIds.has(cand[0])) continue;
          if (usedFamilyIdxs.has(cand[6])) continue;
          usedIds.add(cand[0]);
          usedFamilyIdxs.add(cand[6]);
          picked.push({ tuple: cand, bucketKey: bucket.key });
          progress = true;
          break;
        }
      }
      if (!progress) break;
    }

    if (picked.length < count) {
      const fmtName = formatBit === 0 ? 'MCQ' : 'structured';
      warnings.push(
        `Requested ${count} ${fmtName} question(s), but only ${picked.length} unique-family ${fmtName} question(s) matched the current board/level/topic/difficulty filters.`,
      );
    }

    return picked;
  };

  // Build even-strided order for structured picks when requested topics > structuredTarget
  // so trailing topic groups (e.g. thermal after 4 mechanics subtopics) are never starved.
  let structOrder: number[] | undefined;
  if (matchers.length > 0 && structuredTarget > 0 && structuredTarget < matchers.length) {
    const primary: number[] = [];
    const seen = new Set<number>();
    for (let k = 0; k < structuredTarget; k += 1) {
      const idx = Math.floor(((k + 0.5) * matchers.length) / structuredTarget);
      if (!seen.has(idx)) {
        seen.add(idx);
        primary.push(idx);
      }
    }
    for (let i = 0; i < matchers.length; i += 1) {
      if (!seen.has(i)) primary.push(i);
    }
    structOrder = primary;
  }

  // Pick structured first (fewer unique families per topic) so structured questions never get starved by MCQ families!
  const structPicked = pickFormat(1, structuredTarget, structOrder);

  // Balance MCQ remainder slots toward buckets that received fewer structured questions so total counts stay within +-1.
  let mcqOrder: number[] | undefined;
  if (matchers.length > 0) {
    const structCountByKey = new Map<string, number>();
    for (const entry of structPicked) {
      structCountByKey.set(entry.bucketKey, (structCountByKey.get(entry.bucketKey) ?? 0) + 1);
    }
    mcqOrder = matchers
      .map((m, idx) => ({ idx, sc: structCountByKey.get(m.key) ?? 0 }))
      .sort((a, b) => a.sc - b.sc || a.idx - b.idx)
      .map((e) => e.idx);
  }

  const mcqPicked = pickFormat(0, mcqTarget, mcqOrder);

  // Order within each section by ascending difficulty (foundation -> standard -> higher) when exam-mix
  const sortForExamRamp = (
    arr: Array<{ tuple: CompactIndexRowTuple; bucketKey: string }>,
  ) => {
    if (!req.difficulty || req.difficulty === 'exam-mix') {
      arr.sort((a, b) => a.tuple[2] - b.tuple[2] || a.tuple[3] - b.tuple[3]);
    }
    return arr;
  };

  sortForExamRamp(mcqPicked);
  sortForExamRamp(structPicked);

  // Compute exact coverageByTopic
  const coverageByTopic: Record<string, { mcq: number; structured: number; total: number }> = {};
  for (const sel of resolvedTopics) {
    coverageByTopic[sel.requested] = { mcq: 0, structured: 0, total: 0 };
  }
  for (const entry of mcqPicked) {
    const slot = (coverageByTopic[entry.bucketKey] ??= { mcq: 0, structured: 0, total: 0 });
    slot.mcq += 1;
    slot.total += 1;
  }
  for (const entry of structPicked) {
    const slot = (coverageByTopic[entry.bucketKey] ??= { mcq: 0, structured: 0, total: 0 });
    slot.structured += 1;
    slot.total += 1;
  }

  for (const sel of resolvedTopics) {
    const cov = coverageByTopic[sel.requested];
    if (cov && cov.total === 0) {
      warnings.push(
        `Topic "${sel.requested}" (${sel.resolvedLabel}) had 0 matching questions under level="${normalizedLevel}"${req.difficulty && req.difficulty !== 'exam-mix' ? ` and difficulty="${req.difficulty}"` : ''}.`,
      );
    }
  }

  const mcqRows = mcqPicked.map((e) => decodeCompactRow(index, e.tuple));
  const structuredRows = structPicked.map((e) => decodeCompactRow(index, e.tuple));
  const allRows = [...mcqRows, ...structuredRows];

  const mcqMarks = mcqRows.reduce((s, r) => s + r.totalMarks, 0);
  const structuredMarks = structuredRows.reduce((s, r) => s + r.totalMarks, 0);
  const totalMarks = mcqMarks + structuredMarks;
  const rawMinutes = mcqMarks * 1.5 + structuredMarks * 1.35;
  const durationMinutes =
    allRows.length === 0 ? 0 : Math.max(15, Math.ceil(rawMinutes / 5) * 5);

  return {
    paperCode: generateAgentPaperCode(
      index.board,
      seed,
      allRows.map((r) => r.id),
    ),
    board: index.board,
    level: normalizedLevel,
    seed,
    mcqRows,
    structuredRows,
    allRows,
    totalMarks,
    durationMinutes,
    coverageByTopic,
    warnings,
    resolvedTopics: [...resolvedTopics],
  };
}
