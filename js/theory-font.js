/**
 * 이론정리 본문 글자 크기 조절 슬라이더
 * - 이론정리 화면(.t2-page) 오른쪽 위에 붙어서 스크롤을 내려도 따라다닙니다.
 * - 85% ~ 140% (5% 단위), 이 브라우저에 저장됩니다.
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const KEY = "khpt_t2_font_scale";
  const MIN = 85;
  const MAX = 140;
  const STEP = 5;
  const DEF = 100;
  const root = document.documentElement;

  let pct = DEF;
  try {
    const saved = parseInt(localStorage.getItem(KEY), 10);
    if (saved >= MIN && saved <= MAX) pct = saved;
  } catch (_) {}

  const clamp = (v) => Math.min(MAX, Math.max(MIN, Math.round(v / STEP) * STEP));

  function apply(save) {
    root.style.setProperty("--t2-user-fz", String(pct / 100));
    document.querySelectorAll(".t2-fontbar").forEach(sync);
    if (save) {
      try {
        if (pct === DEF) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, String(pct));
      } catch (_) {}
    }
  }

  function sync(bar) {
    const range = bar.querySelector(".t2-fz-range");
    const val = bar.querySelector(".t2-fz-val");
    if (range && Number(range.value) !== pct) range.value = String(pct);
    if (range) {
      range.style.setProperty("--fz-p", `${((pct - MIN) / (MAX - MIN)) * 100}%`);
      range.setAttribute("aria-valuetext", `${pct}%`);
    }
    if (val) {
      val.textContent = `${pct}%`;
      val.classList.toggle("is-default", pct === DEF);
    }
    bar.querySelector('[data-fz="down"]').disabled = pct <= MIN;
    bar.querySelector('[data-fz="up"]').disabled = pct >= MAX;
  }

  function build() {
    const wrap = document.createElement("div");
    wrap.className = "t2-fontbar-wrap";
    wrap.innerHTML = `
      <div class="t2-fontbar" role="group" aria-label="본문 글자 크기">
        <span class="t2-fz-peek" aria-hidden="true">가</span>
        <span class="t2-fz-ext">
          <button type="button" class="t2-fz-btn is-small" data-fz="down" aria-label="글자 작게" title="글자 작게">가</button>
          <input type="range" class="t2-fz-range" min="${MIN}" max="${MAX}" step="${STEP}" value="${pct}" aria-label="본문 글자 크기">
          <button type="button" class="t2-fz-btn is-big" data-fz="up" aria-label="글자 크게" title="글자 크게">가</button>
        </span>
        <button type="button" class="t2-fz-val num" data-fz="reset" title="기본 크기(100%)로 되돌리기" aria-label="기본 글자 크기로 되돌리기"></button>
      </div>`;
    const bar = wrap.firstElementChild;

    // 평소엔 '가 100%' 알약으로 접혀 있고, 마우스를 올리면(CSS :hover) 펼쳐짐.
    // 터치: 첫 탭은 펼치기만 하고, 바깥을 탭하면 접힘. 슬라이더를 끄는 동안은 접히지 않음.
    let openedAt = 0;
    bar.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" && !bar.classList.contains("is-open")) {
        bar.classList.add("is-open");
        openedAt = Date.now();
      }
      if (e.target.classList.contains("t2-fz-range")) bar.classList.add("is-drag");
    });

    bar.addEventListener("input", (e) => {
      if (!e.target.classList.contains("t2-fz-range")) return;
      pct = clamp(Number(e.target.value));
      apply(true);
    });
    bar.addEventListener("click", (e) => {
      if (Date.now() - openedAt < 600) return; // 터치로 펼친 바로 그 탭은 무시
      const b = e.target.closest("[data-fz]");
      if (!b) return;
      const act = b.dataset.fz;
      pct = act === "reset" ? DEF : clamp(pct + (act === "up" ? STEP : -STEP));
      apply(true);
    });
    sync(bar);
    return wrap;
  }

  function mount() {
    const page = document.querySelector(".t2-page");
    if (!page || !page.querySelector(".t2-article")) return;
    if (page.firstElementChild && page.firstElementChild.classList.contains("t2-fontbar-wrap")) return;
    const old = page.querySelector(".t2-fontbar-wrap");
    if (old) old.remove();
    page.prepend(build());
  }

  // 끄는 중 표시 해제 · 바깥을 누르면 접기
  const endDrag = () => document.querySelectorAll(".t2-fontbar.is-drag").forEach((b) => b.classList.remove("is-drag"));
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  document.addEventListener("pointerdown", (e) => {
    document.querySelectorAll(".t2-fontbar.is-open").forEach((b) => {
      if (!b.contains(e.target)) b.classList.remove("is-open");
    });
  });

  apply(false);

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
