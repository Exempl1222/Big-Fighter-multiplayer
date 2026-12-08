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


def slice_sheet(name: str, min_area: int = 6000) -> list[Fig]:
    im = Image.open(VENDOR / f'{name}.jpg').convert('RGB')
    key = sample_key(im)
    rgba = key_image(im, key)
    arr = np.asarray(rgba).copy()
    # a ground line is darker than the background (black, or a dark blend of it on some sheets)
    dark = np.asarray(im).max(axis=2) < 0.8 * key.max()
    rows = np.nonzero([longest_run(r) > 0.3 * dark.shape[1] for r in dark])[0]  # a ground line is one long unbroken dark run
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
    figs.sort(key=lambda f: (f.row, f.box[0]))
    return figs


if __name__ == '__main__':
    for s in sys.argv[1:]:
        fs = slice_sheet(s)
        print(s, len(fs))
        for i, f in enumerate(fs, 1):
            print(f'  {i:2d} row{f.row} {f.img.width}x{f.img.height} gap {f.gap}')
