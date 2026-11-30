"""이론정리 배지(개념 카드 · 단서 카드 · 유적 지도 · 비교 카드) → 실제 기출 문제 매핑 생성기 (v2: 정밀 동시 검색).

핵심 원칙:
1. 본문 일반어 폴백(lead 폴백) 완전 금지 — '이름', '방식' 같은 일반어 오매칭 원천 차단.
2. 단서 메모(era-01..10.txt) + 시험지 원문(exam-61..81.json) 동시 검색 (시대 필터·동명이의 차단 유지).
   - 시험지 사진에 단어가 실제로 적혀 있으면 누락 없이 포착
   - 시험지에는 간접 단서만 있고 해설 메모에 사건명이 적힌 경우(예: 병인양요)도 함께 포착
3. 모든 배지 키: "{topicId}|{kind}|{normKey}" (kind: def | clue | sm | cmp)
   값: {"c": [직접 출제 qid...], "r": [선지 등장 qid...]}
"""
import glob
import json
import os
import re
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ANN_SRC = os.path.join(ROOT, "pipeline", "annotations_src")
THEORY_DIR = os.path.join(ROOT, "data", "text", "theory")
EXAM_DIR = os.path.join(ROOT, "data", "text")
# 키워드 방식 결과는 '후보'로만 저장 — 화면용 badge-map.js 는 build_badge_assign.py 가 AI 배정과 합쳐서 만듦
OUT_JS = os.path.join(ROOT, "data", "annotations", "badge-map-keyword.js")
OUT_REPORT = os.path.join(ANN_SRC, "badge-report.txt")
OUT_DEBUG = os.path.join(ANN_SRC, "badge-terms-debug.json")
OVERRIDES_PATH = os.path.join(ANN_SRC, "badge-overrides.json")

# 일반어·서술어·추상명사·시기명 차단 목록 (단독 매칭 금지)
GENERIC_STOP = set(
    """
    지방 행정 구역 정치 경제 사회 문화 사상 제도 개혁 정책 체제 구조 통치 조직 기구 중앙 군사 교육
    관리 선발 등용 시험 학교 학문 왕권 귀족 호족 신분 계급 농민 백성 토지 조세 수취 세금 화폐 무역
    상업 수공업 농업 불교 유교 성리학 실학 문학 예술 건축 석탑 불상 회화 역사 기록 편찬 전쟁 전투
    침략 항쟁 저항 봉기 반란 정변 운동 활동 단체 의거 선언 조약 협정 회담 정부 대통령 헌법 개헌 선거
    국회 민주 민주화 통일 외교 교류 관계 대외 파견 설치 실시 시행 폐지 확대 개편 정비 창설 수립 결성
    제정 반포 공포 발표 체결 추진 전개 발전 변화 성장 성립 확립 강화 등장 시작 배경 과정 결과 영향
    의미 특징 대표 주요 핵심 일반 특수 이원적 독자 독자적 전국 국내 국외 동북 서북 남북 북방 한반도
    중국 일본 미국 소련 러시아 영국 프랑스 제1차 제2차 제3차 제4차 1차 2차 3차 초기 전기 중기 후기 말기
    시대 시기 왕조 국가 나라 세력 인물 사건 정상 자유 기본 합의 강제 퇴위 점령 탄압 수탈 수호 정벌
    격퇴 승리 패배 피란 천도 건국 멸망 분단 광복 해방 독립 민족 근대 현대 고대 중세 생활 무덤 토기
    유물 유적 지표 범위 질서 독점 집권 함락 계승 재편 운영 수용 해석 비교 장수 지역 도시 지도 탐구
    전통 사찰 궁궐 왕실 사료 문헌 학자 사상가 정권 기틀 완성 기반 확산 융성 경쟁 의의 한계 성격 구성
    권한 기능 역할 내용 원칙 목적 계기 도화선 좌절 실패 극복 대응 대책 갈등 분열 대립 통합 연합 합작
    연대 협력 투쟁 시위 파업 쟁의 결사 창립 간행 저술 축조 건립 중건 복원 등재 지정 발견 출토 제작
    발행 유통 보급 장려 육성 진흥 억제 견제 숙청 탄핵 처형 유배 피살 순국 희생 하야 출범 발단 구호
    시련 전선 지방관 하층민 민생 수령 부계 장자 관학 사학
    회의 전사 승전 정리 철폐 국제 시설 사절 차별 창간 자금 애국 이동 대첩 조작 대중 비밀 연구 합류
    결렬 결정 공동 성명 세계 가입 시정 대사 의주 교장 원군 해주 왕의 운동의 고려의 고구려의 백제의
    숭배 공사 경기 최고 최초 이후 이전 옳음 대한 제국 임시 협회 반대 건의 항일 한인 여왕 연호 기관
    관제 하사 확장 전성 전성기 변천 이름 방식 실제 문서 서적 서적문서관리 감찰 감찰기구 교육기관
    최고교육기관 전환 자주 요구 항전 국민 여성 착공 혁파 조사 사사 처단 대원 영문 상소 소작 노동
    계획 회사 총독 총독부 지대 대학 정주 철도 사자 선인 운동에 공신 반정 동맹 나당 조선총독부
    대왕 국호 왕위
    구석기 신석기 청동기 철기 고조선 삼국 고구려 백제 신라 가야 통일신라 발해 후삼국 고려 조선
    조선전기 조선후기 개항기 대한제국 일제 일제강점기 대한민국 현대사
    무신집권기 무신정권 원간섭기 세도정치기 세도정치 광복직후 미군정기 유신체제 일제식민지
    문벌귀족 신진사대부 권문세족 훈구 사림 붕당 독립운동 독립군 독립선언
    외교경쟁 국제교류 주변국 한문학 말수출 수출 수입 천주교 개신교 기독교 사학12
    """.split()
)

BROAD_KINGS = {
    "태조", "광종", "성종", "현종", "문종", "숙종", "예종", "인종", "의종", "명종", "고종", "충렬왕", "충선왕",
    "공민왕", "우왕", "창왕", "태종", "세종", "세조", "연산군", "중종", "선조", "광해군", "인조", "효종",
    "영조", "정조", "순조", "헌종", "철종", "순종", "근초고왕", "광개토대왕", "장수왕", "무령왕", "성왕",
    "무왕", "의자왕", "법흥왕", "진흥왕", "지증왕", "선덕여왕", "진덕여왕", "문무왕", "신문왕", "경덕왕",
    "원성왕", "진성여왕", "소수림왕", "미천왕", "고국천왕", "고국원왕", "고이왕",
    "이승만", "박정희", "전두환", "노태우", "김영삼", "김대중", "노무현", "이명박", "문재인", "흥선대원군",
}
BROAD_CITIES = {
    "개경", "개성", "서경", "평양", "동경", "경주", "남경", "한양", "서울", "부산", "대구", "광주",
    "전주", "공주", "부여", "충주", "안동", "강화", "강화도", "제주", "제주도", "진주", "마산", "인천",
    "상하이", "만주", "간도", "연해주", "하와이", "도쿄", "충칭",
}

ERA_SIGNALS = {
    "01": ["구석기", "신석기", "청동기", "철기", "고조선", "위만", "부여", "옥저", "동예", "삼한", "마한", "진한", "변한"],
    "02": ["고구려", "백제", "가야", "금관가야", "대가야", "삼국", "근초고", "광개토", "장수왕", "무령왕", "백제성왕", "백제무왕", "의자왕", "소수림", "미천왕", "고국천", "고국원", "고이왕", "법흥왕", "진흥왕", "지증왕", "내물", "선덕여왕", "진덕여왕"],
    "03": ["통일신라", "발해", "후삼국", "후백제", "태봉", "신라하대", "신문왕", "경덕왕", "원성왕", "문무왕", "성덕왕", "흥덕왕", "진성여왕", "장보고", "궁예", "견훤", "대조영", "발해무왕", "발해문왕", "발해선왕", "최치원", "원효", "의상"],
    "04": ["고려", "무신", "원간섭", "공민왕", "왕건", "고려태조", "광종", "고려성종", "고려현종", "고려문종", "고려숙종", "고려예종", "고려인종", "의종", "고려명종", "고려고종", "충렬왕", "충선왕", "우왕", "창왕", "공양왕", "최충", "최우", "최충헌", "서희", "강감찬", "윤관", "묘청", "이자겸", "김부식", "일연", "지눌", "혜심", "요세", "의천", "이색", "정몽주", "신돈", "삼별초"],
    "05": ["조선전기", "조선태조", "태종", "세종", "세조", "조선성종", "연산군", "중종", "조선명종", "선조", "임진왜란", "정유재란", "정도전", "조광조", "이황", "이이", "이순신", "사림", "훈구", "사화"],
    "06": ["조선후기", "광해군", "인조", "효종", "조선현종", "조선숙종", "경종", "영조", "정조", "순조", "헌종", "철종", "세도정치", "병자호란", "정묘호란", "실학", "유형원", "이익", "정약용", "박지원", "박제가", "홍대용", "김정희", "김정호", "대동법", "균역법", "영정법", "탕평", "홍경래", "임술농민"],
    "07": ["흥선대원군", "개항", "강화도조약", "임오군란", "갑신정변", "거문도", "동학", "갑오개혁", "을미개혁", "을미사변", "아관파천", "독립협회", "대한제국", "광무", "을사", "헤이그", "정미", "의병", "애국계몽", "신민회", "국채보상", "통감부", "조선고종", "순종", "명성황후", "김옥균", "전봉준", "서재필", "안중근"],
    "08": ["일제", "총독부", "무단통치", "문화통치", "민족말살", "31운동", "임시정부", "의열단", "한인애국단", "신간회", "독립군", "광복군", "조선어학회", "물산장려", "민립대학", "형평운동", "광주학생", "610만세", "봉오동", "청산리", "간도참변", "미쓰야", "조선의용대", "조선건국동맹", "김구", "김원봉", "안창호", "신채호", "박은식", "윤봉길", "이봉창", "홍범도", "김좌진", "지청천"],
    "09": ["광복", "미군정", "모스크바", "좌우합작", "남북협상", "510총선거", "제헌", "반민특위", "농지개혁", "625", "이승만", "발췌개헌", "사사오입", "419", "장면내각", "516", "박정희", "유신", "부마", "전두환", "518", "6월민주", "노태우", "김영삼", "김대중", "노무현", "이명박", "문재인", "74남북", "남북기본합의서", "615", "104", "IMF", "금융실명제"],
}

HOMONYM_TERMS = {
    "삼사", "과거", "과거제", "향교", "의창", "상평창", "성균관", "경국대전", "성종", "태조", "숙종",
    "현종", "문종", "예종", "인종", "명종", "고종", "무왕", "정종", "국학", "병부", "집사부", "중추원",
    "비변사", "훈련도감", "5군영", "8도", "9주5소경", "5도양계", "대동법", "균역법", "전시과", "과전법",
    "직전법", "녹읍", "관료전", "진대법", "환곡", "사창제", "제위보", "서원", "음서", "국자감", "태학",
    "경당", "승과", "잡과", "문과", "무과", "독서삼품과", "현량과", "중추원관제", "서경", "남경", "동경",
    "사학", "관학", "7재", "6학",
}

# 정밀 개념 → 실제 기출 고유 용어 사전 (제목 표현 ≠ 기출 표현인 경우 정확히 연결)
SYNONYMS = {
    # 03 남북국·발해
    "중앙관제3성6부제": ["3성6부", "정당성", "선조성", "중대성", "대내상"],
    "3성6부제": ["3성6부", "정당성", "선조성", "중대성", "대내상"],
    "지방행정5경15부62주": ["5경15부62주", "5경15부", "5경과15부"],
    "5경15부62주": ["5경15부62주", "5경15부", "5경과15부"],
    "솔빈부의말수출": ["솔빈부"],
    "주변국과의5대교통로": ["조공도", "신라도", "영주도", "거란도", "일본도", "5대교통로"],
    "서역과의국제교류": ["발해삼채", "이불병좌상", "소그드"],
    "당에서의신라vs발해외교경쟁": ["쟁장사건", "등제서열", "빈공과", "오소도", "대봉예", "발해관"],
    "일본과의교류와한문학": ["양태사", "문왕국서", "고려국왕", "일본도"],
    "사방외교": ["발해관", "산둥반도", "장문휴", "흑수말갈"],
    # 04 고려
    "5도": ["5도", "5도양계", "5도와양계", "안찰사"],
    "양계": ["양계", "병마사"],
    "5도와양계": ["5도양계", "5도와양계", "5도", "양계", "안찰사", "병마사"],
    "5도양계": ["5도양계", "5도와양계", "5도", "양계", "안찰사", "병마사"],
    "도병마사": ["도병마사", "도평의사사"],
    "식목도감": ["식목도감"],
    "중추원": ["중추원", "추밀원"],
    "어사대": ["어사대", "대간", "서경권", "간쟁", "봉박"],
    "대간": ["어사대", "대간", "서경권", "간쟁", "봉박"],
    "2성6부제": ["2성6부", "중서문하성", "상서성", "문하시중"],
    "중서문하성": ["중서문하성", "문하시중"],
    "2군6위": ["2군6위", "응양군", "용호군"],
    "주현군": ["주현군", "주진군"],
    "특수행정구역": ["향부곡소", "명학소", "다인철소", "특수행정구역"],
    "향부곡소": ["향부곡소", "명학소", "다인철소", "특수행정구역"],
    "경기와3경": ["3경", "남경", "혜음령", "남경길지"],
    "3경": ["3경", "남경", "혜음령"],
    "관학진흥책": ["서적포", "국학7재", "7재", "양현고", "청연각", "보문각", "경사6학"],
    "국자감": ["국자감"],
    "문헌공도": ["문헌공도", "9재학당", "최충", "사학12도"],
    "9재학당": ["9재학당", "문헌공도", "최충"],
    "사학12도": ["사학12도", "문헌공도", "9재학당", "최충"],
    "음서": ["음서", "공음전"],
    "가족제도와여성의높은지위": ["균분상속", "호주", "재가", "서류부가"],
    "지방관과하층민의주요승전": ["처인성", "김윤후", "충주성", "죽주성", "송문주"],
    "성균관정비와신진사대부육성": ["성균관", "이색", "정몽주"],
    "고려의불교장려정책": ["연등회", "팔관회", "승과", "왕사"],
    "보조국사지눌": ["지눌", "수선사결사", "정혜쌍수", "돈오점수"],
    "진각국사혜심": ["혜심", "유불일치설"],
    "원묘국사요세": ["요세", "백련결사", "법화신앙"],
    "대장도감": ["팔만대장경", "대장도감", "재조대장경"],
    # 02/05/06
    "우경보급": ["우경", "저수지", "벽골제"],
    "포상8국의난": ["포상8국"],
    "고국원왕의전사": ["고국원왕", "소수림왕"],
    "집사부시중강화": ["집사부", "사정부"],
    "신당서해동성국": ["해동성국", "5경15부62주", "5경15부"],
    "양태사밤에다듬이소리를듣고": ["양태사"],
    "합천해인사장경판전": ["해인사", "장경판전", "팔만대장경"],
    "경국대전편찬착수": ["경국대전"],
    "홍문관설치": ["홍문관", "김종직"],
    "이이": ["이이", "율곡", "동호문답", "성학집요", "십만양병설", "격몽요결"],
    "방납": ["방납", "공납"],
    "전란복구": ["동의보감", "양안", "호적"],
    "비변사": ["비변사"],
    "인조반정": ["인조반정"],
    "안용복": ["안용복", "울릉도", "독도"],
    "중농학파": ["유형원", "반계수록", "균전론", "이익", "성호사설", "한전론", "정약용", "여전론", "정전론", "목민심서"],
    "민영수공업의발달과선대제": ["선대제", "민영수공업", "장인세"],
    "성리학적가족질서의정착": ["장자우대", "친영", "족보", "동성마을"],
    # 07 개항기
    "척화비": ["척화비"],
    "오페르트남연군묘도굴미수사건": ["오페르트", "남연군묘"],
    "안동김씨세도축출": ["비변사축소", "의정부기능부활", "삼군부", "대전회통"],
    "당오전발행": ["당오전"],
    "해외사절단파견": ["수신사", "조사시찰단", "영선사", "보빙사"],
    "통상개화론": ["박규수", "오경석", "유홍기", "통상개화론"],
    "구식군인차별": ["임오군란", "별기군", "선혜청"],
    "흥선대원군재집권": ["임오군란", "흥선대원군재집권"],
    "조러비밀협약": ["조러비밀협약", "조러밀약"],
    "황국협회": ["황국협회"],
    "신문지법": ["신문지법"],
    # 08 일제강점기
    "31운동": ["31운동", "기미독립선언", "제암리", "유관순"],
    "31독립선언": ["31운동", "기미독립선언", "태화관", "탑골공원"],
    "31운동의역사적의의": ["31운동", "대한민국임시정부수립"],
    "민주공화제와삼권분립체제": ["임시의정원", "국무원", "대한민국임시헌장", "삼권분립"],
    "임시의정원": ["임시의정원", "이동녕", "이동휘"],
    "독립운동자금": ["독립공채", "애국금", "연통제", "교통국"],
    "윤봉길의거": ["윤봉길", "홍커우공원"],
    "의열단vs한인애국단핵심비교": ["의열단", "한인애국단"],
    "31운동이후만주연해주독립군편성": ["대한독립군", "북로군정서", "서로군정서", "대한독립군단", "홍범도", "김좌진"],
    "근우회": ["근우회"],
    "구호와역사적의의": ["광주학생항일", "신간회진상조사"],
    "사회주의자대거검거사전발각": ["610만세"],
    "실증사학": ["진단학회", "이병도", "손진태", "진단학보"],
    "국외동포의삶과시련": ["신한촌", "중앙아시아", "강제이주"],
    "한국독립당창당과충칭정착": ["한국독립당", "충칭", "주석제", "건국강령"],
    # 09 현대사
    "419혁명": ["419혁명", "315부정선거", "김주열", "허정과도정부"],
    "허정과도정부": ["허정과도정부"],
    "제2공화국헌법": ["내각책임제", "양원제", "장면내각", "3차개헌"],
    "제5공화국헌법": ["대통령선거인단", "7년단임", "8차개헌"],
    "제9차개헌": ["5년단임", "대통령직선제", "9차개헌"],
    "63시위": ["63시위", "한일국교정상화"],
    "10월유신": ["10월유신", "유신헌법", "통일주체국민회의", "유신정우회"],
    "개헌청원100만인서명운동": ["개헌청원", "백만인서명", "100만인서명"],
    "623평화통일외교정책선언": ["623특별성명", "623선언"],
    "1212군사반란": ["1212", "신군부", "비상계엄확대"],
    "518민주화운동": ["518민주화운동", "시민군", "옛전남도청", "공수부대"],
    "6월민주항쟁": ["6월민주항쟁", "6월항쟁", "박종철", "이한열", "413호헌", "629선언", "호헌철폐"],
    "최초이산가족고향방문단교환": ["이산가족고향방문", "고향방문을최초", "최초로성사", "최초로실현"],
    "74남북공동성명": ["74남북공동성명", "남북조절위원회"],
    "615남북공동선언": ["615남북공동선언", "615공동선언", "제1차남북정상회담"],
    "104남북정상선언": ["104남북정상선언", "제2차남북정상회담"],
    "노무현정부개성공단착공104남북정상선언": ["104남북정상선언", "개성공단착공", "개성공업지구건설이착공"],
    "427판문점선언": ["판문점선언"],
    "919평양공동선언": ["평양공동선언"],
    "위례성건국과고이왕의국가기틀": ["고이왕", "6좌평", "16관등", "풍납토성", "몽촌토성", "위례성"],
    "풍수지리설의도입과도선": ["풍수지리", "도선"],
    "사패와대농장확대농민몰락": ["대농장", "사패전", "전민변정도감"],
    "신진사대부의분화온건파vs급진파": ["정몽주", "이색", "정도전", "조준", "과전법", "선죽교"],
    "수취체제조세공물역": ["마도", "죽찰", "안서도호부", "조세감면", "안찰사"],
    "4계층신분구조와신분이동의개방성": ["향리", "남반", "서리", "군반", "향부곡소", "일천즉천", "노비"],
    "교통통신체제봉수제역원제조운제": ["봉수", "역원", "조운", "조창"],
    "수공업관영수공업중심에서민영수공업성장으로": ["관영수공업", "공장안", "관장", "납포장", "민영수공업", "장인"],
    "자연재해이양선출몰과민심의동요": ["이양선", "정감록", "미륵신앙", "삼정의문란"],
    "민영수공업의발달과선대제": ["선대제", "민영수공업", "장인세", "사상도고", "도고"],
    "공인의등장과활동": ["공인"],
    "성리학적가족질서의정착부계장자중심": ["친영", "족보", "동성마을", "예송", "향약", "서원"],
    "친영장자우대상속동성마을두레": ["친영", "족보", "동성마을", "두레"],
    "중상학파": ["유수원", "우서", "홍대용", "의산문답", "박지원", "열하일기", "양반전", "박제가", "북학의"],
    "조러비밀협약추진과청의견제": ["거문도", "부들러", "유길준", "중립화론", "조러수호통상조약"],
    "실업교육해외유학및근대의료기관설립": ["광혜원", "제중원", "대한의원", "관립상공학교", "육영공원", "동문학"],
    "언론출판집회결사의자유박탈": ["헌병경찰", "조선태형령", "보안법", "신문지법"],
    "이승만탄핵과지도체제개편": ["국무령", "이상룡", "집단지도체제", "주석제", "국민대표회의"],
    "1930년대조선학운동정인보안재홍문일평": ["정인보", "안재홍", "문일평", "조선학운동", "조선학"],
    "동북항일연군과조국광복회보천보전투": ["동북항일연군", "조국광복회", "보천보"],
    "대일항전과외교인물의통사": ["김방경", "최무선", "이종무", "김시민", "강수", "서희", "이예", "김홍집", "김규식"],
    "2008년이후현대한국사회의전개": ["G20", "한미자유무역협정", "평창동계올림픽", "판문점선언", "다문화가족"],
}

EXCLUDE_SUPER = {
    "병마사": ["도병마사", "동북면병마사", "서북면병마사", "지병마사"],
    "공인": ["공인된", "수공인", "상공인", "항공인", "공인공", "불공인"],
    "5도": ["5도호", "38도", "북위38도", "5도호부", "15도"],
    "양계": ["해양계"],
    "과거": ["과거사"],
    "서경": ["서경권", "서경천도", "서경유수", "서경평양", "서경에서"],
    "대동": ["대동단결", "대동여지도", "대동강"],
    "독립": ["독립신문", "독립협회", "독립군", "독립문"],
    "광무": ["광무제"],
    "국사": ["불국사", "삼국사기", "한국사", "동국사략", "국사관", "보조국사", "진각국사", "원묘국사", "대각국사"],
    "서기": ["문서기", "독서기", "서기록", "비서기관", "역서기", "사서기"],
    "정전": ["정전협정", "정전론", "정전제", "근정전", "인정전", "중화전", "선정전"],
    "신집": ["신집성"],
    "백가": ["백가쟁명"],
    "신라": ["통일신라", "신라하대"],
    "고려": ["고구려"],
    "조선": ["고조선", "조선총독부", "조선의용", "조선어학", "조선어연구", "조선혁명", "조선건국", "조선형평", "조선교육", "조선태형", "조선민립", "조선물산", "조선사상", "조선공산", "조선인민", "조선학", "조선일보", "조선농민", "조선노동", "조선은행", "조선식산", "조선민족", "조선청년", "조선여자", "조선불교", "조선책략", "조선중립", "조선사편수", "조선사회경제", "조선상고", "대조선"],
    "삼사": ["삼사라"],
    "6학": ["경사6학"],
    "국학": ["국학7재"],
    "연호": ["연호경운"],
    "원산": ["강원산", "원산학사", "원산개항"],
    "남경": ["남경조약"],
    "3성": ["3성6부"],
    "6부": ["3성6부", "2성6부", "의정부6부"],
    "호주": ["호주제"],
    "재가": ["재가승"],
    "양안": ["해양안"],
    "우경": ["우경화"],
    "도선": ["강화도선", "수도선", "지도선", "선도선", "도선장"],
    "봉수": ["봉수군"],
    "친영": ["친영파"],
}

# 원문 동시 검색 시 2글자라도 허용하는 명확한 역사 고유명사 화이트리스트
SAFE_2CHAR_RAW = {
    "5도", "양계", "삼사", "음서", "과거", "향리", "주현", "속현", "7재", "8도", "서원", "향약",
    "환곡", "의창", "흑창", "태학", "경당", "국학", "정방", "우경", "녹읍", "정전", "지눌", "혜심",
    "요세", "이이", "이황", "최충", "서희", "윤관", "묘청", "신돈", "의천", "일연", "독도", "강수",
    "이예", "김구", "위만", "주몽", "온조", "궁예", "견훤", "왕건", "원효", "의상", "자장", "혜초",
    "신립", "이괄", "허준", "김육", "이익", "다산", "추사", "서경", "남경", "3경", "5방", "5부",
    "서기", "국사", "신집", "삼한", "부여", "옥저", "동예", "마한", "진한", "변한", "변란", "영고",
    "동맹", "무천", "천군", "소도", "책화", "골품", "화백", "화랑", "9주", "별곡", "향가", "가야",
    "금관", "칠지", "순수", "단양", "포석", "청해", "장보고", "최치", "기인", "사심", "광덕", "준풍",
    "천수", "쌍기", "만적", "최우", "최충", "삼별", "공민", "우왕", "창왕", "이색", "정도", "권근",
    "조준", "척화", "지계", "전환", "보빙", "수신", "영선", "민비", "의병", "애국", "신민", "안중",
    "이봉", "윤봉", "김원", "안창", "신채", "박은", "홍범", "김좌", "지청", "조소", "여운", "김규",
    "박헌", "장면", "허정", "전태", "박종", "이한", "김주", "백정", "백산", "만석", "황토", "우금",
    "공인", "봉수", "역원", "도선", "친영", "도고", "장인",
}


def norm(s):
    return re.sub(r"[\s·•ㆍ\-—(),.\[\]「」『』\'\"‘’“”?!~…:]+", "", str(s or ""))


def split_paren(s):
    m = re.match(r"^(.+?)\s*\(([^)]+)\)\s*$", str(s or "").strip())
    return (m.group(1).strip(), m.group(2).strip()) if m else (str(s or "").strip(), "")


def strip_year_tokens(s):
    s = re.sub(r"\b\d{4}\s*년?(?:\s*~\s*\d{2,4}\s*년?)?", "", s)
    s = re.sub(r"\b\d{3}\s*년\b", "", s)
    return s.strip()


def load_json_from_js(path):
    txt = open(path, encoding="utf-8").read()
    return json.loads(txt[txt.index("{") : txt.rindex("}") + 1])


def infer_mark_eras(note_norm, kw_norm, default_era):
    text = note_norm + "|" + kw_norm
    found = set()
    # 1) 연도 기반 근현대 시대 판별 (가장 정확: 항일연군·조선학운동 등의 오분류 방지)
    if re.search(r"19(?:1\d|2\d|3\d|4[0-4])", text):
        found.add("08")
    if re.search(r"(?:18[6-9]\d|190\d)", text):
        found.add("07")
    if re.search(r"(?:194[5-9]|19[5-9]\d|20[0-2]\d)", text):
        found.add("09")
    # 2) 키워드 기반 시대 판별 ('항일연군'의 '일연', '광복군/광복회'의 '광복' 오매칭 차단!)
    text_sig = text.replace("항일연군", "항일유격").replace("광복군", "독립군단").replace("광복회", "독립결사")
    for era, sigs in ERA_SIGNALS.items():
        for sig in sigs:
            if sig in text_sig:
                found.add(era)
                break
    cleaned_js = text
    for ex in EXCLUDE_SUPER["조선"]:
        cleaned_js = cleaned_js.replace(ex, "")
    if "조선" in cleaned_js:
        found.add("05")
        found.add("06")
    cleaned_sl = text.replace("통일신라", "").replace("신라하대", "")
    if "신라" in cleaned_sl:
        found.add("02")
        found.add("03")
    if not found and default_era and default_era != "10":
        found.add(default_era)
    return found


def era_matches(mark_eras, target_era, q_era_val, is_homonym):
    if target_era == "10":
        return True
    if not mark_eras:
        return q_era_val == target_era if is_homonym else q_era_val in (target_era, "10")
    if target_era in mark_eras:
        return True
    if not is_homonym:
        if target_era in ("05", "06") and (mark_eras & {"05", "06"}):
            return True
        if target_era in ("02", "03") and (mark_eras & {"02", "03"}):
            return True
    return False


def text_contains_term(haystack, term):
    if term not in haystack:
        return False
    excls = EXCLUDE_SUPER.get(term)
    if excls:
        cleaned = haystack
        for ex in excls:
            cleaned = cleaned.replace(ex, "")
        return term in cleaned
    return True


def qid_sort_key(qid):
    e, n = qid.split("-")
    return (-int(e), int(n))


def build_all():
    units = load_json_from_js(os.path.join(ROOT, "data", "bundle", "units.js"))
    artifacts = load_json_from_js(os.path.join(ROOT, "data", "bundle", "artifacts.js"))

    q_era = {q: e["id"] for e in units["eras"] for q in e["questions"]}
    q_theme = {q: t["id"] for e in units["eras"] for t in e["themes"] for q in t["questions"]}
    art_by_norm = {norm(a["name"]): a["questions"] for a in artifacts.get("items", [])}

    # 1. 기출 원문 로드 (전체 1,050문제)
    q_ans = {}
    exam_raw = {}
    for fn in sorted(glob.glob(os.path.join(EXAM_DIR, "exam-*.json"))):
        eno = os.path.basename(fn).replace("exam-", "").replace(".json", "")
        ex = json.load(open(fn, encoding="utf-8"))
        sp_map = {}
        for sp in ex.get("sharedPassages", []):
            for num in sp.get("questions", []):
                sp_map[num] = sp.get("text", "")
        for q in ex.get("questions", []):
            qid = f"{eno}-{q['number']:02d}"
            q_ans[qid] = q.get("answer")
            stim = (sp_map.get(q["number"], "") + " " + q.get("stem", "") + " " + q.get("stimulus", "")).strip()
            choices = [(c.get("index"), norm(c.get("text", ""))) for c in q.get("choices", [])]
            exam_raw[qid] = {
                "stim": norm(stim),
                "choices": choices,
                "ans": q.get("answer"),
                "shared": q["number"] in sp_map,
                "era": q_era.get(qid, ""),
            }

    # 2. 단서 메모 로드 및 고유 용어 사전(ANN_TERMS) 구축
    ann_db = {}
    ann_kw_df = defaultdict(set)
    for fn in sorted(glob.glob(os.path.join(ANN_SRC, "era-*.txt"))):
        txt = open(fn, encoding="utf-8").read()
        for blk in re.split(r"(?m)^##\s+", txt)[1:]:
            lines = [l.strip() for l in blk.strip().splitlines() if l.strip()]
            qid = lines[0]
            a_kw = a_note = ""
            marks = []
            marks_by_at = {}
            ans_at = f"c{q_ans.get(qid)}"
            qe = q_era.get(qid, "")
            for ln in lines[1:]:
                parts = [p.strip() for p in ln.split("|")]
                if len(parts) < 3:
                    continue
                at, kw, note = parts[0], parts[1], parts[2]
                if at == "a":
                    a_kw, a_note = kw, note
                else:
                    nkw, nnote = norm(kw), norm(note)
                    is_core = (at == "s") or (at == ans_at)
                    meras = infer_mark_eras(nnote, nkw, qe)
                    mk = {"at": at, "kw": kw, "note": note, "nkw": nkw, "nnote": nnote, "core": is_core, "eras": meras}
                    marks.append(mk)
                    marks_by_at[at] = mk
                    if len(nkw) >= 2 and nkw not in GENERIC_STOP and not nkw.endswith(("의", "을", "를", "은", "는")):
                        ann_kw_df[nkw].add(qid)
                    for tok in re.split(r"[\s·•,()\[\]「」『』/→]+", note):
                        nt = norm(tok)
                        if 2 <= len(nt) <= 10 and nt not in GENERIC_STOP and not re.match(r"^\d+$", nt) and not nt.endswith(("의", "을", "를", "은", "는")):
                            ann_kw_df[nt].add(qid)
            ann_db[qid] = {
                "era": qe,
                "theme": q_theme.get(qid, ""),
                "a_kw": a_kw,
                "a_note": a_note,
                "na": norm(a_note),
                "a_eras": infer_mark_eras(norm(a_note), norm(a_kw), qe),
                "marks": marks,
                "marks_by_at": marks_by_at,
            }

    sorted_ann_terms = sorted(
        [t for t, qs in ann_kw_df.items() if len(t) >= 2 and t not in GENERIC_STOP and len(qs) <= 22],
        key=len,
        reverse=True,
    )

    overrides = {}
    if os.path.exists(OVERRIDES_PATH):
        overrides = json.load(open(OVERRIDES_PATH, encoding="utf-8"))

    def is_subject_king_or_city(term_norm, main_norm, main_raw=""):
        head = norm(main_raw.split("—")[0]) if main_raw else main_norm
        if term_norm in BROAD_KINGS:
            return term_norm in head
        return main_norm == term_norm or main_norm.startswith(term_norm)

    def word_boundary_spans(raw_text):
        norm_chars = []
        word_starts = set()
        prev_sep = True
        for ch in raw_text:
            if re.match(r"[\s·•ㆍ\-—(),.\[\]「」『』\'\"‘’“”?!~…:]", ch):
                prev_sep = True
            else:
                if prev_sep:
                    word_starts.add(len(norm_chars))
                norm_chars.append(ch)
                prev_sep = False
        return "".join(norm_chars), word_starts

    def extract_embedded_ann_terms(raw_text, allow_kings=False, allow_cities=False, main_norm="", main_raw=""):
        text_norm, wstarts = word_boundary_spans(raw_text)
        found = []
        occupied = []

        for sk in sorted(SYNONYMS.keys(), key=len, reverse=True):
            idx = text_norm.find(sk)
            if idx >= 0 and (idx in wstarts or len(sk) >= 4):
                for syn in SYNONYMS[sk]:
                    sn = norm(syn)
                    if sn and sn not in found and sn not in GENERIC_STOP:
                        found.append(sn)
                occupied.append((idx, idx + len(sk)))

        for t in sorted_ann_terms:
            if len(t) < 2 or t in GENERIC_STOP:
                continue
            if (t in BROAD_KINGS) and not (allow_kings or is_subject_king_or_city(t, main_norm, main_raw)):
                continue
            if (t in BROAD_CITIES) and not (allow_cities or is_subject_king_or_city(t, main_norm, main_raw)):
                continue
            if len(t) == 2 and len(ann_kw_df[t]) > 10 and t not in SAFE_2CHAR_RAW:
                continue
            pos = 0
            while True:
                idx = text_norm.find(t, pos)
                if idx < 0:
                    break
                pos = idx + 1
                if idx not in wstarts:
                    continue
                if not text_contains_term(text_norm, t):
                    continue
                span = (idx, idx + len(t))
                if any(not (span[1] <= o[0] or span[0] >= o[1]) for o in occupied):
                    continue
                occupied.append(span)
                if t not in found:
                    found.append(t)
                break
        return found

    ACTION_SUFFIX_RE = re.compile(
        r"\s+(?:개최|설립|체결|반포|공포|제정|편찬|건립|축조|창립|창설|결성|시행|실시|폐지|정비|완성|발발|창간|발행|파견|설치|확립|추진|전개|확산|수립|개편|부활|철폐|해산|도입|점령|침입|함락|수복|격퇴|승리|수용|하사|기틀|전성기)$"
    )
    ORDINAL_PREFIX_RE = re.compile(r"^제\d+회\s+")

    def clean_candidates(phrases, main_norm="", main_raw="", allow_kings=False, allow_cities=False):
        out, seen = [], set()
        def push(t):
            if not t or len(t) < 2 or re.match(r"^[\d~]+$", t) or t in GENERIC_STOP:
                return
            if (t in BROAD_KINGS) and not (allow_kings or is_subject_king_or_city(t, main_norm, main_raw)):
                return
            if (t in BROAD_CITIES) and not (allow_cities or is_subject_king_or_city(t, main_norm, main_raw)):
                return
            if t not in seen:
                seen.add(t)
                out.append(t)

        seg_re = re.compile(r"\s*(?:—|(?<!\d)·|·(?!\d)|,|\/|→|↔|\s및\s|\s과\s|\s와\s|\(|\))\s*")

        for raw in phrases:
            s = strip_year_tokens(str(raw or ""))
            if not s:
                continue
            nfull = norm(s)
            if nfull in SYNONYMS:
                for syn in SYNONYMS[nfull]:
                    push(norm(syn))
                if len(nfull) >= 6:
                    continue
            parts = []
            for seg in seg_re.split(s):
                seg = seg.strip()
                if not seg:
                    continue
                parts.append(seg)
                if re.search(r"[가-힣0-9](?:과|와)\s+[가-힣0-9]", seg):
                    for sub in re.split(r"(?:과|와)\s+", seg):
                        if sub.strip():
                            parts.append(sub.strip())
            for p in parts:
                p2 = strip_year_tokens(p)
                p3 = ACTION_SUFFIX_RE.sub("", ORDINAL_PREFIX_RE.sub("", p2)).strip()
                for cand in (p2, p3):
                    n = norm(cand)
                    if not n:
                        continue
                    if n in SYNONYMS:
                        for syn in SYNONYMS[n]:
                            push(norm(syn))
                    push(n)
                if len(norm(p2)) >= 4:
                    for et in extract_embedded_ann_terms(p2, allow_kings=allow_kings, allow_cities=allow_cities, main_norm=main_norm, main_raw=main_raw):
                        push(et)
        return out

    term_cache = {}

    def search_questions(terms, target_era, expected_n=0, restrict_era10=False):
        """단서 메모(ann_db) + 시험지 원문(exam_raw) 동시 검색 (시대·동명이의 정밀 필터)."""
        core_set, ref_set = set(), set()
        if not terms:
            return [], [], []

        term_hits = {}
        for t in terms:
            if len(t) < 2 or t in GENERIC_STOP:
                continue
            ckey_t = (t, target_era, restrict_era10)
            if ckey_t in term_cache:
                term_hits[t] = term_cache[ckey_t]
                continue
            is_hom = (t in HOMONYM_TERMS) or (len(t) <= 2)
            raw_ok = (len(t) >= 3) or (t in SAFE_2CHAR_RAW)
            c_q, r_q = set(), set()

            # A) 단서 메모 검색 (간접 단서·정답 사건명까지 포착)
            for qid, info in ann_db.items():
                if restrict_era10 and info["era"] != "10":
                    continue
                if text_contains_term(info["na"], t) and era_matches(info["a_eras"], target_era, info["era"], is_hom):
                    c_q.add(qid)
                for mk in info["marks"]:
                    hit_kw = text_contains_term(mk["nkw"], t)
                    hit_note = (len(t) >= 3) and text_contains_term(mk["nnote"], t)
                    if not (hit_kw or hit_note):
                        continue
                    if not era_matches(mk["eras"], target_era, info["era"], is_hom):
                        continue
                    if mk["core"]:
                        c_q.add(qid)
                    else:
                        r_q.add(qid)

            # B) 시험지 원문 동시 검색 (단서 메모에 안 뽑힌 원문 직접 등장 문항 누락 방지!)
            if raw_ok:
                for qid, raw in exam_raw.items():
                    qe = raw["era"]
                    if restrict_era10 and qe != "10":
                        continue
                    info = ann_db.get(qid)

                    # B-1) 지문/발문 직접 등장
                    if text_contains_term(raw["stim"], t):
                        stim_ok = False
                        if target_era == "10":
                            stim_ok = True
                        elif qe == target_era:
                            stim_ok = True
                        elif not is_hom and ((target_era in ("05", "06") and qe in ("05", "06")) or (target_era in ("02", "03") and qe in ("02", "03"))):
                            stim_ok = True
                        elif qe == "10":
                            # 통사 문제 지문에 등장: 동명이의면 해설 메모에 시대 근거가 있거나 3글자+ 고유명사일 때 허용
                            if not is_hom:
                                stim_ok = True
                            elif info and (target_era in info["a_eras"] or any(target_era in mk["eras"] for mk in info["marks"] if mk["at"] == "s")):
                                stim_ok = True
                        if stim_ok:
                            c_q.add(qid)

                    # B-2) 선지 직접 등장
                    for idx, ct in raw["choices"]:
                        if not text_contains_term(ct, t):
                            continue
                        choice_ok = False
                        mk = info["marks_by_at"].get(f"c{idx}") if info else None
                        if mk:
                            # 해당 선지의 해설 메모가 있으면 그 선지의 실제 시대 기준으로 엄격 판별!
                            choice_ok = era_matches(mk["eras"], target_era, qe, is_hom)
                        else:
                            if target_era == "10":
                                choice_ok = True
                            elif qe == target_era:
                                choice_ok = True
                            elif not is_hom and qe == "10":
                                choice_ok = True
                        if choice_ok:
                            if idx == raw["ans"]:
                                c_q.add(qid)
                            else:
                                r_q.add(qid)

            r_q -= c_q
            term_cache[ckey_t] = (c_q, r_q)
            term_hits[t] = (c_q, r_q)

        # 너무 광범위한 단어 필터링
        cap = max(22, expected_n * 2 + 8) if expected_n else 28
        usable_terms = [t for t in terms if t in term_hits and 0 < len(term_hits[t][0]) + len(term_hits[t][1]) <= cap]
        if not usable_terms:
            live = [(len(term_hits[t][0]) + len(term_hits[t][1]), t) for t in terms if t in term_hits and len(term_hits[t][0]) + len(term_hits[t][1]) > 0]
            if live:
                live.sort()
                usable_terms = [live[0][1]]

        for t in usable_terms:
            c_q, r_q = term_hits[t]
            core_set |= c_q
            ref_set |= r_q

        ref_set -= core_set
        return sorted(core_set, key=qid_sort_key), sorted(ref_set, key=qid_sort_key), usable_terms

    # 3. 전 50단원 배지 매핑 (lead 일반어 폴백 완전 삭제!)
    badge_map = {}
    debug_terms = {}
    report_lines = []
    stats = defaultdict(int)

    for fn in sorted(glob.glob(os.path.join(THEORY_DIR, "*.json"))):
        d = json.load(open(fn, encoding="utf-8"))
        tid = d["id"]
        era = d["eraId"]
        is_era10 = (era == "10")
        allow_cities = (tid == "10-1")

        bullets_flat = []
        all_title_terms = {}
        for sec in d.get("sections", []):
            for b in sec.get("bullets", []):
                if not b.get("freq"):
                    continue
                main, sub = split_paren(b.get("term", ""))
                nmain = norm(main)
                bkey = f"{tid}|def|{nmain}"
                t_terms = clean_candidates([main, sub], main_norm=nmain, main_raw=main, allow_kings=False, allow_cities=allow_cities)
                all_title_terms[bkey] = set(t_terms)
                bullets_flat.append((bkey, b, main, sub, nmain, t_terms))

        for bkey, b, main, sub, nmain, t_terms in bullets_flat:
            stats["def_total"] += 1
            m_exp = re.search(r"(\d+)", str(b.get("freq", "")))
            exp_n = int(m_exp.group(1)) if m_exp else 0

            if bkey in overrides:
                ov = overrides[bkey]
                c_list, r_list, used = ov.get("c", []), ov.get("r", []), ["<override>"]
            else:
                sib_terms = set()
                for ok, ot in all_title_terms.items():
                    if ok != bkey:
                        sib_terms |= ot
                extra_terms = []
                if isinstance(b.get("desc"), dict):
                    pt_subs = [pt.get("sub", "") for pt in (b["desc"].get("points") or [])]
                    for pt_t in clean_candidates(pt_subs, main_norm=nmain, main_raw=main, allow_kings=False, allow_cities=allow_cities):
                        if pt_t not in t_terms and pt_t not in sib_terms:
                            extra_terms.append(pt_t)
                primary_terms = list(dict.fromkeys(t_terms + extra_terms))
                c_list, r_list, used = search_questions(primary_terms, era, expected_n=exp_n, restrict_era10=is_era10)
                if len(c_list) + len(r_list) == 0:
                    # 제목의 왕 이름만 허용해 1회 재시도 (lead 일반어 폴백은 절대 사용하지 않음!)
                    t_terms_k = clean_candidates([main, sub], main_norm=nmain, main_raw=main, allow_kings=True, allow_cities=allow_cities)
                    c_list, r_list, used = search_questions(t_terms_k + extra_terms, era, expected_n=exp_n, restrict_era10=is_era10)

            badge_map[bkey] = {"c": c_list, "r": r_list}
            debug_terms[bkey] = used
            tot = len(c_list) + len(r_list)
            if tot == 0:
                stats["def_zero"] += 1
                report_lines.append(f"[0건][def] {bkey} (원배지 {exp_n}회) | term={b['term']} | terms={t_terms}")
            elif exp_n and tot > max(exp_n * 2 + 6, 26):
                stats["def_high"] += 1
                report_lines.append(f"[과다][def] {bkey} (원배지 {exp_n}회 → {tot}문제: c={len(c_list)}, r={len(r_list)}) | used={used}")

        # clues (.t2-clue)
        for cl in d.get("clues", []):
            if not cl.get("freq"):
                continue
            stats["clue_total"] += 1
            kw_raw = str(cl.get("keyword", ""))
            ckey = f"{tid}|clue|{norm(''.join(re.split(r'\\s*·\\s*', kw_raw)))}"
            m_exp = re.search(r"(\d+)", str(cl.get("freq", "")))
            exp_n = int(m_exp.group(1)) if m_exp else 0
            if ckey in overrides:
                ov = overrides[ckey]
                c_list, r_list, used = ov.get("c", []), ov.get("r", []), ["<override>"]
            else:
                cterms = clean_candidates([kw_raw], main_norm=norm(kw_raw), main_raw=kw_raw, allow_kings=False, allow_cities=allow_cities)
                c_list, r_list, used = search_questions(cterms, era, expected_n=exp_n, restrict_era10=is_era10)
                if len(c_list) + len(r_list) == 0:
                    cterms_k = clean_candidates([kw_raw], main_norm=norm(kw_raw), main_raw=kw_raw, allow_kings=True, allow_cities=allow_cities)
                    c_list, r_list, used = search_questions(cterms_k, era, expected_n=exp_n, restrict_era10=is_era10)
                if len(c_list) + len(r_list) == 0:
                    c_list, r_list, used = search_questions(cterms, "10", expected_n=exp_n, restrict_era10=False)
            badge_map[ckey] = {"c": c_list, "r": r_list}
            debug_terms[ckey] = used
            tot = len(c_list) + len(r_list)
            if tot == 0:
                stats["clue_zero"] += 1
                report_lines.append(f"[0건][clue] {ckey} (원배지 {exp_n}회) | kw={kw_raw}")
            elif exp_n and tot > max(exp_n * 2 + 6, 26):
                stats["clue_high"] += 1
                report_lines.append(f"[과다][clue] {ckey} (원배지 {exp_n}회 → {tot}문제: c={len(c_list)}, r={len(r_list)}) | used={used}")

        # traps ↔ text-only .t2-cmp
        for tr in d.get("traps", []):
            detail = str(tr.get("detail", ""))
            if "↔" not in detail:
                continue
            for part in re.split(r"\s*↔\s*", detail):
                main, sub = split_paren(part)
                fm = re.search(r"·\s*(?:오답\s*)?(\d+)\s*회\s*$", sub)
                if not fm:
                    continue
                nmain = norm(main)
                if nmain in art_by_norm:
                    continue
                mkey = f"{tid}|cmp|{nmain}"
                if mkey in badge_map:
                    continue
                stats["cmp_total"] += 1
                exp_n = int(fm.group(1))
                if mkey in overrides:
                    ov = overrides[mkey]
                    c_list, r_list, used = ov.get("c", []), ov.get("r", []), ["<override>"]
                else:
                    sub_clean = re.sub(r"·\s*(?:오답\s*)?\d+\s*회\s*$", "", sub).strip()
                    mterms = clean_candidates([main], main_norm=nmain, main_raw=main, allow_kings=True, allow_cities=True)
                    if not mterms:
                        mterms = clean_candidates([sub_clean], main_norm=norm(sub_clean), main_raw=sub_clean, allow_kings=False, allow_cities=False)
                    sub_eras = infer_mark_eras(norm(sub_clean), nmain, "10")
                    target_e = next(iter(sub_eras)) if len(sub_eras) == 1 else "10"
                    c_list, r_list, used = search_questions(mterms, target_e, expected_n=exp_n, restrict_era10=False)
                badge_map[mkey] = {"c": c_list, "r": r_list}
                debug_terms[mkey] = used
                if len(c_list) + len(r_list) == 0:
                    stats["cmp_zero"] += 1
                    report_lines.append(f"[0건][cmp] {mkey} (원배지 {exp_n}회) | main={main}")

    # 4. 선사 유적 지도 (.t2-sm-row in 01-1, 01-2)
    sm_items = [
        ("01-1", "연천 전곡리", ["전곡리"]),
        ("01-1", "공주 석장리", ["석장리"]),
        ("01-1", "웅기 굴포리", ["굴포리"]),
        ("01-1", "단양 수양개", ["수양개"]),
        ("01-1", "서울 암사동", ["암사동"]),
        ("01-1", "양양 오산리", ["오산리"]),
        ("01-1", "부산 동삼동", ["동삼동"]),
        ("01-1", "통영 상노대도", ["상노대도"]),
        ("01-1", "여수 안도", ["여수안도", "안도패총"]),
        ("01-2", "부여 송국리", ["송국리"]),
        ("01-2", "여주 흔암리", ["흔암리"]),
        ("01-2", "울주 검단리", ["검단리"]),
        ("01-2", "고창 고인돌", ["고창고인돌"]),
        ("01-2", "화순 고인돌", ["화순고인돌"]),
        ("01-2", "명도전", ["명도전"]),
        ("01-2", "반량전", ["반량전"]),
        ("01-2", "오수전", ["오수전"]),
    ]
    for tid, name, kws in sm_items:
        skey = f"{tid}|sm|{norm(name)}"
        c_list, r_list, used = search_questions([norm(k) for k in kws], "01")
        badge_map[skey] = {"c": c_list, "r": r_list}
        debug_terms[skey] = used
        stats["sm_total"] += 1
        if len(c_list) + len(r_list) == 0:
            stats["sm_zero"] += 1
            report_lines.append(f"[0건][sm] {skey}")

    js_out = (
        "window.__KHPT_BADGE_MAP__ = "
        + json.dumps(badge_map, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    open(OUT_JS, "w", encoding="utf-8").write(js_out)
    open(OUT_REPORT, "w", encoding="utf-8").write("\n".join(report_lines) + "\n")
    open(OUT_DEBUG, "w", encoding="utf-8").write(json.dumps(debug_terms, ensure_ascii=False, indent=2))

    print(f"badge-map.js 생성 완료: 총 {len(badge_map)}개 배지 ({len(js_out)//1024} KB)")
    print(f"  def : {stats['def_total']}개 (0건 {stats['def_zero']} / 과다 {stats['def_high']})")
    print(f"  clue: {stats['clue_total']}개 (0건 {stats['clue_zero']} / 과다 {stats['clue_high']})")
    print(f"  cmp : {stats['cmp_total']}개 (0건 {stats['cmp_zero']})")
    print(f"  sm  : {stats['sm_total']}개 (0건 {stats['sm_zero']})")

    print("\n=== 03-3 & 04-2 핵심 카드 확인 ===")
    for k in [
        "03-3|def|중앙관제3성6부제",
        "03-3|def|주자감",
        "03-3|def|중정대",
        "03-3|def|문적원",
        "03-3|def|지방행정5경15부62주",
        "04-2|def|5도와양계",
        "04-2|def|삼사",
        "04-2|def|경기와3경",
        "07-1|def|전국척화비건립",
    ]:
        v = badge_map.get(k, {"c": [], "r": []})
        print(f"  {k}: 총 {len(v['c'])+len(v['r'])} (직접 {len(v['c'])} {v['c']} / 선지 {len(v['r'])} {v['r']}) | used={debug_terms.get(k)}")


if __name__ == "__main__":
    build_all()
