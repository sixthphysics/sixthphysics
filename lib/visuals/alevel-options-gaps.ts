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
/*  AQA 7408 Data & Formulae Sheet v1.7 Constants                             */
/* -------------------------------------------------------------------------- */

export const ALEVEL_OG_GRAVITY_MS2 = 9.81;
export const ALEVEL_OG_SPEED_OF_LIGHT_MS = 3.0e8;
export const ALEVEL_OG_PLANCK_JS = 6.63e-34;
export const ALEVEL_OG_ELEMENTARY_CHARGE_C = 1.6e-19;
export const ALEVEL_OG_ELECTRON_MASS_KG = 9.11e-31;
export const ALEVEL_OG_PROTON_MASS_KG = 1.673e-27;
export const ALEVEL_OG_ELECTRON_REST_MEV = 0.510999;
export const ALEVEL_OG_PROTON_REST_MEV = 938.257;
export const ALEVEL_OG_NEWTON_G = 6.67e-11;
export const ALEVEL_OG_STEFAN_SIGMA = 5.67e-8;
export const ALEVEL_OG_WIEN_ALPHA = 2.9e-3;
export const ALEVEL_OG_HUBBLE_H = 65;
export const ALEVEL_OG_PARSEC_M = 3.08e16;
export const ALEVEL_OG_SOLAR_MASS_KG = 1.99e30;
export const ALEVEL_OG_SOLAR_RADIUS_M = 6.96e8;
export const ALEVEL_OG_EAR_THRESHOLD_I0 = 1.0e-12;

export const ALEVEL_OG_RENDERER_VERSION =
  "sixthphysics/alevel-options-gaps-svg/1.0.0";

export const ALEVEL_OPTIONS_GAPS_KINDS = [
  "al-og-med-ecg-action-potential",
  "al-og-med-fibre-endoscopy",
  "al-og-med-mri-larmor-rf",
  "al-og-med-ear-ossicles-curves",
  "al-og-med-xray-ftp-fluoroscopy",
  "al-og-med-tracers-pmt-radiotherapy",
  "al-og-astro-spectral-balmer",
  "al-og-astro-hr-blackbody-aqa",
  "al-og-astro-bigbang-cmbr-binaries",
  "al-og-tp-uv-catastrophe-planck",
  "al-og-tp-discharge-rel-mass",
  "al-og-elec-hall-mosfet-curves",
  "al-og-elec-comms-bode-waveforms",
  "al-og-eng-nonuniform-angular-graphs",
] as const;

export type AlevelOptionsGapsKind = (typeof ALEVEL_OPTIONS_GAPS_KINDS)[number];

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

function fmtTick(v: number): string {
  if (Math.abs(v) < 1e-9) return "0";
  const r = Math.round(v * 1000) / 1000;
  return r < 0 ? `−${Math.abs(r)}` : String(r);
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
  const raw = (options?.id ?? "alog")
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
  expected: AlevelOptionsGapsKind,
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

/* ========================================================================== */
/*  1. al-og-med-ecg-action-potential (Option 3.10.3.1 — Graphs)              */
/* ========================================================================== */

function validateEcg(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-ecg-action-potential", issues);
  if (spec.mode !== "normal-sinus" && spec.mode !== "electrode-setup") {
    issues.push('mode must be "normal-sinus" or "electrode-setup"');
  }
  if (!inRange(spec.rrIntervalS, 0.45, 1.35)) {
    issues.push("rrIntervalS must be in [0.45, 1.35] s");
  }
  if (!inRange(spec.rPeakMv, 0.6, 2.0)) {
    issues.push("rPeakMv must be in [0.6, 2.0] mV");
  }
  if (!inRange(spec.pPeakMv, 0.08, 0.3)) {
    issues.push("pPeakMv must be in [0.08, 0.30] mV");
  }
  if (!inRange(spec.tPeakMv, 0.15, 0.5)) {
    issues.push("tPeakMv must be in [0.15, 0.50] mV");
  }
  if (!inRange(spec.qrsDurationS, 0.06, 0.12)) {
    issues.push("qrsDurationS must be in [0.06, 0.12] s");
  }
  if (!inRange(spec.ampGain, 100, 2000)) {
    issues.push("ampGain must be in [100, 2000]");
  }
  return { valid: issues.length === 0, issues };
}

function solveEcg(spec: Record<string, unknown>): DomainSolveOutput {
  const rr = spec.rrIntervalS as number;
  const rPeak = spec.rPeakMv as number;
  const pPeak = spec.pPeakMv as number;
  const tPeak = spec.tPeakMv as number;
  const qrs = spec.qrsDurationS as number;
  const gain = spec.ampGain as number;

  const heartRateBpm = 60 / rr;
  const beatFrequencyHz = 1 / rr;
  const amplifiedRPeakV = rPeak * 1e-3 * gain;
  const twoBeatDurationS = 2 * rr;
  const rToPRatio = rPeak / pPeak;

  const quantities: VerifiedQuantityMap = {
    rrIntervalS: rr,
    rPeakMv: rPeak,
    pPeakMv: pPeak,
    tPeakMv: tPeak,
    qrsDurationS: qrs,
    ampGain: gain,
    heartRateBpm,
    beatFrequencyHz,
    amplifiedRPeakV,
    twoBeatDurationS,
    rToPRatio,
    pWaveProcess: "atrial depolarisation",
    qrsProcess: "ventricular depolarisation",
    tWaveProcess: "ventricular repolarisation",
    electrodePrepPrinciple:
      "conducting gel lowers contact resistance and high input resistance prevents loading",
    ecgLorSummary:
      "atrial depolarisation P wave ventricular depolarisation QRS ventricular repolarisation T wave",
  };
  return {
    solverId: "sixthphysics/al-og-med-ecg/1.0.0",
    quantities,
    publicNumbers: [rr, rPeak, pPeak, tPeak, qrs, gain],
  };
}

function evalEcgMv(
  tau: number,
  rr: number,
  pMv: number,
  rMv: number,
  tMv: number,
  qrsS: number,
): number {
  const t = ((tau % rr) + rr) % rr;
  const tP = 0.16 * rr;
  const tQ = 0.3 * rr;
  const tR = tQ + 0.4 * qrsS;
  const tS = tQ + 0.85 * qrsS;
  const tT = tR + 0.28 * rr;
  const gauss = (x: number, mu: number, sig: number, amp: number) =>
    amp * Math.exp(-0.5 * ((x - mu) / sig) ** 2);

  return (
    gauss(t, tP, 0.032 * rr, pMv) +
    gauss(t, tQ, 0.14 * qrsS, -0.14 * rMv) +
    gauss(t, tR, 0.16 * qrsS, rMv) +
    gauss(t, tS, 0.15 * qrsS, -0.22 * rMv) +
    gauss(t, tT, 0.055 * rr, tMv)
  );
}

function renderEcgSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "normal-sinus" | "electrode-setup";
  const rr = spec.rrIntervalS as number;
  const rPeak = spec.rPeakMv as number;
  const pPeak = spec.pPeakMv as number;
  const tPeak = spec.tPeakMv as number;
  const qrs = spec.qrsDurationS as number;
  const gain = spec.ampGain as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];

  if (mode === "electrode-setup") {
    const arrId = safeMarkerId("ecg-arr", options);
    const defs = arrowMarkerDef(arrId, "#0f766e");
    const parts: string[] = [];
    parts.push(
      svgText(320, 26, "Surface ECG Measurement Chain", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Patient torso silhouette box
    parts.push(
      `<rect x="34" y="64" width="144" height="218" rx="22" fill="#f8fafc" stroke="#475569" stroke-width="2"/>`,
    );
    parts.push(
      svgText(106, 90, "Patient (at rest)", {
        size: 12,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    // Heart icon ellipse
    parts.push(
      `<ellipse cx="114" cy="158" rx="22" ry="26" fill="#fee2e2" stroke="#dc2626" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(114, 162, "Heart", {
        size: 10.5,
        weight: "600",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    // Electrodes
    const elecs: Array<[number, number, string]> = [
      [66, 124, "RA"],
      [146, 124, "LA"],
      [146, 232, "LL"],
    ];
    for (const [ex, ey, lbl] of elecs) {
      parts.push(
        `<circle cx="${ex}" cy="${ey}" r="11" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.8"/>`,
      );
      parts.push(
        svgText(ex, ey + 4, lbl, {
          size: 10,
          weight: "700",
          fill: "#115e59",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(106, 266, "Ag/AgCl + gel pads", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Shielded leads
    parts.push(
      `<path d="M 157 124 L 224 124 L 224 152 L 264 152" fill="none" stroke="#0f766e" stroke-width="2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<path d="M 157 232 L 224 232 L 224 196 L 264 196" fill="none" stroke="#0f766e" stroke-width="2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<rect x="188" y="138" width="56" height="72" rx="6" fill="none" stroke="#64748b" stroke-width="1.4" stroke-dasharray="4 3"/>`,
    );
    parts.push(
      svgText(216, 130, "Shielded", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );
    parts.push(
      svgText(216, 224, "leads", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Differential Amplifier triangle
    parts.push(
      `<polygon points="270,118 270,230 398,174" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2.2"/>`,
    );
    parts.push(
      svgText(286, 156, "+", {
        size: 14,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    parts.push(
      svgText(286, 202, "−", {
        size: 14,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    parts.push(
      svgText(328, 170, "Diff. Amp", {
        size: 11,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    if (!hidden.has("ampGain")) {
      publicNumbers.push(gain);
      parts.push(
        svgText(328, 186, `Gain = ${fmtVal(gain, 3)}`, {
          size: 10,
          fill: "#1e40af",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(334, 248, "High R input", {
        size: 11,
        fill: "#334155",
        publicLabels,
      }),
    );

    // Output arrow to monitor
    parts.push(
      `<line x1="398" y1="174" x2="452" y2="174" stroke="#0f766e" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
    );
    // Monitor display box
    parts.push(
      `<rect x="458" y="106" width="150" height="136" rx="10" fill="#fef2f2" stroke="#991b1b" stroke-width="2"/>`,
    );
    parts.push(
      svgText(533, 126, "ECG Trace Monitor", {
        size: 11,
        weight: "700",
        fill: "#7f1d1d",
        publicLabels,
      }),
    );
    const miniPts: Array<[number, number]> = [];
    for (let i = 0; i <= 60; i += 1) {
      const frac = i / 60;
      const mv = evalEcgMv(frac * rr, rr, pPeak, rPeak, tPeak, qrs);
      miniPts.push([472 + frac * 122, 206 - (mv / rPeak) * 54]);
    }
    parts.push(
      `<path d="${buildPolylinePath(miniPts)}" fill="none" stroke="#dc2626" stroke-width="2.1"/>`,
    );
    if (!hidden.has("rPeakMv")) {
      publicNumbers.push(rPeak);
      parts.push(
        svgText(533, 232, `Input R peak: ${fmtVal(rPeak, 3)} mV`, {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(
        320,
        326,
        "Surface potential ~ 1 mV amplified cleanly with minimal mains hum or muscle artefact",
        { size: 11, fill: "#475569", publicLabels },
      ),
    );

    return {
      visualFamily: "cartesian_plot",
      svgMarkup: wrapSvg({
        title: "Surface ECG electrode and differential amplifier schematic",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Normal sinus ECG trace
  const x0 = 72;
  const y0 = 46;
  const w = 524;
  const h = 250;
  const tMax = Math.max(1.8, Math.ceil((2.35 * rr) * 5) / 5);
  const yMinMv = -0.5;
  const yMaxMv = Math.max(1.5, Math.ceil((rPeak + 0.35) * 2) / 2);

  const mapX = (t: number) => x0 + (t / tMax) * w;
  const mapY = (mv: number) => y0 + h - ((mv - yMinMv) / (yMaxMv - yMinMv)) * h;

  const arrId = safeMarkerId("rr-arr", options);
  const defs = arrowMarkerDef(arrId, "#0369a1");
  const parts: string[] = [];

  parts.push(
    svgText(320, 26, "Normal Human Electrocardiogram (ECG)", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // ECG paper grid
  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#fff7f7" stroke="#64748b" stroke-width="1.4"/>`,
  );
  const tStep = 0.2;
  for (let t = 0; t <= tMax + 1e-6; t += tStep) {
    const px = mapX(t);
    const isMajor = Math.abs(Math.round(t / 0.4) * 0.4 - t) < 1e-4;
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="${isMajor ? "#fca5a5" : "#fee2e2"}" stroke-width="${isMajor ? 1.1 : 0.7}"/>`,
    );
    if (isMajor) {
      publicNumbers.push(Math.round(t * 10) / 10);
      parts.push(
        svgText(px, y0 + h + 18, fmtTick(Math.round(t * 10) / 10), {
          size: 11,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
  }
  const yStep = 0.5;
  for (let mv = yMinMv; mv <= yMaxMv + 1e-6; mv += yStep) {
    const py = mapY(mv);
    const isZero = Math.abs(mv) < 1e-6;
    parts.push(
      `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="${isZero ? "#64748b" : "#fca5a5"}" stroke-width="${isZero ? 1.3 : 0.9}" ${isZero ? 'stroke-dasharray="4 3"' : ""}/>`,
    );
    publicNumbers.push(Math.round(mv * 10) / 10);
    parts.push(
      svgText(x0 - 8, py + 4, fmtTick(Math.round(mv * 10) / 10), {
        anchor: "end",
        size: 11,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Axis titles
  parts.push(
    svgText(x0 + w / 2, 344, "Time t / s", {
      size: 12.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(22, y0 + h / 2, "Potential V / mV", {
      size: 12.5,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 22 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  // Waveform polyline
  const samples = 420;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= samples; i += 1) {
    const t = (i / samples) * tMax;
    const mv = evalEcgMv(t, rr, pPeak, rPeak, tPeak, qrs);
    pts.push([mapX(t), mapY(mv)]);
  }
  parts.push(
    `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#b91c1c" stroke-width="2.4" stroke-linejoin="round"/>`,
  );

  // Label P, Q, R, S, T on first cycle
  const tP = 0.16 * rr;
  const tQ = 0.3 * rr;
  const tR1 = tQ + 0.4 * qrs;
  const tS = tQ + 0.85 * qrs;
  const tT = tR1 + 0.28 * rr;
  const tR2 = tR1 + rr;

  parts.push(
    svgText(mapX(tP), mapY(pPeak) - 10, "P", {
      size: 13,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(mapX(tQ) - 8, mapY(-0.14 * rPeak) + 16, "Q", {
      size: 12.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(mapX(tR1), mapY(rPeak) - 10, "R", {
      size: 13.5,
      weight: "700",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  parts.push(
    svgText(mapX(tS) + 8, mapY(-0.22 * rPeak) + 16, "S", {
      size: 12.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(mapX(tT), mapY(tPeak) - 10, "T", {
      size: 13,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  if (tR2 < tMax - 0.05) {
    parts.push(
      svgText(mapX(tR2), mapY(rPeak) - 10, "R", {
        size: 13.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    // R-R bracket
    const yBr = Math.max(y0 + 18, mapY(rPeak) - 24);
    parts.push(
      `<line x1="${c(mapX(tR1))}" y1="${c(yBr)}" x2="${c(mapX(tR2))}" y2="${c(yBr)}" stroke="#0369a1" stroke-width="1.6" marker-start="url(#${arrId})" marker-end="url(#${arrId})"/>`,
    );
    if (!hidden.has("rrIntervalS")) {
      publicNumbers.push(rr);
      parts.push(
        svgText((mapX(tR1) + mapX(tR2)) / 2, yBr - 6, `T(R–R) = ${fmtVal(rr, 3)} s`, {
          size: 11.5,
          weight: "600",
          fill: "#0369a1",
          publicLabels,
        }),
      );
    } else {
      parts.push(
        svgText((mapX(tR1) + mapX(tR2)) / 2, yBr - 6, "R–R interval", {
          size: 11.5,
          weight: "600",
          fill: "#0369a1",
          publicLabels,
        }),
      );
    }
  }

  return {
    visualFamily: "cartesian_plot",
    svgMarkup: wrapSvg({
      title: "Normal human ECG trace showing P, Q, R, S, T peaks",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  2. al-og-med-fibre-endoscopy (Option 3.10.4.2 — Optics & SHM)             */
/* ========================================================================== */

function validateEndoscopy(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-fibre-endoscopy", issues);
  if (spec.mode !== "tir-fibre" && spec.mode !== "endoscope-bundles") {
    issues.push('mode must be "tir-fibre" or "endoscope-bundles"');
  }
  if (!inRange(spec.nCore, 1.44, 1.72)) {
    issues.push("nCore must be in [1.44, 1.72]");
  }
  if (!inRange(spec.nCladding, 1.32, 1.62)) {
    issues.push("nCladding must be in [1.32, 1.62]");
  }
  if (
    isNum(spec.nCore) &&
    isNum(spec.nCladding) &&
    spec.nCladding >= spec.nCore - 0.02
  ) {
    issues.push("nCladding must be strictly less than nCore by at least 0.02");
  }
  if (!inRange(spec.coreDiameterUm, 5, 80)) {
    issues.push("coreDiameterUm must be in [5, 80] um");
  }
  if (!inRange(spec.bundleLengthM, 0.4, 2.2)) {
    issues.push("bundleLengthM must be in [0.4, 2.2] m");
  }
  return { valid: issues.length === 0, issues };
}

function solveEndoscopy(spec: Record<string, unknown>): DomainSolveOutput {
  const n1 = spec.nCore as number;
  const n2 = spec.nCladding as number;
  const dUm = spec.coreDiameterUm as number;
  const lenM = spec.bundleLengthM as number;

  const sinCriticalAngle = n2 / n1;
  const criticalAngleRad = Math.asin(sinCriticalAngle);
  const criticalAngleDeg = (criticalAngleRad * 180) / Math.PI;
  const numericalAperture = Math.sqrt(n1 * n1 - n2 * n2);
  const maxAcceptanceAngleDeg =
    (Math.asin(Math.min(0.9999, numericalAperture)) * 180) / Math.PI;
  const speedInCoreMs = ALEVEL_OG_SPEED_OF_LIGHT_MS / n1;
  const minTransitTimeNs = (lenM / speedInCoreMs) * 1e9;
  const maxTransitTimeNs = ((lenM * n1) / (n2 * speedInCoreMs)) * 1e9;

  const quantities: VerifiedQuantityMap = {
    nCore: n1,
    nCladding: n2,
    coreDiameterUm: dUm,
    bundleLengthM: lenM,
    sinCriticalAngle,
    criticalAngleRad,
    criticalAngleDeg,
    numericalAperture,
    maxAcceptanceAngleDeg,
    speedInCoreMs,
    minTransitTimeNs,
    maxTransitTimeNs,
    coherentRole:
      "coherent fibre bundle preserves spatial order of fibres to form an image",
    nonCoherentRole:
      "non-coherent fibre bundle guides illumination light to internal tissue",
    claddingPurpose:
      "lower refractive index cladding ensures total internal reflection and prevents cross-talk",
    bendingLimitReason:
      "sharp bending reduces angle of incidence below the critical angle causing light leakage",
    endoscopyAdvantage:
      "keyhole internal imaging avoids ionising radiation and reduces surgical trauma",
  };
  return {
    solverId: "sixthphysics/al-og-med-endoscopy/1.0.0",
    quantities,
    publicNumbers: [n1, n2, dUm, lenM],
  };
}

function renderEndoscopySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "tir-fibre" | "endoscope-bundles";
  const n1 = spec.nCore as number;
  const n2 = spec.nCladding as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("endo-arr", options);
  const defs = arrowMarkerDef(arrId, "#dc2626");
  const parts: string[] = [];

  if (mode === "endoscope-bundles") {
    parts.push(
      svgText(320, 26, "Flexible Medical Endoscope Optical System", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Light source box
    parts.push(
      `<rect x="24" y="64" width="114" height="58" rx="8" fill="#fef9c3" stroke="#ca8a04" stroke-width="2"/>`,
    );
    parts.push(
      svgText(81, 89, "Cold Light", {
        size: 11.5,
        weight: "700",
        fill: "#854d0e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(81, 106, "Source", {
        size: 11,
        fill: "#854d0e",
        publicLabels,
      }),
    );

    // Eyepiece / camera box
    parts.push(
      `<rect x="24" y="218" width="114" height="62" rx="8" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2"/>`,
    );
    parts.push(
      svgText(81, 244, "Eyepiece /", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(81, 262, "CCD Camera", {
        size: 11,
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    // Flexible outer sheath
    parts.push(
      `<path d="M 150 74 C 280 74, 320 130, 476 130 L 476 266 C 320 266, 280 284, 150 284 Z" fill="#f1f5f9" stroke="#64748b" stroke-width="2"/>`,
    );

    // Non-coherent illumination bundle (upper)
    parts.push(
      `<path d="M 138 92 C 276 92, 324 148, 476 148" fill="none" stroke="#eab308" stroke-width="11" stroke-linecap="round"/>`,
    );
    parts.push(
      `<path d="M 138 92 C 276 92, 324 148, 476 148" fill="none" stroke="#fde047" stroke-width="3" stroke-dasharray="6 4"/>`,
    );
    parts.push(
      svgText(314, 92, "Non-coherent bundle (illumination)", {
        size: 11,
        weight: "600",
        fill: "#854d0e",
        publicLabels,
      }),
    );

    // Coherent imaging bundle (lower)
    parts.push(
      `<path d="M 138 248 C 276 248, 324 234, 476 234" fill="none" stroke="#2563eb" stroke-width="13" stroke-linecap="round"/>`,
    );
    for (const dy of [-3, 0, 3]) {
      parts.push(
        `<path d="M 138 ${248 + dy} C 276 ${248 + dy}, 324 ${234 + dy}, 476 ${234 + dy}" fill="none" stroke="#dbeafe" stroke-width="1.2"/>`,
      );
    }
    parts.push(
      svgText(314, 294, "Coherent ordered bundle (image)", {
        size: 11,
        weight: "600",
        fill: "#1e40af",
        publicLabels,
      }),
    );

    // Instrument / biopsy channel
    parts.push(
      `<path d="M 156 176 C 280 176, 330 190, 476 190" fill="none" stroke="#0f766e" stroke-width="6" stroke-dasharray="10 4"/>`,
    );
    parts.push(
      svgText(314, 172, "Biopsy / instrument channel", {
        size: 10.5,
        fill: "#0f766e",
        publicLabels,
      }),
    );

    // Distal lens + internal tissue
    parts.push(
      `<ellipse cx="484" cy="234" rx="7" ry="16" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="1.6"/>`,
    );
    parts.push(
      `<path d="M 556 106 Q 596 194, 556 284" fill="none" stroke="#be123c" stroke-width="4"/>`,
    );
    parts.push(
      `<polygon points="480,148 564,124 564,256 480,158" fill="#fef08a" fill-opacity="0.32"/>`,
    );
    parts.push(
      svgText(588, 198, "Internal", {
        size: 11,
        weight: "600",
        fill: "#9f1239",
        publicLabels,
      }),
    );
    parts.push(
      svgText(588, 214, "tissue", {
        size: 11,
        weight: "600",
        fill: "#9f1239",
        publicLabels,
      }),
    );
    parts.push(
      svgText(506, 276, "Objective lens", {
        size: 10.5,
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    parts.push(
      svgText(
        320,
        336,
        "Identical fibre mapping at both ends preserves the internal image",
        { size: 11, fill: "#475569", publicLabels },
      ),
    );

    return {
      visualFamily: "ray_optics",
      svgMarkup: wrapSvg({
        title: "Flexible medical endoscope showing coherent and non-coherent fibre bundles",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Step-index TIR fibre cross-section
  parts.push(
    svgText(320, 26, "Step-Index Medical Optical Fibre — Total Internal Reflection", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Cladding & core rectangles
  parts.push(
    `<rect x="116" y="76" width="464" height="192" fill="#e2e8f0" stroke="#475569" stroke-width="1.6"/>`,
  );
  parts.push(
    `<rect x="116" y="114" width="464" height="116" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.8"/>`,
  );

  // Labels for n1, n2
  if (!hidden.has("nCladding")) {
    publicNumbers.push(n2);
    parts.push(
      svgText(564, 100, `Cladding n₂ = ${fmtVal(n2, 3)}`, {
        anchor: "end",
        size: 11.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  } else {
    parts.push(
      svgText(564, 100, "Cladding n₂", {
        anchor: "end",
        size: 11.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  if (!hidden.has("nCore")) {
    publicNumbers.push(n1);
    parts.push(
      svgText(564, 218, `Glass core n₁ = ${fmtVal(n1, 3)}`, {
        anchor: "end",
        size: 11.5,
        weight: "600",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
  } else {
    parts.push(
      svgText(564, 218, "Glass core n₁", {
        anchor: "end",
        size: 11.5,
        weight: "600",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
  }

  // Axis & normal lines
  parts.push(
    `<line x1="36" y1="172" x2="594" y2="172" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/>`,
  );
  parts.push(
    `<line x1="234" y1="84" x2="234" y2="156" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 3"/>`,
  );

  // Ray path: air -> end face -> upper TIR -> lower TIR -> upper TIR -> exit
  parts.push(
    `<polyline points="42,214 116,172 234,114 396,230 554,114 580,132" fill="none" stroke="#dc2626" stroke-width="2.4" marker-mid="url(#${arrId})"/>`,
  );
  parts.push(
    svgText(66, 160, "Air (n = 1.00)", {
      size: 11,
      fill: "#475569",
      publicLabels,
    }),
  );
  parts.push(
    svgText(214, 134, "θ", {
      size: 13,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );
  parts.push(
    svgText(254, 134, "θ", {
      size: 13,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );
  parts.push(
    svgText(234, 64, "Normal at core–cladding boundary", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  parts.push(
    svgText(
      320,
      308,
      "Total internal reflection occurs when θ > θc with sin θc = n₂ / n₁",
      { size: 12, weight: "600", fill: "#0f172a", publicLabels },
    ),
  );
  parts.push(
    svgText(
      320,
      334,
      "Excessive bending lowers θ below θc and allows light to escape into the cladding",
      { size: 11, fill: "#475569", publicLabels },
    ),
  );

  return {
    visualFamily: "ray_optics",
    svgMarkup: wrapSvg({
      title: "Step-index medical optical fibre showing core, cladding and total internal reflection",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  3. al-og-med-mri-larmor-rf (Option 3.10.4.3 — EM Induction)               */
/* ========================================================================== */

function validateMri(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-mri-larmor-rf", issues);
  if (spec.mode !== "scanner-bore" && spec.mode !== "rf-excitation") {
    issues.push('mode must be "scanner-bore" or "rf-excitation"');
  }
  if (!inRange(spec.mainFieldT, 0.5, 7.0)) {
    issues.push("mainFieldT must be in [0.5, 7.0] T");
  }
  if (!inRange(spec.gradientFieldTm, 0.005, 0.08)) {
    issues.push("gradientFieldTm must be in [0.005, 0.08] T m^-1");
  }
  if (!inRange(spec.sliceOffsetM, 0.02, 0.3)) {
    issues.push("sliceOffsetM must be in [0.02, 0.30] m");
  }
  if (!inRange(spec.sliceThicknessMm, 1.0, 10.0)) {
    issues.push("sliceThicknessMm must be in [1.0, 10.0] mm");
  }
  if (!inRange(spec.gyromagneticMHzPerT, 42.0, 43.0)) {
    issues.push("gyromagneticMHzPerT must be in [42.0, 43.0] MHz T^-1");
  }
  return { valid: issues.length === 0, issues };
}

function solveMri(spec: Record<string, unknown>): DomainSolveOutput {
  const b0 = spec.mainFieldT as number;
  const grad = spec.gradientFieldTm as number;
  const offset = spec.sliceOffsetM as number;
  const thickMm = spec.sliceThicknessMm as number;
  const gammaBar = spec.gyromagneticMHzPerT as number;

  const larmorFrequencyMHz = gammaBar * b0;
  const larmorFrequencyHz = larmorFrequencyMHz * 1e6;
  const rfWavelengthM = ALEVEL_OG_SPEED_OF_LIGHT_MS / larmorFrequencyHz;
  const rfPhotonEnergyJ = ALEVEL_OG_PLANCK_JS * larmorFrequencyHz;
  const rfPhotonEnergyEv = rfPhotonEnergyJ / ALEVEL_OG_ELEMENTARY_CHARGE_C;
  const sliceFieldT = b0 + grad * offset;
  const sliceLarmorFrequencyMHz = gammaBar * sliceFieldT;
  const sliceFrequencyShiftKHz = gammaBar * grad * offset * 1e3;
  const sliceBandwidthKHz = gammaBar * grad * (thickMm * 1e-3) * 1e3;

  const quantities: VerifiedQuantityMap = {
    mainFieldT: b0,
    gradientFieldTm: grad,
    sliceOffsetM: offset,
    sliceThicknessMm: thickMm,
    gyromagneticMHzPerT: gammaBar,
    larmorFrequencyMHz,
    larmorFrequencyHz,
    rfWavelengthM,
    rfPhotonEnergyJ,
    rfPhotonEnergyEv,
    sliceFieldT,
    sliceLarmorFrequencyMHz,
    sliceFrequencyShiftKHz,
    sliceBandwidthKHz,
    protonPrecessionPrinciple:
      "spinning hydrogen nuclei align parallel and precess about the superconducting magnetic field",
    gradientCoilRole:
      "gradient field coils vary magnetic flux density across the patient to scan successive small regions",
    rfExcitationCycle:
      "short radio frequency pulses excite proton spin states and emitted RF signals on de-excitation build the image",
    mriSafetyProfile:
      "non-ionising radio frequency radiation excludes ferromagnetic implants and pacemakers",
    mriLorSummary:
      "protons align parallel precess gradient coils select small regions short RF pulses excite emitted RF computer image",
  };
  return {
    solverId: "sixthphysics/al-og-med-mri/1.0.0",
    quantities,
    publicNumbers: [b0, grad, offset, thickMm, gammaBar],
  };
}

function renderMriSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "scanner-bore" | "rf-excitation";
  const b0 = spec.mainFieldT as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrBlue = safeMarkerId("mri-b", options);
  const arrRed = safeMarkerId("mri-r", options);
  const defs =
    arrowMarkerDef(arrBlue, "#1d4ed8") + arrowMarkerDef(arrRed, "#dc2626");
  const parts: string[] = [];

  if (mode === "rf-excitation") {
    parts.push(
      svgText(320, 26, "Hydrogen Proton Precession & RF Excitation Cycle", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: precession cone
    parts.push(
      `<rect x="26" y="48" width="276" height="270" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(164, 72, "1. Precession in Main Field B₀", {
        size: 12,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      `<line x1="164" y1="286" x2="164" y2="96" stroke="#1d4ed8" stroke-width="2.4" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      svgText(184, 108, !hidden.has("mainFieldT") ? `B₀ = ${fmtVal(b0, 3)} T` : "B₀", {
        anchor: "start",
        size: 11.5,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    if (!hidden.has("mainFieldT")) publicNumbers.push(b0);

    // Precession ellipse & tilted spin axis
    parts.push(
      `<ellipse cx="164" cy="146" rx="54" ry="15" fill="none" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="5 3"/>`,
    );
    parts.push(
      `<line x1="164" y1="230" x2="210" y2="144" stroke="#dc2626" stroke-width="2.6" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      `<circle cx="164" cy="230" r="14" fill="#fee2e2" stroke="#dc2626" stroke-width="2"/>`,
    );
    parts.push(
      svgText(164, 234, "p⁺", {
        size: 11.5,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(164, 304, "Spinning ¹H nucleus precesses at fL", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right panel: RF excitation & de-excitation
    parts.push(
      `<rect x="322" y="48" width="292" height="270" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(468, 72, "2. Short RF Pulse & Signal Emission", {
        size: 12,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    // Two spin energy levels
    parts.push(
      `<line x1="398" y1="138" x2="546" y2="138" stroke="#334155" stroke-width="2.2"/>`,
    );
    parts.push(
      `<line x1="398" y1="236" x2="546" y2="236" stroke="#334155" stroke-width="2.2"/>`,
    );
    parts.push(
      svgText(554, 142, "Excited state", {
        anchor: "start",
        size: 10,
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(554, 240, "Aligned state", {
        anchor: "start",
        size: 10,
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Upward excitation arrow
    parts.push(
      `<line x1="436" y1="232" x2="436" y2="144" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrRed})"/>`,
    );
    parts.push(
      svgText(374, 186, "Short RF", {
        size: 10.5,
        weight: "600",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    parts.push(
      svgText(374, 200, "pulse in", {
        size: 10.5,
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    // Downward de-excitation arrow
    parts.push(
      `<line x1="504" y1="144" x2="504" y2="232" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      svgText(556, 186, "Emitted RF", {
        size: 10.5,
        weight: "600",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    parts.push(
      svgText(556, 200, "to receiver", {
        size: 10.5,
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    parts.push(
      svgText(468, 286, "Detected RF signals reconstructed by computer", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );
    parts.push(
      svgText(468, 304, "Non-ionising low-energy radio photons", {
        size: 10.5,
        fill: "#0f766e",
        publicLabels,
      }),
    );

    return {
      visualFamily: "em_induction",
      svgMarkup: wrapSvg({
        title: "MRI proton precession and short RF pulse excitation cycle",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Scanner bore cutaway
  parts.push(
    svgText(320, 26, "Magnetic Resonance (MR) Scanner Architecture", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Outer superconducting magnet housing (top & bottom walls)
  parts.push(
    `<rect x="64" y="64" width="372" height="44" rx="8" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2"/>`,
  );
  parts.push(
    `<rect x="64" y="246" width="372" height="44" rx="8" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2"/>`,
  );
  parts.push(
    svgText(
      250,
      90,
      !hidden.has("mainFieldT")
        ? `Superconducting Magnet (B₀ = ${fmtVal(b0, 3)} T)`
        : "Superconducting Main Magnet (B₀)",
      { size: 11.5, weight: "700", fill: "#1e3a8a", publicLabels },
    ),
  );
  if (!hidden.has("mainFieldT")) publicNumbers.push(b0);

  // Gradient coils
  parts.push(
    `<rect x="92" y="114" width="316" height="22" rx="4" fill="#fef3c7" stroke="#b45309" stroke-width="1.6"/>`,
  );
  parts.push(
    `<rect x="92" y="218" width="316" height="22" rx="4" fill="#fef3c7" stroke="#b45309" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(250, 129, "Gradient Field Coils (spatial slice selection)", {
      size: 10.5,
      weight: "600",
      fill: "#92400e",
      publicLabels,
    }),
  );

  // RF transmit/receive coil
  parts.push(
    `<rect x="134" y="142" width="232" height="14" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.4"/>`,
  );
  parts.push(
    `<rect x="134" y="198" width="232" height="14" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.4"/>`,
  );
  parts.push(
    svgText(250, 209, "RF Transmit / Receive Coil", {
      size: 10,
      weight: "600",
      fill: "#115e59",
      publicLabels,
    }),
  );

  // Patient bed & slice highlight
  parts.push(
    `<rect x="46" y="164" width="408" height="26" rx="12" fill="#f1f5f9" stroke="#475569" stroke-width="1.6"/>`,
  );
  parts.push(
    `<rect x="238" y="158" width="24" height="38" fill="#fecaca" fill-opacity="0.7" stroke="#dc2626" stroke-width="1.5"/>`,
  );
  parts.push(
    svgText(142, 181, "Patient in bore", {
      size: 10.5,
      weight: "600",
      fill: "#334155",
      publicLabels,
    }),
  );
  parts.push(
    svgText(250, 272, "Selected cross-section slice", {
      size: 11,
      weight: "600",
      fill: "#991b1b",
      publicLabels,
    }),
  );

  // Computer reconstruction unit
  parts.push(
    `<line x1="408" y1="205" x2="478" y2="177" stroke="#dc2626" stroke-width="2" marker-end="url(#${arrRed})"/>`,
  );
  parts.push(
    `<rect x="484" y="120" width="130" height="114" rx="10" fill="#f8fafc" stroke="#334155" stroke-width="2"/>`,
  );
  parts.push(
    svgText(549, 154, "RF Receiver &", {
      size: 11,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(549, 172, "Computer", {
      size: 11,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(549, 190, "Image", {
      size: 11,
      fill: "#475569",
      publicLabels,
    }),
  );
  parts.push(
    svgText(549, 206, "Reconstruction", {
      size: 11,
      fill: "#475569",
      publicLabels,
    }),
  );

  parts.push(
    svgText(
      320,
      326,
      "Main field aligns hydrogen protons; gradient coils & RF pulses map successive slices",
      { size: 11, fill: "#475569", publicLabels },
    ),
  );

  return {
    visualFamily: "em_induction",
    svgMarkup: wrapSvg({
      title: "MR scanner showing superconducting magnet, gradient coils, RF coil and computer",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  4. al-og-med-ear-ossicles-curves (Option 3.10.2.1–3.10.2.3 — Waves)       */
/* ========================================================================== */

function validateEar(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-ear-ossicles-curves", issues);
  if (spec.mode !== "ossicles-pressure" && spec.mode !== "equal-loudness") {
    issues.push('mode must be "ossicles-pressure" or "equal-loudness"');
  }
  if (!inRange(spec.eardrumAreaMm2, 45, 80)) {
    issues.push("eardrumAreaMm2 must be in [45, 80] mm^2");
  }
  if (!inRange(spec.ovalWindowAreaMm2, 2.0, 4.5)) {
    issues.push("ovalWindowAreaMm2 must be in [2.0, 4.5] mm^2");
  }
  if (!inRange(spec.leverRatio, 1.15, 1.8)) {
    issues.push("leverRatio must be in [1.15, 1.80]");
  }
  if (!inRange(spec.eardrumPressurePa, 0.005, 2.0)) {
    issues.push("eardrumPressurePa must be in [0.005, 2.0] Pa");
  }
  if (!inRange(spec.incidentIntensityWm2, 1e-11, 1.0)) {
    issues.push("incidentIntensityWm2 must be in [1e-11, 1.0] W m^-2");
  }
  if (
    spec.hearingProfile !== "normal" &&
    spec.hearingProfile !== "age-related" &&
    spec.hearingProfile !== "noise-induced"
  ) {
    issues.push(
      'hearingProfile must be "normal", "age-related", or "noise-induced"',
    );
  }
  return { valid: issues.length === 0, issues };
}

function solveEar(spec: Record<string, unknown>): DomainSolveOutput {
  const a1 = spec.eardrumAreaMm2 as number;
  const a2 = spec.ovalWindowAreaMm2 as number;
  const lever = spec.leverRatio as number;
  const pDrum = spec.eardrumPressurePa as number;
  const intensity = spec.incidentIntensityWm2 as number;
  const profile = spec.hearingProfile as
    | "normal"
    | "age-related"
    | "noise-induced";

  const areaRatio = a1 / a2;
  const pressureAmplificationFactor = lever * areaRatio;
  const ovalWindowPressurePa = pDrum * pressureAmplificationFactor;
  const intensityLevelDb =
    10 * Math.log10(intensity / ALEVEL_OG_EAR_THRESHOLD_I0);
  const intensityRatioToThreshold = intensity / ALEVEL_OG_EAR_THRESHOLD_I0;

  const hearingDefectEffect =
    profile === "age-related"
      ? "age-related hearing loss raises threshold steeply at high frequencies"
      : profile === "noise-induced"
        ? "noise-induced hearing loss produces a pronounced dip around four kilohertz"
        : "normal equal loudness curves peak in sensitivity near three kilohertz";

  const quantities: VerifiedQuantityMap = {
    eardrumAreaMm2: a1,
    ovalWindowAreaMm2: a2,
    leverRatio: lever,
    eardrumPressurePa: pDrum,
    incidentIntensityWm2: intensity,
    areaRatio,
    pressureAmplificationFactor,
    ovalWindowPressurePa,
    intensityLevelDb,
    intensityRatioToThreshold,
    ossiclesMechanism:
      "ossicles lever increases force and smaller oval window amplifies pressure into cochlea fluid",
    logarithmicRationale:
      "human loudness perception is logarithmic across a vast intensity range",
    dbaScaleRole:
      "dBA scale weights frequencies to match human ear sensitivity",
    hearingDefectEffect,
  };
  return {
    solverId: "sixthphysics/al-og-med-ear/1.0.0",
    quantities,
    publicNumbers: [a1, a2, lever, pDrum, intensity],
  };
}

function evalThresholdDb(
  freqHz: number,
  profile: "normal" | "age-related" | "noise-induced",
): number {
  const lf = Math.log10(freqHz);
  // Smooth approximate normal hearing threshold curve (lowest around 3 kHz)
  const base =
    2 +
    36 * Math.exp(-(((lf - 1.3) / 0.52) ** 2)) -
    5 * Math.exp(-(((lf - 3.5) / 0.25) ** 2)) +
    26 * Math.max(0, lf - 3.85) ** 2;
  if (profile === "age-related") {
    return base + 42 * Math.max(0, lf - 3.3) ** 1.5;
  }
  if (profile === "noise-induced") {
    return base + 34 * Math.exp(-(((lf - 3.6) / 0.14) ** 2));
  }
  return base;
}

function renderEarSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "ossicles-pressure" | "equal-loudness";
  const a1 = spec.eardrumAreaMm2 as number;
  const a2 = spec.ovalWindowAreaMm2 as number;
  const lever = spec.leverRatio as number;
  const profile = spec.hearingProfile as
    | "normal"
    | "age-related"
    | "noise-induced";
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const parts: string[] = [];

  if (mode === "equal-loudness") {
    parts.push(
      svgText(320, 26, "Human Equal-Loudness & Hearing Threshold Curves", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const x0 = 76;
    const y0 = 46;
    const w = 516;
    const h = 248;
    const logMin = Math.log10(20);
    const logMax = Math.log10(20000);
    const mapX = (f: number) =>
      x0 + ((Math.log10(f) - logMin) / (logMax - logMin)) * w;
    const mapY = (db: number) => y0 + h - ((db + 10) / 130) * h;

    parts.push(
      `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
    );
    const fTicks = [20, 50, 100, 200, 500, 1000, 2000, 4000, 10000, 20000];
    for (const f of fTicks) {
      const px = mapX(f);
      parts.push(
        `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      const lbl = f >= 1000 ? `${f / 1000}k` : String(f);
      parts.push(
        svgText(px, y0 + h + 17, lbl, {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    for (let db = 0; db <= 120; db += 20) {
      const py = mapY(db);
      parts.push(
        `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      publicNumbers.push(db);
      parts.push(
        svgText(x0 - 8, py + 4, String(db), {
          anchor: "end",
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    // Normal equal-loudness curves (0, 40, 80 phon)
    for (const [offset, stroke, lbl] of [
      [0, "#1d4ed8", "Normal threshold (0 phon)"],
      [40, "#0f766e", "40 phon"],
      [80, "#64748b", "80 phon"],
    ] as const) {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 90; i += 1) {
        const f = 10 ** (logMin + (i / 90) * (logMax - logMin));
        const val = Math.min(
          118,
          offset + evalThresholdDb(f, "normal") * (1 - offset / 160),
        );
        pts.push([mapX(f), mapY(val)]);
      }
      parts.push(
        `<path d="${buildPolylinePath(pts)}" fill="none" stroke="${stroke}" stroke-width="${offset === 0 ? 2.4 : 1.7}"/>`,
      );
      const yLbl = mapY(offset + evalThresholdDb(1000, "normal") * (1 - offset / 160));
      parts.push(
        svgText(mapX(600), yLbl - 7, lbl, {
          anchor: "end",
          size: 10.5,
          weight: offset === 0 ? "600" : undefined,
          fill: stroke,
          publicLabels,
        }),
      );
    }

    // Overlay impaired curve if non-normal
    if (profile !== "normal") {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 90; i += 1) {
        const f = 10 ** (logMin + (i / 90) * (logMax - logMin));
        const val = Math.min(115, evalThresholdDb(f, profile));
        pts.push([mapX(f), mapY(val)]);
      }
      parts.push(
        `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-dasharray="7 4"/>`,
      );
      parts.push(
        svgText(mapX(4200), mapY(56), "Patient curve P", {
          anchor: "middle",
          size: 11,
          weight: "700",
          fill: "#b91c1c",
          publicLabels,
        }),
      );
    }

    parts.push(
      svgText(x0 + w / 2, 344, "Frequency f / Hz (logarithmic scale)", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(22, y0 + h / 2, "Intensity level / dB", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        rotate: `rotate(-90 22 ${c(y0 + h / 2)})`,
        publicLabels,
      }),
    );

    return {
      visualFamily: "wave_diagram",
      svgMarkup: wrapSvg({
        title: "Human equal-loudness and threshold of hearing curves versus frequency",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Ossicles pressure-amplification mechanical schematic
  const arrId = safeMarkerId("ear-arr", options);
  const defs = arrowMarkerDef(arrId, "#0369a1");
  parts.push(
    svgText(320, 26, "Middle-Ear Ossicles Lever & Oval Window Pressure Amplification", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Outer ear canal
  parts.push(
    `<path d="M 32 132 L 154 146 L 154 226 L 32 240" fill="#fefce8" stroke="#64748b" stroke-width="2"/>`,
  );
  parts.push(
    `<line x1="48" y1="186" x2="128" y2="186" stroke="#0369a1" stroke-width="2.4" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    svgText(88, 174, "Sound in air", {
      size: 11,
      weight: "600",
      fill: "#0369a1",
      publicLabels,
    }),
  );
  parts.push(
    svgText(88, 258, "Auditory canal", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  // Eardrum (tympanic membrane)
  parts.push(
    `<ellipse cx="158" cy="186" rx="10" ry="44" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="2.4"/>`,
  );
  parts.push(
    svgText(158, 126, "Eardrum", {
      size: 11.5,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );
  if (!hidden.has("eardrumAreaMm2")) {
    publicNumbers.push(a1);
    parts.push(
      svgText(158, 252, `A₁ = ${fmtVal(a1, 3)} mm²`, {
        size: 11,
        weight: "600",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  }

  // Ossicles lever schematic (pivot + long arm + short arm)
  parts.push(
    `<rect x="174" y="102" width="192" height="168" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>`,
  );
  parts.push(
    `<polygon points="274,148 260,122 288,122" fill="#e2e8f0" stroke="#475569" stroke-width="1.8"/>`,
  );
  parts.push(
    `<line x1="168" y1="186" x2="274" y2="148" stroke="#0f766e" stroke-width="5" stroke-linecap="round"/>`,
  );
  parts.push(
    `<line x1="274" y1="148" x2="366" y2="186" stroke="#0f766e" stroke-width="5" stroke-linecap="round"/>`,
  );
  parts.push(
    `<circle cx="274" cy="148" r="5" fill="#0f172a"/>`,
  );
  parts.push(
    svgText(270, 92, "Ossicles (malleus, incus, stapes)", {
      size: 11.5,
      weight: "700",
      fill: "#0f766e",
      publicLabels,
    }),
  );
  if (!hidden.has("leverRatio")) {
    publicNumbers.push(lever);
    parts.push(
      svgText(270, 214, `Lever force ratio F₂/F₁ = ${fmtVal(lever, 3)}`, {
        size: 11,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(270, 236, "Air-filled middle ear", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  // Oval window
  parts.push(
    `<ellipse cx="376" cy="186" rx="7" ry="18" fill="#fecaca" stroke="#dc2626" stroke-width="2.2"/>`,
  );
  parts.push(
    svgText(392, 148, "Oval window", {
      size: 11.5,
      weight: "700",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  if (!hidden.has("ovalWindowAreaMm2")) {
    publicNumbers.push(a2);
    parts.push(
      svgText(396, 252, `A₂ = ${fmtVal(a2, 3)} mm²`, {
        size: 11,
        weight: "600",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
  }

  // Fluid-filled cochlea spiral / tapered chamber
  parts.push(
    `<path d="M 384 166 C 462 140, 560 116, 594 156 C 618 184, 598 232, 548 232 C 504 232, 488 202, 514 182 C 534 166, 560 184, 548 202" fill="#e0f2fe" stroke="#0369a1" stroke-width="2.4"/>`,
  );
  parts.push(
    svgText(534, 114, "Fluid-filled Cochlea", {
      size: 11.5,
      weight: "700",
      fill: "#0369a1",
      publicLabels,
    }),
  );
  parts.push(
    svgText(462, 192, "Base: high f", {
      size: 10,
      fill: "#0369a1",
      publicLabels,
    }),
  );
  parts.push(
    svgText(554, 252, "Apex: low f", {
      size: 10,
      fill: "#0369a1",
      publicLabels,
    }),
  );

  parts.push(
    svgText(
      320,
      316,
      "Pressure amplification P(oval) / P(drum) = (F₂ / F₁) × (A₁ / A₂) matches air to cochlear fluid",
      { size: 11.2, weight: "600", fill: "#0f172a", publicLabels },
    ),
  );

  return {
    visualFamily: "wave_diagram",
    svgMarkup: wrapSvg({
      title: "Middle-ear ossicles lever and oval window pressure amplification schematic",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  5. al-og-med-xray-ftp-fluoroscopy (Option 3.10.5.1, 3.10.5.2, 3.10.5.4)   */
/* ========================================================================== */

function validateXrayFtp(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-xray-ftp-fluoroscopy", issues);
  if (spec.mode !== "ftp-detector" && spec.mode !== "ct-scanner") {
    issues.push('mode must be "ftp-detector" or "ct-scanner"');
  }
  if (!inRange(spec.tubeVoltageKv, 40, 140)) {
    issues.push("tubeVoltageKv must be in [40, 140] kV");
  }
  if (!inRange(spec.pixelPitchUm, 80, 250)) {
    issues.push("pixelPitchUm must be in [80, 250] um");
  }
  if (!inRange(spec.detectorSideCm, 20, 45)) {
    issues.push("detectorSideCm must be in [20, 45] cm");
  }
  if (!inRange(spec.muTissuePerM, 15, 45)) {
    issues.push("muTissuePerM must be in [15, 45] m^-1");
  }
  if (!inRange(spec.muContrastPerM, 80, 320)) {
    issues.push("muContrastPerM must be in [80, 320] m^-1");
  }
  if (!inRange(spec.thicknessM, 0.015, 0.1)) {
    issues.push("thicknessM must be in [0.015, 0.10] m");
  }
  return { valid: issues.length === 0, issues };
}

function solveXrayFtp(spec: Record<string, unknown>): DomainSolveOutput {
  const kv = spec.tubeVoltageKv as number;
  const pitchUm = spec.pixelPitchUm as number;
  const sideCm = spec.detectorSideCm as number;
  const muT = spec.muTissuePerM as number;
  const muC = spec.muContrastPerM as number;
  const xM = spec.thicknessM as number;

  const maxPhotonEnergyJ = ALEVEL_OG_ELEMENTARY_CHARGE_C * kv * 1e3;
  const minWavelengthPm =
    ((ALEVEL_OG_PLANCK_JS * ALEVEL_OG_SPEED_OF_LIGHT_MS) / maxPhotonEnergyJ) *
    1e12;
  const tissueTransmission = Math.exp(-muT * xM);
  const contrastTransmission = Math.exp(-muC * xM);
  const contrastTransmissionRatio = tissueTransmission / contrastTransmission;
  const pixelsPerSide = (sideCm * 1e4) / pitchUm;
  const totalPixelsMillions = (pixelsPerSide * pixelsPerSide) / 1e6;

  const quantities: VerifiedQuantityMap = {
    tubeVoltageKv: kv,
    pixelPitchUm: pitchUm,
    detectorSideCm: sideCm,
    muTissuePerM: muT,
    muContrastPerM: muC,
    thicknessM: xM,
    minWavelengthPm,
    tissueTransmission,
    contrastTransmission,
    contrastTransmissionRatio,
    totalPixelsMillions,
    ftpOperation:
      "scintillator converts X-rays to light detected by photodiode pixels scanned electronically",
    ftpAdvantages:
      "flat panel detectors give instant digital readout higher sensitivity and lower patient dose",
    sharpnessContrastControls:
      "small focal spot and lead grid improve sharpness while lower tube voltage improves soft-tissue contrast",
    contrastFluoroscopyRole:
      "barium or iodine absorbs X-rays strongly and image intensification enables low-dose real-time fluoroscopy",
    ctScannerPrinciple:
      "rotating X-ray tube emits a narrow monochromatic beam onto a detector array for computer slice reconstruction",
    ctTradeOffs:
      "CT produces high-resolution three-dimensional cross-sectional slices at higher radiation dose and cost",
    xrayCtLorSummary:
      "flat panel scintillator photodiode rotating CT tube narrow monochromatic beam detector array computer reconstruction",
  };
  return {
    solverId: "sixthphysics/al-og-med-xray-ftp-ct/1.0.0",
    quantities,
    publicNumbers: [kv, pitchUm, sideCm, muT, muC, xM],
  };
}

function renderXrayFtpSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "ftp-detector" | "ct-scanner";
  const kv = spec.tubeVoltageKv as number;
  const pitchUm = spec.pixelPitchUm as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("xr-arr", options);
  const defs = arrowMarkerDef(arrId, "#0369a1");
  const parts: string[] = [];

  if (mode === "ct-scanner") {
    parts.push(
      svgText(320, 26, "Computed Tomography (CT) Scanner Axial Principles", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Gantry ring
    parts.push(
      `<circle cx="220" cy="192" r="122" fill="#f8fafc" stroke="#64748b" stroke-width="2" stroke-dasharray="6 4"/>`,
    );
    // Rotating X-ray tube at top-left
    parts.push(
      `<rect x="192" y="54" width="56" height="28" rx="6" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2"/>`,
    );
    parts.push(
      svgText(220, 72, "X-ray tube", {
        size: 10,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Rotation arrow arc
    parts.push(
      `<path d="M 258 64 A 128 128 0 0 1 322 120" fill="none" stroke="#0369a1" stroke-width="2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      svgText(328, 86, "Rotates 360°", {
        size: 10.5,
        weight: "600",
        fill: "#0369a1",
        publicLabels,
      }),
    );

    // Narrow monochromatic fan beam
    parts.push(
      `<polygon points="220,82 146,298 294,298" fill="#bae6fd" fill-opacity="0.45" stroke="#0284c7" stroke-width="1.3"/>`,
    );
    parts.push(
      svgText(114, 152, "Narrow", {
        size: 10.5,
        weight: "600",
        fill: "#0369a1",
        publicLabels,
      }),
    );
    parts.push(
      svgText(114, 166, "monochromatic", {
        size: 10.5,
        weight: "600",
        fill: "#0369a1",
        publicLabels,
      }),
    );
    parts.push(
      svgText(114, 180, "beam", {
        size: 10.5,
        weight: "600",
        fill: "#0369a1",
        publicLabels,
      }),
    );

    // Patient cross-section
    parts.push(
      `<ellipse cx="220" cy="192" rx="46" ry="34" fill="#fee2e2" stroke="#b91c1c" stroke-width="2"/>`,
    );
    parts.push(
      `<circle cx="234" cy="190" r="10" fill="#fca5a5" stroke="#991b1b" stroke-width="1.4"/>`,
    );
    parts.push(
      svgText(206, 196, "Slice", {
        size: 10.5,
        weight: "600",
        fill: "#7f1d1d",
        publicLabels,
      }),
    );

    // Detector array arc at bottom
    for (let i = -4; i <= 4; i += 1) {
      const x = 220 + i * 17;
      parts.push(
        `<rect x="${x - 7}" y="298" width="14" height="12" rx="2" fill="#0f766e" stroke="#115e59" stroke-width="1"/>`,
      );
    }
    parts.push(
      svgText(220, 328, "Ring array of X-ray detectors", {
        size: 11,
        weight: "600",
        fill: "#115e59",
        publicLabels,
      }),
    );

    // Computer reconstruction block
    parts.push(
      `<line x1="296" y1="304" x2="438" y2="210" stroke="#0f766e" stroke-width="2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<rect x="444" y="106" width="166" height="160" rx="10" fill="#f8fafc" stroke="#334155" stroke-width="2"/>`,
    );
    parts.push(
      svgText(527, 134, "Computer Processor", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      `<circle cx="527" cy="196" r="36" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>`,
    );
    parts.push(
      `<ellipse cx="527" cy="196" rx="24" ry="18" fill="#64748b"/>`,
    );
    parts.push(
      `<circle cx="536" cy="194" r="6" fill="#f8fafc"/>`,
    );
    parts.push(
      svgText(527, 250, "2D / 3D Voxel Slice", {
        size: 10.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    if (!hidden.has("tubeVoltageKv")) {
      publicNumbers.push(kv);
      parts.push(
        svgText(527, 294, `Tube pd: ${fmtVal(kv, 3)} kV`, {
          size: 11,
          fill: "#1e40af",
          publicLabels,
        }),
      );
    }

    return {
      visualFamily: "nuclear_diagram",
      svgMarkup: wrapSvg({
        title: "CT scanner showing rotating X-ray tube, narrow beam, detector array and computer reconstruction",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Flat-panel (FTP) TFT detector & sharpness/contrast chain
  parts.push(
    svgText(320, 26, "Diagnostic X-Ray Chain & Flat-Panel (FTP) TFT Detector", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // X-ray source & collimator
  parts.push(
    `<rect x="26" y="132" width="76" height="86" rx="8" fill="#dbeafe" stroke="#1d4ed8" stroke-width="2"/>`,
  );
  parts.push(
    svgText(64, 166, "X-ray Tube", {
      size: 11,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );
  if (!hidden.has("tubeVoltageKv")) {
    publicNumbers.push(kv);
    parts.push(
      svgText(64, 186, `${fmtVal(kv, 3)} kV`, {
        size: 11,
        weight: "600",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(64, 236, "Small focal spot", {
      size: 10,
      fill: "#475569",
      publicLabels,
    }),
  );

  // Beam rays
  parts.push(
    `<polygon points="102,162 214,104 214,246 102,188" fill="#bae6fd" fill-opacity="0.35"/>`,
  );

  // Patient + contrast pocket
  parts.push(
    `<rect x="192" y="96" width="84" height="158" rx="18" fill="#fef2f2" stroke="#b91c1c" stroke-width="2"/>`,
  );
  parts.push(
    `<ellipse cx="234" cy="176" rx="22" ry="30" fill="#cbd5e1" stroke="#334155" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(234, 122, "Soft tissue", {
      size: 10.5,
      fill: "#991b1b",
      publicLabels,
    }),
  );
  parts.push(
    svgText(234, 174, "Barium /", {
      size: 10,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(234, 188, "Contrast", {
      size: 10,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Anti-scatter lead grid
  parts.push(
    `<rect x="304" y="92" width="16" height="166" fill="#f1f5f9" stroke="#334155" stroke-width="1.6"/>`,
  );
  for (let y = 104; y <= 248; y += 16) {
    parts.push(
      `<line x1="304" y1="${y}" x2="320" y2="${y}" stroke="#1e293b" stroke-width="2.5"/>`,
    );
  }
  parts.push(
    svgText(312, 82, "Lead grid", {
      size: 10.5,
      weight: "600",
      fill: "#334155",
      publicLabels,
    }),
  );

  // FTP Detector layers
  parts.push(
    `<rect x="348" y="92" width="38" height="166" fill="#fef08a" stroke="#ca8a04" stroke-width="1.8"/>`,
  );
  parts.push(
    `<rect x="386" y="92" width="44" height="166" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.8"/>`,
  );
  parts.push(
    `<rect x="430" y="92" width="38" height="166" fill="#e0e7ff" stroke="#4338ca" stroke-width="1.8"/>`,
  );
  parts.push(
    svgText(367, 175, "Scintillator", {
      size: 10.5,
      weight: "700",
      fill: "#854d0e",
      rotate: "rotate(-90 367 175)",
      publicLabels,
    }),
  );
  parts.push(
    svgText(408, 175, "Photodiode pixels", {
      size: 10.5,
      weight: "700",
      fill: "#115e59",
      rotate: "rotate(-90 408 175)",
      publicLabels,
    }),
  );
  parts.push(
    svgText(449, 175, "TFT scan array", {
      size: 10.5,
      weight: "700",
      fill: "#312e81",
      rotate: "rotate(-90 449 175)",
      publicLabels,
    }),
  );
  parts.push(
    svgText(408, 82, "Flat-Panel (FTP) Detector", {
      size: 11,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Readout arrow & digital image box
  parts.push(
    `<line x1="468" y1="175" x2="512" y2="175" stroke="#0369a1" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<rect x="518" y="122" width="96" height="106" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2"/>`,
  );
  parts.push(
    svgText(566, 166, "Digital", {
      size: 11.5,
      weight: "700",
      fill: "#f8fafc",
      publicLabels,
    }),
  );
  parts.push(
    svgText(566, 184, "Radiograph", {
      size: 11,
      fill: "#bae6fd",
      publicLabels,
    }),
  );
  if (!hidden.has("pixelPitchUm")) {
    publicNumbers.push(pitchUm);
    parts.push(
      svgText(408, 282, `Pixel pitch: ${fmtVal(pitchUm, 3)} µm`, {
        size: 11,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(
      320,
      324,
      "Lead grid absorbs scattered X-rays; scintillator + photodiode pixels give instant digital readout",
      { size: 10.8, fill: "#475569", publicLabels },
    ),
  );

  return {
    visualFamily: "nuclear_diagram",
    svgMarkup: wrapSvg({
      title: "Diagnostic X-ray chain with contrast region, lead grid and flat-panel TFT detector",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  6. al-og-med-tracers-pmt-radiotherapy (Option 3.10.6.1–3.10.6.5)          */
/* ========================================================================== */

function validateTracersPmt(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-med-tracers-pmt-radiotherapy", issues);
  if (
    spec.mode !== "pmt-dynodes" &&
    spec.mode !== "radiotherapy-beams" &&
    spec.mode !== "mo-tc-generator"
  ) {
    issues.push(
      'mode must be "pmt-dynodes", "radiotherapy-beams", or "mo-tc-generator"',
    );
  }
  if (!inRange(spec.dynodeStages, 6, 12) || !Number.isInteger(spec.dynodeStages)) {
    issues.push("dynodeStages must be an integer in [6, 12]");
  }
  if (!inRange(spec.secondaryYieldPerStage, 3.0, 5.0)) {
    issues.push("secondaryYieldPerStage must be in [3.0, 5.0]");
  }
  if (!inRange(spec.beamCount, 4, 12) || !Number.isInteger(spec.beamCount)) {
    issues.push("beamCount must be an integer in [4, 12]");
  }
  if (!inRange(spec.tumourDoseGy, 20, 75)) {
    issues.push("tumourDoseGy must be in [20, 75] Gy");
  }
  if (!inRange(spec.fractionCount, 10, 35) || !Number.isInteger(spec.fractionCount)) {
    issues.push("fractionCount must be an integer in [10, 35]");
  }
  if (!inRange(spec.physicalHalfLifeHours, 4, 210)) {
    issues.push("physicalHalfLifeHours must be in [4, 210] h");
  }
  if (!inRange(spec.biologicalHalfLifeHours, 4, 300)) {
    issues.push("biologicalHalfLifeHours must be in [4, 300] h");
  }
  return { valid: issues.length === 0, issues };
}

function solveTracersPmt(spec: Record<string, unknown>): DomainSolveOutput {
  const stages = spec.dynodeStages as number;
  const delta = spec.secondaryYieldPerStage as number;
  const beams = spec.beamCount as number;
  const doseGy = spec.tumourDoseGy as number;
  const fractions = spec.fractionCount as number;
  const tP = spec.physicalHalfLifeHours as number;
  const tB = spec.biologicalHalfLifeHours as number;

  const pmtGain = delta ** stages;
  const dosePerFractionGy = doseGy / fractions;
  const entryDosePerBeamGy = doseGy / beams;
  const effectiveHalfLifeHours = (tP * tB) / (tP + tB);
  const remainingFractionAfter24h = 0.5 ** (24 / effectiveHalfLifeHours);

  const quantities: VerifiedQuantityMap = {
    dynodeStages: stages,
    secondaryYieldPerStage: delta,
    beamCount: beams,
    tumourDoseGy: doseGy,
    fractionCount: fractions,
    physicalHalfLifeHours: tP,
    biologicalHalfLifeHours: tB,
    pmtGain,
    dosePerFractionGy,
    entryDosePerBeamGy,
    effectiveHalfLifeHours,
    remainingFractionAfter24h,
    moTcGeneratorRole:
      "molybdenum-99 decays inside a shielded generator so short-lived technetium-99m is eluted on site",
    tracerSelectionPrinciple:
      "gamma emitters like technetium-99m iodine-131 and indium-111 are labelled onto organ-affinity compounds",
    pmtMechanism:
      "photoelectron accelerates across increasingly positive dynodes releasing a secondary electron cascade to the anode",
    xrayRadiotherapyPrinciple:
      "rotating collimated high-energy X-ray beams intersect at the tumour while limiting dose to healthy tissue",
    betaImplantPrinciple:
      "beta-emitting radioactive implants deliver short-range ionisation inside a tumour sparing surrounding healthy cells",
    radiotherapyLorSummary:
      "high-energy X-ray rotating beams collimation fractionation versus internal beta-emitting implant short range",
  };
  return {
    solverId: "sixthphysics/al-og-med-tracers-pmt-radio/1.0.0",
    quantities,
    publicNumbers: [stages, delta, beams, doseGy, fractions, tP, tB],
  };
}

function renderTracersPmtSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as
    | "pmt-dynodes"
    | "radiotherapy-beams"
    | "mo-tc-generator";
  const stages = spec.dynodeStages as number;
  const beams = spec.beamCount as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("pmt-arr", options);
  const defs = arrowMarkerDef(arrId, "#dc2626");
  const parts: string[] = [];

  if (mode === "radiotherapy-beams") {
    parts.push(
      svgText(320, 26, "External High-Energy X-Ray Beams vs Beta-Emitting Implants", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: Rotating high-energy X-ray radiotherapy
    parts.push(
      `<rect x="24" y="48" width="332" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(190, 70, "External-Beam X-Ray Radiotherapy", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    const cx = 190;
    const cy = 192;
    parts.push(
      `<ellipse cx="${cx}" cy="${cy}" rx="94" ry="70" fill="#fee2e2" stroke="#991b1b" stroke-width="1.8"/>`,
    );
    const shownBeams = Math.min(beams, 8);
    for (let i = 0; i < shownBeams; i += 1) {
      const ang = (i * Math.PI) / shownBeams;
      const x1 = cx - Math.cos(ang) * 110;
      const y1 = cy - Math.sin(ang) * 90;
      const x2 = cx + Math.cos(ang) * 110;
      const y2 = cy + Math.sin(ang) * 90;
      parts.push(
        `<line x1="${c(x1)}" y1="${c(y1)}" x2="${c(x2)}" y2="${c(y2)}" stroke="#2563eb" stroke-width="7" stroke-opacity="0.22"/>`,
      );
      parts.push(
        `<line x1="${c(x1)}" y1="${c(y1)}" x2="${c(x2)}" y2="${c(y2)}" stroke="#1d4ed8" stroke-width="1.2"/>`,
      );
    }
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="18" fill="#dc2626" fill-opacity="0.85" stroke="#7f1d1d" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(cx, cy + 4, "Tumour", {
        size: 9.5,
        weight: "700",
        fill: "#ffffff",
        publicLabels,
      }),
    );
    if (!hidden.has("beamCount")) {
      publicNumbers.push(beams);
      parts.push(
        svgText(190, 294, `${beams} collimated intersecting beam paths`, {
          size: 10.5,
          weight: "600",
          fill: "#1e40af",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(190, 312, "Low dose in healthy tissue; high summed dose at tumour", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right panel: Internal beta-emitting implant (brachytherapy)
    parts.push(
      `<rect x="372" y="48" width="244" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(494, 70, "Internal Beta-Emitting Implant", {
        size: 11.5,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      `<ellipse cx="494" cy="192" rx="84" ry="62" fill="#fee2e2" stroke="#991b1b" stroke-width="1.8"/>`,
    );
    parts.push(
      `<circle cx="494" cy="192" r="28" fill="#fca5a5" stroke="#dc2626" stroke-width="1.8"/>`,
    );
    parts.push(
      `<rect x="486" y="182" width="16" height="20" rx="4" fill="#0f766e" stroke="#115e59" stroke-width="1.5"/>`,
    );
    // Short-range beta arrows confined inside tumour
    for (const [dx, dy] of [
      [-18, -14],
      [18, -14],
      [-20, 12],
      [20, 12],
      [0, -22],
      [0, 22],
    ]) {
      parts.push(
        `<line x1="494" y1="192" x2="${494 + dx}" y2="${192 + dy}" stroke="#0f766e" stroke-width="1.8" marker-end="url(#${arrId})"/>`,
      );
    }
    parts.push(
      svgText(494, 152, "Short β⁻ range (~mm)", {
        size: 10.5,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(494, 276, "Sealed β emitter placed in tumour", {
        size: 10.5,
        weight: "600",
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(494, 296, "Surrounding healthy cells spared", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "nuclear_diagram",
      svgMarkup: wrapSvg({
        title: "Comparison of external high-energy X-ray radiotherapy and internal beta-emitting implant",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "mo-tc-generator") {
    parts.push(
      svgText(320, 26, "Molybdenum-99 / Technetium-99m Hospital Elution Generator", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Lead shield body
    parts.push(
      `<rect x="150" y="76" width="214" height="222" rx="12" fill="#cbd5e1" stroke="#334155" stroke-width="2.2"/>`,
    );
    parts.push(
      svgText(257, 98, "Lead Radiation Shield", {
        size: 11,
        weight: "700",
        fill: "#1e293b",
        publicLabels,
      }),
    );
    // Alumina column with Mo-99
    parts.push(
      `<rect x="224" y="120" width="66" height="136" rx="8" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>`,
    );
    parts.push(
      svgText(257, 174, "⁹⁹Mo column", {
        size: 11,
        weight: "700",
        fill: "#92400e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(257, 194, "T½ = 66 h", {
        size: 10.5,
        fill: "#92400e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(257, 214, "β⁻ → ⁹⁹ᵐTc", {
        size: 10.5,
        weight: "600",
        fill: "#92400e",
        publicLabels,
      }),
    );

    // Saline vial left
    parts.push(
      `<rect x="44" y="114" width="76" height="84" rx="8" fill="#e0f2fe" stroke="#0369a1" stroke-width="2"/>`,
    );
    parts.push(
      svgText(82, 152, "Saline", {
        size: 11,
        weight: "700",
        fill: "#0369a1",
        publicLabels,
      }),
    );
    parts.push(
      svgText(82, 170, "eluent", {
        size: 10.5,
        fill: "#0369a1",
        publicLabels,
      }),
    );
    parts.push(
      `<path d="M 120 132 L 257 132 L 257 120" fill="none" stroke="#0369a1" stroke-width="2"/>`,
    );

    // Collection vial right
    parts.push(
      `<path d="M 257 256 L 257 272 L 486 272 L 486 218" fill="none" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<rect x="420" y="116" width="174" height="98" rx="10" fill="#ccfbf1" stroke="#0f766e" stroke-width="2"/>`,
    );
    parts.push(
      svgText(507, 146, "Eluted ⁹⁹ᵐTc Vial", {
        size: 11.5,
        weight: "700",
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(507, 168, "Pure 140 keV γ emitter", {
        size: 10.5,
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(507, 188, "T½ = 6 h (labelled to tracer)", {
        size: 10.5,
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(
        320,
        328,
        "On-site elution supplies short-lived ⁹⁹ᵐTc continuously from longer-lived ⁹⁹Mo",
        { size: 11, fill: "#475569", publicLabels },
      ),
    );

    return {
      visualFamily: "nuclear_diagram",
      svgMarkup: wrapSvg({
        title: "Molybdenum-99 to Technetium-99m shielded hospital generator schematic",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Photomultiplier Tube (PMT) dynode electron cascade
  parts.push(
    svgText(320, 26, "Photomultiplier Tube (PMT) Dynode Multiplication Cascade", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Scintillator + evacuated glass envelope
  parts.push(
    `<rect x="34" y="106" width="52" height="148" rx="4" fill="#fef08a" stroke="#ca8a04" stroke-width="2"/>`,
  );
  parts.push(
    svgText(60, 180, "NaI Scintillator", {
      size: 10.5,
      weight: "700",
      fill: "#854d0e",
      rotate: "rotate(-90 60 180)",
      publicLabels,
    }),
  );
  parts.push(
    `<rect x="86" y="92" width="468" height="176" rx="18" fill="#f8fafc" stroke="#475569" stroke-width="2"/>`,
  );
  // Photocathode coating
  parts.push(
    `<rect x="90" y="106" width="12" height="148" fill="#93c5fd" stroke="#1d4ed8" stroke-width="1.5"/>`,
  );
  parts.push(
    svgText(102, 82, "Photocathode (0 V)", {
      size: 10.5,
      weight: "600",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );

  // Staggered dynodes (top & bottom rows)
  const dynCoords: Array<[number, number, string]> = [
    [174, 134, "+100 V"],
    [244, 224, "+200 V"],
    [314, 134, "+300 V"],
    [384, 224, "+400 V"],
    [454, 134, "+500 V"],
  ];
  for (let i = 0; i < dynCoords.length; i += 1) {
    const [dx, dy, vLbl] = dynCoords[i];
    const isTop = dy < 180;
    parts.push(
      `<path d="M ${dx - 16} ${dy + (isTop ? -6 : 6)} Q ${dx} ${dy + (isTop ? 12 : -12)}, ${dx + 16} ${dy + (isTop ? -6 : 6)}" fill="none" stroke="#0f766e" stroke-width="4" stroke-linecap="round"/>`,
    );
    parts.push(
      svgText(dx, isTop ? dy - 16 : dy + 24, vLbl, {
        size: 9.5,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );
  }

  // Expanding electron cascade paths
  parts.push(
    `<line x1="102" y1="180" x2="170" y2="138" stroke="#dc2626" stroke-width="1.6" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<line x1="178" y1="140" x2="240" y2="218" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<line x1="248" y1="216" x2="310" y2="140" stroke="#dc2626" stroke-width="3.0" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<line x1="318" y1="140" x2="380" y2="218" stroke="#dc2626" stroke-width="3.8" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<line x1="388" y1="216" x2="450" y2="140" stroke="#dc2626" stroke-width="4.6" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<line x1="458" y1="140" x2="516" y2="180" stroke="#dc2626" stroke-width="5.4" marker-end="url(#${arrId})"/>`,
  );

  // Anode collector & output pulse
  parts.push(
    `<rect x="520" y="150" width="12" height="60" rx="2" fill="#1e293b"/>`,
  );
  parts.push(
    svgText(526, 82, "Anode (+HV)", {
      size: 10.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    `<line x1="532" y1="180" x2="594" y2="180" stroke="#1e293b" stroke-width="2.2"/>`,
  );
  parts.push(
    svgText(588, 166, "Voltage", {
      size: 10.5,
      weight: "600",
      fill: "#1e293b",
      publicLabels,
    }),
  );
  parts.push(
    svgText(588, 198, "pulse out", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  if (!hidden.has("dynodeStages")) {
    publicNumbers.push(stages);
    parts.push(
      svgText(
        320,
        304,
        `Evacuated tube with N = ${stages} increasingly positive dynodes multiplying electrons at each stage`,
        { size: 11, weight: "600", fill: "#0f172a", publicLabels },
      ),
    );
  }
  parts.push(
    svgText(
      320,
      328,
      "Each dynode releases δ secondary electrons per incident electron (total gain = δⁿ)",
      { size: 11, fill: "#475569", publicLabels },
    ),
  );

  return {
    visualFamily: "nuclear_diagram",
    svgMarkup: wrapSvg({
      title: "Photomultiplier tube showing scintillator, photocathode, positive dynodes and anode output",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  7. al-og-astro-spectral-balmer (Option 3.9.2.4 — Quantum & Nuclear)       */
/* ========================================================================== */

const SPECTRAL_CLASS_TABLE: Readonly<
  Record<
    string,
    {
      colour: string;
      tMin: number;
      tMax: number;
      tempBand: string;
      lines: string;
      hex: string;
    }
  >
> = {
  O: {
    colour: "blue",
    tMin: 25000,
    tMax: 50000,
    tempBand: "25 000 – 50 000 K",
    lines: "He+ He H",
    hex: "#3b82f6",
  },
  B: {
    colour: "blue",
    tMin: 11000,
    tMax: 25000,
    tempBand: "11 000 – 25 000 K",
    lines: "He H",
    hex: "#60a5fa",
  },
  A: {
    colour: "blue-white",
    tMin: 7500,
    tMax: 11000,
    tempBand: "7 500 – 11 000 K",
    lines: "strongest H Balmer and ionised metals",
    hex: "#bfdbfe",
  },
  F: {
    colour: "white",
    tMin: 6000,
    tMax: 7500,
    tempBand: "6 000 – 7 500 K",
    lines: "ionised metals",
    hex: "#f8fafc",
  },
  G: {
    colour: "yellow-white",
    tMin: 5000,
    tMax: 6000,
    tempBand: "5 000 – 6 000 K",
    lines: "ionised and neutral metals",
    hex: "#fef08a",
  },
  K: {
    colour: "orange",
    tMin: 3500,
    tMax: 5000,
    tempBand: "3 500 – 5 000 K",
    lines: "neutral metals",
    hex: "#fdba74",
  },
  M: {
    colour: "red",
    tMin: 2500,
    tMax: 3500,
    tempBand: "< 3 500 K",
    lines: "neutral atoms and TiO molecular bands",
    hex: "#f87171",
  },
};

function validateSpectralBalmer(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-astro-spectral-balmer", issues);
  if (spec.mode !== "obafgkm-chart" && spec.mode !== "balmer-absorption") {
    issues.push('mode must be "obafgkm-chart" or "balmer-absorption"');
  }
  if (
    typeof spec.spectralClass !== "string" ||
    !(spec.spectralClass in SPECTRAL_CLASS_TABLE)
  ) {
    issues.push('spectralClass must be one of "O","B","A","F","G","K","M"');
  }
  if (!inRange(spec.surfaceTempK, 2500, 50000)) {
    issues.push("surfaceTempK must be in [2500, 50000] K");
  }
  if (
    typeof spec.spectralClass === "string" &&
    spec.spectralClass in SPECTRAL_CLASS_TABLE &&
    isNum(spec.surfaceTempK)
  ) {
    const row = SPECTRAL_CLASS_TABLE[spec.spectralClass];
    if (spec.surfaceTempK < row.tMin || spec.surfaceTempK > row.tMax) {
      issues.push(
        `surfaceTempK ${spec.surfaceTempK} K does not match AQA spectral class ${spec.spectralClass} (${row.tMin}–${row.tMax} K)`,
      );
    }
  }
  if (
    !Number.isInteger(spec.balmerUpperN) ||
    !inRange(spec.balmerUpperN, 3, 6)
  ) {
    issues.push("balmerUpperN must be an integer in [3, 6]");
  }
  return { valid: issues.length === 0, issues };
}

function solveSpectralBalmer(spec: Record<string, unknown>): DomainSolveOutput {
  const cls = spec.spectralClass as string;
  const tempK = spec.surfaceTempK as number;
  const nUpper = spec.balmerUpperN as number;
  const row = SPECTRAL_CLASS_TABLE[cls];

  const wienPeakWavelengthNm = (ALEVEL_OG_WIEN_ALPHA / tempK) * 1e9;
  const balmerPhotonEnergyEv = 13.6 * (0.25 - 1 / (nUpper * nUpper));
  const balmerPhotonEnergyJ =
    balmerPhotonEnergyEv * ALEVEL_OG_ELEMENTARY_CHARGE_C;
  const balmerWavelengthNm =
    ((ALEVEL_OG_PLANCK_JS * ALEVEL_OG_SPEED_OF_LIGHT_MS) / balmerPhotonEnergyJ) *
    1e9;
  const balmerFrequencyHz = balmerPhotonEnergyJ / ALEVEL_OG_PLANCK_JS;

  const quantities: VerifiedQuantityMap = {
    surfaceTempK: tempK,
    balmerUpperN: nUpper,
    wienPeakWavelengthNm,
    balmerPhotonEnergyEv,
    balmerPhotonEnergyJ,
    balmerWavelengthNm,
    balmerFrequencyHz,
    spectralClassName: `spectral class ${cls}`,
    intrinsicColour: row.colour,
    prominentLines: row.lines,
    balmerPeakReason:
      "hydrogen Balmer absorption requires electrons in the n=2 level which peaks in class A stars",
    hotStarBalmerReason:
      "in very hot O stars most hydrogen is ionised so few electrons occupy n=2",
    coolStarBalmerReason:
      "in cool M stars thermal energy is too low to excite electrons from n=1 to n=2",
    spectralLorSummary:
      "O B A F G K M temperature colour Balmer absorption requires n=2 state peaking in class A",
  };
  return {
    solverId: "sixthphysics/al-og-astro-spectral-balmer/1.0.0",
    quantities,
    publicNumbers: [tempK, nUpper],
  };
}

function renderSpectralBalmerSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "obafgkm-chart" | "balmer-absorption";
  const nUpper = spec.balmerUpperN as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("balm-arr", options);
  const defs = arrowMarkerDef(arrId, "#dc2626");
  const parts: string[] = [];

  if (mode === "balmer-absorption") {
    parts.push(
      svgText(320, 26, "Hydrogen Balmer Absorption Series (Excited n = 2 State)", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: energy levels
    parts.push(
      `<rect x="24" y="46" width="330" height="282" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    const levels: ReadonlyArray<[string, number, number]> = [
      ["n = ∞", 0, 72],
      ["n = 6", -0.38, 92],
      ["n = 5", -0.54, 114],
      ["n = 4", -0.85, 142],
      ["n = 3", -1.51, 180],
      ["n = 2", -3.4, 240],
      ["n = 1", -13.6, 306],
    ];
    for (const [nLbl, eVal, py] of levels) {
      parts.push(
        `<line x1="78" y1="${py}" x2="278" y2="${py}" stroke="${nLbl === "n = 2" ? "#1d4ed8" : "#475569"}" stroke-width="${nLbl === "n = 2" ? 2.6 : 1.5}" ${nLbl === "n = ∞" ? 'stroke-dasharray="5 3"' : ""}/>`,
      );
      parts.push(
        svgText(70, py + 4, nLbl, {
          anchor: "end",
          size: 10.5,
          weight: nLbl === "n = 2" ? "700" : undefined,
          fill: nLbl === "n = 2" ? "#1d4ed8" : "#334155",
          publicLabels,
        }),
      );
      parts.push(
        svgText(286, py + 4, `${eVal === 0 ? "0" : `−${Math.abs(eVal).toFixed(2)}`} eV`, {
          anchor: "start",
          size: 10,
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    // Upward Balmer absorption arrows from n=2 to n=3,4,5,6
    const balmerTargets: ReadonlyArray<[number, number, number, string, string]> = [
      [3, 112, 180, "#dc2626", "Hα"],
      [4, 152, 142, "#0284c7", "Hβ"],
      [5, 192, 114, "#4f46e5", "Hγ"],
      [6, 232, 92, "#7e22ce", "Hδ"],
    ];
    for (const [nT, ax, yTop, col, lbl] of balmerTargets) {
      const highlight = nT === nUpper;
      parts.push(
        `<line x1="${ax}" y1="238" x2="${ax}" y2="${yTop + 4}" stroke="${col}" stroke-width="${highlight ? 2.8 : 1.8}" marker-end="url(#${arrId})"/>`,
      );
      parts.push(
        svgText(ax, yTop - 6, lbl, {
          size: 10.5,
          weight: "700",
          fill: col,
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(178, 286, "Thermal excitation populates n = 2 first", {
        size: 10,
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    // Right panel: visible absorption spectrum & stellar Balmer strength curve
    parts.push(
      `<rect x="372" y="46" width="244" height="282" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(494, 70, "Visible Balmer Absorption Spectrum", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Coloured continuum bands
    const bands: ReadonlyArray<[number, number, string]> = [
      [392, 34, "#7e22ce"],
      [426, 36, "#2563eb"],
      [462, 34, "#06b6d4"],
      [496, 34, "#22c55e"],
      [530, 34, "#eab308"],
      [564, 34, "#dc2626"],
    ];
    for (const [bx, bw, col] of bands) {
      parts.push(
        `<rect x="${bx}" y="86" width="${bw}" height="44" fill="${col}" fill-opacity="0.72"/>`,
      );
    }
    // Dark absorption lines
    for (const [lx, lbl] of [
      [406, "410"],
      [424, "434"],
      [468, "486"],
      [576, "656"],
    ] as const) {
      parts.push(
        `<line x1="${lx}" y1="86" x2="${lx}" y2="130" stroke="#0f172a" stroke-width="2.6"/>`,
      );
      parts.push(
        svgText(lx, 146, lbl, { size: 9.5, fill: "#334155", publicLabels }),
      );
    }
    parts.push(
      svgText(494, 162, "Wavelength / nm", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Balmer strength vs OBAFGKM curve
    parts.push(
      svgText(494, 192, "Balmer Line Strength vs Class", {
        size: 11,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      `<line x1="396" y1="286" x2="594" y2="286" stroke="#475569" stroke-width="1.5"/>`,
    );
    parts.push(
      `<line x1="396" y1="206" x2="396" y2="286" stroke="#475569" stroke-width="1.5"/>`,
    );
    const curvePts: Array<[number, number]> = [];
    for (let i = 0; i <= 40; i += 1) {
      const u = i / 40;
      const strength = Math.exp(-(((u - 0.34) / 0.17) ** 2));
      curvePts.push([396 + u * 194, 284 - strength * 70]);
    }
    parts.push(
      `<path d="${buildPolylinePath(curvePts)}" fill="none" stroke="#1d4ed8" stroke-width="2.4"/>`,
    );
    const clsLetters = ["O", "B", "A", "F", "G", "K", "M"];
    for (let i = 0; i < clsLetters.length; i += 1) {
      parts.push(
        svgText(408 + i * 29, 304, clsLetters[i], {
          size: 10.5,
          weight: clsLetters[i] === "A" ? "700" : undefined,
          fill: clsLetters[i] === "A" ? "#1d4ed8" : "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(494, 320, "Hot O: ionised  |  Cool M: stays in n = 1", {
        size: 9.8,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "nuclear_diagram",
      svgMarkup: wrapSvg({
        title: "Hydrogen Balmer absorption energy levels and line strength across spectral classes",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // OBAFGKM temperature & absorption-line strength chart
  parts.push(
    svgText(320, 26, "Stellar Spectral Classes O B A F G K M (AQA Classification)", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const classes = ["O", "B", "A", "F", "G", "K", "M"] as const;
  const x0 = 56;
  const colW = 76;
  // Top coloured spectral header strip
  for (let i = 0; i < classes.length; i += 1) {
    const cls = classes[i];
    const row = SPECTRAL_CLASS_TABLE[cls];
    const cx = x0 + i * colW;
    parts.push(
      `<rect x="${cx}" y="48" width="${colW}" height="46" fill="${row.hex}" stroke="#64748b" stroke-width="1.2"/>`,
    );
    parts.push(
      svgText(cx + colW / 2, 68, cls, {
        size: 14,
        weight: "700",
        fill: cls === "O" || cls === "M" ? "#ffffff" : "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(cx + colW / 2, 85, row.colour, {
        size: 9.5,
        fill: cls === "O" || cls === "M" ? "#f8fafc" : "#334155",
        publicLabels,
      }),
    );
    // Temperature range row
    parts.push(
      `<rect x="${cx}" y="94" width="${colW}" height="28" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>`,
    );
    parts.push(
      svgText(cx + colW / 2, 112, row.tempBand.replace(" K", ""), {
        size: 8.8,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(28, 112, "T / K", {
      size: 10.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Relative absorption line strength curves plot
  const py0 = 136;
  const ph = 166;
  const pw = colW * 7;
  parts.push(
    `<rect x="${x0}" y="${py0}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#64748b" stroke-width="1.4"/>`,
  );
  for (let i = 1; i < 7; i += 1) {
    parts.push(
      `<line x1="${x0 + i * colW}" y1="${py0}" x2="${x0 + i * colW}" y2="${py0 + ph}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
  }

  const curves: ReadonlyArray<[string, string, (u: number) => number]> = [
    ["He⁺ / He", "#2563eb", (u) => Math.exp(-(((u - 0.1) / 0.13) ** 2))],
    ["H Balmer", "#0f766e", (u) => Math.exp(-(((u - 0.35) / 0.16) ** 2))],
    ["Metals", "#d97706", (u) => Math.exp(-(((u - 0.68) / 0.24) ** 2))],
    ["TiO", "#dc2626", (u) => Math.exp(-(((u - 0.94) / 0.11) ** 2))],
  ];

  for (const [, col, fn] of curves) {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 70; i += 1) {
      const u = i / 70;
      pts.push([x0 + u * pw, py0 + ph - 10 - fn(u) * (ph - 32)]);
    }
    parts.push(
      `<path d="${buildPolylinePath(pts)}" fill="none" stroke="${col}" stroke-width="2.4"/>`,
    );
  }

  // Curve legend along bottom
  const legendItems: ReadonlyArray<[string, string, number]> = [
    ["He⁺ / He (O–B)", "#2563eb", 104],
    ["H Balmer (peaks A)", "#0f766e", 242],
    ["Ionised / neutral metals (F–K)", "#d97706", 404],
    ["TiO bands (M)", "#dc2626", 554],
  ];
  for (const [lbl, col, lx] of legendItems) {
    parts.push(
      `<line x1="${lx - 42}" y1="324" x2="${lx - 24}" y2="324" stroke="${col}" stroke-width="3"/>`,
    );
    parts.push(
      svgText(lx - 18, 328, lbl, {
        anchor: "start",
        size: 10,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(24, py0 + ph / 2, "Line strength", {
      size: 11,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 24 ${c(py0 + ph / 2)})`,
      publicLabels,
    }),
  );

  // Mark queried star temperature only if surfaceTempK is not hidden
  if (!hidden.has("surfaceTempK") && !hidden.has("spectralClassName")) {
    publicNumbers.push(spec.surfaceTempK as number);
    parts.push(
      svgText(
        320,
        348,
        `Surface temperature decreases left to right (50 000 K → < 3 500 K)`,
        { size: 10.5, fill: "#475569", publicLabels },
      ),
    );
  }

  return {
    visualFamily: "nuclear_diagram",
    svgMarkup: wrapSvg({
      title: "Stellar spectral classes O B A F G K M temperature bands and relative absorption line strengths",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  8. al-og-astro-hr-blackbody-aqa (Option 3.9.2.3 & 3.9.2.5 — Grav-Astro)   */
/* ========================================================================== */

function validateHrBlackbody(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-astro-hr-blackbody-aqa", issues);
  if (spec.mode !== "hr-diagram-aqa" && spec.mode !== "blackbody-curves") {
    issues.push('mode must be "hr-diagram-aqa" or "blackbody-curves"');
  }
  if (!inRange(spec.starTempK, 2600, 42000)) {
    issues.push("starTempK must be in [2600, 42000] K");
  }
  if (!inRange(spec.starRadiusSolar, 0.008, 300)) {
    issues.push("starRadiusSolar must be in [0.008, 300] R_sun");
  }
  if (!inRange(spec.refTempK, 2800, 30000)) {
    issues.push("refTempK must be in [2800, 30000] K");
  }
  if (!inRange(spec.refRadiusSolar, 0.2, 50)) {
    issues.push("refRadiusSolar must be in [0.2, 50] R_sun");
  }
  if (!inRange(spec.starAbsoluteMag, -9, 14.5)) {
    issues.push("starAbsoluteMag must be in [-9, 14.5]");
  }
  if (
    spec.starRegion !== "main-sequence" &&
    spec.starRegion !== "red-giant" &&
    spec.starRegion !== "white-dwarf" &&
    spec.starRegion !== "supergiant"
  ) {
    issues.push(
      'starRegion must be "main-sequence", "red-giant", "white-dwarf", or "supergiant"',
    );
  }
  return { valid: issues.length === 0, issues };
}

function solveHrBlackbody(spec: Record<string, unknown>): DomainSolveOutput {
  const t1 = spec.starTempK as number;
  const r1Sol = spec.starRadiusSolar as number;
  const t2 = spec.refTempK as number;
  const r2Sol = spec.refRadiusSolar as number;
  const absMag = spec.starAbsoluteMag as number;
  const region = spec.starRegion as
    | "main-sequence"
    | "red-giant"
    | "white-dwarf"
    | "supergiant";

  const r1M = r1Sol * ALEVEL_OG_SOLAR_RADIUS_M;
  const r2M = r2Sol * ALEVEL_OG_SOLAR_RADIUS_M;
  const starPowerW =
    ALEVEL_OG_STEFAN_SIGMA * 4 * Math.PI * r1M * r1M * t1 ** 4;
  const refPowerW =
    ALEVEL_OG_STEFAN_SIGMA * 4 * Math.PI * r2M * r2M * t2 ** 4;
  const powerRatioToRef = starPowerW / refPowerW;
  const radiusRatioToRef = r1Sol / r2Sol;
  const starPeakWavelengthNm = (ALEVEL_OG_WIEN_ALPHA / t1) * 1e9;
  const refPeakWavelengthNm = (ALEVEL_OG_WIEN_ALPHA / t2) * 1e9;

  const regionTextMap: Readonly<Record<typeof region, string>> = {
    "main-sequence": "main sequence",
    "red-giant": "red giant",
    "white-dwarf": "white dwarf",
    supergiant: "supergiant",
  };

  const quantities: VerifiedQuantityMap = {
    starTempK: t1,
    starRadiusSolar: r1Sol,
    refTempK: t2,
    refRadiusSolar: r2Sol,
    starAbsoluteMag: absMag,
    starRadiusM: r1M,
    starPowerW,
    refPowerW,
    powerRatioToRef,
    radiusRatioToRef,
    starPeakWavelengthNm,
    refPeakWavelengthNm,
    hrRegionLabel: regionTextMap[region],
    sunEvolutionTrack:
      "main sequence to red giant then white dwarf",
    blackBodyCurveTrend:
      "higher temperature shifts peak to shorter wavelength and raises intensity at all wavelengths",
    blackBodyAssumptions:
      "star acts as a black body with isotropic emission and negligible interstellar absorption",
  };
  return {
    solverId: "sixthphysics/al-og-astro-hr-blackbody/1.0.0",
    quantities,
    publicNumbers: [t1, r1Sol, t2, r2Sol, absMag],
  };
}

function renderHrBlackbodySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "hr-diagram-aqa" | "blackbody-curves";
  const t1 = spec.starTempK as number;
  const t2 = spec.refTempK as number;
  const absMag = spec.starAbsoluteMag as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("hr-arr", options);
  const defs = arrowMarkerDef(arrId, "#0f766e");
  const parts: string[] = [];

  if (mode === "blackbody-curves") {
    parts.push(
      svgText(320, 26, "Black-Body Radiation Curves (Wien & Stefan Laws)", {
        size: 14,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const x0 = 76;
    const y0 = 48;
    const w = 516;
    const h = 248;
    const lamMaxNm = 2400;
    const mapX = (nm: number) => x0 + (nm / lamMaxNm) * w;

    // Relative Planck intensity curve helper
    const planckRel = (lamNm: number, tempK: number) => {
      const lamM = lamNm * 1e-9;
      const x = (ALEVEL_OG_PLANCK_JS * ALEVEL_OG_SPEED_OF_LIGHT_MS) / (lamM * 1.38e-23 * tempK);
      if (x > 60) return 0;
      return (1 / lamNm ** 5) / (Math.exp(x) - 1);
    };

    const tHot = Math.max(t1, t2);
    const tCool = Math.min(t1, t2);
    // Compute peak for normalization
    let peakHot = 1e-30;
    for (let nm = 80; nm <= lamMaxNm; nm += 10) {
      peakHot = Math.max(peakHot, planckRel(nm, tHot));
    }
    const mapY = (val: number) => y0 + h - (val / (peakHot * 1.12)) * h;

    parts.push(
      `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
    );
    // Visible spectrum band 400-700 nm
    parts.push(
      `<rect x="${c(mapX(400))}" y="${y0}" width="${c(mapX(700) - mapX(400))}" height="${h}" fill="#fef08a" fill-opacity="0.28"/>`,
    );
    parts.push(
      svgText((mapX(400) + mapX(700)) / 2, y0 + 18, "Visible", {
        size: 10,
        weight: "600",
        fill: "#854d0e",
        publicLabels,
      }),
    );

    for (let nm = 0; nm <= lamMaxNm; nm += 400) {
      const px = mapX(nm);
      parts.push(
        `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      publicNumbers.push(nm);
      parts.push(
        svgText(px, y0 + h + 18, String(nm), {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    const hotPts: Array<[number, number]> = [];
    const coolPts: Array<[number, number]> = [];
    for (let nm = 60; nm <= lamMaxNm; nm += 12) {
      hotPts.push([mapX(nm), mapY(planckRel(nm, tHot))]);
      coolPts.push([mapX(nm), mapY(planckRel(nm, tCool))]);
    }
    parts.push(
      `<path d="${buildPolylinePath(hotPts)}" fill="none" stroke="#1d4ed8" stroke-width="2.6"/>`,
    );
    parts.push(
      `<path d="${buildPolylinePath(coolPts)}" fill="none" stroke="#dc2626" stroke-width="2.4" stroke-dasharray="7 4"/>`,
    );

    // Peak markers
    const lamHot = Math.min(lamMaxNm - 60, (ALEVEL_OG_WIEN_ALPHA / tHot) * 1e9);
    const lamCool = Math.min(lamMaxNm - 60, (ALEVEL_OG_WIEN_ALPHA / tCool) * 1e9);
    parts.push(
      `<line x1="${c(mapX(lamHot))}" y1="${c(mapY(planckRel(lamHot, tHot)))}" x2="${c(mapX(lamHot))}" y2="${y0 + h}" stroke="#1d4ed8" stroke-width="1.3" stroke-dasharray="3 3"/>`,
    );
    parts.push(
      `<line x1="${c(mapX(lamCool))}" y1="${c(mapY(planckRel(lamCool, tCool)))}" x2="${c(mapX(lamCool))}" y2="${y0 + h}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="3 3"/>`,
    );

    const lblHot =
      !hidden.has("starTempK") && !hidden.has("refTempK")
        ? `Hotter star (T = ${fmtVal(tHot, 3)} K)`
        : "Hotter star (higher T)";
    const lblCool =
      !hidden.has("starTempK") && !hidden.has("refTempK")
        ? `Cooler star (T = ${fmtVal(tCool, 3)} K)`
        : "Cooler star (lower T)";
    if (!hidden.has("starTempK") && !hidden.has("refTempK")) {
      publicNumbers.push(tHot, tCool);
    }
    parts.push(
      svgText(576, 84, lblHot, {
        anchor: "end",
        size: 11.5,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    parts.push(
      svgText(576, 106, lblCool, {
        anchor: "end",
        size: 11.5,
        weight: "700",
        fill: "#dc2626",
        publicLabels,
      }),
    );

    parts.push(
      svgText(x0 + w / 2, 344, "Wavelength λ / nm", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(24, y0 + h / 2, "Relative radiated intensity", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
        publicLabels,
      }),
    );

    return {
      visualFamily: "astro_diagram",
      svgMarkup: wrapSvg({
        title: "Black-body spectral intensity versus wavelength curves for two stellar temperatures",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Official AQA Hertzsprung-Russell diagram (M: -10 to +15; T: 50 000 K to 2 500 K)
  parts.push(
    svgText(320, 22, "Hertzsprung–Russell (HR) Diagram — AQA Scale", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const x0 = 78;
  const y0 = 56;
  const w = 516;
  const h = 236;
  const logTHi = Math.log10(50000);
  const logTLo = Math.log10(2500);
  const mapX = (T: number) =>
    x0 + ((logTHi - Math.log10(T)) / (logTHi - logTLo)) * w;
  const mapY = (M: number) => y0 + ((M - -10) / 25) * h;

  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#475569" stroke-width="1.5"/>`,
  );

  // Top O B A F G K M axis
  const specTicks: ReadonlyArray<[string, number]> = [
    ["O", 36000],
    ["B", 17000],
    ["A", 9200],
    ["F", 6700],
    ["G", 5500],
    ["K", 4200],
    ["M", 3000],
  ];
  for (const [cls, tMid] of specTicks) {
    parts.push(
      svgText(mapX(tMid), y0 - 8, cls, {
        size: 11,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
  }

  // Temperature ticks (reversed log scale 50 000 -> 2 500 K)
  for (const tk of [50000, 20000, 10000, 5000, 2500]) {
    const px = mapX(tk);
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(tk);
    parts.push(
      svgText(px, y0 + h + 17, tk.toLocaleString("en-GB").replace(/,/g, " "), {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Absolute magnitude M ticks (-10 to +15)
  for (const mVal of [-10, -5, 0, 5, 10, 15]) {
    const py = mapY(mVal);
    parts.push(
      `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(mVal);
    parts.push(
      svgText(x0 - 8, py + 4, mVal > 0 ? `+${mVal}` : fmtTick(mVal), {
        anchor: "end",
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Shaded HR regions
  // Supergiants band
  parts.push(
    `<ellipse cx="388" cy="${c(mapY(-6))}" rx="156" ry="20" fill="#fed7aa" fill-opacity="0.55" stroke="#ea580c" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(396, mapY(-6) + 4, "Supergiants", {
      size: 10.5,
      weight: "600",
      fill: "#9a3412",
      publicLabels,
    }),
  );
  // Red Giants
  parts.push(
    `<ellipse cx="${c(mapX(4200))}" cy="${c(mapY(0))}" rx="68" ry="24" fill="#fecaca" fill-opacity="0.55" stroke="#dc2626" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(4200), mapY(0) + 4, "Red Giants", {
      size: 10.5,
      weight: "600",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  // Main sequence diagonal band
  parts.push(
    `<path d="M ${c(mapX(40000))} ${c(mapY(-6))} Q ${c(mapX(8500))} ${c(mapY(2.5))}, ${c(mapX(2900))} ${c(mapY(12.5))}" fill="none" stroke="#93c5fd" stroke-width="26" stroke-opacity="0.45" stroke-linecap="round"/>`,
  );
  parts.push(
    svgText(mapX(14000), mapY(-0.5), "Main Sequence", {
      size: 11,
      weight: "700",
      fill: "#1e3a8a",
      rotate: `rotate(23 ${c(mapX(14000))} ${c(mapY(-0.5))})`,
      publicLabels,
    }),
  );
  // White Dwarfs
  parts.push(
    `<ellipse cx="${c(mapX(13000))}" cy="${c(mapY(11.5))}" rx="74" ry="18" fill="#e0e7ff" fill-opacity="0.6" stroke="#4f46e5" stroke-width="1.2"/>`,
  );
  parts.push(
    svgText(mapX(13000), mapY(11.5) + 4, "White Dwarfs", {
      size: 10.5,
      weight: "600",
      fill: "#312e81",
      publicLabels,
    }),
  );

  // Sun marker & Sun evolutionary track (MS -> Red Giant -> White Dwarf)
  const sunX = mapX(5800);
  const sunY = mapY(4.8);
  const rgX = mapX(3900);
  const rgY = mapY(-0.5);
  const wdX = mapX(12000);
  const wdY = mapY(11.2);
  parts.push(
    `<path d="M ${c(sunX)} ${c(sunY)} Q ${c(mapX(4400))} ${c(mapY(2.2))}, ${c(rgX)} ${c(rgY)}" fill="none" stroke="#0f766e" stroke-width="2" stroke-dasharray="5 3" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<path d="M ${c(rgX)} ${c(rgY)} Q ${c(mapX(16000))} ${c(mapY(2.0))}, ${c(wdX)} ${c(wdY)}" fill="none" stroke="#0f766e" stroke-width="2" stroke-dasharray="5 3" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    `<circle cx="${c(sunX)}" cy="${c(sunY)}" r="5.5" fill="#facc15" stroke="#854d0e" stroke-width="1.8"/>`,
  );
  parts.push(
    svgText(sunX - 10, sunY + 16, "Sun", {
      size: 10.5,
      weight: "700",
      fill: "#854d0e",
      publicLabels,
    }),
  );

  // Mystery star X marker
  if (!hidden.has("starTempK") || !hidden.has("starAbsoluteMag")) {
    const sx = mapX(Math.min(48000, Math.max(2600, t1)));
    const sy = mapY(absMag);
    parts.push(
      `<circle cx="${c(sx)}" cy="${c(sy)}" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.5"/>`,
    );
    parts.push(
      svgText(sx + 10, sy - 6, "Star X", {
        anchor: "start",
        size: 10.5,
        weight: "700",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
  }

  parts.push(
    svgText(x0 + w / 2, 344, "Surface temperature T / K (decreasing left to right)", {
      size: 11.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(24, y0 + h / 2, "Absolute magnitude M", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  return {
    visualFamily: "astro_diagram",
    svgMarkup: wrapSvg({
      title: "AQA Hertzsprung-Russell diagram showing main sequence, giants, dwarfs and Sun evolutionary track",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  9. al-og-astro-bigbang-cmbr-binaries (Option 3.9.1.3, 3.9.2.6, 3.9.3.1-2) */
/* ========================================================================== */

function validateBigBangBinaries(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-astro-bigbang-cmbr-binaries", issues);
  if (
    spec.mode !== "cmbr-bigbang" &&
    spec.mode !== "spectroscopic-binary" &&
    spec.mode !== "ir-xray-telescopes" &&
    spec.mode !== "neutron-star-grb"
  ) {
    issues.push(
      'mode must be "cmbr-bigbang", "spectroscopic-binary", "ir-xray-telescopes", or "neutron-star-grb"',
    );
  }
  if (!inRange(spec.restWavelengthNm, 400, 680)) {
    issues.push("restWavelengthNm must be in [400, 680] nm");
  }
  if (!inRange(spec.maxDeltaLambdaNm, 0.04, 0.65)) {
    issues.push("maxDeltaLambdaNm must be in [0.04, 0.65] nm");
  }
  if (!inRange(spec.orbitalPeriodDays, 1.0, 45.0)) {
    issues.push("orbitalPeriodDays must be in [1.0, 45.0] days");
  }
  if (!inRange(spec.radioFreqMHz, 900, 2200)) {
    issues.push("radioFreqMHz must be in [900, 2200] MHz");
  }
  if (!inRange(spec.radialSpeedKmS, 20, 450)) {
    issues.push("radialSpeedKmS must be in [20, 450] km s^-1");
  }
  if (!inRange(spec.neutronStarMassSolar, 1.2, 2.2)) {
    issues.push("neutronStarMassSolar must be in [1.2, 2.2]");
  }
  if (!inRange(spec.neutronStarRadiusKm, 9.0, 15.0)) {
    issues.push("neutronStarRadiusKm must be in [9.0, 15.0] km");
  }
  return { valid: issues.length === 0, issues };
}

function solveBigBangBinaries(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const lam0 = spec.restWavelengthNm as number;
  const dLam = spec.maxDeltaLambdaNm as number;
  const periodDays = spec.orbitalPeriodDays as number;
  const radioMHz = spec.radioFreqMHz as number;
  const vRadKmS = spec.radialSpeedKmS as number;
  const mSol = spec.neutronStarMassSolar as number;
  const rKm = spec.neutronStarRadiusKm as number;

  const orbitalSpeedMs = (dLam / lam0) * ALEVEL_OG_SPEED_OF_LIGHT_MS;
  const orbitalSpeedKmS = orbitalSpeedMs / 1e3;
  const orbitalRadiusM =
    (orbitalSpeedMs * (periodDays * 86400)) / (2 * Math.PI);
  const radioDeltaFreqKHz =
    ((vRadKmS * 1e3) / ALEVEL_OG_SPEED_OF_LIGHT_MS) * (radioMHz * 1e3);

  const mKg = mSol * ALEVEL_OG_SOLAR_MASS_KG;
  const rM = rKm * 1e3;
  const neutronStarDensityKgM3 = mKg / ((4 / 3) * Math.PI * rM ** 3);
  const schwarzschildRadiusKm =
    ((2 * ALEVEL_OG_NEWTON_G * mKg) / ALEVEL_OG_SPEED_OF_LIGHT_MS ** 2) / 1e3;
  const cmbrPeakWavelengthMm = (ALEVEL_OG_WIEN_ALPHA / 2.7) * 1e3;

  const quantities: VerifiedQuantityMap = {
    restWavelengthNm: lam0,
    maxDeltaLambdaNm: dLam,
    orbitalPeriodDays: periodDays,
    radioFreqMHz: radioMHz,
    radialSpeedKmS: vRadKmS,
    neutronStarMassSolar: mSol,
    neutronStarRadiusKm: rKm,
    orbitalSpeedMs,
    orbitalSpeedKmS,
    orbitalRadiusM,
    radioDeltaFreqKHz,
    neutronStarDensityKgM3,
    schwarzschildRadiusKm,
    cmbrPeakWavelengthMm,
    bigBangEvidence:
      "isotropic 2.7 K microwave background radiation and primordial 75 percent hydrogen 25 percent helium mass ratio",
    binaryOrbitPrinciple:
      "spectroscopic binary viewed in its orbital plane produces periodic alternating blue and red Doppler shifts",
    irXrayTelescopePrinciple:
      "infrared telescopes need cryogenic cooling while X-ray telescopes use grazing-incidence mirrors in space",
    neutronGrbPrinciple:
      "neutron stars consist of densely packed neutrons at nuclear density and collapsing supergiants emit gamma-ray bursts",
    blackHoleEscapePrinciple:
      "escape velocity at the event horizon equals or exceeds the speed of light",
    bigBangLorSummary:
      "cosmological microwave background stretched to 2.7 K plus 75 percent hydrogen and 25 percent helium abundance",
  };
  return {
    solverId: "sixthphysics/al-og-astro-bigbang-binaries/1.0.0",
    quantities,
    publicNumbers: [lam0, dLam, periodDays, radioMHz, vRadKmS, mSol, rKm],
  };
}

function renderBigBangBinariesSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as
    | "cmbr-bigbang"
    | "spectroscopic-binary"
    | "ir-xray-telescopes"
    | "neutron-star-grb";
  const lam0 = spec.restWavelengthNm as number;
  const dLam = spec.maxDeltaLambdaNm as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("bb-arr", options);
  const defs = arrowMarkerDef(arrId, "#0369a1");
  const parts: string[] = [];

  if (mode === "cmbr-bigbang") {
    parts.push(
      svgText(320, 26, "Big Bang Cosmology Evidence: CMBR Spectrum & H / He Abundance", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: 2.7 K CMBR blackbody curve
    parts.push(
      `<rect x="24" y="48" width="326" height="276" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(187, 72, "Cosmological Microwave Background (2.7 K)", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    const gx = 64;
    const gy = 92;
    const gw = 264;
    const gh = 178;
    parts.push(
      `<line x1="${gx}" y1="${gy + gh}" x2="${gx + gw}" y2="${gy + gh}" stroke="#475569" stroke-width="1.6"/>`,
    );
    parts.push(
      `<line x1="${gx}" y1="${gy}" x2="${gx}" y2="${gy + gh}" stroke="#475569" stroke-width="1.6"/>`,
    );
    const pts: Array<[number, number]> = [];
    for (let i = 1; i <= 60; i += 1) {
      const mm = (i / 60) * 5.0;
      const u = mm / 1.07;
      // Normalized blackbody-like shape peaking at u=1
      const val = (u ** -5) / (Math.exp(4.965 / u) - 1) * 142.3;
      pts.push([gx + (mm / 5.0) * gw, gy + gh - Math.min(1, val) * (gh - 22)]);
    }
    parts.push(
      `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#1d4ed8" stroke-width="2.6"/>`,
    );
    for (let mm = 0; mm <= 5; mm += 1) {
      const px = gx + (mm / 5) * gw;
      parts.push(
        svgText(px, gy + gh + 16, String(mm), {
          size: 10,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(gx + gw / 2, gy + gh + 36, "Wavelength λ / mm (microwaves)", {
        size: 10.5,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(42, gy + gh / 2, "Intensity", {
        size: 10.5,
        weight: "600",
        fill: "#0f172a",
        rotate: `rotate(-90 42 ${c(gy + gh / 2)})`,
        publicLabels,
      }),
    );

    // Right panel: Primordial H & He mass fractions
    parts.push(
      `<rect x="366" y="48" width="250" height="276" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(491, 72, "Primordial Element Abundance", {
        size: 11.5,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      `<rect x="414" y="114" width="58" height="148" rx="4" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.6"/>`,
    );
    parts.push(
      `<rect x="510" y="212" width="58" height="50" rx="4" fill="#f59e0b" stroke="#b45309" stroke-width="1.6"/>`,
    );
    parts.push(
      `<line x1="394" y1="262" x2="594" y2="262" stroke="#475569" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(443, 104, "~75%", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(539, 202, "~25%", {
        size: 11.5,
        weight: "700",
        fill: "#92400e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(443, 280, "Hydrogen (¹H)", {
        size: 10.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(539, 280, "Helium (⁴He)", {
        size: 10.5,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(491, 308, "By mass (3 : 1 mass ratio)", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "astro_diagram",
      svgMarkup: wrapSvg({
        title: "Cosmological microwave background black-body spectrum and primordial hydrogen helium mass abundance",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "ir-xray-telescopes") {
    parts.push(
      svgText(320, 26, "Infrared (Cooled) & X-Ray (Grazing-Incidence) Telescopes", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    // Left: I-R telescope
    parts.push(
      `<rect x="24" y="48" width="286" height="280" rx="10" fill="#fff7ed" stroke="#fdba74" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(167, 72, "Infrared (I-R) Telescope", {
        size: 12,
        weight: "700",
        fill: "#9a3412",
        publicLabels,
      }),
    );
    parts.push(
      `<path d="M 78 232 Q 167 270, 256 232" fill="none" stroke="#c2410c" stroke-width="5" stroke-linecap="round"/>`,
    );
    parts.push(
      `<line x1="104" y1="100" x2="104" y2="244" stroke="#ea580c" stroke-width="1.8" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<line x1="230" y1="100" x2="230" y2="244" stroke="#ea580c" stroke-width="1.8" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<line x1="104" y1="244" x2="167" y2="160" stroke="#ea580c" stroke-width="1.6"/>`,
    );
    parts.push(
      `<line x1="230" y1="244" x2="167" y2="160" stroke="#ea580c" stroke-width="1.6"/>`,
    );
    parts.push(
      `<rect x="142" y="138" width="50" height="24" rx="4" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(167, 154, "Cryo CCD", {
        size: 9.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(167, 286, "Cooled to suppress thermal I-R noise", {
        size: 10.5,
        fill: "#7c2d12",
        publicLabels,
      }),
    );
    parts.push(
      svgText(167, 306, "High dry mountain or space (H₂O absorbs I-R)", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right: X-ray grazing-incidence telescope
    parts.push(
      `<rect x="330" y="48" width="286" height="280" rx="10" fill="#eff6ff" stroke="#93c5fd" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(473, 72, "Space X-Ray Telescope", {
        size: 12,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Nested grazing-incidence mirror walls
    parts.push(
      `<path d="M 358 124 L 444 134 L 502 150" fill="none" stroke="#1e293b" stroke-width="4"/>`,
    );
    parts.push(
      `<path d="M 358 232 L 444 222 L 502 206" fill="none" stroke="#1e293b" stroke-width="4"/>`,
    );
    // Grazing rays focusing to detector
    parts.push(
      `<polyline points="342,134 432,134 494,150 568,178" fill="none" stroke="#7c3aed" stroke-width="2"/>`,
    );
    parts.push(
      `<polyline points="342,222 432,222 494,206 568,178" fill="none" stroke="#7c3aed" stroke-width="2"/>`,
    );
    parts.push(
      `<rect x="568" y="160" width="24" height="36" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(436, 114, "Grazing-incidence mirrors", {
        size: 10.5,
        weight: "600",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(580, 214, "Detector", {
        size: 10,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(473, 286, "Shallow reflection prevents X-ray absorption", {
        size: 10.5,
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(473, 306, "Must orbit in space (atmosphere absorbs X-rays)", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "astro_diagram",
      svgMarkup: wrapSvg({
        title: "Comparison of cryogenically cooled infrared telescope and grazing-incidence X-ray space telescope",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "neutron-star-grb") {
    parts.push(
      svgText(320, 26, "Core-Collapse Supernova: Neutron Star & Gamma-Ray Burst (GRB)", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      `<rect x="30" y="48" width="580" height="278" rx="12" fill="#0f172a"/>`,
    );
    // Expanding supernova nebula shell
    parts.push(
      `<circle cx="230" cy="188" r="96" fill="#1e3a8a" fill-opacity="0.35" stroke="#60a5fa" stroke-width="1.8" stroke-dasharray="6 4"/>`,
    );
    // Relativistic GRB narrow beams
    parts.push(
      `<polygon points="230,188 186,62 274,62" fill="#facc15" fill-opacity="0.35"/>`,
    );
    parts.push(
      `<polygon points="230,188 186,314 274,314" fill="#facc15" fill-opacity="0.35"/>`,
    );
    // Dense neutron star core
    parts.push(
      `<circle cx="230" cy="188" r="18" fill="#e0f2fe" stroke="#38bdf8" stroke-width="3"/>`,
    );
    parts.push(
      svgText(230, 78, "Collimated Gamma-Ray Burst (GRB)", {
        size: 11,
        weight: "700",
        fill: "#fde047",
        publicLabels,
      }),
    );
    parts.push(
      svgText(230, 226, "Compact Neutron Star", {
        size: 11,
        weight: "700",
        fill: "#e0f2fe",
        publicLabels,
      }),
    );

    // Callout panel right
    parts.push(
      `<rect x="378" y="84" width="212" height="206" rx="8" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>`,
    );
    parts.push(
      svgText(484, 112, "Key Physical Properties", {
        size: 11.5,
        weight: "700",
        fill: "#f8fafc",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 144, "• Densely packed neutrons", {
        anchor: "start",
        size: 10.5,
        fill: "#bae6fd",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 170, "• Nuclear density ~ 10¹⁷ kg m⁻³", {
        anchor: "start",
        size: 10.5,
        fill: "#bae6fd",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 196, "• Rapid rotation (pulsars)", {
        anchor: "start",
        size: 10.5,
        fill: "#bae6fd",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 224, "• Supergiant collapse → GRB", {
        anchor: "start",
        size: 10.5,
        fill: "#fde047",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 250, "• GRB energy ~ Sun lifetime", {
        anchor: "start",
        size: 10.5,
        fill: "#fde047",
        publicLabels,
      }),
    );
    parts.push(
      svgText(392, 274, "• If v(esc) > c → Black hole", {
        anchor: "start",
        size: 10.5,
        fill: "#fca5a5",
        publicLabels,
      }),
    );

    return {
      visualFamily: "astro_diagram",
      svgMarkup: wrapSvg({
        title: "Core-collapse supernova forming a dense neutron star and collimated gamma-ray burst jets",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Spectroscopic binary viewed in orbital plane
  parts.push(
    svgText(320, 24, "Spectroscopic Binary Viewed in the Plane of Orbit", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Top panel: orbit schematic
  parts.push(
    `<rect x="28" y="42" width="584" height="122" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>`,
  );
  parts.push(
    `<ellipse cx="220" cy="102" rx="116" ry="38" fill="none" stroke="#64748b" stroke-width="1.6" stroke-dasharray="5 3"/>`,
  );
  parts.push(`<circle cx="220" cy="102" r="3.5" fill="#0f172a"/>`);
  parts.push(
    svgText(220, 92, "Centre of mass", {
      size: 9.5,
      fill: "#475569",
      publicLabels,
    }),
  );
  // Star approaching Earth (top right arrow)
  parts.push(`<circle cx="220" cy="64" r="10" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.8"/>`);
  parts.push(
    `<line x1="230" y1="64" x2="292" y2="64" stroke="#1d4ed8" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    svgText(302, 68, "Approaching (−Δλ)", {
      anchor: "start",
      size: 10.5,
      weight: "600",
      fill: "#1d4ed8",
      publicLabels,
    }),
  );
  // Star receding from Earth (bottom left arrow)
  parts.push(`<circle cx="220" cy="140" r="10" fill="#ef4444" stroke="#b91c1c" stroke-width="1.8"/>`);
  parts.push(
    `<line x1="210" y1="140" x2="148" y2="140" stroke="#b91c1c" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
  );
  parts.push(
    svgText(138, 144, "Receding (+Δλ)", {
      anchor: "end",
      size: 10.5,
      weight: "600",
      fill: "#b91c1c",
      publicLabels,
    }),
  );
  parts.push(
    svgText(546, 102, "To Earth", {
      size: 11.5,
      weight: "700",
      fill: "#0f766e",
      publicLabels,
    }),
  );
  parts.push(
    `<line x1="454" y1="102" x2="512" y2="102" stroke="#0f766e" stroke-width="2" marker-end="url(#${arrId})"/>`,
  );

  // Bottom panel: periodic wavelength shift curve
  const gx = 84;
  const gy = 186;
  const gw = 508;
  const gh = 122;
  parts.push(
    `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="#ffffff" stroke="#64748b" stroke-width="1.4"/>`,
  );
  const midY = gy + gh / 2;
  parts.push(
    `<line x1="${gx}" y1="${c(midY)}" x2="${gx + gw}" y2="${c(midY)}" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="4 3"/>`,
  );
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 80; i += 1) {
    const u = i / 80;
    const y = midY - Math.sin(2 * Math.PI * u) * (gh * 0.38);
    pts.push([gx + u * gw, y]);
  }
  parts.push(
    `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#1d4ed8" stroke-width="2.5"/>`,
  );
  for (const [frac, lbl] of [
    [0, "0"],
    [0.25, "T/4"],
    [0.5, "T/2"],
    [0.75, "3T/4"],
    [1, "T"],
  ] as const) {
    parts.push(
      svgText(gx + frac * gw, gy + gh + 16, lbl, {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  if (!hidden.has("restWavelengthNm")) {
    publicNumbers.push(lam0);
    parts.push(
      svgText(gx - 8, midY + 4, `${fmtVal(lam0, 3)}`, {
        anchor: "end",
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  if (!hidden.has("maxDeltaLambdaNm")) {
    publicNumbers.push(dLam);
    parts.push(
      svgText(gx - 8, gy + 16, `+${fmtVal(dLam, 3)}`, {
        anchor: "end",
        size: 10,
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    parts.push(
      svgText(gx - 8, gy + gh - 8, `−${fmtVal(dLam, 3)}`, {
        anchor: "end",
        size: 10,
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(gx + gw / 2, 344, "Orbital phase / time", {
      size: 11.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(20, midY, "λ / nm", {
      size: 11.5,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 20 ${c(midY)})`,
      publicLabels,
    }),
  );

  return {
    visualFamily: "astro_diagram",
    svgMarkup: wrapSvg({
      title: "Spectroscopic binary viewed edge-on showing periodic alternating Doppler wavelength shift",
      defs,
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  10. al-og-tp-uv-catastrophe-planck (Option 3.12.2.1, 3.12.2.2, 3.12.2.4)  */
/* ========================================================================== */

function validateUvPlanck(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-tp-uv-catastrophe-planck", issues);
  if (
    spec.mode !== "uv-catastrophe" &&
    spec.mode !== "newton-huygens-young"
  ) {
    issues.push('mode must be "uv-catastrophe" or "newton-huygens-young"');
  }
  if (!inRange(spec.blackBodyTempK, 2000, 6500)) {
    issues.push("blackBodyTempK must be in [2000, 6500] K");
  }
  if (!inRange(spec.photonFreqHz, 5.0e14, 2.0e15)) {
    issues.push("photonFreqHz must be in [5.0e14, 2.0e15] Hz");
  }
  if (!inRange(spec.workFunctionEv, 1.8, 4.8)) {
    issues.push("workFunctionEv must be in [1.8, 4.8] eV");
  }
  if (isNum(spec.photonFreqHz) && isNum(spec.workFunctionEv)) {
    const eEv =
      (ALEVEL_OG_PLANCK_JS * spec.photonFreqHz) /
      ALEVEL_OG_ELEMENTARY_CHARGE_C;
    if (eEv <= spec.workFunctionEv + 0.15) {
      issues.push("photon energy must exceed workFunctionEv by at least 0.15 eV");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveUvPlanck(spec: Record<string, unknown>): DomainSolveOutput {
  const tempK = spec.blackBodyTempK as number;
  const freq = spec.photonFreqHz as number;
  const phiEv = spec.workFunctionEv as number;

  const photonEnergyJ = ALEVEL_OG_PLANCK_JS * freq;
  const photonEnergyEv = photonEnergyJ / ALEVEL_OG_ELEMENTARY_CHARGE_C;
  const workFunctionJ = phiEv * ALEVEL_OG_ELEMENTARY_CHARGE_C;
  const thresholdFreqHz = workFunctionJ / ALEVEL_OG_PLANCK_JS;
  const maxKeEv = photonEnergyEv - phiEv;
  const maxKeJ = photonEnergyJ - workFunctionJ;
  const peakWavelengthNm = (ALEVEL_OG_WIEN_ALPHA / tempK) * 1e9;

  const quantities: VerifiedQuantityMap = {
    blackBodyTempK: tempK,
    photonFreqHz: freq,
    workFunctionEv: phiEv,
    photonEnergyJ,
    photonEnergyEv,
    workFunctionJ,
    thresholdFreqHz,
    maxKeEv,
    maxKeJ,
    peakWavelengthNm,
    uvCatastrophePrinciple:
      "classical theory predicted infinite radiated intensity at short ultraviolet wavelengths",
    planckQuantaPrinciple:
      "Planck proposed discrete energy quanta E = hf preventing high-frequency divergence",
    einsteinPhotoelectricSignificance:
      "Einstein showed light travels as discrete photons transferring energy one-to-one to electrons",
    newtonPreferredReason:
      "Newton had immense authority and sharp rectilinear shadows hid tiny-wavelength diffraction",
    youngSlitsSignificance:
      "Young double-slit fringes arise from wave superposition and path difference impossible for corpuscles",
    uvPlanckLorSummary:
      "ultraviolet catastrophe Planck discrete quanta E = hf classical wave failure Einstein photon threshold frequency",
  };
  return {
    solverId: "sixthphysics/al-og-tp-uv-planck/1.0.0",
    quantities,
    publicNumbers: [tempK, freq, phiEv],
  };
}

function renderUvPlanckSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "uv-catastrophe" | "newton-huygens-young";
  const tempK = spec.blackBodyTempK as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const parts: string[] = [];

  if (mode === "newton-huygens-young") {
    parts.push(
      svgText(320, 26, "Corpuscular vs Wave Theory & Young's Double-Slit Interference", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: Refraction speed prediction contrast
    parts.push(
      `<rect x="24" y="48" width="286" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(167, 72, "Refraction Speed Prediction", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Air/glass boundary
    parts.push(
      `<rect x="44" y="158" width="246" height="90" fill="#dbeafe" fill-opacity="0.65" stroke="#3b82f6" stroke-width="1.4"/>`,
    );
    parts.push(
      `<line x1="167" y1="88" x2="167" y2="244" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4 3"/>`,
    );
    parts.push(
      `<polyline points="86,96 167,158 206,240" fill="none" stroke="#dc2626" stroke-width="2.4"/>`,
    );
    parts.push(
      svgText(68, 128, "Air", { size: 10.5, fill: "#334155", publicLabels }),
    );
    parts.push(
      svgText(68, 210, "Glass", { size: 10.5, fill: "#1e3a8a", publicLabels }),
    );
    parts.push(
      svgText(167, 272, "Newton corpuscles: v(glass) > v(air)", {
        size: 10.5,
        weight: "600",
        fill: "#991b1b",
        publicLabels,
      }),
    );
    parts.push(
      svgText(167, 294, "Huygens waves: v(glass) < v(air)", {
        size: 10.5,
        weight: "600",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(167, 314, "Foucault (1850) confirmed waves", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right panel: Young's double-slit fringes
    parts.push(
      `<rect x="330" y="48" width="286" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(473, 72, "Young's Double-Slit Fringes (1801)", {
        size: 11.5,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    // Double slit barrier
    parts.push(`<rect x="378" y="96" width="8" height="44" fill="#334155"/>`);
    parts.push(`<rect x="378" y="156" width="8" height="40" fill="#334155"/>`);
    parts.push(`<rect x="378" y="212" width="8" height="44" fill="#334155"/>`);
    parts.push(
      svgText(360, 152, "S₁", {
        size: 10.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(360, 208, "S₂", {
        size: 10.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Circular overlapping wavefronts
    for (const r of [24, 48, 72, 96, 120]) {
      parts.push(
        `<path d="M ${386} ${148 - r} A ${r} ${r} 0 0 1 ${386} ${148 + r}" fill="none" stroke="#3b82f6" stroke-width="1.1" stroke-opacity="0.65"/>`,
      );
      parts.push(
        `<path d="M ${386} ${204 - r} A ${r} ${r} 0 0 1 ${386} ${204 + r}" fill="none" stroke="#0f766e" stroke-width="1.1" stroke-opacity="0.65"/>`,
      );
    }
    // Screen with bright/dark fringes
    parts.push(`<rect x="562" y="94" width="12" height="164" fill="#1e293b"/>`);
    for (const fy of [112, 144, 176, 208, 240]) {
      parts.push(
        `<rect x="562" y="${fy - 7}" width="12" height="14" fill="#facc15"/>`,
      );
    }
    parts.push(
      svgText(568, 276, "Fringes", {
        size: 10,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(473, 298, "Superposition & path difference produce", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );
    parts.push(
      svgText(473, 314, "bright & dark fringes impossible for corpuscles", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "nuclear_diagram",
      svgMarkup: wrapSvg({
        title: "Comparison of Newton corpuscular refraction and Young double-slit wave interference",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // UV Catastrophe vs Planck quantised black-body curve
  parts.push(
    svgText(320, 26, "The Ultraviolet Catastrophe vs Planck's Quantised Curve (E = hf)", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const x0 = 78;
  const y0 = 48;
  const w = 514;
  const h = 248;
  const lamMaxNm = 2000;
  const mapX = (nm: number) => x0 + (nm / lamMaxNm) * w;

  const planckVal = (nm: number) => {
    const lamM = nm * 1e-9;
    const x =
      (ALEVEL_OG_PLANCK_JS * ALEVEL_OG_SPEED_OF_LIGHT_MS) /
      (lamM * 1.38e-23 * tempK);
    if (x > 60) return 0;
    return (1 / lamM ** 5) / (Math.exp(x) - 1);
  };
  const rjVal = (nm: number) => {
    const lamM = nm * 1e-9;
    const x =
      (ALEVEL_OG_PLANCK_JS * ALEVEL_OG_SPEED_OF_LIGHT_MS) /
      (lamM * 1.38e-23 * tempK);
    return (1 / lamM ** 5) / x;
  };

  let peakP = 1e-30;
  for (let nm = 100; nm <= lamMaxNm; nm += 10) {
    peakP = Math.max(peakP, planckVal(nm));
  }
  const yTopVal = peakP * 1.65;
  const mapY = (v: number) => y0 + h - (Math.min(v, yTopVal) / yTopVal) * h;

  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
  );
  // UV & Visible shading
  parts.push(
    `<rect x="${x0}" y="${y0}" width="${c(mapX(400) - x0)}" height="${h}" fill="#ede9fe" fill-opacity="0.65"/>`,
  );
  parts.push(
    `<rect x="${c(mapX(400))}" y="${y0}" width="${c(mapX(700) - mapX(400))}" height="${h}" fill="#fef08a" fill-opacity="0.32"/>`,
  );
  parts.push(
    svgText((x0 + mapX(400)) / 2, y0 + 18, "UV", {
      size: 11,
      weight: "700",
      fill: "#5b21b6",
      publicLabels,
    }),
  );
  parts.push(
    svgText((mapX(400) + mapX(700)) / 2, y0 + 18, "Visible", {
      size: 10.5,
      weight: "600",
      fill: "#854d0e",
      publicLabels,
    }),
  );
  parts.push(
    svgText((mapX(700) + x0 + w) / 2, y0 + 18, "Infrared", {
      size: 10.5,
      fill: "#64748b",
      publicLabels,
    }),
  );

  for (let nm = 0; nm <= lamMaxNm; nm += 400) {
    const px = mapX(nm);
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(nm);
    parts.push(
      svgText(px, y0 + h + 18, String(nm), {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Classical Rayleigh-Jeans curve (diverging to top in UV)
  const rjPts: Array<[number, number]> = [];
  for (let nm = 200; nm <= lamMaxNm; nm += 15) {
    const val = rjVal(nm);
    if (val <= yTopVal * 1.02) {
      rjPts.push([mapX(nm), mapY(val)]);
    }
  }
  parts.push(
    `<path d="${buildPolylinePath(rjPts)}" fill="none" stroke="#dc2626" stroke-width="2.4" stroke-dasharray="7 4"/>`,
  );

  // Planck / experimental curve
  const pPts: Array<[number, number]> = [];
  for (let nm = 40; nm <= lamMaxNm; nm += 12) {
    pPts.push([mapX(nm), mapY(planckVal(nm))]);
  }
  parts.push(
    `<path d="${buildPolylinePath(pPts)}" fill="none" stroke="#1d4ed8" stroke-width="2.8"/>`,
  );

  parts.push(
    svgText(578, 86, "Classical Rayleigh–Jeans (diverges → ∞)", {
      anchor: "end",
      size: 11,
      weight: "700",
      fill: "#dc2626",
      publicLabels,
    }),
  );
  const pLabel = !hidden.has("blackBodyTempK")
    ? `Planck quantised & observed (T = ${fmtVal(tempK, 3)} K)`
    : "Planck quantised & observed (E = hf)";
  if (!hidden.has("blackBodyTempK")) publicNumbers.push(tempK);
  parts.push(
    svgText(578, 108, pLabel, {
      anchor: "end",
      size: 11,
      weight: "700",
      fill: "#1d4ed8",
      publicLabels,
    }),
  );

  parts.push(
    svgText(x0 + w / 2, 344, "Wavelength λ / nm", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(24, y0 + h / 2, "Spectral intensity", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  return {
    visualFamily: "nuclear_diagram",
    svgMarkup: wrapSvg({
      title: "Classical Rayleigh-Jeans ultraviolet catastrophe versus Planck quantised black-body curve",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  11. al-og-tp-discharge-rel-mass (Option 3.12.1.1 & 3.12.3.5 — Fields)     */
/* ========================================================================== */

function validateDischargeRelMass(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-tp-discharge-rel-mass", issues);
  if (
    spec.mode !== "gas-discharge-tube" &&
    spec.mode !== "relativistic-mass-curve"
  ) {
    issues.push(
      'mode must be "gas-discharge-tube" or "relativistic-mass-curve"',
    );
  }
  if (!inRange(spec.tubeVoltageKv, 1.5, 12.0)) {
    issues.push("tubeVoltageKv must be in [1.5, 12.0] kV");
  }
  if (!inRange(spec.speedFractionC, 0.35, 0.96)) {
    issues.push("speedFractionC must be in [0.35, 0.96]");
  }
  if (spec.particleType !== "electron" && spec.particleType !== "proton") {
    issues.push('particleType must be "electron" or "proton"');
  }
  return { valid: issues.length === 0, issues };
}

function solveDischargeRelMass(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const kv = spec.tubeVoltageKv as number;
  const beta = spec.speedFractionC as number;
  const particle = spec.particleType as "electron" | "proton";

  const restMassKg =
    particle === "electron"
      ? ALEVEL_OG_ELECTRON_MASS_KG
      : ALEVEL_OG_PROTON_MASS_KG;
  const restEnergyMev =
    particle === "electron"
      ? ALEVEL_OG_ELECTRON_REST_MEV
      : ALEVEL_OG_PROTON_REST_MEV;

  const lorentzFactor = 1 / Math.sqrt(1 - beta * beta);
  const relativisticMassKg = lorentzFactor * restMassKg;
  const totalEnergyMev = lorentzFactor * restEnergyMev;
  const kineticEnergyMev = (lorentzFactor - 1) * restEnergyMev;
  const kineticEnergyJ =
    kineticEnergyMev * 1e6 * ALEVEL_OG_ELEMENTARY_CHARGE_C;
  const dischargeElectronSpeedMs = Math.sqrt(
    (2 * ALEVEL_OG_ELEMENTARY_CHARGE_C * (kv * 1e3)) /
      ALEVEL_OG_ELECTRON_MASS_KG,
  );
  const dischargeElectronEnergyJ = ALEVEL_OG_ELEMENTARY_CHARGE_C * (kv * 1e3);

  const quantities: VerifiedQuantityMap = {
    tubeVoltageKv: kv,
    speedFractionC: beta,
    restMassKg,
    restEnergyMev,
    lorentzFactor,
    relativisticMassKg,
    totalEnergyMev,
    kineticEnergyMev,
    kineticEnergyJ,
    dischargeElectronSpeedMs,
    dischargeElectronEnergyJ,
    dischargeCathodeMechanism:
      "positive gas ions accelerate into the cold cathode knocking out electrons as cathode rays",
    dischargeGlowCause:
      "electrons collide with and excite gas atoms which emit visible photons on de-excitation",
    lowPressureReason:
      "low gas pressure gives electrons a long enough mean free path to gain ionising energy",
    relativisticMassLimit:
      "relativistic mass approaches infinity as speed approaches c requiring infinite energy",
  };
  return {
    solverId: "sixthphysics/al-og-tp-discharge-rel-mass/1.0.0",
    quantities,
    publicNumbers: [kv, beta],
  };
}

function renderDischargeRelMassSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "gas-discharge-tube" | "relativistic-mass-curve";
  const kv = spec.tubeVoltageKv as number;
  const beta = spec.speedFractionC as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrBlue = safeMarkerId("tp-b", options);
  const arrRed = safeMarkerId("tp-r", options);
  const defs =
    arrowMarkerDef(arrBlue, "#1d4ed8") + arrowMarkerDef(arrRed, "#dc2626");
  const parts: string[] = [];

  if (mode === "gas-discharge-tube") {
    parts.push(
      svgText(320, 26, "Low-Pressure Gas-Discharge Cathode-Ray Tube (Cold Cathode)", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Glass tube outline
    parts.push(
      `<rect x="64" y="88" width="512" height="142" rx="68" fill="#f8fafc" stroke="#475569" stroke-width="2.4"/>`,
    );
    // Glowing positive column
    parts.push(
      `<rect x="236" y="102" width="234" height="114" rx="22" fill="#f5d0fe" fill-opacity="0.55" stroke="#a21caf" stroke-width="1.2" stroke-dasharray="4 3"/>`,
    );
    parts.push(
      svgText(353, 118, "Glowing positive column (excitation/de-excitation)", {
        size: 10,
        weight: "600",
        fill: "#86198f",
        publicLabels,
      }),
    );

    // Cold cathode (-) on left
    parts.push(
      `<rect x="122" y="122" width="12" height="74" rx="2" fill="#1e293b"/>`,
    );
    parts.push(
      svgText(128, 76, "Cold Cathode (−)", {
        size: 11,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    // Perforated anode (+) on right
    parts.push(
      `<rect x="498" y="114" width="12" height="32" rx="2" fill="#b91c1c"/>`,
    );
    parts.push(
      `<rect x="498" y="172" width="12" height="32" rx="2" fill="#b91c1c"/>`,
    );
    parts.push(
      svgText(504, 76, "Anode (+)", {
        size: 11,
        weight: "700",
        fill: "#991b1b",
        publicLabels,
      }),
    );

    // Positive ions bombarding cathode (moving left)
    for (const iy of [140, 178]) {
      parts.push(
        `<circle cx="204" cy="${iy}" r="8" fill="#fecaca" stroke="#dc2626" stroke-width="1.5"/>`,
      );
      parts.push(
        svgText(204, iy + 3.5, "+", {
          size: 10,
          weight: "700",
          fill: "#991b1b",
          publicLabels,
        }),
      );
      parts.push(
        `<line x1="194" y1="${iy}" x2="142" y2="${iy}" stroke="#dc2626" stroke-width="2" marker-end="url(#${arrRed})"/>`,
      );
    }
    parts.push(
      svgText(176, 204, "Positive ions", {
        size: 9.8,
        weight: "600",
        fill: "#991b1b",
        publicLabels,
      }),
    );

    // Cathode ray electrons moving right
    parts.push(
      `<line x1="138" y1="159" x2="544" y2="159" stroke="#1d4ed8" stroke-width="2.6" marker-end="url(#${arrBlue})"/>`,
    );
    parts.push(
      svgText(352, 150, "Cathode rays (electrons e⁻ →)", {
        size: 11,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );

    // Vacuum pump port & High-voltage DC supply
    parts.push(
      `<rect x="298" y="230" width="44" height="30" fill="#e2e8f0" stroke="#475569" stroke-width="1.5"/>`,
    );
    parts.push(
      svgText(320, 278, "To vacuum pump (low-pressure gas)", {
        size: 10.5,
        fill: "#475569",
        publicLabels,
      }),
    );
    // High voltage leads
    parts.push(
      `<path d="M 128 196 L 128 312 L 248 312" fill="none" stroke="#334155" stroke-width="1.8"/>`,
    );
    parts.push(
      `<path d="M 504 204 L 504 312 L 392 312" fill="none" stroke="#334155" stroke-width="1.8"/>`,
    );
    parts.push(
      `<rect x="248" y="296" width="144" height="32" rx="6" fill="#fef3c7" stroke="#b45309" stroke-width="1.8"/>`,
    );
    const hvText = !hidden.has("tubeVoltageKv")
      ? `High-Voltage DC (${fmtVal(kv, 3)} kV)`
      : "High-Voltage DC Supply";
    if (!hidden.has("tubeVoltageKv")) publicNumbers.push(kv);
    parts.push(
      svgText(320, 316, hvText, {
        size: 10.5,
        weight: "700",
        fill: "#92400e",
        publicLabels,
      }),
    );

    return {
      visualFamily: "field_map",
      svgMarkup: wrapSvg({
        title: "Low-pressure gas discharge cathode-ray tube showing positive ion bombardment of cold cathode",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Relativistic mass m / m0 vs speed v / c curve
  parts.push(
    svgText(320, 26, "Relativistic Mass Ratio m / m₀ vs Speed v / c", {
      size: 14,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const x0 = 80;
  const y0 = 48;
  const w = 508;
  const h = 248;
  const yMaxRatio = 5.0;
  const mapX = (b: number) => x0 + b * w;
  const mapY = (r: number) => y0 + h - (r / yMaxRatio) * h;

  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
  );

  for (let b = 0; b <= 1.001; b += 0.2) {
    const px = mapX(b);
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(Math.round(b * 10) / 10);
    parts.push(
      svgText(px, y0 + h + 18, fmtTick(Math.round(b * 10) / 10), {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  for (let r = 0; r <= 5; r += 1) {
    const py = mapY(r);
    parts.push(
      `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(r);
    parts.push(
      svgText(x0 - 8, py + 4, String(r), {
        anchor: "end",
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Classical Newtonian constant mass line m/m0 = 1
  parts.push(
    `<line x1="${x0}" y1="${c(mapY(1))}" x2="${x0 + w}" y2="${c(mapY(1))}" stroke="#64748b" stroke-width="1.8" stroke-dasharray="6 4"/>`,
  );
  parts.push(
    svgText(x0 + 180, mapY(1) + 18, "Classical Newtonian mass (m = m₀)", {
      size: 10.5,
      fill: "#475569",
      publicLabels,
    }),
  );

  // Asymptote at v = c
  parts.push(
    `<line x1="${x0 + w}" y1="${y0}" x2="${x0 + w}" y2="${y0 + h}" stroke="#dc2626" stroke-width="2" stroke-dasharray="5 3"/>`,
  );
  parts.push(
    svgText(x0 + w - 10, y0 + 20, "Asymptote v = c", {
      anchor: "end",
      size: 10.5,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );

  // Relativistic mass curve m/m0 = 1 / sqrt(1 - beta^2)
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 120; i += 1) {
    const b = (i / 120) * 0.979;
    const g = 1 / Math.sqrt(1 - b * b);
    if (g <= yMaxRatio) {
      pts.push([mapX(b), mapY(g)]);
    }
  }
  parts.push(
    `<path d="${buildPolylinePath(pts)}" fill="none" stroke="#1d4ed8" stroke-width="2.8"/>`,
  );

  // Plot operating speed point if neither speed nor gamma is hidden
  const gPoint = 1 / Math.sqrt(1 - beta * beta);
  if (gPoint <= yMaxRatio - 0.1) {
    const px = mapX(beta);
    const py = mapY(gPoint);
    parts.push(
      `<circle cx="${c(px)}" cy="${c(py)}" r="5" fill="#dc2626" stroke="#ffffff" stroke-width="1.5"/>`,
    );
    if (!hidden.has("speedFractionC")) {
      publicNumbers.push(beta);
      parts.push(
        `<line x1="${c(px)}" y1="${c(py)}" x2="${c(px)}" y2="${y0 + h}" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="3 3"/>`,
      );
      parts.push(
        svgText(px - 10, py - 10, `v = ${fmtVal(beta, 3)} c`, {
          anchor: "end",
          size: 11,
          weight: "700",
          fill: "#b91c1c",
          publicLabels,
        }),
      );
    }
  }

  parts.push(
    svgText(x0 + w / 2, 344, "Speed as fraction of c (v / c)", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(24, y0 + h / 2, "Relativistic mass ratio m / m₀", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  return {
    visualFamily: "field_map",
    svgMarkup: wrapSvg({
      title: "Graph of relativistic mass ratio versus speed fraction of c with vertical asymptote",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  12. al-og-elec-hall-mosfet-curves (Option 3.13.1.1–3.13.1.4 — Circuits)   */
/* ========================================================================== */

function validateHallMosfet(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-elec-hall-mosfet-curves", issues);
  if (
    spec.mode !== "hall-tachometer" &&
    spec.mode !== "hall-attitude" &&
    spec.mode !== "mosfet-curves" &&
    spec.mode !== "photodiode-curves"
  ) {
    issues.push(
      'mode must be "hall-tachometer", "hall-attitude", "mosfet-curves", or "photodiode-curves"',
    );
  }
  if (
    !Number.isInteger(spec.magnetsOnShaft) ||
    !inRange(spec.magnetsOnShaft, 1, 12)
  ) {
    issues.push("magnetsOnShaft must be an integer in [1, 12]");
  }
  if (!inRange(spec.pulseFreqHz, 10, 500)) {
    issues.push("pulseFreqHz must be in [10, 500] Hz");
  }
  if (!inRange(spec.hallSensitivityMvPerMt, 2, 25)) {
    issues.push("hallSensitivityMvPerMt must be in [2, 25] mV mT^-1");
  }
  if (!inRange(spec.fieldStrengthMt, 10, 90)) {
    issues.push("fieldStrengthMt must be in [10, 90] mT");
  }
  if (!inRange(spec.tiltAngleDeg, 0, 82)) {
    issues.push("tiltAngleDeg must be in [0, 82] deg");
  }
  if (!inRange(spec.vThV, 1.5, 3.5)) {
    issues.push("vThV must be in [1.5, 3.5] V");
  }
  if (!inRange(spec.vGsV, 3.5, 9.0)) {
    issues.push("vGsV must be in [3.5, 9.0] V");
  }
  if (isNum(spec.vGsV) && isNum(spec.vThV) && spec.vGsV <= spec.vThV + 0.4) {
    issues.push("vGsV must exceed vThV by at least 0.4 V");
  }
  if (!inRange(spec.drainCurrentMa, 20, 300)) {
    issues.push("drainCurrentMa must be in [20, 300] mA");
  }
  if (!inRange(spec.vSupplyV, 9, 20)) {
    issues.push("vSupplyV must be in [9, 20] V");
  }
  if (!inRange(spec.loadResistanceOhm, 15, 200)) {
    issues.push("loadResistanceOhm must be in [15, 200] ohm");
  }
  if (
    isNum(spec.vSupplyV) &&
    isNum(spec.drainCurrentMa) &&
    isNum(spec.loadResistanceOhm)
  ) {
    const vds =
      spec.vSupplyV - (spec.drainCurrentMa * 1e-3) * spec.loadResistanceOhm;
    if (vds < 0.4) {
      issues.push("vSupplyV - drainCurrentMa * loadResistanceOhm must be >= 0.4 V");
    }
  }
  if (!inRange(spec.photodiodeRespAMw, 0.35, 0.7)) {
    issues.push("photodiodeRespAMw must be in [0.35, 0.70] A W^-1");
  }
  if (!inRange(spec.incidentOpticalPowerMw, 0.2, 5.0)) {
    issues.push("incidentOpticalPowerMw must be in [0.2, 5.0] mW");
  }
  return { valid: issues.length === 0, issues };
}

function solveHallMosfet(spec: Record<string, unknown>): DomainSolveOutput {
  const magnets = spec.magnetsOnShaft as number;
  const fPulse = spec.pulseFreqHz as number;
  const sens = spec.hallSensitivityMvPerMt as number;
  const bMt = spec.fieldStrengthMt as number;
  const tiltDeg = spec.tiltAngleDeg as number;
  const vTh = spec.vThV as number;
  const vGs = spec.vGsV as number;
  const iDMa = spec.drainCurrentMa as number;
  const vDD = spec.vSupplyV as number;
  const rLoad = spec.loadResistanceOhm as number;
  const resp = spec.photodiodeRespAMw as number;
  const pOptMw = spec.incidentOpticalPowerMw as number;

  const shaftFrequencyHz = fPulse / magnets;
  const shaftRpm = shaftFrequencyHz * 60;
  const hallOutputMv = sens * bMt * Math.cos((tiltDeg * Math.PI) / 180);
  const mosfetOverdriveV = vGs - vTh;
  const mosfetVdsV = vDD - (iDMa * 1e-3) * rLoad;
  const mosfetPowerMw = mosfetVdsV * iDMa;
  const photocurrentUa = resp * pOptMw * 1e3;

  const quantities: VerifiedQuantityMap = {
    magnetsOnShaft: magnets,
    pulseFreqHz: fPulse,
    hallSensitivityMvPerMt: sens,
    fieldStrengthMt: bMt,
    tiltAngleDeg: tiltDeg,
    vThV: vTh,
    vGsV: vGs,
    drainCurrentMa: iDMa,
    vSupplyV: vDD,
    loadResistanceOhm: rLoad,
    photodiodeRespAMw: resp,
    incidentOpticalPowerMw: pOptMw,
    shaftFrequencyHz,
    shaftRpm,
    hallOutputMv,
    mosfetOverdriveV,
    mosfetVdsV,
    mosfetPowerMw,
    photocurrentUa,
    hallTachometerPrinciple:
      "Hall sensor detects passing shaft magnets producing pulses for non-contact speed measurement",
    hallAttitudePrinciple:
      "Hall sensor measures magnetic field alignment to monitor vehicle or spacecraft attitude",
    mosfetStructurePrinciple:
      "insulated oxide gate over p-substrate gives very high input resistance and conduction above Vth",
    photodiodeScintillatorPrinciple:
      "reverse-biased photodiode current is proportional to light intensity and pairs with a scintillator for particle detection",
  };
  return {
    solverId: "sixthphysics/al-og-elec-hall-mosfet/1.0.0",
    quantities,
    publicNumbers: [
      magnets,
      fPulse,
      sens,
      bMt,
      tiltDeg,
      vTh,
      vGs,
      iDMa,
      vDD,
      rLoad,
      resp,
      pOptMw,
    ],
  };
}

function renderHallMosfetSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as
    | "hall-tachometer"
    | "hall-attitude"
    | "mosfet-curves"
    | "photodiode-curves";
  const magnets = spec.magnetsOnShaft as number;
  const fPulse = spec.pulseFreqHz as number;
  const tiltDeg = spec.tiltAngleDeg as number;
  const vTh = spec.vThV as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("hm-arr", options);
  const defs = arrowMarkerDef(arrId, "#0f766e");
  const parts: string[] = [];

  if (mode === "hall-tachometer") {
    parts.push(
      svgText(320, 26, "Hall Effect Sensor Non-Contact Rotational Tachometer", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Rotating shaft disc with N magnets
    const cx = 166;
    const cy = 186;
    const r = 74;
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e2e8f0" stroke="#334155" stroke-width="2.2"/>`,
    );
    parts.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="#64748b"/>`);
    const drawMags = Math.min(magnets, 8);
    for (let i = 0; i < drawMags; i += 1) {
      const ang = (i * 2 * Math.PI) / drawMags;
      const mx = cx + Math.cos(ang) * (r - 12);
      const my = cy + Math.sin(ang) * (r - 12);
      parts.push(
        `<circle cx="${c(mx)}" cy="${c(my)}" r="9" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.5"/>`,
      );
      parts.push(
        svgText(mx, my + 3.5, "N", {
          size: 9,
          weight: "700",
          fill: "#ffffff",
          publicLabels,
        }),
      );
    }
    if (!hidden.has("magnetsOnShaft")) {
      publicNumbers.push(magnets);
      parts.push(
        svgText(cx, 286, `Rotating disc (${magnets} magnets)`, {
          size: 11,
          weight: "600",
          fill: "#1e293b",
          publicLabels,
        }),
      );
    }

    // Stationary Hall probe near rim
    parts.push(
      `<rect x="262" y="168" width="66" height="36" rx="6" fill="#ccfbf1" stroke="#0f766e" stroke-width="2"/>`,
    );
    parts.push(
      svgText(295, 184, "Hall", {
        size: 10.5,
        weight: "700",
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(295, 198, "sensor", {
        size: 10,
        fill: "#115e59",
        publicLabels,
      }),
    );
    parts.push(
      svgText(295, 156, "Air gap", {
        size: 9.5,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Output pulse train to digital counter
    parts.push(
      `<line x1="328" y1="186" x2="386" y2="186" stroke="#0f766e" stroke-width="2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<rect x="392" y="102" width="214" height="168" rx="10" fill="#f8fafc" stroke="#475569" stroke-width="1.8"/>`,
    );
    parts.push(
      svgText(499, 126, "Pulse Output to Counter", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      `<polyline points="412,216 432,216 432,162 458,162 458,216 488,216 488,162 514,162 514,216 544,216 544,162 570,162 570,216 588,216" fill="none" stroke="#1d4ed8" stroke-width="2.4"/>`,
    );
    if (!hidden.has("pulseFreqHz")) {
      publicNumbers.push(fPulse);
      parts.push(
        svgText(499, 250, `Pulse rate f = ${fmtVal(fPulse, 3)} Hz`, {
          size: 11,
          weight: "600",
          fill: "#1d4ed8",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(
        320,
        328,
        "Zero mechanical contact eliminates friction and brush wear on rotating shafts",
        { size: 11, fill: "#475569", publicLabels },
      ),
    );

    return {
      visualFamily: "circuit_diagram",
      svgMarkup: wrapSvg({
        title: "Hall effect sensor non-contact rotational tachometer producing digital pulse train",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "hall-attitude") {
    parts.push(
      svgText(320, 26, "Hall Effect Sensor for Magnetic Attitude Monitoring", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Uniform Earth/ambient magnetic field lines left to right
    for (const fy of [96, 146, 196, 246]) {
      parts.push(
        `<line x1="48" y1="${fy}" x2="340" y2="${fy}" stroke="#3b82f6" stroke-width="1.6" stroke-dasharray="6 4" marker-end="url(#${arrId})"/>`,
      );
    }
    parts.push(
      svgText(86, 82, "Ambient magnetic field B", {
        anchor: "start",
        size: 11,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );

    // Tilted sensor chip at angle theta
    const rad = (tiltDeg * Math.PI) / 180;
    const cx = 196;
    const cy = 172;
    const nx = Math.cos(rad);
    const ny = -Math.sin(rad);
    parts.push(
      `<g transform="translate(${cx} ${cy}) rotate(${c(-tiltDeg)})"><rect x="-12" y="-44" width="24" height="88" rx="4" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.4"/></g>`,
    );
    parts.push(
      `<line x1="${cx}" y1="${cy}" x2="${c(cx + nx * 72)}" y2="${c(cy + ny * 72)}" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      svgText(cx + nx * 82, cy + ny * 82, "Sensor normal", {
        anchor: "start",
        size: 10.5,
        weight: "600",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    if (!hidden.has("tiltAngleDeg")) {
      publicNumbers.push(tiltDeg);
      parts.push(
        svgText(cx + 38, cy + 44, `θ = ${fmtVal(tiltDeg, 3)}°`, {
          size: 11,
          weight: "700",
          fill: "#0f766e",
          publicLabels,
        }),
      );
    }

    // Right panel: cosine output response vs orientation angle
    parts.push(
      `<rect x="372" y="64" width="240" height="226" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(492, 88, "Output Voltage vs Orientation", {
        size: 11.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const gx = 406;
    const gy = 112;
    const gw = 186;
    const gh = 132;
    parts.push(
      `<line x1="${gx}" y1="${gy + gh}" x2="${gx + gw}" y2="${gy + gh}" stroke="#475569" stroke-width="1.5"/>`,
    );
    parts.push(
      `<line x1="${gx}" y1="${gy}" x2="${gx}" y2="${gy + gh}" stroke="#475569" stroke-width="1.5"/>`,
    );
    const cPts: Array<[number, number]> = [];
    for (let i = 0; i <= 45; i += 1) {
      const deg = i * 2;
      cPts.push([
        gx + (deg / 90) * gw,
        gy + gh - Math.cos((deg * Math.PI) / 180) * (gh - 16),
      ]);
    }
    parts.push(
      `<path d="${buildPolylinePath(cPts)}" fill="none" stroke="#0f766e" stroke-width="2.6"/>`,
    );
    parts.push(
      svgText(gx, gy + gh + 16, "0°", {
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(gx + gw / 2, gy + gh + 16, "45°", {
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(gx + gw, gy + gh + 16, "90°", {
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(492, 276, "V ∝ B cos θ (max at 0°, zero at 90°)", {
        size: 10.5,
        fill: "#334155",
        publicLabels,
      }),
    );

    return {
      visualFamily: "circuit_diagram",
      svgMarkup: wrapSvg({
        title: "Hall effect sensor attitude monitor showing magnetic field alignment angle and voltage output",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "photodiode-curves") {
    parts.push(
      svgText(320, 26, "Photodiode Reverse-Bias I–V & Spectral Response Curves", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    // Left panel: Reverse-bias photoconductive I-V curves (3rd quadrant)
    parts.push(
      `<rect x="24" y="48" width="286" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(167, 72, "Photoconductive Reverse-Bias I–V", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Axes with origin top-right
    parts.push(
      `<line x1="48" y1="106" x2="290" y2="106" stroke="#475569" stroke-width="1.6"/>`,
    );
    parts.push(
      `<line x1="274" y1="88" x2="274" y2="286" stroke="#475569" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(162, 98, "Reverse bias V (V)", {
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(286, 264, "I", {
        size: 11,
        weight: "700",
        fill: "#334155",
        publicLabels,
      }),
    );
    const levels: ReadonlyArray<[number, string, string]> = [
      [118, "#64748b", "Dark (0 mW)"],
      [164, "#0284c7", "1 mW"],
      [210, "#0f766e", "2 mW"],
      [256, "#dc2626", "3 mW"],
    ];
    for (const [ly, col, lbl] of levels) {
      parts.push(
        `<path d="M 56 ${ly} L 248 ${ly} Q 268 ${ly}, 274 106" fill="none" stroke="${col}" stroke-width="2.2"/>`,
      );
      parts.push(
        svgText(64, ly - 5, lbl, {
          anchor: "start",
          size: 9.8,
          weight: "600",
          fill: col,
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(167, 308, "Linear reverse photocurrent ∝ optical power", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    // Right panel: Spectral response curve + scintillator note
    parts.push(
      `<rect x="330" y="48" width="286" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(473, 72, "Silicon Photodiode Spectral Response", {
        size: 11.5,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    const gx = 368;
    const gy = 94;
    const gw = 224;
    const gh = 148;
    parts.push(
      `<line x1="${gx}" y1="${gy + gh}" x2="${gx + gw}" y2="${gy + gh}" stroke="#475569" stroke-width="1.5"/>`,
    );
    parts.push(
      `<line x1="${gx}" y1="${gy}" x2="${gx}" y2="${gy + gh}" stroke="#475569" stroke-width="1.5"/>`,
    );
    const spPts: Array<[number, number]> = [];
    for (let i = 0; i <= 50; i += 1) {
      const lam = 300 + (i / 50) * 900;
      const respVal =
        lam < 1100
          ? Math.max(
              0,
              Math.exp(-(((lam - 850) / 290) ** 2)) *
                (1 - Math.exp(-(lam - 280) / 140)),
            )
          : 0;
      spPts.push([gx + ((lam - 300) / 900) * gw, gy + gh - respVal * (gh - 18)]);
    }
    parts.push(
      `<path d="${buildPolylinePath(spPts)}" fill="none" stroke="#0f766e" stroke-width="2.6"/>`,
    );
    for (const lam of [400, 600, 800, 1000, 1200]) {
      parts.push(
        svgText(gx + ((lam - 300) / 900) * gw, gy + gh + 16, String(lam), {
          size: 9.8,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(gx + gw / 2, gy + gh + 34, "Wavelength λ / nm", {
        size: 10.5,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(473, 308, "Pairs with scintillator to detect atomic particles", {
        size: 10,
        weight: "600",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    return {
      visualFamily: "circuit_diagram",
      svgMarkup: wrapSvg({
        title: "Photodiode reverse-bias photoconductive I-V curves and silicon spectral response curve",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // N-channel enhancement MOSFET structure & ID vs VDS curves
  parts.push(
    svgText(320, 26, "N-Channel Enhancement MOSFET: Structure & I–V Characteristics", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  // Left panel: simplified MOSFET cross-section
  parts.push(
    `<rect x="24" y="48" width="278" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(163, 72, "Simplified N-Channel Structure", {
      size: 11.5,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );
  // p-type substrate
  parts.push(
    `<rect x="52" y="156" width="222" height="118" rx="4" fill="#fee2e2" stroke="#b91c1c" stroke-width="1.8"/>`,
  );
  parts.push(
    svgText(163, 242, "p-type silicon substrate", {
      size: 10.5,
      weight: "600",
      fill: "#991b1b",
      publicLabels,
    }),
  );
  // n+ source & drain wells
  parts.push(
    `<rect x="66" y="156" width="54" height="44" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="1.6"/>`,
  );
  parts.push(
    `<rect x="206" y="156" width="54" height="44" fill="#bfdbfe" stroke="#1d4ed8" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(93, 182, "n⁺ (S)", {
      size: 10,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(233, 182, "n⁺ (D)", {
      size: 10,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );
  // Insulating SiO2 oxide & Gate metal
  parts.push(
    `<rect x="116" y="138" width="94" height="18" fill="#fef08a" stroke="#ca8a04" stroke-width="1.5"/>`,
  );
  parts.push(
    svgText(163, 151, "SiO₂ insulator", {
      size: 9.5,
      weight: "600",
      fill: "#854d0e",
      publicLabels,
    }),
  );
  parts.push(
    `<rect x="128" y="122" width="70" height="16" fill="#475569"/>`,
  );
  // Terminal leads
  parts.push(
    `<line x1="93" y1="156" x2="93" y2="100" stroke="#1e293b" stroke-width="2"/>`,
  );
  parts.push(
    `<line x1="163" y1="122" x2="163" y2="100" stroke="#1e293b" stroke-width="2"/>`,
  );
  parts.push(
    `<line x1="233" y1="156" x2="233" y2="100" stroke="#1e293b" stroke-width="2"/>`,
  );
  parts.push(
    svgText(93, 94, "Source", {
      size: 10,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(163, 94, "Gate", {
      size: 10,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(233, 94, "Drain", {
      size: 10,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(163, 304, "Oxide layer → very high input resistance", {
      size: 10,
      fill: "#475569",
      publicLabels,
    }),
  );

  // Right panel: ID vs VDS family of curves
  parts.push(
    `<rect x="318" y="48" width="298" height="278" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(467, 72, "Drain Characteristics (ID vs VDS)", {
      size: 11.5,
      weight: "700",
      fill: "#0f766e",
      publicLabels,
    }),
  );
  const gx = 362;
  const gy = 94;
  const gw = 226;
  const gh = 176;
  parts.push(
    `<line x1="${gx}" y1="${gy + gh}" x2="${gx + gw}" y2="${gy + gh}" stroke="#475569" stroke-width="1.6"/>`,
  );
  parts.push(
    `<line x1="${gx}" y1="${gy}" x2="${gx}" y2="${gy + gh}" stroke="#475569" stroke-width="1.6"/>`,
  );

  const curveSpecs: ReadonlyArray<[number, string, string]> = [
    [0.24, "#64748b", "VGS = 3 V"],
    [0.54, "#0284c7", "VGS = 5 V"],
    [0.86, "#0f766e", "VGS = 7 V"],
  ];
  for (const [satFrac, col, lbl] of curveSpecs) {
    const cPts: Array<[number, number]> = [];
    for (let i = 0; i <= 40; i += 1) {
      const u = i / 40;
      const yFrac = satFrac * (1 - Math.exp(-u * 6.5));
      cPts.push([gx + u * gw, gy + gh - yFrac * (gh - 12)]);
    }
    parts.push(
      `<path d="${buildPolylinePath(cPts)}" fill="none" stroke="${col}" stroke-width="2.4"/>`,
    );
    parts.push(
      svgText(gx + gw - 4, gy + gh - satFrac * (gh - 12) - 5, lbl, {
        anchor: "end",
        size: 9.8,
        weight: "600",
        fill: col,
        publicLabels,
      }),
    );
  }
  parts.push(
    svgText(gx + gw / 2, gy + gh + 22, "Drain–source voltage VDS / V", {
      size: 10.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(338, gy + gh / 2, "ID / mA", {
      size: 10.5,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 338 ${c(gy + gh / 2)})`,
      publicLabels,
    }),
  );
  if (!hidden.has("vThV")) {
    publicNumbers.push(vTh);
    parts.push(
      svgText(467, 314, `Conduction begins for VGS > Vth = ${fmtVal(vTh, 3)} V`, {
        size: 10.2,
        weight: "600",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
  }

  return {
    visualFamily: "circuit_diagram",
    svgMarkup: wrapSvg({
      title: "N-channel enhancement MOSFET simplified structure and ID versus VDS characteristic curves",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  13. al-og-elec-comms-bode-waveforms (Option 3.13.4.4, 3.13.6.1–3.13.6.4)  */
/* ========================================================================== */

function validateCommsBode(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-elec-comms-bode-waveforms", issues);
  if (
    spec.mode !== "comms-block-diagram" &&
    spec.mode !== "bode-gain-bandwidth" &&
    spec.mode !== "am-fm-waveforms"
  ) {
    issues.push(
      'mode must be "comms-block-diagram", "bode-gain-bandwidth", or "am-fm-waveforms"',
    );
  }
  if (!inRange(spec.carrierFreqKHz, 20, 500)) {
    issues.push("carrierFreqKHz must be in [20, 500] kHz");
  }
  if (!inRange(spec.infoFreqKHz, 0.5, 20)) {
    issues.push("infoFreqKHz must be in [0.5, 20] kHz");
  }
  if (
    isNum(spec.carrierFreqKHz) &&
    isNum(spec.infoFreqKHz) &&
    spec.carrierFreqKHz < spec.infoFreqKHz * 5
  ) {
    issues.push("carrierFreqKHz must be at least 5x infoFreqKHz");
  }
  if (!inRange(spec.fmDeviationKHz, 5, 75)) {
    issues.push("fmDeviationKHz must be in [5, 75] kHz");
  }
  if (!inRange(spec.gbpMHz, 0.8, 12.0)) {
    issues.push("gbpMHz must be in [0.8, 12.0] MHz");
  }
  if (!inRange(spec.closedLoopGain, 5, 400)) {
    issues.push("closedLoopGain must be in [5, 400]");
  }
  if (!inRange(spec.uplinkGHz, 4.0, 30.0)) {
    issues.push("uplinkGHz must be in [4.0, 30.0] GHz");
  }
  if (!inRange(spec.downlinkGHz, 3.0, 22.0)) {
    issues.push("downlinkGHz must be in [3.0, 22.0] GHz");
  }
  return { valid: issues.length === 0, issues };
}

function solveCommsBode(spec: Record<string, unknown>): DomainSolveOutput {
  const fcKHz = spec.carrierFreqKHz as number;
  const fmKHz = spec.infoFreqKHz as number;
  const dfKHz = spec.fmDeviationKHz as number;
  const gbpMHz = spec.gbpMHz as number;
  const acl = spec.closedLoopGain as number;
  const upGHz = spec.uplinkGHz as number;
  const downGHz = spec.downlinkGHz as number;

  const carrierPeriodUs = 1000 / fcKHz;
  const infoPeriodMs = 1 / fmKHz;
  const cyclesPerInfoPeriod = fcKHz / fmKHz;
  const amBandwidthKHz = 2 * fmKHz;
  const fmBandwidthKHz = 2 * (dfKHz + fmKHz);
  const closedLoopBandwidthKHz = (gbpMHz * 1e3) / acl;
  const uplinkDownlinkOffsetGHz = Math.abs(upGHz - downGHz);

  const quantities: VerifiedQuantityMap = {
    carrierFreqKHz: fcKHz,
    infoFreqKHz: fmKHz,
    fmDeviationKHz: dfKHz,
    gbpMHz,
    closedLoopGain: acl,
    uplinkGHz: upGHz,
    downlinkGHz: downGHz,
    carrierPeriodUs,
    infoPeriodMs,
    cyclesPerInfoPeriod,
    amBandwidthKHz,
    fmBandwidthKHz,
    closedLoopBandwidthKHz,
    uplinkDownlinkOffsetGHz,
    commsStageSequence:
      "input transducer encoder modulator transmitter medium receiver decoder output transducer",
    satelliteAntiDesense:
      "different up-link and down-link frequencies prevent the powerful transmitter de-sensing the sensitive receiver",
    bodePlotMeaning:
      "closed-loop gain remains constant up to the cutoff frequency then follows the constant gain-bandwidth product slope",
    amFmWaveformDistinction:
      "AM varies carrier amplitude while FM varies carrier frequency at the information frequency",
    mediaComparisonPrinciple:
      "optic fibre offers highest bandwidth and security while satellite and radio provide wide broadcast coverage",
    commsLorSummary:
      "real-time block diagram transducer modulator medium receiver satellite different up-link down-link frequencies AM FM",
  };
  return {
    solverId: "sixthphysics/al-og-elec-comms-bode/1.0.0",
    quantities,
    publicNumbers: [fcKHz, fmKHz, dfKHz, gbpMHz, acl, upGHz, downGHz],
  };
}

function renderCommsBodeSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as
    | "comms-block-diagram"
    | "bode-gain-bandwidth"
    | "am-fm-waveforms";
  const gbpMHz = spec.gbpMHz as number;
  const acl = spec.closedLoopGain as number;
  const upGHz = spec.uplinkGHz as number;
  const downGHz = spec.downlinkGHz as number;
  const fmKHz = spec.infoFreqKHz as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const arrId = safeMarkerId("cb-arr", options);
  const defs = arrowMarkerDef(arrId, "#0369a1");
  const parts: string[] = [];

  if (mode === "comms-block-diagram") {
    parts.push(
      svgText(320, 26, "Real-Time Communication System Block Diagram & Satellite Link", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    const blocks: ReadonlyArray<[number, string, string, string]> = [
      [18, "Input", "Transducer", "#dbeafe"],
      [106, "Encoder /", "Modulator", "#ccfbf1"],
      [194, "Transmitter", "(Tx)", "#fef3c7"],
      [282, "Transmission", "Medium", "#f1f5f9"],
      [370, "Receiver", "(Rx)", "#fef3c7"],
      [458, "Decoder /", "Demodulator", "#ccfbf1"],
      [546, "Output", "Transducer", "#dbeafe"],
    ];
    for (let i = 0; i < blocks.length; i += 1) {
      const [bx, l1, l2, fill] = blocks[i];
      parts.push(
        `<rect x="${bx}" y="66" width="76" height="62" rx="7" fill="${fill}" stroke="#334155" stroke-width="1.6"/>`,
      );
      parts.push(
        svgText(bx + 38, 92, l1, {
          size: 9.8,
          weight: "700",
          fill: "#0f172a",
          publicLabels,
        }),
      );
      parts.push(
        svgText(bx + 38, 108, l2, {
          size: 9.5,
          fill: "#334155",
          publicLabels,
        }),
      );
      if (i < blocks.length - 1) {
        parts.push(
          `<line x1="${bx + 76}" y1="97" x2="${bx + 86}" y2="97" stroke="#0369a1" stroke-width="2" marker-end="url(#${arrId})"/>`,
        );
      }
    }

    // Satellite up-link / down-link inset panel
    parts.push(
      `<rect x="52" y="160" width="536" height="168" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
    );
    parts.push(
      svgText(320, 182, "Geostationary Satellite Transponder (Separate Up-Link & Down-Link Bands)", {
        size: 11,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );
    // Satellite body
    parts.push(
      `<rect x="292" y="198" width="56" height="28" rx="4" fill="#1e293b"/>`,
    );
    parts.push(
      `<rect x="242" y="204" width="46" height="16" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.2"/>`,
    );
    parts.push(
      `<rect x="352" y="204" width="46" height="16" fill="#3b82f6" stroke="#1d4ed8" stroke-width="1.2"/>`,
    );
    parts.push(
      svgText(320, 216, "Sat", {
        size: 10,
        weight: "700",
        fill: "#ffffff",
        publicLabels,
      }),
    );
    // Ground dishes
    parts.push(
      `<path d="M 104 294 Q 124 274, 144 294" fill="none" stroke="#334155" stroke-width="3"/>`,
    );
    parts.push(
      `<path d="M 496 294 Q 516 274, 536 294" fill="none" stroke="#334155" stroke-width="3"/>`,
    );
    parts.push(
      svgText(124, 312, "Tx Ground Station", {
        size: 10,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(516, 312, "Rx Ground Station", {
        size: 10,
        weight: "600",
        fill: "#334155",
        publicLabels,
      }),
    );
    // Up-link & down-link beams
    parts.push(
      `<line x1="136" y1="280" x2="290" y2="222" stroke="#dc2626" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
    );
    parts.push(
      `<line x1="350" y1="222" x2="504" y2="280" stroke="#0f766e" stroke-width="2.2" marker-end="url(#${arrId})"/>`,
    );
    if (!hidden.has("uplinkGHz")) {
      publicNumbers.push(upGHz);
      parts.push(
        svgText(190, 246, `Up-link: ${fmtVal(upGHz, 3)} GHz`, {
          size: 10.5,
          weight: "700",
          fill: "#b91c1c",
          publicLabels,
        }),
      );
    }
    if (!hidden.has("downlinkGHz")) {
      publicNumbers.push(downGHz);
      parts.push(
        svgText(450, 246, `Down-link: ${fmtVal(downGHz, 3)} GHz`, {
          size: 10.5,
          weight: "700",
          fill: "#0f766e",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(320, 294, "Frequency shift prevents Tx from de-sensing Rx", {
        size: 10,
        fill: "#475569",
        publicLabels,
      }),
    );

    return {
      visualFamily: "wave_diagram",
      svgMarkup: wrapSvg({
        title: "Real-time communication system block diagram and satellite up-link down-link link",
        defs,
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "bode-gain-bandwidth") {
    parts.push(
      svgText(320, 26, "Real Op-Amp Bode Frequency Response (Gain × Bandwidth = Constant)", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    const x0 = 86;
    const y0 = 50;
    const w = 504;
    const h = 242;
    // log10(f): 1 (10 Hz) to 7 (10 MHz); log10(Gain): 0 (1) to 6 (10^6)
    const mapX = (logF: number) => x0 + ((logF - 1) / 6) * w;
    const mapY = (logG: number) => y0 + h - (logG / 6) * h;

    parts.push(
      `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
    );
    for (let lf = 1; lf <= 7; lf += 1) {
      const px = mapX(lf);
      parts.push(
        `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      parts.push(
        svgText(px, y0 + h + 18, `10${toSup(lf)}`, {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    for (let lg = 0; lg <= 6; lg += 1) {
      const py = mapY(lg);
      parts.push(
        `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      parts.push(
        svgText(x0 - 8, py + 4, lg === 0 ? "1" : `10${toSup(lg)}`, {
          anchor: "end",
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    // Open-loop gain curve: flat at 10^5 up to f0 = GBP / 10^5, then slope -1 down to Gain=1 at GBP
    const logGbp = Math.log10(gbpMHz * 1e6);
    const logOpenKnee = logGbp - 5;
    parts.push(
      `<polyline points="${c(mapX(1))},${c(mapY(5))} ${c(mapX(Math.max(1, logOpenKnee)))},${c(mapY(5))} ${c(mapX(Math.min(7, logGbp)))},${c(mapY(0))}" fill="none" stroke="#1d4ed8" stroke-width="2.6" stroke-dasharray="6 4"/>`,
    );

    // Closed-loop plateau at log10(acl)
    const logAcl = Math.log10(acl);
    const logFc = logGbp - logAcl;
    parts.push(
      `<polyline points="${c(mapX(1))},${c(mapY(logAcl))} ${c(mapX(logFc))},${c(mapY(logAcl))} ${c(mapX(Math.min(7, logGbp)))},${c(mapY(0))}" fill="none" stroke="#0f766e" stroke-width="2.8"/>`,
    );
    parts.push(
      `<circle cx="${c(mapX(logFc))}" cy="${c(mapY(logAcl))}" r="4.5" fill="#dc2626"/>`,
    );
    parts.push(
      `<line x1="${c(mapX(logFc))}" y1="${c(mapY(logAcl))}" x2="${c(mapX(logFc))}" y2="${y0 + h}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="3 3"/>`,
    );

    parts.push(
      svgText(mapX(2.6), mapY(5.25), "Open-loop response", {
        size: 10.5,
        weight: "700",
        fill: "#1d4ed8",
        publicLabels,
      }),
    );
    const clText = !hidden.has("closedLoopGain")
      ? `Closed-loop gain = ${fmtVal(acl, 3)}`
      : "Closed-loop plateau";
    if (!hidden.has("closedLoopGain")) publicNumbers.push(acl);
    parts.push(
      svgText(mapX(2.2), mapY(logAcl) - 10, clText, {
        size: 10.5,
        weight: "700",
        fill: "#0f766e",
        publicLabels,
      }),
    );
    parts.push(
      svgText(mapX(logFc) + 8, mapY(logAcl) - 10, "Bandwidth cutoff", {
        anchor: "start",
        size: 10,
        weight: "600",
        fill: "#b91c1c",
        publicLabels,
      }),
    );
    if (!hidden.has("gbpMHz")) {
      publicNumbers.push(gbpMHz);
      parts.push(
        svgText(576, 80, `GBP = ${fmtVal(gbpMHz, 3)} MHz`, {
          anchor: "end",
          size: 11,
          weight: "700",
          fill: "#1e3a8a",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(x0 + w / 2, 344, "Frequency f / Hz (logarithmic scale)", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(24, y0 + h / 2, "Voltage gain (log scale)", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
        publicLabels,
      }),
    );

    return {
      visualFamily: "wave_diagram",
      svgMarkup: wrapSvg({
        title: "Real operational amplifier Bode frequency response curve showing open-loop and closed-loop gain-bandwidth product",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // AM vs FM V-t modulated waveforms
  parts.push(
    svgText(320, 24, "Amplitude-Modulated (AM) vs Frequency-Modulated (FM) Waveforms", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  const gx = 74;
  const gw = 524;
  const infoPeriodMs = 1 / fmKHz;
  const tSpanMs = 2 * infoPeriodMs;

  // Top panel: AM waveform
  const yTop = 44;
  const ph = 114;
  const midTop = yTop + ph / 2;
  parts.push(
    `<rect x="${gx}" y="${yTop}" width="${gw}" height="${ph}" fill="#f8fafc" stroke="#64748b" stroke-width="1.3"/>`,
  );
  parts.push(
    `<line x1="${gx}" y1="${c(midTop)}" x2="${gx + gw}" y2="${c(midTop)}" stroke="#cbd5e1" stroke-width="1"/>`,
  );
  const amPts: Array<[number, number]> = [];
  const envTop: Array<[number, number]> = [];
  const visualCarrierCycles = 24;
  for (let i = 0; i <= 320; i += 1) {
    const u = i / 320;
    const env = 0.55 + 0.4 * Math.sin(2 * Math.PI * 2 * u);
    const val = env * Math.sin(2 * Math.PI * visualCarrierCycles * u);
    amPts.push([gx + u * gw, midTop - val * (ph * 0.43)]);
    envTop.push([gx + u * gw, midTop - env * (ph * 0.43)]);
  }
  parts.push(
    `<path d="${buildPolylinePath(amPts)}" fill="none" stroke="#1d4ed8" stroke-width="1.8"/>`,
  );
  parts.push(
    `<path d="${buildPolylinePath(envTop)}" fill="none" stroke="#dc2626" stroke-width="1.4" stroke-dasharray="5 3"/>`,
  );
  parts.push(
    svgText(gx + 10, yTop + 16, "AM: carrier amplitude follows information envelope", {
      anchor: "start",
      size: 10.5,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );

  // Bottom panel: FM waveform
  const yBot = 178;
  const midBot = yBot + ph / 2;
  parts.push(
    `<rect x="${gx}" y="${yBot}" width="${gw}" height="${ph}" fill="#f8fafc" stroke="#64748b" stroke-width="1.3"/>`,
  );
  parts.push(
    `<line x1="${gx}" y1="${c(midBot)}" x2="${gx + gw}" y2="${c(midBot)}" stroke="#cbd5e1" stroke-width="1"/>`,
  );
  const fmPts: Array<[number, number]> = [];
  for (let i = 0; i <= 320; i += 1) {
    const u = i / 320;
    const phase =
      2 * Math.PI * 18 * u - 3.6 * Math.cos(2 * Math.PI * 2 * u);
    const val = Math.sin(phase);
    fmPts.push([gx + u * gw, midBot - val * (ph * 0.38)]);
  }
  parts.push(
    `<path d="${buildPolylinePath(fmPts)}" fill="none" stroke="#0f766e" stroke-width="1.9"/>`,
  );
  parts.push(
    svgText(gx + 10, yBot + 16, "FM: constant amplitude; carrier frequency varies with signal", {
      anchor: "start",
      size: 10.5,
      weight: "700",
      fill: "#0f766e",
      publicLabels,
    }),
  );

  // Time ticks below bottom panel
  for (let k = 0; k <= 4; k += 1) {
    const frac = k / 4;
    const px = gx + frac * gw;
    parts.push(
      `<line x1="${c(px)}" y1="${yTop}" x2="${c(px)}" y2="${yBot + ph}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 3"/>`,
    );
    if (!hidden.has("infoPeriodMs") && !hidden.has("infoFreqKHz")) {
      const tVal = frac * tSpanMs;
      publicNumbers.push(Number(tVal.toPrecision(3)));
      parts.push(
        svgText(px, yBot + ph + 17, fmtVal(tVal, 3), {
          size: 10,
          fill: "#334155",
          publicLabels,
        }),
      );
    } else {
      parts.push(
        svgText(px, yBot + ph + 17, `${k === 0 ? "0" : `${k}T/2`}`, {
          size: 10,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
  }
  parts.push(
    svgText(gx + gw / 2, 342, "Time t / ms (two full information cycles shown)", {
      size: 11.5,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(24, 172, "Signal V", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      rotate: "rotate(-90 24 172)",
      publicLabels,
    }),
  );

  return {
    visualFamily: "wave_diagram",
    svgMarkup: wrapSvg({
      title: "Amplitude-modulated AM and frequency-modulated FM signal voltage versus time waveforms",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  14. al-og-eng-nonuniform-angular-graphs (Option 3.11.1.3 — Mechanics)     */
/* ========================================================================== */

function validateNonuniformAngular(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  checkKind(spec, "al-og-eng-nonuniform-angular-graphs", issues);
  if (
    spec.mode !== "omega-t-nonuniform" &&
    spec.mode !== "alpha-t-torque-impulse"
  ) {
    issues.push(
      'mode must be "omega-t-nonuniform" or "alpha-t-torque-impulse"',
    );
  }
  if (!inRange(spec.omega0RadS, 0, 40)) {
    issues.push("omega0RadS must be in [0, 40] rad s^-1");
  }
  if (!inRange(spec.omegaPeakRadS, 15, 120)) {
    issues.push("omegaPeakRadS must be in [15, 120] rad s^-1");
  }
  if (
    isNum(spec.omega0RadS) &&
    isNum(spec.omegaPeakRadS) &&
    spec.omegaPeakRadS <= spec.omega0RadS + 8
  ) {
    issues.push("omegaPeakRadS must exceed omega0RadS by at least 8 rad s^-1");
  }
  if (!inRange(spec.t1S, 2.0, 12.0)) {
    issues.push("t1S must be in [2.0, 12.0] s");
  }
  if (!inRange(spec.t2S, 4.0, 24.0)) {
    issues.push("t2S must be in [4.0, 24.0] s");
  }
  if (isNum(spec.t1S) && isNum(spec.t2S) && spec.t2S <= spec.t1S + 1.0) {
    issues.push("t2S must exceed t1S by at least 1.0 s");
  }
  if (!inRange(spec.tangentTimeS, 0.5, 10.0)) {
    issues.push("tangentTimeS must be in [0.5, 10.0] s");
  }
  if (
    isNum(spec.tangentTimeS) &&
    isNum(spec.t1S) &&
    spec.tangentTimeS >= spec.t1S - 0.2
  ) {
    issues.push("tangentTimeS must be strictly less than t1S - 0.2");
  }
  if (!inRange(spec.alphaPeakRadS2, 2.0, 24.0)) {
    issues.push("alphaPeakRadS2 must be in [2.0, 24.0] rad s^-2");
  }
  if (!inRange(spec.momentOfInertiaKgM2, 0.2, 15.0)) {
    issues.push("momentOfInertiaKgM2 must be in [0.2, 15.0] kg m^2");
  }
  return { valid: issues.length === 0, issues };
}

function solveNonuniformAngular(
  spec: Record<string, unknown>,
): DomainSolveOutput {
  const w0 = spec.omega0RadS as number;
  const wPeak = spec.omegaPeakRadS as number;
  const t1 = spec.t1S as number;
  const t2 = spec.t2S as number;
  const tTan = spec.tangentTimeS as number;
  const aPeak = spec.alphaPeakRadS2 as number;
  const I = spec.momentOfInertiaKgM2 as number;

  const dWCurve = wPeak - w0;
  // Smooth non-uniform profile on [0, t1]: w(t) = w0 + dW*(2*(t/t1) - (t/t1)^2)
  const instantaneousAlphaRadS2 = ((2 * dWCurve) / t1) * (1 - tTan / t1);
  const initialAlphaRadS2 = (2 * dWCurve) / t1;
  const omegaAtTangentRadS =
    w0 + dWCurve * ((2 * tTan) / t1 - (tTan / t1) ** 2);
  const thetaAccelRad = w0 * t1 + (2 / 3) * dWCurve * t1;
  const thetaCruiseRad = wPeak * (t2 - t1);
  const totalThetaRad = thetaAccelRad + thetaCruiseRad;
  const totalRevolutions = totalThetaRad / (2 * Math.PI);
  const netTorqueAtTangentNm = I * instantaneousAlphaRadS2;

  // Triangular alpha-t pulse from 0 -> aPeak at t1 -> 0 at t2
  const deltaOmegaFromAlphaGraph = 0.5 * aPeak * t2;
  const finalOmegaFromAlphaGraph = w0 + deltaOmegaFromAlphaGraph;
  const peakTorqueNm = I * aPeak;
  const angularImpulseNms = I * deltaOmegaFromAlphaGraph;
  const deltaRotationalKeJ =
    0.5 * I * (finalOmegaFromAlphaGraph ** 2 - w0 ** 2);

  const quantities: VerifiedQuantityMap = {
    omega0RadS: w0,
    omegaPeakRadS: wPeak,
    t1S: t1,
    t2S: t2,
    tangentTimeS: tTan,
    alphaPeakRadS2: aPeak,
    momentOfInertiaKgM2: I,
    instantaneousAlphaRadS2,
    initialAlphaRadS2,
    omegaAtTangentRadS,
    thetaAccelRad,
    thetaCruiseRad,
    totalThetaRad,
    totalRevolutions,
    netTorqueAtTangentNm,
    deltaOmegaFromAlphaGraph,
    finalOmegaFromAlphaGraph,
    peakTorqueNm,
    angularImpulseNms,
    deltaRotationalKeJ,
    omegaGraphMeaning:
      "gradient gives instantaneous angular acceleration and area beneath gives angular displacement",
    alphaGraphMeaning:
      "area beneath angular acceleration-time graph equals change in angular velocity",
    rotationalAnalogy:
      "torque parallels force moment of inertia parallels mass and I omega parallels linear momentum",
    nonUniformShapeReason:
      "decreasing gradient shows net torque falling as resistive drag torque increases toward driving torque",
  };
  return {
    solverId: "sixthphysics/al-og-eng-nonuniform-angular/1.0.0",
    quantities,
    publicNumbers: [w0, wPeak, t1, t2, tTan, aPeak, I],
  };
}

function renderNonuniformAngularSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as "omega-t-nonuniform" | "alpha-t-torque-impulse";
  const w0 = spec.omega0RadS as number;
  const wPeak = spec.omegaPeakRadS as number;
  const t1 = spec.t1S as number;
  const t2 = spec.t2S as number;
  const tTan = spec.tangentTimeS as number;
  const aPeak = spec.alphaPeakRadS2 as number;
  const hidden = getHiddenSet(spec, options);
  const publicLabels: string[] = [];
  const publicNumbers: number[] = [];
  const parts: string[] = [];

  if (mode === "alpha-t-torque-impulse") {
    parts.push(
      svgText(320, 26, "Non-Uniform Angular Acceleration vs Time (α–t Pulse)", {
        size: 13.5,
        weight: "700",
        fill: "#0f172a",
        publicLabels,
      }),
    );

    const x0 = 82;
    const y0 = 50;
    const w = 506;
    const h = 242;
    const yMax = Math.ceil((aPeak * 1.2) / 2) * 2;
    const mapX = (t: number) => x0 + (t / t2) * w;
    const mapY = (a: number) => y0 + h - (a / yMax) * h;

    parts.push(
      `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
    );
    for (let i = 0; i <= 4; i += 1) {
      const tVal = (i / 4) * t2;
      const px = mapX(tVal);
      parts.push(
        `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      publicNumbers.push(Number(tVal.toPrecision(3)));
      parts.push(
        svgText(px, y0 + h + 18, fmtVal(tVal, 3), {
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }
    for (let i = 0; i <= 4; i += 1) {
      const aVal = (i / 4) * yMax;
      const py = mapY(aVal);
      parts.push(
        `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
      publicNumbers.push(Number(aVal.toPrecision(3)));
      parts.push(
        svgText(x0 - 8, py + 4, fmtVal(aVal, 3), {
          anchor: "end",
          size: 10.5,
          fill: "#334155",
          publicLabels,
        }),
      );
    }

    // Shaded triangular pulse area
    parts.push(
      `<polygon points="${c(mapX(0))},${c(mapY(0))} ${c(mapX(t1))},${c(mapY(aPeak))} ${c(mapX(t2))},${c(mapY(0))}" fill="#bfdbfe" fill-opacity="0.48" stroke="#1d4ed8" stroke-width="2.6"/>`,
    );
    parts.push(
      `<circle cx="${c(mapX(t1))}" cy="${c(mapY(aPeak))}" r="4.5" fill="#dc2626"/>`,
    );
    if (!hidden.has("alphaPeakRadS2")) {
      publicNumbers.push(aPeak);
      parts.push(
        svgText(mapX(t1) + 10, mapY(aPeak) - 8, `Peak α = ${fmtVal(aPeak, 3)} rad s⁻²`, {
          anchor: "start",
          size: 10.5,
          weight: "700",
          fill: "#1e3a8a",
          publicLabels,
        }),
      );
    }
    parts.push(
      svgText(mapX(t1), mapY(aPeak * 0.35), "Shaded area = Δω", {
        size: 11.5,
        weight: "700",
        fill: "#1e3a8a",
        publicLabels,
      }),
    );

    parts.push(
      svgText(x0 + w / 2, 344, "Time t / s", {
        size: 12,
        weight: "600",
        fill: "#0f172a",
        publicLabels,
      }),
    );
    parts.push(
      svgText(24, y0 + h / 2, "Angular acceleration α / rad s⁻²", {
        size: 11.5,
        weight: "600",
        fill: "#0f172a",
        rotate: `rotate(-90 24 ${c(y0 + h / 2)})`,
        publicLabels,
      }),
    );

    return {
      visualFamily: "mechanics_scene",
      svgMarkup: wrapSvg({
        title: "Triangular non-uniform angular acceleration versus time graph showing shaded area Delta omega",
        body: parts.join(""),
      }),
      rendererVersion: ALEVEL_OG_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Non-uniform omega-t curve + tangent + rotational-translational analogy box
  parts.push(
    svgText(320, 26, "Non-Uniform Angular Velocity vs Time (ω–t) & Dynamics Analogy", {
      size: 13.5,
      weight: "700",
      fill: "#0f172a",
      publicLabels,
    }),
  );

  const x0 = 72;
  const y0 = 50;
  const w = 368;
  const h = 242;
  const yMax = Math.ceil((wPeak * 1.18) / 10) * 10;
  const mapX = (t: number) => x0 + (t / t2) * w;
  const mapY = (om: number) => y0 + h - (om / yMax) * h;

  parts.push(
    `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f8fafc" stroke="#64748b" stroke-width="1.4"/>`,
  );
  for (let i = 0; i <= 4; i += 1) {
    const tVal = (i / 4) * t2;
    const px = mapX(tVal);
    parts.push(
      `<line x1="${c(px)}" y1="${y0}" x2="${c(px)}" y2="${y0 + h}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(Number(tVal.toPrecision(3)));
    parts.push(
      svgText(px, y0 + h + 18, fmtVal(tVal, 3), {
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
  }
  for (let i = 0; i <= 4; i += 1) {
    const omVal = (i / 4) * yMax;
    const py = mapY(omVal);
    parts.push(
      `<line x1="${x0}" y1="${c(py)}" x2="${x0 + w}" y2="${c(py)}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    publicNumbers.push(Number(omVal.toPrecision(3)));
    parts.push(
      svgText(x0 - 8, py + 4, fmtVal(omVal, 3), {
        anchor: "end",
        size: 10,
        fill: "#334155",
        publicLabels,
      }),
    );
  }

  // Smooth curve points on [0, t1] then flat cruise [t1, t2]
  const dW = wPeak - w0;
  const curvePts: Array<[number, number]> = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = (i / 60) * t2;
    const om =
      t <= t1 ? w0 + dW * ((2 * t) / t1 - (t / t1) ** 2) : wPeak;
    curvePts.push([mapX(t), mapY(om)]);
  }
  // Shaded area under curve
  const polyArea = [
    `${c(mapX(0))},${c(mapY(0))}`,
    ...curvePts.map(([px, py]) => `${c(px)},${c(py)}`),
    `${c(mapX(t2))},${c(mapY(0))}`,
  ].join(" ");
  parts.push(`<polygon points="${polyArea}" fill="#dbeafe" fill-opacity="0.42"/>`);
  parts.push(
    `<path d="${buildPolylinePath(curvePts)}" fill="none" stroke="#1d4ed8" stroke-width="2.8"/>`,
  );

  // Tangent line at tTan
  const omTan = w0 + dW * ((2 * tTan) / t1 - (tTan / t1) ** 2);
  const slopeTan = ((2 * dW) / t1) * (1 - tTan / t1);
  const tLeft = Math.max(0, tTan - 0.35 * t1);
  const tRight = Math.min(t2, tTan + 0.45 * t1);
  const omLeft = Math.max(0, omTan + slopeTan * (tLeft - tTan));
  const omRight = Math.min(yMax, omTan + slopeTan * (tRight - tTan));
  parts.push(
    `<line x1="${c(mapX(tLeft))}" y1="${c(mapY(omLeft))}" x2="${c(mapX(tRight))}" y2="${c(mapY(omRight))}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="5 3"/>`,
  );
  parts.push(
    `<circle cx="${c(mapX(tTan))}" cy="${c(mapY(omTan))}" r="4.5" fill="#dc2626"/>`,
  );
  parts.push(
    svgText(mapX(tTan) + 8, mapY(omTan) + 16, "Tangent (α)", {
      anchor: "start",
      size: 10,
      weight: "700",
      fill: "#b91c1c",
      publicLabels,
    }),
  );
  parts.push(
    svgText(mapX(0.66 * t2), mapY(0.35 * wPeak), "Area = θ", {
      size: 11,
      weight: "700",
      fill: "#1e3a8a",
      publicLabels,
    }),
  );

  parts.push(
    svgText(x0 + w / 2, 344, "Time t / s", {
      size: 12,
      weight: "600",
      fill: "#0f172a",
      publicLabels,
    }),
  );
  parts.push(
    svgText(20, y0 + h / 2, "Angular speed ω / rad s⁻¹", {
      size: 11.5,
      weight: "600",
      fill: "#0f172a",
      rotate: `rotate(-90 20 ${c(y0 + h / 2)})`,
      publicLabels,
    }),
  );

  // Right-side rotational–translational analogy table
  parts.push(
    `<rect x="456" y="50" width="166" height="242" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6"/>`,
  );
  parts.push(
    svgText(539, 74, "Dynamics Analogy", {
      size: 11.5,
      weight: "700",
      fill: "#0f766e",
      publicLabels,
    }),
  );
  const rows: ReadonlyArray<[string, string]> = [
    ["Linear", "Rotational"],
    ["s", "θ"],
    ["v", "ω"],
    ["a", "α"],
    ["m", "I"],
    ["F = ma", "T = Iα"],
    ["p = mv", "Iω"],
    ["W = Fs", "W = Tθ"],
  ];
  for (let i = 0; i < rows.length; i += 1) {
    const ry = 100 + i * 24;
    const isHdr = i === 0;
    if (!isHdr) {
      parts.push(
        `<line x1="468" y1="${ry - 15}" x2="610" y2="${ry - 15}" stroke="#e2e8f0" stroke-width="1"/>`,
      );
    }
    parts.push(
      svgText(500, ry, rows[i][0], {
        size: isHdr ? 10.5 : 11,
        weight: isHdr ? "700" : undefined,
        fill: isHdr ? "#1e3a8a" : "#334155",
        publicLabels,
      }),
    );
    parts.push(
      svgText(576, ry, rows[i][1], {
        size: isHdr ? 10.5 : 11,
        weight: isHdr ? "700" : "600",
        fill: isHdr ? "#0f766e" : "#0f172a",
        publicLabels,
      }),
    );
  }

  return {
    visualFamily: "mechanics_scene",
    svgMarkup: wrapSvg({
      title: "Non-uniform angular velocity versus time curve with tangent gradient and rotational-translational analogy table",
      body: parts.join(""),
    }),
    rendererVersion: ALEVEL_OG_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

/* ========================================================================== */
/*  Plugin Registry Export (All 14 Disjoint AQA v1.4 Option-Gap Plugins)      */
/* ========================================================================== */

function numField(
  name: string,
  unit: string | undefined,
  bounds: string,
): DomainKindFieldSpec {
  return { name, type: "number", ...(unit ? { unit } : {}), bounds };
}

function enumField(
  name: string,
  enumValues: readonly string[],
): DomainKindFieldSpec {
  return { name, type: "string", enumValues };
}

export const ALEVEL_OPTIONS_GAPS_PLUGINS: readonly DomainKindPlugin[] = [
  {
    domain: "graphs",
    kind: "al-og-med-ecg-action-potential",
    summary:
      "Normal human ECG PQRST waveform (mV vs s), heart rate 60/T_RR, cardiac depolarisation/repolarisation, and electrode/amplifier setup (AQA 3.10.3.1).",
    requiredFields: [
      enumField("mode", ["normal-sinus", "electrode-setup"]),
      numField("rrIntervalS", "s", "[0.45, 1.35]"),
      numField("rPeakMv", "mV", "[0.6, 2.0]"),
      numField("pPeakMv", "mV", "[0.08, 0.30]"),
      numField("tPeakMv", "mV", "[0.15, 0.50]"),
      numField("qrsDurationS", "s", "[0.06, 0.12]"),
      numField("ampGain", undefined, "[100, 2000]"),
    ],
    physicalConstraints: [
      "Normal adult resting R-R interval lies around 0.6–1.0 s (60–100 bpm).",
      "Surface R-wave amplitude is ~1 mV requiring shielded high-input-resistance differential amplification.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-ecg-action-potential",
        mode: "normal-sinus",
        rrIntervalS: 0.8,
        rPeakMv: 1.2,
        pPeakMv: 0.16,
        tPeakMv: 0.32,
        qrsDurationS: 0.08,
        ampGain: 800,
      },
      {
        kind: "al-og-med-ecg-action-potential",
        mode: "electrode-setup",
        rrIntervalS: 0.75,
        rPeakMv: 1.0,
        pPeakMv: 0.15,
        tPeakMv: 0.28,
        qrsDurationS: 0.09,
        ampGain: 1000,
      },
    ],
    validate: validateEcg,
    solve: solveEcg,
    renderSvg: renderEcgSvg,
  },
  {
    domain: "optics-shm",
    kind: "al-og-med-fibre-endoscopy",
    summary:
      "Flexible medical fibre-optic endoscope: coherent imaging vs non-coherent illumination bundles, core/cladding TIR (sin theta_c = n2/n1), and bend limits (AQA 3.10.4.2).",
    requiredFields: [
      enumField("mode", ["tir-fibre", "endoscope-bundles"]),
      numField("nCore", undefined, "[1.44, 1.72]"),
      numField("nCladding", undefined, "[1.32, 1.62]"),
      numField("coreDiameterUm", "um", "[5, 80]"),
      numField("bundleLengthM", "m", "[0.4, 2.2]"),
    ],
    physicalConstraints: [
      "Core refractive index n1 must strictly exceed cladding refractive index n2 for TIR.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-fibre-endoscopy",
        mode: "tir-fibre",
        nCore: 1.54,
        nCladding: 1.44,
        coreDiameterUm: 12,
        bundleLengthM: 1.2,
      },
      {
        kind: "al-og-med-fibre-endoscopy",
        mode: "endoscope-bundles",
        nCore: 1.6,
        nCladding: 1.48,
        coreDiameterUm: 10,
        bundleLengthM: 1.5,
      },
    ],
    validate: validateEndoscopy,
    solve: solveEndoscopy,
    renderSvg: renderEndoscopySvg,
  },
  {
    domain: "em-induction",
    kind: "al-og-med-mri-larmor-rf",
    summary:
      "Magnetic Resonance (MR) scanner superconducting field, hydrogen proton precession, gradient coils, short RF pulse excitation and emitted RF reconstruction (AQA 3.10.4.3).",
    requiredFields: [
      enumField("mode", ["scanner-bore", "rf-excitation"]),
      numField("mainFieldT", "T", "[0.5, 7.0]"),
      numField("gradientFieldTm", "T m^-1", "[0.005, 0.08]"),
      numField("sliceOffsetM", "m", "[0.02, 0.30]"),
      numField("sliceThicknessMm", "mm", "[1.0, 10.0]"),
      numField("gyromagneticMHzPerT", "MHz T^-1", "[42.0, 43.0]"),
    ],
    physicalConstraints: [
      "RF photons at ~64–128 MHz carry ~10^-7 eV and are strictly non-ionising.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-mri-larmor-rf",
        mode: "scanner-bore",
        mainFieldT: 1.5,
        gradientFieldTm: 0.02,
        sliceOffsetM: 0.1,
        sliceThicknessMm: 4.0,
        gyromagneticMHzPerT: 42.6,
      },
      {
        kind: "al-og-med-mri-larmor-rf",
        mode: "rf-excitation",
        mainFieldT: 3.0,
        gradientFieldTm: 0.03,
        sliceOffsetM: 0.08,
        sliceThicknessMm: 3.0,
        gyromagneticMHzPerT: 42.6,
      },
    ],
    validate: validateMri,
    solve: solveMri,
    renderSvg: renderMriSvg,
  },
  {
    domain: "waves",
    kind: "al-og-med-ear-ossicles-curves",
    summary:
      "Middle-ear ossicles lever + oval window pressure amplification, equal-loudness curves, dB/dBA intensity scale (I0 = 1.0e-12 W m^-2), and age/noise hearing loss (AQA 3.10.2.1–3.10.2.3).",
    requiredFields: [
      enumField("mode", ["ossicles-pressure", "equal-loudness"]),
      numField("eardrumAreaMm2", "mm^2", "[45, 80]"),
      numField("ovalWindowAreaMm2", "mm^2", "[2.0, 4.5]"),
      numField("leverRatio", undefined, "[1.15, 1.80]"),
      numField("eardrumPressurePa", "Pa", "[0.005, 2.0]"),
      numField("incidentIntensityWm2", "W m^-2", "[1e-11, 1.0]"),
      enumField("hearingProfile", ["normal", "age-related", "noise-induced"]),
    ],
    physicalConstraints: [
      "Eardrum area exceeds oval window area by ~15–25x, matching air impedance to cochlear fluid.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-ear-ossicles-curves",
        mode: "ossicles-pressure",
        eardrumAreaMm2: 64,
        ovalWindowAreaMm2: 3.2,
        leverRatio: 1.3,
        eardrumPressurePa: 0.04,
        incidentIntensityWm2: 1.0e-6,
        hearingProfile: "normal",
      },
      {
        kind: "al-og-med-ear-ossicles-curves",
        mode: "equal-loudness",
        eardrumAreaMm2: 60,
        ovalWindowAreaMm2: 3.0,
        leverRatio: 1.4,
        eardrumPressurePa: 0.02,
        incidentIntensityWm2: 2.5e-5,
        hearingProfile: "noise-induced",
      },
    ],
    validate: validateEar,
    solve: solveEar,
    renderSvg: renderEarSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "al-og-med-xray-ftp-fluoroscopy",
    summary:
      "Diagnostic X-ray sharpness/contrast controls, flat-panel (FTP) TFT detector, intensifying screens, barium contrast, fluoroscopy, and CT scanner axial principles (AQA 3.10.5.1, 3.10.5.2, 3.10.5.4).",
    requiredFields: [
      enumField("mode", ["ftp-detector", "ct-scanner"]),
      numField("tubeVoltageKv", "kV", "[40, 140]"),
      numField("pixelPitchUm", "um", "[80, 250]"),
      numField("detectorSideCm", "cm", "[20, 45]"),
      numField("muTissuePerM", "m^-1", "[15, 45]"),
      numField("muContrastPerM", "m^-1", "[80, 320]"),
      numField("thicknessM", "m", "[0.015, 0.10]"),
    ],
    physicalConstraints: [
      "X-ray contrast media (barium/iodine) have much higher linear attenuation coefficient than soft tissue.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-xray-ftp-fluoroscopy",
        mode: "ftp-detector",
        tubeVoltageKv: 80,
        pixelPitchUm: 150,
        detectorSideCm: 30,
        muTissuePerM: 22,
        muContrastPerM: 180,
        thicknessM: 0.03,
      },
      {
        kind: "al-og-med-xray-ftp-fluoroscopy",
        mode: "ct-scanner",
        tubeVoltageKv: 120,
        pixelPitchUm: 125,
        detectorSideCm: 36,
        muTissuePerM: 20,
        muContrastPerM: 140,
        thicknessM: 0.04,
      },
    ],
    validate: validateXrayFtp,
    solve: solveXrayFtp,
    renderSvg: renderXrayFtpSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "al-og-med-tracers-pmt-radiotherapy",
    summary:
      "Mo-99/Tc-99m generator, I-131 & In-111 organ-affinity tracers, PMT dynode electron multiplication, high-energy X-ray radiotherapy, and beta-emitting radioactive implants (AQA 3.10.6.1–3.10.6.5).",
    requiredFields: [
      enumField("mode", ["pmt-dynodes", "radiotherapy-beams", "mo-tc-generator"]),
      numField("dynodeStages", undefined, "integer [6, 12]"),
      numField("secondaryYieldPerStage", undefined, "[3.0, 5.0]"),
      numField("beamCount", undefined, "integer [4, 12]"),
      numField("tumourDoseGy", "Gy", "[20, 75]"),
      numField("fractionCount", undefined, "integer [10, 35]"),
      numField("physicalHalfLifeHours", "h", "[4, 210]"),
      numField("biologicalHalfLifeHours", "h", "[4, 300]"),
    ],
    physicalConstraints: [
      "Effective half-life obeys 1/T_E = 1/T_B + 1/T_P and is always shorter than both T_B and T_P.",
    ],
    probeSpecs: [
      {
        kind: "al-og-med-tracers-pmt-radiotherapy",
        mode: "pmt-dynodes",
        dynodeStages: 10,
        secondaryYieldPerStage: 4.0,
        beamCount: 6,
        tumourDoseGy: 60,
        fractionCount: 30,
        physicalHalfLifeHours: 6.0,
        biologicalHalfLifeHours: 12.0,
      },
      {
        kind: "al-og-med-tracers-pmt-radiotherapy",
        mode: "radiotherapy-beams",
        dynodeStages: 8,
        secondaryYieldPerStage: 3.5,
        beamCount: 8,
        tumourDoseGy: 56,
        fractionCount: 28,
        physicalHalfLifeHours: 192,
        biologicalHalfLifeHours: 96,
      },
      {
        kind: "al-og-med-tracers-pmt-radiotherapy",
        mode: "mo-tc-generator",
        dynodeStages: 9,
        secondaryYieldPerStage: 4.0,
        beamCount: 6,
        tumourDoseGy: 48,
        fractionCount: 24,
        physicalHalfLifeHours: 67.2,
        biologicalHalfLifeHours: 48,
      },
    ],
    validate: validateTracersPmt,
    solve: solveTracersPmt,
    renderSvg: renderTracersPmtSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "al-og-astro-spectral-balmer",
    summary:
      "Stellar spectral classes O B A F G K M (colour, temperature bands, prominent lines) and Hydrogen Balmer absorption from n = 2 state (AQA 3.9.2.4).",
    requiredFields: [
      enumField("mode", ["obafgkm-chart", "balmer-absorption"]),
      enumField("spectralClass", ["O", "B", "A", "F", "G", "K", "M"]),
      numField("surfaceTempK", "K", "[2500, 50000]"),
      numField("balmerUpperN", undefined, "integer [3, 6]"),
    ],
    physicalConstraints: [
      "surfaceTempK must lie within the official AQA temperature band for spectralClass.",
    ],
    probeSpecs: [
      {
        kind: "al-og-astro-spectral-balmer",
        mode: "obafgkm-chart",
        spectralClass: "A",
        surfaceTempK: 9500,
        balmerUpperN: 3,
      },
      {
        kind: "al-og-astro-spectral-balmer",
        mode: "balmer-absorption",
        spectralClass: "G",
        surfaceTempK: 5800,
        balmerUpperN: 4,
      },
    ],
    validate: validateSpectralBalmer,
    solve: solveSpectralBalmer,
    renderSvg: renderSpectralBalmerSvg,
  },
  {
    domain: "grav-astro",
    kind: "al-og-astro-hr-blackbody-aqa",
    summary:
      "Official AQA Hertzsprung-Russell diagram (M: -10 to +15, T: 50 000 to 2 500 K), Sun evolutionary track, black-body curve shapes (alpha = 2.90e-3 m K), and two-star P = sigma A T^4 ratios (AQA 3.9.2.3 & 3.9.2.5).",
    requiredFields: [
      enumField("mode", ["hr-diagram-aqa", "blackbody-curves"]),
      numField("starTempK", "K", "[2600, 42000]"),
      numField("starRadiusSolar", "R_sun", "[0.008, 300]"),
      numField("refTempK", "K", "[2800, 30000]"),
      numField("refRadiusSolar", "R_sun", "[0.2, 50]"),
      numField("starAbsoluteMag", undefined, "[-9, 14.5]"),
      enumField("starRegion", [
        "main-sequence",
        "red-giant",
        "white-dwarf",
        "supergiant",
      ]),
    ],
    physicalConstraints: [
      "Wien constant alpha = 2.90e-3 m K and Stefan constant sigma = 5.67e-8 W m^-2 K^-4 per AQA Data Sheet v1.7.",
    ],
    probeSpecs: [
      {
        kind: "al-og-astro-hr-blackbody-aqa",
        mode: "hr-diagram-aqa",
        starTempK: 3800,
        starRadiusSolar: 40,
        refTempK: 5800,
        refRadiusSolar: 1.0,
        starAbsoluteMag: -0.5,
        starRegion: "red-giant",
      },
      {
        kind: "al-og-astro-hr-blackbody-aqa",
        mode: "blackbody-curves",
        starTempK: 9000,
        starRadiusSolar: 2.0,
        refTempK: 4500,
        refRadiusSolar: 1.0,
        starAbsoluteMag: 1.2,
        starRegion: "main-sequence",
      },
    ],
    validate: validateHrBlackbody,
    solve: solveHrBlackbody,
    renderSvg: renderHrBlackbodySvg,
  },
  {
    domain: "grav-astro",
    kind: "al-og-astro-bigbang-cmbr-binaries",
    summary:
      "Big Bang evidence (2.7 K CMBR & ~75% H / ~25% He abundance), spectroscopic binaries viewed in orbital plane, neutron stars & GRBs, and I-R/X-ray telescopes (AQA 3.9.1.3, 3.9.2.6, 3.9.3.1–3.9.3.2).",
    requiredFields: [
      enumField("mode", [
        "cmbr-bigbang",
        "spectroscopic-binary",
        "ir-xray-telescopes",
        "neutron-star-grb",
      ]),
      numField("restWavelengthNm", "nm", "[400, 680]"),
      numField("maxDeltaLambdaNm", "nm", "[0.04, 0.65]"),
      numField("orbitalPeriodDays", "days", "[1.0, 45.0]"),
      numField("radioFreqMHz", "MHz", "[900, 2200]"),
      numField("radialSpeedKmS", "km s^-1", "[20, 450]"),
      numField("neutronStarMassSolar", "M_sun", "[1.2, 2.2]"),
      numField("neutronStarRadiusKm", "km", "[9.0, 15.0]"),
    ],
    physicalConstraints: [
      "Non-relativistic Doppler equation Delta f / f = -Delta lambda / lambda = v / c applies for v << c.",
    ],
    probeSpecs: [
      {
        kind: "al-og-astro-bigbang-cmbr-binaries",
        mode: "cmbr-bigbang",
        restWavelengthNm: 656.3,
        maxDeltaLambdaNm: 0.22,
        orbitalPeriodDays: 4.5,
        radioFreqMHz: 1420,
        radialSpeedKmS: 150,
        neutronStarMassSolar: 1.4,
        neutronStarRadiusKm: 12.0,
      },
      {
        kind: "al-og-astro-bigbang-cmbr-binaries",
        mode: "spectroscopic-binary",
        restWavelengthNm: 486.1,
        maxDeltaLambdaNm: 0.18,
        orbitalPeriodDays: 6.0,
        radioFreqMHz: 1420,
        radialSpeedKmS: 120,
        neutronStarMassSolar: 1.5,
        neutronStarRadiusKm: 11.0,
      },
      {
        kind: "al-og-astro-bigbang-cmbr-binaries",
        mode: "ir-xray-telescopes",
        restWavelengthNm: 656.3,
        maxDeltaLambdaNm: 0.15,
        orbitalPeriodDays: 5.0,
        radioFreqMHz: 1420,
        radialSpeedKmS: 90,
        neutronStarMassSolar: 1.6,
        neutronStarRadiusKm: 12.0,
      },
      {
        kind: "al-og-astro-bigbang-cmbr-binaries",
        mode: "neutron-star-grb",
        restWavelengthNm: 656.3,
        maxDeltaLambdaNm: 0.15,
        orbitalPeriodDays: 5.0,
        radioFreqMHz: 1420,
        radialSpeedKmS: 90,
        neutronStarMassSolar: 1.8,
        neutronStarRadiusKm: 11.5,
      },
    ],
    validate: validateBigBangBinaries,
    solve: solveBigBangBinaries,
    renderSvg: renderBigBangBinariesSvg,
  },
  {
    domain: "quantum-nuclear",
    kind: "al-og-tp-uv-catastrophe-planck",
    summary:
      "Ultraviolet catastrophe vs Planck quantised black-body curve (E = hf), historical photoelectricity, and Newton vs Huygens / Young double-slit delayed acceptance (AQA 3.12.2.1–3.12.2.2, 3.12.2.4).",
    requiredFields: [
      enumField("mode", ["uv-catastrophe", "newton-huygens-young"]),
      numField("blackBodyTempK", "K", "[2000, 6500]"),
      numField("photonFreqHz", "Hz", "[5.0e14, 2.0e15]"),
      numField("workFunctionEv", "eV", "[1.8, 4.8]"),
    ],
    physicalConstraints: [
      "Incident photon energy hf must exceed metallic work function phi for photoelectron emission.",
    ],
    probeSpecs: [
      {
        kind: "al-og-tp-uv-catastrophe-planck",
        mode: "uv-catastrophe",
        blackBodyTempK: 4500,
        photonFreqHz: 1.0e15,
        workFunctionEv: 2.3,
      },
      {
        kind: "al-og-tp-uv-catastrophe-planck",
        mode: "newton-huygens-young",
        blackBodyTempK: 5500,
        photonFreqHz: 1.2e15,
        workFunctionEv: 3.1,
      },
    ],
    validate: validateUvPlanck,
    solve: solveUvPlanck,
    renderSvg: renderUvPlanckSvg,
  },
  {
    domain: "fields",
    kind: "al-og-tp-discharge-rel-mass",
    summary:
      "Low-pressure cold-cathode gas-discharge cathode-ray tube and relativistic mass vs speed curve m = m0/sqrt(1-v^2/c^2) using AQA 0.510999 MeV (AQA 3.12.1.1 & 3.12.3.5).",
    requiredFields: [
      enumField("mode", ["gas-discharge-tube", "relativistic-mass-curve"]),
      numField("tubeVoltageKv", "kV", "[1.5, 12.0]"),
      numField("speedFractionC", undefined, "[0.35, 0.96]"),
      enumField("particleType", ["electron", "proton"]),
    ],
    physicalConstraints: [
      "Uses exact AQA Data Sheet v1.7 electron rest energy 0.510999 MeV (0.511 MeV) and proton rest energy 938.257 MeV.",
    ],
    probeSpecs: [
      {
        kind: "al-og-tp-discharge-rel-mass",
        mode: "gas-discharge-tube",
        tubeVoltageKv: 4.5,
        speedFractionC: 0.6,
        particleType: "electron",
      },
      {
        kind: "al-og-tp-discharge-rel-mass",
        mode: "relativistic-mass-curve",
        tubeVoltageKv: 6.0,
        speedFractionC: 0.8,
        particleType: "electron",
      },
    ],
    validate: validateDischargeRelMass,
    solve: solveDischargeRelMass,
    renderSvg: renderDischargeRelMassSvg,
  },
  {
    domain: "circuits",
    kind: "al-og-elec-hall-mosfet-curves",
    summary:
      "Hall effect sensor (attitude monitor & non-contact tachometer), N-channel enhancement MOSFET structure & ID-VDS curves, and photodiode reverse-bias/spectral curves (AQA 3.13.1.1–3.13.1.4).",
    requiredFields: [
      enumField("mode", [
        "hall-tachometer",
        "hall-attitude",
        "mosfet-curves",
        "photodiode-curves",
      ]),
      numField("magnetsOnShaft", undefined, "integer [1, 12]"),
      numField("pulseFreqHz", "Hz", "[10, 500]"),
      numField("hallSensitivityMvPerMt", "mV mT^-1", "[2, 25]"),
      numField("fieldStrengthMt", "mT", "[10, 90]"),
      numField("tiltAngleDeg", "deg", "[0, 82]"),
      numField("vThV", "V", "[1.5, 3.5]"),
      numField("vGsV", "V", "[3.5, 9.0]"),
      numField("drainCurrentMa", "mA", "[20, 300]"),
      numField("vSupplyV", "V", "[9, 20]"),
      numField("loadResistanceOhm", "ohm", "[15, 200]"),
      numField("photodiodeRespAMw", "A W^-1", "[0.35, 0.70]"),
      numField("incidentOpticalPowerMw", "mW", "[0.2, 5.0]"),
    ],
    physicalConstraints: [
      "N-channel enhancement MOSFET conducts when V_GS > V_th; Hall internal semiconductor drift derivation is excluded per AQA 3.13.1.4.",
    ],
    probeSpecs: [
      {
        kind: "al-og-elec-hall-mosfet-curves",
        mode: "hall-tachometer",
        magnetsOnShaft: 4,
        pulseFreqHz: 120,
        hallSensitivityMvPerMt: 10,
        fieldStrengthMt: 40,
        tiltAngleDeg: 30,
        vThV: 2.0,
        vGsV: 5.0,
        drainCurrentMa: 100,
        vSupplyV: 12,
        loadResistanceOhm: 80,
        photodiodeRespAMw: 0.5,
        incidentOpticalPowerMw: 1.2,
      },
      {
        kind: "al-og-elec-hall-mosfet-curves",
        mode: "hall-attitude",
        magnetsOnShaft: 2,
        pulseFreqHz: 80,
        hallSensitivityMvPerMt: 12,
        fieldStrengthMt: 50,
        tiltAngleDeg: 60,
        vThV: 2.2,
        vGsV: 6.0,
        drainCurrentMa: 120,
        vSupplyV: 12,
        loadResistanceOhm: 60,
        photodiodeRespAMw: 0.55,
        incidentOpticalPowerMw: 2.0,
      },
      {
        kind: "al-og-elec-hall-mosfet-curves",
        mode: "mosfet-curves",
        magnetsOnShaft: 4,
        pulseFreqHz: 100,
        hallSensitivityMvPerMt: 8,
        fieldStrengthMt: 35,
        tiltAngleDeg: 45,
        vThV: 2.4,
        vGsV: 6.4,
        drainCurrentMa: 150,
        vSupplyV: 15,
        loadResistanceOhm: 60,
        photodiodeRespAMw: 0.5,
        incidentOpticalPowerMw: 1.5,
      },
      {
        kind: "al-og-elec-hall-mosfet-curves",
        mode: "photodiode-curves",
        magnetsOnShaft: 4,
        pulseFreqHz: 100,
        hallSensitivityMvPerMt: 8,
        fieldStrengthMt: 35,
        tiltAngleDeg: 45,
        vThV: 2.0,
        vGsV: 5.0,
        drainCurrentMa: 80,
        vSupplyV: 12,
        loadResistanceOhm: 100,
        photodiodeRespAMw: 0.6,
        incidentOpticalPowerMw: 1.8,
      },
    ],
    validate: validateHallMosfet,
    solve: solveHallMosfet,
    renderSvg: renderHallMosfetSvg,
  },
  {
    domain: "waves",
    kind: "al-og-elec-comms-bode-waveforms",
    summary:
      "Real-time communication system block diagram, satellite up-link/down-link anti-desensing, real op-amp Bode frequency response (GBP), and AM vs FM V-t waveforms (AQA 3.13.4.4, 3.13.6.1–3.13.6.4).",
    requiredFields: [
      enumField("mode", [
        "comms-block-diagram",
        "bode-gain-bandwidth",
        "am-fm-waveforms",
      ]),
      numField("carrierFreqKHz", "kHz", "[20, 500]"),
      numField("infoFreqKHz", "kHz", "[0.5, 20]"),
      numField("fmDeviationKHz", "kHz", "[5, 75]"),
      numField("gbpMHz", "MHz", "[0.8, 12.0]"),
      numField("closedLoopGain", undefined, "[5, 400]"),
      numField("uplinkGHz", "GHz", "[4.0, 30.0]"),
      numField("downlinkGHz", "GHz", "[3.0, 22.0]"),
    ],
    physicalConstraints: [
      "AM bandwidth = 2 f_M, FM bandwidth = 2(Delta f + f_M), and op-amp gain x bandwidth = constant.",
    ],
    probeSpecs: [
      {
        kind: "al-og-elec-comms-bode-waveforms",
        mode: "comms-block-diagram",
        carrierFreqKHz: 200,
        infoFreqKHz: 5,
        fmDeviationKHz: 25,
        gbpMHz: 2.0,
        closedLoopGain: 50,
        uplinkGHz: 6.0,
        downlinkGHz: 4.0,
      },
      {
        kind: "al-og-elec-comms-bode-waveforms",
        mode: "bode-gain-bandwidth",
        carrierFreqKHz: 100,
        infoFreqKHz: 4,
        fmDeviationKHz: 20,
        gbpMHz: 1.5,
        closedLoopGain: 75,
        uplinkGHz: 14.0,
        downlinkGHz: 12.0,
      },
      {
        kind: "al-og-elec-comms-bode-waveforms",
        mode: "am-fm-waveforms",
        carrierFreqKHz: 80,
        infoFreqKHz: 4,
        fmDeviationKHz: 16,
        gbpMHz: 4.0,
        closedLoopGain: 40,
        uplinkGHz: 6.0,
        downlinkGHz: 4.0,
      },
    ],
    validate: validateCommsBode,
    solve: solveCommsBode,
    renderSvg: renderCommsBodeSvg,
  },
  {
    domain: "mechanics",
    kind: "al-og-eng-nonuniform-angular-graphs",
    summary:
      "Non-uniform angular velocity-time and angular acceleration-time graphs (tangent = alpha, area under omega-t = theta, area under alpha-t = Delta omega) and rotational-translational analogy (AQA 3.11.1.3).",
    requiredFields: [
      enumField("mode", ["omega-t-nonuniform", "alpha-t-torque-impulse"]),
      numField("omega0RadS", "rad s^-1", "[0, 40]"),
      numField("omegaPeakRadS", "rad s^-1", "[15, 120]"),
      numField("t1S", "s", "[2.0, 12.0]"),
      numField("t2S", "s", "[4.0, 24.0]"),
      numField("tangentTimeS", "s", "[0.5, 10.0]"),
      numField("alphaPeakRadS2", "rad s^-2", "[2.0, 24.0]"),
      numField("momentOfInertiaKgM2", "kg m^2", "[0.2, 15.0]"),
    ],
    physicalConstraints: [
      "Non-uniform omega(t) follows exact parabolic approach to cruise speed so instantaneous tangent and integral area are analytically exact.",
    ],
    probeSpecs: [
      {
        kind: "al-og-eng-nonuniform-angular-graphs",
        mode: "omega-t-nonuniform",
        omega0RadS: 10,
        omegaPeakRadS: 70,
        t1S: 6.0,
        t2S: 12.0,
        tangentTimeS: 2.0,
        alphaPeakRadS2: 12.0,
        momentOfInertiaKgM2: 2.5,
      },
      {
        kind: "al-og-eng-nonuniform-angular-graphs",
        mode: "alpha-t-torque-impulse",
        omega0RadS: 5,
        omegaPeakRadS: 50,
        t1S: 4.0,
        t2S: 10.0,
        tangentTimeS: 1.5,
        alphaPeakRadS2: 8.0,
        momentOfInertiaKgM2: 3.0,
      },
    ],
    validate: validateNonuniformAngular,
    solve: solveNonuniformAngular,
    renderSvg: renderNonuniformAngularSvg,
  },
];

export const ALEVEL_OPTIONS_GAPS_PLUGINS_BY_KIND: Readonly<
  Record<AlevelOptionsGapsKind, DomainKindPlugin>
> = Object.fromEntries(
  ALEVEL_OPTIONS_GAPS_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Record<AlevelOptionsGapsKind, DomainKindPlugin>;
