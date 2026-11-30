"""
단서 메모 자동 검사 (사람이 검수하기 전에 의심스러운 곳을 골라냄)

1) 같은 단어, 같은 설명: 여러 문제에서 같은 핵심어를 다른 나라·시대로 설명했는지
2) 정답 일치: 정답 선지의 설명이 '찾는 것 → 답'과 맞는지
3) 형식: 문제마다 a 줄이 있는지, 정답 선지 메모가 있는지

사용: python pipeline/check_annotations.py            (모든 시대)
      python pipeline/check_annotations.py 02         (그 시대만 2·3번 검사, 1번은 전체 대조)
"""
import glob
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_annotations import SRC, load_exams, nrm, parse_src  # noqa: E402

# 시점·위치를 말하는 설명(같은 단어라도 문제마다 달라도 되는 것)은 1번 검사에서 뺌
CONTEXTUAL = re.compile(r"\((가|나|다|라|마)\)|^\(|#\d|이전|이후|사이|옳음|✗|✓|^\d{2,4}|^[ㄱ-ㅎ] ·")


def head(note):
    return re.split(r"\s·\s|\s\(|→", note)[0].strip()


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    files = sorted(glob.glob(os.path.join(SRC, "era-*.txt")))
    exams = load_exams()
    gloss = defaultdict(lambda: defaultdict(list))
    issues = []
    for f in files:
        era = re.search(r"era-(\d+)\.txt", f).group(1)
        data = parse_src(f)
        for qid, marks in data.items():
            for m in marks:
                if m["at"] == "a" or CONTEXTUAL.search(m["note"]):
                    continue
                gloss[nrm(m["kw"])][head(m["note"])].append(qid)
            if only and era != only:
                continue
            find = next((m for m in marks if m["at"] == "a"), None)
            q = exams.get(qid)
            if not find:
                issues.append(f"[형식] {qid}: a 줄(찾는 것 → 답) 없음")
            if not q:
                continue
            ac = f"c{q['answer']}"
            am = next((m for m in marks if m["at"] == ac), None)
            if not am:
                issues.append(f"[형식] {qid}: 정답 선지({ac}) 메모 없음")
                continue
            # 2) 정답 일치: a의 답에 나오는 이름(2글자 이상) 중 하나가 정답 설명/핵심어에 있어야 함
            if find and not re.search(r"순서|사이|시기|옳지 않은|적절하지 않은|장면|배경|상황|사건|영향", find["kw"]):
                toks = [t for t in re.split(r"[\s·,()/~→]+", find["note"]) if len(t) >= 2 and not re.match(r"^\d", t)]
                hay = nrm(am["note"] + am["kw"])
                if toks and not any(nrm(t) in hay for t in toks):
                    issues.append(f"[정답] {qid}: 답 '{find['note']}' ↔ 정답 {ac} '{am['kw']} → {am['note']}'")
            if "✗" in am["note"] and not re.search(r"옳지 않은|적절하지 않은", find["kw"] if find else ""):
                issues.append(f"[정답] {qid}: 정답 선지 설명에 ✗ 표시가 있음")
    # 1) 같은 단어, 다른 설명
    for kw, heads in sorted(gloss.items()):
        if len(heads) > 1:
            # 한쪽 머리가 다른 쪽을 포함하면(예: '고구려' ⊂ '고구려 소수림왕') 같은 것으로 봄
            hs = sorted(heads, key=len)
            base = [h for h in hs if not any(o != h and nrm(o) in nrm(h) for o in hs)]
            if len(base) > 1:
                detail = " / ".join(f"{h}: {', '.join(sorted(set(v))[:4])}" for h, v in heads.items())
                issues.append(f"[같은 단어] '{kw}' → {detail}")
    print("\n".join(issues) if issues else "문제 없음")
    print(f"\n총 {len(issues)}건")


if __name__ == "__main__":
    main()
