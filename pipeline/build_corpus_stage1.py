"""Stage 1: Lossless Decomposition & Initial 62-Sub-Unit Classification of ALL Text Atoms
across 제61~81회 심화 (1,050 questions + 7 shared passages + 5,250 choices).

Every single piece of text in the 21 exams is preserved losslessly:
  - kind = "shared"        : 7 shared passages (공통지문)
  - kind = "stimulus"      : every question's stem + stimulus/passage text (1,050)
  - kind = "choice"        : every descriptive text choice (①~⑤)
  - kind = "artifact"      : every labeled image choice (225)
  - kind = "choice-symbol" : symbolic choices like (가)-(나)-(다), ㄱ, ㄴ, (가)~(마)

Outputs:
  - data/text/corpus_stage1.json
  - data/text/corpus_stage2_inputs/c_batch_01.txt .. (compact batches for parallel AI semantic verification)
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from classify_units_stage1 import THEME_RULES, is_negative_stem

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
TEXT_DIR = BASE_DIR / "data" / "text"
IN_DIR = TEXT_DIR / "corpus_stage2_inputs"
OUT_DIR = TEXT_DIR / "corpus_stage2_batches"

# Exact scholarly mapping for every visually verified artifact label -> 62 sub-unit ID
ARTIFACT_THEME_MAP: dict[str, str] = {
    # 01 선사 · 청동기
    "농경문 청동기": "01-2",
    "잔무늬 거울(다뉴세문경)": "01-2",
    "(다) 가지무늬 토기(채문 토기 - 분청사기 오연결)": "01-2",
    # 02 삼국 · 가야
    "금동 연가 7년명 여래입상": "02-6",
    "고구려 해뚫음무늬 금동관(청암리 토성 출토)": "02-6",
    "경주 호우총 청동 그릇(호우명 그릇)": "02-6",
    "백제 금동대향로": "02-6",
    "백제 무령왕릉 석수(진묘수)": "02-6",
    "백제 산수무늬 벽돌": "02-6",
    "백제 칠지도": "02-2",
    "부여 정림사지 오층석탑": "02-6",
    "익산 미륵사지 석탑": "02-6",
    "서산 용현리 마애여래삼존상": "02-6",
    "경주 분황사 모전석탑": "02-6",
    "경주 천마총 금관(신라 금관)": "02-6",
    "경주 천마총 천마도": "02-6",
    "경주 천마총 새날개 모양 금제 관식": "02-6",
    "경주 금령총 기마인물형 토기": "02-6",
    "단양 신라 적성비": "02-3",
    "의성 탑리리 오층석탑": "02-6",
    "금동미륵보살반가사유상(국보 제78호)": "02-6",
    "금동미륵보살반가사유상(국보 제83호)": "02-6",
    "구미 선산읍 금동여래입상": "02-6",
    "동물(코끼리) 모양 토기": "02-6",
    "가야 철제 갑옷(종장판갑)": "02-4",
    "가야 철제 갑옷과 투구(판갑과 투구)": "02-4",
    "가야 수레바퀴 모양 토기": "02-4",
    # 03 남북국
    "경주 불국사 삼층석탑(석가탑)": "03-2",
    "경주 불국사 다보탑": "03-2",
    "경주 석굴암 본존불": "03-2",
    "구례 화엄사 사사자 삼층석탑": "03-2",
    "안동 법흥사지 칠층전탑": "03-2",
    "경산 팔공산 관봉 석조여래좌상(갓바위)": "03-2",
    "경주 구황동(황복사지) 금제 여래입상": "03-2",
    "발해 영광탑": "03-3",
    "발해 이불병좌상": "03-3",
    "발해 상경 용천부 석등": "03-3",
    # 04 고려
    "청동 은입사 포류수금문 정병": "04-9",
    "영주 부석사 소조여래좌상": "04-9",
    "영주 부석사 무량수전": "04-9",
    "청자 상감운학문 매병": "04-9",
    "(마) 청자 상감운학문 매병(상감청자)": "04-9",
    "청자 상감 모란문 표주박모양 주전자": "04-9",
    "청자 투각 칠보무늬 향로": "04-9",
    "청자 어룡 모양 주전자(고려 상형청자)": "04-9",
    "(나) 청자 오리 모양 연적(순청자)": "04-9",
    "나전 국화 넝쿨무늬 합": "04-9",
    "고려 불화 수월관음도": "04-9",
    "평창 월정사 팔각 구층 석탑": "04-9",
    "개성 경천사지 십층석탑": "04-9",
    "논산 관촉사 석조 미륵보살 입상": "04-9",
    "논산 관촉사 석조 미륵보살 입상(은진미륵)": "04-9",
    "원주 법천사지 지광국사 탑비": "04-9",
    "하남 하사창동 철조석가여래좌상": "04-9",
    "예산 수덕사 대웅전": "04-9",
    "안동 봉정사 극락전": "04-9",
    "파주 용미리 마애이불입상": "04-9",
    "안동 이천동 마애여래입상": "04-9",
    # 05 조선 전기
    "안견 - 몽유도원도": "05-7",
    "강희안 - 고사관수도": "05-7",
    "종묘 정전": "05-7",
    "분청사기 철화 어문 자라병(항아리)": "05-7",
    # 06 조선 후기
    "보은 법주사 팔상전": "06-7",
    "구례 화엄사 각황전": "06-7",
    "창덕궁 후원 주합루(규장각)와 어수문": "06-3",
    "경복궁 향원정": "07-1",
    "정선 - 인왕제색도": "06-7",
    "정선 - 금강전도": "06-7",
    "김홍도 - 서당(단원풍속도첩)": "06-7",
    "김홍도 - 씨름(단원풍속도첩)": "06-7",
    "김홍도 - 타작(단원풍속도첩)": "06-7",
    "김홍도 - 평생도(돌잔치)": "06-7",
    "김홍도 - 추성부도": "06-7",
    "신윤복 - 단오풍정(혜원전신첩)": "06-7",
    "신윤복 - 월하정인(혜원전신첩)": "06-7",
    "강세황 - 영통동구도(송도기행첩)": "06-7",
    "김정희 - 세한도": "06-7",
    "김득신 - 파적도": "06-7",
    "전기 - 매화초옥도": "06-7",
    "조선 후기 산수화(달빛 산수화)": "06-7",
    "조선 후기 산수화(버드나무와 배)": "06-7",
    "백자 달항아리": "06-7",
    "(가) 백자 달항아리": "06-7",
    "(라) 백자 청화 매죽문 항아리(청화백자)": "06-7",
    "백자 청화 물고기 모양 연적": "06-7",
}

RE_SYMBOL_CHOICE = re.compile(
    r"^(?:"
    r"[ㄱㄴㄷㄹ,\s]+"
    r"|\([가-마]\)"
    r"|(?:\([가-라]\)\s*[-–—]\s*){2,3}\([가-라]\)"
    r")$"
)


def score_single_text(text: str) -> list[tuple[float, str]]:
    """Score a standalone historical sentence against 01-1..09-6 (excluding Era 10 rules)."""
    scores: dict[str, float] = defaultdict(float)
    for tid, rules in THEME_RULES.items():
        if tid.startswith("10-"):
            continue
        for pat, w in rules:
            hits = set(re.findall(pat, text))
            if hits:
                scores[tid] += w * min(3, len(hits))
    ranked = sorted(((sc, tid) for tid, sc in scores.items()), reverse=True)
    return ranked


def main() -> None:
    IN_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    all_data = json.loads((TEXT_DIR / "all-questions.json").read_text(encoding="utf-8"))
    units_db = json.loads((TEXT_DIR / "units.json").read_text(encoding="utf-8"))
    q_theme_map = {qid: info["theme"] for qid, info in units_db["questionMap"].items()}

    items: list[dict[str, Any]] = []

    # 1. Shared Passages (7)
    for sp in all_data["sharedPassages"]:
        eid = sp["examId"]
        first_q = f"{eid}-{sp['questions'][0]:02d}"
        parent_theme = q_theme_map[first_q]
        items.append(
            {
                "atomId": f"sp:{eid}_{sp['id']}",
                "kind": "shared",
                "examId": eid,
                "number": sp["questions"][0],
                "questionId": first_q,
                "sourceLabel": f"제{eid}회 {sp['questions'][0]}~{sp['questions'][-1]}번 공통지문",
                "text": sp["text"],
                "parentTheme": parent_theme,
                "s1Theme": parent_theme,
                "confidence": "high",
                "needsAiReview": False,
            }
        )

    # 2. Every Question's Stem+Stimulus (1,050) + All 5 Choices (5,250)
    unmapped_artifacts = set()
    for q in all_data["questions"]:
        qid = q["id"]
        eid = q["examId"]
        num = q["number"]
        ans = q.get("answer")
        neg = is_negative_stem(q["stem"])
        parent_theme = q_theme_map[qid]

        # A) Question stem + stimulus atom
        stim_full = q["stem"]
        if q.get("stimulus"):
            stim_full = f"{q['stem']}\n{q['stimulus']}"
        items.append(
            {
                "atomId": f"q:{qid}:stim",
                "kind": "stimulus",
                "examId": eid,
                "number": num,
                "questionId": qid,
                "sourceLabel": f"제{eid}회 {num}번 지문",
                "stem": q["stem"],
                "text": q["stimulus"] if q.get("stimulus") else q["stem"],
                "fullText": stim_full,
                "parentTheme": parent_theme,
                "s1Theme": parent_theme,
                "confidence": "high",
                "needsAiReview": False,
            }
        )

        # B) All 5 choices
        for c in q["choices"]:
            cidx = c["index"]
            ctext = c["text"].strip()
            is_ans = (ans == cidx) or (q.get("specialRuling") == "all_correct")
            atom_id = f"q:{qid}:c{cidx}"
            circled = "①②③④⑤"[cidx - 1]
            src_label = f"제{eid}회 {num}번 {circled}"

            # Case 1: Labeled image artifact choice (225)
            if c.get("isImage") and c.get("artifactLabel"):
                lbl = c["artifactLabel"]
                mapped = ARTIFACT_THEME_MAP.get(lbl)
                if not mapped:
                    unmapped_artifacts.add(lbl)
                    mapped = parent_theme
                items.append(
                    {
                        "atomId": atom_id,
                        "kind": "artifact",
                        "examId": eid,
                        "number": num,
                        "choiceIndex": cidx,
                        "isAnswer": is_ans,
                        "questionId": qid,
                        "sourceLabel": src_label,
                        "text": ctext,
                        "artifactLabel": lbl,
                        "artifactEra": c.get("era", ""),
                        "parentTheme": parent_theme,
                        "s1Theme": mapped,
                        "confidence": "high" if lbl in ARTIFACT_THEME_MAP else "low",
                        "needsAiReview": lbl not in ARTIFACT_THEME_MAP,
                    }
                )
                continue

            # Case 2: Symbolic choice (ㄱ, ㄴ / (가)-(나)-(다) / (가)~(마))
            if RE_SYMBOL_CHOICE.fullmatch(ctext):
                items.append(
                    {
                        "atomId": atom_id,
                        "kind": "choice-symbol",
                        "examId": eid,
                        "number": num,
                        "choiceIndex": cidx,
                        "isAnswer": is_ans,
                        "questionId": qid,
                        "sourceLabel": src_label,
                        "text": ctext,
                        "parentTheme": parent_theme,
                        "s1Theme": parent_theme,
                        "confidence": "high",
                        "needsAiReview": False,
                    }
                )
                continue

            # Case 3: Descriptive text choice (~4,700)
            # Determine best Stage 1 candidate theme for THIS choice text individually!
            ranked = score_single_text(ctext)
            # Does this choice definitely belong to parentTheme structurally?
            # (Positive question's answer choice when parent is NOT Era 10; or Negative question's 4 non-answer choices when parent is NOT Era 10)
            belongs_to_parent = (not parent_theme.startswith("10-")) and (
                (not neg and is_ans) or (neg and not is_ans)
            )

            if belongs_to_parent:
                # If standalone keyword score strongly agrees with same era as parent, check sub-unit
                if ranked and ranked[0][1].split("-")[0] == parent_theme.split("-")[0] and ranked[0][0] >= 3.5:
                    s1_theme = ranked[0][1]
                    conf = "high" if s1_theme == parent_theme else "medium"
                else:
                    s1_theme = parent_theme
                    conf = "high"
                # Still send all descriptive choices in Stage 2 review if medium/low OR if parent is 10-* OR if distractor!
                needs_ai = (conf != "high") or (ranked and ranked[0][1].split("-")[0] != parent_theme.split("-")[0] and ranked[0][0] >= 3.5)
            else:
                # Distractor choice OR choice inside an Era-10 cross-era/regional question!
                if ranked and ranked[0][0] >= 3.2:
                    s1_theme = ranked[0][1]
                    margin = ranked[0][0] - (ranked[1][0] if len(ranked) > 1 else 0.0)
                    conf = "high" if (ranked[0][0] >= 6.0 and margin >= 2.5) else "medium"
                elif ranked:
                    s1_theme = ranked[0][1]
                    conf = "low"
                else:
                    s1_theme = parent_theme
                    conf = "low"
                needs_ai = True  # Review EVERY distractor & Era-10 choice semantically!

            items.append(
                {
                    "atomId": atom_id,
                    "kind": "choice",
                    "examId": eid,
                    "number": num,
                    "choiceIndex": cidx,
                    "isAnswer": is_ans,
                    "isNegativeQuestion": neg,
                    "questionId": qid,
                    "sourceLabel": src_label,
                    "text": ctext,
                    "parentTheme": parent_theme,
                    "s1Theme": s1_theme,
                    "confidence": conf,
                    "needsAiReview": needs_ai,
                }
            )

    # Manual reclassifications verified by hand (rule-based theme was wrong and the atom is not AI-reviewed)
    #  - q:67-23:c5 "솔빈부의 특산품인 말을 수입하는 상인": 조선 후기(06-5) 문항의 오답 선지이지만 내용은 발해(03-3)
    manual_theme_overrides = {"q:67-23:c5": "03-3"}
    for it in items:
        if it["atomId"] in manual_theme_overrides and not it["needsAiReview"]:
            it["s1Theme"] = manual_theme_overrides[it["atomId"]]
            it["confidence"] = "manual"

    # Save Stage 1 corpus
    (TEXT_DIR / "corpus_stage1.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "totalAtoms": len(items),
                "items": items,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    # Summary stats
    by_kind = Counter(it["kind"] for it in items)
    review_items = [it for it in items if it["needsAiReview"]]
    by_conf = Counter(it["confidence"] for it in items)

    print("=== STAGE 1 TEXT CORPUS DECOMPOSITION ===")
    print(f"Total text atoms: {len(items)}")
    print("By kind:", dict(by_kind))
    print("By confidence:", dict(by_conf))
    print(f"Unmapped artifacts: {len(unmapped_artifacts)} {unmapped_artifacts}")
    print(f"Items queued for Stage 2 AI semantic review: {len(review_items)}")

    # Split ALL review_items into 8 compact, evenly sized batch files (~450 items each, ~35KB each!)
    # Include parent question's stem snippet so AI reviewer has full context for implicit subjects!
    q_stem_map = {q["id"]: q["stem"] for q in all_data["questions"]}
    n_batches = 8
    chunk_size = (len(review_items) + n_batches - 1) // n_batches
    for b_idx in range(n_batches):
        chunk = review_items[b_idx * chunk_size : (b_idx + 1) * chunk_size]
        lines = []
        for it in chunk:
            qid = it["questionId"]
            stem_short = q_stem_map.get(qid, "")[:45]
            ans_flag = "ANS" if it.get("isAnswer") else "DIS"
            neg_flag = "NEG" if it.get("isNegativeQuestion") else "POS"
            lines.append(
                f"{it['atomId']} | {ans_flag}/{neg_flag} | p={it['parentTheme']} | s1={it['s1Theme']}({it['confidence'][0]}) | {it['text']}  // stem:{stem_short}"
            )
        p = IN_DIR / f"c_batch_{b_idx + 1:02d}.txt"
        p.write_text("\n".join(lines), encoding="utf-8")
        print(f"  Wrote {p.name}: {len(chunk)} items, {p.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
