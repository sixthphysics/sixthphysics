import type {
  DomainKindFieldSpec,
  DomainKindPlugin,
  DomainRenderOptions,
  DomainRenderOutput,
  DomainSolveOutput,
  DomainValidationResult,
} from "@/lib/bank-pipeline/domain-registry";
import type { VerifiedQuantityMap } from "@/lib/bank-pipeline/types";

export const IB_PARTIAL_COMPLETE_RENDERER_VERSION =
  "sixthphysics/ib-partial-complete-svg/1.0.0";

export const IB_G_MS2 = 9.8;
export const IB_SPEED_C = 3.0e8;
export const IB_G_CONST = 6.67e-11;
export const IB_PLANCK_H = 6.63e-34;
export const IB_ELEMENTARY_E = 1.6e-19;
export const IB_ATOMIC_MASS_U_MEV = 931.5;

export const IB_PARTIAL_COMPLETE_SCENARIO_KINDS = [
  "ib-a1-elevated-projectile-drag",
  "ib-a2-fbd-buoyancy-stokes-var",
  "ib-a3-sankey-fuel-energy-balance",
  "ib-b5-cells-solar-nonohmic",
  "ib-c1-shm-phase-angle-graphs",
  "ib-c2-wave-model-em-sound",
  "ib-c3-wavefronts-diffraction-multislit",
  "ib-c4-boundary-pipes-resonance-apps",
  "ib-d1-kepler-drag-launch-energetics",
  "ib-d4-induction-coil-entry-freq-self",
  "ib-e3-e4-nuclear-decay-fission-plant",
] as const;

export type IbPartialCompleteScenarioKind =
  (typeof IB_PARTIAL_COMPLETE_SCENARIO_KINDS)[number];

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
  return `${sign}${mant.toPrecision(sf)} × 10${toSup(exp)}`;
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

function svgSubText(
  x: number,
  y: number,
  base: string,
  sub: string,
  tail = "",
  opts: {
    size?: number;
    weight?: number | string;
    fill?: string;
    anchor?: "start" | "middle" | "end";
  } = {},
): string {
  const size = opts.size ?? 12;
  const subSize = Math.max(8, Math.round(size * 0.74));
  const weight = opts.weight ?? 600;
  const fill = opts.fill ?? PALETTE.ink;
  const anchor = opts.anchor ?? "start";
  const tailSpan = tail ? `<tspan dy="-3">${escapeXml(tail)}</tspan>` : "";
  return `<text x="${fc(x)}" y="${fc(y)}" font-family="${SVG_FONT_SANS}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeXml(base)}<tspan font-size="${subSize}" dy="3">${escapeXml(sub)}</tspan>${tailSpan}</text>`;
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

function zigzagVerticalSpring(
  x: number,
  yTop: number,
  yBot: number,
  coils: number,
  halfWidth: number,
): string {
  const lead = 10;
  const bodyTop = yTop + lead;
  const bodyBot = yBot - lead;
  const step = (bodyBot - bodyTop) / (coils * 2);
  const pts: [number, number][] = [
    [x, yTop],
    [x, bodyTop],
  ];
  for (let i = 0; i < coils * 2; i += 1) {
    const dir = i % 2 === 0 ? 1 : -1;
    pts.push([x + dir * halfWidth, bodyTop + (i + 0.5) * step]);
  }
  pts.push([x, bodyBot], [x, yBot]);
  return polylinePath(pts);
}

function zigzagHorizontalSpring(
  xLeft: number,
  xRight: number,
  y: number,
  coils: number,
  halfHeight: number,
): string {
  const lead = 10;
  const bodyLeft = xLeft + lead;
  const bodyRight = xRight - lead;
  const step = (bodyRight - bodyLeft) / (coils * 2);
  const pts: [number, number][] = [
    [xLeft, y],
    [bodyLeft, y],
  ];
  for (let i = 0; i < coils * 2; i += 1) {
    const dir = i % 2 === 0 ? -1 : 1;
    pts.push([bodyLeft + (i + 0.5) * step, y + dir * halfHeight]);
  }
  pts.push([bodyRight, y], [xRight, y]);
  return polylinePath(pts);
}

/* ========================================================================== */
/*  1. ib-a1-elevated-projectile-drag (mechanics, IB A.1 SL)                  */
/* ========================================================================== */

const a1ProjectileFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-a1-elevated-projectile-drag"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["elevated-projectile", "curved-vt-tangent", "drag-comparison"],
  },
];

const a1ProjectileOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "launchSpeedMs", type: "number", unit: "m s^-1", bounds: "4 <= u <= 45" },
  { name: "launchAngleDeg", type: "number", unit: "deg", bounds: "-60 <= theta <= 65" },
  { name: "cliffHeightM", type: "number", unit: "m", bounds: "5 <= h <= 120" },
  { name: "terminalSpeedMs", type: "number", unit: "m s^-1", bounds: "8 <= vT <= 60" },
  { name: "tauS", type: "number", unit: "s", bounds: "1.5 <= tau <= 12" },
  { name: "tangentTimeS", type: "number", unit: "s", bounds: "0.5 <= t0 <= 2*tau" },
  { name: "dragFactor", type: "number", bounds: "0.10 <= k <= 0.45" },
];

function validateA1Projectile(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-a1-elevated-projectile-drag") {
    issues.push('kind must be "ib-a1-elevated-projectile-drag"');
  }
  const mode = spec.mode;
  if (mode === "elevated-projectile") {
    if (!isPosNum(spec.launchSpeedMs) || spec.launchSpeedMs < 4 || spec.launchSpeedMs > 45) {
      issues.push("launchSpeedMs must lie within [4, 45] m s^-1");
    }
    if (!isFiniteNum(spec.launchAngleDeg) || spec.launchAngleDeg < -60 || spec.launchAngleDeg > 0) {
      issues.push("launchAngleDeg must lie within [-60, 0] deg for horizontal or downward elevated launch");
    }
    if (!isPosNum(spec.cliffHeightM) || spec.cliffHeightM < 5 || spec.cliffHeightM > 120) {
      issues.push("cliffHeightM must lie within [5, 120] m");
    }
  } else if (mode === "curved-vt-tangent") {
    if (!isPosNum(spec.terminalSpeedMs) || spec.terminalSpeedMs < 8 || spec.terminalSpeedMs > 60) {
      issues.push("terminalSpeedMs must lie within [8, 60] m s^-1");
    }
    if (!isPosNum(spec.tauS) || spec.tauS < 1.5 || spec.tauS > 12) {
      issues.push("tauS must lie within [1.5, 12] s");
    }
    if (
      !isPosNum(spec.tangentTimeS) ||
      !isPosNum(spec.tauS) ||
      spec.tangentTimeS < 0.5 ||
      spec.tangentTimeS > 2 * spec.tauS
    ) {
      issues.push("tangentTimeS must lie within [0.5, 2*tauS] s");
    }
  } else if (mode === "drag-comparison") {
    if (!isPosNum(spec.launchSpeedMs) || spec.launchSpeedMs < 10 || spec.launchSpeedMs > 45) {
      issues.push("launchSpeedMs must lie within [10, 45] m s^-1");
    }
    if (!isPosNum(spec.launchAngleDeg) || spec.launchAngleDeg < 25 || spec.launchAngleDeg > 65) {
      issues.push("launchAngleDeg must lie within [25, 65] deg");
    }
    if (!isPosNum(spec.dragFactor) || spec.dragFactor < 0.1 || spec.dragFactor > 0.45) {
      issues.push("dragFactor must lie within [0.10, 0.45]");
    }
  } else {
    issues.push('mode must be "elevated-projectile", "curved-vt-tangent", or "drag-comparison"');
  }
  return { valid: issues.length === 0, issues };
}

function solveA1Projectile(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "elevated-projectile" | "curved-vt-tangent" | "drag-comparison";
  const sharedAnchors: VerifiedQuantityMap = {
    asymmetricTrajectoryAnchor:
      "fluid resistance reduces the maximum height and horizontal range and produces an asymmetric path with a steeper descent",
    horizontalDecelAnchor:
      "fluid resistance opposes the instantaneous velocity so the horizontal velocity component decreases continuously throughout flight",
    apexAccelDragAnchor:
      "at the highest point vertical velocity is zero while horizontal velocity remains non-zero so resultant acceleration exceeds g and tilts opposite to horizontal motion",
    tangentGradientAnchor:
      "instantaneous acceleration on a curved velocity-time graph equals the gradient of the tangent drawn at that instant",
    terminalSpeedAnchor:
      "as speed rises fluid resistance increases until it balances weight so resultant force and acceleration fall to zero at terminal speed",
  };

  if (mode === "elevated-projectile") {
    const u = spec.launchSpeedMs as number;
    const thetaDeg = spec.launchAngleDeg as number;
    const h = spec.cliffHeightM as number;
    const downAngleRad = (Math.abs(thetaDeg) * Math.PI) / 180;
    const ux = u * Math.cos(downAngleRad);
    const uyDown = u * Math.sin(downAngleRad);
    const flightTimeS = (-uyDown + Math.sqrt(uyDown * uyDown + 2 * IB_G_MS2 * h)) / IB_G_MS2;
    const rangeM = ux * flightTimeS;
    const vyImpactDown = uyDown + IB_G_MS2 * flightTimeS;
    const impactSpeedMs = Math.sqrt(ux * ux + vyImpactDown * vyImpactDown);
    const impactAngleDeg = (Math.atan2(vyImpactDown, ux) * 180) / Math.PI;
    const horizOnlyTimeS = Math.sqrt((2 * h) / IB_G_MS2);

    return {
      solverId: "sixthphysics/ib-partial-complete/a1-elevated-projectile-drag/1.0.0",
      quantities: {
        ...sharedAnchors,
        launchSpeedMs: u,
        launchAngleDeg: thetaDeg,
        depressionAngleDeg: Math.abs(thetaDeg),
        cliffHeightM: h,
        uxMs: ux,
        uyDownMs: uyDown,
        flightTimeS,
        rangeM,
        vyImpactMs: vyImpactDown,
        impactSpeedMs,
        impactAngleDeg,
        horizOnlyTimeTrapS: horizOnlyTimeS,
        horizOnlyRangeTrapM: u * horizOnlyTimeS,
        vyOnlyImpactTrapMs: vyImpactDown,
        linearSumImpactTrapMs: ux + vyImpactDown,
      },
      publicNumbers: [u, Math.abs(thetaDeg), h],
    };
  }

  if (mode === "curved-vt-tangent") {
    const vT = spec.terminalSpeedMs as number;
    const tau = spec.tauS as number;
    const t0 = spec.tangentTimeS as number;
    const vAtT0 = vT * (1 - Math.exp(-t0 / tau));
    const instAccel = (vT / tau) * Math.exp(-t0 / tau);
    const avgAccel = vAtT0 / t0;
    const initAccel = vT / tau;
    const dispM = vT * (t0 - tau * (1 - Math.exp(-t0 / tau)));
    const tangentYIntercept = vAtT0 - instAccel * t0;

    return {
      solverId: "sixthphysics/ib-partial-complete/a1-elevated-projectile-drag/1.0.0",
      quantities: {
        ...sharedAnchors,
        terminalSpeedMs: vT,
        tauS: tau,
        tangentTimeS: t0,
        speedAtTangentMs: vAtT0,
        instAccelMs2: instAccel,
        avgAccel0ToT0Ms2: avgAccel,
        initialAccelMs2: initAccel,
        displacement0ToT0M: dispM,
        tangentInterceptMs: tangentYIntercept,
        chordTrapAccelMs2: avgAccel,
        ratioTrapAccelMs2: vT / t0,
        initAccelTrapMs2: initAccel,
      },
      publicNumbers: [vT, tau, t0, vAtT0, tangentYIntercept],
    };
  }

  const u = spec.launchSpeedMs as number;
  const thetaDeg = spec.launchAngleDeg as number;
  const rad = (thetaDeg * Math.PI) / 180;
  const ux = u * Math.cos(rad);
  const uy = u * Math.sin(rad);
  const tVac = (2 * uy) / IB_G_MS2;
  const hVac = (uy * uy) / (2 * IB_G_MS2);
  const rVac = ux * tVac;

  return {
    solverId: "sixthphysics/ib-partial-complete/a1-elevated-projectile-drag/1.0.0",
    quantities: {
      ...sharedAnchors,
      launchSpeedMs: u,
      launchAngleDeg: thetaDeg,
      uxMs: ux,
      uyMs: uy,
      vacuumFlightTimeS: tVac,
      vacuumApexHeightM: hVac,
      vacuumRangeM: rVac,
      halfTimeTrapS: uy / IB_G_MS2,
      noFactor2ApexTrapM: (uy * uy) / IB_G_MS2,
    },
    publicNumbers: [u, thetaDeg],
  };
}

function renderA1ProjectileSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "elevated-projectile" | "curved-vt-tangent" | "drag-comparison";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-a1-blue", PALETTE.blue),
    arrowMarkerDef("ib-a1-red", PALETTE.red),
    arrowMarkerDef("ib-a1-teal", PALETTE.teal),
    arrowMarkerDef("ib-a1-ink", PALETTE.ink),
  ].join("");
  const lines: string[] = [];

  if (mode === "elevated-projectile") {
    const u = spec.launchSpeedMs as number;
    const thetaDeg = spec.launchAngleDeg as number;
    const h = spec.cliffHeightM as number;
    const downDeg = Math.abs(thetaDeg);
    const downRad = (downDeg * Math.PI) / 180;
    const showU = !hidden.has("launchSpeedMs");
    const showH = !hidden.has("cliffHeightM");
    const showAng = !hidden.has("launchAngleDeg") && !hidden.has("depressionAngleDeg");

    lines.push(
      svgText(
        24,
        24,
        downDeg === 0
          ? "Horizontal Launch from an Elevated Platform (g = 9.8 m s⁻²)"
          : "Downward-Angled Launch from an Elevated Cliff (g = 9.8 m s⁻²)",
        { size: 13, weight: 700 },
      ),
    );
    // Cliff platform & sea/ground
    const cliffRight = 136;
    const cliffTop = 104;
    const groundY = 304;
    lines.push(
      `<rect x="24" y="${cliffTop}" width="${cliffRight - 24}" height="${groundY - cliffTop}" fill="${PALETTE.panelBg}" stroke="${PALETTE.ink}" stroke-width="1.8"/>`,
    );
    lines.push(
      `<line x1="24" y1="${groundY}" x2="430" y2="${groundY}" stroke="${PALETTE.ink}" stroke-width="2.2"/>`,
    );
    lines.push(
      `<rect x="${cliffRight}" y="${groundY}" width="${430 - cliffRight}" height="18" fill="${PALETTE.blueSoft}" opacity="0.5"/>`,
    );

    // Height dimension arrow
    lines.push(
      `<line x1="94" y1="${cliffTop + 4}" x2="94" y2="${groundY - 4}" stroke="${PALETTE.teal}" stroke-width="1.6" marker-start="url(#ib-a1-teal)" marker-end="url(#ib-a1-teal)"/>`,
    );
    const hLabel = showH ? `h = ${fmtSvgNum(h)} m` : "h";
    if (showH) {
      publicNumbers.push(h);
      publicLabels.push(hLabel);
    }
    lines.push(svgText(32, (cliffTop + groundY) / 2 + 4, hLabel, { size: 11.5, fill: PALETTE.teal, weight: 700 }));

    // Launch point & trajectory curve
    const ux = u * Math.cos(downRad);
    const uy = u * Math.sin(downRad);
    const tFlight = (-uy + Math.sqrt(uy * uy + 2 * IB_G_MS2 * h)) / IB_G_MS2;
    const rMax = ux * tFlight;
    const plotW = 248;
    const plotH = groundY - cliffTop;
    const trajPts: [number, number][] = [];
    for (let i = 0; i <= 36; i += 1) {
      const frac = i / 36;
      const t = frac * tFlight;
      const xPhys = ux * t;
      const yDownPhys = uy * t + 0.5 * IB_G_MS2 * t * t;
      trajPts.push([cliffRight + (xPhys / rMax) * plotW, cliffTop + (yDownPhys / h) * plotH]);
    }
    lines.push(
      `<path d="${polylinePath(trajPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.4" stroke-dasharray="6,4"/>`,
    );
    lines.push(`<circle cx="${cliffRight}" cy="${cliffTop}" r="5" fill="${PALETTE.blue}"/>`);
    lines.push(`<circle cx="${fc(cliffRight + plotW)}" cy="${groundY}" r="4.5" fill="${PALETTE.red}"/>`);

    // Initial velocity vector
    const vecLen = 68;
    const vxEnd = cliffRight + vecLen * Math.cos(downRad);
    const vyEnd = cliffTop + vecLen * Math.sin(downRad);
    lines.push(
      `<line x1="${cliffRight}" y1="${cliffTop}" x2="${fc(cliffRight + 80)}" y2="${cliffTop}" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="4,3"/>`,
    );
    lines.push(
      `<line x1="${cliffRight}" y1="${cliffTop}" x2="${fc(vxEnd)}" y2="${fc(vyEnd)}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#ib-a1-red)"/>`,
    );
    const uLbl = showU ? `u = ${fmtSvgNum(u)} m s⁻¹` : "u";
    if (showU) {
      publicNumbers.push(u);
      publicLabels.push(uLbl);
    }
    lines.push(svgText(vxEnd + 8, vyEnd - 8, uLbl, { size: 11.5, fill: PALETTE.red, weight: 700 }));

    if (downDeg > 0) {
      const angLbl = showAng ? `θ = ${fmtSvgNum(downDeg)}°` : "θ";
      if (showAng) {
        publicNumbers.push(downDeg);
        publicLabels.push(angLbl);
      }
      lines.push(svgText(cliffRight + 54, cliffTop + 18, angLbl, { size: 11, fill: PALETTE.ink, weight: 600 }));
    }

    // Horizontal range indicator (never leaks R!)
    lines.push(
      `<line x1="${cliffRight + 4}" y1="${groundY + 26}" x2="${fc(cliffRight + plotW - 4)}" y2="${groundY + 26}" stroke="${PALETTE.ink}" stroke-width="1.4" marker-start="url(#ib-a1-ink)" marker-end="url(#ib-a1-ink)"/>`,
    );
    lines.push(
      svgText(cliffRight + plotW / 2, groundY + 42, "Horizontal range R", {
        size: 11,
        fill: PALETTE.muted,
        anchor: "middle",
        weight: 600,
      }),
    );

    // Right info card
    lines.push(
      `<rect x="444" y="42" width="176" height="274" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`,
    );
    lines.push(svgText(458, 66, "Launch Parameters", { size: 12, weight: 700 }));
    lines.push(`<line x1="458" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    lines.push(svgText(458, 102, uLbl, { size: 11.5, fill: PALETTE.red, weight: 600 }));
    lines.push(svgText(458, 128, hLabel, { size: 11.5, fill: PALETTE.teal, weight: 600 }));
    lines.push(
      svgText(
        458,
        154,
        downDeg === 0
          ? "Angle: horizontal (0°)"
          : showAng
            ? `Below horizontal: ${fmtSvgNum(downDeg)}°`
            : "Below horizontal: θ",
        { size: 11, fill: PALETTE.ink, weight: 600 },
      ),
    );
    lines.push(svgText(458, 184, "g = 9.8 m s⁻²", { size: 11.5, fill: PALETTE.blue, weight: 700 }));
    publicNumbers.push(9.8);
    publicLabels.push("g = 9.8 m s⁻²");
    lines.push(svgText(458, 214, "Neglect fluid resistance", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(458, 234, "Parabolic vacuum path", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Elevated projectile launch trajectory diagram", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "curved-vt-tangent") {
    const vT = spec.terminalSpeedMs as number;
    const tau = spec.tauS as number;
    const t0 = spec.tangentTimeS as number;
    const vAtT0 = vT * (1 - Math.exp(-t0 / tau));
    const slope = (vT / tau) * Math.exp(-t0 / tau);
    const yInt = vAtT0 - slope * t0;

    const showVT = !hidden.has("terminalSpeedMs");
    const showT0 = !hidden.has("tangentTimeS");
    const showV0 = !hidden.has("speedAtTangentMs");
    const showYInt = !hidden.has("tangentInterceptMs");

    lines.push(
      svgText(24, 24, "Non-Uniform Acceleration: Curved Velocity–Time Graph and Tangent", {
        size: 13,
        weight: 700,
      }),
    );

    const x0 = 76;
    const y0 = 304;
    const pw = 340;
    const ph = 240;
    const tMax = tau * 3.5;
    const vMax = vT * 1.15;

    // Grid
    for (let i = 1; i <= 5; i += 1) {
      const gx = x0 + (pw * i) / 5;
      const gy = y0 - (ph * i) / 5;
      lines.push(`<line x1="${fc(gx)}" y1="${y0 - ph}" x2="${fc(gx)}" y2="${y0}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      lines.push(`<line x1="${x0}" y1="${fc(gy)}" x2="${x0 + pw}" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    }
    // Axes
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0 + pw + 10}" y2="${y0}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-a1-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 10}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-a1-ink)"/>`);
    lines.push(svgText(x0 + pw / 2, 344, "Time t (s)", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(
      svgText(26, y0 - ph / 2, "Velocity v (m s⁻¹)", {
        size: 11.5,
        weight: 600,
        anchor: "middle",
        rotate: `rotate(-90 26 ${fc(y0 - ph / 2)})`,
      }),
    );

    // Terminal velocity asymptote
    const yVT = y0 - (vT / vMax) * ph;
    lines.push(`<line x1="${x0}" y1="${fc(yVT)}" x2="${x0 + pw}" y2="${fc(yVT)}" stroke="${PALETTE.teal}" stroke-width="1.5" stroke-dasharray="6,4"/>`);
    const vtLbl = showVT ? `vT = ${fmtSvgNum(vT)} m s⁻¹` : "Terminal velocity";
    if (showVT) {
      publicNumbers.push(vT);
      publicLabels.push(vtLbl);
    }
    lines.push(svgText(x0 + pw - 6, yVT - 7, vtLbl, { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "end" }));

    // Curved v(t)
    const curvePts: [number, number][] = [];
    for (let i = 0; i <= 50; i += 1) {
      const t = (tMax * i) / 50;
      const v = vT * (1 - Math.exp(-t / tau));
      curvePts.push([x0 + (t / tMax) * pw, y0 - (v / vMax) * ph]);
    }
    lines.push(`<path d="${polylinePath(curvePts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`);

    // Tangent line from t = 0 to tEnd
    const tEnd = Math.min(tMax, (vMax - yInt) / Math.max(slope, 1e-6));
    const vEnd = yInt + slope * tEnd;
    lines.push(
      `<line x1="${fc(x0)}" y1="${fc(y0 - (yInt / vMax) * ph)}" x2="${fc(x0 + (tEnd / tMax) * pw)}" y2="${fc(y0 - (vEnd / vMax) * ph)}" stroke="${PALETTE.red}" stroke-width="2" stroke-dasharray="5,3"/>`,
    );

    const px = x0 + (t0 / tMax) * pw;
    const py = y0 - (vAtT0 / vMax) * ph;
    lines.push(`<line x1="${fc(px)}" y1="${fc(py)}" x2="${fc(px)}" y2="${y0}" stroke="${PALETTE.muted}" stroke-width="1.2" stroke-dasharray="3,3"/>`);
    lines.push(`<line x1="${x0}" y1="${fc(py)}" x2="${fc(px)}" y2="${fc(py)}" stroke="${PALETTE.muted}" stroke-width="1.2" stroke-dasharray="3,3"/>`);
    lines.push(`<circle cx="${fc(px)}" cy="${fc(py)}" r="5" fill="${PALETTE.red}" stroke="#ffffff" stroke-width="1.5"/>`);
    lines.push(svgText(px + 8, py + 14, "P", { size: 11.5, fill: PALETTE.red, weight: 700 }));

    // Right info card
    lines.push(`<rect x="438" y="44" width="182" height="270" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`);
    lines.push(svgText(452, 68, "Tangent Point P", { size: 12, weight: 700 }));
    lines.push(`<line x1="452" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    if (showT0) {
      const s = `Time t = ${fmtSvgNum(t0)} s`;
      publicNumbers.push(t0);
      publicLabels.push(s);
      lines.push(svgText(452, 104, s, { size: 11.5, weight: 600 }));
    }
    if (showV0) {
      const s = `Velocity v = ${fmtSvgNum(vAtT0)} m s⁻¹`;
      publicNumbers.push(vAtT0);
      publicLabels.push(s);
      lines.push(svgText(452, 132, s, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
    }
    if (showYInt) {
      const s = `v-intercept = ${fmtSvgNum(yInt)} m s⁻¹`;
      publicNumbers.push(yInt);
      publicLabels.push(s);
      lines.push(svgText(452, 160, s, { size: 11, fill: PALETTE.red, weight: 600 }));
    }
    lines.push(svgText(452, 194, "Dashed red: tangent at P", { size: 10.5, fill: PALETTE.red }));
    lines.push(svgText(452, 214, "Gradient decreases with t", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(452, 234, "as fluid drag builds up", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Curved velocity-time graph with instantaneous tangent line", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // drag-comparison
  const u = spec.launchSpeedMs as number;
  const thetaDeg = spec.launchAngleDeg as number;
  const dragK = spec.dragFactor as number;
  const rad = (thetaDeg * Math.PI) / 180;
  const showU = !hidden.has("launchSpeedMs");
  const showAng = !hidden.has("launchAngleDeg");

  lines.push(
    svgText(24, 24, "Projectile Trajectories: Vacuum Parabolic Path vs Fluid Resistance", {
      size: 13,
      weight: 700,
    }),
  );

  const x0 = 64;
  const y0 = 304;
  const pw = 360;
  const ph = 230;
  lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0 + pw + 12}" y2="${y0}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-a1-ink)"/>`);
  lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 12}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-a1-ink)"/>`);
  lines.push(svgText(x0 + pw / 2, 342, "Horizontal displacement x", { size: 11.5, weight: 600, anchor: "middle" }));
  lines.push(
    svgText(24, y0 - ph / 2, "Vertical height y", {
      size: 11.5,
      weight: 600,
      anchor: "middle",
      rotate: `rotate(-90 24 ${fc(y0 - ph / 2)})`,
    }),
  );

  // Vacuum parabola (normalized)
  const vacPts: [number, number][] = [];
  for (let i = 0; i <= 48; i += 1) {
    const f = i / 48;
    const xn = f;
    const yn = 4 * f * (1 - f);
    vacPts.push([x0 + xn * (pw * 0.92), y0 - yn * (ph * 0.88)]);
  }
  lines.push(`<path d="${polylinePath(vacPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.4" stroke-dasharray="7,4"/>`);

  // Asymmetric drag trajectory via simple Euler integration (linear drag model)
  const ux0 = u * Math.cos(rad);
  const uy0 = u * Math.sin(rad);
  const tVac = (2 * uy0) / IB_G_MS2;
  const rVac = ux0 * tVac;
  const hVac = (uy0 * uy0) / (2 * IB_G_MS2);
  const gamma = (dragK * 2.4) / Math.max(tVac, 0.5);
  let sx = 0;
  let sy = 0;
  let vx = ux0;
  let vy = uy0;
  const dt = tVac / 240;
  const dragPts: [number, number][] = [[x0, y0]];
  for (let step = 0; step < 300; step += 1) {
    const ax = -gamma * vx;
    const ay = -IB_G_MS2 - gamma * vy;
    vx += ax * dt;
    vy += ay * dt;
    sx += vx * dt;
    sy += vy * dt;
    if (sy < 0) {
      dragPts.push([x0 + (sx / rVac) * (pw * 0.92), y0]);
      break;
    }
    if (step % 4 === 0) {
      dragPts.push([x0 + (sx / rVac) * (pw * 0.92), y0 - (sy / hVac) * (ph * 0.88)]);
    }
  }
  lines.push(`<path d="${polylinePath(dragPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.6"/>`);

  // Launch vector
  const vLen = 58;
  lines.push(
    `<line x1="${x0}" y1="${y0}" x2="${fc(x0 + vLen * Math.cos(rad))}" y2="${fc(y0 - vLen * Math.sin(rad))}" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#ib-a1-teal)"/>`,
  );

  // Legend panel
  lines.push(`<rect x="444" y="44" width="176" height="270" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.3"/>`);
  lines.push(svgText(458, 68, "Trajectory Comparison", { size: 12, weight: 700 }));
  lines.push(`<line x1="458" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(`<line x1="458" y1="104" x2="492" y2="104" stroke="${PALETTE.blue}" stroke-width="2.4" stroke-dasharray="6,3"/>`);
  lines.push(svgText(498, 108, "No fluid drag", { size: 11, fill: PALETTE.blue, weight: 600 }));
  lines.push(`<line x1="458" y1="132" x2="492" y2="132" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
  lines.push(svgText(498, 136, "With fluid drag", { size: 11, fill: PALETTE.red, weight: 600 }));

  if (showU) {
    const lbl = `u = ${fmtSvgNum(u)} m s⁻¹`;
    publicNumbers.push(u);
    publicLabels.push(lbl);
    lines.push(svgText(458, 174, lbl, { size: 11.5, fill: PALETTE.teal, weight: 700 }));
  }
  if (showAng) {
    const lbl = `Launch angle θ = ${fmtSvgNum(thetaDeg)}°`;
    publicNumbers.push(thetaDeg);
    publicLabels.push(lbl);
    lines.push(svgText(458, 200, lbl, { size: 11, fill: PALETTE.ink, weight: 600 }));
  }
  lines.push(svgText(458, 232, "g = 9.8 m s⁻²", { size: 11, fill: PALETTE.muted, weight: 600 }));
  publicNumbers.push(9.8);
  publicLabels.push("g = 9.8 m s⁻²");
  lines.push(svgText(458, 256, "Same initial velocity u", { size: 10.5, fill: PALETTE.muted }));

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("Vacuum parabolic trajectory compared with asymmetric fluid drag trajectory", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const a1ProjectilePlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "ib-a1-elevated-projectile-drag",
  summary:
    "IB Physics 2025 A.1 horizontal and downward elevated projectiles at g = 9.8 m s^-2, curved non-uniform v-t tangent acceleration, and qualitative fluid-resistance trajectory comparison.",
  requiredFields: a1ProjectileFields,
  optionalFields: a1ProjectileOptionalFields,
  physicalConstraints: [
    "g = 9.8 m s^-2 (IB Data Booklet)",
    "elevated-projectile: launchAngleDeg in [-60, 0] deg, cliffHeightM in [5, 120] m",
    "curved-vt-tangent: v(t) = vT(1 - exp(-t/tau)), instantaneous a = dv/dt",
    "drag-comparison: vacuum parabola vs asymmetric drag trajectory",
  ],
  probeSpecs: [
    {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "elevated-projectile",
      launchSpeedMs: 18,
      launchAngleDeg: 0,
      cliffHeightM: 44.1,
    },
    {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "elevated-projectile",
      launchSpeedMs: 20,
      launchAngleDeg: -30,
      cliffHeightM: 35,
    },
    {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "curved-vt-tangent",
      terminalSpeedMs: 36,
      tauS: 4.0,
      tangentTimeS: 2.5,
    },
    {
      kind: "ib-a1-elevated-projectile-drag",
      mode: "drag-comparison",
      launchSpeedMs: 25,
      launchAngleDeg: 45,
      dragFactor: 0.25,
    },
  ],
  validate: validateA1Projectile,
  solve: solveA1Projectile,
  renderSvg: renderA1ProjectileSvg,
};

/* ========================================================================== */
/*  2. ib-a2-fbd-buoyancy-stokes-var (mechanics, IB A.2 SL)                   */
/* ========================================================================== */

const a2FbdFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-a2-fbd-buoyancy-stokes-var"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["fbd-equilibrium", "buoyancy-stokes", "variable-mass-recoil"],
  },
];

const a2FbdOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "massKg", type: "number", unit: "kg", bounds: "1 <= m <= 40" },
  { name: "angleLeftDeg", type: "number", unit: "deg", bounds: "20 <= alpha <= 70" },
  { name: "angleRightDeg", type: "number", unit: "deg", bounds: "20 <= beta <= 70" },
  { name: "radiusMm", type: "number", unit: "mm", bounds: "0.8 <= r <= 5.0" },
  { name: "sphereDensityKgM3", type: "number", unit: "kg m^-3", bounds: "2200 <= rhoS <= 11500" },
  { name: "fluidDensityKgM3", type: "number", unit: "kg m^-3", bounds: "800 <= rhoF <= 1500" },
  { name: "viscosityPaS", type: "number", unit: "Pa s", bounds: "0.1 <= eta <= 2.5" },
  { name: "sphereSpeedMs", type: "number", unit: "m s^-1", bounds: "0.01 <= v <= 1.2" },
  { name: "subCase", type: "string", enumValues: ["water-jet", "recoil-explosion"] },
  { name: "massRateKgS", type: "number", unit: "kg s^-1", bounds: "0.5 <= dmDt <= 25" },
  { name: "jetSpeedMs", type: "number", unit: "m s^-1", bounds: "4 <= vJet <= 35" },
  { name: "massAKg", type: "number", unit: "kg", bounds: "0.5 <= mA <= 10" },
  { name: "massBKg", type: "number", unit: "kg", bounds: "0.5 <= mB <= 15" },
  { name: "speedAMs", type: "number", unit: "m s^-1", bounds: "1 <= vA <= 20" },
];

function validateA2Fbd(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-a2-fbd-buoyancy-stokes-var") {
    issues.push('kind must be "ib-a2-fbd-buoyancy-stokes-var"');
  }
  const mode = spec.mode;
  if (mode === "fbd-equilibrium") {
    if (!isPosNum(spec.massKg) || spec.massKg < 1 || spec.massKg > 40) {
      issues.push("massKg must lie within [1, 40] kg");
    }
    if (!isPosNum(spec.angleLeftDeg) || spec.angleLeftDeg < 20 || spec.angleLeftDeg > 70) {
      issues.push("angleLeftDeg must lie within [20, 70] deg");
    }
    if (!isPosNum(spec.angleRightDeg) || spec.angleRightDeg < 20 || spec.angleRightDeg > 70) {
      issues.push("angleRightDeg must lie within [20, 70] deg");
    }
  } else if (mode === "buoyancy-stokes") {
    if (!isPosNum(spec.radiusMm) || spec.radiusMm < 0.8 || spec.radiusMm > 5.0) {
      issues.push("radiusMm must lie within [0.8, 5.0] mm");
    }
    if (!isPosNum(spec.sphereDensityKgM3) || spec.sphereDensityKgM3 < 2200 || spec.sphereDensityKgM3 > 11500) {
      issues.push("sphereDensityKgM3 must lie within [2200, 11500] kg m^-3");
    }
    if (!isPosNum(spec.fluidDensityKgM3) || spec.fluidDensityKgM3 < 800 || spec.fluidDensityKgM3 > 1500) {
      issues.push("fluidDensityKgM3 must lie within [800, 1500] kg m^-3");
    }
    if (
      isPosNum(spec.sphereDensityKgM3) &&
      isPosNum(spec.fluidDensityKgM3) &&
      spec.sphereDensityKgM3 <= spec.fluidDensityKgM3
    ) {
      issues.push("sphereDensityKgM3 must strictly exceed fluidDensityKgM3");
    }
    if (!isPosNum(spec.viscosityPaS) || spec.viscosityPaS < 0.1 || spec.viscosityPaS > 2.5) {
      issues.push("viscosityPaS must lie within [0.1, 2.5] Pa s");
    }
    if (!isPosNum(spec.sphereSpeedMs) || spec.sphereSpeedMs < 0.01 || spec.sphereSpeedMs > 1.2) {
      issues.push("sphereSpeedMs must lie within [0.01, 1.2] m s^-1");
    }
  } else if (mode === "variable-mass-recoil") {
    if (spec.subCase === "water-jet") {
      if (!isPosNum(spec.massRateKgS) || spec.massRateKgS < 0.5 || spec.massRateKgS > 25) {
        issues.push("massRateKgS must lie within [0.5, 25] kg s^-1");
      }
      if (!isPosNum(spec.jetSpeedMs) || spec.jetSpeedMs < 4 || spec.jetSpeedMs > 35) {
        issues.push("jetSpeedMs must lie within [4, 35] m s^-1");
      }
    } else if (spec.subCase === "recoil-explosion") {
      if (!isPosNum(spec.massAKg) || spec.massAKg < 0.5 || spec.massAKg > 10) {
        issues.push("massAKg must lie within [0.5, 10] kg");
      }
      if (!isPosNum(spec.massBKg) || spec.massBKg < 0.5 || spec.massBKg > 15) {
        issues.push("massBKg must lie within [0.5, 15] kg");
      }
      if (!isPosNum(spec.speedAMs) || spec.speedAMs < 1 || spec.speedAMs > 20) {
        issues.push("speedAMs must lie within [1, 20] m s^-1");
      }
    } else {
      issues.push('subCase must be "water-jet" or "recoil-explosion"');
    }
  } else {
    issues.push('mode must be "fbd-equilibrium", "buoyancy-stokes", or "variable-mass-recoil"');
  }
  return { valid: issues.length === 0, issues };
}

function solveA2Fbd(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "fbd-equilibrium" | "buoyancy-stokes" | "variable-mass-recoil";
  const sharedAnchors: VerifiedQuantityMap = {
    newtonThirdLawPairAnchor:
      "a Newton third-law force pair consists of two forces of the same type equal in magnitude and opposite in direction acting on two different bodies",
    translationalEquilibriumAnchor:
      "for a body in translational equilibrium the resultant force is zero so perpendicular force components balance in every direction",
    stokesBuoyancyTerminalAnchor:
      "at terminal velocity upward buoyancy Fb and upward viscous drag Fd balance downward gravitational weight Fg so acceleration is zero",
    variableMassLawAnchor:
      "Newton second law in the form resultant force equals rate of change of momentum applies directly to systems whose mass is changing",
    explosionEnergyAnchor:
      "in an isolated one-dimensional explosion from rest total linear momentum remains zero while kinetic energy is shared inversely with fragment mass",
  };

  if (mode === "fbd-equilibrium") {
    const m = spec.massKg as number;
    const aDeg = spec.angleLeftDeg as number;
    const bDeg = spec.angleRightDeg as number;
    const aRad = (aDeg * Math.PI) / 180;
    const bRad = (bDeg * Math.PI) / 180;
    const weightN = m * IB_G_MS2;
    const denom = Math.sin(aRad + bRad);
    const t1 = (weightN * Math.cos(bRad)) / denom;
    const t2 = (weightN * Math.cos(aRad)) / denom;
    const horizComp = t1 * Math.cos(aRad);

    return {
      solverId: "sixthphysics/ib-partial-complete/a2-fbd-buoyancy-stokes-var/1.0.0",
      quantities: {
        ...sharedAnchors,
        massKg: m,
        angleLeftDeg: aDeg,
        angleRightDeg: bDeg,
        weightFgN: weightN,
        tension1N: t1,
        tension2N: t2,
        horizontalComponentN: horizComp,
        halfWeightTrapN: weightN / 2,
        sinSwapTrapT1N: weightN / Math.sin(aRad),
        cosSwapTrapT1N: (weightN * Math.sin(bRad)) / denom,
      },
      publicNumbers: [m, aDeg, bDeg],
    };
  }

  if (mode === "buoyancy-stokes") {
    const rMm = spec.radiusMm as number;
    const rM = rMm * 1e-3;
    const rhoS = spec.sphereDensityKgM3 as number;
    const rhoF = spec.fluidDensityKgM3 as number;
    const eta = spec.viscosityPaS as number;
    const v = spec.sphereSpeedMs as number;
    const vol = (4 / 3) * Math.PI * rM ** 3;
    const fgN = rhoS * vol * IB_G_MS2;
    const fbN = rhoF * vol * IB_G_MS2;
    const fdN = 6 * Math.PI * eta * rM * v;
    const vTerm = (2 * rM * rM * (rhoS - rhoF) * IB_G_MS2) / (9 * eta);
    const initAccel = IB_G_MS2 * (1 - rhoF / rhoS);

    return {
      solverId: "sixthphysics/ib-partial-complete/a2-fbd-buoyancy-stokes-var/1.0.0",
      quantities: {
        ...sharedAnchors,
        radiusMm: rMm,
        sphereDensityKgM3: rhoS,
        fluidDensityKgM3: rhoF,
        viscosityPaS: eta,
        sphereSpeedMs: v,
        volumeM3: vol,
        weightFgN: fgN,
        weightFgMN: fgN * 1000,
        buoyancyFbN: fbN,
        buoyancyFbMN: fbN * 1000,
        dragFdN: fdN,
        dragFdMN: fdN * 1000,
        terminalSpeedMs: vTerm,
        terminalSpeedMmS: vTerm * 1000,
        initialAccelMs2: initAccel,
        noBuoyancyTrapVTermMs: (2 * rM * rM * rhoS * IB_G_MS2) / (9 * eta),
        noBuoyancyTrapVTermMmS: ((2 * rM * rM * rhoS * IB_G_MS2) / (9 * eta)) * 1000,
        diameterTrapVTermMmS: vTerm * 4000,
      },
      publicNumbers: [rMm, rhoS, rhoF, eta, v],
    };
  }

  const subCase = spec.subCase as "water-jet" | "recoil-explosion";
  if (subCase === "water-jet") {
    const dmDt = spec.massRateKgS as number;
    const vJet = spec.jetSpeedMs as number;
    const forceWallN = dmDt * vJet;
    const reboundForceN = 2 * dmDt * vJet;
    const jetPowerW = 0.5 * dmDt * vJet * vJet;

    return {
      solverId: "sixthphysics/ib-partial-complete/a2-fbd-buoyancy-stokes-var/1.0.0",
      quantities: {
        ...sharedAnchors,
        massRateKgS: dmDt,
        jetSpeedMs: vJet,
        forceWallN,
        reboundForceN,
        jetPowerW,
        halfForceTrapN: 0.5 * forceWallN,
        squaredTrapN: dmDt * vJet * vJet,
      },
      publicNumbers: [dmDt, vJet],
    };
  }

  const mA = spec.massAKg as number;
  const mB = spec.massBKg as number;
  const vA = spec.speedAMs as number;
  const vB = (mA * vA) / mB;
  const pMag = mA * vA;
  const keA = 0.5 * mA * vA * vA;
  const keB = 0.5 * mB * vB * vB;
  const totalKe = keA + keB;

  return {
    solverId: "sixthphysics/ib-partial-complete/a2-fbd-buoyancy-stokes-var/1.0.0",
    quantities: {
      ...sharedAnchors,
      massAKg: mA,
      massBKg: mB,
      speedAMs: vA,
      speedBMs: vB,
      momentumMagNs: pMag,
      keAJ: keA,
      keBJ: keB,
      totalKeReleasedJ: totalKe,
      keRatioAOverB: mB / mA,
      invertedMassTrapVBM: (mB * vA) / mA,
      singleFragTrapKeJ: keA,
    },
    publicNumbers: [mA, mB, vA],
  };
}

function renderA2FbdSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "fbd-equilibrium" | "buoyancy-stokes" | "variable-mass-recoil";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-a2-blue", PALETTE.blue),
    arrowMarkerDef("ib-a2-red", PALETTE.red),
    arrowMarkerDef("ib-a2-teal", PALETTE.teal),
    arrowMarkerDef("ib-a2-amber", PALETTE.amber),
  ].join("");
  const lines: string[] = [];

  if (mode === "fbd-equilibrium") {
    const m = spec.massKg as number;
    const aDeg = spec.angleLeftDeg as number;
    const bDeg = spec.angleRightDeg as number;
    const showM = !hidden.has("massKg");
    const showA = !hidden.has("angleLeftDeg");
    const showB = !hidden.has("angleRightDeg");

    lines.push(
      svgText(24, 24, "Translational Equilibrium (ΣF = 0) and Scaled Free-Body Diagram", {
        size: 13,
        weight: 700,
      }),
    );

    // Left: physical ceiling setup
    lines.push(`<rect x="24" y="42" width="320" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(`<line x1="44" y1="74" x2="324" y2="74" stroke="${PALETTE.ink}" stroke-width="3.2"/>`);
    const knotX = 184;
    const knotY = 178;
    const aRad = (aDeg * Math.PI) / 180;
    const bRad = (bDeg * Math.PI) / 180;
    const leftTopX = Math.max(52, knotX - (knotY - 74) / Math.tan(aRad));
    const rightTopX = Math.min(316, knotX + (knotY - 74) / Math.tan(bRad));

    lines.push(`<line x1="${fc(leftTopX)}" y1="74" x2="${knotX}" y2="${knotY}" stroke="${PALETTE.blue}" stroke-width="2.4"/>`);
    lines.push(`<line x1="${fc(rightTopX)}" y1="74" x2="${knotX}" y2="${knotY}" stroke="${PALETTE.teal}" stroke-width="2.4"/>`);
    lines.push(`<line x1="${knotX}" y1="${knotY}" x2="${knotX}" y2="236" stroke="${PALETTE.ink}" stroke-width="2.2"/>`);
    lines.push(`<circle cx="${knotX}" cy="${knotY}" r="4.5" fill="${PALETTE.ink}"/>`);
    lines.push(`<rect x="${knotX - 28}" y="236" width="56" height="44" rx="6" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2"/>`);
    const mLbl = showM ? `${fmtSvgNum(m)} kg` : "m";
    if (showM) {
      publicNumbers.push(m);
      publicLabels.push(mLbl);
    }
    lines.push(svgText(knotX, 263, mLbl, { size: 12, weight: 700, fill: PALETTE.amber, anchor: "middle" }));

    const aLbl = showA ? `${fmtSvgNum(aDeg)}°` : "α";
    const bLbl = showB ? `${fmtSvgNum(bDeg)}°` : "β";
    if (showA) {
      publicNumbers.push(aDeg);
      publicLabels.push(aLbl);
    }
    if (showB) {
      publicNumbers.push(bDeg);
      publicLabels.push(bLbl);
    }
    lines.push(svgText(leftTopX + 26, 94, aLbl, { size: 11, fill: PALETTE.blue, weight: 700 }));
    lines.push(svgText(rightTopX - 26, 94, bLbl, { size: 11, fill: PALETTE.teal, weight: 700, anchor: "end" }));
    lines.push(svgText(184, 316, "g = 9.8 m s⁻²", { size: 11, fill: PALETTE.muted, anchor: "middle", weight: 600 }));
    publicNumbers.push(9.8);
    publicLabels.push("g = 9.8 m s⁻²");

    // Right: Free-Body Diagram at knot
    lines.push(`<rect x="364" y="42" width="252" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(490, 68, "Free-Body Diagram (3 Forces)", { size: 12, weight: 700, anchor: "middle" }));
    const fx = 490;
    const fy = 190;
    lines.push(`<line x1="388" y1="${fy}" x2="592" y2="${fy}" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
    lines.push(`<line x1="${fx}" y1="92" x2="${fx}" y2="306" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`);

    const wLen = 96;
    const denom = Math.sin(aRad + bRad);
    const t1Len = Math.min(108, (wLen * Math.cos(bRad)) / denom);
    const t2Len = Math.min(108, (wLen * Math.cos(aRad)) / denom);
    lines.push(
      `<line x1="${fx}" y1="${fy}" x2="${fc(fx - t1Len * Math.cos(aRad))}" y2="${fc(fy - t1Len * Math.sin(aRad))}" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#ib-a2-blue)"/>`,
    );
    lines.push(
      `<line x1="${fx}" y1="${fy}" x2="${fc(fx + t2Len * Math.cos(bRad))}" y2="${fc(fy - t2Len * Math.sin(bRad))}" stroke="${PALETTE.teal}" stroke-width="2.6" marker-end="url(#ib-a2-teal)"/>`,
    );
    lines.push(
      `<line x1="${fx}" y1="${fy}" x2="${fx}" y2="${fy + wLen}" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#ib-a2-red)"/>`,
    );
    lines.push(`<circle cx="${fx}" cy="${fy}" r="5" fill="${PALETTE.ink}"/>`);

    lines.push(svgSubText(fx - t1Len * Math.cos(aRad) - 10, fy - t1Len * Math.sin(aRad) - 6, "T", "1", "", { size: 12.5, fill: PALETTE.blue, anchor: "end" }));
    lines.push(svgSubText(fx + t2Len * Math.cos(bRad) + 10, fy - t2Len * Math.sin(bRad) - 6, "T", "2", "", { size: 12.5, fill: PALETTE.teal, anchor: "start" }));
    lines.push(svgSubText(fx + 10, fy + wLen - 12, "F", "g", " = mg", { size: 12, fill: PALETTE.red }));

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Three-force suspended mass translational equilibrium and free-body diagram", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "buoyancy-stokes") {
    const rMm = spec.radiusMm as number;
    const rhoS = spec.sphereDensityKgM3 as number;
    const rhoF = spec.fluidDensityKgM3 as number;
    const eta = spec.viscosityPaS as number;
    const showR = !hidden.has("radiusMm");
    const showRhoS = !hidden.has("sphereDensityKgM3");
    const showRhoF = !hidden.has("fluidDensityKgM3");
    const showEta = !hidden.has("viscosityPaS");

    lines.push(
      svgText(24, 24, "Falling Sphere in a Viscous Fluid: Buoyancy and Stokes Drag", {
        size: 13,
        weight: 700,
      }),
    );

    // Cylinder + fluid column
    lines.push(`<rect x="30" y="42" width="290" height="294" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(`<rect x="116" y="78" width="116" height="236" fill="${PALETTE.blueSoft}" opacity="0.55" stroke="${PALETTE.blue}" stroke-width="1.6"/>`);
    lines.push(`<polyline points="116,58 116,314 232,314 232,58" fill="none" stroke="${PALETTE.ink}" stroke-width="2.2"/>`);

    const sx = 174;
    const sy = 196;
    lines.push(`<circle cx="${sx}" cy="${sy}" r="17" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="2"/>`);
    // IB symbols: F_g down, F_b up, F_d up
    lines.push(`<line x1="${sx}" y1="${sy + 17}" x2="${sx}" y2="${sy + 82}" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#ib-a2-red)"/>`);
    lines.push(svgSubText(sx + 10, sy + 64, "F", "g", "", { size: 12.5, fill: PALETTE.red }));

    lines.push(`<line x1="${sx - 9}" y1="${sy - 17}" x2="${sx - 9}" y2="${sy - 74}" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#ib-a2-blue)"/>`);
    lines.push(svgSubText(sx - 28, sy - 58, "F", "d", "", { size: 12.5, fill: PALETTE.blue, anchor: "end" }));

    lines.push(`<line x1="${sx + 9}" y1="${sy - 17}" x2="${sx + 9}" y2="${sy - 56}" stroke="${PALETTE.teal}" stroke-width="2.4" marker-end="url(#ib-a2-teal)"/>`);
    lines.push(svgSubText(sx + 18, sy - 44, "F", "b", "", { size: 12.5, fill: PALETTE.teal }));

    lines.push(svgSubText(44, 294, "F", "b", " = ρVg", { size: 10.5, fill: PALETTE.teal }));
    lines.push(svgSubText(44, 314, "F", "d", " = 6πηrv", { size: 10.5, fill: PALETTE.blue }));
    publicLabels.push("Fb = ρVg", "Fd = 6πηrv");

    // Right data panel
    lines.push(`<rect x="342" y="42" width="274" height="294" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(358, 68, "Sphere & Fluid Data (g = 9.8 m s⁻²)", { size: 12, weight: 700 }));
    publicNumbers.push(9.8);
    publicLabels.push("g = 9.8 m s⁻²");
    lines.push(`<line x1="358" y1="78" x2="600" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);

    let py = 108;
    const row = (txt: string, n?: number, col: string = PALETTE.ink) => {
      lines.push(svgText(358, py, txt, { size: 11.5, fill: col, weight: 600 }));
      if (n !== undefined) publicNumbers.push(n);
      publicLabels.push(txt);
      py += 30;
    };
    row(showR ? `Sphere radius r = ${fmtSvgNum(rMm)} mm` : "Sphere radius r", showR ? rMm : undefined);
    row(showRhoS ? `Sphere density ρs = ${fmtSvgNum(rhoS)} kg m⁻³` : "Sphere density ρs", showRhoS ? rhoS : undefined, PALETTE.red);
    row(showRhoF ? `Fluid density ρf = ${fmtSvgNum(rhoF)} kg m⁻³` : "Fluid density ρf", showRhoF ? rhoF : undefined, PALETTE.teal);
    row(showEta ? `Viscosity η = ${fmtSvgNum(eta)} Pa s` : "Fluid viscosity η", showEta ? eta : undefined, PALETTE.blue);
    lines.push(svgText(358, py + 12, "Smooth small sphere in laminar flow", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(358, py + 32, "Terminal state: Fb + Fd = Fg", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Falling sphere buoyancy Fb and Stokes viscous drag Fd free-body diagram", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // variable-mass-recoil
  const subCase = spec.subCase as "water-jet" | "recoil-explosion";
  if (subCase === "water-jet") {
    const dmDt = spec.massRateKgS as number;
    const vJet = spec.jetSpeedMs as number;
    const showRate = !hidden.has("massRateKgS");
    const showV = !hidden.has("jetSpeedMs");

    lines.push(
      svgText(24, 24, "Variable-Mass Momentum Transfer: Horizontal Water Jet on Vertical Wall", {
        size: 13,
        weight: 700,
      }),
    );
    lines.push(`<rect x="24" y="44" width="386" height="288" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    // Nozzle
    lines.push(`<polygon points="48,162 118,174 118,204 48,216" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="2"/>`);
    // Water stream
    lines.push(`<rect x="118" y="176" width="214" height="26" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`);
    lines.push(`<line x1="146" y1="189" x2="278" y2="189" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#ib-a2-blue)"/>`);
    // Vertical wall & downward splash
    lines.push(`<rect x="332" y="88" width="26" height="206" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="2"/>`);
    lines.push(`<path d="M 332,202 Q 320,236 314,284" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2" stroke-dasharray="4,3"/>`);
    lines.push(`<path d="M 332,176 Q 320,142 314,104" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2" stroke-dasharray="4,3"/>`);

    // Force on wall arrow
    lines.push(`<line x1="358" y1="189" x2="402" y2="189" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#ib-a2-red)"/>`);
    lines.push(svgText(374, 174, "F", { size: 12.5, fill: PALETTE.red, weight: 700, italic: true }));
    lines.push(svgText(224, 158, "Horizontal jet strikes wall", { size: 11, fill: PALETTE.blue, anchor: "middle", weight: 600 }));
    lines.push(svgText(224, 240, "Water leaves parallel to wall (vx = 0)", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Right panel
    lines.push(`<rect x="426" y="44" width="194" height="288" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(440, 70, "Jet Flow Parameters", { size: 12, weight: 700 }));
    lines.push(`<line x1="440" y1="80" x2="606" y2="80" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    const rateLbl = showRate ? `Δm / Δt = ${fmtSvgNum(dmDt)} kg s⁻¹` : "Mass flow rate Δm / Δt";
    if (showRate) {
      publicNumbers.push(dmDt);
      publicLabels.push(rateLbl);
    }
    lines.push(svgText(440, 112, rateLbl, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
    const vLbl = showV ? `Jet speed v = ${fmtSvgNum(vJet)} m s⁻¹` : "Jet speed v";
    if (showV) {
      publicNumbers.push(vJet);
      publicLabels.push(vLbl);
    }
    lines.push(svgText(440, 144, vLbl, { size: 11.5, fill: PALETTE.ink, weight: 600 }));
    lines.push(svgText(440, 184, "Apply F = Δp / Δt", { size: 11, fill: PALETTE.red, weight: 700 }));

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Horizontal water jet exerting momentum-rate force on a vertical wall", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // recoil-explosion
  const mA = spec.massAKg as number;
  const mB = spec.massBKg as number;
  const vA = spec.speedAMs as number;
  const showMA = !hidden.has("massAKg");
  const showMB = !hidden.has("massBKg");
  const showVA = !hidden.has("speedAMs");

  lines.push(
    svgText(24, 24, "One-Dimensional Isolated Recoil Explosion from Rest", { size: 13, weight: 700 }),
  );
  // Before panel
  lines.push(`<rect x="24" y="42" width="592" height="122" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(40, 66, "Before release: stationary coupled trolleys (total p = 0)", { size: 11.5, weight: 700, fill: PALETTE.muted }));
  lines.push(`<line x1="60" y1="142" x2="580" y2="142" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  lines.push(`<rect x="242" y="88" width="76" height="50" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(`<rect x="322" y="88" width="90" height="50" rx="6" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`);
  const maLbl = showMA ? `A: ${fmtSvgNum(mA)} kg` : "Mass A";
  const mbLbl = showMB ? `B: ${fmtSvgNum(mB)} kg` : "Mass B";
  if (showMA) {
    publicNumbers.push(mA);
    publicLabels.push(maLbl);
  }
  if (showMB) {
    publicNumbers.push(mB);
    publicLabels.push(mbLbl);
  }
  lines.push(svgText(280, 118, maLbl, { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  lines.push(svgText(367, 118, mbLbl, { size: 11.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

  // After panel
  lines.push(`<rect x="24" y="182" width="592" height="152" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(40, 206, "After explosion: opposite recoil velocities on frictionless track", { size: 11.5, weight: 700, fill: PALETTE.ink }));
  lines.push(`<line x1="60" y1="306" x2="580" y2="306" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  lines.push(`<rect x="136" y="252" width="76" height="50" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(`<rect x="404" y="252" width="90" height="50" rx="6" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`);
  lines.push(svgText(174, 282, maLbl, { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  lines.push(svgText(449, 282, mbLbl, { size: 11.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

  lines.push(`<line x1="132" y1="277" x2="68" y2="277" stroke="${PALETTE.blue}" stroke-width="2.6" marker-end="url(#ib-a2-blue)"/>`);
  lines.push(`<line x1="498" y1="277" x2="562" y2="277" stroke="${PALETTE.teal}" stroke-width="2.6" marker-end="url(#ib-a2-teal)"/>`);
  const vaLbl = showVA ? `vA = ${fmtSvgNum(vA)} m s⁻¹` : "vA";
  if (showVA) {
    publicNumbers.push(vA);
    publicLabels.push(vaLbl);
  }
  lines.push(svgText(100, 240, vaLbl, { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  lines.push(svgSubText(530, 240, "v", "B", " = ?", { size: 11.5, fill: PALETTE.teal, anchor: "middle" }));

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("One-dimensional isolated recoil explosion before and after diagram", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const a2FbdPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "ib-a2-fbd-buoyancy-stokes-var",
  summary:
    "IB Physics 2025 A.2 3-force equilibrium FBDs, Newton 3rd-law pairs, Archimedes buoyancy Fb = ρVg and Stokes drag Fd = 6πηrv at g = 9.8 m s^-2, variable-mass F = Δp/Δt, and 1D recoil explosions.",
  requiredFields: a2FbdFields,
  optionalFields: a2FbdOptionalFields,
  physicalConstraints: [
    "g = 9.8 m s^-2 (IB Data Booklet)",
    "IB symbols Fb = ρVg, Fd = 6πηrv, Fg = mg",
    "No banked curves; 1D collisions/explosions at SL",
  ],
  probeSpecs: [
    {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "fbd-equilibrium",
      massKg: 12,
      angleLeftDeg: 35,
      angleRightDeg: 55,
    },
    {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "buoyancy-stokes",
      radiusMm: 2.0,
      sphereDensityKgM3: 7800,
      fluidDensityKgM3: 1260,
      viscosityPaS: 1.2,
      sphereSpeedMs: 0.04,
    },
    {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "variable-mass-recoil",
      subCase: "water-jet",
      massRateKgS: 4.5,
      jetSpeedMs: 14,
    },
    {
      kind: "ib-a2-fbd-buoyancy-stokes-var",
      mode: "variable-mass-recoil",
      subCase: "recoil-explosion",
      massAKg: 2.0,
      massBKg: 6.0,
      speedAMs: 9.0,
    },
  ],
  validate: validateA2Fbd,
  solve: solveA2Fbd,
  renderSvg: renderA2FbdSvg,
};

/* ========================================================================== */
/*  3. ib-a3-sankey-fuel-energy-balance (mechanics, IB A.3 SL)                */
/* ========================================================================== */

const a3SankeyFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-a3-sankey-fuel-energy-balance"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["sankey-fuel", "angled-work", "spring-nonconservative"],
  },
];

const a3SankeyOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "inputPowerMW", type: "number", unit: "MW", bounds: "20 <= Pin <= 1200" },
  { name: "usefulPowerMW", type: "number", unit: "MW", bounds: "5 <= Pout < Pin" },
  { name: "exhaustLossMW", type: "number", unit: "MW", bounds: "1 <= Pexh < Pin - Pout" },
  { name: "fuelSpecificEnergyMJkg", type: "number", unit: "MJ kg^-1", bounds: "15 <= es <= 145" },
  { name: "fuelDensityKgM3", type: "number", unit: "kg m^-3", bounds: "50 <= rho <= 1200" },
  { name: "pullForceN", type: "number", unit: "N", bounds: "20 <= F <= 300" },
  { name: "angleDeg", type: "number", unit: "deg", bounds: "15 <= theta <= 65" },
  { name: "displacementM", type: "number", unit: "m", bounds: "2 <= s <= 50" },
  { name: "frictionForceN", type: "number", unit: "N", bounds: "0 <= Ff < F cos theta" },
  { name: "massKg", type: "number", unit: "kg", bounds: "0.2 <= m <= 60" },
  { name: "springConstantNm", type: "number", unit: "N m^-1", bounds: "80 <= k <= 2500" },
  { name: "compressionM", type: "number", unit: "m", bounds: "0.05 <= dx <= 0.60" },
  { name: "rampRiseM", type: "number", unit: "m", bounds: "0.1 <= h <= 4.0" },
  { name: "resistiveLossJ", type: "number", unit: "J", bounds: "0 <= Eloss < EH - mgh" },
];

function validateA3Sankey(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-a3-sankey-fuel-energy-balance") {
    issues.push('kind must be "ib-a3-sankey-fuel-energy-balance"');
  }
  const mode = spec.mode;
  if (mode === "sankey-fuel") {
    if (!isPosNum(spec.inputPowerMW) || spec.inputPowerMW < 20 || spec.inputPowerMW > 1200) {
      issues.push("inputPowerMW must lie within [20, 1200] MW");
    }
    if (!isPosNum(spec.usefulPowerMW) || !isPosNum(spec.inputPowerMW) || spec.usefulPowerMW >= spec.inputPowerMW) {
      issues.push("usefulPowerMW must be positive and strictly less than inputPowerMW");
    }
    if (
      !isPosNum(spec.exhaustLossMW) ||
      !isPosNum(spec.inputPowerMW) ||
      !isPosNum(spec.usefulPowerMW) ||
      spec.usefulPowerMW + spec.exhaustLossMW >= spec.inputPowerMW
    ) {
      issues.push("usefulPowerMW + exhaustLossMW must be strictly less than inputPowerMW");
    }
    if (
      !isPosNum(spec.fuelSpecificEnergyMJkg) ||
      spec.fuelSpecificEnergyMJkg < 15 ||
      spec.fuelSpecificEnergyMJkg > 145
    ) {
      issues.push("fuelSpecificEnergyMJkg must lie within [15, 145] MJ kg^-1");
    }
    if (!isPosNum(spec.fuelDensityKgM3) || spec.fuelDensityKgM3 < 50 || spec.fuelDensityKgM3 > 1200) {
      issues.push("fuelDensityKgM3 must lie within [50, 1200] kg m^-3");
    }
  } else if (mode === "angled-work") {
    if (!isPosNum(spec.pullForceN) || spec.pullForceN < 20 || spec.pullForceN > 300) {
      issues.push("pullForceN must lie within [20, 300] N");
    }
    if (!isPosNum(spec.angleDeg) || spec.angleDeg < 15 || spec.angleDeg > 65) {
      issues.push("angleDeg must lie within [15, 65] deg");
    }
    if (!isPosNum(spec.displacementM) || spec.displacementM < 2 || spec.displacementM > 50) {
      issues.push("displacementM must lie within [2, 50] m");
    }
    if (!isFiniteNum(spec.frictionForceN) || spec.frictionForceN < 0) {
      issues.push("frictionForceN must be non-negative");
    }
    if (!isPosNum(spec.massKg) || spec.massKg < 2 || spec.massKg > 60) {
      issues.push("massKg must lie within [2, 60] kg");
    }
    if (
      isPosNum(spec.pullForceN) &&
      isPosNum(spec.angleDeg) &&
      isFiniteNum(spec.frictionForceN) &&
      isPosNum(spec.massKg)
    ) {
      const rad = (spec.angleDeg * Math.PI) / 180;
      if (spec.frictionForceN >= spec.pullForceN * Math.cos(rad)) {
        issues.push("frictionForceN must be less than horizontal pull component");
      }
      if (spec.pullForceN * Math.sin(rad) >= spec.massKg * IB_G_MS2) {
        issues.push("vertical pull component must be less than weight so block stays on floor");
      }
    }
  } else if (mode === "spring-nonconservative") {
    if (!isPosNum(spec.springConstantNm) || spec.springConstantNm < 80 || spec.springConstantNm > 2500) {
      issues.push("springConstantNm must lie within [80, 2500] N m^-1");
    }
    if (!isPosNum(spec.compressionM) || spec.compressionM < 0.05 || spec.compressionM > 0.6) {
      issues.push("compressionM must lie within [0.05, 0.60] m");
    }
    if (!isPosNum(spec.massKg) || spec.massKg < 0.2 || spec.massKg > 10) {
      issues.push("massKg must lie within [0.2, 10] kg");
    }
    if (!isPosNum(spec.rampRiseM) || spec.rampRiseM < 0.1 || spec.rampRiseM > 4.0) {
      issues.push("rampRiseM must lie within [0.1, 4.0] m");
    }
    if (!isFiniteNum(spec.resistiveLossJ) || spec.resistiveLossJ < 0) {
      issues.push("resistiveLossJ must be non-negative");
    }
    if (
      isPosNum(spec.springConstantNm) &&
      isPosNum(spec.compressionM) &&
      isPosNum(spec.massKg) &&
      isPosNum(spec.rampRiseM) &&
      isFiniteNum(spec.resistiveLossJ)
    ) {
      const eH = 0.5 * spec.springConstantNm * spec.compressionM ** 2;
      const eP = spec.massKg * IB_G_MS2 * spec.rampRiseM;
      if (eH <= eP + spec.resistiveLossJ + 0.05) {
        issues.push("stored elastic energy must exceed gravitational PE gain plus resistive loss");
      }
    }
  } else {
    issues.push('mode must be "sankey-fuel", "angled-work", or "spring-nonconservative"');
  }
  return { valid: issues.length === 0, issues };
}

function solveA3Sankey(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "sankey-fuel" | "angled-work" | "spring-nonconservative";
  const sharedAnchors: VerifiedQuantityMap = {
    sankeyWidthAnchor:
      "the width of every arrow in a Sankey diagram is directly proportional to the energy or power transferred and input width equals the sum of all output widths",
    fuelEnergyDensityAnchor:
      "volumetric energy density is energy per unit volume in joules per cubic metre whereas specific energy is energy per unit mass in joules per kilogram",
    angledWorkAnchor:
      "only the force component parallel to displacement does mechanical work whereas the perpendicular force component does zero work",
    nonConservativeWorkAnchor:
      "when resistive non-conservative forces act the decrease in total mechanical energy equals the magnitude of work done against the resistive force",
  };

  if (mode === "sankey-fuel") {
    const pIn = spec.inputPowerMW as number;
    const pOut = spec.usefulPowerMW as number;
    const pExh = spec.exhaustLossMW as number;
    const eSpec = spec.fuelSpecificEnergyMJkg as number;
    const rho = spec.fuelDensityKgM3 as number;
    const pOther = pIn - pOut - pExh;
    const effFrac = pOut / pIn;
    const effPct = effFrac * 100;
    const volDensityGJM3 = (eSpec * rho) / 1000;
    const volDensityJM3 = eSpec * 1e6 * rho;
    const fuelMassRateKgS = pIn / eSpec;

    return {
      solverId: "sixthphysics/ib-partial-complete/a3-sankey-fuel-energy-balance/1.0.0",
      quantities: {
        ...sharedAnchors,
        inputPowerMW: pIn,
        usefulPowerMW: pOut,
        exhaustLossMW: pExh,
        frictionThermalLossMW: pOther,
        efficiencyFraction: effFrac,
        efficiencyPct: effPct,
        fuelSpecificEnergyMJkg: eSpec,
        fuelDensityKgM3: rho,
        volumetricEnergyDensityGJM3: volDensityGJM3,
        volumetricEnergyDensityJM3: volDensityJM3,
        fuelMassRateKgS,
        wastedPctTrap: ((pIn - pOut) / pIn) * 100,
        outputOnlyFuelRateTrapKgS: pOut / eSpec,
      },
      publicNumbers: [pIn, pOut, pExh, eSpec, rho],
    };
  }

  if (mode === "angled-work") {
    const F = spec.pullForceN as number;
    const thetaDeg = spec.angleDeg as number;
    const s = spec.displacementM as number;
    const Ff = spec.frictionForceN as number;
    const m = spec.massKg as number;
    const rad = (thetaDeg * Math.PI) / 180;
    const workPullJ = F * s * Math.cos(rad);
    const workFrictionJ = Ff * s;
    const netWorkJ = workPullJ - workFrictionJ;
    const finalSpeedMs = Math.sqrt((2 * netWorkJ) / m);
    const normalN = m * IB_G_MS2 - F * Math.sin(rad);

    return {
      solverId: "sixthphysics/ib-partial-complete/a3-sankey-fuel-energy-balance/1.0.0",
      quantities: {
        ...sharedAnchors,
        pullForceN: F,
        angleDeg: thetaDeg,
        displacementM: s,
        frictionForceN: Ff,
        massKg: m,
        workByPullJ: workPullJ,
        workAgainstFrictionJ: workFrictionJ,
        netWorkJ,
        finalSpeedMs,
        normalForceN: normalN,
        sinTrapWorkJ: F * s * Math.sin(rad),
        fullForceTrapWorkJ: F * s,
        noFrictionSpeedTrapMs: Math.sqrt((2 * workPullJ) / m),
      },
      publicNumbers: [F, thetaDeg, s, Ff, m],
    };
  }

  const k = spec.springConstantNm as number;
  const dx = spec.compressionM as number;
  const m = spec.massKg as number;
  const h = spec.rampRiseM as number;
  const eLoss = spec.resistiveLossJ as number;
  const eH = 0.5 * k * dx * dx;
  const eP = m * IB_G_MS2 * h;
  const finalKe = eH - eP - eLoss;
  const finalSpeed = Math.sqrt((2 * finalKe) / m);
  const idealSpeed = Math.sqrt((2 * (eH - eP)) / m);

  return {
    solverId: "sixthphysics/ib-partial-complete/a3-sankey-fuel-energy-balance/1.0.0",
    quantities: {
      ...sharedAnchors,
      springConstantNm: k,
      compressionM: dx,
      massKg: m,
      rampRiseM: h,
      resistiveLossJ: eLoss,
      elasticPeEHJ: eH,
      gravPeGainJ: eP,
      finalKeJ: finalKe,
      finalSpeedMs: finalSpeed,
      idealSpeedNoLossMs: idealSpeed,
      noHalfSpringTrapJ: k * dx * dx,
      noSquareSpringTrapJ: 0.5 * k * dx,
    },
    publicNumbers: [k, dx, m, h, eLoss],
  };
}

function renderA3SankeySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "sankey-fuel" | "angled-work" | "spring-nonconservative";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-a3-blue", PALETTE.blue),
    arrowMarkerDef("ib-a3-red", PALETTE.red),
    arrowMarkerDef("ib-a3-teal", PALETTE.teal),
    arrowMarkerDef("ib-a3-ink", PALETTE.ink),
  ].join("");
  const lines: string[] = [];

  if (mode === "sankey-fuel") {
    const pIn = spec.inputPowerMW as number;
    const pOut = spec.usefulPowerMW as number;
    const pExh = spec.exhaustLossMW as number;
    const pOther = pIn - pOut - pExh;

    const showIn = !hidden.has("inputPowerMW");
    const showOut = !hidden.has("usefulPowerMW");
    const showExh = !hidden.has("exhaustLossMW");
    const showOther = !hidden.has("frictionThermalLossMW");

    lines.push(
      svgText(24, 24, "Width-Proportional Sankey Power-Flow Diagram", { size: 13, weight: 700 }),
    );
    // Subtle proportional grid behind diagram (10 equal vertical divisions of total trunk height = 150 px)
    const trunkTop = 64;
    const trunkH = 150;
    const hOut = trunkH * (pOut / pIn);
    const hExh = trunkH * (pExh / pIn);
    const hOther = trunkH * (pOther / pIn);

    for (let i = 0; i <= 10; i += 1) {
      const gy = trunkTop + (trunkH * i) / 10;
      lines.push(`<line x1="60" y1="${fc(gy)}" x2="584" y2="${fc(gy)}" stroke="${PALETTE.grid}" stroke-width="0.9"/>`);
    }

    // Input trunk block
    lines.push(
      `<rect x="64" y="${trunkTop}" width="170" height="${trunkH}" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`,
    );
    const inLbl = showIn ? `Fuel input: ${fmtSvgNum(pIn)} MW` : "Fuel chemical input";
    if (showIn) {
      publicNumbers.push(pIn);
      publicLabels.push(inLbl);
    }
    lines.push(svgText(149, trunkTop + trunkH / 2 + 4, inLbl, { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

    // Useful straight output arrow (exact height hOut)
    const outMid = trunkTop + hOut / 2;
    const outTipX = 556;
    const outNeckX = 524;
    lines.push(
      `<polygon points="234,${trunkTop} ${outNeckX},${trunkTop} ${outNeckX},${fc(trunkTop - 8)} ${outTipX},${fc(outMid)} ${outNeckX},${fc(trunkTop + hOut + 8)} ${outNeckX},${fc(trunkTop + hOut)} 234,${fc(trunkTop + hOut)}" fill="${PALETTE.greenSoft}" stroke="${PALETTE.green}" stroke-width="2"/>`,
    );
    const outLbl = showOut ? `Useful electrical: ${fmtSvgNum(pOut)} MW` : "Useful electrical output";
    if (showOut) {
      publicNumbers.push(pOut);
      publicLabels.push(outLbl);
    }
    lines.push(svgText(378, outMid + 4, outLbl, { size: 11.5, fill: PALETTE.green, weight: 700, anchor: "middle" }));

    // Exhaust curved downward band (exact width hExh)
    const yExhTop = trunkTop + hOut;
    const yExhBot = yExhTop + hExh;
    const exhEndX = 418;
    const exhEndY = 304;
    lines.push(
      `<path d="M 234,${fc(yExhTop)} C 350,${fc(yExhTop)} ${fc(exhEndX + hExh / 2)},240 ${fc(exhEndX + hExh / 2)},${exhEndY} L ${fc(exhEndX - hExh / 2)},${exhEndY} C ${fc(exhEndX - hExh / 2)},254 316,${fc(yExhBot)} 234,${fc(yExhBot)} Z" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.8"/>`,
    );
    const exhLbl = showExh ? `Exhaust heat: ${fmtSvgNum(pExh)} MW` : "Exhaust thermal loss";
    if (showExh) {
      publicNumbers.push(pExh);
      publicLabels.push(exhLbl);
    }
    lines.push(svgText(exhEndX, 326, exhLbl, { size: 11, fill: PALETTE.amber, weight: 700, anchor: "middle" }));

    // Secondary friction/cooling loss curved band (exact width hOther)
    const yOthTop = yExhBot;
    const yOthBot = trunkTop + trunkH;
    const othEndX = 276;
    const othEndY = 304;
    lines.push(
      `<path d="M 234,${fc(yOthTop)} C 266,${fc(yOthTop)} ${fc(othEndX + hOther / 2)},252 ${fc(othEndX + hOther / 2)},${othEndY} L ${fc(othEndX - hOther / 2)},${othEndY} C ${fc(othEndX - hOther / 2)},266 250,${fc(yOthBot)} 234,${fc(yOthBot)} Z" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`,
    );
    const othLbl = showOther ? `Cooling/friction: ${fmtSvgNum(pOther)} MW` : "Cooling & friction loss";
    if (showOther) {
      publicNumbers.push(pOther);
      publicLabels.push(othLbl);
    }
    lines.push(svgText(othEndX - 18, 326, othLbl, { size: 10.5, fill: PALETTE.red, weight: 700, anchor: "end" }));

    lines.push(
      svgText(580, 348, "Arrow width strictly proportional to power", {
        size: 10.5,
        fill: PALETTE.muted,
        anchor: "end",
      }),
    );

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Width-proportional Sankey energy-flow diagram", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "angled-work") {
    const F = spec.pullForceN as number;
    const thetaDeg = spec.angleDeg as number;
    const s = spec.displacementM as number;
    const Ff = spec.frictionForceN as number;
    const m = spec.massKg as number;
    const rad = (thetaDeg * Math.PI) / 180;

    const showF = !hidden.has("pullForceN");
    const showAng = !hidden.has("angleDeg");
    const showS = !hidden.has("displacementM");
    const showFf = !hidden.has("frictionForceN");
    const showM = !hidden.has("massKg");

    lines.push(svgText(24, 24, "Mechanical Work Done by an Angled Constant Force (W = Fs cos θ)", { size: 13, weight: 700 }));
    lines.push(`<line x1="36" y1="264" x2="430" y2="264" stroke="${PALETTE.ink}" stroke-width="2.4"/>`);
    // Initial and final dashed crate
    lines.push(`<rect x="92" y="206" width="82" height="58" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    lines.push(`<rect x="304" y="206" width="82" height="58" rx="6" fill="${PALETTE.panelBg}" stroke="${PALETTE.subtle}" stroke-width="1.6" stroke-dasharray="5,4"/>`);

    const mLbl = showM ? `${fmtSvgNum(m)} kg` : "m";
    if (showM) {
      publicNumbers.push(m);
      publicLabels.push(mLbl);
    }
    lines.push(svgText(133, 240, mLbl, { size: 12, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

    // Angled force arrow
    const fx1 = 174;
    const fy1 = 228;
    const fLen = 96;
    const fx2 = fx1 + fLen * Math.cos(rad);
    const fy2 = fy1 - fLen * Math.sin(rad);
    lines.push(`<line x1="${fx1}" y1="${fy1}" x2="${fc(fx2)}" y2="${fc(fy2)}" stroke="${PALETTE.red}" stroke-width="2.6" marker-end="url(#ib-a3-red)"/>`);
    lines.push(`<line x1="${fx1}" y1="${fy1}" x2="${fc(fx2)}" y2="${fy1}" stroke="${PALETTE.subtle}" stroke-width="1.4" stroke-dasharray="4,3"/>`);
    const fLbl = showF ? `F = ${fmtSvgNum(F)} N` : "F";
    if (showF) {
      publicNumbers.push(F);
      publicLabels.push(fLbl);
    }
    lines.push(svgText(fx2 + 8, fy2 - 4, fLbl, { size: 11.5, fill: PALETTE.red, weight: 700 }));
    const aLbl = showAng ? `θ = ${fmtSvgNum(thetaDeg)}°` : "θ";
    if (showAng) {
      publicNumbers.push(thetaDeg);
      publicLabels.push(aLbl);
    }
    lines.push(svgText(fx1 + 44, fy1 - 8, aLbl, { size: 11, fill: PALETTE.ink, weight: 600 }));

    // Friction arrow
    if (Ff > 0) {
      lines.push(`<line x1="92" y1="254" x2="42" y2="254" stroke="${PALETTE.amber}" stroke-width="2.2" marker-end="url(#ib-a3-red)"/>`);
      const ffLbl = showFf ? `Ff = ${fmtSvgNum(Ff)} N` : "Ff";
      if (showFf) {
        publicNumbers.push(Ff);
        publicLabels.push(ffLbl);
      }
      lines.push(svgText(42, 242, ffLbl, { size: 11, fill: PALETTE.amber, weight: 700 }));
    }

    // Displacement dimension
    lines.push(`<line x1="133" y1="296" x2="345" y2="296" stroke="${PALETTE.teal}" stroke-width="1.8" marker-start="url(#ib-a3-teal)" marker-end="url(#ib-a3-teal)"/>`);
    const sLbl = showS ? `Displacement s = ${fmtSvgNum(s)} m` : "Displacement s";
    if (showS) {
      publicNumbers.push(s);
      publicLabels.push(sLbl);
    }
    lines.push(svgText(239, 318, sLbl, { size: 11.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

    // Info card
    lines.push(`<rect x="444" y="44" width="176" height="274" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(458, 70, "Force & Motion Data", { size: 12, weight: 700 }));
    lines.push(`<line x1="458" y1="80" x2="606" y2="80" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    lines.push(svgText(458, 108, fLbl, { size: 11.5, fill: PALETTE.red, weight: 600 }));
    lines.push(svgText(458, 134, aLbl, { size: 11.5, weight: 600 }));
    lines.push(svgText(458, 160, showS ? `s = ${fmtSvgNum(s)} m` : "s", { size: 11.5, fill: PALETTE.teal, weight: 600 }));
    lines.push(svgText(458, 186, showM ? `m = ${fmtSvgNum(m)} kg` : "m", { size: 11.5, fill: PALETTE.blue, weight: 600 }));
    if (Ff > 0) {
      lines.push(svgText(458, 212, showFf ? `Friction Ff = ${fmtSvgNum(Ff)} N` : "Friction Ff", { size: 11, fill: PALETTE.amber, weight: 600 }));
    }
    lines.push(svgText(458, 248, "g = 9.8 m s⁻²", { size: 11, fill: PALETTE.muted, weight: 600 }));
    publicNumbers.push(9.8);
    publicLabels.push("g = 9.8 m s⁻²");

    return {
      visualFamily: "mechanics",
      svgMarkup: svgWrap("Block pulled across horizontal floor by angled constant force", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // spring-nonconservative
  const k = spec.springConstantNm as number;
  const dx = spec.compressionM as number;
  const m = spec.massKg as number;
  const h = spec.rampRiseM as number;
  const eLoss = spec.resistiveLossJ as number;

  const showK = !hidden.has("springConstantNm");
  const showDx = !hidden.has("compressionM");
  const showM = !hidden.has("massKg");
  const showH = !hidden.has("rampRiseM");
  const showLoss = !hidden.has("resistiveLossJ");

  lines.push(
    svgText(24, 24, "Spring Launcher to Elevated Track: Elastic PE and Non-Conservative Loss", {
      size: 13,
      weight: 700,
    }),
  );
  // Track geometry: horizontal floor -> curved rise -> upper plateau
  const yLow = 276;
  const yHigh = 148;
  lines.push(
    `<path d="M 48,${yLow} L 230,${yLow} C 282,${yLow} 302,${yHigh} 352,${yHigh} L 434,${yHigh}" fill="none" stroke="${PALETTE.ink}" stroke-width="2.6"/>`,
  );
  lines.push(`<line x1="48" y1="210" x2="48" y2="${yLow}" stroke="${PALETTE.ink}" stroke-width="3.4"/>`);
  // Compressed spring & block
  lines.push(
    `<path d="${zigzagHorizontalSpring(48, 126, yLow - 22, 6, 11)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`,
  );
  lines.push(`<rect x="126" y="${yLow - 42}" width="42" height="40" rx="5" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(svgText(147, yLow - 18, "m", { size: 12, fill: PALETTE.blue, weight: 700, anchor: "middle", italic: true }));

  // Upper dashed block
  lines.push(`<rect x="364" y="${yHigh - 42}" width="42" height="40" rx="5" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="1.8" stroke-dasharray="4,3"/>`);
  lines.push(`<line x1="406" y1="${yHigh - 22}" x2="436" y2="${yHigh - 22}" stroke="${PALETTE.teal}" stroke-width="2.2" marker-end="url(#ib-a3-teal)"/>`);
  lines.push(svgText(420, yHigh - 30, "v", { size: 12, fill: PALETTE.teal, weight: 700, italic: true }));

  // Height arrow h
  lines.push(`<line x1="342" y1="${yLow}" x2="434" y2="${yLow}" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  lines.push(`<line x1="396" y1="${yHigh + 4}" x2="396" y2="${yLow - 4}" stroke="${PALETTE.red}" stroke-width="1.8" marker-start="url(#ib-a3-red)" marker-end="url(#ib-a3-red)"/>`);
  const hLbl = showH ? `h = ${fmtSvgNum(h)} m` : "h";
  if (showH) {
    publicNumbers.push(h);
    publicLabels.push(hLbl);
  }
  lines.push(svgText(404, (yHigh + yLow) / 2 + 4, hLbl, { size: 11.5, fill: PALETTE.red, weight: 700 }));

  // Info panel
  lines.push(`<rect x="448" y="42" width="172" height="290" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(462, 66, "System Parameters", { size: 12, weight: 700 }));
  lines.push(`<line x1="462" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  let py = 102;
  const addLine = (txt: string, n?: number, col: string = PALETTE.ink) => {
    lines.push(svgText(462, py, txt, { size: 11, fill: col, weight: 600 }));
    if (n !== undefined) publicNumbers.push(n);
    publicLabels.push(txt);
    py += 27;
  };
  addLine(showK ? `k = ${fmtSvgNum(k)} N m⁻¹` : "Spring constant k", showK ? k : undefined, PALETTE.blue);
  addLine(showDx ? `Δx = ${fmtSvgNum(dx)} m` : "Compression Δx", showDx ? dx : undefined, PALETTE.blue);
  addLine(showM ? `m = ${fmtSvgNum(m)} kg` : "Block mass m", showM ? m : undefined);
  addLine(showH ? `Rise h = ${fmtSvgNum(h)} m` : "Height rise h", showH ? h : undefined, PALETTE.red);
  if (eLoss > 0) {
    addLine(showLoss ? `Loss = ${fmtSvgNum(eLoss)} J` : "Resistive loss", showLoss ? eLoss : undefined, PALETTE.amber);
  }
  addLine("g = 9.8 m s⁻²", 9.8, PALETTE.muted);

  return {
    visualFamily: "mechanics",
    svgMarkup: svgWrap("Compressed spring launching block up ramp with elastic PE and resistive loss", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const a3SankeyPlugin: DomainKindPlugin = {
  domain: "mechanics",
  kind: "ib-a3-sankey-fuel-energy-balance",
  summary:
    "IB Physics 2025 A.3 width-proportional Sankey diagrams, fuel volumetric and specific energy density, angled work W = Fs cos θ, and elastic PE EH = ½k(Δx)² with non-conservative losses.",
  requiredFields: a3SankeyFields,
  optionalFields: a3SankeyOptionalFields,
  physicalConstraints: [
    "g = 9.8 m s^-2 (IB Data Booklet)",
    "Sankey output widths sum strictly to input width",
    "Elastic PE uses IB symbol EH = ½k(Δx)²",
  ],
  probeSpecs: [
    {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "sankey-fuel",
      inputPowerMW: 400,
      usefulPowerMW: 140,
      exhaustLossMW: 180,
      fuelSpecificEnergyMJkg: 45,
      fuelDensityKgM3: 800,
    },
    {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "angled-work",
      pullForceN: 80,
      angleDeg: 30,
      displacementM: 12,
      frictionForceN: 24,
      massKg: 15,
    },
    {
      kind: "ib-a3-sankey-fuel-energy-balance",
      mode: "spring-nonconservative",
      springConstantNm: 1200,
      compressionM: 0.25,
      massKg: 2.0,
      rampRiseM: 1.2,
      resistiveLossJ: 4.5,
    },
  ],
  validate: validateA3Sankey,
  solve: solveA3Sankey,
  renderSvg: renderA3SankeySvg,
};

/* ========================================================================== */
/*  4. ib-b5-cells-solar-nonohmic (circuits, IB B.5 SL)                       */
/* ========================================================================== */

const b5SolarFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-b5-cells-solar-nonohmic"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["solar-iv", "nonohmic-iv", "potentiometer"],
  },
];

const b5SolarOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "vocV", type: "number", unit: "V", bounds: "0.5 <= Voc <= 24" },
  { name: "iscA", type: "number", unit: "A", bounds: "0.4 <= Isc <= 12" },
  { name: "vmpRatio", type: "number", bounds: "0.72 <= rv <= 0.85" },
  { name: "impRatio", type: "number", bounds: "0.80 <= ri <= 0.92" },
  { name: "panelAreaM2", type: "number", unit: "m^2", bounds: "0.02 <= A <= 2.0" },
  { name: "irradianceWm2", type: "number", unit: "W m^-2", bounds: "400 <= G <= 1100" },
  { name: "deviceType", type: "string", enumValues: ["filament-lamp", "ntc-thermistor"] },
  { name: "v1V", type: "number", unit: "V", bounds: "1 <= v1 <= 6" },
  { name: "i1A", type: "number", unit: "A", bounds: "0.1 <= i1 <= 2.0" },
  { name: "v2V", type: "number", unit: "V", bounds: "v1 < v2 <= 14" },
  { name: "i2A", type: "number", unit: "A", bounds: "0.15 <= i2 <= 5.0" },
  { name: "emfV", type: "number", unit: "V", bounds: "3 <= emf <= 15" },
  { name: "wireLengthM", type: "number", unit: "m", bounds: "0.5 <= L <= 1.2" },
  { name: "sliderPosM", type: "number", unit: "m", bounds: "0.1 <= x < L" },
  { name: "wireTotalOhm", type: "number", unit: "Ohm", bounds: "5 <= Rw <= 60" },
];

function validateB5Solar(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-b5-cells-solar-nonohmic") {
    issues.push('kind must be "ib-b5-cells-solar-nonohmic"');
  }
  const mode = spec.mode;
  if (mode === "solar-iv") {
    if (!isPosNum(spec.vocV) || spec.vocV < 0.5 || spec.vocV > 24) {
      issues.push("vocV must lie within [0.5, 24] V");
    }
    if (!isPosNum(spec.iscA) || spec.iscA < 0.4 || spec.iscA > 12) {
      issues.push("iscA must lie within [0.4, 12] A");
    }
    if (!isPosNum(spec.vmpRatio) || spec.vmpRatio < 0.72 || spec.vmpRatio > 0.85) {
      issues.push("vmpRatio must lie within [0.72, 0.85]");
    }
    if (!isPosNum(spec.impRatio) || spec.impRatio < 0.8 || spec.impRatio > 0.92) {
      issues.push("impRatio must lie within [0.80, 0.92]");
    }
    if (!isPosNum(spec.panelAreaM2) || spec.panelAreaM2 < 0.02 || spec.panelAreaM2 > 2.0) {
      issues.push("panelAreaM2 must lie within [0.02, 2.0] m^2");
    }
    if (!isPosNum(spec.irradianceWm2) || spec.irradianceWm2 < 400 || spec.irradianceWm2 > 1100) {
      issues.push("irradianceWm2 must lie within [400, 1100] W m^-2");
    }
    if (
      isPosNum(spec.vocV) &&
      isPosNum(spec.iscA) &&
      isPosNum(spec.vmpRatio) &&
      isPosNum(spec.impRatio) &&
      isPosNum(spec.panelAreaM2) &&
      isPosNum(spec.irradianceWm2)
    ) {
      const pMax = spec.vocV * spec.vmpRatio * spec.iscA * spec.impRatio;
      const pInc = spec.panelAreaM2 * spec.irradianceWm2;
      if (pMax / pInc > 0.45) {
        issues.push("solar panel efficiency must not exceed 45%");
      }
    }
  } else if (mode === "nonohmic-iv") {
    if (spec.deviceType !== "filament-lamp" && spec.deviceType !== "ntc-thermistor") {
      issues.push('deviceType must be "filament-lamp" or "ntc-thermistor"');
    }
    if (!isPosNum(spec.v1V) || spec.v1V < 1 || spec.v1V > 6) issues.push("v1V must lie in [1, 6] V");
    if (!isPosNum(spec.i1A) || spec.i1A < 0.1 || spec.i1A > 2.0) issues.push("i1A must lie in [0.1, 2.0] A");
    if (!isPosNum(spec.v2V) || !isPosNum(spec.v1V) || spec.v2V <= spec.v1V || spec.v2V > 14) {
      issues.push("v2V must lie in (v1V, 14] V");
    }
    if (!isPosNum(spec.i2A) || !isPosNum(spec.i1A) || spec.i2A <= spec.i1A || spec.i2A > 5.0) {
      issues.push("i2A must lie in (i1A, 5.0] A");
    }
    if (isPosNum(spec.v1V) && isPosNum(spec.i1A) && isPosNum(spec.v2V) && isPosNum(spec.i2A)) {
      const r1 = spec.v1V / spec.i1A;
      const r2 = spec.v2V / spec.i2A;
      if (spec.deviceType === "filament-lamp" && r2 <= r1 * 1.15) {
        issues.push("filament-lamp resistance R2 must strictly exceed 1.15 * R1");
      }
      if (spec.deviceType === "ntc-thermistor" && r2 >= r1 * 0.85) {
        issues.push("ntc-thermistor resistance R2 must be strictly below 0.85 * R1");
      }
    }
  } else if (mode === "potentiometer") {
    if (!isPosNum(spec.emfV) || spec.emfV < 3 || spec.emfV > 15) issues.push("emfV must lie in [3, 15] V");
    if (!isPosNum(spec.wireLengthM) || spec.wireLengthM < 0.5 || spec.wireLengthM > 1.2) {
      issues.push("wireLengthM must lie in [0.5, 1.2] m");
    }
    if (
      !isPosNum(spec.sliderPosM) ||
      !isPosNum(spec.wireLengthM) ||
      spec.sliderPosM < 0.1 ||
      spec.sliderPosM >= spec.wireLengthM - 0.05
    ) {
      issues.push("sliderPosM must lie in [0.1, wireLengthM - 0.05] m");
    }
    if (!isPosNum(spec.wireTotalOhm) || spec.wireTotalOhm < 5 || spec.wireTotalOhm > 60) {
      issues.push("wireTotalOhm must lie in [5, 60] Ohm");
    }
  } else {
    issues.push('mode must be "solar-iv", "nonohmic-iv", or "potentiometer"');
  }
  return { valid: issues.length === 0, issues };
}

function solveB5Solar(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "solar-iv" | "nonohmic-iv" | "potentiometer";
  const sharedAnchors: VerifiedQuantityMap = {
    solarVsChemicalAnchor:
      "solar cells convert incident light continuously without chemical fuel depletion whereas chemical cells deliver portable on-demand emf regardless of irradiance",
    conductorInsulatorMobilityAnchor:
      "electrical conductors contain abundant mobile delocalized charge carriers whereas insulators have tightly bound electrons with negligible charge-carrier mobility",
    resistanceLatticeOriginAnchor:
      "electrical resistance originates from collisions between drifting charge carriers and vibrating positive lattice ions transferring energy into thermal energy",
    filamentNonOhmicAnchor:
      "heating a metallic filament increases lattice ion vibration amplitude causing more frequent collisions so resistance V over I increases with current",
    thermistorNonOhmicAnchor:
      "heating an NTC thermistor releases many additional mobile charge carriers so its resistance decreases steeply despite stronger lattice vibrations",
    potentiometerControlAnchor:
      "moving the sliding contact along a uniform resistance wire adjusts the resistance ratio continuously so output potential difference varies smoothly from zero to the supply emf",
  };

  if (mode === "solar-iv") {
    const voc = spec.vocV as number;
    const isc = spec.iscA as number;
    const vmp = voc * (spec.vmpRatio as number);
    const imp = isc * (spec.impRatio as number);
    const pMaxW = vmp * imp;
    const area = spec.panelAreaM2 as number;
    const irr = spec.irradianceWm2 as number;
    const pIncW = area * irr;
    const effPct = (pMaxW / pIncW) * 100;
    const optLoadOhm = vmp / imp;

    return {
      solverId: "sixthphysics/ib-partial-complete/b5-cells-solar-nonohmic/1.0.0",
      quantities: {
        ...sharedAnchors,
        vocV: voc,
        iscA: isc,
        vmpV: vmp,
        impA: imp,
        pMaxW,
        panelAreaM2: area,
        irradianceWm2: irr,
        incidentPowerW: pIncW,
        efficiencyPct: effPct,
        optimalLoadOhm: optLoadOhm,
        vocIscTrapW: voc * isc,
        vocIscEffTrapPct: ((voc * isc) / pIncW) * 100,
        invertedLoadTrapOhm: imp / vmp,
      },
      publicNumbers: [voc, isc, vmp, imp, area, irr],
    };
  }

  if (mode === "nonohmic-iv") {
    const v1 = spec.v1V as number;
    const i1 = spec.i1A as number;
    const v2 = spec.v2V as number;
    const i2 = spec.i2A as number;
    const r1 = v1 / i1;
    const r2 = v2 / i2;
    const p1 = v1 * i1;
    const p2 = v2 * i2;
    const chordSlopeOhm = (v2 - v1) / (i2 - i1);

    return {
      solverId: "sixthphysics/ib-partial-complete/b5-cells-solar-nonohmic/1.0.0",
      quantities: {
        ...sharedAnchors,
        v1V: v1,
        i1A: i1,
        v2V: v2,
        i2A: i2,
        r1Ohm: r1,
        r2Ohm: r2,
        power1W: p1,
        power2W: p2,
        resistanceRatio: r2 / r1,
        chordGradientTrapOhm: chordSlopeOhm,
        invertedR2TrapOhm: i2 / v2,
      },
      publicNumbers: [v1, i1, v2, i2],
    };
  }

  const emf = spec.emfV as number;
  const L = spec.wireLengthM as number;
  const x = spec.sliderPosM as number;
  const rw = spec.wireTotalOhm as number;
  const vOut = emf * (x / L);
  const currentA = emf / rw;
  const segOhm = rw * (x / L);
  const pWireW = (emf * emf) / rw;

  return {
    solverId: "sixthphysics/ib-partial-complete/b5-cells-solar-nonohmic/1.0.0",
    quantities: {
      ...sharedAnchors,
      emfV: emf,
      wireLengthM: L,
      sliderPosM: x,
      wireTotalOhm: rw,
      vOutV: vOut,
      wireCurrentA: currentA,
      segmentOhm: segOhm,
      powerWireW: pWireW,
      complementVoltageTrapV: emf * (1 - x / L),
      invertedLengthTrapV: emf * (L / x),
    },
    publicNumbers: [emf, L, x, rw],
  };
}

function renderB5SolarSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "solar-iv" | "nonohmic-iv" | "potentiometer";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [arrowMarkerDef("ib-b5-ink", PALETTE.ink), arrowMarkerDef("ib-b5-blue", PALETTE.blue)].join("");
  const lines: string[] = [];

  if (mode === "solar-iv") {
    const voc = spec.vocV as number;
    const isc = spec.iscA as number;
    const vmp = voc * (spec.vmpRatio as number);
    const imp = isc * (spec.impRatio as number);
    const area = spec.panelAreaM2 as number;
    const irr = spec.irradianceWm2 as number;

    const showVoc = !hidden.has("vocV");
    const showIsc = !hidden.has("iscA");
    const showVmp = !hidden.has("vmpV");
    const showImp = !hidden.has("impA");
    const showArea = !hidden.has("panelAreaM2");
    const showIrr = !hidden.has("irradianceWm2");

    lines.push(
      svgText(24, 24, "Photovoltaic Solar Cell I–V Characteristic and Maximum Power Point", {
        size: 13,
        weight: 700,
      }),
    );

    const x0 = 76;
    const y0 = 298;
    const pw = 330;
    const ph = 224;
    const vMax = voc * 1.12;
    const iMax = isc * 1.15;

    for (let k = 1; k <= 4; k += 1) {
      lines.push(`<line x1="${fc(x0 + (pw * k) / 4)}" y1="${y0 - ph}" x2="${fc(x0 + (pw * k) / 4)}" y2="${y0}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      lines.push(`<line x1="${x0}" y1="${fc(y0 - (ph * k) / 4)}" x2="${x0 + pw}" y2="${fc(y0 - (ph * k) / 4)}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    }
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0 + pw + 10}" y2="${y0}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-b5-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 10}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-b5-ink)"/>`);
    lines.push(svgText(x0 + pw / 2, 340, "Terminal potential difference V (V)", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(
      svgText(24, y0 - ph / 2, "Current I (A)", {
        size: 11.5,
        weight: 600,
        anchor: "middle",
        rotate: `rotate(-90 24 ${fc(y0 - ph / 2)})`,
      }),
    );

    // Shaded MPP rectangle
    const mppX = x0 + (vmp / vMax) * pw;
    const mppY = y0 - (imp / iMax) * ph;
    lines.push(`<rect x="${x0}" y="${fc(mppY)}" width="${fc(mppX - x0)}" height="${fc(y0 - mppY)}" fill="${PALETTE.tealSoft}" opacity="0.65" stroke="${PALETTE.teal}" stroke-width="1.4" stroke-dasharray="5,3"/>`);
    lines.push(svgText((x0 + mppX) / 2, (y0 + mppY) / 2 + 4, "Maximum Power Rectangle", { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

    // Smooth PV I-V curve passing cleanly through (0, Isc), (Vmp, Imp), (Voc, 0)
    const expP = Math.log(1 - imp / isc) / Math.log(vmp / voc);
    const pts: [number, number][] = [];
    for (let s = 0; s <= 48; s += 1) {
      const v = (voc * s) / 48;
      const cur = Math.max(0, isc * (1 - (v / voc) ** expP));
      pts.push([x0 + (v / vMax) * pw, y0 - (cur / iMax) * ph]);
    }
    lines.push(`<path d="${polylinePath(pts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.8"/>`);
    lines.push(`<circle cx="${fc(mppX)}" cy="${fc(mppY)}" r="5.2" fill="${PALETTE.red}" stroke="#ffffff" stroke-width="1.5"/>`);
    lines.push(svgText(mppX + 8, mppY - 8, "MPP", { size: 11, fill: PALETTE.red, weight: 700 }));

    // Axis markers
    const vocX = x0 + (voc / vMax) * pw;
    const iscY = y0 - (isc / iMax) * ph;
    lines.push(svgText(vocX, y0 + 16, showVoc ? fmtSvgNum(voc) : "Voc", { size: 10.5, weight: 600, anchor: "middle" }));
    lines.push(svgText(x0 - 8, iscY + 4, showIsc ? fmtSvgNum(isc) : "Isc", { size: 10.5, weight: 600, anchor: "end" }));
    if (showVoc) publicNumbers.push(voc);
    if (showIsc) publicNumbers.push(isc);

    // Info card
    lines.push(`<rect x="434" y="42" width="186" height="278" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(448, 66, "Solar Panel Data", { size: 12, weight: 700 }));
    lines.push(`<line x1="448" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    let py = 102;
    const row = (t: string, n?: number, c: string = PALETTE.ink) => {
      lines.push(svgText(448, py, t, { size: 11, fill: c, weight: 600 }));
      if (n !== undefined) publicNumbers.push(n);
      publicLabels.push(t);
      py += 27;
    };
    row(showVoc ? `Voc = ${fmtSvgNum(voc)} V` : "Open-circuit Voc", showVoc ? voc : undefined);
    row(showIsc ? `Isc = ${fmtSvgNum(isc)} A` : "Short-circuit Isc", showIsc ? isc : undefined);
    row(showVmp ? `Vmp = ${fmtSvgNum(vmp)} V` : "MPP voltage Vmp", showVmp ? vmp : undefined, PALETTE.red);
    row(showImp ? `Imp = ${fmtSvgNum(imp)} A` : "MPP current Imp", showImp ? imp : undefined, PALETTE.red);
    row(showArea ? `Area A = ${fmtSvgNum(area)} m²` : "Panel area A", showArea ? area : undefined, PALETTE.teal);
    row(showIrr ? `Intensity = ${fmtSvgNum(irr)} W m⁻²` : "Solar intensity", showIrr ? irr : undefined, PALETTE.amber);

    return {
      visualFamily: "circuits",
      svgMarkup: svgWrap("Photovoltaic solar cell I-V characteristic with shaded maximum power rectangle", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "nonohmic-iv") {
    const dev = spec.deviceType as "filament-lamp" | "ntc-thermistor";
    const v1 = spec.v1V as number;
    const i1 = spec.i1A as number;
    const v2 = spec.v2V as number;
    const i2 = spec.i2A as number;
    const showV1 = !hidden.has("v1V");
    const showI1 = !hidden.has("i1A");
    const showV2 = !hidden.has("v2V");
    const showI2 = !hidden.has("i2A");

    lines.push(
      svgText(
        24,
        24,
        dev === "filament-lamp"
          ? "Non-Ohmic Metallic Filament Lamp I–V Characteristic"
          : "Non-Ohmic NTC Thermistor I–V Characteristic",
        { size: 13, weight: 700 },
      ),
    );
    const x0 = 78;
    const y0 = 298;
    const pw = 330;
    const ph = 224;
    const vMax = v2 * 1.15;
    const iMax = i2 * 1.15;

    for (let k = 1; k <= 4; k += 1) {
      lines.push(`<line x1="${fc(x0 + (pw * k) / 4)}" y1="${y0 - ph}" x2="${fc(x0 + (pw * k) / 4)}" y2="${y0}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      lines.push(`<line x1="${x0}" y1="${fc(y0 - (ph * k) / 4)}" x2="${x0 + pw}" y2="${fc(y0 - (ph * k) / 4)}" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    }
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0 + pw + 10}" y2="${y0}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-b5-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y0 - ph - 10}" stroke="${PALETTE.ink}" stroke-width="2" marker-end="url(#ib-b5-ink)"/>`);
    lines.push(svgText(x0 + pw / 2, 340, "Potential difference V (V)", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(
      svgText(24, y0 - ph / 2, "Current I (A)", {
        size: 11.5,
        weight: 600,
        anchor: "middle",
        rotate: `rotate(-90 24 ${fc(y0 - ph / 2)})`,
      }),
    );

    // Fit smooth power law I = c * V^p passing through (v1,i1) and (v2,i2)
    const pExp = Math.log(i2 / i1) / Math.log(v2 / v1);
    const cCoeff = i1 / v1 ** pExp;
    const pts: [number, number][] = [];
    for (let s = 0; s <= 48; s += 1) {
      const v = (v2 * 1.06 * s) / 48;
      const cur = Math.min(iMax, cCoeff * v ** pExp);
      pts.push([x0 + (v / vMax) * pw, y0 - (cur / iMax) * ph]);
    }
    lines.push(`<path d="${polylinePath(pts)}" fill="none" stroke="${dev === "filament-lamp" ? PALETTE.red : PALETTE.teal}" stroke-width="2.8"/>`);

    // Ohmic reference chord through origin & P1
    const refI = Math.min(iMax, (i1 / v1) * v2 * 1.05);
    const refV = refI * (v1 / i1);
    lines.push(`<line x1="${x0}" y1="${y0}" x2="${fc(x0 + (refV / vMax) * pw)}" y2="${fc(y0 - (refI / iMax) * ph)}" stroke="${PALETTE.subtle}" stroke-width="1.4" stroke-dasharray="5,4"/>`);

    // Operating points P1 & P2
    const p1x = x0 + (v1 / vMax) * pw;
    const p1y = y0 - (i1 / iMax) * ph;
    const p2x = x0 + (v2 / vMax) * pw;
    const p2y = y0 - (i2 / iMax) * ph;
    lines.push(`<circle cx="${fc(p1x)}" cy="${fc(p1y)}" r="4.8" fill="${PALETTE.blue}"/>`);
    lines.push(`<circle cx="${fc(p2x)}" cy="${fc(p2y)}" r="4.8" fill="${PALETTE.ink}"/>`);
    lines.push(svgText(p1x + 8, p1y + 14, "P1", { size: 11, fill: PALETTE.blue, weight: 700 }));
    lines.push(svgText(p2x - 10, p2y - 10, "P2", { size: 11, fill: PALETTE.ink, weight: 700, anchor: "end" }));

    lines.push(`<rect x="434" y="42" width="186" height="278" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(448, 66, "Operating Points", { size: 12, weight: 700 }));
    lines.push(`<line x1="448" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    const p1Txt = showV1 && showI1 ? `P1: (${fmtSvgNum(v1)} V, ${fmtSvgNum(i1)} A)` : "P1: (V1, I1)";
    const p2Txt = showV2 && showI2 ? `P2: (${fmtSvgNum(v2)} V, ${fmtSvgNum(i2)} A)` : "P2: (V2, I2)";
    if (showV1) publicNumbers.push(v1);
    if (showI1) publicNumbers.push(i1);
    if (showV2) publicNumbers.push(v2);
    if (showI2) publicNumbers.push(i2);
    publicLabels.push(p1Txt, p2Txt);
    lines.push(svgText(448, 108, p1Txt, { size: 11, fill: PALETTE.blue, weight: 600 }));
    lines.push(svgText(448, 138, p2Txt, { size: 11, fill: PALETTE.ink, weight: 600 }));
    lines.push(svgText(448, 178, "Resistance R = V / I", { size: 11, fill: PALETTE.muted, weight: 600 }));
    lines.push(svgText(448, 202, "Dashed: ohmic reference", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "circuits",
      svgMarkup: svgWrap("Non-ohmic electrical component I-V curve with operating points", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // potentiometer
  const emf = spec.emfV as number;
  const L = spec.wireLengthM as number;
  const x = spec.sliderPosM as number;
  const rw = spec.wireTotalOhm as number;
  const showEmf = !hidden.has("emfV");
  const showL = !hidden.has("wireLengthM");
  const showX = !hidden.has("sliderPosM");
  const showRw = !hidden.has("wireTotalOhm");

  lines.push(svgText(24, 24, "Slide-Wire Potentiometer Potential Divider Circuit", { size: 13, weight: 700 }));
  lines.push(`<rect x="24" y="42" width="402" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);

  // Top cell rail
  lines.push(`<line x1="76" y1="104" x2="206" y2="104" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  lines.push(`<line x1="206" y1="84" x2="206" y2="124" stroke="${PALETTE.ink}" stroke-width="2.6"/>`); // long + plate
  lines.push(`<line x1="218" y1="94" x2="218" y2="114" stroke="${PALETTE.ink}" stroke-width="4.2"/>`); // short - plate
  lines.push(`<line x1="218" y1="104" x2="376" y2="104" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  const emfLbl = showEmf ? `ε = ${fmtSvgNum(emf)} V` : "ε";
  if (showEmf) {
    publicNumbers.push(emf);
    publicLabels.push(emfLbl);
  }
  lines.push(svgText(212, 74, emfLbl, { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

  // Vertical side leads down to uniform resistance wire AB
  const wireY = 204;
  lines.push(`<line x1="76" y1="104" x2="76" y2="${wireY}" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  lines.push(`<line x1="376" y1="104" x2="376" y2="${wireY}" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  lines.push(`<rect x="76" y="${wireY - 8}" width="300" height="16" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2"/>`);
  lines.push(svgText(62, wireY + 4, "A", { size: 12, weight: 700 }));
  lines.push(svgText(384, wireY + 4, "B", { size: 12, weight: 700 }));

  // Sliding contact J at position x/L
  const jX = 76 + (x / L) * 300;
  lines.push(`<line x1="${fc(jX)}" y1="268" x2="${fc(jX)}" y2="${wireY + 12}" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#ib-b5-blue)"/>`);
  lines.push(`<line x1="76" y1="${wireY + 8}" x2="76" y2="268" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(`<line x1="76" y1="268" x2="${fc(jX)}" y2="268" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  const vCx = (76 + jX) / 2;
  lines.push(`<circle cx="${fc(vCx)}" cy="268" r="16" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(svgText(vCx, 273, "V", { size: 12.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  lines.push(svgText(jX + 8, 250, "J", { size: 11.5, fill: PALETTE.blue, weight: 700 }));

  // Length labels
  const xLbl = showX ? `x = ${fmtSvgNum(x)} m` : "x";
  const lLbl = showL ? `Total wire length L = ${fmtSvgNum(L)} m` : "Total length L";
  if (showX) {
    publicNumbers.push(x);
    publicLabels.push(xLbl);
  }
  if (showL) {
    publicNumbers.push(L);
    publicLabels.push(lLbl);
  }
  lines.push(svgText(vCx, 304, xLbl, { size: 11, fill: PALETTE.teal, weight: 700, anchor: "middle" }));
  lines.push(svgText(226, 178, lLbl, { size: 11, fill: PALETTE.amber, weight: 700, anchor: "middle" }));

  // Info panel
  lines.push(`<rect x="442" y="42" width="178" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(456, 68, "Potentiometer Data", { size: 12, weight: 700 }));
  lines.push(`<line x1="456" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  lines.push(svgText(456, 108, emfLbl, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
  lines.push(svgText(456, 136, showL ? `L = ${fmtSvgNum(L)} m` : "Length L", { size: 11.5, weight: 600 }));
  lines.push(svgText(456, 164, xLbl, { size: 11.5, fill: PALETTE.teal, weight: 600 }));
  const rwLbl = showRw ? `Wire R = ${fmtSvgNum(rw)} Ω` : "Wire resistance R";
  if (showRw) {
    publicNumbers.push(rw);
    publicLabels.push(rwLbl);
  }
  lines.push(svgText(456, 192, rwLbl, { size: 11.5, fill: PALETTE.amber, weight: 600 }));
  lines.push(svgText(456, 232, "Ideal voltmeter", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(456, 252, "Negligible cell r", { size: 10.5, fill: PALETTE.muted }));

  return {
    visualFamily: "circuits",
    svgMarkup: svgWrap("Slide-wire potentiometer circuit with ideal voltmeter across variable length x", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const b5SolarPlugin: DomainKindPlugin = {
  domain: "circuits",
  kind: "ib-b5-cells-solar-nonohmic",
  summary:
    "IB Physics 2025 B.5 photovoltaic solar cell I-V curves and MPP efficiency, chemical vs solar cells, charge-carrier mobility and lattice resistance, non-ohmic filament/NTC thermistor curves, and slide-wire potentiometers.",
  requiredFields: b5SolarFields,
  optionalFields: b5SolarOptionalFields,
  physicalConstraints: [
    "Strictly IB B.5 scope: zero diodes, zero I = nAve, zero capacitors, zero AC circuits",
    "Solar cell efficiency < 45%",
  ],
  probeSpecs: [
    {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "solar-iv",
      vocV: 18.0,
      iscA: 4.5,
      vmpRatio: 0.8,
      impRatio: 0.88,
      panelAreaM2: 0.4,
      irradianceWm2: 800,
    },
    {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "nonohmic-iv",
      deviceType: "filament-lamp",
      v1V: 2.0,
      i1A: 0.5,
      v2V: 12.0,
      i2A: 1.5,
    },
    {
      kind: "ib-b5-cells-solar-nonohmic",
      mode: "potentiometer",
      emfV: 9.0,
      wireLengthM: 1.0,
      sliderPosM: 0.65,
      wireTotalOhm: 18.0,
    },
  ],
  validate: validateB5Solar,
  solve: solveB5Solar,
  renderSvg: renderB5SolarSvg,
};

/* ========================================================================== */
/*  5. ib-c1-shm-phase-angle-graphs (optics-shm, IB C.1 SL + HL)              */
/* ========================================================================== */

const c1ShmFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-c1-shm-phase-angle-graphs"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["phase-angle-hl", "stacked-kinematics-sl", "energy-cycle-sl"],
  },
];

const c1ShmOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "amplitudeX0Cm", type: "number", unit: "cm", bounds: "2 <= x0 <= 25" },
  { name: "omegaRadS", type: "number", unit: "rad s^-1", bounds: "1.5 <= omega <= 12" },
  { name: "phasePhiRad", type: "number", unit: "rad", bounds: "0.2 <= phi <= 2.8" },
  { name: "evalTimeS", type: "number", unit: "s", bounds: "0.1 <= t <= 2.5" },
  { name: "massKg", type: "number", unit: "kg", bounds: "0.05 <= m <= 2.0" },
  { name: "periodS", type: "number", unit: "s", bounds: "0.4 <= T <= 4.0" },
];

function validateC1Shm(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-c1-shm-phase-angle-graphs") {
    issues.push('kind must be "ib-c1-shm-phase-angle-graphs"');
  }
  const mode = spec.mode;
  if (mode === "phase-angle-hl") {
    if (!isPosNum(spec.amplitudeX0Cm) || spec.amplitudeX0Cm < 2 || spec.amplitudeX0Cm > 25) {
      issues.push("amplitudeX0Cm must lie within [2, 25] cm");
    }
    if (!isPosNum(spec.omegaRadS) || spec.omegaRadS < 1.5 || spec.omegaRadS > 12) {
      issues.push("omegaRadS must lie within [1.5, 12] rad s^-1");
    }
    if (!isPosNum(spec.phasePhiRad) || spec.phasePhiRad < 0.2 || spec.phasePhiRad > 2.8) {
      issues.push("phasePhiRad must lie within [0.2, 2.8] rad");
    }
    if (!isPosNum(spec.evalTimeS) || spec.evalTimeS < 0.1 || spec.evalTimeS > 2.5) {
      issues.push("evalTimeS must lie within [0.1, 2.5] s");
    }
    if (!isPosNum(spec.massKg) || spec.massKg < 0.05 || spec.massKg > 2.0) {
      issues.push("massKg must lie within [0.05, 2.0] kg");
    }
  } else if (mode === "stacked-kinematics-sl" || mode === "energy-cycle-sl") {
    if (!isPosNum(spec.amplitudeX0Cm) || spec.amplitudeX0Cm < 3 || spec.amplitudeX0Cm > 20) {
      issues.push("amplitudeX0Cm must lie within [3, 20] cm");
    }
    if (!isPosNum(spec.periodS) || spec.periodS < 0.4 || spec.periodS > 4.0) {
      issues.push("periodS must lie within [0.4, 4.0] s");
    }
  } else {
    issues.push('mode must be "phase-angle-hl", "stacked-kinematics-sl", or "energy-cycle-sl"');
  }
  return { valid: issues.length === 0, issues };
}

function solveC1Shm(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "phase-angle-hl" | "stacked-kinematics-sl" | "energy-cycle-sl";
  const sharedAnchors: VerifiedQuantityMap = {
    minusSignAnchor:
      "the minus sign in a equals minus omega squared x shows that acceleration is always opposite to displacement and directed towards equilibrium",
    shmConditionsAnchor:
      "simple harmonic motion requires a restoring acceleration directly proportional to displacement from equilibrium and always directed towards equilibrium",
    phaseLeadStackedAnchor:
      "velocity leads displacement by a quarter period while acceleration is half a period out of phase with displacement",
    energyCycleQualAnchor:
      "kinetic energy is maximum at equilibrium and zero at amplitude extremes while potential energy peaks twice per cycle and total energy remains constant",
    phaseAngleMeaningAnchor:
      "a positive phase angle phi in radians shifts the sinusoidal oscillation earlier in time so displacement is non-zero at t equals zero",
  };

  if (mode === "phase-angle-hl") {
    const x0Cm = spec.amplitudeX0Cm as number;
    const x0M = x0Cm * 1e-2;
    const omega = spec.omegaRadS as number;
    const phi = spec.phasePhiRad as number;
    const t = spec.evalTimeS as number;
    const m = spec.massKg as number;
    const phaseArg = omega * t + phi;
    const xAtTCm = x0Cm * Math.sin(phaseArg);
    const xAtTM = xAtTCm * 1e-2;
    const vAtTMs = omega * x0M * Math.cos(phaseArg);
    const aAtTMs2 = -omega * omega * xAtTM;
    const vMaxMs = omega * x0M;
    const aMaxMs2 = omega * omega * x0M;
    const eTotalJ = 0.5 * m * omega * omega * x0M * x0M;
    const eTotalMJ = eTotalJ * 1000;
    const epAtTJ = 0.5 * m * omega * omega * xAtTM * xAtTM;
    const ekAtTJ = eTotalJ - epAtTJ;
    const xInitCm = x0Cm * Math.sin(phi);

    return {
      solverId: "sixthphysics/ib-partial-complete/c1-shm-phase-angle-graphs/1.0.0",
      quantities: {
        ...sharedAnchors,
        amplitudeX0Cm: x0Cm,
        amplitudeX0M: x0M,
        omegaRadS: omega,
        phasePhiRad: phi,
        evalTimeS: t,
        massKg: m,
        periodS: (2 * Math.PI) / omega,
        xInitialCm: xInitCm,
        xAtTCm,
        xAtTM,
        vAtTMs,
        vAtTMagMs: Math.abs(vAtTMs),
        aAtTMs2,
        vMaxMs,
        aMaxMs2,
        totalEnergyJ: eTotalJ,
        totalEnergyMJ: eTotalMJ,
        epAtTJ,
        epAtTMJ: epAtTJ * 1000,
        ekAtTJ,
        ekAtTMJ: ekAtTJ * 1000,
        noPhaseTrapXCm: x0Cm * Math.sin(omega * t),
        noPhaseTrapVMs: omega * x0M * Math.cos(omega * t),
        noHalfEnergyTrapMJ: m * omega * omega * x0M * x0M * 1000,
      },
      publicNumbers: [x0Cm, omega, phi, t, m],
    };
  }

  const x0Cm = spec.amplitudeX0Cm as number;
  const x0M = x0Cm * 1e-2;
  const T = spec.periodS as number;
  const freq = 1 / T;
  const omega = (2 * Math.PI) / T;
  const aMax = omega * omega * x0M;
  const vMax = omega * x0M;

  return {
    solverId: "sixthphysics/ib-partial-complete/c1-shm-phase-angle-graphs/1.0.0",
    quantities: {
      ...sharedAnchors,
      amplitudeX0Cm: x0Cm,
      periodS: T,
      freqHz: freq,
      omegaRadS: omega,
      aMaxMs2: aMax,
      vMaxMs: vMax,
      energyOscFreqHz: 2 * freq,
      noSquareOmegaTrapAMax: omega * x0M,
      cmUnitsTrapAMax: omega * omega * x0Cm,
    },
    publicNumbers: [x0Cm, T],
  };
}

function renderC1ShmSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "phase-angle-hl" | "stacked-kinematics-sl" | "energy-cycle-sl";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [arrowMarkerDef("ib-c1-ink", PALETTE.ink)].join("");
  const lines: string[] = [];

  if (mode === "phase-angle-hl") {
    const x0Cm = spec.amplitudeX0Cm as number;
    const omega = spec.omegaRadS as number;
    const phi = spec.phasePhiRad as number;
    const T = (2 * Math.PI) / omega;
    const showX0 = !hidden.has("amplitudeX0Cm");
    const showOmega = !hidden.has("omegaRadS");
    const showPhi = !hidden.has("phasePhiRad");

    lines.push(
      svgText(24, 24, "HL Simple Harmonic Motion with Non-Zero Phase Angle ϕ (Radians)", {
        size: 13,
        weight: 700,
      }),
    );

    const x0 = 72;
    const yMid = 186;
    const pw = 350;
    const ampPx = 96;
    const tMax = T * 1.5;

    lines.push(`<line x1="${x0}" y1="${yMid}" x2="${x0 + pw + 10}" y2="${yMid}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid + ampPx + 24}" x2="${x0}" y2="${yMid - ampPx - 22}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid - ampPx}" x2="${x0 + pw}" y2="${yMid - ampPx}" stroke="${PALETTE.grid}" stroke-width="1" stroke-dasharray="4,3"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid + ampPx}" x2="${x0 + pw}" y2="${yMid + ampPx}" stroke="${PALETTE.grid}" stroke-width="1" stroke-dasharray="4,3"/>`);
    lines.push(svgText(x0 + pw / 2, 336, "Time t (s)", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(svgText(22, yMid, "x (cm)", { size: 11.5, weight: 600, anchor: "middle", rotate: `rotate(-90 22 ${yMid})` }));

    lines.push(svgText(x0 - 8, yMid - ampPx + 4, showX0 ? `+${fmtSvgNum(x0Cm)}` : "+x₀", { size: 10.5, weight: 600, anchor: "end" }));
    lines.push(svgText(x0 - 8, yMid + ampPx + 4, showX0 ? `−${fmtSvgNum(x0Cm)}` : "−x₀", { size: 10.5, weight: 600, anchor: "end" }));
    if (showX0) publicNumbers.push(x0Cm);

    // Reference sin(omega t) dashed
    const refPts: [number, number][] = [];
    const shiftPts: [number, number][] = [];
    for (let i = 0; i <= 72; i += 1) {
      const t = (tMax * i) / 72;
      const px = x0 + (t / tMax) * pw;
      refPts.push([px, yMid - ampPx * Math.sin(omega * t)]);
      shiftPts.push([px, yMid - ampPx * Math.sin(omega * t + phi)]);
    }
    lines.push(`<path d="${polylinePath(refPts)}" fill="none" stroke="${PALETTE.subtle}" stroke-width="1.6" stroke-dasharray="6,4"/>`);
    lines.push(`<path d="${polylinePath(shiftPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.8"/>`);

    // Initial point at t = 0
    const yInit = yMid - ampPx * Math.sin(phi);
    lines.push(`<circle cx="${x0}" cy="${fc(yInit)}" r="5" fill="${PALETTE.red}"/>`);
    lines.push(svgText(x0 + 10, yInit - 6, "x(0) = x₀ sin ϕ", { size: 10.5, fill: PALETTE.red, weight: 700 }));

    // Info card
    lines.push(`<rect x="442" y="46" width="178" height="270" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(456, 70, "SHM Parameters", { size: 12, weight: 700 }));
    lines.push(`<line x1="456" y1="80" x2="606" y2="80" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    const x0Lbl = showX0 ? `x₀ = ${fmtSvgNum(x0Cm)} cm` : "Amplitude x₀";
    const wLbl = showOmega ? `ω = ${fmtSvgNum(omega)} rad s⁻¹` : "Angular frequency ω";
    const phiLbl = showPhi ? `ϕ = ${fmtSvgNum(phi)} rad` : "Phase angle ϕ (rad)";
    if (showOmega) publicNumbers.push(omega);
    if (showPhi) publicNumbers.push(phi);
    publicLabels.push(x0Lbl, wLbl, phiLbl);
    lines.push(svgText(456, 108, x0Lbl, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
    lines.push(svgText(456, 136, wLbl, { size: 11.5, weight: 600 }));
    lines.push(svgText(456, 164, phiLbl, { size: 11.5, fill: PALETTE.red, weight: 600 }));
    lines.push(svgText(456, 206, "Solid: x = x₀ sin(ωt + ϕ)", { size: 10.5, fill: PALETTE.blue }));
    lines.push(svgText(456, 228, "Dashed: x = x₀ sin(ωt)", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "optics-shm",
      svgMarkup: svgWrap("Simple harmonic motion displacement-time graph with non-zero phase angle phi", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "stacked-kinematics-sl") {
    const x0Cm = spec.amplitudeX0Cm as number;
    const T = spec.periodS as number;
    const showX0 = !hidden.has("amplitudeX0Cm");
    const showT = !hidden.has("periodS");

    lines.push(svgText(24, 24, "Stacked SHM Graphs: Displacement x, Velocity v, and Acceleration a", { size: 13, weight: 700 }));
    const x0 = 88;
    const pw = 360;
    const panelRows = [
      { cy: 90, label: "x", color: PALETTE.blue, fn: (u: number) => Math.sin(2 * Math.PI * u) },
      { cy: 186, label: "v", color: PALETTE.teal, fn: (u: number) => Math.cos(2 * Math.PI * u) },
      { cy: 282, label: "a", color: PALETTE.red, fn: (u: number) => -Math.sin(2 * Math.PI * u) },
    ] as const;

    // Vertical quarter-period markers
    for (let q = 1; q <= 4; q += 1) {
      const gx = x0 + (pw * q) / 4;
      lines.push(`<line x1="${fc(gx)}" y1="50" x2="${fc(gx)}" y2="322" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
      const qLbl = q === 4 ? (showT ? `T = ${fmtSvgNum(T)} s` : "T") : q === 2 ? "T/2" : `${q}T/4`;
      lines.push(svgText(gx, 340, qLbl, { size: 10.5, fill: PALETTE.muted, anchor: "middle", weight: 600 }));
    }
    if (showT) publicNumbers.push(T);

    for (const row of panelRows) {
      lines.push(`<line x1="${x0}" y1="${row.cy}" x2="${x0 + pw + 10}" y2="${row.cy}" stroke="${PALETTE.ink}" stroke-width="1.4" marker-end="url(#ib-c1-ink)"/>`);
      lines.push(`<line x1="${x0}" y1="${row.cy + 36}" x2="${x0}" y2="${row.cy - 36}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
      lines.push(svgText(x0 - 16, row.cy + 4, row.label, { size: 12.5, fill: row.color, weight: 700, anchor: "end", italic: true }));
      const pts: [number, number][] = [];
      for (let i = 0; i <= 64; i += 1) {
        const u = i / 64;
        pts.push([x0 + u * pw, row.cy - 30 * row.fn(u)]);
      }
      lines.push(`<path d="${polylinePath(pts)}" fill="none" stroke="${row.color}" stroke-width="2.4"/>`);
    }

    lines.push(`<rect x="468" y="54" width="150" height="262" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(482, 78, "Oscillator Data", { size: 12, weight: 700 }));
    lines.push(`<line x1="482" y1="88" x2="604" y2="88" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    const x0Txt = showX0 ? `x₀ = ${fmtSvgNum(x0Cm)} cm` : "Amplitude x₀";
    const tTxt = showT ? `Period T = ${fmtSvgNum(T)} s` : "Period T";
    if (showX0) publicNumbers.push(x0Cm);
    publicLabels.push(x0Txt, tTxt);
    lines.push(svgText(482, 118, x0Txt, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
    lines.push(svgText(482, 146, tTxt, { size: 11.5, fill: PALETTE.teal, weight: 600 }));
    lines.push(svgText(482, 186, "Defining law:", { size: 10.5, fill: PALETTE.muted }));
    lines.push(svgText(482, 206, "a = −ω²x", { size: 12, fill: PALETTE.red, weight: 700 }));

    return {
      visualFamily: "optics-shm",
      svgMarkup: svgWrap("Stacked displacement velocity and acceleration versus time graphs for SHM", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // energy-cycle-sl
  lines.push(svgText(24, 24, "Qualitative Energy Transfers During Simple Harmonic Motion", { size: 13, weight: 700 }));
  // Left panel: Energy vs displacement x
  lines.push(`<rect x="24" y="44" width="286" height="286" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(167, 68, "Energy vs Displacement x", { size: 11.5, weight: 700, anchor: "middle" }));
  const cx = 167;
  const ey0 = 286;
  const halfW = 104;
  const eH = 168;
  lines.push(`<line x1="${cx - halfW - 14}" y1="${ey0}" x2="${cx + halfW + 18}" y2="${ey0}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
  lines.push(`<line x1="${cx}" y1="${ey0 + 10}" x2="${cx}" y2="${ey0 - eH - 22}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
  lines.push(`<line x1="${cx - halfW}" y1="${ey0 - eH}" x2="${cx + halfW}" y2="${ey0 - eH}" stroke="${PALETTE.ink}" stroke-width="2" stroke-dasharray="6,3"/>`);

  const epPts: [number, number][] = [];
  const ekPts: [number, number][] = [];
  for (let i = -24; i <= 24; i += 1) {
    const u = i / 24;
    const px = cx + u * halfW;
    epPts.push([px, ey0 - u * u * eH]);
    ekPts.push([px, ey0 - (1 - u * u) * eH]);
  }
  lines.push(`<path d="${polylinePath(epPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`);
  lines.push(`<path d="${polylinePath(ekPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
  lines.push(svgText(cx - halfW, ey0 + 18, "−x₀", { size: 11, weight: 700, anchor: "middle" }));
  lines.push(svgText(cx + halfW, ey0 + 18, "+x₀", { size: 11, weight: 700, anchor: "middle" }));
  lines.push(svgSubText(cx + halfW - 22, ey0 - eH - 8, "E", "T", "", { size: 11, fill: PALETTE.ink }));
  lines.push(svgSubText(cx - 56, ey0 - eH + 34, "E", "p", "", { size: 11.5, fill: PALETTE.blue }));
  lines.push(svgSubText(cx + 22, ey0 - eH + 34, "E", "k", "", { size: 11.5, fill: PALETTE.red }));

  // Right panel: Energy vs time t over one period T (2 full energy cycles)
  lines.push(`<rect x="330" y="44" width="286" height="286" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(473, 68, "Energy Over One Full Cycle T", { size: 11.5, weight: 700, anchor: "middle" }));
  const tx0 = 362;
  const tw = 226;
  lines.push(`<line x1="${tx0}" y1="${ey0}" x2="${tx0 + tw + 12}" y2="${ey0}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
  lines.push(`<line x1="${tx0}" y1="${ey0 + 10}" x2="${tx0}" y2="${ey0 - eH - 22}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c1-ink)"/>`);
  lines.push(`<line x1="${tx0}" y1="${ey0 - eH}" x2="${tx0 + tw}" y2="${ey0 - eH}" stroke="${PALETTE.ink}" stroke-width="2" stroke-dasharray="6,3"/>`);

  const eptPts: [number, number][] = [];
  const ektPts: [number, number][] = [];
  for (let i = 0; i <= 60; i += 1) {
    const u = i / 60;
    const px = tx0 + u * tw;
    const s2 = Math.sin(2 * Math.PI * u) ** 2;
    eptPts.push([px, ey0 - s2 * eH]);
    ektPts.push([px, ey0 - (1 - s2) * eH]);
  }
  lines.push(`<path d="${polylinePath(eptPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`);
  lines.push(`<path d="${polylinePath(ektPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.5"/>`);
  lines.push(svgText(tx0 + tw / 2, ey0 + 18, "T/2", { size: 10.5, weight: 600, anchor: "middle" }));
  lines.push(svgText(tx0 + tw, ey0 + 18, "T", { size: 10.5, weight: 600, anchor: "middle" }));
  lines.push(svgText(473, 320, "Red: kinetic Ek   |   Blue: potential Ep", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

  return {
    visualFamily: "optics-shm",
    svgMarkup: svgWrap("Qualitative kinetic potential and total energy variation during SHM", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const c1ShmPlugin: DomainKindPlugin = {
  domain: "optics-shm",
  kind: "ib-c1-shm-phase-angle-graphs",
  summary:
    "IB Physics 2025 C.1 SL defining SHM equation a = -ω²x, minus-sign meaning, stacked x-t/v-t/a-t & qualitative energy-cycle graphs, plus HL phase angle ϕ (radians) in x = x₀ sin(ωt + ϕ) and v = ωx₀ cos(ωt + ϕ).",
  requiredFields: c1ShmFields,
  optionalFields: c1ShmOptionalFields,
  physicalConstraints: [
    "Strictly IB symbols x₀ for amplitude and ϕ (radians) for phase angle",
    "SL vs HL strictly separated: phase angle ϕ and quantitative energy are HL only",
  ],
  probeSpecs: [
    {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "phase-angle-hl",
      amplitudeX0Cm: 12,
      omegaRadS: 4.0,
      phasePhiRad: 0.785,
      evalTimeS: 0.4,
      massKg: 0.25,
    },
    {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "stacked-kinematics-sl",
      amplitudeX0Cm: 8.0,
      periodS: 1.6,
    },
    {
      kind: "ib-c1-shm-phase-angle-graphs",
      mode: "energy-cycle-sl",
      amplitudeX0Cm: 10.0,
      periodS: 2.0,
    },
  ],
  validate: validateC1Shm,
  solve: solveC1Shm,
  renderSvg: renderC1ShmSvg,
};

/* ========================================================================== */
/*  6. ib-c2-wave-model-em-sound (waves, IB C.2 SL)                           */
/* ========================================================================== */

const c2WaveFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-c2-wave-model-em-sound"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["transverse-particle", "longitudinal-sound", "em-spectrum"],
  },
];

const c2WaveOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "wavelengthCm", type: "number", unit: "cm", bounds: "4 <= lambda <= 40" },
  { name: "periodMs", type: "number", unit: "ms", bounds: "2 <= T <= 50" },
  { name: "amplitudeMm", type: "number", unit: "mm", bounds: "0.1 <= A <= 20" },
  { name: "travelDirection", type: "string", enumValues: ["right", "left"] },
  { name: "frequencyHz", type: "number", unit: "Hz", bounds: "150 <= f <= 2000" },
  { name: "soundSpeedMs", type: "number", unit: "m s^-1", bounds: "320 <= v <= 1500" },
  {
    name: "emBand",
    type: "string",
    enumValues: ["radio", "microwave", "infrared", "visible", "ultraviolet", "xray", "gamma"],
  },
  { name: "emWavelengthExp", type: "number", bounds: "-14 <= exp <= 2" },
  { name: "emWavelengthMantissa", type: "number", bounds: "1.0 <= mant <= 9.5" },
];

function validateC2Wave(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-c2-wave-model-em-sound") {
    issues.push('kind must be "ib-c2-wave-model-em-sound"');
  }
  const mode = spec.mode;
  if (mode === "transverse-particle") {
    if (!isPosNum(spec.wavelengthCm) || spec.wavelengthCm < 4 || spec.wavelengthCm > 40) {
      issues.push("wavelengthCm must lie within [4, 40] cm");
    }
    if (!isPosNum(spec.periodMs) || spec.periodMs < 2 || spec.periodMs > 50) {
      issues.push("periodMs must lie within [2, 50] ms");
    }
    if (!isPosNum(spec.amplitudeMm) || spec.amplitudeMm < 1 || spec.amplitudeMm > 20) {
      issues.push("amplitudeMm must lie within [1, 20] mm");
    }
    if (spec.travelDirection !== "right" && spec.travelDirection !== "left") {
      issues.push('travelDirection must be "right" or "left"');
    }
  } else if (mode === "longitudinal-sound") {
    if (!isPosNum(spec.frequencyHz) || spec.frequencyHz < 150 || spec.frequencyHz > 2000) {
      issues.push("frequencyHz must lie within [150, 2000] Hz");
    }
    if (!isPosNum(spec.soundSpeedMs) || spec.soundSpeedMs < 320 || spec.soundSpeedMs > 1500) {
      issues.push("soundSpeedMs must lie within [320, 1500] m s^-1");
    }
    if (!isPosNum(spec.amplitudeMm) || spec.amplitudeMm < 0.1 || spec.amplitudeMm > 5) {
      issues.push("amplitudeMm must lie within [0.1, 5] mm");
    }
  } else if (mode === "em-spectrum") {
    const validBands = ["radio", "microwave", "infrared", "visible", "ultraviolet", "xray", "gamma"];
    if (typeof spec.emBand !== "string" || !validBands.includes(spec.emBand)) {
      issues.push("emBand must be a valid IB electromagnetic spectrum region");
    }
    if (!isFiniteNum(spec.emWavelengthExp) || spec.emWavelengthExp < -14 || spec.emWavelengthExp > 2) {
      issues.push("emWavelengthExp must lie within [-14, 2]");
    }
    if (
      !isPosNum(spec.emWavelengthMantissa) ||
      spec.emWavelengthMantissa < 1.0 ||
      spec.emWavelengthMantissa > 9.5
    ) {
      issues.push("emWavelengthMantissa must lie within [1.0, 9.5]");
    }
  } else {
    issues.push('mode must be "transverse-particle", "longitudinal-sound", or "em-spectrum"');
  }
  return { valid: issues.length === 0, issues };
}

const EM_BAND_DESCRIPTIONS: Readonly<Record<string, string>> = {
  radio: "radio waves with approximate wavelength order greater than ten to the minus one metres",
  microwave: "microwaves with approximate wavelength order around ten to the minus two metres",
  infrared: "infrared radiation with approximate wavelength order around ten to the minus five metres",
  visible: "visible light with wavelength between four hundred and seven hundred nanometres",
  ultraviolet: "ultraviolet radiation with approximate wavelength order around ten to the minus eight metres",
  xray: "X-rays with approximate wavelength order around ten to the minus ten metres",
  gamma: "gamma rays with approximate wavelength order below ten to the minus twelve metres",
};

function solveC2Wave(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "transverse-particle" | "longitudinal-sound" | "em-spectrum";
  const sharedAnchors: VerifiedQuantityMap = {
    transverseVsLongitudinalAnchor:
      "in a transverse wave particles oscillate perpendicular to energy transfer whereas in a longitudinal wave particles oscillate parallel to energy transfer",
    compressionRarefactionAnchor:
      "a compression has particles displaced closest together at maximum pressure whereas a rarefaction has particles spread furthest apart at minimum pressure",
    mechVsEmAnchor:
      "mechanical waves require a material medium and transfer energy via particle interactions whereas electromagnetic waves consist of transverse oscillating electric and magnetic fields propagating through vacuum",
    energyWithoutMatterAnchor:
      "travelling waves transfer energy across space while particles of the medium oscillate about fixed equilibrium positions with zero net transport of matter",
  };

  if (mode === "transverse-particle") {
    const lamCm = spec.wavelengthCm as number;
    const tMs = spec.periodMs as number;
    const ampMm = spec.amplitudeMm as number;
    const dir = spec.travelDirection as "right" | "left";
    const lamM = lamCm * 1e-2;
    const tS = tMs * 1e-3;
    const freqHz = 1 / tS;
    const speedMs = lamM * freqHz;

    return {
      solverId: "sixthphysics/ib-partial-complete/c2-wave-model-em-sound/1.0.0",
      quantities: {
        ...sharedAnchors,
        wavelengthCm: lamCm,
        wavelengthM: lamM,
        periodMs: tMs,
        periodS: tS,
        amplitudeMm: ampMm,
        frequencyHz: freqHz,
        waveSpeedMs: speedMs,
        particleAtHalfLamAnchor:
          dir === "right"
            ? "moving upwards through equilibrium because the approaching crest lies immediately to its left"
            : "moving downwards through equilibrium because the approaching trough lies immediately to its right",
        cmMsTrapSpeedMs: lamCm / tMs,
        productTrapSpeedMs: lamM * tS,
      },
      publicNumbers: [lamCm, tMs, ampMm],
    };
  }

  if (mode === "longitudinal-sound") {
    const f = spec.frequencyHz as number;
    const v = spec.soundSpeedMs as number;
    const ampMm = spec.amplitudeMm as number;
    const lamM = v / f;
    const halfLamM = lamM / 2;
    const tMs = 1000 / f;

    return {
      solverId: "sixthphysics/ib-partial-complete/c2-wave-model-em-sound/1.0.0",
      quantities: {
        ...sharedAnchors,
        frequencyHz: f,
        soundSpeedMs: v,
        amplitudeMm: ampMm,
        wavelengthM: lamM,
        wavelengthCm: lamM * 100,
        compressionToRarefactionM: halfLamM,
        compressionToRarefactionCm: halfLamM * 100,
        periodMs: tMs,
        fullWaveTrapCompRareM: lamM,
        quarterWaveTrapCompRareM: lamM / 4,
      },
      publicNumbers: [f, v, ampMm],
    };
  }

  const band = spec.emBand as string;
  const exp = spec.emWavelengthExp as number;
  const mant = spec.emWavelengthMantissa as number;
  const lamM = mant * 10 ** exp;
  const freqHz = IB_SPEED_C / lamM;
  const periodS = lamM / IB_SPEED_C;

  return {
    solverId: "sixthphysics/ib-partial-complete/c2-wave-model-em-sound/1.0.0",
    quantities: {
      ...sharedAnchors,
      emWavelengthM: lamM,
      emWavelengthExp: exp,
      emWavelengthMantissa: mant,
      emFrequencyHz: freqHz,
      emPeriodS: periodS,
      emBandAnchor: EM_BAND_DESCRIPTIONS[band] ?? band,
      invertedFreqTrapHz: lamM / IB_SPEED_C,
      speedErrorTrapHz: (340 / lamM),
    },
    publicNumbers: [lamM, IB_SPEED_C],
  };
}

function renderC2WaveSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "transverse-particle" | "longitudinal-sound" | "em-spectrum";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-c2-ink", PALETTE.ink),
    arrowMarkerDef("ib-c2-blue", PALETTE.blue),
    arrowMarkerDef("ib-c2-red", PALETTE.red),
    arrowMarkerDef("ib-c2-teal", PALETTE.teal),
  ].join("");
  const lines: string[] = [];

  if (mode === "transverse-particle") {
    const lamCm = spec.wavelengthCm as number;
    const tMs = spec.periodMs as number;
    const ampMm = spec.amplitudeMm as number;
    const dir = spec.travelDirection as "right" | "left";
    const showLam = !hidden.has("wavelengthCm") && !hidden.has("wavelengthM");
    const showT = !hidden.has("periodMs") && !hidden.has("periodS");
    const showA = !hidden.has("amplitudeMm");

    lines.push(svgText(24, 24, "Transverse Travelling Wave: Spatial Profile y(x) and Particle Trace y(t)", { size: 13, weight: 700 }));

    // Top panel: y(x)
    lines.push(`<rect x="24" y="38" width="592" height="146" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const x0 = 76;
    const yMid1 = 114;
    const pw = 490;
    const ampPx = 42;
    lines.push(`<line x1="${x0}" y1="${yMid1}" x2="${x0 + pw + 12}" y2="${yMid1}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid1 + ampPx + 14}" x2="${x0}" y2="${yMid1 - ampPx - 14}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);
    lines.push(svgText(x0 + pw + 8, yMid1 + 16, "x (cm)", { size: 10.5, weight: 600, anchor: "end" }));
    lines.push(svgText(x0 - 10, yMid1 - ampPx - 4, "y", { size: 11, weight: 700, anchor: "end", italic: true }));

    const ptsX: [number, number][] = [];
    for (let i = 0; i <= 80; i += 1) {
      const u = i / 80;
      ptsX.push([x0 + u * pw, yMid1 - ampPx * Math.sin(4 * Math.PI * u)]);
    }
    lines.push(`<path d="${polylinePath(ptsX)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`);

    // Wavelength brace (half pw = 1 wavelength)
    const lamPx = pw / 2;
    lines.push(`<line x1="${x0}" y1="54" x2="${x0 + lamPx}" y2="54" stroke="${PALETTE.teal}" stroke-width="1.6" marker-start="url(#ib-c2-teal)" marker-end="url(#ib-c2-teal)"/>`);
    const lamLbl = showLam ? `λ = ${fmtSvgNum(lamCm)} cm` : "Wavelength λ";
    if (showLam) {
      publicNumbers.push(lamCm);
      publicLabels.push(lamLbl);
    }
    lines.push(svgText(x0 + lamPx / 2, 50, lamLbl, { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

    // Wave velocity direction arrow
    const arrX1 = dir === "right" ? 410 : 510;
    const arrX2 = dir === "right" ? 510 : 410;
    lines.push(`<line x1="${arrX1}" y1="54" x2="${arrX2}" y2="54" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#ib-c2-red)"/>`);
    lines.push(svgText(460, 48, `Wave travel (${dir})`, { size: 10, fill: PALETTE.red, weight: 700, anchor: "middle" }));

    // Highlighted medium particle P at x = λ/2
    const pX = x0 + lamPx / 2;
    lines.push(`<circle cx="${fc(pX)}" cy="${yMid1}" r="5" fill="${PALETTE.red}"/>`);
    lines.push(svgText(pX + 9, yMid1 - 8, "P", { size: 11.5, fill: PALETTE.red, weight: 700 }));

    // Bottom panel: y(t) for a single particle
    lines.push(`<rect x="24" y="198" width="592" height="146" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const yMid2 = 274;
    lines.push(`<line x1="${x0}" y1="${yMid2}" x2="${x0 + pw + 12}" y2="${yMid2}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid2 + ampPx + 14}" x2="${x0}" y2="${yMid2 - ampPx - 14}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);
    lines.push(svgText(x0 + pw + 8, yMid2 + 16, "t (ms)", { size: 10.5, weight: 600, anchor: "end" }));
    lines.push(svgText(x0 - 10, yMid2 - ampPx - 4, "y", { size: 11, weight: 700, anchor: "end", italic: true }));
    lines.push(svgText(x0 - 8, yMid2 - ampPx + 4, showA ? `+${fmtSvgNum(ampMm)} mm` : "+A", { size: 9.5, anchor: "end", fill: PALETTE.muted }));
    if (showA) publicNumbers.push(ampMm);

    const ptsT: [number, number][] = [];
    for (let i = 0; i <= 80; i += 1) {
      const u = i / 80;
      ptsT.push([x0 + u * pw, yMid2 - ampPx * Math.sin(4 * Math.PI * u)]);
    }
    lines.push(`<path d="${polylinePath(ptsT)}" fill="none" stroke="${PALETTE.violet}" stroke-width="2.5"/>`);
    lines.push(`<line x1="${x0}" y1="214" x2="${x0 + lamPx}" y2="214" stroke="${PALETTE.violet}" stroke-width="1.6" marker-start="url(#ib-c2-blue)" marker-end="url(#ib-c2-blue)"/>`);
    const tLbl = showT ? `Period T = ${fmtSvgNum(tMs)} ms` : "Period T";
    if (showT) {
      publicNumbers.push(tMs);
      publicLabels.push(tLbl);
    }
    lines.push(svgText(x0 + lamPx / 2, 210, tLbl, { size: 10.5, fill: PALETTE.violet, weight: 700, anchor: "middle" }));

    return {
      visualFamily: "waves",
      svgMarkup: svgWrap("Transverse travelling wave y(x) spatial profile paired with y(t) particle oscillation trace", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "longitudinal-sound") {
    const f = spec.frequencyHz as number;
    const v = spec.soundSpeedMs as number;
    const showF = !hidden.has("frequencyHz");
    const showV = !hidden.has("soundSpeedMs");

    lines.push(svgText(24, 24, "Longitudinal Sound Wave: Compressions, Rarefactions, and Displacement", { size: 13, weight: 700 }));

    // Top tube: air molecules bunched at compressions C and spaced at rarefactions R
    lines.push(`<rect x="44" y="46" width="552" height="114" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(60, 66, "Instantaneous particle positions (oscillation parallel to wave travel)", { size: 11, fill: PALETTE.muted, weight: 600 }));

    const xLeft = 72;
    const span = 496;
    const numCols = 32;
    for (let i = 0; i <= numCols; i += 1) {
      const u = i / numCols; // 2 wavelengths across span
      const disp = 12 * Math.sin(4 * Math.PI * u);
      const px = xLeft + u * span + disp;
      for (const py of [86, 104, 122]) {
        lines.push(`<circle cx="${fc(px)}" cy="${py}" r="3.2" fill="${PALETTE.blue}"/>`);
      }
    }
    // Mark C (where displacement goes + to -, i.e., u = 0.25, 0.75) and R (u = 0, 0.5, 1.0)
    for (const [uPos, tag, col] of [
      [0.25, "C", PALETTE.red],
      [0.5, "R", PALETTE.teal],
      [0.75, "C", PALETTE.red],
    ] as const) {
      const cx = xLeft + uPos * span;
      lines.push(svgText(cx, 148, tag, { size: 12, fill: col, weight: 700, anchor: "middle" }));
    }

    // Bottom graph: longitudinal displacement s(x) aligned directly underneath
    lines.push(`<rect x="44" y="176" width="552" height="162" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const yMid = 258;
    lines.push(`<line x1="${xLeft}" y1="${yMid}" x2="${xLeft + span + 10}" y2="${yMid}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);
    lines.push(`<line x1="${xLeft}" y1="${yMid + 48}" x2="${xLeft}" y2="${yMid - 48}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c2-ink)"/>`);

    const sPts: [number, number][] = [];
    for (let i = 0; i <= 80; i += 1) {
      const u = i / 80;
      sPts.push([xLeft + u * span, yMid - 40 * Math.sin(4 * Math.PI * u)]);
    }
    lines.push(`<path d="${polylinePath(sPts)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.5"/>`);
    lines.push(svgText(xLeft + 10, 196, showF ? `f = ${fmtSvgNum(f)} Hz` : "Frequency f", { size: 11.5, fill: PALETTE.blue, weight: 700 }));
    lines.push(svgText(xLeft + 150, 196, showV ? `Wave speed v = ${fmtSvgNum(v)} m s⁻¹` : "Wave speed v", { size: 11.5, fill: PALETTE.ink, weight: 700 }));
    if (showF) publicNumbers.push(f);
    if (showV) publicNumbers.push(v);
    lines.push(svgText(xLeft + span, 196, "C = compression, R = rarefaction", { size: 10.5, fill: PALETTE.muted, anchor: "end" }));
    lines.push(svgText(xLeft + span / 2, 328, "Distance along wave x (C to adjacent C = λ; C to adjacent R = λ/2)", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    return {
      visualFamily: "waves",
      svgMarkup: svgWrap("Longitudinal sound wave compression and rarefaction particle diagram aligned with displacement graph", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // em-spectrum
  const exp = spec.emWavelengthExp as number;
  const mant = spec.emWavelengthMantissa as number;
  const lamM = mant * 10 ** exp;
  const showLam = !hidden.has("emWavelengthM") && !hidden.has("emWavelengthExp");

  lines.push(svgText(24, 24, "Electromagnetic Spectrum: Approximate Wavelength Orders of Magnitude", { size: 13, weight: 700 }));
  lines.push(`<rect x="24" y="48" width="592" height="282" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);

  // 7 bands from Radio (10^3 m) on left to Gamma (10^-15 m) on right
  const barX = 48;
  const barY = 128;
  const barW = 544;
  const barH = 58;
  const bands = [
    { name: "Radio", fill: "#dbeafe", stroke: "#1d4ed8", wFrac: 0.19, expLabel: "> 10⁻¹ m" },
    { name: "Microwave", fill: "#ccfbf1", stroke: "#0f766e", wFrac: 0.14, expLabel: "10⁻² m" },
    { name: "Infrared", fill: "#fef3c7", stroke: "#b45309", wFrac: 0.16, expLabel: "10⁻⁵ m" },
    { name: "Vis", fill: "#dcfce7", stroke: "#15803d", wFrac: 0.08, expLabel: "10⁻⁷ m" },
    { name: "UV", fill: "#ede9fe", stroke: "#6d28d9", wFrac: 0.12, expLabel: "10⁻⁸ m" },
    { name: "X-ray", fill: "#fee2e2", stroke: "#dc2626", wFrac: 0.16, expLabel: "10⁻¹⁰ m" },
    { name: "Gamma", fill: "#f1f5f9", stroke: "#334155", wFrac: 0.15, expLabel: "< 10⁻¹² m" },
  ] as const;

  let curX = barX;
  for (const b of bands) {
    const bw = b.wFrac * barW;
    lines.push(`<rect x="${fc(curX)}" y="${barY}" width="${fc(bw)}" height="${barH}" fill="${b.fill}" stroke="${b.stroke}" stroke-width="1.6"/>`);
    lines.push(svgText(curX + bw / 2, barY + 26, b.name, { size: 11, fill: b.stroke, weight: 700, anchor: "middle" }));
    lines.push(svgText(curX + bw / 2, barY + 46, b.expLabel, { size: 9.5, fill: PALETTE.ink, weight: 600, anchor: "middle" }));
    curX += bw;
  }

  // Arrows for increasing wavelength (left) & increasing frequency (right)
  lines.push(`<line x1="560" y1="86" x2="80" y2="86" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#ib-c2-blue)"/>`);
  lines.push(svgText(320, 78, "Increasing wavelength λ", { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

  lines.push(`<line x1="80" y1="224" x2="560" y2="224" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#ib-c2-red)"/>`);
  lines.push(svgText(320, 244, "Increasing frequency f (c = fλ = 3.00 × 10⁸ m s⁻¹ in vacuum)", { size: 11.5, fill: PALETTE.red, weight: 700, anchor: "middle" }));
  publicNumbers.push(IB_SPEED_C);

  if (showLam) {
    const lamTxt = `Selected wave wavelength: λ = ${fmtSvgNum(lamM)} m`;
    publicNumbers.push(lamM);
    publicLabels.push(lamTxt);
    lines.push(svgText(320, 286, lamTxt, { size: 12, fill: PALETTE.ink, weight: 700, anchor: "middle" }));
  } else {
    lines.push(svgText(320, 286, "All electromagnetic waves are transverse and travel at c in vacuum", { size: 11, fill: PALETTE.muted, anchor: "middle" }));
  }

  return {
    visualFamily: "waves",
    svgMarkup: svgWrap("Electromagnetic spectrum wavelength orders of magnitude diagram", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const c2WavePlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "ib-c2-wave-model-em-sound",
  summary:
    "IB Physics 2025 C.2 transverse vs longitudinal travelling wave particle-motion diagrams y(x)/y(t), sound compressions/rarefactions, mechanical vs electromagnetic waves, and EM spectrum wavelength orders of magnitude (zero polarization).",
  requiredFields: c2WaveFields,
  optionalFields: c2WaveOptionalFields,
  physicalConstraints: [
    "Strictly IB C.2 SL scope: zero polarization / Malus law",
    "c = 3.00 × 10^8 m s^-1 for EM waves in vacuum",
  ],
  probeSpecs: [
    {
      kind: "ib-c2-wave-model-em-sound",
      mode: "transverse-particle",
      wavelengthCm: 16,
      periodMs: 20,
      amplitudeMm: 6,
      travelDirection: "right",
    },
    {
      kind: "ib-c2-wave-model-em-sound",
      mode: "longitudinal-sound",
      frequencyHz: 680,
      soundSpeedMs: 340,
      amplitudeMm: 0.5,
    },
    {
      kind: "ib-c2-wave-model-em-sound",
      mode: "em-spectrum",
      emBand: "microwave",
      emWavelengthMantissa: 3.0,
      emWavelengthExp: -2,
    },
  ],
  validate: validateC2Wave,
  solve: solveC2Wave,
  renderSvg: renderC2WaveSvg,
};

/* ========================================================================== */
/*  7. ib-c3-wavefronts-diffraction-multislit (waves, IB C.3 SL + HL)         */
/* ========================================================================== */

const c3WavePhenFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-c3-wavefronts-diffraction-multislit"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["wavefront-refract-diffract", "pulse-superposition", "multislit-hl"],
  },
];

const c3WavePhenOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "subCase", type: "string", enumValues: ["refraction", "diffraction"] },
  { name: "n1", type: "number", bounds: "1.0 <= n1 <= 1.6" },
  { name: "n2", type: "number", bounds: "1.0 <= n2 <= 1.8" },
  { name: "theta1Deg", type: "number", unit: "deg", bounds: "20 <= theta1 <= 65" },
  { name: "lambda1Nm", type: "number", unit: "nm", bounds: "400 <= lam1 <= 700" },
  { name: "apertureRatio", type: "number", bounds: "0.7 <= b/lam <= 5.0" },
  { name: "amp1Cm", type: "number", unit: "cm", bounds: "2 <= A1 <= 10" },
  { name: "amp2Cm", type: "number", unit: "cm", bounds: "-10 <= A2 <= 10" },
  { name: "pulseSpeedCmS", type: "number", unit: "cm s^-1", bounds: "2 <= v <= 20" },
  { name: "initialSepCm", type: "number", unit: "cm", bounds: "8 <= sep <= 40" },
  { name: "numSlitsN", type: "number", bounds: "N in {2, 3, 4, 5}" },
  { name: "wavelengthNm", type: "number", unit: "nm", bounds: "450 <= lam <= 680" },
  { name: "slitSepUm", type: "number", unit: "um", bounds: "40 <= d <= 200" },
  { name: "slitWidthUm", type: "number", unit: "um", bounds: "8 <= b <= 40" },
  { name: "screenDistM", type: "number", unit: "m", bounds: "1.0 <= D <= 3.0" },
];

function validateC3WavePhen(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-c3-wavefronts-diffraction-multislit") {
    issues.push('kind must be "ib-c3-wavefronts-diffraction-multislit"');
  }
  const mode = spec.mode;
  if (mode === "wavefront-refract-diffract") {
    if (spec.subCase !== "refraction" && spec.subCase !== "diffraction") {
      issues.push('subCase must be "refraction" or "diffraction"');
    }
    if (!isPosNum(spec.n1) || spec.n1 < 1.0 || spec.n1 > 1.6) issues.push("n1 must lie in [1.0, 1.6]");
    if (!isPosNum(spec.n2) || spec.n2 < 1.0 || spec.n2 > 1.8) issues.push("n2 must lie in [1.0, 1.8]");
    if (!isPosNum(spec.theta1Deg) || spec.theta1Deg < 20 || spec.theta1Deg > 65) {
      issues.push("theta1Deg must lie in [20, 65] deg");
    }
    if (!isPosNum(spec.lambda1Nm) || spec.lambda1Nm < 400 || spec.lambda1Nm > 700) {
      issues.push("lambda1Nm must lie in [400, 700] nm");
    }
    if (!isPosNum(spec.apertureRatio) || spec.apertureRatio < 0.7 || spec.apertureRatio > 5.0) {
      issues.push("apertureRatio must lie in [0.7, 5.0]");
    }
    if (isPosNum(spec.n1) && isPosNum(spec.n2) && isPosNum(spec.theta1Deg)) {
      const sin2 = (spec.n1 / spec.n2) * Math.sin((spec.theta1Deg * Math.PI) / 180);
      if (sin2 >= 0.98) issues.push("refracted ray must not exceed critical angle");
    }
  } else if (mode === "pulse-superposition") {
    if (!isPosNum(spec.amp1Cm) || spec.amp1Cm < 2 || spec.amp1Cm > 10) issues.push("amp1Cm must lie in [2, 10] cm");
    if (!isFiniteNum(spec.amp2Cm) || spec.amp2Cm === 0 || Math.abs(spec.amp2Cm) > 10) {
      issues.push("amp2Cm must be non-zero in [-10, 10] cm");
    }
    if (!isPosNum(spec.pulseSpeedCmS) || spec.pulseSpeedCmS < 2 || spec.pulseSpeedCmS > 20) {
      issues.push("pulseSpeedCmS must lie in [2, 20] cm s^-1");
    }
    if (!isPosNum(spec.initialSepCm) || spec.initialSepCm < 8 || spec.initialSepCm > 40) {
      issues.push("initialSepCm must lie in [8, 40] cm");
    }
  } else if (mode === "multislit-hl") {
    if (!isPosNum(spec.numSlitsN) || ![2, 3, 4, 5].includes(spec.numSlitsN)) {
      issues.push("numSlitsN must be 2, 3, 4, or 5");
    }
    if (!isPosNum(spec.wavelengthNm) || spec.wavelengthNm < 450 || spec.wavelengthNm > 680) {
      issues.push("wavelengthNm must lie in [450, 680] nm");
    }
    if (!isPosNum(spec.slitSepUm) || spec.slitSepUm < 40 || spec.slitSepUm > 200) {
      issues.push("slitSepUm must lie in [40, 200] um");
    }
    if (!isPosNum(spec.slitWidthUm) || spec.slitWidthUm < 8 || spec.slitWidthUm > 40) {
      issues.push("slitWidthUm must lie in [8, 40] um");
    }
    if (isPosNum(spec.slitSepUm) && isPosNum(spec.slitWidthUm) && spec.slitSepUm <= 2 * spec.slitWidthUm) {
      issues.push("slitSepUm must strictly exceed 2 * slitWidthUm");
    }
    if (!isPosNum(spec.screenDistM) || spec.screenDistM < 1.0 || spec.screenDistM > 3.0) {
      issues.push("screenDistM must lie in [1.0, 3.0] m");
    }
  } else {
    issues.push('mode must be "wavefront-refract-diffract", "pulse-superposition", or "multislit-hl"');
  }
  return { valid: issues.length === 0, issues };
}

function solveC3WavePhen(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "wavefront-refract-diffract" | "pulse-superposition" | "multislit-hl";
  const sharedAnchors: VerifiedQuantityMap = {
    wavefrontPerpendicularAnchor:
      "rays are drawn perpendicular to wavefronts and refraction bends rays towards the normal when wave speed and wavelength decrease at constant frequency",
    diffractionApertureAnchor:
      "diffraction spreading through an aperture or around an obstacle is most pronounced when the gap or obstacle width is comparable to the wavelength",
    superpositionPrincipleAnchor:
      "when two pulses overlap the resultant displacement equals the algebraic sum of individual displacements and the pulses then pass through each other unchanged",
    multislitScalingAnchor:
      "increasing the number of slits N keeps principal maxima at unchanged angles while narrowing them increasing peak intensity proportional to N squared and adding N minus two secondary maxima",
    singleSlitModulationAnchor:
      "finite slit width b imposes a single-slit diffraction envelope whose first minimum at theta equals lambda over b modulates the multiple-slit peaks",
  };

  if (mode === "wavefront-refract-diffract") {
    const n1 = spec.n1 as number;
    const n2 = spec.n2 as number;
    const th1Deg = spec.theta1Deg as number;
    const lam1Nm = spec.lambda1Nm as number;
    const sin2 = (n1 / n2) * Math.sin((th1Deg * Math.PI) / 180);
    const th2Deg = (Math.asin(sin2) * 180) / Math.PI;
    const lam2Nm = lam1Nm * (n1 / n2);
    const v2OverV1 = n1 / n2;

    return {
      solverId: "sixthphysics/ib-partial-complete/c3-wavefronts-diffraction-multislit/1.0.0",
      quantities: {
        ...sharedAnchors,
        n1,
        n2,
        theta1Deg: th1Deg,
        theta2Deg: th2Deg,
        lambda1Nm: lam1Nm,
        lambda2Nm: lam2Nm,
        speedRatioV2OverV1: v2OverV1,
        invertedLambdaTrapNm: lam1Nm * (n2 / n1),
        ratioAngleTrapDeg: th1Deg * (n1 / n2),
      },
      publicNumbers: [n1, n2, th1Deg, lam1Nm],
    };
  }

  if (mode === "pulse-superposition") {
    const a1 = spec.amp1Cm as number;
    const a2 = spec.amp2Cm as number;
    const v = spec.pulseSpeedCmS as number;
    const sep = spec.initialSepCm as number;
    const overlapCm = a1 + a2;
    const overlapTimeS = sep / (2 * v);

    return {
      solverId: "sixthphysics/ib-partial-complete/c3-wavefronts-diffraction-multislit/1.0.0",
      quantities: {
        ...sharedAnchors,
        amp1Cm: a1,
        amp2Cm: a2,
        pulseSpeedCmS: v,
        initialSepCm: sep,
        overlapDisplacementCm: overlapCm,
        overlapTimeS,
        singleSpeedTrapTimeS: sep / v,
        diffTrapCm: Math.abs(a1 - a2),
      },
      publicNumbers: [a1, Math.abs(a2), v, sep],
    };
  }

  const N = spec.numSlitsN as number;
  const lamNm = spec.wavelengthNm as number;
  const dUm = spec.slitSepUm as number;
  const bUm = spec.slitWidthUm as number;
  const D = spec.screenDistM as number;
  const lamM = lamNm * 1e-9;
  const dM = dUm * 1e-6;
  const bM = bUm * 1e-6;
  const fringeSpacingMm = ((lamM * D) / dM) * 1000;
  const singleSlitMinRad = lamM / bM;
  const singleSlitMinMrad = singleSlitMinRad * 1000;
  const centralMaxWidthMm = 2 * singleSlitMinRad * D * 1000;
  const peakIntensityRatio = N * N;
  const secondaryMaxima = N - 2;
  const missingOrder = dUm / bUm;

  return {
    solverId: "sixthphysics/ib-partial-complete/c3-wavefronts-diffraction-multislit/1.0.0",
    quantities: {
      ...sharedAnchors,
      numSlitsN: N,
      wavelengthNm: lamNm,
      slitSepUm: dUm,
      slitWidthUm: bUm,
      screenDistM: D,
      fringeSpacingMm,
      singleSlitMinRad,
      singleSlitMinMrad,
      centralMaxWidthMm,
      peakIntensityRatio,
      secondaryMaximaCount: secondaryMaxima,
      missingOrder,
      linearIntensityTrap: N,
      halfCentralWidthTrapMm: singleSlitMinRad * D * 1000,
      useDForSingleSlitTrapMrad: (lamM / dM) * 1000,
    },
    publicNumbers: [N, lamNm, dUm, bUm, D],
  };
}

function renderC3WavePhenSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "wavefront-refract-diffract" | "pulse-superposition" | "multislit-hl";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-c3-blue", PALETTE.blue),
    arrowMarkerDef("ib-c3-red", PALETTE.red),
    arrowMarkerDef("ib-c3-teal", PALETTE.teal),
    arrowMarkerDef("ib-c3-ink", PALETTE.ink),
  ].join("");
  const lines: string[] = [];

  if (mode === "wavefront-refract-diffract") {
    const subCase = spec.subCase as "refraction" | "diffraction";
    const n1 = spec.n1 as number;
    const n2 = spec.n2 as number;
    const th1Deg = spec.theta1Deg as number;
    const lam1Nm = spec.lambda1Nm as number;

    if (subCase === "refraction") {
      const th1Rad = (th1Deg * Math.PI) / 180;
      const th2Rad = Math.asin((n1 / n2) * Math.sin(th1Rad));
      lines.push(svgText(24, 24, "Wavefront-Ray Diagram for Refraction Across a Boundary", { size: 13, weight: 700 }));

      // Medium 1 (left) and Medium 2 (right)
      const bx = 250;
      lines.push(`<rect x="24" y="42" width="${bx - 24}" height="292" fill="#ffffff" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
      lines.push(`<rect x="${bx}" y="42" width="186" height="292" fill="${PALETTE.blueSoft}" opacity="0.45" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
      lines.push(`<line x1="${bx}" y1="42" x2="${bx}" y2="334" stroke="${PALETTE.ink}" stroke-width="2.4"/>`);
      // Normal at hit point (bx, 188)
      const hy = 188;
      lines.push(`<line x1="80" y1="${hy}" x2="416" y2="${hy}" stroke="${PALETTE.subtle}" stroke-width="1.4" stroke-dasharray="6,4"/>`);

      // Incident ray & perpendicular wavefronts
      const rayLen = 152;
      const rx1 = bx - rayLen * Math.cos(th1Rad);
      const ry1 = hy - rayLen * Math.sin(th1Rad);
      lines.push(`<line x1="${fc(rx1)}" y1="${fc(ry1)}" x2="${bx}" y2="${hy}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#ib-c3-red)"/>`);
      for (const dist of [36, 72, 108, 144]) {
        const cx = bx - dist * Math.cos(th1Rad);
        const cy = hy - dist * Math.sin(th1Rad);
        const halfWf = 36;
        const wx = -Math.sin(th1Rad) * halfWf;
        const wy = Math.cos(th1Rad) * halfWf;
        lines.push(`<line x1="${fc(cx - wx)}" y1="${fc(cy - wy)}" x2="${fc(cx + wx)}" y2="${fc(cy + wy)}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
      }

      // Refracted ray & perpendicular compressed wavefronts
      const rx2 = bx + rayLen * Math.cos(th2Rad);
      const ry2 = hy + rayLen * Math.sin(th2Rad);
      lines.push(`<line x1="${bx}" y1="${hy}" x2="${fc(rx2)}" y2="${fc(ry2)}" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#ib-c3-red)"/>`);
      const wfStep2 = 36 * (n1 / n2);
      for (let k = 1; k <= 4; k += 1) {
        const dist = k * wfStep2;
        const cx = bx + dist * Math.cos(th2Rad);
        const cy = hy + dist * Math.sin(th2Rad);
        const halfWf = 34;
        const wx = -Math.sin(th2Rad) * halfWf;
        const wy = Math.cos(th2Rad) * halfWf;
        lines.push(`<line x1="${fc(cx - wx)}" y1="${fc(cy - wy)}" x2="${fc(cx + wx)}" y2="${fc(cy + wy)}" stroke="${PALETTE.teal}" stroke-width="2"/>`);
      }

      lines.push(svgText(40, 66, `Medium 1 (n₁ = ${fmtSvgNum(n1)})`, { size: 11, fill: PALETTE.blue, weight: 700 }));
      lines.push(svgText(264, 66, `Medium 2 (n₂ = ${fmtSvgNum(n2)})`, { size: 11, fill: PALETTE.teal, weight: 700 }));
      publicNumbers.push(n1, n2);

      // Right info panel
      lines.push(`<rect x="450" y="42" width="170" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
      lines.push(svgText(464, 68, "Refraction Data", { size: 12, weight: 700 }));
      lines.push(`<line x1="464" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);
      if (!hidden.has("theta1Deg")) {
        publicNumbers.push(th1Deg);
        lines.push(svgText(464, 108, `θ₁ = ${fmtSvgNum(th1Deg)}°`, { size: 11.5, fill: PALETTE.red, weight: 600 }));
      }
      if (!hidden.has("lambda1Nm")) {
        publicNumbers.push(lam1Nm);
        lines.push(svgText(464, 136, `λ₁ = ${fmtSvgNum(lam1Nm)} nm`, { size: 11.5, fill: PALETTE.blue, weight: 600 }));
      }
      lines.push(svgText(464, 174, "Blue/teal: wavefronts", { size: 10.5, fill: PALETTE.blue }));
      lines.push(svgText(464, 194, "Red arrows: rays ⊥ WF", { size: 10.5, fill: PALETTE.red }));
      lines.push(svgText(464, 224, "Frequency f is constant", { size: 10.5, fill: PALETTE.muted }));

      return {
        visualFamily: "waves",
        svgMarkup: svgWrap("Wavefront and ray refraction diagram across media boundary", defs, lines.join("\n")),
        rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
        publicNumbers,
        publicLabels,
      };
    }

    // diffraction through aperture (left) and around obstacle (right)
    lines.push(svgText(24, 24, "Wavefront Diffraction Through an Aperture and Around an Obstacle", { size: 13, weight: 700 }));
    // Left box: narrow aperture b ≈ λ
    lines.push(`<rect x="24" y="44" width="286" height="288" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(167, 66, "Aperture Diffraction (gap b ≈ λ)", { size: 11.5, weight: 700, anchor: "middle", fill: PALETTE.blue }));
    for (const wx of [54, 78, 102, 126]) {
      lines.push(`<line x1="${wx}" y1="100" x2="${wx}" y2="284" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    }
    // Barrier with small aperture gap
    lines.push(`<rect x="142" y="88" width="12" height="90" fill="${PALETTE.ink}"/>`);
    lines.push(`<rect x="142" y="206" width="12" height="90" fill="${PALETTE.ink}"/>`);
    // Semicircular diffracted wavefronts
    for (const r of [24, 48, 72, 96, 120]) {
      lines.push(`<path d="M 154,${192 - r} A ${r},${r} 0 0,1 154,${192 + r}" fill="none" stroke="${PALETTE.teal}" stroke-width="2"/>`);
    }
    lines.push(svgText(167, 318, "Strong semicircular spreading", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Right box: obstacle diffraction
    lines.push(`<rect x="330" y="44" width="286" height="288" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(473, 66, "Diffraction Around an Obstacle", { size: 11.5, weight: 700, anchor: "middle", fill: PALETTE.red }));
    for (const wx of [356, 380, 404, 428]) {
      lines.push(`<line x1="${wx}" y1="100" x2="${wx}" y2="284" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    }
    // Central obstacle block
    lines.push(`<rect x="446" y="160" width="14" height="64" fill="${PALETTE.ink}"/>`);
    // Wavefronts curving behind obstacle
    for (const [k, dx] of [
      [1, 24],
      [2, 48],
      [3, 72],
      [4, 96],
    ] as const) {
      const xw = 460 + dx;
      const gap = Math.max(4, 30 - k * 6);
      lines.push(`<path d="M ${xw},100 L ${xw},${192 - gap - 18} Q ${xw},${192 - gap} ${xw - 10},${192 - gap}" fill="none" stroke="${PALETTE.red}" stroke-width="2"/>`);
      lines.push(`<path d="M ${xw},284 L ${xw},${192 + gap + 18} Q ${xw},${192 + gap} ${xw - 10},${192 + gap}" fill="none" stroke="${PALETTE.red}" stroke-width="2"/>`);
    }
    lines.push(svgText(473, 318, "Waves bend into geometric shadow", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    return {
      visualFamily: "waves",
      svgMarkup: svgWrap("Wavefront diffraction through aperture and around obstacle diagram", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "pulse-superposition") {
    const a1 = spec.amp1Cm as number;
    const a2 = spec.amp2Cm as number;
    const v = spec.pulseSpeedCmS as number;
    const sep = spec.initialSepCm as number;
    const showA1 = !hidden.has("amp1Cm");
    const showA2 = !hidden.has("amp2Cm");
    const showV = !hidden.has("pulseSpeedCmS");
    const showSep = !hidden.has("initialSepCm");

    lines.push(svgText(24, 24, "Superposition of Two Approaching 1D Wave Pulses", { size: 13, weight: 700 }));

    // Top panel: approaching pulses before overlap
    lines.push(`<rect x="24" y="42" width="592" height="140" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const yBase1 = 132;
    lines.push(`<line x1="56" y1="${yBase1}" x2="584" y2="${yBase1}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
    const scaleY = 4.6;
    const p1H = a1 * scaleY;
    const p2H = a2 * scaleY;
    lines.push(`<path d="M 110,${yBase1} L 160,${fc(yBase1 - p1H)} L 210,${yBase1}" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2.4"/>`);
    lines.push(`<path d="M 410,${yBase1} L 460,${fc(yBase1 - p2H)} L 510,${yBase1}" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2.4"/>`);
    lines.push(`<line x1="160" y1="68" x2="210" y2="68" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#ib-c3-blue)"/>`);
    lines.push(`<line x1="460" y1="68" x2="410" y2="68" stroke="${PALETTE.teal}" stroke-width="2" marker-end="url(#ib-c3-teal)"/>`);

    const a1Txt = showA1 ? `A₁ = +${fmtSvgNum(a1)} cm` : "Pulse 1";
    const a2Txt = showA2 ? `A₂ = ${a2 > 0 ? "+" : "−"}${fmtSvgNum(Math.abs(a2))} cm` : "Pulse 2";
    const sepTxt = showSep ? `Peak separation = ${fmtSvgNum(sep)} cm` : "Initial separation d";
    const vTxt = showV ? `Each speed v = ${fmtSvgNum(v)} cm s⁻¹` : "Speed v";
    if (showA1) publicNumbers.push(a1);
    if (showA2) publicNumbers.push(Math.abs(a2));
    if (showSep) publicNumbers.push(sep);
    if (showV) publicNumbers.push(v);
    publicLabels.push(a1Txt, a2Txt, sepTxt, vTxt);

    lines.push(svgText(160, 58, a1Txt, { size: 11, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
    lines.push(svgText(460, 58, a2Txt, { size: 11, fill: PALETTE.teal, weight: 700, anchor: "middle" }));
    lines.push(svgText(310, 82, sepTxt, { size: 11, fill: PALETTE.ink, weight: 600, anchor: "middle" }));
    lines.push(svgText(310, 100, vTxt, { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Bottom panel: moment of overlap (dashed constituents + solid resultant, no numeric leak!)
    lines.push(`<rect x="24" y="196" width="592" height="142" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const yBase2 = 278;
    lines.push(`<line x1="56" y1="${yBase2}" x2="584" y2="${yBase2}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
    lines.push(`<path d="M 260,${yBase2} L 310,${fc(yBase2 - p1H)} L 360,${yBase2}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="5,3"/>`);
    lines.push(`<path d="M 260,${yBase2} L 310,${fc(yBase2 - p2H)} L 360,${yBase2}" fill="none" stroke="${PALETTE.teal}" stroke-width="1.6" stroke-dasharray="5,3"/>`);
    const sumH = (a1 + a2) * scaleY;
    lines.push(`<path d="M 260,${yBase2} L 310,${fc(yBase2 - sumH)} L 360,${yBase2}" fill="none" stroke="${PALETTE.red}" stroke-width="3"/>`);
    lines.push(svgText(40, 218, "Instant of complete overlap: resultant displacement y = y₁ + y₂", { size: 11.5, fill: PALETTE.red, weight: 700 }));
    lines.push(svgText(40, 326, "After overlapping, both pulses continue in their original directions with unchanged shapes", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "waves",
      svgMarkup: svgWrap("Superposition of two approaching one-dimensional wave pulses", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // multislit-hl: Exact N-slit intensity I(theta) with single-slit modulation envelope
  const N = spec.numSlitsN as number;
  const lamNm = spec.wavelengthNm as number;
  const dUm = spec.slitSepUm as number;
  const bUm = spec.slitWidthUm as number;
  const D = spec.screenDistM as number;

  const showN = !hidden.has("numSlitsN");
  const showLam = !hidden.has("wavelengthNm");
  const showD = !hidden.has("slitSepUm");
  const showB = !hidden.has("slitWidthUm");
  const showDist = !hidden.has("screenDistM");

  lines.push(svgText(24, 24, `HL Multiple-Slit Interference Intensity Pattern (N = ${showN ? N : "?"} Slits)`, { size: 13, weight: 700 }));

  const x0 = 66;
  const y0 = 298;
  const pw = 368;
  const ph = 224;
  const cx = x0 + pw / 2;

  lines.push(`<line x1="${x0}" y1="${y0}" x2="${x0 + pw + 10}" y2="${y0}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-c3-ink)"/>`);
  lines.push(`<line x1="${cx}" y1="${y0 + 8}" x2="${cx}" y2="${y0 - ph - 12}" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#ib-c3-ink)"/>`);
  lines.push(svgText(cx, 338, "Diffraction angle θ (or screen position)", { size: 11, weight: 600, anchor: "middle" }));
  lines.push(svgText(cx + 8, y0 - ph - 4, "Intensity I", { size: 11, weight: 700 }));

  // Compute normalized N-slit modulated intensity over -2.2 <= order m <= +2.2 (where m = d sin theta / lambda)
  const ratioBOverD = bUm / dUm;
  const envPts: [number, number][] = [];
  const intPts: [number, number][] = [];
  const samples = 240;
  for (let i = 0; i <= samples; i += 1) {
    const m = -2.2 + (4.4 * i) / samples;
    const beta = Math.PI * m;
    const alpha = Math.PI * m * ratioBOverD;
    const singleEnv = Math.abs(alpha) < 1e-6 ? 1 : (Math.sin(alpha) / alpha) ** 2;
    const multiNorm =
      Math.abs(Math.sin(beta)) < 1e-6 ? 1 : (Math.sin(N * beta) / (N * Math.sin(beta))) ** 2;
    const px = cx + (m / 2.2) * (pw / 2);
    envPts.push([px, y0 - singleEnv * ph * 0.94]);
    intPts.push([px, y0 - singleEnv * multiNorm * ph * 0.94]);
  }
  lines.push(`<path d="${polylinePath(envPts)}" fill="none" stroke="${PALETTE.amber}" stroke-width="1.6" stroke-dasharray="6,4"/>`);
  lines.push(`<path d="${polylinePath(intPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);

  // Order tick marks
  for (const mTick of [-2, -1, 0, 1, 2]) {
    const tx = cx + (mTick / 2.2) * (pw / 2);
    lines.push(`<line x1="${fc(tx)}" y1="${y0}" x2="${fc(tx)}" y2="${y0 + 5}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
    const tickLbl = `n=${mTick}`;
    publicLabels.push(tickLbl);
    lines.push(svgText(tx, y0 + 18, tickLbl, { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));
  }

  // Right data card
  lines.push(`<rect x="448" y="42" width="172" height="288" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(462, 66, "Multi-Slit Optics", { size: 12, weight: 700 }));
  lines.push(`<line x1="462" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  let py = 102;
  const row = (t: string, num?: number, col: string = PALETTE.ink) => {
    lines.push(svgText(462, py, t, { size: 11, fill: col, weight: 600 }));
    if (num !== undefined) publicNumbers.push(num);
    publicLabels.push(t);
    py += 26;
  };
  row(showN ? `Slits N = ${N}` : "Number of slits N", showN ? N : undefined, PALETTE.blue);
  row(showLam ? `λ = ${fmtSvgNum(lamNm)} nm` : "Wavelength λ", showLam ? lamNm : undefined);
  row(showD ? `Slit sep d = ${fmtSvgNum(dUm)} μm` : "Slit separation d", showD ? dUm : undefined);
  row(showB ? `Slit width b = ${fmtSvgNum(bUm)} μm` : "Slit width b", showB ? bUm : undefined, PALETTE.amber);
  row(showDist ? `Screen D = ${fmtSvgNum(D)} m` : "Screen distance D", showDist ? D : undefined, PALETTE.teal);
  lines.push(svgText(462, py + 10, "Dashed: single-slit envelope", { size: 10, fill: PALETTE.amber }));
  lines.push(svgText(462, py + 28, "IB equations: s = λD/d", { size: 10, fill: PALETTE.muted }));
  lines.push(svgText(462, py + 44, "and θ = λ/b", { size: 10, fill: PALETTE.muted }));

  return {
    visualFamily: "waves",
    svgMarkup: svgWrap("Multiple-slit interference intensity pattern modulated by single-slit diffraction envelope", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const c3WavePhenPlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "ib-c3-wavefronts-diffraction-multislit",
  summary:
    "IB Physics 2025 C.3 SL wavefront-ray reflection/refraction/diffraction & 1D pulse superposition, plus HL multiple-slit (N=2..5) intensity patterns modulated by single-slit diffraction using strictly s = λD/d and θ = λ/b.",
  requiredFields: c3WavePhenFields,
  optionalFields: c3WavePhenOptionalFields,
  physicalConstraints: [
    "Strictly IB symbols s = λD/d and θ = λ/b",
    "Zero optical-fibre NA, zero Rayleigh 1.22 λ/b, zero thin lenses",
  ],
  probeSpecs: [
    {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "wavefront-refract-diffract",
      subCase: "refraction",
      n1: 1.0,
      n2: 1.5,
      theta1Deg: 45,
      lambda1Nm: 600,
      apertureRatio: 1.2,
    },
    {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "wavefront-refract-diffract",
      subCase: "diffraction",
      n1: 1.0,
      n2: 1.33,
      theta1Deg: 30,
      lambda1Nm: 540,
      apertureRatio: 1.0,
    },
    {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "pulse-superposition",
      amp1Cm: 6.0,
      amp2Cm: -2.5,
      pulseSpeedCmS: 8.0,
      initialSepCm: 24,
    },
    {
      kind: "ib-c3-wavefronts-diffraction-multislit",
      mode: "multislit-hl",
      numSlitsN: 4,
      wavelengthNm: 600,
      slitSepUm: 120,
      slitWidthUm: 24,
      screenDistM: 2.0,
    },
  ],
  validate: validateC3WavePhen,
  solve: solveC3WavePhen,
  renderSvg: renderC3WavePhenSvg,
};

/* ========================================================================== */
/*  8. ib-c4-boundary-pipes-resonance-apps (waves, IB C.4 SL)                 */
/* ========================================================================== */

export type IbC4BoundaryCase =
  | "string-fixed-fixed"
  | "string-fixed-free"
  | "string-free-free"
  | "pipe-open-open"
  | "pipe-closed-open"
  | "pipe-closed-closed";

const C4_BOUNDARY_CASES: readonly IbC4BoundaryCase[] = [
  "string-fixed-fixed",
  "string-fixed-free",
  "string-free-free",
  "pipe-open-open",
  "pipe-closed-open",
  "pipe-closed-closed",
];

const c4BoundaryFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-c4-boundary-pipes-resonance-apps"] },
  { name: "boundaryCase", type: "string", enumValues: C4_BOUNDARY_CASES },
  { name: "lengthM", type: "number", unit: "m", bounds: "0.3 <= L <= 2.4" },
  { name: "waveSpeedMs", type: "number", unit: "m s^-1", bounds: "40 <= v <= 420" },
  { name: "harmonicN", type: "number", bounds: "integer 1..5 (odd only for fixed-free & closed-open)" },
  {
    name: "resonanceContext",
    type: "string",
    enumValues: ["useful-application", "destructive-application", "damping-effect"],
  },
];

function isAsymmetricBoundary(bc: IbC4BoundaryCase): boolean {
  return bc === "string-fixed-free" || bc === "pipe-closed-open";
}

function validateC4Boundary(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-c4-boundary-pipes-resonance-apps") {
    issues.push('kind must be "ib-c4-boundary-pipes-resonance-apps"');
  }
  if (typeof spec.boundaryCase !== "string" || !C4_BOUNDARY_CASES.includes(spec.boundaryCase as IbC4BoundaryCase)) {
    issues.push("boundaryCase must be one of the 6 official IB boundary conditions");
  }
  if (!isPosNum(spec.lengthM) || spec.lengthM < 0.3 || spec.lengthM > 2.4) {
    issues.push("lengthM must lie within [0.3, 2.4] m");
  }
  if (!isPosNum(spec.waveSpeedMs) || spec.waveSpeedMs < 40 || spec.waveSpeedMs > 420) {
    issues.push("waveSpeedMs must lie within [40, 420] m s^-1");
  }
  if (!isPosNum(spec.harmonicN) || !Number.isInteger(spec.harmonicN) || spec.harmonicN < 1 || spec.harmonicN > 5) {
    issues.push("harmonicN must be an integer in [1, 5]");
  } else if (
    typeof spec.boundaryCase === "string" &&
    isAsymmetricBoundary(spec.boundaryCase as IbC4BoundaryCase) &&
    spec.harmonicN % 2 === 0
  ) {
    issues.push(`harmonicN must be odd (1, 3, or 5) for "${spec.boundaryCase}"`);
  }
  if (
    spec.resonanceContext !== "useful-application" &&
    spec.resonanceContext !== "destructive-application" &&
    spec.resonanceContext !== "damping-effect"
  ) {
    issues.push('resonanceContext must be "useful-application", "destructive-application", or "damping-effect"');
  }
  return { valid: issues.length === 0, issues };
}

const C4_BOUNDARY_ANCHORS: Readonly<Record<IbC4BoundaryCase, string>> = {
  "string-fixed-fixed":
    "a string with two fixed ends forms a displacement node at both ends and supports all integer harmonics with wavelength two L over n",
  "string-fixed-free":
    "a string with one fixed end and one free end forms a displacement node at the fixed end and an antinode at the free end supporting only odd harmonics",
  "string-free-free":
    "a string with two free ends forms a displacement antinode at both ends and supports all integer harmonics with wavelength two L over n",
  "pipe-open-open":
    "a pipe with two open ends forms a displacement antinode at each open end and supports all integer harmonics with wavelength two L over n",
  "pipe-closed-open":
    "a pipe closed at one end and open at the other forms a displacement node at the closed end and an antinode at the open end supporting only odd harmonics",
  "pipe-closed-closed":
    "a pipe closed at both ends forms a displacement node at each closed end and supports all integer harmonics with wavelength two L over n",
};

function solveC4Boundary(spec: Record<string, unknown>): DomainSolveOutput {
  const bc = spec.boundaryCase as IbC4BoundaryCase;
  const L = spec.lengthM as number;
  const v = spec.waveSpeedMs as number;
  const n = spec.harmonicN as number;
  const asym = isAsymmetricBoundary(bc);

  const firstHarmonicWavelengthM = asym ? 4 * L : 2 * L;
  const firstHarmonicFreqHz = v / firstHarmonicWavelengthM;
  const harmonicWavelengthM = firstHarmonicWavelengthM / n;
  const harmonicFreqHz = n * firstHarmonicFreqHz;
  const nextHarmonicN = asym ? n + 2 : n + 1;
  const nextAllowedFreqHz = nextHarmonicN * firstHarmonicFreqHz;

  let nodeCount: number;
  let antinodeCount: number;
  if (asym) {
    nodeCount = (n + 1) / 2;
    antinodeCount = (n + 1) / 2;
  } else if (bc === "string-fixed-fixed" || bc === "pipe-closed-closed") {
    nodeCount = n + 1;
    antinodeCount = n;
  } else {
    nodeCount = n;
    antinodeCount = n + 1;
  }

  return {
    solverId: "sixthphysics/ib-partial-complete/c4-boundary-pipes-resonance-apps/1.0.0",
    quantities: {
      lengthM: L,
      waveSpeedMs: v,
      harmonicN: n,
      firstHarmonicWavelengthM,
      firstHarmonicFreqHz,
      harmonicWavelengthM,
      harmonicFreqHz,
      nextAllowedFreqHz,
      nodeCount,
      antinodeCount,
      wrongFactorTrapFreqHz: asym ? (n * v) / (2 * L) : (n * v) / (4 * L),
      evenNextHarmonicTrapFreqHz: ((n + 1) * v) / (4 * L),
      boundaryDisplacementAnchor: C4_BOUNDARY_ANCHORS[bc],
      oddHarmonicsOnlyAnchor:
        "a boundary pair with one displacement node and one displacement antinode fits an odd number of quarter wavelengths so only odd harmonics can form",
      usefulResonanceAnchor:
        "useful resonance maximizes energy transfer when driving frequency matches natural frequency such as in wind instruments radio receivers and microwave heating",
      destructiveResonanceAnchor:
        "destructive resonance drives dangerously large oscillation amplitudes when periodic forcing matches structural natural frequency so damping is introduced to dissipate energy",
      dampingResonanceCurveAnchor:
        "increasing damping decreases the peak resonance amplitude broadens the response curve and slightly reduces the resonant frequency",
    },
    publicNumbers: [L, v, n],
  };
}

function renderC4BoundarySvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const bc = spec.boundaryCase as IbC4BoundaryCase;
  const L = spec.lengthM as number;
  const v = spec.waveSpeedMs as number;
  const n = spec.harmonicN as number;
  const showL = !hidden.has("lengthM");
  const showV = !hidden.has("waveSpeedMs");
  const showN = !hidden.has("harmonicN");

  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [arrowMarkerDef("ib-c4-ink", PALETTE.ink), arrowMarkerDef("ib-c4-teal", PALETTE.teal)].join("");
  const lines: string[] = [];

  const titleMap: Readonly<Record<IbC4BoundaryCase, string>> = {
    "string-fixed-fixed": "String: Two Fixed Ends (Displacement Nodes at Both Ends)",
    "string-fixed-free": "String: One Fixed End & One Free End (Node–Antinode)",
    "string-free-free": "String: Two Free Ends (Displacement Antinodes at Both Ends)",
    "pipe-open-open": "Air Pipe: Two Open Ends (Displacement Antinodes at Both Ends)",
    "pipe-closed-open": "Air Pipe: One Closed & One Open End (Node–Antinode)",
    "pipe-closed-closed": "Air Pipe: Two Closed Ends (Displacement Nodes at Both Ends)",
  };
  lines.push(svgText(24, 24, titleMap[bc], { size: 13, weight: 700 }));

  // Top panel: Standing wave displacement mode inside string/pipe
  lines.push(`<rect x="24" y="40" width="592" height="148" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  const xL = 94;
  const xR = 444;
  const span = xR - xL;
  const yMid = 114;
  const amp = 34;

  const isPipe = bc.startsWith("pipe-");
  const leftClosedOrFixed = bc === "string-fixed-fixed" || bc === "string-fixed-free" || bc === "pipe-closed-open" || bc === "pipe-closed-closed";
  const rightClosedOrFixed = bc === "string-fixed-fixed" || bc === "pipe-closed-closed";

  if (isPipe) {
    lines.push(`<line x1="${xL}" y1="${yMid - amp - 8}" x2="${xR}" y2="${yMid - amp - 8}" stroke="${PALETTE.ink}" stroke-width="2.6"/>`);
    lines.push(`<line x1="${xL}" y1="${yMid + amp + 8}" x2="${xR}" y2="${yMid + amp + 8}" stroke="${PALETTE.ink}" stroke-width="2.6"/>`);
    if (leftClosedOrFixed) lines.push(`<line x1="${xL}" y1="${yMid - amp - 8}" x2="${xL}" y2="${yMid + amp + 8}" stroke="${PALETTE.ink}" stroke-width="3.2"/>`);
    if (rightClosedOrFixed) lines.push(`<line x1="${xR}" y1="${yMid - amp - 8}" x2="${xR}" y2="${yMid + amp + 8}" stroke="${PALETTE.ink}" stroke-width="3.2"/>`);
  } else {
    // String: fixed clamp vs frictionless ring on vertical guide rod
    if (leftClosedOrFixed) {
      lines.push(`<rect x="${xL - 8}" y="${yMid - 42}" width="8" height="84" fill="${PALETTE.ink}"/>`);
    } else {
      lines.push(`<line x1="${xL}" y1="${yMid - 44}" x2="${xL}" y2="${yMid + 44}" stroke="${PALETTE.subtle}" stroke-width="2.4"/>`);
      lines.push(`<circle cx="${xL}" cy="${yMid - amp}" r="4.5" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    }
    if (rightClosedOrFixed) {
      lines.push(`<rect x="${xR}" y="${yMid - 42}" width="8" height="84" fill="${PALETTE.ink}"/>`);
    } else {
      lines.push(`<line x1="${xR}" y1="${yMid - 44}" x2="${xR}" y2="${yMid + 44}" stroke="${PALETTE.subtle}" stroke-width="2.4"/>`);
      lines.push(`<circle cx="${xR}" cy="${yMid + (n % 4 === 1 ? -amp : amp)}" r="4.5" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    }
  }
  lines.push(`<line x1="${xL}" y1="${yMid}" x2="${xR}" y2="${yMid}" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`);

  // Standing-wave displacement envelope
  const asym = isAsymmetricBoundary(bc);
  const waveFn = (u: number): number => {
    if (asym) return Math.sin((n * Math.PI * u) / 2); // N at left, A at right
    if (leftClosedOrFixed && rightClosedOrFixed) return Math.sin(n * Math.PI * u); // N–N
    return Math.cos(n * Math.PI * u); // A–A
  };
  const envPos: [number, number][] = [];
  const envNeg: [number, number][] = [];
  for (let i = 0; i <= 80; i += 1) {
    const u = i / 80;
    const val = waveFn(u);
    envPos.push([xL + u * span, yMid - amp * val]);
    envNeg.push([xL + u * span, yMid + amp * val]);
  }
  lines.push(`<path d="${polylinePath(envPos)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.5"/>`);
  lines.push(`<path d="${polylinePath(envNeg)}" fill="none" stroke="${PALETTE.blue}" stroke-width="1.8" stroke-dasharray="5,4"/>`);

  // Mark end displacement N / A labels
  lines.push(svgText(xL - 18, yMid + 4, leftClosedOrFixed ? "N" : "A", { size: 12, fill: PALETTE.red, weight: 700, anchor: "end" }));
  lines.push(svgText(xR + 16, yMid + 4, rightClosedOrFixed ? "N" : "A", { size: 12, fill: PALETTE.red, weight: 700, anchor: "start" }));

  // Length L brace
  lines.push(`<line x1="${xL}" y1="172" x2="${xR}" y2="172" stroke="${PALETTE.teal}" stroke-width="1.6" marker-start="url(#ib-c4-teal)" marker-end="url(#ib-c4-teal)"/>`);
  const lLbl = showL ? `Length L = ${fmtSvgNum(L)} m` : "Length L";
  if (showL) {
    publicNumbers.push(L);
    publicLabels.push(lLbl);
  }
  lines.push(svgText((xL + xR) / 2, 168, lLbl, { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

  // Top-right data column
  lines.push(svgText(478, 72, showN ? `Harmonic: n = ${n}` : "Standing-wave mode", { size: 11.5, fill: PALETTE.blue, weight: 700 }));
  lines.push(svgText(478, 98, showV ? `v = ${fmtSvgNum(v)} m s⁻¹` : "Wave speed v", { size: 11.5, weight: 600 }));
  if (showN) publicNumbers.push(n);
  if (showV) publicNumbers.push(v);
  lines.push(svgText(478, 126, "Displacement N / A", { size: 10.5, fill: PALETTE.red, weight: 600 }));
  lines.push(svgText(478, 146, "Neglect end effects", { size: 10, fill: PALETTE.muted }));

  // Bottom panel: Driven Resonance Curves with Light vs Heavy Damping
  lines.push(`<rect x="24" y="200" width="592" height="142" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(40, 220, "Driven Resonance Response: Light vs Heavy Damping", { size: 11.5, weight: 700 }));
  const rx0 = 86;
  const ry0 = 318;
  const rpw = 300;
  const rph = 86;
  lines.push(`<line x1="${rx0}" y1="${ry0}" x2="${rx0 + rpw + 10}" y2="${ry0}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c4-ink)"/>`);
  lines.push(`<line x1="${rx0}" y1="${ry0}" x2="${rx0}" y2="${ry0 - rph - 8}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-c4-ink)"/>`);
  lines.push(svgText(rx0 + rpw / 2, 336, "Driving frequency f", { size: 10.5, weight: 600, anchor: "middle" }));
  lines.push(svgText(54, ry0 - rph / 2, "Amp", { size: 10.5, weight: 600, anchor: "middle" }));

  // Natural frequency vertical dashed line
  const fnX = rx0 + rpw * 0.52;
  lines.push(`<line x1="${fc(fnX)}" y1="${ry0 - rph}" x2="${fc(fnX)}" y2="${ry0}" stroke="${PALETTE.subtle}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
  lines.push(svgText(fnX, ry0 + 13, "f₀", { size: 10.5, fill: PALETTE.muted, anchor: "middle", weight: 700 }));

  const resCurve = (gamma: number, scale: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= 64; i += 1) {
      const r = 0.1 + (1.8 * i) / 64; // f / f0
      const resp = scale / Math.sqrt((1 - r * r) ** 2 + (gamma * r) ** 2);
      const clamped = Math.min(rph - 4, resp);
      out.push([rx0 + (r / 1.9) * rpw, ry0 - clamped]);
    }
    return out;
  };
  lines.push(`<path d="${polylinePath(resCurve(0.24, 19))}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
  lines.push(`<path d="${polylinePath(resCurve(0.62, 19))}" fill="none" stroke="${PALETTE.teal}" stroke-width="2.2" stroke-dasharray="5,3"/>`);

  lines.push(`<line x1="418" y1="252" x2="452" y2="252" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
  lines.push(svgText(460, 256, "Light damping (sharp peak)", { size: 10.5, fill: PALETTE.red, weight: 600 }));
  lines.push(`<line x1="418" y1="278" x2="452" y2="278" stroke="${PALETTE.teal}" stroke-width="2.2" stroke-dasharray="5,3"/>`);
  lines.push(svgText(460, 282, "Heavy damping (lower, shifted)", { size: 10.5, fill: PALETTE.teal, weight: 600 }));
  lines.push(svgText(418, 310, "First harmonic = lowest mode", { size: 10, fill: PALETTE.muted }));

  return {
    visualFamily: "waves",
    svgMarkup: svgWrap("Standing wave displacement boundary modes and damped resonance response curves", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const c4BoundaryPlugin: DomainKindPlugin = {
  domain: "waves",
  kind: "ib-c4-boundary-pipes-resonance-apps",
  summary:
    "IB Physics 2025 C.4 all 6 official standing-wave boundary conditions (fixed-fixed, 1-fixed/1-free, 2-free strings; open-open, closed-open, 2-closed pipes) using displacement nodes/antinodes with zero end corrections, plus useful/destructive resonance and damping.",
  requiredFields: c4BoundaryFields,
  physicalConstraints: [
    "Strictly displacement nodes and antinodes; zero end corrections",
    "Strictly IB terminology: first harmonic, second harmonic, third harmonic (never fundamental or overtone)",
  ],
  probeSpecs: [
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-fixed-fixed",
      lengthM: 1.2,
      waveSpeedMs: 180,
      harmonicN: 2,
      resonanceContext: "useful-application",
    },
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-fixed-free",
      lengthM: 0.9,
      waveSpeedMs: 108,
      harmonicN: 3,
      resonanceContext: "damping-effect",
    },
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "string-free-free",
      lengthM: 1.0,
      waveSpeedMs: 160,
      harmonicN: 2,
      resonanceContext: "useful-application",
    },
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-open-open",
      lengthM: 0.85,
      waveSpeedMs: 340,
      harmonicN: 2,
      resonanceContext: "useful-application",
    },
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-closed-open",
      lengthM: 0.68,
      waveSpeedMs: 340,
      harmonicN: 3,
      resonanceContext: "destructive-application",
    },
    {
      kind: "ib-c4-boundary-pipes-resonance-apps",
      boundaryCase: "pipe-closed-closed",
      lengthM: 1.02,
      waveSpeedMs: 340,
      harmonicN: 2,
      resonanceContext: "damping-effect",
    },
  ],
  validate: validateC4Boundary,
  solve: solveC4Boundary,
  renderSvg: renderC4BoundarySvg,
};

/* ========================================================================== */
/*  9. ib-d1-kepler-drag-launch-energetics (grav-astro, IB D.1 SL + HL)       */
/* ========================================================================== */

const d1KeplerFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-d1-kepler-drag-launch-energetics"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["kepler-field-sl", "satellite-drag-hl", "launch-energetics-hl"],
  },
];

const d1KeplerOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "radius1Au", type: "number", unit: "AU", bounds: "0.4 <= r1 <= 6.0" },
  { name: "radius2Au", type: "number", unit: "AU", bounds: "r1 < r2 <= 20" },
  { name: "period1Yr", type: "number", unit: "yr", bounds: "0.2 <= T1 <= 15" },
  { name: "eccentricity", type: "number", bounds: "0.15 <= e <= 0.60" },
  { name: "planetMass1e24Kg", type: "number", unit: "10^24 kg", bounds: "0.5 <= M24 <= 10" },
  { name: "planetRadiusKm", type: "number", unit: "km", bounds: "3000 <= R <= 8000" },
  { name: "initialRadiusKm", type: "number", unit: "km", bounds: "6600 <= r1 <= 12000" },
  { name: "finalRadiusKm", type: "number", unit: "km", bounds: "6450 <= r2 < r1" },
  { name: "orbitAltitudeKm", type: "number", unit: "km", bounds: "250 <= h <= 36000" },
  { name: "satelliteMassKg", type: "number", unit: "kg", bounds: "100 <= m <= 3000" },
];

function validateD1Kepler(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-d1-kepler-drag-launch-energetics") {
    issues.push('kind must be "ib-d1-kepler-drag-launch-energetics"');
  }
  const mode = spec.mode;
  if (mode === "kepler-field-sl") {
    if (!isPosNum(spec.radius1Au) || spec.radius1Au < 0.4 || spec.radius1Au > 6.0) {
      issues.push("radius1Au must lie in [0.4, 6.0] AU");
    }
    if (!isPosNum(spec.radius2Au) || !isPosNum(spec.radius1Au) || spec.radius2Au <= spec.radius1Au || spec.radius2Au > 20) {
      issues.push("radius2Au must strictly exceed radius1Au and be <= 20 AU");
    }
    if (!isPosNum(spec.period1Yr) || spec.period1Yr < 0.2 || spec.period1Yr > 15) {
      issues.push("period1Yr must lie in [0.2, 15] yr");
    }
    if (!isPosNum(spec.eccentricity) || spec.eccentricity < 0.15 || spec.eccentricity > 0.6) {
      issues.push("eccentricity must lie in [0.15, 0.60]");
    }
  } else if (mode === "satellite-drag-hl") {
    if (!isPosNum(spec.planetMass1e24Kg) || spec.planetMass1e24Kg < 0.5 || spec.planetMass1e24Kg > 10) {
      issues.push("planetMass1e24Kg must lie in [0.5, 10]");
    }
    if (!isPosNum(spec.initialRadiusKm) || spec.initialRadiusKm < 6600 || spec.initialRadiusKm > 12000) {
      issues.push("initialRadiusKm must lie in [6600, 12000] km");
    }
    if (
      !isPosNum(spec.finalRadiusKm) ||
      !isPosNum(spec.initialRadiusKm) ||
      spec.finalRadiusKm < 6450 ||
      spec.finalRadiusKm >= spec.initialRadiusKm
    ) {
      issues.push("finalRadiusKm must lie in [6450, initialRadiusKm)");
    }
    if (!isPosNum(spec.satelliteMassKg) || spec.satelliteMassKg < 100 || spec.satelliteMassKg > 3000) {
      issues.push("satelliteMassKg must lie in [100, 3000] kg");
    }
  } else if (mode === "launch-energetics-hl") {
    if (!isPosNum(spec.planetMass1e24Kg) || spec.planetMass1e24Kg < 0.5 || spec.planetMass1e24Kg > 10) {
      issues.push("planetMass1e24Kg must lie in [0.5, 10]");
    }
    if (!isPosNum(spec.planetRadiusKm) || spec.planetRadiusKm < 3000 || spec.planetRadiusKm > 8000) {
      issues.push("planetRadiusKm must lie in [3000, 8000] km");
    }
    if (!isPosNum(spec.orbitAltitudeKm) || spec.orbitAltitudeKm < 250 || spec.orbitAltitudeKm > 36000) {
      issues.push("orbitAltitudeKm must lie in [250, 36000] km");
    }
    if (!isPosNum(spec.satelliteMassKg) || spec.satelliteMassKg < 100 || spec.satelliteMassKg > 3000) {
      issues.push("satelliteMassKg must lie in [100, 3000] kg");
    }
  } else {
    issues.push('mode must be "kepler-field-sl", "satellite-drag-hl", or "launch-energetics-hl"');
  }
  return { valid: issues.length === 0, issues };
}

function solveD1Kepler(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "kepler-field-sl" | "satellite-drag-hl" | "launch-energetics-hl";
  const sharedAnchors: VerifiedQuantityMap = {
    pointMassConditionAnchor:
      "a spherical body of uniform density acts gravitationally outside its surface as if all its mass were concentrated at its centre",
    nearSurfaceFieldLinesAnchor:
      "close to a planet surface gravitational field lines are parallel equally spaced and directed vertically downwards representing a uniform field",
    keplerEqualAreaAnchor:
      "the line joining a planet to the Sun sweeps out equal areas in equal times so orbital speed is greatest at perihelion and smallest at aphelion",
    satelliteDragParadoxAnchor:
      "atmospheric viscous drag reduces total mechanical energy so the satellite drops to a lower orbital height where its orbital speed increases",
    launchEnergeticsAnchor:
      "launching from rest on a non-rotating planet surface into circular orbit requires supplying both the gain in gravitational potential energy and the orbital kinetic energy",
  };

  if (mode === "kepler-field-sl") {
    const r1 = spec.radius1Au as number;
    const r2 = spec.radius2Au as number;
    const t1 = spec.period1Yr as number;
    const e = spec.eccentricity as number;
    const t2 = t1 * (r2 / r1) ** 1.5;
    const speedRatio = (1 + e) / (1 - e);

    return {
      solverId: "sixthphysics/ib-partial-complete/d1-kepler-drag-launch-energetics/1.0.0",
      quantities: {
        ...sharedAnchors,
        radius1Au: r1,
        radius2Au: r2,
        period1Yr: t1,
        eccentricity: e,
        period2Yr: t2,
        perihelionToAphelionSpeedRatio: speedRatio,
        linearTrapT2Yr: t1 * (r2 / r1),
        squareTrapT2Yr: t1 * (r2 / r1) ** 2,
        twoThirdsTrapT2Yr: t1 * (r2 / r1) ** (2 / 3),
      },
      publicNumbers: [r1, r2, t1, e],
    };
  }

  if (mode === "satellite-drag-hl") {
    const m24 = spec.planetMass1e24Kg as number;
    const M = m24 * 1e24;
    const r1Km = spec.initialRadiusKm as number;
    const r2Km = spec.finalRadiusKm as number;
    const mSat = spec.satelliteMassKg as number;
    const r1M = r1Km * 1000;
    const r2M = r2Km * 1000;

    const v1Ms = Math.sqrt((IB_G_CONST * M) / r1M);
    const v2Ms = Math.sqrt((IB_G_CONST * M) / r2M);
    const eTot1GJ = (-IB_G_CONST * M * mSat) / (2 * r1M) / 1e9;
    const eTot2GJ = (-IB_G_CONST * M * mSat) / (2 * r2M) / 1e9;
    const thermalLossGJ = eTot1GJ - eTot2GJ;
    const keGainGJ = thermalLossGJ;
    const peDropMagGJ = 2 * thermalLossGJ;

    return {
      solverId: "sixthphysics/ib-partial-complete/d1-kepler-drag-launch-energetics/1.0.0",
      quantities: {
        ...sharedAnchors,
        planetMassKg: M,
        planetMass1e24Kg: m24,
        initialRadiusKm: r1Km,
        finalRadiusKm: r2Km,
        satelliteMassKg: mSat,
        initialSpeedMs: v1Ms,
        finalSpeedMs: v2Ms,
        speedIncreaseMs: v2Ms - v1Ms,
        eTot1GJ,
        eTot2GJ,
        thermalDissipatedGJ: thermalLossGJ,
        keGainGJ,
        peDropMagGJ,
        doubleLossTrapGJ: peDropMagGJ,
        halfLossTrapGJ: thermalLossGJ / 2,
      },
      publicNumbers: [M, r1Km, r2Km, mSat],
    };
  }

  const m24 = spec.planetMass1e24Kg as number;
  const M = m24 * 1e24;
  const rKm = spec.planetRadiusKm as number;
  const hKm = spec.orbitAltitudeKm as number;
  const mSat = spec.satelliteMassKg as number;
  const R = rKm * 1000;
  const rOrb = (rKm + hKm) * 1000;

  const eSurfaceGJ = (-IB_G_CONST * M * mSat) / R / 1e9;
  const eOrbitGJ = (-IB_G_CONST * M * mSat) / (2 * rOrb) / 1e9;
  const minLaunchEnergyGJ = eOrbitGJ - eSurfaceGJ;
  const orbitalSpeedMs = Math.sqrt((IB_G_CONST * M) / rOrb);
  const escapeSpeedSurfaceMs = Math.sqrt((2 * IB_G_CONST * M) / R);
  const escapeFromOrbitGJ = (IB_G_CONST * M * mSat) / (2 * rOrb) / 1e9;
  const peOnlyTrapGJ = (IB_G_CONST * M * mSat * (1 / R - 1 / rOrb)) / 1e9;
  const keOnlyTrapGJ = (IB_G_CONST * M * mSat) / (2 * rOrb) / 1e9;

  return {
    solverId: "sixthphysics/ib-partial-complete/d1-kepler-drag-launch-energetics/1.0.0",
    quantities: {
      ...sharedAnchors,
      planetMassKg: M,
      planetMass1e24Kg: m24,
      planetRadiusKm: rKm,
      orbitAltitudeKm: hKm,
      orbitRadiusKm: rKm + hKm,
      satelliteMassKg: mSat,
      eSurfaceGJ,
      eOrbitGJ,
      minLaunchEnergyGJ,
      orbitalSpeedMs,
      escapeSpeedSurfaceMs,
      escapeFromOrbitGJ,
      peOnlyTrapGJ,
      keOnlyTrapGJ,
      fullEscapeTrapGJ: (IB_G_CONST * M * mSat) / R / 1e9,
    },
    publicNumbers: [M, rKm, hKm, mSat],
  };
}

function renderD1KeplerSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "kepler-field-sl" | "satellite-drag-hl" | "launch-energetics-hl";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-d1-blue", PALETTE.blue),
    arrowMarkerDef("ib-d1-red", PALETTE.red),
    arrowMarkerDef("ib-d1-teal", PALETTE.teal),
    arrowMarkerDef("ib-d1-ink", PALETTE.ink),
  ].join("");
  const lines: string[] = [];

  if (mode === "kepler-field-sl") {
    const e = spec.eccentricity as number;
    lines.push(svgText(24, 24, "Kepler's Orbital Laws and Gravitational Field-Line Patterns", { size: 13, weight: 700 }));

    // Left: Elliptical orbit with Sun at focus + two equal-area shaded sectors
    lines.push(`<rect x="24" y="42" width="318" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(183, 66, "Elliptical Orbit: Equal Areas in Equal Times", { size: 11.5, weight: 700, anchor: "middle" }));
    const cx = 183;
    const cy = 194;
    const rx = 122;
    const ry = rx * Math.sqrt(1 - e * e);
    const focusX = cx - rx * e;

    // Perihelion sector (left, wide angle) & aphelion sector (right, narrow angle)
    lines.push(`<path d="M ${fc(focusX)},${cy} L ${fc(cx - rx * 0.86)},${fc(cy - ry * 0.51)} A ${rx},${fc(ry)} 0 0,0 ${fc(cx - rx * 0.86)},${fc(cy + ry * 0.51)} Z" fill="${PALETTE.amberSoft}" opacity="0.8"/>`);
    lines.push(`<path d="M ${fc(focusX)},${cy} L ${fc(cx + rx * 0.96)},${fc(cy - ry * 0.27)} A ${rx},${fc(ry)} 0 0,1 ${fc(cx + rx * 0.96)},${fc(cy + ry * 0.27)} Z" fill="${PALETTE.tealSoft}" opacity="0.8"/>`);
    lines.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${fc(ry)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
    lines.push(`<circle cx="${fc(focusX)}" cy="${cy}" r="11" fill="#f59e0b" stroke="${PALETTE.amber}" stroke-width="1.6"/>`);
    lines.push(svgText(focusX, cy + 25, "Sun (focus)", { size: 10, fill: PALETTE.amber, weight: 700, anchor: "middle" }));
    lines.push(svgText(cx - rx + 10, cy - ry - 8, "Perihelion (fast)", { size: 10, fill: PALETTE.red, weight: 700 }));
    lines.push(svgText(cx + rx - 6, cy + ry + 18, "Aphelion (slow)", { size: 10, fill: PALETTE.teal, weight: 700, anchor: "end" }));
    lines.push(svgText(183, 320, "Shaded areas equal for equal Δt", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Right: Radial sphere field lines (top) + Near-surface uniform field lines (bottom)
    lines.push(`<rect x="358" y="42" width="260" height="140" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(488, 62, "Exterior Radial Field (Uniform Sphere)", { size: 11, weight: 700, anchor: "middle" }));
    const px = 488;
    const py = 122;
    lines.push(`<circle cx="${px}" cy="${py}" r="18" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    for (let k = 0; k < 8; k += 1) {
      const ang = (k * Math.PI) / 4;
      const x1 = px + 52 * Math.cos(ang);
      const y1 = py + 46 * Math.sin(ang);
      const x2 = px + 22 * Math.cos(ang);
      const y2 = py + 22 * Math.sin(ang);
      lines.push(`<line x1="${fc(x1)}" y1="${fc(y1)}" x2="${fc(x2)}" y2="${fc(y2)}" stroke="${PALETTE.blue}" stroke-width="1.6" marker-end="url(#ib-d1-blue)"/>`);
    }

    lines.push(`<rect x="358" y="194" width="260" height="140" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(488, 214, "Near-Surface Uniform Field", { size: 11, weight: 700, anchor: "middle" }));
    lines.push(`<rect x="378" y="302" width="220" height="20" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
    for (const gx of [404, 446, 488, 530, 572]) {
      lines.push(`<line x1="${gx}" y1="230" x2="${gx}" y2="296" stroke="${PALETTE.teal}" stroke-width="1.8" marker-end="url(#ib-d1-teal)"/>`);
    }
    lines.push(svgText(488, 316, "Planetary surface (parallel, equal spacing)", { size: 9.5, fill: PALETTE.ink, weight: 600, anchor: "middle" }));

    return {
      visualFamily: "grav-astro",
      svgMarkup: svgWrap("Kepler elliptical equal-area orbit and radial versus near-surface uniform gravitational field lines", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "satellite-drag-hl") {
    const r1Km = spec.initialRadiusKm as number;
    const r2Km = spec.finalRadiusKm as number;
    const mSat = spec.satelliteMassKg as number;
    const showR1 = !hidden.has("initialRadiusKm");
    const showR2 = !hidden.has("finalRadiusKm");
    const showMSat = !hidden.has("satelliteMassKg");

    lines.push(svgText(24, 24, "HL Satellite Orbital Decay Under Weak Atmospheric Viscous Drag", { size: 13, weight: 700 }));

    // Left: Planet + decaying spiral orbit
    lines.push(`<rect x="24" y="42" width="322" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    const cx = 185;
    const cy = 192;
    lines.push(`<circle cx="${cx}" cy="${cy}" r="112" fill="none" stroke="${PALETTE.blue}" stroke-width="1.8" stroke-dasharray="6,4"/>`);
    lines.push(`<circle cx="${cx}" cy="${cy}" r="78" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
    lines.push(`<circle cx="${cx}" cy="${cy}" r="42" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`);
    lines.push(svgText(cx, cy + 4, "Planet", { size: 11.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

    // Spiral connecting outer to inner orbit
    const spPts: [number, number][] = [];
    for (let i = 0; i <= 40; i += 1) {
      const f = i / 40;
      const rad = 112 - 34 * f;
      const ang = -Math.PI / 2 + f * 1.45 * Math.PI;
      spPts.push([cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]);
    }
    lines.push(`<path d="${polylinePath(spPts)}" fill="none" stroke="${PALETTE.amber}" stroke-width="2.4"/>`);
    lines.push(`<circle cx="${cx}" cy="${cy - 112}" r="5.5" fill="${PALETTE.blue}"/>`);
    lines.push(`<line x1="${cx + 6}" y1="${cy - 112}" x2="${cx + 46}" y2="${cy - 112}" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#ib-d1-blue)"/>`);
    lines.push(`<line x1="${cx - 6}" y1="${cy - 112}" x2="${cx - 38}" y2="${cy - 112}" stroke="${PALETTE.red}" stroke-width="2" marker-end="url(#ib-d1-red)"/>`);
    lines.push(svgText(cx + 50, cy - 108, "v", { size: 11, fill: PALETTE.blue, weight: 700, italic: true }));
    lines.push(svgText(cx - 44, cy - 108, "Drag", { size: 10.5, fill: PALETTE.red, weight: 700, anchor: "end" }));
    lines.push(svgText(cx, 322, "Outer r₁ (dashed) → Inner r₂ (solid)", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    // Right: Orbital Energy vs Radius graph
    lines.push(`<rect x="362" y="42" width="254" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(489, 66, "Orbital Energy vs Radius r", { size: 11.5, weight: 700, anchor: "middle" }));
    const gx0 = 388;
    const gy0 = 178;
    const gpw = 204;
    lines.push(`<line x1="${gx0}" y1="${gy0}" x2="${gx0 + gpw + 8}" y2="${gy0}" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#ib-d1-ink)"/>`);
    lines.push(`<line x1="${gx0}" y1="274" x2="${gx0}" y2="86" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#ib-d1-ink)"/>`);
    lines.push(svgText(gx0 + gpw + 4, gy0 - 6, "r", { size: 11, weight: 700, anchor: "end", italic: true }));

    const ekCurve: [number, number][] = [];
    const etCurve: [number, number][] = [];
    const epCurve: [number, number][] = [];
    for (let i = 0; i <= 36; i += 1) {
      const f = i / 36;
      const rNorm = 0.42 + 1.4 * f;
      const px = gx0 + 18 + f * (gpw - 26);
      ekCurve.push([px, gy0 - 34 / rNorm]);
      etCurve.push([px, gy0 + 34 / rNorm]);
      epCurve.push([px, Math.min(272, gy0 + 68 / rNorm)]);
    }
    lines.push(`<path d="${polylinePath(ekCurve)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2"/>`);
    lines.push(`<path d="${polylinePath(etCurve)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);
    lines.push(`<path d="${polylinePath(epCurve)}" fill="none" stroke="${PALETTE.teal}" stroke-width="2" stroke-dasharray="5,3"/>`);
    lines.push(svgSubText(560, 128, "E", "k", "", { size: 11, fill: PALETTE.blue }));
    lines.push(svgSubText(560, 212, "E", "tot", "", { size: 11, fill: PALETTE.red }));
    lines.push(svgSubText(560, 248, "E", "p", "", { size: 11, fill: PALETTE.teal }));

    const infoLine = `${showR1 ? `r₁=${fmtSvgNum(r1Km)} km` : "r₁"} → ${showR2 ? `r₂=${fmtSvgNum(r2Km)} km` : "r₂"}`;
    if (showR1) publicNumbers.push(r1Km);
    if (showR2) publicNumbers.push(r2Km);
    if (showMSat) publicNumbers.push(mSat);
    lines.push(svgText(489, 298, infoLine, { size: 10.5, fill: PALETTE.ink, weight: 600, anchor: "middle" }));
    lines.push(svgText(489, 318, showMSat ? `Satellite mass m = ${fmtSvgNum(mSat)} kg` : "Satellite mass m", { size: 10.5, fill: PALETTE.muted, anchor: "middle" }));

    return {
      visualFamily: "grav-astro",
      svgMarkup: svgWrap("Satellite decaying to lower circular orbit under atmospheric drag with orbital energy curves", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // launch-energetics-hl
  const m24 = spec.planetMass1e24Kg as number;
  const rKm = spec.planetRadiusKm as number;
  const hKm = spec.orbitAltitudeKm as number;
  const mSat = spec.satelliteMassKg as number;
  const showR = !hidden.has("planetRadiusKm");
  const showH = !hidden.has("orbitAltitudeKm");
  const showM = !hidden.has("planetMass1e24Kg") && !hidden.has("planetMassKg");
  const showSat = !hidden.has("satelliteMassKg");

  lines.push(svgText(24, 24, "HL Satellite Launch Energetics from a Non-Rotating Planet Surface", { size: 13, weight: 700 }));

  // Left: Planet of radius R + launch trajectory to circular orbit r = R + h
  lines.push(`<rect x="24" y="42" width="376" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  const cx = 204;
  const cy = 200;
  lines.push(`<circle cx="${cx}" cy="${cy}" r="110" fill="none" stroke="${PALETTE.blue}" stroke-width="2" stroke-dasharray="6,4"/>`);
  lines.push(`<circle cx="${cx}" cy="${cy}" r="58" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2.2"/>`);
  lines.push(svgText(cx, cy + 5, "Non-rotating planet", { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

  // Surface launch site -> orbital insertion curve
  lines.push(`<circle cx="${cx}" cy="${cy - 58}" r="4.5" fill="${PALETTE.red}"/>`);
  lines.push(`<path d="M ${cx},${cy - 58} Q ${cx + 58},${cy - 108} ${cx + 110},${cy}" fill="none" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#ib-d1-red)"/>`);
  lines.push(`<circle cx="${cx + 110}" cy="${cy}" r="5.5" fill="${PALETTE.blue}"/>`);
  lines.push(`<line x1="${cx + 110}" y1="${cy + 6}" x2="${cx + 110}" y2="${cy + 46}" stroke="${PALETTE.blue}" stroke-width="2" marker-end="url(#ib-d1-blue)"/>`);
  lines.push(svgText(cx + 124, cy + 32, "v orb", { size: 10.5, fill: PALETTE.blue, weight: 700 }));
  lines.push(svgText(cx - 8, cy - 66, "Rest on surface (v = 0)", { size: 10, fill: PALETTE.red, weight: 700, anchor: "end" }));

  // Radius R and altitude h dimensions
  lines.push(`<line x1="${cx}" y1="${cy}" x2="${cx - 58}" y2="${cy}" stroke="${PALETTE.ink}" stroke-width="1.6"/>`);
  lines.push(svgText(cx - 29, cy - 6, "R", { size: 11, weight: 700, anchor: "middle", italic: true }));
  lines.push(`<line x1="${cx - 58}" y1="${cy}" x2="${cx - 110}" y2="${cy}" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="3,2"/>`);
  lines.push(svgText(cx - 84, cy - 6, "h", { size: 11, fill: PALETTE.blue, weight: 700, anchor: "middle", italic: true }));

  // Right data card
  lines.push(`<rect x="416" y="42" width="204" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(430, 66, "Launch Parameters", { size: 12, weight: 700 }));
  lines.push(`<line x1="430" y1="76" x2="606" y2="76" stroke="${PALETTE.grid}" stroke-width="1"/>`);
  let py = 104;
  const row = (t: string, n?: number, c: string = PALETTE.ink) => {
    lines.push(svgText(430, py, t, { size: 11, fill: c, weight: 600 }));
    if (n !== undefined) publicNumbers.push(n);
    publicLabels.push(t);
    py += 28;
  };
  row(showM ? `M = ${fmtSvgNum(m24)} × 10²⁴ kg` : "Planet mass M", showM ? m24 * 1e24 : undefined);
  row(showR ? `Radius R = ${fmtSvgNum(rKm)} km` : "Planet radius R", showR ? rKm : undefined, PALETTE.teal);
  row(showH ? `Altitude h = ${fmtSvgNum(hKm)} km` : "Orbit altitude h", showH ? hKm : undefined, PALETTE.blue);
  row(showSat ? `Satellite m = ${fmtSvgNum(mSat)} kg` : "Satellite mass m", showSat ? mSat : undefined, PALETTE.red);
  lines.push(svgText(430, py + 12, "Surface: E = −GMm / R", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(430, py + 32, "Orbit: E = −GMm / (2r)", { size: 10.5, fill: PALETTE.muted }));
  lines.push(svgText(430, py + 52, "r = R + h", { size: 10.5, fill: PALETTE.blue, weight: 600 }));

  return {
    visualFamily: "grav-astro",
    svgMarkup: svgWrap("Satellite launch from rest on non-rotating planet surface into circular orbit", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const d1KeplerPlugin: DomainKindPlugin = {
  domain: "grav-astro",
  kind: "ib-d1-kepler-drag-launch-energetics",
  summary:
    "IB Physics 2025 D.1 SL Kepler 1st/2nd/3rd laws, spherical point-mass & near-surface uniform field lines, plus HL atmospheric viscous drag orbital decay and launch energetics from a non-rotating planet surface (zero interior g ∝ r).",
  requiredFields: d1KeplerFields,
  optionalFields: d1KeplerOptionalFields,
  physicalConstraints: [
    "G = 6.67 × 10^-11 N m^2 kg^-2; zero interior g ∝ r",
    "HL-only: satellite drag orbital decay & launch energetics from surface",
  ],
  probeSpecs: [
    {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "kepler-field-sl",
      radius1Au: 1.0,
      radius2Au: 4.0,
      period1Yr: 1.0,
      eccentricity: 0.4,
    },
    {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "satellite-drag-hl",
      planetMass1e24Kg: 5.97,
      initialRadiusKm: 7000,
      finalRadiusKm: 6700,
      satelliteMassKg: 800,
    },
    {
      kind: "ib-d1-kepler-drag-launch-energetics",
      mode: "launch-energetics-hl",
      planetMass1e24Kg: 5.97,
      planetRadiusKm: 6370,
      orbitAltitudeKm: 630,
      satelliteMassKg: 500,
    },
  ],
  validate: validateD1Kepler,
  solve: solveD1Kepler,
  renderSvg: renderD1KeplerSvg,
};

/* ========================================================================== */
/*  10. ib-d4-induction-coil-entry-freq-self (em-induction, IB D.4 HL ONLY)   */
/* ========================================================================== */

const d4InductionFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-d4-induction-coil-entry-freq-self"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["coil-entry-exit", "rotating-2f", "oscillating-magnet-self"],
  },
];

const d4InductionOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "turnsN", type: "number", bounds: "1 <= N <= 600" },
  { name: "fieldBT", type: "number", unit: "T", bounds: "0.05 <= B <= 1.5" },
  { name: "coilWidthCm", type: "number", unit: "cm", bounds: "4 <= w <= 20" },
  { name: "coilLengthCm", type: "number", unit: "cm", bounds: "4 <= len <= 20" },
  { name: "regionWidthCm", type: "number", unit: "cm", bounds: "len + 4 <= regW <= 60" },
  { name: "speedMs", type: "number", unit: "m s^-1", bounds: "0.2 <= v <= 4.0" },
  { name: "coilResistanceOhm", type: "number", unit: "Ohm", bounds: "0.5 <= R <= 20" },
  { name: "areaCm2", type: "number", unit: "cm^2", bounds: "10 <= A <= 250" },
  { name: "baseFreqHz", type: "number", unit: "Hz", bounds: "5 <= f <= 50" },
  { name: "freqFactor", type: "number", bounds: "2 or 3" },
  { name: "oscFreqHz", type: "number", unit: "Hz", bounds: "0.5 <= f <= 4.0" },
  { name: "peakEmfMV", type: "number", unit: "mV", bounds: "15 <= eMax <= 240" },
  { name: "circuitClosed", type: "boolean" },
];

function validateD4Induction(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-d4-induction-coil-entry-freq-self") {
    issues.push('kind must be "ib-d4-induction-coil-entry-freq-self"');
  }
  const mode = spec.mode;
  if (mode === "coil-entry-exit") {
    if (!isPosNum(spec.turnsN) || !Number.isInteger(spec.turnsN) || spec.turnsN > 60) {
      issues.push("turnsN must be an integer in [1, 60]");
    }
    if (!isPosNum(spec.fieldBT) || spec.fieldBT < 0.1 || spec.fieldBT > 1.5) issues.push("fieldBT in [0.1, 1.5] T");
    if (!isPosNum(spec.coilWidthCm) || spec.coilWidthCm < 4 || spec.coilWidthCm > 20) issues.push("coilWidthCm in [4, 20]");
    if (!isPosNum(spec.coilLengthCm) || spec.coilLengthCm < 4 || spec.coilLengthCm > 20) issues.push("coilLengthCm in [4, 20]");
    if (
      !isPosNum(spec.regionWidthCm) ||
      !isPosNum(spec.coilLengthCm) ||
      spec.regionWidthCm < spec.coilLengthCm + 4 ||
      spec.regionWidthCm > 60
    ) {
      issues.push("regionWidthCm must exceed coilLengthCm by at least 4 cm and be <= 60 cm");
    }
    if (!isPosNum(spec.speedMs) || spec.speedMs < 0.2 || spec.speedMs > 4.0) issues.push("speedMs in [0.2, 4.0]");
    if (!isPosNum(spec.coilResistanceOhm) || spec.coilResistanceOhm < 0.5 || spec.coilResistanceOhm > 20) {
      issues.push("coilResistanceOhm in [0.5, 20]");
    }
  } else if (mode === "rotating-2f") {
    if (!isPosNum(spec.turnsN) || !Number.isInteger(spec.turnsN) || spec.turnsN < 10 || spec.turnsN > 200) {
      issues.push("turnsN must be an integer in [10, 200]");
    }
    if (!isPosNum(spec.fieldBT) || spec.fieldBT < 0.05 || spec.fieldBT > 0.8) issues.push("fieldBT in [0.05, 0.8] T");
    if (!isPosNum(spec.areaCm2) || spec.areaCm2 < 10 || spec.areaCm2 > 250) issues.push("areaCm2 in [10, 250] cm^2");
    if (!isPosNum(spec.baseFreqHz) || spec.baseFreqHz < 5 || spec.baseFreqHz > 50) issues.push("baseFreqHz in [5, 50] Hz");
    if (spec.freqFactor !== 2 && spec.freqFactor !== 3) issues.push("freqFactor must be 2 or 3");
  } else if (mode === "oscillating-magnet-self") {
    if (!isPosNum(spec.oscFreqHz) || spec.oscFreqHz < 0.5 || spec.oscFreqHz > 4.0) issues.push("oscFreqHz in [0.5, 4.0] Hz");
    if (!isPosNum(spec.peakEmfMV) || spec.peakEmfMV < 15 || spec.peakEmfMV > 240) issues.push("peakEmfMV in [15, 240] mV");
    if (!isPosNum(spec.turnsN) || !Number.isInteger(spec.turnsN) || spec.turnsN < 50 || spec.turnsN > 600) {
      issues.push("turnsN must be an integer in [50, 600]");
    }
    if (typeof spec.circuitClosed !== "boolean") issues.push("circuitClosed must be boolean");
  } else {
    issues.push('mode must be "coil-entry-exit", "rotating-2f", or "oscillating-magnet-self"');
  }
  return { valid: issues.length === 0, issues };
}

function solveD4Induction(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "coil-entry-exit" | "rotating-2f" | "oscillating-magnet-self";
  const sharedAnchors: VerifiedQuantityMap = {
    coilInsideZeroEmfAnchor:
      "while the rectangular coil is completely inside the uniform magnetic field the magnetic flux is constant so the rate of change of flux and induced emf are zero",
    coilExitOppositePolarityAnchor:
      "as the coil exits the magnetic field the magnetic flux decreases so by Lenz law the induced emf and current reverse direction to oppose the decrease",
    doubledFreqWaveformAnchor:
      "doubling the rotation frequency halves the period and doubles the peak induced emf because the maximum rate of change of flux linkage doubles",
    oscillatingMagnetDampingAnchor:
      "in a closed coil the induced current opposes the oscillating magnet motion and dissipates thermal energy in the coil resistance causing the oscillation amplitude to decay",
    qualitativeSelfInductionAnchor:
      "changing the current in a coil changes the magnetic flux through the same coil which induces an opposing emf that resists the change in current",
  };

  if (mode === "coil-entry-exit") {
    const N = spec.turnsN as number;
    const B = spec.fieldBT as number;
    const wCm = spec.coilWidthCm as number;
    const lenCm = spec.coilLengthCm as number;
    const regCm = spec.regionWidthCm as number;
    const v = spec.speedMs as number;
    const R = spec.coilResistanceOhm as number;

    const wM = wCm * 1e-2;
    const lenM = lenCm * 1e-2;
    const regM = regCm * 1e-2;
    const maxFluxWb = B * wM * lenM;
    const maxFluxLinkageMWb = N * maxFluxWb * 1000;
    const entryEmfV = N * B * wM * v;
    const entryEmfMV = entryEmfV * 1000;
    const inducedCurrentA = entryEmfV / R;
    const brakingForceN = N * B * inducedCurrentA * wM;
    const brakingForceMN = brakingForceN * 1000;
    const powerW = entryEmfV * inducedCurrentA;
    const entryTimeS = lenM / v;
    const plateauTimeS = (regM - lenM) / v;

    return {
      solverId: "sixthphysics/ib-partial-complete/d4-induction-coil-entry-freq-self/1.0.0",
      quantities: {
        ...sharedAnchors,
        turnsN: N,
        fieldBT: B,
        coilWidthCm: wCm,
        coilLengthCm: lenCm,
        regionWidthCm: regCm,
        speedMs: v,
        coilResistanceOhm: R,
        maxFluxWb,
        maxFluxLinkageMWb,
        entryEmfV,
        entryEmfMV,
        insideEmfV: 0,
        inducedCurrentA,
        brakingForceN,
        brakingForceMN,
        powerDissipatedW: powerW,
        entryTimeS,
        plateauTimeS,
        noTurnsTrapEmfV: B * wM * v,
        cmTrapEmfV: N * B * wCm * v,
        noTurnsTrapForceMN: B * inducedCurrentA * wM * 1000,
      },
      publicNumbers: [N, B, wCm, lenCm, regCm, v, R],
    };
  }

  if (mode === "rotating-2f") {
    const N = spec.turnsN as number;
    const B = spec.fieldBT as number;
    const areaCm2 = spec.areaCm2 as number;
    const f1 = spec.baseFreqHz as number;
    const factor = spec.freqFactor as number;
    const areaM2 = areaCm2 * 1e-4;
    const omega1 = 2 * Math.PI * f1;
    const peakEmf1V = N * B * areaM2 * omega1;
    const peakEmf2V = peakEmf1V * factor;
    const period1Ms = 1000 / f1;
    const period2Ms = period1Ms / factor;
    const maxFluxLinkageMWb = N * B * areaM2 * 1000;

    return {
      solverId: "sixthphysics/ib-partial-complete/d4-induction-coil-entry-freq-self/1.0.0",
      quantities: {
        ...sharedAnchors,
        turnsN: N,
        fieldBT: B,
        areaCm2,
        baseFreqHz: f1,
        newFreqHz: f1 * factor,
        freqFactor: factor,
        peakEmf1V,
        peakEmf2V,
        period1Ms,
        period2Ms,
        maxFluxLinkageMWb,
        noTwoPiTrapEmf1V: N * B * areaM2 * f1,
        quadScaleTrapEmf2V: peakEmf1V * factor * factor,
        unchangedAmpTrapEmf2V: peakEmf1V,
      },
      publicNumbers: [N, B, areaCm2, f1, factor],
    };
  }

  const f = spec.oscFreqHz as number;
  const eMaxMV = spec.peakEmfMV as number;
  const N = spec.turnsN as number;
  const periodS = 1 / f;
  const maxFluxRateWbS = (eMaxMV * 1e-3) / N;
  const maxFluxRateUWbS = maxFluxRateWbS * 1e6;

  return {
    solverId: "sixthphysics/ib-partial-complete/d4-induction-coil-entry-freq-self/1.0.0",
    quantities: {
      ...sharedAnchors,
      oscFreqHz: f,
      oscPeriodS: periodS,
      peakEmfMV: eMaxMV,
      turnsN: N,
      maxFluxRateWbS,
      maxFluxRateUWbS,
      multiplyTurnsTrapUWbS: eMaxMV * 1e-3 * N * 1e6,
      noMilliTrapUWbS: (eMaxMV / N) * 1e6,
    },
    publicNumbers: [f, eMaxMV, N],
  };
}

function renderD4InductionSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "coil-entry-exit" | "rotating-2f" | "oscillating-magnet-self";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-d4-blue", PALETTE.blue),
    arrowMarkerDef("ib-d4-red", PALETTE.red),
    arrowMarkerDef("ib-d4-teal", PALETTE.teal),
    arrowMarkerDef("ib-d4-ink", PALETTE.ink),
  ].join("");
  const lines: string[] = [];

  if (mode === "coil-entry-exit") {
    const N = spec.turnsN as number;
    const B = spec.fieldBT as number;
    const wCm = spec.coilWidthCm as number;
    const lenCm = spec.coilLengthCm as number;
    const v = spec.speedMs as number;
    const R = spec.coilResistanceOhm as number;

    lines.push(svgText(24, 24, "HL Rectangular Coil Moving Into, Across, and Out of a Uniform B-Field", { size: 13, weight: 700 }));

    // Top diagram: Uniform B-field (into page crosses) & moving coil
    lines.push(`<rect x="24" y="38" width="592" height="122" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    // Shaded uniform B region
    lines.push(`<rect x="196" y="54" width="214" height="92" fill="${PALETTE.blueSoft}" opacity="0.5" stroke="${PALETTE.blue}" stroke-width="1.6" stroke-dasharray="5,4"/>`);
    for (const bx of [224, 266, 308, 350, 392]) {
      for (const by of [76, 102, 128]) {
        lines.push(svgText(bx, by, "×", { size: 13, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
      }
    }
    // Entering coil rectangle
    lines.push(`<rect x="150" y="72" width="76" height="56" fill="none" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
    lines.push(`<line x1="162" y1="100" x2="210" y2="100" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#ib-d4-red)"/>`);
    lines.push(svgText(186, 92, "v", { size: 11.5, fill: PALETTE.red, weight: 700, anchor: "middle", italic: true }));
    lines.push(svgText(142, 104, !hidden.has("coilWidthCm") ? `${fmtSvgNum(wCm)} cm` : "w", { size: 10.5, fill: PALETTE.red, weight: 700, anchor: "end" }));
    if (!hidden.has("coilWidthCm")) publicNumbers.push(wCm);

    // Top-right concise parameters
    if (!hidden.has("turnsN")) publicNumbers.push(N);
    if (!hidden.has("fieldBT")) publicNumbers.push(B);
    if (!hidden.has("speedMs")) publicNumbers.push(v);
    if (!hidden.has("coilResistanceOhm")) publicNumbers.push(R);
    if (!hidden.has("coilLengthCm")) publicNumbers.push(lenCm);

    lines.push(svgText(430, 68, `N = ${!hidden.has("turnsN") ? N : "?"} turns, B = ${!hidden.has("fieldBT") ? fmtSvgNum(B) : "?"} T`, { size: 11, fill: PALETTE.blue, weight: 700 }));
    lines.push(svgText(430, 92, `Speed v = ${!hidden.has("speedMs") ? fmtSvgNum(v) : "?"} m s⁻¹`, { size: 11, fill: PALETTE.red, weight: 600 }));
    lines.push(svgText(430, 116, `Length l = ${!hidden.has("coilLengthCm") ? fmtSvgNum(lenCm) : "?"} cm, R = ${!hidden.has("coilResistanceOhm") ? fmtSvgNum(R) : "?"} Ω`, { size: 10.5, fill: PALETTE.ink, weight: 600 }));
    lines.push(svgText(430, 140, "B into page (region wider than coil)", { size: 10, fill: PALETTE.muted }));

    // Bottom left: Flux Φ(t) trapezoid graph
    lines.push(`<rect x="24" y="174" width="286" height="168" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(167, 194, "Magnetic Flux Φ(t)", { size: 11.5, weight: 700, anchor: "middle", fill: PALETTE.teal }));
    const fx0 = 60;
    const fy0 = 314;
    lines.push(`<line x1="${fx0}" y1="${fy0}" x2="294" y2="${fy0}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(`<line x1="${fx0}" y1="${fy0}" x2="${fx0}" y2="206" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(`<polyline points="60,314 114,228 214,228 268,314" fill="none" stroke="${PALETTE.teal}" stroke-width="2.6"/>`);
    lines.push(svgText(164, 222, "Completely inside (Φ const)", { size: 9.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));
    lines.push(svgText(290, 330, "t", { size: 10.5, weight: 700, anchor: "end", italic: true }));

    // Bottom right: Induced emf ε(t) bipolar pulse graph
    lines.push(`<rect x="330" y="174" width="286" height="168" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(473, 194, "Induced emf ε(t) = −N ΔΦ/Δt", { size: 11.5, weight: 700, anchor: "middle", fill: PALETTE.red }));
    const ex0 = 366;
    const eyMid = 266;
    lines.push(`<line x1="${ex0}" y1="${eyMid}" x2="600" y2="${eyMid}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(`<line x1="${ex0}" y1="322" x2="${ex0}" y2="206" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(`<polyline points="366,266 366,226 420,226 420,266 520,266 520,306 574,306 574,266" fill="none" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
    lines.push(svgText(393, 219, "Entry", { size: 9.5, fill: PALETTE.red, weight: 700, anchor: "middle" }));
    lines.push(svgText(470, 257, "ε = 0", { size: 10, fill: PALETTE.ink, weight: 700, anchor: "middle" }));
    lines.push(svgText(547, 322, "Exit", { size: 9.5, fill: PALETTE.red, weight: 700, anchor: "middle" }));

    return {
      visualFamily: "em-induction",
      svgMarkup: svgWrap("Rectangular coil moving through uniform magnetic field with flux and induced emf pulse graphs", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "rotating-2f") {
    const N = spec.turnsN as number;
    const B = spec.fieldBT as number;
    const areaCm2 = spec.areaCm2 as number;
    const f1 = spec.baseFreqHz as number;
    const factor = spec.freqFactor as number;

    lines.push(svgText(24, 24, `HL Rotating Coil Generator: Comparing Frequency f vs ${factor}f Waveforms`, { size: 13, weight: 700 }));

    // Left: Waveform comparison graph (f dashed blue, factor*f solid red with factor× amplitude and 1/factor period!)
    const x0 = 66;
    const yMid = 192;
    const pw = 354;
    const amp1 = 44;
    const amp2 = Math.min(110, amp1 * factor);

    lines.push(`<line x1="${x0}" y1="${yMid}" x2="${x0 + pw + 10}" y2="${yMid}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(`<line x1="${x0}" y1="${yMid + 120}" x2="${x0}" y2="${yMid - 122}" stroke="${PALETTE.ink}" stroke-width="1.8" marker-end="url(#ib-d4-ink)"/>`);
    lines.push(svgText(x0 + pw / 2, 338, "Time t", { size: 11.5, weight: 600, anchor: "middle" }));
    lines.push(svgText(24, yMid, "Induced emf ε", { size: 11.5, weight: 600, anchor: "middle", rotate: `rotate(-90 24 ${yMid})` }));

    const pts1: [number, number][] = [];
    const pts2: [number, number][] = [];
    for (let i = 0; i <= 96; i += 1) {
      const u = i / 96; // 1.0 full period of f1
      const px = x0 + u * pw;
      pts1.push([px, yMid - amp1 * Math.sin(2 * Math.PI * u)]);
      pts2.push([px, yMid - amp2 * Math.sin(2 * Math.PI * factor * u)]);
    }
    lines.push(`<path d="${polylinePath(pts1)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.4" stroke-dasharray="6,4"/>`);
    lines.push(`<path d="${polylinePath(pts2)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
    lines.push(svgText(x0 + pw, yMid + 18, "T", { size: 11, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
    lines.push(svgText(x0 + pw / factor, yMid + 18, `T/${factor}`, { size: 11, fill: PALETTE.red, weight: 700, anchor: "middle" }));

    // Right data panel
    lines.push(`<rect x="438" y="44" width="182" height="276" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(452, 68, "Rotating Coil Data", { size: 12, weight: 700 }));
    lines.push(`<line x1="452" y1="78" x2="606" y2="78" stroke="${PALETTE.grid}" stroke-width="1"/>`);

    if (!hidden.has("turnsN")) publicNumbers.push(N);
    if (!hidden.has("fieldBT")) publicNumbers.push(B);
    if (!hidden.has("areaCm2")) publicNumbers.push(areaCm2);
    if (!hidden.has("baseFreqHz")) publicNumbers.push(f1);
    publicNumbers.push(factor);

    lines.push(svgText(452, 106, `Turns N = ${!hidden.has("turnsN") ? N : "?"}`, { size: 11, weight: 600 }));
    lines.push(svgText(452, 132, `Field B = ${!hidden.has("fieldBT") ? fmtSvgNum(B) : "?"} T`, { size: 11, weight: 600 }));
    lines.push(svgText(452, 158, `Area A = ${!hidden.has("areaCm2") ? fmtSvgNum(areaCm2) : "?"} cm²`, { size: 11, weight: 600 }));
    lines.push(svgText(452, 184, `Initial f = ${!hidden.has("baseFreqHz") ? fmtSvgNum(f1) : "?"} Hz`, { size: 11, fill: PALETTE.blue, weight: 700 }));
    lines.push(`<line x1="452" y1="204" x2="606" y2="204" stroke="${PALETTE.grid}" stroke-width="1"/>`);
    lines.push(`<line x1="452" y1="228" x2="484" y2="228" stroke="${PALETTE.blue}" stroke-width="2.4" stroke-dasharray="5,3"/>`);
    lines.push(svgText(490, 232, "Frequency f", { size: 10.5, fill: PALETTE.blue, weight: 600 }));
    lines.push(`<line x1="452" y1="254" x2="484" y2="254" stroke="${PALETTE.red}" stroke-width="2.6"/>`);
    lines.push(svgText(490, 258, `Frequency ${factor}f`, { size: 10.5, fill: PALETTE.red, weight: 600 }));
    lines.push(svgText(452, 290, "Sinusoidal emf ε(t)", { size: 10.5, fill: PALETTE.muted }));

    return {
      visualFamily: "em-induction",
      svgMarkup: svgWrap("Rotating coil generator induced emf waveforms comparing baseline frequency f and higher frequency", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // oscillating-magnet-self
  const f = spec.oscFreqHz as number;
  const eMaxMV = spec.peakEmfMV as number;
  const N = spec.turnsN as number;
  const closed = spec.circuitClosed as boolean;

  lines.push(svgText(24, 24, "HL Magnet Oscillating on a Spring Above a Conducting Coil", { size: 13, weight: 700 }));

  // Left: Ceiling, spring, bar magnet N/S oscillating into/out of solenoid coil + switch/resistor
  lines.push(`<rect x="24" y="42" width="290" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(`<line x1="100" y1="62" x2="210" y2="62" stroke="${PALETTE.ink}" stroke-width="3.2"/>`);
  lines.push(`<path d="${zigzagVerticalSpring(155, 62, 134, 6, 12)}" fill="none" stroke="${PALETTE.ink}" stroke-width="2"/>`);
  // Bar magnet
  lines.push(`<rect x="139" y="134" width="32" height="32" fill="${PALETTE.redSoft}" stroke="${PALETTE.red}" stroke-width="1.8"/>`);
  lines.push(`<rect x="139" y="166" width="32" height="32" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.8"/>`);
  lines.push(svgText(155, 155, "N", { size: 12, fill: PALETTE.red, weight: 700, anchor: "middle" }));
  lines.push(svgText(155, 187, "S", { size: 12, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  // Up/down oscillation arrows
  lines.push(`<line x1="114" y1="146" x2="114" y2="188" stroke="${PALETTE.teal}" stroke-width="1.8" marker-start="url(#ib-d4-teal)" marker-end="url(#ib-d4-teal)"/>`);

  // Solenoid coil directly below magnet
  lines.push(`<rect x="122" y="220" width="66" height="66" rx="4" fill="#ffffff" stroke="${PALETTE.amber}" stroke-width="2.2"/>`);
  for (const cy of [232, 244, 256, 268, 280]) {
    lines.push(`<line x1="122" y1="${cy}" x2="188" y2="${cy}" stroke="${PALETTE.amber}" stroke-width="1.6"/>`);
  }
  // Leads to resistor/galvanometer
  lines.push(`<polyline points="188,232 264,232 264,276 188,276" fill="none" stroke="${PALETTE.ink}" stroke-width="1.8"/>`);
  lines.push(`<circle cx="264" cy="254" r="14" fill="#ffffff" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(svgText(264, 259, "G", { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
  lines.push(svgText(155, 312, closed ? "Closed coil circuit (Lenz damping)" : "Open coil circuit (no induced current)", { size: 10.5, fill: PALETTE.muted, anchor: "middle", weight: 600 }));

  // Right: Induced emf & oscillation trace + data
  lines.push(`<rect x="330" y="42" width="286" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  lines.push(svgText(473, 66, "Induced Emf Trace & Coil Data", { size: 12, weight: 700, anchor: "middle" }));
  const gx0 = 356;
  const gyMid = 148;
  const gpw = 236;
  lines.push(`<line x1="${gx0}" y1="${gyMid}" x2="${gx0 + gpw + 8}" y2="${gyMid}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
  lines.push(`<line x1="${gx0}" y1="${gyMid + 58}" x2="${gx0}" y2="${gyMid - 58}" stroke="${PALETTE.ink}" stroke-width="1.5" marker-end="url(#ib-d4-ink)"/>`);
  const oscPts: [number, number][] = [];
  for (let i = 0; i <= 72; i += 1) {
    const u = i / 72;
    const damp = closed ? Math.exp(-1.4 * u) : 1;
    oscPts.push([gx0 + u * gpw, gyMid - 48 * damp * Math.sin(6 * Math.PI * u)]);
  }
  lines.push(`<path d="${polylinePath(oscPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2.2"/>`);

  if (!hidden.has("oscFreqHz")) publicNumbers.push(f);
  if (!hidden.has("peakEmfMV")) publicNumbers.push(eMaxMV);
  if (!hidden.has("turnsN")) publicNumbers.push(N);
  lines.push(svgText(356, 240, `Oscillation f = ${!hidden.has("oscFreqHz") ? fmtSvgNum(f) : "?"} Hz`, { size: 11.5, weight: 600 }));
  lines.push(svgText(356, 266, `Peak emf = ${!hidden.has("peakEmfMV") ? fmtSvgNum(eMaxMV) : "?"} mV`, { size: 11.5, fill: PALETTE.red, weight: 600 }));
  lines.push(svgText(356, 292, `Coil turns N = ${!hidden.has("turnsN") ? N : "?"}`, { size: 11.5, fill: PALETTE.amber, weight: 600 }));
  lines.push(svgText(356, 318, "Lenz law conserves mechanical + thermal energy", { size: 10, fill: PALETTE.muted }));

  return {
    visualFamily: "em-induction",
    svgMarkup: svgWrap("Bar magnet oscillating on spring above conducting coil with induced emf waveform", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const d4InductionPlugin: DomainKindPlugin = {
  domain: "em-induction",
  kind: "ib-d4-induction-coil-entry-freq-self",
  summary:
    "IB Physics 2025 D.4 (HL ONLY) rectangular coil entering/crossing/exiting uniform B-field (Φ(t) and ε(t) pulses), rotating-coil 2f waveform comparison, magnet oscillating on spring above coil, and qualitative self-induction (zero inductance L, zero RL, zero transformers/RMS).",
  requiredFields: d4InductionFields,
  optionalFields: d4InductionOptionalFields,
  physicalConstraints: [
    "Strictly HL ONLY (IB D.4)",
    "Explicitly zero inductance L, zero RL circuits, zero transformers/RMS",
  ],
  probeSpecs: [
    {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "coil-entry-exit",
      turnsN: 20,
      fieldBT: 0.4,
      coilWidthCm: 10,
      coilLengthCm: 12,
      regionWidthCm: 30,
      speedMs: 1.5,
      coilResistanceOhm: 4.0,
    },
    {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "rotating-2f",
      turnsN: 80,
      fieldBT: 0.25,
      areaCm2: 50,
      baseFreqHz: 25,
      freqFactor: 2,
    },
    {
      kind: "ib-d4-induction-coil-entry-freq-self",
      mode: "oscillating-magnet-self",
      oscFreqHz: 2.0,
      peakEmfMV: 120,
      turnsN: 400,
      circuitClosed: true,
    },
  ],
  validate: validateD4Induction,
  solve: solveD4Induction,
  renderSvg: renderD4InductionSvg,
};

/* ========================================================================== */
/*  11. ib-e3-e4-nuclear-decay-fission-plant (quantum-nuclear, IB E.3 + E.4)  */
/* ========================================================================== */

const e3e4NuclearFields: readonly DomainKindFieldSpec[] = [
  { name: "kind", type: "string", enumValues: ["ib-e3-e4-nuclear-decay-fission-plant"] },
  {
    name: "mode",
    type: "string",
    enumValues: ["beta-plus-isotopes-sl", "alpha-levels-lambda-hl", "fission-plant-sl"],
  },
];

const e3e4NuclearOptionalFields: readonly DomainKindFieldSpec[] = [
  { name: "parentA", type: "number", bounds: "11 <= A <= 64" },
  { name: "parentZ", type: "number", bounds: "6 <= Z <= 29" },
  { name: "decayType", type: "string", enumValues: ["beta-plus", "beta-minus"] },
  { name: "halfLifeHours", type: "number", unit: "h", bounds: "1 <= tHalf <= 24" },
  { name: "elapsedHalfLives", type: "number", bounds: "integer 1..4" },
  { name: "initialActivityMBq", type: "number", unit: "MBq", bounds: "40 <= A0 <= 800" },
  { name: "backgroundMBq", type: "number", unit: "MBq", bounds: "0 <= bg <= 20" },
  { name: "alphaEnergyMainMeV", type: "number", unit: "MeV", bounds: "4.2 <= Ea1 <= 6.2" },
  { name: "gammaEnergyMeV", type: "number", unit: "MeV", bounds: "0.08 <= Eg <= 0.65" },
  { name: "decayConstantSInv", type: "number", unit: "s^-1", bounds: "1e-4 <= lam <= 5e-3" },
  { name: "shortIntervalS", type: "number", unit: "s", bounds: "1 <= dtS <= 20" },
  { name: "longIntervalS", type: "number", unit: "s", bounds: "200 <= dtL <= 2000" },
  { name: "massDefectU", type: "number", unit: "u", bounds: "0.18 <= dm <= 0.24" },
  { name: "electricalPowerMW", type: "number", unit: "MW", bounds: "300 <= Pel <= 1200" },
  { name: "thermalEfficiencyPct", type: "number", unit: "%", bounds: "28 <= eff <= 40" },
];

function validateE3E4Nuclear(spec: Record<string, unknown>): DomainValidationResult {
  const issues: string[] = [];
  if (spec.kind !== "ib-e3-e4-nuclear-decay-fission-plant") {
    issues.push('kind must be "ib-e3-e4-nuclear-decay-fission-plant"');
  }
  const mode = spec.mode;
  if (mode === "beta-plus-isotopes-sl") {
    if (!isPosNum(spec.parentA) || !Number.isInteger(spec.parentA) || spec.parentA < 11 || spec.parentA > 64) {
      issues.push("parentA must be an integer in [11, 64]");
    }
    if (!isPosNum(spec.parentZ) || !Number.isInteger(spec.parentZ) || spec.parentZ < 6 || spec.parentZ > 29) {
      issues.push("parentZ must be an integer in [6, 29]");
    }
    if (spec.decayType !== "beta-plus" && spec.decayType !== "beta-minus") {
      issues.push('decayType must be "beta-plus" or "beta-minus"');
    }
    if (!isPosNum(spec.halfLifeHours) || spec.halfLifeHours < 1 || spec.halfLifeHours > 24) {
      issues.push("halfLifeHours in [1, 24]");
    }
    if (
      !isPosNum(spec.elapsedHalfLives) ||
      !Number.isInteger(spec.elapsedHalfLives) ||
      spec.elapsedHalfLives < 1 ||
      spec.elapsedHalfLives > 4
    ) {
      issues.push("elapsedHalfLives must be an integer in [1, 4]");
    }
    if (!isPosNum(spec.initialActivityMBq) || spec.initialActivityMBq < 40 || spec.initialActivityMBq > 800) {
      issues.push("initialActivityMBq in [40, 800]");
    }
    if (!isFiniteNum(spec.backgroundMBq) || spec.backgroundMBq < 0 || spec.backgroundMBq > 20) {
      issues.push("backgroundMBq in [0, 20]");
    }
  } else if (mode === "alpha-levels-lambda-hl") {
    if (!isPosNum(spec.alphaEnergyMainMeV) || spec.alphaEnergyMainMeV < 4.2 || spec.alphaEnergyMainMeV > 6.2) {
      issues.push("alphaEnergyMainMeV in [4.2, 6.2] MeV");
    }
    if (!isPosNum(spec.gammaEnergyMeV) || spec.gammaEnergyMeV < 0.08 || spec.gammaEnergyMeV > 0.65) {
      issues.push("gammaEnergyMeV in [0.08, 0.65] MeV");
    }
    if (!isPosNum(spec.decayConstantSInv) || spec.decayConstantSInv < 1e-4 || spec.decayConstantSInv > 5e-3) {
      issues.push("decayConstantSInv in [1e-4, 5e-3] s^-1");
    }
    if (!isPosNum(spec.shortIntervalS) || spec.shortIntervalS < 1 || spec.shortIntervalS > 20) {
      issues.push("shortIntervalS in [1, 20] s");
    }
    if (!isPosNum(spec.longIntervalS) || spec.longIntervalS < 200 || spec.longIntervalS > 2000) {
      issues.push("longIntervalS in [200, 2000] s");
    }
  } else if (mode === "fission-plant-sl") {
    if (!isPosNum(spec.massDefectU) || spec.massDefectU < 0.18 || spec.massDefectU > 0.24) {
      issues.push("massDefectU in [0.18, 0.24] u");
    }
    if (!isPosNum(spec.electricalPowerMW) || spec.electricalPowerMW < 300 || spec.electricalPowerMW > 1200) {
      issues.push("electricalPowerMW in [300, 1200] MW");
    }
    if (!isPosNum(spec.thermalEfficiencyPct) || spec.thermalEfficiencyPct < 28 || spec.thermalEfficiencyPct > 40) {
      issues.push("thermalEfficiencyPct in [28, 40]");
    }
  } else {
    issues.push('mode must be "beta-plus-isotopes-sl", "alpha-levels-lambda-hl", or "fission-plant-sl"');
  }
  return { valid: issues.length === 0, issues };
}

function solveE3E4Nuclear(spec: Record<string, unknown>): DomainSolveOutput {
  const mode = spec.mode as "beta-plus-isotopes-sl" | "alpha-levels-lambda-hl" | "fission-plant-sl";
  const sharedAnchors: VerifiedQuantityMap = {
    isotopeSpontaneousAnchor:
      "isotopes have the same proton number and different neutron numbers and radioactive decay is spontaneous and random because external conditions cannot alter it and individual decay times cannot be predicted",
    betaPlusNeutrinoAnchor:
      "in beta plus decay a proton transforms into a neutron emitting a positron and a neutrino so nucleon number stays constant while proton number decreases by one",
    pipeMedicalIsotopeAnchor:
      "underground pipe leak detection and medical imaging select a gamma emitter with a short half-life so radiation penetrates soil or tissue for external detection without lingering contamination",
    discreteAlphaLevelsAnchor:
      "alpha particles are emitted with discrete kinetic energies matching specific nuclear transitions and associated gamma photon energies providing direct evidence for discrete nuclear energy levels",
    smallLambdaTLimitAnchor:
      "the decay constant lambda approximates the probability of decay per unit time only when lambda times t is much smaller than one because exact decay probability is one minus e to the minus lambda t",
    spontaneousVsInducedFissionAnchor:
      "spontaneous fission splits an unstable heavy nucleus without external triggering whereas neutron-induced fission follows absorption of a thermal neutron sustaining a controlled chain reaction",
    heatExchangerReactorAnchor:
      "heat exchangers transfer thermal energy from the radioactive primary coolant loop to a separate secondary water loop generating steam for turbines without contaminating the turbine circuit",
  };

  if (mode === "beta-plus-isotopes-sl") {
    const A = spec.parentA as number;
    const Z = spec.parentZ as number;
    const dType = spec.decayType as "beta-plus" | "beta-minus";
    const tHalf = spec.halfLifeHours as number;
    const nHalf = spec.elapsedHalfLives as number;
    const a0 = spec.initialActivityMBq as number;
    const bg = spec.backgroundMBq as number;
    const daughterZ = dType === "beta-plus" ? Z - 1 : Z + 1;
    const remainingSourceMBq = a0 / 2 ** nHalf;
    const measuredTotalMBq = remainingSourceMBq + bg;
    const elapsedHours = tHalf * nHalf;

    return {
      solverId: "sixthphysics/ib-partial-complete/e3-e4-nuclear-decay-fission-plant/1.0.0",
      quantities: {
        ...sharedAnchors,
        parentA: A,
        parentZ: Z,
        daughterA: A,
        daughterZ,
        halfLifeHours: tHalf,
        elapsedHalfLives: nHalf,
        elapsedHours,
        initialActivityMBq: a0,
        backgroundMBq: bg,
        remainingSourceMBq,
        measuredTotalMBq,
        noBgSubtractTrapMBq: (a0 + bg) / 2 ** nHalf,
        linearHalfTrapMBq: a0 / (2 * nHalf),
      },
      publicNumbers: [A, Z, tHalf, nHalf, elapsedHours, a0, bg],
    };
  }

  if (mode === "alpha-levels-lambda-hl") {
    const ea1 = spec.alphaEnergyMainMeV as number;
    const eg = spec.gammaEnergyMeV as number;
    const lam = spec.decayConstantSInv as number;
    const dtS = spec.shortIntervalS as number;
    const dtL = spec.longIntervalS as number;

    const ea2 = ea1 - eg;
    const gammaFreqHz = (eg * 1e6 * IB_ELEMENTARY_E) / IB_PLANCK_H;
    const halfLifeS = Math.LN2 / lam;
    const approxShort = lam * dtS;
    const exactShort = 1 - Math.exp(-lam * dtS);
    const exactLong = 1 - Math.exp(-lam * dtL);
    const naiveLong = lam * dtL;

    return {
      solverId: "sixthphysics/ib-partial-complete/e3-e4-nuclear-decay-fission-plant/1.0.0",
      quantities: {
        ...sharedAnchors,
        alphaEnergyMainMeV: ea1,
        gammaEnergyMeV: eg,
        alphaEnergyExcitedMeV: ea2,
        gammaFreqHz,
        decayConstantSInv: lam,
        shortIntervalS: dtS,
        longIntervalS: dtL,
        halfLifeS,
        approxProbShort: approxShort,
        exactProbShort: exactShort,
        exactProbLong: exactLong,
        naiveLinearLong: naiveLong,
        addedGammaTrapMeV: ea1 + eg,
        survivalProbTrapLong: Math.exp(-lam * dtL),
      },
      publicNumbers: [ea1, eg, lam, dtS, dtL],
    };
  }

  const dm = spec.massDefectU as number;
  const pEl = spec.electricalPowerMW as number;
  const effPct = spec.thermalEfficiencyPct as number;

  const qMeV = dm * IB_ATOMIC_MASS_U_MEV;
  const qJ = qMeV * 1e6 * IB_ELEMENTARY_E;
  const pThermMW = pEl / (effPct / 100);
  const fissionsPerSec = (pThermMW * 1e6) / qJ;

  return {
    solverId: "sixthphysics/ib-partial-complete/e3-e4-nuclear-decay-fission-plant/1.0.0",
    quantities: {
      ...sharedAnchors,
      massDefectU: dm,
      electricalPowerMW: pEl,
      thermalEfficiencyPct: effPct,
      energyPerFissionMeV: qMeV,
      energyPerFissionJ: qJ,
      energyPerFissionPJ: qJ * 1e12,
      thermalPowerMW: pThermMW,
      fissionsPerSec,
      electricalOnlyRateTrapSInv: (pEl * 1e6) / qJ,
      multEffRateTrapSInv: (pEl * (effPct / 100) * 1e6) / qJ,
    },
    publicNumbers: [dm, pEl, effPct],
  };
}

function renderE3E4NuclearSvg(
  spec: Record<string, unknown>,
  options?: DomainRenderOptions,
): DomainRenderOutput {
  const hidden = makeHiddenSet(options);
  const mode = spec.mode as "beta-plus-isotopes-sl" | "alpha-levels-lambda-hl" | "fission-plant-sl";
  const publicNumbers: number[] = [];
  const publicLabels: string[] = [];
  const defs = [
    arrowMarkerDef("ib-e3-blue", PALETTE.blue),
    arrowMarkerDef("ib-e3-red", PALETTE.red),
    arrowMarkerDef("ib-e3-teal", PALETTE.teal),
    arrowMarkerDef("ib-e3-ink", PALETTE.ink),
    arrowMarkerDef("ib-e3-amber", PALETTE.amber),
  ].join("");
  const lines: string[] = [];

  if (mode === "beta-plus-isotopes-sl") {
    const A = spec.parentA as number;
    const Z = spec.parentZ as number;
    const dType = spec.decayType as "beta-plus" | "beta-minus";
    const tHalf = spec.halfLifeHours as number;
    const a0 = spec.initialActivityMBq as number;
    const bg = spec.backgroundMBq as number;

    lines.push(
      svgText(
        24,
        24,
        dType === "beta-plus"
          ? "Radioactive β⁺ Decay Equation, Neutrino Emission, and Isotope Selection"
          : "Radioactive β⁻ Decay Equation, Antineutrino Emission, and Activity",
        { size: 13, weight: 700 },
      ),
    );

    // Top panel: Nuclear reaction boxes
    lines.push(`<rect x="24" y="42" width="592" height="120" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(`<rect x="52" y="72" width="120" height="62" rx="8" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
    lines.push(svgText(112, 98, `Parent (A=${A}, Z=${Z})`, { size: 11, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
    lines.push(svgText(112, 118, "Unstable nuclide X", { size: 10, fill: PALETTE.muted, anchor: "middle" }));
    publicNumbers.push(A, Z);

    lines.push(`<line x1="178" y1="103" x2="232" y2="103" stroke="${PALETTE.ink}" stroke-width="2.4" marker-end="url(#ib-e3-ink)"/>`);
    lines.push(`<rect x="240" y="72" width="136" height="62" rx="8" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2"/>`);
    const showDZ = !hidden.has("daughterZ");
    const dZ = dType === "beta-plus" ? Z - 1 : Z + 1;
    lines.push(svgText(308, 98, showDZ ? `Daughter (A=${A}, Z=${dZ})` : `Daughter (A=${A}, Z=?)`, { size: 11, fill: PALETTE.teal, weight: 700, anchor: "middle" }));
    lines.push(svgText(308, 118, "Nuclide Y", { size: 10, fill: PALETTE.muted, anchor: "middle" }));
    if (showDZ) publicNumbers.push(dZ);

    lines.push(svgText(392, 108, "+", { size: 16, weight: 700, anchor: "middle" }));
    lines.push(`<rect x="408" y="72" width="184" height="62" rx="8" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="2"/>`);
    lines.push(
      svgText(
        500,
        98,
        dType === "beta-plus" ? "Positron β⁺  +  ν" : "Electron β⁻  +  ν̄",
        { size: 12, fill: PALETTE.amber, weight: 700, anchor: "middle" },
      ),
    );
    lines.push(
      svgText(500, 118, "Nucleon & charge conserved", { size: 10, fill: PALETTE.muted, anchor: "middle" }),
    );

    // Bottom panel: Penetration comparison + Tracer data
    lines.push(`<rect x="24" y="178" width="350" height="158" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(40, 200, "Penetration & Application Criteria", { size: 11.5, weight: 700 }));
    // Barriers: Paper, Aluminium, Thick Concrete/Soil
    lines.push(`<rect x="130" y="216" width="8" height="96" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.4"/>`);
    lines.push(`<rect x="210" y="216" width="14" height="96" fill="${PALETTE.slateFill}" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
    lines.push(`<rect x="292" y="216" width="24" height="96" fill="#94a3b8" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
    lines.push(`<line x1="48" y1="234" x2="126" y2="234" stroke="${PALETTE.red}" stroke-width="2.4" marker-end="url(#ib-e3-red)"/>`);
    lines.push(`<line x1="48" y1="264" x2="206" y2="264" stroke="${PALETTE.blue}" stroke-width="2.4" marker-end="url(#ib-e3-blue)"/>`);
    lines.push(`<line x1="48" y1="294" x2="352" y2="294" stroke="${PALETTE.teal}" stroke-width="2.4" marker-end="url(#ib-e3-teal)"/>`);
    lines.push(svgText(42, 238, "α", { size: 11.5, fill: PALETTE.red, weight: 700, anchor: "end" }));
    lines.push(svgText(42, 268, "β", { size: 11.5, fill: PALETTE.blue, weight: 700, anchor: "end" }));
    lines.push(svgText(42, 298, "γ", { size: 11.5, fill: PALETTE.teal, weight: 700, anchor: "end" }));
    lines.push(svgText(134, 326, "Paper", { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));
    lines.push(svgText(217, 326, "Al (mm)", { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));
    lines.push(svgText(304, 326, "Soil / Pb", { size: 9.5, fill: PALETTE.muted, anchor: "middle" }));

    lines.push(`<rect x="390" y="178" width="226" height="158" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(406, 202, "Sample Activity Data", { size: 11.5, weight: 700 }));
    if (!hidden.has("halfLifeHours")) publicNumbers.push(tHalf);
    if (!hidden.has("initialActivityMBq")) publicNumbers.push(a0);
    if (!hidden.has("backgroundMBq")) publicNumbers.push(bg);
    lines.push(svgText(406, 232, `Half-life = ${fmtSvgNum(tHalf)} h`, { size: 11, fill: PALETTE.blue, weight: 600 }));
    lines.push(svgText(406, 258, `Initial source = ${fmtSvgNum(a0)} MBq`, { size: 11, weight: 600 }));
    lines.push(svgText(406, 284, `Background = ${fmtSvgNum(bg)} MBq`, { size: 11, fill: PALETTE.amber, weight: 600 }));
    lines.push(svgText(406, 314, "Spontaneous & random process", { size: 10, fill: PALETTE.muted }));

    return {
      visualFamily: "quantum-nuclear",
      svgMarkup: svgWrap("Nuclear beta decay transition equation and radiation penetration selection chart", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  if (mode === "alpha-levels-lambda-hl") {
    const ea1 = spec.alphaEnergyMainMeV as number;
    const eg = spec.gammaEnergyMeV as number;
    const lam = spec.decayConstantSInv as number;

    lines.push(svgText(24, 24, "HL Discrete Alpha Nuclear Energy Levels and Small-λt Probability Limit", { size: 13, weight: 700 }));

    // Left: Nuclear energy-level transitions (Parent -> Daughter excited + α2 -> Daughter ground + γ; direct α1)
    lines.push(`<rect x="24" y="42" width="290" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(169, 64, "Discrete α and γ Nuclear Levels", { size: 11.5, weight: 700, anchor: "middle" }));

    // Parent level top-left
    lines.push(`<line x1="46" y1="98" x2="144" y2="98" stroke="${PALETTE.blue}" stroke-width="3"/>`);
    lines.push(svgText(95, 90, "Parent nucleus", { size: 10.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));
    // Daughter excited & ground levels right
    lines.push(`<line x1="184" y1="212" x2="294" y2="212" stroke="${PALETTE.amber}" stroke-width="2.6"/>`);
    lines.push(svgText(239, 204, "Excited level", { size: 10, fill: PALETTE.amber, weight: 700, anchor: "middle" }));
    lines.push(`<line x1="184" y1="276" x2="294" y2="276" stroke="${PALETTE.teal}" stroke-width="3"/>`);
    lines.push(svgText(239, 294, "Ground state", { size: 10.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

    // Transitions α1 (to ground), α2 (to excited), γ (excited to ground)
    lines.push(`<line x1="108" y1="100" x2="196" y2="270" stroke="${PALETTE.red}" stroke-width="2.2" marker-end="url(#ib-e3-red)"/>`);
    lines.push(`<line x1="132" y1="100" x2="206" y2="206" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#ib-e3-blue)"/>`);
    lines.push(`<line x1="256" y1="216" x2="256" y2="270" stroke="${PALETTE.amber}" stroke-width="2.2" stroke-dasharray="4,2" marker-end="url(#ib-e3-amber)"/>`);

    const showEa1 = !hidden.has("alphaEnergyMainMeV");
    const showEg = !hidden.has("gammaEnergyMeV");
    if (showEa1) publicNumbers.push(ea1);
    if (showEg) publicNumbers.push(eg);
    lines.push(svgText(118, 224, showEa1 ? `α₁ (${fmtSvgNum(ea1)} MeV)` : "α₁", { size: 10.5, fill: PALETTE.red, weight: 700, anchor: "end" }));
    lines.push(svgText(188, 152, "α₂", { size: 11, fill: PALETTE.blue, weight: 700 }));
    lines.push(svgText(264, 248, showEg ? `γ (${fmtSvgNum(eg)} MeV)` : "γ", { size: 10, fill: PALETTE.amber, weight: 700 }));
    lines.push(svgText(169, 320, "Sharp discrete α lines ⇒ discrete levels", { size: 10, fill: PALETTE.muted, anchor: "middle" }));

    // Right: P(decay) = 1 - exp(-λt) vs linear λt tangent
    lines.push(`<rect x="330" y="42" width="286" height="292" rx="10" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
    lines.push(svgText(473, 64, "Decay Probability: Exact vs Small-λt Limit", { size: 11.5, weight: 700, anchor: "middle" }));
    const gx0 = 368;
    const gy0 = 282;
    const gpw = 224;
    const gph = 186;
    lines.push(`<line x1="${gx0}" y1="${gy0}" x2="${gx0 + gpw + 8}" y2="${gy0}" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#ib-e3-ink)"/>`);
    lines.push(`<line x1="${gx0}" y1="${gy0}" x2="${gx0}" y2="${gy0 - gph - 8}" stroke="${PALETTE.ink}" stroke-width="1.6" marker-end="url(#ib-e3-ink)"/>`);
    lines.push(`<line x1="${gx0}" y1="${gy0 - gph * 0.72}" x2="${gx0 + gpw}" y2="${gy0 - gph * 0.72}" stroke="${PALETTE.grid}" stroke-width="1.2" stroke-dasharray="4,3"/>`);
    lines.push(svgText(gx0 - 6, gy0 - gph * 0.72 + 4, "1.0", { size: 9.5, anchor: "end", fill: PALETTE.muted }));

    const exactPts: [number, number][] = [];
    const linPts: [number, number][] = [];
    for (let i = 0; i <= 48; i += 1) {
      const u = (2.0 * i) / 48; // λt from 0 to 2.0
      const px = gx0 + (u / 2.0) * gpw;
      exactPts.push([px, gy0 - (1 - Math.exp(-u)) * (gph * 0.72)]);
      if (u <= 1.38) {
        linPts.push([px, gy0 - u * (gph * 0.72)]);
      }
    }
    lines.push(`<path d="${polylinePath(linPts)}" fill="none" stroke="${PALETTE.red}" stroke-width="2" stroke-dasharray="6,4"/>`);
    lines.push(`<path d="${polylinePath(exactPts)}" fill="none" stroke="${PALETTE.blue}" stroke-width="2.6"/>`);
    lines.push(svgText(gx0 + gpw / 2, 304, "Dimensionless product λt", { size: 10.5, weight: 600, anchor: "middle" }));
    lines.push(svgText(gx0 + 114, 118, "Linear λt", { size: 10.5, fill: PALETTE.red, weight: 700 }));
    lines.push(svgText(gx0 + 124, 182, "Exact 1 − exp(−λt)", { size: 10.5, fill: PALETTE.blue, weight: 700 }));
    if (!hidden.has("decayConstantSInv")) publicNumbers.push(lam);
    lines.push(svgText(473, 324, `Valid only when λt ≪ 1  (λ = ${fmtSvgNum(lam)} s⁻¹)`, { size: 10, fill: PALETTE.muted, anchor: "middle" }));

    return {
      visualFamily: "quantum-nuclear",
      svgMarkup: svgWrap("Discrete alpha-gamma nuclear energy levels and exact versus small-lambda-t decay probability graph", defs, lines.join("\n")),
      rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
      publicNumbers,
      publicLabels,
    };
  }

  // fission-plant-sl: Nuclear power plant schematic explicitly highlighting heat exchangers
  const pEl = spec.electricalPowerMW as number;
  const effPct = spec.thermalEfficiencyPct as number;
  const dm = spec.massDefectU as number;

  lines.push(svgText(24, 24, "Nuclear Fission Power Plant Schematic: Core, Shielding, and Heat Exchanger", { size: 13, weight: 700 }));

  // Biological shielding enclosure around reactor core
  lines.push(`<rect x="28" y="48" width="218" height="248" rx="12" fill="#e2e8f0" stroke="${PALETTE.ink}" stroke-width="2.6"/>`);
  lines.push(svgText(137, 68, "Biological Shielding (Concrete)", { size: 10.5, weight: 700, anchor: "middle" }));

  // Reactor vessel inside shielding
  lines.push(`<rect x="52" y="84" width="170" height="190" rx="10" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="2"/>`);
  lines.push(svgText(137, 102, "Moderator (water / graphite)", { size: 10, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

  // Fuel rods (amber) & adjustable Control rods (dark slate)
  for (const fx of [82, 122, 162]) {
    lines.push(`<rect x="${fx}" y="138" width="16" height="114" rx="2" fill="${PALETTE.amberSoft}" stroke="${PALETTE.amber}" stroke-width="1.6"/>`);
  }
  for (const cx of [104, 144]) {
    lines.push(`<rect x="${cx}" y="114" width="12" height="96" rx="2" fill="#334155" stroke="${PALETTE.ink}" stroke-width="1.4"/>`);
  }
  lines.push(svgText(137, 266, "Fuel rods & control rods", { size: 10, fill: PALETTE.ink, weight: 700, anchor: "middle" }));

  // Prominently highlighted HEAT EXCHANGER
  lines.push(`<rect x="284" y="82" width="126" height="194" rx="10" fill="${PALETTE.tealSoft}" stroke="${PALETTE.teal}" stroke-width="2.8"/>`);
  lines.push(svgText(347, 104, "HEAT EXCHANGER", { size: 11, fill: PALETTE.teal, weight: 700, anchor: "middle" }));
  // Primary radioactive hot coolant coil loop (red) entering and leaving heat exchanger
  lines.push(`<path d="M 222,126 L 316,126 C 334,126 334,152 316,152 L 304,152 C 290,152 290,178 304,178 L 316,178 C 334,178 334,204 316,204 L 304,204 C 290,204 290,234 304,234 L 222,234" fill="none" stroke="${PALETTE.red}" stroke-width="3" marker-end="url(#ib-e3-red)"/>`);
  lines.push(svgText(347, 254, "Isolates primary loop", { size: 9.5, fill: PALETTE.teal, weight: 700, anchor: "middle" }));

  // Secondary non-radioactive steam loop -> Turbine -> Generator & Condenser
  lines.push(`<polyline points="410,124 468,124" fill="none" stroke="${PALETTE.amber}" stroke-width="2.6" marker-end="url(#ib-e3-amber)"/>`);
  lines.push(svgText(440, 114, "Steam", { size: 10, fill: PALETTE.amber, weight: 700, anchor: "middle" }));
  lines.push(`<polygon points="474,100 546,88 546,160 474,148" fill="${PALETTE.violetSoft}" stroke="${PALETTE.violet}" stroke-width="2"/>`);
  lines.push(svgText(510, 128, "Turbine", { size: 11, fill: PALETTE.violet, weight: 700, anchor: "middle" }));

  lines.push(`<line x1="546" y1="124" x2="564" y2="124" stroke="${PALETTE.ink}" stroke-width="2.4"/>`);
  lines.push(`<rect x="564" y="100" width="54" height="48" rx="6" fill="${PALETTE.greenSoft}" stroke="${PALETTE.green}" stroke-width="2"/>`);
  lines.push(svgText(591, 128, "Gen", { size: 11, fill: PALETTE.green, weight: 700, anchor: "middle" }));

  // Condenser return loop
  lines.push(`<polyline points="510,154 510,236 410,236" fill="none" stroke="${PALETTE.blue}" stroke-width="2.2" marker-end="url(#ib-e3-blue)"/>`);
  lines.push(`<rect x="466" y="218" width="88" height="34" rx="6" fill="${PALETTE.blueSoft}" stroke="${PALETTE.blue}" stroke-width="1.6"/>`);
  lines.push(svgText(510, 239, "Condenser", { size: 10.5, fill: PALETTE.blue, weight: 700, anchor: "middle" }));

  // Bottom status bar with data
  lines.push(`<rect x="28" y="308" width="590" height="38" rx="8" fill="${PALETTE.panelBg}" stroke="${PALETTE.grid}" stroke-width="1.2"/>`);
  if (!hidden.has("electricalPowerMW")) publicNumbers.push(pEl);
  if (!hidden.has("thermalEfficiencyPct")) publicNumbers.push(effPct);
  if (!hidden.has("massDefectU")) publicNumbers.push(dm);
  const foot = `Electrical output = ${!hidden.has("electricalPowerMW") ? fmtSvgNum(pEl) : "?"} MW  |  Efficiency = ${!hidden.has("thermalEfficiencyPct") ? fmtSvgNum(effPct) : "?"}%  |  Mass defect Δm = ${!hidden.has("massDefectU") ? fmtSvgNum(dm) : "?"} u`;
  publicLabels.push(foot);
  lines.push(svgText(323, 331, foot, { size: 10.5, fill: PALETTE.ink, weight: 600, anchor: "middle" }));

  return {
    visualFamily: "quantum-nuclear",
    svgMarkup: svgWrap("Nuclear fission power plant schematic highlighting reactor core moderator control rods shielding and heat exchanger", defs, lines.join("\n")),
    rendererVersion: IB_PARTIAL_COMPLETE_RENDERER_VERSION,
    publicNumbers,
    publicLabels,
  };
}

const e3e4NuclearPlugin: DomainKindPlugin = {
  domain: "quantum-nuclear",
  kind: "ib-e3-e4-nuclear-decay-fission-plant",
  summary:
    "IB Physics 2025 E.3 (SL: isotopes, spontaneous/random decay, β⁺ & neutrino/antineutrino equations, medical/pipe-leak isotope choice; HL: discrete α nuclear levels & small-λt probability limit) + E.4 (SL: spontaneous vs neutron-induced fission & power plant heat exchanger schematic; zero weak force/quarks).",
  requiredFields: e3e4NuclearFields,
  optionalFields: e3e4NuclearOptionalFields,
  physicalConstraints: [
    "Strictly IB E.3/E.4 scope: zero weak nuclear force, zero quarks/leptons",
    "1 u = 931.5 MeV c^-2; HL-only discrete α levels & small-λt limit tagged strictly HL",
  ],
  probeSpecs: [
    {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "beta-plus-isotopes-sl",
      parentA: 18,
      parentZ: 9,
      decayType: "beta-plus",
      halfLifeHours: 2.0,
      elapsedHalfLives: 3,
      initialActivityMBq: 320,
      backgroundMBq: 12,
    },
    {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "alpha-levels-lambda-hl",
      alphaEnergyMainMeV: 5.49,
      gammaEnergyMeV: 0.24,
      decayConstantSInv: 0.002,
      shortIntervalS: 5,
      longIntervalS: 500,
    },
    {
      kind: "ib-e3-e4-nuclear-decay-fission-plant",
      mode: "fission-plant-sl",
      massDefectU: 0.215,
      electricalPowerMW: 900,
      thermalEfficiencyPct: 36,
    },
  ],
  validate: validateE3E4Nuclear,
  solve: solveE3E4Nuclear,
  renderSvg: renderE3E4NuclearSvg,
};

/* ========================================================================== */
/*  Exports                                                                   */
/* ========================================================================== */

export const IB_PARTIAL_COMPLETE_PLUGINS: readonly DomainKindPlugin[] = [
  a1ProjectilePlugin,
  a2FbdPlugin,
  a3SankeyPlugin,
  b5SolarPlugin,
  c1ShmPlugin,
  c2WavePlugin,
  c3WavePhenPlugin,
  c4BoundaryPlugin,
  d1KeplerPlugin,
  d4InductionPlugin,
  e3e4NuclearPlugin,
];

export const IB_PARTIAL_COMPLETE_PLUGINS_BY_KIND: Readonly<
  Record<IbPartialCompleteScenarioKind, DomainKindPlugin>
> = Object.fromEntries(
  IB_PARTIAL_COMPLETE_PLUGINS.map((plugin) => [plugin.kind, plugin]),
) as Record<IbPartialCompleteScenarioKind, DomainKindPlugin>;
