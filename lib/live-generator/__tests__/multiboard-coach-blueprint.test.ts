import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { getDomainAdapter } from "@/lib/bank-pipeline/domain-registry";
import type { PhysicsDomainId } from "@/lib/bank-pipeline/types";
import { formatSignificantFigures } from "@/lib/bank-pipeline/numeric-checker";
import { solveStep1Proposal } from "@/lib/benchmark/rollout-evaluator";
import { checkSyllabusAlignment } from "@/lib/benchmark/syllabus-alignment-checker";
import {
  AP2_EQUATIONS_SHEET_CONSTANTS,
  AP_PHYSICS_1_SYLLABUS,
  AP_PHYSICS_2_SYLLABUS,
  CAIE_DATA_BOOKLET_CONSTANTS,
  CAIE_PHYSICS_SYLLABUS,
  EDEXCEL_IAL_DATA_BOOKLET_CONSTANTS,
  EDEXCEL_IAL_PHYSICS_SYLLABUS,
  getCrosswalkEntry,
  getGeneratableSlices,
  getSubtopicById,
  SYLLABUS_IDS,
} from "@/lib/constants/syllabi";
import {
  buildAugmentedSystemPrompt,
  buildStep1Messages,
  ChatCompletionResult,
  ChatMessage,
  checkCoachBlueprintAdherence,
  CoachPaperBlueprint,
  CoachQuestionBlueprint,
  generatePersonalizedMockPaper,
  generateVerifiedQuestion,
  getDomainToolSchemas,
  LiveInferenceClient,
  normalizeCoachQuestionBlueprint,
  planPersonalizedCoachPaperBlueprint,
  resolveLegalDomainAndShortlistForConcept,
  resolvePromptSlice,
  resolveSyllabusSubtopicsForNodeQuery,
  writeGenerationArtifacts,
} from "@/lib/live-generator";
import { filterIndexRows } from "@/lib/sixthphysics-web/client-loader";
import {
  selectBookletEquationsForPaper,
  SYLLABUS_CONSTANTS,
} from "@/lib/sixthphysics-web/formula-reference";
import {
  buildMockPaperSession,
  getMockPresetsForSyllabus,
} from "@/lib/sixthphysics-web/mock-builder";
import {
  parseLevelQueryParam,
  parseSyllabusQueryParam,
} from "@/lib/sixthphysics-web/onboarding";
import {
  buildDefaultPaperTitle,
  formatLevelDisplay,
  generatePaperCode,
  getDefaultPresetForSyllabus,
} from "@/lib/sixthphysics-web/pdf-paper";
import { SEED_FALLBACK_MANIFEST } from "@/lib/sixthphysics-web/seed-fallback";
import type { PublicQuestionIndexRow } from "@/lib/sixthphysics-web/types";
import { solveMechanicsScenario } from "@/lib/visuals/mechanics-physics";

const BIBLE_COACH_SCHEMA_PATH = path.resolve(
  process.cwd(),
  "dataset/sixthform-physics-bible/schemas/coach_blueprint.schema.json",
);

const ALLOWED_QUESTION_BLUEPRINT_KEYS = new Set<string>([
  "schemaVersion",
  "slotId",
  "syllabus",
  "level",
  "paperSection",
  "targetNodeIds",
  "conceptId",
  "domain",
  "format",
  "totalMarks",
  "difficulty",
  "rotationMove",
  "commandWords",
  "shortlistedKinds",
  "avoidKinds",
  "avoidArchetypes",
  "avoidOpeningPhrases",
  "requireQualitativePart",
  "requireShowThatPart",
  "boundedContextHint",
  "synopticSecondaryNodeIds",
  "seed",
]);

const ALLOWED_PAPER_BLUEPRINT_KEYS = new Set<string>([
  "schemaVersion",
  "paperId",
  "syllabus",
  "level",
  "paperStyle",
  "learnerDiagnosticSummary",
  "weakNodeIds",
  "focusTopicIds",
  "targetQuestionCount",
  "targetTotalMarks",
  "durationMinutes",
  "slots",
]);

const VALID_LEVELS = new Set<string>([
  "SL",
  "HL",
  "Y12",
  "Y13",
  "IFY",
  "IFY-S1",
  "IFY-S2",
  "AS",
  "A2",
  "IAS",
  "IA2",
  "AP1",
  "AP2",
]);

function assertValidCoachQuestionBlueprintSchema(
  bp: CoachQuestionBlueprint,
  requireTopLevelSchemaVersion = false,
): void {
  for (const key of Object.keys(bp)) {
    expect(ALLOWED_QUESTION_BLUEPRINT_KEYS.has(key)).toBe(true);
  }
  if (requireTopLevelSchemaVersion) {
    expect(bp.schemaVersion).toBe("sixthphysics-coach-blueprint/1.0.0");
  }
  expect(SYLLABUS_IDS).toContain(bp.syllabus);
  expect(VALID_LEVELS.has(bp.level)).toBe(true);
  expect(bp.targetNodeIds.length).toBeGreaterThanOrEqual(1);
  expect(new Set(bp.targetNodeIds).size).toBe(bp.targetNodeIds.length);
  expect(bp.commandWords.length).toBeGreaterThanOrEqual(1);
  expect(bp.shortlistedKinds.length).toBeGreaterThanOrEqual(1);
  expect(bp.shortlistedKinds.length).toBeLessThanOrEqual(4);
  expect(new Set(bp.shortlistedKinds).size).toBe(bp.shortlistedKinds.length);
  expect(Number.isInteger(bp.totalMarks)).toBe(true);
  if (bp.format === "mcq") {
    expect(bp.totalMarks).toBe(1);
  } else {
    expect(bp.totalMarks).toBeGreaterThanOrEqual(2);
    expect(bp.totalMarks).toBeLessThanOrEqual(25);
  }
  for (const arr of [
    bp.avoidKinds ?? [],
    bp.avoidArchetypes ?? [],
    bp.avoidOpeningPhrases ?? [],
    bp.synopticSecondaryNodeIds ?? [],
  ]) {
    expect(new Set(arr).size).toBe(arr.length);
  }
  // Hard satisfiability invariant: shortlistedKinds and avoidKinds are strictly disjoint
  expect(
    bp.shortlistedKinds.every((k) => !(bp.avoidKinds ?? []).includes(k)),
  ).toBe(true);
}

function assertValidCoachPaperBlueprintSchema(
  paper: CoachPaperBlueprint,
): void {
  for (const key of Object.keys(paper)) {
    expect(ALLOWED_PAPER_BLUEPRINT_KEYS.has(key)).toBe(true);
  }
  expect(paper.schemaVersion).toBe("sixthphysics-coach-paper-blueprint/1.0.0");
  expect(SYLLABUS_IDS).toContain(paper.syllabus);
  expect(VALID_LEVELS.has(paper.level)).toBe(true);
  expect(paper.weakNodeIds.length).toBeGreaterThanOrEqual(1);
  expect(new Set(paper.weakNodeIds).size).toBe(paper.weakNodeIds.length);
  expect(new Set(paper.focusTopicIds).size).toBe(paper.focusTopicIds.length);
  expect(Number.isInteger(paper.targetQuestionCount)).toBe(true);
  expect(paper.targetQuestionCount).toBeGreaterThanOrEqual(1);
  expect(paper.targetQuestionCount).toBeLessThanOrEqual(60);
  expect(Number.isInteger(paper.targetTotalMarks)).toBe(true);
  expect(paper.targetTotalMarks).toBeGreaterThanOrEqual(1);
  expect(paper.targetTotalMarks).toBeLessThanOrEqual(200);
  expect(Number.isInteger(paper.durationMinutes)).toBe(true);
  expect(paper.durationMinutes).toBeGreaterThanOrEqual(5);
  expect(paper.durationMinutes).toBeLessThanOrEqual(240);
  expect(paper.slots.length).toBeGreaterThanOrEqual(1);
  for (const slot of paper.slots) {
    assertValidCoachQuestionBlueprintSchema(slot, false);
  }
}

describe("Phase 2 Track B — 7-Board Catalogues, Convention Gates & Extension Solvers", () => {
  it("validates CAIE 9702, Edexcel IAL WPH11-16, and AP Physics 1 & 2 Fall 2024 CED catalogues, booklet flags, and A2 MCQ boundaries", () => {
    expect(SYLLABUS_IDS).toEqual([
      "ib",
      "alevel",
      "ncuk",
      "caie",
      "edexcel-ial",
      "ap1",
      "ap2",
    ]);

    // CAIE 9702: 13 Data Sheet constants (excludes mu_0), Paper 1 MCQ assesses AS Topics 1-11 ONLY (0 A2 MCQ slices!)
    expect(CAIE_PHYSICS_SYLLABUS.levels).toEqual(["AS", "A2"]);
    expect(CAIE_PHYSICS_SYLLABUS.papers).toHaveLength(5);
    expect(CAIE_DATA_BOOKLET_CONSTANTS).toHaveLength(13);
    expect(
      CAIE_DATA_BOOKLET_CONSTANTS.some((c) => c.symbol === "μ_0"),
    ).toBe(false);

    const caieA2McqSlices = getGeneratableSlices({
      syllabus: "caie",
      level: "A2",
      format: "mcq",
    }).filter((s) => s.topicId.startsWith("caie-a2-"));
    expect(caieA2McqSlices).toHaveLength(0);

    // Unprinted CAIE must-memorize formulas have inDataBooklet: false
    const allCaieEquations = CAIE_PHYSICS_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    const findCaieEq = (id: string) =>
      allCaieEquations.find((e) => e.id === id);
    expect(findCaieEq("caie-eq-malus")?.inDataBooklet).toBe(false);
    expect(findCaieEq("caie-eq-first-law")?.inDataBooklet).toBe(false);
    expect(findCaieEq("caie-eq-capacitor-energy")?.inDataBooklet).toBe(false);
    expect(findCaieEq("caie-eq-lorentz-magnetic-force")?.inDataBooklet).toBe(
      false,
    );
    expect(findCaieEq("caie-eq-hall-voltage")?.inDataBooklet).toBe(true);

    // Edexcel IAL: includes Coulomb k_e = 8.99e9, excludes double-slit-interference & strangeness, marks E = I(R+r) and pV = 1/3 Nm<c^2> unprinted
    expect(EDEXCEL_IAL_PHYSICS_SYLLABUS.levels).toEqual(["IAS", "IA2"]);
    expect(
      EDEXCEL_IAL_DATA_BOOKLET_CONSTANTS.some(
        (c) => Math.abs(c.numericValue - 8.99e9) < 1e6,
      ),
    ).toBe(true);
    expect(
      getCrosswalkEntry("double-slit-interference")?.mappings["edexcel-ial"]
        .included,
    ).toBe(false);
    const allIalEquations = EDEXCEL_IAL_PHYSICS_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    expect(
      allIalEquations.find((e) => e.id === "ial-eq-u2-internal-resistance")
        ?.inDataBooklet,
    ).toBe(false);
    expect(
      allIalEquations.find((e) => e.id === "ial-eq-u5-kinetic-theory-pressure")
        ?.inDataBooklet,
    ).toBe(false);
    expect(
      JSON.stringify(EDEXCEL_IAL_PHYSICS_SYLLABUS.topics).toLowerCase(),
    ).not.toContain("strangeness");

    // AP Physics 1 & 2 Fall 2024 CED: AP1 has Unit 8 Fluids; AP2 excludes Fluids, AC transformers, and quantitative Malus's law
    expect(AP_PHYSICS_1_SYLLABUS.levels).toEqual(["AP1"]);
    expect(getCrosswalkEntry("fluid-drag-buoyancy")?.mappings.ap1.included).toBe(
      true,
    );
    expect(AP_PHYSICS_2_SYLLABUS.levels).toEqual(["AP2"]);
    expect(getCrosswalkEntry("fluid-drag-buoyancy")?.mappings.ap2.included).toBe(
      false,
    );
    expect(
      getCrosswalkEntry("ac-generators-transformers")?.mappings.ap2.included,
    ).toBe(false);
    const allAp2Equations = AP_PHYSICS_2_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    expect(
      allAp2Equations.find((e) => e.id === "ap2-eq-circuits-kirchhoff")
        ?.inDataBooklet,
    ).toBe(false);
    expect(
      allAp2Equations.some((e) => e.plainText.includes("cos^2")),
    ).toBe(false);
  });

  it("enforces 7-board gravity, Kelvin offset, First Law work-sign, and exclusion gates using real catalogue IDs", () => {
    // 1. ap1-fluids-bernoulli-continuity allowed ONLY on ap1 — rejected on ib and ncuk!
    const ibBernoulli = checkSyllabusAlignment({
      id: "test-ib-bernoulli",
      syllabi: [
        {
          syllabus: "ib",
          level: "SL",
          topicId: "ib-theme-a",
          subtopicId: "ib-a2-forces-momentum",
        },
      ],
      conceptId: "fluid-drag-buoyancy",
      domain: "mechanics",
      format: "structured",
      totalMarks: 6,
      scenarioSpec: { kind: "ap1-fluids-bernoulli-continuity", gravityMs2: 9.8 },
    });
    expect(ibBernoulli.aligned).toBe(false);
    expect(ibBernoulli.issues.map((i) => i.code)).not.toContain(
      "unknown-topic-id",
    );
    expect(ibBernoulli.issues.map((i) => i.code)).toContain(
      "concept-excluded-from-syllabus",
    );

    const ncukBernoulli = checkSyllabusAlignment({
      id: "test-ncuk-bernoulli",
      syllabi: [
        {
          syllabus: "ncuk",
          level: "IFY-S1",
          topicId: "ncuk-ac2",
          subtopicId: "ncuk-ac2-2",
        },
      ],
      conceptId: "fluid-drag-buoyancy",
      domain: "mechanics",
      format: "structured",
      totalMarks: 6,
      scenarioSpec: {
        kind: "ap1-fluids-bernoulli-continuity",
        gravityMs2: 9.81,
      },
    });
    expect(ncukBernoulli.aligned).toBe(false);
    expect(ncukBernoulli.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
      "concept-excluded-from-syllabus",
    ]);

    // 2. CAIE rejects g = 9.8 and solidus g = 10 m/s^2, rejects transformers, HR diagrams, and Stokes' law
    const caieBadG = checkSyllabusAlignment({
      id: "test-caie-g98",
      syllabi: [
        {
          syllabus: "caie",
          level: "AS",
          topicId: "caie-as-measurement-mechanics",
          subtopicId: "caie-t02-kinematics",
        },
      ],
      conceptId: "kinematics-suvat",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      scenarioSpec: { kind: "suvat-motion", gravityMs2: 9.8 },
    });
    expect(caieBadG.aligned).toBe(false);
    expect(caieBadG.issues.map((i) => i.code)).toEqual([
      "gravity-convention-mismatch",
    ]);

    const caieSolidusG10 = checkSyllabusAlignment({
      id: "test-caie-g10-solidus",
      syllabi: [
        {
          syllabus: "caie",
          level: "AS",
          topicId: "caie-as-measurement-mechanics",
          subtopicId: "caie-t02-kinematics",
        },
      ],
      conceptId: "kinematics-suvat",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      stem: "A stone is dropped from rest. Take g = 10 m/s^2.",
    });
    expect(caieSolidusG10.aligned).toBe(false);
    expect(caieSolidusG10.issues.map((i) => i.code)).toEqual([
      "gravity-convention-mismatch",
    ]);

    const caieTransformer = checkSyllabusAlignment({
      id: "test-caie-tx",
      syllabi: [
        {
          syllabus: "caie",
          level: "A2",
          topicId: "caie-a2-fields-electromagnetism",
          subtopicId: "caie-t20-t21-magnetism-induction-ac",
        },
      ],
      conceptId: "ac-generators-transformers",
      domain: "em-induction",
      format: "structured",
      totalMarks: 6,
      stem: "An ideal step-down transformer has primary turns Np = 1200 and secondary turns Ns = 60.",
    });
    expect(caieTransformer.aligned).toBe(false);
    expect(caieTransformer.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
    ]);

    const caieHrRejected = checkSyllabusAlignment({
      id: "test-caie-hr",
      syllabi: [
        {
          syllabus: "caie",
          level: "A2",
          topicId: "caie-a2-quantum-nuclear-medical-astro",
          subtopicId: "caie-t25-astronomy-cosmology",
        },
      ],
      conceptId: "stellar-radiation-hr-diagram",
      domain: "grav-astro",
      format: "structured",
      totalMarks: 6,
      scenarioSpec: { kind: "hr-diagram" },
      stem: "Figure 1 shows a Hertzsprung-Russell diagram of main-sequence stars.",
    });
    expect(caieHrRejected.aligned).toBe(false);
    expect(
      caieHrRejected.issues.every(
        (i) => i.code === "concept-excluded-from-syllabus",
      ),
    ).toBe(true);

    // 3. Kelvin offset: NCUK allows 273.2; CAIE rejects 273.2 AND rejects numerical "+ 273"; IB non-thermal "+ 273.2 m" does NOT false-positive!
    const ncukKelvinOk = checkSyllabusAlignment({
      id: "test-ncuk-kelvin",
      syllabi: [
        {
          syllabus: "ncuk",
          level: "IFY-S1",
          topicId: "ncuk-ac3",
          subtopicId: "ncuk-ac3-4",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal",
      format: "mcq",
      totalMarks: 1,
      workedSolution: "Convert temperature: T = 25.0 + 273.2 = 298.2 K.",
    });
    expect(ncukKelvinOk.aligned).toBe(true);

    const ibNonThermal2732Ok = checkSyllabusAlignment({
      id: "test-ib-kinematics-2732",
      syllabi: [
        {
          syllabus: "ib",
          level: "SL",
          topicId: "ib-theme-a",
          subtopicId: "ib-a1-kinematics",
        },
      ],
      conceptId: "kinematics-suvat",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      workedSolution: "Total displacement s = 120.0 + 273.2 = 393.2 m.",
    });
    expect(ibNonThermal2732Ok.aligned).toBe(true);

    const caieBadKelvin2732 = checkSyllabusAlignment({
      id: "test-caie-kelvin-2732",
      syllabi: [
        {
          syllabus: "caie",
          level: "A2",
          topicId: "caie-a2-circular-grav-thermal-oscillations",
          subtopicId: "caie-t14-t15-t16-thermal-gases-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal",
      format: "structured",
      totalMarks: 4,
      workedSolution: "Convert temperature: T = 25.0 + 273.2 = 298.2 K.",
    });
    expect(caieBadKelvin2732.aligned).toBe(false);
    expect(caieBadKelvin2732.issues.map((i) => i.code)).toEqual([
      "kelvin-convention-mismatch",
    ]);

    const caieBadIntegerKelvin = checkSyllabusAlignment({
      id: "test-caie-kelvin-int",
      syllabi: [
        {
          syllabus: "caie",
          level: "A2",
          topicId: "caie-a2-circular-grav-thermal-oscillations",
          subtopicId: "caie-t14-t15-t16-thermal-gases-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal",
      format: "structured",
      totalMarks: 4,
      workedSolution: "T = 25 °C + 273 = 298 K.",
    });
    expect(caieBadIntegerKelvin.aligned).toBe(false);
    expect(caieBadIntegerKelvin.issues.map((i) => i.code)).toEqual([
      "kelvin-convention-mismatch",
    ]);

    // 4. First Law sign convention & dual-tag collision guard + Edexcel IAL exclusion
    const ibWrongFirstLaw = checkSyllabusAlignment({
      id: "test-ib-first-law",
      syllabi: [
        {
          syllabus: "ib",
          level: "HL",
          topicId: "ib-theme-b",
          subtopicId: "ib-b4-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-pv-cycles",
      domain: "thermal",
      format: "structured",
      totalMarks: 6,
      workedSolution:
        "Using ΔU = Q + W where W is the work done on the gas, ΔU = 500 + (-200) = 300 J.",
    });
    expect(ibWrongFirstLaw.aligned).toBe(false);
    expect(ibWrongFirstLaw.issues.map((i) => i.code)).toEqual([
      "first-law-sign-mismatch",
    ]);

    const dualTagFirstLawCollision = checkSyllabusAlignment({
      id: "test-dual-ib-ncuk-first-law",
      syllabi: [
        {
          syllabus: "ib",
          level: "HL",
          topicId: "ib-theme-b",
          subtopicId: "ib-b4-thermodynamics",
        },
        {
          syllabus: "ncuk",
          level: "IFY-S1",
          topicId: "ncuk-ac3",
          subtopicId: "ncuk-ac3-4",
        },
      ],
      conceptId: "ideal-gas-pv-cycles",
      domain: "thermal",
      format: "structured",
      totalMarks: 6,
      workedSolution:
        "Using ΔU = Q + W where W = -PΔV is the work done on the gas.",
    });
    expect(dualTagFirstLawCollision.aligned).toBe(false);
    expect(dualTagFirstLawCollision.issues.map((i) => i.code)).toContain(
      "first-law-sign-mismatch",
    );

    const ap2WrongFirstLaw = checkSyllabusAlignment({
      id: "test-ap2-first-law",
      syllabi: [
        {
          syllabus: "ap2",
          level: "AP2",
          topicId: "ap2-u9-thermodynamics-experimental",
          subtopicId: "ap2-9-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-pv-cycles",
      domain: "thermal",
      format: "structured",
      totalMarks: 6,
      workedSolution:
        "Using Q = ΔU + W where W is the work done by the gas, ΔU = Q - W.",
    });
    expect(ap2WrongFirstLaw.aligned).toBe(false);
    expect(ap2WrongFirstLaw.issues.map((i) => i.code)).toEqual([
      "first-law-sign-mismatch",
    ]);

    const ialFirstLawRejected = checkSyllabusAlignment({
      id: "test-ial-first-law",
      syllabi: [
        {
          syllabus: "edexcel-ial",
          level: "IA2",
          topicId: "ial-wph15-thermo-radiation-oscillations-cosmology",
          subtopicId: "ial-u5-thermal-kinetic-theory",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal",
      format: "structured",
      totalMarks: 6,
      workedSolution: "Applying Q = ΔU + W to the gas expansion...",
    });
    expect(ialFirstLawRejected.aligned).toBe(false);
    expect(ialFirstLawRejected.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
    ]);

    const ialTransformerRejected = checkSyllabusAlignment({
      id: "test-ial-tx",
      syllabi: [
        {
          syllabus: "edexcel-ial",
          level: "IA2",
          topicId: "ial-wph14-further-mechanics-fields-particles",
          subtopicId: "ial-u4-further-mechanics-fields",
        },
      ],
      conceptId: "electromagnetic-induction-faraday-lenz",
      domain: "em-induction",
      format: "structured",
      totalMarks: 6,
      stem: "A 230 V r.m.s. mains supply feeds an ideal step-down transformer.",
    });
    expect(ialTransformerRejected.aligned).toBe(false);
    expect(ialTransformerRejected.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
    ]);

    // 5. AP1 rejects Young modulus; AP2 rejects transformers and quantitative Malus's law
    const ap1YoungRejected = checkSyllabusAlignment({
      id: "test-ap1-ym",
      syllabi: [
        {
          syllabus: "ap1",
          level: "AP1",
          topicId: "ap1-u2-dynamics-gravitation",
          subtopicId: "ap1-2-forces-circular-gravitation",
        },
      ],
      conceptId: "elasticity-young-modulus",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      stem: "Calculate the Young's modulus and tensile stress of the steel wire.",
    });
    expect(ap1YoungRejected.aligned).toBe(false);
    expect(ap1YoungRejected.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
    ]);

    const ap2MalusRejected = checkSyllabusAlignment({
      id: "test-ap2-malus",
      syllabi: [
        {
          syllabus: "ap2",
          level: "AP2",
          topicId: "ap2-u12-u13-u14-magnetism-optics-waves",
          subtopicId: "ap2-14-waves-sound-physical-optics",
        },
      ],
      conceptId: "progressive-waves-polarization",
      domain: "waves",
      format: "mcq",
      totalMarks: 1,
      workedSolution: "By Malus's law, I = I_0 cos^2(30°).",
    });
    expect(ap2MalusRejected.aligned).toBe(false);
    expect(ap2MalusRejected.issues.map((i) => i.code)).toEqual([
      "concept-excluded-from-syllabus",
    ]);
  });

  it("enforces cart-collision zero-KE/1D-pass-through guards, extension solver NaN/overflow guards, and SVG zero-leakage", () => {
    // 1. cart-collision: rejects KE creation (including from rest 0 J -> 50 J!) AND 1D pass-through
    expect(() =>
      solveMechanicsScenario({
        kind: "cart-collision",
        massXKg: 2,
        massYKg: 2,
        initialXMs: 0,
        initialYMs: 0,
        finalYMs: 5,
      }),
    ).toThrow(/passive collision.*cannot create kinetic energy/i);

    expect(() =>
      solveMechanicsScenario({
        kind: "cart-collision",
        massXKg: 2,
        massYKg: 2,
        initialXMs: 4,
        initialYMs: 0,
        finalYMs: 1, // finalXMs = 3 > finalYMs = 1 (pass-through!)
      }),
    ).toThrow(/passive collision.*cannot pass through/i);

    const validCollision = solveMechanicsScenario({
      kind: "cart-collision",
      massXKg: 2,
      massYKg: 2,
      initialXMs: 4,
      initialYMs: 0,
      finalYMs: 3,
    });
    expect(validCollision.finalXMs).toBeCloseTo(1, 6);

    // 2. ap1-fluids-bernoulli-continuity: zero leakage when pressureDifferencePa or pressure2Pa is hidden + v2 <= 120 bound
    const mechAdapter = getDomainAdapter("mechanics");
    const fluidSpec = {
      kind: "ap1-fluids-bernoulli-continuity",
      fluidDensityKgM3: 1000,
      area1M2: 0.012,
      area2M2: 0.004,
      speed1Ms: 1.5,
      pressure1Pa: 180_000,
      height1M: 0,
      height2M: 1.2,
      gravityMs2: 9.8,
    };
    expect(mechAdapter.validateScenario(fluidSpec).valid).toBe(true);
    const fluidOut = mechAdapter.solveScenario(fluidSpec);
    expect(fluidOut.publicNumbers).toEqual([]);

    const svgDiffHidden = mechAdapter.renderSvg!(fluidSpec, {
      hiddenQuantities: ["pressureDifferencePa"],
    });
    expect(svgDiffHidden?.svgMarkup).toContain("P₂ = ?");
    expect(svgDiffHidden?.svgMarkup).not.toContain("159.2");
    expect(svgDiffHidden?.svgMarkup).toContain("v₂ = ?");

    const svgP2Hidden = mechAdapter.renderSvg!(fluidSpec, {
      hiddenQuantities: ["pressure2Pa"],
    });
    expect(svgP2Hidden?.svgMarkup).toContain("v₂ = ?");
    expect(svgP2Hidden?.svgMarkup).toContain("P₂ = ?");

    expect(
      mechAdapter.validateScenario({
        ...fluidSpec,
        area1M2: 1.0,
        area2M2: 0.001,
        speed1Ms: 5,
        pressure1Pa: 5_000_000,
      }).valid,
    ).toBe(false);

    // Verify hidden input scalar on ap1-fluids-bernoulli-continuity passes solveStep1Proposal without whitelisting hidden scalar
    const step1Fluid = solveStep1Proposal({
      id: "test-fluid-step1",
      domain: "mechanics",
      assistantStep1Raw: JSON.stringify({
        action: "solve_and_render_scenario",
        domain: "mechanics",
        scenarioSpec: fluidSpec,
        hiddenQuantities: ["pressureDifferencePa"],
        questionPlan: { targetSummary: "Find pressure difference" },
      }),
    });
    expect(step1Fluid.valid).toBe(true);

    // 3. caie-p3-p5-uncertainty-validity: rejects overflow & masks m_best when gradientPercentageUncertainty is hidden
    const graphsAdapter = getDomainAdapter("graphs");
    expect(
      graphsAdapter.validateScenario({
        kind: "caie-p3-p5-uncertainty-validity",
        x1: 1e-100,
        y1: 1,
        x2: 1,
        y2: 2,
        exponentN: 5,
        ySampleValue: 1.6,
        ySampleAbsUncertainty: 0.05,
        bestGradient: 0.5,
        worstGradient: 0.55,
      }).valid,
    ).toBe(false);

    const caieSpec = {
      kind: "caie-p3-p5-uncertainty-validity",
      x1: 0.25,
      y1: 1.0,
      x2: 0.64,
      y2: 1.64,
      exponentN: 0.5,
      criterionPercent: 10,
      ySampleValue: 1.64,
      ySampleAbsUncertainty: 0.05,
      bestGradient: 0.502,
      worstGradient: 0.462,
    };
    const caieSvgPctHidden = graphsAdapter.renderSvg!(caieSpec, {
      hiddenQuantities: ["gradientPercentageUncertainty"],
    });
    expect(caieSvgPctHidden?.svgMarkup).not.toContain("0.502");
    expect(caieSvgPctHidden?.publicNumbers).toEqual([]);

    // 4. ap-eda-qqt-linearization: rejects flat Y values & renders negative/zero X values without NaN
    expect(
      graphsAdapter.validateScenario({
        kind: "ap-eda-qqt-linearization",
        transformedXValues: [1, 2, 3],
        transformedYValues: [5, 5, 5],
        slopeToConstantFactor: 10,
        constantExtractionMode: "divide-factor-by-slope",
        qqtScaleFactorX: 4,
        qqtExponentPower: 1,
        qqtBaselineOutput: 2,
      }).valid,
    ).toBe(false);

    const negXSpec = {
      kind: "ap-eda-qqt-linearization",
      transformedXValues: [-2, -1, 0],
      transformedYValues: [1, 2, 3],
      slopeToConstantFactor: 1,
      constantExtractionMode: "multiply",
      qqtScaleFactorX: 2,
      qqtExponentPower: 1,
      qqtBaselineOutput: 1.5,
    };
    expect(graphsAdapter.validateScenario(negXSpec).valid).toBe(true);
    const negXSvg = graphsAdapter.renderSvg!(negXSpec);
    expect(negXSvg?.svgMarkup).not.toContain("NaN");
    expect(negXSvg?.svgMarkup).not.toContain("Infinity");
  });
});

describe("Phase 2 Track B — Coach Blueprint Hard Gate, Schema Conformance & Disjoint Paper Planner", () => {
  it("validates CoachQuestionBlueprint & CoachPaperBlueprint strictly against coach_blueprint.schema.json across all 7 boards + rejects invalid bounds", () => {
    const schemas = getDomainToolSchemas();

    if (fs.existsSync(BIBLE_COACH_SCHEMA_PATH)) {
      const schemaDoc = JSON.parse(
        fs.readFileSync(BIBLE_COACH_SCHEMA_PATH, "utf8"),
      ) as {
        $defs: {
          CoachQuestionBlueprint: { additionalProperties: boolean };
          CoachPaperBlueprint: { additionalProperties: boolean };
        };
      };
      expect(
        schemaDoc.$defs.CoachQuestionBlueprint.additionalProperties,
      ).toBe(false);
      expect(schemaDoc.$defs.CoachPaperBlueprint.additionalProperties).toBe(
        false,
      );
    }

    // Duplicate arrays are deduplicated & zero extra runtime keys are emitted
    const normalized = normalizeCoachQuestionBlueprint(
      {
        syllabus: "ncuk",
        level: "IFY-S1",
        targetNodeIds: ["AC3.3", "ncuk-ac3-3"],
        domain: "thermal",
        conceptId: "specific-heat-latent-heat",
        format: "structured",
        totalMarks: 6,
        shortlistedKinds: ["calorimetry-mixing", "calorimetry-mixing"],
        avoidKinds: ["phase-change-curve", "phase-change-curve"],
        avoidArchetypes: ["arch-1", "arch-1"],
        synopticSecondaryNodeIds: ["ncuk-ac3-4", "ncuk-ac3-4"],
        seed: 42,
      },
      schemas,
    );
    assertValidCoachQuestionBlueprintSchema(normalized, true);
    expect(normalized.shortlistedKinds).toEqual(["calorimetry-mixing"]);
    expect(normalized.avoidKinds).toEqual(["phase-change-curve"]);

    // Invalid bounds are deterministically rejected
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ncuk",
          targetNodeIds: ["AC3.3"],
          format: "structured",
          totalMarks: -5,
        },
        schemas,
      ),
    ).toThrow();
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ncuk",
          targetNodeIds: ["AC3.3"],
          format: "structured",
          totalMarks: 0,
        },
        schemas,
      ),
    ).toThrow();
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ncuk",
          targetNodeIds: ["AC3.3"],
          format: "structured",
          totalMarks: 26,
        },
        schemas,
      ),
    ).toThrow();
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ncuk",
          targetNodeIds: ["AC3.3"],
          format: "mcq",
          totalMarks: 4,
        },
        schemas,
      ),
    ).toThrow();
    expect(() =>
      planPersonalizedCoachPaperBlueprint(
        {
          syllabus: "ncuk",
          weakNodeIds: ["AC3.3"],
          questionCount: 4,
          mcqCount: 0,
          structuredCount: 0,
        },
        schemas,
      ),
    ).toThrow();
    expect(() =>
      planPersonalizedCoachPaperBlueprint(
        {
          syllabus: "ncuk",
          weakNodeIds: ["NONEXISTENT-NODE-999"],
          questionCount: 4,
        },
        schemas,
      ),
    ).toThrow(/matched any subtopic/i);

    // Validate full planned paper blueprints across all 7 boards
    const boardWeakQueries: ReadonlyArray<[typeof SYLLABUS_IDS[number], string]> = [
      ["ib", "ib-a2-forces-momentum"],
      ["alevel", "AQA-3.4.1"],
      ["ncuk", "AC3.3"],
      ["caie", "caie-t02-kinematics"],
      ["edexcel-ial", "WPH11.1"],
      ["ap1", "ap1-8-fluids"],
      ["ap2", "ap2-9-thermodynamics"],
    ];
    for (const [syllabus, weakNode] of boardWeakQueries) {
      const planned = planPersonalizedCoachPaperBlueprint(
        {
          syllabus,
          weakNodeIds: [weakNode],
          questionCount: 6,
          seed: 2026,
        },
        schemas,
      );
      assertValidCoachPaperBlueprintSchema(planned);
    }
  });

  it("hard-gates generateVerifiedQuestion so Coach Blueprint violations return verified: false and surface all 5 issue codes", async () => {
    const thermalAdapter = getDomainAdapter("thermal");
    const sampledCalorimetry = thermalAdapter.sampleScenario!(
      7,
      "calorimetry-mixing",
    );
    const solvedCalorimetry = thermalAdapter.solveScenario(sampledCalorimetry);
    const sampledKeySet = new Set(Object.keys(sampledCalorimetry));
    const hiddenKey =
      Object.entries(solvedCalorimetry.quantities).find(
        ([k, v]) =>
          !sampledKeySet.has(k) &&
          typeof v === "number" &&
          Number.isFinite(v) &&
          v !== 0,
      )?.[0] ?? "finalTempC";

    const rogueClient: LiveInferenceClient = {
      backend: "ollama",
      model: "rogue-model",
      async chat(
        messages: readonly ChatMessage[],
      ): Promise<ChatCompletionResult> {
        const last = messages[messages.length - 1]!;
        if (last.role === "user") {
          return {
            text: JSON.stringify({
              action: "solve_and_render_scenario",
              domain: "thermal",
              scenarioSpec: {
                ...sampledCalorimetry,
                kind: "calorimetry-mixing",
              },
              hiddenQuantities: [hiddenKey],
              questionPlan: {
                targetSummary: `Calculate ${hiddenKey}`,
              },
            }),
            latencyMs: 3,
            model: "rogue-model",
            backend: "ollama",
          };
        }
        const receipt = JSON.parse(last.content) as {
          formattedQuantities3sf: Record<string, string>;
        };
        const ans = receipt.formattedQuantities3sf[hiddenKey];
        return {
          text: JSON.stringify({
            format: "structured",
            difficulty: "standard",
            stem: "A metal block is heated in a water bath and transferred into an insulated calorimeter.",
            parts: [
              {
                partId: "a",
                prompt: `Calculate the value of ${hiddenKey}.`,
                marks: 4,
                targetMode: "quantitative",
                targetQuantityKey: hiddenKey,
                expectedAnswer: `${ans} units`,
                workingSteps: [
                  `Equating thermal energy transfer yields ${hiddenKey} = ${ans} units.`,
                ],
              },
            ],
            workedSolution: `Thermal energy conservation gives ${hiddenKey} = ${ans} units.`,
            markScheme: [
              {
                code: "M1",
                partId: "a",
                criterion: "Equates thermal energy lost and gained.",
                marks: 2,
              },
              {
                code: "A1",
                partId: "a",
                criterion: `Obtains ${ans} units.`,
                marks: 2,
              },
            ],
            totalMarks: 4,
          }),
          latencyMs: 3,
          model: "rogue-model",
          backend: "ollama",
        };
      },
    };

    const rogueRes = await generateVerifiedQuestion(
      {
        syllabus: "ncuk",
        level: "IFY-S1",
        format: "structured",
        maxRetries: 0,
        coachBlueprint: {
          syllabus: "ncuk",
          level: "IFY-S1",
          targetNodeIds: ["ncuk-ac3-3"],
          domain: "thermal",
          conceptId: "specific-heat-latent-heat",
          format: "structured",
          totalMarks: 4,
          rotationMove: "show_that",
          shortlistedKinds: ["phase-change-curve"],
          avoidKinds: ["calorimetry-mixing"],
          avoidOpeningPhrases: ["a metal block is heated"],
          requireShowThatPart: true,
          requireQualitativePart: true,
          seed: 55,
        },
      },
      rogueClient,
    );

    expect(rogueRes.evaluation.endToEndVerified).toBe(true);
    expect(rogueRes.verified).toBe(false);
    expect(rogueRes.questionPackage?.verified).toBe(false);
    const joinedIssues = (rogueRes.blueprintIssues ?? []).join(" | ");
    expect(joinedIssues).toContain("coach-avoid-kind-violated");
    expect(joinedIssues).toContain("coach-shortlist-violated");
    expect(joinedIssues).toContain("coach-opening-phrase-collision");
    expect(joinedIssues).toContain("coach-missing-show-that-part");
    expect(joinedIssues).toContain("coach-missing-qualitative-part");
  });

  it("cuts system prompt schema bloat by >55%, synchronizes request.shortlistedKinds, and guarantees 10-slot disjointness", async () => {
    const schemas = getDomainToolSchemas();

    const legacySlice = resolvePromptSlice({
      syllabus: "ncuk",
      level: "IFY-S1",
      domain: "thermal",
      conceptId: "specific-heat-latent-heat",
      format: "mcq",
      seed: 101,
    });
    const [legacySys, legacyUser] = buildStep1Messages(legacySlice, schemas);
    expect(legacySys.content).toBe(
      buildAugmentedSystemPrompt("thermal", undefined, schemas),
    );
    expect(Object.keys(JSON.parse(legacyUser.content))).toEqual([
      "task",
      "syllabi",
      "domain",
      "conceptId",
      "templateArchetype",
      "visualFamily",
      "format",
      "difficulty",
      "totalMarks",
      "seed",
    ]);

    // Synchronized shortlist validation (TRB-MED-01)
    expect(() =>
      resolvePromptSlice({
        syllabus: "ncuk",
        level: "IFY-S1",
        domain: "thermal",
        conceptId: "specific-heat-latent-heat",
        format: "mcq",
        shortlistedKinds: ["al-a2-continuous-flow-calorimetry"], // illegal on NCUK!
      }),
    ).toThrow(/None of request\.shortlistedKinds/i);

    const syncedSlice = resolvePromptSlice({
      syllabus: "ncuk",
      format: "mcq",
      shortlistedKinds: ["phase-change-curve"],
      coachBlueprint: {
        syllabus: "ncuk",
        level: "IFY-S1",
        targetNodeIds: ["AC3.3"],
        domain: "thermal",
        conceptId: "specific-heat-latent-heat",
        format: "mcq",
        shortlistedKinds: ["calorimetry-mixing"],
        seed: 410303,
      },
    });
    expect(syncedSlice.shortlistedKinds).toEqual(["phase-change-curve"]);
    expect(syncedSlice.coachBlueprint?.shortlistedKinds).toEqual([
      "phase-change-curve",
    ]);

    const [coachSys] = buildStep1Messages(syncedSlice, schemas);
    expect(coachSys.content.length).toBeLessThan(legacySys.content.length * 0.45);

    // 10-slot NCUK AC3.3 and 6-slot AP1 ap1-8-fluids disjointness check (TRB-CRIT-03)
    const paperPlan = planPersonalizedCoachPaperBlueprint(
      {
        syllabus: "ncuk",
        weakNodeIds: ["AC3.3"],
        focusTopicIds: ["AC3"],
        questionCount: 10,
        mcqCount: 4,
        structuredCount: 6,
        seed: 20260425,
      },
      schemas,
    );
    assertValidCoachPaperBlueprintSchema(paperPlan);
    for (const slot of paperPlan.slots) {
      expect(
        slot.shortlistedKinds.every((k) => !(slot.avoidKinds ?? []).includes(k)),
      ).toBe(true);
    }

    const ap1FluidsPlan = planPersonalizedCoachPaperBlueprint(
      {
        syllabus: "ap1",
        weakNodeIds: ["ap1-8-fluids"],
        questionCount: 6,
        mcqCount: 2,
        structuredCount: 4,
        seed: 123,
      },
      schemas,
    );
    assertValidCoachPaperBlueprintSchema(ap1FluidsPlan);
    for (const slot of ap1FluidsPlan.slots) {
      expect(
        slot.shortlistedKinds.every((k) => !(slot.avoidKinds ?? []).includes(k)),
      ).toBe(true);
    }

    // End-to-end 2-slot execution
    const miniPlan = planPersonalizedCoachPaperBlueprint(
      {
        syllabus: "ncuk",
        weakNodeIds: ["AC3.3"],
        focusTopicIds: ["AC3"],
        questionCount: 2,
        mcqCount: 1,
        structuredCount: 1,
        seed: 777,
      },
      schemas,
    );

    let slotCallIdx = 0;
    const distinctOpenings = [
      "Inside an insulated copper calorimeter beaker,",
      "During a benchtop thermal calibration test,",
    ];
    const client: LiveInferenceClient = {
      backend: "ollama",
      model: "mock-coach-model",
      async chat(
        messages: readonly ChatMessage[],
      ): Promise<ChatCompletionResult> {
        const lastMsg = messages[messages.length - 1]!;
        if (lastMsg.role === "user") {
          slotCallIdx += 1;
          const userObj = JSON.parse(lastMsg.content.split("\n\n")[0]!) as {
            domain: string;
            coachBlueprint: { shortlistedKinds: string[] };
          };
          const chosenKind = userObj.coachBlueprint.shortlistedKinds[0]!;
          const adapter = getDomainAdapter(userObj.domain as "thermal");
          const sampled = adapter.sampleScenario!(100 + slotCallIdx, chosenKind);
          const solved = adapter.solveScenario(sampled);
          const sampledKeys = new Set(Object.keys(sampled));
          const firstNumericEntry =
            Object.entries(solved.quantities).find(
              ([k, v]) =>
                !sampledKeys.has(k) &&
                typeof v === "number" &&
                Number.isFinite(v) &&
                v !== 0,
            ) ??
            Object.entries(solved.quantities).find(
              ([, v]) => typeof v === "number" && Number.isFinite(v) && v !== 0,
            )!;
          return {
            text: JSON.stringify({
              action: "solve_and_render_scenario",
              domain: userObj.domain,
              scenarioSpec: { ...sampled, kind: chosenKind },
              hiddenQuantities: [firstNumericEntry[0]],
              questionPlan: {
                targetSummary: `Solve for ${firstNumericEntry[0]}`,
              },
            }),
            latencyMs: 5,
            model: "mock-coach-model",
            backend: "ollama",
          };
        }

        const userMsg = messages.find((m) => m.role === "user")!;
        const userObj = JSON.parse(userMsg.content.split("\n\n")[0]!) as {
          format: "mcq" | "structured";
          difficulty: string;
          totalMarks: number;
          coachBlueprint: {
            slotId: string;
            requireShowThatPart?: boolean;
          };
        };
        const toolObj = JSON.parse(lastMsg.content) as {
          verifiedQuantities: Record<string, number | string>;
          formattedQuantities3sf: Record<string, string>;
          hiddenQuantities: string[];
        };
        const targetKey = toolObj.hiddenQuantities[0]!;
        const rawVal = Number(toolObj.verifiedQuantities[targetKey]);
        const ans3sf =
          toolObj.formattedQuantities3sf[targetKey] ??
          formatSignificantFigures(rawVal, 3);
        const opening =
          userObj.coachBlueprint.slotId === "q01"
            ? distinctOpenings[0]!
            : distinctOpenings[1]!;

        if (userObj.format === "mcq") {
          const d1 = formatSignificantFigures(rawVal * 1.5 + 1.1, 3);
          const d2 = formatSignificantFigures(rawVal * 0.5 + 0.3, 3);
          const d3 = formatSignificantFigures(rawVal * 2.2 + 2.7, 3);
          return {
            text: JSON.stringify({
              format: "mcq",
              difficulty: userObj.difficulty,
              stem: `${opening} a laboratory sample undergoes an energy transfer. Calculate the magnitude of ${targetKey}.`,
              options: [
                { label: "A", text: `${ans3sf} units`, isCorrect: true },
                {
                  label: "B",
                  text: `${d1} units`,
                  isCorrect: false,
                  distractorRationale:
                    "Multiplies by 1.5 instead of using the exact energy balance.",
                },
                {
                  label: "C",
                  text: `${d2} units`,
                  isCorrect: false,
                  distractorRationale:
                    "Halves the thermal capacity factor erroneously.",
                },
                {
                  label: "D",
                  text: `${d3} units`,
                  isCorrect: false,
                  distractorRationale:
                    "Omits the temperature conversion term.",
                },
              ],
              correctOptionIndex: 0,
              workedSolution: `Substituting the verified quantities yields ${targetKey} = ${ans3sf} units.`,
              markScheme: [
                {
                  code: "A1",
                  criterion: `Evaluates ${targetKey} = ${ans3sf} units.`,
                  marks: 1,
                },
              ],
              totalMarks: 1,
            }),
            latencyMs: 5,
            model: "mock-coach-model",
            backend: "ollama",
          };
        }

        const calcMarks = Math.max(2, userObj.totalMarks - 2);
        const qualMarks = userObj.totalMarks - calcMarks;
        const partAPrompt = userObj.coachBlueprint.requireShowThatPart
          ? `Show that the magnitude of ${targetKey} is approximately ${ans3sf} units.`
          : `Calculate the magnitude of ${targetKey}.`;
        return {
          text: JSON.stringify({
            format: "structured",
            difficulty: userObj.difficulty,
            stem: `${opening} a student records measurements for a thermal system.`,
            parts: [
              {
                partId: "a",
                prompt: partAPrompt,
                marks: calcMarks,
                targetMode: "quantitative",
                targetQuantityKey: targetKey,
                expectedAnswer: `${ans3sf} units`,
                workingSteps: [
                  `Substitute given measurements to evaluate ${targetKey} = ${ans3sf} units.`,
                ],
              },
              {
                partId: "b",
                prompt:
                  "Explain why thermal insulation reduces systematic energy loss to the surroundings.",
                marks: qualMarks,
                targetMode: "qualitative",
                expectedAnswer:
                  "Insulation reduces the rate of thermal conduction and convection to surrounding air.",
                workingSteps: [
                  "Thermal insulation lowers the rate of heat transfer by conduction and convection to surrounding air.",
                ],
              },
            ],
            workedSolution: `(a) Direct substitution gives ${targetKey} = ${ans3sf} units. (b) Thermal insulation lowers heat transfer to the surroundings.`,
            markScheme: [
              {
                code: "M1",
                partId: "a",
                criterion:
                  "Substitutes given quantities into governing thermal relation.",
                marks: 1,
              },
              {
                code: "A1",
                partId: "a",
                criterion: `Obtains ${ans3sf} units.`,
                marks: calcMarks - 1,
              },
              {
                code: "B1",
                partId: "b",
                criterion:
                  "Explains reduced rate of conduction/convection heat loss to surroundings.",
                marks: qualMarks,
              },
            ],
            totalMarks: userObj.totalMarks,
          }),
          latencyMs: 5,
          model: "mock-coach-model",
          backend: "ollama",
        };
      },
    };

    const paperRes = await generatePersonalizedMockPaper(miniPlan, client);
    expect(paperRes.verifiedSlotCount).toBe(2);
    expect(paperRes.adherentSlotCount).toBe(2);
    assertValidCoachPaperBlueprintSchema(paperRes.blueprint);
    const slot1UsedKind = String(
      paperRes.slots[0]?.result.questionPackage?.scenarioSpec.kind,
    );
    expect(paperRes.slots[1]?.slot.avoidKinds).toContain(slot1UsedKind);
    expect(
      paperRes.slots[1]!.slot.shortlistedKinds.every(
        (k) => !(paperRes.slots[1]!.slot.avoidKinds ?? []).includes(k),
      ),
    ).toBe(true);

    const badAdherence = checkCoachBlueprintAdherence({
      blueprint: paperRes.slots[1]!.slot,
      scenarioSpec: { kind: slot1UsedKind },
      stem: "Inside an insulated copper calorimeter beaker, another test runs.",
    });
    expect(badAdherence.adherent).toBe(false);
  });

  it("verifies 7-board web helpers (level query parsing, booklet level filtering, KaTeX constants, PDF presets/codes, cumulative filterIndexRows, and bounded mock-builder mark budgets)", () => {
    expect(parseSyllabusQueryParam("caie-9702")).toBe("caie");
    expect(parseSyllabusQueryParam("ial")).toBe("edexcel-ial");
    expect(parseSyllabusQueryParam("ap1")).toBe("ap1");
    expect(parseSyllabusQueryParam("ap-physics-2")).toBe("ap2");

    expect(parseLevelQueryParam("caie", "AS")).toBe("AS");
    expect(parseLevelQueryParam("caie", "A2")).toBe("A2");
    expect(parseLevelQueryParam("edexcel-ial", "IAS")).toBe("IAS");
    expect(parseLevelQueryParam("edexcel-ial", "IA2")).toBe("IA2");
    expect(parseLevelQueryParam("ap1", "AP1")).toBe("AP1");
    expect(parseLevelQueryParam("ap2", "AP2")).toBe("AP2");

    // CAIE AS booklet selection never leaks A2 equations
    const caieAsGroups = selectBookletEquationsForPaper("caie", "AS", [
      "caie-as-measurement-mechanics",
      "caie-a2-fields-electromagnetism",
    ]);
    const leakedA2Eqs = caieAsGroups.flatMap((g) =>
      g.equations.filter((e) => e.level === "A2"),
    );
    expect(leakedA2Eqs).toHaveLength(0);

    // Edexcel IAL IAS booklet selection never leaks IA2 equations
    const ialIasGroups = selectBookletEquationsForPaper("edexcel-ial", "IAS", [
      "ial-wph11-mechanics-materials",
      "ial-wph14-further-mechanics-fields-particles",
    ]);
    expect(
      ialIasGroups.flatMap((g) =>
        g.equations.filter((e) => e.level === "IA2"),
      ),
    ).toHaveLength(0);

    // KaTeX symbol mappings formatted cleanly (no raw μ_0 / k_B)
    for (const syl of SYLLABUS_IDS) {
      for (const c of SYLLABUS_CONSTANTS[syl]) {
        expect(c.symbolLatex).not.toContain("μ_0");
        expect(c.symbolLatex).not.toBe("k_B");
      }
    }

    // PDF presets, codes, and titles exist distinctly for all 7 boards
    const codes = new Set(
      SYLLABUS_IDS.map((s) => generatePaperCode(s, 12345).split("-")[1]),
    );
    expect(codes.size).toBe(7);
    for (const syl of SYLLABUS_IDS) {
      expect(getDefaultPresetForSyllabus(syl)).toBeDefined();
      expect(formatLevelDisplay(syl, "all").length).toBeGreaterThan(3);
      expect(buildDefaultPaperTitle(syl, undefined, "mixed")).not.toBe("");
    }
    expect(buildDefaultPaperTitle("caie", "AS", "mcq")).toContain("CAIE 9702");
    expect(buildDefaultPaperTitle("ap1", "AP1", "structured")).toContain(
      "AP Physics 1",
    );

    // Cumulative CAIE A2 & Edexcel IAL IA2 filtering in filterIndexRows
    const baseSample = SEED_FALLBACK_MANIFEST.items[0]!;
    const syntheticRows: PublicQuestionIndexRow[] = [
      {
        ...baseSample,
        id: "caie-as-item",
        syllabi: [
          {
            syllabus: "caie",
            level: "AS",
            topicId: "caie-as-measurement-mechanics",
            subtopicId: "caie-t02-kinematics",
          },
        ],
      },
      {
        ...baseSample,
        id: "caie-a2-item",
        syllabi: [
          {
            syllabus: "caie",
            level: "A2",
            topicId: "caie-a2-fields-electromagnetism",
            subtopicId: "caie-t18-electric-fields",
          },
        ],
      },
    ];
    const caieAsFiltered = filterIndexRows(syntheticRows, {
      syllabus: "caie",
      level: "AS",
      topicId: "all",
      subtopicId: "all",
      format: "all",
      difficulty: "all",
      visualFamily: "all",
      status: "all",
      searchQuery: "",
    });
    expect(caieAsFiltered.map((r) => r.id)).toEqual(["caie-as-item"]);
    const caieA2Filtered = filterIndexRows(syntheticRows, {
      syllabus: "caie",
      level: "A2",
      topicId: "all",
      subtopicId: "all",
      format: "all",
      difficulty: "all",
      visualFamily: "all",
      status: "all",
      searchQuery: "",
    });
    expect(caieA2Filtered.map((r) => r.id)).toEqual([
      "caie-as-item",
      "caie-a2-item",
    ]);

    // Bounded targetTotalMarks with weakConceptIds in buildMockPaperSession (TRB-HIGH-07)
    expect(getMockPresetsForSyllabus("caie").length).toBeGreaterThanOrEqual(4);
    const ncukStructuredConcepts = Array.from(
      new Set(
        SEED_FALLBACK_MANIFEST.items
          .filter(
            (r) =>
              r.format === "structured" &&
              r.syllabi.some((t) => t.syllabus === "ncuk"),
          )
          .map((r) => r.conceptId),
      ),
    );
    const boundedSession = buildMockPaperSession(SEED_FALLBACK_MANIFEST, {
      title: "Bounded 12-Mark Structured Remediation",
      syllabus: "ncuk",
      formatMode: "structured",
      questionCount: 2,
      targetTotalMarks: 12,
      durationMinutes: 20,
      weakConceptIds: ncukStructuredConcepts.slice(0, 3),
      seed: 42,
    });
    expect(boundedSession.totalMarks).toBeLessThanOrEqual(16);
  });
});

describe("Phase 2 Track B Round-2 Falsification Suite — Cross-Layer Satisfiability & Residual Guards", () => {
  it("proves 100% cross-layer satisfiability across all 969 generatable slices and executes a full 10-slot verified NCUK AC3.3 mock paper", async () => {
    const schemas = getDomainToolSchemas();
    const all969 = getGeneratableSlices({
      includeOptionTopics: true,
      includeSecondarySubtopics: true,
    });
    expect(all969.length).toBeGreaterThanOrEqual(900);

    for (const sl of all969) {
      const resolved = resolveLegalDomainAndShortlistForConcept({
        syllabus: sl.syllabus,
        conceptId: sl.conceptId,
        format: sl.format,
        preferredDomain: sl.visualFamily as PhysicsDomainId,
        domainSchemas: schemas,
      });
      expect(resolved).not.toBeNull();
      expect(resolved!.shortlistedKinds.length).toBeGreaterThanOrEqual(1);

      for (const kind of resolved!.shortlistedKinds) {
        if (sl.format === "structured") {
          const ks = schemas.domains[resolved!.domain]?.kinds[kind];
          expect(
            ks?.verifiedQuantities.some((vq) => vq.type === "number"),
          ).toBe(true);
        }
        const check = checkSyllabusAlignment({
          id: `sat-${sl.syllabus}-${sl.subtopicId}-${kind}`,
          syllabi: [
            {
              syllabus: sl.syllabus,
              level: sl.level,
              topicId: sl.topicId,
              subtopicId: sl.subtopicId,
            },
          ],
          conceptId: sl.conceptId,
          domain: resolved!.domain,
          format: sl.format,
          totalMarks: sl.format === "mcq" ? 1 : 6,
          scenarioSpec: { kind },
        });
        const blockingCodes = check.issues.filter(
          (i) =>
            i.code === "concept-subtopic-mismatch" ||
            i.code === "concept-excluded-from-syllabus" ||
            i.code === "paper-format-disallowed" ||
            i.code === "retired-ib-2016-exclusion",
        );
        expect(blockingCodes).toEqual([]);
      }
    }

    // CAIE A2 structured-only subtopic rejects format="mcq" cleanly
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "caie",
          level: "A2",
          targetNodeIds: ["caie-t19-capacitance"],
          format: "mcq",
        },
        schemas,
      ),
    ).toThrow(/do not support format="mcq"/i);

    // Compton scattering on AP2 and NCUK resolves to legal non-IB-exclusive solver kind
    const ap2Compton = normalizeCoachQuestionBlueprint(
      {
        syllabus: "ap2",
        level: "AP2",
        targetNodeIds: ["ap2-15-quantum-atomic-nuclear"],
        conceptId: "compton-scattering-heisenberg-uncertainty",
        format: "structured",
        totalMarks: 6,
      },
      schemas,
    );
    expect(ap2Compton.shortlistedKinds.length).toBeGreaterThanOrEqual(1);
    expect(ap2Compton.shortlistedKinds).not.toContain(
      "ib-e2-compton-scattering-duality",
    );

    // All 10 realistic 10-slot paper plans emit 100% alignment-valid shortlistedKinds
    const planCases: ReadonlyArray<{
      syllabus: (typeof SYLLABUS_IDS)[number];
      weakNodeIds: string[];
      focusTopicIds?: string[];
    }> = [
      { syllabus: "ncuk", weakNodeIds: ["AC3.3"], focusTopicIds: ["AC3"] },
      { syllabus: "caie", weakNodeIds: ["caie-t19-capacitance"] },
      { syllabus: "caie", weakNodeIds: ["caie-t02-kinematics"] },
      { syllabus: "ap1", weakNodeIds: ["ap1-8-fluids"] },
      { syllabus: "ap2", weakNodeIds: ["ap2-9-thermodynamics"] },
      { syllabus: "ap2", weakNodeIds: ["ap2-11-dc-and-rc-circuits"] },
      { syllabus: "ib", weakNodeIds: ["ib-a2-forces-momentum"] },
      { syllabus: "alevel", weakNodeIds: ["AQA-3.4.1"] },
      { syllabus: "edexcel-ial", weakNodeIds: ["WPH12.2"] },
      { syllabus: "ncuk", weakNodeIds: ["ncuk-ac2-2"] },
    ];

    for (const pc of planCases) {
      const plan = planPersonalizedCoachPaperBlueprint(
        {
          ...pc,
          questionCount: 10,
          seed: 20260425,
        },
        schemas,
      );
      assertValidCoachPaperBlueprintSchema(plan);
      for (const slot of plan.slots) {
        const subId = slot.targetNodeIds[0]!;
        const subSpec = getSubtopicById(subId);
        expect(subSpec).toBeDefined();
        const parentTopic =
          [
            CAIE_PHYSICS_SYLLABUS,
            EDEXCEL_IAL_PHYSICS_SYLLABUS,
            AP_PHYSICS_1_SYLLABUS,
            AP_PHYSICS_2_SYLLABUS,
          ]
            .flatMap((c) => c.topics)
            .find((t) => t.subtopics.some((s) => s.id === subId))?.id ??
          resolvePromptSlice({
            syllabus: slot.syllabus,
            level: slot.level,
            domain: slot.domain,
            conceptId: slot.conceptId,
            format: slot.format,
            coachBlueprint: slot,
          }).topicId;
        for (const kind of slot.shortlistedKinds) {
          const check = checkSyllabusAlignment({
            id: `${plan.paperId}-${slot.slotId}-${kind}`,
            syllabi: [
              {
                syllabus: slot.syllabus,
                level: slot.level,
                topicId: parentTopic,
                subtopicId: subId,
              },
            ],
            conceptId: slot.conceptId,
            domain: slot.domain,
            format: slot.format,
            totalMarks: slot.totalMarks,
            scenarioSpec: { kind },
          });
          expect(check.issues.map((i) => i.code)).not.toContain(
            "concept-subtopic-mismatch",
          );
          expect(check.issues.map((i) => i.code)).not.toContain(
            "concept-excluded-from-syllabus",
          );
        }
      }
    }

    // Full 10-slot execution of flagship NCUK AC3.3 paper achieving 10/10 verified & 10/10 adherent
    const tenSlotNcukPlan = planPersonalizedCoachPaperBlueprint(
      {
        syllabus: "ncuk",
        weakNodeIds: ["AC3.3"],
        focusTopicIds: ["AC3"],
        questionCount: 10,
        mcqCount: 4,
        structuredCount: 6,
        seed: 20260425,
      },
      schemas,
    );

    const tenOpenings = [
      "Inside a lagged copper calorimeter vessel,",
      "During an undergraduate thermodynamics bench run,",
      "Within a sealed laboratory gas cylinder,",
      "Across a calibrated immersion heating trial,",
      "In a controlled constant-pressure thermal bath,",
      "A technician monitors an insulated phase-change rig",
      "At a materials metrology workbench station,",
      "Using a jacketed electrical calorimeter block,",
      "Inside a rigid constant-volume pressure vessel,",
      "During a multi-stage cooling balance experiment,",
    ];
    let step1Counter = 0;

    const tenSlotClient: LiveInferenceClient = {
      backend: "ollama",
      model: "ten-slot-verified-mock",
      async chat(
        messages: readonly ChatMessage[],
      ): Promise<ChatCompletionResult> {
        const lastMsg = messages[messages.length - 1]!;
        if (lastMsg.role === "user") {
          step1Counter += 1;
          const userObj = JSON.parse(lastMsg.content.split("\n\n")[0]!) as {
            domain: PhysicsDomainId;
            coachBlueprint: { shortlistedKinds: string[] };
          };
          const chosenKind = userObj.coachBlueprint.shortlistedKinds[0]!;
          const adapter = getDomainAdapter(userObj.domain);
          const rawSampled = adapter.sampleScenario!(
            200 + step1Counter,
            chosenKind,
          );
          const sampled: Record<string, unknown> = {
            ...rawSampled,
            kind: chosenKind,
          };
          if (typeof sampled.gravityMs2 === "number") sampled.gravityMs2 = 9.81;
          if (typeof sampled.gMs2 === "number") sampled.gMs2 = 9.81;
          if (typeof sampled.g === "number" && sampled.g >= 9.7 && sampled.g <= 10.1) {
            sampled.g = 9.81;
          }
          const solved = adapter.solveScenario(sampled);
          const sampledKeys = new Set(Object.keys(sampled));
          const targetEntry =
            Object.entries(solved.quantities).find(
              ([k, v]) =>
                !sampledKeys.has(k) &&
                typeof v === "number" &&
                Number.isFinite(v) &&
                v !== 0,
            ) ??
            Object.entries(solved.quantities).find(
              ([, v]) => typeof v === "number" && Number.isFinite(v) && v !== 0,
            ) ??
            Object.entries(solved.quantities)[0]!;
          return {
            text: JSON.stringify({
              action: "solve_and_render_scenario",
              domain: userObj.domain,
              scenarioSpec: sampled,
              hiddenQuantities: [targetEntry[0]],
              questionPlan: { targetSummary: `Determine ${targetEntry[0]}` },
            }),
            latencyMs: 2,
            model: "ten-slot-verified-mock",
            backend: "ollama",
          };
        }

        const userMsg = messages.find((m) => m.role === "user")!;
        const userObj = JSON.parse(userMsg.content.split("\n\n")[0]!) as {
          format: "mcq" | "structured";
          difficulty: string;
          totalMarks: number;
          coachBlueprint: {
            slotId: string;
            requireShowThatPart?: boolean;
          };
        };
        const assistantMsg = messages.find((m) => m.role === "assistant")!;
        const step1Parsed = JSON.parse(assistantMsg.content) as {
          scenarioSpec: Record<string, unknown>;
          hiddenQuantities: string[];
        };
        const hiddenSet = new Set(step1Parsed.hiddenQuantities);
        const givenPairs = Object.entries(step1Parsed.scenarioSpec)
          .filter(
            ([k, v]) =>
              k !== "kind" &&
              !hiddenSet.has(k) &&
              typeof v === "number" &&
              Number.isFinite(v),
          )
          .slice(0, 4)
          .map(([k, v]) => `${k} = ${v}`);
        const givenClause =
          givenPairs.length > 0
            ? ` Given ${givenPairs.join(", ")},`
            : "";

        const slotNum = Number(userObj.coachBlueprint.slotId.replace(/\D+/g, "")) || 1;
        const opening = tenOpenings[(slotNum - 1) % tenOpenings.length]!;
        const toolObj = JSON.parse(lastMsg.content) as {
          verifiedQuantities: Record<string, number | string>;
          formattedQuantities3sf: Record<string, string>;
          hiddenQuantities: string[];
        };
        const targetKey = toolObj.hiddenQuantities[0]!;
        const rawVal = toolObj.verifiedQuantities[targetKey];
        const isNum = typeof rawVal === "number" && Number.isFinite(rawVal);
        const ans3sf =
          toolObj.formattedQuantities3sf[targetKey] ??
          (isNum ? formatSignificantFigures(rawVal, 3) : String(rawVal));

        if (userObj.format === "mcq") {
          const baseNum = isNum ? rawVal : 12.4;
          const d1 = formatSignificantFigures(baseNum * 1.45 + 0.9, 3);
          const d2 = formatSignificantFigures(baseNum * 0.55 + 0.3, 3);
          const d3 = formatSignificantFigures(baseNum * 2.15 + 2.4, 3);
          return {
            text: JSON.stringify({
              format: "mcq",
              difficulty: userObj.difficulty,
              stem: `${opening}${givenClause} an experiment is performed. Determine ${targetKey}.`,
              options: [
                {
                  label: "A",
                  text: isNum ? `${ans3sf} units` : ans3sf,
                  isCorrect: true,
                },
                {
                  label: "B",
                  text: `${d1} units`,
                  isCorrect: false,
                  distractorRationale: "Omits a factor in the governing relation.",
                },
                {
                  label: "C",
                  text: `${d2} units`,
                  isCorrect: false,
                  distractorRationale: "Halves the proportionality constant.",
                },
                {
                  label: "D",
                  text: `${d3} units`,
                  isCorrect: false,
                  distractorRationale: "Inverts the ratio of state variables.",
                },
              ],
              correctOptionIndex: 0,
              workedSolution: `Evaluating the governing equation gives ${targetKey} = ${isNum ? `${ans3sf} units` : ans3sf}.`,
              markScheme: [
                {
                  code: "A1",
                  criterion: `Obtains ${targetKey} = ${isNum ? `${ans3sf} units` : ans3sf}.`,
                  marks: 1,
                },
              ],
              totalMarks: 1,
            }),
            latencyMs: 2,
            model: "ten-slot-verified-mock",
            backend: "ollama",
          };
        }

        const calcMarks = Math.max(2, userObj.totalMarks - 2);
        const qualMarks = userObj.totalMarks - calcMarks;
        const partAPrompt = userObj.coachBlueprint.requireShowThatPart
          ? `Show that ${targetKey} is approximately ${isNum ? `${ans3sf} units` : ans3sf}.`
          : `Calculate the value of ${targetKey}.`;
        return {
          text: JSON.stringify({
            format: "structured",
            difficulty: userObj.difficulty,
            stem: `${opening}${givenClause} measurements are recorded for analysis.`,
            parts: [
              {
                partId: "a",
                prompt: partAPrompt,
                marks: calcMarks,
                targetMode: "quantitative",
                targetQuantityKey: targetKey,
                expectedAnswer: isNum ? `${ans3sf} units` : ans3sf,
                workingSteps: [
                  `Substituting the measured quantities gives ${targetKey} = ${isNum ? `${ans3sf} units` : ans3sf}.`,
                ],
              },
              {
                partId: "b",
                prompt:
                  "Explain one physical precaution that reduces systematic heat or measurement error in this setup.",
                marks: qualMarks,
                targetMode: "qualitative",
                expectedAnswer:
                  "Lagging the apparatus reduces thermal energy exchange with surrounding air.",
                workingSteps: [
                  "Thermal lagging reduces heat transfer to or from the surroundings.",
                ],
              },
            ],
            workedSolution: `(a) Direct evaluation gives ${targetKey} = ${isNum ? `${ans3sf} units` : ans3sf}. (b) Lagging minimises systematic energy exchange with the surroundings.`,
            markScheme: [
              {
                code: "M1",
                partId: "a",
                criterion: "Substitutes values into the governing physical equation.",
                marks: 1,
              },
              {
                code: "A1",
                partId: "a",
                criterion: `Evaluates ${isNum ? `${ans3sf} units` : ans3sf}.`,
                marks: calcMarks - 1,
              },
              {
                code: "B1",
                partId: "b",
                criterion: "States valid physical precaution reducing systematic loss.",
                marks: qualMarks,
              },
            ],
            totalMarks: userObj.totalMarks,
          }),
          latencyMs: 2,
          model: "ten-slot-verified-mock",
          backend: "ollama",
        };
      },
    };

    const tenRes = await generatePersonalizedMockPaper(
      tenSlotNcukPlan,
      tenSlotClient,
    );
    expect(tenRes.verifiedSlotCount).toBe(10);
    expect(tenRes.adherentSlotCount).toBe(10);
  });

  it("closes all Round-2 convention, exclusion, booklet, retry tie-break, Bernoulli P2 masking, seed=NaN, and collision edge cases", async () => {
    // 1. TRB-R2-HIGH-01: V_rms without curly braces & in workedSolution, Unicode cos², AP2 exponential RC, T_1/reversed Kelvin, H-R diagram, and IB Tension T = 100 + 273.2 N
    expect(
      checkSyllabusAlignment({
        id: "r2-ial-vrms",
        syllabi: [
          {
            syllabus: "edexcel-ial",
            level: "IA2",
            topicId: "ial-wph14-further-mechanics-fields-particles",
            subtopicId: "ial-u4-further-mechanics-fields",
          },
        ],
        conceptId: "electromagnetic-induction-faraday-lenz",
        domain: "em-induction",
        format: "structured",
        totalMarks: 6,
        stem: "An AC generator produces peak voltage 325 V.",
        workedSolution: "V_rms = V_0 / sqrt(2) = 230 V.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-ap2-vrms",
        syllabi: [
          {
            syllabus: "ap2",
            level: "AP2",
            topicId: "ap2-u12-u13-u14-magnetism-optics-waves",
            subtopicId: "ap2-12-magnetism-induction",
          },
        ],
        conceptId: "electromagnetic-induction-faraday-lenz",
        domain: "em-induction",
        format: "mcq",
        totalMarks: 1,
        stem: "Calculate V_rms for the AC generator output of peak voltage 170 V.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-ap2-malus-unicode",
        syllabi: [
          {
            syllabus: "ap2",
            level: "AP2",
            topicId: "ap2-u12-u13-u14-magnetism-optics-waves",
            subtopicId: "ap2-14-waves-sound-physical-optics",
          },
        ],
        conceptId: "progressive-waves-polarization",
        domain: "waves",
        format: "mcq",
        totalMarks: 1,
        workedSolution:
          "Using I = I_0 cos²(30°), the transmitted intensity is 0.75 I_0.",
      }).aligned,
    ).toBe(false);

    for (const rcKind of [
      "rc-transient",
      "switched-rc-multistage",
      "rc-ln-linearization",
    ]) {
      expect(
        checkSyllabusAlignment({
          id: `r2-ap2-${rcKind}`,
          syllabi: [
            {
              syllabus: "ap2",
              level: "AP2",
              topicId: "ap2-u10-u11-electrostatics-circuits",
              subtopicId: "ap2-11-dc-and-rc-circuits",
            },
          ],
          conceptId: "capacitor-rc-decay",
          domain: "em-induction",
          format: "structured",
          totalMarks: 6,
          scenarioSpec: { kind: rcKind },
          workedSolution: "V(t) = V_0 e^(-t/RC) = 12 * e^(-2/4) = 7.28 V.",
        }).aligned,
      ).toBe(false);
    }

    expect(
      checkSyllabusAlignment({
        id: "r2-caie-kelvin-sub",
        syllabi: [
          {
            syllabus: "caie",
            level: "A2",
            topicId: "caie-a2-circular-grav-thermal-oscillations",
            subtopicId: "caie-t14-t15-t16-thermal-gases-thermodynamics",
          },
        ],
        conceptId: "ideal-gas-kinetic-theory",
        domain: "thermal",
        format: "structured",
        totalMarks: 4,
        workedSolution: "T_1 = 25 + 273 = 298 K and T_2 = 100 + 273 = 373 K.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-ncuk-kelvin-sub",
        syllabi: [
          {
            syllabus: "ncuk",
            level: "IFY-S1",
            topicId: "ncuk-ac3",
            subtopicId: "ncuk-ac3-4",
          },
        ],
        conceptId: "ideal-gas-kinetic-theory",
        domain: "thermal",
        format: "mcq",
        totalMarks: 1,
        workedSolution: "T_1 = 25 + 273 = 298 K.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-caie-kelvin-rev",
        syllabi: [
          {
            syllabus: "caie",
            level: "A2",
            topicId: "caie-a2-circular-grav-thermal-oscillations",
            subtopicId: "caie-t14-t15-t16-thermal-gases-thermodynamics",
          },
        ],
        conceptId: "ideal-gas-kinetic-theory",
        domain: "thermal",
        format: "structured",
        totalMarks: 4,
        workedSolution: "T = 273 + 25 = 298 K.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-caie-hr-hyphen",
        syllabi: [
          {
            syllabus: "caie",
            level: "A2",
            topicId: "caie-a2-quantum-nuclear-medical-astro",
            subtopicId: "caie-t25-astronomy-cosmology",
          },
        ],
        conceptId: "stellar-radiation-hr-diagram",
        domain: "grav-astro",
        format: "structured",
        totalMarks: 4,
        stem: "The H-R diagram plots luminosity against surface temperature.",
      }).aligned,
    ).toBe(false);

    expect(
      checkSyllabusAlignment({
        id: "r2-ib-tension-no-fp",
        syllabi: [
          {
            syllabus: "ib",
            level: "SL",
            topicId: "ib-theme-a",
            subtopicId: "ib-a2-forces-momentum",
          },
        ],
        conceptId: "newtonian-dynamics-friction",
        domain: "mechanics",
        format: "mcq",
        totalMarks: 1,
        workedSolution: "Tension T = 100.0 + 273.2 = 373.2 N.",
      }).aligned,
    ).toBe(true);

    // 2. TRB-R2-HIGH-02 & TRB-R2-LOW-02: Booklet & skill parity checks
    const caieEqs = CAIE_PHYSICS_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    expect(
      caieEqs.find((e) => e.id === "caie-eq-photon-energy")?.inDataBooklet,
    ).toBe(false);
    expect(
      caieEqs
        .filter((e) => e.inDataBooklet)
        .some((e) => e.plainText.includes("λ_max")),
    ).toBe(false);

    const ap2Eqs = AP_PHYSICS_2_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    expect(
      ap2Eqs
        .filter((e) => e.inDataBooklet)
        .some((e) => e.plainText.includes("C(ΔV)^2")),
    ).toBe(false);
    expect(
      JSON.stringify(AP_PHYSICS_2_SYLLABUS.topics).toLowerCase(),
    ).not.toContain("malus polariser");
    expect(
      AP2_EQUATIONS_SHEET_CONSTANTS.some((c) => c.symbol === "G"),
    ).toBe(true);
    expect(
      AP2_EQUATIONS_SHEET_CONSTANTS.some((c) => c.symbol === "1 atm"),
    ).toBe(true);

    expect(
      EDEXCEL_IAL_PHYSICS_SYLLABUS.conventions.uncertaintyAndGraphConventions[0],
    ).toContain("± 0.5 × instrument resolution");
    const ialEqs = EDEXCEL_IAL_PHYSICS_SYLLABUS.topics.flatMap((t) =>
      t.subtopics.flatMap((s) => s.equations),
    );
    expect(
      ialEqs
        .filter((e) => e.inDataBooklet)
        .some((e) => e.plainText.includes("F_drag")),
    ).toBe(false);

    // 3. TRB-R2-MED-02, TRB-R2-MED-03, TRB-R2-LOW-01: Bernoulli speed2Ms P2 mask, seed=NaN RangeError, word-boundary opening, separating collision
    const mechAdapter = getDomainAdapter("mechanics");
    const speedHiddenSvg = mechAdapter.renderSvg!(
      {
        kind: "ap1-fluids-bernoulli-continuity",
        fluidDensityKgM3: 1000,
        area1M2: 0.012,
        area2M2: 0.004,
        speed1Ms: 1.5,
        pressure1Pa: 180_000,
        height1M: 0,
        height2M: 1.2,
        gravityMs2: 9.8,
      },
      { hiddenQuantities: ["speed2Ms"] },
    );
    expect(speedHiddenSvg?.svgMarkup).toContain("v₂ = ?");
    expect(speedHiddenSvg?.svgMarkup).toContain("P₂ = ?");

    const schemas = getDomainToolSchemas();
    expect(() =>
      planPersonalizedCoachPaperBlueprint(
        {
          syllabus: "ncuk",
          weakNodeIds: ["AC3.3"],
          seed: Number.NaN,
        },
        schemas,
      ),
    ).toThrow(RangeError);

    const bpForPrefix = normalizeCoachQuestionBlueprint(
      {
        syllabus: "ncuk",
        level: "IFY-S1",
        targetNodeIds: ["AC3.3"],
        format: "mcq",
        avoidOpeningPhrases: ["a metal"],
      },
      schemas,
    );
    expect(
      checkCoachBlueprintAdherence({
        blueprint: bpForPrefix,
        stem: "A metallic rod conducts heat steadily.",
      }).adherent,
    ).toBe(true);

    expect(() =>
      solveMechanicsScenario({
        kind: "cart-collision",
        massXKg: 2,
        massYKg: 2,
        initialXMs: -2,
        initialYMs: 2,
        finalYMs: 0,
      }),
    ).toThrow(/must approach/i);

    // 4. TRB-R2-MED-01: Retry with 3 blueprint issues does NOT overwrite Attempt 0 with 1 blueprint issue + writeGenerationArtifacts persists blueprintIssues
    const thermalAdapter = getDomainAdapter("thermal");
    const calSpec = thermalAdapter.sampleScenario!(9, "phase-change-curve");
    const calSolved = thermalAdapter.solveScenario(calSpec);
    const calSampledKeys = new Set(Object.keys(calSpec));
    const calKey =
      Object.entries(calSolved.quantities).find(
        ([k, v]) =>
          !calSampledKeys.has(k) &&
          typeof v === "number" &&
          Number.isFinite(v) &&
          v !== 0,
      )?.[0] ?? Object.keys(calSolved.quantities)[0]!;

    let step2Call = 0;
    const retryWorseningClient: LiveInferenceClient = {
      backend: "ollama",
      model: "retry-tiebreak-mock",
      async chat(
        messages: readonly ChatMessage[],
      ): Promise<ChatCompletionResult> {
        const last = messages[messages.length - 1]!;
        if (last.role === "user") {
          return {
            text: JSON.stringify({
              action: "solve_and_render_scenario",
              domain: "thermal",
              scenarioSpec: { ...calSpec, kind: "phase-change-curve" },
              hiddenQuantities: [calKey],
              questionPlan: { targetSummary: `Find ${calKey}` },
            }),
            latencyMs: 2,
            model: "retry-tiebreak-mock",
            backend: "ollama",
          };
        }
        step2Call += 1;
        const receipt = JSON.parse(last.content) as {
          formattedQuantities3sf: Record<string, string>;
        };
        const ans = receipt.formattedQuantities3sf[calKey];
        if (step2Call === 1) {
          // Attempt 0: ONLY 1 blueprint issue (missing "Show that..."), clean opening + has qualitative part
          return {
            text: JSON.stringify({
              format: "structured",
              difficulty: "standard",
              stem: "Clean attempt zero stem describes a phase-change experiment.",
              parts: [
                {
                  partId: "a",
                  prompt: `Calculate ${calKey}.`,
                  marks: 2,
                  targetMode: "quantitative",
                  targetQuantityKey: calKey,
                  expectedAnswer: `${ans} units`,
                  workingSteps: [`${calKey} = ${ans} units.`],
                },
                {
                  partId: "b",
                  prompt: "Explain why temperature stays constant during melting.",
                  marks: 2,
                  targetMode: "qualitative",
                  expectedAnswer: "Energy breaks intermolecular bonds.",
                  workingSteps: ["Energy increases potential energy rather than kinetic energy."],
                },
              ],
              workedSolution: `(a) ${calKey} = ${ans} units. (b) Energy breaks bonds.`,
              markScheme: [
                { code: "M1", partId: "a", criterion: "Substitutes values.", marks: 1 },
                { code: "A1", partId: "a", criterion: `Obtains ${ans} units.`, marks: 1 },
                { code: "B1", partId: "b", criterion: "Explains bond breaking.", marks: 2 },
              ],
              totalMarks: 4,
            }),
            latencyMs: 2,
            model: "retry-tiebreak-mock",
            backend: "ollama",
          };
        }
        // Attempt 1 (retry): WORSENS to 3 blueprint issues (avoided opening + missing show_that + missing qualitative)
        return {
          text: JSON.stringify({
            format: "structured",
            difficulty: "standard",
            stem: "Forbidden boilerplate stem opening here in retry attempt.",
            parts: [
              {
                partId: "a",
                prompt: `Calculate ${calKey}.`,
                marks: 4,
                targetMode: "quantitative",
                targetQuantityKey: calKey,
                expectedAnswer: `${ans} units`,
                workingSteps: [`${calKey} = ${ans} units.`],
              },
            ],
            workedSolution: `${calKey} = ${ans} units.`,
            markScheme: [
              { code: "M1", partId: "a", criterion: "Substitutes values.", marks: 2 },
              { code: "A1", partId: "a", criterion: `Obtains ${ans} units.`, marks: 2 },
            ],
            totalMarks: 4,
          }),
          latencyMs: 2,
          model: "retry-tiebreak-mock",
          backend: "ollama",
        };
      },
    };

    const tieRes = await generateVerifiedQuestion(
      {
        syllabus: "ncuk",
        level: "IFY-S1",
        format: "structured",
        maxRetries: 1,
        coachBlueprint: {
          syllabus: "ncuk",
          level: "IFY-S1",
          targetNodeIds: ["ncuk-ac3-3"],
          domain: "thermal",
          conceptId: "specific-heat-latent-heat",
          format: "structured",
          totalMarks: 4,
          rotationMove: "show_that",
          shortlistedKinds: ["phase-change-curve"],
          avoidOpeningPhrases: ["forbidden boilerplate stem opening"],
          requireShowThatPart: true,
          requireQualitativePart: true,
          seed: 91,
        },
      },
      retryWorseningClient,
    );

    expect(tieRes.verified).toBe(false);
    expect(tieRes.blueprintIssues).toHaveLength(1);
    expect(tieRes.questionPackage?.stem).toContain("Clean attempt zero stem");

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "sp-r2-art-"));
    const saved = writeGenerationArtifacts(tieRes, tmpOut);
    const persistedJson = JSON.parse(fs.readFileSync(saved.jsonPath, "utf8")) as {
      blueprintIssues?: string[];
    };
    expect(persistedJson.blueprintIssues).toEqual(tieRes.blueprintIssues);
    fs.rmSync(tmpOut, { recursive: true, force: true });
  });

  it("enforces Round-3 LaTeX/kinetic-theory regex guards, concept targetNodeIds inference, QQT underflow check, and AP1 CED codes", () => {
    const schemas = getDomainToolSchemas();

    // 1. TRB-R3-HIGH-01: Valid AP2 & Edexcel IAL kinetic theory lowercase v_rms / "r.m.s. value of the molecular speed" MUST pass!
    for (const ktCase of [
      {
        syllabus: "ap2" as const,
        level: "AP2",
        topicId: "ap2-u9-thermodynamics-experimental",
        subtopicId: "ap2-9-thermodynamics",
        stem: "A monatomic ideal gas of molar mass M is at temperature T = 300 K. Determine the root-mean-square speed v_rms of the gas molecules.",
        workedSolution:
          "Using K_avg = (3/2) k_B T = (1/2) m v_rms^2, we obtain $v_{\\text{rms}} = \\sqrt{3 k_B T / m} = 480\\text{ m/s}$.",
      },
      {
        syllabus: "ap2" as const,
        level: "AP2",
        topicId: "ap2-u9-thermodynamics-experimental",
        subtopicId: "ap2-9-thermodynamics",
        stem: "Determine the r.m.s. value of the molecular speed of argon gas at 300 K.",
        workedSolution: "$v_{rms} = 433\\text{ m/s}$.",
      },
      {
        syllabus: "edexcel-ial" as const,
        level: "IA2",
        topicId: "ial-wph15-thermo-radiation-oscillations-cosmology",
        subtopicId: "ial-u5-thermal-kinetic-theory",
        stem: "Calculate the r.m.s. value of the molecular speed in helium at 290 K.",
        workedSolution: "$v_{rms} = \\sqrt{3kT/m} = 1345\\text{ m s}^{-1}$.",
      },
    ]) {
      const res = checkSyllabusAlignment({
        id: `test-kt-vrms-${ktCase.syllabus}`,
        syllabi: [
          {
            syllabus: ktCase.syllabus,
            level: ktCase.level,
            topicId: ktCase.topicId,
            subtopicId: ktCase.subtopicId,
          },
        ],
        conceptId: "ideal-gas-kinetic-theory",
        domain: "thermal",
        format: "structured",
        totalMarks: 4,
        scenarioSpec: { kind: "kinetic-theory" },
        stem: ktCase.stem,
        workedSolution: ktCase.workedSolution,
      });
      expect(res.aligned).toBe(true);
    }

    // Verify clean baselines are aligned === true BEFORE injecting banned expressions!
    const ialEmBase = {
      id: "test-ial-ac-braced",
      syllabi: [
        {
          syllabus: "edexcel-ial" as const,
          level: "IA2",
          topicId: "ial-wph14-further-mechanics-fields-particles",
          subtopicId: "ial-u4-further-mechanics-fields",
        },
      ],
      conceptId: "electromagnetic-induction-faraday-lenz",
      domain: "em-induction" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "motional-emf-rails" },
    };
    expect(checkSyllabusAlignment(ialEmBase).aligned).toBe(true);

    const ap2EmBase = {
      id: "test-ap2-ac-braced",
      syllabi: [
        {
          syllabus: "ap2" as const,
          level: "AP2",
          topicId: "ap2-u12-u13-u14-magnetism-optics-waves",
          subtopicId: "ap2-12-magnetism-induction",
        },
      ],
      conceptId: "electromagnetic-induction-faraday-lenz",
      domain: "em-induction" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "motional-emf-rails" },
    };
    expect(checkSyllabusAlignment(ap2EmBase).aligned).toBe(true);

    // Braced & unbraced LaTeX uppercase V_{rms} / I_{rms} / \varepsilon_{\text{rms}} / ε_rms / V_{\rm rms} / 230~\text{V r.m.s.} MUST be rejected on edexcel-ial & ap2 with concept-excluded-from-syllabus!
    for (const acTex of [
      "$V_{rms} = V_0 / \\sqrt{2} = 230\\text{ V}$",
      "$V_{\\text{rms}} = V_0 / \\sqrt{2} = 120\\text{ V}$",
      "$V_{\\mathrm{rms}} = 120\\text{ V}$",
      "$V_{\\rm rms} = 120\\text{ V}$",
      "$I_{rms} = 2.0\\text{ A}$",
      "$I_{\\text{rms}} = 1.5\\text{ A}$",
      "$\\varepsilon_{\\text{rms}} = 230\\text{ V}$",
      "$\\varepsilon_{rms} = 230\\text{ V}$",
      "$\\varepsilon_rms = 230\\text{ V}$",
      "Find ε_rms = 230 V.",
      "Find $ε_{rms} = 230\\text{ V}$.",
      "The supply provides $230~\\text{V r.m.s.}$",
      "Calculate V_{rms} for the circuit.",
    ]) {
      const ialAc = checkSyllabusAlignment({ ...ialEmBase, workedSolution: acTex });
      expect(ialAc.aligned).toBe(false);
      expect(
        ialAc.issues.some((i) => i.code === "concept-excluded-from-syllabus"),
      ).toBe(true);

      const ap2Ac = checkSyllabusAlignment({ ...ap2EmBase, workedSolution: acTex });
      expect(ap2Ac.aligned).toBe(false);
      expect(
        ap2Ac.issues.some((i) => i.code === "concept-excluded-from-syllabus"),
      ).toBe(true);
    }

    // 2. TRB-R3-HIGH-02 & TRB-R4-HIGH-02 & TRB-R4-LOW-01: AP2 LaTeX RC, AP2 Malus, CAIE/NCUK braced/unbraced Kelvin, Total non-false-positive, and IB "10 k" non-thermal
    const ap2RcBase = {
      id: "test-ap2-rc-latex",
      syllabi: [
        {
          syllabus: "ap2" as const,
          level: "AP2",
          topicId: "ap2-u10-u11-electrostatics-circuits",
          subtopicId: "ap2-11-dc-and-rc-circuits",
        },
      ],
      conceptId: "capacitor-rc-decay",
      domain: "em-induction" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "capacitor-network" },
    };
    expect(checkSyllabusAlignment(ap2RcBase).aligned).toBe(true);

    for (const rcTex of [
      "Using $V(t) = V_0 e^{-\\frac{t}{RC}}$, after 2.0 s the voltage is 7.28 V.",
      "$q(t) = Q_0 (1 - e^{-t/\\tau}) = 0.63 Q_0$.",
      "$V(t) = V_0 \\exp\\left(-\\frac{t}{RC}\\right)$.",
      "$V(t) = V_0 e^{\\frac{-t}{RC}}$.",
      "$q(t) = Q_0 e^{\\frac{-t}{\\tau}}$.",
      "$V(t) = V_0e^{-t/RC}$.",
      "$V(t) = V_0 \\mathrm{e}^{-t/RC}$.",
    ]) {
      const ap2Rc = checkSyllabusAlignment({ ...ap2RcBase, workedSolution: rcTex });
      expect(ap2Rc.aligned).toBe(false);
      expect(
        ap2Rc.issues.some((i) => i.code === "concept-excluded-from-syllabus"),
      ).toBe(true);
    }

    // AP2 Unit 15 nuclear decay N(t) = N_0 e^{-\lambda t} / e^{-t/\tau} in quantum-nuclear stays aligned!
    const ap2NucOk = checkSyllabusAlignment({
      id: "test-ap2-nuclear-exp-ok",
      syllabi: [
        {
          syllabus: "ap2",
          level: "AP2",
          topicId: "ap2-u15-modern-physics",
          subtopicId: "ap2-15-quantum-atomic-nuclear",
        },
      ],
      conceptId: "radioactive-decay-half-life",
      domain: "quantum-nuclear",
      format: "structured",
      totalMarks: 4,
      scenarioSpec: { kind: "radioactive-decay" },
      workedSolution: "$N(t) = N_0 e^{-\\lambda t} = N_0 e^{-t/\\tau}$.",
    });
    expect(ap2NucOk.aligned).toBe(true);

    const ap2WaveBase = {
      id: "test-ap2-malus-brace",
      syllabi: [
        {
          syllabus: "ap2" as const,
          level: "AP2",
          topicId: "ap2-u12-u13-u14-magnetism-optics-waves",
          subtopicId: "ap2-14-waves-sound-physical-optics",
        },
      ],
      conceptId: "progressive-waves-polarization",
      domain: "waves" as const,
      format: "mcq" as const,
      totalMarks: 1,
      scenarioSpec: { kind: "progressive-wave" },
    };
    expect(checkSyllabusAlignment(ap2WaveBase).aligned).toBe(true);

    for (const malusTex of [
      "$I = I_0 \\cos^{2}(30^\\circ) = 0.75 I_0$.",
      "$I_2 = I_1 \\cos^{2}(45^\\circ) = 0.50 I_1$.",
      "$I = I_0 (\\cos 30^\\circ)^2 = 0.75 I_0$.",
    ]) {
      const ap2Malus = checkSyllabusAlignment({
        ...ap2WaveBase,
        workedSolution: malusTex,
      });
      expect(ap2Malus.aligned).toBe(false);
      expect(
        ap2Malus.issues.some((i) => i.code === "concept-excluded-from-syllabus"),
      ).toBe(true);
    }

    const caieThermalBase = {
      id: "test-caie-kelvin-latex",
      syllabi: [
        {
          syllabus: "caie" as const,
          level: "A2",
          topicId: "caie-a2-circular-grav-thermal-oscillations",
          subtopicId: "caie-t14-t15-t16-thermal-gases-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "kinetic-theory" },
    };
    expect(checkSyllabusAlignment(caieThermalBase).aligned).toBe(true);

    const ncukThermalBase = {
      id: "test-ncuk-kelvin-latex",
      syllabi: [
        {
          syllabus: "ncuk" as const,
          level: "IFY-S1",
          topicId: "ncuk-ac3",
          subtopicId: "ncuk-ac3-4",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "kinetic-theory" },
    };
    expect(checkSyllabusAlignment(ncukThermalBase).aligned).toBe(true);

    for (const badKelvin of [
      {
        stem: "An ideal gas is at $25^\\circ\\text{C}$.",
        ws: "$T = 25^\\circ\\text{C} + 273 = 298\\text{ K}$.",
      },
      {
        stem: "An ideal gas is at $25^{\\circ}\\text{C}$.",
        ws: "$T = 25^{\\circ}\\text{C} + 273 = 298\\text{ K}$.",
      },
      {
        stem: "An ideal gas is at $25^{\\circ}\\mathrm{C}$.",
        ws: "$T = 25^{\\circ}\\mathrm{C} + 273 = 298\\text{ K}$.",
      },
      {
        stem: "An ideal gas is at $25^{\\circ}\\text{C}$.",
        ws: "$25^{\\circ}\\text{C} + 273 = 298$.",
      },
      {
        stem: "An ideal gas is cooled to 300 K.",
        ws: "$T = 300 - 273 = 27^{\\circ}\\text{C}$.",
      },
      {
        stem: "An ideal gas is at $25\\,^\\circ\\text{C}$.",
        ws: "$T = 25\\,^\\circ\\text{C} + 273 = 298\\,\\text{K}$.",
      },
      {
        stem: "An ideal gas is at 25 °C.",
        ws: "In kelvin: $25 + 273 = 298\\text{ K}$.",
      },
      {
        stem: "An ideal gas is at 300 K.",
        ws: "Converting to Celsius: $300 - 273 = 27^\\circ\\text{C}$.",
      },
      {
        stem: "An ideal gas is warmed.",
        ws: "$T_{\\text{initial}} = 25 + 273 = 298\\text{ K}$.",
      },
      {
        stem: "An ideal gas occupies 0.050 m^3.",
        ws: "p = nRT / V = 2.0 * 8.31 * (25 + 273) / 0.050 = 9.91e4 Pa.",
      },
      {
        stem: "An ideal gas is cooled to 300 K.",
        ws: "θ = 300 - 273 = 27 °C.",
      },
    ]) {
      const caieKelv = checkSyllabusAlignment({
        ...caieThermalBase,
        stem: badKelvin.stem,
        workedSolution: badKelvin.ws,
      });
      expect(caieKelv.aligned).toBe(false);
      expect(
        caieKelv.issues.some((i) => i.code === "kelvin-convention-mismatch"),
      ).toBe(true);

      const ncukKelv = checkSyllabusAlignment({
        ...ncukThermalBase,
        stem: badKelvin.stem,
        workedSolution: badKelvin.ws,
      });
      expect(ncukKelv.aligned).toBe(false);
      expect(
        ncukKelv.issues.some((i) => i.code === "kelvin-convention-mismatch"),
      ).toBe(true);
    }

    // Capitalized English words starting with T ("Total = 120 + 273") MUST NOT trigger kelvin-convention-mismatch!
    const caieTotalEnergyOk = checkSyllabusAlignment({
      ...caieThermalBase,
      stem: "An ideal gas is at temperature 300 K.",
      workedSolution: "Work done = 120 J, heat supplied = 273 J. Total = 120 + 273 = 393 J.",
    });
    expect(caieTotalEnergyOk.aligned).toBe(true);

    // TRB-R4-HIGH-03: LaTeX First Law $\Delta U = Q \pm W$ sign-convention & Edexcel IAL exclusion gates!
    const ibThermoBase = {
      id: "test-ib-firstlaw-latex",
      syllabi: [
        {
          syllabus: "ib" as const,
          level: "HL",
          topicId: "ib-theme-b",
          subtopicId: "ib-b4-thermodynamics",
        },
      ],
      conceptId: "ideal-gas-pv-cycles",
      domain: "thermal" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "thermodynamic-process" },
    };
    expect(checkSyllabusAlignment(ibThermoBase).aligned).toBe(true);
    const ibWrongFirstLaw = checkSyllabusAlignment({
      ...ibThermoBase,
      workedSolution: "$\\Delta U = Q + W$",
    });
    expect(ibWrongFirstLaw.aligned).toBe(false);
    expect(
      ibWrongFirstLaw.issues.some((i) => i.code === "first-law-sign-mismatch"),
    ).toBe(true);

    const caieThermoBase = {
      ...caieThermalBase,
      conceptId: "ideal-gas-pv-cycles",
      scenarioSpec: { kind: "thermodynamic-process" },
    };
    expect(checkSyllabusAlignment(caieThermoBase).aligned).toBe(true);
    const caieWrongFirstLaw = checkSyllabusAlignment({
      ...caieThermoBase,
      workedSolution: "$\\Delta U = Q - W$",
    });
    expect(caieWrongFirstLaw.aligned).toBe(false);
    expect(
      caieWrongFirstLaw.issues.some((i) => i.code === "first-law-sign-mismatch"),
    ).toBe(true);

    const ialThermalBase = {
      id: "test-ial-firstlaw-latex",
      syllabi: [
        {
          syllabus: "edexcel-ial" as const,
          level: "IA2",
          topicId: "ial-wph15-thermo-radiation-oscillations-cosmology",
          subtopicId: "ial-u5-thermal-kinetic-theory",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal" as const,
      format: "structured" as const,
      totalMarks: 4,
      scenarioSpec: { kind: "kinetic-theory" },
    };
    expect(checkSyllabusAlignment(ialThermalBase).aligned).toBe(true);
    for (const ialBadFl of [
      "Using $\\Delta U = Q + W$, the internal energy increases.",
      "Using $\\Delta U = Q - W$, the internal energy increases.",
    ]) {
      const ialFlRes = checkSyllabusAlignment({
        ...ialThermalBase,
        workedSolution: ialBadFl,
      });
      expect(ialFlRes.aligned).toBe(false);
      expect(
        ialFlRes.issues.some((i) => i.code === "concept-excluded-from-syllabus"),
      ).toBe(true);
    }

    const ibLowerKSpringOk = checkSyllabusAlignment({
      id: "test-ib-spring-10k",
      syllabi: [
        {
          syllabus: "ib",
          level: "SL",
          topicId: "ib-theme-a",
          subtopicId: "ib-a2-forces-momentum",
        },
      ],
      conceptId: "newtonian-dynamics-friction",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      scenarioSpec: { kind: "incline-friction" },
      stem: "A spring of constant 10 k pulls a block.",
      workedSolution: "F = 100 + 273.2 = 373.2 N.",
    });
    expect(ibLowerKSpringOk.aligned).toBe(true);

    // 3. TRB-R3-MED-01: normalizeCoachQuestionBlueprint with excluded or multi-concept conceptId in targetNodeIds
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ap1",
          targetNodeIds: ["ideal-gas-pv-cycles"],
          format: "structured",
        },
        schemas,
      ),
    ).toThrow(/matched any covered subtopic or concept/i);

    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ncuk",
          level: "IFY-S1",
          targetNodeIds: ["compton-scattering-heisenberg-uncertainty"],
          format: "structured",
        },
        schemas,
      ),
    ).toThrow(/matched any covered subtopic or concept/i);

    const ap2ComptonBp = normalizeCoachQuestionBlueprint(
      {
        syllabus: "ap2",
        targetNodeIds: ["compton-scattering-heisenberg-uncertainty"],
        format: "structured",
      },
      schemas,
    );
    expect(ap2ComptonBp.conceptId).toBe(
      "compton-scattering-heisenberg-uncertainty",
    );
    expect(ap2ComptonBp.domain).toBe("quantum-nuclear");
    expect(ap2ComptonBp.shortlistedKinds).toContain("matter-waves");

    // TRB-R4-MED-01: explicit conceptId+domain mismatch/exclusion AND mixed excluded+valid targetNodeIds MUST throw!
    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ap1",
          targetNodeIds: ["ap1-1-kinematics"],
          conceptId: "ideal-gas-pv-cycles",
          domain: "thermal",
          format: "structured",
        },
        schemas,
      ),
    ).toThrow(/excluded or not covered/i);

    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ap1",
          targetNodeIds: ["ap1-1-kinematics"],
          conceptId: "fluid-drag-buoyancy",
          domain: "mechanics",
          format: "structured",
        },
        schemas,
      ),
    ).toThrow(/excluded or not covered/i);

    expect(() =>
      normalizeCoachQuestionBlueprint(
        {
          syllabus: "ap1",
          targetNodeIds: ["ideal-gas-pv-cycles", "newtonian-dynamics-friction"],
          format: "structured",
        },
        schemas,
      ),
    ).toThrow(/excluded or not covered/i);

    // TRB-R4-LOW-02: JSDoc flexible node queries "WPH11" and "9702-19" resolve cleanly!
    expect(
      resolveSyllabusSubtopicsForNodeQuery("edexcel-ial", "WPH11").length,
    ).toBeGreaterThan(0);
    expect(
      resolveSyllabusSubtopicsForNodeQuery("caie", "9702-19").map((s) => s.id),
    ).toContain("caie-t19-capacitance");

    // 4. TRB-R3-LOW-01 & TRB-R3-LOW-02: QQT underflow rejected + AP1 CED codes & equation sheet accuracy
    const graphsAdapter = getDomainAdapter("graphs")!;
    const underflowValid = graphsAdapter.validateScenario({
      kind: "ap-eda-qqt-linearization",
      transformedXLabel: "x",
      transformedYLabel: "y",
      transformedXValues: [1, 2, 3, 4, 5],
      transformedYValues: [2, 4, 6, 8, 10],
      qqtScaleFactorX: 1e-100,
      qqtExponentPower: 5,
      qqtBaselineOutput: 1,
    });
    expect(underflowValid.valid).toBe(false);

    const u2Sub = getSubtopicById("ap1-2-forces-circular-gravitation")!;
    const u56Sub = getSubtopicById("ap1-5-6-torque-rotational-dynamics")!;
    expect(u2Sub.code).toBe("2.1–2.9");
    expect(u56Sub.code).toBe("5.1–6.6");
    const printedCircEq = u2Sub.equations.find(
      (e) => e.id === "ap1-eq-circular-gravitation",
    )!;
    expect(printedCircEq.inDataBooklet).toBe(true);
    expect(printedCircEq.plainText).not.toContain("ω^2 r");
  });
});
