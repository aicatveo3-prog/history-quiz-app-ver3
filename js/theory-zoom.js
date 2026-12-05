/**
 * 이론정리 화면의 모든 유물·사진 이미지를 누르면 크게 보기
 * - 기존 확대 창(#lightbox)을 그대로 씁니다.
 * - 이미 확대가 되는 사진([data-t2-zoom], theory.js가 처리)은 건너뜁니다.
 * - data-zoom-src가 있으면 그 큰 사진을, 없으면 지금 보이는 사진을 엽니다.
 * - 작은 사진도 화면에 잘 보이도록 확대 창 안에서 키워서 보여 줍니다.
 * - theory.js와 분리된 파일입니다.
 */
(() => {
  "use strict";

  const SKIP = "[data-t2-zoom], a, button, label, .t2-sm-svg, dialog";
  let ours = false; // 확대 창을 이 파일이 열었는지

  const zoomable = (img) =>
    img instanceof HTMLImageElement && img.closest('.t2-page:not([data-theory-ver="2"])') && !img.closest(SKIP);

  function captionOf(img) {
    const fig = img.closest("figure, .t2-art, .t2-cmp, .t2-sm-row");
    let named = null;
    if (fig) {
      for (const sel of [".t2-art-name", ".t2-cmp-top b", "figcaption b", "figcaption", ":scope > b"]) {
        named = fig.querySelector(sel);
        if (named && named.textContent.trim()) break;
      }
    }
    const text = (named && named.textContent.trim()) || img.alt || "";
    return text.replace(/\s+/g, " ");
  }

  function open(img) {
    const dlg = document.getElementById("lightbox");
    const big = document.getElementById("lightbox-img");
    const cap = document.getElementById("lightbox-caption");
    if (!dlg || !big) return;
    ours = true;
    dlg.classList.add("is-t2-zoom");
    big.removeAttribute("style");
    big.alt = img.alt || "";
    big.onload = () => {
      big.onload = null;
      if (!dlg.classList.contains("is-t2-zoom")) return;
      // 작은 사진은 화면 높이의 70%까지(원래 크기의 최대 3배) 키워서 보여 줌
      const maxH = Math.round(window.innerHeight * 0.7);
      const h = big.naturalHeight;
      if (h && h < maxH) big.style.height = `${Math.min(maxH, h * 3)}px`;
    };
    big.src = img.dataset.zoomSrc || img.currentSrc || img.src;
    if (cap) cap.textContent = captionOf(img);
    if (!dlg.open) dlg.showModal();
  }

  document.addEventListener("click", (e) => {
    const img = e.target.closest && e.target.closest("img");
    if (!img || !zoomable(img)) return;
    e.preventDefault();
    open(img);
  });

  // 키보드: 사진에 Tab으로 가서 Enter / Space
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const img = e.target;
    if (!zoomable(img)) return;
    e.preventDefault();
    open(img);
  });

  // 다른 곳(기출 문제 등)에서 확대 창을 열 때는 원래 모습으로:
  // 창이 열릴 때마다 이 파일이 연 것인지 확인해 표시를 정리
  const dlg = document.getElementById("lightbox");
  if (dlg) {
    new MutationObserver(() => {
      if (document.documentElement.dataset.theoryVer === "2") return;
      if (dlg.open) {
        dlg.classList.toggle("is-t2-zoom", ours);
        if (!ours) document.getElementById("lightbox-img")?.removeAttribute("style");
      }
      ours = false;
    }).observe(dlg, { attributes: true, attributeFilter: ["open"] });
  }

  function mark() {
    document.querySelectorAll('.t2-page:not([data-theory-ver="2"]) img:not([data-zoomable])').forEach((img) => {
      if (!zoomable(img)) return;
      img.dataset.zoomable = "";
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", `${captionOf(img) || "사진"} 크게 보기`);
      img.title = "클릭해서 크게 보기";
    });
  }

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mark).observe(app, { childList: true, subtree: true });
    mark();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
