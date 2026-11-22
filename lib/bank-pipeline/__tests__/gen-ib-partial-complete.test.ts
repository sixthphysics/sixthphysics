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
  generateIbPartialCompleteCandidates,
  IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED,
  IB_PARTIAL_COMPLETE_ID_PREFIX,
} from "@/lib/bank-pipeline/generators/ib-partial-complete";
import { IB_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi";
import {
  IB_G_MS2,
  IB_PARTIAL_COMPLETE_PLUGINS,
  IB_PARTIAL_COMPLETE_SCENARIO_KINDS,
} from "@/lib/visuals/ib-partial-complete";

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
  const stripped = text
    .replace(/\\\$/g, "")
    .replace(/\$\$[\s\S]*?\$\$/g, "")
    .replace(/\$[^$\n]+\$/g, "");
  return stripped.includes("$");
}

function hasRawJsSciNotation(text: string): boolean {
  return /\b\d+(?:\.\d+)?[eE][+-]\d+\b/.test(text);
}

const FORBIDDEN_IB2025_TERM_REGEX =
  /\b(?:AQA|OCR|Edexcel|NCUK|Year\s*12|Year\s*13|Required\s+Practical|fundamental|overtone|polarisation|polarization|Malus|capacitor|diode|transformer|end\s+correction|banked\s+curve|Rayleigh|optical\s+fibre|weak\s+nuclear|quark|RL\s+circuit|RMS)\b/i;

describe("Track 3 IB Physics 2025 PARTIAL-Closing plugins and generator (11 plugins / 132 items)", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateIbPartialCompleteCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-ib-partial-complete-"));
  });

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("validates, solves, and renders all 11 IB PARTIAL-closing DomainKindPlugins across every probeSpec with clean XML and zero raw _/^ in SVG text", () => {
    expect(IB_G_MS2).toBe(9.8);
    expect(IB_PARTIAL_COMPLETE_PLUGINS).toHaveLength(11);
    expect(IB_PARTIAL_COMPLETE_PLUGINS.map((p) => p.kind)).toEqual([
      ...IB_PARTIAL_COMPLETE_SCENARIO_KINDS,
    ]);

    let totalProbes = 0;
    for (const plugin of IB_PARTIAL_COMPLETE_PLUGINS) {
      expect(plugin.kind.startsWith("ib-")).toBe(true);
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
          expect(hasRawJsSciNotation(txt)).toBe(false);
          expect(txt).not.toMatch(/\bg\s*=\s*9\.81\b/);
          expect(txt).not.toMatch(FORBIDDEN_IB2025_TERM_REGEX);
        }
      }

      // Reject incomplete/invalid spec
      const badCheck = plugin.validate({ kind: plugin.kind });
      expect(badCheck.valid).toBe(false);
      expect(badCheck.issues.length).toBeGreaterThan(0);
    }

    expect(totalProbes).toBeGreaterThanOrEqual(36);
  });

  it("verifies all 132/132 candidates (12/plugin) through verifyCandidateWithGate, ingestCandidatesIntoShard, and validateQwenDistillationTrace with zero SVG leaks", () => {
    expect(candidates).toHaveLength(132);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    const perKindCounts = new Map<string, number>();
    const perFamilyCounts = new Map<string, number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${IB_PARTIAL_COMPLETE_ID_PREFIX}-`)).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(IB_PARTIAL_COMPLETE_DEFAULT_BASE_SEED);
      expect(cand.seed).toBeLessThan(84_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

      const kind = String(cand.scenarioSpec.kind);
      expect(kind.startsWith("ib-")).toBe(true);
      expect(cand.templateArchetype).toBe(kind);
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

    expect(svgCount).toBe(132);
    expect(perKindCounts.size).toBe(11);
    expect(perFamilyCounts.size).toBe(11);
    for (const kind of IB_PARTIAL_COMPLETE_SCENARIO_KINDS) {
      expect(perKindCounts.get(kind)).toBe(12);
    }
    for (const [, count] of perFamilyCounts) {
      expect(count).toBe(12);
    }

    const summary = ingestCandidatesIntoShard({
      shardId: "ib-v3-partial-complete-test",
      shardsDir: tempDir,
      candidates,
    });
    expect(summary.rejectedCount).toBe(0);
    expect(summary.ingestedCount).toBe(132);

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

    expect(shardLines).toHaveLength(132);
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

  it("enforces IB Physics 2025 typography, KaTeX <MathText />, SL/HL tagging, zero 2016 ghosts, and Paper 1A/2 mix across all 132 candidates", () => {
    const validIbTopicIds = new Set(IB_PHYSICS_SYLLABUS.topics.map((t) => t.id));
    const validIbSubtopicIds = new Set(
      IB_PHYSICS_SYLLABUS.topics.flatMap((t) => t.subtopics.map((s) => s.id)),
    );

    const expectedSubtopics = [
      "ib-a1-kinematics",
      "ib-a2-forces-momentum",
      "ib-a3-work-energy-power",
      "ib-b5-current-circuits",
      "ib-c1-shm",
      "ib-c2-wave-model",
      "ib-c3-wave-phenomena",
      "ib-c4-standing-waves-resonance",
      "ib-d1-gravitational-fields",
      "ib-d4-induction",
      "ib-e3-radioactive-decay",
      "ib-e4-fission",
    ];
    const coveredSubtopics = new Set<string>();

    let slCount = 0;
    let hlCount = 0;

    for (const cand of candidates) {
      const ibTagsList = cand.syllabi.filter((s) => s.syllabus === "ib");
      expect(ibTagsList).toHaveLength(1);
      const tag = ibTagsList[0];
      expect(["SL", "HL"]).toContain(tag.level);
      expect(validIbTopicIds.has(tag.topicId)).toBe(true);
      expect(tag.subtopicId && validIbSubtopicIds.has(tag.subtopicId)).toBe(true);
      if (tag.subtopicId) coveredSubtopics.add(tag.subtopicId);
      if (tag.level === "SL") slCount += 1;
      if (tag.level === "HL") hlCount += 1;

      // Strict HL-only enforcement for D.4 and AHL modes
      if (tag.subtopicId === "ib-d4-induction") {
        expect(tag.level).toBe("HL");
      }
      if (
        cand.scenarioSpec.mode === "phase-angle-hl" ||
        cand.scenarioSpec.mode === "multislit-hl" ||
        cand.scenarioSpec.mode === "satellite-drag-hl" ||
        cand.scenarioSpec.mode === "launch-energetics-hl" ||
        cand.scenarioSpec.mode === "alpha-levels-lambda-hl"
      ) {
        expect(tag.level).toBe("HL");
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
        expect(field).not.toMatch(/\bg\s*=\s*9\.81\b/);
        expect(field).not.toMatch(/\bg\s*=\s*10\b/);
        expect(field).not.toMatch(FORBIDDEN_IB2025_TERM_REGEX);
        expect(field).not.toMatch(/\bI\s*=\s*nAve\b/i);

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
    const structuredItems = candidates.filter((c) => c.format === "structured");
    const extendedPaper2 = structuredItems.filter(
      (c) => c.totalMarks >= 8 && c.totalMarks <= 10,
    );

    expect(qualMcqs).toHaveLength(44);
    expect(quantMcqs).toHaveLength(44);
    expect(structuredItems).toHaveLength(44);
    expect(extendedPaper2.length).toBeGreaterThanOrEqual(22);
    expect(slCount + hlCount).toBe(132);
    expect(slCount).toBe(98);
    expect(hlCount).toBe(34);

    // Determinism check
    expect(generateIbPartialCompleteCandidates()).toEqual(candidates);
  });
});
