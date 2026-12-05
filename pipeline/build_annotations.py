"""
문제별 단서 메모(pipeline/annotations_src/era-XX.txt)를 문제 사진 속 위치에 연결합니다.

입력
  pipeline/annotations_src/era-XX.txt  : 사람이 쓴 메모 (위치 | 핵심어 | 설명)
  pipeline/annotations_src/ocr-XX.json : Windows OCR 줄·단어 좌표 (winrt_ocr_batch.ps1 결과)
  data/text/era_corpus.json            : 검수된 기출 텍스트 (선지 문장 찾기용)
  data/exams/exam-*.json               : 정답 · 사진 크기
출력
  data/annotations/ann-XX.js  : window.__KHPT_ANN__ 에 문제별 표시 데이터 추가
  data/annotations/index.js   : 문제번호 → 파일 번호
  pipeline/annotations_src/report-XX.txt : 위치를 못 찾은 메모 목록 (검수용)

사용: python pipeline/build_annotations.py 01
"""
import glob
import json
import os
import re
import sys
import unicodedata
from difflib import SequenceMatcher

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import snap_rects  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "pipeline", "annotations_src")
OUT = os.path.join(ROOT, "data", "annotations")


def nrm(s):
    """비교용: 공백·기호 제거 (한글·영문·숫자·한자만)"""
    return re.sub(r"[^0-9A-Za-z가-힣ㄱ-ㅎ一-鿿]", "", s or "")


def parse_src(path):
    data, cur = {}, None
    for raw in open(path, encoding="utf-8"):
        line = raw.strip()
        if not line or line.startswith("# "):
            continue
        m = re.match(r"^##\s*(\d{2}-\d{2})", line)
        if m:
            cur = m.group(1)
            data[cur] = []
            continue
        parts = [p.strip() for p in line.split("|")]
        if cur and len(parts) == 3:
            data[cur].append({"at": parts[0], "kw": parts[1], "note": parts[2]})
        elif cur and len(parts) == 4 and parts[0] == "a":  # a | 찾는 것 | 답 | 정답 문장
            data[cur].append({"at": "a", "kw": parts[1], "note": parts[2], "t": parts[3]})
    return data


def load_choices():
    corpus = json.load(open(os.path.join(ROOT, "data", "text", "era_corpus.json"), encoding="utf-8"))
    out = {}
    for e in corpus["eras"]:
        for t in e["themes"]:
            for a in t["items"]:
                m = re.search(r":c(\d)$", a["atomId"])
                if m:
                    out.setdefault(a["questionId"], {})[f"c{m.group(1)}"] = a["text"]
    return out


def load_exams():
    out = {}
    for f in glob.glob(os.path.join(ROOT, "data", "exams", "exam-*.json")):
        e = json.load(open(f, encoding="utf-8"))
        for q in e["questions"]:
            out[q["id"]] = q
    return out


def load_passages():
    """{문제: 여러 문제가 함께 보는 지문 사진 경로}"""
    out = {}
    for f in glob.glob(os.path.join(ROOT, "data", "exams", "exam-*.json")):
        e = json.load(open(f, encoding="utf-8"))
        for sp in e.get("sharedPassages", []):
            for n in sp.get("questions", []):
                out[f"{e['id']}-{int(n):02d}"] = sp["image"]
    return out


def load_extra():
    """extra-marks.txt → {문제: [파란 네모만 더하는 표시]} (설명은 "-" : 화면이 줄을 만들지 않음)"""
    out = {}
    path = os.path.join(SRC, "extra-marks.txt")
    if os.path.exists(path):
        for raw in open(path, encoding="utf-8"):
            p = [x.strip() for x in raw.split("|")]
            if raw.startswith("#") or len(p) < 3 or not re.match(r"^(s|c[1-5])$", p[1]):
                continue
            col = p[4] if len(p) > 4 else ""
            if col == "연결":  # 이미 있는 표시를 버튼에 연결만 함 (build_badge_assign.py)
                continue
            m = {"at": p[1], "kw": p[2], "note": "-", "extra": True}
            if col:  # 사진 위 좌표를 직접 적음: "x,y,w,h / x,y,w,h"
                m["rects"] = [[int(v) for v in r.split(",")] for r in col.split("/")]
            out.setdefault(p[0], []).append(m)
    return out


def load_phrases():
    """phrases.txt → {선지 문장(글자만) 또는 '문제:c번호': [칠할 핵심 구절]}"""
    out = {}
    path = os.path.join(SRC, "phrases.txt")
    if not os.path.exists(path):
        return out
    for line in open(path, encoding="utf-8"):
        if line.startswith("#") or "|" not in line:
            continue
        key, kws = [x.strip() for x in line.split("|", 1)]
        key = key if re.match(r"^\d\d-\d\d:c[1-5]$", key) else nrm(key)
        out[key] = [k.strip() for k in kws.split(";") if k.strip()]
    return out


def phrase_rects(ws, rng, text, kw):
    """선지 단어 범위 안에서 핵심 구절의 위치 (선지 표시와 같은 방식)"""
    score, rects = find_phrase(ws, kw, rng)
    if score < 0.99:
        better = find_by_text(ws, rng, text, kw)
        if better:
            rects = better
    return rects or find_by_jamo(ws, rng[0], rng[1], kw)


# ---------- OCR 단어 목록 ----------
def words_of(ocr):
    ws = []
    for li, line in enumerate(ocr.get("lines", [])):
        for w in line["words"]:
            ws.append({**w, "line": li, "n": nrm(w["text"])})
    return ws


def windows(ws, max_words, cross_lines=1):
    """연속 단어 묶음 (같은 줄 또는 다음 줄까지)"""
    for a in range(len(ws)):
        s, lines = "", set()
        for b in range(a, min(len(ws), a + max_words)):
            lines.add(ws[b]["line"])
            if len(lines) > cross_lines + 1:
                break
            if b > a and ws[b]["line"] - ws[b - 1]["line"] > 1:
                break
            s += ws[b]["n"]
            yield a, b, s


def char_rects(ws, a, b, start, end):
    """단어 a..b를 이은 문자열의 [start, end) 글자 범위 → 줄별 사각형 (글자 폭 비례)"""
    rects, pos = {}, 0
    for w in ws[a : b + 1]:
        n = len(w["n"])
        if not n:  # 기호만 있는 단어(., ㉭ 등)는 글자 수 0 → 건너뜀
            continue
        s0, s1 = max(start, pos), min(end, pos + n)
        if s0 < s1:
            x0 = w["x"] + w["w"] * (s0 - pos) / n
            x1 = w["x"] + w["w"] * (s1 - pos) / n
            r = rects.setdefault(w["line"], [x0, w["y"], x1, w["y"] + w["h"]])
            r[0], r[1] = min(r[0], x0), min(r[1], w["y"])
            r[2], r[3] = max(r[2], x1), max(r[3], w["y"] + w["h"])
        pos += len(w["n"])
    return [[round(r[0]), round(r[1]), round(r[2] - r[0]), round(r[3] - r[1])] for _, r in sorted(rects.items())]


def widen(words, st, en, head, tail):
    """[st, en) 를 앞으로 head, 뒤로 tail 글자까지 넓힘. 띄어 쓴 다른 낱말로는 넘어가지 않음"""
    owner = [w for w in words for _ in w["n"]]

    def joined(i, j):  # 글자 i, j 가 붙어 있는 낱말인가
        a, b = owner[i], owner[j]
        return a is b or (a["line"] == b["line"] and b["x"] - (a["x"] + a["w"]) < 0.15 * a["h"])

    for _ in range(head):
        if st > 0 and joined(st - 1, st):
            st -= 1
    for _ in range(tail):
        if en < len(owner) and joined(en - 1, en):
            en += 1
    return st, en


def stretch(words, a, b, st, en, rect, kw, head, tail):
    """OCR이 한 글자를 두 글자로 읽는 등(감→7남) 글자 수 비례가 어긋난 경우: 같은 줄의 평균 글자 폭만큼 넓힘"""
    part = words[a : b + 1]
    owner = [w for w in part for _ in w["n"]]
    first, last = owner[min(st, len(owner) - 1)], owner[max(0, min(en, len(owner)) - 1)]
    others = sorted(w["w"] / len(w["n"]) for w in words if w["line"] == first["line"] and len(w["n"]) >= 2 and w is not first and w is not last)
    if not others:
        return rect
    cw = others[len(others) // 2]
    need = round(cw * (len(nrm(kw)) + 0.25 * kw.strip().count(" ")))
    x, y, w, h = rect
    if w >= need * 0.95:
        return rect
    if tail >= head:
        right = min(x + need, round(last["x"] + last["w"]))
        return [x, y, max(w, right - x), h]
    left = max(x + w - need, round(first["x"]))
    return [min(x, left), y, x + w - min(x, left), h]


def find_phrase(ws, kw, idx_range=None):
    """핵심어를 단어 묶음에서 찾기 → (점수, 사각형들)"""
    nk = nrm(kw)
    if len(nk) < 1:
        return 0, []
    sub = ws if idx_range is None else ws[idx_range[0] : idx_range[1] + 1]
    best = (0, None)
    for a, b, s in windows(sub, 6):
        if len(s) > len(nk) * 3 + 6:
            continue
        i = s.find(nk)
        if i >= 0:
            score = 1.0 - 0.001 * (len(s) - len(nk))
            if score > best[0]:
                best = (score, (a, b, i, i + len(nk)))
            continue
        if len(nk) < 3:
            continue
        sm = SequenceMatcher(None, s, nk, autojunk=False)
        blocks = [bl for bl in sm.get_matching_blocks() if bl.size]
        cover = sum(bl.size for bl in blocks) / len(nk)
        if cover >= 0.75 and blocks:
            st, en = blocks[0].a, blocks[-1].a + blocks[-1].size
            if en - st <= len(nk) * 1.6:
                # OCR이 앞 · 뒤 글자를 잘못 읽어도(바퀴→바귀) 핵심어 길이만큼 칠함
                head = blocks[0].b
                tail = len(nk) - (blocks[-1].b + blocks[-1].size)
                full_st, full_en = widen(sub[a : b + 1], st, en, head, tail)
                score = 0.9 * cover - 0.001 * (len(s) - len(nk))
                if full_en - full_st < en - st + head + tail:
                    score -= 0.05  # 모자란 글자까지 담는 더 긴 묶음을 먼저
                if score > best[0]:
                    best = (score, (a, b, full_st, full_en, head, tail))
    if not best[1]:
        return 0, []
    a, b, st, en = best[1][:4]
    rects = char_rects(sub, a, b, st, en)
    if len(best[1]) == 6 and len(rects) == 1 and (best[1][4] or best[1][5]):
        rects = [stretch(sub, a, b, st, en, rects[0], kw, best[1][4], best[1][5])]
    # 줄이 바뀐 낱말이면 다음 줄은 왼쪽에서 시작함 — 오른쪽 다른 칸의 글자가 섞인 것은 버림
    kept = rects[:1]
    for r in rects[1:]:
        if r[0] <= kept[-1][0] + kept[-1][2]:
            kept.append(r)
    return best[0], kept


def find_by_text(ws, rng, text, kw):
    """OCR이 핵심어를 잘못 읽었을 때: 검수된 선지 문장과 OCR 글자를 맞춰 핵심어 자리를 계산.
    단어 상자 폭은 정확하므로, 각 상자에 실제 글자를 나눠 담은 뒤 그 안에서 위치를 잡음 (글자가 빠져도 맞음)"""
    correct, nk = nrm(re.sub(r"^[①-⑤]\s*", "", text)), nrm(kw)
    i = correct.find(nk)
    if not nk or i < 0:
        return []
    lo, hi = rng
    while lo > 0 and ws[lo - 1]["line"] == ws[rng[0]]["line"]:
        lo -= 1
    words = [w for w in ws[lo : hi + 1] if w["n"]]
    seen = "".join(w["n"] for w in words)
    sm = SequenceMatcher(None, seen, correct, autojunk=False)
    if sm.ratio() < 0.6:
        return []
    ops = sm.get_opcodes()

    def to_correct(pos):
        """OCR 글자 경계 → 실제 문장의 글자 경계 (빠진 글자는 앞 단어에 붙임)"""
        out = 0
        for _, i1, i2, j1, j2 in ops:
            if i1 < pos < i2:
                return j1 + round((pos - i1) * (j2 - j1) / (i2 - i1))
            if i2 <= pos:
                out = j2
        return out

    fixed, p = [], 0
    for k, w in enumerate(words):
        a, b = to_correct(p) if k else 0, to_correct(p + len(w["n"]))
        if k == len(words) - 1:
            b = max(b, len(correct)) if b >= len(correct) - 2 else b
        fixed.append({**w, "n": correct[a:b]})
        p += len(w["n"])
    # fixed 를 이어 붙인 문자열에서의 핵심어 위치
    joined = "".join(w["n"] for w in fixed)
    j = joined.find(nk)
    if j < 0:
        return []
    return char_rects(fixed, 0, len(fixed) - 1, j, j + len(nk))


def jamo(s):
    """한글을 자모로 풀어 씀 — OCR 오독은 대개 받침 · 모음 하나 차이(흑→혹, 읍→음)"""
    return unicodedata.normalize("NFD", s)


def find_by_jamo(ws, a, b, kw, need=0.7):
    """글자 단위로는 못 찾을 때, 자모가 가장 비슷한 자리를 찾음 (범위: 단어 a..b)"""
    nk = nrm(kw)
    if len(nk) < 2:
        return []
    jk = jamo(nk)
    best = (0, None)
    for i, j, s in windows(ws[a : b + 1], 6):
        if len(s) > len(nk) * 3 + 8:
            continue
        for size in (len(nk), len(nk) + 1, len(nk) - 1):
            for st in range(0, len(s) - size + 1):
                part = s[st : st + size]
                r = SequenceMatcher(None, jamo(part), jk, autojunk=False).ratio()
                r -= 0.001 * (len(s) - size) + (0.02 if size != len(nk) else 0)
                if r > best[0]:
                    best = (r, (i, j, st, st + size))
    if best[0] < need:
        return []
    i, j, st, en = best[1]
    part = ws[a : b + 1]
    rects = char_rects(part, i, j, st, en)
    if len(rects) == 1 and en - st < len(nk):
        rects = [stretch(part, i, j, st, en, rects[0], kw, 0, 1)]
    return rects


def find_choice(ws, text):
    """선지 문장 위치 → (점수, 단어 범위)"""
    nt = nrm(re.sub(r"^[①-⑤]\s*", "", text))
    if len(nt) < 8:
        return 0, None
    best = (0, None)
    for a, b, s in windows(ws, 14, cross_lines=1):
        if len(s) < len(nt) * 0.6 or len(s) > len(nt) * 1.5:
            continue
        r = SequenceMatcher(None, s, nt, autojunk=False).ratio()
        if r > best[0]:
            best = (r, (a, b))
    return (best[0], best[1]) if best[0] >= 0.6 else (best[0], None)


def build(era):
    src = parse_src(os.path.join(SRC, f"era-{era}.txt"))
    ocr = json.load(open(os.path.join(SRC, f"ocr-{era}.json"), encoding="utf-8-sig"))
    choices, exams = load_choices(), load_exams()
    shared = load_passages()
    extra = load_extra()
    phrases = load_phrases()
    result, report = {}, []
    # 사진에서 글자를 읽지 못한 곳은 사람이 위치를 지정 ("문제|위치|핵심어": {"r": 문제 사진, "pr": 공통 지문 사진})
    ov_path = os.path.join(SRC, "rect-overrides.json")
    overrides = json.load(open(ov_path, encoding="utf-8")) if os.path.exists(ov_path) else {}
    for qid, marks in src.items():
        q = exams.get(qid)
        o = ocr.get(qid)
        if not q or not o:
            report.append(f"{qid}: 문제/OCR 없음")
            continue
        ws = words_of(o)
        # 선지 위치 먼저 (지문 핵심어가 선지 속 같은 단어에 잡히지 않도록)
        ch_range = {}
        for c in range(1, 6):
            text = (choices.get(qid) or {}).get(f"c{c}")
            if text:
                sc, rng = find_choice(ws, text)
                if rng:
                    ch_range[f"c{c}"] = rng
        first_choice = min([r[0] for r in ch_range.values()], default=len(ws))

        # 선지 핀 x: 선지들의 왼쪽 여백. ①~⑤ 기호를 OCR이 읽은 줄이 있으면 그 x, 없으면 글자 시작보다 36px 왼쪽
        def choice_left(rng):
            w = ws[rng[0]]
            j = rng[0] - 1
            while j >= 0 and ws[j]["line"] == w["line"] and not ws[j]["n"]:
                w = ws[j]
                j -= 1
            return w["x"] if not w["n"] else w["x"] - 36

        lefts = sorted(choice_left(r) for r in ch_range.values())
        margin = lefts[len(lefts) // 2] if lefts else 0  # 가운데 값 (튀는 OCR 조각 무시)
        out_marks = []
        find = next((m for m in marks if m["at"] == "a"), None)
        marks = [m for m in marks if m["at"] != "a"] + extra.get(qid, [])  # 더하는 표시는 항상 뒤에
        for m in marks:
            at, kw = m["at"], m["kw"]
            rects, score, pin = [], 0, None
            if at.startswith("c"):
                rng = ch_range.get(at)
                orig_rng = rng
                # 먼저 그 선지 줄 안에서 핵심어를 찾음
                if rng:
                    score, rects = find_phrase(ws, kw, rng)
                # 못 찾았고, 기출 텍스트의 그 선지 문장에도 핵심어가 없으면
                # → 기출 텍스트와 사진의 선지 번호가 어긋난 것: 선지 영역 전체에서 핵심어로 찾음
                ctext = nrm((choices.get(qid) or {}).get(at, ""))
                nk = nrm(kw)
                if rng and not rects and nk and nk not in ctext and SequenceMatcher(None, ctext, nk).find_longest_match(0, len(ctext), 0, len(nk)).size < max(2, len(nk) * 0.75):
                    rng = None
                if not rng and first_choice < len(ws):
                    score, rects = find_phrase(ws, kw, (first_choice, len(ws) - 1))
                    if not rects and len(nk) >= 4:
                        s_max_y = max((r[1] + r[3] for om in out_marks if om["at"] == "s" for r in om["r"]), default=0)
                        lo = next((i for i, w in enumerate(ws) if w["y"] > s_max_y), 0)
                        if lo < first_choice:
                            score, rects = find_phrase(ws, kw, (lo, first_choice - 1))
                    if rects:
                        ry = rects[0][1] + rects[0][3] / 2
                        same = [w for w in ws if w["y"] <= ry <= w["y"] + w["h"] and w["x"] <= rects[0][0] + 2]
                        w0 = min(same, key=lambda w: w["x"]) if same else None
                        if w0:
                            own = w0["x"] - 36 if w0["n"] else w0["x"]
                            px = margin if -60 < own - margin < 130 else own
                            pin = ["l", px - 2, round(w0["y"] + w0["h"] / 2)]
                            m["line"] = [w for w in ws if w["line"] == w0["line"]]
                            m["mismatch"] = True
                    elif orig_rng:
                        rng = orig_rng  # 어디서도 못 찾으면 원래 선지 줄 전체로
                if rng:
                    if not rects:
                        score, rects = find_phrase(ws, kw, rng)
                    if score < 0.99:  # 오독이 있으면 검수된 선지 문장으로 위치를 다시 계산
                        better = find_by_text(ws, rng, (choices.get(qid) or {}).get(at, ""), kw)
                        if better:
                            rects, score = better, 0.95
                    if not rects:
                        rects = find_by_jamo(ws, rng[0], rng[1], kw)
                        score = 0.85 if rects else 0
                    if not rects:  # 핵심어를 못 찾으면 선지 전체
                        rects = char_rects(ws, rng[0], rng[1], 0, 10**6)
                        score = 0.5
                    # 선지 핀: 강조한 줄에서 이 선지의 맨 왼쪽 단어 앞(①~⑤ 앞)
                    if rects:
                        ry = rects[0][1] + rects[0][3] / 2
                        same = [w for w in ws[rng[0] : rng[1] + 1] if w["y"] <= ry <= w["y"] + w["h"]]
                        w0 = min(same, key=lambda w: w["x"]) if same else ws[rng[0]]
                        own = w0["x"] - 36 if w0["n"] else w0["x"]
                        px = margin if -60 < own - margin < 130 else own  # 오른쪽 칸 선지는 자기 자리
                        pin = ["l", px - 2, round(w0["y"] + w0["h"] / 2)]
            else:
                score, rects = find_phrase(ws, kw, (0, max(0, first_choice - 1)))
                if not rects:
                    score, rects = find_phrase(ws, kw)
                if not rects and len(nrm(kw)) >= 3:  # 지문은 범위가 넓으므로 더 비슷할 때만
                    rects = find_by_jamo(ws, 0, max(0, first_choice - 1), kw, 0.8)
                    score = 0.85 if rects else 0
            over = overrides.get(f"{qid}|{at}|{kw}") or {}
            if m.get("rects"):
                over = {"r": m["rects"]}
            if m.get("extra") and not over and (not rects or score <= 0.5 or m.get("mismatch")):
                report.append(f"{qid} {at} '{kw}' (더하는 표시) 위치 못 찾음")
                continue  # 선지 전체를 칠하지 않고 건너뜀
            if over.get("r"):
                rects, score = over["r"], 1.0
                pin = pin if at.startswith("c") and pin else ["c", rects[0][0] - 3, rects[0][1] - 3]
            if not rects and not over.get("pr"):
                report.append(f"{qid} {at} '{kw}' 위치 못 찾음")
            elif rects and not pin:
                # 지문 핀: 단어 왼쪽 위 모서리
                pin = ["c", rects[0][0] - 3, rects[0][1] - 3]
            if rects and at.startswith("c") and (choices.get(qid) or {}).get(at, "").startswith("[이미지]"):
                # 사진 선지의 이름표: 여러 선지가 한 줄에 있으므로 핀을 그 글자 왼쪽 위에
                pin = ["c", rects[0][0] - 3, rects[0][1] - 3]
            ans = at == f"c{q['answer']}"
            out_marks.append({"at": at, "kw": kw, "note": m["note"], "ans": ans, "r": rects, "p": pin, "s": round(score, 2)})
            if over.get("pr"):
                out_marks[-1]["pr"] = over["pr"]
        # 좌우 끝을 사진 속 글자 틈에 맞춤 (화면은 좌우 여백 없이 이 좌표대로 그림)
        data_dir = os.path.join(ROOT, "data")
        passage = shared.get(qid)
        snap_rects.snap_marks(
            qid, out_marks, os.path.join(data_dir, q["image"]), os.path.join(data_dir, passage) if passage else None
        )
        result[qid] = {"w": q["width"], "h": q["height"], "m": out_marks}
        # 찾는 것 → 답, 그리고 정답 선지(문장 · 사진 속 줄 위치)
        ac = f"c{q['answer']}"
        rng = ch_range.get(ac)
        am = next((m for m in marks if m["at"] == ac), None)
        if am and am.get("mismatch"):
            # 번호가 어긋난 문제: 정답 핵심어가 있는 사진 속 줄 전체
            line = am.get("line") or []
            ans_rects = (
                [[min(w["x"] for w in line), min(w["y"] for w in line),
                  max(w["x"] + w["w"] for w in line) - min(w["x"] for w in line),
                  max(w["y"] + w["h"] for w in line) - min(w["y"] for w in line)]]
                if line else []
            )
            report.append(f"{qid}: 기출 텍스트와 사진의 선지 번호가 어긋남 → 핵심어로 위치 찾음")
        else:
            ans_rects = char_rects(ws, rng[0], rng[1], 0, 10**6) if rng else []
        ans_pin = next((om["p"] for om in out_marks if om["at"] == ac and om.get("p")), None)
        result[qid]["f"] = {
            "k": find["kw"] if find else "",
            "v": find["note"] if find else "",
            "n": q["answer"],
            "t": (find or {}).get("t") or re.sub(r"\s+", " ", (choices.get(qid) or {}).get(ac, "")).strip(),
            "L": ans_rects,
            "x0": (ans_pin[1] - 24) if ans_pin else (ans_rects[0][0] - 36 if ans_rects else None),
        }
        # 자동 계산이 틀린 정답 테두리는 사람이 지정 ("문제|ans": {"L": 줄별 사각형, "x0": 왼쪽 끝})
        fix = overrides.get(f"{qid}|ans")
        if fix:
            ans_rects = result[qid]["f"]["L"] = fix["L"]
            result[qid]["f"]["x0"] = fix["x0"]
        if not find:
            report.append(f"{qid}: 찾는 것(a) 메모 없음")
        if not ans_rects:
            report.append(f"{qid}: 정답 선지 줄 위치 못 찾음")
        # 선지 문장 전체의 줄별 사각형 (배지에서 열었을 때 관련 선지를 통째로 파랗게 칠함)
        # 계산이 틀린 곳은 사람이 지정 ("문제|c3|줄": {"r": 줄별 사각형})
        lines = {}
        for c in range(1, 6):
            at = f"c{c}"
            if (choices.get(qid) or {}).get(at, "").startswith("[이미지]"):
                continue
            fixed = (overrides.get(f"{qid}|{at}|줄") or {}).get("r") or (fix["L"] if fix and at == ac else None)
            if fixed:
                lines[at] = fixed
            elif at in ch_range:
                pseudo = [{"at": at, "kw": "", "r": char_rects(ws, *ch_range[at], 0, 10**6)}]
                snap_rects.snap_marks(qid, pseudo, os.path.join(data_dir, q["image"]))
                lines[at] = pseudo[0]["r"]
        result[qid]["cl"] = lines
        # 선지의 핵심 구절 사각형 (phrases.txt 에 있는 선지만. 있으면 화면은 문장 전체 대신 이것을 칠함)
        spots = {}
        for c in range(1, 6):
            at = f"c{c}"
            text = (choices.get(qid) or {}).get(at, "")
            kws = phrases.get(f"{qid}:{at}") or phrases.get(nrm(text))
            if not kws or at not in lines:
                continue
            found = []
            for kw in kws:
                over = overrides.get(f"{qid}|{at}|{kw}") or {}
                rects = over.get("r")
                if not rects and at in ch_range:
                    rects = phrase_rects(ws, ch_range[at], text, kw)
                    if rects:
                        pseudo = [{"at": at, "kw": kw, "r": rects}]
                        snap_rects.snap_marks(qid, pseudo, os.path.join(data_dir, q["image"]))
                        rects = pseudo[0]["r"]
                        if kw.endswith(")"):  # 위치 계산은 글자만 세므로 닫는 괄호 폭을 더함
                            x, y, w, h = rects[-1]
                            rects = rects[:-1] + [[x, y, w + round(h * 0.28), h]]
                if not rects:
                    report.append(f"{qid} {at} 핵심 구절 '{kw}' 위치 못 찾음 → 문장 전체를 칠함")
                    found = None
                    break
                found += rects
            if found:
                spots[at] = found
        result[qid]["cp"] = spots

    os.makedirs(OUT, exist_ok=True)
    js = "window.__KHPT_ANN__ = Object.assign(window.__KHPT_ANN__ || {}, " + json.dumps(result, ensure_ascii=False, separators=(",", ":")) + ");\n"
    open(os.path.join(OUT, f"ann-{era}.js"), "w", encoding="utf-8").write(js)

    idx_path = os.path.join(OUT, "index.js")
    idx = {}
    if os.path.exists(idx_path):
        s = open(idx_path, encoding="utf-8").read()
        idx = json.loads(s[s.index("{") : s.rindex("}") + 1])
    for qid in result:
        idx[qid] = era
    open(idx_path, "w", encoding="utf-8").write(
        "window.__KHPT_ANN_INDEX__ = " + json.dumps(dict(sorted(idx.items())), separators=(",", ":")) + ";\n"
    )
    open(os.path.join(SRC, f"report-{era}.txt"), "w", encoding="utf-8").write("\n".join(report) + "\n")
    total = sum(len(v["m"]) for v in result.values())
    found = sum(1 for v in result.values() for m in v["m"] if m["r"])
    print(f"era {era}: 문제 {len(result)} · 메모 {total} · 위치 찾음 {found} ({found * 100 // max(1, total)}%)")
    print("\n".join(report))


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "01")
