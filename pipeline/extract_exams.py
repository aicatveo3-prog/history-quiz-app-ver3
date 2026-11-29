"""Adaptive extraction & WebP cropping pipeline for Korean History Proficiency Test (61st-81st).

Clean-room dual-strategy extractor:
1. Per-page geometric detection using the center vertical divider line (automatically handles
   both 748x1091 and 728x1031 page formats AND odd/even binding margin shifts in 61st-68th).
2. Dual question heading locator:
   - Text-layer PDFs: exact PyMuPDF word bounding boxes (height + column-edge filtering) + rawText extraction.
   - Scan/outline PDFs: parallel Tesseract TSV OCR + enlarged number-strip fallback + DP monotonic
     sequence alignment (1..50).
3. Shared passage detector ([NN~MM]): detects shared passages both via text/OCR markers and via
   ink-above-first-heading geometric check, cropping each shared passage cleanly into its own WebP
   and linking it to all member questions.
4. Outputs framework-neutral JSON DB (data/manifest.json, data/exams/exam-XX.json) and crisp WebP images.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pymupdf
from PIL import Image

from parse_answers import BASE_DIR, PDF_DIR, discover_exam_ids, find_exam_pdf, parse_answer_pdf

DATA_DIR = BASE_DIR / "data"
EXAMS_DIR = DATA_DIR / "exams"
ASSETS_DIR = DATA_DIR / "assets"
TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")

DPI = 180
SCALE = DPI / 72.0  # 2.5 px per PDF pt
WEBP_QUALITY = 88


@dataclass
class PageGeom:
    page_num: int  # 1-based
    width: int
    height: int
    pt_width: float
    pt_height: float
    center_x: int
    body_top: int
    body_bot: int
    left_x0: int
    left_x1: int
    right_x0: int
    right_x1: int

    def col_bounds(self, side: str) -> tuple[int, int]:
        return (self.left_x0, self.left_x1) if side == "L" else (self.right_x0, self.right_x1)


def detect_page_geometry(page_num: int, rgb: np.ndarray, pt_w: float, pt_h: float) -> PageGeom:
    """Detect exact center vertical divider and column content bounds from a rendered page."""
    gray = rgb.mean(axis=2)
    dark = gray < 210
    H, W = dark.shape

    # Locate center vertical divider line in [45%..55%] of page width
    mx0, mx1 = int(W * 0.45), int(W * 0.55)
    col_sums = dark[int(H * 0.20) : int(H * 0.85), mx0:mx1].sum(axis=0)
    center_x = mx0 + int(np.argmax(col_sums))

    # Trace center divider line upward and downward from vertical midpoint
    mid_y = int(H * 0.50)
    band = dark[:, max(0, center_x - 2) : min(W, center_x + 3)].any(axis=1)

    y_top = mid_y
    for y in range(mid_y, 0, -1):
        if band[y]:
            y_top = y
        elif y_top - y > int(10 * SCALE):
            break

    y_bot = mid_y
    for y in range(mid_y, H):
        if band[y]:
            y_bot = y
        elif y - y_bot > int(10 * SCALE):
            break

    body_top = y_top + int(5 * SCALE)
    body_bot = min(H - int(15 * SCALE), y_bot + int(8 * SCALE))

    # Symmetric column bounds across all 21 exams (~321.5pt ink width from center divider).
    # Setting outer margin to 329pt and inner gap to 3.5pt puts heading left ink cleanly at ~18px on BOTH L and R.
    outer_w = int(329 * SCALE)
    gap = int(3.5 * SCALE)

    left_x0 = max(0, center_x - outer_w)
    left_x1 = max(left_x0 + 10, center_x - gap)
    right_x0 = min(W - 10, center_x + gap)
    right_x1 = min(W, center_x + outer_w)

    return PageGeom(
        page_num=page_num,
        width=W,
        height=H,
        pt_width=pt_w,
        pt_height=pt_h,
        center_x=center_x,
        body_top=body_top,
        body_bot=body_bot,
        left_x0=left_x0,
        left_x1=left_x1,
        right_x0=right_x0,
        right_x1=right_x1,
    )


def render_exam_pages(pdf_path: Path) -> tuple[list[np.ndarray], list[PageGeom], bool]:
    """Render all 12 pages to RGB arrays, measure geometry, and determine if PDF has text layer."""
    doc = pymupdf.open(pdf_path)
    if len(doc) != 12:
        raise AssertionError(f"Expected 12 pages in {pdf_path.name}, got {len(doc)}")

    text_len = len(doc[0].get_text().strip()) + len(doc[1].get_text().strip())
    has_text_layer = text_len > 500

    pages_rgb: list[np.ndarray] = []
    geoms: list[PageGeom] = []
    for idx in range(len(doc)):
        page = doc[idx]
        pix = page.get_pixmap(dpi=DPI, alpha=False)
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()
        geom = detect_page_geometry(idx + 1, arr, float(page.rect.width), float(page.rect.height))
        pages_rgb.append(arr)
        geoms.append(geom)
    doc.close()
    return pages_rgb, geoms, has_text_layer


def locate_via_text_layer(
    pdf_path: Path, geoms: list[PageGeom]
) -> tuple[dict[tuple[int, str], list[tuple[int, int]]], list[dict[str, Any]]]:
    """Locate 1..50 question headings and [N~M] shared passage banners from PDF text layer."""
    doc = pymupdf.open(pdf_path)
    layout: dict[tuple[int, str], list[tuple[int, int]]] = {
        (p, s): [] for p in range(1, 13) for s in ("L", "R")
    }
    shared_markers: list[dict[str, Any]] = []

    for p_idx in range(12):
        p_num = p_idx + 1
        geom = geoms[p_idx]
        sx = geom.width / geom.pt_width
        sy = geom.height / geom.pt_height
        words = doc[p_idx].get_text("words")  # (x0, y0, x1, y1, word, block, line, word_no)

        # Group by line to also detect split '[47 ~ 48]' headers
        lines_by_key: dict[tuple[int, int], list[tuple]] = {}
        for w in words:
            lines_by_key.setdefault((w[5], w[6]), []).append(w)

        for w in words:
            x0, y0, x1, y1, txt = w[0], w[1], w[2], w[3], w[4]
            px0, py0 = int(round(x0 * sx)), int(round(y0 * sy))
            h_pt = y1 - y0
            if not (geom.body_top - 25 <= py0 <= geom.body_bot):
                continue

            # Determine side
            side = "L" if px0 < geom.center_x else "R"
            col_x0, _ = geom.col_bounds(side)

            # Bold question headings are ~22-26pt tall and sit right at column left margin
            m_q = re.fullmatch(r"(\d{1,2})\.", txt)
            if m_q and h_pt >= 16.0 and (px0 - col_x0) < int(32 * SCALE):
                qnum = int(m_q.group(1))
                if 1 <= qnum <= 50:
                    layout[(p_num, side)].append((qnum, py0))

        # Detect shared passage banners like [47 ~ 48] or [49~50]
        for line_words in lines_by_key.values():
            line_words.sort(key=lambda t: t[0])
            joined = " ".join(w[4] for w in line_words)
            m_sp = re.search(r"\[\s*(\d{1,2})\s*[~～\-]\s*(\d{1,2})\s*\]", joined)
            if m_sp:
                first_w = line_words[0]
                px0, py0 = int(round(first_w[0] * sx)), int(round(first_w[1] * sy))
                if not (geom.body_top - 25 <= py0 <= geom.body_bot):
                    continue
                side = "L" if px0 < geom.center_x else "R"
                col_x0, _ = geom.col_bounds(side)
                if (px0 - col_x0) < int(35 * SCALE):
                    q_start, q_end = int(m_sp.group(1)), int(m_sp.group(2))
                    if 1 <= q_start < q_end <= 50 and (q_end - q_start) <= 3:
                        shared_markers.append(
                            {
                                "page": p_num,
                                "side": side,
                                "top": py0,
                                "questions": list(range(q_start, q_end + 1)),
                                "text": joined.strip(),
                            }
                        )

    doc.close()

    # Deduplicate and sort each column
    for key in layout:
        layout[key] = sorted(set(layout[key]), key=lambda t: t[1])

    return layout, shared_markers


def _run_tesseract_tsv(
    img: Image.Image, lang: str, psm: int, tmp_dir: Path, tag: str, extra_args: list[str] | None = None
) -> list[dict[str, str]]:
    stem = tmp_dir / tag
    png_path = Path(f"{stem}.png")
    img.save(png_path)
    env = dict(os.environ, OMP_THREAD_LIMIT="1")
    cmd = [str(TESSERACT), str(png_path), str(stem), "-l", lang, "--psm", str(psm)]
    if extra_args:
        cmd.extend(extra_args)
    cmd.append("tsv")
    subprocess.run(cmd, capture_output=True, check=True, env=env)
    tsv_path = Path(f"{stem}.tsv")
    with open(tsv_path, encoding="utf-8", errors="replace") as f:
        return list(csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE))


OCR_DIGIT_MAP = str.maketrans({"S": "5", "s": "5", "O": "0", "o": "0", "I": "1", "l": "1", "B": "8", "Z": "2", "G": "6"})


def _parse_ocr_qnum(txt: str) -> int | None:
    cleaned = txt.strip().translate(OCR_DIGIT_MAP)
    m = re.fullmatch(r"(\d{1,2})[.,]?", cleaned)
    if not m:
        return None
    val = int(m.group(1))
    return val if 1 <= val <= 50 else None


def _align_candidates_to_50(candidates: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
    """Optimal subset sequence alignment between reading-order candidates and question numbers 1..50.

    Handles BOTH false-positive candidates (k > 50, skips extras) AND missing headings (k < 50).
    """
    m = len(candidates)
    if m == 0:
        return {}
    # dp[i][j] = max score using candidates[:i] matched against question numbers 1..j
    # action[i][j]: 0 = skip candidate i-1, 1 = skip question j, 2 = match candidate i-1 to question j
    dp = [[0] * 51 for _ in range(m + 1)]
    act = [[0] * 51 for _ in range(m + 1)]

    for i in range(1, m + 1):
        cand = candidates[i - 1]
        c_num = cand["num"]
        at_margin = cand["at_margin"]
        for j in range(1, 51):
            # Option 0: skip candidate i-1 (false positive)
            best = dp[i - 1][j]
            best_a = 0
            # Option 1: skip question j (missed by OCR)
            if dp[i][j - 1] > best:
                best = dp[i][j - 1]
                best_a = 1
            # Option 2: match candidate i-1 to question j
            if c_num == j:
                match_score = 100 if at_margin else 65
            else:
                match_score = 12 if at_margin else -30
            if dp[i - 1][j - 1] + match_score > best:
                best = dp[i - 1][j - 1] + match_score
                best_a = 2
            dp[i][j] = best
            act[i][j] = best_a

    # Backtrack from (m, 50)
    matched: dict[int, dict[str, Any]] = {}
    i, j = m, 50
    while i > 0 and j > 0:
        a = act[i][j]
        if a == 2:
            matched[j] = candidates[i - 1]
            i -= 1
            j -= 1
        elif a == 0:
            i -= 1
        else:
            j -= 1
    return matched


def locate_via_ocr(
    exam_id: int, pages_rgb: list[np.ndarray], geoms: list[PageGeom]
) -> tuple[dict[tuple[int, str], list[tuple[int, int]]], list[dict[str, Any]]]:
    """Locate 1..50 question headings and shared passage banners via parallel Tesseract OCR."""
    columns = [(p, s) for p in range(1, 13) for s in ("L", "R")]

    with tempfile.TemporaryDirectory(prefix=f"khpt_{exam_id}_") as tmp_str:
        tmp_dir = Path(tmp_str)

        def scan_column(col: tuple[int, str]) -> tuple[tuple[int, str], list[dict[str, Any]], list[dict[str, Any]]]:
            p_num, side = col
            geom = geoms[p_num - 1]
            x0, x1 = geom.col_bounds(side)
            y0, y1 = geom.body_top, geom.body_bot
            crop = Image.fromarray(pages_rgb[p_num - 1][y0:y1, x0:x1])
            words = _run_tesseract_tsv(crop, "kor+eng", 6, tmp_dir, f"c_{p_num:02d}_{side}")

            found_q: list[dict[str, Any]] = []
            lines: dict[tuple[str, str, str], list[dict[str, str]]] = {}
            for w in words:
                txt = (w.get("text") or "").strip()
                if not txt:
                    continue
                lkey = (w.get("block_num", ""), w.get("par_num", ""), w.get("line_num", ""))
                lines.setdefault(lkey, []).append(w)

                left = int(w["left"])
                top = int(w["top"])
                height = int(w["height"])
                m = re.fullmatch(r"(\d{1,2})[.,]", txt)
                # Real question headings sit at left ~18px (strictly < 36px at 180 DPI)
                if m and left < int(18 * SCALE) and height >= int(11 * SCALE):
                    qnum = int(m.group(1))
                    if 1 <= qnum <= 50:
                        found_q.append(
                            {
                                "col": col,
                                "y": top + y0,
                                "num": qnum,
                                "left": left,
                                "at_margin": left <= int(13 * SCALE),
                            }
                        )

            found_sp: list[dict[str, Any]] = []
            for lwords in lines.values():
                joined = " ".join((w.get("text") or "").strip() for w in lwords)
                m_sp = re.search(r"[\[\(]?\s*(\d{1,2})\s*[~～\-]\s*(\d{1,2})\s*[\]\)]", joined)
                if m_sp and ("물음" in joined or "답하" in joined or "[" in joined):
                    left = int(lwords[0]["left"])
                    top = int(lwords[0]["top"])
                    if left < int(25 * SCALE):
                        qs, qe = int(m_sp.group(1)), int(m_sp.group(2))
                        if 1 <= qs < qe <= 50 and (qe - qs) <= 3:
                            found_sp.append(
                                {
                                    "page": p_num,
                                    "side": side,
                                    "top": top + y0,
                                    "questions": list(range(qs, qe + 1)),
                                    "text": joined.strip(),
                                }
                            )
            return col, found_q, found_sp

        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(scan_column, columns))

        all_candidates: list[dict[str, Any]] = []
        shared_markers: list[dict[str, Any]] = []

        for col, found_q, found_sp in results:
            # Merge near-duplicate y positions within 30px
            dedup: list[dict[str, Any]] = []
            for item in sorted(found_q, key=lambda x: x["y"]):
                if not dedup or abs(item["y"] - dedup[-1]["y"]) > int(12 * SCALE):
                    dedup.append(item)
                elif item["at_margin"] and not dedup[-1]["at_margin"]:
                    dedup[-1] = item
            all_candidates.extend(dedup)
            shared_markers.extend(found_sp)

        aligned = _align_candidates_to_50(all_candidates)
        labelled: dict[int, tuple[tuple[int, str], int]] = {
            n: (cand["col"], cand["y"]) for n, cand in aligned.items()
        }
        tops: dict[tuple[int, str], list[int]] = {col: [] for col in columns}
        for col, y in labelled.values():
            tops[col].append(y)
        for col in columns:
            tops[col].sort()

        # Enlarged strip OCR focused strictly on left question-number margin
        strip_cache: dict[tuple[tuple[int, str], int, bool], list[tuple[int, int, int]]] = {}

        def scan_strip(col: tuple[int, str], psm: int, whitelist: bool) -> list[tuple[int, int, int]]:
            key = (col, psm, whitelist)
            if key in strip_cache:
                return strip_cache[key]
            p_num, side = col
            geom = geoms[p_num - 1]
            x0, _ = geom.col_bounds(side)
            y0, y1 = geom.body_top, geom.body_bot
            strip_w = int(34 * SCALE) if whitelist else int(58 * SCALE)
            crop = Image.fromarray(pages_rgb[p_num - 1][y0:y1, x0 : x0 + strip_w])
            big = crop.resize((crop.width * 3, crop.height * 3), Image.Resampling.LANCZOS)
            extra = ["-c", "tessedit_char_whitelist=0123456789."] if whitelist else None
            tag = f"s_{p_num:02d}_{side}_p{psm}_{'w' if whitelist else 'a'}"
            words = _run_tesseract_tsv(big, "eng", psm, tmp_dir, tag, extra_args=extra)
            hits: list[tuple[int, int, int]] = []
            for w in words:
                txt = (w.get("text") or "").strip()
                qnum = _parse_ocr_qnum(txt)
                left_px = int(w["left"]) // 3
                h_px = int(w["height"]) // 3
                if qnum is not None and left_px <= int(14 * SCALE) and h_px >= int(10 * SCALE):
                    hits.append((qnum, int(w["top"]) // 3 + y0, left_px))
            strip_cache[key] = hits
            return hits

        def scan_visual_margin(col: tuple[int, str], floor: int, ceil: int) -> list[int]:
            """Pure visual fallback: bold heading glyph clusters in the strict number margin (~12..34px)."""
            p_num, side = col
            geom = geoms[p_num - 1]
            x0, _ = geom.col_bounds(side)
            y_lo = max(geom.body_top, floor)
            y_hi = min(geom.body_bot, ceil)
            if y_hi <= y_lo + int(15 * SCALE):
                return []
            strip = pages_rgb[p_num - 1][y_lo:y_hi, x0 + int(3 * SCALE) : x0 + int(15 * SCALE)]
            row_dark = (strip.mean(axis=2) < 180).sum(axis=1) > 4
            ys: list[int] = []
            in_run = False
            start = 0
            for idx, val in enumerate(row_dark):
                if val and not in_run:
                    in_run = True
                    start = idx
                elif not val and in_run:
                    in_run = False
                    h = idx - start
                    if int(9 * SCALE) <= h <= int(24 * SCALE):
                        ys.append(y_lo + start)
            if in_run:
                h = len(row_dark) - start
                if int(9 * SCALE) <= h <= int(24 * SCALE):
                    ys.append(y_lo + start)
            return ys

        # Fill any missing question numbers by scoring candidates across ALL columns in [lo..hi]
        for n in range(1, 51):
            if n in labelled:
                continue
            before = max((k for k in labelled if k < n), default=None)
            after = min((k for k in labelled if k > n), default=None)
            lo = columns.index(labelled[before][0]) if before else 0
            hi = columns.index(labelled[after][0]) if after else len(columns) - 1

            # Collect scored candidates across ALL candidate columns before committing
            scored: list[tuple[int, tuple[int, str], int]] = []  # (score, col, y)
            for col in columns[lo : hi + 1]:
                geom = geoms[col[0] - 1]
                floor = labelled[before][1] + int(65 * SCALE) if before and labelled[before][0] == col else 0
                ceil = labelled[after][1] - int(65 * SCALE) if after and labelled[after][0] == col else 10**6

                # Pass 1: OCR strip hits
                for psm, wl in ((6, True), (11, True), (11, False), (6, False)):
                    for num_r, t, left_px in scan_strip(col, psm, whitelist=wl):
                        if floor <= t <= ceil and all(abs(t - u) > int(50 * SCALE) for u in tops[col]):
                            score = 200 if num_r == n else 50
                            if t <= geom.body_top + int(35 * SCALE):
                                score += 40  # strong preference for unclaimed top-of-column heading
                            if left_px <= int(11 * SCALE):
                                score += 20
                            scored.append((score, col, t))

                # Pass 2: Visual margin fallback hits
                for t in scan_visual_margin(col, floor, ceil):
                    if all(abs(t - u) > int(50 * SCALE) for u in tops[col]):
                        score = 80 if t <= geom.body_top + int(35 * SCALE) else 30
                        scored.append((score, col, t))

            if scored:
                scored.sort(key=lambda x: (-x[0], columns.index(x[1]), x[2]))
                _, chosen_col, chosen_t = scored[0]
                tops[chosen_col] = sorted(tops[chosen_col] + [chosen_t])
                labelled[n] = (chosen_col, chosen_t)

    layout: dict[tuple[int, str], list[tuple[int, int]]] = {col: [] for col in columns}
    for n, (col, t) in labelled.items():
        layout[col].append((n, t))
    for col in columns:
        layout[col].sort(key=lambda x: x[1])
    return layout, shared_markers


def _detect_geometric_shared_passages(
    pages_rgb: list[np.ndarray],
    geoms: list[PageGeom],
    layout: dict[tuple[int, str], list[tuple[int, int]]],
    existing_markers: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Also check every column for substantial ink above the first question heading (catches missed [N~M])."""
    markers = list(existing_markers)
    seen_keys = {(m["page"], m["side"], tuple(m["questions"])) for m in markers}

    for p_num in range(1, 13):
        geom = geoms[p_num - 1]
        rgb = pages_rgb[p_num - 1]
        for side in ("L", "R"):
            entries = layout[(p_num, side)]
            if not entries:
                continue
            first_q, first_y = entries[0]
            gap_above = first_y - geom.body_top
            if gap_above < int(90 * SCALE):
                continue

            # Check if there is substantial text/box ink between body_top and first_y - 20
            x0, x1 = geom.col_bounds(side)
            region = rgb[geom.body_top : max(geom.body_top + 1, first_y - int(8 * SCALE)), x0:x1]
            dark_mask = region.mean(axis=2) < 200
            dark_rows = np.where(dark_mask.sum(axis=1) > 15)[0]
            if len(dark_rows) >= int(25 * SCALE):
                # Check if already covered by an existing marker in this column
                already = any(
                    m["page"] == p_num and m["side"] == side and m["top"] < first_y for m in markers
                )
                if not already:
                    # Infer member questions in this column (usually 2 consecutive questions)
                    q_list = [q for q, _ in entries[:2]] if len(entries) >= 2 else [first_q, first_q + 1]
                    key = (p_num, side, tuple(q_list))
                    if key not in seen_keys:
                        top_y = geom.body_top + int(dark_rows[0])
                        markers.append(
                            {
                                "page": p_num,
                                "side": side,
                                "top": top_y,
                                "questions": q_list,
                                "text": f"[{q_list[0]}~{q_list[-1]}] (detected visually)",
                            }
                        )
                        seen_keys.add(key)
    return markers


def _trim_vertical(rgb: np.ndarray, pad_top: int = 12, pad_bot: int = 18) -> np.ndarray:
    """Trim excess top/bottom whitespace and guarantee clean white padding on top and bottom."""
    gray = rgb.mean(axis=2)
    dark_rows = np.where((gray < 235).any(axis=1))[0]
    if len(dark_rows) == 0:
        return rgb
    top_ink = int(dark_rows[0])
    bot_ink = int(dark_rows[-1]) + 1
    core = rgb[top_ink:bot_ink, :]
    w = core.shape[1]
    top_pad = np.full((pad_top, w, 3), 255, dtype=np.uint8)
    bot_pad = np.full((pad_bot, w, 3), 255, dtype=np.uint8)
    return np.vstack([top_pad, core, bot_pad])


def _safe_cutoff_above(page_rgb: np.ndarray, x0: int, x1: int, q_top: int, next_top: int) -> int:
    """Find a clean pure-white row right above next_top so tightly packed choice ⑤ is never clipped."""
    # Start right at next_top (which is top of font box or heading ink) and find whitespace above the heading ink
    lo = max(q_top + int(30 * SCALE), next_top - int(18 * SCALE))
    hi = min(page_rgb.shape[0], next_top + int(4 * SCALE))
    if hi <= lo:
        return max(q_top + 10, next_top - int(4 * SCALE))
    band = page_rgb[lo:hi, x0:x1].mean(axis=2)
    # Row is white if almost no dark pixels
    white_rows = np.where((band < 210).sum(axis=1) <= 2)[0]
    if len(white_rows) > 0:
        # Pick the lowest white row right above the next question's ink (or midpoint of the lowest white gap)
        # Find the last contiguous run of white rows before the next heading
        last_end = int(white_rows[-1])
        last_start = last_end
        while last_start > 0 and (last_start - 1) in set(white_rows.tolist()):
            last_start -= 1
        return lo + (last_start + last_end) // 2
    return max(q_top + 10, next_top - int(4 * SCALE))


def _extract_raw_text_for_box(
    doc: pymupdf.Document, page_num: int, geom: PageGeom, box_px: tuple[int, int, int, int]
) -> str:
    """Extract clean text within a pixel bounding box for text-layer PDFs."""
    x0, y0, x1, y1 = box_px
    sx = geom.pt_width / geom.width
    sy = geom.pt_height / geom.height
    clip = pymupdf.Rect(x0 * sx, y0 * sy, x1 * sx, y1 * sy)
    txt = doc[page_num - 1].get_text("text", clip=clip) or ""
    lines = [ln.rstrip() for ln in txt.splitlines()]
    return "\n".join(lines).strip()


def extract_exam(exam_id: int) -> dict[str, Any]:
    """Run full extraction for a single exam and write WebP assets + exam JSON."""
    prob_pdf = find_exam_pdf(exam_id, "문제")
    ans_data = parse_answer_pdf(exam_id)
    pages_rgb, geoms, has_text_layer = render_exam_pages(prob_pdf)
    mode = "text-layer" if has_text_layer else "ocr"

    if has_text_layer:
        layout, shared_markers = locate_via_text_layer(prob_pdf, geoms)
        # Fallback to OCR if text-layer detection didn't yield exact 1..50
        found_order = [n for p in range(1, 13) for s in ("L", "R") for n, _ in layout[(p, s)]]
        if found_order != list(range(1, 51)):
            layout, shared_markers = locate_via_ocr(exam_id, pages_rgb, geoms)
            mode = "ocr-fallback"
    else:
        layout, shared_markers = locate_via_ocr(exam_id, pages_rgb, geoms)

    found_order = [n for p in range(1, 13) for s in ("L", "R") for n, _ in layout[(p, s)]]
    if found_order != list(range(1, 51)):
        missing = sorted(set(range(1, 51)) - set(found_order))
        dupes = sorted({n for n in found_order if found_order.count(n) > 1})
        raise RuntimeError(
            f"{exam_id}회 ({mode}): question order mismatch! "
            f"count={len(found_order)}, missing={missing}, dupes={dupes}"
        )

    # Also check geometrically for any shared passage sitting above a column's first question
    shared_markers = _detect_geometric_shared_passages(pages_rgb, geoms, layout, shared_markers)

    # Prepare clean output directory for this exam
    exam_asset_dir = ASSETS_DIR / str(exam_id)
    if exam_asset_dir.exists():
        for old_f in exam_asset_dir.glob("*.webp"):
            old_f.unlink()
    exam_asset_dir.mkdir(parents=True, exist_ok=True)
    EXAMS_DIR.mkdir(parents=True, exist_ok=True)

    # Open PDF again only if text-layer is available for rawText extraction
    text_doc = pymupdf.open(prob_pdf) if has_text_layer else None

    # Build lookup of shared passage banners per column so we stop preceding question cleanly above them
    sp_by_col: dict[tuple[int, str], list[dict[str, Any]]] = {}
    for m in shared_markers:
        sp_by_col.setdefault((m["page"], m["side"]), []).append(m)
    for k in sp_by_col:
        sp_by_col[k].sort(key=lambda m: m["top"])

    shared_passages_out: list[dict[str, Any]] = []
    q_to_shared_id: dict[int, str] = {}

    # Crop shared passages first
    for (p_num, side), markers in sorted(sp_by_col.items()):
        geom = geoms[p_num - 1]
        x0, x1 = geom.col_bounds(side)
        entries = layout[(p_num, side)]
        for m in markers:
            first_member = min(m["questions"])
            # Find y of the first member question in this column
            member_ys = [y for q, y in entries if q == first_member]
            if not member_ys:
                continue
            sp_top = max(geom.body_top, m["top"] - int(6 * SCALE))
            sp_bot = member_ys[0] - int(10 * SCALE)
            if sp_bot <= sp_top + 20:
                continue
            crop_rgb = _trim_vertical(pages_rgb[p_num - 1][sp_top:sp_bot, x0:x1], pad_top=12, pad_bot=16)
            sp_id = f"shared_{m['questions'][0]:02d}_{m['questions'][-1]:02d}"
            rel_img = f"assets/{exam_id}/{sp_id}.webp"
            Image.fromarray(crop_rgb).save(DATA_DIR / rel_img, format="WEBP", quality=WEBP_QUALITY, method=4)

            sp_entry: dict[str, Any] = {
                "id": sp_id,
                "questions": m["questions"],
                "page": p_num,
                "column": side,
                "image": rel_img,
                "width": int(crop_rgb.shape[1]),
                "height": int(crop_rgb.shape[0]),
            }
            if text_doc is not None:
                sp_entry["rawText"] = _extract_raw_text_for_box(text_doc, p_num, geom, (x0, sp_top, x1, sp_bot))
            shared_passages_out.append(sp_entry)
            for qn in m["questions"]:
                q_to_shared_id[qn] = sp_id

    # Crop all 50 questions
    ans_by_num = {q["number"]: q for q in ans_data["questions"]}
    questions_out: list[dict[str, Any]] = []

    for p_num in range(1, 13):
        geom = geoms[p_num - 1]
        for side in ("L", "R"):
            entries = layout[(p_num, side)]
            x0, x1 = geom.col_bounds(side)
            col_sps = sp_by_col.get((p_num, side), [])

            for idx, (qnum, q_top) in enumerate(entries):
                top_y = max(geom.body_top, q_top - int(6 * SCALE))
                if idx + 1 < len(entries):
                    next_top = entries[idx + 1][1]
                    # If a shared passage starts between this question and the next, stop above it
                    intervening_sp = [m["top"] for m in col_sps if q_top < m["top"] < next_top]
                    cutoff = min(intervening_sp) if intervening_sp else next_top
                    bot_y = _safe_cutoff_above(pages_rgb[p_num - 1], x0, x1, q_top, cutoff)
                else:
                    bot_y = geom.body_bot

                crop_rgb = _trim_vertical(pages_rgb[p_num - 1][top_y:bot_y, x0:x1], pad_top=12, pad_bot=18)
                rel_img = f"assets/{exam_id}/q{qnum:02d}.webp"
                Image.fromarray(crop_rgb).save(DATA_DIR / rel_img, format="WEBP", quality=WEBP_QUALITY, method=4)

                a = ans_by_num[qnum]
                q_obj: dict[str, Any] = {
                    "id": f"{exam_id}-{qnum:02d}",
                    "examId": exam_id,
                    "number": qnum,
                    "answer": a["answer"],
                    "acceptedAnswers": a["acceptedAnswers"],
                    "points": a["points"],
                    "page": p_num,
                    "column": side,
                    "image": rel_img,
                    "width": int(crop_rgb.shape[1]),
                    "height": int(crop_rgb.shape[0]),
                }
                if a.get("specialRuling"):
                    q_obj["specialRuling"] = a["specialRuling"]
                    if a.get("rulingNote"):
                        q_obj["rulingNote"] = a["rulingNote"]
                if qnum in q_to_shared_id:
                    q_obj["sharedPassageId"] = q_to_shared_id[qnum]
                if text_doc is not None:
                    q_obj["rawText"] = _extract_raw_text_for_box(text_doc, p_num, geom, (x0, top_y, x1, bot_y))
                questions_out.append(q_obj)

    if text_doc is not None:
        text_doc.close()

    questions_out.sort(key=lambda q: q["number"])

    exam_json = {
        "id": exam_id,
        "title": f"제{exam_id}회 한국사능력검정시험 심화",
        "shortTitle": f"제{exam_id}회 심화",
        "sourceProblemPdf": prob_pdf.name,
        "sourceAnswerPdf": ans_data["sourcePdf"],
        "totalQuestions": 50,
        "totalPoints": ans_data["totalPoints"],
        "extractionMode": mode,
        "pageFormat": f"{round(geoms[0].pt_width)}x{round(geoms[0].pt_height)}",
        "footnotes": ans_data["footnotes"],
        "sharedPassages": shared_passages_out,
        "questions": questions_out,
    }

    out_path = EXAMS_DIR / f"exam-{exam_id}.json"
    out_path.write_text(json.dumps(exam_json, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return exam_json


def write_manifest(exam_ids: list[int]) -> dict[str, Any]:
    entries = []
    total_q = 0
    for eid in sorted(exam_ids):
        p = EXAMS_DIR / f"exam-{eid}.json"
        if not p.exists():
            continue
        data = json.loads(p.read_text(encoding="utf-8"))
        total_q += data["totalQuestions"]
        specials = [
            {"number": q["number"], "ruling": q["specialRuling"]}
            for q in data["questions"]
            if q.get("specialRuling")
        ]
        entries.append(
            {
                "id": data["id"],
                "title": data["title"],
                "shortTitle": data["shortTitle"],
                "questionCount": data["totalQuestions"],
                "totalPoints": data["totalPoints"],
                "extractionMode": data["extractionMode"],
                "pageFormat": data["pageFormat"],
                "specialRulings": specials,
                "sharedPassages": [sp["id"] for sp in data["sharedPassages"]],
                "dataFile": f"exams/exam-{eid}.json",
            }
        )

    manifest = {
        "schemaVersion": "3.0",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "imageFormat": "webp",
        "renderDpi": DPI,
        "totalExams": len(entries),
        "totalQuestions": total_q,
        "exams": entries,
    }
    (DATA_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract Korean History exams (61st-81st) into JSON + WebP.")
    parser.add_argument("exams", nargs="*", type=int, help="Specific exam IDs to extract (default: all).")
    args = parser.parse_args()

    target_ids = sorted(args.exams) if args.exams else discover_exam_ids()
    print(f"Starting extraction for {len(target_ids)} exams: {target_ids}", flush=True)

    for eid in target_ids:
        res = extract_exam(eid)
        sp_info = f" | shared={[sp['id'] for sp in res['sharedPassages']]}" if res["sharedPassages"] else ""
        spec_info = (
            f" | special={[q['number'] for q in res['questions'] if q.get('specialRuling')]}"
            if any(q.get("specialRuling") for q in res["questions"])
            else ""
        )
        print(
            f"  [{eid:2d}회] OK | mode={res['extractionMode']:10s} | fmt={res['pageFormat']} "
            f"| 50문항/{res['totalPoints']}점{sp_info}{spec_info}",
            flush=True,
        )

    manifest = write_manifest(discover_exam_ids())
    print(
        f"\nDone! Manifest written: {manifest['totalExams']} exams, {manifest['totalQuestions']} questions.",
        flush=True,
    )


if __name__ == "__main__":
    main()
