/**
 * Non-destructive student-facing text sanitizer for public bank items and
 * train-split polish pipelines.
 *
 * Fixes verified rendering and syllabus-convention defects without mutating
 * valid LaTeX mathematics or physics variables:
 *   1. Escapes unescaped `%` inside `$...$` / `$$...$$` / `\(...\)` / `\[...\]`
 *      math spans (preventing silent KaTeX comment truncation; idempotent).
 *   2. Converts raw JS scientific notation (`1.23e+3`, `4.5e-6`, `6.00e+02`)
 *      to clean LaTeX (`1.23 \times 10^{3}`) inside math spans and Unicode
 *      (`1.23 × 10³`) outside math spans.
 *   3. Repairs zero-clamped micro-constants (`q = +0 C`, `charge +0 C`,
 *      `carrying +0 C`, `mass 0 kg`, `m = 0 kg`) using `scenarioSpec` or
 *      `verifiedQuantities` when available.
 *   4. Fixes `a <vowel>` indefinite-article typos outside math spans without
 *      touching physics variable `a`, unit `A` (amperes), or point labels `A`.
 *   5. Normalises multi-syllabus `"in an NCUK laboratory investigation"` prose
 *      to `"in a physics laboratory investigation"` and scrubs AQA 3.3.1.3
 *      forbidden standing-wave terms (`"fundamental"` / `"overtone"`) on
 *      A-Level non-NCUK items without touching `"fundamental forces/particles"`.
 */

export interface PublicItemSanitizerOptions {
  isAlevel?: boolean;
  isNcuk?: boolean;
  scenarioSpec?: Record<string, unknown>;
  verifiedQuantities?: Record<string, unknown>;
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  "-": "⁻",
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

function toSuperscriptExponent(exp: number): string {
  return String(exp)
    .split("")
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join("");
}

/**
 * Formats a finite non-zero number to 3 significant figures in clean Unicode
 * scientific notation (e.g. `8e-16` -> `8.00 × 10⁻¹⁶`).
 */
export function formatMicroScientificUnicode(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return "0";
  }
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const [mantissa, rawExp] = abs.toExponential(2).split("e");
  const exp = Number.parseInt(rawExp ?? "0", 10);
  if (exp === 0) {
    return `${sign}${mantissa}`;
  }
  return `${sign}${mantissa} × 10${toSuperscriptExponent(exp)}`;
}

interface TextSegment {
  kind: "plain" | "math";
  open: string;
  body: string;
  close: string;
}

function looksLikeCurrencySpan(inner: string): boolean {
  if (/\\[A-Za-z]/.test(inner)) return false;
  if (/[=+*/^_<>≤≥≈∝±×÷−%]/.test(inner)) return false;
  return /^\d[\d,.]*\s+[A-Za-z]{2,}/.test(inner);
}

/**
 * Splits `input` into plain-text and explicit math (`$...$`, `$$...$$`,
 * `\(...\)`, `\[...\]`) segments while preserving exact delimiters.
 */
function splitMathSegments(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;
  let plainBuffer = "";

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      segments.push({ kind: "plain", open: "", body: plainBuffer, close: "" });
      plainBuffer = "";
    }
  };

  while (cursor < input.length) {
    // Escaped \$ in prose
    if (input[cursor] === "\\" && input[cursor + 1] === "$") {
      plainBuffer += "\\$";
      cursor += 2;
      continue;
    }

    // Display math: $$...$$
    if (input[cursor] === "$" && input[cursor + 1] === "$") {
      const closeIdx = input.indexOf("$$", cursor + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain();
          segments.push({ kind: "math", open: "$$", body: inner, close: "$$" });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // Display math: \[...\]
    if (input[cursor] === "\\" && input[cursor + 1] === "[") {
      const closeIdx = input.indexOf("\\]", cursor + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain();
          segments.push({
            kind: "math",
            open: "\\[",
            body: inner,
            close: "\\]",
          });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math: \(...\)
    if (input[cursor] === "\\" && input[cursor + 1] === "(") {
      const closeIdx = input.indexOf("\\)", cursor + 2);
      if (closeIdx !== -1) {
        const inner = input.slice(cursor + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain();
          segments.push({
            kind: "math",
            open: "\\(",
            body: inner,
            close: "\\)",
          });
          cursor = closeIdx + 2;
          continue;
        }
      }
    }

    // Inline math: $...$ (single line, closing $ not immediately followed by a digit)
    if (input[cursor] === "$" && input[cursor + 1] !== "$") {
      let searchIdx = cursor + 1;
      let matchedClose = -1;
      while (searchIdx < input.length) {
        const ch = input[searchIdx];
        if (ch === "\n") break;
        if (ch === "\\") {
          searchIdx += 2;
          continue;
        }
        if (ch === "$" && input[searchIdx + 1] !== "$") {
          const nextChar = input[searchIdx + 1] ?? "";
          if (!/\d/.test(nextChar)) {
            matchedClose = searchIdx;
          }
          break;
        }
        searchIdx += 1;
      }

      if (matchedClose !== -1) {
        const inner = input.slice(cursor + 1, matchedClose);
        if (inner.trim().length > 0 && !looksLikeCurrencySpan(inner)) {
          flushPlain();
          segments.push({ kind: "math", open: "$", body: inner, close: "$" });
          cursor = matchedClose + 1;
          continue;
        }
      }
    }

    plainBuffer += input[cursor];
    cursor += 1;
  }

  flushPlain();
  return segments;
}

/**
 * Escapes every `%` preceded by an even number of backslashes inside a LaTeX
 * math span so KaTeX renders `%` instead of treating it as a TeX comment.
 * Already-escaped `\%` is left untouched (strictly idempotent).
 */
export function escapeUnescapedPercentInLatex(latex: string): string {
  let out = "";
  let backslashes = 0;
  for (let i = 0; i < latex.length; i += 1) {
    const ch = latex[i];
    if (ch === "\\") {
      backslashes += 1;
      out += ch;
      continue;
    }
    if (ch === "%" && backslashes % 2 === 0) {
      out += "\\%";
    } else {
      out += ch;
    }
    backslashes = 0;
  }
  return out;
}

const RAW_JS_SCI_IN_LATEX_RE =
  /(?<![A-Za-z0-9_\\])(\d+(?:\.\d+)?)[eE]([+-]\d+)\b(\s*(?:\^\s*\{?\s*\\circ\s*\}?|°))?/g;
const RAW_JS_SCI_OUTSIDE_LATEX_RE =
  /(?<![A-Za-z0-9_\\])(\d+(?:\.\d+)?)[eE]([+-]\d+)\b(\s*°)?/g;

function formatSciInsideLatex(latex: string): string {
  return latex.replace(
    RAW_JS_SCI_IN_LATEX_RE,
    (
      _match,
      mantissa: string,
      rawExp: string,
      degSuffix: string | undefined,
    ) => {
      const exp = Number.parseInt(rawExp, 10);
      if (!Number.isFinite(exp)) return _match;
      const suffix = degSuffix ?? "";
      if (exp === 0) return `${mantissa}${suffix}`;
      const core = `${mantissa} \\times 10^{${exp}}`;
      return suffix ? `(${core})${suffix}` : core;
    },
  );
}

function formatSciOutsideLatex(plain: string): string {
  return plain.replace(
    RAW_JS_SCI_OUTSIDE_LATEX_RE,
    (
      _match,
      mantissa: string,
      rawExp: string,
      degSuffix: string | undefined,
    ) => {
      const exp = Number.parseInt(rawExp, 10);
      if (!Number.isFinite(exp)) return _match;
      const suffix = degSuffix ?? "";
      if (exp === 0) return `${mantissa}${suffix}`;
      const core = `${mantissa} × 10${toSuperscriptExponent(exp)}`;
      // Wrap scientific-notation angles in parentheses so KaTeX never sees
      // `10^{3}^{\circ}` (double superscript `.katex-error`).
      return suffix ? `(${core})${suffix}` : core;
    },
  );
}

function getFiniteNonZero(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value !== 0
    ? value
    : undefined;
}

function getFinitePositive(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function resolveChargeAndMass(
  text: string,
  opts?: PublicItemSanitizerOptions,
): { chargeC?: number; massKg?: number } {
  const spec = opts?.scenarioSpec;
  const vq = opts?.verifiedQuantities;

  let chargeC =
    getFiniteNonZero(spec?.chargeC) ??
    getFiniteNonZero(spec?.particleChargeC) ??
    getFiniteNonZero(spec?.qC) ??
    getFiniteNonZero(vq?.chargeC) ??
    getFinitePositive(vq?.chargeMagnitudeC);

  let massKg =
    getFinitePositive(spec?.massKg) ??
    getFinitePositive(spec?.particleMassKg) ??
    getFinitePositive(vq?.massKg);

  if (chargeC === undefined || massKg === undefined) {
    const lower = text.toLowerCase();
    if (lower.includes("deuteron")) {
      chargeC ??= 1.6e-19;
      massKg ??= 3.34e-27;
    } else if (lower.includes("alpha")) {
      chargeC ??= 3.2e-19;
      massKg ??= 6.64e-27;
    } else if (lower.includes("electron")) {
      chargeC ??= -1.6e-19;
      massKg ??= 9.11e-31;
    } else if (lower.includes("lithium")) {
      chargeC ??= 1.6e-19;
      massKg ??= 1.16e-26;
    } else if (lower.includes("sodium")) {
      chargeC ??= 1.6e-19;
      massKg ??= 3.82e-26;
    } else if (lower.includes("proton")) {
      chargeC ??= 1.6e-19;
      massKg ??= 1.67e-27;
    }
  }

  return { chargeC, massKg };
}

function repairZeroClampedMicroConstants(
  text: string,
  opts?: PublicItemSanitizerOptions,
): string {
  if (
    !/\bq\s*=\s*\+0\s*C\b|\b(?:charge|carrying)\s*\+0\s*C\b|\bmass\s+0\s*kg\b|\bm\s*=\s*0\s*kg\b/i.test(
      text,
    )
  ) {
    return text;
  }

  const { chargeC, massKg } = resolveChargeAndMass(text, opts);
  let out = text;

  if (chargeC !== undefined) {
    const signedCharge =
      chargeC < 0
        ? formatMicroScientificUnicode(chargeC)
        : `+${formatMicroScientificUnicode(chargeC)}`;
    out = out.replace(/\b(q\s*=\s*)\+0\s*C\b/gi, `$1${signedCharge} C`);
    out = out.replace(
      /\b(charge|carrying)\s*\+0\s*C\b/gi,
      `$1 ${signedCharge} C`,
    );
  }

  if (massKg !== undefined) {
    const massText = formatMicroScientificUnicode(massKg);
    out = out.replace(/\bmass\s+0\s*kg\b/gi, `mass ${massText} kg`);
    out = out.replace(/\b(m\s*=\s*)0\s*kg\b/gi, `$1${massText} kg`);
  }

  return out;
}

const VOWEL_SOUND_NOUNS_AND_ADJS = new Set([
  "accelerator",
  "accelerating",
  "acoustic",
  "actinium",
  "active",
  "actual",
  "adiabatic",
  "aged",
  "air",
  "aircraft",
  "airless",
  "alloy",
  "alpha",
  "alternating",
  "aluminium",
  "aluminum",
  "americium",
  "ammeter",
  "amorphous",
  "amplifier",
  "amplifying",
  "amplitude",
  "analog",
  "analogue",
  "angular",
  "annealed",
  "annular",
  "anode",
  "antiparticle",
  "antiproton",
  "aperture",
  "aqueous",
  "arc",
  "archaeometric",
  "argon",
  "armature",
  "asteroidal",
  "astronomical",
  "asymmetric",
  "atmospheric",
  "atomic",
  "attenuated",
  "audible",
  "audio",
  "auroral",
  "autonomous",
  "automotive",
  "auxiliary",
  "average",
  "avionics",
  "axial",
  "earth",
  "eclipsing",
  "eddy",
  "effective",
  "elastic",
  "electric",
  "electrical",
  "electrode",
  "electromagnet",
  "electromagnetic",
  "electron",
  "electronic",
  "electrostatic",
  "elliptical",
  "emergency",
  "emission",
  "emitted",
  "enamelled",
  "enclosed",
  "endothermic",
  "energy",
  "engine",
  "enhanced",
  "environmental",
  "equal",
  "equatorial",
  "equilibrium",
  "equipotential",
  "equivalent",
  "error",
  "evacuated",
  "evolved",
  "excess",
  "excited",
  "expanding",
  "experimental",
  "exponential",
  "extended",
  "external",
  "ideal",
  "identical",
  "incident",
  "inclined",
  "inductive",
  "inductor",
  "industrial",
  "inertial",
  "infinite",
  "infrared",
  "initial",
  "input",
  "instantaneous",
  "insulated",
  "insulating",
  "integral",
  "integrated",
  "intense",
  "inter",
  "interference",
  "internal",
  "interstellar",
  "inverting",
  "iodine",
  "ion",
  "ionic",
  "iron",
  "irradiated",
  "isobaric",
  "isochoric",
  "isolated",
  "isomeric",
  "isothermal",
  "isotopic",
  "oceanographic",
  "ohmic",
  "oil",
  "onboard",
  "opaque",
  "open",
  "operating",
  "operational",
  "opposing",
  "opposite",
  "optic",
  "optical",
  "orbital",
  "order",
  "ordinary",
  "organic",
  "orthogonal",
  "oscillating",
  "oscillation",
  "oscillator",
  "oscilloscope",
  "outer",
  "outgoing",
  "output",
  "outward",
  "overhead",
  "overdamped",
  "oxide",
  "oxygen",
  "ultrasonic",
  "ultrasound",
  "ultraviolet",
  "unbalanced",
  "unbiased",
  "uncertain",
  "uncharged",
  "undamped",
  "underdamped",
  "unfiltered",
  "ungrounded",
  "uninsulated",
  "unknown",
  "unloaded",
  "unmagnetised",
  "unmagnetized",
  "unmodulated",
  "unpolarised",
  "unpolarized",
  "unsaturated",
  "unstable",
  "upper",
  "upward",
]);

const INDEFINITE_ARTICLE_RE =
  /(^|[\s,;:–—(])([aA])\s+([A-Za-z][A-Za-z0-9-]*)\b/g;

function fixIndefiniteArticlesInPlainText(plain: string): string {
  return plain.replace(
    INDEFINITE_ARTICLE_RE,
    (
      match,
      prefix: string,
      article: string,
      word: string,
      offset: number,
      full: string,
    ) => {
      const head = word.split("-")[0]?.toLowerCase() ?? "";
      if (!VOWEL_SOUND_NOUNS_AND_ADJS.has(head)) {
        return match;
      }

      const beforeStart = Math.max(0, offset - 20);
      const before = full.slice(beforeStart, offset + prefix.length);

      if (article === "A") {
        // Capital "A" is only an indefinite article at sentence/clause start
        // (never mid-sentence labels like "analyzer A inclined", "D → A isochoric", "4.0 A interval").
        const trimmedBefore = before.trimEnd();
        const atSentenceBoundary =
          trimmedBefore.length === 0 ||
          /[.!?\n:(;–—]$/.test(trimmedBefore);
        if (!atSentenceBoundary) {
          return match;
        }
      } else {
        // Guard against physics variable `a` (acceleration, constant, spacing, etc.)
        if (
          /\b(?:acceleration|constant|spacing|slope|distance|variable|coefficient|parameter|vector|value|term|factor|side|edge|axis|point)\s+$/i.test(
            before,
          ) ||
          /[\d=+\-×/]\s+$/.test(before)
        ) {
          return match;
        }
      }

      return `${prefix}${article}n ${word}`;
    },
  );
}

function matchCase(source: string, replacement: string): string {
  if (!source) return replacement;
  const first = source[0];
  if (first >= "A" && first <= "Z") {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Scrubs AQA 3.3.1.3 forbidden standing-wave wording (`"fundamental"` for first
 * harmonic and `"overtone"` for higher harmonic) while strictly preserving
 * non-wave physics phrases such as `"fundamental forces"`, `"fundamental
 * particles"`, `"fundamental interaction"`, and `"fundamental constants"`.
 */
function scrubAqaStandingWaveTermsInPlainText(plain: string): string {
  let out = plain;
  out = out.replace(
    /\b(first[- ]harmonic)\s*\(\s*fundamental\s*,\s*n\s*=\s*1\s*\)/gi,
    (_m, fh: string) => `${fh} (n = 1)`,
  );
  out = out.replace(
    /\b(first[- ]harmonic)\s*\(\s*fundamental\s*\)/gi,
    "$1",
  );
  out = out.replace(
    /\bfundamental\s*\(\s*first[- ]harmonic\s*,\s*n\s*=\s*1\s*\)/gi,
    (m) => matchCase(m, "first-harmonic (n = 1)"),
  );
  out = out.replace(
    /\bfundamental\s*\(\s*first[- ]harmonic\s*\)/gi,
    (m) => matchCase(m, "first-harmonic"),
  );
  out = out.replace(
    /\bfirst[- ]harmonic\s+fundamental\s+frequency\b/gi,
    (m) => matchCase(m, "first-harmonic frequency"),
  );
  out = out.replace(
    /\bfirst\s+overtone\s+above\s+the\s+fundamental\b/gi,
    (m) => matchCase(m, "next higher harmonic above the first harmonic"),
  );
  out = out.replace(
    /\blowest[- ]frequency\s+overtone\s+above\s+its\s+fundamental\s+mode\b/gi,
    (m) => matchCase(m, "next higher harmonic above its first-harmonic mode"),
  );
  out = out.replace(
    /\babove\s+the\s+fundamental\b/gi,
    (m) => matchCase(m, "above the first harmonic"),
  );
  out = out.replace(
    /\bfundamental\s+resonant\s+frequency\b/gi,
    (m) => matchCase(m, "first-harmonic resonant frequency"),
  );
  out = out.replace(
    /\bfundamental\s+frequency\b/gi,
    (m) => matchCase(m, "first-harmonic frequency"),
  );
  out = out.replace(
    /\bfundamental\s+mode\b/gi,
    (m) => matchCase(m, "first-harmonic mode"),
  );
  out = out.replace(
    /\bfundamental\s+wavelength\b/gi,
    (m) => matchCase(m, "first-harmonic wavelength"),
  );
  out = out.replace(
    /\bfundamental\s+half[- ]wavelength\b/gi,
    (m) => matchCase(m, "first-harmonic half-wavelength"),
  );
  out = out.replace(
    /\bfundamental\s+relation\b/gi,
    (m) => matchCase(m, "first-harmonic relation"),
  );
  out = out.replace(
    /\bfundamental\s+resonance\b/gi,
    (m) => matchCase(m, "first-harmonic resonance"),
  );
  out = out.replace(
    /\bfirst\s+overtone\b/gi,
    (m) => matchCase(m, "next higher harmonic"),
  );
  out = out.replace(/\bovertones\b/gi, (m) => matchCase(m, "higher harmonics"));
  out = out.replace(/\bovertone\b/gi, (m) => matchCase(m, "higher harmonic"));
  return out;
}

function reconcileAqaAdiabaticWorkInPlainText(plain: string): string {
  let out = plain;
  out = out.replace(
    /\bWith Q = 0,\s*W_on = \+?ΔU\b/g,
    "With Q = 0 and AQA sign convention Q = ΔU + W (work done by gas), −W = ΔU",
  );
  out = out.replace(/\bW_on = \+?ΔU\b/g, "−W_by = ΔU");
  return out;
}

/**
 * Cleans a student-facing text field (stem, option, distractor rationale,
 * subpart prompt/answer/step, worked solution, or mark-scheme criterion).
 */
export function sanitizePublicItemText(
  text: string,
  opts?: PublicItemSanitizerOptions,
): string {
  if (!text) return text;

  // 1. Repair zero-clamped micro-constants (`q = +0 C`, `charge +0 C`, `carrying +0 C`, `mass 0 kg`)
  const zeroRepaired = repairZeroClampedMicroConstants(text, opts);

  const shouldScrubNcukLab = !opts?.isNcuk || Boolean(opts?.isAlevel);
  const shouldScrubAqaWaves = Boolean(opts?.isAlevel) && !opts?.isNcuk;

  // 2. Process math spans vs plain-text spans independently so valid LaTeX stays intact
  const segments = splitMathSegments(zeroRepaired);
  const rebuilt = segments.map((seg) => {
    if (seg.kind === "math") {
      let mathBody = escapeUnescapedPercentInLatex(seg.body);
      mathBody = formatSciInsideLatex(mathBody);
      return `${seg.open}${mathBody}${seg.close}`;
    }

    let plain = formatSciOutsideLatex(seg.body);
    plain = fixIndefiniteArticlesInPlainText(plain);

    if (shouldScrubNcukLab) {
      plain = plain.replace(
        /\bin an NCUK laboratory investigation\b/gi,
        (m) => matchCase(m, "in a physics laboratory investigation"),
      );
    }

    if (shouldScrubAqaWaves) {
      plain = scrubAqaStandingWaveTermsInPlainText(plain);
      plain = reconcileAqaAdiabaticWorkInPlainText(plain);
    }

    return plain;
  });

  return rebuilt.join("");
}
