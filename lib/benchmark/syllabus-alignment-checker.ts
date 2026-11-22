import {
  getCrosswalkEntry,
  getSubtopicById,
  getSyllabusCatalogue,
  getTopicById,
  SYLLABUS_IDS,
  SyllabusId,
  SyllabusLevel,
} from "@/lib/constants/syllabi";
import {
  SyllabusAlignmentCheckInput,
  SyllabusAlignmentCheckResult,
  SyllabusAlignmentIssue,
} from "@/lib/benchmark/types";

const RETIRED_IB_2016_CONCEPTS = new Set<string>([
  "capacitor-networks-energy",
  "capacitor-rc-decay",
  "thin-lenses-geometric-optics",
  "fundamental-particles-quarks-leptons",
  "cosmology-hubble-law",
]);

const RETIRED_IB_2016_SPEC_KINDS = new Set<string>([
  "parallel-plate-capacitor",
  "capacitor-network",
  "capacitor-series-parallel",
  "rc-charging",
  "rc-discharging",
  "rc-transient",
  "thin-lens",
  "converging-lens",
  "diverging-lens",
  "lens-ray-diagram",
  "optical-fiber",
  "malus-polarization",
  "transformer",
  "cosmological-redshift",
  "quark-decay",
  "feynman-diagram",
]);

const RETIRED_IB_2016_SPEC_KEYS = new Set<string>([
  "capacitanceF",
  "capacitanceUf",
  "capacitanceMf",
  "c1Uf",
  "c2Uf",
  "c3Uf",
  "focalLengthM",
  "focalLengthCm",
  "focalLengthMm",
  "objectDistanceCm",
  "imageDistanceCm",
  "hubbleConstantKmSMpc",
  "hubbleConstantSI",
  "hubbleTimeGyr",
  "redshiftZ",
  "scaleFactorRatio",
  "analyzerAngleDegrees",
  "incidentPolarization",
  "primaryTurns",
  "secondaryTurns",
  "primaryVoltageRmsV",
  "secondaryVoltageRmsV",
  "youngModulusPa",
  "youngModulusGPa",
  "tensileStressPa",
  "tensileStrain",
  "nCore",
  "nCladding",
  "numericalAperture",
  "acceptanceAngleDeg",
  "modalDispersionDelayS",
]);

const RETIRED_IB_2016_PROSE_PATTERNS: ReadonlyArray<{
  pattern: RegExp;
  label: string;
}> = [
  {
    pattern:
      /(?<![A-Za-z0-9_])[+-]?(?:\d+\.?\d*|\.\d+)\s*(?:[μunpm]?F\b|farads?\b)/,
    label: "quantitative capacitance in farads (retired IB 2016 Topic 11.3)",
  },
  {
    pattern:
      /\b(?:capacitors?|capacitance|RC\s+(?:circuit|time\s+constant|decay|charging|discharging))\b/i,
    label: "capacitors / RC circuits (retired IB 2016 Topic 11.3)",
  },
  {
    pattern:
      /\b(?:polari[sz]ation|polari[sz]ed|polari[sz]er|unpolari[sz]ed|malus'?s?\s+law|brewster'?s?\s+angle)\b|\bI\s*=\s*I_?0\s*\\?cos\^?2/i,
    label: "polarization / Malus's law (retired IB 2016 Topic 4.3)",
  },
  {
    pattern:
      /\b(?:rayleigh\s+criterion|resolvance)\b|1\.22\s*(?:\\?lambda|λ)\s*(?:\/|\\over)\s*[bDd]\b/i,
    label: "Rayleigh criterion 1.22 λ/b / resolvance (retired IB 2016 Topic 9.4)",
  },
  {
    pattern: /\b(?:thin[- ]film|soap[- ]film)\s+interference\b/i,
    label: "thin-film interference (retired IB 2016 Topic 9.3)",
  },
  {
    pattern:
      /\b(?:heisenberg|uncertainty\s+principle)\b|(?:Δ|Delta|\\Delta)\s*[xE]\s*(?:Δ|Delta|\\Delta)\s*[pt]\s*(?:>=|≥|\\ge|\\geq)|\bh\s*\/\s*\(?4\s*(?:π|pi|\\pi)\)?/i,
    label: "Heisenberg uncertainty h/(4π) (retired IB 2016 Topic 12.1)",
  },
  {
    pattern:
      /\b(?:hubble'?s?\s+(?:law|constant|time|parameter)|cosmological\s+(?:redshift|principle|constant)|cosmic\s+microwave\s+background|\bCMB\b|cepheid\s+variables?|jeans\s+(?:mass|criterion|instability)|friedmann|scale\s+factor\s+of\s+the\s+universe)\b|\bv\s*=\s*H_?0\s*d\b/i,
    label:
      "Hubble law / cosmology / Cepheids / Jeans mass (retired IB 2016 Option D; not in IB 2025 E.5)",
  },
  {
    pattern:
      /\b(?:transformers?|(?:half-wave|full-wave|bridge)\s+rectifi(?:er|cation)|diode\s+bridge|(?:root[- ]mean[- ]square|r\.?m\.?s\.?)\s+(?:voltage|current|emf|potential\s+difference|power)|(?:V|I)_?rms)\b/i,
    label: "transformers / AC RMS / rectification (retired IB 2016 Topic 11.2)",
  },
  {
    pattern:
      /\b(?:weak\s+(?:nuclear\s+)?(?:force|interaction)|quarks?|antiquarks?|hadrons?|baryons?|mesons?|gluons?|strangeness|baryon\s+number|lepton\s+number|feynman\s+diagrams?|exchange\s+particles?)\b/i,
    label:
      "weak nuclear force / quarks / hadrons / Feynman diagrams (retired IB 2016 Topic 7.3; excluded in 2025 E.3)",
  },
  {
    pattern:
      /\b(?:young'?s?\s+modulus|tensile\s+stress|tensile\s+strain|ultimate\s+tensile\s+strength|breaking\s+stress|stress[- ]strain\s+(?:graph|curve))\b/i,
    label: "Young's modulus / bulk stress-strain (absent from IB Physics 2025)",
  },
  {
    pattern: /\bbanked\s+(?:curve|road|track|turn|surface|corner|highway|bend)s?\b/i,
    label: "quantitative banked curves (excluded in IB Physics 2025 A.2, p. 35)",
  },
  {
    pattern: /\b1\s*\/\s*f\s*=\s*1\s*\/\s*[uvd]/i,
    label: "thin-lens equation 1/f = 1/u + 1/v (retired IB 2016 Option C)",
  },
  {
    pattern:
      /\b(?:converging|diverging|biconvex|biconcave|thin)\s+lens(?:es)?\b|\b(?:concave|convex|spherical)\s+mirrors?\b/i,
    label: "thin-lens / spherical-mirror geometric optics (retired IB 2016 Option C)",
  },
  {
    pattern:
      /\b(?:optical\s+fib(?:re|er)s?|step[- ]index\s+fib(?:re|er)s?|graded[- ]index\s+fib(?:re|er)s?|modal\s+dispersion|waveguide\s+dispersion|numerical\s+aperture|acceptance\s+angle)\b/i,
    label: "optical fibres / modal dispersion / acceptance angle (retired IB 2016 Option C)",
  },
  {
    pattern: /\bend\s+corrections?\b/i,
    label: "open-pipe end corrections (excluded in IB Physics 2025 C.4, p. 49)",
  },
  {
    pattern: /\bovertones?\b/i,
    label:
      'standing-wave "overtone" terminology (banned in IB Physics 2025 C.4, p. 49 — use "nth harmonic")',
  },
  {
    pattern:
      /\bfundamental\s+(?:frequency|frequencies|mode|modes|harmonic|harmonics|wavelength|wavelengths|vibration|vibrations|tone|tones|note|notes|resonance|standing\s+wave|stationary\s+wave)\b|\b(?:standing\s+wave|stationary\s+wave|pipe|string|harmonic|antinode|node)[^.?!\n]{0,80}\bfundamental\b(?!\s+(?:forces?|particles?|constants?|units?|si\s+units?|charge|laws?|principles?|quantities|quantity|interactions?|properties|property|nature|understanding|concepts?))\b/i,
    label:
      'standing-wave "fundamental" terminology (banned in IB Physics 2025 C.4, p. 49 — use "first harmonic")',
  },
  {
    pattern: /\bpaper\s*3\s+option\s+[a-e]\b/i,
    label: "legacy IB Paper 3 Option reference (eliminated in IB 2025)",
  },
];

const SHM_SPEC_KINDS = new Set<string>([
  "mass-spring-shm",
  "simple-pendulum-shm",
  "kinematic-shm",
]);

const IB_HL_ONLY_SPEC_KEYS = new Set<string>([
  // A.4 Rigid body mechanics (HL only)
  "momentOfInertiaKgM2",
  "angularImpulseNs",
  // A.5 Galilean & special relativity (HL only)
  "lorentzFactor",
  "properTimeS",
  "properLengthM",
  // B.4 Thermodynamics (HL only)
  "entropyChangeJK",
  "carnotEfficiency",
  // C.1 Simple harmonic motion (AHL: phase angle φ & quantitative energy)
  "phaseAngleRad",
  "shmPhaseAngleRad",
  "phiRad",
  "phi",
  "shmTotalEnergyJ",
  "shmPotentialEnergyJ",
  // C.3 Wave phenomena (AHL: single-slit diffraction & diffraction gratings)
  "slitWidthM",
  "linesPerMm",
  "linesPerMeter",
  "slitSpacingM",
  "gratingSpacingM",
  "firstMinimumAngleRad",
  // C.5 Doppler effect (AHL: moving source / observer sound equations)
  "sourceSpeedMs",
  "observerSpeedMs",
  "sourceMotion",
  "observerMotion",
  // D.1 Gravitational fields (AHL: V_g, escape speed, orbital speed/energy)
  "gravitationalPotentialJkg",
  "Vg",
  "v_g",
  "escapeSpeedMs",
  "v_esc",
  "orbitalSpeedMs",
  "v_orb",
  "targetOrbitRadiusM",
  // D.2 Electric & magnetic fields (AHL: V_e & equipotentials)
  "electricPotentialV",
  "Ve",
  "v_e",
  "equipotentialSpacingM",
  // D.4 Induction (HL only)
  "fluxLinkageWb",
  "inducedEmfV",
  // E.1 Structure of the atom (AHL: Bohr n, Fermi nuclear radius R_0, closest approach)
  "bohrPrincipalN",
  "bohrN",
  "maxPrincipalN",
  "bohrGroundStateEv",
  "fermiRadiusConstantM",
  "r0M",
  "r0Fm",
  "R_0",
  "closestApproachM",
  "closestApproachFm",
  "nuclearRadiusM",
  "nuclearRadiusFm",
  // E.2 Quantum physics (HL only: photoelectric, de Broglie, Compton)
  "comptonShiftM",
  "comptonShiftPm",
  "comptonAngleDeg",
  "comptonAngleRad",
  "comptonScatterAngleDeg",
  "workFunctionEv",
  "workFunctionJ",
  "stoppingPotentialV",
  "deBroglieWavelengthM",
  "deBroglieWavelengthNm",
  // E.3 Radioactive decay (AHL: exponential decay constant)
  "decayConstantPerS",
  "decayConstant",
]);

function buildAllowedFormatsByLevel(
  syllabus: SyllabusId,
): Record<string, Set<string>> {
  const cat = getSyllabusCatalogue(syllabus);
  const byLevel: Record<string, Set<string>> = {};
  for (const lvl of cat.levels) {
    byLevel[lvl] = new Set<string>();
  }
  for (const paper of cat.papers) {
    for (const lvl of paper.levels) {
      if (!byLevel[lvl]) {
        byLevel[lvl] = new Set<string>();
      }
      for (const fmt of paper.formats) {
        byLevel[lvl].add(fmt);
      }
    }
  }
  return byLevel;
}

const ALLOWED_PAPER_FORMATS: Readonly<
  Record<SyllabusId, Readonly<Record<string, ReadonlySet<string>>>>
> = {
  ib: buildAllowedFormatsByLevel("ib"),
  alevel: buildAllowedFormatsByLevel("alevel"),
  ncuk: buildAllowedFormatsByLevel("ncuk"),
};

function extractExplicitEarthGravityMentions(text: string): {
  mentions98: boolean;
  mentions981: boolean;
  mentions10: boolean;
} {
  const normalized = text.replace(/[\u2212\u2013]/g, "-");
  // Match explicit `g = 9.8`, `g ≈ 9.8`, `acceleration of free fall 9.8` etc.
  const mentions981 =
    /\bg\s*(?:=|≈)\s*9\.81(?!\d)/i.test(normalized) ||
    /\b(?:free[- ]fall|gravitational field strength|acceleration due to gravity)[^.;,\n]{0,30}\b9\.81(?!\d)/i.test(
      normalized,
    );
  const mentions98 =
    /\bg\s*(?:=|≈)\s*9\.80?(?!\d)/i.test(normalized) ||
    /\b(?:free[- ]fall|gravitational field strength|acceleration due to gravity)[^.;,\n]{0,30}\b9\.80?(?!\d)/i.test(
      normalized,
    );
  const mentions10 = /\bg\s*(?:=|≈)\s*10(?:\.0+)?\s*(?:m\s*s|N\s*kg)/i.test(
    normalized,
  );
  return { mentions98, mentions981, mentions10 };
}

function extractScenarioEarthGravity(
  spec: Record<string, unknown> | undefined,
): number | undefined {
  if (!spec) return undefined;
  const candidateKeys = [
    "gravityMs2",
    "gMs2",
    "g",
    "gravity",
    "gravitationalFieldStrength",
  ];
  for (const key of candidateKeys) {
    const val = spec[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      // Only treat values in [9.7, 10.1] as Earth standard surface gravity conventions
      // (so Mars 3.7 m s^-2 or Moon 1.6 m s^-2 planetary items are permitted).
      if (val >= 9.7 && val <= 10.1) {
        return val;
      }
    }
  }
  return undefined;
}

/**
 * Deterministically checks a question package against official SixthPhysics
 * syllabus catalogues (`IB 2025`, `UK A-Level`, `NCUK IFY`) and `crosswalk.ts`.
 */
export function checkSyllabusAlignment(
  input: SyllabusAlignmentCheckInput,
): SyllabusAlignmentCheckResult {
  const issues: SyllabusAlignmentIssue[] = [];
  const checkedSyllabiSet = new Set<SyllabusId>();

  if (!Array.isArray(input.syllabi) || input.syllabi.length === 0) {
    return {
      aligned: false,
      issues: [
        {
          code: "empty-syllabi",
          message: "Item must declare at least one syllabus tag",
        },
      ],
      checkedSyllabi: [],
    };
  }

  const conceptEntry = input.conceptId?.trim()
    ? getCrosswalkEntry(input.conceptId.trim())
    : undefined;

  if (input.conceptId !== undefined && !conceptEntry) {
    issues.push({
      code: "unknown-concept-id",
      message: `Unknown canonical conceptId "${input.conceptId}" (not in SYLLABUS_CROSSWALK)`,
    });
  }

  const studentProse = [
    input.stem ?? "",
    ...(input.parts?.map((p) => p.prompt ?? "") ?? []),
  ].join(" ");
  const fullText = [
    studentProse,
    input.workedSolution ?? "",
    ...(input.options?.map((o) => o.text ?? "") ?? []),
    ...(input.markScheme?.map((m) => m.criterion ?? "") ?? []),
  ].join(" ");

  const specKind =
    typeof input.scenarioSpec?.kind === "string"
      ? input.scenarioSpec.kind.trim().toLowerCase()
      : "";

  for (const tag of input.syllabi) {
    const sylRaw: string = String(tag.syllabus ?? "");
    if (!(SYLLABUS_IDS as readonly string[]).includes(sylRaw)) {
      issues.push({
        code: "invalid-syllabus-id",
        message: `Unsupported syllabus ID "${sylRaw}"`,
      });
      continue;
    }

    const syl: SyllabusId = sylRaw as SyllabusId;
    checkedSyllabiSet.add(syl);
    const catalogue = getSyllabusCatalogue(syl);
    const level = tag.level?.trim() ?? "";

    if (!catalogue.levels.includes(level as SyllabusLevel)) {
      issues.push({
        code: "invalid-level-for-syllabus",
        syllabus: syl,
        level,
        message: `Level "${level}" is not valid for syllabus "${syl}" (allowed: ${catalogue.levels.join(", ")})`,
      });
      continue;
    }

    // 1. Paper format & mark bounds rules
    const allowedFormatsAtLevel = ALLOWED_PAPER_FORMATS[syl][level];
    if (allowedFormatsAtLevel && !allowedFormatsAtLevel.has(input.format)) {
      issues.push({
        code: "paper-format-disallowed",
        syllabus: syl,
        level,
        message: `Format "${input.format}" is not assessed at ${syl.toUpperCase()} level "${level}"`,
      });
    }

    if (input.totalMarks !== undefined) {
      if (input.format === "mcq" && input.totalMarks !== 1) {
        issues.push({
          code: "paper-marks-out-of-bounds",
          syllabus: syl,
          level,
          message: `Single-best-answer MCQ in ${syl.toUpperCase()} Paper 1 must carry exactly 1 mark (received totalMarks=${String(input.totalMarks)})`,
        });
      } else if (
        input.format === "structured" &&
        (!Number.isInteger(input.totalMarks) ||
          input.totalMarks < 2 ||
          input.totalMarks > 20)
      ) {
        issues.push({
          code: "paper-marks-out-of-bounds",
          syllabus: syl,
          level,
          message: `Structured multipart question in ${syl.toUpperCase()} must carry an integer mark total in [2, 20] (received totalMarks=${String(input.totalMarks)})`,
        });
      }
    }

    // 2. Topic & Subtopic catalogue membership + Level leakage check
    const topicSpec = tag.topicId?.trim() ? getTopicById(tag.topicId.trim()) : undefined;
    if (!topicSpec) {
      issues.push({
        code: "unknown-topic-id",
        syllabus: syl,
        level,
        message: `Unknown topicId "${String(tag.topicId)}"`,
      });
    } else {
      if (topicSpec.syllabus !== syl) {
        issues.push({
          code: "topic-syllabus-mismatch",
          syllabus: syl,
          level,
          message: `Topic "${topicSpec.id}" belongs to syllabus "${topicSpec.syllabus}", not "${syl}"`,
        });
      }
      if (!topicSpec.levelsCovered.includes(level as SyllabusLevel)) {
        issues.push({
          code: "level-leakage",
          syllabus: syl,
          level,
          message: `Topic "${topicSpec.id}" (${topicSpec.code}: ${topicSpec.title}) is only assessed at [${topicSpec.levelsCovered.join(", ")}] and leaks higher-tier content into "${level}"`,
        });
      }
    }

    if (tag.subtopicId?.trim()) {
      const subId = tag.subtopicId.trim();
      const subSpec = getSubtopicById(subId);
      if (!subSpec) {
        issues.push({
          code: "unknown-subtopic-id",
          syllabus: syl,
          level,
          message: `Unknown subtopicId "${subId}"`,
        });
      } else {
        if (subSpec.syllabus !== syl) {
          issues.push({
            code: "topic-syllabus-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subId}" belongs to syllabus "${subSpec.syllabus}", not "${syl}"`,
          });
        }
        if (
          topicSpec &&
          !topicSpec.subtopics.some((s) => s.id === subSpec.id)
        ) {
          issues.push({
            code: "subtopic-topic-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subId}" does not belong to topic "${topicSpec.id}"`,
          });
        }
        if (!subSpec.levelsCovered.includes(level as SyllabusLevel)) {
          issues.push({
            code: "level-leakage",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" (${subSpec.code}: ${subSpec.title}) is strictly [${subSpec.levelsCovered.join(", ")}]-only and cannot appear at "${level}"`,
          });
        }
        const isCrossBoardOptionFormat =
          syl === "alevel" &&
          Boolean(subSpec.isOption || topicSpec?.isOption) &&
          (input.format === "mcq" || input.format === "structured");
        if (
          !subSpec.questionFormats.includes(input.format) &&
          !isCrossBoardOptionFormat
        ) {
          issues.push({
            code: "paper-format-disallowed",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" does not permit format "${input.format}"`,
          });
        }
        const mappingSubtopics = conceptEntry?.mappings[syl]?.subtopicIds ?? [];
        if (
          conceptEntry &&
          !subSpec.canonicalConcepts.includes(conceptEntry.conceptId) &&
          !mappingSubtopics.includes(subSpec.id)
        ) {
          issues.push({
            code: "concept-subtopic-mismatch",
            syllabus: syl,
            level,
            message: `Subtopic "${subSpec.id}" does not cover concept "${conceptEntry.conceptId}" (covers: ${subSpec.canonicalConcepts.join(", ")})`,
          });
        }
      }
    }

    // 3. Crosswalk Concept Inclusion, Retired IB 2016 Exclusions & HL/Y13 Leakage
    if (conceptEntry) {
      if (syl === "ib" && RETIRED_IB_2016_CONCEPTS.has(conceptEntry.conceptId)) {
        issues.push({
          code: "retired-ib-2016-exclusion",
          syllabus: "ib",
          level,
          message: `Concept "${conceptEntry.conceptId}" was retired in IB Physics 2025 (${conceptEntry.mappings.ib.assumptionAndSignNotes})`,
        });
      }

      const mapping = conceptEntry.mappings[syl];
      if (!mapping.included) {
        issues.push({
          code: "concept-excluded-from-syllabus",
          syllabus: syl,
          level,
          message: `Concept "${conceptEntry.conceptId}" is excluded from syllabus "${syl}": ${mapping.assumptionAndSignNotes}`,
        });
      } else {
        if (!mapping.levels.includes(level as SyllabusLevel)) {
          const isHigherTierLeak =
            (syl === "ib" && level === "SL") ||
            (syl === "alevel" && level === "Y12") ||
            (syl === "ncuk" && level === "IFY-S1");
          issues.push({
            code: isHigherTierLeak ? "level-leakage" : "concept-level-mismatch",
            syllabus: syl,
            level,
            message: `Concept "${conceptEntry.conceptId}" is restricted to [${mapping.levels.join(", ")}] in ${syl.toUpperCase()} and cannot be assigned to "${level}"`,
          });
        }
        const isCrossBoardConceptOption =
          syl === "alevel" &&
          mapping.topicIds.includes("alevel-options-9-13") &&
          (input.format === "mcq" || input.format === "structured");
        if (
          !mapping.questionFormats.includes(input.format) &&
          !isCrossBoardConceptOption
        ) {
          issues.push({
            code: "paper-format-disallowed",
            syllabus: syl,
            level,
            message: `Concept "${conceptEntry.conceptId}" does not support format "${input.format}" in ${syl.toUpperCase()}`,
          });
        }
      }
    }

    // 4. IB 2025 Retired Content & HL-into-SL Spec/Prose Guards
    if (syl === "ib") {
      if (specKind && RETIRED_IB_2016_SPEC_KINDS.has(specKind)) {
        issues.push({
          code: "retired-ib-2016-exclusion",
          syllabus: "ib",
          level,
          message: `Scenario kind "${specKind}" assesses retired IB 2016 content excluded from IB Physics 2025`,
        });
      }
      if (input.scenarioSpec) {
        for (const key of Object.keys(input.scenarioSpec)) {
          if (RETIRED_IB_2016_SPEC_KEYS.has(key)) {
            issues.push({
              code: "retired-ib-2016-exclusion",
              syllabus: "ib",
              level,
              message: `scenarioSpec parameter "${key}" assesses retired IB 2016 content excluded from IB Physics 2025`,
            });
          }
          if (
            key === "endCorrectionM" &&
            typeof input.scenarioSpec.endCorrectionM === "number" &&
            input.scenarioSpec.endCorrectionM > 0
          ) {
            issues.push({
              code: "retired-ib-2016-exclusion",
              syllabus: "ib",
              level,
              message:
                'scenarioSpec parameter "endCorrectionM" > 0 uses open-pipe end corrections excluded from IB Physics 2025 C.4',
            });
          }
          if (
            level === "SL" &&
            (IB_HL_ONLY_SPEC_KEYS.has(key) ||
              (key === "initialPhaseRad" &&
                SHM_SPEC_KINDS.has(specKind) &&
                typeof input.scenarioSpec.initialPhaseRad === "number" &&
                Math.abs(input.scenarioSpec.initialPhaseRad) > 1e-12))
          ) {
            issues.push({
              code: "level-leakage",
              syllabus: "ib",
              level: "SL",
              message: `scenarioSpec parameter "${key}" requires IB HL-only equations on an SL item`,
            });
          }
        }
      }
      for (const rule of RETIRED_IB_2016_PROSE_PATTERNS) {
        if (rule.pattern.test(studentProse)) {
          issues.push({
            code: "retired-ib-2016-exclusion",
            syllabus: "ib",
            level,
            message: `IB 2025 student question references ${rule.label}`,
          });
        }
      }
    }
  }

  // 5. Gravity Convention Check (`g = 9.8` IB 2025 vs `g = 9.81` UK A-Level / NCUK IFY)
  const specEarthG = extractScenarioEarthGravity(input.scenarioSpec);
  const proseG = extractExplicitEarthGravityMentions(fullText);
  const hasIb = checkedSyllabiSet.has("ib");
  const has981Board =
    checkedSyllabiSet.has("alevel") || checkedSyllabiSet.has("ncuk");

  if (hasIb && has981Board) {
    if (
      specEarthG !== undefined ||
      proseG.mentions98 ||
      proseG.mentions981 ||
      proseG.mentions10
    ) {
      issues.push({
        code: "gravity-convention-mismatch",
        message:
          "Earth-gravity item cannot simultaneously tag IB (g = 9.8 m s^-2) and UK A-Level/NCUK (g = 9.81 m s^-2)",
      });
    }
  } else if (hasIb) {
    if (specEarthG !== undefined && Math.abs(specEarthG - 9.8) > 1e-6) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: "ib",
        message: `IB Physics 2025 Data Booklet specifies g = 9.8 m s^-2, but scenarioSpec sets g = ${String(specEarthG)}`,
      });
    }
    if (proseG.mentions981 || proseG.mentions10) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: "ib",
        message:
          "IB Physics 2025 question prose/solution states non-IB gravity convention (g = 9.81 or g = 10 instead of g = 9.8 m s^-2)",
      });
    }
  } else if (has981Board) {
    const targetSyl: SyllabusId = checkedSyllabiSet.has("alevel")
      ? "alevel"
      : "ncuk";
    if (specEarthG !== undefined && Math.abs(specEarthG - 9.81) > 1e-6) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message: `UK A-Level / NCUK IFY Data Booklet specifies g = 9.81 m s^-2, but scenarioSpec sets g = ${String(specEarthG)}`,
      });
    }
    if (proseG.mentions98 || proseG.mentions10) {
      issues.push({
        code: "gravity-convention-mismatch",
        syllabus: targetSyl,
        message:
          "UK A-Level / NCUK IFY question prose/solution states g = 9.8 or g = 10 instead of Booklet value g = 9.81 m s^-2",
      });
    }
  }

  return {
    aligned: issues.length === 0,
    issues,
    checkedSyllabi: [...checkedSyllabiSet],
  };
}
