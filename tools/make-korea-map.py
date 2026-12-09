#!/usr/bin/env python3
"""
10단원 지도 연표용 한반도 지도 자료 만들기
- 입력: world-atlas의 countries-10m.json (Natural Earth 기반 공개 자료, TopoJSON)
        예) https://cdn.jsdelivr.net/npm/world-atlas@2/countries-10m.json
- 출력: data/rail/map-korea.json  (한반도 해안선 경로 + 도시 위치 + 확대 영역)

사용법:
  python tools/make-korea-map.py <countries-10m.json 경로>

결과 파일은 작아서(수 KB) 프로젝트에 그대로 두고, 원본은 보관하지 않아도 됩니다.
"""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rail" / "map-korea.json"

K = 50.0  # 위도 1도당 화면 단위
LON0, LAT1 = 124.0, 43.6  # 화면 왼쪽 위 모서리의 (경도, 위도)
COS = math.cos(math.radians(37.5))

# 도시 위치 (경도, 위도) — 시내 중심 기준 대략값
PLACES = {
    "평양": (125.75, 39.02),
    "개성": (126.55, 37.97),
    "강릉": (128.90, 37.75),
    "내포": (126.67, 36.60),
    "공주": (127.12, 36.45),
    "충주": (127.93, 36.97),
    "전주": (127.15, 35.82),
    "광주": (126.85, 35.16),
    "안동": (128.73, 36.57),
    "대구": (128.60, 35.87),
    "창녕": (128.49, 35.54),
    "진주": (128.11, 35.18),
    "부산": (129.08, 35.18),
    "제주": (126.53, 33.50),
    "연해주": (131.89, 43.12),  # 신한촌 (블라디보스토크)
}
OFFMAP = ["연해주"]  # 지도 밖이라 확대 영역 모서리에 화살표로 표시

# 확대 영역 (경도 왼쪽, 경도 오른쪽, 위도 아래, 위도 위)
VIEWS = {
    "south": (124.2, 130.4, 33.0, 38.5),
    "korea": (124.2, 130.4, 33.0, 39.7),
}


def project(lon, lat):
    return ((lon - LON0) * COS * K, (LAT1 - lat) * K)


def decode(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    return arcs


def ring_points(ring, arcs):
    pts = []
    for i in ring:
        seg = arcs[i] if i >= 0 else list(reversed(arcs[~i]))
        pts.extend(seg if not pts else seg[1:])
    return pts


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy)
    best, idx = 0.0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm if norm else math.hypot(x - x1, y - y1)
        if d > best:
            best, idx = d, i
    if best > eps:
        return rdp(pts[: idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [pts[0], pts[-1]]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    topo = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    arcs = decode(topo)
    land = []
    for g in topo["objects"]["countries"]["geometries"]:
        if g.get("properties", {}).get("name") not in ("South Korea", "North Korea"):
            continue
        for poly in g["arcs"]:
            ring = ring_points(poly[0], arcs)
            lons = [p[0] for p in ring]
            lats = [p[1] for p in ring]
            if max(lons) < 123.5 or min(lons) > 131.0 or max(lats) < 32.5 or min(lats) > 40.5:
                continue
            xy = [project(*p) for p in ring]
            w = max(p[0] for p in xy) - min(p[0] for p in xy)
            h = max(p[1] for p in xy) - min(p[1] for p in xy)
            if math.hypot(w, h) < 5:  # 너무 작은 섬은 뺌
                continue
            xy = rdp(xy, 0.4)
            if len(xy) < 4:
                continue
            land.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in xy) + "Z")
    places = {n: [round(v, 1) for v in project(*p)] for n, p in PLACES.items()}
    views = {}
    for name, (l, r, b, t) in VIEWS.items():
        x0, y0 = project(l, t)
        x1, y1 = project(r, b)
        views[name] = [round(x0, 1), round(y0, 1), round(x1 - x0, 1), round(y1 - y0, 1)]
    out = {"land": land, "places": places, "views": views, "offmap": OFFMAP}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"land {len(land)}개, 점 {sum(p.count('L') for p in land)}개, {OUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
