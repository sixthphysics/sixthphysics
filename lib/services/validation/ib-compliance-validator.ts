/**
 * IB Physics 2025 curriculum compliance validation for generated questions
 * Aligned to the official IBO Physics Guide (First assessment May 2025)
 */

import {
  RefinedQuestion,
  ComplianceValidationResult,
  ValidationError,
  ValidationWarning,
  IBPhysicsSubtopic,
  QuestionDifficulty,
} from '../../types/question-generation';
import {
  HL_ONLY_SUBTOPICS,
  TOPIC_CONTEXTS,
  TOPIC_DISPLAY_NAMES,
} from '../../constants/ib-physics-topics';

/**
 * The 15 official IB Physics 2025 examination command terms grouped by
 * Assessment Objective (IB Physics Guide, First assessment 2025, pp. 76–77).
 * Note: AO1, AO2, and AO3 command terms are assessed on BOTH SL and HL papers.
 */
export const IB_2025_COMMAND_TERMS_BY_AO = {
  AO1: ['draw', 'state'],
  AO2: ['annotate', 'calculate', 'describe', 'estimate', 'outline'],
  AO3: [
    'analyse',
    'determine',
    'discuss',
    'explain',
    'predict',
    'show',
    'sketch',
    'suggest',
  ],
} as const;

export const IB_2025_COMMAND_TERMS: readonly string[] = [
  ...IB_2025_COMMAND_TERMS_BY_AO.AO1,
  ...IB_2025_COMMAND_TERMS_BY_AO.AO2,
  ...IB_2025_COMMAND_TERMS_BY_AO.AO3,
];

const IB_2025_COMMAND_TERM_REGEX = new RegExp(
  `\\b(?:${IB_2025_COMMAND_TERMS.join('|')})\\b`,
  'i'
);

/**
 * Words that carry no topic signal: ordinary function words plus the
 * boilerplate that every `TOPIC_CONTEXTS` entry is written with.
 */
const TOPIC_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'could',
  'should',
  'as',
  'into',
  'its',
  'it',
  'this',
  'that',
  'these',
  'those',
  'their',
  'between',
  'more',
  'most',
  'than',
  'then',
  'when',
  'where',
  'which',
  'while',
  'also',
  'such',
  'from',
  'not',
  'only',
  // Instruction boilerplate used to describe topics.
  'focus',
  'include',
  'including',
  'cover',
  'advanced',
  'based',
]);

/**
 * How many distinct topic concepts a question is expected to engage before it
 * counts as fully relevant. Short questions legitimately touch only one or two
 * concepts, so requiring coverage of the whole topic would be unrealistic.
 */
const CONCEPTS_FOR_FULL_RELEVANCE = 2;

const HL_ONLY_TOPIC_SET = new Set<IBPhysicsSubtopic>(HL_ONLY_SUBTOPICS);

/**
 * Patterns detecting genuine IB Physics 2025 AHL (Additional Higher Level)
 * content within dual-level subtopics (C.1, C.3, C.5, D.1, D.2, E.1, E.3, A.2 2D).
 * Unlike AO3 command terms (which appear at both SL and HL), these physics
 * concepts are explicitly HL-only in the 2025 Physics Guide.
 */
const AHL_CONTENT_PATTERNS: ReadonlyArray<{
  topics: readonly IBPhysicsSubtopic[];
  pattern: RegExp;
}> = [
  {
    topics: [IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION],
    pattern:
      /\b(?:phase\s+angle|total\s+shm\s+energy|x_?0\s*sin|x_?0\s*cos)\b|ω\s*t\s*\+\s*[ϕφ]/i,
  },
  {
    topics: [IBPhysicsSubtopic.WAVE_PHENOMENA],
    pattern:
      /\b(?:single[- ]slit\s+diffraction|diffraction\s+grating|multiple[- ]slit|n\s*λ\s*=\s*d\s*sin|θ\s*=\s*λ\s*\/\s*b)\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.DOPPLER_EFFECT],
    pattern:
      /\b(?:moving\s+source|moving\s+observer)\b[^.?!\n]{0,60}\b(?:sound|acoustic|siren|whistle|horn|train|ambulance)\b|\bu_[so]\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.GRAVITATIONAL_FIELDS],
    pattern:
      /\b(?:gravitational\s+potential(?!\s+energy\s+near)|equipotential|escape\s+(?:speed|velocity)|viscous\s+drag\s+on\s+(?:a\s+)?satellite|V_?g\s*=)\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS],
    pattern: /\b(?:electric\s+potential|equipotential|V_?e\s*=)\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.STRUCTURE_ATOM],
    pattern:
      /\b(?:bohr\s+model|quantiz(?:ed|ation)\s+angular\s+momentum|distance\s+of\s+closest\s+approach|nuclear\s+radius|fermi\s+radius|R\s*=\s*R_?0\s*A)\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.RADIOACTIVE_DECAY],
    pattern:
      /\b(?:decay\s+constant|N\s*=\s*N_?0\s*e|discrete\s+nuclear\s+energy\s+levels|continuous\s+(?:beta|β)\s+spectrum)\b/i,
  },
  {
    topics: [IBPhysicsSubtopic.FORCES_MOMENTUM],
    pattern: /\b(?:2d|two[- ]dimensional)\s+(?:collision|explosion|momentum)\b/i,
  },
];

interface ComplianceExclusionRule {
  readonly pattern: RegExp;
  readonly label: string;
}

/**
 * Explicit IB Physics 2025 exclusions covering retired 2016 syllabus topics,
 * eliminated 2016 Option Topics (Paper 3), and explicit 2025 Guide guidance
 * exclusions (pp. 35, 49, 50, 57, 59).
 */
const RETIRED_2016_AND_EXCLUDED_PATTERNS: readonly ComplianceExclusionRule[] = [
  {
    pattern:
      /(?<![A-Za-z0-9_])[+-]?(?:\d+\.?\d*|\.\d+)\s*(?:[μunpm]?F\b|farads?\b)|\b(?:capacitors?|capacitance|RC\s+(?:circuit|time\s+constant|decay|charging|discharging))\b/i,
    label: 'capacitors / RC circuits (retired IB 2016 Topic 11.3)',
  },
  {
    pattern:
      /\b(?:polari[sz]ation|polari[sz]ed|polari[sz]er|unpolari[sz]ed|malus'?s?\s+law|brewster'?s?\s+angle)\b|\bI\s*=\s*I_?0\s*\\?cos\^?2/i,
    label: "polarization / Malus's law (retired IB 2016 Topic 4.3)",
  },
  {
    pattern:
      /\b(?:heisenberg|uncertainty\s+principle)\b|(?:Δ|Delta|\\Delta)\s*[xE]\s*(?:Δ|Delta|\\Delta)\s*[pt]\s*(?:>=|≥|\\ge|\\geq)|\bh\s*\/\s*\(?4\s*(?:π|pi|\\pi)\)?/i,
    label: 'Heisenberg uncertainty principle (retired IB 2016 Topic 12.1)',
  },
  {
    pattern:
      /\b(?:hubble'?s?\s+(?:law|constant|time|parameter)|cosmological\s+(?:redshift|principle|constant)|cosmic\s+microwave\s+background|\bCMB\b|cepheid\s+variables?|jeans\s+(?:mass|criterion|instability)|friedmann|scale\s+factor\s+of\s+the\s+universe)\b|\bv\s*=\s*H_?0\s*d\b/i,
    label:
      'Hubble law / cosmology / Cepheid variables / Jeans criterion (retired IB 2016 Option D; not in 2025 E.5)',
  },
  {
    pattern:
      /\b(?:transformers?|(?:half-wave|full-wave|bridge)\s+rectifi(?:er|cation)|diode\s+bridge|(?:root[- ]mean[- ]square|r\.?m\.?s\.?)\s+(?:voltage|current|emf|potential\s+difference|power)|(?:V|I)_?rms)\b/i,
    label: 'transformers / AC RMS / rectification (retired IB 2016 Topic 11.2)',
  },
  {
    pattern:
      /\b(?:rayleigh\s+criterion|resolvance)\b|1\.22\s*(?:\\?lambda|λ)\s*(?:\/|\\over)\s*[bDd]\b/i,
    label: 'Rayleigh criterion 1.22 λ/b / resolvance (retired IB 2016 Topic 9.4)',
  },
  {
    pattern: /\b(?:thin[- ]film|soap[- ]film)\s+interference\b/i,
    label: 'thin-film interference (retired IB 2016 Topic 9.3)',
  },
  {
    pattern:
      /\b(?:weak\s+(?:nuclear\s+)?(?:force|interaction)|quarks?|antiquarks?|hadrons?|baryons?|mesons?|gluons?|strangeness|baryon\s+number|lepton\s+number|feynman\s+diagrams?|exchange\s+particles?)\b/i,
    label:
      'weak nuclear force / quarks / hadrons / Feynman diagrams (retired IB 2016 Topic 7.3; excluded in 2025 E.3)',
  },
  {
    pattern:
      /\b(?:young'?s?\s+modulus|tensile\s+stress|tensile\s+strain|ultimate\s+tensile\s+strength|breaking\s+stress|stress[- ]strain\s+(?:graph|curve))\b/i,
    label: "Young's modulus / bulk stress-strain (not in IB Physics 2025)",
  },
  {
    pattern:
      /\b(?:optical\s+fib(?:re|er)s?|step[- ]index\s+fib(?:re|er)s?|graded[- ]index\s+fib(?:re|er)s?|modal\s+dispersion|waveguide\s+dispersion|numerical\s+aperture|acceptance\s+angle|(?:converging|diverging|biconvex|biconcave|thin)\s+lens(?:es)?|(?:concave|convex|spherical)\s+mirrors?)\b|\b1\s*\/\s*f\s*=\s*1\s*\/\s*[uvd]/i,
    label:
      'optical fibres / thin lenses / spherical mirrors (retired IB 2016 Option C)',
  },
  {
    pattern:
      /\bbanked\s+(?:curve|road|track|turn|surface|corner|highway|bend)s?\b|\bcurve\b[^.?!\n]{0,60}\bbanked\s+at\b|\bfrictionless\s+banking\s+speed\b/i,
    label:
      'quantitative banked curves / surfaces (explicitly excluded in IB Physics 2025 A.2, p. 35)',
  },
  {
    pattern: /\bend\s+corrections?\b/i,
    label:
      'open-pipe end corrections (explicitly excluded in IB Physics 2025 C.4, p. 49)',
  },
  {
    pattern: /\bpaper\s*3\b|\boption\s+[a-e]\b/i,
    label: 'legacy IB 2016 Paper 3 / Option topic reference (eliminated in 2025)',
  },
];

const STANDING_WAVE_OVERTONE_PATTERN = /\bovertones?\b/i;
const STANDING_WAVE_FUNDAMENTAL_DIRECT_PATTERN =
  /\bfundamental\s+(?:frequency|frequencies|mode|modes|harmonic|harmonics|wavelength|wavelengths|vibration|vibrations|tone|tones|note|notes|resonance|standing\s+wave|stationary\s+wave)\b/i;
const STANDING_WAVE_CONTEXT_PATTERN =
  /\b(?:standing\s+wave|stationary\s+wave|pipe|string|harmonic|antinode|node)\b/i;
const SAFE_FUNDAMENTAL_FOLLOWUP_PATTERN =
  /\bfundamental\b(?!\s+(?:forces?|particles?|constants?|units?|si\s+units?|charge|laws?|principles?|quantities|quantity|interactions?|properties|property|nature|understanding|concepts?))\b/i;

const NON_IB_GRAVITY_981_PATTERN =
  /\bg\s*(?:=|≈)\s*9\.81(?!\d)|\b9\.81\s*(?:m\s*(?:\/|\s*)s(?:\^?-?2|⁻²)|N\s*(?:\/|\s*)kg(?:\^?-?1|⁻¹))|\b(?:free[- ]fall|gravitational\s+field\s+strength|acceleration\s+due\s+to\s+gravity)[^.;,\n]{0,30}\b9\.81(?!\d)/i;
const NON_IB_GRAVITY_10_PATTERN =
  /\bg\s*(?:=|≈)\s*10(?:\.0+)?\s*(?:m\s*(?:\/|\s*)s|N\s*(?:\/|\s*)kg)/i;

interface TopicConnectionGroup {
  readonly label: string;
  readonly subtopics: readonly IBPhysicsSubtopic[];
  readonly pattern: RegExp;
}

const TOPIC_CONNECTION_GROUPS: readonly TopicConnectionGroup[] = [
  {
    label: 'Energy',
    subtopics: [
      IBPhysicsSubtopic.WORK_ENERGY_POWER,
      IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS,
      IBPhysicsSubtopic.THERMODYNAMICS,
    ],
    pattern: /\b(?:energy|work|power|joules?|watts?)\b/i,
  },
  {
    label: 'Forces',
    subtopics: [
      IBPhysicsSubtopic.FORCES_MOMENTUM,
      IBPhysicsSubtopic.RIGID_BODY_MECHANICS,
    ],
    pattern: /\b(?:forces?|newtons?|acceleration|mass|momentum|torque)\b/i,
  },
  {
    label: 'Waves',
    subtopics: [
      IBPhysicsSubtopic.SIMPLE_HARMONIC_MOTION,
      IBPhysicsSubtopic.WAVE_MODEL,
      IBPhysicsSubtopic.WAVE_PHENOMENA,
      IBPhysicsSubtopic.STANDING_WAVES_RESONANCE,
      IBPhysicsSubtopic.DOPPLER_EFFECT,
    ],
    pattern: /\b(?:waves?|frequency|wavelength|amplitude|diffraction|interference)\b/i,
  },
  {
    label: 'Electricity',
    subtopics: [
      IBPhysicsSubtopic.CURRENT_CIRCUITS,
      IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS,
      IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS,
      IBPhysicsSubtopic.INDUCTION,
    ],
    pattern: /\b(?:current|voltage|potential\s+difference|resistance|circuits?|emf)\b/i,
  },
  {
    label: 'Fields',
    subtopics: [
      IBPhysicsSubtopic.GRAVITATIONAL_FIELDS,
      IBPhysicsSubtopic.ELECTRIC_MAGNETIC_FIELDS,
      IBPhysicsSubtopic.MOTION_ELECTROMAGNETIC_FIELDS,
      IBPhysicsSubtopic.INDUCTION,
    ],
    pattern: /\b(?:fields?|gravitational|electric|magnetic)\b/i,
  },
  {
    label: 'Nuclear & Quantum',
    subtopics: [
      IBPhysicsSubtopic.STRUCTURE_ATOM,
      IBPhysicsSubtopic.QUANTUM_PHYSICS,
      IBPhysicsSubtopic.RADIOACTIVE_DECAY,
      IBPhysicsSubtopic.FISSION,
      IBPhysicsSubtopic.FUSION_STARS,
    ],
    pattern: /\b(?:photons?|nuclei|nucleus|nuclear|radioactive|fission|fusion|quantum)\b/i,
  },
];

export class IBComplianceValidator {
  /**
   * Reduce a word to a comparable stem so `acceleration`, `accelerates` and
   * `accelerating` all match, and `orbits` matches `orbital`.
   *
   * Both sides of a comparison run through this, so consistency matters more
   * than linguistic correctness.
   */
  private static stemWord(word: string): string {
    return word
      .replace(/(ations|ation|ating|ated|ates|ate)$/, 'at')
      .replace(/ies$/, 'y')
      .replace(/(ions|ion)$/, 'ion')
      .replace(/(ally|al)$/, 'al')
      .replace(/(ing|ers|er|ed|es|s)$/, '');
  }

  /**
   * Extract the distinct content words of a passage, deduplicated by stem.
   */
  private static contentTerms(text: string): string[] {
    const terms: string[] = [];
    const seenStems = new Set<string>();

    for (const word of IBComplianceValidator.tokenize(text)) {
      const stem = IBComplianceValidator.stemWord(word);
      if (stem.length === 0 || seenStems.has(stem)) continue;
      seenStems.add(stem);
      terms.push(word);
    }

    return terms;
  }

  private static tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length > 2 && !TOPIC_STOPWORDS.has(word));
  }

  /**
   * Validates IB Physics 2025 curriculum compliance
   */
  validateIBCompliance(question: RefinedQuestion): ComplianceValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: string[] = [];

    // Validate topic relevance
    const topicRelevance = this.validateTopicRelevance(
      question,
      warnings,
      suggestions
    );

    // Validate difficulty level (based on 2025 SL vs HL/AHL content, not AO3 terms)
    const difficultyLevel = this.validateDifficultyLevel(question);

    // Validate IB question style, Data Booklet conventions, and 2025 scope boundaries
    this.validateIBQuestionStyle(question, errors, warnings, suggestions);

    // Validate curriculum alignment & cross-topic integration
    this.validateCurriculumAlignment(question, errors, warnings, suggestions);

    // Derive compliance and validity directly from recorded compliance errors.
    // Topic relevance remains a warning/suggestion rather than a hard failure.
    const ibCompliant = errors.length === 0;
    const isValid = ibCompliant;

    return {
      isValid,
      errors,
      warnings,
      suggestions,
      ibCompliant,
      difficultyLevel,
      topicRelevance,
    };
  }

  private validateTopicRelevance(
    question: RefinedQuestion,
    warnings: ValidationWarning[],
    suggestions: string[]
  ): number {
    const topicContext = TOPIC_CONTEXTS[question.topic] ?? '';
    const topicKeywords = IBComplianceValidator.contentTerms(topicContext);
    const questionStems = new Set(
      IBComplianceValidator.tokenize(question.questionText).map(
        IBComplianceValidator.stemWord
      )
    );

    const matchedTerms = topicKeywords.filter((term) =>
      questionStems.has(IBComplianceValidator.stemWord(term))
    );

    const relevanceScore =
      matchedTerms.length === 0
        ? 0
        : Math.min(
            1,
            0.5 + 0.5 * (matchedTerms.length / CONCEPTS_FOR_FULL_RELEVANCE)
          );

    if (relevanceScore < 0.5) {
      warnings.push({
        type: 'compliance',
        message: `Question may not be sufficiently relevant to ${TOPIC_DISPLAY_NAMES[question.topic] ?? question.topic}`,
        suggestion: `Include more concepts related to: ${topicKeywords.slice(0, 3).join(', ')}`,
      });
    }

    if (relevanceScore < 0.3) {
      suggestions.push(
        `Consider focusing more on ${question.topic} concepts`
      );
    }

    return relevanceScore;
  }

  private validateDifficultyLevel(
    question: RefinedQuestion
  ): QuestionDifficulty {
    if (HL_ONLY_TOPIC_SET.has(question.topic)) {
      return 'higher';
    }

    const combinedText = [question.questionText, ...question.options].join(' ');
    const usesAhlContent = AHL_CONTENT_PATTERNS.some(
      (entry) =>
        entry.topics.includes(question.topic) &&
        entry.pattern.test(combinedText)
    );

    if (usesAhlContent) {
      return 'higher';
    }

    return 'standard';
  }

  private validateIBQuestionStyle(
    question: RefinedQuestion,
    errors: ValidationError[],
    warnings: ValidationWarning[],
    suggestions: string[]
  ): boolean {
    const questionText = question.questionText;

    // Check for official IB Physics 2025 command terms & register
    this.validateIBLanguage(questionText, warnings, suggestions);

    // Check for proper question structure
    this.validateQuestionStructure(question, warnings, suggestions);

    // Check for appropriate mathematical/conceptual completeness
    this.validateComplexity(question, warnings, suggestions);

    // Check for IB 2025 Data Booklet constants & g = 9.8 m s^-2 compliance
    this.validateDataBookletUsage(question, errors, warnings, suggestions);

    return errors.length === 0;
  }

  private validateIBLanguage(
    questionText: string,
    warnings: ValidationWarning[],
    suggestions: string[]
  ): void {
    const hasOfficialCommandTerm = IB_2025_COMMAND_TERM_REGEX.test(questionText);

    if (!hasOfficialCommandTerm) {
      suggestions.push(
        'Consider using an official IB Physics 2025 command term (e.g. "state", "calculate", "determine", "explain", "analyse", "sketch")'
      );
    }

    // IB Physics 2025 Guide uses British spelling "analyse" (p. 76)
    if (/\banalyz(?:e|es|ed|ing)\b/i.test(questionText)) {
      warnings.push({
        type: 'compliance',
        message: 'Uses US spelling "analyze" instead of official IB command term "analyse"',
        suggestion: 'Replace "analyze" with the official IB Physics 2025 command term "analyse"',
      });
    }

    // Check for overly casual language using word boundaries
    const casualPattern = /\b(?:find out|figure out|work out|get)\b/i;
    if (casualPattern.test(questionText)) {
      warnings.push({
        type: 'compliance',
        message: 'Question uses casual language not typical of IB Physics',
        suggestion: 'Use formal IB Physics 2025 command terms',
      });
    }
  }

  private validateQuestionStructure(
    question: RefinedQuestion,
    warnings: ValidationWarning[],
    suggestions: string[]
  ): void {
    const questionText = question.questionText;

    // Check for context setting (IB questions often provide context)
    if (questionText.length < 50) {
      warnings.push({
        type: 'compliance',
        message: 'Question may lack sufficient context',
        suggestion: 'IB questions typically provide more background information',
      });
    }

    // Check for multiple parts (common in IB Paper 2)
    const hasMultipleParts = /\([a-z]\)|\(i\)|\(1\)/.test(questionText);
    if (!hasMultipleParts && questionText.length > 200) {
      suggestions.push(
        'Consider breaking complex questions into multiple parts (a), (b), etc.'
      );
    }

    // Check for proper scientific notation
    const hasScientificNotation = /\d+\.?\d*\s*×\s*10\^?-?\d+/.test(
      questionText
    );
    const hasLargeNumbers = /\d{6,}/.test(questionText);

    if (hasLargeNumbers && !hasScientificNotation) {
      suggestions.push('Consider using scientific notation for large numbers');
    }
  }

  private validateComplexity(
    question: RefinedQuestion,
    warnings: ValidationWarning[],
    suggestions: string[]
  ): void {
    const questionText = question.questionText;

    // Check for appropriate mathematical complexity
    const hasMath = /\d+\.?\d*/.test(questionText);
    const hasFormulas =
      /[a-zA-Zα-ωΑ-Ω]\s*=/.test(questionText) ||
      /[=∝≈]/.test(questionText);
    const hasCalculation = /\bcalculate\b/i.test(questionText);
    const hasShowCommand = /\bshow\s+that\b/i.test(questionText);

    if (hasCalculation && !hasMath && !hasFormulas) {
      warnings.push({
        type: 'compliance',
        message: 'Calculation question should include numerical values or symbolic data',
        suggestion: 'Provide specific values or a symbolic relationship for calculation',
      });
    }

    if (hasShowCommand && !hasMath && !hasFormulas) {
      warnings.push({
        type: 'compliance',
        message: '"Show that" question should state the target value or formula to derive',
        suggestion: 'Include the target expression or numerical value to be shown',
      });
    }

    // Check for conceptual depth
    const conceptualWords = [
      'because',
      'therefore',
      'however',
      'although',
      'since',
      'due to',
      'relationship',
      'principle',
      'theory',
      'law',
      'effect',
    ];

    const lowerQuestion = questionText.toLowerCase();
    const hasConceptualDepth = conceptualWords.some((word) =>
      lowerQuestion.includes(word)
    );

    if (questionText.length > 100 && !hasConceptualDepth && !hasFormulas) {
      suggestions.push(
        'Consider adding conceptual elements or explicit physical relationships to enhance question depth'
      );
    }
  }

  private validateDataBookletUsage(
    question: RefinedQuestion,
    errors: ValidationError[],
    _warnings: ValidationWarning[],
    suggestions: string[]
  ): void {
    const combinedText = [question.questionText, ...question.options].join(' ');
    const normalizedText = combinedText.replace(/[\u2212\u2013]/g, '-');

    // Actively flag g = 9.81 or g = 10 against IB Physics 2025 Data Booklet g = 9.8 m s^-2
    if (NON_IB_GRAVITY_981_PATTERN.test(normalizedText)) {
      errors.push({
        type: 'compliance',
        severity: 'high',
        field: 'questionText',
        message:
          'Uses non-IB free-fall acceleration g = 9.81 instead of the IB Physics 2025 Data Booklet value g = 9.8 m s⁻²',
      });
    }

    if (NON_IB_GRAVITY_10_PATTERN.test(normalizedText)) {
      errors.push({
        type: 'compliance',
        severity: 'high',
        field: 'questionText',
        message:
          'Uses g = 10 instead of the IB Physics 2025 Data Booklet value g = 9.8 m s⁻²',
      });
    }

    // Common constants that should reference the IB Physics data booklet
    const dataBookletConstants = [
      'speed of light',
      'planck constant',
      'avogadro constant',
      'gravitational constant',
      'elementary charge',
      'mass of electron',
    ];

    const lowerQuestion = question.questionText.toLowerCase();
    const mentionsConstants = dataBookletConstants.some((constant) =>
      lowerQuestion.includes(constant)
    );

    if (mentionsConstants && !lowerQuestion.includes('data booklet')) {
      suggestions.push(
        'Consider referencing the IB Physics data booklet for constants'
      );
    }

    // IB Physics 2025 Data Booklet printed values (g = 9.8 m s^-2, NOT 9.81)
    const specificValues = [
      '3.00 × 10⁸',
      '6.63 × 10⁻³⁴',
      '6.02 × 10²³',
      '9.8 m s⁻²',
      '9.8 m/s²',
    ];

    const hasSpecificValues = specificValues.some((value) =>
      question.questionText.includes(value)
    );

    if (hasSpecificValues) {
      suggestions.push(
        'Values like these are typically provided in the IB data booklet'
      );
    }
  }

  private validateCurriculumAlignment(
    question: RefinedQuestion,
    errors: ValidationError[],
    _warnings: ValidationWarning[],
    suggestions: string[]
  ): void {
    const combinedText = [question.questionText, ...question.options].join(' ');

    // Reject retired 2016 IB topics and explicit 2025 Guide exclusions
    for (const rule of RETIRED_2016_AND_EXCLUDED_PATTERNS) {
      if (rule.pattern.test(combinedText)) {
        errors.push({
          type: 'compliance',
          severity: 'high',
          field: 'questionText',
          message: `Question references excluded/retired IB 2016 content: ${rule.label}`,
        });
      }
    }

    // Reject banned standing-wave terminology ("fundamental" / "overtone", Guide p. 49)
    // without false-positiving "fundamental forces/particles/constants/SI units/charge".
    if (STANDING_WAVE_OVERTONE_PATTERN.test(combinedText)) {
      errors.push({
        type: 'compliance',
        severity: 'high',
        field: 'questionText',
        message:
          'Standing-wave term "overtone" is not permitted in IB Physics 2025 (Guide p. 49: use "nth harmonic")',
      });
    }

    const usesBannedFundamental =
      STANDING_WAVE_FUNDAMENTAL_DIRECT_PATTERN.test(combinedText) ||
      ((question.topic === IBPhysicsSubtopic.STANDING_WAVES_RESONANCE ||
        STANDING_WAVE_CONTEXT_PATTERN.test(combinedText)) &&
        SAFE_FUNDAMENTAL_FOLLOWUP_PATTERN.test(combinedText));

    if (usesBannedFundamental) {
      errors.push({
        type: 'compliance',
        severity: 'high',
        field: 'questionText',
        message:
          'Standing-wave term "fundamental" is not permitted in IB Physics 2025 (Guide p. 49: use "first harmonic")',
      });
    }

    // Check for cross-topic connections (encouraged in IB)
    const topicConnections = this.identifyTopicConnections(question);

    if (topicConnections.length > 0) {
      suggestions.push(
        `Question connects to: ${topicConnections.join(', ')} - good for IB integration`
      );
    }

    // Check for real-world applications (valued in IB)
    const realWorldIndicators = [
      'satellite',
      'car',
      'building',
      'power plant',
      'medical',
      'technology',
      'environment',
      'energy',
      'climate',
      'space',
      'communication',
    ];

    const hasRealWorldContext = realWorldIndicators.some((indicator) =>
      question.questionText.toLowerCase().includes(indicator)
    );

    if (hasRealWorldContext) {
      suggestions.push(
        'Good use of real-world context - aligns with IB philosophy'
      );
    } else if (question.questionText.length > 100) {
      suggestions.push(
        'Consider adding real-world context to enhance IB alignment'
      );
    }
  }

  // Helper methods

  private identifyTopicConnections(question: RefinedQuestion): string[] {
    const connections: string[] = [];

    for (const group of TOPIC_CONNECTION_GROUPS) {
      if (group.subtopics.includes(question.topic)) {
        continue;
      }
      if (group.pattern.test(question.questionText)) {
        connections.push(group.label);
      }
    }

    return connections;
  }
}
