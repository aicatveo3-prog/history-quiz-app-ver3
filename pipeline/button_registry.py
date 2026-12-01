"""이론정리 버튼 대장 만들기 — 출제 횟수 버튼마다 고유번호 · 이름 · 태그 (화면에는 안 보이는 데이터)

번호 = "주제ID-종류순번"   D 개념 · K 단서 · C 비교(글자) · P 비교(사진) · M 지도 · T 함정 상자
함정(T) 버튼은 연결표(traps-XX.txt)가 있는 시대에만 만듭니다.
한 번 붙인 번호는 바꾸지 않습니다. 다시 실행하면
  - 연결키(제목)가 그대로인 버튼은 번호 유지
  - 새 버튼은 그 주제 · 종류의 다음 번호
  - 사라진 버튼은 지우지 않고 상태를 '없어짐'으로 (제목을 고친 경우: 그 줄의 연결키를 새 제목으로 직접 고치면 번호가 이어짐)

결과: pipeline/annotations_src/buttons.csv  (엑셀에서 열 수 있음)
사용: python pipeline/button_registry.py
"""
import csv
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_badge_map import THEORY_DIR, norm, split_paren  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "pipeline", "annotations_src", "buttons.csv")
COLS = ["번호", "종류", "주제", "주제이름", "이름", "태그", "설명", "연결키", "상태"]
KINDS = {"D": "개념", "K": "단서", "C": "비교", "P": "사진비교", "M": "지도", "T": "함정"}


def js_split_paren(s):
    """js/theory.js 의 splitParen 과 같은 규칙"""
    m = re.match(r"^(.+?)\s*\(([^()]+)\)\s*$", str(s))
    return (m.group(1).strip(), m.group(2).strip()) if m else (str(s), "")


def find_artifact(label, arts):
    """js/theory.js 의 findArtifactForLabel 과 같은 규칙 — 비교 칸에 사진이 붙는지 판단"""
    n = lambda s: re.sub(r"[\s()·\-]", "", str(s or ""))
    q = n(label)
    if len(q) < 3:
        return None
    best = None
    for a in arts:
        an = n(a["name"])
        if (an == q or q in an) and (best is None or len(an) < len(n(best["name"]))):
            best = a
    if best:
        return best
    tokens = [t for t in str(label).split() if len(t) >= 2]
    if len(tokens) >= 2:
        for a in arts:
            if all(n(t) in n(a["name"]) for t in tokens):
                return a
    return None


def load_artifacts():
    s = open(os.path.join(ROOT, "data", "bundle", "artifacts.js"), encoding="utf-8").read()
    return json.loads(s[s.index("{"): s.rindex("}") + 1]).get("items", [])


def sitemap_sites():
    """js/theory-sitemap.js 에서 출제 횟수가 있는 지도 항목 → {시대 key: [(이름, 설명)]}"""
    s = open(os.path.join(ROOT, "js", "theory-sitemap.js"), encoding="utf-8").read()
    block = s[s.index("const ERAS"): s.index("const esc")]
    out = {}
    for part in re.split(r'(?=\bkey: ")', block)[1:]:
        key = re.match(r'key: "(\w+)"', part).group(1)
        items = []
        for line in part.splitlines():
            m = re.search(r'\{ name: "([^"]+)".*?\bq: (\d+)', line)
            if m and int(m.group(2)):
                d = re.search(r'desc: "([^"]*)"', line)
                items.append((m.group(1), d.group(1) if d else "중국 화폐 → 중국과 교역"))
        out[key] = items
    return out


def screen_buttons():
    """화면에 나오는 버튼을 화면과 같은 순서 · 규칙으로 → [{kind, topic, topicName, eraName, name, desc, key}]"""
    arts = load_artifacts()
    sites = sitemap_sites()
    site_of = [("구석기 시대", "paleo"), ("신석기 시대", "neo"), ("청동기 시대", "bronze"), ("철기 시대", "iron")]
    out = []
    for fn in sorted(glob.glob(os.path.join(THEORY_DIR, "*.json"))):
        d = json.load(open(fn, encoding="utf-8"))
        tid = d["id"]
        base = {"topic": tid, "topicName": d.get("title", ""), "eraName": d.get("eraName", "")}

        def add(kind, name, desc, keykind, keytext):
            out.append({**base, "kind": kind, "name": name.strip(), "desc": desc, "key": f"{tid}|{keykind}|{norm(keytext)}"})

        for sec in d.get("sections", []):
            for prefix, k in site_of:
                if str(sec.get("title", "")).strip().startswith(prefix):
                    for name, desc in sites.get(k, []):
                        add("M", name, desc, "sm", name)
            for b in sec.get("bullets") or []:
                if b.get("freq") in (None, ""):
                    continue
                main = split_paren(b.get("term", ""))[0]
                desc = b.get("desc")
                lead = desc.get("lead", "") if isinstance(desc, dict) else desc
                add("D", b.get("term", ""), str(lead or ""), "def", main)
        for c in d.get("clues", []):
            if c.get("freq") in (None, ""):
                continue
            kws = re.split(r"\s*·\s*", str(c.get("keyword", "")))
            add("K", " · ".join(kws), str(c.get("meaning", "")), "clue", "".join(kws))
        for tr in d.get("traps", []):
            detail = str(tr.get("detail", ""))
            if "↔" not in detail:
                continue
            items = [js_split_paren(p) for p in re.split(r"\s*↔\s*", detail)]
            matched = [find_artifact(m, arts) for m, _ in items]
            visual = sum(1 for a in matched if a) >= 2
            for (main, sub), art in zip(items, matched):
                fm = re.search(r"\s*·\s*(?:오답\s*)?(\d+)\s*회\s*$", sub)
                if not fm and not (visual and art and art.get("appearanceCount")):
                    continue
                if fm:
                    sub = sub[: fm.start()].strip()
                add("P" if visual and art else "C", main, " — ".join(x for x in (tr.get("title", ""), sub) if x), "cmp", main)
        if os.path.exists(os.path.join(ROOT, "pipeline", "annotations_src", f"traps-{tid[:2]}.txt")):
            for tr in d.get("traps", []):
                add("T", str(tr.get("title", "")), str(tr.get("detail", "")), "trap", str(tr.get("title", "")))
    return out


def tags_of(b):
    words = [w.strip() for w in re.split(r"\s*[·,/()→—]\s*|\s+과\s+|\s+와\s+", b["name"]) if len(w.strip()) >= 2]
    topic = [w.strip() for w in re.split(r"\s*·\s*", b["eraName"]) if w.strip()]
    seen, out = set(), []
    for t in topic + [b["topicName"], KINDS[b["kind"]]] + words:
        if t and t not in seen:
            seen.add(t)
            out.append(t)
    return ";".join(out)


def load_registry():
    if not os.path.exists(OUT):
        return []
    return list(csv.DictReader(open(OUT, encoding="utf-8-sig", newline="")))


def main():
    old = load_registry()
    pool = defaultdict(list)  # (연결키, 종류) → 기존 번호들 (같은 제목이 두 곳이면 순서대로)
    top = Counter()
    for r in old:
        pool[(r["연결키"], r["번호"].split("-")[2][0])].append(r)
        t, k = r["번호"].rsplit("-", 1)[0], r["번호"].rsplit("-", 1)[1]
        top[(t, k[0])] = max(top[(t, k[0])], int(k[1:]))
    rows, used, new = [], set(), 0
    for b in screen_buttons():
        cand = pool.get((b["key"], b["kind"]))
        if cand:
            bid = cand.pop(0)["번호"]
        else:
            top[(b["topic"], b["kind"])] += 1
            bid = f"{b['topic']}-{b['kind']}{top[(b['topic'], b['kind'])]:02d}"
            new += 1
        used.add(bid)
        rows.append({"번호": bid, "종류": KINDS[b["kind"]], "주제": b["topic"], "주제이름": b["topicName"], "이름": b["name"],
                     "태그": tags_of(b), "설명": b["desc"], "연결키": b["key"], "상태": "사용"})
    gone = [dict(r, 상태="없어짐") for r in old if r["번호"] not in used]
    rows = sorted(rows + gone, key=lambda r: (r["번호"].rsplit("-", 1)[0], "MDKCPT".index(r["번호"].rsplit("-", 1)[1][0]), r["번호"]))
    with open(OUT, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, COLS)
        w.writeheader()
        w.writerows(rows)
    live = [r for r in rows if r["상태"] == "사용"]
    dup = [k for k, n in Counter(r["연결키"] for r in live).items() if n > 1]
    print(f"버튼 {len(live)}개 (새 번호 {new} · 없어짐 {len(gone)}) → {os.path.relpath(OUT, ROOT)}")
    print("  " + " · ".join(f"{k} {n}" for k, n in Counter(r["종류"] for r in live).items()))
    if dup:
        print("  같은 제목을 함께 쓰는 연결키:", ", ".join(dup))


if __name__ == "__main__":
    main()
