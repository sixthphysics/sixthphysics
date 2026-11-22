import type {
  DomainKindFieldSpec,
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

/* -------------------------------------------------------------------------- */
/*  IB Physics (First Assessment 2025) Data Booklet Constants                 */
/* -------------------------------------------------------------------------- */

export const IB_CDE_GRAVITY_MS2 = 9.8;
export const IB_CDE_SPEED_OF_LIGHT_MS = 3.0e8;
export const IB_CDE_PLANCK_JS = 6.63e-34;
export const IB_CDE_ELEMENTARY_CHARGE_C = 1.6e-19;
export const IB_CDE_ELECTRON_MASS_KG = 9.11e-31;
export const IB_CDE_COULOMB_K = 8.99e9;
export const IB_CDE_EPSILON_0 = 8.85e-12;
export const IB_CDE_MU_0 = 4 * Math.PI * 1e-7;
export const IB_CDE_STEFAN_SIGMA = 5.67e-8;
export const IB_CDE_WIEN_CONST_MK = 2.9e-3;
export const IB_CDE_SOLAR_LUMINOSITY_W = 3.83e26;
export const IB_CDE_SOLAR_RADIUS_M = 6.96e8;
export const IB_CDE_SOLAR_TEMP_K = 5778;
export const IB_CDE_AU_M = 1.5e11;
export const IB_CDE_LY_M = 9.46e15;
export const IB_CDE_PC_M = 3.09e16;
export const IB_CDE_LY_PER_PC = 3.26;
export const IB_CDE_BOHR_E1_EV = -13.6;

export const IB_CDE_RENDERER_VERSION = "sixthphysics/ib-core-cde-svg/1.0.0";

export const IB_CORE_CDE_KINDS = [
  "ib-c5-doppler-light-wavefronts",
  "ib-d2-magnetic-fields-electrostatics",
  "ib-d3-wire-force-parallel-wires",
  "ib-e2-compton-scattering-duality",
  "ib-e5-hr-instability-stellar-evolution",
  "ib-e1-bohr-mvr-spectra-notation",
] as const;

export type IbCoreCdeKind = (typeof IB_CORE_CDE_KINDS)[number];

/* -------------------------------------------------------------------------- */
/*  Shared validation, typography & SVG rendering helpers                     */
/* -------------------------------------------------------------------------- */

const SVG_W = 640;
const SVG_H = 360;
const SVG_FONT_SANS =
  "'Plus Jakarta Sans', 'Segoe UI', Helvetica, sans-serif";

const SUP_MAP: Readonly<Record<string, string>> = {
  "-": "⁻",
  "+": "",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

function toSup(v: number | string): string {
  return [...String(v)].map((ch) => SUP_MAP[ch] ?? ch).join("");
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function inRange(v: unknown, min: number, max: number): v is number {
  return isNum(v) && v >= min && v <= max;
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return isNum(v) && Number.isInteger(v) && v >= min && v <= max;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function c(v: number): string {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
}

function fmtVal(v: number, sf = 3): string {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-35) return "0";
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const rounded = Number(abs.toPrecision(sf));
  if (rounded >= 1e-2 && rounded < 10 ** sf) {
    if (Number.isInteger(rounded) && rounded >= 10) return `${sign}${rounded}`;
    return `${sign}${abs.toPrecision(sf)}`;
  }
  let exp = Math.floor(Math.log10(abs));
  let mant = abs / 10 ** exp;
  if (Number(mant.toPrecision(sf)) >= 10) {
    exp += 1;
    mant /= 10;
  }
  return `${sign}${mant.toPrecision(sf)} × 10${toSup(exp)}`;
}

function getHiddenSet(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): Set<string> {
  const set = new Set<string>();
  const sh = spec.hiddenQuantities;
  if (Array.isArray(sh)) {
    for (const item of sh) {
      if (typeof item === "string" && item.trim()) set.add(item.trim());
    }
  }
  if (options?.hiddenQuantities) {
    for (const item of options.hiddenQuantities) {
      if (typeof item === "string" && item.trim()) set.add(item.trim());
    }
  }
  return set;
}

function safeMarkerId(prefix: string, options?: DomainRenderOptions): string {
  const raw = (options?.id ?? "ibcde")
    .replace(/[^A-Za-z0-9-]/g, "")
    .slice(0, 22);
  return `${prefix}-${raw || "fig"}`;
}

function arrowMarkerDef(id: string, color: string): string {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${color}"/></marker>`;
}

function wrapSvg(args: {
  title: string;
  defs?: string;
  body: string;
}): string {
  const safeTitle = escapeXml(args.title);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_W}" height="${SVG_H}" viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="${safeTitle}">`,
    `<title>${safeTitle}</title>`,
    args.defs ? `<defs>${args.defs}</defs>` : "",
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<g font-family="${SVG_FONT_SANS}">`,
    args.body,
    "</g>",
    "</svg>",
  ]
    .filter(Boolean)
    .join("");
}

function svgText(
  x: number,
  y: number,
  content: string,
  opts: {
    anchor?: "start" | "middle" | "end";
    size?: number;
    fill?: string;
    weight?: string;
    rotate?: string;
    publicLabels?: string[];
  } = {},
): string {
  const clean = content.trim();
  if (opts.publicLabels && clean) {
    opts.publicLabels.push(clean);
  }
  const attrs = [
    `x="${c(x)}"`,
    `y="${c(y)}"`,
    `text-anchor="${opts.anchor ?? "middle"}"`,
    `font-size="${opts.size ?? 12}"`,
    `fill="${opts.fill ?? "#1e293b"}"`,
    opts.weight ? `font-weight="${opts.weight}"` : "",
    opts.rotate ? `transform="${opts.rotate}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `<text ${attrs}>${escapeXml(clean)}</text>`;
}

function checkKind(
  spec: Record<string, unknown>,
  expected: IbCoreCdeKind,
  issues: string[],
): void {
  if (spec.kind !== expected) {
    issues.push(`kind must be "${expected}"`);
  }
}

function buildPolylinePath(pts: ReadonlyArray<[number, number]>): string {
  return pts
    .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${c(x)} ${c(y)}`)
    .join(" ");
}

function numField(
  name: string,
  unit?: string,
  bounds?: string,
  notes?: string,
): DomainKindFieldSpec {
  return {
    name,
    type: "number",
    ...(unit ? { unit } : {}),
    ...(bounds ? { bounds } : {}),
    ...(notes ? { notes } : {}),
  };
}

function enumField(
  name: string,
  enumValues: readonly string[],
  notes?: string,
): DomainKindFieldSpec {
  return {
    name,
    type: "string",
    enumValues,
    ...(notes ? { notes } : {}),
  };
}

function boolField(name: string, notes?: string): DomainKindFieldSpec {
  return {
    name,
    type: "boolean",
    ...(notes ? { notes } : {}),
  };
}

function wavelengthToHex(nm: number): string {
  if (nm < 440) return "#7c3aed";
  if (nm < 485) return "#2563eb";
  if (nm < 515) return "#0891b2";
  if (nm < 565) return "#16a34a";
  if (nm < 595) return "#ca8a04";
  if (nm < 625) return "#ea580c";
  return "#dc2626";
}

function buildWavyRayPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cycles: number,
  amp: number,
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return "";
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const steps = Math.max(40, Math.round(cycles * 18));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const envelope = t < 0.08 ? t / 0.08 : t > 0.9 ? (1 - t) / 0.1 : 1;
    const off = Math.sin(t * cycles * 2 * Math.PI) * amp * envelope;
    pts.push([x1 + dx * t + nx * off, y1 + dy * t + ny * off]);
  }
  return buildPolylinePath(pts);
}

/* ========================================================================== */
/*  1. ib-c5-doppler-light-wavefronts (C.5 SL + HL — Waves)                   */
/* ========================================================================== */

type C5Mode =
  | "moving-source-wavefronts"
  | "moving-observer-wavefronts"
  | "spectral-line-shift";

function validateC5Doppler(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-c5-doppler-light-wavefronts", issues);
  if (
    spec.mode !== "moving-source-wavefronts" &&
    spec.mode !== "moving-observer-wavefronts" &&
    spec.mode !== "spectral-line-shift"
  ) {
    issues.push(
      'mode must be "moving-source-wavefronts", "moving-observer-wavefronts", or "spectral-line-shift"',
    );
  }
  if (spec.direction !== "approaching" && spec.direction !== "receding") {
    issues.push('direction must be "approaching" or "receding"');
  }
  if (!inRange(spec.waveSpeedMs, 300, 360)) {
    issues.push("waveSpeedMs must be in [300, 360] m s^-1");
  }
  if (!inRange(spec.sourceFreqHz, 200, 2000)) {
    issues.push("sourceFreqHz must be in [200, 2000] Hz");
  }
  if (!inRange(spec.moverSpeedMs, 10, 120)) {
    issues.push("moverSpeedMs must be in [10, 120] m s^-1");
  }
  if (
    isNum(spec.waveSpeedMs) &&
    isNum(spec.moverSpeedMs) &&
    spec.moverSpeedMs >= 0.45 * spec.waveSpeedMs
  ) {
    issues.push("moverSpeedMs must be strictly below 0.45 * waveSpeedMs");
  }
  if (!inRange(spec.restWavelengthNm, 380, 720)) {
    issues.push("restWavelengthNm must be in [380, 720] nm");
  }
  if (!inRange(spec.radialSpeedKms, 30, 9000)) {
    issues.push("radialSpeedKms must be in [30, 9000] km s^-1 (v << c)");
  }
  return { valid: issues.length === 0, issues };
}

function solveC5Doppler(spec: Record<string, unknown>): DomainSolveOutput {
  const direction = spec.direction as "approaching" | "receding";
  const v = spec.waveSpeedMs as number;
  const f = spec.sourceFreqHz as number;
  const u = spec.moverSpeedMs as number;
  const lambda0Nm = spec.restWavelengthNm as number;
  const vRadKms = spec.radialSpeedKms as number;
  const vRadMs = vRadKms * 1000;

  const sourceWavelengthM = v / f;
  const approachSourceFreqHz = (f * v) / (v - u);
  const recedeSourceFreqHz = (f * v) / (v + u);
  const approachSourceLambdaM = (v - u) / f;
  const recedeSourceLambdaM = (v + u) / f;
  const approachObserverFreqHz = (f * (v + u)) / v;
  const recedeObserverFreqHz = (f * (v - u)) / v;
  const dopplerFreqSpreadHz = approachSourceFreqHz - recedeSourceFreqHz;

  const fractionalShift = vRadMs / IB_CDE_SPEED_OF_LIGHT_MS;
  const deltaLambdaNm = lambda0Nm * fractionalShift;
  const shiftedWavelengthNm =
    direction === "receding"
      ? lambda0Nm + deltaLambdaNm
      : lambda0Nm - deltaLambdaNm;
  const restFreqThz = (IB_CDE_SPEED_OF_LIGHT_MS / (lambda0Nm * 1e-9)) * 1e-12;
  const deltaFreqGhz = restFreqThz * 1e3 * fractionalShift;

  const quantities: VerifiedQuantityMap = {
    waveSpeedMs: v,
    sourceFreqHz: f,
    moverSpeedMs: u,
    restWavelengthNm: lambda0Nm,
    radialSpeedKms: vRadKms,
    radialSpeedMs: vRadMs,
    sourceWavelengthM,
    approachSourceFreqHz,
    recedeSourceFreqHz,
    approachSourceLambdaM,
    recedeSourceLambdaM,
    approachObserverFreqHz,
    recedeObserverFreqHz,
    dopplerFreqSpreadHz,
    fractionalShift,
    deltaLambdaNm,
    shiftedWavelengthNm,
    restFreqThz,
    deltaFreqGhz,
    movingSourceMechanism:
      "compressed wavefronts with shorter wavelength ahead of the moving source",
    movingObserverMechanism:
      "unchanged wavelength in the medium while the observer encounters wavefronts at a higher rate",
    spectralShiftInterpretation:
      direction === "receding"
        ? "redshift toward longer wavelength indicating the star is receding"
        : "blueshift toward shorter wavelength indicating the star is approaching",
    medicalRadarApplication:
      "measuring blood flow velocity in arteries and vehicle speed from the frequency shift of reflected waves",
    lightVsSoundDifference:
      "electromagnetic Doppler shift depends only on relative velocity whereas acoustic Doppler depends on whether source or observer moves relative to the medium",
  };

  return {
    solverId: "sixthphysics/ib-c5-doppler/1.0.0",
    quantities,
    publicNumbers: [v, f, u, lambda0Nm, vRadKms],
  };
}

function renderC5DopplerSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as C5Mode;
  const direction = spec.direction as "approaching" | "receding";
  const v = spec.waveSpeedMs as number;
  const f = spec.sourceFreqHz as number;
  const u = spec.moverSpeedMs as number;
  const lambda0Nm = spec.restWavelengthNm as number;
  const vRadKms = spec.radialSpeedKms as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  if (mode === "spectral-line-shift") {
    const arrId = safeMarkerId("c5-spec", options);
    const defs = [
      arrowMarkerDef(arrId, "#0f172a"),
      `<linearGradient id="${arrId}-vis" x1="0%" y1="0%" x2="100%" y2="0%">` +
        `<stop offset="0%" stop-color="#ede9fe"/>` +
        `<stop offset="22%" stop-color="#dbeafe"/>` +
        `<stop offset="45%" stop-color="#dcfce7"/>` +
        `<stop offset="68%" stop-color="#fef9c3"/>` +
        `<stop offset="85%" stop-color="#ffedd5"/>` +
        `<stop offset="100%" stop-color="#fee2e2"/>` +
        `</linearGradient>`,
    ].join("");

    const x0 = 64;
    const w = 512;
    const lamMin = 400;
    const lamMax = 700;
    const mapLam = (lam: number) =>
      x0 + ((Math.max(lamMin, Math.min(lamMax, lam)) - lamMin) / (lamMax - lamMin)) * w;

    const restLines = [434, 486, 589, 656];
    const visualShiftNm = direction === "receding" ? 16 : -16;
    const parts: string[] = [];

    parts.push(
      svgText(320, 28, "Optical Absorption Spectrum Comparison", {
        size: 14.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Top strip: Laboratory reference
    const yTop = 64;
    const stripH = 68;
    parts.push(
      svgText(x0, yTop - 10, "Laboratory reference spectrum (rest)", {
        anchor: "start",
        size: 11.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      `<rect x="${x0}" y="${yTop}" width="${w}" height="${stripH}" rx="4" fill="url(#${arrId}-vis)" stroke="#475569" stroke-width="1.5"/>`,
    );
    for (const lam of restLines) {
      const px = mapLam(lam);
      parts.push(
        `<line x1="${c(px)}" y1="${yTop}" x2="${c(px)}" y2="${yTop + stripH}" stroke="#0f172a" stroke-width="2.6"/>`,
      );
    }

    // Bottom strip: Observed stellar spectrum
    const yBot = 186;
    parts.push(
      svgText(x0, yBot - 10, "Observed stellar absorption spectrum", {
        anchor: "start",
        size: 11.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      `<rect x="${x0}" y="${yBot}" width="${w}" height="${stripH}" rx="4" fill="url(#${arrId}-vis)" stroke="#475569" stroke-width="1.5"/>`,
    );
    for (const lam of restLines) {
      const restX = mapLam(lam);
      const shiftX = mapLam(lam + visualShiftNm);
      parts.push(
        `<line x1="${c(restX)}" y1="${yTop + stripH}" x2="${c(restX)}" y2="${yBot}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3 3"/>`,
      );
      parts.push(
        `<line x1="${c(shiftX)}" y1="${yBot}" x2="${c(shiftX)}" y2="${yBot + stripH}" stroke="#0f172a" stroke-width="2.6"/>`,
      );
    }

    // Shift indicator arrow on target line
    const targetRef =
      restLines.reduce((best, cur) =>
        Math.abs(cur - lambda0Nm) < Math.abs(best - lambda0Nm) ? cur : best,
      );
    const tx1 = mapLam(targetRef);
    const tx2 = mapLam(targetRef + visualShiftNm);
    parts.push(
      `<line x1="${c(tx1)}" y1="${yBot - 24}" x2="${c(tx2)}" y2="${yBot - 24}" stroke="#0f172a" stroke-width="1.8" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      svgText((tx1 + tx2) / 2, yBot - 31, "Δλ", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Wavelength axis
    const yAxis = yBot + stripH + 22;
    parts.push(
      `<line x1="${x0}" y1="${yAxis}" x2="${x0 + w}" y2="${yAxis}" stroke="#334155" stroke-width="1.4"/>`,
    );
    for (const tick of [400, 450, 500, 550, 600, 650, 700]) {
      const px = mapLam(tick);
      parts.push(
        `<line x1="${c(px)}" y1="${yAxis - 4}" x2="${c(px)}" y2="${yAxis + 4}" stroke="#334155" stroke-width="1.2"/>`,
      );
      publicNumbers.push(tick);
      parts.push(
        svgText(px, yAxis + 18, String(tick), {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(x0 + w / 2, yAxis + 38, "Wavelength λ / nm  (shift exaggerated for clarity)", {
        size: 11.5,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Non-leaking parameter callout badge
    if (!hidden.has("restWavelengthNm") && !hidden.has("deltaLambdaNm")) {
      publicNumbers.push(lambda0Nm);
      parts.push(
        svgText(572, 46, `Reference line λ₀ = ${fmtVal(lambda0Nm, 4)} nm`, {
          anchor: "end",
          size: 10.5,
          fill: "#1d4ed8",
          weight: "600",
          publicLabels,
        }),
      );
    } else if (!hidden.has("restWavelengthNm")) {
      publicNumbers.push(lambda0Nm);
      parts.push(
        svgText(572, 46, `Rest line λ₀ = ${fmtVal(lambda0Nm, 4)} nm`, {
          anchor: "end",
          size: 10.5,
          fill: "#1d4ed8",
          weight: "600",
          publicLabels,
        }),
      );
    }
    if (
      !hidden.has("radialSpeedKms") &&
      !hidden.has("radialSpeedMs") &&
      !hidden.has("spectralShiftInterpretation") &&
      hidden.has("deltaLambdaNm")
    ) {
      publicNumbers.push(vRadKms);
      parts.push(
        svgText(x0, 46, `v = ${fmtVal(vRadKms, 3)} km s⁻¹`, {
          anchor: "start",
          size: 10.5,
          fill: "#0f766e",
          weight: "600",
          publicLabels,
        }),
      );
    }

    return {
      visualFamily: "wave_diagram",
      svgMarkup: wrapSvg({
        title: "Comparison of laboratory reference and observed stellar optical absorption spectra",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Wavefront diagrams: moving source OR moving observer
  const arrBlue = safeMarkerId("c5-b", options);
  const arrRed = safeMarkerId("c5-r", options);
  const defs = [
    arrowMarkerDef(arrBlue, "#1d4ed8"),
    arrowMarkerDef(arrRed, "#dc2626"),
  ].join("");
  const parts: string[] = [];

  if (mode === "moving-source-wavefronts") {
    parts.push(
      svgText(320, 26, "Wavefront Pattern for a Moving Wave Source", {
        size: 14.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    const cy = 188;
    const curX = 382;
    const stepR = 26;
    const machVis = 0.42;
    const numFronts = 5;

    for (let k = 1; k <= numFronts; k += 1) {
      const cx = curX - k * stepR * machVis;
      const r = k * stepR;
      parts.push(
        `<circle cx="${c(cx)}" cy="${cy}" r="${c(r)}" fill="none" stroke="#2563eb" stroke-width="1.8" opacity="${c(1 - 0.1 * k)}"/>`,
      );
    }

    // Past emission positions dots
    for (let k = 1; k <= 3; k += 1) {
      const px = curX - k * stepR * machVis;
      parts.push(
        `<circle cx="${c(px)}" cy="${cy}" r="2.6" fill="#94a3b8"/>`,
      );
    }

    // Source S + velocity arrow
    parts.push(
      `<circle cx="${curX}" cy="${cy}" r="7.5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(curX, cy - 15, "Source S", {
        size: 11.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      `<line x1="${curX + 9}" y1="${cy}" x2="${curX + 64}" y2="${cy}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
    );
    const speedLabel = !hidden.has("moverSpeedMs")
      ? `uₛ = ${fmtVal(u, 3)} m s⁻¹`
      : "uₛ";
    if (!hidden.has("moverSpeedMs")) {
      publicNumbers.push(u);
    }
    parts.push(
      svgText(curX + 38, cy + 19, speedLabel, {
        size: 11,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );

    // Observer B (behind, left) and Observer A (ahead, right)
    parts.push(
      `<circle cx="72" cy="${cy}" r="9" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>`,
    );
    parts.push(
      svgText(72, cy + 26, "Observer B", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(72, cy + 41, "(stationary)", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    parts.push(
      `<circle cx="566" cy="${cy}" r="9" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>`,
    );
    parts.push(
      svgText(566, cy + 26, "Observer A", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(566, cy + 41, "(stationary)", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Parameter footer
    const footerBits: string[] = [];
    if (!hidden.has("sourceFreqHz")) {
      publicNumbers.push(f);
      footerBits.push(`Source frequency f = ${fmtVal(f, 3)} Hz`);
    }
    if (!hidden.has("waveSpeedMs")) {
      publicNumbers.push(v);
      footerBits.push(`Wave speed v = ${fmtVal(v, 3)} m s⁻¹`);
    }
    if (footerBits.length > 0) {
      parts.push(
        svgText(320, 342, footerBits.join("   |   "), {
          size: 11,
          weight: "600",
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    return {
      visualFamily: "wave_diagram",
      svgMarkup: wrapSvg({
        title: "Circular wavefronts emitted by a moving source between two stationary observers",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Moving observer with concentric wavefronts from stationary source
  parts.push(
    svgText(320, 26, "Stationary Wave Source and Moving Observer", {
      size: 14.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const sx = 226;
  const cy = 186;
  const stepR = 28;
  for (let k = 1; k <= 5; k += 1) {
    parts.push(
      `<circle cx="${sx}" cy="${cy}" r="${k * stepR}" fill="none" stroke="#2563eb" stroke-width="1.8" opacity="${c(1 - 0.1 * k)}"/>`,
    );
  }
  parts.push(
    `<circle cx="${sx}" cy="${cy}" r="7.5" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(sx, cy - 14, "Stationary source S", {
      size: 11.5,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );

  // Uniform wavelength bracket on left
  parts.push(
    `<line x1="${sx - 3 * stepR}" y1="${cy + 106}" x2="${sx - 2 * stepR}" y2="${cy + 106}" stroke="#1d4ed8" stroke-width="1.6" marker-start="url(#${arrBlue})" marker-end="url(#${arrBlue})"/>`,
  );
  parts.push(
    svgText(sx - 2.5 * stepR, cy + 123, "λ (uniform)", {
      size: 10.5,
      weight: "600",
      fill: "#1d4ed8",
      publicLabels,
    }),
  );

  // Moving observer O on right
  const ox = 478;
  parts.push(
    `<circle cx="${ox}" cy="${cy}" r="9.5" fill="#fef2f2" stroke="#b91c1c" stroke-width="2"/>`,
  );
  parts.push(
    svgText(ox, cy - 16, "Observer O", {
      size: 11.5,
      weight: "700",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  const arrowStart = direction === "approaching" ? ox - 12 : ox + 12;
  const arrowEnd = direction === "approaching" ? ox - 76 : ox + 76;
  parts.push(
    `<line x1="${arrowStart}" y1="${cy}" x2="${arrowEnd}" y2="${cy}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
  );
  const obsLabel = !hidden.has("moverSpeedMs")
    ? `uₒ = ${fmtVal(u, 3)} m s⁻¹`
    : "uₒ = ?";
  if (!hidden.has("moverSpeedMs")) {
    publicNumbers.push(u);
  }
  parts.push(
    svgText((arrowStart + arrowEnd) / 2, cy + 22, obsLabel, {
      size: 11,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );

  const footerBits: string[] = [];
  if (!hidden.has("sourceFreqHz")) {
    publicNumbers.push(f);
    footerBits.push(`Emitted f = ${fmtVal(f, 3)} Hz`);
  }
  if (!hidden.has("waveSpeedMs")) {
    publicNumbers.push(v);
    footerBits.push(`Wave speed v = ${fmtVal(v, 3)} m s⁻¹`);
  }
  if (footerBits.length > 0) {
    parts.push(
      svgText(320, 342, footerBits.join("   |   "), {
        size: 11,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  return {
    visualFamily: "wave_diagram",
    svgMarkup: wrapSvg({
      title: "Concentric wavefronts from a stationary source with a moving observer",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  2. ib-d2-magnetic-fields-electrostatics (D.2 SL + HL — Fields)            */
/* ========================================================================== */

type D2Mode =
  | "bar-magnet"
  | "straight-wire-coil-solenoid"
  | "dielectric-coulomb"
  | "charging-induction"
  | "conducting-sphere-equipotentials"
  | "parallel-plates-fringing"
  | "four-point-charges";

function validateD2Fields(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-d2-magnetic-fields-electrostatics", issues);
  const validModes: readonly D2Mode[] = [
    "bar-magnet",
    "straight-wire-coil-solenoid",
    "dielectric-coulomb",
    "charging-induction",
    "conducting-sphere-equipotentials",
    "parallel-plates-fringing",
    "four-point-charges",
  ];
  if (!validModes.includes(spec.mode as D2Mode)) {
    issues.push(`mode must be one of: ${validModes.join(", ")}`);
  }
  if (
    spec.magneticGeometry !== "bar-magnet" &&
    spec.magneticGeometry !== "straight-wire" &&
    spec.magneticGeometry !== "circular-coil" &&
    spec.magneticGeometry !== "solenoid"
  ) {
    issues.push(
      'magneticGeometry must be "bar-magnet", "straight-wire", "circular-coil", or "solenoid"',
    );
  }
  if (spec.wireCurrentDir !== "out" && spec.wireCurrentDir !== "into") {
    issues.push('wireCurrentDir must be "out" or "into"');
  }
  if (!inRange(spec.q1MicroC, 0.5, 12)) {
    issues.push("q1MicroC must be in [0.5, 12] uC");
  }
  if (!inRange(spec.q2MicroC, 0.5, 12)) {
    issues.push("q2MicroC must be in [0.5, 12] uC");
  }
  if (!inRange(spec.separationCm, 2, 25)) {
    issues.push("separationCm must be in [2, 25] cm");
  }
  if (!inRange(spec.relativePermittivity, 1, 80)) {
    issues.push("relativePermittivity must be in [1, 80]");
  }
  if (!inRange(spec.sphereChargeNanoC, 5, 80)) {
    issues.push("sphereChargeNanoC must be in [5, 80] nC");
  }
  if (!inRange(spec.sphereRadiusCm, 4, 15)) {
    issues.push("sphereRadiusCm must be in [4, 15] cm");
  }
  if (!inRange(spec.testRadiusCm, 8, 40)) {
    issues.push("testRadiusCm must be in [8, 40] cm");
  }
  if (
    isNum(spec.sphereRadiusCm) &&
    isNum(spec.testRadiusCm) &&
    spec.testRadiusCm <= spec.sphereRadiusCm
  ) {
    issues.push("testRadiusCm must be strictly greater than sphereRadiusCm");
  }
  if (!inRange(spec.plateVoltageV, 200, 2400)) {
    issues.push("plateVoltageV must be in [200, 2400] V");
  }
  if (!inRange(spec.plateSeparationMm, 10, 80)) {
    issues.push("plateSeparationMm must be in [10, 80] mm");
  }
  if (!inRange(spec.quadChargeNanoC, 2, 20)) {
    issues.push("quadChargeNanoC must be in [2, 20] nC");
  }
  if (!inRange(spec.quadHalfDiagCm, 4, 15)) {
    issues.push("quadHalfDiagCm must be in [4, 15] cm");
  }
  if (
    spec.quadPattern !== "all-positive" &&
    spec.quadPattern !== "alternating-quadrupole"
  ) {
    issues.push('quadPattern must be "all-positive" or "alternating-quadrupole"');
  }
  return { valid: issues.length === 0, issues };
}

function solveD2Fields(spec: Record<string, unknown>): DomainSolveOutput {
  const wireDir = spec.wireCurrentDir as "out" | "into";
  const q1uC = spec.q1MicroC as number;
  const q2uC = spec.q2MicroC as number;
  const sepCm = spec.separationCm as number;
  const epsR = spec.relativePermittivity as number;
  const qSphereNc = spec.sphereChargeNanoC as number;
  const rSphereCm = spec.sphereRadiusCm as number;
  const rTestCm = spec.testRadiusCm as number;
  const vPlate = spec.plateVoltageV as number;
  const dPlateMm = spec.plateSeparationMm as number;
  const qQuadNc = spec.quadChargeNanoC as number;
  const dQuadCm = spec.quadHalfDiagCm as number;
  const quadPat = spec.quadPattern as "all-positive" | "alternating-quadrupole";

  const permittivitySi = epsR * IB_CDE_EPSILON_0;
  const rSepM = sepCm * 1e-2;
  const coulombForceVacuumN =
    (q1uC * 1e-6 * q2uC * 1e-6) /
    (4 * Math.PI * IB_CDE_EPSILON_0 * rSepM * rSepM);
  const coulombForceMediumN = coulombForceVacuumN / epsR;

  const rSphereM = rSphereCm * 1e-2;
  const rTestM = rTestCm * 1e-2;
  const qSphereC = qSphereNc * 1e-9;
  const sphereSurfacePotentialV = (IB_CDE_COULOMB_K * qSphereC) / rSphereM;
  const sphereInteriorPotentialV = sphereSurfacePotentialV;
  const sphereExteriorPotentialV = (IB_CDE_COULOMB_K * qSphereC) / rTestM;
  const sphereExteriorFieldVPerM =
    (IB_CDE_COULOMB_K * qSphereC) / (rTestM * rTestM);
  const sphereInteriorFieldVPerM = 0;

  const plateUniformFieldVPerM = vPlate / (dPlateMm * 1e-3);

  const quadSingleChargePotentialV =
    (IB_CDE_COULOMB_K * qQuadNc * 1e-9) / (dQuadCm * 1e-2);
  const quadCentrePotentialV =
    quadPat === "all-positive" ? 4 * quadSingleChargePotentialV : 0;

  const quantities: VerifiedQuantityMap = {
    q1MicroC: q1uC,
    q2MicroC: q2uC,
    separationCm: sepCm,
    relativePermittivity: epsR,
    permittivitySi,
    coulombForceVacuumN,
    coulombForceMediumN,
    sphereChargeNanoC: qSphereNc,
    sphereRadiusCm: rSphereCm,
    testRadiusCm: rTestCm,
    sphereSurfacePotentialV,
    sphereInteriorPotentialV,
    sphereExteriorPotentialV,
    sphereExteriorFieldVPerM,
    sphereInteriorFieldVPerM,
    plateVoltageV: vPlate,
    plateSeparationMm: dPlateMm,
    plateUniformFieldVPerM,
    quadChargeNanoC: qQuadNc,
    quadHalfDiagCm: dQuadCm,
    quadSingleChargePotentialV,
    quadCentrePotentialV,
    straightWireDirectionRule:
      wireDir === "out"
        ? "anticlockwise concentric circular magnetic field lines around the wire"
        : "clockwise concentric circular magnetic field lines around the wire",
    solenoidFieldPattern:
      "uniform parallel magnetic field lines inside the air-core solenoid resembling a bar magnet outside",
    electrostaticInductionGrounding:
      "earthing allows electrons to move between Earth and the conductor leaving a permanent opposite net charge",
    conductingSphereInteriorRule:
      "zero electric field and constant electric potential equal to the surface potential inside both solid and hollow conducting spheres",
    parallelPlateFringingRule:
      "electric field lines bulge outward and spread apart near the plate edges showing a weaker non-uniform field",
    equipotentialFieldOrthogonality:
      "equipotential surfaces are perpendicular to electric field lines and no work is done moving a charge along an equipotential",
  };

  return {
    solverId: "sixthphysics/ib-d2-fields/1.0.0",
    quantities,
    publicNumbers: [
      q1uC,
      q2uC,
      sepCm,
      epsR,
      qSphereNc,
      rSphereCm,
      rTestCm,
      vPlate,
      dPlateMm,
      qQuadNc,
      dQuadCm,
    ],
  };
}

function renderD2FieldsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as D2Mode;
  const magGeom = spec.magneticGeometry as
    | "bar-magnet"
    | "straight-wire"
    | "circular-coil"
    | "solenoid";
  const wireDir = spec.wireCurrentDir as "out" | "into";
  const q1uC = spec.q1MicroC as number;
  const q2uC = spec.q2MicroC as number;
  const sepCm = spec.separationCm as number;
  const epsR = spec.relativePermittivity as number;
  const qSphereNc = spec.sphereChargeNanoC as number;
  const rSphereCm = spec.sphereRadiusCm as number;
  const rTestCm = spec.testRadiusCm as number;
  const vPlate = spec.plateVoltageV as number;
  const dPlateMm = spec.plateSeparationMm as number;
  const qQuadNc = spec.quadChargeNanoC as number;
  const dQuadCm = spec.quadHalfDiagCm as number;
  const quadPat = spec.quadPattern as "all-positive" | "alternating-quadrupole";

  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  const arrBlue = safeMarkerId("d2-b", options);
  const arrRed = safeMarkerId("d2-r", options);
  const defs = [
    arrowMarkerDef(arrBlue, "#1d4ed8"),
    arrowMarkerDef(arrRed, "#dc2626"),
  ].join("");
  const parts: string[] = [];

  if (mode === "bar-magnet" || (mode === "straight-wire-coil-solenoid" && magGeom === "bar-magnet")) {
    parts.push(
      svgText(320, 26, "Magnetic Field Pattern Around a Bar Magnet", {
        size: 14.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Closed dipole-style magnetic field loops (N on left, S on right)
    const loops = [
      "M 225 162 C 175 68, 465 68, 415 162",
      "M 225 152 C 135 28, 505 28, 415 152",
      "M 225 198 C 175 292, 465 292, 415 198",
      "M 225 208 C 135 332, 505 332, 415 208",
      "M 218 174 C 138 158, 92 146, 62 126",
      "M 218 186 C 138 202, 92 214, 62 234",
      "M 578 126 C 548 146, 502 158, 422 174",
      "M 578 234 C 548 214, 502 202, 422 186",
    ];
    for (const d of loops) {
      parts.push(
        `<path d="${d}" fill="none" stroke="#1d4ed8" stroke-width="1.8"/>`,
      );
    }
    // Mid-loop arrowheads pointing left -> right (N to S outside)
    for (const [ax, ay] of [
      [320, 91],
      [320, 56],
      [320, 269],
      [320, 304],
    ]) {
      parts.push(
        `<line x1="${ax - 6}" y1="${ay}" x2="${ax + 8}" y2="${ay}" stroke="#1d4ed8" stroke-width="2" marker-end="url(#${arrBlue})"/>`,
      );
    }
    // Axial lines
    parts.push(
      `<line x1="216" y1="180" x2="72" y2="180" stroke="#1d4ed8" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      `<line x1="568" y1="180" x2="424" y2="180" stroke="#1d4ed8" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
    );

    // Bar magnet body
    parts.push(
      `<rect x="218" y="154" width="102" height="52" rx="4" fill="#fee2e2" stroke="#991b1b" stroke-width="2"/>`,
    );
    parts.push(
      `<rect x="320" y="154" width="102" height="52" rx="4" fill="#dbeafe" stroke="#1e40af" stroke-width="2"/>`,
    );
    parts.push(
      svgText(269, 187, "N", {
        size: 20,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(371, 187, "S", {
        size: 20,
        weight: "700",
        fill: "#1e40af",
        publicLabels,
      }),
    );
    parts.push(
      svgText(320, 344, "Field lines emerge from N, enter S, and are densest near the poles", {
        size: 11,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Magnetic field lines around a bar magnet with north and south poles",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "straight-wire-coil-solenoid") {
    if (magGeom === "straight-wire") {
      const omitArrows = hidden.has("straightWireDirectionRule");
      parts.push(
        svgText(320, 26, "Magnetic Field Around a Long Straight Current-Carrying Wire", {
          size: 14,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      const cx = 320;
      const cy = 186;
      const radii = [36, 76, 122];
      for (const r of radii) {
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1d4ed8" stroke-width="1.9" ${omitArrows ? 'stroke-dasharray="7 5"' : ""}/>`,
        );
        if (!omitArrows) {
          // Top tangent arrow: anticlockwise = left, clockwise = right
          const dirSign = wireDir === "out" ? -1 : 1;
          parts.push(
            `<line x1="${cx - 4 * dirSign}" y1="${cy - r}" x2="${cx + 8 * dirSign}" y2="${cy - r}" stroke="#1d4ed8" stroke-width="2" marker-end="url(#${arrBlue})"/>`,
          );
          parts.push(
            `<line x1="${cx + 4 * dirSign}" y1="${cy + r}" x2="${cx - 8 * dirSign}" y2="${cy + r}" stroke="#1d4ed8" stroke-width="2" marker-end="url(#${arrBlue})"/>`,
          );
        }
      }
      if (omitArrows) {
        parts.push(
          svgText(cx + 84, cy - 84, "Direction = ?", {
            anchor: "start",
            size: 11.5,
            weight: "700",
            fill: "#1d4ed8",
            publicLabels,
          }),
        );
      }

      // Wire cross section
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="14" fill="#fef2f2" stroke="#991b1b" stroke-width="2.2"/>`,
      );
      if (wireDir === "out") {
        parts.push(`<circle cx="${cx}" cy="${cy}" r="4.5" fill="#991b1b"/>`);
      } else {
        parts.push(
          `<line x1="${cx - 7}" y1="${cy - 7}" x2="${cx + 7}" y2="${cy + 7}" stroke="#991b1b" stroke-width="2.2"/>`,
        );
        parts.push(
          `<line x1="${cx - 7}" y1="${cy + 7}" x2="${cx + 7}" y2="${cy - 7}" stroke="#991b1b" stroke-width="2.2"/>`,
        );
      }
      parts.push(
        svgText(
          320,
          342,
          wireDir === "out"
            ? "Symbol ⊙ indicates conventional current I directed out of the page"
            : "Symbol ⊗ indicates conventional current I directed into the page",
          { size: 11.5, weight: "600", fill: "#334155", publicLabels },
        ),
      );
      return {
        visualFamily: "field_map",
        svgMarkup: wrapSvg({
          title: "Concentric magnetic field circles around a straight current-carrying wire",
          defs,
          body: parts.join(""),
        }),
        rendererVersion: IB_CDE_RENDERER_VERSION,
        publicNumbers,
        publicLabels,
      };
    }

    if (magGeom === "circular-coil") {
      parts.push(
        svgText(320, 26, "Cross-Section of a Current-Carrying Circular Coil", {
          size: 14,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      const cx = 320;
      const cy = 184;
      // Central axis field line
      parts.push(
        `<line x1="120" y1="${cy}" x2="520" y2="${cy}" stroke="#1d4ed8" stroke-width="2" marker-end="url(#${arrBlue})"/>`,
      );
      // Loops around top wire (cy - 72, into page ⊗) and bottom wire (cy + 72, out of page ⊙)
      for (const r of [24, 48]) {
        parts.push(
          `<circle cx="${cx}" cy="${cy - 72}" r="${r}" fill="none" stroke="#1d4ed8" stroke-width="1.6"/>`,
        );
        parts.push(
          `<circle cx="${cx}" cy="${cy + 72}" r="${r}" fill="none" stroke="#1d4ed8" stroke-width="1.6"/>`,
        );
      }
      // Curved field lines through coil
      parts.push(
        `<path d="M 150 156 C 240 162, 400 162, 490 156" fill="none" stroke="#1d4ed8" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
      );
      parts.push(
        `<path d="M 150 212 C 240 206, 400 206, 490 212" fill="none" stroke="#1d4ed8" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
      );
      // Top and bottom wire cross-sections
      parts.push(
        `<circle cx="${cx}" cy="${cy - 72}" r="11" fill="#fef2f2" stroke="#991b1b" stroke-width="2"/>`,
      );
      parts.push(
        `<line x1="${cx - 5}" y1="${cy - 77}" x2="${cx + 5}" y2="${cy - 67}" stroke="#991b1b" stroke-width="2"/>`,
      );
      parts.push(
        `<line x1="${cx - 5}" y1="${cy - 67}" x2="${cx + 5}" y2="${cy - 77}" stroke="#991b1b" stroke-width="2"/>`,
      );
      parts.push(
        `<circle cx="${cx}" cy="${cy + 72}" r="11" fill="#fef2f2" stroke="#991b1b" stroke-width="2"/>`,
      );
      parts.push(
        `<circle cx="${cx}" cy="${cy + 72}" r="3.8" fill="#991b1b"/>`,
      );
      parts.push(
        svgText(cx + 34, cy - 68, "Top conductor (I into page ⊗)", {
          anchor: "start",
          size: 11,
          fill: "#7f1d1d",
          publicLabels,
        }),
      );
      parts.push(
        svgText(cx + 34, cy + 76, "Bottom conductor (I out of page ⊙)", {
          anchor: "start",
          size: 11,
          fill: "#7f1d1d",
          publicLabels,
        }),
      );
      return {
        visualFamily: "field_map",
        svgMarkup: wrapSvg({
          title: "Magnetic field cross-section through a current-carrying circular coil",
          defs,
          body: parts.join(""),
        }),
        rendererVersion: IB_CDE_RENDERER_VERSION,
        publicNumbers,
        publicLabels,
      };
    }

    // Air-core solenoid
    const omitSolenoidHints = hidden.has("solenoidFieldPattern");
    parts.push(
      svgText(320, 26, "Air-Core Solenoid Carrying Steady Direct Current", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Solenoid dashed core box
    parts.push(
      `<rect x="176" y="132" width="288" height="100" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.4" stroke-dasharray="5 4"/>`,
    );
    if (!omitSolenoidHints) {
      // Uniform parallel interior lines
      for (const yy of [154, 172, 190, 208]) {
        parts.push(
          `<line x1="126" y1="${yy}" x2="516" y2="${yy}" stroke="#1d4ed8" stroke-width="1.7" marker-end="url(#${arrBlue})"/>`,
        );
      }
      // Exterior return arcs
      parts.push(
        `<path d="M 470 150 C 555 72, 85 72, 170 150" fill="none" stroke="#1d4ed8" stroke-width="1.6"/>`,
      );
      parts.push(
        `<path d="M 470 214 C 555 292, 85 292, 170 214" fill="none" stroke="#1d4ed8" stroke-width="1.6"/>`,
      );
      parts.push(
        `<line x1="326" y1="92" x2="312" y2="92" stroke="#1d4ed8" stroke-width="1.9" marker-end="url(#${arrBlue})"/>`,
      );
      parts.push(
        `<line x1="326" y1="272" x2="312" y2="272" stroke="#1d4ed8" stroke-width="1.9" marker-end="url(#${arrBlue})"/>`,
      );
    } else {
      parts.push(
        svgText(320, 186, "Interior region (air core)", {
          size: 12,
          weight: "600",
          fill: "#475569",
          publicLabels,
        }),
      );
    }
    // 7 coil cross sections top (⊗) and bottom (⊙)
    for (let i = 0; i < 7; i += 1) {
      const wx = 196 + i * 41;
      parts.push(
        `<circle cx="${wx}" cy="132" r="9.5" fill="#fef2f2" stroke="#991b1b" stroke-width="1.8"/>`,
      );
      parts.push(
        `<line x1="${wx - 4.5}" y1="127.5" x2="${wx + 4.5}" y2="136.5" stroke="#991b1b" stroke-width="1.8"/>`,
      );
      parts.push(
        `<line x1="${wx - 4.5}" y1="136.5" x2="${wx + 4.5}" y2="127.5" stroke="#991b1b" stroke-width="1.8"/>`,
      );
      parts.push(
        `<circle cx="${wx}" cy="232" r="9.5" fill="#fef2f2" stroke="#991b1b" stroke-width="1.8"/>`,
      );
      parts.push(`<circle cx="${wx}" cy="232" r="3.2" fill="#991b1b"/>`);
    }
    parts.push(
      svgText(
        320,
        336,
        "Top windings: current into page (⊗)   |   Bottom windings: current out of page (⊙)",
        { size: 11, fill: "#334155", publicLabels },
      ),
    );
    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Cross-sectional diagram of a long air-core solenoid carrying steady current",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "dielectric-coulomb") {
    parts.push(
      svgText(320, 26, "Point Charges in a Non-Vacuum Dielectric Medium", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Medium chamber
    parts.push(
      `<rect x="76" y="64" width="488" height="218" rx="14" fill="#f0f9ff" stroke="#0284c7" stroke-width="2"/>`,
    );
    const epsLabel = !hidden.has("relativePermittivity")
      ? `Dielectric medium: ε = εᵣ ε₀   (εᵣ = ${fmtVal(epsR, 3)})`
      : "Dielectric medium: ε = εᵣ ε₀";
    if (!hidden.has("relativePermittivity")) {
      publicNumbers.push(epsR);
    }
    parts.push(
      svgText(320, 94, epsLabel, {
        size: 12,
        weight: "700",
        fill: "#0369a1",
        publicLabels,
      }),
    );

    const x1 = 196;
    const x2 = 444;
    const cy = 180;
    // Separation bracket
    parts.push(
      `<line x1="${x1}" y1="${cy + 48}" x2="${x2}" y2="${cy + 48}" stroke="#334155" stroke-width="1.6" marker-start="url(#${arrBlue})" marker-end="url(#${arrBlue})"/>`,
    );
    if (!hidden.has("separationCm")) {
      publicNumbers.push(sepCm);
      parts.push(
        svgText(320, cy + 68, `r = ${fmtVal(sepCm, 3)} cm`, {
          size: 12,
          weight: "600",
          fill: "#0f172a",
          publicLabels,
        }),
      );
    }
    // Repulsive force arrows
    parts.push(
      `<line x1="${x1 - 24}" y1="${cy}" x2="${x1 - 76}" y2="${cy}" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      `<line x1="${x2 + 24}" y1="${cy}" x2="${x2 + 76}" y2="${cy}" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      svgText(x1 - 50, cy - 12, "F", {
        size: 12.5,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    parts.push(
      svgText(x2 + 50, cy - 12, "F", {
        size: 12.5,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    // Charge circles
    parts.push(
      `<circle cx="${x1}" cy="${cy}" r="20" fill="#fee2e2" stroke="#b91c1c" stroke-width="2.2"/>`,
    );
    parts.push(
      svgText(x1, cy + 5, "+q₁", {
        size: 12.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      `<circle cx="${x2}" cy="${cy}" r="20" fill="#fee2e2" stroke="#b91c1c" stroke-width="2.2"/>`,
    );
    parts.push(
      svgText(x2, cy + 5, "+q₂", {
        size: 12.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    if (!hidden.has("q1MicroC")) {
      publicNumbers.push(q1uC);
      parts.push(
        svgText(x1, cy - 30, `+${fmtVal(q1uC, 3)} μC`, {
          size: 11.5,
          weight: "600",
          fill: "#7f1d1d",
          publicLabels,
        }),
      );
    }
    if (!hidden.has("q2MicroC")) {
      publicNumbers.push(q2uC);
      parts.push(
        svgText(x2, cy - 30, `+${fmtVal(q2uC, 3)} μC`, {
          size: 11.5,
          weight: "600",
          fill: "#7f1d1d",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(320, 326, "Coulomb interaction inside an insulating dielectric medium", {
        size: 11.5,
        fill: "#475569",
        publicLabels,
      }),
    );
    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Two point charges separated inside a dielectric medium of relative permittivity",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "charging-induction") {
    parts.push(
      svgText(320, 26, "Electrostatic Induction and Temporary Earthing (Grounding)", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const stages: Array<{ x: number; title: string; detail: string }> = [
      { x: 112, title: "Step 1: Approach", detail: "Charged rod nearby" },
      { x: 320, title: "Step 2: Earth wire", detail: "Sphere earthed briefly" },
      { x: 528, title: "Step 3: Isolated", detail: "Earth & rod removed" },
    ];
    for (const [idx, st] of stages.entries()) {
      parts.push(
        `<rect x="${st.x - 88}" y="52" width="176" height="252" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>`,
      );
      parts.push(
        svgText(st.x, 76, st.title, {
          size: 12,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      // Sphere on insulating stand
      const sx = st.x + 18;
      const sy = 176;
      parts.push(
        `<rect x="${sx - 7}" y="${sy + 32}" width="14" height="58" fill="#cbd5e1" stroke="#64748b" stroke-width="1.4"/>`,
      );
      parts.push(
        `<rect x="${sx - 24}" y="${sy + 88}" width="48" height="8" rx="3" fill="#94a3b8"/>`,
      );
      parts.push(
        `<circle cx="${sx}" cy="${sy}" r="34" fill="#e2e8f0" stroke="#334155" stroke-width="2"/>`,
      );
      if (idx < 2) {
        // Negatively charged rod on left
        parts.push(
          `<rect x="${st.x - 76}" y="${sy - 11}" width="52" height="22" rx="5" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.8"/>`,
        );
        parts.push(
          svgText(st.x - 50, sy + 4, "− − −", {
            size: 12,
            weight: "700",
            fill: "#1e40af",
            publicLabels,
          }),
        );
      }
      if (idx === 0) {
        parts.push(
          svgText(sx - 18, sy + 4, "+", { size: 13, weight: "700", fill: "#dc2626", publicLabels }),
        );
        parts.push(
          svgText(sx + 18, sy + 4, "−", { size: 14, weight: "700", fill: "#1d4ed8", publicLabels }),
        );
      } else if (idx === 1) {
        parts.push(
          svgText(sx - 18, sy + 4, "+", { size: 13, weight: "700", fill: "#dc2626", publicLabels }),
        );
        // Earth connection on right
        parts.push(
          `<path d="M ${sx + 34} ${sy} L ${sx + 56} ${sy} L ${sx + 56} ${sy + 52}" fill="none" stroke="#0f766e" stroke-width="2"/>`,
        );
        parts.push(
          `<line x1="${sx + 44}" y1="${sy + 52}" x2="${sx + 68}" y2="${sy + 52}" stroke="#0f766e" stroke-width="2"/>`,
        );
        parts.push(
          `<line x1="${sx + 48}" y1="${sy + 58}" x2="${sx + 64}" y2="${sy + 58}" stroke="#0f766e" stroke-width="1.8"/>`,
        );
        parts.push(
          `<line x1="${sx + 52}" y1="${sy + 64}" x2="${sx + 60}" y2="${sy + 64}" stroke="#0f766e" stroke-width="1.6"/>`,
        );
      } else {
        parts.push(
          svgText(sx, sy + 5, "?", { size: 16, weight: "700", fill: "#334155", publicLabels }),
        );
      }
      parts.push(
        svgText(st.x, 290, st.detail, {
          size: 10.5,
          fill: "#475569",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(320, 336, "Metal sphere supported on an insulating stand during electrostatic induction", {
        size: 11,
        fill: "#475569",
        publicLabels,
      }),
    );
    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Three-stage schematic of charging an insulated conducting sphere by induction and earthing",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "conducting-sphere-equipotentials") {
    parts.push(
      svgText(320, 26, "Charged Conducting Sphere: Field Lines & Equipotentials", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const cx = 204;
    const cy = 190;
    const rSph = 52;
    // External equipotentials (increasing spacing)
    for (const rEq of [78, 114, 154]) {
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${rEq}" fill="none" stroke="#0f766e" stroke-width="1.5" stroke-dasharray="6 4"/>`,
      );
    }
    // Radial electric field lines outside sphere
    for (let k = 0; k < 8; k += 1) {
      const ang = (k * Math.PI) / 4;
      const x1 = cx + rSph * Math.cos(ang);
      const y1 = cy + rSph * Math.sin(ang);
      const x2 = cx + 148 * Math.cos(ang);
      const y2 = cy + 148 * Math.sin(ang);
      parts.push(
        `<line x1="${c(x1)}" y1="${c(y1)}" x2="${c(x2)}" y2="${c(y2)}" stroke="#1d4ed8" stroke-width="1.7" marker-end="url(#${arrBlue})"/>`,
      );
    }
    // Conducting sphere shell
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${rSph}" fill="#fff7ed" stroke="#b91c1c" stroke-width="2.6"/>`,
    );
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${rSph - 9}" fill="#ffffff" stroke="#fca5a5" stroke-width="1.1" stroke-dasharray="3 3"/>`,
    );
    // Surface + charges
    for (let k = 0; k < 8; k += 1) {
      const ang = (k * Math.PI) / 4 + Math.PI / 8;
      parts.push(
        svgText(cx + (rSph - 4) * Math.cos(ang), cy + (rSph - 4) * Math.sin(ang) + 4, "+", {
          size: 11,
          weight: "700",
          fill: "#b91c1c",
          publicLabels,
        }),
      );
    }
    // Radius R callout
    parts.push(
      `<line x1="${cx}" y1="${cy}" x2="${cx + rSph}" y2="${cy}" stroke="#0f172a" stroke-width="1.4"/>`,
    );
    parts.push(
      svgText(cx + 22, cy - 6, "R", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Right side: symbolic V(r) and E(r) profile graphs
    const gx = 412;
    const gw = 192;
    // Top graph: V(r)
    const gy1 = 64;
    const gh1 = 104;
    parts.push(
      `<rect x="${gx}" y="${gy1}" width="${gw}" height="${gh1}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>`,
    );
    parts.push(
      `<line x1="${gx + 22}" y1="${gy1 + gh1 - 18}" x2="${gx + gw - 10}" y2="${gy1 + gh1 - 18}" stroke="#334155" stroke-width="1.3"/>`,
    );
    parts.push(
      `<line x1="${gx + 22}" y1="${gy1 + 12}" x2="${gx + 22}" y2="${gy1 + gh1 - 18}" stroke="#334155" stroke-width="1.3"/>`,
    );
    const rX = gx + 70;
    const vTopY = gy1 + 26;
    const vBaseY = gy1 + gh1 - 18;
    const vPts: Array<[number, number]> = [
      [gx + 22, vTopY],
      [rX, vTopY],
    ];
    for (let i = 1; i <= 24; i += 1) {
      const frac = i / 24;
      const rr = 1 + frac * 2.4;
      vPts.push([rX + frac * (gw - 88), vBaseY - (vBaseY - vTopY) / rr]);
    }
    parts.push(
      `<path d="${buildPolylinePath(vPts)}" fill="none" stroke="#0f766e" stroke-width="2.2"/>`,
    );
    parts.push(
      `<line x1="${rX}" y1="${vTopY}" x2="${rX}" y2="${vBaseY}" stroke="#94a3b8" stroke-width="1.1" stroke-dasharray="3 3"/>`,
    );
    parts.push(
      svgText(rX, vBaseY + 13, "R", { size: 10.5, weight: "600", fill: "#334155", publicLabels }),
    );
    parts.push(
      svgText(gx + 10, gy1 + 24, "V", { size: 11, weight: "700", fill: "#0f766e", publicLabels }),
    );
    parts.push(
      svgText(gx + gw - 14, vBaseY + 13, "r", { size: 10.5, fill: "#334155", publicLabels }),
    );

    // Bottom graph: E(r)
    const gy2 = 192;
    const gh2 = 104;
    parts.push(
      `<rect x="${gx}" y="${gy2}" width="${gw}" height="${gh2}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>`,
    );
    parts.push(
      `<line x1="${gx + 22}" y1="${gy2 + gh2 - 18}" x2="${gx + gw - 10}" y2="${gy2 + gh2 - 18}" stroke="#334155" stroke-width="1.3"/>`,
    );
    parts.push(
      `<line x1="${gx + 22}" y1="${gy2 + 12}" x2="${gx + 22}" y2="${gy2 + gh2 - 18}" stroke="#334155" stroke-width="1.3"/>`,
    );
    const eTopY = gy2 + 24;
    const eBaseY = gy2 + gh2 - 18;
    parts.push(
      `<line x1="${gx + 22}" y1="${eBaseY}" x2="${rX}" y2="${eBaseY}" stroke="#1d4ed8" stroke-width="2.5"/>`,
    );
    const ePts: Array<[number, number]> = [];
    for (let i = 0; i <= 24; i += 1) {
      const frac = i / 24;
      const rr = 1 + frac * 2.4;
      ePts.push([rX + frac * (gw - 88), eBaseY - (eBaseY - eTopY) / (rr * rr)]);
    }
    parts.push(
      `<path d="${buildPolylinePath(ePts)}" fill="none" stroke="#1d4ed8" stroke-width="2.2"/>`,
    );
    parts.push(
      `<line x1="${rX}" y1="${eTopY}" x2="${rX}" y2="${eBaseY}" stroke="#94a3b8" stroke-width="1.1" stroke-dasharray="3 3"/>`,
    );
    parts.push(
      svgText(rX, eBaseY + 13, "R", { size: 10.5, weight: "600", fill: "#334155", publicLabels }),
    );
    parts.push(
      svgText(gx + 10, gy2 + 24, "E", { size: 11, weight: "700", fill: "#1d4ed8", publicLabels }),
    );
    parts.push(
      svgText(gx + gw - 14, eBaseY + 13, "r", { size: 10.5, fill: "#334155", publicLabels }),
    );

    const footer: string[] = [];
    if (!hidden.has("sphereChargeNanoC")) {
      publicNumbers.push(qSphereNc);
      footer.push(`Q = +${fmtVal(qSphereNc, 3)} nC`);
    }
    if (!hidden.has("sphereRadiusCm")) {
      publicNumbers.push(rSphereCm);
      footer.push(`R = ${fmtVal(rSphereCm, 3)} cm`);
    }
    if (!hidden.has("testRadiusCm") && !hidden.has("sphereInteriorPotentialV")) {
      publicNumbers.push(rTestCm);
      footer.push(`r (external) = ${fmtVal(rTestCm, 3)} cm`);
    }
    if (footer.length > 0) {
      parts.push(
        svgText(320, 338, footer.join("   |   "), {
          size: 11,
          weight: "600",
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Electric field lines, equipotentials, and radial profiles for a charged conducting sphere",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "parallel-plates-fringing") {
    parts.push(
      svgText(320, 26, "Oppositely Charged Parallel Plates Including Edge Effects", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const px0 = 152;
    const pw = 336;
    const yTop = 86;
    const yBot = 266;
    // Uniform interior field lines
    for (let i = 1; i <= 7; i += 1) {
      const lx = px0 + (i / 8) * pw;
      parts.push(
        `<line x1="${c(lx)}" y1="${yTop + 10}" x2="${c(lx)}" y2="${yBot - 10}" stroke="#1d4ed8" stroke-width="1.7" marker-end="url(#${arrBlue})"/>`,
      );
    }
    // Bulging edge (fringing) field lines on left and right
    parts.push(
      `<path d="M ${px0 + 10} ${yTop + 10} C ${px0 - 26} ${yTop + 62}, ${px0 - 26} ${yBot - 62}, ${px0 + 10} ${yBot - 10}" fill="none" stroke="#1d4ed8" stroke-width="1.7" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      `<path d="M ${px0 + 2} ${yTop + 6} C ${px0 - 64} ${yTop + 54}, ${px0 - 64} ${yBot - 54}, ${px0 + 2} ${yBot - 6}" fill="none" stroke="#1d4ed8" stroke-width="1.5" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      `<path d="M ${px0 + pw - 10} ${yTop + 10} C ${px0 + pw + 26} ${yTop + 62}, ${px0 + pw + 26} ${yBot - 62}, ${px0 + pw - 10} ${yBot - 10}" fill="none" stroke="#1d4ed8" stroke-width="1.7" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      `<path d="M ${px0 + pw - 2} ${yTop + 6} C ${px0 + pw + 64} ${yTop + 54}, ${px0 + pw + 64} ${yBot - 54}, ${px0 + pw - 2} ${yBot - 6}" fill="none" stroke="#1d4ed8" stroke-width="1.5" marker-end="url(#${arrBlue})"/>`,
    );

    // Equipotential surfaces (evenly spaced inside, curving slightly near edges)
    for (const frac of [0.25, 0.5, 0.75]) {
      const yy = yTop + frac * (yBot - yTop);
      const bend = (frac - 0.5) * 34;
      parts.push(
        `<path d="M ${px0 - 50} ${c(yy - bend)} Q ${px0 - 10} ${c(yy)} ${px0 + 18} ${c(yy)} L ${px0 + pw - 18} ${c(yy)} Q ${px0 + pw + 10} ${c(yy)} ${px0 + pw + 50} ${c(yy - bend)}" fill="none" stroke="#0f766e" stroke-width="1.5" stroke-dasharray="6 4"/>`,
      );
    }

    // Plates
    parts.push(
      `<rect x="${px0}" y="${yTop - 8}" width="${pw}" height="16" rx="3" fill="#fee2e2" stroke="#b91c1c" stroke-width="2"/>`,
    );
    parts.push(
      `<rect x="${px0}" y="${yBot - 8}" width="${pw}" height="16" rx="3" fill="#dbeafe" stroke="#1e40af" stroke-width="2"/>`,
    );
    const topLabel = !hidden.has("plateVoltageV")
      ? `Positive plate (+${fmtVal(vPlate, 3)} V)`
      : "Positive plate (+V)";
    if (!hidden.has("plateVoltageV")) {
      publicNumbers.push(vPlate);
    }
    parts.push(
      svgText(320, yTop - 16, topLabel, {
        size: 11.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(320, yBot + 24, "Negative / earthed plate (0 V)", {
        size: 11.5,
        weight: "700",
        fill: "#1e40af",
        publicLabels,
      }),
    );
    if (!hidden.has("plateSeparationMm")) {
      publicNumbers.push(dPlateMm);
      parts.push(
        svgText(582, 180, `d = ${fmtVal(dPlateMm, 3)} mm`, {
          anchor: "end",
          size: 11.5,
          weight: "600",
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(320, 336, "Solid blue: electric field lines   |   Dashed teal: equipotential surfaces", {
        size: 11,
        fill: "#475569",
        publicLabels,
      }),
    );
    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Parallel plates showing uniform central electric field, equipotentials, and curved edge field lines",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // four-point-charges equipotential map
  parts.push(
    svgText(320, 26, "Equipotential Map for Four Point Charges on a Square", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  const cx = 320;
  const cy = 186;
  const halfSide = 68;
  const corners: Array<{ x: number; y: number; sign: 1 | -1 }> = [
    { x: cx - halfSide, y: cy - halfSide, sign: 1 },
    { x: cx + halfSide, y: cy - halfSide, sign: quadPat === "all-positive" ? 1 : -1 },
    { x: cx + halfSide, y: cy + halfSide, sign: 1 },
    { x: cx - halfSide, y: cy + halfSide, sign: quadPat === "all-positive" ? 1 : -1 },
  ];

  // Square geometry dashed outline + diagonals to centre P
  parts.push(
    `<rect x="${cx - halfSide}" y="${cy - halfSide}" width="${2 * halfSide}" height="${2 * halfSide}" fill="none" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="4 4"/>`,
  );
  parts.push(
    `<line x1="${cx - halfSide}" y1="${cy - halfSide}" x2="${cx + halfSide}" y2="${cy + halfSide}" stroke="#cbd5e1" stroke-width="1.1"/>`,
  );
  parts.push(
    `<line x1="${cx + halfSide}" y1="${cy - halfSide}" x2="${cx - halfSide}" y2="${cy + halfSide}" stroke="#cbd5e1" stroke-width="1.1"/>`,
  );

  // Equipotential contours around each corner charge + outer envelope / nodal axes
  for (const ch of corners) {
    const col = ch.sign > 0 ? "#0f766e" : "#7c3aed";
    parts.push(
      `<circle cx="${ch.x}" cy="${ch.y}" r="24" fill="none" stroke="${col}" stroke-width="1.4" stroke-dasharray="5 3"/>`,
    );
    parts.push(
      `<circle cx="${ch.x}" cy="${ch.y}" r="42" fill="none" stroke="${col}" stroke-width="1.3" stroke-dasharray="5 3"/>`,
    );
  }
  if (quadPat === "all-positive") {
    parts.push(
      `<rect x="${cx - 126}" y="${cy - 126}" width="252" height="252" rx="84" fill="none" stroke="#0f766e" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
  } else {
    // Zero-potential perpendicular symmetry planes
    parts.push(
      `<line x1="${cx}" y1="54" x2="${cx}" y2="318" stroke="#475569" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
    parts.push(
      `<line x1="168" y1="${cy}" x2="472" y2="${cy}" stroke="#475569" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
  }

  // Centre marker P
  parts.push(`<circle cx="${cx}" cy="${cy}" r="4.5" fill="#0f172a"/>`);
  parts.push(
    svgText(cx + 12, cy - 8, "P", {
      anchor: "start",
      size: 12,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Corner charge circles
  for (const ch of corners) {
    const isPos = ch.sign > 0;
    parts.push(
      `<circle cx="${ch.x}" cy="${ch.y}" r="14" fill="${isPos ? "#fee2e2" : "#dbeafe"}" stroke="${isPos ? "#b91c1c" : "#1d4ed8"}" stroke-width="2"/>`,
    );
    parts.push(
      svgText(ch.x, ch.y + 4.5, isPos ? "+q" : "−q", {
        size: 11.5,
        weight: "700",
        fill: isPos ? "#991b1b" : "#1e3a8a",
        publicLabels,
      }),
    );
  }

  const footer: string[] = [];
  if (!hidden.has("quadChargeNanoC")) {
    publicNumbers.push(qQuadNc);
    footer.push(`|q| = ${fmtVal(qQuadNc, 3)} nC`);
  }
  if (!hidden.has("quadHalfDiagCm")) {
    publicNumbers.push(dQuadCm);
    footer.push(`Corner-to-centre distance r = ${fmtVal(dQuadCm, 3)} cm`);
  }
  if (footer.length > 0) {
    parts.push(
      svgText(320, 342, footer.join("   |   "), {
        size: 11,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  return {
    visualFamily: "field_map",
    svgMarkup: wrapSvg({
      title: "Equipotential contour diagram for four point charges arranged on a square",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  3. ib-d3-wire-force-parallel-wires (D.3 SL — EM & Induction)              */
/* ========================================================================== */

type D3Mode = "angled-conductor" | "parallel-wires" | "angled-charge-lorentz";

function validateD3Forces(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-d3-wire-force-parallel-wires", issues);
  if (
    spec.mode !== "angled-conductor" &&
    spec.mode !== "parallel-wires" &&
    spec.mode !== "angled-charge-lorentz"
  ) {
    issues.push(
      'mode must be "angled-conductor", "parallel-wires", or "angled-charge-lorentz"',
    );
  }
  if (!inRange(spec.bFieldT, 0.05, 1.8)) {
    issues.push("bFieldT must be in [0.05, 1.8] T");
  }
  if (!inRange(spec.current1A, 1.5, 25)) {
    issues.push("current1A must be in [1.5, 25] A");
  }
  if (!inRange(spec.current2A, 1.5, 25)) {
    issues.push("current2A must be in [1.5, 25] A");
  }
  if (!inRange(spec.wireLengthM, 0.15, 2.5)) {
    issues.push("wireLengthM must be in [0.15, 2.5] m");
  }
  if (!inRange(spec.angleDeg, 20, 90)) {
    issues.push("angleDeg must be in [20, 90] deg");
  }
  if (!inRange(spec.wireSeparationCm, 1.5, 20)) {
    issues.push("wireSeparationCm must be in [1.5, 20] cm");
  }
  if (typeof spec.sameDirection !== "boolean") {
    issues.push("sameDirection must be a boolean");
  }
  if (!inRange(spec.particleSpeedMs, 1.0e5, 8.0e6)) {
    issues.push("particleSpeedMs must be in [1.0e5, 8.0e6] m s^-1");
  }
  if (!isIntInRange(spec.chargeMultipleE, 1, 2)) {
    issues.push("chargeMultipleE must be integer 1 or 2");
  }
  return { valid: issues.length === 0, issues };
}

function solveD3Forces(spec: Record<string, unknown>): DomainSolveOutput {
  const bT = spec.bFieldT as number;
  const i1 = spec.current1A as number;
  const i2 = spec.current2A as number;
  const lenM = spec.wireLengthM as number;
  const thetaDeg = spec.angleDeg as number;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const rCm = spec.wireSeparationCm as number;
  const rM = rCm * 1e-2;
  const sameDir = spec.sameDirection as boolean;
  const vMs = spec.particleSpeedMs as number;
  const zE = spec.chargeMultipleE as number;

  const wireForceN = bT * i1 * lenM * Math.sin(thetaRad);
  const wireMaxForceN = bT * i1 * lenM;
  const bFromWire1AtWire2T = (IB_CDE_MU_0 * i1) / (2 * Math.PI * rM);
  const forcePerLengthNPerM =
    (IB_CDE_MU_0 * i1 * i2) / (2 * Math.PI * rM);
  const parallelWireTotalForceN = forcePerLengthNPerM * lenM;

  const b1Mid = (IB_CDE_MU_0 * i1) / (Math.PI * rM);
  const b2Mid = (IB_CDE_MU_0 * i2) / (Math.PI * rM);
  const midpointBFieldT = sameDir ? Math.abs(b1Mid - b2Mid) : b1Mid + b2Mid;

  const qC = zE * IB_CDE_ELEMENTARY_CHARGE_C;
  const lorentzForceN = qC * vMs * bT * Math.sin(thetaRad);
  const lorentzForcePn = lorentzForceN * 1e12;
  const vPerpMs = vMs * Math.sin(thetaRad);
  const vParallelMs = vMs * Math.cos(thetaRad);

  const quantities: VerifiedQuantityMap = {
    bFieldT: bT,
    current1A: i1,
    current2A: i2,
    wireLengthM: lenM,
    angleDeg: thetaDeg,
    wireSeparationCm: rCm,
    particleSpeedMs: vMs,
    chargeMultipleE: zE,
    wireForceN,
    wireMaxForceN,
    bFromWire1AtWire2T,
    forcePerLengthNPerM,
    parallelWireTotalForceN,
    midpointBFieldT,
    lorentzForceN,
    lorentzForcePn,
    vPerpMs,
    vParallelMs,
    parallelWireInteraction: sameDir
      ? "attractive magnetic force because the currents flow in the same direction"
      : "repulsive magnetic force because the currents flow in opposite directions",
    parallelWireNewton3:
      "equal in magnitude and opposite in direction on both wires regardless of unequal currents",
    zeroMagneticWorkReason:
      "magnetic force is always perpendicular to velocity so it does zero work and kinetic energy remains constant",
    angledWireZeroForceCondition:
      "zero magnetic force when the conductor runs parallel or antiparallel to the magnetic field",
    midplaneSuperposition: sameDir
      ? "magnetic fields from the two parallel currents act in opposite directions at the midpoint"
      : "magnetic fields from the two opposite currents act in the same direction and reinforce at the midpoint",
  };

  return {
    solverId: "sixthphysics/ib-d3-forces/1.0.0",
    quantities,
    publicNumbers: [bT, i1, i2, lenM, thetaDeg, rCm, vMs, zE],
  };
}

function renderD3ForcesSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as D3Mode;
  const bT = spec.bFieldT as number;
  const i1 = spec.current1A as number;
  const i2 = spec.current2A as number;
  const lenM = spec.wireLengthM as number;
  const thetaDeg = spec.angleDeg as number;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const rCm = spec.wireSeparationCm as number;
  const sameDir = spec.sameDirection as boolean;
  const vMs = spec.particleSpeedMs as number;
  const zE = spec.chargeMultipleE as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  const arrBlue = safeMarkerId("d3-b", options);
  const arrRed = safeMarkerId("d3-r", options);
  const arrTeal = safeMarkerId("d3-t", options);
  const defs = [
    arrowMarkerDef(arrBlue, "#1d4ed8"),
    arrowMarkerDef(arrRed, "#dc2626"),
    arrowMarkerDef(arrTeal, "#0f766e"),
  ].join("");
  const parts: string[] = [];

  if (mode === "angled-conductor") {
    parts.push(
      svgText(320, 26, "Current-Carrying Conductor at an Angle in a Uniform Magnetic Field", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Uniform horizontal B field lines
    for (const yy of [84, 134, 184, 234, 284]) {
      parts.push(
        `<line x1="74" y1="${yy}" x2="566" y2="${yy}" stroke="#93c5fd" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
      );
    }
    const bLbl = !hidden.has("bFieldT") ? `B = ${fmtVal(bT, 3)} T` : "B";
    if (!hidden.has("bFieldT")) publicNumbers.push(bT);
    parts.push(
      svgText(554, 70, bLbl, {
        anchor: "end",
        size: 12,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );

    // Angled wire centred at (320, 184)
    const cx = 320;
    const cy = 184;
    const halfL = 108;
    const dx = halfL * Math.cos(thetaRad);
    const dy = -halfL * Math.sin(thetaRad);
    parts.push(
      `<line x1="${c(cx - dx)}" y1="${c(cy - dy)}" x2="${c(cx + dx)}" y2="${c(cy + dy)}" stroke="#b45309" stroke-width="7" stroke-linecap="round"/>`,
    );
    parts.push(
      `<line x1="${c(cx - 0.5 * dx)}" y1="${c(cy - 0.5 * dy)}" x2="${c(cx + 0.55 * dx)}" y2="${c(cy + 0.55 * dy)}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
    );

    // Angle arc
    const arcR = 46;
    const ax = cx + arcR * Math.cos(thetaRad);
    const ay = cy - arcR * Math.sin(thetaRad);
    parts.push(
      `<path d="M ${c(cx + arcR)} ${cy} A ${arcR} ${arcR} 0 0 0 ${c(ax)} ${c(ay)}" fill="none" stroke="#0f172a" stroke-width="1.6"/>`,
    );
    const angLbl = !hidden.has("angleDeg") ? `θ = ${fmtVal(thetaDeg, 3)}°` : "θ";
    if (!hidden.has("angleDeg")) publicNumbers.push(thetaDeg);
    parts.push(
      svgText(cx + 62, cy - 16, angLbl, {
        anchor: "start",
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    const footer: string[] = [];
    if (!hidden.has("current1A")) {
      publicNumbers.push(i1);
      footer.push(`Current I = ${fmtVal(i1, 3)} A`);
    }
    if (!hidden.has("wireLengthM")) {
      publicNumbers.push(lenM);
      footer.push(`Conductor length L = ${fmtVal(lenM, 3)} m`);
    }
    if (footer.length > 0) {
      parts.push(
        svgText(320, 338, footer.join("   |   "), {
          size: 11.5,
          weight: "600",
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    return {
      visualFamily: "em_schematic",
      svgMarkup: wrapSvg({
        title: "Straight current-carrying conductor placed at an angle to a uniform magnetic field",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "parallel-wires") {
    const hideInteraction =
      hidden.has("parallelWireInteraction") ||
      hidden.has("midplaneSuperposition");
    parts.push(
      svgText(320, 26, "Two Long Parallel Current-Carrying Conductors", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const y1 = 122;
    const y2 = 242;
    // Wire 1 (top) and Wire 2 (bottom)
    parts.push(
      `<line x1="88" y1="${y1}" x2="552" y2="${y1}" stroke="#b45309" stroke-width="6" stroke-linecap="round"/>`,
    );
    parts.push(
      `<line x1="88" y1="${y2}" x2="552" y2="${y2}" stroke="#b45309" stroke-width="6" stroke-linecap="round"/>`,
    );
    // Current arrows
    parts.push(
      `<line x1="216" y1="${y1 - 16}" x2="326" y2="${y1 - 16}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
    );
    if (sameDir) {
      parts.push(
        `<line x1="216" y1="${y2 + 16}" x2="326" y2="${y2 + 16}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
      );
    } else {
      parts.push(
        `<line x1="326" y1="${y2 + 16}" x2="216" y2="${y2 + 16}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
      );
    }

    const i1Lbl = !hidden.has("current1A")
      ? `Wire 1: I₁ = ${fmtVal(i1, 3)} A`
      : "Wire 1: I₁";
    const i2Lbl = !hidden.has("current2A")
      ? `Wire 2: I₂ = ${fmtVal(i2, 3)} A`
      : "Wire 2: I₂";
    if (!hidden.has("current1A")) publicNumbers.push(i1);
    if (!hidden.has("current2A")) publicNumbers.push(i2);

    parts.push(
      svgText(272, y1 - 26, i1Lbl, {
        size: 11.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(272, y2 + 38, i2Lbl, {
        size: 11.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );

    // Midpoint marker M
    const yMid = (y1 + y2) / 2;
    parts.push(`<circle cx="320" cy="${yMid}" r="3.8" fill="#0f766e"/>`);
    parts.push(
      svgText(334, yMid + 4, "M (midpoint)", {
        anchor: "start",
        size: 10.5,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );

    // Dashed perspective B-loop around Wire 1
    parts.push(
      `<ellipse cx="152" cy="${y1}" rx="18" ry="42" fill="none" stroke="#1d4ed8" stroke-width="1.5" stroke-dasharray="4 3"/>`,
    );
    parts.push(
      svgText(120, y1 - 32, "B₁", {
        size: 11,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );

    // Separation bracket r
    parts.push(
      `<line x1="484" y1="${y1 + 6}" x2="484" y2="${y2 - 6}" stroke="#334155" stroke-width="1.6" marker-start="url(#${arrBlue})" marker-end="url(#${arrBlue})"/>`,
    );
    const rLbl = !hidden.has("wireSeparationCm")
      ? `r = ${fmtVal(rCm, 3)} cm`
      : "r";
    if (!hidden.has("wireSeparationCm")) publicNumbers.push(rCm);
    parts.push(
      svgText(496, yMid + 4, rLbl, {
        anchor: "start",
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    if (!hideInteraction) {
      const f1yEnd = sameDir ? y1 + 36 : y1 - 36;
      const f2yEnd = sameDir ? y2 - 36 : y2 + 36;
      parts.push(
        `<line x1="418" y1="${y1}" x2="418" y2="${f1yEnd}" stroke="#0f766e" stroke-width="2.2" marker-end="url(#${arrTeal})"/>`,
      );
      parts.push(
        `<line x1="418" y1="${y2}" x2="418" y2="${f2yEnd}" stroke="#0f766e" stroke-width="2.2" marker-end="url(#${arrTeal})"/>`,
      );
      parts.push(
        svgText(432, (y1 + f1yEnd) / 2 + 4, "F", {
          anchor: "start",
          size: 11.5,
          weight: "700",
          fill: "#0f766e",
          publicLabels,
        }),
      );
      parts.push(
        svgText(432, (y2 + f2yEnd) / 2 + 4, "F", {
          anchor: "start",
          size: 11.5,
          weight: "700",
          fill: "#0f766e",
          publicLabels,
        }),
      );
    }

    parts.push(
      svgText(
        320,
        340,
        sameDir
          ? "Parallel currents in the same direction in air"
          : "Parallel currents in opposite directions in air",
        { size: 11, fill: "#475569", publicLabels },
      ),
    );
    return {
      visualFamily: "em_schematic",
      svgMarkup: wrapSvg({
        title: "Two long parallel conductors carrying steady electric currents separated by distance r",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // angled-charge-lorentz
  parts.push(
    svgText(320, 26, "Charged Particle Entering a Uniform Magnetic Field at Angle θ", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  for (const yy of [86, 136, 186, 236, 286]) {
    parts.push(
      `<line x1="76" y1="${yy}" x2="564" y2="${yy}" stroke="#93c5fd" stroke-width="1.8" marker-end="url(#${arrBlue})"/>`,
    );
  }
  const bLbl = !hidden.has("bFieldT") ? `B = ${fmtVal(bT, 3)} T` : "B";
  if (!hidden.has("bFieldT")) publicNumbers.push(bT);
  parts.push(
    svgText(554, 72, bLbl, {
      anchor: "end",
      size: 12,
      weight: "700",
      fill: "#1d4ed8",
      publicLabels,
    }),
  );

  const px = 224;
  const py = 236;
  const vLen = 136;
  const vx = px + vLen * Math.cos(thetaRad);
  const vy = py - vLen * Math.sin(thetaRad);

  // Dashed components v_parallel and v_perp
  parts.push(
    `<line x1="${px}" y1="${py}" x2="${c(vx)}" y2="${py}" stroke="#64748b" stroke-width="1.4" stroke-dasharray="4 3"/>`,
  );
  parts.push(
    `<line x1="${c(vx)}" y1="${py}" x2="${c(vx)}" y2="${c(vy)}" stroke="#64748b" stroke-width="1.4" stroke-dasharray="4 3"/>`,
  );
  // Velocity vector
  parts.push(
    `<line x1="${px}" y1="${py}" x2="${c(vx)}" y2="${c(vy)}" stroke="#dc2626" stroke-width="2.6" marker-end="url(#${arrRed})"/>`,
  );
  // Particle circle
  parts.push(
    `<circle cx="${px}" cy="${py}" r="12" fill="#fee2e2" stroke="#b91c1c" stroke-width="2"/>`,
  );
  parts.push(
    svgText(px, py + 4, zE === 2 ? "+2e" : "+e", {
      size: 10.5,
      weight: "700",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  // Angle arc
  const arcR = 44;
  parts.push(
    `<path d="M ${px + arcR} ${py} A ${arcR} ${arcR} 0 0 0 ${c(px + arcR * Math.cos(thetaRad))} ${c(py - arcR * Math.sin(thetaRad))}" fill="none" stroke="#0f172a" stroke-width="1.6"/>`,
  );
  const angLbl = !hidden.has("angleDeg") ? `θ = ${fmtVal(thetaDeg, 3)}°` : "θ";
  if (!hidden.has("angleDeg")) publicNumbers.push(thetaDeg);
  parts.push(
    svgText(px + 56, py - 10, angLbl, {
      anchor: "start",
      size: 11.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  const vLbl = !hidden.has("particleSpeedMs")
    ? `v = ${fmtVal(vMs, 3)} m s⁻¹`
    : "v";
  if (!hidden.has("particleSpeedMs")) publicNumbers.push(vMs);
  parts.push(
    svgText(vx + 8, vy + 4, vLbl, {
      anchor: "start",
      size: 11.5,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );
  parts.push(
    svgText(320, 338, "Positive charge entering a uniform static magnetic field", {
      size: 11,
      fill: "#475569",
      publicLabels,
    }),
  );

  return {
    visualFamily: "em_schematic",
    svgMarkup: wrapSvg({
      title: "Charged particle velocity vector entering a uniform magnetic field at an angle",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  4. ib-e2-compton-scattering-duality (E.2 HL — Quantum & Nuclear)          */
/* ========================================================================== */

type E2Mode = "compton-collision" | "de-broglie-diffraction";

function validateE2Compton(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-e2-compton-scattering-duality", issues);
  if (
    spec.mode !== "compton-collision" &&
    spec.mode !== "de-broglie-diffraction"
  ) {
    issues.push('mode must be "compton-collision" or "de-broglie-diffraction"');
  }
  if (!inRange(spec.incidentWavelengthPm, 15, 120)) {
    issues.push("incidentWavelengthPm must be in [15, 120] pm");
  }
  if (!inRange(spec.scatterAngleDeg, 30, 180)) {
    issues.push("scatterAngleDeg must be in [30, 180] deg");
  }
  if (!inRange(spec.acceleratingVoltageV, 400, 6000)) {
    issues.push("acceleratingVoltageV must be in [400, 6000] V");
  }
  if (!inRange(spec.apertureOrSpacingNm, 0.12, 0.4)) {
    issues.push("apertureOrSpacingNm must be in [0.12, 0.40] nm");
  }
  if (!inRange(spec.screenDistanceM, 0.12, 0.3)) {
    issues.push("screenDistanceM must be in [0.12, 0.30] m");
  }
  return { valid: issues.length === 0, issues };
}

function solveE2Compton(spec: Record<string, unknown>): DomainSolveOutput {
  const lamIPm = spec.incidentWavelengthPm as number;
  const thetaDeg = spec.scatterAngleDeg as number;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const vAcc = spec.acceleratingVoltageV as number;
  const bNm = spec.apertureOrSpacingNm as number;
  const screenM = spec.screenDistanceM as number;

  const comptonWavelengthM =
    IB_CDE_PLANCK_JS / (IB_CDE_ELECTRON_MASS_KG * IB_CDE_SPEED_OF_LIGHT_MS);
  const comptonWavelengthPm = comptonWavelengthM * 1e12;
  const deltaLambdaPm = comptonWavelengthPm * (1 - Math.cos(thetaRad));
  const scatteredWavelengthPm = lamIPm + deltaLambdaPm;

  const hc = IB_CDE_PLANCK_JS * IB_CDE_SPEED_OF_LIGHT_MS;
  const incidentPhotonEnergyJ = hc / (lamIPm * 1e-12);
  const scatteredPhotonEnergyJ = hc / (scatteredWavelengthPm * 1e-12);
  const incidentPhotonEnergyKev =
    incidentPhotonEnergyJ / (IB_CDE_ELEMENTARY_CHARGE_C * 1e3);
  const scatteredPhotonEnergyKev =
    scatteredPhotonEnergyJ / (IB_CDE_ELEMENTARY_CHARGE_C * 1e3);
  const recoilElectronKeJ = incidentPhotonEnergyJ - scatteredPhotonEnergyJ;
  const recoilElectronKeKev = incidentPhotonEnergyKev - scatteredPhotonEnergyKev;
  const incidentPhotonMomentumNs = IB_CDE_PLANCK_JS / (lamIPm * 1e-12);

  const electronMomentumNs = Math.sqrt(
    2 * IB_CDE_ELECTRON_MASS_KG * IB_CDE_ELEMENTARY_CHARGE_C * vAcc,
  );
  const deBroglieWavelengthM = IB_CDE_PLANCK_JS / electronMomentumNs;
  const deBroglieWavelengthPm = deBroglieWavelengthM * 1e12;
  const firstMinAngleRad = deBroglieWavelengthM / (bNm * 1e-9);
  const firstMinAngleDeg = (firstMinAngleRad * 180) / Math.PI;
  const firstMinRadiusMm = screenM * Math.tan(firstMinAngleRad) * 1e3;

  const quantities: VerifiedQuantityMap = {
    incidentWavelengthPm: lamIPm,
    scatterAngleDeg: thetaDeg,
    acceleratingVoltageV: vAcc,
    apertureOrSpacingNm: bNm,
    screenDistanceM: screenM,
    comptonWavelengthPm,
    deltaLambdaPm,
    scatteredWavelengthPm,
    incidentPhotonEnergyKev,
    scatteredPhotonEnergyKev,
    recoilElectronKeKev,
    recoilElectronKeJ,
    incidentPhotonMomentumNs,
    electronMomentumNs,
    deBroglieWavelengthPm,
    firstMinAngleRad,
    firstMinAngleDeg,
    firstMinRadiusMm,
    comptonWavelengthShiftRule:
      "scattered photon always has a longer wavelength and lower energy because kinetic energy is transferred to the recoil electron",
    comptonVsPhotoelectricEvidence:
      "Compton scattering proves photons carry quantized momentum as well as energy in elastic collisions with electrons",
    comptonMaxShiftAngle:
      "maximum wavelength shift occurs at backscattering of 180 degrees and is independent of the incident photon wavelength",
    deBroglieMinimumShift:
      "increasing accelerating potential shortens the de Broglie wavelength and shifts the diffraction minimum to a smaller angle",
    particleDiffractionEvidence:
      "concentric diffraction rings and intensity minima provide direct experimental evidence for the wave nature of matter",
  };

  return {
    solverId: "sixthphysics/ib-e2-compton/1.0.0",
    quantities,
    publicNumbers: [lamIPm, thetaDeg, vAcc, bNm, screenM],
  };
}

function renderE2ComptonSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as E2Mode;
  const lamIPm = spec.incidentWavelengthPm as number;
  const thetaDeg = spec.scatterAngleDeg as number;
  const vAcc = spec.acceleratingVoltageV as number;
  const bNm = spec.apertureOrSpacingNm as number;
  const screenM = spec.screenDistanceM as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  const arrBlue = safeMarkerId("e2-b", options);
  const arrRed = safeMarkerId("e2-r", options);
  const arrTeal = safeMarkerId("e2-t", options);
  const defs = [
    arrowMarkerDef(arrBlue, "#1d4ed8"),
    arrowMarkerDef(arrRed, "#dc2626"),
    arrowMarkerDef(arrTeal, "#0f766e"),
  ].join("");
  const parts: string[] = [];

  if (mode === "compton-collision") {
    parts.push(
      svgText(320, 26, "Compton Scattering of an X-Ray Photon by a Stationary Electron", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    const ox = 296;
    const oy = 186;
    // Reference axis
    parts.push(
      `<line x1="78" y1="${oy}" x2="564" y2="${oy}" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="5 4"/>`,
    );

    // Incident wavy photon
    parts.push(
      `<path d="${buildWavyRayPath(84, oy, ox - 18, oy, 7, 7)}" fill="none" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#${arrBlue})"/>`,
    );
    const incLbl = !hidden.has("incidentWavelengthPm")
      ? `Incident X-ray  λᵢ = ${fmtVal(lamIPm, 3)} pm`
      : "Incident X-ray photon λᵢ";
    if (!hidden.has("incidentWavelengthPm")) publicNumbers.push(lamIPm);
    parts.push(
      svgText(178, oy - 22, incLbl, {
        size: 11.5,
        weight: "700",
        fill: "#1e40af",
        publicLabels,
      }),
    );

    // Target stationary electron
    parts.push(
      `<circle cx="${ox}" cy="${oy}" r="11" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>`,
    );
    parts.push(
      svgText(ox, oy + 4, "e⁻", {
        size: 11,
        weight: "700",
        fill: "#92400e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(ox, oy + 26, "Initially at rest", {
        size: 10,
        fill: "#64748b",
        publicLabels,
      }),
    );

    // Scattered photon direction (cap visual angle so 180 deg backscattering is clear above axis)
    const visThetaRad =
      thetaDeg >= 170
        ? (166 * Math.PI) / 180
        : (thetaDeg * Math.PI) / 180;
    const scLen = 166;
    const sx = ox + scLen * Math.cos(visThetaRad);
    const sy = oy - scLen * Math.sin(visThetaRad);
    parts.push(
      `<path d="${buildWavyRayPath(ox + 12 * Math.cos(visThetaRad), oy - 12 * Math.sin(visThetaRad), sx, sy, 5, 7)}" fill="none" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      svgText(
        thetaDeg >= 135 ? sx - 6 : sx + 8,
        sy - 8,
        "Scattered photon λ′",
        {
          anchor: thetaDeg >= 135 ? "end" : "start",
          size: 11.5,
          weight: "700",
          fill: "#b91c1c",
          publicLabels,
        },
      ),
    );

    // Angle arc θ
    const arcR = 46;
    const ax = ox + arcR * Math.cos(visThetaRad);
    const ay = oy - arcR * Math.sin(visThetaRad);
    parts.push(
      `<path d="M ${ox + arcR} ${oy} A ${arcR} ${arcR} 0 0 0 ${c(ax)} ${c(ay)}" fill="none" stroke="#dc2626" stroke-width="1.6"/>`,
    );
    const angLbl = !hidden.has("scatterAngleDeg")
      ? `θ = ${fmtVal(thetaDeg, 3)}°`
      : "θ";
    if (!hidden.has("scatterAngleDeg")) publicNumbers.push(thetaDeg);
    parts.push(
      svgText(
        ox + 64 * Math.cos(visThetaRad / 2),
        oy - 64 * Math.sin(visThetaRad / 2) + 4,
        angLbl,
        { size: 11.5, weight: "700", fill: "#b91c1c", publicLabels },
      ),
    );

    // Recoil electron (forward at angle φ below axis)
    const phiRad =
      thetaDeg >= 170
        ? (8 * Math.PI) / 180
        : Math.max(0.22, Math.min(1.05, (Math.PI - visThetaRad) * 0.45));
    const ex = ox + 148 * Math.cos(phiRad);
    const ey = oy + 148 * Math.sin(phiRad);
    parts.push(
      `<line x1="${c(ox + 12 * Math.cos(phiRad))}" y1="${c(oy + 12 * Math.sin(phiRad))}" x2="${c(ex)}" y2="${c(ey)}" stroke="#0f766e" stroke-width="2.3" marker-end="url(#${arrTeal})"/>`,
    );
    parts.push(
      `<circle cx="${c(ex)}" cy="${c(ey)}" r="9" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(ex, ey + 3.5, "e⁻", {
        size: 10,
        weight: "700",
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(ex + 14, ey + 4, "Recoil electron (Eₖ)", {
        anchor: "start",
        size: 11,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(320, 342, "Elastic photon–electron collision conserving total energy and linear momentum", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "quantum_diagram",
      svgMarkup: wrapSvg({
        title: "Schematic of Compton scattering of an incident X-ray photon by a stationary electron",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // de-broglie-diffraction
  parts.push(
    svgText(320, 26, "Electron Diffraction Experiment & Intensity Profile", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Left schematic box: electron gun -> target -> screen
  parts.push(
    `<rect x="28" y="54" width="322" height="252" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.4"/>`,
  );
  parts.push(
    `<rect x="44" y="156" width="66" height="48" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.8"/>`,
  );
  parts.push(
    svgText(77, 177, "Electron", { size: 10.5, weight: "700", fill: "#1e3a8a", publicLabels }),
  );
  parts.push(
    svgText(77, 192, "gun", { size: 10.5, weight: "700", fill: "#1e3a8a", publicLabels }),
  );
  if (!hidden.has("acceleratingVoltageV")) {
    publicNumbers.push(vAcc);
    parts.push(
      svgText(77, 224, `V = ${fmtVal(vAcc, 3)} V`, {
        size: 10.5,
        weight: "600",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  }

  // Incident electron beam
  parts.push(
    `<line x1="110" y1="180" x2="188" y2="180" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
  );
  // Thin aperture / scattering target
  parts.push(
    `<rect x="192" y="102" width="10" height="68" fill="#475569"/>`,
  );
  parts.push(
    `<rect x="192" y="190" width="10" height="68" fill="#475569"/>`,
  );
  if (!hidden.has("apertureOrSpacingNm")) {
    publicNumbers.push(bNm);
    parts.push(
      svgText(197, 92, `b = ${fmtVal(bNm, 3)} nm`, {
        size: 10.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  // Diffracted rays to screen
  parts.push(
    `<line x1="202" y1="180" x2="322" y2="180" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4 3"/>`,
  );
  parts.push(
    `<line x1="202" y1="180" x2="320" y2="124" stroke="#0f766e" stroke-width="1.8" marker-end="url(#${arrTeal})"/>`,
  );
  parts.push(
    `<line x1="202" y1="180" x2="320" y2="236" stroke="#0f766e" stroke-width="1.8" marker-end="url(#${arrTeal})"/>`,
  );
  parts.push(
    svgText(254, 146, "θ", { size: 11.5, weight: "700", fill: "#0f766e", publicLabels }),
  );
  // Detector screen
  parts.push(
    `<rect x="324" y="88" width="10" height="184" rx="2" fill="#0f172a"/>`,
  );
  parts.push(
    svgText(329, 78, "Screen", { size: 10.5, weight: "600", fill: "#0f172a", publicLabels }),
  );
  if (!hidden.has("screenDistanceM")) {
    publicNumbers.push(screenM);
    parts.push(
      svgText(262, 286, `L = ${fmtVal(screenM, 3)} m`, {
        size: 10.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Right panel: Intensity vs diffraction angle θ (sinc^2 envelope)
  const gx = 374;
  const gy = 54;
  const gw = 238;
  const gh = 252;
  parts.push(
    `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.4"/>`,
  );
  const ax0 = gx + 34;
  const ax1 = gx + gw - 16;
  const ay0 = gy + 24;
  const ay1 = gy + gh - 38;
  const midX = (ax0 + ax1) / 2;
  parts.push(
    `<line x1="${ax0}" y1="${ay1}" x2="${ax1}" y2="${ay1}" stroke="#334155" stroke-width="1.4"/>`,
  );
  parts.push(
    `<line x1="${midX}" y1="${ay0}" x2="${midX}" y2="${ay1}" stroke="#94a3b8" stroke-width="1.1" stroke-dasharray="3 3"/>`,
  );
  const iPts: Array<[number, number]> = [];
  for (let i = 0; i <= 140; i += 1) {
    const u = -2.6 + (i / 140) * 5.2; // in units of theta_1
    const beta = Math.PI * u;
    const intensity = Math.abs(beta) < 1e-4 ? 1 : (Math.sin(beta) / beta) ** 2;
    iPts.push([
      midX + (u / 2.6) * ((ax1 - ax0) / 2 - 4),
      ay1 - intensity * (ay1 - ay0 - 16),
    ]);
  }
  parts.push(
    `<path d="${buildPolylinePath(iPts)}" fill="none" stroke="#1d4ed8" stroke-width="2.2"/>`,
  );
  // First minimum markers
  const minDx = (1 / 2.6) * ((ax1 - ax0) / 2 - 4);
  parts.push(
    `<circle cx="${c(midX + minDx)}" cy="${ay1}" r="3.6" fill="#dc2626"/>`,
  );
  parts.push(
    `<circle cx="${c(midX - minDx)}" cy="${ay1}" r="3.6" fill="#dc2626"/>`,
  );
  parts.push(
    svgText(midX + minDx, ay1 + 16, "+θ₁", { size: 10.5, weight: "700", fill: "#b91c1c", publicLabels }),
  );
  parts.push(
    svgText(midX - minDx, ay1 + 16, "−θ₁", { size: 10.5, weight: "700", fill: "#b91c1c", publicLabels }),
  );
  parts.push(
    svgText(midX, ay1 + 16, "0", { size: 10.5, fill: "#334155", publicLabels }),
  );
  parts.push(
    svgText(midX, gy + gh - 8, "Diffraction angle θ", {
      size: 11,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(gx + 16, (ay0 + ay1) / 2, "Intensity I", {
      size: 11,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 ${gx + 16} ${c((ay0 + ay1) / 2)})`,
      publicLabels,
    }),
  );
  parts.push(
    svgText(320, 338, "First minimum occurs where θ₁ ≈ λ / b for electrons of de Broglie wavelength λ", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  return {
    visualFamily: "quantum_diagram",
    svgMarkup: wrapSvg({
      title: "Electron diffraction apparatus and diffracted particle intensity profile showing first minima",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  5. ib-e5-hr-instability-stellar-evolution (E.5 SL — Grav & Astro)         */
/* ========================================================================== */

type E5Mode =
  | "hr-diagram-full"
  | "stellar-evolution-tracks"
  | "hydrostatic-parallax";

type E5StarClass =
  | "main-sequence"
  | "red-giant"
  | "supergiant"
  | "white-dwarf"
  | "instability-strip";

function validateE5Stars(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-e5-hr-instability-stellar-evolution", issues);
  if (
    spec.mode !== "hr-diagram-full" &&
    spec.mode !== "stellar-evolution-tracks" &&
    spec.mode !== "hydrostatic-parallax"
  ) {
    issues.push(
      'mode must be "hr-diagram-full", "stellar-evolution-tracks", or "hydrostatic-parallax"',
    );
  }
  if (!inRange(spec.starTempK, 2800, 30000)) {
    issues.push("starTempK must be in [2800, 30000] K");
  }
  if (!inRange(spec.starLumSolar, 1e-3, 1e5)) {
    issues.push("starLumSolar must be in [1e-3, 1e5] L_sun");
  }
  if (!inRange(spec.parallaxArcsec, 0.01, 0.8)) {
    issues.push("parallaxArcsec must be in [0.01, 0.80] arcsec");
  }
  if (!inRange(spec.distanceLyInput, 2, 200)) {
    issues.push("distanceLyInput must be in [2, 200] ly");
  }
  const validClasses: readonly E5StarClass[] = [
    "main-sequence",
    "red-giant",
    "supergiant",
    "white-dwarf",
    "instability-strip",
  ];
  if (!validClasses.includes(spec.starClass as E5StarClass)) {
    issues.push(`starClass must be one of: ${validClasses.join(", ")}`);
  }
  if (
    spec.stellarMassClass !== "low-mass" &&
    spec.stellarMassClass !== "high-mass"
  ) {
    issues.push('stellarMassClass must be "low-mass" or "high-mass"');
  }
  return { valid: issues.length === 0, issues };
}

function solveE5Stars(spec: Record<string, unknown>): DomainSolveOutput {
  const starTempK = spec.starTempK as number;
  const starLumSolar = spec.starLumSolar as number;
  const pArcsec = spec.parallaxArcsec as number;
  const distLyIn = spec.distanceLyInput as number;
  const starClass = spec.starClass as E5StarClass;

  const starLuminosityW = starLumSolar * IB_CDE_SOLAR_LUMINOSITY_W;
  const starRadiusM = Math.sqrt(
    starLuminosityW / (4 * Math.PI * IB_CDE_STEFAN_SIGMA * starTempK ** 4),
  );
  const starRadiusSolar = starRadiusM / IB_CDE_SOLAR_RADIUS_M;
  const wienPeakNm = (IB_CDE_WIEN_CONST_MK / starTempK) * 1e9;

  const parallaxDistPc = 1 / pArcsec;
  const parallaxDistLy = parallaxDistPc * IB_CDE_LY_PER_PC;
  const parallaxDistM = parallaxDistPc * IB_CDE_PC_M;
  const parallaxDistAu = parallaxDistM / IB_CDE_AU_M;

  const inputDistPc = distLyIn / IB_CDE_LY_PER_PC;
  const inputDistAu = (distLyIn * IB_CDE_LY_M) / IB_CDE_AU_M;

  const hrRegionMap: Readonly<Record<E5StarClass, string>> = {
    "main-sequence":
      "stable hydrogen-fusing star along the diagonal main sequence band of the HR diagram",
    "red-giant":
      "cool surface temperature high luminosity and very large stellar radius in the upper-right region",
    supergiant:
      "extremely high luminosity and enormous stellar radius across the top of the HR diagram",
    "white-dwarf":
      "high surface temperature low luminosity and very small stellar radius in the bottom-left region",
    "instability-strip":
      "pulsating variable star region crossing above the main sequence on the HR diagram",
  };

  const quantities: VerifiedQuantityMap = {
    starTempK,
    starLumSolar,
    parallaxArcsec: pArcsec,
    distanceLyInput: distLyIn,
    starLuminosityW,
    starRadiusM,
    starRadiusSolar,
    wienPeakNm,
    parallaxDistPc,
    parallaxDistLy,
    parallaxDistM,
    parallaxDistAu,
    inputDistPc,
    inputDistAu,
    hydrostaticEquilibriumRule:
      "outward radiation pressure balances inward gravitational force in a stable star",
    fusionConditionsRule:
      "extremely high temperature to overcome electrostatic Coulomb repulsion and high density for frequent collisions",
    lowMassEvolutionPath:
      "main sequence to red giant then planetary nebula leaving a white dwarf",
    highMassEvolutionPath:
      "main sequence to red supergiant then supernova leaving a neutron star or black hole",
    hrRegionSummary: hrRegionMap[starClass],
    stellarSpectrumInfo:
      "peak wavelength gives surface temperature while dark absorption lines reveal chemical composition",
  };

  return {
    solverId: "sixthphysics/ib-e5-stars/1.0.0",
    quantities,
    publicNumbers: [starTempK, starLumSolar, pArcsec, distLyIn],
  };
}

function renderE5StarsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as E5Mode;
  const starTempK = spec.starTempK as number;
  const starLumSolar = spec.starLumSolar as number;
  const pArcsec = spec.parallaxArcsec as number;
  const massClass = spec.stellarMassClass as "low-mass" | "high-mass";
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  const arrBlue = safeMarkerId("e5-b", options);
  const arrRed = safeMarkerId("e5-r", options);
  const arrTeal = safeMarkerId("e5-t", options);
  const defs = [
    arrowMarkerDef(arrBlue, "#1d4ed8"),
    arrowMarkerDef(arrRed, "#dc2626"),
    arrowMarkerDef(arrTeal, "#0f766e"),
  ].join("");
  const parts: string[] = [];

  if (mode === "hydrostatic-parallax") {
    parts.push(
      svgText(320, 26, "Stellar Hydrostatic Equilibrium and Stellar Parallax Geometry", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: hydrostatic equilibrium
    parts.push(
      `<rect x="26" y="50" width="280" height="264" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.4"/>`,
    );
    parts.push(
      svgText(166, 72, "Stellar Core Force Balance", {
        size: 12,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const sx = 166;
    const sy = 186;
    parts.push(
      `<circle cx="${sx}" cy="${sy}" r="82" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>`,
    );
    parts.push(
      `<circle cx="${sx}" cy="${sy}" r="30" fill="#fca5a5" stroke="#dc2626" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(sx, sy + 4, "Fusion", { size: 10, weight: "700", fill: "#7f1d1d", publicLabels }),
    );
    // Outward radiation pressure & inward gravity arrows around star
    for (const deg of [45, 135, 225, 315]) {
      const rad = (deg * Math.PI) / 180;
      const xIn1 = sx + 82 * Math.cos(rad);
      const yIn1 = sy + 82 * Math.sin(rad);
      const xIn2 = sx + 48 * Math.cos(rad);
      const yIn2 = sy + 48 * Math.sin(rad);
      parts.push(
        `<line x1="${c(xIn1)}" y1="${c(yIn1)}" x2="${c(xIn2)}" y2="${c(yIn2)}" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#${arrBlue})"/>`,
      );
    }
    for (const deg of [0, 90, 180, 270]) {
      const rad = (deg * Math.PI) / 180;
      const xOut1 = sx + 34 * Math.cos(rad);
      const yOut1 = sy + 34 * Math.sin(rad);
      const xOut2 = sx + 70 * Math.cos(rad);
      const yOut2 = sy + 70 * Math.sin(rad);
      parts.push(
        `<line x1="${c(xOut1)}" y1="${c(yOut1)}" x2="${c(xOut2)}" y2="${c(yOut2)}" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
      );
    }
    parts.push(
      svgText(166, 298, "Blue: inward force   |   Red: outward force", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right panel: stellar parallax triangle
    parts.push(
      `<rect x="326" y="50" width="288" height="264" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.4"/>`,
    );
    parts.push(
      svgText(470, 72, "Annual Stellar Parallax (d in pc = 1 / p)", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const sunX = 392;
    const sunY = 248;
    const earthX = 548;
    const earthY = 248;
    const starX = 392;
    const starY = 104;
    // Right triangle
    parts.push(
      `<polygon points="${sunX},${sunY} ${earthX},${earthY} ${starX},${starY}" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.8"/>`,
    );
    parts.push(
      `<rect x="${sunX}" y="${sunY - 12}" width="12" height="12" fill="none" stroke="#334155" stroke-width="1.2"/>`,
    );
    parts.push(`<circle cx="${sunX}" cy="${sunY}" r="9" fill="#fbbf24" stroke="#b45309" stroke-width="1.6"/>`);
    parts.push(`<circle cx="${earthX}" cy="${earthY}" r="7" fill="#38bdf8" stroke="#0369a1" stroke-width="1.6"/>`);
    parts.push(`<circle cx="${starX}" cy="${starY}" r="6" fill="#dc2626"/>`);
    parts.push(svgText(sunX, sunY + 24, "Sun", { size: 10.5, weight: "600", fill: "#92400e", publicLabels }));
    parts.push(svgText(earthX, earthY + 24, "Earth", { size: 10.5, weight: "600", fill: "#0369a1", publicLabels }));
    parts.push(svgText(starX + 34, starY + 4, "Nearby star", { anchor: "start", size: 10.5, weight: "700", fill: "#991b1b", publicLabels }));
    parts.push(svgText((sunX + earthX) / 2, sunY + 18, "1 AU", { size: 11, weight: "700", fill: "#0f172a", publicLabels }));
    parts.push(svgText(sunX - 18, (sunY + starY) / 2, "d", { size: 12, weight: "700", fill: "#1d4ed8", publicLabels }));
    const pLbl = !hidden.has("parallaxArcsec")
      ? `p = ${fmtVal(pArcsec, 3)}″`
      : "p";
    if (!hidden.has("parallaxArcsec")) publicNumbers.push(pArcsec);
    parts.push(
      svgText(starX + 26, starY + 46, pLbl, {
        anchor: "start",
        size: 11,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(470, 298, "1 pc = 3.26 ly = 3.09 × 10¹⁶ m   |   1 AU = 1.50 × 10¹¹ m", {
        size: 9.8,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "astro_diagram",
      svgMarkup: wrapSvg({
        title: "Stellar hydrostatic balance schematic and annual stellar parallax triangle",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Official IB HR Diagram (hr-diagram-full OR stellar-evolution-tracks)
  // Strictly Luminosity L/L_sun vertical (10^-4 to 10^6) vs DECREASING Temperature T/K horizontal (40 000 to 2 500)
  // Explicitly plots: Main sequence, Red giants, Supergiants, White dwarfs, Instability strip, Lines of constant radius!
  const x0 = 86;
  const y0 = 44;
  const w = 508;
  const h = 250;
  const logTMin = Math.log10(2500);
  const logTMax = Math.log10(40000);
  const logLMin = -4;
  const logLMax = 6;

  // Decreasing T from left (40 000 K) to right (2 500 K)
  const mapX = (tempK: number) =>
    x0 + ((logTMax - Math.log10(tempK)) / (logTMax - logTMin)) * w;
  const mapY = (lumSolar: number) =>
    y0 + h - ((Math.log10(lumSolar) - logLMin) / (logLMax - logLMin)) * h;

  parts.push(
    svgText(
      320,
      25,
      mode === "stellar-evolution-tracks"
        ? "Hertzsprung–Russell (HR) Diagram with Stellar Evolution Tracks"
        : "Hertzsprung–Russell (HR) Diagram: Regions, Instability Strip & Constant-Radius Lines",
      { size: 13, weight: "700", fill: "#0f172a", publicLabels },
    ),
  );

  // Plot frame + subtle grid
  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#fcfdff" stroke="#475569" stroke-width="1.5"/>`,
  );

  // Vertical temperature grid ticks (decreasing left to right)
  for (const tTick of [40000, 20000, 10000, 5000, 2500]) {
    const px = mapX(tTick);
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(tTick);
    parts.push(
      svgText(px, y0 + h + 16, String(tTick), {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  // Horizontal luminosity log ticks
  for (const exp of [-4, -2, 0, 2, 4, 6]) {
    const py = mapY(10 ** exp);
    parts.push(
      `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    const lbl = exp === 0 ? "1" : `10${toSup(exp)}`;
    parts.push(
      svgText(x0 - 8, py + 4, lbl, {
        anchor: "end",
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Lines of constant radius R / R_sun: L/L_sun = (R/R_sun)^2 * (T/5778)^4
  const radiusSpecs: Array<{ rSolar: number; label: string }> = [
    { rSolar: 0.01, label: "0.01 R⊙" },
    { rSolar: 1, label: "1 R⊙" },
    { rSolar: 100, label: "100 R⊙" },
  ];
  for (const rs of radiusSpecs) {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 40; i += 1) {
      const logT = logTMax - (i / 40) * (logTMax - logTMin);
      const tVal = 10 ** logT;
      const lVal = rs.rSolar ** 2 * (tVal / IB_CDE_SOLAR_TEMP_K) ** 4;
      const logL = Math.log10(lVal);
      if (logL >= logLMin && logL <= logLMax) {
        pts.push([mapX(tVal), mapY(lVal)]);
      }
    }
    if (pts.length >= 2) {
      parts.push(
        `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#94a3b8" stroke-width="1.25" stroke-dasharray="5 4"/>`,
      );
      const midPt = pts[Math.floor(pts.length * 0.22)];
      parts.push(
        svgText(midPt[0] + 6, midPt[1] - 5, rs.label, {
          anchor: "start",
          size: 9.5,
          weight: "600",
          fill: "#64748b",
          publicLabels,
        }),
      );
    }
  }

  // Shaded HR regions
  // 1. Main sequence band
  const msUpper: Array<[number, number]> = [
    [mapX(33000), mapY(3e5)],
    [mapX(15000), mapY(2500)],
    [mapX(7500), mapY(18)],
    [mapX(5500), mapY(2.2)],
    [mapX(3200), mapY(0.06)],
  ];
  const msLower: Array<[number, number]> = [
    [mapX(3000), mapY(0.004)],
    [mapX(5000), mapY(0.25)],
    [mapX(7200), mapY(2.5)],
    [mapX(14000), mapY(250)],
    [mapX(29000), mapY(3e4)],
  ];
  const msPoly = [...msUpper, ...msLower].map(([x, y]) => `${c(x)},${c(y)}`).join(" ");
  parts.push(
    `<polygon points="${msPoly}" fill="#dbeafe" fill-opacity="0.58" stroke="#3b82f6" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(7800), mapY(1.2), "Main sequence", {
      size: 10.5,
      weight: "700",
      fill: "#1e40af",
      publicLabels,
    }),
  );

  // 2. Supergiants band
  parts.push(
    `<ellipse cx="${c(mapX(6500))}" cy="${c(mapY(6e4))}" rx="154" ry="20" fill="#fee2e2" fill-opacity="0.55" stroke="#dc2626" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(4200), mapY(8e4), "Supergiants", {
      size: 10.5,
      weight: "700",
      fill: "#991b1b",
      publicLabels,
    }),
  );

  // 3. Red giants region
  parts.push(
    `<ellipse cx="${c(mapX(3900))}" cy="${c(mapY(220))}" rx="66" ry="26" fill="#ffedd5" fill-opacity="0.65" stroke="#ea580c" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(3700), mapY(220), "Red giants", {
      size: 10.5,
      weight: "700",
      fill: "#9a3412",
      publicLabels,
    }),
  );

  // 4. White dwarfs region
  parts.push(
    `<ellipse cx="${c(mapX(14500))}" cy="${c(mapY(5e-3))}" rx="86" ry="19" fill="#f1f5f9" fill-opacity="0.85" stroke="#475569" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(14500), mapY(4.5e-3), "White dwarfs", {
      size: 10.5,
      weight: "700",
      fill: "#334155",
      publicLabels,
    }),
  );

  // 5. Instability strip (explicitly required by IB 2025 Guide p. 59!)
  const isPoly = [
    [mapX(6800), mapY(6e4)],
    [mapX(5300), mapY(6e4)],
    [mapX(6800), mapY(8)],
    [mapX(8200), mapY(8)],
  ]
    .map(([x, y]) => `${c(x)},${c(y)}`)
    .join(" ");
  parts.push(
    `<polygon points="${isPoly}" fill="#fef08a" fill-opacity="0.48" stroke="#ca8a04" stroke-width="1.4" stroke-dasharray="4 3"/>`,
  );
  parts.push(
    svgText(mapX(6400), mapY(450), "Instability strip", {
      size: 9.8,
      weight: "700",
      fill: "#854d0e",
      publicLabels,
    }),
  );

  // Sun marker
  const sunPx = mapX(IB_CDE_SOLAR_TEMP_K);
  const sunPy = mapY(1);
  parts.push(`<circle cx="${c(sunPx)}" cy="${c(sunPy)}" r="4.5" fill="#f59e0b" stroke="#92400e" stroke-width="1.4"/>`);
  parts.push(
    svgText(sunPx - 10, sunPy + 15, "Sun", {
      anchor: "end",
      size: 10,
      weight: "700",
      fill: "#92400e",
      publicLabels,
    }),
  );

  if (mode === "stellar-evolution-tracks") {
    // Low-mass evolutionary track (1 M_sun: MS -> Red giant -> White dwarf)
    const lowPath = `M ${c(sunPx)} ${c(sunPy)} C ${c(mapX(4700))} ${c(mapY(4))}, ${c(mapX(4200))} ${c(mapY(55))}, ${c(mapX(3700))} ${c(mapY(300))} C ${c(mapX(16000))} ${c(mapY(500))}, ${c(mapX(24000))} ${c(mapY(1))}, ${c(mapX(14000))} ${c(mapY(5e-3))}`;
    parts.push(
      `<path d="${lowPath}" fill="none" stroke="#0f766e" stroke-width="${massClass === "low-mass" ? 2.6 : 1.7}" marker-end="url(#${arrTeal})"/>`,
    );
    parts.push(
      svgText(mapX(12500), mapY(400), "Low-mass track", {
        size: 9.8,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );

    // High-mass evolutionary track (>8 M_sun: Upper MS -> Red supergiant -> Supernova)
    const highPath = `M ${c(mapX(24000))} ${c(mapY(2.2e4))} C ${c(mapX(15000))} ${c(mapY(3.8e4))}, ${c(mapX(7500))} ${c(mapY(4.5e4))}, ${c(mapX(3800))} ${c(mapY(5.5e4))}`;
    parts.push(
      `<path d="${highPath}" fill="none" stroke="#dc2626" stroke-width="${massClass === "high-mass" ? 2.6 : 1.7}" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      svgText(mapX(12000), mapY(1.3e5), "High-mass track", {
        size: 9.8,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
  } else {
    // Plot Star X at (starTempK, starLumSolar)
    const sx = mapX(starTempK);
    const sy = mapY(starLumSolar);
    parts.push(
      `<circle cx="${c(sx)}" cy="${c(sy)}" r="5.5" fill="#dc2626" stroke="#ffffff" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(sx + 10, sy - 6, "Star X", {
        anchor: "start",
        size: 11,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
  }

  // Axis labels (strictly IB 2025: Luminosity vertical, decreasing Temperature horizontal)
  parts.push(
    svgText(x0 + w / 2, 338, "Surface temperature T / K  (decreasing →)", {
      size: 12,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(24, y0 + h / 2, "Luminosity L / L⊙", {
      size: 12,
      weight: "700",
      fill: "#0f172a",
      rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  return {
    visualFamily: "astro_diagram",
    svgMarkup: wrapSvg({
      title: "IB Hertzsprung-Russell diagram plotting luminosity against decreasing surface temperature with instability strip and constant radius lines",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  6. ib-e1-bohr-mvr-spectra-notation (E.1 SL + HL — Quantum & Nuclear)      */
/* ========================================================================== */

type E1Mode =
  | "bohr-orbits-ladder"
  | "spectral-barcode-match"
  | "nuclide-notation-card";

type E1ElementSymbol = "C" | "N" | "O" | "Na" | "Fe" | "U" | "Ra" | "Co";
type E1MatchElement = "Element P" | "Element Q" | "Element R";

const SPECTRAL_BARCODES: Readonly<Record<E1MatchElement, readonly number[]>> = {
  "Element P": [422, 474, 536, 618, 668],
  "Element Q": [438, 492, 558, 594, 652],
  "Element R": [412, 460, 518, 578, 640, 682],
};

function validateE1Bohr(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "ib-e1-bohr-mvr-spectra-notation", issues);
  if (
    spec.mode !== "bohr-orbits-ladder" &&
    spec.mode !== "spectral-barcode-match" &&
    spec.mode !== "nuclide-notation-card"
  ) {
    issues.push(
      'mode must be "bohr-orbits-ladder", "spectral-barcode-match", or "nuclide-notation-card"',
    );
  }
  if (!isIntInRange(spec.nUpper, 2, 5)) {
    issues.push("nUpper must be integer in [2, 5]");
  }
  if (!isIntInRange(spec.nLower, 1, 4)) {
    issues.push("nLower must be integer in [1, 4]");
  }
  if (isNum(spec.nUpper) && isNum(spec.nLower) && spec.nLower >= spec.nUpper) {
    issues.push("nLower must be strictly less than nUpper");
  }
  if (!isIntInRange(spec.bohrOrbitN, 1, 4)) {
    issues.push("bohrOrbitN must be integer in [1, 4]");
  }
  if (!inRange(spec.bohrR1Pm, 52.8, 53.2)) {
    issues.push("bohrR1Pm must be in [52.8, 53.2] pm");
  }
  if (!isIntInRange(spec.nucleonA, 12, 238)) {
    issues.push("nucleonA must be integer in [12, 238]");
  }
  if (!isIntInRange(spec.protonZ, 6, 92)) {
    issues.push("protonZ must be integer in [6, 92]");
  }
  if (
    isNum(spec.nucleonA) &&
    isNum(spec.protonZ) &&
    spec.protonZ >= spec.nucleonA
  ) {
    issues.push("protonZ must be strictly less than nucleonA");
  }
  const validSymbols: readonly E1ElementSymbol[] = [
    "C",
    "N",
    "O",
    "Na",
    "Fe",
    "U",
    "Ra",
    "Co",
  ];
  if (!validSymbols.includes(spec.elementSymbol as E1ElementSymbol)) {
    issues.push(`elementSymbol must be one of: ${validSymbols.join(", ")}`);
  }
  const validMatches: readonly E1MatchElement[] = [
    "Element P",
    "Element Q",
    "Element R",
  ];
  if (!validMatches.includes(spec.unknownMatchElement as E1MatchElement)) {
    issues.push(`unknownMatchElement must be one of: ${validMatches.join(", ")}`);
  }
  return { valid: issues.length === 0, issues };
}

function solveE1Bohr(spec: Record<string, unknown>): DomainSolveOutput {
  const nUpper = spec.nUpper as number;
  const nLower = spec.nLower as number;
  const bohrOrbitN = spec.bohrOrbitN as number;
  const bohrR1Pm = spec.bohrR1Pm as number;
  const nucleonA = spec.nucleonA as number;
  const protonZ = spec.protonZ as number;
  const matchEl = spec.unknownMatchElement as E1MatchElement;

  const neutronN = nucleonA - protonZ;
  const eUpperEv = IB_CDE_BOHR_E1_EV / (nUpper * nUpper);
  const eLowerEv = IB_CDE_BOHR_E1_EV / (nLower * nLower);
  const deltaEEv = eUpperEv - eLowerEv;
  const deltaEJ = deltaEEv * IB_CDE_ELEMENTARY_CHARGE_C;
  const photonFreqHz = deltaEJ / IB_CDE_PLANCK_JS;
  const photonWavelengthNm =
    ((IB_CDE_PLANCK_JS * IB_CDE_SPEED_OF_LIGHT_MS) / deltaEJ) * 1e9;

  const angularMomentumJs =
    (bohrOrbitN * IB_CDE_PLANCK_JS) / (2 * Math.PI);
  const orbitRadiusPm = bohrOrbitN * bohrOrbitN * bohrR1Pm;
  const orbitRadiusM = orbitRadiusPm * 1e-12;
  const orbitSpeedMs =
    angularMomentumJs / (IB_CDE_ELECTRON_MASS_KG * orbitRadiusM);
  const bohrEnergyEv = IB_CDE_BOHR_E1_EV / (bohrOrbitN * bohrOrbitN);
  const ionizationEnergyFromNEv = -bohrEnergyEv;

  const matchAnchorMap: Readonly<Record<E1MatchElement, string>> = {
    "Element P":
      "Element P is present because every dark absorption line aligns with an emission line of Element P",
    "Element Q":
      "Element Q is present because every dark absorption line aligns with an emission line of Element Q",
    "Element R":
      "Element R is present because every dark absorption line aligns with an emission line of Element R",
  };

  const quantities: VerifiedQuantityMap = {
    nUpper,
    nLower,
    bohrOrbitN,
    bohrR1Pm,
    nucleonA,
    protonZ,
    neutronN,
    eUpperEv,
    eLowerEv,
    deltaEEv,
    deltaEJ,
    photonFreqHz,
    photonWavelengthNm,
    angularMomentumJs,
    orbitRadiusPm,
    orbitRadiusM,
    orbitSpeedMs,
    bohrEnergyEv,
    ionizationEnergyFromNEv,
    spectralCompositionMatch: matchAnchorMap[matchEl],
    absorptionVsEmissionRule:
      "dark absorption lines occur at the exact same wavelengths as bright emission lines because both arise from transitions between identical discrete energy levels",
    discreteLevelsEvidence:
      "sharp discrete spectral lines show atoms only absorb and emit specific quantized photon energies",
    bohrQuantizationOrigin:
      "quantizing electron angular momentum as integer multiples of h over two pi restricts hydrogen orbits and energies to discrete values",
    nuclideCompositionSummary:
      "nucleon number A is total protons plus neutrons while proton number Z identifies the number of protons",
  };

  return {
    solverId: "sixthphysics/ib-e1-bohr/1.0.0",
    quantities,
    publicNumbers: [nUpper, nLower, bohrOrbitN, bohrR1Pm, nucleonA, protonZ],
  };
}

function renderE1BohrSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as E1Mode;
  const nUpper = spec.nUpper as number;
  const nLower = spec.nLower as number;
  const nucleonA = spec.nucleonA as number;
  const protonZ = spec.protonZ as number;
  const symbol = spec.elementSymbol as E1ElementSymbol;
  const matchEl = spec.unknownMatchElement as E1MatchElement;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  const arrRed = safeMarkerId("e1-r", options);
  const arrBlue = safeMarkerId("e1-b", options);
  const defs = [
    arrowMarkerDef(arrRed, "#dc2626"),
    arrowMarkerDef(arrBlue, "#1d4ed8"),
  ].join("");
  const parts: string[] = [];

  if (mode === "bohr-orbits-ladder") {
    parts.push(
      svgText(320, 26, "Bohr Model of Hydrogen: Quantized Orbits & Energy Levels", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: concentric Bohr orbits n=1..4
    const cx = 178;
    const cy = 188;
    const radii = [28, 56, 86, 118];
    for (let i = 0; i < radii.length; i += 1) {
      const n = i + 1;
      const highlight = n === nUpper || n === nLower;
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${radii[i]}" fill="none" stroke="${highlight ? "#1d4ed8" : "#94a3b8"}" stroke-width="${highlight ? 2.1 : 1.3}" stroke-dasharray="${highlight ? "" : "4 3"}"/>`,
      );
      parts.push(
        svgText(cx, cy - radii[i] - 5, `n = ${n}`, {
          size: 9.8,
          weight: highlight ? "700" : "500",
          fill: highlight ? "#1e3a8a" : "#64748b",
          publicLabels,
        }),
      );
    }
    // Proton nucleus
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="10" fill="#fee2e2" stroke="#b91c1c" stroke-width="2"/>`,
    );
    parts.push(
      svgText(cx, cy + 4, "+e", { size: 10, weight: "700", fill: "#991b1b", publicLabels }),
    );
    // Transition arrow on right horizontal radius (from nUpper to nLower)
    const rFrom = radii[Math.min(nUpper, 4) - 1];
    const rTo = radii[Math.min(nLower, 4) - 1];
    parts.push(
      `<line x1="${cx + rFrom}" y1="${cy}" x2="${cx + rTo + 4}" y2="${cy}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      `<circle cx="${cx + rFrom}" cy="${cy}" r="5" fill="#1d4ed8"/>`,
    );
    parts.push(
      svgText(cx, 336, "mvr = nh / (2π)", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    // Right panel: energy-level ladder
    const lx0 = 368;
    const lx1 = 548;
    const levels: Array<{ n: number | "∞"; y: number; eLbl: string; key: string }> = [
      { n: "∞", y: 66, eLbl: "0.00 eV", key: "eInf" },
      { n: 4, y: 102, eLbl: "−0.85 eV", key: "e4" },
      { n: 3, y: 136, eLbl: "−1.51 eV", key: "e3" },
      { n: 2, y: 194, eLbl: "−3.40 eV", key: "e2" },
      { n: 1, y: 298, eLbl: "−13.6 eV", key: "e1" },
    ];
    const hideLevelEnergies =
      hidden.has("eUpperEv") ||
      hidden.has("eLowerEv") ||
      hidden.has("bohrEnergyEv") ||
      hidden.has("ionizationEnergyFromNEv");

    for (const lv of levels) {
      parts.push(
        `<line x1="${lx0}" y1="${lv.y}" x2="${lx1}" y2="${lv.y}" stroke="#334155" stroke-width="${lv.n === "∞" ? 1.3 : 2}" ${lv.n === "∞" ? 'stroke-dasharray="5 3"' : ""}/>`,
      );
      parts.push(
        svgText(lx0 - 10, lv.y + 4, `n = ${lv.n}`, {
          anchor: "end",
          size: 10.5,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      if (!hideLevelEnergies || lv.n === "∞" || lv.n === 1) {
        parts.push(
          svgText(lx1 + 10, lv.y + 4, lv.eLbl, {
            anchor: "start",
            size: 10.5,
            fill: "#334155",
            publicLabels,
          }),
        );
      } else {
        parts.push(
          svgText(lx1 + 10, lv.y + 4, `E${lv.n === 2 ? "₂" : lv.n === 3 ? "₃" : "₄"}`, {
            anchor: "start",
            size: 10.5,
            fill: "#334155",
            publicLabels,
          }),
        );
      }
    }

    // Vertical transition arrow in ladder
    const yFrom = levels.find((l) => l.n === Math.min(nUpper, 4))?.y ?? 136;
    const yTo = levels.find((l) => l.n === Math.min(nLower, 4))?.y ?? 194;
    const tx = (lx0 + lx1) / 2;
    parts.push(
      `<line x1="${tx}" y1="${yFrom + 3}" x2="${tx}" y2="${yTo - 4}" stroke="#dc2626" stroke-width="2.4" marker-end="url(#${arrRed})"/>`,
    );
    // Outgoing wavy photon arrow
    const yMid = (yFrom + yTo) / 2;
    parts.push(
      `<path d="${buildWavyRayPath(tx + 8, yMid, lx1 - 12, yMid, 4, 5)}" fill="none" stroke="#dc2626" stroke-width="1.8" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      svgText(tx + 44, yMid - 10, "Photon hf", {
        size: 10.5,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    parts.push(
      svgText(458, 336, "Hydrogen energy ladder (not to scale)", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "quantum_diagram",
      svgMarkup: wrapSvg({
        title: "Bohr model concentric hydrogen orbits and discrete energy level transition ladder",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "spectral-barcode-match") {
    const x0 = 152;
    const w = 456;
    const lamMin = 400;
    const lamMax = 700;
    const mapLam = (lam: number) =>
      x0 + ((lam - lamMin) / (lamMax - lamMin)) * w;

    const gradId = safeMarkerId("e1-vis", options);
    const fullDefs =
      defs +
      `<linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">` +
      `<stop offset="0%" stop-color="#c4b5fd"/>` +
      `<stop offset="22%" stop-color="#93c5fd"/>` +
      `<stop offset="45%" stop-color="#86efac"/>` +
      `<stop offset="68%" stop-color="#fde047"/>` +
      `<stop offset="85%" stop-color="#fdba74"/>` +
      `<stop offset="100%" stop-color="#fca5a5"/>` +
      `</linearGradient>`;

    parts.push(
      svgText(320, 24, "Optical Absorption vs Reference Emission Spectral Barcodes", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Strip 1: Unknown gas absorption (continuum with dark lines matching matchEl)
    const rows: Array<{
      y: number;
      label: string;
      sub: string;
      isAbsorption: boolean;
      lines: readonly number[];
    }> = [
      {
        y: 48,
        label: "Unknown gas",
        sub: "(absorption)",
        isAbsorption: true,
        lines: SPECTRAL_BARCODES[matchEl],
      },
      {
        y: 118,
        label: "Element P",
        sub: "(emission)",
        isAbsorption: false,
        lines: SPECTRAL_BARCODES["Element P"],
      },
      {
        y: 184,
        label: "Element Q",
        sub: "(emission)",
        isAbsorption: false,
        lines: SPECTRAL_BARCODES["Element Q"],
      },
      {
        y: 250,
        label: "Element R",
        sub: "(emission)",
        isAbsorption: false,
        lines: SPECTRAL_BARCODES["Element R"],
      },
    ];

    const stripH = 44;
    for (const row of rows) {
      parts.push(
        svgText(x0 - 12, row.y + 19, row.label, {
          anchor: "end",
          size: 11.5,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      parts.push(
        svgText(x0 - 12, row.y + 34, row.sub, {
          anchor: "end",
          size: 10,
          fill: "#475569",
          publicLabels,
        }),
      );
      parts.push(
        `<rect x="${x0}" y="${row.y}" width="${w}" height="${stripH}" rx="4" fill="${row.isAbsorption ? `url(#${gradId})` : "#0f172a"}" stroke="#334155" stroke-width="1.4"/>`,
      );
      for (const lam of row.lines) {
        const px = mapLam(lam);
        parts.push(
          `<line x1="${c(px)}" y1="${row.y}" x2="${c(px)}" y2="${row.y + stripH}" stroke="${row.isAbsorption ? "#0f172a" : wavelengthToHex(lam)}" stroke-width="3"/>`,
        );
      }
    }

    // Wavelength axis
    const yAxis = 312;
    parts.push(
      `<line x1="${x0}" y1="${yAxis}" x2="${x0 + w}" y2="${yAxis}" stroke="#334155" stroke-width="1.4"/>`,
    );
    for (const tick of [400, 450, 500, 550, 600, 650, 700]) {
      const px = mapLam(tick);
      parts.push(
        `<line x1="${c(px)}" y1="${yAxis - 4}" x2="${c(px)}" y2="${yAxis + 4}" stroke="#334155" stroke-width="1.2"/>`,
      );
      publicNumbers.push(tick);
      parts.push(
        svgText(px, yAxis + 17, String(tick), {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(x0 + w / 2, 348, "Wavelength λ / nm", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    return {
      visualFamily: "quantum_diagram",
      svgMarkup: wrapSvg({
        title: "Unknown gas dark-line absorption spectrum compared with three reference element emission spectra",
        defs: fullDefs,
        body: parts.join(""),
      }),
      rendererVersion: IB_CDE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // nuclide-notation-card
  parts.push(
    svgText(320, 28, "IB Nuclear Notation & Atomic Structure Representation", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Left card: large crisp nuclear symbol A (top-left), Z (bottom-left), X (right)
  parts.push(
    `<rect x="58" y="68" width="234" height="218" rx="14" fill="#f8fafc" stroke="#334155" stroke-width="2"/>`,
  );
  if (!hidden.has("nucleonA")) {
    publicNumbers.push(nucleonA);
    parts.push(
      svgText(148, 152, String(nucleonA), {
        anchor: "end",
        size: 32,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  } else {
    parts.push(
      svgText(148, 152, "A", {
        anchor: "end",
        size: 32,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  }
  if (!hidden.has("protonZ")) {
    publicNumbers.push(protonZ);
    parts.push(
      svgText(148, 224, String(protonZ), {
        anchor: "end",
        size: 32,
        weight: "700",
        fill: "#dc2626",
        publicLabels,
      }),
    );
  } else {
    parts.push(
      svgText(148, 224, "Z", {
        anchor: "end",
        size: 32,
        weight: "700",
        fill: "#dc2626",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(162, 206, symbol, {
      anchor: "start",
      size: 74,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(175, 266, "Nuclide notation", {
      size: 11.5,
      weight: "600",
      fill: "#475569",
      publicLabels,
    }),
  );

  // Right panel: nucleus schematic + legend (never revealing neutronN when hidden!)
  const nx = 468;
  const ny = 176;
  parts.push(
    `<circle cx="${nx}" cy="${ny}" r="96" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5 4"/>`,
  );
  parts.push(
    `<circle cx="${nx}" cy="${ny}" r="66" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5 4"/>`,
  );
  // Stylized nucleon cluster
  const offsets: Array<[number, number, boolean]> = [
    [-12, -10, true],
    [10, -12, false],
    [0, 2, true],
    [-16, 10, false],
    [14, 10, true],
    [0, -22, false],
    [-4, 20, false],
  ];
  for (const [ox, oy, isP] of offsets) {
    parts.push(
      `<circle cx="${nx + ox}" cy="${ny + oy}" r="11" fill="${isP ? "#fee2e2" : "#e2e8f0"}" stroke="${isP ? "#b91c1c" : "#475569"}" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(nx + ox, ny + oy + 4, isP ? "+" : "n", {
        size: 10.5,
        weight: "700",
        fill: isP ? "#991b1b" : "#334155",
        publicLabels,
      }),
    );
  }
  // Orbiting electron dots
  parts.push(`<circle cx="${nx + 66}" cy="${ny}" r="5" fill="#1d4ed8"/>`);
  parts.push(`<circle cx="${nx - 96}" cy="${ny}" r="5" fill="#1d4ed8"/>`);
  parts.push(
    svgText(nx, 304, "Dense central nucleus surrounded by discrete electron states", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );
  parts.push(
    svgText(320, 342, "Top-left: nucleon number A   |   Bottom-left: proton number Z", {
      size: 11,
      weight: "600",
      fill: "#334155",
      publicLabels,
    }),
  );

  return {
    visualFamily: "quantum_diagram",
    svgMarkup: wrapSvg({
      title: "Nuclear notation card and atomic nucleus schematic showing nucleon and proton numbers",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: IB_CDE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* -------------------------------------------------------------------------- */
/*  Exported Plugin Registry Array & Lookup Map                               */
/* -------------------------------------------------------------------------- */

export const IB_CORE_CDE_PLUGINS: readonly DomainKindPlugin[] = [
  {
    domain: "waves",
    kind: "ib-c5-doppler-light-wavefronts",
    summary:
      "IB Physics 2025 C.5 Doppler effect: moving-source and moving-observer wavefront diagrams (SL), EM/light Doppler approximation Δf/f = Δλ/λ ≈ v/c and stellar spectral line shifts without Hubble law (SL), medical/radar Doppler applications (SL), and strictly single-mover HL acoustic Doppler equations.",
    requiredFields: [
      enumField("mode", [
        "moving-source-wavefronts",
        "moving-observer-wavefronts",
        "spectral-line-shift",
      ]),
      enumField("direction", ["approaching", "receding"]),
      numField("waveSpeedMs", "m s^-1", "[300, 360]"),
      numField("sourceFreqHz", "Hz", "[200, 2000]"),
      numField("moverSpeedMs", "m s^-1", "[10, 120]"),
      numField("restWavelengthNm", "nm", "[380, 720]"),
      numField("radialSpeedKms", "km s^-1", "[30, 9000]"),
    ],
    physicalConstraints: [
      "Strictly single-mover acoustic Doppler per IB 2025 Guide p. 50 (never both source and observer moving simultaneously).",
      "EM Doppler approximation applies strictly when radial speed v << c; zero Hubble law.",
    ],
    probeSpecs: [
      {
        kind: "ib-c5-doppler-light-wavefronts",
        mode: "moving-source-wavefronts",
        direction: "approaching",
        waveSpeedMs: 340,
        sourceFreqHz: 680,
        moverSpeedMs: 28,
        restWavelengthNm: 656,
        radialSpeedKms: 600,
      },
      {
        kind: "ib-c5-doppler-light-wavefronts",
        mode: "moving-observer-wavefronts",
        direction: "receding",
        waveSpeedMs: 340,
        sourceFreqHz: 440,
        moverSpeedMs: 34,
        restWavelengthNm: 589,
        radialSpeedKms: 450,
      },
      {
        kind: "ib-c5-doppler-light-wavefronts",
        mode: "spectral-line-shift",
        direction: "receding",
        waveSpeedMs: 340,
        sourceFreqHz: 500,
        moverSpeedMs: 25,
        restWavelengthNm: 656,
        radialSpeedKms: 750,
      },
    ],
    validate: validateC5Doppler,
    solve: solveC5Doppler,
    renderSvg: renderC5DopplerSvg,
  },
  {
    domain: "fields",
    kind: "ib-d2-magnetic-fields-electrostatics",
    summary:
      "IB Physics 2025 D.2 Electric and magnetic fields: bar magnet, straight current wire (right-hand grip rule), circular coil and air-core solenoid magnetic field patterns (SL); electrostatic charging by friction, induction, contact and earthing (SL); non-vacuum permittivity Coulomb law (SL); solid/hollow conducting sphere fields & equipotentials, parallel-plate edge effects, and up-to-four-point-charge equipotentials (HL).",
    requiredFields: [
      enumField("mode", [
        "bar-magnet",
        "straight-wire-coil-solenoid",
        "dielectric-coulomb",
        "charging-induction",
        "conducting-sphere-equipotentials",
        "parallel-plates-fringing",
        "four-point-charges",
      ]),
      enumField("magneticGeometry", [
        "bar-magnet",
        "straight-wire",
        "circular-coil",
        "solenoid",
      ]),
      enumField("wireCurrentDir", ["out", "into"]),
      numField("q1MicroC", "uC", "[0.5, 12]"),
      numField("q2MicroC", "uC", "[0.5, 12]"),
      numField("separationCm", "cm", "[2, 25]"),
      numField("relativePermittivity", undefined, "[1, 80]"),
      numField("sphereChargeNanoC", "nC", "[5, 80]"),
      numField("sphereRadiusCm", "cm", "[4, 15]"),
      numField("testRadiusCm", "cm", "[8, 40]"),
      numField("plateVoltageV", "V", "[200, 2400]"),
      numField("plateSeparationMm", "mm", "[10, 80]"),
      numField("quadChargeNanoC", "nC", "[2, 20]"),
      numField("quadHalfDiagCm", "cm", "[4, 15]"),
      enumField("quadPattern", ["all-positive", "alternating-quadrupole"]),
    ],
    physicalConstraints: [
      "Inside both solid and hollow charged conducting spheres E = 0 and V = kQ/R is constant.",
      "Dielectric permittivity satisfies ε = ε_r ε_0 with testRadiusCm > sphereRadiusCm.",
    ],
    probeSpecs: [
      {
        kind: "ib-d2-magnetic-fields-electrostatics",
        mode: "straight-wire-coil-solenoid",
        magneticGeometry: "straight-wire",
        wireCurrentDir: "out",
        q1MicroC: 4.0,
        q2MicroC: 6.0,
        separationCm: 10.0,
        relativePermittivity: 2.5,
        sphereChargeNanoC: 24.0,
        sphereRadiusCm: 8.0,
        testRadiusCm: 20.0,
        plateVoltageV: 1200,
        plateSeparationMm: 30,
        quadChargeNanoC: 6.0,
        quadHalfDiagCm: 10.0,
        quadPattern: "all-positive",
      },
      {
        kind: "ib-d2-magnetic-fields-electrostatics",
        mode: "conducting-sphere-equipotentials",
        magneticGeometry: "solenoid",
        wireCurrentDir: "into",
        q1MicroC: 3.0,
        q2MicroC: 5.0,
        separationCm: 12.0,
        relativePermittivity: 4.0,
        sphereChargeNanoC: 40.0,
        sphereRadiusCm: 10.0,
        testRadiusCm: 25.0,
        plateVoltageV: 800,
        plateSeparationMm: 20,
        quadChargeNanoC: 8.0,
        quadHalfDiagCm: 8.0,
        quadPattern: "alternating-quadrupole",
      },
      {
        kind: "ib-d2-magnetic-fields-electrostatics",
        mode: "parallel-plates-fringing",
        magneticGeometry: "bar-magnet",
        wireCurrentDir: "out",
        q1MicroC: 2.0,
        q2MicroC: 4.0,
        separationCm: 8.0,
        relativePermittivity: 6.0,
        sphereChargeNanoC: 20.0,
        sphereRadiusCm: 6.0,
        testRadiusCm: 18.0,
        plateVoltageV: 1500,
        plateSeparationMm: 25,
        quadChargeNanoC: 5.0,
        quadHalfDiagCm: 10.0,
        quadPattern: "all-positive",
      },
    ],
    validate: validateD2Fields,
    solve: solveD2Fields,
    renderSvg: renderD2FieldsSvg,
  },
  {
    domain: "em-induction",
    kind: "ib-d3-wire-force-parallel-wires",
    summary:
      "IB Physics 2025 D.3 Motion in electromagnetic fields (SL): magnetic force on angled current-carrying conductor F = BIL sin θ, force per unit length between parallel current-carrying conductors F/L = μ_0 I_1 I_2 / (2πr) with mid-plane B superposition, non-90 deg F = qvB sin θ, and zero work done by static magnetic forces.",
    requiredFields: [
      enumField("mode", [
        "angled-conductor",
        "parallel-wires",
        "angled-charge-lorentz",
      ]),
      numField("bFieldT", "T", "[0.05, 1.8]"),
      numField("current1A", "A", "[1.5, 25]"),
      numField("current2A", "A", "[1.5, 25]"),
      numField("wireLengthM", "m", "[0.15, 2.5]"),
      numField("angleDeg", "deg", "[20, 90]"),
      numField("wireSeparationCm", "cm", "[1.5, 20]"),
      boolField("sameDirection"),
      numField("particleSpeedMs", "m s^-1", "[1.0e5, 8.0e6]"),
      numField("chargeMultipleE", "e", "integer [1, 2]"),
    ],
    physicalConstraints: [
      "Parallel currents in the same direction attract; opposite currents repel; forces satisfy Newton third law regardless of unequal currents.",
      "Static magnetic force is always perpendicular to velocity and therefore does zero mechanical work.",
    ],
    probeSpecs: [
      {
        kind: "ib-d3-wire-force-parallel-wires",
        mode: "angled-conductor",
        bFieldT: 0.4,
        current1A: 6.0,
        current2A: 8.0,
        wireLengthM: 0.45,
        angleDeg: 35,
        wireSeparationCm: 5.0,
        sameDirection: true,
        particleSpeedMs: 2.5e6,
        chargeMultipleE: 1,
      },
      {
        kind: "ib-d3-wire-force-parallel-wires",
        mode: "parallel-wires",
        bFieldT: 0.5,
        current1A: 8.0,
        current2A: 12.0,
        wireLengthM: 1.5,
        angleDeg: 90,
        wireSeparationCm: 4.0,
        sameDirection: true,
        particleSpeedMs: 2.0e6,
        chargeMultipleE: 1,
      },
      {
        kind: "ib-d3-wire-force-parallel-wires",
        mode: "angled-charge-lorentz",
        bFieldT: 0.6,
        current1A: 10.0,
        current2A: 10.0,
        wireLengthM: 1.0,
        angleDeg: 30,
        wireSeparationCm: 6.0,
        sameDirection: false,
        particleSpeedMs: 2.5e6,
        chargeMultipleE: 1,
      },
    ],
    validate: validateD3Forces,
    solve: solveD3Forces,
    renderSvg: renderD3ForcesSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "ib-e2-compton-scattering-duality",
    summary:
      "IB Physics 2025 E.2 Quantum physics (HL): Compton scattering Δλ = (h / m_e c)(1 − cos θ), photon momentum p = h/λ, recoil electron kinetic energy, particle-model evidence compared with photoelectric effect, and de Broglie particle diffraction first minimum location (zero Heisenberg uncertainty).",
    requiredFields: [
      enumField("mode", ["compton-collision", "de-broglie-diffraction"]),
      numField("incidentWavelengthPm", "pm", "[15, 120]"),
      numField("scatterAngleDeg", "deg", "[30, 180]"),
      numField("acceleratingVoltageV", "V", "[400, 6000]"),
      numField("apertureOrSpacingNm", "nm", "[0.12, 0.40]"),
      numField("screenDistanceM", "m", "[0.12, 0.30]"),
    ],
    physicalConstraints: [
      "Compton shift uses IB Data Booklet h = 6.63e-34 J s, m_e = 9.11e-31 kg, c = 3.00e8 m s^-1.",
      "Strictly excludes Heisenberg uncertainty relations (retired after 2016).",
    ],
    probeSpecs: [
      {
        kind: "ib-e2-compton-scattering-duality",
        mode: "compton-collision",
        incidentWavelengthPm: 40.0,
        scatterAngleDeg: 90,
        acceleratingVoltageV: 2500,
        apertureOrSpacingNm: 0.2,
        screenDistanceM: 0.2,
      },
      {
        kind: "ib-e2-compton-scattering-duality",
        mode: "compton-collision",
        incidentWavelengthPm: 25.0,
        scatterAngleDeg: 180,
        acceleratingVoltageV: 1600,
        apertureOrSpacingNm: 0.2,
        screenDistanceM: 0.25,
      },
      {
        kind: "ib-e2-compton-scattering-duality",
        mode: "de-broglie-diffraction",
        incidentWavelengthPm: 50.0,
        scatterAngleDeg: 60,
        acceleratingVoltageV: 2500,
        apertureOrSpacingNm: 0.2,
        screenDistanceM: 0.25,
      },
    ],
    validate: validateE2Compton,
    solve: solveE2Compton,
    renderSvg: renderE2ComptonSvg,
  },
  {
    domain: "grav-astro",
    kind: "ib-e5-hr-instability-stellar-evolution",
    summary:
      "IB Physics 2025 E.5 Fusion and stars (SL): official IB Hertzsprung-Russell diagram (L/L_sun vs decreasing T) with instability strip and lines of constant radius, hydrostatic equilibrium, stellar core fusion conditions, mass-dependent evolution tracks, AU/ly/pc conversions, parallax, and stellar spectra (zero Cepheids, zero Hubble law, zero Jeans mass).",
    requiredFields: [
      enumField("mode", [
        "hr-diagram-full",
        "stellar-evolution-tracks",
        "hydrostatic-parallax",
      ]),
      numField("starTempK", "K", "[2800, 30000]"),
      numField("starLumSolar", "L_sun", "[1e-3, 1e5]"),
      numField("parallaxArcsec", "arcsec", "[0.01, 0.80]"),
      numField("distanceLyInput", "ly", "[2, 200]"),
      enumField("starClass", [
        "main-sequence",
        "red-giant",
        "supergiant",
        "white-dwarf",
        "instability-strip",
      ]),
      enumField("stellarMassClass", ["low-mass", "high-mass"]),
    ],
    physicalConstraints: [
      "E.5 has zero AHL content in IB Physics 2025; HR axes strictly plot Luminosity vs decreasing Surface Temperature.",
      "Zero Cepheid period-luminosity calculations, zero Hubble law, and zero Jeans mass.",
    ],
    probeSpecs: [
      {
        kind: "ib-e5-hr-instability-stellar-evolution",
        mode: "hr-diagram-full",
        starTempK: 3600,
        starLumSolar: 400,
        parallaxArcsec: 0.25,
        distanceLyInput: 16.3,
        starClass: "red-giant",
        stellarMassClass: "low-mass",
      },
      {
        kind: "ib-e5-hr-instability-stellar-evolution",
        mode: "stellar-evolution-tracks",
        starTempK: 20000,
        starLumSolar: 25000,
        parallaxArcsec: 0.0125,
        distanceLyInput: 65.2,
        starClass: "supergiant",
        stellarMassClass: "high-mass",
      },
      {
        kind: "ib-e5-hr-instability-stellar-evolution",
        mode: "hydrostatic-parallax",
        starTempK: 14500,
        starLumSolar: 0.01,
        parallaxArcsec: 0.25,
        distanceLyInput: 16.3,
        starClass: "white-dwarf",
        stellarMassClass: "low-mass",
      },
    ],
    validate: validateE5Stars,
    solve: solveE5Stars,
    renderSvg: renderE5StarsSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "ib-e1-bohr-mvr-spectra-notation",
    summary:
      "IB Physics 2025 E.1 Structure of the atom: SL nuclear notation ^A_Z X and emission vs absorption spectral barcode matching for chemical composition, plus HL Bohr angular momentum quantization mvr = nh/(2π) and discrete hydrogen energy levels E_n = −13.6/n^2 eV.",
    requiredFields: [
      enumField("mode", [
        "bohr-orbits-ladder",
        "spectral-barcode-match",
        "nuclide-notation-card",
      ]),
      numField("nUpper", undefined, "integer [2, 5]"),
      numField("nLower", undefined, "integer [1, 4]"),
      numField("bohrOrbitN", undefined, "integer [1, 4]"),
      numField("bohrR1Pm", "pm", "[52.8, 53.2]"),
      numField("nucleonA", undefined, "integer [12, 238]"),
      numField("protonZ", undefined, "integer [6, 92]"),
      enumField("elementSymbol", ["C", "N", "O", "Na", "Fe", "U", "Ra", "Co"]),
      enumField("unknownMatchElement", ["Element P", "Element Q", "Element R"]),
    ],
    physicalConstraints: [
      "Bohr energy levels E_n = -13.6/n^2 eV and mvr = nh/(2π) apply strictly to hydrogen (HL).",
      "nLower < nUpper and protonZ < nucleonA; recall of chemical element symbols is never required.",
    ],
    probeSpecs: [
      {
        kind: "ib-e1-bohr-mvr-spectra-notation",
        mode: "bohr-orbits-ladder",
        nUpper: 4,
        nLower: 2,
        bohrOrbitN: 3,
        bohrR1Pm: 52.9,
        nucleonA: 235,
        protonZ: 92,
        elementSymbol: "U",
        unknownMatchElement: "Element P",
      },
      {
        kind: "ib-e1-bohr-mvr-spectra-notation",
        mode: "spectral-barcode-match",
        nUpper: 3,
        nLower: 2,
        bohrOrbitN: 2,
        bohrR1Pm: 52.9,
        nucleonA: 60,
        protonZ: 27,
        elementSymbol: "Co",
        unknownMatchElement: "Element Q",
      },
      {
        kind: "ib-e1-bohr-mvr-spectra-notation",
        mode: "nuclide-notation-card",
        nUpper: 2,
        nLower: 1,
        bohrOrbitN: 1,
        bohrR1Pm: 52.9,
        nucleonA: 235,
        protonZ: 92,
        elementSymbol: "U",
        unknownMatchElement: "Element R",
      },
    ],
    validate: validateE1Bohr,
    solve: solveE1Bohr,
    renderSvg: renderE1BohrSvg,
  },
];

export const IB_CORE_CDE_PLUGINS_BY_KIND: Readonly<
  Record<IbCoreCdeKind, DomainKindPlugin>
> = Object.fromEntries(
  IB_CORE_CDE_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Record<IbCoreCdeKind, DomainKindPlugin>;
