/**
 * Core types and interfaces for the AI Question Generation Pipeline
 */

// IB Physics Subtopics - Official IB Physics 2025 curriculum (First assessment May 2025)
// 5 Themes, 24 official subtopics (2016 Option Topics / Paper 3 eliminated)
export enum IBPhysicsSubtopic {
  // Theme A: Space, time and motion
  KINEMATICS = 'kinematics', // A.1 (SL + HL)
  FORCES_MOMENTUM = 'forces-momentum', // A.2 (SL + HL)
  WORK_ENERGY_POWER = 'work-energy-power', // A.3 (SL + HL)
  RIGID_BODY_MECHANICS = 'rigid-body-mechanics', // A.4 (HL only)
  GALILEAN_SPECIAL_RELATIVITY = 'galilean-special-relativity', // A.5 (HL only)

  // Theme B: The particulate nature of matter
  THERMAL_ENERGY_TRANSFERS = 'thermal-energy-transfers', // B.1 (SL + HL)
  GREENHOUSE_EFFECT = 'greenhouse-effect', // B.2 (SL + HL)
  GAS_LAWS = 'gas-laws', // B.3 (SL + HL)
  THERMODYNAMICS = 'thermodynamics', // B.4 (HL only)
  CURRENT_CIRCUITS = 'current-circuits', // B.5 (SL + HL)

  // Theme C: Wave behaviour
  SIMPLE_HARMONIC_MOTION = 'simple-harmonic-motion', // C.1 (SL + AHL)
  WAVE_MODEL = 'wave-model', // C.2 (SL + HL)
  WAVE_PHENOMENA = 'wave-phenomena', // C.3 (SL + AHL)
  STANDING_WAVES_RESONANCE = 'standing-waves-resonance', // C.4 (SL + HL)
  DOPPLER_EFFECT = 'doppler-effect', // C.5 (SL + AHL)

  // Theme D: Fields
  GRAVITATIONAL_FIELDS = 'gravitational-fields', // D.1 (SL + AHL)
  ELECTRIC_MAGNETIC_FIELDS = 'electric-magnetic-fields', // D.2 (SL + AHL)
  MOTION_ELECTROMAGNETIC_FIELDS = 'motion-electromagnetic-fields', // D.3 (SL + HL)
  INDUCTION = 'induction', // D.4 (HL only)

  // Theme E: Nuclear and quantum physics
  STRUCTURE_ATOM = 'structure-atom', // E.1 (SL + AHL)
  QUANTUM_PHYSICS = 'quantum-physics', // E.2 (HL only)
  RADIOACTIVE_DECAY = 'radioactive-decay', // E.3 (SL + AHL)
  FISSION = 'fission', // E.4 (SL + HL)
  FUSION_STARS = 'fusion-stars', // E.5 (SL + HL; no AHL)
}

// Question difficulty levels
export type QuestionDifficulty = 'standard' | 'higher';

// Question types
export type QuestionType = 'multiple-choice' | 'long-answer';

// Raw question from Llama model
export interface RawQuestion {
  questionText: string;
  options: string[];
  suggestedAnswer: string;
  confidence: number;
  topic: IBPhysicsSubtopic;
}

// Refined question from Gemini
export interface RefinedQuestion {
  questionText: string;
  options: string[];
  correctAnswer: string;
  improvements: string[];
  validationStatus: 'valid' | 'corrected' | 'rejected';
  topic: IBPhysicsSubtopic;
}

// Final generated question
export interface GeneratedQuestion {
  id: string;
  topic: IBPhysicsSubtopic;
  questionText: string;
  options: string[];
  correctAnswer: string;
  explanation?: string;
  metadata: QuestionMetadata;
  type: QuestionType;
  difficulty: QuestionDifficulty;
}

// Question metadata
export interface QuestionMetadata {
  generatedAt: Date;
  modelVersions: {
    llama: string;
    refinement: string;
  };
  processingTime: number;
  refinementApplied: boolean;
  refinementAttempted?: boolean;
  validationPassed: boolean;
  topic: IBPhysicsSubtopic;
  difficulty: QuestionDifficulty;
}

// Validation results
export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  suggestions: string[];
}

export interface FormatValidationResult extends ValidationResult {
  hasQuestionText: boolean;
  hasOptions: boolean;
  hasCorrectAnswer: boolean;
  optionCount: number;
}

export interface PhysicsValidationResult extends ValidationResult {
  physicsAccuracy: 'accurate' | 'minor-issues' | 'major-errors';
  unitConsistency: boolean;
  numericalAccuracy: boolean;
}

export interface ComplianceValidationResult extends ValidationResult {
  ibCompliant: boolean;
  difficultyLevel: QuestionDifficulty;
  topicRelevance: number; // 0-1 score
}

// Error types
export interface ValidationError {
  type: 'format' | 'physics' | 'compliance';
  message: string;
  severity: 'low' | 'medium' | 'high';
  field?: string;
}

export interface ValidationWarning {
  type: 'format' | 'physics' | 'compliance';
  message: string;
  suggestion?: string;
}

export interface ModelErrorContext {
  topic?: IBPhysicsSubtopic;
  stage?: string;
  [key: string]: unknown;
}

export interface ModelError extends Error {
  type: 'llama_failure' | 'openrouter_failure' | 'openrouter_timeout' | 'openrouter_api_error' | 'openrouter_network_error' | 'validation_failure' | 'api_limit' | 'configuration_error';
  message: string;
  timestamp: Date;
  context: ModelErrorContext;
  retryable: boolean;
}

// API and service interfaces
export interface QuestionGenerationRequest {
  topic: IBPhysicsSubtopic;
  difficulty?: QuestionDifficulty;
  type?: QuestionType;
}

export interface QuestionGenerationResponse {
  success: boolean;
  question?: GeneratedQuestion;
  error?: {
    message: string;
    type: string;
    retryable: boolean;
  };
}

// Rate limiting
export interface QuotaStatus {
  openrouterQuota: {
    used: number;
    limit: number;
    resetTime: Date;
    tokens: {
      used: number;
      limit: number;
    };
    cost: {
      used: number;
      limit: number;
    };
  };
  huggingfaceQuota: {
    used: number;
    limit: number;
    resetTime: Date;
    tokens: {
      used: number;
      limit: number;
    };
    cost: {
      used: number;
      limit: number;
    };
  };
}

export interface APIError {
  type: 'rate_limit' | 'quota_exceeded' | 'service_unavailable' | 'invalid_response';
  message: string;
  retryAfter?: number;
  statusCode?: number;
}

// Fallback response
export interface FallbackResponse {
  question: GeneratedQuestion;
  fallbackReason: string;
  originalError: ModelError;
}

// Utility class for creating ModelError instances
export class ModelErrorImpl extends Error implements ModelError {
  public readonly type: 'llama_failure' | 'openrouter_failure' | 'openrouter_timeout' | 'openrouter_api_error' | 'openrouter_network_error' | 'validation_failure' | 'api_limit' | 'configuration_error';
  public readonly timestamp: Date;
  public readonly context: ModelErrorContext;
  public readonly retryable: boolean;

  constructor(details: {
    type: 'llama_failure' | 'openrouter_failure' | 'openrouter_timeout' | 'openrouter_api_error' | 'openrouter_network_error' | 'validation_failure' | 'api_limit' | 'configuration_error';
    message: string;
    timestamp: Date;
    context: ModelErrorContext;
    retryable: boolean;
  }) {
    super(details.message);
    this.name = 'ModelError';
    this.type = details.type;
    this.timestamp = details.timestamp;
    this.context = details.context;
    this.retryable = details.retryable;
  }
}

// Factory function for creating ModelError instances
export function createModelError(details: {
  type: 'llama_failure' | 'openrouter_failure' | 'openrouter_timeout' | 'openrouter_api_error' | 'openrouter_network_error' | 'validation_failure' | 'api_limit' | 'configuration_error';
  message: string;
  context?: ModelErrorContext;
  retryable?: boolean;
}): ModelError {
  return new ModelErrorImpl({
    type: details.type,
    message: details.message,
    timestamp: new Date(),
    context: details.context || {},
    retryable: details.retryable || false
  });
}