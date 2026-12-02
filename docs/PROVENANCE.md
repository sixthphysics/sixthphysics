# SixthPhysics Clean-Room Provenance & Authorship Ledger

**Document version:** 2026-12-02  
**Project:** SixthPhysics (`sixthphysics.co.uk`, GitHub `sixthphysics/sixthphysics`)  
**Legal & Provenance Contact:** `legal@sixthphysics.co.uk`

---

## 1. Clean-Room & Synthetic Origin Attestation

SixthPhysics was built from first principles as an independent, clean-room neuro-symbolic physics question engine and study platform covering **IB Physics (First Assessment 2025)**, **UK A-Level Physics** (DfE core subject content aligned across AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, and WJEC / Eduqas), and **NCUK IFY Physics (`IFYPH005`)**.

The maintainer attests the following verifiable provenance facts across the codebase, static question bank, fine-tuning traces, and published model weights:

1. **Zero copyrighted past papers or official mark schemes:** No proprietary past examination papers, official mark schemes, official question banks, or exam board data-booklet PDF layouts from the International Baccalaureate Organization (IBO), AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK were ingested into training datasets, few-shot prompts, bank JSON artifacts, or UI fixtures.
2. **Zero external commercial LLM API synthesis:** Every item in the static bank and every teacher trace in `distillation/*.jsonl` was generated locally by **deterministic TypeScript parametric generators** (`lib/bank-pipeline/generators/*.ts`, 26 generator modules) paired with **deterministic TypeScript physics solvers and SVG diagram renderers** (`lib/visuals/`). Static repository search (`lib/bank-pipeline/`, `lib/visuals/`, `lib/live-generator/`, `scripts/bank-generation/`, `scripts/benchmark/`, `app/`, `lib/services/`) confirms **0** imports or API calls to `@google/generative-ai`, `generativelanguage.googleapis.com`, `api.openai.com`, or `api.anthropic.com`.
3. **Clarification of the `teacherModel: "gemini-4-carbon-high"` metadata field:** Inspection of all files in `dataset/sixthphysics-bank/distillation/*.jsonl` confirms that `metadata.teacherModel` equals `"gemini-4-carbon-high"` uniformly across records. Per `lib/bank-pipeline/distillation-trace.ts` and `lib/bank-pipeline/shard-store.ts`, that field copies `bankItem.provenance.generatorModel`, which was recorded solely as the coding-agent provenance identifier for the deterministic TypeScript generator scripts authored in the development workspace — **not** an external Google Gemini API model output. Accordingly, no third-party Gemini, OpenAI, or Anthropic Foundation Model Terms of Service anti-distillation restrictions are triggered.
4. **Syllabus taxonomy boundaries:** `lib/constants/syllabi/{ib-physics,a-level-physics,ncuk-physics}.ts` store factual curriculum topic tags, numerical conventions (`g = 9.8 m s^-2` vs `9.81 m s^-2`, first-law sign conventions), physics equations, and original technical summaries. Verified grep checks confirm zero copied official board command-term definitions or copyrighted specification prose.

---

## 2. Cryptographic Integrity Ledger (`dataset/sixthphysics-bank/`)

Observed SHA-256 digests on local workspace artifacts compiled `2026-11-22T16:00:00.000Z` (note: Hugging Face dataset [`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank) currently hosts the earlier `7,643`-item snapshot uploaded `2026-11-21`; the local compiled workspace holds `9,762` items across `349` train / `31` val / `28` test family groups with `zeroContaminationVerified: true` and `0` split violations):

| Artifact | Size (bytes) | Verified SHA-256 Digest | Notes |
| --- | ---: | --- | --- |
| `dataset/sixthphysics-bank/SUMMARY.json` | `46,841` | `f3282b5f2d4590feaed32a690328a7da1029494de0bcad7c2a6ffe43fabf4615` | `9,762` compiled items (`8,531` train / `645` val / `586` test) |
| `dataset/sixthphysics-bank/domain-tool-schemas.json` | `1,109,639` | `8fd041a2f83816043be8b9722bc1f73485c36b70da0e2f72bfaae82e57b14965` | Deterministic solver tool schemas across 11 domains |
| `dataset/sixthphysics-bank/frozen-eval-manifest.json` | `53,217` | `0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67` | Locked contamination-free family split manifest (`val`: 645, `test`: 586) |

---

## 3. Generator Architecture & Authorship Record

### Repository Development Timeline & Contributors
- Repository inception (`git log` initial baseline): `2025-09-02`
- Author / Maintainer recorded across commit history: **Dmitrii Burkov** (`d4ydy` / `dmitrii.burkov@proton.me`)
- Deterministic question-generation architecture spans **26 TypeScript generator modules** in `lib/bank-pipeline/generators/` covering **11 physics domains**:
  - Domain engines: `mechanics`, `circuits`, `fields`, `em-induction`, `optics-shm`, `waves`, `thermal`, `grav-astro`, `quantum-nuclear`, `graphs`, `pure-calculation`
  - Curriculum-alignment modules: `ib-core-ab-tools`, `ib-core-cde`, `ib-partial-complete`, `alevel-core-as`, `alevel-core-a2`, `alevel-core-gaps`, `alevel-crossboard`, `alevel-options-astromed`, `alevel-options-eng-elec`, `alevel-options-gaps`, `alevel-practicals`, `ncuk-ac4`, `ncuk-qualitative-exam`, `ncuk-statics-fluids`
- Every item passes:
  1. **Deterministic TypeScript Physics Solver (`lib/visuals/`)** computing exact symbolic/numerical values and generating student-safe SVG diagrams with label-collision and non-leakage verification;
  2. **Automated Verification Gate (`lib/bank-pipeline/package-gate.ts`)** enforcing 3-significant-figure consistency, distractor uniqueness, exact `M1`/`A1` mark-scheme summation, and syllabus-specific rule compliance;
  3. **Canonical Deterministic Trace Compiler (`lib/bank-pipeline/distillation-trace.ts`)** serializing verified traces (`train-v1-2413.jsonl`: 2,413 core traces; `train.jsonl`: 8,531; `val.jsonl`: 645; `test.jsonl`: 586).

---

## 4. Upstream Base Model & Third-Party Notices

- **Fine-tuned LoRA & Merged GGUF Weights:** Derived from **[`Qwen/Qwen3.5-9B`](https://huggingface.co/Qwen/Qwen3.5-9B)** (`Copyright 2026 Alibaba Cloud`) under the **Apache License 2.0** (`open-weight`). Copies of `LICENSE` and `NOTICE` are distributed in [`d4ydy/sixthphysics-qwen3.5-9b-lora`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) and [`d4ydy/sixthphysics-qwen3.5-9b-GGUF`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF).
- **Source-Available Repository Code:** Licensed under **PolyForm Noncommercial License 1.0.0** ([`LICENSE.md`](../LICENSE.md)); this license is **source-available** and explicitly excludes commercial exploitation.
- **Static Question Bank & Diagrams:** Licensed under **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (`CC BY-NC-SA 4.0`)** ([`LICENSE-CONTENT.md`](../LICENSE-CONTENT.md)), matching [`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank).
- Full attribution and verbatim examination board disclaimers are consolidated in [`NOTICE.md`](../NOTICE.md) and [`https://sixthphysics.co.uk/legal/`](https://sixthphysics.co.uk/legal/).
