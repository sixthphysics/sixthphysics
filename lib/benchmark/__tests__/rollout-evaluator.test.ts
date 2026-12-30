import {
  evaluateSingleRollout,
  extractStep2JsonObjectFromAssistantText,
  isTopLevelStep2PackageObject,
} from "@/lib/benchmark/rollout-evaluator";
import { BenchmarkPromptMetadata, ModelRolloutRecord } from "@/lib/benchmark/types";

describe("rollout-evaluator — Track 3 Step-2 JSON extraction & hardened gates", () => {
  it("rejects bracket-swapped outer JSON (grav-astro__seed4/5) and inner subpart objects as Step-2 packages", () => {
    // Exact grav-astro__seed4 bracket-swap bug (`"}]` instead of `"]}]`)
    const bracketSwapped =
      '{"format":"structured","difficulty":"higher","stem":"A planet has mass 3.26 × 10²⁴ kg and radius 1.01 × 10⁷ m.","parts":[{"partId":"a","prompt":"Find g.","marks":2,"targetQuantityKey":"surfaceFieldNkg","expectedAnswer":"2.13 N kg⁻¹","workingSteps":["g = GM/R² = 2.13 N kg⁻¹"]},{"partId":"b","prompt":"Find F.","marks":2,"targetQuantityKey":"gravitationalForceN","expectedAnswer":"23.5 N","workingSteps":["F = GMm/r² = 23.5 N"}],"workedSolution":"g = 2.13 N kg⁻¹.","markScheme":[{"code":"A1","partId":"a","criterion":"2.13","marks":2},{"code":"A1","partId":"b","criterion":"23.5","marks":2}],"totalMarks":4}';

    const resSwap = extractStep2JsonObjectFromAssistantText(bracketSwapped);
    expect(resSwap.ok).toBe(false);

    // Direct inner subpart object MUST NEVER pass as top-level Step-2 package
    const innerPartOnly = JSON.stringify({
      partId: "a",
      prompt: "Calculate g at the surface.",
      marks: 2,
      targetQuantityKey: "surfaceFieldNkg",
      expectedAnswer: "2.13 N kg⁻¹",
      workingSteps: ["g = GM / R² = 2.13 N kg⁻¹"],
    });
    const resInner = extractStep2JsonObjectFromAssistantText(innerPartOnly);
    expect(resInner.ok).toBe(false);
    expect(isTopLevelStep2PackageObject(JSON.parse(innerPartOnly))).toBe(false);

    // Valid top-level MCQ wrapped in <think> + code fence passes
    const validMcqRaw =
      '<think>reasoning</think>\n```json\n{"format":"mcq","difficulty":"standard","stem":"Calculate speed.","options":[{"label":"A","text":"5.0 m s⁻¹","isCorrect":true}],"workedSolution":"v = 5.0","markScheme":[],"totalMarks":1}\n```';
    const resValid = extractStep2JsonObjectFromAssistantText(validMcqRaw);
    expect(resValid.ok).toBe(true);
  });

  it("marks step2JsonValid=false in evaluateSingleRollout when Step-2 has the grav-astro bracket-swap bug", () => {
    const prompt: BenchmarkPromptMetadata = {
      id: "grav-astro-bracket-swap-test",
      syllabi: [{ syllabus: "ib", level: "HL", topicId: "ib-theme-d" }],
      domain: "grav-astro",
      conceptId: "gravitational-field-potential",
      templateArchetype: "planetary-field-potential",
      visualFamily: "grav-astro",
      format: "structured",
      difficulty: "higher",
      totalMarks: 4,
      seed: 4,
    };

    const rollout: ModelRolloutRecord = {
      id: "grav-astro__seed4",
      itemId: prompt.id,
      domain: "grav-astro",
      assistantStep1Raw: JSON.stringify({
        action: "solve_and_render_scenario",
        domain: "grav-astro",
        scenarioSpec: {
          kind: "planetary-field-potential",
          id: "ga-test",
          centralMassKg: 3.26e24,
          planetRadiusM: 1.01e7,
          probeRadiusM: 3.32e7,
          testMassKg: 119,
          plotQuantity: "potential",
        },
        hiddenQuantities: ["surfaceFieldNkg", "gravitationalForceN"],
        questionPlan: {
          targetSummary: "Compute surface field and exterior gravitational force",
        },
      }),
      assistantStep2Raw:
        '{"format":"structured","difficulty":"higher","stem":"A planet has mass 3.26 × 10²⁴ kg.","parts":[{"partId":"a","prompt":"Find g.","marks":2,"expectedAnswer":"2.13 N kg⁻¹","workingSteps":["g = 2.13 N kg⁻¹"}],"workedSolution":"2.13","markScheme":[],"totalMarks":2}',
    };

    const ev = evaluateSingleRollout(prompt, rollout);
    expect(ev.step1SolverPass).toBe(true);
    expect(ev.step2JsonValid).toBe(false);
    expect(ev.step2AuthorGatePass).toBe(false);
    expect(ev.endToEndVerified).toBe(false);
  });

  it("rejects Audit #30 (kinetic-theory 2x-off arithmetic, P–V graph & heating target-state trap) through evaluateSingleRollout", () => {
    const prompt: BenchmarkPromptMetadata = {
      id: "novel-alevel-0490",
      syllabi: [{ syllabus: "alevel", level: "Y13", topicId: "al-3-6" }],
      domain: "thermal",
      conceptId: "ideal-gas-kinetic-theory",
      templateArchetype: "kinetic-theory-heating",
      visualFamily: "thermal",
      format: "mcq",
      difficulty: "standard",
      totalMarks: 1,
      seed: 490,
    };

    const rollout: ModelRolloutRecord = {
      id: "novel-alevel-0490",
      itemId: "novel-alevel-0490",
      domain: "thermal",
      assistantStep1Raw: JSON.stringify({
        action: "solve_and_render_scenario",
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
        questionPlan: {
          targetSummary: "Determine final gas pressure after constant-volume heating",
        },
      }),
      assistantStep2Raw: JSON.stringify({
        format: "mcq",
        difficulty: "standard",
        stem: "A sealed container of fixed volume 0.025 m³ contains 0.4 mol of Argon-40 (Ar). The gas is heated at constant volume from 310 K to 620 K, as shown on the P–V graph. Take R = 8.31 J mol⁻¹ K⁻¹. Calculate the final pressure of the gas.",
        options: [
          { label: "A", text: "2.06 × 10⁴ Pa", isCorrect: false, distractorRationale: "Halves the initial pressure." },
          { label: "B", text: "1.03 × 10⁴ Pa", isCorrect: false, distractorRationale: "Quarters the initial pressure." },
          { label: "C", text: "4.12 × 10⁴ Pa", isCorrect: true },
          { label: "D", text: "8.24 × 10⁴ Pa", isCorrect: false, distractorRationale: "Doubles the initial pressure." },
        ],
        correctOptionIndex: 2,
        workedSolution:
          "At T₂ = 620 K, p₂ = nRT₂ / V = (0.4 × 8.31 × 620) / 0.025 = 4.12 × 10⁴ Pa.",
        markScheme: [{ code: "A1", criterion: "Obtains 4.12 × 10⁴ Pa (C).", marks: 1 }],
        totalMarks: 1,
      }),
    };

    const ev = evaluateSingleRollout(prompt, rollout);
    expect(ev.step1SolverPass).toBe(true);
    expect(ev.step2JsonValid).toBe(true);
    expect(ev.step2AuthorGatePass).toBe(false);
    expect(ev.endToEndVerified).toBe(false);
    const codes = ev.gateIssues.map((i) => i.code);
    expect(codes).toContain("inline-arithmetic-mismatch");
    expect(codes).toContain("prose-diagram-mismatch");
  });
});
