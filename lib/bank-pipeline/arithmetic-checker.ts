/**
 * Pure TypeScript safe recursive-descent numeric expression evaluator and
 * inline physics arithmetic equality checker (zero external dependencies,
 * strictly NO eval() / Function()).
 */

export interface ArithmeticEvaluationResult {
  ok: true;
  value: number;
  hasOperatorOrFunction: boolean;
  /** True when the outermost call was an inverse trig function (arcsin/arccos/arctan). */
  isInverseTrig: boolean;
  /** Number of distinct numeric/bound operands used (for cancellation ULP checks). */
  operands: readonly { value: number; ulp: number }[];
  /** True when expression is a top-level difference `a - b` of two positive terms. */
  isTopLevelSubtraction: boolean;
  /** Magnitude of the larger subtracted side when `isTopLevelSubtraction` is true. */
  topLevelSubMaxMag: number;
  /** True when the expression contains at least one explicit angular `°` operand. */
  hasDegreeLiteral: boolean;
}

export interface ArithmeticEvaluationFailure {
  ok: false;
  reason: string;
}

export type SafeEvalResult =
  | ArithmeticEvaluationResult
  | ArithmeticEvaluationFailure;

export interface InlineArithmeticMismatch {
  field: string;
  clause: string;
  lhsRaw: string;
  rhsRaw: string;
  evaluatedLhs: number;
  expectedRhs: number;
  relativeError: number;
  message: string;
}

export interface ArithmeticCheckOptions {
  /** Maximum allowed relative discrepancy before flagging a mismatch (default 0.04 = 4%). */
  relativeTolerance?: number;
  /** Optional scenario-bound symbolic variables (e.g., S, alpha, sigma, k, q1, q2, T_s). */
  bindings?: Readonly<Record<string, number>>;
}

const SUPERSCRIPT_MAP: Readonly<Record<string, string>> = {
  "⁺": "+",
  "⁻": "-",
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
};

const SUBSCRIPT_MAP: Readonly<Record<string, string>> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "ₐ": "a",
  "ₑ": "e",
  "ᵢ": "i",
  "ₖ": "k",
  "ₘ": "m",
  "ₙ": "n",
  "ₚ": "p",
  "ᵣ": "r",
  "ₛ": "s",
  "ₜ": "t",
  "ₓ": "x",
};

const SI_PREFIX_FACTORS: Readonly<Record<string, number>> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  μ: 1e-6,
  µ: 1e-6,
  u: 1e-6,
  m: 1e-3,
  c: 1e-2,
  d: 1e-1,
  k: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
};

const BASE_SI_UNITS = new Set([
  "m",
  "s",
  "A",
  "V",
  "W",
  "J",
  "N",
  "C",
  "F",
  "H",
  "T",
  "Ω",
  "Ohm",
  "ohm",
  "Hz",
  "Pa",
  "Wb",
  "Bq",
  "Gy",
  "Sv",
  "eV",
  "mol",
  "L",
  "K",
  "g",
  "pc",
  "ly",
  "AU",
  "au",
  "bar",
  "atm",
  "rad",
  "sr",
  "px",
]);

function decodeSuperscripts(raw: string): string {
  return [...raw].map((ch) => SUPERSCRIPT_MAP[ch] ?? ch).join("");
}

function decodeSubscripts(raw: string): string {
  return [...raw].map((ch) => SUBSCRIPT_MAP[ch] ?? ch).join("");
}

/**
 * Replaces balanced LaTeX `\frac{A}{B}` and `\dfrac{A}{B}` / `\tfrac{A}{B}`
 * recursively without regex backtracking.
 */
function expandLatexFractions(input: string): string {
  let out = input;
  const cmdPattern = /\\(?:d|t)?frac\b/;
  let guard = 0;
  while (guard < 40) {
    guard += 1;
    const m = cmdPattern.exec(out);
    if (!m) break;
    const cmdStart = m.index;
    let cursor = cmdStart + m[0].length;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    if (out[cursor] !== "{") break;
    const numEnd = findMatchingBrace(out, cursor, "{", "}");
    if (numEnd === -1) break;
    const num = out.slice(cursor + 1, numEnd);
    cursor = numEnd + 1;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    if (out[cursor] !== "{") break;
    const denEnd = findMatchingBrace(out, cursor, "{", "}");
    if (denEnd === -1) break;
    const den = out.slice(cursor + 1, denEnd);
    out = `${out.slice(0, cmdStart)}((${num})/(${den}))${out.slice(denEnd + 1)}`;
  }
  return out;
}

/**
 * Replaces balanced LaTeX `\sqrt{A}` and `\sqrt[n]{A}`.
 */
function expandLatexSqrt(input: string): string {
  let out = input;
  const cmdPattern = /\\sqrt\b/;
  let guard = 0;
  while (guard < 40) {
    guard += 1;
    const m = cmdPattern.exec(out);
    if (!m) break;
    const cmdStart = m.index;
    let cursor = cmdStart + m[0].length;
    while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    let rootN: string | undefined;
    if (out[cursor] === "[") {
      const brEnd = findMatchingBrace(out, cursor, "[", "]");
      if (brEnd === -1) break;
      rootN = out.slice(cursor + 1, brEnd);
      cursor = brEnd + 1;
      while (cursor < out.length && /\s/.test(out[cursor])) cursor += 1;
    }
    if (out[cursor] !== "{") break;
    const argEnd = findMatchingBrace(out, cursor, "{", "}");
    if (argEnd === -1) break;
    const arg = out.slice(cursor + 1, argEnd);
    const replacement = rootN
      ? `((${arg})^(1/(${rootN})))`
      : `sqrt(${arg})`;
    out = `${out.slice(0, cmdStart)}${replacement}${out.slice(argEnd + 1)}`;
  }
  return out;
}

function findMatchingBrace(
  text: string,
  openIdx: number,
  openCh: string,
  closeCh: string,
): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === openCh) depth += 1;
    else if (text[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Replaces `^{...}` with `^(...)` using balanced brace matching.
 */
function expandBracedExponents(input: string): string {
  let out = input;
  let guard = 0;
  while (guard < 60) {
    guard += 1;
    const idx = out.indexOf("^{");
    if (idx === -1) break;
    const end = findMatchingBrace(out, idx + 1, "{", "}");
    if (end === -1) break;
    const inner = out.slice(idx + 2, end);
    out = `${out.slice(0, idx)}^(${inner})${out.slice(end + 1)}`;
  }
  return out;
}

/**
 * Strips inline LaTeX `\text{...}` wrappers:
 * - inside subscripts like `T_{\text{s}}` -> `T_s`
 * - trailing units like `\text{ W m}^{-2}` are handled before/after
 */
function simplifyLatexTextWrappers(input: string): string {
  let out = input
    // Collapse LaTeX thin-space thousands separators like `44\,000`, `86\,400`
    .replace(/(\d)\\,(\d{3})\b/g, "$1$2")
    .replace(/\\%/g, "%")
    .replace(/\\left\s*/g, "")
    .replace(/\\right\s*/g, "")
    .replace(/\\(?:,|;|!|:|quad|qquad)\b/g, " ");

  // Subscript wrappers like T_{\text{s}} -> T_s, T_{\mathrm{a}} -> T_a
  out = out.replace(
    /([A-Za-z])_\{\s*\\(?:text|mathrm|rm)\{\s*([A-Za-z0-9]+)\s*\}\s*\}/g,
    "$1_$2",
  );
  out = out.replace(/([A-Za-z])_\{\s*([A-Za-z0-9]+)\s*\}/g, "$1_$2");
  out = out.replace(/\\(?:operatorname|mathrm)\{\s*([A-Za-z]+)\s*\}/g, "$1");
  return out;
}

/**
 * Estimates the unit-in-the-last-place (ULP) of a printed decimal/scientific literal.
 */
function estimateLiteralUlp(numText: string): number {
  const cleaned = numText.trim().replace(/^[+-]/, "");
  const sciParts = cleaned.split(/[eE]/);
  const mantissa = sciParts[0] ?? cleaned;
  const exp = sciParts[1] !== undefined ? Number.parseInt(sciParts[1], 10) : 0;
  if (!Number.isFinite(exp)) return 0;
  const dotIdx = mantissa.indexOf(".");
  if (dotIdx >= 0) {
    const decimals = mantissa.length - dotIdx - 1;
    return Math.pow(10, exp - decimals);
  }
  // Integer literal: count trailing zeros as potential rounding granularity, min 1
  const trimmedInt = mantissa.replace(/^0+/, "");
  if (!trimmedInt) return 0;
  const trailingZeros = trimmedInt.length - trimmedInt.replace(/0+$/, "").length;
  return Math.pow(10, exp + trailingZeros);
}

/**
 * Normalizes a physics math fragment into an ASCII-friendly expression suitable
 * for our recursive-descent parser.
 */
export function normalizeMathExpression(raw: string): string {
  let text = raw.trim();

  // Strip surrounding LaTeX math delimiters
  text = text
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "")
    .replace(/^\\\(|\\\)$/g, "")
    .replace(/^\\\[|\\\]$/g, "")
    .replace(/\$/g, "")
    .trim();

  text = simplifyLatexTextWrappers(text);
  text = expandLatexFractions(text);
  text = expandLatexSqrt(text);

  // Unwrap `\text{...}` unit blocks when already stripped or trailing
  text = text.replace(
    /\\text\{[^}]*\}(?:\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+)?/g,
    " ",
  );

  // Convert Unicode fractions BEFORE operators
  text = text
    .replace(/½/g, "(1/2)")
    .replace(/⅓/g, "(1/3)")
    .replace(/⅔/g, "(2/3)")
    .replace(/¼/g, "(1/4)")
    .replace(/¾/g, "(3/4)")
    .replace(/⅕/g, "(1/5)")
    .replace(/⅙/g, "(1/6)")
    .replace(/⅛/g, "(1/8)");

  // Normalize dashes/minus signs
  text = text.replace(/[\u2212\u2013\u2014]/g, "-");

  // Map inverse trig notation `sin⁻¹` / `sin^{-1}` / `sin^-1` BEFORE superscript folding
  text = text
    .replace(/\\?sin(?:\^\{\s*-1\s*\}|\^\(\s*-1\s*\)|\^-1|⁻¹)/g, "arcsin")
    .replace(/\\?cos(?:\^\{\s*-1\s*\}|\^\(\s*-1\s*\)|\^-1|⁻¹)/g, "arccos")
    .replace(/\\?tan(?:\^\{\s*-1\s*\}|\^\(\s*-1\s*\)|\^-1|⁻¹)/g, "arctan");

  // Normalize LaTeX functions & Greek letters
  text = text
    .replace(/\\arcsin\b/g, "arcsin")
    .replace(/\\arccos\b/g, "arccos")
    .replace(/\\arctan\b/g, "arctan")
    .replace(/\\asin\b/g, "asin")
    .replace(/\\acos\b/g, "acos")
    .replace(/\\atan\b/g, "atan")
    .replace(/\\sin\b/g, "sin")
    .replace(/\\cos\b/g, "cos")
    .replace(/\\tan\b/g, "tan")
    .replace(/\\ln\b/g, "ln")
    .replace(/\\log\b/g, "log")
    .replace(/\\exp\b/g, "exp")
    .replace(/\\pi\b/g, "pi")
    .replace(/π/g, "pi")
    .replace(/\\alpha\b/g, "alpha")
    .replace(/α/g, "alpha")
    .replace(/\\sigma\b/g, "sigma")
    .replace(/σ/g, "sigma")
    .replace(/\\theta\b/g, "theta")
    .replace(/θ/g, "theta")
    .replace(/\\lambda\b/g, "lambda")
    .replace(/λ/g, "lambda")
    .replace(/\\omega\b/g, "omega")
    .replace(/ω/g, "omega")
    .replace(/\\(?:var)?epsilon\b/g, "epsilon")
    .replace(/ε/g, "epsilon")
    .replace(/\\mu\b/g, "mu")
    .replace(/\\circ\b/g, "°")
    .replace(/\^\{\s*°\s*\}/g, "°")
    .replace(/\^°/g, "°");

  // Decode Unicode subscripts attached to identifiers (q₁ -> q1, Tₛ -> Ts)
  text = text.replace(
    /([A-Za-z_]+)([₀₁₂₃₄₅₆₇₈₉ₐₑᵢₖₘₙₚᵣₛₜₓ]+)/g,
    (_m, head: string, sub: string) => `${head}${decodeSubscripts(sub)}`,
  );

  // Fold explicit scientific notation `a × 10^b` into parenthesized `(ae{b})`
  // so it binds tighter than `/` (e.g. `238 / 5.67 × 10⁻⁸` -> `238 / (5.67e-8)`).
  // Negative lookbehind `(?<![\^0-9A-Za-z_.])` prevents matching `3 × 10^{-6}` inside `10^3 × 10^{-6}`!
  text = text.replace(
    /(?<![\^0-9A-Za-z_.])(\d+(?:\.\d+)?)\s*(?:×|\\times|⋅|·|\\cdot|\*)\s*10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/g,
    (
      _m,
      mantissa: string,
      braced?: string,
      paren?: string,
      caret?: string,
      sup?: string,
    ) => {
      const exp =
        braced ?? paren ?? caret ?? (sup ? decodeSuperscripts(sup) : "0");
      return `(${mantissa}e${exp})`;
    },
  );

  // Fold standalone `10^b` / `10⁻⁸` (not preceded by digit/identifier) into `(1e{b})`
  text = text.replace(
    /(?<![A-Za-z0-9_.])10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/g,
    (_m, braced?: string, paren?: string, caret?: string, sup?: string) => {
      const exp =
        braced ?? paren ?? caret ?? (sup ? decodeSuperscripts(sup) : "0");
      return `(1e${exp})`;
    },
  );

  // Normalize operators
  text = text
    .replace(/(?:×|\\times|⋅|·|\\cdot)/g, "*")
    .replace(/(?:÷|\\div)/g, "/");

  // Expand `^{...}` -> `^(...)`
  text = expandBracedExponents(text);

  // Convert trig Unicode superscripts like `cos²` -> `cos^2`
  text = text.replace(
    /\b(sin|cos|tan)([²³⁴])/g,
    (_m, fn: string, sup: string) => `${fn}^${decodeSuperscripts(sup)}`,
  );

  // Convert remaining Unicode superscripts attached to numbers/parens/identifiers
  text = text.replace(
    /([0-9A-Za-z_)\]])([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g,
    (_m, base: string, sup: string) => `${base}^(${decodeSuperscripts(sup)})`,
  );

  // Convert Unicode square root `√` -> `sqrt`
  text = text.replace(/√\s*\(/g, " sqrt(");
  text = text.replace(/√\s*([0-9]+(?:\.[0-9]+)?(?:[eE][+-]?\d+)?)/g, " sqrt($1)");
  text = text.replace(/√\s*([A-Za-z][A-Za-z0-9_]*)/g, " sqrt($1)");

  // Convert brackets `[` `]` to `(` `)`
  text = text.replace(/\[/g, "(").replace(/\]/g, ")");

  // Convert simple non-nested absolute value bars `|expr|` -> ` abs(expr) `
  // (spaces prevent gluing `k|q1|` into `kabs(q1)`)
  text = text.replace(/\|([^|]+)\|/g, " abs($1) ");

  // Convert inline percent literals like `2.0% + 5.0%` -> `(2.0*0.01) + (5.0*0.01)`
  text = text.replace(/(\d+(?:\.\d+)?)\s*%/g, "($1*0.01)");

  return text.trim();
}

type TokenKind = "NUMBER" | "IDENT" | "OP" | "LPAREN" | "RPAREN" | "DEG";

interface Token {
  kind: TokenKind;
  text: string;
  value?: number;
  ulp?: number;
}

const MATH_FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "asin",
  "arcsin",
  "acos",
  "arccos",
  "atan",
  "arctan",
  "ln",
  "log",
  "log10",
  "exp",
  "sqrt",
  "abs",
]);

function tokenizeMathExpression(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "LPAREN", text: "(" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "RPAREN", text: ")" });
      i += 1;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ kind: "OP", text: ch });
      i += 1;
      continue;
    }
    if (ch === "°") {
      // Do not treat °C as angular degree
      if (expr[i + 1] === "C" || expr[i + 1] === "F") {
        return null;
      }
      tokens.push({ kind: "DEG", text: "°" });
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(expr[i + 1] ?? ""))) {
      const start = i;
      while (i < expr.length && /[0-9]/.test(expr[i])) i += 1;
      if (i < expr.length && expr[i] === ".") {
        i += 1;
        while (i < expr.length && /[0-9]/.test(expr[i])) i += 1;
      }
      if (i < expr.length && (expr[i] === "e" || expr[i] === "E")) {
        const expPos = i;
        let j = i + 1;
        if (j < expr.length && (expr[j] === "+" || expr[j] === "-")) j += 1;
        const digitStart = j;
        while (j < expr.length && /[0-9]/.test(expr[j])) j += 1;
        if (j > digitStart) {
          i = j;
        } else {
          i = expPos;
        }
      }
      const rawNum = expr.slice(start, i);
      const parsed = Number(rawNum);
      if (!Number.isFinite(parsed)) return null;
      tokens.push({
        kind: "NUMBER",
        text: rawNum,
        value: parsed,
        ulp: estimateLiteralUlp(rawNum),
      });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < expr.length && /[A-Za-z0-9_]/.test(expr[i])) i += 1;
      const ident = expr.slice(start, i);
      // Split glued physics constants/variables like `4sigma` is already NUMBER + IDENT,
      // but handle glued `pi` or `sin`/`cos`/`tan` if needed; keep identifiers clean.
      tokens.push({ kind: "IDENT", text: ident });
      continue;
    }
    // Unrecognized character (e.g., prose punctuation or unknown symbol)
    return null;
  }
  return tokens;
}

class SafeMathParser {
  private pos = 0;
  private hasOperatorOrFunction = false;
  private isTopLevelInverseTrig = false;
  private isTopLevelSubtraction = false;
  private topLevelSubMaxMag = 0;
  private hasDegreeLiteral = false;
  private readonly operands: { value: number; ulp: number }[] = [];

  constructor(
    private readonly tokens: readonly Token[],
    private readonly bindings: Readonly<Record<string, number>>,
    private readonly logBase: 10 | "e" = 10,
  ) {}

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    this.pos += 1;
    return tok;
  }

  public parse(): SafeEvalResult {
    if (this.tokens.length === 0) {
      return { ok: false, reason: "empty-expression" };
    }
    const startTokens = this.tokens;
    const val = this.parseAddSub(true);
    if (val === null || !Number.isFinite(val)) {
      return { ok: false, reason: "evaluation-failed" };
    }
    if (this.pos !== startTokens.length) {
      return { ok: false, reason: "unexpected-trailing-tokens" };
    }
    return {
      ok: true,
      value: val,
      hasOperatorOrFunction: this.hasOperatorOrFunction,
      isInverseTrig: this.isTopLevelInverseTrig,
      operands: this.operands,
      isTopLevelSubtraction: this.isTopLevelSubtraction,
      topLevelSubMaxMag: this.topLevelSubMaxMag,
      hasDegreeLiteral: this.hasDegreeLiteral,
    };
  }

  private parseAddSub(isRoot = false): number | null {
    let left = this.parseMulDiv(isRoot);
    if (left === null) return null;
    let termCount = 1;
    let sawMinus = false;
    let maxMag = Math.abs(left);
    while (true) {
      const tok = this.peek();
      if (!tok || tok.kind !== "OP" || (tok.text !== "+" && tok.text !== "-")) {
        break;
      }
      this.consume();
      this.hasOperatorOrFunction = true;
      if (isRoot) this.isTopLevelInverseTrig = false;
      const right = this.parseMulDiv(false);
      if (right === null) return null;
      maxMag = Math.max(maxMag, Math.abs(right));
      if (tok.text === "+") {
        left += right;
      } else {
        sawMinus = true;
        left -= right;
      }
      termCount += 1;
    }
    if (isRoot && termCount === 2 && sawMinus) {
      this.isTopLevelSubtraction = true;
      this.topLevelSubMaxMag = maxMag;
    }
    return left;
  }

  private parseMulDiv(isRoot = false): number | null {
    let left = this.parseImplicitMul(isRoot);
    if (left === null) return null;
    while (true) {
      const tok = this.peek();
      if (!tok || tok.kind !== "OP" || (tok.text !== "*" && tok.text !== "/")) {
        break;
      }
      this.consume();
      this.hasOperatorOrFunction = true;
      if (isRoot) this.isTopLevelInverseTrig = false;
      const right = this.parseImplicitMul(false);
      if (right === null) return null;
      if (tok.text === "*") {
        left *= right;
      } else {
        if (Math.abs(right) < 1e-300) return null;
        left /= right;
      }
    }
    return left;
  }

  private canStartImplicitFactor(tok: Token | undefined): boolean {
    if (!tok) return false;
    return tok.kind === "LPAREN" || tok.kind === "IDENT" || tok.kind === "NUMBER";
  }

  private parseImplicitMul(isRoot = false): number | null {
    let left = this.parseUnary(isRoot);
    if (left === null) return null;
    while (this.canStartImplicitFactor(this.peek())) {
      this.hasOperatorOrFunction = true;
      if (isRoot) this.isTopLevelInverseTrig = false;
      const right = this.parsePower(false);
      if (right === null) return null;
      left *= right;
    }
    return left;
  }

  private parseUnary(isRoot = false): number | null {
    const tok = this.peek();
    if (tok && tok.kind === "OP" && (tok.text === "+" || tok.text === "-")) {
      this.consume();
      const inner = this.parseUnary(false);
      if (inner === null) return null;
      return tok.text === "-" ? -inner : inner;
    }
    return this.parsePower(isRoot);
  }

  private parsePower(isRoot = false): number | null {
    const base = this.parsePostfix(isRoot);
    if (base === null) return null;
    const tok = this.peek();
    if (tok && tok.kind === "OP" && tok.text === "^") {
      this.consume();
      this.hasOperatorOrFunction = true;
      if (isRoot) this.isTopLevelInverseTrig = false;
      const exp = this.parseUnary(false);
      if (exp === null) return null;
      const result = Math.pow(base, exp);
      if (!Number.isFinite(result)) return null;
      return result;
    }
    return base;
  }

  private parsePostfix(isRoot = false): number | null {
    let val = this.parsePrimary(isRoot);
    if (val === null) return null;
    while (this.peek()?.kind === "DEG") {
      this.consume();
      this.hasDegreeLiteral = true;
      val = (val * Math.PI) / 180;
    }
    return val;
  }

  private parsePrimary(isRoot = false): number | null {
    const tok = this.peek();
    if (!tok) return null;

    if (tok.kind === "NUMBER" && tok.value !== undefined) {
      this.consume();
      this.operands.push({ value: tok.value, ulp: tok.ulp ?? 0 });
      return tok.value;
    }

    if (tok.kind === "LPAREN") {
      this.consume();
      const inner = this.parseAddSub(false);
      if (inner === null) return null;
      const closing = this.peek();
      if (!closing || closing.kind !== "RPAREN") return null;
      this.consume();
      return inner;
    }

    if (tok.kind === "IDENT") {
      const name = tok.text;
      const lower = name.toLowerCase();

      if (MATH_FUNCTIONS.has(lower)) {
        this.consume();
        this.hasOperatorOrFunction = true;

        // Optional trig power like cos^2(40°)
        let funcPower: number | null = null;
        if (
          (lower === "sin" || lower === "cos" || lower === "tan") &&
          this.peek()?.kind === "OP" &&
          this.peek()?.text === "^"
        ) {
          this.consume();
          funcPower = this.parseUnary(false);
          if (funcPower === null) return null;
        }

        // Function argument: parenthesized `(expr)` or tight postfix (`sin 52°`, `ln 2`)
        let arg: number | null;
        if (this.peek()?.kind === "LPAREN") {
          this.consume();
          arg = this.parseAddSub(false);
          if (arg === null || this.peek()?.kind !== "RPAREN") return null;
          this.consume();
        } else {
          arg = this.parsePostfix(false);
          if (arg === null) return null;
        }

        const out = this.applyFunction(lower, arg, isRoot && funcPower === null);
        if (out === null || !Number.isFinite(out)) return null;
        if (funcPower !== null) {
          const powered = Math.pow(out, funcPower);
          return Number.isFinite(powered) ? powered : null;
        }
        return out;
      }

      if (lower === "pi") {
        this.consume();
        return Math.PI;
      }

      // Exponential base `e^(...)`
      if (
        name === "e" &&
        this.peek(1)?.kind === "OP" &&
        this.peek(1)?.text === "^"
      ) {
        this.consume();
        return Math.E;
      }

      // Scenario-bound symbolic variable
      if (Object.prototype.hasOwnProperty.call(this.bindings, name)) {
        this.consume();
        const boundVal = this.bindings[name];
        this.operands.push({ value: boundVal, ulp: 0 });
        return boundVal;
      }
      if (Object.prototype.hasOwnProperty.call(this.bindings, lower)) {
        this.consume();
        const boundVal = this.bindings[lower];
        this.operands.push({ value: boundVal, ulp: 0 });
        return boundVal;
      }

      // Unbound symbolic variable -> refuse to evaluate
      return null;
    }

    return null;
  }

  private applyFunction(
    fn: string,
    arg: number,
    isRoot: boolean,
  ): number | null {
    switch (fn) {
      case "sin":
        return Math.sin(arg);
      case "cos":
        return Math.cos(arg);
      case "tan":
        return Math.tan(arg);
      case "asin":
      case "arcsin":
        if (arg < -1.000001 || arg > 1.000001) return null;
        if (isRoot) this.isTopLevelInverseTrig = true;
        return Math.asin(Math.max(-1, Math.min(1, arg)));
      case "acos":
      case "arccos":
        if (arg < -1.000001 || arg > 1.000001) return null;
        if (isRoot) this.isTopLevelInverseTrig = true;
        return Math.acos(Math.max(-1, Math.min(1, arg)));
      case "atan":
      case "arctan":
        if (isRoot) this.isTopLevelInverseTrig = true;
        return Math.atan(arg);
      case "ln":
        if (arg <= 0) return null;
        return Math.log(arg);
      case "log":
        if (arg <= 0) return null;
        return this.logBase === "e" ? Math.log(arg) : Math.log10(arg);
      case "log10":
        if (arg <= 0) return null;
        return Math.log10(arg);
      case "exp":
        return Math.exp(arg);
      case "sqrt":
        if (arg < -1e-12) return null;
        return Math.sqrt(Math.max(0, arg));
      case "abs":
        return Math.abs(arg);
      default:
        return null;
    }
  }
}

/**
 * Safely evaluates a numeric (or optionally bound) mathematical expression
 * without `eval()` or `Function()`.
 */
export function evaluateNumericExpression(
  rawExpr: string,
  bindings: Readonly<Record<string, number>> = {},
  logBase: 10 | "e" = 10,
): SafeEvalResult {
  const normalized = normalizeMathExpression(rawExpr);
  if (!normalized) {
    return { ok: false, reason: "empty-expression" };
  }
  const tokens = tokenizeMathExpression(normalized);
  if (!tokens || tokens.length === 0) {
    return { ok: false, reason: "tokenization-failed" };
  }
  const parser = new SafeMathParser(tokens, bindings, logBase);
  return parser.parse();
}

interface ParsedRhsQuantity {
  rawValue: number;
  ulp: number;
  unitText: string;
  isDegrees: boolean;
  isRadians: boolean;
  isPercent: boolean;
  candidateValues: number[];
}

function parseCompoundUnitConversions(
  rawValue: number,
  unitText: string,
): number[] {
  const candidates = new Set<number>([rawValue]);
  const clean = unitText.trim();
  if (!clean) return [rawValue];

  // Primary leading unit token (e.g. `pm`, `nm`, `kPa`, `eV`, `MeV`, `cm²`, `mm²`, `L`, `µA`)
  const firstTokMatch = /^(°C|°|%|rad|[A-Za-zΩμµ]+(?:[²³]|(?:\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+|[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))?)/.exec(
    clean,
  );
  const firstTok = firstTokMatch?.[1] ?? "";

  if (firstTok === "%") {
    candidates.add(rawValue / 100);
    return [...candidates];
  }
  if (/^million\b/i.test(clean)) {
    candidates.add(rawValue * 1e6);
    return [...candidates];
  }
  if (/^billion\b/i.test(clean)) {
    candidates.add(rawValue * 1e9);
    return [...candidates];
  }
  if (/^thousand\b/i.test(clean)) {
    candidates.add(rawValue * 1e3);
    return [...candidates];
  }
  if (firstTok === "°C") {
    candidates.add(rawValue + 273.15, );
    candidates.add(rawValue + 273.2);
    candidates.add(rawValue + 273);
    return [...candidates];
  }
  if (firstTok === "K") {
    candidates.add(rawValue - 273.15);
    candidates.add(rawValue - 273.2);
    return [...candidates];
  }
  if (firstTok === "g") {
    candidates.add(rawValue * 1e-3);
    return [...candidates];
  }
  if (firstTok === "mg") {
    candidates.add(rawValue * 1e-6);
    return [...candidates];
  }
  if (firstTok === "min") {
    candidates.add(rawValue * 60);
    return [...candidates];
  }
  if (firstTok === "h" || firstTok === "hr" || firstTok === "hours") {
    candidates.add(rawValue * 3600);
    return [...candidates];
  }
  if (firstTok === "L" || firstTok === "dm³" || firstTok === "dm^3") {
    candidates.add(rawValue * 1e-3);
    return [...candidates];
  }
  if (firstTok === "cm²" || firstTok === "cm^2") {
    candidates.add(rawValue * 1e-4);
    return [...candidates];
  }
  if (firstTok === "mm²" || firstTok === "mm^2") {
    candidates.add(rawValue * 1e-6);
    return [...candidates];
  }
  if (firstTok === "cm³" || firstTok === "cm^3") {
    candidates.add(rawValue * 1e-6);
    return [...candidates];
  }
  if (firstTok === "mm³" || firstTok === "mm^3") {
    candidates.add(rawValue * 1e-9);
    return [...candidates];
  }
  if (firstTok === "eV") {
    candidates.add(rawValue * 1.602176634e-19);
    candidates.add(rawValue * 1.6e-19);
    return [...candidates];
  }
  if (firstTok === "u") {
    candidates.add(rawValue * 1.6605390666e-27);
    candidates.add(rawValue * 1.661e-27);
    return [...candidates];
  }

  // Single-character SI prefix + base unit (e.g., kPa, mA, nC, pm, nm, MeV, kW, MHz, km)
  const strippedPow = firstTok.replace(/[²³⁴⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\(?[+-]?\d+\)?$/g, "");
  if (strippedPow.length >= 2 && strippedPow !== "kg" && strippedPow !== "mol") {
    const prefix = strippedPow[0];
    const base = strippedPow.slice(1);
    const factor = SI_PREFIX_FACTORS[prefix];
    if (factor !== undefined && BASE_SI_UNITS.has(base)) {
      const scaled = rawValue * factor;
      candidates.add(scaled);
      if (base === "eV") {
        candidates.add(scaled * 1.602176634e-19);
        candidates.add(scaled * 1.6e-19);
      }
      if (base === "g") {
        candidates.add(scaled * 1e-3);
      }
      if (base === "m" && /km\s*(?:h⁻¹|\/h|hr⁻¹)/.test(clean)) {
        candidates.add(rawValue / 3.6);
      }
    }
  }

  return [...candidates];
}

/**
 * Parses a standalone numeric RHS (with optional scientific notation & trailing units).
 */
function parseStandaloneRhsQuantity(rawRhs: string): ParsedRhsQuantity | null {
  let cleaned = rawRhs
    .trim()
    // Remove leading/trailing LaTeX math delimiters
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "")
    .replace(/\$/g, "")
    // Collapse LaTeX thin-space thousands separators (`44\,000` -> `44000`) & escaped percent (`\%` -> `%`)
    .replace(/(\d)\\,(\d{3})\b/g, "$1$2")
    .replace(/\\%/g, "%")
    // Strip trailing MCQ option tags like `(A)`, `(B)`, `(C)`, `(D)`
    .replace(/\s*\([A-D]\)\s*\.?\s*$/i, "")
    // Strip trailing prose/comparison parentheticals like `(to 3 s.f.)`, `(> θ_c)`, `(rounded)`
    .replace(/\s*\((?:to\s+\d+\s*s\.?f\.?|\d+\s*s\.?f\.?|rounded|approx\.?|exact|magnitude|downward|upward|left|right|[<>≤≥][^)]*)[^)]*\)\s*\.?\s*$/i, "")
    .replace(/\s+directed\s+to\s+the\s+(?:left|right|north|south|east|west)\.?$/i, "")
    .replace(/\s+to\s+the\s+(?:left|right)\.?$/i, "")
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/[.;:,]+$/g, "")
    .trim();

  if (!cleaned || /[±]|\\pm|\\mp/.test(cleaned)) {
    return null;
  }

  // Fold scientific notation at start of RHS: `4.12 × 10⁴` -> `4.12e4`
  cleaned = cleaned.replace(
    /^([+-]?\d+(?:\.\d+)?)\s*(?:×|\\times|⋅|·|\\cdot|\*)\s*10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/,
    (
      _m,
      mantissa: string,
      braced?: string,
      paren?: string,
      caret?: string,
      sup?: string,
    ) => {
      const exp =
        braced ?? paren ?? caret ?? (sup ? decodeSuperscripts(sup) : "0");
      return `${mantissa}e${exp}`;
    },
  );
  cleaned = cleaned.replace(
    /^([+-]?)10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/,
    (
      _m,
      sign: string,
      braced?: string,
      paren?: string,
      caret?: string,
      sup?: string,
    ) => {
      const exp =
        braced ?? paren ?? caret ?? (sup ? decodeSuperscripts(sup) : "0");
      return `${sign}1e${exp}`;
    },
  );

  // Match leading number literal followed by optional unit text (no binary math operators after!)
  const m =
    /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(?:\s*(.*))?$/.exec(
      cleaned,
    );
  if (!m) return null;

  const numStr = m[1];
  const rest = (m[2] ?? "").trim();

  // If `rest` begins a compound math expression or symbolic factor
  // (e.g. `8³`, `2(9.8)(0.25)`, `-60(0.08+...)`, `2.0% + 5.0%`, `1.62 sin θ_axis`, `2π f`),
  // this segment is a compound/symbolic expression, NOT a standalone numeric value with unit.
  if (
    /^[+*÷×(\[]/.test(rest) ||
    /^-\s*[\d(]/.test(rest) ||
    /^\/\s*[\d(]/.test(rest) ||
    /^\^/.test(rest) ||
    /^[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(rest) ||
    /^%\s*[+\-*/]/.test(rest) ||
    /^(?:\\?(?:sin|cos|tan|arcsin|arccos|arctan|asin|acos|atan|ln|log|exp|sqrt|pi)\b|[π√])/i.test(
      rest,
    ) ||
    /[_θφωλσΔαβ]/.test(rest)
  ) {
    return null;
  }

  // Strip LaTeX `\text{...}` wrapper around trailing unit
  const unitText = rest
    .replace(/\\text\{\s*([^}]*)\s*\}/g, "$1")
    .replace(/\\mathrm\{\s*([^}]*)\s*\}/g, "$1")
    .replace(/\^\{\s*\\circ\s*\}|\^\\circ|\\circ/g, "°")
    .trim();

  // Reject if `unitText` looks like a long prose sentence (not a unit)
  const proseWords = unitText
    .replace(/[°%Ωμµ²³⁴⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹^/{}\-]/g, " ")
    .match(/[A-Za-z]{4,}/g);
  if (
    proseWords &&
    proseWords.some(
      (w) =>
        !/^(?:deg|degs|degrees|rad|rads|radians|ohm|ohms|volt|volts|watt|watts|amp|amps|joule|joules|meter|meters|metre|metres|sec|secs|second|seconds|min|mins|hour|hours|mol|moles|kelvin|tesla|weber|hertz|farad|henry|newton|newtons|pascal|pascals|coulomb|coulombs|becquerel|gray|sievert|electronvolt|percent|beats|turns|cycles|photons|nuclei|lines|fringes|units|million|billion|thousand|pixels|left|right|up|down|north|south|east|west|clockwise|anticlockwise|counterclockwise)$/i.test(
          w,
        ),
    )
  ) {
    // Allow trailing words only if preceded by a clear unit token separated by space
    const unitPrefix = /^(°C|°|%|rad|[A-Za-zΩμµ]{1,4}(?:\s+[A-Za-zΩμµ]{1,4}(?:[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^[+-]?\d+)?)*)/.exec(
      unitText,
    );
    if (!unitPrefix) return null;
  }

  const rawValue = Number(numStr);
  if (!Number.isFinite(rawValue)) return null;

  const isDegrees =
    /^°(?!C|F)/.test(unitText) || /\bdeg(?:rees?)?\b/i.test(unitText);
  const isRadians = /\brad(?:ians?)?\b/i.test(unitText);
  const isPercent = /^%/.test(unitText);

  return {
    rawValue,
    ulp: estimateLiteralUlp(numStr),
    unitText,
    isDegrees,
    isRadians,
    isPercent,
    candidateValues: parseCompoundUnitConversions(rawValue, unitText),
  };
}

const KNOWN_TRAILING_EXPR_UNITS = new Set([
  "μF",
  "µF",
  "uF",
  "nF",
  "pF",
  "mF",
  "F",
  "mA",
  "μA",
  "µA",
  "uA",
  "nA",
  "kA",
  "kΩ",
  "MΩ",
  "mΩ",
  "Ω",
  "mV",
  "kV",
  "MV",
  "mm",
  "cm",
  "km",
  "nm",
  "pm",
  "fm",
  "μm",
  "µm",
  "um",
  "ms",
  "μs",
  "µs",
  "us",
  "ns",
  "ps",
  "fs",
  "min",
  "hr",
  "kPa",
  "MPa",
  "GPa",
  "Pa",
  "kJ",
  "MJ",
  "mJ",
  "kW",
  "MW",
  "GW",
  "mW",
  "kN",
  "MN",
  "mN",
  "Hz",
  "kHz",
  "MHz",
  "GHz",
  "eV",
  "keV",
  "MeV",
  "GeV",
  "nC",
  "μC",
  "µC",
  "uC",
  "pC",
  "mC",
  "mT",
  "μT",
  "µT",
  "uT",
  "mH",
  "μH",
  "µH",
  "Wb",
  "Bq",
  "kBq",
  "MBq",
  "kg",
  "mg",
  "mol",
  "pc",
  "kpc",
  "Mpc",
  "Gpc",
  "ly",
  "rad",
  "°C",
]);

/**
 * Extracts and removes a trailing unit on an entire LHS expression,
 * e.g. `(12 × 24)/(12 + 24) μF` -> `{ expr: "(12 × 24)/(12 + 24)", trailingUnit: "μF" }`.
 * Strictly requires a recognized physics unit token so symbolic algebraic factors
 * such as `(3/2) R T` or `(28.0 cos 40.0°) t` are NEVER misclassified as units.
 */
function stripLhsTrailingUnit(rawLhs: string): {
  expr: string;
  hadPercent: boolean;
  trailingUnit?: string;
} {
  const trimmed = rawLhs
    .trim()
    .replace(/^\$\$|\$\$$/g, "")
    .replace(/^\$|\$$/g, "")
    .replace(/\$/g, "")
    .replace(/\\%/g, "%")
    .trim();

  // Strip trailing `%` ONLY when `%` appears once at the very end (e.g. `(0.0857/0.480) × 100%`),
  // preserving multi-percent expressions like `100% - 0.640%` where both terms carry `%`.
  const pctCount = (trimmed.match(/%/g) ?? []).length;
  if (pctCount === 1 && /%\s*$/.test(trimmed)) {
    return { expr: trimmed.replace(/%\s*$/, "").trim(), hadPercent: true };
  }

  // Match trailing `\text{ unit}` at end of LHS (explicitly tagged as text unit)
  const trailingTexUnit =
    /\s*\\text\{\s*([^}]+)\s*\}(?:\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+)?\s*$/.exec(
      trimmed,
    );
  if (trailingTexUnit) {
    return {
      expr: trimmed.slice(0, trailingTexUnit.index).trim(),
      hadPercent: false,
      trailingUnit: trailingTexUnit[1].trim(),
    };
  }

  // Match an explicit recognized multi-char/prefixed unit after `)` or digit (e.g. `(12 × 24)/(12 + 24) μF`)
  const trailingBareUnit =
    /(\)|\d)\s+(°C|[A-Za-zΩμµ]{2,5}(?:[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+)?)\s*$/.exec(
      trimmed,
    );
  if (trailingBareUnit) {
    const unitChunk = trailingBareUnit[2].trim();
    const baseUnit = unitChunk.replace(/[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\(?[+-]?\d+\)?$/g, "");
    if (KNOWN_TRAILING_EXPR_UNITS.has(baseUnit)) {
      return {
        expr: trimmed
          .slice(0, trailingBareUnit.index + trailingBareUnit[1].length)
          .trim(),
        hadPercent: false,
        trailingUnit: unitChunk,
      };
    }
  }

  return { expr: trimmed, hadPercent: false };
}

const KNOWN_UNIT_ATOMS = new Set([
  "m",
  "s",
  "g",
  "kg",
  "mg",
  "mm",
  "cm",
  "km",
  "nm",
  "pm",
  "fm",
  "μm",
  "µm",
  "um",
  "ms",
  "μs",
  "µs",
  "us",
  "ns",
  "ps",
  "fs",
  "min",
  "hr",
  "A",
  "mA",
  "μA",
  "µA",
  "uA",
  "nA",
  "kA",
  "V",
  "mV",
  "kV",
  "MV",
  "W",
  "mW",
  "kW",
  "MW",
  "GW",
  "J",
  "mJ",
  "kJ",
  "MJ",
  "GJ",
  "N",
  "mN",
  "kN",
  "MN",
  "C",
  "mC",
  "μC",
  "µC",
  "uC",
  "nC",
  "pC",
  "F",
  "mF",
  "μF",
  "µF",
  "uF",
  "nF",
  "pF",
  "Ω",
  "mΩ",
  "kΩ",
  "MΩ",
  "Ohm",
  "ohm",
  "Hz",
  "kHz",
  "MHz",
  "GHz",
  "Pa",
  "kPa",
  "MPa",
  "GPa",
  "T",
  "mT",
  "μT",
  "µT",
  "uT",
  "H",
  "mH",
  "μH",
  "µH",
  "Wb",
  "Bq",
  "kBq",
  "MBq",
  "Gy",
  "Sv",
  "eV",
  "keV",
  "MeV",
  "GeV",
  "K",
  "°C",
  "mol",
  "L",
  "dm",
  "pc",
  "kpc",
  "Mpc",
  "Gpc",
  "ly",
  "AU",
  "au",
  "rad",
  "sr",
  "u",
  "px",
  "bar",
  "atm",
]);

function isRecognizedUnitChunk(unitChunk: string): boolean {
  const parts = unitChunk.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;
  for (const part of parts) {
    const atom = part.replace(/[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\{\s*[+-]?\d+\s*\}|\^\(?[+-]?\d+\)?$/g, "");
    if (!KNOWN_UNIT_ATOMS.has(atom)) {
      return false;
    }
  }
  return true;
}

/**
 * Replaces embedded SI units inside an LHS numeric expression (e.g. `5.0 mA * 2.0 kΩ`,
 * `656\text{ nm} × 42.0 / 3.00×10^8`, or `1.05 × 10³ N C⁻¹ + 1.42 × 10³ N C⁻¹`)
 * with either raw unitless or SI-scaled numbers.
 * Strictly requires every stripped word to be a recognized physics unit atom so
 * algebraic symbols like `(3/2) R T` or `(28.0 cos 40.0°) t` are never stripped.
 */
function stripEmbeddedUnitsFromExpression(
  rawExpr: string,
  applySiScaling: boolean,
): string {
  // First unwrap `\text{ unit}` into ` unit` and collapse `\,` thousands separators
  // so `656\text{ nm}` becomes `656 nm` and `10^3\text{ Pa}` becomes `10^3 Pa`!
  const pre = rawExpr
    .replace(/(\d)\\,(\d{3})\b/g, "$1$2")
    .replace(/\\%/g, "%")
    .replace(/\\text\{\s*([^}]*)\s*\}/g, " $1 ")
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(
      /(?<![\^0-9A-Za-z_.])(\d+(?:\.\d+)?)\s*(?:×|\\times|⋅|·|\\cdot|\*)\s*10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/g,
      (_m, mant: string, b?: string, p?: string, c?: string, s?: string) => {
        const exp = b ?? p ?? c ?? (s ? decodeSuperscripts(s) : "0");
        return `(${mant}e${exp})`;
      },
    )
    .replace(
      /(?<![A-Za-z0-9_.])10(?:\^\{\s*([+-]?\d+)\s*\}|\^\(\s*([+-]?\d+)\s*\)|\^([+-]?\d+)|([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))/g,
      (_m, b?: string, p?: string, c?: string, s?: string) => {
        const exp = b ?? p ?? c ?? (s ? decodeSuperscripts(s) : "0");
        return `(1e${exp})`;
      },
    );

  // Match `<number> <unit>` where every token in `<unit>` is a recognized physics unit atom
  return pre.replace(
    /(\(?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\)?)\s+((?:°C|[A-Za-zΩμµ]+(?:[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+)?)(?:\s+[A-Za-zΩμµ]+(?:[⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+|\^\{\s*[+-]?\d+\s*\}|\^[+-]?\d+)?){0,2})(?=\s*(?:[+\-*/×÷)]|\\times|\\cdot|\\div|$))/g,
    (full, numToken: string, unitChunk: string) => {
      if (!isRecognizedUnitChunk(unitChunk)) {
        return full;
      }
      // Do not strip bare single-letter `T` (often temperature/period variable) unless after a literal number
      // with no parentheses mismatch (e.g. `(3/2) R T` already fails on `R`).
      if (!applySiScaling) {
        return numToken;
      }
      const bareNum = Number(numToken.replace(/[()]/g, ""));
      if (!Number.isFinite(bareNum)) return numToken;
      const converted = parseCompoundUnitConversions(bareNum, unitChunk);
      const chosen = converted.length > 1 ? converted[1] : bareNum;
      return `(${chosen})`;
    },
  );
}

function valuesAgreeWithSmartRounding(
  lhsVal: number,
  rhsVal: number,
  rhsUlp: number,
  evalMeta: ArithmeticEvaluationResult,
  relativeTolerance: number,
): boolean {
  if (!Number.isFinite(lhsVal) || !Number.isFinite(rhsVal)) return false;
  const absDiff = Math.abs(lhsVal - rhsVal);
  if (Math.abs(rhsVal) < 1e-12 && Math.abs(lhsVal) < 1e-12) {
    return true;
  }
  const denom = Math.max(Math.abs(rhsVal), Math.abs(lhsVal), 1e-12);
  const relDiff = absDiff / denom;
  if (relDiff <= relativeTolerance) {
    return true;
  }
  // Last-digit rounding ULP tolerance (1.5× ULP on 2-3 sig figs)
  if (rhsUlp > 0 && absDiff <= 1.55 * rhsUlp) {
    return true;
  }
  // Subtraction cancellation tolerance: when subtracting two close rounded quantities
  // (e.g. `288 - 255 = 33.5` or `172 - (5.00e-3 * 4.18e3 * 8.00) = 4.40` where
  // 3-sig-fig rounding on the large terms shifts the small difference by ~0.5–0.8% of maxMag)
  if (evalMeta.isTopLevelSubtraction && evalMeta.topLevelSubMaxMag > 0) {
    const maxMag = evalMeta.topLevelSubMaxMag;
    if (Math.abs(lhsVal) < 0.35 * maxMag) {
      if (evalMeta.operands.length === 2) {
        const [a, b] = evalMeta.operands;
        const propagatedUlp = 0.65 * (a.ulp + b.ulp) + 0.65 * rhsUlp;
        if (absDiff <= propagatedUlp) {
          return true;
        }
      }
      // Severe catastrophic cancellation (`|A - B| < 0.15 * max(|A|, |B|)`)
      if (Math.abs(lhsVal) < 0.15 * maxMag && absDiff <= 0.008 * maxMag) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Splits a text block into candidate equation clauses without splitting
 * inside decimal numbers (`0.4`, `150.4`) or parentheses.
 */
function splitIntoEquationClauses(text: string): string[] {
  const normalized = text
    .replace(/\r\n?/g, "\n")
    // Break on sentence boundaries (period/semicolon followed by space+non-digit or end)
    .replace(/;\s+/g, "\n")
    .replace(/\.\s+(?=[A-Z(\\$|])/g, "\n")
    // Break on comma followed by prose transition or new equation assignment
    .replace(
      /,\s+(?=(?:so|giving|yielding|yields|therefore|hence|thus|where|with|and|while|whereas|then|or|which|[A-Za-z_\\$|][A-Za-z0-9_\\{}()|'\u2032]*\s*=))/gi,
      "\n",
    )
    // Break on inline prose connectors between distinct equations
    .replace(
      /\s+(?:gives|giving|yielding|yields|therefore|hence|thus|so\s+that|which\s+gives|and\s+hence|instead\s+of|rather\s+than)\s+/gi,
      "\n",
    )
    // Break on ` and ` when both sides contain `=`
    .replace(/\s+and\s+(?=[^=\n]*=)/gi, "\n");

  return normalized
    .split("\n")
    .map((line) => line.replace(/^\s*\([a-z0-9]+\)\s*/i, "").trim())
    .filter((line) => line.includes("=") || line.includes("≈"));
}

/**
 * Splits an equation clause on standalone `=` / `≈` / `\approx` tokens
 * (never splitting `<=`, `>=`, `!=`, `==`, `=>`).
 */
function splitEquationChain(clause: string): string[] {
  const prepared = clause.replace(/\\approx\b/g, "≈");
  const segments: string[] = [];
  let current = "";
  let parenDepth = 0;
  let braceDepth = 0;
  for (let i = 0; i < prepared.length; i += 1) {
    const ch = prepared[i];
    if (ch === "(" || ch === "[") parenDepth += 1;
    else if (ch === ")" || ch === "]") parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === "{") braceDepth += 1;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);

    if (parenDepth === 0 && braceDepth === 0 && (ch === "=" || ch === "≈")) {
      const prev = prepared[i - 1] ?? "";
      const next = prepared[i + 1] ?? "";
      if (
        ch === "=" &&
        (prev === "<" || prev === ">" || prev === "!" || prev === "=" || next === "=" || next === ">")
      ) {
        current += ch;
        continue;
      }
      segments.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) {
    segments.push(current.trim());
  }
  return segments;
}

/**
 * Splits an expression at top-level `+` or `-` into signed additive terms
 * (outside parentheses/braces/bars). Returns null if fewer than 2 terms.
 */
function splitTopLevelAdditiveTerms(
  normalizedExpr: string,
): { sign: 1 | -1; term: string }[] | null {
  const terms: { sign: 1 | -1; term: string }[] = [];
  let depth = 0;
  let start = 0;
  let currentSign: 1 | -1 = 1;

  for (let i = 0; i < normalizedExpr.length; i += 1) {
    const ch = normalizedExpr[i];
    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0 && (ch === "+" || ch === "-")) {
      // Ignore exponent signs like `1.05e-3` or leading unary sign
      const prev = normalizedExpr.slice(0, i).trimEnd();
      if (prev.length === 0) {
        currentSign = ch === "-" ? -1 : 1;
        start = i + 1;
        continue;
      }
      const prevChar = prev[prev.length - 1];
      if (
        prevChar === "e" ||
        prevChar === "E" ||
        prevChar === "*" ||
        prevChar === "/" ||
        prevChar === "^" ||
        prevChar === "("
      ) {
        continue;
      }
      const slice = normalizedExpr.slice(start, i).trim();
      if (slice) {
        terms.push({ sign: currentSign, term: slice });
      }
      currentSign = ch === "-" ? -1 : 1;
      start = i + 1;
    }
  }
  const last = normalizedExpr.slice(start).trim();
  if (last) {
    terms.push({ sign: currentSign, term: last });
  }
  return terms.length >= 2 ? terms : null;
}

/**
 * Strips leading prose words before a math expression in an equality segment
 * (e.g., `"Best-fit gradient m"` -> skip; `"At T_2 = 620 K"` -> skip;
 * `"(15 × 30)/(15 + 30)"` -> kept intact).
 */
function extractCandidateExpressionFromSegment(segment: string): string {
  const trimmed = segment
    .trim()
    .replace(/[.;:,]+$/g, "")
    // Strip a leading verb such as `Computes 12 / 2` or `Evaluates (0.4 × 8.31)`
    .replace(
      /^(?:computes?|calculates?|evaluates?|obtains?|finds?|uses?|applies?)\s+(?=[(\[|\d√\\-])/i,
      "",
    )
    .trim();
  return trimmed;
}

function checkSegmentPairEquality(params: {
  field: string;
  clause: string;
  lhsRaw: string;
  rhsRaw: string;
  bindings: Readonly<Record<string, number>>;
  relativeTolerance: number;
}): InlineArithmeticMismatch | null {
  const { field, clause, lhsRaw, rhsRaw, bindings, relativeTolerance } = params;

  const lhsCleaned = extractCandidateExpressionFromSegment(lhsRaw);
  const rhsCleaned = extractCandidateExpressionFromSegment(rhsRaw);
  if (!lhsCleaned || !rhsCleaned) return null;
  if (/[±]|\\pm|\\mp/.test(lhsCleaned) || /[±]|\\pm|\\mp/.test(rhsCleaned)) {
    return null;
  }

  // Case 1: Term-by-term comparison when BOTH sides are 2-term additive sums
  // (catches Audit #09: `k|q₁|/(0.2)² + k|q₂|/(0.4)² = 1.05×10³ N C⁻¹ + 1.42×10³ N C⁻¹`
  // where the sum happens to match 2.47×10³ while both intermediate terms are fabricated!).
  const lhsNormForTerms = normalizeMathExpression(
    stripEmbeddedUnitsFromExpression(lhsCleaned, false),
  );
  const rhsNormForTerms = normalizeMathExpression(
    stripEmbeddedUnitsFromExpression(rhsCleaned, false),
  );
  const lhsTerms = splitTopLevelAdditiveTerms(lhsNormForTerms);
  const rhsTerms = splitTopLevelAdditiveTerms(rhsNormForTerms);
  if (
    lhsTerms &&
    rhsTerms &&
    lhsTerms.length === 2 &&
    rhsTerms.length === 2 &&
    lhsTerms[0].sign === lhsTerms[1].sign &&
    rhsTerms[0].sign === rhsTerms[1].sign
  ) {
    const l0 = evaluateNumericExpression(lhsTerms[0].term, bindings);
    const l1 = evaluateNumericExpression(lhsTerms[1].term, bindings);
    const r0 = evaluateNumericExpression(rhsTerms[0].term, {});
    const r1 = evaluateNumericExpression(rhsTerms[1].term, {});
    if (
      l0.ok &&
      l1.ok &&
      r0.ok &&
      r1.ok &&
      (l0.hasOperatorOrFunction || l1.hasOperatorOrFunction) &&
      !r0.hasOperatorOrFunction &&
      !r1.hasOperatorOrFunction
    ) {
      const lv0 = Math.abs(l0.value);
      const lv1 = Math.abs(l1.value);
      const rv0 = Math.abs(r0.value);
      const rv1 = Math.abs(r1.value);
      const directMatch =
        valuesAgreeWithSmartRounding(lv0, rv0, r0.operands[0]?.ulp ?? 0, l0, relativeTolerance) &&
        valuesAgreeWithSmartRounding(lv1, rv1, r1.operands[0]?.ulp ?? 0, l1, relativeTolerance);
      const swappedMatch =
        valuesAgreeWithSmartRounding(lv0, rv1, r1.operands[0]?.ulp ?? 0, l0, relativeTolerance) &&
        valuesAgreeWithSmartRounding(lv1, rv0, r0.operands[0]?.ulp ?? 0, l1, relativeTolerance);
      if (!directMatch && !swappedMatch) {
        const relErr = Math.max(
          Math.abs(lv0 - rv0) / Math.max(lv0, rv0, 1e-12),
          Math.abs(lv1 - rv1) / Math.max(lv1, rv1, 1e-12),
        );
        return {
          field,
          clause,
          lhsRaw: lhsCleaned,
          rhsRaw: rhsCleaned,
          evaluatedLhs: lv0,
          expectedRhs: rv0,
          relativeError: relErr,
          message: `Inline term-by-term arithmetic mismatch in ${field}: "${lhsCleaned}" evaluates terms [${lv0.toPrecision(3)}, ${lv1.toPrecision(3)}] but text states [${rv0.toPrecision(3)}, ${rv1.toPrecision(3)}]`,
        };
      }
    }
  }

  // Case 2: Standard `expr = numericRhs` (or `expr1 = expr2` compound RHS) evaluation
  const rhsQty = parseStandaloneRhsQuantity(rhsCleaned);
  const { expr: lhsNoUnit, hadPercent, trailingUnit: lhsTrailingUnit } =
    stripLhsTrailingUnit(lhsCleaned);

  // Attempt raw evaluation first, then embedded-unit-stripped evaluation (raw and SI-scaled)
  const attempts: { evalRes: SafeEvalResult; isSiScaled: boolean }[] = [];
  const rawEval = evaluateNumericExpression(lhsNoUnit, bindings, 10);
  if (rawEval.ok) {
    attempts.push({ evalRes: rawEval, isSiScaled: false });
  } else {
    const strippedRaw = stripEmbeddedUnitsFromExpression(lhsNoUnit, false);
    const strippedRawEval = evaluateNumericExpression(strippedRaw, bindings, 10);
    if (strippedRawEval.ok) {
      attempts.push({ evalRes: strippedRawEval, isSiScaled: false });
    }
    const strippedSi = stripEmbeddedUnitsFromExpression(lhsNoUnit, true);
    if (strippedSi !== strippedRaw) {
      const strippedSiEval = evaluateNumericExpression(strippedSi, bindings, 10);
      if (strippedSiEval.ok) {
        attempts.push({ evalRes: strippedSiEval, isSiScaled: true });
      }
    }
  }

  // Also allow natural-log fallback ONLY when bare `log(` appears (never for `ln(`)
  if (/\blog\s*\(/i.test(lhsNoUnit)) {
    const natLogEval = evaluateNumericExpression(lhsNoUnit, bindings, "e");
    if (natLogEval.ok) {
      attempts.push({ evalRes: natLogEval, isSiScaled: false });
    }
  }

  const validAttempts = attempts.filter(
    (a): a is { evalRes: ArithmeticEvaluationResult; isSiScaled: boolean } =>
      a.evalRes.ok && a.evalRes.hasOperatorOrFunction,
  );
  if (validAttempts.length === 0) {
    return null;
  }

  // Also try SI-scaled embedded units if raw eval succeeded (e.g. `656 nm * 42 / 3e8`)
  if (validAttempts.length === 1 && !validAttempts[0].isSiScaled) {
    const strippedSi = stripEmbeddedUnitsFromExpression(lhsNoUnit, true);
    if (strippedSi !== lhsNoUnit) {
      const siEval = evaluateNumericExpression(strippedSi, bindings, 10);
      if (siEval.ok && siEval.hasOperatorOrFunction) {
        validAttempts.push({ evalRes: siEval, isSiScaled: true });
      }
    }
  }

  if (!rhsQty) {
    // Compound RHS expression like `(56 / 7)³ = 8³`, `(11.8 - 2)/2 = 2(9.8)(0.25)`,
    // `-60(...) = -60(0.08 + 0.06 - 0.01)`, or `(0.036/1.8) + 2(0.015/0.6) = 2.0% + 5.0%`
    const rhsNoUnit = stripLhsTrailingUnit(rhsCleaned).expr;
    const rhsEval =
      evaluateNumericExpression(rhsNoUnit, bindings, 10).ok
        ? evaluateNumericExpression(rhsNoUnit, bindings, 10)
        : evaluateNumericExpression(
            stripEmbeddedUnitsFromExpression(rhsNoUnit, false),
            bindings,
            10,
          );
    if (!rhsEval.ok) {
      return null;
    }
    for (const { evalRes } of validAttempts) {
      if (
        valuesAgreeWithSmartRounding(
          evalRes.value,
          rhsEval.value,
          0,
          evalRes,
          relativeTolerance,
        )
      ) {
        return null;
      }
    }
    const primary = validAttempts[0].evalRes;
    const relErr =
      Math.abs(primary.value - rhsEval.value) /
      Math.max(Math.abs(primary.value), Math.abs(rhsEval.value), 1e-12);
    return {
      field,
      clause,
      lhsRaw: lhsCleaned,
      rhsRaw: rhsCleaned,
      evaluatedLhs: primary.value,
      expectedRhs: rhsEval.value,
      relativeError: relErr,
      message: `Inline arithmetic mismatch in ${field}: "${lhsCleaned}" evaluates to ${primary.value.toPrecision(4)}, but text asserts "= ${rhsCleaned}" (${rhsEval.value.toPrecision(4)}, ${(relErr * 100).toFixed(1)}% error)`,
    };
  }

  for (const { evalRes } of validAttempts) {
    const lhsCandidates: number[] = [evalRes.value];
    if (lhsTrailingUnit) {
      for (const conv of parseCompoundUnitConversions(
        evalRes.value,
        lhsTrailingUnit,
      )) {
        lhsCandidates.push(conv);
      }
    }
    if (evalRes.isInverseTrig) {
      const degVal = (evalRes.value * 180) / Math.PI;
      if (rhsQty.isDegrees) {
        // Strictly degrees when RHS has `°`
        lhsCandidates.length = 0;
        lhsCandidates.push(degVal);
      } else if (!rhsQty.isRadians) {
        lhsCandidates.push(degVal);
      }
    } else if (evalRes.hasDegreeLiteral && rhsQty.isDegrees) {
      // Linear angle arithmetic like `180° - 2(79°) = 22.0°` or `360° × 0.300 = 108°`:
      // `°` converted operands to radians, so convert result back to degrees!
      lhsCandidates.push((evalRes.value * 180) / Math.PI);
    }
    if (rhsQty.isPercent && !hadPercent) {
      lhsCandidates.push(evalRes.value * 100);
    }

    for (const lv of lhsCandidates) {
      for (const rv of rhsQty.candidateValues) {
        const scale =
          Math.abs(rhsQty.rawValue) > 1e-12
            ? Math.abs(rv / rhsQty.rawValue)
            : 1;
        if (
          valuesAgreeWithSmartRounding(
            lv,
            rv,
            rhsQty.ulp * scale,
            evalRes,
            relativeTolerance,
          )
        ) {
          return null;
        }
      }
    }
  }

  // Compute primary error for reporting
  const primary = validAttempts[0].evalRes;
  const reportedLhs =
    primary.isInverseTrig && rhsQty.isDegrees
      ? (primary.value * 180) / Math.PI
      : primary.value;
  const reportedRhs = rhsQty.rawValue;
  const relErr =
    Math.abs(reportedLhs - reportedRhs) /
    Math.max(Math.abs(reportedLhs), Math.abs(reportedRhs), 1e-12);

  return {
    field,
    clause,
    lhsRaw: lhsCleaned,
    rhsRaw: rhsCleaned,
    evaluatedLhs: reportedLhs,
    expectedRhs: reportedRhs,
    relativeError: relErr,
    message: `Inline arithmetic mismatch in ${field}: "${lhsCleaned}" evaluates to ${reportedLhs.toPrecision(4)}, but text asserts "= ${rhsCleaned}" (${(relErr * 100).toFixed(1)}% error)`,
  };
}

/**
 * Extracts and verifies all explicit numeric (and optionally scenario-bound)
 * inline equalities `expr = value` inside a physics text field.
 */
export function checkInlineArithmeticInText(
  text: string,
  field: string,
  options: ArithmeticCheckOptions = {},
): InlineArithmeticMismatch[] {
  if (!text || (!text.includes("=") && !text.includes("≈"))) {
    return [];
  }
  const relativeTolerance = options.relativeTolerance ?? 0.04;
  const bindings = options.bindings ?? {};
  const mismatches: InlineArithmeticMismatch[] = [];

  const clauses = splitIntoEquationClauses(text);
  for (const clause of clauses) {
    const segments = splitEquationChain(clause);
    if (segments.length < 2) continue;

    for (let i = 0; i < segments.length - 1; i += 1) {
      const mismatch = checkSegmentPairEquality({
        field,
        clause,
        lhsRaw: segments[i],
        rhsRaw: segments[i + 1],
        bindings,
        relativeTolerance,
      });
      if (mismatch) {
        mismatches.push(mismatch);
      }
    }
  }

  return mismatches;
}

/**
 * Builds safe, unambiguous symbolic variable bindings from known scenario specs
 * so symbolic-formula-pasted-over-solver-answer bugs (e.g. Audit #09 `charge-field`,
 * Audit #29 `ib-b2-greenhouse-albedo-balance`) are caught deterministically.
 */
export function buildScenarioFormulaBindings(
  scenarioSpec: Record<string, unknown>,
  verifiedQuantities: Readonly<Record<string, unknown>>,
): Record<string, number> {
  const bindings: Record<string, number> = {};
  const kind = typeof scenarioSpec.kind === "string" ? scenarioSpec.kind : "";

  if (kind === "ib-b2-greenhouse-albedo-balance") {
    const S = scenarioSpec.solarConstantWm2;
    const alpha = scenarioSpec.albedo;
    const e = scenarioSpec.emissivity;
    const Ts = verifiedQuantities.oneLayerSurfaceTempK;
    const Ta = verifiedQuantities.oneLayerAtmosphereTempK;
    if (typeof S === "number" && Number.isFinite(S)) bindings.S = S;
    if (typeof alpha === "number" && Number.isFinite(alpha)) {
      bindings.alpha = alpha;
    }
    if (typeof e === "number" && Number.isFinite(e)) bindings.e = e;
    bindings.sigma = 5.67e-8;
    if (typeof Ts === "number" && Number.isFinite(Ts)) {
      bindings.T_s = Ts;
      bindings.Ts = Ts;
    }
    if (typeof Ta === "number" && Number.isFinite(Ta)) {
      bindings.T_a = Ta;
      bindings.Ta = Ta;
    }
  } else if (kind === "charge-field") {
    bindings.k = 8.99e9;
    const charges = scenarioSpec.chargesNC;
    if (
      Array.isArray(charges) &&
      charges.length >= 2 &&
      typeof charges[0] === "number" &&
      typeof charges[1] === "number"
    ) {
      bindings.q1 = charges[0] * 1e-9;
      bindings.q_1 = charges[0] * 1e-9;
      bindings.q2 = charges[1] * 1e-9;
      bindings.q_2 = charges[1] * 1e-9;
    }
    const sep = scenarioSpec.separationM;
    const probe = scenarioSpec.probeM;
    if (typeof sep === "number" && Number.isFinite(sep)) {
      bindings.d = sep;
    }
    if (typeof probe === "number" && Number.isFinite(probe)) {
      bindings.r1 = probe;
      bindings.r_1 = probe;
      if (typeof sep === "number" && Number.isFinite(sep)) {
        bindings.r2 = Math.abs(sep - probe);
        bindings.r_2 = Math.abs(sep - probe);
      }
    }
  }

  return bindings;
}

/**
 * Checks `workedSolution`, `parts[].workingSteps`, and `markScheme[].criterion`
 * for inline arithmetic or scenario-bound formula mismatches.
 */
export function checkCandidateInlineArithmetic(params: {
  workedSolution: string;
  parts?: readonly {
    partId: string;
    workingSteps: readonly string[];
    targetQuantityKey?: string;
  }[];
  markScheme?: readonly {
    code: string;
    criterion: string;
    partId?: string;
  }[];
  scenarioSpec?: Record<string, unknown>;
  verifiedQuantities?: Readonly<Record<string, unknown>>;
  relativeTolerance?: number;
}): InlineArithmeticMismatch[] {
  const bindings =
    params.scenarioSpec && params.verifiedQuantities
      ? buildScenarioFormulaBindings(
          params.scenarioSpec,
          params.verifiedQuantities,
        )
      : {};
  const opts: ArithmeticCheckOptions = {
    relativeTolerance: params.relativeTolerance ?? 0.04,
    bindings,
  };

  const mismatches: InlineArithmeticMismatch[] = [];

  mismatches.push(
    ...checkInlineArithmeticInText(
      params.workedSolution,
      "workedSolution",
      opts,
    ),
  );

  for (const part of params.parts ?? []) {
    for (let i = 0; i < part.workingSteps.length; i += 1) {
      mismatches.push(
        ...checkInlineArithmeticInText(
          part.workingSteps[i],
          `parts[${part.partId}].workingSteps[${i}]`,
          opts,
        ),
      );
    }
  }

  for (let i = 0; i < (params.markScheme ?? []).length; i += 1) {
    const pt = params.markScheme![i];
    mismatches.push(
      ...checkInlineArithmeticInText(
        pt.criterion,
        `markScheme[${pt.partId ? `${pt.partId}:` : ""}${pt.code || i}]`,
        opts,
      ),
    );
  }

  // Targeted check for `ib-b2-greenhouse-albedo-balance` M1 markScheme formula
  // (catches Audit #29 M1: bare-blackbody formula `[S(1 - α)/(4σ)]^(1/4)`
  // claimed for `oneLayerSurfaceTempK` without the `1 - e/2` emissivity factor).
  if (
    params.scenarioSpec?.kind === "ib-b2-greenhouse-albedo-balance" &&
    params.verifiedQuantities &&
    typeof params.verifiedQuantities.oneLayerSurfaceTempK === "number" &&
    typeof params.verifiedQuantities.bareBlackbodyTempK === "number"
  ) {
    const oneLayerT = params.verifiedQuantities.oneLayerSurfaceTempK;
    const bareT = params.verifiedQuantities.bareBlackbodyTempK;
    const relGap = Math.abs(oneLayerT - bareT) / Math.max(oneLayerT, 1);
    if (relGap > 0.04) {
      const oneLayerPartIds = new Set(
        (params.parts ?? [])
          .filter((p) => p.targetQuantityKey === "oneLayerSurfaceTempK")
          .map((p) => p.partId),
      );
      for (const pt of params.markScheme ?? []) {
        if (pt.partId && oneLayerPartIds.has(pt.partId)) {
          const formulaMatch =
            /T(?:_\{?\\text\{s\}\}?|_s|s)\s*=\s*([^.;,]+)/i.exec(pt.criterion);
          if (formulaMatch) {
            const evalFormula = evaluateNumericExpression(
              formulaMatch[1],
              bindings,
            );
            if (
              evalFormula.ok &&
              evalFormula.hasOperatorOrFunction &&
              Math.abs(evalFormula.value - oneLayerT) / oneLayerT >
                (params.relativeTolerance ?? 0.04)
            ) {
              mismatches.push({
                field: `markScheme[${pt.partId}:${pt.code}]`,
                clause: pt.criterion,
                lhsRaw: formulaMatch[1].trim(),
                rhsRaw: `${oneLayerT.toPrecision(3)} K`,
                evaluatedLhs: evalFormula.value,
                expectedRhs: oneLayerT,
                relativeError:
                  Math.abs(evalFormula.value - oneLayerT) / oneLayerT,
                message: `Mark scheme formula "${formulaMatch[1].trim()}" for part (${pt.partId}) evaluates to ${evalFormula.value.toPrecision(3)} K, contradicting oneLayerSurfaceTempK = ${oneLayerT.toPrecision(3)} K`,
              });
            }
          }
        }
      }
    }
  }

  return mismatches;
}
