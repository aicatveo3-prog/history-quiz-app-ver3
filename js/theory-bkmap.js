/**
 * 이론정리 02-2 '백제 도읍지별 대표 유적 구분' 함정 상자: 지도 + 지역별 유적 · 유물(이름과 사진)
 * - 함정 상자의 비교 칸 자리에 지도와 지역 카드를 끼워 넣습니다. (제목과 '함정 기출' 버튼은 그대로)
 * - 지도의 번호와 지역 카드는 마우스를 올리거나 누르면 서로 강조됩니다.
 * - 지도 위의 4 · 5 · 6세기 단추로 그때의 고구려 · 백제 · 신라 · 가야 영토를 바꿔 봅니다.
 * - 사진을 누르면 크게 보입니다 (theory-zoom.js).
 * - 해안선은 theory-sitemap.js 와 같은 자료: 경위도 → (lon-123.8)*0.788*60, (43.1-lat)*60
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const TITLE = "백제 도읍지별 대표 유적 구분";
  const X = (lon) => +((lon - 123.8) * 0.788 * 60).toFixed(1);
  const Y = (lat) => +((43.1 - lat) * 60).toFixed(1);

  // img 가 없는 항목은 그림 기호(kind: fort 성 · tomb 무덤 · pagoda 탑)로 자리를 채움
  const REGIONS = [
    {
      key: "hanseong", name: "한성", now: "서울", period: "기원전 18~475", at: [127.11, 37.52], side: "e",
      items: [
        { name: "풍납동 토성", note: "초기 도성 (몽촌토성)", img: "data/media/bk-pungnap.webp", w: 960, h: 638, cover: true },
        { name: "석촌동 고분군", note: "계단식 돌무지무덤", img: "data/media/bk-seokchon.webp", w: 960, h: 638, cover: true },
      ],
    },
    {
      key: "ungjin", name: "웅진", now: "공주", period: "475~538", at: [127.12, 36.46], side: "e",
      items: [
        { name: "공산성", note: "웅진 도읍의 산성", img: "data/media/bk-gongsan.webp", w: 960, h: 541, cover: true },
        { name: "무령왕릉", note: "송산리 고분군 · 벽돌무덤", img: "data/media/tomb-muryeong-brick.webp", w: 720, h: 438, cover: true },
        { name: "무령왕릉 석수", note: "무덤을 지키는 짐승", img: "data/artifacts/art-028.webp", w: 190, h: 219 },
      ],
    },
    {
      key: "sabi", name: "사비", now: "부여", period: "538~660", at: [126.91, 36.27], side: "w",
      items: [
        { name: "부소산성", note: "도성 뒤의 산성 (사진: 백화정)", img: "data/media/bk-busosan.webp", w: 960, h: 605, cover: true },
        { name: "정림사지 오층 석탑", note: "소정방의 글 (평제탑)", img: "data/artifacts/art-010.webp", w: 197, h: 226 },
        { name: "능산리 고분군", note: "사신도 벽화 (동하총)", kind: "tomb" },
        { name: "금동 대향로", note: "능산리 절터 · 불교와 도교", img: "data/artifacts/art-003.webp", w: 190, h: 219 },
        { name: "산수무늬 벽돌", note: "도교 사상", img: "data/artifacts/art-065.webp", w: 146, h: 146 },
      ],
    },
    {
      key: "iksan", name: "익산", now: "무왕", period: "7세기", at: [127.03, 35.97], side: "e",
      items: [
        { name: "미륵사지 석탑", note: "금제 사리봉영기", img: "data/artifacts/art-011.webp", w: 161, h: 140 },
        { name: "왕궁리 오층 석탑", note: "왕궁리 유적 · ‘수부’ 기와", img: "data/media/bk-wanggung.webp", w: 960, h: 960, cover: true, credit: true },
      ],
    },
  ];

  const RIVERS = [
    { name: "한강", at: [127.98, 37.2], pts: [[128.37, 36.98], [127.93, 37.0], [127.64, 37.3], [127.49, 37.49], [127.27, 37.53], [127.1, 37.53], [126.98, 37.51], [126.82, 37.6], [126.6, 37.76]] },
    { name: "금강", at: [127.92, 36.02], pts: [[127.72, 36.12], [127.62, 36.28], [127.48, 36.47], [127.28, 36.48], [127.13, 36.47], [126.97, 36.37], [126.9, 36.27], [126.99, 36.15], [126.74, 36.0]] },
  ];

  // 시기별 영토 (경위도). 국경은 교과서 지도를 바탕으로 한 대략적인 경계이며, 해안선 안쪽만 칠합니다.
  const ERAS = [
    {
      key: "c4", tab: "4세기", note: "4세기 후반 · 근초고왕 — 백제의 전성기",
      areas: [
        { s: "goguryeo", pts: [[124, 40], [131, 40], [131, 38.2], [128.6, 38.15], [127.7, 38.0], [127.0, 38.2], [126.3, 38.35], [125.5, 38.45], [124, 38.55]] },
        { s: "baekje", pts: [[124, 38.55], [125.5, 38.45], [126.3, 38.35], [127.0, 38.2], [127.7, 38.0], [128.1, 37.4], [128.0, 36.9], [127.75, 36.4], [127.8, 35.95], [127.55, 35.5], [127.55, 34.9], [127.75, 34], [124, 34]] },
        { s: "silla", pts: [[128.0, 36.9], [128.9, 37.0], [129.7, 37.1], [131, 37.1], [131, 35.15], [129.3, 35.2], [129.0, 35.35], [128.65, 35.65], [128.35, 36.0], [127.8, 35.95], [127.75, 36.4]] },
        { s: "gaya", pts: [[127.8, 35.95], [128.35, 36.0], [128.65, 35.65], [129.0, 35.35], [129.3, 35.2], [129.3, 34], [127.75, 34], [127.55, 34.9], [127.55, 35.5]] },
      ],
      labels: [["goguryeo", "고구려", 126.9, 38.85], ["baekje", "백제", 126.85, 35.35], ["silla", "신라", 128.9, 36.15], ["gaya", "가야", 128.2, 35.2], ["etc", "동예", 128.55, 37.65]],
    },
    {
      key: "c5", tab: "5세기", note: "5세기 후반 · 장수왕의 남진 — 한강 유역 상실, 웅진 천도",
      areas: [
        { s: "goguryeo", pts: [[124, 40], [131, 40], [131, 36.55], [129.45, 36.55], [128.9, 36.75], [128.35, 36.9], [127.9, 36.85], [127.4, 36.8], [126.9, 36.95], [126.4, 37.0], [124, 37.2]] },
        { s: "baekje", pts: [[124, 37.2], [126.4, 37.0], [126.9, 36.95], [127.4, 36.8], [127.9, 36.85], [127.75, 36.4], [127.8, 35.95], [127.55, 35.5], [127.55, 34.9], [127.75, 34], [124, 34]] },
        { s: "silla", pts: [[127.9, 36.85], [128.35, 36.9], [128.9, 36.75], [129.45, 36.55], [131, 36.55], [131, 35.15], [129.3, 35.2], [129.0, 35.35], [128.65, 35.65], [128.35, 36.0], [127.8, 35.95], [127.75, 36.4]] },
        { s: "gaya", pts: [[127.8, 35.95], [128.35, 36.0], [128.65, 35.65], [129.0, 35.35], [129.3, 35.2], [129.3, 34], [127.75, 34], [127.55, 34.9], [127.55, 35.5]] },
      ],
      labels: [["goguryeo", "고구려", 127.75, 37.9], ["baekje", "백제", 126.85, 35.35], ["silla", "신라", 128.9, 36.05], ["gaya", "가야", 128.2, 35.2]],
    },
    {
      key: "c6", tab: "6세기", note: "6세기 중엽 · 진흥왕 — 신라의 한강 장악과 대가야 병합",
      areas: [
        { s: "goguryeo", pts: [[124, 40], [128.0, 40], [127.6, 39.6], [127.9, 39.25], [127.85, 38.6], [127.45, 38.2], [126.9, 38.05], [126.4, 37.9], [124, 37.8]] },
        { s: "baekje", pts: [[124, 37.1], [126.4, 36.98], [126.9, 36.92], [127.4, 36.75], [127.75, 36.4], [127.8, 35.95], [127.55, 35.5], [127.55, 34.9], [127.75, 34], [124, 34]] },
        { s: "silla", pts: [[124, 37.1], [126.4, 36.98], [126.9, 36.92], [127.4, 36.75], [127.75, 36.4], [127.8, 35.95], [127.55, 35.5], [127.55, 34.9], [127.75, 34], [131, 34], [131, 40], [128.0, 40], [127.6, 39.6], [127.9, 39.25], [127.85, 38.6], [127.45, 38.2], [126.9, 38.05], [126.4, 37.9], [124, 37.8]] },
      ],
      labels: [["goguryeo", "고구려", 126.6, 38.65], ["baekje", "백제", 126.85, 35.35], ["silla", "신라", 128.5, 36.3]],
    },
  ];

  // 천도: 한성 → 웅진 → 사비
  const MOVES = [
    { from: 0, to: 1, text: "475 문주왕", d: [[127.05, 37.38], [126.62, 36.95], [127.02, 36.56]], label: [126.74, 36.98] },
    { from: 1, to: 2, text: "538 성왕", d: [[127.06, 36.4], [127.05, 36.32], [126.99, 36.29]], label: [127.18, 36.14] },
  ];

  const VB = [62, 222, 224, 320]; // 지도에 보이는 범위: 평양 ~ 남해안
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const ICONS = {
    fort: '<path d="M6 40V22h6v5h6v-5h6v5h6v-5h6v5h6v-5h6v18zM21 40v-7a3 3 0 0 1 6 0v7z" fill-rule="evenodd"/>',
    tomb: '<path d="M3 40c4-14 11-22 21-22s17 8 21 22zM20 40v-8a4 4 0 0 1 8 0v8z" fill-rule="evenodd"/>',
    pagoda: '<path d="M23 4h2v6h-2zM15 10h18l-3 4H18zM13 18h22l-3 4H16zM11 26h26l-3 4H14zM17 14h14v4H17zM17 22h14v4H17zM16 30h16v8H16zM11 38h26v3H11z"/>',
  };

  function mapSvg() {
    const land = window.KHPT_LAND || "";
    const rivers = RIVERS.map(
      (r) =>
        `<polyline class="t2-bk-river" points="${r.pts.map(([a, b]) => `${X(a)},${Y(b)}`).join(" ")}"/>` +
        `<text class="t2-bk-river-t" x="${X(r.at[0])}" y="${Y(r.at[1])}" text-anchor="middle">${r.name}</text>`
    ).join("");
    const moves = MOVES.map((m) => {
      const [a, c, b] = m.d.map(([lon, lat]) => `${X(lon)},${Y(lat)}`);
      return (
        `<path class="t2-bk-move" d="M${a} Q${c} ${b}" marker-end="url(#t2-bk-arrow)"/>` +
        `<text class="t2-bk-move-t" x="${X(m.label[0])}" y="${Y(m.label[1])}" text-anchor="${m.from ? "start" : "end"}">${esc(m.text)}</text>`
      );
    }).join("");
    const pins = REGIONS.map((r, i) => {
      const x = X(r.at[0]);
      const y = Y(r.at[1]);
      const west = r.side === "w";
      return `
        <g class="t2-bk-pin is-${r.key}" data-bk="${r.key}">
          <circle cx="${x}" cy="${y}" r="6.6"/>
          <text class="t2-bk-pin-n" x="${x}" y="${y + 2.8}" text-anchor="middle">${i + 1}</text>
          <text class="t2-bk-pin-t" x="${x + (west ? -9 : 9)}" y="${y + 1}" text-anchor="${west ? "end" : "start"}">${r.name}<tspan class="t2-bk-pin-s" x="${x + (west ? -9 : 9)}" dy="9.5">${r.now === "무왕" ? "무왕의 경영" : r.now}</tspan></text>
        </g>`;
    }).join("");
    const pts = (a) => a.map(([lon, lat]) => `${X(lon)},${Y(lat)}`).join(" ");
    const layer = (e, i, body) => `<g class="t2-bk-era" data-era="${e.key}"${i ? ' style="display:none"' : ""}>${body}</g>`;
    const areas = ERAS.map((e, i) =>
      layer(e, i, e.areas.map((a) => `<polygon class="t2-bk-area is-${a.s}" points="${pts(a.pts)}"/>`).join(""))
    ).join("");
    const names = ERAS.map((e, i) =>
      layer(
        e,
        i,
        e.labels.map(([s, t, lon, lat]) => `<text class="t2-bk-state is-${s}" x="${X(lon)}" y="${Y(lat)}" text-anchor="middle">${t}</text>`).join("")
      )
    ).join("");
    return `
      <svg class="t2-bk-svg" viewBox="${VB.join(" ")}" role="img" aria-label="백제 도읍지 지도: 1 한성(서울), 2 웅진(공주), 3 사비(부여), 4 익산">
        <defs>
          <clipPath id="t2-bk-clip"><path d="${land}"/></clipPath>
          <marker id="t2-bk-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10Z" class="t2-bk-arrowhead"/></marker>
        </defs>
        <rect class="t2-bk-sea" x="${VB[0]}" y="${VB[1]}" width="${VB[2]}" height="${VB[3]}"/>
        <path class="t2-bk-land" d="${land}"/>
        <g clip-path="url(#t2-bk-clip)">${areas}</g>
        <path class="t2-bk-coast" d="${land}"/>
        <text class="t2-bk-sea-t" x="78" y="378">서해</text>
        <text class="t2-bk-sea-t" x="248" y="290">동해</text>
        ${rivers}
        ${names}
        <g class="t2-bk-ref"><circle cx="${X(125.75)}" cy="${Y(39.02)}" r="2.6"/><text x="${X(125.75) + 5}" y="${Y(39.02) + 2.6}">평양</text></g>
        ${moves}
        ${pins}
      </svg>`;
  }

  // CC BY-SA 4.0 사진의 출처 표시 (data/media/CREDITS.txt)
  const CREDIT =
    '<small>사진 <a href="https://commons.wikimedia.org/wiki/File:Five-story_Stone_Pagoda_at_Wanggung-ri_in_Iksan,_Korea_cropped.jpg" target="_blank" rel="noopener">Amlou2518</a> · ' +
    '<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> (크기 조정)</small>';

  function itemHtml(it) {
    // data/artifacts/ 사진은 기출 문제에 실린 것 → 테두리로 강조 (theory-exam-photo.css)
    const exam = it.img && it.img.startsWith("data/artifacts/");
    const pic = it.img
      ? `<span class="t2-bk-pic${it.cover ? " is-cover" : ""}${exam ? " is-exam" : ""}"><img src="${it.img}" width="${it.w}" height="${it.h}" alt="${esc(it.name)}" loading="lazy" decoding="async"></span>`
      : `<span class="t2-bk-pic is-icon" aria-hidden="true"><svg viewBox="0 0 48 48">${ICONS[it.kind] || ""}</svg></span>`;
    return `<figure class="t2-bk-item">${pic}<figcaption><b>${esc(it.name)}</b>${it.note ? `<span>${esc(it.note)}</span>` : ""}${it.credit ? CREDIT : ""}</figcaption></figure>`;
  }

  function blockHtml() {
    const cards = REGIONS.map(
      (r, i) => `
        <li class="t2-bk-card is-${r.key}" data-bk="${r.key}" tabindex="0" style="--bk-n:${r.items.length}">
          <div class="t2-bk-head">
            <i class="num" aria-hidden="true">${i + 1}</i><strong>${r.name}</strong>
            <span class="t2-bk-now">${r.now}</span><span class="t2-bk-period num">${r.period}</span>
          </div>
          <div class="t2-bk-items">${r.items.map(itemHtml).join("")}</div>
        </li>`
    ).join("");
    return `
      <div class="t2-bk">
        <div class="t2-bk-map">
          <div class="t2-bk-tabs" role="group" aria-label="영토를 볼 시기">
            ${ERAS.map((e, i) => `<button type="button" data-bk-era="${e.key}" aria-pressed="${!i}">${e.tab}</button>`).join("")}
          </div>
          ${mapSvg()}
          <p class="t2-bk-note" aria-live="polite">${ERAS[0].note}</p>
          <p class="t2-bk-caution">국경은 대략적인 경계입니다.</p>
        </div>
        <ol class="t2-bk-cards">${cards}</ol>
      </div>`;
  }

  function mount() {
    document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) .t2-article .t2-trap').forEach((trap) => {
      if (trap.classList.contains("has-bk")) return;
      const title = trap.querySelector(":scope > .t2-trap-title");
      const name = title && title.querySelector("strong");
      if (!name || !name.textContent.trim().startsWith(TITLE)) return;
      trap.classList.add("has-bk");
      title.insertAdjacentHTML("afterend", blockHtml());
    });
  }

  // 지도 번호 ↔ 지역 카드 강조 (마우스를 올리거나 키보드로 이동하면 잠깐, 누르면 고정)
  const part = (e) => {
    const el = e.target.closest && e.target.closest(".t2-bk [data-bk]");
    return el && !el.closest('[data-theory-ver="2"]') ? el : null;
  };
  function light(box) {
    const key = box.dataset.hover || box.dataset.pick || "";
    box.classList.toggle("has-hot", !!key);
    box.querySelectorAll("[data-bk]").forEach((el) => el.classList.toggle("is-hot", el.dataset.bk === key));
  }
  function hover(e, on) {
    const el = part(e);
    if (!el) return;
    const box = el.closest(".t2-bk");
    box.dataset.hover = on ? el.dataset.bk : "";
    light(box);
  }
  document.addEventListener("mouseover", (e) => hover(e, true));
  document.addEventListener("mouseout", (e) => hover(e, false));
  document.addEventListener("focusin", (e) => hover(e, true));
  document.addEventListener("focusout", (e) => hover(e, false));
  // 시기 단추: 영토 · 나라 이름 · 설명을 바꿈
  document.addEventListener("click", (e) => {
    const tab = e.target.closest && e.target.closest(".t2-bk [data-bk-era]");
    if (!tab || tab.closest('[data-theory-ver="2"]')) return;
    const box = tab.closest(".t2-bk");
    const key = tab.dataset.bkEra;
    box.querySelectorAll("[data-bk-era]").forEach((b) => b.setAttribute("aria-pressed", String(b === tab)));
    box.querySelectorAll(".t2-bk-era").forEach((g) => (g.style.display = g.dataset.era === key ? "" : "none"));
    box.querySelector(".t2-bk-note").textContent = ERAS.find((x) => x.key === key).note;
  });
  document.addEventListener("click", (e) => {
    const el = part(e);
    if (!el || e.target.closest("img")) return;
    const box = el.closest(".t2-bk");
    const pick = box.dataset.pick === el.dataset.bk ? "" : el.dataset.bk;
    box.dataset.pick = pick;
    box.dataset.hover = "";
    light(box);
    // 좁은 화면에서 지도 번호를 누르면 그 지역 카드가 보이게
    if (pick && el.closest(".t2-bk-svg")) {
      box.querySelector(`.t2-bk-card[data-bk="${pick}"]`).scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  });

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
