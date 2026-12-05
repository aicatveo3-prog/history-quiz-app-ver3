/**
 * 이론정리 주제별 위치 지도 — 소제목 바로 아래에 '지도 + 설명 목록'을 끼워 넣습니다.
 *   여러 나라(01-4) · 삼국 통일 전쟁(02-3) · 가야(02-4) · 9주 5소경(03-1)
 *   거란 · 여진(04-3) · 대몽 항쟁(04-5) · 임진왜란(05-6) · 병인 · 신미양요(07-1)
 * - 내용은 각 주제의 이론 본문을 따릅니다. 위치 · 영역은 대략적인 표시입니다.
 * - 지도 번호 ↔ 목록 강조는 theory-sillamap.js 와 같은 방식(.t2-sil [data-sil])을 함께 씁니다.
 * - 해안선: theory-sitemap.js 의 한반도 자료(KHPT_LAND) + 만주가 필요하면 theory.js 의 넓은 자료(KHPT_LAND_NE)
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const X = (lon) => +((lon - 123.8) * 0.788 * 60).toFixed(1);
  const Y = (lat) => +((43.1 - lat) * 60).toFixed(1);
  const pts = (a) => a.map(([lon, lat]) => `${X(lon)},${Y(lat)}`).join(" ");
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // 작은 섬(해안선 자료에 없는 곳): [경도, 위도, 가로, 세로]
  const ISLES = { ganghwa: [126.43, 37.7, 6, 8], jindo: [126.25, 34.45, 8, 6], jeju: [126.55, 33.38, 18, 8.5], geoje: [128.65, 34.85, 6, 8] };

  /* 지도 설정
     view: [서, 남, 동, 북] (경위도) · wide: 만주까지 필요한 지도
     marks: 번호 순서 = 목록 순서. side: 이름을 놓을 쪽(e 오른쪽 · w 왼쪽 · n 위 · s 아래)
     extra: 번호 없는 참고 지점 */
  const MAPS = [
    {
      id: "states", match: "북방의 연맹 왕국", wide: true, view: [121.0, 33.9, 132.2, 46.0],
      title: "여러 나라의 위치",
      areas: [
        { c: "a", at: [125.8, 44.2], r: [2.3, 1.25] }, { c: "b", at: [126.0, 41.2], r: [1.35, 0.8] },
        { c: "c", at: [128.55, 40.45], r: [1.0, 0.65] }, { c: "d", at: [128.05, 38.65], r: [0.75, 0.75] },
        { c: "e", at: [126.9, 35.9], r: [0.75, 1.35] }, { c: "a", at: [128.75, 36.15], r: [0.7, 0.75] }, { c: "b", at: [128.35, 35.15], r: [0.75, 0.45] },
      ],
      marks: [
        { name: "부여", at: [125.8, 44.2], side: "e", note: "사출도(마가·우가·저가·구가) · 영고(12월) · 1책 12법 · 순장" },
        { name: "고구려", at: [126.0, 41.2], side: "w", note: "제가 회의 · 서옥제 · 부경 · 동맹(10월)" },
        { name: "옥저", at: [128.55, 40.45], side: "e", note: "민며느리제 · 가족 공동묘 · 읍군·삼로 · 해산물" },
        { name: "동예", at: [128.05, 38.65], side: "e", note: "책화 · 족외혼 · 무천(10월) · 단궁·과하마·반어피" },
        { name: "삼한", at: [126.9, 36.0], side: "w", note: "신지·읍차 · 천군과 소도 · 5월·10월 제천 · 변한의 철" },
      ],
      extra: [{ name: "마한", at: [126.85, 35.25] }, { name: "진한", at: [128.75, 36.15] }, { name: "변한", at: [128.35, 35.15] }],
      rivers: [{ name: "쑹화강", at: [128.0, 45.35], pts: [[128.2, 42.4], [126.9, 43.3], [126.0, 44.6], [125.3, 45.3], [126.6, 45.75], [128.5, 45.9]] }],
    },
    {
      id: "unify", match: "나당 동맹", wide: true, view: [121.4, 34.2, 129.9, 41.6],
      title: "삼국 통일 전쟁의 순서",
      marks: [
        { name: "대야성", year: "642", at: [128.16, 35.57], side: "e", note: "백제 윤충에게 함락 → 김춘추의 외교" },
        { name: "안시성", year: "645", at: [122.8, 40.7], side: "s", note: "고구려가 당 태종의 침입을 물리침" },
        { name: "황산벌", year: "660", at: [127.2, 36.2], side: "e", note: "계백의 결사대 패배 → 사비성 함락(백제 멸망)" },
        { name: "백강", year: "663", at: [126.55, 35.85], side: "w", note: "부여풍·왜군 패배 (주류성·임존성의 부흥 운동)" },
        { name: "평양성", year: "668", at: [125.75, 39.02], side: "w", note: "고구려 멸망 → 당이 안동도호부 설치" },
        { name: "매소성", year: "675", at: [127.07, 38.05], side: "e", note: "연천 · 당 이근행의 대군 격파" },
        { name: "기벌포", year: "676", at: [126.6, 36.35], side: "w", note: "금강 하구 · 사찬 시득 → 삼국 통일 완성" },
      ],
    },
    {
      id: "gaya", match: "전기 가야 연맹", view: [126.7, 34.45, 129.7, 36.65],
      title: "가야 연맹의 중심지",
      polys: [{ c: "b", pts: [[127.75, 35.95], [128.35, 36.0], [128.65, 35.65], [129.0, 35.35], [129.1, 35.15], [129.1, 34.5], [127.75, 34.5], [127.55, 34.9], [127.55, 35.5]] }],
      marks: [
        { name: "금관가야", year: "1~4세기", at: [128.88, 35.23], side: "n", note: "김해 · 수로왕 · 덩이쇠(낙랑·왜) · 법흥왕에게 병합(532)" },
        { name: "대가야", year: "5~6세기", at: [128.26, 35.73], side: "w", note: "고령 · 이진아시왕 · 지산동 고분군 · 진흥왕에게 병합(562)" },
        { name: "유곡리·두락리", year: "5세기", at: [127.55, 35.45], side: "w", note: "남원 · 대가야의 영향력이 소백산맥 서쪽까지" },
      ],
      extra: [{ name: "아라가야(함안)", at: [128.4, 35.22], side: "s" }, { name: "경주(신라)", at: [129.21, 35.84] }],
      rivers: [{ name: "낙동강", at: [128.68, 36.4], pts: [[128.6, 36.65], [128.28, 36.35], [128.38, 35.8], [128.42, 35.45], [128.75, 35.37], [128.95, 35.1]] }],
    },
    {
      id: "ninestates", match: "중앙 · 지방 · 군사 제도의 완성", view: [125.7, 34.3, 130.0, 38.6],
      title: "통일 신라의 9주 5소경",
      marks: [
        { name: "북원경", year: "원주", at: [127.95, 37.34], side: "e", note: "5소경" },
        { name: "중원경", year: "충주", at: [127.93, 36.93], side: "e", note: "5소경" },
        { name: "서원경", year: "청주", at: [127.49, 36.64], side: "w", note: "5소경 · 신라 촌락 문서에 나옴" },
        { name: "남원경", year: "남원", at: [127.39, 35.41], side: "n", note: "5소경" },
        { name: "금관경", year: "김해", at: [128.82, 35.22], side: "s", note: "5소경" },
      ],
      extra: [
        { name: "한주", at: [127.2, 37.45], sq: "g", side: "w" }, { name: "삭주", at: [127.73, 37.9], sq: "g", side: "n" }, { name: "명주", at: [128.9, 37.7], sq: "g", side: "e" },
        { name: "웅주", at: [127.05, 36.45], sq: "b", side: "w" }, { name: "전주", at: [127.12, 35.82], sq: "b", side: "w" }, { name: "무주", at: [126.9, 35.12], sq: "b", side: "w" },
        { name: "상주", at: [128.16, 36.41], sq: "s", side: "e" }, { name: "강주", at: [128.08, 35.12], sq: "s", side: "w" }, { name: "양주", at: [129.05, 35.42], sq: "s", side: "e" },
        { name: "금성(경주)", at: [129.21, 35.84], sq: "k", side: "e" },
      ],
      legend: '9주(네모): <b class="is-g">옛 고구려</b> 한주·삭주·명주 / <b class="is-b">옛 백제</b> 웅주·전주·무주 / <b class="is-s">옛 신라</b> 상주·강주·양주',
    },
    {
      id: "liao", match: "거란의 세 차례 침입", view: [123.7, 37.3, 129.4, 41.4],
      title: "거란 · 여진과의 항쟁",
      areas: [{ c: "b", at: [125.1, 39.85], r: [0.62, 0.42] }, { c: "c", at: [128.05, 40.25], r: [0.75, 0.42] }],
      lines: [{ name: "천리장성", at: [126.55, 40.5], pts: [[124.4, 40.0], [125.2, 40.2], [126.3, 40.3], [127.0, 40.0], [127.5, 39.8]] }],
      marks: [
        { name: "강동 6주", year: "993", at: [125.35, 39.72], side: "s", note: "서희가 소손녕과 담판해 확보 (흥화진·귀주 등)" },
        { name: "흥화진", year: "1018", at: [124.6, 40.12], side: "n", note: "강감찬이 냇물을 막았다 터뜨려 거란군 타격" },
        { name: "귀주", year: "1019", at: [125.28, 40.02], side: "e", note: "강감찬의 귀주 대첩" },
        { name: "천리장성", year: "1033~1044", at: [127.5, 39.8], side: "s", note: "압록강 입구 ~ 도련포" },
        { name: "동북 9성", year: "1107", at: [128.05, 40.28], side: "n", note: "윤관의 별무반 → 1109년 여진에 돌려줌 (위치는 학설이 나뉨)" },
      ],
      extra: [{ name: "개경", at: [126.55, 37.97] }, { name: "서경(평양)", at: [125.75, 39.02] }],
    },
    {
      id: "mongol", match: "몽골의 침입과 고려의 대몽", view: [123.2, 33.0, 130.8, 40.4],
      title: "대몽 항쟁의 현장",
      isles: ["ganghwa", "jindo", "jeju"],
      marks: [
        { name: "귀주성", year: "1231", at: [125.05, 39.99], side: "e", note: "박서가 몽골군의 포위를 막아 냄" },
        { name: "강화도", year: "1232", at: [126.43, 37.72], side: "w", note: "최우의 천도 → 1270년 개경 환도" },
        { name: "처인성", year: "1232", at: [127.22, 37.2], side: "e", note: "용인 · 김윤후와 부곡민이 살리타 사살" },
        { name: "충주성", year: "1253", at: [127.93, 36.9], side: "e", note: "김윤후가 노비 문서를 불태우고 항전" },
        { name: "진도", year: "1270", at: [126.25, 34.45], side: "w", note: "삼별초(배중손) · 용장성" },
        { name: "제주", year: "1273", at: [126.45, 33.42], side: "e", note: "삼별초(김통정) · 항파두리성에서 진압" },
      ],
      extra: [{ name: "개경", at: [126.55, 37.97] }],
    },
    {
      id: "imjin", match: "임진왜란의 발발", view: [123.2, 33.9, 130.6, 40.6],
      title: "임진왜란 · 정유재란의 주요 전투",
      isles: ["jindo", "geoje"],
      flows: [{ pts: [[129.0, 35.25], [128.4, 36.1], [127.9, 36.95], [127.0, 37.55], [126.3, 38.3], [125.8, 38.95]] }],
      marks: [
        { name: "부산·동래", year: "1592.4", at: [129.07, 35.2], side: "e", note: "정발·송상현의 항전과 순절" },
        { name: "탄금대", year: "1592.4", at: [127.9, 36.98], side: "e", note: "충주 · 신립 패배 → 선조의 의주 피란" },
        { name: "한산도", year: "1592.7", at: [128.45, 34.75], side: "s", note: "이순신 · 학익진 → 제해권 장악" },
        { name: "진주성", year: "1592.10", at: [128.05, 35.2], side: "n", note: "김시민의 진주 대첩" },
        { name: "평양성", year: "1593.1", at: [125.75, 39.02], side: "e", note: "조·명 연합군이 탈환" },
        { name: "행주산성", year: "1593.2", at: [126.8, 37.6], side: "w", note: "권율의 행주 대첩" },
        { name: "명량", year: "1597.9", at: [126.3, 34.6], side: "w", note: "진도 울돌목 · 이순신이 13척으로 대승" },
        { name: "노량", year: "1598.11", at: [127.72, 34.95], side: "w", note: "마지막 해전 · 이순신 전사" },
      ],
      extra: [{ name: "의주", at: [124.55, 40.2] }, { name: "한양", at: [127.0, 37.55] }],
      legend: "점선 화살표: 일본군의 초기 진격로",
    },
    {
      id: "yangyo", match: "통상 수교 거부 정책", view: [124.2, 34.6, 128.8, 39.6],
      title: "병인양요에서 신미양요까지",
      isles: ["ganghwa"],
      marks: [
        { name: "평양 대동강", year: "1866.7", at: [125.72, 39.0], side: "e", note: "제너럴 셔먼호 사건 · 평양 관민(박규수)" },
        { name: "병인양요", year: "1866.9", at: [126.25, 37.85], side: "w", note: "프랑스군 · 문수산성(한성근)·정족산성(양헌수) · 외규장각 약탈" },
        { name: "덕산", year: "1868", at: [126.65, 36.68], side: "w", note: "오페르트의 남연군 묘 도굴 미수" },
        { name: "신미양요", year: "1871", at: [126.62, 37.5], side: "s", note: "미군 · 광성보에서 어재연 전사 · 수자기 약탈 → 척화비 건립" },
      ],
      extra: [{ name: "한양", at: [127.0, 37.55] }],
      legend: "②·④는 모두 강화도 일대입니다.",
    },
  ];

  function svgOf(m) {
    const [w0, s0, e0, n0] = m.view;
    const vb = [X(w0), Y(n0), +(X(e0) - X(w0)).toFixed(1), +(Y(s0) - Y(n0)).toFixed(1)];
    const u = +(vb[2] / 240).toFixed(3); // 글자 · 표시 크기의 기준
    const land = window.KHPT_LAND || "";
    const ne = m.wide ? window.KHPT_LAND_NE || "" : "";
    // 넓은 자료는 좌표 기준이 달라 변환해서 겹침. 테두리를 먼저, 채우기를 나중에 그려 겹친 안쪽 선을 가림
    const neT = 'transform="matrix(1.06009 0 0 1 -203.3 -210)"';
    const isles = (m.isles || []).map((k) => ISLES[k]);
    const isle = (cls) => isles.map(([lon, lat, rx, ry]) => `<ellipse class="${cls}" cx="${X(lon)}" cy="${Y(lat)}" rx="${rx}" ry="${ry}"/>`).join("");
    const landSvg =
      (ne ? `<path class="t2-sil-coast" ${neT} d="${ne}"/>` : "") +
      `<path class="t2-sil-coast" d="${land}"/>` +
      isle("t2-sil-coast") +
      (ne ? `<path class="t2-sil-land" ${neT} d="${ne}"/>` : "") +
      `<path class="t2-sil-land" d="${land}"/>` +
      isle("t2-sil-land");
    const areas =
      (m.areas || [])
        .map((a) => `<ellipse class="t2-em-area is-${a.c}" cx="${X(a.at[0])}" cy="${Y(a.at[1])}" rx="${(a.r[0] * 47.28).toFixed(1)}" ry="${(a.r[1] * 60).toFixed(1)}"/>`)
        .join("") + (m.polys || []).map((a) => `<polygon class="t2-em-area is-${a.c}" clip-path="url(#t2-em-land-${m.id})" points="${pts(a.pts)}"/>`).join("");
    const rivers = (m.rivers || [])
      .map((r) => `<polyline class="t2-em-river" points="${pts(r.pts)}"/><text class="t2-em-river-t" x="${X(r.at[0])}" y="${Y(r.at[1])}" text-anchor="middle">${r.name}</text>`)
      .join("");
    const lines = (m.lines || []).map((l) => `<polyline class="t2-em-wall" points="${pts(l.pts)}"/>`).join("");
    const flows = (m.flows || [])
      .map((f) => `<polyline class="t2-em-flow" points="${pts(f.pts)}" marker-end="url(#t2-em-arrow-${m.id})"/>`)
      .join("");
    const label = (x, y, side, gap, text, cls) => {
      const dx = side === "w" ? -gap : side === "e" ? gap : 0;
      const dy = side === "n" ? -gap : side === "s" ? gap + 7 * u : 3.4 * u;
      const anchor = side === "w" ? "end" : side === "e" ? "start" : "middle";
      return `<text class="${cls}" x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}">${esc(text)}</text>`;
    };
    const extra = (m.extra || [])
      .map((p) => {
        const x = X(p.at[0]);
        const y = Y(p.at[1]);
        const mk = p.sq
          ? `<rect class="t2-em-sq is-${p.sq}" x="${(x - 3.4 * u).toFixed(1)}" y="${(y - 3.4 * u).toFixed(1)}" width="${(6.8 * u).toFixed(1)}" height="${(6.8 * u).toFixed(1)}"/>`
          : `<circle class="t2-em-dot" cx="${x}" cy="${y}" r="${(2.4 * u).toFixed(1)}"/>`;
        return mk + label(x, y, p.side || "e", 5.5 * u, p.name, "t2-em-sub");
      })
      .join("");
    const marks = m.marks
      .map((p, i) => {
        const x = X(p.at[0]);
        const y = Y(p.at[1]);
        return `
          <g class="t2-sil-pin" data-sil="${i}">
            <circle cx="${x}" cy="${y}" r="${(6.6 * u).toFixed(1)}"/>
            <text class="t2-sil-n" x="${x}" y="${(y + 2.9 * u).toFixed(1)}" text-anchor="middle">${i + 1}</text>
            ${label(x, y, p.side, 9 * u, p.name, "t2-sil-t")}
          </g>`;
      })
      .join("");
    return `
      <svg class="t2-sil-svg t2-em-svg" style="--u:${u}" viewBox="${vb.join(" ")}" role="img" aria-label="${esc(m.title)} 지도">
        <defs><clipPath id="t2-em-land-${m.id}"><path d="${land}"/></clipPath><marker id="t2-em-arrow-${m.id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10Z" class="t2-em-arrowhead"/></marker></defs>
        <rect class="t2-sil-sea" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}"/>
        ${landSvg}
        ${areas}${rivers}${lines}${flows}${extra}${marks}
      </svg>`;
  }

  const blockHtml = (m) => `
    <div class="t2-sil t2-em" data-em="${m.id}">
      <div class="t2-em-head"><strong>${esc(m.title)}</strong>${m.legend ? `<span>${m.legend}</span>` : ""}</div>
      <div class="t2-sil-map">
        ${svgOf(m)}
        <p class="t2-sil-caution">위치와 영역은 대략적인 표시입니다.</p>
      </div>
      <ol class="t2-em-list">
        ${m.marks
          .map(
            (p, i) => `
          <li data-sil="${i}" tabindex="0">
            <i class="num" aria-hidden="true">${i + 1}</i>
            <b>${esc(p.name)}</b>${p.year ? `<em class="num">${esc(p.year)}</em>` : ""}
            <span>${esc(p.note)}</span>
          </li>`
          )
          .join("")}
      </ol>
    </div>`;

  function mount() {
    document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) .t2-article .t2-section').forEach((sec) => {
      if (sec.querySelector(":scope > .t2-em")) return;
      const h2 = sec.querySelector(":scope > .t2-sec-head h2");
      const m = h2 && MAPS.find((x) => h2.textContent.trim().startsWith(x.match));
      if (m) sec.querySelector(":scope > .t2-sec-head").insertAdjacentHTML("afterend", blockHtml(m));
    });
  }

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
