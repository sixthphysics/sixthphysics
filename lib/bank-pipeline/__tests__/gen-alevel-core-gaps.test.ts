import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MathText } from "@/components/sixthphysics/math-text";
import {
  CandidateQuestionInput,
  getDomainAdapter,
  ingestCandidatesIntoShard,
  inspectSvgSanity,
  resetDomainRegistryToDefaults,
  validateQwenDistillationTrace,
  verifyCandidateWithGate,
  verifyZeroSplitContamination,
} from "@/lib/bank-pipeline";
import {
  ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED,
  ALEVEL_CORE_GAPS_ID_PREFIX,
  generateAlevelCoreGapsCandidates,
} from "@/lib/bank-pipeline/generators/alevel-core-gaps";
import { ALEVEL_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi";
import {
  ALEVEL_CORE_GAPS_PLUGINS,
  ALEVEL_CORE_GAPS_SCENARIO_KINDS,
  ALEVEL_G_MS2,
} from "@/lib/visuals/alevel-core-gaps";

function extractSvgTextContents(svgMarkup: string): string[] {
  return (svgMarkup.match(/<text\b[\s\S]*?<\/text>/g) ?? []).map((node) =>
    node
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'"),
  );
}

function renderMathHtml(text: string): string {
  return renderToStaticMarkup(React.createElement(MathText, { text }));
}

function hasUnescapedPercentInMath(text: string): boolean {
  const mathSpans = text.match(/\$[^$]+\$/g) ?? [];
  for (const span of mathSpans) {
    const inner = span.slice(1, -1);
    if (/(?<!\\)%/.test(inner)) {
      return true;
    }
  }
  return false;
}

describe("UK A-Level Core & DfE Statutory Gaps (al-cg-*) plugins and generator", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateAlevelCoreGapsCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-alevel-core-gaps-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("validates, solves, and renders all 12 al-cg-* DomainKindPlugins on every probeSpec with crisp XML and zero raw _/^ in SVG text", () => {
    expect(ALEVEL_G_MS2).toBe(9.81);
    expect(ALEVEL_CORE_GAPS_PLUGINS).toHaveLength(12);
    expect(ALEVEL_CORE_GAPS_PLUGINS.map((p) => p.kind)).toEqual([
      ...ALEVEL_CORE_GAPS_SCENARIO_KINDS,
    ]);

    for (const plugin of ALEVEL_CORE_GAPS_PLUGINS) {
      expect(plugin.kind.startsWith("al-cg-")).toBe(true);
      expect(plugin.probeSpecs.length).toBeGreaterThanOrEqual(2);

      const adapter = getDomainAdapter(plugin.domain);
      expect(adapter.supportedScenarioKinds).toContain(plugin.kind);

      for (const spec of plugin.probeSpecs) {
        const validation = adapter.validateScenario(spec);
        expect(validation).toEqual({ valid: true, issues: [] });

        const solved = adapter.solveScenario(spec);
        expect(Object.keys(solved.quantities).length).toBeGreaterThan(0);
        for (const val of Object.values(solved.quantities)) {
          if (typeof val === "number") {
            expect(Number.isFinite(val)).toBe(true);
          }
        }

        const rendered = adapter.renderSvg?.(spec, { hiddenQuantities: [] });
        expect(rendered).toBeDefined();
        expect(rendered!.svgMarkup).toContain('viewBox="0 0 640 360"');
        expect(rendered!.svgMarkup).toContain('fill="#ffffff"');

        const sanity = inspectSvgSanity(rendered!.svgMarkup);
        expect(sanity.valid).toBe(true);
        expect(sanity.issues).toEqual([]);

        const textNodes = extractSvgTextContents(rendered!.svgMarkup);
        expect(textNodes.length).toBeGreaterThan(0);
        for (const txt of textNodes) {
          expect(txt).not.toMatch(/[_^]/);
          expect(txt).not.toMatch(/\d(?:\.\d+)?e[+-−]\d+/i);
        }
      }

      const badCheck = plugin.validate({ kind: plugin.kind });
      expect(badCheck.valid).toBe(false);
      expect(badCheck.issues.length).toBeGreaterThan(0);
    }
  });

  it("passes 100% of all 144 candidates through verifyCandidateWithGate, ingestCandidatesIntoShard, distillation traces, and zero SVG leaks", () => {
    expect(candidates.length).toBeGreaterThanOrEqual(140);
    expect(candidates.length).toBeLessThanOrEqual(144);
    expect(candidates).toHaveLength(144);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    const perKindCounts = new Map<string, number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${ALEVEL_CORE_GAPS_ID_PREFIX}-`)).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(ALEVEL_CORE_GAPS_DEFAULT_BASE_SEED);
      expect(cand.seed).toBeLessThan(79_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

      expect(cand.templateArchetype.startsWith("al-cg-")).toBe(true);
      expect(cand.questionStyle).toBeDefined();

      // Zero digits in pre-solve questionPlan
      expect(JSON.stringify(cand.questionPlan)).not.toMatch(/\d/);

      const kind = String(cand.scenarioSpec.kind);
      perKindCounts.set(kind, (perKindCounts.get(kind) ?? 0) + 1);

      const result = verifyCandidateWithGate(cand);
      if (!result.evaluation.valid) {
        throw new Error(
          `Gate rejected "${cand.id}": ${JSON.stringify(result.evaluation.issues, null, 2)}`,
        );
      }
      expect(result.evaluation.valid).toBe(true);

      if (result.effectiveSvgMarkup) {
        svgCount += 1;
        const sanity = inspectSvgSanity(result.effectiveSvgMarkup);
        expect(sanity.valid).toBe(true);
        expect(result.effectiveSvgMarkup).toContain('fill="#ffffff"');
        for (const txt of extractSvgTextContents(result.effectiveSvgMarkup)) {
          expect(txt).not.toMatch(/[_^]/);
          expect(txt).not.toMatch(/\d(?:\.\d+)?e[+-−]\d+/i);
        }
      }
    }

    expect(svgCount).toBe(candidates.length);
    expect(perKindCounts.size).toBe(12);
    for (const kind of ALEVEL_CORE_GAPS_SCENARIO_KINDS) {
      expect(perKindCounts.get(kind)).toBe(12);
    }

    const summary = ingestCandidatesIntoShard({
      shardId: "alevel-v3-core-gaps-test",
      shardsDir: tempDir,
      candidates,
    });
    expect(summary.rejectedCount).toBe(0);
    expect(summary.ingestedCount).toBe(candidates.length);

    const shardLines = fs
      .readFileSync(summary.shardFilePath, "utf8")
      .trim()
      .split("\n")
      .map(
        (line) =>
          JSON.parse(line) as {
            bankItem: {
              id: string;
              familyGroupKey: string;
              provenance: {
                conceptId: string;
                templateArchetype: string;
                split: "train" | "val" | "test";
                stemFingerprint: string;
                sourceParentId?: string;
              };
            };
            distillationTrace: Parameters<typeof validateQwenDistillationTrace>[0];
          },
      );

    expect(shardLines).toHaveLength(candidates.length);

    // Every family stays <= 12 so 100% of items remain live in web chunks
    const familyCounts = new Map<string, number>();
    for (const rec of shardLines) {
      const traceCheck = validateQwenDistillationTrace(rec.distillationTrace);
      expect(traceCheck).toEqual({ valid: true, issues: [] });
      familyCounts.set(
        rec.bankItem.familyGroupKey,
        (familyCounts.get(rec.bankItem.familyGroupKey) ?? 0) + 1,
      );
    }
    for (const count of familyCounts.values()) {
      expect(count).toBeLessThanOrEqual(12);
    }

    const splitReport = verifyZeroSplitContamination(
      shardLines.map((r) => ({
        id: r.bankItem.id,
        familyGroupKey: r.bankItem.familyGroupKey,
        split: r.bankItem.provenance.split,
        conceptId: r.bankItem.provenance.conceptId,
        templateArchetype: r.bankItem.provenance.templateArchetype,
        stemFingerprint: r.bankItem.provenance.stemFingerprint,
        sourceParentId: r.bankItem.provenance.sourceParentId,
      })),
    );
    expect(splitReport.valid).toBe(true);
    expect(splitReport.violations).toEqual([]);
  });

  it("enforces strict AQA v1.4/v1.7 hygiene: 0 unescaped % in $...$, 0 raw e+/e-, 0 fundamental/overtone, g = 9.81, valid tags, LoRs, and 0 KaTeX errors or stray $", () => {
    const validTopicIds = new Set(ALEVEL_PHYSICS_SYLLABUS.topics.map((t) => t.id));
    const validSubtopicIds = new Set(
      ALEVEL_PHYSICS_SYLLABUS.topics.flatMap((t) => t.subtopics.map((s) => s.id)),
    );

    let y12Count = 0;
    let y13Count = 0;

    for (const cand of candidates) {
      const alTags = cand.syllabi.filter((s) => s.syllabus === "alevel");
      expect(alTags.length).toBeGreaterThanOrEqual(1);
      for (const tag of alTags) {
        expect(["Y12", "Y13"]).toContain(tag.level);
        expect(validTopicIds.has(tag.topicId)).toBe(true);
        expect(tag.subtopicId && validSubtopicIds.has(tag.subtopicId)).toBe(true);
      }
      if (alTags.some((t) => t.level === "Y12")) y12Count += 1;
      if (alTags.some((t) => t.level === "Y13")) y13Count += 1;

      const fieldsToCheck: string[] = [
        cand.stem,
        cand.workedSolution,
        ...(cand.options?.flatMap((o) => [o.text, o.distractorRationale ?? ""]) ?? []),
        ...(cand.parts?.flatMap((p) => [
          p.prompt,
          p.expectedAnswer,
          ...p.workingSteps,
        ]) ?? []),
        ...cand.markScheme.map((m) => m.criterion),
      ];

      for (const field of fieldsToCheck) {
        if (!field) continue;
        // 0 unescaped % inside $...$
        expect(hasUnescapedPercentInMath(field)).toBe(false);
        // 0 raw JS scientific notation
        expect(field).not.toMatch(/\d(?:\.\d+)?e[+-−]\d+/i);
        // 0 AQA-forbidden stationary wave terms
        expect(field).not.toMatch(/\bfundamental\b/i);
        expect(field).not.toMatch(/\bovertone\b/i);
        // 0 IB g = 9.8 (without 1) or g = 10
        expect(field).not.toMatch(/\bg\s*=\s*9\.8(?!1)\b/);
        expect(field).not.toMatch(/\bg\s*=\s*10\b/);
        // 0 x_0 SHM amplitude notation
        if (cand.scenarioSpec.kind === "al-cg-shm-time-domain-graphs") {
          expect(field).not.toMatch(/\bx[_₀]0?\b/i);
        }
      }

      const renderFields: string[] = [
        cand.stem,
        cand.workedSolution,
        ...(cand.options?.map((o) => o.text) ?? []),
        ...(cand.parts?.flatMap((p) => [p.prompt, p.expectedAnswer]) ?? []),
        ...cand.markScheme.map((m) => m.criterion),
      ];
      for (const field of renderFields) {
        const html = renderMathHtml(field);
        expect(html).not.toContain("katex-error");
        expect(html).not.toContain("$");
        expect(html).not.toMatch(/\\(?:frac|sqrt|times)\b/);
      }
    }

    expect(y12Count).toBeGreaterThanOrEqual(40);
    expect(y13Count).toBeGreaterThanOrEqual(90);

    const pureQualMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "qualitative",
    );
    expect(pureQualMcqs.length).toBeGreaterThanOrEqual(50);

    const sixMarkLors = candidates.filter(
      (c) =>
        c.format === "structured" &&
        c.totalMarks === 6 &&
        c.parts?.length === 1 &&
        c.parts[0].marks === 6 &&
        c.parts[0].targetMode === "qualitative" &&
        Boolean(c.parts[0].targetQuantityKey),
    );
    expect(sixMarkLors.length).toBeGreaterThanOrEqual(6);
    expect(new Set(sixMarkLors.map((c) => c.templateArchetype)).size).toBeGreaterThanOrEqual(6);
  });
});
