#!/usr/bin/env python3
"""Draw stage backdrops (self-made, flat Kenney-like style) as parallax layers.

Every shape is drawn here with Pillow at 2x and downsampled, so the art is original and needs no licence beyond our own.
Output per stage:
    assets/stages/<id>/<layer>.png
    data/backdrops/<id>.json     layer list read by client/src/render/backdrop.ts (validated in client/test/backdrop.test.ts)
    python3 tools/build_stages.py [stage-id ...]     (needs Pillow; no id = every stage)
    python3 tools/stage_preview.py <stage-id>        in-game camera preview PNGs

Coordinates: world px. A layer's `y` is where its bottom edge sits, `scroll` its parallax factor (1 = moves with the
fighters, 0 = fixed to the screen). The fighting floor spans x 0..width and screen y horizonY..horizonY+depth.
"""
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SS = 2  # supersampling


def rgb(c: int) -> tuple:
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255)


def mix(a: int, b: int, t: float) -> tuple:
    ra, rb = rgb(a), rgb(b)
    return tuple(round(ra[i] + (rb[i] - ra[i]) * t) for i in range(3))


def shade(c: int, k: float) -> tuple:
    return tuple(max(0, min(255, round(v * k))) for v in rgb(c))


class Canvas:
    """RGBA canvas in final px; draws at SS x and downsamples on save."""

    def __init__(self, w: int, h: int):
        self.w, self.h = w, h
        self.img = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def s(self, pts):
        return [(x * SS, y * SS) for x, y in pts]

    def poly(self, pts, fill, outline=None, width=0):
        self.d.polygon(self.s(pts), fill=fill, outline=outline, width=width * SS)

    def rect(self, x0, y0, x1, y1, fill, r=0, outline=None, width=0):
        box = [x0 * SS, y0 * SS, x1 * SS, y1 * SS]
        if r:
            self.d.rounded_rectangle(box, r * SS, fill=fill, outline=outline, width=width * SS)
        else:
            self.d.rectangle(box, fill=fill, outline=outline, width=width * SS)

    def ellipse(self, x0, y0, x1, y1, fill, outline=None, width=0):
        self.d.ellipse([x0 * SS, y0 * SS, x1 * SS, y1 * SS], fill=fill, outline=outline, width=width * SS)

    def line(self, pts, fill, width):
        self.d.line(self.s(pts), fill=fill, width=max(1, round(width * SS)), joint='curve')

    def save(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        img = self.img.resize((self.w, self.h), Image.LANCZOS)
        if min(self.w, self.h) >= 64:  # 256-colour palette for art (files ~4x smaller); gradient strips (skies) stay full colour
            img = img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        img.save(path, optimize=True)


# ---------------------------------------------------------------------------------------------------------------------
# Training Yard: a walled practice courtyard in late afternoon. Hills and mountains behind, a palisade with dummies.

PAL = {
    'sky_top': 0x5f9fd6, 'sky_low': 0xf4dfb8, 'sun': 0xfff1c9, 'cloud': 0xffffff,
    'mtn': 0x8ea6c8, 'mtn_shadow': 0x7a90b4, 'snow': 0xeef3fa,
    'hill': 0x7fae5a, 'hill_dark': 0x6a9a4a, 'tree': 0x4f8a3c, 'tree_dark': 0x3f7330, 'trunk': 0x6b4a2e,
    'roof': 0xb3523a, 'wall': 0xf0e2c4,
    'wood': 0xa0703f, 'wood_dark': 0x7a5230, 'wood_light': 0xc08a52, 'straw': 0xe0c070, 'rope': 0xd9c79a,
    'stone': 0xb9b2a4, 'stone_dark': 0x958d7f, 'cloth_a': 0xc94f3d, 'cloth_b': 0x3d6fc9,
    'grass': 0x6f9a4e, 'grass_dark': 0x5c8540, 'flag': 0xd9cdb4, 'flag_dark': 0xbfb294, 'grout': 0x8c8270,
}


def sky(stage, out):
    c = Canvas(8, 1200)
    for y in range(1200):
        t = min(1.0, max(0.0, (y - 300) / 860))
        c.rect(0, y, 8, y + 1, mix(PAL['sky_top'], PAL['sky_low'], t ** 1.6))
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1200, 'stretch': True}


def sun_and_clouds(stage, out, rng):
    w, h = 1800, 260
    c = Canvas(w, h)
    # sun with a soft halo
    halo = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    sx, sy = 1250, 120
    for r, a in ((110, 40), (80, 60), (60, 90)):
        hd.ellipse([(sx - r) * SS, (sy - r) * SS, (sx + r) * SS, (sy + r) * SS], fill=rgb(PAL['sun']) + (a,))
    c.img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(14 * SS)))
    c.ellipse(sx - 42, sy - 42, sx + 42, sy + 42, rgb(PAL['sun']) + (255,))
    for _ in range(7):
        cx, cy = rng.uniform(60, w - 160), rng.uniform(40, 200)
        k = rng.uniform(0.7, 1.3)
        for dx, dy, r in ((0, 0, 34), (40, -14, 42), (84, 0, 32), (30, 12, 30), (64, 12, 30)):
            c.ellipse(cx + dx * k - r * k, cy + dy * k - r * k * 0.8, cx + dx * k + r * k, cy + dy * k + r * k * 0.8,
                      rgb(PAL['cloud']) + (235,))
        c.rect(cx - 30 * k, cy + 4 * k, cx + 112 * k, cy + 20 * k, rgb(PAL['cloud']) + (235,), r=8)
    c.save(out / 'clouds.png')
    return {'image': 'clouds', 'scroll': 0.05, 'y': stage['horizonY'] - 70, 'repeat': True}


def mountains(stage, out, rng):
    w, h = 1600, 240
    c = Canvas(w, h)
    peaks = [(0, 150), (180, 40), (330, 120), (520, 20), (700, 130), (860, 60), (1040, 140), (1220, 30), (1400, 110), (1600, 150)]
    for i in range(len(peaks) - 1):
        (x0, y0), (x1, y1) = peaks[i], peaks[i + 1]
        top = (x0, y0) if y0 < y1 else (x1, y1)
        c.poly([(x0, y0), (x1, y1), (x1, h), (x0, h)], rgb(PAL['mtn']))
        # shaded right face of each peak
        if y0 < y1:
            c.poly([(x0, y0), (x1, y1), (x1, h), (x0 + (x1 - x0) * 0.35, h)], rgb(PAL['mtn_shadow']))
        if top[1] < 70:  # snow cap
            tx, ty = top
            c.poly([(tx - 46, ty + 44), (tx, ty), (tx + 46, ty + 44), (tx + 22, ty + 34), (tx, ty + 46), (tx - 20, ty + 34)], rgb(PAL['snow']))
    c.poly([(0, h - 40), (w, h - 40), (w, h), (0, h)], mix(PAL['mtn'], PAL['sky_low'], 0.45))  # haze at the base
    c.save(out / 'mountains.png')
    return {'image': 'mountains', 'scroll': 0.15, 'y': stage['horizonY'] - 6, 'repeat': True}


def tree(c, x, base, size, rng):
    c.rect(x - size * 0.08, base - size * 0.5, x + size * 0.08, base, rgb(PAL['trunk']))
    for dx, dy, r in ((0, -0.95, 0.42), (-0.28, -0.7, 0.34), (0.28, -0.7, 0.34)):
        col = PAL['tree'] if rng.random() < 0.6 else PAL['tree_dark']
        c.ellipse(x + (dx - r) * size, base + (dy - r) * size, x + (dx + r) * size, base + (dy + r) * size, rgb(col))


def house(c, x, base, w, h):
    c.rect(x, base - h, x + w, base, rgb(PAL['wall']))
    c.poly([(x - 8, base - h), (x + w / 2, base - h - h * 0.7), (x + w + 8, base - h)], rgb(PAL['roof']))
    c.rect(x + w * 0.4, base - h * 0.55, x + w * 0.6, base, shade(PAL['wood'], 0.9))


def hills(stage, out, rng):
    w, h = 1400, 200
    c = Canvas(w, h)
    pts = [(x, 90 + 26 * math.sin(x / 140) + 14 * math.sin(x / 53 + 1)) for x in range(0, w + 1, 10)]
    c.poly(pts + [(w, h), (0, h)], rgb(PAL['hill_dark']))
    pts2 = [(x, 130 + 20 * math.sin(x / 110 + 2) + 10 * math.sin(x / 41)) for x in range(0, w + 1, 10)]
    for x in range(40, w - 40, 70):
        if rng.random() < 0.55:
            tree(c, x + rng.uniform(-20, 20), 96 + 26 * math.sin(x / 140) + 20, rng.uniform(40, 62), rng)
    for x in (260, 330, 900):
        house(c, x, 140 + 12 * math.sin(x / 110 + 2), 54, 34)
    c.poly(pts2 + [(w, h), (0, h)], rgb(PAL['hill']))
    for x in range(20, w, 90):
        if rng.random() < 0.5:
            tree(c, x + rng.uniform(-25, 25), 150 + 20 * math.sin(x / 110 + 2), rng.uniform(46, 70), rng)
    c.save(out / 'hills.png')
    return {'image': 'hills', 'scroll': 0.4, 'y': stage['horizonY'] + 2, 'repeat': True}


def dummy(c, x, base):
    """Straw training dummy on a post, with a crossbar arm."""
    c.rect(x - 5, base - 150, x + 5, base, rgb(PAL['wood_dark']))
    c.rect(x - 46, base - 118, x + 46, base - 108, rgb(PAL['wood']), r=4)
    c.ellipse(x - 26, base - 120, x + 26, base - 50, rgb(PAL['straw']), outline=shade(PAL['straw'], 0.75), width=2)
    for yy in (-100, -72):
        c.line([(x - 24, base + yy), (x + 24, base + yy)], rgb(PAL['rope']), 4)
    c.ellipse(x - 17, base - 156, x + 17, base - 120, rgb(PAL['straw']), outline=shade(PAL['straw'], 0.75), width=2)
    c.line([(x - 15, base - 140), (x + 15, base - 140)], rgb(PAL['cloth_a']), 5)  # headband


def rack(c, x, base):
    """Weapon rack with practice staffs."""
    for dx in (0, 90):
        c.rect(x + dx - 5, base - 96, x + dx + 5, base, rgb(PAL['wood_dark']))
    for yy in (-88, -40):
        c.rect(x - 8, base + yy - 5, x + 98, base + yy + 5, rgb(PAL['wood']), r=3)
    for i, dx in enumerate(range(10, 90, 16)):
        c.line([(x + dx, base - 2), (x + dx + 10, base - 118)], shade(PAL['wood_light'], 1 - 0.06 * (i % 2)), 6)


def banner(c, x, base, col):
    c.rect(x - 4, base - 190, x + 4, base, rgb(PAL['wood_dark']))
    c.rect(x - 2, base - 196, x + 2, base - 190, rgb(PAL['straw']))
    c.poly([(x + 4, base - 182), (x + 58, base - 182), (x + 58, base - 104), (x + 31, base - 118), (x + 4, base - 104)], rgb(col))
    c.ellipse(x + 20, base - 166, x + 42, base - 144, rgb(PAL['wall']))


def lantern(c, x, base):
    s = rgb(PAL['stone'])
    sd = rgb(PAL['stone_dark'])
    c.rect(x - 20, base - 14, x + 20, base, sd, r=3)
    c.rect(x - 8, base - 60, x + 8, base - 14, s)
    c.rect(x - 22, base - 66, x + 22, base - 58, sd, r=2)
    c.rect(x - 15, base - 92, x + 15, base - 66, s, r=3)
    c.rect(x - 7, base - 86, x + 7, base - 72, (255, 214, 120))
    c.poly([(x - 28, base - 92), (x, base - 112), (x + 28, base - 92)], sd)


def gate(c, x, base):
    """Simple wooden gateway in the palisade (two posts, two beams)."""
    wd, wl = rgb(PAL['wood_dark']), rgb(PAL['wood'])
    for dx in (-80, 80):
        c.rect(x + dx - 9, base - 200, x + dx + 9, base, wd)
    c.rect(x - 112, base - 206, x + 112, base - 190, wl, r=4)
    c.rect(x - 96, base - 174, x + 96, base - 164, wl, r=3)
    c.rect(x - 22, base - 190, x + 22, base - 174, rgb(PAL['wall']))


def palisade(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 230
    c = Canvas(w, h)
    base = h
    # palisade wall: pointed logs
    x = 0
    while x < w:
        lw = rng.uniform(22, 30)
        top = base - rng.uniform(118, 132)
        col = PAL['wood'] if rng.random() < 0.7 else PAL['wood_light']
        c.poly([(x, base), (x, top + 12), (x + lw / 2, top), (x + lw, top + 12), (x + lw, base)], rgb(col))
        c.line([(x + lw, base), (x + lw, top + 12)], rgb(PAL['wood_dark']), 2)
        x += lw
    for yy in (-96, -40):
        c.rect(0, base + yy - 6, w, base + yy + 6, rgb(PAL['wood_dark']))
    c.rect(0, base - 14, w, base, shade(PAL['grass_dark'], 0.9))  # grass at the wall foot
    mid = pad + stage['width'] / 2
    gate(c, mid, base)
    for gx in (mid - 520, mid + 520):
        dummy(c, gx, base)
    dummy(c, mid - 330, base)
    rack(c, mid + 300, base)
    banner(c, mid - 190, base, PAL['cloth_a'])
    banner(c, mid + 170, base, PAL['cloth_b'])
    for lx in (mid - 720, mid + 720, pad - 40, pad + stage['width'] + 40):
        lantern(c, lx, base)
    c.save(out / 'palisade.png')
    return {'image': 'palisade', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    c = Canvas(w, h)
    c.rect(0, 0, w, h, rgb(PAL['grass']))
    for _ in range(900):  # grass speckle
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        c.line([(x, y), (x + rng.uniform(-2, 2), y - rng.uniform(4, 8))], rgb(PAL['grass_dark']), 2)
    # flagstone floor over the fighting area, rows get taller toward the front (cheap depth cue)
    x0, x1 = pad - 30, pad + stage['width'] + 30
    c.rect(x0 - 6, 0, x1 + 6, stage['depth'] + 10, rgb(PAL['grout']), r=6)
    rows, y = [], 0.0
    hrow = 30.0
    while y < stage['depth'] + 4:
        rows.append((y, min(stage['depth'] + 4, y + hrow)))
        y += hrow
        hrow *= 1.08
    for i, (ya, yb) in enumerate(rows):
        x = x0 + (i % 2) * rng.uniform(20, 50)
        c.rect(x0, ya, x + 2, yb, rgb(PAL['flag']))
        while x < x1:
            fw = rng.uniform(70, 130) * (1 + i * 0.05)
            col = mix(PAL['flag'], PAL['flag_dark'], rng.uniform(0, 0.5))
            if min(x + fw, x1) - x > 10 and yb - ya > 8:
                c.rect(x + 2, ya + 2, min(x + fw, x1) - 2, yb - 2, col, r=4)
            x += fw
    # painted sparring ring in the middle
    cx, cy = pad + stage['width'] / 2, stage['depth'] / 2
    c.ellipse(cx - 330, cy - 78, cx + 330, cy + 78, None, outline=(255, 250, 235, 150), width=5)
    c.ellipse(cx - 60, cy - 14, cx + 60, cy + 14, None, outline=(255, 250, 235, 120), width=4)
    # shade under the wall
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([0, 0, w * SS, 26 * SS], fill=(40, 30, 20, 70))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    # tufts along the front edge of the floor
    for _ in range(160):
        x = rng.uniform(0, w)
        yb = stage['depth'] + rng.uniform(12, 60)
        for k in (-4, 0, 4):
            c.line([(x, yb), (x + k * 1.6, yb - rng.uniform(8, 14))], rgb(PAL['grass_dark']), 2.4)
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def training_yard(stage, out, rng):
    layers = [sky(stage, out), sun_and_clouds(stage, out, rng), mountains(stage, out, rng), hills(stage, out, rng),
              palisade(stage, out, rng), ground(stage, out, rng)]
    return PAL['grass'], layers


def builders() -> dict:
    """Stage id -> build(stage, out, rng) returning (fill colour, layer list). Training Yard lives here; every other
    stage is a module tools/stages/<id_with_underscores>.py that exposes `build`."""
    import importlib
    import sys
    sys.path.insert(0, str(ROOT / 'tools'))
    found = {'training-yard': training_yard}
    for f in sorted((ROOT / 'tools' / 'stages').glob('*.py')):
        if f.stem.startswith('_'):
            continue
        found[f.stem.replace('_', '-')] = importlib.import_module(f'stages.{f.stem}').build
    return found


def build(stage_id: str, seed: int = 7):
    import sys
    sys.path.insert(0, str(ROOT / 'tools'))
    stage = json.loads((ROOT / 'data' / 'stages' / f'{stage_id}.json').read_text())
    out = ROOT / 'assets' / 'stages' / stage_id
    fill, layers = builders()[stage_id](stage, out, random.Random(seed))
    data = {'id': stage_id, 'fill': fill, 'layers': layers}
    path = ROOT / 'data' / 'backdrops' / f'{stage_id}.json'
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n')
    # stage-select thumbnail: the in-game wide view, small
    from stage_preview import render
    view = render(stage, data, [80, stage['width'] - 80], guides=False).convert('RGB')
    view.resize((240, 135), Image.LANCZOS).save(out / 'thumb.jpg', quality=85)
    print(f'built {stage_id}: {len(layers)} layers')


if __name__ == '__main__':
    import sys
    for sid in (sys.argv[1:] or list(builders())):
        build(sid)
