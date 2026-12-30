import {
  FALSE_ORIGIN_AXIS_META,
  NCUK_QUAL_EXAM_PLUGINS,
} from "../ncuk-conceptual";

const falseOriginPlugin = NCUK_QUAL_EXAM_PLUGINS.find(
  (p) => p.kind === "false-origin-gradient-experiment",
)!;

const VALID_WIRE_SPEC: Record<string, unknown> = {
  kind: "false-origin-gradient-experiment",
  experimentType: "wire-extension-power-uncertainty",
  xMin: 10,
  xMax: 60,
  yMin: 1.5,
  yMax: 4.5,
  trueGradient: 0.044,
  trueIntercept: 1.46,
  errY: 0.12,
  xRead1: 15,
  xRead2: 55,
  diameterMm: 0.56,
  diameterUncMm: 0.015,
  sumReadingUncMm: 0.5,
};

describe("false-origin-gradient-experiment validation and solver hardening", () => {
  test("accepts valid specs and exposes canonical axis units and strict worst-fit ordering", () => {
    const check = falseOriginPlugin.validate(VALID_WIRE_SPEC);
    expect(check).toEqual({ valid: true, issues: [] });

    const out = falseOriginPlugin.solve(VALID_WIRE_SPEC);
    const q = out.quantities;
    expect(q.xUnit).toBe(FALSE_ORIGIN_AXIS_META["wire-extension-power-uncertainty"].xUnit);
    expect(q.yUnit).toBe(FALSE_ORIGIN_AXIS_META["wire-extension-power-uncertainty"].yUnit);
    expect(q.gradientUnit).toBe("mm N⁻¹");
    expect(q.worstGradientType).toBe("shallowest");
    expect(Number(q.worstGradientShallow)).toBeGreaterThan(0);
    expect(Number(q.worstGradientShallow)).toBeLessThan(Number(q.bestGradient));
    expect(Number(q.bestGradient)).toBeLessThan(Number(q.worstGradientSteep));
  });

  test("rejects malformed or contradictory axis/gradient units such as Audit #12 'm mm m⁻¹'", () => {
    const badGradUnit = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      gradientUnit: "m mm m⁻¹",
    });
    expect(badGradUnit.valid).toBe(false);
    expect(badGradUnit.issues.join(" ")).toMatch(/malformed/i);

    const mismatchedXUnit = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      xUnit: "m",
    });
    expect(mismatchedXUnit.valid).toBe(false);
    expect(mismatchedXUnit.issues.join(" ")).toMatch(/contradicts/i);

    // Equivalent notation (mm/N, mm N^-1) passes cleanly
    expect(
      falseOriginPlugin.validate({
        ...VALID_WIRE_SPEC,
        xUnit: "N",
        yUnit: "mm",
        gradientUnit: "mm/N",
      }),
    ).toEqual({ valid: true, issues: [] });
  });

  test("rejects inverted steep/shallow worst-fit gradient overrides (Audit #10 & #12)", () => {
    const invertedShallow = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      worstGradientShallow: 0.06, // >= trueGradient 0.044
    });
    expect(invertedShallow.valid).toBe(false);
    expect(invertedShallow.issues.join(" ")).toMatch(/worstGradientShallow/i);

    const invertedSteep = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      worstGradientSteep: 0.03, // <= trueGradient 0.044
    });
    expect(invertedSteep.valid).toBe(false);
    expect(invertedSteep.issues.join(" ")).toMatch(/worstGradientSteep/i);
  });

  test("rejects error bars large enough to invert monotonicity or yield non-positive worstGradientShallow", () => {
    const swampedGradient = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      trueGradient: 0.005,
      trueIntercept: 2.5,
      errY: 0.2,
    });
    expect(swampedGradient.valid).toBe(false);
    expect(swampedGradient.issues.join(" ")).toMatch(
      /worstGradientShallow|monotonic/i,
    );
  });

  test("rejects negative xMin and best-fit endpoints or error bars exiting [yMin, yMax]", () => {
    const negXMin = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      xMin: -5,
    });
    expect(negXMin.valid).toBe(false);
    expect(negXMin.issues.join(" ")).toMatch(/xMin/i);

    const outOfBoundsRead = falseOriginPlugin.validate({
      ...VALID_WIRE_SPEC,
      yMax: 3.7, // pts[5] = 0.044*55+1.46-0.18*0.12 = 3.858 > 3.7
    });
    expect(outOfBoundsRead.valid).toBe(false);
    expect(outOfBoundsRead.issues.join(" ")).toMatch(/yMin|yMax/i);
  });
});
