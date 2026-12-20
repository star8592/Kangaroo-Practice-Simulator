#!/usr/bin/env python3
"""Generate fixed, same-voice Keai game prompts from the user's approved Qwen3 B voice."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

os.environ["CUDA_VISIBLE_DEVICES"] = ""
os.environ["OMP_NUM_THREADS"] = "12"
os.environ["MKL_NUM_THREADS"] = "12"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "assets/keai-voice/reference/keeper-design-welcome-zh.ogg"
OUTPUT = ROOT / "public/keai/voice/b-v1"
MODEL_CACHE = Path.home() / ".cache/huggingface/hub/models--Qwen--Qwen3-TTS-12Hz-1.7B-Base/snapshots"
EXPECTED_REFERENCE_SHA = "4b27fcf81bdec8af39163c641a596a3b22e977c59eb79ebd43285188b30b98c8"
REFERENCE_TEXT = "早上好，小邮差。今天的树林很安静，正好适合一封迟来的信。"
MODEL_ID = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"

CLIPS = [
    ("goal-count", "每个苹果，只数一次。"),
    ("goal-collect", "按数量完成小订单。"),
    ("goal-path", "向前走，也向后退。"),
    ("goal-detect", "找出藏起来的数字。"),
    ("goal-frames", "把数量放进格子里。"),
    ("goal-rhythm", "听一听，有几下？"),
    ("goal-daily-count", "每个苹果只数一次，最后说出一共有几个。"),
    ("goal-daily-collect", "听到数量后，拿出一样多的水果。"),
    ("goal-daily-path", "从熟悉的数字开始，向后退一步。"),
    ("found", "找到了，真不错！"),
    ("retry-generic", "没关系，再观察一下。我们慢慢来。"),
    ("retry-collect-fewer", "篮子里好像还少几个，再数一数。"),
    ("retry-collect-more", "篮子里好像多了一些，拿回几个试试。"),
    ("retry-frames-fewer", "还有几个格子需要放积木，再看一看。"),
    ("retry-frames-more", "我们把多出来的积木拿下来吧。"),
    ("apple-question", "苹果都点过啦，一共有几个？"),
    ("listen-carefully", "仔细听一听。"),
    ("beat-question", "有几下鼓声？"),
    ("finish", "今天的探险完成啦！"),
    ("hint-path", "从小兔子站着的数字开始，向后退一格。"),
    ("hint-detect", "从左往右读一遍，想想中间应该接哪个数字。"),
    ("hint-count", "每个苹果只点一次，可以从左边开始慢慢数。"),
    ("hint-collect", "把篮子里的水果排成一排，再一个一个点数。"),
    ("hint-frames", "每个格子放一个积木，填好以后再数一遍。"),
    ("hint-rhythm", "可以再听一次鼓声，不用着急。"),
    ("goal-compare", "看看哪一边更多"),
    ("goal-bonds", "把一个数分成两部分"),
    ("goal-pattern", "发现颜色和形状的重复规律"),
    ("goal-shape", "观察边和角，认识平面图形"),
    ("goal-measure", "用小积木量一量有多长"),
    ("goal-classify", "发现物品的共同属性"),
    ("goal-balance", "找到让两边一样重的数量"),
    ("goal-area", "用整齐的方格认识面积"),
    ("goal-count-generic", "每个物品，只数一次"),
    ("goal-path-forward", "从小兔子站着的数字开始，向前走一格"),
]

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", type=int, default=0, help="zero-based start in the fixed clip list")
    parser.add_argument("--limit", type=int, default=0, help="number of clips to generate; 0 means all remaining")
    args = parser.parse_args()
    selected = CLIPS[args.start:args.start + args.limit] if args.limit else CLIPS[args.start:]
    assert selected, "no clips selected"
    assert REFERENCE.is_file(), f"missing B reference: {REFERENCE}"
    ref_sha = sha256(REFERENCE)
    assert ref_sha == EXPECTED_REFERENCE_SHA, f"B reference SHA mismatch: {ref_sha}"
    snapshots = sorted(p for p in MODEL_CACHE.iterdir() if p.is_dir())
    assert snapshots, f"missing cached Qwen3 Base model: {MODEL_CACHE}"
    model_path = snapshots[-1]
    OUTPUT.mkdir(parents=True, exist_ok=True)

    torch.set_num_threads(12)
    torch.set_num_interop_threads(4)
    assert not torch.cuda.is_available(), "This batch must stay CPU-only and must not preempt GPU work."
    print("VOICE_PROFILE", "Qwen3-TTS 1.7B Base / approved VoiceDesign B / warm mature female keeper", flush=True)
    print("DEVICE", "CPU_ONLY", "THREADS", torch.get_num_threads(), flush=True)
    print("MODEL", model_path, flush=True)
    print("REFERENCE_SHA256", ref_sha, flush=True)

    t0 = time.monotonic()
    model = Qwen3TTSModel.from_pretrained(
        str(model_path),
        device_map="cpu",
        dtype=torch.float32,
        attn_implementation="sdpa",
    )
    print("MODEL_READY_SECONDS", round(time.monotonic() - t0, 2), flush=True)
    ref_audio, ref_sr = sf.read(str(REFERENCE), dtype="float32")
    assert ref_sr == 24000 and ref_audio.ndim == 1
    prompt = model.create_voice_clone_prompt(
        ref_audio=(ref_audio, ref_sr),
        ref_text=REFERENCE_TEXT,
        x_vector_only_mode=False,
    )

    manifest_path = OUTPUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {
        "schema": "keai.qwen3.voice.b.v1",
        "model": MODEL_ID,
        "model_snapshot": model_path.name,
        "device": "cpu",
        "method": "Qwen3-TTS 1.7B Base ICL voice clone",
        "voice_profile": "approved Qwen3 VoiceDesign B; warm, gentle, caring mature female voice",
        "reference": str(REFERENCE.relative_to(ROOT)),
        "reference_text": REFERENCE_TEXT,
        "reference_sha256": ref_sha,
        "sample_rate": 24000,
        "format": "MP3 mono 24 kHz 64 kbps",
        "clips": [],
    }
    assert manifest.get("reference_sha256") == ref_sha, "existing manifest belongs to another B reference"
    existing = {row["key"]: row for row in manifest.get("clips", [])}

    try:
        for index, (key, text) in enumerate(selected, start=args.start + 1):
            existing_file = OUTPUT / f"{key}.mp3"
            if key in existing and existing_file.is_file() and sha256(existing_file) == existing[key]["sha256"]:
                print("REUSED", key, flush=True)
                continue
            started = time.monotonic()
            torch.manual_seed(20261217 + index)
            print("GENERATING", key, text, flush=True)
            with torch.inference_mode():
                waves, sample_rate = model.generate_voice_clone(
                    text=text,
                    language="Chinese",
                    voice_clone_prompt=prompt,
                    non_streaming_mode=True,
                    max_new_tokens=220,
                )
            audio = np.asarray(waves[0], dtype=np.float32).reshape(-1)
            duration = len(audio) / sample_rate
            rms = float(np.sqrt(np.mean(np.square(audio))))
            peak = float(np.max(np.abs(audio)))
            assert sample_rate == 24000
            assert np.isfinite(audio).all()
            assert 0.45 < duration < 18.0, (key, duration)
            assert 0.003 < rms < 0.7 and 0.008 < peak < 1.3, (key, rms, peak)

            target = OUTPUT / f"{key}.mp3"
            with tempfile.NamedTemporaryFile(prefix=f".{key}-", suffix=".wav", dir="/tmp", delete=False) as temp:
                wav_path = Path(temp.name)
            try:
                sf.write(str(wav_path), audio, sample_rate, subtype="PCM_16")
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                        "-i", str(wav_path),
                        "-af", "loudnorm=I=-18:TP=-2:LRA=7",
                        "-ac", "1", "-ar", "24000",
                        "-c:a", "libmp3lame", "-b:a", "64k",
                        str(target),
                    ],
                    check=True,
                )
            finally:
                wav_path.unlink(missing_ok=True)

            probe = subprocess.run(
                [
                    "ffprobe", "-v", "error", "-show_entries",
                    "format=duration,size", "-of", "json", str(target),
                ],
                check=True, capture_output=True, text=True,
            )
            info = json.loads(probe.stdout)["format"]
            row = {
                "key": key,
                "text": text,
                "file": target.name,
                "sha256": sha256(target),
                "duration_seconds": round(float(info["duration"]), 3),
                "bytes": int(info["size"]),
                "sample_rate": sample_rate,
                "rms": round(rms, 5),
                "peak": round(peak, 5),
                "generation_seconds": round(time.monotonic() - started, 2),
            }
            existing[key] = row
            manifest["clips"] = [existing[k] for k in sorted(existing)]
            manifest_path.write_text(
                json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            print("CLIP_OK", key, row["duration_seconds"], "s", row["bytes"], "bytes", flush=True)

        manifest["clips"] = [existing[k] for k in sorted(existing)]
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("ALL_CLIPS_OK", len(manifest["clips"]), "TOTAL_SECONDS",
              round(sum(x["duration_seconds"] for x in manifest["clips"]), 2),
              "WALL_SECONDS", round(time.monotonic() - t0, 1), flush=True)
    finally:
        del model
        print("CPU_TTS_MODEL_RELEASED", flush=True)

if __name__ == "__main__":
    main()
