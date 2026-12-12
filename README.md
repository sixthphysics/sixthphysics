# SixthPhysics

**Neuro-symbolic pre-university physics question engine, `Qwen/Qwen3.5-9B` v3 CEFR LoRA adapter, and 9,762-question solver-verified practice bank for IB Physics (2025), UK A-Level, and NCUK IFY.**

[Live Practice App](https://sixthphysics.co.uk) · [Legal & Privacy](https://sixthphysics.co.uk/legal/) · [Provenance](docs/PROVENANCE.md) · [Hugging Face LoRA Model](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) · [Hugging Face GGUF Quants](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF) · [Hugging Face Dataset](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank) · [Model Card](docs/QWEN35_MODEL_CARD.md) · [Benchmark Report](docs/UCAS_AND_BENCHMARK_REPORT.md)

> **Clean-Room Provenance & Independence Notice:** All `9,762` questions, deterministic SVG diagrams, mark schemes, and training traces in SixthPhysics are generated from scratch by deterministic TypeScript physics solvers and verified against analytical constraints — **zero copyrighted past papers, official data booklets, or third-party commercial AI API teachers** (Gemini, OpenAI, or Anthropic) were used in dataset creation or distillation (see [docs/PROVENANCE.md](docs/PROVENANCE.md)). This work, website, dataset, and software have been developed independently from and are not endorsed by the International Baccalaureate Organization. *International Baccalaureate*, *Baccalauréat International*, *Bachillerato Internacional* and *IB* are registered trademarks owned by the International Baccalaureate Organization. SixthPhysics is likewise independent from and not affiliated with or endorsed by AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK.

![SixthPhysics light mode practice desk showing a banked-curve bobsleigh question with deterministic SVG physics diagram and KaTeX options](docs/assets/practice-light.png)

## What's New in SixthPhysics v3.0

- **Full Three-Syllabus v3 Bank (`9,762` verified items; `253` solver kinds across `11` domains):** Expanded from `7,643` to `9,762` solver-verified items (`6,143` Paper 1 MCQs + `3,619` Paper 2 multipart structured questions), with `4,421` curated, family-interleaved practice items live at [sixthphysics.co.uk](https://sixthphysics.co.uk) (`2,613` IB Physics 2025, `3,565` UK A-Level including all 5 AQA Options `3.9`–`3.13` & Required Practicals RP1–RP12, and `2,539` NCUK IFY `IFYPH005`).
- **CEFR B1/B2 Readability + Phase 6 Syntactic Diversification:** Live bank stems reach `FKGL 7.55` / `FRE 60.1` with **`0.00%` sentences `>25` words**, **`0.00%` exact intra-family skeleton duplicates** (`5.335% → 0.000%`), a **`99.0×` reduction** in `≥80%` intra-family skeleton pairs (`28.604% → 0.289%`), `0/349` offending training families, and `2.05×` higher Stem Distinct-4 (`0.2777 → 0.5695`).
- **Phase 5 Hardened CPU Verification Gates (`9,762 / 9,762` = `100.00%` PASS):** Added inline worked-solution arithmetic verification (`lib/bank-pipeline/arithmetic-checker.ts`), prose-to-diagram consistency checks, physical sanity guards, and strict three-syllabus alignment checks — catching `10/10` (`100%`) fatal defects from a blind 33-item examiner audit with `0/13` false positives and repairing all `67` latent bank formatting defects.
- **Consolidated `Qwen/Qwen3.5-9B` v3 CEFR LoRA (`ckpt-1.0ep`):** Trained on `8,531` CEFR-rewritten traces (`349` families) on Modal H100 (`r=32, alpha=64`, `58.2M` trainable parameters = `0.61%`), slashing generated stem FKGL `11.77 → 7.00` and forced-industry jargon `31.8% → 0.0%` (`test`) while winning locked `val.jsonl` (`82.02%` vs `80.16%` 1-retry) and out-of-sample `Novel-1500` (`78.00%` vs `76.33%` 1-retry) apples-to-apples.
- **Custom Domain, Onboarding, Streaks & Legal/GDPR Suite:** Live at [`https://sixthphysics.co.uk`](https://sixthphysics.co.uk) with 3-step syllabus onboarding, local daily streak tracking, PECR-safe storage controls, `/legal/`, and optional free AI auto-grading for long-answer structured questions.

## Why SixthPhysics

General-purpose LLMs routinely hallucinate multi-step physics algebra, mix incompatible specification constants (`g = 9.8 m s^-2` on IB Physics vs `g = 9.81 m s^-2` on UK A-Level and NCUK IFY), or leak target answers inside diagrams.

SixthPhysics separates **pedagogical authoring** from **exact physical computation**. A fine-tuned [`Qwen/Qwen3.5-9B`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) LoRA proposes typed problem specifications, a deterministic TypeScript solver computes exact quantities and renders non-leaking SVG figures across `11` physics domains (`253` solver kinds), and an automated verification gate enforces 3-significant-figure agreement, inline worked-solution arithmetic validity, distractor uniqueness, mark-scheme balance, and three-syllabus compliance.

Every verified trace feeds two outputs simultaneously:

1. **Zero-API-key static study app ([sixthphysics.co.uk](https://sixthphysics.co.uk))** — `4,421` curated, family-balanced practice items (from the `9,762`-item verified bank) with deterministic SVGs, KaTeX typography, inline distractor trap callouts, interactive `M1`/`A1` self-marking chips, optional free AI auto-grading, timed mock exams, printable PDF mock paper maker, local streaks, and domain-grouped formula sheets.
2. **Distilled neuro-symbolic physics model ([LoRA](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) · [GGUF Quants](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF))** — assistant-masked `bf16` LoRA (`r=32, alpha=64`, `58.2M` trainable parameters = `0.61%`, vision tower frozen) trained on contamination-free family-grouped harness traces on Modal `NVIDIA H100 80GB HBM3`, plus merged `Q4_K_M` / `Q6_K` / `Q8_0` GGUF builds for local Ollama and `llama.cpp` inference.

## Practice Desk Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/mcq-trap-dark.png" alt="Dark mode MCQ feedback showing wrong answer common-trap callout, correct option, and KaTeX worked solution with A1 mark scheme" />
      <br />
      <sub><b>Dark mode & diagnostic feedback:</b> white studio SVG plate, inline <code>Common trap</code> distractor explanation, and collapsible KaTeX worked solution.</sub>
    </td>
    <td width="50%">
      <img src="docs/assets/standing-wave-ib-light.png" alt="IB Physics 2025 mode showing a deterministic standing-wave harmonic SVG diagram and topic filters" />
      <br />
      <sub><b>Multi-syllabus & SVG engine:</b> instant switching across IB Physics 2025, UK A-Level, and NCUK IFY with deterministic physics figures and topic filters.</sub>
    </td>
  </tr>
</table>

## Neuro-Symbolic Architecture

```mermaid
flowchart LR
    P["Syllabus, Domain & Concept Prompt"] --> S1["Turn 1: propose_scenario (Qwen3.5-9B v3)"]
    S1 --> H["TypeScript Physics Solver + SVG Guard (253 kinds)"]
    H --> R["Verified Receipt (exact & 3-sf quantities)"]
    R --> S2["Turn 2: author_package (Qwen3.5-9B v3)"]
    S2 --> G["3-SF, Inline Arithmetic, Prose-Diagram & 3-Syllabus Gate"]
    G --> Q["Verified Question + SVG + Mark Scheme"]
```

- **Turn 1 (`propose_scenario`):** Emits a typed `scenarioSpec`, student-hidden unknowns (`hiddenQuantities`), and a pre-solve `questionPlan`.
- **Deterministic Solver & SVG Non-Leakage Guard:** Executes exact TypeScript physics solvers, renders student-safe SVGs guaranteed not to expose hidden unknowns, and returns `verifiedQuantities` + `formattedQuantities3sf`.
- **Turn 2 (`author_package`) & Hardened Verification Gate:** Authors the MCQ or multipart structured package conditioned on the receipt, then validates 3-sig-fig numerical match, inline worked-solution arithmetic, prose-to-diagram alignment, unique distractors, exact `M1`/`A1` mark totals, and syllabus/gravity rules.

## Verified Benchmark Results (`Qwen/Qwen3.5-9B` v3 CEFR LoRA)

All splits are strictly **family-grouped** (`frozen-eval-manifest.json` SHA-256 `0a0d1bc0...` locked across v1–v3: `349` train / `31` val / `28` test families; `0` overlap across `itemId`, `traceId`, and concept archetypes). Champion `v3 ckpt-1.0ep` (`8,531` CEFR-rewritten traces, `533` steps, `1.0` epoch) was selected strictly on held-out `val.jsonl` (`N = 645`) before locked evaluation on `test.jsonl` (`N = 586`) and out-of-sample `Novel-1500` (`500` IB 2025, `500` UK A-Level, `500` NCUK IFY, disjoint seeds). All 14 v3 rollout JSONLs were independently re-scored locally on CPU with **`0` discrepancies**.

### Apples-to-Apples v3 TS Evaluator (`round0_untuned` vs `round1_sft_core` vs `v3 ckpt-1.0ep`)

| Benchmark & Protocol | Untuned `Qwen3.5-9B` E2E | `round1_sft_core` E2E (v3 TS) | **`v3 ckpt-1.0ep` E2E (95% Wilson CI)** | `v3` vs `R1` | `v3` Syllabus Align |
| --- | ---: | ---: | --- | ---: | ---: |
| **Locked `val.jsonl` — 0-Retry** (`N = 645`) | `0.00%` | `69.92%` | **`75.81%`** `[72.36%, 78.96%]` (`489/645`) | **`+5.89 pp`** | `95.81%` |
| **Locked `val.jsonl` — 1-Retry** (`N = 645`) | `1.71%` | `80.16%` | **`82.02%`** `[78.86%, 84.79%]` (`529/645`) | **`+1.86 pp`** | `97.83%` |
| **Locked `val.jsonl` — TF Step 2** (`N = 645`) | `0.78%` | `87.29%` | **`88.99%`** `[86.34%, 91.18%]` (`574/645`) | **`+1.70 pp`** | `99.69%` |
| **Locked `test.jsonl` — 0-Retry** (`N = 586`*) | `0.00%` | `63.31%` | **`55.12%`** `[51.07%, 59.10%]` (`323/586`) | `-8.19 pp` | `76.62%` |
| **Locked `test.jsonl` — 1-Retry** (`N = 586`*) | `0.34%` | `70.82%` | **`68.09%`** `[64.21%, 71.73%]` (`399/586`) | `-2.73 pp` | `86.35%` |
| **Locked `test.jsonl` — TF Step 2** (`N = 586`*) | `0.68%` | `86.52%` | **`85.32%`** `[82.23%, 87.96%]` (`500/586`) | `-1.19 pp` | `95.73%` |
| **`Novel-1500` Overall — 0-Retry** (`N = 1,500`) | — | `65.80%` | **`72.47%`** `[70.15%, 74.67%]` (`1,087/1,500`) | **`+6.67 pp`** | `84.67%` |
| **`Novel-1500` Overall — 1-Retry** (`N = 1,500`) | — | `76.33%` | **`78.00%`** `[75.83%, 80.02%]` (`1,170/1,500`) | **`+1.67 pp`** | `89.40%` |

*\*Locked `test.jsonl` has a **`96.42%` (`565/586`) gold ceiling** under IB 2025 rules because `21` frozen Nov-17 `ga-cosmological-redshift` prompts remain tagged `ib-e5-fusion-stars` (`cosmology-hubble-law` was retired from IB 2025 in commit `5d9a204`). Under the stricter **Phase 5 hardened CPU gates** (inline arithmetic + prose-diagram + Bohr-SL checks), 1-retry E2E is **`64.81%` vs `59.53%`** on `val`, **`56.14%` vs `55.80%`** on `test`, and **`55.53%` vs `57.53%`** on `Novel-1500`.*

**`Novel-1500` by Syllabus (1-Retry Closed-Loop, `v3 ckpt-1.0ep`):**
- **IB Physics 2025 (`N = 500`):** **`75.00%`** E2E (`+0.60 pp` vs R1 v3 TS) · **`86.20%`** syllabus alignment
- **UK A-Level Physics (`N = 500`):** **`81.00%`** E2E (`+0.00 pp` vs R1 v3 TS) · **`90.40%`** syllabus alignment
- **NCUK IFY Physics (`N = 500`):** **`78.00%`** E2E (**`+4.40 pp`** vs R1 v3 TS) · **`91.60%`** syllabus alignment

**Key Scientific Findings & Honest Limitations:**
- **Token NLL Anti-Correlates with Closed-Loop E2E (`r = -0.991`, Spearman `ρ = -1.000`):** Validation cross-entropy bottomed out at step `100` (`0.19 ep`, `val_loss = 0.4228`) and rose to `0.4835` at `1.0 ep` (step `533`), yet deterministic `val` 1-retry E2E climbed monotonically from `63.57% → 74.73% → 82.02%` (`+18.45 pp`). Stopping by token NLL alone would have forfeited `-18.45 pp` E2E.
- **CEFR B1/B2 Prose Transfer:** Generated stem FKGL dropped `11.77 → 7.00`, FRE rose `39.0 → 62.3`, `>25`-word sentences dropped to **`0.0%` across every split**, and forced-industry jargon dropped `31.8% → 0.0%` (`test`) and `55.8% → 2.0%` (`Novel-1500`).
- **Known Pre-Diversification Caveat:** `v3 ckpt-1.0ep` was trained on the Phase 2 CEFR-rewritten bank *before* Phase 6 syntactic diversification. Consequently, at `T = 0.7` (`11×10` diagnostic), it exhibits template/skeleton collapse (`≥80%` skeleton collision `77.3%–79.1%`) and higher `scenarioSpec.kind` substitution (`30.4%` on `test`). A blind 33-item examiner audit also surfaced `10/33` subtle Step-2 physics/arithmetic defects that passed pre-hardening gates — all **`10/10` (`100%`)** are now caught by the Phase 5 hardened CPU gates (`0/13` false positives), and the Phase 6 diversified `9,762`-item bank is published for the next retrain. See [docs/UCAS_AND_BENCHMARK_REPORT.md](docs/UCAS_AND_BENCHMARK_REPORT.md) and [docs/QWEN35_MODEL_CARD.md](docs/QWEN35_MODEL_CARD.md) for complete audits.

## Three-Syllabus Question Bank (`9,762` Verified Items)

Multi-syllabus crosswalk items carry specification tags for every compatible curriculum (`6,143` Paper 1 MCQs + `3,619` Paper 2 multipart structured questions; `100%` hardened-gate verified; published at [d4ydy/sixthphysics-bench-and-bank](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)):

| Syllabus | Specification & Gravity | Full Bank Tagged | Live App Curated | Level & Format Breakdown (Full Bank) | Scope |
| --- | --- | ---: | ---: | --- | --- |
| **IB Physics (2025)** | First Assessment 2025 (`g = 9.8 m s^-2`, retired 2016 excluded) | **7,002** | **2,613** | `3,257` SL · `3,745` HL (`4,453` MCQ / `2,549` Struct) | Tools + Themes A–E |
| **UK A-Level Physics** | DfE Core + AQA 7407/7408 + OCR/Edexcel (`g = 9.81 m s^-2`) | **8,297** | **3,565** | `2,552` Y12 · `5,745` Y13 (`5,140` MCQ / `3,157` Struct) | Sections 1–8 + Options `3.9`–`3.13` + RP1–12 |
| **NCUK IFY Physics** | `IFYPH005` (`g = 9.81 m s^-2`) | **6,972** | **2,539** | `2,876` IFY · `2,171` S1 · `1,925` S2 (`4,318` MCQ / `2,654` Struct) | Modules AC1–AC8 |

**11 Physics Domains (`9,762` unique items, `253` solver kinds):** `mechanics` (1,050) · `quantum-nuclear` (950) · `circuits` (949) · `waves` (937) · `graphs` (936) · `pure-calculation` (931) · `thermal` (924) · `optics-shm` (851) · `fields` (846) · `em-induction` (696) · `grav-astro` (692).

## Generate New Questions with the Neuro-Symbolic Harness

Run the closed-loop 2-turn generator (`propose_scenario` -> deterministic TS physics solver + SVG guard -> `author_package` -> Phase 5 hardened 3-sf, inline arithmetic & 3-syllabus gate) locally on a fresh clone (zero `dataset/` download needed). Add `--out ./generated` to export `.json`, `.svg`, and `.md` files, or run `npm run generate:live -- --list-topics` to browse valid syllabus topics.

**1. Fastest path — Ollama GGUF `Q4_K_M` (`~5.7 GB`, MacBooks & 8 GB GPUs):**

```bash
ollama pull hf.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF:Q4_K_M
npm run generate:live -- --syllabus ib --level HL --topic ib-theme-c --format mcq --backend ollama --model hf.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF:Q4_K_M
```

**2. OpenAI-compatible local servers (`llama-server`, LM Studio, vLLM):**

```bash
npm run generate:live -- --backend openai --base-url http://127.0.0.1:8080/v1 --model sixthphysics-qwen3.5-9b --syllabus alevel --domain circuits --format structured
```

**3. 4-bit NF4 QLoRA directly from Hugging Face (`bitsandbytes` + `peft`, ~6–7 GB VRAM):**

```bash
npm run generate:live -- --backend hf --adapter d4ydy/sixthphysics-qwen3.5-9b-lora --quant 4bit --syllabus ncuk --topic AC2 --format mcq
```

**Model & Quantization Options** ([`d4ydy/sixthphysics-qwen3.5-9b-GGUF`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF) · [`d4ydy/sixthphysics-qwen3.5-9b-lora`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora)):

| Option | Artifact | Approx. Size | Est. Memory (8K ctx) | Best Hardware Fit |
| --- | --- | ---: | --- | --- |
| **`Q4_K_M`** *(default)* | [`sixthphysics-qwen3.5-9b-Q4_K_M.gguf`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF/blob/main/sixthphysics-qwen3.5-9b-Q4_K_M.gguf) | `~5.68 GB` | ~7.5 GB RAM/VRAM | 8 GB GPUs, Apple Silicon MacBooks, Ollama |
| **`Q6_K`** | [`sixthphysics-qwen3.5-9b-Q6_K.gguf`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF/blob/main/sixthphysics-qwen3.5-9b-Q6_K.gguf) | `~7.36 GB` | ~9.5 GB RAM/VRAM | 10–12 GB GPUs, 16 GB MacBooks (near-lossless) |
| **`Q8_0`** | [`sixthphysics-qwen3.5-9b-Q8_0.gguf`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF/blob/main/sixthphysics-qwen3.5-9b-Q8_0.gguf) | `~9.53 GB` | ~11.5 GB RAM/VRAM | 12–16 GB GPUs, 16+ GB RAM (max GGUF precision) |
| **`4-bit NF4 + LoRA`** | [`d4ydy/sixthphysics-qwen3.5-9b-lora`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) | `232.8 MB` adapter | ~6–7 GB VRAM | 8+ GB NVIDIA CUDA GPUs (`bitsandbytes` + `peft`) |
| **`bf16 + LoRA`** | [`d4ydy/sixthphysics-qwen3.5-9b-lora`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) | `232.8 MB` adapter | ~19–22 GB VRAM | 24+ GB GPUs / H100 (exact benchmark precision) |

## Quickstart

Requires **Node.js 22+** and **npm 10+**.

```bash
git clone https://github.com/sixthphysics/sixthphysics.git
cd sixthphysics
npm ci

# Start the local practice & mock exam UI (http://127.0.0.1:3000)
npm run dev

# Export the static GitHub Pages bundle (dist-pages/)
npm run build:pages

# Run lint, TypeScript type checks, and full Jest test suite (82 suites, 924 tests)
npm run lint && npm run type-check && npm test
```

> **Static bank data:** Compiled bank chunks (`public/sixthphysics-data/`) and raw dataset splits (`dataset/`) are gitignored to keep the source repository lightweight. Download the synthetic v3 bank and splits from [d4ydy/sixthphysics-bench-and-bank](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank) or regenerate them locally via `scripts/bank-generation/`, then run `npm run compile:bank-web`. For `Qwen/Qwen3.5-9B` PEFT inference and Modal H100 LoRA training, see [training/qwen35/README.md](training/qwen35/README.md) and [docs/QWEN35_MODEL_CARD.md](docs/QWEN35_MODEL_CARD.md).

## Repository Map

| Directory / Document | Purpose |
| --- | --- |
| `app/`, `components/sixthphysics/`, `lib/sixthphysics-web/` | Next.js static practice desk, onboarding & streaks, timed mock engine, PDF paper studio, KaTeX & SVG math renderer, `/legal/` |
| `lib/visuals/` | Deterministic physics solvers and non-leaking SVG engines across `11` domains (`253` kinds) |
| `lib/constants/syllabi/` | IB 2025, UK A-Level, and NCUK IFY catalogues, rules, and crosswalk definitions |
| `lib/live-generator/`, `scripts/generate-with-model.ts` | 1-command closed-loop live question generator CLI (`ollama`, `openai`, `hf` NF4) |
| `lib/bank-pipeline/`, `scripts/bank-generation/` | Multi-domain question generators, Phase 5 hardened gates (`arithmetic-checker.ts`), family-grouped split compiler, schema exporter |
| `lib/benchmark/`, `scripts/benchmark/` | SixthPhysics-Bench Step 1 solver CLI, hardened 3-sf rollout evaluator, and `Novel-1500` generator |
| `scripts/static-site/` | Web chunk compiler (`compile:bank-web`) and GitHub Pages exporter (`build:pages`) |
| `training/qwen35/` | Modal H100 v3 CEFR LoRA training (`modal_v3_cefr_train.py`), Modal CPU GGUF quantizer, local NF4 bridge, and report pipeline |
| `docs/QWEN35_MODEL_CARD.md`, `docs/UCAS_AND_BENCHMARK_REPORT.md` | Full Hugging Face v3 model card, apples-to-apples & hardened-gate tables, loss-curve analysis, and blind examiner audit |
| `docs/PROVENANCE.md`, `docs/DPIA_AI_GRADER.md`, `NOTICE.md` | Clean-room lineage audit, cryptographic SHA-256 dataset ledger, AI grader DPIA, and three-tier licensing notices |

## Sponsored Free AI Grading

<p>
  <a href="https://apicuts.ai">
    <img src="public/apicuts-logo.svg" alt="APIcuts.ai logo" width="24" height="24" align="absmiddle" />
  </a>
  &nbsp;<strong>We thank <a href="https://apicuts.ai">APIcuts.ai</a> for providing us with a sponsored inference account for free AI grading of long-answer questions on <a href="https://sixthphysics.co.uk">sixthphysics.co.uk</a>.</strong>
</p>

Students practising long-answer structured questions or reviewing Timed Mocks on [sixthphysics.co.uk](https://sixthphysics.co.uk) can optionally auto-grade written working against SixthPhysics's solver-verified `M1`/`A1` mark schemes with zero API keys or sign-up required (see our [Privacy Notice](https://sixthphysics.co.uk/legal/#privacy) and [AI Grader DPIA](docs/DPIA_AI_GRADER.md)), with instant manual self-marking always available as an offline/quota fallback.

## License, Contact & Independence Disclaimer

SixthPhysics uses a three-tier licensing model (see [NOTICE.md](NOTICE.md) for full details and required attributions):

- **Source-available code** (TypeScript physics solvers in `lib/visuals/`, SVG renderer, Next.js app, bank pipeline, and verification harness): **[PolyForm Noncommercial License 1.0.0](LICENSE.md)** — source-available (non-OSI) for students, teachers, schools, personal study, and non-commercial research; **no commercial use**.
- **Question bank, dataset & rendered SVG diagrams** (`sixthphysics.co.uk` and [`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)): **[CC BY-NC-SA 4.0](LICENSE-CONTENT.md)** (Attribution-NonCommercial-ShareAlike 4.0 International).
- **Open-weight fine-tuned model weights** ([`d4ydy/sixthphysics-qwen3.5-9b-lora`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) & [`d4ydy/sixthphysics-qwen3.5-9b-GGUF`](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF)): **Apache-2.0** (matching upstream `Qwen/Qwen3.5-9B`, `Copyright 2026 Alibaba Cloud`).

For trademark questions, copyright/DMCA notices, permission enquiries, or data-protection requests, email **[legal@sixthphysics.co.uk](mailto:legal@sixthphysics.co.uk)** (24-hour acknowledgement, 48-hour good-faith resolution) or review [`https://sixthphysics.co.uk/legal/`](https://sixthphysics.co.uk/legal/).

This work, website, dataset, and software have been developed independently from and are not endorsed by the International Baccalaureate Organization. *International Baccalaureate*, *Baccalauréat International*, *Bachillerato Internacional* and *IB* are registered trademarks owned by the International Baccalaureate Organization. SixthPhysics is likewise an independent synthetic practice project and is not affiliated with, endorsed by, or trained on copyrighted past papers or official mark schemes from AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK — all questions, SVG diagrams, and distillation traces are synthetically generated by SixthPhysics's deterministic physics solver (see [docs/PROVENANCE.md](docs/PROVENANCE.md)).
