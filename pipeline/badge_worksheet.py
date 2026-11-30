"""배지 배정 작업표 만들기 — AI가 문제를 보고 배지를 판단할 때 쓰는 참고 자료

문제마다: 발문·정답, 해설 메모(a/s/c 줄), 그리고 지금 키워드 방식이 연결한 배지 후보(어느 줄에서 걸렸는지).
후보는 참고용일 뿐이고, 최종 판단은 AI가 문제 내용을 보고 합니다.

사용:
  python pipeline/badge_worksheet.py 03 출력.txt            → 03 시대 문제 전체 (모든 배지 후보)
  python pipeline/badge_worksheet.py 03 출력.txt --cross    → 다른 시대 문제 중 03 배지와 연결된 것 (03 배지 후보만)
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from badge_catalog import load_catalog  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "pipeline", "annotations_src")
HANGUL = re.compile(r"[가-힣A-Za-z0-9]")


def lj(p):
    s = open(p, encoding="utf-8").read()
    return json.loads(s[s.index("{"): s.rindex("}") + 1])


def load_notes():
    notes = {}
    for f in sorted(glob.glob(os.path.join(SRC, "era-*.txt"))):
        cur = None
        for line in open(f, encoding="utf-8"):
            m = re.match(r"^##\s*(\d\d-\d\d)", line)
            if m:
                cur = m.group(1)
                notes[cur] = []
                continue
            if line.startswith("#") or not cur:
                continue
            p = [x.strip() for x in line.split("|")]
            if len(p) >= 3:
                notes[cur].append((p[0], p[1], p[2]))
    return notes


def clean_hit(term, text):
    """띄어쓰기 경계를 넘지 않은 일치가 하나라도 있는가"""
    pat = r"\s*".join(map(re.escape, term))
    for m in re.finditer(pat, text):
        a, b = m.start(), m.end()
        left_mid = a > 0 and HANGUL.match(text[a - 1])
        crosses = bool(re.search(r"\s", m.group(0)))
        right_mid = b < len(text) and HANGUL.match(text[b])
        if not left_mid and not (crosses and right_mid):
            return True
    return False


def main():
    era, out = sys.argv[1], sys.argv[2]
    cross = "--cross" in sys.argv
    cat = {b["key"]: b for b in load_catalog()}
    bmap = lj(os.path.join(ROOT, "data", "annotations", "badge-map.js"))
    terms = json.load(open(os.path.join(SRC, "badge-terms-debug.json"), encoding="utf-8"))
    units = json.loads(open(os.path.join(ROOT, "data", "bundle", "units.js"), encoding="utf-8").read().split("=", 1)[1].strip().rstrip(";"))
    q_era = {q: e["id"] for e in units["eras"] for q in e["questions"]}
    corpus = json.load(open(os.path.join(ROOT, "data", "text", "era_corpus.json"), encoding="utf-8"))
    stem, choice = {}, defaultdict(dict)
    for e in corpus["eras"]:
        for t in e["themes"]:
            for a in t["items"]:
                if a["kind"] == "stimulus":
                    stem[a["questionId"]] = (a.get("stem") or "", a["text"])
                else:
                    m = re.search(r":c(\d)$", a["atomId"])
                    if m:
                        choice[a["questionId"]][f"c{m.group(1)}"] = a["text"]
    ans = {}
    for f in glob.glob(os.path.join(ROOT, "data", "exams", "exam-*.json")):
        for q in json.load(open(f, encoding="utf-8"))["questions"]:
            ans[q["id"]] = q["answer"]
    notes = load_notes()

    links = defaultdict(list)  # qid -> [(key, kind c/r)]
    for k, v in bmap.items():
        for q in v["c"]:
            links[q].append((k, "직접"))
        for q in v["r"]:
            links[q].append((k, "선지"))

    if cross:
        qids = sorted({q for q, ls in links.items() if q_era.get(q) != era and any(k.startswith(era + "-") for k, _ in ls)},
                      key=lambda q: (-int(q[:2]), int(q[3:])))
    else:
        qids = [q for q in units["eras"][int(era) - 1]["questions"]]

    lines = []
    for q in qids:
        st, stim = stem.get(q, ("", ""))
        lines.append(f"### {q} [시대 {q_era.get(q)}] 정답 {ans.get(q)}")
        lines.append(f"발문: {st}")
        lines.append("지문: " + re.sub(r"\s+", " ", stim)[:260])
        for at, kw, note in notes.get(q, []):
            ct = ""
            if at.startswith("c") and at in choice.get(q, {}):
                ct = "  「" + re.sub(r"\s+", " ", choice[q][at])[:60] + "」"
            lines.append(f"  {at:3} | {kw} → {note}{ct}")
        cands = [(k, kd) for k, kd in links.get(q, []) if (not cross or k.startswith(era + "-"))]
        if cands:
            lines.append("  [키워드 후보]")
            for k, kd in cands:
                b = cat.get(k, {})
                where = []
                for t in terms.get(k, []):
                    for at, kw, note in notes.get(q, []):
                        txt = kw + " " + note + " " + choice.get(q, {}).get(at, "")
                        if clean_hit(t, txt):
                            where.append(at)
                    if clean_hit(t, stim):
                        where.append("지문")
                where = sorted(set(where)) or ["?(경계넘음/메모설명)"]
                lines.append(f"    - {k.split('|')[0]}:{k.split('|')[2]} [{kd}] ← {','.join(where)} | {b.get('title','')[:40]}")
        lines.append("")
    open(out, "w", encoding="utf-8").write("\n".join(lines))
    print(f"{len(qids)}문제 → {out}")


if __name__ == "__main__":
    main()
