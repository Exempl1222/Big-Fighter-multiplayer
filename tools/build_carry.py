#!/usr/bin/env python3
"""Walking under a heavy item, from art we already have (no generation): each fighter's arms-up frame (`holdOverhead`) down to its hem,
on the legs of its walk frames. Writes assets/characters/<fighter>/frames/carry<n>.png and the `holdOverhead:walk` pose in data/frames.

    python3 tools/build_carry.py [fighter ...] [--sheet out.png]     (no names = everyone; build_frames_pixellab.py runs it after a build)

Coordinates are frame px from the feet anchor: x forward, h up. A recipe holds
  hem   the arms-up frame is kept above this line, [(x, h), ...]
  top   walk pixels are kept below this height (under the swinging hands); a list gives one per frame
  dx    legs moved forward so the hips sit under the torso
  dy    torso moved up (the walk's own head bob is added per frame)
  fix   {frame number or 0 for all: [op, ...]}, applied to the walk frame before the splice:
        ('rect', x0, x1, h0, h1) and ('disc', x, h, r) clear; ('fill', x, h, r[, light]) repaints from the nearest kept colours (of at least that r+g+b)
Pyra floats and has no leg cycle to borrow, so she keeps the still arms-up frame.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
W, H, AX, AY = 320, 300, 160, 280  # work canvas and where the feet anchor sits on it

RECIPES: dict[str, dict] = {
    'brakka': {'dx': 8, 'dy': 4, 'top': 52, 'hem': [(-24, 44), (-9, 48), (3, 48), (5, 44), (15, 34), (25, 46), (28, 48), (31, 55), (42, 51)]},
    'echo': {'dx': 0, 'dy': -10, 'top': [65, 67, 71, 66, 66, 71, 71, 68], 'hem': [(0, 77)], 'fix': {
        1: [('disc', 11, 69, 10)], 2: [('disc', 9, 68, 8), ('fill', 0, 67, 6)], 3: [('disc', 18, 71, 9), ('fill', -10, 66, 9)], 4: [('fill', -12, 63, 10)],
        5: [('fill', -11, 64, 10)], 6: [('fill', -12, 66, 10)], 7: [('fill', -2, 69, 8)], 8: [('disc', 10, 71, 9)]}},
    'kael': {'dx': 0, 'dy': -6, 'top': 70, 'hem': [(-32, 52), (-5, 50), (-2, 62), (8, 62), (14, 54)], 'fix': {
        0: [('rect', -60, -21, 55, 99)], 1: [('rect', 21, 60, 57, 99)], 2: [('rect', 13, 60, 58, 99)], 4: [('rect', 17, 60, 60, 99), ('rect', 21, 60, 53, 99)], 5: [('rect', 14, 60, 62, 99)],
        8: [('rect', 17, 60, 60, 99), ('rect', 21, 60, 54, 99)]}},
    'malcor': {'dx': 0, 'dy': -1, 'top': 29, 'hem': [(-60, 50), (-29, 50), (-28, 30), (-10, 22), (8, 20), (18, 15), (26, 26), (34, 30)], 'fix': {
        1: [('rect', -90, -41, 8, 99)], 2: [('rect', -90, -34, 20, 99), ('rect', -90, -39, 0, 99)], 3: [('rect', -90, -22, 0, 99)],
        4: [('rect', -90, -28, 0, 99)], 5: [('rect', -90, -39, 0, 99)], 6: [('rect', -90, -36, 0, 99)], 7: [('rect', -90, -24, 0, 99)],
        8: [('rect', -90, -30, 0, 99)]}},
    'morrow': {'dx': 2, 'dy': 0, 'top': 31, 'hem': [(-30, 31), (-20, 27), (-2, 25), (3, 29), (11, 28), (20, 28), (29, 29)], 'fix': {
        0: [('rect', -90, 90, -20, 0)], 1: [('rect', -9, 6, 0, 14), ('fill', 0, 20, 8), ('fill', 3, 30, 8)],
        2: [('rect', 3, 9, 0, 13), ('fill', 8, 19, 7), ('fill', 9, 30, 7)], 3: [('rect', 15, 60, 0, 99)], 4: [('rect', 16, 60, 14, 99)],
        5: [('rect', 16, 60, 0, 99)], 6: [('rect', 15, 60, 0, 99)]}},
    'npc-bruiser': {'dx': 0, 'dy': 0, 'top': 64, 'hem': [(-60, 64), (-18, 62), (-15, 24), (17, 22), (20, 60), (60, 64)], 'fix': {
        0: [('rect', 36, 140, 38, 99), ('rect', -140, -44, 40, 99)], 2: [('rect', 21, 60, 54, 99), ('fill', 18, 60, 7)], 3: [('rect', -60, -24, 34, 99), ('fill', -19, 51, 15)],
        4: [('rect', -60, -33, 40, 99)], 5: [('rect', -60, -36, 45, 99)], 6: [('rect', -60, -31, 40, 99)], 7: [('rect', 28, 60, 36, 99), ('rect', -60, -23, 40, 99), ('fill', -13, 52, 15)],
        8: [('rect', 24, 60, 54, 99), ('fill', 20, 60, 7)]}},
    'npc-scrapper': {'dx': 0, 'dy': 0, 'top': 74, 'hem': [(-60, 84), (-23, 82), (-21, 48), (-8, 48), (14, 46), (18, 50), (19, 80), (60, 84)], 'fix': {
        0: [('rect', -90, -19, 50, 99), ('rect', 44, 99, 48, 99)], 1: [('rect', 30, 99, 62, 99)], 2: [('rect', 27, 60, 57, 99)], 3: [('rect', 20, 60, 49, 99)], 7: [('rect', 20, 60, 49, 99)], 8: [('rect', 27, 60, 56, 99)]}},
    'rook': {'dx': 0, 'dy': -1, 'top': 66, 'hem': [(-27, 66), (-14, 66), (-9, 54), (7, 54), (15, 65)], 'fix': {
        0: [('rect', 45, 90, 40, 99)], 1: [('disc', -1, 57, 13), ('fill', -13, 56, 7), ('fill', 11, 58, 8)],
        2: [('disc', -4, 60, 13), ('fill', -15, 56, 8), ('fill', 8, 62, 5)], 3: [('disc', -26, 58, 14), ('fill', -12, 60, 5)], 4: [('disc', -36, 54, 15)],
        5: [('disc', -42, 53, 15)], 6: [('disc', -38, 58, 13)], 7: [('disc', -26, 57, 12), ('fill', -14, 57, 9)],
        8: [('rect', -40, -21, 54, 99), ('fill', -11, 57, 11)]}},
    'sable': {'dx': 0, 'dy': 3, 'top': [58, 58, 58, 67, 64, 62, 58, 58], 'hem': [(-28, 48), (-14, 48), (-12, 43), (9, 40), (13, 54), (14, 82)], 'fix': {
        0: [('rect', -60, -26, 44, 99)], **{i: [('rect', 18, 99, 25, 99)] for i in (1, 2, 3, 7, 8)}, **{i: [('rect', 24, 99, 40, 99)] for i in (4, 5, 6)}}},
    'solstice': {'dx': 0, 'dy': 0, 'top': 71, 'hem': [(0, 69)], 'fix': {0: [('rect', -60, -28, 62, 99), ('rect', 14, 60, 62, 99)]}},
    'tide': {'dx': 0, 'dy': -14, 'top': 55, 'hem': [(-29, 59), (-10, 64), (4, 67), (20, 64)], 'fix': {
        2: [('fill', -14, 47, 7, 600), ('fill', -4, 49, 8, 600), ('fill', 4, 54, 7, 600)], 3: [('rect', -40, -10, 37, 60), ('fill', -2, 48, 10, 600), ('fill', 5, 55, 8, 600)],
        6: [('fill', -14, 48, 7, 600), ('fill', -4, 49, 8, 600), ('fill', 4, 54, 7, 600)], 7: [('rect', -40, -11, 35, 60), ('fill', -3, 48, 10, 600), ('fill', 4, 55, 8, 600)]}},
    'vesh': {'dx': -4, 'dy': 9, 'top': [67, 67, 67, 74, 67, 67, 67, 74], 'hem': [(-45, 42), (-20, 48), (-18, 57), (10, 57), (20, 60)], 'fix': {
        0: [('rect', -60, -18, 46, 99)], 4: [('fill', 11, 69, 12)]}},
    'wren': {'dx': 1, 'dy': 1, 'top': 57, 'hem': [(-37, 30), (-22, 36), (-19, 51), (3, 51), (6, 56), (18, 55)], 'fix': {
        1: [('rect', 21, 99, 48, 99), ('rect', 24, 99, 40, 99)], 2: [('rect', 17, 99, 40, 99)], 3: [('rect', 15, 99, 40, 99)],
        **{i: [('rect', 20, 99, 49, 99), ('rect', 23, 99, 40, 99)] for i in (4, 5, 8)}, 6: [('rect', 17, 99, 40, 99)], 7: [('rect', 14, 99, 40, 99)]}},
}


def place(d: dict, fdir: Path, name: str, suffix: str) -> np.ndarray:
    f = d['frames'][name]
    c = Image.new('RGBA', (W, H))
    c.paste(Image.open(fdir / f"{f['image']}{suffix}.png").convert('RGBA'), (round(AX - f['anchor'][0]), round(AY - f['anchor'][1])))
    a = np.array(c)
    a[a[..., 3] < 128] = 0
    return a


X, Y = np.meshgrid(np.arange(W) - AX, AY - np.arange(H))  # x forward, h up


def disc(x: float, h: float, r: float) -> np.ndarray:
    return (X - x) ** 2 + (Y - h) ** 2 <= r * r


def fill(a: np.ndarray, m: np.ndarray, light: int = 110) -> None:
    """Repaint `m` with the nearest colour outside it (outlines are not copied inwards)."""
    todo = m
    src = (a[..., 3] > 0) & ~m & (a[..., :3].sum(-1) > light)
    ys, xs = np.nonzero(src)
    for y, x in zip(*np.nonzero(todo)):
        k = np.argmin((ys - y) ** 2 * 0.6 + (xs - x) ** 2)
        a[y, x] = a[ys[k], xs[k]]


def outline(a: np.ndarray, cleared: np.ndarray) -> None:
    """Darken body pixels laid bare by a cleared patch, so the silhouette keeps its line."""
    on = a[..., 3] > 0
    near = np.zeros_like(on)
    gap = cleared & ~on
    near[1:] |= gap[:-1]; near[:-1] |= gap[1:]; near[:, 1:] |= gap[:, :-1]; near[:, :-1] |= gap[:, 1:]
    edge = near & on
    a[edge, :3] = (a[edge, :3] * 0.25).astype(np.uint8)


def crown(a: np.ndarray) -> int:
    """Height of the head: the first row with 6 or more px in a run, so a raised blade or bow tip does not count."""
    for y in range(H):
        row = np.flatnonzero(a[y, :, 3])
        if len(row) and max(map(len, np.split(row, np.flatnonzero(np.diff(row) > 1) + 1))) >= 6:
            return AY - y
    return 0


def largest(m: np.ndarray, keep: int = 60) -> np.ndarray:
    """Drops specks: connected pieces under `keep` px."""
    out, left = np.zeros_like(m), m.copy()
    while left.any():
        y, x = np.argwhere(left)[0]
        stack, part = [(y, x)], []
        left[y, x] = False
        while stack:
            y, x = stack.pop()
            part.append((y, x))
            for yy in range(max(0, y - 1), min(H, y + 2)):
                for xx in range(max(0, x - 1), min(W, x + 2)):
                    if left[yy, xx]:
                        left[yy, xx] = False
                        stack.append((yy, xx))
        if len(part) >= keep:
            out[tuple(np.array(part).T)] = True
    return out


def splice(hold: np.ndarray, walk: np.ndarray, r: dict, i: int, dy: int) -> np.ndarray:
    a = walk.copy()
    cleared = np.zeros((H, W), bool)
    ops = [*r.get('fix', {}).get(0, []), *r.get('fix', {}).get(i, [])]
    for op, *v in ops:
        if op != 'fill':
            cleared |= disc(*v) if op == 'disc' else (X >= v[0]) & (X <= v[1]) & (Y >= v[2]) & (Y <= v[3])
    cleared &= a[..., 3] > 0
    a[cleared] = 0
    top = r['top'][i - 1] if isinstance(r['top'], list) else r['top']
    a[Y > top] = 0
    drawn = walk[..., 3] > 0  # a fill never grows the silhouette
    for op, *v in ops:
        if op == 'fill':
            fill(a, disc(*v[:3]) & drawn & (Y <= top), *v[3:])
    outline(a, cleared)
    a[~largest(a[..., 3] > 0)] = 0
    a = np.roll(a, r['dx'], axis=1)
    body = hold.copy()
    xs, hs = zip(*r['hem'])
    body[Y < np.interp(X, xs, hs)] = 0
    body = np.roll(body, -dy, axis=0)
    on = body[..., 3] > 0
    a[on] = body[on]
    # a hairline between the hem and the legs (the torso bobs): draw the legs up to it
    lo, hi = min(hs) + dy - 4, max(max(hs) + dy, top) + 6
    for x in range(W):
        rows = np.flatnonzero(a[:, x, 3] * ((Y[:, x] >= lo) & (Y[:, x] <= hi)))
        for y0, y1 in zip(rows, rows[1:]):
            if 1 < y1 - y0 <= 8 and on[y0, x] and not on[y1, x]:
                a[y0 + 1:y1, x] = a[min(y1 + 2, H - 1), x] if a[min(y1 + 2, H - 1), x, 3] else a[y1, x]
    return a


def build(who: str, base: Path | None = None, jpath: Path | None = None) -> list[Image.Image]:
    r = RECIPES[who]
    fdir = base or ROOT / 'assets' / 'characters' / who / 'frames'
    jpath = jpath or ROOT / 'data' / 'frames' / f'{who}.json'
    d = json.loads(jpath.read_text())
    cyc = d['poses']['walk1']['cycle']
    sides = [''] + (['_flank'] if 'holdOverhead_flank' in d['frames'] else [])
    for n in [n for n in d['frames'] if n.startswith('carry')]:
        del d['frames'][n]
    for p in fdir.glob('carry*.png'):
        p.unlink()
    heads = [crown(place(d, fdir, n, '')) for n in cyc['frames']]
    sheet = [Image.fromarray(place(d, fdir, 'holdOverhead', ''))]
    for side in sides:
        for i, n in enumerate(cyc['frames'], 1):
            dy = r['dy'] + round(heads[i - 1] - sum(heads) / len(heads))
            out = {s: splice(place(d, fdir, f'holdOverhead{side}', s), place(d, fdir, n + side, s), r, i, dy) for s in ('', *(['_phase2'] if d.get('phase2') else []))}
            x0, y0, x1, y1 = Image.fromarray(np.maximum.reduce(list(out.values()))).getbbox()
            y1 = max(y1, AY)  # the anchor has to sit inside the image
            name = f'carry{i}{side}'
            for s, a in out.items():
                Image.fromarray(a[y0:y1, x0:x1]).save(fdir / f'{name}{s}.png', optimize=True)
            sheet.append(Image.fromarray(out['']))
            g, ga = d['frames'][f'holdOverhead{side}']['grip'], d['frames'][f'holdOverhead{side}']['anchor']
            d['frames'][name] = {'image': name, 'size': [x1 - x0, y1 - y0], 'anchor': [AX - x0, AY - y0], 'air': False,
                                 'grip': [round(g[0] - ga[0] + AX - x0, 1), round(g[1] - ga[1] + AY - y0 - dy, 1), g[2]]}
    d['poses']['holdOverhead:walk'] = {'frame': 'carry1', 'cycle': {**cyc, 'frames': [f'carry{i}' for i in range(1, len(cyc['frames']) + 1)], 'bob': 0}}
    jpath.write_text(json.dumps(d, indent=1) + '\n')
    return sheet


def main() -> None:
    args = sys.argv[1:]
    out = args.pop(args.index('--sheet') + 1) if '--sheet' in args else None
    who = [a for a in args if not a.startswith('--')] or list(RECIPES)
    rows = [build(w) for w in who]
    if out:
        box, z = (AX - 62, AY - 200, AX + 70, AY + 4), 2
        cw, ch = (box[2] - box[0]) * z, (box[3] - box[1]) * z
        s = Image.new('RGB', (cw * max(map(len, rows)), ch * len(rows)), (120, 130, 140))
        for j, row in enumerate(rows):
            for i, im in enumerate(row):
                c = im.crop(box).resize((cw, ch), Image.NEAREST)
                s.paste(c, (i * cw, j * ch), c)
        s.save(out)
    print(f'{", ".join(who)}: carry frames written')


if __name__ == '__main__':
    main()
