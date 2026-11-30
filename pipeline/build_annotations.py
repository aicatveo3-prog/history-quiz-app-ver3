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
from difflib import SequenceMatcher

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
                score = 0.9 * cover - 0.001 * (len(s) - len(nk))
                if score > best[0]:
                    best = (score, (a, b, st, en))
    if not best[1]:
        return 0, []
    a, b, st, en = best[1]
    return best[0], char_rects(sub, a, b, st, en)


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
    result, report = {}, []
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
        marks = [m for m in marks if m["at"] != "a"]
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
            if not rects:
                report.append(f"{qid} {at} '{kw}' 위치 못 찾음")
            elif not pin:
                # 지문 핀: 단어 왼쪽 위 모서리
                pin = ["c", rects[0][0] - 3, rects[0][1] - 3]
            if rects and at.startswith("c") and (choices.get(qid) or {}).get(at, "").startswith("[이미지]"):
                # 사진 선지의 이름표: 여러 선지가 한 줄에 있으므로 핀을 그 글자 왼쪽 위에
                pin = ["c", rects[0][0] - 3, rects[0][1] - 3]
            ans = at == f"c{q['answer']}"
            out_marks.append({"at": at, "kw": kw, "note": m["note"], "ans": ans, "r": rects, "p": pin, "s": round(score, 2)})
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
        if not find:
            report.append(f"{qid}: 찾는 것(a) 메모 없음")
        if not ans_rects:
            report.append(f"{qid}: 정답 선지 줄 위치 못 찾음")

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
