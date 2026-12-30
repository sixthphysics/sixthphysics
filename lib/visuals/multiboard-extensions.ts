import type {
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

export const MULTIBOARD_EXTENSIONS_RENDERER_VERSION =
  "multiboard-v4-svg/1.0.0" as const;

const SVG_FONT_FAMILY =
  "'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isPositiveNum(v: unknown): v is number {
  return isFiniteNum(v) && v > 0;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function coord(value: number): string {
  return String(Number(value.toFixed(2)));
}

function collectHiddenSet(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): Set<string> {
  const hidden = new Set<string>();
  if (Array.isArray(spec.hiddenQuantities)) {
    for (const k of spec.hiddenQuantities) {
      if (typeof k === "string" && k.trim()) hidden.add(k.trim());
    }
  }
  if (options?.hiddenQuantities) {
    for (const k of options.hiddenQuantities) {
      if (typeof k === "string" && k.trim()) hidden.add(k.trim());
    }
  }
  return hidden;
}

/* ============================================================================
 * 1. AP1 Unit 8 / Cross-Board Incompressible Continuity & Bernoulli Pipe Flow
 *    kind: "ap1-fluids-bernoulli-continuity" (domain: "mechanics")
 * ============================================================================ */

function validateAp1FluidsBernoulli(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ap1-fluids-bernoulli-continuity") {
    issues.push('kind must be "ap1-fluids-bernoulli-continuity"');
  }
  const rho = spec.fluidDensityKgM3;
  const a1 = spec.area1M2;
  const a2 = spec.area2M2;
  const v1 = spec.speed1Ms;
  const p1 = spec.pressure1Pa;
  const y1 = spec.height1M ?? 0;
  const y2 = spec.height2M ?? 0;
  const g = spec.gravityMs2 ?? 9.8;

  if (!isPositiveNum(rho) || rho < 100 || rho > 20_000) {
    issues.push("fluidDensityKgM3 must lie in [100, 20000] kg m^-3");
  }
  if (!isPositiveNum(a1) || a1 < 1e-6 || a1 > 10) {
    issues.push("area1M2 must lie in [1e-6, 10] m^2");
  }
  if (!isPositiveNum(a2) || a2 < 1e-6 || a2 > 10) {
    issues.push("area2M2 must lie in [1e-6, 10] m^2");
  }
  if (!isPositiveNum(v1) || v1 < 0.05 || v1 > 80) {
    issues.push("speed1Ms must lie in [0.05, 80] m s^-1");
  }
  if (!isPositiveNum(p1) || p1 < 20_000 || p1 > 5_000_000) {
    issues.push("pressure1Pa must lie in [20000, 5000000] Pa");
  }
  if (!isFiniteNum(y1) || y1 < -50 || y1 > 100) {
    issues.push("height1M must lie in [-50, 100] m");
  }
  if (!isFiniteNum(y2) || y2 < -50 || y2 > 100) {
    issues.push("height2M must lie in [-50, 100] m");
  }
  if (!isPositiveNum(g) || g < 1 || g > 25) {
    issues.push("gravityMs2 must lie in [1, 25] m s^-2");
  }

  if (
    issues.length === 0 &&
    isPositiveNum(rho) &&
    isPositiveNum(a1) &&
    isPositiveNum(a2) &&
    isPositiveNum(v1) &&
    isPositiveNum(p1) &&
    isFiniteNum(y1) &&
    isFiniteNum(y2) &&
    isPositiveNum(g)
  ) {
    if (Math.abs(a1 - a2) < 1e-9 && Math.abs(y1 - y2) < 1e-6) {
      issues.push(
        "Pipe sections 1 and 2 must differ in cross-sectional area or elevation",
      );
    }
    const v2 = (a1 * v1) / a2;
    if (!Number.isFinite(v2) || v2 > 120) {
      issues.push(
        `Calculated outlet speed (${Number.isFinite(v2) ? v2.toFixed(2) : "Infinity"} m s^-1) exceeds incompressible pipe flow bound (120 m s^-1)`,
      );
    }
    const p2 =
      p1 + 0.5 * rho * (v1 * v1 - v2 * v2) + rho * g * (y1 - y2);
    if (!Number.isFinite(p2) || p2 < 2_000) {
      issues.push(
        `Calculated outlet absolute pressure (${Number.isFinite(p2) ? p2.toFixed(0) : "NaN"} Pa) is below cavitation threshold (2000 Pa)`,
      );
    }
  }

  return { valid: issues.length === 0, issues };
}

function solveAp1FluidsBernoulli(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const rho = Number(spec.fluidDensityKgM3);
  const a1 = Number(spec.area1M2);
  const a2 = Number(spec.area2M2);
  const v1 = Number(spec.speed1Ms);
  const p1 = Number(spec.pressure1Pa);
  const y1 = Number(spec.height1M ?? 0);
  const y2 = Number(spec.height2M ?? 0);
  const g = Number(spec.gravityMs2 ?? 9.8);

  const volumeFlowRateM3s = a1 * v1;
  const massFlowRateKgs = rho * volumeFlowRateM3s;
  const speed2Ms = volumeFlowRateM3s / a2;
  const dynamicPressure1Pa = 0.5 * rho * v1 * v1;
  const dynamicPressure2Pa = 0.5 * rho * speed2Ms * speed2Ms;
  const hydrostaticDeltaPa = rho * g * (y1 - y2);
  const pressure2Pa =
    p1 + (dynamicPressure1Pa - dynamicPressure2Pa) + hydrostaticDeltaPa;
  const pressureDifferencePa = p1 - pressure2Pa;
  const areaRatioA1OverA2 = a1 / a2;

  const quantities: VerifiedQuantityMap = {
    volumeFlowRateM3s,
    massFlowRateKgs,
    speed2Ms,
    pressure2Pa,
    pressureDifferencePa,
    dynamicPressure1Pa,
    dynamicPressure2Pa,
    areaRatioA1OverA2,
  };

  return {
    solverId: "multiboard-v4/ap1-fluids-bernoulli-continuity/1.0.0",
    quantities,
    publicNumbers: [],
    publicLabels: ["Section 1", "Section 2"],
  };
}

function renderAp1FluidsBernoulliSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = collectHiddenSet(spec, options);
  const solved = solveAp1FluidsBernoulli(spec);
  const a1 = Number(spec.area1M2);
  const a2 = Number(spec.area2M2);
  const v1 = Number(spec.speed1Ms);
  const p1 = Number(spec.pressure1Pa);
  const y1 = Number(spec.height1M ?? 0);
  const y2 = Number(spec.height2M ?? 0);
  const v2 = Number(solved.quantities.speed2Ms);
  const p2 = Number(solved.quantities.pressure2Pa);

  const publicNumbers: number[] = [];
  const fmtVisible = (val: number, unit: string, digits = 3): string => {
    publicNumbers.push(val);
    const formatted =
      Math.abs(val) >= 10_000
        ? `${(val / 1000).toFixed(1)} k${unit}`
        : `${Number(val.toPrecision(digits))} ${unit}`;
    if (Math.abs(val) >= 10_000) {
      publicNumbers.push(Number((val / 1000).toFixed(1)));
    }
    return formatted;
  };

  // Mask derived outlet speed v2 whenever any downstream flow/speed/pressure output is hidden,
  // and mask derived outlet pressure P2 whenever pressure2Pa or pressureDifferencePa is hidden.
  const maskV2 =
    hidden.has("speed2Ms") ||
    hidden.has("volumeFlowRateM3s") ||
    hidden.has("massFlowRateKgs") ||
    hidden.has("pressure2Pa") ||
    hidden.has("pressureDifferencePa") ||
    hidden.has("dynamicPressure2Pa") ||
    hidden.has("areaRatioA1OverA2");
  const maskP2 =
    maskV2 || hidden.has("pressure2Pa") || hidden.has("pressureDifferencePa");

  const w = 560;
  const h = 250;
  const r1Px = a1 >= a2 ? 42 : 24;
  const r2Px = a2 > a1 ? 42 : 24;
  const cy1 = y2 > y1 ? 156 : y1 > y2 ? 96 : 126;
  const cy2 = y2 > y1 ? 96 : y1 > y2 ? 156 : 126;

  const topPath = `M 55 ${coord(cy1 - r1Px)} L 205 ${coord(cy1 - r1Px)} C 260 ${coord(cy1 - r1Px)}, 295 ${coord(cy2 - r2Px)}, 350 ${coord(cy2 - r2Px)} L 505 ${coord(cy2 - r2Px)}`;
  const botPath = `L 505 ${coord(cy2 + r2Px)} L 350 ${coord(cy2 + r2Px)} C 295 ${coord(cy2 + r2Px)}, 260 ${coord(cy1 + r1Px)}, 205 ${coord(cy1 + r1Px)} L 55 ${coord(cy1 + r1Px)} Z`;

  const labelA1 = hidden.has("area1M2") ? "A₁ = ?" : `A₁ = ${fmtVisible(a1, "m²")}`;
  const labelA2 = hidden.has("area2M2") ? "A₂ = ?" : `A₂ = ${fmtVisible(a2, "m²")}`;
  const labelV1 = hidden.has("speed1Ms") ? "v₁ = ?" : `v₁ = ${fmtVisible(v1, "m/s")}`;
  const labelV2 = maskV2 ? "v₂ = ?" : `v₂ = ${fmtVisible(v2, "m/s")}`;
  const labelP1 = hidden.has("pressure1Pa") ? "P₁ = ?" : `P₁ = ${fmtVisible(p1, "Pa")}`;
  const labelP2 = maskP2 ? "P₂ = ?" : `P₂ = ${fmtVisible(p2, "Pa")}`;

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Incompressible fluid pipe flow schematic">`,
    "<title>Incompressible fluid continuity and Bernoulli pipe flow</title>",
    "<defs>",
    '<marker id="mb-fl-arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" fill="#1d4ed8"/></marker>',
    "</defs>",
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    `<g font-family="${SVG_FONT_FAMILY}">`,
    `<line x1="35" y1="220" x2="525" y2="220" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5 4"/>`,
    '<text x="42" y="236" font-size="11.5" fill="#475569">Reference datum (y = 0)</text>',
    `<path d="${topPath} ${botPath}" fill="#dbeafe" fill-opacity="0.55" stroke="#1e3a8a" stroke-width="2.4"/>`,
    `<line x1="82" y1="${coord(cy1)}" x2="178" y2="${coord(cy1)}" stroke="#1d4ed8" stroke-width="2.4" marker-end="url(#mb-fl-arr)"/>`,
    `<line x1="372" y1="${coord(cy2)}" x2="476" y2="${coord(cy2)}" stroke="#1d4ed8" stroke-width="2.4" marker-end="url(#mb-fl-arr)"/>`,
    `<text x="130" y="${coord(cy1 - r1Px - 24)}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0f172a">Section 1</text>`,
    `<text x="130" y="${coord(cy1 - r1Px - 8)}" text-anchor="middle" font-size="11.5" fill="#1e293b">${escapeXml(labelA1)} · ${escapeXml(labelP1)}</text>`,
    `<text x="130" y="${coord(cy1 - 8)}" text-anchor="middle" font-size="12" font-weight="600" fill="#1d4ed8">${escapeXml(labelV1)}</text>`,
    `<text x="428" y="${coord(cy2 - r2Px - 24)}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0f172a">Section 2</text>`,
    `<text x="428" y="${coord(cy2 - r2Px - 8)}" text-anchor="middle" font-size="11.5" fill="#1e293b">${escapeXml(labelA2)} · ${escapeXml(labelP2)}</text>`,
    `<text x="428" y="${coord(cy2 - 8)}" text-anchor="middle" font-size="12" font-weight="600" fill="#1d4ed8">${escapeXml(labelV2)}</text>`,
    "</g>",
    "</svg>",
  ].join("");

  return {
    visualFamily: "mechanics",
    svgMarkup,
    rendererVersion: MULTIBOARD_EXTENSIONS_RENDERER_VERSION,
    publicNumbers,
    publicLabels: ["Section 1", "Section 2", "Reference datum"],
  };
}

/* ============================================================================
 * 2. CAIE 9702 Paper 3 Validity Criterion & Paper 5 Log-Uncertainty Graph
 *    kind: "caie-p3-p5-uncertainty-validity" (domain: "graphs")
 * ============================================================================ */

function validateCaieP3P5Uncertainty(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "caie-p3-p5-uncertainty-validity") {
    issues.push('kind must be "caie-p3-p5-uncertainty-validity"');
  }
  const x1 = spec.x1;
  const y1 = spec.y1;
  const x2 = spec.x2;
  const y2 = spec.y2;
  const expN = spec.exponentN ?? 1;
  const crit = spec.criterionPercent ?? 10;
  const yVal = spec.ySampleValue;
  const yUnc = spec.ySampleAbsUncertainty;
  const mBest = spec.bestGradient;
  const mWorst = spec.worstGradient;

  if (
    !isPositiveNum(x1) ||
    !isPositiveNum(y1) ||
    !isPositiveNum(x2) ||
    !isPositiveNum(y2) ||
    x1 < 1e-6 ||
    x1 > 1e6 ||
    y1 < 1e-6 ||
    y1 > 1e6 ||
    x2 < 1e-6 ||
    x2 > 1e6 ||
    y2 < 1e-6 ||
    y2 > 1e6
  ) {
    issues.push("x1, y1, x2, y2 must all lie in [1e-6, 1e6]");
  } else if (Math.abs(x1 - x2) < 1e-6) {
    issues.push("x1 and x2 must be distinct experimental readings");
  }
  if (!isFiniteNum(expN) || expN === 0 || Math.abs(expN) > 5) {
    issues.push("exponentN must be non-zero in [-5, 5]");
  }
  if (!isPositiveNum(crit) || crit < 1 || crit > 50) {
    issues.push("criterionPercent must lie in [1, 50]");
  }
  if (
    !isPositiveNum(yVal) ||
    yVal < 1e-6 ||
    yVal > 1e6 ||
    !isPositiveNum(yUnc) ||
    yUnc >= yVal * 0.8
  ) {
    issues.push("ySampleValue in [1e-6, 1e6] and ySampleAbsUncertainty > 0 with ySampleAbsUncertainty < 0.8 * ySampleValue are required");
  }
  if (
    !isFiniteNum(mBest) ||
    !isFiniteNum(mWorst) ||
    mBest === 0 ||
    Math.abs(mBest) > 1e6 ||
    Math.abs(mWorst) > 1e6 ||
    Math.abs(mBest - mWorst) < 1e-7
  ) {
    issues.push("bestGradient and worstGradient must be distinct finite non-zero slopes within [-1e6, 1e6]");
  }

  if (
    issues.length === 0 &&
    isPositiveNum(x1) &&
    isPositiveNum(y1) &&
    isPositiveNum(x2) &&
    isPositiveNum(y2) &&
    isFiniteNum(expN)
  ) {
    const k1 = y1 / Math.pow(x1, expN);
    const k2 = y2 / Math.pow(x2, expN);
    const kMean = 0.5 * (k1 + k2);
    const kPct = (100 * Math.abs(k1 - k2)) / Math.abs(kMean);
    if (
      !Number.isFinite(k1) ||
      !Number.isFinite(k2) ||
      !Number.isFinite(kMean) ||
      kMean <= 0 ||
      !Number.isFinite(kPct)
    ) {
      issues.push("Computed proportionality constants k1, k2, kMean, and percentage difference must be finite positive numbers");
    }
  }

  return { valid: issues.length === 0, issues };
}

function solveCaieP3P5Uncertainty(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const x1 = Number(spec.x1);
  const y1 = Number(spec.y1);
  const x2 = Number(spec.x2);
  const y2 = Number(spec.y2);
  const expN = Number(spec.exponentN ?? 1);
  const crit = Number(spec.criterionPercent ?? 10);
  const yVal = Number(spec.ySampleValue);
  const yUnc = Number(spec.ySampleAbsUncertainty);
  const mBest = Number(spec.bestGradient);
  const mWorst = Number(spec.worstGradient);

  const k1 = y1 / Math.pow(x1, expN);
  const k2 = y2 / Math.pow(x2, expN);
  const kMean = 0.5 * (k1 + k2);
  const kPercentageDifference = (100 * Math.abs(k1 - k2)) / Math.abs(kMean);
  const relationshipSupported =
    kPercentageDifference <= crit ? "yes" : "no";

  const lnY = Math.log(yVal);
  const lnYUpper = Math.log(yVal + yUnc);
  const lnYLower = Math.log(yVal - yUnc);
  const lnYUncertainty = 0.5 * (lnYUpper - lnYLower);
  const yPercentageUncertainty = (100 * yUnc) / yVal;
  const gradientAbsUncertainty = Math.abs(mBest - mWorst);
  const gradientPercentageUncertainty =
    (100 * gradientAbsUncertainty) / Math.abs(mBest);

  const quantities: VerifiedQuantityMap = {
    k1,
    k2,
    kMean,
    kPercentageDifference,
    relationshipSupported,
    lnY,
    lnYUncertainty,
    yPercentageUncertainty,
    gradientAbsUncertainty,
    gradientPercentageUncertainty,
  };

  return {
    solverId: "multiboard-v4/caie-p3-p5-uncertainty-validity/1.0.0",
    quantities,
    publicNumbers: [],
    publicLabels: ["Best-fit line", "Worst-acceptable line"],
  };
}

function renderCaieP3P5UncertaintySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = collectHiddenSet(spec, options);
  const mBest = Number(spec.bestGradient);
  const mWorst = Number(spec.worstGradient);
  const w = 500;
  const h = 300;
  const x0 = 72;
  const y0 = 248;
  const pw = 376;
  const ph = 196;

  const rising = mBest >= 0;
  const worstOppositeSign = (mBest > 0 && mWorst < 0) || (mBest < 0 && mWorst > 0);
  const worstSteeper = Math.abs(mWorst) >= Math.abs(mBest);
  const bestYStart = rising ? y0 - 30 : y0 - ph + 30;
  const bestYEnd = rising ? y0 - ph + 30 : y0 - 30;
  const worstYStart = worstOppositeSign
    ? rising
      ? y0 - ph + 36
      : y0 - 36
    : worstSteeper
      ? rising
        ? y0 - 14
        : y0 - ph + 14
      : rising
        ? y0 - 46
        : y0 - ph + 46;
  const worstYEnd = worstOppositeSign
    ? rising
      ? y0 - 36
      : y0 - ph + 36
    : worstSteeper
      ? rising
        ? y0 - ph + 14
        : y0 - 14
      : rising
        ? y0 - ph + 46
        : y0 - 46;

  const pts = [0.15, 0.38, 0.62, 0.85].map((t, i) => {
    const px = x0 + t * pw;
    const basePy = bestYStart + t * (bestYEnd - bestYStart);
    const jitter = i % 2 === 0 ? -4 : 4;
    return { px, py: basePy + jitter };
  });

  const publicNumbers: number[] = [];
  let slopeBadge = "Best-fit & worst-acceptable lines";
  if (
    !hidden.has("bestGradient") &&
    !hidden.has("gradientAbsUncertainty") &&
    !hidden.has("gradientPercentageUncertainty")
  ) {
    publicNumbers.push(mBest);
    slopeBadge = `m_best = ${Number(mBest.toPrecision(3))}`;
  }

  const pointEls = pts
    .map(
      (p) =>
        `<line x1="${coord(p.px)}" y1="${coord(p.py - 14)}" x2="${coord(p.px)}" y2="${coord(p.py + 14)}" stroke="#334155" stroke-width="1.5"/>` +
        `<line x1="${coord(p.px - 4)}" y1="${coord(p.py - 14)}" x2="${coord(p.px + 4)}" y2="${coord(p.py - 14)}" stroke="#334155" stroke-width="1.5"/>` +
        `<line x1="${coord(p.px - 4)}" y1="${coord(p.py + 14)}" x2="${coord(p.px + 4)}" y2="${coord(p.py + 14)}" stroke="#334155" stroke-width="1.5"/>` +
        `<circle cx="${coord(p.px)}" cy="${coord(p.py)}" r="3.4" fill="#0f172a"/>`,
    )
    .join("");

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Linearized log plot with error bars and worst-fit line">`,
    "<title>Experimental error-bar plot with best-fit and worst-acceptable lines</title>",
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    `<g font-family="${SVG_FONT_FAMILY}">`,
    `<line x1="${x0}" y1="${y0 - ph}" x2="${x0}" y2="${y0}" stroke="#0f172a" stroke-width="1.8"/>`,
    `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#0f172a" stroke-width="1.8"/>`,
    `<line x1="${coord(x0 + 22)}" y1="${coord(bestYStart)}" x2="${coord(x0 + pw - 18)}" y2="${coord(bestYEnd)}" stroke="#1d4ed8" stroke-width="2.2"/>`,
    `<line x1="${coord(x0 + 22)}" y1="${coord(worstYStart)}" x2="${coord(x0 + pw - 18)}" y2="${coord(worstYEnd)}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="6 4"/>`,
    pointEls,
    `<text x="${coord(x0 + pw / 2)}" y="282" text-anchor="middle" font-size="12.5" font-weight="600" fill="#0f172a">Linearized independent variable</text>`,
    `<text x="22" y="${coord(y0 - ph / 2)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#0f172a" transform="rotate(-90 22 ${coord(y0 - ph / 2)})">Transformed quantity (ln y)</text>`,
    `<text x="${coord(x0 + 16)}" y="${coord(y0 - ph + 16)}" font-size="11.5" fill="#1e293b">${escapeXml(slopeBadge)}</text>`,
    "</g>",
    "</svg>",
  ].join("");

  return {
    visualFamily: "graphs",
    svgMarkup,
    rendererVersion: MULTIBOARD_EXTENSIONS_RENDERER_VERSION,
    publicNumbers,
    publicLabels: ["Best-fit line", "Worst-acceptable line", "Transformed quantity (ln y)"],
  };
}

/* ============================================================================
 * 3. AP Physics 1 & 2 Experimental Design / QQT Algebraic Linearization
 *    kind: "ap-eda-qqt-linearization" (domain: "graphs")
 * ============================================================================ */

function validateApEdaQqtLinearization(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ap-eda-qqt-linearization") {
    issues.push('kind must be "ap-eda-qqt-linearization"');
  }
  const xs = spec.transformedXValues;
  const ys = spec.transformedYValues;
  const scaleFactorX = spec.qqtScaleFactorX;
  const power = spec.qqtExponentPower;
  const baseOutput = spec.qqtBaselineOutput;
  const slopeToConstFactor = spec.slopeToConstantFactor ?? 1;

  if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length < 3 || xs.length !== ys.length) {
    issues.push(
      "transformedXValues and transformedYValues must be equal-length arrays with >= 3 points",
    );
  } else {
    for (let i = 0; i < xs.length; i += 1) {
      if (
        !isFiniteNum(xs[i]) ||
        !isFiniteNum(ys[i]) ||
        Math.abs(Number(xs[i])) > 1e6 ||
        Math.abs(Number(ys[i])) > 1e6
      ) {
        issues.push("All transformedXValues and transformedYValues must be finite numbers in [-1e6, 1e6]");
        break;
      }
      if (i > 0 && Number(xs[i]) <= Number(xs[i - 1])) {
        issues.push("transformedXValues must be strictly increasing");
        break;
      }
    }
    if (
      issues.length === 0 &&
      Number(xs[xs.length - 1]) - Number(xs[0]) < 1e-9
    ) {
      issues.push("transformedXValues must span a non-zero horizontal interval");
    }
  }

  if (
    spec.constantExtractionMode !== undefined &&
    spec.constantExtractionMode !== "multiply" &&
    spec.constantExtractionMode !== "divide-factor-by-slope"
  ) {
    issues.push(
      'constantExtractionMode must be "multiply" or "divide-factor-by-slope"',
    );
  }
  if (
    spec.referencePhysicalConstant !== undefined &&
    (!isPositiveNum(spec.referencePhysicalConstant) ||
      spec.referencePhysicalConstant > 1e12)
  ) {
    issues.push("referencePhysicalConstant must be a positive finite number <= 1e12");
  }
  if (!isPositiveNum(scaleFactorX) || scaleFactorX === 1 || scaleFactorX > 100) {
    issues.push("qqtScaleFactorX must be positive, != 1, and <= 100");
  }
  if (!isFiniteNum(power) || power === 0 || Math.abs(power) > 5) {
    issues.push("qqtExponentPower must be non-zero in [-5, 5]");
  }
  if (!isPositiveNum(baseOutput) || baseOutput > 1e9) {
    issues.push("qqtBaselineOutput must be a positive finite number <= 1e9");
  }
  if (
    !isFiniteNum(slopeToConstFactor) ||
    slopeToConstFactor === 0 ||
    Math.abs(slopeToConstFactor) > 1e12
  ) {
    issues.push("slopeToConstantFactor must be a finite non-zero number within [-1e12, 1e12]");
  }

  if (
    issues.length === 0 &&
    Array.isArray(xs) &&
    Array.isArray(ys) &&
    isPositiveNum(scaleFactorX) &&
    isFiniteNum(power) &&
    isPositiveNum(baseOutput) &&
    isFiniteNum(slopeToConstFactor)
  ) {
    const numXs = xs.map(Number);
    const numYs = ys.map(Number);
    const n = numXs.length;
    const meanX = numXs.reduce((a, b) => a + b, 0) / n;
    const meanY = numYs.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      num += (numXs[i] - meanX) * (numYs[i] - meanY);
      den += (numXs[i] - meanX) * (numXs[i] - meanX);
    }
    const bestFitSlope = den > 0 ? num / den : NaN;
    if (!Number.isFinite(bestFitSlope) || Math.abs(bestFitSlope) < 1e-9) {
      issues.push(
        "Linearized transformedYValues must produce a finite non-zero least-squares slope",
      );
    } else {
      const mode =
        spec.constantExtractionMode === "divide-factor-by-slope"
          ? "divide-factor-by-slope"
          : "multiply";
      const extracted =
        mode === "divide-factor-by-slope"
          ? slopeToConstFactor / bestFitSlope
          : bestFitSlope * slopeToConstFactor;
      const mult = Math.pow(scaleFactorX, power);
      const scaled = baseOutput * mult;
      if (
        !Number.isFinite(extracted) ||
        extracted === 0 ||
        !Number.isFinite(mult) ||
        mult === 0 ||
        !Number.isFinite(scaled) ||
        scaled === 0
      ) {
        issues.push(
          "Extracted physical constant and QQT scaled output must be finite non-zero numbers",
        );
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

function solveApEdaQqtLinearization(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const xs = (spec.transformedXValues as number[]).map(Number);
  const ys = (spec.transformedYValues as number[]).map(Number);
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) * (xs[i] - meanX);
  }
  const bestFitSlope = num / den;
  const bestFitIntercept = meanY - bestFitSlope * meanX;
  const slopeToConst = Number(spec.slopeToConstantFactor ?? 1);
  const mode = typeof spec.constantExtractionMode === "string"
    ? spec.constantExtractionMode
    : "multiply";
  const extractedPhysicalConstant =
    mode === "divide-factor-by-slope"
      ? slopeToConst / bestFitSlope
      : bestFitSlope * slopeToConst;

  const scaleX = Number(spec.qqtScaleFactorX);
  const power = Number(spec.qqtExponentPower);
  const baseOut = Number(spec.qqtBaselineOutput);
  const qqtOutputMultiplier = Math.pow(scaleX, power);
  const qqtScaledOutput = baseOut * qqtOutputMultiplier;

  const quantities: VerifiedQuantityMap = {
    bestFitSlope,
    bestFitIntercept,
    extractedPhysicalConstant,
    qqtOutputMultiplier,
    qqtScaledOutput,
  };

  if (isPositiveNum(spec.referencePhysicalConstant)) {
    const refVal = Number(spec.referencePhysicalConstant);
    quantities.percentDiscrepancy =
      (100 * Math.abs(extractedPhysicalConstant - refVal)) / refVal;
  }

  return {
    solverId: "multiboard-v4/ap-eda-qqt-linearization/1.0.0",
    quantities,
    publicNumbers: [],
    publicLabels: [
      String(spec.xAxisLabel ?? "Linearized X"),
      String(spec.yAxisLabel ?? "Linearized Y"),
    ],
  };
}

function renderApEdaQqtLinearizationSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = collectHiddenSet(spec, options);
  const xs = (spec.transformedXValues as number[]).map(Number);
  const ys = (spec.transformedYValues as number[]).map(Number);
  const solved = solveApEdaQqtLinearization(spec);
  const m = Number(solved.quantities.bestFitSlope);
  const b = Number(solved.quantities.bestFitIntercept);
  const xLabel = String(spec.xAxisLabel ?? "Transformed X");
  const yLabel = String(spec.yAxisLabel ?? "Transformed Y");

  const w = 500;
  const h = 300;
  const x0 = 76;
  const y0 = 246;
  const pw = 372;
  const ph = 194;

  const rawXMin = Math.min(0, ...xs);
  const rawXMax = Math.max(0, ...xs);
  const xSpan = rawXMax - rawXMin || Math.max(1, Math.abs(rawXMin) * 0.2);
  const xMin = rawXMin < 0 ? rawXMin - 0.08 * xSpan : 0;
  const xMax = rawXMax > 0 ? rawXMax + 0.12 * xSpan : xMin + xSpan * 1.08;

  const yCandidates = [...ys, m * xMin + b, m * xMax + b, 0];
  const rawYMin = Math.min(...yCandidates);
  const rawYMax = Math.max(...yCandidates);
  const ySpan = rawYMax - rawYMin || 1;
  const yMin = rawYMin < 0 ? rawYMin - 0.08 * ySpan : 0;
  const yMax = rawYMax > 0 ? rawYMax + 0.12 * ySpan : yMin + ySpan * 1.08;

  const toPxX = (x: number): number => x0 + ((x - xMin) / (xMax - xMin)) * pw;
  const toPxY = (y: number): number => y0 - ((y - yMin) / (yMax - yMin)) * ph;

  const lineX1 = xMin;
  const lineY1 = m * lineX1 + b;
  const lineX2 = xMax;
  const lineY2 = m * lineX2 + b;

  const dots = xs
    .map(
      (x, idx) =>
        `<circle cx="${coord(toPxX(x))}" cy="${coord(toPxY(ys[idx]))}" r="4" fill="#0f172a"/>`,
    )
    .join("");

  const publicNumbers: number[] = [];
  if (!hidden.has("transformedXValues") && !hidden.has("transformedYValues")) {
    publicNumbers.push(...xs, ...ys);
  }

  const svgMarkup = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="AP Experimental Design linearized best-fit graph">`,
    "<title>Linearized experimental data and best-fit line</title>",
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    `<g font-family="${SVG_FONT_FAMILY}">`,
    `<line x1="${x0}" y1="${y0 - ph}" x2="${x0}" y2="${y0}" stroke="#0f172a" stroke-width="1.8"/>`,
    `<line x1="${x0}" y1="${y0}" x2="${x0 + pw}" y2="${y0}" stroke="#0f172a" stroke-width="1.8"/>`,
    `<line x1="${coord(toPxX(lineX1))}" y1="${coord(toPxY(lineY1))}" x2="${coord(toPxX(lineX2))}" y2="${coord(toPxY(lineY2))}" stroke="#2563eb" stroke-width="2.1"/>`,
    dots,
    `<text x="${coord(x0 + pw / 2)}" y="282" text-anchor="middle" font-size="12.5" font-weight="600" fill="#0f172a">${escapeXml(xLabel)}</text>`,
    `<text x="24" y="${coord(y0 - ph / 2)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#0f172a" transform="rotate(-90 24 ${coord(y0 - ph / 2)})">${escapeXml(yLabel)}</text>`,
    "</g>",
    "</svg>",
  ].join("");

  return {
    visualFamily: "graphs",
    svgMarkup,
    rendererVersion: MULTIBOARD_EXTENSIONS_RENDERER_VERSION,
    publicNumbers,
    publicLabels: [xLabel, yLabel],
  };
}

export const MULTIBOARD_V4_DOMAIN_PLUGINS: readonly DomainKindPlugin[] = [
  {
    domain: "mechanics",
    kind: "ap1-fluids-bernoulli-continuity",
    summary:
      "Incompressible pipe continuity (A1*v1 = A2*v2) and Bernoulli pressure-elevation-speed balance (AP Physics 1 Unit 8 Fluids / cross-board fluid flow)",
    requiredFields: [
      {
        name: "fluidDensityKgM3",
        type: "number",
        unit: "kg m^-3",
        bounds: "[100, 20000]",
      },
      {
        name: "area1M2",
        type: "number",
        unit: "m^2",
        bounds: "[1e-6, 10]",
      },
      {
        name: "area2M2",
        type: "number",
        unit: "m^2",
        bounds: "[1e-6, 10]",
      },
      {
        name: "speed1Ms",
        type: "number",
        unit: "m s^-1",
        bounds: "[0.05, 80]",
      },
      {
        name: "pressure1Pa",
        type: "number",
        unit: "Pa",
        bounds: "[20000, 5000000]",
      },
    ],
    optionalFields: [
      {
        name: "height1M",
        type: "number",
        unit: "m",
        bounds: "[-50, 100]",
      },
      {
        name: "height2M",
        type: "number",
        unit: "m",
        bounds: "[-50, 100]",
      },
      {
        name: "gravityMs2",
        type: "number",
        unit: "m s^-2",
        bounds: "9.8 for AP1/IB, 9.81 for NCUK/IAL",
      },
    ],
    physicalConstraints: [
      "Sections 1 and 2 must differ in area or height",
      "Outlet absolute pressure pressure2Pa must remain >= 2000 Pa (no cavitation)",
    ],
    probeSpecs: [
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
    ],
    validate: validateAp1FluidsBernoulli,
    solve: solveAp1FluidsBernoulli,
    renderSvg: renderAp1FluidsBernoulliSvg,
  },
  {
    domain: "graphs",
    kind: "caie-p3-p5-uncertainty-validity",
    summary:
      "CAIE 9702 Paper 3 two-point proportionality percentage-difference criterion and Paper 5 logarithmic uncertainty & worst-fit gradient analysis",
    requiredFields: [
      { name: "x1", type: "number", bounds: "> 0" },
      { name: "y1", type: "number", bounds: "> 0" },
      { name: "x2", type: "number", bounds: "> 0, != x1" },
      { name: "y2", type: "number", bounds: "> 0" },
      { name: "ySampleValue", type: "number", bounds: "> 0" },
      {
        name: "ySampleAbsUncertainty",
        type: "number",
        bounds: "(0, 0.8 * ySampleValue)",
      },
      { name: "bestGradient", type: "number", bounds: "!= 0" },
      { name: "worstGradient", type: "number", bounds: "!= bestGradient" },
    ],
    optionalFields: [
      { name: "exponentN", type: "number", bounds: "[-5, 5] != 0, default 1" },
      {
        name: "criterionPercent",
        type: "number",
        unit: "%",
        bounds: "[1, 50], default 10",
      },
    ],
    physicalConstraints: [
      "x1 and x2 must be distinct positive measurements",
      "ySampleAbsUncertainty < 0.8 * ySampleValue so ln(y - Δy) is real",
    ],
    probeSpecs: [
      {
        kind: "caie-p3-p5-uncertainty-validity",
        x1: 0.25,
        y1: 0.99,
        x2: 0.64,
        y2: 1.62,
        exponentN: 0.5,
        criterionPercent: 10,
        ySampleValue: 1.62,
        ySampleAbsUncertainty: 0.06,
        bestGradient: 0.504,
        worstGradient: 0.542,
      },
    ],
    validate: validateCaieP3P5Uncertainty,
    solve: solveCaieP3P5Uncertainty,
    renderSvg: renderCaieP3P5UncertaintySvg,
  },
  {
    domain: "graphs",
    kind: "ap-eda-qqt-linearization",
    summary:
      "AP Physics 1 & 2 FRQ 3 Experimental Design algebraic linearization (least-squares slope -> physical constant) and FRQ 4 QQT power-law scaling",
    requiredFields: [
      {
        name: "transformedXValues",
        type: "number[]",
        bounds: ">= 3 strictly increasing values",
      },
      {
        name: "transformedYValues",
        type: "number[]",
        bounds: "same length as transformedXValues",
      },
      {
        name: "qqtScaleFactorX",
        type: "number",
        bounds: "> 0, != 1",
      },
      {
        name: "qqtExponentPower",
        type: "number",
        bounds: "[-5, 5] != 0",
      },
      {
        name: "qqtBaselineOutput",
        type: "number",
        bounds: "> 0",
      },
    ],
    optionalFields: [
      {
        name: "slopeToConstantFactor",
        type: "number",
        bounds: "!= 0, default 1",
      },
      {
        name: "constantExtractionMode",
        type: "string",
        enumValues: ["multiply", "divide-factor-by-slope"],
      },
      {
        name: "referencePhysicalConstant",
        type: "number",
        bounds: "> 0",
      },
      { name: "xAxisLabel", type: "string" },
      { name: "yAxisLabel", type: "string" },
    ],
    physicalConstraints: [
      "transformedXValues must contain >= 3 strictly increasing finite values",
      "qqtScaleFactorX > 0 and != 1",
    ],
    probeSpecs: [
      {
        kind: "ap-eda-qqt-linearization",
        transformedXValues: [0.2, 0.4, 0.6, 0.8, 1.0],
        transformedYValues: [0.33, 0.65, 0.99, 1.31, 1.64],
        slopeToConstantFactor: 39.4784,
        constantExtractionMode: "divide-factor-by-slope",
        referencePhysicalConstant: 24.0,
        qqtScaleFactorX: 4,
        qqtExponentPower: 0.5,
        qqtBaselineOutput: 1.2,
        xAxisLabel: "Mass m (kg)",
        yAxisLabel: "Period squared T^2 (s^2)",
      },
    ],
    validate: validateApEdaQqtLinearization,
    solve: solveApEdaQqtLinearization,
    renderSvg: renderApEdaQqtLinearizationSvg,
  },
];
