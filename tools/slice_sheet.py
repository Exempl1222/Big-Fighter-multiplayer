"""Slice a Gemini pose sheet (figures on flat magenta) into one transparent PNG per figure.

Offline tool (needs Pillow + numpy):
  python3 tools/slice_sheet.py <sheet.jpg> <out dir> [--min-area 20000] [--gap 14]

Keys the magenta (JPEG-tolerant soft key + spill removal), finds each figure as a connected blob (blobs closer than --gap
px are merged so a floating scarf tip or hand stays with its body), and writes <out>/fig_NN.png (trimmed) plus
<out>/fig_NN.json with the crop box and the figure's bottom (feet) row in sheet pixels. Figures are numbered
top-to-bottom, left-to-right (rows are grouped by vertical overlap). Prints a summary; naming the figures is done by hand
in data/frames/<fighter>.json (see tools/build_frames.py).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

_KEY = np.array([253, 0, 253], dtype=float)


def sample_key(im: Image.Image) -> np.ndarray:
    """Median colour of the four corner patches: the sheet's real background."""
    a = np.asarray(im.convert('RGB')).astype(float)
    p = [a[:20, :20], a[:20, -20:], a[-20:, :20], a[-20:, -20:]]
    return np.median(np.concatenate([x.reshape(-1, 3) for x in p]), axis=0)


def key_image(im: Image.Image, key: np.ndarray | None = None) -> Image.Image:
    """`key` is the background colour; default magenta. Pass sample_key(im) when Gemini drifted to pink."""
    a = np.asarray(im.convert('RGB')).astype(float)
    KEY = _KEY if key is None else key
    # distance in a space that ignores overall brightness drift of the JPEG background
    d = np.abs(a - KEY).sum(axis=2)
    alpha = np.clip((d - 110) / 90.0, 0, 1)
    rgb = a.copy()
    # spill: edge pixels pick up pink from the background; pull red and blue down to green when both exceed it
    spill = np.clip(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0, None)
    spill_w = np.clip(spill / 60.0, 0, 1)  # only clearly pink pixels are treated, so tan skin / teal are untouched
    rgb[..., 0] -= spill * spill_w
    rgb[..., 2] -= spill * spill_w
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype('uint8')
    return Image.fromarray(out, 'RGBA')


def components(mask: np.ndarray, gap: int) -> list[np.ndarray]:
    """Connected blobs of `mask` after dilating by `gap` (so near pieces merge); returns boolean masks (undilated)."""
    h, w = mask.shape
    step = 4
    small = mask[: h // step * step, : w // step * step].reshape(h // step, step, w // step, step).any(axis=(1, 3))
    r = gap // step  # gap < 4 merges only touching pixels
    pad = np.pad(small, r)
    dil = np.zeros_like(small)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            dil |= pad[r + dy: r + dy + small.shape[0], r + dx: r + dx + small.shape[1]]
    lab = np.zeros(dil.shape, dtype=np.int32)
    n = 0
    for sy, sx in zip(*np.nonzero(dil)):
        if lab[sy, sx]:
            continue
        n += 1
        stack = [(sy, sx)]
        lab[sy, sx] = n
        while stack:
            y, x = stack.pop()
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < dil.shape[0] and 0 <= nx < dil.shape[1] and dil[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    stack.append((ny, nx))
    full = np.kron(lab, np.ones((step, step), dtype=np.int32))
    full = np.pad(full, ((0, h - full.shape[0]), (0, w - full.shape[1])))
    return [mask & (full == i) for i in range(1, n + 1)]


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opts = {a.split('=')[0]: a.split('=')[1] for a in sys.argv[1:] if a.startswith('--') and '=' in a}
    src, out = Path(args[0]), Path(args[1])
    min_area = int(opts.get('--min-area', 20000))
    gap = int(opts.get('--gap', 14))
    out.mkdir(parents=True, exist_ok=True)
    rgba = key_image(Image.open(src))
    alpha = np.asarray(rgba.getchannel('A'))
    solid = alpha > 100
    blobs = [m for m in components(solid, gap) if m.sum() >= min_area]
    boxes = []
    for m in blobs:
        ys, xs = np.nonzero(m)
        boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, m))
    # row grouping: a figure whose vertical centre falls inside the previous row's span joins that row
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    rows: list[list] = []
    for b in boxes:
        cy = (b[1] + b[3]) / 2
        if rows and abs(cy - np.mean([(r[1] + r[3]) / 2 for r in rows[-1]])) < 0.45 * (b[3] - b[1]):
            rows[-1].append(b)
        else:
            rows.append([b])
    n = 0
    for row in rows:
        for x0, y0, x1, y1, m in sorted(row, key=lambda b: b[0]):
            n += 1
            keep = np.asarray(Image.fromarray((m * 255).astype('uint8')).resize(rgba.size)) > 0
            a = np.asarray(rgba).copy()
            # other figures' pixels inside this box are removed (alpha 0), the figure's own soft edge stays
            near = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(__import__('PIL.ImageFilter', fromlist=['x']).MaxFilter(15))) > 0
            a[..., 3] = np.where(near, a[..., 3], 0)
            fig = Image.fromarray(a, 'RGBA').crop((x0, y0, x1, y1))
            fig.save(out / f'fig_{n:02d}.png')
            (out / f'fig_{n:02d}.json').write_text(json.dumps({'box': [x0, y0, x1, y1], 'feet': y1, 'source': src.name}))
            print(f'fig_{n:02d}: {x1 - x0}x{y1 - y0} at ({x0},{y0}) feet y={y1}')
    print(f'{n} figures')


if __name__ == '__main__':
    main()
