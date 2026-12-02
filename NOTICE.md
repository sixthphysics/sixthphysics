# SixthPhysics Licensing & Required Notices

Required Notice: Copyright (c) 2024-2026 SixthPhysics / Dmitrii Burkov (https://github.com/sixthphysics/sixthphysics)

## Three-Tier Licensing Scope

SixthPhysics separates licensing across its source code, compiled educational content, and open-weight language models so that students, teachers, schools, and non-commercial researchers can use everything freely while preventing unauthorized commercial redistribution by paid revision platforms. Because the code and question bank restrict commercial use, they are **source-available (non-commercial)** rather than OSI open-source; the fine-tuned model weights are **open-weight (`Apache-2.0`)**.

| Asset | Scope | License |
| --- | --- | --- |
| **Source Code** | Deterministic TypeScript physics solvers (`lib/visuals/`), non-leaking SVG renderers, bank generation pipeline (`lib/bank-pipeline/`), benchmark & verification harness (`lib/benchmark/`, `lib/live-generator/`), Next.js practice desk & PDF paper studio (`app/`, `components/`, `lib/sixthphysics-web/`), and scripts (`scripts/`, `training/`) | **[PolyForm Noncommercial License 1.0.0](LICENSE.md)** (`PolyForm-Noncommercial-1.0.0`, source-available) |
| **Question Bank, Datasets & Rendered SVGs** | Compiled question items, stems, options, distractor explanations, worked solutions, mark schemes, synthetic distillation traces, and rendered SVG physics diagrams (published on `sixthphysics.co.uk` and `d4ydy/sixthphysics-bench-and-bank`) | **[CC BY-NC-SA 4.0](LICENSE-CONTENT.md)** (`CC-BY-NC-SA-4.0`, non-commercial) |
| **Fine-Tuned Model Weights** | `Qwen/Qwen3.5-9B` LoRA adapter (`d4ydy/sixthphysics-qwen3.5-9b-lora`) and merged GGUF quantizations (`d4ydy/sixthphysics-qwen3.5-9b-GGUF`) | **Apache License 2.0** (`Apache-2.0`, open-weight, matching `Qwen/Qwen3.5-9B`) |

## Upstream Open-Weight Model Attribution (`Qwen/Qwen3.5-9B`)

The fine-tuned LoRA adapter (`d4ydy/sixthphysics-qwen3.5-9b-lora`) and quantized GGUF builds (`d4ydy/sixthphysics-qwen3.5-9b-GGUF`) are derivative works of `Qwen/Qwen3.5-9B` (`Copyright 2026 Alibaba Cloud`), licensed under the Apache License, Version 2.0. Modifications consist of assistant-masked LoRA fine-tuning on SixthPhysics synthetic solver-verified traces, adapter merging in `bfloat16`, and GGUF quantization (`Q4_K_M`, `Q6_K`, `Q8_0`) via `llama.cpp`.

## Commercial Licensing

Commercial use of the SixthPhysics source code (including the deterministic TypeScript physics solvers, SVG figure renderers, or running them internally to pre-generate diagrams/questions for a commercial service) or of the compiled question bank and rendered SVG figures is **not permitted** under the non-commercial licenses above.

For commercial licensing inquiries (such as EdTech platforms, paid study services, or commercial publishing), please contact `legal@sixthphysics.co.uk` or the SixthPhysics maintainers via [github.com/sixthphysics/sixthphysics](https://github.com/sixthphysics/sixthphysics).

## Effective Date & Prior Releases

This licensing schedule takes effect on **2026-11-21** for that release and all subsequent commits, builds, and derivative distributions. Historical commits published prior to that change remain governed by the license in effect at the time of their publication.

## Independence, Trademarks & Direct IP Resolution

This work, website, dataset, and software have been developed independently from and are not endorsed by the International Baccalaureate Organization. International Baccalaureate, Baccalauréat International, Bachillerato Internacional and IB are registered trademarks owned by the International Baccalaureate Organization.

SixthPhysics is an independent, unofficial synthetic-data project not affiliated with, endorsed by, or trained on copyrighted past papers or official materials from the International Baccalaureate Organization (IBO), AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK. No copyrighted material from IB, UK A-Level awarding bodies, or NCUK is used in training or distribution.

**Direct IP & Takedown Contact:** If you are a rights holder or authorized representative and believe any item, label, diagram, or dataset entry inadvertently infringes your copyright or trademark rights, please email **`legal@sixthphysics.co.uk`** (subject: `IP Notice – SixthPhysics`) before filing a platform takedown. We aim to acknowledge receipt within 24 hours and resolve substantiated concerns within 48 hours.
