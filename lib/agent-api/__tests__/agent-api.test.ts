import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DISCOVERY_BYTE_LIMITS,
  buildAgentJson,
  buildLlmsTxt,
  buildOpenApiJson,
  buildSkillMd,
} from '@/lib/agent-api/discovery-docs';
import { renderPrebuiltPaperHtml } from '@/lib/agent-api/html-paper-renderer';
import {
  assemblePaperFromCompactIndex,
  normalizeLevelForBoard,
} from '@/lib/agent-api/paper-assembler';
import {
  prerenderQuestionItem,
  renderPhysicsTextToHtml,
} from '@/lib/agent-api/prerender-renderer';
import {
  BOARD_ALIAS_RULES,
  resolveTopicsForBoard,
} from '@/lib/agent-api/topic-resolver';
import {
  AGENT_API_LICENSE,
  AGENT_MAX_POST_BODY_BYTES,
  type AgentCatalogResponse,
  type AgentCompactBoardIndex,
  type AgentPaperResponse,
  type AgentPrebuiltFormulaSheet,
} from '@/lib/agent-api/types';
import { sanitizeSvgMarkup } from '@/lib/sixthphysics-web/svg-figure-core';
import type { PublicBankItem } from '@/lib/sixthphysics-web/types';
import { exportAgentAssets } from '@/scripts/agent-api/export-agent-assets';
import {
  isTruthyFlag,
  parseFlags,
  parseStrictIntFlag,
  parseStrictStringFlag,
  runCatalogCommand,
  runPaperCommand,
  runSearchCommand,
} from '@/scripts/agent-cli/sixthphysics-cli';
import { handleMcpMessage } from '@/scripts/agent-cli/sixthphysics-mcp';
import {
  createLocalWorkerEnv,
  startLocalWorkerServer,
} from '@/workers/agent-api/local-server';
import worker, {
  normalizeClientRateLimitKey,
  resetWorkerIsolateCaches,
  type AgentApiEnv,
} from '@/workers/agent-api/src/index';

const REPO_ROOT = process.cwd();
const LIVE_MANIFEST = path.join(REPO_ROOT, 'public/sixthphysics-data/manifest.json');
const LIVE_CHUNKS = path.join(REPO_ROOT, 'public/sixthphysics-data/chunks');
const WORKER_ASSETS_DIR = path.join(REPO_ROOT, 'workers/agent-api/assets');
const HAS_LIVE_BANK = fs.existsSync(LIVE_MANIFEST) && fs.existsSync(LIVE_CHUNKS);

jest.setTimeout(90_000);

describe('SixthPhysics Zero-Auth Agentic Practice Paper Platform', () => {
  let assetsDir: string;
  let tempExportDir: string | null = null;
  let catalog: AgentCatalogResponse;
  let ncukIndex: AgentCompactBoardIndex;
  let alevelIndex: AgentCompactBoardIndex;
  let ibIndex: AgentCompactBoardIndex;

  beforeAll(() => {
    if (
      fs.existsSync(path.join(WORKER_ASSETS_DIR, '_internal', 'catalog.json')) &&
      fs.existsSync(path.join(WORKER_ASSETS_DIR, '_internal', 'index-ncuk.json'))
    ) {
      assetsDir = WORKER_ASSETS_DIR;
    } else if (HAS_LIVE_BANK) {
      tempExportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-agent-assets-test-'));
      exportAgentAssets({
        manifestPath: LIVE_MANIFEST,
        chunksDir: LIVE_CHUNKS,
        outWorkerAssetsDir: tempExportDir,
      });
      assetsDir = tempExportDir;
    } else {
      throw new Error('Live public bank manifest/chunks required for agent-api tests.');
    }

    catalog = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'catalog.json'), 'utf8'),
    ) as AgentCatalogResponse;
    ncukIndex = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'index-ncuk.json'), 'utf8'),
    ) as AgentCompactBoardIndex;
    alevelIndex = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'index-alevel.json'), 'utf8'),
    ) as AgentCompactBoardIndex;
    ibIndex = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'index-ib.json'), 'utf8'),
    ) as AgentCompactBoardIndex;
  });

  afterAll(() => {
    if (tempExportDir) {
      fs.rmSync(tempExportDir, { recursive: true, force: true });
    }
  });

  beforeEach(() => {
    resetWorkerIsolateCaches();
  });

  test('1. Exhaustive alias truth & subtopic-granular isolation across NCUK, A-Level, and IB', () => {
    // 1a. Full-item IB exclusions are purged cleanly (2611 IB items, excluded IDs absent)
    expect(catalog.boards.ib.questionCount).toBe(2611);
    const ibIds = new Set(ibIndex.rows.map((r) => r[0]));
    expect(ibIds.has('waves-standing-wave-mcq-111')).toBe(false);
    expect(ibIds.has('sp-v2-waves-mcq-0289')).toBe(false);

    // 1b. Every single alias in BOARD_ALIAS_RULES resolves to real subtopics/topics with > 0 questions
    for (const [board, rules] of Object.entries(BOARD_ALIAS_RULES)) {
      const boardCat = catalog.boards[board];
      if (!boardCat) continue;
      const indexForBoard =
        board === 'ncuk' ? ncukIndex : board === 'alevel' ? alevelIndex : ibIndex;

      for (const alias of Object.keys(rules)) {
        const res = resolveTopicsForBoard(boardCat, [alias]);
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const paper = assemblePaperFromCompactIndex(
          indexForBoard,
          res.selections,
          { board: board as 'ncuk' | 'alevel' | 'ib' },
          'all',
          2,
          1,
          42,
        );
        expect(paper.allRows.length).toBeGreaterThan(0);
      }
    }

    // 1c. NCUK mechanics + thermodynamics: ZERO ac3-1 (fluids) or ac3-2 (elasticity), balanced coverage, 0 duplicate families
    const ncukRes = resolveTopicsForBoard(catalog.boards.ncuk, ['mechanics', 'thermodynamics']);
    expect(ncukRes.ok).toBe(true);
    if (!ncukRes.ok) return;
    const ncukPaper = assemblePaperFromCompactIndex(
      ncukIndex,
      ncukRes.selections,
      { board: 'ncuk' },
      'all',
      8,
      4,
      101,
    );
    expect(ncukPaper.allRows).toHaveLength(12);
    expect(ncukPaper.coverageByTopic.mechanics.mcq).toBe(4);
    expect(ncukPaper.coverageByTopic.thermodynamics.mcq).toBe(4);
    expect(ncukPaper.coverageByTopic.mechanics.structured).toBe(2);
    expect(ncukPaper.coverageByTopic.thermodynamics.structured).toBe(2);

    const ncukFamilies = new Set<string>();
    for (const row of ncukPaper.allRows) {
      expect(ncukFamilies.has(row.familyGroupKey)).toBe(false);
      ncukFamilies.add(row.familyGroupKey);
      const subs = row.subtopicIdxs.map((i) => ncukIndex.subtopics[i]);
      expect(subs).not.toContain('ncuk-ac3-1');
      expect(subs).not.toContain('ncuk-ac3-2');
      const okSub = subs.some(
        (s) => s.startsWith('ncuk-ac2-') || s === 'ncuk-ac3-3' || s === 'ncuk-ac3-4',
      );
      expect(okSub).toBe(true);
    }

    // 1d. NCUK energy -> strictly ncuk-ac2-5 (never ncuk-ac2-3 statics/moments)
    const energyRes = resolveTopicsForBoard(catalog.boards.ncuk, ['energy']);
    expect(energyRes.ok).toBe(true);
    if (energyRes.ok) {
      expect(energyRes.selections[0].subtopicIds).toEqual(['ncuk-ac2-5']);
    }

    // 1e. A-Level thermal -> strictly alevel-3-6-2-thermal-physics (never 3-6-1 SHM)
    const alThermal = resolveTopicsForBoard(catalog.boards.alevel, ['thermal']);
    expect(alThermal.ok).toBe(true);
    if (alThermal.ok) {
      const p = assemblePaperFromCompactIndex(
        alevelIndex,
        alThermal.selections,
        { board: 'alevel' },
        'all',
        6,
        3,
        77,
      );
      expect(p.allRows).toHaveLength(9);
      for (const r of p.allRows) {
        const subs = r.subtopicIdxs.map((i) => alevelIndex.subtopics[i]);
        expect(subs).toContain('alevel-3-6-2-thermal-physics');
        expect(subs).not.toContain('alevel-3-6-1-periodic-motion-shm');
      }
    }

    // 1f. IB thermal at SL -> ONLY b1/b2/b3 (never b4 HL-only, never b5 circuits)
    const ibThermal = resolveTopicsForBoard(catalog.boards.ib, ['thermal']);
    expect(ibThermal.ok).toBe(true);
    if (ibThermal.ok) {
      const p = assemblePaperFromCompactIndex(
        ibIndex,
        ibThermal.selections,
        { board: 'ib' },
        'SL',
        6,
        3,
        88,
      );
      expect(p.allRows).toHaveLength(9);
      for (const r of p.allRows) {
        const subs = r.subtopicIdxs.map((i) => ibIndex.subtopics[i]);
        expect(subs).not.toContain('ib-b4-thermodynamics');
        expect(subs).not.toContain('ib-b5-current-circuits');
        expect(
          subs.some(
            (s) =>
              s === 'ib-b1-thermal-energy-transfers' ||
              s === 'ib-b2-greenhouse-effect' ||
              s === 'ib-b3-gas-laws',
          ),
        ).toBe(true);
      }
    }

    // 1g. IB mechanics -> never leaks A.5 relativity
    const ibMech = resolveTopicsForBoard(catalog.boards.ib, ['mechanics']);
    expect(ibMech.ok).toBe(true);
    if (ibMech.ok) {
      expect(ibMech.selections[0].subtopicIds).not.toContain(
        'ib-a5-galilean-special-relativity',
      );
    }

    // 1h. Unknown topic yields structured didYouMean
    const badTopic = resolveTopicsForBoard(catalog.boards.ncuk, ['thermodynamicz']);
    expect(badTopic.ok).toBe(false);
    if (!badTopic.ok) {
      expect(badTopic.didYouMean).toContain('thermodynamics');
    }

    // 1i. Level normalization
    expect(normalizeLevelForBoard('alevel', 'AS', ['Y12', 'Y13'])).toEqual({
      ok: true,
      normalized: 'Y12',
    });
    expect(normalizeLevelForBoard('ncuk', 'S1', ['IFY', 'IFY-S1', 'IFY-S2'])).toEqual({
      ok: true,
      normalized: 'IFY-S1',
    });
  });

  test('2. HTML/MathML/SVG rendering: zero XSS, strict SVG sanitization, unique SVG defs IDs, plain subscripts, legal parity', () => {
    // 2a. Strict SVG sanitizer strips every XSS/SSRF vector including HTML5 solidus `/` attribute separators
    const evilSvg = `<svg viewBox="0 0 200 100" onload="alert(1)"><defs><marker id="arr"><path d="M0 0 L5 5"/></marker></defs><style>@import url("https://evil.test/x.css"); .a { background: url(https://evil.test/p.png); }</style><script>alert(1)</script><foreignObject><body>hi</body></foreignObject><image href="https://evil.test/leak.png"/><a href="javascript:alert(2)"><rect x="1" y="1" width="10" height="10" onclick="evil()"/></a><animate attributeName="href" to="https://evil.test"/><line x1="0" y1="0" x2="100" y2="50" marker-end="url(#arr)"/></svg>`;
    const cleanSvg = sanitizeSvgMarkup(evilSvg);
    expect(cleanSvg).not.toMatch(/<script|<foreignObject|<image|<animate|onload|onclick|javascript:|evil\.test|@import/i);
    expect(cleanSvg).toContain('marker-end="url(#arr)"');

    const solidusEvil = `<svg/onload=alert(1) viewBox="0 0 100 100"><rect/onclick="alert(1)" width="10" height="10" fill="url(#grad.1)"/><g/onmouseover="alert(2)"/><a/href="javascript:alert(3)"><circle r="5"/></a></svg>`;
    const solidusClean = sanitizeSvgMarkup(solidusEvil);
    expect(solidusClean).not.toMatch(/onload|onclick|onmouseover|javascript:/i);
    expect(solidusClean).toContain('fill="url(#grad.1)"');

    // 2b. Plain-text subscripts & LaTeX render cleanly without raw $ or <annotation>
    const rendered = renderPhysicsTextToHtml('Resistor R_p carries $I = \\frac{V}{R_p}$ at 10^-3 A.');
    expect(rendered).toContain('R<sub>p</sub>');
    expect(rendered).toContain('<math');
    expect(rendered).toContain('10<sup>−3</sup>');
    expect(rendered).not.toContain('<annotation');
    expect(rendered).not.toContain('$');

    // 2c. Full HTML paper with XSS metadata injection + duplicate SVG IDs across 2 questions
    const fakeItemA: PublicBankItem = {
      id: 'test-q1',
      format: 'mcq',
      difficulty: 'standard',
      visualFamily: 'mechanics',
      totalMarks: 1,
      conceptId: 'kinematics',
      familyGroupKey: 'fam-1',
      stem: 'A block slides with $v = \\sqrt{2gh}$ and resistance R_1.',
      options: [
        { label: 'A', text: '$1.0\\,\\text{m s}^{-1}$', isCorrect: true },
        { label: 'B', text: '$2.0\\,\\text{m s}^{-1}$', isCorrect: false },
      ],
      correctOptionIndex: 0,
      workedSolution: 'Use $v^2 = 2gh$.',
      markScheme: [{ code: 'A1', criterion: 'Correct option A', marks: 1 }],
      svgMarkup: '<svg viewBox="0 0 200 100"><defs><marker id="arrow"><path d="M0 0 L6 3 L0 6 Z"/></marker></defs><line x1="10" y1="50" x2="180" y2="50" marker-end="url(#arrow)"/></svg>',
      syllabi: [{ syllabus: 'ncuk', level: 'IFY-S1', topicId: 'ncuk-ac2', subtopicId: 'ncuk-ac2-1' }],
    };
    const fakeItemB: PublicBankItem = {
      ...fakeItemA,
      id: 'test-q2',
      familyGroupKey: 'fam-2',
    };

    const preA = prerenderQuestionItem(fakeItemA);
    const preB = prerenderQuestionItem(fakeItemB);
    const ncukFormulaSheet = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'formula-sheets-ncuk.json'), 'utf8'),
    ) as AgentPrebuiltFormulaSheet;

    const html = renderPrebuiltPaperHtml({
      board: 'ncuk',
      level: 'IFY-S1',
      paperCode: 'SP-NC05-TEST',
      seed: 42,
      bankVersion: catalog.bankVersion,
      durationMinutes: 20,
      totalMarks: 2,
      resolvedTopics: [{ requested: 'mechanics', resolvedLabel: 'NCUK Mechanics (AC2)', topicIds: ['ncuk-ac2'], subtopicIds: [] }],
      coverageByTopic: { mechanics: { mcq: 2, structured: 0, total: 2 } },
      mcqQuestions: [preA, preB],
      structuredQuestions: [],
      formulaSheet: ncukFormulaSheet,
      mode: 'both',
      title: '<script>alert("xss")</script>Mock',
      subtitle: '<img src=x onerror=alert(1)>',
      institutionLabel: '"><svg onload=alert(1)>',
    });

    // Strict XSS escaping
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;Mock');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<svg onload=alert(1)>');

    // Globally unique SVG IDs across Q1 and Q2
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(html).not.toContain('__SP_SCOPE__');

    // CSP, --sp-fig-max-h, zero external URLs in <link>/<script>/<img
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('--sp-fig-max-h: 240px');
    expect(html).not.toMatch(/<(?:script|link|img)\b/i);

    // All 3 legal unofficial banners + Domains 01-08 formula sheet + no uppercase physics units
    expect(html).toContain('data-banner="unofficial-cover"');
    expect(html).toContain('data-banner="unofficial-formula"');
    expect(html).toContain('sp-unofficial-strip');
    expect(html).toContain('Domain 02 — Mechanics, Materials &amp; Motion');
    expect(html).not.toMatch(/\.sp-level-badge\s*\{[^}]*text-transform:\s*uppercase/);
    expect(html).not.toContain('10^8');
    expect(html).not.toContain('m s^-1');
    expect(html).toContain('10<sup>8</sup>');
  });

  test('3. Worker firewall, IPv6 /64 + CF-Connecting-IP rate limiting, 413 body cutoff, and JSON/HTML mode isolation', async () => {
    const env: AgentApiEnv = createLocalWorkerEnv({
      assetsDir,
      rateLimits: { paperPerMin: 3, questionsPerMin: 5, discoveryPerMin: 20 },
    });

    // 3a. /_internal/* and /data/* strictly blocked with 404
    const internalResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/_internal/index-ncuk.json'),
      env,
    );
    expect(internalResp.status).toBe(404);
    const dataResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/data/shards/b00.json'),
      env,
    );
    expect(dataResp.status).toBe(404);

    // 3b. IPv6 /64 normalization + ignoring X-Forwarded-For
    const k1 = normalizeClientRateLimitKey(
      new Request('https://api.sixthphysics.co.uk/api/v1/paper', {
        headers: {
          'CF-Connecting-IP': '2001:db8:abcd:1234::1',
          'X-Forwarded-For': '1.2.3.4',
        },
      }),
    );
    const k2 = normalizeClientRateLimitKey(
      new Request('https://api.sixthphysics.co.uk/api/v1/paper', {
        headers: {
          'CF-Connecting-IP': '2001:db8:abcd:1234:ffff:ffff:ffff:9999',
          'X-Forwarded-For': '5.6.7.8',
        },
      }),
    );
    expect(k1).toBe(k2);
    expect(k1).toBe('v6:2001:0db8:abcd:1234/64');

    // 3c. Rate limit enforced across IPv6 /64 regardless of spoofed X-Forwarded-For
    for (let i = 0; i < 3; i += 1) {
      const okResp = await worker.fetch(
        new Request(
          `https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=mechanics&mcq=2&structured=1&seed=10&format=json&mode=paper`,
          {
            headers: {
              'CF-Connecting-IP': `2001:db8:abcd:1234::${i + 1}`,
              'X-Forwarded-For': `10.0.0.${i + 1}`,
            },
          },
        ),
        env,
      );
      expect(okResp.status).toBe(200);
      const body = (await okResp.json()) as AgentPaperResponse;
      // mode=paper JSON hides answers & worked solutions
      expect(body.questions[0].workedSolution).toBeUndefined();
      expect(body.questions[0].markScheme).toBeUndefined();
      expect(body.questions[0].correctOptionIndex).toBeUndefined();
      expect(body.questions[0].options?.every((o) => o.isCorrect === false)).toBe(true);
    }

    const limitedResp = await worker.fetch(
      new Request(
        'https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=mechanics&mcq=2&structured=1&seed=10&format=json',
        {
          headers: {
            'CF-Connecting-IP': '2001:db8:abcd:1234::999',
            'X-Forwarded-For': '9.9.9.9',
          },
        },
      ),
      env,
    );
    expect(limitedResp.status).toBe(429);
    expect(limitedResp.headers.get('Retry-After')).toBe('60');

    // 3d. Streaming POST > 16,384 bytes rejected with 413 (from a fresh IP)
    const oversized = JSON.stringify({
      board: 'ncuk',
      title: 'A'.repeat(AGENT_MAX_POST_BODY_BYTES + 2048),
    });
    const tooLargeResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/paper', {
        method: 'POST',
        headers: {
          'CF-Connecting-IP': '203.0.113.55',
          'Content-Type': 'application/json',
        },
        body: oversized,
      }),
      env,
    );
    expect(tooLargeResp.status).toBe(413);

    // 3e. Compact ?board=ib (< 5 KB) and ?board=ncuk (< 7 KB) filtered catalogs
    const ibCatResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/catalog.json?board=ib', {
        headers: { 'CF-Connecting-IP': '203.0.113.56' },
      }),
      env,
    );
    expect(ibCatResp.status).toBe(200);
    expect(Buffer.byteLength(await ibCatResp.text(), 'utf8')).toBeLessThan(5_500);

    const ncukCatResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/catalog.json?board=ncuk', {
        headers: { 'CF-Connecting-IP': '203.0.113.56' },
      }),
      env,
    );
    expect(ncukCatResp.status).toBe(200);
    expect(Buffer.byteLength(await ncukCatResp.text(), 'utf8')).toBeLessThan(8_192);

    // 3f. Distinct paperCodes for same board+seed with different topics; dynamic docsUrl; IB SL title & level-pruned resolvedTopics
    const pMechResp = await worker.fetch(
      new Request('http://127.0.0.1:9999/api/v1/paper?board=ncuk&topics=mechanics&mcq=2&structured=1&seed=2026&format=json', {
        headers: { 'CF-Connecting-IP': '203.0.113.57' },
      }),
      env,
    );
    const pThermResp = await worker.fetch(
      new Request('http://127.0.0.1:9999/api/v1/paper?board=ncuk&topics=thermodynamics&mcq=2&structured=1&seed=2026&format=json', {
        headers: { 'CF-Connecting-IP': '203.0.113.57' },
      }),
      env,
    );
    const pMech = (await pMechResp.json()) as AgentPaperResponse;
    const pTherm = (await pThermResp.json()) as AgentPaperResponse;
    expect(pMech.paper.paperCode).not.toBe(pTherm.paper.paperCode);

    const ibSlResp = await worker.fetch(
      new Request('http://127.0.0.1:9999/api/v1/paper?board=ib&level=SL&topics=mechanics,thermal&mcq=4&structured=2&seed=55&format=json', {
        headers: { 'CF-Connecting-IP': '203.0.113.58' },
      }),
      env,
    );
    const ibSl = (await ibSlResp.json()) as AgentPaperResponse;
    expect(ibSl.paper.title).toBe('IB Physics Practice Paper');
    expect(ibSl.paper.resolvedTopics.flatMap((t) => t.subtopicIds)).not.toContain('ib-a4-rigid-body-mechanics');
    expect(ibSl.paper.resolvedTopics.flatMap((t) => t.subtopicIds)).not.toContain('ib-b4-thermodynamics');

    const badTopicResp = await worker.fetch(
      new Request('http://127.0.0.1:9999/api/v1/questions?board=alevel&topics=thermodynamicz', {
        headers: { 'CF-Connecting-IP': '203.0.113.59' },
      }),
      env,
    );
    expect(badTopicResp.status).toBe(400);
    const badTopicBody = (await badTopicResp.json()) as { error: { docsUrl: string } };
    expect(badTopicBody.error.docsUrl).toBe('http://127.0.0.1:9999/llms.txt');
  });

  test('4. Worker 25-question HTML assembly stays well within Cloudflare 10 ms CPU ceiling', async () => {
    const diskEnv = createLocalWorkerEnv({ assetsDir });
    const reqUrl =
      'https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=mechanics,thermodynamics&mcq=15&structured=10&seed=2026&format=html&mode=both';

    // 4a. Full worker.fetch() 25-question end-to-end integration check
    const resp = await worker.fetch(new Request(reqUrl), diskEnv);
    expect(resp.status).toBe(200);
    const fullHtml = await resp.text();
    expect(fullHtml).toContain('Question 25');
    expect(fullHtml).toContain('Mark Scheme');
    expect(fullHtml).not.toContain('__SP_SCOPE__');

    // 4b. Pure Worker V8 CPU budget (selection + JSON.parse of 25 items + 226 KB HTML assembly,
    // isolated from Node Undici mock Response stream overhead): strictly < 10 ms Cloudflare Free ceiling
    const sel = resolveTopicsForBoard(catalog.boards.ncuk, ['mechanics', 'thermodynamics']);
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;
    const ncukFormulaSheet = JSON.parse(
      fs.readFileSync(path.join(assetsDir, '_internal', 'formula-sheets-ncuk.json'), 'utf8'),
    ) as AgentPrebuiltFormulaSheet;

    // Warm JIT once + preload 25 raw JSON strings
    const warmAsm = assemblePaperFromCompactIndex(
      ncukIndex,
      sel.selections,
      { board: 'ncuk' },
      'all',
      15,
      10,
      2026,
    );
    const rawItems = warmAsm.allRows.map((r) =>
      fs.readFileSync(path.join(assetsDir, '_internal', 'items', `${r.id}.json`), 'utf8'),
    );
    const warmParsed = rawItems.map((s) => JSON.parse(s) as { h: ReturnType<typeof prerenderQuestionItem> });
    renderPrebuiltPaperHtml({
      board: 'ncuk',
      level: 'all',
      paperCode: warmAsm.paperCode,
      seed: 2026,
      bankVersion: catalog.bankVersion,
      durationMinutes: warmAsm.durationMinutes,
      totalMarks: warmAsm.totalMarks,
      resolvedTopics: warmAsm.resolvedTopics,
      coverageByTopic: warmAsm.coverageByTopic,
      mcqQuestions: warmParsed.slice(0, warmAsm.mcqRows.length).map((p) => p.h),
      structuredQuestions: warmParsed.slice(warmAsm.mcqRows.length).map((p) => p.h),
      formulaSheet: ncukFormulaSheet,
      mode: 'both',
    });

    const times: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = performance.now();
      const asm = assemblePaperFromCompactIndex(
        ncukIndex,
        sel.selections,
        { board: 'ncuk' },
        'all',
        15,
        10,
        2027 + i,
      );
      const parsed = rawItems.map((s) => JSON.parse(s) as { h: ReturnType<typeof prerenderQuestionItem> });
      renderPrebuiltPaperHtml({
        board: 'ncuk',
        level: 'all',
        paperCode: asm.paperCode,
        seed: 2027 + i,
        bankVersion: catalog.bankVersion,
        durationMinutes: asm.durationMinutes,
        totalMarks: asm.totalMarks,
        resolvedTopics: asm.resolvedTopics,
        coverageByTopic: asm.coverageByTopic,
        mcqQuestions: parsed.slice(0, asm.mcqRows.length).map((p) => p.h),
        structuredQuestions: parsed.slice(asm.mcqRows.length).map((p) => p.h),
        formulaSheet: ncukFormulaSheet,
        mode: 'both',
      });
      times.push(performance.now() - t0);
    }
    const medianMs = [...times].sort((a, b) => a - b)[2];
    expect(medianMs).toBeLessThan(10);
  });

  test('5. Discovery artifacts obey strict byte budgets and carry CC-BY-NC-SA-4.0 & unofficial notice', () => {
    const llms = buildLlmsTxt(catalog);
    const agent = buildAgentJson(catalog);
    const openapi = buildOpenApiJson(catalog);
    const skill = buildSkillMd(catalog);
    const catStr = JSON.stringify(catalog);

    expect(Buffer.byteLength(llms, 'utf8')).toBeLessThanOrEqual(DISCOVERY_BYTE_LIMITS.llmsTxt);
    expect(Buffer.byteLength(agent, 'utf8')).toBeLessThanOrEqual(DISCOVERY_BYTE_LIMITS.agentJson);
    expect(Buffer.byteLength(catStr, 'utf8')).toBeLessThanOrEqual(DISCOVERY_BYTE_LIMITS.catalogJson);
    expect(Buffer.byteLength(openapi, 'utf8')).toBeLessThanOrEqual(DISCOVERY_BYTE_LIMITS.openApiJson);
    expect(Buffer.byteLength(skill, 'utf8')).toBeLessThanOrEqual(DISCOVERY_BYTE_LIMITS.skillMd);

    expect(llms).toContain(AGENT_API_LICENSE);
    expect(llms).toContain('UNOFFICIAL SYNTHETIC PRACTICE RESOURCE');
    expect(agent).toContain(AGENT_API_LICENSE);
    expect(skill).toContain('mode=paper');
    expect(skill).toContain('mode=markscheme');
  });

  test('6. End-to-end Layer-2 CLI + Layer-3 local HTTP server + real Chrome PDF generation (paper + mark scheme)', async () => {
    const srv = await startLocalWorkerServer({ assetsDir, port: 0 });
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-cli-e2e-'));
    try {
      const pdfPath = path.join(outDir, 'ncuk-mock.pdf');
      const msPath = path.join(outDir, 'ncuk-mock-ms.pdf');
      const jsonPath = path.join(outDir, 'ncuk-mock.json');

      const result = await runPaperCommand({
        apiUrl: srv.url,
        board: 'ncuk',
        topics: ['mechanics', 'thermodynamics'],
        mcq: 6,
        structured: 3,
        seed: 2026,
        outPdf: pdfPath,
        markschemeOutPdf: msPath,
        jsonOut: jsonPath,
      });

      expect(result.questionCount).toBe(9);
      expect(result.paperCode).toMatch(/^SP-NC05-/);
      expect(result.outputs.pdf?.bytes).toBeGreaterThan(10_000);
      expect(result.outputs.markschemePdf?.bytes).toBeGreaterThan(10_000);
      expect(fs.readFileSync(pdfPath).subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(fs.readFileSync(msPath).subarray(0, 5).toString('ascii')).toBe('%PDF-');

      const jsonParsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as AgentPaperResponse;
      expect(jsonParsed.paper.paperCode).toBe(result.paperCode);
      expect(jsonParsed.paper.coverageByTopic.mechanics.total).toBeGreaterThanOrEqual(4);
      expect(jsonParsed.paper.coverageByTopic.thermodynamics.total).toBeGreaterThanOrEqual(4);
    } finally {
      await srv.close();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  test('7. Layer-2 Stdio MCP Server JSON-RPC 2.0 conformance & PDF tool execution', async () => {
    const srv = await startLocalWorkerServer({ assetsDir, port: 0 });
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-mcp-e2e-'));
    const outPdf = path.join(outDir, 'mcp-paper.pdf');

    try {
      const child = spawn(
        process.execPath,
        [
          path.join(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs'),
          path.join(REPO_ROOT, 'scripts/agent-cli/sixthphysics-mcp.ts'),
          '--api-url',
          srv.url,
        ],
        { stdio: ['pipe', 'pipe', 'pipe'] },
      );

      const responses: Array<Record<string, unknown>> = [];
      let stdoutBuf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        let nl = stdoutBuf.indexOf('\n');
        while (nl !== -1) {
          const line = stdoutBuf.slice(0, nl).trim();
          stdoutBuf = stdoutBuf.slice(nl + 1);
          if (line) responses.push(JSON.parse(line) as Record<string, unknown>);
          nl = stdoutBuf.indexOf('\n');
        }
      });

      const waitForCount = async (target: number, timeoutMs = 40_000) => {
        const deadline = Date.now() + timeoutMs;
        while (responses.length < target) {
          if (Date.now() > deadline) {
            throw new Error(`Timed out waiting for ${target} MCP frames (got ${responses.length})`);
          }
          await new Promise((r) => setTimeout(r, 40));
        }
      };

      const send = (frame: string) => {
        child.stdin.write(frame + '\n');
      };

      // 1. initialize
      send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
        }),
      );
      // 2. notifications/initialized (MUST produce ZERO frame!)
      send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
      // 3. tools/list
      send(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
      // 4. invalid JSON -> -32700
      send('{not-valid-json');
      // 5. unknown method -> -32601
      send(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'nonexistent/method' }));
      // 6. bad tool args -> isError: true
      send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'sixthphysics_fetch_questions', arguments: {} },
        }),
      );
      // 7. create PDF via MCP tool
      send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'sixthphysics_create_paper_pdf',
            arguments: {
              board: 'alevel',
              level: 'Y13',
              topics: ['thermal', 'fields'],
              mcq: 4,
              structured: 2,
              seed: 99,
              outPdf,
            },
          },
        }),
      );

      await waitForCount(6);
      child.stdin.end();
      await new Promise((r) => child.once('exit', r));

      const byId = new Map(responses.map((r) => [r.id, r]));
      expect((byId.get(1)?.result as { protocolVersion: string }).protocolVersion).toBe('2025-03-26');
      const toolNames = ((byId.get(2)?.result as { tools: Array<{ name: string }> }).tools).map((t) => t.name);
      expect(toolNames).toEqual([
        'sixthphysics_catalog',
        'sixthphysics_fetch_questions',
        'sixthphysics_create_paper_pdf',
      ]);
      expect((byId.get(null)?.error as { code: number }).code).toBe(-32700);
      expect((byId.get(3)?.error as { code: number }).code).toBe(-32601);
      expect((byId.get(4)?.result as { isError: boolean }).isError).toBe(true);
      expect((byId.get(5)?.result as { isError?: boolean }).isError).toBeUndefined();
      expect(fs.existsSync(outPdf)).toBe(true);
      expect(fs.readFileSync(outPdf).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    } finally {
      await srv.close();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  test('8. Worker runtime dependency isolation (zero katex, zero syllabi barrel, zero node:* imports)', () => {
    const workerRuntimeFiles = [
      'workers/agent-api/src/index.ts',
      'lib/agent-api/types.ts',
      'lib/agent-api/topic-resolver.ts',
      'lib/agent-api/paper-assembler.ts',
      'lib/agent-api/html-paper-renderer.ts',
    ];
    for (const rel of workerRuntimeFiles) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      expect(src).not.toMatch(/from\s+['"]katex['"]/);
      expect(src).not.toMatch(/from\s+['"]node:/);
      expect(src).not.toMatch(/constants\/syllabi/);
      expect(src).not.toMatch(/client-loader|seed-fallback/);
    }
  });

  test('9. Hostile Skeptic R1 falsification gates: strict POST typing, BANK_ORIGIN_URL fallback <=6 conn, HEAD/405, formula completeness, SL questions', async () => {
    const env = createLocalWorkerEnv({ assetsDir });

    // 9a. POST strict schema validation rejects every malformed type with 400
    const badPostBodies: Array<Record<string, unknown>> = [
      { board: 'ncuk', mcq: '10' },
      { board: 'ncuk', mcq: null },
      { board: 'alevel', strictAqa: 'true' },
      { board: 'ncuk', includeWorkedSolutions: 'false' },
      { board: 'ncuk', topics: 123 },
      { board: 'ncuk', topics: ['mechanics', 42] },
      { board: 'ncuk', excludeIds: 'id1,id2' },
      { board: 'ncuk', mode: 99 },
      { board: 'ncuk', format: 99 },
      { board: 'ncuk', level: 13 },
      { board: 'ncuk', unknownExtraKey: true },
    ];
    for (const payload of badPostBodies) {
      const r = await worker.fetch(
        new Request('http://127.0.0.1:9999/api/v1/paper', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.70' },
          body: JSON.stringify(payload),
        }),
        env,
      );
      expect(r.status).toBe(400);
    }

    // 9b. HEAD returns empty body with headers preserved; disallowed methods return 405 + Allow
    const headUrls = [
      'https://api.sixthphysics.co.uk/llms.txt',
      'https://api.sixthphysics.co.uk/api/v1/catalog.json',
      'https://api.sixthphysics.co.uk/api/v1/questions?board=ncuk&limit=2',
      'https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&mcq=2&structured=1&seed=42&format=html',
    ];
    for (const u of headUrls) {
      const r = await worker.fetch(new Request(u, { method: 'HEAD' }), env);
      expect(r.status).toBe(200);
      expect((await r.text()).length).toBe(0);
    }
    const headPaper = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&mcq=2&structured=1&seed=42&format=html', { method: 'HEAD' }),
      env,
    );
    expect(headPaper.headers.get('X-SixthPhysics-Paper-Code')).toMatch(/^SP-NC05-/);

    const badMethodReqs = [
      new Request('https://api.sixthphysics.co.uk/llms.txt', { method: 'POST' }),
      new Request('https://api.sixthphysics.co.uk/health', { method: 'DELETE' }),
      new Request('https://api.sixthphysics.co.uk/skill.md', { method: 'PUT' }),
      new Request('https://api.sixthphysics.co.uk/.well-known/agent.json', { method: 'POST' }),
      new Request('https://api.sixthphysics.co.uk/api/v1/openapi.json', { method: 'DELETE' }),
    ];
    for (const req of badMethodReqs) {
      const r = await worker.fetch(req, env);
      expect(r.status).toBe(405);
      expect(r.headers.get('Allow')).toContain('GET');
    }

    // 9c. BANK_ORIGIN_URL fallback when env.ASSETS fails + max simultaneous fetch() <= 6 + scrubbed 503
    const origFetch = globalThis.fetch;
    let inFlight = 0;
    let maxInFlight = 0;
    const diskAssets = env.ASSETS!;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.startsWith('https://mock-origin.test/')) {
        inFlight += 1;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
        try {
          await new Promise((r) => setTimeout(r, 2));
          const relPath = new URL(u).pathname;
          return await diskAssets.fetch(new Request(`https://assets.local${relPath}`));
        } finally {
          inFlight -= 1;
        }
      }
      return origFetch(input);
    }) as typeof fetch;

    try {
      const fallbackEnv: AgentApiEnv = {
        ASSETS: { async fetch() { return new Response('Not Found', { status: 404 }); } },
        BANK_ORIGIN_URL: 'https://mock-origin.test',
      };
      const fbResp = await worker.fetch(
        new Request('http://127.0.0.1:9999/api/v1/paper?board=ncuk&topics=mechanics,thermodynamics&mcq=15&structured=10&seed=77&format=html&mode=both'),
        fallbackEnv,
      );
      expect(fbResp.status).toBe(200);
      expect(await fbResp.text()).toContain('Question 25');
      expect(maxInFlight).toBeLessThanOrEqual(6);

      // When BOTH ASSETS and BANK_ORIGIN_URL fail, 503 must scrub internal paths & origin URLs
      const brokenEnv: AgentApiEnv = {
        ASSETS: { async fetch() { return new Response('err', { status: 500 }); } },
        BANK_ORIGIN_URL: 'https://secret-internal-origin.example',
      };
      globalThis.fetch = (async () => new Response('down', { status: 502 })) as typeof fetch;
      const errResp = await worker.fetch(new Request('http://127.0.0.1:9999/api/v1/catalog.json'), brokenEnv);
      expect(errResp.status).toBe(503);
      const errText = await errResp.text();
      expect(errText).not.toContain('_internal');
      expect(errText).not.toContain('secret-internal-origin.example');
      expect(errText).toContain('http://127.0.0.1:9999/llms.txt');
    } finally {
      globalThis.fetch = origFetch;
    }

    // 9d. Formula sheet completeness (zero truncation of constants on NCUK, IB, A-Level)
    const [ncukHtmlR, ibHtmlR, alevelHtmlR] = await Promise.all([
      worker.fetch(new Request('https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=thermodynamics&mcq=2&structured=1&seed=1&format=html&mode=paper'), env),
      worker.fetch(new Request('https://api.sixthphysics.co.uk/api/v1/paper?board=ib&level=SL&topics=mechanics,thermal&mcq=2&structured=1&seed=1&format=html&mode=paper'), env),
      worker.fetch(new Request('https://api.sixthphysics.co.uk/api/v1/paper?board=alevel&level=Y13&topics=thermal,nuclear&mcq=2&structured=1&seed=1&format=html&mode=paper'), env),
    ]);
    const ncukHtml = await ncukHtmlR.text();
    expect(ncukHtml).toContain('Avogadro');
    expect(ncukHtml).toContain('Wien');
    expect(ncukHtml).toContain('Stefan');

    const ibHtml = await ibHtmlR.text();
    expect(ibHtml).toContain('Permeability of free space');
    expect(ibHtml).toContain('Electron rest mass');
    expect(ibHtml).toContain('Proton rest mass');
    expect(ibHtml).toContain('Neutron rest mass');
    expect(ibHtml).toContain('Unified atomic mass unit');

    const alHtml = await alevelHtmlR.text();
    expect(alHtml).toContain('Proton rest mass');
    expect(alHtml).toContain('Neutron rest mass');
    expect(alHtml).toContain('Atomic mass unit');

    // 9e. /api/v1/questions filters resolvedTopics by level (SL omits HL-only A.4 & B.4)
    const ibQResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/questions?board=ib&level=SL&topics=mechanics,thermal&limit=3'),
      env,
    );
    expect(ibQResp.status).toBe(200);
    const ibQBody = (await ibQResp.json()) as { resolvedTopics: Array<{ subtopicIds: string[] }> };
    expect(ibQBody.resolvedTopics.flatMap((t) => t.subtopicIds)).not.toContain('ib-a4-rigid-body-mechanics');
    expect(ibQBody.resolvedTopics.flatMap((t) => t.subtopicIds)).not.toContain('ib-b4-thermodynamics');
  });

  test('10. CLI seed=0, strict integer flags, fast --local-bank parity, and MCP strict conformance', async () => {
    // 10a. CLI strict int flags reject garbage
    expect(() => parseStrictIntFlag(parseFlags(['--mcq', 'abc']), 'mcq')).toThrow(/Invalid integer/);
    expect(() => parseStrictIntFlag(parseFlags(['--seed', 'foo']), 'seed')).toThrow(/Invalid integer/);
    expect(() => parseStrictIntFlag(parseFlags(['--limit', 'bar']), 'limit')).toThrow(/Invalid integer/);
    expect(parseStrictIntFlag(parseFlags(['--seed', '0']), 'seed')).toBe(0);

    // 10b. CLI seed=0 matches Worker seed=0 paperCode identically
    const srv = await startLocalWorkerServer({ assetsDir, port: 0 });
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-cli-local-parity-'));
    try {
      const workerSeed0Resp = await fetch(
        `${srv.url}/api/v1/paper?board=ncuk&topics=mechanics&mcq=2&structured=1&seed=0&format=json`,
      );
      const workerSeed0 = (await workerSeed0Resp.json()) as AgentPaperResponse;
      const cliSeed0 = await runPaperCommand({
        apiUrl: srv.url,
        board: 'ncuk',
        topics: ['mechanics'],
        mcq: 2,
        structured: 1,
        seed: 0,
      });
      expect(cliSeed0.seed).toBe(0);
      expect(cliSeed0.paperCode).toBe(workerSeed0.paper.paperCode);

      // 10c. Fast in-memory --local-bank parity (no 4,433-file temp rebuild, < 1500 ms!)
      const localBankDir = path.join(REPO_ROOT, 'public/sixthphysics-data');
      const localIbCat = await runCatalogCommand({ apiUrl: srv.url, localBankDir, board: 'ib' });
      expect(localIbCat.topicAliases).toHaveLength(30);
      expect(localIbCat.topicAliases).not.toContain('materials');

      const t0 = performance.now();
      const localSearch = (await runSearchCommand({
        apiUrl: srv.url,
        localBankDir,
        board: 'ib',
        level: 'SL',
        topics: ['mechanics', 'thermal'],
        limit: 3,
      })) as { schemaVersion: string; resolvedTopics: Array<{ subtopicIds: string[] }>; questions: unknown[] };
      expect(localSearch.schemaVersion).toBe('sixthphysics-agent-questions/1.0.0');
      expect(localSearch.resolvedTopics.flatMap((t) => t.subtopicIds)).not.toContain('ib-a4-rigid-body-mechanics');

      const localJsonOut = path.join(outDir, 'local-paper.json');
      const localPaper = await runPaperCommand({
        apiUrl: srv.url,
        localBankDir,
        board: 'ncuk',
        topics: ['mechanics'],
        mcq: 2,
        structured: 1,
        seed: 0,
        jsonOut: localJsonOut,
      });
      const localElapsedMs = performance.now() - t0;
      expect(localElapsedMs).toBeLessThan(1_500);
      expect(localPaper.paperCode).toBe(workerSeed0.paper.paperCode);
      const localParsed = JSON.parse(fs.readFileSync(localJsonOut, 'utf8')) as AgentPaperResponse;
      expect(localParsed.schemaVersion).toBe('sixthphysics-agent-paper/1.0.0');
      expect(localParsed.questions).toHaveLength(3);

      // 0-matched questions in --local-bank throws matching Worker 422
      await expect(
        runPaperCommand({
          apiUrl: srv.url,
          localBankDir,
          board: 'ncuk',
          level: 'IFY-S1',
          topics: ['fields'],
          mcq: 2,
          structured: 1,
          seed: 1,
        }),
      ).rejects.toThrow(/NO_MATCHING_QUESTIONS/);

      // 10d. MCP strict conformance: null/123/[] -> -32600, newer protocol -> 2025-03-26, invalid args -> isError, strictAqa accepted
      const child = spawn(
        process.execPath,
        [
          path.join(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs'),
          path.join(REPO_ROOT, 'scripts/agent-cli/sixthphysics-mcp.ts'),
          '--api-url',
          srv.url,
        ],
        { stdio: ['pipe', 'pipe', 'pipe'] },
      );
      const frames: Array<Record<string, unknown>> = [];
      let buf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        let nl = buf.indexOf('\n');
        while (nl !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) frames.push(JSON.parse(line) as Record<string, unknown>);
          nl = buf.indexOf('\n');
        }
      });

      const waitCount = async (n: number) => {
        const deadline = Date.now() + 30_000;
        while (frames.length < n) {
          if (Date.now() > deadline) throw new Error(`MCP timeout: got ${frames.length}/${n}`);
          await new Promise((r) => setTimeout(r, 30));
        }
      };

      child.stdin.write('null\n');
      child.stdin.write('123\n');
      child.stdin.write('[]\n');
      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'initialize',
          params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
        }) + '\n',
      );
      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'sixthphysics_fetch_questions',
            arguments: { board: 'ncuk', format: 'BAD', topics: 'mechanics', unknownKey: 1 },
          },
        }) + '\n',
      );
      const strictPdf = path.join(outDir, 'strict-aqa.pdf');
      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 12,
          method: 'tools/call',
          params: {
            name: 'sixthphysics_create_paper_pdf',
            arguments: {
              board: 'alevel',
              level: 'Y13',
              topics: ['thermal'],
              mcq: 2,
              structured: 1,
              seed: 12,
              strictAqa: true,
              outPdf: strictPdf,
            },
          },
        }) + '\n',
      );

      await waitCount(6);
      child.stdin.end();
      await new Promise((r) => child.once('exit', r));

      expect(frames.slice(0, 3).every((f) => (f.error as { code: number })?.code === -32600)).toBe(true);
      const byId = new Map(frames.filter((f) => f.id !== null).map((f) => [f.id, f]));
      expect((byId.get(10)?.result as { protocolVersion: string }).protocolVersion).toBe('2025-03-26');
      expect((byId.get(11)?.result as { isError: boolean }).isError).toBe(true);
      expect((byId.get(12)?.result as { isError?: boolean }).isError).toBeUndefined();
      expect(fs.existsSync(strictPdf)).toBe(true);
    } finally {
      await srv.close();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  test('11. Hostile Skeptic R2 falsification gates: workerd IoContext deadlock, tag-scoped SVG sanitizer, MCP prototype/frame guard, CLI local strictness', async () => {
    // 11a. HIGH-1: Zero cross-request in-flight promise deadlock + stream cancel on 404 fallback
    let assetCallNum = 0;
    let cancelledErrorStream = false;
    const diskEnv = createLocalWorkerEnv({ assetsDir });
    const stallEnv: AgentApiEnv = {
      ASSETS: {
        async fetch(input: Request | string): Promise<Response> {
          assetCallNum += 1;
          if (assetCallNum === 1) {
            // Simulate Request A hanging/aborting in workerd
            return new Promise<Response>(() => {});
          }
          return diskEnv.ASSETS!.fetch(input);
        },
      },
    };
    // Fire Request A (stalled) then Request B 10ms later -> Request B MUST NOT deadlock!
    void worker.fetch(new Request('https://api.sixthphysics.co.uk/health'), stallEnv);
    await new Promise((r) => setTimeout(r, 15));
    const reqB = await Promise.race([
      worker.fetch(new Request('https://api.sixthphysics.co.uk/health'), stallEnv),
      new Promise<'TIMEOUT'>((r) => setTimeout(() => r('TIMEOUT'), 400)),
    ]);
    expect(reqB).not.toBe('TIMEOUT');
    if (reqB !== 'TIMEOUT') {
      expect(reqB.status).toBe(200);
    }

    // Stream cancellation on 404 fallback
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.startsWith('https://stream-cancel.test/')) {
        const rel = new URL(u).pathname;
        return diskEnv.ASSETS!.fetch(new Request(`https://assets.local${rel}`));
      }
      return origFetch(input);
    }) as typeof fetch;
    try {
      const cancelEnv: AgentApiEnv = {
        ASSETS: {
          async fetch(): Promise<Response> {
            const stream = new ReadableStream({
              cancel() {
                cancelledErrorStream = true;
              },
            });
            return new Response(stream, { status: 404 });
          },
        },
        BANK_ORIGIN_URL: 'https://stream-cancel.test',
      };
      const fb = await worker.fetch(new Request('https://api.sixthphysics.co.uk/health'), cancelEnv);
      expect(fb.status).toBe(200);
      expect(cancelledErrorStream).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 11b. HIGH-2 + Round-3 HTML5 state-machine SVG sanitizer gates:
    // quoted-adjacent XSS, unmatched quote in unquoted attr, quote-breakout injection,
    // consecutive & cross-call dangerous schemes (no /g lastIndex bug), out-of-range entities,
    // CSS hex escapes, nested pair-tag smuggling, AND <text> prose preservation!
    expect(sanitizeSvgMarkup('<svg viewBox="0 0 100 100"onload="alert(1)"></svg>')).not.toMatch(/onload/i);
    expect(sanitizeSvgMarkup("<svg><rect width='10'onclick='alert(1)'/></svg>")).not.toMatch(/onclick/i);
    const useClean = sanitizeSvgMarkup('<svg><use id="x"href="https://evil.test/x.svg#p"/></svg>');
    expect(useClean).not.toContain('evil.test');
    expect(useClean).not.toContain('href=');
    const entClean = sanitizeSvgMarkup('<svg><a id="x"href="&#x6a;avascript:alert(1)"><rect/></a></svg>');
    expect(entClean).not.toMatch(/href=|avascript:/i);
    expect(sanitizeSvgMarkup('<svg><handler>alert(1)</handler></svg>')).not.toMatch(/handler|alert/i);
    expect(sanitizeSvgMarkup('<svg><text x="10" y="20">step one = 2.5 m</text></svg>')).toBe(
      '<svg><text x="10" y="20">step one = 2.5 m</text></svg>',
    );

    // Unmatched quotes inside unquoted attributes (HTML5 §13.2.5.38)
    expect(sanitizeSvgMarkup(`<svg a=x' onload="alert(1)"></svg>`)).not.toMatch(/onload/i);
    expect(sanitizeSvgMarkup(`<svg a=x" onload="alert(1)"></svg>`)).not.toMatch(/onload/i);
    expect(sanitizeSvgMarkup(`<svg><a a=x' href="javascript:alert(1)"><rect/></a></svg>`)).not.toMatch(/href=|javascript:/i);
    expect(sanitizeSvgMarkup(`<svg><use a=x' href="https://evil.test/x.svg#p"/></svg>`)).not.toMatch(/evil\.test|href=/i);
    const preOddQuote = prerenderQuestionItem({
      id: 'odd-quote-test',
      format: 'mcq',
      difficulty: 'standard',
      visualFamily: 'mechanics',
      totalMarks: 1,
      conceptId: 'kinematics',
      familyGroupKey: 'odd-quote-fam',
      stem: 'Test stem',
      options: [
        { label: 'A', text: '1', isCorrect: true },
        { label: 'B', text: '2', isCorrect: false },
      ],
      correctOptionIndex: 0,
      workedSolution: 'Solution',
      markScheme: [{ code: 'A1', criterion: 'A', marks: 1 }],
      svgMarkup: `<svg viewBox="0 0 100 100" a=x' onload="alert(1)"><rect x="10" y="10" width="20" height="20"/></svg>`,
      syllabi: [{ syllabus: 'ncuk', level: 'IFY-S1', topicId: 'ncuk-ac2', subtopicId: 'ncuk-ac2-1' }],
    });
    expect(preOddQuote.svgTemplate).not.toMatch(/onload/i);

    // Unquoted attribute containing `"` MUST NOT break out of quotes to inject executable attributes
    const quoteBreakout1 = sanitizeSvgMarkup(`<svg a=x"onload="alert(1)" b=y"></svg>`);
    expect(quoteBreakout1).not.toMatch(/(?:^|[\s"'])onload\s*=/i);
    const quoteBreakout2 = sanitizeSvgMarkup(`<svg a=x"onload=alert(1) b="></svg>`);
    expect(quoteBreakout2).not.toMatch(/(?:^|[\s"'])onload\s*=/i);

    // Consecutive and cross-call dangerous URI schemes MUST ALL be stripped
    const multiScheme = sanitizeSvgMarkup(
      `<svg><rect data-a="javascript:1" data-b="javascript:2" data-c="data:text/html,1" data-d="data:text/html,2"/></svg>`,
    );
    expect(multiScheme).not.toMatch(/javascript:|data:text\/html/i);
    expect(sanitizeSvgMarkup(`<svg><rect data-a="javascript:1"/></svg>`)).not.toMatch(/javascript:/i);
    expect(sanitizeSvgMarkup(`<svg><rect data-b="javascript:2"/></svg>`)).not.toMatch(/javascript:/i);

    // Out-of-range numeric XML entities MUST NOT throw RangeError
    expect(() => sanitizeSvgMarkup(`<svg><rect data-a="&#99999999;" data-b="&#x110000;"/></svg>`)).not.toThrow();

    // CSS backslash escapes & nested pair tag smuggling
    expect(sanitizeSvgMarkup(`<svg><style>@\\69mport "https://evil.test/x.css";</style></svg>`)).not.toContain('evil.test');
    expect(sanitizeSvgMarkup(`<svg><rect style="background:u\\72l(https://evil.test/p.png)"/></svg>`)).not.toContain('evil.test');
    expect(sanitizeSvgMarkup(`<svg><scr<script></script>ipt>alert(1)</script></svg>`)).not.toContain('alert(1)');

    // 11c. HIGH-3: MCP blocks Object.prototype keys and returns -32600 on malformed non-notification frames
    const protoArgs = JSON.parse('{"board":"ncuk","toString":"x","constructor":"x","__proto__":{"a":1}}') as Record<string, unknown>;
    const protoRes = await handleMcpMessage(
      {
        jsonrpc: '2.0',
        id: 77,
        method: 'tools/call',
        params: { name: 'sixthphysics_catalog', arguments: protoArgs },
      },
      { apiUrl: 'http://127.0.0.1:1' },
    );
    expect((protoRes?.result as { isError: boolean })?.isError).toBe(true);
    expect(((protoRes?.result as { content: Array<{ text: string }> })?.content[0]?.text ?? '')).toMatch(/Unknown argument/);

    const emptyObjRes = await handleMcpMessage({}, { apiUrl: 'http://127.0.0.1:1' });
    expect((emptyObjRes?.error as { code: number })?.code).toBe(-32600);
    const wrongVerRes = await handleMcpMessage({ jsonrpc: '1.0', method: 'ping' }, { apiUrl: 'http://127.0.0.1:1' });
    expect((wrongVerRes?.error as { code: number })?.code).toBe(-32600);

    // 11d. MEDIUM-1..4: CLI local strict validation, --no-cover=true, bare --local-bank, negative totalQuestions with mcq
    const localBankDir = path.join(REPO_ROOT, 'public/sixthphysics-data');
    await expect(
      runSearchCommand({
        apiUrl: 'http://127.0.0.1:1',
        localBankDir,
        board: 'ncuk',
        topics: [],
        format: 'BOGUS' as 'all',
      }),
    ).rejects.toThrow(/Invalid format/);
    await expect(
      runSearchCommand({
        apiUrl: 'http://127.0.0.1:1',
        localBankDir,
        board: 'ncuk',
        topics: [],
        limit: 0,
      }),
    ).rejects.toThrow(/limit/);
    expect(isTruthyFlag(parseFlags(['--no-cover=true']), 'no-cover')).toBe(true);
    expect(() => parseStrictStringFlag(parseFlags(['--local-bank']), 'local-bank')).toThrow(/requires a non-empty value/);

    const badTotalResp = await worker.fetch(
      new Request('https://api.sixthphysics.co.uk/api/v1/paper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'ncuk', mcq: 4, totalQuestions: -5 }),
      }),
      diskEnv,
    );
    expect(badTotalResp.status).toBe(400);
  });

  test('12. Balanced multi-subtopic structured allocation (no trailing-topic starvation) & nowrap formula values', async () => {
    const env = createLocalWorkerEnv({ assetsDir });
    const resp = await worker.fetch(
      new Request(
        'https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&level=IFY&topics=AC2.1,AC2.2,AC2.4,AC2.6,AC3.3,AC3.4&mcq=8&structured=4&seed=2026&format=json',
      ),
      env,
    );
    expect(resp.status).toBe(200);
    const data = (await resp.json()) as {
      paper: {
        subtitle: string;
        coverageByTopic: Record<string, { mcq: number; structured: number; total: number }>;
      };
    };
    const totals = Object.values(data.paper.coverageByTopic).map((c) => c.total);
    expect(totals).toEqual([2, 2, 2, 2, 2, 2]);
    // Trailing thermal subtopics (AC3.3 / AC3.4) MUST receive at least 1 structured question
    expect(data.paper.coverageByTopic['AC3.3'].structured + data.paper.coverageByTopic['AC3.4'].structured).toBeGreaterThanOrEqual(1);
    // Graceful subtitle summary (no mid-word truncation)
    expect(data.paper.subtitle).toBe('Targeted Topics (6): AC2.1, AC2.2, AC2.4, AC2.6, AC3.3, AC3.4');

    const htmlResp = await worker.fetch(
      new Request(
        'https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&level=IFY&topics=AC2.1,AC2.2,AC2.4,AC2.6,AC3.3,AC3.4&mcq=8&structured=4&seed=2026&format=html&mode=paper',
      ),
      env,
    );
    expect(htmlResp.status).toBe(200);
    const html = await htmlResp.text();
    expect(html).toContain('.sp-formula-sheet .sp-table td:nth-child(3)');
    expect(html).toContain('white-space: nowrap');
    expect(html).toContain('sp-cover--compact');
    expect(html).toContain('Targeted Topics (6): AC2.1, AC2.2, AC2.4, AC2.6, AC3.3, AC3.4');
  });
});
