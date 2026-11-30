/**
 * 기출 문제 사진 위 단서 표시 (E안: 옅은 형광펜 + 번호 핀 + 아래 설명)
 * - 데이터: data/annotations/index.js (문제번호 → 파일), data/annotations/ann-XX.js
 * - window.KHPT_Ann.render(host, { qid, src, alt, keywords, mode }) 로 그립니다.
 *   keywords: 배지 핵심어 묶음 [[단어,...],...] — 관련 단서만 골라 보여 줄 때 사용
 *   mode: "rel"(관련만, 없으면 전체) | "all" | "off"
 *   rel: 배지 배정의 관련 줄 ["a","c3","s:단어"] — 있으면 해설 맨 위에 '이 주제와 관련된 곳'을 보여 주고 사진에서도 진하게
 */
(() => {
  "use strict";

  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CIRCLED = ["", "①", "②", "③", "④", "⑤"];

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

  async function load(qid) {
    try {
      await loadScript("data/annotations/index.js", () => !!window.__KHPT_ANN_INDEX__);
    } catch (_) {
      return null;
    }
    const file = window.__KHPT_ANN_INDEX__[qid];
    if (!file) return null;
    try {
      await loadScript(`data/annotations/ann-${file}.js`, () => !!(window.__KHPT_ANN__ && window.__KHPT_ANN__[qid]));
    } catch (_) {
      return null;
    }
    return window.__KHPT_ANN__[qid] || null;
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

  function render(host, opts) {
    const ann = opts.ann;
    const marks = pickMarks(ann, opts.keywords, opts.mode, subjectOf(opts.title));
    const rel = relOf(marks, marks.length ? opts.rel : null);
    const w = (ann && ann.w) || opts.w || 814;
    const h = (ann && ann.h) || opts.h || 1000;
    const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;

    const layer = marks
      .map((m, k) => {
        if (!m.r || !m.r.length) return "";
        const isRel = rel.idx.has(k) ? " is-rel" : "";
        const hl = m.r
          .map(
            ([x, y, rw, rh]) =>
              `<span class="ann-hl${m.ans ? " is-ans" : ""}${isRel}" style="left:${pct(x - 3, w)};top:${pct(y - 3, h)};width:${pct(rw + 6, w)};height:${pct(rh + 6, h)}"></span>`
          )
          .join("");
        const [x, y, , rh] = m.r[0];
        const p = m.p || ["l", x - 4, y + rh / 2];
        const pin = `<span class="ann-pin is-${p[0]}${m.ans ? " is-ans" : ""}${isRel}" style="left:${pct(p[1], w)};top:${pct(p[2], h)}">${k + 1}</span>`;
        return hl + pin;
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
    const stimRows = marks.map((m, k) => (m.at === "s" ? row(m, k) : "")).join("");
    const choiceRows = marks.map((m, k) => (m.at !== "s" ? row(m, k) : "")).join("");

    // 이 주제와 관련된 곳 (배지에서 열었을 때만)
    const relRows =
      [...rel.idx].sort((a, b) => a - b).map((k) => row(marks[k], k, true)).join("") +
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
            <div class="ann-layer" aria-hidden="true">${ansBox}${layer}</div>
          </div>
        </div>
        ${legend}
      </div>`;
    const box = host.querySelector(".ann-box");
    const fig = host.querySelector(".ann-fig");
    const doFit = () => fit(box, fig, w, h);
    doFit();
    requestAnimationFrame(doFit);
    if (host._annRO) host._annRO.disconnect();
    if (window.ResizeObserver) {
      host._annRO = new ResizeObserver(doFit);
      host._annRO.observe(box);
    }
    return marks.length;
  }

  window.KHPT_Ann = { load, render, pickMarks, subjectOf };
})();
