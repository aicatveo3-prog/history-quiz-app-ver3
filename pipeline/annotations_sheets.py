"""해설 표시를 문제 사진 위에 그려 검수용 PNG(4문제씩) 만들기
사용: python pipeline/annotations_sheets.py 04 출력폴더 [문제번호,문제번호]
"""
import json, sys
from PIL import Image, ImageDraw, ImageFont
era, out = sys.argv[1], sys.argv[2]
s = open(f'data/annotations/ann-{era}.js', encoding='utf-8').read(); i = s.index('|| {}, ') + 7
d = json.loads(s[i:s.rindex(');')])
only = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
font = ImageFont.truetype("C:/Windows/Fonts/malgunbd.ttf", 22); small = ImageFont.truetype("C:/Windows/Fonts/malgun.ttf", 19)
tiles = []
for qid, v in d.items():
    if only and qid not in only: continue
    e, n = qid.split('-')
    im = Image.open(f'data/assets/{e}/q{n}.webp').convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); dr = ImageDraw.Draw(ov)
    for m in v['m']:
        for x, y, w, h in m['r']:
            dr.rectangle([x - 3, y - 3, x + w + 3, y + h + 3], fill=(255, 214, 0, 110), outline=(229, 51, 42, 220) if m['ans'] else None, width=2)
    im = Image.alpha_composite(im, ov).convert('RGB'); dr = ImageDraw.Draw(im)
    for k, m in enumerate(v['m']):
        if m['r'] and m.get('p'):
            kind, px, py = m['p']
            cx, cy = (px - 10, py) if kind == 'l' else (px, py)
            dr.ellipse([cx - 12, cy - 12, cx + 12, cy + 12], fill=(229, 51, 42)); dr.text((cx, cy), str(k + 1), fill='white', font=small, anchor='mm')
    lines = [f"{k+1}. [{m['at']}] {m['kw']} → {m['note']}{' (정답)' if m['ans'] else ''}{'  ※위치없음' if not m['r'] else ''}" for k, m in enumerate(v['m'])]
    tile = Image.new('RGB', (im.width, im.height + 40 + 26 * len(lines)), 'white'); tile.paste(im, (0, 34)); td = ImageDraw.Draw(tile)
    td.rectangle([0, 0, im.width, 30], fill=(24, 91, 76)); td.text((8, 3), qid, fill='white', font=font)
    for j, t in enumerate(lines): td.text((8, im.height + 38 + 26 * j), t, fill=(30, 30, 30), font=small)
    tiles.append(tile)
for si in range(0, len(tiles), 4):
    grp = tiles[si:si + 4]; rows = [grp[0:2], grp[2:4]]; Hs = [max([t.height for t in r] or [0]) for r in rows]
    sheet = Image.new('RGB', (1648, sum(Hs) + 20), (200, 200, 200)); y = 0
    for r, h in zip(rows, Hs):
        x = 0
        for t in r: sheet.paste(t, (x, y)); x += 834
        y += h + 20
    sheet.thumbnail((1400, 4000)); sheet.save(f'{out}/sheet{si//4+1:02d}.png')
print(len(tiles))
