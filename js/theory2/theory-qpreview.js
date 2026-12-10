/**
 * 이론정리 출제 횟수 배지(예: "15회 최다")를 누르면 관련 기출 문제를 한 화면에 미리보기
 * - 풀이는 없고 문제 사진만 보여 줍니다. 배지를 누르면 문제가 바로 보이고(← → 키 · 마우스 휠로 이동),
 *   왼쪽 위 '← 목록'(또는 Esc)으로 목록에 가서 다른 문제를 고를 수 있습니다.
 * - 배지에는 문제 목록이 없어서, 항목의 핵심어(제목 · 형광펜 단어 · 유적/키워드 이름)로
 *   그 시대 기출 지문 · 선지를 찾아 관련 문제를 모읍니다. 유물 카드는 유물 DB의 문제 목록을 그대로 씁니다.
 * - 크게 보기는 넓은 화면에서 한 번에 1 · 2 · 3문제를 나란히 볼 수 있습니다 (고른 값은 기억).
 *   첫·마지막 페이지에서 더 넘기려 하면 안내 문구를 잠깐 띄웁니다.
 * - theory.js와 분리된 파일입니다.
 */
(() => {
  "use strict";

  // 이론정리2: 전용 매핑 파일(data/annotations/badge-map2.js)에 배당된 항목만 활성화 (미배당은 0회 유지)
  const THEORY2_QPREVIEW_ENABLED = true;
  if (!THEORY2_QPREVIEW_ENABLED) return;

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
    // 이론정리2 전용 배지 연결표 (기존 이론정리1의 badge-map.js와 완전 분리)
    loadScript(`data/annotations/badge-map2.js?t=${Date.now()}`, () => !!window.__KHPT_BADGE_MAP2__);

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
    const m = (location.hash || "").match(/theory2?\/(\d{2})-(\d+)/);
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
    const smHead = badge.closest(".t2-sm-head");
    if (smHead) {
      const box = smHead.closest(".t2-sm");
      if (box) {
        box.querySelectorAll(".t2-sm-row b").forEach((b) => fromPhrase(b.textContent));
      }
      return groups;
    }
    const cmp = badge.closest(".t2-cmp, .t2-art, .t2-ag-item");
    if (cmp) {
      const name = cmp.querySelector(".t2-cmp-top b, .t2-art-name, .t2-ag-name");
      if (name) fromPhrase(name.textContent);
    }
    return groups;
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
      pick({ box: ".t2-sm-head", name: "strong" }) ||
      pick({ box: ".t2-ag-item", name: ".t2-ag-name" }) ||
      pick({ box: ".t2-ag-head", name: "span:nth-of-type(2)" }) ||
      pick({ box: ".t2-art", name: ".t2-art-name" }) ||
      pick({ box: ".t2-cmp", name: ".t2-cmp-top b" }) ||
      pick({ box: ".t2-trap-title", name: "strong" }) ||
      "관련 기출"
    );
  }

  const SKIP = "button, a, .t2-legend, .t2-qp";
  const usable = (badge) =>
    badge.closest('.t2-page[data-theory-ver="2"]') &&
    !badge.closest(SKIP) &&
    !!badge.closest(".t2-def, .t2-clue, .t2-sm-row, .t2-sm-head, .t2-art, .t2-ag-item, .t2-ag-head, .t2-cmp, .t2-trap-title");

  let curGroups = []; // 지금 연 배지의 핵심어 (단서 표시에서 관련 것만 고를 때 사용)
  let curRel = null; // 지금 연 배지의 '관련 줄' (badge-map.js 의 m: {문제: ["a","c3","s:단어"]})
  const WHOLE_ERAS = new Set(["01"]); // 관련 선지를 낱말이 아니라 문장 전체로 칠하는 시대
  let curWhole = false;

  const trapKey = (title, topic) => {
    const s = title.querySelector("strong");
    return s ? `${topic.id}|trap|${mapNorm(cleanText(s))}` : null;
  };

  function badgeKeyFor(badge, topic) {
    if (!topic) return null;
    const trap = badge.closest(".t2-trap-title");
    if (trap) return trapKey(trap, topic);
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
    const smHead = badge.closest(".t2-sm-head");
    if (smHead) {
      const st = smHead.querySelector("strong");
      return st ? `${topic.id}|sm|${mapNorm(cleanText(st))}` : null;
    }
    const cmp = badge.closest(".t2-cmp");
    if (cmp) {
      const b = cmp.querySelector(".t2-cmp-top b");
      return b ? `${topic.id}|cmp|${mapNorm(cleanText(b))}` : null;
    }
    return null;
  }

  function mergeArtifactEntries(bm, ids) {
    const coreSet = new Set();
    const refSet = new Set();
    const mergedM = {};
    for (const id of ids) {
      const e = bm[`art|${id}`];
      if (!e) continue;
      for (const q of e.c || []) coreSet.add(q);
      for (const q of e.r || []) refSet.add(q);
      if (e.m) {
        for (const [q, tags] of Object.entries(e.m)) {
          if (!mergedM[q]) mergedM[q] = [];
          for (const t of tags || []) {
            if (!mergedM[q].includes(t)) mergedM[q].push(t);
          }
        }
      }
    }
    const qSort = (a, b) => {
      const [ae, an] = a.split("-").map(Number);
      const [be, bn] = b.split("-").map(Number);
      return be !== ae ? be - ae : an - bn;
    };
    const c = [...coreSet].sort(qSort);
    const r = [...refSet].filter((q) => !coreSet.has(q)).sort(qSort);
    return c.length || r.length ? { c, r, m: mergedM, img: true } : null;
  }

  function lookupMapped(badge, topic) {
    const bm = window.__KHPT_BADGE_MAP2__;
    if (!bm) return null;
    // 유물 도감 개별 카드(.t2-ag-item / .t2-art) 및 이미지 선지 비교 카드(.t2-cmp.is-visual)
    const artHolder = badge.closest("[data-art-id]");
    if (artHolder) {
      const aid = artHolder.getAttribute("data-art-id");
      const artKey = aid ? `art|${aid}` : "";
      if (artKey && Object.prototype.hasOwnProperty.call(bm, artKey)) return bm[artKey];
    }
    // 유물 계통 그룹 헤더(.t2-ag-head)
    const artGroup = badge.closest("[data-art-ids]");
    if (artGroup) {
      const ids = String(artGroup.getAttribute("data-art-ids") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length) return mergeArtifactEntries(bm, ids);
    }
    const key = badgeKeyFor(badge, topic);
    if (!key || !Object.prototype.hasOwnProperty.call(bm, key)) return null;
    const cmp = badge.closest(".t2-cmp");
    if (cmp && cmp.querySelector("img") && !bm[key].img) return null;
    return bm[key];
  }

  async function findQuestions(badge) {
    curGroups = [];
    curRel = null;
    const topic = topicInfo();
    curWhole = false; // 문장 전체가 아닌 핵심 키워드 위주 파란 네모 강조
    if (!topic) return { core: [], ref: [] };
    curGroups = keywordsFor(badge, topic);

    // 이론정리2는 전용 매핑(badge-map2.js)만 사용 (구 코퍼스 자동 폴백 없음)
    try {
      await loadBadgeMap();
      const mapped = lookupMapped(badge, topic);
      if (mapped && (mapped.c.length || mapped.r.length)) {
        curRel = mapped.m || null;
        return { core: mapped.c.slice(), ref: mapped.r.slice() };
      }
    } catch (_) {}
    return { core: [], ref: [] };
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
  let subBase = ""; // 제목 아래 설명의 앞부분 (화면에 따라 뒤에 사용법을 붙임)
  let openSeq = 0; // 문제를 찾는 동안 창을 닫거나 다른 배지를 누르면 늦은 결과는 버림
  const setSub = (hint) => {
    if (subBase) dlg.querySelector(".t2-qp-sub").textContent = `${subBase} · ${hint}`;
  };
  const MODE_KEY = "khpt_ann_mode";
  let annMode = "all"; // 해설 보기(all) / 해설 끄기(off)
  try {
    if (localStorage.getItem(MODE_KEY) === "off") annMode = "off";
  } catch (_) {}

  // 한 번에 볼 문제 수: 고른 값(colsPref)을 화면 폭이 허락하는 만큼만 사용
  const COLS_KEY = "khpt_qp_cols";
  let colsPref = 1;
  try {
    colsPref = Math.min(3, Math.max(1, Number(localStorage.getItem(COLS_KEY)) || 1));
  } catch (_) {}
  const maxCols = () => (window.innerWidth >= 1360 ? 3 : window.innerWidth >= 960 ? 2 : 1);
  const colsNow = () => Math.max(1, Math.min(colsPref, maxCols(), items.length));
  let shown = 1; // 지금 화면에 놓은 문제 수
  let drawSeq = 0; // 화면을 새로 그릴 때마다 늘림 (늦게 도착한 해설이 다른 화면에 그려지지 않게)

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "t2-qp";
    dlg.dataset.theoryVer = "2";
    dlg.setAttribute("aria-labelledby", "t2v2-qp-title");
    dlg.innerHTML = `
      <div class="t2-qp-head">
        <button type="button" class="t2-qp-back" data-qp="grid" aria-label="뒤로 가기: 문제 목록" hidden>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>목록
        </button>
        <div class="t2-qp-titles">
          <strong id="t2v2-qp-title"></strong>
          <span class="t2-qp-sub"></span>
        </div>
        <div class="t2-qp-mode" role="group" aria-label="해설 표시" hidden>
          <button type="button" data-qp="mode" data-mode="all">해설 보기</button>
          <button type="button" data-qp="mode" data-mode="off">해설 끄기</button>
        </div>
        <div class="t2-qp-mode t2-qp-cols" role="group" aria-label="한 번에 볼 문제 수" hidden>
          <button type="button" data-qp="cols" data-cols="1">1개</button>
          <button type="button" data-qp="cols" data-cols="2">2개</button>
          <button type="button" data-qp="cols" data-cols="3">3개</button>
        </div>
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
          <div class="t2-qp-toast" role="status"></div>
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
      } else if (act === "cols") {
        colsPref = Number(b.dataset.cols);
        try {
          localStorage.setItem(COLS_KEY, String(colsPref));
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
    dlg.addEventListener("wheel", onWheel, { passive: false });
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

  // 처음·끝에서 더 넘기려 할 때 잠깐 떴다 사라지는 안내
  const TOAST_MS = 1500;
  let toastTimer = 0;
  function toast(msg) {
    const el = dlg.querySelector(".t2-qp-toast");
    clearTimeout(toastTimer);
    el.classList.toggle("is-on", !!msg);
    if (!msg) return; // 숨길 때는 글자를 남겨 둔 채 흐려지게
    el.textContent = msg;
    toastTimer = setTimeout(() => {
      el.classList.remove("is-on");
      // 같은 안내를 다음에 다시 읽어 줄 수 있게, 다 사라진 뒤 비움
      toastTimer = setTimeout(() => (el.textContent = ""), 400);
    }, TOAST_MS);
  }

  function showGrid() {
    toast("");
    cur = -1;
    drawSeq++;
    dlg.classList.remove("is-view", "is-multi");
    dlg.querySelector(".t2-qp-mode").hidden = true;
    dlg.querySelector(".t2-qp-cols").hidden = true;
    dlg.querySelector(".t2-qp-grid").hidden = false;
    dlg.querySelector(".t2-qp-view").hidden = true;
    dlg.querySelector(".t2-qp-back").hidden = true;
    setSub("누르면 문제 보기");
    const last = dlg.querySelector(".t2-qp-card.is-last");
    if (last) last.focus({ preventScroll: false });
  }

  const capHtml = (it) =>
    `<b>${esc(label(it))}</b>` + (it.tier === "ref" ? `<span class="t2-qp-cap-tag">선지 등장</span>` : "");

  // 문제 하나를 box 에 그림 (사진 → 해설 데이터가 있으면 단서 표시)
  function draw(box, it, seq) {
    box.classList.toggle("is-fit", !it.shared);
    box.classList.toggle("is-pair", !!it.shared);
    box.classList.remove("is-ann");
    box.innerHTML =
      (it.shared ? imgTag(it.shared.image, { ...it, w: it.shared.width, h: it.shared.height }, "is-shared") : "") +
      imgTag(it.image, it, "is-q");
    // 단서 표시 (공통 지문 문제는 지문 | 문제 두 칸 위치가 준비된 것만)
    if (!window.KHPT_Ann2) return;
    window.KHPT_Ann2.load(it.id).then((ann) => {
      if (!ann || seq !== drawSeq || !dlg.open) return;
      if (it.shared && !(ann.lay && ann.lay.shared)) return;
      const modeBar = dlg.querySelector(".t2-qp-mode");
      modeBar.hidden = false;
      modeBar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === annMode)));
      box.classList.add("is-ann");
      box.innerHTML = '<div class="ann-host"></div>';
      window.KHPT_Ann2.render(box.firstElementChild, {
        ann,
        src: `data/${it.image}`,
        alt: `${label(it)} 문제`,
        keywords: curGroups,
        rel: (curRel && curRel[it.id]) || null,
        wholeChoice: curWhole,
        title: dlg.querySelector("#t2v2-qp-title").textContent,
        mode: annMode,
        inline: true,
        compact: shown > 1,
      });
    });
  }

  function showOne(i) {
    if (!items.length) return;
    shown = colsNow();
    // 묶음 단위로 넘김 (3개 보기: 1~3, 4~5) — 고른 문제가 든 묶음의 첫 문제부터
    cur = Math.floor(Math.max(0, Math.min(items.length - 1, i)) / shown) * shown;
    const seq = ++drawSeq;
    const page = items.slice(cur, cur + shown);
    const multi = shown > 1;
    dlg.classList.add("is-view");
    dlg.classList.toggle("is-multi", multi);
    dlg.querySelector(".t2-qp-grid").hidden = true;
    dlg.querySelector(".t2-qp-view").hidden = false;
    dlg.querySelector(".t2-qp-back").hidden = false;
    setSub("← → · 휠로 이동");
    dlg.querySelector(".t2-qp-mode").hidden = true;
    const colsBar = dlg.querySelector(".t2-qp-cols");
    colsBar.hidden = maxCols() < 2 || items.length < 2;
    colsBar.querySelectorAll("button").forEach((b) => {
      b.hidden = Number(b.dataset.cols) > maxCols();
      b.setAttribute("aria-pressed", String(Number(b.dataset.cols) === Math.min(colsPref, maxCols())));
    });
    const box = dlg.querySelector(".t2-qp-imgs");
    box.className = multi ? "t2-qp-imgs is-multi" : "t2-qp-imgs";
    if (multi) {
      box.innerHTML = page
        // 지문을 함께 쓰는 문제는 지문 | 문제가 있어 두 칸을 차지함 (3개 보기가 4칸처럼)
        .map((it) => `<div class="t2-qp-slot${it.shared ? " is-wide" : ""}"><div class="t2-qp-imgs"></div><div class="t2-qp-slot-cap">${capHtml(it)}</div></div>`)
        .join("") +
        // 마지막 묶음이 덜 차도 칸 크기는 같게 (남는 자리는 비움)
        '<div class="t2-qp-slot is-blank" aria-hidden="true"></div>'.repeat(shown - page.length);
      box.querySelectorAll(".t2-qp-slot > .t2-qp-imgs").forEach((b, k) => draw(b, page[k], seq));
    } else {
      draw(box, page[0], seq);
    }
    const range = page.length > 1 ? `${cur + 1}–${cur + page.length}` : `${cur + 1}`;
    dlg.querySelector(".t2-qp-cap").innerHTML = multi
      ? `<span class="num">${range} / ${items.length}</span>`
      : `${capHtml(page[0])}<span class="num">${cur + 1} / ${items.length}</span>`;
    box.scrollTop = 0;
    dlg.querySelectorAll(".t2-qp-card").forEach((c, k) => c.classList.toggle("is-last", k === cur));
    // 처음·끝에서는 화살표를 흐리게 (누르면 안내가 뜨도록 disabled 대신 aria-disabled)
    const prev = dlg.querySelector(".t2-qp-nav.is-prev");
    const next = dlg.querySelector(".t2-qp-nav.is-next");
    prev.hidden = next.hidden = items.length <= shown;
    prev.setAttribute("aria-disabled", String(cur <= 0));
    next.setAttribute("aria-disabled", String(cur + shown >= items.length));
    dlg.querySelector(".t2-qp-view").focus({ preventScroll: true });
  }

  const go = (d) => {
    if (cur < 0) return;
    const n = cur + d * shown; // 다음 · 이전 묶음, 처음·끝에서 멈춤
    if (n >= 0 && n < items.length) {
      toast("");
      showOne(n);
    } else toast(d < 0 ? "첫 페이지입니다" : "마지막 페이지입니다");
  };

  // 마우스 휠로 넘기기: 아래(오른쪽) = 다음, 위(왼쪽) = 이전
  //  - 한 번 굴리면 한 쪽. 터치패드처럼 잘게 이어지는 신호는 한 묶음으로 보고 한 번만 넘김
  //  - 화면 안에 스크롤할 내용이 남아 있으면(좁은 화면의 해설 등) 그것부터 스크롤
  const WHEEL = { last: 0, turned: 0, sum: 0, done: false };
  function canScroll(el, view, dy) {
    for (; el && el !== view; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 2 || !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
      if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
  }
  function onWheel(e) {
    if (cur < 0 || e.ctrlKey) return; // 목록 화면 · 확대/축소 동작은 그대로
    const view = e.target.closest && e.target.closest(".t2-qp-view");
    if (!view) return;
    const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const d = raw * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
    if (!d) return;
    const now = performance.now();
    if (now - WHEEL.last > 200) {
      WHEEL.sum = 0;
      WHEEL.done = false;
    }
    WHEEL.last = now;
    if (canScroll(e.target, view, d)) {
      WHEEL.done = true; // 내용을 스크롤하던 동작이 끝에 닿자마자 넘어가지 않게
      WHEEL.turned = now;
      return;
    }
    e.preventDefault();
    // 이미 넘긴 동작이면, 잠시 지난 뒤의 큰 신호(휠 한 칸)만 다시 받음
    if (WHEEL.done && !(now - WHEEL.turned > 450 && Math.abs(d) >= 80)) return;
    if (WHEEL.sum * d < 0) WHEEL.sum = 0;
    WHEEL.sum += d;
    if (Math.abs(WHEEL.sum) < 40) return;
    go(WHEEL.sum > 0 ? 1 : -1);
    WHEEL.sum = 0;
    WHEEL.done = true;
    WHEEL.turned = now;
  }

  // 창 폭이 바뀌어 놓을 수 있는 문제 수나 PC/모바일 전환(720px 경계)이 달라지면 다시 그림
  let lastWide = window.matchMedia("(min-width: 721px)").matches;
  window.addEventListener("resize", () => {
    const nowWide = window.matchMedia("(min-width: 721px)").matches;
    const modeChanged = nowWide !== lastWide;
    lastWide = nowWide;
    if (dlg && dlg.open && cur >= 0 && (colsNow() !== shown || modeChanged)) showOne(cur);
  });

  async function open(badge) {
    ensureDialog();
    const title = titleFor(badge);
    dlg.querySelector("#t2v2-qp-title").textContent = title;
    const seq = ++openSeq;
    subBase = "";
    items = [];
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
    if (seq !== openSeq || !dlg.open) return;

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
      subBase = `관련 기출 ${items.length}문제 (직접 출제 ${coreItems.length} · 선지 등장 ${refItems.length})`;
    } else if (refItems.length && !coreItems.length) {
      subBase = `관련 기출 ${items.length}문제 (선지 등장)`;
    } else {
      subBase = `관련 기출 ${items.length}문제`;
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
    if (items.length) showOne(0); // 문제를 먼저 보여 줌 (목록은 '← 목록')
  }

  // ---------- 배지 연결 ----------
  document.addEventListener("click", (e) => {
    const badge = e.target.closest && e.target.closest(".t2-freq[data-qp-ready]");
    if (!badge || !usable(badge)) return;
    e.preventDefault();
    e.stopPropagation();
    open(badge);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const badge = e.target;
    if (!(badge instanceof HTMLElement) || !badge.hasAttribute("data-qp-ready") || !usable(badge)) return;
    e.preventDefault();
    open(badge);
  });

  function syncBadgeCounts() {
    if (!window.__KHPT_BADGE_MAP2__) return;
    const topic = topicInfo();
    if (!topic) return;
    document.querySelectorAll('.t2-page[data-theory-ver="2"] .t2-freq[data-qp-ready]').forEach((b) => {
      if (b.dataset.qpSynced === topic.id || b.classList.contains("t2-trap-q")) return;
      const entry = lookupMapped(b, topic);
      if (!entry) return;
      const total = entry.c.length + entry.r.length;
      if (!total) return;
      b.classList.remove("is-empty");
      b.dataset.qpSynced = topic.id;
      const numEl = b.querySelector(".t2-freq-num");
      if (numEl) numEl.textContent = `${total}회`;
      const lv = total >= 10 ? 3 : total >= 5 ? 2 : 1;
      b.classList.remove("lv-0", "lv-1", "lv-2", "lv-3");
      b.classList.add(`lv-${lv}`);
      const card = b.closest(".t2-def, .t2-clue");
      if (card) card.classList.toggle("is-hot", lv === 3);
      const isCompact = !!b.closest(".t2-sm-row, .t2-cmp, .t2-art, .t2-ag-item, .t2-ag-head");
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

  // 함정 상자: 연결표에 문제가 있는 상자만 제목 오른쪽에 버튼을 붙임
  function addTrapButtons() {
    const topic = topicInfo();
    if (!window.__KHPT_BADGE_MAP2__ || !topic) return;
    document.querySelectorAll('.t2-page[data-theory-ver="2"] .t2-trap-title').forEach((title) => {
      if (title.querySelector(".t2-trap-q")) return;
      const key = trapKey(title, topic);
      const e = key && window.__KHPT_BADGE_MAP2__[key];
      const total = e ? e.c.length + e.r.length : 0;
      if (!total) return;
      const desc = `이 함정이 함께 나온 기출 ${total}문제`;
      title.insertAdjacentHTML(
        "beforeend",
        `<span class="t2-freq t2-trap-q" title="${desc}"><span class="t2-freq-num num">함정 기출 ${total}문제</span><span class="sr-only">${desc}</span></span>`
      );
    });
  }

  let mapRequested = false;
  function mark() {
    const page = document.querySelector('.t2-page[data-theory-ver="2"]');
    if (!page) return;
    if (!window.__KHPT_BADGE_MAP2__) {
      if (!mapRequested) {
        mapRequested = true;
        loadBadgeMap().then(mark).catch(() => {});
      }
      return;
    }
    const topic = topicInfo();
    if (!topic) return;
    addTrapButtons();
    page.querySelectorAll(".t2-freq:not([data-qp-ready])").forEach((b) => {
      if (!usable(b)) return;
      const entry = lookupMapped(b, topic);
      const total = entry ? entry.c.length + entry.r.length : 0;
      if (!total) return;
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
    syncBadgeCounts();
  }

  const start = () => {
    const app = document.getElementById("app") || document.body;
    new MutationObserver(mark).observe(app, { childList: true, subtree: true });
    mark();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
