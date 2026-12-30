import type {
  DomainKindFieldSpec,
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

export const IB_CORE_AB_TOOLS_RENDERER_VERSION =
  "sixthphysics/ib-core-ab-tools-svg/1.0.0";

/* 2025 IB Physics Data Booklet constants (strictly g = 9.8 m s^-2) */
export const IB_G_MS2 = 9.8;
export const IB_STEFAN_BOLTZMANN = 5.67e-8;
export const IB_SOLAR_CONSTANT = 1.36e3;
export const IB_SOLAR_LUMINOSITY_W = 3.83e26;
export const IB_BOLTZMANN_KB = 1.38e-23;
export const IB_SPEED_C = 3.0e8;
export const IB_ELEMENTARY_E = 1.6e-19;
export const IB_WIEN_CONST_MK = 2.9e-3;
export const IB_LIGHT_YEAR_M = 9.46e15;
export const IB_PARSEC_M = 3.09e16;

export const IB_CORE_AB_TOOLS_SCENARIO_KINDS = [
  "ib-b2-greenhouse-albedo-balance",
  "ib-a4-rolling-rotational-dynamics",
  "ib-b1-thermal-conduction-convection",
  "ib-b4-entropy-microstates-second-law",
  "ib-a5-minkowski-events-galilean",
  "ib-tools-paper1b-experiment-suite",
] as const;

export type IbCoreAbToolsScenarioKind =
  (typeof IB_CORE_AB_TOOLS_SCENARIO_KINDS)[number];

/* -------------------------------------------------------------------------- */
/*  Shared Validation, Formatting & XML/SVG Helpers                           */
/* -------------------------------------------------------------------------- */

const SVG_FONT_SANS =
  "'Plus Jakarta Sans', 'Segoe UI', Helvetica, Arial, sans-serif";

const PALETTE = {
  ink: "#0f172a",
  muted: "#475569",
  subtle: "#94a3b8",
  grid: "#e2e8f0",
  gridMinor: "#f1f5f9",
  panelBg: "#f8fafc",
  blue: "#1d4ed8",
  blueSoft: "#dbeafe",
  red: "#dc2626",
  redSoft: "#fee2e2",
  teal: "#0f766e",
  tealSoft: "#ccfbf1",
  amber: "#b45309",
  amberSoft: "#fef3c7",
  violet: "#6d28d9",
  violetSoft: "#ede9fe",
  slate: "#334155",
  slateSoft: "#e2e8f0",
  green: "#15803d",
  greenSoft: "#dcfce7",
} as const;

const SUP_MAP: Readonly<Record<string, string>> = {
  "-": "⁻",
  "+": "⁺",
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

function toSup(raw: number | string): string {
  return [...String(raw)].map((c) => SUP_MAP[c] ?? c).join("");
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isPosNum(v: unknown): v is number {
  return isFiniteNum(v) && v > 0;
}

function isNonNegNum(v: unknown): v is number {
  return isFiniteNum(v) && v >= 0;
}

function isNonEmptyStr(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function fc(v: number): string {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
}

function fmtSvgNum(v: number, sf = 3): string {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-35) return "0";
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const rounded = Number(abs.toPrecision(sf));
  if (rounded >= 1e-2 && rounded < 1e4) {
    if (rounded >= 10 ** sf || (Number.isInteger(rounded) && rounded >= 10)) {
      return `${sign}${Math.round(rounded)}`;
    }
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

function fmtAxisTick(v: number): string {
  if (Math.abs(v) < 1e-9) return "0";
  const r = Math.round(v * 100) / 100;
  if (Math.abs(r) >= 1000) return String(Math.round(r));
  return String(r).replace("-", "−");
}

function svgWrap(title: string, defs: string, body: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360" role="img" aria-label="${escapeXml(title)}">`,
    `  <title>${escapeXml(title)}</title>`,
    defs ? `  <defs>${defs}</defs>` : "",
    `  <rect width="100%" height="100%" fill="#ffffff"/>`,
    body,
    `</svg>`,
  ]
    .filter(Boolean)
    .join("\n");
}

interface SvgTextOpts {
  size?: number;
  weight?: number | string;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  rotate?: string;
  italic?: boolean;
}

function svgText(
  x: number,
  y: number,
  content: string,
  opts: SvgTextOpts = {},
): string {
  const size = opts.size ?? 11;
  const weight = opts.weight ?? 500;
  const fill = opts.fill ?? PALETTE.ink;
  const anchor = opts.anchor ?? "start";
  const transformAttr = opts.rotate ? ` transform="${opts.rotate}"` : "";
  const styleAttr = opts.italic ? ' font-style="italic"' : "";
  return `<text x="${fc(x)}" y="${fc(y)}" font-family="${SVG_FONT_SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${styleAttr}${transformAttr}>${escapeXml(content)}</text>`;
}

function svgMarkupText(
  x: number,
  y: number,
  innerXml: string,
  opts: SvgTextOpts = {},
): string {
  const size = opts.size ?? 11;
  const weight = opts.weight ?? 500;
  const fill = opts.fill ?? PALETTE.ink;
  const anchor = opts.anchor ?? "start";
  const transformAttr = opts.rotate ? ` transform="${opts.rotate}"` : "";
  const styleAttr = opts.italic ? ' font-style="italic"' : "";
  return `<text x="${fc(x)}" y="${fc(y)}" font-family="${SVG_FONT_SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${styleAttr}${transformAttr}>${innerXml}</text>`;
}

function subT(text: string): string {
  return `<tspan baseline-shift="sub" font-size="8.2">${escapeXml(text)}</tspan>`;
}

function arrowMarkerDef(id: string, color: string): string {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${color}"/></marker>`;
}

function makeHiddenSet(options?: DomainRenderOptions): Set<string> {
  return new Set((options?.hiddenQuantities ?? []).map((k) => k.trim()));
}

function polylinePath(points: readonly [number, number][]): string {
  return points
    .map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${fc(x)},${fc(y)}`)
    .join(" ");
}

function nCr(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i += 1) {
    res = (res * (n - r + i)) / i;
  }
  return Math.round(res);
}

/* ========================================================================== */
/*  1. ib-b2-greenhouse-albedo-balance (IB B.2 Greenhouse Effect, thermal SL) */
/* ========================================================================== */

const b2Fields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-b2-greenhouse-albedo-balance"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: [
      "one-layer-balance",
      "bare-planet-albedo",
      "molecular-ir-resonance",
    ],
  },
  {
    name: "solarConstantWm2",
    type: "number",
    unit: "W m^-2",
    bounds: "200 <= S <= 3500",
  },
  { name: "albedo", type: "number", bounds: "0.05 <= alpha <= 0.85" },
  { name: "emissivity", type: "number", bounds: "0.20 <= e <= 1.00" },
];

const b2OptionalFields: readonly DomainKindFieldSpec[] = [
  {
    name: "surfaceTempK",
    type: "number",
    unit: "K",
    bounds: "180 <= T <= 500",
  },
  {
    name: "incidentPowerW",
    type: "number",
    unit: "W",
    bounds: "100 <= P_in <= 50000",
  },
  {
    name: "scatteredPowerW",
    type: "number",
    unit: "W",
    bounds: "0 <= P_scat <= P_in",
  },
  {
    name: "planetLabel",
    type: "string",
    notes: "Planetary label e.g. Earth or Exoplanet",
  },
];

function validateB2Greenhouse(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-b2-greenhouse-albedo-balance") {
    issues.push('kind must be "ib-b2-greenhouse-albedo-balance"');
  }
  if (
    spec.mode !== "one-layer-balance" &&
    spec.mode !== "bare-planet-albedo" &&
    spec.mode !== "molecular-ir-resonance"
  ) {
    issues.push(
      'mode must be "one-layer-balance", "bare-planet-albedo", or "molecular-ir-resonance"',
    );
  }
  if (
    !isPosNum(spec.solarConstantWm2) ||
    spec.solarConstantWm2 < 200 ||
    spec.solarConstantWm2 > 3500
  ) {
    issues.push("solarConstantWm2 must be in [200, 3500] W m^-2");
  }
  if (!isPosNum(spec.albedo) || spec.albedo < 0.05 || spec.albedo > 0.85) {
    issues.push("albedo must be in [0.05, 0.85]");
  }
  if (
    !isPosNum(spec.emissivity) ||
    spec.emissivity < 0.2 ||
    spec.emissivity > 1.0
  ) {
    issues.push("emissivity must be in [0.20, 1.00]");
  }
  if (spec.surfaceTempK !== undefined) {
    if (
      !isPosNum(spec.surfaceTempK) ||
      spec.surfaceTempK < 180 ||
      spec.surfaceTempK > 500
    ) {
      issues.push("surfaceTempK must be in [180, 500] K");
    }
  }
  if (
    spec.incidentPowerW !== undefined ||
    spec.scatteredPowerW !== undefined
  ) {
    if (
      !isPosNum(spec.incidentPowerW) ||
      !isNonNegNum(spec.scatteredPowerW) ||
      spec.scatteredPowerW > spec.incidentPowerW
    ) {
      issues.push("scatteredPowerW must satisfy 0 <= P_scat <= incidentPowerW");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveB2Greenhouse(spec: Record<string, unknown>): DomainSolveOutput {
  const S = spec.solarConstantWm2 as number;
  const alpha = spec.albedo as number;
  const e = spec.emissivity as number;
  const givenTempK = isPosNum(spec.surfaceTempK) ? spec.surfaceTempK : 288;
  const pIn = isPosNum(spec.incidentPowerW) ? spec.incidentPowerW : 1000;
  const pScat = isNonNegNum(spec.scatteredPowerW)
    ? spec.scatteredPowerW
    : alpha * pIn;

  const meanIncomingIntensityWm2 = S / 4;
  const reflectedIntensityWm2 = alpha * meanIncomingIntensityWm2;
  const absorbedIntensityWm2 = (1 - alpha) * meanIncomingIntensityWm2;

  const bareBlackbodyTempK = Math.pow(
    absorbedIntensityWm2 / IB_STEFAN_BOLTZMANN,
    0.25,
  );
  const bareGreyTempK = Math.pow(
    absorbedIntensityWm2 / (e * IB_STEFAN_BOLTZMANN),
    0.25,
  );

  // 1-layer leaky grey atmosphere: (1 - alpha)(S/4) = (1 - e/2) * sigma * T_s^4
  const surfaceFluxFactor = 1 - e / 2;
  const modelSurfaceUpwardIrWm2 = absorbedIntensityWm2 / surfaceFluxFactor;
  const oneLayerSurfaceTempK = Math.pow(
    modelSurfaceUpwardIrWm2 / IB_STEFAN_BOLTZMANN,
    0.25,
  );
  const oneLayerAtmosphereTempK = oneLayerSurfaceTempK * Math.pow(0.5, 0.25);
  const modelBackRadiationWm2 =
    e * IB_STEFAN_BOLTZMANN * Math.pow(oneLayerAtmosphereTempK, 4);
  const modelTransmittedIrWm2 = (1 - e) * modelSurfaceUpwardIrWm2;
  const greenhouseWarmingDeltaK = oneLayerSurfaceTempK - bareBlackbodyTempK;

  const givenSurfaceBlackbodyWm2 =
    IB_STEFAN_BOLTZMANN * Math.pow(givenTempK, 4);
  const givenSurfaceRadiatedWm2 = e * givenSurfaceBlackbodyWm2;
  const albedoFromPowers = pScat / pIn;
  const absorbedPowerFromPowersW = pIn - pScat;

  const quantities: VerifiedQuantityMap = {
    meanIncomingIntensityWm2,
    reflectedIntensityWm2,
    absorbedIntensityWm2,
    bareBlackbodyTempK,
    bareGreyTempK,
    oneLayerSurfaceTempK,
    oneLayerAtmosphereTempK,
    modelSurfaceUpwardIrWm2,
    modelBackRadiationWm2,
    modelTransmittedIrWm2,
    greenhouseWarmingDeltaK,
    givenSurfaceBlackbodyWm2,
    givenSurfaceRadiatedWm2,
    albedoFromPowers,
    absorbedPowerFromPowersW,
    albedoDefinitionAnchor:
      "the ratio of total scattered radiation power to total incident radiation power, varying daily with cloud cover and latitude",
    projectedAreaFactorAnchor:
      "incoming solar power is intercepted by the circular cross-sectional area while thermal radiation is emitted over the entire spherical surface area four times larger",
    irResonanceMechanismAnchor:
      "greenhouse gas molecules absorb outgoing long-wavelength infrared radiation matching their natural vibrational energy levels and re-emit infrared photons isotropically in all directions, returning a fraction toward the surface",
    mainGreenhouseGasesAnchor:
      "water vapour, carbon dioxide, methane, and nitrous oxide, each having both natural and human-activity origins",
    enhancedGreenhouseAnchor:
      "increased atmospheric concentrations of greenhouse gases primarily from burning fossil fuels raise infrared absorption and emissivity, elevating equilibrium surface temperature",
    iceAlbedoFeedbackAnchor:
      "melting snow and ice lowers planetary albedo so more solar radiation is absorbed, causing further surface warming in a positive feedback loop",
  };

  return {
    solverId: "sixthphysics/ib-core-ab-tools/b2-greenhouse-albedo-balance/1.0.0",
    quantities,
    publicNumbers: [S, alpha, e],
    publicLabels: [
      `S = ${fmtSvgNum(S, 3)} W m⁻²`,
      `α = ${fmtSvgNum(alpha, 3)}`,
      `e = ${fmtSvgNum(e, 3)}`,
    ],
  };
}

function renderB2GreenhouseSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const S = spec.solarConstantWm2 as number;
  const alpha = spec.albedo as number;
  const e = spec.emissivity as number;
  const planet = isNonEmptyStr(spec.planetLabel)
    ? spec.planetLabel.trim()
    : "Earth";
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [S, alpha, e];
  const publicLabels: string[] = [
    `S = ${fmtSvgNum(S, 3)} W m⁻²`,
    `α = ${fmtSvgNum(alpha, 3)}`,
    `e = ${fmtSvgNum(e, 3)}`,
  ];

  const defs = [
    arrowMarkerDef("arr-amber", PALETTE.amber),
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "bare-planet-albedo") {
    const hideAlbedo =
      hidden.has("albedoFromPowers") || hidden.has("albedo");
    const hasPowers =
      isPosNum(spec.incidentPowerW) && isNonNegNum(spec.scatteredPowerW);
    const reflectedLabel = hideAlbedo
      ? hasPowers
        ? `Scattered: ${fmtSvgNum(spec.scatteredPowerW as number, 3)} W`
        : "Reflected fraction α = ?"
      : `Reflected fraction α = ${fmtSvgNum(alpha, 3)}`;
    const bottomStrip = hideAlbedo
      ? hasPowers
        ? `Incident power = ${fmtSvgNum(spec.incidentPowerW as number, 3)} W  |  Scattered power = ${fmtSvgNum(spec.scatteredPowerW as number, 3)} W  |  α = P_scat / P_in`
        : `Mean incident intensity = S/4  |  Albedo α = ?  |  Surface emissivity e = ${fmtSvgNum(e, 3)}`
      : `Mean incident intensity = S/4  |  Albedo α = ${fmtSvgNum(alpha, 3)}  |  Surface emissivity e = ${fmtSvgNum(e, 3)}`;
    if (hideAlbedo) {
      // Remove alpha from publicNumbers/publicLabels when albedo is the hidden target
      publicNumbers.splice(1, 1);
      publicLabels.splice(1, 1);
      if (hasPowers) {
        publicNumbers.push(
          spec.incidentPowerW as number,
          spec.scatteredPowerW as number,
        );
      }
    }
    const cleanBottomStrip = bottomStrip.replace("P_scat / P_in", "scattered / incident");

    const body = [
      svgText(
        24,
        28,
        `${planet} Projected-Area Solar Interception & Radiative Balance`,
        { size: 13, weight: 700 },
      ),
      // Parallel incoming rays from left
      ...[105, 145, 185, 225, 265].map(
        (ry) =>
          `<line x1="42" y1="${ry}" x2="236" y2="${ry}" stroke="${PALETTE.amber}" stroke-width="2.2" marker-end="url(#arr-amber)"/>`,
      ),
      svgText(132, 86, `Parallel solar flux S = ${fmtSvgNum(S, 3)} W m⁻²`, {
        size: 10.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.amber,
      }),
      // Projected disc indicator
      `<line x1="258" y1="100" x2="258" y2="270" stroke="${PALETTE.blue}" stroke-width="2" stroke-dasharray="5,4"/>`,
      `<line x1="250" y1="100" x2="266" y2="100" stroke="${PALETTE.blue}" stroke-width="1.6"/>`,
      `<line x1="250" y1="270" x2="266" y2="270" stroke="${PALETTE.blue}" stroke-width="1.6"/>`,
      svgText(246, 294, "Intercepting disc area πR²", {
        size: 10,
        anchor: "middle",
        fill: PALETTE.blue,
        weight: 600,
      }),
      // Spherical planet
      `<circle cx="370" cy="185" r="85" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.2"/>`,
      `<line x1="370" y1="185" x2="430" y2="125" stroke="${PALETTE.ink}" stroke-width="1.5" stroke-dasharray="4,3"/>`,
      svgText(405, 148, "R", { size: 11, weight: 700, italic: true }),
      svgText(370, 188, planet, {
        size: 12,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.ink,
      }),
      svgText(370, 206, "Surface area 4πR²", {
        size: 10,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      // Reflected rays
      `<line x1="296" y1="142" x2="215" y2="96" stroke="${PALETTE.amber}" stroke-width="2" stroke-dasharray="5,3" marker-end="url(#arr-amber)"/>`,
      svgText(218, 72, reflectedLabel, {
        size: 10,
        fill: PALETTE.amber,
        weight: 600,
      }),
      // Isotropic thermal IR emission arrows around sphere
      ...[
        [370, 96, 370, 56],
        [442, 138, 480, 114],
        [458, 185, 502, 185],
        [442, 232, 480, 256],
        [370, 274, 370, 314],
      ].map(
        ([x1, y1, x2, y2]) =>
          `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#arr-red)"/>`,
      ),
      svgText(522, 178, "Isotropic IR", {
        size: 10.5,
        fill: PALETTE.red,
        weight: 700,
      }),
      svgText(522, 193, "emission over", { size: 10, fill: PALETTE.red }),
      svgText(522, 207, "full 4πR²", {
        size: 10,
        fill: PALETTE.red,
        weight: 600,
      }),
      // Info strip
      `<rect x="24" y="316" width="592" height="32" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
      svgText(320, 336, cleanBottomStrip, {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.slate,
      }),
    ].join("\n");

    return {
      visualFamily: "ib-b2-greenhouse-albedo-balance",
      svgMarkup: svgWrap(
        `${planet} projected-area solar interception and radiative balance`,
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "molecular-ir-resonance") {
    const body = [
      svgText(
        24,
        28,
        "Greenhouse Gas Infrared Absorption, Vibrational Levels & Isotropic Re-emission",
        { size: 12.5, weight: 700 },
      ),
      // Left panel: energy levels & resonance
      `<rect x="24" y="48" width="278" height="288" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
      svgText(163, 70, "Molecular Vibrational Energy Levels", {
        size: 11,
        anchor: "middle",
        weight: 700,
      }),
      `<line x1="66" y1="252" x2="256" y2="252" stroke="${PALETTE.ink}" stroke-width="2.2"/>`,
      `<line x1="66" y1="184" x2="256" y2="184" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      `<line x1="66" y1="122" x2="256" y2="122" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      svgMarkupText(264, 256, `E${subT("0")}`, { size: 10, weight: 700 }),
      svgMarkupText(264, 188, `E${subT("1")}`, {
        size: 10,
        weight: 700,
        fill: PALETTE.teal,
      }),
      svgMarkupText(264, 126, `E${subT("2")}`, {
        size: 10,
        weight: 700,
        fill: PALETTE.blue,
      }),
      `<line x1="122" y1="250" x2="122" y2="188" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#arr-red)"/>`,
      svgText(112, 224, "IR photon", {
        size: 9.5,
        anchor: "end",
        fill: PALETTE.red,
        weight: 600,
      }),
      svgText(112, 236, "absorbed", {
        size: 9.5,
        anchor: "end",
        fill: PALETTE.red,
      }),
      `<line x1="200" y1="186" x2="200" y2="248" stroke="${PALETTE.teal}" stroke-width="2.4" stroke-dasharray="4,3" marker-end="url(#arr-teal)"/>`,
      svgText(208, 214, "Isotropic", {
        size: 9.5,
        fill: PALETTE.teal,
        weight: 600,
      }),
      svgText(208, 226, "IR re-emission", { size: 9.5, fill: PALETTE.teal }),
      svgText(163, 286, "Natural frequency matches terrestrial IR", {
        size: 10,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      svgText(163, 306, "Main gases: H₂O, CO₂, CH₄, N₂O", {
        size: 10.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.teal,
      }),
      // Right panel: isotropic re-emission schematic
      `<rect x="318" y="48" width="298" height="288" rx="8" fill="#ffffff" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
      svgText(467, 70, "Atmospheric Layer & Re-emission Geometry", {
        size: 11,
        anchor: "middle",
        weight: 700,
      }),
      `<rect x="334" y="102" width="266" height="122" rx="6" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.4" opacity="0.65"/>`,
      svgText(344, 118, "Greenhouse gas layer", {
        size: 9.5,
        fill: PALETTE.teal,
        weight: 700,
      }),
      // Molecule in atmosphere
      `<circle cx="468" cy="166" r="14" fill="${PALETTE.teal}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`,
      `<circle cx="446" cy="166" r="8" fill="${PALETTE.red}"/>`,
      `<circle cx="490" cy="166" r="8" fill="${PALETTE.red}"/>`,
      // Incoming IR from warm surface below
      `<rect x="334" y="284" width="266" height="34" rx="4" fill="#cbd5e1" stroke="${PALETTE.slate}" stroke-width="1.5"/>`,
      svgText(467, 305, `${planet} Surface (Emits Long-Wave IR)`, {
        size: 10.5,
        anchor: "middle",
        weight: 700,
      }),
      `<line x1="468" y1="282" x2="468" y2="188" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#arr-red)"/>`,
      // Re-emitted arrows in all directions
      ...[
        [468, 146, 468, 92],
        [484, 152, 526, 116],
        [452, 152, 410, 116],
        [484, 180, 526, 232],
        [452, 180, 410, 232],
        [496, 166, 548, 166],
        [440, 166, 388, 166],
      ].map(
        ([x1, y1, x2, y2]) =>
          `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${PALETTE.teal}" stroke-width="1.8" stroke-dasharray="4,3" marker-end="url(#arr-teal)"/>`,
      ),
      svgText(534, 258, "Back-radiation", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.teal,
        weight: 700,
      }),
      svgText(534, 270, "warms surface", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
    ].join("\n");

    return {
      visualFamily: "ib-b2-greenhouse-albedo-balance",
      svgMarkup: svgWrap(
        "Greenhouse gas infrared molecular resonance absorption and isotropic re-emission",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Default: one-layer-balance
  const body = [
    svgText(
      24,
      26,
      `${planet}–Atmosphere One-Layer Radiative Energy Balance Model`,
      { size: 13, weight: 700 },
    ),
    // Space boundary
    `<line x1="28" y1="54" x2="612" y2="54" stroke="${PALETTE.subtle}" stroke-width="1.4" stroke-dasharray="6,4"/>`,
    svgText(598, 48, "Top of atmosphere (space)", {
      size: 9.5,
      anchor: "end",
      fill: PALETTE.muted,
    }),
    // Atmosphere slab
    `<rect x="34" y="114" width="572" height="74" rx="8" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8" opacity="0.8"/>`,
    svgText(50, 135, "Atmosphere Layer (transparent to solar SW; grey absorber in IR)", {
      size: 10.5,
      weight: 700,
      fill: PALETTE.teal,
    }),
    svgText(
      50,
      152,
      `Greenhouse gases: H₂O, CO₂, CH₄, N₂O  |  IR emissivity e = ${fmtSvgNum(e, 3)}`,
      { size: 10, fill: PALETTE.slate },
    ),
    svgMarkupText(50, 172, `Equilibrium temperature T${subT("a")}`, {
      size: 10,
      fill: PALETTE.teal,
      weight: 600,
    }),
    // Surface slab
    `<rect x="34" y="274" width="572" height="44" rx="6" fill="#cbd5e1" stroke="${PALETTE.slate}" stroke-width="1.8"/>`,
    svgMarkupText(
      320,
      300,
      `${escapeXml(planet)} Surface (ideal blackbody radiator, equilibrium temperature T${subT("s")})`,
      { size: 11, anchor: "middle", weight: 700, fill: PALETTE.ink },
    ),
    // Incoming solar S/4
    `<line x1="94" y1="58" x2="94" y2="270" stroke="${PALETTE.amber}" stroke-width="3" marker-end="url(#arr-amber)"/>`,
    svgText(86, 86, "Incoming", {
      size: 9.5,
      anchor: "end",
      fill: PALETTE.amber,
      weight: 700,
    }),
    svgText(86, 99, "solar S/4", {
      size: 9.5,
      anchor: "end",
      fill: PALETTE.amber,
    }),
    svgText(104, 224, "Absorbed", {
      size: 9.5,
      fill: PALETTE.amber,
      weight: 700,
    }),
    svgText(104, 237, "(1 − α)S/4", { size: 9.5, fill: PALETTE.amber }),
    // Reflected solar alpha*S/4
    `<line x1="168" y1="270" x2="196" y2="62" stroke="${PALETTE.amber}" stroke-width="2.2" stroke-dasharray="5,3" marker-end="url(#arr-amber)"/>`,
    svgText(202, 86, "Reflected", {
      size: 9.5,
      fill: PALETTE.amber,
      weight: 700,
    }),
    svgText(202, 99, "αS/4", { size: 9.5, fill: PALETTE.amber }),
    // Upward surface IR sigma T_s^4 -> split into absorbed & transmitted
    `<line x1="330" y1="272" x2="330" y2="192" stroke="${PALETTE.red}" stroke-width="3" marker-end="url(#arr-red)"/>`,
    svgMarkupText(340, 234, `Surface IR σT${subT("s")}⁴`, {
      size: 10,
      fill: PALETTE.red,
      weight: 700,
    }),
    // Transmitted IR (1-e) sigma T_s^4
    `<line x1="330" y1="112" x2="330" y2="60" stroke="${PALETTE.red}" stroke-width="2.2" stroke-dasharray="5,3" marker-end="url(#arr-red)"/>`,
    svgMarkupText(340, 86, `Transmitted (1 − e)σT${subT("s")}⁴`, {
      size: 9.5,
      fill: PALETTE.red,
      weight: 600,
    }),
    // Atmosphere upward IR e sigma T_a^4
    `<line x1="484" y1="112" x2="484" y2="60" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#arr-blue)"/>`,
    svgMarkupText(494, 86, `Upward eσT${subT("a")}⁴`, {
      size: 9.5,
      fill: PALETTE.blue,
      weight: 700,
    }),
    // Atmosphere downward back-radiation e sigma T_a^4
    `<line x1="484" y1="190" x2="484" y2="270" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#arr-blue)"/>`,
    svgMarkupText(494, 224, `Back-radiation`, {
      size: 9.5,
      fill: PALETTE.blue,
      weight: 700,
    }),
    svgMarkupText(494, 238, `eσT${subT("a")}⁴`, {
      size: 9.5,
      fill: PALETTE.blue,
      weight: 600,
    }),
    // Bottom parameter bar
    svgText(
      320,
      344,
      hidden.has("oneLayerSurfaceTempK")
        ? `Given: S = ${fmtSvgNum(S, 3)} W m⁻²   |   Albedo α = ${fmtSvgNum(alpha, 3)}   |   Atmosphere emissivity e = ${fmtSvgNum(e, 3)}`
        : `Solar constant S = ${fmtSvgNum(S, 3)} W m⁻²   |   α = ${fmtSvgNum(alpha, 3)}   |   e = ${fmtSvgNum(e, 3)}`,
      { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
    ),
  ].join("\n");

  return {
    visualFamily: "ib-b2-greenhouse-albedo-balance",
    svgMarkup: svgWrap(
      `${planet}-atmosphere one-layer radiative energy balance diagram`,
      defs,
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const b2GreenhousePlugin: DomainKindPlugin = {
  domain: "thermal",
  kind: "ib-b2-greenhouse-albedo-balance",
  summary:
    "IB Physics 2025 B.2 Greenhouse effect: albedo, S/4 projected-area balance, emissivity, IR molecular resonance, and 1-layer Earth-atmosphere equilibrium temperature.",
  requiredFields: b2Fields,
  optionalFields: b2OptionalFields,
  physicalConstraints: [
    "0.05 <= albedo <= 0.85",
    "0.20 <= emissivity <= 1.00",
    "200 <= solarConstantWm2 <= 3500 W m^-2",
  ],
  probeSpecs: [
    {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "one-layer-balance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    },
    {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "bare-planet-albedo",
      solarConstantWm2: 1840,
      albedo: 0.42,
      emissivity: 0.64,
      planetLabel: "Exoplanet",
    },
    {
      kind: "ib-b2-greenhouse-albedo-balance",
      mode: "molecular-ir-resonance",
      solarConstantWm2: 1360,
      albedo: 0.3,
      emissivity: 0.78,
      planetLabel: "Earth",
    },
  ],
  validate: validateB2Greenhouse,
  solve: solveB2Greenhouse,
  renderSvg: renderB2GreenhouseSvg,
};

/* ========================================================================== */
/*  2. ib-a4-rolling-rotational-dynamics (IB A.4 HL, mechanics)               */
/* ========================================================================== */

const a4Fields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-a4-rolling-rotational-dynamics"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: [
      "rolling-incline",
      "pivoted-rod-torque",
      "point-masses-inertia",
    ],
  },
  { name: "massKg", type: "number", unit: "kg", bounds: "0.2 <= m <= 50" },
  { name: "radiusM", type: "number", unit: "m", bounds: "0.04 <= r <= 2.0" },
  {
    name: "shape",
    type: "string",
    enumValues: ["solid-sphere", "solid-cylinder", "hollow-hoop"],
  },
];

const a4OptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "inclineDeg", type: "number", unit: "deg", bounds: "10 <= theta <= 45" },
  { name: "heightM", type: "number", unit: "m", bounds: "0.5 <= h <= 10" },
  { name: "forceN", type: "number", unit: "N", bounds: "2 <= F <= 200" },
  { name: "leverArmM", type: "number", unit: "m", bounds: "0.1 <= r <= 3.0" },
  {
    name: "forceAngleDeg",
    type: "number",
    unit: "deg",
    bounds: "20 <= phi <= 150",
  },
  {
    name: "momentOfInertiaKgM2",
    type: "number",
    unit: "kg m^2",
    bounds: "0.05 <= I <= 25",
  },
  {
    name: "initialOmegaRadS",
    type: "number",
    unit: "rad s^-1",
    bounds: "0 <= omega_i <= 40",
  },
  { name: "durationS", type: "number", unit: "s", bounds: "0.5 <= t <= 20" },
  { name: "mass2Kg", type: "number", unit: "kg", bounds: "0.2 <= m2 <= 50" },
  { name: "radius2M", type: "number", unit: "m", bounds: "0.04 <= r2 <= 2.0" },
  {
    name: "finalRadiusFactor",
    type: "number",
    bounds: "0.3 <= factor <= 2.5",
  },
];

function inertiaFactorForShape(shape: string): number {
  if (shape === "solid-sphere") return 0.4;
  if (shape === "solid-cylinder") return 0.5;
  return 1.0;
}

function shapeDisplayName(shape: string): string {
  if (shape === "solid-sphere") return "Solid sphere (I = 2/5 mR²)";
  if (shape === "solid-cylinder") return "Solid cylinder (I = ½ mR²)";
  return "Hollow hoop (I = mR²)";
}

function validateA4Rolling(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-a4-rolling-rotational-dynamics") {
    issues.push('kind must be "ib-a4-rolling-rotational-dynamics"');
  }
  if (
    spec.mode !== "rolling-incline" &&
    spec.mode !== "pivoted-rod-torque" &&
    spec.mode !== "point-masses-inertia"
  ) {
    issues.push(
      'mode must be "rolling-incline", "pivoted-rod-torque", or "point-masses-inertia"',
    );
  }
  if (!isPosNum(spec.massKg) || spec.massKg < 0.2 || spec.massKg > 50) {
    issues.push("massKg must be in [0.2, 50] kg");
  }
  if (!isPosNum(spec.radiusM) || spec.radiusM < 0.04 || spec.radiusM > 2.0) {
    issues.push("radiusM must be in [0.04, 2.0] m");
  }
  if (
    spec.shape !== "solid-sphere" &&
    spec.shape !== "solid-cylinder" &&
    spec.shape !== "hollow-hoop"
  ) {
    issues.push(
      'shape must be "solid-sphere", "solid-cylinder", or "hollow-hoop"',
    );
  }

  if (spec.mode === "rolling-incline") {
    if (
      !isPosNum(spec.inclineDeg) ||
      spec.inclineDeg < 10 ||
      spec.inclineDeg > 45
    ) {
      issues.push("rolling-incline requires inclineDeg in [10, 45]");
    }
    if (!isPosNum(spec.heightM) || spec.heightM < 0.5 || spec.heightM > 10) {
      issues.push("rolling-incline requires heightM in [0.5, 10] m");
    }
  } else if (spec.mode === "pivoted-rod-torque") {
    if (!isPosNum(spec.forceN) || spec.forceN < 2 || spec.forceN > 200) {
      issues.push("pivoted-rod-torque requires forceN in [2, 200] N");
    }
    if (
      !isPosNum(spec.leverArmM) ||
      spec.leverArmM < 0.1 ||
      spec.leverArmM > 3.0
    ) {
      issues.push("pivoted-rod-torque requires leverArmM in [0.1, 3.0] m");
    }
    if (
      !isPosNum(spec.forceAngleDeg) ||
      spec.forceAngleDeg < 20 ||
      spec.forceAngleDeg > 150
    ) {
      issues.push("pivoted-rod-torque requires forceAngleDeg in [20, 150]");
    }
    if (
      !isPosNum(spec.momentOfInertiaKgM2) ||
      spec.momentOfInertiaKgM2 < 0.05 ||
      spec.momentOfInertiaKgM2 > 25
    ) {
      issues.push(
        "pivoted-rod-torque requires momentOfInertiaKgM2 in [0.05, 25] kg m^2",
      );
    }
    if (
      !isNonNegNum(spec.initialOmegaRadS) ||
      spec.initialOmegaRadS > 40 ||
      !isPosNum(spec.durationS) ||
      spec.durationS < 0.5 ||
      spec.durationS > 20
    ) {
      issues.push(
        "pivoted-rod-torque requires initialOmegaRadS in [0, 40] and durationS in [0.5, 20]",
      );
    }
  } else if (spec.mode === "point-masses-inertia") {
    if (!isPosNum(spec.mass2Kg) || spec.mass2Kg < 0.2 || spec.mass2Kg > 50) {
      issues.push("point-masses-inertia requires mass2Kg in [0.2, 50] kg");
    }
    if (
      !isPosNum(spec.radius2M) ||
      spec.radius2M < 0.04 ||
      spec.radius2M > 2.0
    ) {
      issues.push("point-masses-inertia requires radius2M in [0.04, 2.0] m");
    }
    if (
      !isPosNum(spec.initialOmegaRadS) ||
      spec.initialOmegaRadS > 40 ||
      !isPosNum(spec.finalRadiusFactor) ||
      spec.finalRadiusFactor < 0.3 ||
      spec.finalRadiusFactor > 2.5
    ) {
      issues.push(
        "point-masses-inertia requires initialOmegaRadS in (0, 40] and finalRadiusFactor in [0.3, 2.5]",
      );
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveA4Rolling(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as string;
  const m = spec.massKg as number;
  const r = spec.radiusM as number;
  const shape = spec.shape as string;
  const kI = inertiaFactorForShape(shape);

  const quantities: VerifiedQuantityMap = {
    rollingRaceOrderAnchor:
      "the solid sphere reaches the bottom first because it has the smallest moment of inertia factor, so a greater proportion of gravitational potential energy becomes translational kinetic energy rather than rotational kinetic energy",
    staticFrictionRollingAnchor:
      "static friction acts up the incline to supply the torque required for angular acceleration while doing zero net work because the contact point is instantaneously at rest",
    torqueDefinitionAnchor:
      "torque equals force multiplied by the perpendicular distance from the pivot to the line of action of the force, producing zero torque when the line of action passes through the pivot",
    angularMomentumConservationAnchor:
      "with zero net external torque angular momentum remains constant, so decreasing the moment of inertia increases both angular speed and rotational kinetic energy because internal forces do positive work",
    massDistributionInertiaAnchor:
      "moment of inertia increases when the same mass is distributed further from the axis of rotation because each mass element contributes in proportion to the square of its distance from the axis",
  };

  const publicNumbers: number[] = [m, r];
  const publicLabels: string[] = [
    `m = ${fmtSvgNum(m, 3)} kg`,
    `r = ${fmtSvgNum(r, 3)} m`,
  ];

  if (mode === "rolling-incline") {
    const thetaDeg = spec.inclineDeg as number;
    const h = spec.heightM as number;
    const thetaRad = (thetaDeg * Math.PI) / 180;
    const momentOfInertiaKgM2 = kI * m * r * r;
    const linearAccelMS2 = (IB_G_MS2 * Math.sin(thetaRad)) / (1 + kI);
    const angularAccelRadS2 = linearAccelMS2 / r;
    const bottomLinearSpeedMS = Math.sqrt((2 * IB_G_MS2 * h) / (1 + kI));
    const bottomAngularSpeedRadS = bottomLinearSpeedMS / r;
    const staticFrictionN = (kI * m * IB_G_MS2 * Math.sin(thetaRad)) / (1 + kI);
    const normalForceN = m * IB_G_MS2 * Math.cos(thetaRad);
    const minStaticMu = (kI / (1 + kI)) * Math.tan(thetaRad);
    const translationalKeJ = 0.5 * m * bottomLinearSpeedMS * bottomLinearSpeedMS;
    const rotationalKeJ =
      0.5 * momentOfInertiaKgM2 * bottomAngularSpeedRadS * bottomAngularSpeedRadS;
    const totalKeJ = m * IB_G_MS2 * h;
    const rotationalKeFraction = kI / (1 + kI);
    const rampLengthM = h / Math.sin(thetaRad);
    const rollTimeS = Math.sqrt((2 * rampLengthM) / linearAccelMS2);

    Object.assign(quantities, {
      momentOfInertiaKgM2,
      linearAccelMS2,
      angularAccelRadS2,
      bottomLinearSpeedMS,
      bottomAngularSpeedRadS,
      staticFrictionN,
      normalForceN,
      minStaticMu,
      translationalKeJ,
      rotationalKeJ,
      totalKeJ,
      rotationalKeFraction,
      rampLengthM,
      rollTimeS,
    });
    publicNumbers.push(thetaDeg, h);
    publicLabels.push(`${fmtSvgNum(thetaDeg, 3)}°`, `h = ${fmtSvgNum(h, 3)} m`);
  } else if (mode === "pivoted-rod-torque") {
    const F = spec.forceN as number;
    const arm = spec.leverArmM as number;
    const phiDeg = spec.forceAngleDeg as number;
    const I = spec.momentOfInertiaKgM2 as number;
    const omegaI = spec.initialOmegaRadS as number;
    const dt = spec.durationS as number;
    const phiRad = (phiDeg * Math.PI) / 180;

    const torqueNm = F * arm * Math.sin(phiRad);
    const angularAccelRadS2 = torqueNm / I;
    const angularImpulseJs = torqueNm * dt;
    const finalOmegaRadS = omegaI + angularAccelRadS2 * dt;
    const angularDispRad = ((omegaI + finalOmegaRadS) / 2) * dt;
    const finalAngularMomentumJs = I * finalOmegaRadS;
    const finalRotationalKeJ =
      (finalAngularMomentumJs * finalAngularMomentumJs) / (2 * I);
    const revolutions = angularDispRad / (2 * Math.PI);

    Object.assign(quantities, {
      torqueNm,
      angularAccelRadS2,
      angularImpulseJs,
      finalOmegaRadS,
      angularDispRad,
      finalAngularMomentumJs,
      finalRotationalKeJ,
      revolutions,
    });
    publicNumbers.push(F, arm, phiDeg, I, omegaI, dt);
    publicLabels.push(
      `F = ${fmtSvgNum(F, 3)} N`,
      `r = ${fmtSvgNum(arm, 3)} m`,
      `${fmtSvgNum(phiDeg, 3)}°`,
    );
  } else {
    const m2 = spec.mass2Kg as number;
    const r2 = spec.radius2M as number;
    const omegaI = spec.initialOmegaRadS as number;
    const factor = spec.finalRadiusFactor as number;

    const initialInertiaKgM2 = m * r * r + m2 * r2 * r2;
    const initialAngularMomentumJs = initialInertiaKgM2 * omegaI;
    const initialRotationalKeJ = 0.5 * initialInertiaKgM2 * omegaI * omegaI;
    const finalInertiaKgM2 = initialInertiaKgM2 * factor * factor;
    const finalOmegaRadS = initialAngularMomentumJs / finalInertiaKgM2;
    const finalRotationalKeJ =
      (initialAngularMomentumJs * initialAngularMomentumJs) /
      (2 * finalInertiaKgM2);
    const workDoneInternalJ = finalRotationalKeJ - initialRotationalKeJ;

    Object.assign(quantities, {
      initialInertiaKgM2,
      initialAngularMomentumJs,
      initialRotationalKeJ,
      finalInertiaKgM2,
      finalOmegaRadS,
      finalRotationalKeJ,
      workDoneInternalJ,
    });
    publicNumbers.push(m2, r2, omegaI, factor);
    publicLabels.push(
      `m₂ = ${fmtSvgNum(m2, 3)} kg`,
      `r₂ = ${fmtSvgNum(r2, 3)} m`,
    );
  }

  return {
    solverId:
      "sixthphysics/ib-core-ab-tools/a4-rolling-rotational-dynamics/1.0.0",
    quantities,
    publicNumbers,
    publicLabels,
  };
}

function renderA4RollingSvg(
  spec: Record<string, unknown>,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const m = spec.massKg as number;
  const r = spec.radiusM as number;
  const shape = spec.shape as string;
  const publicNumbers: number[] = [m, r];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-amber", PALETTE.amber),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "pivoted-rod-torque") {
    const F = spec.forceN as number;
    const arm = spec.leverArmM as number;
    const phiDeg = spec.forceAngleDeg as number;
    const phiRad = (phiDeg * Math.PI) / 180;
    publicNumbers.push(F, arm, phiDeg);
    publicLabels.push(
      `F = ${fmtSvgNum(F, 3)} N`,
      `r = ${fmtSvgNum(arm, 3)} m`,
      `θ = ${fmtSvgNum(phiDeg, 3)}°`,
    );

    const pivotX = 120;
    const pivotY = 205;
    const appX = 430;
    const appY = 205;
    const vecLen = 105;
    const fx = appX + vecLen * Math.cos(phiRad);
    const fy = appY - vecLen * Math.sin(phiRad);

    const body = [
      svgText(
        24,
        28,
        "Pivoted Rigid Bar Under Applied Torque τ = Fr sin θ (IB HL A.4)",
        { size: 13, weight: 700 },
      ),
      // Rod
      `<rect x="${pivotX}" y="196" width="380" height="18" rx="4" fill="${PALETTE.slateSoft}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
      // Fulcrum / pivot O
      `<polygon points="${pivotX - 18},242 ${pivotX + 18},242 ${pivotX},208" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
      `<circle cx="${pivotX}" cy="${pivotY}" r="6" fill="${PALETTE.ink}"/>`,
      svgText(pivotX, 262, "Pivot O", {
        size: 11,
        anchor: "middle",
        weight: 700,
      }),
      // Lever arm r dimension
      `<line x1="${pivotX}" y1="226" x2="${appX}" y2="226" stroke="${PALETTE.blue}" stroke-width="1.6" marker-start="url(#arr-blue)" marker-end="url(#arr-blue)"/>`,
      svgText((pivotX + appX) / 2, 244, `r = ${fmtSvgNum(arm, 3)} m`, {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      // Dashed extension along rod for angle theta
      `<line x1="${appX}" y1="${appY}" x2="565" y2="${appY}" stroke="${PALETTE.subtle}" stroke-width="1.4" stroke-dasharray="5,4"/>`,
      // Applied force vector F
      `<line x1="${appX}" y1="${appY}" x2="${fc(fx)}" y2="${fc(fy)}" stroke="${PALETTE.red}" stroke-width="3" marker-end="url(#arr-red)"/>`,
      `<circle cx="${appX}" cy="${appY}" r="4.5" fill="${PALETTE.red}"/>`,
      svgText(fx + 10, fy - 4, `F = ${fmtSvgNum(F, 3)} N`, {
        size: 11,
        weight: 700,
        fill: PALETTE.red,
      }),
      // Angle arc
      `<path d="M ${fc(appX + 34)} ${fc(appY)} A 34 34 0 0 0 ${fc(appX + 34 * Math.cos(phiRad))} ${fc(appY - 34 * Math.sin(phiRad))}" fill="none" stroke="${PALETTE.red}" stroke-width="1.6"/>`,
      svgText(
        appX + 48 * Math.cos(phiRad / 2),
        appY - 48 * Math.sin(phiRad / 2) + 4,
        `θ = ${fmtSvgNum(phiDeg, 3)}°`,
        { size: 10.5, weight: 700, fill: PALETTE.red },
      ),
      // Counter-clockwise torque sense arc near pivot
      `<path d="M 154 166 A 46 46 0 0 0 92 166" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#arr-teal)"/>`,
      svgText(124, 134, "CCW torque sense (τ)", {
        size: 10.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.teal,
      }),
      // Reference box
      `<rect x="24" y="294" width="592" height="44" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
      svgText(
        320,
        320,
        "Rotational Newton's second law: τ = Iα   ·   Angular impulse: ΔL = τΔt = Δ(Iω)",
        { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
      ),
    ].join("\n");

    return {
      visualFamily: "ib-a4-rolling-rotational-dynamics",
      svgMarkup: svgWrap(
        "Pivoted rigid bar under angled force producing torque",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "point-masses-inertia") {
    const m2 = spec.mass2Kg as number;
    const r2 = spec.radius2M as number;
    const omegaI = spec.initialOmegaRadS as number;
    publicNumbers.push(m2, r2, omegaI);
    publicLabels.push(
      `m₁ = ${fmtSvgNum(m, 3)} kg`,
      `r₁ = ${fmtSvgNum(r, 3)} m`,
      `m₂ = ${fmtSvgNum(m2, 3)} kg`,
      `r₂ = ${fmtSvgNum(r2, 3)} m`,
      `ω = ${fmtSvgNum(omegaI, 3)} rad s⁻¹`,
    );

    const cx = 310;
    const cy = 190;
    const maxR = Math.max(r, r2, 0.2);
    const dx1 = (r / maxR) * 170;
    const dx2 = (r2 / maxR) * 195;

    const body = [
      svgText(
        24,
        28,
        "Rotating Light Rigid Rod with Point Masses: I = Σmr² & L = Iω (IB HL A.4)",
        { size: 12.5, weight: 700 },
      ),
      // Rotation axis vertical dashed
      `<line x1="${cx}" y1="68" x2="${cx}" y2="300" stroke="${PALETTE.subtle}" stroke-width="1.8" stroke-dasharray="6,4"/>`,
      svgText(cx + 8, 82, "Axis of rotation", {
        size: 10,
        fill: PALETTE.muted,
        weight: 600,
      }),
      // Angular velocity curved arrow around axis
      `<path d="M ${cx - 32} 102 C ${cx - 18} 118, ${cx + 22} 118, ${cx + 34} 100" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#arr-teal)"/>`,
      svgMarkupText(
        cx + 44,
        108,
        `ω${subT("i")} = ${escapeXml(fmtSvgNum(omegaI, 3))} rad s⁻¹`,
        { size: 10.5, weight: 700, fill: PALETTE.teal },
      ),
      // Horizontal light rod
      `<line x1="${fc(cx - dx1 - 24)}" y1="${cy}" x2="${fc(cx + dx2 + 24)}" y2="${cy}" stroke="${PALETTE.slate}" stroke-width="5" stroke-linecap="round"/>`,
      `<circle cx="${cx}" cy="${cy}" r="5.5" fill="${PALETTE.ink}"/>`,
      // Mass 1 left
      `<circle cx="${fc(cx - dx1)}" cy="${cy}" r="18" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.2"/>`,
      svgText(cx - dx1, cy + 4, "m₁", {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      svgText(cx - dx1, cy - 26, `m₁ = ${fmtSvgNum(m, 3)} kg`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.blue,
      }),
      // Mass 2 right
      `<circle cx="${fc(cx + dx2)}" cy="${cy}" r="21" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2.2"/>`,
      svgText(cx + dx2, cy + 4, "m₂", {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.amber,
      }),
      svgText(cx + dx2, cy - 29, `m₂ = ${fmtSvgNum(m2, 3)} kg`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.amber,
      }),
      // Radius dimensions
      `<line x1="${fc(cx - dx1)}" y1="${cy + 40}" x2="${cx - 4}" y2="${cy + 40}" stroke="${PALETTE.blue}" stroke-width="1.5" marker-start="url(#arr-blue)" marker-end="url(#arr-blue)"/>`,
      svgText(cx - dx1 / 2, cy + 56, `r₁ = ${fmtSvgNum(r, 3)} m`, {
        size: 10,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      `<line x1="${cx + 4}" y1="${cy + 40}" x2="${fc(cx + dx2)}" y2="${cy + 40}" stroke="${PALETTE.amber}" stroke-width="1.5" marker-start="url(#arr-amber)" marker-end="url(#arr-amber)"/>`,
      svgText(cx + dx2 / 2, cy + 56, `r₂ = ${fmtSvgNum(r2, 3)} m`, {
        size: 10,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.amber,
      }),
      // Bottom note
      `<rect x="24" y="308" width="592" height="34" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
      svgText(
        320,
        329,
        "Negligible rod mass  |  External net torque = 0  |  L = Iω conserved",
        { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
      ),
    ].join("\n");

    return {
      visualFamily: "ib-a4-rolling-rotational-dynamics",
      svgMarkup: svgWrap(
        "Rotating light rigid rod with two point masses",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Default: rolling-incline
  const thetaDeg = spec.inclineDeg as number;
  const h = spec.heightM as number;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  publicNumbers.push(thetaDeg, h);
  publicLabels.push(
    `θ = ${fmtSvgNum(thetaDeg, 3)}°`,
    `h = ${fmtSvgNum(h, 3)} m`,
    `m = ${fmtSvgNum(m, 3)} kg`,
    `r = ${fmtSvgNum(r, 3)} m`,
  );

  // Ramp geometry (left high -> right low)
  const topX = 110;
  const baseY = 304;
  const runW = 390;
  const riseH = Math.min(200, Math.max(115, runW * Math.tan(thetaRad) * 0.72));
  const topY = baseY - riseH;
  const botX = topX + runW;
  const slopeAngle = Math.atan2(riseH, runW);
  const cosA = Math.cos(slopeAngle);
  const sinA = Math.sin(slopeAngle);

  // Rolling body centred partway down ramp
  const tPos = 0.44;
  const contactX = topX + tPos * runW;
  const contactY = topY + tPos * riseH;
  const bodyR = 32;
  const bx = contactX + bodyR * sinA;
  const by = contactY - bodyR * cosA;

  // FBD vector endpoints
  const fnX = bx + 68 * sinA;
  const fnY = by - 68 * cosA;
  const mgX = bx;
  const mgY = by + 76;
  const ffX = contactX - 64 * cosA;
  const ffY = contactY - 64 * sinA;
  const velX = bx + 64 * cosA;
  const velY = by + 64 * sinA;

  const innerRing =
    shape === "hollow-hoop"
      ? `<circle cx="${fc(bx)}" cy="${fc(by)}" r="${fc(bodyR - 8)}" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="1.8"/>`
      : shape === "solid-cylinder"
        ? `<circle cx="${fc(bx)}" cy="${fc(by)}" r="${fc(bodyR - 12)}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.2" stroke-dasharray="3,3"/>`
        : `<ellipse cx="${fc(bx)}" cy="${fc(by)}" rx="${fc(bodyR)}" ry="${fc(bodyR * 0.36)}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.2" stroke-dasharray="4,3"/>`;

  const body = [
    svgText(
      24,
      26,
      `Rolling Without Slipping Down Inclined Plane — ${shapeDisplayName(shape)}`,
      { size: 12.5, weight: 700 },
    ),
    // Incline wedge
    `<polygon points="${topX},${fc(topY)} ${topX},${baseY} ${botX},${baseY}" fill="${PALETTE.panelBg}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
    `<line x1="60" y1="${baseY}" x2="580" y2="${baseY}" stroke="${PALETTE.ink}" stroke-width="2"/>`,
    // Vertical height h arrow
    `<line x1="82" y1="${fc(topY)}" x2="82" y2="${baseY}" stroke="${PALETTE.blue}" stroke-width="1.6" marker-start="url(#arr-blue)" marker-end="url(#arr-blue)"/>`,
    svgText(74, (topY + baseY) / 2 + 4, `h = ${fmtSvgNum(h, 3)} m`, {
      size: 10.5,
      anchor: "end",
      weight: 700,
      fill: PALETTE.blue,
    }),
    // Angle arc at bottom right
    `<path d="M ${botX - 56} ${baseY} A 56 56 0 0 1 ${fc(botX - 56 * cosA)} ${fc(baseY - 56 * sinA)}" fill="none" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
    svgText(botX - 72, baseY - 10, `θ = ${fmtSvgNum(thetaDeg, 3)}°`, {
      size: 10.5,
      anchor: "end",
      weight: 700,
    }),
    // Rolling body
    `<circle cx="${fc(bx)}" cy="${fc(by)}" r="${bodyR}" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.4"/>`,
    innerRing,
    `<circle cx="${fc(bx)}" cy="${fc(by)}" r="3.5" fill="${PALETTE.ink}"/>`,
    // Rotation arrow omega
    `<path d="M ${fc(bx - 16)} ${fc(by - 38)} A 40 40 0 0 1 ${fc(bx + 36)} ${fc(by - 14)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#arr-teal)"/>`,
    svgText(bx + 36, by - 32, "ω", {
      size: 12,
      weight: 700,
      fill: PALETTE.teal,
      italic: true,
    }),
    // Linear velocity v
    `<line x1="${fc(bx)}" y1="${fc(by)}" x2="${fc(velX)}" y2="${fc(velY)}" stroke="${PALETTE.teal}" stroke-width="2.2" stroke-dasharray="5,3" marker-end="url(#arr-teal)"/>`,
    svgText(velX + 6, velY + 4, "v = ωr", {
      size: 10.5,
      weight: 700,
      fill: PALETTE.teal,
    }),
    // FBD forces: F_N, mg, F_f
    `<line x1="${fc(bx)}" y1="${fc(by)}" x2="${fc(fnX)}" y2="${fc(fnY)}" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#arr-blue)"/>`,
    svgMarkupText(fnX + 6, fnY - 2, `F${subT("N")}`, {
      size: 11,
      weight: 700,
      fill: PALETTE.blue,
    }),
    `<line x1="${fc(bx)}" y1="${fc(by)}" x2="${fc(mgX)}" y2="${fc(mgY)}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#arr-red)"/>`,
    svgText(mgX + 6, mgY + 2, "mg", {
      size: 11,
      weight: 700,
      fill: PALETTE.red,
      italic: true,
    }),
    `<line x1="${fc(contactX)}" y1="${fc(contactY)}" x2="${fc(ffX)}" y2="${fc(ffY)}" stroke="${PALETTE.amber}" stroke-width="2.6" marker-end="url(#arr-amber)"/>`,
    svgMarkupText(ffX - 18, ffY - 6, `F${subT("f")}`, {
      size: 11,
      weight: 700,
      fill: PALETTE.amber,
    }),
    // Parameters card
    `<rect x="444" y="48" width="174" height="92" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(456, 68, "Given Parameters", { size: 10.5, weight: 700 }),
    svgText(456, 86, `Mass m = ${fmtSvgNum(m, 3)} kg`, {
      size: 10,
      fill: PALETTE.slate,
    }),
    svgText(456, 102, `Radius r = ${fmtSvgNum(r, 3)} m`, {
      size: 10,
      fill: PALETTE.slate,
    }),
    svgText(456, 118, "Pure rolling: v = ωr, a = αr", {
      size: 9.5,
      fill: PALETTE.teal,
      weight: 600,
    }),
    svgText(456, 132, "g = 9.8 m s⁻²", {
      size: 9.5,
      fill: PALETTE.muted,
      weight: 600,
    }),
  ].join("\n");

  return {
    visualFamily: "ib-a4-rolling-rotational-dynamics",
    svgMarkup: svgWrap(
      "Rigid body rolling without slipping down an inclined plane",
      defs,
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const a4RollingPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "ib-a4-rolling-rotational-dynamics",
  summary:
    "IB Physics 2025 HL A.4 Rigid body mechanics: rolling without slipping (g = 9.8 m s^-2), torque τ = Fr sin θ, moment of inertia I = Σmr^2, rotational SUVAT, and angular impulse.",
  requiredFields: a4Fields,
  optionalFields: a4OptionalFields,
  physicalConstraints: [
    "g = 9.8 m s^-2 strictly",
    "pure rolling satisfies v = omega * r and a = alpha * r",
    "torque uses IB symbol tau",
  ],
  probeSpecs: [
    {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "rolling-incline",
      massKg: 2.5,
      radiusM: 0.12,
      shape: "solid-cylinder",
      inclineDeg: 25,
      heightM: 1.8,
    },
    {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "pivoted-rod-torque",
      massKg: 3.0,
      radiusM: 0.45,
      shape: "solid-cylinder",
      forceN: 18,
      leverArmM: 0.45,
      forceAngleDeg: 60,
      momentOfInertiaKgM2: 0.8,
      initialOmegaRadS: 4.0,
      durationS: 5.0,
    },
    {
      kind: "ib-a4-rolling-rotational-dynamics",
      mode: "point-masses-inertia",
      massKg: 1.5,
      radiusM: 0.4,
      shape: "hollow-hoop",
      mass2Kg: 2.0,
      radius2M: 0.5,
      initialOmegaRadS: 6.0,
      finalRadiusFactor: 0.5,
    },
  ],
  validate: validateA4Rolling,
  solve: solveA4Rolling,
  renderSvg: renderA4RollingSvg,
};

/* ========================================================================== */
/*  3. ib-b1-thermal-conduction-convection (IB B.1 SL, thermal)               */
/* ========================================================================== */

const b1Fields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-b1-thermal-conduction-convection"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: [
      "composite-slab",
      "single-slab",
      "convection-phase-stellar",
    ],
  },
  { name: "hotTempK", type: "number", unit: "K", bounds: "290 <= T_H <= 1200" },
  {
    name: "coldTempK",
    type: "number",
    unit: "K",
    bounds: "200 <= T_C < T_H",
  },
  { name: "areaM2", type: "number", unit: "m^2", bounds: "0.0005 <= A <= 20" },
  {
    name: "thickness1M",
    type: "number",
    unit: "m",
    bounds: "0.002 <= dx1 <= 1.0",
  },
  {
    name: "k1WmK",
    type: "number",
    unit: "W m^-1 K^-1",
    bounds: "0.02 <= k1 <= 450",
  },
];

const b1OptionalFields: readonly DomainKindFieldSpec[] = [
  {
    name: "thickness2M",
    type: "number",
    unit: "m",
    bounds: "0.002 <= dx2 <= 1.0",
  },
  {
    name: "k2WmK",
    type: "number",
    unit: "W m^-1 K^-1",
    bounds: "0.02 <= k2 <= 450",
  },
  { name: "material1Label", type: "string" },
  { name: "material2Label", type: "string" },
  {
    name: "starRadiusM",
    type: "number",
    unit: "m",
    bounds: "1e8 <= R <= 1e12",
  },
  {
    name: "starTempK",
    type: "number",
    unit: "K",
    bounds: "2500 <= T <= 35000",
  },
  {
    name: "starDistanceM",
    type: "number",
    unit: "m",
    bounds: "1e16 <= d <= 1e20",
  },
];

function validateB1Conduction(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-b1-thermal-conduction-convection") {
    issues.push('kind must be "ib-b1-thermal-conduction-convection"');
  }
  if (
    spec.mode !== "composite-slab" &&
    spec.mode !== "single-slab" &&
    spec.mode !== "convection-phase-stellar"
  ) {
    issues.push(
      'mode must be "composite-slab", "single-slab", or "convection-phase-stellar"',
    );
  }
  if (
    !isPosNum(spec.hotTempK) ||
    spec.hotTempK < 290 ||
    spec.hotTempK > 1200
  ) {
    issues.push("hotTempK must be in [290, 1200] K");
  }
  if (
    !isPosNum(spec.coldTempK) ||
    spec.coldTempK < 200 ||
    (isPosNum(spec.hotTempK) && spec.coldTempK >= spec.hotTempK)
  ) {
    issues.push("coldTempK must be in [200, hotTempK)");
  }
  if (!isPosNum(spec.areaM2) || spec.areaM2 < 0.0005 || spec.areaM2 > 20) {
    issues.push("areaM2 must be in [0.0005, 20] m^2");
  }
  if (
    !isPosNum(spec.thickness1M) ||
    spec.thickness1M < 0.002 ||
    spec.thickness1M > 1.0
  ) {
    issues.push("thickness1M must be in [0.002, 1.0] m");
  }
  if (!isPosNum(spec.k1WmK) || spec.k1WmK < 0.02 || spec.k1WmK > 450) {
    issues.push("k1WmK must be in [0.02, 450] W m^-1 K^-1");
  }
  if (spec.mode === "composite-slab") {
    if (
      !isPosNum(spec.thickness2M) ||
      spec.thickness2M < 0.002 ||
      spec.thickness2M > 1.0
    ) {
      issues.push("composite-slab requires thickness2M in [0.002, 1.0] m");
    }
    if (!isPosNum(spec.k2WmK) || spec.k2WmK < 0.02 || spec.k2WmK > 450) {
      issues.push("composite-slab requires k2WmK in [0.02, 450] W m^-1 K^-1");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveB1Conduction(spec: Record<string, unknown>): DomainSolveOutput {
  const th = spec.hotTempK as number;
  const tc = spec.coldTempK as number;
  const A = spec.areaM2 as number;
  const dx1 = spec.thickness1M as number;
  const k1 = spec.k1WmK as number;
  const dx2 = isPosNum(spec.thickness2M) ? spec.thickness2M : 0.05;
  const k2 = isPosNum(spec.k2WmK) ? spec.k2WmK : 0.05;

  const deltaTK = th - tc;
  const singleHeatRateW = (k1 * A * deltaTK) / dx1;
  const tempGradientKPerM = deltaTK / dx1;
  const energyTransferred1MinJ = singleHeatRateW * 60;

  const r1 = dx1 / (k1 * A);
  const r2 = dx2 / (k2 * A);
  const compositeHeatRateW = deltaTK / (r1 + r2);
  const interfaceTempK = th - compositeHeatRateW * r1;
  const deltaT1K = th - interfaceTempK;
  const deltaT2K = interfaceTempK - tc;
  const gradient1KPerM = deltaT1K / dx1;
  const gradient2KPerM = deltaT2K / dx2;
  const gradientRatio2To1 = k1 / k2;

  const starR = isPosNum(spec.starRadiusM) ? spec.starRadiusM : 1.4e9;
  const starT = isPosNum(spec.starTempK) ? spec.starTempK : 6500;
  const starD = isPosNum(spec.starDistanceM) ? spec.starDistanceM : 4.5e17;
  const starLuminosityW =
    4 * Math.PI * starR * starR * IB_STEFAN_BOLTZMANN * Math.pow(starT, 4);
  const starLuminositySolar = starLuminosityW / IB_SOLAR_LUMINOSITY_W;
  const starPeakWavelengthNm = (IB_WIEN_CONST_MK / starT) * 1e9;
  const apparentBrightnessWm2 =
    starLuminosityW / (4 * Math.PI * starD * starD);

  const quantities: VerifiedQuantityMap = {
    deltaTK,
    singleHeatRateW,
    tempGradientKPerM,
    energyTransferred1MinJ,
    compositeHeatRateW,
    interfaceTempK,
    deltaT1K,
    deltaT2K,
    gradient1KPerM,
    gradient2KPerM,
    gradientRatio2To1,
    starLuminosityW,
    starLuminositySolar,
    starPeakWavelengthNm,
    apparentBrightnessWm2,
    conductionMicroscopicAnchor:
      "faster-vibrating particles in the hotter region transfer kinetic energy to neighbouring slower particles through collisions, while in metals delocalized free electrons also migrate rapidly to transport thermal energy",
    convectionDensityLoopAnchor:
      "heated fluid expands so its density decreases and it rises due to buoyancy, while cooler denser fluid sinks to replace it and establishes a continuous convection current",
    evaporationVsBoilingAnchor:
      "evaporation occurs only at the liquid surface at any temperature as the most energetic molecules escape and cool the remaining liquid, whereas boiling occurs throughout the bulk liquid at a fixed boiling point",
    compositeSteadyStateAnchor:
      "in steady state the rate of thermal energy transfer is identical through both layers, so the layer with lower thermal conductivity has the steeper temperature gradient",
    kelvinDeltaTEqualityAnchor:
      "an interval of one kelvin equals an interval of one degree Celsius, so temperature differences have the same numerical value on both scales",
  };

  return {
    solverId:
      "sixthphysics/ib-core-ab-tools/b1-thermal-conduction-convection/1.0.0",
    quantities,
    publicNumbers: [th, tc, A, dx1, k1],
    publicLabels: [
      `${fmtSvgNum(th, 3)} K`,
      `${fmtSvgNum(tc, 3)} K`,
      `A = ${fmtSvgNum(A, 3)} m²`,
    ],
  };
}

function renderB1ConductionSvg(
  spec: Record<string, unknown>,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const th = spec.hotTempK as number;
  const tc = spec.coldTempK as number;
  const A = spec.areaM2 as number;
  const dx1 = spec.thickness1M as number;
  const k1 = spec.k1WmK as number;
  const dx2 = isPosNum(spec.thickness2M) ? spec.thickness2M : 0.05;
  const k2 = isPosNum(spec.k2WmK) ? spec.k2WmK : 0.05;
  const mat1 = isNonEmptyStr(spec.material1Label)
    ? spec.material1Label.trim()
    : "Layer 1";
  const mat2 = isNonEmptyStr(spec.material2Label)
    ? spec.material2Label.trim()
    : "Layer 2";

  const publicNumbers: number[] = [th, tc, A, dx1, k1];
  const publicLabels: string[] = [
    `${fmtSvgNum(th, 3)} K`,
    `${fmtSvgNum(tc, 3)} K`,
  ];

  const defs = [
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-amber", PALETTE.amber),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "convection-phase-stellar") {
    const body = [
      svgText(
        24,
        28,
        "Thermal Convection Density-Current Loop & Bulk Fluid Transfer (IB B.1)",
        { size: 12.5, weight: 700 },
      ),
      // Fluid tank
      `<rect x="64" y="64" width="356" height="214" rx="8" fill="#eff6ff" stroke="${PALETTE.slate}" stroke-width="2.2"/>`,
      // Heater bottom left
      `<rect x="92" y="278" width="114" height="22" rx="4" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
      svgText(149, 293, "Heat source", {
        size: 10.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.red,
      }),
      // Cooler top right
      `<rect x="278" y="42" width="114" height="22" rx="4" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
      svgText(335, 57, "Cooling sink", {
        size: 10.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      // Rising warm current (left -> top)
      `<path d="M 148 258 C 138 190, 140 120, 184 96" fill="none" stroke="${PALETTE.red}" stroke-width="3" marker-end="url(#arr-red)"/>`,
      `<path d="M 196 92 C 244 86, 286 88, 326 102" fill="none" stroke="${PALETTE.amber}" stroke-width="2.6" marker-end="url(#arr-amber)"/>`,
      // Sinking cool current (right -> bottom)
      `<path d="M 342 114 C 354 172, 352 224, 314 252" fill="none" stroke="${PALETTE.blue}" stroke-width="3" marker-end="url(#arr-blue)"/>`,
      `<path d="M 302 256 C 254 264, 206 264, 166 258" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#arr-blue)"/>`,
      svgText(118, 174, "Warm fluid", {
        size: 10,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText(118, 187, "expands", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.red,
      }),
      svgText(118, 200, "(lower ρ)", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      svgText(370, 174, "Cool fluid", {
        size: 10,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      svgText(370, 187, "contracts", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.blue,
      }),
      svgText(370, 200, "(higher ρ)", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      // Right summary card
      `<rect x="442" y="64" width="174" height="214" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
      svgText(456, 88, "Thermal Transfer Modes", { size: 11, weight: 700 }),
      svgText(456, 114, "1. Conduction:", {
        size: 10,
        weight: 700,
        fill: PALETTE.amber,
      }),
      svgText(456, 128, "Particle collisions &", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(456, 141, "free electrons in solids", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(456, 168, "2. Convection:", {
        size: 10,
        weight: 700,
        fill: PALETTE.blue,
      }),
      svgText(456, 182, "Buoyancy driven by", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(456, 195, "fluid density differences", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(456, 222, "3. Radiation:", {
        size: 10,
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText(456, 236, "EM waves, L = σAT⁴", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(456, 250, "No medium required", {
        size: 9.5,
        fill: PALETTE.muted,
      }),
      svgText(
        320,
        334,
        "Thermal energy transfers spontaneously from higher temperature to lower temperature",
        { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
      ),
    ].join("\n");

    return {
      visualFamily: "ib-b1-thermal-conduction-convection",
      svgMarkup: svgWrap(
        "Thermal convection density-current loop and heat transfer modes",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers: [],
      publicLabels: [],
    };
  }

  if (mode === "single-slab") {
    const body = [
      svgText(
        24,
        28,
        `Steady-State Thermal Conduction Through Uniform Slab (${mat1})`,
        { size: 13, weight: 700 },
      ),
      // Hot reservoir left
      `<rect x="54" y="72" width="84" height="168" rx="6" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
      svgMarkupText(96, 148, `T${subT("H")}`, {
        size: 13,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText(96, 168, `${fmtSvgNum(th, 3)} K`, {
        size: 11,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.red,
      }),
      // Single conducting slab
      `<rect x="138" y="72" width="176" height="168" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2"/>`,
      svgText(226, 118, mat1, {
        size: 11.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.ink,
      }),
      svgText(226, 138, `k = ${fmtSvgNum(k1, 3)} W m⁻¹ K⁻¹`, {
        size: 10,
        anchor: "middle",
        fill: PALETTE.slate,
      }),
      svgText(226, 156, `A = ${fmtSvgNum(A, 3)} m²`, {
        size: 10,
        anchor: "middle",
        fill: PALETTE.slate,
      }),
      // Heat current arrow
      `<line x1="168" y1="196" x2="286" y2="196" stroke="${PALETTE.red}" stroke-width="2.8" marker-end="url(#arr-red)"/>`,
      svgText(226, 188, "ΔQ/Δt", {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.red,
      }),
      // Cold reservoir right
      `<rect x="314" y="72" width="84" height="168" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
      svgMarkupText(356, 148, `T${subT("C")}`, {
        size: 13,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      svgText(356, 168, `${fmtSvgNum(tc, 3)} K`, {
        size: 11,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.blue,
      }),
      // Thickness dimension
      `<line x1="140" y1="258" x2="312" y2="258" stroke="${PALETTE.ink}" stroke-width="1.5" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
      svgText(226, 276, `Δx = ${fmtSvgNum(dx1, 3)} m`, {
        size: 10.5,
        anchor: "middle",
        weight: 700,
      }),
      // Linear T(x) profile inset on right
      `<rect x="424" y="72" width="192" height="168" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
      svgText(520, 92, "Linear Profile T(x)", {
        size: 10.5,
        anchor: "middle",
        weight: 700,
      }),
      `<line x1="456" y1="216" x2="594" y2="216" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      `<line x1="456" y1="216" x2="456" y2="108" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      `<line x1="456" y1="122" x2="584" y2="196" stroke="${PALETTE.red}" stroke-width="2.4"/>`,
      svgMarkupText(448, 126, `T${subT("H")}`, {
        size: 9.5,
        anchor: "end",
        fill: PALETTE.red,
        weight: 700,
      }),
      svgMarkupText(448, 200, `T${subT("C")}`, {
        size: 9.5,
        anchor: "end",
        fill: PALETTE.blue,
        weight: 700,
      }),
      svgText(524, 232, "Position x", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      svgText(
        320,
        326,
        "Fourier's law of conduction: ΔQ/Δt = kA(ΔT/Δx)  (constant gradient in uniform slab)",
        { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
      ),
    ].join("\n");

    return {
      visualFamily: "ib-b1-thermal-conduction-convection",
      svgMarkup: svgWrap(
        "Steady-state Fourier thermal conduction through a uniform slab",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Default: composite-slab
  publicNumbers.push(dx2, k2);
  const w1 = Math.max(76, Math.min(144, (dx1 / (dx1 + dx2)) * 220));
  const w2 = 220 - w1;
  const x0 = 122;
  const xMid = x0 + w1;
  const xEnd = x0 + 220;

  // Qualitative kink height for T(x) profile (exact fractional drop without printing numeric T_int!)
  const r1 = dx1 / k1;
  const r2 = dx2 / k2;
  const frac1 = r1 / (r1 + r2);
  const profL = 420;
  const profR = 594;
  const profT = 114;
  const profB = 204;
  const profMidX = profL + (w1 / 220) * (profR - profL);
  const profMidY = profT + frac1 * (profB - profT);

  const body = [
    svgText(
      24,
      26,
      `Steady-State Composite Conducting Wall (${mat1} + ${mat2}, Area A = ${fmtSvgNum(A, 3)} m²)`,
      { size: 12.2, weight: 700 },
    ),
    // Hot side
    `<rect x="38" y="64" width="84" height="174" rx="6" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
    svgMarkupText(80, 142, `T${subT("H")}`, {
      size: 13,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.red,
    }),
    svgText(80, 162, `${fmtSvgNum(th, 3)} K`, {
      size: 11,
      anchor: "middle",
      weight: 600,
      fill: PALETTE.red,
    }),
    // Layer 1
    `<rect x="${x0}" y="64" width="${fc(w1)}" height="174" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
    svgText(x0 + w1 / 2, 102, mat1, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
    }),
    svgText(x0 + w1 / 2, 122, `k₁ = ${fmtSvgNum(k1, 3)}`, {
      size: 9.5,
      anchor: "middle",
      fill: PALETTE.slate,
    }),
    svgText(x0 + w1 / 2, 136, "W m⁻¹ K⁻¹", {
      size: 9,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
    // Layer 2
    `<rect x="${fc(xMid)}" y="64" width="${fc(w2)}" height="174" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8"/>`,
    svgText(xMid + w2 / 2, 102, mat2, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
    }),
    svgText(xMid + w2 / 2, 122, `k₂ = ${fmtSvgNum(k2, 3)}`, {
      size: 9.5,
      anchor: "middle",
      fill: PALETTE.slate,
    }),
    svgText(xMid + w2 / 2, 136, "W m⁻¹ K⁻¹", {
      size: 9,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
    // Interface line
    `<line x1="${fc(xMid)}" y1="54" x2="${fc(xMid)}" y2="246" stroke="${PALETTE.ink}" stroke-width="1.6" stroke-dasharray="4,3"/>`,
    svgMarkupText(xMid, 49, `T${subT("int")}`, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.ink,
    }),
    // Heat current arrow across both layers
    `<line x1="${x0 + 28}" y1="192" x2="${xEnd - 24}" y2="192" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#arr-red)"/>`,
    svgText((x0 + xEnd) / 2, 184, "Steady ΔQ/Δt", {
      size: 10,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.red,
    }),
    // Cold side
    `<rect x="${xEnd}" y="64" width="52" height="174" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
    svgMarkupText(xEnd + 26, 142, `T${subT("C")}`, {
      size: 12,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.blue,
    }),
    svgText(xEnd + 26, 160, `${fmtSvgNum(tc, 3)}`, {
      size: 10,
      anchor: "middle",
      weight: 600,
      fill: PALETTE.blue,
    }),
    svgText(xEnd + 26, 173, "K", {
      size: 9.5,
      anchor: "middle",
      fill: PALETTE.blue,
    }),
    // Thickness dimensions
    `<line x1="${x0 + 2}" y1="256" x2="${fc(xMid - 2)}" y2="256" stroke="${PALETTE.amber}" stroke-width="1.5" marker-start="url(#arr-amber)" marker-end="url(#arr-amber)"/>`,
    svgText(x0 + w1 / 2, 274, `Δx₁ = ${fmtSvgNum(dx1, 3)} m`, {
      size: 9.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.amber,
    }),
    `<line x1="${fc(xMid + 2)}" y1="256" x2="${xEnd - 2}" y2="256" stroke="${PALETTE.ink}" stroke-width="1.5" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
    svgText(xMid + w2 / 2, 274, `Δx₂ = ${fmtSvgNum(dx2, 3)} m`, {
      size: 9.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.teal,
    }),
    // Right piecewise linear T(x) profile panel
    `<rect x="406" y="64" width="210" height="174" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(511, 84, "Piecewise Linear T(x)", {
      size: 10.5,
      anchor: "middle",
      weight: 700,
    }),
    `<line x1="${profL}" y1="216" x2="${profR + 6}" y2="216" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
    `<line x1="${profL}" y1="216" x2="${profL}" y2="98" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
    `<line x1="${fc(profMidX)}" y1="104" x2="${fc(profMidX)}" y2="216" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="3,3"/>`,
    `<polyline points="${profL},${profT} ${fc(profMidX)},${fc(profMidY)} ${profR},${profB}" fill="none" stroke="${PALETTE.red}" stroke-width="2.5"/>`,
    `<circle cx="${fc(profMidX)}" cy="${fc(profMidY)}" r="3.5" fill="${PALETTE.ink}"/>`,
    svgMarkupText(profMidX + 6, profMidY - 4, `T${subT("int")}`, {
      size: 9.5,
      weight: 700,
    }),
    svgText(510, 232, "Position x through wall", {
      size: 9.5,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
    // Footer
    svgText(
      320,
      324,
      "Steady state: identical ΔQ/Δt through both layers  |  Steeper gradient in lower-k layer",
      { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.slate },
    ),
  ].join("\n");

  return {
    visualFamily: "ib-b1-thermal-conduction-convection",
    svgMarkup: svgWrap(
      "Two-layer composite thermal conduction slab with piecewise linear temperature profile",
      defs,
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const b1ConductionPlugin: DomainKindPlugin = {
  domain: "thermal",
  kind: "ib-b1-thermal-conduction-convection",
  summary:
    "IB Physics 2025 B.1 Thermal energy transfers: Fourier single & 2-layer composite slab conduction, microscopic KE transfer, convection density loops, evaporation vs boiling, and stellar luminosity in L_sun.",
  requiredFields: b1Fields,
  optionalFields: b1OptionalFields,
  physicalConstraints: [
    "hotTempK > coldTempK > 0",
    "steady-state heat rate equal across series layers",
  ],
  probeSpecs: [
    {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "composite-slab",
      hotTempK: 296,
      coldTempK: 272,
      areaM2: 4.0,
      thickness1M: 0.12,
      k1WmK: 0.72,
      thickness2M: 0.04,
      k2WmK: 0.036,
      material1Label: "Brick",
      material2Label: "Foam",
    },
    {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "single-slab",
      hotTempK: 295,
      coldTempK: 278,
      areaM2: 1.5,
      thickness1M: 0.006,
      k1WmK: 0.96,
      material1Label: "Glass pane",
    },
    {
      kind: "ib-b1-thermal-conduction-convection",
      mode: "convection-phase-stellar",
      hotTempK: 340,
      coldTempK: 290,
      areaM2: 1.0,
      thickness1M: 0.1,
      k1WmK: 1.0,
      starRadiusM: 1.4e9,
      starTempK: 6500,
      starDistanceM: 4.5e17,
    },
  ],
  validate: validateB1Conduction,
  solve: solveB1Conduction,
  renderSvg: renderB1ConductionSvg,
};

/* ========================================================================== */
/*  4. ib-b4-entropy-microstates-second-law (IB B.4 HL, thermal)              */
/* ========================================================================== */

const b4Fields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-b4-entropy-microstates-second-law"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: ["combinatorial-microstates", "two-reservoir-heat-flow"],
  },
];

const b4OptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "totalParticlesN", type: "number", bounds: "4 <= N <= 24 (int)" },
  { name: "state1LeftCount", type: "number", bounds: "0 <= n1 <= N (int)" },
  { name: "state2LeftCount", type: "number", bounds: "0 <= n2 <= N (int)" },
  { name: "hotTempK", type: "number", unit: "K", bounds: "320 <= T_H <= 1200" },
  { name: "coldTempK", type: "number", unit: "K", bounds: "200 <= T_C < T_H" },
  {
    name: "heatTransferJ",
    type: "number",
    unit: "J",
    bounds: "100 <= Q <= 500000",
  },
  {
    name: "gasWorkByGasJ",
    type: "number",
    unit: "J",
    bounds: "Clausius W > 0 work done by gas",
  },
  { name: "modelLabel", type: "string" },
];

function validateB4Entropy(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-b4-entropy-microstates-second-law") {
    issues.push('kind must be "ib-b4-entropy-microstates-second-law"');
  }
  if (
    spec.mode !== "combinatorial-microstates" &&
    spec.mode !== "two-reservoir-heat-flow"
  ) {
    issues.push(
      'mode must be "combinatorial-microstates" or "two-reservoir-heat-flow"',
    );
  }
  if (spec.mode === "combinatorial-microstates") {
    const N = spec.totalParticlesN;
    const n1 = spec.state1LeftCount;
    const n2 = spec.state2LeftCount;
    if (!isPosNum(N) || !Number.isInteger(N) || N < 4 || N > 24) {
      issues.push("combinatorial-microstates requires integer N in [4, 24]");
    }
    if (
      !isNonNegNum(n1) ||
      !Number.isInteger(n1) ||
      !isNonNegNum(n2) ||
      !Number.isInteger(n2) ||
      (isPosNum(N) && (n1 > N || n2 > N))
    ) {
      issues.push("state1LeftCount and state2LeftCount must be integers in [0, N]");
    }
  } else if (spec.mode === "two-reservoir-heat-flow") {
    if (
      !isPosNum(spec.hotTempK) ||
      spec.hotTempK < 320 ||
      spec.hotTempK > 1200
    ) {
      issues.push("two-reservoir-heat-flow requires hotTempK in [320, 1200] K");
    }
    if (
      !isPosNum(spec.coldTempK) ||
      spec.coldTempK < 200 ||
      (isPosNum(spec.hotTempK) && spec.coldTempK >= spec.hotTempK)
    ) {
      issues.push("two-reservoir-heat-flow requires coldTempK in [200, T_H)");
    }
    if (
      !isPosNum(spec.heatTransferJ) ||
      spec.heatTransferJ < 100 ||
      spec.heatTransferJ > 500000
    ) {
      issues.push(
        "two-reservoir-heat-flow requires heatTransferJ in [100, 500000] J",
      );
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveB4Entropy(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as string;
  const quantities: VerifiedQuantityMap = {
    boltzmannMicrostateAnchor:
      "every accessible microstate is equally probable, so an isolated system evolves spontaneously toward the macrostate with the greatest number of microstates and highest entropy",
    clausiusStatementAnchor:
      "thermal energy cannot spontaneously transfer from a colder body to a hotter body without external work being done on the system",
    kelvinPlanckStatementAnchor:
      "no cyclic heat engine can extract thermal energy from a single thermal reservoir and convert it completely into mechanical work with zero heat rejected to a colder sink",
    localEntropyDecreaseAnchor:
      "the entropy of a non-isolated system can decrease locally provided the entropy of the surroundings increases by an equal or greater amount so total entropy of the isolated universe does not decrease",
    closedVsIsolatedAnchor:
      "a closed system exchanges energy as heat or work with its surroundings without transferring mass, whereas an isolated system exchanges neither mass nor energy",
    clausiusFirstLawSignAnchor:
      "in the Clausius convention Q equals delta U plus W, where positive Q is thermal energy supplied to the gas and positive W is work done by the expanding gas",
  };

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  if (mode === "combinatorial-microstates") {
    const N = spec.totalParticlesN as number;
    const n1 = spec.state1LeftCount as number;
    const n2 = spec.state2LeftCount as number;
    const omega1 = nCr(N, n1);
    const omega2 = nCr(N, n2);
    const totalMicrostates = Math.pow(2, N);
    const entropyState1InKb = Math.log(omega1);
    const entropyState2InKb = Math.log(omega2);
    const deltaEntropyInKb = entropyState2InKb - entropyState1InKb;
    const entropyState1JK = IB_BOLTZMANN_KB * entropyState1InKb;
    const entropyState2JK = IB_BOLTZMANN_KB * entropyState2InKb;
    const deltaEntropyJK = entropyState2JK - entropyState1JK;
    const probState1 = omega1 / totalMicrostates;
    const probState2 = omega2 / totalMicrostates;
    const maxMicrostates = nCr(N, Math.floor(N / 2));

    Object.assign(quantities, {
      microstatesState1: omega1,
      microstatesState2: omega2,
      totalMicrostates,
      entropyState1InKb,
      entropyState2InKb,
      deltaEntropyInKb,
      entropyState1JK,
      entropyState2JK,
      deltaEntropyJK,
      probState1,
      probState2,
      maxMicrostates,
    });
    publicNumbers.push(N, n1, N - n1, n2, N - n2);
    publicLabels.push(`N = ${N}`, `(${n1}, ${N - n1})`, `(${n2}, ${N - n2})`);
  } else {
    const th = spec.hotTempK as number;
    const tc = spec.coldTempK as number;
    const Q = spec.heatTransferJ as number;
    const W = isFiniteNum(spec.gasWorkByGasJ) ? spec.gasWorkByGasJ : 0;

    const deltaSHotJK = -Q / th;
    const deltaSColdJK = Q / tc;
    const deltaSUniverseJK = deltaSColdJK + deltaSHotJK;
    const carnotEfficiency = 1 - tc / th;
    const carnotEfficiencyPct = carnotEfficiency * 100;
    const maxWorkFromHotQJ = Q * carnotEfficiency;
    const minRejectedHeatJ = Q * (tc / th);
    // Strictly Clausius convention: Q = deltaU + W (W > 0 work done BY gas)
    const firstLawDeltaUJ = Q - W;

    Object.assign(quantities, {
      deltaSHotJK,
      deltaSColdJK,
      deltaSUniverseJK,
      carnotEfficiency,
      carnotEfficiencyPct,
      maxWorkFromHotQJ,
      minRejectedHeatJ,
      firstLawDeltaUJ,
    });
    publicNumbers.push(th, tc, Q);
    if (isFiniteNum(spec.gasWorkByGasJ)) publicNumbers.push(W);
    publicLabels.push(
      `${fmtSvgNum(th, 3)} K`,
      `${fmtSvgNum(tc, 3)} K`,
      `Q = ${fmtSvgNum(Q, 3)} J`,
    );
  }

  return {
    solverId:
      "sixthphysics/ib-core-ab-tools/b4-entropy-microstates-second-law/1.0.0",
    quantities,
    publicNumbers,
    publicLabels,
  };
}

function drawChamberDots(
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  count: number,
  color: string,
): string {
  const cols = Math.max(2, Math.ceil(Math.sqrt(Math.max(count, 1) * 1.2)));
  const rows = Math.max(1, Math.ceil(Math.max(count, 1) / cols));
  const dx = boxW / (cols + 1);
  const dy = boxH / (rows + 1);
  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    parts.push(
      `<circle cx="${fc(boxX + (c + 1) * dx)}" cy="${fc(boxY + (r + 1) * dy)}" r="5.5" fill="${color}" stroke="${PALETTE.ink}" stroke-width="1"/>`,
    );
  }
  return parts.join("\n");
}

function renderB4EntropySvg(
  spec: Record<string, unknown>,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const defs = [
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "combinatorial-microstates") {
    const N = spec.totalParticlesN as number;
    const n1 = spec.state1LeftCount as number;
    const n2 = spec.state2LeftCount as number;
    const label = isNonEmptyStr(spec.modelLabel)
      ? spec.modelLabel.trim()
      : "Two-Chamber Gas Particles";
    const publicNumbers = [N, n1, N - n1, n2, N - n2];
    const publicLabels = [
      `N = ${N}`,
      `Left: ${n1}`,
      `Right: ${N - n1}`,
      `Left: ${n2}`,
      `Right: ${N - n2}`,
    ];

    const body = [
      svgText(
        24,
        28,
        `Statistical Entropy S = kB ln Ω — ${label} (N = ${N} Distinguishable Units)`,
        { size: 12.2, weight: 700 },
      ),
      // Macrostate 1 box
      `<rect x="36" y="64" width="236" height="190" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
      `<line x1="154" y1="64" x2="154" y2="254" stroke="${PALETTE.slate}" stroke-width="1.6" stroke-dasharray="5,4"/>`,
      svgText(154, 54, `Macrostate 1: (${n1} left, ${N - n1} right)`, {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.blue,
      }),
      drawChamberDots(42, 74, 108, 168, n1, PALETTE.blue),
      drawChamberDots(158, 74, 108, 168, N - n1, PALETTE.amber),
      svgText(95, 272, `Left: ${n1}`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.blue,
      }),
      svgText(213, 272, `Right: ${N - n1}`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.amber,
      }),
      // Evolution arrow
      `<line x1="286" y1="158" x2="352" y2="158" stroke="${PALETTE.teal}" stroke-width="3" marker-end="url(#arr-teal)"/>`,
      svgText(319, 144, "Spontaneous", {
        size: 9.5,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.teal,
      }),
      svgText(319, 178, "isolated", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      svgText(319, 190, "evolution", {
        size: 9.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
      // Macrostate 2 box
      `<rect x="368" y="64" width="236" height="190" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      `<line x1="486" y1="64" x2="486" y2="254" stroke="${PALETTE.teal}" stroke-width="1.6" stroke-dasharray="5,4"/>`,
      svgText(486, 54, `Macrostate 2: (${n2} left, ${N - n2} right)`, {
        size: 11,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.teal,
      }),
      drawChamberDots(374, 74, 108, 168, n2, PALETTE.blue),
      drawChamberDots(490, 74, 108, 168, N - n2, PALETTE.amber),
      svgText(427, 272, `Left: ${n2}`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.blue,
      }),
      svgText(545, 272, `Right: ${N - n2}`, {
        size: 10,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.amber,
      }),
      // Bottom formula note
      `<rect x="36" y="294" width="568" height="44" rx="6" fill="#ffffff" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
      svgMarkupText(
        320,
        321,
        `Equally probable microstates: Ω = N! / [n!(N − n)!]   |   S = k${subT("B")} ln Ω`,
        { size: 11, anchor: "middle", weight: 600, fill: PALETTE.slate },
      ),
    ].join("\n");

    return {
      visualFamily: "ib-b4-entropy-microstates-second-law",
      svgMarkup: svgWrap(
        "Discrete combinatorial microstate occupancy diagram for Boltzmann entropy",
        defs,
        body,
      ),
      rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Two-reservoir heat-flow schematic
  const th = spec.hotTempK as number;
  const tc = spec.coldTempK as number;
  const Q = spec.heatTransferJ as number;
  const publicNumbers = [th, tc, Q];
  const publicLabels = [
    `${fmtSvgNum(th, 3)} K`,
    `${fmtSvgNum(tc, 3)} K`,
    `Q = ${fmtSvgNum(Q, 3)} J`,
  ];

  const body = [
    svgText(
      24,
      28,
      "Two-Reservoir Irreversible Heat Transfer & Entropy Change (IB HL B.4)",
      { size: 12.5, weight: 700 },
    ),
    // Isolated system outer dashed box
    `<rect x="52" y="48" width="388" height="278" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.slate}" stroke-width="2" stroke-dasharray="7,5"/>`,
    svgText(68, 68, "Isolated System Boundary (no mass or energy crosses)", {
      size: 10,
      weight: 700,
      fill: PALETTE.muted,
    }),
    // Hot reservoir
    `<rect x="114" y="84" width="264" height="62" rx="8" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="2"/>`,
    svgMarkupText(246, 110, `Hot Thermal Reservoir T${subT("H")}`, {
      size: 11.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.red,
    }),
    svgText(246, 132, `${fmtSvgNum(th, 3)} K`, {
      size: 13,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.red,
    }),
    // Conducting bridge & heat flow Q
    `<rect x="218" y="146" width="56" height="92" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.6"/>`,
    `<line x1="246" y1="154" x2="246" y2="230" stroke="${PALETTE.red}" stroke-width="3.2" marker-end="url(#arr-red)"/>`,
    svgText(288, 190, `Heat transfer`, {
      size: 10.5,
      weight: 700,
      fill: PALETTE.red,
    }),
    svgText(288, 206, `Q = ${fmtSvgNum(Q, 3)} J`, {
      size: 11,
      weight: 700,
      fill: PALETTE.ink,
    }),
    // Cold reservoir
    `<rect x="114" y="238" width="264" height="62" rx="8" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
    svgMarkupText(246, 264, `Cold Thermal Reservoir T${subT("C")}`, {
      size: 11.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.blue,
    }),
    svgText(246, 286, `${fmtSvgNum(tc, 3)} K`, {
      size: 13,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.blue,
    }),
    // Right convention summary card
    `<rect x="458" y="48" width="160" height="278" rx="8" fill="#ffffff" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(470, 74, "IB B.4 Conventions", { size: 11, weight: 700 }),
    svgText(470, 102, "Macroscopic entropy:", {
      size: 9.5,
      weight: 700,
      fill: PALETTE.teal,
    }),
    svgText(470, 118, "ΔS = ΔQ / T", { size: 10.5, weight: 600 }),
    svgText(470, 148, "Second Law:", {
      size: 9.5,
      weight: 700,
      fill: PALETTE.blue,
    }),
    svgMarkupText(470, 164, `ΔS${subT("univ")} ≥ 0`, {
      size: 10.5,
      weight: 600,
    }),
    svgText(470, 180, "(> 0 if irreversible)", {
      size: 9.5,
      fill: PALETTE.muted,
    }),
    svgText(470, 212, "Clausius First Law:", {
      size: 9.5,
      weight: 700,
      fill: PALETTE.amber,
    }),
    svgText(470, 228, "Q = ΔU + W", { size: 10.5, weight: 600 }),
    svgText(470, 244, "W > 0: work done", {
      size: 9.5,
      fill: PALETTE.muted,
    }),
    svgText(470, 258, "BY the gas", {
      size: 9.5,
      weight: 700,
      fill: PALETTE.slate,
    }),
    svgText(470, 288, "Carnot limit:", {
      size: 9.5,
      weight: 700,
      fill: PALETTE.red,
    }),
    svgMarkupText(470, 304, `η = 1 − T${subT("C")}/T${subT("H")}`, {
      size: 10.5,
      weight: 600,
    }),
  ].join("\n");

  return {
    visualFamily: "ib-b4-entropy-microstates-second-law",
    svgMarkup: svgWrap(
      "Two-reservoir irreversible heat-flow and entropy diagram",
      defs,
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const b4EntropyPlugin: DomainKindPlugin = {
  domain: "thermal",
  kind: "ib-b4-entropy-microstates-second-law",
  summary:
    "IB Physics 2025 HL B.4 Thermodynamics: Boltzmann statistical entropy S = k_B ln Ω, macroscopic ΔS = ΔQ/T two-reservoir transfer, Clausius/Kelvin-Planck second law, and Clausius Q = ΔU + W.",
  requiredFields: b4Fields,
  optionalFields: b4OptionalFields,
  physicalConstraints: [
    "Clausius convention Q = deltaU + W with W > 0 work done BY gas",
    "Delta S_universe > 0 for irreversible spontaneous heat transfer from T_H > T_C",
  ],
  probeSpecs: [
    {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 10,
      state1LeftCount: 9,
      state2LeftCount: 5,
      modelLabel: "Two-Chamber Gas Particles",
    },
    {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "two-reservoir-heat-flow",
      hotTempK: 600,
      coldTempK: 300,
      heatTransferJ: 4800,
      gasWorkByGasJ: 1200,
    },
    {
      kind: "ib-b4-entropy-microstates-second-law",
      mode: "combinatorial-microstates",
      totalParticlesN: 12,
      state1LeftCount: 10,
      state2LeftCount: 6,
      modelLabel: "Twelve-Coin Combinatorial Model",
    },
  ],
  validate: validateB4Entropy,
  solve: solveB4Entropy,
  renderSvg: renderB4EntropySvg,
};

/* ========================================================================== */
/*  5. ib-a5-minkowski-events-galilean (IB A.5 HL, quantum-nuclear)           */
/* ========================================================================== */

const a5Fields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-a5-minkowski-events-galilean"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: [
      "minkowski-simultaneity",
      "calibration-hyperbola",
      "galilean-vs-lorentz",
    ],
  },
  { name: "beta", type: "number", bounds: "0.10 <= v/c <= 0.90" },
  { name: "event1X", type: "number", unit: "ls", bounds: "-6 <= x1 <= 8" },
  { name: "event1Ct", type: "number", unit: "ls", bounds: "0 <= ct1 <= 8" },
];

const a5OptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "event2X", type: "number", unit: "ls", bounds: "-6 <= x2 <= 8" },
  { name: "event2Ct", type: "number", unit: "ls", bounds: "0 <= ct2 <= 8" },
  { name: "calibrationS0", type: "number", unit: "ls", bounds: "1 <= s0 <= 5" },
  {
    name: "particleSpeedBeta",
    type: "number",
    bounds: "-0.95 <= u/c <= 0.95",
  },
  { name: "unitLabel", type: "string", enumValues: ["ls", "km", "m"] },
];

function validateA5Minkowski(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-a5-minkowski-events-galilean") {
    issues.push('kind must be "ib-a5-minkowski-events-galilean"');
  }
  if (
    spec.mode !== "minkowski-simultaneity" &&
    spec.mode !== "calibration-hyperbola" &&
    spec.mode !== "galilean-vs-lorentz"
  ) {
    issues.push(
      'mode must be "minkowski-simultaneity", "calibration-hyperbola", or "galilean-vs-lorentz"',
    );
  }
  if (!isPosNum(spec.beta) || spec.beta < 0.1 || spec.beta > 0.9) {
    issues.push("beta (v/c) must be in [0.10, 0.90]");
  }
  if (!isFiniteNum(spec.event1X) || spec.event1X < -6 || spec.event1X > 8) {
    issues.push("event1X must be in [-6, 8]");
  }
  if (!isNonNegNum(spec.event1Ct) || spec.event1Ct > 8) {
    issues.push("event1Ct must be in [0, 8]");
  }
  if (
    spec.calibrationS0 !== undefined &&
    (!isPosNum(spec.calibrationS0) ||
      spec.calibrationS0 < 1 ||
      spec.calibrationS0 > 5)
  ) {
    issues.push("calibrationS0 must be in [1, 5]");
  }
  if (
    spec.particleSpeedBeta !== undefined &&
    (!isFiniteNum(spec.particleSpeedBeta) ||
      Math.abs(spec.particleSpeedBeta) > 0.95)
  ) {
    issues.push("particleSpeedBeta must be in [-0.95, 0.95]");
  }
  return { valid: issues.length === 0, issues };
}

function solveA5Minkowski(spec: Record<string, unknown>): DomainSolveOutput {
  const beta = spec.beta as number;
  const x1 = spec.event1X as number;
  const ct1 = spec.event1Ct as number;
  const x2 = isFiniteNum(spec.event2X) ? spec.event2X : x1 + 4;
  const ct2 = isFiniteNum(spec.event2Ct) ? spec.event2Ct : ct1;
  const s0 = isPosNum(spec.calibrationS0) ? spec.calibrationS0 : 2.0;
  const uBeta = isFiniteNum(spec.particleSpeedBeta)
    ? spec.particleSpeedBeta
    : 0.85;

  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const axisAngleDeg = (Math.atan(beta) * 180) / Math.PI;
  const speedMS = beta * IB_SPEED_C;

  const event1XPrime = gamma * (x1 - beta * ct1);
  const event1CtPrime = gamma * (ct1 - beta * x1);
  const event1GalileanXPrime = x1 - beta * ct1;
  const event1IntervalSq = ct1 * ct1 - x1 * x1;
  const event1ProperTimeLs = Math.sqrt(Math.abs(event1IntervalSq));

  const event2XPrime = gamma * (x2 - beta * ct2);
  const event2CtPrime = gamma * (ct2 - beta * x2);
  const deltaCtPrime = event2CtPrime - event1CtPrime;
  const deltaXPrime = event2XPrime - event1XPrime;
  const pairIntervalSq = (ct2 - ct1) * (ct2 - ct1) - (x2 - x1) * (x2 - x1);
  const pairInvariantMag = Math.sqrt(Math.abs(pairIntervalSq));

  const ctPrimeTickCtCoord = gamma * s0;
  const ctPrimeTickXCoord = gamma * beta * s0;
  const primedAxisStretchFactor = Math.sqrt(
    (1 + beta * beta) / (1 - beta * beta),
  );

  const galileanUPrimeBeta = uBeta - beta;
  const lorentzUPrimeBeta = (uBeta - beta) / (1 - uBeta * beta);
  const lorentzApproachBeta = (uBeta + beta) / (1 + uBeta * beta);

  const simultaneityOrderAnchor =
    Math.abs(deltaCtPrime) < 1e-6
      ? "events A and B are simultaneous in frame S prime because both lie on the same line parallel to the x prime axis"
      : deltaCtPrime < 0
        ? "event B occurs before event A in frame S prime because its line of simultaneity parallel to the tilted x prime axis intersects the ct prime axis lower than event A"
        : "event A occurs before event B in frame S prime because its line of simultaneity parallel to the tilted x prime axis intersects the ct prime axis lower than event B";

  const quantities: VerifiedQuantityMap = {
    beta,
    speedMS,
    gamma,
    axisAngleDeg,
    event1XPrime,
    event1CtPrime,
    event1GalileanXPrime,
    event1IntervalSq,
    event1ProperTimeLs,
    event2XPrime,
    event2CtPrime,
    deltaCtPrime,
    deltaXPrime,
    pairIntervalSq,
    pairInvariantMag,
    ctPrimeTickCtCoord,
    ctPrimeTickXCoord,
    primedAxisStretchFactor,
    galileanUPrimeBeta,
    lorentzUPrimeBeta,
    lorentzApproachBeta,
    simultaneityOrderAnchor,
    einsteinPostulatesAnchor:
      "the laws of physics take the same form in all inertial reference frames and the speed of light in vacuum has the same constant value c for all inertial observers regardless of source or observer motion",
    galileanFailureAnchor:
      "Galilean velocity addition predicts that the measured speed of light depends on the observer's velocity, contradicting Einstein's second postulate that c is invariant",
    calibrationHyperbolaAnchor:
      "the unit tick marks on the tilted ct prime and x prime axes are spaced further apart on the diagram than on the orthogonal ct and x axes, located where the invariant hyperbolae ct squared minus x squared equals plus or minus s squared intersect the primed axes",
    spacetimeIntervalInvarianceAnchor:
      "although observers in relative motion disagree on separate spatial separations and time intervals, every inertial observer calculates the exact same invariant spacetime interval",
    lightConeCausalityAnchor:
      "the forty-five degree worldline of a light pulse bisects both the unprimed and primed axes, demonstrating that the speed of light is invariant and restricting causal signals within the light cone",
  };

  return {
    solverId:
      "sixthphysics/ib-core-ab-tools/a5-minkowski-events-galilean/1.0.0",
    quantities,
    publicNumbers: [beta, x1, ct1, x2, ct2, s0],
    publicLabels: [`v = ${fmtSvgNum(beta, 2)}c`],
  };
}

function renderA5MinkowskiSvg(
  spec: Record<string, unknown>,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const beta = spec.beta as number;
  const x1 = spec.event1X as number;
  const ct1 = spec.event1Ct as number;
  const hasEvent2 =
    isFiniteNum(spec.event2X) && isFiniteNum(spec.event2Ct);
  const x2 = hasEvent2 ? (spec.event2X as number) : x1;
  const ct2 = hasEvent2 ? (spec.event2Ct as number) : ct1;
  const s0 = isPosNum(spec.calibrationS0) ? spec.calibrationS0 : 2.0;
  const unit = isNonEmptyStr(spec.unitLabel) ? spec.unitLabel.trim() : "ls";

  // Strictly 1:1 coordinate plot so 45 deg light cone & tan(theta) = beta are exact!
  const minX = -2;
  const maxX = 8;
  const minCt = -1;
  const maxCt = 8;
  const pxPerUnit = 30;
  const originX = 112; // x = 0 at pixel 112 -> [-2, 8] spans [52, 352]
  const originY = 296; // ct = 0 at pixel 296 -> [-1, 8] spans [326, 56]

  const toPxX = (x: number) => originX + x * pxPerUnit;
  const toPxY = (ct: number) => originY - ct * pxPerUnit;

  const publicNumbers: number[] = [beta, x1, ct1, s0];
  const publicLabels: string[] = [`v = ${fmtSvgNum(beta, 2)}c`];
  if (hasEvent2) publicNumbers.push(x2, ct2);

  const defs = [
    arrowMarkerDef("arr-ink", PALETTE.ink),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-amber", PALETTE.amber),
  ].join("");

  const gridLines: string[] = [];
  for (let gx = minX; gx <= maxX; gx += 2) {
    const px = toPxX(gx);
    gridLines.push(
      `<line x1="${fc(px)}" y1="${fc(toPxY(maxCt))}" x2="${fc(px)}" y2="${fc(toPxY(minCt))}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    );
    if (gx !== 0) {
      publicNumbers.push(gx);
      publicLabels.push(fmtAxisTick(gx));
      gridLines.push(
        svgText(px, originY + 14, fmtAxisTick(gx), {
          size: 9.5,
          anchor: "middle",
          fill: PALETTE.muted,
        }),
      );
    }
  }
  for (let gct = 0; gct <= maxCt; gct += 2) {
    const py = toPxY(gct);
    gridLines.push(
      `<line x1="${fc(toPxX(minX))}" y1="${fc(py)}" x2="${fc(toPxX(maxX))}" y2="${fc(py)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    );
    if (gct !== 0) {
      publicNumbers.push(gct);
      publicLabels.push(fmtAxisTick(gct));
      gridLines.push(
        svgText(originX - 8, py + 3.5, fmtAxisTick(gct), {
          size: 9.5,
          anchor: "end",
          fill: PALETTE.muted,
        }),
      );
    }
  }

  // Tilted ct' axis: x = beta * ct
  const ctPrimeMaxCt = Math.min(maxCt, maxX / beta);
  const ctPrimeMinCt = Math.max(minCt, minX / beta);
  // Tilted x' axis: ct = beta * x
  const xPrimeMaxX = Math.min(maxX, maxCt / beta);
  const xPrimeMinX = Math.max(minX, minCt / beta);

  // Invariant calibration hyperbolae: (ct)^2 - x^2 = +s0^2 and x^2 - (ct)^2 = +s0^2
  const timelikePts: [number, number][] = [];
  const xMaxHyper = Math.sqrt(Math.max(0, maxCt * maxCt - s0 * s0));
  for (let i = -24; i <= 36; i += 1) {
    const hx = (i / 36) * Math.min(maxX, xMaxHyper);
    if (hx < minX || hx > maxX) continue;
    const hct = Math.sqrt(s0 * s0 + hx * hx);
    if (hct <= maxCt) timelikePts.push([toPxX(hx), toPxY(hct)]);
  }

  const spacelikePts: [number, number][] = [];
  const ctMaxHyper = Math.sqrt(Math.max(0, maxX * maxX - s0 * s0));
  for (let i = -8; i <= 36; i += 1) {
    const hct = (i / 36) * Math.min(maxCt, ctMaxHyper);
    if (hct < minCt || hct > maxCt) continue;
    const hx = Math.sqrt(s0 * s0 + hct * hct);
    if (hx <= maxX) spacelikePts.push([toPxX(hx), toPxY(hct)]);
  }

  // Hyperbola calibration intersection ticks on ct' and x'
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const tickCtX = gamma * beta * s0;
  const tickCtY = gamma * s0;
  const tickXX = gamma * s0;
  const tickXY = gamma * beta * s0;

  // Dashed simultaneity lines parallel to x' through Event A (and Event B if present)
  // Line through (xe, cte) with slope beta: ct = cte + beta * (x - xe)
  const simLineSvg = (xe: number, cte: number, color: string): string => {
    const xStart = 0;
    const ctStart = cte + beta * (xStart - xe);
    const xStop = Math.min(maxX, xe + 1.2);
    const ctStop = cte + beta * (xStop - xe);
    // Clip y within [minCt, maxCt]
    if (ctStart < minCt || ctStart > maxCt) {
      return `<line x1="${fc(toPxX(Math.max(minX, xe - 2.5)))}" y1="${fc(toPxY(cte + beta * (Math.max(minX, xe - 2.5) - xe)))}" x2="${fc(toPxX(xStop))}" y2="${fc(toPxY(ctStop))}" stroke="${color}" stroke-width="1.5" stroke-dasharray="5,3"/>`;
    }
    return `<line x1="${fc(toPxX(xStart))}" y1="${fc(toPxY(ctStart))}" x2="${fc(toPxX(xStop))}" y2="${fc(toPxY(ctStop))}" stroke="${color}" stroke-width="1.5" stroke-dasharray="5,3"/>`;
  };

  const eventsSvg: string[] = [];
  if (x1 >= minX && x1 <= maxX && ct1 >= minCt && ct1 <= maxCt) {
    eventsSvg.push(simLineSvg(x1, ct1, PALETTE.green));
    eventsSvg.push(
      `<circle cx="${fc(toPxX(x1))}" cy="${fc(toPxY(ct1))}" r="5" fill="${PALETTE.red}" stroke="#ffffff" stroke-width="1.4"/>`,
      svgText(toPxX(x1) + 8, toPxY(ct1) - 6, "Event A", {
        size: 10,
        weight: 700,
        fill: PALETTE.red,
      }),
    );
  }
  if (
    hasEvent2 &&
    x2 >= minX &&
    x2 <= maxX &&
    ct2 >= minCt &&
    ct2 <= maxCt
  ) {
    eventsSvg.push(simLineSvg(x2, ct2, PALETTE.teal));
    eventsSvg.push(
      `<circle cx="${fc(toPxX(x2))}" cy="${fc(toPxY(ct2))}" r="5" fill="${PALETTE.teal}" stroke="#ffffff" stroke-width="1.4"/>`,
      svgText(toPxX(x2) + 8, toPxY(ct2) - 6, "Event B", {
        size: 10,
        weight: 700,
        fill: PALETTE.teal,
      }),
    );
  }

  const modeSubtitle =
    mode === "calibration-hyperbola"
      ? "Invariant Hyperbolae Calibrate Primed Axes"
      : mode === "galilean-vs-lorentz"
        ? "Inertial Frames S & S′ Worldline Geometry"
        : "Relativity of Simultaneity & Calibration Hyperbolae";

  const body = [
    svgText(24, 24, `Minkowski Spacetime Diagram (1:1 Scale) — ${modeSubtitle}`, {
      size: 12.2,
      weight: 700,
    }),
    // Grid
    ...gridLines,
    // 45 degree light cone (exact 1:1!)
    `<line x1="${fc(toPxX(0))}" y1="${fc(toPxY(0))}" x2="${fc(toPxX(maxCt))}" y2="${fc(toPxY(maxCt))}" stroke="${PALETTE.amber}" stroke-width="1.8" stroke-dasharray="6,4"/>`,
    `<line x1="${fc(toPxX(0))}" y1="${fc(toPxY(0))}" x2="${fc(toPxX(minX))}" y2="${fc(toPxY(-minX))}" stroke="${PALETTE.amber}" stroke-width="1.8" stroke-dasharray="6,4"/>`,
    svgText(toPxX(6.2) + 4, toPxY(6.2) - 4, "Light cone (45°)", {
      size: 9.2,
      fill: PALETTE.amber,
      weight: 700,
    }),
    // Invariant calibration hyperbolae
    timelikePts.length > 1
      ? `<path d="${polylinePath(timelikePts)}" fill="none" stroke="${PALETTE.violet}" stroke-width="1.8"/>`
      : "",
    spacelikePts.length > 1
      ? `<path d="${polylinePath(spacelikePts)}" fill="none" stroke="${PALETTE.violet}" stroke-width="1.8"/>`
      : "",
    // Orthogonal S axes
    `<line x1="${fc(toPxX(minX))}" y1="${originY}" x2="${fc(toPxX(maxX) + 12)}" y2="${originY}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#arr-ink)"/>`,
    `<line x1="${originX}" y1="${fc(toPxY(minCt))}" x2="${originX}" y2="${fc(toPxY(maxCt) - 10)}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#arr-ink)"/>`,
    svgText(toPxX(maxX) + 14, originY + 4, `x (${unit})`, {
      size: 10.5,
      weight: 700,
    }),
    svgText(originX, toPxY(maxCt) - 16, `ct (${unit})`, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
    }),
    // Tilted S' axes (ct' and x')
    `<line x1="${fc(toPxX(beta * ctPrimeMinCt))}" y1="${fc(toPxY(ctPrimeMinCt))}" x2="${fc(toPxX(beta * ctPrimeMaxCt))}" y2="${fc(toPxY(ctPrimeMaxCt))}" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#arr-blue)"/>`,
    `<line x1="${fc(toPxX(xPrimeMinX))}" y1="${fc(toPxY(beta * xPrimeMinX))}" x2="${fc(toPxX(xPrimeMaxX))}" y2="${fc(toPxY(beta * xPrimeMaxX))}" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#arr-blue)"/>`,
    svgText(toPxX(beta * ctPrimeMaxCt) + 6, toPxY(ctPrimeMaxCt) + 4, "ct′", {
      size: 11,
      weight: 700,
      fill: PALETTE.blue,
    }),
    svgText(toPxX(xPrimeMaxX) + 6, toPxY(beta * xPrimeMaxX) + 4, "x′", {
      size: 11,
      weight: 700,
      fill: PALETTE.blue,
    }),
    // Angle arc between ct and ct'
    `<path d="M ${originX} ${originY - 58} A 58 58 0 0 1 ${fc(originX + 58 * Math.sin(Math.atan(beta)))} ${fc(originY - 58 * Math.cos(Math.atan(beta)))}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.5"/>`,
    svgText(originX + 16, originY - 64, "θ", {
      size: 10.5,
      weight: 700,
      fill: PALETTE.blue,
      italic: true,
    }),
    // Calibration hyperbola tick intersections on ct' and x'
    tickCtX <= maxX && tickCtY <= maxCt
      ? `<circle cx="${fc(toPxX(tickCtX))}" cy="${fc(toPxY(tickCtY))}" r="4" fill="${PALETTE.violet}"/>`
      : "",
    tickXX <= maxX && tickXY <= maxCt
      ? `<circle cx="${fc(toPxX(tickXX))}" cy="${fc(toPxY(tickXY))}" r="4" fill="${PALETTE.violet}"/>`
      : "",
    // Events and simultaneity lines
    ...eventsSvg,
    // Right legend & public givens panel
    `<rect x="394" y="46" width="224" height="292" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(408, 68, "Spacetime Diagram Legend", { size: 11, weight: 700 }),
    `<line x1="408" y1="88" x2="436" y2="88" stroke="${PALETTE.blue}" stroke-width="2.2"/>`,
    svgText(444, 92, `Primed axes ct′, x′ (v = ${fmtSvgNum(beta, 2)}c)`, {
      size: 9.8,
      fill: PALETTE.blue,
      weight: 600,
    }),
    `<line x1="408" y1="112" x2="436" y2="112" stroke="${PALETTE.amber}" stroke-width="1.8" stroke-dasharray="5,3"/>`,
    svgText(444, 116, "Light cone (ct = ±x)", {
      size: 9.8,
      fill: PALETTE.amber,
      weight: 600,
    }),
    `<line x1="408" y1="136" x2="436" y2="136" stroke="${PALETTE.violet}" stroke-width="1.8"/>`,
    svgText(444, 140, `Hyperbolae (ct)² − x² = ±s₀²`, {
      size: 9.5,
      fill: PALETTE.violet,
      weight: 600,
    }),
    svgText(444, 154, `(calibration s₀ = ${fmtSvgNum(s0, 3)} ${unit})`, {
      size: 9.2,
      fill: PALETTE.muted,
    }),
    `<line x1="408" y1="176" x2="436" y2="176" stroke="${PALETTE.green}" stroke-width="1.6" stroke-dasharray="4,3"/>`,
    svgText(444, 180, "Simultaneity lines (∥ x′)", {
      size: 9.8,
      fill: PALETTE.green,
      weight: 600,
    }),
    `<line x1="408" y1="198" x2="604" y2="198" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    svgText(408, 218, "Frame S Coordinates (Given)", {
      size: 10.5,
      weight: 700,
    }),
    svgText(
      408,
      238,
      `Event A: (${fmtSvgNum(x1, 3)} ${unit}, ${fmtSvgNum(ct1, 3)} ${unit})`,
      { size: 10, fill: PALETTE.red, weight: 600 },
    ),
    hasEvent2
      ? svgText(
          408,
          256,
          `Event B: (${fmtSvgNum(x2, 3)} ${unit}, ${fmtSvgNum(ct2, 3)} ${unit})`,
          { size: 10, fill: PALETTE.teal, weight: 600 },
        )
      : svgText(408, 256, "Origin O: (0, 0) shared", {
          size: 10,
          fill: PALETTE.muted,
        }),
    svgText(408, 286, "IB A.5 Relations:", {
      size: 10,
      weight: 700,
      fill: PALETTE.slate,
    }),
    svgText(408, 304, "tan θ = v / c", { size: 10, fill: PALETTE.slate }),
    svgText(408, 322, "(Δs)² = (cΔt)² − (Δx)²", {
      size: 10,
      fill: PALETTE.slate,
    }),
  ]
    .filter(Boolean)
    .join("\n");

  return {
    visualFamily: "ib-a5-minkowski-events-galilean",
    svgMarkup: svgWrap(
      "Minkowski spacetime diagram with light cone, primed axes, simultaneity lines, and invariant calibration hyperbolae",
      defs,
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const a5MinkowskiPlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "ib-a5-minkowski-events-galilean",
  summary:
    "IB Physics 2025 HL A.5 Galilean & special relativity: Galilean & Lorentz transforms, invariant spacetime interval, relativity of simultaneity, and 1:1 Minkowski diagrams with invariant calibration hyperbolae.",
  requiredFields: a5Fields,
  optionalFields: a5OptionalFields,
  physicalConstraints: [
    "0.10 <= beta = v/c <= 0.90",
    "1:1 ct vs x scale so light cone is strictly at 45 degrees",
    "invariant hyperbolae (ct)^2 - x^2 = +/- s0^2 calibrate primed ct' and x' ticks",
  ],
  probeSpecs: [
    {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "minkowski-simultaneity",
      beta: 0.6,
      event1X: 2.0,
      event1Ct: 4.0,
      event2X: 6.0,
      event2Ct: 4.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "calibration-hyperbola",
      beta: 0.8,
      event1X: 4.0,
      event1Ct: 5.0,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
    {
      kind: "ib-a5-minkowski-events-galilean",
      mode: "galilean-vs-lorentz",
      beta: 0.6,
      event1X: 5.0,
      event1Ct: 4.0,
      particleSpeedBeta: 0.9,
      calibrationS0: 2.0,
      unitLabel: "ls",
    },
  ],
  validate: validateA5Minkowski,
  solve: solveA5Minkowski,
  renderSvg: renderA5MinkowskiSvg,
};

/* ========================================================================== */
/*  6. ib-tools-paper1b-experiment-suite (IB Tools 1-3 Paper 1B, graphs SL)   */
/* ========================================================================== */

interface Paper1bPoint {
  readonly x: number;
  readonly y: number;
  readonly dy: number;
  readonly isOutlier?: boolean;
}

const toolsFields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["ib-tools-paper1b-experiment-suite"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: [
      "error-bars-max-min-lines",
      "log-linearization",
      "tool2-sensor-and-nonsi",
    ],
  },
  { name: "xLabel", type: "string" },
  { name: "yLabel", type: "string" },
  {
    name: "points",
    type: "array<{x,y,dy,isOutlier?}>",
    bounds: "4 <= length <= 7, >= 3 non-outliers with strictly increasing x",
  },
];

const toolsOptionalFields: readonly DomainKindFieldSpec[] = [
  {
    name: "linearizationType",
    type: "string",
    enumValues: ["power-log-log", "exp-semi-log"],
  },
  { name: "valueA", type: "number" },
  { name: "uncA", type: "number" },
  { name: "valueB", type: "number" },
  { name: "uncB", type: "number" },
  { name: "powerB", type: "number" },
  { name: "nonSiValue", type: "number" },
  {
    name: "nonSiUnit",
    type: "string",
    enumValues: ["eV", "MeV", "ly", "pc"],
  },
  { name: "sensorRateHz", type: "number" },
  { name: "experimentContext", type: "string" },
];

function parsePoints(raw: unknown): Paper1bPoint[] | undefined {
  if (!Array.isArray(raw) || raw.length < 4 || raw.length > 7) return undefined;
  const pts: Paper1bPoint[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") return undefined;
    const rec = item as Record<string, unknown>;
    if (!isFiniteNum(rec.x) || !isFiniteNum(rec.y) || !isPosNum(rec.dy)) {
      return undefined;
    }
    pts.push({
      x: rec.x,
      y: rec.y,
      dy: rec.dy,
      ...(rec.isOutlier === true ? { isOutlier: true } : {}),
    });
  }
  return pts;
}

function computeLinearAndExtremes(validPts: readonly Paper1bPoint[]): {
  bestGradient: number;
  bestIntercept: number;
  maxGradient: number;
  minGradient: number;
  maxLineIntercept: number;
  minLineIntercept: number;
  gradientUncertainty: number;
  gradientPctUncertainty: number;
  yInterceptUncertainty: number;
  extremesInsideAllBars: boolean;
} {
  const n = validPts.length;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (const p of validPts) {
    sumX += p.x;
    sumY += p.y;
    sumXX += p.x * p.x;
    sumXY += p.x * p.y;
  }
  const denom = n * sumXX - sumX * sumX;
  const bestGradient = (n * sumXY - sumX * sumY) / denom;
  const bestIntercept = (sumY - bestGradient * sumX) / n;

  const first = validPts[0];
  const last = validPts[n - 1];
  const dxSpan = last.x - first.x;
  const maxGradient = (last.y + last.dy - (first.y - first.dy)) / dxSpan;
  const minGradient = (last.y - last.dy - (first.y + first.dy)) / dxSpan;
  const maxLineIntercept = first.y - first.dy - maxGradient * first.x;
  const minLineIntercept = first.y + first.dy - minGradient * first.x;
  const gradientUncertainty = Math.abs(maxGradient - minGradient) / 2;
  const gradientPctUncertainty =
    Math.abs(bestGradient) > 1e-12
      ? (gradientUncertainty / Math.abs(bestGradient)) * 100
      : 0;
  const yInterceptUncertainty =
    Math.abs(minLineIntercept - maxLineIntercept) / 2;

  const eps = 1e-6;
  const extremesInsideAllBars = validPts.every((p) => {
    const yMaxLine = maxGradient * p.x + maxLineIntercept;
    const yMinLine = minGradient * p.x + minLineIntercept;
    return (
      yMaxLine >= p.y - p.dy - eps &&
      yMaxLine <= p.y + p.dy + eps &&
      yMinLine >= p.y - p.dy - eps &&
      yMinLine <= p.y + p.dy + eps
    );
  });

  return {
    bestGradient,
    bestIntercept,
    maxGradient,
    minGradient,
    maxLineIntercept,
    minLineIntercept,
    gradientUncertainty,
    gradientPctUncertainty,
    yInterceptUncertainty,
    extremesInsideAllBars,
  };
}

function validateToolsPaper1b(
  spec: Record<string, unknown>,
): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-tools-paper1b-experiment-suite") {
    issues.push('kind must be "ib-tools-paper1b-experiment-suite"');
  }
  if (
    spec.mode !== "error-bars-max-min-lines" &&
    spec.mode !== "log-linearization" &&
    spec.mode !== "tool2-sensor-and-nonsi"
  ) {
    issues.push(
      'mode must be "error-bars-max-min-lines", "log-linearization", or "tool2-sensor-and-nonsi"',
    );
  }
  if (!isNonEmptyStr(spec.xLabel) || !isNonEmptyStr(spec.yLabel)) {
    issues.push("xLabel and yLabel must be non-empty strings");
  }
  const pts = parsePoints(spec.points);
  if (!pts) {
    issues.push("points must be an array of 4 to 7 {x, y, dy} points with dy > 0");
  } else {
    const validPts = pts.filter((p) => !p.isOutlier);
    if (validPts.length < 3) {
      issues.push("at least 3 non-outlier points are required");
    } else {
      for (let i = 1; i < validPts.length; i += 1) {
        if (validPts[i].x <= validPts[i - 1].x) {
          issues.push("non-outlier point x-values must be strictly increasing");
          break;
        }
      }
      if (issues.length === 0) {
        const fit = computeLinearAndExtremes(validPts);
        if (!fit.extremesInsideAllBars) {
          issues.push(
            "endpoint extreme gradient lines must pass within every non-outlier uncertainty bar",
          );
        }
      }
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveToolsPaper1b(spec: Record<string, unknown>): DomainSolveOutput {
  const pts = parsePoints(spec.points)!;
  const validPts = pts.filter((p) => !p.isOutlier);
  const fit = computeLinearAndExtremes(validPts);
  const outlierIdx = pts.findIndex((p) => p.isOutlier === true);

  const aVal = isPosNum(spec.valueA) ? spec.valueA : 4.0;
  const daVal = isPosNum(spec.uncA) ? spec.uncA : 0.1;
  const bVal = isPosNum(spec.valueB) ? spec.valueB : 2.0;
  const dbVal = isPosNum(spec.uncB) ? spec.uncB : 0.05;
  const pB = isFiniteNum(spec.powerB) ? spec.powerB : 2;
  const propagatedValue = aVal * Math.pow(bVal, pB);
  const propagatedFracUnc = daVal / aVal + Math.abs(pB) * (dbVal / bVal);
  const propagatedPctUnc = propagatedFracUnc * 100;
  const propagatedAbsUnc = propagatedValue * propagatedFracUnc;

  const nonSiVal = isPosNum(spec.nonSiValue) ? spec.nonSiValue : 5.0;
  const nonSiUnit = isNonEmptyStr(spec.nonSiUnit) ? spec.nonSiUnit : "eV";
  let convertedSiValue = nonSiVal * IB_ELEMENTARY_E;
  if (nonSiUnit === "MeV") convertedSiValue = nonSiVal * 1e6 * IB_ELEMENTARY_E;
  else if (nonSiUnit === "ly") convertedSiValue = nonSiVal * IB_LIGHT_YEAR_M;
  else if (nonSiUnit === "pc") convertedSiValue = nonSiVal * IB_PARSEC_M;

  const quantities: VerifiedQuantityMap = {
    bestGradient: fit.bestGradient,
    bestIntercept: fit.bestIntercept,
    maxGradient: fit.maxGradient,
    minGradient: fit.minGradient,
    maxLineIntercept: fit.maxLineIntercept,
    minLineIntercept: fit.minLineIntercept,
    gradientUncertainty: fit.gradientUncertainty,
    gradientPctUncertainty: fit.gradientPctUncertainty,
    yInterceptUncertainty: fit.yInterceptUncertainty,
    powerExponentN: fit.bestGradient,
    powerPrefactorK: Math.exp(fit.bestIntercept),
    expDecayConstant: -fit.bestGradient,
    propagatedValue,
    propagatedFracUnc,
    propagatedPctUnc,
    propagatedAbsUnc,
    convertedSiValue,
    outlierIndexOneBased: outlierIdx >= 0 ? outlierIdx + 1 : 0,
    systematicZeroErrorAnchor:
      "a non-zero vertical intercept on a linear graph expected to pass through the origin indicates a constant systematic zero error that shifts every reading equally without changing the gradient",
    randomVsSystematicAnchor:
      "random uncertainties scatter readings unpredictably around the trend line and are reduced by repeating and averaging trials, whereas systematic errors bias all readings in one direction and are not reduced by averaging",
    outlierJustificationAnchor:
      "an anomalous datum whose uncertainty bar lies clearly outside the linear trend of the remaining points should be circled and excluded from the best-fit gradient with an experimental justification rather than silently deleted",
    logLogLinearizationAnchor:
      "taking natural logarithms of a power law yields ln y equals n ln x plus ln k, giving a straight line whose gradient equals the exponent n and whose vertical intercept equals ln k",
    variableControlDesignAnchor:
      "only the independent variable is systematically changed while all other influencing quantities are kept constant as control variables so variations in the dependent variable are valid",
    tool2SensorSamplingAnchor:
      "using a calibrated digital sensor or high-frame-rate video tracker reduces human reaction-time random uncertainty and enables rapid sampling, while calibration removes constant systematic zero offset",
  };

  const publicNumbers: number[] = [];
  for (const p of pts) {
    publicNumbers.push(p.x, p.y, p.dy);
  }
  if (isPosNum(spec.valueA)) publicNumbers.push(spec.valueA);
  if (isPosNum(spec.uncA)) publicNumbers.push(spec.uncA);
  if (isPosNum(spec.valueB)) publicNumbers.push(spec.valueB);
  if (isPosNum(spec.uncB)) publicNumbers.push(spec.uncB);
  if (isPosNum(spec.nonSiValue)) publicNumbers.push(spec.nonSiValue);

  return {
    solverId:
      "sixthphysics/ib-core-ab-tools/tools-paper1b-experiment-suite/1.0.0",
    quantities,
    publicNumbers,
    publicLabels: [spec.xLabel as string, spec.yLabel as string],
  };
}

function renderToolsPaper1bSvg(
  spec: Record<string, unknown>,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const xLabel = spec.xLabel as string;
  const yLabel = spec.yLabel as string;
  const pts = parsePoints(spec.points)!;
  const validPts = pts.filter((p) => !p.isOutlier);
  const fit = computeLinearAndExtremes(validPts);
  const ctxTitle = isNonEmptyStr(spec.experimentContext)
    ? spec.experimentContext.trim()
    : "IB Paper 1B Graphical Uncertainty Analysis";

  const plotL = 74;
  const plotR = 446;
  const plotT = 50;
  const plotB = 294;
  const plotW = plotR - plotL;
  const plotH = plotB - plotT;

  const xs = pts.map((p) => p.x);
  const yLows = pts.map((p) => p.y - p.dy);
  const yHighs = pts.map((p) => p.y + p.dy);
  const xMinRaw = Math.min(0, ...xs);
  const xMaxRaw = Math.max(...xs);
  const yMinRaw = Math.min(0, ...yLows, fit.maxLineIntercept, fit.minLineIntercept);
  const yMaxRaw = Math.max(...yHighs);

  const xSpan = Math.max(xMaxRaw - xMinRaw, 1e-3);
  const ySpan = Math.max(yMaxRaw - yMinRaw, 1e-3);
  const xMin = xMinRaw === 0 ? 0 : xMinRaw - 0.08 * xSpan;
  const xMax = xMaxRaw + 0.1 * xSpan;
  const yMin = yMinRaw === 0 ? 0 : yMinRaw - 0.1 * ySpan;
  const yMax = yMaxRaw + 0.12 * ySpan;

  const toX = (x: number) => plotL + ((x - xMin) / (xMax - xMin)) * plotW;
  const toY = (y: number) => plotB - ((y - yMin) / (yMax - yMin)) * plotH;

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [xLabel, yLabel];

  // IB Gridded graph paper (major + minor divisions)
  const gridParts: string[] = [];
  const majorDivs = 5;
  for (let i = 0; i <= majorDivs * 2; i += 1) {
    const frac = i / (majorDivs * 2);
    const gx = plotL + frac * plotW;
    const gy = plotB - frac * plotH;
    const isMajor = i % 2 === 0;
    gridParts.push(
      `<line x1="${fc(gx)}" y1="${plotT}" x2="${fc(gx)}" y2="${plotB}" stroke="${isMajor ? PALETTE.grid : PALETTE.gridMinor}" stroke-width="${isMajor ? 1.1 : 0.7}"/>`,
      `<line x1="${plotL}" y1="${fc(gy)}" x2="${plotR}" y2="${fc(gy)}" stroke="${isMajor ? PALETTE.grid : PALETTE.gridMinor}" stroke-width="${isMajor ? 1.1 : 0.7}"/>`,
    );
    if (isMajor) {
      const xv = xMin + frac * (xMax - xMin);
      const yv = yMin + frac * (yMax - yMin);
      const xt = fmtAxisTick(xv);
      const yt = fmtAxisTick(yv);
      publicNumbers.push(Number(xv.toFixed(2)), Number(yv.toFixed(2)));
      publicLabels.push(xt, yt);
      gridParts.push(
        svgText(gx, plotB + 16, xt, {
          size: 9.5,
          anchor: "middle",
          fill: PALETTE.muted,
        }),
        svgText(plotL - 8, gy + 3.5, yt, {
          size: 9.5,
          anchor: "end",
          fill: PALETTE.muted,
        }),
      );
    }
  }

  // Clipped line helper over [xLine0, xLine1]
  const xLine0 = Math.max(xMin, Math.min(0, validPts[0].x));
  const xLine1 = validPts[validPts.length - 1].x;
  const clipLine = (m: number, c: number, color: string, dash?: string): string => {
    const samples: [number, number][] = [];
    for (let k = 0; k <= 30; k += 1) {
      const xx = xLine0 + ((xLine1 - xLine0) * k) / 30;
      const yy = m * xx + c;
      if (yy >= yMin && yy <= yMax) {
        samples.push([toX(xx), toY(yy)]);
      }
    }
    if (samples.length < 2) return "";
    const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
    return `<path d="${polylinePath(samples)}" fill="none" stroke="${color}" stroke-width="${dash ? 1.7 : 2.3}"${dashAttr}/>`;
  };

  // Points with I-shaped error bars & optional circled outlier
  const ptsSvg: string[] = [];
  let hasOutlier = false;
  for (const p of pts) {
    publicNumbers.push(p.x, p.y, p.dy);
    const px = toX(p.x);
    const py = toY(p.y);
    const pyTop = toY(Math.min(yMax, p.y + p.dy));
    const pyBot = toY(Math.max(yMin, p.y - p.dy));
    const col = p.isOutlier ? PALETTE.amber : PALETTE.ink;

    // I-shaped uncertainty bar
    ptsSvg.push(
      `<line x1="${fc(px)}" y1="${fc(pyTop)}" x2="${fc(px)}" y2="${fc(pyBot)}" stroke="${col}" stroke-width="1.5"/>`,
      `<line x1="${fc(px - 5)}" y1="${fc(pyTop)}" x2="${fc(px + 5)}" y2="${fc(pyTop)}" stroke="${col}" stroke-width="1.5"/>`,
      `<line x1="${fc(px - 5)}" y1="${fc(pyBot)}" x2="${fc(px + 5)}" y2="${fc(pyBot)}" stroke="${col}" stroke-width="1.5"/>`,
      // Cross marker
      `<line x1="${fc(px - 4)}" y1="${fc(py - 4)}" x2="${fc(px + 4)}" y2="${fc(py + 4)}" stroke="${col}" stroke-width="1.8"/>`,
      `<line x1="${fc(px - 4)}" y1="${fc(py + 4)}" x2="${fc(px + 4)}" y2="${fc(py - 4)}" stroke="${col}" stroke-width="1.8"/>`,
    );

    if (p.isOutlier) {
      hasOutlier = true;
      ptsSvg.push(
        `<circle cx="${fc(px)}" cy="${fc(py)}" r="12" fill="none" stroke="${PALETTE.amber}" stroke-width="1.8" stroke-dasharray="4,2"/>`,
        svgText(px + 14, py - 6, "Outlier", {
          size: 9.5,
          weight: 700,
          fill: PALETTE.amber,
        }),
      );
    }
  }

  // Right-side legend + raw data table (public givens only — ZERO computed gradients/intercepts!)
  const tableRows: string[] = [];
  const startY = 178;
  pts.slice(0, 6).forEach((p, idx) => {
    const rowY = startY + idx * 18;
    const xTxt = fmtSvgNum(p.x, 3);
    const yTxt = `${fmtSvgNum(p.y, 3)} ± ${fmtSvgNum(p.dy, 2)}`;
    publicLabels.push(xTxt, yTxt);
    tableRows.push(
      svgText(474, rowY, xTxt, {
        size: 9.2,
        fill: p.isOutlier ? PALETTE.amber : PALETTE.ink,
        weight: p.isOutlier ? 700 : 500,
      }),
      svgText(530, rowY, yTxt, {
        size: 9.2,
        fill: p.isOutlier ? PALETTE.amber : PALETTE.ink,
        weight: p.isOutlier ? 700 : 500,
      }),
    );
  });

  const sensorNote =
    mode === "tool2-sensor-and-nonsi" && isPosNum(spec.sensorRateHz)
      ? `Sensor rate: ${fmtSvgNum(spec.sensorRateHz, 3)} Hz`
      : mode === "log-linearization"
        ? "Linearized logarithmic plot"
        : "I-shaped vertical error bars";

  const body = [
    svgText(24, 24, ctxTitle, { size: 12.2, weight: 700 }),
    // Plot area border
    `<rect x="${plotL}" y="${plotT}" width="${plotW}" height="${plotH}" fill="#ffffff" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
    ...gridParts,
    // Best-fit & dashed max/min extreme lines
    clipLine(fit.bestGradient, fit.bestIntercept, PALETTE.blue),
    clipLine(fit.maxGradient, fit.maxLineIntercept, PALETTE.red, "6,4"),
    clipLine(fit.minGradient, fit.minLineIntercept, PALETTE.teal, "4,3"),
    // Plotted points & uncertainty bars
    ...ptsSvg,
    // Axis titles
    svgText((plotL + plotR) / 2, 336, xLabel, {
      size: 11,
      anchor: "middle",
      weight: 700,
    }),
    svgText(20, (plotT + plotB) / 2, yLabel, {
      size: 11,
      anchor: "middle",
      weight: 700,
      rotate: `rotate(-90 20 ${fc((plotT + plotB) / 2)})`,
    }),
    // Right legend & table panel
    `<rect x="462" y="50" width="160" height="270" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
    svgText(472, 70, "Graph Key", { size: 10.5, weight: 700 }),
    `<line x1="472" y1="86" x2="498" y2="86" stroke="${PALETTE.blue}" stroke-width="2.3"/>`,
    svgText(504, 90, "Best-fit line", {
      size: 9.5,
      weight: 600,
      fill: PALETTE.blue,
    }),
    `<line x1="472" y1="104" x2="498" y2="104" stroke="${PALETTE.red}" stroke-width="1.7" stroke-dasharray="5,3"/>`,
    svgMarkupText(504, 108, `Max line m${subT("max")}`, {
      size: 9.5,
      weight: 600,
      fill: PALETTE.red,
    }),
    `<line x1="472" y1="122" x2="498" y2="122" stroke="${PALETTE.teal}" stroke-width="1.7" stroke-dasharray="3,2"/>`,
    svgMarkupText(504, 126, `Min line m${subT("min")}`, {
      size: 9.5,
      weight: 600,
      fill: PALETTE.teal,
    }),
    svgText(472, 144, sensorNote, { size: 9, fill: PALETTE.muted }),
    `<line x1="470" y1="152" x2="614" y2="152" stroke="${PALETTE.grid}" stroke-width="1.1"/>`,
    svgText(474, 164, "x", { size: 9.5, weight: 700, fill: PALETTE.slate }),
    svgText(530, 164, "y ± Δy", { size: 9.5, weight: 700, fill: PALETTE.slate }),
    ...tableRows,
    hasOutlier
      ? svgText(472, 308, "Circled point excluded", {
          size: 9,
          weight: 700,
          fill: PALETTE.amber,
        })
      : svgText(472, 308, "All bars straddle lines", {
          size: 9,
          fill: PALETTE.muted,
        }),
  ].join("\n");

  return {
    visualFamily: "ib-tools-paper1b-experiment-suite",
    svgMarkup: svgWrap(
      "IB Paper 1B gridded scatter graph with uncertainty bars and max-min gradient lines",
      "",
      body,
    ),
    rendererVersion: IB_CORE_AB_TOOLS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const toolsPaper1bPlugin: DomainKindPlugin = {
  domain: "graphs",
  kind: "ib-tools-paper1b-experiment-suite",
  summary:
    "IB Physics 2025 Tools 1-3 Paper 1B experimental & data-based suite: gridded scatter plots with I-shaped error bars, best-fit + max/min gradient lines, log/semi-log linearization, circled outliers, uncertainty propagation, and non-SI conversions.",
  requiredFields: toolsFields,
  optionalFields: toolsOptionalFields,
  physicalConstraints: [
    "at least 3 non-outlier points with strictly increasing x",
    "max and min extreme lines must pass within every non-outlier uncertainty bar",
  ],
  probeSpecs: [
    {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "error-bars-max-min-lines",
      xLabel: "Extension x (m)",
      yLabel: "Force F (N)",
      experimentContext: "IB Paper 1B Hooke's Law Force–Extension Investigation",
      points: [
        { x: 0.04, y: 1.5, dy: 0.25 },
        { x: 0.08, y: 2.7, dy: 0.25 },
        { x: 0.12, y: 3.9, dy: 0.25 },
        { x: 0.16, y: 6.4, dy: 0.25, isOutlier: true },
        { x: 0.2, y: 6.3, dy: 0.25 },
        { x: 0.24, y: 7.5, dy: 0.25 },
      ],
    },
    {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "log-linearization",
      linearizationType: "power-log-log",
      xLabel: "ln(L / m)",
      yLabel: "ln(T / s)",
      experimentContext: "IB Paper 1B Log–Log Linearization of Pendulum Period",
      points: [
        { x: -1.6, y: -0.1, dy: 0.06 },
        { x: -1.2, y: 0.1, dy: 0.06 },
        { x: -0.8, y: 0.3, dy: 0.06 },
        { x: -0.4, y: 0.5, dy: 0.06 },
        { x: 0.0, y: 0.7, dy: 0.06 },
      ],
    },
    {
      kind: "ib-tools-paper1b-experiment-suite",
      mode: "tool2-sensor-and-nonsi",
      xLabel: "Squared time t² (s²)",
      yLabel: "Drop height h (m)",
      experimentContext: "IB Tool 2 High-Speed Video Drop Investigation (60 Hz)",
      sensorRateHz: 60,
      valueA: 1.8,
      uncA: 0.036,
      valueB: 0.6,
      uncB: 0.015,
      powerB: -2,
      nonSiValue: 4.5,
      nonSiUnit: "eV",
      points: [
        { x: 0.04, y: 0.22, dy: 0.05 },
        { x: 0.09, y: 0.46, dy: 0.05 },
        { x: 0.16, y: 0.8, dy: 0.05 },
        { x: 0.25, y: 1.24, dy: 0.05 },
        { x: 0.36, y: 1.78, dy: 0.05 },
      ],
    },
  ],
  validate: validateToolsPaper1b,
  solve: solveToolsPaper1b,
  renderSvg: renderToolsPaper1bSvg,
};

/* ========================================================================== */
/*  Exported Registry Array (6 Disjoint IB Physics 2025 P0 Plugins)           */
/* ========================================================================== */

export const IB_CORE_AB_TOOLS_PLUGINS: readonly DomainKindPlugin[] = [
  b2GreenhousePlugin,
  a4RollingPlugin,
  b1ConductionPlugin,
  b4EntropyPlugin,
  a5MinkowskiPlugin,
  toolsPaper1bPlugin,
];

export const IB_CORE_AB_TOOLS_PLUGINS_BY_KIND: Readonly<
  Record<IbCoreAbToolsScenarioKind, DomainKindPlugin>
> = Object.fromEntries(
  IB_CORE_AB_TOOLS_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Readonly<Record<IbCoreAbToolsScenarioKind, DomainKindPlugin>>;
