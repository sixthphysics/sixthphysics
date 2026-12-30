/**
 * Focused unit tests for IB Physics 2025 topic catalogue (ib-physics-topics.ts)
 * and IBComplianceValidator (ib-compliance-validator.ts).
 */

import {
  IBComplianceValidator,
  IB_2025_COMMAND_TERMS,
  IB_2025_COMMAND_TERMS_BY_AO,
} from '../ib-compliance-validator';
import {
  HL_ONLY_SUBTOPICS,
  THEME_NAMES,
  TOPIC_CATEGORIES,
  TOPIC_CONTEXTS,
  TOPIC_DISPLAY_NAMES,
  TOPIC_METADATA,
} from '../../../constants/ib-physics-topics';
import {
  IBPhysicsSubtopic,
  RefinedQuestion,
} from '../../../types/question-generation';

function makeQuestion(
  overrides: Partial<RefinedQuestion> = {}
): RefinedQuestion {
  return {
    questionText:
      'A car accelerates uniformly from rest along a straight track at 2.0 m s⁻² for 5.0 s. Calculate the final velocity of the car.',
    options: [
      'A) 5.0 m s⁻¹',
      'B) 10 m s⁻¹',
      'C) 15 m s⁻¹',
      'D) 20 m s⁻¹',
    ],
    correctAnswer: 'B',
    improvements: [],
    validationStatus: 'valid',
    topic: IBPhysicsSubtopic.KINEMATICS,
    ...overrides,
  };
}

describe('IB Physics 2025 Topics Catalogue (ib-physics-topics.ts)', () => {
  it('contains exactly 24 official 2025 subtopics across 5 themes and 0 retired 2016 options', () => {
    const allSubtopics = Object.values(IBPhysicsSubtopic);
    expect(allSubtopics).toHaveLength(24);
    expect(Object.keys(TOPIC_DISPLAY_NAMES)).toHaveLength(24);
    expect(Object.keys(TOPIC_CONTEXTS)).toHaveLength(24);
    expect(Object.keys(TOPIC_METADATA)).toHaveLength(24);

    // Ensure all 5 retired 2016 Option Topics and OPTION_TOPICS category are completely removed
    const retiredOptions = [
      'relativity',
      'engineering-physics',
      'imaging',
      'astrophysics',
      'particle-physics',
    ];
    for (const retired of retiredOptions) {
      expect(allSubtopics).not.toContain(retired);
    }
    expect(Object.keys(TOPIC_CATEGORIES)).toEqual([
      'THEME_A_SPACE_TIME_MOTION',
      'THEME_B_PARTICULATE_MATTER',
      'THEME_C_WAVE_BEHAVIOUR',
      'THEME_D_FIELDS',
      'THEME_E_NUCLEAR_QUANTUM',
    ]);
    expect(Object.keys(THEME_NAMES)).toEqual(Object.keys(TOPIC_CATEGORIES));
    expect('OPTION_TOPICS' in TOPIC_CATEGORIES).toBe(false);
    expect('OPTION_TOPICS' in THEME_NAMES).toBe(false);
  });

  it('orders Theme B (B.4 Thermodynamics before B.5 Circuits) and Theme E (E.2 Quantum before E.3–E.5) per the 2025 Guide', () => {
    expect(TOPIC_CATEGORIES.THEME_B_PARTICULATE_MATTER).toEqual([
      IBPhysicsSubtopic.THERMAL_ENERGY_TRANSFERS,
      IBPhysicsSubtopic.GREENHOUSE_EFFECT,
      IBPhysicsSubtopic.GAS_LAWS,
      IBPhysicsSubtopic.THERMODYNAMICS,
      IBPhysicsSubtopic.CURRENT_CIRCUITS,
    ]);
    expect(TOPIC_CATEGORIES.THEME_E_NUCLEAR_QUANTUM).toEqual([
      IBPhysicsSubtopic.STRUCTURE_ATOM,
      IBPhysicsSubtopic.QUANTUM_PHYSICS,
      IBPhysicsSubtopic.RADIOACTIVE_DECAY,
      IBPhysicsSubtopic.FISSION,
      IBPhysicsSubtopic.FUSION_STARS,
    ]);

    expect(TOPIC_METADATA[IBPhysicsSubtopic.THERMODYNAMICS].code).toBe('B.4');
    expect(TOPIC_METADATA[IBPhysicsSubtopic.CURRENT_CIRCUITS].code).toBe('B.5');
    expect(TOPIC_METADATA[IBPhysicsSubtopic.QUANTUM_PHYSICS].code).toBe('E.2');
    expect(TOPIC_METADATA[IBPhysicsSubtopic.FUSION_STARS].code).toBe('E.5');
  });

  it('marks exactly A.4, A.5, B.4, D.4, E.2 as HL-only, E.5 as SL+HL with 0 AHL, and removes polarization from C.3', () => {
    expect(HL_ONLY_SUBTOPICS).toEqual([
      IBPhysicsSubtopic.RIGID_BODY_MECHANICS,
      IBPhysicsSubtopic.GALILEAN_SPECIAL_RELATIVITY,
      IBPhysicsSubtopic.THERMODYNAMICS,
      IBPhysicsSubtopic.INDUCTION,
      IBPhysicsSubtopic.QUANTUM_PHYSICS,
    ]);

    const hlMetadataEntries = Object.entries(TOPIC_METADATA)
      .filter(([, meta]) => meta.level === 'HL')
      .map(([topic]) => topic);
    expect(hlMetadataEntries).toHaveLength(5);
    expect(hlMetadataEntries).toEqual(expect.arrayContaining([...HL_ONLY_SUBTOPICS]));

    expect(TOPIC_METADATA[IBPhysicsSubtopic.FUSION_STARS]).toEqual({
      code: 'E.5',
      theme: 'THEME_E_NUCLEAR_QUANTUM',
      level: 'SL+HL',
      hasAhlExtension: false,
    });

    expect(
      TOPIC_CONTEXTS[IBPhysicsSubtopic.WAVE_PHENOMENA].toLowerCase()
    ).not.toMatch(/polari[sz]ation/);
    expect(
      TOPIC_CONTEXTS[IBPhysicsSubtopic.FUSION_STARS].toLowerCase()
    ).not.toMatch(/hubble|cosmolog|cepheid|jeans/);
    expect(
      TOPIC_CONTEXTS[IBPhysicsSubtopic.QUANTUM_PHYSICS].toLowerCase()
    ).not.toMatch(/heisenberg|uncertainty/);
  });
});

describe('IBComplianceValidator (IB Physics 2025)', () => {
  let validator: IBComplianceValidator;

  beforeEach(() => {
    validator = new IBComplianceValidator();
  });

  it('defines the exact 15 official IB Physics 2025 exam command terms across AO1, AO2, and AO3', () => {
    expect(IB_2025_COMMAND_TERMS_BY_AO.AO1).toEqual(['draw', 'state']);
    expect(IB_2025_COMMAND_TERMS_BY_AO.AO2).toEqual([
      'annotate',
      'calculate',
      'describe',
      'estimate',
      'outline',
    ]);
    expect(IB_2025_COMMAND_TERMS_BY_AO.AO3).toEqual([
      'analyse',
      'determine',
      'discuss',
      'explain',
      'predict',
      'show',
      'sketch',
      'suggest',
    ]);
    expect(IB_2025_COMMAND_TERMS).toHaveLength(15);
    expect(IB_2025_COMMAND_TERMS).toContain('analyse');
    expect(IB_2025_COMMAND_TERMS).not.toContain('analyze');
  });

  it('does not conflate AO3 command terms with HL and warns on US spelling "analyze"', () => {
    const slExplain = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A projectile is launched horizontally from a cliff with air resistance present. Explain why the horizontal velocity decreases and predict how the range changes.',
        topic: IBPhysicsSubtopic.KINEMATICS,
      })
    );
    expect(slExplain.isValid).toBe(true);
    expect(slExplain.ibCompliant).toBe(true);
    expect(slExplain.difficultyLevel).toBe('standard');

    const usSpelling = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A block slides down an inclined plane with friction. Analyze the forces acting on the block and determine its acceleration.',
        topic: IBPhysicsSubtopic.FORCES_MOMENTUM,
      })
    );
    expect(
      usSpelling.warnings.some((w) => w.message.includes('analyse'))
    ).toBe(true);

    const hlTopic = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A uniform flywheel of moment of inertia 0.40 kg m² accelerates from rest under a torque of 2.0 N m. State the angular acceleration.',
        topic: IBPhysicsSubtopic.RIGID_BODY_MECHANICS,
      })
    );
    expect(hlTopic.difficultyLevel).toBe('higher');
    expect(hlTopic.ibCompliant).toBe(true);
  });

  it('flags g = 9.81 as a compliance violation while accepting IB g = 9.8 m s⁻²', () => {
    const with981 = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A 2.0 kg ball is dropped from rest on Earth (g = 9.81 m s⁻²). Calculate its velocity after 3.0 s.',
      })
    );
    expect(with981.isValid).toBe(false);
    expect(with981.ibCompliant).toBe(false);
    expect(
      with981.errors.some((e) => e.message.includes('9.81') && e.message.includes('9.8'))
    ).toBe(true);

    const with98 = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A 2.0 kg ball is dropped from rest on Earth (g = 9.8 m s⁻²). Calculate its velocity after 3.0 s.',
      })
    );
    expect(with98.isValid).toBe(true);
    expect(with98.ibCompliant).toBe(true);
    expect(with98.errors).toHaveLength(0);
  });

  it('does not self-report a question topic as a cross-topic connection', () => {
    const energyResult = validator.validateIBCompliance(
      makeQuestion({
        questionText:
          'A motor does 600 J of mechanical work in 4.0 s to lift a load at constant speed. Calculate the power output in watts.',
        topic: IBPhysicsSubtopic.WORK_ENERGY_POWER,
      })
    );
    const connectionSuggestion = energyResult.suggestions.find((s) =>
      s.startsWith('Question connects to:')
    );
    expect(connectionSuggestion ?? '').not.toContain('Energy');
  });

  it('rejects all retired IB 2016 topics, excluded 2025 items, and standing-wave fundamental/overtone', () => {
    const rejectedCases: Array<{
      label: string;
      questionText: string;
      topic?: IBPhysicsSubtopic;
    }> = [
      {
        label: 'capacitors / RC',
        questionText:
          'A 47 μF capacitor discharges through a 10 kΩ resistor in an RC circuit. Calculate the time constant.',
        topic: IBPhysicsSubtopic.CURRENT_CIRCUITS,
      },
      {
        label: 'polarization / Malus',
        questionText:
          'Unpolarized light passes through two polarizers at 30°. Calculate the transmitted intensity using Malus law.',
        topic: IBPhysicsSubtopic.WAVE_PHENOMENA,
      },
      {
        label: 'Heisenberg uncertainty',
        questionText:
          'An electron is confined to a region of width 0.10 nm. Estimate the minimum momentum uncertainty using the Heisenberg uncertainty principle Δx Δp >= h/(4π).',
        topic: IBPhysicsSubtopic.QUANTUM_PHYSICS,
      },
      {
        label: 'Hubble / cosmology / Cepheids / Jeans',
        questionText:
          'A distant galaxy recedes at 4200 km s⁻¹. Using Hubble law v = H_0 d and Cepheid variable measurements, estimate the distance to the galaxy.',
        topic: IBPhysicsSubtopic.FUSION_STARS,
      },
      {
        label: 'transformers / AC RMS / rectification',
        questionText:
          'An ideal step-down transformer reduces a 230 V rms voltage to 12 V rms before a full-wave bridge rectifier. Calculate the turns ratio.',
        topic: IBPhysicsSubtopic.INDUCTION,
      },
      {
        label: 'Rayleigh criterion 1.22 λ/b',
        questionText:
          'Two point light sources are just resolved by a circular aperture using the Rayleigh criterion θ = 1.22 λ/b. Calculate the minimum angular separation.',
        topic: IBPhysicsSubtopic.WAVE_PHENOMENA,
      },
      {
        label: 'thin-film interference',
        questionText:
          'Monochromatic light reflects from a soap film producing thin-film interference fringes. Calculate the minimum film thickness.',
        topic: IBPhysicsSubtopic.WAVE_PHENOMENA,
      },
      {
        label: 'weak force / quarks',
        questionText:
          'In beta-minus decay mediated by the weak nuclear force, a down quark changes into an up quark. Draw the Feynman diagram.',
        topic: IBPhysicsSubtopic.RADIOACTIVE_DECAY,
      },
      {
        label: 'Young modulus',
        questionText:
          'A steel wire of length 2.0 m is stretched under a tensile stress of 40 MPa. Calculate the tensile strain given Young modulus is 200 GPa.',
        topic: IBPhysicsSubtopic.FORCES_MOMENTUM,
      },
      {
        label: 'optical fibres',
        questionText:
          'Light enters a step-index optical fibre with core index 1.50 and cladding index 1.46. Calculate the acceptance angle and modal dispersion delay.',
        topic: IBPhysicsSubtopic.WAVE_PHENOMENA,
      },
      {
        label: 'banked curves',
        questionText:
          'A racing car travels around a banked curve of radius 80 m inclined at 20°. Calculate the speed requiring zero friction.',
        topic: IBPhysicsSubtopic.FORCES_MOMENTUM,
      },
      {
        label: 'open-pipe end corrections',
        questionText:
          'An open cylindrical pipe of length 0.60 m has an end correction of 1.2 cm at each end. Calculate the first harmonic frequency.',
        topic: IBPhysicsSubtopic.STANDING_WAVES_RESONANCE,
      },
      {
        label: 'standing-wave fundamental frequency',
        questionText:
          'A stretched string of length 0.80 m has wave speed 320 m s⁻¹. Calculate its fundamental frequency.',
        topic: IBPhysicsSubtopic.STANDING_WAVES_RESONANCE,
      },
      {
        label: 'standing-wave overtone',
        questionText:
          'An open-open air column resonates at 340 Hz in its first harmonic. State the frequency of its first overtone.',
        topic: IBPhysicsSubtopic.STANDING_WAVES_RESONANCE,
      },
    ];

    for (const testCase of rejectedCases) {
      const result = validator.validateIBCompliance(
        makeQuestion({
          questionText: testCase.questionText,
          topic: testCase.topic ?? IBPhysicsSubtopic.KINEMATICS,
        })
      );
      expect({ label: testCase.label, ibCompliant: result.ibCompliant }).toEqual({
        label: testCase.label,
        ibCompliant: false,
      });
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });

  it('does not false-positive on "fundamental forces", "fundamental particles", or "fundamental constants"', () => {
    const safeQuestions: Array<{
      text: string;
      topic: IBPhysicsSubtopic;
    }> = [
      {
        text: 'State how the strong nuclear force differs from the gravitational and electromagnetic fundamental forces inside a nucleus.',
        topic: IBPhysicsSubtopic.RADIOACTIVE_DECAY,
      },
      {
        text: 'Explain how the value of fundamental constants such as the speed of light and Planck constant appear in the photon energy equation E = hf.',
        topic: IBPhysicsSubtopic.STRUCTURE_ATOM,
      },
      {
        text: 'Express the unit of electrical resistance in terms of fundamental SI units and calculate the resistance of a 12 V, 2.0 A lamp.',
        topic: IBPhysicsSubtopic.CURRENT_CIRCUITS,
      },
      {
        text: 'Calculate the first harmonic wavelength and second harmonic frequency of a standing wave on a 1.2 m string with wave speed 240 m s⁻¹.',
        topic: IBPhysicsSubtopic.STANDING_WAVES_RESONANCE,
      },
    ];

    for (const sample of safeQuestions) {
      const result = validator.validateIBCompliance(
        makeQuestion({ questionText: sample.text, topic: sample.topic })
      );
      expect(result.errors).toEqual([]);
      expect(result.ibCompliant).toBe(true);
      expect(result.isValid).toBe(true);
    }
  });
});
