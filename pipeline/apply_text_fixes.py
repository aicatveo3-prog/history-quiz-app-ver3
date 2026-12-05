"""문제 글자 교정 반영

pipeline/annotations_src/text-fixes.txt 의 교정을 아래 파일에 반영함.
  data/text/exam-XX.json · all-questions.json · corpus_stage1.json · era_corpus.json
  data/bundle/corpus-XX.js
문제 번호 · atomId 는 바꾸지 않고 글자를 바꿈. 선지 번호가 밀려 있던 문제만 '@' 줄로 주제 분류도 바로잡음
(화면 묶음 corpus-meta.js 의 개수까지 함께 갱신). build_final_corpus.py 를 다시 돌리면 손으로 옮긴 분류(79-38)가 사라지니 주의.
여러 번 실행해도 결과가 같음. extract_texts 등으로 문제 글자를 다시 만들었다면 이 파일을 다시 실행.

  python pipeline/apply_text_fixes.py          반영
  python pipeline/apply_text_fixes.py --check  파일을 바꾸지 않고 무엇이 바뀌는지만 확인
  --list 파일이름                              바뀌는 줄(전 → 후)을 파일에 적음
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "pipeline", "annotations_src", "text-fixes.txt")
KIND_ORDER = {"shared": 0, "stimulus": 1, "choice": 2, "artifact": 3, "choice-symbol": 4}  # build_final_corpus.py 와 같음


# 문자 인식(OCR) 회차에만 적용하는 공통 교정
# 선지: ② · ③ 번호가 "(기 " 로 읽힌 것, 가운뎃점이 "•" 로 읽힌 것, "(가) –" 가 "(가) _" 로 읽힌 것
CHOICE_RULES = [(r"^\((?:기|하) ", ""), (r"(?<=[0-9가-힣])\s*•\s*(?=[0-9가-힣])", "·"), (r"\) _ ", ") - ")]
# 지문 · 발문 · 선지: 우리말에 없는 꼴이라 어디서 나와도 오타인 것
WORD_RULES = [
    (r"결괴", "결과"), (r"중대시를", "중대사를"), (r"가락바귀", "가락바퀴"), (r"뼈비늘", "뼈바늘"),
    (r"시용(?=하|되|한|할)", "사용"), (r"제천 행시", "제천 행사"), (r"회통도감", "화통도감"), (r"횡국", "황국"),
    (r"당평비", "탕평비"), (r"설지(?=하였|되었|하여|되어|된 )", "설치"), (r"미[륵록]시(?=를|의|에)", "미륵사"),
    (r"쓰시마심", "쓰시마섬"), (r"삼국유시", "삼국유사"), (r"국시(?=를 편찬)", "국사"), (r"화왕계|회왕계", "화왕계"),
]


def rules(text, pairs):
    for pat, to in pairs:
        text = re.sub(pat, to, text)
    return text


def parse():
    """→ ({(문제, 줄): [("=", 문장) 또는 (틀린말, 고친말)]}, {atomId: (주제, 선지기호 여부)}, 오류)"""
    fixes, themes, errors = {}, {}, []
    lines = open(SRC, encoding="utf-8").read().split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        m = re.match(r"^## (\d\d-\d\d) (stim|stem)\s*$", line)
        if m:  # 여러 줄 전체 교체
            body = []
            while i < len(lines) and lines[i].strip() != "## end":
                body.append(lines[i])
                i += 1
            i += 1
            fixes.setdefault((m.group(1), m.group(2)), []).append(("=", "\n".join(body).strip("\n")))
            continue
        if not line.strip() or line.startswith("#"):
            continue
        p = line.split("|", 2)
        if len(p) != 3 or not re.match(r"^(c[1-5]|stim|stem)$", p[1].strip()):
            errors.append(f"{i}행 형식 오류: {line}")
            continue
        key, body = (p[0].strip(), p[1].strip()), p[2][1:] if p[2].startswith(" ") else p[2]
        if body.startswith("@ "):  # 선지 번호가 밀려 있던 문제의 주제 분류 바로잡기
            t = body[2:].split()
            themes[f"q:{key[0]}:{key[1]}"] = (t[0], t[1:] == ["symbol"])
            continue
        if body.startswith("= "):
            fixes.setdefault(key, []).append(("=", body[2:].strip()))
            continue
        for pair in body.split(" ; "):
            if ">" not in pair:
                errors.append(f"{i}행 '>' 없음: {line}")
                continue
            a, b = pair.split(">", 1)
            fixes.setdefault(key, []).append((a, b))
    return fixes, themes, errors


def move_themes(themes, eras):
    """era_corpus 의 항목(atom)을 지정한 주제로 옮기고 개수를 다시 셈. eras: 시대 객체 목록 → 바뀐 시대 id"""
    where = {th["id"]: (e, th) for e in eras for th in e["themes"]}
    found = {a["atomId"]: (a, th) for e, th in where.values() for a in th["items"] if a["atomId"] in themes}
    touched = set()
    for aid, (tid, symbol) in themes.items():
        atom, old = found[aid]
        new_era, new = where[tid]
        kind = "choice-symbol" if symbol else atom["kind"]
        if old is new and atom["kind"] == kind:
            continue
        old["items"].remove(atom)
        touched.update({atom["era"], new_era["id"]})
        atom.update(kind=kind, theme=tid, era=new_era["id"], movedFromParent=tid != atom["parentTheme"])
        new["items"].append(atom)
        new["items"].sort(key=lambda r: (KIND_ORDER.get(r["kind"], 9), -r["examId"], r["number"], r.get("choiceIndex", 0)))
    for e in eras:
        if e["id"] not in touched:
            continue
        for th in e["themes"]:
            th["count"] = len(th["items"])
            th["countsByKind"] = dict(Counter(a["kind"] for a in th["items"]))
        e["count"] = sum(th["count"] for th in e["themes"])
        e["countsByKind"] = dict(sum((Counter(th["countsByKind"]) for th in e["themes"]), Counter()))
    return touched


def fix_text(text, ops):
    """교정 적용 → (고친 글, 적용 못 한 항목). 이미 고쳐진 글이면 그대로 둠"""
    missed = []
    for a, b in ops:
        if a == "=":
            text = b
        elif a in text and not (b and a in b and b in text):
            text = text.replace(a, b)
        elif b and b in text:
            pass  # 이미 고쳐짐
        elif b:
            missed.append(f"'{a}' 없음")
    return text, missed


def dump(path, original, data, head="", tail=""):
    """원래 파일의 줄바꿈 · 들여쓰기 방식을 그대로 지켜 저장"""
    nl = "\r\n" if "\r\n" in original else "\n"
    if head:
        body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    else:
        body = json.dumps(data, ensure_ascii=False, indent=2).replace("\n", nl)
    return (head + body + tail).encode("utf-8")


def main() -> int:
    check = "--check" in sys.argv
    fixes, themes, errors = parse()
    changed, seen, problems = {}, set(), set()

    allq = json.load(open(os.path.join(ROOT, "data", "text", "all-questions.json"), encoding="utf-8"))["questions"]
    ocr = {q["id"] for q in allq if q["source"] == "winrt-ocr"}

    def apply(qid, at, obj, field):
        ops = fixes.get((qid, at))
        if obj.get(field) is None or (not ops and qid not in ocr):
            return False
        new = obj[field]
        if ops:
            seen.add((qid, at))
            new, missed = fix_text(new, ops)
            for x in missed:
                problems.add(f"{qid} {at}: {x} ← {obj[field][:60]}")
        if qid in ocr:
            if at.startswith("c"):
                new = rules(new, CHOICE_RULES)
            new = rules(new, WORD_RULES)
        if new == obj[field]:
            return False
        changed.setdefault((qid, at), (obj[field], new))
        obj[field] = new
        return True

    def walk_questions(qs):
        n = 0
        for q in qs:
            n += apply(q["id"], "stem", q, "stem")
            n += apply(q["id"], "stim", q, "stimulus")
            for c in q.get("choices", []):
                n += apply(q["id"], f"c{c['index']}", c, "text")
        return n

    def walk_atoms(items):
        n = 0
        for a in items:
            qid, tail = a.get("questionId"), a["atomId"].split(":")[-1]
            if tail == "stim":
                n += apply(qid, "stim", a, "text")
            elif re.match(r"^c[1-5]$", tail) and a["kind"] == "choice":
                n += apply(qid, tail, a, "text")
            if "stem" in a:
                n += apply(qid, "stem", a, "stem")
        return n

    outputs = {}
    t = lambda *p: os.path.join(ROOT, "data", *p)
    for path in sorted(glob.glob(t("text", "exam-*.json"))) + [t("text", "all-questions.json")]:
        raw = open(path, "rb").read().decode("utf-8")
        d = json.loads(raw)
        if walk_questions(d["questions"]):
            outputs[path] = dump(path, raw, d)
    path = t("text", "corpus_stage1.json")
    raw = open(path, "rb").read().decode("utf-8")
    d = json.loads(raw)
    n = walk_atoms(d["items"])
    for it in d["items"]:  # 분류 원본도 같이 고쳐 build_final_corpus 를 다시 돌려도 유지되게 함
        if it["atomId"] in themes:
            tid, symbol = themes[it["atomId"]]
            kind = "choice-symbol" if symbol else it["kind"]
            if it["s1Theme"] != tid or it["kind"] != kind:
                it["s1Theme"], it["kind"] = tid, kind
                n += 1
    if n:
        outputs[path] = dump(path, raw, d)
    for path in sorted(glob.glob(t("text", "corpus_stage2_batches", "*.json"))):
        raw = open(path, "rb").read().decode("utf-8")
        d = json.loads(raw)
        diff = {k: themes[k][0] for k in d if k in themes and d[k] != themes[k][0]}
        if diff:
            d.update(diff)
            outputs[path] = dump(path, raw, d)

    path = t("text", "era_corpus.json")
    raw = open(path, "rb").read().decode("utf-8")
    master = json.loads(raw)
    n = sum(walk_atoms(th["items"]) for e in master["eras"] for th in e["themes"])
    if move_themes(themes, master["eras"]) or n:
        master["countsByKind"] = dict(sum((Counter(e["countsByKind"]) for e in master["eras"]), Counter()))
        outputs[path] = dump(path, raw, master)

    bundles = []
    for path in sorted(glob.glob(t("bundle", "corpus-[0-9][0-9].js"))):
        raw = open(path, "rb").read().decode("utf-8")
        i, j = raw.index('"] = ') + 5, raw.rindex(";")
        bundles.append((path, raw, i, j, json.loads(raw[i:j])))
    changed_text = {b[4]["id"] for b in bundles if sum(walk_atoms(th["items"]) for th in b[4]["themes"])}
    moved = move_themes(themes, [b[4] for b in bundles])
    for path, raw, i, j, d in bundles:
        if d["id"] in changed_text | moved:
            outputs[path] = dump(path, raw, d, raw[:i], raw[j:])

    if moved:  # 화면의 시대 · 주제별 개수
        path = t("bundle", "corpus-meta.js")
        raw = open(path, "rb").read().decode("utf-8")
        i, j = raw.index("= ") + 2, raw.rindex(";")
        meta = json.loads(raw[i:j])
        by_id = {b[4]["id"]: b[4] for b in bundles}
        for e in meta["eras"]:
            full = by_id[e["id"]]
            e["count"], e["countsByKind"] = full["count"], full["countsByKind"]
            counts = {th["id"]: th for th in full["themes"]}
            for th in e["themes"]:
                th["count"], th["countsByKind"] = counts[th["id"]]["count"], counts[th["id"]]["countsByKind"]
        meta["countsByKind"] = dict(sum((Counter(e["countsByKind"]) for e in meta["eras"]), Counter()))
        outputs[path] = dump(path, raw, meta, raw[:i], raw[j:])

    for key in sorted(set(fixes) - seen):
        problems.add(f"{key[0]} {key[1]}: 해당 문제·줄이 없음")
    if "--list" in sys.argv:
        with open(sys.argv[sys.argv.index("--list") + 1], "w", encoding="utf-8") as f:
            for (qid, at), (a, b) in sorted(changed.items()):
                f.write(f"{qid}\t{at}\t{a!r}\t{b!r}\n")
    for e in errors + sorted(problems):
        print("확인 필요:", e)
    print(f"교정 대상 {len(fixes)}줄 · 바뀐 줄 {len(changed)} · 파일 {len(outputs)}개" + (" (확인만 함)" if check else ""))
    if errors or problems:
        print("오류가 있어 저장하지 않음")
        return 1
    if not check:
        for path, data in outputs.items():
            open(path, "wb").write(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
