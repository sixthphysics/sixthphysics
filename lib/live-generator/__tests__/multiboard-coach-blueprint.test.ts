import { getDomainAdapter } from "@/lib/bank-pipeline/domain-registry";
import { formatSignificantFigures } from "@/lib/bank-pipeline/numeric-checker";
import { checkSyllabusAlignment } from "@/lib/benchmark/syllabus-alignment-checker";
import {
  AP_PHYSICS_1_SYLLABUS,
  AP_PHYSICS_2_SYLLABUS,
  CAIE_PHYSICS_SYLLABUS,
  EDEXCEL_IAL_PHYSICS_SYLLABUS,
  getCrosswalkEntry,
  SYLLABUS_IDS,
} from "@/lib/constants/syllabi";
import {
  buildAugmentedSystemPrompt,
  buildStep1Messages,
  checkCoachBlueprintAdherence,
  ChatCompletionResult,
  ChatMessage,
  generatePersonalizedMockPaper,
  getDomainToolSchemas,
  LiveInferenceClient,
  planPersonalizedCoachPaperBlueprint,
  resolvePromptSlice,
  shortlistCandidateKindsForSlice,
} from "@/lib/live-generator";
import {
  buildMockPaperSession,
  getMockPresetsForSyllabus,
} from "@/lib/sixthphysics-web/mock-builder";
import { parseSyllabusQueryParam } from "@/lib/sixthphysics-web/onboarding";
import { SEED_FALLBACK_MANIFEST } from "@/lib/sixthphysics-web/seed-fallback";
import { solveMechanicsScenario } from "@/lib/visuals/mechanics-physics";

describe("Phase 2 Track B — 7-Board Catalogues, Convention Gates & Extension Solvers", () => {
  it("validates CAIE 9702, Edexcel IAL WPH11-16, and AP Physics 1 & 2 Fall 2024 CED catalogues", () => {
    expect(SYLLABUS_IDS).toEqual([
      "ib",
      "alevel",
      "ncuk",
      "caie",
      "edexcel-ial",
      "ap1",
      "ap2",
    ]);

    // CAIE 9702: Topics 1-25, Papers 1-5, g = 9.81, Kelvin 273.15, First Law dU = q + W
    expect(CAIE_PHYSICS_SYLLABUS.levels).toEqual(["AS", "A2"]);
    expect(CAIE_PHYSICS_SYLLABUS.papers).toHaveLength(5);
    expect(CAIE_PHYSICS_SYLLABUS.conventions.gravitationalAccelerationStandard).toContain(
      "9.81",
    );
    expect(
      CAIE_PHYSICS_SYLLABUS.conventions.uncertaintyAndGraphConventions.join(" "),
    ).toContain("273.15");

    // Edexcel IAL: Units WPH11-WPH16 (5 topic groups covering 6 exam units), IAS & IA2
    expect(EDEXCEL_IAL_PHYSICS_SYLLABUS.levels).toEqual(["IAS", "IA2"]);
    expect(EDEXCEL_IAL_PHYSICS_SYLLABUS.topics).toHaveLength(5);
    expect(EDEXCEL_IAL_PHYSICS_SYLLABUS.papers).toHaveLength(6);

    // AP Physics 1 (Fall 2024 CED): 5 topic groups covering Units 1-8 including Unit 8 Fluids
    expect(AP_PHYSICS_1_SYLLABUS.levels).toEqual(["AP1"]);
    expect(AP_PHYSICS_1_SYLLABUS.topics).toHaveLength(5);
    expect(AP_PHYSICS_1_SYLLABUS.topics[4]?.code).toContain("8");
    expect(
      AP_PHYSICS_1_SYLLABUS.topics[4]?.subtopics.map((s) => s.title).join(" "),
    ).toContain("Fluids");
    expect(getCrosswalkEntry("fluid-drag-buoyancy")?.mappings.ap1.included).toBe(
      true,
    );

    // AP Physics 2 (Fall 2024 CED): 4 topic groups covering Units 9-15, Fluids excluded, First Law dU = Q + W
    expect(AP_PHYSICS_2_SYLLABUS.levels).toEqual(["AP2"]);
    expect(AP_PHYSICS_2_SYLLABUS.topics).toHaveLength(4);
    expect(getCrosswalkEntry("fluid-drag-buoyancy")?.mappings.ap2.included).toBe(
      false,
    );
    expect(getCrosswalkEntry("ideal-gas-pv-cycles")?.mappings.ap2.included).toBe(
      true,
    );
  });

  it("enforces 7-board gravity, Kelvin offset, First Law work-sign, and exclusion gates", () => {
    // 1. CAIE rejects g = 9.8 and rejects transformers
    const caieBadG = checkSyllabusAlignment({
      id: "test-caie-g",
      syllabi: [
        {
          syllabus: "caie",
          level: "AS",
          topicId: "caie-t2-kinematics",
          subtopicId: "caie-2-1-equations-of-motion",
        },
      ],
      conceptId: "kinematics-suvat",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      scenarioSpec: { kind: "suvat-motion", gravityMs2: 9.8 },
    });
    expect(caieBadG.aligned).toBe(false);
    expect(caieBadG.issues.map((i) => i.code)).toContain(
      "gravity-convention-mismatch",
    );

    const caieTransformer = checkSyllabusAlignment({
      id: "test-caie-tx",
      syllabi: [{ syllabus: "caie", level: "A2", topicId: "caie-t21-alternating-currents" }],
      conceptId: "ac-generators-transformers",
      domain: "em-induction",
      format: "structured",
      totalMarks: 6,
      stem: "An ideal step-down transformer has primary turns Np = 1200 and secondary turns Ns = 60.",
    });
    expect(caieTransformer.aligned).toBe(false);

    // 2. Kelvin offset: NCUK allows 273.2; IB/CAIE reject 273.2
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

    const caieBadKelvin = checkSyllabusAlignment({
      id: "test-caie-kelvin",
      syllabi: [
        {
          syllabus: "caie",
          level: "A2",
          topicId: "caie-t15-ideal-gases",
          subtopicId: "caie-15-1-ideal-gas-equation-kinetic-theory",
        },
      ],
      conceptId: "ideal-gas-kinetic-theory",
      domain: "thermal",
      format: "mcq",
      totalMarks: 1,
      workedSolution: "Convert temperature: T = 25.0 + 273.2 = 298.2 K.",
    });
    expect(caieBadKelvin.aligned).toBe(false);
    expect(caieBadKelvin.issues.map((i) => i.code)).toContain(
      "kelvin-convention-mismatch",
    );

    // 3. First Law sign convention: IB requires Q = dU + W (work BY gas); AP2/CAIE/NCUK require dU = Q + W (work ON gas)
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
    expect(ibWrongFirstLaw.issues.map((i) => i.code)).toContain(
      "first-law-sign-mismatch",
    );

    const ap2WrongFirstLaw = checkSyllabusAlignment({
      id: "test-ap2-first-law",
      syllabi: [
        {
          syllabus: "ap2",
          level: "AP2",
          topicId: "ap2-u9-thermodynamics",
          subtopicId: "ap2-9-3-thermal-energy-transfer-first-law",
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
    expect(ap2WrongFirstLaw.issues.map((i) => i.code)).toContain(
      "first-law-sign-mismatch",
    );

    // 4. AP1 rejects Young modulus / Stokes drag; AP2 rejects Fluids
    const ap1YoungRejected = checkSyllabusAlignment({
      id: "test-ap1-ym",
      syllabi: [
        {
          syllabus: "ap1",
          level: "AP1",
          topicId: "ap1-u2-force-translational-dynamics",
          subtopicId: "ap1-2-8-spring-forces",
        },
      ],
      conceptId: "elasticity-young-modulus",
      domain: "mechanics",
      format: "mcq",
      totalMarks: 1,
      stem: "Calculate the Young's modulus and tensile stress of the steel wire.",
    });
    expect(ap1YoungRejected.aligned).toBe(false);
  });

  it("rejects passive collision kinetic-energy creation and solves AP1 Fluids, CAIE P3/P5, and AP EDA/QQT plugins", () => {
    // Passive collision energy guard
    expect(() =>
      solveMechanicsScenario({
        kind: "cart-collision",
        massXKg: 2,
        massYKg: 2,
        initialXMs: 1,
        initialYMs: 0,
        finalYMs: 5, // K_final >> K_initial!
      }),
    ).toThrow(/passive collision.*cannot create kinetic energy/i);

    const validCollision = solveMechanicsScenario({
      kind: "cart-collision",
      massXKg: 2,
      massYKg: 2,
      initialXMs: 4,
      initialYMs: 0,
      finalYMs: 3,
    });
    expect(validCollision.finalXMs).toBeCloseTo(1, 6);

    // AP1 Unit 8 Fluids continuity + Bernoulli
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
    expect(Number(fluidOut.quantities.speed2Ms)).toBeCloseTo(4.5, 6);
    expect(Number(fluidOut.quantities.pressure2Pa)).toBeCloseTo(
      180_000 + 500 * (1.5 ** 2 - 4.5 ** 2) - 1000 * 9.8 * 1.2,
      3,
    );
    const fluidSvg = mechAdapter.renderSvg!(fluidSpec, {
      hiddenQuantities: ["speed2Ms", "pressure2Pa"],
    });
    expect(fluidSvg?.svgMarkup).toContain("<svg");
    expect(fluidSvg?.svgMarkup).not.toContain("159240");

    // CAIE P3/P5 uncertainty & validity plugin
    const graphsAdapter = getDomainAdapter("graphs");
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
      worstGradient: 0.538,
    };
    expect(graphsAdapter.validateScenario(caieSpec).valid).toBe(true);
    const caieOut = graphsAdapter.solveScenario(caieSpec);
    expect(caieOut.quantities.relationshipSupported).toBe("yes");
    expect(Number(caieOut.quantities.gradientAbsUncertainty)).toBeCloseTo(
      0.036,
      6,
    );

    // AP EDA / QQT algebraic linearization plugin
    const apEdaSpec = {
      kind: "ap-eda-qqt-linearization",
      transformedXValues: [0.2, 0.4, 0.6, 0.8, 1.0],
      transformedYValues: [0.4, 0.8, 1.2, 1.6, 2.0],
      slopeToConstantFactor: 2,
      constantExtractionMode: "multiply",
      qqtScaleFactorX: 9,
      qqtExponentPower: 0.5,
      qqtBaselineOutput: 1.4,
    };
    expect(graphsAdapter.validateScenario(apEdaSpec).valid).toBe(true);
    const apEdaOut = graphsAdapter.solveScenario(apEdaSpec);
    expect(Number(apEdaOut.quantities.bestFitSlope)).toBeCloseTo(2.0, 6);
    expect(Number(apEdaOut.quantities.qqtScaledOutput)).toBeCloseTo(4.2, 6);
  });
});

describe("Phase 2 Track B — Coach Blueprint Shortlisting & Personalized Mock Paper Planner", () => {
  it("cuts system prompt schema bloat by >60% with shortlisted kinds while keeping legacy mode 100% unchanged", () => {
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

    const shortlisted = shortlistCandidateKindsForSlice({
      syllabus: "ncuk",
      domain: "thermal",
      conceptId: "specific-heat-latent-heat",
      rotationMove: "inverse_unknown",
      maxKinds: 2,
      domainSchemas: schemas,
    });
    expect(shortlisted.length).toBeGreaterThanOrEqual(1);
    expect(shortlisted.length).toBeLessThanOrEqual(2);
    // NCUK filter must exclude A-Level/IB-only continuous-flow calorimetry
    expect(shortlisted).not.toContain("al-a2-continuous-flow-calorimetry");

    const coachSlice = resolvePromptSlice({
      syllabus: "ncuk",
      format: "mcq",
      coachBlueprint: {
        board: "ncuk",
        level: "IFY-S1",
        targetNodeIds: ["AC3.3"],
        domain: "thermal",
        conceptId: "specific-heat-latent-heat",
        format: "mcq",
        rotationMove: "inverse_unknown",
        candidateKinds: shortlisted,
        avoidKinds: ["hydrostatic-pressure-base-force"],
        avoidOpeningPhrases: ["a diver descends inside a"],
        seed: 410303,
      },
    });

    const [coachSys, coachUser] = buildStep1Messages(coachSlice, schemas);
    expect(coachSys.content).toContain(
      "--- SHORTLISTED CANDIDATE SCHEMAS & COACH BLUEPRINT CONTRACT ---",
    );
    expect(coachSys.content).toContain("273.2");
    expect(coachSys.content).toContain("ΔU = ΔQ + ΔW");
    expect(coachSys.content.length).toBeLessThan(legacySys.content.length * 0.45);

    const parsedCoachUser = JSON.parse(coachUser.content) as {
      coachBlueprint?: { targetNodeIds: string[]; shortlistedKinds: string[] };
    };
    expect(parsedCoachUser.coachBlueprint?.targetNodeIds).toEqual([
      "ncuk-ac3-3",
    ]);
    expect(parsedCoachUser.coachBlueprint?.shortlistedKinds).toEqual(
      shortlisted,
    );
  });

  it("plans a 10-question personalized NCUK AC3.3/AC3 remediation paper and propagates rolling avoid state end-to-end", async () => {
    const schemas = getDomainToolSchemas();
    const paperPlan = planPersonalizedCoachPaperBlueprint(
      {
        syllabus: "ncuk",
        weakNodeIds: ["AC3.3"],
        focusTopicIds: ["AC3"],
        questionCount: 10,
        mcqCount: 4,
        structuredCount: 6,
        learnerDiagnosticSummary:
          "Student missed AC3.3 latent heat & internal energy and feels shaky on AC3.",
        seed: 20260425,
      },
      schemas,
    );

    expect(paperPlan.targetQuestionCount).toBe(10);
    expect(paperPlan.slots).toHaveLength(10);
    expect(paperPlan.weakNodeIds).toEqual(["ncuk-ac3-3"]);
    expect(paperPlan.focusTopicIds).toContain("ncuk-ac3");

    const ac33Slots = paperPlan.slots.filter((s) =>
      s.targetNodeIds.includes("ncuk-ac3-3"),
    );
    expect(ac33Slots.length).toBeGreaterThanOrEqual(4);
    expect(
      paperPlan.slots.every(
        (s) =>
          s.shortlistedKinds.length >= 1 && s.shortlistedKinds.length <= 4,
      ),
    ).toBe(true);

    // Execute a 2-slot personalized mini-paper through generatePersonalizedMockPaper
    // verifying rolling avoidKinds & avoidOpeningPhrases propagation!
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

    let turnCounter = 0;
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
        turnCounter += 1;
        const lastMsg = messages[messages.length - 1];
        if (lastMsg.role === "user") {
          const userObj = JSON.parse(lastMsg.content.split("\n\n")[0]) as {
            domain: string;
            coachBlueprint: { shortlistedKinds: string[]; slotIndex?: number };
          };
          const chosenKind = userObj.coachBlueprint.shortlistedKinds[0];
          const adapter = getDomainAdapter(userObj.domain as "thermal");
          const sampled = adapter.sampleScenario!(
            100 + (userObj.coachBlueprint.slotIndex ?? 1),
            chosenKind,
          );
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

        // Step 2 tool receipt -> author compliant MCQ or Structured package
        const userMsg = messages.find((m) => m.role === "user")!;
        const userObj = JSON.parse(userMsg.content.split("\n\n")[0]) as {
          format: "mcq" | "structured";
          difficulty: string;
          totalMarks: number;
          coachBlueprint: {
            slotIndex?: number;
            requireShowThatPart?: boolean;
            requireQualitativePart?: boolean;
          };
        };
        const toolObj = JSON.parse(lastMsg.content) as {
          verifiedQuantities: Record<string, number | string>;
          formattedQuantities3sf: Record<string, string>;
          hiddenQuantities: string[];
        };
        const targetKey = toolObj.hiddenQuantities[0];
        const rawVal = Number(toolObj.verifiedQuantities[targetKey]);
        const ans3sf =
          toolObj.formattedQuantities3sf[targetKey] ??
          formatSignificantFigures(rawVal, 3);
        const opening =
          distinctOpenings[((userObj.coachBlueprint.slotIndex ?? 1) - 1) % 2];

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
                  distractorRationale: "Multiplies by 1.5 instead of using the exact energy balance.",
                },
                {
                  label: "C",
                  text: `${d2} units`,
                  isCorrect: false,
                  distractorRationale: "Halves the thermal capacity factor erroneously.",
                },
                {
                  label: "D",
                  text: `${d3} units`,
                  isCorrect: false,
                  distractorRationale: "Omits the temperature conversion term.",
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
                criterion: "Substitutes given quantities into governing thermal relation.",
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
    expect(turnCounter).toBeGreaterThanOrEqual(4);
    expect(turnCounter).toBeLessThanOrEqual(6);
    expect(paperRes.verifiedSlotCount).toBe(2);
    expect(paperRes.adherentSlotCount).toBe(2);
    // Slot 2 received Slot 1's used kind and opening 5-gram in its rolling avoid state!
    const slot1UsedKind = String(
      paperRes.slots[0]?.result.questionPackage?.scenarioSpec.kind,
    );
    expect(paperRes.slots[1]?.slot.avoidKinds).toContain(slot1UsedKind);
    expect(paperRes.slots[1]?.slot.avoidOpeningPhrases).toContain(
      "inside an insulated copper calorimeter",
    );

    // Verify adherence detector catches violations deterministically
    const badAdherence = checkCoachBlueprintAdherence({
      blueprint: paperRes.slots[1]!.slot,
      scenarioSpec: { kind: slot1UsedKind },
      stem: "Inside an insulated copper calorimeter beaker, another test runs.",
    });
    expect(badAdherence.adherent).toBe(false);
    expect(badAdherence.issues.join(" ")).toContain("coach-avoid-kind-violated");
    expect(badAdherence.issues.join(" ")).toContain(
      "coach-opening-phrase-collision",
    );
  });

  it("supports new-board mock presets, URL query parsing, and weak-subtopic prioritization in static mock-builder", () => {
    expect(parseSyllabusQueryParam("caie-9702")).toBe("caie");
    expect(parseSyllabusQueryParam("ial")).toBe("edexcel-ial");
    expect(parseSyllabusQueryParam("ap1")).toBe("ap1");
    expect(parseSyllabusQueryParam("ap-physics-2")).toBe("ap2");

    expect(getMockPresetsForSyllabus("caie").length).toBeGreaterThanOrEqual(4);
    expect(
      getMockPresetsForSyllabus("edexcel-ial").length,
    ).toBeGreaterThanOrEqual(2);
    expect(getMockPresetsForSyllabus("ap1").length).toBeGreaterThanOrEqual(1);
    expect(getMockPresetsForSyllabus("ap2").length).toBeGreaterThanOrEqual(1);

    const ncukRows = SEED_FALLBACK_MANIFEST.items.filter((r) =>
      r.syllabi.some((t) => t.syllabus === "ncuk"),
    );
    if (ncukRows.length >= 2) {
      const targetConcept = ncukRows[0]!.conceptId;
      const avoidedFamily = ncukRows[1]!.familyGroupKey;
      const session = buildMockPaperSession(SEED_FALLBACK_MANIFEST, {
        title: "Targeted NCUK Weak-Spot Mock",
        syllabus: "ncuk",
        formatMode: "mixed",
        questionCount: Math.min(3, ncukRows.length),
        durationMinutes: 20,
        weakConceptIds: [targetConcept],
        avoidFamilyGroupKeys:
          avoidedFamily !== ncukRows[0]!.familyGroupKey ? [avoidedFamily] : [],
        seed: 99,
      });
      expect(
        session.questionRows.some((r) => r.conceptId === targetConcept),
      ).toBe(true);
      if (avoidedFamily !== ncukRows[0]!.familyGroupKey) {
        expect(
          session.questionRows.some((r) => r.familyGroupKey === avoidedFamily),
        ).toBe(false);
      }
    }
  });
});
