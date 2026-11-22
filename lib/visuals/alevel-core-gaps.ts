import type {
  DomainKindFieldSpec,
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

export const ALEVEL_CORE_GAPS_RENDERER_VERSION =
  "sixthphysics/alevel-core-gaps-svg/1.0.0";

export const ALEVEL_G_MS2 = 9.81;
export const ALEVEL_ELEMENTARY_E = 1.6e-19;
export const ALEVEL_PLANCK_H = 6.63e-34;
export const ALEVEL_SPEED_C = 3.0e8;
export const ALEVEL_AVOGADRO_NA = 6.02e23;
export const ALEVEL_BIG_G = 6.67e-11;
export const ALEVEL_EPSILON_0 = 8.85e-12;
export const ALEVEL_PROTON_MASS = 1.673e-27;
export const ALEVEL_MEV_PER_U = 931.5;

export const ALEVEL_CORE_GAPS_SCENARIO_KINDS = [
  "al-cg-radiation-absorption-hazards",
  "al-cg-iterative-rate-modelling",
  "al-cg-binding-energy-per-nucleon",
  "al-cg-nuclear-energy-levels",
  "al-cg-radial-field-potential-graphs",
  "al-cg-shm-time-domain-graphs",
  "al-cg-white-light-interference-grating",
  "al-cg-stationary-wave-superposition",
  "al-cg-cyclotron-cro-mains",
  "al-cg-molar-decay-c14-critical-mass",
  "al-cg-curved-tangent-quadratic-recoil",
  "al-cg-units-repeatability-rp-polish",
] as const;

export type AlevelCoreGapsScenarioKind =
  (typeof ALEVEL_CORE_GAPS_SCENARIO_KINDS)[number];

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

const SUPERSCRIPT_MAP: Readonly<Record<string, string>> = {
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
  return [...String(raw)].map((c) => SUPERSCRIPT_MAP[c] ?? c).join("");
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

function svgText(
  x: number,
  y: number,
  content: string,
  opts: {
    size?: number;
    weight?: number | string;
    fill?: string;
    anchor?: "start" | "middle" | "end";
    rotate?: string;
    italic?: boolean;
  } = {},
): string {
  const size = opts.size ?? 11;
  const weight = opts.weight ?? 500;
  const fill = opts.fill ?? PALETTE.ink;
  const anchor = opts.anchor ?? "start";
  const transformAttr = opts.rotate ? ` transform="${opts.rotate}"` : "";
  const styleAttr = opts.italic ? ' font-style="italic"' : "";
  return `<text x="${fc(x)}" y="${fc(y)}" font-family="${SVG_FONT_SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${styleAttr}${transformAttr}>${escapeXml(content)}</text>`;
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

/* ========================================================================== */
/*  1. al-cg-radiation-absorption-hazards (3.8.1.1 & 3.8.1.2, quantum-nuclear)*/
/* ========================================================================== */

const radAbsFields: readonly DomainKindFieldSpec[] = [
  {
    name: "kind",
    type: "string",
    enumValues: ["al-cg-radiation-absorption-hazards"],
  },
  {
    name: "mode",
    type: "string",
    enumValues: ["absorber-bench", "thickness-gauge", "rutherford-foil"],
  },
  { name: "backgroundCpm", type: "number", unit: "counts min^-1", bounds: "5 <= bg <= 80" },
  { name: "openCpm", type: "number", unit: "counts min^-1", bounds: "bg < open <= 5000" },
  { name: "paperCpm", type: "number", unit: "counts min^-1", bounds: "bg <= paper <= open" },
  { name: "aluminiumCpm", type: "number", unit: "counts min^-1", bounds: "bg <= al <= paper" },
  { name: "leadCpm", type: "number", unit: "counts min^-1", bounds: "bg <= pb <= al" },
];

const radAbsOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "materialLabel", type: "string", notes: "Industrial sheet material e.g. aluminium foil or steel strip" },
  { name: "sheetThicknessMm", type: "number", unit: "mm", bounds: "0.05 <= t <= 30" },
  { name: "alphaEnergyMeV", type: "number", unit: "MeV", bounds: "3 <= E <= 10" },
];

function validateRadAbs(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-radiation-absorption-hazards") {
    issues.push('kind must be "al-cg-radiation-absorption-hazards"');
  }
  if (
    spec.mode !== "absorber-bench" &&
    spec.mode !== "thickness-gauge" &&
    spec.mode !== "rutherford-foil"
  ) {
    issues.push('mode must be "absorber-bench", "thickness-gauge", or "rutherford-foil"');
  }
  if (!isPosNum(spec.backgroundCpm) || spec.backgroundCpm < 5 || spec.backgroundCpm > 80) {
    issues.push("backgroundCpm must be in [5, 80]");
  }
  if (!isPosNum(spec.openCpm) || spec.openCpm > 5000) {
    issues.push("openCpm must be in (0, 5000]");
  }
  if (
    !isNonNegNum(spec.paperCpm) ||
    !isNonNegNum(spec.aluminiumCpm) ||
    !isNonNegNum(spec.leadCpm)
  ) {
    issues.push("paperCpm, aluminiumCpm, and leadCpm must be non-negative finite numbers");
  }
  if (
    isPosNum(spec.backgroundCpm) &&
    isPosNum(spec.openCpm) &&
    isNonNegNum(spec.paperCpm) &&
    isNonNegNum(spec.aluminiumCpm) &&
    isNonNegNum(spec.leadCpm)
  ) {
    if (
      !(
        spec.openCpm > spec.backgroundCpm &&
        spec.paperCpm <= spec.openCpm &&
        spec.aluminiumCpm <= spec.paperCpm &&
        spec.leadCpm <= spec.aluminiumCpm &&
        spec.leadCpm >= spec.backgroundCpm - 1
      )
    ) {
      issues.push("count rates must satisfy openCpm >= paperCpm >= aluminiumCpm >= leadCpm >= backgroundCpm");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveRadAbs(spec: Record<string, unknown>): DomainSolveOutput {
  const bg = spec.backgroundCpm as number;
  const open = spec.openCpm as number;
  const paper = spec.paperCpm as number;
  const al = spec.aluminiumCpm as number;
  const pb = spec.leadCpm as number;
  const mat = isNonEmptyStr(spec.materialLabel)
    ? spec.materialLabel.trim().toLowerCase()
    : "aluminium foil";

  const netOpenCpm = open - bg;
  const netPaperCpm = Math.max(0, paper - bg);
  const netAluminiumCpm = Math.max(0, al - bg);
  const netLeadCpm = Math.max(0, pb - bg);

  const alphaCpm = Math.max(0, open - paper);
  const betaCpm = Math.max(0, paper - al);
  const gammaCpm = netAluminiumCpm;

  const hasAlpha = alphaCpm > 0.08 * netOpenCpm;
  const hasBeta = betaCpm > 0.08 * netOpenCpm;
  const hasGamma = gammaCpm > 0.08 * netOpenCpm;

  const present: string[] = [];
  if (hasAlpha) present.push("alpha");
  if (hasBeta) present.push("beta");
  if (hasGamma) present.push("gamma");
  const dominantEmission =
    present.length === 3
      ? "alpha, beta, and gamma radiation"
      : present.length === 2
        ? `${present[0]} and ${present[1]} radiation`
        : `${present[0] ?? "gamma"} radiation only`;

  const betaPercent = (betaCpm / netOpenCpm) * 100;
  const gammaTransmissionPct =
    gammaCpm > 0 ? (netLeadCpm / gammaCpm) * 100 : 0;

  const thicknessGaugeAnchor = mat.includes("steel")
    ? "gamma radiation is required for thick steel plates because alpha and beta particles are completely absorbed, whereas gamma intensity varies measurably with steel thickness"
    : "beta radiation is ideal for monitoring thin aluminium foil or paper because alpha is completely stopped, gamma is barely attenuated, and beta transmission decreases predictably as thickness increases";

  const quantities: VerifiedQuantityMap = {
    netOpenCpm,
    netPaperCpm,
    netAluminiumCpm,
    netLeadCpm,
    alphaCpm,
    betaCpm,
    gammaCpm,
    betaPercent,
    gammaTransmissionPct,
    dominantEmission,
    thicknessGaugeAnchor,
    ionisingRangeAnchor:
      "alpha particles have the greatest ionising power and shortest range in air of a few centimetres, beta particles are moderately ionising with a range of around one metre, and gamma photons are weakly ionising with infinite range obeying an inverse-square law",
    backgroundSourcesAnchor:
      "naturally occurring radon gas from rocks and soil is the largest source of background radiation alongside cosmic rays, building materials, food, and medical procedures",
    internalExternalHazardAnchor:
      "alpha sources are most hazardous if ingested or inhaled because strongly ionising particles deposit all their energy in living tissue, whereas gamma sources pose the greatest external hazard because they penetrate skin and organs",
    rutherfordEmptySpaceAnchor:
      "the vast majority of alpha particles pass straight through the thin gold foil with negligible deflection, proving that the atom is mostly empty space",
    rutherfordNucleusAnchor:
      "a very small fraction of alpha particles deflect through angles greater than ninety degrees, proving that almost all the atomic mass and positive charge are concentrated in a tiny dense nucleus",
    radiationHazardsLorAnchor:
      "sequential paper, aluminium, and lead absorbers identify alpha, beta, and gamma components after subtracting background count rate, guiding industrial thickness control and safe source handling",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/radiation-absorption-hazards/1.0.0",
    quantities,
    publicNumbers: [bg, open, paper, al, pb],
    publicLabels: [
      `${bg} min⁻¹`,
      `${open} min⁻¹`,
      `${paper} min⁻¹`,
      `${al} min⁻¹`,
      `${pb} min⁻¹`,
    ],
  };
}

function renderRadAbsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const bg = spec.backgroundCpm as number;
  const open = spec.openCpm as number;
  const paper = spec.paperCpm as number;
  const al = spec.aluminiumCpm as number;
  const pb = spec.leadCpm as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "rutherford-foil") {
    const body = [
      svgText(24, 28, "Rutherford Gold-Foil Alpha-Scattering Apparatus (Evacuated Chamber)", {
        size: 13,
        weight: 700,
      }),
      // Vacuum chamber outline
      `<circle cx="330" cy="190" r="134" fill="${PALETTE.panelBg}" stroke="${PALETTE.slate}" stroke-width="2" stroke-dasharray="6,4"/>`,
      svgText(466, 78, "Evacuated chamber", { size: 10, fill: PALETTE.muted }),
      // Lead collimator + alpha source
      `<rect x="44" y="168" width="76" height="44" rx="4" fill="#cbd5e1" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      `<rect x="64" y="182" width="56" height="16" fill="#ffffff"/>`,
      `<circle cx="66" cy="190" r="6" fill="${PALETTE.red}"/>`,
      svgText(82, 228, "Lead collimator", { size: 10, anchor: "middle", fill: PALETTE.muted }),
      svgText(82, 241, "& α source", { size: 10, anchor: "middle", fill: PALETTE.red, weight: 600 }),
      // Ultra-thin gold foil
      `<rect x="327" y="132" width="6" height="116" fill="#f59e0b" stroke="#b45309" stroke-width="1.2"/>`,
      svgText(330, 122, "Thin gold foil", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      // Incident alpha beam
      `<line x1="74" y1="190" x2="324" y2="190" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#arr-red)"/>`,
      svgText(205, 181, "Collimated α beam", { size: 10, anchor: "middle", fill: PALETTE.red, weight: 600 }),
      // Straight-through majority (~99%)
      `<line x1="334" y1="190" x2="452" y2="190" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#arr-red)"/>`,
      svgText(484, 186, "Most α pass", { size: 10, fill: PALETTE.ink, weight: 600 }),
      svgText(484, 199, "straight through", { size: 10, fill: PALETTE.muted }),
      // Small-angle deflection
      `<path d="M 334 188 Q 375 184 442 138" fill="none" stroke="${PALETTE.blue}" stroke-width="1.9" marker-end="url(#arr-blue)"/>`,
      `<path d="M 334 192 Q 375 196 442 242" fill="none" stroke="${PALETTE.blue}" stroke-width="1.9" marker-end="url(#arr-blue)"/>`,
      svgText(466, 134, "Small-angle", { size: 10, fill: PALETTE.blue, weight: 600 }),
      svgText(466, 146, "deflection", { size: 10, fill: PALETTE.blue }),
      // Large-angle back-scattering (> 90 deg)
      `<path d="M 326 187 Q 305 170 250 112" fill="none" stroke="${PALETTE.violet}" stroke-width="2" stroke-dasharray="4,3" marker-end="url(#arr-ink)"/>`,
      `<path d="M 326 193 Q 304 214 252 272" fill="none" stroke="${PALETTE.violet}" stroke-width="2" stroke-dasharray="4,3" marker-end="url(#arr-ink)"/>`,
      svgText(176, 102, "Rare deflection > 90°", { size: 10, fill: PALETTE.violet, weight: 700 }),
      svgText(176, 115, "(rebound from nucleus)", { size: 10, fill: PALETTE.muted }),
      // Movable ZnS detector microscope
      `<rect x="444" y="238" width="26" height="14" rx="2" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.5" transform="rotate(30 457 245)"/>`,
      svgText(482, 266, "Rotatable ZnS screen", { size: 10, fill: PALETTE.teal, weight: 600 }),
      svgText(482, 279, "& microscope detector", { size: 10, fill: PALETTE.muted }),
      // Inset nuclear repulsion sketch
      `<rect x="24" y="268" width="194" height="72" rx="6" fill="#ffffff" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
      svgText(34, 286, "Electrostatic repulsion inset:", { size: 10, weight: 700 }),
      `<circle cx="152" cy="312" r="8" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.6"/>`,
      svgText(152, 316, "+Ze", { size: 9, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      `<path d="M 40 318 C 96 318 128 314 134 300 C 138 290 120 288 86 294" fill="none" stroke="${PALETTE.red}" stroke-width="1.6"/>`,
      svgText(36, 333, "Dense positive Au nucleus", { size: 9.5, fill: PALETTE.muted }),
    ].join("\n");

    return {
      visualFamily: "al-cg-radiation-absorption-hazards",
      svgMarkup: svgWrap("Rutherford gold-foil alpha-scattering apparatus", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "thickness-gauge") {
    const mat = isNonEmptyStr(spec.materialLabel)
      ? spec.materialLabel.trim()
      : "Aluminium foil";
    const thick = isPosNum(spec.sheetThicknessMm) ? spec.sheetThicknessMm : 0.45;
    publicNumbers.push(thick);
    publicLabels.push(`${fmtSvgNum(thick, 3)} mm`);

    const body = [
      svgText(24, 28, `Industrial Radiation Thickness-Monitoring Control Loop (${mat})`, {
        size: 13,
        weight: 700,
      }),
      // Rollers
      `<circle cx="140" cy="142" r="28" fill="${PALETTE.slateSoft}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
      `<circle cx="140" cy="218" r="28" fill="${PALETTE.slateSoft}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
      svgText(140, 102, "Adjustable pressure rollers", { size: 10.5, anchor: "middle", weight: 600 }),
      // Moving strip
      `<rect x="44" y="174" width="530" height="12" fill="#cbd5e1" stroke="${PALETTE.slate}" stroke-width="1.4"/>`,
      `<line x1="210" y1="166" x2="274" y2="166" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#arr-ink)"/>`,
      svgText(242, 158, `${mat} (${fmtSvgNum(thick, 3)} mm)`, { size: 10.5, anchor: "middle", weight: 600 }),
      // Source below strip
      `<rect x="336" y="254" width="68" height="36" rx="4" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
      svgText(370, 276, "Source", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      // Radiation beam upward
      `<line x1="370" y1="252" x2="370" y2="190" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#arr-blue)"/>`,
      `<line x1="370" y1="172" x2="370" y2="122" stroke="${PALETTE.blue}" stroke-width="2" stroke-dasharray="5,3" marker-end="url(#arr-blue)"/>`,
      svgText(435, 224, "Incident beam", { size: 10, fill: PALETTE.blue, weight: 600 }),
      svgText(435, 146, "Transmitted beam", { size: 10, fill: PALETTE.blue }),
      // GM detector above strip
      `<rect x="330" y="80" width="80" height="36" rx="4" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8"/>`,
      svgText(370, 102, "GM Detector", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
      // Feedback controller loop
      `<rect x="488" y="80" width="122" height="46" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      svgText(549, 100, "Automatic", { size: 10.5, anchor: "middle", weight: 700 }),
      svgText(549, 115, "Controller", { size: 10.5, anchor: "middle", weight: 700 }),
      `<line x1="412" y1="98" x2="486" y2="98" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#arr-ink)"/>`,
      `<path d="M 549 128 L 549 322 L 140 322 L 140 250" fill="none" stroke="${PALETTE.teal}" stroke-width="1.8" marker-end="url(#arr-teal)"/>`,
      svgText(350, 338, "Feedback signal adjusts roller pressure to hold count rate constant", {
        size: 10.5,
        anchor: "middle",
        fill: PALETTE.teal,
        weight: 600,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-radiation-absorption-hazards",
      svgMarkup: svgWrap("Industrial radiation thickness-monitoring gauge", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Default: absorber-bench
  publicNumbers.push(bg, open, paper, al, pb);
  publicLabels.push(
    `Background: ${bg} min⁻¹`,
    `${open}`,
    `${paper}`,
    `${al}`,
    `${pb}`,
  );
  const body = [
    svgText(24, 28, "Radioactive Emission Identification Bench (Paper, Aluminium & Lead Absorbers)", {
      size: 12.5,
      weight: 700,
    }),
    // Source housing
    `<rect x="34" y="88" width="66" height="62" rx="4" fill="#cbd5e1" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<circle cx="76" cy="119" r="8" fill="${PALETTE.red}"/>`,
    svgText(67, 168, "Unknown", { size: 10, anchor: "middle", weight: 600 }),
    svgText(67, 180, "source", { size: 10, anchor: "middle", fill: PALETTE.muted }),
    // Absorber 1: Paper
    `<rect x="176" y="70" width="8" height="100" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.4"/>`,
    svgText(180, 62, "Thin paper", { size: 10, anchor: "middle", weight: 600, fill: PALETTE.amber }),
    // Absorber 2: 3 mm Aluminium
    `<rect x="282" y="70" width="16" height="100" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.5"/>`,
    svgText(290, 62, "3 mm Al", { size: 10, anchor: "middle", weight: 600, fill: PALETTE.blue }),
    // Absorber 3: Thick Lead
    `<rect x="394" y="70" width="32" height="100" fill="#94a3b8" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
    svgText(410, 62, "5 cm Pb", { size: 10, anchor: "middle", weight: 600, fill: PALETTE.ink }),
    // GM tube
    `<rect x="500" y="96" width="84" height="46" rx="4" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8"/>`,
    svgText(542, 123, "GM Tube", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    // Rays illustrating penetration
    `<line x1="102" y1="98" x2="173" y2="98" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#arr-red)"/>`,
    svgText(138, 92, "α", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.red }),
    `<line x1="102" y1="119" x2="279" y2="119" stroke="${PALETTE.blue}" stroke-width="2.1" marker-end="url(#arr-blue)"/>`,
    svgText(232, 113, "β", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    `<line x1="102" y1="142" x2="496" y2="142" stroke="${PALETTE.teal}" stroke-width="1.9" stroke-dasharray="5,3" marker-end="url(#arr-teal)"/>`,
    svgText(344, 136, "γ", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    // Measured count-rate table
    `<rect x="34" y="206" width="572" height="126" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
    svgText(50, 228, `Measured Total Count Rates (counts min⁻¹) — Background: ${bg} min⁻¹`, {
      size: 11,
      weight: 700,
    }),
    `<line x1="46" y1="238" x2="594" y2="238" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    svgText(110, 258, "No absorber", { size: 10.5, anchor: "middle", fill: PALETTE.muted, weight: 600 }),
    svgText(245, 258, "Thin paper", { size: 10.5, anchor: "middle", fill: PALETTE.amber, weight: 600 }),
    svgText(380, 258, "3 mm Aluminium", { size: 10.5, anchor: "middle", fill: PALETTE.blue, weight: 600 }),
    svgText(520, 258, "5 cm Lead", { size: 10.5, anchor: "middle", fill: PALETTE.ink, weight: 600 }),
    svgText(110, 286, `${open}`, { size: 15, anchor: "middle", weight: 700 }),
    svgText(245, 286, `${paper}`, { size: 15, anchor: "middle", weight: 700, fill: PALETTE.amber }),
    svgText(380, 286, `${al}`, { size: 15, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    svgText(520, 286, `${pb}`, { size: 15, anchor: "middle", weight: 700 }),
    svgText(
      320,
      316,
      hidden.has("dominantEmission")
        ? "Identify emissions from absorber drops after subtracting background"
        : `Raw readings recorded at fixed source-to-detector separation`,
      { size: 10, anchor: "middle", fill: PALETTE.muted },
    ),
  ].join("\n");

  return {
    visualFamily: "al-cg-radiation-absorption-hazards",
    svgMarkup: svgWrap("Radioactive absorber identification bench", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const radiationAbsorptionPlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "al-cg-radiation-absorption-hazards",
  summary:
    "AQA 3.8.1.1 Rutherford alpha-scattering & 3.8.1.2 alpha/beta/gamma absorption bench, thickness monitoring, background radiation, and hazards.",
  requiredFields: radAbsFields,
  optionalFields: radAbsOptionalFields,
  physicalConstraints: [
    "openCpm >= paperCpm >= aluminiumCpm >= leadCpm >= backgroundCpm",
    "background subtraction precedes emission identification",
  ],
  probeSpecs: [
    {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "absorber-bench",
      backgroundCpm: 24,
      openCpm: 924,
      paperCpm: 424,
      aluminiumCpm: 144,
      leadCpm: 54,
    },
    {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "thickness-gauge",
      backgroundCpm: 20,
      openCpm: 620,
      paperCpm: 616,
      aluminiumCpm: 22,
      leadCpm: 20,
      materialLabel: "Aluminium foil",
      sheetThicknessMm: 0.45,
    },
    {
      kind: "al-cg-radiation-absorption-hazards",
      mode: "rutherford-foil",
      backgroundCpm: 18,
      openCpm: 518,
      paperCpm: 18,
      aluminiumCpm: 18,
      leadCpm: 18,
      alphaEnergyMeV: 5.5,
    },
  ],
  validate: validateRadAbs,
  solve: solveRadAbs,
  renderSvg: renderRadAbsSvg,
};

/* ========================================================================== */
/*  2. al-cg-iterative-rate-modelling (3.8.1.3 / 3.7.4.4 / MS 3.9, graphs)    */
/* ========================================================================== */

const iterRateFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-iterative-rate-modelling"] },
  { name: "context", type: "string", enumValues: ["radioactive-decay", "capacitor-discharge"] },
  { name: "initialValue", type: "number", bounds: "50 <= x0 <= 10000" },
  { name: "rateConstant", type: "number", unit: "s^-1", bounds: "0.02 <= k <= 0.50" },
  { name: "stepDtS", type: "number", unit: "s", bounds: "0.2 <= dt <= 5.0" },
  { name: "steps", type: "number", bounds: "3 <= steps <= 6" },
  { name: "tangentTimeS", type: "number", unit: "s", bounds: "0 <= tTan <= steps * stepDtS" },
];

function validateIterRate(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-iterative-rate-modelling") {
    issues.push('kind must be "al-cg-iterative-rate-modelling"');
  }
  if (spec.context !== "radioactive-decay" && spec.context !== "capacitor-discharge") {
    issues.push('context must be "radioactive-decay" or "capacitor-discharge"');
  }
  if (!isPosNum(spec.initialValue) || spec.initialValue < 50 || spec.initialValue > 10000) {
    issues.push("initialValue must be in [50, 10000]");
  }
  if (!isPosNum(spec.rateConstant) || spec.rateConstant < 0.02 || spec.rateConstant > 0.5) {
    issues.push("rateConstant must be in [0.02, 0.50] s^-1");
  }
  if (!isPosNum(spec.stepDtS) || spec.stepDtS < 0.2 || spec.stepDtS > 5.0) {
    issues.push("stepDtS must be in [0.2, 5.0] s");
  }
  if (
    !isPosNum(spec.steps) ||
    !Number.isInteger(spec.steps) ||
    spec.steps < 3 ||
    spec.steps > 6
  ) {
    issues.push("steps must be an integer in [3, 6]");
  }
  if (isPosNum(spec.rateConstant) && isPosNum(spec.stepDtS)) {
    if (spec.rateConstant * spec.stepDtS >= 0.45) {
      issues.push("rateConstant * stepDtS must stay below 0.45 for stable Euler stepping");
    }
  }
  if (
    !isNonNegNum(spec.tangentTimeS) ||
    (isPosNum(spec.steps) &&
      isPosNum(spec.stepDtS) &&
      spec.tangentTimeS > spec.steps * spec.stepDtS)
  ) {
    issues.push("tangentTimeS must lie within [0, steps * stepDtS]");
  }
  return { valid: issues.length === 0, issues };
}

function solveIterRate(spec: Record<string, unknown>): DomainSolveOutput {
  const x0 = spec.initialValue as number;
  const k = spec.rateConstant as number;
  const dt = spec.stepDtS as number;
  const steps = spec.steps as number;
  const tTan = spec.tangentTimeS as number;

  const eulerVals: number[] = [x0];
  const eulerDeltas: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    const curr = eulerVals[i];
    const delta = -k * curr * dt;
    eulerDeltas.push(delta);
    eulerVals.push(curr + delta);
  }

  const finalTimeS = steps * dt;
  const exactAfterFinalStep = x0 * Math.exp(-k * finalTimeS);
  const valueAfterFinalStep = eulerVals[steps];
  const eulerErrorPct =
    ((exactAfterFinalStep - valueAfterFinalStep) / exactAfterFinalStep) * 100;
  const timeConstantTauS = 1 / k;
  const halfLifeS = Math.LN2 / k;
  const valueAtTangent = x0 * Math.exp(-k * tTan);
  const tangentSlopeMag = k * valueAtTangent;
  const tangentXInterceptS = tTan + timeConstantTauS;

  const quantities: VerifiedQuantityMap = {
    deltaStep1Mag: Math.abs(eulerDeltas[0]),
    valueAfterStep1: eulerVals[1],
    deltaStep2Mag: Math.abs(eulerDeltas[1]),
    valueAfterStep2: eulerVals[2],
    valueAfterStep3: eulerVals[3],
    valueAfterFinalStep,
    exactAfterFinalStep,
    eulerErrorPct,
    rateConstantPerS: k,
    timeConstantTauS,
    halfLifeS,
    valueAtTangent,
    tangentSlopeMag,
    tangentXInterceptS,
    stepSizeAccuracyAnchor:
      "reducing the time step size makes the iterative model closer to the true exponential curve because the rate is updated more frequently as the curve becomes less steep",
    underestimateReasonAnchor:
      "the iterative step method underestimates the remaining quantity because it applies the steeper starting gradient across the entire finite time interval",
    spreadsheetFormulaAnchor:
      "each spreadsheet row calculates the decrease by multiplying the previous value by the rate constant and time step, then subtracts it to get the next value",
    exponentialConditionAnchor:
      "exponential decay arises whenever the rate of decrease of a quantity is directly proportional to the amount remaining at that instant",
    iterativeLorAnchor:
      "constant fractional decay per unit time leads to exponential decay that can be modelled step-by-step using a spreadsheet with smaller time intervals improving agreement with the analytical curve",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/iterative-rate-modelling/1.0.0",
    quantities,
    publicNumbers: [x0, dt, tTan],
    publicLabels: [`${fmtSvgNum(x0, 3)}`, `Δt = ${fmtSvgNum(dt, 3)} s`],
  };
}

function renderIterRateSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const ctx = spec.context as string;
  const x0 = spec.initialValue as number;
  const k = spec.rateConstant as number;
  const dt = spec.stepDtS as number;
  const steps = spec.steps as number;
  const tTan = spec.tangentTimeS as number;
  const hidden = makeHiddenSet(options);

  const isCap = ctx === "capacitor-discharge";
  const ySym = isCap ? "Q" : "N";
  const yLabel = isCap ? "Charge Q (μC)" : "Undecayed nuclei N";
  const maxT = Math.max(steps * dt, tTan + 1 / k) * 1.05;
  const plotL = 64;
  const plotR = 390;
  const plotT = 56;
  const plotB = 296;
  const plotW = plotR - plotL;
  const plotH = plotB - plotT;

  const toX = (t: number) => plotL + (t / maxT) * plotW;
  const toY = (v: number) => plotB - (v / (x0 * 1.08)) * plotH;

  const publicNumbers: number[] = [0, x0, dt];
  const publicLabels: string[] = [fmtAxisTick(x0)];

  // Grid + ticks
  const gridParts: string[] = [];
  for (let i = 0; i <= 4; i += 1) {
    const tv = (maxT * i) / 4;
    const gx = toX(tv);
    gridParts.push(
      `<line x1="${fc(gx)}" y1="${plotT}" x2="${fc(gx)}" y2="${plotB}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    );
    const tickTxt = fmtAxisTick(tv);
    publicNumbers.push(Number(tv.toFixed(2)));
    publicLabels.push(tickTxt);
    gridParts.push(svgText(gx, plotB + 16, tickTxt, { size: 10, anchor: "middle", fill: PALETTE.muted }));
  }
  for (let j = 0; j <= 4; j += 1) {
    const yv = (x0 * j) / 4;
    const gy = toY(yv);
    gridParts.push(
      `<line x1="${plotL}" y1="${fc(gy)}" x2="${plotR}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    );
    const tickTxt = fmtAxisTick(yv);
    publicNumbers.push(Number(yv.toFixed(2)));
    publicLabels.push(tickTxt);
    gridParts.push(svgText(plotL - 8, gy + 4, tickTxt, { size: 10, anchor: "end", fill: PALETTE.muted }));
  }

  // Exact exponential curve
  const expPts: [number, number][] = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = (maxT * i) / 60;
    expPts.push([toX(t), toY(x0 * Math.exp(-k * t))]);
  }

  // Euler stepped points
  const eulerVals: number[] = [x0];
  for (let i = 0; i < steps; i += 1) {
    eulerVals.push(eulerVals[i] * (1 - k * dt));
  }
  const eulerPts: [number, number][] = eulerVals.map((v, idx) => [
    toX(idx * dt),
    toY(v),
  ]);

  // Tangent line at tTan
  const vTan = x0 * Math.exp(-k * tTan);
  const tInt = tTan + 1 / k;
  const tanT0 = Math.max(0, tTan - 0.35 / k);
  const tanV0 = vTan + k * vTan * (tTan - tanT0);
  const tanLine = `<line x1="${fc(toX(tanT0))}" y1="${fc(toY(Math.min(x0 * 1.07, tanV0)))}" x2="${fc(toX(Math.min(maxT, tInt)))}" y2="${fc(toY(Math.max(0, vTan - k * vTan * (Math.min(maxT, tInt) - tTan))))}" stroke="${PALETTE.red}" stroke-width="1.8" stroke-dasharray="6,4"/>`;

  // Right-side spreadsheet table
  const tableRows: string[] = [];
  const rowCount = Math.min(4, steps + 1);
  for (let r = 0; r < rowCount; r += 1) {
    const ry = 122 + r * 38;
    const tVal = r * dt;
    const valStr =
      r === 0
        ? fmtSvgNum(eulerVals[0], 3)
        : (r === 1 && hidden.has("valueAfterStep1")) ||
            (r === 2 && hidden.has("valueAfterStep2")) ||
            (r === 3 && hidden.has("valueAfterStep3")) ||
            hidden.has("valueAfterFinalStep")
          ? "?"
          : fmtSvgNum(eulerVals[r], 3);
    const deltaVal = -k * eulerVals[r] * dt;
    const dStr =
      r === rowCount - 1
        ? "—"
        : (r === 0 && hidden.has("deltaStep1Mag")) ||
            (r === 1 && hidden.has("deltaStep2Mag")) ||
            hidden.has("valueAfterStep1") ||
            hidden.has("valueAfterStep2")
          ? "?"
          : fmtSvgNum(deltaVal, 3);
    if (valStr !== "?") {
      publicNumbers.push(Number(eulerVals[r].toPrecision(3)));
      publicLabels.push(valStr);
    }
    if (dStr !== "?" && dStr !== "—") {
      publicNumbers.push(Math.abs(Number(deltaVal.toPrecision(3))));
      publicLabels.push(dStr);
    }
    publicNumbers.push(tVal);
    publicLabels.push(fmtAxisTick(tVal));
    tableRows.push(
      `<line x1="416" y1="${ry - 14}" x2="616" y2="${ry - 14}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
      svgText(444, ry + 8, fmtAxisTick(tVal), { size: 10.5, anchor: "middle" }),
      svgText(506, ry + 8, valStr, {
        size: 10.5,
        anchor: "middle",
        weight: valStr === "?" ? 700 : 500,
        fill: valStr === "?" ? PALETTE.red : PALETTE.ink,
      }),
      svgText(576, ry + 8, dStr, {
        size: 10.5,
        anchor: "middle",
        fill: dStr === "?" ? PALETTE.red : PALETTE.muted,
      }),
    );
  }

  const body = [
    svgText(
      24,
      28,
      isCap
        ? "Iterative Capacitor Discharge Modelling (ΔQ/Δt = −Q/(RC)) & Tangent"
        : "Iterative Radioactive Decay Modelling (ΔN/Δt = −λN) & Tangent",
      { size: 12.5, weight: 700 },
    ),
    ...gridParts,
    `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<line x1="${plotL}" y1="${plotB}" x2="${plotR}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<path d="${polylinePath(expPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.4"/>`,
    `<path d="${polylinePath(eulerPts)}" fill="none" stroke="${PALETTE.amber}" stroke-width="1.8" stroke-dasharray="4,3"/>`,
    ...eulerPts.map(
      ([px, py]) =>
        `<circle cx="${fc(px)}" cy="${fc(py)}" r="3.6" fill="${PALETTE.amber}" stroke="#ffffff" stroke-width="1"/>`,
    ),
    tanLine,
    `<circle cx="${fc(toX(tTan))}" cy="${fc(toY(vTan))}" r="4.2" fill="${PALETTE.red}"/>`,
    svgText((plotL + plotR) / 2, plotB + 36, "Time t (s)", { size: 11, anchor: "middle", weight: 600 }),
    svgText(18, (plotT + plotB) / 2, yLabel, {
      size: 11,
      anchor: "middle",
      weight: 600,
      rotate: `rotate(-90 18 ${(plotT + plotB) / 2})`,
    }),
    // Legend
    `<line x1="72" y1="344" x2="94" y2="344" stroke="${PALETTE.blue}" stroke-width="2.4"/>`,
    svgText(100, 348, "Exact exponential", { size: 10, fill: PALETTE.blue }),
    `<circle cx="206" cy="344" r="3.5" fill="${PALETTE.amber}"/>`,
    svgText(214, 348, "Euler steps", { size: 10, fill: PALETTE.amber }),
    `<line x1="284" y1="344" x2="306" y2="344" stroke="${PALETTE.red}" stroke-width="1.8" stroke-dasharray="5,3"/>`,
    svgText(312, 348, "Tangent", { size: 10, fill: PALETTE.red }),
    // Spreadsheet panel
    `<rect x="412" y="56" width="208" height="240" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
    svgText(516, 76, "Spreadsheet Iteration Table", { size: 11, anchor: "middle", weight: 700 }),
    svgText(444, 98, "t (s)", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.muted }),
    svgText(506, 98, ySym, { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    svgText(576, 98, `Δ${ySym}`, { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
    ...tableRows,
    svgText(516, 282, `Step interval Δt = ${fmtSvgNum(dt, 3)} s`, {
      size: 10,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
  ].join("\n");

  return {
    visualFamily: "al-cg-iterative-rate-modelling",
    svgMarkup: svgWrap("Iterative Euler rate modelling decay graph and spreadsheet table", "", body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const iterativeRatePlugin: DomainKindPlugin = {
  domain: "graphs",
  kind: "al-cg-iterative-rate-modelling",
  summary:
    "Statutory DfE C.3.9 / AQA MS 3.9 Euler spreadsheet modelling for ΔN/Δt = −λN and ΔQ/Δt = −Q/(RC) with decay-curve tangent extraction.",
  requiredFields: iterRateFields,
  physicalConstraints: [
    "rateConstant * stepDtS < 0.45 for stable numerical Euler iteration",
    "Euler values remain below the convex exact exponential curve",
  ],
  probeSpecs: [
    {
      kind: "al-cg-iterative-rate-modelling",
      context: "radioactive-decay",
      initialValue: 2000,
      rateConstant: 0.1,
      stepDtS: 2.0,
      steps: 4,
      tangentTimeS: 2.0,
    },
    {
      kind: "al-cg-iterative-rate-modelling",
      context: "capacitor-discharge",
      initialValue: 400,
      rateConstant: 0.2,
      stepDtS: 1.0,
      steps: 4,
      tangentTimeS: 1.0,
    },
  ],
  validate: validateIterRate,
  solve: solveIterRate,
  renderSvg: renderIterRateSvg,
};

/* ========================================================================== */
/*  3. al-cg-binding-energy-per-nucleon (3.8.1.6, quantum-nuclear)            */
/* ========================================================================== */

const beCurveFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-binding-energy-per-nucleon"] },
  { name: "reactionType", type: "string", enumValues: ["fusion", "fission"] },
  { name: "reactant1A", type: "number", bounds: "1 <= A <= 250" },
  { name: "reactant1BePerAMeV", type: "number", unit: "MeV", bounds: "0 <= BE/A <= 9.0" },
  { name: "reactant2A", type: "number", bounds: "0 <= A <= 250" },
  { name: "reactant2BePerAMeV", type: "number", unit: "MeV", bounds: "0 <= BE/A <= 9.0" },
  { name: "product1A", type: "number", bounds: "1 <= A <= 250" },
  { name: "product1BePerAMeV", type: "number", unit: "MeV", bounds: "0 <= BE/A <= 9.0" },
  { name: "product2A", type: "number", bounds: "0 <= A <= 250" },
  { name: "product2BePerAMeV", type: "number", unit: "MeV", bounds: "0 <= BE/A <= 9.0" },
];

const beCurveOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "extraNeutrons", type: "number", bounds: "0 <= n <= 4" },
  { name: "reactant1Label", type: "string" },
  { name: "product1Label", type: "string" },
  { name: "product2Label", type: "string" },
];

function validateBeCurve(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-binding-energy-per-nucleon") {
    issues.push('kind must be "al-cg-binding-energy-per-nucleon"');
  }
  if (spec.reactionType !== "fusion" && spec.reactionType !== "fission") {
    issues.push('reactionType must be "fusion" or "fission"');
  }
  const numKeys = [
    "reactant1A",
    "reactant1BePerAMeV",
    "reactant2A",
    "reactant2BePerAMeV",
    "product1A",
    "product1BePerAMeV",
    "product2A",
    "product2BePerAMeV",
  ];
  for (const k of numKeys) {
    if (!isNonNegNum(spec[k])) {
      issues.push(`${k} must be a non-negative finite number`);
    }
  }
  if (issues.length === 0) {
    const rA = (spec.reactant1A as number) + (spec.reactant2A as number);
    const extraN = isNonNegNum(spec.extraNeutrons) ? spec.extraNeutrons : 0;
    const pA = (spec.product1A as number) + (spec.product2A as number) + extraN;
    if (rA !== pA) {
      issues.push(`nucleon number must be conserved (${rA} !== ${pA})`);
    }
    const rBe =
      (spec.reactant1A as number) * (spec.reactant1BePerAMeV as number) +
      (spec.reactant2A as number) * (spec.reactant2BePerAMeV as number);
    const pBe =
      (spec.product1A as number) * (spec.product1BePerAMeV as number) +
      (spec.product2A as number) * (spec.product2BePerAMeV as number);
    if (pBe <= rBe) {
      issues.push("products must have greater total binding energy than reactants");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveBeCurve(spec: Record<string, unknown>): DomainSolveOutput {
  const r1A = spec.reactant1A as number;
  const r1Be = spec.reactant1BePerAMeV as number;
  const r2A = spec.reactant2A as number;
  const r2Be = spec.reactant2BePerAMeV as number;
  const p1A = spec.product1A as number;
  const p1Be = spec.product1BePerAMeV as number;
  const p2A = spec.product2A as number;
  const p2Be = spec.product2BePerAMeV as number;

  const reactantsTotalBeMeV = r1A * r1Be + r2A * r2Be;
  const productsTotalBeMeV = p1A * p1Be + p2A * p2Be;
  const energyReleasedMeV = productsTotalBeMeV - reactantsTotalBeMeV;
  const energyReleasedJ = energyReleasedMeV * 1e6 * ALEVEL_ELEMENTARY_E;
  const massDefectU = energyReleasedMeV / ALEVEL_MEV_PER_U;
  const massDefectKg = energyReleasedJ / (ALEVEL_SPEED_C * ALEVEL_SPEED_C);
  const energyPerNucleonMeV = energyReleasedMeV / (r1A + r2A);

  const quantities: VerifiedQuantityMap = {
    reactantsTotalBeMeV,
    productsTotalBeMeV,
    energyReleasedMeV,
    energyReleasedJ,
    massDefectU,
    massDefectKg,
    energyPerNucleonMeV,
    peakStabilityAnchor:
      "iron-56 sits at the peak of the curve with the highest average binding energy per nucleon of about 8.8 MeV, making it the most stable nucleus",
    fissionVsFusionAnchor:
      "both fusion of light nuclei below nucleon number 56 and fission of heavy nuclei above 56 move products higher up the curve toward iron-56, increasing total binding energy and releasing energy",
    fusionPerKgAnchor:
      "fusion releases much more energy per nucleon and per kilogram than fission because the curve rises far more steeply on the low-A fusion side than it falls on the high-A fission side",
    bindingEnergyDefinitionAnchor:
      "binding energy is the work required to completely separate a nucleus into its individual constituent protons and neutrons",
    beCurveLorAnchor:
      "nuclear energy is released whenever products have a higher average binding energy per nucleon than reactants, so light nuclei undergo fusion and heavy nuclei undergo fission toward the iron-56 peak",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/binding-energy-per-nucleon/1.0.0",
    quantities,
    publicNumbers: [56, 8.8, r1A, p1A],
    publicLabels: ["Fe-56 peak (~8.8 MeV)", "A = 56"],
  };
}

function renderBeCurveSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const rxn = spec.reactionType as string;
  const r1A = spec.reactant1A as number;
  const r1Be = spec.reactant1BePerAMeV as number;
  const p1A = spec.product1A as number;
  const p1Be = spec.product1BePerAMeV as number;
  const r1Label = isNonEmptyStr(spec.reactant1Label) ? spec.reactant1Label : `A=${r1A}`;
  const p1Label = isNonEmptyStr(spec.product1Label) ? spec.product1Label : `A=${p1A}`;
  const hidden = makeHiddenSet(options);

  const plotL = 68;
  const plotR = 602;
  const plotT = 54;
  const plotB = 304;
  const toX = (a: number) => plotL + (a / 245) * (plotR - plotL);
  const toY = (be: number) => plotB - (be / 10) * (plotB - plotT);

  // Representative nuclear BE/A curve landmarks (including He-4 spike & Fe-56 peak)
  const curveData: [number, number][] = [
    [2, 1.11],
    [3, 2.83],
    [4, 7.07],
    [6, 5.33],
    [7, 5.61],
    [12, 7.68],
    [16, 7.98],
    [28, 8.45],
    [40, 8.55],
    [56, 8.79],
    [80, 8.7],
    [110, 8.56],
    [140, 8.35],
    [180, 8.05],
    [210, 7.82],
    [235, 7.59],
    [238, 7.57],
  ];
  const curvePts: [number, number][] = curveData.map(([a, b]) => [toX(a), toY(b)]);

  const publicNumbers: number[] = [0, 2, 4, 6, 8, 10, 40, 56, 80, 120, 160, 200, 240];
  const publicLabels: string[] = ["Fe-56 peak", "0", "2", "4", "6", "8", "10", "40", "80", "120", "160", "200", "240"];

  const gridParts: string[] = [];
  for (let a = 0; a <= 240; a += 40) {
    const gx = toX(a);
    gridParts.push(
      `<line x1="${fc(gx)}" y1="${plotT}" x2="${fc(gx)}" y2="${plotB}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
      svgText(gx, plotB + 16, String(a), { size: 10, anchor: "middle", fill: PALETTE.muted }),
    );
  }
  for (let b = 0; b <= 10; b += 2) {
    const gy = toY(b);
    gridParts.push(
      `<line x1="${plotL}" y1="${fc(gy)}" x2="${plotR}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
      svgText(plotL - 8, gy + 4, String(b), { size: 10, anchor: "end", fill: PALETTE.muted }),
    );
  }

  const defs = [
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-amber", PALETTE.amber),
  ].join("");

  const highlightR =
    !hidden.has("reactantsTotalBeMeV") && r1A >= 2 && r1Be > 0
      ? `<circle cx="${fc(toX(r1A))}" cy="${fc(toY(r1Be))}" r="5" fill="${PALETTE.red}" stroke="#ffffff" stroke-width="1.4"/>` +
        svgText(toX(r1A) + (r1A > 180 ? -10 : 10), toY(r1Be) + 14, r1Label, {
          size: 10,
          anchor: r1A > 180 ? "end" : "start",
          weight: 700,
          fill: PALETTE.red,
        })
      : "";
  const highlightP =
    !hidden.has("productsTotalBeMeV") && p1A >= 2 && p1Be > 0
      ? `<circle cx="${fc(toX(p1A))}" cy="${fc(toY(p1Be))}" r="5" fill="${PALETTE.green}" stroke="#ffffff" stroke-width="1.4"/>` +
        svgText(toX(p1A) + 10, toY(p1Be) - 8, p1Label, {
          size: 10,
          weight: 700,
          fill: PALETTE.green,
        })
      : "";

  const body = [
    svgText(24, 28, "Average Binding Energy per Nucleon (BE / A) vs Nucleon Number A", {
      size: 12.5,
      weight: 700,
    }),
    // Shaded regions
    `<rect x="${fc(toX(0))}" y="${plotT}" width="${fc(toX(56) - toX(0))}" height="${plotB - plotT}" fill="${PALETTE.tealSoft}" opacity="0.28"/>`,
    `<rect x="${fc(toX(56))}" y="${plotT}" width="${fc(toX(245) - toX(56))}" height="${plotB - plotT}" fill="${PALETTE.amberSoft}" opacity="0.24"/>`,
    ...gridParts,
    // Fe-56 peak line
    `<line x1="${fc(toX(56))}" y1="${plotT}" x2="${fc(toX(56))}" y2="${plotB}" stroke="${PALETTE.violet}" stroke-width="1.4" stroke-dasharray="5,4"/>`,
    `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<line x1="${plotL}" y1="${plotB}" x2="${plotR}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    // Main curve
    `<path d="${polylinePath(curvePts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`,
    `<circle cx="${fc(toX(56))}" cy="${fc(toY(8.79))}" r="4.6" fill="${PALETTE.violet}"/>`,
    svgText(toX(56) + 8, toY(8.79) - 10, "Fe-56 peak (most stable)", {
      size: 10.5,
      weight: 700,
      fill: PALETTE.violet,
    }),
    svgText(toX(4) + 8, toY(7.07) - 5, "He-4", { size: 9.5, fill: PALETTE.blue, weight: 600 }),
    // Region arrows
    `<line x1="${fc(toX(10))}" y1="240" x2="${fc(toX(48))}" y2="176" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#arr-teal)"/>`,
    svgText(toX(28), 266, "FUSION", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    svgText(toX(28), 280, "(light nuclei)", { size: 9.5, anchor: "middle", fill: PALETTE.teal }),
    `<line x1="${fc(toX(224))}" y1="196" x2="${fc(toX(118))}" y2="162" stroke="${PALETTE.amber}" stroke-width="2.2" marker-end="url(#arr-amber)"/>`,
    svgText(toX(176), 216, "FISSION (heavy nuclei)", {
      size: 11,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.amber,
    }),
    highlightR,
    highlightP,
    svgText((plotL + plotR) / 2, plotB + 36, "Nucleon number A", {
      size: 11,
      anchor: "middle",
      weight: 600,
    }),
    svgText(20, (plotT + plotB) / 2, "Average binding energy per nucleon (MeV)", {
      size: 11,
      anchor: "middle",
      weight: 600,
      rotate: `rotate(-90 20 ${(plotT + plotB) / 2})`,
    }),
    svgText(
      596,
      44,
      rxn === "fusion" ? "Focus: Light-nucleus fusion" : "Focus: Heavy-nucleus fission",
      { size: 10, anchor: "end", fill: PALETTE.muted },
    ),
  ].join("\n");

  return {
    visualFamily: "al-cg-binding-energy-per-nucleon",
    svgMarkup: svgWrap("Binding energy per nucleon versus nucleon number curve", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const bindingEnergyCurvePlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "al-cg-binding-energy-per-nucleon",
  summary:
    "AQA 3.8.1.6 BE/A vs nucleon number A stability curve (Fe-56 peak), fission vs fusion region analysis, and energy release ΔE.",
  requiredFields: beCurveFields,
  optionalFields: beCurveOptionalFields,
  physicalConstraints: [
    "Nucleon number conserved between reactants and products",
    "Total binding energy increases for exothermic nuclear reactions",
  ],
  probeSpecs: [
    {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fusion",
      reactant1A: 2,
      reactant1BePerAMeV: 1.11,
      reactant2A: 3,
      reactant2BePerAMeV: 2.83,
      product1A: 4,
      product1BePerAMeV: 7.07,
      product2A: 1,
      product2BePerAMeV: 0,
      reactant1Label: "H-2",
      product1Label: "He-4",
    },
    {
      kind: "al-cg-binding-energy-per-nucleon",
      reactionType: "fission",
      reactant1A: 235,
      reactant1BePerAMeV: 7.59,
      reactant2A: 1,
      reactant2BePerAMeV: 0,
      product1A: 141,
      product1BePerAMeV: 8.33,
      product2A: 92,
      product2BePerAMeV: 8.51,
      extraNeutrons: 3,
      reactant1Label: "U-235",
      product1Label: "Ba-141",
      product2Label: "Kr-92",
    },
  ],
  validate: validateBeCurve,
  solve: solveBeCurve,
  renderSvg: renderBeCurveSvg,
};

/* ========================================================================== */
/*  4. al-cg-nuclear-energy-levels (3.8.1.4, quantum-nuclear)                 */
/* ========================================================================== */

const nucLevelsFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-nuclear-energy-levels"] },
  { name: "decayMode", type: "string", enumValues: ["beta-minus", "alpha"] },
  { name: "parentLabel", type: "string" },
  { name: "daughterLabel", type: "string" },
  { name: "parentEnergyMeV", type: "number", unit: "MeV", bounds: "0.3 <= Ep <= 8.0" },
  { name: "excited2MeV", type: "number", unit: "MeV", bounds: "0.1 <= E2 < Ep" },
  { name: "excited1MeV", type: "number", unit: "MeV", bounds: "0.05 <= E1 < E2" },
];

const nucLevelsOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "metastable", type: "boolean" },
];

function validateNucLevels(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-nuclear-energy-levels") {
    issues.push('kind must be "al-cg-nuclear-energy-levels"');
  }
  if (spec.decayMode !== "beta-minus" && spec.decayMode !== "alpha") {
    issues.push('decayMode must be "beta-minus" or "alpha"');
  }
  if (!isNonEmptyStr(spec.parentLabel) || !isNonEmptyStr(spec.daughterLabel)) {
    issues.push("parentLabel and daughterLabel must be non-empty strings");
  }
  if (
    !isPosNum(spec.parentEnergyMeV) ||
    !isPosNum(spec.excited2MeV) ||
    !isPosNum(spec.excited1MeV)
  ) {
    issues.push("parentEnergyMeV, excited2MeV, and excited1MeV must be positive finite numbers");
  } else if (
    !(spec.excited1MeV < spec.excited2MeV && spec.excited2MeV < spec.parentEnergyMeV)
  ) {
    issues.push("energy levels must satisfy 0 < excited1MeV < excited2MeV < parentEnergyMeV");
  }
  return { valid: issues.length === 0, issues };
}

function solveNucLevels(spec: Record<string, unknown>): DomainSolveOutput {
  const eP = spec.parentEnergyMeV as number;
  const e2 = spec.excited2MeV as number;
  const e1 = spec.excited1MeV as number;

  const gammaUpperMeV = e2 - e1;
  const gammaLowerMeV = e1;
  const gammaDirectMeV = e2;
  const gammaUpperJ = gammaUpperMeV * 1e6 * ALEVEL_ELEMENTARY_E;
  const gammaLowerJ = gammaLowerMeV * 1e6 * ALEVEL_ELEMENTARY_E;
  const gammaUpperFreqHz = gammaUpperJ / ALEVEL_PLANCK_H;
  const gammaLowerFreqHz = gammaLowerJ / ALEVEL_PLANCK_H;
  const gammaUpperWavelengthPm = ((ALEVEL_PLANCK_H * ALEVEL_SPEED_C) / gammaUpperJ) * 1e12;
  const gammaLowerWavelengthPm = ((ALEVEL_PLANCK_H * ALEVEL_SPEED_C) / gammaLowerJ) * 1e12;
  const maxParticleKeMeV = eP - e2;
  const altParticleKeMeV = eP - e1;

  const quantities: VerifiedQuantityMap = {
    gammaUpperMeV,
    gammaLowerMeV,
    gammaDirectMeV,
    gammaUpperJ,
    gammaLowerJ,
    gammaUpperFreqHz,
    gammaLowerFreqHz,
    gammaUpperWavelengthPm,
    gammaLowerWavelengthPm,
    maxParticleKeMeV,
    altParticleKeMeV,
    discreteGammaAnchor:
      "nucleons occupy discrete quantised nuclear energy levels, so gamma photons are emitted only at specific discrete energies equal to the energy difference between levels",
    tc99mMetastableAnchor:
      "technetium-99m remains in a metastable excited state with a six-hour half-life and de-excites by pure gamma emission without emitting damaging alpha or beta particles",
    betaNeutrinoAnchor:
      "in beta-minus decay the available transition energy is shared continuously between the beta particle and an electron antineutrino, conserving energy and lepton number",
    gammaNuclideAnchor:
      "gamma de-excitation releases excess nuclear excitation energy as a high-energy photon while leaving both the proton number Z and nucleon number A unchanged",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/nuclear-energy-levels/1.0.0",
    quantities,
    publicNumbers: [eP, e2, e1, 0],
    publicLabels: [
      `${fmtSvgNum(eP, 3)} MeV`,
      `${fmtSvgNum(e2, 3)} MeV`,
      `${fmtSvgNum(e1, 3)} MeV`,
      "0 MeV",
    ],
  };
}

function renderNucLevelsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.decayMode as string;
  const pLab = spec.parentLabel as string;
  const dLab = spec.daughterLabel as string;
  const eP = spec.parentEnergyMeV as number;
  const e2 = spec.excited2MeV as number;
  const e1 = spec.excited1MeV as number;
  const metastable = Boolean(spec.metastable);
  const hidden = makeHiddenSet(options);

  const yTop = 74;
  const yGround = 304;
  const mapY = (e: number) => yGround - (e / eP) * (yGround - yTop);
  const yP = mapY(eP);
  const y2 = mapY(e2);
  const y1 = mapY(e1);

  const defs = [
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-violet", PALETTE.violet),
  ].join("");

  const ePLab = `${fmtSvgNum(eP, 3)} MeV`;
  const e2Lab = `${fmtSvgNum(e2, 3)} MeV`;
  const e1Lab = `${fmtSvgNum(e1, 3)} MeV`;
  const publicNumbers = [eP, e2, e1, 0];
  const publicLabels = [ePLab, e2Lab, e1Lab, "0 MeV", "0 MeV (ground)"];
  const partSym = mode === "beta-minus" ? "β⁻" : "α";

  const body = [
    svgText(24, 28, `Nuclear Energy-Level Decay Scheme (${pLab} → ${dLab})`, {
      size: 13,
      weight: 700,
    }),
    // Energy vertical axis
    `<line x1="56" y1="312" x2="56" y2="56" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#arr-blue)"/>`,
    svgText(26, 188, "Nuclear Energy (MeV)", {
      size: 11,
      anchor: "middle",
      weight: 600,
      rotate: "rotate(-90 26 188)",
    }),
    // Parent level (left)
    `<line x1="92" y1="${fc(yP)}" x2="218" y2="${fc(yP)}" stroke="${PALETTE.ink}" stroke-width="3"/>`,
    svgText(155, yP - 10, `${pLab} (parent)`, { size: 11.5, anchor: "middle", weight: 700 }),
    svgText(155, yP + 16, ePLab, { size: 10.5, anchor: "middle", fill: PALETTE.muted }),
    // Daughter levels (right)
    `<line x1="330" y1="${fc(y2)}" x2="528" y2="${fc(y2)}" stroke="${PALETTE.blue}" stroke-width="2.4"/>`,
    svgText(538, y2 + 4, e2Lab, { size: 10.5, weight: 600, fill: PALETTE.blue }),
    `<line x1="330" y1="${fc(y1)}" x2="528" y2="${fc(y1)}" stroke="${PALETTE.violet}" stroke-width="${metastable ? 3.2 : 2.4}"/>`,
    svgText(538, y1 + 4, metastable ? `${e1Lab} (metastable)` : e1Lab, {
      size: 10.5,
      weight: 600,
      fill: PALETTE.violet,
    }),
    `<line x1="330" y1="${fc(yGround)}" x2="528" y2="${fc(yGround)}" stroke="${PALETTE.ink}" stroke-width="3"/>`,
    svgText(538, yGround + 4, "0 MeV (ground)", { size: 10.5, weight: 700 }),
    svgText(429, yGround + 26, `${dLab} daughter nucleus`, {
      size: 11.5,
      anchor: "middle",
      weight: 700,
    }),
    // Particle decay arrows
    `<line x1="216" y1="${fc(yP)}" x2="328" y2="${fc(y2)}" stroke="${PALETTE.red}" stroke-width="2" stroke-dasharray="5,3" marker-end="url(#arr-red)"/>`,
    svgText(278, (yP + y2) / 2 - 10, `${partSym} decay`, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.red,
    }),
    `<line x1="208" y1="${fc(yP)}" x2="328" y2="${fc(y1)}" stroke="${PALETTE.red}" stroke-width="1.5" stroke-dasharray="3,3" marker-end="url(#arr-red)"/>`,
    // Gamma transitions
    `<line x1="382" y1="${fc(y2 + 2)}" x2="382" y2="${fc(y1 - 4)}" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#arr-blue)"/>`,
    svgText(392, (y2 + y1) / 2 + 4, hidden.has("gammaUpperMeV") ? "γ₁ (?)" : "γ₁", {
      size: 11,
      weight: 700,
      fill: PALETTE.blue,
    }),
    `<line x1="432" y1="${fc(y1 + 2)}" x2="432" y2="${fc(yGround - 4)}" stroke="${PALETTE.violet}" stroke-width="2.2" marker-end="url(#arr-violet)"/>`,
    svgText(442, (y1 + yGround) / 2 + 4, hidden.has("gammaLowerMeV") ? "γ₂ (?)" : "γ₂", {
      size: 11,
      weight: 700,
      fill: PALETTE.violet,
    }),
    `<line x1="484" y1="${fc(y2 + 2)}" x2="484" y2="${fc(yGround - 4)}" stroke="${PALETTE.teal}" stroke-width="1.8" stroke-dasharray="4,3" marker-end="url(#arr-blue)"/>`,
    svgText(494, (y2 + yGround) / 2 + 4, "γ₃", {
      size: 10.5,
      weight: 600,
      fill: PALETTE.teal,
    }),
  ].join("\n");

  return {
    visualFamily: "al-cg-nuclear-energy-levels",
    svgMarkup: svgWrap("Nuclear energy-level decay scheme", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const nuclearEnergyLevelsPlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "al-cg-nuclear-energy-levels",
  summary:
    "AQA 3.8.1.4 core nuclear energy-level decay diagrams, discrete gamma photon de-excitation hf = ΔE, and Tc-99m metastable decay.",
  requiredFields: nucLevelsFields,
  optionalFields: nucLevelsOptionalFields,
  physicalConstraints: ["0 < excited1MeV < excited2MeV < parentEnergyMeV"],
  probeSpecs: [
    {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Co-60",
      daughterLabel: "Ni-60",
      parentEnergyMeV: 2.82,
      excited2MeV: 2.5,
      excited1MeV: 1.33,
    },
    {
      kind: "al-cg-nuclear-energy-levels",
      decayMode: "beta-minus",
      parentLabel: "Mo-99",
      daughterLabel: "Tc-99",
      parentEnergyMeV: 1.36,
      excited2MeV: 0.92,
      excited1MeV: 0.14,
      metastable: true,
    },
  ],
  validate: validateNucLevels,
  solve: solveNucLevels,
  renderSvg: renderNucLevelsSvg,
};

/* ========================================================================== */
/*  5. al-cg-radial-field-potential-graphs (3.7.2.3 & 3.7.3.3, fields)        */
/* ========================================================================== */

const radialFieldFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-radial-field-potential-graphs"] },
  { name: "fieldKind", type: "string", enumValues: ["gravitational", "electric-positive"] },
  { name: "sourceStrength", type: "number", bounds: "GM (m^3 s^-2) or kQ (V m), > 0" },
  { name: "rSurface", type: "number", bounds: "> 0 (in 10^6 m for grav, or m for electric)" },
  { name: "r1", type: "number", bounds: "rSurface <= r1 < r2" },
  { name: "r2", type: "number", bounds: "r1 < r2 <= 4 * rSurface" },
  { name: "testValue", type: "number", bounds: "mass in kg (grav) or charge in uC (electric)" },
];

function validateRadialField(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-radial-field-potential-graphs") {
    issues.push('kind must be "al-cg-radial-field-potential-graphs"');
  }
  if (spec.fieldKind !== "gravitational" && spec.fieldKind !== "electric-positive") {
    issues.push('fieldKind must be "gravitational" or "electric-positive"');
  }
  if (!isPosNum(spec.sourceStrength)) issues.push("sourceStrength must be positive");
  if (!isPosNum(spec.rSurface) || !isPosNum(spec.r1) || !isPosNum(spec.r2)) {
    issues.push("rSurface, r1, and r2 must be positive finite numbers");
  } else if (!(spec.rSurface <= spec.r1 && spec.r1 < spec.r2)) {
    issues.push("radii must satisfy rSurface <= r1 < r2");
  }
  if (!isPosNum(spec.testValue)) issues.push("testValue must be positive");
  return { valid: issues.length === 0, issues };
}

function solveRadialField(spec: Record<string, unknown>): DomainSolveOutput {
  const isGrav = spec.fieldKind === "gravitational";
  const strength = spec.sourceStrength as number; // GM (m^3 s^-2) or kQ (V m)
  const r1Raw = spec.r1 as number;
  const r2Raw = spec.r2 as number;
  const testVal = spec.testValue as number;

  const rScale = isGrav ? 1e6 : 1;
  const r1M = r1Raw * rScale;
  const r2M = r2Raw * rScale;
  const drM = r2M - r1M;

  const fieldAtR1 = strength / (r1M * r1M);
  const fieldAtR2 = strength / (r2M * r2M);
  const rMidM = 0.5 * (r1M + r2M);
  const fieldAtMid = strength / (rMidM * rMidM);

  const exactDeltaVMag = strength * (1 / r1M - 1 / r2M);
  const trapeziumDeltaVMag = 0.5 * (fieldAtR1 + fieldAtR2) * drM;
  const potentialAtR1 = (isGrav ? -1 : 1) * (strength / r1M);
  const potentialAtR2 = (isGrav ? -1 : 1) * (strength / r2M);
  const workDoneJ = isGrav
    ? testVal * exactDeltaVMag
    : testVal * 1e-6 * exactDeltaVMag;
  const averageGradientMag = exactDeltaVMag / drM;

  const quantities: VerifiedQuantityMap = {
    fieldAtR1,
    fieldAtR2,
    fieldAtMid,
    exactDeltaVMag,
    exactDeltaVMJPerKg: exactDeltaVMag / 1e6,
    trapeziumDeltaVMag,
    trapeziumDeltaVMJPerKg: trapeziumDeltaVMag / 1e6,
    potentialAtR1,
    potentialAtR2,
    workDoneJ,
    averageGradientMag,
    areaUnderFieldAnchor:
      "the shaded area under the radial field strength versus distance graph between two radii equals the magnitude of the change in potential between those points",
    potentialGradientAnchor:
      "field strength equals the negative gradient of the potential versus distance graph, so the steepest potential gradient occurs closest to the surface",
    signComparisonAnchor:
      "gravitational potential is always negative and rises toward zero at infinity because gravity is attractive, whereas electric potential around a positive charge is positive and falls toward zero at infinity",
    trapeziumOverestimateAnchor:
      "a single trapezium chord lies above the concave-up inverse-square curve, so it slightly overestimates the true area and exact change in potential",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/radial-field-potential-graphs/1.0.0",
    quantities,
    publicNumbers: [r1Raw, r2Raw],
    publicLabels: [fmtSvgNum(r1Raw, 3), fmtSvgNum(r2Raw, 3)],
  };
}

function renderRadialFieldSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const isGrav = spec.fieldKind === "gravitational";
  const strength = spec.sourceStrength as number;
  const rSurf = spec.rSurface as number;
  const r1 = spec.r1 as number;
  const r2 = spec.r2 as number;
  const hidden = makeHiddenSet(options);

  const rScale = isGrav ? 1e6 : 1;
  const rMax = Math.max(r2 * 1.28, rSurf * 3.0);
  const fSurf = strength / ((rSurf * rScale) ** 2);
  const vSurfMag = strength / (rSurf * rScale);

  // Left panel: field vs r (x: 56..304, y: 60..294)
  const lL = 58;
  const lR = 304;
  const lT = 62;
  const lB = 294;
  const toLX = (r: number) => lL + (r / rMax) * (lR - lL);
  const toLY = (f: number) => lB - (f / (fSurf * 1.12)) * (lB - lT);

  // Right panel: V vs r (x: 368..614, y: 62..294)
  const rL = 370;
  const rR = 616;
  const rT = 62;
  const rB = 294;
  const toRX = (r: number) => rL + (r / rMax) * (rR - rL);
  const toRY = (vSigned: number) =>
    isGrav
      ? rT + (Math.abs(vSigned) / (vSurfMag * 1.12)) * (rB - rT)
      : rB - (vSigned / (vSurfMag * 1.12)) * (rB - rT);

  const fCurve: [number, number][] = [];
  const vCurve: [number, number][] = [];
  for (let i = 0; i <= 50; i += 1) {
    const r = rSurf + ((rMax - rSurf) * i) / 50;
    const rM = r * rScale;
    fCurve.push([toLX(r), toLY(strength / (rM * rM))]);
    const vSigned = (isGrav ? -1 : 1) * (strength / rM);
    vCurve.push([toRX(r), toRY(vSigned)]);
  }

  // Shaded strip under field curve from r1 to r2
  const stripPts: [number, number][] = [[toLX(r1), lB]];
  for (let i = 0; i <= 20; i += 1) {
    const r = r1 + ((r2 - r1) * i) / 20;
    const rM = r * rScale;
    stripPts.push([toLX(r), toLY(strength / (rM * rM))]);
  }
  stripPts.push([toLX(r2), lB]);

  const f1 = strength / ((r1 * rScale) ** 2);
  const f2 = strength / ((r2 * rScale) ** 2);
  const publicNumbers: number[] = [rSurf, r1, r2];
  const publicLabels: string[] = [fmtAxisTick(rSurf), fmtAxisTick(r1), fmtAxisTick(r2)];

  const f1Label = hidden.has("fieldAtR1") ? "" : fmtSvgNum(f1, 3);
  const f2Label = hidden.has("fieldAtR2") ? "" : fmtSvgNum(f2, 3);
  if (f1Label) {
    publicNumbers.push(Number(f1.toPrecision(3)));
    publicLabels.push(f1Label);
  }
  if (f2Label) {
    publicNumbers.push(Number(f2.toPrecision(3)));
    publicLabels.push(f2Label);
  }

  const rUnit = isGrav ? "10⁶ m" : "m";
  const fTitle = isGrav ? "g (N kg⁻¹)" : "E (V m⁻¹)";
  const vTitle = isGrav ? "V (MJ kg⁻¹)" : "V (kV)";
  const vZeroY = isGrav ? rT : rB;

  const body = [
    svgText(
      24,
      28,
      isGrav
        ? "Radial Gravitational Field Strength g–r & Potential V–r Graphs"
        : "Radial Electric Field Strength E–r & Potential V–r Graphs (+Q)",
      { size: 12.5, weight: 700 },
    ),
    // Subtle background grid on left panel (MS 3.8 strip visual)
    ...[1, 2, 3, 4].map(
      (i) =>
        `<line x1="${fc(lL + ((lR - lL) * i) / 4)}" y1="${lT}" x2="${fc(lL + ((lR - lL) * i) / 4)}" y2="${lB}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    ),
    ...[1, 2, 3, 4].map(
      (i) =>
        `<line x1="${lL}" y1="${fc(lT + ((lB - lT) * i) / 4)}" x2="${lR}" y2="${fc(lT + ((lB - lT) * i) / 4)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    ),
    // Shaded area = |ΔV|
    `<path d="${polylinePath(stripPts)} Z" fill="${PALETTE.blueSoft}" opacity="0.8"/>`,
    `<line x1="${fc(toLX(r1))}" y1="${fc(toLY(f1))}" x2="${fc(toLX(r2))}" y2="${fc(toLY(f2))}" stroke="${PALETTE.amber}" stroke-width="1.6" stroke-dasharray="4,3"/>`,
    // Axes left
    `<line x1="${lL}" y1="${lT}" x2="${lL}" y2="${lB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<line x1="${lL}" y1="${lB}" x2="${lR}" y2="${lB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<path d="${polylinePath(fCurve)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`,
    `<circle cx="${fc(toLX(r1))}" cy="${fc(toLY(f1))}" r="3.6" fill="${PALETTE.blue}"/>`,
    `<circle cx="${fc(toLX(r2))}" cy="${fc(toLY(f2))}" r="3.6" fill="${PALETTE.blue}"/>`,
    svgText((toLX(r1) + toLX(r2)) / 2, lB - 14, "Area = |ΔV|", {
      size: 10,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.blue,
    }),
    svgText(toLX(r1), lB + 15, fmtAxisTick(r1), { size: 10, anchor: "middle", fill: PALETTE.ink }),
    svgText(toLX(r2), lB + 15, fmtAxisTick(r2), { size: 10, anchor: "middle", fill: PALETTE.ink }),
    f1Label
      ? svgText(toLX(r1) + 5, toLY(f1) - 6, f1Label, { size: 9.5, fill: PALETTE.blue, weight: 600 })
      : "",
    f2Label
      ? svgText(toLX(r2) + 5, toLY(f2) - 6, f2Label, { size: 9.5, fill: PALETTE.blue, weight: 600 })
      : "",
    svgText(lL, lT - 10, fTitle, { size: 11, weight: 700, fill: PALETTE.blue }),
    svgText((lL + lR) / 2, lB + 35, `Distance r (${rUnit})`, { size: 10.5, anchor: "middle", weight: 600 }),
    // Right panel: V-r
    ...[1, 2, 3, 4].map(
      (i) =>
        `<line x1="${rL}" y1="${fc(rT + ((rB - rT) * i) / 4)}" x2="${rR}" y2="${fc(rT + ((rB - rT) * i) / 4)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
    ),
    `<line x1="${rL}" y1="${rT}" x2="${rL}" y2="${rB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<line x1="${rL}" y1="${fc(vZeroY)}" x2="${rR}" y2="${fc(vZeroY)}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<path d="${polylinePath(vCurve)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.5"/>`,
    `<line x1="${fc(toRX(r1))}" y1="${fc(vZeroY)}" x2="${fc(toRX(r1))}" y2="${fc(toRY((isGrav ? -1 : 1) * strength / (r1 * rScale)))}" stroke="${PALETTE.teal}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
    `<line x1="${fc(toRX(r2))}" y1="${fc(vZeroY)}" x2="${fc(toRX(r2))}" y2="${fc(toRY((isGrav ? -1 : 1) * strength / (r2 * rScale)))}" stroke="${PALETTE.teal}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
    svgText(rL, rT - 10, vTitle, { size: 11, weight: 700, fill: PALETTE.teal }),
    svgText(rL - 6, vZeroY + 4, "0", { size: 10, anchor: "end", fill: PALETTE.muted }),
    svgText(toRX(r1), isGrav ? rT - 6 : rB + 15, "r₁", { size: 10, anchor: "middle", fill: PALETTE.teal, weight: 600 }),
    svgText(toRX(r2), isGrav ? rT - 6 : rB + 15, "r₂", { size: 10, anchor: "middle", fill: PALETTE.teal, weight: 600 }),
    svgText((rL + rR) / 2, rB + 35, `Distance r (${rUnit})`, { size: 10.5, anchor: "middle", weight: 600 }),
    svgText(
      493,
      isGrav ? 276 : 96,
      isGrav ? "g = −ΔV / Δr (gradient)" : "E = ΔV / Δr (magnitude)",
      { size: 10, anchor: "middle", fill: PALETTE.teal, weight: 600 },
    ),
  ]
    .filter(Boolean)
    .join("\n");

  return {
    visualFamily: "al-cg-radial-field-potential-graphs",
    svgMarkup: svgWrap("Radial field strength and potential versus distance graphs", "", body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const radialFieldPotentialPlugin: DomainKindPlugin = {
  domain: "fields",
  kind: "al-cg-radial-field-potential-graphs",
  summary:
    "AQA 3.7.2.3 & 3.7.3.3 radial g–r/V–r and E–r/V–r graphs with MS 3.8 shaded strip area = ΔV and potential gradient.",
  requiredFields: radialFieldFields,
  physicalConstraints: [
    "rSurface <= r1 < r2",
    "Field follows 1/r^2 and potential follows 1/r outside spherical source",
  ],
  probeSpecs: [
    {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "gravitational",
      sourceStrength: 3.99e14,
      rSurface: 6.4,
      r1: 8.0,
      r2: 12.0,
      testValue: 500,
    },
    {
      kind: "al-cg-radial-field-potential-graphs",
      fieldKind: "electric-positive",
      sourceStrength: 18000,
      rSurface: 0.1,
      r1: 0.2,
      r2: 0.4,
      testValue: 2.5,
    },
  ],
  validate: validateRadialField,
  solve: solveRadialField,
  renderSvg: renderRadialFieldSvg,
};

/* ========================================================================== */
/*  6. al-cg-shm-time-domain-graphs (3.6.1.2–3.6.1.3, optics-shm)             */
/* ========================================================================== */

const shmTimeFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-shm-time-domain-graphs"] },
  { name: "panelMode", type: "string", enumValues: ["kinematics", "energy-time"] },
  { name: "amplitudeMm", type: "number", unit: "mm", bounds: "5 <= A <= 120" },
  { name: "periodS", type: "number", unit: "s", bounds: "0.2 <= T <= 4.0" },
  { name: "massKg", type: "number", unit: "kg", bounds: "0.05 <= m <= 2.0" },
  { name: "queryTimeS", type: "number", unit: "s", bounds: "0.02 <= t <= periodS" },
];

function validateShmTime(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-shm-time-domain-graphs") {
    issues.push('kind must be "al-cg-shm-time-domain-graphs"');
  }
  if (spec.panelMode !== "kinematics" && spec.panelMode !== "energy-time") {
    issues.push('panelMode must be "kinematics" or "energy-time"');
  }
  if (!isPosNum(spec.amplitudeMm) || spec.amplitudeMm < 5 || spec.amplitudeMm > 120) {
    issues.push("amplitudeMm must be in [5, 120] mm");
  }
  if (!isPosNum(spec.periodS) || spec.periodS < 0.2 || spec.periodS > 4.0) {
    issues.push("periodS must be in [0.2, 4.0] s");
  }
  if (!isPosNum(spec.massKg) || spec.massKg < 0.05 || spec.massKg > 2.0) {
    issues.push("massKg must be in [0.05, 2.0] kg");
  }
  if (
    !isPosNum(spec.queryTimeS) ||
    (isPosNum(spec.periodS) && spec.queryTimeS > spec.periodS)
  ) {
    issues.push("queryTimeS must lie in (0, periodS]");
  }
  return { valid: issues.length === 0, issues };
}

function solveShmTime(spec: Record<string, unknown>): DomainSolveOutput {
  const aMm = spec.amplitudeMm as number;
  const T = spec.periodS as number;
  const m = spec.massKg as number;
  const t = spec.queryTimeS as number;

  const aM = aMm / 1000;
  const frequencyHz = 1 / T;
  const omegaRadPerS = (2 * Math.PI) / T;
  const displacementAtTMm = aMm * Math.cos(omegaRadPerS * t);
  const displacementAtTM = aM * Math.cos(omegaRadPerS * t);
  const velocityAtTMPerS = -omegaRadPerS * aM * Math.sin(omegaRadPerS * t);
  const speedAtTMPerS = Math.abs(velocityAtTMPerS);
  const accelAtTMPerS2 = -(omegaRadPerS * omegaRadPerS) * displacementAtTM;
  const vMaxMPerS = omegaRadPerS * aM;
  const aMaxMPerS2 = omegaRadPerS * omegaRadPerS * aM;
  const totalEnergyJ = 0.5 * m * vMaxMPerS * vMaxMPerS;
  const kineticEnergyAtTJ = 0.5 * m * velocityAtTMPerS * velocityAtTMPerS;
  const potentialEnergyAtTJ = totalEnergyJ - kineticEnergyAtTJ;
  const energyFrequencyHz = 2 * frequencyHz;

  const quantities: VerifiedQuantityMap = {
    frequencyHz,
    omegaRadPerS,
    displacementAtTMm,
    displacementAtTM,
    velocityAtTMPerS,
    speedAtTMPerS,
    accelAtTMPerS2,
    vMaxMPerS,
    aMaxMPerS2,
    totalEnergyJ,
    totalEnergyMJ: totalEnergyJ * 1e3,
    kineticEnergyAtTJ,
    potentialEnergyAtTJ,
    energyFrequencyHz,
    phaseVelocityAnchor:
      "velocity leads displacement by a quarter of a cycle or pi/2 radians, reaching maximum speed as displacement passes through zero",
    phaseAccelAnchor:
      "acceleration is always in antiphase with displacement with a phase difference of pi radians because acceleration equals minus omega squared times displacement",
    energyTimePeriodAnchor:
      "kinetic energy and potential energy each oscillate between zero and the constant total energy twice per full cycle with period T/2 and frequency 2f",
    gradientLinkAnchor:
      "velocity at any instant equals the gradient of the displacement-time graph and acceleration equals the gradient of the velocity-time graph",
    shmTimeLorAnchor:
      "undamped simple harmonic motion obeys x = A cos(omega t), linking sinusoidal displacement, velocity, and acceleration curves via quarter-cycle phase shifts and gradients while kinetic and potential energy exchange at twice the oscillation frequency",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/shm-time-domain-graphs/1.0.0",
    quantities,
    publicNumbers: [aMm, T],
    publicLabels: [`A = ${fmtAxisTick(aMm)} mm`, `T = ${fmtAxisTick(T)} s`],
  };
}

function renderShmTimeSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.panelMode as string;
  const aMm = spec.amplitudeMm as number;
  const T = spec.periodS as number;
  const hidden = makeHiddenSet(options);

  const publicNumbers: number[] = [0, aMm, T, T / 4, T / 2, (3 * T) / 4];
  const publicLabels: string[] = [
    "0",
    `+A`,
    `−A`,
    `${fmtAxisTick(T)}`,
    `T/4`,
    `T/2`,
    `3T/4`,
    `T`,
  ];

  if (mode === "energy-time") {
    const plotL = 74;
    const plotR = 594;
    const plotT = 66;
    const plotB = 292;
    const toX = (frac: number) => plotL + frac * (plotR - plotL);
    const toY = (frac: number) => plotB - frac * (plotB - plotT - 14);

    const ekPts: [number, number][] = [];
    const epPts: [number, number][] = [];
    for (let i = 0; i <= 80; i += 1) {
      const f = i / 80; // 0..1 of period T
      const phi = 2 * Math.PI * f;
      epPts.push([toX(f), toY(Math.cos(phi) ** 2)]);
      ekPts.push([toX(f), toY(Math.sin(phi) ** 2)]);
    }

    const body = [
      svgText(24, 28, `Undamped SHM Energy–Time Curves (x = A cos(ωt), T = ${fmtAxisTick(T)} s)`, {
        size: 12.5,
        weight: 700,
      }),
      // Quarter-period guides
      ...[0.25, 0.5, 0.75, 1.0].map(
        (f) =>
          `<line x1="${fc(toX(f))}" y1="${plotT}" x2="${fc(toX(f))}" y2="${plotB}" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
      ),
      // Axes
      `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${plotL}" y1="${plotB}" x2="${plotR}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      // Total energy line
      `<line x1="${plotL}" y1="${fc(toY(1))}" x2="${plotR}" y2="${fc(toY(1))}" stroke="${PALETTE.ink}" stroke-width="2" stroke-dasharray="6,4"/>`,
      svgText(plotL - 8, toY(1) + 4, hidden.has("totalEnergyJ") ? "Eₜₒₜ" : "Eₜₒₜ", {
        size: 10.5,
        anchor: "end",
        weight: 700,
      }),
      svgText(plotL - 8, toY(0.5) + 4, "½ Eₜₒₜ", { size: 9.5, anchor: "end", fill: PALETTE.muted }),
      svgText(plotL - 8, plotB + 4, "0", { size: 10, anchor: "end", fill: PALETTE.muted }),
      // Curves
      `<path d="${polylinePath(epPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`,
      `<path d="${polylinePath(ekPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.5"/>`,
      // X-axis tick labels
      svgText(toX(0), plotB + 17, "0", { size: 10.5, anchor: "middle" }),
      svgText(toX(0.25), plotB + 17, "T/4", { size: 10.5, anchor: "middle" }),
      svgText(toX(0.5), plotB + 17, "T/2", { size: 10.5, anchor: "middle" }),
      svgText(toX(0.75), plotB + 17, "3T/4", { size: 10.5, anchor: "middle" }),
      svgText(toX(1.0), plotB + 17, `T (${fmtAxisTick(T)} s)`, { size: 10.5, anchor: "middle", weight: 600 }),
      svgText((plotL + plotR) / 2, plotB + 38, "Time t", { size: 11, anchor: "middle", weight: 600 }),
      svgText(20, (plotT + plotB) / 2, "Energy", {
        size: 11,
        anchor: "middle",
        weight: 600,
        rotate: `rotate(-90 20 ${(plotT + plotB) / 2})`,
      }),
      // Legend
      `<line x1="110" y1="346" x2="136" y2="346" stroke="${PALETTE.blue}" stroke-width="2.5"/>`,
      svgText(142, 350, "Potential energy Eₚ", { size: 10.5, fill: PALETTE.blue, weight: 600 }),
      `<line x1="286" y1="346" x2="312" y2="346" stroke="${PALETTE.red}" stroke-width="2.5"/>`,
      svgText(318, 350, "Kinetic energy Eₖ", { size: 10.5, fill: PALETTE.red, weight: 600 }),
      `<line x1="454" y1="346" x2="480" y2="346" stroke="${PALETTE.ink}" stroke-width="2" stroke-dasharray="5,3"/>`,
      svgText(486, 350, "Total energy Eₜₒₜ", { size: 10.5, weight: 600 }),
    ].join("\n");

    return {
      visualFamily: "al-cg-shm-time-domain-graphs",
      svgMarkup: svgWrap("Undamped SHM kinetic, potential, and total energy versus time", "", body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Multi-panel x-t, v-t, a-t
  const plotL = 78;
  const plotR = 594;
  const panels: Array<{
    title: string;
    midY: number;
    halfH: number;
    color: string;
    fn: (phi: number) => number;
    posLab: string;
    negLab: string;
  }> = [
    {
      title: "x (mm)",
      midY: 86,
      halfH: 30,
      color: PALETTE.blue,
      fn: (phi) => Math.cos(phi),
      posLab: `+${fmtAxisTick(aMm)}`,
      negLab: `−${fmtAxisTick(aMm)}`,
    },
    {
      title: "v (m s⁻¹)",
      midY: 184,
      halfH: 30,
      color: PALETTE.teal,
      fn: (phi) => -Math.sin(phi),
      posLab: "+vₘₐₓ",
      negLab: "−vₘₐₓ",
    },
    {
      title: "a (m s⁻²)",
      midY: 282,
      halfH: 30,
      color: PALETTE.red,
      fn: (phi) => -Math.cos(phi),
      posLab: "+aₘₐₓ",
      negLab: "−aₘₐₓ",
    },
  ];

  const toX = (frac: number) => plotL + (frac / 1.25) * (plotR - plotL);
  const parts: string[] = [
    svgText(24, 26, `Undamped SHM Time Graphs: x = A cos(ωt) (A = ${fmtAxisTick(aMm)} mm, T = ${fmtAxisTick(T)} s)`, {
      size: 12.5,
      weight: 700,
    }),
  ];

  for (const frac of [0.25, 0.5, 0.75, 1.0, 1.25]) {
    parts.push(
      `<line x1="${fc(toX(frac))}" y1="48" x2="${fc(toX(frac))}" y2="320" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
    );
  }

  for (const p of panels) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 80; i += 1) {
      const frac = (1.25 * i) / 80;
      const phi = 2 * Math.PI * frac;
      pts.push([toX(frac), p.midY - p.halfH * p.fn(phi)]);
    }
    parts.push(
      `<line x1="${plotL}" y1="${p.midY - p.halfH - 6}" x2="${plotL}" y2="${p.midY + p.halfH + 6}" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      `<line x1="${plotL}" y1="${p.midY}" x2="${plotR}" y2="${p.midY}" stroke="${PALETTE.slate}" stroke-width="1.2"/>`,
      `<path d="${polylinePath(pts)}" fill="none" stroke="${p.color}" stroke-width="2.4"/>`,
      svgText(plotL - 8, p.midY - p.halfH + 4, p.posLab, { size: 9.5, anchor: "end", fill: p.color, weight: 600 }),
      svgText(plotL - 8, p.midY + p.halfH + 4, p.negLab, { size: 9.5, anchor: "end", fill: p.color }),
      svgText(plotR + 4, p.midY + 4, p.title, { size: 9.5, fill: p.color, weight: 700 }),
    );
  }

  parts.push(
    svgText(toX(0), 336, "0", { size: 10, anchor: "middle" }),
    svgText(toX(0.25), 336, "T/4", { size: 10, anchor: "middle" }),
    svgText(toX(0.5), 336, "T/2", { size: 10, anchor: "middle" }),
    svgText(toX(0.75), 336, "3T/4", { size: 10, anchor: "middle" }),
    svgText(toX(1.0), 336, "T", { size: 10, anchor: "middle", weight: 700 }),
    svgText(toX(1.25), 336, "5T/4", { size: 10, anchor: "middle" }),
    svgText((plotL + plotR) / 2, 353, "Time t", { size: 11, anchor: "middle", weight: 600 }),
  );

  return {
    visualFamily: "al-cg-shm-time-domain-graphs",
    svgMarkup: svgWrap("Undamped SHM displacement, velocity, and acceleration time graphs", "", parts.join("\n")),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const shmTimeDomainPlugin: DomainKindPlugin = {
  domain: "optics-shm",
  kind: "al-cg-shm-time-domain-graphs",
  summary:
    "AQA 3.6.1.2–3.6.1.3 undamped sinusoidal x–t, v–t, a–t & E_k/E_p/E_tot vs t graphs, phase shifts, and x = A cos(ωt).",
  requiredFields: shmTimeFields,
  physicalConstraints: [
    "Strictly uses AQA amplitude symbol A in x = A cos(ωt)",
    "Total mechanical energy remains constant in undamped SHM",
  ],
  probeSpecs: [
    {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "kinematics",
      amplitudeMm: 40,
      periodS: 0.8,
      massKg: 0.25,
      queryTimeS: 0.15,
    },
    {
      kind: "al-cg-shm-time-domain-graphs",
      panelMode: "energy-time",
      amplitudeMm: 30,
      periodS: 1.2,
      massKg: 0.4,
      queryTimeS: 0.2,
    },
  ],
  validate: validateShmTime,
  solve: solveShmTime,
  renderSvg: renderShmTimeSvg,
};

/* ========================================================================== */
/*  7. al-cg-white-light-interference-grating (3.3.2.1–3.3.2.2, waves)        */
/* ========================================================================== */

const whiteLightFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-white-light-interference-grating"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["white-double-slit", "two-source-sound", "grating-derivation"],
  },
  { name: "slitSeparationMm", type: "number", unit: "mm", bounds: "0.15 <= s <= 2.0" },
  { name: "screenDistanceM", type: "number", unit: "m", bounds: "0.8 <= D <= 4.0" },
  { name: "violetNm", type: "number", unit: "nm", bounds: "380 <= lv <= 450" },
  { name: "redNm", type: "number", unit: "nm", bounds: "620 <= lr <= 720" },
  { name: "gratingLinesPerMm", type: "number", unit: "mm^-1", bounds: "100 <= N <= 800" },
  { name: "sourceFreqHz", type: "number", unit: "Hz", bounds: "200 <= f <= 2e10" },
  { name: "waveSpeedMPerS", type: "number", unit: "m s^-1", bounds: "200 <= c <= 3.01e8" },
  { name: "pathDiffM", type: "number", unit: "m", bounds: "0.01 <= dl <= 5.0" },
];

function validateWhiteLight(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-white-light-interference-grating") {
    issues.push('kind must be "al-cg-white-light-interference-grating"');
  }
  if (
    spec.mode !== "white-double-slit" &&
    spec.mode !== "two-source-sound" &&
    spec.mode !== "grating-derivation"
  ) {
    issues.push('mode must be "white-double-slit", "two-source-sound", or "grating-derivation"');
  }
  if (!isPosNum(spec.slitSeparationMm) || !isPosNum(spec.screenDistanceM)) {
    issues.push("slitSeparationMm and screenDistanceM must be positive");
  }
  if (!isPosNum(spec.violetNm) || !isPosNum(spec.redNm) || spec.violetNm >= spec.redNm) {
    issues.push("violetNm < redNm must both be positive");
  }
  if (!isPosNum(spec.gratingLinesPerMm) || spec.gratingLinesPerMm > 800) {
    issues.push("gratingLinesPerMm must be in (0, 800]");
  }
  if (!isPosNum(spec.sourceFreqHz) || !isPosNum(spec.waveSpeedMPerS) || !isPosNum(spec.pathDiffM)) {
    issues.push("sourceFreqHz, waveSpeedMPerS, and pathDiffM must be positive");
  }
  return { valid: issues.length === 0, issues };
}

function solveWhiteLight(spec: Record<string, unknown>): DomainSolveOutput {
  const sMm = spec.slitSeparationMm as number;
  const Dm = spec.screenDistanceM as number;
  const lvNm = spec.violetNm as number;
  const lrNm = spec.redNm as number;
  const linesMm = spec.gratingLinesPerMm as number;
  const freq = spec.sourceFreqHz as number;
  const speed = spec.waveSpeedMPerS as number;
  const pathDiffM = spec.pathDiffM as number;

  // Strictly AQA w = λD / s
  const fringeSpacingVioletMm = ((lvNm * 1e-9 * Dm) / (sMm * 1e-3)) * 1e3;
  const fringeSpacingRedMm = ((lrNm * 1e-9 * Dm) / (sMm * 1e-3)) * 1e3;
  const gratingSpacingM = 1e-3 / linesMm;
  const gratingSpacingUm = gratingSpacingM * 1e6;
  const firstOrderVioletDeg = (Math.asin((lvNm * 1e-9) / gratingSpacingM) * 180) / Math.PI;
  const firstOrderRedDeg = (Math.asin((lrNm * 1e-9) / gratingSpacingM) * 180) / Math.PI;
  const firstOrderSpreadDeg = firstOrderRedDeg - firstOrderVioletDeg;
  const maxOrderRed = Math.floor(gratingSpacingM / (lrNm * 1e-9));
  const twoSourceWavelengthM = speed / freq;
  const pathDiffWavelengths = pathDiffM / twoSourceWavelengthM;

  const quantities: VerifiedQuantityMap = {
    fringeSpacingVioletMm,
    fringeSpacingRedMm,
    gratingSpacingUm,
    firstOrderVioletDeg,
    firstOrderRedDeg,
    firstOrderSpreadDeg,
    maxOrderRed,
    twoSourceWavelengthM,
    twoSourceWavelengthCm: twoSourceWavelengthM * 100,
    pathDiffWavelengths,
    whiteCentralFringeAnchor:
      "the central fringe is bright white because all wavelengths travel equal path lengths to the centre and interfere constructively together",
    whiteSpectrumOrderAnchor:
      "outer fringes form continuous spectra with violet closest to the centre and red furthest out because fringe spacing w = lambda D / s increases with wavelength",
    singleSlitWhiteAnchor:
      "a single slit illuminated by white light produces a wide white central maximum twice as wide as the dimmer outer coloured fringes, which have violet on the inner edge and red on the outer edge",
    gratingDerivationAnchor:
      "adjacent grating slits separated by d create a path difference d sin theta between parallel rays, yielding constructive interference when d sin theta equals n lambda",
    twoSourceCoherenceAnchor:
      "two loudspeakers or microwave transmitters fed by one oscillator are coherent sources producing maxima where path difference equals n lambda and minima where it equals (n + 0.5) lambda",
    gratingSpectroscopyAnchor:
      "diffraction gratings produce sharper, brighter, and more widely dispersed maxima than double slits, allowing accurate analysis of stellar absorption and emission spectra",
    waveOpticsLorAnchor:
      "adjacent slits separated by d give path difference d sin theta = n lambda, while white light forms a central white maximum with violet-inner to red-outer spectra that are sharpest and widest for a diffraction grating",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/white-light-interference-grating/1.0.0",
    quantities,
    publicNumbers: [sMm, Dm, lvNm, lrNm, linesMm],
    publicLabels: [`s = ${fmtAxisTick(sMm)} mm`, `D = ${fmtAxisTick(Dm)} m`],
  };
}

function renderWhiteLightSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const sMm = spec.slitSeparationMm as number;
  const Dm = spec.screenDistanceM as number;
  const linesMm = spec.gratingLinesPerMm as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("arr-ink", PALETTE.ink),
    arrowMarkerDef("arr-blue", PALETTE.blue),
    `<linearGradient id="spec-up" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#6d28d9"/><stop offset="35%" stop-color="#2563eb"/><stop offset="65%" stop-color="#16a34a"/><stop offset="100%" stop-color="#dc2626"/></linearGradient>`,
    `<linearGradient id="spec-dn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6d28d9"/><stop offset="35%" stop-color="#2563eb"/><stop offset="65%" stop-color="#16a34a"/><stop offset="100%" stop-color="#dc2626"/></linearGradient>`,
  ].join("");

  if (mode === "grating-derivation") {
    publicNumbers.push(linesMm);
    publicLabels.push(`${linesMm} mm⁻¹`);
    const body = [
      svgText(24, 28, "Diffraction Grating Path-Difference Geometry (d sin θ = nλ)", {
        size: 13,
        weight: 700,
      }),
      // Grating vertical bar with 3 slits
      `<rect x="148" y="64" width="12" height="44" fill="${PALETTE.slate}"/>`,
      `<rect x="148" y="128" width="12" height="72" fill="${PALETTE.slate}"/>`,
      `<rect x="148" y="220" width="12" height="72" fill="${PALETTE.slate}"/>`,
      `<rect x="148" y="312" width="12" height="24" fill="${PALETTE.slate}"/>`,
      // Incident plane wavefronts
      ...[72, 102, 132].map(
        (x) => `<line x1="${x}" y1="90" x2="${x}" y2="306" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="5,4"/>`,
      ),
      svgText(102, 78, "Incident plane", { size: 10, anchor: "middle", fill: PALETTE.blue }),
      svgText(102, 90, "wavefronts", { size: 10, anchor: "middle", fill: PALETTE.blue }),
      // Slit separation d bracket
      `<line x1="126" y1="118" x2="126" y2="210" stroke="${PALETTE.ink}" stroke-width="1.4" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
      svgText(114, 168, "d", { size: 13, anchor: "end", weight: 700, italic: true }),
      // Parallel diffracted rays at angle theta
      `<line x1="160" y1="118" x2="540" y2="54" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#arr-ink)"/>`,
      `<line x1="160" y1="210" x2="540" y2="146" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#arr-ink)"/>`,
      `<line x1="160" y1="302" x2="540" y2="238" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#arr-ink)"/>`,
      // Normal reference line
      `<line x1="160" y1="210" x2="340" y2="210" stroke="${PALETTE.muted}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
      svgText(254, 204, "θ", { size: 12, weight: 700, fill: PALETTE.ink }),
      // Perpendicular wavefront from slit 1 onto ray 2 creating right triangle
      `<line x1="160" y1="118" x2="175" y2="207" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      `<line x1="160" y1="210" x2="175" y2="207" stroke="${PALETTE.amber}" stroke-width="3.4"/>`,
      // Callout box
      `<rect x="330" y="236" width="280" height="94" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
      svgText(346, 260, "Path difference between adjacent rays:", { size: 11, weight: 700 }),
      svgText(346, 282, "Δl = d sin θ = nλ (constructive maximum)", {
        size: 11.5,
        weight: 700,
        fill: PALETTE.amber,
      }),
      svgText(346, 306, `Grating ruling: ${linesMm} lines mm⁻¹`, { size: 10.5, fill: PALETTE.muted }),
    ].join("\n");

    return {
      visualFamily: "al-cg-white-light-interference-grating",
      svgMarkup: svgWrap("Diffraction grating path difference geometry", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "two-source-sound") {
    const body = [
      svgText(24, 28, "Two-Source Coherent Sound / Microwave Interference Pattern", {
        size: 13,
        weight: 700,
      }),
      // Signal generator feeding S1 and S2
      `<rect x="30" y="152" width="76" height="56" rx="5" fill="${PALETTE.panelBg}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      svgText(68, 176, "Signal", { size: 10.5, anchor: "middle", weight: 700 }),
      svgText(68, 192, "generator", { size: 10.5, anchor: "middle", weight: 700 }),
      `<path d="M 106 168 L 156 116" fill="none" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      `<path d="M 106 192 L 156 244" fill="none" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      // Sources S1 and S2
      `<circle cx="164" cy="116" r="10" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      svgText(164, 120, "S₁", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
      `<circle cx="164" cy="244" r="10" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      svgText(164, 248, "S₂", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
      // Wavefront arcs
      ...[55, 110, 165, 220].map(
        (r) =>
          `<path d="M ${fc(164 + r * 0.5)} ${fc(116 - r * 0.866)} A ${r} ${r} 0 0 1 ${fc(164 + r * 0.5)} ${fc(116 + r * 0.866)}" fill="none" stroke="${PALETTE.blue}" stroke-width="1" opacity="0.32"/>`,
      ),
      ...[55, 110, 165, 220].map(
        (r) =>
          `<path d="M ${fc(164 + r * 0.5)} ${fc(244 - r * 0.866)} A ${r} ${r} 0 0 1 ${fc(164 + r * 0.5)} ${fc(244 + r * 0.866)}" fill="none" stroke="${PALETTE.teal}" stroke-width="1" opacity="0.32"/>`,
      ),
      // Detector line & point P
      `<line x1="484" y1="62" x2="484" y2="306" stroke="${PALETTE.slate}" stroke-width="2" stroke-dasharray="5,4"/>`,
      `<circle cx="484" cy="134" r="7" fill="${PALETTE.red}"/>`,
      svgText(502, 138, "Detector P", { size: 11, weight: 700, fill: PALETTE.red }),
      // Paths S1P and S2P
      `<line x1="174" y1="116" x2="476" y2="134" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      `<line x1="174" y1="244" x2="476" y2="136" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      svgText(324, 115, "Path S₁P", { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.blue }),
      svgText(344, 212, "Path S₂P", { size: 10.5, anchor: "middle", weight: 600, fill: PALETTE.teal }),
      svgText(340, 336, "Path difference Δl = |S₂P − S₁P| determines constructive or destructive interference", {
        size: 10.5,
        anchor: "middle",
        fill: PALETTE.muted,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-white-light-interference-grating",
      svgMarkup: svgWrap("Two-source coherent interference geometry", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // White-light double-slit pattern
  publicNumbers.push(sMm, Dm);
  publicLabels.push(
    `s = ${fmtAxisTick(sMm)} mm`,
    `D = ${fmtAxisTick(Dm)} m`,
    "Central white (n = 0)",
    "Central fringe (n = 0)",
  );
  const body = [
    svgText(24, 28, "White-Light Young's Double-Slit Interference Pattern (w = λD / s)", {
      size: 12.5,
      weight: 700,
    }),
    // White source
    `<circle cx="58" cy="186" r="14" fill="#fef08a" stroke="${PALETTE.amber}" stroke-width="2"/>`,
    svgText(58, 216, "White light", { size: 10, anchor: "middle", weight: 600 }),
    // Double slit plate
    `<rect x="174" y="76" width="10" height="84" fill="${PALETTE.slate}"/>`,
    `<rect x="174" y="170" width="10" height="32" fill="${PALETTE.slate}"/>`,
    `<rect x="174" y="212" width="10" height="84" fill="${PALETTE.slate}"/>`,
    svgText(179, 314, `s = ${fmtAxisTick(sMm)} mm`, { size: 10, anchor: "middle", weight: 600 }),
    // Distance D arrow
    `<line x1="186" y1="312" x2="438" y2="312" stroke="${PALETTE.ink}" stroke-width="1.3" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
    svgText(312, 304, `D = ${fmtAxisTick(Dm)} m`, { size: 10.5, anchor: "middle", weight: 600 }),
    // Rays to screen
    `<line x1="74" y1="186" x2="172" y2="165" stroke="${PALETTE.amber}" stroke-width="1.5"/>`,
    `<line x1="74" y1="186" x2="172" y2="207" stroke="${PALETTE.amber}" stroke-width="1.5"/>`,
    `<line x1="184" y1="165" x2="438" y2="186" stroke="${PALETTE.muted}" stroke-width="1.4" stroke-dasharray="4,3"/>`,
    `<line x1="184" y1="207" x2="438" y2="186" stroke="${PALETTE.muted}" stroke-width="1.4" stroke-dasharray="4,3"/>`,
    // Dark viewing screen with colour fringes
    `<rect x="440" y="64" width="54" height="244" rx="4" fill="#0f172a"/>`,
    // Central white maximum
    `<rect x="446" y="176" width="42" height="20" rx="2" fill="#ffffff"/>`,
    // 1st order colour spectra (violet inner, red outer)
    `<rect x="446" y="130" width="42" height="30" rx="2" fill="url(#spec-up)"/>`,
    `<rect x="446" y="212" width="42" height="30" rx="2" fill="url(#spec-dn)"/>`,
    // 2nd order broader spectra
    `<rect x="446" y="78" width="42" height="38" rx="2" fill="url(#spec-up)" opacity="0.72"/>`,
    `<rect x="446" y="256" width="42" height="38" rx="2" fill="url(#spec-dn)" opacity="0.72"/>`,
    // Annotations on right
    svgText(506, 190, hidden.has("whiteCentralFringeAnchor") ? "Central fringe (n = 0)" : "Central white (n = 0)", {
      size: 10.5,
      weight: 700,
    }),
    svgText(506, 155, "Violet (inner)", { size: 10, fill: PALETTE.violet, weight: 600 }),
    svgText(506, 136, "Red (outer)", { size: 10, fill: PALETTE.red, weight: 600 }),
    svgText(506, 98, "Higher orders overlap", { size: 10, fill: PALETTE.muted }),
    svgText(506, 232, "n = 1 spectrum", { size: 10, fill: PALETTE.muted }),
  ].join("\n");

  return {
    visualFamily: "al-cg-white-light-interference-grating",
    svgMarkup: svgWrap("White-light Young double-slit colour fringe pattern", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const whiteLightGratingPlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "al-cg-white-light-interference-grating",
  summary:
    "AQA 3.3.2.1–3.3.2.2 white-light double-slit & single-slit patterns, two-source sound/microwave interference, and d sin θ = nλ derivation.",
  requiredFields: whiteLightFields,
  physicalConstraints: [
    "Uses strict AQA double-slit notation w = λD / s",
    "violetNm < redNm ensuring violet lies on the inner edge of each spectrum",
  ],
  probeSpecs: [
    {
      kind: "al-cg-white-light-interference-grating",
      mode: "white-double-slit",
      slitSeparationMm: 0.4,
      screenDistanceM: 2.0,
      violetNm: 420,
      redNm: 680,
      gratingLinesPerMm: 300,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
    {
      kind: "al-cg-white-light-interference-grating",
      mode: "grating-derivation",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 400,
      redNm: 660,
      gratingLinesPerMm: 500,
      sourceFreqHz: 1.0e10,
      waveSpeedMPerS: 3.0e8,
      pathDiffM: 0.045,
    },
    {
      kind: "al-cg-white-light-interference-grating",
      mode: "two-source-sound",
      slitSeparationMm: 0.5,
      screenDistanceM: 1.8,
      violetNm: 410,
      redNm: 650,
      gratingLinesPerMm: 400,
      sourceFreqHz: 1700,
      waveSpeedMPerS: 340,
      pathDiffM: 0.5,
    },
  ],
  validate: validateWhiteLight,
  solve: solveWhiteLight,
  renderSvg: renderWhiteLightSvg,
};

/* ========================================================================== */
/*  8. al-cg-stationary-wave-superposition (3.3.1.3, waves)                   */
/* ========================================================================== */

const statWaveFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-stationary-wave-superposition"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["superposition-snapshots", "microwave-reflector"],
  },
  { name: "wavelengthCm", type: "number", unit: "cm", bounds: "1.5 <= lam <= 80" },
  { name: "amplitudeCm", type: "number", unit: "cm", bounds: "0.5 <= A <= 10" },
  { name: "nodeCountSpan", type: "number", bounds: "2 <= k <= 8" },
  { name: "waveSpeedMPerS", type: "number", unit: "m s^-1", bounds: "10 <= v <= 3.01e8" },
];

function validateStatWave(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-stationary-wave-superposition") {
    issues.push('kind must be "al-cg-stationary-wave-superposition"');
  }
  if (spec.mode !== "superposition-snapshots" && spec.mode !== "microwave-reflector") {
    issues.push('mode must be "superposition-snapshots" or "microwave-reflector"');
  }
  if (!isPosNum(spec.wavelengthCm) || spec.wavelengthCm < 1.5 || spec.wavelengthCm > 80) {
    issues.push("wavelengthCm must be in [1.5, 80] cm");
  }
  if (!isPosNum(spec.amplitudeCm) || spec.amplitudeCm < 0.5 || spec.amplitudeCm > 10) {
    issues.push("amplitudeCm must be in [0.5, 10] cm");
  }
  if (
    !isPosNum(spec.nodeCountSpan) ||
    !Number.isInteger(spec.nodeCountSpan) ||
    spec.nodeCountSpan < 2 ||
    spec.nodeCountSpan > 8
  ) {
    issues.push("nodeCountSpan must be an integer in [2, 8]");
  }
  if (!isPosNum(spec.waveSpeedMPerS)) {
    issues.push("waveSpeedMPerS must be positive");
  }
  return { valid: issues.length === 0, issues };
}

function solveStatWave(spec: Record<string, unknown>): DomainSolveOutput {
  const lamCm = spec.wavelengthCm as number;
  const ampCm = spec.amplitudeCm as number;
  const kSpan = spec.nodeCountSpan as number;
  const speed = spec.waveSpeedMPerS as number;

  const nodeSpacingCm = lamCm / 2;
  const spanDistanceCm = kSpan * nodeSpacingCm;
  const antinodeAmplitudeCm = 2 * ampCm;
  const frequencyHz = speed / (lamCm / 100);
  const frequencyGHz = frequencyHz / 1e9;
  const firstHarmonicLengthCm = nodeSpacingCm;

  const quantities: VerifiedQuantityMap = {
    wavelengthCm: lamCm,
    nodeSpacingCm,
    spanDistanceCm,
    antinodeAmplitudeCm,
    frequencyHz,
    frequencyGHz,
    firstHarmonicLengthCm,
    superpositionFormationAnchor:
      "two progressive waves of identical frequency, wavelength, and amplitude travelling in opposite directions superpose to produce fixed nodes and antinodes",
    quarterPeriodFlatAnchor:
      "at one quarter of a period the two oppositely travelling progressive waves are in antiphase at every position, so their displacements cancel everywhere to give a momentarily flat line",
    phaseStationaryAnchor:
      "all points between two adjacent nodes oscillate in phase with each other, while points in neighbouring loops across a node oscillate in antiphase with a phase difference of pi radians",
    noNetEnergyTransferAnchor:
      "unlike a progressive wave, a stationary wave stores energy locally in vibrating pockets between nodes and transfers zero net energy along the wave",
    microwaveSetupAnchor:
      "microwaves reflect from a metal sheet and superpose with the incident beam so a probe detector moved along the axis finds adjacent minima separated by half a wavelength",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/stationary-wave-superposition/1.0.0",
    quantities,
    publicNumbers: [spanDistanceCm, kSpan],
    publicLabels: [`${fmtAxisTick(spanDistanceCm)} cm`],
  };
}

function renderStatWaveSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const lamCm = spec.wavelengthCm as number;
  const kSpan = spec.nodeCountSpan as number;
  const hidden = makeHiddenSet(options);

  const spanCm = (kSpan * lamCm) / 2;
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  if (mode === "microwave-reflector") {
    if (!hidden.has("spanDistanceCm")) {
      publicNumbers.push(spanCm);
      publicLabels.push(`${fmtAxisTick(spanCm)} cm`);
    }
    const xL = 136;
    const xR = 548;
    const midY = 166;
    const envTop: [number, number][] = [];
    const envBot: [number, number][] = [];
    for (let i = 0; i <= 100; i += 1) {
      const f = i / 100;
      const x = xL + f * (xR - xL);
      const env = 42 * Math.abs(Math.sin(kSpan * Math.PI * f));
      envTop.push([x, midY - env]);
      envBot.push([x, midY + env]);
    }
    const nodeMarks: string[] = [];
    for (let j = 0; j <= kSpan; j += 1) {
      const nx = xL + (j / kSpan) * (xR - xL);
      nodeMarks.push(
        `<circle cx="${fc(nx)}" cy="${midY}" r="3.8" fill="${PALETTE.red}"/>`,
        svgText(nx, midY + 58, "N", { size: 9.5, anchor: "middle", weight: 700, fill: PALETTE.red }),
      );
    }

    const defs = arrowMarkerDef("arr-ink", PALETTE.ink);
    const body = [
      svgText(24, 28, "Microwave Transmitter & Metal Reflector Stationary Wave Investigation", {
        size: 12.5,
        weight: 700,
      }),
      // Transmitter horn
      `<rect x="34" y="138" width="56" height="56" rx="4" fill="${PALETTE.slateSoft}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<polygon points="90,148 128,132 128,200 90,184" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.6"/>`,
      svgText(78, 214, "Microwave", { size: 10, anchor: "middle", weight: 600 }),
      svgText(78, 226, "transmitter", { size: 10, anchor: "middle", fill: PALETTE.muted }),
      // Standing wave envelope
      `<line x1="${xL}" y1="${midY}" x2="${xR}" y2="${midY}" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
      `<path d="${polylinePath(envTop)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`,
      `<path d="${polylinePath(envBot)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2" stroke-dasharray="5,3"/>`,
      ...nodeMarks,
      // Metal reflector plate
      `<rect x="550" y="96" width="14" height="140" fill="#94a3b8" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      svgText(557, 84, "Metal", { size: 10, anchor: "middle", weight: 700 }),
      svgText(557, 250, "reflector", { size: 10, anchor: "middle", fill: PALETTE.muted }),
      // Movable probe detector
      `<rect x="314" y="90" width="56" height="22" rx="3" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.6"/>`,
      `<line x1="342" y1="112" x2="342" y2="152" stroke="${PALETTE.teal}" stroke-width="2.4"/>`,
      svgText(342, 82, "Movable probe detector", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.teal }),
      // Metre rule span callout
      `<rect x="136" y="274" width="412" height="14" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.3"/>`,
      `<line x1="${xL}" y1="306" x2="${xR}" y2="306" stroke="${PALETTE.ink}" stroke-width="1.4" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
      svgText(
        (xL + xR) / 2,
        326,
        hidden.has("spanDistanceCm")
          ? `${kSpan} consecutive node-to-node intervals`
          : `Measured span across ${kSpan} half-wavelength intervals = ${fmtAxisTick(spanCm)} cm`,
        { size: 10.5, anchor: "middle", weight: 600 },
      ),
    ].join("\n");

    return {
      visualFamily: "al-cg-stationary-wave-superposition",
      svgMarkup: svgWrap("Microwave transmitter and reflector stationary wave apparatus", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Superposition snapshots at t = 0, T/4, T/2
  const xL = 88;
  const xR = 592;
  const rows: Array<{ label: string; midY: number; phaseShift: number }> = [
    { label: "t = 0", midY: 94, phaseShift: 0 },
    { label: "t = T/4", midY: 194, phaseShift: Math.PI / 2 },
    { label: "t = T/2", midY: 294, phaseShift: Math.PI },
  ];

  const parts: string[] = [
    svgText(24, 26, "Formation of a Stationary Wave by Superposition of Two Opposite Progressive Waves", {
      size: 12,
      weight: 700,
    }),
  ];

  // Vertical node guide lines (4 nodes across 1.5 wavelengths)
  for (let n = 0; n <= 3; n += 1) {
    const nx = xL + (n / 3) * (xR - xL);
    parts.push(
      `<line x1="${fc(nx)}" y1="52" x2="${fc(nx)}" y2="334" stroke="${PALETTE.grid}" stroke-width="1.3" stroke-dasharray="4,3"/>`,
      svgText(nx, 48, "N", { size: 10, anchor: "middle", weight: 700, fill: PALETTE.red }),
    );
  }
  for (let a = 0; a < 3; a += 1) {
    const ax = xL + ((a + 0.5) / 3) * (xR - xL);
    parts.push(svgText(ax, 48, "A", { size: 10, anchor: "middle", weight: 700, fill: PALETTE.blue }));
  }

  for (const row of rows) {
    const rightPts: [number, number][] = [];
    const leftPts: [number, number][] = [];
    const sumPts: [number, number][] = [];
    for (let i = 0; i <= 90; i += 1) {
      const f = i / 90;
      const kx = 3 * Math.PI * f; // 1.5 wavelengths
      const x = xL + f * (xR - xL);
      const yR = 16 * Math.sin(kx - row.phaseShift);
      const yL = 16 * Math.sin(kx + row.phaseShift);
      const ySum = yR + yL;
      rightPts.push([x, row.midY - yR]);
      leftPts.push([x, row.midY - yL]);
      sumPts.push([x, row.midY - ySum]);
    }
    parts.push(
      `<line x1="${xL}" y1="${row.midY}" x2="${xR}" y2="${row.midY}" stroke="${PALETTE.subtle}" stroke-width="1"/>`,
      `<path d="${polylinePath(rightPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.5" stroke-dasharray="5,3"/>`,
      `<path d="${polylinePath(leftPts)}" fill="none" stroke="${PALETTE.amber}" stroke-width="1.5" stroke-dasharray="3,3"/>`,
      `<path d="${polylinePath(sumPts)}" fill="none" stroke="${PALETTE.violet}" stroke-width="2.8"/>`,
      svgText(24, row.midY + 4, row.label, { size: 11, weight: 700 }),
    );
  }

  parts.push(
    `<line x1="94" y1="347" x2="120" y2="347" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="5,3"/>`,
    svgText(126, 351, "Right-moving wave", { size: 10, fill: PALETTE.blue }),
    `<line x1="252" y1="347" x2="278" y2="347" stroke="${PALETTE.amber}" stroke-width="1.6" stroke-dasharray="3,3"/>`,
    svgText(284, 351, "Left-moving wave", { size: 10, fill: PALETTE.amber }),
    `<line x1="406" y1="347" x2="432" y2="347" stroke="${PALETTE.violet}" stroke-width="2.8"/>`,
    svgText(438, 351, "Resultant stationary wave", { size: 10, fill: PALETTE.violet, weight: 700 }),
  );

  return {
    visualFamily: "al-cg-stationary-wave-superposition",
    svgMarkup: svgWrap("Graphical superposition formation of a stationary wave", "", parts.join("\n")),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const stationaryWaveSuperpositionPlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "al-cg-stationary-wave-superposition",
  summary:
    "AQA 3.3.1.3 graphical t = 0, T/4, T/2 superposition formation of stationary waves & microwave transmitter-reflector apparatus (strictly first harmonic).",
  requiredFields: statWaveFields,
  physicalConstraints: [
    "Adjacent nodes are separated by λ/2",
    "Resultant antinode amplitude equals twice progressive amplitude",
  ],
  probeSpecs: [
    {
      kind: "al-cg-stationary-wave-superposition",
      mode: "superposition-snapshots",
      wavelengthCm: 40,
      amplitudeCm: 2.5,
      nodeCountSpan: 3,
      waveSpeedMPerS: 80,
    },
    {
      kind: "al-cg-stationary-wave-superposition",
      mode: "microwave-reflector",
      wavelengthCm: 2.8,
      amplitudeCm: 1.0,
      nodeCountSpan: 5,
      waveSpeedMPerS: 3.0e8,
    },
  ],
  validate: validateStatWave,
  solve: solveStatWave,
  renderSvg: renderStatWaveSvg,
};

/* ========================================================================== */
/*  9. al-cg-cyclotron-cro-mains (3.7.5.1–3.7.5.2 & 3.7.5.5, em-induction)    */
/* ========================================================================== */

const cyclotronCroFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-cyclotron-cro-mains"] },
  { name: "mode", type: "string", enumValues: ["cyclotron", "cro-dc", "cro-mains"] },
  { name: "magneticFieldT", type: "number", unit: "T", bounds: "0.4 <= B <= 2.5" },
  { name: "deeRadiusM", type: "number", unit: "m", bounds: "0.2 <= R <= 1.0" },
  { name: "particleMassKg", type: "number", unit: "kg", bounds: "1e-27 <= m <= 8e-27" },
  { name: "particleChargeC", type: "number", unit: "C", bounds: "1.5e-19 <= Q <= 3.5e-19" },
  { name: "gapVoltageKv", type: "number", unit: "kV", bounds: "10 <= V <= 120" },
  { name: "croYGainVPerDiv", type: "number", unit: "V div^-1", bounds: "0.5 <= yg <= 200" },
  { name: "croDcShiftDiv", type: "number", unit: "div", bounds: "-3.5 <= d <= 3.5" },
  { name: "croTimebaseMsPerDiv", type: "number", unit: "ms div^-1", bounds: "1 <= tb <= 20" },
  { name: "mainsVrmsV", type: "number", unit: "V", bounds: "100 <= Vrms <= 260" },
  { name: "mainsFreqHz", type: "number", unit: "Hz", bounds: "40 <= f <= 100" },
];

function validateCyclotronCro(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-cyclotron-cro-mains") {
    issues.push('kind must be "al-cg-cyclotron-cro-mains"');
  }
  if (spec.mode !== "cyclotron" && spec.mode !== "cro-dc" && spec.mode !== "cro-mains") {
    issues.push('mode must be "cyclotron", "cro-dc", or "cro-mains"');
  }
  const posKeys = [
    "magneticFieldT",
    "deeRadiusM",
    "particleMassKg",
    "particleChargeC",
    "gapVoltageKv",
    "croYGainVPerDiv",
    "croTimebaseMsPerDiv",
    "mainsVrmsV",
    "mainsFreqHz",
  ];
  for (const k of posKeys) {
    if (!isPosNum(spec[k])) issues.push(`${k} must be a positive finite number`);
  }
  if (!isFiniteNum(spec.croDcShiftDiv) || Math.abs(spec.croDcShiftDiv) > 3.5) {
    issues.push("croDcShiftDiv must be within [-3.5, 3.5]");
  }
  return { valid: issues.length === 0, issues };
}

function solveCyclotronCro(spec: Record<string, unknown>): DomainSolveOutput {
  const B = spec.magneticFieldT as number;
  const R = spec.deeRadiusM as number;
  const m = spec.particleMassKg as number;
  const Q = spec.particleChargeC as number;
  const vGapKv = spec.gapVoltageKv as number;
  const yGain = spec.croYGainVPerDiv as number;
  const dcShift = spec.croDcShiftDiv as number;
  const tbMs = spec.croTimebaseMsPerDiv as number;
  const vRms = spec.mainsVrmsV as number;
  const fMains = spec.mainsFreqHz as number;

  const cyclotronFreqHz = (B * Q) / (2 * Math.PI * m);
  const cyclotronFreqMHz = cyclotronFreqHz / 1e6;
  const exitSpeedMPerS = (B * Q * R) / m;
  const exitKeJ = 0.5 * m * exitSpeedMPerS * exitSpeedMPerS;
  const exitKeMeV = exitKeJ / (1e6 * ALEVEL_ELEMENTARY_E);
  const gapCrossings = Math.round(exitKeJ / (Q * vGapKv * 1e3));

  const croDcVoltageV = yGain * dcShift;
  const mainsPeakV = vRms * Math.SQRT2;
  const mainsPeakToPeakV = 2 * mainsPeakV;
  const mainsPeriodMs = 1000 / fMains;
  const mainsCycleDivs = mainsPeriodMs / tbMs;
  const mainsPeakDivs = mainsPeakV / yGain;

  const quantities: VerifiedQuantityMap = {
    cyclotronFreqHz,
    cyclotronFreqMHz,
    exitSpeedMPerS,
    exitKeJ,
    exitKeMeV,
    gapCrossings,
    croDcVoltageV,
    mainsPeakV,
    mainsPeakToPeakV,
    mainsPeriodMs,
    mainsCycleDivs,
    mainsPeakDivs,
    teslaDefinitionAnchor:
      "one tesla is the magnetic flux density that exerts a force of one newton per metre on a wire carrying a current of one ampere perpendicular to the magnetic field",
    cyclotronDeesAnchor:
      "ions follow semicircular paths inside hollow metal D-shaped dees under a perpendicular magnetic field and are accelerated across the gap by an alternating electric field that reverses every half-period",
    cyclotronConstantFreqAnchor:
      "the time spent inside each dee is independent of speed because radius increases proportionally with speed, allowing a constant alternating frequency f = BQ / (2 pi m)",
    croDcVoltmeterAnchor:
      "with the time-base switched on, applying a steady direct voltage shifts the horizontal trace vertically by a constant distance equal to the potential difference divided by the Y-gain",
    cyclotronLorAnchor:
      "a perpendicular magnetic field bends ions into semicircular arcs inside hollow D-shaped dees while an alternating potential difference of constant frequency f = BQ / (2 pi m) accelerates them across the gap every half-revolution until they exit at maximum radius",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/cyclotron-cro-mains/1.0.0",
    quantities,
    publicNumbers: [B, R, yGain, tbMs],
    publicLabels: [`B = ${fmtAxisTick(B)} T`, `R = ${fmtAxisTick(R)} m`],
  };
}

function renderCyclotronCroSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const B = spec.magneticFieldT as number;
  const R = spec.deeRadiusM as number;
  const yGain = spec.croYGainVPerDiv as number;
  const dcShift = spec.croDcShiftDiv as number;
  const tbMs = spec.croTimebaseMsPerDiv as number;
  const vRms = spec.mainsVrmsV as number;
  const fMains = spec.mainsFreqHz as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = arrowMarkerDef("arr-red", PALETTE.red);

  if (mode === "cyclotron") {
    publicNumbers.push(B, R);
    publicLabels.push(`B = ${fmtAxisTick(B)} T`, `R = ${fmtAxisTick(R)} m`);
    const cx = 276;
    const cy = 186;
    const rad = 114;
    // Spiral trajectory across gap
    const spiralPts: [number, number][] = [];
    for (let i = 0; i <= 180; i += 1) {
      const th = (i / 180) * 5.2 * Math.PI;
      const rCur = 12 + (th / (5.2 * Math.PI)) * (rad - 18);
      spiralPts.push([cx + rCur * Math.cos(th), cy + rCur * Math.sin(th)]);
    }
    const crossMarks: string[] = [];
    for (const [ox, oy] of [
      [-64, -56],
      [-64, 56],
      [64, -56],
      [64, 56],
      [-32, 0],
      [32, 0],
    ]) {
      crossMarks.push(
        `<circle cx="${cx + ox}" cy="${cy + oy}" r="6" fill="none" stroke="${PALETTE.teal}" stroke-width="1.2" opacity="0.6"/>`,
        svgText(cx + ox, cy + oy + 3.5, "×", { size: 10, anchor: "middle", fill: PALETTE.teal }),
      );
    }

    const body = [
      svgText(24, 28, "Cyclotron D-Shaped Dees & Alternating RF Acceleration", {
        size: 13,
        weight: 700,
      }),
      // Left Dee & Right Dee
      `<path d="M ${cx - 12} ${cy - rad} A ${rad} ${rad} 0 0 0 ${cx - 12} ${cy + rad} Z" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.2" opacity="0.7"/>`,
      `<path d="M ${cx + 12} ${cy - rad} A ${rad} ${rad} 0 0 1 ${cx + 12} ${cy + rad} Z" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.2" opacity="0.7"/>`,
      ...crossMarks,
      `<path d="${polylinePath(spiralPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#arr-red)"/>`,
      `<circle cx="${cx}" cy="${cy}" r="5" fill="${PALETTE.ink}"/>`,
      // RF AC supply
      `<line x1="${cx - 12}" y1="${cy + rad}" x2="${cx - 12}" y2="332" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      `<line x1="${cx + 12}" y1="${cy + rad}" x2="${cx + 12}" y2="332" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      `<circle cx="${cx}" cy="332" r="14" fill="#ffffff" stroke="${PALETTE.ink}" stroke-width="1.6"/>`,
      svgText(cx, 336, "~", { size: 15, anchor: "middle", weight: 700 }),
      svgText(cx + 22, 336, "High-frequency AC supply", { size: 10.5, weight: 600 }),
      // Info panel
      `<rect x="430" y="74" width="186" height="196" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
      svgText(444, 100, "Uniform B into page (⊗)", { size: 10.5, weight: 700, fill: PALETTE.teal }),
      svgText(444, 126, `B = ${fmtAxisTick(B)} T`, { size: 11, weight: 600 }),
      svgText(444, 150, `Exit radius R = ${fmtAxisTick(R)} m`, { size: 11, weight: 600 }),
      svgText(444, 178, "Hollow metal D-dees:", { size: 10.5, weight: 700, fill: PALETTE.blue }),
      svgText(444, 195, "Zero electric field", { size: 10, fill: PALETTE.muted }),
      svgText(444, 211, "inside hollow dees;", { size: 10, fill: PALETTE.muted }),
      svgText(444, 227, "ions accelerate across gap.", { size: 10, fill: PALETTE.muted }),
      svgText(444, 254, "f = BQ / (2πm)", { size: 10.5, weight: 700, fill: PALETTE.red }),
    ].join("\n");

    return {
      visualFamily: "al-cg-cyclotron-cro-mains",
      svgMarkup: svgWrap("Cyclotron D-shaped dees with spiral ion path", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // CRO screen (8 vertical divs × 10 horizontal divs)
  const gL = 56;
  const gT = 58;
  const divPx = 32;
  const cols = 10;
  const rows = 8;
  const gW = cols * divPx;
  const gH = rows * divPx;
  const midY = gT + (rows / 2) * divPx;

  const gridLines: string[] = [];
  for (let c = 0; c <= cols; c += 1) {
    const x = gL + c * divPx;
    gridLines.push(
      `<line x1="${x}" y1="${gT}" x2="${x}" y2="${gT + gH}" stroke="#334155" stroke-width="${c === cols / 2 ? 1.5 : 0.8}"/>`,
    );
  }
  for (let r = 0; r <= rows; r += 1) {
    const y = gT + r * divPx;
    gridLines.push(
      `<line x1="${gL}" y1="${y}" x2="${gL + gW}" y2="${y}" stroke="#334155" stroke-width="${r === rows / 2 ? 1.5 : 0.8}"/>`,
    );
  }

  publicNumbers.push(yGain, tbMs);
  publicLabels.push(`${fmtAxisTick(yGain)} V div⁻¹`, `${fmtAxisTick(tbMs)} ms div⁻¹`);

  let traceMarkup = "";
  let sideTitle = "";
  let sideDetails: string[] = [];

  if (mode === "cro-dc") {
    publicNumbers.push(dcShift, 0);
    publicLabels.push(`${fmtAxisTick(dcShift)} div`, "0 V reference");
    const traceY = midY - dcShift * divPx;
    traceMarkup = [
      `<line x1="${gL}" y1="${midY}" x2="${gL + gW}" y2="${midY}" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5,4"/>`,
      `<line x1="${gL}" y1="${fc(traceY)}" x2="${gL + gW}" y2="${fc(traceY)}" stroke="#4ade80" stroke-width="3"/>`,
      svgText(gL + 8, midY + 13, "0 V reference", { size: 9.5, fill: "#cbd5e1" }),
      svgText(gL + gW - 8, traceY - 7, "Steady DC trace", { size: 9.5, anchor: "end", fill: "#4ade80", weight: 700 }),
    ].join("\n");
    sideTitle = "CRO DC Voltmeter Mode";
    sideDetails = [
      `Y-gain = ${fmtAxisTick(yGain)} V div⁻¹`,
      `Vertical shift = ${fmtAxisTick(dcShift)} div`,
      "Time-base: ON (horizontal line)",
      hidden.has("croDcVoltageV") ? "DC voltage V = ?" : `DC voltage V = ${fmtSvgNum(yGain * dcShift, 3)} V`,
    ];
  } else {
    // UK mains AC waveform
    const vPeak = vRms * Math.SQRT2;
    const peakDivs = Math.min(3.6, vPeak / yGain);
    const periodDivs = 1000 / fMains / tbMs;
    const wavePts: [number, number][] = [];
    for (let i = 0; i <= 140; i += 1) {
      const divX = (cols * i) / 140;
      const yVal = peakDivs * Math.sin((2 * Math.PI * divX) / periodDivs);
      wavePts.push([gL + divX * divPx, midY - yVal * divPx]);
    }
    traceMarkup = `<path d="${polylinePath(wavePts)}" fill="none" stroke="#4ade80" stroke-width="2.8"/>`;
    sideTitle = "UK Mains AC Oscilloscope Trace";
    sideDetails = [
      `Y-gain = ${fmtAxisTick(yGain)} V div⁻¹`,
      `Time-base = ${fmtAxisTick(tbMs)} ms div⁻¹`,
      `Grid: 10 div × 8 div`,
      hidden.has("mainsPeakV") ? "Peak voltage V₀ = ?" : `V₀ ≈ ${fmtSvgNum(vPeak, 3)} V`,
    ];
  }

  const body = [
    svgText(24, 28, sideTitle === "CRO DC Voltmeter Mode"
      ? "Cathode-Ray Oscilloscope Used as a Direct-Current Voltmeter"
      : "Oscilloscope Display of UK Mains Alternating Supply Waveform", {
      size: 12.5,
      weight: 700,
    }),
    `<rect x="${gL - 8}" y="${gT - 8}" width="${gW + 16}" height="${gH + 16}" rx="10" fill="#0f172a" stroke="${PALETTE.slate}" stroke-width="2"/>`,
    ...gridLines,
    traceMarkup,
    // Control readout card
    `<rect x="408" y="64" width="208" height="230" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
    svgText(422, 92, sideTitle, { size: 11.5, weight: 700, fill: PALETTE.ink }),
    ...sideDetails.map((line, i) =>
      svgText(422, 128 + i * 32, line, {
        size: 10.5,
        weight: i < 2 ? 700 : 500,
        fill: i < 2 ? PALETTE.blue : PALETTE.muted,
      }),
    ),
    svgText(gL + gW / 2, gT + gH + 26, "1 horizontal division = time-base setting; 1 vertical division = Y-gain", {
      size: 9.8,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
  ].join("\n");

  return {
    visualFamily: "al-cg-cyclotron-cro-mains",
    svgMarkup: svgWrap("Oscilloscope screen graticule with trace", "", body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const cyclotronCroMainsPlugin: DomainKindPlugin = {
  domain: "em-induction",
  kind: "al-cg-cyclotron-cro-mains",
  summary:
    "AQA 3.7.5.1–3.7.5.2 & 3.7.5.5 cyclotron D-shaped dees + RF frequency f = BQ/(2πm), definition of tesla, CRO DC voltmeter & UK 230 V 50 Hz mains.",
  requiredFields: cyclotronCroFields,
  physicalConstraints: [
    "Cyclotron frequency f = BQ / (2πm) independent of radius in non-relativistic regime",
    "UK mains 230 V rms corresponds to 325 V peak and 651 V peak-to-peak at 50 Hz",
  ],
  probeSpecs: [
    {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cyclotron",
      magneticFieldT: 1.2,
      deeRadiusM: 0.45,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 40,
      croYGainVPerDiv: 2.0,
      croDcShiftDiv: 2.5,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-dc",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 2.5,
      croDcShiftDiv: 2.8,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
    {
      kind: "al-cg-cyclotron-cro-mains",
      mode: "cro-mains",
      magneticFieldT: 1.0,
      deeRadiusM: 0.4,
      particleMassKg: 1.673e-27,
      particleChargeC: 1.6e-19,
      gapVoltageKv: 30,
      croYGainVPerDiv: 100,
      croDcShiftDiv: 0,
      croTimebaseMsPerDiv: 5.0,
      mainsVrmsV: 230,
      mainsFreqHz: 50,
    },
  ],
  validate: validateCyclotronCro,
  solve: solveCyclotronCro,
  renderSvg: renderCyclotronCroSvg,
};

/* ========================================================================== */
/*  10. al-cg-molar-decay-c14-critical-mass (3.8.1.3 & 3.8.1.7, q-nuclear)    */
/* ========================================================================== */

const molarC14Fields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-molar-decay-c14-critical-mass"] },
  { name: "mode", type: "string", enumValues: ["molar-activity", "c14-dating", "critical-mass"] },
  { name: "sampleMassMg", type: "number", unit: "mg", bounds: "0.05 <= m <= 500" },
  { name: "molarMassGPerMol", type: "number", unit: "g mol^-1", bounds: "12 <= M <= 250" },
  { name: "halfLifeSeconds", type: "number", unit: "s", bounds: "100 <= T12 <= 1e18" },
  { name: "c14LivingCpm", type: "number", unit: "counts min^-1", bounds: "10 <= A0 <= 25" },
  { name: "c14SampleCpm", type: "number", unit: "counts min^-1", bounds: "0.5 <= A < A0" },
  { name: "c14HalfLifeYr", type: "number", unit: "yr", bounds: "5500 <= T <= 5800" },
  { name: "probWindowS", type: "number", unit: "s", bounds: "1 <= dt <= 3600" },
];

function validateMolarC14(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-molar-decay-c14-critical-mass") {
    issues.push('kind must be "al-cg-molar-decay-c14-critical-mass"');
  }
  if (
    spec.mode !== "molar-activity" &&
    spec.mode !== "c14-dating" &&
    spec.mode !== "critical-mass"
  ) {
    issues.push('mode must be "molar-activity", "c14-dating", or "critical-mass"');
  }
  const posKeys = [
    "sampleMassMg",
    "molarMassGPerMol",
    "halfLifeSeconds",
    "c14LivingCpm",
    "c14SampleCpm",
    "c14HalfLifeYr",
    "probWindowS",
  ];
  for (const k of posKeys) {
    if (!isPosNum(spec[k])) issues.push(`${k} must be a positive finite number`);
  }
  if (
    isPosNum(spec.c14LivingCpm) &&
    isPosNum(spec.c14SampleCpm) &&
    spec.c14SampleCpm >= spec.c14LivingCpm
  ) {
    issues.push("c14SampleCpm must be strictly less than c14LivingCpm");
  }
  return { valid: issues.length === 0, issues };
}

function solveMolarC14(spec: Record<string, unknown>): DomainSolveOutput {
  const massMg = spec.sampleMassMg as number;
  const molarMass = spec.molarMassGPerMol as number;
  const halfLifeS = spec.halfLifeSeconds as number;
  const a0Cpm = spec.c14LivingCpm as number;
  const aCpm = spec.c14SampleCpm as number;
  const tHalfYr = spec.c14HalfLifeYr as number;
  const probWindowS = spec.probWindowS as number;

  const moles = (massMg * 1e-3) / molarMass;
  const numberOfNuclei = moles * ALEVEL_AVOGADRO_NA;
  const decayConstantPerS = Math.LN2 / halfLifeS;
  const initialActivityBq = decayConstantPerS * numberOfNuclei;
  const expectedDecaysInWindow = initialActivityBq * probWindowS;
  const singleNucleusProbInWindow = 1 - Math.exp(-decayConstantPerS * probWindowS);

  const c14LambdaPerYr = Math.LN2 / tHalfYr;
  const c14AgeYears = Math.log(a0Cpm / aCpm) / c14LambdaPerYr;
  const c14RemainingFraction = aCpm / a0Cpm;

  const quantities: VerifiedQuantityMap = {
    moles,
    numberOfNuclei,
    decayConstantPerS,
    initialActivityBq,
    expectedDecaysInWindow,
    singleNucleusProbInWindow,
    c14LambdaPerYr,
    c14AgeYears,
    c14RemainingFraction,
    randomProbabilityAnchor:
      "radioactive decay is spontaneous and random, so every undecayed nucleus has the same constant probability lambda of decaying per second regardless of its age or external conditions",
    c14AssumptionAnchor:
      "radiocarbon dating assumes the atmospheric ratio of carbon-14 to carbon-12 was constant while the organism lived and becomes unreliable beyond roughly ten half-lives because the sample count rate falls close to background",
    criticalMassAnchor:
      "critical mass is the minimum mass of fissile uranium-235 needed to sustain a chain reaction so that on average at least one neutron per fission triggers another fission instead of escaping",
    surfaceVolumeCriticalAnchor:
      "below critical mass the surface-area-to-volume ratio is too large, causing too many fission neutrons to escape through the surface before inducing further fissions",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/molar-decay-c14-critical-mass/1.0.0",
    quantities,
    publicNumbers: [massMg, molarMass, a0Cpm, aCpm, tHalfYr],
    publicLabels: [`${fmtAxisTick(massMg)} mg`, `${fmtAxisTick(a0Cpm)} min⁻¹`, `${fmtAxisTick(aCpm)} min⁻¹`],
  };
}

function renderMolarC14Svg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const massMg = spec.sampleMassMg as number;
  const molarMass = spec.molarMassGPerMol as number;
  const a0 = spec.c14LivingCpm as number;
  const aSample = spec.c14SampleCpm as number;
  const tHalfYr = spec.c14HalfLifeYr as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-teal", PALETTE.teal),
  ].join("");

  if (mode === "critical-mass") {
    const body = [
      svgText(24, 28, "Critical Mass of Uranium-235: Neutron Escape vs Self-Sustaining Chain Reaction", {
        size: 12.2,
        weight: 700,
      }),
      // Left: Sub-critical sphere
      `<rect x="28" y="54" width="276" height="278" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
      svgText(166, 78, "Sub-Critical Mass (m < m꜀)", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      `<circle cx="166" cy="176" r="44" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2.2"/>`,
      `<circle cx="166" cy="176" r="6" fill="${PALETTE.red}"/>`,
      // Neutrons escaping out of small sphere
      `<line x1="166" y1="176" x2="246" y2="128" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#arr-red)"/>`,
      `<line x1="166" y1="176" x2="246" y2="218" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#arr-red)"/>`,
      `<line x1="166" y1="176" x2="94" y2="122" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#arr-red)"/>`,
      svgText(166, 254, "High surface-area-to-volume ratio", { size: 10.5, anchor: "middle", weight: 600 }),
      svgText(166, 272, "Most fission neutrons escape surface", { size: 10, anchor: "middle", fill: PALETTE.muted }),
      svgText(166, 290, "Chain reaction dies out", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      // Right: Critical sphere
      `<rect x="336" y="54" width="276" height="278" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
      svgText(474, 78, "Critical Mass (m ≥ m꜀)", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.teal }),
      `<circle cx="474" cy="176" r="76" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2.2"/>`,
      `<circle cx="446" cy="176" r="5.5" fill="${PALETTE.blue}"/>`,
      `<circle cx="486" cy="144" r="5.5" fill="${PALETTE.blue}"/>`,
      `<circle cx="496" cy="204" r="5.5" fill="${PALETTE.blue}"/>`,
      `<line x1="452" y1="172" x2="480" y2="148" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#arr-blue)"/>`,
      `<line x1="452" y1="180" x2="490" y2="200" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#arr-blue)"/>`,
      `<line x1="491" y1="146" x2="528" y2="138" stroke="${PALETTE.teal}" stroke-width="1.8" marker-end="url(#arr-teal)"/>`,
      `<line x1="502" y1="204" x2="532" y2="212" stroke="${PALETTE.teal}" stroke-width="1.8" marker-end="url(#arr-teal)"/>`,
      svgText(474, 274, "Lower surface-area-to-volume ratio", { size: 10.5, anchor: "middle", weight: 600 }),
      svgText(474, 292, "≥ 1 neutron per fission causes next fission", { size: 10, anchor: "middle", fill: PALETTE.muted }),
      svgText(474, 310, "Self-sustaining chain reaction", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    ].join("\n");

    return {
      visualFamily: "al-cg-molar-decay-c14-critical-mass",
      svgMarkup: svgWrap("Critical mass neutron escape comparison diagram", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "c14-dating") {
    const plotL = 70;
    const plotR = 594;
    const plotT = 60;
    const plotB = 296;
    const maxYr = 25000;
    const maxCpm = Math.ceil(a0 / 2) * 2 + 2;
    const toX = (yr: number) => plotL + (yr / maxYr) * (plotR - plotL);
    const toY = (cpm: number) => plotB - (cpm / maxCpm) * (plotB - plotT);

    const curvePts: [number, number][] = [];
    const lamYr = Math.LN2 / tHalfYr;
    for (let i = 0; i <= 60; i += 1) {
      const yr = (maxYr * i) / 60;
      curvePts.push([toX(yr), toY(a0 * Math.exp(-lamYr * yr))]);
    }

    const ageYr = Math.log(a0 / aSample) / lamYr;
    publicNumbers.push(a0, aSample, tHalfYr, 0, 5000, 10000, 15000, 20000, 25000);
    publicLabels.push(
      `A₀ = ${fmtAxisTick(a0)} min⁻¹`,
      `A = ${fmtAxisTick(aSample)} min⁻¹`,
      "0",
      "5000",
      "10000",
      "15000",
      "20000",
      "25000",
    );

    const gridParts: string[] = [];
    for (let yr = 0; yr <= 25000; yr += 5000) {
      const gx = toX(yr);
      gridParts.push(
        `<line x1="${fc(gx)}" y1="${plotT}" x2="${fc(gx)}" y2="${plotB}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
        svgText(gx, plotB + 16, String(yr), { size: 10, anchor: "middle", fill: PALETTE.muted }),
      );
    }
    for (let c = 0; c <= maxCpm; c += 4) {
      const gy = toY(c);
      gridParts.push(
        `<line x1="${plotL}" y1="${fc(gy)}" x2="${plotR}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
        svgText(plotL - 8, gy + 4, String(c), { size: 10, anchor: "end", fill: PALETTE.muted }),
      );
      publicNumbers.push(c);
      publicLabels.push(String(c));
    }

    const clampedAge = Math.min(maxYr * 0.96, ageYr);
    const body = [
      svgText(24, 28, "Carbon-14 Archaeological Radiocarbon Dating Curve (T₁/₂ = 5730 yr)", {
        size: 12.5,
        weight: 700,
      }),
      ...gridParts,
      `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${plotL}" y1="${plotB}" x2="${plotR}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<path d="${polylinePath(curvePts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`,
      `<circle cx="${fc(toX(0))}" cy="${fc(toY(a0))}" r="4.5" fill="${PALETTE.green}"/>`,
      svgText(toX(0) + 10, toY(a0) - 6, `Living carbon: A₀ = ${fmtAxisTick(a0)} min⁻¹ g⁻¹`, {
        size: 10.5,
        weight: 700,
        fill: PALETTE.green,
      }),
      `<line x1="${plotL}" y1="${fc(toY(aSample))}" x2="${fc(toX(clampedAge))}" y2="${fc(toY(aSample))}" stroke="${PALETTE.red}" stroke-width="1.6" stroke-dasharray="5,3"/>`,
      `<line x1="${fc(toX(clampedAge))}" y1="${fc(toY(aSample))}" x2="${fc(toX(clampedAge))}" y2="${plotB}" stroke="${PALETTE.red}" stroke-width="1.6" stroke-dasharray="5,3"/>`,
      `<circle cx="${fc(toX(clampedAge))}" cy="${fc(toY(aSample))}" r="4.5" fill="${PALETTE.red}"/>`,
      svgText(toX(clampedAge) + 8, toY(aSample) - 8, `Artefact: A = ${fmtAxisTick(aSample)} min⁻¹ g⁻¹`, {
        size: 10.5,
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText(toX(clampedAge), plotB - 8, hidden.has("c14AgeYears") ? "Age t = ?" : `t ≈ ${Math.round(ageYr)} yr`, {
        size: 10,
        anchor: "middle",
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText((plotL + plotR) / 2, plotB + 38, "Age of organic sample t (years)", {
        size: 11,
        anchor: "middle",
        weight: 600,
      }),
      svgText(20, (plotT + plotB) / 2, "Activity per gram (min⁻¹ g⁻¹)", {
        size: 11,
        anchor: "middle",
        weight: 600,
        rotate: `rotate(-90 20 ${(plotT + plotB) / 2})`,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-molar-decay-c14-critical-mass",
      svgMarkup: svgWrap("Carbon-14 archaeological dating exponential decay curve", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Molar mass -> N -> Activity pipeline schematic
  publicNumbers.push(massMg, molarMass);
  publicLabels.push(`${fmtAxisTick(massMg)} mg`, `${fmtAxisTick(molarMass)} g mol⁻¹`);
  const body = [
    svgText(24, 28, "Connecting Macroscopic Sample Mass to Nuclear Activity (N = m Nₐ / M)", {
      size: 12.5,
      weight: 700,
    }),
    // Step 1 box
    `<rect x="34" y="102" width="154" height="126" rx="8" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
    svgText(111, 130, "1. Sample Mass", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    svgText(111, 162, `m = ${fmtAxisTick(massMg)} mg`, { size: 12, anchor: "middle", weight: 700 }),
    svgText(111, 188, `M = ${fmtAxisTick(molarMass)} g mol⁻¹`, { size: 11, anchor: "middle", fill: PALETTE.slate }),
    svgText(111, 212, "n = m / M", { size: 10.5, anchor: "middle", fill: PALETTE.blue, weight: 600 }),
    `<line x1="190" y1="165" x2="236" y2="165" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#arr-blue)"/>`,
    // Step 2 box
    `<rect x="242" y="102" width="154" height="126" rx="8" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8"/>`,
    svgText(319, 130, "2. Undecayed Nuclei", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    svgText(319, 164, "N = (m / M) × Nₐ", { size: 11.5, anchor: "middle", weight: 700 }),
    svgText(319, 190, "Nₐ = 6.02 × 10²³ mol⁻¹", { size: 10, anchor: "middle", fill: PALETTE.slate }),
    svgText(319, 212, hidden.has("numberOfNuclei") ? "N = ?" : "Direct atom count", {
      size: 10.5,
      anchor: "middle",
      fill: PALETTE.teal,
      weight: 600,
    }),
    `<line x1="398" y1="165" x2="444" y2="165" stroke="${PALETTE.teal}" stroke-width="2.4" marker-end="url(#arr-teal)"/>`,
    // Step 3 box
    `<rect x="450" y="102" width="156" height="126" rx="8" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
    svgText(528, 130, "3. Activity A", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
    svgText(528, 164, "A = λ N", { size: 12.5, anchor: "middle", weight: 700 }),
    svgText(528, 190, "λ = ln 2 / T₁/₂", { size: 11, anchor: "middle", fill: PALETTE.slate }),
    svgText(528, 212, hidden.has("initialActivityBq") ? "A = ? Bq" : "Random decay rate", {
      size: 10.5,
      anchor: "middle",
      fill: PALETTE.amber,
      weight: 600,
    }),
    // Bottom note
    `<rect x="54" y="264" width="532" height="58" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(320, 288, "Decay constant λ = probability of decay of an individual nucleus per second", {
      size: 11,
      anchor: "middle",
      weight: 600,
    }),
    svgText(320, 308, "Expected decays in a short interval Δt: ΔN ≈ λ N Δt = A Δt", {
      size: 10.5,
      anchor: "middle",
      fill: PALETTE.muted,
    }),
  ].join("\n");

  return {
    visualFamily: "al-cg-molar-decay-c14-critical-mass",
    svgMarkup: svgWrap("Molar mass to nuclear activity calculation pipeline", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const molarDecayC14Plugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "al-cg-molar-decay-c14-critical-mass",
  summary:
    "AQA 3.8.1.3 & 3.8.1.7 molar decay N = m N_A / M, Carbon-14 archaeological dating, random decay probability (MS 1.3), and U-235 critical mass.",
  requiredFields: molarC14Fields,
  physicalConstraints: [
    "Uses AQA N_A = 6.02 × 10^23 mol^-1",
    "c14SampleCpm < c14LivingCpm for positive archaeological age",
  ],
  probeSpecs: [
    {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "molar-activity",
      sampleMassMg: 2.4,
      molarMassGPerMol: 60,
      halfLifeSeconds: 1.66e8,
      c14LivingCpm: 16.0,
      c14SampleCpm: 6.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
    {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "c14-dating",
      sampleMassMg: 5.0,
      molarMassGPerMol: 14,
      halfLifeSeconds: 1.81e11,
      c14LivingCpm: 15.6,
      c14SampleCpm: 5.2,
      c14HalfLifeYr: 5730,
      probWindowS: 60,
    },
    {
      kind: "al-cg-molar-decay-c14-critical-mass",
      mode: "critical-mass",
      sampleMassMg: 100,
      molarMassGPerMol: 235,
      halfLifeSeconds: 2.22e16,
      c14LivingCpm: 16.0,
      c14SampleCpm: 8.0,
      c14HalfLifeYr: 5730,
      probWindowS: 10,
    },
  ],
  validate: validateMolarC14,
  solve: solveMolarC14,
  renderSvg: renderMolarC14Svg,
};

/* ========================================================================== */
/*  11. al-cg-curved-tangent-quadratic-recoil (3.4.1.1–3.4.1.6, mechanics)    */
/* ========================================================================== */

const mechGapsFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-curved-tangent-quadratic-recoil"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["curved-tangent", "quadratic-projectile", "force-triangle", "recoil-explosion"],
  },
  { name: "vTerminalMPerS", type: "number", unit: "m s^-1", bounds: "12 <= vT <= 60" },
  { name: "tauS", type: "number", unit: "s", bounds: "2 <= tau <= 10" },
  { name: "tangentTimeS", type: "number", unit: "s", bounds: "1 <= tTan <= 8" },
  { name: "launchSpeedMPerS", type: "number", unit: "m s^-1", bounds: "8 <= u <= 40" },
  { name: "launchAngleDeg", type: "number", unit: "deg", bounds: "15 <= theta <= 65" },
  { name: "cliffHeightM", type: "number", unit: "m", bounds: "10 <= h <= 80" },
  { name: "weightN", type: "number", unit: "N", bounds: "20 <= W <= 400" },
  { name: "angleLeftDeg", type: "number", unit: "deg", bounds: "20 <= a1 <= 70" },
  { name: "angleRightDeg", type: "number", unit: "deg", bounds: "20 <= a2 <= 70" },
  { name: "mass1Kg", type: "number", unit: "kg", bounds: "0.4 <= m1 <= 5.0" },
  { name: "mass2Kg", type: "number", unit: "kg", bounds: "0.4 <= m2 <= 8.0" },
  { name: "speed1MPerS", type: "number", unit: "m s^-1", bounds: "0.5 <= v1 <= 12" },
];

function validateMechGaps(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-curved-tangent-quadratic-recoil") {
    issues.push('kind must be "al-cg-curved-tangent-quadratic-recoil"');
  }
  if (
    spec.mode !== "curved-tangent" &&
    spec.mode !== "quadratic-projectile" &&
    spec.mode !== "force-triangle" &&
    spec.mode !== "recoil-explosion"
  ) {
    issues.push("invalid mode");
  }
  const posKeys = [
    "vTerminalMPerS",
    "tauS",
    "tangentTimeS",
    "launchSpeedMPerS",
    "launchAngleDeg",
    "cliffHeightM",
    "weightN",
    "angleLeftDeg",
    "angleRightDeg",
    "mass1Kg",
    "mass2Kg",
    "speed1MPerS",
  ];
  for (const k of posKeys) {
    if (!isPosNum(spec[k])) issues.push(`${k} must be positive`);
  }
  if (
    isPosNum(spec.angleLeftDeg) &&
    isPosNum(spec.angleRightDeg) &&
    spec.angleLeftDeg + spec.angleRightDeg >= 165
  ) {
    issues.push("angleLeftDeg + angleRightDeg must be < 165 deg");
  }
  return { valid: issues.length === 0, issues };
}

function solveMechGaps(spec: Record<string, unknown>): DomainSolveOutput {
  const vT = spec.vTerminalMPerS as number;
  const tau = spec.tauS as number;
  const tTan = spec.tangentTimeS as number;
  const u = spec.launchSpeedMPerS as number;
  const thetaDeg = spec.launchAngleDeg as number;
  const h = spec.cliffHeightM as number;
  const W = spec.weightN as number;
  const a1Deg = spec.angleLeftDeg as number;
  const a2Deg = spec.angleRightDeg as number;
  const m1 = spec.mass1Kg as number;
  const m2 = spec.mass2Kg as number;
  const v1 = spec.speed1MPerS as number;

  // 1. Curved v-t tangent (MS 3.6)
  const speedAtTangentMPerS = vT * (1 - Math.exp(-tTan / tau));
  const instantaneousAccelMPerS2 = (vT / tau) * Math.exp(-tTan / tau);
  const averageAccelFromZeroMPerS2 = speedAtTangentMPerS / tTan;
  // Two clean points along the tangent line at t = 0 and t = tTan + 4 s
  const tangentVAt0 = speedAtTangentMPerS - instantaneousAccelMPerS2 * tTan;
  const tangentVAtSpan = speedAtTangentMPerS + instantaneousAccelMPerS2 * 4;

  // 2. Quadratic-formula cliff projectile (MS 2.4): 0.5*g*t^2 - u_y*t - h = 0
  const rad = (thetaDeg * Math.PI) / 180;
  const uVerticalMPerS = u * Math.sin(rad);
  const uHorizontalMPerS = u * Math.cos(rad);
  const qa = 0.5 * ALEVEL_G_MS2;
  const qb = -uVerticalMPerS;
  const qc = -h;
  const quadraticFlightTimeS = (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
  const horizontalRangeM = uHorizontalMPerS * quadraticFlightTimeS;
  const impactSpeedMPerS = Math.sqrt(u * u + 2 * ALEVEL_G_MS2 * h);

  // 3. 3-coplanar-force closed vector triangle (angles a1, a2 above horizontal)
  const a1 = (a1Deg * Math.PI) / 180;
  const a2 = (a2Deg * Math.PI) / 180;
  // T1 cos(a1) = T2 cos(a2); T1 sin(a1) + T2 sin(a2) = W
  const denom = Math.sin(a1 + a2);
  const tension1N = (W * Math.cos(a2)) / denom;
  const tension2N = (W * Math.cos(a1)) / denom;

  // 4. 1D Explosion / recoil from rest
  const recoilSpeed2MPerS = (m1 * v1) / m2;
  const momentumMagKgMS = m1 * v1;
  const ke1J = 0.5 * m1 * v1 * v1;
  const ke2J = 0.5 * m2 * recoilSpeed2MPerS * recoilSpeed2MPerS;
  const totalKeReleasedJ = ke1J + ke2J;
  const keRatio1To2 = m2 / m1;

  const quantities: VerifiedQuantityMap = {
    speedAtTangentMPerS,
    instantaneousAccelMPerS2,
    averageAccelFromZeroMPerS2,
    tangentVAt0,
    tangentVAtSpan,
    uVerticalMPerS,
    uHorizontalMPerS,
    quadraticFlightTimeS,
    horizontalRangeM,
    impactSpeedMPerS,
    tension1N,
    tension2N,
    recoilSpeed2MPerS,
    momentumMagKgMS,
    ke1J,
    ke2J,
    totalKeReleasedJ,
    keRatio1To2,
    tangentGradientAnchor:
      "instantaneous acceleration equals the gradient of the tangent drawn to the curved velocity-time graph at that instant, rather than the chord from the origin",
    airResistanceTrajectoryAnchor:
      "air resistance opposes motion continuously, reducing both maximum height and horizontal range while producing an asymmetric path with a steeper downward descent",
    closedTriangleAnchor:
      "three coplanar forces acting at a point are in equilibrium if and only if their vectors form a closed triangle head-to-tail giving zero resultant force",
    recoilKeSplitAnchor:
      "because both fragments gain equal and opposite momenta from rest, the lighter mass moves faster and gains the greater proportion of the released kinetic energy",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/curved-tangent-quadratic-recoil/1.0.0",
    quantities,
    publicNumbers: [vT, tTan, u, thetaDeg, h, W, a1Deg, a2Deg, m1, m2, v1],
    publicLabels: [`t = ${fmtAxisTick(tTan)} s`, `W = ${fmtAxisTick(W)} N`],
  };
}

function renderMechGapsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const vT = spec.vTerminalMPerS as number;
  const tau = spec.tauS as number;
  const tTan = spec.tangentTimeS as number;
  const u = spec.launchSpeedMPerS as number;
  const thetaDeg = spec.launchAngleDeg as number;
  const h = spec.cliffHeightM as number;
  const W = spec.weightN as number;
  const a1Deg = spec.angleLeftDeg as number;
  const a2Deg = spec.angleRightDeg as number;
  const m1 = spec.mass1Kg as number;
  const m2 = spec.mass2Kg as number;
  const v1 = spec.speed1MPerS as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("arr-blue", PALETTE.blue),
    arrowMarkerDef("arr-red", PALETTE.red),
    arrowMarkerDef("arr-teal", PALETTE.teal),
    arrowMarkerDef("arr-ink", PALETTE.ink),
  ].join("");

  if (mode === "curved-tangent") {
    const plotL = 70;
    const plotR = 594;
    const plotT = 56;
    const plotB = 296;
    const maxT = Math.ceil((tau * 3) / 2) * 2;
    const maxV = Math.ceil((vT * 1.15) / 5) * 5;
    const toX = (t: number) => plotL + (t / maxT) * (plotR - plotL);
    const toY = (v: number) => plotB - (v / maxV) * (plotB - plotT);

    const curvePts: [number, number][] = [];
    for (let i = 0; i <= 60; i += 1) {
      const t = (maxT * i) / 60;
      curvePts.push([toX(t), toY(vT * (1 - Math.exp(-t / tau)))]);
    }
    const vAtTan = vT * (1 - Math.exp(-tTan / tau));
    const slope = (vT / tau) * Math.exp(-tTan / tau);
    const tA = Math.max(0, tTan - 2.5);
    const vA = Math.max(0, vAtTan + slope * (tA - tTan));
    const tB = Math.min(maxT, tTan + 4.0);
    const vB = Math.min(maxV, vAtTan + slope * (tB - tTan));

    publicNumbers.push(0, tTan, vT);
    publicLabels.push("0", fmtAxisTick(tTan), fmtAxisTick(vT));
    const gridParts: string[] = [];
    for (let i = 0; i <= 4; i += 1) {
      const tv = (maxT * i) / 4;
      const gx = toX(tv);
      gridParts.push(
        `<line x1="${fc(gx)}" y1="${plotT}" x2="${fc(gx)}" y2="${plotB}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
        svgText(gx, plotB + 16, fmtAxisTick(tv), { size: 10, anchor: "middle", fill: PALETTE.muted }),
      );
      publicNumbers.push(tv);
      publicLabels.push(fmtAxisTick(tv));
    }
    for (let j = 0; j <= 4; j += 1) {
      const yv = (maxV * j) / 4;
      const gy = toY(yv);
      gridParts.push(
        `<line x1="${plotL}" y1="${fc(gy)}" x2="${plotR}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`,
        svgText(plotL - 8, gy + 4, fmtAxisTick(yv), { size: 10, anchor: "end", fill: PALETTE.muted }),
      );
      publicNumbers.push(yv);
      publicLabels.push(fmtAxisTick(yv));
    }

    const body = [
      svgText(24, 28, "Non-Uniform Acceleration Curved Velocity–Time Graph & Tangent (MS 3.6)", {
        size: 12.2,
        weight: 700,
      }),
      ...gridParts,
      `<line x1="${plotL}" y1="${fc(toY(vT))}" x2="${plotR}" y2="${fc(toY(vT))}" stroke="${PALETTE.teal}" stroke-width="1.4" stroke-dasharray="5,4"/>`,
      svgText(plotR - 6, toY(vT) - 6, `Terminal velocity vₜ = ${fmtAxisTick(vT)} m s⁻¹`, {
        size: 10,
        anchor: "end",
        fill: PALETTE.teal,
        weight: 600,
      }),
      `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${plotL}" y1="${plotB}" x2="${plotR}" y2="${plotB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<path d="${polylinePath(curvePts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`,
      // Tangent & gradient triangle
      `<line x1="${fc(toX(tA))}" y1="${fc(toY(vA))}" x2="${fc(toX(tB))}" y2="${fc(toY(vB))}" stroke="${PALETTE.red}" stroke-width="2.1"/>`,
      `<line x1="${fc(toX(tA))}" y1="${fc(toY(vA))}" x2="${fc(toX(tB))}" y2="${fc(toY(vA))}" stroke="${PALETTE.red}" stroke-width="1.3" stroke-dasharray="4,3"/>`,
      `<line x1="${fc(toX(tB))}" y1="${fc(toY(vA))}" x2="${fc(toX(tB))}" y2="${fc(toY(vB))}" stroke="${PALETTE.red}" stroke-width="1.3" stroke-dasharray="4,3"/>`,
      `<circle cx="${fc(toX(tTan))}" cy="${fc(toY(vAtTan))}" r="4.5" fill="${PALETTE.red}"/>`,
      svgText(toX(tTan) + 8, toY(vAtTan) + 16, `Tangent at t = ${fmtAxisTick(tTan)} s`, {
        size: 10.5,
        weight: 700,
        fill: PALETTE.red,
      }),
      svgText((plotL + plotR) / 2, plotB + 38, "Time t (s)", { size: 11, anchor: "middle", weight: 600 }),
      svgText(20, (plotT + plotB) / 2, "Velocity v (m s⁻¹)", {
        size: 11,
        anchor: "middle",
        weight: 600,
        rotate: `rotate(-90 20 ${(plotT + plotB) / 2})`,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-curved-tangent-quadratic-recoil",
      svgMarkup: svgWrap("Curved non-uniform velocity-time graph with tangent gradient triangle", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "quadratic-projectile") {
    publicNumbers.push(u, thetaDeg, h);
    publicLabels.push(`u = ${fmtAxisTick(u)} m s⁻¹`, `${fmtAxisTick(thetaDeg)}°`, `h = ${fmtAxisTick(h)} m`);

    const body = [
      svgText(24, 28, "Oblique Cliff Launch: Quadratic Trajectory & Air-Resistance Comparison", {
        size: 12.5,
        weight: 700,
      }),
      // Cliff block + sea level
      `<rect x="34" y="156" width="104" height="148" fill="${PALETTE.slateSoft}" stroke="${PALETTE.slate}" stroke-width="1.8"/>`,
      `<line x1="138" y1="304" x2="604" y2="304" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      svgText(564, 322, "Sea level", { size: 10, anchor: "end", fill: PALETTE.blue, weight: 600 }),
      // Height h arrow
      `<line x1="116" y1="158" x2="116" y2="302" stroke="${PALETTE.ink}" stroke-width="1.4" marker-start="url(#arr-ink)" marker-end="url(#arr-ink)"/>`,
      svgText(108, 234, `h = ${fmtAxisTick(h)} m`, { size: 10.5, anchor: "end", weight: 700 }),
      // Launch velocity vector
      `<line x1="138" y1="156" x2="226" y2="96" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#arr-blue)"/>`,
      `<line x1="138" y1="156" x2="232" y2="156" stroke="${PALETTE.muted}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
      svgText(212, 148, `θ = ${fmtAxisTick(thetaDeg)}°`, { size: 10.5, weight: 600 }),
      svgText(188, 92, `u = ${fmtAxisTick(u)} m s⁻¹`, { size: 10.5, weight: 700, fill: PALETTE.blue }),
      // Ideal vacuum parabola (blue)
      `<path d="M 138 156 Q 318 14 558 304" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`,
      svgText(466, 134, "No air resistance", { size: 10.5, weight: 700, fill: PALETTE.blue }),
      svgText(466, 148, "(symmetric parabola)", { size: 10, fill: PALETTE.blue }),
      // With air resistance (red dashed, lower peak, shorter range, steeper drop)
      `<path d="M 138 156 C 242 78 360 112 436 304" fill="none" stroke="${PALETTE.red}" stroke-width="2.2" stroke-dasharray="6,4"/>`,
      svgText(322, 224, "With air resistance", { size: 10.5, weight: 700, fill: PALETTE.red }),
      svgText(322, 238, "(lower, shorter, steeper)", { size: 10, fill: PALETTE.red }),
      svgText(340, 344, "Vertical SUVAT: −h = (u sin θ)t − ½ g t²  (g = 9.81 m s⁻²)", {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.muted,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-curved-tangent-quadratic-recoil",
      svgMarkup: svgWrap("Cliff projectile launch comparing ideal and air-resistance paths", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "force-triangle") {
    publicNumbers.push(W, a1Deg, a2Deg);
    publicLabels.push(`W = ${fmtAxisTick(W)} N`, `${fmtAxisTick(a1Deg)}°`, `${fmtAxisTick(a2Deg)}°`);

    const body = [
      svgText(24, 28, "Three Coplanar Forces in Equilibrium & Closed Vector Triangle", {
        size: 12.5,
        weight: 700,
      }),
      // Left: physical knot setup
      `<line x1="36" y1="68" x2="314" y2="68" stroke="${PALETTE.slate}" stroke-width="4"/>`,
      `<line x1="84" y1="68" x2="176" y2="174" stroke="${PALETTE.blue}" stroke-width="2.4"/>`,
      `<line x1="278" y1="68" x2="176" y2="174" stroke="${PALETTE.teal}" stroke-width="2.4"/>`,
      `<line x1="176" y1="174" x2="176" y2="274" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#arr-red)"/>`,
      `<circle cx="176" cy="174" r="5" fill="${PALETTE.ink}"/>`,
      `<rect x="150" y="276" width="52" height="36" rx="4" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
      svgText(176, 299, `${fmtAxisTick(W)} N`, { size: 11, anchor: "middle", weight: 700, fill: PALETTE.red }),
      svgText(116, 134, hidden.has("tension1N") ? "T₁" : "T₁", { size: 12, weight: 700, fill: PALETTE.blue }),
      svgText(238, 134, hidden.has("tension2N") ? "T₂" : "T₂", { size: 12, weight: 700, fill: PALETTE.teal }),
      svgText(104, 86, `${fmtAxisTick(a1Deg)}°`, { size: 10.5, fill: PALETTE.blue, weight: 600 }),
      svgText(246, 86, `${fmtAxisTick(a2Deg)}°`, { size: 10.5, fill: PALETTE.teal, weight: 600 }),
      // Right: closed head-to-tail vector triangle
      `<rect x="352" y="64" width="260" height="256" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
      svgText(482, 88, "Closed Vector Triangle (Zero Resultant)", { size: 11, anchor: "middle", weight: 700 }),
      `<line x1="414" y1="112" x2="414" y2="286" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#arr-red)"/>`,
      `<line x1="414" y1="286" x2="554" y2="206" stroke="${PALETTE.teal}" stroke-width="2.6" marker-end="url(#arr-teal)"/>`,
      `<line x1="554" y1="206" x2="414" y2="112" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#arr-blue)"/>`,
      svgText(396, 204, "W", { size: 12, anchor: "end", weight: 700, fill: PALETTE.red }),
      svgText(496, 260, "T₂", { size: 12, weight: 700, fill: PALETTE.teal }),
      svgText(496, 150, "T₁", { size: 12, weight: 700, fill: PALETTE.blue }),
      svgText(482, 308, "Head-to-tail arrows close cleanly", { size: 10, anchor: "middle", fill: PALETTE.muted }),
    ].join("\n");

    return {
      visualFamily: "al-cg-curved-tangent-quadratic-recoil",
      svgMarkup: svgWrap("Three coplanar forces in equilibrium and closed vector triangle", defs, body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Recoil explosion
  publicNumbers.push(m1, m2, v1);
  publicLabels.push(
    `m₁ = ${fmtAxisTick(m1)} kg`,
    `m₂ = ${fmtAxisTick(m2)} kg`,
    `v₁ = ${fmtAxisTick(v1)} m s⁻¹`,
  );
  const body = [
    svgText(24, 28, "One-Dimensional Explosion / Recoil from Rest (0 = m₁v₁ + m₂v₂)", {
      size: 12.5,
      weight: 700,
    }),
    // Before release panel
    `<rect x="34" y="54" width="572" height="114" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(50, 76, "Before release (initially at rest, zero total momentum)", { size: 11, weight: 700 }),
    `<line x1="66" y1="148" x2="574" y2="148" stroke="${PALETTE.slate}" stroke-width="2"/>`,
    `<rect x="218" y="102" width="84" height="42" rx="4" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
    svgText(260, 128, `m₁ = ${fmtAxisTick(m1)} kg`, { size: 11, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    `<rect x="302" y="114" width="36" height="18" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.5"/>`,
    svgText(320, 100, "Compressed spring", { size: 9.5, anchor: "middle", fill: PALETTE.amber, weight: 600 }),
    `<rect x="338" y="102" width="102" height="42" rx="4" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`,
    svgText(389, 128, `m₂ = ${fmtAxisTick(m2)} kg`, { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    // After release panel
    `<rect x="34" y="190" width="572" height="142" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    svgText(50, 212, "After spring release (equal & opposite momenta: m₁v₁ = m₂v₂)", { size: 11, weight: 700 }),
    `<line x1="66" y1="306" x2="574" y2="306" stroke="${PALETTE.slate}" stroke-width="2"/>`,
    `<rect x="140" y="260" width="84" height="42" rx="4" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
    svgText(182, 286, `m₁ = ${fmtAxisTick(m1)} kg`, { size: 11, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    `<line x1="138" y1="244" x2="78" y2="244" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#arr-blue)"/>`,
    svgText(108, 236, `v₁ = ${fmtAxisTick(v1)} m s⁻¹`, { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    `<rect x="410" y="260" width="102" height="42" rx="4" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`,
    svgText(461, 286, `m₂ = ${fmtAxisTick(m2)} kg`, { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    `<line x1="514" y1="244" x2="574" y2="244" stroke="${PALETTE.teal}" stroke-width="2.4" marker-end="url(#arr-teal)"/>`,
    svgText(544, 236, hidden.has("recoilSpeed2MPerS") ? "v₂ = ?" : `v₂`, {
      size: 10.5,
      anchor: "middle",
      weight: 700,
      fill: PALETTE.teal,
    }),
  ].join("\n");

  return {
    visualFamily: "al-cg-curved-tangent-quadratic-recoil",
    svgMarkup: svgWrap("One-dimensional trolley recoil explosion from rest", defs, body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const curvedTangentQuadraticRecoilPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "al-cg-curved-tangent-quadratic-recoil",
  summary:
    "AQA 3.4.1.1–3.4.1.6 & DfE MS 3.6/2.4 curved v–t tangent gradient, quadratic SUVAT projectile, air resistance trajectory, 3-force triangle, and 1D recoil.",
  requiredFields: mechGapsFields,
  physicalConstraints: [
    "Uses UK A-Level g = 9.81 m s^-2 throughout",
    "Closed force triangle satisfies ΣF_x = 0 and ΣF_y = 0",
  ],
  probeSpecs: [
    {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "curved-tangent",
      vTerminalMPerS: 32,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 18,
      launchAngleDeg: 35,
      cliffHeightM: 25,
      weightN: 120,
      angleLeftDeg: 40,
      angleRightDeg: 50,
      mass1Kg: 1.2,
      mass2Kg: 3.0,
      speed1MPerS: 2.5,
    },
    {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "quadratic-projectile",
      vTerminalMPerS: 30,
      tauS: 5.0,
      tangentTimeS: 3.0,
      launchSpeedMPerS: 20,
      launchAngleDeg: 30,
      cliffHeightM: 35,
      weightN: 150,
      angleLeftDeg: 35,
      angleRightDeg: 55,
      mass1Kg: 0.8,
      mass2Kg: 2.4,
      speed1MPerS: 3.0,
    },
    {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "force-triangle",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.5,
      mass2Kg: 4.5,
      speed1MPerS: 2.4,
    },
    {
      kind: "al-cg-curved-tangent-quadratic-recoil",
      mode: "recoil-explosion",
      vTerminalMPerS: 28,
      tauS: 4.0,
      tangentTimeS: 2.0,
      launchSpeedMPerS: 16,
      launchAngleDeg: 40,
      cliffHeightM: 20,
      weightN: 180,
      angleLeftDeg: 30,
      angleRightDeg: 60,
      mass1Kg: 1.2,
      mass2Kg: 3.6,
      speed1MPerS: 3.0,
    },
  ],
  validate: validateMechGaps,
  solve: solveMechGaps,
  renderSvg: renderMechGapsSvg,
};

/* ========================================================================== */
/*  12. al-cg-units-repeatability-rp-polish (3.1, RP1/RP5/RP9/RP10, circuits) */
/* ========================================================================== */

const unitsRpFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-cg-units-repeatability-rp-polish"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["rp9-charging", "rp5-ammeter-voltmeter", "rp10-length-field", "kwh-repeatability"],
  },
  { name: "supplyVoltageV", type: "number", unit: "V", bounds: "4 <= V0 <= 15" },
  { name: "resistanceKOhm", type: "number", unit: "kOhm", bounds: "10 <= R <= 220" },
  { name: "capacitanceUf", type: "number", unit: "uF", bounds: "100 <= C <= 2200" },
  { name: "chargeTimeS", type: "number", unit: "s", bounds: "5 <= t <= 120" },
  { name: "powerKw", type: "number", unit: "kW", bounds: "0.2 <= P <= 12" },
  { name: "durationHours", type: "number", unit: "h", bounds: "0.5 <= t <= 24" },
  { name: "rp10CurrentA", type: "number", unit: "A", bounds: "0.5 <= I <= 6.0" },
  { name: "rp10LengthCm", type: "number", unit: "cm", bounds: "2 <= L <= 12" },
  { name: "rp10FieldMt", type: "number", unit: "mT", bounds: "15 <= B <= 120" },
  { name: "rp1MuRatio", type: "number", bounds: "1.2 <= ratio <= 9.0" },
  { name: "rp1Freq1Hz", type: "number", unit: "Hz", bounds: "30 <= f1 <= 300" },
  { name: "rp5AmmeterA", type: "number", unit: "A", bounds: "0.1 <= I <= 1.5" },
  { name: "rp5VoltmeterV", type: "number", unit: "V", bounds: "0.2 <= V <= 6.0" },
  { name: "rp5LengthM", type: "number", unit: "m", bounds: "0.2 <= L <= 1.2" },
  { name: "rp5DiameterMm", type: "number", unit: "mm", bounds: "0.15 <= d <= 1.0" },
];

function validateUnitsRp(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-cg-units-repeatability-rp-polish") {
    issues.push('kind must be "al-cg-units-repeatability-rp-polish"');
  }
  if (
    spec.mode !== "rp9-charging" &&
    spec.mode !== "rp5-ammeter-voltmeter" &&
    spec.mode !== "rp10-length-field" &&
    spec.mode !== "kwh-repeatability"
  ) {
    issues.push("invalid mode");
  }
  const posKeys = [
    "supplyVoltageV",
    "resistanceKOhm",
    "capacitanceUf",
    "chargeTimeS",
    "powerKw",
    "durationHours",
    "rp10CurrentA",
    "rp10LengthCm",
    "rp10FieldMt",
    "rp1MuRatio",
    "rp1Freq1Hz",
    "rp5AmmeterA",
    "rp5VoltmeterV",
    "rp5LengthM",
    "rp5DiameterMm",
  ];
  for (const k of posKeys) {
    if (!isPosNum(spec[k])) issues.push(`${k} must be positive`);
  }
  return { valid: issues.length === 0, issues };
}

function solveUnitsRp(spec: Record<string, unknown>): DomainSolveOutput {
  const v0 = spec.supplyVoltageV as number;
  const rKOhm = spec.resistanceKOhm as number;
  const cUf = spec.capacitanceUf as number;
  const tChg = spec.chargeTimeS as number;
  const pKw = spec.powerKw as number;
  const durH = spec.durationHours as number;
  const i10 = spec.rp10CurrentA as number;
  const l10Cm = spec.rp10LengthCm as number;
  const b10Mt = spec.rp10FieldMt as number;
  const muRatio = spec.rp1MuRatio as number;
  const f1Hz = spec.rp1Freq1Hz as number;
  const i5 = spec.rp5AmmeterA as number;
  const v5 = spec.rp5VoltmeterV as number;
  const l5 = spec.rp5LengthM as number;
  const d5Mm = spec.rp5DiameterMm as number;

  // RP9 charging
  const timeConstantTauS = rKOhm * 1e3 * (cUf * 1e-6);
  const vcAtTV = v0 * (1 - Math.exp(-tChg / timeConstantTauS));
  const residualVoltageV = v0 - vcAtTV;
  const lnResidualAtT = Math.log(residualVoltageV);
  const linearSlopeMagPerS = 1 / timeConstantTauS;
  const initialCurrentMa = (v0 / (rKOhm * 1e3)) * 1e3;

  // 3.1.1 kW h <-> J
  const energyKwh = pKw * durH;
  const energyMJ = energyKwh * 3.6;
  const energyJ = energyKwh * 3.6e6;

  // RP10 F = BIL & top-pan balance reading
  const magForceN = b10Mt * 1e-3 * i10 * (l10Cm * 1e-2);
  const magForceMn = magForceN * 1e3;
  const balanceMassReadingG = (magForceN / ALEVEL_G_MS2) * 1e3;
  const forcePerLengthNPerM = b10Mt * 1e-3 * i10;

  // RP1 varying mu: f1 = (1/2L) sqrt(T/mu)
  const rp1Freq2Hz = f1Hz / Math.sqrt(muRatio);

  // RP5 resistivity from ammeter, voltmeter, micrometer
  const rp5ResistanceOhm = v5 / i5;
  const rp5AreaM2 = Math.PI * ((d5Mm * 1e-3) / 2) ** 2;
  const rp5ResistivityOhmM = (rp5ResistanceOhm * rp5AreaM2) / l5;

  const quantities: VerifiedQuantityMap = {
    timeConstantTauS,
    vcAtTV,
    residualVoltageV,
    lnResidualAtT,
    linearSlopeMagPerS,
    initialCurrentMa,
    energyKwh,
    energyMJ,
    energyJ,
    magForceN,
    magForceMn,
    balanceMassReadingG,
    forcePerLengthNPerM,
    rp1Freq2Hz,
    rp5ResistanceOhm,
    rp5AreaM2,
    rp5ResistivityOhmM,
    repeatabilityAnchor:
      "repeatability means the original experimenter gets consistent results using the same apparatus and method, whereas reproducibility means different experimenters or apparatus obtain consistent results",
    sigFigsUncertaintyAnchor:
      "round the absolute uncertainty to one significant figure and quote the measured mean value to the exact same decimal place as that uncertainty",
    rp9ChargingLinearAnchor:
      "during capacitor charging, plotting ln(V0 minus VC) against time gives a straight line of gradient minus 1/(RC) and vertical intercept ln(V0), while the area under the current-time curve equals total charge stored",
    rp5MetersAnchor:
      "connect the ammeter in series and the high-resistance voltmeter in parallel across the measured wire length, keep the current low to avoid heating, and measure wire diameter in perpendicular directions with a micrometer",
    rp1VaryMuAnchor:
      "holding string length and tension constant, increasing the mass per unit length reduces the first-harmonic frequency inversely with the square root of mass per unit length",
    rp10VaryLBAnchor:
      "at fixed current, the magnetic force on the wire and equal-opposite downward force on the magnet scale directly proportionally with both the active wire length inside the uniform field and the magnetic flux density",
  };

  return {
    solverId: "sixthphysics/alevel-core-gaps/units-repeatability-rp-polish/1.0.0",
    quantities,
    publicNumbers: [v0, rKOhm, cUf, pKw, durH, i10, l10Cm, b10Mt, i5, v5, l5, d5Mm],
    publicLabels: [`V₀ = ${fmtAxisTick(v0)} V`, `R = ${fmtAxisTick(rKOhm)} kΩ`],
  };
}

function renderUnitsRpSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const mode = spec.mode as string;
  const v0 = spec.supplyVoltageV as number;
  const rKOhm = spec.resistanceKOhm as number;
  const cUf = spec.capacitanceUf as number;
  const pKw = spec.powerKw as number;
  const durH = spec.durationHours as number;
  const i10 = spec.rp10CurrentA as number;
  const l10Cm = spec.rp10LengthCm as number;
  const i5 = spec.rp5AmmeterA as number;
  const v5 = spec.rp5VoltmeterV as number;
  const l5 = spec.rp5LengthM as number;
  const d5Mm = spec.rp5DiameterMm as number;
  const hidden = makeHiddenSet(options);
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  if (mode === "rp9-charging") {
    const tau = rKOhm * 1e3 * (cUf * 1e-6);
    const supplyLabel = `Supply V₀ = ${fmtAxisTick(v0)} V, R = ${fmtAxisTick(rKOhm)} kΩ`;
    publicNumbers.push(v0, rKOhm, cUf);
    publicLabels.push(
      `V₀ = ${fmtAxisTick(v0)} V`,
      `${fmtAxisTick(rKOhm)} kΩ`,
      `${fmtAxisTick(cUf)} μF`,
      supplyLabel,
    );

    // Left: V_C(t) rising charging curve
    const lL = 56;
    const lR = 300;
    const lT = 62;
    const lB = 294;
    const maxT = 4 * tau;
    const toLX = (t: number) => lL + (t / maxT) * (lR - lL);
    const toLY = (v: number) => lB - (v / (v0 * 1.12)) * (lB - lT);
    const chgPts: [number, number][] = [];
    for (let i = 0; i <= 50; i += 1) {
      const t = (maxT * i) / 50;
      chgPts.push([toLX(t), toLY(v0 * (1 - Math.exp(-t / tau)))]);
    }

    // Right: ln(V0 - VC) vs t straight line
    const rL = 374;
    const rR = 612;
    const rT = 62;
    const rB = 294;
    const body = [
      svgText(24, 28, "RP9 Capacitor Charging Curve V꜀(t) & Linearization ln(V₀ − V꜀) vs t", {
        size: 12.2,
        weight: 700,
      }),
      // Left panel
      `<line x1="${lL}" y1="${lT}" x2="${lL}" y2="${lB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${lL}" y1="${lB}" x2="${lR}" y2="${lB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${lL}" y1="${fc(toLY(v0))}" x2="${lR}" y2="${fc(toLY(v0))}" stroke="${PALETTE.teal}" stroke-width="1.4" stroke-dasharray="5,3"/>`,
      svgText(lL - 6, toLY(v0) + 4, `V₀`, { size: 10.5, anchor: "end", weight: 700, fill: PALETTE.teal }),
      `<path d="${polylinePath(chgPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`,
      svgText(lL + 10, lT + 14, `V꜀ = V₀(1 − e⁻ᵗ/ᴿᶜ)`, { size: 10.5, weight: 700, fill: PALETTE.blue }),
      svgText((lL + lR) / 2, lB + 26, "Time t (s)", { size: 10.5, anchor: "middle", weight: 600 }),
      svgText(22, (lT + lB) / 2, "Capacitor p.d. V꜀ (V)", {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        rotate: `rotate(-90 22 ${(lT + lB) / 2})`,
      }),
      svgText(
        178,
        342,
        `Supply V₀ = ${fmtAxisTick(v0)} V, R = ${fmtAxisTick(rKOhm)} kΩ`,
        { size: 10, anchor: "middle", fill: PALETTE.muted },
      ),
      // Right panel: linear log plot
      `<line x1="${rL}" y1="${rT}" x2="${rL}" y2="${rB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${rL}" y1="${rB}" x2="${rR}" y2="${rB}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${rL}" y1="${rT + 20}" x2="${rR - 14}" y2="${rB - 26}" stroke="${PALETTE.red}" stroke-width="2.6"/>`,
      svgText(rL - 6, rT + 24, "ln V₀", { size: 10, anchor: "end", weight: 700, fill: PALETTE.red }),
      svgText(494, 156, "Gradient = −1 / (RC)", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.red }),
      svgText((rL + rR) / 2, rB + 26, "Time t (s)", { size: 10.5, anchor: "middle", weight: 600 }),
      svgText(340, (rT + rB) / 2, "ln(V₀ − V꜀)", {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        rotate: `rotate(-90 340 ${(rT + rB) / 2})`,
      }),
      svgText(
        494,
        342,
        hidden.has("timeConstantTauS") ? "Determine τ = RC from gradient" : `Linearised charging plot`,
        { size: 10, anchor: "middle", fill: PALETTE.muted },
      ),
    ].join("\n");

    return {
      visualFamily: "al-cg-units-repeatability-rp-polish",
      svgMarkup: svgWrap("RP9 capacitor charging curve and logarithmic linearization", "", body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "rp5-ammeter-voltmeter") {
    publicNumbers.push(i5, v5, l5, d5Mm);
    publicLabels.push(`${fmtAxisTick(i5)} A`, `${fmtAxisTick(v5)} V`, `${fmtAxisTick(l5)} m`, `${fmtAxisTick(d5Mm)} mm`);
    const body = [
      svgText(24, 28, "RP5 Resistivity of a Wire: Ammeter, Voltmeter & Micrometer Arrangement", {
        size: 12.2,
        weight: 700,
      }),
      // Circuit loop
      `<rect x="74" y="80" width="490" height="170" fill="none" stroke="${PALETTE.ink}" stroke-width="2"/>`,
      // DC supply on left
      `<rect x="64" y="136" width="20" height="58" fill="#ffffff"/>`,
      `<line x1="56" y1="152" x2="92" y2="152" stroke="${PALETTE.ink}" stroke-width="2.4"/>`,
      `<line x1="66" y1="176" x2="82" y2="176" stroke="${PALETTE.ink}" stroke-width="4"/>`,
      svgText(46, 168, "DC", { size: 10.5, anchor: "end", weight: 700 }),
      // Series ammeter on top-left
      `<circle cx="186" cy="80" r="20" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
      svgText(186, 85, "A", { size: 14, anchor: "middle", weight: 700, fill: PALETTE.blue }),
      svgText(186, 54, `Series ammeter (${fmtAxisTick(i5)} A)`, { size: 10, anchor: "middle", fill: PALETTE.blue, weight: 600 }),
      // Variable resistor on top-right
      `<rect x="358" y="68" width="84" height="24" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
      `<line x1="364" y1="100" x2="436" y2="60" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
      svgText(400, 54, "Variable resistor (keeps I small)", { size: 9.8, anchor: "middle", fill: PALETTE.amber, weight: 600 }),
      // Resistance wire on bottom
      `<rect x="174" y="242" width="290" height="16" fill="#cbd5e1" stroke="${PALETTE.slate}" stroke-width="1.6"/>`,
      svgText(319, 254, `Test wire (L = ${fmtAxisTick(l5)} m, d = ${fmtAxisTick(d5Mm)} mm)`, {
        size: 10,
        anchor: "middle",
        weight: 700,
      }),
      // Parallel voltmeter across wire
      `<path d="M 196 250 L 196 312 L 442 312 L 442 250" fill="none" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      `<circle cx="319" cy="312" r="20" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`,
      svgText(319, 317, "V", { size: 14, anchor: "middle", weight: 700, fill: PALETTE.teal }),
      svgText(319, 348, `High-resistance parallel voltmeter (${fmtAxisTick(v5)} V) — micrometer measures d in perpendicular planes`, {
        size: 10,
        anchor: "middle",
        fill: PALETTE.teal,
        weight: 600,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-units-repeatability-rp-polish",
      svgMarkup: svgWrap("RP5 resistivity circuit with series ammeter and parallel voltmeter", "", body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "rp10-length-field") {
    publicNumbers.push(i10, l10Cm, 0);
    publicLabels.push(
      `I = ${fmtAxisTick(i10)} A`,
      `L = ${fmtAxisTick(l10Cm)} cm`,
      "Top-pan balance (tared to 0.00 g)",
    );
    const body = [
      svgText(24, 28, "RP10 Magnetic Force on a Conductor: Varying Active Length L & Flux Density B", {
        size: 12.2,
        weight: 700,
      }),
      // Top-pan balance & magnet yoke on left
      `<rect x="64" y="256" width="212" height="58" rx="6" fill="${PALETTE.slateSoft}" stroke="${PALETTE.slate}" stroke-width="2"/>`,
      svgText(170, 290, "Top-pan balance (tared to 0.00 g)", { size: 10.5, anchor: "middle", weight: 700 }),
      // U-shaped magnet yoke
      `<rect x="96" y="138" width="26" height="118" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
      `<rect x="218" y="138" width="26" height="118" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
      `<rect x="96" y="232" width="148" height="24" fill="#94a3b8" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
      svgText(109, 174, "N", { size: 12, anchor: "middle", weight: 700, fill: PALETTE.red }),
      svgText(231, 174, "S", { size: 12, anchor: "middle", weight: 700, fill: PALETTE.blue }),
      // Straight wire perpendicular to B
      `<line x1="126" y1="196" x2="214" y2="196" stroke="${PALETTE.amber}" stroke-width="5"/>`,
      svgText(170, 126, `Active length L = ${fmtAxisTick(l10Cm)} cm`, { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
      svgText(170, 184, `I = ${fmtAxisTick(i10)} A`, { size: 10, anchor: "middle", weight: 700 }),
      // Right: F vs L linear graph
      `<line x1="364" y1="74" x2="364" y2="286" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="364" y1="286" x2="596" y2="286" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="364" y1="286" x2="582" y2="96" stroke="${PALETTE.blue}" stroke-width="2.6"/>`,
      `<line x1="364" y1="286" x2="582" y2="162" stroke="${PALETTE.teal}" stroke-width="2.2" stroke-dasharray="5,3"/>`,
      svgText(534, 108, "Higher B", { size: 10.5, weight: 700, fill: PALETTE.blue }),
      svgText(534, 176, "Lower B", { size: 10.5, weight: 700, fill: PALETTE.teal }),
      svgText(480, 314, "Active wire length in field L (m)", { size: 10.5, anchor: "middle", weight: 600 }),
      svgText(340, 182, "Magnetic force F (N)", {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        rotate: "rotate(-90 340 182)",
      }),
      svgText(480, 340, "F = B I L = Δm g  →  gradient of F vs L equals B I", {
        size: 10.5,
        anchor: "middle",
        weight: 600,
        fill: PALETTE.muted,
      }),
    ].join("\n");

    return {
      visualFamily: "al-cg-units-repeatability-rp-polish",
      svgMarkup: svgWrap("RP10 magnetic force balance varying length and magnetic flux density", "", body),
      rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // kWh + repeatability vs reproducibility + PS 3.3 sig-fig visual
  publicNumbers.push(pKw, durH);
  publicLabels.push(`${fmtAxisTick(pKw)} kW`, `${fmtAxisTick(durH)} h`);
  const body = [
    svgText(24, 28, "SI Energy Units (kW h ↔ J), Repeatability vs Reproducibility & Uncertainty Rules", {
      size: 12,
      weight: 700,
    }),
    // Left card: kWh <-> J conversion
    `<rect x="30" y="56" width="276" height="270" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
    svgText(168, 84, "Electrical Energy Unit Conversion", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    svgText(168, 120, "1 kW h = 1000 W × 3600 s", { size: 11, anchor: "middle", weight: 600 }),
    svgText(168, 148, "1 kW h = 3.60 × 10⁶ J = 3.60 MJ", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.blue }),
    `<line x1="56" y1="172" x2="280" y2="172" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    svgText(168, 202, `Appliance rating: P = ${fmtAxisTick(pKw)} kW`, { size: 11, anchor: "middle", weight: 600 }),
    svgText(168, 228, `Operating time: t = ${fmtAxisTick(durH)} h`, { size: 11, anchor: "middle", weight: 600 }),
    svgText(168, 266, "E = P × t  (1 J = 1 W s = 1 kg m² s⁻²)", { size: 10, anchor: "middle", fill: PALETTE.muted }),
    // Right card: Repeatability vs Reproducibility & PS 3.3
    `<rect x="334" y="56" width="276" height="270" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.5"/>`,
    svgText(472, 84, "Measurement Quality & PS 3.3", { size: 11.5, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    `<rect x="352" y="102" width="240" height="60" rx="6" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.2"/>`,
    svgText(472, 124, "Repeatability", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.teal }),
    svgText(472, 144, "Same experimenter, apparatus & method", { size: 9.8, anchor: "middle", fill: PALETTE.slate }),
    `<rect x="352" y="176" width="240" height="60" rx="6" fill="${PALETTE.violetSoft}" stroke="${PALETTE.violet}" stroke-width="1.2"/>`,
    svgText(472, 198, "Reproducibility", { size: 11, anchor: "middle", weight: 700, fill: PALETTE.violet }),
    svgText(472, 218, "Different experimenter / apparatus / method", { size: 9.8, anchor: "middle", fill: PALETTE.slate }),
    `<rect x="352" y="250" width="240" height="58" rx="6" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.2"/>`,
    svgText(472, 272, "PS 3.3 Uncertainty Precision Rule", { size: 10.5, anchor: "middle", weight: 700, fill: PALETTE.amber }),
    svgText(472, 292, "Uncertainty → 1 s.f.; match value decimal place", { size: 9.6, anchor: "middle", fill: PALETTE.slate }),
  ].join("\n");

  return {
    visualFamily: "al-cg-units-repeatability-rp-polish",
    svgMarkup: svgWrap("SI units conversion, repeatability versus reproducibility, and uncertainty precision", "", body),
    rendererVersion: ALEVEL_CORE_GAPS_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const unitsRepeatabilityRpPlugin: DomainKindPlugin = {
  domain: "circuits",
  kind: "al-cg-units-repeatability-rp-polish",
  summary:
    "AQA 3.1.1–3.1.2 (kWh↔J, repeatability vs reproducibility, PS 3.3) and RP1 (varying μ), RP5 (ammeter+voltmeter), RP9 (charging curve & ln linearization), RP10 (varying L & B).",
  requiredFields: unitsRpFields,
  physicalConstraints: [
    "1 kW h = 3.60 × 10^6 J",
    "RP9 charging follows V_C = V_0 (1 - e^{-t/RC}) and ln(V_0 - V_C) = ln(V_0) - t/(RC)",
  ],
  probeSpecs: [
    {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp9-charging",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 25,
      powerKw: 2.4,
      durationHours: 3.5,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 45,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 140,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.8,
      rp5LengthM: 0.6,
      rp5DiameterMm: 0.32,
    },
    {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp5-ammeter-voltmeter",
      supplyVoltageV: 6.0,
      resistanceKOhm: 100,
      capacitanceUf: 470,
      chargeTimeS: 30,
      powerKw: 1.8,
      durationHours: 2.5,
      rp10CurrentA: 2.5,
      rp10LengthCm: 8.0,
      rp10FieldMt: 60,
      rp1MuRatio: 2.25,
      rp1Freq1Hz: 120,
      rp5AmmeterA: 0.32,
      rp5VoltmeterV: 1.92,
      rp5LengthM: 0.8,
      rp5DiameterMm: 0.28,
    },
    {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "rp10-length-field",
      supplyVoltageV: 12.0,
      resistanceKOhm: 68,
      capacitanceUf: 1000,
      chargeTimeS: 40,
      powerKw: 3.0,
      durationHours: 4.0,
      rp10CurrentA: 4.0,
      rp10LengthCm: 5.0,
      rp10FieldMt: 55,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 160,
      rp5AmmeterA: 0.5,
      rp5VoltmeterV: 2.2,
      rp5LengthM: 0.75,
      rp5DiameterMm: 0.36,
    },
    {
      kind: "al-cg-units-repeatability-rp-polish",
      mode: "kwh-repeatability",
      supplyVoltageV: 9.0,
      resistanceKOhm: 47,
      capacitanceUf: 680,
      chargeTimeS: 20,
      powerKw: 2.5,
      durationHours: 4.0,
      rp10CurrentA: 3.0,
      rp10LengthCm: 6.0,
      rp10FieldMt: 50,
      rp1MuRatio: 4.0,
      rp1Freq1Hz: 150,
      rp5AmmeterA: 0.4,
      rp5VoltmeterV: 1.6,
      rp5LengthM: 0.5,
      rp5DiameterMm: 0.3,
    },
  ],
  validate: validateUnitsRp,
  solve: solveUnitsRp,
  renderSvg: renderUnitsRpSvg,
};

/* ========================================================================== */
/*  Exported Registry Array (12 Disjoint AQA Core & DfE Gap Plugins)          */
/* ========================================================================== */

export const ALEVEL_CORE_GAPS_PLUGINS: readonly DomainKindPlugin[] = [
  radiationAbsorptionPlugin,
  iterativeRatePlugin,
  bindingEnergyCurvePlugin,
  nuclearEnergyLevelsPlugin,
  radialFieldPotentialPlugin,
  shmTimeDomainPlugin,
  whiteLightGratingPlugin,
  stationaryWaveSuperpositionPlugin,
  cyclotronCroMainsPlugin,
  molarDecayC14Plugin,
  curvedTangentQuadraticRecoilPlugin,
  unitsRepeatabilityRpPlugin,
];

export const ALEVEL_CORE_GAPS_PLUGINS_BY_KIND: Readonly<
  Record<AlevelCoreGapsScenarioKind, DomainKindPlugin>
> = Object.fromEntries(
  ALEVEL_CORE_GAPS_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Readonly<Record<AlevelCoreGapsScenarioKind, DomainKindPlugin>>;
