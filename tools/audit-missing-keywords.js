/**
 * 이론정리2 누락 키워드 역방향 자동 검수기
 * - 해당 단원 이론 카드(05 사료 단서 키워드 + 본문 핵심어)가 실제 기출 지문 텍스트(corpus)에는 등장하는데
 *   ann-*.js (및 theory-ann.js의 T2_EXTRA_MARKS)에 파란 네모 좌표가 누락된 항목을 자동으로 검출합니다.
 * - 사용법: node tools/audit-missing-keywords.js 01-4
 */
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const BASE = path.dirname(__dirname);
const topicId = process.argv[2];
if (!topicId) {
  console.error("Usage: node tools/audit-missing-keywords.js <topicId e.g. 01-4>");
  process.exit(1);
}
const eraId = topicId.split("-")[0];

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(BASE, `data/bundle/corpus-${eraId}.js`), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(BASE, "data/bundle/theory2.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(BASE, "data/annotations/index.js"), "utf8"), ctx);

const note = ctx.window.__KHPT_THEORY2__.notes[topicId];
const theme = (ctx.window.__KHPT_CORPUS_ERAS__[eraId].themes || []).find(t => t.id === topicId);
if (!note || !theme) {
  console.error("Topic not found:", topicId);
  process.exit(1);
}

// Extract T2_EXTRA_MARKS from js/theory2/theory-ann.js
const annJs = fs.readFileSync(path.join(BASE, "js/theory2/theory-ann.js"), "utf8");
const mExtra = annJs.match(/const T2_EXTRA_MARKS = (\{[\s\S]*?\n  \});/);
const extraMarks = mExtra ? vm.runInNewContext("(" + mExtra[1] + ")") : {};

// Load required ann-*.js files
const stims = (theme.items || []).filter(it => it.kind === "stimulus");
const files = new Set();
stims.forEach(s => { const f = ctx.window.__KHPT_ANN_INDEX__[s.questionId]; if (f) files.add(f); });
files.forEach(f => vm.runInContext(fs.readFileSync(path.join(BASE, `data/annotations/ann-${f}.js`), "utf8"), ctx));
const anns = ctx.window.__KHPT_ANN__ || {};

// Collect all clue keywords from the topic's theory2 note
const kwSet = new Set();
(note.clues || []).forEach(c => {
  String(c.keyword || "").split(/[·•,/()—→↔]+/).forEach(tok => {
    const t = tok.trim();
    if (t.length >= 2) kwSet.add(t);
  });
});
const kws = [...kwSet];

let missingTotal = 0;
stims.forEach(s => {
  const qid = s.questionId;
  const text = String(s.text || "");
  const ann = anns[qid] || { m: [] };
  const allS = [
    ...(ann.m || []).filter(m => m.at === "s").map(m => m.kw),
    ...(extraMarks[qid] || []).filter(m => m.at === "s").map(m => m.kw),
  ];
  const norm = x => String(x || "").replace(/\s+/g, "");
  const missing = kws.filter(kw => {
    if (!text.includes(kw)) return false;
    const nk = norm(kw);
    return !allS.some(mk => {
      const nm = norm(mk);
      return nm.includes(nk) || nk.includes(nm);
    });
  });
  if (missing.length) {
    missingTotal += missing.length;
    console.log(`[${qid}] MISSING in marks: ${missing.join(", ")}`);
  }
});
console.log(`Checked ${stims.length} questions (${kws.length} clue keywords) -> Missing stimulus marks: ${missingTotal}`);
