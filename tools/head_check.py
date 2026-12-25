"""Consistency check: how big is each frame's head next to the fighter's reference frame? python3 tools/head_check.py <fighter> [--ref=<frame>] [--thresh=<0-255>]

The head is the hair: the largest dark blob in the top quarter of the figure. The square root of its area is a rotation-proof size proxy
(the hair does not change with an arm swing). Prints each frame's ratio to the reference (1.00 = same size) and flags frames
more than 5 percent off, which would pop when the sprite changes. Frames whose hair is hidden or tilted (lying, rolls) are marked ~.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from slice_sheet import components  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
REF = {'kael': 'idle1', 'pyra': 'idle1', 'tide': 'idle1', 'echo': 'idle1'}  # a new fighter: add its upright idle frame here (or pass --ref)
THRESH = {'kael': 56, 'pyra': 95, 'tide': 95, 'echo': 0}  # max channel below this counts as hair (or pass --thresh)
PURPLE = {'echo'}  # coloured hair over dark clothes: count the purple, not the dark (the black hood would join the hair)
BALD = {'npc-bruiser', 'npc-duelist', 'npc-lancer', 'npc-marksman', 'npc-scrapper', 'solstice', 'malcor', 'brakka', 'sable', 'vesh', 'morrow', 'rook', 'wren'}  # no hair to measure (Malcor: hood and mask; Brakka: a grey stone head; Sable: the hat hides it and a raised blade reads as hair; Vesh: hood and mask; Morrow: the hat hides it and a raised staff reads as hair; Rook: a brass robot; Wren: brown hair over a brown vest, bow and quiver): checked by eye
PIXEL = {'kael'}  # PixelLab packs with dark hair: black outlines join the hair to sleeves and wraps, so thin lines are stripped before measuring
HAIR_RGB = {'pyra': (43, 69, 61)}  # dark-green hair, sleeves and outlines all pass a darkness threshold and join up: count the hair's own colour near the head instead

CIRCLE = {'tide'}  # long hair and a flying braid: hair area swings 0.6x to 1.3x with the pose while the face stays the same size, so fit a circle in the head instead


def head_circle(path: Path, thresh: int) -> float:
    """Radius of the largest circle inside the head (hair plus face skin). Braids, locks, hands and outlines are too thin to hold it."""
    im = np.asarray(Image.open(path).convert('RGBA')).astype(int)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    m = np.pad((im[..., 3] > 128) & ((im[..., :3].max(axis=2) < thresh) | ((r > 150) & (r - b > 45) & (g > 85))), 2)
    grow, shrink = (lambda q, f=f: f([np.roll(q, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)], axis=0) for f in (np.max, np.min))
    m = shrink(grow(m))
    seen = m.copy()
    for start in zip(*np.nonzero(~m)):  # fill holes up to 150 px: hair highlights and the eye
        if seen[start]:
            continue
        hole, todo = [], [start]
        seen[start] = True
        while todo:
            y, x = todo.pop()
            hole.append((y, x))
            for p in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= p[0] < m.shape[0] and 0 <= p[1] < m.shape[1] and not seen[p]:
                    seen[p] = True
                    todo.append(p)
        if len(hole) <= 150:
            m[tuple(np.array(hole).T)] = True
    edge = m & ~np.min([np.roll(m, d, (0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1))], axis=0)
    ys, xs = np.nonzero(m)
    by, bx = np.nonzero(edge)
    return float(np.hypot(ys[:, None] - by[None], xs[:, None] - bx[None]).min(axis=1).max()) + 0.5


def hair_area(path: Path, rgb: tuple[int, int, int]) -> float:
    """sqrt of the area of the largest blob of one hair colour, outline speckle filled and anything up to 4 px thick stripped."""
    im = np.pad(np.asarray(Image.open(path).convert('RGBA')).astype(int), ((4, 4), (4, 4), (0, 0)))
    grow, shrink = (lambda q, f=f: f([np.roll(q, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)], axis=0) for f in (np.max, np.min))
    m = shrink(grow((im[..., 3] > 200) & (np.abs(im[..., :3] - np.array(rgb)).max(axis=2) <= 12)))
    m = shrink(shrink(m))
    m = max(components(m, 0), key=lambda b: b.sum(), default=m)
    return float(grow(grow(m)).sum()) ** 0.5


def head_size(who: str, path: Path, thresh: int) -> float:
    if who in HAIR_RGB:
        return hair_area(path, HAIR_RGB[who])
    return head_circle(path, thresh) if who in CIRCLE else head_height(path, thresh, who in PIXEL, who in PURPLE)


def head_height(path: Path, thresh: int, pixel: bool = False, purple: bool = False) -> float:
    im = np.asarray(Image.open(path).convert('RGBA')).astype(int)
    a = im[..., 3] > 200
    if pixel:  # fill 1 px hair highlights, strip anything up to 6 px thick (outlines, braids), then the hair is the largest dark blob left, in any pose
        grow, shrink = (lambda m, f=f: f([np.roll(m, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)], axis=0) for f in (np.max, np.min))
        a, im = np.pad(a, 4), np.pad(im, ((4, 4), (4, 4), (0, 0)))
        m = shrink(grow(a & (im[..., :3].max(axis=2) < thresh))) & a
        for _ in range(3):
            m = shrink(m)
        m = max(components(m, 0), key=lambda b: b.sum(), default=m)
        for _ in range(3):
            m = grow(m)
        return float(m.sum()) ** 0.5
    ys, xs = np.nonzero(a)
    top, bot = ys.min(), ys.max()
    dark = a & (im[..., :3].max(axis=2) < thresh)
    if purple:
        r, g, b = im[..., 0], im[..., 1], im[..., 2]
        dark = a & (b > g + 25) & (r > g + 8) & (b > r + 10)
        blobs = components(dark, 0)
        if not blobs:
            return 0.0
        cy, cx = (q.mean() for q in np.nonzero(max(blobs, key=lambda q: q.sum())))
        yy, xx = np.indices(dark.shape)
        return float((dark & (np.hypot(yy - cy, xx - cx) < 34)).sum()) ** 0.5  # the headphones split the hair: all purple around the main blob
    dark[int(top + 0.25 * (bot - top)):] = False
    blobs = components(dark, 0)
    if not blobs:
        return 0.0
    m = max(blobs, key=lambda b: b.sum())
    return float(m.sum()) ** 0.5  # sqrt of the hair's area: unchanged when the head tilts or leans


def measure(who: str, ref: str | None = None, thresh: int | None = None) -> tuple[str, dict[str, float]]:
    """(reference frame, frame -> head size ratio to it) for a fighter's built frames; used by tools/pack_check.py."""
    ref = ref or REF[who]
    thresh = THRESH[who] if thresh is None else thresh
    d = json.loads((ROOT / 'data' / 'frames' / f'{who}.json').read_text())
    d_dir = ROOT / 'assets' / 'characters' / who / 'frames'
    sizes = {n: head_size(who, d_dir / f'{f["image"]}.png', thresh) for n, f in d['frames'].items()}
    return ref, {n: v / sizes[ref] for n, v in sizes.items()}


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    who = args[0] if args else 'kael'
    opts = dict(a[2:].split('=') for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    if 'ref' in opts:
        REF[who] = opts['ref']
    if 'thresh' in opts:
        THRESH[who] = int(opts['thresh'])
    d = json.loads((ROOT / 'data' / 'frames' / f'{who}.json').read_text())
    d_dir = ROOT / 'assets' / 'characters' / who / 'frames'
    sizes = {n: head_size(who, d_dir / f'{f["image"]}.png', THRESH[who]) for n, f in d['frames'].items()}
    ref = sizes[REF[who]]
    print(f'{who}: reference {REF[who]} head {ref:.1f}px')
    bad = []
    for n, v in sizes.items():
        r = v / ref
        flag = ' <-- off' if abs(r - 1) > 0.05 else ''
        if flag:
            bad.append(n)
        print(f'  {n:14s} {v:6.1f} {r:5.2f}{flag}')
    print('off by more than 5%:', ', '.join(bad) or 'none')


if __name__ == '__main__':
    main()
