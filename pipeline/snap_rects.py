"""형광펜 · 관련 표시(파란 네모)의 좌우 끝을 사진 속 '글자와 글자 사이 틈'에 맞춤

글자 인식 좌표는 몇 px 씩 어긋나고, 낱말과 뒤에 붙은 조사 사이 틈은 1~3px 뿐이라
좌표에 여백을 더해 그리면 옆 글자를 덮습니다. 사진에서 글자가 없는 세로줄(틈)을 찾아
그 틈 안에 좌우 끝을 둡니다. 결과 좌표는 '그대로 그리면 되는' 네모입니다(좌우 여백을 더하지 않음).
"""
from PIL import Image

REACH = 9  # 저장된 좌표에서 틈을 찾는 범위(px)
PAD = 3  # 글자와 네모 끝 사이의 가장 큰 여백(px)
_cache = {}


def gray(path):
    if path not in _cache:
        im = Image.open(path).convert("L")
        _cache[path] = (im.load(), im.width, im.height)
    return _cache[path]


def column_ink(path, x0, x1, y0, y1):
    """x0..x1 의 세로줄마다 글자 점의 수 → {x: 개수}"""
    px, W, H = gray(path)
    x0, x1 = max(0, x0), min(W, x1)
    y0, y1 = max(0, y0), min(H, y1)
    if x1 - x0 < 3 or y1 - y0 < 3:
        return {}
    values = sorted(px[x, y] for x in range(x0, x1) for y in range(y0, y1))
    bg = values[len(values) // 2]  # 바탕색(가운데 값) — 색 바탕 · 흰 글자도 처리
    ink = lambda x, y: abs(px[x, y] - bg) > 65
    # 가로로 거의 꽉 찬 줄(밑줄 · 표 테두리)은 틈 판단에서 뺌
    rows = [y for y in range(y0, y1) if sum(ink(x, y) for x in range(x0, x1)) < 0.85 * (x1 - x0)]
    return {x: sum(ink(x, y) for y in rows) for x in range(x0, x1)}


def runs_of(cols, limit):
    """글자 점이 limit 개 이하인 세로줄의 구간 [(시작, 끝)] (끝은 포함하지 않음)"""
    runs, start = [], None
    for x in sorted(cols) + [None]:
        low = x is not None and cols[x] <= limit
        if low and start is None:
            start = x
        elif not low and start is not None:
            runs.append((start, last + 1))
            start = None
        last = x
    return runs


def expected_width(kw, h):
    """핵심어 글자 수로 어림한 폭(px). 한글 · 한자는 줄 높이의 0.91배, 숫자 · 빈칸 등은 그보다 좁음"""
    units = 0.0
    for ch in kw or "":
        if "가" <= ch <= "힣" or "一" <= ch <= "鿿":
            units += 1.0
        elif ch.isdigit() or ch.isalpha():
            units += 0.55
        else:
            units += 0.4
    return units * 0.91 * h


# 글꼴이 달라 글자 수로 폭을 어림하면 틀리는 곳 (틈만 보고 맞춤)
PLAIN = {
    "73-04|해산물",
    "72-02|범금 8조",
    "75-43|중국 관내",
    "69-38|황국 신민 서사",
    "72-04|풍납동 토성", "77-05|국서", "80-02|절노부", "69-03|읍군", "67-07|녹읍",
}


def snap_marks(qid, marks, image, passage=None):
    """해설 표시 목록의 좌표(r: 문제 사진, pr: 공통 지문 사진)를 글자 틈에 맞춘 새 값으로 바꿈"""
    for m in marks:
        for key, path in (("r", image), ("pr", passage)):
            rects = m.get(key)
            if not rects or not path:
                continue
            kw = m["kw"] if len(rects) == 1 and f"{qid}|{m['kw']}" not in PLAIN else None
            m[key] = [snap(path, r, kw) for r in rects]


def snap(path, rect, kw=None):
    x, y, w, h = rect
    expect = expected_width(kw, h) if kw else 0
    use = expect and 0.8 < w / expect < 1.25  # 좌표가 핵심어 전체를 가리킬 때만 폭을 참고
    reach = 15 if use else REACH
    cols = column_ink(path, x - reach - 8, x + w + reach + 8, y + 1, y + h - 1)
    margin = lambda a, b: min(PAD, max(1, (b - a) // 2))
    # 틈 후보: 완전히 빈 틈, 또는 가는 가로획('을 · 를'의 ㅡ)만 지나는 틈(점수를 낮게)
    gaps = [(a, b, 0.0) for a, b in runs_of(cols, 0)]
    gaps += [(a, b, 3.0) for a, b in runs_of(cols, 3) if all(cols[i] > 0 for i in range(a, b))]

    def options(est, ink_edge, edge_of, fallback):
        """[(점수, 네모 끝, 글자 끝)] — 가깝고 넓은 틈일수록 점수가 낮음(좋음)"""
        out = []
        for a, b, penalty in gaps:
            d = ink_edge(a, b) - est
            if -reach <= d <= reach:
                far = max(0, abs(d) - REACH)
                out.append((abs(d) + far - 1.2 * min(b - a, 5) + penalty, edge_of(a, b), ink_edge(a, b)))
        return out or [(0.0, fallback, est)]

    lefts = options(x, lambda a, b: b, lambda a, b: b - margin(a, b), x - 1)
    rights = options(x + w, lambda a, b: a, lambda a, b: a + margin(a, b), x + w + 1)
    best = None
    for ls, left, ink_l in lefts:
        for rs, right, ink_r in rights:
            width = ink_r - ink_l
            if width < w * 0.6:  # 글자 속 틈을 잘못 고른 경우
                continue
            cost = ls + rs + (0.6 * max(0, abs(width - expect) - 3) if use else 0)
            if best is None or cost < best[0]:
                best = (cost, left, right)
    left, right = (best[1], best[2]) if best else (x - 1, x + w + 1)
    return [max(0, left), y, right - max(0, left), h]
