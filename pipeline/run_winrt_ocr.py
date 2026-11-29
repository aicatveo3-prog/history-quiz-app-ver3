"""Parallel Windows Native Korean OCR (Windows.Media.Ocr) runner for all scan/outline exams.

Converts WebP crops of OCR exams (+ shared passages) into temporary PNGs, fans out across
4 parallel PowerShell WinRT OCR workers, and saves the raw line/word-bbox JSON cache to
data/text/_winrt_ocr_cache.json.
"""
from __future__ import annotations

import json
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
EXAMS_DIR = BASE_DIR / "data" / "exams"
DATA_DIR = BASE_DIR / "data"
TEXT_DIR = DATA_DIR / "text"
PS_SCRIPT = BASE_DIR / "pipeline" / "winrt_ocr_batch.ps1"
CACHE_PATH = TEXT_DIR / "_winrt_ocr_cache.json"


def convert_to_png(args: tuple[str, Path, Path]) -> dict[str, str]:
    key, src, dst = args
    img = Image.open(src).convert("RGB")
    img.save(dst, format="PNG")
    return {"key": key, "path": str(dst)}


def run_ps_chunk(chunk_idx: int, items: list[dict[str, str]], tmp_dir: Path) -> dict:
    list_file = tmp_dir / f"chunk_{chunk_idx}.json"
    out_file = tmp_dir / f"out_{chunk_idx}.json"
    list_file.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
    res = subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(PS_SCRIPT),
            "-ListFile",
            str(list_file),
            "-OutJson",
            str(out_file),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if res.returncode != 0:
        raise RuntimeError(f"Chunk {chunk_idx} failed:\nSTDOUT:{res.stdout}\nSTDERR:{res.stderr}")
    return json.loads(out_file.read_text(encoding="utf-8"))


def main() -> None:
    t0 = time.time()
    TEXT_DIR.mkdir(parents=True, exist_ok=True)

    tasks: list[tuple[str, Path]] = []
    for exam_path in sorted(EXAMS_DIR.glob("exam-*.json")):
        d = json.loads(exam_path.read_text(encoding="utf-8"))
        if d.get("extractionMode") != "ocr":
            continue
        eid = d["id"]
        for sp in d.get("sharedPassages", []):
            tasks.append((f"{eid}_{sp['id']}", DATA_DIR / sp["image"]))
        for q in d["questions"]:
            tasks.append((q["id"], DATA_DIR / q["image"]))

    print(f"Preparing {len(tasks)} OCR images across 12 scan/outline exams...")
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        conv_args = [(k, src, tmp / f"{k}.png") for k, src in tasks]
        with ThreadPoolExecutor(max_workers=8) as ex:
            png_items = list(ex.map(convert_to_png, conv_args))
        print(f"PNG conversion done in {time.time() - t0:.1f}s. Running 4 parallel WinRT Korean OCR workers...")

        n_workers = 4
        chunks = [png_items[i::n_workers] for i in range(n_workers)]
        merged: dict = {}
        with ThreadPoolExecutor(max_workers=n_workers) as ex:
            futs = [ex.submit(run_ps_chunk, idx, ch, tmp) for idx, ch in enumerate(chunks)]
            for f in futs:
                merged.update(f.result())

    CACHE_PATH.write_text(json.dumps(merged, ensure_ascii=False), encoding="utf-8")
    print(f"WinRT OCR complete: {len(merged)} items saved to {CACHE_PATH} in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
