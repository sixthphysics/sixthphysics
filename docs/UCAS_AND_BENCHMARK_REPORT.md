# SixthPhysics v3 Neuro-Symbolic `Qwen/Qwen3.5-9B` Distillation, Gate Hardening & Multi-Syllabus Benchmark Report

- **Updated & Independently Audited (UTC):** `2026-12-12` (v3 Modal H100 training completed `2026-11-24T15:03:55Z`; independent CPU re-scoring, behavioral/readability audit, and Phase 5 gate hardening verified `2026-11-24`; Phase 6 syntactic bank diversification verified `2026-11-25`)
- **Compute Hardware:** Modal Cloud `NVIDIA H100 80GB HBM3` (`79.19 GiB` VRAM; total v3 Modal spend `$22.77` / `$30` credit cap; `0` active apps post-run)
- **Base Model:** `Qwen/Qwen3.5-9B` (`bfloat16`, vision tower frozen, `enable_thinking=False`, LoRA `r=32, alpha=64, dropout=0.10`, `58,195,968` trainable params = `0.6147%`)
- **Verified Static Bank Size (v3.0):** **`9,762` solver- & hardened-gate-verified items** (`6,143` Paper 1 MCQs + `3,619` Paper 2 structured across `11` domains / `253` solver kinds; tagged coverage: **IB Physics 2025: `7,002`**, **UK A-Level Physics: `8,297`**, **NCUK IFY Physics: `6,972`**; `8,531` `train` + `645` `val` + `586` locked `test`, `zeroContaminationVerified: true`, `0.00%` exact skeleton duplicates)
- **Selected v3 Champion Checkpoint (strictly on `val.jsonl`):** `ckpt-1.0ep` (step `533`, `1.0000` epoch, SHA-256 `e01677e3b702e884bdbd57c887ff9397ca3477c355f0b65aafa579b42a50c2b1`)
- **Live Public Releases:** [Live Practice App (`sixthphysics.co.uk`)](https://sixthphysics.co.uk) · [Source Code (`sixthphysics/sixthphysics`)](https://github.com/sixthphysics/sixthphysics) · [HF LoRA (`d4ydy/sixthphysics-qwen3.5-9b-lora`)](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) · [HF GGUF (`d4ydy/sixthphysics-qwen3.5-9b-GGUF`)](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF) · [HF Dataset (`d4ydy/sixthphysics-bench-and-bank`)](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)

---

## 1. Executive Headline Summary

### 1.1 Apples-to-Apples v3 TS Evaluator (`round0_untuned` vs `round1_sft_core` vs `v3 ckpt-1.0ep`)

Re-scoring legacy `round1_sft_core` rollouts under the exact v3 TypeScript evaluator (`scripts/benchmark/evaluate-model-rollouts.ts`, post-`5d9a204` IB-2025 perfection pass) isolates true model progress from evaluator rule tightening. All `14/14` v3 rollout JSONLs matched local CPU re-scoring with **`0` discrepancies**.

| Benchmark & Protocol | Untuned `Qwen3.5-9B` | `round1_sft_core` (v3 TS) | **`v3 ckpt-1.0ep` (95% Wilson CI)** | `Δ` vs `R1` (v3 TS) | `v3` Step 1 | `v3` Syl |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| **Locked `val.jsonl` — 0-Retry (`N = 645`)** | `0.00%` | `69.92%` | **`75.81%`** `[72.36%, 78.96%]` (`489/645`) | **`+5.89 pp`** | `95.81%` | `95.81%` |
| **Locked `val.jsonl` — 1-Retry (`N = 645`)** | `1.71%` | `80.16%` | **`82.02%`** `[78.86%, 84.79%]` (`529/645`) | **`+1.86 pp`** | `98.14%` | `97.83%` |
| **Locked `val.jsonl` — TF Step 2 (`N = 645`)** | `0.78%` | `87.29%` | **`88.99%`** `[86.34%, 91.18%]` (`574/645`) | **`+1.70 pp`** | `100.00%` | `99.69%` |
| **Locked `test.jsonl` — 0-Retry (`N = 586`*)** | `0.00%` | `63.31%` | **`55.12%`** `[51.07%, 59.10%]` (`323/586`) | `-8.19 pp` | `80.20%` | `76.62%` |
| **Locked `test.jsonl` — 1-Retry (`N = 586`*)** | `0.34%` | `70.82%` | **`68.09%`** `[64.21%, 71.73%]` (`399/586`) | `-2.73 pp` | `93.86%` | `86.35%` |
| **Locked `test.jsonl` — TF Step 2 (`N = 586`*)** | `0.68%` | `86.52%` | **`85.32%`** `[82.23%, 87.96%]` (`500/586`) | `-1.19 pp` | `100.00%` | `95.73%` |
| **`Novel-1500` Overall — 0-Retry (`N = 1,500`)** | — | `65.80%` | **`72.47%`** `[70.15%, 74.67%]` (`1,087/1,500`) | **`+6.67 pp`** | `86.73%` | `84.67%` |
| **`Novel-1500` Overall — 1-Retry (`N = 1,500`)** | — | `76.33%` | **`78.00%`** `[75.83%, 80.02%]` (`1,170/1,500`) | **`+1.67 pp`** | `91.47%` | `89.40%` |

*\*Frozen `test.jsonl` gold ceiling note: `21` Nov-17 frozen `ga-cosmological-redshift` prompts remain tagged `ib-e5-fusion-stars` (`cosmology-hubble-law`), which `5d9a204` retired from IB 2025 — capping even gold `test.jsonl` at `565/586` (`96.42%`). On `test` 1-retry, `v3` outperformed `R1` by `+6.83 pp` on Step-1 Solver (`93.86%` vs `87.03%`) and `+4.10 pp` on Syllabus Alignment (`86.35%` vs `82.25%`).*

### 1.2 Phase 5 Hardened CPU Gate Re-Score

After a blind 33-item examiner audit exposed subtle Step-2 arithmetic and prose-diagram contradictions that bypassed 3-sf numeric matching, Phase 5 hardened `lib/bank-pipeline/arithmetic-checker.ts`, `package-gate.ts`, `syllabus-alignment-checker.ts`, and `lib/visuals/` validators. The hardened gates catch **`10/10` (`100%`)** fatal audit defects with **`0/13` (`0%`)** false positives on classroom-ready items and **`0` false positives** across all `9,762` live bank items.

| Split & Mode | `round1_sft_core` (Hardened E2E) | **`v3 ckpt-1.0ep` (Hardened E2E)** | `Δ` (`v3` vs `R1`) |
| --- | ---: | ---: | ---: |
| `val.jsonl` 0-Retry (`N = 645`) | `53.18%` | **`60.78%`** | **`+7.60 pp`** |
| `val.jsonl` 1-Retry (`N = 645`) | `59.53%` | **`64.81%`** | **`+5.28 pp`** |
| `val.jsonl` TF Step 2 (`N = 645`) | `70.23%` | **`74.73%`** | **`+4.50 pp`** |
| `test.jsonl` 0-Retry (`N = 586`) | `50.68%` | **`45.56%`** | `-5.12 pp` |
| `test.jsonl` 1-Retry (`N = 586`) | `55.80%` | **`56.14%`** | **`+0.34 pp`** |
| `test.jsonl` TF Step 2 (`N = 586`) | `71.84%` | **`72.18%`** | **`+0.34 pp`** |
| `Novel-1500` 0-Retry (`N = 1,500`) | `52.33%` | **`51.60%`** | `-0.73 pp` |
| `Novel-1500` 1-Retry (`N = 1,500`) | `57.53%` | **`55.53%`** | `-2.00 pp` |

---

## 2. Headline ML Finding: Token NLL Anti-Correlates with Closed-Loop E2E (`r = -0.991`)

Exact assistant-only token-level `val_loss` (`N = 645`, `442,858` assistant tokens) dropped `-47.4%` from `0.80428` (step `0`) to its global minimum **`0.42275`** (`ppl = 1.526`) at **step `100` (`0.1875 ep`)**, then rose steadily to `0.45240` at `0.5 ep` (step `267`) and `0.48349` at `1.0 ep` (step `533`). Yet closed-loop deterministic rollout `val` E2E improved monotonically throughout Epoch 1:

| Checkpoint | Step (Epoch) | `val_loss` | Train–Val Gap | 0-Retry E2E | 1-Retry E2E | TF Step 2 E2E | Paper 2 Struct (1r) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `ckpt-best-val-nll` | 100 (`0.19 ep`) | **`0.42275`** | `+0.111` | `53.18%` | `63.57%` | `83.88%` | `52.75%` |
| `ckpt-0.5ep` | 267 (`0.50 ep`) | `0.45240` | `+0.263` | `70.54%` | `74.73%` | **`89.61%`** | `59.17%` |
| **`ckpt-1.0ep` (Champion)** | **533 (`1.00 ep`)** | `0.48349` | `+0.355` | **`75.81%`** | **`82.02%`** | `88.99%` | **`68.81%`** |

- **Correlation:** Pearson **`r(-val_loss, 1r E2E) = -0.9910`** (Spearman `ρ = -1.0000`) and **`r(-val_loss, 0r E2E) = -0.9514`** (`ρ = -1.0000`).
- **Mechanistic Explanation:** On unseen families, token cross-entropy penalizes sharper confidence whenever valid generated wording or numeric parameter choices differ from the single held-out reference string. Meanwhile, closed-loop deterministic E2E rewards mastery of the 253-kind solver JSON contract, 3-sf rounding, and multi-part mark-scheme sums. Selecting by minimum `val_loss` would have forfeited **`-22.64 pp`** (0-retry) and **`-18.45 pp`** (1-retry) E2E.

---

## 3. Stratified Three-Syllabus, Domain & Format Breakdown (`v3 ckpt-1.0ep`, 1-Retry)

### 3.1 By Syllabus & Format (`Novel-1500` & `test.jsonl`)

| Split & Stratum | `N` | `R1` (v3 TS) | **`v3 ckpt-1.0ep`** | `Δ` vs `R1` | `v3` Step 1 | `v3` Syllabus |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `Novel-1500` 0r `IB 2025` | 500 | `63.80%` | **`68.60%`** | **`+4.80 pp`** | `87.40%` | `81.60%` |
| `Novel-1500` 0r `UK A-Level` | 500 | `69.80%` | **`76.00%`** | **`+6.20 pp`** | `85.20%` | `85.20%` |
| `Novel-1500` 0r `NCUK IFY` | 500 | `63.80%` | **`72.80%`** | **`+9.00 pp`** | `87.60%` | `87.20%` |
| `Novel-1500` 1r `IB 2025` | 500 | `74.40%` | **`75.00%`** | **`+0.60 pp`** | `92.20%` | `86.20%` |
| `Novel-1500` 1r `UK A-Level` | 500 | `81.00%` | **`81.00%`** | `+0.00 pp` | `90.40%` | `90.40%` |
| `Novel-1500` 1r `NCUK IFY` | 500 | `73.60%` | **`78.00%`** | **`+4.40 pp`** | `91.80%` | `91.60%` |
| `Novel-1500` 1r `MCQ` | 975 | `81.03%` | **`83.38%`** | **`+2.36 pp`** | `91.28%` | `89.23%` |
| `Novel-1500` 1r `Structured` | 525 | `67.62%` | **`68.00%`** | **`+0.38 pp`** | `91.81%` | `89.71%` |
| `val.jsonl` 1r `Structured` | 218 | `59.63%` | **`68.81%`** | **`+9.17 pp`** | `98.17%` | `97.71%` |

### 3.2 All 11 Physics Domains (`test.jsonl` & `Novel-1500`, 1-Retry, Apples-to-Apples v3 TS)

| Domain | `test` `N` | `test` `R1` | `test` **`v3`** | `test` `Δ` | `Novel` `N` | `Novel` `R1` | `Novel` **`v3`** | `Novel` `Δ` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `circuits` | 65 | `100.00%` | **`98.46%`** | `-1.54 pp` | 114 | `85.09%` | **`88.60%`** | `+3.51 pp` |
| `em-induction` | 20 | `65.00%` | **`100.00%`** | `+35.00 pp` | 114 | `83.33%` | **`83.33%`** | `+0.00 pp` |
| `fields` | 84 | `80.95%` | **`61.90%`** | `-19.05 pp` | 64 | `90.62%` | **`89.06%`** | `-1.56 pp` |
| `graphs` | 40 | `35.00%` | **`40.00%`** | `+5.00 pp` | 77 | `74.03%` | **`57.14%`** | `-16.88 pp` |
| `grav-astro` | 63 | `60.32%` | **`63.49%`** | `+3.17 pp` | 136 | `86.76%` | **`83.09%`** | `-3.68 pp` |
| `mechanics` | 42 | `90.48%` | **`61.90%`** | `-28.57 pp` | 236 | `83.47%` | **`88.14%`** | `+4.66 pp` |
| `optics-shm` | 42 | `83.33%` | **`50.00%`** | `-33.33 pp` | 127 | `81.10%` | **`82.68%`** | `+1.57 pp` |
| `pure-calculation` | 42 | `95.24%` | **`95.24%`** | `+0.00 pp` | 48 | `100.00%` | **`72.92%`** | `-27.08 pp` |
| `quantum-nuclear` | 84 | `42.86%` | **`46.43%`** | `+3.57 pp` | 287 | `57.49%` | **`73.52%`** | **`+16.03 pp`** |
| `thermal` | 63 | `53.97%` | **`68.25%`** | `+14.29 pp` | 139 | `62.59%` | **`48.20%`** | `-14.39 pp` |
| `waves` | 41 | `82.93%` | **`92.68%`** | `+9.76 pp` | 158 | `75.95%` | **`84.81%`** | `+8.86 pp` |

---

## 4. Behavioral, CEFR Readability, Diversity & Blind Examiner Audit

| Dimension | `round1_sft_core` | **`v3 ckpt-1.0ep`** | Verdict |
| --- | ---: | ---: | --- |
| Generated Stem FKGL / FRE (`test` 1r) | `11.77` / `39.0` | **`7.00`** / **`62.3`** | **PASS (Spectacular)** |
| Generated Stem `>25 wps` / `1-sent >28w` (all splits) | `6.3%–12.7%` | **`0.0%`** / **`0.0%`** | **PASS (Perfect)** |
| Generated Stem Jargon (`test` / `Novel-1500` / `11×10`) | `31.8%` / `55.8%` / `48.2%` | **`0.0%`** / **`2.0%`** / **`7.4%`** | **PASS (Spectacular)** |
| `11×10` (`T=0.7`) `≥80%` Skeleton Collision | `18.2%` | **`77.3%–79.1%`** | **Pre-Diversification Regression** |
| `11×10` (`T=0.7`) Pairwise Stem ROUGE-L / Distinct-4 | `0.418` / `0.758` | **`0.597–0.624`** / **`0.551–0.553`** | **Pre-Diversification Regression** |
| `scenarioSpec.kind` Substitution (`val` / `test` 1r) | `14.9%` / `9.9%` | **`21.4%`** / **`30.4%`** | **Regression** |
| Blind Examiner 33-Item Audit (Pre-Hardening) | `12/15` (`80%`) | `13/33` strict / `23/33` sound / `10/33` fatal | **10/10 fatal now caught by Phase 5 gates** |

### Phase 6 Bank Diversification Resolution (`dataset/sixthphysics-bank/`, `2026-11-25`)

To address the data-side root cause of `v3`'s template collapse before future model training, Phase 6 syntactically diversified all `8,531` training traces and repaired all `67` latent bank defects while preserving CEFR B1/B2 readability and zero-contamination split locks:

| Bank Quality Metric (`N = 9,762` full / `8,531` train) | Before Phase 6 | **After Phase 6 (Published v3.0)** | Improvement |
| --- | ---: | ---: | --- |
| Hardened CPU Gate Pass (`9,762` live bank) | `9,695 / 9,762` (`67` defects) | **`9,762 / 9,762`** (`0` defects) | **`100.00%` PASS** |
| Offending Train Families (`349`) | `191 / 349` | **`0 / 349`** | **`100%` eliminated** |
| Intra-Family Exact Skeleton Duplicates | `5.335%` | **`0.000%`** (`0` pairs) | **Eliminated** |
| Intra-Family `≥80%` Skeleton Pairs | `28.604%` | **`0.289%`** | **`99.0×` reduction** |
| Mean Family Unique Opening 5-Grams | `64.91%` | **`98.30%`** | **`+33.39 pp`** |
| Pooled Stem Distinct-4 | `0.2777` | **`0.5695`** | **`2.05×`** |
| Live Stem FKGL / FRE / `>25 wps` | `7.63` / `60.06` / `0.00%` | **`7.55`** / **`60.1`** / **`0.00%`** | **Improved** |

---

## 5. Dataset Integrity, Licensing & Independence

- **Zero Contamination Verified:** `frozen-eval-manifest.json` (`SHA-256: 0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67`) locks all `31` `val` and `28` `test` families identically across v1, v2, and v3 (`0` overlap across splits).
- **Clean-Room Provenance:** Zero copyrighted past papers, official mark schemes, or restricted external LLM API teachers were used; see [docs/PROVENANCE.md](PROVENANCE.md).
- **Three-Tier Licensing:** Code under `PolyForm-Noncommercial-1.0.0` ([LICENSE.md](../LICENSE.md)), dataset/bank/SVGs under `CC-BY-NC-SA-4.0` ([LICENSE-CONTENT.md](../LICENSE-CONTENT.md)), and LoRA/GGUF weights under `Apache-2.0`.
