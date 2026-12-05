/**
 * 기출 문제 사진 위 단서 표시 (E안: 옅은 형광펜 + 번호 핀 + 아래 설명)
 * - 데이터: data/annotations/index.js (문제번호 → 파일), data/annotations/ann-XX.js
 * - window.KHPT_Ann.render(host, { qid, src, alt, keywords, mode }) 로 그립니다.
 *   inline: true 이고 data/annotations/layout.js 에 위치가 있는 문제는 해설 칸 없이 '사진 벌려 끼우기'로 그림
 *   (선지 위에 지문 단서, 선지 오른쪽에 선지 해설. 그림 선지는 그림 아래에 해설. 좁은 화면은 원래 방식)
 *   keywords: 배지 핵심어 묶음 [[단어,...],...] — 관련 단서만 골라 보여 줄 때 사용
 *   mode: "rel"(관련만, 없으면 전체) | "all" | "off"
 *   rel: 배지 배정의 관련 줄 ["a","c3","s:단어"] — 있으면 해설 맨 위에 '이 주제와 관련된 곳'을 보여 주고 사진에서도 진하게
 *   wholeChoice: true 면 관련 선지는 낱말이 아니라 선지 문장 전체를 파랗게 (ann.cl 의 줄별 사각형)
 */
(() => {
  "use strict";

  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CIRCLED = ["", "①", "②", "③", "④", "⑤"];
  // 해설 데이터는 나중에 불러오는 파일이라 새로고침해도 브라우저에 예전 것이 남을 수 있음
  // → 페이지를 열 때마다 새 주소로 불러와 고친 내용이 바로 보이게
  const FRESH = `?t=${Date.now()}`;

  function loadScript(src, ready) {
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => (ready() ? resolve() : reject(new Error(src)));
      s.onerror = () => reject(new Error(src));
      document.head.appendChild(s);
    });
  }

  // 이론정리2 전용 최신 해설 방식('사진 벌려 끼우기') 레이아웃 보강 (layout.js 미등록 문항 전환)
  const T2_EXTRA_LAYOUT = {
    "79-08": {
      w: 814,
      h: 680,
      cut: [420, 474, 524, 574, 624, 680],
      end: {
        c1: [504, 448],
        c2: [543, 498],
        c3: [558, 548],
        c4: [604, 598],
        c5: [734, 648],
      },
    },
    "79-05": {
      w: 814,
      h: 871,
      cut: [611, 664, 714, 764, 814, 871],
      end: { c1: [509, 640], c2: [544, 690], c3: [587, 740], c4: [596, 790], c5: [744, 840] },
    },
    "76-05": {
      w: 814,
      h: 1010,
      cut: [748, 802, 852, 902, 952, 1010],
      end: { c1: [457, 776], c2: [535, 826], c3: [589, 877], c4: [596, 926], c5: [666, 978] },
    },
    "74-09": {
      w: 814,
      h: 1078,
      cut: [818, 872, 922, 972, 1022, 1078],
      end: { c1: [452, 846], c2: [504, 896], c3: [504, 946], c4: [539, 996], c5: [546, 1046] },
    },
    "69-08": {
      w: 814,
      h: 946,
      cut: [685, 738, 788, 838, 888, 946],
      end: { c1: [452, 714], c2: [482, 764], c3: [525, 814], c4: [534, 864], c5: [588, 914] },
    },
    "66-06": {
      w: 814,
      h: 939,
      cut: [679, 732, 782, 833, 882, 939],
      end: { c1: [526, 708], c2: [561, 758], c3: [615, 808], c4: [692, 858], c5: [707, 908] },
    },
    "62-09": {
      w: 814,
      h: 853,
      cut: [592, 646, 696, 746, 796, 853],
      end: { c1: [536, 620], c2: [555, 670], c3: [597, 720], c4: [622, 770], c5: [745, 820] },
    },
    "81-10": {
      w: 814,
      h: 995,
      cut: [734, 788, 838, 888, 938, 995],
      end: { c1: [507, 763], c2: [594, 813], c3: [626, 863], c4: [631, 913], c5: [744, 963] },
    },
    "71-09": {
      w: 814,
      h: 686,
      cut: [618],
      end: {},
      cells: {
        c1: [38, 188, 44, 628, 132, 668, 0],
        c2: [188, 340, 196, 628, 286, 668, 0],
        c3: [340, 492, 348, 628, 438, 668, 0],
        c4: [492, 644, 498, 628, 588, 668, 0],
        c5: [644, 796, 648, 628, 738, 668, 0],
      },
    },
    "81-08": {
      w: 814,
      h: 729,
      cut: [468, 522, 572, 622, 672, 729],
      end: { c1: [504, 497], c2: [509, 547], c3: [516, 597], c4: [567, 647], c5: [578, 697] },
    },
    "70-08": {
      w: 814,
      h: 975,
      cut: [714, 768, 818, 868, 918, 975],
      end: { c1: [506, 743], c2: [532, 793], c3: [593, 843], c4: [619, 893], c5: [645, 943] },
    },
    "70-09": {
      w: 814,
      h: 901,
      cut: [838],
      end: {},
      cells: {
        c1: [38, 188, 44, 846, 132, 888, 0],
        c2: [188, 340, 196, 846, 284, 888, 0],
        c3: [340, 492, 346, 846, 434, 888, 0],
        c4: [492, 644, 496, 846, 584, 888, 0],
        c5: [644, 796, 646, 846, 734, 888, 0],
      },
    },
    "66-07": {
      w: 814,
      h: 953,
      cut: [693, 747, 797, 847, 897, 953],
      end: { c1: [333, 722], c2: [372, 772], c3: [385, 822], c4: [413, 872], c5: [422, 922] },
    },
    "65-09": {
      w: 814,
      h: 900,
      cut: [639, 693, 743, 793, 843, 900],
      end: { c1: [420, 668], c2: [449, 718], c3: [458, 768], c4: [462, 818], c5: [563, 868] },
    },
    "63-06": {
      w: 814,
      h: 900,
      cut: [638, 692, 742, 792, 842, 900],
      end: { c1: [477, 667], c2: [502, 717], c3: [548, 767], c4: [564, 817], c5: [719, 867] },
    },
  };

  // 이론정리2 전용 추가 사각형·단서 보정 (이론정리1과 공유하는 ann-*.js 원본을 건드리지 않음)
  const T2_EXTRA_RECTS = {
    "66-01": {
      "s:공주 석장리": [[289, 173, 126, 26]], // 상단 배너 '공주 석장리 (가) 축제'
    },
  };
  // 기존 OCR 사각형이 인접 글자/기호를 침범한 경우 이론정리2에서만 픽셀 정밀 보정
  const T2_RECT_FIX = {
    "65-02": {
      "68,208,53,26": [68, 208, 48, 26],   // '성기가'에서 '가' 침범 제거
      "711,303,60,26": [711, 303, 49, 26], // '임둔·'에서 가운뎃점(·) 제거
    },
    "81-03": {
      "538,198,59,26": [538, 198, 50, 26], // '읍군,'에서 쉼표(,) 제거
    },
    "79-02": {
      "528,424,49,27": [528, 424, 42, 27], // '책화가'에서 '가' 침범 제거
    },
    "78-03": {
      "98,416,65,27": [110, 416, 53, 27],  // ') 은력'에서 닫는 괄호 침범 제거
    },
    "68-03": {
      "97,282,60,27": [97, 282, 51, 27],   // '은력('에서 여는 괄호 침범 제거
    },
    "61-06": {
      "223,116,57,27": [224, 116, 46, 27], // '여경['에서 여는 대괄호 침범 제거
      "270,116,80,27": [279, 116, 75, 27], // '[개로왕'에서 여는 대괄호 침범 제거 + '왕' 우측 정렬
    },
    "67-03": {
      "214,155,47,23": [214, 155, 40, 23], // '명농,'에서 쉼표 침범 제거
      "619,154,64,21": [625, 154, 56, 22], // '(관산성'에서 여는 괄호 침범 제거
    },
    "80-04": {
      "521,575,44,27": [521, 575, 93, 27], // '우경' → '우경 장려' 전체 감싸기
    },
    "73-03": {
      "253,806,64,30": [253, 806, 54, 30], // '욕살,'에서 쉼표(,) 침범 제거
    },
    "75-05": {
      "348,155,75,27": [348, 155, 69, 27], // '대대로이'에서 '이' 침범 제거
      "254,249,77,27": [254, 249, 49, 27], // '녹살(욕'에서 '(욕' 침범 제거
    },
    "73-09": {
      "113,119,84,27": [113, 119, 75, 27],   // '풍월주('에서 여는 괄호 침범 제거
      "227,765,125,30": [227, 765, 115, 30], // '관등 승진,'에서 쉼표 침범 제거
      "298,119,58,27": [298, 119, 50, 27],   // '원화('에서 여는 괄호 침범 제거
    },
    "64-03": {
      "403,786,108,28": [403, 786, 102, 28], // '범금 8조가'에서 '가' 침범 제거
    },
    "63-03": {
      "114,158,82,27": [121, 158, 70, 27], // '‘건길지’' 따옴표 침범 제거
      "465,111,82,27": [472, 111, 75, 27], // '‘어라하’' 따옴표 침범 제거
      "330,301,45,27": [330, 301, 39, 27], // '5방에'에서 '에' 침범 제거
      "164,745,87,30": [164, 745, 79, 30], // '거란도,'에서 쉼표 침범 제거
    },
    "61-03": {
      "253,556,64,30": [253, 556, 54, 30], // '욕살,'에서 쉼표 침범 제거
      "81,606,88,30": [81, 606, 79, 30],   // '위화부,'에서 쉼표 침범 제거
    },
    "74-05": {
      "82,749,87,29": [82, 749, 77, 29],   // '일길찬,'에서 쉼표 침범 제거
      "253,799,64,29": [253, 799, 54, 29], // '욕살,'에서 쉼표 침범 제거
    },
    "79-08": {
      "166,435,42,28": [166, 435, 162, 28], // '부·' → '부·목·군·현' 전체 감싸기
    },
    "74-06": {
      "569,572,81,23": [585, 572, 65, 23],  // '#감은사는'에서 '#' 제거
      "227,722,75,23": [244, 722, 65, 23],  // '#감은사라고'에서 '#' 제거 + '사' 우측 정렬
      "249,760,82,23": [265, 760, 67, 23],  // '#대왕암으로'에서 '#' 제거
    },
    "70-06": {
      "253,371,132,24": [262, 369, 124, 28], // '『대승기신론소'에서 여는 겹낫표(『) 침범 제거
    },
    "61-05": {
      "111,147,125,21": [112, 145, 115, 25], // '금강삼매경론,'에서 쉼표(,) 침범 제거
    },
    "63-05": {
      "80,838,89,30": [81, 837, 81, 32],     // '울산항,'에서 쉼표(,) 침범 제거
    },
    "80-08": {
      "79,744,115,29": [79, 744, 106, 29],   // '수덕만세,'에서 쉼표(,) 침범 제거
    },
    "76-08": {
      "80,814,114,29": [80, 814, 105, 29],   // '내신좌평,'에서 쉼표(,) 침범 제거
      "226,964,125,29": [226, 964, 116, 29], // '관등 승진,'에서 쉼표(,) 침범 제거
    },
    "75-08": {
      "377,204,56,27": [377, 204, 48, 27],   // '인안('에서 여는 괄호 침범 제거
      "179,321,57,27": [179, 321, 49, 27],   // '대흥('에서 여는 괄호 침범 제거
      "400,389,55,27": [400, 389, 47, 27],   // '건흥('에서 여는 괄호 침범 제거
    },
    "73-08": {
      "80,1110,88,29": [80, 1110, 79, 29],   // '거란도,'에서 쉼표(,) 침범 제거
      "80,1160,114,29": [80, 1160, 105, 29], // '내신좌평,'에서 쉼표(,) 침범 제거
    },
    "69-09": {
      "465,458,57,27": [465, 458, 49, 27],   // '진국('에서 여는 괄호 침범 제거
      "288,887,64,29": [288, 887, 55, 29],   // '욕살,'에서 쉼표(,) 침범 제거
      "227,1037,125,29": [227, 1037, 116, 29], // '관등 승진,'에서 쉼표(,) 침범 제거
    },
    "65-07": {
      "79,596,64,30": [79, 596, 55, 30],     // '욕살,'에서 쉼표(,) 침범 제거
    },
    "64-08": {
      "80,943,88,30": [80, 943, 79, 30],     // '거란도,'에서 쉼표(,) 침범 제거
    },
    "62-07": {
      "80,1169,114,29": [80, 1169, 105, 29], // '내신좌평,'에서 쉼표(,) 침범 제거
    },
    "76-09": {
      "678,291,49,27": [680, 290, 43, 23],   // '원종과'에서 '과' 침범 제거
    },
    "74-08": {
      "79,843,63,29": [81, 842, 49, 30],     // '시경,'에서 쉼표(,) 침범 제거
    },
    "70-08": {
      "155,565,75,23": [157, 564, 66, 25],   // '최승우,'에서 쉼표(,) 침범 제거
    },
    "68-06": {
      "328,502,113,25": [330, 502, 104, 25], // '묘길상탑기('에서 여는 괄호 침범 제거
      "80,760,83,28": [82, 759, 142, 30],    // '원종과' → '원종과 애노' 전체 감싸기
    },
  };
  const T2_EXTRA_MARKS = {
    "68-01": [
      { at: "s", kw: "고창 고인돌", note: "-", r: [[404, 121, 166, 29], [657, 239, 133, 22]] }, // 제목·본문 '고창 고인돌'
    ],
    "70-01": [
      { at: "s", kw: "비파형 동검", note: "청동기 시대", r: [[192, 554, 208, 196]] }, // 그림 퀴즈 체크된 비파형 동검 + 하단 해설 텍스트
    ],
    "74-02": [
      { at: "s", kw: "강화 참성단", note: "-", r: [[138, 103, 106, 20]] }, // 지문 '강화 참성단'
    ],
    "63-02": [
      { at: "c3", kw: "삼국유사", note: "-", r: [[81, 835, 106, 29]] }, // ③ 선지 '삼국유사' (김알지와 함께 파란 네모)
    ],
    "73-04": [
      { at: "s", kw: "10월", note: "-", r: [[535, 574, 41, 27]] },          // (나) 삼한 5월·10월 제천
      { at: "s", kw: "철", note: "-", r: [[203, 534, 24, 27]] },            // (나) 삼한 철 생산
      { at: "s", kw: "소금", note: "-", r: [[204, 313, 41, 27]] },          // (가) 옥저 소금·해산물
      { at: "s", kw: "가족 공동 목곽", note: "-", r: [[254, 392, 138, 28]] }, // (가) 옥저 가족 공동 목곽
    ],
    "67-02": [
      { at: "s", kw: "10월(삼한)", note: "-", r: [[546, 839, 47, 26]] },    // ㄹ. 삼한 5월·10월 제사
      { at: "s", kw: "10월(고구려)", note: "-", r: [[179, 744, 47, 26]] },  // ㄴ. 고구려 10월 동맹
      { at: "s", kw: "죄수", note: "-", r: [[462, 792, 47, 26]] },          // ㄷ. 부여 영고 죄수 석방
    ],
    "77-03": [
      { at: "s", kw: "10월", note: "-", r: [[200, 474, 38, 20]] },          // 동예 10월 무천
    ],
    "69-03": [
      { at: "s", kw: "10월", note: "-", r: [[265, 214, 48, 26]] },          // (가) 동예 10월 무천
    ],
    "62-02": [
      { at: "s", kw: "12월", note: "-", r: [[515, 130, 39, 21]] },          // 부여 12월 영고
    ],
    "64-02": [
      { at: "s", kw: "오곡", note: "-", r: [[621, 128, 46, 26]] },          // 부여 오곡 흉년 → 왕 책임
    ],
    "78-03": [
      { at: "s", kw: "죄수", note: "-", r: [[465, 511, 47, 26]] },          // (나) 부여 영고 죄수 석방
    ],
    "80-05": [
      { at: "s", kw: "이적", note: "-", r: [[162, 108, 49, 27]] },          // 당 장수 이적 평양성 공격
      { at: "s", kw: "신성", note: "-", r: [[445, 203, 49, 27], [219, 297, 48, 27]] }, // 승려 신성 내응
    ],
    "75-07": [
      { at: "s", kw: "장손사", note: "-", r: [[292, 108, 72, 27]] },        // 당 장손사 경관 파괴
    ],
    "73-06": [
      { at: "s", kw: "능비", note: "-", r: [[527, 294, 43, 28]] },          // 광개토 대왕릉비
    ],
    "68-08": [
      { at: "s", kw: "부견", note: "-", r: [[200, 217, 48, 27]] },          // 전진 왕 부견
      { at: "s", kw: "불상과 경문", note: "-", r: [[536, 217, 130, 27]] },   // 불교 수용 근거
    ],
    "62-04": [
      { at: "s", kw: "불교", note: "-", r: [[312, 463, 48, 27]] },          // 전진으로부터 불교 수용
    ],
    "65-05": [
      { at: "c1", kw: "유리왕", note: "-", r: [[80, 285, 81, 28]] },        // ① 선지 '유리왕' (국내성과 함께 파란 네모)
    ],
    "79-03": [
      { at: "s", kw: "공주", note: "-", r: [[77, 97, 42, 23]] },            // 공주 왕릉원 2호분
    ],
    "78-04": [
      { at: "s", kw: "구천", note: "-", r: [[430, 129, 41, 24]] },          // 성왕 관산성(구천) 전사
    ],
    "75-09": [
      { at: "s", kw: "나성", note: "-", r: [[206, 613, 36, 22]] },          // 부여 사비 나성
      { at: "s", kw: "공주", note: "-", r: [[461, 475, 42, 34]] },          // 백제역사유적지구 공주
      { at: "s", kw: "익산", note: "-", r: [[450, 551, 42, 31]] },          // 백제역사유적지구 익산
    ],
    "69-04": [
      { at: "s", kw: "웅진", note: "-", r: [[335, 206, 52, 29]] },          // 백제 웅진기
      { at: "s", kw: "동성왕", note: "-", r: [[292, 353, 78, 27]] },        // 동성왕 시해한 백가
      { at: "s", kw: "공주", note: "-", r: [[292, 475, 48, 26]] },          // 공주 왕릉원
    ],
    "67-03": [
      { at: "s", kw: "웅진", note: "-", r: [[353, 153, 49, 24]] },          // 웅진에서 사비로 천도
      { at: "s", kw: "구천", note: "-", r: [[581, 154, 38, 22]] },          // 구천(관산성 부근) 전사
    ],
    "80-04": [
      { at: "s", kw: "신라", note: "-", r: [[255, 573, 40, 29]] },          // 국호 '신라' 확정
    ],
    "71-08": [
      { at: "s", kw: "신성", note: "-", r: [[700, 206, 47, 28]] },          // 승려 신성
      { at: "s", kw: "천남생", note: "-", r: [[253, 254, 79, 29]] },        // 연남생(천남생)
      { at: "s", kw: "천남건", note: "-", r: [[676, 254, 71, 29]] },        // 연남건(천남건)
      { at: "s", kw: "평양", note: "-", r: [[443, 349, 47, 29]] },          // 평양에 안동도호부
    ],
    "64-05": [
      { at: "s", kw: "충북 진천", note: "-", r: [[371, 501, 97, 27]] },     // 김유신 탄생지 충북 진천
    ],
    "61-07": [
      { at: "s", kw: "20만", note: "-", r: [[280, 275, 54, 29]] },          // 당 이근행 20만
      { at: "s", kw: "말 3만여 필", note: "-", r: [[458, 322, 134, 30]] },   // 말 3만여 필 노획
    ],
    "81-06": [
      { at: "s", kw: "그릇 받침", note: "-", r: [[741, 100, 44, 22], [60, 129, 41, 23]] }, // 긴목항아리와 그릇 받침 (2줄)
      { at: "s", kw: "은장식 말띠꾸미개", note: "-", r: [[117, 129, 175, 23]] },           // 대가야 출토 유물
    ],
    "79-04": [
      { at: "c3", kw: "은병", note: "-", r: [[279, 899, 53, 28]] },          // 활구라고 불리는 은병
    ],
    "75-04": [
      { at: "s", kw: "다섯 번째 고도", note: "-", r: [[95, 154, 136, 24], [348, 467, 148, 27]] }, // 경북 고령 다섯 번째 고도
    ],
    "73-03": [
      { at: "s", kw: "신증동국여지승람", note: "-", r: [[205, 124, 159, 24]] }, // 이진아시왕 기록 출처
    ],
    "71-03": [
      { at: "s", kw: "금동허리띠", note: "-", r: [[154, 545, 92, 25]] },        // 중국 교류 금동허리띠
      { at: "s", kw: "바람개비모양 동기", note: "-", r: [[351, 545, 150, 25]] }, // 왜 교류 바람개비모양 동기
      { at: "s", kw: "청동솥", note: "-", r: [[624, 545, 56, 25]] },            // 북방 교류 청동솥
    ],
    "68-07": [
      { at: "s", kw: "회현리 패총", note: "-", r: [[304, 155, 110, 24]] },      // 김해 봉황동 유적(회현리 패총)
      { at: "c4", kw: "철", note: "-", r: [[81, 725, 27, 29]] },                // 철이 많이 생산되어 낙랑, 왜 등에 수출
    ],
    "78-06": [
      { at: "s", kw: "부여", note: "-", r: [[449, 109, 41, 22]] },              // 부여의 쌍북리 유적
    ],
    "77-08": [
      { at: "c2", kw: "은병", note: "-", r: [[279, 1075, 53, 29]] },            // 활구라고 불리는 은병
    ],
    "75-05": [
      { at: "s", kw: "도사", note: "-", r: [[524, 297, 48, 27]] },              // 처려근지(도사)
    ],
    "64-03": [
      { at: "s", kw: "활쏘기", note: "-", r: [[649, 297, 48, 22]] },            // 경당(독서·활쏘기)
    ],
    "63-03": [
      { at: "s", kw: "도사", note: "-", r: [[593, 515, 48, 27]] },              // 처려근지(도사)
      { at: "c2", kw: "일본도", note: "-", r: [[261, 745, 79, 29]] },           // 거란도, 일본도
    ],
    "61-03": [
      { at: "s", kw: "은으로 만든 꽃", note: "-", r: [[265, 206, 159, 28]] },   // 6품 이상 은화 관식
    ],
    "78-05": [
      { at: "c5", kw: "누각박사", note: "-", r: [[367, 957, 108, 28]] },        // 통일 신라 성덕왕 누각박사
    ],
    "74-05": [
      { at: "c1", kw: "사찬", note: "-", r: [[178, 749, 55, 29]] },             // 신라 17관등 사찬
    ],
    "69-06": [
      { at: "s", kw: "천불", note: "-", r: [[369, 245, 39, 22]] },              // 연가 7년명 천불(千佛)
    ],
    "68-48": [
      { at: "s", kw: "부여", note: "-", r: [[151, 101, 42, 22]] },              // 부여 쌍북리 구구단 목간
      { at: "c3", kw: "활쏘기", note: "-", r: [[453, 962, 81, 28]] },           // 고구려 경당 활쏘기
    ],
    "79-08": [
      { at: "s", kw: "예부", note: "-", r: [[272, 112, 47, 26]] },              // 예부 소속 국학
      { at: "s", kw: "중품", note: "-", r: [[70, 302, 49, 27]] },               // 독서삼품과 중품
      { at: "s", kw: "하품", note: "-", r: [[446, 302, 49, 27]] },              // 독서삼품과 하품
    ],
    "76-06": [
      { at: "s", kw: "고구려 · 백제 · 말갈인", note: "-", r: [[224, 399, 200, 26]] }, // 9서당 민족 융합 군대
      { at: "c2", kw: "녹읍", note: "-", r: [[305, 557, 54, 27]] },             // 신문왕 녹읍 폐지
    ],
    "74-06": [
      { at: "c3", kw: "녹읍", note: "-", r: [[305, 1031, 54, 27]] },            // 신문왕 녹읍 폐지
    ],
    "67-07": [
      { at: "s", kw: "대왕암", note: "-", r: [[126, 99, 63, 22]] },             // 문무왕 수중릉 대왕암
    ],
    "62-08": [
      { at: "s", kw: "9주", note: "-", r: [[308, 407, 34, 25]] },               // 신문왕 9주 정비
      { at: "c1", kw: "녹읍", note: "-", r: [[304, 656, 54, 27]] },             // 신문왕 녹읍 폐지
    ],
    "72-06": [
      { at: "s", kw: "서시와 남시 설치", note: "-", r: [[326, 193, 172, 28]] },  // 효소왕 서시와 남시 설치
    ],
    "71-07": [
      { at: "s", kw: "불국사", note: "-", r: [[480, 476, 69, 27]] },             // 불국사 대웅전 앞뜰 서쪽 석가탑
    ],
    "70-06": [
      { at: "s", kw: "금강삼매경론", note: "-", r: [[113, 369, 121, 28]] },      // 원효 금강삼매경론
      { at: "s", kw: "일심 사상", note: "-", r: [[102, 408, 86, 28]] },          // 원효 일심 사상
      { at: "s", kw: "화쟁 사상", note: "-", r: [[219, 408, 86, 28]] },          // 원효 화쟁 사상
    ],
    "67-06": [
      { at: "s", kw: "배흘림기둥", note: "-", r: [[240, 414, 102, 29]] },        // 영주 부석사 무량수전 배흘림기둥
      { at: "c2", kw: "무애가", note: "-", r: [[81, 745, 80, 32]] },             // 원효 무애가
    ],
    "63-05": [
      { at: "c3", kw: "은병", note: "-", r: [[282, 737, 52, 32]] },              // 고려 숙종 활구(은병)
      { at: "c5", kw: "당항성", note: "-", r: [[178, 837, 79, 32]] },            // 통일 신라 대당 무역항 당항성
    ],
    "61-05": [
      { at: "s", kw: "무애가", note: "-", r: [[111, 175, 60, 25]] },             // 원효 무애가
      { at: "s", kw: "정토 신앙", note: "-", r: [[242, 175, 84, 26]] },          // 원효 정토(아미타) 신앙
      { at: "c1", kw: "화쟁 사상", note: "-", r: [[229, 640, 117, 32]] },        // 원효 화쟁 사상
    ],
    "77-07": [
      { at: "s", kw: "사방 5천 리", note: "-", r: [[165, 115, 123, 29]] },       // 해동역사 사방 5천 리
      { at: "s", kw: "거란", note: "-", r: [[605, 162, 47, 29]] },               // 북쪽으로 거란에 맞섬
    ],
    "74-07": [
      { at: "s", kw: "영주도", note: "-", r: [[190, 485, 44, 21]] },             // 발해 5대 교통로 영주도
      { at: "s", kw: "청동 낙타상", note: "-", r: [[204, 194, 108, 24]] },       // 발해 서역 교류 청동 낙타상
    ],
    "73-08": [
      { at: "s", kw: "상경 용천부", note: "-", r: [[227, 281, 106, 24]] },       // 발해 5경 상경 용천부
      { at: "s", kw: "정효 공주 묘", note: "-", r: [[344, 415, 100, 24]] },      // 영광탑 지하 공간과 비교된 정효 공주 묘
      { at: "s", kw: "동경 용원부", note: "-", r: [[240, 486, 108, 24]] },       // 이불병좌상 출토지 동경 용원부
    ],
    "72-07": [
      { at: "s", kw: "모줄임 천장", note: "-", r: [[648, 339, 122, 29]] },       // 정혜 공주 묘 고구려식 모줄임 천장
      { at: "c2", kw: "정당성", note: "-", r: [[82, 613, 76, 32]] },             // 발해 3성 6부 정당성
    ],
    "71-09": [
      { at: "s", kw: "개원 20년", note: "-", r: [[96, 108, 185, 31]] },          // 732년(개원 20년) 발해 무왕 등주 공격
      { at: "s", kw: "김사란", note: "-", r: [[160, 299, 76, 27]] },             // 당이 파견한 신라인 김사란
    ],
    "69-09": [
      { at: "s", kw: "영주", note: "-", r: [[178, 409, 52, 29]] },               // 영주 반란 탈출
      { at: "s", kw: "최치원", note: "-", r: [[344, 575, 70, 31]] },             // 사불허북국거상표 작성 최치원
    ],
    "66-08": [
      { at: "s", kw: "콕샤로프카 평지성", note: "-", r: [[474, 688, 156, 25]] }, // 연해주 콕샤로프카 평지성 온돌
      { at: "s", kw: "연꽃무늬 수막새", note: "-", r: [[158, 718, 142, 24]] },   // 크라스키노 성 연꽃무늬 수막새
    ],
    "63-08": [
      { at: "s", kw: "황상", note: "-", r: [[470, 290, 41, 24]] },               // 정효 공주 묘지석 황상 칭호
    ],
    "81-08": [
      { at: "c1", kw: "불국사", note: "-", r: [[193, 482, 80, 30]] },            // ① 김대성 불국사 조성
    ],
    "80-09": [
      { at: "s", kw: "선종", note: "-", r: [[474, 102, 41, 23]] },               // 선종 승려 보조선사 체징
      { at: "s", kw: "체징", note: "-", r: [[668, 102, 37, 23]] },               // 가지산문 체징
    ],
    "79-10": [
      { at: "s", kw: "김양상", note: "-", r: [[467, 156, 69, 27], [246, 251, 71, 27]] }, // 상대등 김양상
      { at: "s", kw: "김경신", note: "-", r: [[626, 156, 69, 27]] },             // 이찬 김경신
      { at: "c3", kw: "김헌창", note: "-", r: [[83, 689, 81, 30]] },             // ③ 김헌창 웅천주 반란
    ],
    "78-08": [
      { at: "s", kw: "왕위 쟁탈전", note: "-", r: [[638, 106, 101, 23]] },       // 혜공왕 피살 이후 왕위 쟁탈전
    ],
    "77-10": [
      { at: "s", kw: "벽골군", note: "-", r: [[638, 180, 57, 22]] },             // 청해진 폐지·주민 벽골군 이주
      { at: "c4", kw: "참선", note: "-", r: [[221, 770, 56, 29]] },              // ④ 진전사에서 참선
      { at: "c4", kw: "선종", note: "-", r: [[334, 770, 53, 30]] },              // ④ 선종 승려
    ],
    "76-09": [
      { at: "c2", kw: "김헌창", note: "-", r: [[83, 580, 81, 30]] },             // ② 김헌창 웅천주 반란
    ],
    "75-06": [
      { at: "s", kw: "성주", note: "-", r: [[608, 223, 39, 20]] },               // 스스로 성주
      { at: "s", kw: "장군", note: "-", r: [[697, 221, 39, 22]] },               // 또는 장군이라 칭하는
      { at: "s", kw: "호족", note: "-", r: [[671, 252, 40, 23]] },               // 호족 세력 성장
      { at: "c3", kw: "녹읍", note: "-", r: [[307, 628, 60, 30]] },              // ③ 관료전 지급·녹읍 폐지
      { at: "c4", kw: "김헌창", note: "-", r: [[83, 678, 81, 30]] },             // ④ 김헌창 웅천주 반란
    ],
    "74-08": [
      { at: "s", kw: "철불", note: "-", r: [[296, 197, 38, 22]] },               // 9세기 유행 철불
      { at: "s", kw: "승탑", note: "-", r: [[360, 197, 39, 22]] },               // 승탑과 더불어 유행
    ],
    "73-07": [
      { at: "s", kw: "진성여왕", note: "-", r: [[477, 99, 82, 23]] },            // 진성여왕의 명을 받아
      { at: "s", kw: "최치원", note: "-", r: [[674, 99, 62, 23]] },              // 최치원이 비문 작성
      { at: "s", kw: "낭혜화상", note: "-", r: [[655, 159, 71, 23]] },           // 성주산문 개창 낭혜화상
      { at: "c2", kw: "김헌창", note: "-", r: [[82, 769, 82, 30]] },             // ② 김헌창 웅천주 반란
    ],
    "72-08": [
      { at: "s", kw: "찰니나제", note: "-", r: [[428, 130, 77, 21]] },           // 진성여왕 풍자 글 '찰니나제'
      { at: "c2", kw: "효심", note: "-", r: [[194, 727, 57, 30]] },              // ② 김사미와 효심
    ],
    "70-08": [
      { at: "s", kw: "견훤", note: "-", r: [[236, 564, 39, 24]] },               // 최승우, 견훤의 신하
    ],
    "70-09": [
      { at: "s", kw: "청해진", note: "-", r: [[571, 772, 62, 23]] },             // 연표 828 청해진 설치
    ],
    "68-06": [
      { at: "s", kw: "최치원", note: "-", r: [[103, 101, 63, 22]] },             // 최치원이 지은 해인사 묘길상탑기
    ],
    "67-08": [
      { at: "s", kw: "혜공왕", note: "-", r: [[145, 250, 70, 28]] },             // 왕의 시호를 혜공왕이라 하였다
    ],
    "66-07": [
      { at: "s", kw: "알천", note: "-", r: [[117, 293, 43, 27]] },               // 알천의 물이 넘쳐
    ],
    "65-09": [
      { at: "s", kw: "혜공왕 피살", note: "-", r: [[635, 101, 104, 23]] },       // 혜공왕 피살 이후
      { at: "s", kw: "납석사리호", note: "-", r: [[254, 460, 105, 24]] },        // 민애왕 추모 납석사리호
    ],
    "61-08": [
      { at: "s", kw: "김헌창", note: "-", r: [[334, 101, 59, 23]] },             // 웅천주 도독 김헌창
      { at: "s", kw: "경운", note: "-", r: [[222, 161, 34, 23]] },               // 연호 경운
      { at: "c3", kw: "녹읍", note: "-", r: [[304, 572, 53, 30]] },              // ③ 관료전 지급·녹읍 폐지
    ],
  };

  function applyT2Patches(qid, ann) {
    const patch = T2_EXTRA_RECTS[qid];
    const rFix = T2_RECT_FIX[qid];
    const extraM = T2_EXTRA_MARKS[qid];
    if ((!patch && !rFix && !extraM) || !ann || !Array.isArray(ann.m)) return ann;
    const patchedM = ann.m.map((m) => {
      const cur = (m.r || []).map((r) => (rFix && rFix[r.join(",")]) || r);
      const add = patch && patch[`${m.at}:${m.kw}`];
      const merged = [...cur];
      if (add) {
        add.forEach((nr) => {
          if (!merged.some((er) => er[0] === nr[0] && er[1] === nr[1] && er[2] === nr[2] && er[3] === nr[3])) {
            merged.push(nr);
          }
        });
      }
      return { ...m, r: merged };
    });
    if (extraM) {
      extraM.forEach((em) => {
        if (!patchedM.some((m) => m.at === em.at && m.kw === em.kw)) patchedM.push(em);
      });
    }
    return { ...ann, m: patchedM };
  }

  // 파란 네모(is-rel)가 서로 겹치면 하나로 합치고(연쇄 병합 포함), 파란 네모 안에 깔리는 노란 하이라이트는 생략
  function dedupeHlRects(items) {
    const rels = [];
    const others = [];
    const ovArea = (a, b) => {
      const ow = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
      const oh = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      return ow > 2 && oh > 2 ? ow * oh : 0;
    };
    const sameLineOv = (a, b) => {
      const ow = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
      const oh = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      const minH = Math.min(a[3], b[3]);
      return ow > 2 && oh >= Math.max(3, minH * 0.4);
    };
    const unionRect = (a, b) => {
      const x0 = Math.min(a[0], b[0]);
      const y0 = Math.min(a[1], b[1]);
      const x1 = Math.max(a[0] + a[2], b[0] + b[2]);
      const y1 = Math.max(a[1] + a[3], b[1] + b[3]);
      return [x0, y0, x1 - x0, y1 - y0];
    };
    items.forEach((it) => {
      if (it.rel) {
        let cur = { r: [...it.r], ans: !!it.ans, rel: true };
        for (let i = rels.length - 1; i >= 0; i--) {
          if (sameLineOv(rels[i].r, cur.r)) {
            cur.r = unionRect(rels[i].r, cur.r);
            cur.ans = cur.ans || rels[i].ans;
            rels.splice(i, 1);
          }
        }
        rels.push(cur);
      } else {
        others.push(it);
      }
    });
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < rels.length && !merged; i++) {
        for (let j = i + 1; j < rels.length; j++) {
          if (sameLineOv(rels[i].r, rels[j].r)) {
            rels[i].r = unionRect(rels[i].r, rels[j].r);
            rels[i].ans = rels[i].ans || rels[j].ans;
            rels.splice(j, 1);
            merged = true;
            break;
          }
        }
      }
    }
    const keptOthers = others.filter((o) => {
      const area = Math.max(1, o.r[2] * o.r[3]);
      return !rels.some((b) => ovArea(o.r, b.r) / area >= 0.5);
    });
    return [...keptOthers, ...rels];
  }

  async function load(qid) {
    try {
      await loadScript(`data/annotations/index.js${FRESH}`, () => !!window.__KHPT_ANN_INDEX__);
    } catch (_) {
      return null;
    }
    const file = window.__KHPT_ANN_INDEX__[qid];
    if (!file) return null;
    try {
      await loadScript(`data/annotations/ann-${file}.js${FRESH}`, () => !!(window.__KHPT_ANN__ && window.__KHPT_ANN__[qid]));
    } catch (_) {
      return null;
    }
    const rawAnn = window.__KHPT_ANN__[qid];
    if (!rawAnn) return null;
    const ann = applyT2Patches(qid, rawAnn);
    try {
      await loadScript(`data/annotations/layout.js${FRESH}`, () => !!window.__KHPT_ANN_LAYOUT__);
    } catch (_) {}
    const lay = T2_EXTRA_LAYOUT[qid] || (window.__KHPT_ANN_LAYOUT__ || {})[qid];
    return lay ? { ...ann, lay } : ann;
  }

  // 배지 제목의 '주인공'(나라·시대)이 있으면 그 주인공 단서만 고름
  const SUBJECTS = [
    "구석기", "신석기", "청동기", "철기", "고조선", "위만 조선", "부여", "고구려", "옥저", "동예", "삼한", "마한", "진한", "변한",
    "백제", "신라", "가야", "통일 신라", "발해", "후백제", "태봉", "후고구려", "고려", "조선", "대한 제국",
  ];
  function subjectOf(title) {
    const t = String(title || "");
    let best = null;
    SUBJECTS.forEach((s) => {
      const i = t.indexOf(s);
      if (i >= 0 && (best === null || i < best.i || (i === best.i && s.length > best.s.length))) best = { s, i };
    });
    // 제목 맨 앞쪽(10글자 안)에 나올 때만 주인공으로 봄
    return best && best.i <= 10 ? best.s : "";
  }
  const headOf = (note) => String(note || "").split(/\s·\s|\(|→/)[0];
  // 설명이 "-" 인 표시: 설명 줄 없이, 누른 버튼과 관련될 때만 파란 네모로 보임
  const quiet = (m) => m.note === "-";

  function pickMarks(ann, keywords, mode, subject) {
    if (!ann || mode === "off") return [];
    const all = ann.m.map((m, i) => ({ ...m, i }));
    if (mode === "all") return all;
    if (subject) {
      const bySubj = all.filter((m) => headOf(m.note).includes(subject) && !/✗/.test(m.note));
      if (bySubj.length) return bySubj;
    }
    if (!keywords || !keywords.length) return all;
    const rel = all.filter((m) => {
      const hay = norm(`${m.kw}${m.note}`);
      return keywords.some((g) => g.every((w) => hay.includes(w)));
    });
    return rel.length ? rel : all;
  }

  // 사진 크기를 칸에 맞춰 계산 (가로·세로 모두 넘치지 않게)
  function fit(box, fig, w, h) {
    const bw = box.clientWidth;
    const bh = box.clientHeight;
    if (!bw || !bh) return;
    const k = Math.min(bw / w, bh / h);
    fig.style.width = `${Math.floor(w * k)}px`;
    fig.style.height = `${Math.floor(h * k)}px`;
  }

  // 배지 배정(badge-map.js 의 m)에서 '이 주제와 관련된 줄' 찾기
  //   rel: ["a", "c3", "s:거란도", ...]  → { idx: Set(표시 순번), whole: 문제 전체가 이 주제인지, free: [표시 단서 없는 지문 단어] }
  function relOf(marks, rel) {
    const out = { idx: new Set(), whole: false, free: [] };
    if (!rel || !rel.length) return out;
    rel.forEach((at) => {
      if (at === "a") {
        out.whole = true;
        return;
      }
      if (/^c\d$/.test(at)) {
        marks.forEach((m, k) => m.at === at && out.idx.add(k));
        return;
      }
      if (at === "s") {
        marks.forEach((m, k) => m.at === "s" && out.idx.add(k));
        return;
      }
      if (at.startsWith("s:")) {
        const kw = norm(at.slice(2));
        const ss = marks.map((m, k) => [m, k]).filter(([m]) => m.at === "s");
        let hit = ss.filter(([m]) => norm(m.kw) === kw);
        if (!hit.length) hit = ss.filter(([m]) => norm(m.kw).includes(kw) || kw.includes(norm(m.kw)));
        if (hit.length) hit.forEach(([, k]) => out.idx.add(k));
        else out.free.push(at.slice(2));
      }
    });
    return out;
  }

  // 문장 전체를 칠할 관련 선지 → { c3: 줄별 사각형 }
  function wholeLines(opts) {
    const cl = opts.ann && opts.ann.cl;
    const out = {};
    if (!opts.wholeChoice || opts.mode === "off" || !cl) return out;
    (opts.rel || []).forEach((at) => {
      if (/^c\d$/.test(at) && cl[at] && cl[at].length) out[at] = cl[at];
    });
    return out;
  }
  // 그 표시의 형광펜 사각형 (선지 전체를 칠하는 선지의 낱말 표시는 겹쳐 칠하지 않음)
  const marksRects = (m, rel) => (rel.lines[m.at] || (quiet(m) && !rel.isRel(m)) ? [] : m.r || []);

  // ================= 사진 벌려 끼우기 =================
  const REF_W = 814; // 해설 글자 크기(21px)의 기준이 되는 사진 폭
  const MAX_K = 1.5;
  const WRAP_OVER_PX = 85; // 기준 폭(814px) 대비 오른쪽으로 85px 초과해 넘치는 선지 해설만 자동으로 다음 줄(선지 아래)로 내림

  // '찾는 것'의 답이 지문 단서 · 정답 해설에 이미 다 나오면 따로 적지 않음
  // pic: 그림 선지 — 해설에 정답 그림의 이름(핵심어)도 보이므로 함께 보고, 대부분(2/3) 겹치면 됨
  function covered(v, marks, pic) {
    const hay = norm(marks.filter((m) => m.at === "s" || m.ans).map((m) => `${pic && m.ans ? m.kw : ""} ${m.note}`).join(" "));
    const words = String(v).split(/[^0-9A-Za-z가-힣]+/).filter((t) => t && !/^(시대|나라|국가|왕)$/.test(t));
    return words.filter((t) => hay.includes(t)).length >= words.length * (pic ? 0.66 : 1);
  }

  function renderInline(host, opts, marks, rel) {
    const ann = opts.ann;
    const lay = ann.lay;
    const f = ann.f || {};
    const { w, h } = lay;
    const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;
    const isRel = (m) => rel.idx.has(marks.indexOf(m));
    const tone = (m) => (isRel(m) ? " is-rel" : m.ans ? " is-ans" : "");
    const arrow = '<i class="ann-arrow"></i>';

    const box =
      f.L && f.L.length
        ? [
            Math.min(f.x0 != null ? f.x0 : f.L[0][0] - 36, ...f.L.map((r) => r[0] - 8)),
            Math.min(...f.L.map((r) => r[1])) - 7,
            Math.max(...f.L.map((r) => r[0] + r[2])) + 10,
            Math.max(...f.L.map((r) => r[1] + r[3])) + 7,
          ]
        : null;

    // 사진의 y0~y1 조각 + 그 위의 형광펜 · 정답 테두리 · (선지 조각이면) 옆에 붙는 해설
    const slice = (y0, y1, at) => {
      if (y1 <= y0) return "";
      const sh = y1 - y0;
      const inside = (y) => y >= y0 && y < y1;
      const rect = (cls, x, y, rw, rh) =>
        `<span class="${cls}" style="left:${pct(x, w)};top:${pct(y - y0, sh)};width:${pct(rw, w)};height:${pct(rh, sh)}"></span>`;
      let over = box && inside((box[1] + box[3]) / 2) ? rect("ann-ansbox", box[0], box[1], box[2] - box[0], box[3] - box[1]) : "";
      const hlItems = [];
      marks.forEach((m) =>
        marksRects(m, { lines: rel.lines, isRel }).forEach((r) => {
          if (inside(r[1] + r[3] / 2)) hlItems.push({ r, ans: !!m.ans, rel: isRel(m) });
        })
      );
      Object.values(rel.lines)
        .flat()
        .forEach((r) => {
          if (inside(r[1] + r[3] / 2)) hlItems.push({ r, ans: false, rel: true });
        });
      dedupeHlRects(hlItems).forEach(({ r: [x, y, rw, rh], ans, rel: isR }) => {
        over += rect(`ann-hl${ans ? " is-ans" : ""}${isR ? " is-rel" : ""}`, x, y - 3, rw, rh + 6); // 좌우 끝은 데이터가 글자 틈에 맞춰 둠
      });
      // 그림 선지: 정답은 초록, 누른 버튼과 관련된 그림은 파란 테두리 (둘 다 해당하면 파랑+초록 이중 테두리)
      Object.entries(lay.cells || {}).forEach(([c, [, , x0, y0c, x1, y1c]]) => {
        const mine = marks.filter((m) => m.at === c);
        const hasAns = mine.some((m) => m.ans);
        const hasRel = mine.some(isRel);
        const cls = `${hasAns ? " is-ans" : ""}${hasRel ? " is-rel" : ""}`;
        if (cls && inside((y0c + y1c) / 2)) over += rect(`ann-cell${cls}`, x0 - 5, y0c - 4, x1 - x0 + 10, y1c - y0c + 8);
      });
      const end = at && !lay.below && lay.end[at];
      if (end)
        marks
          .filter((m) => m.at === at && !quiet(m))
          .forEach((m) => {
            over += `<span class="ann-tip${tone(m)}" data-tip-at="${at}" style="left:${pct(end[0] + 7, w)};top:${pct(end[1] - y0, sh)}">${arrow}<b>${m.ans ? "정답 · " : ""}${esc(m.note)}</b></span>`;
          });
      return (
        `<div class="ann-slice" style="aspect-ratio:${w}/${sh}">` +
        `<span class="ann-crop"><img src="${esc(opts.src)}" alt="${y0 ? "" : esc(opts.alt || "")}" style="top:${pct(-y0, sh)}" decoding="async"></span>${over}</div>`
      );
    };

    // 선지 위에 벌린 칸: (필요하면) 찾는 것 → 답, 지문 단서, 옆에 붙일 자리가 없는 선지 해설
    const line = (cls, head, note) => `<div class="ann-line${cls}"><em>${esc(head)}</em>${note ? `${arrow}<b>${esc(note)}</b>` : ""}</div>`;
    const showSum = !!f.v && (rel.whole || !covered(f.v, marks, !!lay.cells));
    const rows = [];
    if (showSum) rows.push(line(rel.whole ? " is-sum is-rel" : " is-sum", f.k, f.v));
    // '자료 전/후' 문제: 자료 설명 줄과 같은 해를 되풀이하는 지문 단서는 줄을 빼고 형광펜만 (누른 버튼과 관련된 단서는 남김)
    const years = (t) => String(t || "").match(/\d{1,4}년/g) || [];
    const sumYears = years(f.v);
    const oneRef = showSum && sumYears.length === 1 && marks.some((m) => /· 자료 [전후]$/.test(m.note));
    const repeats = (m) => oneRef && !isRel(m) && years(m.note)[0] === sumYears[0];
    marks.filter((m) => m.at === "s" && !quiet(m) && !repeats(m)).forEach((m) => rows.push(line(isRel(m) ? " is-rel" : "", m.kw, m.note)));
    rel.free.forEach((kw) => rows.push(line(" is-rel", kw, "지문에 나오는 단서")));
    const placed = (c) => !!(lay.end[c] || (lay.cells && lay.cells[c]));
    const orphans = marks.filter((m) => m.at !== "s" && !quiet(m) && !placed(m.at));
    if (f.t && !placed(`c${f.n}`)) {
      const a = orphans.find((m) => m.ans);
      rows.push(line(a && isRel(a) ? " is-ans-line is-rel" : " is-ans-line", `정답 ${CIRCLED[f.n] || ""} ${f.t}`, !showSum && a ? a.note : ""));
    }
    orphans.filter((m) => !m.ans).forEach((m) => rows.push(line(isRel(m) ? " is-rel" : "", `${CIRCLED[Number(m.at.slice(1))] || ""} ${m.kw}`, m.note)));
    const band = rows.length ? `<div class="ann-band">${rows.join("")}</div>` : "";

    // 그림 선지: 한 줄의 그림들 아래에, 그림 칸 폭에 맞춰 이름 → 해설
    const captions = (row) => {
      let prev = 0;
      const items = Object.entries(lay.cells)
        .filter(([, v]) => v[6] === row)
        .sort((a, b) => a[1][0] - b[1][0])
        .map(([c, [x0, x1]]) => {
          const gap = x0 - prev;
          prev = x1;
          const inner = marks
            .filter((m) => m.at === c && !quiet(m))
            .map(
              (m) =>
                `<div class="ann-capline${tone(m)}">${m.r && m.r.length ? "" : `<em>${esc(m.kw)}</em>`}<span>${arrow}<b>${m.ans ? "정답 · " : ""}${esc(m.note)}</b></span></div>`
            )
            .join("");
          return `<div class="ann-cap" style="margin-left:${pct(gap, w)};width:${pct(x1 - x0, w)}">${inner}</div>`;
        })
        .join("");
      return `<div class="ann-caps">${items}</div>`;
    };

    // 폭이 좁은 화면(공통 지문 두 칸) 또는 오른쪽으로 길게 넘치는 선지 해설을 그 선지 아래 줄에 배치
    const under = (c) => {
      if (lay.below) {
        return marks
          .filter((m) => m.at === c && !quiet(m))
          .map((m) => `<div class="ann-under"><span class="ann-tip${tone(m)}">${arrow}<b>${m.ans ? "정답 · " : ""}${esc(m.note)}</b></span></div>`)
          .join("");
      }
      return lay.end && lay.end[c] ? `<div class="ann-under" data-under="${c}" hidden></div>` : "";
    };

    const cuts = lay.cut.slice();
    if (!lay.cells && ann.cl) {
      for (let i = 1; i < cuts.length; i++) {
        const lines = ann.cl[`c${i}`];
        if (lines && lines.length) {
          const bottom = Math.max(...lines.map((r) => r[1] + r[3])) + 8;
          if (bottom > cuts[i]) cuts[i] = Math.min(h, bottom);
        }
      }
    }
    let body = slice(0, cuts[0]) + band;
    if (lay.cells) {
      cuts.forEach((y, row) => {
        body += slice(y, row + 1 < cuts.length ? cuts[row + 1] : h) + captions(row);
      });
    } else {
      for (let i = 1; i < cuts.length; i++) body += slice(cuts[i - 1], cuts[i], `c${i}`) + under(`c${i}`);
      body += slice(cuts[cuts.length - 1], h);
    }

    host.innerHTML = `<div class="ann-inline"><div class="ann-sheet${lay.cells ? " is-pic" : ""}">${body}</div></div>`;
    const scroller = host.firstElementChild;
    const sheet = scroller.firstElementChild;

    // 선지 해설은 기본적으로 문장 오른쪽에 두되, 사진 오른쪽 밖으로 길게 넘치는 해설만 해당 선지 아래 줄로 자동 줄바꿈
    const tips = [...sheet.querySelectorAll(".ann-tip")];
    const doFit = () => {
      const bw = scroller.clientWidth;
      const bh = scroller.clientHeight;
      if (!bw || !bh) return;
      sheet.style.left = "0px";
      sheet.style.width = `${REF_W}px`;
      // 기준 폭에서 사진 오른쪽 밖으로 WRAP_OVER_PX 초과해 넘치는 선지 해설을 해당 선지 아래(.ann-under)로 이동
      const right = sheet.getBoundingClientRect().right;
      sheet.querySelectorAll(".ann-slice > .ann-tip[data-tip-at]").forEach((t) => {
        if (t.getBoundingClientRect().right - right > WRAP_OVER_PX) {
          const u = sheet.querySelector(`.ann-under[data-under="${t.dataset.tipAt}"]`);
          if (u) {
            t.style.left = "";
            t.style.top = "";
            u.appendChild(t);
            u.hidden = false;
          }
        }
      });
      // 기준 폭에서 남은 오른쪽 해설이 사진 오른쪽으로 얼마나 나가는지 (모두 사진 폭에 비례)
      const extra = Math.max(0, ...tips.map((t) => t.getBoundingClientRect().right - right + 6));
      // 스크롤 없이 한 화면에: 높이가 칸에 들어가고, 가로는 나간 해설까지 들어가는 폭으로
      let width = Math.floor(Math.min(REF_W * MAX_K, (bw * REF_W) / (REF_W + extra), (bh * REF_W) / sheet.offsetHeight));
      sheet.style.width = `${width}px`;
      // 테두리 · 반올림 때문에 몇 px 넘치면 조금 더 줄임
      for (let i = 0; i < 4 && sheet.offsetHeight > bh; i++) {
        width = Math.floor((width * bh) / sheet.offsetHeight) - 1;
        sheet.style.width = `${width}px`;
      }
      // 사진은 가운데 두되, 오른쪽 여백이 모자라면 그만큼만 왼쪽으로
      const shift = Math.max(0, (extra * width) / REF_W - (bw - width) / 2);
      sheet.style.left = `${-Math.ceil(shift)}px`;
    };
    const redo = () => {
      if (sheet.isConnected) doFit();
    };
    redo();
    requestAnimationFrame(redo);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redo);
    if (host._annRO) host._annRO.disconnect();
    if (window.ResizeObserver) {
      host._annRO = new ResizeObserver(doFit);
      host._annRO.observe(scroller);
    }
    return marks.length;
  }

  // 공통 지문 문제: 왼쪽에 지문 사진(단서 형광펜), 오른쪽에 문제 사진(해설) — 스크롤 없이 나란히
  function renderShared(host, opts, marks, rel) {
    const sh = opts.ann.lay.shared;
    const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;
    const shItems = marks.flatMap((m, k) =>
      (quiet(m) && !rel.idx.has(k) ? [] : m.pr || []).map((r) => ({ r, ans: false, rel: rel.idx.has(k) }))
    );
    const over = dedupeHlRects(shItems)
      .map(
        ({ r: [x, y, rw, rh], rel: isR }) =>
          `<span class="ann-hl${isR ? " is-rel" : ""}" style="left:${pct(x, sh.w)};top:${pct(y - 3, sh.h)};width:${pct(rw, sh.w)};height:${pct(rh + 6, sh.h)}"></span>`
      )
      .join("");
    host.innerHTML = `<div class="ann-shared"><div class="ann-passage" style="aspect-ratio:${sh.w}/${sh.h};width:min(46cqw, calc(100cqh * ${sh.w / sh.h}))"><img src="${esc(sh.src)}" alt="${esc(`${opts.alt || ""} 공통 지문`)}" decoding="async">${over}</div><div class="ann-host ann-qside"></div></div>`;
    const side = host.querySelector(".ann-qside");
    if (marks.length) return renderInline(side, opts, marks, rel);
    side.innerHTML = `<img class="ann-qplain" src="${esc(opts.src)}" alt="${esc(opts.alt || "")}" decoding="async">`;
    return 0;
  }

  // 여러 문제를 나란히 볼 때: 해설을 선지 오른쪽 / 선지 아래 중 사진(글자)이 더 크게 나오는 쪽으로
  function renderCompact(host, opts, marks, rel) {
    const below = { ...opts, ann: { ...opts.ann, lay: { ...opts.ann.lay, below: true } } };
    const width = () => (host.querySelector(".ann-sheet") || {}).offsetWidth || 0;
    renderInline(host, opts, marks, rel);
    const side = width();
    const n = renderInline(host, below, marks, rel);
    return side > width() ? renderInline(host, opts, marks, rel) : n;
  }

  // 해설이 목록으로 나오는 문제: 목록이 칸보다 길면 전체를 줄여서 스크롤 · 잘림 없이 한 화면에
  function fitList(host, w, h) {
    const wrap = host.querySelector(".ann-wrap");
    const box = wrap && wrap.querySelector(".ann-box");
    const fig = wrap && wrap.querySelector(".ann-fig");
    const legend = wrap && wrap.querySelector(".ann-legend");
    const W = host.clientWidth;
    const H = host.clientHeight;
    if (!legend || !W || !H) return;
    // 줄이는 비율 s: 안쪽은 1/s 배 넓게 배치한 뒤 s 배로 그림
    const at = (s) => {
      wrap.style.cssText = `flex:none;width:${W / s}px;height:${H / s}px;transform:scale(${s});transform-origin:0 0`;
      fit(box, fig, w, h);
    };
    const fits = (s) => {
      at(s);
      return legend.scrollHeight <= legend.clientHeight + 1 && wrap.scrollHeight <= wrap.clientHeight + 1;
    };
    if (fits(1) && getComputedStyle(wrap).flexDirection !== "column") return;
    // 목록이 다 들어가는 가장 큰 비율을 반씩 좁혀 찾음
    let lo = 0.2;
    let hi = 1;
    if (fits(1)) lo = 1;
    for (let i = 0; i < 7 && lo < 1; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    if (getComputedStyle(wrap).flexDirection !== "column") return at(lo);
    // 좁은 칸(사진 위 · 목록 아래): 사진 속 글자(폭 814 기준 약 21px)와 목록 글자 중 작은 쪽이 가장 커지는 비율
    const base = parseFloat(getComputedStyle(legend.querySelector("li") || legend).fontSize) || 14;
    let best = lo;
    let score = 0;
    [1, 0.94, 0.88, 0.82, 0.76, 0.7].forEach((k) => {
      if (!fits(lo * k)) return;
      const photo = 21 * Math.min(box.clientWidth / w, box.clientHeight / h) * lo * k;
      const v = Math.min(photo, base * lo * k);
      if (v > score) {
        score = v;
        best = lo * k;
      }
    });
    at(best);
  }

  function render(host, opts) {
    const ann = opts.ann;
    const marks = pickMarks(ann, opts.keywords, opts.mode, subjectOf(opts.title));
    const rel = relOf(marks, marks.length ? opts.rel : null);
    rel.lines = marks.length ? wholeLines(opts) : {};
    const wide = window.matchMedia("(min-width: 721px)").matches;
    if (opts.inline && ann && ann.lay && wide) {
      if (ann.lay.shared) return renderShared(host, opts, marks, rel); // 해설을 꺼도 두 칸 유지
      if (marks.length) return (opts.compact ? renderCompact : renderInline)(host, opts, marks, rel);
    }
    const w = (ann && ann.w) || opts.w || 814;
    const h = (ann && ann.h) || opts.h || 1000;
    const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;

    const boxHlItems = [];
    Object.values(rel.lines)
      .flat()
      .forEach((r) => boxHlItems.push({ r, ans: false, rel: true }));
    marks.forEach((m, k) => {
      if (!m.r || !m.r.length || (quiet(m) && !rel.idx.has(k))) return;
      if (rel.lines[m.at]) return;
      m.r.forEach((r) => boxHlItems.push({ r, ans: !!m.ans, rel: rel.idx.has(k) }));
    });
    const lineHtml = dedupeHlRects(boxHlItems)
      .map(({ r: [x, y, rw, rh], ans, rel: isR }) =>
        `<span class="ann-hl${ans ? " is-ans" : ""}${isR ? " is-rel" : ""}" style="left:${pct(x, w)};top:${pct(y - 3, h)};width:${pct(rw, w)};height:${pct(rh + 6, h)}"></span>`
      )
      .join("");
    const layer = marks
      .map((m, k) => {
        if (!m.r || !m.r.length || quiet(m)) return "";
        const isRel = rel.idx.has(k) ? " is-rel" : "";
        const [x, y, , rh] = m.r[0];
        const p = m.p || ["l", x - 4, y + rh / 2];
        return `<span class="ann-pin is-${p[0]}${m.ans ? " is-ans" : ""}${isRel}" style="left:${pct(p[1], w)};top:${pct(p[2], h)}">${k + 1}</span>`;
      })
      .join("");

    // 정답 줄: 초록 굵은 테두리 + '정답' 꼬리표 (해설을 켰을 때만)
    const f = ann && ann.f;
    let ansBox = "";
    if (f && marks.length && f.L && f.L.length) {
      const x0 = Math.min(f.x0 != null ? f.x0 : f.L[0][0] - 36, ...f.L.map((r) => r[0] - 8));
      const y0 = Math.min(...f.L.map((r) => r[1])) - 7;
      const x1 = Math.max(...f.L.map((r) => r[0] + r[2])) + 10;
      const y1 = Math.max(...f.L.map((r) => r[1] + r[3])) + 7;
      ansBox = `<span class="ann-ansbox" style="left:${pct(x0, w)};top:${pct(y0, h)};width:${pct(x1 - x0, w)};height:${pct(y1 - y0, h)}"><em>정답</em></span>`;
    }

    const row = (m, k, inRel) => {
      const ch = /^c(\d)$/.exec(m.at);
      const cls = [m.ans ? "is-ans" : "", m.r && m.r.length ? "" : "no-pos", !inRel && rel.idx.has(k) ? "is-rel" : ""].filter(Boolean).join(" ");
      return `<li class="${cls}">
              <span class="ann-num">${k + 1}</span>
              <span class="ann-txt">${ch ? `<i>${CIRCLED[Number(ch[1])]}</i>` : ""}<b>${esc(m.kw)}</b> → ${esc(m.note)}${m.ans ? `<em>정답</em>` : ""}</span>
            </li>`;
    };
    const stimRows = marks.map((m, k) => (m.at === "s" && !quiet(m) ? row(m, k) : "")).join("");
    const choiceRows = marks.map((m, k) => (m.at !== "s" && !quiet(m) ? row(m, k) : "")).join("");

    // 이 주제와 관련된 곳 (배지에서 열었을 때만)
    const relRows =
      [...rel.idx].sort((a, b) => a - b).filter((k) => !quiet(marks[k])).map((k) => row(marks[k], k, true)).join("") +
      rel.free.map((kw) => `<li class="no-pos"><span class="ann-num is-free">·</span><span class="ann-txt"><b>${esc(kw)}</b> → 지문에 나오는 단서</span></li>`).join("");
    const relBox =
      relRows || rel.whole
        ? `<div class="ann-rel">
            <div class="ann-rel-k">이 주제와 관련된 곳</div>
            ${rel.whole && f && f.v ? `<div class="ann-rel-whole">문제가 바로 이 주제를 묻고 있어요 · <b>${esc(f.v)}</b></div>` : ""}
            ${relRows ? `<ol>${relRows}</ol>` : ""}
          </div>`
        : "";
    const card =
      f && (f.v || f.t)
        ? `<div class="ann-find">
            ${f.v ? `<div class="ann-find-k">찾는 것 · ${esc(f.k)}</div><div class="ann-find-v">${esc(f.v)}</div>` : ""}
            ${f.t ? `<div class="ann-find-a"><span>정답</span><b>${CIRCLED[f.n] || ""}</b> ${esc(f.t)}</div>` : ""}
          </div>`
        : "";
    const legend = marks.length
      ? `<div class="ann-legend">
          ${relBox}
          ${card}
          ${stimRows ? `<div class="ann-sec">지문 단서</div><ol>${stimRows}</ol>` : ""}
          ${choiceRows ? `<div class="ann-sec">선지</div><ol>${choiceRows}</ol>` : ""}
        </div>`
      : "";

    host.innerHTML = `
      <div class="ann-wrap">
        <div class="ann-box">
          <div class="ann-fig">
            <img src="${esc(opts.src)}" width="${w}" height="${h}" alt="${esc(opts.alt || "")}" decoding="async">
            <div class="ann-layer" aria-hidden="true">${ansBox}${lineHtml}${layer}</div>
          </div>
        </div>
        ${legend}
      </div>`;
    const box = host.querySelector(".ann-box");
    const fig = host.querySelector(".ann-fig");
    const wrap = host.querySelector(".ann-wrap");
    // 넓은 화면의 목록형 해설은 전체를 맞춤 (휴대폰은 목록을 스크롤)
    const whole = !!(opts.inline && wide && legend);
    host.classList.toggle("is-fitting", whole);
    wrap.classList.toggle("is-fitted", whole);
    const doFit = () => {
      if (!wrap.isConnected) return;
      if (whole) fitList(host, w, h);
      else fit(box, fig, w, h);
    };
    doFit();
    requestAnimationFrame(doFit);
    if (whole && document.fonts && document.fonts.ready) document.fonts.ready.then(doFit);
    if (host._annRO) host._annRO.disconnect();
    if (window.ResizeObserver) {
      host._annRO = new ResizeObserver(doFit);
      host._annRO.observe(whole ? host : box);
    }
    return marks.length;
  }

  window.KHPT_Ann2 = { load, render, pickMarks, subjectOf };
})();
