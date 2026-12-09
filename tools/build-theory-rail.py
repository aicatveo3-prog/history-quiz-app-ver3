#!/usr/bin/env python3
"""
우측 연표/핵심 노트 데이터 검증 및 번들 빌더
- 입력: data/rail/rail-01.json ~ rail-10.json
        data/rail/era-timeline-XX.json (단원 전체 탭의 시간순 연표, 있는 단원만)
- 참조: data/bundle/theory2.js (모든 .t2-def 항목 1:1 매칭 검증)
- 출력: data/bundle/theory-rail.js (window.__KHPT_THEORY_RAIL__)

사용법:
  python tools/build-theory-rail.py            # 검증 후 번들 생성
  python tools/build-theory-rail.py --check    # 검증만 수행 (파일 미수정)
  python tools/build-theory-rail.py --status   # 전체 62단원 진행률 표 출력
"""

import argparse
import glob
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THEORY2_PATH = ROOT / "data" / "bundle" / "theory2.js"
RAIL_DIR = ROOT / "data" / "rail"
OUT_BUNDLE = ROOT / "data" / "bundle" / "theory-rail.js"

VALID_KINDS = {"timeline", "reign", "summary"}
VALID_SECS = {"01", "02", "03", "04"}
ALLOWED_TAG_RE = re.compile(r"</?b>")
ANY_TAG_RE = re.compile(r"<[^>]+>")


def norm(s: str) -> str:
    return re.sub(r"[\s()]+", "", str(s or ""))


def strip_tags(s: str) -> str:
    return ANY_TAG_RE.sub("", str(s or ""))


def visual_width(s: str) -> float:
    """한글 1.0, 영숫자/기호 0.55 기준의 대략적 폭 (68px 날짜 열 넘침 방지)."""
    w = 0.0
    for ch in str(s or ""):
        if ord(ch) > 127:
            w += 1.0
        else:
            w += 0.55
    return w


def load_theory2_notes() -> dict:
    raw = THEORY2_PATH.read_text(encoding="utf-8")
    m = re.search(r"window\.__KHPT_THEORY2__\s*=\s*(\{.*\})\s*;?\s*$", raw, re.S)
    if not m:
        raise RuntimeError(f"Cannot parse window.__KHPT_THEORY2__ from {THEORY2_PATH}")
    return json.loads(m.group(1))["notes"]


def check_story_html(line: str, ctx: str, errors: list, warnings: list) -> int:
    # Check disallowed HTML tags
    tags = ANY_TAG_RE.findall(line)
    for t in tags:
        if not ALLOWED_TAG_RE.fullmatch(t):
            errors.append(f"{ctx}: 허용되지 않는 HTML 태그 {t!r}")
    # Check stray < or >
    cleaned = ALLOWED_TAG_RE.sub("", line)
    if "<" in cleaned or ">" in cleaned:
        errors.append(f"{ctx}: 닫히지 않았거나 잘못된 '<' 또는 '>' 문자 포함")
    # Check balanced <b>...</b>
    depth = 0
    bold_cnt = 0
    for t in tags:
        if t == "<b>":
            depth += 1
            bold_cnt += 1
            if depth > 1:
                errors.append(f"{ctx}: 중첩된 <b> 태그")
        elif t == "</b>":
            depth -= 1
            if depth < 0:
                errors.append(f"{ctx}: 여는 태그 없는 </b>")
    if depth != 0:
        errors.append(f"{ctx}: 닫히지 않은 <b> 태그")
    plain_len = len(strip_tags(line))
    if plain_len == 0:
        errors.append(f"{ctx}: 빈 story 문장")
    elif plain_len > 48:
        warnings.append(f"{ctx}: 문장이 다소 김 ({plain_len}자 > 48자) -> {strip_tags(line)[:36]}…")
    return bold_cnt


def validate_and_collect(notes: dict):
    errors = []
    warnings = []
    era_meta = {}
    all_topics = {}

    files = sorted(glob.glob(str(RAIL_DIR / "rail-*.json")))
    if not files:
        errors.append(f"입력 파일이 없습니다: {RAIL_DIR / 'rail-*.json'}")
        return era_meta, all_topics, errors, warnings

    for fpath in files:
        fname = os.path.basename(fpath)
        try:
            doc = json.loads(Path(fpath).read_text(encoding="utf-8"))
        except Exception as e:
            errors.append(f"{fname}: JSON 파싱 오류 — {e}")
            continue

        era_id = str(doc.get("eraId", "")).strip()
        era_short = str(doc.get("eraShort", "")).strip()
        if not re.fullmatch(r"\d{2}", era_id):
            errors.append(f"{fname}: 잘못된 eraId ({era_id!r})")
            continue
        if not era_short:
            errors.append(f"{fname}: eraShort 누락")
        era_meta[era_id] = era_short

        topics = doc.get("topics")
        if not isinstance(topics, dict):
            errors.append(f"{fname}: topics 객체 누락")
            continue

        for tid, tdata in topics.items():
            tctx = f"[{fname}:{tid}]"
            if not tid.startswith(era_id + "-"):
                errors.append(f"{tctx}: topicId가 eraId({era_id})와 불일치")
            if tid in all_topics:
                errors.append(f"{tctx}: 중복 정의된 topicId")
                continue
            if tid not in notes:
                errors.append(f"{tctx}: theory2.js에 존재하지 않는 단원")
                continue

            kind = tdata.get("kind", "timeline")
            if kind not in VALID_KINDS:
                errors.append(f"{tctx}: 잘못된 kind={kind!r} (허용: {sorted(VALID_KINDS)})")

            legend = tdata.get("legend")
            if not isinstance(legend, list) or not (1 <= len(legend) <= 4):
                errors.append(f"{tctx}: legend는 1~4개 항목 배열이어야 합니다")
                legend_secs = set()
            else:
                legend_secs = set()
                for lg in legend:
                    sec = str(lg.get("sec", ""))
                    lbl = str(lg.get("label", "")).strip()
                    if sec not in VALID_SECS:
                        errors.append(f"{tctx}: 잘못된 legend sec={sec!r}")
                    if not lbl:
                        errors.append(f"{tctx}: legend label 누락 (sec={sec})")
                    if sec in legend_secs:
                        errors.append(f"{tctx}: 중복 legend sec={sec}")
                    legend_secs.add(sec)

            # Build reference bullet list from theory2.js
            note = notes[tid]
            ref_bullets = []
            for sec_obj in note.get("sections", []):
                snum = str(sec_obj.get("num", "")).zfill(2)
                for b in sec_obj.get("bullets", []):
                    term = b.get("term", "")
                    ref_bullets.append({"sec": snum, "term": term, "norm": norm(term), "hits": 0})

            groups = tdata.get("groups")
            if not isinstance(groups, list) or not groups:
                errors.append(f"{tctx}: groups 배열이 비어 있습니다")
                continue

            item_count = 0
            for gi, g in enumerate(groups):
                if not str(g.get("year", "")).strip():
                    errors.append(f"{tctx} group#{gi}: year/그룹명 누락")
                items = g.get("items")
                if not isinstance(items, list) or not items:
                    errors.append(f"{tctx} group#{gi}: items 배열이 비어 있습니다")
                    continue

                for ii, it in enumerate(items):
                    item_count += 1
                    ictx = f"{tctx} g{gi}.i{ii}({it.get('title', '?')})"
                    for req in ("match", "month", "fullDate", "sec", "title", "story"):
                        if not it.get(req):
                            errors.append(f"{ictx}: 필수 필드 '{req}' 누락")

                    sec = str(it.get("sec", ""))
                    if sec not in VALID_SECS:
                        errors.append(f"{ictx}: 잘못된 sec={sec!r}")
                    elif legend_secs and sec not in legend_secs:
                        errors.append(f"{ictx}: sec={sec}가 legend({sorted(legend_secs)})에 없음")

                    # Left column width check
                    m_txt = str(it.get("month", ""))
                    vw = visual_width(m_txt)
                    if vw > 5.2:
                        warnings.append(f"{ictx}: month({m_txt!r}) 폭={vw:.1f} (>5.2, 68px 열 주의)")

                    # Story check
                    story = it.get("story", [])
                    if not isinstance(story, list) or not (1 <= len(story) <= 2):
                        errors.append(f"{ictx}: story는 1~2줄 배열이어야 합니다 (현재 {len(story) if isinstance(story, list) else type(story).__name__})")
                    else:
                        bold_total = 0
                        for li, line in enumerate(story):
                            bold_total += check_story_html(line, f"{ictx}.story[{li}]", errors, warnings)
                        if bold_total == 0:
                            warnings.append(f"{ictx}: 핵심어 <b> 강조가 0개입니다")
                        elif bold_total > 9:
                            warnings.append(f"{ictx}: 핵심어 <b> 강조가 많습니다 ({bold_total}개)")

                    # Match against theory2.js bullets
                    m_norm = norm(it.get("match", ""))
                    if m_norm:
                        matched = [rb for rb in ref_bullets if m_norm in rb["norm"]]
                        if len(matched) == 0:
                            errors.append(f"{ictx}: match={it.get('match')!r}가 본문 .t2-def와 일치하지 않음")
                        elif len(matched) > 1:
                            terms = [rb["term"] for rb in matched]
                            errors.append(f"{ictx}: match={it.get('match')!r}가 {len(matched)}개 본문과 중복 매칭됨 -> {terms}")
                        else:
                            rb = matched[0]
                            rb["hits"] += 1
                            if rb["sec"] != sec and not it.get("allowCrossSec"):
                                warnings.append(
                                    f"{ictx}: sec={sec}이나 본문 실제 섹션은 {rb['sec']} ({rb['term']})"
                                )

            # Check bijective coverage of all bullets in this topic
            for rb in ref_bullets:
                if rb["hits"] == 0:
                    errors.append(f"{tctx}: 본문 항목 누락 -> [{rb['sec']}] {rb['term']}")
                elif rb["hits"] > 1:
                    errors.append(f"{tctx}: 본문 항목 중복 매핑 ({rb['hits']}회) -> {rb['term']}")

            # Store clean normalized topic entry
            all_topics[tid] = {
                "eraId": era_id,
                "eraShort": era_short,
                "kind": kind,
                "title": tdata.get("title") or ("핵심 노트" if kind == "summary" else "연표 노트"),
                "hideTopTimeline": tdata.get("hideTopTimeline", True),
                "legend": legend,
                "groups": groups,
            }

    return era_meta, all_topics, errors, warnings


YEAR_RE = re.compile(r"\d{3,4}")


def anchor_norm(s: str) -> str:
    """화면 코드(theory-rail.js normQ)와 같은 방식의 본문 문구 비교용 정규화."""
    return re.sub(r"[\s()『』「」·]", "", strip_tags(s))


def validate_era_timelines(notes: dict, errors: list, warnings: list) -> dict:
    """data/rail/era-timeline-XX.json — 단원 전체 탭의 '완전한 시간순' 연표."""
    out = {}
    for fpath in sorted(glob.glob(str(RAIL_DIR / "era-timeline-*.json"))):
        fname = os.path.basename(fpath)
        try:
            doc = json.loads(Path(fpath).read_text(encoding="utf-8"))
        except Exception as e:
            errors.append(f"{fname}: JSON 파싱 오류 — {e}")
            continue
        era_id = str(doc.get("eraId", "")).strip()
        if not re.fullmatch(r"\d{2}", era_id):
            errors.append(f"{fname}: 잘못된 eraId ({era_id!r})")
            continue
        reigns = doc.get("reigns")
        if not isinstance(reigns, list) or not reigns:
            errors.append(f"{fname}: reigns 배열이 비어 있습니다")
            continue

        # "layout": "columns" — 나라별 칸을 좌우로 놓는 연표 (03)
        columns = doc.get("layout") == "columns"
        if columns:
            defs = doc.get("cols") or {}
            for rg in reigns:
                bad = [k for k in (rg.get("cols") or []) if k not in defs]
                if not rg.get("cols") or bad:
                    errors.append(f"{fname}: {rg.get('name')} 구간의 cols가 비었거나 정의에 없음 {bad}")
        era_topics = {k for k in notes if k.startswith(era_id + "-")}
        used_topics = set()
        last_year = -10**9  # 기원전 연도(y가 음수)도 허용
        last_month = None
        last_ctx = ""
        # "monthCheck": true 인 연표는 모든 항목에 월(m)을 적고 같은 해 안의 순서까지 검사
        month_check = bool(doc.get("monthCheck"))
        # "layout": "maps" — 구간마다 한반도 지도를 놓는 연표 (10). 지도 자료는 map-korea.json
        maps = doc.get("layout") == "maps"
        map_data = {}
        if maps:
            try:
                map_data = json.loads((RAIL_DIR / "map-korea.json").read_text(encoding="utf-8"))
            except Exception as e:
                errors.append(f"{fname}: map-korea.json을 읽을 수 없습니다 — {e}")
        # "perSectionOrder": true — 구간마다 시간순을 따로 검사 (01: 선사와 고조선의 시기가 겹침)
        per_section = bool(doc.get("perSectionOrder")) or maps
        bands = doc.get("bands") or {}
        for ri, rg in enumerate(reigns):
            if per_section:
                last_year, last_month, last_ctx = -10**9, None, ""
            rctx = f"[{fname}] reign#{ri}({rg.get('name', '?')})"
            # maps 연표의 구간 종류: map(지도, 기본) · rows(연도 순 목록) · grid(비교표) · groups(종류별 묶음)
            kind = rg.get("kind", "map") if maps else None
            if maps and kind not in ("map", "rows", "grid", "groups"):
                errors.append(f"{rctx}: kind={kind!r}는 map/rows/grid/groups 중 하나여야 합니다")
            if maps and rg.get("for") is not None and rg["for"] not in era_topics:
                errors.append(f"{rctx}: for={rg['for']!r}가 이 단원의 소단원이 아닙니다")
            if kind == "grid":
                gcols = {c.get("key") for c in rg.get("cols") or []}
                grows = {r.get("key") for r in rg.get("rows") or []}
                for c in rg.get("cols") or []:
                    if anchor_norm(c.get("at", "")) not in anchor_norm(json.dumps(notes[rg["for"]].get("sections", []), ensure_ascii=False)):
                        errors.append(f"{rctx}: 열 {c.get('name')!r}의 at 문구가 본문에 없습니다")
            if kind == "groups":
                gkeys = {g.get("key") for g in rg.get("groups") or []}
            if not str(rg.get("name", "")).strip():
                errors.append(f"{rctx}: name 누락")
            items = rg.get("items")
            if not isinstance(items, list) or not items:
                errors.append(f"{rctx}: items 배열이 비어 있습니다")
                continue
            for ii, it in enumerate(items):
                ictx = f"{rctx} i{ii}({it.get('title', '?')})"
                for req in ("year", "title", "topics"):
                    if not it.get(req):
                        errors.append(f"{ictx}: 필수 필드 '{req}' 누락")
                for field in ("title", "text"):
                    if ANY_TAG_RE.search(str(it.get(field, ""))):
                        errors.append(f"{ictx}: {field}에 HTML 태그를 쓸 수 없습니다")
                topics = it.get("topics") or []
                for tid in topics:
                    if tid not in era_topics:
                        errors.append(f"{ictx}: 이 단원에 없는 소단원 {tid!r}")
                    used_topics.add(tid)
                at = it.get("at") or {}
                if topics and topics[0] not in at:
                    errors.append(f"{ictx}: at에 대표 소단원 {topics[0]}의 본문 위치가 없습니다")
                for tid, q in at.items():
                    if tid not in topics:
                        errors.append(f"{ictx}: at의 {tid}가 topics에 없습니다")
                    elif tid in era_topics:
                        body = json.dumps(notes[tid].get("sections", []), ensure_ascii=False)
                        if anchor_norm(q) not in anchor_norm(body):
                            errors.append(f"{ictx}: {tid} 본문에 {q!r} 문구가 없습니다")
                if columns:
                    col = it.get("col") or []
                    if not col or any(k not in (rg.get("cols") or []) for k in col):
                        errors.append(f"{ictx}: col={col!r}이 이 구간의 cols에 없습니다")
                    if any(k not in col for k in (it.get("per") or {})):
                        errors.append(f"{ictx}: per의 칸이 col에 없습니다")
                if kind == "grid" and (it.get("gcol") not in gcols or it.get("grow") not in grows):
                    errors.append(f"{ictx}: gcol/grow가 이 비교표의 열·행에 없습니다")
                if kind == "groups" and it.get("group") not in gkeys:
                    errors.append(f"{ictx}: group={it.get('group')!r}가 이 구간의 groups에 없습니다")
                if maps and rg.get("for") and (it.get("topics") or [None])[0] != rg["for"]:
                    errors.append(f"{ictx}: 구간 for={rg['for']}와 항목 topics가 다릅니다")
                if kind == "map":
                    if it.get("city") not in (map_data.get("places") or {}):
                        errors.append(f"{ictx}: city={it.get('city')!r}가 지도 자료에 없습니다")
                    if rg.get("view") not in (map_data.get("views") or {}):
                        errors.append(f"{ictx}: 구간 view={rg.get('view')!r}가 지도 자료에 없습니다")
                if rg.get("band") and it.get("band") not in bands:
                    errors.append(f"{ictx}: band={it.get('band')!r}가 bands에 없습니다")
                if rg.get("table") and len(it.get("col") or []) != 1:
                    errors.append(f"{ictx}: 비교표 항목은 col이 한 칸이어야 합니다")
                if rg.get("wide") or rg.get("table") or rg.get("list") or kind in ("grid", "groups"):
                    continue
                # "y": 연도 칸에 '3C초'·'전18'처럼 적은 항목의 정렬용 연도
                m = YEAR_RE.search(str(it.get("year", "")))
                if type(it.get("y")) is int:
                    y = it["y"]
                elif m:
                    y = int(m.group(0))
                else:
                    errors.append(f"{ictx}: year에서 연도를 읽을 수 없습니다 ({it.get('year')!r})")
                    continue
                if y < last_year:
                    errors.append(f"{ictx}: 시간 순서가 어긋남 ({y} < 앞 항목 {last_year} {last_ctx})")
                mon = it.get("m")
                if mon is not None and (type(mon) is not int or not 1 <= mon <= 12):
                    errors.append(f"{ictx}: m은 1~12 정수여야 합니다 ({mon!r})")
                    mon = None
                elif mon is None and month_check:
                    errors.append(f"{ictx}: 월(m)이 없습니다")
                if y == last_year and mon is not None and last_month is not None and mon < last_month:
                    errors.append(f"{ictx}: 월 순서가 어긋남 ({y}.{mon} < 앞 항목 {y}.{last_month} {last_ctx})")
                if y != last_year or mon is not None:
                    last_month = mon
                last_year = y
                last_ctx = str(it.get("title", ""))

        only = doc.get("onlyTopics")  # 지정하면 이 소단원 화면에서만 연표를 보여 줌 (10: 10-1만)
        if only is not None and (not isinstance(only, list) or any(t not in era_topics for t in only)):
            errors.append(f"{fname}: onlyTopics가 이 단원의 소단원 목록이 아닙니다 {only!r}")
        for tid in sorted(era_topics - used_topics):
            if only is not None and tid not in only:
                continue
            warnings.append(f"[{fname}]: 소단원 {tid} 항목이 하나도 없습니다")

        if era_id in out:
            errors.append(f"{fname}: eraId {era_id} 연표가 중복 정의됨")
        out[era_id] = {"reigns": reigns}
        if maps:
            out[era_id].update(layout="maps", map=map_data)
        if only is not None:
            out[era_id]["only"] = only
        if columns:
            out[era_id].update(layout="columns", cols=doc.get("cols"))
            # "kings": 칸마다 [이름, 즉위 해, 달] 목록 (왕 띠). 즉위 순서대로 적어야 함
            kings = doc.get("kings") or {}
            for k, lst in kings.items():
                if k not in (doc.get("cols") or {}):
                    errors.append(f"{fname}: kings의 {k!r}가 cols에 없습니다")
                    continue
                ok = all(isinstance(e, list) and len(e) == 3 and isinstance(e[0], str)
                         and isinstance(e[1], int) and isinstance(e[2], int) and 1 <= e[2] <= 12 for e in lst)
                if not ok:
                    errors.append(f"{fname}: kings.{k}는 [이름, 해, 달] 목록이어야 합니다")
                elif any((a[1], a[2]) >= (b[1], b[2]) for a, b in zip(lst, lst[1:])):
                    errors.append(f"{fname}: kings.{k}가 즉위 순서가 아닙니다")
            if kings:
                out[era_id]["kings"] = kings
            if bands:
                out[era_id]["bands"] = bands
    return out


def print_status(notes: dict, all_topics: dict):
    by_era = {}
    for tid in sorted(notes.keys()):
        n = notes[tid]
        eid = n.get("eraId", tid[:2])
        ename = n.get("eraName", "")
        b_cnt = sum(len(s.get("bullets", [])) for s in n.get("sections", []))
        e = by_era.setdefault((eid, ename), {"tot": 0, "done": 0, "b_tot": 0, "b_done": 0})
        e["tot"] += 1
        e["b_tot"] += b_cnt
        if tid in all_topics:
            e["done"] += 1
            e["b_done"] += b_cnt

    print("\n=== 연표/핵심 노트 전체 진행 현황 (62단원) ===")
    tot_t = done_t = tot_b = done_b = 0
    for (eid, ename), st in sorted(by_era.items()):
        tot_t += st["tot"]
        done_t += st["done"]
        tot_b += st["b_tot"]
        done_b += st["b_done"]
        mark = "DONE" if st["done"] == st["tot"] else ("WIP " if st["done"] > 0 else "TODO")
        print(f"  [{mark}] {eid} {ename:<18} | 단원 {st['done']:2d}/{st['tot']:2d} | 항목 {st['b_done']:3d}/{st['b_tot']:3d}")
    print(f"  -------------------------------------------------------------")
    print(f"  합계                             | 단원 {done_t:2d}/{tot_t:2d} | 항목 {done_b:3d}/{tot_b:3d}\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="검증만 수행하고 번들을 쓰지 않음")
    ap.add_argument("--status", action="store_true", help="62단원 진행률 표 출력")
    args = ap.parse_args()

    notes = load_theory2_notes()
    era_meta, all_topics, errors, warnings = validate_and_collect(notes)
    era_timelines = validate_era_timelines(notes, errors, warnings)

    if warnings:
        print(f"[WARN] 경고 {len(warnings)}건:")
        for w in warnings:
            print("  -", w)

    if errors:
        print(f"[FAIL] 오류 {len(errors)}건 — 번들을 생성하지 않습니다:")
        for e in errors:
            print("  *", e)
        sys.exit(1)

    total_items = sum(
        len(g["items"])
        for t in all_topics.values()
        for g in t["groups"]
    )
    print(f"[PASS] 검증 통과: {len(all_topics)}개 단원 / {total_items}개 항목 (오류 0, 경고 {len(warnings)})")
    if era_timelines:
        print(f"[PASS] 시간순 단원 연표: {', '.join(sorted(era_timelines))}")

    if args.status:
        print_status(notes, all_topics)

    if not args.check:
        bundle_obj = {
            "version": 1,
            "eras": era_meta,
            "topics": dict(sorted(all_topics.items())),
            "eraTimelines": dict(sorted(era_timelines.items())),
        }
        payload = (
            "/* Auto-generated by tools/build-theory-rail.py — DO NOT EDIT DIRECTLY */\n"
            "window.__KHPT_THEORY_RAIL__ = "
            + json.dumps(bundle_obj, ensure_ascii=False, separators=(",", ":"))
            + ";\n"
        )
        OUT_BUNDLE.parent.mkdir(parents=True, exist_ok=True)
        OUT_BUNDLE.write_text(payload, encoding="utf-8")
        print(f"[BUILD] 번들 생성 완료: {OUT_BUNDLE} ({len(payload.encode('utf-8')):,} bytes)")


if __name__ == "__main__":
    main()
