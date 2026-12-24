#!/usr/bin/env python3
"""Preview a stage backdrop the way the match camera shows it (client/src/render/MatchView.ts frameCamera + backdrop.ts).

    python3 tools/stage_preview.py <stage-id> [out-dir]

Writes <out-dir>/<stage-id>-{left,centre,wide}.png (960x540): close views at the left edge and the centre (zoom 1) and a
zoomed-out 8-player view (zoom 0.55). The fighting floor is outlined and two 88 px fighter-sized boxes stand at the first
two spawns, so scale and the floor's fit can be judged. Default out-dir: the system temp dir.
"""
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SW, SH = 960, 540
CAMERA_MARGIN, FLOOR_MARGIN, TILE_REACH = 240, 60, 4000


def camera(stage, xs):
    spread = max(xs) - min(xs)
    zoom = min(1, (SW - CAMERA_MARGIN) / max(spread, 1))
    half = SW / 2 / zoom
    mid = (max(xs) + min(xs)) / 2
    cx = stage['width'] / 2 if stage['width'] <= 2 * half else min(max(mid, half), stage['width'] - half)
    floor_bottom = stage['horizonY'] + stage['depth'] + FLOOR_MARGIN
    cy = min(SH / 2, floor_bottom - SH / 2 / zoom)
    return cx - SW / 2, cy - SH / 2, zoom


def render(stage, back, xs, guides=True):
    sx, sy, zoom = camera(stage, xs)
    fill = back['fill']
    img = Image.new('RGBA', (SW, SH), ((fill >> 16) & 255, (fill >> 8) & 255, fill & 255, 255))

    def to_screen(wx, wy, sf):
        return ((wx - sx * sf - SW / 2) * zoom + SW / 2, (wy - sy - SH / 2) * zoom + SH / 2)

    for l in back['layers']:
        if 'flash' in l:
            continue
        src = Image.open(ROOT / 'assets' / 'stages' / stage['id'] / f"{l['image']}.png").convert('RGBA')
        sf = l['scroll']
        if l.get('stretch'):
            w, h = l['width'], l['height']
            left, bottom = l.get('x', stage['width'] / 2) - w / 2, l['y']
            src = src.resize((max(1, round(w)), max(1, round(h))))
        elif l.get('repeat'):
            w, h = stage['width'] + 2 * TILE_REACH, src.height
            left, bottom = stage['width'] / 2 - w / 2, l['y']
            tiled = Image.new('RGBA', (w, h))
            for x in range(0, w, src.width):
                tiled.paste(src, (x, 0))
            src = tiled
        else:
            if l.get('scale'):
                src = src.resize((round(src.width * l['scale']), round(src.height * l['scale'])), Image.LANCZOS)
            w, h = src.width, src.height
            left = l['x'] if 'x' in l else stage['width'] / 2 - w / 2
            bottom = l['y']
        x0, y0 = to_screen(left, bottom - h, sf)
        x1, y1 = to_screen(left + w, bottom, sf)
        # crop to the screen before scaling (tiled strips are huge)
        cl, cr = max(0, (0 - x0) / zoom), min(w, (SW - x0) / zoom)
        if cr <= cl:
            continue
        piece = src.crop((int(cl), 0, int(cr) + 1, h))
        pw, ph = max(1, round(piece.width * zoom)), max(1, round(h * zoom))
        img.alpha_composite(piece.resize((pw, ph), Image.LANCZOS) if zoom != 1 else piece,
                            (round(x0 + int(cl) * zoom), round(y0)))
    if not guides:
        return img
    d = ImageDraw.Draw(img)
    a, b = to_screen(0, stage['horizonY'], 1), to_screen(stage['width'], stage['horizonY'] + stage['depth'], 1)
    d.rectangle([a, b], outline=(255, 0, 255, 255), width=1)
    for sp in stage['spawns'][:2]:
        fx, fy = to_screen(sp['x'], stage['horizonY'] + sp['z'], 1)
        d.rectangle([fx - 18 * zoom, fy - 88 * zoom, fx + 18 * zoom, fy], outline=(255, 255, 0, 255), width=2)
    return img


def main():
    sid = sys.argv[1]
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(tempfile.gettempdir())
    out.mkdir(parents=True, exist_ok=True)
    stage = json.loads((ROOT / 'data' / 'stages' / f'{sid}.json').read_text())
    back = json.loads((ROOT / 'data' / 'backdrops' / f'{sid}.json').read_text())
    w = stage['width']
    views = {'left': [100, 300], 'centre': [w / 2 - 150, w / 2 + 150], 'wide': [80, w - 80]}
    for name, xs in views.items():
        p = out / f'{sid}-{name}.png'
        render(stage, back, xs).convert('RGB').save(p)
        print(p)


if __name__ == '__main__':
    main()
