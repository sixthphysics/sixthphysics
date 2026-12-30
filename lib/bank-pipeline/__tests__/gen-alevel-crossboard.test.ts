import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MathText } from "@/components/sixthphysics/math-text";
import {
  buildFamilyGroupKey,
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
  ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED,
  ALEVEL_CROSSBOARD_ID_PREFIX,
  generateAlevelCrossboardCandidates,
} from "@/lib/bank-pipeline/generators/alevel-crossboard";
import { ALEVEL_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi";
import {
  ALEVEL_CROSSBOARD_PLUGINS,
  ALEVEL_CROSSBOARD_SCENARIO_KINDS,
  ALEVEL_G_MS2,
} from "@/lib/visuals/alevel-crossboard";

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

function hasUnescapedPercentInInlineMath(text: string): boolean {
  const mathSpans = text.match(/\$[^$\n]+\$/g) ?? [];
  for (const span of mathSpans) {
    const inner = span.slice(1, -1);
    if (/(?<!\\)%/.test(inner)) {
      return true;
    }
  }
  return false;
}

function hasStrayDollar(text: string): boolean {
  const stripped = text.replace(/\\\$/g, "").replace(/\$\$[\s\S]*?\$\$/g, "").replace(/\$[^$\n]+\$/g, "");
  return stripped.includes("$");
}

function hasRawJsSciNotation(text: string): boolean {
  return /\b\d+(?:\.\d+)?[eE][+-]\d+\b/.test(text);
}

describe("Track 3 OCR-A (H556) & Edexcel (9PH0) Cross-Board Flagship plugins and generator", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateAlevelCrossboardCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-alevel-crossboard-"));
  });

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("validates, solves, and renders all 8 al-xb-* DomainKindPlugins across every probeSpec with clean XML and zero raw _/^ in SVG text", () => {
    expect(ALEVEL_G_MS2).toBe(9.81);
    expect(ALEVEL_CROSSBOARD_PLUGINS).toHaveLength(8);
    expect(ALEVEL_CROSSBOARD_PLUGINS.map((p) => p.kind)).toEqual([
      ...ALEVEL_CROSSBOARD_SCENARIO_KINDS,
    ]);

    for (const plugin of ALEVEL_CROSSBOARD_PLUGINS) {
      expect(plugin.kind.startsWith("al-xb-")).toBe(true);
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
          expect(hasRawJsSciNotation(txt)).toBe(false);
        }
      }

      // Reject incomplete/invalid spec
      const badCheck = plugin.validate({ kind: plugin.kind });
      expect(badCheck.valid).toBe(false);
      expect(badCheck.issues.length).toBeGreaterThan(0);
    }
  });

  it("verifies all 96/96 candidates (12/plugin) through verifyCandidateWithGate, ingestCandidatesIntoShard, and validateQwenDistillationTrace with zero SVG leaks", () => {
    expect(candidates).toHaveLength(96);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    const perKindCounts = new Map<string, number>();
    const perFamilyCounts = new Map<string, number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${ALEVEL_CROSSBOARD_ID_PREFIX}-`)).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(ALEVEL_CROSSBOARD_DEFAULT_BASE_SEED);
      expect(cand.seed).toBeLessThan(81_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

      const kind = String(cand.scenarioSpec.kind);
      expect(kind.startsWith("al-xb-")).toBe(true);
      expect(cand.templateArchetype.startsWith("al-xb-")).toBe(true);
      perKindCounts.set(kind, (perKindCounts.get(kind) ?? 0) + 1);

      const famKey = buildFamilyGroupKey({
        conceptId: cand.conceptId,
        templateArchetype: cand.templateArchetype,
      });
      perFamilyCounts.set(famKey, (perFamilyCounts.get(famKey) ?? 0) + 1);

      // Zero digits in pre-solve questionPlan
      expect(JSON.stringify(cand.questionPlan)).not.toMatch(/\d/);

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
        expect(result.effectiveSvgMarkup).toContain('viewBox="0 0 640 360"');
        expect(result.effectiveSvgMarkup).toContain('fill="#ffffff"');
        for (const txt of extractSvgTextContents(result.effectiveSvgMarkup)) {
          expect(txt).not.toMatch(/[_^]/);
        }
      }
    }

    expect(svgCount).toBe(96);
    expect(perKindCounts.size).toBe(8);
    for (const kind of ALEVEL_CROSSBOARD_SCENARIO_KINDS) {
      expect(perKindCounts.get(kind)).toBe(12);
    }
    for (const [, count] of perFamilyCounts) {
      expect(count).toBeLessThanOrEqual(12);
    }

    const summary = ingestCandidatesIntoShard({
      shardId: "alevel-v3-crossboard-test",
      shardsDir: tempDir,
      candidates,
    });
    expect(summary.rejectedCount).toBe(0);
    expect(summary.ingestedCount).toBe(96);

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

    expect(shardLines).toHaveLength(96);
    for (const rec of shardLines) {
      const traceCheck = validateQwenDistillationTrace(rec.distillationTrace);
      expect(traceCheck).toEqual({ valid: true, issues: [] });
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

  it("enforces strict typography, KaTeX, syllabus, LoR, gravity, and terminology hygiene across all 96 candidates", () => {
    const validAlevelTopicIds = new Set(
      ALEVEL_PHYSICS_SYLLABUS.topics.map((t) => t.id),
    );
    const validAlevelSubtopicIds = new Set(
      ALEVEL_PHYSICS_SYLLABUS.topics.flatMap((t) => t.subtopics.map((s) => s.id)),
    );

    const expectedSubtopics = [
      "alevel-3-10-medical-physics",
      "alevel-3-4-2-materials-young-modulus",
      "alevel-3-4-1-force-energy-momentum",
      "alevel-3-7-5-magnetic-fields-induction-ac",
      "alevel-3-7-4-capacitance",
      "alevel-3-2-2-quantum-phenomena",
      "alevel-3-7-2-gravitational-fields",
    ];
    const coveredSubtopics = new Set<string>();

    for (const cand of candidates) {
      const alTags = cand.syllabi.filter((s) => s.syllabus === "alevel");
      expect(alTags.length).toBeGreaterThanOrEqual(1);
      for (const tag of alTags) {
        expect(["Y12", "Y13"]).toContain(tag.level);
        expect(validAlevelTopicIds.has(tag.topicId)).toBe(true);
        expect(tag.subtopicId && validAlevelSubtopicIds.has(tag.subtopicId)).toBe(true);
        if (tag.subtopicId) coveredSubtopics.add(tag.subtopicId);
      }

      const fieldsToCheck: string[] = [
        cand.stem,
        cand.workedSolution,
        ...(cand.options?.flatMap((o) =>
          o.distractorRationale ? [o.text, o.distractorRationale] : [o.text],
        ) ?? []),
        ...(cand.parts?.flatMap((p) => [p.prompt, p.expectedAnswer, ...p.workingSteps]) ?? []),
        ...cand.markScheme.map((m) => m.criterion),
      ];

      for (const field of fieldsToCheck) {
        expect(hasUnescapedPercentInInlineMath(field)).toBe(false);
        expect(hasStrayDollar(field)).toBe(false);
        expect(hasRawJsSciNotation(field)).toBe(false);
        expect(field).not.toMatch(/\bg\s*=\s*9\.8(?!1)\b/);
        expect(field).not.toMatch(/\bg\s*=\s*10\b/);
        expect(field).not.toMatch(/\b(?:fundamental|overtone)s?\b/i);

        const html = renderMathHtml(field);
        expect(html).not.toContain("katex-error");
        expect(html).not.toMatch(/\\(?:frac|sqrt)\b/);
      }
    }

    for (const sub of expectedSubtopics) {
      expect(coveredSubtopics.has(sub)).toBe(true);
    }

    const qualMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "qualitative",
    );
    const quantMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "quantitative",
    );
    const sixMarkLors = candidates.filter(
      (c) =>
        c.format === "structured" &&
        c.totalMarks === 6 &&
        c.parts?.length === 1 &&
        c.parts[0].marks === 6 &&
        c.parts[0].targetMode === "qualitative" &&
        Boolean(c.parts[0].targetQuantityKey),
    );
    const multiPartStructured = candidates.filter(
      (c) => c.format === "structured" && (c.parts?.length ?? 0) > 1,
    );

    expect(qualMcqs).toHaveLength(32);
    expect(quantMcqs).toHaveLength(32);
    expect(sixMarkLors).toHaveLength(16);
    expect(multiPartStructured).toHaveLength(16);

    for (const lor of sixMarkLors) {
      expect(lor.markScheme.map((m) => m.code)).toEqual([
        "L1a",
        "L1b",
        "L2a",
        "L2b",
        "L3a",
        "L3b",
      ]);
      for (const pt of lor.markScheme) {
        expect(pt.marks).toBe(1);
      }
    }

    // Determinism check
    expect(generateAlevelCrossboardCandidates()).toEqual(candidates);
  });
});
