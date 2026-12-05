/**
 * 기출 문제 사진 위 단서 표시 (E안: 옅은 형광펜 + 번호 핀 + 아래 설명)
 * - 데이터: data/annotations/index.js (문제번호 → 파일), data/annotations/ann-XX.js
 * - window.KHPT_Ann.render(host, { qid, src, alt, keywords, mode }) 로 그립니다.
 *   inline: true 이고 data/annotations/layout.js 에 위치가 있는 문제는 해설 칸 없이 '사진 벌려 끼우기'로 그림
 *   (선지 위에 지문 단서, 선지 오른쪽에 선지 해설. 그림 선지는 그림 아래에 해설. 좁은 화면은 원래 방식)
 *   keywords: 배지 핵심어 묶음 [[단어,...],...] — 관련 단서만 골라 보여 줄 때 사용
 *   mode: "rel"(관련만, 없으면 전체) | "all" | "off"
 *   rel: 배지 배정의 관련 줄 ["a","c3","s:단어"] — 있으면 해설 맨 위에 '이 주제와 관련된 곳'을 보여 주고 사진에서도 진하게
 *   lineHl: true 면 관련 선지는 해설 낱말 대신 핵심 구절을 파랗게 (ann.cp, 정해 둔 구절이 없으면 문장 전체 ann.cl)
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
    const ann = window.__KHPT_ANN__[qid];
    if (!ann) return null;
    try {
      await loadScript(`data/annotations/layout.js${FRESH}`, () => !!window.__KHPT_ANN_LAYOUT__);
    } catch (_) {}
    const lay = (window.__KHPT_ANN_LAYOUT__ || {})[qid];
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

  // 핵심 구절을 칠할 관련 선지 → { c3: 사각형 목록 }
  function lineRects(opts) {
    const ann = opts.ann;
    const out = {};
    if (!opts.lineHl || opts.mode === "off" || !ann || !ann.cl) return out;
    const all = { ...ann.cl, ...ann.cp };
    (opts.rel || []).forEach((at) => {
      if (/^c\d$/.test(at) && all[at] && all[at].length) out[at] = all[at];
    });
    return out;
  }
  // 그 표시의 형광펜 사각형 (핵심 구절을 칠하는 선지의 해설 낱말은 겹쳐 칠하지 않음)
  const marksRects = (m, rel) => (rel.lines[m.at] || (quiet(m) && !rel.isRel(m)) ? [] : m.r || []);

  // ================= 사진 벌려 끼우기 =================
  const REF_W = 814; // 해설 글자 크기(21px)의 기준이 되는 사진 폭
  const MAX_K = 1.5;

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
      marks.forEach((m) =>
        marksRects(m, { lines: rel.lines, isRel }).forEach(([x, y, rw, rh]) => {
          if (inside(y + rh / 2)) over += rect(`ann-hl${m.ans ? " is-ans" : ""}${isRel(m) ? " is-rel" : ""}`, x, y - 3, rw, rh + 6); // 좌우 끝은 데이터가 글자 틈에 맞춰 둠
        })
      );
      Object.values(rel.lines)
        .flat()
        .forEach(([x, y, rw, rh]) => {
          if (inside(y + rh / 2)) over += rect("ann-hl is-rel", x, y - 3, rw, rh + 6);
        });
      // 그림 선지: 정답은 초록, 누른 버튼과 관련된 그림은 파란 테두리
      Object.entries(lay.cells || {}).forEach(([c, [, , x0, y0c, x1, y1c]]) => {
        const mine = marks.filter((m) => m.at === c);
        const cls = mine.some(isRel) ? " is-rel" : mine.some((m) => m.ans) ? " is-ans" : "";
        if (cls && inside((y0c + y1c) / 2)) over += rect(`ann-cell${cls}`, x0 - 5, y0c - 4, x1 - x0 + 10, y1c - y0c + 8);
      });
      const end = at && !lay.below && lay.end[at];
      if (end)
        marks
          .filter((m) => m.at === at && !quiet(m))
          .forEach((m) => {
            over += `<span class="ann-tip${tone(m)}" style="left:${pct(end[0] + 7, w)};top:${pct(end[1] - y0, sh)}">${arrow}<b>${m.ans ? "정답 · " : ""}${esc(m.note)}</b></span>`;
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

    // 폭이 좁은 화면(공통 지문 두 칸): 선지 해설을 그 선지 아래 줄에
    const under = (c) =>
      lay.below
        ? marks
            .filter((m) => m.at === c && !quiet(m))
            .map((m) => `<div class="ann-under"><span class="ann-tip${tone(m)}">${arrow}<b>${m.ans ? "정답 · " : ""}${esc(m.note)}</b></span></div>`)
            .join("")
        : "";

    const cuts = lay.cut;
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

    // 선지 해설은 항상 문장 오른쪽에. 긴 해설은 사진 밖 오른쪽 여백으로 나감
    const tips = [...sheet.querySelectorAll(".ann-tip")];
    const doFit = () => {
      const bw = scroller.clientWidth;
      const bh = scroller.clientHeight;
      if (!bw || !bh) return;
      sheet.style.left = "0px";
      sheet.style.width = `${REF_W}px`;
      // 기준 폭에서 해설이 사진 오른쪽으로 얼마나 나가는지 (모두 사진 폭에 비례)
      const right = sheet.getBoundingClientRect().right;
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
    const over = marks
      .flatMap((m, k) =>
        (quiet(m) && !rel.idx.has(k) ? [] : m.pr || []).map(
          ([x, y, w, h]) =>
            `<span class="ann-hl${rel.idx.has(k) ? " is-rel" : ""}" style="left:${pct(x, sh.w)};top:${pct(y - 3, sh.h)};width:${pct(w, sh.w)};height:${pct(h + 6, sh.h)}"></span>`
        )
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
    rel.lines = marks.length ? lineRects(opts) : {};
    const wide = window.matchMedia("(min-width: 721px)").matches;
    if (opts.inline && ann && ann.lay && wide) {
      if (ann.lay.shared) return renderShared(host, opts, marks, rel); // 해설을 꺼도 두 칸 유지
      if (marks.length) return (opts.compact ? renderCompact : renderInline)(host, opts, marks, rel);
    }
    const w = (ann && ann.w) || opts.w || 814;
    const h = (ann && ann.h) || opts.h || 1000;
    const pct = (v, t) => `${((v / t) * 100).toFixed(3)}%`;

    const lineHtml = Object.values(rel.lines)
      .flat()
      .map(([x, y, rw, rh]) => `<span class="ann-hl is-rel" style="left:${pct(x, w)};top:${pct(y - 3, h)};width:${pct(rw, w)};height:${pct(rh + 6, h)}"></span>`)
      .join("");
    const layer = marks
      .map((m, k) => {
        if (!m.r || !m.r.length || (quiet(m) && !rel.idx.has(k))) return "";
        const isRel = rel.idx.has(k) ? " is-rel" : "";
        const hl = (rel.lines[m.at] ? [] : m.r)
          .map(
            ([x, y, rw, rh]) =>
              `<span class="ann-hl${m.ans ? " is-ans" : ""}${isRel}" style="left:${pct(x, w)};top:${pct(y - 3, h)};width:${pct(rw, w)};height:${pct(rh + 6, h)}"></span>`
          )
          .join("");
        const [x, y, , rh] = m.r[0];
        const p = m.p || ["l", x - 4, y + rh / 2];
        const pin = `<span class="ann-pin is-${p[0]}${m.ans ? " is-ans" : ""}${isRel}" style="left:${pct(p[1], w)};top:${pct(p[2], h)}">${k + 1}</span>`;
        return quiet(m) ? hl : hl + pin;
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

  window.KHPT_Ann = { load, render, pickMarks, subjectOf };
})();
