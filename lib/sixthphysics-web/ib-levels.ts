import { IB_PHYSICS_SYLLABUS } from "@/lib/constants/syllabi/ib-physics";
import type {
  PublicBankItem,
  PublicQuestionIndexRow,
  SyllabusTag,
} from "./types";

export const IB_HL_ONLY_SUBTOPIC_IDS: readonly string[] = [
  "ib-a4-rigid-body-mechanics",
  "ib-a5-galilean-special-relativity",
  "ib-b4-thermodynamics",
  "ib-d4-induction",
  "ib-e2-quantum-physics",
] as const;

const IB_HL_ONLY_SUBTOPIC_SET = new Set<string>(IB_HL_ONLY_SUBTOPIC_IDS);

/**
 * The 11 official IB Physics 2025 pure-SL subtopics with ZERO Additional Higher
 * Level (AHL) extensions (`physics-guide-2025.txt`). Any non-excluded item in
 * these subtopics is examined at BOTH SL and HL (even if older v1/v2 shards
 * used `level: "HL"` as a difficulty proxy).
 */
export const IB_SL_ONLY_SUBTOPIC_IDS: readonly string[] = [
  "ib-a1-kinematics",
  "ib-a3-work-energy-power",
  "ib-b1-thermal-energy-transfers",
  "ib-b2-greenhouse-effect",
  "ib-b3-gas-laws",
  "ib-b5-current-circuits",
  "ib-c2-wave-model",
  "ib-c4-standing-waves-resonance",
  "ib-d3-motion-em-fields",
  "ib-e4-fission",
  "ib-e5-fusion-stars",
] as const;

const IB_SL_ONLY_SUBTOPIC_SET = new Set<string>(IB_SL_ONLY_SUBTOPIC_IDS);

/**
 * Retired IB 2016 topics & explicit IB Physics 2025 Guide exclusions whose
 * template archetypes must never appear in the live IB public web bank or
 * official IB 2025 mock/PDF papers (including locked held-out val/test shards,
 * filtered non-destructively at compile/client time without mutating locked
 * evaluation artifacts).
 */
export const IB_EXCLUDED_2016_ARCHETYPES: ReadonlySet<string> = new Set([
  "cosmological-redshift-hubble-expansion",
  "standing-string-tension-linear-density",
  "planetary-exterior-interior-field",
  "step-index-fiber-modal-dispersion-pulse-delay",
  "step-index-fiber-acceptance-angle-aperture",
  "banked-curve-design-and-friction",
  "isobaric-isochoric-open-first-law",
  "al-as-strong-nuclear-force",
]);

/**
 * Alias of excluded 2016 ghost families/archetypes (supports matching either
 * bare templateArchetype or full `conceptId::templateArchetype` familyGroupKey).
 */
export const IB_EXCLUDED_2016_GHOST_FAMILIES: ReadonlySet<string> = new Set([
  ...IB_EXCLUDED_2016_ARCHETYPES,
  "cosmology-hubble-law::cosmological-redshift-hubble-expansion",
  "standing-waves-harmonics::standing-string-tension-linear-density",
  "gravitational-force-field::planetary-exterior-interior-field",
  "refraction-snell-tir::step-index-fiber-modal-dispersion-pulse-delay",
  "refraction-snell-tir::step-index-fiber-acceptance-angle-aperture",
  "uniform-circular-motion::banked-curve-design-and-friction",
  "ideal-gas-pv-cycles::isobaric-isochoric-open-first-law",
  "fundamental-particles-quarks-leptons::al-as-strong-nuclear-force",
]);

/**
 * Specific item IDs explicitly excluded from the IB 2025 bank (e.g. AQA 3.2.1
 * hadron/lepton classification items outside the IB 2025 Guide).
 */
export const IB_EXCLUDED_2016_ITEM_IDS: ReadonlySet<string> = new Set([
  "sp-v3-al-as-snf-hadron-scope",
  "sp-v3-al-as-snf-short-probe-struct",
]);

/**
 * Archetypes that must always resolve strictly to HL-only (`["HL"]`) for IB
 * Physics 2025 so SL filters and SL official mocks never receive AHL content
 * (e.g. D.1 HL `v_orbital = √(GM/r)` items in locked `val` and HL Tools
 * logarithmic linearization).
 */
export const IB_HL_ONLY_ARCHETYPES: ReadonlySet<string> = new Set([
  "circular-orbit-velocity-and-kepler",
  "al-prac-log-linearization-power",
  "al-prac-log-linearization-exp",
  "doppler-moving-source-acoustic-shift",
  "doppler-moving-observer-relative-motion",
]);

const IB_SUBTOPIC_LEVELS = new Map<string, readonly string[]>();

for (const topic of IB_PHYSICS_SYLLABUS.topics) {
  for (const subtopic of topic.subtopics) {
    IB_SUBTOPIC_LEVELS.set(subtopic.id, [...subtopic.levelsCovered]);
  }
}

export function normalizeIbToken(level: string): string {
  const trimmed = level.trim().toUpperCase();
  if (trimmed === "STANDARD" || trimmed === "STANDARD LEVEL") return "SL";
  if (trimmed === "HIGHER" || trimmed === "HIGHER LEVEL" || trimmed === "AHL") {
    return "HL";
  }
  return trimmed;
}

export function extractIbArchetypeFromFamilyKey(
  familyGroupKey?: string,
): string {
  if (!familyGroupKey) return "";
  const normalized = familyGroupKey.trim().toLowerCase();
  const sepIdx = normalized.lastIndexOf("::");
  return sepIdx >= 0 ? normalized.slice(sepIdx + 2) : normalized;
}

export interface IbInspectableItem {
  id?: string;
  syllabi?: readonly SyllabusTag[];
  format?: string;
  visualFamily?: string;
  chunkKey?: string;
  conceptId?: string;
  familyGroupKey?: string;
  questionStyle?: string;
  stem?: string;
  workedSolution?: string;
  options?: ReadonlyArray<{
    text?: string;
    distractorRationale?: string;
  }>;
  parts?: ReadonlyArray<{
    prompt?: string;
    expectedAnswer?: string;
    workingSteps?: readonly string[];
  }>;
  scenarioSpec?: Record<string, unknown>;
  verifiedQuantities?: Record<string, unknown>;
  provenance?: {
    templateArchetype?: string;
    conceptId?: string;
  };
}

function resolveItemArchetype(item: IbInspectableItem): string {
  if (item.provenance?.templateArchetype) {
    return item.provenance.templateArchetype.trim().toLowerCase();
  }
  return extractIbArchetypeFromFamilyKey(item.familyGroupKey);
}

function getPositiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function getNonZeroNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value !== 0
    ? value
    : undefined;
}

/**
 * Detects C.4 standing-wave pipe items that apply non-zero end corrections
 * (explicitly excluded by IB Physics 2025 Guide p. 49: "End corrections for
 * open pipes are not required.").
 */
export function hasNonZeroPipeEndCorrection(item: IbInspectableItem): boolean {
  const archetype = resolveItemArchetype(item);
  if (
    archetype !== "standing-open-pipe-harmonics" &&
    archetype !== "standing-closed-pipe-odd-harmonics"
  ) {
    return false;
  }

  const specEc =
    getPositiveNumber(item.scenarioSpec?.endCorrectionM) ??
    getPositiveNumber(item.scenarioSpec?.endCorrection) ??
    getPositiveNumber(item.verifiedQuantities?.endCorrectionM);
  if (specEc !== undefined) {
    return true;
  }

  // If numeric spec explicitly confirms zero end correction, trust it
  if (
    item.scenarioSpec &&
    ("endCorrectionM" in item.scenarioSpec ||
      "endCorrection" in item.scenarioSpec)
  ) {
    return false;
  }
  if (
    item.verifiedQuantities &&
    "endCorrectionM" in item.verifiedQuantities
  ) {
    return false;
  }

  const combined = [
    item.stem ?? "",
    item.workedSolution ?? "",
    ...(item.parts ?? []).flatMap((p) => [
      p.prompt ?? "",
      ...(p.workingSteps ?? []),
    ]),
  ].join(" ");
  if (!combined.trim()) {
    return false;
  }

  const explicitlyNeglected =
    /\b(?:neglect(?:ing|ed)?|ignor(?:e|ing|ed))\s+(?:any\s+)?end[- ]corrections?\b|\b(?:negligible|zero)\s+end[- ]corrections?\b|\bend[- ]corrections?\s+(?:(?:are|is)\s+)?(?:neglected|negligible|zero|ignored)\b/i.test(
      combined,
    );
  if (explicitlyNeglected) {
    return false;
  }

  return (
    /\bend[- ]correction\b/i.test(combined) ||
    /\bL_eff\s*=\s*L\s*\+\s*2?e\b/i.test(combined)
  );
}

/**
 * Detects C.5 acoustic Doppler items where BOTH source and observer are moving
 * simultaneously (explicitly excluded by IB Physics 2025 Guide p. 50:
 * "Problems will not include situations where both source and observer are moving.").
 */
export function hasBothMovingDoppler(item: IbInspectableItem): boolean {
  const archetype = resolveItemArchetype(item);
  if (archetype !== "doppler-moving-observer-relative-motion") {
    return false;
  }

  const specUs =
    getNonZeroNumber(item.scenarioSpec?.sourceSpeedMs) ??
    getNonZeroNumber(item.verifiedQuantities?.sourceSpeedMs);
  const specUo =
    getNonZeroNumber(item.scenarioSpec?.observerSpeedMs) ??
    getNonZeroNumber(item.verifiedQuantities?.observerSpeedMs);
  if (specUs !== undefined && specUo !== undefined) {
    return true;
  }

  if (
    item.scenarioSpec &&
    "sourceSpeedMs" in item.scenarioSpec &&
    "observerSpeedMs" in item.scenarioSpec
  ) {
    return false;
  }

  const combined = [
    item.workedSolution ?? "",
    ...(item.parts ?? []).flatMap((p) => [
      p.prompt ?? "",
      ...(p.workingSteps ?? []),
    ]),
  ].join(" ");
  if (!combined.trim()) {
    return false;
  }

  const hasBothVarsInSolution =
    /\bv_s\b/.test(combined) && /\bv_o\b/.test(combined);
  if (hasBothVarsInSolution) {
    return true;
  }

  const stem = item.stem ?? "";
  if (
    stem &&
    !/\b(?:stationary|fixed)\b/i.test(stem) &&
    /\bmoves?\s+(?:towards|away\s+from)\s+the\s+observer\s+at\s+\d/i.test(stem)
  ) {
    return true;
  }

  return false;
}

const IB_RETIRED_PARTICLE_CLASSIFICATION_RE =
  /\b(?:hadrons?|leptons?|quarks?|baryons?|mesons?)\b/i;

const IB_A2_2D_COLLISION_PROSE_RE =
  /\b(?:2D|two[- ]dimensional|glancing|oblique\s+collision|perpendicular\s+(?:paths?|directions?|velocit)|x-?component\s+of\s+momentum|y-?component\s+of\s+momentum|momentum\s+(?:components?|in\s+two\s+dimensions)|collision\s+at\s+(?:an\s+angle|right\s+angles)|deflected\s+at\s+\d)/i;

function collectInspectableProse(item: IbInspectableItem): string {
  return [
    item.stem ?? "",
    item.workedSolution ?? "",
    ...(item.options ?? []).flatMap((o) => [
      o.text ?? "",
      o.distractorRationale ?? "",
    ]),
    ...(item.parts ?? []).flatMap((p) => [
      p.prompt ?? "",
      p.expectedAnswer ?? "",
      ...(p.workingSteps ?? []),
    ]),
  ].join(" ");
}

/**
 * Detects AQA 3.2.1 / retired 2016 particle classification (hadron/lepton/quark
 * taxonomy) that is outside IB Physics 2025 (`physics-guide-2025.txt`).
 * Preserves valid IB HL A.5 relativity problems mentioning cosmic-ray muons,
 * pions, or kaons in time-dilation/length-contraction contexts.
 */
export function hasRetiredIbParticleClassification(
  item: IbInspectableItem,
): boolean {
  if (item.id && IB_EXCLUDED_2016_ITEM_IDS.has(item.id)) {
    return true;
  }
  const conceptId = (
    item.conceptId ??
    item.provenance?.conceptId ??
    ""
  ).trim().toLowerCase();
  if (conceptId === "fundamental-particles-quarks-leptons") {
    return true;
  }
  const prose = collectInspectableProse(item);
  if (!prose.trim()) {
    return false;
  }
  return IB_RETIRED_PARTICLE_CLASSIFICATION_RE.test(prose);
}

/**
 * Detects IB Physics 2025 A.2 AHL-only quantitative 2D collisions/explosions
 * (`physics-guide-2025.txt` p. 35) so 1D SL-core A.2 items promote cleanly to
 * `["SL", "HL"]` while 2D collisions remain strictly `["HL"]`.
 */
export function isIbA2TwoDimensionalCollision(
  item?: IbInspectableItem,
): boolean {
  if (!item) return false;
  const archetype = resolveItemArchetype(item);
  if (archetype === "al-xb-2d-momentum-p2-over-2m") {
    return true;
  }
  const prose = collectInspectableProse(item);
  if (!prose.trim()) {
    return false;
  }
  return IB_A2_2D_COLLISION_PROSE_RE.test(prose);
}

/**
 * Returns `true` if `item` belongs to a retired IB 2016 topic or explicit 2025
 * Guide exclusion and must be excluded from the live IB public bank and
 * official IB 2025 mocks (without mutating locked `val`/`test` evaluation files).
 */
export function isExcludedFromIbPublicBank(
  item: IbInspectableItem,
): boolean {
  const normalizedFamily = (item.familyGroupKey ?? "").trim().toLowerCase();
  const archetype = resolveItemArchetype(item);

  if (
    (normalizedFamily && IB_EXCLUDED_2016_GHOST_FAMILIES.has(normalizedFamily)) ||
    (archetype && IB_EXCLUDED_2016_ARCHETYPES.has(archetype))
  ) {
    return true;
  }

  if (hasRetiredIbParticleClassification(item)) {
    return true;
  }

  if (hasNonZeroPipeEndCorrection(item)) {
    return true;
  }

  if (hasBothMovingDoppler(item)) {
    return true;
  }

  return false;
}

function isSyllabusTag(
  input: SyllabusTag | IbInspectableItem,
): input is SyllabusTag {
  return "syllabus" in input && typeof input.syllabus === "string";
}

function itemHasHlOnlyArchetype(item?: IbInspectableItem): boolean {
  if (!item) return false;
  const archetype = resolveItemArchetype(item);
  if (archetype && IB_HL_ONLY_ARCHETYPES.has(archetype)) {
    return true;
  }
  return false;
}

function resolveSingleIbTagLevels(
  tag: SyllabusTag,
  item?: IbInspectableItem,
): ReadonlySet<string> {
  const normalizedTagLevel = normalizeIbToken(tag.level);

  if (tag.syllabus !== "ib") {
    return new Set<string>(normalizedTagLevel ? [normalizedTagLevel] : []);
  }

  if (item && isExcludedFromIbPublicBank(item)) {
    return new Set<string>();
  }

  // Hard SL guard 1: IB's 5 strictly HL-only subtopics (A.4, A.5, B.4, D.4, E.2)
  if (tag.subtopicId && IB_HL_ONLY_SUBTOPIC_SET.has(tag.subtopicId)) {
    return new Set<string>(["HL"]);
  }

  // Hard SL guard 2: AHL-only archetypes (e.g. D.1 v_orbital, HL log linearization, HL Doppler)
  if (itemHasHlOnlyArchetype(item)) {
    return new Set<string>(["HL"]);
  }

  // Catalogue check: if subtopic itself only covers HL
  if (tag.subtopicId) {
    const subLevels = IB_SUBTOPIC_LEVELS.get(tag.subtopicId);
    if (subLevels && subLevels.length === 1 && subLevels[0] === "HL") {
      return new Set<string>(["HL"]);
    }
  }

  // Pure-SL subtopics (11 subtopics with 0 AHL extensions in IB Physics 2025):
  // always covered in BOTH SL and HL even when older v1/v2 shards used "HL" as
  // a difficulty proxy.
  if (tag.subtopicId && IB_SL_ONLY_SUBTOPIC_SET.has(tag.subtopicId)) {
    return new Set<string>(["SL", "HL"]);
  }

  // A.2 Forces and momentum: quantitative 2D collisions/explosions are the ONLY
  // AHL extension (`physics-guide-2025.txt` p. 35); all 1D SL-core A.2 items
  // belong to BOTH SL and HL.
  if (tag.subtopicId === "ib-a2-forces-momentum") {
    if (isIbA2TwoDimensionalCollision(item)) {
      return new Set<string>(["HL"]);
    }
    return new Set<string>(["SL", "HL"]);
  }

  // Cumulative IB HL rule: SL-core content is examined in BOTH SL and HL!
  if (normalizedTagLevel === "SL") {
    return new Set<string>(["SL", "HL"]);
  }

  if (normalizedTagLevel === "HL") {
    return new Set<string>(["HL"]);
  }

  return new Set<string>(normalizedTagLevel ? [normalizedTagLevel] : ["SL", "HL"]);
}

/**
 * Resolves the authoritative set of IB Physics 2025 level tokens (`"SL"`, `"HL"`)
 * for either a single `SyllabusTag` (optionally paired with its owning item) or
 * a full `PublicQuestionIndexRow` / `PublicBankItem`.
 *
 * - SL-core items resolve to `{"SL", "HL"}` (cumulative HL so HL students see
 *   ALL SL core + HL items, including `E.4 Fission` and `E.5 Fusion and stars`).
 * - HL-only subtopics (`A.4, A.5, B.4, D.4, E.2`), HL-only archetypes (such as
 *   `circular-orbit-velocity-and-kepler` `v_orbital = √(GM/r)`), and explicit
 *   AHL-tagged items resolve strictly to `{"HL"}`.
 * - Retired 2016 ghost items resolve to an empty set for IB.
 *
 * Backing both `client-loader.ts` and `compile-public-bank.ts` with this single
 * resolver guarantees sidebar `countsByLevel` badges stay in exact lockstep
 * with client-side filtering.
 */
export function resolveEffectiveIbLevels(
  input: SyllabusTag | IbInspectableItem,
  contextItem?: IbInspectableItem,
): ReadonlySet<string> {
  if (isSyllabusTag(input)) {
    return resolveSingleIbTagLevels(input, contextItem);
  }

  if (isExcludedFromIbPublicBank(input)) {
    return new Set<string>();
  }

  const ibTags = (input.syllabi ?? []).filter((tag) => tag.syllabus === "ib");
  if (ibTags.length === 0) {
    return new Set<string>();
  }

  const combined = new Set<string>();
  for (const tag of ibTags) {
    for (const lvl of resolveSingleIbTagLevels(tag, input)) {
      combined.add(lvl);
    }
  }
  return combined;
}

/**
 * Returns the IB tier label for an item or tag (`"SL"` if SL-core covered in
 * both SL & HL, `"HL"` if HL-only, or `null` if not an active IB item).
 */
export function resolveIbTier(
  input: SyllabusTag | IbInspectableItem,
  contextItem?: IbInspectableItem,
): "SL" | "HL" | null {
  const levels = resolveEffectiveIbLevels(input, contextItem);
  if (levels.has("SL")) return "SL";
  if (levels.has("HL")) return "HL";
  return null;
}

const IB_PAPER1B_FAMILY_HINT_RE =
  /paper1b|experiment|error[-_]?bar|worst[-_]?fit|uncertaint|lineariz|false[-_]?origin|gradient|micrometer|vernier|calorimetr|internal-resistance-experiment|data[-_]?based|si-base|fermi|iterative-rate/i;

/**
 * High-priority IB Paper 1B experimental/data-based indicator (Tools 1–3,
 * explicit `experimental` questionStyle, error bars, worst-fit gradients,
 * uncertainties, log/algebraic linearization, or practical apparatus).
 */
export function isStrongIbPaper1bRow(
  item: Pick<
    PublicQuestionIndexRow,
    "syllabi" | "format" | "familyGroupKey" | "questionStyle" | "visualFamily" | "chunkKey"
  > &
    Partial<Pick<PublicBankItem, "stem" | "workedSolution">>,
): boolean {
  if (item.format !== "structured") return false;
  if (isExcludedFromIbPublicBank(item)) return false;

  const hasIbTag = item.syllabi.some((tag) => tag.syllabus === "ib");
  if (!hasIbTag) return false;

  if (item.questionStyle?.toLowerCase() === "experimental") {
    return true;
  }
  if (
    item.syllabi.some(
      (tag) =>
        tag.syllabus === "ib" &&
        (tag.topicId === "ib-tools" ||
          tag.subtopicId === "ib-tools-measurement-uncertainties"),
    )
  ) {
    return true;
  }
  return IB_PAPER1B_FAMILY_HINT_RE.test(item.familyGroupKey);
}

/**
 * Returns `true` if `item` is eligible for IB Physics 2025 **Paper 1B**
 * (Data-Based and Experimental Questions): must be a non-excluded IB
 * structured item testing Tools/uncertainties/error bars/experimental design,
 * or graphical data analysis (`chunkKey === "graphs"` / `cartesian_plot`).
 */
export function isIbPaper1bEligible(
  item: Pick<
    PublicQuestionIndexRow,
    "syllabi" | "format" | "familyGroupKey" | "questionStyle" | "visualFamily" | "chunkKey"
  > &
    Partial<Pick<PublicBankItem, "stem" | "workedSolution">>,
): boolean {
  if (item.format !== "structured") return false;
  if (isExcludedFromIbPublicBank(item)) return false;

  const hasIbTag = item.syllabi.some((tag) => tag.syllabus === "ib");
  if (!hasIbTag) return false;

  if (isStrongIbPaper1bRow(item)) {
    return true;
  }

  return (
    item.chunkKey === "graphs" ||
    item.visualFamily === "graphs" ||
    item.visualFamily === "cartesian_plot"
  );
}
