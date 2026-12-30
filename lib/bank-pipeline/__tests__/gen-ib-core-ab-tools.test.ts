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
  generateIbCoreAbToolsCandidates,
  IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED,
  IB_CORE_AB_TOOLS_ID_PREFIX,
} from "@/lib/bank-pipeline/generators/ib-core-ab-tools";
import { IB_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi";
import {
  IB_CORE_AB_TOOLS_PLUGINS,
  IB_CORE_AB_TOOLS_SCENARIO_KINDS,
  IB_G_MS2,
} from "@/lib/visuals/ib-core-ab-tools";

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

describe("IB Physics 2025 P0 Core Themes A, B & Tools 1-3 (ib-core-ab-tools) plugins and generator", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateIbCoreAbToolsCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-ib-core-ab-tools-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("validates, solves, and renders all 6 IB P0 DomainKindPlugins across all probeSpecs with crisp XML and zero raw _/^ or e+/-", () => {
    expect(IB_G_MS2).toBe(9.8);
    expect(IB_CORE_AB_TOOLS_PLUGINS).toHaveLength(6);
    expect(IB_CORE_AB_TOOLS_PLUGINS.map((p) => p.kind)).toEqual([
      ...IB_CORE_AB_TOOLS_SCENARIO_KINDS,
    ]);

    let totalProbes = 0;
    for (const plugin of IB_CORE_AB_TOOLS_PLUGINS) {
      expect(plugin.probeSpecs.length).toBeGreaterThanOrEqual(2);
      totalProbes += plugin.probeSpecs.length;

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

    expect(totalProbes).toBeGreaterThanOrEqual(18);
  });

  it("passes 100% of all 72 candidates through verifyCandidateWithGate, ingestCandidatesIntoShard, distillation traces, and zero SVG leaks", () => {
    expect(candidates).toHaveLength(72);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    const perKindCounts = new Map<string, number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${IB_CORE_AB_TOOLS_ID_PREFIX}-`)).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(
        IB_CORE_AB_TOOLS_DEFAULT_BASE_SEED,
      );
      expect(cand.seed).toBeLessThan(82_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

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

    expect(svgCount).toBe(72);
    expect(perKindCounts.size).toBe(6);
    for (const kind of IB_CORE_AB_TOOLS_SCENARIO_KINDS) {
      expect(perKindCounts.get(kind)).toBe(12);
    }

    const summary = ingestCandidatesIntoShard({
      shardId: "ib-v3-core-ab-tools-test",
      shardsDir: tempDir,
      candidates,
    });
    expect(summary.rejectedCount).toBe(0);
    expect(summary.ingestedCount).toBe(72);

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

    expect(shardLines).toHaveLength(72);

    // Unique familyGroupKey per plugin, max 12 items per family
    const familyCounts = new Map<string, number>();
    for (const rec of shardLines) {
      const traceCheck = validateQwenDistillationTrace(rec.distillationTrace);
      expect(traceCheck).toEqual({ valid: true, issues: [] });
      familyCounts.set(
        rec.bankItem.familyGroupKey,
        (familyCounts.get(rec.bankItem.familyGroupKey) ?? 0) + 1,
      );
    }
    expect(familyCounts.size).toBe(6);
    for (const count of familyCounts.values()) {
      expect(count).toBe(12);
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

  it("enforces strict IB Physics 2025 hygiene, g = 9.8, 0 UK/2016 ghosts, assessment mix, and 0 KaTeX errors across every text field", () => {
    const validTopicIds = new Set(IB_PHYSICS_SYLLABUS.topics.map((t) => t.id));
    const validSubtopicIds = new Set(
      IB_PHYSICS_SYLLABUS.topics.flatMap((t) => t.subtopics.map((s) => s.id)),
    );

    let slCount = 0;
    let hlCount = 0;

    const forbiddenCrossBoardOrGhost = [
      /\b9\.81\b/,
      /\bRequired Practical\b/i,
      /\bAQA\b/,
      /\bNCUK\b/,
      /\bIFY\b/,
      /\bOCR\b/,
      /\bEdexcel\b/i,
      /\bPaper\s+3\b/i,
      /\blevel of response\b/i,
      /\bfundamental\b/i,
      /\bovertone\b/i,
      /\bcapacitor/i,
      /\bcapacitance\b/i,
      /\bHubble\b/i,
      /\bHeisenberg\b/i,
      /\bpolari[sz]ation\b/i,
      /\bMalus\b/i,
      /\bCOP\b/,
      /\bheat pump\b/i,
      /\brelativistic mass\b/i,
    ];

    for (const cand of candidates) {
      const ibTags = cand.syllabi.filter((s) => s.syllabus === "ib");
      expect(ibTags).toHaveLength(1);
      const tag = ibTags[0];
      expect(["SL", "HL"]).toContain(tag.level);
      expect(validTopicIds.has(tag.topicId)).toBe(true);
      expect(tag.subtopicId && validSubtopicIds.has(tag.subtopicId)).toBe(true);
      if (tag.level === "SL") slCount += 1;
      if (tag.level === "HL") hlCount += 1;

      const allFields: string[] = [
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

      for (const field of allFields) {
        if (!field) continue;
        expect(hasUnescapedPercentInMath(field)).toBe(false);
        expect(field).not.toMatch(/\d(?:\.\d+)?e[+-−]\d+/i);
        // Zero scientific-notation degree double superscripts
        expect(field).not.toMatch(/10[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+°/);
        for (const pat of forbiddenCrossBoardOrGhost) {
          expect(field).not.toMatch(pat);
        }

        const html = renderMathHtml(field);
        if (html.includes("katex-error") || html.includes("$")) {
          throw new Error(
            `MathText error on "${cand.id}" field "${field}": ${html}`,
          );
        }
        expect(html).not.toContain("katex-error");
        expect(html).not.toContain("$");
        expect(html).not.toMatch(/\\(?:frac|sqrt|times)\b/);
      }
    }

    expect(slCount).toBe(36);
    expect(hlCount).toBe(36);

    const qualMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "qualitative",
    );
    const quantMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "quantitative",
    );
    const structured = candidates.filter((c) => c.format === "structured");
    const extendedP2 = structured.filter(
      (c) =>
        c.scenarioSpec.kind !== "ib-tools-paper1b-experiment-suite" &&
        c.totalMarks >= 8 &&
        c.totalMarks <= 10,
    );
    const paper1bData = structured.filter(
      (c) =>
        c.scenarioSpec.kind === "ib-tools-paper1b-experiment-suite" &&
        c.totalMarks >= 6 &&
        c.totalMarks <= 10,
    );

    expect(qualMcqs).toHaveLength(24);
    expect(quantMcqs).toHaveLength(24);
    expect(structured).toHaveLength(24);
    expect(extendedP2.length).toBeGreaterThanOrEqual(16);
    expect(paper1bData).toHaveLength(4);
  });
});
