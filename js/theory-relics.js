/**
 * 이론정리 본문 설명 바로 아래에 유물 사진 줄을 끼워 넣습니다.
 * - 대상: 소제목(.t2-rich-sub)이 sub로 시작하는 항목 → 그 목록(ul) 바로 아래
 * - 사진: 출처 표기가 필요 없는 퍼블릭 도메인 · CC0 사진만 사용 (data/relics/)
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const GROUPS = [
    {
      sub: "세형 동검(거푸집) · 잔무늬 거울과 무덤 변화",
      items: [
        { name: "세형 동검", note: "날씬하고 곧은 한국식 동검", img: "data/relics/sehyeong.webp", w: 99, h: 360 },
        { name: "거푸집", note: "세형 동검을 찍어 낸 돌 틀", img: "data/relics/geopujip.webp", w: 398, h: 360 },
        { name: "잔무늬 거울", note: "정교한 기하학 무늬 · 꼭지 2개", img: "data/relics/janmunui.webp", w: 360, h: 360 },
      ],
    },
  ];

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function stripHtml(g) {
    const cards = g.items
      .map(
        (it) => `
        <figure class="t2-relic">
          <span class="t2-relic-img"><img src="${it.img}" data-zoom-src="${it.img.replace(/\.webp$/, "-lg.webp")}" width="${it.w}" height="${it.h}" alt="${esc(it.name)}" decoding="async"></span>
          <figcaption><b>${esc(it.name)}</b>${it.note ? `<span>${esc(it.note)}</span>` : ""}</figcaption>
        </figure>`
      )
      .join("");
    return `<div class="t2-relics" data-relics="${esc(g.sub)}">${cards}</div>`;
  }

  function mount() {
    const subs = document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) .t2-article .t2-rich-sub');
    if (!subs.length) return;
    subs.forEach((sub) => {
      const text = sub.textContent.trim();
      const g = GROUPS.find((x) => text.startsWith(x.sub));
      if (!g) return;
      const list = sub.closest("ul, ol");
      if (!list || (list.nextElementSibling && list.nextElementSibling.classList.contains("t2-relics"))) return;
      list.insertAdjacentHTML("afterend", stripHtml(g));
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
