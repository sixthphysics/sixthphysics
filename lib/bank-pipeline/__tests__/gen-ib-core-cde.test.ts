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
  generateIbCoreCdeCandidates,
  IB_CORE_CDE_DEFAULT_BASE_SEED,
  IB_CORE_CDE_ID_PREFIX,
} from "@/lib/bank-pipeline/generators/ib-core-cde";
import { IB_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi";
import {
  IB_CDE_BOHR_E1_EV,
  IB_CDE_COULOMB_K,
  IB_CDE_ELECTRON_MASS_KG,
  IB_CDE_ELEMENTARY_CHARGE_C,
  IB_CDE_EPSILON_0,
  IB_CDE_GRAVITY_MS2,
  IB_CDE_LY_PER_PC,
  IB_CDE_MU_0,
  IB_CDE_PC_M,
  IB_CDE_PLANCK_JS,
  IB_CDE_SPEED_OF_LIGHT_MS,
  IB_CDE_STEFAN_SIGMA,
  IB_CDE_WIEN_CONST_MK,
  IB_CORE_CDE_KINDS,
  IB_CORE_CDE_PLUGINS,
} from "@/lib/visuals/ib-core-cde";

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

const FORBIDDEN_IB2025_PATTERNS: ReadonlyArray<{
  label: string;
  regex: RegExp;
}> = [
  { label: "non-IB g=9.81", regex: /\b9\.81\b/ },
  { label: "UK/NCUK board wording", regex: /\b(?:AQA|OCR|Edexcel|NCUK|IFY|A-Level|AS-Level|Year 12|Year 13|Required Practical)\b/i },
  { label: "Hubble law ghost", regex: /\bHubble\b|H_0|H₀/i },
  { label: "Cepheid ghost", regex: /\bCepheid\b/i },
  { label: "Heisenberg ghost", regex: /\bHeisenberg\b/i },
  { label: "Jeans mass ghost", regex: /\bJeans\s+mass\b/i },
  { label: "Polarization/Malus ghost", regex: /\b(?:Malus|polari[sz]ation)\b/i },
  { label: "Quarks/weak force ghost", regex: /\b(?:quark|weak\s+nuclear|weak\s+interaction)\b/i },
  { label: "Rayleigh 1.22 ghost", regex: /\b1\.22\s*(?:λ|\\lambda)/i },
  { label: "Standing wave fundamental/overtone ghost", regex: /\b(?:fundamental|overtone)\b/i },
  { label: "AQA fringe spacing w=λD/s", regex: /\bw\s*=\s*(?:λ|\\lambda)\s*D\s*\/\s*s\b/ },
  { label: "Solidus SI unit", regex: /\b(?:m\/s|N\/m|N\/C|V\/m|J\/s|W\/m\^?2|km\/s)\b/ },
];

describe("IB Physics 2025 Core P0 Themes C, D & E (6 Plugins, 72 Verified Items)", () => {
  let candidates: CandidateQuestionInput[];
  let tempDir: string;

  beforeAll(() => {
    resetDomainRegistryToDefaults();
    candidates = generateIbCoreCdeCandidates();
  });

  afterAll(() => {
    resetDomainRegistryToDefaults();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-ib-core-cde-test-"));
  });

  afterEach(() => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("validates, solves, and renders all 6 IB Themes C/D/E plugins on every probeSpec with 640x360 white canvas and zero raw _/^", () => {
    expect(IB_CORE_CDE_PLUGINS).toHaveLength(6);
    expect(IB_CORE_CDE_PLUGINS.map((p) => p.kind)).toEqual([
      ...IB_CORE_CDE_KINDS,
    ]);

    const totalProbes = IB_CORE_CDE_PLUGINS.reduce(
      (sum, p) => sum + p.probeSpecs.length,
      0,
    );
    expect(totalProbes).toBeGreaterThanOrEqual(12);

    for (const plugin of IB_CORE_CDE_PLUGINS) {
      expect(plugin.kind.startsWith("ib-")).toBe(true);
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
          expect(txt).not.toMatch(/\b\d+(?:\.\d+)?[eE][+-]\d+\b/);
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

  it("enforces exact IB Physics 2025 Data Booklet constants and analytical equations across all 6 plugins", () => {
    expect(IB_CDE_GRAVITY_MS2).toBe(9.8);
    expect(IB_CDE_SPEED_OF_LIGHT_MS).toBe(3.0e8);
    expect(IB_CDE_PLANCK_JS).toBe(6.63e-34);
    expect(IB_CDE_ELEMENTARY_CHARGE_C).toBe(1.6e-19);
    expect(IB_CDE_ELECTRON_MASS_KG).toBe(9.11e-31);
    expect(IB_CDE_COULOMB_K).toBe(8.99e9);
    expect(IB_CDE_EPSILON_0).toBe(8.85e-12);
    expect(IB_CDE_MU_0).toBeCloseTo(4 * Math.PI * 1e-7, 15);
    expect(IB_CDE_STEFAN_SIGMA).toBe(5.67e-8);
    expect(IB_CDE_WIEN_CONST_MK).toBe(2.9e-3);
    expect(IB_CDE_PC_M).toBe(3.09e16);
    expect(IB_CDE_LY_PER_PC).toBe(3.26);
    expect(IB_CDE_BOHR_E1_EV).toBe(-13.6);

    // 1. C.5 Doppler single-mover & EM shift
    const c5 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-c5-doppler-light-wavefronts",
    )!;
    const c5Sol = c5.solve(c5.probeSpecs[0]);
    expect(c5Sol.quantities.approachSourceFreqHz).toBeCloseTo(
      (680 * 340) / (340 - 28),
      8,
    );
    expect(c5Sol.quantities.deltaLambdaNm).toBeCloseTo(
      656 * (600e3 / 3.0e8),
      8,
    );

    // 2. D.2 Conducting sphere interior V = surface V & interior E = 0
    const d2 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-d2-magnetic-fields-electrostatics",
    )!;
    const d2Sol = d2.solve(d2.probeSpecs[0]);
    expect(d2Sol.quantities.sphereInteriorFieldVPerM).toBe(0);
    expect(d2Sol.quantities.sphereInteriorPotentialV).toBeCloseTo(
      d2Sol.quantities.sphereSurfacePotentialV as number,
      10,
    );
    expect(d2Sol.quantities.coulombForceMediumN).toBeCloseTo(
      (d2Sol.quantities.coulombForceVacuumN as number) / 2.5,
      10,
    );

    // 3. D.3 Angled conductor & parallel wires
    const d3 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-d3-wire-force-parallel-wires",
    )!;
    const d3Sol = d3.solve(d3.probeSpecs[1]);
    expect(d3Sol.quantities.forcePerLengthNPerM).toBeCloseTo(
      (IB_CDE_MU_0 * 8 * 12) / (2 * Math.PI * 0.04),
      12,
    );

    // 4. E.2 Compton scattering at 180 deg = 2h/(m_e c)
    const e2 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-e2-compton-scattering-duality",
    )!;
    const e2Sol = e2.solve(e2.probeSpecs[1]);
    const expectedMaxShiftPm =
      ((2 * IB_CDE_PLANCK_JS) /
        (IB_CDE_ELECTRON_MASS_KG * IB_CDE_SPEED_OF_LIGHT_MS)) *
      1e12;
    expect(e2Sol.quantities.deltaLambdaPm).toBeCloseTo(expectedMaxShiftPm, 8);

    // 5. E.5 HR diagram SVG includes instability strip & constant-radius lines and ZERO absolute magnitude M
    const e5 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-e5-hr-instability-stellar-evolution",
    )!;
    const e5Svg = e5.renderSvg!(e5.probeSpecs[0])!.svgMarkup;
    expect(e5Svg).toContain("Instability strip");
    expect(e5Svg).toContain("0.01 R⊙");
    expect(e5Svg).toContain("100 R⊙");
    expect(e5Svg).toContain("Luminosity L / L⊙");
    expect(e5Svg).toContain("Surface temperature T / K");
    expect(e5Svg).not.toMatch(/Absolute magnitude/i);

    // 6. E.1 Bohr angular momentum mvr = nh/(2pi) & hydrogen E_n = -13.6/n^2
    const e1 = IB_CORE_CDE_PLUGINS.find(
      (p) => p.kind === "ib-e1-bohr-mvr-spectra-notation",
    )!;
    const e1Sol = e1.solve(e1.probeSpecs[0]);
    expect(e1Sol.quantities.angularMomentumJs).toBeCloseTo(
      (3 * IB_CDE_PLANCK_JS) / (2 * Math.PI),
      44,
    );
    expect(e1Sol.quantities.deltaEEv).toBeCloseTo(13.6 / 4 - 13.6 / 16, 10);
    expect(e1Sol.quantities.neutronN).toBe(235 - 92);
  });

  it("passes 100% of 72 candidates through verifyCandidateWithGate, shard ingestion, distillation traces, E.2 train split, and split isolation", () => {
    expect(candidates).toHaveLength(72);

    const idSet = new Set<string>();
    const seedSet = new Set<number>();
    let svgCount = 0;

    for (const cand of candidates) {
      expect(cand.id.startsWith(`${IB_CORE_CDE_ID_PREFIX}-`)).toBe(true);
      expect(cand.templateArchetype.startsWith("ib-")).toBe(true);
      expect(idSet.has(cand.id)).toBe(false);
      idSet.add(cand.id);

      expect(cand.seed).toBeGreaterThanOrEqual(IB_CORE_CDE_DEFAULT_BASE_SEED);
      expect(cand.seed).toBeLessThan(83_000_000);
      expect(seedSet.has(cand.seed)).toBe(false);
      seedSet.add(cand.seed);

      // Zero digits in pre-solve questionPlan
      expect(JSON.stringify(cand.questionPlan)).not.toMatch(/\d/);

      // Exact IB syllabus tag (canonical IB_PHYSICS_SYLLABUS topicId & subtopicId)
      const validTopicIds = new Set(IB_PHYSICS_SYLLABUS.topics.map((t) => t.id));
      const validSubtopicIds = new Set(
        IB_PHYSICS_SYLLABUS.topics.flatMap((t) => t.subtopics.map((s) => s.id)),
      );
      expect(cand.syllabi).toHaveLength(1);
      expect(cand.syllabi[0].syllabus).toBe("ib");
      expect(["SL", "HL"]).toContain(cand.syllabi[0].level);
      expect(validTopicIds.has(cand.syllabi[0].topicId)).toBe(true);
      expect(
        cand.syllabi[0].subtopicId &&
          validSubtopicIds.has(cand.syllabi[0].subtopicId),
      ).toBe(true);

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
      shardId: "ib-v3-core-cde-test",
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
              syllabi: Array<{ subtopicId?: string; level: string }>;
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

    // Verify E.2 Compton family lands in `train` split (closing E.2 0-train gap!)
    const e2TrainItems = shardLines.filter(
      (r) =>
        r.bankItem.syllabi[0].subtopicId === "ib-e2-quantum-physics" &&
        r.bankItem.provenance.split === "train",
    );
    expect(e2TrainItems).toHaveLength(12);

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

  it("enforces exact 12/plugin distribution, strict SL/HL tagging, IB assessment mix, zero 2016 ghosts/board leaks, and <MathText /> KaTeX hygiene", () => {
    const byKind = new Map<string, CandidateQuestionInput[]>();
    for (const cand of candidates) {
      const k = String(cand.scenarioSpec.kind);
      byKind.set(k, [...(byKind.get(k) ?? []), cand]);
    }

    // Exactly 12 per plugin across all 6 plugins
    for (const kind of IB_CORE_CDE_KINDS) {
      expect(byKind.get(kind)).toHaveLength(12);
    }

    // Strict SL vs HL level constraints per IB Physics 2025 Guide
    // D.3 & E.5 have ZERO AHL -> 100% SL
    for (const cand of byKind.get("ib-d3-wire-force-parallel-wires")!) {
      expect(cand.syllabi[0].level).toBe("SL");
    }
    for (const cand of byKind.get("ib-e5-hr-instability-stellar-evolution")!) {
      expect(cand.syllabi[0].level).toBe("SL");
    }
    // E.2 is HL-only -> 100% HL
    for (const cand of byKind.get("ib-e2-compton-scattering-duality")!) {
      expect(cand.syllabi[0].level).toBe("HL");
    }
    // C.5, D.2, E.1 each contain both SL and HL items
    for (const mixedKind of [
      "ib-c5-doppler-light-wavefronts",
      "ib-d2-magnetic-fields-electrostatics",
      "ib-e1-bohr-mvr-spectra-notation",
    ] as const) {
      const group = byKind.get(mixedKind)!;
      expect(group.some((c) => c.syllabi[0].level === "SL")).toBe(true);
      expect(group.some((c) => c.syllabi[0].level === "HL")).toBe(true);
    }

    // Rich IB Assessment Mix: >= 24 pure qualitative MCQs, 24 calc MCQs, 24 structured (with 6-10 mark Paper 2 items)
    const qualMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "qualitative",
    );
    const calcMcqs = candidates.filter(
      (c) => c.format === "mcq" && c.targetMode === "quantitative",
    );
    const structured = candidates.filter((c) => c.format === "structured");
    const extendedPaper2 = structured.filter(
      (c) => c.totalMarks >= 6 && c.totalMarks <= 10,
    );

    expect(qualMcqs.length).toBeGreaterThanOrEqual(24);
    expect(calcMcqs.length).toBe(24);
    expect(structured.length).toBe(24);
    expect(extendedPaper2.length).toBeGreaterThanOrEqual(12);

    // Strict KaTeX, %, scientific notation, and IB 2025 zero-ghost hygiene across EVERY text field of ALL 72 items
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

        // 1. Forbidden IB 2025 ghosts / UK wording / solidus SI units
        for (const rule of FORBIDDEN_IB2025_PATTERNS) {
          if (rule.regex.test(value)) {
            hygieneFailures.push(
              `${cand.id} (${label}): forbidden pattern [${rule.label}] in "${value}"`,
            );
          }
        }

        // 2. Zero unescaped % inside $...$
        const badPct = findUnescapedPercentInMath(value);
        if (badPct) {
          hygieneFailures.push(
            `${cand.id} (${label}): unescaped % in math "${badPct}"`,
          );
        }

        // 3. Zero raw JS e+/e- scientific notation
        const rawSci = /\b\d+(?:\.\d+)?[eE][+-]\d+\b/.exec(value);
        if (rawSci) {
          hygieneFailures.push(
            `${cand.id} (${label}): raw JS scientific notation "${rawSci[0]}"`,
          );
        }

        // 4. Zero KaTeX errors, stray $, raw macros, or unformatted _/^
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
    expect(generateIbCoreCdeCandidates()).toEqual(candidates);
  });
});
