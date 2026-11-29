"""Extract clean individual WebP photos for all canonical Korean History artifacts.

Covers:
- All 83 unique canonical artifacts appearing across the 45 image-choice questions (61st-81st)
- 14 major standalone cultural heritage/artifact photos from the 16 non-image-choice artifact questions
Total: 97 unique artifacts/heritage items covering all 61 special-artifact questions.
"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
ASSETS = BASE / "data/assets"
OUT_DIR = BASE / "data/artifacts"
SCRATCH_SHEETS = Path(r"C:\Users\USER\.gemini\antigravity\brain\148f8ddf-b25e-450c-b039-785ba73f5544\scratch\sheets")

ALIAS = {
    "(가) 백자 달항아리": "백자 달항아리",
    "(나) 청자 오리 모양 연적(순청자)": "청자 오리 모양 연적",
    "(다) 가지무늬 토기(채문 토기 - 분청사기 오연결)": "가지무늬 토기",
    "(라) 백자 청화 매죽문 항아리(청화백자)": "백자 청화 매죽문 항아리",
    "(마) 청자 상감운학문 매병(상감청자)": "청자 상감운학문 매병",
    "논산 관촉사 석조 미륵보살 입상(은진미륵)": "논산 관촉사 석조 미륵보살 입상",
    "청자 어룡 모양 주전자(고려 상형청자)": "청자 어룡 모양 주전자",
    "경주 천마총 금관(신라 금관)": "경주 천마총 금관",
    "경주 호우총 청동 그릇(호우명 그릇)": "경주 호우총 청동 그릇",
    "경주 불국사 삼층석탑(석가탑)": "경주 불국사 삼층석탑(석가탑)",
}

PDF_EXAMS = {"62", "70", "71", "72", "75", "76", "77", "80", "81"}

# Explicit manual overrides (qid, choice_index) -> normalized (x1, y1, x2, y2) in [0..1]
MANUAL_CHOICE_BOXES: dict[tuple[str, int], tuple[float, float, float, float]] = {
    ("61-28", 3): (0.098, 0.682, 0.367, 0.825),
}

# Extra standalone artifacts from the 16 non-image-choice special-artifact questions
# Format: (canon_name, qid, norm_box (x1, y1, x2, y2))
EXTRA_ARTIFACTS: list[tuple[str, str, tuple[float, float, float, float]]] = [
    ("경주 감은사지 동 삼층석탑", "72-10", (0.390, 0.200, 0.654, 0.538)),
    ("화순 쌍봉사 철감선사탑", "72-10", (0.671, 0.200, 0.936, 0.538)),
    ("동궐도", "80-24", (0.048, 0.312, 0.695, 0.630)),
    ("덕수궁 돈덕전", "70-31", (0.095, 0.382, 0.422, 0.538)),
    ("수원 화성", "62-27", (0.072, 0.415, 0.928, 0.640)),
    ("조선왕조실록", "73-19", (0.088, 0.305, 0.335, 0.420)),
    ("백운화상초록불조직지심체요절", "73-19", (0.370, 0.305, 0.618, 0.420)),
    ("조선왕조의궤", "73-19", (0.652, 0.305, 0.900, 0.420)),
    ("동의보감", "73-19", (0.212, 0.505, 0.456, 0.616)),
    ("일성록", "73-19", (0.506, 0.505, 0.750, 0.616)),
    ("합천 해인사 장경판전", "70-22", (0.760, 0.620, 0.914, 0.706)),
    ("발해 연꽃무늬 수막새", "66-08", (0.165, 0.452, 0.452, 0.620)),
    ("처용무", "71-30", (0.215, 0.148, 0.785, 0.318)),
]


def is_ink_mask(arr: np.ndarray, thresh: int = 244) -> np.ndarray:
    """Return boolean mask where pixel is non-white ink/photo."""
    return (arr[:, :, 0] < thresh) | (arr[:, :, 1] < thresh) | (arr[:, :, 2] < thresh)


def find_runs(active: np.ndarray, min_len: int = 1, merge_gap: int = 0) -> list[tuple[int, int]]:
    runs: list[tuple[int, int]] = []
    n = len(active)
    i = 0
    while i < n:
        if active[i]:
            j = i
            while j < n and active[j]:
                j += 1
            if runs and i - runs[-1][1] <= merge_gap:
                runs[-1] = (runs[-1][0], j)
            elif j - i >= min_len:
                runs.append((i, j))
            i = j
        else:
            i += 1
    return runs


def detect_choice_boxes(img: Image.Image) -> list[tuple[int, int, int, int]] | None:
    """Detect the 5 individual choice photo bounding boxes (x1, y1, x2, y2) in a question image."""
    arr = np.array(img.convert("RGB"))
    H, W, _ = arr.shape
    ink = is_ink_mask(arr, 242)

    row_counts = ink.sum(axis=1)
    row_active = row_counts >= 5

    chosen_cells: list[tuple[int, int, int, int]] = []
    # Try multiple (vertical merge_gap, horizontal merge_gap) combinations to handle tight layouts
    for v_gap in (18, 12, 8, 5):
        bands = find_runs(row_active, min_len=25, merge_gap=v_gap)
        tall_bands = [b for b in bands if (b[1] - b[0]) >= 55]
        if len(tall_bands) < 2:
            continue
        for h_gap in (34, 24, 16, 10):
            def split_band(y1: int, y2: int) -> list[tuple[int, int, int, int]]:
                sub = ink[y1:y2, :]
                col_runs = find_runs(sub.sum(axis=0) >= 3, min_len=35, merge_gap=h_gap)
                # Filter out standalone small ①~⑤ circles (w <= 38) that didn't merge with a photo
                cells = []
                for x1, x2 in col_runs:
                    if x2 - x1 < 55:
                        continue
                    cells.append((x1, y1, x2, y2))
                return cells

            if len(tall_bands) >= 3:
                c3 = [split_band(*b) for b in tall_bands[-3:]]
                if [len(c) for c in c3] == [2, 2, 1]:
                    chosen_cells = c3[0] + c3[1] + c3[2]
                    break
            if len(tall_bands) >= 2:
                c2 = [split_band(*b) for b in tall_bands[-2:]]
                if [len(c) for c in c2] == [3, 2]:
                    chosen_cells = c2[0] + c2[1]
                    break
        if chosen_cells:
            break

    if len(chosen_cells) != 5:
        return None

    # Clean each cell: strip left/right ①~⑤ circle, top "(가)" label, and bottom caption text!
    cleaned: list[tuple[int, int, int, int]] = []
    for x1, y1, x2, y2 in chosen_cells:
        sub = ink[y1:y2, x1:x2]

        # 1. Strip left or right stray ①~⑤ circle: horizontal runs with small merge_gap=5
        col_active = sub.sum(axis=0) >= 2
        x_runs = find_runs(col_active, min_len=8, merge_gap=5)
        # Drop small circle run at left edge
        while len(x_runs) >= 2:
            r0 = x_runs[0]
            rw = r0[1] - r0[0]
            rows0 = np.where(sub[:, r0[0]:r0[1]].sum(axis=1) > 0)[0]
            rh = (int(rows0[-1]) - int(rows0[0]) + 1) if len(rows0) else 0
            if rw <= 38 and rh <= 38:
                x_runs.pop(0)
            else:
                break
        # Drop small circle run at right edge (e.g. ② leaked into c1)
        while len(x_runs) >= 2:
            rl = x_runs[-1]
            rw = rl[1] - rl[0]
            rowsl = np.where(sub[:, rl[0]:rl[1]].sum(axis=1) > 0)[0]
            rh = (int(rowsl[-1]) - int(rowsl[0]) + 1) if len(rowsl) else 0
            if rw <= 38 and rh <= 38:
                x_runs.pop(-1)
            else:
                break

        if x_runs:
            nx1 = x1 + x_runs[0][0]
            nx2 = x1 + x_runs[-1][1]
        else:
            nx1, nx2 = x1, x2

        # 2. Strip top/bottom text labels inside [nx1:nx2]
        sub2 = ink[y1:y2, nx1:nx2]
        row_active2 = sub2.sum(axis=1) >= 3
        y_runs = find_runs(row_active2, min_len=6, merge_gap=7)
        if len(y_runs) >= 2:
            # Keep the tallest vertical run (the actual photo!), ignoring short text bands (<35px)
            # separated by gap >= 7px from the main photo
            best_yr = max(y_runs, key=lambda r: r[1] - r[0])
            # Merge any nearby run that's very close or part of a cutout object (e.g. crown/pedestal)
            # Only exclude runs that look like thin text lines (height <= 32px) at top or bottom
            kept = []
            for r in y_runs:
                rh = r[1] - r[0]
                if r == best_yr:
                    kept.append(r)
                elif rh > 36:
                    kept.append(r)
                else:
                    # Check if this thin band is grayscale text vs colored photo part
                    band_rgb = arr[y1 + r[0]:y1 + r[1], nx1:nx2]
                    band_ink = sub2[r[0]:r[1], :]
                    if band_ink.sum() > 0:
                        px = band_rgb[band_ink]
                        sat = (px.max(axis=1) - px.min(axis=1)).mean()
                        # Text is low saturation (<20) and thin; drop it!
                        if sat >= 25:
                            kept.append(r)
            ny1 = y1 + min(r[0] for r in kept)
            ny2 = y1 + max(r[1] for r in kept)
        elif len(y_runs) == 1:
            ny1 = y1 + y_runs[0][0]
            ny2 = y1 + y_runs[0][1]
        else:
            ny1, ny2 = y1, y2

        # Re-tighten x within [ny1:ny2]
        sub3 = ink[ny1:ny2, nx1:nx2]
        xs = np.where(sub3.sum(axis=0) > 0)[0]
        if len(xs):
            nx2 = nx1 + int(xs[-1]) + 1
            nx1 = nx1 + int(xs[0])

        cleaned.append((nx1, ny1, nx2, ny2))

    return cleaned


def crop_with_pad(img: Image.Image, box: tuple[int, int, int, int], pad: int = 8) -> Image.Image:
    W, H = img.size
    x1, y1, x2, y2 = box
    x1 = max(0, x1)
    y1 = max(0, y1)
    x2 = min(W, x2)
    y2 = min(H, y2)
    crop = img.crop((x1, y1, x2, y2)).convert("RGB")
    if pad > 0:
        out = Image.new("RGB", (crop.width + pad * 2, crop.height + pad * 2), (255, 255, 255))
        out.paste(crop, (pad, pad))
        return out
    return crop


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old_f in OUT_DIR.glob("*.webp"):
        old_f.unlink()
    SCRATCH_SHEETS.mkdir(parents=True, exist_ok=True)

    vi = json.loads((BASE / "data/text/visual_items.json").read_text(encoding="utf-8"))

    groups: dict[str, list[tuple[str, int, bool, str]]] = defaultdict(list)
    for item in vi["imageChoiceQuestions"]:
        qid = item["id"]
        ex = qid.split("-")[0]
        for ch in item["choices"]:
            canon = ALIAS.get(ch["artifactLabel"], ch["artifactLabel"])
            groups[canon].append((qid, ch["index"], ex in PDF_EXAMS, ch["era"]))

    # Cache detected boxes per question
    box_cache: dict[str, list[tuple[int, int, int, int]] | None] = {}
    img_cache: dict[str, Image.Image] = {}

    def get_img(qid: str) -> Image.Image:
        if qid not in img_cache:
            ex, num = qid.split("-")
            img_cache[qid] = Image.open(ASSETS / ex / f"q{num}.webp").convert("RGB")
        return img_cache[qid]

    def get_boxes(qid: str) -> list[tuple[int, int, int, int]] | None:
        if qid not in box_cache:
            box_cache[qid] = detect_choice_boxes(get_img(qid))
        return box_cache[qid]

    manifest_rows: list[dict[str, Any]] = []
    failed: list[str] = []

    # Sort canonical image-choice artifacts by frequency desc, then name
    sorted_groups = sorted(groups.items(), key=lambda x: (-len(x[1]), x[0]))

    idx = 0
    for canon, occs in sorted_groups:
        idx += 1
        art_id = f"art-{idx:03d}"
        # Prefer PDF exam, newest exam, and working auto-detection
        occs_sorted = sorted(occs, key=lambda x: (not x[2], -int(x[0].split("-")[0]), x[1]))

        picked = None
        crop_img = None
        for qid, cidx, is_pdf, era in occs_sorted:
            im = get_img(qid)
            if (qid, cidx) in MANUAL_CHOICE_BOXES:
                nx1, ny1, nx2, ny2 = MANUAL_CHOICE_BOXES[(qid, cidx)]
                box = (int(nx1 * im.width), int(ny1 * im.height), int(nx2 * im.width), int(ny2 * im.height))
                crop_img = crop_with_pad(im, box, pad=6)
                picked = (qid, cidx)
                break
            boxes = get_boxes(qid)
            if boxes is not None:
                crop_img = crop_with_pad(im, boxes[cidx - 1], pad=6)
                picked = (qid, cidx)
                break

        if crop_img is None:
            failed.append(f"{art_id} {canon} (candidates: {[(o[0], o[1]) for o in occs_sorted]})")
            continue

        out_path = OUT_DIR / f"{art_id}.webp"
        crop_img.save(out_path, "WEBP", quality=90, method=6)
        manifest_rows.append({
            "id": art_id,
            "name": canon,
            "sourceQid": picked[0],
            "sourceChoice": picked[1],
            "image": f"artifacts/{art_id}.webp",
            "width": crop_img.width,
            "height": crop_img.height,
            "questions": sorted({o[0] for o in occs}, key=lambda s: (-int(s.split("-")[0]), int(s.split("-")[1]))),
            "appearanceCount": len({o[0] for o in occs}),
        })

    # Extract the 14 extra standalone artifacts
    for canon, qid, nbox in EXTRA_ARTIFACTS:
        idx += 1
        art_id = f"art-{idx:03d}"
        im = get_img(qid)
        nx1, ny1, nx2, ny2 = nbox
        box = (int(nx1 * im.width), int(ny1 * im.height), int(nx2 * im.width), int(ny2 * im.height))
        crop_img = crop_with_pad(im, box, pad=6)
        out_path = OUT_DIR / f"{art_id}.webp"
        crop_img.save(out_path, "WEBP", quality=90, method=6)
        extra_qs = [qid]
        if canon == "백운화상초록불조직지심체요절":
            extra_qs = ["73-19", "68-17"]
        elif canon == "조선왕조의궤":
            extra_qs = ["73-19", "62-48"]
        manifest_rows.append({
            "id": art_id,
            "name": canon,
            "sourceQid": qid,
            "sourceChoice": 0,
            "image": f"artifacts/{art_id}.webp",
            "width": crop_img.width,
            "height": crop_img.height,
            "questions": extra_qs,
            "appearanceCount": len(extra_qs),
        })

    (SCRATCH_SHEETS / "extracted_manifest.json").write_text(
        json.dumps(manifest_rows, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Extracted {len(manifest_rows)} artifacts. Failed: {len(failed)}")
    for f in failed:
        print("  FAIL:", f)

    # Build 3 visual audit contact sheets (35 items per sheet)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 13)
    except Exception:
        font = ImageFont.load_default()

    per_sheet = 35
    cols = 5
    cw, ch = 260, 250
    for s_idx in range(0, len(manifest_rows), per_sheet):
        chunk = manifest_rows[s_idx:s_idx + per_sheet]
        rows = (len(chunk) + cols - 1) // cols
        canvas = Image.new("RGB", (cols * cw, rows * ch), (238, 240, 236))
        draw = ImageDraw.Draw(canvas)
        for i, row in enumerate(chunk):
            r, c = divmod(i, cols)
            x0, y0 = c * cw, r * ch
            draw.rectangle([x0 + 4, y0 + 4, x0 + cw - 4, y0 + ch - 4], fill=(255, 255, 255), outline=(200, 205, 198))
            im = Image.open(BASE / "data" / row["image"]).convert("RGB")
            im.thumbnail((cw - 24, ch - 58))
            px = x0 + (cw - im.width) // 2
            py = y0 + 46 + (ch - 56 - im.height) // 2
            canvas.paste(im, (px, py))
            src_lbl = f"{row['sourceQid']} c{row['sourceChoice']}" if row["sourceChoice"] else f"{row['sourceQid']} box"
            draw.text((x0 + 10, y0 + 8), f"{row['id']} ({src_lbl})", fill=(15, 90, 55), font=font)
            name_short = row["name"][:18]
            draw.text((x0 + 10, y0 + 25), name_short, fill=(30, 30, 30), font=font)
        sheet_path = SCRATCH_SHEETS / f"audit_sheet_{s_idx // per_sheet + 1}.jpg"
        canvas.save(sheet_path, quality=88)
        print("Saved sheet:", sheet_path)


if __name__ == "__main__":
    main()
