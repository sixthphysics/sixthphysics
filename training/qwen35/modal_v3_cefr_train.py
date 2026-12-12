#!/usr/bin/env python3
"""Phase 4A: Consolidated v3 CEFR-Rewritten Qwen/Qwen3.5-9B bf16 LoRA 1.5-Epoch Modal H100 Pipeline.

Architecture (strictly 2 separate Modal H100 functions so training exits cleanly and releases
100% of GPU VRAM before batched vLLM evaluation loads):
  1. `upload_v3_dataset_to_volume()` (local CPU, 0% GPU):
       Uploads CEFR-rewritten v3 splits (`train.jsonl`, `val.jsonl`, `test.jsonl`),
       v3 `domain-tool-schemas.json`, locked `frozen-eval-manifest.json`,
       `novel-1500-prompts.jsonl`, and the exact Phase 1.2 11-domain template repetition
       prompt manifest (`template_rep_11_cases.json`) to `/vol/data/v3_cefr/`.
  2. `run_v3_training()` (Modal H100, timeout=25200):
       - Verifies zero train/val/test family & item leakage + frozen-eval-manifest SHA-256
         before loading the model (`test.jsonl` is NEVER used for training, early stopping,
         or checkpoint selection).
       - Trains bf16 LoRA (`r=32`, `alpha=64`, `lora_dropout=0.10`, vision tower strictly
         frozen with 0 visual trainable params, `enable_thinking=False`, exact assistant-only
         sparse `lm_head` cross-entropy verified at step 0 against full `ForCausalLMLoss`).
       - 1.5 epochs (`8,531` epoch 1 + `4,265` stratified-balanced epoch 2 = `12,796` exposures,
         `effective_batch_size=16`, `800` optimizer steps, `peak_lr=1.0e-4` with 5% linear warmup
         and cosine decay to `1.0e-5`, `weight_decay=0.05`, `grad_clip=1.0`).
       - Exact token-level validation NLL (`val_loss`, `val_ppl`, `val_loss_mcq`,
         `val_loss_structured`) on locked `val.jsonl` (`N=645`, `model.eval()`, `torch.no_grad()`)
         at step 0 (pre-training baseline), every 50 steps, and exact `0.5ep` (267),
         `1.0ep` (533), and `1.5ep` (800) boundaries, committing `train_val_metrics.jsonl`
         and `train_metrics.json` to `/vol/runs/v3_cefr_1p5ep/` after every val eval.
       - Saves portable LoRA adapters (`base_model_name_or_path="Qwen/Qwen3.5-9B"`, verified
         0 visual keys and 0 NaN/Inf tensors) at `ckpt-0.5ep`, `ckpt-1.0ep`, `ckpt-1.5ep`,
         and `ckpt-best-val-nll` (strict minimum `val_loss`), calling `vol.commit()` each time.
  3. `run_v3_checkpoint_evals()` (separate Modal H100 function, timeout=7200):
       - For every distinct saved checkpoint (`ckpt-0.5ep`, `ckpt-1.0ep`, `ckpt-1.5ep`, plus
         `ckpt-best-val-nll` if its step is distinct): merges bf16 LoRA in an isolated spawn
         process and runs batched vLLM (`enable_thinking=False`, `max_model_len=12288`,
         `enable_prefix_caching=True`) on locked `val.jsonl` (`N=645`) across 0-retry,
         1-retry, and Teacher-Forced Step 2, scored in-container via `solve-step1-batch.ts`
         and `evaluate-model-rollouts.ts`.
       - Applies pre-registered strict `val`-only champion selection rule:
         `(val_one_retry_e2e, val_zero_retry_e2e, -val_loss)` without ever peeking at `test.jsonl`.
       - On the selected champion ONLY (in a single vLLM session): evaluates locked
         `test.jsonl` (`N=586`: 0-retry, 1-retry, TF Step 2), `Novel-1500` (`N=1,500`:
         0-retry, 1-retry + verified bank candidates), and the exact Phase 1.2 11-domain x
         10-seed Template Repetition Diagnostic (`T=0.7`, `top_p=0.9`, seeds `0..9`) saving
         raw outputs to `champion_template_rep_11x10.jsonl`.
  4. `sync_v3_results()` (local CPU, 0% GPU):
       Syncs all metrics, checkpoint adapters, champion adapter, and raw rollout JSONLs from
       `/vol/runs/v3_cefr_1p5ep/` into gitignored `dataset/qwen35-9b-v3-runs/`.

Usage:
    # Local CPU dry-run (0 GPU, 0 Modal jobs):
    CUDA_VISIBLE_DEVICES="" python3 training/qwen35/modal_v3_cefr_train.py --dry-run

    # Full Modal pipeline (upload -> train -> eval -> sync):
    CUDA_VISIBLE_DEVICES="" /home/d4ydy/.venvs/default/bin/modal run training/qwen35/modal_v3_cefr_train.py

    # Individual stages:
    CUDA_VISIBLE_DEVICES="" /home/d4ydy/.venvs/default/bin/modal run training/qwen35/modal_v3_cefr_train.py --stage upload
    CUDA_VISIBLE_DEVICES="" /home/d4ydy/.venvs/default/bin/modal run training/qwen35/modal_v3_cefr_train.py --stage train
    CUDA_VISIBLE_DEVICES="" /home/d4ydy/.venvs/default/bin/modal run training/qwen35/modal_v3_cefr_train.py --stage eval
    CUDA_VISIBLE_DEVICES="" /home/d4ydy/.venvs/default/bin/modal run training/qwen35/modal_v3_cefr_train.py --stage sync
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import gc
import hashlib
import json
import math
import multiprocessing as mp
import os
from pathlib import Path
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from typing import Any

# Ensure `training/` (local) and `/root` (inside Modal container) are importable
_THIS_FILE = Path(__file__).resolve()
_TRAINING_DIR = _THIS_FILE.parent.parent
if str(_TRAINING_DIR) not in sys.path:
    sys.path.insert(0, str(_TRAINING_DIR))
try:
    if "/root" not in sys.path and Path("/root/qwen35").is_dir():
        sys.path.insert(0, "/root")
except PermissionError:
    pass

try:
    import modal
    from modal.volume import FileEntryType
    from qwen35.modal_env import (
        BASE_MODEL_ID,
        DATA_REMOTE_DIR,
        HF_CACHE_DIR,
        REPO_ROOT,
        RUNS_REMOTE_DIR,
        VOLUME_MOUNT,
        VOLUME_NAME,
        WORKSPACE_REMOTE_DIR,
        qwen35_image,
        vol,
    )

    _MODAL_AVAILABLE = True
except ImportError:
    _MODAL_AVAILABLE = False
    BASE_MODEL_ID = "Qwen/Qwen3.5-9B"
    VOLUME_NAME = "sixthphysics-qwen35-vol"
    VOLUME_MOUNT = "/vol"
    HF_CACHE_DIR = "/vol/hf_cache"
    RUNS_REMOTE_DIR = "/vol/runs"
    DATA_REMOTE_DIR = "/vol/data"
    WORKSPACE_REMOTE_DIR = "/workspace/sixthphysics"
    REPO_ROOT = _THIS_FILE.parent.parent.parent

# ---------------------------------------------------------------------------
# Run Paths, Constants & Exact Hyperparameters
# ---------------------------------------------------------------------------
APP_NAME = "sixthphysics-qwen35-v3-cefr"
V3_DATA_SUBDIR = "data/v3_cefr"
V3_RUN_SUBDIR = "runs/v3_cefr_1p5ep"
V3_DATA_REMOTE_DIR = f"{VOLUME_MOUNT}/{V3_DATA_SUBDIR}"
V3_RUN_REMOTE_DIR = f"{VOLUME_MOUNT}/{V3_RUN_SUBDIR}"

LOCAL_BANK_DIR = REPO_ROOT / "dataset" / "sixthphysics-bank"
LOCAL_DISTILL_DIR = LOCAL_BANK_DIR / "distillation"
LOCAL_BENCH_DIR = REPO_ROOT / "dataset" / "sixthphysics-benchmark"
LOCAL_R1_NOVEL_ROLLOUTS = (
    REPO_ROOT
    / "dataset"
    / "qwen35-9b-runs"
    / "round1_sft_core"
    / "rollouts"
    / "novel_1500_zero_retry.jsonl"
)
LOCAL_V3_OUT_DIR = REPO_ROOT / "dataset" / "qwen35-9b-v3-runs"

EXPECTED_MANIFEST_SHA256 = "0a0d1bc071c8250107864a4dc7db44575c4d8e5f1c56978ade15b64f124c4c67"

# Sequence & vLLM limits verified against v3 253-kind domain-tool-schemas.json:
#   train max = 9,262 | val max = 8,107 | test max = 8,696 | Novel-1500 5-turn max ~ 9,100
MAX_SEQ_LEN = 10240
VLLM_MAX_MODEL_LEN = 12288
STEP1_MAX_TOKENS = 768
STEP2_MAX_TOKENS = 1536

# Model & LoRA hyperparameters
LORA_R = 32
LORA_ALPHA = 64
LORA_DROPOUT = 0.10
LORA_TARGET_MODULES = [
    "q_proj",
    "k_proj",
    "v_proj",
    "o_proj",
    "gate_proj",
    "up_proj",
    "down_proj",
]
LORA_EXCLUDE_MODULES = r".*(visual|mtp).*"

# Training schedule hyperparameters (1.5 epochs)
NUM_EPOCHS = 1.5
EFFECTIVE_BATCH_SIZE = 16
TRAIN_MAX_MICRO_TOKENS = 32768  # Safely caps H100 activations ~44-48 GB << 79.2 GB
TRAIN_MAX_MICRO_BATCH = 8
VAL_MAX_BATCH_TOKENS = 49152    # Forward-only no_grad sorted val batches (~25 GB VRAM)
VAL_MAX_BATCH_SIZE = 12
PEAK_LR = 1.0e-4
MIN_LR = 1.0e-5
WARMUP_FRACTION = 0.05
WEIGHT_DECAY = 0.05
ADAM_BETAS = (0.9, 0.95)
GRAD_CLIP = 1.0
TRAIN_SEED = 42
TRAIN_LOG_EVERY = 25
VAL_EVAL_EVERY = 50

# Exact Phase 1.2 11-domain x 10-seed Template Repetition Diagnostic protocol
TEMPLATE_REP_SEEDS = list(range(10))
TEMPLATE_REP_TEMP = 0.7
TEMPLATE_REP_TOP_P = 0.9
DOMAINS_ORDER = [
    "circuits",
    "em-induction",
    "fields",
    "graphs",
    "grav-astro",
    "mechanics",
    "optics-shm",
    "pure-calculation",
    "quantum-nuclear",
    "thermal",
    "waves",
]
PHASE12_SELECTED_PROMPT_IDS = [
    "novel-alevel-0008",  # circuits         | UK A-Level Y12 | mcq
    "novel-alevel-0014",  # em-induction     | UK A-Level Y13 | structured
    "novel-ib-0018",      # fields           | IB 2025 HL     | structured
    "novel-ib-0026",      # graphs           | IB 2025 SL     | mcq
    "novel-ncuk-0020",    # grav-astro       | NCUK IFY       | structured
    "novel-ib-0052",      # mechanics        | IB 2025 HL     | mcq
    "novel-alevel-0005",  # optics-shm       | UK A-Level Y12 | mcq
    "novel-ncuk-0107",    # pure-calculation | NCUK IFY-S1    | mcq
    "novel-alevel-0035",  # quantum-nuclear  | UK A-Level Y13 | structured
    "novel-ncuk-0012",    # thermal          | NCUK IFY       | mcq
    "novel-ib-0315",      # waves            | IB 2025 SL     | structured
]


# ---------------------------------------------------------------------------
# Pure Helpers (CPU-safe, shared between training, eval, and local dry-run)
# ---------------------------------------------------------------------------
def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if s:
                rows.append(json.loads(s))
    return rows


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def _append_jsonl(path: Path, row: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")


def _write_json(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _extract_domain(record: dict[str, Any]) -> str:
    if isinstance(record.get("domain"), str) and record["domain"].strip():
        return record["domain"].strip()
    meta = record.get("metadata")
    if isinstance(meta, dict) and isinstance(meta.get("domain"), str) and meta["domain"].strip():
        return meta["domain"].strip()
    msgs = record.get("messages")
    if isinstance(msgs, list) and len(msgs) >= 2 and isinstance(msgs[1], dict):
        try:
            u = json.loads(msgs[1].get("content", "{}"))
            if isinstance(u.get("domain"), str) and u["domain"].strip():
                return u["domain"].strip()
        except Exception:
            pass
    return "mechanics"


def _extract_item_id(record: dict[str, Any], idx: int) -> str:
    for key in ("itemId", "id", "traceId"):
        val = record.get(key)
        if isinstance(val, str) and val.strip():
            s = val.strip()
            return s[len("trace-") :] if key == "traceId" and s.startswith("trace-") else s
    return f"item-{idx + 1}"


def _extract_format(record: dict[str, Any]) -> str:
    if isinstance(record.get("format"), str) and record["format"].strip():
        return record["format"].strip().lower()
    meta = record.get("metadata")
    if isinstance(meta, dict) and isinstance(meta.get("format"), str) and meta["format"].strip():
        return meta["format"].strip().lower()
    msgs = record.get("messages")
    if isinstance(msgs, list) and len(msgs) >= 2 and isinstance(msgs[1], dict):
        try:
            u = json.loads(msgs[1].get("content", "{}"))
            if isinstance(u.get("format"), str) and u["format"].strip():
                return u["format"].strip().lower()
        except Exception:
            pass
    return "mcq"


def build_augmented_system_prompt(
    base_system: str,
    domain: str,
    domain_schemas: dict[str, Any],
) -> str:
    """Exact system prompt contract matching Round 1 and `lib/live-generator/prompt-builder.ts`."""
    dom_entry = domain_schemas.get("domains", {}).get(domain, {})
    compact_summary = dom_entry.get("compactPromptSummary", "")
    contract_block = (
        "\n\n--- DOMAIN TOOL & SYLLABUS CONTRACT ---\n"
        f"{compact_summary}\n"
        'Step 1 JSON format: {"action":"solve_and_render_scenario","domain":"'
        f"{domain}"
        '","scenarioSpec":{"kind":"..."},"hiddenQuantities":["..."],"questionPlan":{"targetSummary":"..."}}\n'
        'Step 2 MCQ JSON format: {"format":"mcq","difficulty":"...","stem":"...","options":[{"label":"A","text":"...","isCorrect":true},{"label":"B","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"C","text":"...","isCorrect":false,"distractorRationale":"..."},{"label":"D","text":"...","isCorrect":false,"distractorRationale":"..."}],"correctOptionIndex":0,"workedSolution":"...","markScheme":[{"code":"A1","criterion":"...","marks":1}],"totalMarks":1}\n'
        'Step 2 Structured JSON format: {"format":"structured","difficulty":"...","stem":"...","parts":[{"partId":"a","prompt":"...","marks":2,"expectedAnswer":"..."}],"workedSolution":"...","markScheme":[{"code":"M1","criterion":"...","marks":1},{"code":"A1","criterion":"...","marks":1}],"totalMarks":2}\n'
        "Strict rules: Output raw JSON object only (no markdown fences). "
        "IB Physics uses g = 9.8 m s^-2 and excludes retired IB 2016 topics (farad capacitance, 1/f thin-lens equation, quarks/Feynman diagrams, and HL-only quantities on SL prompts). "
        "UK A-Level and NCUK IFY use g = 9.81 m s^-2. "
        "Every numerical answer and workedSolution must match formattedQuantities3sf to 3 significant figures, sum markScheme marks to totalMarks, and never leak hiddenQuantities in the stem."
    )
    return base_system.rstrip() + contract_block


def tokenize_5turn_assistant_only_batch(
    tokenizer: Any,
    records: list[dict[str, Any]],
    domain_schemas: dict[str, Any],
    max_seq_len: int = MAX_SEQ_LEN,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Batch-tokenize 5-turn traces with strict assistant-only labels (`enable_thinking=False`).

    Uses the EXACT same prefix-monotonicity & `<|im_end|>` boundary algorithm as Round 1
    (`modal_autonomous_pipeline.py:tokenize_5turn_assistant_only`), batched for fast startup.
    """
    im_end_id = tokenizer.convert_tokens_to_ids("<|im_end|>")
    p1_texts: list[str] = []
    s1_texts: list[str] = []
    p2_texts: list[str] = []
    full_texts: list[str] = []
    meta_rows: list[tuple[str, str, str]] = []
    skipped_role = 0

    for idx, rec in enumerate(records):
        dom = _extract_domain(rec)
        fmt = _extract_format(rec)
        iid = _extract_item_id(rec, idx)
        norm_msgs = [{"role": m["role"], "content": m["content"]} for m in rec.get("messages", [])]
        if [m["role"] for m in norm_msgs] != ["system", "user", "assistant", "tool", "assistant"]:
            skipped_role += 1
            continue
        norm_msgs[0]["content"] = build_augmented_system_prompt(
            norm_msgs[0]["content"], dom, domain_schemas
        )
        p1_texts.append(
            tokenizer.apply_chat_template(
                norm_msgs[:2], tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
        )
        s1_texts.append(
            tokenizer.apply_chat_template(
                norm_msgs[:3], tokenize=False, add_generation_prompt=False, enable_thinking=False
            )
        )
        p2_texts.append(
            tokenizer.apply_chat_template(
                norm_msgs[:4], tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
        )
        full_texts.append(
            tokenizer.apply_chat_template(
                norm_msgs[:5], tokenize=False, add_generation_prompt=False, enable_thinking=False
            )
        )
        meta_rows.append((iid, dom, fmt))

    tokenized: list[dict[str, Any]] = []
    skipped_prefix = 0
    skipped_empty = 0
    truncated_count = 0
    max_observed_len = 0

    chunk_size = 512
    for start in range(0, len(full_texts), chunk_size):
        p1_batch = tokenizer(p1_texts[start : start + chunk_size], add_special_tokens=False)[
            "input_ids"
        ]
        s1_batch = tokenizer(s1_texts[start : start + chunk_size], add_special_tokens=False)[
            "input_ids"
        ]
        p2_batch = tokenizer(p2_texts[start : start + chunk_size], add_special_tokens=False)[
            "input_ids"
        ]
        full_batch = tokenizer(full_texts[start : start + chunk_size], add_special_tokens=False)[
            "input_ids"
        ]
        m_batch = meta_rows[start : start + chunk_size]

        for p1_ids, s1_ids, p2_ids, full_ids, (iid, dom, fmt) in zip(
            p1_batch, s1_batch, p2_batch, full_batch, m_batch
        ):
            if not (
                full_ids[: len(p1_ids)] == p1_ids
                and full_ids[: len(s1_ids)] == s1_ids
                and full_ids[: len(p2_ids)] == p2_ids
            ):
                skipped_prefix += 1
                continue

            labels = [-100] * len(full_ids)

            s1_end = len(s1_ids)
            while s1_end > len(p1_ids) and full_ids[s1_end - 1] != im_end_id:
                s1_end -= 1
            for k in range(len(p1_ids), s1_end):
                labels[k] = full_ids[k]

            s2_end = len(full_ids)
            while s2_end > len(p2_ids) and full_ids[s2_end - 1] != im_end_id:
                s2_end -= 1
            for k in range(len(p2_ids), s2_end):
                labels[k] = full_ids[k]

            max_observed_len = max(max_observed_len, len(full_ids))
            if len(full_ids) > max_seq_len:
                truncated_count += 1
                full_ids = full_ids[:max_seq_len]
                labels = labels[:max_seq_len]

            # Count exact active next-token prediction targets (labels[1:] != -100)
            asst_toks = sum(1 for x in labels[1:] if x != -100)
            if asst_toks <= 0:
                skipped_empty += 1
                continue

            tokenized.append(
                {
                    "item_id": iid,
                    "domain": dom,
                    "format": fmt,
                    "input_ids": full_ids,
                    "labels": labels,
                    "seq_len": len(full_ids),
                    "asst_tokens": asst_toks,
                }
            )

    stats = {
        "input_count": len(records),
        "tokenized_count": len(tokenized),
        "skipped_role": skipped_role,
        "skipped_prefix": skipped_prefix,
        "skipped_empty": skipped_empty,
        "truncated_count": truncated_count,
        "max_observed_len": max_observed_len,
    }
    return tokenized, stats


def build_1p5_epoch_schedule(
    tokenized_train: list[dict[str, Any]],
    seed: int = TRAIN_SEED,
    effective_batch_size: int = EFFECTIVE_BATCH_SIZE,
) -> dict[str, Any]:
    """Build deterministic balanced 1.5-epoch exposure stream & exact checkpoint step plan.

    - Epoch 1: all `N` training traces in deterministic shuffled order (`seed`).
    - Epoch 2 half: exact `floor(0.5 * N)` traces stratified proportionally across
      `(domain, format)` buckets so every domain & MCQ/Structured receives balanced 1.5x
      exposure, then shuffled deterministically (`seed + 1000`).
    """
    n_train = len(tokenized_train)
    rng1 = random.Random(seed)
    ep1_indices = list(range(n_train))
    rng1.shuffle(ep1_indices)

    target_ep2 = int(math.floor(0.5 * n_train))  # 4,265 for N=8,531 -> 12,796 total exposures
    rng2 = random.Random(seed + 1000)

    buckets: dict[tuple[str, str], list[int]] = defaultdict(list)
    for idx, item in enumerate(tokenized_train):
        buckets[(item["domain"], item["format"])].append(idx)

    ep2_indices: list[int] = []
    leftovers: list[tuple[float, tuple[str, str], int]] = []
    for key in sorted(buckets.keys()):
        b_idxs = list(buckets[key])
        rng2.shuffle(b_idxs)
        exact_half = 0.5 * len(b_idxs)
        take = int(math.floor(exact_half))
        ep2_indices.extend(b_idxs[:take])
        if take < len(b_idxs):
            leftovers.append((exact_half - take, key, b_idxs[take]))

    # Deterministic largest-remainder tie-break to hit exact `target_ep2`
    leftovers.sort(key=lambda t: (-t[0], t[1]))
    rem_needed = max(0, target_ep2 - len(ep2_indices))
    ep2_indices.extend(idx for _, _, idx in leftovers[:rem_needed])
    rng2.shuffle(ep2_indices)

    exposure_indices = ep1_indices + ep2_indices
    total_exposures = len(exposure_indices)
    total_opt_steps = math.ceil(total_exposures / effective_batch_size)

    step_0p5 = int(round(0.5 * n_train / effective_batch_size))
    step_1p0 = int(round(1.0 * n_train / effective_batch_size))
    step_1p5 = total_opt_steps
    warmup_steps = max(1, int(round(WARMUP_FRACTION * total_opt_steps)))

    val_eval_steps = sorted(
        {
            0,
            *range(VAL_EVAL_EVERY, total_opt_steps + 1, VAL_EVAL_EVERY),
            step_0p5,
            step_1p0,
            step_1p5,
        }
    )

    return {
        "n_train": n_train,
        "epoch1_exposures": len(ep1_indices),
        "epoch2_half_exposures": len(ep2_indices),
        "total_exposures": total_exposures,
        "effective_epochs": round(total_exposures / max(1, n_train), 6),
        "effective_batch_size": effective_batch_size,
        "total_opt_steps": total_opt_steps,
        "warmup_steps": warmup_steps,
        "step_0p5_ep": step_0p5,
        "step_1p0_ep": step_1p0,
        "step_1p5_ep": step_1p5,
        "val_eval_steps": val_eval_steps,
        "exposure_indices": exposure_indices,
    }


def lr_at_optimizer_step(
    zero_based_step: int,
    total_opt_steps: int,
    warmup_steps: int,
    peak_lr: float = PEAK_LR,
    min_lr: float = MIN_LR,
) -> float:
    """5% linear warmup followed by cosine decay from `peak_lr` (1e-4) to `min_lr` (1e-5)."""
    if zero_based_step < warmup_steps:
        return peak_lr * float(zero_based_step + 1) / float(warmup_steps)
    denom = max(1, total_opt_steps - warmup_steps)
    progress = min(1.0, float(zero_based_step - warmup_steps) / float(denom))
    cosine = 0.5 * (1.0 + math.cos(math.pi * progress))
    return min_lr + (peak_lr - min_lr) * cosine


def lr_at_resume_step(
    opt_step: int,
    resume_from_step: int,
    target_end_step: int,
    start_lr: float,
    min_lr: float = MIN_LR,
) -> float:
    """Smooth cosine decay from `start_lr` (exact LR at `resume_from_step`) down to `min_lr` at `target_end_step`."""
    denom = max(1, target_end_step - resume_from_step)
    progress = min(1.0, max(0.0, float(opt_step - resume_from_step) / float(denom)))
    cosine = 0.5 * (1.0 + math.cos(math.pi * progress))
    return min_lr + (start_lr - min_lr) * cosine


def build_resume_epoch1_schedule(
    n_train: int,
    seed: int = TRAIN_SEED,
    resume_from_step: int = 267,
    target_end_step: int = 533,
    effective_batch_size: int = EFFECTIVE_BATCH_SIZE,
    orig_total_steps: int = 800,
    orig_warmup_steps: int = 40,
) -> dict[str, Any]:
    """Construct the exact unseen Epoch-1 remainder slice for resuming `resume_from_step -> target_end_step`.

    Reproduces the exact `random.Random(seed)` Epoch-1 shuffle used in `build_1p5_epoch_schedule`,
    asserts zero overlap with steps `1..resume_from_step` and exact union == all `n_train` traces,
    and distributes the `4,259` unseen traces across exact `266` steps (`263x16 + 3x17 = 4,259`)
    so steps `1..533` cover 100% of all `8,531` traces exactly once with zero noisy tiny final step.
    """
    rng1 = random.Random(seed)
    ep1_indices = list(range(n_train))
    rng1.shuffle(ep1_indices)

    seen_count = resume_from_step * effective_batch_size
    if seen_count >= n_train:
        raise AssertionError(f"seen_count ({seen_count}) >= n_train ({n_train})")
    seen_indices = ep1_indices[:seen_count]
    remaining_indices = ep1_indices[seen_count:]

    seen_set = set(seen_indices)
    rem_set = set(remaining_indices)
    if seen_set & rem_set:
        raise AssertionError(f"Resume slice overlap detected: {len(seen_set & rem_set)} indices!")
    if (seen_set | rem_set) != set(range(n_train)):
        raise AssertionError(
            f"Resume union mismatch: got {len(seen_set | rem_set)} vs n_train={n_train}"
        )

    n_resume_steps = target_end_step - resume_from_step
    if n_resume_steps <= 0:
        raise ValueError(f"target_end_step ({target_end_step}) must exceed resume_from_step ({resume_from_step})")

    base_bs = len(remaining_indices) // n_resume_steps
    rem_extra = len(remaining_indices) % n_resume_steps
    step_slices: list[tuple[int, list[int]]] = []
    cursor = 0
    for offset in range(n_resume_steps):
        opt_step = resume_from_step + 1 + offset
        # Place the +1 remainder traces on the final `rem_extra` steps (e.g. steps 531, 532, 533 -> 17 traces)
        bs = base_bs + (1 if offset >= (n_resume_steps - rem_extra) else 0)
        chunk = remaining_indices[cursor : cursor + bs]
        cursor += bs
        step_slices.append((opt_step, chunk))

    if cursor != len(remaining_indices):
        raise AssertionError(f"Cursor mismatch: {cursor} != {len(remaining_indices)}")

    start_lr = lr_at_optimizer_step(
        zero_based_step=resume_from_step - 1,
        total_opt_steps=orig_total_steps,
        warmup_steps=orig_warmup_steps,
    )
    first_val_step = ((resume_from_step // VAL_EVAL_EVERY) + 1) * VAL_EVAL_EVERY
    val_eval_steps = sorted(
        {
            *range(first_val_step, target_end_step + 1, VAL_EVAL_EVERY),
            target_end_step,
        }
    )

    return {
        "n_train": n_train,
        "resume_from_step": resume_from_step,
        "target_end_step": target_end_step,
        "seen_before_resume": len(seen_indices),
        "remaining_unseen_traces": len(remaining_indices),
        "total_epoch1_union": len(seen_set | rem_set),
        "disjoint_verified": True,
        "n_resume_steps": n_resume_steps,
        "base_batch_size": base_bs,
        "extra_one_trace_steps": rem_extra,
        "start_lr": start_lr,
        "end_lr": MIN_LR,
        "val_eval_steps": val_eval_steps,
        "step_slices": step_slices,
    }


def pack_sorted_microbatches(
    items: list[dict[str, Any]],
    max_tokens: int,
    max_batch_size: int,
) -> list[list[dict[str, Any]]]:
    """Sort items by sequence length and group into VRAM-safe padded microbatches."""
    ordered = sorted(items, key=lambda x: x["seq_len"])
    batches: list[list[dict[str, Any]]] = []
    cur: list[dict[str, Any]] = []
    for item in ordered:
        L = item["seq_len"]
        if cur and ((len(cur) + 1) * L > max_tokens or len(cur) >= max_batch_size):
            batches.append(cur)
            cur = [item]
        else:
            cur.append(item)
    if cur:
        batches.append(cur)
    return batches


def verify_zero_contamination_and_manifest(
    train_path: Path,
    val_path: Path,
    test_path: Path,
    manifest_path: Path,
) -> dict[str, Any]:
    """Strictly verify zero family/ID overlap across train/val/test and frozen manifest SHA-256."""
    manifest_sha = _sha256_file(manifest_path)
    if manifest_sha != EXPECTED_MANIFEST_SHA256:
        raise AssertionError(
            f"frozen-eval-manifest.json SHA-256 mismatch! "
            f"got={manifest_sha}, expected={EXPECTED_MANIFEST_SHA256}"
        )

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    val_rows = _read_jsonl(val_path)
    test_rows = _read_jsonl(test_path)
    train_rows = _read_jsonl(train_path)

    def _split_sets(rows: list[dict[str, Any]]) -> tuple[set[str], set[str]]:
        ids = {_extract_item_id(r, i) for i, r in enumerate(rows)}
        fams = {str(r.get("familyGroupKey", "")).strip() for r in rows}
        if "" in fams:
            raise AssertionError("Found empty familyGroupKey in split!")
        return ids, fams

    tr_ids, tr_fams = _split_sets(train_rows)
    va_ids, va_fams = _split_sets(val_rows)
    te_ids, te_fams = _split_sets(test_rows)

    overlaps = {
        "fams_train_val": len(tr_fams & va_fams),
        "fams_train_test": len(tr_fams & te_fams),
        "fams_val_test": len(va_fams & te_fams),
        "ids_train_val": len(tr_ids & va_ids),
        "ids_train_test": len(tr_ids & te_ids),
        "ids_val_test": len(va_ids & te_ids),
    }
    if any(v != 0 for v in overlaps.values()):
        raise AssertionError(f"Cross-split contamination detected: {overlaps}")

    # Verify locked val/test families match frozen-eval-manifest.json (`frozenGroups`)
    manifest_groups = manifest.get("frozenGroups")
    if not isinstance(manifest_groups, dict) or not manifest_groups:
        raise AssertionError("frozen-eval-manifest.json missing non-empty 'frozenGroups' map!")
    locked_val_fams = {k for k, v in manifest_groups.items() if v == "val"}
    locked_test_fams = {k for k, v in manifest_groups.items() if v == "test"}
    if va_fams != locked_val_fams:
        raise AssertionError(
            f"val.jsonl families ({len(va_fams)}) differ from frozen manifest ({len(locked_val_fams)})!"
        )
    if te_fams != locked_test_fams:
        raise AssertionError(
            f"test.jsonl families ({len(te_fams)}) differ from frozen manifest ({len(locked_test_fams)})!"
        )
    if tr_fams & (locked_val_fams | locked_test_fams):
        raise AssertionError("train.jsonl leaked a frozen held-out family from frozenGroups!")

    return {
        "zero_contamination_verified": True,
        "frozen_eval_manifest_sha256": manifest_sha,
        "counts": {
            "train": len(train_rows),
            "val": len(val_rows),
            "test": len(test_rows),
        },
        "families": {
            "train": len(tr_fams),
            "val": len(va_fams),
            "test": len(te_fams),
        },
        "sha256": {
            "train": _sha256_file(train_path),
            "val": _sha256_file(val_path),
            "test": _sha256_file(test_path),
        },
        "overlaps": overlaps,
    }


def build_phase12_template_rep_cases(
    novel_1500_path: Path,
    r1_novel_rollouts_path: Path,
) -> list[dict[str, Any]]:
    """Assemble exact 11 unseen Phase 1.2 prompt cases + fallback receipts (0 test.jsonl usage)."""
    novel_by_id = {r["id"]: r for r in _read_jsonl(novel_1500_path)}
    rollouts_by_id = {r["id"]: r for r in _read_jsonl(r1_novel_rollouts_path)}

    cases: list[dict[str, Any]] = []
    seen_domains: set[str] = set()
    for pid in PHASE12_SELECTED_PROMPT_IDS:
        rec = novel_by_id[pid]
        ro = rollouts_by_id[pid]
        u = json.loads(rec["messages"][1]["content"])
        dom = u["domain"]
        s0 = u["syllabi"][0]
        if dom in seen_domains:
            raise AssertionError(f"Duplicate domain in Phase 1.2 prompt list: {dom}")
        seen_domains.add(dom)
        if not (ro.get("assistantStep1Raw") and ro.get("toolReceiptRaw")):
            raise AssertionError(f"Missing verified fallback Step 1 receipt for {pid}")
        cases.append(
            {
                "prompt_id": pid,
                "domain": dom,
                "syllabus": s0["syllabus"],
                "level": s0["level"],
                "topic_id": s0["topicId"],
                "subtopic_id": s0["subtopicId"],
                "format": u["format"],
                "difficulty": u["difficulty"],
                "total_marks": u["totalMarks"],
                "concept_id": u["conceptId"],
                "template_archetype": u["templateArchetype"],
                "base_system_prompt": rec["messages"][0]["content"],
                "user_prompt_json": rec["messages"][1]["content"],
                "fallback_step1_raw": ro["assistantStep1Raw"],
                "fallback_tool_receipt_json": ro["toolReceiptRaw"],
            }
        )

    if seen_domains != set(DOMAINS_ORDER):
        raise AssertionError(f"Missing domains in 11x10 cases: {set(DOMAINS_ORDER) - seen_domains}")
    cases.sort(key=lambda c: DOMAINS_ORDER.index(c["domain"]))
    return cases


def _strip_thinking_and_fences(raw: str) -> str:
    if not isinstance(raw, str):
        return ""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.IGNORECASE).strip()
    m_close = re.search(r"</think>", cleaned, flags=re.IGNORECASE)
    if m_close:
        cleaned = cleaned[m_close.end() :].strip()
    if re.match(r"^<think>", cleaned, flags=re.IGNORECASE):
        b_idx = cleaned.find("{")
        cleaned = (
            cleaned[b_idx:].strip()
            if b_idx != -1
            else re.sub(r"^<think>", "", cleaned, flags=re.IGNORECASE).strip()
        )
    m_tc = re.search(r"<tool_call>([\s\S]*?)</tool_call>", cleaned, flags=re.IGNORECASE)
    if m_tc:
        cleaned = m_tc.group(1).strip()
    m_fence = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", cleaned, flags=re.IGNORECASE)
    if m_fence:
        cleaned = m_fence.group(1).strip()
    return cleaned


def _is_valid_step2_top_level_object(obj: Any) -> bool:
    if not isinstance(obj, dict):
        return False
    stem = obj.get("stem")
    if not isinstance(stem, str) or not stem.strip():
        return False
    has_options = isinstance(obj.get("options"), list)
    has_parts = isinstance(obj.get("parts"), list)
    return has_options or has_parts


def _extract_first_json_object(
    raw: str,
    *,
    require_step2_top_level: bool = False,
) -> dict[str, Any] | None:
    cleaned = _strip_thinking_and_fences(raw)
    if not cleaned:
        return None
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            if require_step2_top_level and not _is_valid_step2_top_level_object(obj):
                return None
            return obj
    except Exception:
        pass

    # If the response itself begins with '{', NEVER scan into nested inner
    # objects (e.g. parts[0] when outer JSON has a bracket-swap typo like '"}]').
    stripped_lead = cleaned.lstrip()
    decoder = json.JSONDecoder()
    if stripped_lead.startswith("{"):
        try:
            obj, _ = decoder.raw_decode(stripped_lead)
            if isinstance(obj, dict):
                if require_step2_top_level and not _is_valid_step2_top_level_object(obj):
                    return None
                return obj
        except Exception:
            return None
        return None

    # Otherwise, allow leading prose before the first top-level '{', but never
    # descend into nested '{' tokens inside a malformed outer object.
    first_brace = cleaned.find("{")
    if first_brace == -1:
        return None
    try:
        obj, _ = decoder.raw_decode(cleaned[first_brace:])
        if isinstance(obj, dict):
            if require_step2_top_level and not _is_valid_step2_top_level_object(obj):
                return None
            return obj
    except Exception:
        return None
    return None


# ---------------------------------------------------------------------------
# In-Container TypeScript Solver / Rollout Evaluator Helpers
# ---------------------------------------------------------------------------
def _run_ts_solve_step1(
    proposals: list[dict[str, Any]],
    work_dir: Path,
) -> dict[str, dict[str, Any]]:
    in_path = work_dir / "step1_proposals.jsonl"
    out_path = work_dir / "step1_receipts.jsonl"
    _write_jsonl(in_path, proposals)
    proc = subprocess.run(
        [
            "npx",
            "tsx",
            "scripts/benchmark/solve-step1-batch.ts",
            "--input",
            str(in_path),
            "--output",
            str(out_path),
        ],
        cwd=WORKSPACE_REMOTE_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"solve-step1-batch.ts failed (rc={proc.returncode}): {proc.stderr}")
    receipts = _read_jsonl(out_path)
    return {str(r["id"]): r for r in receipts}


def _run_ts_evaluate_rollouts(
    rollouts: list[dict[str, Any]],
    split_file: Path,
    report_out: Path,
    items_out: Path | None = None,
    rollouts_save_path: Path | None = None,
    rollouts_only: bool = False,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    rollouts_path = rollouts_save_path or report_out.with_suffix(".rollouts.jsonl")
    _write_jsonl(rollouts_path, rollouts)
    eff_items_out = items_out or report_out.with_suffix(".items.jsonl")
    cmd = [
        "npx",
        "tsx",
        "scripts/benchmark/evaluate-model-rollouts.ts",
        "--rollouts",
        str(rollouts_path),
        "--split-file",
        str(split_file),
        "--output",
        str(report_out),
        "--items-output",
        str(eff_items_out),
    ]
    if rollouts_only:
        cmd.append("--rollouts-only")
    proc = subprocess.run(
        cmd,
        cwd=WORKSPACE_REMOTE_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"evaluate-model-rollouts.ts failed (rc={proc.returncode}): {proc.stderr}"
        )
    report = json.loads(report_out.read_text(encoding="utf-8"))
    item_evals = _read_jsonl(eff_items_out) if eff_items_out.exists() else []
    if items_out is None and eff_items_out.exists():
        eff_items_out.unlink(missing_ok=True)
    if rollouts_save_path is None and rollouts_path.exists():
        rollouts_path.unlink(missing_ok=True)
    return report, item_evals


# ---------------------------------------------------------------------------
# Isolated Subprocess GPU Workers (100% VRAM reclamation between phases)
# ---------------------------------------------------------------------------
def _gpu_worker_entry(target_fn: Any, kwargs: dict[str, Any], result_path_str: str) -> None:
    try:
        res = target_fn(**kwargs)
        Path(result_path_str).write_text(json.dumps(res), encoding="utf-8")
    except Exception as exc:
        tb = traceback.format_exc()
        Path(result_path_str).write_text(
            json.dumps({"error": repr(exc), "traceback": tb}), encoding="utf-8"
        )
        print(f"[GPU WORKER ERROR in {target_fn.__name__}]\n{tb}", file=sys.stderr, flush=True)
        raise


def _spawn_gpu_worker(target_fn: Any, kwargs: dict[str, Any]) -> dict[str, Any]:
    ctx = mp.get_context("spawn")
    with tempfile.NamedTemporaryFile(prefix="sp_v3_gpu_", suffix=".json", delete=False) as tf:
        result_path = Path(tf.name)
    try:
        proc = ctx.Process(target=_gpu_worker_entry, args=(target_fn, kwargs, str(result_path)))
        proc.start()
        proc.join()
        if proc.exitcode != 0:
            detail = result_path.read_text(encoding="utf-8") if result_path.exists() else "no output"
            raise RuntimeError(
                f"GPU worker {target_fn.__name__} exited with code {proc.exitcode}: {detail}"
            )
        return json.loads(result_path.read_text(encoding="utf-8"))
    finally:
        result_path.unlink(missing_ok=True)


def _merge_adapter_worker(
    base_model_dir: str,
    adapter_dir_str: str,
    merged_out_dir_str: str,
) -> dict[str, Any]:
    """Merge saved bf16 LoRA adapter into temporary directory for vLLM evaluation."""
    import torch
    from peft import PeftModel
    from transformers import AutoModelForImageTextToText, AutoTokenizer

    t0 = time.time()
    tokenizer = AutoTokenizer.from_pretrained(base_model_dir, trust_remote_code=False)
    base = AutoModelForImageTextToText.from_pretrained(
        base_model_dir,
        dtype=torch.bfloat16,
        device_map="cuda:0",
    )
    peft_m = PeftModel.from_pretrained(base, adapter_dir_str, is_trainable=False)
    merged = peft_m.merge_and_unload()
    merged_dir = Path(merged_out_dir_str)
    if merged_dir.exists():
        shutil.rmtree(merged_dir)
    merged_dir.mkdir(parents=True, exist_ok=True)
    merged.save_pretrained(str(merged_dir), max_shard_size="10GB")
    tokenizer.save_pretrained(str(merged_dir))

    del merged
    del peft_m
    del base
    gc.collect()
    torch.cuda.empty_cache()
    elapsed = round(time.time() - t0, 2)
    print(f"[Merge] {adapter_dir_str} -> {merged_out_dir_str} in {elapsed}s", flush=True)
    return {"elapsed_sec": elapsed, "merged_dir": merged_out_dir_str}


class _V3BatchInferenceEngine:
    """High-throughput batched vLLM engine (`max_model_len=12288`, `enable_prefix_caching=True`)."""

    def __init__(self, model_dir: str, max_model_len: int = VLLM_MAX_MODEL_LEN) -> None:
        from transformers import AutoTokenizer

        self.model_dir = model_dir
        self.max_model_len = max_model_len
        self.tokenizer = AutoTokenizer.from_pretrained(model_dir, trust_remote_code=False)
        self.im_end_id = int(self.tokenizer.convert_tokens_to_ids("<|im_end|>"))
        self.stop_ids = [self.im_end_id]
        if (
            self.tokenizer.eos_token_id is not None
            and int(self.tokenizer.eos_token_id) not in self.stop_ids
        ):
            self.stop_ids.append(int(self.tokenizer.eos_token_id))
        self.backend = "vllm"
        self.llm: Any = None
        self.hf_model: Any = None

        try:
            from vllm import LLM

            self.llm = LLM(
                model=model_dir,
                dtype="bfloat16",
                max_model_len=max_model_len,
                gpu_memory_utilization=0.88,
                language_model_only=True,
                enable_prefix_caching=True,
            )
        except Exception as exc:
            print(
                f"[V3Inference] vLLM unavailable ({exc!r}); falling back to batched HF bf16.",
                flush=True,
            )
            import torch
            from transformers import AutoModelForImageTextToText

            self.backend = "hf"
            self.tokenizer.padding_side = "left"
            if self.tokenizer.pad_token_id is None:
                self.tokenizer.pad_token_id = self.tokenizer.eos_token_id
            self.hf_model = AutoModelForImageTextToText.from_pretrained(
                model_dir,
                dtype=torch.bfloat16,
                device_map="cuda:0",
            )
            self.hf_model.eval()

    def format_prompt(self, messages: list[dict[str, str]]) -> str:
        return self.tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
        )

    def generate_batch(
        self,
        prompt_strs: list[str],
        temperature: float = 0.0,
        top_p: float = 0.95,
        max_tokens: int = STEP2_MAX_TOKENS,
        seed: int = 42,
    ) -> list[str]:
        if not prompt_strs:
            return []
        if self.backend == "vllm":
            from vllm import SamplingParams

            sp = SamplingParams(
                temperature=temperature,
                top_p=top_p if temperature > 0 else 1.0,
                max_tokens=max_tokens,
                stop_token_ids=self.stop_ids,
                seed=seed,
            )
            outs = self.llm.generate(prompt_strs, sp)
            return [o.outputs[0].text for o in outs]

        import torch

        results: list[str] = []
        batch_size = 12
        for start in range(0, len(prompt_strs), batch_size):
            chunk = prompt_strs[start : start + batch_size]
            enc = self.tokenizer(
                chunk,
                return_tensors="pt",
                padding=True,
                truncation=True,
                max_length=MAX_SEQ_LEN,
                add_special_tokens=False,
            ).to("cuda:0")
            in_len = enc["input_ids"].shape[1]
            with torch.no_grad():
                gen = self.hf_model.generate(
                    **enc,
                    max_new_tokens=max_tokens,
                    do_sample=temperature > 0.0,
                    temperature=temperature if temperature > 0.0 else None,
                    top_p=top_p if temperature > 0.0 else None,
                    eos_token_id=self.stop_ids,
                    pad_token_id=self.tokenizer.pad_token_id,
                )
            for row_idx in range(gen.shape[0]):
                results.append(
                    self.tokenizer.decode(gen[row_idx][in_len:], skip_special_tokens=True)
                )
        return results

    def generate_batch_per_seed(
        self,
        prompt_strs: list[str],
        req_seeds: list[int],
        temperature: float = TEMPLATE_REP_TEMP,
        top_p: float = TEMPLATE_REP_TOP_P,
        max_tokens: int = STEP2_MAX_TOKENS,
    ) -> list[str]:
        if not prompt_strs:
            return []
        if self.backend == "vllm":
            from vllm import SamplingParams

            params_list = [
                SamplingParams(
                    temperature=temperature,
                    top_p=top_p,
                    max_tokens=max_tokens,
                    stop_token_ids=self.stop_ids,
                    seed=int(s),
                )
                for s in req_seeds
            ]
            outs = self.llm.generate(prompt_strs, params_list)
            return [o.outputs[0].text for o in outs]

        import torch

        out_texts = [""] * len(prompt_strs)
        by_seed: dict[int, list[int]] = defaultdict(list)
        for idx, s in enumerate(req_seeds):
            by_seed[int(s)].append(idx)
        for s, idxs in sorted(by_seed.items()):
            torch.manual_seed(s)
            torch.cuda.manual_seed_all(s)
            chunk = [prompt_strs[i] for i in idxs]
            enc = self.tokenizer(
                chunk,
                return_tensors="pt",
                padding=True,
                truncation=True,
                max_length=MAX_SEQ_LEN,
                add_special_tokens=False,
            ).to("cuda:0")
            in_len = enc["input_ids"].shape[1]
            with torch.no_grad():
                gen = self.hf_model.generate(
                    **enc,
                    max_new_tokens=max_tokens,
                    do_sample=True,
                    temperature=temperature,
                    top_p=top_p,
                    eos_token_id=self.stop_ids,
                    pad_token_id=self.tokenizer.pad_token_id,
                )
            for row_pos, orig_i in enumerate(idxs):
                out_texts[orig_i] = self.tokenizer.decode(
                    gen[row_pos][in_len:], skip_special_tokens=True
                )
        return out_texts

    def close(self) -> None:
        import torch

        if self.llm is not None:
            del self.llm
            self.llm = None
        if self.hf_model is not None:
            del self.hf_model
            self.hf_model = None
        gc.collect()
        torch.cuda.empty_cache()


def _eval_split_on_engine(
    engine: _V3BatchInferenceEngine,
    split_file_str: str,
    domain_schemas: dict[str, Any],
    out_dir_str: str,
    split_prefix: str,
    include_one_retry: bool = True,
    include_teacher_forced_step2: bool = True,
    save_verified_candidates_jsonl: str | None = None,
) -> dict[str, Any]:
    """Run closed-loop 0-retry, 1-retry, and optional teacher-forced Step 2 on an active engine."""
    t0 = time.time()
    split_file = Path(split_file_str)
    out_dir = Path(out_dir_str)
    rollouts_dir = out_dir / "rollouts"
    rollouts_dir.mkdir(parents=True, exist_ok=True)

    records = _read_jsonl(split_file)

    item_ids: list[str] = []
    domains: list[str] = []
    aug_systems: list[str] = []
    user_msgs: list[dict[str, str]] = []
    step1_prompts_a1: list[str] = []

    for idx, rec in enumerate(records):
        iid = _extract_item_id(rec, idx)
        dom = _extract_domain(rec)
        base_sys = rec["messages"][0]["content"]
        user_msg = {"role": "user", "content": rec["messages"][1]["content"]}
        aug_sys = build_augmented_system_prompt(base_sys, dom, domain_schemas)

        item_ids.append(iid)
        domains.append(dom)
        aug_systems.append(aug_sys)
        user_msgs.append(user_msg)
        step1_prompts_a1.append(
            engine.format_prompt([{"role": "system", "content": aug_sys}, user_msg])
        )

    # 1. Attempt 1: Step 1 proposals (greedy temp=0.0)
    print(
        f"[Eval:{split_prefix}] Generating {len(step1_prompts_a1)} Step 1 proposals...",
        flush=True,
    )
    step1_outs_a1 = engine.generate_batch(
        step1_prompts_a1, temperature=0.0, max_tokens=STEP1_MAX_TOKENS, seed=42
    )

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        proposals_a1 = [
            {"id": iid, "domain": dom, "assistantStep1Raw": raw}
            for iid, dom, raw in zip(item_ids, domains, step1_outs_a1)
        ]
        receipts_a1 = _run_ts_solve_step1(proposals_a1, tmp)

        # 2. Build Step 2 prompts for valid Step 1s + optional Teacher-Forced Step 2 prompts
        valid_indices_a1: list[int] = []
        combined_step2_prompts: list[str] = []

        for idx, iid in enumerate(item_ids):
            rec_s1 = receipts_a1.get(iid, {})
            if rec_s1.get("valid"):
                valid_indices_a1.append(idx)
                msgs_s2 = [
                    {"role": "system", "content": aug_systems[idx]},
                    user_msgs[idx],
                    {"role": "assistant", "content": step1_outs_a1[idx]},
                    {"role": "tool", "content": rec_s1["toolReceiptJson"]},
                ]
                combined_step2_prompts.append(engine.format_prompt(msgs_s2))

        tf_indices: list[int] = []
        has_gold_turns = include_teacher_forced_step2 and all(
            len(r.get("messages", [])) >= 4 for r in records
        )
        if has_gold_turns:
            for idx, rec in enumerate(records):
                tf_indices.append(idx)
                msgs_tf = [
                    {"role": "system", "content": aug_systems[idx]},
                    user_msgs[idx],
                    {"role": "assistant", "content": rec["messages"][2]["content"]},
                    {"role": "tool", "content": rec["messages"][3]["content"]},
                ]
                combined_step2_prompts.append(engine.format_prompt(msgs_tf))

        print(
            f"[Eval:{split_prefix}] Generating {len(combined_step2_prompts)} Step 2 packages "
            f"(closed-loop valid={len(valid_indices_a1)}, teacher-forced={len(tf_indices)})...",
            flush=True,
        )
        combined_step2_outs = engine.generate_batch(
            combined_step2_prompts, temperature=0.0, max_tokens=STEP2_MAX_TOKENS, seed=42
        )

        step2_map_a1: dict[int, str] = {}
        for pos, orig_idx in enumerate(valid_indices_a1):
            step2_map_a1[orig_idx] = combined_step2_outs[pos]

        rollouts_a1: list[dict[str, Any]] = []
        for idx, iid in enumerate(item_ids):
            rec_s1 = receipts_a1.get(iid, {})
            rollouts_a1.append(
                {
                    "id": iid,
                    "itemId": iid,
                    "domain": domains[idx],
                    "assistantStep1Raw": step1_outs_a1[idx],
                    "toolReceiptRaw": rec_s1.get("toolReceiptJson", ""),
                    "assistantStep2Raw": step2_map_a1.get(idx, ""),
                    "attemptsUsed": 1,
                    "mode": "zero-retry",
                }
            )

        zero_report_path = out_dir / f"{split_prefix}_zero_retry.json"
        zero_rollouts_path = rollouts_dir / f"{split_prefix}_zero_retry.jsonl"
        zero_report, zero_item_evals = _run_ts_evaluate_rollouts(
            rollouts=rollouts_a1,
            split_file=split_file,
            report_out=zero_report_path,
            rollouts_save_path=zero_rollouts_path,
        )
        zero_eval_by_id = {str(ev["id"]): ev for ev in zero_item_evals}

        tf_report: dict[str, Any] | None = None
        if has_gold_turns:
            offset = len(valid_indices_a1)
            rollouts_tf: list[dict[str, Any]] = []
            for pos, idx in enumerate(tf_indices):
                iid = item_ids[idx]
                rec = records[idx]
                rollouts_tf.append(
                    {
                        "id": iid,
                        "itemId": iid,
                        "domain": domains[idx],
                        "assistantStep1Raw": rec["messages"][2]["content"],
                        "toolReceiptRaw": rec["messages"][3]["content"],
                        "assistantStep2Raw": combined_step2_outs[offset + pos],
                        "attemptsUsed": 1,
                        "mode": "teacher-forced-step2",
                    }
                )
            tf_report_path = out_dir / f"{split_prefix}_teacher_forced_step2.json"
            tf_rollouts_path = rollouts_dir / f"{split_prefix}_teacher_forced_step2.jsonl"
            tf_report, _ = _run_ts_evaluate_rollouts(
                rollouts=rollouts_tf,
                split_file=split_file,
                report_out=tf_report_path,
                rollouts_save_path=tf_rollouts_path,
            )

        # 3. Attempt 2: Closed-loop 1-retry ONLY for items failing Attempt 1
        one_retry_report: dict[str, Any] | None = None
        final_rollouts = list(rollouts_a1)
        final_eval_by_id = dict(zero_eval_by_id)

        if include_one_retry:
            step1_retry_indices: list[int] = []
            step1_retry_prompts: list[str] = []
            step2_only_retry_indices: list[int] = []
            step2_only_retry_prompts: list[str] = []

            spec_level_syl_codes = {
                "gravity-convention-mismatch",
                "retired-ib-2016-exclusion",
                "level-leakage",
                "concept-excluded-from-syllabus",
            }

            for idx, iid in enumerate(item_ids):
                ev = zero_eval_by_id.get(iid, {})
                if ev.get("endToEndVerified"):
                    continue
                syl_issues = ev.get("syllabusIssues", []) or []
                syl_codes = {str(si.get("code", "")) for si in syl_issues if isinstance(si, dict)}
                needs_step1_retry = (not ev.get("step1SolverPass")) or bool(
                    syl_codes & spec_level_syl_codes
                )

                if needs_step1_retry:
                    rec_s1 = receipts_a1.get(iid, {})
                    feedback = {
                        "status": "error",
                        "errorStage": rec_s1.get("errorStage", "syllabus-or-solver"),
                        "errorMessage": rec_s1.get("errorMessage", ""),
                        "syllabusIssues": [si.get("message", "") for si in syl_issues[:3]],
                        "instruction": (
                            "Emit ONLY a corrected Step 1 JSON object with valid scenarioSpec, "
                            "non-empty hiddenQuantities, questionPlan, and exact syllabus gravity convention."
                        ),
                    }
                    retry_user = {
                        "role": "user",
                        "content": (
                            f"{user_msgs[idx]['content']}\n\n"
                            f"PREVIOUS_ATTEMPT_DIAGNOSTIC: {json.dumps(feedback, ensure_ascii=False)}"
                        ),
                    }
                    step1_retry_indices.append(idx)
                    step1_retry_prompts.append(
                        engine.format_prompt(
                            [{"role": "system", "content": aug_systems[idx]}, retry_user]
                        )
                    )
                else:
                    rec_s1 = receipts_a1[iid]
                    gate_issues = ev.get("gateIssues", []) or []
                    diag = {
                        "gateIssues": [gi.get("message", "") for gi in gate_issues[:4]],
                        "syllabusIssues": [si.get("message", "") for si in syl_issues[:3]],
                        "instruction": (
                            "Re-author ONLY the Step 2 JSON question package so all numerical answers and "
                            "workedSolution match formattedQuantities3sf to 3 significant figures, all 4 MCQ "
                            "options are distinct with distractorRationales, marks sum to totalMarks, and "
                            "gravity/syllabus rules are respected."
                        ),
                    }
                    augmented_receipt = json.loads(rec_s1["toolReceiptJson"])
                    augmented_receipt["retryFeedback"] = diag
                    msgs_retry_s2 = [
                        {"role": "system", "content": aug_systems[idx]},
                        user_msgs[idx],
                        {"role": "assistant", "content": step1_outs_a1[idx]},
                        {"role": "tool", "content": json.dumps(augmented_receipt, ensure_ascii=False)},
                    ]
                    step2_only_retry_indices.append(idx)
                    step2_only_retry_prompts.append(engine.format_prompt(msgs_retry_s2))

            repaired_rollouts_by_idx: dict[int, dict[str, Any]] = {}

            if step1_retry_prompts:
                print(
                    f"[Eval:{split_prefix}] 1-retry regenerating {len(step1_retry_prompts)} Step 1 proposals...",
                    flush=True,
                )
                s1_retry_outs = engine.generate_batch(
                    step1_retry_prompts, temperature=0.25, max_tokens=STEP1_MAX_TOKENS, seed=101
                )
                proposals_a2 = [
                    {"id": item_ids[idx], "domain": domains[idx], "assistantStep1Raw": raw}
                    for idx, raw in zip(step1_retry_indices, s1_retry_outs)
                ]
                receipts_a2 = _run_ts_solve_step1(proposals_a2, tmp)

                s1_retry_valid_indices: list[int] = []
                s1_retry_s2_prompts: list[str] = []
                s1_retry_raw_by_idx = dict(zip(step1_retry_indices, s1_retry_outs))

                for idx in step1_retry_indices:
                    iid = item_ids[idx]
                    r2 = receipts_a2.get(iid, {})
                    if r2.get("valid"):
                        s1_retry_valid_indices.append(idx)
                        msgs_s2 = [
                            {"role": "system", "content": aug_systems[idx]},
                            user_msgs[idx],
                            {"role": "assistant", "content": s1_retry_raw_by_idx[idx]},
                            {"role": "tool", "content": r2["toolReceiptJson"]},
                        ]
                        s1_retry_s2_prompts.append(engine.format_prompt(msgs_s2))
                    else:
                        repaired_rollouts_by_idx[idx] = {
                            "id": iid,
                            "itemId": iid,
                            "domain": domains[idx],
                            "assistantStep1Raw": s1_retry_raw_by_idx[idx],
                            "toolReceiptRaw": "",
                            "assistantStep2Raw": "",
                            "attemptsUsed": 2,
                            "mode": "one-retry",
                        }

                if s1_retry_s2_prompts:
                    s1_retry_s2_outs = engine.generate_batch(
                        s1_retry_s2_prompts,
                        temperature=0.15,
                        max_tokens=STEP2_MAX_TOKENS,
                        seed=102,
                    )
                    for idx, s2_raw in zip(s1_retry_valid_indices, s1_retry_s2_outs):
                        iid = item_ids[idx]
                        repaired_rollouts_by_idx[idx] = {
                            "id": iid,
                            "itemId": iid,
                            "domain": domains[idx],
                            "assistantStep1Raw": s1_retry_raw_by_idx[idx],
                            "toolReceiptRaw": receipts_a2[iid]["toolReceiptJson"],
                            "assistantStep2Raw": s2_raw,
                            "attemptsUsed": 2,
                            "mode": "one-retry",
                        }

            if step2_only_retry_prompts:
                print(
                    f"[Eval:{split_prefix}] 1-retry regenerating {len(step2_only_retry_prompts)} Step 2 packages...",
                    flush=True,
                )
                s2_retry_outs = engine.generate_batch(
                    step2_only_retry_prompts,
                    temperature=0.25,
                    max_tokens=STEP2_MAX_TOKENS,
                    seed=103,
                )
                for idx, s2_raw in zip(step2_only_retry_indices, s2_retry_outs):
                    iid = item_ids[idx]
                    repaired_rollouts_by_idx[idx] = {
                        "id": iid,
                        "itemId": iid,
                        "domain": domains[idx],
                        "assistantStep1Raw": step1_outs_a1[idx],
                        "toolReceiptRaw": receipts_a1[iid]["toolReceiptJson"],
                        "assistantStep2Raw": s2_raw,
                        "attemptsUsed": 2,
                        "mode": "one-retry",
                    }

            if repaired_rollouts_by_idx:
                subset_rollouts = [
                    repaired_rollouts_by_idx[i] for i in sorted(repaired_rollouts_by_idx)
                ]
                _, subset_evals = _run_ts_evaluate_rollouts(
                    rollouts=subset_rollouts,
                    split_file=split_file,
                    report_out=tmp / "retry_subset_report.json",
                    rollouts_only=True,
                )
                subset_eval_by_id = {str(ev["id"]): ev for ev in subset_evals}

                for idx, cand_rollout in repaired_rollouts_by_idx.items():
                    iid = item_ids[idx]
                    old_ev = zero_eval_by_id.get(iid, {})
                    new_ev = subset_eval_by_id.get(iid, {})
                    old_rank = (
                        int(bool(old_ev.get("endToEndVerified"))),
                        int(bool(old_ev.get("step2AuthorGatePass"))),
                        int(bool(old_ev.get("step1SolverPass"))),
                        int(bool(old_ev.get("step1JsonValid"))),
                    )
                    new_rank = (
                        int(bool(new_ev.get("endToEndVerified"))),
                        int(bool(new_ev.get("step2AuthorGatePass"))),
                        int(bool(new_ev.get("step1SolverPass"))),
                        int(bool(new_ev.get("step1JsonValid"))),
                    )
                    if new_rank >= old_rank:
                        final_rollouts[idx] = cand_rollout
                    else:
                        kept = dict(rollouts_a1[idx])
                        kept["attemptsUsed"] = 2
                        kept["mode"] = "one-retry"
                        final_rollouts[idx] = kept

            one_report_path = out_dir / f"{split_prefix}_one_retry.json"
            one_rollouts_path = rollouts_dir / f"{split_prefix}_one_retry.jsonl"
            one_retry_report, one_item_evals = _run_ts_evaluate_rollouts(
                rollouts=final_rollouts,
                split_file=split_file,
                report_out=one_report_path,
                rollouts_save_path=one_rollouts_path,
            )
            final_eval_by_id = {str(ev["id"]): ev for ev in one_item_evals}

        if save_verified_candidates_jsonl:
            verified_rows = []
            for r in final_rollouts:
                iid = str(r["id"])
                ev = final_eval_by_id.get(iid, {})
                if ev.get("endToEndVerified"):
                    verified_rows.append({"rollout": r, "evaluation": ev})
            _write_jsonl(Path(save_verified_candidates_jsonl), verified_rows)

    return {
        "elapsed_sec": round(time.time() - t0, 2),
        "zero_retry": zero_report,
        "one_retry": one_retry_report,
        "teacher_forced_step2": tf_report,
    }


def _run_template_rep_11x10_on_engine(
    engine: _V3BatchInferenceEngine,
    cases: list[dict[str, Any]],
    domain_schemas: dict[str, Any],
    out_jsonl_path: Path,
    champion_label: str,
    adapter_sha256: str,
    schemas_sha256: str,
) -> dict[str, Any]:
    """Run exact Phase 1.2 11-domain x 10-seed Template Repetition Diagnostic on active engine."""
    t0 = time.time()
    run_meta: list[dict[str, Any]] = []
    step1_prompts: list[str] = []
    step1_seeds: list[int] = []

    for case in cases:
        dom = case["domain"]
        aug_sys = build_augmented_system_prompt(case["base_system_prompt"], dom, domain_schemas)
        user_content = case["user_prompt_json"]
        prompt_str = engine.format_prompt(
            [
                {"role": "system", "content": aug_sys},
                {"role": "user", "content": user_content},
            ]
        )
        for s in TEMPLATE_REP_SEEDS:
            run_meta.append(
                {
                    "run_id": f"{dom}__seed{s}",
                    "prompt_id": case["prompt_id"],
                    "domain": dom,
                    "syllabus": case["syllabus"],
                    "level": case["level"],
                    "format": case["format"],
                    "concept_id": case["concept_id"],
                    "template_archetype": case["template_archetype"],
                    "seed": s,
                    "aug_sys": aug_sys,
                    "user_content": user_content,
                    "fallback_step1_raw": case["fallback_step1_raw"],
                    "fallback_tool_receipt_json": case["fallback_tool_receipt_json"],
                }
            )
            step1_prompts.append(prompt_str)
            step1_seeds.append(s)

    t_s1 = time.time()
    print(
        f"[Diag:11x10] Generating {len(step1_prompts)} Step 1 proposals "
        f"(T={TEMPLATE_REP_TEMP}, top_p={TEMPLATE_REP_TOP_P}, seeds=0..9)...",
        flush=True,
    )
    step1_raws = engine.generate_batch_per_seed(
        step1_prompts,
        step1_seeds,
        temperature=TEMPLATE_REP_TEMP,
        top_p=TEMPLATE_REP_TOP_P,
        max_tokens=STEP1_MAX_TOKENS,
    )
    step1_gen_sec = round(time.time() - t_s1, 2)

    t_solve = time.time()
    with tempfile.TemporaryDirectory() as tmpdir:
        proposals = [
            {"id": m["run_id"], "domain": m["domain"], "assistantStep1Raw": raw}
            for m, raw in zip(run_meta, step1_raws)
        ]
        receipts_by_id = _run_ts_solve_step1(proposals, Path(tmpdir))
    solve_sec = round(time.time() - t_solve, 2)
    s1_pass_count = sum(1 for r in receipts_by_id.values() if r.get("valid"))

    step2_prompts: list[str] = []
    step2_seeds: list[int] = []
    used_fallback_flags: list[bool] = []
    effective_s1_for_s2: list[str] = []
    effective_receipt_for_s2: list[str] = []

    for m, s1_raw in zip(run_meta, step1_raws):
        rec = receipts_by_id.get(m["run_id"], {})
        if rec.get("valid") and rec.get("toolReceiptJson"):
            use_fb = False
            s1_ctx = s1_raw
            receipt_ctx = rec["toolReceiptJson"]
        else:
            use_fb = True
            s1_ctx = m["fallback_step1_raw"]
            receipt_ctx = m["fallback_tool_receipt_json"]

        used_fallback_flags.append(use_fb)
        effective_s1_for_s2.append(s1_ctx)
        effective_receipt_for_s2.append(receipt_ctx)

        msgs_s2 = [
            {"role": "system", "content": m["aug_sys"]},
            {"role": "user", "content": m["user_content"]},
            {"role": "assistant", "content": s1_ctx},
            {"role": "tool", "content": receipt_ctx},
        ]
        step2_prompts.append(engine.format_prompt(msgs_s2))
        step2_seeds.append(m["seed"])

    t_s2 = time.time()
    print(
        f"[Diag:11x10] Generating {len(step2_prompts)} Step 2 packages "
        f"(authentic={sum(not f for f in used_fallback_flags)}, "
        f"teacher_forced_fallback={sum(used_fallback_flags)})...",
        flush=True,
    )
    step2_raws = engine.generate_batch_per_seed(
        step2_prompts,
        step2_seeds,
        temperature=TEMPLATE_REP_TEMP,
        top_p=TEMPLATE_REP_TOP_P,
        max_tokens=STEP2_MAX_TOKENS,
    )
    step2_gen_sec = round(time.time() - t_s2, 2)

    output_rows: list[dict[str, Any]] = []
    for m, s1_raw, s2_raw, fb_flag, eff_s1, eff_rec in zip(
        run_meta,
        step1_raws,
        step2_raws,
        used_fallback_flags,
        effective_s1_for_s2,
        effective_receipt_for_s2,
    ):
        rec = receipts_by_id.get(m["run_id"], {})
        parsed_s1 = _extract_first_json_object(s1_raw)
        s1_kind = None
        if isinstance(parsed_s1, dict) and isinstance(parsed_s1.get("scenarioSpec"), dict):
            s1_kind = parsed_s1["scenarioSpec"].get("kind")
        parsed_s2 = _extract_first_json_object(s2_raw, require_step2_top_level=True)
        output_rows.append(
            {
                "run_id": m["run_id"],
                "prompt_id": m["prompt_id"],
                "domain": m["domain"],
                "syllabus": m["syllabus"],
                "level": m["level"],
                "format": m["format"],
                "concept_id": m["concept_id"],
                "template_archetype": m["template_archetype"],
                "seed": m["seed"],
                "temperature": TEMPLATE_REP_TEMP,
                "top_p": TEMPLATE_REP_TOP_P,
                "step1_raw": s1_raw,
                "step1_json_valid": bool(rec.get("jsonValid")),
                "step1_solver_valid": bool(rec.get("valid")),
                "step1_error_stage": rec.get("errorStage"),
                "step1_error_message": rec.get("errorMessage"),
                "step1_solver_id": rec.get("solverId"),
                "step1_scenario_kind": s1_kind,
                "tool_receipt_raw": rec.get("toolReceiptJson", ""),
                "teacher_forced_fallback": fb_flag,
                "step2_input_step1_raw": eff_s1,
                "step2_input_tool_receipt_raw": eff_rec,
                "step2_raw": s2_raw,
                "step2_json_valid": isinstance(parsed_s2, dict),
                "step2_parsed": parsed_s2,
            }
        )

    total_sec = round(time.time() - t0, 2)
    meta_row = {
        "_record_type": "run_metadata",
        "generated_at_utc": _utc_now(),
        "base_model_id": BASE_MODEL_ID,
        "champion_checkpoint": champion_label,
        "adapter_sha256": adapter_sha256,
        "schemas_sha256": schemas_sha256,
        "backend": engine.backend,
        "temperature": TEMPLATE_REP_TEMP,
        "top_p": TEMPLATE_REP_TOP_P,
        "seeds": TEMPLATE_REP_SEEDS,
        "num_domains": len(cases),
        "num_samples_per_domain": len(TEMPLATE_REP_SEEDS),
        "total_generations": len(output_rows),
        "step1_solver_pass_count": s1_pass_count,
        "teacher_forced_fallback_count": sum(used_fallback_flags),
        "timings_sec": {
            "step1_gen_sec": step1_gen_sec,
            "ts_solve_sec": solve_sec,
            "step2_gen_sec": step2_gen_sec,
            "total_sec": total_sec,
        },
    }

    out_jsonl_path.parent.mkdir(parents=True, exist_ok=True)
    with out_jsonl_path.open("w", encoding="utf-8") as f:
        f.write(json.dumps(meta_row, ensure_ascii=False) + "\n")
        for r in output_rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    print(
        f"[Diag:11x10] DONE in {total_sec}s | step1_valid={s1_pass_count}/110, "
        f"fallback={sum(used_fallback_flags)}/110 -> {out_jsonl_path}",
        flush=True,
    )
    return meta_row


def _vllm_eval_session_worker(
    model_dir: str,
    domain_schemas_path_str: str,
    split_specs: list[dict[str, Any]],
    template_rep_spec: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run one or more split evaluations (+ optional 11x10 diagnostic) in a single vLLM session."""
    domain_schemas = json.loads(Path(domain_schemas_path_str).read_text(encoding="utf-8"))
    engine = _V3BatchInferenceEngine(model_dir, max_model_len=VLLM_MAX_MODEL_LEN)
    results: dict[str, Any] = {"backend": engine.backend}
    try:
        for spec in split_specs:
            prefix = str(spec["split_prefix"])
            res = _eval_split_on_engine(
                engine=engine,
                split_file_str=str(spec["split_file_str"]),
                domain_schemas=domain_schemas,
                out_dir_str=str(spec["out_dir_str"]),
                split_prefix=prefix,
                include_one_retry=bool(spec.get("include_one_retry", True)),
                include_teacher_forced_step2=bool(spec.get("include_teacher_forced_step2", True)),
                save_verified_candidates_jsonl=spec.get("save_verified_candidates_jsonl"),
            )
            z_e2e = res["zero_retry"]["headline"]["endToEndVerifiedRate"]
            o_e2e = (
                res["one_retry"]["headline"]["endToEndVerifiedRate"]
                if res.get("one_retry")
                else None
            )
            tf_e2e = (
                res["teacher_forced_step2"]["headline"]["endToEndVerifiedRate"]
                if res.get("teacher_forced_step2")
                else None
            )
            print(
                f"[Eval:{prefix}] {res['elapsed_sec']}s | "
                f"0r={100.0 * z_e2e:.2f}% | "
                f"1r={100.0 * o_e2e:.2f}% | "
                f"TF={f'{100.0 * tf_e2e:.2f}%' if tf_e2e is not None else 'N/A'}",
                flush=True,
            )
            results[prefix] = res

        if template_rep_spec is not None:
            cases = json.loads(Path(template_rep_spec["cases_path_str"]).read_text(encoding="utf-8"))
            results["template_rep_11x10"] = _run_template_rep_11x10_on_engine(
                engine=engine,
                cases=cases,
                domain_schemas=domain_schemas,
                out_jsonl_path=Path(template_rep_spec["out_jsonl_str"]),
                champion_label=str(template_rep_spec["champion_label"]),
                adapter_sha256=str(template_rep_spec["adapter_sha256"]),
                schemas_sha256=str(template_rep_spec["schemas_sha256"]),
            )
        return results
    finally:
        engine.close()


def _save_portable_adapter(
    peft_model: Any,
    tokenizer: Any,
    out_dir: Path,
    meta: dict[str, Any],
) -> dict[str, Any]:
    """Save portable PEFT adapter (`base_model_name_or_path="Qwen/Qwen3.5-9B"`) and verify tensors."""
    import torch
    from safetensors.torch import load_file as safetensors_load_file

    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    peft_model.save_pretrained(str(out_dir))
    tokenizer.save_pretrained(str(out_dir))

    # Patch adapter_config.json so it is 100% portable (never stores Modal snapshot path)
    cfg_path = out_dir / "adapter_config.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    cfg["base_model_name_or_path"] = BASE_MODEL_ID
    cfg_path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")

    weights_path = out_dir / "adapter_model.safetensors"
    if not weights_path.is_file():
        raise RuntimeError(f"Expected saved safetensors at {weights_path}")

    tensors = safetensors_load_file(str(weights_path), device="cpu")
    visual_keys = [k for k in tensors if "visual" in k]
    bad_numeric_keys = [
        k for k, t in tensors.items() if torch.isnan(t).any().item() or torch.isinf(t).any().item()
    ]
    if visual_keys:
        raise AssertionError(f"Saved adapter leaked {len(visual_keys)} visual keys!")
    if bad_numeric_keys:
        raise AssertionError(f"Saved adapter has NaN/Inf in {len(bad_numeric_keys)} tensors!")

    adapter_sha = _sha256_file(weights_path)
    full_meta = {
        **meta,
        "base_model_name_or_path": BASE_MODEL_ID,
        "adapter_sha256": adapter_sha,
        "adapter_bytes": weights_path.stat().st_size,
        "num_tensors": len(tensors),
        "visual_keys_count": 0,
        "nan_or_inf_tensors": 0,
        "saved_at_utc": _utc_now(),
    }
    _write_json(out_dir / "checkpoint_meta.json", full_meta)
    del tensors
    return full_meta


# ---------------------------------------------------------------------------
# Modal App & Two Separate GPU Functions (Training vs vLLM Evaluation)
# ---------------------------------------------------------------------------
if _MODAL_AVAILABLE:
    app = modal.App(APP_NAME, image=qwen35_image)

    @app.function(
        gpu="H100",
        cpu=4,
        memory=32768,
        volumes={VOLUME_MOUNT: vol},
        timeout=14400,  # 4h hard safety margin (resume 267->533 takes ~1.92h at ~$4.35/hr)
    )
    def run_v3_training(
        resume_from_ckpt: str | None = None,
        target_end_step: int | None = None,
    ) -> str:
        """Train (or cleanly resume) v3 CEFR Qwen/Qwen3.5-9B bf16 LoRA with exact token-level val NLL."""
        os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
        import huggingface_hub
        import torch
        import torch.nn.functional as F
        from peft import LoraConfig, PeftModel, get_peft_model
        from torch.utils.checkpoint import checkpoint as grad_ckpt
        from transformers import AutoModelForImageTextToText, AutoTokenizer

        t0 = time.time()
        vol.reload()

        is_resume = bool(resume_from_ckpt)
        data_dir = Path(V3_DATA_REMOTE_DIR)
        run_dir = Path(V3_RUN_REMOTE_DIR)
        ckpt_root = run_dir / "checkpoints"
        run_dir.mkdir(parents=True, exist_ok=True)
        ckpt_root.mkdir(parents=True, exist_ok=True)
        os.makedirs(HF_CACHE_DIR, exist_ok=True)

        train_path = data_dir / "train.jsonl"
        val_path = data_dir / "val.jsonl"
        test_path = data_dir / "test.jsonl"
        schemas_path = data_dir / "domain-tool-schemas.json"
        manifest_path = data_dir / "frozen-eval-manifest.json"
        for req in [train_path, val_path, test_path, schemas_path, manifest_path]:
            if not req.exists():
                raise FileNotFoundError(f"Missing uploaded v3 dataset file: {req}")

        # 1. Strict zero-contamination & frozen-manifest audit (test_path discarded immediately!)
        leakage_audit = verify_zero_contamination_and_manifest(
            train_path=train_path,
            val_path=val_path,
            test_path=test_path,
            manifest_path=manifest_path,
        )
        print(
            f"[Train] Zero-contamination verified: {leakage_audit['counts']} "
            f"(mode={'resume:' + str(resume_from_ckpt) if is_resume else 'fresh'})",
            flush=True,
        )

        gpu_info = {
            "name": torch.cuda.get_device_name(0),
            "vram_gb": round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 2),
        }
        status_path = run_dir / "LIVE_STATUS.json"
        metrics_jsonl_path = run_dir / "train_val_metrics.jsonl"
        metrics_json_path = run_dir / "train_metrics.json"

        prior_elapsed_sec = 0.0
        train_history: list[dict[str, Any]] = []
        val_history: list[dict[str, Any]] = []
        checkpoints_saved: dict[str, dict[str, Any]] = {}
        best_val_loss = float("inf")
        best_val_record: dict[str, Any] | None = None
        resume_ckpt_meta: dict[str, Any] | None = None

        if is_resume:
            resume_ckpt_dir = ckpt_root / str(resume_from_ckpt)
            if not (resume_ckpt_dir / "adapter_model.safetensors").is_file():
                raise FileNotFoundError(f"Missing resume checkpoint adapter: {resume_ckpt_dir}")
            if not metrics_jsonl_path.is_file() or not metrics_json_path.is_file():
                raise FileNotFoundError(
                    f"Cannot resume without existing {metrics_jsonl_path} and {metrics_json_path}"
                )
            resume_ckpt_meta = json.loads(
                (resume_ckpt_dir / "checkpoint_meta.json").read_text(encoding="utf-8")
            )
            actual_resume_sha = _sha256_file(resume_ckpt_dir / "adapter_model.safetensors")
            if actual_resume_sha != resume_ckpt_meta.get("adapter_sha256"):
                raise AssertionError(
                    f"Resume checkpoint SHA mismatch! disk={actual_resume_sha} "
                    f"vs meta={resume_ckpt_meta.get('adapter_sha256')}"
                )
            prior_metrics = json.loads(metrics_json_path.read_text(encoding="utf-8"))
            prior_elapsed_sec = float(prior_metrics.get("elapsed_sec", 0.0))
            train_history = list(prior_metrics.get("train_history", []))
            val_history = list(prior_metrics.get("val_history", []))
            checkpoints_saved = dict(prior_metrics.get("checkpoints", {}))
            best_val_record = prior_metrics.get("best_val_nll")
            if best_val_record is not None:
                best_val_loss = float(best_val_record["val_loss"])
            else:
                nonzero_vals = [v for v in val_history if int(v.get("step", 0)) > 0]
                if nonzero_vals:
                    best_val_record = min(nonzero_vals, key=lambda v: float(v["val_loss"]))
                    best_val_loss = float(best_val_record["val_loss"])

            prior_lines = _read_jsonl(metrics_jsonl_path)
            if not prior_lines or int(prior_lines[-1].get("step", -1)) != int(resume_ckpt_meta["step"]):
                raise AssertionError(
                    f"Prior train_val_metrics.jsonl last step ({prior_lines[-1].get('step') if prior_lines else None}) "
                    f"!= resume checkpoint step ({resume_ckpt_meta['step']})"
                )
            print(
                f"[Train:Resume] Restored {len(prior_lines)} prior log events (last step={resume_ckpt_meta['step']}, "
                f"prior_elapsed={prior_elapsed_sec:.1f}s, best_val_loss={best_val_loss:.6f} @ step="
                f"{best_val_record['step'] if best_val_record else None})",
                flush=True,
            )

        def _commit_status(stage: str, extra: dict[str, Any] | None = None) -> None:
            resume_elapsed = round(time.time() - t0, 1)
            payload = {
                "stage": stage,
                "updated_at_utc": _utc_now(),
                "elapsed_sec": round(prior_elapsed_sec + resume_elapsed, 1),
                **({"resume_elapsed_sec": resume_elapsed} if is_resume else {}),
                "gpu": gpu_info,
                **(extra or {}),
            }
            _write_json(status_path, payload)
            vol.commit()

        _commit_status(
            "resume_initializing" if is_resume else "train_downloading_base_model",
            {"leakage_audit": leakage_audit},
        )

        # 2. Resolve Qwen/Qwen3.5-9B snapshot on persistent Modal Volume (cache-first)
        dl_t0 = time.time()
        try:
            base_model_dir = huggingface_hub.snapshot_download(
                repo_id=BASE_MODEL_ID,
                cache_dir=f"{HF_CACHE_DIR}/hub",
                local_files_only=True,
            )
        except Exception:
            base_model_dir = huggingface_hub.snapshot_download(
                repo_id=BASE_MODEL_ID,
                cache_dir=f"{HF_CACHE_DIR}/hub",
            )
            vol.commit()
        dl_sec = round(time.time() - dl_t0, 2)
        print(f"[Train] Base model resolved at {base_model_dir} ({dl_sec}s)", flush=True)

        # 3. Bind fla Triton chunk_gated_delta_rule directly (~2x H100 step speed, exact)
        fla_bound = False
        try:
            import transformers.models.qwen3_5.modeling_qwen3_5 as _q35_mod
            from fla.ops.gated_delta_rule import chunk_gated_delta_rule as _fla_chunk_gdr

            _orig_gdr = _q35_mod.torch_chunk_gated_delta_rule

            def _fast_gdr(
                query: Any,
                key: Any,
                value: Any,
                g: Any,
                beta: Any,
                chunk_size: int = 64,
                initial_state: Any = None,
                output_final_state: bool = False,
                use_qk_l2norm_in_kernel: bool = False,
                **kwargs: Any,
            ) -> Any:
                if not query.is_cuda:
                    return _orig_gdr(
                        query,
                        key,
                        value,
                        g=g,
                        beta=beta,
                        chunk_size=chunk_size,
                        initial_state=initial_state,
                        output_final_state=output_final_state,
                        use_qk_l2norm_in_kernel=use_qk_l2norm_in_kernel,
                        **kwargs,
                    )
                return _fla_chunk_gdr(
                    query.contiguous(),
                    key.contiguous(),
                    value.contiguous(),
                    g=g.contiguous(),
                    beta=beta.contiguous(),
                    initial_state=initial_state,
                    output_final_state=output_final_state,
                    use_qk_l2norm_in_kernel=use_qk_l2norm_in_kernel,
                    cu_seqlens=kwargs.get("cu_seqlens", None),
                )

            _q35_mod.torch_chunk_gated_delta_rule = _fast_gdr
            if hasattr(_q35_mod, "chunk_gated_delta_rule"):
                _q35_mod.chunk_gated_delta_rule = _fast_gdr
            fla_bound = True
            print("[Train] Bound fla Triton chunk_gated_delta_rule kernel.", flush=True)
        except Exception as exc:
            print(f"[Train] fla direct binding skipped ({exc!r})", flush=True)

        # 4. Tokenize train.jsonl (8,531) and locked val.jsonl (645) with exact assistant-only labels
        random.seed(TRAIN_SEED)
        torch.manual_seed(TRAIN_SEED)
        torch.cuda.manual_seed_all(TRAIN_SEED)

        domain_schemas = json.loads(schemas_path.read_text(encoding="utf-8"))
        tokenizer = AutoTokenizer.from_pretrained(base_model_dir, trust_remote_code=False)
        pad_id = (
            int(tokenizer.pad_token_id)
            if tokenizer.pad_token_id is not None
            else int(tokenizer.eos_token_id)
        )

        tok_t0 = time.time()
        train_rows = _read_jsonl(train_path)
        val_rows = _read_jsonl(val_path)
        tokenized_train, train_tok_stats = tokenize_5turn_assistant_only_batch(
            tokenizer, train_rows, domain_schemas, max_seq_len=MAX_SEQ_LEN
        )
        tokenized_val, val_tok_stats = tokenize_5turn_assistant_only_batch(
            tokenizer, val_rows, domain_schemas, max_seq_len=MAX_SEQ_LEN
        )
        tok_sec = round(time.time() - tok_t0, 2)
        print(
            f"[Train] Tokenized in {tok_sec}s | train={train_tok_stats} | val={val_tok_stats}",
            flush=True,
        )
        if train_tok_stats["tokenized_count"] != len(train_rows):
            raise AssertionError(f"Unexpected train tokenization drop: {train_tok_stats}")
        if val_tok_stats["tokenized_count"] != len(val_rows):
            raise AssertionError(f"Unexpected val tokenization drop: {val_tok_stats}")
        if train_tok_stats["truncated_count"] != 0 or val_tok_stats["truncated_count"] != 0:
            raise AssertionError(
                f"Unexpected truncation at MAX_SEQ_LEN={MAX_SEQ_LEN}: "
                f"train={train_tok_stats['truncated_count']}, val={val_tok_stats['truncated_count']}"
            )

        # Pre-partition & length-sort val batches by format (MCQ vs Structured) for exact, fast val NLL
        val_mcq_items = [x for x in tokenized_val if x["format"] == "mcq"]
        val_struct_items = [x for x in tokenized_val if x["format"] == "structured"]
        if len(val_mcq_items) + len(val_struct_items) != len(tokenized_val):
            other_fmts = {x["format"] for x in tokenized_val} - {"mcq", "structured"}
            raise AssertionError(f"Unexpected val formats: {other_fmts}")
        val_mcq_batches = pack_sorted_microbatches(
            val_mcq_items, max_tokens=VAL_MAX_BATCH_TOKENS, max_batch_size=VAL_MAX_BATCH_SIZE
        )
        val_struct_batches = pack_sorted_microbatches(
            val_struct_items, max_tokens=VAL_MAX_BATCH_TOKENS, max_batch_size=VAL_MAX_BATCH_SIZE
        )

        # Build exact exposure schedule (fresh 1.5ep OR exact unseen Epoch-1 remainder resume)
        schedule = build_1p5_epoch_schedule(
            tokenized_train, seed=TRAIN_SEED, effective_batch_size=EFFECTIVE_BATCH_SIZE
        )
        step_0p5: int = schedule["step_0p5_ep"]
        step_1p0: int = schedule["step_1p0_ep"]
        step_1p5: int = schedule["step_1p5_ep"]
        warmup_steps: int = schedule["warmup_steps"]
        resume_plan: dict[str, Any] | None = None

        if is_resume:
            assert resume_ckpt_meta is not None
            resume_from_step = int(resume_ckpt_meta["step"])
            eff_end_step = int(target_end_step or step_1p0)
            resume_plan = build_resume_epoch1_schedule(
                n_train=len(tokenized_train),
                seed=TRAIN_SEED,
                resume_from_step=resume_from_step,
                target_end_step=eff_end_step,
                effective_batch_size=EFFECTIVE_BATCH_SIZE,
                orig_total_steps=int(schedule["total_opt_steps"]),
                orig_warmup_steps=warmup_steps,
            )
            step_slices: list[tuple[int, list[int]]] = resume_plan["step_slices"]
            total_opt_steps = eff_end_step
            val_eval_steps_set = set(resume_plan["val_eval_steps"])
            examples_seen = int(resume_ckpt_meta["examples_seen"])
            if examples_seen != resume_plan["seen_before_resume"]:
                raise AssertionError(
                    f"examples_seen mismatch: ckpt={examples_seen} vs schedule={resume_plan['seen_before_resume']}"
                )
            print(
                f"[Train:Resume] Resuming from {resume_from_ckpt} (step={resume_from_step}, seen={examples_seen}) "
                f"-> step={eff_end_step} (+{resume_plan['remaining_unseen_traces']} unseen Ep1 traces = "
                f"{resume_plan['total_epoch1_union']}/{len(tokenized_train)}, disjoint=True), "
                f"LR={resume_plan['start_lr']:.6f}->{resume_plan['end_lr']:.6f}, val_evals={sorted(val_eval_steps_set)}",
                flush=True,
            )
        else:
            exposure_indices: list[int] = schedule["exposure_indices"]
            total_opt_steps = int(target_end_step or schedule["total_opt_steps"])
            step_slices = [
                (
                    opt_idx + 1,
                    exposure_indices[
                        opt_idx * EFFECTIVE_BATCH_SIZE : (opt_idx + 1) * EFFECTIVE_BATCH_SIZE
                    ],
                )
                for opt_idx in range(total_opt_steps)
            ]
            val_eval_steps_set = set(schedule["val_eval_steps"])
            examples_seen = 0
            print(
                f"[Train] Schedule: N={schedule['n_train']}, exposures={schedule['total_exposures']} "
                f"({schedule['effective_epochs']:.4f} ep), steps={total_opt_steps}, warmup={warmup_steps}, "
                f"ckpts=({step_0p5}, {step_1p0}, {step_1p5}), val_evals={len(val_eval_steps_set)}",
                flush=True,
            )

        # 5. Load Qwen/Qwen3.5-9B bf16 + freeze vision tower + attach or resume LoRA r=32, alpha=64, dropout=0.10
        model = AutoModelForImageTextToText.from_pretrained(
            base_model_dir,
            dtype=torch.bfloat16,
            device_map="cuda:0",
            attn_implementation="sdpa",
        )
        if hasattr(model, "model") and hasattr(model.model, "visual"):
            model.model.visual.requires_grad_(False)
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()

        if is_resume:
            peft_model = PeftModel.from_pretrained(
                model,
                str(ckpt_root / str(resume_from_ckpt)),
                is_trainable=True,
            )
            print(f"[Train:Resume] Loaded trainable LoRA adapter from {ckpt_root / str(resume_from_ckpt)}", flush=True)
        else:
            lora_cfg = LoraConfig(
                r=LORA_R,
                lora_alpha=LORA_ALPHA,
                lora_dropout=LORA_DROPOUT,
                bias="none",
                target_modules=LORA_TARGET_MODULES,
                exclude_modules=LORA_EXCLUDE_MODULES,
                task_type="CAUSAL_LM",
            )
            peft_model = get_peft_model(model, lora_cfg)

        trainable_params = 0
        total_params = 0
        visual_trainable = 0
        for name, p in peft_model.named_parameters():
            total_params += p.numel()
            if "visual" in name and p.requires_grad:
                p.requires_grad_(False)
            if p.requires_grad:
                trainable_params += p.numel()
                if "visual" in name:
                    visual_trainable += p.numel()
        if visual_trainable != 0:
            raise AssertionError(f"Vision tower leaked {visual_trainable} trainable parameters!")
        print(
            f"[Train] LoRA ready: trainable={trainable_params:,} / {total_params:,} "
            f"({100.0 * trainable_params / total_params:.4f}%), visual_trainable=0",
            flush=True,
        )

        core_vlm = peft_model.get_base_model()
        lm_head = core_vlm.get_output_embeddings()

        def _chunk_ce_sum(c_hidden: torch.Tensor, c_targets: torch.Tensor) -> torch.Tensor:
            return F.cross_entropy(lm_head(c_hidden).float(), c_targets, reduction="sum")

        def _sparse_assistant_nll_sum(
            in_ids: torch.Tensor,
            amask: torch.Tensor,
            lbls: torch.Tensor,
            use_grad_ckpt: bool,
        ) -> tuple[torch.Tensor, int]:
            """Exact assistant-only sparse `lm_head` cross-entropy sum (identical for train & val)."""
            backbone_out = core_vlm.model(
                input_ids=in_ids,
                attention_mask=amask,
                use_cache=False,
            )
            hidden = (
                backbone_out.last_hidden_state
                if hasattr(backbone_out, "last_hidden_state")
                else backbone_out[0]
            )
            shift_h = hidden[:, :-1, :]
            shift_y = lbls[:, 1:]
            valid_mask = shift_y != -100
            act_h = shift_h[valid_mask]
            act_y = shift_y[valid_mask]
            total_act = int(act_y.numel())
            if total_act == 0:
                return hidden.sum() * 0.0, 0
            chunk_sums: list[torch.Tensor] = []
            for c_idx in range(0, total_act, 512):
                sub_h = act_h[c_idx : c_idx + 512]
                sub_y = act_y[c_idx : c_idx + 512]
                if use_grad_ckpt:
                    chunk_sums.append(grad_ckpt(_chunk_ce_sum, sub_h, sub_y, use_reentrant=False))
                else:
                    chunk_sums.append(_chunk_ce_sum(sub_h, sub_y))
            return torch.stack(chunk_sums).sum(), total_act

        def _collate_batch(
            batch_items: list[dict[str, Any]],
        ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
            max_len = max(x["seq_len"] for x in batch_items)
            bsz = len(batch_items)
            in_ids = torch.full((bsz, max_len), pad_id, dtype=torch.long, device="cuda:0")
            lbls = torch.full((bsz, max_len), -100, dtype=torch.long, device="cuda:0")
            amask = torch.zeros((bsz, max_len), dtype=torch.long, device="cuda:0")
            for r_i, item in enumerate(batch_items):
                L = item["seq_len"]
                in_ids[r_i, :L] = torch.tensor(item["input_ids"], dtype=torch.long, device="cuda:0")
                lbls[r_i, :L] = torch.tensor(item["labels"], dtype=torch.long, device="cuda:0")
                amask[r_i, :L] = 1
            return in_ids, amask, lbls

        # 6. Step-0 mathematical equivalence check (eval mode, no_grad)
        peft_model.eval()
        with torch.no_grad():
            sample0 = tokenized_train[0]["input_ids"][:64]
            t_in = torch.tensor([sample0], dtype=torch.long, device="cuda:0")
            t_am = torch.ones_like(t_in)
            t_lb = torch.full_like(t_in, -100)
            t_lb[:, -16:] = t_in[:, -16:]
            ref_loss = float(
                peft_model(input_ids=t_in, attention_mask=t_am, labels=t_lb, use_cache=False)
                .loss.detach()
                .cpu()
                .item()
            )
            sp_sum, sp_cnt = _sparse_assistant_nll_sum(t_in, t_am, t_lb, use_grad_ckpt=False)
            sp_loss = float((sp_sum / float(sp_cnt)).detach().cpu().item())
            equiv_diff = abs(ref_loss - sp_loss)
            print(
                f"[Train] Sparse lm_head equivalence verified: "
                f"full={ref_loss:.6f}, sparse={sp_loss:.6f}, diff={equiv_diff:.6f}",
                flush=True,
            )
            if equiv_diff > 1e-2:
                raise AssertionError(
                    f"Sparse lm_head loss diverged from ForCausalLMLoss: {ref_loss} vs {sp_loss}"
                )

        def _evaluate_val_nll(step_num: int, examples_seen: int) -> dict[str, Any]:
            """Compute exact token-level val NLL across all 645 locked val traces (MCQ + Structured)."""
            vt0 = time.time()
            peft_model.eval()
            try:
                mcq_nll = 0.0
                mcq_toks = 0
                struct_nll = 0.0
                struct_toks = 0
                with torch.no_grad():
                    for mb in val_mcq_batches:
                        in_ids, amask, lbls = _collate_batch(mb)
                        nll_sum, tok_cnt = _sparse_assistant_nll_sum(
                            in_ids, amask, lbls, use_grad_ckpt=False
                        )
                        mcq_nll += float(nll_sum.detach().cpu().item())
                        mcq_toks += tok_cnt
                    for mb in val_struct_batches:
                        in_ids, amask, lbls = _collate_batch(mb)
                        nll_sum, tok_cnt = _sparse_assistant_nll_sum(
                            in_ids, amask, lbls, use_grad_ckpt=False
                        )
                        struct_nll += float(nll_sum.detach().cpu().item())
                        struct_toks += tok_cnt

                tot_nll = mcq_nll + struct_nll
                tot_toks = mcq_toks + struct_toks
                val_loss = tot_nll / max(1, tot_toks)
                val_loss_mcq = mcq_nll / max(1, mcq_toks)
                val_loss_struct = struct_nll / max(1, struct_toks)
                rec = {
                    "event": "val_eval",
                    "step": step_num,
                    "total_steps": total_opt_steps,
                    "epoch": round(examples_seen / float(schedule["n_train"]), 5),
                    "examples_seen": examples_seen,
                    "val_loss": round(val_loss, 6),
                    "val_ppl": round(math.exp(min(20.0, val_loss)), 4),
                    "val_loss_mcq": round(val_loss_mcq, 6),
                    "val_ppl_mcq": round(math.exp(min(20.0, val_loss_mcq)), 4),
                    "val_loss_structured": round(val_loss_struct, 6),
                    "val_ppl_structured": round(math.exp(min(20.0, val_loss_struct)), 4),
                    "val_n_total": len(tokenized_val),
                    "val_n_mcq": len(val_mcq_items),
                    "val_n_structured": len(val_struct_items),
                    "val_tokens_total": tot_toks,
                    "val_tokens_mcq": mcq_toks,
                    "val_tokens_structured": struct_toks,
                    "val_eval_sec": round(time.time() - vt0, 2),
                    "elapsed_sec": round(prior_elapsed_sec + (time.time() - t0), 1),
                    **({"resume_elapsed_sec": round(time.time() - t0, 1)} if is_resume else {}),
                    "timestamp_utc": _utc_now(),
                }
                print(
                    f"[Val@step={step_num:3d} ep={rec['epoch']:.4f}] "
                    f"val_loss={rec['val_loss']:.5f} (ppl={rec['val_ppl']:.3f}) | "
                    f"mcq={rec['val_loss_mcq']:.5f} | struct={rec['val_loss_structured']:.5f} | "
                    f"{rec['val_eval_sec']}s",
                    flush=True,
                )
                return rec
            finally:
                peft_model.train()

        if not is_resume and metrics_jsonl_path.exists():
            metrics_jsonl_path.unlink()

        def _persist_metrics_snapshot(status_label: str) -> None:
            resume_elapsed = round(time.time() - t0, 2)
            summary_payload = {
                "schema_version": "sixthphysics-qwen35-v3-train-metrics/1.0.0",
                "status": status_label,
                "updated_at_utc": _utc_now(),
                "elapsed_sec": round(prior_elapsed_sec + resume_elapsed, 2),
                **({"resume_elapsed_sec": resume_elapsed} if is_resume else {}),
                "base_model_id": BASE_MODEL_ID,
                "gpu": gpu_info,
                "fla_triton_bound": fla_bound,
                "sparse_lm_head_equiv_diff": round(equiv_diff, 6),
                "leakage_audit": leakage_audit,
                "tokenization_stats": {"train": train_tok_stats, "val": val_tok_stats},
                "hyperparameters": {
                    "num_epochs": round(total_opt_steps / float(step_1p0), 4) if is_resume else NUM_EPOCHS,
                    "effective_batch_size": EFFECTIVE_BATCH_SIZE,
                    "train_max_micro_tokens": TRAIN_MAX_MICRO_TOKENS,
                    "train_max_micro_batch": TRAIN_MAX_MICRO_BATCH,
                    "max_seq_len": MAX_SEQ_LEN,
                    "lora_r": LORA_R,
                    "lora_alpha": LORA_ALPHA,
                    "lora_dropout": LORA_DROPOUT,
                    "lora_target_modules": LORA_TARGET_MODULES,
                    "lora_exclude_modules": LORA_EXCLUDE_MODULES,
                    "peak_lr": PEAK_LR,
                    "min_lr": MIN_LR,
                    "warmup_fraction": WARMUP_FRACTION,
                    "warmup_steps": warmup_steps,
                    "weight_decay": WEIGHT_DECAY,
                    "adam_betas": list(ADAM_BETAS),
                    "grad_clip": GRAD_CLIP,
                    "enable_thinking": False,
                    "seed": TRAIN_SEED,
                },
                "schedule_summary": {
                    k: v for k, v in schedule.items() if k != "exposure_indices"
                },
                **(
                    {
                        "resume_summary": {
                            "resumed_from_checkpoint": str(resume_from_ckpt),
                            "resumed_from_adapter_sha256": resume_ckpt_meta["adapter_sha256"],
                            "prior_elapsed_sec": prior_elapsed_sec,
                            **{k: v for k, v in resume_plan.items() if k != "step_slices"},
                        }
                    }
                    if is_resume and resume_plan is not None and resume_ckpt_meta is not None
                    else {}
                ),
                "model_params": {
                    "trainable_params": trainable_params,
                    "total_params": total_params,
                    "trainable_pct": round(100.0 * trainable_params / total_params, 4),
                    "trainable_visual_params": visual_trainable,
                },
                "best_val_nll": best_val_record,
                "checkpoints": checkpoints_saved,
                "train_history": train_history,
                "val_history": val_history,
            }
            _write_json(metrics_json_path, summary_payload)
            _commit_status(
                status_label,
                {
                    "steps_completed": train_history[-1]["step"] if train_history else 0,
                    "total_opt_steps": total_opt_steps,
                    "latest_train": train_history[-1] if train_history else None,
                    "latest_val": val_history[-1] if val_history else None,
                    "best_val_nll": best_val_record,
                    "checkpoints_saved": sorted(checkpoints_saved.keys()),
                },
            )

        # 7. Step-0 pre-training baseline val NLL (only on fresh runs; preserved on resume!)
        if not is_resume:
            val0 = _evaluate_val_nll(step_num=0, examples_seen=0)
            val_history.append(val0)
            _append_jsonl(metrics_jsonl_path, val0)
            _persist_metrics_snapshot("step_0_baseline_val_logged")

        # 8. Main training loop (fresh OR resumed steps)
        init_opt_lr = float(resume_plan["start_lr"]) if (is_resume and resume_plan) else PEAK_LR
        optimizer = torch.optim.AdamW(
            [p for p in peft_model.parameters() if p.requires_grad],
            lr=init_opt_lr,
            betas=ADAM_BETAS,
            weight_decay=WEIGHT_DECAY,
            fused=True,
        )
        peft_model.train()
        optimizer.zero_grad(set_to_none=True)

        window_nll_sum = 0.0
        window_asst_tokens = 0
        window_steps = 0
        first_loop_step = step_slices[0][0]
        trainable_param_list = [p for p in peft_model.parameters() if p.requires_grad]

        for opt_step, step_idxs in step_slices:
            step_items = [tokenized_train[i] for i in step_idxs]
            step_total_asst_tokens = sum(x["asst_tokens"] for x in step_items)

            # Exact length-sorted dynamic microbatching within the step:
            # normalizing every microbatch by `step_total_asst_tokens` yields the bit-for-bit
            # exact gradient of full-batch token-level cross-entropy over the full step batch.
            microbatches = pack_sorted_microbatches(
                step_items,
                max_tokens=TRAIN_MAX_MICRO_TOKENS,
                max_batch_size=TRAIN_MAX_MICRO_BATCH,
            )

            step_nll_sum = 0.0
            step_tok_check = 0
            for mb in microbatches:
                in_ids, amask, lbls = _collate_batch(mb)
                nll_sum, tok_cnt = _sparse_assistant_nll_sum(
                    in_ids, amask, lbls, use_grad_ckpt=True
                )
                (nll_sum / float(step_total_asst_tokens)).backward()
                step_nll_sum += float(nll_sum.detach().cpu().item())
                step_tok_check += tok_cnt

            if step_tok_check != step_total_asst_tokens:
                raise AssertionError(
                    f"Supervised token mismatch at step {opt_step}: "
                    f"observed={step_tok_check} vs expected={step_total_asst_tokens}"
                )

            if is_resume and resume_plan is not None:
                cur_lr = lr_at_resume_step(
                    opt_step=opt_step,
                    resume_from_step=int(resume_plan["resume_from_step"]),
                    target_end_step=int(resume_plan["target_end_step"]),
                    start_lr=float(resume_plan["start_lr"]),
                    min_lr=MIN_LR,
                )
            else:
                cur_lr = lr_at_optimizer_step(opt_step - 1, total_opt_steps, warmup_steps)
            for pg in optimizer.param_groups:
                pg["lr"] = cur_lr

            grad_norm = float(
                torch.nn.utils.clip_grad_norm_(trainable_param_list, GRAD_CLIP)
                .detach()
                .cpu()
                .item()
            )
            optimizer.step()
            optimizer.zero_grad(set_to_none=True)

            examples_seen += len(step_items)
            window_nll_sum += step_nll_sum
            window_asst_tokens += step_total_asst_tokens
            window_steps += 1

            is_ckpt_boundary = opt_step in {step_0p5, step_1p0, step_1p5, total_opt_steps}
            if opt_step == first_loop_step or opt_step % TRAIN_LOG_EVERY == 0 or is_ckpt_boundary:
                avg_train_loss = window_nll_sum / max(1, window_asst_tokens)
                peak_vram_gb = round(torch.cuda.max_memory_allocated(0) / (1024**3), 2)
                train_rec = {
                    "event": "train_step",
                    "step": opt_step,
                    "total_steps": total_opt_steps,
                    "epoch": round(examples_seen / float(schedule["n_train"]), 5),
                    "examples_seen": examples_seen,
                    "window_steps": window_steps,
                    "loss": round(avg_train_loss, 6),
                    "step_loss": round(step_nll_sum / max(1, step_total_asst_tokens), 6),
                    "grad_norm": round(grad_norm, 4),
                    "lr": round(cur_lr, 8),
                    "peak_vram_gb": peak_vram_gb,
                    "elapsed_sec": round(prior_elapsed_sec + (time.time() - t0), 1),
                    **({"resume_elapsed_sec": round(time.time() - t0, 1)} if is_resume else {}),
                    "timestamp_utc": _utc_now(),
                }
                train_history.append(train_rec)
                _append_jsonl(metrics_jsonl_path, train_rec)
                print(
                    f"[Train@step={opt_step:3d}/{total_opt_steps} ep={train_rec['epoch']:.4f}] "
                    f"loss={train_rec['loss']:.5f} | gn={train_rec['grad_norm']:.4f} | "
                    f"lr={train_rec['lr']:.2e} | vram={peak_vram_gb:.2f}GB | {train_rec['elapsed_sec']}s",
                    flush=True,
                )
                window_nll_sum = 0.0
                window_asst_tokens = 0
                window_steps = 0

            # Validation NLL evaluation + best-val-nll checkpointing
            latest_val_for_step: dict[str, Any] | None = None
            if opt_step in val_eval_steps_set:
                val_rec = _evaluate_val_nll(step_num=opt_step, examples_seen=examples_seen)
                latest_val_for_step = val_rec
                val_history.append(val_rec)
                _append_jsonl(metrics_jsonl_path, val_rec)

                if val_rec["val_loss"] < best_val_loss:
                    best_val_loss = val_rec["val_loss"]
                    best_val_record = dict(val_rec)
                    best_meta = _save_portable_adapter(
                        peft_model=peft_model,
                        tokenizer=tokenizer,
                        out_dir=ckpt_root / "ckpt-best-val-nll",
                        meta={
                            "checkpoint_name": "ckpt-best-val-nll",
                            "step": opt_step,
                            "epoch": val_rec["epoch"],
                            "examples_seen": examples_seen,
                            "val_loss": val_rec["val_loss"],
                            "val_ppl": val_rec["val_ppl"],
                            "val_loss_mcq": val_rec["val_loss_mcq"],
                            "val_loss_structured": val_rec["val_loss_structured"],
                        },
                    )
                    checkpoints_saved["ckpt-best-val-nll"] = best_meta
                    print(
                        f"[Ckpt] New strict best val_loss={best_val_loss:.5f} at step={opt_step} "
                        f"-> saved ckpt-best-val-nll (sha={best_meta['adapter_sha256'][:12]}...)",
                        flush=True,
                    )

            # Half-epoch boundary checkpoints: 0.5ep, 1.0ep, 1.5ep
            ckpt_name_for_step = {
                step_0p5: "ckpt-0.5ep",
                step_1p0: "ckpt-1.0ep",
                step_1p5: "ckpt-1.5ep",
            }.get(opt_step)
            if ckpt_name_for_step is not None:
                v_info = latest_val_for_step or {}
                c_meta = _save_portable_adapter(
                    peft_model=peft_model,
                    tokenizer=tokenizer,
                    out_dir=ckpt_root / ckpt_name_for_step,
                    meta={
                        "checkpoint_name": ckpt_name_for_step,
                        "step": opt_step,
                        "epoch": round(examples_seen / float(schedule["n_train"]), 5),
                        "examples_seen": examples_seen,
                        "val_loss": v_info.get("val_loss"),
                        "val_ppl": v_info.get("val_ppl"),
                        "val_loss_mcq": v_info.get("val_loss_mcq"),
                        "val_loss_structured": v_info.get("val_loss_structured"),
                    },
                )
                checkpoints_saved[ckpt_name_for_step] = c_meta
                print(
                    f"[Ckpt] Saved {ckpt_name_for_step} at step={opt_step} "
                    f"(val_loss={v_info.get('val_loss')}, sha={c_meta['adapter_sha256'][:12]}...)",
                    flush=True,
                )

            if opt_step in val_eval_steps_set or ckpt_name_for_step is not None:
                _persist_metrics_snapshot(f"training_step_{opt_step}")

        # Final cleanup and durable commit
        _persist_metrics_snapshot("training_completed")
        del optimizer
        del peft_model
        del model
        gc.collect()
        torch.cuda.empty_cache()

        print(
            f"[Train] COMPLETE in {round(time.time() - t0, 1)}s | "
            f"best_val_loss={best_val_loss:.5f} @ step={best_val_record['step'] if best_val_record else None}",
            flush=True,
        )
        return metrics_json_path.read_text(encoding="utf-8")

    @app.function(
        gpu="H100",
        cpu=8,
        memory=49152,
        volumes={VOLUME_MOUNT: vol},
        timeout=7200,  # 2h safety margin (~$4.65/hr; estimated ~25-35 min)
    )
    def run_v3_checkpoint_evals() -> str:
        """Evaluate every distinct saved checkpoint on locked val.jsonl, select champion strictly on val,
        then evaluate ONLY the selected champion on locked test.jsonl, Novel-1500, and 11x10 diagnostic.
        """
        import huggingface_hub
        import torch

        t0 = time.time()
        vol.reload()

        data_dir = Path(V3_DATA_REMOTE_DIR)
        run_dir = Path(V3_RUN_REMOTE_DIR)
        ckpt_root = run_dir / "checkpoints"
        evals_root = run_dir / "evals"
        evals_root.mkdir(parents=True, exist_ok=True)

        train_metrics_path = run_dir / "train_metrics.json"
        if not train_metrics_path.exists():
            raise FileNotFoundError(
                f"Missing {train_metrics_path}; run training stage before checkpoint evaluation."
            )
        train_metrics = json.loads(train_metrics_path.read_text(encoding="utf-8"))

        val_path = data_dir / "val.jsonl"
        test_path = data_dir / "test.jsonl"
        novel_path = data_dir / "novel-1500-prompts.jsonl"
        schemas_path = data_dir / "domain-tool-schemas.json"
        manifest_path = data_dir / "frozen-eval-manifest.json"
        cases_11_path = data_dir / "template_rep_11_cases.json"
        for req in [val_path, test_path, novel_path, schemas_path, manifest_path, cases_11_path]:
            if not req.exists():
                raise FileNotFoundError(f"Missing required eval data file: {req}")

        # Re-verify frozen manifest SHA-256
        manifest_sha = _sha256_file(manifest_path)
        if manifest_sha != EXPECTED_MANIFEST_SHA256:
            raise AssertionError(f"frozen-eval-manifest.json SHA-256 mismatch: {manifest_sha}")
        schemas_sha = _sha256_file(schemas_path)

        gpu_info = {
            "name": torch.cuda.get_device_name(0),
            "vram_gb": round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 2),
        }

        base_model_dir = huggingface_hub.snapshot_download(
            repo_id=BASE_MODEL_ID,
            cache_dir=f"{HF_CACHE_DIR}/hub",
            local_files_only=True,
        )
        print(f"[EvalPipeline] Loaded cached base model {base_model_dir} on {gpu_info}", flush=True)

        # 1. Discover all saved distinct checkpoints to evaluate on locked val.jsonl (N=645)
        primary_names = ["ckpt-0.5ep", "ckpt-1.0ep", "ckpt-1.5ep"]
        eval_candidates: list[str] = []
        step_to_primary: dict[int, str] = {}
        for cname in primary_names:
            cdir = ckpt_root / cname
            if (cdir / "adapter_model.safetensors").is_file():
                meta = json.loads((cdir / "checkpoint_meta.json").read_text(encoding="utf-8"))
                eval_candidates.append(cname)
                step_to_primary[int(meta["step"])] = cname
        for req_ckpt in ("ckpt-0.5ep", "ckpt-1.0ep"):
            if req_ckpt not in eval_candidates:
                raise FileNotFoundError(
                    f"Missing required checkpoint adapter for evaluation: {ckpt_root / req_ckpt}"
                )

        best_val_alias_of: str | None = None
        best_dir = ckpt_root / "ckpt-best-val-nll"
        if (best_dir / "adapter_model.safetensors").is_file():
            best_meta = json.loads((best_dir / "checkpoint_meta.json").read_text(encoding="utf-8"))
            best_step = int(best_meta["step"])
            if best_step in step_to_primary:
                best_val_alias_of = step_to_primary[best_step]
                print(
                    f"[EvalPipeline] ckpt-best-val-nll (step={best_step}) matches "
                    f"{best_val_alias_of}; skipping duplicate val rollout eval.",
                    flush=True,
                )
            else:
                eval_candidates.append("ckpt-best-val-nll")

        # 2. Evaluate EVERY distinct checkpoint on locked val.jsonl ONLY (0-retry, 1-retry, TF Step 2)
        val_leaderboard: list[dict[str, Any]] = []
        val_results_by_ckpt: dict[str, dict[str, Any]] = {}

        for cname in eval_candidates:
            cdir = ckpt_root / cname
            cmeta = json.loads((cdir / "checkpoint_meta.json").read_text(encoding="utf-8"))
            ckpt_eval_dir = evals_root / cname
            ckpt_eval_dir.mkdir(parents=True, exist_ok=True)
            summary_marker = ckpt_eval_dir / "val_eval_summary.json"

            cached_eval_valid = False
            if (
                summary_marker.exists()
                and (ckpt_eval_dir / "val_zero_retry.json").exists()
                and (ckpt_eval_dir / "val_one_retry.json").exists()
                and (ckpt_eval_dir / "val_teacher_forced_step2.json").exists()
                and (ckpt_eval_dir / "rollouts" / "val_zero_retry.jsonl").exists()
                and (ckpt_eval_dir / "rollouts" / "val_one_retry.jsonl").exists()
                and (ckpt_eval_dir / "rollouts" / "val_teacher_forced_step2.jsonl").exists()
            ):
                try:
                    cached_summary = json.loads(summary_marker.read_text(encoding="utf-8"))
                    cached_sha = cached_summary.get("checkpoint_meta", {}).get("adapter_sha256")
                    cached_eval_valid = bool(cached_sha and cached_sha == cmeta["adapter_sha256"])
                except Exception:
                    cached_eval_valid = False

            if cached_eval_valid:
                print(
                    f"[EvalPipeline] Reusing SHA-verified cached val eval for {cname} "
                    f"(sha={cmeta['adapter_sha256'][:12]}...)",
                    flush=True,
                )
                val_res = {
                    "zero_retry": json.loads(
                        (ckpt_eval_dir / "val_zero_retry.json").read_text(encoding="utf-8")
                    ),
                    "one_retry": json.loads(
                        (ckpt_eval_dir / "val_one_retry.json").read_text(encoding="utf-8")
                    ),
                    "teacher_forced_step2": json.loads(
                        (ckpt_eval_dir / "val_teacher_forced_step2.json").read_text(
                            encoding="utf-8"
                        )
                    ),
                }
            else:
                merged_tmp = f"/tmp/merged_{cname.replace('.', '_')}"
                try:
                    _spawn_gpu_worker(
                        _merge_adapter_worker,
                        {
                            "base_model_dir": base_model_dir,
                            "adapter_dir_str": str(cdir),
                            "merged_out_dir_str": merged_tmp,
                        },
                    )
                    sess_res = _spawn_gpu_worker(
                        _vllm_eval_session_worker,
                        {
                            "model_dir": merged_tmp,
                            "domain_schemas_path_str": str(schemas_path),
                            "split_specs": [
                                {
                                    "split_prefix": "val",
                                    "split_file_str": str(val_path),
                                    "out_dir_str": str(ckpt_eval_dir),
                                    "include_one_retry": True,
                                    "include_teacher_forced_step2": True,
                                }
                            ],
                        },
                    )
                    val_res = sess_res["val"]
                finally:
                    shutil.rmtree(merged_tmp, ignore_errors=True)

                _write_json(
                    summary_marker,
                    {
                        "checkpoint": cname,
                        "checkpoint_meta": cmeta,
                        "evaluated_at_utc": _utc_now(),
                        "val_zero_retry_headline": val_res["zero_retry"]["headline"],
                        "val_one_retry_headline": val_res["one_retry"]["headline"],
                        "val_teacher_forced_step2_headline": val_res["teacher_forced_step2"][
                            "headline"
                        ],
                    },
                )
                vol.commit()

            val_results_by_ckpt[cname] = val_res
            z_hl = val_res["zero_retry"]["headline"]
            o_hl = val_res["one_retry"]["headline"]
            tf_hl = val_res["teacher_forced_step2"]["headline"]
            v_loss = float(cmeta["val_loss"])
            val_leaderboard.append(
                {
                    "checkpoint": cname,
                    "step": int(cmeta["step"]),
                    "epoch": float(cmeta["epoch"]),
                    "val_loss": v_loss,
                    "val_ppl": float(cmeta["val_ppl"]),
                    "val_loss_mcq": float(cmeta["val_loss_mcq"]),
                    "val_loss_structured": float(cmeta["val_loss_structured"]),
                    "val_one_retry_e2e": float(o_hl["endToEndVerifiedRate"]),
                    "val_zero_retry_e2e": float(z_hl["endToEndVerifiedRate"]),
                    "val_tf_step2_e2e": float(tf_hl["endToEndVerifiedRate"]),
                    "val_zero_retry_step1_solver": float(z_hl["step1SolverPassRate"]),
                    "val_one_retry_step1_solver": float(o_hl["step1SolverPassRate"]),
                    "val_zero_retry_syllabus": float(z_hl["syllabusAlignmentRate"]),
                    "val_one_retry_syllabus": float(o_hl["syllabusAlignmentRate"]),
                    "adapter_sha256": cmeta["adapter_sha256"],
                }
            )

        # 3. Pre-registered strict val-only champion selection (ZERO test.jsonl peeking!)
        val_leaderboard.sort(
            key=lambda row: (
                row["val_one_retry_e2e"],
                row["val_zero_retry_e2e"],
                -row["val_loss"],
            ),
            reverse=True,
        )
        winner = val_leaderboard[0]
        champ_name = str(winner["checkpoint"])
        champ_src_dir = ckpt_root / champ_name
        champ_adapter_dst = run_dir / "champion-adapter"
        if champ_adapter_dst.exists():
            shutil.rmtree(champ_adapter_dst)
        shutil.copytree(champ_src_dir, champ_adapter_dst)

        champion_selection = {
            "selected_checkpoint": champ_name,
            "selection_rule": "strict_val_only_lexicographic(val_one_retry_e2e, val_zero_retry_e2e, -val_loss)",
            "test_split_untouched_during_selection": True,
            "best_val_nll_alias_of": best_val_alias_of,
            "selected_at_utc": _utc_now(),
            "winner": winner,
            "val_leaderboard": val_leaderboard,
        }
        _write_json(run_dir / "champion_selection.json", champion_selection)
        vol.commit()
        print(
            f"[ChampionSelected] {champ_name} (step={winner['step']}, ep={winner['epoch']:.4f}) | "
            f"val 1-retry={100.0 * winner['val_one_retry_e2e']:.2f}% | "
            f"val 0-retry={100.0 * winner['val_zero_retry_e2e']:.2f}% | "
            f"val_loss={winner['val_loss']:.5f}",
            flush=True,
        )

        # 4. Selected Champion ONLY: locked test.jsonl (586) + Novel-1500 (1,500) + 11x10 Diagnostic
        champ_eval_dir = evals_root / "champion"
        champ_eval_dir.mkdir(parents=True, exist_ok=True)
        merged_champ_tmp = "/tmp/merged_v3_champion"
        try:
            _spawn_gpu_worker(
                _merge_adapter_worker,
                {
                    "base_model_dir": base_model_dir,
                    "adapter_dir_str": str(champ_adapter_dst),
                    "merged_out_dir_str": merged_champ_tmp,
                },
            )
            champ_sess = _spawn_gpu_worker(
                _vllm_eval_session_worker,
                {
                    "model_dir": merged_champ_tmp,
                    "domain_schemas_path_str": str(schemas_path),
                    "split_specs": [
                        {
                            "split_prefix": "test",
                            "split_file_str": str(test_path),
                            "out_dir_str": str(champ_eval_dir),
                            "include_one_retry": True,
                            "include_teacher_forced_step2": True,
                        },
                        {
                            "split_prefix": "novel_1500",
                            "split_file_str": str(novel_path),
                            "out_dir_str": str(champ_eval_dir),
                            "include_one_retry": True,
                            "include_teacher_forced_step2": False,
                            "save_verified_candidates_jsonl": str(
                                champ_eval_dir / "novel_1500_verified_bank_candidates.jsonl"
                            ),
                        },
                    ],
                    "template_rep_spec": {
                        "cases_path_str": str(cases_11_path),
                        "out_jsonl_str": str(champ_eval_dir / "champion_template_rep_11x10.jsonl"),
                        "champion_label": champ_name,
                        "adapter_sha256": winner["adapter_sha256"],
                        "schemas_sha256": schemas_sha,
                    },
                },
            )
        finally:
            shutil.rmtree(merged_champ_tmp, ignore_errors=True)

        # 5. Write FINAL_SUMMARY.json and commit durably
        final_summary = {
            "schema_version": "sixthphysics-qwen35-v3-final-summary/1.0.0",
            "completed_at_utc": _utc_now(),
            "eval_pipeline_elapsed_sec": round(time.time() - t0, 2),
            "train_elapsed_sec": train_metrics.get("elapsed_sec"),
            "base_model_id": BASE_MODEL_ID,
            "gpu": gpu_info,
            "frozen_eval_manifest_sha256": manifest_sha,
            "schemas_sha256": schemas_sha,
            "zero_contamination_verified": True,
            "champion_selection": champion_selection,
            "checkpoint_val_headlines": {
                cname: {
                    "zero_retry": val_results_by_ckpt[cname]["zero_retry"]["headline"],
                    "one_retry": val_results_by_ckpt[cname]["one_retry"]["headline"],
                    "teacher_forced_step2": val_results_by_ckpt[cname]["teacher_forced_step2"][
                        "headline"
                    ],
                }
                for cname in eval_candidates
            },
            "champion_benchmarks": {
                "champion_checkpoint": champ_name,
                "test_zero_retry_headline": champ_sess["test"]["zero_retry"]["headline"],
                "test_one_retry_headline": champ_sess["test"]["one_retry"]["headline"],
                "test_teacher_forced_step2_headline": champ_sess["test"]["teacher_forced_step2"][
                    "headline"
                ],
                "novel_1500_zero_retry_headline": champ_sess["novel_1500"]["zero_retry"][
                    "headline"
                ],
                "novel_1500_one_retry_headline": champ_sess["novel_1500"]["one_retry"]["headline"],
                "template_rep_11x10_metadata": champ_sess["template_rep_11x10"],
            },
        }
        _write_json(run_dir / "FINAL_SUMMARY.json", final_summary)
        _write_json(
            run_dir / "LIVE_STATUS.json",
            {
                "stage": "all_completed",
                "updated_at_utc": _utc_now(),
                "champion_checkpoint": champ_name,
                "champion_benchmarks": final_summary["champion_benchmarks"],
            },
        )
        vol.commit()
        print(
            f"[EvalPipeline] ALL COMPLETE in {round(time.time() - t0, 1)}s | "
            f"Champion={champ_name} | "
            f"test 0r={100.0 * champ_sess['test']['zero_retry']['headline']['endToEndVerifiedRate']:.2f}% | "
            f"test 1r={100.0 * champ_sess['test']['one_retry']['headline']['endToEndVerifiedRate']:.2f}% | "
            f"novel 1r={100.0 * champ_sess['novel_1500']['one_retry']['headline']['endToEndVerifiedRate']:.2f}%",
            flush=True,
        )
        return json.dumps(final_summary, indent=2)

    @app.function(
        image=qwen35_image,
        cpu=1,
        memory=1024,
        volumes={VOLUME_MOUNT: vol},
        timeout=900,
    )
    def stream_v3_run_files(rel_paths: list[str], chunk_bytes: int = 1024 * 1024) -> Any:
        """Lightweight 1-CPU (0-GPU) gRPC fallback streamer when `clobber.modal-storage.com` is blocked."""
        vol.reload()
        run_root = Path(V3_RUN_REMOTE_DIR).resolve()
        for rel in rel_paths:
            clean_rel = rel.lstrip("/")
            if clean_rel.startswith(V3_RUN_SUBDIR + "/"):
                clean_rel = clean_rel[len(V3_RUN_SUBDIR) + 1 :]
            target = (run_root / clean_rel).resolve()
            if not str(target).startswith(str(run_root) + os.sep) or not target.is_file():
                continue
            with target.open("rb") as f:
                first = True
                while True:
                    buf = f.read(chunk_bytes)
                    if not buf:
                        if first:
                            yield (clean_rel, True, b"")
                        break
                    yield (clean_rel, first, buf)
                    first = False


# ---------------------------------------------------------------------------
# Local CPU Upload, Sync & Pre-Flight Dry-Run Functions
# ---------------------------------------------------------------------------
def upload_v3_dataset_to_volume() -> dict[str, Any]:
    """Upload v3 CEFR dataset files + 11x10 cases manifest to `/vol/data/v3_cefr/` (0% local GPU)."""
    os.environ["CUDA_VISIBLE_DEVICES"] = ""
    if not _MODAL_AVAILABLE:
        raise RuntimeError("Modal SDK not available in this Python environment.")

    train_path = LOCAL_DISTILL_DIR / "train.jsonl"
    val_path = LOCAL_DISTILL_DIR / "val.jsonl"
    test_path = LOCAL_DISTILL_DIR / "test.jsonl"
    schemas_path = LOCAL_BANK_DIR / "domain-tool-schemas.json"
    manifest_path = LOCAL_BANK_DIR / "frozen-eval-manifest.json"
    novel_path = LOCAL_BENCH_DIR / "novel-1500-prompts.jsonl"

    audit = verify_zero_contamination_and_manifest(
        train_path=train_path,
        val_path=val_path,
        test_path=test_path,
        manifest_path=manifest_path,
    )
    cases_11 = build_phase12_template_rep_cases(novel_path, LOCAL_R1_NOVEL_ROLLOUTS)

    with tempfile.TemporaryDirectory() as tmpdir:
        cases_tmp = Path(tmpdir) / "template_rep_11_cases.json"
        _write_json(cases_tmp, cases_11)

        upload_pairs = [
            (train_path, f"/{V3_DATA_SUBDIR}/train.jsonl"),
            (val_path, f"/{V3_DATA_SUBDIR}/val.jsonl"),
            (test_path, f"/{V3_DATA_SUBDIR}/test.jsonl"),
            (schemas_path, f"/{V3_DATA_SUBDIR}/domain-tool-schemas.json"),
            (manifest_path, f"/{V3_DATA_SUBDIR}/frozen-eval-manifest.json"),
            (novel_path, f"/{V3_DATA_SUBDIR}/novel-1500-prompts.jsonl"),
            (cases_tmp, f"/{V3_DATA_SUBDIR}/template_rep_11_cases.json"),
        ]

        volume = modal.Volume.from_name(VOLUME_NAME, create_if_missing=True)
        print(f"[Upload] Uploading {len(upload_pairs)} v3 dataset files to {VOLUME_NAME}/{V3_DATA_SUBDIR}/...", flush=True)
        with volume.batch_upload(force=True) as batch:
            for local_p, remote_p in upload_pairs:
                sz_mb = local_p.stat().st_size / (1024 * 1024)
                print(f"  + {local_p.name:30s} ({sz_mb:6.2f} MiB) -> {remote_p}", flush=True)
                batch.put_file(str(local_p), remote_p)

    print("[Upload] Upload complete and committed.", flush=True)
    return audit


def sync_v3_results() -> dict[str, Any]:
    """Download all v3 artifacts, metrics, checkpoint adapters, and rollout JSONLs to `dataset/qwen35-9b-v3-runs/`."""
    os.environ["CUDA_VISIBLE_DEVICES"] = ""
    if not _MODAL_AVAILABLE:
        raise RuntimeError("Modal SDK not available in this Python environment.")

    volume = modal.Volume.from_name(VOLUME_NAME, create_if_missing=False)
    LOCAL_V3_OUT_DIR.mkdir(parents=True, exist_ok=True)

    entries = list(volume.listdir(V3_RUN_SUBDIR, recursive=True))
    file_entries = [e for e in entries if e.type == FileEntryType.FILE]
    print(
        f"[Sync] Found {len(file_entries)} file(s) in '{VOLUME_NAME}/{V3_RUN_SUBDIR}' -> {LOCAL_V3_OUT_DIR}",
        flush=True,
    )

    # Download metadata/JSON/JSONL files FIRST so sibling `checkpoint_meta.json` SHA-256 values
    # are always fresh before checking whether local `.safetensors`/`.bin` weight files match.
    ordered_entries = sorted(
        file_entries,
        key=lambda e: (1 if Path(e.path).suffix in {".safetensors", ".bin"} else 0, e.path),
    )

    files_synced = 0
    files_skipped = 0
    bytes_synced = 0
    pending_grpc_rels: list[str] = []
    direct_storage_blocked = False

    # Pass 1: metadata / JSON / JSONL / non-weight files first so `checkpoint_meta.json` SHAs are fresh
    non_weight_entries = [e for e in ordered_entries if Path(e.path).suffix not in {".safetensors", ".bin"}]
    weight_entries = [e for e in ordered_entries if Path(e.path).suffix in {".safetensors", ".bin"}]

    def _rel_sub(entry_path: str) -> tuple[str, str]:
        rel_from_vol = entry_path.lstrip("/")
        if rel_from_vol.startswith(V3_RUN_SUBDIR + "/"):
            return rel_from_vol, rel_from_vol[len(V3_RUN_SUBDIR) + 1 :]
        return rel_from_vol, Path(rel_from_vol).name

    for entry in non_weight_entries:
        rel_from_vol, rel_sub = _rel_sub(entry.path)
        local_target = LOCAL_V3_OUT_DIR / rel_sub
        if direct_storage_blocked:
            pending_grpc_rels.append(rel_sub)
            continue
        try:
            chunks = [chunk for chunk in volume.read_file(rel_from_vol)]
            data = b"".join(chunks)
            local_target.parent.mkdir(parents=True, exist_ok=True)
            local_target.write_bytes(data)
            files_synced += 1
            bytes_synced += len(data)
            print(f"  <- {rel_sub} ({len(data) / (1024 * 1024):.2f} MiB)", flush=True)
        except Exception as exc:
            print(
                f"[Sync] Direct volume download unavailable ({exc}); switching to 1-CPU Modal gRPC stream.",
                flush=True,
            )
            direct_storage_blocked = True
            pending_grpc_rels.append(rel_sub)

    if pending_grpc_rels:
        stream_fn = modal.Function.from_name(APP_NAME, "stream_v3_run_files")
        cur_file: Any = None
        cur_rel: str | None = None
        cur_bytes = 0
        try:
            for rel_sub, is_first, buf in stream_fn.remote_gen(pending_grpc_rels):
                if is_first:
                    if cur_file is not None:
                        cur_file.close()
                        files_synced += 1
                        bytes_synced += cur_bytes
                        print(f"  <- [gRPC] {cur_rel} ({cur_bytes / (1024 * 1024):.2f} MiB)", flush=True)
                    local_target = LOCAL_V3_OUT_DIR / rel_sub
                    local_target.parent.mkdir(parents=True, exist_ok=True)
                    cur_file = local_target.open("wb")
                    cur_rel = rel_sub
                    cur_bytes = 0
                cur_file.write(buf)
                cur_bytes += len(buf)
            if cur_file is not None:
                cur_file.close()
                files_synced += 1
                bytes_synced += cur_bytes
                print(f"  <- [gRPC] {cur_rel} ({cur_bytes / (1024 * 1024):.2f} MiB)", flush=True)
        finally:
            if cur_file is not None and not cur_file.closed:
                cur_file.close()

    # Pass 2: `.safetensors` / `.bin` weight files — skip ONLY on exact `checkpoint_meta.json` SHA-256 match
    # (and deduplicate identical `champion-adapter` copy locally by exact SHA-256!)
    sha_to_local_weight: dict[str, Path] = {}
    pending_weight_rels: list[str] = []

    for entry in weight_entries:
        rel_from_vol, rel_sub = _rel_sub(entry.path)
        local_target = LOCAL_V3_OUT_DIR / rel_sub
        expected_sha: str | None = None
        sibling_meta = local_target.parent / "checkpoint_meta.json"
        if sibling_meta.is_file():
            try:
                expected_sha = json.loads(sibling_meta.read_text(encoding="utf-8")).get(
                    "adapter_sha256"
                )
            except Exception:
                expected_sha = None

        if local_target.exists() and expected_sha and _sha256_file(local_target) == expected_sha:
            sha_to_local_weight[expected_sha] = local_target
            files_skipped += 1
            continue

        if expected_sha and expected_sha in sha_to_local_weight:
            local_target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(sha_to_local_weight[expected_sha], local_target)
            files_synced += 1
            sz = local_target.stat().st_size
            bytes_synced += sz
            print(
                f"  <- [local-sha-copy] {rel_sub} ({sz / (1024 * 1024):.2f} MiB, sha={expected_sha[:12]}...)",
                flush=True,
            )
            continue

        if direct_storage_blocked:
            pending_weight_rels.append(rel_sub)
            continue

        try:
            chunks = [chunk for chunk in volume.read_file(rel_from_vol)]
            data = b"".join(chunks)
            local_target.parent.mkdir(parents=True, exist_ok=True)
            local_target.write_bytes(data)
            files_synced += 1
            bytes_synced += len(data)
            if expected_sha:
                sha_to_local_weight[expected_sha] = local_target
            print(f"  <- {rel_sub} ({len(data) / (1024 * 1024):.2f} MiB)", flush=True)
        except Exception as exc:
            print(
                f"[Sync] Direct volume download unavailable ({exc}); switching weights to 1-CPU Modal gRPC stream.",
                flush=True,
            )
            direct_storage_blocked = True
            pending_weight_rels.append(rel_sub)

    if pending_weight_rels:
        # Filter out duplicate weight SHAs (e.g. champion-adapter == ckpt-1.0ep) before streaming
        unique_stream_rels: list[str] = []
        dup_copy_targets: list[tuple[str, str]] = []
        seen_shas: dict[str, str] = {}
        for rel_sub in pending_weight_rels:
            sib = (LOCAL_V3_OUT_DIR / rel_sub).parent / "checkpoint_meta.json"
            exp_sha = None
            if sib.is_file():
                try:
                    exp_sha = json.loads(sib.read_text(encoding="utf-8")).get("adapter_sha256")
                except Exception:
                    exp_sha = None
            if exp_sha and exp_sha in seen_shas:
                dup_copy_targets.append((seen_shas[exp_sha], rel_sub))
            else:
                if exp_sha:
                    seen_shas[exp_sha] = rel_sub
                unique_stream_rels.append(rel_sub)

        stream_fn = modal.Function.from_name(APP_NAME, "stream_v3_run_files")
        for weight_rel in unique_stream_rels:
            local_target = LOCAL_V3_OUT_DIR / weight_rel
            local_target.parent.mkdir(parents=True, exist_ok=True)
            tmp_target = local_target.with_suffix(local_target.suffix + ".part")
            cur_bytes = 0
            with tmp_target.open("wb") as cur_file:
                for _rel_sub, _is_first, buf in stream_fn.remote_gen([weight_rel]):
                    cur_file.write(buf)
                    cur_bytes += len(buf)
            os.replace(tmp_target, local_target)
            files_synced += 1
            bytes_synced += cur_bytes
            print(f"  <- [gRPC] {weight_rel} ({cur_bytes / (1024 * 1024):.2f} MiB)", flush=True)

        for src_rel, dst_rel in dup_copy_targets:
            src_p = LOCAL_V3_OUT_DIR / src_rel
            dst_p = LOCAL_V3_OUT_DIR / dst_rel
            dst_p.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_p, dst_p)
            sz = dst_p.stat().st_size
            files_synced += 1
            bytes_synced += sz
            print(f"  <- [local-sha-copy] {dst_rel} ({sz / (1024 * 1024):.2f} MiB)", flush=True)

    receipt = {
        "remote_files_total": len(file_entries),
        "files_synced": files_synced,
        "files_skipped_unchanged": files_skipped,
        "bytes_synced": bytes_synced,
        "local_out_dir": str(LOCAL_V3_OUT_DIR),
    }
    print(
        f"[Sync] Complete: synced={files_synced}, skipped={files_skipped}, "
        f"downloaded={bytes_synced / (1024 * 1024):.2f} MiB",
        flush=True,
    )
    return receipt


def run_local_dry_run(full_tok_check: bool = False) -> None:
    """Pure local CPU pre-flight check (0 GPU, 0 Modal jobs)."""
    os.environ["CUDA_VISIBLE_DEVICES"] = ""
    print("=== V3 CEFR PRE-FLIGHT DRY-RUN (LOCAL CPU ONLY) ===")
    train_path = LOCAL_DISTILL_DIR / "train.jsonl"
    val_path = LOCAL_DISTILL_DIR / "val.jsonl"
    test_path = LOCAL_DISTILL_DIR / "test.jsonl"
    schemas_path = LOCAL_BANK_DIR / "domain-tool-schemas.json"
    manifest_path = LOCAL_BANK_DIR / "frozen-eval-manifest.json"
    novel_path = LOCAL_BENCH_DIR / "novel-1500-prompts.jsonl"

    audit = verify_zero_contamination_and_manifest(
        train_path=train_path,
        val_path=val_path,
        test_path=test_path,
        manifest_path=manifest_path,
    )
    print(f"Leakage & manifest audit: PASS ({json.dumps(audit['counts'])}, families={audit['families']})")

    schemas = json.loads(schemas_path.read_text(encoding="utf-8"))
    print(
        f"Domain schemas: version={schemas.get('schemaVersion')}, "
        f"domains={schemas.get('totalDomains')}, totalScenarioKinds={schemas.get('totalScenarioKinds')}"
    )

    cases_11 = build_phase12_template_rep_cases(novel_path, LOCAL_R1_NOVEL_ROLLOUTS)
    print(f"Phase 1.2 11x10 cases built: {len(cases_11)}/11 domains verified.")

    # Verify deterministic 1.5-epoch schedule & LR curve
    train_rows = _read_jsonl(train_path)
    stub_train = [
        {"domain": _extract_domain(r), "format": _extract_format(r), "seq_len": 5600, "asst_tokens": 688}
        for r in train_rows
    ]
    sched = build_1p5_epoch_schedule(stub_train)
    lr_s0 = lr_at_optimizer_step(0, sched["total_opt_steps"], sched["warmup_steps"])
    lr_w = lr_at_optimizer_step(sched["warmup_steps"] - 1, sched["total_opt_steps"], sched["warmup_steps"])
    lr_end = lr_at_optimizer_step(sched["total_opt_steps"] - 1, sched["total_opt_steps"], sched["warmup_steps"])
    print(
        f"Schedule: exposures={sched['total_exposures']} ({sched['effective_epochs']:.4f} ep), "
        f"steps={sched['total_opt_steps']}, warmup={sched['warmup_steps']}, "
        f"ckpts=({sched['step_0p5_ep']}, {sched['step_1p0_ep']}, {sched['step_1p5_ep']}), "
        f"val_eval_points={len(sched['val_eval_steps'])}"
    )
    print(f"LR schedule check: step1={lr_s0:.2e}, warmup_peak={lr_w:.2e}, final={lr_end:.2e}")

    # Verify exact Option A resume schedule (step 267 -> 533 = exact 1.00000 epoch, 0 duplicates, 0 skipped)
    rplan = build_resume_epoch1_schedule(
        n_train=len(train_rows),
        seed=TRAIN_SEED,
        resume_from_step=sched["step_0p5_ep"],
        target_end_step=sched["step_1p0_ep"],
        effective_batch_size=EFFECTIVE_BATCH_SIZE,
        orig_total_steps=sched["total_opt_steps"],
        orig_warmup_steps=sched["warmup_steps"],
    )
    first_half_idxs = sched["exposure_indices"][: rplan["seen_before_resume"]]
    second_half_idxs = [idx for _, sl in rplan["step_slices"] for idx in sl]
    assert len(first_half_idxs) == 4272 and len(second_half_idxs) == 4259
    assert len(set(first_half_idxs) & set(second_half_idxs)) == 0, "Resume slice overlapped steps 1..267!"
    assert (set(first_half_idxs) | set(second_half_idxs)) == set(range(len(train_rows)))
    assert rplan["step_slices"][0][0] == 268 and rplan["step_slices"][-1][0] == 533
    assert len(rplan["step_slices"]) == 266
    lr_268 = lr_at_resume_step(268, 267, 533, rplan["start_lr"], MIN_LR)
    lr_400 = lr_at_resume_step(400, 267, 533, rplan["start_lr"], MIN_LR)
    lr_533 = lr_at_resume_step(533, 267, 533, rplan["start_lr"], MIN_LR)
    bs_hist = {
        bs: sum(1 for _, sl in rplan["step_slices"] if len(sl) == bs)
        for bs in sorted({len(sl) for _, sl in rplan["step_slices"]})
    }
    print(
        f"Resume 267->533 check: PASS | seen={len(first_half_idxs)} + unseen={len(second_half_idxs)} "
        f"= {len(set(first_half_idxs) | set(second_half_idxs))}/{len(train_rows)} (0 overlap) | "
        f"266 steps {bs_hist} | val_steps={rplan['val_eval_steps']} | "
        f"LR 267={rplan['start_lr']:.2e} -> 268={lr_268:.2e} -> 400={lr_400:.2e} -> 533={lr_533:.2e}"
    )

    # Optional tokenizer & masking check if `transformers` is available in current Python
    tok_dir = REPO_ROOT / "dataset" / "qwen35-9b-runs" / "champion-adapter"
    try:
        from transformers import AutoTokenizer

        tok = AutoTokenizer.from_pretrained(str(tok_dir), trust_remote_code=False)
        sample_tr = train_rows if full_tok_check else train_rows[:64]
        sample_va = _read_jsonl(val_path) if full_tok_check else _read_jsonl(val_path)[:64]
        tr_tok, tr_stats = tokenize_5turn_assistant_only_batch(tok, sample_tr, schemas, MAX_SEQ_LEN)
        va_tok, va_stats = tokenize_5turn_assistant_only_batch(tok, sample_va, schemas, MAX_SEQ_LEN)
        print(f"Tokenizer check (train): {tr_stats}")
        print(f"Tokenizer check (val)  : {va_stats}")
        assert tr_stats["truncated_count"] == 0 and va_stats["truncated_count"] == 0
        assert tr_stats["tokenized_count"] == len(sample_tr)
        assert va_stats["tokenized_count"] == len(sample_va)
        # Verify decoded supervised tokens start with JSON '{' and end with '<|im_end|>'
        ex0 = tr_tok[0]
        asst_ids = [tid for tid, lbl in zip(ex0["input_ids"], ex0["labels"]) if lbl != -100]
        dec = tok.decode(asst_ids, skip_special_tokens=False)
        assert dec.startswith("{") and dec.endswith("<|im_end|>"), f"Bad assistant mask span: {dec[:80]}"
        print("Assistant-only masking span check: PASS (starts with '{', ends with '<|im_end|>')")
    except ImportError:
        print("Note: `transformers` not installed in this Python; run with ML venv for tokenizer check.")

    print("=== DRY-RUN COMPLETE: ALL CHECKS PASSED ===")


if _MODAL_AVAILABLE:

    @app.local_entrypoint()
    def main(stage: str = "all") -> None:
        os.environ["CUDA_VISIBLE_DEVICES"] = ""
        valid_stages = {"all", "upload", "train", "resume-1ep", "eval", "sync"}
        if stage not in valid_stages:
            raise ValueError(f"Unknown --stage '{stage}'. Choose one of {sorted(valid_stages)}")

        if stage in {"all", "upload"}:
            upload_v3_dataset_to_volume()
        if stage in {"all", "train"}:
            print("[Local] Launching Modal H100 v3 1.5-epoch training container...", flush=True)
            run_v3_training.remote()
        if stage == "resume-1ep":
            print("[Local] Resuming Modal H100 v3 training from ckpt-0.5ep (step 267 -> 533)...", flush=True)
            run_v3_training.remote(resume_from_ckpt="ckpt-0.5ep", target_end_step=533)
        if stage in {"all", "eval"}:
            print(
                "[Local] Launching separate Modal H100 vLLM multi-checkpoint & champion eval container...",
                flush=True,
            )
            run_v3_checkpoint_evals.remote()
        if stage in {"all", "sync"}:
            sync_v3_results()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Phase 4A v3 CEFR Qwen3.5-9B local pre-flight dry-run")
    parser.add_argument("--dry-run", action="store_true", help="Run local CPU pre-flight checks only")
    parser.add_argument(
        "--full-tok-check",
        action="store_true",
        help="With --dry-run, tokenize all 8,531 train + 645 val traces",
    )
    cli_args = parser.parse_args()
    if cli_args.dry_run:
        run_local_dry_run(full_tok_check=cli_args.full_tok_check)
    else:
        print(
            "Launch via Modal CLI (only AFTER @audit-lead [approved-launch]):\n"
            "  CUDA_VISIBLE_DEVICES='' /home/d4ydy/.venvs/default/bin/modal run "
            "training/qwen35/modal_v3_cefr_train.py [--stage all|upload|train|eval|sync]\n"
            "Or run local CPU dry-run:\n"
            "  CUDA_VISIBLE_DEVICES='' python3 training/qwen35/modal_v3_cefr_train.py --dry-run"
        )
