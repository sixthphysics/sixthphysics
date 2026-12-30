import {
  buildScenarioFormulaBindings,
  checkCandidateInlineArithmetic,
  checkInlineArithmeticInText,
} from "./arithmetic-checker";
import {
  DomainRenderOutput,
  DomainSolveOutput,
  getDomainAdapter,
  hasDomainAdapter,
} from "./domain-registry";
import {
  buildOptionEquivalenceKey,
  computeStemFingerprint,
  computeStemSimilarity,
  extractNumbersFromPhysicsText,
  formatSignificantFigures,
  numbersAgreeWithinTolerance,
  SigFigToleranceOptions,
  textContainsNumericValue,
} from "./numeric-checker";
import { checkSvgHiddenQuantityLeaks, inspectSvgSanity } from "./svg-guard";
import {
  CandidateQuestionInput,
  GateDiagnosticIssue,
  MCQ_OPTION_LABELS,
  PackageGateEvaluation,
  QUESTION_DIFFICULTIES,
  QUESTION_FORMATS,
  QUESTION_STYLE_TAGS,
  RequiredGivenSpec,
  SYLLABUS_IDS,
} from "./types";

export interface ExistingStemEntry {
  id: string;
  stem: string;
  stemFingerprint: string;
}

export interface GateContextOptions {
  sigFigTolerance?: SigFigToleranceOptions;
  existingShardItems?: readonly ExistingStemEntry[];
  nearDuplicateSimilarityThreshold?: number;
}

export interface VerifiedCandidateExecution {
  evaluation: PackageGateEvaluation;
  solveOutput?: DomainSolveOutput;
  renderOutput?: DomainRenderOutput;
  effectiveSvgMarkup?: string;
  correctOptionIndex?: 0 | 1 | 2 | 3;
}

const DIRECTIONAL_PROSE_PATTERN =
  /\b(?:left|right|up|upward|upwards|down|downward|downwards|north|south|east|west|inward|outward|into|out of|towards?|away|oppos|clock|anticlock|counterclock|loss|lost|decreas|decelerat|retard)\b/i;

function textAgreesWithSignedGroundTruth(
  text: string,
  expected: number,
  tol: SigFigToleranceOptions,
): boolean {
  if (textContainsNumericValue(text, expected, tol)) {
    return true;
  }
  if (expected < 0 && DIRECTIONAL_PROSE_PATTERN.test(text)) {
    return textContainsNumericValue(text, Math.abs(expected), {
      ...tol,
      allowMagnitudeMatch: true,
    });
  }
  return false;
}

const PURE_UNIT_WORDS = new Set([
  "kg",
  "mg",
  "ug",
  "cm",
  "mm",
  "km",
  "nm",
  "pm",
  "fm",
  "ms",
  "us",
  "ns",
  "ps",
  "fs",
  "min",
  "hr",
  "kv",
  "mv",
  "kw",
  "mw",
  "gw",
  "ma",
  "ua",
  "na",
  "kj",
  "mj",
  "ev",
  "kev",
  "mev",
  "gev",
  "hz",
  "khz",
  "mhz",
  "ghz",
  "pa",
  "kpa",
  "mpa",
  "gpa",
  "kn",
  "mn",
  "uc",
  "nc",
  "pc",
  "uf",
  "nf",
  "pf",
  "mh",
  "mt",
  "ut",
  "wb",
  "bq",
  "mol",
  "ohm",
  "ohms",
]);

function countAlphabeticProseWords(text: string): number {
  const matches = text.match(/[A-Za-z]{2,}/g) ?? [];
  return matches.filter((word) => !PURE_UNIT_WORDS.has(word.toLowerCase()))
    .length;
}

function normalizeQualitativePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textAgreesWithQualitativeTruth(
  text: string,
  expected: string | boolean,
): boolean {
  const normalizedHaystack = normalizeQualitativePhrase(text);
  if (!normalizedHaystack) {
    return false;
  }
  if (typeof expected === "boolean") {
    const token = expected ? "true" : "false";
    const yesNo = expected ? "yes" : "no";
    return (
      new RegExp(`\\b${token}\\b`).test(normalizedHaystack) ||
      new RegExp(`\\b${yesNo}\\b`).test(normalizedHaystack)
    );
  }
  const normalizedExpected = normalizeQualitativePhrase(expected);
  if (!normalizedExpected) {
    return false;
  }
  return normalizedHaystack.includes(normalizedExpected);
}

function mergeSpecAndCandidateHiddenQuantities(
  scenarioSpec: Record<string, unknown>,
  candidateHiddenQuantities: readonly string[],
): string[] {
  const rawList: string[] = [];
  const specHidden = scenarioSpec.hiddenQuantities;
  if (Array.isArray(specHidden)) {
    for (const item of specHidden) {
      if (typeof item === "string" && item.trim()) {
        rawList.push(item.trim());
      }
    }
  }
  const visibility = scenarioSpec.visibility;
  if (visibility !== null && typeof visibility === "object" && !Array.isArray(visibility)) {
    const visHidden = (visibility as { hiddenQuantities?: unknown }).hiddenQuantities;
    if (Array.isArray(visHidden)) {
      for (const item of visHidden) {
        if (typeof item === "string" && item.trim()) {
          rawList.push(item.trim());
        }
      }
    }
  }
  for (const item of candidateHiddenQuantities) {
    if (typeof item === "string" && item.trim()) {
      rawList.push(item.trim());
    }
  }
  return [...new Set(rawList)];
}

const NON_PHYSICAL_VIEWPORT_SPEC_KEYS = new Set([
  "width",
  "height",
  "seed",
  "cyclesShown",
  "durationTimeConstants",
  "arcSweepDegrees",
  "maxPrincipalN",
  "domainLightSeconds",
  "numCycles",
  "sampleCount",
  "maxOrderShown",
]);

function deriveDefaultRequiredGivens(
  scenarioSpec: Record<string, unknown>,
  hiddenQuantities: readonly string[],
  hasSvg: boolean,
): RequiredGivenSpec[] {
  const hidden = new Set(hiddenQuantities);
  const givens: RequiredGivenSpec[] = [];
  for (const [key, value] of Object.entries(scenarioSpec)) {
    if (hidden.has(key) || NON_PHYSICAL_VIEWPORT_SPEC_KEYS.has(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      if (Math.abs(value) <= 1e-12) continue;
      givens.push({
        name: key,
        value,
        source: hasSvg ? "either" : "stem",
      });
    }
  }
  return givens;
}

const FALSE_ORIGIN_AXIS_UNITS: Readonly<
  Record<
    string,
    {
      xAllowed: readonly string[];
      yAllowed: readonly string[];
      xLabel: string;
      yLabel: string;
    }
  >
> = {
  "loaded-spring-false-origin": {
    xAllowed: ["N", "kN", "mN"],
    yAllowed: ["m", "cm", "mm"],
    xLabel: "Load F / N",
    yLabel: "Length L / m",
  },
  "pressure-temp-false-origin": {
    xAllowed: ["°C", "C", "K"],
    yAllowed: ["kPa", "Pa", "MPa"],
    xLabel: "Temperature θ / °C",
    yLabel: "Pressure p / kPa",
  },
  "wire-extension-power-uncertainty": {
    xAllowed: ["N", "kN", "mN"],
    yAllowed: ["mm", "m", "cm"],
    xLabel: "Tension F / N",
    yLabel: "Gauge length L / mm",
  },
};

function extractAxisUnitFromLabel(label: unknown): string | undefined {
  if (typeof label !== "string") return undefined;
  const m = /\/\s*(°C|[A-Za-zΩμ]+(?:\s*[A-Za-zΩμ0-9⁻^-]+)?)\s*$/.exec(
    label.trim(),
  );
  return m?.[1]?.trim();
}

function splitSentencesForGate(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/(?:\n+|(?<=[.!?])\s+(?=[A-Z($]))/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function checkFalseOriginGradientProseFidelity(
  candidate: CandidateQuestionInput,
  solveOutput: DomainSolveOutput,
  stemText: string,
  issues: GateDiagnosticIssue[],
): void {
  if (candidate.scenarioSpec.kind !== "false-origin-gradient-experiment") {
    return;
  }

  const bestGradient = solveOutput.quantities.bestGradient;
  const worstGradientSteep = solveOutput.quantities.worstGradientSteep;
  const worstGradientShallow = solveOutput.quantities.worstGradientShallow;
  const expType = String(candidate.scenarioSpec.experimentType ?? "");
  const defaults = FALSE_ORIGIN_AXIS_UNITS[expType];
  const specXUnit = extractAxisUnitFromLabel(candidate.scenarioSpec.xLabel);
  const specYUnit = extractAxisUnitFromLabel(candidate.scenarioSpec.yLabel);

  const xAllowed = specXUnit
    ? [specXUnit]
    : defaults
      ? defaults.xAllowed
      : undefined;
  const yAllowed = specYUnit
    ? [specYUnit]
    : defaults
      ? defaults.yAllowed
      : undefined;
  const xAxisDesc =
    typeof candidate.scenarioSpec.xLabel === "string"
      ? candidate.scenarioSpec.xLabel
      : (defaults?.xLabel ?? "x-axis");
  const yAxisDesc =
    typeof candidate.scenarioSpec.yLabel === "string"
      ? candidate.scenarioSpec.yLabel
      : (defaults?.yLabel ?? "y-axis");

  const allProseFields: { field: string; text: string }[] = [
    { field: "stem", text: stemText },
    { field: "workedSolution", text: candidate.workedSolution },
    ...(candidate.parts?.flatMap((p) => [
      { field: `parts[${p.partId}].prompt`, text: p.prompt },
      { field: `parts[${p.partId}].expectedAnswer`, text: p.expectedAnswer },
      ...p.workingSteps.map((s, idx) => ({
        field: `parts[${p.partId}].workingSteps[${idx}]`,
        text: s,
      })),
    ]) ?? []),
    ...candidate.markScheme.map((m, idx) => ({
      field: `markScheme[${idx}]`,
      text: m.criterion,
    })),
    ...(candidate.options?.map((o) => ({
      field: `options[${o.label}]`,
      text: o.text,
    })) ?? []),
  ];

  // 1. Reject malformed double-length gradient units like `m mm m⁻¹`, `mm m m⁻¹`, `m cm m⁻¹`
  const malformedUnitPattern =
    /\b(?:m\s+mm|mm\s+m|m\s+cm|cm\s+m|cm\s+mm|mm\s+cm)\s*(?:m|mm|cm)(?:⁻¹|\^\s*-1|\^\{\s*-1\s*\})|\b\d+(?:\.\d+)?\s+(?:m\s+mm|mm\s+m|m\s+cm|cm\s+m)\b/;
  for (const entry of allProseFields) {
    const m = malformedUnitPattern.exec(entry.text);
    if (m) {
      issues.push({
        code: "prose-unit-mismatch",
        stage: "prose-fidelity",
        message: `Malformed gradient unit "${m[0].trim()}" in ${entry.field} for false-origin-gradient-experiment`,
        actual: m[0].trim(),
        repairHint: `Use consistent compound axis units (${yAxisDesc} divided by ${xAxisDesc})`,
      });
      break;
    }
  }

  // 2. Check stem coordinate pairs `(x1 unitX, y1 unitY) and (x2 unitX, y2 unitY)`
  const coordPairPattern =
    /\(\s*([+-]?\d+(?:\.\d+)?)\s*(°C|[A-Za-zΩμ]+)?\s*,\s*([+-]?\d+(?:\.\d+)?)\s*(°C|[A-Za-zΩμ]+)?\s*\)\s*(?:and|to)\s*\(\s*([+-]?\d+(?:\.\d+)?)\s*(°C|[A-Za-zΩμ]+)?\s*,\s*([+-]?\d+(?:\.\d+)?)\s*(°C|[A-Za-zΩμ]+)?\s*\)/gi;

  for (const sentence of splitSentencesForGate(stemText)) {
    coordPairPattern.lastIndex = 0;
    let m = coordPairPattern.exec(sentence);
    while (m !== null) {
      const x1 = Number(m[1]);
      const ux1 = m[2]?.trim();
      const y1 = Number(m[3]);
      const uy1 = m[4]?.trim();
      const x2 = Number(m[5]);
      const ux2 = m[6]?.trim();
      const y2 = Number(m[7]);
      const uy2 = m[8]?.trim();

      if (xAllowed && ((ux1 && !xAllowed.includes(ux1)) || (ux2 && !xAllowed.includes(ux2)))) {
        issues.push({
          code: "prose-diagram-mismatch",
          stage: "prose-fidelity",
          message: `Stem x-coordinate unit "${ux1 ?? ux2}" contradicts diagram x-axis "${xAxisDesc}" (expected one of: ${xAllowed.join(", ")})`,
          expected: xAxisDesc,
          actual: ux1 ?? ux2,
          repairHint: `State stem coordinates using the diagram's exact x-axis unit (${xAllowed[0]})`,
        });
      }
      if (yAllowed && ((uy1 && !yAllowed.includes(uy1)) || (uy2 && !yAllowed.includes(uy2)))) {
        issues.push({
          code: "prose-diagram-mismatch",
          stage: "prose-fidelity",
          message: `Stem y-coordinate unit "${uy1 ?? uy2}" contradicts diagram y-axis "${yAxisDesc}" (expected one of: ${yAllowed.join(", ")})`,
          expected: yAxisDesc,
          actual: uy1 ?? uy2,
          repairHint: `State stem coordinates using the diagram's exact y-axis unit (${yAllowed[0]})`,
        });
      }

      if (
        Number.isFinite(x1) &&
        Number.isFinite(y1) &&
        Number.isFinite(x2) &&
        Number.isFinite(y2) &&
        Math.abs(x2 - x1) > 1e-12 &&
        typeof bestGradient === "number" &&
        Number.isFinite(bestGradient)
      ) {
        const slope = (y2 - y1) / (x2 - x1);
        const lowerSent = sentence.toLowerCase();
        const isSteepestSent =
          /\bsteepest\b/.test(lowerSent) && !/\bsteepest\s+or\s+shallowest\b/.test(lowerSent);
        const isShallowestSent =
          /\bshallowest\b/.test(lowerSent) && !/\bsteepest\s+or\s+shallowest\b/.test(lowerSent);
        const isBestFitSent =
          /\bbest[- ]fit\b|\bline\s+of\s+best\s+fit\b/.test(lowerSent) &&
          !isSteepestSent &&
          !isShallowestSent &&
          !/\bworst[- ]fit\b/.test(lowerSent);

        if (isBestFitSent) {
          const relDiff = Math.abs(slope - bestGradient) / Math.max(Math.abs(bestGradient), 1e-12);
          if (relDiff > 0.04) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `Stem best-fit coordinates (${x1}, ${y1}) and (${x2}, ${y2}) yield gradient ${slope.toPrecision(4)}, contradicting solver bestGradient = ${bestGradient.toPrecision(4)}`,
              expected: formatSignificantFigures(bestGradient, 3),
              actual: formatSignificantFigures(slope, 3),
              repairHint: "Ensure stem best-fit coordinates satisfy (y2 - y1) / (x2 - x1) = bestGradient",
            });
          }
        } else if (isSteepestSent) {
          if (slope < bestGradient * 0.985) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `Stem calls line through (${x1}, ${y1}) and (${x2}, ${y2}) (gradient ${slope.toPrecision(4)}) the "steepest" line, but it is shallower than bestGradient = ${bestGradient.toPrecision(4)}`,
              expected: `> ${formatSignificantFigures(bestGradient, 3)}`,
              actual: formatSignificantFigures(slope, 3),
              repairHint: "Use 'shallowest' for a line with gradient < bestGradient, or give coordinates for worstGradientSteep",
            });
          } else if (
            typeof worstGradientSteep === "number" &&
            Number.isFinite(worstGradientSteep) &&
            Math.abs(slope - worstGradientSteep) / Math.max(Math.abs(worstGradientSteep), 1e-12) > 0.04
          ) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `Stem steepest-line coordinates yield gradient ${slope.toPrecision(4)}, contradicting worstGradientSteep = ${worstGradientSteep.toPrecision(4)}`,
              expected: formatSignificantFigures(worstGradientSteep, 3),
              actual: formatSignificantFigures(slope, 3),
            });
          }
        } else if (isShallowestSent) {
          if (slope > bestGradient * 1.015) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `Stem calls line through (${x1}, ${y1}) and (${x2}, ${y2}) (gradient ${slope.toPrecision(4)}) the "shallowest" line, but it is steeper than bestGradient = ${bestGradient.toPrecision(4)}`,
              expected: `< ${formatSignificantFigures(bestGradient, 3)}`,
              actual: formatSignificantFigures(slope, 3),
            });
          } else if (
            typeof worstGradientShallow === "number" &&
            Number.isFinite(worstGradientShallow) &&
            Math.abs(slope - worstGradientShallow) / Math.max(Math.abs(worstGradientShallow), 1e-12) > 0.04
          ) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `Stem shallowest-line coordinates yield gradient ${slope.toPrecision(4)}, contradicting worstGradientShallow = ${worstGradientShallow.toPrecision(4)}`,
              expected: formatSignificantFigures(worstGradientShallow, 3),
              actual: formatSignificantFigures(slope, 3),
            });
          }
        }
      }
      m = coordPairPattern.exec(sentence);
    }
  }

  // 3. Steepest vs shallowest polarity on explicitly stated gradient values
  if (typeof bestGradient === "number" && Number.isFinite(bestGradient)) {
    const polarityFields = [
      { field: "stem", text: stemText },
      { field: "workedSolution", text: candidate.workedSolution },
      ...(candidate.parts?.flatMap((p) =>
        p.workingSteps.map((s, idx) => ({
          field: `parts[${p.partId}].workingSteps[${idx}]`,
          text: s,
        })),
      ) ?? []),
    ];

    const steepestGradPattern =
      /\bsteepest(?:\s+acceptable)?(?:\s+worst[- ]fit)?(?:\s+straight)?\s+(?:line[^.;\n]*?\b(?:has\s+gradient|gradient\s+(?:is|of|=))|gradient\s*(?:m[_a-z′']*\s*)?(?:is|of|=))\s*((?:[^.;,\n]|\.(?=\d))+)/i;
    const shallowestGradPattern =
      /\bshallowest(?:\s+acceptable)?(?:\s+worst[- ]fit)?(?:\s+straight)?\s+(?:line[^.;\n]*?\b(?:has\s+gradient|gradient\s+(?:is|of|=))|gradient\s*(?:m[_a-z′']*\s*)?(?:is|of|=))\s*((?:[^.;,\n]|\.(?=\d))+)/i;

    for (const entry of polarityFields) {
      for (const sentence of splitSentencesForGate(entry.text)) {
        if (/\bsteepest\s+or\s+shallowest\b/i.test(sentence)) continue;

        const mSteep = steepestGradPattern.exec(sentence);
        if (mSteep) {
          const nums = extractNumbersFromPhysicsText(mSteep[1]);
          const stated = nums[0]?.rawValue;
          if (
            stated !== undefined &&
            Number.isFinite(stated) &&
            stated < bestGradient * 0.985
          ) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `${entry.field} describes gradient ${formatSignificantFigures(stated, 3)} as the "steepest" line, but it is strictly shallower than bestGradient = ${formatSignificantFigures(bestGradient, 3)} (worstGradientShallow = ${typeof worstGradientShallow === "number" ? formatSignificantFigures(worstGradientShallow, 3) : "n/a"})`,
              expected: `> ${formatSignificantFigures(bestGradient, 3)}`,
              actual: stated,
              repairHint:
                'Call a worst-fit line with gradient < bestGradient the "shallowest" acceptable line (or use worstGradientSteep for "steepest")',
            });
          }
        }

        const mShallow = shallowestGradPattern.exec(sentence);
        if (mShallow) {
          const nums = extractNumbersFromPhysicsText(mShallow[1]);
          const stated = nums[0]?.rawValue;
          if (
            stated !== undefined &&
            Number.isFinite(stated) &&
            stated > bestGradient * 1.015
          ) {
            issues.push({
              code: "prose-diagram-mismatch",
              stage: "prose-fidelity",
              message: `${entry.field} describes gradient ${formatSignificantFigures(stated, 3)} as the "shallowest" line, but it is strictly steeper than bestGradient = ${formatSignificantFigures(bestGradient, 3)}`,
              expected: `< ${formatSignificantFigures(bestGradient, 3)}`,
              actual: stated,
              repairHint:
                'Call a worst-fit line with gradient > bestGradient the "steepest" acceptable line (or use worstGradientShallow for "shallowest")',
            });
          }
        }
      }
    }
  }
}

function checkDiagramProseAndUnitFidelity(
  candidate: CandidateQuestionInput,
  solveOutput: DomainSolveOutput,
  stemText: string,
  studentProse: string,
  correctOptionIndex: 0 | 1 | 2 | 3 | undefined,
  issues: GateDiagnosticIssue[],
): void {
  const kind =
    typeof candidate.scenarioSpec.kind === "string"
      ? candidate.scenarioSpec.kind
      : "";

  // 1. `al-cg-iterative-rate-modelling` renders a linear N/Q vs t curve + Euler table,
  //    NEVER a straight-line semilog `ln(A)` vs `t` graph (catches Audit #11).
  if (kind === "al-cg-iterative-rate-modelling") {
    const semilogClaim =
      /\bln\s*\([^)]*\)\s*(?:against|vs\.?|versus|plotted\s+against)\s*(?:time\b|t\b)|\bgraph\s+(?:shows|plots)\s+ln\s*\(|\bstraight\s+line\s+on\s+the\s+ln\s*\(/i;
    if (semilogClaim.test(studentProse)) {
      issues.push({
        code: "prose-diagram-mismatch",
        stage: "prose-fidelity",
        message:
          'al-cg-iterative-rate-modelling renders a linear exponential decay curve with Euler steps, not a straight-line ln(A) vs t semilog graph',
        repairHint:
          "Describe the rendered linear decay curve and iterative Euler steps (or select a semilog graph scenario kind)",
      });
    }
  }

  // 2. Non-existent `P–V graph` / `P–V diagram` on thermal kinds without PV diagrams
  //    (especially `kinetic-theory`, which renders Maxwell–Boltzmann speed curves; catches Audit #30).
  if (candidate.domain === "thermal" && kind !== "thermodynamic-process") {
    const pvClaim =
      kind === "kinetic-theory"
        ? /\b(?:p\s*[–—-]\s*v|pressure\s*[–—-]\s*volume)\s+(?:graph|diagram|plot|curve)\b/i
        : /\b(?:on|from|in|of)\s+the\s+(?:shown\s+)?(?:p\s*[–—-]\s*v|pressure\s*[–—-]\s*volume)\s+(?:graph|diagram|plot|curve)\b/i;
    if (pvClaim.test(studentProse)) {
      issues.push({
        code: "prose-diagram-mismatch",
        stage: "prose-fidelity",
        message: `Scenario kind "${kind}" does not render a P–V diagram, yet student prose references a P–V graph/diagram`,
        repairHint:
          "Reference the actual rendered diagram (e.g. Maxwell–Boltzmann speed distribution for kinetic-theory) or remove the non-existent P–V graph reference",
      });
    }
  }

  // 3. Mechanical/real power unit `V A` guard (catches Audit #06: `0.0498 V A` in motional-emf-rails)
  const allText = [
    stemText,
    candidate.workedSolution,
    ...(candidate.parts?.flatMap((p) => [
      p.prompt,
      p.expectedAnswer,
      ...p.workingSteps,
    ]) ?? []),
    ...candidate.markScheme.map((m) => m.criterion),
    ...(candidate.options?.map((o) => o.text) ?? []),
  ].join(" \n ");

  const isApparentPowerContext =
    /\b(?:apparent\s+power|reactive\s+power|power\s+factor|volt[- ]amperes?)\b/i.test(
      allText,
    );
  if (!isApparentPowerContext) {
    const vaMatch = /(\d+(?:\.\d+)?)\s*V\s+A(?![A-Za-z⁻^-])/.exec(allText);
    if (vaMatch) {
      issues.push({
        code: "prose-unit-mismatch",
        stage: "prose-fidelity",
        message: `Uses volt-ampere unit "${vaMatch[0].trim()}" instead of watts ("W") for mechanical/real electrical power`,
        expected: "W",
        actual: vaMatch[0].trim(),
        repairHint: 'Express real electrical and mechanical power in watts ("W"), not "V A"',
      });
    }
  }

  // 4. `kinetic-theory` heating/cooling target-state trap (catches Audit #30):
  //    Stem heats/cools gas from T1 -> T2 and asks for the *final* pressure,
  //    while the keyed answer matches initial `verifiedQuantities.pressurePa` at T1.
  if (kind === "kinetic-theory") {
    const t1 = candidate.scenarioSpec.temperatureK;
    const t2 = candidate.scenarioSpec.comparisonTemperatureK;
    const p1 = solveOutput.quantities.pressurePa;
    if (
      typeof t1 === "number" &&
      typeof t2 === "number" &&
      typeof p1 === "number" &&
      Number.isFinite(t1) &&
      Number.isFinite(t2) &&
      Number.isFinite(p1) &&
      t1 > 0 &&
      t2 > 0 &&
      Math.abs(t2 - t1) / t1 > 0.05
    ) {
      const heatCoolMatch =
        /(?:heated|cooled|warmed|raised|lowered|increased|decreased|changed)[^.?!]*?\bfrom\b[^.?!]*?(\d+(?:\.\d+)?)\s*K[^.?!]*?\bto\b[^.?!]*?(\d+(?:\.\d+)?)\s*K/i.exec(
          stemText,
        );
      if (heatCoolMatch) {
        const fromT = Number(heatCoolMatch[1]);
        const toT = Number(heatCoolMatch[2]);
        const matchesSpecTemps =
          Math.abs(fromT - t1) / t1 <= 0.02 &&
          Math.abs(toT - t2) / t2 <= 0.02;
        if (matchesSpecTemps) {
          const expectedFinalP = p1 * (t2 / t1);
          const asksFinalPressurePattern =
            /\b(?:final|new|resulting|heated|cooled)\s+(?:gas\s+)?pressure\b|\bpressure\s+(?:after\s+(?:heating|cooling)|at\s+(?:the\s+)?(?:final|higher|lower|new)\s+temperature|at\s+T[₂2])\b/i;

          if (
            candidate.format === "mcq" &&
            correctOptionIndex !== undefined &&
            candidate.options &&
            asksFinalPressurePattern.test(stemText)
          ) {
            const correctOpt = candidate.options[correctOptionIndex];
            const matchesInitialP = textContainsNumericValue(
              correctOpt.text,
              p1,
              { significantFigures: 3, relativeTolerance: 0.02 },
            );
            const matchesFinalP = textContainsNumericValue(
              correctOpt.text,
              expectedFinalP,
              { significantFigures: 3, relativeTolerance: 0.03 },
            );
            if (matchesInitialP && !matchesFinalP) {
              issues.push({
                code: "prose-diagram-mismatch",
                stage: "ground-truth",
                message: `kinetic-theory heating/cooling target-state trap: stem changes temperature ${t1} K -> ${t2} K and asks for final pressure (${formatSignificantFigures(expectedFinalP, 3)} Pa), but keyed option ${correctOpt.label} ("${correctOpt.text}") matches initial pressure at ${t1} K (${formatSignificantFigures(p1, 3)} Pa)`,
                expected: formatSignificantFigures(expectedFinalP, 3),
                actual: correctOpt.text,
                repairHint: `Key the final pressure p₂ = p₁ × (T₂/T₁) = ${formatSignificantFigures(expectedFinalP, 3)} Pa (or ask for the initial pressure at ${t1} K)`,
              });
            }
          }

          if (candidate.format === "structured" && candidate.parts) {
            for (const part of candidate.parts) {
              if (!asksFinalPressurePattern.test(part.prompt)) continue;
              const matchesInitialP = textContainsNumericValue(
                part.expectedAnswer,
                p1,
                { significantFigures: 3, relativeTolerance: 0.02 },
              );
              const matchesFinalP = textContainsNumericValue(
                part.expectedAnswer,
                expectedFinalP,
                { significantFigures: 3, relativeTolerance: 0.03 },
              );
              if (matchesInitialP && !matchesFinalP) {
                issues.push({
                  code: "prose-diagram-mismatch",
                  stage: "ground-truth",
                  message: `kinetic-theory subpart "${part.partId}" asks for final pressure after ${t1} K -> ${t2} K (${formatSignificantFigures(expectedFinalP, 3)} Pa), but expectedAnswer ("${part.expectedAnswer}") matches initial pressure at ${t1} K (${formatSignificantFigures(p1, 3)} Pa)`,
                  expected: formatSignificantFigures(expectedFinalP, 3),
                  actual: part.expectedAnswer,
                });
              }
            }
          }
        }
      }
    }
  }
}

function normalizeTautologyPhrase(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/^the\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSingleComparableValue(text: string): number | undefined {
  const mentions = extractNumbersFromPhysicsText(text);
  if (mentions.length !== 1) return undefined;
  const m = mentions[0];
  return m.siBaseValue ?? m.rawValue;
}

function checkMcqDistractorRationales(
  candidate: CandidateQuestionInput,
  solveOutput: DomainSolveOutput,
  correctOptionIndex: 0 | 1 | 2 | 3 | undefined,
  issues: GateDiagnosticIssue[],
): void {
  if (
    candidate.format !== "mcq" ||
    !candidate.options ||
    correctOptionIndex === undefined
  ) {
    return;
  }

  const correctOpt = candidate.options[correctOptionIndex];
  const correctVal = extractSingleComparableValue(correctOpt.text);
  const bindings = buildScenarioFormulaBindings(
    candidate.scenarioSpec,
    solveOutput.quantities,
  );

  // Verb-object tautology: e.g. `Divides by r² instead of r² when computing...`
  const verbTautologyPattern =
    /\b(?:uses|using|divides?\s+by|multiplies?\s+by|substitutes?|takes?|applies?|retains?|keeps?|evaluates?|computes?|calculates?|measures?|treats?)\s+([^,.;:()]+?)\s+(?:instead\s+of|rather\s+than)\s+(?:by\s+)?([^,.;:()]+?)(?=\s+(?:when|while|for|in|to|as|where|giving|yielding|which|and|or)\b|[,.;:()]|$)/gi;

  for (const opt of candidate.options) {
    if (opt.isCorrect) continue;
    const rationale = opt.distractorRationale?.trim();
    if (!rationale) continue;

    // 1. Tautological "X instead of X" / "X rather than X" -> HARD FAIL
    verbTautologyPattern.lastIndex = 0;
    let tm = verbTautologyPattern.exec(rationale);
    let flaggedTautology = false;
    while (tm !== null) {
      const left = normalizeTautologyPhrase(tm[1]);
      const right = normalizeTautologyPhrase(tm[2]);
      if (left.length >= 1 && left === right) {
        issues.push({
          code: "distractor-rationale-invalid",
          stage: "mcq",
          message: `Distractor ${opt.label} has tautological rationale ("${tm[1].trim()}" instead of "${tm[2].trim()}"): "${rationale}"`,
          actual: rationale,
          repairHint:
            "Explain the distinct misconception formula or substitution that produces this distractor value",
        });
        flaggedTautology = true;
        break;
      }
      tm = verbTautologyPattern.exec(rationale);
    }
    if (flaggedTautology) continue;

    // 2. Explicit inline arithmetic contradiction inside distractorRationale
    const ratArithMismatches = checkInlineArithmeticInText(
      rationale,
      `options[${opt.label}].distractorRationale`,
      { relativeTolerance: 0.04, bindings },
    );
    for (const mismatch of ratArithMismatches) {
      issues.push({
        code: "distractor-rationale-invalid",
        stage: "mcq",
        message: `Distractor ${opt.label} rationale contains false arithmetic: ${mismatch.message}`,
        expected: mismatch.evaluatedLhs.toPrecision(4),
        actual: mismatch.rhsRaw,
      });
    }

    // 3. Explicit numeric-value claims & direction/scale contradictions vs option value
    const distVal = extractSingleComparableValue(opt.text);
    if (
      correctVal !== undefined &&
      distVal !== undefined &&
      Math.abs(correctVal) > 1e-30 &&
      Math.abs(distVal) > 1e-30
    ) {
      const absCorrect = Math.abs(correctVal);
      const absDist = Math.abs(distVal);

      // 3a. Explicit "half of <number>" or "twice/double <number>" inside rationale
      const halfOfNumMatch =
        /\b(?:one[- ]half|half)\s+of\s+([+-]?\d+(?:\.\d+)?(?:\s*(?:×|\\times)\s*10(?:[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\(?[+-]?\d+\)?)|[eE][+-]?\d+)?)(?:\s*(°C|[A-Za-zΩμ]+))?/i.exec(
          rationale,
        );
      if (halfOfNumMatch) {
        const mentioned = extractNumbersFromPhysicsText(
          `${halfOfNumMatch[1]}${halfOfNumMatch[2] ? ` ${halfOfNumMatch[2]}` : ""}`,
        )[0];
        if (mentioned) {
          const baseVal = mentioned.siBaseValue ?? mentioned.rawValue;
          const expectedHalf = Math.abs(baseVal) * 0.5;
          if (
            expectedHalf > 1e-30 &&
            Math.abs(absDist - expectedHalf) / Math.max(absDist, expectedHalf) >
              0.15
          ) {
            issues.push({
              code: "distractor-rationale-invalid",
              stage: "mcq",
              message: `Distractor ${opt.label} ("${opt.text}") contradicts its rationale claiming half of ${halfOfNumMatch[1]} (expected ~${formatSignificantFigures(expectedHalf, 3)})`,
              expected: formatSignificantFigures(expectedHalf, 3),
              actual: opt.text,
            });
          }
        }
      }

      // 3b. Claims "calculates half of the [target]" / "extra factor of one-half"
      //     yet distractor magnitude is STRICTLY GREATER than correct answer (catches Audit #01!)
      const claimsHalfOfAnswer =
        /\b(?:calculates?|computes?|takes?|gives?)\s+(?:one[- ]half|half)\s+of\s+the\b|\bextra\s+factor\s+of\s+(?:one[- ]half|1\/2|½|0\.5)\b/i.test(
          rationale,
        );
      const mentionsOmitOrInverse =
        /\b(?:omits?|forgets?|drops?|misses?|instead\s+of\s+(?:taking\s+)?(?:one[- ]half|half)|denominator|inverse|inversely|reciprocal)\b/i.test(
          rationale,
        );
      if (
        claimsHalfOfAnswer &&
        !mentionsOmitOrInverse &&
        absDist > absCorrect * 1.05
      ) {
        issues.push({
          code: "distractor-rationale-invalid",
          stage: "mcq",
          message: `Distractor ${opt.label} ("${opt.text}") is larger than correct answer ("${correctOpt.text}"), contradicting rationale claiming half / extra factor of one-half: "${rationale}"`,
          expected: `< ${correctOpt.text}`,
          actual: opt.text,
        });
      }

      // 3c. Simple factor-of-2 / one-half omission cannot cause an order-of-magnitude (>100×) jump
      //     (catches Audit #26 Option D: 7.09×10¹⁰ pm vs 35.4 pm claiming "Forgets the factor of 2")
      const claimsOnlyFactorTwo =
        /\b(?:forgets?|omits?|drops?|misses?)\s+(?:the\s+)?factor\s+of\s+(?:2|two|½|1\/2|one[- ]half)\b/i.test(
          rationale,
        );
      const mentionsScaleOrUnitError =
        /\b(?:power\s+of\s+ten|10\^|prefix|unit|conversion|cm|mm|nm|pm|km|kilo|milli|micro|nano|pico|exponent|order\s+of\s+magnitude)\b/i.test(
          rationale,
        );
      if (claimsOnlyFactorTwo && !mentionsScaleOrUnitError) {
        const magRatio = Math.max(absDist / absCorrect, absCorrect / absDist);
        if (magRatio > 100) {
          issues.push({
            code: "distractor-rationale-invalid",
            stage: "mcq",
            message: `Distractor ${opt.label} ("${opt.text}") differs from correct answer ("${correctOpt.text}") by ${magRatio.toExponential(2)}×, contradicting rationale attributing it solely to a missing factor of 2/½`,
            actual: opt.text,
          });
        }
      }

      // 3d. Claims "adds the two ... magnitudes instead of subtracting" when workedSolution
      //     actually adds them and |distractor| < |correct| (catches Audit #08!)
      if (
        /\badds?\s+(?:the\s+)?(?:two\s+)?(?:field\s+|force\s+|vector\s+)?magnitudes?\s+(?:instead\s+of|rather\s+than)\s+subtracting\b/i.test(
          rationale,
        ) &&
        absDist < absCorrect * 0.95 &&
        /\b(?:add\s+in\s+magnitude|summing|same\s+direction|same[- ]sense)\b/i.test(
          candidate.workedSolution,
        )
      ) {
        issues.push({
          code: "distractor-rationale-invalid",
          stage: "mcq",
          message: `Distractor ${opt.label} ("${opt.text}") is smaller than correct answer ("${correctOpt.text}") while rationale claims it adds magnitudes instead of subtracting (reversing actual worked-solution physics)`,
          actual: rationale,
        });
      }
    }
  }
}

/**
 * Deterministic verification gate for candidate physics question packages.
 * Solves scenario physics, renders deterministic SVGs, and enforces all
 * physical, numerical, structural, SVG non-leakage, and deduplication invariants.
 */
export function verifyCandidateWithGate(
  candidate: CandidateQuestionInput,
  options: GateContextOptions = {},
): VerifiedCandidateExecution {
  const issues: GateDiagnosticIssue[] = [];
  const passedChecks: string[] = [];
  const tol: SigFigToleranceOptions = {
    significantFigures: options.sigFigTolerance?.significantFigures ?? 3,
    relativeTolerance: options.sigFigTolerance?.relativeTolerance ?? 0.01,
    absoluteZeroTolerance:
      options.sigFigTolerance?.absoluteZeroTolerance ?? 1e-9,
  };
  const similarityThreshold = options.nearDuplicateSimilarityThreshold ?? 0.9;

  const stemText = typeof candidate.stem === "string" ? candidate.stem.trim() : "";
  const stemFingerprint = computeStemFingerprint(stemText);

  // --------------------------------------------------------------------------
  // 1. Candidate Schema Validation
  // --------------------------------------------------------------------------
  if (!candidate.id || !candidate.id.trim()) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: "Candidate id must be a non-empty string",
    });
  }
  if (!candidate.conceptId?.trim() || !candidate.templateArchetype?.trim()) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: "conceptId and templateArchetype must be non-empty strings",
    });
  }
  if (!Number.isInteger(candidate.seed)) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: `Candidate seed must be an integer; received ${String(candidate.seed)}`,
    });
  }
  if (!Array.isArray(candidate.syllabi) || candidate.syllabi.length === 0) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: "Candidate must declare at least one syllabus tag",
    });
  } else {
    for (const tag of candidate.syllabi) {
      if (
        !SYLLABUS_IDS.includes(tag.syllabus) ||
        !tag.level?.trim() ||
        !tag.topicId?.trim()
      ) {
        issues.push({
          code: "invalid-candidate-schema",
          stage: "schema",
          message: `Invalid syllabus tag: ${JSON.stringify(tag)}`,
        });
      }
    }
  }
  if (!QUESTION_FORMATS.includes(candidate.format)) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: `Unsupported format: ${String(candidate.format)}`,
    });
  }
  if (!QUESTION_DIFFICULTIES.includes(candidate.difficulty)) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: `Unsupported difficulty: ${String(candidate.difficulty)}`,
    });
  }
  if (
    candidate.questionStyle !== undefined &&
    !QUESTION_STYLE_TAGS.includes(candidate.questionStyle)
  ) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: `Unsupported questionStyle: ${String(candidate.questionStyle)}`,
    });
  }
  if (!stemText) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: "Candidate stem must not be empty",
    });
  }
  if (!candidate.workedSolution?.trim()) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: "Candidate workedSolution must not be empty",
    });
  }
  if (!Number.isInteger(candidate.totalMarks) || candidate.totalMarks < 1) {
    issues.push({
      code: "invalid-candidate-schema",
      stage: "schema",
      message: `totalMarks must be a positive integer; received ${String(candidate.totalMarks)}`,
    });
  }

  if (issues.length > 0) {
    return {
      evaluation: {
        valid: false,
        passedChecks,
        issues,
        stemFingerprint,
      },
    };
  }
  passedChecks.push("schema-valid");

  // --------------------------------------------------------------------------
  // 2. Domain Adapter & Deterministic Solver Verification
  // --------------------------------------------------------------------------
  if (!hasDomainAdapter(candidate.domain)) {
    issues.push({
      code: "unknown-domain",
      stage: "solver",
      message: `Domain "${String(candidate.domain)}" is not registered in domain-registry`,
      repairHint: "Use a registered domain or register the visual module first",
    });
    return {
      evaluation: {
        valid: false,
        passedChecks,
        issues,
        stemFingerprint,
      },
    };
  }

  const adapter = getDomainAdapter(candidate.domain);
  const scenarioCheck = adapter.validateScenario(candidate.scenarioSpec);
  if (!scenarioCheck.valid) {
    for (const msg of scenarioCheck.issues) {
      issues.push({
        code: "scenario-validation-failed",
        stage: "solver",
        message: msg,
        repairHint:
          "Adjust scenarioSpec physical parameters so all domain constraints hold",
      });
    }
    return {
      evaluation: {
        valid: false,
        passedChecks,
        issues,
        stemFingerprint,
      },
    };
  }

  let solveOutput: DomainSolveOutput;
  try {
    solveOutput = adapter.solveScenario(candidate.scenarioSpec);
  } catch (error) {
    issues.push({
      code: "solver-error",
      stage: "solver",
      message: error instanceof Error ? error.message : String(error),
      repairHint: "Fix invalid scenarioSpec parameters causing solver exception",
    });
    return {
      evaluation: {
        valid: false,
        passedChecks,
        issues,
        stemFingerprint,
      },
    };
  }

  for (const [key, val] of Object.entries(solveOutput.quantities)) {
    if (typeof val === "number" && !Number.isFinite(val)) {
      issues.push({
        code: "non-finite-solver-output",
        stage: "solver",
        message: `Solver produced non-finite quantity "${key}" = ${String(val)}`,
      });
    }
  }
  if (issues.length > 0) {
    return {
      evaluation: {
        valid: false,
        passedChecks,
        issues,
        stemFingerprint,
      },
      solveOutput,
    };
  }
  passedChecks.push("solver-verified");

  // --------------------------------------------------------------------------
  // 3. Deterministic SVG Render, XML Sanity & Zero Answer Leakage
  // --------------------------------------------------------------------------
  const effectiveHiddenQuantities = mergeSpecAndCandidateHiddenQuantities(
    candidate.scenarioSpec,
    candidate.hiddenQuantities,
  );
  let renderOutput: DomainRenderOutput | undefined;
  if (adapter.renderSvg) {
    try {
      renderOutput = adapter.renderSvg(candidate.scenarioSpec, {
        hiddenQuantities: effectiveHiddenQuantities,
        id: candidate.id,
      });
    } catch (error) {
      issues.push({
        code: "svg-render-error",
        stage: "svg",
        message: error instanceof Error ? error.message : String(error),
        repairHint: "Fix visual geometry or parameters in scenarioSpec",
      });
      return {
        evaluation: {
          valid: false,
          passedChecks,
          issues,
          stemFingerprint,
        },
        solveOutput,
      };
    }
  }

  const effectiveSvgMarkup =
    renderOutput?.svgMarkup ?? candidate.svgMarkupOverride;
  let svgFingerprint: string | undefined;
  let svgCombinedText = "";

  if (effectiveSvgMarkup !== undefined) {
    const svgSanity = inspectSvgSanity(effectiveSvgMarkup);
    svgFingerprint = svgSanity.svgSha256;
    if (!svgSanity.valid) {
      for (const svgIssue of svgSanity.issues) {
        issues.push({
          code: "svg-xml-invalid",
          stage: "svg",
          message: svgIssue,
          repairHint:
            "Ensure SVG has valid xmlns, viewBox, balanced XML tags, and finite coordinates",
        });
      }
    } else {
      svgCombinedText = [
        ...svgSanity.visibleTexts,
        ...svgSanity.accessibleTexts,
      ].join(" ; ");

      const declaredPublicScalarNums: number[] = [];
      const hiddenSet = new Set(effectiveHiddenQuantities);
      for (const [k, v] of Object.entries(candidate.scenarioSpec)) {
        if (!hiddenSet.has(k) && typeof v === "number" && Number.isFinite(v)) {
          declaredPublicScalarNums.push(v);
        }
      }

      const publicNumbers = [
        ...(renderOutput?.publicNumbers ?? []),
        ...(solveOutput.publicNumbers ?? []),
        ...declaredPublicScalarNums,
      ];
      const publicLabels = [
        ...(renderOutput?.publicLabels ?? []),
        ...(solveOutput.publicLabels ?? []),
      ];

      const leaks = checkSvgHiddenQuantityLeaks({
        svgMarkup: effectiveSvgMarkup,
        hiddenQuantities: effectiveHiddenQuantities,
        verifiedQuantities: solveOutput.quantities,
        publicNumbers,
        publicLabels,
      });
      for (const leak of leaks) {
        issues.push({
          code: "svg-answer-leak",
          stage: "svg",
          message: leak,
          repairHint:
            "Ensure all target answer keys are listed in hiddenQuantities and never rendered in SVG text, <title>, or aria-label",
        });
      }
      if (leaks.length === 0) {
        passedChecks.push("svg-sanity-and-non-leakage");
      }
    }
  } else {
    passedChecks.push("figureless-verified");
  }

  // --------------------------------------------------------------------------
  // 4. Required Givens Presence & Student Stem Answer Non-Leakage
  // --------------------------------------------------------------------------
  const studentProse = [
    stemText,
    ...(candidate.parts?.map((p) => p.prompt) ?? []),
  ].join(" ");

  const givensToCheck =
    candidate.requiredGivens ??
    deriveDefaultRequiredGivens(
      candidate.scenarioSpec,
      effectiveHiddenQuantities,
      effectiveSvgMarkup !== undefined,
    );

  const declaredGivenValues: number[] = [];
  for (const given of givensToCheck) {
    declaredGivenValues.push(given.value);
    const sourcePolicy = given.source ?? "stem";
    const inProse = textContainsNumericValue(studentProse, given.value, {
      ...tol,
      allowMagnitudeMatch: true,
    });
    const inSvg =
      effectiveSvgMarkup !== undefined &&
      textContainsNumericValue(svgCombinedText, given.value, {
        ...tol,
        allowMagnitudeMatch: true,
      });

    const satisfied =
      sourcePolicy === "stem"
        ? inProse
        : sourcePolicy === "svg"
          ? inSvg
          : inProse || inSvg;

    if (!satisfied) {
      issues.push({
        code: "missing-required-given",
        stage: "givens",
        message: `Student question omits required given "${given.name}" = ${String(given.value)}${given.unit ? ` ${given.unit}` : ""} (required in ${sourcePolicy})`,
        expected: given.value,
        repairHint: `State ${given.name} = ${String(given.value)}${given.unit ? ` ${given.unit}` : ""} clearly in the student stem`,
      });
    }
  }

  // Also collect all scalar/array numeric givens in scenarioSpec so stem leak check knows public givens
  for (const [k, v] of Object.entries(candidate.scenarioSpec)) {
    if (effectiveHiddenQuantities.includes(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) {
      declaredGivenValues.push(v);
    } else if (Array.isArray(v)) {
      for (const elem of v) {
        if (typeof elem === "number" && Number.isFinite(elem)) {
          declaredGivenValues.push(elem);
        } else if (
          elem !== null &&
          typeof elem === "object" &&
          typeof (elem as { x?: unknown }).x === "number" &&
          typeof (elem as { y?: unknown }).y === "number"
        ) {
          declaredGivenValues.push(
            (elem as { x: number }).x,
            (elem as { y: number }).y,
          );
        }
      }
    }
  }

  // Check that stem prose does not leak a non-given hidden answer value
  for (const hiddenKey of effectiveHiddenQuantities) {
    const hiddenVal = solveOutput.quantities[hiddenKey];
    if (
      typeof hiddenVal === "number" &&
      Number.isFinite(hiddenVal) &&
      Math.abs(hiddenVal) > 1e-12
    ) {
      const coincidesWithGiven = declaredGivenValues.some((g) =>
        numbersAgreeWithinTolerance(g, hiddenVal, {
          significantFigures: 3,
          relativeTolerance: 0.006,
        }),
      );
      if (
        !coincidesWithGiven &&
        textContainsNumericValue(stemText, hiddenVal, {
          significantFigures: 3,
          relativeTolerance: 0.005,
        })
      ) {
        issues.push({
          code: "stem-answer-leak",
          stage: "givens",
          message: `Student stem leaks hidden target quantity "${hiddenKey}" = ${formatSignificantFigures(hiddenVal, 3)}`,
          expected: "hidden from stem",
          actual: hiddenVal,
          repairHint:
            "Remove the computed target answer from the student stem",
        });
      }
    }
  }

  if (!issues.some((i) => i.stage === "givens")) {
    passedChecks.push("givens-complete-and-unleaked");
  }

  // --------------------------------------------------------------------------
  // 5. Format-Specific Validation (MCQ vs Structured) + Solver Ground Truth
  // --------------------------------------------------------------------------
  let correctOptionIndex: 0 | 1 | 2 | 3 | undefined;

  if (candidate.format === "mcq") {
    if (candidate.parts && candidate.parts.length > 0) {
      issues.push({
        code: "mcq-invalid-options",
        stage: "mcq",
        message: "MCQ candidate must not define structured parts",
      });
    }
    const opts = candidate.options;
    if (!Array.isArray(opts) || opts.length !== 4) {
      issues.push({
        code: "mcq-invalid-options",
        stage: "mcq",
        message: `MCQ must define exactly 4 options (A–D); received ${opts ? opts.length : 0}`,
        repairHint: "Provide 4 distinct options labeled A, B, C, D",
      });
    } else {
      for (let i = 0; i < 4; i += 1) {
        if (opts[i].label !== MCQ_OPTION_LABELS[i] || !opts[i].text?.trim()) {
          issues.push({
            code: "mcq-invalid-options",
            stage: "mcq",
            message: `Option at index ${i} must have label "${MCQ_OPTION_LABELS[i]}" and non-empty text`,
          });
        }
      }

      const rawTextSet = new Set(
        opts.map((o) => o.text.trim().toLowerCase().replace(/\s+/g, " ")),
      );
      const equivKeySet = new Set(
        opts.map((o) => buildOptionEquivalenceKey(o.text)),
      );
      if (rawTextSet.size !== 4 || equivKeySet.size !== 4) {
        issues.push({
          code: "mcq-duplicate-options",
          stage: "mcq",
          message: `MCQ options contain duplicate text or equivalent numerical values: ${opts.map((o) => `${o.label}: "${o.text}"`).join(", ")}`,
          repairHint:
            "Ensure all 4 options A–D are textually and numerically distinct at 3 significant figures",
        });
      }

      const correctIndices = opts
        .map((o, idx) => (o.isCorrect ? idx : -1))
        .filter((idx) => idx >= 0);
      if (correctIndices.length !== 1) {
        issues.push({
          code: "mcq-non-unique-correct",
          stage: "mcq",
          message: `MCQ must have exactly 1 correct option; found ${correctIndices.length}`,
          repairHint: "Mark exactly one option with isCorrect: true",
        });
      } else {
        correctOptionIndex = correctIndices[0] as 0 | 1 | 2 | 3;
      }

      for (const opt of opts) {
        if (!opt.isCorrect && !opt.distractorRationale?.trim()) {
          issues.push({
            code: "mcq-missing-distractor-rationale",
            stage: "mcq",
            message: `Distractor option ${opt.label} ("${opt.text}") is missing distractorRationale`,
            repairHint:
              "Provide a brief misconception/error rationale on every distractor option",
          });
        }
      }

      // Ground-truth verification for MCQ (quantitative default vs explicit qualitative)
      const explicitTargetKey = candidate.targetQuantityKey?.trim();
      const primaryKey =
        explicitTargetKey && explicitTargetKey.length > 0
          ? explicitTargetKey
          : candidate.hiddenQuantities.length === 1 &&
              candidate.hiddenQuantities[0]?.trim()
            ? candidate.hiddenQuantities[0].trim()
            : undefined;
      const itemTargetMode = candidate.targetMode ?? "quantitative";
      const combinedSchemeText = [
        candidate.workedSolution,
        ...candidate.markScheme.map((m) => m.criterion),
      ].join(" ");

      if (itemTargetMode === "qualitative") {
        if (primaryKey === undefined) {
          if (correctOptionIndex !== undefined) {
            const correctOpt = opts[correctOptionIndex];
            const numericInCorrect = extractNumbersFromPhysicsText(
              correctOpt.text,
            );
            if (numericInCorrect.length > 0) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Qualitative MCQ correct option ${correctOpt.label} ("${correctOpt.text}") contains numeric value "${numericInCorrect[0].rawText}"; quantitative MCQs must use targetMode: "quantitative" with a numeric targetQuantityKey`,
                actual: correctOpt.text,
                repairHint:
                  'Set targetMode to "quantitative" and specify a numeric solver targetQuantityKey, or remove numerical claims from qualitative options',
              });
            }
          }
          issues.push({
            code: "ground-truth-mismatch",
            stage: "ground-truth",
            message:
              "Qualitative MCQ must declare a conceptual targetQuantityKey (or single hiddenQuantities key) resolvable in solver verifiedQuantities",
            repairHint:
              "Specify targetQuantityKey pointing to a non-numeric solver classification in verifiedQuantities",
          });
        } else {
          const truth = solveOutput.quantities[primaryKey];
          if (truth === undefined || typeof truth === "number") {
            if (correctOptionIndex !== undefined) {
              const correctOpt = opts[correctOptionIndex];
              const numericInCorrect = extractNumbersFromPhysicsText(
                correctOpt.text,
              );
              if (numericInCorrect.length > 0) {
                issues.push({
                  code: "ground-truth-mismatch",
                  stage: "ground-truth",
                  message: `Qualitative MCQ correct option ${correctOpt.label} ("${correctOpt.text}") contains numeric value "${numericInCorrect[0].rawText}"; quantitative MCQs must use targetMode: "quantitative" with a numeric targetQuantityKey`,
                  actual: correctOpt.text,
                  repairHint:
                    'Set targetMode to "quantitative" and specify a numeric solver targetQuantityKey, or remove numerical claims from qualitative options',
                });
              }
            }
            issues.push({
              code: "ground-truth-mismatch",
              stage: "ground-truth",
              message: `Qualitative MCQ targetQuantityKey "${primaryKey}" must resolve to a non-numeric conceptual classification in solver outputs; received ${String(truth)}`,
              actual: String(truth),
              repairHint:
                'Use a non-numeric classification key for qualitative MCQs or use targetMode: "quantitative" for numeric quantities',
            });
          } else if (correctOptionIndex !== undefined) {
            const correctOpt = opts[correctOptionIndex];
            const numericInCorrect = extractNumbersFromPhysicsText(
              correctOpt.text,
            );
            const agreesWithTruth = textAgreesWithQualitativeTruth(
              correctOpt.text,
              truth,
            );
            const hasVerifiedStringTruth =
              typeof truth === "string" &&
              normalizeQualitativePhrase(truth).length >= 3;
            const allowIncidentalNumerals =
              hasVerifiedStringTruth &&
              agreesWithTruth &&
              countAlphabeticProseWords(correctOpt.text) >= 3;

            if (numericInCorrect.length > 0 && !allowIncidentalNumerals) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Qualitative MCQ correct option ${correctOpt.label} ("${correctOpt.text}") contains numeric value "${numericInCorrect[0].rawText}"; quantitative MCQs must use targetMode: "quantitative" with a numeric targetQuantityKey`,
                actual: correctOpt.text,
                repairHint:
                  'Set targetMode to "quantitative" and specify a numeric solver targetQuantityKey, or ensure qualitative options match a verified conceptual classification with >= 3 prose words',
              });
            }
            if (!agreesWithTruth) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Correct option ${correctOpt.label} ("${correctOpt.text}") does not match solver conceptual classification "${primaryKey}" = "${String(truth)}"`,
                expected: String(truth),
                actual: correctOpt.text,
              });
            }
            if (!textAgreesWithQualitativeTruth(combinedSchemeText, truth)) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Worked solution / mark scheme does not state verified conceptual classification "${String(truth)}" for "${primaryKey}"`,
                expected: String(truth),
              });
            }
          }
        }
      } else {
        // Quantitative MCQ (default): MUST have a resolvable numeric targetQuantityKey in verifiedQuantities
        if (primaryKey === undefined) {
          issues.push({
            code: "ground-truth-mismatch",
            stage: "ground-truth",
            message: `Quantitative MCQ "${candidate.id}" has no resolvable targetQuantityKey (hiddenQuantities count = ${candidate.hiddenQuantities.length}); solver ground-truth verification cannot be bypassed`,
            expected: `one of: ${Object.keys(solveOutput.quantities).join(", ")}`,
            repairHint:
              "Set targetQuantityKey explicitly to the target numeric quantity in solver verifiedQuantities",
          });
        } else {
          const truth = solveOutput.quantities[primaryKey];
          if (truth === undefined) {
            issues.push({
              code: "ground-truth-mismatch",
              stage: "ground-truth",
              message: `targetQuantityKey "${primaryKey}" does not exist in solver outputs (${Object.keys(solveOutput.quantities).join(", ")})`,
            });
          } else if (typeof truth !== "number") {
            issues.push({
              code: "ground-truth-mismatch",
              stage: "ground-truth",
              message: `Quantitative MCQ targetQuantityKey "${primaryKey}" resolved to non-numeric value "${String(truth)}"; quantitative MCQs require a finite numeric solver target`,
              actual: String(truth),
              repairHint:
                "Point targetQuantityKey to a numeric solver output, or set targetMode: \"qualitative\" for non-numeric conceptual classifications",
            });
          } else if (correctOptionIndex !== undefined) {
            const correctOpt = opts[correctOptionIndex];
            if (!textAgreesWithSignedGroundTruth(correctOpt.text, truth, tol)) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Correct option ${correctOpt.label} ("${correctOpt.text}") disagrees with solver "${primaryKey}" = ${formatSignificantFigures(truth, 3)} (exact: ${String(truth)})`,
                expected: formatSignificantFigures(truth, 3),
                actual: correctOpt.text,
                repairHint: `Update correct option ${correctOpt.label} to match ${formatSignificantFigures(truth, 3)}`,
              });
            }

            // Ensure no distractor is numerically identical when options are pure scalar numbers
            const correctHasDirection = DIRECTIONAL_PROSE_PATTERN.test(
              correctOpt.text,
            );
            if (!correctHasDirection) {
              for (const opt of opts) {
                if (opt.isCorrect) continue;
                if (
                  !DIRECTIONAL_PROSE_PATTERN.test(opt.text) &&
                  textContainsNumericValue(opt.text, truth, {
                    significantFigures: 3,
                    relativeTolerance: 0.005,
                  })
                ) {
                  issues.push({
                    code: "mcq-distractor-matches-answer",
                    stage: "mcq",
                    message: `Distractor option ${opt.label} ("${opt.text}") numerically matches verified answer ${formatSignificantFigures(truth, 3)}`,
                    expected: `!= ${formatSignificantFigures(truth, 3)}`,
                    actual: opt.text,
                    repairHint: `Replace distractor ${opt.label} with a distinct misconception value`,
                  });
                }
              }
            }

            // Check workedSolution & markScheme agree with truth
            if (!textAgreesWithSignedGroundTruth(combinedSchemeText, truth, tol)) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Worked solution / mark scheme does not contain verified value ${formatSignificantFigures(truth, 3)} for "${primaryKey}"`,
                expected: formatSignificantFigures(truth, 3),
                repairHint:
                  "Ensure workedSolution and markScheme state the solver-verified answer",
              });
            }
          }
        }
      }
    }
  } else {
    // format === "structured"
    if (candidate.options && candidate.options.length > 0) {
      issues.push({
        code: "structured-invalid-parts",
        stage: "structured",
        message: "Structured question must not include MCQ options",
      });
    }
    const parts = candidate.parts;
    if (!Array.isArray(parts) || parts.length === 0) {
      issues.push({
        code: "structured-invalid-parts",
        stage: "structured",
        message: "Structured question must define at least one subpart",
      });
    } else {
      const seenPartIds = new Set<string>();
      let partMarkSum = 0;
      let solverCheckedQuantitativeParts = 0;
      let solverCheckedQualitativeParts = 0;

      for (const part of parts) {
        if (
          !part.partId?.trim() ||
          !part.prompt?.trim() ||
          !part.expectedAnswer?.trim() ||
          !Array.isArray(part.workingSteps) ||
          part.workingSteps.length === 0 ||
          !Number.isInteger(part.marks) ||
          part.marks < 1
        ) {
          issues.push({
            code: "structured-invalid-parts",
            stage: "structured",
            message: `Invalid subpart "${String(part.partId)}": requires non-empty partId, prompt, expectedAnswer, workingSteps, and positive integer marks`,
          });
          continue;
        }
        if (seenPartIds.has(part.partId)) {
          issues.push({
            code: "structured-invalid-parts",
            stage: "structured",
            message: `Duplicate subpart partId "${part.partId}"`,
          });
        }
        if (part.dependsOnPartIds) {
          for (const depId of part.dependsOnPartIds) {
            if (!seenPartIds.has(depId)) {
              issues.push({
                code: "structured-dependency-invalid",
                stage: "structured",
                message: `Subpart "${part.partId}" depends on "${depId}", which is not a preceding subpart`,
                repairHint:
                  "dependsOnPartIds may only reference earlier subparts",
              });
            }
          }
        }
        seenPartIds.add(part.partId);
        partMarkSum += part.marks;

        // Ground-truth check for structured subparts (never bypass numeric answers)
        const partTargetKey = part.targetQuantityKey?.trim();
        const extractedAnswerNums = extractNumbersFromPhysicsText(
          part.expectedAnswer,
        );
        const extractedWorkingNums = extractNumbersFromPhysicsText(
          part.workingSteps.join(" "),
        );

        if (!partTargetKey) {
          if (part.targetMode === "qualitative") {
            if (part.marks > 4) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Auxiliary qualitative subpart "${part.partId}" without a solver targetQuantityKey exceeds the 4-mark cap (allocated ${part.marks} marks)`,
                expected: "<= 4 marks",
                actual: part.marks,
                repairHint:
                  "Keep unkeyed auxiliary qualitative subparts at <= 4 marks or attach a solver-verified classification targetQuantityKey",
              });
            }
            const hasProseAnswer =
              countAlphabeticProseWords(part.expectedAnswer) >= 3;
            const hasProseWorking =
              extractedWorkingNums.length === 0 ||
              countAlphabeticProseWords(part.workingSteps.join(" ")) >= 3;
            if (
              (extractedAnswerNums.length > 0 && !hasProseAnswer) ||
              (extractedWorkingNums.length > 0 &&
                (!hasProseAnswer || !hasProseWorking))
            ) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Qualitative subpart "${part.partId}" contains numerical values in expectedAnswer/workingSteps without a solver-verified targetQuantityKey`,
                actual: part.expectedAnswer,
                repairHint:
                  "Provide a valid numeric targetQuantityKey for any subpart involving numerical calculation, or write conceptual prose (>= 3 alphabetic words) for qualitative subparts",
              });
            }
          } else if (extractedAnswerNums.length > 0) {
            issues.push({
              code: "ground-truth-mismatch",
              stage: "ground-truth",
              message: `Subpart "${part.partId}" expectedAnswer ("${part.expectedAnswer}") contains numeric value "${extractedAnswerNums[0].rawText}" without a solver-verified targetQuantityKey`,
              actual: extractedAnswerNums[0].rawValue,
              repairHint: `Specify targetQuantityKey on subpart "${part.partId}" matching one of: ${Object.keys(solveOutput.quantities).join(", ")}`,
            });
          }
        } else {
          const truth = solveOutput.quantities[partTargetKey];
          if (truth === undefined) {
            issues.push({
              code: "ground-truth-mismatch",
              stage: "ground-truth",
              message: `Subpart "${part.partId}" references unknown targetQuantityKey "${partTargetKey}"`,
            });
          } else if (typeof truth === "number") {
            if (part.targetMode === "qualitative") {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Subpart "${part.partId}" is marked qualitative, but targetQuantityKey "${partTargetKey}" resolves to numeric value ${String(truth)}`,
                actual: truth,
              });
            } else {
              solverCheckedQuantitativeParts += 1;
              if (
                !textAgreesWithSignedGroundTruth(
                  part.expectedAnswer,
                  truth,
                  tol,
                )
              ) {
                issues.push({
                  code: "ground-truth-mismatch",
                  stage: "ground-truth",
                  message: `Subpart "${part.partId}" expectedAnswer ("${part.expectedAnswer}") disagrees with solver "${partTargetKey}" = ${formatSignificantFigures(truth, 3)} (exact: ${String(truth)})`,
                  expected: formatSignificantFigures(truth, 3),
                  actual:
                    extractedAnswerNums.length > 0
                      ? extractedAnswerNums[0].rawValue
                      : part.expectedAnswer,
                  repairHint: `Set subpart (${part.partId}) expectedAnswer and mark scheme to ${formatSignificantFigures(truth, 3)}`,
                });
              }

              // Verify markScheme points for this part also agree with solver truth
              const partSchemePoints = candidate.markScheme.filter(
                (m) =>
                  m.partId === part.partId ||
                  (parts.length === 1 && m.partId === undefined),
              );
              const schemeText = partSchemePoints
                .map((m) => m.criterion)
                .join(" ");
              if (
                partSchemePoints.length > 0 &&
                !textAgreesWithSignedGroundTruth(schemeText, truth, tol)
              ) {
                issues.push({
                  code: "ground-truth-mismatch",
                  stage: "ground-truth",
                  message: `Mark scheme criteria for subpart "${part.partId}" do not contain verified value ${formatSignificantFigures(truth, 3)} for "${partTargetKey}"`,
                  expected: formatSignificantFigures(truth, 3),
                  actual: schemeText,
                  repairHint: `Include the final verified numerical answer ${formatSignificantFigures(truth, 3)} in an A1/mark-scheme point for part (${part.partId})`,
                });
              }

              // Verify item-level workedSolution also agrees with solver truth
              if (
                !textAgreesWithSignedGroundTruth(
                  candidate.workedSolution,
                  truth,
                  tol,
                )
              ) {
                issues.push({
                  code: "ground-truth-mismatch",
                  stage: "ground-truth",
                  message: `workedSolution does not contain verified value ${formatSignificantFigures(truth, 3)} for subpart "${part.partId}" ("${partTargetKey}")`,
                  expected: formatSignificantFigures(truth, 3),
                  repairHint: `Include verified value ${formatSignificantFigures(truth, 3)} for part (${part.partId}) in workedSolution`,
                });
              }
            }
          } else {
            // Non-numeric string or boolean solver classification
            const agreesWithTruth = textAgreesWithQualitativeTruth(
              part.expectedAnswer,
              truth,
            );
            const hasVerifiedStringTruth =
              typeof truth === "string" &&
              normalizeQualitativePhrase(truth).length >= 3;
            const allowIncidentalNumerals =
              part.targetMode === "qualitative" &&
              hasVerifiedStringTruth &&
              agreesWithTruth &&
              countAlphabeticProseWords(part.expectedAnswer) >= 3;

            if (extractedAnswerNums.length > 0 && !allowIncidentalNumerals) {
              issues.push({
                code: "ground-truth-mismatch",
                stage: "ground-truth",
                message: `Subpart "${part.partId}" expectedAnswer ("${part.expectedAnswer}") contains numeric value "${extractedAnswerNums[0].rawText}", while targetQuantityKey "${partTargetKey}" is non-numeric ("${String(truth)}")`,
                expected: String(truth),
                actual: part.expectedAnswer,
              });
            } else {
              solverCheckedQualitativeParts += 1;
              if (!agreesWithTruth) {
                issues.push({
                  code: "ground-truth-mismatch",
                  stage: "ground-truth",
                  message: `Subpart "${part.partId}" expectedAnswer ("${part.expectedAnswer}") does not match "${String(truth)}"`,
                  expected: String(truth),
                  actual: part.expectedAnswer,
                });
              }
            }
          }
        }
      }

      const structuredTargetMode = candidate.targetMode ?? "quantitative";
      if (
        structuredTargetMode === "quantitative" &&
        solverCheckedQuantitativeParts === 0
      ) {
        issues.push({
          code: "ground-truth-mismatch",
          stage: "ground-truth",
          message: `Quantitative structured question "${candidate.id}" must have at least one subpart with a solver-verified numeric targetQuantityKey`,
          repairHint:
            "Attach a valid numeric targetQuantityKey from verifiedQuantities to at least one quantitative subpart",
        });
      } else if (
        structuredTargetMode === "qualitative" &&
        solverCheckedQualitativeParts === 0
      ) {
        issues.push({
          code: "ground-truth-mismatch",
          stage: "ground-truth",
          message: `Qualitative structured question "${candidate.id}" must have at least one subpart verified against a solver classification targetQuantityKey`,
          repairHint:
            "Attach a solver classification targetQuantityKey to at least one subpart",
        });
      }

      if (partMarkSum !== candidate.totalMarks) {
        issues.push({
          code: "mark-sum-mismatch",
          stage: "structured",
          message: `Structured subpart marks sum to ${partMarkSum}, which does not equal totalMarks (${candidate.totalMarks})`,
          expected: candidate.totalMarks,
          actual: partMarkSum,
          repairHint:
            "Ensure totalMarks equals the exact sum of all subpart marks",
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6. Mark Scheme Completeness & Per-Part Coverage Check
  // --------------------------------------------------------------------------
  if (!Array.isArray(candidate.markScheme) || candidate.markScheme.length === 0) {
    issues.push({
      code: "mark-scheme-coverage-mismatch",
      stage: "mark-scheme",
      message: "markScheme must contain at least one marking point",
    });
  } else {
    let schemeMarkSum = 0;
    for (const point of candidate.markScheme) {
      if (
        !point.code?.trim() ||
        !point.criterion?.trim() ||
        !Number.isInteger(point.marks) ||
        point.marks < 1
      ) {
        issues.push({
          code: "mark-scheme-coverage-mismatch",
          stage: "mark-scheme",
          message: `Invalid markScheme entry: ${JSON.stringify(point)}`,
        });
      } else {
        schemeMarkSum += point.marks;
      }
    }
    if (schemeMarkSum !== candidate.totalMarks) {
      issues.push({
        code: "mark-sum-mismatch",
        stage: "mark-scheme",
        message: `markScheme points sum to ${schemeMarkSum}, which does not equal totalMarks (${candidate.totalMarks})`,
        expected: candidate.totalMarks,
        actual: schemeMarkSum,
        repairHint:
          "Ensure markScheme points sum to totalMarks so every mark is covered",
      });
    }

    if (
      candidate.format === "structured" &&
      Array.isArray(candidate.parts) &&
      candidate.parts.length > 0
    ) {
      for (const part of candidate.parts) {
        const coveredMarks = candidate.markScheme
          .filter(
            (m) =>
              m.partId === part.partId ||
              (candidate.parts!.length === 1 && m.partId === undefined),
          )
          .reduce((acc, m) => acc + (Number.isInteger(m.marks) ? m.marks : 0), 0);

        if (coveredMarks !== part.marks) {
          issues.push({
            code: "mark-scheme-coverage-mismatch",
            stage: "mark-scheme",
            message: `Subpart "${part.partId}" allocates ${part.marks} mark(s), but markScheme points with partId="${part.partId}" cover ${coveredMarks} mark(s)`,
            expected: part.marks,
            actual: coveredMarks,
            repairHint: `Tag markScheme entries with partId: "${part.partId}" summing to ${part.marks}`,
          });
        }
      }
    }
  }

  if (
    !issues.some((i) =>
      ["mcq", "structured", "ground-truth", "mark-scheme"].includes(i.stage),
    )
  ) {
    passedChecks.push("format-ground-truth-and-markscheme-verified");
  }

  // --------------------------------------------------------------------------
  // 6b. Step-2 Inline Arithmetic, Formula, Diagram-Prose, Unit & Rationale Gates
  // --------------------------------------------------------------------------
  const inlineArithmeticMismatches = checkCandidateInlineArithmetic({
    workedSolution: candidate.workedSolution,
    parts: candidate.parts,
    markScheme: candidate.markScheme,
    scenarioSpec: candidate.scenarioSpec,
    verifiedQuantities: solveOutput.quantities,
    relativeTolerance: 0.04,
  });
  for (const mismatch of inlineArithmeticMismatches) {
    issues.push({
      code: "inline-arithmetic-mismatch",
      stage: "prose-fidelity",
      message: mismatch.message,
      expected: mismatch.evaluatedLhs.toPrecision(4),
      actual: mismatch.rhsRaw,
      repairHint:
        "Ensure every substituted arithmetic equality and formula in workedSolution, workingSteps, and markScheme evaluates consistently with its stated value",
    });
  }

  checkFalseOriginGradientProseFidelity(
    candidate,
    solveOutput,
    stemText,
    issues,
  );
  checkDiagramProseAndUnitFidelity(
    candidate,
    solveOutput,
    stemText,
    studentProse,
    correctOptionIndex,
    issues,
  );
  checkMcqDistractorRationales(
    candidate,
    solveOutput,
    correctOptionIndex,
    issues,
  );

  if (
    !issues.some(
      (i) =>
        i.stage === "prose-fidelity" ||
        i.code === "distractor-rationale-invalid",
    )
  ) {
    passedChecks.push("step2-arithmetic-prose-and-rationale-verified");
  }

  // --------------------------------------------------------------------------
  // 7. Near-Duplicate Stem Hash & Shingle Collision Check
  // --------------------------------------------------------------------------
  for (const existing of options.existingShardItems ?? []) {
    if (existing.id === candidate.id) {
      continue;
    }
    if (existing.stemFingerprint === stemFingerprint) {
      issues.push({
        code: "near-duplicate-stem",
        stage: "deduplication",
        message: `Candidate stem fingerprint collides with existing item "${existing.id}"`,
        actual: stemFingerprint,
        repairHint:
          "Vary the physical scenario context, parameters, or question wording so items are distinct",
      });
      break;
    }
    const sim = computeStemSimilarity(stemText, existing.stem);
    if (sim >= similarityThreshold) {
      issues.push({
        code: "near-duplicate-stem",
        stage: "deduplication",
        message: `Candidate stem has ${(sim * 100).toFixed(1)}% 3-gram similarity to existing item "${existing.id}" (threshold ${(similarityThreshold * 100).toFixed(0)}%)`,
        actual: Number(sim.toFixed(4)),
        repairHint:
          "Rewrite scenario context and change parameter values to avoid near-duplicate stems",
      });
      break;
    }
  }

  if (!issues.some((i) => i.stage === "deduplication")) {
    passedChecks.push("deduplication-passed");
  }

  return {
    evaluation: {
      valid: issues.length === 0,
      passedChecks,
      issues,
      stemFingerprint,
      svgFingerprint,
    },
    solveOutput,
    renderOutput,
    effectiveSvgMarkup,
    correctOptionIndex,
  };
}

export const evaluateCandidatePackage = verifyCandidateWithGate;
