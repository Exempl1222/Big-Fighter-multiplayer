"""Slice the Gemini Pyra sheets (assets/vendor/gemini-pyra/) into figures with their hover gap. Used by tools/build_frames_pyra.py.

Each sheet's background is sampled from its corners (Gemini drifts between magenta and pink), the thin black ground lines
are cut out (they would join every figure into one blob), tiny blobs (the text labels on sheet B) are dropped, and a figure
is assigned to the ground line below it. A figure's `gap` is the sheet px between its lowest pixel and that line: the hover.
"""
from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from slice_sheet import components, key_image, sample_key  # noqa: E402

VENDOR = Path(__file__).resolve().parent.parent / 'assets' / 'vendor' / 'gemini-pyra'


def longest_run(row: np.ndarray) -> int:
    best = cur = 0
    for v in row:
        cur = cur + 1 if v else 0
        best = max(best, cur)
    return best


@dataclass
class Fig:
    img: Image.Image   # keyed, trimmed
    box: tuple[int, int, int, int]
    gap: int           # sheet px between the lowest pixel and its ground line (-1: no line below)
    row: int


def slice_sheet(name: str, min_area: int = 6000, line_frac: float = 0.3, toes: bool = False) -> list[Fig]:
    """`line_frac`: a ground line spans at least this share of the sheet width (Brakka's Sheet G has one short line per figure).
    `toes`: feet drawn over the line come out cut in two; join each bit below a line back onto the figure above it."""
    src = VENDOR / f'{name}.png'                      # a lossless sheet (tools/rig_locomotion.py) wins over the jpg
    im = Image.open(src if src.exists() else VENDOR / f'{name}.jpg').convert('RGB')
    key = sample_key(im)
    rgba = key_image(im, key)
    arr = np.asarray(rgba).copy()
    # a ground line is darker than the background (black, or a dark blend of it on some sheets)
    dark = np.asarray(im).max(axis=2) < 0.8 * key.max()
    runs = [longest_run(r) for r in dark]
    rows = np.nonzero([run > line_frac * dark.shape[1] for run in runs])[0]  # a ground line is one long unbroken dark run
    if line_frac < 0.3:  # short lines: grey or dark figures make long dark runs too; a line is thin, so the rows just under it are clear
        rows = np.array([y for y in rows if y + 6 < len(runs) and runs[y + 6] < 60])
    lines: list[int] = []
    for y in rows:
        if not lines or y - lines[-1] > 6:
            lines.append(int(y))
            arr[max(0, y - 3):y + 5, :, 3] = 0
        else:
            arr[y - 0:y + 5, :, 3] = 0
    cut = Image.fromarray(arr, 'RGBA')
    solid = arr[..., 3] > 100
    figs: list[Fig] = []
    from PIL import ImageFilter
    for m in components(solid, 0):
        if m.sum() < min_area:
            continue
        ys, xs = np.nonzero(m)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        below = [i for i, ly in enumerate(lines) if ly >= y1 - 8]
        row = below[0] if below else len(lines)
        gap = lines[row] - y1 if below else -1
        near = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MaxFilter(15))) > 0
        a = np.asarray(cut).copy()
        a[..., 3] = np.where(near, a[..., 3], 0)
        figs.append(Fig(Image.fromarray(a, 'RGBA').crop((x0, y0, x1, y1)), (x0, y0, x1, y1), gap, row))
    if toes:
        figs = join_toes(figs, lines)
    figs.sort(key=lambda f: (f.row, f.box[0]))
    return figs


def join_toes(figs: list[Fig], lines: list[int]) -> list[Fig]:
    """A small blob that starts just under a ground line is the toes of the figure standing on it: paste it back on and fill the
    rows the line cut out with the row above them, so the foot is whole again."""
    big = [f for f in figs if f.img.height > 120]
    for t in (f for f in figs if f.img.height <= 120):
        line = min(lines, key=lambda ly: abs(ly - t.box[1]))
        over = [f for f in big if f.box[0] < t.box[2] and t.box[0] < f.box[2] and abs(f.box[3] - line) < 12 and t.box[1] >= line - 2]
        if not over:
            big.append(t)  # a low figure of its own (lying), not toes
            continue
        f = over[0]
        x0, y0 = min(f.box[0], t.box[0]), f.box[1]
        x1, y1 = max(f.box[2], t.box[2]), t.box[3]
        canvas = Image.new('RGBA', (x1 - x0, y1 - y0))
        canvas.alpha_composite(f.img, (f.box[0] - x0, 0))
        canvas.alpha_composite(t.img, (t.box[0] - x0, t.box[1] - y0))
        a = np.asarray(canvas).copy()
        g0, g1 = f.box[3] - y0, t.box[1] - y0  # the cut rows
        if g1 > g0:
            src = a[g0 - 1]
            below = a[min(g1, a.shape[0] - 1)]
            fill = (src[:, 3] > 0) & (below[:, 3] > 0)
            for y in range(g0, g1):
                a[y][fill] = src[fill]
        big[big.index(f)] = Fig(Image.fromarray(a, 'RGBA'), (x0, y0, x1, y1), 0, f.row)
    return big


if __name__ == '__main__':
    for s in sys.argv[1:]:
        fs = slice_sheet(s)
        print(s, len(fs))
        for i, f in enumerate(fs, 1):
            print(f'  {i:2d} row{f.row} {f.img.width}x{f.img.height} gap {f.gap}')
