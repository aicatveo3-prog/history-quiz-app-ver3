/**
 * 이론정리 02-3 신라 지도
 *  1) 진흥왕 비석 지도: 단양 신라 적성비 · 북한산비 · 창녕비 · 황초령비 · 마운령비 (사료 키워드 카드 안)
 *  2) 선덕여왕 경주 약도: 첨성대 · 분황사 모전 석탑 · 황룡사 9층 목탑 · 비담의 난 (사료 키워드 카드 안)
 *  3) 황룡사 함정: 같은 경주 약도에서 황룡사만 강조 (함정 상자 안)
 * - 지도의 번호와 설명 칸은 마우스를 올리거나 누르면 서로 강조됩니다.
 * - 해안선은 theory-sitemap.js 와 같은 자료: 경위도 → (lon-123.8)*0.788*60, (43.1-lat)*60
 * - 국경은 대략적인 경계, 경주 지도는 위치 관계를 보여 주는 약도입니다.
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const X = (lon) => +((lon - 123.8) * 0.788 * 60).toFixed(1);
  const Y = (lat) => +((43.1 - lat) * 60).toFixed(1);
  const pts = (a) => a.map(([lon, lat]) => `${X(lon)},${Y(lat)}`).join(" ");
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const ICONS = {
    stele: '<path d="M16 40V14c0-5 4-7 8-7s8 2 8 7v26zM10 40h28v4H10z"/>',
    fort: '<path d="M6 40V22h6v5h6v-5h6v5h6v-5h6v5h6v-5h6v18zM21 40v-7a3 3 0 0 1 6 0v7z" fill-rule="evenodd"/>',
    star: '<path d="M17 40c0-9 3-12 3-20h-2v-5h12v5h-2c0 8 3 11 3 20zM15 41h18v3H15zM22 25h4v5h-4z" fill-rule="evenodd"/>',
    pagoda: '<path d="M23 3h2v5h-2zM18 8h12l-2 3h-8zM17 14h14l-2 3H19zM16 20h16l-2 3H18zM15 26h18l-2 3H17zM13 32h22l-2 3H15zM20 11h8v3h-8zM20 17h8v3h-8zM20 23h8v3h-8zM20 29h8v3h-8zM18 35h12v7H18zM12 42h24v3H12z"/>',
  };

  // ---------- 1) 진흥왕 비석 ----------
  const STELES = [
    { name: "단양 신라 적성비", year: "551년 무렵", note: "남한강 상류 진출", at: [128.34, 36.97], side: "e", img: "data/artifacts/art-061.webp" },
    { name: "북한산비", year: "555년 무렵", note: "한강 하류 차지 · 김정희가 고증", at: [126.96, 37.62], side: "w" },
    { name: "창녕비", year: "561년", note: "낙동강 유역 · 대가야 압박", at: [128.49, 35.54], side: "e" },
    { name: "황초령비", year: "568년", note: "함경도 진출", at: [127.4, 40.27], side: "w" },
    { name: "마운령비", year: "568년", note: "함경도 진출", at: [128.62, 40.42], side: "e" },
  ];
  // 신라와 고구려 · 백제의 경계 (6세기 중엽, 대략)
  const NORTH = [[124, 37.8], [126.4, 37.9], [126.9, 38.05], [127.45, 38.2], [127.85, 38.6], [127.9, 39.25], [127.15, 39.75], [127.1, 40.3], [127.6, 40.5], [128.4, 40.65], [129.2, 40.75], [131, 40.8]];
  const WEST = [[124, 37.1], [126.4, 36.98], [126.9, 36.92], [127.4, 36.75], [127.75, 36.4], [127.8, 35.95], [127.55, 35.5], [127.55, 34.9], [127.75, 34]];
  const AREAS = [
    { s: "goguryeo", pts: [[124, 42], [131, 42], ...NORTH.slice().reverse()] },
    { s: "baekje", pts: [...WEST, [124, 34]] },
    { s: "silla", pts: [...NORTH, [131, 34], ...WEST.slice().reverse()] },
  ];

  function steleMap() {
    const land = window.KHPT_LAND || "";
    const vb = [66, 132, 216, 380];
    const marks = STELES.map((s, i) => {
      const x = X(s.at[0]);
      const y = Y(s.at[1]);
      const w = s.side === "w";
      return `
        <g class="t2-sil-pin" data-sil="${i}">
          <circle cx="${x}" cy="${y}" r="7"/>
          <text class="t2-sil-n" x="${x}" y="${y + 2.9}" text-anchor="middle">${i + 1}</text>
          <text class="t2-sil-t" x="${x + (w ? -10 : 10)}" y="${y + 3.4}" text-anchor="${w ? "end" : "start"}">${esc(s.name.replace("단양 신라 ", ""))}</text>
        </g>`;
    }).join("");
    return `
      <svg class="t2-sil-svg" viewBox="${vb.join(" ")}" role="img" aria-label="진흥왕이 세운 비석의 위치: 단양 적성비, 북한산비, 창녕비, 황초령비, 마운령비">
        <defs><clipPath id="t2-sil-clip"><path d="${land}"/></clipPath></defs>
        <rect class="t2-sil-sea" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}"/>
        <path class="t2-sil-land" d="${land}"/>
        <g clip-path="url(#t2-sil-clip)">${AREAS.map((a) => `<polygon class="t2-sil-area is-${a.s}" points="${pts(a.pts)}"/>`).join("")}</g>
        <path class="t2-sil-coast" d="${land}"/>
        <text class="t2-sil-sea-t" x="76" y="372">서해</text>
        <text class="t2-sil-sea-t" x="246" y="268">동해</text>
        <text class="t2-sil-state is-goguryeo" x="${X(126.2)}" y="${Y(39.3)}" text-anchor="middle">고구려</text>
        <text class="t2-sil-state is-baekje" x="${X(126.85)}" y="${Y(35.55)}" text-anchor="middle">백제</text>
        <text class="t2-sil-state is-silla" x="${X(128.2)}" y="${Y(36.25)}" text-anchor="middle">신라</text>
        ${marks}
      </svg>`;
  }

  // ---------- 2) · 3) 경주 약도 ----------
  const PLACES = {
    cheom: { name: "첨성대", at: [88, 128], lx: 0, ly: 21, la: "middle" },
    bunhwang: { name: "분황사", at: [206, 66], lx: 12, ly: 4, la: "start" },
    hwangnyong: { name: "황룡사", at: [204, 120], lx: 12, ly: 4, la: "start" },
    myeong: { name: "명활산성", at: [318, 108], lx: 0, ly: 22, la: "middle" },
  };
  const QUEEN = [
    { key: "cheom", name: "첨성대", year: "선덕여왕 때", note: "천문 관측대", icon: "star" },
    { key: "bunhwang", name: "분황사 모전 석탑", year: "634년", note: "돌을 벽돌 모양으로 다듬어 쌓음", img: "data/artifacts/art-008.webp" },
    { key: "hwangnyong", name: "황룡사 9층 목탑", year: "645년", note: "자장 건의 · 몽골 침입 때 소실", icon: "pagoda" },
    { key: "myeong", name: "비담 · 염종의 난", year: "647년", note: "명활성에서 일어남 · 김유신 진압", icon: "fort" },
  ];

  // shown: 번호를 붙일 장소 순서, 나머지는 흐리게
  function gyeongjuMap(shown, label) {
    const marks = Object.entries(PLACES)
      .map(([key, p]) => {
        const n = shown.indexOf(key);
        const [x, y] = p.at;
        return `
          <g class="t2-sil-pin ${n < 0 ? "is-faint" : ""}" ${n < 0 ? "" : `data-sil="${n}"`}>
            <circle cx="${x}" cy="${y}" r="${n < 0 ? 4 : 9}"/>
            ${n < 0 ? "" : `<text class="t2-sil-n" x="${x}" y="${y + 3.6}" text-anchor="middle">${n + 1}</text>`}
            <text class="t2-sil-t" x="${x + p.lx}" y="${y + p.ly}" text-anchor="${p.la}">${p.name}</text>
          </g>`;
      })
      .join("");
    return `
      <svg class="t2-sil-svg is-city" viewBox="0 0 370 220" role="img" aria-label="${esc(label)}">
        <rect class="t2-sil-ground" x="0" y="0" width="370" height="220"/>
        <path class="t2-sil-river" d="M0,34 C70,20 150,40 230,30 S330,22 370,34"/>
        <text class="t2-sil-river-t" x="44" y="22">북천(알천)</text>
        <path class="t2-sil-river" d="M0,200 C60,204 90,186 150,190 S260,196 300,176 S350,160 370,166"/>
        <text class="t2-sil-river-t" x="46" y="214">남천</text>
        <path class="t2-sil-hill" d="M288,150 Q300,70 338,76 Q372,92 366,150 Z"/>
        <path class="t2-sil-palace" d="M92,170 Q128,146 176,160 Q168,182 130,182 Q104,182 92,170 Z"/>
        <text class="t2-sil-palace-t" x="133" y="171" text-anchor="middle">월성(왕궁)</text>
        <g class="t2-sil-north"><path d="M348,52 L348,34 M343,40 L348,33 L353,40"/><text x="348" y="64" text-anchor="middle">북</text></g>
        ${marks}
      </svg>`;
  }

  // ---------- 설명 칸 ----------
  function itemHtml(it, i) {
    const pic = it.img
      ? `<span class="t2-bk-pic is-exam"><img src="${it.img}" alt="${esc(it.name)}" loading="lazy" decoding="async"></span>`
      : `<span class="t2-bk-pic is-icon" aria-hidden="true"><svg viewBox="0 0 48 48">${ICONS[it.icon || "stele"]}</svg></span>`;
    return `
      <li class="t2-sil-item" data-sil="${i}" tabindex="0">
        <figure class="t2-bk-item">${pic}<figcaption>
          <b><i class="num" aria-hidden="true">${i + 1}</i>${esc(it.name)}</b>
          <em class="num">${esc(it.year)}</em><span>${esc(it.note)}</span>
        </figcaption></figure>
      </li>`;
  }

  const block = (cls, map, items, caution) => `
    <div class="t2-sil ${cls}">
      <div class="t2-sil-map">${map}<p class="t2-sil-caution">${caution}</p></div>
      <ol class="t2-sil-list">${items.map(itemHtml).join("")}</ol>
    </div>`;

  const steleBlock = () => block("is-stele", steleMap(), STELES, "6세기 중엽 · 국경은 대략적인 경계입니다.");
  const queenBlock = () =>
    block(
      "is-queen",
      gyeongjuMap(QUEEN.map((q) => q.key), "선덕여왕 때의 경주 약도: 첨성대, 분황사, 황룡사, 명활산성"),
      QUEEN,
      "경주 · 위치 관계를 보여 주는 약도입니다."
    );
  const trapBlock = () => `
    <div class="t2-sil is-trap">
      <div class="t2-sil-map">
        ${gyeongjuMap(["hwangnyong"], "경주 약도: 황룡사는 왕궁인 월성의 동쪽")}
        <p class="t2-sil-caution">황룡사는 왕궁(월성) 동쪽 · 위치 관계를 보여 주는 약도입니다.</p>
      </div>
      <ol class="t2-sil-flow" aria-label="황룡사의 시간 순서">
        <li class="is-a"><em class="num">553년</em><b>진흥왕</b><span>황룡이 나타나 절을 짓기 시작</span></li>
        <li class="is-b"><em class="num">645년</em><b>선덕여왕</b><span>자장 건의로 9층 목탑 (백제 아비지 참여)</span></li>
        <li><em class="num">1238년</em><b>몽골 침입</b><span>목탑이 불타 없어짐</span></li>
      </ol>
    </div>`;

  function mount() {
    document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) .t2-article .t2-clue:not(.has-sil)').forEach((clue) => {
      const kw = clue.querySelector(".t2-clue-kw");
      const t = kw ? kw.textContent.replace(/\s+/g, "") : "";
      const html = t.includes("단양신라적성비") && t.includes("북한산순수비") ? steleBlock : t.includes("첨성대") && t.includes("비담") ? queenBlock : null;
      if (!html) return;
      clue.classList.add("has-sil");
      clue.insertAdjacentHTML("beforeend", html());
    });
    document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) .t2-article .t2-trap:not(.has-sil)').forEach((trap) => {
      const name = trap.querySelector(":scope > .t2-trap-title strong");
      if (!name || !name.textContent.trim().startsWith("황룡사 창건")) return;
      trap.classList.add("has-sil");
      trap.insertAdjacentHTML("beforeend", trapBlock());
    });
  }

  // 지도 번호 ↔ 설명 칸 강조
  const part = (e) => {
    const el = e.target.closest && e.target.closest(".t2-sil [data-sil]");
    return el && !el.closest('[data-theory-ver="2"]') ? el : null;
  };
  function light(box) {
    const key = box.dataset.hover || box.dataset.pick || "";
    box.classList.toggle("has-hot", !!key);
    box.querySelectorAll("[data-sil]").forEach((el) => el.classList.toggle("is-hot", el.dataset.sil === key));
  }
  function hover(e, on) {
    const el = part(e);
    if (!el) return;
    const box = el.closest(".t2-sil");
    box.dataset.hover = on ? el.dataset.sil : "";
    light(box);
  }
  document.addEventListener("mouseover", (e) => hover(e, true));
  document.addEventListener("mouseout", (e) => hover(e, false));
  document.addEventListener("focusin", (e) => hover(e, true));
  document.addEventListener("focusout", (e) => hover(e, false));
  document.addEventListener("click", (e) => {
    const el = part(e);
    if (!el || e.target.closest("img")) return;
    const box = el.closest(".t2-sil");
    box.dataset.pick = box.dataset.pick === el.dataset.sil ? "" : el.dataset.sil;
    box.dataset.hover = "";
    light(box);
  });

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
