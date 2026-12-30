import {
  checkCandidateInlineArithmetic,
  checkInlineArithmeticInText,
  evaluateNumericExpression,
} from "@/lib/bank-pipeline/arithmetic-checker";
import { verifyCandidateWithGate } from "@/lib/bank-pipeline/package-gate";
import { buildSampleCandidates } from "@/lib/bank-pipeline/sample-candidates";
import { CandidateQuestionInput } from "@/lib/bank-pipeline/types";

describe("arithmetic-checker — safe pure-TS numeric expression evaluator", () => {
  it("evaluates arithmetic operators, scientific notation, Unicode superscripts, roots, trig (degrees), logs, and constants without eval()", () => {
    const cases: Array<[string, number, number?]> = [
      ["(0.4 × 8.31 × 620) / 0.025", 82435.2, 1e-2],
      ["(15 × 30) / (15 + 30)", 10, 1e-9],
      ["1.60 × 10⁻¹⁹ × 1200", 1.92e-16, 1e-25],
      ["1.60 \\times 10^{-19} \\times 4.12e4", 6.592e-15, 1e-24],
      ["238 / 5.67 × 10⁻⁸", 238 / 5.67e-8, 1],
      ["(238 / 5.67 × 10⁻⁸)^(1/4)", Math.pow(238 / 5.67e-8, 0.25), 1e-6],
      ["√(3 × 8.31 × 360 / 0.0202)", Math.sqrt((3 * 8.31 * 360) / 0.0202), 1e-6],
      ["286 / √2", 286 / Math.SQRT2, 1e-6],
      ["60.00 cos²(40°)", 60 * Math.pow(Math.cos((40 * Math.PI) / 180), 2), 1e-6],
      ["arcsin((1.33 / 1.46) sin 52°)", Math.asin((1.33 / 1.46) * Math.sin((52 * Math.PI) / 180)), 1e-6],
      ["tan⁻¹(2.214)", Math.atan(2.214), 1e-6],
      ["ln(2) × 12.5", Math.LN2 * 12.5, 1e-6],
      ["log(1000) + exp(0)", 4, 1e-9],
      ["2π(50)", 100 * Math.PI, 1e-6],
      ["|0.3125 − 0.3650|", 0.0525, 1e-9],
      ["10^3 × 10^{-6}", 1e-3, 1e-12],
      ["100% - 0.640%", 0.9936, 1e-9],
    ];

    for (const [expr, expected, tol = 1e-6] of cases) {
      const res = evaluateNumericExpression(expr);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(Math.abs(res.value - expected)).toBeLessThanOrEqual(tol);
      }
    }
  });

  it("refuses unbound symbolic expressions and never throws on arbitrary prose", () => {
    for (const sym of ["m a", "u + a t", "(3/2) R T", "k|q1|/r1^2", "hello world"]) {
      const res = evaluateNumericExpression(sym);
      expect(res.ok).toBe(false);
    }
  });

  it("accepts legitimate 2–3 sig fig rounded exam steps and SI unit conversions with zero false positives", () => {
    const validSnippets = [
      "P = 12.3² / 15 = 10.0 W.",
      "P = 0.360 × 0.138 = 0.0498 W.",
      "ΔT = 288 − 255 = 33.5 K.",
      "H = 172 − (5.00 × 10⁻³ × 4.18 × 10³ × 8.00) = 4.40 W.",
      "C_eq = (12 × 24)/(12 + 24) μF = 8.00 × 10⁻⁶ F.",
      "δ = 180° − 2(79°) = 22.0°.",
      "θ = tan⁻¹(2.214) = 65.7°.",
      "I = 0.520 × 2.50 × 10⁻³ = 1.30 × 10³ µA.",
      "Reflected = 100\\% - 0.640\\% = 99.4\\%.",
      "Gradient = (11.8 − 2) / 2 = 2(9.8)(0.25) = 4.90 m s⁻².",
      "(Z_Ba / Z_tissue)³ = (56 / 7)³ = 8³ = 512.",
      "BW = \\frac{1.50 \\times 10^6}{25.0} = 60\\,000\\text{ Hz} = 60.0 kHz.",
      "Total pixels = 2000^2 = 4.00 million pixels.",
      "ΔE = (3/2) R T = 1.5 × 8.31 × 440 = 5.48 × 10³ J mol⁻¹.",
      "sin θ_c = 1.33 / 1.46 = 0.9110, giving θ_c = arcsin(0.9110) = 65.6°.",
      "Applies Snell's law 1 sin 12.6° = 1.62 sin θ_axis.",
    ];

    for (const text of validSnippets) {
      expect(checkInlineArithmeticInText(text, "workedSolution")).toEqual([]);
    }
  });

  it("catches all 5 Audit 4 fatal inline arithmetic / formula defects (#30, #29, #21, #09, #10)", () => {
    // #30 novel-alevel-0490: 2x-off ideal gas arithmetic
    const m30 = checkInlineArithmeticInText(
      "At T₂ = 620 K, p₂ = nRT₂ / V = (0.4 × 8.31 × 620) / 0.025 = 4.12 × 10⁴ Pa.",
      "workedSolution",
    );
    expect(m30).toHaveLength(1);
    expect(m30[0].evaluatedLhs).toBeCloseTo(82435.2, 0);

    // #29 novel-ib-0058: bare-blackbody formula + T_s/sqrt(2) pasted over solver outputs
    const m29 = checkCandidateInlineArithmetic({
      workedSolution: "(a) $T_{\\text{s}} = 286 K$. (b) $T_{\\text{a}} = 241 K$.",
      parts: [
        {
          partId: "a",
          targetQuantityKey: "oneLayerSurfaceTempK",
          workingSteps: [
            "$T_{\\text{s}} = \\left(\\frac{S(1 - \\alpha)}{4\\sigma}\\right)^{1/4} = 286 K$.",
          ],
        },
        {
          partId: "b",
          targetQuantityKey: "oneLayerAtmosphereTempK",
          workingSteps: ["$T_{\\text{a}} = T_{\\text{s}} / \\sqrt{2} = 241 K$."],
        },
      ],
      markScheme: [
        {
          code: "M1",
          partId: "a",
          criterion: "Applies $T_{\\text{s}} = [S(1 - \\alpha)/(4\\sigma)]^{1/4}$.",
        },
      ],
      scenarioSpec: {
        kind: "ib-b2-greenhouse-albedo-balance",
        mode: "one-layer-balance",
        solarConstantWm2: 1360,
        albedo: 0.3,
        emissivity: 0.75,
      },
      verifiedQuantities: {
        bareBlackbodyTempK: 254.535566,
        oneLayerSurfaceTempK: 286.271735,
        oneLayerAtmosphereTempK: 240.724876,
      },
    });
    expect(m29.length).toBeGreaterThanOrEqual(3);

    // #21 novel-ncuk-0454: inverted Snell's law ratio
    const m21 = checkInlineArithmeticInText(
      "θ_2 = arcsin((1.33 / 1.46) sin 52°) = 59.9°.",
      "parts[c].workingSteps[0]",
    );
    expect(m21).toHaveLength(1);
    expect(m21[0].evaluatedLhs).toBeCloseTo(45.88, 1);

    // #09 novel-alevel-0372: fabricated intermediate electric field terms
    const m09 = checkCandidateInlineArithmetic({
      workedSolution:
        "Between opposite signs, |E| = k|q₁|/(0.2)² + k|q₂|/(0.4)² = 1.05 × 10³ N C⁻¹ + 1.42 × 10³ N C⁻¹ = 2.47 × 10³ N C⁻¹ (B).",
      scenarioSpec: {
        kind: "charge-field",
        chargesNC: [10, -4],
        separationM: 0.6,
        probeM: 0.2,
      },
      verifiedQuantities: { fieldNC: 2472.25 },
    });
    expect(m09).toHaveLength(1);
    expect(m09[0].message).toContain("term-by-term");

    // #10 graphs__seed7: both best-fit and worst-fit gradient equations are false
    const m10 = checkInlineArithmeticInText(
      "Best-fit gradient m = (150.4 − 112.0) / (80 − 10) = 0.480 kPa °C⁻¹. Worst-fit gradient m′ = (148.0 − 123.0) / (80 − 10) = 0.394 kPa °C⁻¹.",
      "workedSolution",
    );
    expect(m10).toHaveLength(2);
  });
});

describe("package-gate — Track 3 prose, diagram, unit & distractorRationale gates", () => {
  it("catches false-origin-gradient-experiment coordinate/unit/steepest-shallowest defects (#10 & #12)", () => {
    const cand12: CandidateQuestionInput = {
      id: "audit-12-repro",
      conceptId: "graphical-linearization-gradients",
      templateArchetype: "ncuk-false-origin-graph-uncertainty",
      seed: 1,
      syllabi: [{ syllabus: "alevel", level: "Y12", topicId: "al-3-1" }],
      format: "mcq",
      difficulty: "foundation",
      domain: "graphs",
      scenarioSpec: {
        kind: "false-origin-gradient-experiment",
        experimentType: "wire-extension-power-uncertainty",
        xMin: 0.2,
        xMax: 0.8,
        yMin: 0.8,
        yMax: 3.2,
        trueGradient: 2.95,
        trueIntercept: 0.82,
        errY: 0.2,
        xRead1: 0.2,
        xRead2: 0.8,
        diameterMm: 0.48,
        diameterUncMm: 0.012,
        sumReadingUncMm: 1,
      },
      hiddenQuantities: ["percentUncertaintyGradient"],
      targetQuantityKey: "percentUncertaintyGradient",
      requiredGivens: [],
      stem: "A student plots the suppressed-origin graph shown for a rubber band, with vertical error bars of ±0.2 mm. Two widely spaced points on the best-fit line are (0.200 m, 1.41 mm) and (0.800 m, 3.18 mm). The steepest acceptable line through all error bars has gradient 1.950 m mm m⁻¹. Calculate the percentage uncertainty in the gradient.",
      options: [
        { label: "A", text: "16.9%", isCorrect: false, distractorRationale: "Divides percentage uncertainty by two." },
        { label: "B", text: "33.9%", isCorrect: true },
        { label: "C", text: "1.00%", isCorrect: false, distractorRationale: "Reports absolute gradient uncertainty Δm directly." },
        { label: "D", text: "67.8%", isCorrect: false, distractorRationale: "Doubles the percentage uncertainty." },
      ],
      workedSolution:
        "Best-fit gradient m_best = (3.18 − 1.41) / (0.8 − 0.2) = 2.95 m mm m⁻¹. Steepest acceptable gradient m_worst = 1.950 m mm m⁻¹, so Δm = 2.95 − 1.950 = 1.00 m mm m⁻¹. Percentage uncertainty = (1.00 / 2.95) × 100% = 33.9%.",
      markScheme: [{ code: "A1", criterion: "Obtains 33.9%.", marks: 1 }],
      totalMarks: 1,
    };

    const res = verifyCandidateWithGate(cand12);
    expect(res.evaluation.valid).toBe(false);
    const codes = res.evaluation.issues.map((i) => i.code);
    expect(codes).toContain("prose-unit-mismatch");
    expect(codes).toContain("prose-diagram-mismatch");
    expect(
      res.evaluation.issues.some((i) => i.message.includes('contradicts diagram x-axis')),
    ).toBe(true);
    expect(
      res.evaluation.issues.some((i) => i.message.includes('as the "steepest" line')),
    ).toBe(true);
  });

  it("catches al-cg-iterative-rate-modelling linear-vs-semilog ln(A) mismatch (#11)", () => {
    const cand11: CandidateQuestionInput = {
      id: "audit-11-repro",
      conceptId: "exponential-decay-modelling",
      templateArchetype: "al-cg-iterative-rate-modelling",
      seed: 2,
      syllabi: [{ syllabus: "alevel", level: "Y13", topicId: "al-3-8" }],
      format: "structured",
      difficulty: "standard",
      domain: "graphs",
      scenarioSpec: {
        kind: "al-cg-iterative-rate-modelling",
        context: "radioactive-decay",
        initialValue: 1200,
        rateConstant: 0.08,
        stepDtS: 5,
        steps: 5,
        tangentTimeS: 5,
      },
      hiddenQuantities: ["halfLifeS"],
      requiredGivens: [],
      stem: "A radioactive sample starts with A₀ = 1200 Bq and λ = 0.080 s⁻¹. The graph shows ln(A / Bq) plotted against time t up to t = 25.0 s.",
      parts: [
        {
          partId: "a",
          prompt: "Determine the half-life from the straight line on the ln(A) against t graph.",
          marks: 2,
          targetQuantityKey: "halfLifeS",
          expectedAnswer: "8.66 s",
          workingSteps: ["T_1/2 = ln(2) / 0.080 = 8.66 s."],
        },
      ],
      workedSolution: "T_1/2 = ln(2) / 0.080 = 8.66 s.",
      markScheme: [{ code: "A1", partId: "a", criterion: "Obtains 8.66 s.", marks: 2 }],
      totalMarks: 2,
    };

    const res = verifyCandidateWithGate(cand11);
    expect(res.evaluation.valid).toBe(false);
    expect(res.evaluation.issues.some((i) => i.code === "prose-diagram-mismatch")).toBe(true);
  });

  it("catches kinetic-theory P–V diagram hallucination, heating target-state trap, and false arithmetic (#30)", () => {
    const cand30: CandidateQuestionInput = {
      id: "audit-30-repro",
      conceptId: "ideal-gas-kinetic-theory",
      templateArchetype: "kinetic-theory-heating",
      seed: 3,
      syllabi: [{ syllabus: "alevel", level: "Y13", topicId: "al-3-6" }],
      format: "mcq",
      difficulty: "standard",
      domain: "thermal",
      scenarioSpec: {
        kind: "kinetic-theory",
        gasLabel: "Argon-40 (Ar)",
        temperatureK: 310,
        molarMassKgPerMol: 0.04,
        moles: 0.4,
        volumeM3: 0.025,
        comparisonTemperatureK: 620,
      },
      hiddenQuantities: ["pressurePa"],
      targetQuantityKey: "pressurePa",
      requiredGivens: [],
      stem: "A sealed container of fixed volume 0.025 m³ contains 0.4 mol of Argon-40 (Ar). The gas is heated at constant volume from 310 K to 620 K, as shown on the P–V graph. Take R = 8.31 J mol⁻¹ K⁻¹. Calculate the final pressure of the gas.",
      options: [
        { label: "A", text: "2.06 × 10⁴ Pa", isCorrect: false, distractorRationale: "Divides pressure by 2." },
        { label: "B", text: "1.03 × 10⁴ Pa", isCorrect: false, distractorRationale: "Divides pressure by 4." },
        { label: "C", text: "4.12 × 10⁴ Pa", isCorrect: true },
        { label: "D", text: "8.24 × 10⁴ Pa", isCorrect: false, distractorRationale: "Doubles the initial pressure." },
      ],
      workedSolution:
        "At T₂ = 620 K, p₂ = nRT₂ / V = (0.4 × 8.31 × 620) / 0.025 = 4.12 × 10⁴ Pa.",
      markScheme: [{ code: "A1", criterion: "Obtains 4.12 × 10⁴ Pa (C).", marks: 1 }],
      totalMarks: 1,
    };

    const res = verifyCandidateWithGate(cand30);
    expect(res.evaluation.valid).toBe(false);
    const codes = res.evaluation.issues.map((i) => i.code);
    expect(codes).toContain("inline-arithmetic-mismatch");
    expect(codes).toContain("prose-diagram-mismatch");
    expect(
      res.evaluation.issues.some((i) => i.message.includes("heating/cooling target-state trap")),
    ).toBe(true);
    expect(
      res.evaluation.issues.some((i) => i.message.includes("does not render a P–V diagram")),
    ).toBe(true);
  });

  it("catches mechanical power written in V A instead of W (#06)", () => {
    const sample = buildSampleCandidates().find((c) => c.domain === "em-induction")!;
    const badPower: CandidateQuestionInput = {
      ...sample,
      id: "audit-06-va-unit",
      workedSolution: `${sample.workedSolution} Mechanical power P = 0.0498 V A.`,
    };
    const res = verifyCandidateWithGate(badPower);
    expect(res.evaluation.valid).toBe(false);
    expect(res.evaluation.issues.some((i) => i.code === "prose-unit-mismatch")).toBe(true);
  });

  it("catches tautological, half-direction-contradicted, and magnitude-contradicted MCQ distractorRationales (#01, #14, #26)", () => {
    const mcqBase = buildSampleCandidates()[2]; // circuits branch-heater, correct = 24.0 W (B)

    // Tautological "X instead of X" (#14)
    const tautologyRes = verifyCandidateWithGate({
      ...mcqBase,
      id: "tautology-rationale",
      options: mcqBase.options!.map((o) =>
        o.label === "A"
          ? {
              ...o,
              distractorRationale:
                "Divides by r² instead of r² when computing exterior field strength.",
            }
          : o,
      ),
    });
    expect(tautologyRes.evaluation.valid).toBe(false);
    expect(
      tautologyRes.evaluation.issues.some(
        (i) => i.code === "distractor-rationale-invalid",
      ),
    ).toBe(true);

    // Direction contradiction: claims half of answer when option > answer (#01)
    const halfDirectionRes = verifyCandidateWithGate({
      ...mcqBase,
      id: "half-direction-contradiction",
      options: mcqBase.options!.map((o) =>
        !o.isCorrect && Number(o.text.replace(/[^\d.]/g, "")) > 24
          ? {
              ...o,
              distractorRationale:
                "Calculates half of the parallel stage power by using an extra factor of one-half.",
            }
          : o,
      ),
    });
    expect(halfDirectionRes.evaluation.valid).toBe(false);
    expect(
      halfDirectionRes.evaluation.issues.some(
        (i) => i.code === "distractor-rationale-invalid",
      ),
    ).toBe(true);

    // Explicit arithmetic falsehood inside distractorRationale
    const arithRatRes = verifyCandidateWithGate({
      ...mcqBase,
      id: "arith-rationale-contradiction",
      options: mcqBase.options!.map((o) =>
        o.label === "A"
          ? {
              ...o,
              distractorRationale: "Computes 12 / 2 = 18.0 W instead of 24.0 W.",
            }
          : o,
      ),
    });
    expect(arithRatRes.evaluation.valid).toBe(false);
    expect(
      arithRatRes.evaluation.issues.some(
        (i) => i.code === "distractor-rationale-invalid",
      ),
    ).toBe(true);

    // Valid contrast rationales MUST NOT false-positive
    const validContrasts = verifyCandidateWithGate({
      ...mcqBase,
      id: "valid-contrasts",
      options: mcqBase.options!.map((o) =>
        o.label === "A"
          ? {
              ...o,
              distractorRationale:
                "Divides by √εᵣ instead of εᵣ, and uses 2L instead of 2L/3.",
            }
          : o,
      ),
    });
    expect(validContrasts.evaluation.valid).toBe(true);
  });
});
