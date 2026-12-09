/* 이론정리 화면 렌더러
 * - app.js가 이론정리 탭을 그릴 때 window.KHPT_Theory.renderPage(...)를 호출합니다.
 * - 버튼 동작은 app.js의 data-action(home-tab · select-theory · start-unit · open-corpus-theme)을 그대로 사용하고,
 *   주제 목록 창 · 맨 위로 버튼만 이 파일이 직접 처리합니다(data-t2).
 * - 반드시 app.js보다 먼저 불러와야 합니다(주제 목록 창을 먼저 닫은 뒤 app.js가 화면을 다시 그리도록).
 */
(() => {
  "use strict";

  // ================= ICONS =================
  const IC = {
    list: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`,
    chevR: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    chevL: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    up: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
    close: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    alert: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>`,
    play: `<svg class="ic ic-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5v15l13-7.5-13-7.5Z"/></svg>`,
    book: `<svg class="ic t2-src-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  };

  // ================= HELPERS =================
  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  // "고왕 (대조영)" → { main: "고왕", sub: "대조영" }
  function splitParen(text) {
    const m = String(text).match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    return m ? { main: m[1].trim(), sub: m[2].trim() } : { main: String(text), sub: "" };
  }

  // ================= KEYWORD HIGHLIGHT + PRIMARY SOURCE LINKS =================
  // 05 사료 키워드와 ‘따옴표 용어’를 본문 전체에서 형광 밑줄로 강조 + note.sources 트리거를 원문 팝오버 링크로 변환
  // 사료 링크 절제 원칙: 사료 1건당 본문 설명 1회 + 05 사료 키워드 1회(최대 2회)만 연결하고,
  // 상단 흐름·소제목·리드 요약·주의 박스·오답 함정에는 링크를 넣지 않습니다.
  let KW_RE = null;
  let BODY_SRC_RE = null;
  let BODY_SRC_TRIG_MAP = new Map();
  let CLUE_SRC_RE = null;
  let CLUE_SRC_TRIG_MAP = new Map();
  let BODY_SRC_USED = new Set();
  let CLUE_SRC_USED = new Set();
  let BODY_FALLBACK_KEYS = new Set();
  const SRC_REGISTRY = new Map();

  function extractRichBodyTexts(val, out) {
    if (val == null) return;
    if (typeof val === "object" && !Array.isArray(val)) {
      const hasDetail = Boolean(val.body || (Array.isArray(val.points) && val.points.length));
      if (!hasDetail && val.lead) out.push(String(val.lead));
      if (val.body) out.push(String(val.body));
      if (Array.isArray(val.points)) {
        for (const pt of val.points) {
          if (pt && pt.text) out.push(String(pt.text));
        }
      }
      return;
    }
    out.push(String(val));
  }

  function collectEligibleBodyText(note) {
    const out = [];
    for (const sec of (note && note.sections) || []) {
      for (const b of sec.bullets || []) {
        extractRichBodyTexts(b && b.desc, out);
      }
      if (sec.table && Array.isArray(sec.table.rows)) {
        const headers = sec.table.headers || [];
        const lastIdx = Math.max(0, headers.length - 1);
        const hasArts = Boolean((sec.artifacts && sec.artifacts.length) || (sec.artifactIds && sec.artifactIds.length));
        const hasDiag = sec.table.rows.some((r) => r.some((c) => c && typeof c === "object" && c.diagram && DIAGRAMS[c.diagram]));
        if (isGeoTable(sec.table)) {
          for (const r of sec.table.rows) {
            if (r && r[2] != null) out.push(String(r[2]));
          }
        } else if (hasArts || hasDiag) {
          for (const r of sec.table.rows) {
            if (r && r.length) extractRichBodyTexts(r[r.length - 1], out);
          }
        } else {
          for (const r of sec.table.rows) {
            if (!Array.isArray(r)) continue;
            for (let ci = 1; ci < r.length; ci++) {
              const cell = r[ci];
              if (cell && typeof cell === "object") extractRichBodyTexts(cell, out);
              else if (ci !== 1 || ci === lastIdx) out.push(String(cell == null ? "" : cell));
            }
          }
        }
      }
    }
    return out.join("\n");
  }

  function compileTriggerRegex(triggers) {
    if (!triggers.length) return null;
    const unique = [...new Set(triggers)].sort((a, b) => b.length - a.length);
    return new RegExp(unique.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  }

  function buildSourceMatchers(note) {
    BODY_SRC_TRIG_MAP = new Map();
    CLUE_SRC_TRIG_MAP = new Map();
    BODY_SRC_USED = new Set();
    CLUE_SRC_USED = new Set();
    BODY_FALLBACK_KEYS = new Set();

    const sources = (note && note.sources) || {};
    const bodyText = collectEligibleBodyText(note);
    const bodyTriggers = [];
    const clueTriggers = [];

    for (const [sid, src] of Object.entries(sources)) {
      const fullKey = `${note.id || "note"}::${sid}`;
      SRC_REGISTRY.set(fullKey, src);
      const cleanTrigs = (src.triggers || []).map((t) => String(t || "").trim()).filter(Boolean);
      if (!cleanTrigs.length) continue;

      for (const t of cleanTrigs) {
        if (!CLUE_SRC_TRIG_MAP.has(t)) CLUE_SRC_TRIG_MAP.set(t, fullKey);
        clueTriggers.push(t);
      }

      // 본문에서는 사료별 대표 트리거(triggers 앞쪽 우선) 중 실제 본문에 등장하는 첫 트리거 1개만 연결
      const preferred = cleanTrigs.find((t) => bodyText.includes(t) && !BODY_SRC_TRIG_MAP.has(t));
      if (preferred) {
        BODY_SRC_TRIG_MAP.set(preferred, fullKey);
        bodyTriggers.push(preferred);
      } else {
        BODY_FALLBACK_KEYS.add(fullKey);
        for (const t of cleanTrigs) {
          if (!BODY_SRC_TRIG_MAP.has(t)) {
            BODY_SRC_TRIG_MAP.set(t, fullKey);
            bodyTriggers.push(t);
          }
        }
      }
    }

    BODY_SRC_RE = compileTriggerRegex(bodyTriggers);
    CLUE_SRC_RE = compileTriggerRegex(clueTriggers);
  }

  function buildKeywordRegex(note) {
    const set = new Set();
    for (const c of note.clues || []) {
      String(c.keyword)
        .split(/\s*(?<!\d)·\s*|\s*·(?!\d)\s*|[『』「」]/) // 5·16처럼 숫자 사이 가운뎃점은 날짜 이름이라 자르지 않음
        .map((k) => k.trim())
        .filter((k) => k.length >= 2)
        .forEach((k) => {
          set.add(k);
          // 날짜가 든 이름은 줄여 쓴 모양도 칠함: 제주 4·3 사건 → 4·3 사건, 제주 4·3 / 10·26 사태 → 10·26
          const m = k.match(/제?\d+·\d+차?/);
          if (!m) return;
          set.add(k.slice(m.index));
          const head = k.slice(0, m.index + m[0].length);
          if (head.indexOf("·") >= 2) set.add(head); // 5·16처럼 앞이 한 글자면 날짜만으로는 칠하지 않음
        });
    }
    // 두 글자 키워드(황후·인안 등)는 '효의황후'처럼 다른 낱말 속에 섞인 경우는 강조하지 않음
    const kws = [...set]
      .sort((a, b) => b.length - a.length)
      .map((k) => {
        const e = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return k.length <= 2 ? `(?<![가-힣])${e}` : e;
      });
    return new RegExp(["‘[^’]{1,24}’", ...kws].join("|"), "g");
  }

  function hlPlain(s) {
    if (!KW_RE) return esc(s);
    let out = "";
    let last = 0;
    KW_RE.lastIndex = 0;
    let m;
    while ((m = KW_RE.exec(s))) {
      out += esc(s.slice(last, m.index)) + `<mark class="t2-kw">${esc(m[0])}</mark>`;
      last = m.index + m[0].length;
      if (m[0].length === 0) KW_RE.lastIndex++;
    }
    return out + esc(s.slice(last));
  }

  function hl(text, opts = {}) {
    const s = String(text == null ? "" : text);
    const plain = (part) => (opts.srcOnly ? esc(part) : hlPlain(part));
    if (opts.noSrc) return plain(s);

    const zone = opts.zone || "body";
    const isClueZone = zone === "clues" || zone === "cluesFallback";
    const re = isClueZone ? CLUE_SRC_RE : BODY_SRC_RE;
    const trigMap = isClueZone ? CLUE_SRC_TRIG_MAP : BODY_SRC_TRIG_MAP;
    const usedSet = isClueZone ? CLUE_SRC_USED : BODY_SRC_USED;
    if (!re) return plain(s);

    let out = "";
    let last = 0;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      const key = trigMap.get(m[0]);
      const canLink =
        key &&
        (zone === "cluesFallback"
          ? !BODY_SRC_USED.has(key) && !CLUE_SRC_USED.has(key)
          : zone === "subFallback"
            ? BODY_FALLBACK_KEYS.has(key) && !BODY_SRC_USED.has(key)
            : !usedSet.has(key));
      if (canLink) {
        out += plain(s.slice(last, m.index));
        out += `<button type="button" class="t2-src-ref" data-src-key="${esc(key)}" aria-haspopup="dialog" aria-expanded="false">${esc(m[0])}${IC.book}</button>`;
        usedSet.add(key);
        last = m.index + m[0].length;
      }
      if (m[0].length === 0) re.lastIndex++;
    }
    return out + plain(s.slice(last));
  }

  function hlSrcOnly(text, opts = {}) {
    return hl(text, { ...opts, srcOnly: true });
  }

  // ================= FREQUENCY METER =================
  // 출제 빈도를 3단계로 통일: 10회 이상 / 5~9회 / 1~4회
  function parseFreq(raw) {
    if (raw == null || raw === "") return null;
    const n = typeof raw === "number" ? raw : (String(raw).match(/(\d+)\s*회/) || [])[1];
    const count = n != null ? Number(n) : null;
    const level = count == null ? 2 : count >= 10 ? 3 : count >= 5 ? 2 : count > 0 ? 1 : 0;
    return { count, level };
  }

  function freqBadge(raw, opts = {}) {
    const f = parseFreq(raw);
    if (!f) return "";
    const label = opts.label || (f.count != null ? `${f.count}회` : "빈출");
    const levelName = ["미연결", "가끔 출제", "자주 출제", "최다 빈출"][f.level];
    const title = f.count === 0 ? "기출 미연결 (0회)" : f.count != null ? `제61~81회 기출 ${f.count}회 출제 · ${levelName}` : `제61~81회 반복 출제 · 횟수 미집계`;
    return `
      <span class="t2-freq lv-${f.level}" title="${esc(title)}">
        <span class="t2-freq-bars" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="t2-freq-num num">${esc(label)}</span>
        ${f.level === 3 && !opts.compact ? `<span class="t2-freq-hot">최다</span>` : ""}
        <span class="sr-only">${esc(title)}</span>
      </span>`;
  }

  // ================= TAG TONES =================
  function toneOf(text) {
    const t = String(text);
    if (/^당|원|송|외래|백제|석탑|탑|풍속|서민|불교\s*건축/.test(t)) return "b";
    if (/고구려|계승|청자|도자|불상|조각|진경|산수|전통/.test(t)) return "a";
    if (/황제|왕실|신라|과학|인쇄|목조|건축|실학|중농|중상|국학/.test(t)) return "c";
    return "d";
  }

  function stripEraPrefix(name) {
    return String(name || "").replace(/^(?:발해|고구려|백제|신라|통일\s*신라|가야|고려|조선(?:\s*(?:전기|후기))?)\s+/, "");
  }

  // ================= TEXT BLOCKS =================
  // "A → B → C" 흐름은 단계마다 줄을 바꾸고, 둘째 줄부터 화살표를 앞에 둡니다(줄바꿈돼도 글머리 정렬 유지)
  function arrowSteps(text, opts = {}) {
    const s = String(text == null ? "" : text);
    const parts = s.split(/\s*→\s*/).filter((p) => p.trim());
    if (parts.length < 2) return hl(s, opts);
    return `<span class="t2-steps">${parts
      .map((p, i) =>
        i === 0
          ? `<span class="t2-step">${hl(p, opts)}</span>`
          : `<span class="t2-step is-next"><i class="t2-step-arrow">→</i><span>${hl(p, opts)}</span></span>`
      )
      .join("")}</span>`;
  }

  function renderRich(val, opts = {}) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const hasDetail = Boolean(val.body || (Array.isArray(val.points) && val.points.length));
      const lead = val.lead ? `<p class="t2-rich-lead">${arrowSteps(val.lead, { noSrc: hasDetail })}</p>` : "";
      const body = val.body ? `<p class="t2-rich-body">${arrowSteps(val.body)}</p>` : "";
      const pts =
        Array.isArray(val.points) && val.points.length
          ? `<ul class="t2-rich-points">${val.points
              .map(
                (pt) =>
                  `<li>${pt.sub ? `<strong class="t2-rich-sub">${hlSrcOnly(pt.sub, { zone: "subFallback" })}</strong><span class="t2-rich-sep">:</span> ` : ""}${arrowSteps(pt.text || "")}</li>`
              )
              .join("")}</ul>`
          : "";
      const cmp =
        val.compare && Array.isArray(val.compare.items) && val.compare.items.length
          ? `<div class="t2-era-cmp">
              ${val.compare.label ? `<span class="t2-era-cmp-label">${esc(val.compare.label)}</span>` : ""}
              <div class="t2-era-cmp-list">${val.compare.items
                .map(
                  (it) =>
                    `<span class="t2-era-pill ${it.self ? "is-self" : ""}">${it.era ? `<em>${esc(it.era)}</em>` : ""}<b>${esc(it.name || "")}</b></span>`
                )
                .join("")}</div>
            </div>`
          : "";
      return `<div class="t2-rich">${lead}${body}${pts}${cmp}</div>`;
    }
    if (opts.mode === "def") {
      const desc = String(val || "");
      return /[①②③④⑤]/.test(desc)
        ? `<ol class="t2-def-steps">${desc
            .split(/(?=[①②③④⑤])/)
            .map((x) => x.trim())
            .filter(Boolean)
            .map((x) => `<li><span class="t2-step-n">${esc(x[0])}</span><span>${hl(x.slice(1).trim())}</span></li>`)
            .join("")}</ol>`
        : `<p>${arrowSteps(desc)}</p>`;
    }
    return cellBody(val);
  }

  function cellBody(text) {
    if (text && typeof text === "object") return renderRich(text);
    const s = String(text);
    if (s.length > 48 && s.includes(" · ")) {
      return `<ul class="t2-cell-list">${s
        .split(" · ")
        .map((p) => `<li>${arrowSteps(p)}</li>`)
        .join("")}</ul>`;
    }
    return arrowSteps(s);
  }

  // ================= TABLE =================
  function renderTable(tbl, ctx) {
    const headers = tbl.headers || [];
    const rows = tbl.rows || [];
    const col0 = rows.map((r) => r[0]);
    const tagMode = new Set(col0).size < col0.length; // 1열 값이 반복되면 색 태그로 묶어 보이기
    const lastIdx = headers.length - 1;

    const body = rows
      .map((row) => {
        const cells = row.map((cell, ci) => {
          const label = esc(headers[ci] || "");
          if (ci === 0) {
            if (tagMode) {
              return `<td class="t2-td-key" data-label="${label}"><span class="t2-tag tone-${toneOf(cell)}">${esc(cell)}</span></td>`;
            }
            const p = splitParen(cell);
            return `<td class="t2-td-key" data-label="${label}"><strong>${esc(p.main)}</strong>${p.sub ? `<span class="t2-td-sub">${esc(p.sub)}</span>` : ""}</td>`;
          }

          if (cell && typeof cell === "object") {
            return `<td data-label="${label}">${renderRich(cell)}</td>`;
          }

          let text = String(cell);
          let extra = "";
          // 유물 사진 데이터와 표 본문의 출제 횟수가 다를 때, 유물 데이터(출제 문항 목록) 하나로 통일
          const m = text.match(/\s*\(이미지 선지 (\d+)회 출제\)/);
          if (m && ctx && ctx.arts && ci === lastIdx) {
            const keyName = String(row[1] || "");
            const art = ctx.arts.find((a) => keyName.includes(a.name.replace(/^발해\s+/, "")));
            if (art) {
              text = text.replace(m[0], "");
              extra = `<span class="t2-cell-freq">이미지 선지 ${freqBadge(0, { compact: true })}</span>`;
            }
          }

          const inner = `${ci === 1 && ci !== lastIdx ? `<strong class="t2-td-strong">${hl(text, { noSrc: true })}</strong>` : cellBody(text)}${extra}`;
          return `<td data-label="${label}">${inner}</td>`;
        });
        return `<tr>${cells.join("")}</tr>`;
      })
      .join("");

    return `
      <div class="t2-table-wrap">
        <table class="t2-table cols-${headers.length}">
          <thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
  }

  // ================= DEFINITION LIST =================
  function renderDefs(bullets) {
    return `
      <dl class="t2-defs">
        ${bullets
          .map((b) => {
            const p = splitParen(b.term);
            const f = parseFreq(b.freq);
            const descHtml = renderRich(b.desc, { mode: "def" });
            return `
              <div class="t2-def ${f && f.level === 3 ? "is-hot" : ""}">
                <dt>
                  <span class="t2-def-term">${esc(p.main)}</span>
                  ${p.sub ? `<span class="t2-def-sub">${esc(p.sub)}</span>` : ""}
                  ${freqBadge(b.freq)}
                </dt>
                <dd>${descHtml}</dd>
              </div>`;
          })
          .join("")}
      </dl>`;
  }

  // 표 없이 사진만 있는 섹션용 (다른 주제 대비)
  function renderGallery(items) {
    return `
      <div class="t2-gallery" role="list" aria-label="관련 기출 유물 사진">
        ${items
          .map(({ art, tag }) => {
            const shortName = art.name.replace(/^발해\s+/, "");
            const points = (art.examPoints || []).slice(0, 2);
            return `
              <div class="t2-art" role="listitem" data-art-id="${esc(art.id)}">
                <span class="t2-art-stage">
                  <img src="data/${esc(art.image)}" width="${art.width}" height="${art.height}" loading="lazy" decoding="async" alt="${esc(art.name)}">
                </span>
                <span class="t2-art-meta">
                  <span class="t2-art-top">
                    ${tag ? `<span class="t2-tag tone-${toneOf(tag)} is-sm">${esc(tag)}</span>` : ""}
                    ${freqBadge(0, { compact: true })}
                  </span>
                  <strong class="t2-art-name">${esc(shortName)}</strong>
                  ${points.length ? `<span class="t2-art-points">${points.map((p) => `<span>${esc(p)}</span>`).join("")}</span>` : ""}
                </span>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  // ================= 5경 지도 =================
  // 바탕 해안선: Natural Earth 1:50m 육지 데이터(퍼블릭 도메인)를 이 지도 범위로 잘라 단순화한 것.
  // 발해·신라 경계는 선왕 무렵 최대 영역을 나타낸 대략적인 선입니다(역사 지도마다 조금씩 다름).
  const GEO_LAND = "M735.9,666.0L597.3,666.0L609.1,662.4L614.0,662.7L616.8,666.0L645.8,665.6L656.3,663.6L667.0,658.3L686.0,656.2L699.1,651.2L703.2,652.7L701.7,660.5L703.3,663.0L705.9,664.4L721.6,665.8L735.9,655.7ZM735.9,-60.0L735.9,129.3L730.3,133.6L715.0,157.7L712.8,165.9L702.8,174.9L697.2,184.5L647.1,219.1L633.8,226.2L628.3,226.3L609.2,234.1L604.7,232.7L602.0,227.5L596.1,228.4L589.2,223.4L583.2,223.7L579.0,221.4L571.0,223.0L572.5,201.6L571.3,197.2L558.8,208.8L555.1,210.3L551.6,210.3L553.0,205.7L558.0,199.2L554.8,197.9L548.4,200.7L535.9,216.2L530.4,226.6L525.9,229.7L520.0,238.4L510.5,238.0L502.0,235.6L499.9,236.6L505.5,244.7L500.9,256.4L496.7,259.6L488.7,257.9L478.9,265.0L476.3,270.2L468.6,276.5L462.8,287.7L457.5,293.3L454.3,300.3L454.1,306.3L457.5,312.5L457.8,317.8L455.4,328.6L456.9,340.1L455.3,344.6L438.9,352.5L434.7,356.3L428.6,366.5L421.2,370.3L416.7,374.4L410.5,376.9L406.3,384.1L401.9,388.2L392.6,393.8L383.8,394.0L377.5,396.2L373.2,402.3L359.9,409.1L358.0,414.2L358.9,428.3L357.8,433.4L354.9,431.9L353.3,433.6L351.5,438.2L352.2,443.5L369.5,451.0L377.9,462.1L393.8,475.2L406.8,505.5L426.0,535.4L438.7,559.5L442.4,572.5L444.8,591.5L443.1,597.8L443.5,607.8L441.3,616.6L441.8,632.9L444.2,635.6L449.3,633.0L442.4,666.0L311.8,666.0L317.3,661.7L311.6,659.6L311.7,657.1L321.8,649.8L323.4,643.7L318.8,640.7L320.9,635.2L314.0,626.0L314.3,607.3L311.7,594.3L307.2,596.9L297.9,594.5L297.1,589.6L299.5,583.7L305.6,578.5L309.0,577.9L311.6,575.6L315.7,574.9L320.5,578.4L324.9,579.1L328.7,586.5L329.1,584.2L333.4,579.6L328.7,577.5L323.1,564.4L325.2,558.3L318.9,549.1L319.3,543.0L315.1,533.0L318.1,529.1L306.4,523.3L299.0,526.3L295.2,531.4L292.1,523.8L287.3,523.6L279.6,516.8L276.2,518.2L271.3,527.1L265.3,532.1L261.3,532.6L259.2,525.4L249.9,523.1L244.8,520.1L256.3,512.6L254.6,511.1L245.1,511.3L241.2,509.2L235.4,510.0L231.6,508.3L239.8,502.0L239.9,495.5L244.1,487.1L248.3,482.6L259.0,476.1L270.0,474.9L264.2,471.2L258.6,471.4L252.8,467.7L252.3,463.7L263.5,438.7L261.5,424.4L249.7,420.6L235.3,410.5L233.7,411.5L233.4,416.8L229.2,419.1L225.5,408.6L216.2,401.6L217.5,396.2L216.3,395.3L212.6,400.6L205.4,405.6L190.0,406.6L185.2,403.1L182.0,408.8L171.7,410.2L166.2,414.8L157.6,415.6L154.4,418.8L148.9,420.0L126.4,434.0L117.0,446.8L110.7,452.8L105.4,456.2L97.0,455.8L95.1,458.7L96.7,462.5L95.9,464.1L81.1,467.5L74.2,472.1L71.7,460.8L97.2,449.4L95.0,442.8L103.5,432.8L79.2,432.9L80.3,428.8L78.9,423.3L85.0,418.7L90.0,417.7L88.0,410.7L90.0,405.3L102.7,398.9L120.0,374.6L123.2,366.0L123.7,363.5L119.5,359.9L117.8,354.8L105.2,345.5L104.1,337.6L99.4,345.3L74.7,341.9L63.5,355.0L56.7,360.7L43.7,382.2L4.1,401.8L-4.9,410.9L-10.7,422.4L-12.3,431.5L-20.5,442.7L-26.3,446.0L-39.0,445.4L-44.6,448.3L-44.6,509.8L-31.2,508.4L-25.0,513.4L-21.1,521.7L-20.7,529.4L-18.4,533.9L-22.7,537.6L-24.3,556.1L-17.3,563.9L-9.4,567.7L-2.2,568.5L11.6,566.7L17.2,560.8L17.1,555.0L29.3,546.3L36.2,538.6L33.8,535.3L55.8,526.0L69.1,532.5L76.7,540.0L84.2,541.3L95.4,548.4L109.9,549.3L114.1,544.2L116.3,544.6L119.0,548.6L126.6,551.7L138.3,550.4L141.2,551.8L137.0,556.9L137.7,565.2L131.4,571.9L134.8,575.9L134.6,579.2L126.7,586.1L122.2,585.1L118.7,578.5L108.4,578.4L96.7,585.8L69.3,599.3L66.4,600.2L61.6,597.9L58.5,598.1L57.9,599.5L61.7,603.7L62.2,609.3L60.1,610.5L56.9,608.6L54.0,611.2L52.7,625.9L50.8,628.2L39.9,632.8L37.0,629.4L37.0,622.3L30.4,623.8L26.6,628.9L30.4,635.0L35.1,636.9L24.8,644.3L21.4,651.6L16.3,657.3L9.9,660.7L6.1,666.0L-44.6,666.0L-44.6,-60.0Z";
  window.KHPT_LAND_NE2 = GEO_LAND; // 만주까지의 해안선 (theory2/theory-eramaps.js 에서도 씀)

  const GEO = {
    // [경도, 위도]
    capitals: {
      상경: { at: [129.18, 44.05], capital: true, side: "w" }, // 헤이룽장성 닝안 (이름은 왼쪽: 오른쪽은 천도 화살표 자리)
      중경: { at: [128.98, 42.55] }, // 지린성 허룽 서고성
      동경: { at: [130.33, 42.87] }, // 지린성 훈춘 팔련성
      남경: { at: [128.32, 40.05] }, // 함경남도 북청 일대
      서경: { at: [126.9, 41.8] }, // 지린성 린장 일대
    },
    // 천도 순서: 건국지 동모산 → 중경 → 상경 → 동경 → 다시 상경
    origin: { name: "동모산", sub: "건국", at: [128.22, 43.37] },
    moves: [
      { n: 1, from: "동모산", to: "중경", who: "문왕", bend: 0.28 },
      { n: 2, from: "중경", to: "상경", who: "문왕", bend: 0.12 },
      { n: 3, from: "상경", to: "동경", who: "문왕 말", bend: -0.42 },
      { n: 4, from: "동경", to: "상경", who: "성왕", bend: -0.1 },
    ],
    // 발해 영역: 바다 쪽은 일부러 바다까지 넓게 그리고 육지 모양으로 잘라 해안선을 정확히 따르게 함
    balhae: [[123.6, 47.6], [136.0, 47.6], [136.0, 41.0], [130.5, 39.8], [128.3, 39.2], [127.3, 39.3], [126.8, 39.25], [126.3, 39.15], [125.8, 39.05], [125.4, 38.85], [125.1, 38.75], [124.6, 38.8], [124.2, 39.6], [124.0, 40.5], [123.6, 41.5], [123.2, 42.5], [123.0, 43.5], [123.3, 44.6], [123.9, 45.6]],
    // 신라: 대동강 ~ 원산만 남쪽
    silla: [[124.0, 38.85], [125.1, 38.75], [125.4, 38.85], [125.8, 39.05], [126.3, 39.15], [126.8, 39.25], [127.3, 39.3], [128.3, 39.2], [131.0, 39.2], [131.0, 35.5], [124.0, 35.5]],
    labels: [
      { t: "발해", at: [127.6, 45.35], cls: "is-balhae", fs: 22 },
      { t: "당", at: [121.2, 42.6], cls: "is-state", fs: 20 },
      { t: "거란", at: [120.6, 45.3], cls: "is-state is-sm", fs: 15 },
      { t: "신라", at: [128.2, 37.75], cls: "is-state is-silla", fs: 20 },
      { t: "동해", at: [132.4, 39.9], cls: "is-sea", fs: 15 },
      { t: "서해", at: [123.7, 37.9], cls: "is-sea", fs: 15 },
    ],
  };

  const GX = (lon) => (lon - 119.5) * 44.6;
  const GY = (lat) => (46.6 - lat) * 60;
  const gpts = (arr) => arr.map(([lon, lat]) => `${GX(lon).toFixed(1)},${GY(lat).toFixed(1)}`).join(" ");

  function geoSvg(rows, mode) {
    const core = mode === "core";
    const m = core ? 1.3 : 1; // 모바일은 발해 중심부를 확대해 보여 주므로 글자를 키움
    const vb = core ? [GX(124.2), GY(46.0), GX(133.2) - GX(124.2), GY(37.3) - GY(46.0)] : [0, 0, GX(134.8), GY(37.0)];
    const names = new Set(rows.map((r) => String(r[0])));
    const uid = core ? "c" : "f"; // 같은 페이지에서 id 충돌 방지

    const labels = GEO.labels
      .map((l) => `<text class="t2-map-label ${l.cls}" x="${GX(l.at[0]).toFixed(1)}" y="${GY(l.at[1]).toFixed(1)}" text-anchor="middle" style="font-size:${l.fs * m}px">${esc(l.t)}</text>`)
      .join("");

    const caps = Object.entries(GEO.capitals)
      .filter(([k]) => names.has(k))
      .map(([k, c]) => {
        const x = GX(c.at[0]);
        const y = GY(c.at[1]);
        const fs = 15 * m;
        const west = c.side === "w";
        const tx = west ? x - (c.capital ? 14 : 12) * m : x + 12 * m;
        return `
          <g class="t2-map-cap ${c.capital ? "is-capital" : ""}" data-k="${esc(k)}">
            ${c.capital ? `<circle class="t2-map-cap-ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(9.5 * m).toFixed(1)}"/>` : ""}
            <circle class="t2-map-cap-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${((c.capital ? 5.5 : 5) * m).toFixed(1)}"/>
            <text class="t2-map-cap-t" x="${tx.toFixed(1)}" y="${(y + fs * 0.36).toFixed(1)}" text-anchor="${west ? "end" : "start"}" style="font-size:${fs}px">${esc(k)}${c.capital ? `<tspan class="t2-map-cap-sub" dx="${(4 * m).toFixed(1)}" style="font-size:${11.5 * m}px">수도</tspan>` : ""}</text>
          </g>`;
      })
      .join("");

    // 천도 화살표: 이차 곡선 + 끝 화살촉 + 가운데 번호
    const pos = (name) => {
      if (name === GEO.origin.name) return [GX(GEO.origin.at[0]), GY(GEO.origin.at[1])];
      const c = GEO.capitals[name];
      return [GX(c.at[0]), GY(c.at[1])];
    };
    const unit = (dx, dy) => {
      const l = Math.hypot(dx, dy) || 1;
      return [dx / l, dy / l];
    };
    const moves = GEO.moves
      .map((mv) => {
        const [x0, y0] = pos(mv.from);
        const [x2, y2] = pos(mv.to);
        const len = Math.hypot(x2 - x0, y2 - y0);
        const [px, py] = unit(-(y2 - y0), x2 - x0); // 진행 방향의 수직
        const cx = (x0 + x2) / 2 + px * len * mv.bend;
        const cy = (y0 + y2) / 2 + py * len * mv.bend;
        const [sx, sy] = unit(cx - x0, cy - y0);
        const [ex, ey] = unit(x2 - cx, y2 - cy);
        const a = [x0 + sx * 9 * m, y0 + sy * 9 * m];
        const b = [x2 - ex * 12 * m, y2 - ey * 12 * m];
        const bx = 0.25 * x0 + 0.5 * cx + 0.25 * x2;
        const by = 0.25 * y0 + 0.5 * cy + 0.25 * y2;
        const r = 6.5 * m;
        return `
          <g class="t2-map-move">
            <path class="t2-map-move-line" d="M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}" marker-end="url(#t2-move-arrow-${uid})"/>
            <circle class="t2-map-move-badge" cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${r.toFixed(1)}"/>
            <text class="t2-map-move-n" x="${bx.toFixed(1)}" y="${(by + 3.3 * m).toFixed(1)}" text-anchor="middle" style="font-size:${9 * m}px">${mv.n}</text>
          </g>`;
      })
      .join("");

    const [ox, oy] = pos(GEO.origin.name);
    const ofs = 13 * m;
    const origin = `
      <g class="t2-map-origin">
        <path class="t2-map-origin-mark" d="M${(ox - 5 * m).toFixed(1)},${(oy + 4 * m).toFixed(1)} L${ox.toFixed(1)},${(oy - 5 * m).toFixed(1)} L${(ox + 5 * m).toFixed(1)},${(oy + 4 * m).toFixed(1)} Z"/>
        <text class="t2-map-origin-t" x="${(ox - 10 * m).toFixed(1)}" y="${(oy + ofs * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${ofs}px">${esc(GEO.origin.name)}<tspan class="t2-map-origin-s" dx="${(3 * m).toFixed(1)}" style="font-size:${10.5 * m}px">${esc(GEO.origin.sub)}</tspan></text>
      </g>`;

    return `
      <svg class="t2-map-svg" viewBox="${vb.map((v) => v.toFixed(1)).join(" ")}" role="img" aria-label="발해 영역과 5경 위치, 천도 순서 지도">
        <defs>
          <clipPath id="t2-land-${uid}"><path d="${GEO_LAND}"/></clipPath>
          <marker id="t2-move-arrow-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
            <path d="M0,0 L10,5 L0,10 Z" class="t2-map-move-head"/>
          </marker>
        </defs>
        <rect class="t2-map-sea" x="-60" y="-80" width="${(GX(136) + 120).toFixed(0)}" height="${(GY(35.5) + 160).toFixed(0)}"/>
        <path class="t2-map-land" d="${GEO_LAND}"/>
        <g clip-path="url(#t2-land-${uid})">
          <polygon class="t2-map-silla" points="${gpts(GEO.silla)}"/>
          <polygon class="t2-map-balhae" points="${gpts(GEO.balhae)}"/>
        </g>
        <path class="t2-map-coast" d="${GEO_LAND}"/>
        ${labels}
        ${moves}
        ${origin}
        ${caps}
      </svg>`;
  }

  function isGeoTable(tbl) {
    const rows = (tbl && tbl.rows) || [];
    return rows.length > 0 && rows.every((r) => GEO.capitals[String(r[0])]);
  }

  // 화면 폭에 맞춰 지도 범위 전환: 좁은 화면은 발해 중심부만 확대해서 글자가 읽히도록
  const geoMQ = window.matchMedia("(max-width: 600px)");
  const geoMode = () => (geoMQ.matches ? "core" : "full");

  function renderGeo(tbl) {
    const rows = tbl.rows || [];
    const mode = geoMode();
    const cards = rows
      .map((r) => {
        const k = String(r[0]);
        const c = GEO.capitals[k] || {};
        const bu = splitParen(r[1]);
        const land = splitParen(r[2]);
        return `
          <li class="t2-geo-card ${c.capital ? "is-capital" : ""}" data-k="${esc(k)}">
            <div class="t2-geo-card-head">
              <span class="t2-geo-pin" aria-hidden="true"></span>
              <strong>${esc(k)}</strong>
              <span class="t2-geo-bu">${esc(bu.main)}${bu.sub ? ` <small>(${esc(bu.sub)})</small>` : ""}</span>
            </div>
            <p class="t2-geo-land">${hl(land.main)}</p>
            ${land.sub ? `<p class="t2-geo-note">${hl(land.sub)}</p>` : ""}
          </li>`;
      })
      .join("");

    return `
      <div class="t2-geo">
        <figure class="t2-geo-map">
          <div class="t2-geo-svg" data-mode="${mode}" data-geo='${esc(JSON.stringify(rows))}'>${geoSvg(rows, mode)}</div>
          <div class="t2-geo-moves" aria-label="천도 순서">
            <span class="t2-geo-moves-k">천도 순서</span>
            <ol>
              <li><span class="t2-geo-moves-start">${esc(GEO.origin.name)}<small>${esc(GEO.origin.sub)}</small></span></li>
              ${GEO.moves.map((mv) => `<li><i class="num" aria-hidden="true">${mv.n}</i><b>${esc(mv.to)}</b><small>${esc(mv.who)}</small></li>`).join("")}
            </ol>
          </div>
          <figcaption class="t2-geo-legend">
            <span><i class="lg-cap"></i>5경</span>
            <span><i class="lg-capital"></i>수도 상경</span>
            <span><i class="lg-move"></i>천도</span>
            <span><i class="lg-terr"></i>발해 (선왕 무렵 최대 영역)</span>
            <span><i class="lg-silla"></i>신라</span>
            <em>해안선은 실제 지형, 국경은 대략적인 경계입니다.</em>
          </figcaption>
        </figure>
        <ol class="t2-geo-cards">${cards}</ol>
      </div>`;
  }

  function refreshGeo() {
    document.querySelectorAll(".t2-geo-svg").forEach((el) => {
      const mode = geoMode();
      if (el.dataset.mode === mode) return;
      try {
        el.innerHTML = geoSvg(JSON.parse(el.dataset.geo || "[]"), mode);
        el.dataset.mode = mode;
      } catch {
        /* 데이터 오류 시 기존 그림 유지 */
      }
    });
  }
  if (geoMQ.addEventListener) geoMQ.addEventListener("change", refreshGeo);

  // ================= ARCHITECTURAL DIAGRAMS (유물 사진 없는 구조 유적용 도식) =================
  const DIAGRAMS = {
    "tomb-jeonghye": {
      caption: "굴식 돌방 + 모줄임 천장",
      alt: "고구려식 굴식 돌방 무덤과 모줄임 천장 평면·단면 도식",
      svg: `
        <svg class="t2-diag-svg" viewBox="0 0 184 216" role="img" aria-label="고구려식 굴식 돌방 무덤과 모줄임 천장 구조">
          <!-- 상단: 모줄임 천장 평면도 -->
          <text x="92" y="15" text-anchor="middle" class="d-title">모줄임 천장 (위에서 본 모양)</text>
          <g transform="translate(0, 3)">
            <rect x="61" y="20" width="62" height="62" rx="2" class="d-stone-fill d-stroke"/>
            <polygon points="92,20 123,51 92,82 61,51" class="d-corbel-1 d-stroke-green"/>
            <rect x="76.5" y="35.5" width="31" height="31" class="d-corbel-2 d-stroke-green"/>
            <polygon points="92,35.5 107.5,51 92,66.5 76.5,51" class="d-corbel-3 d-stroke-green"/>
            <text x="29" y="48" text-anchor="middle" class="d-lbl-sm">모서리</text>
            <text x="29" y="60" text-anchor="middle" class="d-lbl-sm">엇갈려</text>
            <text x="155" y="48" text-anchor="middle" class="d-lbl-sm">안으로</text>
            <text x="155" y="60" text-anchor="middle" class="d-lbl-sm">좁혀짐</text>
          </g>

          <line x1="12" y1="95" x2="172" y2="95" class="d-div"/>

          <!-- 하단: 굴식 돌방 무덤 단면도 -->
          <text x="92" y="111" text-anchor="middle" class="d-title">굴식 돌방 무덤 (옆 단면)</text>
          <!-- 봉토 -->
          <path d="M10,206 Q22,122 92,122 Q162,122 174,206 Z" class="d-mound"/>
          <!-- 지면선 -->
          <line x1="6" y1="206" x2="178" y2="206" class="d-ground"/>

          <!-- 돌방 내부 공간 -->
          <rect x="46" y="164" width="66" height="42" class="d-chamber"/>
          <!-- 널길(옆 입구) -->
          <rect x="112" y="184" width="48" height="22" class="d-chamber"/>
          <line x1="112" y1="184" x2="160" y2="184" class="d-stroke-strong"/>

          <!-- 큰 돌벽 (좌·우) -->
          <g class="d-stone-fill d-stroke">
            <rect x="31" y="164" width="15" height="14"/>
            <rect x="31" y="178" width="15" height="14"/>
            <rect x="31" y="192" width="15" height="14"/>
            <rect x="112" y="164" width="15" height="20"/>
          </g>

          <!-- 모줄임 계단 천장 (3단 + 덮개돌) -->
          <g class="d-corbel-2 d-stroke-green">
            <rect x="36" y="155" width="23" height="9"/>
            <rect x="99" y="155" width="23" height="9"/>
            <rect x="46" y="146" width="21" height="9"/>
            <rect x="91" y="146" width="21" height="9"/>
            <rect x="57" y="137" width="44" height="9" class="d-corbel-3 d-stroke-green"/>
          </g>

          <!-- 라벨 -->
          <text x="79" y="133" text-anchor="middle" class="d-lbl-green">계단식 모줄임 천장</text>
          <text x="79" y="190" text-anchor="middle" class="d-lbl-main">돌방</text>
          <text x="137" y="198" text-anchor="middle" class="d-lbl-sm">널길 →</text>
        </svg>`,
    },
    "tomb-jeonghyo": {
      caption: "벽돌 무덤 + 모줄임 천장",
      alt: "당식 벽돌 무덤과 인물 벽화, 고구려식 모줄임 천장이 결합된 정효 공주 묘 단면 도식",
      svg: `
        <svg class="t2-diag-svg" viewBox="0 0 184 216" role="img" aria-label="정효 공주 묘 당식 벽돌 무덤과 고구려식 모줄임 천장 융합 구조">
          <!-- 상단 요약 배지 -->
          <text x="92" y="16" text-anchor="middle" class="d-title">당 벽돌 + 고구려 천장</text>
          <g transform="translate(0, 3)">
            <rect x="10" y="23" width="78" height="24" rx="6" class="d-brick-badge"/>
            <text x="49" y="38.5" text-anchor="middle" class="d-badge-brick">벽체 · 벽돌(당)</text>
            <rect x="96" y="23" width="78" height="24" rx="6" class="d-green-badge"/>
            <text x="135" y="38.5" text-anchor="middle" class="d-badge-green">천장 · 고구려식</text>
          </g>

          <line x1="12" y1="59" x2="172" y2="59" class="d-div"/>

          <!-- 단면도 -->
          <text x="92" y="75" text-anchor="middle" class="d-title">융합 구조 (옆 단면)</text>
          <!-- 봉토 -->
          <path d="M10,204 Q22,92 92,92 Q162,92 174,204 Z" class="d-mound"/>
          <line x1="6" y1="204" x2="178" y2="204" class="d-ground"/>

          <!-- 무덤방 내부 -->
          <rect x="46" y="148" width="68" height="56" class="d-chamber"/>
          <!-- 널길 -->
          <rect x="114" y="178" width="46" height="26" class="d-chamber"/>
          <line x1="114" y1="178" x2="160" y2="178" class="d-brick-stroke"/>

          <!-- 벽돌 벽체 (좌측 6단 벽돌) -->
          <g class="d-brick-fill d-brick-stroke">
            <rect x="31" y="148" width="15" height="9.3"/>
            <rect x="31" y="157.3" width="15" height="9.3"/>
            <rect x="31" y="166.6" width="15" height="9.3"/>
            <rect x="31" y="175.9" width="15" height="9.3"/>
            <rect x="31" y="185.2" width="15" height="9.4"/>
            <rect x="31" y="194.6" width="15" height="9.4"/>
            <!-- 우측 상단 벽돌 -->
            <rect x="114" y="148" width="15" height="10"/>
            <rect x="114" y="158" width="15" height="10"/>
            <rect x="114" y="168" width="15" height="10"/>
          </g>

          <!-- 벽화 3인 실루엣 아이콘 표시 -->
          <g class="d-mural" transform="translate(54, 159)">
            <rect x="0" y="0" width="52" height="29" rx="3" class="d-mural-frame"/>
            <circle cx="13" cy="9.5" r="3.2"/>
            <path d="M8,23 Q13,14.5 18,23 Z"/>
            <circle cx="26" cy="9.5" r="3.2"/>
            <path d="M21,23 Q26,14.5 31,23 Z"/>
            <circle cx="39" cy="9.5" r="3.2"/>
            <path d="M34,23 Q39,14.5 44,23 Z"/>
          </g>

          <!-- 고구려식 모줄임 천장 -->
          <g class="d-corbel-2 d-stroke-green">
            <rect x="36" y="139" width="23" height="9"/>
            <rect x="101" y="139" width="23" height="9"/>
            <rect x="46" y="130" width="21" height="9"/>
            <rect x="93" y="130" width="21" height="9"/>
            <rect x="57" y="121" width="46" height="9" class="d-corbel-3 d-stroke-green"/>
          </g>

          <!-- 라벨 -->
          <text x="80" y="114" text-anchor="middle" class="d-lbl-green">고구려식 모줄임 천장</text>
          <text x="80" y="200" text-anchor="middle" class="d-lbl-sm">인물 벽화 (12인)</text>
          <text x="137" y="194" text-anchor="middle" class="d-lbl-sm">널길 →</text>
        </svg>`,
    },
    "tomb-goguryeo-stone": {
      caption: "계단식 돌무지무덤 (장군총)",
      alt: "고구려 초기 계단식 돌무지무덤 장군총 구조 단면 도식",
      svg: `
        <svg class="t2-diag-svg" viewBox="0 0 184 216" role="img" aria-label="고구려 계단식 돌무지무덤 장군총 구조">
          <text x="92" y="16" text-anchor="middle" class="d-title">고구려 계단식 돌무지무덤</text>
          <text x="92" y="30" text-anchor="middle" class="d-lbl-sm">초기 양식 · 돌을 피라미드처럼 쌓음</text>

          <line x1="12" y1="40" x2="172" y2="40" class="d-div"/>

          <text x="92" y="57" text-anchor="middle" class="d-title">7층 기단 단면 (장군총)</text>
          <line x1="6" y1="194" x2="178" y2="194" class="d-ground"/>

          <!-- 7단 피라미드 석축 -->
          <g class="d-stone-fill d-stroke">
            <rect x="18" y="176" width="148" height="18"/>
            <rect x="28" y="159" width="128" height="17"/>
            <rect x="38" y="143" width="108" height="16"/>
            <rect x="48" y="128" width="88" height="15"/>
            <rect x="58" y="114" width="68" height="14"/>
            <rect x="68" y="101" width="48" height="13"/>
            <rect x="78" y="89" width="28" height="12" class="d-corbel-2 d-stroke-green"/>
          </g>

          <!-- 기단 보호 대형 호석 (기울여 받침) -->
          <g class="d-corbel-3 d-stroke-green">
            <polygon points="10,194 18,194 18,166 13,168"/>
            <polygon points="174,194 166,194 166,166 171,168"/>
          </g>

          <!-- 상부 석실 표시 -->
          <rect x="74" y="118" width="36" height="22" class="d-chamber d-stroke-green"/>
          <text x="92" y="133" text-anchor="middle" class="d-lbl-green">석실</text>

          <!-- 라벨 -->
          <text x="92" y="79" text-anchor="middle" class="d-lbl-green">돌을 계단식으로 쌓아 올림</text>
          <text x="20" y="158" text-anchor="middle" class="d-lbl-sm">호석</text>
          <text x="164" y="158" text-anchor="middle" class="d-lbl-sm">호석</text>
          <text x="92" y="209" text-anchor="middle" class="d-lbl-sm">백제 초기(석촌동)에도 영향</text>
        </svg>`,
    },
    "tomb-baekje-brick": {
      caption: "벽돌 무덤 · 아치형 천장 (무령왕릉)",
      alt: "백제 웅진기 무령왕릉 연꽃무늬 벽돌 아치형 천장 구조 단면 도식",
      svg: `
        <svg class="t2-diag-svg" viewBox="0 0 184 216" role="img" aria-label="백제 웅진기 벽돌 무덤 무령왕릉 구조">
          <text x="92" y="16" text-anchor="middle" class="d-title">백제 벽돌 무덤 (무령왕릉)</text>
          <text x="92" y="30" text-anchor="middle" class="d-lbl-sm">중국 남조(양) 영향 · 연꽃무늬 벽돌</text>

          <line x1="12" y1="40" x2="172" y2="40" class="d-div"/>

          <text x="92" y="57" text-anchor="middle" class="d-title">터널형 아치 천장 단면</text>
          <path d="M10,192 Q24,78 92,78 Q160,78 174,192 Z" class="d-mound"/>
          <line x1="6" y1="192" x2="178" y2="192" class="d-ground"/>

          <!-- 외곽 벽돌 아치 껍질 -->
          <path d="M36,192 L36,144 A56,50 0 0,1 148,144 L148,192 Z" class="d-brick-fill d-brick-stroke"/>
          <!-- 내부 터널형 공간 -->
          <path d="M50,192 L50,146 A42,38 0 0,1 134,146 L134,192 Z" class="d-chamber d-brick-stroke"/>

          <!-- 등잔 감실 (좌·우 작은 아치 홈) -->
          <path d="M50,158 L57,158 A4,4 0 0,1 57,168 L50,168 Z" class="d-brick-badge"/>
          <path d="M134,158 L127,158 A4,4 0 0,0 127,168 L134,168 Z" class="d-brick-badge"/>

          <!-- 관대 (왕·왕비 목관 자리) -->
          <rect x="64" y="178" width="56" height="14" rx="2" class="d-corbel-1 d-stroke-green"/>
          <text x="92" y="188" text-anchor="middle" class="d-lbl-green">관대 · 지석·석수</text>

          <!-- 라벨 -->
          <text x="92" y="128" text-anchor="middle" class="d-lbl-main">아치형 천장</text>
          <text x="92" y="143" text-anchor="middle" class="d-lbl-sm">(연꽃무늬 벽돌)</text>
          <text x="92" y="209" text-anchor="middle" class="d-lbl-sm">지석으로 주인·연대 정확히 확인</text>
        </svg>`,
    },
    "tomb-silla-wooden": {
      caption: "돌무지덧널무덤 (천마총·황남대총)",
      alt: "신라 마립간 시기 돌무지덧널무덤 구조 단면 도식",
      svg: `
        <svg class="t2-diag-svg" viewBox="0 0 184 216" role="img" aria-label="신라 돌무지덧널무덤 구조 단면">
          <text x="92" y="16" text-anchor="middle" class="d-title">신라 돌무지덧널무덤</text>
          <text x="92" y="30" text-anchor="middle" class="d-lbl-sm">도굴 불가능 · 금관·천마도 출토</text>

          <line x1="12" y1="40" x2="172" y2="40" class="d-div"/>

          <text x="92" y="57" text-anchor="middle" class="d-title">3겹 밀폐 단면 (출입구 없음)</text>
          <!-- 1겹: 거대한 흙 봉토 -->
          <path d="M8,192 Q22,74 92,74 Q162,74 176,192 Z" class="d-mound"/>
          <line x1="6" y1="192" x2="178" y2="192" class="d-ground"/>

          <!-- 2겹: 냇돌 무더기 -->
          <path d="M26,192 Q40,104 92,104 Q144,104 158,192 Z" class="d-stone-fill d-stroke"/>
          <!-- 돌 알갱이 표현 -->
          <g class="d-chamber d-stroke" opacity="0.65">
            <circle cx="52" cy="144" r="4"/>
            <circle cx="65" cy="126" r="4"/>
            <circle cx="92" cy="116" r="4"/>
            <circle cx="119" cy="126" r="4"/>
            <circle cx="132" cy="144" r="4"/>
            <circle cx="44" cy="172" r="4"/>
            <circle cx="140" cy="172" r="4"/>
          </g>

          <!-- 3겹: 나무 덧널 (목곽) + 목관 -->
          <rect x="56" y="150" width="72" height="42" class="d-brick-badge"/>
          <rect x="66" y="162" width="52" height="24" rx="2" class="d-corbel-2 d-stroke-green"/>
          <text x="92" y="178" text-anchor="middle" class="d-lbl-green">나무 덧널·금관</text>

          <!-- 라벨 -->
          <text x="92" y="92" text-anchor="middle" class="d-lbl-sm">① 흙 봉토</text>
          <text x="92" y="138" text-anchor="middle" class="d-lbl-main">② 냇돌 무더기</text>
          <text x="92" y="209" text-anchor="middle" class="d-lbl-sm">옆 통로 없음 → 벽화 없음 · 추가장 불가</text>
        </svg>`,
    },
  };

  // ================= 유물 사진 + 표 통합 (계통별 목록) =================
  // 표의 각 행을 하나의 항목으로 만들고, 사진이 있는 항목만 오른쪽에 사진을 붙입니다.
  function lineageTitle(col0) {
    return /^당\s*수용/.test(String(col0)) ? "당 문화 수용" : String(col0);
  }

  function renderArtGroups(tbl, arts) {
    const headers = tbl.headers || [];
    const lastIdx = headers.length - 1;
    const used = new Set();
    const items = (tbl.rows || []).map((row) => {
      const name = String(row[1] || "");
      const rawCell = row[lastIdx];
      const explicitId = rawCell && typeof rawCell === "object" ? rawCell.artId : "";
      let found = null;
      if (explicitId) {
        found = arts.find(({ art }) => art.id === explicitId) || null;
      }
      if (!found) {
        found = arts.find(({ art }) => name.includes(stripEraPrefix(art.name))) || null;
      }
      if (!found) {
        const matchedArt = findArtifactForLabel(name, arts.map((x) => x.art));
        if (matchedArt) found = arts.find(({ art }) => art.id === matchedArt.id) || null;
      }
      if (found) used.add(found.art.id);
      // 출제 횟수는 유물 데이터(출제 문항 목록) 하나로 통일하므로 본문의 '(이미지 선지 N회 출제)'는 뺌
      const text = rawCell && typeof rawCell === "object" ? rawCell : String(rawCell || "").replace(/\s*\(이미지 선지 \d+회 출제\)/, "");
      return { col0: String(row[0]), name, text, art: found ? found.art : null };
    });
    // 표에 없는 사진 유물은 '관련 유물'로 덧붙임
    for (const { art, tag } of arts) {
      if (used.has(art.id)) continue;
      items.push({ col0: tag || "관련 유물", name: stripEraPrefix(art.name), text: art.summary || "", art });
    }

    // 계통(색 계열)별로 묶기 — 처음 등장한 순서 유지
    const groups = [];
    for (const it of items) {
      const title = lineageTitle(it.col0);
      let g = groups.find((x) => x.title === title);
      if (!g) {
        g = { title, tone: toneOf(it.col0), items: [] };
        groups.push(g);
      }
      it.sub = it.col0 !== title ? it.col0.replace(/^당\s*수용\s*/, "").replace(/^\+\s*/, "") : "";
      g.items.push(it);
    }

    const media = (it) => {
      if (it.art) {
        const short = stripEraPrefix(it.art.name);
        return `
          <figure class="t2-ag-media">
            <span class="t2-ag-photo"><img src="data/${esc(it.art.image)}" width="${it.art.width}" height="${it.art.height}" loading="lazy" decoding="async" alt="${esc(it.art.name)}"></span>
            ${short !== it.name ? `<figcaption class="t2-ag-cap">${esc(short)}</figcaption>` : ""}
          </figure>`;
      }
      const photo = it.text && typeof it.text === "object" ? it.text.photo : null;
      const diagKey = it.text && typeof it.text === "object" ? it.text.diagram : "";
      const diag = diagKey ? DIAGRAMS[diagKey] : null;
      if (photo && photo.src && diag) {
        const photoCap = photo.caption || it.name;
        const diagCap = diag.caption || "구조 도식";
        return `
          <figure class="t2-ag-media" data-t2-media-box="photo">
            <span class="t2-ag-photo is-ext-photo" data-t2-pane="photo" data-t2-zoom="data/${esc(photo.src)}" data-t2-zoom-cap="${esc(photoCap)}" title="클릭해서 크게 보기">
              <img src="data/${esc(photo.src)}" loading="lazy" decoding="async" alt="${esc(photo.alt || photoCap)}">
            </span>
            <span class="t2-ag-photo is-diagram" data-t2-pane="diagram" hidden>${diag.svg}</span>
            <div class="t2-ag-switch" role="group" aria-label="사진 · 구조 도식 전환">
              <button type="button" class="t2-ag-sw-btn is-active" data-t2-media="photo" data-cap="${esc(photoCap)}">실제 사진</button>
              <button type="button" class="t2-ag-sw-btn" data-t2-media="diagram" data-cap="${esc(diagCap)}">구조 도식</button>
            </div>
            <figcaption class="t2-ag-cap" data-t2-cap>${esc(photoCap)}</figcaption>
          </figure>`;
      }
      if (photo && photo.src) {
        const photoCap = photo.caption || "";
        return `
          <figure class="t2-ag-media">
            <span class="t2-ag-photo is-ext-photo" data-t2-zoom="data/${esc(photo.src)}" data-t2-zoom-cap="${esc(photoCap || it.name)}" title="클릭해서 크게 보기">
              <img src="data/${esc(photo.src)}" loading="lazy" decoding="async" alt="${esc(photo.alt || photoCap || it.name)}">
            </span>
            ${photoCap ? `<figcaption class="t2-ag-cap">${esc(photoCap)}</figcaption>` : ""}
          </figure>`;
      }
      if (diag) {
        return `
          <figure class="t2-ag-media">
            <span class="t2-ag-photo is-diagram">${diag.svg}</span>
            ${diag.caption ? `<figcaption class="t2-ag-cap">${esc(diag.caption)}</figcaption>` : ""}
          </figure>`;
      }
      return "";
    };

    // 설명 · 소재지는 목록 안에 바로 표시. 구체적인 출제 회차·번호는 화면에 띄우지 않고 data-questions에만 보관
    const detail = (it) => {
      const a = it.art;
      if (!a) return "";
      const short = stripEraPrefix(a.name);
      return `
        <div class="t2-ag-detail">
          ${a.summary ? `<p class="t2-ag-summary">${short !== it.name ? `<b>${esc(short)}</b> · ` : ""}${hl(a.summary, { noSrc: true })}</p>` : ""}
          ${a.location ? `<p class="t2-ag-meta"><span class="t2-ag-meta-k">소재</span>${esc(a.location)}</p>` : ""}
        </div>`;
    };
    const qAttr = (it) => (it.art && (it.art.questions || []).length ? ` data-questions="${esc(it.art.questions.join(","))}"` : "");
    const collectGroupQs = (g) => {
      const seen = new Set();
      const out = [];
      for (const it of g.items) {
        if (!it.art || !Array.isArray(it.art.questions)) continue;
        for (const qid of it.art.questions) {
          if (!seen.has(qid)) {
            seen.add(qid);
            out.push(qid);
          }
        }
      }
      // 최신 회차 → 이전 회차 순으로 정렬해 차례대로 출제
      out.sort((a, b) => {
        const [ae, an] = a.split("-").map(Number);
        const [be, bn] = b.split("-").map(Number);
        return be !== ae ? be - ae : an - bn;
      });
      return out;
    };

    return `
      <div class="t2-ag">
        ${groups
          .map((g) => {
            const gQs = collectGroupQs(g);
            const gArtIds = [...new Set(g.items.filter((it) => it.art && it.art.id).map((it) => it.art.id))];
            const headBtn = gQs.length
              ? `<span class="t2-ag-quiz-zero" data-art-ids="${esc(gArtIds.join(","))}">${freqBadge(0, { compact: true })}</span>`
              : "";
            return `
              <section class="t2-ag-group tone-${g.tone}" aria-label="${esc(g.title)}">
                <h3 class="t2-ag-head"><span class="t2-ag-dot" aria-hidden="true"></span><span>${esc(g.title)}</span>${headBtn}</h3>
                <ul class="t2-ag-list">
                  ${g.items
                    .map((it) => {
                      const hasQs = it.art && Array.isArray(it.art.questions) && it.art.questions.length > 0;
                      const qLink = hasQs
                        ? `${freqBadge(0, { compact: true })}`
                        : "";
                      const artAttr = it.art && it.art.id ? ` data-art-id="${esc(it.art.id)}"` : "";
                      return `
                        <li class="t2-ag-item ${it.art || (it.text && ((it.text.photo && it.text.photo.src) || (it.text.diagram && DIAGRAMS[it.text.diagram]))) ? "has-photo" : ""}"${qAttr(it)}${artAttr}>
                          ${media(it)}
                          <div class="t2-ag-top">
                            <strong class="t2-ag-name">${esc(it.name)}</strong>
                            ${it.sub ? `<span class="t2-tag tone-${g.tone} is-sm">+ ${esc(it.sub)}</span>` : ""}
                            ${qLink}
                          </div>
                          <div class="t2-ag-body">${cellBody(it.text)}${detail(it)}</div>
                        </li>`;
                    })
                    .join("")}
                </ul>
              </section>`;
          })
          .join("")}
      </div>`;
  }

  // ================= TRAPS =================
  function findArtifactForLabel(label, artifactsList) {
    if (!label || !Array.isArray(artifactsList) || !artifactsList.length) return null;
    const norm = (s) => String(s || "").replace(/[\s()·\-]/g, "");
    const q = norm(label);
    if (q.length < 3) return null;
    // 1) 직접 포함 매칭 (가장 길게 일치하는 항목 우선)
    let best = null;
    for (const a of artifactsList) {
      const an = norm(a.name);
      if (an === q || an.includes(q)) {
        if (!best || an.length < norm(best.name).length) best = a;
      }
    }
    if (best) return best;
    // 2) 공백 기준 모든 어절 포함 매칭 (예: '불국사 석가탑' → '경주 불국사 삼층 석탑 (석가탑)')
    const tokens = String(label).trim().split(/\s+/).filter((t) => t.length >= 2);
    if (tokens.length >= 2) {
      for (const a of artifactsList) {
        const an = norm(a.name);
        if (tokens.every((t) => an.includes(norm(t)))) return a;
      }
    }
    return null;
  }

  function renderTrap(tr, artifactsList = []) {
    const d = String(tr.detail || "");
    let body;
    if (d.includes("↔")) {
      const items = d.split(/\s*↔\s*/).map(splitParen);
      const matched = items.map((it) => findArtifactForLabel(it.main, artifactsList));
      const visualMode = matched.filter(Boolean).length >= 2;
      body = `
        <div class="t2-cmp-row ${visualMode ? "is-visual" : ""}" role="list">
          ${items
            .map((it, i) => {
              let sub = it.sub;
              let freqHtml = "";
              if (sub) {
                const fm = sub.match(/\s*·\s*(?:오답\s*)?(\d+)\s*회\s*$/);
                if (fm) {
                  sub = sub.slice(0, fm.index).trim();
                  freqHtml = freqBadge(Number(fm[1]), { compact: true });
                }
              }
              const art = visualMode ? matched[i] : null;
              if (!freqHtml && art && (art.appearanceCount || (art.questions && art.questions.length))) {
                freqHtml = freqBadge(0, { compact: true });
              }
              if (visualMode) {
                const thumb = art
                  ? `<span class="t2-cmp-thumb"><img src="data/${esc(art.image)}" width="${art.width}" height="${art.height}" loading="lazy" decoding="async" alt="${esc(art.name)}"></span>`
                  : `<span class="t2-cmp-thumb is-empty" aria-hidden="true"></span>`;
                const artAttr = art && art.id ? ` data-art-id="${esc(art.id)}"` : "";
                return `
                  <div class="t2-cmp is-visual ${i === 0 ? "is-self" : ""}" role="listitem"${artAttr}>
                    ${thumb}
                    <div class="t2-cmp-info">
                      <span class="t2-cmp-top"><b>${esc(it.main)}</b>${freqHtml}</span>
                      ${sub ? `<small>${esc(sub)}</small>` : ""}
                    </div>
                  </div>`;
              }
              return `
                <span class="t2-cmp ${i === 0 ? "is-self" : ""}" role="listitem">
                  <span class="t2-cmp-top"><b>${esc(it.main)}</b>${freqHtml}</span>
                  ${sub ? `<small>${esc(sub)}</small>` : ""}
                </span>`;
            })
            .join("")}
        </div>`;
    } else if (d.includes(" / ") && d.includes("=")) {
      const pairs = d.split(/\s+\/\s+/).map((x) => {
        const [a, ...rest] = x.split("=");
        return { a: a.trim(), b: rest.join("=").trim() };
      });
      body = `
        <div class="t2-cmp-cards">
          ${pairs
            .map(
              (p, i) => `
                <div class="t2-cmp-card ${i === 0 ? "is-a" : "is-b"}">
                  <b>${esc(p.a)}</b>
                  <span>${hl(p.b, { noSrc: true })}</span>
                </div>`
            )
            .join(`<span class="t2-cmp-vs" aria-hidden="true">vs</span>`)}
        </div>`;
    } else {
      body = `<p>${arrowSteps(d, { noSrc: true })}</p>`;
    }
    return `
      <div class="t2-trap">
        <div class="t2-trap-title">${IC.alert}<strong>${esc(tr.title)}</strong></div>
        ${body}
      </div>`;
  }

  function sectionHead(num, title, intro, opts = {}) {
    return `
      <div class="t2-sec-head">
        <span class="t2-sec-num num ${opts.warn ? "is-warn" : ""}" aria-hidden="true">${esc(num)}</span>
        <div class="t2-sec-titles">
          <h2>${esc(title)}</h2>
          ${intro ? `<p>${hl(intro, { noSrc: true })}</p>` : ""}
        </div>
      </div>`;
  }

  // ================= TOPIC LISTS =================
  function flatThemes(unitsDb) {
    if (!unitsDb) return [];
    const out = [];
    for (const era of unitsDb.eras || []) {
      for (const t of era.themes || []) out.push({ id: t.id, name: t.name, eraId: era.id, eraName: era.name });
    }
    return out;
  }

  // 주제 목록 (본문 맨 위에 항상 펼쳐 둠): 왼쪽 시대 레일(모바일은 위쪽 가로 칩) + 오른쪽 고른 시대의 주제 목록
  // 시대별 주제 목록은 모두 같은 칸에 겹쳐 두고 고른 것만 보이게 해서, 시대를 바꿔도 아래 본문이 움직이지 않음
  const eraShort = (name) => String(name).split(/\s*·\s*/)[0]; // 모바일 칩용 짧은 이름 ("선사 · 고조선 · …" → "선사")
  const topicLevel = (n) => (n >= 20 ? 3 : n >= 13 ? 2 : 1); // 주제별 관련 기출 수 3단계 (현재 2~39문항)

  function topicSheetHtml(unitsDb, activeId, notesMap) {
    if (!unitsDb) return "";
    const eras = unitsDb.eras || [];
    const curEra = (eras.find((e) => (e.themes || []).some((t) => t.id === activeId)) || eras[0] || {}).id;

    const rail = eras
      .map((era) => {
        const on = era.id === curEra;
        return `
          <button type="button" role="tab" class="t2-sheet-era-btn ${on ? "is-on" : ""}" data-t2="era" data-era="${esc(era.id)}" aria-selected="${on}" aria-controls="t2-era-${esc(era.id)}">
            <span class="t2-sheet-era-n num">${esc(era.id)}</span>
            <span class="t2-sheet-era-name"><span class="is-full">${esc(era.name)}</span><span class="is-short">${esc(eraShort(era.name))}</span></span>
            <span class="t2-sheet-era-count num">${(era.themes || []).length}</span>
          </button>`;
      })
      .join("");

    const topic = (t) => {
      const note = notesMap[t.id];
      if (!note) {
        return `<li><span class="t2-sheet-topic is-pending" aria-disabled="true"><span class="t2-sheet-topic-id num">${esc(t.id)}</span><span class="t2-sheet-topic-name">${esc(t.name)}</span><em>준비 중</em></span></li>`;
      }
      const cur = t.id === activeId;
      const q = (note.corpusStats && note.corpusStats.examQuestions) || 0;
      const qBadge = `<span class="t2-sheet-topic-q num lv-${topicLevel(q)}" title="관련 기출 ${q}문항"><span class="t2-freq-bars" aria-hidden="true"><i></i><i></i><i></i></span>${q}<span class="sr-only">관련 기출 ${q}문항</span></span>`;
      const tail = cur
        ? `<span class="t2-sheet-topic-tail"><span class="t2-sheet-topic-now">읽는 중</span>${qBadge}</span>`
        : qBadge;
      return `
        <li>
          <button type="button" class="t2-sheet-topic ${cur ? "is-active" : ""}" data-action="select-theory" data-theory="${esc(t.id)}" ${cur ? 'aria-current="page"' : ""}>
            <span class="t2-sheet-topic-id num">${esc(t.id)}</span>
            <span class="t2-sheet-topic-name">${esc(t.name)}</span>
            ${tail}
          </button>
        </li>`;
    };

    const panels = eras
      .map(
        (era) => `
          <section class="t2-sheet-panel ${era.id === curEra ? "" : "is-off"}" id="t2-era-${esc(era.id)}" role="tabpanel" data-era-panel="${esc(era.id)}" ${era.id === curEra ? "" : "inert"}>
            <div class="t2-sheet-panel-head">
              <strong><span class="num">${esc(era.id)}</span> ${esc(era.name)}</strong>
              <span class="num">${(era.themes || []).length}개 주제</span>
            </div>
            <ul class="t2-sheet-topics">${(era.themes || []).map(topic).join("")}</ul>
          </section>`
      )
      .join("");

    return `
      <div class="t2-sheet-grid" data-current-era="${esc(curEra)}">
        <nav class="t2-sheet-eras" role="tablist" aria-label="시대 선택">${rail}</nav>
        <div class="t2-sheet-panels">${panels}</div>
      </div>`;
  }

  // 시대 전환 (목록 안에서만, 화면 다시 그리기 없음)
  function selectEra(root, eraId) {
    if (!root) return;
    root.querySelectorAll(".t2-sheet-era-btn").forEach((b) => {
      const on = b.dataset.era === eraId;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", String(on));
      const rail = b.parentElement;
      if (on && rail && rail.scrollWidth > rail.clientWidth) {
        // 모바일 가로 칩: 고른 시대가 보이게 (페이지 세로 스크롤은 건드리지 않음)
        rail.scrollTo({ left: Math.max(0, b.offsetLeft - rail.clientWidth / 2 + b.clientWidth / 2), behavior: "smooth" });
      }
    });
    root.querySelectorAll("[data-era-panel]").forEach((p) => {
      const off = p.dataset.eraPanel !== eraId;
      p.classList.toggle("is-off", off);
      p.inert = off;
    });
  }

  // ================= PAGE =================
  // app.js의 home-tab 값과 같은 순서
  const TABS = [
    ["all", "회차별 풀기"],
    ["units", "단원별 풀기"],
    ["theory", "이론정리"],
    ["artifacts", "유물 도감"],
    ["wrong", "오답 복습"],
    ["bookmarks", "북마크"],
    ["corpus", "시대별 텍스트"],
  ];

  function renderPage({ theoryDb, unitsDb, artifactsDb, activeId, embed = false }) {
    if (!embed) {
      restorePageWidth();
      setTimeout(() => tryFocusScroll(0), 60);
    }
    const notesMap = (theoryDb && theoryDb.notes) || {};
    const ids = Object.keys(notesMap);
    if (!ids.length) {
      return `<section class="t2-section"><h2>이론정리 데이터를 불러오지 못했습니다</h2><p><code>data/bundle/theory2.js</code> 파일을 확인해 주세요.</p></section>`;
    }
    const id = notesMap[activeId] ? activeId : ids[0];
    const note = notesMap[id];
    const cs = note.corpusStats || {};

    KW_RE = buildKeywordRegex(note);
    buildSourceMatchers(note);
    const artMap = new Map(((artifactsDb && artifactsDb.items) || []).map((a) => [a.id, a]));

    const themes = flatThemes(unitsDb);
    const idx = themes.findIndex((t) => t.id === id);
    const prev = idx > 0 ? themes[idx - 1] : null;
    const next = idx >= 0 && idx < themes.length - 1 ? themes[idx + 1] : null;

    const timelineHtml = ((note.tldr && note.tldr.timeline) || [])
      .map((step) => {
        const p = splitParen(step.label);
        const isYear = /^\d{3,4}(?:[.~-]\d{1,4})*$/.test(p.sub);
        const isRegnal = /^(?:천통|인안|대흥|보력|건흥|영락|건원|광덕|준풍|천수|광무|융희)/.test(p.sub);
        const metaTxt = p.sub ? (isYear ? esc(p.sub) : isRegnal ? `연호 ${esc(p.sub)}` : esc(p.sub)) : "&nbsp;";
        return `
          <li class="t2-tl-item">
            <span class="t2-tl-dot" aria-hidden="true"></span>
            <span class="t2-tl-meta num ${isYear ? "is-year" : "is-era"}">${metaTxt}</span>
            <strong class="t2-tl-name">${esc(p.main)}</strong>
            <span class="t2-tl-text">${hl(step.text, { noSrc: true })}</span>
          </li>`;
      })
      .join("");

    const sectionsHtml = (note.sections || [])
      .map((sec) => {
        const arts = (sec.artifacts || (sec.artifactIds || []).map((aid) => ({ id: aid })))
          .map((e) => {
            const art = artMap.get(typeof e === "string" ? e : e.id);
            return art ? { art, tag: typeof e === "string" ? "" : e.tag || "" } : null;
          })
          .filter(Boolean);

        const renderCalloutTimelines = (tls) => {
          if (!Array.isArray(tls) || !tls.length) return "";
          return `<div class="t2-ctl-wrap">${tls
            .map(
              (tl) => `
                <div class="t2-ctl-box">
                  ${tl.title ? `<div class="t2-ctl-head">${esc(tl.title)}</div>` : ""}
                  <ol class="t2-ctl-track">
                    ${(tl.nodes || [])
                      .map(
                        (nd) => `
                          <li class="t2-ctl-node ${nd.target ? "is-target" : ""} ${nd.anchor ? "is-anchor" : ""}">
                            <div class="t2-ctl-top">
                              <span class="t2-ctl-year num">${esc(nd.year || "")}</span>
                              ${nd.badge ? `<span class="t2-ctl-badge">${esc(nd.badge)}</span>` : ""}
                            </div>
                            <div class="t2-ctl-rail" aria-hidden="true">
                              <span class="t2-ctl-dot"></span>
                              ${nd.gapAfter ? `<span class="t2-ctl-gap num">${esc(nd.gapAfter)}</span>` : ""}
                            </div>
                            <strong class="t2-ctl-label">${esc(nd.label || "")}</strong>
                            ${nd.sub ? `<span class="t2-ctl-sub">${esc(nd.sub)}</span>` : ""}
                          </li>`
                      )
                      .join("")}
                  </ol>
                </div>`
            )
            .join("")}</div>`;
        };

        const callout = sec.callout
          ? `
            <aside class="t2-callout">
              <div class="t2-callout-title">${IC.alert}<strong>${esc(sec.callout.label)}</strong></div>
              <p>${arrowSteps(sec.callout.text, { noSrc: true })}</p>
              ${renderCalloutTimelines(sec.callout.timelines)}
            </aside>`
          : "";

        let body = "";
        const hasDiag =
          sec.table &&
          (sec.table.rows || []).some((r) => r.some((c) => c && typeof c === "object" && c.diagram && DIAGRAMS[c.diagram]));
        if ((arts.length || hasDiag) && sec.table) body = renderArtGroups(sec.table, arts);
        else {
          if (arts.length) body += renderGallery(arts);
          if (sec.table) body += isGeoTable(sec.table) ? renderGeo(sec.table) : renderTable(sec.table, { arts: arts.map((x) => x.art) });
        }

        return `
          <section class="t2-section" id="sec-${esc(sec.num)}">
            ${sectionHead(sec.num, sec.title, sec.intro)}
            ${sec.bullets ? renderDefs(sec.bullets) : ""}
            ${body}
            ${callout}
          </section>`;
      })
      .join("");

    const artifactsList = (artifactsDb && artifactsDb.items) || [];

    const matchClueThumbs = (clue) => {
      if (!artifactsList.length) return [];
      const norm = (s) => String(s || "").replace(/[\s()·\-「」『』]/g, "");
      const found = [];
      const seen = new Set();
      for (const rawK of String(clue.keyword || "").split(/\s*·\s*/)) {
        const k = rawK.replace(/[「」『』]/g, "").trim();
        const nk = norm(k);
        if (nk.length < 3) continue;
        // '상경 용천부'처럼 지명만 겹쳐 석등이 오매칭되는 경우 방지
        if (/^(?:상경|중경|동경|남경|서경)\s*[가-힣]+부$/.test(k)) continue;
        const a = findArtifactForLabel(k, artifactsList);
        if (a && !seen.has(a.id)) {
          seen.add(a.id);
          found.push(a);
          if (found.length >= 2) break;
        }
      }
      return found;
    };

    const cluesHtml = (note.clues || [])
      .map((c) => {
        const thumbs = matchClueThumbs(c);
        const thumbsHtml = thumbs.length
          ? `<div class="t2-clue-thumbs">${thumbs
              .map(
                (a) =>
                  `<span class="t2-clue-thumb" data-t2-zoom="data/${esc(a.image)}" data-t2-zoom-cap="${esc(a.name)}" title="${esc(a.name)} 크게 보기"><img src="data/${esc(a.image)}" width="${a.width}" height="${a.height}" loading="lazy" decoding="async" alt="${esc(a.name)}"></span>`
              )
              .join("")}</div>`
          : "";
        return `
          <div class="t2-clue ${parseFreq(c.freq) && parseFreq(c.freq).level === 3 ? "is-hot" : ""} ${thumbs.length ? "has-thumbs" : ""}">
            <div class="t2-clue-main">
              ${c.era ? `<div class="t2-clue-era num">${esc(c.era)}</div>` : ""}
              <div class="t2-clue-head">
                <div class="t2-clue-kw">${String(c.keyword)
                  .split(/\s*(?<!\d)·\s*|\s*·(?!\d)\s*/) // 5·16 같은 날짜 이름은 한 덩어리
                  .map((k) => `<span>${hlSrcOnly(k, { zone: "clues" })}</span>`)
                  .join('<i aria-hidden="true">·</i>')}</div>
                ${c.freq != null ? freqBadge(c.freq, { compact: false }) : ""}
              </div>
              <div class="t2-clue-desc">${hlSrcOnly(c.meaning, { zone: "cluesFallback" })}</div>
            </div>
            ${thumbsHtml}
          </div>`;
      })
      .join("");

    const trapsHtml = (note.traps || []).map((tr) => renderTrap(tr, artifactsList)).join("");

    const legendHtml = `
      <div class="t2-legend" aria-label="출제 빈도 범례">
        <span class="t2-legend-title">출제 빈도</span>
        <span>${freqBadge(10, { compact: true, label: "10회+" })}</span>
        <span>${freqBadge(5, { compact: true, label: "5~9회" })}</span>
        <span>${freqBadge(1, { compact: true, label: "1~4회" })}</span>
      </div>`;

    const neighbor = (t, dir) => {
      if (!t) return `<span class="t2-nb is-empty"></span>`;
      const ready = Boolean(notesMap[t.id]);
      const inner = `
        <span class="t2-nb-dir">${dir === "prev" ? `${IC.chevL} 이전 주제` : `다음 주제 ${IC.chevR}`}</span>
        <span class="t2-nb-title"><span class="num">${esc(t.id)}</span> ${esc(t.name)}</span>
        ${ready ? "" : `<span class="t2-nb-state">준비 중</span>`}`;
      return ready
        ? `<button type="button" class="t2-nb is-${dir}" data-action="select-theory" data-theory="${esc(t.id)}">${inner}</button>`
        : `<span class="t2-nb is-${dir} is-pending" aria-disabled="true">${inner}</span>`;
    };

    const startBtn = (cls, label) =>
      `<button type="button" class="btn ${cls}" data-action="start-unit" data-unit="${esc(note.id)}">${label}</button>`;
    const corpusBtn = (cls, label) =>
      `<button type="button" class="btn ${cls}" data-action="open-corpus-theme" data-era="${esc(note.eraId)}" data-theme="${esc(note.id)}">${label}</button>`;

    const articleHtml = `
      <article class="t2-article">
        <header class="t2-hero">
          <span class="t2-hero-kicker num">${esc(note.id)} · ${esc(note.eraName)}</span>
          <h1>${esc(note.title)}</h1>
          <p class="t2-hero-sub">${esc(note.subtitle)}</p>
          <ul class="t2-hero-meta">
            <li>${IC.play}<span class="num">관련 기출 ${cs.examQuestions || 0}문항</span></li>
          </ul>
          <div class="t2-hero-actions">
            ${startBtn("btn-lime", `이 주제 기출 ${cs.examQuestions || 0}문항 풀기`)}
            ${corpusBtn("btn-featured-ghost", "근거 텍스트 보기")}
          </div>
        </header>

        <section class="t2-flow" id="sec-flow">
          <div class="t2-flow-head"><span class="t2-kicker">핵심 흐름 한눈에 보기</span></div>
          <ul class="t2-flow-list">
            ${((note.tldr && note.tldr.summary) || []).map((s) => `<li>${arrowSteps(s, { noSrc: true })}</li>`).join("")}
          </ul>
          <ol class="t2-timeline" aria-label="시대 흐름">${timelineHtml}</ol>
        </section>

        <div class="t2-inline-legend">${legendHtml}</div>

        ${sectionsHtml}

        <section class="t2-section" id="sec-clues">
          ${sectionHead("05", "시험지에 이 표현이 보이면 바로 정답!", "제61~81회 실제 지문·사료에 등장한 핵심 단서를 한곳에 모았습니다.")}
          <div class="t2-clues">${cluesHtml}</div>
        </section>

        <section class="t2-section is-warn" id="sec-traps">
          ${sectionHead("!", "자주 나오는 오답 함정 & 비교", "다른 시대와 섞여 출제되는 단골 헷갈림 포인트입니다.", { warn: true })}
          <div class="t2-traps">${trapsHtml}</div>
        </section>

        ${
          embed
            ? ""
            : `
        <footer class="t2-end">
          <div class="t2-end-cta">
            <div>
              <h2>이론 정리를 마쳤다면, 바로 확인해 보세요</h2>
              <p class="num">제61~81회에서 ${esc(note.title)} 주제로 출제된 ${cs.examQuestions || 0}문항을 이어서 풉니다.</p>
            </div>
            <div class="t2-end-actions">
              ${startBtn("btn-primary", `기출 ${cs.examQuestions || 0}문항 풀기`)}
              ${corpusBtn("btn-secondary", "근거 텍스트")}
            </div>
          </div>
          <nav class="t2-neighbors" aria-label="이전 · 다음 주제">
            ${neighbor(prev, "prev")}
            ${neighbor(next, "next")}
          </nav>
          <p class="t2-howto"><strong>이론 학습 순서</strong> 핵심 흐름 → 표·정의 → 사료 키워드 · 오답 함정 → 기출 풀기</p>
        </footer>`
        }
      </article>
    `;

    if (embed) return articleHtml;

    return `
      <div class="t2-tabs-wrap">
        <nav class="t2-tabs" aria-label="학습 메뉴">
          ${TABS.map(([tab, label]) =>
            tab === "theory"
              ? `<button type="button" class="t2-tab is-active" aria-current="page" data-action="home-tab" data-tab="theory">${esc(label)}</button>`
              : `<button type="button" class="t2-tab" data-action="home-tab" data-tab="${tab}">${esc(label)}</button>`
          ).join("")}
        </nav>
      </div>

      <section class="t2-topics" aria-label="이론정리 주제 목록">${topicSheetHtml(unitsDb, id, notesMap)}</section>

      ${articleHtml}

      <button type="button" class="t2-top" data-t2="top" aria-label="맨 위로" hidden>${IC.up}</button>
      ${["left", "right"]
        .map(
          (side) =>
            `<div class="t2-resize is-${side}" data-side="${side}" role="separator" aria-orientation="vertical" tabindex="0" aria-label="화면 폭 조절 (끌어서 넓히기·줄이기, 더블클릭하면 기본 폭)" title="끌어서 폭 조절 · 더블클릭하면 기본 폭"><span class="t2-resize-grip" aria-hidden="true"></span></div>`
        )
        .join("")}
    `;
  }

  // ================= 화면 폭 조절 (양쪽 끝을 끌어서 넓히기·줄이기, 이 브라우저에 저장) =================
  const isV2 = () => document.documentElement.dataset.theoryVer === "2";
  const WIDTH_KEY = "khpt_t2v2_page_width";
  const WIDTH_MIN = 760;
  const WIDTH_MAX = 3200;
  const rootStyle = document.documentElement.style;

  function setPageWidth(px, save) {
    if (px == null) {
      rootStyle.removeProperty("--t2-page-max");
      if (save) {
        try { localStorage.removeItem(WIDTH_KEY); } catch (_) {}
      }
      return;
    }
    const w = Math.round(Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, px)));
    rootStyle.setProperty("--t2-page-max", `${w}px`);
    if (save) {
      try { localStorage.setItem(WIDTH_KEY, String(w)); } catch (_) {}
    }
  }

  function restorePageWidth() {
    try {
      const saved = parseInt(localStorage.getItem(WIDTH_KEY), 10);
      if (saved) setPageWidth(saved, false);
      else rootStyle.removeProperty("--t2-page-max");
    } catch (_) {}
  }

  if (isV2()) restorePageWidth();

  let drag = null;
  document.addEventListener("pointerdown", (e) => {
    if (!isV2()) return;
    const h = e.target.closest && e.target.closest(".t2-resize");
    if (!h || e.button !== 0) return;
    const page = h.closest(".t2-page");
    if (!page) return;
    e.preventDefault();
    drag = { side: h.dataset.side, x: e.clientX, w: page.getBoundingClientRect().width, h };
    h.setPointerCapture(e.pointerId);
    document.documentElement.classList.add("t2-resizing");
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    // 페이지가 가운데 정렬이라 한쪽을 끌면 양쪽이 같이 움직이므로 이동량의 2배
    const w = drag.w + (drag.side === "right" ? dx : -dx) * 2;
    setPageWidth(Math.min(w, document.documentElement.clientWidth), false);
  });
  const endDrag = () => {
    if (!drag) return;
    document.documentElement.classList.remove("t2-resizing");
    const page = document.querySelector(".t2-page");
    if (page) setPageWidth(page.getBoundingClientRect().width, true);
    drag = null;
  };
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);
  document.addEventListener("dblclick", (e) => {
    if (!isV2()) return;
    if (e.target.closest && e.target.closest(".t2-resize")) setPageWidth(null, true);
  });
  document.addEventListener("keydown", (e) => {
    if (!isV2()) return;
    const h = e.target.closest && e.target.closest(".t2-resize");
    if (!h || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const page = h.closest(".t2-page");
    const grow = (e.key === "ArrowRight") === (h.dataset.side === "right");
    const cur = page.getBoundingClientRect().width;
    setPageWidth(Math.min(cur + (grow ? 80 : -80), document.documentElement.clientWidth), true);
  });

  // ================= EVENTS (주제 목록 창 · 맨 위로) =================
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.addEventListener("click", (e) => {
    if (!isV2()) return;
    // 창 바깥(배경)을 누르면 닫기
    if (e.target instanceof HTMLDialogElement && e.target.classList.contains("t2-dialog") && e.target.open) {
      const r = e.target.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) e.target.close();
      return;
    }

    const swBtn = e.target.closest("[data-t2-media]");
    if (swBtn) {
      const box = swBtn.closest("[data-t2-media-box]");
      if (box) {
        const mode = swBtn.dataset.t2Media;
        box.dataset.t2MediaBox = mode;
        box.querySelectorAll("[data-t2-pane]").forEach((p) => {
          p.hidden = p.dataset.t2Pane !== mode;
        });
        box.querySelectorAll("[data-t2-media]").forEach((b) => {
          b.classList.toggle("is-active", b === swBtn);
        });
        const cap = box.querySelector("[data-t2-cap]");
        if (cap && swBtn.dataset.cap) cap.textContent = swBtn.dataset.cap;
      }
      return;
    }

    const zoomEl = e.target.closest("[data-t2-zoom]");
    if (zoomEl) {
      const dlg = document.getElementById("lightbox");
      const img = document.getElementById("lightbox-img");
      const cap = document.getElementById("lightbox-caption");
      if (dlg && img) {
        img.src = zoomEl.dataset.t2Zoom || "";
        if (cap) cap.textContent = zoomEl.dataset.t2ZoomCap || "";
        if (!dlg.open) dlg.showModal();
      }
      return;
    }

    const t = e.target.closest("[data-t2]");
    if (!t) return;
    switch (t.dataset.t2) {
      case "era":
        selectEra(t.closest(".t2-topics"), t.dataset.era);
        break;
      case "close": {
        const d = t.closest("dialog");
        if (d) d.close();
        break;
      }
      case "top":
        window.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
        break;
      default:
        break;
    }
  });

  // 일정 이상 내려가면 '맨 위로' 버튼 표시
  let ticking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (!isV2()) return;
        const btn = document.querySelector(".t2-top");
        if (btn) btn.hidden = window.scrollY < 700;
      });
    },
    { passive: true }
  );

  // ================= PRIMARY SOURCE POPOVER (Hover on Desktop / Tap on Mobile) =================
  let srcPop = null;
  let srcBackdrop = null;
  let activeSrcTrigger = null;
  let srcPinned = false;
  let srcHideTimer = null;

  function ensureSrcPopover() {
    if (!srcBackdrop) {
      srcBackdrop = document.createElement("div");
      srcBackdrop.className = "t2-src-backdrop";
      srcBackdrop.hidden = true;
      srcBackdrop.addEventListener("click", () => hideSrcPopover(true));
      document.body.appendChild(srcBackdrop);
    }
    if (!srcPop) {
      srcPop = document.createElement("aside");
      srcPop.className = "t2-src-pop";
      srcPop.dataset.theoryVer = "2";
      srcPop.setAttribute("role", "dialog");
      srcPop.setAttribute("aria-label", "사료 원문 보기");
      srcPop.hidden = true;
      srcPop.addEventListener("mouseenter", () => clearTimeout(srcHideTimer));
      srcPop.addEventListener("mouseleave", () => {
        if (!srcPinned) scheduleHideSrc();
      });
      srcPop.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-src-close]")) hideSrcPopover(true);
      });
      document.body.appendChild(srcPop);
    }
  }

  function isTouchOrNarrow() {
    return window.matchMedia("(max-width: 680px), (hover: none)").matches;
  }

  function positionSrcPopover(trigger) {
    if (!srcPop || !trigger) return;
    if (isTouchOrNarrow()) {
      srcPop.classList.add("is-sheet");
      srcPop.style.left = "";
      srcPop.style.top = "";
      srcPop.style.width = "";
      if (srcBackdrop) srcBackdrop.hidden = false;
      return;
    }
    srcPop.classList.remove("is-sheet");
    if (srcBackdrop) srcBackdrop.hidden = true;

    const r = trigger.getBoundingClientRect();
    const popW = Math.min(410, window.innerWidth - 24);
    srcPop.style.width = `${popW}px`;
    const popH = srcPop.offsetHeight || 220;

    let left = r.left + r.width / 2 - popW / 2;
    left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));

    const spaceBelow = window.innerHeight - r.bottom;
    let top;
    if (spaceBelow >= popH + 16 || spaceBelow >= r.top) {
      top = Math.min(window.innerHeight - popH - 12, r.bottom + 8);
    } else {
      top = Math.max(12, r.top - popH - 8);
    }
    srcPop.style.left = `${Math.round(left)}px`;
    srcPop.style.top = `${Math.round(top)}px`;
  }

  function showSrcPopover(trigger, pin = false) {
    const key = trigger && trigger.dataset.srcKey;
    const src = key ? SRC_REGISTRY.get(key) : null;
    if (!src) return;
    clearTimeout(srcHideTimer);
    ensureSrcPopover();

    if (activeSrcTrigger && activeSrcTrigger !== trigger) {
      activeSrcTrigger.setAttribute("aria-expanded", "false");
    }
    activeSrcTrigger = trigger;
    activeSrcTrigger.setAttribute("aria-expanded", "true");
    srcPinned = pin || isTouchOrNarrow();

    srcPop.innerHTML = `
      <div class="t2-src-pop-head">
        <div>
          <span class="t2-src-pop-kicker">기출 사료 · 지문 원문</span>
          <strong class="t2-src-pop-title">${esc(src.title || "")}</strong>
        </div>
        <button type="button" class="t2-src-pop-close" data-src-close aria-label="사료 창 닫기">${IC.close}</button>
      </div>
      <blockquote class="t2-src-pop-quote">${esc(src.quote || "")}</blockquote>
      ${src.note ? `<p class="t2-src-pop-note"><strong>해석</strong>${esc(src.note)}</p>` : ""}
      ${src.origin ? `<div class="t2-src-pop-origin">— ${esc(src.origin)}</div>` : ""}
    `;
    srcPop.hidden = false;
    positionSrcPopover(trigger);
  }

  function hideSrcPopover(force = false) {
    clearTimeout(srcHideTimer);
    if (!force && srcPinned) return;
    srcPinned = false;
    if (srcPop) srcPop.hidden = true;
    if (srcBackdrop) srcBackdrop.hidden = true;
    if (activeSrcTrigger) {
      activeSrcTrigger.setAttribute("aria-expanded", "false");
      activeSrcTrigger = null;
    }
  }

  function scheduleHideSrc() {
    clearTimeout(srcHideTimer);
    srcHideTimer = setTimeout(() => hideSrcPopover(false), 180);
  }

  document.addEventListener("mouseover", (e) => {
    if (!isV2() || isTouchOrNarrow()) return;
    const ref = e.target.closest(".t2-src-ref");
    if (ref && !srcPinned) {
      showSrcPopover(ref, false);
    }
  });

  document.addEventListener("mouseout", (e) => {
    if (!isV2() || isTouchOrNarrow()) return;
    const ref = e.target.closest(".t2-src-ref");
    if (ref && !srcPinned) {
      scheduleHideSrc();
    }
  });

  document.addEventListener("click", (e) => {
    if (!isV2()) {
      if (srcPop && !srcPop.hidden) hideSrcPopover(true);
      return;
    }
    const ref = e.target.closest(".t2-src-ref");
    if (ref) {
      e.preventDefault();
      e.stopPropagation();
      if (activeSrcTrigger === ref && srcPop && !srcPop.hidden && srcPinned) {
        hideSrcPopover(true);
      } else {
        showSrcPopover(ref, true);
      }
      return;
    }
    if (srcPop && !srcPop.hidden && !srcPop.contains(e.target)) {
      hideSrcPopover(true);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && srcPop && !srcPop.hidden) {
      hideSrcPopover(true);
    }
  });

  window.addEventListener("resize", () => {
    if (srcPop && !srcPop.hidden && activeSrcTrigger) positionSrcPopover(activeSrcTrigger);
  });

  // ================= DEEP-LINK FOCUS SCROLL (?focus=topic|kind|normKey) =================
  const focusNorm = (s) => String(s || "").replace(/[\s·•ㆍ\-—(),.\[\]「」『』'"‘’“”?!~…:]+/g, "");
  const cleanFocusText = (el) => {
    if (!el) return "";
    const cl = el.cloneNode(true);
    cl.querySelectorAll(".t2-src-ic, .sr-only").forEach((x) => x.remove());
    return cl.textContent || "";
  };

  let lastFocusedKey = "";
  let focusTimer = null;

  function getFocusParam() {
    const h = location.hash || "";
    const qi = h.indexOf("?");
    if (qi < 0) return "";
    try {
      return new URLSearchParams(h.slice(qi + 1)).get("focus") || "";
    } catch (_) {
      return "";
    }
  }

  function findFocusTarget(page, focusKey) {
    const parts = focusKey.split("|");
    if (parts.length < 3) return null;
    const kind = parts[1];
    const targetNorm = parts.slice(2).join("|");
    if (kind === "def") {
      for (const el of page.querySelectorAll(".t2-def")) {
        const t = el.querySelector(".t2-def-term");
        if (t && focusNorm(cleanFocusText(t)) === targetNorm) return el;
      }
    } else if (kind === "sm") {
      for (const el of page.querySelectorAll(".t2-sm-row")) {
        const b = el.querySelector("b");
        if (b && focusNorm(cleanFocusText(b)) === targetNorm) return el;
      }
      for (const el of page.querySelectorAll(".t2-sm-head")) {
        const st = el.querySelector("strong");
        if (st && focusNorm(cleanFocusText(st)) === targetNorm) return el.closest(".t2-sm") || el;
      }
    } else if (kind === "clue") {
      for (const el of page.querySelectorAll(".t2-clue")) {
        const kws = [...el.querySelectorAll(".t2-clue-kw > span")].map((s) => cleanFocusText(s)).join("");
        if (kws && focusNorm(kws) === targetNorm) return el;
      }
    } else if (kind === "trap") {
      for (const el of page.querySelectorAll(".t2-trap")) {
        const s = el.querySelector(":scope > .t2-trap-title strong");
        if (s && focusNorm(cleanFocusText(s)) === targetNorm) return el;
      }
    }
    return null;
  }

  function tryFocusScroll(attempt = 0) {
    if (!isV2()) return;
    const key = getFocusParam();
    if (!key) {
      lastFocusedKey = "";
      return;
    }
    const token = `${location.hash}`;
    if (lastFocusedKey === token) return;
    const page = document.querySelector('.t2-page[data-theory-ver="2"]');
    const target = page ? findFocusTarget(page, key) : null;
    if (target) {
      lastFocusedKey = token;
      clearTimeout(focusTimer);
      requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
        target.classList.remove("t2-focus-flash");
        void target.offsetWidth;
        target.classList.add("t2-focus-flash");
        setTimeout(() => target.classList.remove("t2-focus-flash"), 3400);
      });
      return;
    }
    if (attempt < 20) {
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => tryFocusScroll(attempt + 1), 100);
    }
  }

  window.addEventListener("hashchange", () => {
    lastFocusedKey = "";
    tryFocusScroll(0);
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => tryFocusScroll(0));
  } else {
    setTimeout(() => tryFocusScroll(0), 60);
  }

  window.KHPT_Theory2 = { renderPage, freqBadge };
  window.KHPT_Theory = window.KHPT_Theory2;
})();
