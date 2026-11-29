"""Stage 3: Merge all 7 parallel Stage 2 semantic review batches, validate 100% integrity,
detect cross-band outliers, and build final data/text/units.json + data/bundle/units.js.
"""
from __future__ import annotations

import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
DATA_DIR = BASE_DIR / "data"
TEXT_DIR = DATA_DIR / "text"
BUNDLE_DIR = DATA_DIR / "bundle"
BATCH_DIR = TEXT_DIR / "stage2_batches"

EXPECTED_BATCHES = [
    "batch_61_63.json",
    "batch_64_66.json",
    "batch_67_69.json",
    "batch_70_72.json",
    "batch_73_75.json",
    "batch_76_78.json",
    "batch_79_81.json",
]

SPECIAL_ORDER = ["special-artifact", "special-timeline", "special-region", "special-cross"]


def q_sort_key(qid: str) -> tuple[int, int]:
    e, n = qid.split("-")
    return (-int(e), int(n))  # newest exam first, ascending question number


def main() -> None:
    taxonomy = json.loads((TEXT_DIR / "unit_taxonomy.json").read_text(encoding="utf-8"))
    all_data = json.loads((TEXT_DIR / "all-questions.json").read_text(encoding="utf-8"))
    stage1 = json.loads((TEXT_DIR / "unit_stage1_candidates.json").read_text(encoding="utf-8"))
    s1_map = {c["id"]: c for c in stage1["candidates"]}

    valid_themes = {t["id"] for e in taxonomy["eras"] for t in e["themes"]}
    valid_specials = {s["id"] for s in taxonomy["specialThemes"]}
    era_bands = {e["id"]: tuple(e["qnumBand"]) for e in taxonomy["eras"]}
    all_q_map = {q["id"]: q for q in all_data["questions"]}
    expected_ids = set(all_q_map.keys())

    merged: dict[str, dict] = {}
    for fname in EXPECTED_BATCHES:
        p = BATCH_DIR / fname
        if not p.exists():
            raise FileNotFoundError(f"Missing batch output: {p}")
        chunk = json.loads(p.read_text(encoding="utf-8"))
        for qid, val in chunk.items():
            if qid in merged:
                raise AssertionError(f"Duplicate question ID across batches: {qid}")
            theme = val["theme"]
            if theme not in valid_themes:
                raise AssertionError(f"Invalid theme '{theme}' for {qid}")
            sp = [s for s in SPECIAL_ORDER if s in set(val.get("special", []))]
            for raw_s in val.get("special", []):
                if raw_s not in valid_specials:
                    raise AssertionError(f"Invalid special tag '{raw_s}' for {qid}")
            merged[qid] = {
                "era": theme.split("-")[0],
                "theme": theme,
                "special": sp,
                "changedFromStage1": theme != s1_map[qid]["candidateTheme"],
            }

    missing = sorted(expected_ids - set(merged.keys()))
    extra = sorted(set(merged.keys()) - expected_ids)
    assert not missing, f"Missing IDs ({len(missing)}): {missing[:10]}"
    assert not extra, f"Extra IDs ({len(extra)}): {extra[:10]}"
    assert len(merged) == 1050, f"Expected 1050, got {len(merged)}"

    # Consistency auto-enforcement for guaranteed structural special tags:
    # - Every image-choice question MUST have special-artifact
    # - Every 10-1 question MUST have special-region
    # - Every 10-2 / 10-3 question MUST have special-cross
    for qid, rec in merged.items():
        q = all_q_map[qid]
        sp_set = set(rec["special"])
        if q["questionType"] == "image-choices":
            sp_set.add("special-artifact")
        if rec["theme"] == "10-1":
            sp_set.add("special-region")
        if rec["theme"] in ("10-2", "10-3"):
            sp_set.add("special-cross")
        rec["special"] = [s for s in SPECIAL_ORDER if s in sp_set]

    # Build hierarchical units DB
    theme_qs: dict[str, list[str]] = defaultdict(list)
    special_qs: dict[str, list[str]] = defaultdict(list)
    for qid, rec in merged.items():
        theme_qs[rec["theme"]].append(qid)
        for s in rec["special"]:
            special_qs[s].append(qid)

    eras_out = []
    for e in taxonomy["eras"]:
        e_qs = []
        themes_out = []
        for t in e["themes"]:
            qs_sorted = sorted(theme_qs[t["id"]], key=q_sort_key)
            e_qs.extend(qs_sorted)
            themes_out.append(
                {
                    "id": t["id"],
                    "name": t["name"],
                    "count": len(qs_sorted),
                    "questions": qs_sorted,
                }
            )
        e_qs_sorted = sorted(e_qs, key=q_sort_key)
        eras_out.append(
            {
                "id": e["id"],
                "slug": e["slug"],
                "name": e["name"],
                "range": e["range"],
                "count": len(e_qs_sorted),
                "questions": e_qs_sorted,
                "themes": themes_out,
            }
        )

    specials_out = []
    for s in taxonomy["specialThemes"]:
        s_qs = sorted(special_qs[s["id"]], key=q_sort_key)
        specials_out.append(
            {
                "id": s["id"],
                "name": s["name"],
                "desc": s["desc"],
                "count": len(s_qs),
                "questions": s_qs,
            }
        )

    units_db = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalQuestions": len(merged),
        "totalEras": len(eras_out),
        "totalThemes": sum(len(e["themes"]) for e in eras_out),
        "eras": eras_out,
        "specialThemes": specials_out,
        "questionMap": {
            qid: {"era": rec["era"], "theme": rec["theme"], "special": rec["special"]}
            for qid, rec in sorted(merged.items())
        },
    }

    (TEXT_DIR / "units.json").write_text(json.dumps(units_db, ensure_ascii=False, indent=2), encoding="utf-8")
    BUNDLE_DIR.mkdir(parents=True, exist_ok=True)
    (BUNDLE_DIR / "units.js").write_text(
        "window.__KHPT_UNITS__ = " + json.dumps(units_db, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    # Stage 3 Outlier & Integrity Audit
    outliers = []
    for qid, rec in sorted(merged.items()):
        era = rec["era"]
        if era == "10":
            continue
        qnum = all_q_map[qid]["number"]
        lo, hi = era_bands[era]
        if not (lo - 4 <= qnum <= hi + 4):
            outliers.append(
                {
                    "id": qid,
                    "number": qnum,
                    "era": era,
                    "theme": rec["theme"],
                    "expectedBand": [lo, hi],
                    "stem": all_q_map[qid]["stem"][:65],
                }
            )

    zero_themes = [t["id"] for e in eras_out for t in e["themes"] if t["count"] == 0]
    changed_cnt = sum(1 for rec in merged.values() if rec["changedFromStage1"])
    changed_era_cnt = sum(
        1 for qid, rec in merged.items() if rec["era"] != s1_map[qid]["candidateEra"]
    )

    audit = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalQuestions": len(merged),
        "missingCount": 0,
        "duplicateCount": 0,
        "zeroCountThemes": zero_themes,
        "stage2Changes": {
            "totalThemeChangesFromStage1": changed_cnt,
            "totalEraChangesFromStage1": changed_era_cnt,
            "unchangedFromStage1": len(merged) - changed_cnt,
        },
        "eraCounts": [{ "id": e["id"], "name": e["name"], "count": e["count"] } for e in eras_out],
        "specialCounts": [{ "id": s["id"], "name": s["name"], "count": s["count"] } for s in specials_out],
        "outlierCount": len(outliers),
        "outliers": outliers,
    }
    (TEXT_DIR / "unit_stage3_audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print("=== STAGE 3 FINAL INTEGRITY & OUTLIER AUDIT ===")
    print(f"Total verified questions: {len(merged)} / 1050 (missing=0, dup=0, zero-themes={len(zero_themes)})")
    print(f"Stage 2 refinements from Stage 1: {changed_cnt} theme changes ({changed_era_cnt} era changes)")
    print("\n--- 10 Major Eras (FINAL) ---")
    for e in eras_out:
        print(f"  {e['id']}. {e['name']:22s}: {e['count']:3d}문항")
    print("\n--- 4 Special Themes (FINAL) ---")
    for s in specials_out:
        print(f"  {s['id']:18s} ({s['name']}): {s['count']:3d}문항")
    print(f"\n--- Cross-Band Outliers to Spot-Check ({len(outliers)}) ---")
    for o in outliers:
        print(f"  {o['id']} (Q{o['number']:02d} -> {o['theme']}, band {o['expectedBand']}): {o['stem']}")
    print("\n--- All 62 Sub-units (FINAL) ---")
    for e in eras_out:
        for t in e["themes"]:
            print(f"  {t['id']} {t['name']:42s}: {t['count']:3d}")


if __name__ == "__main__":
    main()
