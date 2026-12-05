(() => {
  "use strict";

  const STORAGE_KEY = "khpt_v3_state_v1";
  const CIRCLED = ["", "①", "②", "③", "④", "⑤"];
  const NUM_FMT = new Intl.NumberFormat("ko-KR");

  // ================= 1.8px UNIFIED INLINE SVG ICONS =================
  const IC = {
    back: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    next: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    sun: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>`,
    star: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.7 12 17.6 6.2 20.7 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8"/></svg>`,
    starFill: `<svg class="ic ic-fill" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.7 12 17.6 6.2 20.7 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8"/></svg>`,
    backup: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 11l4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
    check: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
    alert: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>`,
    barChart: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>`,
    chevDown: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
    zoom: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg>`,
  };

  // ================= STATE =================
  function defaultStore() {
    return {
      version: 3,
      theme: "light",
      lastExamId: null,
      exams: {},
      bookmarks: {},
      memos: {},
      solved: {},
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultStore();
      return Object.assign(defaultStore(), JSON.parse(raw));
    } catch {
      return defaultStore();
    }
  }

  let store = loadStore();

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      showToast("브라우저 저장 공간이 제한되어 기록이 저장되지 않을 수 있습니다.");
    }
  }

  const ui = {
    view: "home", // 'home' | 'study' | 'result'
    homeTab: "all", // 'all' | 'units' | 'theory' | 'theory2' | 'artifacts' | 'wrong' | 'bookmarks' | 'corpus'
    openEraId: null, // currently expanded era accordion in 'units' tab
    theoryId: "03-3", // active theory topic ID
    theory2Id: null, // active theory2 topic ID (null = follow theoryId or first available)
    artifactEra: "all",
    artifactCat: "all",
    artifactSearch: "",
    artifactSort: "era", // 'era' | 'freq'
    corpusEraId: "01",
    corpusThemeId: "all",
    corpusKind: "all", // 'all' | 'stimulus' | 'choice' | 'artifact' | 'moved'
    corpusSearch: "",
    session: null,
    sharedCollapsed: false,
    navGridOpen: false,
    resultFilter: "all",
  };

  const examCache = new Map();
  const corpusCache = new Map();
  let manifest = null;
  let unitsDb = null;
  let corpusMeta = null;
  let theoryDb = null;
  let theory2Db = null;
  let artifactsDb = null;

  function loadCorpusEra(eraId) {
    if (corpusCache.has(eraId)) return Promise.resolve(corpusCache.get(eraId));
    if (window.__KHPT_CORPUS_ERAS__ && window.__KHPT_CORPUS_ERAS__[eraId]) {
      corpusCache.set(eraId, window.__KHPT_CORPUS_ERAS__[eraId]);
      return Promise.resolve(window.__KHPT_CORPUS_ERAS__[eraId]);
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `data/bundle/corpus-${eraId}.js`;
      script.async = true;
      script.onload = () => {
        const data = window.__KHPT_CORPUS_ERAS__ && window.__KHPT_CORPUS_ERAS__[eraId];
        if (!data) {
          reject(new Error(`${eraId} 시대 텍스트 데이터를 불러오지 못했습니다.`));
          return;
        }
        corpusCache.set(eraId, data);
        resolve(data);
      };
      script.onerror = () => reject(new Error(`data/bundle/corpus-${eraId}.js 파일을 불러오지 못했습니다.`));
      document.head.appendChild(script);
    });
  }

  function loadExamData(examId) {
    if (examCache.has(examId)) return Promise.resolve(examCache.get(examId));
    if (window.__KHPT_EXAMS__ && window.__KHPT_EXAMS__[examId]) {
      examCache.set(examId, window.__KHPT_EXAMS__[examId]);
      return Promise.resolve(window.__KHPT_EXAMS__[examId]);
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `data/bundle/exam-${examId}.js`;
      script.async = true;
      script.onload = () => {
        const data = window.__KHPT_EXAMS__ && window.__KHPT_EXAMS__[examId];
        if (!data) {
          reject(new Error(`제${examId}회 데이터를 불러오지 못했습니다.`));
          return;
        }
        examCache.set(examId, data);
        resolve(data);
      };
      script.onerror = () => reject(new Error(`제${examId}회 파일을 불러오지 못했습니다.`));
      document.head.appendChild(script);
    });
  }

  // ================= HELPERS =================
  function qKey(examId, num) {
    return `${examId}-${String(num).padStart(2, "0")}`;
  }

  function isAnswerCorrect(q, choice) {
    if (!choice) return false;
    if (Array.isArray(q.acceptedAnswers)) return q.acceptedAnswers.includes(choice);
    return q.answer === choice;
  }

  function formatAnswerLabel(q) {
    if (q.specialRuling === "all_correct") return "전원 정답 (정답 없음)";
    if (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 1) {
      return q.acceptedAnswers.map((n) => CIRCLED[n]).join(", ");
    }
    return CIRCLED[q.answer] || String(q.answer);
  }

  function gradeFromScore(score) {
    if (score >= 80) return { label: "1급", pass: true, desc: "심화 1급 기준(80점 이상) 달성" };
    if (score >= 70) return { label: "2급", pass: true, desc: "심화 2급 기준(70점 이상) 달성" };
    if (score >= 60) return { label: "3급", pass: true, desc: "심화 3급 기준(60점 이상) 달성" };
    return { label: "미달", pass: false, desc: `3급 합격(60점)까지 ${60 - score}점 부족` };
  }

  function getExamProgress(examId) {
    if (!store.exams[examId]) {
      store.exams[examId] = { currentIndex: 0, answers: {} };
    }
    return store.exams[examId];
  }

  function computeExamStats(examId) {
    const prog = store.exams[examId];
    if (!prog || !prog.answers) {
      return { answered: 0, checked: 0, correct: 0, wrong: 0, score: 0 };
    }
    let answered = 0;
    let checked = 0;
    let correct = 0;
    let wrong = 0;
    let score = 0;
    for (const a of Object.values(prog.answers)) {
      if (a.choice) answered++;
      if (a.checked) {
        checked++;
        if (a.correct) {
          correct++;
          score += a.points || 0;
        } else {
          wrong++;
        }
      }
    }
    return { answered, checked, correct, wrong, score };
  }

  function getWrongKeys() {
    return Object.entries(store.solved)
      .filter(([, v]) => v && v.correct === false)
      .sort((a, b) => (b[1].examId - a[1].examId) || (a[1].number - b[1].number))
      .map(([k]) => k);
  }

  function getBookmarkKeys() {
    return Object.keys(store.bookmarks)
      .filter((k) => store.bookmarks[k])
      .sort((a, b) => {
        const [ae, an] = a.split("-").map(Number);
        const [be, bn] = b.split("-").map(Number);
        return (be - ae) || (an - bn);
      });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function applyTheme() {
    const isDark = store.theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    const meta = document.getElementById("meta-theme-color");
    if (meta) meta.setAttribute("content", isDark ? "#0F1614" : "#F5F7F3");
  }

  function toggleTheme() {
    store.theme = store.theme === "dark" ? "light" : "dark";
    applyTheme();
    saveStore();
    render();
  }

  function computeKeysSolvedStats(keys) {
    let solved = 0;
    let correct = 0;
    for (const k of keys) {
      const rec = store.solved[k];
      if (rec) {
        solved++;
        if (rec.correct) correct++;
      }
    }
    return { total: keys.length, solved, correct };
  }

  function resolveUnitSpec(unitId) {
    if (!unitsDb || !unitId) return null;
    if (unitId.startsWith("era-")) {
      const eid = unitId.slice(4);
      const era = unitsDb.eras.find((e) => e.id === eid);
      if (!era) return null;
      return {
        id: unitId,
        kicker: `단원별 학습 · ${era.range}`,
        title: `${era.name} 전체`,
        keys: era.questions,
      };
    }
    const sp = unitsDb.specialThemes.find((s) => s.id === unitId);
    if (sp) {
      return {
        id: unitId,
        kicker: "약점 집중 · 특수 테마",
        title: sp.name,
        keys: sp.questions,
      };
    }
    for (const era of unitsDb.eras) {
      const th = era.themes.find((t) => t.id === unitId);
      if (th) {
        return {
          id: unitId,
          kicker: `단원별 학습 · ${era.name}`,
          title: th.name,
          keys: th.questions,
        };
      }
    }
    return null;
  }

  // ================= HASH ROUTING (Browser Back/Forward Support) =================
  let isApplyingRoute = false;
  let lastAppliedHash = "";

  function computeCurrentHash() {
    if (ui.view === "home") {
      if (ui.homeTab === "units") return "#units";
      if (ui.homeTab === "theory") return ui.theoryId ? `#theory/${ui.theoryId}` : "#theory";
      if (ui.homeTab === "theory2") return ui.theory2Id ? `#theory2/${ui.theory2Id}` : "#theory2";
      if (ui.homeTab === "artifacts") return ui.artifactEra && ui.artifactEra !== "all" ? `#artifacts/${ui.artifactEra}` : "#artifacts";
      if (ui.homeTab === "wrong") return "#wrong";
      if (ui.homeTab === "bookmarks") return "#bookmarks";
      if (ui.homeTab === "corpus") {
        return ui.corpusThemeId && ui.corpusThemeId !== "all"
          ? `#corpus/${ui.corpusEraId}/${ui.corpusThemeId}`
          : `#corpus/${ui.corpusEraId}`;
      }
      return "#home";
    }
    if (ui.view === "study" && ui.session) {
      if (ui.session.type === "exam") {
        const it = getCurrentItem();
        return `#exam/${ui.session.examId}/${it ? it.number : 1}`;
      }
      if (ui.session.type === "unit" && ui.session.unitId) {
        return `#unit/${ui.session.unitId}`;
      }
      if (ui.session.type === "artifact" && ui.session.unitId) {
        return `#artifact/${ui.session.unitId}`;
      }
      if (ui.session.type === "custom" && ui.session.unitId) {
        return `#questions/${ui.session.unitId}/${encodeURIComponent(ui.session.title || "관련 기출")}`;
      }
      return `#study/${ui.session.type}`;
    }
    if (ui.view === "result" && ui.session && ui.session.type === "exam") {
      return `#result/${ui.session.examId}`;
    }
    return "#home";
  }

  function syncHash(push = true) {
    if (isApplyingRoute) return;
    const target = computeCurrentHash();
    if (location.hash !== target) {
      if (push) history.pushState(null, "", target);
      else history.replaceState(null, "", target);
    }
    lastAppliedHash = location.hash || target;
  }

  async function applyHashRoute(force = false) {
    const rawHash = location.hash || "#home";
    if (!force && rawHash === lastAppliedHash) return;
    isApplyingRoute = true;
    try {
      const h = rawHash.replace(/^#/, "");
      if (!h || h === "home") {
        ui.view = "home";
        ui.homeTab = "all";
        render();
        if (!location.hash) history.replaceState(null, "", "#home");
      } else if (h === "units" || h === "wrong" || h === "bookmarks") {
        ui.view = "home";
        ui.homeTab = h;
        render();
      } else if (h === "theory" || h.startsWith("theory/")) {
        const tid = h.split("/")[1] || "";
        const availableIds = theoryDb ? Object.keys(theoryDb.notes || {}) : [];
        ui.view = "home";
        ui.homeTab = "theory";
        ui.theoryId = availableIds.includes(tid) ? tid : availableIds[0] || "03-3";
        render();
      } else if (h === "theory2" || h.startsWith("theory2/")) {
        const pathOnly = h.split("?")[0];
        const tid = pathOnly.split("/")[1] || "";
        const availableIds = theory2Db ? Object.keys(theory2Db.notes || {}) : [];
        ui.view = "home";
        ui.homeTab = "theory2";
        ui.theory2Id = availableIds.includes(tid) ? tid : availableIds[0] || "01-1";
        render();
      } else if (h === "artifacts" || h.startsWith("artifacts/")) {
        const eid = h.split("/")[1] || "all";
        const validEra = artifactsDb && artifactsDb.eras.some((e) => e.id === eid) ? eid : "all";
        ui.view = "home";
        ui.homeTab = "artifacts";
        ui.artifactEra = validEra;
        render();
      } else if (h === "corpus" || h.startsWith("corpus/")) {
        const parts = h.split("/");
        const eid = parts[1] && corpusMeta && corpusMeta.eras.some((e) => e.id === parts[1]) ? parts[1] : "01";
        const tid = parts[2] || "all";
        ui.view = "home";
        ui.homeTab = "corpus";
        ui.corpusEraId = eid;
        ui.corpusThemeId = tid;
        render();
        if (corpusMeta) {
          await loadCorpusEra(eid);
          render();
        }
      } else if (h === "study/wrong") {
        const keys = getWrongKeys();
        if (keys.length) await startCollection("wrong", keys, 0, null, { fromRoute: true });
        else {
          ui.view = "home";
          ui.homeTab = "wrong";
          render();
        }
      } else if (h === "study/bookmarks") {
        const keys = getBookmarkKeys();
        if (keys.length) await startCollection("bookmarks", keys, 0, null, { fromRoute: true });
        else {
          ui.view = "home";
          ui.homeTab = "bookmarks";
          render();
        }
      } else {
        const mUnit = h.match(/^unit\/([a-z0-9-]+)$/);
        const mArt = h.match(/^artifact\/(art-\d+)$/);
        const mQs = h.match(/^questions\/([^/]+)(?:\/(.+))?$/);
        const mExam = h.match(/^exam\/(\d+)(?:\/(\d+))?$/);
        const mRes = h.match(/^result\/(\d+)$/);
        if (mUnit && resolveUnitSpec(mUnit[1])) {
          await startUnit(mUnit[1], { fromRoute: true });
        } else if (mArt && artifactsDb && artifactsDb.items.some((a) => a.id === mArt[1])) {
          await startArtifactQuestions(mArt[1], { fromRoute: true });
        } else if (mQs) {
          let qRaw = mQs[1];
          try { qRaw = decodeURIComponent(qRaw); } catch {}
          let qTitle = "관련 기출 풀기";
          if (mQs[2]) {
            try { qTitle = decodeURIComponent(mQs[2]); } catch { qTitle = mQs[2]; }
          }
          await startQuestionList(qRaw, qTitle, "이론정리 · 유물 기출", { fromRoute: true });
        } else if (mExam && manifest.exams.some((e) => e.id === Number(mExam[1]))) {
          const eid = Number(mExam[1]);
          const qnum = mExam[2] ? Math.max(1, Math.min(50, Number(mExam[2]))) : null;
          await startExam(eid, Object.assign({ fromRoute: true }, qnum ? { index: qnum - 1 } : {}));
        } else if (mRes && manifest.exams.some((e) => e.id === Number(mRes[1]))) {
          await startExam(Number(mRes[1]), { view: "result", fromRoute: true });
        } else {
          ui.view = "home";
          ui.homeTab = "all";
          render();
        }
      }
      lastAppliedHash = location.hash || "#home";
    } finally {
      isApplyingRoute = false;
    }
  }

  // ================= MODALS & COMMAND PALETTE =================
  function openLightbox(src, caption) {
    const dlg = document.getElementById("lightbox");
    document.getElementById("lightbox-img").src = src;
    document.getElementById("lightbox-caption").textContent = caption;
    if (!dlg.open) dlg.showModal();
  }

  function askConfirm(title, message, okLabel = "확인") {
    return new Promise((resolve) => {
      const dlg = document.getElementById("confirm-dialog");
      document.getElementById("confirm-title").textContent = title;
      document.getElementById("confirm-message").textContent = message;
      const btnOk = document.getElementById("confirm-ok");
      const btnCancel = document.getElementById("confirm-cancel");
      btnOk.textContent = okLabel;
      const cleanup = (val) => {
        btnOk.onclick = null;
        btnCancel.onclick = null;
        dlg.oncancel = null;
        if (dlg.open) dlg.close();
        resolve(val);
      };
      btnOk.onclick = () => cleanup(true);
      btnCancel.onclick = () => cleanup(false);
      dlg.oncancel = (e) => {
        e.preventDefault();
        cleanup(false);
      };
      dlg.showModal();
    });
  }

  // ================= SESSIONS =================
  async function startExam(examId, opts = {}) {
    try {
      const data = await loadExamData(examId);
      const prog = getExamProgress(examId);
      if (opts.reset) {
        prog.answers = {};
        prog.currentIndex = 0;
      }

      store.lastExamId = examId;
      saveStore();

      const spMap = new Map((data.sharedPassages || []).map((sp) => [sp.id, sp]));
      const items = data.questions.map((q) => ({
        examId: data.id,
        number: q.number,
        q,
        sharedPassage: q.sharedPassageId ? spMap.get(q.sharedPassageId) || null : null,
      }));

      let startIdx = typeof opts.index === "number" ? opts.index : prog.currentIndex || 0;
      if (startIdx < 0 || startIdx >= items.length) startIdx = 0;

      ui.session = {
        type: "exam",
        examId: data.id,
        title: data.shortTitle,
        fullTitle: data.title,
        data,
        items,
        index: startIdx,
      };
      ui.sharedCollapsed = false;
      ui.view = opts.view === "result" ? "result" : "study";
      render();
      if (!opts.fromRoute) syncHash(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      showToast(err.message || "회차 데이터를 불러오지 못했습니다.");
    }
  }

  async function startCollection(type, keys, startIndex = 0, meta = null, opts = {}) {
    if (!keys.length) {
      showToast(type === "wrong" ? "복습할 오답 문항이 없습니다." : type === "bookmarks" ? "북마크한 문항이 없습니다." : "이 단원에 문항이 없습니다.");
      return;
    }
    try {
      const uniqueIds = [...new Set(keys.map((k) => Number(k.split("-")[0])))];
      await Promise.all(uniqueIds.map((eid) => loadExamData(eid)));

      const items = [];
      for (const k of keys) {
        const [eid, num] = k.split("-").map(Number);
        const data = examCache.get(eid);
        if (!data) continue;
        const q = data.questions.find((x) => x.number === num);
        if (!q) continue;
        const sp = q.sharedPassageId
          ? (data.sharedPassages || []).find((s) => s.id === q.sharedPassageId) || null
          : null;
        items.push({ examId: eid, number: num, q, sharedPassage: sp });
      }
      if (!items.length) return;

      ui.session = {
        type,
        unitId: meta ? meta.id : null,
        kicker: meta ? meta.kicker : "오늘의 한국사 학습",
        title: meta ? meta.title : type === "wrong" ? "오답 모아 풀기" : "북마크 모아 풀기",
        items,
        index: Math.min(Math.max(0, startIndex), items.length - 1),
        tempAnswers: {},
      };
      ui.sharedCollapsed = false;
      ui.view = "study";
      render();
      if (!opts.fromRoute) syncHash(true);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      showToast(err.message || "문항을 불러오지 못했습니다.");
    }
  }

  async function startUnit(unitId, opts = {}) {
    const spec = resolveUnitSpec(unitId);
    if (!spec) {
      showToast("단원 데이터를 찾지 못했습니다.");
      return;
    }
    // Start at first unsolved question in this unit (or 0 if all solved/none solved)
    const firstUnsolved = spec.keys.findIndex((k) => !store.solved[k]);
    const startIdx = firstUnsolved >= 0 ? firstUnsolved : 0;
    await startCollection("unit", spec.keys, startIdx, spec, opts);
  }

  async function startArtifactQuestions(artId, opts = {}) {
    const art = artifactsDb && artifactsDb.items.find((a) => a.id === artId);
    if (!art || !art.questions || !art.questions.length) {
      showToast("연결된 기출문제를 찾지 못했습니다.");
      return;
    }
    const spec = {
      id: art.id,
      kicker: `유물 도감 · ${art.eraName}`,
      title: `${art.name} 관련 기출`,
      keys: art.questions,
    };
    await startCollection("artifact", art.questions, 0, spec, opts);
  }

  async function startQuestionList(rawKeys, title = "관련 기출 풀기", kicker = "이론정리 · 유물 기출", opts = {}) {
    const list = Array.isArray(rawKeys) ? rawKeys : String(rawKeys || "").split(",");
    const keys = [...new Set(list.map((s) => String(s).trim()).filter((k) => /^\d+-\d+$/.test(k)))];
    if (!keys.length) {
      showToast("연결된 기출문제를 찾지 못했습니다.");
      return;
    }
    const spec = {
      id: keys.join(","),
      kicker,
      title,
      keys,
    };
    await startCollection("custom", keys, 0, spec, opts);
  }

  function goHome(tab) {
    if (tab) ui.homeTab = tab;
    ui.view = "home";
    render();
    syncHash(true);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // ================= ANSWER ACTIONS =================
  function getCurrentItem() {
    return ui.session ? ui.session.items[ui.session.index] : null;
  }

  function getItemAnswerRecord(item) {
    if (!ui.session || !item) return null;
    if (ui.session.type === "exam") return getExamProgress(ui.session.examId).answers[item.number] || null;
    return ui.session.tempAnswers[qKey(item.examId, item.number)] || null;
  }

  function setChoice(choice) {
    const item = getCurrentItem();
    if (!item || !ui.session) return;
    const existing = getItemAnswerRecord(item);
    if (existing && existing.checked) return;
    const payload = { choice, checked: false, correct: false, points: item.q.points, updatedAt: Date.now() };
    if (ui.session.type === "exam") {
      getExamProgress(ui.session.examId).answers[item.number] = payload;
      saveStore();
    } else {
      ui.session.tempAnswers[qKey(item.examId, item.number)] = payload;
    }
    render();
  }

  function checkCurrentAnswer() {
    const item = getCurrentItem();
    if (!item || !ui.session) return;
    const rec = getItemAnswerRecord(item);
    if (!rec || !rec.choice) {
      showToast("먼저 답 번호(①~⑤)를 선택해 주세요.");
      return;
    }
    if (rec.checked) return;

    const correct = isAnswerCorrect(item.q, rec.choice);
    rec.checked = true;
    rec.correct = correct;
    rec.points = item.q.points;
    rec.updatedAt = Date.now();

    store.solved[qKey(item.examId, item.number)] = {
      examId: item.examId,
      number: item.number,
      choice: rec.choice,
      correct,
      updatedAt: rec.updatedAt,
    };
    saveStore();
    render();
  }

  function jumpTo(index) {
    if (!ui.session || index < 0 || index >= ui.session.items.length) return;
    ui.session.index = index;
    ui.sharedCollapsed = false;
    if (ui.session.type === "exam") {
      getExamProgress(ui.session.examId).currentIndex = index;
      saveStore();
    }
    ui.view = "study";
    render();
    syncHash(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function jumpToNextUnanswered() {
    if (!ui.session) return;
    const n = ui.session.items.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (ui.session.index + offset) % n;
      const it = ui.session.items[idx];
      const rec = getItemAnswerRecord(it);
      if (!(rec && rec.checked)) {
        jumpTo(idx);
        return;
      }
    }
    showToast("모든 문항을 다 풀었습니다.");
  }

  function toggleBookmark(examId, num) {
    const key = qKey(examId, num);
    if (store.bookmarks[key]) {
      delete store.bookmarks[key];
      showToast(`제${examId}회 ${num}번 북마크를 해제했습니다.`);
    } else {
      store.bookmarks[key] = true;
      showToast(`제${examId}회 ${num}번을 북마크에 저장했습니다.`);
    }
    saveStore();
    render();
  }

  // ================= HEADER =================
  function renderHeader(wide = false, innerClass = "") {
    const themeIcon = store.theme === "dark" ? IC.sun : IC.moon;
    const themeAria = store.theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환";

    return `
      <header class="site-header ${wide ? "is-wide" : ""}">
        <div class="site-header-inner ${innerClass}">
          <a class="brand" href="#home" data-action="go-home" aria-label="한국사 기출 학습 홈">
            <span class="brand-mark" aria-hidden="true">史</span>
            <span>한국사 기출 학습</span>
          </a>
          <div class="header-right">
            <span class="header-meta">한국사능력검정시험 · 심화 61–81회</span>
            <button type="button" class="icon-btn" data-action="open-backup" aria-label="학습 기록 백업 및 복원">
              ${IC.backup}
              <span class="hide-sm">기록 백업</span>
            </button>
            <button type="button" class="icon-btn icon-only" data-action="toggle-theme" aria-label="${themeAria}">
              ${themeIcon}
            </button>
          </div>
        </div>
      </header>
    `;
  }

  // ================= HOME VIEW =================
  async function openCorpusTab(eraId, themeId = "all", push = true) {
    const eid = eraId || ui.corpusEraId || "01";
    ui.view = "home";
    ui.homeTab = "corpus";
    ui.corpusEraId = eid;
    ui.corpusThemeId = themeId;
    render();
    syncHash(push);
    if (corpusMeta && !corpusCache.has(eid)) {
      try {
        await loadCorpusEra(eid);
        if (ui.view === "home" && ui.homeTab === "corpus" && ui.corpusEraId === eid) {
          render();
        }
      } catch (err) {
        showToast(err.message || "텍스트 데이터를 불러오지 못했습니다.");
      }
    }
  }

  function renderCorpusTab() {
    if (!corpusMeta) {
      return `<section class="collection-card"><div class="empty-state"><h3>시대별 텍스트 데이터를 찾지 못했습니다</h3><p><code>data/bundle/corpus-meta.js</code> 파일을 확인해 주세요.</p></div></section>`;
    }
    const eraMeta = corpusMeta.eras.find((e) => e.id === ui.corpusEraId) || corpusMeta.eras[0];
    const eraData = corpusCache.get(eraMeta.id);

    const eraPillsHtml = corpusMeta.eras
      .map(
        (e) => `
          <button type="button" class="corpus-pill ${e.id === eraMeta.id ? "is-active" : ""}" data-action="corpus-era" data-era="${e.id}">
            <span class="corpus-pill-num num">${e.id}</span>
            <span>${escapeHtml(e.name)}</span>
            <span class="corpus-pill-cnt num">${e.count}</span>
          </button>
        `
      )
      .join("");

    const themePillsHtml = `
      <button type="button" class="corpus-sub-pill ${ui.corpusThemeId === "all" ? "is-active" : ""}" data-action="corpus-theme" data-theme="all">
        전체 <span class="num">${eraMeta.count}</span>
      </button>
      ${eraMeta.themes
        .map(
          (t) => `
            <button type="button" class="corpus-sub-pill ${ui.corpusThemeId === t.id ? "is-active" : ""}" data-action="corpus-theme" data-theme="${t.id}">
              <span class="num">${t.id}</span> ${escapeHtml(t.name)} <span class="num">(${t.count})</span>
            </button>
          `
        )
        .join("")}
    `;

    let listHtml = "";
    if (!eraData) {
      listHtml = `<div class="collection-card"><div class="empty-state"><p>${escapeHtml(eraMeta.name)} 텍스트 데이터를 불러오는 중…</p></div></div>`;
    } else {
      const themeNameLookup = new Map();
      for (const e of corpusMeta.eras) {
        for (const t of e.themes) themeNameLookup.set(t.id, t.name);
      }

      let rawItems = [];
      if (ui.corpusThemeId === "all") {
        for (const t of eraData.themes) rawItems.push(...t.items);
      } else {
        const th = eraData.themes.find((t) => t.id === ui.corpusThemeId);
        if (th) rawItems = th.items.slice();
      }

      const cntStim = rawItems.filter((x) => x.kind === "stimulus" || x.kind === "shared").length;
      const cntChoice = rawItems.filter((x) => x.kind === "choice" || x.kind === "choice-symbol").length;
      const cntArt = rawItems.filter((x) => x.kind === "artifact").length;
      const cntMoved = rawItems.filter((x) => x.movedFromParent).length;

      const q = ui.corpusSearch.trim().toLowerCase();
      const filtered = rawItems.filter((it) => {
        if (ui.corpusKind === "stimulus" && it.kind !== "stimulus" && it.kind !== "shared") return false;
        if (ui.corpusKind === "choice" && it.kind !== "choice" && it.kind !== "choice-symbol") return false;
        if (ui.corpusKind === "artifact" && it.kind !== "artifact") return false;
        if (ui.corpusKind === "moved" && !it.movedFromParent) return false;
        if (q) {
          const hay = `${it.text || ""} ${it.stem || ""} ${it.sourceLabel || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const kindLabel = (it) => {
        if (it.kind === "shared") return { text: "공통지문", cls: "pill-green" };
        if (it.kind === "stimulus") return { text: "지문 · 사료", cls: "pill-green" };
        if (it.kind === "artifact") return { text: "이미지 유물", cls: "pill-warn" };
        if (it.kind === "choice-symbol") return { text: "기호 선지", cls: "" };
        return { text: "선지", cls: "" };
      };

      listHtml = `
        <div class="corpus-toolbar">
          <div class="seg" role="group" aria-label="텍스트 유형 필터">
            <button type="button" class="seg-btn ${ui.corpusKind === "all" ? "is-active" : ""}" data-action="corpus-kind" data-kind="all">전체 ${rawItems.length}</button>
            <button type="button" class="seg-btn ${ui.corpusKind === "stimulus" ? "is-active" : ""}" data-action="corpus-kind" data-kind="stimulus">지문·사료 ${cntStim}</button>
            <button type="button" class="seg-btn ${ui.corpusKind === "choice" ? "is-active" : ""}" data-action="corpus-kind" data-kind="choice">선지 ${cntChoice}</button>
            <button type="button" class="seg-btn ${ui.corpusKind === "artifact" ? "is-active" : ""}" data-action="corpus-kind" data-kind="artifact">유물 ${cntArt}</button>
            <button type="button" class="seg-btn ${ui.corpusKind === "moved" ? "is-active" : ""}" data-action="corpus-kind" data-kind="moved">타 단원 이동 ${cntMoved}</button>
          </div>
          <div class="corpus-search-wrap">
            <label for="corpus-search" class="sr-only">텍스트 검색</label>
            <input type="search" id="corpus-search" class="corpus-search-input" autocomplete="off" value="${escapeHtml(ui.corpusSearch)}" placeholder="이 단원 내 키워드 검색…">
          </div>
        </div>

        <div class="corpus-result-meta num">
          표시 중 <strong>${NUM_FMT.format(filtered.length)}</strong>건 / 전체 ${NUM_FMT.format(rawItems.length)}건
        </div>

        ${
          filtered.length === 0
            ? `<div class="collection-card"><div class="empty-state"><h3>조건에 맞는 텍스트가 없습니다</h3><p>유형 필터나 검색어를 초기화해 보세요.</p></div></div>`
            : `<div class="corpus-list">
                ${filtered
                  .map((it) => {
                    const kl = kindLabel(it);
                    const thName = themeNameLookup.get(it.theme) || it.theme;
                    const bodyHtml =
                      it.kind === "stimulus" && it.stem
                        ? `<div class="corpus-stem">${escapeHtml(it.stem)}</div>${
                            it.text && it.text !== it.stem
                              ? `<div class="corpus-body">${escapeHtml(it.text)}</div>`
                              : ""
                          }`
                        : `<div class="corpus-body">${escapeHtml(it.text)}</div>`;
                    return `
                      <article class="corpus-item">
                        <div class="corpus-item-head">
                          <div class="corpus-item-tags">
                            <span class="pill ${kl.cls}">${kl.text}</span>
                            ${it.isAnswer ? `<span class="pill pill-correct">정답</span>` : ""}
                            ${it.movedFromParent ? `<span class="pill pill-warn num" title="원래 문제 단원: ${it.parentTheme}">원문 ${it.parentTheme} → ${it.theme}</span>` : ""}
                            ${ui.corpusThemeId === "all" ? `<span class="corpus-theme-tag">${escapeHtml(it.theme)} ${escapeHtml(thName)}</span>` : ""}
                          </div>
                          <button type="button" class="corpus-source-btn num" data-action="open-exam-q" data-exam="${it.examId}" data-num="${it.number}">
                            ${escapeHtml(it.sourceLabel)} · 문제 보기
                          </button>
                        </div>
                        ${bodyHtml}
                      </article>
                    `;
                  })
                  .join("")}
              </div>`
        }
      `;
    }

    return `
      <section class="corpus-panel" aria-label="시대별 분류 텍스트 임시 뷰어">
        <div class="corpus-notice">
          <strong>임시 데이터 확인 뷰어</strong>
          <span class="num">총 ${NUM_FMT.format(corpusMeta.totalAtoms)}건 (공통지문 ${corpusMeta.countsByKind.shared || 0} · 지문/사료 ${NUM_FMT.format(corpusMeta.countsByKind.stimulus || 0)} · 선지 ${NUM_FMT.format((corpusMeta.countsByKind.choice || 0) + (corpusMeta.countsByKind["choice-symbol"] || 0))} · 이미지 유물 ${corpusMeta.countsByKind.artifact || 0}) — 모든 문항 텍스트가 실제 시대·세부 주제로 재배치되어 저장되었습니다.</span>
        </div>

        <div class="corpus-era-strip" role="tablist" aria-label="10개 대단원 선택">
          ${eraPillsHtml}
        </div>

        <div class="corpus-sub-strip" role="group" aria-label="세부 중단원 선택">
          ${themePillsHtml}
        </div>

        ${listHtml}
      </section>
    `;
  }

  function renderArtifactsTab() {
    if (!artifactsDb || !artifactsDb.items || !artifactsDb.items.length) {
      return `<section class="collection-card"><div class="empty-state"><h3>유물 도감 데이터를 불러오지 못했습니다</h3><p><code>data/bundle/artifacts.js</code> 파일을 확인해 주세요.</p></div></section>`;
    }

    const q = (ui.artifactSearch || "").trim().toLowerCase();
    const eraFiltered = artifactsDb.items.filter((it) => ui.artifactEra === "all" || it.eraId === ui.artifactEra);

    // Category counts reflect currently selected era so users see exact counts
    const catCounts = new Map();
    for (const it of eraFiltered) {
      catCounts.set(it.category, (catCounts.get(it.category) || 0) + 1);
    }

    let items = eraFiltered.filter((it) => {
      if (ui.artifactCat !== "all" && it.category !== ui.artifactCat) return false;
      if (q) {
        const hay = `${it.name} ${it.eraName} ${it.periodDetail} ${it.category} ${it.designation} ${it.location} ${it.summary} ${(it.examPoints || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (ui.artifactSort === "freq") {
      items = items.slice().sort((a, b) => b.appearanceCount - a.appearanceCount || a.eraId.localeCompare(b.eraId) || a.name.localeCompare(b.name, "ko"));
    } else {
      items = items.slice().sort((a, b) => a.eraId.localeCompare(b.eraId) || b.appearanceCount - a.appearanceCount || a.name.localeCompare(b.name, "ko"));
    }

    const eraPillsHtml = [
      `<button type="button" class="corpus-pill ${ui.artifactEra === "all" ? "is-active" : ""}" data-action="artifact-era" data-era="all">
        <span>전체</span>
        <span class="corpus-pill-cnt num">${artifactsDb.totalArtifacts}</span>
      </button>`,
      ...artifactsDb.eras.map(
        (e) => `
          <button type="button" class="corpus-pill ${ui.artifactEra === e.id ? "is-active" : ""}" data-action="artifact-era" data-era="${e.id}">
            <span class="corpus-pill-num num">${e.id}</span>
            <span>${escapeHtml(e.name)}</span>
            <span class="corpus-pill-cnt num">${e.count}</span>
          </button>
        `
      ),
    ].join("");

    const catPillsHtml = [
      `<button type="button" class="corpus-sub-pill ${ui.artifactCat === "all" ? "is-active" : ""}" data-action="artifact-cat" data-cat="all">전체 분류 <span class="num">(${eraFiltered.length})</span></button>`,
      ...artifactsDb.categories.map((c) => {
        const cnt = catCounts.get(c.name) || 0;
        if (!cnt && ui.artifactCat !== c.name) return "";
        return `<button type="button" class="corpus-sub-pill ${ui.artifactCat === c.name ? "is-active" : ""}" data-action="artifact-cat" data-cat="${escapeHtml(c.name)}">${escapeHtml(c.name)} <span class="num">(${cnt})</span></button>`;
      }),
    ].join("");

    const cardsHtml = items.length
      ? `<div class="artifact-list">${items
          .map((it) => {
            const imgSrc = `data/${it.image}`;
            const caption = `${it.name} · ${it.periodDetail}${it.designation ? ` (${it.designation})` : ""}`;
            const pointsHtml = (it.examPoints || [])
              .map((pt) => `<span class="artifact-point">${escapeHtml(pt)}</span>`)
              .join("");
            const hasDesig = Boolean(it.designation);
            const desigIsTop = hasDesig && (it.designation.includes("국보") || it.designation.includes("유네스코"));
            return `
              <article class="artifact-card">
                <div class="artifact-photo-wrap">
                  <img
                    class="artifact-photo"
                    src="${imgSrc}"
                    width="${it.width}"
                    height="${it.height}"
                    loading="lazy"
                    decoding="async"
                    alt="${escapeHtml(it.name)}"
                    data-action="zoom-img"
                    data-caption="${escapeHtml(caption)}"
                    title="누르면 크게 확대해서 볼 수 있습니다"
                  >
                  <span class="artifact-zoom-hint" aria-hidden="true">${IC.zoom}</span>
                </div>
                <div class="artifact-body">
                  <div class="artifact-meta-row">
                    <span class="pill pill-green">${escapeHtml(it.eraName)}</span>
                    <span class="pill">${escapeHtml(it.category)}</span>
                    ${hasDesig ? `<span class="pill ${desigIsTop ? "pill-gold" : "pill-warn"}">${escapeHtml(it.designation)}</span>` : ""}
                    <span class="artifact-freq-wrap">${
                      window.KHPT_Theory && window.KHPT_Theory.freqBadge
                        ? window.KHPT_Theory.freqBadge(it.appearanceCount)
                        : `<span class="pill artifact-freq num">기출 ${it.appearanceCount}회</span>`
                    }</span>
                  </div>
                  <div class="artifact-head-row">
                    <h3>${escapeHtml(it.name)}</h3>
                    <span class="artifact-period">${escapeHtml(it.periodDetail)}</span>
                  </div>
                  <p class="artifact-summary">${escapeHtml(it.summary)}</p>
                  <div class="artifact-points">${pointsHtml}</div>
                  <div class="artifact-foot">
                    <span class="artifact-loc">소장 · 위치: ${escapeHtml(it.location)}</span>
                    ${
                      it.questions && it.questions.length
                        ? `<button type="button" class="corpus-source-btn num" data-action="start-artifact-qs" data-art="${it.id}">관련 기출 풀기 (${it.questions.length}문항) →</button>`
                        : ""
                    }
                  </div>
                </div>
              </article>
            `;
          })
          .join("")}</div>`
      : `<div class="collection-card"><div class="empty-state"><h3>조건에 맞는 유물이 없습니다</h3><p>다른 시대나 분류를 선택하거나 검색어를 지워 보세요.</p></div></div>`;

    return `
      <section class="artifact-panel" aria-label="한국사 유물 도감">
        <div class="artifact-banner">
          <div>
            <h2>기출 핵심 유물 · 문화유산 도감 <span class="pill pill-green num">총 ${artifactsDb.totalArtifacts}점</span></h2>
            <p>제61~81회 유물·문화유산 문항에 등장한 사진들을 개별 추출하고, 국가유산 지정 현황과 핵심 출제 포인트를 검증해 정리했습니다. 사진을 누르면 크게 확대됩니다.</p>
          </div>
          <button type="button" class="btn btn-soft btn-sm" data-action="start-unit" data-unit="special-artifact">
            유물 61문항 전체 풀기 →
          </button>
        </div>

        <div class="corpus-era-strip" role="tablist" aria-label="시대 필터">
          ${eraPillsHtml}
        </div>

        <div class="corpus-sub-strip" role="group" aria-label="분류 필터">
          ${catPillsHtml}
        </div>

        <div class="corpus-toolbar">
          <div class="seg" role="group" aria-label="정렬 기준">
            <button type="button" class="seg-btn ${ui.artifactSort === "era" ? "is-active" : ""}" data-action="artifact-sort" data-sort="era">시대순</button>
            <button type="button" class="seg-btn ${ui.artifactSort === "freq" ? "is-active" : ""}" data-action="artifact-sort" data-sort="freq">빈출순</button>
          </div>
          <div class="artifact-toolbar-right">
            <input type="search" id="artifact-search" class="corpus-search-input" placeholder="유물명 · 시대 · 특징 검색…" value="${escapeHtml(ui.artifactSearch)}" aria-label="유물 검색">
            <span class="corpus-result-meta num">표시 <strong>${items.length}</strong> / ${artifactsDb.totalArtifacts}점</span>
          </div>
        </div>

        ${cardsHtml}
      </section>
    `;
  }

  function renderHome() {
    // 이론정리 탭: js/theory.js가 화면 전체(탭 · 경로 · 본문)를 그림. 다른 탭은 아래 기존 화면 그대로
    if (ui.homeTab === "theory" && window.KHPT_Theory) {
      return `
        ${renderHeader(false, "t2-header-inner")}
        <main id="main-content" class="t2-page" data-theory-ver="1">
          ${window.KHPT_Theory.renderPage({ theoryDb, unitsDb, artifactsDb, activeId: ui.theoryId })}
        </main>
      `;
    }
    // 이론정리2 탭(임시 작업용): js/theory2/* · styles/theory2/* · data/bundle/theory2.js 완전 분리
    if (ui.homeTab === "theory2" && window.KHPT_Theory2) {
      return `
        ${renderHeader(false, "t2-header-inner")}
        <main id="main-content" class="t2-page" data-theory-ver="2">
          ${window.KHPT_Theory2.renderPage({ theoryDb: theory2Db, unitsDb, artifactsDb, activeId: ui.theory2Id || ui.theoryId })}
        </main>
      `;
    }

    const allExams = manifest.exams.slice();
    const wrongKeys = getWrongKeys();
    const bmKeys = getBookmarkKeys();
    const totalSolved = Object.keys(store.solved).length;

    // Featured card: most recently studied exam, or newest exam (81회)
    const featuredId =
      (store.lastExamId && allExams.some((e) => e.id === store.lastExamId) ? store.lastExamId : null) ||
      allExams[allExams.length - 1].id;
    const featured = allExams.find((e) => e.id === featuredId);
    const featSt = computeExamStats(featured.id);
    const featCount = featSt.checked;
    const featDone = featSt.checked === featured.questionCount;
    const featPreviewImg = `data/assets/${featured.id}/q01.webp`;

    // Remaining exams for 2-column grid (newest first)
    const restExams = allExams
      .filter((e) => e.id !== featured.id)
      .sort((a, b) => b.id - a.id);

    let tabBodyHtml = "";
    if (ui.homeTab === "all") {
      tabBodyHtml = `
        <section class="featured" aria-label="추천 학습 회차">
          <div class="featured-content">
            <span class="featured-badge">${featCount > 0 ? "최근 학습 회차" : "제공된 최신 회차"}</span>
            <h2 class="num">제${featured.id}회 심화</h2>
            <div class="featured-info num">
              <span>50문항 · 100점 만점</span>
              ${featured.sharedPassages.length ? `<span>공통지문 ${featured.sharedPassages.length}세트</span>` : ""}
              ${featured.specialRulings.length ? `<span>42번 공식 전원 정답</span>` : ""}
            </div>
            <div class="featured-actions">
              <button type="button" class="btn btn-lime" data-action="open-exam" data-exam="${featured.id}">
                ${featDone ? "다시 복습" : featCount > 0 ? "이어 풀기" : "문제 풀기"}
              </button>
            </div>
            <div class="featured-progress num">
              ${
                featSt.checked > 0
                  ? `${featSt.checked} / 50문항 학습 · 현재 ${featSt.score}점${featDone ? ` (${gradeFromScore(featSt.score).label})` : ""}`
                  : "아직 학습 전 · 바로 시작해 보세요"
              }
            </div>
          </div>
          <div class="featured-preview" aria-hidden="true">
            <img src="${featPreviewImg}" width="270" height="340" alt="">
          </div>
        </section>

        <section class="exam-list" aria-label="전체 기출 회차 목록">
          ${restExams
            .map((e) => {
              const st = computeExamStats(e.id);
              const cnt = st.checked;
              const pct = Math.round((cnt / e.questionCount) * 100);
              const done = st.checked === e.questionCount;
              const grade = done ? gradeFromScore(st.score) : null;
              return `
                <article class="exam-card">
                  <div>
                    <div class="exam-card-title-row">
                      <h2 class="num">제${e.id}회 심화</h2>
                      ${grade ? `<span class="pill ${grade.pass ? "pill-correct" : "pill-wrong"} num">${grade.label} · ${st.score}점</span>` : ""}
                      ${e.sharedPassages.length ? `<span class="pill num">공통지문</span>` : ""}
                      ${e.specialRulings.length ? `<span class="pill pill-warn">42번 전원정답</span>` : ""}
                    </div>
                    <div class="exam-card-info num">50문항 · 100점 만점</div>
                    <div class="exam-card-progress">
                      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
                      <span class="exam-card-status num">${cnt} / 50문항 학습</span>
                    </div>
                  </div>
                  <div class="exam-card-actions">
                    <button type="button" class="btn btn-soft btn-sm" data-action="open-exam" data-exam="${e.id}">
                      ${done ? "다시 복습" : cnt > 0 ? "이어 풀기" : "문제 풀기"}
                    </button>
                  </div>
                </article>
              `;
            })
            .join("")}
        </section>
      `;
    } else if (ui.homeTab === "units") {
      if (!unitsDb) {
        tabBodyHtml = `<section class="collection-card"><div class="empty-state"><h3>단원 데이터를 불러오지 못했습니다</h3><p><code>data/bundle/units.js</code> 파일을 확인해 주세요.</p></div></section>`;
      } else {
        const eraCardsHtml = unitsDb.eras
          .map((era) => {
            const st = computeKeysSolvedStats(era.questions);
            const pct = Math.round((st.solved / Math.max(1, st.total)) * 100);
            const isOpen = ui.openEraId === era.id;
            const themesHtml = isOpen
              ? `
                <div class="theme-list" role="list">
                  ${era.themes
                    .map((th) => {
                      const ts = computeKeysSolvedStats(th.questions);
                      const doneTheme = ts.solved === ts.total && ts.total > 0;
                      return `
                        <button type="button" class="theme-row ${doneTheme ? "is-done" : ""}" data-action="start-unit" data-unit="${th.id}">
                          <span class="theme-row-name">${escapeHtml(th.name)}</span>
                          <span class="theme-row-right">
                            <span class="theme-row-stat num">${ts.solved} / ${ts.total}문항</span>
                            ${IC.next}
                          </span>
                        </button>
                      `;
                    })
                    .join("")}
                </div>
              `
              : "";
            return `
              <article class="era-card ${isOpen ? "is-open" : ""}">
                <div class="era-card-top">
                  <div class="era-card-main">
                    <div class="era-card-title-row">
                      <span class="era-num num">${era.id}</span>
                      <h2>${escapeHtml(era.name)}</h2>
                    </div>
                    <div class="era-card-meta num">${escapeHtml(era.range)} · ${era.themes.length}개 주제 · ${era.count}문항</div>
                    <div class="exam-card-progress">
                      <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
                      <span class="exam-card-status num">${st.solved} / ${st.total}문항 학습</span>
                    </div>
                  </div>
                  <div class="era-card-actions">
                    <button type="button" class="btn btn-soft btn-sm" data-action="start-unit" data-unit="era-${era.id}">
                      ${st.solved > 0 && st.solved < st.total ? "이어 풀기" : "전체 풀기"}
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm era-toggle-btn" data-action="toggle-era" data-era="${era.id}" aria-expanded="${isOpen}">
                      <span>주제 ${isOpen ? "접기" : `${era.themes.length}개`}</span>
                      ${IC.chevDown}
                    </button>
                  </div>
                </div>
                ${themesHtml}
              </article>
            `;
          })
          .join("");

        const specialCardsHtml = unitsDb.specialThemes
          .map((sp) => {
            const st = computeKeysSolvedStats(sp.questions);
            const pct = Math.round((st.solved / Math.max(1, st.total)) * 100);
            return `
              <article class="special-card">
                <div class="special-card-body">
                  <div class="special-card-title-row">
                    <h3>${escapeHtml(sp.name)}</h3>
                    <span class="pill pill-green num">${sp.count}문항</span>
                  </div>
                  <p>${escapeHtml(sp.desc)}</p>
                  <div class="exam-card-progress">
                    <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
                    <span class="exam-card-status num">${st.solved} / ${st.total}문항 학습</span>
                  </div>
                </div>
                <button type="button" class="btn btn-soft btn-sm" data-action="start-unit" data-unit="${sp.id}">
                  ${st.solved > 0 && st.solved < st.total ? "이어 풀기" : "문제 풀기"}
                </button>
              </article>
            `;
          })
          .join("");

        tabBodyHtml = `
          <section class="unit-section" aria-label="시대별 10개 대단원">
            <div class="unit-section-head">
              <h2>시대별 단원 <span class="pill pill-green num">${unitsDb.totalEras}개 대단원 · ${unitsDb.totalThemes}개 주제</span></h2>
              <p>시대를 바로 통째로 풀거나, 주제를 펼쳐 10~20문항 단위로 집중 학습하세요.</p>
            </div>
            <div class="era-grid">${eraCardsHtml}</div>
          </section>

          <section class="unit-section" aria-label="약점 집중 특수 테마">
            <div class="unit-section-head">
              <h2>약점 집중 · 특수 테마 <span class="pill num">${unitsDb.specialThemes.length}개 유형</span></h2>
              <p>시대와 관계없이 유물·연표·지역사·통사 유형만 모아 집중 연습할 수 있습니다.</p>
            </div>
            <div class="special-grid">${specialCardsHtml}</div>
          </section>
        `;
      }
    } else if (ui.homeTab === "artifacts") {
      tabBodyHtml = renderArtifactsTab();
    } else if (ui.homeTab === "corpus") {
      tabBodyHtml = renderCorpusTab();
    } else if (ui.homeTab === "wrong") {
      tabBodyHtml = `
        <section class="collection-card">
          <div class="collection-head">
            <div>
              <h2>오답 모아 풀기 <span class="pill pill-wrong num">${wrongKeys.length}문항</span></h2>
              <p>21개 회차 중 최근 풀이에서 틀린 문항을 자동으로 모았습니다. 다시 맞히면 목록에서 해소됩니다.</p>
            </div>
            ${wrongKeys.length ? `<button type="button" class="btn btn-primary" data-action="start-wrong">오답 ${wrongKeys.length}문항 풀기</button>` : ""}
          </div>
          ${
            wrongKeys.length
              ? `<div class="chip-grid">${wrongKeys
                  .map(
                    (k, idx) =>
                      `<button type="button" class="q-chip num" data-action="start-wrong-at" data-idx="${idx}">제${k.replace("-", "회 ")}번</button>`
                  )
                  .join("")}</div>`
              : `<div class="empty-state"><h3>아직 복습할 오답이 없습니다</h3><p>회차별 기출문제를 풀고 정답을 확인하면 틀린 문항이 이곳에 자동으로 모입니다.</p><button type="button" class="btn btn-soft btn-sm" data-action="home-tab" data-tab="all">회차별 풀기로 이동</button></div>`
          }
        </section>
      `;
    } else {
      tabBodyHtml = `
        <section class="collection-card">
          <div class="collection-head">
            <div>
              <h2>북마크 모아 풀기 <span class="pill pill-warn num">${bmKeys.length}문항</span></h2>
              <p>다시 보고 싶은 사료나 헷갈리는 문항에 별표를 눌러 모아 두고 집중 복습하세요.</p>
            </div>
            ${bmKeys.length ? `<button type="button" class="btn btn-primary" data-action="start-bookmarks">북마크 ${bmKeys.length}문항 풀기</button>` : ""}
          </div>
          ${
            bmKeys.length
              ? `<div class="chip-grid">${bmKeys
                  .map(
                    (k, idx) =>
                      `<button type="button" class="q-chip num" data-action="start-bm-at" data-idx="${idx}">제${k.replace("-", "회 ")}번</button>`
                  )
                  .join("")}</div>`
              : `<div class="empty-state"><h3>북마크한 문항이 없습니다</h3><p>풀이 화면에서 북마크 버튼(또는 단축키 B)을 눌러 원하는 문항을 저장할 수 있습니다.</p><button type="button" class="btn btn-soft btn-sm" data-action="home-tab" data-tab="all">회차별 풀기로 이동</button></div>`
          }
        </section>
      `;
    }

    const introHeadingMap = {
      all: ["학습할 회차를 선택하세요.", "문제를 풀고, 정답을 확인한 뒤 다음 문제로 넘어가세요."],
      units: ["학습할 단원을 선택하세요.", "시대별 10개 대단원, 62개 세부 주제, 특수 테마 4종으로 집중 학습할 수 있습니다."],
      theory: ["기출 완결형 이론정리", "제61~81회 실제 기출 지문·사료·①~⑤ 선지·유물을 빠짐없이 녹여 쉽고 명쾌하게 정리했습니다."],
      theory2: ["기출 완결형 이론정리2 (임시)", "이론정리 전체 사본에서 자유롭게 개편 작업을 진행하는 임시 탭입니다."],
      artifacts: ["기출 유물 · 문화유산 도감", "유물 문제에 출제된 사진 94점을 개별 추출해 이름·지정 현황·핵심 특징을 한눈에 정리했습니다."],
      wrong: ["틀린 문제를 다시 풀어 보세요.", "21개 회차와 단원 학습에서 틀린 문항이 자동으로 모입니다."],
      bookmarks: ["북마크한 문항을 복습하세요.", "별표로 저장한 핵심 사료와 헷갈리는 문항만 모아 풀 수 있습니다."],
      corpus: ["시대별 기출 텍스트 아카이브", "1,050문항의 지문·사료·①~⑤ 선지 6,307건 전체를 실제 시대·세부 중단원별로 분류한 임시 확인 화면입니다."],
    };
    const [introH1, introP] = introHeadingMap[ui.homeTab] || introHeadingMap.all;

    return `
      ${renderHeader(false)}
      <main id="main-content" class="home">
        <section class="intro">
          <div>
            <div class="intro-kicker">한 문제씩 이해하는 한국사</div>
            <h1>${introH1}</h1>
            <p>${introP}</p>
          </div>
          <span class="exam-count-pill num">${manifest.totalExams}개 회차 · 심화 ${NUM_FMT.format(manifest.totalQuestions)}문항${totalSolved ? ` · ${NUM_FMT.format(totalSolved)}문항 학습` : ""}</span>
        </section>

        <nav class="mode-tabs" aria-label="문제 푸는 방법">
          <button type="button" class="mode-tab ${ui.homeTab === "all" ? "is-active" : ""}" data-action="home-tab" data-tab="all">
            <div>
              <span class="mode-tab-title">회차별 풀기</span>
              <span class="mode-tab-sub num">${manifest.totalExams}개 회차 · 회차마다 50문항</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "units" ? "is-active" : ""}" data-action="home-tab" data-tab="units">
            <div>
              <span class="mode-tab-title">단원별 풀기</span>
              <span class="mode-tab-sub num">${unitsDb ? `${unitsDb.totalEras}개 시대 · ${unitsDb.totalThemes}개 주제` : "시대 · 주제별 학습"}</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "theory" ? "is-active" : ""}" data-action="home-tab" data-tab="theory">
            <div>
              <span class="mode-tab-title">이론정리 <span class="mode-tab-badge">샘플</span></span>
              <span class="mode-tab-sub num">${theoryDb ? `${theoryDb.count} / ${unitsDb ? unitsDb.totalThemes : 62} 주제 · 기출 기반` : "기출 기반 핵심 정리"}</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "theory2" ? "is-active" : ""}" data-action="home-tab" data-tab="theory2">
            <div>
              <span class="mode-tab-title">이론정리2 <span class="mode-tab-badge">임시</span></span>
              <span class="mode-tab-sub num">${theory2Db ? `${theory2Db.count} / ${unitsDb ? unitsDb.totalThemes : 62} 주제 · 작업 사본` : "이론정리 작업 사본"}</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "artifacts" ? "is-active" : ""}" data-action="home-tab" data-tab="artifacts">
            <div>
              <span class="mode-tab-title">유물 도감</span>
              <span class="mode-tab-sub num">${artifactsDb ? `${artifactsDb.totalArtifacts}점 · 사진·핵심 해설` : "기출 유물 사진·설명"}</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "wrong" ? "is-active" : ""}" data-action="home-tab" data-tab="wrong">
            <div>
              <span class="mode-tab-title">오답 복습</span>
              <span class="mode-tab-sub num">${wrongKeys.length}문항 · 틀린 문제 자동 포함</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "bookmarks" ? "is-active" : ""}" data-action="home-tab" data-tab="bookmarks">
            <div>
              <span class="mode-tab-title">북마크</span>
              <span class="mode-tab-sub num">${bmKeys.length}문항 · 직접 저장한 문항</span>
            </div>
          </button>
          <button type="button" class="mode-tab ${ui.homeTab === "corpus" ? "is-active" : ""}" data-action="home-tab" data-tab="corpus">
            <div>
              <span class="mode-tab-title">시대별 텍스트 <span class="mode-tab-badge">임시</span></span>
              <span class="mode-tab-sub num">${corpusMeta ? `${NUM_FMT.format(corpusMeta.totalAtoms)}건 · 지문·선지 전체` : "지문·선지 분류 확인"}</span>
            </div>
          </button>
        </nav>

        ${tabBodyHtml}

        <div class="home-note">
          <strong>학습 방법</strong>
          <span>답 선택 → 정답 확인 → 핵심 단서 메모 → 다음 문제 · 모든 학습 진도는 이 브라우저에 자동 저장됩니다.</span>
        </div>
      </main>
    `;
  }

  // ================= STUDY VIEW (Original Refined Study Flow) =================
  function renderStudy() {
    const s = ui.session;
    const item = getCurrentItem();
    const q = item.q;
    const rec = getItemAnswerRecord(item);
    const key = qKey(item.examId, item.number);
    const isBm = Boolean(store.bookmarks[key]);
    const memoVal = store.memos[key] || "";
    const isChecked = Boolean(rec && rec.checked);
    const selected = rec ? rec.choice : null;
    const isExam = s.type === "exam";

    const imgSrc = `data/${q.image}`;
    const sp = item.sharedPassage;
    const spSrc = sp ? `data/${sp.image}` : "";

    let doneCount = 0;
    for (const it of s.items) {
      const r = getItemAnswerRecord(it);
      if (r && r.checked) doneCount++;
    }
    const pct = Math.round((doneCount / Math.max(1, s.items.length)) * 100);

    const choicesHtml = [1, 2, 3, 4, 5]
      .map((num) => {
        const classes = ["choice"];
        if (isChecked) {
          const accepted = isAnswerCorrect(q, num);
          if (selected === num && rec.correct) classes.push("is-correct");
          else if (selected === num && !rec.correct) classes.push("is-wrong");
          else if (accepted && q.specialRuling !== "all_correct") classes.push("is-answer-outline");
        } else if (selected === num) {
          classes.push("is-selected");
        }
        return `<button type="button" class="${classes.join(" ")}" data-action="choose" data-choice="${num}" ${
          isChecked ? "disabled" : ""
        } aria-label="${num}번 선택" aria-pressed="${selected === num}">${CIRCLED[num]}</button>`;
      })
      .join("");

    let primaryCtaHtml = "";
    if (!isChecked) {
      primaryCtaHtml = `<button type="button" class="btn btn-primary" data-action="check-answer" ${selected ? "" : "disabled"}>정답 확인</button>`;
    } else if (s.index + 1 >= s.items.length) {
      primaryCtaHtml = isExam
        ? `<button type="button" class="btn btn-primary" data-action="view-result">최종 성적표 보기</button>`
        : s.type === "unit"
          ? `<button type="button" class="btn btn-primary" data-action="go-units">단원 학습 완료 · 단원 목록으로</button>`
          : `<button type="button" class="btn btn-primary" data-action="go-home">복습 완료 · 홈으로</button>`;
    }

    const qnavGridHtml = s.items
      .map((it, idx) => {
        const r = getItemAnswerRecord(it);
        const k = qKey(it.examId, it.number);
        const cls = ["qnav-cell", "num"];
        if (idx === s.index) cls.push("is-current");
        if (store.bookmarks[k]) cls.push("is-bookmarked");
        if (r && r.checked) cls.push(r.correct ? "is-correct" : "is-wrong");
        else if (r && r.choice) cls.push("is-answered");
        const label = isExam ? it.number : idx + 1;
        const title = isExam ? `${it.number}번` : `제${it.examId}회 ${it.number}번`;
        return `<button type="button" class="${cls.join(" ")}" data-action="jump" data-idx="${idx}" title="${title}">${label}</button>`;
      })
      .join("");

    // Right side feedback & wide explanation area
    let sideFeedbackHtml = "";
    if (isChecked) {
      const isSpecial = q.specialRuling === "all_correct";
      const cls = isSpecial ? "is-special" : rec.correct ? "" : "is-wrong";
      const statusText = isSpecial ? "전원 정답 인정 문항이에요" : rec.correct ? "정답이에요!" : "아쉽게 틀렸어요";
      const icon = isSpecial ? IC.alert : rec.correct ? IC.check : IC.alert;

      const exp = q.explanation || null;
      let explainBodyHtml = "";
      if (exp && (exp.clue || exp.text || (Array.isArray(exp.choices) && exp.choices.length))) {
        explainBodyHtml = `
          ${
            exp.clue
              ? `<div class="explain-clue"><span class="explain-clue-label">핵심 단서</span>${escapeHtml(exp.clue)}</div>`
              : ""
          }
          ${exp.text ? `<p class="explain-text">${escapeHtml(exp.text)}</p>` : ""}
          ${
            Array.isArray(exp.choices) && exp.choices.length
              ? `<ul class="explain-choices">${exp.choices
                  .map(
                    (c, idx) => `
                      <li class="explain-choice ${isAnswerCorrect(q, idx + 1) ? "is-answer" : ""}">
                        <span class="explain-choice-num">${CIRCLED[idx + 1]}</span>
                        <div>${escapeHtml(c)}</div>
                      </li>
                    `
                  )
                  .join("")}</ul>`
              : ""
          }
        `;
      } else {
        explainBodyHtml = `
          <div class="explain-placeholder">
            <strong>해설 준비 중</strong>
            <p>이 문항의 상세 해설 데이터가 추가되면 핵심 단서와 선지별 풀이가 이 공간에 자동으로 표시됩니다.</p>
          </div>
        `;
      }

      sideFeedbackHtml = `
        <div class="feedback-card ${cls}" role="status" aria-live="polite">
          <div class="feedback-status">
            <span class="status-circle">${icon}</span>
            <span>${statusText}</span>
          </div>
          <div class="feedback-answers num">
            내 답 <strong>${selected ? CIRCLED[selected] : "미선택"}</strong> · 정답 <strong>${formatAnswerLabel(q)}</strong> · ${q.points}점
          </div>
          ${
            isSpecial
              ? `<div class="feedback-note-box">${escapeHtml(
                  q.rulingNote || "공식 이의심사 결과 '정답 없음'으로 판정되어 응시자 전원 정답 처리된 문항입니다."
                )}</div>`
              : ""
          }
        </div>
        <section class="explain-card" aria-label="상세 해설">
          <div class="explain-head">
            <h3>${exp && exp.title ? escapeHtml(exp.title) : "상세 해설"}</h3>
            <span class="pill pill-green">해설 영역</span>
          </div>
          ${explainBodyHtml}
        </section>
      `;
    } else {
      sideFeedbackHtml = `
        <section class="idle-body" aria-label="해설 대기 영역">
          <div class="idle-kicker">해설 영역</div>
          <h3>답을 선택하고 확인하면 해설이 열립니다</h3>
          <p>왼쪽 문제 아래에서 ①~⑤를 고르고 <strong>정답 확인</strong>을 누르면 채점 결과와 상세 해설이 이 넓은 공간에 표시됩니다.</p>
          <div class="idle-shortcuts">
            <span><kbd class="kbd">1–5</kbd> 선택</span>
            <span><kbd class="kbd">Enter</kbd> 확인·다음</span>
            <span><kbd class="kbd">←/→</kbd> 이동</span>
            <span><kbd class="kbd">B</kbd> 북마크</span>
          </div>
        </section>
      `;
    }

    return `
      ${renderHeader(true)}
      <main id="main-content" class="study-wrap">
        <div class="study-topline">
          <div>
            <div class="study-kicker">${escapeHtml(s.kicker || "오늘의 한국사 학습")}</div>
            <h1>
              <span>${escapeHtml(s.title)}</span>
              <span class="pill pill-green">${isExam ? "한 문제씩 풀기" : s.type === "unit" ? "단원별 풀기" : "집중 복습"}</span>
            </h1>
          </div>

          <div class="study-actions">
            ${isExam ? `<button type="button" class="icon-btn" data-action="view-result">${IC.barChart}<span>성적표</span></button>` : ""}
            ${
              s.type === "unit"
                ? `<a class="icon-btn" href="#units" data-action="go-units">${IC.back}<span>단원 선택</span></a>`
                : s.type === "artifact"
                  ? `<a class="icon-btn" href="#artifacts" data-action="go-artifacts">${IC.back}<span>유물 도감</span></a>`
                  : `<a class="icon-btn" href="#home" data-action="go-home">${IC.back}<span>회차 선택</span></a>`
            }
          </div>
        </div>

        <div class="study-progress">
          <div class="study-progress-track" aria-hidden="true"><div class="study-progress-fill" style="width:${pct}%"></div></div>
          <span class="study-progress-label num"><strong>${doneCount}</strong> / ${s.items.length}문항 학습</span>
        </div>

        <section class="question-nav-card" aria-label="문제 이동">
          <div class="qnav-top">
            <div class="qnav-heading">
              <label for="qnav-range">문제 이동</label>
              <output class="qnav-badge num" for="qnav-range">${isExam ? `${item.number}번 문제` : `${s.index + 1} / ${s.items.length}`}</output>
            </div>
            <div class="qnav-slider-row">
              <span class="num">1번</span>
              <input type="range" id="qnav-range" class="qnav-slider" min="1" max="${s.items.length}" value="${s.index + 1}" aria-label="문항 번호 슬라이더">
              <span class="num">${s.items.length}번</span>
            </div>
          </div>
          <details class="qnav-details" id="qnav-details" ${ui.navGridOpen ? "open" : ""}>
            <summary>${IC.chevDown}<span>문항 번호로 이동 (${s.items.length}문항)</span></summary>
            <div class="qnav-grid">${qnavGridHtml}</div>
            <div class="qnav-footer">
              <div class="qnav-legend">
                <span><i class="dot dot-correct"></i>정답</span>
                <span><i class="dot dot-wrong"></i>오답</span>
                <span><i class="dot dot-bm"></i>북마크</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <button type="button" class="btn btn-soft btn-sm" style="min-height:30px;padding:4px 10px;font-size:0.76rem;" data-action="jump-unanswered">아직 안 푼 문제로</button>
                ${isExam ? `<button type="button" class="btn btn-danger-ghost btn-sm" style="min-height:30px;padding:4px 10px;font-size:0.76rem;" data-action="reset-exam">처음부터 다시 풀기</button>` : ""}
              </div>
            </div>
          </details>
        </section>

        <div class="study-layout">
          <article class="question-card">
            <div class="question-caption">
              <div class="question-caption-left">
                <h2 class="num">${isExam ? `${item.number}번 문제` : `제${item.examId}회 ${item.number}번`}</h2>
                <span class="question-caption-meta num">${q.points}점 · ${s.index + 1} / ${s.items.length}</span>
                ${sp ? `<span class="pill pill-green num">공통지문 ${sp.questions[0]}~${sp.questions[sp.questions.length - 1]}번</span>` : ""}
                ${q.specialRuling === "all_correct" ? `<span class="pill pill-warn">공식 전원 정답</span>` : ""}
              </div>
              <div class="question-tools-bar">
                <button type="button" class="icon-btn ${isBm ? "is-active" : ""}" data-action="toggle-bm" data-exam="${item.examId}" data-num="${item.number}" aria-pressed="${isBm}">
                  ${isBm ? IC.starFill : IC.star}
                  <span class="hide-sm">${isBm ? "북마크됨" : "북마크"}</span>
                </button>
              </div>
            </div>

            ${
              sp
                ? `
                  <div class="shared-strip">
                    <div class="shared-strip-head">
                      <span class="num">[${sp.questions[0]}~${sp.questions[sp.questions.length - 1]}번 공통 지문] 아래 사료를 읽고 답하세요</span>
                      <button type="button" class="icon-btn" style="height:30px;font-size:0.76rem;" data-action="toggle-shared">${ui.sharedCollapsed ? "지문 펼치기" : "지문 접기"}</button>
                    </div>
                    <div class="shared-strip-body ${ui.sharedCollapsed ? "is-collapsed" : ""}">
                      <img class="paper-img" src="${spSrc}" width="${sp.width}" height="${sp.height}" alt="제${item.examId}회 ${sp.questions[0]}~${sp.questions[sp.questions.length - 1]}번 공통 지문" data-action="zoom-img" data-caption="제${item.examId}회 ${sp.questions[0]}~${sp.questions[sp.questions.length - 1]}번 공통 지문">
                    </div>
                  </div>
                `
                : ""
            }

            <div class="question-body">
              <img class="paper-img" src="${imgSrc}" width="${q.width}" height="${q.height}" fetchpriority="high" alt="제${item.examId}회 ${item.number}번 문제" data-action="zoom-img" data-caption="제${item.examId}회 ${item.number}번 (${q.points}점)">
              <div class="paper-hint">${IC.zoom} 이미지를 누르면 크게 볼 수 있습니다.</div>
            </div>

            <div class="answer-bar">
              <div class="answer-bar-top">
                <div class="choice-row">${choicesHtml}</div>
                ${primaryCtaHtml}
              </div>
              <div class="answer-nav">
                <button type="button" class="btn btn-secondary btn-sm" data-action="prev-q" ${s.index === 0 ? "disabled" : ""}>${IC.back}<span>이전 문제</span></button>
                <button type="button" class="btn ${isChecked && s.index + 1 < s.items.length ? "btn-primary" : "btn-secondary"} btn-sm" data-action="next-q" ${s.index + 1 >= s.items.length ? "disabled" : ""}><span>다음 문제</span>${IC.next}</button>
              </div>
            </div>
          </article>

          <aside class="study-side" aria-label="정답 확인 및 메모">
            ${sideFeedbackHtml}
            <div class="memo-card">
              <div class="memo-head">
                <label for="memo-input" class="memo-label">핵심 단서 · 오답 메모</label>
                <span class="memo-status" id="memo-status">자동 저장</span>
              </div>
              <textarea class="memo-input" id="memo-input" autocomplete="off" placeholder="헷갈렸던 선지나 사료 키워드를 짧게 적어 두세요…">${escapeHtml(memoVal)}</textarea>
            </div>
          </aside>
        </div>
      </main>
    `;
  }

  // ================= RESULT VIEW =================
  function renderResult() {
    const s = ui.session;
    const prog = getExamProgress(s.examId);
    let score = 0;
    let correctCnt = 0;
    let wrongCnt = 0;
    let uncheckedCnt = 0;
    const byPts = { 1: { c: 0, t: 0 }, 2: { c: 0, t: 0 }, 3: { c: 0, t: 0 } };
    const wrongKeysInExam = [];

    for (const it of s.items) {
      const r = prog.answers[it.number];
      byPts[it.q.points].t++;
      if (r && r.checked) {
        if (r.correct) {
          correctCnt++;
          score += it.q.points;
          byPts[it.q.points].c++;
        } else {
          wrongCnt++;
          wrongKeysInExam.push(qKey(it.examId, it.number));
        }
      } else {
        uncheckedCnt++;
      }
    }

    const grade = gradeFromScore(score);
    const filtered = s.items.filter((it) => {
      const r = prog.answers[it.number];
      if (ui.resultFilter === "wrong") return r && r.checked && !r.correct;
      if (ui.resultFilter === "correct") return r && r.checked && r.correct;
      return true;
    });

    return `
      ${renderHeader(false)}
      <main id="main-content" class="result-home">
        <div class="study-topline" style="margin-bottom:18px;">
          <div>
            <div class="study-kicker">${escapeHtml(s.fullTitle)}</div>
            <h1 style="font-size:1.6rem;">채점 결과</h1>
          </div>
          <div class="study-actions">
            <button type="button" class="icon-btn" data-action="back-to-study">${IC.back}<span>문제로 돌아가기</span></button>
            <a class="icon-btn" href="#home" data-action="go-home">회차 목록</a>
          </div>
        </div>

        <section class="result-summary">
          <div class="result-summary-top">
            <div>
              <div class="result-score num">${score}<small>/ 100점</small><span class="result-grade-tag">${grade.label}</span></div>
              <p class="result-sub num">${grade.desc} · 정답 ${correctCnt} · 오답 ${wrongCnt}${uncheckedCnt ? ` · 미채점 ${uncheckedCnt}` : ""}</p>
            </div>
            <div class="featured-actions">
              ${wrongKeysInExam.length ? `<button type="button" class="btn btn-lime" data-action="retry-exam-wrong">틀린 ${wrongKeysInExam.length}문항 다시 풀기</button>` : ""}
              <button type="button" class="btn btn-featured-ghost" data-action="reset-exam">처음부터 다시 풀기</button>
            </div>
          </div>

          <div class="cutline-meter" aria-label="심화 급수 커트라인 기준 내 점수 위치">
            <div class="cutline-track">
              <div class="cutline-fill" style="width:${score}%"></div>
              <span class="cutline-you num" style="left:${Math.max(4, Math.min(96, score))}%">${score}점</span>
              <span class="cutline-tick" style="left:60%"><span class="cutline-tick-label num">3급 60</span></span>
              <span class="cutline-tick" style="left:70%"><span class="cutline-tick-label num">2급 70</span></span>
              <span class="cutline-tick" style="left:80%"><span class="cutline-tick-label num">1급 80</span></span>
            </div>
          </div>
        </section>

        <section class="breakdown-grid" aria-label="배점별 득점">
          ${[1, 2, 3]
            .map((pt) => {
              const rate = byPts[pt].t ? Math.round((byPts[pt].c / byPts[pt].t) * 100) : 0;
              return `
                <div class="breakdown-card">
                  <div class="breakdown-top num">
                    <span>${pt}점 문항</span>
                    <span>${byPts[pt].c} / ${byPts[pt].t} (${rate}%)</span>
                  </div>
                  <div class="prog-track"><div class="prog-fill" style="width:${rate}%"></div></div>
                  <div class="breakdown-sub num">${byPts[pt].c * pt} / ${byPts[pt].t * pt}점 획득</div>
                </div>
              `;
            })
            .join("")}
        </section>

        <section class="result-table-card">
          <div class="result-filter-row">
            <h2>문항별 정오표 (누르면 해당 문항으로 이동)</h2>
            <div class="seg" role="group" aria-label="문항 필터">
              <button type="button" class="seg-btn ${ui.resultFilter === "all" ? "is-active" : ""}" data-action="result-filter" data-filter="all">전체 50</button>
              <button type="button" class="seg-btn ${ui.resultFilter === "wrong" ? "is-active" : ""}" data-action="result-filter" data-filter="wrong">오답 ${wrongCnt}</button>
              <button type="button" class="seg-btn ${ui.resultFilter === "correct" ? "is-active" : ""}" data-action="result-filter" data-filter="correct">정답 ${correctCnt}</button>
            </div>
          </div>
          <div class="result-qgrid">
            ${filtered
              .map((it) => {
                const r = prog.answers[it.number];
                const stCls = r && r.checked ? (r.correct ? "is-correct" : "is-wrong") : "";
                const myAns = r && r.choice ? CIRCLED[r.choice] : "—";
                const realAns = it.q.specialRuling === "all_correct" ? "전원" : formatAnswerLabel(it.q);
                return `
                  <button type="button" class="result-qitem ${stCls}" data-action="jump" data-idx="${it.number - 1}">
                    <div class="result-qitem-top num">
                      <span>${it.number}번</span>
                      <span>${it.q.points}점</span>
                    </div>
                    <div class="result-qitem-sub num">내 답 ${myAns} · 정답 ${realAns}</div>
                  </button>
                `;
              })
              .join("")}
          </div>
        </section>
      </main>
    `;
  }

  function syncTheoryStyles() {
    const isV2 = ui.view === "home" && ui.homeTab === "theory2";
    const isV1 = ui.view === "home" && ui.homeTab === "theory";
    document.documentElement.dataset.theoryVer = isV2 ? "2" : isV1 ? "1" : "";
    document.querySelectorAll('link[data-theory-css="v1"]').forEach((l) => { l.disabled = isV2; });
    document.querySelectorAll('link[data-theory-css="v2"]').forEach((l) => { l.disabled = !isV2; });
  }

  function render() {
    const app = document.getElementById("app");
    if (!manifest) return;
    syncTheoryStyles();
    if (ui.view === "home") app.innerHTML = renderHome();
    else if (ui.view === "study") app.innerHTML = renderStudy();
    else if (ui.view === "result") app.innerHTML = renderResult();
  }

  // ================= EVENTS =================
  document.addEventListener("click", async (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    if (target.tagName === "A") e.preventDefault();
    const action = target.dataset.action;

    switch (action) {
      case "go-home": goHome("all"); break;
      case "go-units": goHome("units"); break;
      case "go-artifacts": goHome("artifacts"); break;
      case "toggle-theme": toggleTheme(); break;
      case "open-backup": document.getElementById("backup-dialog").showModal(); break;
      case "home-tab":
        if (target.dataset.tab === "corpus") {
          openCorpusTab(ui.corpusEraId, ui.corpusThemeId, true);
        } else {
          if (target.dataset.tab === "theory2" && !ui.theory2Id) {
            const avail = theory2Db ? Object.keys(theory2Db.notes || {}) : [];
            ui.theory2Id = avail.includes(ui.theoryId) ? ui.theoryId : avail[0] || "01-1";
          }
          ui.homeTab = target.dataset.tab;
          render();
          syncHash(true);
        }
        break;
      case "select-theory":
        ui.homeTab = "theory";
        ui.theoryId = target.dataset.theory;
        render();
        syncHash(true);
        window.scrollTo({ top: 0, behavior: "instant" });
        break;
      case "select-theory2":
        ui.homeTab = "theory2";
        ui.theory2Id = target.dataset.theory;
        render();
        syncHash(true);
        window.scrollTo({ top: 0, behavior: "instant" });
        break;
      case "artifact-era":
        ui.artifactEra = target.dataset.era;
        ui.artifactCat = "all";
        render();
        syncHash(true);
        break;
      case "artifact-cat":
        ui.artifactCat = target.dataset.cat;
        render();
        break;
      case "artifact-sort":
        ui.artifactSort = target.dataset.sort;
        render();
        break;
      case "start-artifact-qs":
        startArtifactQuestions(target.dataset.art);
        break;
      case "start-question-list":
        startQuestionList(target.dataset.questions || "", target.dataset.title || "관련 기출 풀기", "이론정리 · 유물 기출");
        break;
      case "open-corpus-theme":
        ui.corpusSearch = "";
        ui.corpusKind = "all";
        openCorpusTab(target.dataset.era, target.dataset.theme, true);
        window.scrollTo({ top: 0, behavior: "instant" });
        break;
      case "corpus-era":
        ui.corpusSearch = "";
        ui.corpusKind = "all";
        openCorpusTab(target.dataset.era, "all", true);
        break;
      case "corpus-theme":
        ui.corpusThemeId = target.dataset.theme;
        render();
        syncHash(true);
        break;
      case "corpus-kind":
        ui.corpusKind = target.dataset.kind;
        render();
        break;
      case "open-exam-q":
        startExam(Number(target.dataset.exam), { index: Number(target.dataset.num) - 1 });
        break;
      case "toggle-era": ui.openEraId = ui.openEraId === target.dataset.era ? null : target.dataset.era; render(); break;
      case "start-unit": startUnit(target.dataset.unit); break;
      case "open-exam": startExam(Number(target.dataset.exam)); break;
      case "start-wrong": startCollection("wrong", getWrongKeys(), 0); break;
      case "start-wrong-at": startCollection("wrong", getWrongKeys(), Number(target.dataset.idx)); break;
      case "start-bookmarks": startCollection("bookmarks", getBookmarkKeys(), 0); break;
      case "start-bm-at": startCollection("bookmarks", getBookmarkKeys(), Number(target.dataset.idx)); break;
      case "choose": setChoice(Number(target.dataset.choice)); break;
      case "check-answer": checkCurrentAnswer(); break;
      case "prev-q": if (ui.session) jumpTo(ui.session.index - 1); break;
      case "next-q": if (ui.session) jumpTo(ui.session.index + 1); break;
      case "jump": jumpTo(Number(target.dataset.idx)); break;
      case "jump-unanswered": jumpToNextUnanswered(); break;
      case "toggle-bm": toggleBookmark(Number(target.dataset.exam), Number(target.dataset.num)); break;
      case "toggle-shared": ui.sharedCollapsed = !ui.sharedCollapsed; render(); break;
      case "zoom-img": openLightbox(target.dataset.src || target.src, target.dataset.caption || ""); break;
      case "view-result": ui.resultFilter = "all"; ui.view = "result"; render(); syncHash(); window.scrollTo({ top: 0, behavior: "instant" }); break;
      case "back-to-study": ui.view = "study"; render(); syncHash(); break;
      case "result-filter": ui.resultFilter = target.dataset.filter; render(); break;
      case "retry-exam-wrong": {
        if (!ui.session || ui.session.type !== "exam") break;
        const prog = getExamProgress(ui.session.examId);
        const wKeys = ui.session.items
          .filter((it) => prog.answers[it.number] && prog.answers[it.number].checked && !prog.answers[it.number].correct)
          .map((it) => qKey(it.examId, it.number));
        startCollection("wrong", wKeys, 0);
        break;
      }
      case "reset-exam": {
        if (!ui.session || ui.session.type !== "exam") break;
        const ok = await askConfirm(
          `제${ui.session.examId}회 풀이 기록 초기화`,
          "이 회차의 선택한 답과 채점 기록을 지우고 처음부터 다시 풀까요?",
          "처음부터 다시 풀기"
        );
        if (ok) startExam(ui.session.examId, { reset: true });
        break;
      }
    }
  });

  document.addEventListener("toggle", (e) => {
    if (e.target && e.target.id === "qnav-details") {
      ui.navGridOpen = e.target.open;
    }
  }, true);

  document.addEventListener("change", (e) => {
    if (e.target.id === "qnav-range") {
      jumpTo(Number(e.target.value) - 1);
    }
  });

  let memoTimer = null;
  document.addEventListener("input", (e) => {
    if (e.target.id === "qnav-range") {
      const badge = document.querySelector(".qnav-badge");
      if (badge && ui.session) {
        const idx = Number(e.target.value) - 1;
        const it = ui.session.items[idx];
        badge.textContent = ui.session.type === "exam" && it ? `${it.number}번 문제` : `${idx + 1} / ${ui.session.items.length}`;
      }
      return;
    }
    if (e.target.id === "corpus-search") {
      ui.corpusSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const restored = document.getElementById("corpus-search");
      if (restored) {
        restored.focus();
        if (typeof pos === "number") restored.setSelectionRange(pos, pos);
      }
      return;
    }
    if (e.target.id === "artifact-search") {
      ui.artifactSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const restored = document.getElementById("artifact-search");
      if (restored) {
        restored.focus();
        if (typeof pos === "number") restored.setSelectionRange(pos, pos);
      }
      return;
    }
    if (e.target.id !== "memo-input") return;
    const item = getCurrentItem();
    if (!item) return;
    const key = qKey(item.examId, item.number);
    const val = e.target.value;
    const st = document.getElementById("memo-status");
    if (st) st.textContent = "저장 중…";
    clearTimeout(memoTimer);
    memoTimer = setTimeout(() => {
      if (val.trim()) store.memos[key] = val;
      else delete store.memos[key];
      saveStore();
      if (st) st.textContent = "저장됨";
    }, 300);
  });

  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
    if (ui.view !== "study" || !ui.session) return;

    if (e.key >= "1" && e.key <= "5") {
      e.preventDefault();
      setChoice(Number(e.key));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      jumpTo(ui.session.index - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      jumpTo(ui.session.index + 1);
    } else if (e.key === "b" || e.key === "B") {
      e.preventDefault();
      const it = getCurrentItem();
      if (it) toggleBookmark(it.examId, it.number);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const it = getCurrentItem();
      if (!it) return;
      const rec = getItemAnswerRecord(it);
      if (rec && rec.checked) {
        if (ui.session.index + 1 < ui.session.items.length) jumpTo(ui.session.index + 1);
        else if (ui.session.type === "exam") {
          ui.view = "result";
          render();
          syncHash();
        }
      } else if (rec && rec.choice) {
        checkCurrentAnswer();
      }
    }
  });

  window.addEventListener("popstate", () => {
    if (manifest) applyHashRoute();
  });

  window.addEventListener("hashchange", () => {
    if (manifest) applyHashRoute();
  });

  function initModals() {
    const lightbox = document.getElementById("lightbox");
    document.getElementById("lightbox-close").onclick = () => lightbox.close();
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox) lightbox.close();
    });

    const backupDlg = document.getElementById("backup-dialog");
    document.getElementById("backup-close").onclick = () => backupDlg.close();
    backupDlg.addEventListener("click", (e) => {
      if (e.target === backupDlg) backupDlg.close();
    });

    document.getElementById("btn-export-json").onclick = () => {
      const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `khpt-v3-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("학습 기록 백업 파일을 내려받았습니다.");
    };

    document.getElementById("input-import-json").onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || typeof data !== "object" || !data.exams) {
          throw new Error("유효한 백업 JSON 형식이 아닙니다.");
        }
        store = Object.assign(defaultStore(), data);
        applyTheme();
        saveStore();
        backupDlg.close();
        render();
        showToast("학습 기록을 복원했습니다.");
      } catch (err) {
        showToast(err.message || "파일을 읽는 중 오류가 발생했습니다.");
      } finally {
        e.target.value = "";
      }
    };

    document.getElementById("btn-reset-all").onclick = async () => {
      backupDlg.close();
      const ok = await askConfirm(
        "전체 학습 기록 초기화",
        "모든 회차의 풀이 기록, 오답, 북마크, 메모가 삭제됩니다. 계속할까요?",
        "전체 삭제"
      );
      if (!ok) return;
      const keepTheme = store.theme;
      store = defaultStore();
      store.theme = keepTheme;
      saveStore();
      goHome("all");
      showToast("전체 학습 기록을 초기화했습니다.");
    };
  }

  function boot() {
    applyTheme();
    initModals();
    manifest = window.__KHPT_MANIFEST__;
    unitsDb = window.__KHPT_UNITS__ || null;
    corpusMeta = window.__KHPT_CORPUS_META__ || null;
    theoryDb = window.__KHPT_THEORY__ || null;
    theory2Db = window.__KHPT_THEORY2__ || null;
    artifactsDb = window.__KHPT_ARTIFACTS__ || null;
    if (!manifest) {
      document.getElementById("app").innerHTML = `<div class="boot-loading">데이터 파일(<code>data/bundle/manifest.js</code>)을 찾지 못했습니다.</div>`;
      return;
    }
    applyHashRoute(true);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
