"""Prepare 7 compact 3-exam briefing files for parallel Stage 2 semantic verification
of all 1,050 KHPT questions (제61~81회 심화).
"""
from __future__ import annotations

import json
from pathlib import Path

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
TEXT_DIR = BASE_DIR / "data" / "text"
IN_DIR = TEXT_DIR / "stage2_inputs"
OUT_DIR = TEXT_DIR / "stage2_batches"
IN_DIR.mkdir(parents=True, exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

all_data = json.loads((TEXT_DIR / "all-questions.json").read_text(encoding="utf-8"))
stage1 = json.loads((TEXT_DIR / "unit_stage1_candidates.json").read_text(encoding="utf-8"))
s1_map = {c["id"]: c for c in stage1["candidates"]}
shared_map = {f"{sp['examId']}_{sp['id']}": sp["text"] for sp in all_data["sharedPassages"]}

by_exam: dict[int, list[dict]] = {}
for q in all_data["questions"]:
    by_exam.setdefault(q["examId"], []).append(q)

BATCHES = [
    (61, 63),
    (64, 66),
    (67, 69),
    (70, 72),
    (73, 75),
    (76, 78),
    (79, 81),
]

for lo, hi in BATCHES:
    lines: list[str] = []
    for eid in range(lo, hi + 1):
        lines.append(f"================ EXAM {eid}회 ================")
        for q in by_exam[eid]:
            qid = q["id"]
            c1 = s1_map[qid]
            ans = q.get("answer")
            neg = c1["isNegativeStem"]
            flags = ",".join(c1["conflictFlags"]) if c1["conflictFlags"] else "ok"
            lines.append(
                f"[{qid}] Q{q['number']:02d} | type={q['questionType']} | ans={ans} | neg={neg} | s1={c1['candidateTheme']}({c1['confidence']}) | s1_sp={c1['specialTags']} | flags={flags}"
            )
            lines.append(f"  STEM: {q['stem']}")
            if q.get("sharedPassageId"):
                sh = shared_map.get(f"{eid}_{q['sharedPassageId']}", "").replace("\n", " ")
                lines.append(f"  SHARED: {sh[:320]}")
            stim = q["stimulus"].replace("\n", " ").strip()
            if stim:
                lines.append(f"  STIM: {stim[:360]}")
            if q["questionType"] == "image-choices" or neg or not ans:
                cs = " / ".join(f"{c['index']}.{c['text'][:48]}" for c in q["choices"])
                lines.append(f"  ALL_C: {cs}")
            else:
                ans_txt = q["choices"][ans - 1]["text"]
                lines.append(f"  ANS_C({ans}): {ans_txt}")
    out_p = IN_DIR / f"batch_{lo}_{hi}.txt"
    out_p.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {out_p.name}: {len(lines)} lines, {out_p.stat().st_size / 1024:.1f} KB")
