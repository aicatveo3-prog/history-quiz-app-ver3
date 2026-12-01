"""문제 작업표 — 한 문제를 지문 · 선지 5줄로 펼쳐, 버튼 번호를 배정할 때 보는 자료

문제마다: 발문 · 지문 · 선지 원문, 해설 메모의 핵심어, 지금 연결된 버튼 후보(참고용),
다른 시대 연결표에서 먼저 정해 둔 연결(있으면 옮겨 적어야 함).

사용:
  python pipeline/question_worksheet.py 01 출력.txt            → 01 시대 문제 전체 + 01 버튼 목록
  python pipeline/question_worksheet.py 01 출력.txt --cross    → 다른 시대 문제 중 01 버튼과 연결될 만한 것
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_badge_assign import SRC, ROOT, parse, lj  # noqa: E402
from button_registry import load_artifacts, load_registry  # noqa: E402


def short(s, n):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def load_marks():
    """era-XX.txt → {문제: [(위치, 핵심어, 설명)]}"""
    out = {}
    for f in sorted(glob.glob(os.path.join(SRC, "era-*.txt"))):
        cur = None
        for line in open(f, encoding="utf-8"):
            m = re.match(r"^##\s*(\d\d-\d\d)", line)
            if m:
                cur = m.group(1)
                out[cur] = []
            elif cur and not line.startswith("#"):
                p = [x.strip() for x in line.split("|")]
                if len(p) >= 3:
                    out[cur].append((p[0], p[1], p[2]))
    return out


def main():
    era, out = sys.argv[1], sys.argv[2]
    cross = "--cross" in sys.argv
    reg = [r for r in load_registry() if r["상태"] == "사용"]
    by_key = defaultdict(list)
    for r in reg:
        by_key[r["연결키"]].append(r)
    units = json.loads(open(os.path.join(ROOT, "data", "bundle", "units.js"), encoding="utf-8").read().split("=", 1)[1].strip().rstrip(";"))
    q_era = {q: e["id"] for e in units["eras"] for q in e["questions"]}
    allq = json.load(open(os.path.join(ROOT, "data", "text", "all-questions.json"), encoding="utf-8"))
    allq = {q["id"]: q for q in (allq if isinstance(allq, list) else allq["questions"])}
    marks = load_marks()
    bmap = lj(os.path.join(ROOT, "data", "annotations", "badge-map.js"))
    links = defaultdict(list)
    for k, v in bmap.items():
        for kind, ids in (("직접", v["c"]), ("선지", v["r"])):
            for q in ids:
                for r in by_key.get(k, []):
                    links[q].append((r, kind))
    # 이 시대 사진 비교 버튼은 지도에 없으므로 유물 DB의 문제 목록을 후보로
    arts = {a["name"]: a for a in load_artifacts()}
    for r in reg:
        if r["종류"] == "사진비교" and r["주제"].startswith(era + "-"):
            for name, a in arts.items():
                if r["이름"] in name or name in r["이름"]:
                    for q in a.get("questions", []):
                        if (r, "유물") not in links[q]:
                            links[q].append((r, "유물"))
    prior = defaultdict(list)  # 다른 파일의 부분 배정
    for f in sorted(glob.glob(os.path.join(SRC, "assign-[0-9]*.txt"))):
        _, partial, pe = parse(f)
        for q, ents in partial.items():
            prior[q] += [(os.path.basename(f), at, refs) for at, refs, _ in ents]

    lines = []
    if cross:
        qids = sorted({q for q, ls in links.items() if q_era.get(q) != era and any(r["주제"].startswith(era + "-") for r, _ in ls)},
                      key=lambda q: (-int(q[:2]), int(q[3:])))
    else:
        qids = units["eras"][int(era) - 1]["questions"]
        topic = None
        for r in reg:
            if not r["주제"].startswith(era + "-"):
                continue
            if r["주제"] != topic:
                topic = r["주제"]
                lines.append(f"\n== {topic} {r['주제이름']}")
            lines.append(f"{r['번호']} {short(r['이름'], 48)} :: {short(r['설명'], 60)}")
        lines.append("")
    for q in qids:
        d = allq[q]
        choices = {f"c{c['index']}": c["text"] for c in d.get("choices", [])}
        ms = marks.get(q, [])
        cands = [(r, k) for r, k in links.get(q, []) if not cross or r["주제"].startswith(era + "-")]
        lines.append(f"### {q} [시대 {q_era.get(q)}] 정답 {d.get('answer')}")
        lines.append(f"발문: {d.get('stem')}")
        lines.append("지문: " + short(d.get("stimulus"), 200 if cross else 420))
        for at in ("a", "s"):
            for a, kw, note in ms:
                if a == at:
                    lines.append(f"  {a} | {kw} → {note}")
        for i in range(1, 6):
            at = f"c{i}"
            memo = " / ".join(f"{kw} → {note}" for a, kw, note in ms if a == at)
            lines.append(f"  {at} 「{short(choices.get(at), 70)}」 {memo}")
        if cands:
            lines.append("  후보: " + " ; ".join(f"{r['번호']}({k}){short(r['이름'], 18)}" for r, k in sorted(cands, key=lambda x: x[0]["번호"])
                                             if cross or not r["주제"].startswith(era + "-")))
        for base, at, refs in prior.get(q, []):
            lines.append(f"  먼저 정한 연결({base}): {at} | {' ; '.join(refs) or '-'}")
        lines.append("")
    open(out, "w", encoding="utf-8").write("\n".join(lines))
    print(f"{len(qids)}문제 → {out}")


if __name__ == "__main__":
    main()
