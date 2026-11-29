"""Parse and verify answer key PDFs for Korean History Proficiency Test (Advanced, 61st-81st).

Handles:
- Circled answer digits (①②③④⑤)
- Plain numeric answer tables (e.g. 73rd exam)
- Special rulings such as '없음' (all answers accepted, e.g. 63rd #42) or multiple answers (e.g. '②,③')
- Strict validation: exactly 50 questions (1..50), points in {1, 2, 3}, total points == 100.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pdfplumber

CIRCLED = "①②③④⑤"
BASE_DIR = Path(__file__).resolve().parents[1]
PDF_DIR = BASE_DIR / "한능검 기출"


def find_exam_pdf(exam_id: int, kind: str, pdf_dir: Path = PDF_DIR) -> Path:
    """Locate problem ('문제') or answer ('정답') PDF for a given exam number."""
    matches = [
        p
        for p in sorted(pdf_dir.glob("*.pdf"))
        if re.search(rf"(?<!\d){exam_id}회", p.name) and kind in p.name and "심화" in p.name
    ]
    if len(matches) != 1:
        raise FileNotFoundError(f"Expected 1 {kind} PDF for {exam_id}회, found {len(matches)}: {matches}")
    return matches[0]


def _extract_footnotes(text: str) -> list[str]:
    notes: list[str] = []
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    capture = False
    buf: list[str] = []
    for ln in lines:
        if ln.startswith("※") or ln.startswith("*"):
            if buf:
                notes.append(" ".join(buf))
            buf = [ln]
            capture = True
        elif capture:
            buf.append(ln)
    if buf:
        notes.append(" ".join(buf))
    return notes


def _parse_answer_token(tok: str) -> tuple[int | None, list[int], str | None]:
    """Return (primary_answer, accepted_answers, special_status)."""
    tok = tok.strip()
    if tok == "없음":
        return None, [1, 2, 3, 4, 5], "all_correct"
    if tok in CIRCLED:
        ans = CIRCLED.index(tok) + 1
        return ans, [ans], None
    if tok.isascii() and tok.isdigit() and 1 <= int(tok) <= 5:
        ans = int(tok)
        return ans, [ans], None
    # Multiple answers e.g. ①,③ or 1,3
    circled_hits = [CIRCLED.index(ch) + 1 for ch in tok if ch in CIRCLED]
    if circled_hits:
        return circled_hits[0], sorted(set(circled_hits)), "multiple_correct"
    digit_hits = [int(d) for d in re.findall(r"[1-5]", tok)]
    if digit_hits:
        return digit_hits[0], sorted(set(digit_hits)), "multiple_correct"
    raise ValueError(f"Unrecognized answer token: {tok!r}")


def parse_answer_pdf(exam_id: int, pdf_path: Path | None = None) -> dict[str, Any]:
    path = pdf_path or find_exam_pdf(exam_id, "정답")
    with pdfplumber.open(path) as pdf:
        full_text = "\n".join((page.extract_text() or "") for page in pdf.pages)

    footnotes = _extract_footnotes(full_text)
    questions: list[dict[str, Any]] = []

    # Pattern 1: circled numbers or '없음' / multiple circled answers
    pattern_circled = re.compile(
        r"(?<!\d)(\d{1,2})\s+(없음|[①②③④⑤](?:\s*[,·/]\s*[①②③④⑤])*)\s+([123])(?!\d)"
    )
    matches = pattern_circled.findall(full_text)
    fmt = "circled"
    if len(matches) == 50:
        for num_s, ans_s, pts_s in matches:
            n = int(num_s)
            pts = int(pts_s)
            primary, accepted, status = _parse_answer_token(ans_s)
            entry: dict[str, Any] = {
                "number": n,
                "answer": primary,
                "acceptedAnswers": accepted,
                "points": pts,
            }
            if status:
                entry["specialRuling"] = status
            questions.append(entry)
    else:
        # Pattern 2: plain numeric rows (5 columns x 3 tokens = 15 tokens per row)
        fmt = "digits"
        for line in full_text.splitlines():
            tokens = line.split()
            if len(tokens) == 15:
                ok_row = True
                row_items = []
                for i in range(0, 15, 3):
                    num_s, ans_s, pts_s = tokens[i : i + 3]
                    if not (num_s.isascii() and num_s.isdigit() and pts_s in ("1", "2", "3")):
                        ok_row = False
                        break
                    try:
                        primary, accepted, status = _parse_answer_token(ans_s)
                    except ValueError:
                        ok_row = False
                        break
                    entry = {
                        "number": int(num_s),
                        "answer": primary,
                        "acceptedAnswers": accepted,
                        "points": int(pts_s),
                    }
                    if status:
                        entry["specialRuling"] = status
                    row_items.append(entry)
                if ok_row:
                    questions.extend(row_items)

    questions.sort(key=lambda q: q["number"])

    # Strict validation
    nums = [q["number"] for q in questions]
    if nums != list(range(1, 51)):
        raise AssertionError(f"{exam_id}회: Expected question numbers 1..50, got {len(nums)} ({nums[:10]}...)")

    total_points = sum(q["points"] for q in questions)
    if total_points != 100:
        raise AssertionError(f"{exam_id}회: Total points must be 100, got {total_points}")

    # Attach matching footnote to any specially ruled question
    for q in questions:
        if q.get("specialRuling") and footnotes:
            q["rulingNote"] = " ".join(footnotes)

    return {
        "examId": exam_id,
        "sourcePdf": path.name,
        "format": fmt,
        "totalQuestions": 50,
        "totalPoints": total_points,
        "footnotes": footnotes,
        "questions": questions,
    }


def discover_exam_ids(pdf_dir: Path = PDF_DIR) -> list[int]:
    ids: set[int] = set()
    for p in pdf_dir.glob("*.pdf"):
        m = re.search(r"(?<!\d)(\d{2,3})회", p.name)
        if m and "심화" in p.name:
            ids.add(int(m.group(1)))
    return sorted(ids)


def main() -> None:
    exam_ids = discover_exam_ids()
    print(f"Discovered {len(exam_ids)} exams: {exam_ids[0]}회 ~ {exam_ids[-1]}회")
    special_count = 0
    for eid in exam_ids:
        res = parse_answer_pdf(eid)
        specials = [q for q in res["questions"] if q.get("specialRuling")]
        special_count += len(specials)
        spec_str = ""
        if specials:
            spec_str = " | SPECIAL: " + ", ".join(
                f"#{q['number']}({q['specialRuling']})" for q in specials
            )
        print(f"  {eid:2d}회 OK | fmt={res['format']:7s} | 50문항 / {res['totalPoints']}점{spec_str}")
    print(f"\nVerified all {len(exam_ids)} exams ({len(exam_ids) * 50} questions, {special_count} special rulings).")


if __name__ == "__main__":
    main()
