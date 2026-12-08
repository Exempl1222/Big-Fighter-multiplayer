"""Steady a looping frame cycle (walk, run, glide) so it does not jitter: used by build_frames.py and build_frames_pyra.py.

Gemini draws every figure of a cycle a little differently, and each frame's anchor was found on its own, so the head
jumped sideways by up to 16 game px and the height wandered by 8 percent between frames. Here, for the frames of one cycle:
- `scale_norm`: each frame is resized so its height matches the cycle's median height (frames keep their pose, lose the wobble);
- the anchor x moves so the head sits at the same offset from it in every frame (the median offset), so the head holds still
  and the legs do the walking. Only metadata moves for this step; the images are untouched.
"""
from __future__ import annotations

import statistics
from pathlib import Path

import numpy as np
from PIL import Image


def _head_x(im: Image.Image) -> float:
    a = np.asarray(im.getchannel('A')) > 128
    ys, xs = np.nonzero(a)
    top, bot = ys.min(), ys.max()
    sel = ys < top + 0.12 * (bot - top)
    return float(xs[sel].mean())


def head_size(im: Image.Image, thresh: int) -> float:
    """Size proxy for the head: sqrt of the area of the biggest dark blob (the hair) in the figure's top quarter. Rotation-proof."""
    from slice_sheet import components

    a = np.asarray(im.convert('RGBA')).astype(int)
    solid = a[..., 3] > 200
    ys, _ = np.nonzero(solid)
    top, bot = ys.min(), ys.max()
    dark = solid & (a[..., :3].max(axis=2) < thresh)
    dark[int(top + 0.25 * (bot - top)):] = False
    blobs = components(dark, 0)
    return float(max(b.sum() for b in blobs)) ** 0.5 if blobs else 0.0


def rescale(out: Path, frames: dict[str, dict], name: str, s: float) -> None:
    f = frames[name]
    im = Image.open(out / f"{f['image']}.png")
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    f['anchor'] = [round(f['anchor'][0] * s, 1), min(round(f['anchor'][1] * s, 1), float(im.height))]
    f['size'] = [im.width, im.height]
    if 'grip' in f:
        f['grip'] = [round(f['grip'][0] * s, 1), round(f['grip'][1] * s, 1), f['grip'][2]]
    im.save(out / f"{f['image']}.png")


def match_heads(out: Path, frames: dict[str, dict], ref: str, thresh: int, cycles: list[list[str]],
                skip: tuple[str, ...] = ('tuck', 'lying'), tol: float = 0.03, lo: float = 0.7, hi: float = 1.3) -> dict[str, float]:
    """Resize every frame so its head matches the reference frame's (a sprite change must not make her grow or shrink).
    Frames of one cycle share one factor (their median). Skipped: tumbles and lying (hair hidden). Returns the factors applied."""
    sizes = {n: head_size(Image.open(out / f"{f['image']}.png"), thresh) for n, f in frames.items()}
    fac = {n: (sizes[ref] / v if v else 1.0) for n, v in sizes.items()}
    for cyc in cycles:
        m = statistics.median(fac[n] for n in cyc)
        for n in cyc:
            fac[n] = m
    done: dict[str, float] = {}
    for n, k in fac.items():
        if n.startswith(skip) or abs(k - 1) <= tol:
            continue
        k = min(hi, max(lo, k))
        rescale(out, frames, n, k)
        done[n] = round(k, 3)
    return done


def stabilise(out: Path, frames: dict[str, dict], names: list[str], scale_norm: bool) -> None:
    ims = {n: Image.open(out / f"{frames[n]['image']}.png") for n in names}
    if scale_norm:
        def height(im: Image.Image) -> float:
            rows = np.nonzero(np.asarray(im.getchannel('A')) > 128)[0]
            return float(rows.max() - rows.min())

        heights = {n: height(ims[n]) for n in names}
        med = statistics.median(heights.values())
        for n in names:
            s = med / heights[n]
            if abs(s - 1) < 0.005:
                continue
            im = ims[n].resize((max(1, round(ims[n].width * s)), max(1, round(ims[n].height * s))), Image.LANCZOS)
            f = frames[n]
            f['anchor'] = [round(f['anchor'][0] * s, 1), min(round(f['anchor'][1] * s, 1), float(im.height))]
            f['size'] = [im.width, im.height]
            if 'grip' in f:
                f['grip'] = [round(f['grip'][0] * s, 1), round(f['grip'][1] * s, 1), f['grip'][2]]
            im.save(out / f"{f['image']}.png")
            ims[n] = im
    offs = {n: _head_x(ims[n]) - frames[n]['anchor'][0] for n in names}
    target = statistics.median(offs.values())
    for n in names:
        frames[n]['anchor'][0] = round(frames[n]['anchor'][0] + offs[n] - target, 1)
    # the anchor may now lie outside the picture: pad with transparent pixels so it stays inside (the validator checks this)
    for n in names:
        f = frames[n]
        w, h = f['size']
        ax = f['anchor'][0]
        left = max(0, int(np.ceil(-ax)))
        right = max(0, int(np.ceil(ax - w)))
        if not left and not right:
            continue
        im = Image.open(out / f"{f['image']}.png")
        canvas = Image.new('RGBA', (w + left + right, h), (0, 0, 0, 0))
        canvas.paste(im, (left, 0))
        canvas.save(out / f"{f['image']}.png")
        f['size'] = [w + left + right, h]
        f['anchor'][0] = round(ax + left, 1)
        if 'grip' in f:
            f['grip'][0] = round(f['grip'][0] + left, 1)
