"""Offline: build a fighter's walk and run from one drawn figure by cutting it into parts and animating them (no image model).

Gemini kept drawing the second half of a cycle as a copy of the first, or redrawing it in another style and size (docs/art/BRAKKA-PATCHES.md).
Here one figure is cut into torso (head, chest and kilt), one arm (upper arm, forearm + fist) and one leg (thigh, shin + foot). The far arm
and far leg are darker copies drawn behind the body, so the halves mirror by construction and every frame shares one style and size.
Angles follow tools/locomotion.py: walk and run as contact / down / passing (walk) and contact / down / push-off / flight (run), arms
counter-swinging, the stance foot planted on the ground line (so the bob comes from the knees, not a code hop).

python3 tools/rig_locomotion.py <fighter> [--preview out.png]
  writes assets/vendor/gemini-<fighter>/rig-locomotion.png: walk row (6) and run row (8), sliced by the fighter's frame builder.

A fighter needs a RIGS entry: the source sheet and figure, part outlines and joint points (source px, measured on a grid overlay).
Cut from a figure in the pack's main style (the one its idle and attacks use), or the walk and run read as another character.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pyra_slice  # noqa: E402

RIGS = {
    'brakka': {
        'sheet': 'patch-locomotion-plated', 'figure': 1,   # walk contact, plated style (matches Sheet A): both arms clear, near leg whole
        'arm': [(45, 62), (105, 62), (120, 80), (122, 120), (110, 148), (82, 165), (80, 205), (72, 235), (77, 262), (70, 285), (58, 300), (0, 300), (0, 150), (25, 100)],   # hugs the fist: the kilt's dark edge stays
        'far_arm': [(200, 135), (232, 150), (262, 195), (290, 230), (290, 282), (235, 282), (215, 240), (190, 215), (188, 190), (200, 160)],
        'leg': [(140, 284), (195, 282), (208, 305), (208, 345), (205, 370), (220, 392), (268, 398), (272, 418), (255, 432), (170, 432),
                (160, 395), (150, 345), (143, 315)],
        'shoulder': (80, 95), 'elbow': (32, 175), 'fist': (38, 262),
        'hip': (172, 280), 'knee': (186, 328), 'ankle': (190, 400),
        'back': [(55, 66), (105, 55), (122, 62), (122, 210), (90, 210), (75, 150)],   # torso hidden behind the near arm: filled in
        'far_shoulder': (140, 113), 'far_hip': (142, 280),
        'kilt_top': 215,           # below this only kilt stays on the torso, so its hem is the drawn edge, not a straight cut
        'kilt_y': 292,             # below this the near leg leaves the torso layer
        'lean_pivot': (150, 295),  # run lean turns the torso about the hips
    },
}
DARK = 0.70        # far limbs: shade multiplier
OUTLINE = 3        # ink width (source px) on edges the cut made
FORE_MAX = 80      # forearm: most it turns forward from straight down, degrees
JOINT = 30         # joint disc radius (source px) at the shoulder; elbow and knee 0.8x


def _poly_mask(size, pts) -> np.ndarray:
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return np.array(m) > 0


def _grow(m: np.ndarray, r: int) -> np.ndarray:
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def _keep(m: np.ndarray, seed) -> np.ndarray:
    """The connected piece of mask m that holds seed (x, y): drops specks and stubs a cut leaves behind."""
    x, y = int(seed[0]), int(seed[1])
    ys, xs = np.nonzero(m)
    if not len(xs):
        return m
    if not m[y, x]:                                  # nearest mask pixel to the seed
        i = int(np.argmin((xs - x) ** 2 + (ys - y) ** 2))
        x, y = xs[i], ys[i]
    out = np.zeros_like(m)
    out[y, x] = True
    while True:
        nxt = _grow(out, 1) & m
        if (nxt == out).all():
            return out
        out = nxt


def _fill_holes(m: np.ndarray) -> np.ndarray:
    """m with every hole it encloses filled: flood the outside from the border, keep everything else."""
    im = Image.new('L', (m.shape[1] + 2, m.shape[0] + 2), 0)
    im.paste(Image.fromarray((m * 255).astype(np.uint8)), (1, 1))
    ImageDraw.floodfill(im, (0, 0), 128)
    return (np.array(im)[1:-1, 1:-1] != 128)


def _angle(a, b) -> float:
    """Angle of the segment a->b from straight down, degrees; positive = toward the front (right)."""
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))


def cut(fid: str):
    r = RIGS[fid]
    pyra_slice.VENDOR = ROOT / 'assets' / 'vendor' / f'gemini-{fid}'
    src = pyra_slice.slice_sheet(r['sheet'])[r['figure'] - 1].img.convert('RGBA')
    a = np.array(src)
    alpha = a[..., 3] > 40
    H, W = alpha.shape
    # a jpg sheet leaves key-coloured specks and pin holes inside the figure: fill them from their neighbours
    pink = (a[..., 0].astype(int) - a[..., 1] > 60) & (a[..., 2].astype(int) - a[..., 1] > 60)
    solid = _grow(~_grow(~alpha, 3), 3)                  # closing: the figure with its pin holes shut
    bad = solid & (pink | ~alpha)
    alpha = alpha | solid
    a[..., 3] = np.where(alpha, 255, 0)
    good = alpha & ~bad
    while bad.any():
        acc = np.zeros(a.shape[:2] + (3,)); n = np.zeros(a.shape[:2])
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                g = np.roll(np.roll(good, dy, 0), dx, 1)
                acc += np.roll(np.roll(a[..., :3], dy, 0), dx, 1) * g[..., None]; n += g
        fix = bad & (n > 0)
        if not fix.any():
            break
        a[fix, :3] = (acc[fix] / n[fix, None]).astype(np.uint8)
        good |= fix; bad &= ~fix
    rgb = a[..., :3].astype(int)
    rb = rgb[..., 0] - rgb[..., 2]
    brown = (rb > 0.33 * rgb[..., 0]) & (rb > 20) & alpha   # kilt: red well over blue for its brightness (warm stone is not)
    brown &= _grow(~_grow(~brown, 2), 2)            # opening: warm specks on the stone are not kilt
    arm = _poly_mask((W, H), r['arm']) & alpha
    far = _poly_mask((W, H), r['far_arm']) & alpha
    leg = _poly_mask((W, H), r['leg']) & alpha & ~brown
    ys = np.arange(H)[:, None]
    kilt = brown | (_grow(brown, 5) & alpha & (rgb.sum(-1) < 200))      # cloth and its outline
    xs = np.arange(W)[None, :]

    def disc(c, rad):  # a joint drawn as a disc about its pivot looks the same at any angle, so a turned limb shows no cut edge
        return (xs - c[0]) ** 2 + (ys - c[1]) ** 2 < rad ** 2
    sh, el_, kn = disc(r['shoulder'], JOINT), disc(r['elbow'], JOINT * 0.8), disc(r['knee'], JOINT * 1.1)
    above = ys < r['shoulder'][1]
    torso = alpha & ~(arm & ~above & ~sh) & ~far & ((ys < r.get('kilt_top', r['kilt_y'])) | kilt)
    torso &= ~(leg & (ys >= r['kilt_y']))

    arm &= ~kilt                                     # the kilt edge behind the near fist stays on the body
    torso |= alpha & kilt & ~leg
    # fill the back the near arm covered with plain stone (median body colour, darker toward the back edge), inked at its edge
    orig = a.copy()                                  # limbs keep the drawing; only the torso gets the back fill
    stone = alpha & ~brown & (rgb.sum(-1) > 250)
    base = np.median(rgb[stone], axis=0)
    back = _poly_mask((W, H), r['back']) & ~torso & alpha   # inside the drawn silhouette only
    bx = np.nonzero(back.any(0))[0]
    if len(bx):
        x0, x1 = bx.min(), bx.max()
        shade = 0.72 + 0.18 * (xs - x0) / max(1, x1 - x0)      # 0.72 at the back edge to 0.90 next to the chest
        # rock texture copied from the chest beside the strip (shifted back by the strip's width), shaded as the side turns away
        dx = int(x1 - x0) + 6
        src_rgb = np.roll(a[..., :3], -dx, 1).astype(float)
        src_ok = np.roll(alpha & ~arm & ~brown, -dx, 1)
        tex = np.where(src_ok[..., None], src_rgb, base[None, None, :])
        fill = np.clip(tex * shade[..., None], 0, 255)
        a[back, :3] = fill[back]
        a[back, 3] = 255
        torso |= back
    alpha = alpha | torso
    torso &= _grow(~_grow(~torso, 2), 2)            # opening: drop the thin slivers the cuts leave (far shoulder, kilt hem)
    torso = _keep(torso, (r['shoulder'][0] + 70, r['shoulder'][1]))
    arm &= _grow(~_grow(~arm, 2), 2)                # opening: drop the slivers a polygon edge catches (kilt hem by the fist)
    leg &= _grow(~_grow(~leg, 2), 2)
    arm = _keep(arm, r['elbow'])
    leg = _keep(leg, r['knee'])

    ink = np.median(rgb[alpha & (rgb.sum(-1) < 90)], axis=0) if (alpha & (rgb.sum(-1) < 90)).any() else np.array([30, 26, 24])

    def layer(m, joints=None, art=None):
        """A part with hard edges, and the edges the cut made (where it touched the rest of the figure) inked like the drawn outline,
        so a turned part looks drawn, not sliced. Joint discs stay un-inked: they sit over the same art on the part underneath."""
        other = alpha & ~m
        other &= _grow(~_grow(~other, 2), 2)          # only real neighbours, not specks or 1-2 px gaps (toes, cracks)
        cut_edge = m & _grow(other, OUTLINE)
        if joints is not None:
            cut_edge &= ~joints
        m = _fill_holes(m)
        out = (a if art is None else art).copy()
        out[..., 3] = np.where(m, 255, 0)
        out[cut_edge, :3] = ink
        return out

    ey, ky = r['elbow'][1], r['knee'][1]
    parts = {
        'torso': layer(torso, _grow(_poly_mask((W, H), r['arm']), 8) | disc(r['far_shoulder'], JOINT * 1.6)),   # no ink where the arms join
        'upper': layer(arm & ((~above & (ys < ey)) | sh | el_), sh | el_, orig), 'fore': layer(arm & ((ys >= ey) | el_), el_, orig),
        'thigh': layer(leg & ((ys < ky - 12) | kn), kn, orig), 'shin': layer(leg & ((ys >= ky + 10) | kn), kn, orig),
    }
    # the thigh's top hides under the kilt in the drawing: stretch its top band up to the hip, so a swung thigh shows no flat end
    th = parts['thigh']
    rows = np.nonzero(th[..., 3].max(1) > 0)[0]
    top, hip_top = int(rows.min()), int(r['hip'][1]) - 14
    if hip_top < top:
        band = Image.fromarray(th[top:top + 18].astype(np.uint8), 'RGBA').resize((W, top + 18 - hip_top), Image.NEAREST)
        ext = np.array(band)
        hole = th[hip_top:top + 18, :, 3] == 0
        th[hip_top:top + 18][hole] = ext[hole]
    return src.size, parts, r


def _place(canvas: Image.Image, part: np.ndarray, pivot, angle: float, to, dark: bool = False) -> None:
    """Rotate a part about its pivot (source px) by angle (degrees, positive = toward the front) and paste the pivot at `to` on the canvas."""
    im = Image.fromarray(part.astype(np.uint8), 'RGBA')
    if dark:
        px = np.array(im).astype(float)
        px[..., :3] *= DARK
        im = Image.fromarray(px.astype(np.uint8), 'RGBA')
    big = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    big.paste(im, (int(round(to[0] - pivot[0])), int(round(to[1] - pivot[1]))))
    # PIL rotates anticlockwise for a positive angle: a limb hanging down then swings toward +x, the front
    canvas.alpha_composite(big.rotate(angle, center=to, resample=Image.BICUBIC))


def _rot(p, c, ang):
    """Point p turned about c by ang degrees the way PIL turns an image (anticlockwise on screen)."""
    t = math.radians(ang)
    dx, dy = p[0] - c[0], p[1] - c[1]
    return (c[0] + dx * math.cos(t) + dy * math.sin(t), c[1] - dx * math.sin(t) + dy * math.cos(t))


# poses: per figure, angles from straight down (+ = forward) for the near/far thigh and shin, near/far upper arm and forearm,
# torso lean, and lift (px, flight). Legs: contact, down, passing; arms counter-swing (the far arm leads when the near leg does).
WALK = [  # near thigh, near shin, far thigh, far shin, near upper arm, far upper arm
    (26, 22, -22, -34, -42, 38),     # 1 contact: near leg forward, near arm back
    (12, -4, -12, -45, -24, 20),     # 2 down: weight on the near leg
    (0, -2, 16, -34, 0, 0),          # 3 passing: far knee swings through
    (-22, -34, 26, 22, 38, -42),     # 4 contact, mirror of 1
    (-12, -45, 12, -4, 20, -24),     # 5 down, mirror of 2
    (16, -34, 0, -2, 0, 0),          # 6 passing, mirror of 3
]
RUN = [  # near thigh, near shin, far thigh, far shin, near upper arm, far upper arm, lift
    (38, 18, -32, -70, -42, 40, 0),    # 1 contact: near foot lands ahead, near arm back
    (10, -24, 12, -95, 0, 0, 0),       # 2 down: arms pass the sides
    (-40, -45, 55, -15, 40, -42, 6),   # 3 push-off: near leg straight behind, far knee high
    (-28, -80, 48, 5, 40, -42, 14),    # 4 flight
    (-32, -70, 38, 18, 40, -42, 0),    # 5 contact, mirror of 1
    (12, -95, 10, -24, 0, 0, 0),       # 6 down, mirror of 2
    (55, -15, -40, -45, -42, 40, 6),   # 7 push-off, mirror of 3
    (48, 5, -28, -80, -42, 40, 14),    # 8 flight, mirror of 4
]


def frame(size, parts, r, pose, run: bool):
    nt, ns, ft, fs, na, fa = pose[:6]
    lift = pose[6] if run else 0
    lean = -12 if run else 0                 # PIL angle: negative turns clockwise, tipping the top forward
    fore_bend = 75 if run else 18            # elbow: forearm swings forward of the upper arm
    W, H = size
    cw, ch = int(W * 1.6), H + 120
    ground = ch - 30
    rest_upper = _angle(r['shoulder'], r['elbow'])
    rest_fore = _angle(r['elbow'], r['fist'])
    rest_thigh = _angle(r['hip'], r['knee'])
    rest_shin = _angle(r['knee'], r['ankle'])
    hip_to = (cw / 2, 0.0)                   # hip x fixed; y solved so the lowest foot touches the ground

    def leg_pts(hip, thigh, shin):
        knee = (hip[0] + math.sin(math.radians(thigh)) * math.dist(r['hip'], r['knee']),
                hip[1] + math.cos(math.radians(thigh)) * math.dist(r['hip'], r['knee']))
        sole = r['ankle'][1] + 22 - r['knee'][1]          # knee to sole, along the shin
        foot = (knee[0] + math.sin(math.radians(shin)) * sole, knee[1] + math.cos(math.radians(shin)) * sole)
        return knee, foot
    offs = (r['far_hip'][0] - r['hip'][0], r['far_hip'][1] - r['hip'][1])
    feet = [leg_pts((0, 0), nt, ns)[1][1], leg_pts((offs[0], offs[1]), ft, fs)[1][1]]
    hip_y = ground - max(feet) - lift
    hip_to = (cw / 2, hip_y)
    c = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    t0 = (hip_to[0] - r['hip'][0], hip_to[1] - r['hip'][1])   # torso offset (source -> canvas)

    def tp(p):  # source point on the torso -> canvas, with the run lean about the hips
        q = (p[0] + t0[0], p[1] + t0[1])
        lp = (r['lean_pivot'][0] + t0[0], r['lean_pivot'][1] + t0[1])
        return _rot(q, lp, lean)

    def arm(shoulder_to, upper, dark):
        a1 = upper - rest_upper
        _place(c, parts['upper'], r['shoulder'], a1, shoulder_to, dark)
        el = _rot((shoulder_to[0] + r['elbow'][0] - r['shoulder'][0], shoulder_to[1] + r['elbow'][1] - r['shoulder'][1]), shoulder_to, a1)
        fore = min(upper + fore_bend, FORE_MAX)     # a swung fist stops at chest height, never across the face
        _place(c, parts['fore'], r['elbow'], fore - rest_fore, el, dark)

    def leg(hip, thigh, shin, dark):
        a1 = thigh - rest_thigh
        _place(c, parts['thigh'], r['hip'], a1, hip, dark)
        kn = _rot((hip[0] + r['knee'][0] - r['hip'][0], hip[1] + r['knee'][1] - r['hip'][1]), hip, a1)
        _place(c, parts['shin'], r['knee'], shin - rest_shin, kn, dark)

    # back to front: far arm, far leg, near leg, torso (kilt over the hips), near arm
    arm(tp(r['far_shoulder']), fa + (lean if run else 0) * -1, True)
    leg((hip_to[0] + offs[0], hip_to[1] + offs[1]), ft, fs, True)
    leg(hip_to, nt, ns, False)
    lp = (r['lean_pivot'][0] + t0[0], r['lean_pivot'][1] + t0[1])
    _place(c, parts['torso'], r['lean_pivot'], lean, lp)
    arm(tp(r['shoulder']), na + (lean if run else 0) * -1, False)
    return c, ground


def build(fid: str, preview: str | None = None) -> Path:
    size, parts, r = cut(fid)
    rows = [[frame(size, parts, r, p, False) for p in WALK], [frame(size, parts, r, p, True) for p in RUN]]
    cw, ch = rows[0][0][0].size
    gap = 40
    sheet = Image.new('RGB', (len(RUN) * (cw + gap) + gap, 2 * ch + 3 * gap), (255, 0, 255))
    d = ImageDraw.Draw(sheet)
    for ri, row in enumerate(rows):
        y0 = gap + ri * (ch + gap)
        for i, (im, ground) in enumerate(row):
            sheet.paste(im, (gap + i * (cw + gap), y0), im)
        d.line([(10, y0 + ground + 2), (sheet.width - 10, y0 + ground + 2)], fill=(0, 0, 0), width=2)
    out = ROOT / 'assets' / 'vendor' / f'gemini-{fid}' / 'rig-locomotion.png'   # lossless: a jpg leaves a magenta fringe on the key
    sheet.save(out)
    if preview:
        sheet.save(preview)
    return out


if __name__ == '__main__':
    args = sys.argv[1:]
    prev = args[args.index('--preview') + 1] if '--preview' in args else None
    print(build(args[0], prev))
