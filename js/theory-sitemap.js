/**
 * 이론정리 선사 유적 지도 (구석기 · 신석기 · 청동기 · 철기를 각각 한 장씩)
 * - 01-1 / 01-2 주제의 해당 시대 섹션 제목 바로 아래에 지도 + 유적 목록을 끼워 넣습니다.
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 * - 출제 횟수: 제61~81회 기출 지문·선지에 해당 유적이 등장한 문항 수 (0회는 배지 없음)
 * - 해안선: Natural Earth 1:50m land, 경위도 → (lon-123.8)*0.788*60, (43.1-lat)*60
 */
(() => {
  "use strict";

  const LAND = "M368.8,-18.0L368.8,1.2L359.0,16.6L354.2,19.7L347.9,28.4L328.8,25.6L326.6,26.6L332.6,34.7L327.6,46.4L323.2,49.6L314.7,47.9L304.3,55.0L301.6,60.2L293.4,66.5L287.3,77.7L281.7,83.3L278.3,90.3L278.1,96.3L281.7,102.5L282.0,107.8L279.5,118.6L281.0,130.1L279.3,134.6L261.9,142.5L251.1,156.5L231.8,166.9L222.8,178.2L212.9,183.8L196.9,186.2L192.3,192.3L178.2,199.1L176.2,204.2L176.0,223.4L172.9,221.9L169.4,228.2L170.0,233.5L188.4,241.0L197.3,252.1L214.1,265.2L227.9,295.5L248.3,325.4L261.8,349.5L265.7,362.5L268.2,381.5L264.5,406.6L265.0,422.9L267.6,425.6L273.0,423.0L268.8,444.7L261.4,466.0L256.0,475.1L249.5,478.6L222.8,479.9L218.4,485.1L219.6,493.8L203.1,489.9L200.3,484.6L192.5,488.1L185.0,488.7L181.6,492.7L186.4,499.0L185.2,502.8L181.3,504.6L176.0,495.6L170.4,496.6L169.7,501.4L173.9,508.5L166.6,518.2L159.5,513.3L163.6,506.3L163.1,500.7L152.7,509.6L146.4,519.6L139.7,515.3L132.9,521.8L131.6,526.9L129.2,527.1L126.8,516.4L116.6,505.6L118.3,502.8L128.8,504.1L126.3,500.6L132.1,496.5L123.9,496.6L117.8,476.7L121.0,473.0L127.3,455.9L133.1,451.7L127.0,449.6L127.1,447.1L137.9,439.8L139.6,433.7L134.6,430.7L136.8,425.2L129.5,416.0L129.9,397.3L127.1,384.3L122.4,386.9L112.5,384.5L111.6,379.6L114.2,373.7L127.0,365.6L131.4,364.9L141.1,369.1L145.2,376.5L150.1,369.6L145.2,367.5L139.2,354.4L141.4,348.3L134.8,339.1L135.1,333.0L130.7,323.0L133.4,318.6L121.5,313.3L113.7,316.3L109.6,321.4L106.4,313.8L101.3,313.6L93.1,306.8L89.5,308.2L84.2,317.1L77.9,322.1L73.7,322.6L71.5,315.4L56.2,310.1L68.4,302.6L66.5,301.1L56.5,301.3L42.2,298.3L50.9,292.0L51.1,285.5L59.9,272.6L71.3,266.1L82.9,264.9L76.8,261.2L70.8,261.4L64.7,257.7L64.2,253.7L76.1,228.7L73.9,214.4L61.4,210.6L46.1,200.5L44.4,201.5L44.1,206.8L39.7,209.1L35.7,198.6L25.9,191.6L27.2,186.2L26.0,185.3L22.1,190.6L14.5,195.6L-1.9,196.6L-7.0,193.1L-10.4,198.8L-23.6,201.5L-23.6,-18.0Z";
  const JEJU = `<ellipse cx="130" cy="583" rx="18" ry="8.5"/>`;

  // name: 목록 이름, label: 지도 글자, x/y: 위치, lx/ly/la: 글자 위치·정렬, lead: 지시선 끝(글자 쪽), ring: 속 빈 표시
  const ERAS = [
    {
      key: "paleo",
      match: /^구석기 시대/,
      title: "구석기 주요 유적",
      shape: "circle",
      legend: "뗀석기 · 이동 생활",
      vb: [0, 20, 345, 525],
      sites: [
        { name: "연천 전곡리", x: 154, y: 305, lx: 144, ly: 300, la: "end", desc: "아슐리안형 주먹도끼 · 동아시아 학설 반박", q: 3 },
        { name: "공주 석장리", x: 160, y: 399, lx: 150, ly: 404, la: "end", desc: "1964년 남한 최초 구석기 발굴", q: 2 },
        { name: "웅기 굴포리", x: 312, y: 46, lx: 302, ly: 68, la: "end", desc: "1963년 한반도 최초 구석기 확인", q: 1 },
        { name: "단양 수양개", x: 214, y: 366, lx: 224, ly: 371, la: "start", desc: "석기 제작장 · 슴베찌르개", q: 1 },
      ],
    },
    {
      key: "neo",
      match: /^신석기 시대/,
      title: "신석기 주요 유적",
      shape: "diamond",
      legend: "빗살무늬 토기 · 정착 생활",
      vb: [40, 262, 300, 330],
      sites: [
        { name: "서울 암사동", x: 157, y: 332, lx: 167, ly: 337, la: "start", desc: "움집 터 · 빗살무늬 토기 · 갈돌과 갈판", q: 1 },
        { name: "양양 오산리", x: 229, y: 299, lx: 239, ly: 296, la: "start", desc: "덧무늬 토기 · 이음낚시", q: 1 },
        { name: "부산 동삼동", x: 249, y: 481, lx: 259, ly: 486, la: "start", desc: "조개더미(패총)", q: 1 },
        { name: "통영 상노대도", x: 210, y: 505, lx: 232, ly: 545, la: "start", lead: [228, 538], desc: "조개더미 · 바다를 터전으로 한 생활", q: 1 },
        { name: "여수 안도", x: 189, y: 517, lx: 172, ly: 560, la: "end", lead: [175, 552], desc: "조개더미 · 인골 · 조개팔찌", q: 1 },
      ],
    },
    {
      key: "bronze",
      match: /^청동기 시대/,
      title: "청동기 주요 유적",
      shape: "triangle",
      legend: "민무늬 토기 · 벼농사 · 고인돌",
      vb: [40, 285, 290, 240],
      sites: [
        { name: "부여 송국리", x: 148, y: 412, lx: 138, ly: 418, la: "end", desc: "탄화미 · 송국리형 토기 · 환호", q: 3 },
        { name: "여주 흔암리", x: 180, y: 346, lx: 191, ly: 351, la: "start", desc: "탄화미 (벼농사)", q: 2 },
        { name: "울주 검단리", x: 255, y: 455, lx: 266, ly: 460, la: "start", desc: "환호 · 목책 마을", q: 1 },
        { name: "고창 고인돌", x: 135, y: 460, lx: 125, ly: 465, la: "end", desc: "유네스코 세계 유산", q: 1, ring: true },
        { name: "화순 고인돌", x: 148, y: 487, lx: 138, ly: 500, la: "end", desc: "유네스코 세계 유산 · 채석장 흔적", q: 1, ring: true },
        { name: "강화 고인돌", x: 125, y: 320, lx: 115, ly: 316, la: "end", desc: "유네스코 세계 유산", q: 0, ring: true },
      ],
    },
    {
      key: "iron",
      match: /^철기 시대/,
      title: "철기 주요 유적 · 교류",
      shape: "square",
      legend: "철제 농기구 · 중국과 교류",
      vb: [0, 178, 345, 340],
      sites: [{ name: "창원 다호리", x: 230, y: 466, lx: 230, ly: 494, la: "middle", desc: "붓 출토 → 한자 사용", q: 0 }],
      flows: [
        { name: "명도전", q: 5, img: "data/coins/ming.webp", w: 320, h: 73, alt: "명도전 (손칼 모양 청동 화폐)" },
        { name: "반량전", q: 4, img: "data/coins/banliang.webp", w: 128, h: 130, alt: "반량전 (네모 구멍 둥근 청동 화폐)" },
        { name: "오수전", q: 3, img: "data/coins/wuzhu.webp", w: 128, h: 125, alt: "오수전 (네모 구멍 둥근 청동 화폐)" },
      ],
      // 사진: Wikimedia Commons
      credit: `화폐 사진: Wikimedia Commons — <a href="https://commons.wikimedia.org/wiki/File:Knife_Coin_with_Characters_%22Ming%22.jpg" target="_blank" rel="noopener">명도전</a> 幽灵巴尼 (<a href="https://creativecommons.org/licenses/by-sa/3.0" target="_blank" rel="noopener">CC BY-SA 3.0</a>, 배경 제거) · <a href="https://commons.wikimedia.org/wiki/File:Bronze_ban-liang,_under_Eastern_Zhou_Dynasty,_%22Warring_State%22,_China_-_Hartill_7.5_-_Coinsandrings.jpg" target="_blank" rel="noopener">반량전</a> · <a href="https://commons.wikimedia.org/wiki/File:Wu_Zhu_Karlsvognen_forside.jpg" target="_blank" rel="noopener">오수전</a> 퍼블릭 도메인`,
    },
  ];

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function mark(shape, x, y, r, ring) {
    const cls = `t2-sm-mk${ring ? " is-ring" : ""}`;
    if (shape === "circle") return `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
    if (shape === "diamond") return `<path class="${cls}" d="M${x},${y - r * 1.15}L${x + r * 1.15},${y}L${x},${y + r * 1.15}L${x - r * 1.15},${y}Z"/>`;
    if (shape === "triangle") return `<path class="${cls}" d="M${x},${y - r * 1.15}L${x + r * 1.05},${y + r * 0.75}L${x - r * 1.05},${y + r * 0.75}Z"/>`;
    return `<rect class="${cls}" x="${x - r * 0.85}" y="${y - r * 0.85}" width="${r * 1.7}" height="${r * 1.7}"/>`;
  }

  function legendIcon(shape, ring) {
    return `<svg class="t2-sm-ic" viewBox="0 0 16 16" aria-hidden="true">${mark(shape, 8, 8.5, 5.4, ring)}</svg>`;
  }

  function badge(q) {
    if (!q) return "";
    const fb = window.KHPT_Theory && window.KHPT_Theory.freqBadge;
    return fb ? fb(q, { compact: true }) : `<span class="t2-sm-q">${q}회</span>`;
  }

  function mapSvg(era) {
    const [vx, vy, vw, vh] = era.vb;
    const k = vw / 345; // 확대될수록 글자·표시를 조금 작게
    const r = 6.2 * Math.max(0.78, k);
    const fs = 12.5 * Math.max(0.8, k);
    const sites = era.sites
      .map((s, i) => {
        const lead = s.lead ? `<line class="t2-sm-lead" x1="${s.x}" y1="${s.y}" x2="${s.lead[0]}" y2="${s.lead[1]}"/>` : "";
        return `<g class="t2-sm-site" data-i="${i}">${lead}${mark(era.shape, s.x, s.y, r, s.ring)}<text class="t2-sm-label${s.ring ? " is-sub" : ""}" x="${s.lx}" y="${s.ly}" text-anchor="${s.la}" font-size="${s.ring ? fs * 0.92 : fs}">${esc(s.name)}</text></g>`;
      })
      .join("");
    const flow = era.flows
      ? `<path class="t2-sm-flow" d="M10,214 Q44,220 74,258" marker-end="url(#t2-sm-arrow-${era.key})"/>
         <text class="t2-sm-flow-t" x="10" y="196" font-size="${fs}">중국 화폐 유입</text>
         <text class="t2-sm-flow-s" x="10" y="${196 + fs * 1.15}" font-size="${fs * 0.86}">명도전·반량전·오수전</text>`
      : "";
    return `
      <svg class="t2-sm-svg" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${esc(era.title)} 위치 지도">
        <defs>
          <clipPath id="t2-sm-clip-${era.key}"><rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" rx="${10 * k}"/></clipPath>
          <marker id="t2-sm-arrow-${era.key}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0,0L10,5L0,10Z" class="t2-sm-arrowhead"/></marker>
        </defs>
        <g clip-path="url(#t2-sm-clip-${era.key})">
          <rect class="t2-sm-sea" x="${vx}" y="${vy}" width="${vw}" height="${vh}"/>
          <g class="t2-sm-land"><path d="${LAND}"/>${JEJU}</g>
          <text class="t2-sm-sea-t" x="300" y="330" font-size="${fs}">동해</text>
          <text class="t2-sm-sea-t" x="${Math.max(vx + 8, 40)}" y="430" font-size="${fs}">서해</text>
          ${flow}
          ${sites}
        </g>
      </svg>`;
  }

  function listHtml(era) {
    const rows = era.sites
      .map(
        (s, i) => `
        <li class="t2-sm-row" data-i="${i}">
          ${legendIcon(era.shape, s.ring)}
          <b>${esc(s.name)}</b>
          <span class="t2-sm-desc">${esc(s.desc)}</span>
          ${badge(s.q)}
        </li>`
      )
      .join("");
    const flows = era.flows
      ? era.flows
          .map(
            (f) => `
        <li class="t2-sm-row is-flow">
          <svg class="t2-sm-ic" viewBox="0 0 16 16" aria-hidden="true"><path class="t2-sm-flow" d="M2,8H12"/><path class="t2-sm-arrowhead" d="M10,4.5L14.5,8L10,11.5Z"/></svg>
          <b>${esc(f.name)}</b>
          ${f.img ? `<span class="t2-sm-coin"><img src="${f.img}" width="${f.w}" height="${f.h}" alt="${esc(f.alt || f.name)}" decoding="async"></span>` : ""}
          <span class="t2-sm-desc">중국 화폐 → 중국과 교역</span>
          ${badge(f.q)}
        </li>`
          )
          .join("")
      : "";
    const credit = era.credit ? `<p class="t2-sm-credit">${era.credit}</p>` : "";
    return `<ul class="t2-sm-list">${rows}${flows}</ul>${credit}`;
  }

  function blockHtml(era) {
    return `
      <div class="t2-sm is-${era.key}" data-sm="${era.key}">
        <div class="t2-sm-map">${mapSvg(era)}</div>
        <div class="t2-sm-side">
          <div class="t2-sm-head">${legendIcon(era.shape)}<strong>${esc(era.title)}</strong><span>${esc(era.legend)}</span></div>
          ${listHtml(era)}
        </div>
      </div>`;
  }

  function mount() {
    const secs = document.querySelectorAll(".t2-article .t2-section");
    if (!secs.length) return;
    secs.forEach((sec) => {
      if (sec.querySelector(":scope > .t2-sm")) return;
      const h2 = sec.querySelector(".t2-sec-head h2");
      if (!h2) return;
      const era = ERAS.find((e) => e.match.test(h2.textContent.trim()));
      if (!era) return;
      const head = sec.querySelector(":scope > .t2-sec-head");
      if (!head) return;
      head.insertAdjacentHTML("afterend", blockHtml(era));
    });
  }

  // 목록 ↔ 지도 강조
  function hot(e, on) {
    const row = e.target.closest && e.target.closest(".t2-sm-row[data-i], .t2-sm-site[data-i]");
    if (!row) return;
    const box = row.closest(".t2-sm");
    const i = row.dataset.i;
    box.querySelectorAll(`[data-i="${i}"]`).forEach((el) => el.classList.toggle("is-hot", on));
    box.classList.toggle("has-hot", on);
  }
  document.addEventListener("mouseover", (e) => hot(e, true));
  document.addEventListener("mouseout", (e) => hot(e, false));

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
