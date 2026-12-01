"""문제 사진을 벌려 해설을 끼워 넣을 위치 계산 → data/annotations/layout.js

화면(js/theory-ann.js)은 원본 사진을 바꾸지 않고, 가로 전체가 흰 줄에서 나눠 그 사이에 해설을 넣습니다.
문제마다
  cut : 자를 y 좌표들. 첫 번째 = 선지 위(여기를 벌려 지문 단서를 넣음), 나머지 = 선지 사이 · 아래 (조각 경계)
  end : 선지별 {"c1": [x, y]} — 오른쪽에 붙이는 해설의 시작점 (선지 마지막 줄의 오른쪽 끝 · 세로 가운데)

선지가 가로로 배열된 〈보기〉 · 순서 문제는 자동으로 못 찾으므로 BAND_Y 에 '선지 위 흰 줄' 근처 y 를 적습니다.

그림 선지 문제(모든 시대)는 선지 번호 동그라미 ①~⑤를 찾아, 그림 줄 아래를 벌려 그림마다 해설을 붙입니다.
  cut   : 그림 줄마다의 윗선 (첫 번째 위에 지문 단서)
  cells : {"c1": [칸 왼쪽, 칸 오른쪽, 그림 x0, y0, x1, y1, 줄 번호]}
연표형(map-or-label) 문제는 마지막 선지 줄 위만 벌립니다.

시대 번호를 적으면 그 시대 문제와, 그 시대 이론 버튼에서 열리는 다른 시대 문제까지 만듭니다.
공통 지문 문제는 "shared" 에 지문 사진을 함께 적어 지문 | 문제 두 칸으로 보여 줍니다.

사용: python pipeline/build_ann_layout.py 01 [02 ...]     (적은 시대의 글 선지 문제 + 모든 그림 · 연표 문제. Pillow 필요)
"""
import glob
import json
import math
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANN_DIR = os.path.join(ROOT, "data", "annotations")
OUT = os.path.join(ANN_DIR, "layout.js")

# 선지가 세로 한 줄씩이 아닌 문제: {문제: 선지 위 빈 곳 근처의 y}
BAND_Y = {"78-02": 672, "69-03": 962, "67-02": 912,
          "81-07": 580, "76-03": 655, "72-50": 1148, "71-05": 718, "69-07": 682, "63-47": 75}
# 기출 텍스트의 선지 번호가 사진과 어긋난 문제: 선지 ①~⑤ 첫 줄의 y 를 직접 적음
PIN_Y = {"68-48": [876, 926, 976, 1026, 1076]}
# 〈보기〉처럼 선지가 맨 아랫줄 한 줄인 문제: 그 줄 위만 벌림
BOTTOM_ROW = {"62-13"}


def find_circles(im):
    """선지 번호 동그라미(테두리가 한 바퀴 이어진 24px 안팎의 덩어리) → 읽는 순서의 [(x0, y0, x1, y1)]"""
    w, h = im.size
    px = im.load()
    top = h // 4
    best = []
    for thr in (215, 235, 190):
        seen = bytearray(w * h)
        found = []
        for sy in range(top, h):
            for sx in range(w):
                if seen[sy * w + sx] or px[sx, sy] >= thr:
                    continue
                stack, pts = [(sx, sy)], []
                seen[sy * w + sx] = 1
                while stack:
                    x, y = stack.pop()
                    pts.append((x, y))
                    for nx in (x - 1, x, x + 1):
                        for ny in (y - 1, y, y + 1):
                            if 0 <= nx < w and top <= ny < h and not seen[ny * w + nx] and px[nx, ny] < thr:
                                seen[ny * w + nx] = 1
                                stack.append((nx, ny))
                xs, ys = [p[0] for p in pts], [p[1] for p in pts]
                x0, y0, x1, y1 = min(xs), min(ys), max(xs) + 1, max(ys) + 1
                bw, bh = x1 - x0, y1 - y0
                if not (17 <= bw <= 31 and 17 <= bh <= 31 and abs(bw - bh) <= 3):
                    continue
                cx, cy, r = (x0 + x1 - 1) / 2, (y0 + y1 - 1) / 2, (bw + bh) / 4
                ring = [(x, y) for x, y in pts if abs(math.hypot(x - cx, y - cy) - r) <= 2.2]
                angles = {int((math.atan2(y - cy, x - cx) + 3.15) * 36 / 6.3) for x, y in ring}
                if len(angles) >= 33 and len(ring) > 0.55 * len(pts):
                    found.append((x0, y0, x1, y1))
        found.sort(key=lambda b: (b[1] // 40, b[0]))
        if len(found) >= 5:
            return found[-5:]  # 지문 속 동그라미가 섞이면 아래쪽 다섯 개
        if len(found) > len(best):
            best = found
    return best


def widest_gap(dark, lo, hi):
    """lo~hi 사이에서 가장 넓은 '가로 전체가 흰' 띠의 가운데 (같으면 아래쪽)"""
    w = dark.size[0]
    best, start = None, None
    for y in range(max(0, lo), hi + 1):
        white = y < hi and dark.crop((0, y, w, y + 1)).getbbox() is None
        if white and start is None:
            start = y
        if not white and start is not None:
            if best is None or y - start >= best[1] - best[0]:
                best = (start, y)
            start = None
    return None if best is None else (best[0] + best[1]) // 2


def picture_layout(qid):
    im = Image.open(os.path.join(ROOT, "data", "assets", qid[:2], f"q{qid[3:]}.webp")).convert("L")
    w, h = im.size
    c = find_circles(im)
    if len(c) != 5:
        return None, f"선지 번호를 {len(c)}개만 찾음"
    dark = im.point(lambda v: 255 if v < 235 else 0)
    rows = []
    for i, b in enumerate(c):
        if rows and abs(b[1] - c[rows[-1][0]][1]) < 20:
            rows[-1].append(i)
        else:
            rows.append([i])
    cuts = []
    for r, row in enumerate(rows):
        top = min(c[i][1] for i in row)
        lo = c[rows[r - 1][0]][1] + 30 if r else top - 90
        y = widest_gap(dark, lo, top)
        if y is None:
            return None, "그림 줄 사이에 흰 줄이 없음"
        cuts.append(y)
    first = rows[0]
    pitch = c[first[1]][0] - c[first[0]][0] if len(first) > 1 else w - c[first[0]][0]
    cells = {}
    for r, row in enumerate(rows):
        y0, y1 = cuts[r], cuts[r + 1] if r + 1 < len(rows) else h
        for k, i in enumerate(row):
            x0 = max(0, c[i][0] - 6)
            if k + 1 < len(row):
                x1 = c[row[k + 1]][0] - 8
            elif len(row) == 1:
                x1 = w - 6
            else:
                x1 = min(w - 6, x0 + pitch)
            # 그림(동그라미 오른쪽 · 아래 내용)을 감싸는 상자
            box = dark.crop((x0, y0, x1, y1)).getbbox()
            if not box:
                return None, "그림을 찾지 못함"
            cells[f"c{i + 1}"] = [x0, x1, x0 + box[0], y0 + box[1], x0 + box[2], y0 + box[3], r]
    return {"w": w, "h": h, "cut": cuts, "end": {}, "cells": cells}, None


def band_layout(qid):
    """연표형: 맨 아래 선지 줄 위만 벌림"""
    im = Image.open(os.path.join(ROOT, "data", "assets", qid[:2], f"q{qid[3:]}.webp")).convert("L")
    w, h = im.size
    runs = ink_runs(im.point(lambda v: 255 if v < 225 else 0))
    if len(runs) < 2:
        return None, "선지 줄을 찾지 못함"
    return {"w": w, "h": h, "cut": [middle_before(runs, len(runs) - 1)], "end": {}}, None


def shared_passages():
    """{문제: {"src", "w", "h"}} — 여러 문제가 함께 보는 지문 사진"""
    out = {}
    for f in glob.glob(os.path.join(ROOT, "data", "exams", "exam-*.json")):
        e = json.load(open(f, encoding="utf-8"))
        for sp in e.get("sharedPassages", []):
            for n in sp.get("questions", []):
                out[f"{e['id']}-{int(n):02d}"] = {"src": f"data/{sp['image']}", "w": sp["width"], "h": sp["height"]}
    return out


def linked_questions(era):
    """그 시대 이론 버튼에서 열리는 문제 (badge-map.js)"""
    s = open(os.path.join(ANN_DIR, "badge-map.js"), encoding="utf-8").read()
    bm = json.loads(s[s.index("{"): s.rindex("}") + 1])
    return {q for k, v in bm.items() if k.startswith(era + "-") for q in v["c"] + v["r"]}


def question_types():
    d = json.load(open(os.path.join(ROOT, "data", "text", "all-questions.json"), encoding="utf-8"))
    return {q["id"]: q["questionType"] for q in (d if isinstance(d, list) else d["questions"])}


def load_ann(era):
    s = open(os.path.join(ANN_DIR, f"ann-{era}.js"), encoding="utf-8").read()
    return json.JSONDecoder().raw_decode(s[s.index("{}, ") + 4:])[0]


def ink_runs(dark):
    """글자 · 그림이 있는 줄 묶음 [(y0, y1)] — 그 사이는 가로 전체가 흰 줄"""
    w, h = dark.size
    runs, start = [], None
    for y in range(h):
        ink = dark.crop((0, y, w, y + 1)).getbbox() is not None
        if ink and start is None:
            start = y
        if not ink and start is not None:
            runs.append((start, y))
            start = None
    if start is not None:
        runs.append((start, h))
    return runs


def middle_before(runs, i):
    """i번째 묶음 바로 위 흰 줄의 가운데"""
    return (runs[i - 1][1] + runs[i][0]) // 2


def layout_of(qid, a):
    im = Image.open(os.path.join(ROOT, "data", "assets", qid[:2], f"q{qid[3:]}.webp")).convert("L")
    w, h = im.size
    dark = im.point(lambda v: 255 if v < 225 else 0)
    runs = ink_runs(dark)

    if qid in BAND_Y:
        y = BAND_Y[qid]
        gaps = [(runs[i - 1][1], runs[i][0]) for i in range(1, len(runs))]
        g = min(gaps, key=lambda g: abs((g[0] + g[1]) / 2 - y))
        if abs((g[0] + g[1]) / 2 - y) > 30:
            return None, "BAND_Y 근처에 흰 줄이 없음"
        return {"w": w, "h": h, "cut": [(g[0] + g[1]) // 2], "end": {}}, None

    pins = {}
    for m in a["m"]:
        if m["at"].startswith("c") and m.get("p") and m.get("r") and m["p"][0] == "l":
            pins.setdefault(m["at"], m["p"][2])
    if qid in PIN_Y:
        pins = {f"c{i + 1}": y for i, y in enumerate(PIN_Y[qid])}
    if len(pins) < 5:
        return None, "선지 5개의 위치가 모두 있지 않음"
    ys = [pins[f"c{i}"] for i in range(1, 6)]
    if any(ys[i + 1] - ys[i] <= 25 for i in range(4)):
        return None, "선지가 세로 한 줄씩이 아님"
    first = []
    for y in ys:
        hit = [i for i, (a0, a1) in enumerate(runs) if a0 - 3 <= y <= a1 + 3]
        if not hit or hit[0] == 0:
            return None, "선지 줄을 사진에서 찾지 못함"
        first.append(hit[0])
    if len(set(first)) < 5:
        return None, "선지 줄이 서로 붙어 있어 벌릴 수 없음"
    last = [first[i + 1] - 1 for i in range(4)]
    k = first[4]
    while k + 1 < len(runs) and runs[k + 1][0] - runs[k][1] < 22:  # ⑤가 여러 줄
        k += 1
    last.append(k)

    cut = [middle_before(runs, first[0])]
    cut += [middle_before(runs, first[i + 1]) for i in range(4)]
    cut.append(middle_before(runs, last[4] + 1) if last[4] + 1 < len(runs) else h)
    f = a.get("f") or {}
    boxes = f.get("L") or []
    end = {}
    for i in range(5):
        j = last[i]
        while j > first[i] and runs[j][1] - runs[j][0] < 12:  # 줄 아래의 점 · 티끌은 건너뜀
            j -= 1
        y0, y1 = runs[j]
        x =dark.crop((0, y0, w, y1)).getbbox()[2]
        yc = (y0 + y1) // 2
        if boxes and f.get("n") == i + 1:  # 정답 테두리 바깥에서 시작
            x = max(x, max(r[0] + r[2] for r in boxes) + 10)
        end[f"c{i + 1}"] = [x, yc]
    return {"w": w, "h": h, "cut": cut, "end": end}, None


def main():
    eras = sys.argv[1:]
    if not eras:
        sys.exit(__doc__)
    out = {}
    if os.path.exists(OUT):
        s = open(OUT, encoding="utf-8").read()
        out = json.loads(s[s.index("{"): s.rindex("}") + 1])
    kinds = question_types()
    pictures = {"image-choices": picture_layout, "map-or-label-choices": band_layout}
    count, failed = 0, []
    for n in range(1, 11):  # 그림 · 연표 문제는 모든 시대
        for qid in sorted(load_ann(f"{n:02d}")):
            if kinds.get(qid) in pictures:
                lay, why = pictures[kinds[qid]](qid)
                if lay:
                    out[qid] = lay
                    count += 1
                else:
                    out.pop(qid, None)
                    failed.append(f"{qid} {why}")
    print(f"그림 · 연표 문제: {count}/{count + len(failed)}문제")
    for s_ in failed:
        print("   예전 화면 유지:", s_)
    every = {}
    for n in range(1, 11):
        every.update(load_ann(f"{n:02d}"))
    shared = shared_passages()
    for era in eras:
        own = load_ann(era)
        linked = linked_questions(era)
        for q in sorted(linked - set(every)):
            print("   해설이 없는 문제:", q)
        ann = {q: every[q] for q in set(own) | (linked & set(every))}
        skipped = []
        for qid, a in sorted(ann.items()):
            if kinds.get(qid) in pictures:
                continue
            lay, why = band_layout(qid) if qid in BOTTOM_ROW else layout_of(qid, a)
            if lay and qid in shared:
                lay["shared"] = shared[qid]
                lay["below"] = True  # 두 칸이라 폭이 좁으므로 선지 해설은 선지 아래에
            if lay:
                out[qid] = lay
            else:
                out.pop(qid, None)
                skipped.append(f"{qid} {why}")
        text = sum(1 for q in ann if kinds.get(q) not in pictures)
        print(f"{era} 시대(버튼에서 열리는 다른 시대 포함) 글 선지: {text - len(skipped)}/{text}문제")
        for s_ in skipped:
            print("   예전 화면 유지:", s_)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("window.__KHPT_ANN_LAYOUT__ = " + json.dumps(dict(sorted(out.items())), separators=(",", ":")) + ";\n")
    print(f"→ {os.path.relpath(OUT, ROOT)} ({len(out)}문제)")


if __name__ == "__main__":
    main()
