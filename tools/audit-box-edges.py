"""
이론정리2 파란 네모(ann-*.js) 픽셀 경계 자동 검수기
- 지정한 문항 목록의 모든 강조 사각형(r)이 인접 글자를 침범하거나(성기가 → '가' 침범),
  불필요한 쉼표·가운뎃점(임둔·, 찍개,)을 포함했는지 실제 시험지(.webp) 픽셀로 자동 감지합니다.
- 사용법: python tools/audit-box-edges.py 81-02 78-02 77-02 ...
"""
import json, os, sys, subprocess
from PIL import Image

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def load_anns(qids):
    js = f"""
const fs = require('fs'), vm = require('vm'), path = require('path');
const base = {json.dumps(BASE)};
const c = {{ window: {{}} }};
vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(base, 'data/annotations/index.js'), 'utf8'), c);
const files = new Set();
const qids = {json.dumps(qids)};
qids.forEach(q => {{ const f = c.window.__KHPT_ANN_INDEX__[q]; if (f) files.add(f); }});
files.forEach(f => vm.runInContext(fs.readFileSync(path.join(base, 'data/annotations/ann-' + f + '.js'), 'utf8'), c));
const annJs = fs.readFileSync(path.join(base, 'js/theory2/theory-ann.js'), 'utf8');
const m = annJs.match(/const T2_RECT_FIX = (\\{{[\\s\\S]*?\\n  \\}});/);
const fixes = m ? vm.runInNewContext('(' + m[1] + ')') : {{}};
const out = {{}};
qids.forEach(q => {{
  const a = c.window.__KHPT_ANN__[q];
  if (!a) return;
  const f = fixes[q] || {{}};
  out[q] = (a.m || []).map(x => ({{ at: x.at, kw: x.kw, r: (x.r || []).map(r => f[r.join(',')] || r) }}));
}});
console.log(JSON.stringify(out));
"""
    return json.loads(subprocess.check_output(["node", "-e", js], text=True))

def analyze_box(im, x, y, w, h):
    W, H = im.size
    px = im.load()
    y0, y1 = max(0, int(y)), min(H, int(y + h))
    samples = [px[cx, cy] for cx in range(max(0, x), min(W, x + w), 2) for cy in range(y0, y1, 2)]
    bg = sorted(samples)[int(len(samples) * 0.85)] if samples else 250
    thr = bg - 55

    def col_info(cx):
        if cx < 0 or cx >= W: return (0, 0)
        ys = [yy for yy in range(y0, y1) if px[cx, yy] < thr]
        return (len(ys), (max(ys) - min(ys) + 1) if ys else 0)

    xr, xl = x + w, x
    issues = []

    # 1) 오른쪽 경계가 공백을 건너뛰어 다음 글자를 침범한 경우
    if col_info(xr)[0] >= 2 and col_info(xr + 1)[0] >= 2 and col_info(xr + 2)[0] >= 2 and (col_info(xr - 1)[0] >= 2 or col_info(xr - 2)[0] >= 2):
        inner_gaps = [dx for dx in range(3, min(10, w // 2)) if col_info(xr - dx)[0] == 0]
        if inner_gaps:
            issues.append(f"RIGHT_BITE_NEXT(gap=-{inner_gaps[0]}px)")

    # 2) 왼쪽 경계가 공백을 건너뛰어 이전 글자를 침범한 경우
    if col_info(xl)[0] >= 2 and col_info(xl - 1)[0] >= 2 and col_info(xl - 2)[0] >= 2 and (col_info(xl + 1)[0] >= 2 or col_info(xl + 2)[0] >= 2):
        inner_gaps = [dx for dx in range(3, min(10, w // 2)) if col_info(xl + dx)[0] == 0]
        if inner_gaps:
            issues.append(f"LEFT_BITE_PREV(gap=+{inner_gaps[0]}px)")

    # 3) 오른쪽 끝에 쉼표·가운뎃점 등 작은 기호가 딸려 들어온 경우
    if col_info(xr)[0] == 0:
        cx = xr - 1
        while cx > xl and col_info(cx)[0] == 0: cx -= 1
        end_blk = cx
        max_span = 0
        while cx > xl and col_info(cx)[0] > 0:
            max_span = max(max_span, col_info(cx)[1])
            cx -= 1
        blk_w = end_blk - cx
        gap_before = 0
        gx = cx
        while gx > xl and col_info(gx)[0] == 0:
            gap_before += 1
            gx -= 1
        if 1 <= blk_w <= 4 and max_span <= 6 and gap_before >= 3:
            issues.append(f"TRAILING_PUNCT(w={blk_w},h={max_span},gap={gap_before})")

    return issues

def main():
    qids = sys.argv[1:]
    if not qids:
        print("Usage: python tools/audit-box-edges.py <qid1> <qid2> ...")
        sys.exit(1)
    anns = load_anns(qids)
    total, flagged = 0, []
    for qid in qids:
        ex, num = qid.split("-")
        im = Image.open(os.path.join(BASE, "data", "assets", ex, f"q{num}.webp")).convert("L")
        for m in anns.get(qid, []):
            for r in m["r"]:
                total += 1
                iss = analyze_box(im, *r)
                if iss:
                    flagged.append((qid, m["at"], m["kw"], r, iss))
    print(f"Checked {total} boxes across {len(qids)} questions -> Flagged: {len(flagged)}")
    for item in flagged:
        print(" ", item)

if __name__ == "__main__":
    main()
