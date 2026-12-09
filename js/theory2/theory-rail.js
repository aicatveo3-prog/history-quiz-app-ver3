/* 우측 고정 세로 연표/핵심 노트 — 범용 엔진 (window.__KHPT_THEORY_RAIL__ 기반) */
(() => {
  "use strict";

  const STORAGE_COLLAPSED = "khpt_t2_rail_collapsed";
  const STORAGE_DENSITY = "khpt_t2_rail_density"; // "full" (기본) | "compact"
  const STORAGE_WIDTH = "khpt_t2_rail_width";
  let carryEraTop = null; // 단원 전체 연표에서 다른 소단원으로 이동할 때 보던 위치 — 새 화면에서 같은 탭·같은 위치로 다시 엶
  let pendingJump = null; // { topic, q } — 소단원 이동 후 본문의 해당 위치로 스크롤
  const DEFAULT_WIDTH = 416;
  const MIN_WIDTH = 290;
  const MAX_WIDTH_ABS = 740;

  const ERA_SHORT_FALLBACK = {
    "01": "선사·고조선",
    "02": "삼국·가야",
    "03": "남북국",
    "04": "고려",
    "05": "조선 전기",
    "06": "조선 후기",
    "07": "개항기",
    "08": "일제",
    "09": "현대사",
    "10": "통합·지역",
  };

  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const formatStory = (html) =>
    String(html || "").replace(/→/g, `<span class="t2-arr" aria-hidden="true">→</span>`);

  function getCurrentTopicId() {
    const m = (location.hash || "").match(/theory2?\/(\d{2}-\d+)/);
    return m ? m[1] : "";
  }

  function norm(s) {
    return String(s || "").replace(/[\s()]/g, "");
  }

  function findDefEl(article, matchText) {
    const target = norm(matchText);
    if (!target) return null;
    for (const el of article.querySelectorAll(".t2-def")) {
      const term = el.querySelector(".t2-def-term")?.textContent || "";
      const sub = el.querySelector(".t2-def-sub")?.textContent || "";
      if (norm(term + sub).includes(target)) return el;
    }
    return null;
  }

  /* 연표 항목의 q(본문 문구)에 해당하는 가장 좁은 본문 요소: 글머리 제목 → 카드 제목 → 표의 줄 → 글머리·카드 내용 */
  const normQ = (s) => String(s || "").replace(/[\s()『』「」·]/g, "");
  function findAnchorEl(article, q) {
    const target = normQ(q);
    if (!article || !target) return null;
    const passes = [
      [".t2-rich-points > li", (el) => el.querySelector(".t2-rich-sub")?.textContent],
      [".t2-def", (el) => el.querySelector("dt")?.textContent],
      ["table tbody tr", (el) => el.textContent],
      [".t2-ag-item", (el) => el.querySelector(".t2-ag-name")?.textContent], // 작품 카드
      [".t2-rich-points > li", (el) => el.textContent],
      [".t2-def", (el) => el.textContent],
      [".t2-ctl-node", (el) => el.textContent], // 함정 도표의 한 칸 (위에서 못 찾을 때만)
    ];
    for (const [sel, textOf] of passes) {
      for (const el of article.querySelectorAll(sel)) {
        if (el.closest(".t2-rail, .t2-timeline")) continue;
        if (normQ(textOf(el)).includes(target)) return el;
      }
    }
    return null;
  }

  /* 본문을 el이 화면 가운데에 오도록 미끄러지듯 이동. 걸리는 시간(ms)을 돌려줌 */
  let stopGlide = () => {};
  function glideTo(el) {
    stopGlide();
    // 늦게 뜨는 사진 때문에 위치가 밀릴 수 있어 목표를 매번 다시 계산
    const targetY = () => {
      const r = el.getBoundingClientRect();
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.max(0, Math.min(max, window.scrollY + r.top - (window.innerHeight - r.height) / 2));
    };
    const move = (top) => window.scrollTo({ top, behavior: "instant" });
    const from = window.scrollY;
    const ms = Math.round(Math.min(1100, 350 + Math.sqrt(Math.abs(targetY() - from)) * 12));
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"]; // 직접 조작하면 즉시 멈춤
    const opts = { capture: true, passive: true };
    let raf = 0;
    let t0 = 0;
    let fallback = 0;
    const stop = () => {
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
      inputs.forEach((n) => window.removeEventListener(n, stop, opts));
    };
    const step = (now) => {
      if (!el.isConnected) return stop();
      t0 = t0 || now;
      const p = Math.min(1, (now - t0) / ms);
      const k = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(2 - 2 * p, 3) / 2; // 천천히 출발 → 천천히 도착
      move(from + (targetY() - from) * k);
      if (now - t0 < ms + 350) raf = requestAnimationFrame(step);
      else stop();
    };
    inputs.forEach((n) => window.addEventListener(n, stop, opts));
    raf = requestAnimationFrame(step);
    // 화면이 그려지지 않는 상태(애니메이션 정지)면 바로 이동
    fallback = setTimeout(() => {
      if (t0) return;
      if (el.isConnected) move(targetY());
      stop();
    }, 250);
    stopGlide = stop;
    return ms;
  }

  /* instant: 다른 소단원에서 넘어온 경우 — 미끄러지지 않고 바로 이동 */
  function flashAndScroll(el, { instant = false } = {}) {
    if (!el) return 0;
    let ms = 0;
    if (instant) {
      stopGlide();
      const center = () => el.scrollIntoView({ behavior: "auto", block: "center" });
      center();
      setTimeout(() => el.isConnected && center(), 350); // 늦게 뜨는 사진 때문에 밀리면 한 번 더 맞춤
    } else {
      ms = glideTo(el);
    }
    el.classList.remove("t2-focus-flash");
    void el.offsetWidth;
    el.classList.add("t2-focus-flash");
    setTimeout(() => el.classList.remove("t2-focus-flash"), ms + 2600);
    return ms;
  }

  /* 단원 전체를 소단원 구분 없이 연도순 한 줄로 (data/rail/era-timeline-XX.json) */
  function buildChronoHtml(chrono, curTopicId) {
    const notes = (window.__KHPT_THEORY2__ && window.__KHPT_THEORY2__.notes) || {};
    const reignsHtml = chrono.reigns
      .map((rg) => {
        let lastYear = "";
        const list = rg.items || [];
        const curAt = (i) => (list[i]?.topics || []).includes(curTopicId);
        const rows = list
          .map((it, i) => {
            const topics = Array.isArray(it.topics) ? it.topics : [];
            const isCur = topics.includes(curTopicId);
            const same = !rg.wide && it.year === lastYear;
            lastYear = it.year;
            // 이어진 현재 소단원 항목은 한 상자로 묶음 (왕 구분선을 넘지는 않음)
            const first = isCur && !curAt(i - 1);
            const last = isCur && !curAt(i + 1);
            const cls = `t2-chrono-item${isCur ? " is-cur" : ""}${first ? " is-first" : ""}${last ? " is-last" : ""}${same ? " is-same" : ""}`;
            const tag = first ? `<span class="t2-chrono-tag num" aria-hidden="true">${esc(curTopicId)}</span>` : "";
            const inner = `
              <span class="t2-chrono-y num">${esc(it.year)}</span>
              <span class="t2-chrono-body">
                <span class="t2-chrono-name">${esc(it.title)}</span>
                ${it.text ? `<span class="t2-chrono-sub">${formatStory(esc(it.text))}</span>` : ""}
              </span>`;
            const at = it.at || {};
            // 지금 소단원에 설명이 있으면 그 자리로, 없으면 대표 소단원(topics[0])으로
            const to = at[curTopicId] ? curTopicId : topics[0];
            if (!to) {
              return `<li class="${cls}">${tag}<div class="t2-chrono-row">${inner}</div></li>`;
            }
            const toTitle = notes[to] ? `${to} ${notes[to].title}` : to;
            const go =
              to === curTopicId
                ? ""
                : ` data-action="select-theory" data-theory="${esc(to)}"`;
            const hint = to === curTopicId ? "본문 설명 위치로 이동" : `${toTitle}(으)로 이동`;
            return `<li class="${cls}">${tag}<button type="button" class="t2-chrono-row"${go} data-chrono-go="${esc(to)}" data-chrono-q="${esc(at[to] || "")}" title="${esc(hint)}">${inner}</button></li>`;
          })
          .join("");
        return `
          <section class="t2-chrono-reign${rg.wide ? " is-wide" : ""}">
            <div class="t2-chrono-head">
              <strong>${esc(rg.name)}</strong>
              ${rg.range ? `<span class="num">${esc(rg.range)}</span>` : ""}
            </div>
            <ol class="t2-chrono-list">${rows}</ol>
          </section>`;
      })
      .join("");
    return `
      <div class="t2-chrono is-hl">
        ${reignsHtml}
      </div>`;
  }

  /* 여러 나라가 나란히 있던 시대(03): 나라별 칸을 좌우로 놓은 시간순 연표 */
  function buildColumnsHtml(chrono, curTopicId) {
    const notes = (window.__KHPT_THEORY2__ && window.__KHPT_THEORY2__.notes) || {};
    const defs = chrono.cols || {};
    const tone = (k) => `--c:var(--col-${k})`;

    // 왕 띠: 그 해·달에 재위하던 왕 이름 (목록이 없거나 즉위 전이면 null)
    const kingAt = (k, y, m) => {
      let name = null;
      for (const [n, ky, km] of (chrono.kings || {})[k] || []) {
        if (y > ky || (y === ky && m >= km)) name = n;
      }
      return name;
    };

    // tint: 칸 색 대신 쓸 색 이름 (01의 시대 띠 구간은 시대마다 색이 다름)
    const card = (it, keys, style, hasKing, tint) => {
      const topics = Array.isArray(it.topics) ? it.topics : [];
      const own = keys.length === 1 ? (it.per || {})[keys[0]] : null;
      const title = own?.title || it.title;
      const text = own ? own.text : it.text;
      const at = it.at || {};
      const to = at[curTopicId] ? curTopicId : topics[0];
      const go = to === curTopicId ? "" : ` data-action="select-theory" data-theory="${esc(to)}"`;
      const toTitle = notes[to] ? `${to} ${notes[to].title}` : to;
      const hint = to === curTopicId ? "본문 설명 위치로 이동" : `${toTitle}(으)로 이동`;
      const two = keys.length > 1 ? `;--c2:var(--col-${tint || keys[keys.length - 1]})` : "";
      const cls = `t2-col-card${keys.length > 1 ? " is-span" : ""}${topics.includes(curTopicId) ? " is-cur" : ""}${hasKing ? " has-king" : ""}`;
      return `<button type="button" class="${cls}" style="${style};${tone(tint || keys[0])}${two}"${go} data-chrono-go="${esc(to)}" data-chrono-q="${esc(at[to] || "")}" title="${esc(hint)}" aria-label="${esc(`${it.year === "-" ? "" : it.year + " "}${keys.map((k) => defs[k]?.name).join("·")} ${title}. ${text || ""}`)}">
        <span class="t2-col-title">${esc(title)}</span>${text ? `<span class="t2-col-sub">${formatStory(esc(text))}</span>` : ""}
      </button>`;
    };

    const sections = chrono.reigns
      .map((rg) => {
        const cols = rg.cols || [];
        const labels = rg.labels || {};
        const names = cols
          .map((k) => `<span class="t2-col-name" style="${tone(k)}">${esc(labels[k] || defs[k]?.name || k)}</span>`)
          .join("");
        let body;
        if (rg.wide) {
          // 시기가 넓은 항목은 줄을 맞추지 않고 칸마다 차곡차곡
          body = `<div class="t2-col-stacks">${cols
            .map(
              (k) =>
                `<div class="t2-col-stack">${(rg.items || [])
                  .filter((it) => it.col.includes(k))
                  .map((it) => card(it, [k], "grid-column:auto"))
                  .join("")}</div>`
            )
            .join("")}</div>`;
        } else if (rg.table) {
          // 비교표 (01 여러 나라): year가 같은 항목이 한 줄, 칸 = 나라
          const lines = new Map();
          for (const it of rg.items || []) {
            if (!lines.has(it.year)) lines.set(it.year, []);
            lines.get(it.year).push(it);
          }
          body = [...lines]
            .map(
              ([label, list]) =>
                `<div class="t2-col-row"><span class="t2-col-y">${esc(label)}</span>${list
                  .map((it) => card(it, [it.col[0]], `grid-column:${cols.indexOf(it.col[0]) + 2}`))
                  .join("")}</div>`
            )
            .join("");
        } else if (rg.band) {
          // 시대 띠 (01 선사·고조선): 연도 | 띠 | 칸. row가 같은 항목은 한 줄
          const lines = [];
          for (const it of rg.items || []) {
            const prev = lines[lines.length - 1];
            if (it.row != null && prev && prev[0].row === it.row) prev.push(it);
            else lines.push([it]);
          }
          let lastBand = "";
          let lastYear = "";
          body = lines
            .map((list) => {
              const { band, year } = list[0];
              const name = (chrono.bands || {})[band] || "";
              const start = band !== lastBand;
              const same = year === lastYear;
              lastBand = band;
              lastYear = year;
              const lanes = cols
                .map((k, i) => `<i class="t2-col-lane" style="grid-column:${i + 3};${tone(band)}" aria-hidden="true"></i>`)
                .join("");
              const strip = `<i class="t2-col-king${start ? " is-start" : ""}" style="grid-column:2;${tone(band)}">${start ? esc(name) : ""}</i>`;
              const cards = list
                .map((it) => card(it, it.col, `grid-column:${cols.indexOf(it.col[0]) + 3} / span ${it.col.length}`, false, band))
                .join("");
              return `<div class="t2-col-row${same ? " is-same" : ""}"${start ? ` style="--kn:${name.length}"` : ""}><span class="t2-col-y num">${same ? "" : esc(year)}</span>${strip}${lanes}${cards}</div>`;
            })
            .join("");
        } else {
          let lastYear = "";
          const seg = {}; // 칸별 { name, since: 이름을 보인 뒤 지난 줄 수 }
          body = (rg.items || [])
            .map((it) => {
              const y = it.y ?? parseInt(it.year, 10); // y: 연도 칸에 '3C초'처럼 쓴 항목의 정렬용 연도
              const same = it.year === lastYear;
              lastYear = it.year;
              const idx = it.col.map((k) => cols.indexOf(k)).sort((a, b) => a - b);
              const joined = idx.length > 1 && idx[idx.length - 1] - idx[0] === idx.length - 1;
              const withKing = {};
              let longest = 0; // 이 줄에 적는 왕 이름 중 가장 긴 글자 수
              const lanes = cols
                .map((k, i) => {
                  const d = defs[k] || {};
                  const alive = (!d.from || y >= d.from) && (!d.to || y <= d.to);
                  if (!alive) return "";
                  const lane = `<i class="t2-col-lane" style="grid-column:${i + 2};${tone(k)}" aria-hidden="true"></i>`;
                  const name = kingAt(k, y, it.m || 1);
                  if (name === null) return lane;
                  withKing[k] = true;
                  const start = !seg[k] || seg[k].name !== name;
                  if (start) seg[k] = { name, since: null };
                  // 두 칸에 걸친 카드에 가려지는 띠에는 이름을 쓰지 않고 다음 줄로 미룸. 긴 재위는 6줄마다 다시 씀
                  const hidden = joined && idx.indexOf(i) > 0;
                  const show = !hidden && (seg[k].since === null || seg[k].since >= 6);
                  if (show) {
                    seg[k].since = 0;
                    longest = Math.max(longest, name.length);
                  }
                  else if (seg[k].since !== null) seg[k].since += 1;
                  return `${lane}<i class="t2-col-king${start ? " is-start" : ""}" style="grid-column:${i + 2};${tone(k)}">${show ? esc(name) : ""}</i>`;
                })
                .join("");
              const cards = joined
                ? card(it, idx.map((i) => cols[i]), `grid-column:${idx[0] + 2} / span ${idx.length}`, withKing[cols[idx[0]]])
                : idx.map((i) => card(it, [cols[i]], `grid-column:${i + 2}`, withKing[cols[i]])).join("");
              return `<div class="t2-col-row${same ? " is-same" : ""}"${longest ? ` style="--kn:${longest}"` : ""}><span class="t2-col-y num">${esc(it.year)}</span>${lanes}${cards}</div>`;
            })
            .join("");
        }
        return `
          <section class="t2-col-sec${rg.wide ? " is-wide" : ""}${rg.band ? " is-band" : ""}${rg.table ? " is-table" : ""}${cols.length > 3 ? " is-many" : ""}" style="--n:${cols.length}">
            <div class="t2-col-head">
              <div class="t2-chrono-head">
                <strong>${esc(rg.name)}</strong>
                ${rg.range ? `<span class="num">${esc(rg.range)}</span>` : ""}
              </div>
              ${chrono.bands && cols.length === 1 ? "" : `<div class="t2-col-names">${names}</div>`}
            </div>
            ${body}
          </section>`;
      })
      .join("");

    return `
      <div class="t2-chrono is-columns is-hl">
        ${sections}
      </div>`;
  }

  /* 구간마다 한반도 지도를 놓는 연표 (10-1 지역사): 지도의 번호 = 사건이 일어난 순서 */
  function buildMapsHtml(chrono, curTopicId) {
    const notes = (window.__KHPT_THEORY2__ && window.__KHPT_THEORY2__.notes) || {};
    const map = chrono.map || {};
    const places = map.places || {};
    const off = new Set(map.offmap || []);
    const f1 = (n) => Math.round(n * 10) / 10;
    const reigns = chrono.reigns.filter((rg) => !rg.for || rg.for === curTopicId);

    /* 눌렀을 때 본문 위치로 가는 속성 (항목 하나 또는 비교표의 열 머리글) */
    const goOf = (at, topics) => {
      const to = at && at[curTopicId] ? curTopicId : (topics || [])[0];
      const go = to === curTopicId ? "" : ` data-action="select-theory" data-theory="${esc(to)}"`;
      const toTitle = notes[to] ? `${to} ${notes[to].title}` : to;
      const hint = to === curTopicId ? "본문 설명 위치로 이동" : `${toTitle}(으)로 이동`;
      return `${go} data-chrono-go="${esc(to)}" data-chrono-q="${esc((at && at[to]) || "")}" title="${esc(hint)}"`;
    };

    /* 지도가 없는 구간: 연도 순 목록 / 비교표 / 종류별 묶음 */
    const plainBody = (rg) => {
      const items = rg.items || [];
      if (rg.kind === "rows") {
        return `<div class="t2-mp-rows is-plain">${items
          .map((it, i) => {
            const same = i > 0 && items[i - 1].year === it.year;
            return `
              <div class="t2-mp-row is-plain">
                <span class="t2-mp-y num">${same ? "" : esc(it.year)}</span>
                <button type="button" class="t2-col-card t2-mp-card${it.dim ? " is-dim" : " is-cur"}"${goOf(it.at, it.topics)} aria-label="${esc(`${it.year} ${it.title}. ${it.text || ""}`)}">
                  <span class="t2-col-title">${esc(it.title)}</span>${it.text ? `<span class="t2-col-sub">${formatStory(esc(it.text))}</span>` : ""}
                </button>
              </div>`;
          })
          .join("")}</div>`;
      }
      if (rg.kind === "grid") {
        const cols = rg.cols || [];
        const head = cols
          .map((c) => `<button type="button" class="t2-mp-gh"${goOf({ [rg.for]: c.at }, [rg.for])}>${esc(c.name)}</button>`)
          .join("");
        const body = (rg.rows || [])
          .map((r) => {
            const cells = cols
              .map((c) => {
                const it = items.find((x) => x.gcol === c.key && x.grow === r.key);
                return it
                  ? `<button type="button" class="t2-mp-gc"${goOf(it.at, it.topics)} aria-label="${esc(`${c.name} ${r.name}: ${it.title}`)}">${esc(it.title)}</button>`
                  : `<span class="t2-mp-gc is-empty" aria-hidden="true"></span>`;
              })
              .join("");
            return `<span class="t2-mp-gk">${esc(r.name)}</span>${cells}`;
          })
          .join("");
        return `<div class="t2-mp-grid" style="--n:${cols.length}"><span></span>${head}${body}</div>`;
      }
      return (rg.groups || [])
        .map((g) => {
          const pills = items
            .filter((it) => it.group === g.key)
            .map((it) => `<button type="button" class="t2-mp-pill"${goOf(it.at, it.topics)}>${esc(it.title)}</button>`)
            .join("");
          return `<div class="t2-mp-grp is-${esc(g.tone || "n")}"><div class="t2-mp-gname">${esc(g.name)}</div><div class="t2-mp-pills">${pills}</div></div>`;
        })
        .join("");
    };

    const nav = reigns
      .map((rg, i) => `<button type="button" class="t2-mp-chip${i === 0 ? " is-on" : ""}" data-mp-jump="${i}">${esc(rg.short || rg.name)}</button>`)
      .join("");

    const sections = reigns
      .map((rg, si) => {
        if (rg.kind && rg.kind !== "map") {
          return `
          <section class="t2-mp-sec" data-mp-sec="${si}">
            <div class="t2-chrono-head">
              <strong>${esc(rg.name)}</strong>
              ${rg.range ? `<span class="num">${esc(rg.range)}</span>` : ""}
            </div>
            ${plainBody(rg)}
          </section>`;
        }
        const items = rg.items || [];
        const [vx, vy, vw, vh] = map.views[rg.view];
        const pos = (city) => (off.has(city) ? [vx + vw - 6, vy + 12] : places[city]);

        // 같은 도시에 일어난 사건은 한 점에 모음 (번호가 여러 개)
        const byCity = new Map();
        items.forEach((it, i) => {
          if (!byCity.has(it.city)) byCity.set(it.city, []);
          byCity.get(it.city).push(i);
        });

        // 사건 순서대로 이은 선 (같은 점에 머무는 동안은 잇지 않음)
        let route = "";
        if (rg.numbered && rg.route !== false) {
          const seq = [];
          for (const it of items) {
            const p = pos(it.city);
            const last = seq[seq.length - 1];
            if (!last || last[0] !== p[0] || last[1] !== p[1]) seq.push(p);
          }
          if (seq.length > 1) route = `<polyline class="t2-mp-route" points="${seq.map((p) => `${f1(p[0])},${f1(p[1])}`).join(" ")}"/>`;
        }

        const pts = [...byCity]
          .map(([city, idx]) => {
            const [x, y] = pos(city);
            const first = items[idx[0]];
            const at = first.at || {};
            const to = at[curTopicId] ? curTopicId : (first.topics || [])[0];
            const cur = idx.some((i) => (items[i].topics || []).includes(curTopicId));
            const go = to === curTopicId ? "" : ` data-action="select-theory" data-theory="${esc(to)}"`;
            const label = rg.numbered ? idx.map((i) => i + 1).join("·") : "";
            const w = Math.max(11, 5.2 * label.length + 6);
            const isOff = off.has(city);
            const dot = rg.numbered
              ? `<rect class="t2-mp-badge" x="${f1(x - w / 2)}" y="${f1(y - 6)}" width="${f1(w)}" height="12" rx="6"/><text class="t2-mp-num" x="${f1(x)}" y="${f1(y + 3.2)}" text-anchor="middle">${esc(label)}</text>`
              : `<circle class="t2-mp-dot" cx="${f1(x)}" cy="${f1(y)}" r="4"/>`;
            const name = isOff
              ? `<text class="t2-mp-city" x="${f1(x - w / 2 - 3)}" y="${f1(y + 3.4)}" text-anchor="end">${esc(city)} ↗</text>`
              : `<text class="t2-mp-city" x="${f1(x + (rg.numbered ? w / 2 : 5) + 2)}" y="${f1(y + 3.4)}">${esc(city)}</text>`;
            const tip = `${city} · ${idx.map((i) => items[i].title).join(", ")}`;
            return `<g class="t2-mp-pt${cur ? " is-cur" : ""}" data-k="${si}-${esc(city)}" tabindex="0" role="button"${go} data-chrono-go="${esc(to)}" data-chrono-q="${esc(at[to] || "")}"><title>${esc(tip)}</title>${name}${dot}</g>`;
          })
          .join("");

        const svg = `
          <svg class="t2-mp-svg" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="${esc(rg.name)} 지도">
            <g class="t2-mp-land">${(map.land || []).map((d) => `<path d="${d}"/>`).join("")}</g>
            ${route}${pts}
          </svg>`;

        const rows = items
          .map((it, i) => {
            const at = it.at || {};
            const to = at[curTopicId] ? curTopicId : (it.topics || [])[0];
            const go = to === curTopicId ? "" : ` data-action="select-theory" data-theory="${esc(to)}"`;
            const toTitle = notes[to] ? `${to} ${notes[to].title}` : to;
            const hint = to === curTopicId ? "본문 설명 위치로 이동" : `${toTitle}(으)로 이동`;
            const cur = (it.topics || []).includes(curTopicId);
            return `
              <div class="t2-mp-row${rg.list ? " is-list" : ""}" data-k="${si}-${esc(it.city)}">
                <span class="t2-mp-n num">${rg.numbered ? i + 1 : ""}</span>
                <span class="t2-mp-y num">${rg.list ? "" : esc(it.year)}</span>
                <button type="button" class="t2-col-card t2-mp-card${cur ? " is-cur" : ""}"${go} data-chrono-go="${esc(to)}" data-chrono-q="${esc(at[to] || "")}" title="${esc(hint)}" aria-label="${esc(`${rg.list ? "" : it.year + " "}${it.city} ${it.title}. ${it.text || ""}`)}">
                  <span class="t2-col-title">${rg.list ? "" : `<span class="t2-mp-tag">${esc(it.city)}</span>`}${esc(it.title)}</span>${it.text ? `<span class="t2-col-sub">${formatStory(esc(it.text))}</span>` : ""}
                </button>
              </div>`;
          })
          .join("");

        return `
          <section class="t2-mp-sec" data-mp-sec="${si}">
            <div class="t2-chrono-head">
              <strong>${esc(rg.name)}</strong>
              ${rg.range ? `<span class="num">${esc(rg.range)}</span>` : ""}
            </div>
            <div class="t2-mp-map">${svg}</div>
            <div class="t2-mp-rows">${rows}</div>
          </section>`;
      })
      .join("");

    return `
      <div class="t2-chrono is-maps is-hl">
        <div class="t2-mp-nav" role="group" aria-label="지도 바로가기">${nav}</div>
        ${sections}
      </div>`;
  }

  function buildEraHtml(curTopicId) {
    const railDb = window.__KHPT_THEORY_RAIL__;
    const chrono =
      railDb && railDb.eraTimelines ? railDb.eraTimelines[curTopicId.slice(0, 2)] : null;
    if (chrono && Array.isArray(chrono.reigns) && chrono.reigns.length) {
      if (!chrono.only || chrono.only.includes(curTopicId)) {
        const build = { columns: buildColumnsHtml, maps: buildMapsHtml }[chrono.layout] || buildChronoHtml;
        return build(chrono, curTopicId);
      }
    }
    const db = window.__KHPT_THEORY2__;
    if (!db || !db.notes) return "";
    const eraPrefix = curTopicId.slice(0, 3);
    const keys = Object.keys(db.notes)
      .filter((k) => k.startsWith(eraPrefix))
      .sort();

    return keys
      .map((tid) => {
        const note = db.notes[tid];
        const isCur = tid === curTopicId;
        const tl = (note.tldr && note.tldr.timeline) || [];
        return `
          <div class="t2-era-group ${isCur ? "is-cur" : ""}">
            <button type="button" class="t2-era-head" data-action="select-theory" data-theory="${esc(tid)}">
              <strong><span class="num">${esc(tid)}</span> ${esc(note.title)}</strong>
              ${isCur ? `<span class="t2-era-tag">현재</span>` : ""}
            </button>
            <ul class="t2-era-list">
              ${tl.map((it) => `<li><b>${esc(it.label)}</b> — ${esc(it.text)}</li>`).join("")}
            </ul>
          </div>`;
      })
      .join("");
  }

  let scrollHandler = null;
  let resizeHandler = null;
  function cleanupListeners() {
    if (scrollHandler) {
      window.removeEventListener("scroll", scrollHandler);
      scrollHandler = null;
    }
    if (resizeHandler) {
      window.removeEventListener("resize", resizeHandler);
      resizeHandler = null;
    }
  }

  function mountRail() {
    const page = document.querySelector('.t2-page[data-theory-ver="2"]');
    if (!page) {
      cleanupListeners();
      return;
    }

    const topicId = getCurrentTopicId();
    const railDb = window.__KHPT_THEORY_RAIL__;
    const topicData = railDb && railDb.topics ? railDb.topics[topicId] : null;
    if (!topicData || !Array.isArray(topicData.groups) || !topicData.groups.length) {
      cleanupListeners();
      return;
    }

    const existing = page.querySelector(".t2-rail");
    if (existing && existing.dataset.railTopic === topicId) return;

    const article = page.querySelector(".t2-article");
    if (!article) return;

    const split = document.createElement("div");
    split.className = "t2-split";
    article.parentNode.insertBefore(split, article);
    split.appendChild(article);

    const flat = [];
    const groups = topicData.groups.map((g) => ({
      ...g,
      items: g.items.map((it) => {
        const idx = flat.length;
        const defEl = findDefEl(article, it.match);
        if (defEl && !defEl.id) defEl.id = `t2-rail-def-${idx}`;
        const entry = { ...it, idx, defEl };
        flat.push(entry);
        return entry;
      }),
    }));

    const eraId = topicData.eraId || topicId.slice(0, 2);
    const eraShort =
      topicData.eraShort ||
      (railDb.eras && railDb.eras[eraId]) ||
      ERA_SHORT_FALLBACK[eraId] ||
      "시대";
    const railTitle =
      topicData.title || (topicData.kind === "summary" ? "핵심 노트" : "연표 노트");
    const legend = Array.isArray(topicData.legend) ? topicData.legend : [];
    const initDensity = localStorage.getItem(STORAGE_DENSITY) === "compact" ? "compact" : "full";

    const rail = document.createElement("aside");
    rail.className = `t2-rail${initDensity === "compact" ? " is-compact" : ""}`;
    rail.dataset.railTopic = topicId;
    rail.dataset.railKind = topicData.kind || "timeline";
    rail.setAttribute("aria-label", `단원 ${railTitle}`);
    rail.innerHTML = `
      <div class="t2-rail-resizer" role="separator" aria-orientation="vertical" aria-label="패널 너비 조절" tabindex="0" title="좌우로 드래그해 너비 조절 (더블클릭 시 기본 너비)"></div>
      <div class="t2-rail-head">
        <div class="t2-rail-top">
          <div class="t2-rail-title">
            <span>${esc(railTitle)}</span>
            <span class="t2-rail-badge num">${esc(topicId)}</span>
          </div>
          <div class="t2-rail-tools">
            <div class="t2-rail-density" role="group" aria-label="보기 밀도">
              <button type="button" class="t2-rail-dens ${initDensity === "full" ? "is-active" : ""}" data-rail-density="full" aria-pressed="${initDensity === "full"}">자세히</button>
              <button type="button" class="t2-rail-dens ${initDensity === "compact" ? "is-active" : ""}" data-rail-density="compact" aria-pressed="${initDensity === "compact"}">1줄</button>
            </div>
            <button type="button" class="t2-rail-collapse" data-rail-act="collapse" title="패널 접기">접기 ⟩</button>
          </div>
        </div>
        <div class="t2-rail-tabs" role="tablist" aria-label="보기 범위">
          <button type="button" class="t2-rail-tab is-active" role="tab" aria-selected="true" data-rail-mode="topic">이 단원</button>
          <button type="button" class="t2-rail-tab" role="tab" aria-selected="false" data-rail-mode="era">${esc(eraId)} ${esc(eraShort)}</button>
        </div>
      </div>
      <div class="t2-rail-body" data-rail-pane="topic">
        ${groups
          .map(
            (g) => `
          <div class="t2-yg">
            <div class="t2-yg-head">
              <span class="t2-yg-year num">${esc(g.year)}</span>
              <span class="t2-yg-line" aria-hidden="true"></span>
              ${g.tag ? `<span class="t2-yg-tag">${esc(g.tag)}</span>` : ""}
            </div>
            <ol class="t2-vtl">
              ${g.items
                .map(
                  (it) => `
                    <li class="t2-vtl-item is-sec-${esc(it.sec)}" data-rail-idx="${it.idx}">
                      <div class="t2-vtl-row" role="button" tabindex="0" data-rail-jump="${it.idx}">
                        <span class="t2-vtl-m num" data-m-short="${esc(it.month)}" data-m-full="${esc(it.fullDate)}">${esc(it.month)}</span>
                        <div class="t2-vtl-name">${esc(it.title)}</div>
                        <ul class="t2-vtl-story">
                          ${it.story.map((line) => `<li>${formatStory(line)}</li>`).join("")}
                        </ul>
                      </div>
                    </li>`
                )
                .join("")}
            </ol>
          </div>`
          )
          .join("")}
      </div>
      <div class="t2-rail-body" data-rail-pane="era" hidden>
        ${buildEraHtml(topicId)}
      </div>
      <div class="t2-rail-legend">
        <div class="t2-rail-dots">
          ${legend
            .map(
              (lg) =>
                `<span class="is-sec-${esc(lg.sec)}"><i></i>${esc(lg.label)}</span>`
            )
            .join("")}
        </div>
        <span>클릭 → 본문 이동</span>
      </div>
    `;

    split.appendChild(rail);

    const fab = document.createElement("button");
    fab.type = "button";
    fab.className = "t2-rail-fab";
    fab.setAttribute("data-rail-act", "expand");
    fab.innerHTML = `<span>⟨ ${esc(railTitle)}</span>`;
    page.appendChild(fab);

    page.classList.add("has-t2-rail");
    if (topicData.hideTopTimeline !== false) {
      page.classList.add("has-t2-rail-hide-tl");
    }
    if (localStorage.getItem(STORAGE_COLLAPSED) === "1") {
      page.classList.add("is-rail-collapsed");
    }

    // 드래그로 우측 패널 너비 조절 (+ localStorage 기억 + 더블클릭 초기화 + 창 크기 대응)
    function clampRailWidth(w) {
      const splitW = split.getBoundingClientRect().width || window.innerWidth;
      const maxW = Math.min(MAX_WIDTH_ABS, Math.max(MIN_WIDTH + 60, Math.floor(splitW * 0.62)));
      return Math.round(Math.min(maxW, Math.max(MIN_WIDTH, w)));
    }

    function applyRailWidth(w, save = false) {
      const clamped = clampRailWidth(w);
      page.style.setProperty("--t2-rail-w", `${clamped}px`);
      rail.classList.toggle("is-narrow", clamped < 350);
      if (save) localStorage.setItem(STORAGE_WIDTH, String(clamped));
      return clamped;
    }

    const savedW = Number(localStorage.getItem(STORAGE_WIDTH));
    if (Number.isFinite(savedW) && savedW >= MIN_WIDTH) {
      applyRailWidth(savedW, false);
    }

    const resizer = rail.querySelector(".t2-rail-resizer");
    if (resizer) {
      let dragging = false;
      let startX = 0;
      let startW = DEFAULT_WIDTH;

      resizer.addEventListener("pointerdown", (e) => {
        if (window.innerWidth < 1120 || e.button !== 0) return;
        e.preventDefault();
        dragging = true;
        startX = e.clientX;
        startW = rail.getBoundingClientRect().width || DEFAULT_WIDTH;
        resizer.setPointerCapture(e.pointerId);
        page.classList.add("is-rail-resizing");
        document.body.classList.add("t2-rail-dragging");
      });

      resizer.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dx = startX - e.clientX;
        applyRailWidth(startW + dx, false);
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        if (e && resizer.hasPointerCapture && resizer.hasPointerCapture(e.pointerId)) {
          resizer.releasePointerCapture(e.pointerId);
        }
        page.classList.remove("is-rail-resizing");
        document.body.classList.remove("t2-rail-dragging");
        const finalW = rail.getBoundingClientRect().width || DEFAULT_WIDTH;
        applyRailWidth(finalW, true);
      };

      resizer.addEventListener("pointerup", stopDrag);
      resizer.addEventListener("pointercancel", stopDrag);

      resizer.addEventListener("dblclick", () => {
        page.style.removeProperty("--t2-rail-w");
        rail.classList.remove("is-narrow");
        localStorage.removeItem(STORAGE_WIDTH);
      });

      resizer.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home") return;
        e.preventDefault();
        if (e.key === "Home") {
          page.style.removeProperty("--t2-rail-w");
          rail.classList.remove("is-narrow");
          localStorage.removeItem(STORAGE_WIDTH);
          return;
        }
        const cur = rail.getBoundingClientRect().width || DEFAULT_WIDTH;
        const delta = e.key === "ArrowLeft" ? 24 : -24;
        applyRailWidth(cur + delta, true);
      });
    }

    let curActive = -1;
    let clickLockUntil = 0;

    function scrollActiveIntoPane(activeLi, behavior = "smooth") {
      if (!activeLi) return;
      const pane = rail.querySelector('.t2-rail-body[data-rail-pane="topic"]');
      if (!pane || pane.hidden || pane.scrollHeight <= pane.clientHeight + 4) return;
      const pRect = pane.getBoundingClientRect();
      const aRect = activeLi.getBoundingClientRect();
      const pad = 42;
      if (aRect.top < pRect.top + pad || aRect.bottom > pRect.bottom - pad) {
        const targetTop =
          pane.scrollTop + (aRect.top - pRect.top) - (pane.clientHeight - aRect.height) * 0.42;
        pane.scrollTo({ top: Math.max(0, targetTop), behavior });
      }
    }

    function setActive(idx, { scrollRail = false, instant = false } = {}) {
      if (idx === curActive) return;
      curActive = idx;
      let activeLi = null;
      rail.querySelectorAll(".t2-vtl-item").forEach((li) => {
        const on = Number(li.dataset.railIdx) === idx;
        li.classList.toggle("is-active", on);
        const mEl = li.querySelector(".t2-vtl-m");
        if (mEl) mEl.textContent = on ? mEl.dataset.mFull : mEl.dataset.mShort;
        if (on) activeLi = li;
      });
      if (scrollRail && activeLi) {
        scrollActiveIntoPane(activeLi, instant ? "auto" : "smooth");
      }
    }

    function activateCard(idx) {
      const defEl = flat[idx]?.defEl;
      setActive(idx, { scrollRail: true });
      clickLockUntil = Date.now() + flashAndScroll(defEl) + 150; // 이동 중에는 선택 항목 고정
      if (window.innerWidth < 1120) {
        page.classList.remove("is-drawer-open");
      }
    }

    let eraTop = null; // 단원 전체 연표에서 마지막으로 보던 위치 (null이면 현재 소단원 항목으로)
    const eraPane = rail.querySelector('.t2-rail-body[data-rail-pane="era"]');

    function setMode(mode, { instant = false } = {}) {
      if (!eraPane.hidden) eraTop = eraPane.scrollTop; // 숨기기 전에 기억
      rail.querySelectorAll("[data-rail-mode]").forEach((b) => {
        const on = b.dataset.railMode === mode;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", String(on));
      });
      rail.querySelectorAll("[data-rail-pane]").forEach((p) => {
        p.hidden = p.dataset.railPane !== mode;
      });
      const dens = rail.querySelector(".t2-rail-density");
      if (dens) dens.style.visibility = mode === "topic" ? "" : "hidden";
      if (mode !== "era") return;
      if (eraTop !== null) {
        eraPane.scrollTop = eraTop;
        return;
      }
      const cur = rail.querySelector(".t2-chrono-item.is-cur, .t2-col-card.is-cur") || rail.querySelector(".t2-era-group.is-cur");
      if (!cur) return;
      const top =
        eraPane.scrollTop +
        (cur.getBoundingClientRect().top - eraPane.getBoundingClientRect().top) -
        eraPane.clientHeight * 0.22;
      eraPane.scrollTo({ top: Math.max(0, top), behavior: instant ? "auto" : "smooth" });
    }

    rail.addEventListener("click", (e) => {
      if (e.target.closest('[data-rail-act="collapse"]')) {
        if (window.innerWidth < 1120) {
          page.classList.remove("is-drawer-open");
        } else {
          page.classList.add("is-rail-collapsed");
          localStorage.setItem(STORAGE_COLLAPSED, "1");
        }
        return;
      }

      const densBtn = e.target.closest("[data-rail-density]");
      if (densBtn) {
        const dens = densBtn.dataset.railDensity;
        const isCompact = dens === "compact";
        rail.classList.toggle("is-compact", isCompact);
        localStorage.setItem(STORAGE_DENSITY, dens);
        rail.querySelectorAll("[data-rail-density]").forEach((b) => {
          const on = b.dataset.railDensity === dens;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
        });
        const activeLi = rail.querySelector(".t2-vtl-item.is-active");
        if (activeLi) scrollActiveIntoPane(activeLi, "auto");
        return;
      }

      const modeBtn = e.target.closest("[data-rail-mode]");
      if (modeBtn) {
        setMode(modeBtn.dataset.railMode);
        return;
      }

      const jumpBtn = e.target.closest("[data-mp-jump]");
      if (jumpBtn) {
        const sec = eraPane.querySelector(`[data-mp-sec="${jumpBtn.dataset.mpJump}"]`);
        if (sec) {
          const navH = eraPane.querySelector(".t2-mp-nav")?.offsetHeight || 0;
          const top = eraPane.scrollTop + (sec.getBoundingClientRect().top - eraPane.getBoundingClientRect().top) - navH - 2;
          eraPane.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        }
        return;
      }

      const goBtn = e.target.closest("[data-chrono-go]");
      if (goBtn) {
        const { chronoGo: to, chronoQ: q } = goBtn.dataset;
        if (to === topicId) {
          clickLockUntil = Date.now() + flashAndScroll(findAnchorEl(article, q)) + 150;
          if (window.innerWidth < 1120) page.classList.remove("is-drawer-open");
        } else {
          carryEraTop = eraPane.scrollTop; // 이동은 app.js의 data-action="select-theory"가 처리
          pendingJump = { topic: to, q };
        }
        return;
      }

      if (e.target.closest(".t2-era-head")) {
        carryEraTop = eraPane.scrollTop; // 소단원별 묶음 연표(다른 단원)도 같은 방식
        return;
      }

      const card = e.target.closest("[data-rail-jump]");
      if (card) {
        activateCard(Number(card.dataset.railJump));
      }
    });

    /* 지도 연표: 목록 줄과 지도의 점이 서로 짝을 이뤄 함께 밝아짐 + 위 바로가기 단추가 보는 구간을 따라감 */
    const mpLight = (e) => {
      eraPane.querySelectorAll(".t2-mp-row.is-hl, .t2-mp-pt.is-hl").forEach((el) => el.classList.remove("is-hl"));
      const el = e.type === "mouseout" || e.type === "focusout" ? null : e.target.closest?.(".t2-mp-row, .t2-mp-pt");
      if (!el || !el.dataset.k) return;
      eraPane.querySelectorAll(".t2-mp-row, .t2-mp-pt").forEach((n) => {
        if (n.dataset.k === el.dataset.k) n.classList.add("is-hl");
      });
    };
    ["mouseover", "mouseout", "focusin", "focusout"].forEach((t) => eraPane.addEventListener(t, mpLight));
    eraPane.addEventListener("keydown", (e) => {
      const pt = e.target.closest?.(".t2-mp-pt");
      if (pt && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        pt.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
    });
    eraPane.addEventListener("scroll", () => {
      const secs = [...eraPane.querySelectorAll(".t2-mp-sec")];
      if (!secs.length) return;
      const navH = eraPane.querySelector(".t2-mp-nav")?.offsetHeight || 0;
      const line = eraPane.getBoundingClientRect().top + navH + 24;
      let on = 0;
      secs.forEach((sec, i) => {
        if (sec.getBoundingClientRect().top <= line) on = i;
      });
      eraPane.querySelectorAll(".t2-mp-chip").forEach((c, i) => c.classList.toggle("is-on", i === on));
    });

    rail.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const card = e.target.closest("[data-rail-jump]");
      if (card) {
        e.preventDefault();
        activateCard(Number(card.dataset.railJump));
      }
    });

    fab.addEventListener("click", () => {
      if (window.innerWidth < 1120) {
        page.classList.toggle("is-drawer-open");
      } else {
        page.classList.remove("is-rail-collapsed");
        localStorage.setItem(STORAGE_COLLAPSED, "0");
      }
    });

    function syncFromScroll(instant = false) {
      if (Date.now() < clickLockUntil) return;
      const docEl = document.documentElement;
      const nearBottom =
        window.innerHeight + window.scrollY >= docEl.scrollHeight - 40 && window.scrollY > 200;
      if (nearBottom) {
        let lastIdx = flat.length - 1;
        let maxTop = -Infinity;
        for (const it of flat) {
          if (!it.defEl) continue;
          const top = it.defEl.getBoundingClientRect().top;
          if (top > maxTop) {
            maxTop = top;
            lastIdx = it.idx;
          }
        }
        setActive(lastIdx, { scrollRail: true, instant });
        return;
      }

      const anchorY = window.innerHeight * 0.34;
      let hitIdx = -1;
      for (const it of flat) {
        if (!it.defEl) continue;
        const r = it.defEl.getBoundingClientRect();
        if (r.top <= anchorY && r.bottom >= anchorY) {
          hitIdx = it.idx;
          break;
        }
      }
      if (hitIdx !== -1) {
        setActive(hitIdx, { scrollRail: true, instant });
        return;
      }

      let bestIdx = 0;
      let bestDist = Infinity;
      for (const it of flat) {
        if (!it.defEl) continue;
        const r = it.defEl.getBoundingClientRect();
        const dist = anchorY < r.top ? r.top - anchorY : anchorY - r.bottom;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = it.idx;
        }
      }
      setActive(bestIdx, { scrollRail: true, instant });
    }

    cleanupListeners();
    let rafId = 0;
    scrollHandler = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncFromScroll(false);
      });
    };
    resizeHandler = () => {
      if (window.innerWidth < 1120) return;
      const w = Number(localStorage.getItem(STORAGE_WIDTH));
      if (Number.isFinite(w) && w >= MIN_WIDTH) {
        applyRailWidth(w, false);
      }
    };
    window.addEventListener("scroll", scrollHandler, { passive: true });
    window.addEventListener("resize", resizeHandler, { passive: true });
    syncFromScroll(true);
    if (carryEraTop !== null) {
      eraTop = carryEraTop;
      carryEraTop = null;
      setMode("era", { instant: true });
    }
    if (pendingJump && pendingJump.topic === topicId) {
      const { q } = pendingJump;
      pendingJump = null;
      // app.js가 화면을 맨 위로 올린 뒤에 이동
      setTimeout(() => flashAndScroll(findAnchorEl(article, q), { instant: true }), 80);
    }
  }

  const observer = new MutationObserver(() => mountRail());
  function start() {
    const app = document.getElementById("app");
    if (app) observer.observe(app, { childList: true, subtree: false });
    mountRail();
  }

  window.addEventListener("hashchange", () => setTimeout(mountRail, 40));
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
