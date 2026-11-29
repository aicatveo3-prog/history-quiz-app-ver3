"""Comprehensive automated audit of extracted exam JSON DB and WebP assets.

Checks:
1. Manifest & all exam JSON files exist, 50 questions (1..50), total points == 100.
2. Every referenced WebP image exists, loads cleanly, and matches recorded width/height.
3. Statistical anomaly detection:
   - Unusually short crops (< 480px tall -> possible clipped question or false heading split)
   - Unusually tall crops (> 1950px tall -> possible merged two questions)
   - Non-white border bleed on top/bottom/left/right edges (possible clipping)
4. Summary of total disk usage, WebP size stats, shared passages, and special rulings.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"


def audit() -> dict[str, Any]:
    manifest_path = DATA_DIR / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Missing manifest: {manifest_path}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    errors: list[str] = []
    warnings: list[dict[str, Any]] = []
    heights: list[int] = []
    file_sizes: list[int] = []
    shared_summary: list[dict[str, Any]] = []
    special_summary: list[dict[str, Any]] = []

    for meta in manifest["exams"]:
        eid = meta["id"]
        exam_path = DATA_DIR / meta["dataFile"]
        if not exam_path.exists():
            errors.append(f"{eid}회: missing {exam_path}")
            continue
        exam = json.loads(exam_path.read_text(encoding="utf-8"))
        qs = exam["questions"]

        if [q["number"] for q in qs] != list(range(1, 51)):
            errors.append(f"{eid}회: question numbering invalid")
        if sum(q["points"] for q in qs) != 100:
            errors.append(f"{eid}회: total points != 100")

        for sp in exam.get("sharedPassages", []):
            sp_img = DATA_DIR / sp["image"]
            if not sp_img.exists():
                errors.append(f"{eid}회: missing shared passage image {sp['image']}")
            else:
                file_sizes.append(sp_img.stat().st_size)
                shared_summary.append(
                    {
                        "examId": eid,
                        "id": sp["id"],
                        "questions": sp["questions"],
                        "width": sp["width"],
                        "height": sp["height"],
                    }
                )

        for q in qs:
            if q.get("specialRuling"):
                special_summary.append(
                    {
                        "id": q["id"],
                        "ruling": q["specialRuling"],
                        "acceptedAnswers": q["acceptedAnswers"],
                        "note": q.get("rulingNote", ""),
                    }
                )

            img_path = DATA_DIR / q["image"]
            if not img_path.exists():
                errors.append(f"{q['id']}: missing image {q['image']}")
                continue

            fsize = img_path.stat().st_size
            file_sizes.append(fsize)

            with Image.open(img_path) as im:
                w, h = im.size
                if (w, h) != (q["width"], q["height"]):
                    errors.append(f"{q['id']}: size mismatch recorded=({q['width']},{q['height']}) actual=({w},{h})")
                heights.append(h)

                arr = np.asarray(im.convert("L"))
                # Check extreme height anomalies
                if h < 480:
                    warnings.append({"id": q["id"], "type": "short_crop", "height": h, "page": q["page"], "col": q["column"]})
                elif h > 1950:
                    warnings.append({"id": q["id"], "type": "tall_crop", "height": h, "page": q["page"], "col": q["column"]})

                # Check edge clipping (dark ink touching very top/bottom 2px)
                if (arr[:2, :] < 180).sum() > 12:
                    warnings.append({"id": q["id"], "type": "top_edge_ink", "height": h, "page": q["page"], "col": q["column"]})
                if (arr[-2:, :] < 180).sum() > 12:
                    warnings.append({"id": q["id"], "type": "bottom_edge_ink", "height": h, "page": q["page"], "col": q["column"]})

                # Check left/right edge ink bleed
                if (arr[:, :2] < 180).sum() > 25:
                    warnings.append({"id": q["id"], "type": "left_edge_ink", "height": h, "page": q["page"], "col": q["column"]})
                if (arr[:, -2:] < 180).sum() > 25:
                    warnings.append({"id": q["id"], "type": "right_edge_ink", "height": h, "page": q["page"], "col": q["column"]})

    report = {
        "totalExams": manifest["totalExams"],
        "totalQuestions": manifest["totalQuestions"],
        "totalImages": len(file_sizes),
        "totalImageSizeMB": round(sum(file_sizes) / (1024 * 1024), 2),
        "avgImageSizeKB": round((sum(file_sizes) / max(1, len(file_sizes))) / 1024, 1),
        "heightStats": {
            "min": min(heights) if heights else 0,
            "p05": int(np.percentile(heights, 5)) if heights else 0,
            "median": int(np.median(heights)) if heights else 0,
            "p95": int(np.percentile(heights, 95)) if heights else 0,
            "max": max(heights) if heights else 0,
        },
        "sharedPassages": shared_summary,
        "specialRulings": special_summary,
        "errorCount": len(errors),
        "errors": errors,
        "warningCount": len(warnings),
        "warnings": warnings,
    }

    (DATA_DIR / "audit_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return report


def main() -> None:
    report = audit()
    print("=== AUDIT REPORT ===")
    print(f"Exams: {report['totalExams']} | Questions: {report['totalQuestions']}")
    print(f"Images: {report['totalImages']} WebP files | Total: {report['totalImageSizeMB']} MB (avg {report['avgImageSizeKB']} KB)")
    print(f"Heights (px): {report['heightStats']}")
    print(f"Shared passages detected ({len(report['sharedPassages'])}):")
    for sp in report["sharedPassages"]:
        print(f"  - {sp['examId']}회 {sp['id']} (Q{sp['questions']}, {sp['width']}x{sp['height']})")
    print(f"Special rulings ({len(report['specialRulings'])}):")
    for sr in report["specialRulings"]:
        print(f"  - {sr['id']}: {sr['ruling']} -> {sr['acceptedAnswers']}")
    print(f"Errors: {report['errorCount']} | Warnings: {report['warningCount']}")
    if report["errors"]:
        for e in report["errors"][:20]:
            print("  ERROR:", e)
    if report["warnings"]:
        by_type: dict[str, list[dict[str, Any]]] = {}
        for w in report["warnings"]:
            by_type.setdefault(w["type"], []).append(w)
        for t, items in by_type.items():
            sample = ", ".join(f"{x['id']}(h={x['height']})" for x in items[:15])
            print(f"  WARN [{t}] ({len(items)}): {sample}")


if __name__ == "__main__":
    main()
