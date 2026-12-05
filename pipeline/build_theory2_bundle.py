"""Compile all authored theory2 notes under data/text/theory2/*.json into
data/bundle/theory2.js (file:// and HTTP compatible).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
THEORY2_DIR = BASE_DIR / "data" / "text" / "theory2"
BUNDLE_PATH = BASE_DIR / "data" / "bundle" / "theory2.js"


def main() -> None:
    THEORY2_DIR.mkdir(parents=True, exist_ok=True)
    notes: dict[str, dict] = {}
    for p in sorted(THEORY2_DIR.glob("*.json")):
        obj = json.loads(p.read_text(encoding="utf-8"))
        notes[obj["id"]] = obj

    payload = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(notes),
        "notes": notes,
    }
    BUNDLE_PATH.write_text(
        "window.__KHPT_THEORY2__ = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    print(f"Compiled {len(notes)} theory2 note(s) -> {BUNDLE_PATH} ({BUNDLE_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
