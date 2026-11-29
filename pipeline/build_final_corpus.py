"""Stage 3: Merge all 8 parallel Stage 2 AI choice-classification batches with all 6,307
text atoms (shared passages + stimuli + choices + artifacts + symbolic choices), run
strict integrity audit, and output:
  - data/text/era_corpus.json           (complete master JSON corpus)
  - data/text/era_corpus_audit.json     (integrity & migration statistics)
  - data/bundle/corpus-meta.js          (lightweight counts metadata for UI)
  - data/bundle/corpus-01.js .. 10.js   (per-era lazy-load JS bundles, file:// compatible)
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
BATCH_DIR = TEXT_DIR / "corpus_stage2_batches"

EXPECTED_BATCHES = [f"c_batch_{i:02d}.json" for i in range(1, 9)]
KIND_ORDER = {"shared": 0, "stimulus": 1, "choice": 2, "artifact": 3, "choice-symbol": 4}


def main() -> None:
    taxonomy = json.loads((TEXT_DIR / "unit_taxonomy.json").read_text(encoding="utf-8"))
    stage1 = json.loads((TEXT_DIR / "corpus_stage1.json").read_text(encoding="utf-8"))

    valid_themes = {t["id"] for e in taxonomy["eras"] for t in e["themes"]}
    theme_name_map = {t["id"]: t["name"] for e in taxonomy["eras"] for t in e["themes"]}
    era_name_map = {e["id"]: e["name"] for e in taxonomy["eras"]}

    # Load all 8 verified Stage 2 batches
    ai_map: dict[str, str] = {}
    for fname in EXPECTED_BATCHES:
        p = BATCH_DIR / fname
        if not p.exists():
            raise FileNotFoundError(f"Missing batch output: {p}")
        chunk = json.loads(p.read_text(encoding="utf-8"))
        for atom_id, tid in chunk.items():
            if atom_id in ai_map:
                raise AssertionError(f"Duplicate atomId across batches: {atom_id}")
            if tid not in valid_themes:
                raise AssertionError(f"Invalid theme '{tid}' for {atom_id}")
            ai_map[atom_id] = tid

    # Apply AI classifications & validate every single one of the 6,307 atoms
    expected_ai = {it["atomId"] for it in stage1["items"] if it["needsAiReview"]}
    missing_ai = expected_ai - set(ai_map.keys())
    extra_ai = set(ai_map.keys()) - expected_ai
    assert not missing_ai, f"Missing AI-reviewed atoms ({len(missing_ai)}): {list(missing_ai)[:10]}"
    assert not extra_ai, f"Extra AI-reviewed atoms ({len(extra_ai)}): {list(extra_ai)[:10]}"

    final_items = []
    by_theme: dict[str, list[dict]] = defaultdict(list)
    by_kind = Counter()
    moved_theme_from_s1 = 0
    moved_theme_from_parent = 0
    moved_era_from_parent = 0

    for it in stage1["items"]:
        aid = it["atomId"]
        final_theme = ai_map.get(aid, it["s1Theme"])
        assert final_theme in valid_themes, f"Invalid final theme '{final_theme}' for {aid}"
        final_era = final_theme.split("-")[0]
        parent_era = it["parentTheme"].split("-")[0]

        if aid in ai_map and final_theme != it["s1Theme"]:
            moved_theme_from_s1 += 1
        if final_theme != it["parentTheme"]:
            moved_theme_from_parent += 1
        if final_era != parent_era:
            moved_era_from_parent += 1

        record = {
            "atomId": aid,
            "kind": it["kind"],
            "era": final_era,
            "theme": final_theme,
            "examId": it["examId"],
            "number": it["number"],
            "questionId": it["questionId"],
            "sourceLabel": it["sourceLabel"],
            "text": it["text"],
            "parentTheme": it["parentTheme"],
            "movedFromParent": final_theme != it["parentTheme"],
        }
        if "stem" in it:
            record["stem"] = it["stem"]
        if "choiceIndex" in it:
            record["choiceIndex"] = it["choiceIndex"]
        if "isAnswer" in it:
            record["isAnswer"] = it["isAnswer"]
        if "artifactLabel" in it:
            record["artifactLabel"] = it["artifactLabel"]

        final_items.append(record)
        by_theme[final_theme].append(record)
        by_kind[it["kind"]] += 1

    # Sort items inside each theme: newest exam first, ascending question num, logical kind order
    for tid in by_theme:
        by_theme[tid].sort(
            key=lambda r: (
                KIND_ORDER.get(r["kind"], 9),
                -r["examId"],
                r["number"],
                r.get("choiceIndex", 0),
            )
        )

    # Assemble master era_corpus.json + per-era lazy JS bundles
    BUNDLE_DIR.mkdir(parents=True, exist_ok=True)
    eras_full = []
    eras_meta = []

    for e in taxonomy["eras"]:
        eid = e["id"]
        themes_full = []
        themes_meta = []
        era_kind_counts = Counter()

        for t in e["themes"]:
            tid = t["id"]
            t_items = by_theme[tid]
            t_kc = Counter(r["kind"] for r in t_items)
            era_kind_counts.update(t_kc)
            themes_full.append(
                {
                    "id": tid,
                    "name": t["name"],
                    "count": len(t_items),
                    "countsByKind": dict(t_kc),
                    "items": t_items,
                }
            )
            themes_meta.append(
                {
                    "id": tid,
                    "name": t["name"],
                    "count": len(t_items),
                    "countsByKind": dict(t_kc),
                }
            )

        era_total = sum(t["count"] for t in themes_full)
        era_obj = {
            "id": eid,
            "slug": e["slug"],
            "name": e["name"],
            "range": e["range"],
            "count": era_total,
            "countsByKind": dict(era_kind_counts),
            "themes": themes_full,
        }
        eras_full.append(era_obj)
        eras_meta.append(
            {
                "id": eid,
                "slug": e["slug"],
                "name": e["name"],
                "range": e["range"],
                "count": era_total,
                "countsByKind": dict(era_kind_counts),
                "themes": themes_meta,
            }
        )

        # Write lazy-load JS bundle per era (compact JSON, file:// compatible)
        era_js_path = BUNDLE_DIR / f"corpus-{eid}.js"
        era_js_path.write_text(
            f"window.__KHPT_CORPUS_ERAS__ = window.__KHPT_CORPUS_ERAS__ || {{}};\n"
            f'window.__KHPT_CORPUS_ERAS__["{eid}"] = '
            + json.dumps(era_obj, ensure_ascii=False, separators=(",", ":"))
            + ";\n",
            encoding="utf-8",
        )

    corpus_master = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalAtoms": len(final_items),
        "countsByKind": dict(by_kind),
        "eras": eras_full,
    }
    (TEXT_DIR / "era_corpus.json").write_text(
        json.dumps(corpus_master, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    corpus_meta = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalAtoms": len(final_items),
        "countsByKind": dict(by_kind),
        "eras": eras_meta,
    }
    (BUNDLE_DIR / "corpus-meta.js").write_text(
        "window.__KHPT_CORPUS_META__ = "
        + json.dumps(corpus_meta, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )

    zero_themes = [t["id"] for e in eras_meta for t in e["themes"] if t["count"] == 0]
    audit = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalAtoms": len(final_items),
        "countsByKind": dict(by_kind),
        "aiReviewedCount": len(ai_map),
        "changedFromStage1Count": moved_theme_from_s1,
        "atomsRoutedToDifferentThemeThanParentQuestion": moved_theme_from_parent,
        "atomsRoutedToDifferentEraThanParentQuestion": moved_era_from_parent,
        "zeroCountThemes": zero_themes,
        "eraTotals": [
            {"id": e["id"], "name": e["name"], "count": e["count"], "byKind": e["countsByKind"]}
            for e in eras_meta
        ],
    }
    (TEXT_DIR / "era_corpus_audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print("=== FINAL ERA CORPUS AUDIT (6,307 TEXT ATOMS) ===")
    print(f"Total atoms: {len(final_items)} (zero-count themes: {len(zero_themes)})")
    print("By kind:", dict(by_kind))
    print(f"AI-verified choices: {len(ai_map)} (refined {moved_theme_from_s1} from Stage 1)")
    print(f"Text atoms routed to a DIFFERENT sub-unit than parent question: {moved_theme_from_parent}")
    print(f"Text atoms routed to a DIFFERENT major era than parent question: {moved_era_from_parent}")
    print("\n--- 10 Major Eras (All Text Atoms) ---")
    for e in eras_meta:
        k = e["countsByKind"]
        print(
            f"  {e['id']}. {e['name']:22s}: {e['count']:4d}건 "
            f"(지문 {k.get('stimulus',0)+k.get('shared',0):3d}, 선지 {k.get('choice',0):3d}, 유물 {k.get('artifact',0):2d}, 기호 {k.get('choice-symbol',0):2d})"
        )


if __name__ == "__main__":
    main()
