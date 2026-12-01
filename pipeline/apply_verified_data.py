"""Apply visually verified short-choice fixes, 66-30/66-11 fixes, and all 45 image-choice
artifact/heritage labels (225 choices) across all 21 exams (1,050 questions).

Updates:
- data/text/exam-61.json .. exam-81.json
- data/text/all-questions.json
- data/text/visual_items.json
- data/text/audit-report.json
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
TEXT_DIR = BASE_DIR / "data" / "text"

# 1. Visually verified exact choices for OCR short-choice / multi-line edge cases
BOGI_STD = ["ㄱ, ㄴ", "ㄱ, ㄷ", "ㄴ, ㄷ", "ㄴ, ㄹ", "ㄷ, ㄹ"]
ORD3_A = ["(가) - (나) - (다)", "(가) - (다) - (나)", "(나) - (가) - (다)", "(나) - (다) - (가)", "(다) - (나) - (가)"]
ORD3_B = ["(가) - (나) - (다)", "(가) - (다) - (나)", "(나) - (가) - (다)", "(나) - (다) - (가)", "(다) - (가) - (나)"]
ORD4_A = ["(가) - (나) - (다) - (라)", "(가) - (다) - (나) - (라)", "(나) - (가) - (라) - (다)", "(나) - (다) - (가) - (라)", "(다) - (라) - (나) - (가)"]
ORD4_B = ["(가) - (나) - (다) - (라)", "(가) - (나) - (라) - (다)", "(나) - (가) - (라) - (다)", "(나) - (다) - (가) - (라)", "(다) - (라) - (나) - (가)"]

VERIFIED_TEXT_CHOICES: dict[str, list[str]] = {
    # <보기> standard pairs
    "61-30": BOGI_STD,
    "63-40": BOGI_STD,
    "64-31": BOGI_STD,
    "64-43": BOGI_STD,
    "65-45": BOGI_STD,
    "66-13": BOGI_STD,
    "66-45": BOGI_STD,
    "67-02": BOGI_STD,
    "67-18": BOGI_STD,
    "67-38": BOGI_STD,
    "67-48": BOGI_STD,
    "68-37": BOGI_STD,
    "69-03": BOGI_STD,
    "69-35": BOGI_STD,
    "74-18": BOGI_STD,
    # Order (가)~(다)
    "61-23": ORD3_A,
    "63-17": ORD3_A,
    "65-14": ORD3_B,
    "65-35": ORD3_B,
    "66-11": ORD3_A,
    "67-26": ORD3_A,
    "68-13": ORD3_A,
    "68-31": ORD3_A,
    "69-07": ORD3_A,
    "69-37": ORD3_A,
    "74-14": ORD3_B,
    "78-02": ORD3_B,
    # Order (가)~(라)
    "61-29": ORD4_A,
    "63-47": ORD4_B,
    "65-26": ORD4_A,
    "67-47": ORD4_B,
    "69-47": ORD4_B,
    # OCR dropped choice 1 and split choice 5 over two lines, shifting every choice by one
    "79-38": [
        "함경도와 황해도에서 방곡령이 선포되었다.",
        "일본의 토지 침탈에 맞서 농광 회사가 설립되었다.",
        "황국 중앙 총상회의 상권 수호 운동이 전개되었다.",
        "회사 설립 시 총독의 허가를 받도록 하는 회사령이 공포되었다.",
        "일본인 감독의 한국인 노동자 구타 사건을 계기로 원산 총파업이 일어났다.",
    ],
    # Multi-line shared-passage text question
    "66-30": [
        "(가) - 만권당에서 원의 학자들과 교유하였으며, 성리학의 보급에 기여하였다.",
        "(가) - 칠대실록의 편찬에 참여하였으며, 문헌공도를 만들어 사학을 진흥시켰다.",
        "(나) - 금석학을 연구하여 북한산비가 진흥왕 순수비임을 고증하였다.",
        "(다) - 한국통사를 저술하였고, 대한민국 임시 정부의 제2대 대통령을 역임하였다.",
        "(다) - 대한매일신보의 주필로 활동하였으며, 폭력을 통한 민중의 직접 혁명을 주장하였다.",
    ],
}

# 2. Visually verified artifact/heritage labels for ALL 45 image-choice questions (225 items)
# Format: (label, era, confidence)
IMAGE_CHOICE_LABELS: dict[str, list[tuple[str, str, str]]] = {
    "61-18": [
        ("청동 은입사 포류수금문 정병", "고려", "high"),
        ("영주 부석사 소조여래좌상", "고려", "high"),
        ("청자 상감운학문 매병", "고려", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("보은 법주사 팔상전", "조선", "high"),
    ],
    "61-28": [
        ("정선 - 인왕제색도", "조선 후기", "high"),
        ("김홍도 - 타작(단원풍속도첩)", "조선 후기", "high"),
        ("신윤복 - 단오풍정(혜원전신첩)", "조선 후기", "high"),
        ("강세황 - 영통동구도(송도기행첩)", "조선 후기", "high"),
        ("김정희 - 세한도", "조선 후기", "high"),
    ],
    "62-05": [
        ("경주 분황사 모전석탑", "신라", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("익산 미륵사지 석탑", "백제", "high"),
        ("발해 영광탑", "발해", "high"),
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
    ],
    "63-10": [
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("익산 미륵사지 석탑", "백제", "high"),
        ("구례 화엄사 사사자 삼층석탑", "통일 신라", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
    ],
    "63-15": [
        ("백제 금동대향로", "백제", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("청자 상감 모란문 표주박모양 주전자", "고려", "high"),
        ("발해 이불병좌상", "발해", "high"),
        ("정선 - 인왕제색도", "조선 후기", "high"),
    ],
    "63-46": [
        ("경주 석굴암 본존불", "통일 신라", "high"),
        ("금동 관음보살 좌상", "고려 말~조선 초", "high"),
        ("하남 하사창동 철조석가여래좌상", "고려", "high"),
        ("금동미륵보살반가사유상(국보 제83호)", "삼국 시대", "high"),
        ("영주 부석사 소조여래좌상", "고려", "high"),
    ],
    "64-04": [
        ("발해 이불병좌상", "발해", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("고구려 해뚫음무늬 금동관(청암리 토성 출토)", "고구려", "high"),
        ("경주 금령총 기마인물형 토기", "신라", "high"),
        ("백제 금동대향로", "백제", "high"),
    ],
    "64-16": [
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("논산 관촉사 석조 미륵보살 입상", "고려", "high"),
        ("원주 법천사지 지광국사 탑비", "고려", "high"),
        ("보은 법주사 팔상전", "조선", "high"),
        ("영주 부석사 무량수전", "고려", "high"),
    ],
    "65-04": [
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("백제 무령왕릉 석수(진묘수)", "백제", "high"),
        ("백제 칠지도", "백제", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("경주 금령총 기마인물형 토기", "신라", "high"),
    ],
    "65-17": [
        ("예산 수덕사 대웅전", "고려", "high"),
        ("구례 화엄사 각황전", "조선", "high"),
        ("영주 부석사 무량수전", "고려", "high"),
        ("안동 봉정사 극락전", "고려", "high"),
        ("보은 법주사 팔상전", "조선", "high"),
    ],
    "65-22": [
        ("안견 - 몽유도원도", "조선 전기", "high"),
        ("김정희 - 세한도", "조선 후기", "high"),
        ("정선 - 금강전도", "조선 후기", "high"),
        ("강희안 - 고사관수도", "조선 전기", "high"),
        ("정선 - 인왕제색도", "조선 후기", "high"),
    ],
    "66-03": [
        ("청동 은입사 포류수금문 정병", "고려", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("경주 천마총 금관(신라 금관)", "신라", "high"),
        ("발해 이불병좌상", "발해", "high"),
        ("백제 금동대향로", "백제", "high"),
    ],
    "66-17": [
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("경주 정혜사지 십삼층석탑", "통일 신라", "high"),
        ("개성 경천사지 십층석탑", "고려", "high"),
        ("발해 영광탑", "발해", "high"),
        ("정선 정암사 수마노탑", "고려", "high"),
    ],
    "67-04": [
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("발해 영광탑", "발해", "high"),
        ("경주 분황사 모전석탑", "신라", "high"),
        ("익산 미륵사지 석탑", "백제", "high"),
    ],
    "67-16": [
        ("파주 용미리 마애이불입상", "고려", "high"),
        ("경산 팔공산 관봉 석조여래좌상(갓바위)", "통일 신라", "high"),
        ("논산 관촉사 석조 미륵보살 입상(은진미륵)", "고려", "high"),
        ("서산 용현리 마애여래삼존상", "백제", "high"),
        ("안동 이천동 마애여래입상", "고려", "high"),
    ],
    "68-10": [
        ("발해 이불병좌상", "발해", "high"),
        ("영주 부석사 소조여래좌상", "고려", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("경주 석굴암 본존불", "통일 신라", "high"),
        ("금동 관음보살 좌상", "고려 말~조선 초", "high"),
    ],
    "68-49": [
        ("(가) 백자 달항아리", "조선", "high"),
        ("(나) 청자 오리 모양 연적(순청자)", "고려", "high"),
        ("(다) 가지무늬 토기(채문 토기 - 분청사기 오연결)", "청동기", "high"),
        ("(라) 백자 청화 매죽문 항아리(청화백자)", "조선", "high"),
        ("(마) 청자 상감운학문 매병(상감청자)", "고려", "high"),
    ],
    "69-06": [
        ("영주 부석사 소조여래좌상", "고려", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("경주 구황동 금제 여래입상", "통일 신라", "high"),
        ("익산 왕궁리 오층석탑 출토 청동여래입상", "고려", "high"),
        ("발해 이불병좌상", "발해", "high"),
    ],
    "69-16": [
        ("백제 금동대향로", "백제", "high"),
        ("논산 관촉사 석조 미륵보살 입상", "고려", "high"),
        ("청자 투각 칠보무늬 향로", "고려", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("청동 은입사 포류수금문 정병", "고려", "high"),
    ],
    "70-27": [
        ("김홍도 - 씨름(단원풍속도첩)", "조선 후기", "high"),
        ("정선 - 금강전도", "조선 후기", "high"),
        ("김득신 - 파적도", "조선 후기", "high"),
        ("신윤복 - 월하정인(혜원전신첩)", "조선 후기", "high"),
        ("강세황 - 영통동구도(송도기행첩)", "조선 후기", "high"),
    ],
    "71-07": [
        ("구례 화엄사 사사자 삼층석탑", "통일 신라", "high"),
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("경주 분황사 모전석탑", "신라", "high"),
        ("발해 영광탑", "발해", "high"),
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
    ],
    "71-16": [
        ("논산 관촉사 석조 미륵보살 입상", "고려", "high"),
        ("나전 국화 넝쿨무늬 합", "고려", "high"),
        ("고려 불화 수월관음도", "고려", "high"),
        ("개성 경천사지 십층석탑", "고려", "high"),
        ("김득신 - 파적도", "조선 후기", "high"),
    ],
    "72-17": [
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("구례 화엄사 사사자 삼층석탑", "통일 신라", "high"),
        ("익산 미륵사지 석탑", "백제", "high"),
    ],
    "72-23": [
        ("전기 - 매화초옥도", "조선 후기", "high"),
        ("신윤복 - 월하정인(혜원전신첩)", "조선 후기", "high"),
        ("김홍도 - 송석원시사야연도", "조선 후기", "high"),
        ("강희안 - 고사관수도", "조선 전기", "high"),
        ("정선 - 금강전도", "조선 후기", "high"),
    ],
    "73-06": [
        ("단양 신라 적성비", "신라", "high"),
        ("백제 무령왕릉 석수(진묘수)", "백제", "high"),
        ("가야 철제 갑옷(종장판갑)", "가야", "high"),
        ("농경문 청동기", "청동기", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
    ],
    "73-26": [
        ("정선 - 금강내산도", "조선 후기", "high"),
        ("김홍도 - 산수인물도", "조선 후기", "high"),
        ("신윤복 - 월하정인(혜원전신첩)", "조선 후기", "high"),
        ("강세황 - 영통동구도(송도기행첩)", "조선 후기", "high"),
        ("안견 - 몽유도원도", "조선 전기", "high"),
    ],
    "74-13": [
        ("경주 금령총 기마인물형 토기", "신라", "high"),
        ("청자 투각 칠보무늬 향로", "고려", "high"),
        ("청동 은입사 포류수금문 정병", "고려", "high"),
        ("나전 국화 넝쿨무늬 합", "고려", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
    ],
    "74-19": [
        ("종묘 정전", "조선", "high"),
        ("경복궁 향원정", "조선", "high"),
        ("영주 부석사 무량수전", "고려", "high"),
        ("창덕궁 후원 주합루(규장각)와 어수문", "조선", "high"),
        ("보은 법주사 팔상전", "조선", "high"),
    ],
    "75-03": [
        ("백제 금동대향로", "백제", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("가야 철제 갑옷(종장판갑)", "가야", "high"),
        ("발해 상경 용천부 석등", "발해", "high"),
        ("경주 천마총 천마도", "신라", "high"),
    ],
    "75-18": [
        ("익산 미륵사지 석탑", "백제", "high"),
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
        ("개성 경천사지 십층석탑", "고려", "high"),
        ("발해 영광탑", "발해", "high"),
        ("경주 분황사 모전석탑", "신라", "high"),
    ],
    "76-04": [
        ("백제 산수무늬 벽돌", "백제", "high"),
        ("경주 천마총 금관(신라 금관)", "신라", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("가야 철제 갑옷(종장판갑)", "가야", "high"),
        ("발해 이불병좌상", "발해", "high"),
    ],
    "76-17": [
        ("청자 어룡 모양 주전자(고려 상형청자)", "고려", "high"),
        ("백자 청화 잉어 모양 연적", "조선 후기", "high"),
        ("분청사기 철화 어문 자라병", "조선 전기", "high"),
        ("가야 수레바퀴 모양 토기", "가야", "high"),
        ("분청사기 코끼리 모양 상준", "조선 전기", "high"),
    ],
    "76-27": [
        ("김득신 - 파적도", "조선 후기", "high"),
        ("김준근 - 초례도(기산풍속도첩)", "조선 후기", "high"),
        ("신윤복 - 월하정인(혜원전신첩)", "조선 후기", "high"),
        ("김홍도 - 타작(단원풍속도첩)", "조선 후기", "high"),
        ("강희안 - 고사관수도", "조선 전기", "high"),
    ],
    "77-04": [
        ("백제 금동대향로", "백제", "high"),
        ("백제 칠지도", "백제", "high"),
        ("농경문 청동기", "청동기", "high"),
        ("경주 천마총 새날개 모양 금제 관식", "신라", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
    ],
    "77-13": [
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("청자 상감 모란문 표주박모양 주전자", "고려", "high"),
        ("고려 불화 수월관음도", "고려", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("논산 관촉사 석조 미륵보살 입상", "고려", "high"),
    ],
    "78-09": [
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("하남 하사창동 철조석가여래좌상", "고려", "high"),
        ("발해 이불병좌상", "발해", "high"),
        ("영주 부석사 소조여래좌상", "고려", "high"),
        ("경주 구황동 금제 여래입상", "통일 신라", "high"),
    ],
    "78-14": [
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("발해 영광탑", "발해", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
        ("경주 불국사 삼층석탑(석가탑)", "통일 신라", "high"),
        ("경주 분황사 모전석탑", "신라", "high"),
    ],
    "78-26": [
        ("신윤복 - 월하정인(혜원전신첩)", "조선 후기", "high"),
        ("전기 - 매화초옥도", "조선 후기", "high"),
        ("김홍도 - 산수인물도", "조선 후기", "high"),
        ("김득신 - 파적도", "조선 후기", "high"),
        ("김정희 - 세한도", "조선 후기", "high"),
    ],
    "79-06": [
        ("부여 정림사지 오층석탑", "백제", "high"),
        ("경주 불국사 다보탑", "통일 신라", "high"),
        ("발해 영광탑", "발해", "high"),
        ("구례 화엄사 사사자 삼층석탑", "통일 신라", "high"),
        ("평창 월정사 팔각 구층 석탑", "고려", "high"),
    ],
    "79-11": [
        ("발해 이불병좌상", "발해", "high"),
        ("경주 천마총 금관(신라 금관)", "신라", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
        ("백제 금동대향로", "백제", "high"),
        ("청자 상감 모란문 표주박모양 주전자", "고려", "high"),
    ],
    "80-03": [
        ("경주 불국사 다보탑", "통일 신라", "high"),
        ("발해 영광탑", "발해", "high"),
        ("개성 경천사지 십층석탑", "고려", "high"),
        ("익산 미륵사지 석탑", "백제", "high"),
        ("경주 분황사 모전석탑", "신라", "high"),
    ],
    "80-13": [
        ("백제 칠지도", "백제", "high"),
        ("농경문 청동기", "청동기", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("청동 은입사 포류수금문 정병", "고려", "high"),
        ("백제 금동대향로", "백제", "high"),
    ],
    "81-06": [
        ("가야 철제 갑옷과 투구(판갑과 투구)", "가야", "high"),
        ("백제 금동대향로", "백제", "high"),
        ("경주 호우총 청동 그릇(호우명 그릇)", "고구려·신라", "high"),
        ("백제 칠지도", "백제", "high"),
        ("금동 연가 7년명 여래입상", "고구려", "high"),
    ],
    "81-18": [
        ("논산 관촉사 석조 미륵보살 입상", "고려", "high"),
        ("농경문 청동기", "청동기", "high"),
        ("경주 천마총 금관(신라 금관)", "신라", "high"),
        ("백자 달항아리", "조선", "high"),
        ("백제 무령왕릉 석수(진묘수)", "백제", "high"),
    ],
    "81-25": [
        ("안견 - 몽유도원도", "조선 전기", "high"),
        ("김정희 - 세한도", "조선 후기", "high"),
        ("정선 - 인왕제색도", "조선 후기", "high"),
        ("강세황 - 영통동구도(송도기행첩)", "조선 후기", "high"),
        ("김홍도 - 추성부도", "조선 후기", "high"),
    ],
}


def polish_stem_ocr(stem: str) -> str:
    """Fix recurring WinRT OCR punctuation glitches on Korean question stems."""
    s = stem.strip()
    s = re.sub(r"것은['\"\(\[]?2$", "것은?", s)
    s = re.sub(r"것은\s*$", "것은?", s)
    s = re.sub(r"고른$", "고른 것은?", s)
    s = re.sub(r"나열한$", "나열한 것은?", s)
    s = s.replace("옳지 않읕 것은", "옳지 않은 것은")
    s = s.replace("적절하지 않을 것은", "적절하지 않은 것은")
    s = s.replace("적절하지 않음 것은", "적절하지 않은 것은")
    s = s.replace("해당히는", "해당하는")
    return s


def main() -> None:
    all_exams = []
    all_questions = []
    all_shared = []
    image_choice_items = []
    map_label_items = []
    visual_material_ids = []
    needs_review = []
    empty_stems = []

    for exam_path in sorted(TEXT_DIR.glob("exam-*.json")):
        ex = json.loads(exam_path.read_text(encoding="utf-8"))
        eid = ex["id"]

        for q in ex["questions"]:
            qid = q["id"]
            if q["source"] == "winrt-ocr":
                q["stem"] = polish_stem_ocr(q["stem"])

            if qid in VERIFIED_TEXT_CHOICES:
                q["choices"] = [
                    {"index": i + 1, "text": txt}
                    for i, txt in enumerate(VERIFIED_TEXT_CHOICES[qid])
                ]
                q["questionType"] = "text-choices"
                q["choicesVerified"] = True
                # For 66-30, clear stimulus since choices were mixed into stimulus previously
                if qid in ("66-30", "61-29", "63-47", "67-47", "69-47"):
                    q["stimulus"] = ""

            elif qid in IMAGE_CHOICE_LABELS:
                labels = IMAGE_CHOICE_LABELS[qid]
                q["questionType"] = "image-choices"
                q["hasVisualMaterial"] = True
                q["choicesVerified"] = True
                q["choices"] = [
                    {
                        "index": i + 1,
                        "text": f"[이미지] {lbl}",
                        "isImage": True,
                        "artifactLabel": lbl,
                        "era": era,
                        "confidence": conf,
                        "needsReview": conf != "high",
                    }
                    for i, (lbl, era, conf) in enumerate(labels)
                ]

            # Audit collection
            all_questions.append(q)
            if not q["stem"]:
                empty_stems.append(qid)
            if q["hasVisualMaterial"]:
                visual_material_ids.append(qid)

            if q["questionType"] == "image-choices":
                image_choice_items.append(
                    {
                        "id": qid,
                        "examId": q["examId"],
                        "number": q["number"],
                        "points": q["points"],
                        "answer": q["answer"],
                        "answerLabel": q["choices"][q["answer"] - 1].get("artifactLabel", ""),
                        "source": q["source"],
                        "stem": q["stem"],
                        "stimulus": q["stimulus"],
                        "image": q["image"],
                        "choices": q["choices"],
                    }
                )
            elif q["questionType"] == "map-or-label-choices":
                map_label_items.append(
                    {
                        "id": qid,
                        "examId": q["examId"],
                        "number": q["number"],
                        "points": q["points"],
                        "answer": q["answer"],
                        "stem": q["stem"],
                        "image": q["image"],
                        "choices": q["choices"],
                    }
                )

            if q["questionType"] not in ("text-choices", "image-choices", "map-or-label-choices") or any(
                not c.get("text") for c in q["choices"]
            ):
                needs_review.append(
                    {
                        "id": qid,
                        "questionType": q["questionType"],
                        "choiceLens": [len(c.get("text", "")) for c in q["choices"]],
                    }
                )

        exam_path.write_text(json.dumps(ex, ensure_ascii=False, indent=2), encoding="utf-8")
        all_exams.append(ex)
        for sp in ex.get("sharedPassages", []):
            all_shared.append({"examId": eid, **sp})

    # Write combined all-questions.json
    (TEXT_DIR / "all-questions.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "totalExams": len(all_exams),
                "totalQuestions": len(all_questions),
                "totalSharedPassages": len(all_shared),
                "sharedPassages": all_shared,
                "questions": all_questions,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    # Write dedicated visual_items.json (image-choices with full artifact labels + map/timeline + visual index)
    med_conf_items = [
        {
            "questionId": it["id"],
            "choiceIndex": c["index"],
            "artifactLabel": c["artifactLabel"],
            "era": c["era"],
        }
        for it in image_choice_items
        for c in it["choices"]
        if c.get("needsReview")
    ]
    (TEXT_DIR / "visual_items.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "summary": {
                    "imageChoiceQuestions": len(image_choice_items),
                    "labeledArtifactChoices": sum(len(it["choices"]) for it in image_choice_items),
                    "highConfidenceChoices": sum(
                        1 for it in image_choice_items for c in it["choices"] if c.get("confidence") == "high"
                    ),
                    "mediumConfidenceChoices": len(med_conf_items),
                    "mapOrTimelineChoiceQuestions": len(map_label_items),
                    "totalQuestionsWithVisualMaterial": len(visual_material_ids),
                },
                "mediumConfidenceReviewList": med_conf_items,
                "imageChoiceQuestions": image_choice_items,
                "mapOrLabelChoiceQuestions": map_label_items,
                "visualMaterialQuestionIds": visual_material_ids,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    # Write final audit-report.json
    audit = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalExams": len(all_exams),
        "totalQuestions": len(all_questions),
        "totalSharedPassages": len(all_shared),
        "bySource": {
            "pdf-text": sum(1 for q in all_questions if q["source"] == "pdf-text"),
            "winrt-ocr": sum(1 for q in all_questions if q["source"] == "winrt-ocr"),
        },
        "byType": {
            "text-choices": sum(1 for q in all_questions if q["questionType"] == "text-choices"),
            "image-choices": len(image_choice_items),
            "map-or-label-choices": len(map_label_items),
            "needs-review": len(needs_review),
        },
        "hasVisualMaterialCount": len(visual_material_ids),
        "emptyStemCount": len(empty_stems),
        "emptyStemIds": empty_stems,
        "needsReviewCount": len(needs_review),
        "needsReviewItems": needs_review,
        "sharedPassagesEmptyText": [sp["id"] for sp in all_shared if not sp.get("text")],
    }
    (TEXT_DIR / "audit-report.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=== FINAL 1,050-QUESTION AUDIT ===")
    print(json.dumps(audit, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
