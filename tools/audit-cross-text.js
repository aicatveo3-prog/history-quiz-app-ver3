/**
 * 이론정리2 교차 본문 누락 + 경계선 제외 근거 자동 검수 (3대 자동 검수 #3)
 * 사용법:
 *   node tools/audit-cross-text.js 02-5                 # 본문 직접 일치 미연결 후보 검사
 *   node tools/audit-cross-text.js --borderline 02-5    # 경계선 제외(applied:false) 카드 본문 전문 강제 출력
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const modeBorderline = args.includes("--borderline");
const topicId = args.find((a) => /^\d{2}-\d+$/.test(a));

if (!topicId) {
  console.error("Usage: node tools/audit-cross-text.js [--borderline] <topicId>  (e.g. 02-5)");
  process.exit(1);
}

const eraId = topicId.slice(0, 2);
global.window = {};
eval(fs.readFileSync(path.join(root, `data/bundle/corpus-${eraId}.js`), "utf8"));
eval(fs.readFileSync(path.join(root, "data/bundle/theory2.js"), "utf8"));
eval(fs.readFileSync(path.join(root, "data/annotations/badge-map2.js"), "utf8"));
eval(fs.readFileSync(path.join(root, `data/annotations/ann-${eraId}.js`), "utf8"));

const theoryAnnSrc = fs.readFileSync(path.join(root, "js/theory2/theory-ann.js"), "utf8");
const mExtra = theoryAnnSrc.match(/const T2_EXTRA_MARKS = (\{[\s\S]*?\n  \});/);
const T2_EXTRA_MARKS = mExtra ? eval("(" + mExtra[1] + ")") : {};

const normKey = (s) => String(s || "").replace(/[\s·•ㆍ\-—(),.\[\]「」『』'"‘’“”?!~…:]+/g, "");
const splitParen = (t) => {
  const m = String(t).match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  return m ? { main: m[1].trim(), sub: m[2].trim() } : { main: String(t), sub: "" };
};

const STOP_KW = new Set([
  "신라", "백제", "고구려", "가야", "고려", "조선", "발해", "부여", "옥저", "동예", "삼한", "고조선",
  "철", "국호", "목간", "도사", "8성", "5방", "16품계", "9등급", "관등 승진", "관직 승진", "만장일치",
  "공주", "평양", "경주", "고령", "김해", "강화", "화순", "익산", "충주", "남원", "10월", "12월", "5월",
  "불교", "유교", "도교", "성왕", "무왕", "진흥왕", "법흥왕", "지증왕", "장수왕", "무령왕", "신문왕",
  "대대로", "일본도",
]);

// 62개 단원 전체 카드의 전문 텍스트 인덱스 구축
const cards = [];
const cardByKey = new Map();
for (const [tid, note] of Object.entries(window.__KHPT_THEORY2__.notes)) {
  (note.sections || []).forEach((s) =>
    (s.bullets || []).forEach((b) => {
      const key = `${tid}|def|${normKey(splitParen(b.term).main)}`;
      const full = [
        b.term,
        b.desc?.lead || "",
        ...(b.desc?.points || []).map((p) => `[${p.sub || ""}] ${p.text || ""}`),
      ].join("\n");
      const entry = { tid, kind: "def", key, title: b.term, full };
      cards.push(entry);
      cardByKey.set(key, entry);
    })
  );
  (note.clues || []).forEach((c) => {
    const key = `${tid}|clue|${normKey(c.keyword)}`;
    const full = `${c.keyword}\n${c.meaning || ""}`;
    const entry = { tid, kind: "clue", key, title: c.keyword, full };
    cards.push(entry);
    cardByKey.set(key, entry);
  });
  (note.traps || []).forEach((tr) => {
    const key = `${tid}|trap|${normKey(tr.title)}`;
    const full = `${tr.title}\n${tr.detail || ""}`;
    const entry = { tid, kind: "trap", key, title: tr.title, full };
    cards.push(entry);
    cardByKey.set(key, entry);
  });
}

if (modeBorderline) {
  const html = fs.readFileSync(path.join(root, "tools/theory2-review.html"), "utf8");
  const varName = `BORDERLINE_${topicId.replace("-", "")}`;
  const re = new RegExp(`const ${varName} = (\\[[\\s\\S]*?\\n      \\]);`);
  const m = html.match(re);
  if (!m) {
    console.error(`Not found: ${varName} in tools/theory2-review.html`);
    process.exit(1);
  }
  const list = eval("(" + m[1] + ")");
  console.log(`=== ${varName} 제외(applied:false) 카드 본문 전문 대조 ===`);
  let warn = 0;
  for (const item of list) {
    if (item.applied) continue;
    const card = cardByKey.get(item.slotKey);
    const relKws = [];
    for (const [q, rels] of Object.entries(item.rels || {})) {
      const ann = window.__KHPT_ANN__[q];
      const ms = [...((ann && ann.m) || []), ...(T2_EXTRA_MARKS[q] || [])];
      for (const tok of rels) {
        if (tok.startsWith("s:")) relKws.push(tok.slice(2));
        else if (/^c\d$/.test(tok)) ms.filter((x) => x.at === tok).forEach((x) => relKws.push(x.kw));
      }
    }
    const directHits = card ? [...new Set(relKws)].filter((kw) => kw.length >= 2 && card.full.includes(kw)) : [];
    if (directHits.length) warn++;
    console.log(`\n[${item.id}] ${item.title}`);
    console.log(`  대상 카드: ${item.slotKey}`);
    console.log(`  제외 사유(con): ${item.con}`);
    console.log(`  본문 직접 일치 키워드: ${directHits.length ? "⚠️ " + directHits.join(", ") : "없음"}`);
    console.log(`  --- 실제 카드 전문 ---`);
    console.log("  " + (card ? card.full.replace(/\n/g, "\n  ") : "(카드 없음!)"));
  }
  console.log(`\n=== 경계선 제외 카드 점검 완료: 본문 직접 일치 경고 ${warn}건 ===`);
  process.exit(0);
}

// 대상 단원 문항 수집
const th = window.__KHPT_CORPUS_ERAS__[eraId].themes.find((t) => t.id === topicId);
const qids = [...new Set(th.items.filter((it) => it.kind === "stimulus").map((it) => it.questionId))].sort((a, b) => {
  const [ae, an] = a.split("-").map(Number);
  const [be, bn] = b.split("-").map(Number);
  return be - ae || an - bn;
});

const bm = window.__KHPT_BADGE_MAP2__;
let missCount = 0;

for (const qid of qids) {
  const ann = window.__KHPT_ANN__[qid];
  const marks = [...((ann && ann.m) || []), ...(T2_EXTRA_MARKS[qid] || [])];
  const seenKw = new Set();
  const byKey = new Map();

  for (const m of marks) {
    const kw = String(m.kw || "").trim();
    if (kw.length < 2 || STOP_KW.has(kw) || seenKw.has(`${m.at}:${kw}`)) continue;
    seenKw.add(`${m.at}:${kw}`);

    // 공백 경계 존중: "은병"이 "맡은 병부"에 매칭되지 않도록 원문 기준 검색
    for (const card of cards) {
      const idx = card.full.indexOf(kw);
      if (idx < 0) continue;
      const slot = bm[card.key];
      const linked = slot && ((slot.c || []).includes(qid) || (slot.r || []).includes(qid));
      if (!linked) {
        const snip = card.full.slice(Math.max(0, idx - 22), idx + kw.length + 34).replace(/\s+/g, " ");
        if (!byKey.has(card.key)) byKey.set(card.key, []);
        byKey.get(card.key).push({ at: m.at, kw, snip });
      }
    }
  }

  if (byKey.size) {
    console.log(`\n[${qid}] 미연결 본문 일치 후보 (${byKey.size}개 카드):`);
    for (const [key, list] of byKey.entries()) {
      const kws = [...new Set(list.map((x) => `${x.at}:${x.kw}`))].join(", ");
      console.log(`  - ${key}  [${kws}]`);
      console.log(`      "...${list[0].snip}..."`);
      missCount++;
    }
  }
}

console.log(`\n=== audit-cross-text (${topicId}) 완료: ${qids.length}문항 검사 -> 미연결 카드 ${missCount}건 ===`);
