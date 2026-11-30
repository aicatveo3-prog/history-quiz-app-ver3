"""이론정리 배지(출제 횟수 버튼) 목록 만들기 — AI가 문제를 배지에 배정할 때 보는 '후보표'

배지 키 규칙은 build_badge_map.py 와 같습니다: "{주제ID}|{종류}|{정규화한 제목}"
  def  = 개념 카드 제목 옆 배지
  clue = '시험지에 이 표현이 보이면' 키워드 배지
  cmp  = 오답 함정 비교(글자) 배지
  sm   = 선사 유적 지도 목록 배지

사용:
  python pipeline/badge_catalog.py            → 모든 배지를 JSON으로 (다른 스크립트가 import)
  python pipeline/badge_catalog.py 03 [파일]   → 그 시대 주제의 배지를 사람이 읽기 좋은 표로
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_badge_map import THEORY_DIR, norm, split_paren  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SM_ITEMS = [
    ("01-1", "연천 전곡리"), ("01-1", "공주 석장리"), ("01-1", "웅기 굴포리"), ("01-1", "단양 수양개"),
    ("01-1", "서울 암사동"), ("01-1", "양양 오산리"), ("01-1", "부산 동삼동"), ("01-1", "통영 상노대도"),
    ("01-1", "여수 안도"), ("01-2", "부여 송국리"), ("01-2", "여주 흔암리"), ("01-2", "울주 검단리"),
    ("01-2", "고창 고인돌"), ("01-2", "화순 고인돌"), ("01-2", "명도전"), ("01-2", "반량전"), ("01-2", "오수전"),
]


def short(s, n=70):
    s = re.sub(r"\s+", " ", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def load_catalog():
    """[{key, topic, topicName, kind, title, freq, desc}]"""
    art_names = set()
    try:
        s = open(os.path.join(ROOT, "data", "bundle", "artifacts.js"), encoding="utf-8").read()
        arts = json.loads(s[s.index("{"): s.rindex("}") + 1])
        art_names = {norm(a["name"]) for a in arts.get("items", [])}
    except Exception:
        pass
    out, seen = [], set()

    def add(item):
        if item["key"] not in seen:
            seen.add(item["key"])
            out.append(item)

    for fn in sorted(glob.glob(os.path.join(THEORY_DIR, "*.json"))):
        d = json.load(open(fn, encoding="utf-8"))
        tid, tname = d["id"], d.get("title") or d.get("name") or ""
        for sec in d.get("sections", []):
            for b in sec.get("bullets", []):
                if not b.get("freq"):
                    continue
                main, sub = split_paren(b.get("term", ""))
                desc = b.get("desc")
                lead = desc.get("lead", "") if isinstance(desc, dict) else desc
                add({"key": f"{tid}|def|{norm(main)}", "topic": tid, "topicName": tname, "kind": "def",
                     "title": b.get("term", ""), "freq": str(b.get("freq", "")), "desc": short(lead)})
        for cl in d.get("clues", []):
            if not cl.get("freq"):
                continue
            kw = str(cl.get("keyword", ""))
            add({"key": f"{tid}|clue|{norm(''.join(re.split(r'\s*·\s*', kw)))}", "topic": tid, "topicName": tname,
                 "kind": "clue", "title": kw, "freq": str(cl.get("freq", "")), "desc": short(cl.get("meaning", ""))})
        for tr in d.get("traps", []):
            detail = str(tr.get("detail", ""))
            if "↔" not in detail:
                continue
            for part in re.split(r"\s*↔\s*", detail):
                main, sub = split_paren(part)
                fm = re.search(r"·\s*(?:오답\s*)?(\d+)\s*회\s*$", sub)
                if not fm or norm(main) in art_names:
                    continue
                add({"key": f"{tid}|cmp|{norm(main)}", "topic": tid, "topicName": tname, "kind": "cmp",
                     "title": main, "freq": f"{fm.group(1)}회",
                     "desc": short(re.sub(r"·\s*(?:오답\s*)?\d+\s*회\s*$", "", sub))})
    for tid, name in SM_ITEMS:
        add({"key": f"{tid}|sm|{norm(name)}", "topic": tid, "topicName": "", "kind": "sm",
             "title": name, "freq": "", "desc": "선사 유적 지도"})
    return out


if __name__ == "__main__":
    cat = load_catalog()
    if len(sys.argv) < 2:
        print(json.dumps(cat, ensure_ascii=False, indent=1))
        sys.exit()
    era = sys.argv[1]
    lines = []
    cur = None
    for b in cat:
        if not b["topic"].startswith(era + "-"):
            continue
        if b["topic"] != cur:
            cur = b["topic"]
            lines.append(f"\n### {cur} {b['topicName']}")
        lines.append(f"{b['key']}  [{b['freq']}]  {b['title']}  — {b['desc']}")
    txt = "\n".join(lines).strip() + "\n"
    if len(sys.argv) > 2:
        open(sys.argv[2], "w", encoding="utf-8").write(txt)
        print(f"{sum(1 for l in lines if '|' in l)}개 배지 → {sys.argv[2]}")
    else:
        print(txt)
