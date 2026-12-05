"""AI 배지 배정(assign-XX.txt) → 화면용 배지 지도(data/annotations/badge-map.js)

배지 → 기출 문제 연결을 'AI가 문제를 읽고 판단한 배정'으로 만듭니다.
아직 배정하지 않은 문제는 키워드 방식 결과(build_badge_map.py → badge-map-keyword.js)를 그대로 씁니다.

assign-XX.txt 구조
  ## 문제번호            ← 그 문제의 '모든' 배지 연결을 AI가 정함 (키워드 연결은 버림)
  위치 | 배지 ; 배지
  # === 다른 시대 문제: XX 배지 연결만 ===   ← 이 줄 아래는 'XX 주제 배지와의 연결만' AI가 정함
  ## 문제번호
  위치 | 배지 ...            (배지 없이 '-' 만 쓰면 그 문제는 XX 배지와 연결 없음)

  배지는 이름(주제ID:정규화제목) 또는 버튼 번호(buttons.csv, 예: 01-1-K06)로 적습니다.

결과 badge-map.js 값: {"c": [직접 출제 문제], "r": [선지 등장 문제], "m": {문제: [위치...]}}
  m 은 미리보기에서 '이 주제와 관련된 줄'을 강조할 때 씁니다.
  "img": 1 은 사진 비교 버튼이 유물 목록 대신 이 배정을 쓴다는 표시입니다.

함정 상자 버튼은 따로 traps-XX.txt 에 적습니다 (## 버튼번호 제목 / 문제번호 | 강조할 줄 ...).

번호 방식으로 쓴 파일은 전체 배정 문제마다 지문 · c1~c5 줄이 모두 있는지 검사하고,
줄별 상태표(link-status-XX.csv: 연결됨 / 버튼 없음 / 미확인)를 만듭니다.

사용: python pipeline/build_badge_assign.py
"""
import csv
import glob
import json
import os
import re
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from badge_catalog import load_catalog  # noqa: E402
from build_badge_map import norm  # noqa: E402
from button_registry import load_registry  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "pipeline", "annotations_src")
KW_JS = os.path.join(ROOT, "data", "annotations", "badge-map-keyword.js")
OUT_JS = os.path.join(ROOT, "data", "annotations", "badge-map.js")
REPORT = os.path.join(SRC, "assign-report.txt")
# 번호 방식 배정을 마친 시대 — 이 시대의 사진 비교 버튼은 화면에서 배정 결과를 씀
IMG_LINK_ERAS = {"01", "02"}
ID_RE = re.compile(r"^\d\d-\d-[DKCPM]\d+[!?]?$")


def trap_links(registry, exams, errors):
    """traps-XX.txt → {연결키: {"c": [문제], "r": [], "m": {문제: [강조할 줄]}}}"""
    out = {}
    for f in sorted(glob.glob(os.path.join(SRC, "traps-[0-9]*.txt"))):
        base, key = os.path.basename(f), None
        for n, raw in enumerate(open(f, encoding="utf-8"), 1):
            line = raw.strip()
            m = re.match(r"^##\s*(\d\d-\d-T\d+)", line)
            if m:
                r = registry.get(m.group(1))
                key = r["연결키"] if r else None
                if not r:
                    errors.append(f"{base}:{n} 없는 함정 번호 '{m.group(1)}' — python pipeline/button_registry.py 실행")
                continue
            if not line or line.startswith("#") or not key:
                continue
            qid, _, rest = [x.strip() for x in line.partition("|")]
            # 낱말에 빈칸이 있어도 되도록 s: · c번호 앞에서만 나눔
            ats = [a.strip() for a in re.split(r"\s+(?=s\b|s:|c[1-5]\b|a\b)", rest) if a.strip()]
            bad = [a for a in ats if not re.match(r"^(a|s(:.+)?|c[1-5])$", a)]
            if qid not in exams or bad:
                errors.append(f"{base}:{n} 문제번호나 줄 표시 오류: {line}")
                continue
            v = out.setdefault(key, {"c": [], "r": [], "m": {}})
            if qid not in v["c"]:
                v["c"].append(qid)
            v["m"][qid] = ats
    return out


def line_status(path, ents_by_q, registry, exams):
    """번호 방식 파일의 전체 배정 → 줄별 상태표. 반환: 빠진 줄 목록"""
    allq = json.load(open(os.path.join(ROOT, "data", "text", "all-questions.json"), encoding="utf-8"))
    allq = {q["id"]: q for q in (allq if isinstance(allq, list) else allq["questions"])}
    rows, missing = [], []
    for qid, ents in ents_by_q.items():
        if qid not in exams:
            continue
        stim = [e for e in ents if e[0] == "a" or e[0].startswith("s")]
        slots = [(e[0], e[1]) for e in stim] or [("지문", None)]
        for i in range(1, 6):
            hit = [r for at, refs, _ in ents if at == f"c{i}" for r in refs]
            slots.append((f"c{i}", hit if any(at == f"c{i}" for at, _, _ in ents) else None))
        choices = {f"c{c['index']}": c["text"] for c in allq.get(qid, {}).get("choices", [])}
        for at, refs in slots:
            state = "미확인" if refs is None else ("연결됨" if refs else "버튼 없음")
            if refs is None:
                missing.append(f"{qid} {at}")
            ids = [r.rstrip("!?").strip() for r in refs or []]
            rows.append({
                "문제": qid, "줄": at, "정답": "정답" if at == f"c{exams[qid]['answer']}" else "",
                "내용": choices.get(at, ""), "상태": state, "버튼번호": " ; ".join(ids),
                "버튼이름": " ; ".join(registry[i]["이름"] for i in ids if i in registry),
            })
    out = os.path.join(SRC, os.path.basename(path).replace("assign-", "link-status-").replace(".txt", ".csv"))
    with open(out, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, ["문제", "줄", "정답", "내용", "상태", "버튼번호", "버튼이름"])
        w.writeheader()
        w.writerows(rows)
    return missing


def extra_links(out, registry, errors):
    """extra-marks.txt 의 버튼 칸에 적힌 버튼의 '관련 줄'에 지문 낱말(s:낱말)이나 선지(c1~c5)를 더함"""
    path = os.path.join(SRC, "extra-marks.txt")
    if not os.path.exists(path):
        return
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        p = [x.strip() for x in raw.split("|")]
        if raw.startswith("#") or len(p) < 4 or not re.match(r"^(s|c[1-5])$", p[1]):
            continue
        for bid in [b.strip() for b in p[3].split(";") if b.strip()]:
            r = registry.get(bid)
            v = out.get(r["연결키"]) if r else None
            if not v or p[0] not in v["c"] + v["r"]:
                errors.append(f"extra-marks.txt:{n} {p[0]} 는 버튼 {bid} 에 연결된 문제가 아님")
                continue
            ms = v.setdefault("m", {}).setdefault(p[0], [])
            at = f"s:{p[2]}" if p[1] == "s" else p[1]
            if at not in ms:
                ms.append(at)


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
    registry = {r["번호"]: r for r in load_registry() if r["상태"] == "사용"}
    for bid, r in registry.items():
        by_ref[bid] = [r["연결키"]]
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
        refs_all = [r for ents in full.values() for _, refs, _ in ents for r in refs]
        if refs_all and all(ID_RE.match(r) for r in refs_all):  # 번호 방식 파일만 줄 검사
            for miss in line_status(f, full, registry, exams):
                errors.append(f"{base}: [미확인] {miss} 줄이 없음")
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
    for r in registry.values():
        if r["주제"][:2] in IMG_LINK_ERAS:
            out.setdefault(r["연결키"], {"c": [], "r": [], "m": {}})
            if r["종류"] == "사진비교":
                # 단어 검색으로 만든 예전 연결은 버리고 배정만 씀
                out[r["연결키"]] = {"c": [], "r": [], "m": {}, "img": 1}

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
                def keys_of(entries):
                    found = set()
                    for e in entries:
                        for r in e[1]:
                            rr = r.rstrip("!?").strip()
                            found.update(by_ref.get(rr) or by_ref.get(rr.split(":")[0] + ":" + norm(rr.split(":", 1)[-1])) or [])
                    return found
                lost = sorted(k for k in keys_of(ents) - keys_of(full_q[q][1]) if k.startswith(era + "-"))
                if lost:
                    notes.append(f"[부분배정무시] {q}: {base} 에서 정한 {', '.join(lost)} 연결이 {full_q[q][0]} 전체 배정에 없음 — 옮겨 적었는지 확인")
                continue
            drop(q, era)
            add(q, ents, base, era)

    out.update(trap_links(registry, exams, errors))
    extra_links(out, registry, errors)
    # 배정을 마친 시대의 버튼인데 연결이 없으면 '없음'으로 표시 (화면이 단어 검색으로 돌아가지 않게)
    for r in registry.values():
        v = out.get(r["연결키"])
        if r["주제"][:2] in IMG_LINK_ERAS and v is not None and not v["c"] and not v["r"] and r["종류"] != "사진비교":
            v["done"] = 1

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
