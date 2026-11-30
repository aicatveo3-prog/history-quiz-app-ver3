"""전 1,636개 배지 매핑 자동 오매칭·누락 검사기.

검사 항목:
1. [0건] 매핑된 문제가 0개인 배지
2. [의심 용어] badge-terms-debug.json에서 사용된 검색어 중 일반어·과다 매칭 의심 단어
3. [근거 불일치] 매핑된 (배지, qid) 중 시험지 원문에도 단서 메모에도 검색어가 없는 항목
4. [핵심 단일 개념 원문 누락] 대표 고유명사 배지들이 시험지 원문 등장 문항을 빠짐없이 잡았는지 확인
"""
import glob
import json
import os
import re
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANN_SRC = os.path.join(ROOT, "pipeline", "annotations_src")
EXAM_DIR = os.path.join(ROOT, "data", "text")
BM_PATH = os.path.join(ROOT, "data", "annotations", "badge-map.js")
DBG_PATH = os.path.join(ANN_SRC, "badge-terms-debug.json")


def norm(s):
    return re.sub(r"[\s·•ㆍ\-—(),.\[\]「」『』\'\"‘’“”?!~…:]+", "", str(s or ""))


def main():
    txt = open(BM_PATH, encoding="utf-8").read()
    bm = json.loads(txt[txt.index("{") : txt.rindex("}") + 1])
    dbg = json.load(open(DBG_PATH, encoding="utf-8"))

    # 원문 로드
    exam_raw = {}
    for fn in sorted(glob.glob(os.path.join(EXAM_DIR, "exam-*.json"))):
        eno = os.path.basename(fn).replace("exam-", "").replace(".json", "")
        ex = json.load(open(fn, encoding="utf-8"))
        sp_map = {num: sp.get("text", "") for sp in ex.get("sharedPassages", []) for num in sp.get("questions", [])}
        for q in ex.get("questions", []):
            qid = f"{eno}-{q['number']:02d}"
            full = sp_map.get(q["number"], "") + " " + q.get("stem", "") + " " + q.get("stimulus", "") + " " + " ".join(c.get("text", "") for c in q.get("choices", []))
            exam_raw[qid] = norm(full)

    # 단서 메모 로드
    ann_raw = {}
    for fn in sorted(glob.glob(os.path.join(ANN_SRC, "era-*.txt"))):
        for blk in re.split(r"(?m)^##\s+", open(fn, encoding="utf-8").read())[1:]:
            ls = blk.strip().splitlines()
            ann_raw[ls[0].strip()] = norm(" ".join(ls[1:]))

    # 1. 0건 검사
    zeros = [k for k, v in bm.items() if len(v["c"]) + len(v["r"]) == 0]
    print(f"=== 1. [0건 배지]: {len(zeros)}개 ===")
    for k in zeros[:40]:
        print(f"  {k}")

    # 2. 사용된 검색어 중 2글자 단어 / 고빈도 의심 용어
    term_badge_cnt = Counter()
    short_terms = Counter()
    for k, terms in dbg.items():
        for t in terms:
            if t == "<override>":
                continue
            term_badge_cnt[t] += 1
            if len(t) == 2:
                short_terms[t] += 1
    print(f"\n=== 2. 2글자 검색어 사용 TOP 30 (일반어 혼입 감시) ===")
    print(" ", short_terms.most_common(30))

    # 3. 근거 불일치 검사 (모든 배지 × 모든 매핑 qid)
    total_pairs = 0
    ungrounded = []
    for k, v in bm.items():
        terms = [t for t in dbg.get(k, []) if t != "<override>"]
        if not terms:
            continue
        for qid in v["c"] + v["r"]:
            total_pairs += 1
            hay = exam_raw.get(qid, "") + "|" + ann_raw.get(qid, "")
            if not any(t in hay for t in terms):
                ungrounded.append((k, qid, terms))
    print(f"\n=== 3. [근거 불일치]: {len(ungrounded)} / {total_pairs}쌍 ===")
    for x in ungrounded[:15]:
        print(" ", x)

    # 4. 대표 단일 개념 원문 누락 검증
    print("\n=== 4. 대표 단일 개념 원문 직접 대조 ===")
    spot = [
        ("03-3|def|문적원", ["문적원"]),
        ("03-3|def|주자감", ["주자감"]),
        ("03-3|def|중정대", ["중정대"]),
        ("03-3|def|중앙관제3성6부제", ["3성6부", "정당성", "선조성", "중대성", "대내상"]),
        ("03-3|def|지방행정5경15부62주", ["5경15부", "5경과15부"]),
        ("04-2|def|5도와양계", ["5도양계", "5도와양계", "양계", "안찰사"]),
        ("04-2|def|삼사", ["삼사"]),
        ("04-2|def|경기와3경", ["3경", "혜음령"]),
        ("07-1|def|전국척화비건립", ["척화비"]),
        ("09-5|def|제24회서울올림픽개최", ["서울올림픽"]),
    ]
    for k, kws in spot:
        v = bm.get(k, {"c": [], "r": []})
        mapped = set(v["c"] + v["r"])
        raw_hits = {qid for qid, txt in exam_raw.items() if any(w in txt for w in kws)}
        missed = sorted(raw_hits - mapped)
        extra = sorted(mapped - raw_hits)
        print(f"  {k}: 매핑 {len(mapped)} (c={len(v['c'])}, r={len(v['r'])}) | 원문 {len(raw_hits)} | 누락 {len(missed)} {missed[:5]} | 원문외(해설기반) {len(extra)} {extra[:5]}")


if __name__ == "__main__":
    main()
