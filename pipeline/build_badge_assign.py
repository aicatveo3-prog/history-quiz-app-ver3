"""AI 배지 배정(assign-XX.txt) → 화면용 배지 지도(data/annotations/badge-map.js)

배지 → 기출 문제 연결을 'AI가 문제를 읽고 판단한 배정'으로 만듭니다.
아직 배정하지 않은 문제는 키워드 방식 결과(build_badge_map.py → badge-map-keyword.js)를 그대로 씁니다.

assign-XX.txt 구조
  ## 문제번호            ← 그 문제의 '모든' 배지 연결을 AI가 정함 (키워드 연결은 버림)
  위치 | 배지 ; 배지
  # === 다른 시대 문제: XX 배지 연결만 ===   ← 이 줄 아래는 'XX 주제 배지와의 연결만' AI가 정함
  ## 문제번호
  위치 | 배지 ...            (배지 없이 '-' 만 쓰면 그 문제는 XX 배지와 연결 없음)

결과 badge-map.js 값: {"c": [직접 출제 문제], "r": [선지 등장 문제], "m": {문제: [위치...]}}
  m 은 미리보기에서 '이 주제와 관련된 줄'을 강조할 때 씁니다.

사용: python pipeline/build_badge_assign.py
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from badge_catalog import load_catalog  # noqa: E402
from build_badge_map import norm  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "pipeline", "annotations_src")
KW_JS = os.path.join(ROOT, "data", "annotations", "badge-map-keyword.js")
OUT_JS = os.path.join(ROOT, "data", "annotations", "badge-map.js")
REPORT = os.path.join(SRC, "assign-report.txt")


def lj(p):
    s = open(p, encoding="utf-8").read()
    return json.loads(s[s.index("{"): s.rindex("}") + 1])


def qsort(q):
    return (-int(q[:2]), int(q[3:]))


def parse(path):
    """→ full: {qid: [(at, [refs])]}, partial: {qid: [(at, [refs])]}, partial_era"""
    full, partial, part_era, cur, mode = {}, {}, None, None, "full"
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.strip()
        m = re.match(r"^#\s*===\s*다른 시대 문제:\s*(\d\d)", line)
        if m:
            mode, part_era = "partial", m.group(1)
            continue
        if not line or line.startswith("#") and not line.startswith("##"):
            continue
        m = re.match(r"^##\s*(\d\d-\d\d)", line)
        if m:
            cur = m.group(1)
            (full if mode == "full" else partial).setdefault(cur, [])
            continue
        if "|" not in line or not cur:
            continue
        at, refs = [x.strip() for x in line.split("|", 1)]
        refs = [r.strip() for r in refs.split(";") if r.strip() and r.strip() != "-"]
        (full if mode == "full" else partial)[cur].append((at, refs, n))
    return full, partial, part_era


def main():
    cat = load_catalog()
    by_ref = defaultdict(list)
    for b in cat:
        by_ref[f"{b['topic']}:{b['key'].split('|', 2)[2]}"].append(b["key"])
        by_ref[b["key"]].append(b["key"])
    exams = {}
    for f in glob.glob(os.path.join(ROOT, "data", "exams", "exam-*.json")):
        for q in json.load(open(f, encoding="utf-8"))["questions"]:
            exams[q["id"]] = q
    if not os.path.exists(KW_JS):
        sys.exit("badge-map-keyword.js 가 없습니다. 먼저 python pipeline/build_badge_map.py 를 실행하세요.")
    kw = lj(KW_JS)

    errors, notes = [], []
    full_q, part_q = {}, defaultdict(dict)  # part_q[era][qid] = entries
    for f in sorted(glob.glob(os.path.join(SRC, "assign-*.txt"))):
        full, partial, pe = parse(f)
        base = os.path.basename(f)
        for q, ents in full.items():
            if q in full_q:
                errors.append(f"{base}: {q} 가 다른 파일에도 전체 배정으로 있음")
            full_q[q] = (base, ents)
        for q, ents in partial.items():
            part_q[pe][q] = (base, ents)

    # 결과 지도: 키워드 지도에서 시작해, AI가 정한 부분을 지우고 채움
    out = {k: {"c": list(v["c"]), "r": list(v["r"]), "m": {}} for k, v in kw.items()}
    for b in cat:
        out.setdefault(b["key"], {"c": [], "r": [], "m": {}})

    def drop(qid, only_era=None):
        for k, v in out.items():
            if only_era and not k.startswith(only_era + "-"):
                continue
            if qid in v["c"]:
                v["c"].remove(qid)
            if qid in v["r"]:
                v["r"].remove(qid)
            v["m"].pop(qid, None)

    def add(qid, ents, base, only_era=None):
        q = exams.get(qid)
        if not q:
            errors.append(f"{base}: {qid} 라는 문제가 없음")
            return
        ans = f"c{q['answer']}"
        for at, refs, ln in ents:
            if not re.match(r"^(a|s(:.+)?|c[1-5])$", at):
                errors.append(f"{base}:{ln} {qid} 위치 '{at}' 형식 오류")
                continue
            for r in refs:
                force = r[-1] if r[-1] in "!?" else ""
                rr = r.rstrip("!?").strip()
                keys = by_ref.get(rr) or by_ref.get(rr.split(":")[0] + ":" + norm(rr.split(":", 1)[-1]))
                if not keys:
                    errors.append(f"{base}:{ln} {qid} 없는 배지 '{rr}'")
                    continue
                for k in keys:
                    if only_era and not k.startswith(only_era + "-"):
                        errors.append(f"{base}:{ln} {qid} '{rr}' 는 {only_era} 배지가 아님 (다른 시대 칸)")
                        continue
                    direct = force == "!" or (force != "?" and (at == "a" or at.startswith("s") or at == ans))
                    v = out[k]
                    if direct:
                        if qid in v["r"]:
                            v["r"].remove(qid)
                        if qid not in v["c"]:
                            v["c"].append(qid)
                    elif qid not in v["c"] and qid not in v["r"]:
                        v["r"].append(qid)
                    ms = v["m"].setdefault(qid, [])
                    if at not in ms:
                        ms.append(at)

    for q, (base, ents) in full_q.items():
        drop(q)
        add(q, ents, base)
    for era, qs in part_q.items():
        for q, (base, ents) in qs.items():
            if q in full_q:
                # 그 문제의 시대 배정이 끝났으면 그쪽이 우선 — 단, 앞서 정한 era 배지 연결이 빠졌으면 알려 줌
                had = {r.rstrip("!?").strip().split(":")[0] for _, refs, _ in ents for r in refs}
                has = {r.rstrip("!?").strip().split(":")[0] for _, refs, _ in full_q[q][1] for r in refs}
                lost = sorted(t for t in had if t.startswith(era + "-") and t not in has)
                if lost:
                    notes.append(f"[부분배정무시] {q}: {base} 에서 정한 {', '.join(lost)} 연결이 {full_q[q][0]} 전체 배정에 없음 — 옮겨 적었는지 확인")
                continue
            drop(q, era)
            add(q, ents, base, era)

    for v in out.values():
        v["c"].sort(key=qsort)
        v["r"].sort(key=qsort)
        if not v["m"]:
            del v["m"]
    open(OUT_JS, "w", encoding="utf-8").write(
        "window.__KHPT_BADGE_MAP__ = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")

    # 보고: 배정 시대 배지 중 문제 0개 / 배지 숫자와 크게 다른 것
    done_eras = sorted({b.split("-")[1].split(".")[0] for b in glob.glob(os.path.join(SRC, "assign-*.txt"))})
    for b in cat:
        if b["topic"][:2] not in done_eras or b["kind"] == "sm":
            continue
        v = out[b["key"]]
        n = len(v["c"]) + len(v["r"])
        m = re.search(r"(\d+)", b["freq"])
        exp = int(m.group(1)) if m else 0
        if n == 0:
            notes.append(f"[0문제] {b['key']} (배지 {b['freq']})")
        elif exp and (n > exp * 2 + 4 or n * 2 + 2 < exp):
            notes.append(f"[숫자차이] {b['key']} 배지 {exp}회 ↔ 배정 {n}문제 (직접 {len(v['c'])} · 선지 {len(v['r'])})")
    open(REPORT, "w", encoding="utf-8").write("\n".join(errors + [""] + notes) + "\n")
    print(f"전체 배정 {len(full_q)}문제 · 부분 배정 {sum(len(x) for x in part_q.values())}문제 → {os.path.relpath(OUT_JS, ROOT)}")
    print(f"오류 {len(errors)}건 · 확인할 것 {len(notes)}건 → {os.path.relpath(REPORT, ROOT)}")
    for e in errors[:40]:
        print("  ", e)


if __name__ == "__main__":
    main()
