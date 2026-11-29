"""Extract structured text (stem, stimulus, 5 choices, shared passages) and visual metadata
for all 21 Korean History Proficiency Test exams (제61~81회 심화, 1,050 questions).

Dual high-precision sources:
- 9 text-layer PDFs (62, 70, 71, 72, 75, 76, 77, 80, 81): direct PyMuPDF visual (y, x) extraction
  from exact question bounding boxes + PDF image-object detection.
- 12 scan/outline PDFs (61, 63-69, 73, 74, 78, 79): Windows Native Korean OCR (Windows.Media.Ocr)
  with exact word/line pixel bounding boxes + geometric single/multi-column choice splitting +
  OpenCV visual/image-choice detection.

Outputs under data/text/:
- exam-61.json .. exam-81.json
- all-questions.json (all 1,050 questions + 7 shared passages)
- visual_items.json (index of all image-choice & visual-material questions)
- audit-report.json (detailed quality & anomaly report)
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_exams import (
    BASE_DIR,
    DATA_DIR,
    EXAMS_DIR,
    SCALE,
    detect_page_geometry,
    locate_via_text_layer,
)
from parse_answers import PDF_DIR

TEXT_DIR = DATA_DIR / "text"
OCR_CACHE_PATH = TEXT_DIR / "_winrt_ocr_cache.json"

CIRCLED = "①②③④⑤"
CIRCLED_SET = set(CIRCLED)

# Unicode glyphs WinRT OCR commonly outputs for circled numbers ①..⑤
OCR_CIRCLE_CHARS = set(
    "①②③④⑤⑥⑦⑧⑨⑩"
    "㉠㉡㉢㉣㉤㉥㉦㉧㉨㉩㉪㉫㉬㉭"
    "㉮㉯㉰㉱㉲㉳㉴㉵㉶㉷㉸㉹㉺㉻"
    "ⓐⓑⓒⓓⓔⓖⓞ"
    "©®@◉◎●○◯"
)

# Leading marker regex for OCR choice lines (NEVER strip Korean (가)~(마)!)
RE_OCR_LEADING_MARKER = re.compile(
    r"^(?:"
    r"[" + "".join(re.escape(c) for c in OCR_CIRCLE_CHARS) + r"]"
    r"|\([0-9]{1,2}\)?|\(기\)|\([0-9]\s?"
    r"|[0-9]\)"
    r"|O(?=\s)"
    r")\s*"
)


def clean_text(s: str) -> str:
    if not s:
        return ""
    # Replace Hancom/InDesign PUA placeholder glyphs (e.g. \ue229 for ○)
    s = re.sub(r"[\ue000-\uf8ff]", "○", s)
    # Remove invisible control / zero-width chars (preserve \n and \t)
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\u200b-\u200f\ufeff]", "", s)
    # Normalize unicode spaces
    s = re.sub(r"[\u2000-\u200a\u00a0]", " ", s)
    # Collapse excess spaces per line
    lines = [re.sub(r"[ \t]{2,}", " ", ln).strip() for ln in s.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def fix_inline_boxed_tags(s: str) -> str:
    """Re-join InDesign boxed '(가)', '(나)', '(다)' tokens split across lines."""
    # Pattern: text\n(가)\n text -> text (가) text
    s = re.sub(r"\n(\([가-하]\))\n", r" \1 ", s)
    s = re.sub(r"[ ]{2,}", " ", s)
    return s.strip()


def strip_stem_prefix_and_points(stem: str, qnum: int) -> str:
    stem = clean_text(stem).replace("\n", " ")
    stem = re.sub(rf"^\s*{qnum}\s*[.,]\s*", "", stem)
    stem = re.sub(r"\s*\[\s*[1-3]\s*점\s*\]\s*$", "", stem)
    # Sometimes OCR reads [1점]/[2점]/[3점] as [쟤], [가], [va], etc. at end
    stem = re.sub(r"\s*\[[^\]]{1,4}\]\s*$", "", stem)
    return re.sub(r"\s{2,}", " ", stem).strip()


# ============================================================================
# VISUAL DETECTION HELPERS (OpenCV on cropped WebP)
# ============================================================================
def detect_visual_regions(img_path: Path) -> dict[str, Any]:
    """Inspect cropped WebP image to detect photos/maps/drawings in stimulus and choice zones."""
    arr = np.fromfile(str(img_path), dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        return {"hasVisualMaterial": False, "hasColorOrPhotoInLower": False, "visualBoxCount": 0, "lowerPhotoBoxes": 0}

    H, W = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # Detect non-white photographic / shaded regions (saturated pixels or dense gray tones, not pure white/black text)
    sat = hsv[:, :, 1] > 28
    midgray = (gray > 40) & (gray < 238)
    photo_mask = (sat | midgray).astype(np.uint8) * 255

    # Morphological close to merge photo textures into solid rectangles
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11))
    closed = cv2.morphologyEx(photo_mask, cv2.MORPH_CLOSE, kernel)
    closed = cv2.morphologyEx(closed, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)))

    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(closed, connectivity=8)

    upper_boxes = 0
    lower_boxes = 0
    for i in range(1, num_labels):
        x, y, bw, bh, area = stats[i]
        # Ignore thin borders/lines and tiny elements
        if bw < 65 or bh < 55 or area < 4500:
            continue
        # Ignore full-width pale shading boxes of text-only stimulus (check texture/variance inside)
        roi_gray = gray[y : y + bh, x : x + bw]
        roi_sat = hsv[y : y + bh, x : x + bw, 1]
        std_val = float(roi_gray.std())
        sat_ratio = float((roi_sat > 25).mean())
        # Text box with flat tinted background has low std on background pixels; real photo/map has higher contrast or color
        if std_val < 12.0 and sat_ratio < 0.08:
            continue
        cy = y + bh / 2.0
        if cy < H * 0.56:
            upper_boxes += 1
        else:
            lower_boxes += 1

    return {
        "hasVisualMaterial": (upper_boxes > 0) or (lower_boxes >= 3),
        "hasColorOrPhotoInLower": lower_boxes >= 2,
        "visualBoxCount": upper_boxes + lower_boxes,
        "lowerPhotoBoxes": lower_boxes,
    }


# ============================================================================
# 1. TEXT-LAYER PDF EXTRACTOR (9 EXAMS = 450 QUESTIONS)
# ============================================================================
def _extract_pdf_lines_in_rect(page: pymupdf.Page, rect: pymupdf.Rect) -> list[dict[str, Any]]:
    """Extract visually ordered lines from a PDF clip rectangle."""
    d = page.get_text("dict", clip=rect)
    lines: list[dict[str, Any]] = []
    for block in d.get("blocks", []):
        if block.get("type") != 0:
            continue
        for ln in block.get("lines", []):
            spans = ln.get("spans", [])
            txt = "".join(sp.get("text", "") for sp in spans)
            txt = clean_text(txt).replace("\n", " ")
            if not txt:
                continue
            bx0, by0, bx1, by1 = ln["bbox"]
            # Clip check: line center inside rect
            cy = (by0 + by1) / 2.0
            cx = (bx0 + bx1) / 2.0
            if not (rect.y0 - 2 <= cy <= rect.y1 + 2 and rect.x0 - 5 <= cx <= rect.x1 + 5):
                continue
            lines.append(
                {
                    "text": txt,
                    "x0": bx0,
                    "y0": by0,
                    "x1": bx1,
                    "y1": by1,
                    "h": by1 - by0,
                }
            )
    # Sort by visual y0 (bucketed by 3pt tolerance), then x0
    lines.sort(key=lambda t: (round(t["y0"] / 3.0), t["x0"]))
    return lines


def _merge_same_row_lines(lines: list[dict[str, Any]], y_tol: float = 5.0) -> list[list[dict[str, Any]]]:
    """Group lines that sit on the same visual horizontal row."""
    if not lines:
        return []
    ordered = sorted(lines, key=lambda t: (t["y0"], t["x0"]))
    rows: list[list[dict[str, Any]]] = [[ordered[0]]]
    for ln in ordered[1:]:
        ref_y = rows[-1][0]["y0"]
        if abs(ln["y0"] - ref_y) <= y_tol:
            rows[-1].append(ln)
        else:
            rows.append([ln])
    for r in rows:
        r.sort(key=lambda t: t["x0"])
    return rows


def _parse_pdf_question_lines(
    qnum: int,
    lines: list[dict[str, Any]],
    rect: pymupdf.Rect,
    has_pdf_images_in_stimulus: bool,
    has_pdf_images_in_choices: bool,
) -> dict[str, Any]:
    """Split visually ordered PDF lines into stem, stimulus, and 5 choices."""
    if not lines:
        return {
            "stem": "",
            "stimulus": "",
            "choices": [{"index": i, "text": ""} for i in range(1, 6)],
            "questionType": "unknown",
            "hasVisualMaterial": has_pdf_images_in_stimulus,
        }

    # Find exact coordinates of circled markers ①..⑤
    marker_hits: dict[int, tuple[float, float]] = {}  # idx(1..5) -> (y0, x0)
    for ln in lines:
        for idx, ch in enumerate(CIRCLED, start=1):
            if ch in ln["text"] and idx not in marker_hits:
                marker_hits[idx] = (ln["y0"], ln["x0"])

    choice_start_y = min((pos[0] for pos in marker_hits.values()), default=rect.y1 + 10) - 4.0

    # Find stem heading line(s): starts with "{qnum}." near top of rect
    stem_rows: list[dict[str, Any]] = []
    stimulus_lines: list[dict[str, Any]] = []
    choice_lines: list[dict[str, Any]] = []

    stem_y_start = lines[0]["y0"]
    # Find line starting with "{qnum}."
    for ln in lines:
        if re.match(rf"^{qnum}\.\s*", ln["text"]) and (ln["y0"] - rect.y0) < 60:
            stem_y_start = ln["y0"]
            break

    # Stem occupies top 1-2 lines right after stem_y_start (usually within ~32pt vertically, ending with [N점] or ?)
    stem_y_end = stem_y_start + 18.0
    # Check if a 2nd line of the stem wraps right below (before stimulus box)
    for ln in lines:
        dy = ln["y0"] - stem_y_start
        if -5 <= dy <= 38 and ln["y0"] < choice_start_y:
            if re.search(r"\[\s*[1-3]\s*점\s*\]", ln["text"]) or "?" in ln["text"]:
                stem_y_end = max(stem_y_end, ln["y1"] + 2.0)

    for ln in lines:
        if ln["y0"] >= choice_start_y:
            choice_lines.append(ln)
        elif ln["y0"] <= stem_y_end and (ln["y0"] >= stem_y_start - 5):
            stem_rows.append(ln)
        else:
            stimulus_lines.append(ln)

    # Assemble stem in row order
    stem_merged = " ".join(
        " ".join(x["text"] for x in row) for row in _merge_same_row_lines(stem_rows, y_tol=6.0)
    )
    stem = strip_stem_prefix_and_points(stem_merged, qnum)

    # Assemble stimulus in row order
    stim_rows_merged = [
        " ".join(x["text"] for x in row) for row in _merge_same_row_lines(stimulus_lines, y_tol=5.0)
    ]
    stimulus = fix_inline_boxed_tags("\n".join(stim_rows_merged))

    # Assemble choices ①..⑤ cleanly from choice_lines (in visual order)
    choice_rows = _merge_same_row_lines(choice_lines, y_tol=5.0)
    choice_blob = "\n".join(" ".join(x["text"] for x in row) for row in choice_rows)

    choices_map: dict[int, str] = {i: "" for i in range(1, 6)}
    # Split choice_blob at exact ① ② ③ ④ ⑤ occurrences
    # Find positions of ①..⑤ in order
    pos_list: list[tuple[int, int]] = []
    search_from = 0
    for idx, ch in enumerate(CIRCLED, start=1):
        p = choice_blob.find(ch, search_from)
        if p == -1:
            p = choice_blob.find(ch)
        if p != -1:
            pos_list.append((idx, p))
            search_from = p + 1

    pos_list.sort(key=lambda t: t[1])
    for k, (idx, p) in enumerate(pos_list):
        end = pos_list[k + 1][1] if k + 1 < len(pos_list) else len(choice_blob)
        seg = choice_blob[p + 1 : end]
        seg = re.sub(r"\s+", " ", seg).strip()
        choices_map[idx] = seg

    choices = [{"index": i, "text": choices_map[i]} for i in range(1, 6)]

    # Classify image-choice vs text-choice
    empty_cnt = sum(1 for c in choices if len(c["text"]) == 0)
    tiny_cnt = sum(1 for c in choices if len(c["text"]) <= 1)
    if empty_cnt >= 3:
        qtype = "image-choices"
        for c in choices:
            c["isImage"] = True
    elif tiny_cnt == 5 and all(re.fullmatch(r"\(?[가-마A-Ea-e]\)?", c["text"]) for c in choices):
        # Map/diagram region choice like ① (가) ② (나) ③ (다) ④ (라) ⑤ (마)
        qtype = "map-or-label-choices"
    elif has_pdf_images_in_choices and empty_cnt >= 1:
        qtype = "image-choices"
        for c in choices:
            if not c["text"]:
                c["isImage"] = True
    else:
        qtype = "text-choices"

    return {
        "stem": stem,
        "stimulus": stimulus,
        "choices": choices,
        "questionType": qtype,
        "hasVisualMaterial": bool(has_pdf_images_in_stimulus or qtype in ("image-choices", "map-or-label-choices")),
    }


def extract_text_layer_exam(exam_meta: dict[str, Any]) -> dict[str, Any]:
    eid = exam_meta["id"]
    pdf_path = PDF_DIR / exam_meta["sourceProblemPdf"]
    doc = pymupdf.open(pdf_path)

    # Render page geometry at 180 DPI (matches extract_exams.py SCALE=2.5)
    geoms = []
    for idx in range(len(doc)):
        page = doc[idx]
        pix = page.get_pixmap(dpi=180, alpha=False)
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
        geoms.append(detect_page_geometry(idx + 1, arr, float(page.rect.width), float(page.rect.height)))

    layout, shared_markers = locate_via_text_layer(pdf_path, geoms)

    # Build exact PDF-point clip rects for each question and shared passage
    q_rects: dict[int, tuple[int, pymupdf.Rect]] = {}
    sp_rects: dict[str, tuple[int, pymupdf.Rect]] = {}

    for p_idx in range(12):
        p_num = p_idx + 1
        geom = geoms[p_idx]
        sx = geom.width / geom.pt_width
        sy = geom.height / geom.pt_height

        for side in ("L", "R"):
            col_x0, col_x1 = geom.col_bounds(side)
            entries = sorted(layout[(p_num, side)], key=lambda t: t[1])
            sp_here = [m for m in shared_markers if m["page"] == p_num and m["side"] == side]

            for i, (qnum, top_px) in enumerate(entries):
                y0_px = max(geom.body_top, top_px - int(4 * sy))
                if i + 1 < len(entries):
                    y1_px = entries[i + 1][1] - int(4 * sy)
                else:
                    y1_px = geom.body_bot
                # Check if a shared passage starts between this question and the next
                for sp in sp_here:
                    if y0_px + int(8 * sy) < sp["top"] < y1_px:
                        y1_px = sp["top"] - int(4 * sy)
                rect = pymupdf.Rect(col_x0 / sx, y0_px / sy, col_x1 / sx, y1_px / sy)
                q_rects[qnum] = (p_idx, rect)

            for sp in sp_here:
                sp_id = f"shared_{sp['questions'][0]}_{sp['questions'][-1]}"
                y0_px = max(geom.body_top, sp["top"] - int(4 * sy))
                below = [t[1] for t in entries if t[1] > sp["top"] + int(6 * sy)]
                y1_px = (min(below) - int(4 * sy)) if below else geom.body_bot
                rect = pymupdf.Rect(col_x0 / sx, y0_px / sy, col_x1 / sx, y1_px / sy)
                sp_rects[sp_id] = (p_idx, rect)

    # Extract shared passages text
    shared_out = []
    for sp in exam_meta.get("sharedPassages", []):
        sp_id = sp["id"]
        sp_text = clean_text(sp.get("rawText", ""))
        if sp_id in sp_rects:
            p_idx, rect = sp_rects[sp_id]
            lines = _extract_pdf_lines_in_rect(doc[p_idx], rect)
            rows = [" ".join(x["text"] for x in row) for row in _merge_same_row_lines(lines, y_tol=5.0)]
            sp_text = fix_inline_boxed_tags("\n".join(rows))
        shared_out.append(
            {
                "id": sp_id,
                "questions": sp["questions"],
                "page": sp["page"],
                "column": sp["column"],
                "image": sp["image"],
                "text": sp_text,
            }
        )

    # Pre-fetch image rects per page for accurate visual detection
    page_img_rects: dict[int, list[pymupdf.Rect]] = {}
    for p_idx in range(12):
        p = doc[p_idx]
        rects = []
        for img_info in p.get_images(full=True):
            xref = img_info[0]
            try:
                for r in p.get_image_rects(xref):
                    if r.width >= 20 and r.height >= 20:
                        rects.append(r)
            except Exception:
                pass
        page_img_rects[p_idx] = rects

    questions_out = []
    for q in exam_meta["questions"]:
        qnum = q["number"]
        p_idx, rect = q_rects[qnum]
        page = doc[p_idx]
        lines = _extract_pdf_lines_in_rect(page, rect)

        # Check PDF images overlapping upper vs lower part of rect
        mid_y = rect.y0 + (rect.y1 - rect.y0) * 0.52
        has_img_stim = False
        has_img_choice = False
        for ir in page_img_rects[p_idx]:
            inter = ir & rect
            if not inter.is_empty and inter.width > 18 and inter.height > 18:
                if (inter.y0 + inter.y1) / 2.0 < mid_y:
                    has_img_stim = True
                else:
                    has_img_choice = True

        parsed = _parse_pdf_question_lines(qnum, lines, rect, has_img_stim, has_img_choice)
        # Also supplement with OpenCV check on WebP (catches vector maps/illustrations without raster xrefs)
        vis = detect_visual_regions(DATA_DIR / q["image"])
        if vis["hasVisualMaterial"]:
            parsed["hasVisualMaterial"] = True

        questions_out.append(
            {
                "id": q["id"],
                "examId": eid,
                "number": qnum,
                "points": q["points"],
                "answer": q["answer"],
                "acceptedAnswers": q["acceptedAnswers"],
                "specialRuling": q.get("specialRuling"),
                "rulingNote": q.get("rulingNote"),
                "sharedPassageId": q.get("sharedPassageId"),
                "image": q["image"],
                "source": "pdf-text",
                "questionType": parsed["questionType"],
                "hasVisualMaterial": parsed["hasVisualMaterial"],
                "stem": parsed["stem"],
                "stimulus": parsed["stimulus"],
                "choices": parsed["choices"],
            }
        )

    doc.close()
    return {
        "id": eid,
        "title": exam_meta["title"],
        "shortTitle": exam_meta["shortTitle"],
        "extractionMode": "pdf-text",
        "totalQuestions": len(questions_out),
        "sharedPassages": shared_out,
        "questions": questions_out,
    }


# ============================================================================
# 2. WINRT OCR EXAM EXTRACTOR (12 EXAMS = 600 QUESTIONS)
# ============================================================================
def _is_ocr_choice_start_token(text: str) -> bool:
    t = text.strip()
    if not t:
        return False
    if t[0] in OCR_CIRCLE_CHARS:
        return True
    if re.match(r"^(?:\([0-9가-힣a-zA-Z]{1,2}\)?|[0-9]\)|O\s)", t):
        return True
    return False


def _strip_ocr_choice_prefix(text: str) -> str:
    t = clean_text(text).replace("\n", " ")
    t = RE_OCR_LEADING_MARKER.sub("", t, count=1).strip()
    # Clean stray leading punctuation like '. ' or ') '
    t = re.sub(r"^[\)\]\.,·:]+\s*", "", t).strip()
    return t


def _split_row_into_multicolumn_choices(row_lines: list[dict[str, Any]]) -> list[tuple[int, str]]:
    """If a single horizontal row contains 2-3 short choices (e.g., ① ㄱ, ㄴ  ② ㄱ, ㄷ  ③ ㄴ, ㄷ),
    split into (x, cleaned_text) pairs."""
    # First check if there are multiple separate WinRT line objects on the same row
    # OR a single line object whose words have wide horizontal gaps (> 40px) with circle markers
    segments: list[tuple[int, str]] = []
    for ln in row_lines:
        words = ln.get("words", [])
        if not words:
            continue
        cur_words = [words[0]]
        for prev_w, w in zip(words, words[1:]):
            gap = w["x"] - (prev_w["x"] + prev_w["w"])
            if gap >= 35 or (gap >= 18 and _is_ocr_choice_start_token(w["text"])):
                segments.append((cur_words[0]["x"], " ".join(x["text"] for x in cur_words)))
                cur_words = [w]
            else:
                cur_words.append(w)
        segments.append((cur_words[0]["x"], " ".join(x["text"] for x in cur_words)))
    return segments


def _parse_ocr_question(
    qnum: int, ocr_entry: dict[str, Any], img_w: int, img_h: int, vis: dict[str, Any]
) -> dict[str, Any]:
    raw_lines = ocr_entry.get("lines", [])
    if not raw_lines:
        return {
            "stem": "",
            "stimulus": "",
            "choices": [{"index": i, "text": ""} for i in range(1, 6)],
            "questionType": "image-choices" if vis["hasColorOrPhotoInLower"] else "unknown",
            "hasVisualMaterial": vis["hasVisualMaterial"],
        }

    # Filter out pure point badge at top-right (x >= 700, y <= 70)
    lines = []
    for ln in raw_lines:
        txt = clean_text(ln["text"]).replace("\n", " ")
        if not txt:
            continue
        if ln["x"] >= 690 and ln["y"] <= 75 and len(txt) <= 8:
            continue
        lines.append({**ln, "text": txt})

    lines.sort(key=lambda t: (t["y"], t["x"]))

    # 1. Extract stem: top line(s) starting near x <= 45, y <= 45
    stem_lines = []
    rest_lines = []
    stem_bottom = 0
    for ln in lines:
        if ln["y"] <= 48 and ln["x"] <= 60:
            stem_lines.append(ln)
            stem_bottom = max(stem_bottom, ln["y"] + ln["h"])
        elif stem_lines and ln["y"] <= stem_bottom + 24 and ln["x"] <= 95 and ln["y"] <= 105:
            # 2nd wrapped line of stem (usually has height >= 24 and ends with ? or 것은)
            if ln["h"] >= 22 and ("?" in ln["text"] or "것은" in ln["text"] or "것을" in ln["text"] or "고른" in ln["text"]):
                stem_lines.append(ln)
                stem_bottom = max(stem_bottom, ln["y"] + ln["h"])
            else:
                rest_lines.append(ln)
        else:
            rest_lines.append(ln)

    stem_raw = " ".join(x["text"] for x in stem_lines)
    stem = strip_stem_prefix_and_points(stem_raw, qnum)

    # 2. Detect choices in bottom zone of rest_lines
    # Group rest_lines into visual horizontal rows (y tolerance 14px)
    rows: list[list[dict[str, Any]]] = []
    for ln in rest_lines:
        if not rows or abs(ln["y"] - rows[-1][0]["y"]) > 14:
            rows.append([ln])
        else:
            rows[-1].append(ln)
    for r in rows:
        r.sort(key=lambda t: t["x"])

    # Detect choices in bottom zone of rest_lines
    # Also check exact "(가) (나) (다) (라) (마)" timeline question pattern
    if "연표에서" in stem:
        # In 한능검, all timeline questions use ① (가) ② (나) ③ (다) ④ (라) ⑤ (마)
        # Strip the bottom choice row (y > img_h * 0.78) from stimulus
        stim_rows_tl = [r for r in rows if r[0]["y"] < img_h - 90]
        return {
            "stem": stem,
            "stimulus": fix_inline_boxed_tags("\n".join(" ".join(x["text"] for x in r) for r in stim_rows_tl)),
            "choices": [
                {"index": 1, "text": "(가)"},
                {"index": 2, "text": "(나)"},
                {"index": 3, "text": "(다)"},
                {"index": 4, "text": "(라)"},
                {"index": 5, "text": "(마)"},
            ],
            "questionType": "map-or-label-choices",
            "hasVisualMaterial": True,
        }

    # Strategy A: Check multi-column short choice rows at the very bottom (2 rows: 3+2 or 2+3 or 2+2+1)
    # e.g., Row -2 has 3 segments, Row -1 has 2 segments (total 5!)
    # or Row -3 (2), Row -2 (2), Row -1 (1) (total 5!)
    multi_choices: list[str] | None = None
    multi_start_row_idx: int | None = None

    for take_rows in (1, 2, 3):
        if len(rows) < take_rows:
            continue
        tail = rows[-take_rows:]
        # All tail rows must be in the lower half of the question and compactly spaced
        if tail[0][0]["y"] < max(stem_bottom + 40, img_h * 0.48):
            continue
        segs_per_row = [_split_row_into_multicolumn_choices(r) for r in tail]
        counts = [len(s) for s in segs_per_row]
        if sum(counts) == 5 and max(counts) >= 2:
            # Verify vertical spacing between tail rows is reasonable (<= 85px)
            ys = [r[0]["y"] for r in tail]
            if all(ys[i + 1] - ys[i] <= 90 for i in range(len(ys) - 1)):
                # Verify left-most segment starts near choice margin (x <= 105)
                if all(s[0][0] <= 115 for s in segs_per_row):
                    flat = [seg[1] for s in segs_per_row for seg in s]
                    # Check at least 3 of 5 look like real choices (start with marker or short combo like ㄱ, ㄴ)
                    marker_like = sum(1 for t in flat if _is_ocr_choice_start_token(t))
                    if marker_like >= 2 or all(len(t) <= 35 for t in flat):
                        multi_choices = [_strip_ocr_choice_prefix(t) for t in flat]
                        multi_start_row_idx = len(rows) - take_rows
                        break

    # Strategy B: Single-column 5 stacked choices at bottom (x in [35..98], h in [22..36])
    single_choices: list[str] | None = None
    single_start_row_idx: int | None = None

    if multi_choices is None and len(rows) >= 5:
        # Walk backward from the bottom row, collecting choice-zone rows
        # A choice starts at x in [36..95] and sits in the bottom half (or after stimulus)
        # Wrapped continuation lines have x in [75..100] and dy <= 43 from previous line
        # Choice starts have dy in [42..72] from previous choice start (or start with circle marker)
        cand_indices = []
        for r_idx in range(len(rows) - 1, -1, -1):
            r = rows[r_idx]
            # Merge row text
            x0 = r[0]["x"]
            y0 = r[0]["y"]
            h0 = max(x["h"] for x in r)
            # Stop if we hit clearly outside choice left margin or too high
            if len(cand_indices) >= 5:
                # Check if next row above is part of choice 1? Usually no, we track choice starts.
                break
            if x0 < 32 or x0 > 102 or h0 < 20 or h0 > 40:
                if cand_indices:
                    break
                continue
            # Check gap from previous collected row below
            if cand_indices:
                below_y = rows[cand_indices[-1]][0]["y"]
                if below_y - y0 > 125:
                    break
            cand_indices.append(r_idx)

        # Actually, better forward/backward grouping allowing multi-line choices (up to 10 rows for 5 choices)
        tail_zone = []
        for r_idx in range(len(rows) - 1, -1, -1):
            r = rows[r_idx]
            x0 = r[0]["x"]
            y0 = r[0]["y"]
            h0 = max(x["h"] for x in r)
            if y0 < stem_bottom + 20:
                break
            if not (34 <= x0 <= 105 and 19 <= h0 <= 40):
                if tail_zone:
                    break
                continue
            if tail_zone:
                below_y = rows[tail_zone[-1]][0]["y"]
                if below_y - y0 > 78:
                    break
            tail_zone.append(r_idx)
            if len(tail_zone) >= 12:
                break

        tail_zone.reverse()
        if len(tail_zone) >= 5:
            # Group tail_zone rows into choices:
            # Rule: a row starts a new choice if:
            #   - x0 <= 66 (left circle column ~47-48), OR
            #   - starts with a circle marker, OR
            #   - dy from previous row >= 44 (in 한능검, choice-to-choice gap is ~50px while line-wrap gap is ~34-40px!)
            # Try from the bottom to find the exact 5 choice groups!
            groups: list[list[int]] = []
            for r_idx in tail_zone:
                r = rows[r_idx]
                x0 = r[0]["x"]
                y0 = r[0]["y"]
                txt = " ".join(x["text"] for x in r)
                is_new = False
                if not groups:
                    is_new = True
                else:
                    prev_y = rows[groups[-1][-1]][0]["y"]
                    dy = y0 - prev_y
                    if x0 <= 66 or _is_ocr_choice_start_token(txt) or dy >= 44:
                        is_new = True
                if is_new:
                    groups.append([r_idx])
                else:
                    groups[-1].append(r_idx)

            if len(groups) >= 5:
                # Take the bottom-most 5 groups!
                top5 = groups[-5:]
                # Sanity check: top5[0] should be in lower ~65% of image (unless very short stimulus)
                single_choices = [
                    _strip_ocr_choice_prefix(" ".join(" ".join(x["text"] for x in rows[ri]) for ri in grp))
                    for grp in top5
                ]
                single_start_row_idx = top5[0][0]

    # Decide final choices & stimulus
    if multi_choices is not None:
        choices = [{"index": i + 1, "text": t} for i, t in enumerate(multi_choices)]
        stim_rows = rows[:multi_start_row_idx]
        qtype = "text-choices"
        if all(re.fullmatch(r"\(?[가-마A-Ea-e]\)?", c["text"]) for c in choices):
            qtype = "map-or-label-choices"
    elif single_choices is not None:
        choices = [{"index": i + 1, "text": t} for i, t in enumerate(single_choices)]
        stim_rows = rows[:single_start_row_idx]
        qtype = "text-choices"
    else:
        # Check if image-choice question!
        stem_is_visual = bool(
            re.search(
                r"(문화유산|국가유산|문화재|유물|작품|건축물|불상|석탑|탑|도자기|그림|지도|포스터|사진|유적|동상|비석|화폐|우표)",
                stem,
            )
        )
        if vis["hasColorOrPhotoInLower"] or (stem_is_visual and len(rows) < 12):
            choices = [{"index": i, "text": "", "isImage": True} for i in range(1, 6)]
            # Keep stimulus rows only from upper ~56% (above the photo choice grid)
            stim_rows = [r for r in rows if r[0]["y"] < img_h * 0.54]
            qtype = "image-choices"
        else:
            choices = [{"index": i, "text": ""} for i in range(1, 6)]
            stim_rows = rows
            qtype = "needs-review"

    stimulus = fix_inline_boxed_tags(
        "\n".join(" ".join(x["text"] for x in r) for r in stim_rows)
    )

    return {
        "stem": stem,
        "stimulus": stimulus,
        "choices": choices,
        "questionType": qtype,
        "hasVisualMaterial": bool(vis["hasVisualMaterial"] or qtype in ("image-choices", "map-or-label-choices")),
    }


def extract_ocr_exam(exam_meta: dict[str, Any], ocr_cache: dict[str, Any]) -> dict[str, Any]:
    eid = exam_meta["id"]

    shared_out = []
    for sp in exam_meta.get("sharedPassages", []):
        cache_key = f"{eid}_{sp['id']}"
        entry = ocr_cache.get(cache_key, {})
        lines = sorted(entry.get("lines", []), key=lambda t: (t["y"], t["x"]))
        sp_text = fix_inline_boxed_tags("\n".join(clean_text(ln["text"]) for ln in lines if clean_text(ln["text"])))
        shared_out.append(
            {
                "id": sp["id"],
                "questions": sp["questions"],
                "page": sp["page"],
                "column": sp["column"],
                "image": sp["image"],
                "text": sp_text,
            }
        )

    questions_out = []
    for q in exam_meta["questions"]:
        qid = q["id"]
        entry = ocr_cache.get(qid, {})
        vis = detect_visual_regions(DATA_DIR / q["image"])
        parsed = _parse_ocr_question(q["number"], entry, q["width"], q["height"], vis)

        questions_out.append(
            {
                "id": qid,
                "examId": eid,
                "number": q["number"],
                "points": q["points"],
                "answer": q["answer"],
                "acceptedAnswers": q["acceptedAnswers"],
                "specialRuling": q.get("specialRuling"),
                "rulingNote": q.get("rulingNote"),
                "sharedPassageId": q.get("sharedPassageId"),
                "image": q["image"],
                "source": "winrt-ocr",
                "questionType": parsed["questionType"],
                "hasVisualMaterial": parsed["hasVisualMaterial"],
                "stem": parsed["stem"],
                "stimulus": parsed["stimulus"],
                "choices": parsed["choices"],
            }
        )

    return {
        "id": eid,
        "title": exam_meta["title"],
        "shortTitle": exam_meta["shortTitle"],
        "extractionMode": "winrt-ocr",
        "totalQuestions": len(questions_out),
        "sharedPassages": shared_out,
        "questions": questions_out,
    }


# ============================================================================
# MAIN RUNNER + AUDIT
# ============================================================================
def main() -> None:
    TEXT_DIR.mkdir(parents=True, exist_ok=True)
    ocr_cache = json.loads(OCR_CACHE_PATH.read_text(encoding="utf-8"))

    all_exams = []
    all_questions = []
    all_shared = []
    image_choice_items = []
    map_label_items = []
    needs_review_items = []
    empty_stem_items = []

    reuse_pdf = "--reuse-pdf" in sys.argv
    for exam_path in sorted(EXAMS_DIR.glob("exam-*.json")):
        meta = json.loads(exam_path.read_text(encoding="utf-8"))
        eid = meta["id"]
        out_path = TEXT_DIR / f"exam-{eid}.json"
        if meta["extractionMode"] == "text-layer":
            if reuse_pdf and out_path.exists():
                ex_data = json.loads(out_path.read_text(encoding="utf-8"))
            else:
                ex_data = extract_text_layer_exam(meta)
        else:
            ex_data = extract_ocr_exam(meta, ocr_cache)

        out_path.write_text(json.dumps(ex_data, ensure_ascii=False, indent=2), encoding="utf-8")
        all_exams.append(ex_data)

        for sp in ex_data["sharedPassages"]:
            all_shared.append({"examId": eid, **sp})

        for q in ex_data["questions"]:
            all_questions.append(q)
            if not q["stem"]:
                empty_stem_items.append(q["id"])
            if q["questionType"] == "image-choices":
                image_choice_items.append(
                    {
                        "id": q["id"],
                        "examId": q["examId"],
                        "number": q["number"],
                        "answer": q["answer"],
                        "points": q["points"],
                        "source": q["source"],
                        "stem": q["stem"],
                        "stimulus": q["stimulus"],
                        "image": q["image"],
                        "choices": q["choices"],
                    }
                )
            elif q["questionType"] == "map-or-label-choices":
                map_label_items.append(
                    {
                        "id": q["id"],
                        "examId": q["examId"],
                        "number": q["number"],
                        "answer": q["answer"],
                        "stem": q["stem"],
                        "image": q["image"],
                    }
                )
            elif q["questionType"] != "text-choices" or any(not c["text"] for c in q["choices"]):
                needs_review_items.append(
                    {
                        "id": q["id"],
                        "source": q["source"],
                        "questionType": q["questionType"],
                        "stem": q["stem"][:60],
                        "choiceLens": [len(c["text"]) for c in q["choices"]],
                    }
                )

        tc = sum(1 for q in ex_data["questions"] if q["questionType"] == "text-choices")
        ic = sum(1 for q in ex_data["questions"] if q["questionType"] == "image-choices")
        mc = sum(1 for q in ex_data["questions"] if q["questionType"] == "map-or-label-choices")
        nr = sum(1 for q in ex_data["questions"] if q["questionType"] not in ("text-choices", "image-choices", "map-or-label-choices"))
        print(f"제{eid}회 ({ex_data['extractionMode']:9s}): text={tc:2d}, image-choice={ic:2d}, map/label={mc:2d}, other={nr:2d}")

    # Save combined datasets
    (TEXT_DIR / "all-questions.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "totalExams": len(all_exams),
                "totalQuestions": len(all_questions),
                "totalSharedPassages": len(all_shared),
                "sharedPassages": all_shared,
                "questions": all_questions,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    (TEXT_DIR / "visual_items.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "imageChoiceCount": len(image_choice_items),
                "mapOrLabelChoiceCount": len(map_label_items),
                "imageChoiceQuestions": image_choice_items,
                "mapOrLabelChoiceQuestions": map_label_items,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    audit = {
        "totalExams": len(all_exams),
        "totalQuestions": len(all_questions),
        "totalSharedPassages": len(all_shared),
        "byType": {
            "text-choices": sum(1 for q in all_questions if q["questionType"] == "text-choices"),
            "image-choices": len(image_choice_items),
            "map-or-label-choices": len(map_label_items),
            "needs-review": len(needs_review_items),
        },
        "hasVisualMaterialCount": sum(1 for q in all_questions if q["hasVisualMaterial"]),
        "emptyStemIds": empty_stem_items,
        "needsReviewItems": needs_review_items,
    }
    (TEXT_DIR / "audit-report.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n=== SUMMARY AUDIT ===")
    print(json.dumps(audit["byType"], ensure_ascii=False))
    print(f"Empty stems: {len(empty_stem_items)} {empty_stem_items}")
    print(f"Needs review / partial empty choices: {len(needs_review_items)}")
    for item in needs_review_items[:30]:
        print("  REVIEW:", item)


if __name__ == "__main__":
    main()
