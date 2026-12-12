---
base_model: Qwen/Qwen3.5-9B
datasets:
  - d4ydy/sixthphysics-bench-and-bank
library_name: peft
license: apache-2.0
language:
  - en
pipeline_tag: text-generation
tags:
  - physics
  - education
  - neuro-symbolic
  - tool-use
  - lora
  - qwen3_5
  - ib-physics
  - a-level-physics
  - ncuk-ify
  - benchmark
  - cefr
model-index:
  - name: SixthPhysics-Qwen3.5-9B-LoRA (v3 CEFR ckpt-1.0ep)
    results:
      - task:
          type: text-generation
          name: Neuro-Symbolic Physics Question Generation (Held-Out Val)
        dataset:
          name: SixthPhysics-Bench Locked Val (Family-Disjoint)
          type: sixthphysics-bench-val
          split: validation
        metrics:
          - name: End-to-End Verified (0-Retry)
            type: accuracy
            value: 75.81
          - name: End-to-End Verified (1-Retry Closed-Loop)
            type: accuracy
            value: 82.02
          - name: Teacher-Forced Step 2 Verified
            type: accuracy
            value: 88.99
      - task:
          type: text-generation
          name: Neuro-Symbolic Physics Question Generation (Locked Test)
        dataset:
          name: SixthPhysics-Bench Locked Test (Family-Disjoint)
          type: sixthphysics-bench-test
          split: test
        metrics:
          - name: End-to-End Verified (0-Retry)
            type: accuracy
            value: 55.12
          - name: End-to-End Verified (1-Retry Closed-Loop)
            type: accuracy
            value: 68.09
          - name: Syllabus Alignment (1-Retry Closed-Loop)
            type: accuracy
            value: 86.35
          - name: Teacher-Forced Step 2 Verified
            type: accuracy
            value: 85.32
      - task:
          type: text-generation
          name: Multi-Syllabus Out-of-Sample Physics Question Generation
        dataset:
          name: SixthPhysics-Bench Novel-1500 (IB / A-Level / NCUK)
          type: sixthphysics-bench-novel-1500
          split: test
        metrics:
          - name: End-to-End Verified (0-Retry)
            type: accuracy
            value: 72.47
          - name: End-to-End Verified (1-Retry Closed-Loop)
            type: accuracy
            value: 78.00
          - name: Syllabus Alignment (1-Retry Closed-Loop)
            type: accuracy
            value: 89.40
---

# SixthPhysics-Qwen3.5-9B-LoRA (v3 CEFR — Neuro-Symbolic Pre-University Physics Author)

**Live Practice App:** [sixthphysics.co.uk](https://sixthphysics.co.uk) · **Source Code:** [sixthphysics/sixthphysics](https://github.com/sixthphysics/sixthphysics) · **LoRA Adapter (`bf16`):** [d4ydy/sixthphysics-qwen3.5-9b-lora](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-lora) · **GGUF Quants (Ollama / `llama.cpp`):** [d4ydy/sixthphysics-qwen3.5-9b-GGUF](https://huggingface.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF) · **Dataset:** [d4ydy/sixthphysics-bench-and-bank](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)

> **Independence & Copyright Notice:** SixthPhysics is an independent, unofficial synthetic-data project not affiliated with, endorsed by, or trained on copyrighted past papers or official materials from the International Baccalaureate Organization (IBO), AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK. This model and its documentation have been developed independently from and are not endorsed by the International Baccalaureate Organization. *International Baccalaureate*, *Baccalauréat International*, *Bachillerato Internacional* and *IB* are registered trademarks owned by the International Baccalaureate Organization. No copyrighted material from IB, UK A-Level awarding bodies, or NCUK was used in training or distribution. Direct IP contact: [`legal@sixthphysics.co.uk`](mailto:legal@sixthphysics.co.uk).

## Overview

**SixthPhysics-Qwen3.5-9B-LoRA (v3 CEFR)** adapts [`Qwen/Qwen3.5-9B`](https://huggingface.co/Qwen/Qwen3.5-9B) (`Qwen3_5ForConditionalGeneration`, vision tower frozen, `enable_thinking=False`) to author solver-verified examination questions inside the **SixthPhysics two-turn deterministic physics & SVG harness** (`11` domains, `253` deterministic solver kinds).

Trained on the consolidated **`8,531`-trace CEFR B1/B2 v3 training split** (`349` family groups, `1.0` epoch / `533` steps, LoRA `r=32, alpha=64, dropout=0.10`, `58,195,968` trainable parameters = `0.6147%` of the 9.47B base model, adapter SHA-256 `e01677e3b702e884bdbd57c887ff9397ca3477c355f0b65aafa579b42a50c2b1`), the promoted champion (`ckpt-1.0ep`) was selected strictly on held-out `val.jsonl` (`N = 645`) over earlier checkpoints (`ckpt-best-val-nll` at step `100` and `ckpt-0.5ep` at step `267`) without peeking at `test.jsonl`.

It targets three pre-university physics specifications simultaneously:

1. **IB Physics (First Assessment 2025)** — SL & HL, Themes A–E (`g = 9.8 m s^-2`, strict exclusion of retired IB 2016 options/topics).
2. **UK A-Level Physics (DfE Core + AQA 7407/7408 + OCR/Edexcel)** — AS (Year 12) & Full A-Level (Year 13) (`g = 9.81 m s^-2`, including Options `3.9`–`3.13` and Required Practicals RP1–RP12).
3. **NCUK International Foundation Year (IFY) Physics (`IFYPH005`)** — Semesters 1 & 2 (`g = 9.81 m s^-2`, Modules AC1–AC8).

## Neuro-Symbolic Architecture

```mermaid
flowchart LR
    P["Syllabus + Domain + Concept Prompt"] --> S1["Qwen3.5-9B v3 Turn 1 (propose_scenario)"]
    S1 --> H["Deterministic TS Physics Solver + Student SVG Guard (253 kinds)"]
    H --> R["Verified Receipt (verifiedQuantities + formattedQuantities3sf)"]
    R --> S2["Qwen3.5-9B v3 Turn 2 (author_package)"]
    S2 --> G["3-SF + Inline Arithmetic + Prose-Diagram + 3-Syllabus Gate"]
    G --> Q["Verified MCQ / Multipart Question + SVG + Mark Scheme"]
```

## Headline Apples-to-Apples Results (`v3 ckpt-1.0ep` vs `round1_sft_core` & Untuned)

All checkpoints are evaluated under the **identical v3 TypeScript evaluator** (`scripts/benchmark/evaluate-model-rollouts.ts`) on strictly family-disjoint splits (`frozen-eval-manifest.json` SHA-256 `0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67`, `0` contamination). All 14 v3 rollout JSONLs were independently re-scored locally on CPU with **`0` discrepancies**.

| Split & Protocol | Untuned E2E | `round1_sft_core` (v3 TS) | **`v3 ckpt-1.0ep` E2E (95% Wilson CI)** | `Δ` vs `R1` | `v3` Step 1 | `v3` Syllabus |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| `val.jsonl` 0-Retry (`N = 645`) | `0.00%` | `69.92%` | **`75.81%`** `[72.36%, 78.96%]` (`489/645`) | **`+5.89 pp`** | `95.81%` | `95.81%` |
| `val.jsonl` 1-Retry (`N = 645`) | `1.71%` | `80.16%` | **`82.02%`** `[78.86%, 84.79%]` (`529/645`) | **`+1.86 pp`** | `98.14%` | `97.83%` |
| `val.jsonl` TF Step 2 (`N = 645`) | `0.78%` | `87.29%` | **`88.99%`** `[86.34%, 91.18%]` (`574/645`) | **`+1.70 pp`** | `100.00%` | `99.69%` |
| `test.jsonl` 0-Retry (`N = 586`*) | `0.00%` | `63.31%` | **`55.12%`** `[51.07%, 59.10%]` (`323/586`) | `-8.19 pp` | `80.20%` | `76.62%` |
| `test.jsonl` 1-Retry (`N = 586`*) | `0.34%` | `70.82%` | **`68.09%`** `[64.21%, 71.73%]` (`399/586`) | `-2.73 pp` | `93.86%` | `86.35%` |
| `test.jsonl` TF Step 2 (`N = 586`*) | `0.68%` | `86.52%` | **`85.32%`** `[82.23%, 87.96%]` (`500/586`) | `-1.19 pp` | `100.00%` | `95.73%` |
| `Novel-1500` 0-Retry (`N = 1,500`) | — | `65.80%` | **`72.47%`** `[70.15%, 74.67%]` (`1,087/1,500`) | **`+6.67 pp`** | `86.73%` | `84.67%` |
| `Novel-1500` 1-Retry (`N = 1,500`) | — | `76.33%` | **`78.00%`** `[75.83%, 80.02%]` (`1,170/1,500`) | **`+1.67 pp`** | `91.47%` | `89.40%` |

*\*Locked `test.jsonl` has a **`96.42%` (`565/586`) gold ceiling** because `21` frozen Nov-17 `ga-cosmological-redshift` prompts remain tagged `ib-e5-fusion-stars`, which commit `5d9a204` retired from IB 2025.*

### Phase 5 Hardened CPU Gate Re-Score (Inline Arithmetic + Prose-Diagram + Bohr-SL)

Re-scoring both `v3 ckpt-1.0ep` and `round1_sft_core` under the stricter Phase 5 hardened gates (`lib/bank-pipeline/arithmetic-checker.ts`, prose-to-diagram alignment, physical sanity guards, and Bohr-on-IB-SL checks — catching `10/10` fatal audit defects with `0/13` false positives):

| Split & Mode | `round1_sft_core` (Hardened E2E) | **`v3 ckpt-1.0ep` (Hardened E2E)** | `Δ` |
| --- | ---: | ---: | ---: |
| `val.jsonl` 1-Retry (`N = 645`) | `59.53%` | **`64.81%`** | **`+5.28 pp`** |
| `test.jsonl` 1-Retry (`N = 586`) | `55.80%` | **`56.14%`** | **`+0.34 pp`** |
| `Novel-1500` 1-Retry (`N = 1,500`) | `57.53%` | **`55.53%`** | `-2.00 pp` |

## Checkpoint Trajectory & Token-NLL vs Rollout E2E Finding (`val.jsonl`, `N = 645`)

| Checkpoint | Step (Epoch) | `val_loss` | Val PPL | 0-Retry E2E | 1-Retry E2E | TF Step 2 E2E |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `ckpt-best-val-nll` | 100 (`0.19 ep`) | **`0.42275`** | `1.526` | `53.18%` | `63.57%` | `83.88%` |
| `ckpt-0.5ep` | 267 (`0.50 ep`) | `0.45240` | `1.572` | `70.54%` | `74.73%` | **`89.61%`** |
| **`ckpt-1.0ep` (Champion)** | **533 (`1.00 ep`)** | `0.48349` | `1.622` | **`75.81%`** | **`82.02%`** | `88.99%` |

- **Key Finding:** Assistant-only token log-likelihood (`-val_loss`) **strongly anti-correlates with closed-loop deterministic E2E** across Epoch 1 (**Pearson `r = -0.9910`, Spearman `ρ = -1.0000`** for 1-retry E2E). Cross-entropy penalizes sharper probability mass when unseen families have alternate valid phrasing/numbers, whereas deterministic E2E rewards mastery of the 253-kind JSON solver contract and 3-sig-fig grounding. Stopping at minimum `val_loss` (step 100) would have forfeited **`-18.45 pp`** on `val` 1-retry E2E.

## CEFR B1/B2 Readability & Stratified Performance

| Readability / Prose Metric | `round1_sft_core` | **`v3 ckpt-1.0ep`** | Change |
| --- | ---: | ---: | --- |
| Generated Stem FKGL / FRE (`test` 1-retry) | `11.77` / `39.0` | **`7.00`** / **`62.3`** | `-4.77` FKGL / `+23.3` FRE |
| Generated Stem `>25 wps` (`val` / `test` / `Novel` / `11×10`) | `6.3%–12.7%` | **`0.0%`** (every split) | Eliminated (`-100%`) |
| Generated Stem Jargon % (`test` / `Novel-1500` / `11×10`) | `31.8%` / `55.8%` / `48.2%` | **`0.0%`** / **`2.0%`** / **`7.4%`** | `-31.8` to `-53.8 pp` |
| Generated Stem CEFR `>B2` % (`test` / `Novel-1500`) | `41.2%` / `58.5%` | **`3.6%`** / **`2.4%`** | `-37.6` / `-56.1 pp` |

**`Novel-1500` Stratified Breakdown (`v3 ckpt-1.0ep`, 1-Retry Closed-Loop):**
- **IB Physics 2025 (`N = 500`):** **`75.00%`** E2E (`92.20%` Step 1, `86.20%` Syllabus)
- **UK A-Level Physics (`N = 500`):** **`81.00%`** E2E (`90.40%` Step 1, `90.40%` Syllabus)
- **NCUK IFY Physics (`N = 500`):** **`78.00%`** E2E (`91.80%` Step 1, `91.60%` Syllabus)
- **Format:** Paper 1 MCQ (`975`) **`83.38%`** (`+2.36 pp` vs R1 v3 TS) · Paper 2 Structured (`525`) **`68.00%`** (`+0.38 pp`; on `val`, Structured jumped **`+9.17 pp`**, `59.63% → 68.81%`).

## Training Configuration & Zero-Contamination Audit

- **Hardware:** Modal Cloud `NVIDIA H100 80GB HBM3` (`79.19 GiB` VRAM; peak training VRAM `42.20 GB`; `0` sequence truncations at `MAX_SEQ_LEN = 10,240`).
- **Adapter Specification:** `peft` LoRA (`r=32`, `lora_alpha=64`, `lora_dropout=0.10`, `weight_decay=0.05`) on all 7 attention/MLP linear projections (`q_proj`, `k_proj`, `v_proj`, `o_proj`, `gate_proj`, `up_proj`, `down_proj`), excluding vision and MTP modules (`0` visual tensors, `256` tensors, `58,195,968` trainable parameters, `0` NaN/Inf, L2 norm `42.06`, `base_model_name_or_path: "Qwen/Qwen3.5-9B"`).
- **Curriculum:** `1.0` exact epoch (`533` steps, `lr = 1.0e-4 → 1.0e-5` cosine, batch size `16`) over `8,531` CEFR-rewritten `train.jsonl` traces (`349` families; every trace seen exactly once, zero repeated-sequence epoch cliffs). Strict assistant-only loss masking (`labels = -100` on system/user/tool tokens).
- **Zero Contamination:** `0` overlap on `itemId`, `traceId`, and `familyGroupKey` across `train`, `val`, `test`, and `Novel-1500`.

## Usage: 1-Command Live Neuro-Symbolic Harness (`npm run generate:live`)

Clone [`sixthphysics/sixthphysics`](https://github.com/sixthphysics/sixthphysics) (`npm ci`) to run the closed-loop 2-turn physics solver, non-leaking SVG renderer, and Phase 5 hardened 3-syllabus verification gate directly from your terminal:

```bash
# 1. Fastest path: Ollama GGUF Q4_K_M (MacBooks & 8 GB GPUs)
ollama pull hf.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF:Q4_K_M
npm run generate:live -- --syllabus ib --level HL --topic ib-theme-c --format mcq \
  --backend ollama --model hf.co/d4ydy/sixthphysics-qwen3.5-9b-GGUF:Q4_K_M --out ./generated

# 2. OpenAI-compatible local servers (llama-server, LM Studio, vLLM)
npm run generate:live -- --backend openai --base-url http://127.0.0.1:8080/v1 \
  --model sixthphysics-qwen3.5-9b --syllabus alevel --domain circuits --format structured

# 3. 4-bit NF4 QLoRA directly from Hugging Face (bitsandbytes + peft, ~6–7 GB VRAM)
npm run generate:live -- --backend hf --adapter d4ydy/sixthphysics-qwen3.5-9b-lora \
  --quant 4bit --syllabus ncuk --topic AC2 --format mcq
```

## Usage: Direct Python (4-bit NF4 QLoRA & `bf16` PEFT)

> **Critical:** Keep `enable_thinking=False` in `apply_chat_template(...)` so Qwen3.5 emits raw harness JSON matching training. To run full `bf16` precision (~19–22 GB VRAM), omit `quantization_config` and pass `dtype=torch.bfloat16`.

```python
import json
import torch
from peft import PeftModel
from transformers import AutoModelForImageTextToText, AutoTokenizer, BitsAndBytesConfig

base_id = "Qwen/Qwen3.5-9B"
adapter_id = "d4ydy/sixthphysics-qwen3.5-9b-lora"

bnb_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
)

tokenizer = AutoTokenizer.from_pretrained(base_id)
base_model = AutoModelForImageTextToText.from_pretrained(
    base_id,
    quantization_config=bnb_config,
    device_map="auto",
)
model = PeftModel.from_pretrained(base_model, adapter_id)
model.eval()


def generate_turn(messages: list[dict[str, str]], max_new_tokens: int = 1200) -> str:
    prompt = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
    )
    inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
    with torch.inference_mode():
        out = model.generate(
            **inputs,
            max_new_tokens=max_new_tokens,
            do_sample=False,
            pad_token_id=tokenizer.eos_token_id,
        )
    return tokenizer.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
```

## Evaluation Boundaries, Blind Examiner Audit & Honest Limitations

- **Pre-Diversification Template Collapse Caveat:** `v3 ckpt-1.0ep` was trained on the Phase 2 CEFR-rewritten bank *before* Phase 6 syntactic diversification. Stripping decorative industry slots homogenized training stems (`10.3% → 18.6%` intra-family `≥80%` skeleton pairs), which 1-epoch SFT amplified into **`77.3%–79.1%` `≥80%` skeleton collisions** across 10 seeds at `T = 0.7` (`ROUGE-L 0.418 → 0.624`, Distinct-4 `0.758 → 0.553`), alongside higher `scenarioSpec.kind` substitution (`9.9% → 30.4%` on `test`). The Phase 6 diversified `9,762`-item bank (`0.00%` exact dupes, `0.29%` `≥80%` pairs) is now published in [`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank) to resolve this in the next training cycle.
- **Blind 33-Item Examiner Physics Audit & Phase 5 Gate Mitigation:** Independent manual verification of `33` automated-E2E-passing v3 items across all `11` domains found `13/33` strictly classroom-ready, `10/33` with minor flaws (mostly hallucinated MCQ `distractorRationale` strings), and `10/33` (`30.3%`) with fatal classroom defects (e.g., inline worked-solution arithmetic/formula mismatches or prose-diagram contradictions). **Always run this adapter behind the Phase 5 hardened TypeScript verification harness** (`sixthphysics/sixthphysics` `v3.0.0+`), which catches **`10/10` (`100%`)** of those fatal defects with **`0/13` (`0%`)** false positives.
- **Automated Verification Scope:** Deterministic solver verification and automated syllabus/arithmetic gates establish mathematical, structural, and specification consistency; they do not substitute for human teacher sign-off or examination board endorsement.

## Licensing, Attribution & Direct IP Contact

- **Model weights (`d4ydy/sixthphysics-qwen3.5-9b-lora` and `d4ydy/sixthphysics-qwen3.5-9b-GGUF`):** Open-weight under **Apache-2.0** (see `LICENSE` and `NOTICE`), derived from [`Qwen/Qwen3.5-9B`](https://huggingface.co/Qwen/Qwen3.5-9B) (`Copyright 2026 Alibaba Cloud`). Modifications consist of assistant-masked LoRA fine-tuning on SixthPhysics synthetic solver-verified traces (`v3 ckpt-1.0ep`), adapter merging, and GGUF quantization.
- **SixthPhysics source code & deterministic TypeScript physics/SVG solver ([`sixthphysics/sixthphysics`](https://github.com/sixthphysics/sixthphysics)):** Source-available (non-commercial) under **[PolyForm Noncommercial License 1.0.0](https://github.com/sixthphysics/sixthphysics/blob/main/LICENSE.md)**.
- **Question bank, distillation dataset & rendered SVG diagrams ([`d4ydy/sixthphysics-bench-and-bank`](https://huggingface.co/datasets/d4ydy/sixthphysics-bench-and-bank)):** Licensed under **[CC BY-NC-SA 4.0](https://github.com/sixthphysics/sixthphysics/blob/main/LICENSE-CONTENT.md)** (non-commercial, attribution, share-alike).
- **Direct IP & Takedown Resolution:** Email **`legal@sixthphysics.co.uk`** (24-hour acknowledgement / 48-hour resolution target).

## Acknowledgements & Sponsored Grading Inference

<p>
  <a href="https://apicuts.ai">
    <img src="https://sixthphysics.co.uk/apicuts-logo.svg" alt="APIcuts.ai logo" width="22" height="22" align="absmiddle" />
  </a>
  &nbsp;We thank <a href="https://apicuts.ai"><strong>APIcuts.ai</strong></a> for providing us with a sponsored inference account powering free AI grading for long-answer questions on <a href="https://sixthphysics.co.uk"><strong>sixthphysics.co.uk</strong></a>, allowing written working to be automatically checked against solver-verified <code>M1</code>/<code>A1</code> mark schemes with zero sign-up or API keys required.
</p>
