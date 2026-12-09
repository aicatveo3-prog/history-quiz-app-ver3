/**
 * 이론정리 본문 글자 크기 조절 슬라이더
 * - 본문(.t2-article) 오른쪽 위에 붙어서 스크롤을 내려도 따라다닙니다. 목차 위로는 올라가지 않습니다.
 * - 85% ~ 140% (5% 단위), 이 브라우저에 저장됩니다.
 * - theory.js와 분리된 파일이라 이론정리 화면이 다시 그려질 때마다 자동으로 다시 붙습니다.
 */
(() => {
  "use strict";

  const KEY = "khpt_t2v2_font_scale";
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
      const next = `${pct}%`;
      if (val.textContent !== next) val.textContent = next;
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
    const page = document.querySelector('.t2-page[data-theory-ver="2"]');
    const article = page && page.querySelector(".t2-article");
    if (!article) return;
    if (article.firstElementChild && article.firstElementChild.classList.contains("t2-fontbar-wrap")) return;
    const old = page.querySelector(".t2-fontbar-wrap");
    if (old) old.remove();
    root.style.setProperty("--t2-user-fz", String(pct / 100));
    article.prepend(build());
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

  // ---------- 사료 원문 창(.t2-src-pop) 폭 넓히기 ----------
  // theory.js가 폭 410px로 자리를 잡으면, 같은 가운데를 기준으로 더 넓게 다시 맞춤
  const POP_W = 540;
  let lastY = 0;
  document.addEventListener("pointermove", (e) => (lastY = e.clientY), { passive: true });
  document.addEventListener("pointerdown", (e) => (lastY = e.clientY), { passive: true });

  function widenPop(pop) {
    if (pop.hidden || pop.classList.contains("is-sheet")) return;
    const oldW = parseFloat(pop.style.width);
    const W = Math.min(POP_W, window.innerWidth - 24);
    if (!oldW || oldW >= W) return; // 이미 넓힘(또는 화면이 좁음)
    const oldL = parseFloat(pop.style.left) || 0;
    const oldT = parseFloat(pop.style.top) || 0;
    const oldH = pop.offsetHeight;
    const above = oldT + oldH <= lastY; // 창이 사료 단어 위쪽에 떠 있었는지
    const center = oldL + oldW / 2;
    const left = Math.max(12, Math.min(window.innerWidth - W - 12, center - W / 2));
    pop.style.width = `${W}px`;
    pop.style.left = `${Math.round(left)}px`;
    if (above) pop.style.top = `${Math.round(Math.max(12, oldT + (oldH - pop.offsetHeight)))}px`;
  }

  const popWatch = new MutationObserver((list) => list.forEach((m) => widenPop(m.target)));
  const findPop = () => {
    const pop = document.querySelector('.t2-src-pop[data-theory-ver="2"]');
    if (pop && !pop.dataset.wide) {
      pop.dataset.wide = "1";
      popWatch.observe(pop, { attributes: true, attributeFilter: ["style", "hidden", "class"] });
      widenPop(pop);
    }
    return !!pop;
  };
  if (!findPop()) {
    const bodyWatch = new MutationObserver(() => findPop() && bodyWatch.disconnect());
    const startBody = () => bodyWatch.observe(document.body, { childList: true });
    if (document.body) startBody();
    else document.addEventListener("DOMContentLoaded", startBody);
  }

  if (document.documentElement.dataset.theoryVer === "2") apply(false);

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mount).observe(app, { childList: true, subtree: true });
    mount();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
