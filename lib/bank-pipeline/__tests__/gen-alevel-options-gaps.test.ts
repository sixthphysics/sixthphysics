import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MathText } from "@/components/sixthphysics/math-text";
import { prepareSvgFigureParts } from "@/components/sixthphysics/svg-figure-plate";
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
  ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED,
  ALEVEL_OPTIONS_GAPS_ID_PREFIX,
  generateAlevelOptionsGapsCandidates,
} from "@/lib/bank-pipeline/generators/alevel-options-gaps";
import {
  ALEVEL_OG_EAR_THRESHOLD_I0,
  ALEVEL_OG_ELECTRON_REST_MEV,
  ALEVEL_OG_GRAVITY_MS2,
  ALEVEL_OG_HUBBLE_H,
  ALEVEL_OG_PARSEC_M,
  ALEVEL_OG_STEFAN_SIGMA,
  ALEVEL_OG_WIEN_ALPHA,
  ALEVEL_OPTIONS_GAPS_KINDS,
  ALEVEL_OPTIONS_GAPS_PLUGINS,
} from "@/lib/visuals/alevel-options-gaps";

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

function renderMathTextHtml(text: string): string {
  return renderToStaticMarkup(React.createElement(MathText, { text }));
}

function findUnescapedPercentInMath(text: string): string | null {
  const mathSpans = text.match(/\$[^$\n]+\$/g) ?? [];
  for (const span of mathSpans) {
    const inner = span.slice(1, -1);
    for (let i = 0; i < inner.length; i += 1) {
      if (inner[i] === "%" && inner[i - 1] !== "\\") {
        return span;
      }
    }
  }
  return null;
}

describe("A-Level AQA 7408 v1.4 Option Gaps (3.9–3.13 — 14 al-og-* Plugins)", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateAlevelOptionsGapsCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-alevel-og-test-"));
  });

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("validates, solves, and renders all 14 al-og-* plugins on every probeSpec with 640x360 white canvas and zero raw _/^ in SVG text", () => {
    expect(ALEVEL_OPTIONS_GAPS_PLUGINS).toHaveLength(14);
    expect(ALEVEL_OPTIONS_GAPS_PLUGINS.map((p) => p.kind)).toEqual([
      ...ALEVEL_OPTIONS_GAPS_KINDS,
    ]);

    for (const plugin of ALEVEL_OPTIONS_GAPS_PLUGINS) {
      expect(plugin.kind.startsWith("al-og-")).toBe(true);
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

        expect(plugin.renderSvg).toBeDefined();
        const rendered = adapter.renderSvg?.(spec, { hiddenQuantities: [] });
        expect(rendered).toBeDefined();
        expect(rendered!.svgMarkup).toContain('viewBox="0 0 640 360"');
        expect(rendered!.svgMarkup).toContain(
          '<rect width="100%" height="100%" fill="#ffffff"/>',
        );

        const sanity = inspectSvgSanity(rendered!.svgMarkup);
        expect(sanity.valid).toBe(true);
        expect(sanity.issues).toEqual([]);

        const rawTexts = extractSvgTextContents(rendered!.svgMarkup);
        expect(rawTexts.length).toBeGreaterThan(0);
        for (const txt of rawTexts) {
          expect(txt).not.toMatch(/[_^]/);
        }

        const plateParts = prepareSvgFigureParts(
          rendered!.svgMarkup,
          `probe-${plugin.kind}`,
        );
        expect(plateParts.markup).toContain("<svg");
        for (const txt of extractSvgTextContents(plateParts.markup)) {
          expect(txt).not.toMatch(/[_^]/);
        }
      }

      const invalidCheck = plugin.validate({ kind: plugin.kind });
      expect(invalidCheck.valid).toBe(false);
      expect(invalidCheck.issues.length).toBeGreaterThan(0);
    }
  });

  it("enforces exact AQA Data Sheet v1.7 constants and analytical Option equations", () => {
    expect(ALEVEL_OG_GRAVITY_MS2).toBe(9.81);
    expect(ALEVEL_OG_WIEN_ALPHA).toBe(2.9e-3);
    expect(ALEVEL_OG_STEFAN_SIGMA).toBe(5.67e-8);
    expect(ALEVEL_OG_HUBBLE_H).toBe(65);
    expect(ALEVEL_OG_PARSEC_M).toBe(3.08e16);
    expect(ALEVEL_OG_ELECTRON_REST_MEV).toBeCloseTo(0.510999, 6);
    expect(ALEVEL_OG_EAR_THRESHOLD_I0).toBe(1.0e-12);

    // ECG heart rate = 60 / T_RR
    const ecg = ALEVEL_OPTIONS_GAPS_PLUGINS.find(
      (p) => p.kind === "al-og-med-ecg-action-potential",
    )!;
    const ecgSol = ecg.solve(ecg.probeSpecs[0]);
    expect(ecgSol.quantities.heartRateBpm).toBeCloseTo(75.0, 8);

    // Ear ossicles pressure amplification = (F2/F1)*(A1/A2)
    const ear = ALEVEL_OPTIONS_GAPS_PLUGINS.find(
      (p) => p.kind === "al-og-med-ear-ossicles-curves",
    )!;
    const earSol = ear.solve(ear.probeSpecs[0]);
    expect(earSol.quantities.pressureAmplificationFactor).toBeCloseTo(26.0, 8);

    // Relativistic electron total energy at 0.8c = (5/3) * 0.510999 MeV
    const rel = ALEVEL_OPTIONS_GAPS_PLUGINS.find(
      (p) => p.kind === "al-og-tp-discharge-rel-mass",
    )!;
    const relSol = rel.solve(rel.probeSpecs[1]);
    expect(relSol.quantities.lorentzFactor).toBeCloseTo(5 / 3, 8);
    expect(relSol.quantities.totalEnergyMev).toBeCloseTo(
      (5 / 3) * 0.510999,
      6,
    );

    // Non-uniform omega-t curve exact tangent and exact integral
    const eng = ALEVEL_OPTIONS_GAPS_PLUGINS.find(
      (p) => p.kind === "al-og-eng-nonuniform-angular-graphs",
    )!;
    const engSol = eng.solve(eng.probeSpecs[0]);
    // w0=10, wPeak=70, t1=6, t2=12, tTan=2 => alpha(2) = 20*(1 - 2/6) = 40/3; theta = (10*6 + 2/3*60*6) + 70*6 = 300 + 420 = 720 rad
    expect(engSol.quantities.instantaneousAlphaRadS2).toBeCloseTo(40 / 3, 8);
    expect(engSol.quantities.totalThetaRad).toBeCloseTo(720, 8);
  });

  it("passes 100% of 168 generated candidates through verifyCandidateWithGate, shard ingestion, distillation traces, and split isolation", () => {
    expect(candidates).toHaveLength(168);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${ALEVEL_OPTIONS_GAPS_ID_PREFIX}-`)).toBe(true);
      expect(cand.templateArchetype.startsWith("al-og-")).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(
        ALEVEL_OPTIONS_GAPS_DEFAULT_BASE_SEED,
      );
      expect(cand.seed).toBeLessThan(80_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

      // Zero digits in pre-solve questionPlan
      expect(JSON.stringify(cand.questionPlan)).not.toMatch(/\d/);

      // Exact Y13 A-Level Option tagging
      expect(cand.syllabi).toHaveLength(1);
      expect(cand.syllabi[0].syllabus).toBe("alevel");
      expect(cand.syllabi[0].level).toBe("Y13");
      expect(cand.syllabi[0].topicId).toBe("alevel-options-9-13");
      expect(cand.syllabi[0].subtopicId).toMatch(
        /^alevel-3-(?:9-astrophysics|10-medical-physics|11-engineering-physics|12-turning-points|13-electronics)$/,
      );

      const res = verifyCandidateWithGate(cand);
      if (!res.evaluation.valid) {
        throw new Error(
          `Gate rejected "${cand.id}": ${JSON.stringify(res.evaluation.issues, null, 2)}`,
        );
      }
      expect(res.evaluation.valid).toBe(true);

      if (res.effectiveSvgMarkup) {
        svgCount += 1;
        const sanity = inspectSvgSanity(res.effectiveSvgMarkup);
        expect(sanity.valid).toBe(true);
        expect(res.effectiveSvgMarkup).toContain('viewBox="0 0 640 360"');
        expect(res.effectiveSvgMarkup).toContain(
          '<rect width="100%" height="100%" fill="#ffffff"/>',
        );
        for (const txt of extractSvgTextContents(res.effectiveSvgMarkup)) {
          expect(txt).not.toMatch(/[_^]/);
          expect(txt).not.toMatch(/\b\d+(?:\.\d+)?[eE][+-]\d+\b/);
        }
      }
    }

    expect(svgCount).toBe(candidates.length);

    const summary = ingestCandidatesIntoShard({
      shardId: "alevel-v3-options-gaps-test",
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
            distillationTrace: Parameters<
              typeof validateQwenDistillationTrace
            >[0];
          },
      );

    expect(shardLines).toHaveLength(candidates.length);
    for (const rec of shardLines) {
      expect(validateQwenDistillationTrace(rec.distillationTrace)).toEqual({
        valid: true,
        issues: [],
      });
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

  it("enforces 12/family distribution across all 5 AQA Options, 6-mark LoRs, and strict KaTeX / % / scientific-notation hygiene", () => {
    const bySubtopic = new Map<string, CandidateQuestionInput[]>();
    const byKind = new Map<string, number>();

    for (const cand of candidates) {
      const sub = cand.syllabi[0].subtopicId!;
      bySubtopic.set(sub, [...(bySubtopic.get(sub) ?? []), cand]);
      const k = String(cand.scenarioSpec.kind);
      byKind.set(k, (byKind.get(k) ?? 0) + 1);
    }

    // Exactly 12 per plugin across all 14 plugins (100% live under <= 12/family cap)
    for (const kind of ALEVEL_OPTIONS_GAPS_KINDS) {
      expect(byKind.get(kind)).toBe(12);
    }

    expect(bySubtopic.get("alevel-3-9-astrophysics")?.length).toBe(36);
    expect(bySubtopic.get("alevel-3-10-medical-physics")?.length).toBe(72);
    expect(bySubtopic.get("alevel-3-11-engineering-physics")?.length).toBe(12);
    expect(bySubtopic.get("alevel-3-12-turning-points")?.length).toBe(24);
    expect(bySubtopic.get("alevel-3-13-electronics")?.length).toBe(24);

    // Pure qualitative MCQs
    const qualMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "qualitative",
    );
    expect(qualMcqs.length).toBeGreaterThanOrEqual(50);

    // Authentic 6-mark LoRs (L1/L1/L2/L2/L3/L3, solver string targetQuantityKey)
    const lors = candidates.filter(
      (c) =>
        c.format === "structured" &&
        (c.parts ?? []).some(
          (p) =>
            p.marks === 6 &&
            p.targetMode === "qualitative" &&
            Boolean(p.targetQuantityKey),
        ),
    );
    expect(lors.length).toBe(8);
    for (const lor of lors) {
      const lorPart = lor.parts!.find((p) => p.marks === 6)!;
      const partCriteria = lor.markScheme.filter(
        (m) => m.partId === lorPart.partId,
      );
      expect(partCriteria).toHaveLength(6);
      expect(partCriteria.map((m) => m.code)).toEqual([
        "L1",
        "L1",
        "L2",
        "L2",
        "L3",
        "L3",
      ]);
      expect(partCriteria.every((m) => m.marks === 1)).toBe(true);
    }

    // Strict hygiene across EVERY text field of EVERY candidate
    const hygieneFailures: string[] = [];
    for (const cand of candidates) {
      const textFields: Array<[string, string | undefined]> = [
        ["stem", cand.stem],
        ["workedSolution", cand.workedSolution],
        ...(cand.options ?? []).flatMap(
          (o, i): Array<[string, string | undefined]> => [
            [`options[${i}].text`, o.text],
            [`options[${i}].distractorRationale`, o.distractorRationale],
          ],
        ),
        ...(cand.parts ?? []).flatMap(
          (p, i): Array<[string, string | undefined]> => [
            [`parts[${i}].prompt`, p.prompt],
            [`parts[${i}].expectedAnswer`, p.expectedAnswer],
            ...p.workingSteps.map((s, j): [string, string] => [
              `parts[${i}].workingSteps[${j}]`,
              s,
            ]),
          ],
        ),
        ...cand.markScheme.map((m, i): [string, string] => [
          `markScheme[${i}].criterion`,
          m.criterion,
        ]),
      ];

      for (const [label, value] of textFields) {
        if (!value) continue;

        // 1. Zero unescaped % inside $...$
        const badPct = findUnescapedPercentInMath(value);
        if (badPct) {
          hygieneFailures.push(
            `${cand.id} (${label}): unescaped % in math "${badPct}"`,
          );
        }

        // 2. Zero raw JS e+/e- scientific notation
        const rawSci = /\b\d+(?:\.\d+)?[eE][+-]\d+\b/.exec(value);
        if (rawSci) {
          hygieneFailures.push(
            `${cand.id} (${label}): raw JS scientific notation "${rawSci[0]}"`,
          );
        }

        // 3. Zero KaTeX errors, stray $, raw macros, or unformatted _/^
        const html = renderMathTextHtml(value);
        if (html.includes("katex-error")) {
          hygieneFailures.push(
            `${cand.id} (${label}): katex-error in "${value}"`,
          );
        }
        if (/\\(?:frac|dfrac|tfrac|sqrt)\b/.test(html)) {
          hygieneFailures.push(`${cand.id} (${label}): raw macro leak`);
        }
        const visible = html.replace(/<[^>]+>/g, "");
        if (visible.includes("_") || visible.includes("^")) {
          hygieneFailures.push(
            `${cand.id} (${label}): unformatted _/^ in "${visible}"`,
          );
        }
        if (visible.includes("$") || /\\[A-Za-z]+/.test(visible)) {
          hygieneFailures.push(
            `${cand.id} (${label}): literal $ or raw LaTeX command in "${visible}"`,
          );
        }
      }
    }
    expect(hygieneFailures).toEqual([]);

    // Determinism check
    expect(generateAlevelOptionsGapsCandidates()).toEqual(candidates);
  });
});
