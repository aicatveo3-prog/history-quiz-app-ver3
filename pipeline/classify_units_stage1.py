"""Stage 1: 4-Signal Automatic Unit Candidate Classifier for all 1,050 KHPT Questions (제61~81회 심화).

Signals combined (all logged transparently in scoreBreakdown):
  1. Stem + Stimulus + SharedPassage entity/keyword matching across 62 sub-units (10 eras)
  2. Answer-choice focused matching (x3.0 boost for positive stems; 4 non-answer choices for negative stems)
  3. Verified artifact `era` label signal on all 45 image-choice questions
  4. Soft question-number (1..50) era prior (disabled for Era 10 integrated/regional patterns)

Outputs:
  - data/text/unit_stage1_candidates.json
  - data/text/unit_stage1_report.json
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(r"C:\Users\USER\Desktop\Ai_Project\한국사공부프로그램_버전3_20261129")
TEXT_DIR = BASE_DIR / "data" / "text"
TAXONOMY_PATH = TEXT_DIR / "unit_taxonomy.json"
ALL_Q_PATH = TEXT_DIR / "all-questions.json"

# ============================================================================
# 62 SUB-UNIT KEYWORD & ENTITY DICTIONARY
# Each rule: (regex_pattern, weight)
#   weight 3.5 = ultra-specific unique entity/event/term
#   weight 2.2 = strong sub-unit indicator
#   weight 1.2 = supporting thematic indicator
# ============================================================================
THEME_RULES: dict[str, list[tuple[str, float]]] = {
    # --- 01. 선사 · 고조선 · 여러 나라 ---
    "01-1": [
        (r"구석기|신석기|주먹도끼|뗀석기|찍개|슴베찌르개|막집|동굴|이동 생활|빗살무늬|이른 민무늬|덧무늬|가락바퀴|뼈바늘|조개더미|패총|오산리|암사동|연천 전곡리|공주 석장리|단양 수양개|간석기|갈돌|갈판|농경과 목축", 3.2),
        (r"움집|채집|사냥|정착 생활|애니미즘|토테미즘|샤머니즘", 1.8),
    ],
    "01-2": [
        (r"청동기|초기 철기|철기 시대|고인돌|돌널무덤|비파형 동검|세형 동검|거친무늬 거울|잔무늬 거울|다뉴세문경|민무늬 토기|미송리식 토기|반달 돌칼|붉은 간토기|가지무늬 토기|농경문 청동기|명도전|반량전|오수전|다호리|송국리|군장|계급 발생|선민사상", 3.2),
        (r"벼농사|저습지|환호|널무덤|독무덤|거푸집|철제 농기구", 2.0),
    ],
    "01-3": [
        (r"고조선|단군|위만|준왕|우거왕|왕검성|8조법|범금 8조|범금8조|비왕|상·대부·장군|진개|한 무제|한 군현|낙랑군|진번|임둔|중계 무역|삼국유사.*고조선|제왕운기.*단군", 3.5),
    ],
    "01-4": [
        (r"영고|사출도|마가|우가|저가|구가|1책 12법|순장|형사취수|옥저|민며느리|가족 공동묘|골장제|동예|무천|책화|단궁|과하마|반어피|삼한|마한|진한|변한|신지|읍차|천군|소도|수릿날|계절제|읍군|삼로|서옥제|제가 회의|부여의 풍속|부여에서 나왔|부여.*영고|동맹.*제천|제천.*동맹", 3.5),
    ],
    # --- 02. 삼국 시대 · 가야 ---
    "02-1": [
        (r"고구려|태조왕|고국천왕|진대법|을파소|미천왕|소수림왕|태학|율령 반포|광개토|영락|호우명|호우총|장수왕|평양 천도|충주 고구려비|문자명왕|영양왕|을지문덕|살수 대첩|안시성|연개소문|천리장성|관구검|환도성|국내성|동천왕|고국원왕|동부 사람 유유|온달", 3.2),
    ],
    "02-2": [
        (r"백제|고이왕|근초고왕|칠지도|침류왕|개로왕|문주왕|웅진|동성왕|무령왕|22담로|무령왕릉|성왕|사비 천도|남부여|관산성|무왕|익산 미륵사|의자왕|계백|황산벌|사비성|백강 전투|백제 부흥|복신|도침|흑치상지|임존성|주류성", 3.2),
    ],
    "02-3": [
        (r"신라|내물|마립간|눌지|지증왕|우산국|이사부|법흥왕|이차돈|병부|상대등|건원.*연호|진흥왕|화랑도|단양.*적성비|순수비|북한산비|거칠부|선덕여왕|첨성대|황룡사 구층 목탑|진덕여왕|김춘추|태종 무열왕|김유신|문무왕|나당 동맹|매소성|기벌포|삼국 통일|안동도호부|계림도독부", 3.2),
    ],
    "02-4": [
        (r"가야|김수로|금관가야|김해 대성동|대가야|고령 지산동|아라가야|함안 말이산|유곡리와 두락리|철제 갑옷|판갑|덩이쇠|수레바퀴 모양 토기|오리 모양 토기|긴목항아리|가야금|우륵|낙랑.*왜.*교류", 3.5),
    ],
    "02-5": [
        (r"골품제|진골|6두품|화백 회의|정사암 회의|좌평|16관등|욕살|처려근지|방령|당주|경당|임신서기석|세속 5계", 2.8),
        (r"삼국.*통치|삼국.*사회|삼국.*경제", 1.8),
    ],
    "02-6": [
        (r"고분 벽화|무용총|각저총|강서대묘|사신도|쌍영총|장군총|천마총|천마도|금관총|서봉총|호우총|기마인물형 토기|백제 금동대향로|산수무늬 벽돌|정림사지 오층석탑|미륵사지 석탑|분황사 모전석탑|서산 용현리 마애|연가 7년명|금동미륵보살반가사유상|백제.*문화유산|신라.*문화유산|고구려.*문화유산|혜자|담징|아직기|왕인", 3.3),
    ],
    # --- 03. 남북국 시대 · 후삼국 ---
    "03-1": [
        (r"신문왕|김흠돌|국학 설립|관료전|녹읍 폐지|9주 5소경|9서당 10정|상수리 제도|외사정|성덕왕|정전 지급|경덕왕|녹읍 부활|원성왕|독서삼품과|통일 신라.*통치", 3.5),
    ],
    "03-2": [
        (r"원효|화쟁|일심 사상|무애가|대승기신론소|금강삼매경론|의상|화엄종|부석사 창건|혜초|왕오천축국전|설총|화왕계|청방인문표|김대문|화랑세기|민정 문서|촌락 문서|서원경|장보고|청해진|법화원|울산항|당항성|신라방|신라소|석굴암|불국사|석가탑|다보탑|무구정광대다라니경|성덕대왕신종|화엄사 사사자|안동 법흥사지 칠층전탑|갓바위", 3.3),
    ],
    "03-3": [
        (r"발해|대조영|동모산|발해 무왕|대무예|장문휴|등주|대문예|발해 문왕|상경 천도|주자감|3성 6부|정당성|선조성|중대성|발해 선왕|해동성국|5경 15부 62주|인안|대흥|건흥|보력|영광탑|이불병좌상|정혜 공주|정효 공주|상경 용천부|석등|거란.*발해 멸망|효의황후|순목황후|룽터우산", 3.6),
    ],
    "03-4": [
        (r"신라 하대|혜공왕|김지정|김양상|김헌창|웅천주|장안국|진성 여왕|원종과 애노|사벌주|적고적|초적|최치원|시무책 10여|토황소격문|격황소서|계원필경|호족|성주.*장군|선종|9산 선문|승탑|탑비|풍수지리|도선", 3.5),
    ],
    "03-5": [
        (r"후삼국|견훤|후백제|완산주|궁예|후고구려|태봉|철원.*도읍|송악|왕건.*통일|고창 전투|일리천 전투|공산 전투|신검|금산사|경순왕|신숭겸", 3.5),
    ],
    # --- 04. 고려 시대 ---
    "04-1": [
        (r"태조 왕건|훈요 10조|정계.*계백료서|계백료서|기인 제도|사심관|흑창|역분전|광종|노비안검법|쌍기|광덕|준풍|공복 제정|최승로|시무 28조|12목|국자감|의창|상평창|건원중보", 3.5),
    ],
    "04-2": [
        (r"2성 6부|중서문하성|상서성|중추원|도병마사|식목도감|어사대|삼사.*회계|낭사|대간|서경권|간쟁|봉박|5도 양계|안찰사|병마사|주현|속현|향·부곡·소|향부곡소|다인철소|묵소|제술과|명경과|승과|음서|사학 12도|문헌공도|최충|7재|양현고|2군 6위|주현군|주진군", 3.3),
    ],
    "04-3": [
        (r"거란|요나라|서희|소손녕|강동 6주|강조의 정변|고려 현종|양규|강감찬|귀주 대첩|흥화진|천리장성.*고려|개경 나성|여진|윤관|별무반|동북 9성|금나라|사대 요구|광군|서긍|고려도경|벽란도", 3.5),
    ],
    "04-4": [
        (r"문벌|이자겸|척준경|묘청|서경 천도|정지상|김부식|대위국|천개|무신 정변|정중부|이의방|김보당|조위총|경대승|도방|이의민|최충헌|교정도감|봉사 10조|최우|정방|최우.*서방|삼별초|야별초|만적|김사미|망이|망소이|명학소|전주 관노", 3.5),
    ],
    "04-5": [
        (r"몽골|대몽 항쟁|강화 천도|처인성|김윤후|살리타|충주성|박서|귀주성|송문주|죽주성|배중손|삼별초.*진도|김통정|항파두리|원 간섭기|정동행성|쌍성총관부|동녕부|탐라총관부|권문세족|도평의사사|다루가치|응방|공녀|공민왕|기철|신돈|전민변정도감|정방 폐지|성균관 정비|홍건적|이색|정몽주", 3.5),
    ],
    "04-6": [
        (r"신진 사대부|신흥 무인|최영|이성계|황산 대첩|홍산 대첩|진포 대첩|최무선|화통도감|박위|쓰시마|위화도 회군|요동 정벌|과전법|급진파|온건파|정도전|선죽교|창왕|공양왕", 3.5),
    ],
    "04-7": [
        (r"전시과|시정 전시과|개정 전시과|경정 전시과|공음전|군인전|한인전|구분전|공해전|내장전|해동통보|삼한통보|활구|은병|경시서|제위보|동서 대비원|혜민국|향도|매향|균분 상속|고려.*토지|고려.*경제|고려.*화폐|고려.*신분", 3.2),
    ],
    "04-8": [
        (r"의천|천태종|국청사|교관겸수|속장경|지눌|조계종|수선사 결사|정혜쌍수|돈오점수|요세|백련사 결사|혜심|유불 일치|안향|성리학 수용|이제현|만권당|사략|삼국사기|삼국유사|일연|제왕운기|이승휴|동명왕편|이규보|해동고승전|각훈|칠대실록", 3.5),
    ],
    "04-9": [
        (r"팔만대장경|초조대장경|재조대장경|직지심체요절|흥덕사|상정고금예문|금속 활자|청자|상감 청자|비색|상형자기|나전 칠기|나전 국화|청동 은입사 포류수금문 정병|수월관음도|월정사 팔각 구층 석탑|경천사지 십층석탑|관촉사 석조 미륵보살|부석사 무량수전|부석사 소조여래좌상|수덕사 대웅전|봉정사 극락전|지광국사 탑비|개심사지 오층석탑|용미리|안동 이천동|고려.*문화유산|고려.*국가유산|문익점|목화", 3.4),
    ],
    # --- 05. 조선 전기 ---
    "05-1": [
        (r"태조 이성계|한양 천도|조선경국전|경제육전|태종|이방원|왕자의 난|6조 직계제|사병 혁파|호패법|신문고|사간원 독립|세종|집현전|훈민정음|경연|의정부 서사제|4군 6진|김종서|최윤덕|대마도 정벌|이종무|삼포 개항|계해약조|전분 6등법|연분 9등법|칠정산|측우기|앙부일구|자격루|혼천의|농사직설|향약집성방|삼강행실도|용비어천가|박연", 3.5),
    ],
    "05-2": [
        (r"세조|계유정난|직전법|집현전 폐지|경국대전|조선 성종|홍문관|관수 관급제|동국통감|동국여지승람|동문선|악학궤범|국조오례의|예종", 3.5),
    ],
    "05-3": [
        (r"의정부|6조|승정원|의금부|사헌부|사간원|홍문관|춘추관|한성부|8도|관찰사|향청|유향소|경재소|상피제|문과|무과|생원|진사|소과|대과|성균관|4부 학당|향교|진관 체제|제승방략|잡색군|봉수|조운|역참", 3.0),
    ],
    "05-4": [
        (r"사림|훈구|김종직|조의제문|무오사화|연산군|갑자사화|중종 반정|조광조|현량과|소격서 폐지|위훈 삭제|기묘사화|을사사화|백운동 서원|소수 서원|주세붕|이황|이이|성학십도|성학집요|주자서절요|동호문답|향약|여씨향약|동인|서인|이조 전랑|김효원|심의겸|정여립|기축옥사|붕당.*형성", 3.5),
    ],
    "05-5": [
        (r"과전법|수신전|휼양전|직전법|관수 관급제|공납|방납|요역|군역|방군수포|대립제|시전 상인|저화|조선통보|양천제|반상제|노비 종모법|신량역천|조선 전기.*경제|조선 전기.*토지|조선 전기.*사회", 3.0),
    ],
    "05-6": [
        (r"사대교린|삼포 왜란|을묘왜변|임진왜란|정유재란|이순신|한산도 대첩|명량|노량|옥포|권율|행주 대첩|김시민|진주 대첩|곽재우|고경명|조헌|휴정|서산대사|유정|사명대사|의병.*임진|훈련도감|속오군|비변사.*상설|징비록|류성룡", 3.5),
    ],
    "05-7": [
        (r"조선왕조실록|실록청|외사고|4대 사고|강희안|고사관수도|안견|몽유도원도|신사임당|초충도|분청사기|순백자|혼일강리역대국도지도|계미자|갑인자|천상열차분야지도|신기전|화차|동의보감|허준|원각사지 십층석탑|숭례문|종묘 정전|경복궁|조선 전기.*문화", 3.3),
    ],
    # --- 06. 조선 후기 ---
    "06-1": [
        (r"광해군|중립 외교|강홍립|기유약조|인조 반정|이괄의 난|정묘호란|정봉수|이립|병자호란|남한산성|삼전도|주화론|척화론|최명길|김상헌|효종|북벌|송시열|이완|어영청|나선 정벌|변급|신류|통신사|안용복|백두산정계비|숙종.*독도|울릉도", 3.5),
    ],
    "06-2": [
        (r"예송|기해예송|갑인예송|환국|경신환국|기사환국|갑술환국|허적|장희빈|송시열.*사사|노론|소론|붕당.*변질|비변사.*기능 강화|5군영|총융청|수어청|금위영", 3.5),
    ],
    "06-3": [
        (r"영조|완론 탕평|탕평비|이인좌의 난|속대전|동국문헌비고|균역법|청계천|신문고 부활|사도세자|정조|준론 탕평|규장각|초계문신제|장용영|수원 화성|거중기|신해통공|금난전권 폐지|대전통편|탁지지|무예도보통지|화성 성역 의궤|서얼 허통|유득공.*검서관|박제가.*검서관|이덕무|주합루", 3.6),
    ],
    "06-4": [
        (r"세도 정치|안동 김씨|풍양 조씨|매관매직|삼정의 문란|전정|군정|환곡|암행어사|홍경래의 난|평안도|정주성|임술 농민 봉기|진주 농민 봉기|백낙신|유계춘|박규수|삼정이정청|철종|순조|헌종", 3.6),
    ],
    "06-5": [
        (r"영정법|대동법|선혜청|대동법.*공인|김육|균역법|결작|선무군관포|어염선세|모내기법|이앙법|광작|견종법|상품 작물|송상|만상|내상|경강상인|난전|육의전|장시|보부상|객주|여각|포구|덕대|설점수세제|상평통보|도고|임노동|선대제", 3.4),
    ],
    "06-6": [
        (r"공명첩|납속책|족보 위조|향전|신향|구향|수령권 강화|서얼 통청|위항 문학|공노비 해방|순조.*노비|천주교|서학|이승훈|신해박해|윤지충|신유박해|정약종|황사영|동학|최제우|최시형|동경대전|용담유사|인내천|시천주|후천 개벽|포접제|정감록|미륵 신앙", 3.4),
    ],
    "06-7": [
        (r"실학|유형원|반계수록|균전론|성호 이익|성호사설|한전론|정약용|목민심서|경세유표|흠흠신서|여전론|정전론|마과회통|유수원|우서|홍대용|의산문답|지전설|박지원|열하일기|양반전|허생전|박제가|북학의|안정복|동사강목|이긍익|연려실기술|한치윤|해동역사|유득공|발해고|이중환|택리지|김정호|대동여지도|동국지도|김정희|금석과안록|추사체|세한도|불이선란도|겸재 정선|인왕제색도|금강전도|진경산수화|김홍도|신윤복|김득신|강세황|매화초옥도|민화|판소리|신재효|탈춤|한글 소설|홍길동전|춘향전|사설시조|청화 백자|백자 달항아리|화엄사 각황전|법주사 팔상전|금산사 미륵전", 3.5),
    ],
    # --- 07. 개항기 · 대한제국 ---
    "07-1": [
        (r"흥선 대원군|경복궁 중건|원납전|당백전|서원 철폐|만동묘|호포제|사창제|비변사 폐지|대전회통|육전조례|병인박해|병인양요|양헌수|정족산성|한성근|문수산성|외규장각|오페르트|남연군|제너럴 셔먼호|신미양요|어재연|광성보|척화비|통상 수교 거부", 3.6),
    ],
    "07-2": [
        (r"강화도 조약|조일 수호 조규|운요호|치외법권|영사 재판권|해안 측량권|조일 수호 조규 부록|조일 무역 규칙|무관세|양곡의 무제한 유출|조미 수호 통상 조약|거중 조정|최혜국 대우|조선책략|황준헌|김홍집|수신사|통리기무아문|별기군|조사 시찰단|영선사|김윤식|보빙사|위정척사|이항로|기정진|최익현|왜양일체론|이만손|영남 만인소|홍재학", 3.5),
    ],
    "07-3": [
        (r"임오군란|구식 군인|제물포 조약|조청 상민 수륙 무역 장정|마건상|묄렌도르프|갑신정변|김옥균|박영효|홍영식|서광범|우정총국|14개조 정강|한성 조약|톈진 조약|거문도 사건|부들러|유길준|중립화론|조일 통상 장정|방곡령", 3.6),
    ],
    "07-4": [
        (r"동학 농민|전봉준|김개남|손화중|고부 농민|조병갑|만석보|황토현|황룡촌|전주성|전주 화약|집강소|폐정 개혁안|우금치|교조 신원 운동|보은 집회|삼례 집회|청일 전쟁|갑오개혁|군국기무처|홍범 14조|김홍집 내각|과거제 폐지|신분제 폐지|은본위제|탁지아문|재정 일원화|재판소 설치|교육입국 조서|삼국 간섭|을미사변|명성 황후|을미개혁|단발령|태양력|건양|종두법|아관 파천", 3.5),
    ],
    "07-5": [
        (r"독립 협회|서재필|독립신문|독립문|영은문|만민 공동회|관민 공동회|헌의 6조|중추원 관제|절영도|황국 협회|대한 제국|환구단|광무|고종.*황제|대한 국국제|광무 개혁|구본신참|양전 사업|지계|지계아문|원수부|대한 천일 은행|한성 전기|상공 학교|광제원|간도 관리사|이범윤|대한 제국 칙령 제41호|독도", 3.5),
    ],
    "07-6": [
        (r"러일 전쟁|한일 의정서|제1차 한일 협약|메가타|스티븐스|화폐 정리 사업|가스라|태프트|포츠머스|을사늑약|을사조약|통감부|이토 히로부미|헤이그 특사|이준|이상설|이위종|고종 강제 퇴위|한일 신협약|정미 7조약|군대 해산|기유각서|사법권 박탈|한일 병합|을미의병|유인석|이소응|을사의병|민종식|신돌석|정미의병|13도 창의군|이인영|허위.*의병|서울 진공 작전|남한 대토벌|안중근|하얼빈|이재명|장인환|전명운|오적 암살단|민영환|시일야방성대곡|장지연", 3.5),
    ],
    "07-7": [
        (r"애국 계몽|보안회|황무지 개간권|헌정 연구회|대한 자강회|신민회|안창호|양기탁|대성 학교|오산 학교|태극 서관|자기 회사|삼원보|신흥 강습소|105인 사건|국채 보상 운동|서상돈|김광제|대한매일신보|황국 중앙 총상회|원산 학사|동문학|육영 공원|배재 학당|이화 학당|한성 순보|황성신문|제국신문|제중원|광혜원|경인선|경부선|전차|신소설|원각사|주시경|국문 연구소|지석영|대종교|나철|유교구신론|독사신론", 3.4),
    ],
    # --- 08. 일제 강점기 ---
    "08-1": [
        (r"1910년대|무단 통치|헌병 경찰|조선 태형령|즉결 처분권|토지 조사 사업|토지 조사령|회사령|어업령|산림령|광업령|임야 조사|독립 의군부|임병찬|복벽주의|대한 광복회|박상진|송죽회|조선 국권 회복단|서전 서숙|명동 학교|권업회|대한 광복군 정부|대한인 국민회|대조선 국민군단|신한 청년당|김규식|파리 강화 회의|2·8 독립 선언|무오 독립 선언", 3.5),
    ],
    "08-2": [
        (r"3·1 운동|3\.1 운동|민족 대표 33인|태화관|탑골 공원|기미 독립 선언서|제암리|유관순|천안 아우내|대한민국 임시 정부|상하이.*임시 정부|한성 정부|대한 국민 의회|연통제|교통국|이륭 양행|구미 위원부|독립 공채|한일 관계 사료집|국민 대표 회의|창조파|개조파|박은식.*대통령|국무령|주석제|충칭|대한민국 건국 강령|조소앙|삼균주의", 3.5),
    ],
    "08-3": [
        (r"문화 통치|사이토|보통 경찰|치안 유지법|조선일보|동아일보|산미 증식 계획|수리 조합|회사령 폐지|관세 철폐|물산 장려 운동|조만식|조선 사람 조선 것|토산 애용|민립 대학 기성회|이상재|한민족 1천만|경성 제국 대학|문맹 퇴치|문자 보급 운동|브나로드|심훈|상록수|자치론|민족적 경륜|이광수", 3.5),
    ],
    "08-4": [
        (r"의열단|김원봉|조선 혁명 선언|신채호.*조선 혁명|김익상|김상옥|나석주|동양 척식 주식회사|조선 식산 은행|박재혁|최수봉|김지섭|한인 애국단|김구.*한인 애국단|이봉창|윤봉길|훙커우 공원|상하이 사변|조선 혁명 간부 학교", 3.6),
    ],
    "08-5": [
        (r"봉오동 전투|홍범도|대한 독립군|청산리|김좌진|북로 군정서|서로 군정서|간도 참변|대한 독립 군단|자유시 참변|참의부|정의부|신민부|3부 통합|국민부|혁신 의회|미쓰야 협정|조선 혁명군|양세봉|영릉가|흥경성|한국 독립군|지청천|쌍성보|대전자령|동북 항일 연군|보천보", 3.6),
    ],
    "08-6": [
        (r"신간회|민족 유일당|정우회 선언|비타협적 민족주의|근우회|6·10 만세|순종 인산일|광주 학생 항일 운동|나주역|신간회.*진상 조사단|신간회 해소", 3.6),
    ],
    "08-7": [
        (r"암태도 소작 쟁의|조선 농민 총동맹|조선 노동 총동맹|원산 노동자 총파업|원산 총파업|형평 운동|조선 형평사|진주.*백정|방정환|천도교 소년회|어린이날|조선어 연구회|가갸날|조선어 학회|한글 맞춤법 통일안|우리말 큰사전|조선어 학회 사건|박은식|한국통사|한국독립운동지혈사|신채호|조선상고사|정인보|안재홍|백남운|조선사회경제사|진단 학회|이병도|손진태|나운규|아리랑|윤동주|이육사|한용운|이중섭|박수근|김환기", 3.3),
    ],
    "08-8": [
        (r"민족 말살|황국 신민|신사 참배|궁성 요배|창씨개명|내선 일체|조선 교육령|국민학교|병참 기지화|남면북양|국가 총동원법|징병|징용|공출|위안부|학도 지원병|조선 사상범|민족 혁명당|조선 의용대|화북 지대|호가장|반소탕전|조선 독립 동맹|조선 의용군|한국 광복군|대일 선전 포고|인도·미얀마|국내 진공 작전|OSS|조선 건국 동맹|여운형|카이로 회담|포츠담 회담|얄타 회담", 3.5),
    ],
    # --- 09. 현대사 ---
    "09-1": [
        (r"8·15 광복|조선 건국 준비 위원회|조선 인민 공화국|모스크바 3국 외상 회의|신탁 통치|미소 공동 위원회|이승만.*정읍 발언|좌우 합작 위원회|여운형.*김규식|좌우 합작 7원칙|유엔 한국 임시 위원단|남북 협상|김구.*김규식.*평양|제주 4·3|여수·순천|5·10 총선거|제헌 국회|제헌 헌법|대한민국 정부 수립|반민족 행위 처벌법|반민특위|농지 개혁법|유상 매수|유상 분배|귀속 재산", 3.5),
    ],
    "09-2": [
        (r"6·25 전쟁|한국 전쟁|애치슨 라인|낙동강|인천 상륙 작전|서울 수복|흥남 철수|메러디스 빅토리|1·4 후퇴|거제도 포로|반공 포로 석방|정전 협정|휴전 협정|한미 상호 방위 조약|이승만 정부|발췌 개헌|부산 정치 파동|사사오입 개헌|조봉암|진보당 사건|국가 보안법 파동|경향신문 폐간|원조 경제|삼백 산업|귀속 재산 불하|3·15 부정 선거|김주열|4·19 혁명|허정 과도|장면 내각|내각 책임제|양원제", 3.5),
    ],
    "09-3": [
        (r"5·16 군사 정변|국가 재건 최고 회의|중앙 정보부|민주 공화당|박정희 정부|한일 협정|한일 기본 조약|6·3 시위|베트남 파병|브라운 각서|경부 고속 국도|포항 제철|경제 개발 5개년|100억 달러 수출|중화학 공업|새마을 운동|전태일|평화 시장|3선 개헌|10월 유신|유신 헌법|통일 주체 국민 회의|긴급 조치|3·1 민주 구국 선언|YH 무역|부마 민주 항쟁|10·26|오일 쇼크|석유 파동", 3.6),
    ],
    "09-4": [
        (r"12·12|신군부|서울의 봄|5·18 민주화 운동|광주.*계엄군|전두환 정부|국가 보위 비상 대책 위원회|언론 통폐합|삼청 교육대|대통령 선거인단|7년 단임|야간 통행금지 해제|교복 자율화|프로 야구|3저 호황|박종철|4·13 호헌 조치|이한열|6월 민주 항쟁|6·29 민주화 선언|직선제 개헌|5년 단임", 3.6),
    ],
    "09-5": [
        (r"노태우 정부|서울 올림픽|88 올림픽|북방 외교|한소 수교|한중 수교|김영삼 정부|문민정부|금융 실명제|부동산 실명제|지방 자치제 전면|조선 총독부 철거|역사 바로 세우기|OECD 가입|외환 위기|IMF|김대중 정부|국민의 정부|금 모으기 운동|노사정 위원회|국민 기초 생활 보장법|여성부|노무현 정부|참여 정부|호주제 폐지|진실·화해를 위한 과거사|한미 자유 무역 협정|한미 FTA|이명박|박근혜|문재인|KTX", 3.5),
    ],
    "09-6": [
        (r"7·4 남북 공동 성명|자주·평화·민족 대단결|남북 조절 위원회|이산가족 고향 방문단|남북 유엔 동시 가입|남북 기본 합의서|한반도 비핵화 공동 선언|햇볕 정책|금강산 관광|6·15 남북 공동 선언|남북 정상 회담|개성 공단|경의선 연결|10·4 남북 정상 선언|서해 평화 협력|판문점 선언|평양 공동 선언|통일 노력|통일 정책|남북 교류", 3.6),
    ],
    # --- 10. 시대 통합 · 지역사 ---
    "10-1": [
        (r"지역에 대한 탐구|지역에서 있었던 사실|지역을 지도에서|지도에서 옳게 찾은|도시의 역사|역사 여행|고장의 역사", 4.5),
    ],
    "10-2": [
        (r"지방 통치 체제|군사 조직을 만들어진 순서|역대 토지 제도|역대 수취 제도|신분 제도의 변천|중앙 통치 기구.*비교", 4.2),
    ],
    "10-3": [
        (r"역사서를 편찬한 순서|역사서에 대한 설명|도자기|세시 풍속|세시풍속|유네스코 세계 유산|세계 기록 유산|인류 무형 문화유산", 4.0),
    ],
}

ARTIFACT_ERA_MAP: dict[str, str] = {
    "청동기": "01",
    "청동기·초기 철기": "01",
    "고구려": "02",
    "백제": "02",
    "신라": "02",
    "가야": "02",
    "삼국 시대": "02",
    "고구려·신라": "02",
    "통일 신라": "03",
    "발해": "03",
    "고려": "04",
    "조선 전기": "05",
    "조선 후기": "06",
    "조선": "06",  # Refined by stem/stimulus when 조선 전기 vs 후기
}


def is_negative_stem(stem: str) -> bool:
    return bool(re.search(r"옳지 않|적절하지 않|거리가 먼|틀린 것|해당하지 않", stem))


def detect_special_tags(q: dict[str, Any], shared_text: str, era_text_scores: dict[str, float]) -> list[str]:
    tags: list[str] = []
    stem = q["stem"]
    stim = q["stimulus"] + "\n" + shared_text

    # 1. special-artifact
    if q["questionType"] == "image-choices" or re.search(
        r"문화유산|국가유산|문화재|유물|작품으로 옳|이 탑|석탑|불상|건축물|도자기|청자|백자|분청사기|회화|그림|탑비|능비",
        stem,
    ):
        tags.append("special-artifact")

    # 2. special-timeline
    if re.search(r"연표에서|순서대로|사이의 시기|사이에 있었던", stem):
        tags.append("special-timeline")

    # 3. special-region
    if re.search(r"지역을 지도에서|지도에서 옳게|지역에 대한 탐구|지역에서 있었던|도시.*탐구", stem) or (
        q["questionType"] == "map-or-label-choices" and "지도" in stem
    ):
        tags.append("special-region")

    # 4. special-cross (spans multiple major eras)
    active_eras = [e for e, sc in era_text_scores.items() if e != "10" and sc >= 3.5]
    if (
        len(active_eras) >= 3
        or (len(active_eras) >= 2 and re.search(r"순서대로|역사서|지방 통치|군사 조직|도자기|설명과 사진|세시|유네스코", stem + " " + stim[:200]))
        or ("special-region" in tags and len(active_eras) >= 2)
    ):
        tags.append("special-cross")

    return tags


def classify_question(
    q: dict[str, Any],
    shared_map: dict[str, str],
    era_bands: dict[str, tuple[int, int]],
) -> dict[str, Any]:
    stem = q["stem"]
    stim = q["stimulus"]
    shared_text = shared_map.get(f"{q['examId']}_{q['sharedPassageId']}", "") if q.get("sharedPassageId") else ""
    neg = is_negative_stem(stem)
    ans = q.get("answer")

    # Determine target choice text(s)
    if q.get("specialRuling") == "all_correct" or not ans:
        target_choice_text = ""
    elif neg:
        # In negative questions ("옳지 않은 것은?"), the 4 NON-answer choices describe the target era!
        target_choice_text = "\n".join(c["text"] for c in q["choices"] if c["index"] != ans)
    else:
        target_choice_text = q["choices"][ans - 1]["text"]

    # Score all 62 sub-units using text signals ONLY first
    theme_scores: dict[str, float] = defaultdict(float)
    theme_matches: dict[str, list[str]] = defaultdict(list)

    for tid, patterns in THEME_RULES.items():
        for pat, w in patterns:
            m_stem = re.findall(pat, stem)
            m_stim = re.findall(pat, stim)
            m_sh = re.findall(pat, shared_text)
            m_ans = re.findall(pat, target_choice_text)

            # Cap repeated identical matches so one repeated word doesn't dominate
            pts = 0.0
            if m_stem:
                pts += w * 1.8 * min(2, len(set(m_stem)))
                theme_matches[tid].extend(f"stem:{x}" for x in list(dict.fromkeys(m_stem))[:3])
            if m_stim:
                pts += w * 1.3 * min(3, len(set(m_stim)))
                theme_matches[tid].extend(f"stim:{x}" for x in list(dict.fromkeys(m_stim))[:4])
            if m_sh:
                pts += w * 1.2 * min(3, len(set(m_sh)))
                theme_matches[tid].extend(f"shared:{x}" for x in list(dict.fromkeys(m_sh))[:3])
            if m_ans:
                # Positive stem: 1 answer choice gets strong x2.5 boost; negative stem: 4 non-answers get x0.9 each
                mult = 0.9 if neg else 2.5
                pts += w * mult * min(3, len(set(m_ans)))
                theme_matches[tid].extend(f"ans:{x}" for x in list(dict.fromkeys(m_ans))[:3])

            if pts > 0:
                theme_scores[tid] += pts

    # Signal 3: Verified artifact `era` label on image-choice questions
    artifact_era_boost: dict[str, float] = defaultdict(float)
    if q["questionType"] == "image-choices":
        if neg and ans:
            era_votes = Counter(
                ARTIFACT_ERA_MAP.get(c.get("era", ""), "")
                for c in q["choices"]
                if c["index"] != ans and c.get("era")
            )
            era_votes.pop("", None)
            if era_votes:
                top_art_era, cnt = era_votes.most_common(1)[0]
                if cnt >= 2:
                    artifact_era_boost[top_art_era] += 6.0
        elif ans:
            a_era = ARTIFACT_ERA_MAP.get(q["choices"][ans - 1].get("era", ""), "")
            if a_era:
                # Special check: "조선" can be 05 (전기) or 06 (후기)
                if q["choices"][ans - 1].get("era") == "조선":
                    artifact_era_boost["05"] += 2.5
                    artifact_era_boost["06"] += 2.5
                else:
                    artifact_era_boost[a_era] += 6.0

    # Aggregate raw text+artifact scores per era (before qnum prior)
    era_text_scores: dict[str, float] = defaultdict(float)
    for tid, sc in theme_scores.items():
        era_id = tid.split("-")[0]
        era_text_scores[era_id] = max(era_text_scores[era_id], sc) + sc * 0.25
    for e_id, b in artifact_era_boost.items():
        era_text_scores[e_id] += b

    # Detect Era 10 (지역사 / 다중 시대 통사)
    # Only promote to Era 10 if:
    #   (a) Explicit regional/map exploration stem (10-1) AND NOT asking about a single historical state/era's name like "(가) 시대의 생활 모습"
    #   (b) Explicit cross-era comparison/ordering across >= 2 distinct major eras (10-2 or 10-3)
    distinct_strong_eras = sorted(
        [(sc, e) for e, sc in era_text_scores.items() if e != "10" and sc >= 4.0],
        reverse=True,
    )
    is_region_stem = bool(re.search(r"지역에 대한 탐구|지역에서 있었던 사실|지역을 지도에서|지도에서 옳게 찾은", stem))
    is_cross_era_integrated = False

    if is_region_stem:
        # Regional history questions almost always belong in 10-1!
        era_text_scores["10"] += 12.0
        theme_scores["10-1"] += 12.0
        is_cross_era_integrated = True
    elif theme_scores.get("10-2", 0) >= 4.0 or theme_scores.get("10-3", 0) >= 4.0:
        if len(distinct_strong_eras) >= 2:
            era_text_scores["10"] += 10.0
            is_cross_era_integrated = True
    elif len(distinct_strong_eras) >= 3 and re.search(r"순서대로|설명과 사진|비교|변천", stem):
        era_text_scores["10"] += 9.0
        if re.search(r"도자기|역사서|문화유산|세시", stem + " " + stim[:200]):
            theme_scores["10-3"] += 9.0
        else:
            theme_scores["10-2"] += 9.0
        is_cross_era_integrated = True

    # Pure text-only top era (for conflict auditing)
    text_ranked = sorted(era_text_scores.items(), key=lambda x: x[1], reverse=True)
    text_top_era = text_ranked[0][0] if text_ranked else None

    # Signal 4: Question-number soft prior (disabled when Era 10 integrated/regional)
    qnum = q["number"]
    era_final_scores: dict[str, float] = dict(era_text_scores)
    qnum_prior_applied: dict[str, float] = {}
    if not is_cross_era_integrated:
        for e_id, (lo, hi) in era_bands.items():
            if e_id == "10":
                continue
            if lo <= qnum <= hi:
                era_final_scores[e_id] = era_final_scores.get(e_id, 0.0) + 2.2
                qnum_prior_applied[e_id] = 2.2
            elif lo - 2 <= qnum <= hi + 2:
                era_final_scores[e_id] = era_final_scores.get(e_id, 0.0) + 0.8
                qnum_prior_applied[e_id] = 0.8

    # Rank final eras
    final_era_ranked = sorted(era_final_scores.items(), key=lambda x: x[1], reverse=True)
    if final_era_ranked:
        best_era, best_era_score = final_era_ranked[0]
        second_era_score = final_era_ranked[1][1] if len(final_era_ranked) > 1 else 0.0
    else:
        # Fallback strictly by qnum band
        best_era = next((e for e, (lo, hi) in era_bands.items() if e != "10" and lo <= qnum <= hi), "10")
        best_era_score = 0.0
        second_era_score = 0.0

    era_margin = round(best_era_score - second_era_score, 2)

    # Pick best sub-unit INSIDE best_era
    era_themes = [(tid, theme_scores.get(tid, 0.0)) for tid in THEME_RULES if tid.startswith(f"{best_era}-")]
    era_themes.sort(key=lambda x: x[1], reverse=True)
    best_theme, best_theme_score = era_themes[0]
    second_theme_score = era_themes[1][1] if len(era_themes) > 1 else 0.0

    # If image-choice question in era 02/03/04/05/06 has 0 sub-unit score, default to that era's culture sub-unit
    CULTURE_THEME_FALLBACK = {"02": "02-6", "03": "03-2", "04": "04-9", "05": "05-7", "06": "06-7"}
    if q["questionType"] == "image-choices" and best_theme_score < 2.0 and best_era in CULTURE_THEME_FALLBACK:
        best_theme = CULTURE_THEME_FALLBACK[best_era]
        best_theme_score = max(best_theme_score, 4.0)

    # Conflict flags for transparent Stage 2 AI audit
    flags: list[str] = []
    if best_era != "10":
        lo, hi = era_bands[best_era]
        if not (lo - 3 <= qnum <= hi + 3):
            flags.append(f"qnum_out_of_band(q{qnum}_vs_{best_era}[{lo}..{hi}])")
    if text_top_era and text_top_era != best_era:
        flags.append(f"text_vs_prior_mismatch(text={text_top_era},final={best_era})")
    if best_era_score < 4.0:
        flags.append("weak_era_signal")
    elif era_margin < 2.0:
        flags.append("narrow_era_margin")
    if best_theme_score < 2.5:
        flags.append("weak_theme_signal")
    elif second_theme_score > 0 and (best_theme_score - second_theme_score) < 1.5:
        flags.append("narrow_theme_margin")
    if len(distinct_strong_eras) >= 2 and best_era != "10":
        flags.append(f"multi_era_keywords({','.join(e for _, e in distinct_strong_eras[:3])})")

    # Confidence tier
    if not flags and best_era_score >= 6.0 and era_margin >= 3.0 and best_theme_score >= 3.5:
        confidence = "high"
    elif any(f.startswith(("qnum_out_of_band", "text_vs_prior_mismatch", "weak_era_signal", "weak_theme_signal")) for f in flags):
        confidence = "low"
    else:
        confidence = "medium"

    special_tags = detect_special_tags(q, shared_text, era_text_scores)

    return {
        "id": q["id"],
        "examId": q["examId"],
        "number": q["number"],
        "questionType": q["questionType"],
        "isNegativeStem": neg,
        "candidateEra": best_era,
        "candidateTheme": best_theme,
        "specialTags": special_tags,
        "confidence": confidence,
        "conflictFlags": flags,
        "scoreBreakdown": {
            "eraScore": round(best_era_score, 2),
            "eraMargin": era_margin,
            "themeScore": round(best_theme_score, 2),
            "themeMargin": round(best_theme_score - second_theme_score, 2),
            "artifactEraBoost": dict(artifact_era_boost),
            "qnumPriorApplied": qnum_prior_applied,
            "top3Eras": [[e, round(s, 2)] for e, s in final_era_ranked[:3]],
            "top3ThemesInEra": [[t, round(s, 2)] for t, s in era_themes[:3]],
            "matchedTerms": list(dict.fromkeys(theme_matches.get(best_theme, [])))[:8],
        },
    }


def main() -> None:
    taxonomy = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    all_data = json.loads(ALL_Q_PATH.read_text(encoding="utf-8"))

    era_bands = {e["id"]: tuple(e["qnumBand"]) for e in taxonomy["eras"]}
    era_names = {e["id"]: e["name"] for e in taxonomy["eras"]}
    theme_names = {t["id"]: t["name"] for e in taxonomy["eras"] for t in e["themes"]}
    shared_map = {f"{sp['examId']}_{sp['id']}": sp["text"] for sp in all_data["sharedPassages"]}

    candidates = [classify_question(q, shared_map, era_bands) for q in all_data["questions"]]

    # Aggregate statistics
    era_counts = Counter(c["candidateEra"] for c in candidates)
    theme_counts = Counter(c["candidateTheme"] for c in candidates)
    conf_counts = Counter(c["confidence"] for c in candidates)
    special_counts = Counter(tag for c in candidates for tag in c["specialTags"])
    flag_counts = Counter(f.split("(")[0] for c in candidates for f in c["conflictFlags"])

    zero_themes = [tid for tid in theme_names if theme_counts[tid] == 0]
    review_queue = [c["id"] for c in candidates if c["confidence"] != "high"]
    low_queue = [c["id"] for c in candidates if c["confidence"] == "low"]

    (TEXT_DIR / "unit_stage1_candidates.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "totalQuestions": len(candidates),
                "candidates": candidates,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalQuestions": len(candidates),
        "confidenceSummary": dict(conf_counts),
        "eraDistribution": [
            {"id": e["id"], "name": e["name"], "count": era_counts[e["id"]]}
            for e in taxonomy["eras"]
        ],
        "themeDistribution": [
            {"id": t["id"], "eraId": e["id"], "name": t["name"], "count": theme_counts[t["id"]]}
            for e in taxonomy["eras"]
            for t in e["themes"]
        ],
        "zeroCountThemes": zero_themes,
        "specialThemeCounts": dict(special_counts),
        "conflictFlagCounts": dict(flag_counts),
        "stage2ReviewCounts": {
            "low": len(low_queue),
            "medium": conf_counts["medium"],
            "high": conf_counts["high"],
            "totalNonHigh": len(review_queue),
        },
        "lowConfidenceSample": [
            {
                "id": c["id"],
                "era": c["candidateEra"],
                "theme": c["candidateTheme"],
                "flags": c["conflictFlags"],
                "top3Eras": c["scoreBreakdown"]["top3Eras"],
            }
            for c in candidates
            if c["confidence"] == "low"
        ][:25],
    }
    (TEXT_DIR / "unit_stage1_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # Print clear summary
    print("=== STAGE 1 CLASSIFICATION REPORT (1,050 QUESTIONS) ===")
    print("Confidence:", dict(conf_counts))
    print("\n--- 10 Major Eras ---")
    for row in report["eraDistribution"]:
        print(f"  {row['id']}. {row['name']:22s}: {row['count']:3d}문항")
    print("\n--- 4 Special Themes (overlapping) ---")
    for k, v in special_counts.most_common():
        print(f"  {k:20s}: {v:3d}문항")
    print("\n--- Conflict Flags ---")
    for k, v in flag_counts.most_common():
        print(f"  {k:26s}: {v:3d}건")
    print(f"\nZero-count sub-units ({len(zero_themes)}): {zero_themes}")
    print(f"\nSub-unit count range: min={min(theme_counts.values())}, max={max(theme_counts.values())}")
    print("\n--- All 62 Sub-units ---")
    for row in report["themeDistribution"]:
        print(f"  {row['id']} {row['name']:42s}: {row['count']:3d}")


if __name__ == "__main__":
    main()
