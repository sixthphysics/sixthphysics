# SixthPhysics Clean-Room Provenance & Authorship Ledger

**Document version:** 2026-12-12  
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

Observed SHA-256 digests on the published v3.0 CEFR-diversified dataset (`9,762` items across `349` train / `31` val / `28` test family groups; `100.00%` passing Phase 5 hardened CPU gates; `0.00%` exact intra-family skeleton duplicates; `zeroContaminationVerified: true`; published at [`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)):

| Artifact | Verified SHA-256 Digest | Notes |
| --- | --- | --- |
| `dataset/sixthphysics-bank/SUMMARY.json` | `f3282b5f2d4590feaed32a690328a7da1029494de0bcad7c2a6ffe43fabf4615` | `9,762` compiled items (`8,531` train / `645` val / `586` test) |
| `dataset/sixthphysics-bank/domain-tool-schemas.json` | `8fd041a2f83816043be8b9722bc1f73485c36b70da0e2f72bfaae82e57b14965` | Deterministic solver tool schemas (`11` domains, `253` kinds) |
| `dataset/sixthphysics-bank/frozen-eval-manifest.json` | `0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67` | Locked contamination-free family split manifest (`val`: 645, `test`: 586) |
| `dataset/sixthphysics-bank/bank/all-items.json` | `7626aed53ef472656c6544a8cc304b2af1bea1c5b45181b2ee93b4d2dad125e3` | Full `9,762`-item CEFR + Phase 6 diversified verified bank |
| `dataset/sixthphysics-bank/distillation/train.jsonl` | `72bfdf0f3b0aaf189117001e7214d419a140a9aa5afc5c2405f65384fe15b26d` | `8,531` CEFR + Phase 6 diversified training traces (`349` families) |
| `dataset/sixthphysics-bank/distillation/val.jsonl` | `db61a1dc03e5c32a1297c9ab4c0783ef97c5bc1fdcbd7ce38b0b850989a8603a` | `645` locked validation traces (`31` families; `100%` hardened-gate pass) |
| `dataset/sixthphysics-bank/distillation/test.jsonl` | `7495fda18acb27b33f871d3fc78f8b6df151b5af0938a8c14c9942fa4756229d` | `586` locked test traces (`28` families; `100%` hardened-gate pass) |
| `dataset/sixthphysics-benchmark/novel-1500-prompts.jsonl` | `1c4139882e90e0c2fdef7e8fdfba8a8aefd9cfaef00668c792921c3626871e7c` | `1,500` stratified out-of-sample prompts (`500` IB / `500` A-Level / `500` NCUK) |
| `dataset/qwen35-9b-v3-runs/champion-adapter/adapter_model.safetensors` | `e01677e3b702e884bdbd57c887ff9397ca3477c355f0b65aafa579b42a50c2b1` | `v3 ckpt-1.0ep` `bf16` LoRA (`256` tensors, `0` NaN/Inf, `0` visual keys) |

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
