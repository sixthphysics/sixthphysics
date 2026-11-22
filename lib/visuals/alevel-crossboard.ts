import type {
  DomainKindFieldSpec,
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

export const ALEVEL_CROSSBOARD_RENDERER_VERSION =
  "sixthphysics/alevel-crossboard-svg/1.0.0";

export const ALEVEL_G_MS2 = 9.81;
export const ALEVEL_EPSILON_0 = 8.85e-12;
export const ALEVEL_ELEMENTARY_E = 1.6e-19;
export const ALEVEL_PLANCK_H = 6.63e-34;
export const ALEVEL_SPEED_C = 3.0e8;
export const ALEVEL_ME_KG = 9.11e-31;
export const ALEVEL_MP_KG = 1.673e-27;

export const ALEVEL_CROSSBOARD_SCENARIO_KINDS = [
  "al-xb-doppler-ultrasound-blood",
  "al-xb-stokes-viscosity-flow",
  "al-xb-2d-momentum-p2-over-2m",
  "al-xb-linac-bubble-chamber",
  "al-xb-spherical-capacitor",
  "al-xb-led-planck-constant",
  "al-xb-stopping-distance-springs",
  "al-xb-kepler-xray-mechanisms",
] as const;

export type AlevelCrossboardScenarioKind =
  (typeof ALEVEL_CROSSBOARD_SCENARIO_KINDS)[number];

/* -------------------------------------------------------------------------- */
/*  Shared validation, formatting & XML/SVG helpers                           */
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
  slateFill: "#cbd5e1",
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

function toSuperscript(raw: number | string): string {
  return [...String(raw)].map((c) => SUPERSCRIPT_MAP[c] ?? c).join("");
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isPosNum(v: unknown): v is number {
  return isFiniteNum(v) && v > 0;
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
  if (!Number.isFinite(v) || Math.abs(v) < 1e-45) return "0";
  const sign = v < 0 ? "−" : "";
  const abs = Math.abs(v);
  const rounded = Number(abs.toPrecision(sf));
  if (rounded >= 1e-2 && rounded < 1e4 && Number.isInteger(rounded) && rounded >= 10) {
    return `${sign}${rounded}`;
  }
  if (rounded >= 1e-2 && rounded < 1e3) {
    return `${sign}${abs.toPrecision(sf)}`;
  }
  let exp = Math.floor(Math.log10(abs));
  let mant = abs / 10 ** exp;
  if (Number(mant.toPrecision(sf)) >= 10) {
    exp += 1;
    mant /= 10;
  }
  return `${sign}${mant.toPrecision(sf)} × 10${toSuperscript(exp)}`;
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
  const size = opts.size ?? 12;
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

function zigzagSpringPath(
  x: number,
  yTop: number,
  yBot: number,
  coils: number,
  halfWidth: number,
): string {
  const lead = 12;
  const bodyTop = yTop + lead;
  const bodyBot = yBot - lead;
  const step = (bodyBot - bodyTop) / (coils * 2);
  const pts: [number, number][] = [
    [x, yTop],
    [x, bodyTop],
  ];
  for (let i = 0; i < coils * 2; i += 1) {
    const dir = i % 2 === 0 ? 1 : -1;
    const py = bodyTop + (i + 0.5) * step;
    pts.push([x + dir * halfWidth, py]);
  }
  pts.push([x, bodyBot], [x, yBot]);
  return polylinePath(pts);
}

/* ========================================================================== */
/*  1. al-xb-doppler-ultrasound-blood (OCR-A 6.5, waves)                      */
/* ========================================================================== */

const dopplerBloodFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-doppler-ultrasound-blood"] },
  { name: "transducerFreqMHz", type: "number", unit: "MHz", bounds: "1.5 <= f <= 12" },
  { name: "bloodSpeedMs", type: "number", unit: "m s^-1", bounds: "0.08 <= v <= 2.5" },
  { name: "angleDeg", type: "number", unit: "deg", bounds: "15 <= theta <= 78" },
  { name: "ultrasoundSpeedMs", type: "number", unit: "m s^-1", bounds: "1450 <= c <= 1650" },
  { name: "direction", type: "string", enumValues: ["towards", "away"] },
];

function validateDopplerBlood(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-doppler-ultrasound-blood") {
    issues.push('kind must be "al-xb-doppler-ultrasound-blood"');
  }
  if (!isPosNum(spec.transducerFreqMHz) || spec.transducerFreqMHz < 1.5 || spec.transducerFreqMHz > 12) {
    issues.push("transducerFreqMHz must lie within [1.5, 12] MHz");
  }
  if (!isPosNum(spec.bloodSpeedMs) || spec.bloodSpeedMs < 0.08 || spec.bloodSpeedMs > 2.5) {
    issues.push("bloodSpeedMs must lie within [0.08, 2.5] m s^-1");
  }
  if (!isPosNum(spec.angleDeg) || spec.angleDeg < 15 || spec.angleDeg > 78) {
    issues.push("angleDeg must lie within [15, 78] degrees");
  }
  if (!isPosNum(spec.ultrasoundSpeedMs) || spec.ultrasoundSpeedMs < 1450 || spec.ultrasoundSpeedMs > 1650) {
    issues.push("ultrasoundSpeedMs must lie within [1450, 1650] m s^-1");
  }
  if (spec.direction !== "towards" && spec.direction !== "away") {
    issues.push('direction must be "towards" or "away"');
  }
  return { valid: issues.length === 0, issues };
}

function solveDopplerBlood(spec: Record<string, unknown>): DomainSolveOutput {
  const fMHz = spec.transducerFreqMHz as number;
  const fHz = fMHz * 1e6;
  const v = spec.bloodSpeedMs as number;
  const thetaDeg = spec.angleDeg as number;
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const c = spec.ultrasoundSpeedMs as number;
  const direction = spec.direction as "towards" | "away";

  const cosTheta = Math.cos(thetaRad);
  const sinTheta = Math.sin(thetaRad);
  const fractionalShift = (2 * v * cosTheta) / c;
  const deltaFHz = fHz * fractionalShift;
  const deltaFkHz = deltaFHz / 1e3;
  const receivedFreqHz = direction === "towards" ? fHz + deltaFHz : fHz - deltaFHz;

  const quantities: VerifiedQuantityMap = {
    transducerFreqMHz: fMHz,
    transducerFreqHz: fHz,
    bloodSpeedMs: v,
    angleDeg: thetaDeg,
    cosTheta,
    ultrasoundSpeedMs: c,
    fractionalShift,
    deltaFHz,
    deltaFkHz,
    receivedFreqHz,
    singleShiftTrapHz: deltaFHz / 2,
    sinAngleTrapHz: fHz * ((2 * v * sinTheta) / c),
    doubleSpeedTrapMs: v * 2,
    sinAngleTrapSpeedMs: (c * deltaFHz) / (2 * fHz * sinTheta),
    doubleShiftAnchor:
      "ultrasound undergoes a double Doppler shift because moving red blood cells first receive and then reflect the wave",
    couplingGelAnchor:
      "acoustic coupling gel excludes air and matches acoustic impedance so ultrasound transmits into tissue rather than reflecting at the skin",
    angleEffectAnchor:
      "only the blood velocity component parallel to the ultrasound beam produces a Doppler shift so decreasing the beam angle increases the frequency shift",
    nonInvasiveAdvantageAnchor:
      "Doppler ultrasound measures arterial blood speed non-invasively in real time without ionising radiation or surgical catheterisation",
    directionSignAnchor:
      direction === "towards"
        ? "blood moving towards the transducer reflects ultrasound at a higher received frequency than the emitted frequency"
        : "blood moving away from the transducer reflects ultrasound at a lower received frequency than the emitted frequency",
    lorDopplerBloodAnchor:
      "piezoelectric ultrasound coupled through gel undergoes a double Doppler shift proportional to blood velocity component along the beam",
  };

  return {
    solverId: "sixthphysics/alevel-crossboard/doppler-ultrasound-blood/1.0.0",
    quantities,
    publicNumbers: [fMHz, v, thetaDeg, c],
  };
}

function renderDopplerBloodSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const fMHz = spec.transducerFreqMHz as number;
  const v = spec.bloodSpeedMs as number;
  const thetaDeg = spec.angleDeg as number;
  const c = spec.ultrasoundSpeedMs as number;
  const direction = spec.direction as "towards" | "away";

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const showF = !hidden.has("transducerFreqMHz") && !hidden.has("transducerFreqHz");
  const showV = !hidden.has("bloodSpeedMs");
  const showTheta = !hidden.has("angleDeg") && !hidden.has("cosTheta");
  const showC = !hidden.has("ultrasoundSpeedMs");

  const defs = [
    arrowMarkerDef("xb-dop-blue", PALETTE.blue),
    arrowMarkerDef("xb-dop-teal", PALETTE.teal),
    arrowMarkerDef("xb-dop-red", PALETTE.red),
  ].join("");

  const thetaRad = (thetaDeg * Math.PI) / 180;
  const artY = 236;
  const hitX = 250;
  const beamLen = 148;
  const probeX = hitX - beamLen * Math.cos(thetaRad);
  const probeY = artY - beamLen * Math.sin(thetaRad);
  const skinY = 128;

  const lines: string[] = [];
  // Soft tissue region
  lines.push(
    `<rect x="24" y="${skinY}" width="396" height="202" rx="8" fill="#fff7ed" stroke="#fed7aa" stroke-width="1.2"/>`,
  );
  // Skin surface line
  lines.push(
    `<line x1="24" y1="${skinY}" x2="420" y2="${skinY}" stroke="${PALETTE.amber}" stroke-width="2"/>`,
  );
  lines.push(svgText(34, skinY - 8, "Skin surface", { size: 11, fill: PALETTE.amber, weight: 600 }));

  // Coupling gel cushion around entry point
  const entryX = hitX - (artY - skinY) / Math.tan(thetaRad);
  lines.push(
    `<ellipse cx="${fc(entryX)}" cy="${skinY - 2}" rx="34" ry="9" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.2"/>`,
  );
  lines.push(
    svgText(entryX + 42, skinY - 6, "Coupling gel", { size: 10.5, fill: PALETTE.teal, weight: 600 }),
  );

  // Artery walls and lumen
  lines.push(
    `<rect x="24" y="${artY - 28}" width="396" height="56" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="2"/>`,
  );
  lines.push(
    `<line x1="24" y1="${artY}" x2="420" y2="${artY}" stroke="${PALETTE.red}" stroke-width="1" stroke-dasharray="5,4" opacity="0.65"/>`,
  );
  lines.push(svgText(34, artY - 35, "Artery wall", { size: 10.5, fill: PALETTE.red, weight: 600 }));

  // Red blood cells
  for (const cx of [92, 162, 250, 326, 378]) {
    lines.push(
      `<ellipse cx="${cx}" cy="${artY + (cx % 2 === 0 ? -5 : 7)}" rx="10" ry="6" fill="#ef4444" stroke="#991b1b" stroke-width="1.1"/>`,
    );
  }

  // Blood flow velocity vector
  const flowX1 = direction === "towards" ? 365 : 272;
  const flowX2 = direction === "towards" ? 275 : 365;
  lines.push(
    `<line x1="${flowX1}" y1="${artY + 42}" x2="${flowX2}" y2="${artY + 42}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#xb-dop-red)"/>`,
  );
  const flowLbl = showV ? `Blood flow v = ${fmtSvgNum(v)} m s⁻¹` : "Blood flow velocity v";
  if (showV) {
    publicNumbers.push(v);
    publicLabels.push(flowLbl);
  }
  lines.push(svgText(320, artY + 60, flowLbl, { size: 11.5, fill: PALETTE.red, weight: 700, anchor: "middle" }));

  // Angled transducer probe body
  const rotDeg = (thetaDeg - 90);
  lines.push(
    `<g transform="translate(${fc(probeX)},${fc(probeY)}) rotate(${fc(rotDeg)})">`,
    `  <rect x="-15" y="-42" width="30" height="44" rx="5" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
    `  <rect x="-15" y="-5" width="30" height="7" fill="${PALETTE.blue}"/>`,
    `</g>`,
  );
  lines.push(
    svgText(Math.max(30, probeX - 18), Math.max(32, probeY - 36), "Ultrasound transducer", {
      size: 11,
      fill: PALETTE.blue,
      weight: 700,
    }),
  );

  // Incident & reflected ultrasound beam arrows
  const dxOff = 4 * Math.sin(thetaRad);
  const dyOff = -4 * Math.cos(thetaRad);
  lines.push(
    `<line x1="${fc(probeX + dxOff)}" y1="${fc(probeY + dyOff)}" x2="${fc(hitX + dxOff)}" y2="${fc(artY + dyOff)}" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#xb-dop-blue)"/>`,
  );
  lines.push(
    `<line x1="${fc(hitX - dxOff)}" y1="${fc(artY - dyOff)}" x2="${fc(probeX - dxOff)}" y2="${fc(probeY - dyOff)}" stroke="${PALETTE.teal}" stroke-width="1.8" stroke-dasharray="5,3" marker-end="url(#xb-dop-teal)"/>`,
  );

  // Angle arc at vessel axis
  const arcR = 42;
  const arcX1 = hitX - arcR;
  const arcY1 = artY;
  const arcX2 = hitX - arcR * Math.cos(thetaRad);
  const arcY2 = artY - arcR * Math.sin(thetaRad);
  lines.push(
    `<path d="M ${fc(arcX1)},${fc(arcY1)} A ${arcR},${arcR} 0 0,1 ${fc(arcX2)},${fc(arcY2)}" fill="none" stroke="${PALETTE.ink}" stroke-width="1.5"/>`,
  );
  const thetaText = showTheta ? `θ = ${fmtSvgNum(thetaDeg)}°` : "θ";
  if (showTheta) {
    publicNumbers.push(thetaDeg);
    publicLabels.push(thetaText);
  }
  lines.push(
    svgText(hitX - 66, artY - 12, thetaText, {
      size: 11.5,
      weight: 700,
      fill: PALETTE.ink,
      anchor: "end",
    }),
  );

  // Right-hand info panel
  lines.push(
    `<rect x="436" y="34" width="184" height="296" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
  );
  lines.push(svgText(450, 58, "Doppler Probe Data", { size: 12.5, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="450" y1="68" x2="606" y2="68" stroke="${PALETTE.grid}" stroke-width="1"/>`);

  let py = 92;
  const addRow = (txt: string, num?: number, color: string = PALETTE.ink) => {
    lines.push(svgText(450, py, txt, { size: 11.5, fill: color, weight: 600 }));
    if (num !== undefined) publicNumbers.push(num);
    publicLabels.push(txt);
    py += 26;
  };
  if (showF) addRow(`Emitted f = ${fmtSvgNum(fMHz)} MHz`, fMHz, PALETTE.blue);
  else addRow("Emitted frequency f", undefined, PALETTE.blue);

  if (showC) addRow(`Wave speed c = ${fmtSvgNum(c)} m s⁻¹`, c, PALETTE.ink);
  else addRow("Wave speed c in blood", undefined, PALETTE.ink);

  if (showTheta) addRow(`Beam angle θ = ${fmtSvgNum(thetaDeg)}°`, thetaDeg, PALETTE.ink);
  else addRow("Beam-artery angle θ", undefined, PALETTE.ink);

  addRow(
    direction === "towards" ? "Flow: towards probe" : "Flow: away from probe",
    undefined,
    PALETTE.red,
  );

  lines.push(`<line x1="450" y1="${py + 2}" x2="606" y2="${py + 2}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(450, py + 24, "Solid: emitted wave f", { size: 10.5, fill: PALETTE.blue }));
  lines.push(svgText(450, py + 42, "Dashed: reflected f ± Δf", { size: 10.5, fill: PALETTE.teal }));
  lines.push(svgText(450, py + 64, "Non-invasive arterial flow", { size: 10.5, fill: PALETTE.muted }));

  lines.push(
    svgText(24, 24, "Doppler Ultrasound Blood-Flow Measurement", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  return {
    visualFamily: "waves",
    svgMarkup: svgWrap("Doppler ultrasound blood flow geometry diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const dopplerBloodPlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "al-xb-doppler-ultrasound-blood",
  summary: "OCR-A 6.5 Doppler ultrasound blood-flow measurement using double Doppler shift Δf/f = (2v cos θ)/c.",
  requiredFields: dopplerBloodFields,
  physicalConstraints: [
    "1.5 <= transducerFreqMHz <= 12 MHz",
    "0.08 <= bloodSpeedMs <= 2.5 m s^-1",
    "15 <= angleDeg <= 78 deg",
    "1450 <= ultrasoundSpeedMs <= 1650 m s^-1",
  ],
  probeSpecs: [
    {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 5.0,
      bloodSpeedMs: 0.45,
      angleDeg: 60,
      ultrasoundSpeedMs: 1540,
      direction: "towards",
    },
    {
      kind: "al-xb-doppler-ultrasound-blood",
      transducerFreqMHz: 4.0,
      bloodSpeedMs: 0.72,
      angleDeg: 40,
      ultrasoundSpeedMs: 1560,
      direction: "away",
    },
  ],
  validate: validateDopplerBlood,
  solve: solveDopplerBlood,
  renderSvg: renderDopplerBloodSvg,
};

/* ========================================================================== */
/*  2. al-xb-stokes-viscosity-flow (Edexcel Topic 4 / CP4, mechanics)         */
/* ========================================================================== */

const stokesFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-stokes-viscosity-flow"] },
  { name: "radiusMm", type: "number", unit: "mm", bounds: "0.5 <= r <= 6.0" },
  { name: "sphereDensityKgM3", type: "number", unit: "kg m^-3", bounds: "2000 <= rho_s <= 12000" },
  { name: "fluidDensityKgM3", type: "number", unit: "kg m^-3", bounds: "700 <= rho_f <= 1600" },
  { name: "viscosityPaS", type: "number", unit: "Pa s", bounds: "0.05 <= eta <= 3.0" },
  { name: "flowMode", type: "string", enumValues: ["laminar", "turbulent"] },
];

function validateStokes(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-stokes-viscosity-flow") {
    issues.push('kind must be "al-xb-stokes-viscosity-flow"');
  }
  if (!isPosNum(spec.radiusMm) || spec.radiusMm < 0.5 || spec.radiusMm > 6.0) {
    issues.push("radiusMm must lie within [0.5, 6.0] mm");
  }
  if (!isPosNum(spec.sphereDensityKgM3) || spec.sphereDensityKgM3 < 2000 || spec.sphereDensityKgM3 > 12000) {
    issues.push("sphereDensityKgM3 must lie within [2000, 12000] kg m^-3");
  }
  if (!isPosNum(spec.fluidDensityKgM3) || spec.fluidDensityKgM3 < 700 || spec.fluidDensityKgM3 > 1600) {
    issues.push("fluidDensityKgM3 must lie within [700, 1600] kg m^-3");
  }
  if (
    isPosNum(spec.sphereDensityKgM3) &&
    isPosNum(spec.fluidDensityKgM3) &&
    spec.sphereDensityKgM3 <= spec.fluidDensityKgM3
  ) {
    issues.push("sphereDensityKgM3 must strictly exceed fluidDensityKgM3");
  }
  if (!isPosNum(spec.viscosityPaS) || spec.viscosityPaS < 0.05 || spec.viscosityPaS > 3.0) {
    issues.push("viscosityPaS must lie within [0.05, 3.0] Pa s");
  }
  if (spec.flowMode !== "laminar" && spec.flowMode !== "turbulent") {
    issues.push('flowMode must be "laminar" or "turbulent"');
  }
  return { valid: issues.length === 0, issues };
}

function solveStokes(spec: Record<string, unknown>): DomainSolveOutput {
  const rMm = spec.radiusMm as number;
  const rM = rMm * 1e-3;
  const rhoS = spec.sphereDensityKgM3 as number;
  const rhoF = spec.fluidDensityKgM3 as number;
  const eta = spec.viscosityPaS as number;

  const volM3 = (4 / 3) * Math.PI * rM ** 3;
  const weightN = volM3 * rhoS * ALEVEL_G_MS2;
  const upthrustN = volM3 * rhoF * ALEVEL_G_MS2;
  const netDownForceN = weightN - upthrustN;
  const terminalSpeedMs = (2 * rM * rM * (rhoS - rhoF) * ALEVEL_G_MS2) / (9 * eta);
  const terminalSpeedMmS = terminalSpeedMs * 1000;
  const dragAtTerminalN = 6 * Math.PI * eta * rM * terminalSpeedMs;
  const dragAtTerminalMN = dragAtTerminalN * 1000;
  const weightMN = weightN * 1000;
  const upthrustMN = upthrustN * 1000;
  const initialAccelMs2 = ALEVEL_G_MS2 * (1 - rhoF / rhoS);

  const quantities: VerifiedQuantityMap = {
    radiusMm: rMm,
    radiusM: rM,
    volumeM3: volM3,
    weightN,
    weightMN,
    upthrustN,
    upthrustMN,
    netDownForceN,
    dragAtTerminalN,
    dragAtTerminalMN,
    terminalSpeedMs,
    terminalSpeedMmS,
    viscosityPaS: eta,
    initialAccelMs2,
    noUpthrustTrapViscosityPaS: (2 * rM * rM * rhoS * ALEVEL_G_MS2) / (9 * terminalSpeedMs),
    diameterTrapViscosityPaS: eta * 4,
    noUpthrustTrapSpeedMs: (2 * rM * rM * rhoS * ALEVEL_G_MS2) / (9 * eta),
    stokesConditionsAnchor:
      "Stokes law applies only to small smooth spheres moving slowly in laminar flow far from container walls",
    laminarVsTurbulentAnchor:
      "laminar flow consists of smooth non-crossing parallel streamlines whereas turbulent flow features chaotic eddies and mixing",
    temperatureLiquidViscosityAnchor:
      "increasing liquid temperature weakens intermolecular cohesion so liquid viscosity decreases and terminal speed increases",
    terminalForceBalanceAnchor:
      "at terminal velocity viscous drag plus upthrust equals weight so resultant force and acceleration are zero",
    cp4ProcedureAnchor:
      "place the first timing marker well below the liquid surface so the sphere reaches terminal velocity before timing begins",
    lorStokesCp4Anchor:
      "measuring terminal velocity between submerged markers balances weight against upthrust and Stokes drag to determine fluid viscosity",
  };

  return {
    solverId: "sixthphysics/alevel-crossboard/stokes-viscosity-flow/1.0.0",
    quantities,
    publicNumbers: [rMm, rhoS, rhoF, eta],
  };
}

function renderStokesSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const rMm = spec.radiusMm as number;
  const rhoS = spec.sphereDensityKgM3 as number;
  const rhoF = spec.fluidDensityKgM3 as number;
  const eta = spec.viscosityPaS as number;

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const showR = !hidden.has("radiusMm") && !hidden.has("radiusM");
  const showEta = !hidden.has("viscosityPaS");
  const showRhoS = !hidden.has("sphereDensityKgM3");
  const showRhoF = !hidden.has("fluidDensityKgM3");

  const defs = [
    arrowMarkerDef("xb-stk-red", PALETTE.red),
    arrowMarkerDef("xb-stk-blue", PALETTE.blue),
    arrowMarkerDef("xb-stk-teal", PALETTE.teal),
  ].join("");

  const lines: string[] = [];
  lines.push(
    svgText(24, 24, "Falling-Sphere Viscometer and Flow Regimes", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Left panel: Tall measuring cylinder
  lines.push(
    `<rect x="34" y="42" width="248" height="296" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
  );
  // Liquid column
  lines.push(
    `<rect x="108" y="84" width="96" height="236" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8" opacity="0.55"/>`,
  );
  // Cylinder walls
  lines.push(
    `<polyline points="108,58 108,320 204,320 204,58" fill="none" stroke="${PALETTE.ink}" stroke-width="2.2"/>`,
  );
  // Rubber timing marker bands
  for (const [my, lbl] of [
    [136, "Upper marker"],
    [282, "Lower marker"],
  ] as const) {
    lines.push(
      `<line x1="103" y1="${my}" x2="209" y2="${my}" stroke="${PALETTE.amber}" stroke-width="2.4" stroke-dasharray="6,3"/>`,
    );
    lines.push(svgText(214, my + 4, lbl, { size: 10.5, fill: PALETTE.amber, weight: 600 }));
  }

  // Falling sphere at centre
  const sx = 156;
  const sy = 208;
  lines.push(
    `<circle cx="${sx}" cy="${sy}" r="15" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="2"/>`,
  );
  // Force arrows on sphere: Weight W downwards, Upthrust U and Drag F upwards
  lines.push(
    `<line x1="${sx}" y1="${sy + 15}" x2="${sx}" y2="${sy + 68}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#xb-stk-red)"/>`,
  );
  lines.push(svgText(sx + 10, sy + 56, "W", { size: 12.5, fill: PALETTE.red, weight: 700, italic: true }));

  lines.push(
    `<line x1="${sx - 8}" y1="${sy - 15}" x2="${sx - 8}" y2="${sy - 62}" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#xb-stk-blue)"/>`,
  );
  lines.push(svgText(sx - 26, sy - 46, "F", { size: 12.5, fill: PALETTE.blue, weight: 700, italic: true }));

  lines.push(
    `<line x1="${sx + 8}" y1="${sy - 15}" x2="${sx + 8}" y2="${sy - 46}" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#xb-stk-teal)"/>`,
  );
  lines.push(svgText(sx + 16, sy - 34, "U", { size: 12.5, fill: PALETTE.teal, weight: 700, italic: true }));

  lines.push(svgText(46, 306, "W = weight", { size: 10, fill: PALETTE.red, weight: 600 }));
  lines.push(svgText(46, 320, "U = upthrust", { size: 10, fill: PALETTE.teal, weight: 600 }));
  lines.push(svgText(46, 333, "F = 6πηrv", { size: 10, fill: PALETTE.blue, weight: 600 }));
  publicLabels.push("F = 6πηrv");

  // Right-top panel: Laminar vs Turbulent flow streamlines
  lines.push(
    `<rect x="302" y="42" width="314" height="162" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
  );
  lines.push(svgText(316, 62, "Laminar Flow", { size: 11.5, weight: 700, fill: PALETTE.teal }));
  lines.push(svgText(472, 62, "Turbulent Flow", { size: 11.5, weight: 700, fill: PALETTE.red }));
  lines.push(`<line x1="458" y1="50" x2="458" y2="194" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);

  // Laminar smooth streamlines parting around sphere
  lines.push(`<circle cx="380" cy="128" r="14" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
  for (const offset of [-32, -20, 20, 32]) {
    const bulge = offset > 0 ? 12 : -12;
    lines.push(
      `<path d="M 316,${128 + offset} Q 380,${128 + offset + bulge} 444,${128 + offset}" fill="none" stroke="${PALETTE.teal}" stroke-width="1.6"/>`,
    );
  }
  lines.push(svgText(380, 188, "Smooth layers, no mixing", { size: 10, fill: PALETTE.muted, anchor: "middle" }));

  // Turbulent streamlines with wake eddies
  lines.push(`<circle cx="516" cy="128" r="14" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
  lines.push(
    `<path d="M 468,104 C 500,104 516,96 544,108 C 562,116 552,130 572,122 C 584,116 594,102 604,112" fill="none" stroke="${PALETTE.red}" stroke-width="1.6"/>`,
  );
  lines.push(
    `<path d="M 468,152 C 500,152 516,160 544,146 C 562,136 556,124 578,136 C 590,144 596,154 604,144" fill="none" stroke="${PALETTE.red}" stroke-width="1.6"/>`,
  );
  lines.push(
    `<path d="M 546,124 C 556,114 568,124 558,132 C 550,138 542,130 548,124" fill="none" stroke="${PALETTE.red}" stroke-width="1.4"/>`,
  );
  lines.push(
    `<path d="M 578,132 C 588,122 598,132 588,140 C 580,146 572,138 578,132" fill="none" stroke="${PALETTE.red}" stroke-width="1.4"/>`,
  );
  lines.push(svgText(538, 188, "Eddies and chaotic mixing", { size: 10, fill: PALETTE.muted, anchor: "middle" }));

  // Right-bottom panel: Given parameters
  lines.push(
    `<rect x="302" y="216" width="314" height="122" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
  );
  lines.push(svgText(316, 238, "Experimental Parameters", { size: 11.5, weight: 700, fill: PALETTE.ink }));

  const addSpecLine = (x: number, y: number, txt: string, num?: number) => {
    lines.push(svgText(x, y, txt, { size: 11, fill: PALETTE.ink, weight: 600 }));
    if (num !== undefined) publicNumbers.push(num);
    publicLabels.push(txt);
  };
  if (showR) addSpecLine(316, 264, `Sphere radius r = ${fmtSvgNum(rMm)} mm`, rMm);
  else addSpecLine(316, 264, "Sphere radius r");

  if (showRhoS) addSpecLine(316, 288, `Sphere density ρₛ = ${fmtSvgNum(rhoS)} kg m⁻³`, rhoS);
  else addSpecLine(316, 288, "Sphere density ρₛ");

  if (showRhoF) addSpecLine(316, 312, `Fluid density ρf = ${fmtSvgNum(rhoF)} kg m⁻³`, rhoF);
  else addSpecLine(316, 312, "Fluid density ρf");

  if (showEta) addSpecLine(490, 264, `η = ${fmtSvgNum(eta)} Pa s`, eta);
  else addSpecLine(490, 264, "Viscosity η = ?");

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("Falling sphere Stokes viscosity and laminar vs turbulent flow diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const stokesPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "al-xb-stokes-viscosity-flow",
  summary: "Edexcel Topic 4 / CP4 falling-sphere viscosity F = 6πηrv, upthrust U, terminal speed, and laminar vs turbulent flow.",
  requiredFields: stokesFields,
  physicalConstraints: [
    "0.5 <= radiusMm <= 6.0 mm",
    "sphereDensityKgM3 > fluidDensityKgM3",
    "0.05 <= viscosityPaS <= 3.0 Pa s",
  ],
  probeSpecs: [
    {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.41,
      flowMode: "laminar",
    },
    {
      kind: "al-xb-stokes-viscosity-flow",
      radiusMm: 3.0,
      sphereDensityKgM3: 7850,
      fluidDensityKgM3: 920,
      viscosityPaS: 0.85,
      flowMode: "turbulent",
    },
  ],
  validate: validateStokes,
  solve: solveStokes,
  renderSvg: renderStokesSvg,
};

/* ========================================================================== */
/*  3. al-xb-2d-momentum-p2-over-2m (Edexcel Topic 6 / OCR 3.5, mechanics)    */
/* ========================================================================== */

const momentum2dFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-2d-momentum-p2-over-2m"] },
  { name: "mass1Kg", type: "number", unit: "kg", bounds: "0.05 <= m1 <= 10" },
  { name: "mass2Kg", type: "number", unit: "kg", bounds: "0.05 <= m2 <= 10" },
  { name: "initialSpeed1Ms", type: "number", unit: "m s^-1", bounds: "1 <= u1 <= 25" },
  { name: "finalSpeed1Ms", type: "number", unit: "m s^-1", bounds: "0.2 <= v1 < u1" },
  { name: "scatterAngle1Deg", type: "number", unit: "deg", bounds: "15 <= theta1 <= 75" },
];

function validateMomentum2d(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-2d-momentum-p2-over-2m") {
    issues.push('kind must be "al-xb-2d-momentum-p2-over-2m"');
  }
  if (!isPosNum(spec.mass1Kg) || spec.mass1Kg < 0.05 || spec.mass1Kg > 10) {
    issues.push("mass1Kg must lie within [0.05, 10] kg");
  }
  if (!isPosNum(spec.mass2Kg) || spec.mass2Kg < 0.05 || spec.mass2Kg > 10) {
    issues.push("mass2Kg must lie within [0.05, 10] kg");
  }
  if (!isPosNum(spec.initialSpeed1Ms) || spec.initialSpeed1Ms < 1 || spec.initialSpeed1Ms > 25) {
    issues.push("initialSpeed1Ms must lie within [1, 25] m s^-1");
  }
  if (!isPosNum(spec.finalSpeed1Ms) || spec.finalSpeed1Ms < 0.2) {
    issues.push("finalSpeed1Ms must be >= 0.2 m s^-1");
  }
  if (!isPosNum(spec.scatterAngle1Deg) || spec.scatterAngle1Deg < 15 || spec.scatterAngle1Deg > 75) {
    issues.push("scatterAngle1Deg must lie within [15, 75] degrees");
  }
  if (issues.length === 0) {
    const m1 = spec.mass1Kg as number;
    const m2 = spec.mass2Kg as number;
    const u1 = spec.initialSpeed1Ms as number;
    const v1 = spec.finalSpeed1Ms as number;
    const th1 = ((spec.scatterAngle1Deg as number) * Math.PI) / 180;
    const p0 = m1 * u1;
    const p1x = m1 * v1 * Math.cos(th1);
    const p1y = m1 * v1 * Math.sin(th1);
    const p2x = p0 - p1x;
    if (p2x <= 0.05 * p0) {
      issues.push("recoil x-momentum must remain strictly positive");
    }
    const p2Sq = p2x * p2x + p1y * p1y;
    const ek0 = (p0 * p0) / (2 * m1);
    const ekAfter = (m1 * v1 * v1) / 2 + p2Sq / (2 * m2);
    if (ekAfter > ek0 * 1.005) {
      issues.push("post-collision total kinetic energy cannot exceed initial kinetic energy");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveMomentum2d(spec: Record<string, unknown>): DomainSolveOutput {
  const m1 = spec.mass1Kg as number;
  const m2 = spec.mass2Kg as number;
  const u1 = spec.initialSpeed1Ms as number;
  const v1 = spec.finalSpeed1Ms as number;
  const theta1Deg = spec.scatterAngle1Deg as number;
  const th1 = (theta1Deg * Math.PI) / 180;

  const p0 = m1 * u1;
  const p1 = m1 * v1;
  const p1x = p1 * Math.cos(th1);
  const p1y = p1 * Math.sin(th1);
  const p2x = p0 - p1x;
  const p2y = -p1y;
  const p2 = Math.hypot(p2x, p2y);
  const v2 = p2 / m2;
  const theta2Deg = (Math.atan2(Math.abs(p2y), p2x) * 180) / Math.PI;

  const ek0 = (p0 * p0) / (2 * m1);
  const ek1 = (p1 * p1) / (2 * m1);
  const ek2 = (p2 * p2) / (2 * m2);
  const ekAfter = ek1 + ek2;
  const ekLoss = Math.max(0, ek0 - ekAfter);
  const isElastic = Math.abs(ek0 - ekAfter) / ek0 < 0.015;

  const quantities: VerifiedQuantityMap = {
    initialMomentumKgMs: p0,
    p1AfterKgMs: p1,
    p1xKgMs: p1x,
    p1yKgMs: p1y,
    p2xKgMs: p2x,
    p2yMagKgMs: Math.abs(p2y),
    p2AfterKgMs: p2,
    finalSpeed2Ms: v2,
    recoilAngle2Deg: theta2Deg,
    angleSumDeg: theta1Deg + theta2Deg,
    kineticBeforeJ: ek0,
    kineticAfter1J: ek1,
    kineticAfter2J: ek2,
    kineticAfterTotalJ: ekAfter,
    kineticLossJ: ekLoss,
    scalarAddTrapP2KgMs: Math.max(0.05, p0 - p1),
    noTwoTrapEkJ: (p2 * p2) / m2,
    collisionClass: isElastic ? "elastic collision" : "inelastic collision",
    vectorConservationAnchor:
      "linear momentum is conserved independently along perpendicular x and y axes whenever no net external force acts",
    p2Over2mRelationAnchor:
      "for a particle of fixed mass kinetic energy equals p squared divided by 2m so doubling momentum quadruples kinetic energy",
    equalMassRightAngleAnchor:
      "an oblique elastic collision between identical spheres with one initially at rest sends them apart at ninety degrees",
    elasticVsInelasticAnchor:
      "both elastic and inelastic collisions conserve total vector momentum whereas only an elastic collision conserves total kinetic energy",
    lor2dMomentumAnchor:
      "resolve momentum vectors into orthogonal components to find recoil velocity and test elasticity using p squared over 2m",
  };

  return {
    solverId: "sixthphysics/alevel-crossboard/2d-momentum-p2-over-2m/1.0.0",
    quantities,
    publicNumbers: [m1, m2, u1, v1, theta1Deg],
  };
}

function renderMomentum2dSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const m1 = spec.mass1Kg as number;
  const m2 = spec.mass2Kg as number;
  const u1 = spec.initialSpeed1Ms as number;
  const v1 = spec.finalSpeed1Ms as number;
  const theta1Deg = spec.scatterAngle1Deg as number;
  const th1 = (theta1Deg * Math.PI) / 180;

  const p0 = m1 * u1;
  const p1x = m1 * v1 * Math.cos(th1);
  const p1y = m1 * v1 * Math.sin(th1);
  const p2x = p0 - p1x;
  const th2 = Math.atan2(p1y, p2x);

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const showM1 = !hidden.has("mass1Kg");
  const showM2 = !hidden.has("mass2Kg");
  const showU1 = !hidden.has("initialSpeed1Ms");
  const showV1 = !hidden.has("finalSpeed1Ms");
  const showTh1 = !hidden.has("scatterAngle1Deg");

  const defs = [
    arrowMarkerDef("xb-m2d-blue", PALETTE.blue),
    arrowMarkerDef("xb-m2d-teal", PALETTE.teal),
    arrowMarkerDef("xb-m2d-red", PALETTE.red),
    arrowMarkerDef("xb-m2d-ink", PALETTE.ink),
  ].join("");

  const lines: string[] = [];
  lines.push(
    svgText(24, 24, "Two-Dimensional Oblique Collision and Momentum Triangle", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Left panel: Collision geometry
  lines.push(
    `<rect x="24" y="38" width="376" height="302" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
  );
  const cx = 192;
  const cy = 192;
  // Horizontal +x axis
  lines.push(
    `<line x1="40" y1="${cy}" x2="382" y2="${cy}" stroke="${PALETTE.subtle}" stroke-width="1.3" stroke-dasharray="6,4"/>`,
  );
  lines.push(svgText(374, cy - 8, "+x", { size: 11, fill: PALETTE.muted, anchor: "end", italic: true }));

  // Incoming sphere A
  lines.push(`<circle cx="84" cy="${cy}" r="14" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(svgText(84, cy + 4, "A", { size: 11.5, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
  lines.push(
    `<line x1="98" y1="${cy}" x2="${cx - 20}" y2="${cy}" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#xb-m2d-blue)"/>`,
  );
  const u1Lbl = showU1 ? `u₁ = ${fmtSvgNum(u1)} m s⁻¹` : "u₁";
  if (showU1) {
    publicNumbers.push(u1);
    publicLabels.push(u1Lbl);
  }
  lines.push(svgText(134, cy - 12, u1Lbl, { size: 11, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
  if (showM1) {
    const m1Lbl = `m₁ = ${fmtSvgNum(m1)} kg`;
    publicNumbers.push(m1);
    publicLabels.push(m1Lbl);
    lines.push(svgText(84, cy + 30, m1Lbl, { size: 10.5, fill: PALETTE.ink, anchor: "middle" }));
  }

  // Stationary target B at origin
  lines.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="2"/>`);
  lines.push(svgText(cx, cy + 4, "B", { size: 11.5, weight: 700, fill: PALETTE.red, anchor: "middle" }));
  if (showM2) {
    const m2Lbl = `m₂ = ${fmtSvgNum(m2)} kg (at rest)`;
    publicNumbers.push(m2);
    publicLabels.push(m2Lbl);
    lines.push(svgText(cx, cy + 30, m2Lbl, { size: 10, fill: PALETTE.muted, anchor: "middle" }));
  }

  // Scattered vector A (upper)
  const len1 = 112;
  const x1End = cx + len1 * Math.cos(th1);
  const y1End = cy - len1 * Math.sin(th1);
  lines.push(
    `<line x1="${cx + 12 * Math.cos(th1)}" y1="${cy - 12 * Math.sin(th1)}" x2="${fc(x1End)}" y2="${fc(y1End)}" stroke="${PALETTE.teal}" stroke-width="2.4" marker-end="url(#xb-m2d-teal)"/>`,
  );
  const v1Lbl = showV1 ? `v₁ = ${fmtSvgNum(v1)} m s⁻¹` : "v₁";
  if (showV1) {
    publicNumbers.push(v1);
    publicLabels.push(v1Lbl);
  }
  lines.push(svgText(x1End + 6, y1End - 4, v1Lbl, { size: 11, weight: 700, fill: PALETTE.teal }));

  // Angle arc θ₁
  const rArc = 38;
  lines.push(
    `<path d="M ${cx + rArc},${cy} A ${rArc},${rArc} 0 0,0 ${fc(cx + rArc * Math.cos(th1))},${fc(cy - rArc * Math.sin(th1))}" fill="none" stroke="${PALETTE.teal}" stroke-width="1.5"/>`,
  );
  const th1Lbl = showTh1 ? `θ₁ = ${fmtSvgNum(theta1Deg)}°` : "θ₁";
  if (showTh1) {
    publicNumbers.push(theta1Deg);
    publicLabels.push(th1Lbl);
  }
  lines.push(svgText(cx + 46, cy - 16, th1Lbl, { size: 10.5, weight: 700, fill: PALETTE.teal }));

  // Recoil vector B (lower)
  const len2 = 104;
  const x2End = cx + len2 * Math.cos(th2);
  const y2End = cy + len2 * Math.sin(th2);
  lines.push(
    `<line x1="${cx + 12 * Math.cos(th2)}" y1="${cy + 12 * Math.sin(th2)}" x2="${fc(x2End)}" y2="${fc(y2End)}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#xb-m2d-red)"/>`,
  );
  lines.push(svgText(x2End + 6, y2End + 10, "v₂, p₂", { size: 11, weight: 700, fill: PALETTE.red }));

  // Angle arc θ₂ (symbolic only so never leaks recoilAngle2Deg)
  lines.push(
    `<path d="M ${cx + rArc},${cy} A ${rArc},${rArc} 0 0,1 ${fc(cx + rArc * Math.cos(th2))},${fc(cy + rArc * Math.sin(th2))}" fill="none" stroke="${PALETTE.red}" stroke-width="1.5"/>`,
  );
  lines.push(svgText(cx + 48, cy + 24, "θ₂", { size: 10.5, weight: 700, fill: PALETTE.red }));

  // Right panel: Closed vector momentum triangle
  lines.push(
    `<rect x="414" y="38" width="204" height="302" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
  );
  lines.push(svgText(516, 62, "Momentum Triangle", { size: 12, weight: 700, fill: PALETTE.ink, anchor: "middle" }));
  lines.push(svgText(516, 80, "p₀ = p₁ + p₂", { size: 11.5, weight: 600, fill: PALETTE.muted, anchor: "middle" }));

  const triX0 = 434;
  const triY0 = 198;
  const scale = 158 / p0;
  const triX1 = triX0 + p0 * scale;
  const triXm = triX0 + p1x * scale;
  const triYm = triY0 - p1y * scale;
  lines.push(
    `<line x1="${triX0}" y1="${triY0}" x2="${fc(triX1)}" y2="${triY0}" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#xb-m2d-blue)"/>`,
  );
  lines.push(
    `<line x1="${triX0}" y1="${triY0}" x2="${fc(triXm)}" y2="${fc(triYm)}" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#xb-m2d-teal)"/>`,
  );
  lines.push(
    `<line x1="${fc(triXm)}" y1="${fc(triYm)}" x2="${fc(triX1)}" y2="${triY0}" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#xb-m2d-red)"/>`,
  );
  lines.push(svgText((triX0 + triX1) / 2, triY0 + 18, "p₀", { size: 11.5, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
  lines.push(svgText((triX0 + triXm) / 2 - 12, (triY0 + triYm) / 2 - 4, "p₁", { size: 11.5, weight: 700, fill: PALETTE.teal, anchor: "end" }));
  lines.push(svgText((triXm + triX1) / 2 + 12, (triYm + triY0) / 2 - 4, "p₂", { size: 11.5, weight: 700, fill: PALETTE.red }));

  lines.push(`<line x1="430" y1="246" x2="602" y2="246" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(432, 270, "Σpₓ = m₁u₁", { size: 11, fill: PALETTE.ink, weight: 600 }));
  lines.push(svgText(432, 292, "Σpᵧ = 0", { size: 11, fill: PALETTE.ink, weight: 600 }));
  lines.push(svgText(432, 316, "Eₖ = p² / (2m)", { size: 11.5, fill: PALETTE.violet, weight: 700 }));
  publicLabels.push("Σpₓ = m₁u₁", "Σpᵧ = 0", "Eₖ = p² / (2m)");

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("Two-dimensional oblique collision and closed momentum vector triangle", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const momentum2dPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "al-xb-2d-momentum-p2-over-2m",
  summary: "Edexcel Topic 6 / OCR 3.5 two-dimensional momentum conservation (p_x, p_y), E_k = p^2/(2m), and elastic/inelastic checks.",
  requiredFields: momentum2dFields,
  physicalConstraints: [
    "mass1Kg, mass2Kg in [0.05, 10] kg",
    "recoil x-momentum strictly positive",
    "post-collision kinetic energy <= initial kinetic energy",
  ],
  probeSpecs: [
    {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.2,
      mass2Kg: 0.2,
      initialSpeed1Ms: 5.0,
      finalSpeed1Ms: 4.0,
      scatterAngle1Deg: 36.87,
    },
    {
      kind: "al-xb-2d-momentum-p2-over-2m",
      mass1Kg: 0.4,
      mass2Kg: 0.6,
      initialSpeed1Ms: 6.0,
      finalSpeed1Ms: 3.0,
      scatterAngle1Deg: 30,
    },
  ],
  validate: validateMomentum2d,
  solve: solveMomentum2d,
  renderSvg: renderMomentum2dSvg,
};

/* ========================================================================== */
/*  4. al-xb-linac-bubble-chamber (Edexcel Topic 8, em-induction)             */
/* ========================================================================== */

const linacBubbleFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-linac-bubble-chamber"] },
  { name: "viewMode", type: "string", enumValues: ["linac", "bubble-chamber"] },
  { name: "particleType", type: "string", enumValues: ["proton", "electron"] },
];

const linacBubbleOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "rfFreqMHz", type: "number", unit: "MHz", bounds: "5 <= f <= 200 (linac mode)" },
  { name: "gapVoltageKV", type: "number", unit: "kV", bounds: "5 <= V <= 200 (linac mode)" },
  { name: "tubeNumberN", type: "number", bounds: "1 <= n <= 20 integer (linac mode)" },
  { name: "magneticFieldT", type: "number", unit: "T", bounds: "0.02 <= B <= 4.0 (bubble-chamber mode)" },
  { name: "trackRadiusCm", type: "number", unit: "cm", bounds: "1.0 <= r <= 80.0 (bubble-chamber mode)" },
];

function validateLinacBubble(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-linac-bubble-chamber") {
    issues.push('kind must be "al-xb-linac-bubble-chamber"');
  }
  if (spec.viewMode !== "linac" && spec.viewMode !== "bubble-chamber") {
    issues.push('viewMode must be "linac" or "bubble-chamber"');
  }
  if (spec.particleType !== "proton" && spec.particleType !== "electron") {
    issues.push('particleType must be "proton" or "electron"');
  }
  if (spec.viewMode === "linac") {
    if (!isPosNum(spec.rfFreqMHz) || spec.rfFreqMHz < 5 || spec.rfFreqMHz > 200) {
      issues.push("rfFreqMHz must lie within [5, 200] MHz in linac mode");
    }
    if (!isPosNum(spec.gapVoltageKV) || spec.gapVoltageKV < 5 || spec.gapVoltageKV > 200) {
      issues.push("gapVoltageKV must lie within [5, 200] kV in linac mode");
    }
    if (!isPosNum(spec.tubeNumberN) || !Number.isInteger(spec.tubeNumberN) || spec.tubeNumberN < 1 || spec.tubeNumberN > 20) {
      issues.push("tubeNumberN must be an integer in [1, 20] in linac mode");
    }
    if (issues.length === 0) {
      const m = spec.particleType === "proton" ? ALEVEL_MP_KG : ALEVEL_ME_KG;
      const vn = Math.sqrt(
        (2 * (spec.tubeNumberN as number) * ALEVEL_ELEMENTARY_E * (spec.gapVoltageKV as number) * 1e3) / m,
      );
      if (vn >= 0.25 * ALEVEL_SPEED_C) {
        issues.push("linac non-relativistic speed must stay below 0.25c");
      }
    }
  } else if (spec.viewMode === "bubble-chamber") {
    if (!isPosNum(spec.magneticFieldT) || spec.magneticFieldT < 0.02 || spec.magneticFieldT > 4.0) {
      issues.push("magneticFieldT must lie within [0.02, 4.0] T in bubble-chamber mode");
    }
    if (!isPosNum(spec.trackRadiusCm) || spec.trackRadiusCm < 1.0 || spec.trackRadiusCm > 80.0) {
      issues.push("trackRadiusCm must lie within [1.0, 80.0] cm in bubble-chamber mode");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveLinacBubble(spec: Record<string, unknown>): DomainSolveOutput {
  const viewMode = spec.viewMode as "linac" | "bubble-chamber";
  const particleType = spec.particleType as "proton" | "electron";
  const m = particleType === "proton" ? ALEVEL_MP_KG : ALEVEL_ME_KG;
  const q = ALEVEL_ELEMENTARY_E;

  const quantities: VerifiedQuantityMap = {
    linacDriftTubeAnchor:
      "drift tubes increase in length proportional to the square root of tube number so faster particles still spend exactly half an alternating period inside each shielded tube",
    linacZeroFieldAnchor:
      "inside each hollow conducting drift tube the electric field is zero so particles move at constant speed and accelerate only across the gaps",
    bubbleChamberSpiralAnchor:
      "charged particles spiral inward with decreasing radius because they lose kinetic energy and momentum by ionising liquid hydrogen molecules",
    pairCreationTrackAnchor:
      "an uncharged gamma photon leaves no track before creating an electron and positron of opposite charge that curve in opposite directions with identical initial radii",
    flhrDeflectionAnchor:
      "with magnetic field into the page a rightward positron curves upwards while a rightward electron curves downwards by Fleming left-hand rule",
    lorLinacBubbleAnchor:
      "alternating radio-frequency fields accelerate particles across drift-tube gaps while curved magnetic tracks reveal charge sign and momentum via r = p over Bq",
  };

  const publicNumbers: number[] = [];

  if (viewMode === "linac") {
    const fMHz = spec.rfFreqMHz as number;
    const fHz = fMHz * 1e6;
    const vKV = spec.gapVoltageKV as number;
    const vVolts = vKV * 1e3;
    const n = spec.tubeNumberN as number;

    const ekKeV = n * vKV;
    const ekJ = n * q * vVolts;
    const speedMs = Math.sqrt((2 * ekJ) / m);
    const halfPeriodS = 1 / (2 * fHz);
    const halfPeriodNs = halfPeriodS * 1e9;
    const tubeLengthM = speedMs * halfPeriodS;
    const tubeLengthCm = tubeLengthM * 100;
    const tube1LengthCm = (Math.sqrt((2 * q * vVolts) / m) * halfPeriodS) * 100;
    const nextTubeLengthCm = tube1LengthCm * Math.sqrt(n + 1);

    Object.assign(quantities, {
      rfFreqMHz: fMHz,
      gapVoltageKV: vKV,
      tubeNumberN: n,
      kineticEnergyKeV: ekKeV,
      kineticEnergyJ: ekJ,
      particleSpeedMs: speedMs,
      halfPeriodNs,
      tubeLengthM,
      tubeLengthCm,
      tube1LengthCm,
      nextTubeLengthCm,
      lengthRatioToFirst: Math.sqrt(n),
      fullPeriodTrapCm: tubeLengthCm * 2,
      linearNTrapCm: tube1LengthCm * n,
    });
    publicNumbers.push(fMHz, vKV, n);
  } else {
    const bT = spec.magneticFieldT as number;
    const rCm = spec.trackRadiusCm as number;
    const rM = rCm * 1e-2;
    const pKgMs = bT * q * rM;
    const pMeVPerC = (pKgMs * ALEVEL_SPEED_C) / (ALEVEL_ELEMENTARY_E * 1e6);
    const nonRelSpeedMs = pKgMs / m;
    const relGamma = Math.hypot(1, pKgMs / (m * ALEVEL_SPEED_C));
    const speedMs = pKgMs / (relGamma * m);

    Object.assign(quantities, {
      magneticFieldT: bT,
      trackRadiusCm: rCm,
      trackRadiusM: rM,
      momentumKgMs: pKgMs,
      momentumMeVPerC: pMeVPerC,
      particleSpeedMs: speedMs,
      nonRelSpeedMs,
      doubledBRadiusCm: rCm / 2,
      pairThresholdMeV: 1.022,
      cmNotMTrapMomentumKgMs: pKgMs * 100,
    });
    publicNumbers.push(bT, rCm);
  }

  return {
    solverId: "sixthphysics/alevel-crossboard/linac-bubble-chamber/1.0.0",
    quantities,
    publicNumbers,
  };
}

function renderLinacBubbleSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const viewMode = spec.viewMode as "linac" | "bubble-chamber";
  const particleType = spec.particleType as "proton" | "electron";

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const defs = [
    arrowMarkerDef("xb-lin-blue", PALETTE.blue),
    arrowMarkerDef("xb-lin-red", PALETTE.red),
    arrowMarkerDef("xb-lin-teal", PALETTE.teal),
    arrowMarkerDef("xb-lin-violet", PALETTE.violet),
  ].join("");

  const lines: string[] = [];

  if (viewMode === "linac") {
    const fMHz = spec.rfFreqMHz as number;
    const vKV = spec.gapVoltageKV as number;
    const n = spec.tubeNumberN as number;

    const showF = !hidden.has("rfFreqMHz");
    const showV = !hidden.has("gapVoltageKV");
    const showN = !hidden.has("tubeNumberN");

    lines.push(
      svgText(24, 24, "Alternating Radio-Frequency Linear Accelerator (Linac)", {
        size: 13.5,
        weight: 700,
        fill: PALETTE.ink,
      }),
    );

    // Vacuum enclosure
    lines.push(
      `<rect x="24" y="46" width="592" height="196" rx="12" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.4"/>`,
    );

    // Ion source
    lines.push(
      `<rect x="38" y="114" width="54" height="52" rx="6" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
    );
    lines.push(
      svgText(65, 138, particleType === "proton" ? "Proton" : "e⁻", {
        size: 10.5,
        weight: 700,
        fill: PALETTE.amber,
        anchor: "middle",
      }),
    );
    lines.push(svgText(65, 154, "source", { size: 10, fill: PALETTE.amber, anchor: "middle" }));

    // 4 drift tubes of increasing length L₁ < L₂ < L₃ < L₄ (∝ √n)
    const tubeSpecs = [
      { x: 112, w: 62, label: "Tube 1 (L₁)", topRail: true },
      { x: 196, w: 88, label: "Tube 2 (L₂)", topRail: false },
      { x: 306, w: 108, label: "Tube 3 (L₃)", topRail: true },
      { x: 436, w: 126, label: "Tube 4 (L₄)", topRail: false },
    ];

    // Beam axis
    lines.push(
      `<line x1="92" y1="140" x2="594" y2="140" stroke="${PALETTE.red}" stroke-width="1.8" stroke-dasharray="5,4" marker-end="url(#xb-lin-red)"/>`,
    );

    // Top and bottom alternating RF rails
    lines.push(`<line x1="143" y1="74" x2="360" y2="74" stroke="${PALETTE.blue}" stroke-width="1.8"/>`);
    lines.push(`<line x1="240" y1="210" x2="499" y2="210" stroke="${PALETTE.teal}" stroke-width="1.8"/>`);
    lines.push(`<line x1="240" y1="210" x2="240" y2="278" stroke="${PALETTE.teal}" stroke-width="1.8"/>`);
    lines.push(`<line x1="143" y1="74" x2="143" y2="62" stroke="${PALETTE.blue}" stroke-width="1.8"/>`);
    lines.push(`<polyline points="143,62 590,62 590,278 360,278" fill="none" stroke="${PALETTE.blue}" stroke-width="1.6" opacity="0.7"/>`);

    for (const tb of tubeSpecs) {
      lines.push(
        `<rect x="${tb.x}" y="118" width="${tb.w}" height="44" rx="4" fill="#ffffff" stroke="${tb.topRail ? PALETTE.blue : PALETTE.teal}" stroke-width="2.2"/>`,
      );
      lines.push(
        svgText(tb.x + tb.w / 2, 136, tb.label, {
          size: 10.5,
          weight: 700,
          fill: PALETTE.ink,
          anchor: "middle",
        }),
      );
      publicLabels.push(tb.label);
      lines.push(
        svgText(tb.x + tb.w / 2, 152, "E = 0 inside", {
          size: 9.5,
          fill: PALETTE.muted,
          anchor: "middle",
        }),
      );
      if (tb.topRail) {
        lines.push(
          `<line x1="${tb.x + tb.w / 2}" y1="118" x2="${tb.x + tb.w / 2}" y2="74" stroke="${PALETTE.blue}" stroke-width="1.8"/>`,
        );
      } else {
        lines.push(
          `<line x1="${tb.x + tb.w / 2}" y1="162" x2="${tb.x + tb.w / 2}" y2="210" stroke="${PALETTE.teal}" stroke-width="1.8"/>`,
        );
      }
    }

    // Accelerating gap callouts
    for (const gx of [185, 295, 425]) {
      lines.push(svgText(gx, 108, "E-field", { size: 9, fill: PALETTE.red, anchor: "middle", weight: 600 }));
    }

    // RF AC supply symbol box at bottom
    lines.push(
      `<rect x="240" y="256" width="120" height="44" rx="8" fill="${PALETTE.violetSoft}" stroke="${PALETTE.violet}" stroke-width="1.8"/>`,
    );
    lines.push(svgText(300, 275, "~ RF AC Supply", { size: 11, weight: 700, fill: PALETTE.violet, anchor: "middle" }));
    lines.push(svgText(300, 292, "t = T / 2 per tube", { size: 10, fill: PALETTE.violet, anchor: "middle" }));
    publicLabels.push("t = T / 2 per tube", "Constant RF polarity flip every T/2");

    // Bottom left & right data summary chips
    lines.push(
      `<rect x="24" y="256" width="196" height="82" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    );
    const fTxt = showF ? `RF frequency f = ${fmtSvgNum(fMHz)} MHz` : "RF frequency f";
    const vTxt = showV ? `Peak gap p.d. V = ${fmtSvgNum(vKV)} kV` : "Peak gap p.d. V";
    const nTxt = showN ? `Target tube n = ${n}` : "Drift tube n";
    if (showF) {
      publicNumbers.push(fMHz);
      publicLabels.push(fTxt);
    }
    if (showV) {
      publicNumbers.push(vKV);
      publicLabels.push(vTxt);
    }
    if (showN) {
      publicNumbers.push(n);
      publicLabels.push(nTxt);
    }
    lines.push(svgText(36, 278, fTxt, { size: 10.5, weight: 600, fill: PALETTE.ink }));
    lines.push(svgText(36, 300, vTxt, { size: 10.5, weight: 600, fill: PALETTE.ink }));
    lines.push(svgText(36, 322, nTxt, { size: 10.5, weight: 600, fill: PALETTE.blue }));

    lines.push(
      `<rect x="382" y="256" width="234" height="82" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    );
    lines.push(svgText(394, 278, "Tube lengths increase as Lₙ ∝ √n", { size: 10.5, weight: 700, fill: PALETTE.ink }));
    lines.push(svgText(394, 300, "Constant RF polarity flip every T/2", { size: 10.2, fill: PALETTE.muted }));
    lines.push(svgText(394, 322, "Acceleration occurs only in gaps", { size: 10.2, fill: PALETTE.muted }));

    return {
      visualFamily: "em-induction",
      svgMarkup: svgWrap("Radio-frequency linear accelerator drift tube diagram", defs, lines.join("\n")),
      rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Bubble-chamber / cloud-chamber curved tracks view
  const bT = spec.magneticFieldT as number;
  const rCm = spec.trackRadiusCm as number;
  const showB = !hidden.has("magneticFieldT");
  const showR = !hidden.has("trackRadiusCm") && !hidden.has("trackRadiusM");

  lines.push(
    svgText(24, 24, "Bubble-Chamber Pair Creation and Curved Magnetic Tracks", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Chamber window
  lines.push(
    `<rect x="24" y="40" width="388" height="298" rx="10" fill="#f8fafc" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
  );

  // Uniform B-field into page crosses
  for (const bx of [62, 134, 206, 278, 350]) {
    for (const by of [76, 146, 216, 286]) {
      lines.push(
        `<circle cx="${bx}" cy="${by}" r="8" fill="none" stroke="${PALETTE.subtle}" stroke-width="1.1"/>`,
        `<line x1="${bx - 4}" y1="${by - 4}" x2="${bx + 4}" y2="${by + 4}" stroke="${PALETTE.subtle}" stroke-width="1.2"/>`,
        `<line x1="${bx + 4}" y1="${by - 4}" x2="${bx - 4}" y2="${by + 4}" stroke="${PALETTE.subtle}" stroke-width="1.2"/>`,
      );
    }
  }
  lines.push(svgText(398, 62, "B into page (⊗)", { size: 11, weight: 700, fill: PALETTE.muted, anchor: "end" }));

  // Incoming neutral gamma photon (dashed — leaves no track!)
  const vx = 166;
  const vy = 190;
  lines.push(
    `<line x1="36" y1="${vy}" x2="${vx}" y2="${vy}" stroke="${PALETTE.amber}" stroke-width="2" stroke-dasharray="6,4" marker-end="url(#xb-lin-teal)"/>`,
  );
  lines.push(svgText(98, vy - 10, "γ photon (no track)", { size: 10.5, weight: 700, fill: PALETTE.amber, anchor: "middle" }));
  lines.push(`<circle cx="${vx}" cy="${vy}" r="4.5" fill="${PALETTE.ink}"/>`);

  // Positron e⁺ inward spiral curving UPWARDS (FLHR: B into page, +q right -> force UP)
  const posPts: [number, number][] = [];
  for (let i = 0; i <= 95; i += 1) {
    const t = (i / 95) * 3.1 * Math.PI;
    const rad = 52 * Math.exp(-0.18 * t);
    const px = vx + rad * Math.sin(t);
    const py = vy - 52 + rad * Math.cos(t);
    posPts.push([px, py]);
  }
  lines.push(`<path d="${polylinePath(posPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
  lines.push(svgText(240, 96, "e⁺ (curves up)", { size: 11, weight: 700, fill: PALETTE.red }));

  // Electron e⁻ inward spiral curving DOWNWARDS (FLHR: B into page, -q right -> force DOWN)
  const elecPts: [number, number][] = [];
  for (let i = 0; i <= 95; i += 1) {
    const t = (i / 95) * 3.1 * Math.PI;
    const rad = 52 * Math.exp(-0.18 * t);
    const px = vx + rad * Math.sin(t);
    const py = vy + 52 - rad * Math.cos(t);
    elecPts.push([px, py]);
  }
  lines.push(`<path d="${polylinePath(elecPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
  lines.push(svgText(240, 294, "e⁻ (curves down)", { size: 11, weight: 700, fill: PALETTE.blue }));

  // Radius indicator on upper loop
  lines.push(`<line x1="${vx}" y1="${vy - 52}" x2="${vx + 52}" y2="${vy - 52}" stroke="${PALETTE.ink}" stroke-width="1.4" stroke-dasharray="3,2"/>`);
  lines.push(svgText(vx + 26, vy - 58, "r", { size: 11.5, weight: 700, fill: PALETTE.ink, anchor: "middle", italic: true }));

  // Right data panel
  lines.push(
    `<rect x="426" y="40" width="192" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(440, 64, "Track Measurements", { size: 12, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="440" y1="74" x2="604" y2="74" stroke="${PALETTE.grid}" stroke-width="1"/>`);

  const bTxt = showB ? `Magnetic field B = ${fmtSvgNum(bT)} T` : "Magnetic field B";
  const rTxt = showR ? `Initial radius r = ${fmtSvgNum(rCm)} cm` : "Initial track radius r";
  if (showB) {
    publicNumbers.push(bT);
    publicLabels.push(bTxt);
  }
  if (showR) {
    publicNumbers.push(rCm);
    publicLabels.push(rTxt);
  }
  lines.push(svgText(440, 100, bTxt, { size: 11, weight: 600, fill: PALETTE.ink }));
  lines.push(svgText(440, 126, rTxt, { size: 11, weight: 600, fill: PALETTE.blue }));
  lines.push(svgText(440, 152, `Particle: ${particleType}`, { size: 11, weight: 600, fill: PALETTE.teal }));
  lines.push(`<line x1="440" y1="170" x2="604" y2="170" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(440, 196, "Magnetic track law:", { size: 10.5, weight: 700, fill: PALETTE.ink }));
  lines.push(svgText(440, 218, "r = p / (BQ)", { size: 12, weight: 700, fill: PALETTE.violet }));
  lines.push(svgText(440, 248, "Inward spiral shows", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(440, 265, "energy loss by ionisation", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(440, 294, "Opposite curvature confirms", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(440, 311, "opposite electric charges", { size: 10.5, fill: PALETTE.muted }));

  return {
    visualFamily: "em-induction",
    svgMarkup: svgWrap("Bubble chamber magnetic field curved particle tracks diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const linacBubblePlugin: DomainKindPlugin = {
  domain: "em-induction",
  kind: "al-xb-linac-bubble-chamber",
  summary: "Edexcel Topic 8 linear accelerator alternating RF drift-tube lengths and bubble-chamber curved tracks (r = p/BQ).",
  requiredFields: linacBubbleFields,
  optionalFields: linacBubbleOptionalFields,
  physicalConstraints: [
    "linac mode: non-relativistic speed < 0.25c, tube length L_n = (1/(2f)) sqrt(2nqV/m)",
    "bubble-chamber mode: 0.02 <= B <= 4.0 T, 1.0 <= r <= 80.0 cm, p = Bqr",
  ],
  probeSpecs: [
    {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 40,
      gapVoltageKV: 50,
      tubeNumberN: 4,
    },
    {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "linac",
      particleType: "proton",
      rfFreqMHz: 25,
      gapVoltageKV: 80,
      tubeNumberN: 9,
    },
    {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "electron",
      magneticFieldT: 0.12,
      trackRadiusCm: 8.5,
    },
    {
      kind: "al-xb-linac-bubble-chamber",
      viewMode: "bubble-chamber",
      particleType: "proton",
      magneticFieldT: 0.8,
      trackRadiusCm: 15.0,
    },
  ],
  validate: validateLinacBubble,
  solve: solveLinacBubble,
  renderSvg: renderLinacBubbleSvg,
};

/* ========================================================================== */
/*  5. al-xb-spherical-capacitor (OCR-A 6.1, fields)                          */
/* ========================================================================== */

const sphericalCapFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-spherical-capacitor"] },
  { name: "radius1Cm", type: "number", unit: "cm", bounds: "2 <= R1 <= 40" },
  { name: "potential1KV", type: "number", unit: "kV", bounds: "1 <= V1 <= 80" },
];

const sphericalCapOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "radius2Cm", type: "number", unit: "cm", bounds: "2 <= R2 <= 40" },
  { name: "showSharing", type: "boolean", notes: "Show charge sharing with second sphere R2" },
];

function validateSphericalCap(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-spherical-capacitor") {
    issues.push('kind must be "al-xb-spherical-capacitor"');
  }
  if (!isPosNum(spec.radius1Cm) || spec.radius1Cm < 2 || spec.radius1Cm > 40) {
    issues.push("radius1Cm must lie within [2, 40] cm");
  }
  if (!isPosNum(spec.potential1KV) || spec.potential1KV < 1 || spec.potential1KV > 80) {
    issues.push("potential1KV must lie within [1, 80] kV");
  }
  if (spec.radius2Cm !== undefined) {
    if (!isPosNum(spec.radius2Cm) || spec.radius2Cm < 2 || spec.radius2Cm > 40) {
      issues.push("radius2Cm must lie within [2, 40] cm");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveSphericalCap(spec: Record<string, unknown>): DomainSolveOutput {
  const r1Cm = spec.radius1Cm as number;
  const r1M = r1Cm * 1e-2;
  const v1KV = spec.potential1KV as number;
  const v1V = v1KV * 1e3;
  const r2Cm = isPosNum(spec.radius2Cm) ? spec.radius2Cm : r1Cm;
  const r2M = r2Cm * 1e-2;

  const c1F = 4 * Math.PI * ALEVEL_EPSILON_0 * r1M;
  const c1PF = c1F * 1e12;
  const q1C = c1F * v1V;
  const q1NC = q1C * 1e9;
  const e1J = 0.5 * c1F * v1V * v1V;
  const e1mJ = e1J * 1e3;
  const surfaceFieldKVPerM = v1KV / r1M;

  const c2F = 4 * Math.PI * ALEVEL_EPSILON_0 * r2M;
  const c2PF = c2F * 1e12;
  const vFinalKV = v1KV * (r1M / (r1M + r2M));
  const q1FinalNC = q1NC * (r1M / (r1M + r2M));
  const q2FinalNC = q1NC * (r2M / (r1M + r2M));
  const eFinalJ = 0.5 * (c1F + c2F) * (vFinalKV * 1e3) ** 2;
  const eFinalmJ = eFinalJ * 1e3;
  const eLostmJ = e1mJ - eFinalmJ;

  const quantities: VerifiedQuantityMap = {
    radius1Cm: r1Cm,
    radius1M: r1M,
    potential1KV: v1KV,
    capacitance1F: c1F,
    capacitance1PF: c1PF,
    charge1C: q1C,
    charge1NC: q1NC,
    energy1J: e1J,
    energy1mJ: e1mJ,
    surfaceFieldKVPerM,
    radius2Cm: r2Cm,
    capacitance2PF: c2PF,
    sharedPotentialKV: vFinalKV,
    sharedCharge1NC: q1FinalNC,
    sharedCharge2NC: q2FinalNC,
    finalTotalEnergyMJ: eFinalmJ,
    energyDissipatedMJ: eLostmJ,
    noHalfTrapEnergyMJ: e1mJ * 2,
    cmTrapCapPF: c1PF * 100,
    sphericalCapDerivationAnchor:
      "combining C = Q over V with radial surface potential V = Q over 4 pi epsilon zero R gives isolated sphere capacitance C = 4 pi epsilon zero R",
    chargeSharingEquilibriumAnchor:
      "when connected by a conducting wire charge flows until both conducting spheres reach the same electric potential with total charge conserved",
    energyLossOnSharingAnchor:
      "total stored electrostatic energy decreases during charge sharing because energy is dissipated as thermal heating in the connecting wire and electromagnetic radiation",
    zeroFieldInsideAnchor:
      "excess charge resides entirely on the outer conducting surface so the electric field inside is zero and the entire sphere is an equipotential",
    lorSphericalCapAnchor:
      "isolated sphere capacitance equals 4 pi epsilon zero R and connecting spheres conserves charge while equalising potential and dissipating electrostatic energy",
  };

  const publicNumbers = [r1Cm, v1KV];
  if (spec.radius2Cm !== undefined) publicNumbers.push(r2Cm);

  return {
    solverId: "sixthphysics/alevel-crossboard/spherical-capacitor/1.0.0",
    quantities,
    publicNumbers,
  };
}

function renderSphericalCapSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const r1Cm = spec.radius1Cm as number;
  const v1KV = spec.potential1KV as number;
  const showSharing = spec.showSharing === true || spec.radius2Cm !== undefined;
  const r2Cm = isPosNum(spec.radius2Cm) ? spec.radius2Cm : r1Cm;

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const showR1 = !hidden.has("radius1Cm") && !hidden.has("radius1M");
  const showV1 = !hidden.has("potential1KV");
  const showR2 = !hidden.has("radius2Cm");

  const defs = arrowMarkerDef("xb-sph-blue", PALETTE.blue);
  const lines: string[] = [];

  lines.push(
    svgText(
      24,
      24,
      showSharing
        ? "Conducting Spheres Capacitance and Charge Sharing"
        : "Isolated Conducting Sphere Capacitor",
      { size: 13.5, weight: 700, fill: PALETTE.ink },
    ),
  );

  lines.push(
    `<rect x="24" y="40" width="398" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );

  if (!showSharing) {
    const cx = 222;
    const cy = 166;
    const rad = 58;
    // Radial field lines
    for (let i = 0; i < 12; i += 1) {
      const ang = (i * 2 * Math.PI) / 12;
      if (Math.abs(ang - Math.PI / 2) < 0.28) continue;
      lines.push(
        `<line x1="${fc(cx + (rad + 4) * Math.cos(ang))}" y1="${fc(cy + (rad + 4) * Math.sin(ang))}" x2="${fc(cx + (rad + 42) * Math.cos(ang))}" y2="${fc(cy + (rad + 42) * Math.sin(ang))}" stroke="${PALETTE.blue}" stroke-width="1.6" marker-end="url(#xb-sph-blue)"/>`,
      );
    }
    // Insulating stand
    lines.push(`<rect x="${cx - 10}" y="${cy + rad}" width="20" height="72" fill="#e2e8f0" stroke="${PALETTE.muted}" stroke-width="1.4"/>`);
    lines.push(`<rect x="${cx - 46}" y="${cy + rad + 72}" width="92" height="12" rx="4" fill="${PALETTE.muted}"/>`);
    lines.push(svgText(cx, cy + rad + 98, "Insulating stand", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Conducting sphere
    lines.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.4"/>`);
    // Surface + charges
    for (let i = 0; i < 8; i += 1) {
      const ang = (i * 2 * Math.PI) / 8 + 0.2;
      lines.push(
        svgText(cx + (rad - 10) * Math.cos(ang), cy + (rad - 10) * Math.sin(ang) + 4, "+", {
          size: 11,
          weight: 700,
          fill: PALETTE.red,
          anchor: "middle",
        }),
      );
    }
    // Radius line
    lines.push(`<line x1="${cx}" y1="${cy}" x2="${cx + rad}" y2="${cy}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
    lines.push(`<circle cx="${cx}" cy="${cy}" r="3" fill="${PALETTE.ink}"/>`);
    const rLbl = showR1 ? `R = ${fmtSvgNum(r1Cm)} cm` : "R";
    if (showR1) {
      publicNumbers.push(r1Cm);
      publicLabels.push(rLbl);
    }
    lines.push(svgText(cx + rad * 0.5, cy - 8, rLbl, { size: 11, weight: 700, fill: PALETTE.ink, anchor: "middle" }));
    lines.push(svgText(cx, cy + 22, "E = 0 inside", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));
  } else {
    // Two spheres connected by a thin wire with switch S
    const x1 = 128;
    const x2 = 324;
    const cy = 176;
    const rad1 = 48;
    const rad2 = Math.max(28, Math.min(52, Math.round(48 * (r2Cm / r1Cm))));

    // Stands
    lines.push(`<rect x="${x1 - 8}" y="${cy + rad1}" width="16" height="${286 - (cy + rad1)}" fill="#e2e8f0" stroke="${PALETTE.muted}" stroke-width="1.3"/>`);
    lines.push(`<rect x="${x1 - 34}" y="286" width="68" height="10" rx="3" fill="${PALETTE.muted}"/>`);
    lines.push(`<rect x="${x2 - 8}" y="${cy + rad2}" width="16" height="${286 - (cy + rad2)}" fill="#e2e8f0" stroke="${PALETTE.muted}" stroke-width="1.3"/>`);
    lines.push(`<rect x="${x2 - 34}" y="286" width="68" height="10" rx="3" fill="${PALETTE.muted}"/>`);

    // Conducting wire + switch above
    lines.push(
      `<polyline points="${x1},${cy - rad1} ${x1},92 204,92" fill="none" stroke="${PALETTE.ink}" stroke-width="2"/>`,
      `<line x1="204" y1="92" x2="246" y2="76" stroke="${PALETTE.red}" stroke-width="2.2"/>`,
      `<circle cx="204" cy="92" r="3.5" fill="${PALETTE.ink}"/>`,
      `<circle cx="248" cy="92" r="3.5" fill="${PALETTE.ink}"/>`,
      `<polyline points="248,92 ${x2},92 ${x2},${cy - rad2}" fill="none" stroke="${PALETTE.ink}" stroke-width="2"/>`,
    );
    lines.push(svgText(226, 70, "Switch S (thin wire)", { size: 10.5, weight: 700, fill: PALETTE.red, anchor: "middle" }));

    // Sphere 1
    lines.push(`<circle cx="${x1}" cy="${cy}" r="${rad1}" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
    lines.push(`<line x1="${x1}" y1="${cy}" x2="${x1 + rad1}" y2="${cy}" stroke="${PALETTE.ink}" stroke-width="1.5"/>`);
    lines.push(svgText(x1, cy - 16, "Sphere 1", { size: 11, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
    const r1Txt = showR1 ? `R₁ = ${fmtSvgNum(r1Cm)} cm` : "R₁";
    if (showR1) {
      publicNumbers.push(r1Cm);
      publicLabels.push(r1Txt);
    }
    lines.push(svgText(x1, cy + 20, r1Txt, { size: 10.5, weight: 600, fill: PALETTE.ink, anchor: "middle" }));

    // Sphere 2
    lines.push(`<circle cx="${x2}" cy="${cy}" r="${rad2}" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2.2"/>`);
    lines.push(`<line x1="${x2}" y1="${cy}" x2="${x2 + rad2}" y2="${cy}" stroke="${PALETTE.ink}" stroke-width="1.5"/>`);
    lines.push(svgText(x2, cy - 12, "Sphere 2", { size: 10.5, weight: 700, fill: PALETTE.teal, anchor: "middle" }));
    const r2Txt = showR2 ? `R₂ = ${fmtSvgNum(r2Cm)} cm` : "R₂";
    if (showR2) {
      publicNumbers.push(r2Cm);
      publicLabels.push(r2Txt);
    }
    lines.push(svgText(x2, cy + 16, r2Txt, { size: 10, weight: 600, fill: PALETTE.ink, anchor: "middle" }));
    lines.push(svgText(x2, 316, "Initially uncharged", { size: 10, fill: PALETTE.muted, anchor: "middle" }));
  }

  // Right data box
  lines.push(
    `<rect x="436" y="40" width="184" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(450, 66, "Sphere Data", { size: 12, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="450" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);

  const v1Txt = showV1 ? `Initial V₁ = ${fmtSvgNum(v1KV)} kV` : "Initial potential V₁";
  if (showV1) {
    publicNumbers.push(v1KV);
    publicLabels.push(v1Txt);
  }
  lines.push(svgText(450, 102, v1Txt, { size: 11, weight: 600, fill: PALETTE.blue }));
  lines.push(svgText(450, 128, "ε₀ = 8.85 × 10⁻¹² F m⁻¹", { size: 10.5, fill: PALETTE.ink }));
  publicNumbers.push(8.85e-12);
  publicLabels.push("ε₀ = 8.85 × 10⁻¹² F m⁻¹");

  lines.push(`<line x1="450" y1="148" x2="606" y2="148" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(450, 174, "Isolated sphere:", { size: 10.5, weight: 700, fill: PALETTE.ink }));
  lines.push(svgText(450, 196, "C = 4πε₀R", { size: 12, weight: 700, fill: PALETTE.violet }));
  lines.push(svgText(450, 220, "E = ½CV² = Q²/(8πε₀R)", { size: 10.5, weight: 600, fill: PALETTE.violet }));
  publicLabels.push("Sphere 1", "Sphere 2", "C = 4πε₀R", "E = ½CV² = Q²/(8πε₀R)");
  if (showSharing) {
    lines.push(svgText(450, 256, "After closing S:", { size: 10.5, weight: 700, fill: PALETTE.teal }));
    lines.push(svgText(450, 276, "Equal potential V", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(450, 294, "Total charge conserved", { size: 10.5, fill: PALETTE.muted }));
  } else {
    lines.push(svgText(450, 256, "Surface acts as an", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(450, 274, "equipotential with", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(450, 292, "radial exterior field", { size: 10.5, fill: PALETTE.muted }));
  }

  return {
    visualFamily: "fields",
    svgMarkup: svgWrap("Isolated conducting sphere capacitor and charge sharing diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const sphericalCapPlugin: DomainKindPlugin = {
  domain: "fields",
  kind: "al-xb-spherical-capacitor",
  summary: "OCR-A 6.1 isolated conducting sphere capacitance C = 4πε_0 R, stored energy Q^2/(8πε_0 R), and charge sharing.",
  requiredFields: sphericalCapFields,
  optionalFields: sphericalCapOptionalFields,
  physicalConstraints: [
    "2 <= radius1Cm <= 40 cm",
    "1 <= potential1KV <= 80 kV",
    "optional 2 <= radius2Cm <= 40 cm",
  ],
  probeSpecs: [
    {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 15.0,
      potential1KV: 20.0,
      showSharing: false,
    },
    {
      kind: "al-xb-spherical-capacitor",
      radius1Cm: 18.0,
      potential1KV: 30.0,
      radius2Cm: 12.0,
      showSharing: true,
    },
  ],
  validate: validateSphericalCap,
  solve: solveSphericalCap,
  renderSvg: renderSphericalCapSvg,
};

/* ========================================================================== */
/*  6. al-xb-led-planck-constant (OCR-A 4.5 / PAG 6.1, quantum-nuclear)       */
/* ========================================================================== */

const ledPlanckFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-led-planck-constant"] },
  { name: "wavelengthsNm", type: "number[]", unit: "nm", bounds: "4 to 5 LED wavelengths in [400, 720] nm" },
  { name: "measuredPlanckE34", type: "number", unit: "10^-34 J s", bounds: "5.8 <= h34 <= 7.4" },
  { name: "probeIndex", type: "number", bounds: "integer index in wavelengthsNm" },
];

function validateLedPlanck(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-led-planck-constant") {
    issues.push('kind must be "al-xb-led-planck-constant"');
  }
  if (!Array.isArray(spec.wavelengthsNm) || spec.wavelengthsNm.length < 4 || spec.wavelengthsNm.length > 5) {
    issues.push("wavelengthsNm must be an array of 4 to 5 wavelengths in nm");
  } else {
    for (const w of spec.wavelengthsNm) {
      if (!isPosNum(w) || w < 400 || w > 720) {
        issues.push("every wavelength in wavelengthsNm must lie within [400, 720] nm");
        break;
      }
    }
  }
  if (!isPosNum(spec.measuredPlanckE34) || spec.measuredPlanckE34 < 5.8 || spec.measuredPlanckE34 > 7.4) {
    issues.push("measuredPlanckE34 must lie within [5.8, 7.4]");
  }
  if (
    !isFiniteNum(spec.probeIndex) ||
    !Number.isInteger(spec.probeIndex) ||
    !Array.isArray(spec.wavelengthsNm) ||
    spec.probeIndex < 0 ||
    spec.probeIndex >= spec.wavelengthsNm.length
  ) {
    issues.push("probeIndex must be a valid integer index into wavelengthsNm");
  }
  return { valid: issues.length === 0, issues };
}

function solveLedPlanck(spec: Record<string, unknown>): DomainSolveOutput {
  const wavelengths = spec.wavelengthsNm as number[];
  const h34 = spec.measuredPlanckE34 as number;
  const hJs = h34 * 1e-34;
  const idx = spec.probeIndex as number;
  const probeNm = wavelengths[idx];
  const probeM = probeNm * 1e-9;

  const gradientVM = (hJs * ALEVEL_SPEED_C) / ALEVEL_ELEMENTARY_E;
  const gradientVUm = gradientVM * 1e6;
  const probeInvLambdaPerUm = 1e3 / probeNm;
  const probeInvLambdaPerM = 1 / probeM;
  const probeFreqTHz = (ALEVEL_SPEED_C / probeM) / 1e12;
  const probeThresholdV = gradientVM / probeM;
  const probePhotonEnergyJ = hJs * (ALEVEL_SPEED_C / probeM);
  const probePhotonEnergyEV = probeThresholdV;
  const pctDiff = (Math.abs(hJs - ALEVEL_PLANCK_H) / ALEVEL_PLANCK_H) * 100;

  const quantities: VerifiedQuantityMap = {
    probeWavelengthNm: probeNm,
    probeInvLambdaPerUm,
    probeInvLambdaPerM,
    probeFreqTHz,
    probeThresholdV,
    probePhotonEnergyJ,
    probePhotonEnergyEV,
    gradientVM,
    gradientVUm,
    planckHJs: hJs,
    planckH34: h34,
    planckPctDiff: pctDiff,
    forgetETrapHJs: gradientVM / ALEVEL_SPEED_C,
    multiplyCTrapHJs: gradientVM * ALEVEL_ELEMENTARY_E * ALEVEL_SPEED_C,
    ledThresholdConditionAnchor:
      "at threshold voltage the electrical work eV0 transferred by each electron equals the emitted photon energy hc divided by lambda",
    graphGradientAnchor:
      "plotting threshold voltage against reciprocal wavelength yields a straight line through the origin with gradient hc divided by e",
    darkTubeObservationAnchor:
      "viewing the LED through an opaque dark tube eliminates ambient light so the exact switch-on threshold voltage is judged more accurately",
    potentialDividerControlAnchor:
      "a potential divider allows the LED voltage to be varied smoothly from zero upwards while a protective series resistor limits current",
    systematicErrorAnchor:
      "human visual threshold overestimates turn-on voltage and LED band-gap thermal losses introduce a systematic offset above the ideal eV0 = hf line",
    lorLedPlanckAnchor:
      "measuring switch-on voltages across multiple coloured LEDs in a potential divider gives a linear V0 versus reciprocal wavelength graph whose gradient equals hc over e",
  };

  return {
    solverId: "sixthphysics/alevel-crossboard/led-planck-constant/1.0.0",
    quantities,
    publicNumbers: [...wavelengths],
  };
}

function ledColorForNm(nm: number): string {
  if (nm >= 610) return PALETTE.red;
  if (nm >= 565) return PALETTE.amber;
  if (nm >= 505) return PALETTE.green;
  return PALETTE.blue;
}

function renderLedPlanckSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const wavelengths = spec.wavelengthsNm as number[];
  const hJs = (spec.measuredPlanckE34 as number) * 1e-34;
  const gradientVUm = ((hJs * ALEVEL_SPEED_C) / ALEVEL_ELEMENTARY_E) * 1e6;

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];

  const hideGraphNumbers =
    hidden.has("probeThresholdV") ||
    hidden.has("gradientVM") ||
    hidden.has("gradientVUm") ||
    hidden.has("planckHJs") ||
    hidden.has("planckH34");

  const defs = arrowMarkerDef("xb-led-amber", PALETTE.amber);
  const lines: string[] = [];

  lines.push(
    svgText(24, 24, "Determining Planck Constant h Using Light-Emitting Diodes", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Left panel: Potential-divider LED test circuit
  lines.push(
    `<rect x="24" y="40" width="236" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(142, 62, "LED Threshold Circuit", { size: 11.5, weight: 700, fill: PALETTE.ink, anchor: "middle" }));

  // DC supply on left
  lines.push(`<line x1="56" y1="88" x2="56" y2="146" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<line x1="44" y1="146" x2="68" y2="146" stroke="${PALETTE.ink}" stroke-width="2.4"/>`);
  lines.push(`<line x1="49" y1="156" x2="63" y2="156" stroke="${PALETTE.ink}" stroke-width="3.2"/>`);
  lines.push(`<line x1="56" y1="156" x2="56" y2="270" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(svgText(42, 174, "DC", { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));

  // Potentiometer rail
  lines.push(`<line x1="56" y1="88" x2="108" y2="88" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<line x1="56" y1="270" x2="222" y2="270" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<rect x="98" y="106" width="20" height="142" fill="#ffffff" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<line x1="108" y1="88" x2="108" y2="106" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<line x1="108" y1="248" x2="108" y2="270" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  // Slider tap
  lines.push(`<line x1="138" y1="154" x2="119" y2="154" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#xb-led-amber)"/>`);
  lines.push(`<polyline points="138,154 138,124 164,124" fill="none" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);

  // Protective resistor
  lines.push(`<rect x="164" y="116" width="34" height="16" fill="#ffffff" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
  lines.push(svgText(181, 108, "R", { size: 10.5, weight: 700, fill: PALETTE.ink, anchor: "middle", italic: true }));
  lines.push(`<polyline points="198,124 222,124 222,162" fill="none" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);

  // LED diode triangle + bar + emitted photon arrows
  lines.push(`<polygon points="212,162 232,162 222,182" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`);
  lines.push(`<line x1="211" y1="182" x2="233" y2="182" stroke="${PALETTE.amber}" stroke-width="2.2"/>`);
  lines.push(`<line x1="222" y1="182" x2="222" y2="270" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<line x1="236" y1="164" x2="250" y2="154" stroke="${PALETTE.amber}" stroke-width="1.5" marker-end="url(#xb-led-amber)"/>`);
  lines.push(`<line x1="236" y1="176" x2="250" y2="166" stroke="${PALETTE.amber}" stroke-width="1.5" marker-end="url(#xb-led-amber)"/>`);
  lines.push(svgText(222, 198, "LED", { size: 10, weight: 700, fill: PALETTE.amber, anchor: "middle" }));

  // Voltmeter across LED
  lines.push(`<polyline points="222,148 172,148 172,202" fill="none" stroke="${PALETTE.blue}" stroke-width="1.4"/>`);
  lines.push(`<polyline points="172,226 172,270" fill="none" stroke="${PALETTE.blue}" stroke-width="1.4"/>`);
  lines.push(`<circle cx="172" cy="214" r="12" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="1.8"/>`);
  lines.push(svgText(172, 218, "V", { size: 11, weight: 700, fill: PALETTE.blue, anchor: "middle" }));

  lines.push(svgText(142, 300, "Dark viewing tube", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));
  lines.push(svgText(142, 318, "eV₀ = hc / λ", { size: 11.5, weight: 700, fill: PALETTE.violet, anchor: "middle" }));

  // Right panel: Linear graph V₀ vs 1/λ
  lines.push(
    `<rect x="274" y="40" width="344" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  const gx0 = 328;
  const gx1 = 594;
  const gyTop = 66;
  const gyBot = 290;
  const xMaxInvUm = 2.6;
  const yMaxV = 3.5;
  const mapX = (invUm: number) => gx0 + (invUm / xMaxInvUm) * (gx1 - gx0);
  const mapY = (v: number) => gyBot - (v / yMaxV) * (gyBot - gyTop);

  // Grid
  for (let i = 1; i <= 5; i += 1) {
    const gy = gyBot - ((gyBot - gyTop) * i) / 5;
    lines.push(`<line x1="${gx0}" y1="${fc(gy)}" x2="${gx1}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  }
  for (let i = 1; i <= 5; i += 1) {
    const gx = gx0 + ((gx1 - gx0) * i) / 5;
    lines.push(`<line x1="${fc(gx)}" y1="${gyTop}" x2="${fc(gx)}" y2="${gyBot}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  }
  // Axes
  lines.push(
    `<line x1="${gx0}" y1="${gyBot}" x2="${gx1}" y2="${gyBot}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    `<line x1="${gx0}" y1="${gyBot}" x2="${gx0}" y2="${gyTop}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
  );

  // Axis ticks (only numeric when safe from hiding)
  if (!hideGraphNumbers) {
    for (const xt of [0.5, 1.0, 1.5, 2.0, 2.5]) {
      const px = mapX(xt);
      lines.push(`<line x1="${fc(px)}" y1="${gyBot}" x2="${fc(px)}" y2="${gyBot + 4}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`);
      lines.push(svgText(px, gyBot + 16, xt.toFixed(1), { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));
      publicNumbers.push(xt);
      publicLabels.push(xt.toFixed(1));
    }
    for (const yt of [0.7, 1.4, 2.1, 2.8, 3.5]) {
      const py = mapY(yt);
      lines.push(`<line x1="${gx0 - 4}" y1="${fc(py)}" x2="${gx0}" y2="${fc(py)}" stroke="${PALETTE.ink}" stroke-width="1.2"/>`);
      lines.push(svgText(gx0 - 8, py + 3, yt.toFixed(1), { size: 9.5, fill: PALETTE.muted, anchor: "end" }));
      publicNumbers.push(yt);
      publicLabels.push(yt.toFixed(1));
    }
  } else {
    lines.push(svgText(gx0 - 6, gyBot + 14, "0", { size: 9.5, fill: PALETTE.muted, anchor: "end" }));
  }

  // Axis labels
  const xAxisLbl = "Reciprocal wavelength 1/λ / 10⁶ m⁻¹";
  lines.push(
    svgText((gx0 + gx1) / 2, gyBot + 36, xAxisLbl, {
      size: 11,
      weight: 600,
      fill: PALETTE.ink,
      anchor: "middle",
    }),
  );
  publicLabels.push(xAxisLbl);
  lines.push(
    svgText(292, (gyTop + gyBot) / 2, "Threshold p.d. V₀ / V", {
      size: 11,
      weight: 600,
      fill: PALETTE.ink,
      anchor: "middle",
      rotate: `rotate(-90 292 ${(gyTop + gyBot) / 2})`,
    }),
  );

  // Best-fit line through origin
  const endInvUm = Math.min(xMaxInvUm, yMaxV / gradientVUm);
  lines.push(
    `<line x1="${gx0}" y1="${gyBot}" x2="${fc(mapX(endInvUm))}" y2="${fc(mapY(endInvUm * gradientVUm))}" stroke="${PALETTE.ink}" stroke-width="2"/>`,
  );

  // Plotted coloured LED points
  for (const nm of wavelengths) {
    const invUm = 1e3 / nm;
    const v0 = invUm * gradientVUm;
    const px = mapX(invUm);
    const py = mapY(v0);
    const col = ledColorForNm(nm);
    lines.push(`<circle cx="${fc(px)}" cy="${fc(py)}" r="5" fill="${col}" stroke="#ffffff" stroke-width="1.4"/>`);
  }

  lines.push(svgText(468, 86, "Gradient = hc / e", { size: 11, weight: 700, fill: PALETTE.violet }));

  return {
    visualFamily: "quantum-nuclear",
    svgMarkup: svgWrap("LED threshold voltage versus reciprocal wavelength experiment diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const ledPlanckPlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "al-xb-led-planck-constant",
  summary: "OCR-A 4.5 / PAG 6.1 determining Planck constant h from LED threshold voltages V_0 versus 1/λ.",
  requiredFields: ledPlanckFields,
  physicalConstraints: [
    "4 to 5 visible LED wavelengths in [400, 720] nm",
    "5.8 <= measuredPlanckE34 <= 7.4",
    "e V_0 = h c / lambda",
  ],
  probeSpecs: [
    {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [640, 590, 525, 470],
      measuredPlanckE34: 6.63,
      probeIndex: 2,
    },
    {
      kind: "al-xb-led-planck-constant",
      wavelengthsNm: [650, 585, 530, 465],
      measuredPlanckE34: 6.48,
      probeIndex: 0,
    },
  ],
  validate: validateLedPlanck,
  solve: solveLedPlanck,
  renderSvg: renderLedPlanckSvg,
};

/* ========================================================================== */
/*  7. al-xb-stopping-distance-springs (OCR-A 3.1 & 3.4, mechanics)           */
/* ========================================================================== */

const stoppingSpringsFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-stopping-distance-springs"] },
  { name: "mode", type: "string", enumValues: ["stopping-distance", "springs-combo"] },
];

const stoppingSpringsOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "speedMs", type: "number", unit: "m s^-1", bounds: "8 <= v <= 36 (stopping-distance)" },
  { name: "reactionTimeS", type: "number", unit: "s", bounds: "0.35 <= t_r <= 1.2 (stopping-distance)" },
  { name: "decelerationMs2", type: "number", unit: "m s^-2", bounds: "2.5 <= a <= 9.5 (stopping-distance)" },
  { name: "vehicleMassKg", type: "number", unit: "kg", bounds: "700 <= m <= 2600 (stopping-distance)" },
  { name: "k1Nm", type: "number", unit: "N m^-1", bounds: "10 <= k1 <= 240 (springs-combo)" },
  { name: "k2Nm", type: "number", unit: "N m^-1", bounds: "10 <= k2 <= 240 (springs-combo)" },
  { name: "loadN", type: "number", unit: "N", bounds: "2 <= F <= 50 (springs-combo)" },
];

function validateStoppingSprings(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-stopping-distance-springs") {
    issues.push('kind must be "al-xb-stopping-distance-springs"');
  }
  if (spec.mode !== "stopping-distance" && spec.mode !== "springs-combo") {
    issues.push('mode must be "stopping-distance" or "springs-combo"');
  }
  if (spec.mode === "stopping-distance") {
    if (!isPosNum(spec.speedMs) || spec.speedMs < 8 || spec.speedMs > 36) {
      issues.push("speedMs must lie within [8, 36] m s^-1");
    }
    if (!isPosNum(spec.reactionTimeS) || spec.reactionTimeS < 0.35 || spec.reactionTimeS > 1.2) {
      issues.push("reactionTimeS must lie within [0.35, 1.2] s");
    }
    if (!isPosNum(spec.decelerationMs2) || spec.decelerationMs2 < 2.5 || spec.decelerationMs2 > 9.5) {
      issues.push("decelerationMs2 must lie within [2.5, 9.5] m s^-2");
    }
    if (!isPosNum(spec.vehicleMassKg) || spec.vehicleMassKg < 700 || spec.vehicleMassKg > 2600) {
      issues.push("vehicleMassKg must lie within [700, 2600] kg");
    }
  } else if (spec.mode === "springs-combo") {
    if (!isPosNum(spec.k1Nm) || spec.k1Nm < 10 || spec.k1Nm > 240) {
      issues.push("k1Nm must lie within [10, 240] N m^-1");
    }
    if (!isPosNum(spec.k2Nm) || spec.k2Nm < 10 || spec.k2Nm > 240) {
      issues.push("k2Nm must lie within [10, 240] N m^-1");
    }
    if (!isPosNum(spec.loadN) || spec.loadN < 2 || spec.loadN > 50) {
      issues.push("loadN must lie within [2, 50] N");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveStoppingSprings(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "stopping-distance" | "springs-combo";
  const quantities: VerifiedQuantityMap = {
    stoppingScalingAnchor:
      "thinking distance is directly proportional to speed whereas braking distance is proportional to speed squared at constant braking force",
    thinkingFactorsAnchor:
      "thinking distance depends on driver reaction time affected by tiredness alcohol distractions or drugs and not on road surface friction",
    brakingFactorsAnchor:
      "wet or icy roads and worn tyres reduce friction and braking force thereby increasing braking distance without changing thinking distance",
    workEnergyBrakingAnchor:
      "work done by the braking force equals initial kinetic energy so braking distance equals mv squared divided by 2F",
    seriesDerivationAnchor:
      "springs in series experience the same tension while their extensions add giving reciprocal effective stiffness 1 over k1 plus 1 over k2",
    parallelDerivationAnchor:
      "springs in parallel share the same extension while their tensions add giving effective stiffness k1 plus k2",
    stiffnessComparisonAnchor:
      "combining two springs in parallel always produces a stiffer system with smaller extension than connecting the same springs in series",
    lorStoppingDistanceAnchor:
      "stopping distance sums linear thinking distance vt and quadratic braking distance v squared over 2a governed by reaction time and road friction",
    lorSpringsComboAnchor:
      "series springs share force with additive extensions reducing stiffness whereas parallel springs share extension with additive forces increasing stiffness",
  };

  const publicNumbers: number[] = [];
  if (mode === "stopping-distance") {
    const v = spec.speedMs as number;
    const tr = spec.reactionTimeS as number;
    const a = spec.decelerationMs2 as number;
    const m = spec.vehicleMassKg as number;

    const dThink = v * tr;
    const dBrake = (v * v) / (2 * a);
    const dStop = dThink + dBrake;
    const fBrake = m * a;
    const ekKJ = (0.5 * m * v * v) / 1000;
    const tBrake = v / a;
    const doubledBrake = dBrake * 4;
    const doubledStop = dThink * 2 + doubledBrake;

    Object.assign(quantities, {
      speedMs: v,
      reactionTimeS: tr,
      decelerationMs2: a,
      vehicleMassKg: m,
      thinkingDistM: dThink,
      brakingDistM: dBrake,
      stoppingDistM: dStop,
      brakingForceN: fBrake,
      kineticEnergyKJ: ekKJ,
      brakingTimeS: tBrake,
      doubledSpeedBrakingM: doubledBrake,
      doubledSpeedStoppingM: doubledStop,
      forgetTwoTrapBrakingM: (v * v) / a,
      linearDoubledTrapStopM: dStop * 2,
    });
    publicNumbers.push(v, tr, a, m);
  } else {
    const k1 = spec.k1Nm as number;
    const k2 = spec.k2Nm as number;
    const f = spec.loadN as number;

    const kPar = k1 + k2;
    const kSer = (k1 * k2) / (k1 + k2);
    const xParM = f / kPar;
    const xSerM = f / kSer;
    const xParMm = xParM * 1000;
    const xSerMm = xSerM * 1000;
    const eParJ = 0.5 * f * xParM;
    const eSerJ = 0.5 * f * xSerM;
    const ratio = xSerM / xParM;

    Object.assign(quantities, {
      k1Nm: k1,
      k2Nm: k2,
      loadN: f,
      kParallelNm: kPar,
      kSeriesNm: kSer,
      extParallelM: xParM,
      extSeriesM: xSerM,
      extParallelMm: xParMm,
      extSeriesMm: xSerMm,
      energyParallelJ: eParJ,
      energySeriesJ: eSerJ,
      extensionRatioSeriesToParallel: ratio,
      noHalfTrapEnergySeriesJ: f * xSerM,
      seriesAddedTrapNm: k1 + k2,
    });
    publicNumbers.push(k1, k2, f);
  }

  return {
    solverId: "sixthphysics/alevel-crossboard/stopping-distance-springs/1.0.0",
    quantities,
    publicNumbers,
  };
}

function renderStoppingSpringsSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "stopping-distance" | "springs-combo";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const lines: string[] = [];

  if (mode === "stopping-distance") {
    const v = spec.speedMs as number;
    const tr = spec.reactionTimeS as number;
    const a = spec.decelerationMs2 as number;
    const m = spec.vehicleMassKg as number;

    const showV = !hidden.has("speedMs");
    const showTr = !hidden.has("reactionTimeS");
    const showA = !hidden.has("decelerationMs2");
    const showM = !hidden.has("vehicleMassKg");
    const hideYAxisNums =
      hidden.has("thinkingDistM") ||
      hidden.has("brakingDistM") ||
      hidden.has("stoppingDistM") ||
      hidden.has("doubledSpeedBrakingM") ||
      hidden.has("doubledSpeedStoppingM");

    lines.push(
      svgText(24, 24, "Vehicle Thinking, Braking and Stopping Distance vs Speed", {
        size: 13.5,
        weight: 700,
        fill: PALETTE.ink,
      }),
    );

    const x0 = 66;
    const x1 = 426;
    const yTop = 52;
    const yBot = 298;
    const vMax = Math.max(36, Math.ceil((v * 1.25) / 5) * 5);
    const dMaxRaw = vMax * tr + (vMax * vMax) / (2 * a);
    const dMax = Math.ceil((dMaxRaw * 1.1) / 20) * 20;

    const mapX = (vel: number) => x0 + (vel / vMax) * (x1 - x0);
    const mapY = (dist: number) => yBot - (dist / dMax) * (yBot - yTop);

    lines.push(
      `<rect x="${x0}" y="${yTop}" width="${x1 - x0}" height="${yBot - yTop}" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`,
    );
    for (let i = 1; i <= 4; i += 1) {
      const gy = yBot - ((yBot - yTop) * i) / 4;
      lines.push(`<line x1="${x0}" y1="${fc(gy)}" x2="${x1}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      if (!hideYAxisNums) {
        const yv = (dMax * i) / 4;
        lines.push(svgText(x0 - 8, gy + 4, String(Math.round(yv)), { size: 10, fill: PALETTE.muted, anchor: "end" }));
        publicNumbers.push(Math.round(yv));
        publicLabels.push(String(Math.round(yv)));
      }
    }
    for (let i = 1; i <= 4; i += 1) {
      const gx = x0 + ((x1 - x0) * i) / 4;
      lines.push(`<line x1="${fc(gx)}" y1="${yTop}" x2="${fc(gx)}" y2="${yBot}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      const xv = Math.round((vMax * i) / 4);
      if (showV && !hideYAxisNums) {
        lines.push(svgText(gx, yBot + 16, String(xv), { size: 10, fill: PALETTE.muted, anchor: "middle" }));
        publicNumbers.push(xv);
        publicLabels.push(String(xv));
      }
    }
    lines.push(
      `<line x1="${x0}" y1="${yBot}" x2="${x1}" y2="${yBot}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
      `<line x1="${x0}" y1="${yBot}" x2="${x0}" y2="${yTop}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    );
    lines.push(svgText((x0 + x1) / 2, 338, "Initial speed v / m s⁻¹", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(
      svgText(24, (yTop + yBot) / 2, "Distance d / m", {
        size: 11.5,
        weight: 600,
        anchor: "middle",
        rotate: `rotate(-90 24 ${(yTop + yBot) / 2})`,
      }),
    );

    // Build 3 curves
    const ptsThink: [number, number][] = [];
    const ptsBrake: [number, number][] = [];
    const ptsStop: [number, number][] = [];
    for (let i = 0; i <= 40; i += 1) {
      const vel = (vMax * i) / 40;
      const dt = vel * tr;
      const db = (vel * vel) / (2 * a);
      ptsThink.push([mapX(vel), mapY(dt)]);
      ptsBrake.push([mapX(vel), mapY(db)]);
      ptsStop.push([mapX(vel), mapY(dt + db)]);
    }
    lines.push(`<path d="${polylinePath(ptsThink)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2" stroke-dasharray="6,4"/>`);
    lines.push(`<path d="${polylinePath(ptsBrake)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
    lines.push(`<path d="${polylinePath(ptsStop)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`);

    // Right legend and data panel
    lines.push(
      `<rect x="444" y="52" width="176" height="246" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
    );
    lines.push(svgText(458, 76, "Curve Legend", { size: 11.5, weight: 700, fill: PALETTE.ink }));
    lines.push(`<line x1="458" y1="96" x2="486" y2="96" stroke="${PALETTE.blue}" stroke-width="2.6"/>`);
    lines.push(svgText(494, 100, "Stopping distance", { size: 10.5, weight: 600, fill: PALETTE.blue }));
    lines.push(`<line x1="458" y1="118" x2="486" y2="118" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
    lines.push(svgText(494, 122, "Braking (∝ v²)", { size: 10.5, weight: 600, fill: PALETTE.red }));
    lines.push(`<line x1="458" y1="140" x2="486" y2="140" stroke="${PALETTE.teal}" stroke-width="2" stroke-dasharray="5,3"/>`);
    lines.push(svgText(494, 144, "Thinking (∝ v)", { size: 10.5, weight: 600, fill: PALETTE.teal }));

    lines.push(`<line x1="458" y1="162" x2="606" y2="162" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    const addParam = (y: number, txt: string, num?: number) => {
      lines.push(svgText(458, y, txt, { size: 10.5, weight: 600, fill: PALETTE.ink }));
      if (num !== undefined) publicNumbers.push(num);
      publicLabels.push(txt);
    };
    addParam(186, showV ? `Speed v = ${fmtSvgNum(v)} m s⁻¹` : "Speed v", showV ? v : undefined);
    addParam(210, showTr ? `Reaction tᵣ = ${fmtSvgNum(tr)} s` : "Reaction time tᵣ", showTr ? tr : undefined);
    addParam(234, showA ? `Decel. a = ${fmtSvgNum(a)} m s⁻²` : "Deceleration a", showA ? a : undefined);
    addParam(258, showM ? `Mass m = ${fmtSvgNum(m)} kg` : "Vehicle mass m", showM ? m : undefined);

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Vehicle thinking braking and total stopping distance versus speed graph", "", lines.join("\n")),
      rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // Springs in series & parallel diagram
  const k1 = spec.k1Nm as number;
  const k2 = spec.k2Nm as number;
  const loadN = spec.loadN as number;
  const showK1 = !hidden.has("k1Nm");
  const showK2 = !hidden.has("k2Nm");
  const showLoad = !hidden.has("loadN");

  const defs = arrowMarkerDef("xb-spr-red", PALETTE.red);
  lines.push(
    svgText(24, 24, "Springs Combined in Series and in Parallel (Hooke Law)", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Left card: Series
  lines.push(
    `<rect x="24" y="42" width="212" height="296" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(130, 66, "Series Combination", { size: 12, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
  // Ceiling support
  lines.push(`<rect x="76" y="78" width="108" height="10" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
  // Two vertical springs in series
  lines.push(`<path d="${zigzagSpringPath(130, 88, 168, 5, 13)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
  lines.push(`<path d="${zigzagSpringPath(130, 168, 248, 5, 13)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2"/>`);
  lines.push(`<circle cx="130" cy="168" r="3.5" fill="${PALETTE.ink}"/>`);
  // Hanging mass
  lines.push(`<rect x="106" y="248" width="48" height="32" rx="4" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`);
  lines.push(svgText(130, 268, "Load", { size: 10.5, weight: 700, fill: PALETTE.red, anchor: "middle" }));
  lines.push(`<line x1="130" y1="280" x2="130" y2="314" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#xb-spr-red)"/>`);
  lines.push(svgText(144, 304, "F", { size: 12, weight: 700, fill: PALETTE.red, italic: true }));
  lines.push(svgText(152, 132, "k₁", { size: 11.5, weight: 700, fill: PALETTE.blue }));
  lines.push(svgText(152, 212, "k₂", { size: 11.5, weight: 700, fill: PALETTE.teal }));
  lines.push(svgText(130, 330, "Same tension F; x = x₁ + x₂", { size: 10, fill: PALETTE.muted, anchor: "middle" }));

  // Middle card: Parallel
  lines.push(
    `<rect x="250" y="42" width="212" height="296" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(356, 66, "Parallel Combination", { size: 12, weight: 700, fill: PALETTE.teal, anchor: "middle" }));
  lines.push(`<rect x="292" y="78" width="128" height="10" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
  lines.push(`<path d="${zigzagSpringPath(324, 88, 212, 6, 12)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
  lines.push(`<path d="${zigzagSpringPath(388, 88, 212, 6, 12)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2"/>`);
  // Rigid light crossbar
  lines.push(`<rect x="304" y="212" width="104" height="8" rx="2" fill="${PALETTE.ink}"/>`);
  lines.push(`<line x1="356" y1="220" x2="356" y2="244" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<rect x="332" y="244" width="48" height="32" rx="4" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`);
  lines.push(svgText(356, 264, "Load", { size: 10.5, weight: 700, fill: PALETTE.red, anchor: "middle" }));
  lines.push(`<line x1="356" y1="276" x2="356" y2="310" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#xb-spr-red)"/>`);
  lines.push(svgText(370, 300, "F", { size: 12, weight: 700, fill: PALETTE.red, italic: true }));
  lines.push(svgText(296, 154, "k₁", { size: 11.5, weight: 700, fill: PALETTE.blue, anchor: "end" }));
  lines.push(svgText(414, 154, "k₂", { size: 11.5, weight: 700, fill: PALETTE.teal }));
  lines.push(svgText(356, 330, "Same extension x; F = F₁ + F₂", { size: 10, fill: PALETTE.muted, anchor: "middle" }));

  // Right card: Spring values
  lines.push(
    `<rect x="474" y="42" width="144" height="296" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(486, 68, "Spring Data", { size: 11.5, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="486" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);

  const k1Txt = showK1 ? `k₁ = ${fmtSvgNum(k1)} N m⁻¹` : "Spring k₁";
  const k2Txt = showK2 ? `k₂ = ${fmtSvgNum(k2)} N m⁻¹` : "Spring k₂";
  const fTxt = showLoad ? `Load F = ${fmtSvgNum(loadN)} N` : "Load F";
  if (showK1) {
    publicNumbers.push(k1);
    publicLabels.push(k1Txt);
  }
  if (showK2) {
    publicNumbers.push(k2);
    publicLabels.push(k2Txt);
  }
  if (showLoad) {
    publicNumbers.push(loadN);
    publicLabels.push(fTxt);
  }
  lines.push(svgText(486, 106, k1Txt, { size: 10.5, weight: 600, fill: PALETTE.blue }));
  lines.push(svgText(486, 132, k2Txt, { size: 10.5, weight: 600, fill: PALETTE.teal }));
  lines.push(svgText(486, 158, fTxt, { size: 10.5, weight: 600, fill: PALETTE.red }));
  lines.push(`<line x1="486" y1="178" x2="606" y2="178" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(486, 206, "Series:", { size: 10.5, weight: 700, fill: PALETTE.blue }));
  lines.push(svgText(486, 226, "1/kₛ = 1/k₁ + 1/k₂", { size: 10.2, weight: 600, fill: PALETTE.ink }));
  lines.push(svgText(486, 260, "Parallel:", { size: 10.5, weight: 700, fill: PALETTE.teal }));
  lines.push(svgText(486, 280, "kₚ = k₁ + k₂", { size: 10.2, weight: 600, fill: PALETTE.ink }));
  publicLabels.push("1/kₛ = 1/k₁ + 1/k₂", "kₚ = k₁ + k₂", "Same tension F; x = x₁ + x₂", "Same extension x; F = F₁ + F₂");

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("Springs in series and parallel combination diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const stoppingSpringsPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "al-xb-stopping-distance-springs",
  summary: "OCR-A 3.1 vehicle stopping distance (d_think + d_brake = vt_r + v^2/(2a)) and OCR-A 3.4 springs in series & parallel.",
  requiredFields: stoppingSpringsFields,
  optionalFields: stoppingSpringsOptionalFields,
  physicalConstraints: [
    "stopping-distance: d_stop = v t_r + v^2/(2a)",
    "springs-combo: 1/k_s = 1/k_1 + 1/k_2 and k_p = k_1 + k_2",
  ],
  probeSpecs: [
    {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 20,
      reactionTimeS: 0.65,
      decelerationMs2: 6.25,
      vehicleMassKg: 1400,
    },
    {
      kind: "al-xb-stopping-distance-springs",
      mode: "stopping-distance",
      speedMs: 30,
      reactionTimeS: 0.7,
      decelerationMs2: 5.0,
      vehicleMassKg: 1600,
    },
    {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 40,
      k2Nm: 60,
      loadN: 12,
    },
    {
      kind: "al-xb-stopping-distance-springs",
      mode: "springs-combo",
      k1Nm: 30,
      k2Nm: 60,
      loadN: 15,
    },
  ],
  validate: validateStoppingSprings,
  solve: solveStoppingSprings,
  renderSvg: renderStoppingSpringsSvg,
};

/* ========================================================================== */
/*  8. al-xb-kepler-xray-mechanisms (OCR-A 5.4/5.5/6.5, grav-astro)           */
/* ========================================================================== */

const keplerXrayFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["al-xb-kepler-xray-mechanisms"] },
  { name: "mode", type: "string", enumValues: ["kepler-cosmo", "xray-mechanisms"] },
];

const keplerXrayOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "semiMajorAu", type: "number", unit: "AU", bounds: "0.4 <= a <= 30 (kepler-cosmo)" },
  { name: "eccentricity", type: "number", bounds: "0.10 <= e <= 0.65 (kepler-cosmo)" },
  { name: "perihelionSpeedKmS", type: "number", unit: "km s^-1", bounds: "15 <= v1 <= 85 (kepler-cosmo)" },
  { name: "photonEnergyKeV", type: "number", unit: "keV", bounds: "10 <= E <= 2500 (xray-mechanisms)" },
  { name: "muCmInv", type: "number", unit: "cm^-1", bounds: "0.05 <= mu <= 2.5 (xray-mechanisms)" },
  { name: "thicknessCm", type: "number", unit: "cm", bounds: "0.5 <= x <= 12 (xray-mechanisms)" },
  { name: "atomicNumberHigh", type: "number", bounds: "14 <= Z_high <= 82 (xray-mechanisms)" },
  { name: "atomicNumberLow", type: "number", bounds: "6 <= Z_low <= 12 (xray-mechanisms)" },
];

function validateKeplerXray(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "al-xb-kepler-xray-mechanisms") {
    issues.push('kind must be "al-xb-kepler-xray-mechanisms"');
  }
  if (spec.mode !== "kepler-cosmo" && spec.mode !== "xray-mechanisms") {
    issues.push('mode must be "kepler-cosmo" or "xray-mechanisms"');
  }
  if (spec.mode === "kepler-cosmo") {
    if (!isPosNum(spec.semiMajorAu) || spec.semiMajorAu < 0.4 || spec.semiMajorAu > 30) {
      issues.push("semiMajorAu must lie within [0.4, 30] AU");
    }
    if (!isPosNum(spec.eccentricity) || spec.eccentricity < 0.1 || spec.eccentricity > 0.65) {
      issues.push("eccentricity must lie within [0.10, 0.65]");
    }
    if (!isPosNum(spec.perihelionSpeedKmS) || spec.perihelionSpeedKmS < 15 || spec.perihelionSpeedKmS > 85) {
      issues.push("perihelionSpeedKmS must lie within [15, 85] km s^-1");
    }
  } else if (spec.mode === "xray-mechanisms") {
    if (!isPosNum(spec.photonEnergyKeV) || spec.photonEnergyKeV < 10 || spec.photonEnergyKeV > 2500) {
      issues.push("photonEnergyKeV must lie within [10, 2500] keV");
    }
    if (!isPosNum(spec.muCmInv) || spec.muCmInv < 0.05 || spec.muCmInv > 2.5) {
      issues.push("muCmInv must lie within [0.05, 2.5] cm^-1");
    }
    if (!isPosNum(spec.thicknessCm) || spec.thicknessCm < 0.5 || spec.thicknessCm > 12) {
      issues.push("thicknessCm must lie within [0.5, 12] cm");
    }
    if (!isPosNum(spec.atomicNumberHigh) || spec.atomicNumberHigh < 14 || spec.atomicNumberHigh > 82) {
      issues.push("atomicNumberHigh must lie within [14, 82]");
    }
    if (!isPosNum(spec.atomicNumberLow) || spec.atomicNumberLow < 6 || spec.atomicNumberLow > 12) {
      issues.push("atomicNumberLow must lie within [6, 12]");
    }
  }
  return { valid: issues.length === 0, issues };
}

function solveKeplerXray(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "kepler-cosmo" | "xray-mechanisms";
  const quantities: VerifiedQuantityMap = {
    keplerFirstLawAnchor:
      "planets move in elliptical orbits with the Sun situated at one of the two foci",
    keplerSecondLawAnchor:
      "the line joining a planet to the Sun sweeps out equal areas in equal intervals of time",
    perihelionSpeedAnchor:
      "a planet moves fastest at perihelion and slowest at aphelion as gravitational potential energy converts into kinetic energy while conserving angular momentum",
    cosmologicalPrincipleAnchor:
      "on sufficiently large scales the universe is homogeneous with uniform average density everywhere and isotropic looking the same in all directions with universal physical laws",
    simpleScatterAnchor:
      "at low energies below about 20 keV X-ray photons scatter elastically from electrons changing direction with no loss of energy",
    photoelectricZ3Anchor:
      "in diagnostic X-ray imaging photoelectric absorption dominates with attenuation proportional to atomic number cubed giving strong contrast between bone and soft tissue",
    comptonScatterAnchor:
      "in Compton scattering an X-ray photon ejects an outer electron and continues as a lower-energy longer-wavelength scattered photon",
    pairProductionAnchor:
      "above a minimum threshold energy of 1.02 MeV an X-ray photon interacting near a nucleus converts into an electron and positron pair",
    contrastMediaAnchor:
      "barium and iodine contrast media have high atomic numbers so photoelectric attenuation scales as Z cubed and sharply outlines soft-tissue structures",
    lorKeplerCosmoAnchor:
      "Kepler elliptical equal-area orbits conserve r v between perihelion and aphelion while the Cosmological Principle asserts a large-scale homogeneous and isotropic universe",
    lorXrayMechanismsAnchor:
      "X-ray attenuation shifts from simple scatter and Z-cubed photoelectric absorption to Compton scattering and 1.02 MeV pair production as photon energy increases",
  };

  const publicNumbers: number[] = [];

  if (mode === "kepler-cosmo") {
    const a = spec.semiMajorAu as number;
    const e = spec.eccentricity as number;
    const v1 = spec.perihelionSpeedKmS as number;

    const r1 = a * (1 - e);
    const r2 = a * (1 + e);
    const v2 = v1 * (r1 / r2);
    const speedRatio = v1 / v2;
    const periodYr = a ** 1.5;

    Object.assign(quantities, {
      semiMajorAu: a,
      eccentricity: e,
      perihelionAu: r1,
      aphelionAu: r2,
      perihelionSpeedKmS: v1,
      aphelionSpeedKmS: v2,
      speedRatio,
      periodYears: periodYr,
      invertedRatioTrapV2KmS: v1 * (r2 / r1),
      sqrtRatioTrapV2KmS: v1 * Math.sqrt(r1 / r2),
    });
    publicNumbers.push(a, e, v1, r1, r2);
  } else {
    const eKeV = spec.photonEnergyKeV as number;
    const mu = spec.muCmInv as number;
    const x = spec.thicknessCm as number;
    const zHigh = spec.atomicNumberHigh as number;
    const zLow = spec.atomicNumberLow as number;

    const transFrac = Math.exp(-mu * x);
    const transPct = transFrac * 100;
    const attenPct = (1 - transFrac) * 100;
    const hvtCm = Math.LN2 / mu;
    const zCubedRatio = (zHigh / zLow) ** 3;
    const eMeV = eKeV / 1000;

    let dominantMechanism: string;
    if (eKeV < 20) dominantMechanism = "simple scatter";
    else if (eKeV <= 120) dominantMechanism = "photoelectric effect";
    else if (eKeV < 1022) dominantMechanism = "Compton scattering";
    else dominantMechanism = "pair production";

    Object.assign(quantities, {
      photonEnergyKeV: eKeV,
      photonEnergyMeV: eMeV,
      muCmInv: mu,
      thicknessCm: x,
      transmissionFraction: transFrac,
      transmissionPct: transPct,
      attenuatedPct: attenPct,
      halfValueCm: hvtCm,
      zCubedRatio,
      pairThresholdMeV: 1.022,
      dominantMechanism,
      linearZTrapRatio: zHigh / zLow,
      squaredZTrapRatio: (zHigh / zLow) ** 2,
      oneOverMuTrapCm: 1 / mu,
    });
    publicNumbers.push(eKeV, mu, x, zHigh, zLow);
  }

  return {
    solverId: "sixthphysics/alevel-crossboard/kepler-xray-mechanisms/1.0.0",
    quantities,
    publicNumbers,
  };
}

function renderKeplerXraySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "kepler-cosmo" | "xray-mechanisms";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const lines: string[] = [];

  if (mode === "kepler-cosmo") {
    const a = spec.semiMajorAu as number;
    const e = spec.eccentricity as number;
    const v1 = spec.perihelionSpeedKmS as number;
    const r1 = a * (1 - e);
    const r2 = a * (1 + e);

    const showR1 = !hidden.has("perihelionAu");
    const showR2 = !hidden.has("aphelionAu");
    const showV1 = !hidden.has("perihelionSpeedKmS");

    const defs = [
      arrowMarkerDef("xb-kep-blue", PALETTE.blue),
      arrowMarkerDef("xb-kep-teal", PALETTE.teal),
    ].join("");

    lines.push(
      svgText(24, 24, "Kepler First and Second Laws — Elliptical Orbit Equal Areas", {
        size: 13.5,
        weight: 700,
        fill: PALETTE.ink,
      }),
    );

    lines.push(
      `<rect x="24" y="40" width="406" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
    );

    const cx = 228;
    const cy = 190;
    const rx = 152;
    const eccVis = Math.max(0.32, Math.min(0.62, e));
    const ry = Math.round(rx * Math.sqrt(1 - eccVis * eccVis));
    const fx = cx - rx * eccVis; // Sun at left focus

    // Shaded swept equal-area sector at perihelion (left, wide angle)
    const pAng = 0.62;
    const pTopX = cx - rx * Math.cos(pAng);
    const pTopY = cy - ry * Math.sin(pAng);
    const pBotX = cx - rx * Math.cos(pAng);
    const pBotY = cy + ry * Math.sin(pAng);
    lines.push(
      `<path d="M ${fc(fx)},${cy} L ${fc(pTopX)},${fc(pTopY)} A ${rx},${ry} 0 0,0 ${fc(pBotX)},${fc(pBotY)} Z" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.2" opacity="0.8"/>`,
    );

    // Shaded swept equal-area sector at aphelion (right, narrow angle)
    const aAng = 0.22;
    const aTopX = cx + rx * Math.cos(aAng);
    const aTopY = cy - ry * Math.sin(aAng);
    const aBotX = cx + rx * Math.cos(aAng);
    const aBotY = cy + ry * Math.sin(aAng);
    lines.push(
      `<path d="M ${fc(fx)},${cy} L ${fc(aTopX)},${fc(aTopY)} A ${rx},${ry} 0 0,1 ${fc(aBotX)},${fc(aBotY)} Z" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.2" opacity="0.8"/>`,
    );

    // Ellipse orbit outline
    lines.push(
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${PALETTE.ink}" stroke-width="2"/>`,
    );

    // Major axis line
    lines.push(
      `<line x1="${cx - rx}" y1="${cy}" x2="${cx + rx}" y2="${cy}" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="5,4"/>`,
    );

    // Sun at left focus
    lines.push(`<circle cx="${fc(fx)}" cy="${cy}" r="14" fill="#fbbf24" stroke="${PALETTE.amber}" stroke-width="2"/>`);
    lines.push(svgText(fx, cy + 28, "Sun (focus)", { size: 10.5, weight: 700, fill: PALETTE.amber, anchor: "middle" }));

    // Planet at perihelion (leftmost) + long velocity arrow v₁
    const perX = cx - rx;
    lines.push(`<circle cx="${perX}" cy="${cy}" r="7" fill="${PALETTE.blue}" stroke="#ffffff" stroke-width="1.5"/>`);
    lines.push(`<line x1="${perX}" y1="${cy - 8}" x2="${perX}" y2="${cy - 68}" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#xb-kep-blue)"/>`);
    lines.push(svgText(perX + 8, cy - 66, "v₁", { size: 12, weight: 700, fill: PALETTE.blue, italic: true }));
    lines.push(svgText(perX + 10, cy + 54, "Area 1 (Δt)", { size: 10, weight: 700, fill: PALETTE.blue }));

    // Planet at aphelion (rightmost) + shorter velocity arrow v₂
    const aphX = cx + rx;
    lines.push(`<circle cx="${aphX}" cy="${cy}" r="7" fill="${PALETTE.teal}" stroke="#ffffff" stroke-width="1.5"/>`);
    lines.push(`<line x1="${aphX}" y1="${cy + 8}" x2="${aphX}" y2="${cy + 40}" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#xb-kep-teal)"/>`);
    lines.push(svgText(aphX - 18, cy + 44, "v₂", { size: 12, weight: 700, fill: PALETTE.teal, italic: true }));
    lines.push(svgText(aphX - 88, cy - 22, "Area 2 (Δt)", { size: 10, weight: 700, fill: PALETTE.teal }));

    lines.push(svgText((perX + fx) / 2, cy - 6, "r₁", { size: 11, weight: 700, fill: PALETTE.ink, anchor: "middle" }));
    lines.push(svgText((fx + aphX) / 2, cy - 6, "r₂", { size: 11, weight: 700, fill: PALETTE.ink, anchor: "middle" }));
    lines.push(svgText(228, 322, "Equal areas swept in equal times: Area 1 = Area 2", { size: 10.5, weight: 600, fill: PALETTE.muted, anchor: "middle" }));
    publicLabels.push("Area 1 (Δt)", "Area 2 (Δt)", "Equal areas swept in equal times: Area 1 = Area 2");

    // Right panel: Orbital parameters
    lines.push(
      `<rect x="444" y="40" width="174" height="298" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
    );
    lines.push(svgText(458, 66, "Orbital Data", { size: 12, weight: 700, fill: PALETTE.ink }));
    lines.push(`<line x1="458" y1="76" x2="604" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);

    const r1Txt = showR1 ? `r₁ = ${fmtSvgNum(r1)} AU` : "Perihelion r₁";
    const r2Txt = showR2 ? `r₂ = ${fmtSvgNum(r2)} AU` : "Aphelion r₂";
    const v1Txt = showV1 ? `v₁ = ${fmtSvgNum(v1)} km s⁻¹` : "Perihelion v₁";
    if (showR1) {
      publicNumbers.push(r1);
      publicLabels.push(r1Txt);
    }
    if (showR2) {
      publicNumbers.push(r2);
      publicLabels.push(r2Txt);
    }
    if (showV1) {
      publicNumbers.push(v1);
      publicLabels.push(v1Txt);
    }
    lines.push(svgText(458, 102, r1Txt, { size: 11, weight: 600, fill: PALETTE.blue }));
    lines.push(svgText(458, 128, r2Txt, { size: 11, weight: 600, fill: PALETTE.teal }));
    lines.push(svgText(458, 154, v1Txt, { size: 11, weight: 600, fill: PALETTE.ink }));
    lines.push(svgText(458, 180, "Aphelion speed v₂", { size: 11, fill: PALETTE.muted }));

    lines.push(`<line x1="458" y1="198" x2="604" y2="198" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    lines.push(svgText(458, 224, "Angular momentum:", { size: 10.5, weight: 700, fill: PALETTE.ink }));
    lines.push(svgText(458, 246, "r₁v₁ = r₂v₂", { size: 12, weight: 700, fill: PALETTE.violet }));
    lines.push(svgText(458, 282, "Cosmological Principle:", { size: 10.2, weight: 700, fill: PALETTE.ink }));
    lines.push(svgText(458, 300, "Homogeneous &", { size: 10.2, fill: PALETTE.muted }));
    lines.push(svgText(458, 316, "isotropic on large scales", { size: 10.2, fill: PALETTE.muted }));

    return {
      visualFamily: "grav-astro",
      svgMarkup: svgWrap("Elliptical planetary orbit showing Kepler equal areas law", defs, lines.join("\n")),
      rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // X-ray attenuation mechanisms vs photon energy
  const eKeV = spec.photonEnergyKeV as number;
  const mu = spec.muCmInv as number;
  const x = spec.thicknessCm as number;
  const showMu = !hidden.has("muCmInv");
  const showX = !hidden.has("thicknessCm");
  const showE = !hidden.has("photonEnergyKeV") && !hidden.has("photonEnergyMeV") && !hidden.has("dominantMechanism");

  const defs = arrowMarkerDef("xb-xr-ink", PALETTE.ink);
  lines.push(
    svgText(24, 24, "X-Ray Attenuation Mechanisms Across Photon Energy Regimes", {
      size: 13.5,
      weight: 700,
      fill: PALETTE.ink,
    }),
  );

  // Energy regime band chart
  lines.push(
    `<rect x="24" y="42" width="592" height="194" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );

  const hideBands =
    hidden.has("dominantMechanism") ||
    hidden.has("pairThresholdMeV") ||
    hidden.has("simpleScatterAnchor") ||
    hidden.has("photoelectricZ3Anchor") ||
    hidden.has("comptonScatterAnchor") ||
    hidden.has("pairProductionAnchor");

  const bands = hideBands
    ? [
        { x: 42, w: 120, fill: PALETTE.tealSoft, stroke: PALETTE.teal, title: "Regime I", range: "Very low E", note: "Elastic scatter" },
        { x: 168, w: 150, fill: PALETTE.blueSoft, stroke: PALETTE.blue, title: "Regime II", range: "Diagnostic E", note: "Strong Z dependence" },
        { x: 324, w: 146, fill: PALETTE.amberSoft, stroke: PALETTE.amber, title: "Regime III", range: "Intermediate E", note: "Inelastic scatter" },
        { x: 476, w: 124, fill: PALETTE.violetSoft, stroke: PALETTE.violet, title: "Regime IV", range: "High energy", note: "Threshold process" },
      ]
    : [
        { x: 42, w: 120, fill: PALETTE.tealSoft, stroke: PALETTE.teal, title: "Simple Scatter", range: "E < 20 keV", note: "Elastic deflection" },
        { x: 168, w: 150, fill: PALETTE.blueSoft, stroke: PALETTE.blue, title: "Photoelectric Effect", range: "20 – 100 keV", note: "Absorbed; μ ∝ Z³" },
        { x: 324, w: 146, fill: PALETTE.amberSoft, stroke: PALETTE.amber, title: "Compton Scattering", range: "0.1 – 5 MeV", note: "Lower-E photon + e⁻" },
        { x: 476, w: 124, fill: PALETTE.violetSoft, stroke: PALETTE.violet, title: "Pair Production", range: "E ≥ 1.02 MeV", note: "γ → e⁻ + e⁺" },
      ];

  for (const b of bands) {
    lines.push(
      `<rect x="${b.x}" y="62" width="${b.w}" height="122" rx="8" fill="${b.fill}" stroke="${b.stroke}" stroke-width="1.8"/>`,
    );
    lines.push(svgText(b.x + b.w / 2, 92, b.title, { size: 11, weight: 700, fill: b.stroke, anchor: "middle" }));
    lines.push(svgText(b.x + b.w / 2, 122, b.range, { size: 10.5, weight: 600, fill: PALETTE.ink, anchor: "middle" }));
    lines.push(svgText(b.x + b.w / 2, 152, b.note, { size: 10, fill: PALETTE.muted, anchor: "middle" }));
    publicLabels.push(b.title, b.range, b.note);
  }

  // Energy axis arrow below bands
  lines.push(
    `<line x1="42" y1="206" x2="598" y2="206" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#xb-xr-ink)"/>`,
  );
  lines.push(svgText(320, 224, "Increasing X-ray photon energy E (log scale)", { size: 11, weight: 600, fill: PALETTE.ink, anchor: "middle" }));

  // Bottom exponential attenuation beam schematic + parameter box
  lines.push(
    `<rect x="24" y="248" width="332" height="92" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  lines.push(svgText(38, 270, "Exponential Beam Attenuation", { size: 11.5, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="44" y1="302" x2="132" y2="302" stroke="${PALETTE.blue}" stroke-width="3" marker-end="url(#xb-xr-ink)"/>`);
  lines.push(svgText(86, 292, "Incident I₀", { size: 10.5, weight: 700, fill: PALETTE.blue, anchor: "middle" }));
  lines.push(`<rect x="138" y="278" width="76" height="48" rx="4" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
  lines.push(svgText(176, 306, "Absorber x", { size: 10.5, weight: 700, fill: PALETTE.ink, anchor: "middle" }));
  lines.push(`<line x1="216" y1="302" x2="316" y2="302" stroke="${PALETTE.teal}" stroke-width="2" marker-end="url(#xb-xr-ink)"/>`);
  lines.push(svgText(272, 292, "I = I₀ exp(−μx)", { size: 10.5, weight: 700, fill: PALETTE.teal, anchor: "middle" }));

  lines.push(
    `<rect x="368" y="248" width="248" height="92" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
  );
  const muTxt = showMu ? `Attenuation μ = ${fmtSvgNum(mu)} cm⁻¹` : "Linear attenuation μ";
  const xTxt = showX ? `Thickness x = ${fmtSvgNum(x)} cm` : "Absorber thickness x";
  const eTxt = showE ? `Photon E = ${fmtSvgNum(eKeV)} keV` : "X-ray beam energy E";
  if (showMu) {
    publicNumbers.push(mu);
    publicLabels.push(muTxt);
  }
  if (showX) {
    publicNumbers.push(x);
    publicLabels.push(xTxt);
  }
  if (showE) {
    publicNumbers.push(eKeV);
    publicLabels.push(eTxt);
  }
  lines.push(svgText(382, 274, muTxt, { size: 10.5, weight: 600, fill: PALETTE.ink }));
  lines.push(svgText(382, 298, xTxt, { size: 10.5, weight: 600, fill: PALETTE.ink }));
  lines.push(svgText(382, 322, eTxt, { size: 10.5, weight: 600, fill: PALETTE.blue }));

  return {
    visualFamily: "grav-astro",
    svgMarkup: svgWrap("X-ray attenuation mechanisms and exponential absorption diagram", defs, lines.join("\n")),
    rendererVersion: ALEVEL_CROSSBOARD_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const keplerXrayPlugin: DomainKindPlugin = {
  domain: "grav-astro",
  kind: "al-xb-kepler-xray-mechanisms",
  summary: "OCR-A 5.4/5.5 Kepler 1st & 2nd laws + Cosmological Principle and OCR-A 6.5 X-ray attenuation mechanisms.",
  requiredFields: keplerXrayFields,
  optionalFields: keplerXrayOptionalFields,
  physicalConstraints: [
    "kepler-cosmo: elliptical equal-area orbit r1 v1 = r2 v2, 0.10 <= e <= 0.65",
    "xray-mechanisms: I = I_0 exp(-mu x), photoelectric mu proportional to Z^3, pair threshold 1.022 MeV",
  ],
  probeSpecs: [
    {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 2.5,
      eccentricity: 0.4,
      perihelionSpeedKmS: 42.0,
    },
    {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "kepler-cosmo",
      semiMajorAu: 4.0,
      eccentricity: 0.5,
      perihelionSpeedKmS: 36.0,
    },
    {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 60,
      muCmInv: 0.35,
      thicknessCm: 4.0,
      atomicNumberHigh: 56,
      atomicNumberLow: 7,
    },
    {
      kind: "al-xb-kepler-xray-mechanisms",
      mode: "xray-mechanisms",
      photonEnergyKeV: 1500,
      muCmInv: 0.18,
      thicknessCm: 5.0,
      atomicNumberHigh: 53,
      atomicNumberLow: 7,
    },
  ],
  validate: validateKeplerXray,
  solve: solveKeplerXray,
  renderSvg: renderKeplerXraySvg,
};

/* ========================================================================== */
/*  Exports                                                                   */
/* ========================================================================== */

export const ALEVEL_CROSSBOARD_PLUGINS: readonly DomainKindPlugin[] = [
  dopplerBloodPlugin,
  stokesPlugin,
  momentum2dPlugin,
  linacBubblePlugin,
  sphericalCapPlugin,
  ledPlanckPlugin,
  stoppingSpringsPlugin,
  keplerXrayPlugin,
];

export const ALEVEL_CROSSBOARD_PLUGINS_BY_KIND: Readonly<
  Record<AlevelCrossboardScenarioKind, DomainKindPlugin>
> = Object.fromEntries(
  ALEVEL_CROSSBOARD_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Record<AlevelCrossboardScenarioKind, DomainKindPlugin>;
