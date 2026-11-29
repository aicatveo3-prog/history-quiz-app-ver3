"""Build lightweight per-exam JS bundles from data/exams/*.json so the web app works
seamlessly BOTH via direct file:// double-click AND via HTTP/GitHub Pages with lazy loading.
"""
from __future__ import annotations

import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
EXAMS_DIR = DATA_DIR / "exams"
BUNDLE_DIR = DATA_DIR / "bundle"


def build_bundles() -> None:
    BUNDLE_DIR.mkdir(parents=True, exist_ok=True)

    manifest_path = DATA_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    (BUNDLE_DIR / "manifest.js").write_text(
        "window.__KHPT_MANIFEST__ = " + json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    count = 0
    total_bytes = 0
    for meta in manifest["exams"]:
        eid = meta["id"]
        exam = json.loads((DATA_DIR / meta["dataFile"]).read_text(encoding="utf-8"))
        # Strip rawText from lightweight quiz runtime bundle to keep per-exam load tiny (~10-15 KB)
        slim = dict(exam)
        slim["questions"] = [{k: v for k, v in q.items() if k != "rawText"} for q in exam["questions"]]
        slim["sharedPassages"] = [{k: v for k, v in sp.items() if k != "rawText"} for sp in exam.get("sharedPassages", [])]
        js_text = (
            "window.__KHPT_EXAMS__ = window.__KHPT_EXAMS__ || {};\n"
            f"window.__KHPT_EXAMS__[{eid}] = "
            + json.dumps(slim, ensure_ascii=False, separators=(",", ":"))
            + ";\n"
        )
        out_path = BUNDLE_DIR / f"exam-{eid}.js"
        out_path.write_text(js_text, encoding="utf-8")
        count += 1
        total_bytes += out_path.stat().st_size

    print(f"Built web bundles: manifest.js + {count} exam JS files ({total_bytes / 1024:.1f} KB total)")


if __name__ == "__main__":
    build_bundles()
