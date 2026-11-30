/**
 * 이론정리 출제 횟수 배지(예: "15회 최다")를 누르면 관련 기출 문제를 한 화면에 미리보기
 * - 풀이는 없고 문제 사진만 보여 줍니다. 사진을 누르면 크게 보이고, ← → 키로 이동합니다.
 * - 배지에는 문제 목록이 없어서, 항목의 핵심어(제목 · 형광펜 단어 · 유적/키워드 이름)로
 *   그 시대 기출 지문 · 선지를 찾아 관련 문제를 모읍니다. 유물 카드는 유물 DB의 문제 목록을 그대로 씁니다.
 * - theory.js와 분리된 파일입니다.
 */
(() => {
  "use strict";

  // ---------- 데이터 불러오기 (app.js와 같은 전역 캐시 사용) ----------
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
  const loadCorpus = (era) =>
    loadScript(`data/bundle/corpus-${era}.js`, () => !!(window.__KHPT_CORPUS_ERAS__ && window.__KHPT_CORPUS_ERAS__[era]));
  const loadExam = (examId) =>
    loadScript(`data/bundle/exam-${examId}.js`, () => !!(window.__KHPT_EXAMS__ && window.__KHPT_EXAMS__[examId]));
  const loadBadgeMap = () =>
    loadScript("data/annotations/badge-map.js", () => !!window.__KHPT_BADGE_MAP__);

  const norm = (s) => String(s || "").replace(/\s+/g, "");
  const mapNorm = (s) =>
    String(s || "").replace(/[\s·•ㆍ\-—(),.\[\]「」『』'"‘’“”?!~…:]+/g, "");
  const cleanText = (el) => {
    if (!el) return "";
    const cl = el.cloneNode(true);
    // 출처 버튼(.t2-src-ref)은 『신당서』 같은 낱말 자체를 감싸므로 통째로 지우면 안 됨 — 아이콘만 지움
    cl.querySelectorAll(".t2-src-ic, .sr-only").forEach((x) => x.remove());
    return cl.textContent || "";
  };
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // 문제별 텍스트(지문 + 발문 + 선지)
  const qTextCache = new Map();
  function questionTexts(era) {
    if (qTextCache.has(era)) return qTextCache.get(era);
    const data = window.__KHPT_CORPUS_ERAS__[era];
    const byQ = new Map();
    (data.themes || []).forEach((t) =>
      (t.items || []).forEach((a) => {
        if (!byQ.has(a.questionId)) byQ.set(a.questionId, { id: a.questionId, exam: a.examId, num: a.number, text: "" });
        const q = byQ.get(a.questionId);
        q.text += `${norm(a.text)}|${a.kind === "stimulus" ? norm(a.stem) : ""}|`;
      })
    );
    qTextCache.set(era, byQ);
    return byQ;
  }

  // ---------- 핵심어 뽑기 ----------
  const STOP = new Set(
    "침략 함락 성장 사회 질서 건국 세력 범위 지표 유물 유적 집권 독점 시대 발전 변화 확산 교류 성립 멸망 제도 정치 경제 문화 사상 대표 주요 특징 생활 무덤 토기 전쟁 대외 관계 정책 개혁 체제 구조 통치 조직 장수 중국 한반도 독자 정비 운영 수용 활동 의미 배경 결과 영향 전개 과정 형성 확립 강화 추진 등장 재편 계승 기록 해석 비교".split(" ")
  );
  const stripJosa = (w) => w.replace(/(의|과|와|을|를|은|는|이|가|에|로|으로|에서)$/, "");

  function topicInfo() {
    const m = (location.hash || "").match(/theory\/(\d{2})-(\d+)/);
    if (!m) return null;
    const id = `${m[1]}-${m[2]}`;
    let name = "";
    const units = window.__KHPT_UNITS__;
    if (units) {
      for (const e of units.eras || []) {
        const t = (e.themes || []).find((x) => x.id === id);
        if (t) {
          name = `${t.name} ${e.name}`;
          break;
        }
      }
    }
    return { id, era: m[1], name };
  }

  // 반환: [[필수어, ...], ...]  (안쪽 배열은 모두 들어 있어야 함)
  function keywordsFor(badge, topic) {
    const groups = [];
    const seen = new Set();
    const tname = norm(topic && topic.name);
    const add = (w, and) => {
      const parts = (and || [w]).map((x) => stripJosa(String(x).replace(/[()□]/g, "").trim())).filter(Boolean);
      if (!parts.length) return;
      for (const p of parts) {
        const n = norm(p);
        if (n.length < 2 || /^[\d~\-.]+$/.test(n) || /^기원전/.test(p)) return;
        if (parts.length === 1 && (STOP.has(p) || (tname && tname.includes(n)))) return;
      }
      const key = parts.map(norm).join("+");
      if (seen.has(key)) return;
      seen.add(key);
      groups.push(parts.map(norm));
    };
    const fromPhrase = (txt) => {
      String(txt || "")
        .replace(/\([^)]*\)/g, " ")
        .split(/\s*(?:—|·|,|\/|\s과\s|\s와\s|\s및\s)\s*/)
        .forEach((p) => {
          if (p.split(/\s+/).length <= 3) add(p);
          p.split(/\s+/).forEach((w) => add(w));
        });
    };

    const def = badge.closest(".t2-def");
    if (def) {
      fromPhrase(def.querySelector(".t2-def-term") && def.querySelector(".t2-def-term").textContent);
      fromPhrase(def.querySelector(".t2-def-sub") && def.querySelector(".t2-def-sub").textContent);
      def.querySelectorAll("dd mark, dd [data-src], dd .t2-src").forEach((m) => {
        if (!m.closest("[class*='cmp']")) add(m.textContent);
      });
      return groups;
    }
    const clue = badge.closest(".t2-clue");
    if (clue) {
      clue.querySelectorAll(".t2-clue-kw span").forEach((s) => fromPhrase(s.textContent));
      return groups;
    }
    const row = badge.closest(".t2-sm-row");
    if (row) {
      const name = (row.querySelector("b") || {}).textContent || "";
      const toks = name.trim().split(/\s+/);
      const last = toks[toks.length - 1];
      if (toks.length > 1 && /^(고인돌|유적|패총)$/.test(last)) add(name, toks);
      else add(last);
      return groups;
    }
    const cmp = badge.closest(".t2-cmp, .t2-art");
    if (cmp) {
      const name = cmp.querySelector(".t2-cmp-top b, .t2-art-name");
      if (name) fromPhrase(name.textContent);
    }
    return groups;
  }

  // 유물 카드: 유물 DB의 문제 목록 그대로
  function artifactQuestions(badge) {
    const box = badge.closest(".t2-art, .t2-cmp, .t2-ag-media, figure");
    const img = box && box.querySelector("img");
    const db = window.__KHPT_ARTIFACTS__;
    if (!img || !db) return null;
    const art = (db.items || []).find((a) => a.name === img.alt);
    return art && art.questions && art.questions.length ? art.questions.slice() : null;
  }

  function titleFor(badge) {
    const pick = (sel) => {
      const el = badge.closest(sel.box);
      const t = el && el.querySelector(sel.name);
      return t ? t.textContent.trim().replace(/\s+/g, " ") : "";
    };
    return (
      pick({ box: ".t2-def", name: ".t2-def-term" }) ||
      pick({ box: ".t2-clue", name: ".t2-clue-kw" }) ||
      pick({ box: ".t2-sm-row", name: "b" }) ||
      pick({ box: ".t2-art", name: ".t2-art-name" }) ||
      pick({ box: ".t2-cmp", name: ".t2-cmp-top b" }) ||
      "관련 기출"
    );
  }

  const SKIP = "button, a, .t2-legend, .t2-qp";
  const usable = (badge) =>
    badge.closest(".t2-page") &&
    !badge.closest(SKIP) &&
    !!badge.closest(".t2-def, .t2-clue, .t2-sm-row, .t2-art, .t2-cmp");

  let curGroups = []; // 지금 연 배지의 핵심어 (단서 표시에서 관련 것만 고를 때 사용)
  let curRel = null; // 지금 연 배지의 '관련 줄' (badge-map.js 의 m: {문제: ["a","c3","s:단어"]})

  function badgeKeyFor(badge, topic) {
    if (!topic) return null;
    const def = badge.closest(".t2-def");
    if (def) {
      const el = def.querySelector(".t2-def-term");
      return el ? `${topic.id}|def|${mapNorm(cleanText(el))}` : null;
    }
    const clue = badge.closest(".t2-clue");
    if (clue) {
      const kws = [...clue.querySelectorAll(".t2-clue-kw > span")].map((s) => cleanText(s)).join("");
      return kws ? `${topic.id}|clue|${mapNorm(kws)}` : null;
    }
    const row = badge.closest(".t2-sm-row");
    if (row) {
      const b = row.querySelector("b");
      return b ? `${topic.id}|sm|${mapNorm(cleanText(b))}` : null;
    }
    const cmp = badge.closest(".t2-cmp");
    if (cmp && !cmp.querySelector("img")) {
      const b = cmp.querySelector(".t2-cmp-top b");
      return b ? `${topic.id}|cmp|${mapNorm(cleanText(b))}` : null;
    }
    return null;
  }

  function lookupMapped(badge, topic) {
    const bm = window.__KHPT_BADGE_MAP__;
    if (!bm) return null;
    const key = badgeKeyFor(badge, topic);
    if (!key || !Object.prototype.hasOwnProperty.call(bm, key)) return null;
    return bm[key];
  }

  async function findQuestions(badge) {
    curGroups = [];
    curRel = null;
    const fromArt = artifactQuestions(badge);
    if (fromArt && !badge.closest(".t2-def, .t2-clue, .t2-sm-row")) {
      return { core: fromArt, ref: [] };
    }
    const topic = topicInfo();
    if (!topic) return { core: [], ref: [] };
    curGroups = keywordsFor(badge, topic);

    // 1) 별도 매핑 파일(badge-map.js) 우선 사용 (직접 출제 c / 선지 등장 r 구분)
    try {
      await loadBadgeMap();
      const mapped = lookupMapped(badge, topic);
      if (mapped && (mapped.c.length || mapped.r.length)) {
        curRel = mapped.m || null;
        return { core: mapped.c.slice(), ref: mapped.r.slice() };
      }
    } catch (_) {}

    // 2) 매핑에 없는 항목만 기존 코퍼스 검색으로 폴백
    await loadCorpus(topic.era);
    const groups = curGroups;
    if (!groups.length) return { core: [], ref: [] };
    const own = match(groups, [...questionTexts(topic.era).values()], badge);
    if (own.length) return { core: own, ref: [] };
    const eras = ((window.__KHPT_UNITS__ && window.__KHPT_UNITS__.eras) || []).map((e) => e.id);
    await Promise.all(eras.map((e) => loadCorpus(e).catch(() => null)));
    const all = new Map();
    eras.forEach((e) => {
      if (!(window.__KHPT_CORPUS_ERAS__ && window.__KHPT_CORPUS_ERAS__[e])) return;
      questionTexts(e).forEach((q, id) => {
        const prev = all.get(id);
        all.set(id, prev ? { ...prev, text: prev.text + q.text } : q);
      });
    });
    return { core: match(groups, [...all.values()], badge), ref: [] };
  }

  function match(groupsIn, qs, badge) {
    let groups = groupsIn;
    const hit = (g, q) => g.every((w) => q.text.includes(w));

    // 너무 흔한 단어(발해·신라·당 등)는 뺌: 배지 숫자의 2배(최소 8문제)보다 많이 걸리면 흔한 단어로 봄
    const numEl = badge.querySelector(".t2-freq-num");
    const expected = numEl ? parseInt(numEl.textContent, 10) || 0 : 0;
    const cap = Math.max(8, expected * 2);
    const df = groups.map((g) => qs.filter((q) => hit(g, q)).length);
    const kept = groups.filter((g, i) => df[i] > 0 && df[i] <= cap);
    if (kept.length) groups = kept;
    else {
      // 모두 흔하면 가장 덜 흔한 단어 하나만
      const live = df.map((n, i) => [n, i]).filter(([n]) => n > 0).sort((a, b) => a[0] - b[0]);
      if (!live.length) return [];
      groups = [groups[live[0][1]]];
    }
    return qs.filter((q) => groups.some((g) => hit(g, q))).map((q) => q.id);
  }

  // ---------- 화면 ----------
  let dlg = null;
  let items = [];
  let cur = -1;
  const MODE_KEY = "khpt_ann_mode";
  let annMode = "all"; // 해설 보기(all) / 해설 끄기(off)
  try {
    if (localStorage.getItem(MODE_KEY) === "off") annMode = "off";
  } catch (_) {}

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "t2-qp";
    dlg.setAttribute("aria-labelledby", "t2-qp-title");
    dlg.innerHTML = `
      <div class="t2-qp-head">
        <div class="t2-qp-titles">
          <strong id="t2-qp-title"></strong>
          <span class="t2-qp-sub"></span>
        </div>
        <div class="t2-qp-mode" role="group" aria-label="해설 표시" hidden>
          <button type="button" data-qp="mode" data-mode="all">해설 보기</button>
          <button type="button" data-qp="mode" data-mode="off">해설 끄기</button>
        </div>
        <button type="button" class="t2-qp-back" data-qp="grid" hidden>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h6v6H4zM14 6h6v6h-6zM4 16h6v2H4zM14 16h6v2h-6z"/></svg>목록
        </button>
        <button type="button" class="t2-qp-close" data-qp="close" aria-label="미리보기 닫기">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="t2-qp-body">
        <div class="t2-qp-grid" role="list"></div>
        <div class="t2-qp-view" tabindex="-1" hidden>
          <button type="button" class="t2-qp-nav is-prev" data-qp="prev" aria-label="이전 문제"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
          <figure class="t2-qp-stage">
            <div class="t2-qp-imgs"></div>
            <figcaption class="t2-qp-cap"></figcaption>
          </figure>
          <button type="button" class="t2-qp-nav is-next" data-qp="next" aria-label="다음 문제"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) return dlg.close();
      const b = e.target.closest("[data-qp]");
      if (!b) return;
      const act = b.dataset.qp;
      if (act === "close") dlg.close();
      else if (act === "grid") showGrid();
      else if (act === "prev") go(-1);
      else if (act === "next") go(1);
      else if (act === "open") showOne(Number(b.dataset.i));
      else if (act === "mode") {
        annMode = b.dataset.mode;
        try {
          localStorage.setItem(MODE_KEY, annMode);
        } catch (_) {}
        if (cur >= 0) showOne(cur);
      }
    });
    dlg.addEventListener("keydown", (e) => {
      if (cur < 0) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      }
    });
    // Esc: 크게 보기 중이면 목록으로, 목록이면 닫기
    dlg.addEventListener("cancel", (e) => {
      if (cur >= 0) {
        e.preventDefault();
        showGrid();
      }
    });
    return dlg;
  }

  const label = (it) => `제${it.exam}회 ${it.num}번`;
  const imgTag = (src, it, cls) =>
    `<img class="${cls}" src="data/${esc(src)}" ${it.w ? `width="${it.w}" height="${it.h}"` : ""} alt="${esc(label(it))} 문제" decoding="async">`;

  function showGrid() {
    cur = -1;
    dlg.classList.remove("is-view");
    dlg.querySelector(".t2-qp-mode").hidden = true;
    dlg.querySelector(".t2-qp-grid").hidden = false;
    dlg.querySelector(".t2-qp-view").hidden = true;
    dlg.querySelector(".t2-qp-back").hidden = true;
    const last = dlg.querySelector(".t2-qp-card.is-last");
    if (last) last.focus({ preventScroll: false });
  }

  function showOne(i) {
    if (!items.length) return;
    cur = Math.max(0, Math.min(items.length - 1, i));
    const it = items[cur];
    dlg.classList.add("is-view");
    dlg.querySelector(".t2-qp-grid").hidden = true;
    dlg.querySelector(".t2-qp-view").hidden = false;
    dlg.querySelector(".t2-qp-back").hidden = false;
    const box = dlg.querySelector(".t2-qp-imgs");
    box.classList.toggle("is-fit", !it.shared);
    box.classList.remove("is-ann");
    box.innerHTML =
      (it.shared ? imgTag(it.shared.image, { ...it, w: it.shared.width, h: it.shared.height }, "is-shared") : "") +
      imgTag(it.image, it, "is-q");
    const modeBar = dlg.querySelector(".t2-qp-mode");
    modeBar.hidden = true;
    // 단서 표시 (공통 지문 문제는 제외)
    if (!it.shared && window.KHPT_Ann) {
      const want = cur;
      window.KHPT_Ann.load(it.id).then((ann) => {
        if (!ann || cur !== want || !dlg.open) return;
        modeBar.hidden = false;
        modeBar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === annMode)));
        box.classList.add("is-ann");
        box.innerHTML = '<div class="ann-host"></div>';
        window.KHPT_Ann.render(box.firstElementChild, {
          ann,
          src: `data/${it.image}`,
          alt: `${label(it)} 문제`,
          keywords: curGroups,
          rel: (curRel && curRel[it.id]) || null,
          title: dlg.querySelector("#t2-qp-title").textContent,
          mode: annMode,
        });
      });
    }
    dlg.querySelector(".t2-qp-cap").innerHTML =
      `<b>${esc(label(it))}</b>` +
      (it.tier === "ref" ? `<span class="t2-qp-cap-tag">선지 등장</span>` : "") +
      `<span class="num">${cur + 1} / ${items.length}</span>`;
    dlg.querySelector(".t2-qp-imgs").scrollTop = 0;
    dlg.querySelectorAll(".t2-qp-card").forEach((c, k) => c.classList.toggle("is-last", k === cur));
    // 처음·끝에서는 더 못 넘어가게 (화살표 버튼도 흐리게 · 누를 수 없게)
    const prev = dlg.querySelector(".t2-qp-nav.is-prev");
    const next = dlg.querySelector(".t2-qp-nav.is-next");
    prev.hidden = next.hidden = items.length < 2;
    prev.disabled = cur <= 0;
    next.disabled = cur >= items.length - 1;
    dlg.querySelector(".t2-qp-view").focus({ preventScroll: true });
  }

  const go = (d) => {
    if (cur < 0) return;
    const n = cur + d;
    if (n < 0 || n >= items.length) return; // 처음·끝에서 멈춤
    showOne(n);
  };

  async function open(badge) {
    ensureDialog();
    const title = titleFor(badge);
    dlg.querySelector("#t2-qp-title").textContent = title;
    dlg.querySelector(".t2-qp-sub").textContent = "관련 기출을 찾는 중…";
    dlg.querySelector(".t2-qp-grid").innerHTML = "";
    showGrid();
    if (!dlg.open) dlg.showModal();

    let res = { core: [], ref: [] };
    try {
      res = await findQuestions(badge);
    } catch (_) {
      res = { core: [], ref: [] };
    }
    const allIds = [...new Set([...res.core, ...res.ref])];
    const exams = [...new Set(allIds.map((id) => Number(id.split("-")[0])))];
    await Promise.all(exams.map((e) => loadExam(e).catch(() => null)));

    const toItems = (ids, tier) =>
      ids
        .map((id) => {
          const [e, n] = id.split("-").map(Number);
          const ex = window.__KHPT_EXAMS__ && window.__KHPT_EXAMS__[e];
          const q = ex && (ex.questions || []).find((x) => x.number === n);
          if (!q || !q.image) return null;
          const shared = (ex.sharedPassages || []).find((s) => (s.questions || []).includes(n)) || null;
          return { id, exam: e, num: n, image: q.image, w: q.width, h: q.height, shared, tier };
        })
        .filter(Boolean)
        .sort((a, b) => b.exam - a.exam || a.num - b.num);

    const coreItems = toItems(res.core, "core");
    const refItems = toItems(res.ref, "ref");
    items = [...coreItems, ...refItems];

    const subEl = dlg.querySelector(".t2-qp-sub");
    if (!items.length) {
      subEl.textContent = "관련 기출 문제를 찾지 못했어요.";
    } else if (coreItems.length && refItems.length) {
      subEl.textContent = `관련 기출 ${items.length}문제 (직접 출제 ${coreItems.length} · 선지 등장 ${refItems.length}) · 누르면 크게 보기 · ← → 로 이동`;
    } else if (refItems.length && !coreItems.length) {
      subEl.textContent = `관련 기출 ${items.length}문제 (선지 등장) · 누르면 크게 보기 · ← → 로 이동`;
    } else {
      subEl.textContent = `관련 기출 ${items.length}문제 · 누르면 크게 보기 · ← → 로 이동`;
    }

    const cardHtml = (it, i) => `
        <button type="button" class="t2-qp-card${it.tier === "ref" ? " is-ref" : ""}" data-qp="open" data-i="${i}" role="listitem" aria-label="${esc(label(it))} 크게 보기">
          <span class="t2-qp-thumb">${imgTag(it.image, it, "")}</span>
          <span class="t2-qp-num"><span>${esc(label(it))}</span>${it.tier === "ref" ? `<em class="t2-qp-tag">선지</em>` : ""}</span>
        </button>`;

    let gridHtml = "";
    if (coreItems.length && refItems.length) {
      gridHtml += `<div class="t2-qp-sec" role="presentation"><b>지문 · 정답 직접 출제</b><span>${coreItems.length}문제</span></div>`;
      gridHtml += coreItems.map((it, idx) => cardHtml(it, idx)).join("");
      gridHtml += `<div class="t2-qp-sec is-ref" role="presentation"><b>선지 보기에 등장</b><span>${refItems.length}문제 · 오답 선지 포함</span></div>`;
      gridHtml += refItems.map((it, idx) => cardHtml(it, coreItems.length + idx)).join("");
    } else {
      gridHtml = items.map((it, idx) => cardHtml(it, idx)).join("");
    }
    dlg.querySelector(".t2-qp-grid").innerHTML = gridHtml;
    dlg.querySelectorAll(".t2-qp-thumb img").forEach((img) => (img.loading = "lazy"));
  }

  // ---------- 배지 연결 ----------
  document.addEventListener("click", (e) => {
    const badge = e.target.closest && e.target.closest(".t2-freq");
    if (!badge || !usable(badge)) return;
    e.preventDefault();
    e.stopPropagation();
    open(badge);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const badge = e.target;
    if (!(badge instanceof HTMLElement) || !badge.classList.contains("t2-freq") || !usable(badge)) return;
    e.preventDefault();
    open(badge);
  });

  function syncBadgeCounts() {
    if (!window.__KHPT_BADGE_MAP__) return;
    const topic = topicInfo();
    if (!topic) return;
    document.querySelectorAll(".t2-page .t2-freq[data-qp-ready]").forEach((b) => {
      if (b.dataset.qpSynced === topic.id) return;
      const entry = lookupMapped(b, topic);
      if (!entry) return;
      const total = entry.c.length + entry.r.length;
      if (!total) return;
      b.dataset.qpSynced = topic.id;
      const numEl = b.querySelector(".t2-freq-num");
      if (numEl) numEl.textContent = `${total}회`;
      const lv = total >= 10 ? 3 : total >= 5 ? 2 : 1;
      b.classList.remove("lv-1", "lv-2", "lv-3");
      b.classList.add(`lv-${lv}`);
      const card = b.closest(".t2-def, .t2-clue");
      if (card) card.classList.toggle("is-hot", lv === 3);
      const isCompact = !!b.closest(".t2-sm-row, .t2-cmp, .t2-art");
      const hotEl = b.querySelector(".t2-freq-hot");
      if (lv === 3 && !isCompact && !hotEl && numEl) {
        numEl.insertAdjacentHTML("afterend", '<span class="t2-freq-hot">최다</span>');
      } else if ((lv < 3 || isCompact) && hotEl) {
        hotEl.remove();
      }
      const desc = `제61~81회 기출 ${total}문제 (직접 ${entry.c.length} · 선지 ${entry.r.length})`;
      b.title = `${desc} · 클릭해서 관련 기출 문제 보기`;
      const sr = b.querySelector(".sr-only");
      if (sr) sr.textContent = desc;
    });
  }

  let mapRequested = false;
  function mark() {
    document.querySelectorAll(".t2-page .t2-freq:not([data-qp-ready])").forEach((b) => {
      if (!usable(b)) return;
      b.dataset.qpReady = "";
      b.tabIndex = 0;
      b.setAttribute("role", "button");
      b.title = `${b.title ? `${b.title} · ` : ""}클릭해서 관련 기출 문제 보기`;
      // 누를 수 있다는 표시: 오른쪽 › 동그라미
      b.insertAdjacentHTML(
        "beforeend",
        '<span class="t2-freq-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></span>'
      );
    });
    if (window.__KHPT_BADGE_MAP__) {
      syncBadgeCounts();
    } else if (!mapRequested && document.querySelector(".t2-page .t2-freq[data-qp-ready]")) {
      mapRequested = true;
      loadBadgeMap().then(syncBadgeCounts).catch(() => {});
    }
  }

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mark).observe(app, { childList: true, subtree: true });
    mark();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
