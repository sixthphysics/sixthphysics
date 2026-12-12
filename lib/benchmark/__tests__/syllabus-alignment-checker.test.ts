import fs from "node:fs";
import path from "node:path";

import {
  checkSyllabusAlignment,
  getAllowedScenarioKindsForConcept,
  getAllowedSyllabiForSpecKind,
} from "@/lib/benchmark/syllabus-alignment-checker";
import { QuestionFormat, SyllabusTag } from "@/lib/bank-pipeline/types";
import { buildDeterministicDomainToolSchemas } from "@/scripts/bank-generation/export-domain-schemas";

describe("Syllabus Alignment Checker — Hardened Guards (Track 2)", () => {
  describe("1. IB 2025 E.1 SL vs HL boundary (`energy-levels` & `maxPrincipalN`)", () => {
    it("allows IB SL discrete-level `energy-levels` (`atomModel: 'custom'`) even when optional `maxPrincipalN` is present", () => {
      const res = checkSyllabusAlignment({
        id: "ib-sl-custom-maxN",
        syllabi: [
          {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          },
        ],
        conceptId: "atomic-spectra-energy-levels",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "energy-levels",
          atomModel: "custom",
          atomName: "Mercury vapour",
          maxPrincipalN: 5,
          levels: [
            { id: "g", label: "ground", energyValue: -10.4, energyUnit: "eV" },
            { id: "e1", label: "n=2", energyValue: -5.5, energyUnit: "eV" },
            { id: "e2", label: "n=3", energyValue: -3.7, energyUnit: "eV" },
            { id: "ion", label: "continuum", energyValue: 0, energyUnit: "eV" },
          ],
          transitions: [{ id: "t1", fromLevelId: "e2", toLevelId: "e1" }],
        },
        stem: "The diagram shows discrete energy levels of mercury vapour. Calculate the wavelength of the photon emitted in transition T1.",
      });
      expect(res.aligned).toBe(true);
      expect(res.issues).toEqual([]);
    });

    it("blocks IB HL-only Bohr hydrogen quantization (`atomModel: 'bohr-hydrogen'` or implicit Bohr default) and HL keys on IB SL", () => {
      const explicitBohr = checkSyllabusAlignment({
        id: "ib-sl-bohr-explicit",
        syllabi: [
          {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          },
        ],
        conceptId: "atomic-spectra-energy-levels",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "energy-levels",
          atomModel: "bohr-hydrogen",
          atomicNumberZ: 1,
          maxPrincipalN: 5,
          transitions: [{ id: "t1", fromLevelId: "n=3", toLevelId: "n=inf" }],
        },
        stem: "A hydrogen atom has energy levels E_n = -13.6 / n^2 eV.",
      });
      expect(explicitBohr.aligned).toBe(false);
      expect(explicitBohr.issues.map((i) => i.code)).toContain("level-leakage");

      const implicitBohr = checkSyllabusAlignment({
        id: "ib-sl-bohr-implicit",
        syllabi: [
          {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          },
        ],
        conceptId: "atomic-spectra-energy-levels",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "energy-levels",
          maxPrincipalN: 4,
          transitions: [{ id: "t1", fromLevelId: "n=3", toLevelId: "n=2" }],
        },
        stem: "Calculate the photon energy for the n = 3 to n = 2 transition.",
      });
      expect(implicitBohr.aligned).toBe(false);
      expect(implicitBohr.issues.map((i) => i.code)).toContain("level-leakage");

      const hlKeys = checkSyllabusAlignment({
        id: "ib-sl-hl-keys",
        syllabi: [
          {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          },
        ],
        conceptId: "atomic-spectra-energy-levels",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "energy-levels",
          atomModel: "custom",
          levels: [
            { id: "g", label: "n=1", energyValue: -10.4, energyUnit: "eV" },
            { id: "e1", label: "n=2", energyValue: -5.5, energyUnit: "eV" },
          ],
          bohrPrincipalN: 3,
          r0M: 1.2e-15,
        },
        stem: "Determine the transition wavelength.",
      });
      expect(hlKeys.aligned).toBe(false);
      expect(hlKeys.issues.map((i) => i.code)).toContain("level-leakage");
    });

    it("allows `atomModel: 'bohr-hydrogen'` + `maxPrincipalN: 5` on IB HL, A-Level, and NCUK", () => {
      const ibHl = checkSyllabusAlignment({
        id: "ib-hl-bohr-ok",
        syllabi: [
          {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e1-structure-atom",
          },
        ],
        conceptId: "atomic-spectra-energy-levels",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "energy-levels",
          atomModel: "bohr-hydrogen",
          atomicNumberZ: 1,
          maxPrincipalN: 5,
          transitions: [{ id: "t1", fromLevelId: "n=3", toLevelId: "n=2" }],
        },
        stem: "A hydrogen atom transitions from n = 3 to n = 2.",
      });
      expect(ibHl.aligned).toBe(true);
    });
  });

  describe("2. Concept-to-ScenarioKind routing & syllabus-exclusive-kind guards", () => {
    it("rejects Audit #06 (`capacitor-rc-decay` routed to `motional-emf-rails`)", () => {
      const res = checkSyllabusAlignment({
        id: "audit-06-novel-ncuk-0479",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY",
            topicId: "ncuk-ac4",
            subtopicId: "ncuk-ac4-4",
          },
        ],
        conceptId: "capacitor-rc-decay",
        domain: "em-induction",
        format: "structured",
        totalMarks: 6,
        scenarioSpec: {
          kind: "motional-emf-rails",
          magneticFieldT: 0.4,
          railSeparationM: 0.25,
          rodSpeedMs: 3.0,
          loadResistanceOhm: 5.0,
        },
        stem: "A conducting rod slides along smooth metal rails in a uniform magnetic field.",
      });
      expect(res.aligned).toBe(false);
      expect(res.issues.map((i) => i.code)).toContain(
        "concept-subtopic-mismatch",
      );
      expect(res.issues[0].message).toContain("motional-emf-rails");
      expect(res.issues[0].message).toContain("capacitor-rc-decay");
    });

    it("rejects Audit #22 (`work-energy-power` routed to `suvat-motion`)", () => {
      const res = checkSyllabusAlignment({
        id: "audit-22-pure-calc-seed5",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY-S1",
            topicId: "ncuk-ac2",
            subtopicId: "ncuk-ac2-5",
          },
        ],
        conceptId: "work-energy-power",
        domain: "pure-calculation",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "suvat-motion",
          uMs: 4,
          aMs2: 1.5,
          tS: 6,
        },
        stem: "A trolley accelerates uniformly at 1.5 m s^-2 for 6.0 s from 4.0 m s^-1.",
      });
      expect(res.aligned).toBe(false);
      expect(res.issues.map((i) => i.code)).toContain(
        "concept-subtopic-mismatch",
      );
    });

    it("rejects Audit #11 (NCUK IFY-S2 `radioactive-decay-half-life` routed to A-Level `al-cg-iterative-rate-modelling`)", () => {
      const res = checkSyllabusAlignment({
        id: "audit-11-sp-graphs-0056-struct",
        syllabi: [
          {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-e",
            subtopicId: "ib-e3-radioactive-decay",
          },
          {
            syllabus: "alevel",
            level: "Y13",
            topicId: "alevel-sec8-nuclear-physics",
            subtopicId: "alevel-3-8-nuclear-decay-energy",
          },
          {
            syllabus: "ncuk",
            level: "IFY-S2",
            topicId: "ncuk-ac7",
            subtopicId: "ncuk-ac7-2",
          },
        ],
        conceptId: "radioactive-decay-half-life",
        domain: "graphs",
        format: "structured",
        totalMarks: 6,
        scenarioSpec: {
          kind: "al-cg-iterative-rate-modelling",
          modelType: "nuclear",
        },
        stem: "The activity of a sample decreases exponentially over time.",
      });
      expect(res.aligned).toBe(false);
      const codes = res.issues.map((i) => i.code);
      expect(codes).toContain("concept-subtopic-mismatch");
      expect(codes).toContain("concept-excluded-from-syllabus");
      expect(
        res.issues.some(
          (i) =>
            i.code === "concept-excluded-from-syllabus" &&
            i.syllabus === "ncuk",
        ),
      ).toBe(true);
    });

    it("blocks syllabus-exclusive `al-*` and `ib-*` kinds leaking into disallowed syllabi even when conceptId matches", () => {
      const alInNcuk = checkSyllabusAlignment({
        id: "al-fermi-in-ncuk",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY",
            topicId: "ncuk-ac1",
            subtopicId: "ncuk-ac1-1",
          },
        ],
        conceptId: "si-units-dimensional-analysis",
        domain: "pure-calculation",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "al-as-si-base-fermi-estimation",
          mode: "fermi",
          entryKey: "sprinter-ke",
        },
        stem: "Estimate the order of magnitude of the kinetic energy of an adult sprinter.",
      });
      expect(alInNcuk.aligned).toBe(false);
      expect(alInNcuk.issues.map((i) => i.code)).toContain(
        "concept-excluded-from-syllabus",
      );

      const ibInNcuk = checkSyllabusAlignment({
        id: "ib-compton-in-ncuk",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY-S2",
            topicId: "ncuk-ac8",
            subtopicId: "ncuk-ac8-1",
          },
        ],
        conceptId: "wave-particle-duality-de-broglie",
        domain: "quantum-nuclear",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: {
          kind: "ib-e2-compton-scattering-duality",
        },
        stem: "Determine the de Broglie wavelength of an electron.",
      });
      expect(ibInNcuk.aligned).toBe(false);
      expect(ibInNcuk.issues.map((i) => i.code)).toContain(
        "concept-excluded-from-syllabus",
      );

      expect(
        getAllowedSyllabiForSpecKind("ib-b2-greenhouse-albedo-balance"),
      ).toEqual(["ib"]);
      expect(
        getAllowedSyllabiForSpecKind("al-cg-iterative-rate-modelling"),
      ).toEqual(["alevel", "ib"]);
      expect(getAllowedSyllabiForSpecKind("al-opt-med-eye-defects")).toEqual([
        "alevel",
      ]);
      expect(getAllowedSyllabiForSpecKind("dc-series-parallel")).toBeUndefined();
    });

    it("rejects off-concept test/val substitutions while accepting valid cross-kind physics generalizations", () => {
      // Off-concept: electric-potential-equipotentials -> two-charge-field-graph (lacks potentialV)
      const potToFieldGraph = checkSyllabusAlignment({
        id: "pot-to-two-charge-field-graph",
        syllabi: [
          {
            syllabus: "alevel",
            level: "Y13",
            topicId: "alevel-sec7-fields",
            subtopicId: "alevel-3-7-3-electric-fields",
          },
        ],
        conceptId: "electric-potential-equipotentials",
        domain: "fields",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: { kind: "two-charge-field-graph" },
        stem: "Two positive charges are placed along a line.",
      });
      expect(potToFieldGraph.aligned).toBe(false);
      expect(potToFieldGraph.issues.map((i) => i.code)).toContain(
        "concept-subtopic-mismatch",
      );

      // Off-concept (Audit #09): electric-potential-equipotentials -> charge-field
      const potToChargeField = checkSyllabusAlignment({
        id: "pot-to-charge-field",
        syllabi: [
          {
            syllabus: "alevel",
            level: "Y13",
            topicId: "alevel-sec7-fields",
            subtopicId: "alevel-3-7-3-electric-fields",
          },
        ],
        conceptId: "electric-potential-equipotentials",
        domain: "fields",
        format: "mcq",
        totalMarks: 1,
        scenarioSpec: { kind: "charge-field" },
        stem: "Calculate the resultant electric field at point P.",
      });
      expect(potToChargeField.aligned).toBe(false);
      expect(potToChargeField.issues.map((i) => i.code)).toContain(
        "concept-subtopic-mismatch",
      );

      // Off-concept: uncertainties-error-propagation -> hydrostatic-pressure-base-force
      const uncToHydro = checkSyllabusAlignment({
        id: "unc-to-hydrostatic",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY",
            topicId: "ncuk-ac1",
            subtopicId: "ncuk-ac1-2",
          },
        ],
        conceptId: "uncertainties-error-propagation",
        domain: "pure-calculation",
        format: "structured",
        totalMarks: 5,
        scenarioSpec: { kind: "hydrostatic-pressure-base-force" },
        stem: "Calculate the total pressure at the base of the tank.",
      });
      expect(uncToHydro.aligned).toBe(false);
      expect(uncToHydro.issues.map((i) => i.code)).toContain(
        "concept-subtopic-mismatch",
      );

      // Valid cross-kind generalization (Audit #17): linear-momentum-impulse -> pendulum-collision
      const validBallistic = checkSyllabusAlignment({
        id: "valid-ballistic-pendulum",
        syllabi: [
          {
            syllabus: "alevel",
            level: "Y12",
            topicId: "alevel-sec4-mechanics-materials",
            subtopicId: "alevel-3-4-1-force-energy-momentum",
          },
        ],
        conceptId: "linear-momentum-impulse",
        domain: "mechanics",
        format: "structured",
        totalMarks: 5,
        scenarioSpec: { kind: "pendulum-collision", gravityMs2: 9.81 },
        stem: "A dart strikes a suspended wooden block (g = 9.81 m s^-2).",
      });
      expect(validBallistic.aligned).toBe(true);

      // Valid cross-kind generalization (Audit #07): electric-potential-equipotentials -> parallel-plates-particle
      const validPlates = checkSyllabusAlignment({
        id: "valid-parallel-plates",
        syllabi: [
          {
            syllabus: "ib",
            level: "HL",
            topicId: "ib-theme-d",
            subtopicId: "ib-d2-electric-magnetic-fields",
          },
        ],
        conceptId: "electric-potential-equipotentials",
        domain: "fields",
        format: "structured",
        totalMarks: 5,
        scenarioSpec: { kind: "parallel-plates-particle" },
        stem: "Two parallel metal plates have a potential difference of 4500 V.",
      });
      expect(validPlates.aligned).toBe(true);
    });
  });

  describe("3. Zero False-Positive Compatibility across Gold `val.jsonl`, Gold `test.jsonl`, and All 9,762 Live Bank Items", () => {
    function parseStep1Spec(
      messages: ReadonlyArray<{ role: string; content: string }>,
    ): Record<string, unknown> | undefined {
      const asst1 = messages.find((m) => m.role === "assistant")?.content;
      if (!asst1) return undefined;
      try {
        const parsed = JSON.parse(asst1) as {
          scenarioSpec?: Record<string, unknown>;
        };
        return parsed.scenarioSpec;
      } catch {
        return undefined;
      }
    }

    it("passes 645/645 gold `val.jsonl` items and 565/565 IB-2025-eligible gold `test.jsonl` items", () => {
      const valPath = path.resolve(
        process.cwd(),
        "dataset/sixthphysics-bank/distillation/val.jsonl",
      );
      const testPath = path.resolve(
        process.cwd(),
        "dataset/sixthphysics-bank/distillation/test.jsonl",
      );
      if (!fs.existsSync(valPath) || !fs.existsSync(testPath)) return;

      const checkSplit = (splitPath: string) => {
        const lines = fs
          .readFileSync(splitPath, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean);
        let alignedCount = 0;
        let eligibleCount = 0;
        const unexpectedFailures: Array<{ id: string; codes: string[] }> = [];

        for (const line of lines) {
          const row = JSON.parse(line) as {
            itemId: string;
            messages: Array<{ role: string; content: string }>;
            metadata: {
              syllabi: SyllabusTag[];
              conceptId: string;
              domain: string;
              format: QuestionFormat;
              totalMarks: number;
            };
          };
          const spec = parseStep1Spec(row.messages);
          const asstMsgs = row.messages.filter((m) => m.role === "assistant");
          const step2 = asstMsgs[1]
            ? (JSON.parse(asstMsgs[1].content) as {
                stem?: string;
                parts?: Array<{ prompt?: string }>;
                options?: Array<{ text?: string }>;
                workedSolution?: string;
                markScheme?: Array<{ criterion?: string }>;
              })
            : {};

          const res = checkSyllabusAlignment({
            id: row.itemId,
            syllabi: row.metadata.syllabi,
            conceptId: row.metadata.conceptId,
            domain: row.metadata.domain,
            format: row.metadata.format,
            totalMarks: row.metadata.totalMarks,
            scenarioSpec: spec,
            stem: step2.stem,
            parts: step2.parts,
            options: step2.options,
            workedSolution: step2.workedSolution,
            markScheme: step2.markScheme,
          });

          const isRetiredTestCosmology =
            row.metadata.conceptId === "cosmology-hubble-law" &&
            row.metadata.syllabi.some((s) => s.syllabus === "ib");
          if (!isRetiredTestCosmology) {
            eligibleCount += 1;
            if (res.aligned) {
              alignedCount += 1;
            } else {
              unexpectedFailures.push({
                id: row.itemId,
                codes: res.issues.map((i) => `${i.code}: ${i.message}`),
              });
            }
          }
        }
        return {
          total: lines.length,
          eligibleCount,
          alignedCount,
          unexpectedFailures,
        };
      };

      const valStats = checkSplit(valPath);
      expect(valStats.total).toBe(645);
      expect(valStats.unexpectedFailures).toEqual([]);
      expect(valStats.alignedCount).toBe(645);

      const testStats = checkSplit(testPath);
      expect(testStats.total).toBe(586);
      expect(testStats.eligibleCount).toBe(565);
      expect(testStats.unexpectedFailures).toEqual([]);
      expect(testStats.alignedCount).toBe(565);
    });

    it("has ZERO concept-to-kind or syllabus-exclusive-kind false positives across all 9,762 live bank shard items", () => {
      const shardsDir = path.resolve(
        process.cwd(),
        "dataset/sixthphysics-bank/shards",
      );
      if (!fs.existsSync(shardsDir)) return;

      const shardFiles = fs
        .readdirSync(shardsDir)
        .filter((f) => f.endsWith(".jsonl") && !f.endsWith(".attempts.jsonl"))
        .sort();

      let totalItems = 0;
      const conceptKindMismatches: string[] = [];
      const syllabusKindExclusions: string[] = [];
      const energyLevelsSlFalsePositives: string[] = [];

      for (const file of shardFiles) {
        const lines = fs
          .readFileSync(path.join(shardsDir, file), "utf8")
          .trim()
          .split("\n")
          .filter(Boolean);
        for (const line of lines) {
          totalItems += 1;
          const rec = JSON.parse(line) as {
            bankItem: { id: string; syllabi: SyllabusTag[] };
            distillationTrace: {
              metadata: { conceptId: string };
              messages: Array<{ role: string; content: string }>;
            };
          };
          const cid = rec.distillationTrace.metadata.conceptId;
          const spec = parseStep1Spec(rec.distillationTrace.messages);
          const kind =
            typeof spec?.kind === "string"
              ? spec.kind.trim().toLowerCase()
              : "";
          if (!cid || !kind) continue;

          const allowedKinds = getAllowedScenarioKindsForConcept(cid);
          if (!allowedKinds || !allowedKinds.has(kind)) {
            conceptKindMismatches.push(`${rec.bankItem.id}: ${cid} -> ${kind}`);
          }

          const allowedSyls = getAllowedSyllabiForSpecKind(kind);
          if (allowedSyls) {
            for (const tag of rec.bankItem.syllabi) {
              if (!allowedSyls.includes(tag.syllabus)) {
                syllabusKindExclusions.push(
                  `${rec.bankItem.id}: ${kind} on ${tag.syllabus}`,
                );
              }
            }
          }

          if (
            kind === "energy-levels" &&
            rec.bankItem.syllabi.some(
              (s) => s.syllabus === "ib" && s.level === "SL",
            )
          ) {
            const rawAtomModel =
              typeof spec?.atomModel === "string"
                ? spec.atomModel.trim().toLowerCase()
                : undefined;
            const resolvedModel =
              rawAtomModel ??
              (Array.isArray(spec?.levels) ? "custom" : "bohr-hydrogen");
            if (resolvedModel === "bohr-hydrogen") {
              energyLevelsSlFalsePositives.push(rec.bankItem.id);
            }
          }
        }
      }

      expect(totalItems).toBe(9762);
      expect(conceptKindMismatches).toEqual([]);
      expect(syllabusKindExclusions).toEqual([]);
      expect(energyLevelsSlFalsePositives).toEqual([]);
    });
  });

  describe("4. Domain Schema Prompt Contract (`export-domain-schemas.ts`)", () => {
    it("explicitly documents all 6 localized schema contracts cleanly and matches disk `domain-tool-schemas.json`", () => {
      const doc = buildDeterministicDomainToolSchemas();
      expect(doc.zeroDatasetReadsVerified).toBe(true);
      expect(doc.totalDomains).toBe(11);
      expect(doc.totalScenarioKinds).toBe(253);

      // 1. component-iv-curve enum values
      const graphsSummary = doc.domains.graphs.compactPromptSummary;
      expect(graphsSummary).toContain(
        "'ohmic-resistor'|'filament-lamp'|'led-diode'|'ntc-thermistor'|'ldr'",
      );

      // 2. al-as-si-base-fermi-estimation entryKey enum values
      const pureSummary = doc.domains["pure-calculation"].compactPromptSummary;
      expect(pureSummary).toContain("'joule'|'watt'|'volt'|'ohm'|'pascal'|'planck'|'spring-k'|'young-modulus'");
      expect(pureSummary).toContain("'sprinter-ke'|'vertical-jump-speed'|'raindrop-mass'|'car-momentum'|'classroom-air-mass'|'copper-wire-resistance'");
      expect(pureSummary).toContain("'high-prec-high-acc'|'high-prec-low-acc'|'low-prec-high-acc'|'low-prec-low-acc'");

      // 3. multi-layer-slab single-target hiddenQuantities rule
      const opticsSummary = doc.domains["optics-shm"].compactPromptSummary;
      expect(opticsSummary).toContain("hiddenQuantities MUST contain ONLY the single queried target key");

      // 4. phase-change-curve positive specificHeatGasJPerKgK rule
      const thermalSummary = doc.domains.thermal.compactPromptSummary;
      expect(thermalSummary).toContain("material.specificHeatGasJPerKgK MUST be strictly positive (> 0)");

      // 5. thermodynamic-process closed-cycle closure rule
      expect(thermalSummary).toContain("closed-cycle closure rule");
      expect(thermalSummary).toContain("initialState (P0, V0, T0)");

      // 6. energy-levels IB SL vs HL guidance
      const qnSummary = doc.domains["quantum-nuclear"].compactPromptSummary;
      expect(qnSummary).toContain("IB SL discrete-level spectra: MUST use atomModel: 'custom'");
      expect(qnSummary).toContain("atomModel: 'bohr-hydrogen' (E_n = -13.6/n^2 eV) is IB HL-only");

      // Sync check with regenerated dataset/sixthphysics-bank/domain-tool-schemas.json
      const bankSchemasPath = path.resolve(
        process.cwd(),
        "dataset/sixthphysics-bank/domain-tool-schemas.json",
      );
      if (fs.existsSync(bankSchemasPath)) {
        const onDisk = JSON.parse(
          fs.readFileSync(bankSchemasPath, "utf8"),
        ) as typeof doc;
        expect(onDisk.zeroDatasetReadsVerified).toBe(true);
        expect(onDisk.totalScenarioKinds).toBe(253);
        for (const domain of doc.domainOrder) {
          expect(onDisk.domains[domain].compactPromptSummary).toBe(
            doc.domains[domain].compactPromptSummary,
          );
        }
      }
    });
  });
});
