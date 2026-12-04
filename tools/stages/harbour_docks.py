"""Harbour Docks: bright morning at a harbour. Open sea with a headland, lighthouse and ships far off, warehouses and
brass clockwork cranes behind, a quay of crates and winches on the backwall, a wooden plank pier for the floor with sea
water all round it."""
import math

from PIL import Image, ImageDraw, ImageFilter

from build_stages import Canvas, rgb, mix, shade, SS

PAL = {
    'sky_top': 0x6fb4ea, 'sky_low': 0xdff2fb, 'sun': 0xfffbe0, 'cloud': 0xffffff,
    'sea_far': 0x7ec3ea, 'sea_near': 0x4a9fd8, 'water': 0x2f7fd0, 'water_light': 0xbfe6ff, 'water_deep': 0x2a6fbb,
    'head': 0x6f9a8c, 'head_dark': 0x5c8578, 'head_grass': 0x8cb575,
    'brass': 0xb5862e, 'brass_dark': 0x5e4a2a, 'brass_light': 0xd9ae52, 'iron': 0x4b525e, 'iron_light': 0x6c7482,
    'wall_a': 0xe9dcc0, 'wall_b': 0xc9d8de, 'wall_c': 0xd9b79a, 'roof_a': 0x9a4a3c, 'roof_b': 0x4e6d8a, 'win': 0x5b7388,
    'wood': 0x9c7448, 'wood_dark': 0x6e4f2e, 'wood_light': 0xb88c58, 'plank': 0xa27a4d, 'plank_b': 0x9a7248,
    'seam': 0x7d5a38, 'rope': 0xd9c79a, 'net': 0x8aa17a, 'sail': 0xfaf6ea, 'hull': 0x7a4a34, 'foam': 0xeaf8ff,
}


def sky(stage, out):
    c = Canvas(8, 1400)
    for y in range(1400):
        c.rect(0, y, 8, y + 1, mix(PAL['sky_top'], PAL['sky_low'], min(1.0, max(0.0, (y - 700) / 420)) ** 1.3))
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1400, 'stretch': True}


def far(stage, out, rng):
    """Clouds, open sea horizon, headland, lighthouse, ships, gulls. Tiles seamlessly at 1600 px."""
    w, h = 1600, 300
    c = Canvas(w, h)
    for _ in range(5):  # clouds, kept clear of the edges so the tile joins
        cx, cy = rng.uniform(80, w - 260), rng.uniform(20, 90)
        k = rng.uniform(0.7, 1.2)
        for dx, dy, r in ((0, 0, 30), (38, -12, 38), (80, 0, 28), (28, 10, 26), (60, 10, 26)):
            c.ellipse(cx + (dx - r) * k, cy + (dy - r * 0.8) * k, cx + (dx + r) * k, cy + (dy + r * 0.8) * k, rgb(PAL['cloud']) + (225,))
    hy = 175  # horizon line
    for y in range(hy, h):
        c.rect(0, y, w, y + 1, mix(PAL['sea_far'], PAL['sea_near'], (y - hy) / (h - hy)))
    # headland (self-contained inside the tile)
    hx = 1000
    pts = [(hx - 330, hy + 2), (hx - 250, hy - 22), (hx - 160, hy - 46), (hx - 70, hy - 58), (hx + 20, hy - 50), (hx + 120, hy - 30), (hx + 230, hy - 8), (hx + 300, hy + 2)]
    c.poly(pts + [(hx + 300, hy + 4), (hx - 330, hy + 4)], rgb(PAL['head']))
    c.poly([(hx - 70, hy - 58), (hx + 20, hy - 50), (hx + 120, hy - 30), (hx + 230, hy - 8), (hx + 300, hy + 2), (hx + 50, hy + 2)], rgb(PAL['head_dark']))
    c.poly([(hx - 250, hy - 22), (hx - 160, hy - 46), (hx - 70, hy - 58), (hx - 40, hy - 54), (hx - 150, hy - 36)], rgb(PAL['head_grass']))
    # lighthouse on the headland
    lx, lb = hx - 110, hy - 46
    c.poly([(lx - 12, lb), (lx - 7, lb - 62), (lx + 7, lb - 62), (lx + 12, lb)], rgb(PAL['wall_a']))
    c.poly([(lx - 10, lb - 20), (lx - 9, lb - 34), (lx + 9, lb - 34), (lx + 10, lb - 20)], rgb(PAL['roof_a']))
    c.rect(lx - 9, lb - 70, lx + 9, lb - 62, rgb(PAL['iron']))
    c.rect(lx - 6, lb - 82, lx + 6, lb - 70, rgb(PAL['sun']))
    c.poly([(lx - 10, lb - 82), (lx, lb - 94), (lx + 10, lb - 82)], rgb(PAL['roof_a']))
    # ships
    def ship(x, sc):
        by = hy + 6
        c.poly([(x - 34 * sc, by - 8 * sc), (x + 34 * sc, by - 8 * sc), (x + 24 * sc, by + 4 * sc), (x - 26 * sc, by + 4 * sc)], rgb(PAL['hull']))
        c.line([(x, by - 8 * sc), (x, by - 60 * sc)], rgb(PAL['wood_dark']), 2 * sc)
        c.poly([(x + 3 * sc, by - 12 * sc), (x + 3 * sc, by - 56 * sc), (x + 28 * sc, by - 14 * sc)], rgb(PAL['sail']))
        c.poly([(x - 3 * sc, by - 12 * sc), (x - 3 * sc, by - 46 * sc), (x - 22 * sc, by - 14 * sc)], mix(PAL['sail'], PAL['sea_far'], 0.25))
    ship(330, 1.0)
    ship(1380, 0.7)
    # sun glints on the sea
    for _ in range(60):
        x, y = rng.uniform(0, w), rng.uniform(hy + 8, h - 6)
        c.line([(x, y), (x + rng.uniform(8, 22), y)], rgb(PAL['water_light']) + (150,), 2)
    # gulls
    for gx, gy in ((560, 70), (610, 92), (700, 60), (1240, 80), (1290, 58)):
        c.line([(gx - 9, gy + 3), (gx - 4, gy - 3), (gx, gy + 1), (gx + 4, gy - 3), (gx + 9, gy + 3)], (250, 250, 252, 255), 2)
    c.save(out / 'far.png')
    return {'image': 'far', 'scroll': 0.08, 'y': stage['horizonY'] + 30, 'repeat': True}


def gear(c, x, y, r, col, teeth=10, hole=0.35, rot=0.0):
    pts = []
    for i in range(teeth * 2):
        a = rot + i * math.pi / teeth
        rr = r if i % 2 == 0 else r * 0.8
        pts.append((x + rr * math.cos(a), y + rr * math.sin(a)))
    c.poly(pts, rgb(col) if isinstance(col, int) else col)
    c.ellipse(x - r * hole, y - r * hole, x + r * hole, y + r * hole, rgb(PAL['brass_dark']))
    c.ellipse(x - r * hole * 0.4, y - r * hole * 0.4, x + r * hole * 0.4, y + r * hole * 0.4, rgb(PAL['brass_light']))


def chain(c, x, y0, y1, col=None):
    col = col or rgb(PAL['iron'])
    y = y0
    while y < y1:
        c.ellipse(x - 3, y, x + 3, y + 7, None, outline=col, width=2)
        y += 6


def crane(c, x, base, k=1.0):
    """Brass clockwork crane: lattice tower, jib with a hanging hook, big gears."""
    br, bd, bl = rgb(PAL['brass']), rgb(PAL['brass_dark']), rgb(PAL['brass_light'])
    c.poly([(x - 34 * k, base), (x - 14 * k, base - 200 * k), (x + 14 * k, base - 200 * k), (x + 34 * k, base)], br)
    c.poly([(x + 8 * k, base - 200 * k), (x + 14 * k, base - 200 * k), (x + 34 * k, base), (x + 14 * k, base)], bd)
    for i in range(1, 6):  # cross bracing
        yy = base - i * 33 * k
        wd = (34 - i * 3.3) * k
        c.line([(x - wd, yy), (x + wd, yy + 33 * k * 0.0)], bd, 3)
        c.line([(x - wd, yy), (x + wd - 4 * k, yy - 33 * k)], bd, 2)
    c.rect(x - 22 * k, base - 218 * k, x + 22 * k, base - 198 * k, bd, r=3)
    c.rect(x - 150 * k, base - 238 * k, x + 70 * k, base - 224 * k, br, r=3)  # jib
    c.line([(x - 14 * k, base - 218 * k), (x - 150 * k, base - 232 * k)], bd, 3)
    c.rect(x + 40 * k, base - 244 * k, x + 90 * k, base - 218 * k, bd, r=3)  # counterweight
    gear(c, x, base - 150 * k, 30 * k, PAL['brass_light'], 12)
    gear(c, x + 34 * k, base - 120 * k, 17 * k, PAL['brass'], 8, rot=0.2)
    gear(c, x, base - 228 * k, 11 * k, PAL['brass_light'], 8)
    chain(c, x - 124 * k, base - 224 * k, base - 120 * k)
    c.poly([(x - 132 * k, base - 120 * k), (x - 116 * k, base - 120 * k), (x - 114 * k, base - 104 * k), (x - 124 * k, base - 96 * k), (x - 134 * k, base - 104 * k)], rgb(PAL['iron']))


def warehouse(c, x, base, w, h, wall, roof, doors=2):
    c.rect(x, base - h, x + w, base, rgb(wall))
    c.rect(x + w * 0.8, base - h, x + w, base, shade(wall, 0.92))
    c.poly([(x - 6, base - h), (x + 10, base - h - 26), (x + w - 10, base - h - 26), (x + w + 6, base - h)], rgb(roof))
    for i in range(doors):
        dx = x + w * (i + 0.5) / doors
        c.rect(dx - 17, base - 46, dx + 17, base, shade(PAL['wood'], 0.9), r=2)
        c.line([(dx - 17, base - 46), (dx + 17, base)], shade(PAL['wood'], 0.7), 2)
        c.line([(dx + 17, base - 46), (dx - 17, base)], shade(PAL['wood'], 0.7), 2)
    for wx in range(int(x + 14), int(x + w - 20), 34):
        c.rect(wx, base - h + 12, wx + 14, base - h + 26, rgb(PAL['win']), r=2)


def mid(stage, out, rng):
    """Warehouses and cranes along the quay. Tiles at 1700 px, nothing crosses the tile edge."""
    w, h = 1700, 300
    c = Canvas(w, h)
    base = h
    c.rect(0, base - 8, w, base, mix(PAL['sea_near'], PAL['brass_dark'], 0.4))  # quay wall foot
    spec = [(20, 130, 90, PAL['wall_a'], PAL['roof_a'], 2), (180, 150, 70, PAL['wall_b'], PAL['roof_b'], 1),
            (900, 120, 100, PAL['wall_c'], PAL['roof_b'], 2), (1100, 100, 60, PAL['wall_a'], PAL['roof_b'], 1),
            (1400, 140, 80, PAL['wall_b'], PAL['roof_a'], 2), (1560, 100, 120, PAL['wall_c'], PAL['roof_a'], 1)]
    for x, wd, hh, wl, rf, dr in spec:
        warehouse(c, x, base, wd, hh, wl, rf, dr)
    crane(c, 420, base - 8, 1.0)
    crane(c, 760, base - 8, 0.8)
    crane(c, 1290, base - 8, 1.05)
    c.save(out / 'mid.png')
    return {'image': 'mid', 'scroll': 0.35, 'y': stage['horizonY'] + 2, 'repeat': True}


def crate(c, x, base, s, col):
    c.rect(x, base - s, x + s, base, rgb(col))
    c.rect(x, base - s, x + s, base, None, outline=shade(col, 0.7), width=2)
    c.rect(x + 3, base - s + 3, x + s - 3, base - 3, None, outline=shade(col, 0.85), width=2)
    c.line([(x + 3, base - s + 3), (x + s - 3, base - 3)], shade(col, 0.8), 2)
    c.line([(x + s - 3, base - s + 3), (x + 3, base - 3)], shade(col, 0.8), 2)


def barrel(c, x, base, s):
    wd, wl = rgb(PAL['wood']), rgb(PAL['wood_light'])
    c.ellipse(x - s * 0.5, base - s * 1.1, x + s * 0.5, base, wd)
    c.rect(x - s * 0.42, base - s * 0.95, x - s * 0.22, base - s * 0.1, wl, r=2)
    for yy in (0.3, 0.75):
        c.line([(x - s * 0.47, base - s * yy), (x + s * 0.47, base - s * yy)], rgb(PAL['iron']), 3)


def bollard(c, x, base):
    c.rect(x - 10, base - 28, x + 10, base, rgb(PAL['iron']), r=3)
    c.ellipse(x - 14, base - 40, x + 14, base - 24, rgb(PAL['iron_light']))


def coil(c, x, base):
    c.ellipse(x - 20, base - 16, x + 20, base, rgb(PAL['rope']))
    c.ellipse(x - 13, base - 12, x + 13, base - 4, rgb(PAL['wood_dark']))
    c.ellipse(x - 6, base - 10, x + 6, base - 6, rgb(PAL['rope']))


def netting(c, x, base, wd, ht):
    c.poly([(x, base - ht), (x + wd, base - ht + 6), (x + wd - 8, base), (x + 6, base)], rgb(PAL['net']) + (230,))
    for i in range(1, 7):
        c.line([(x + wd * i / 7, base - ht + 3), (x + wd * i / 7 - 4, base)], shade(PAL['net'], 0.7), 1.5)
    for j in range(1, 5):
        c.line([(x + 2, base - ht + ht * j / 5), (x + wd - 4, base - ht + ht * j / 5 + 4)], shade(PAL['net'], 0.7), 1.5)


def winch(c, x, base):
    c.rect(x - 38, base - 14, x + 38, base, rgb(PAL['brass_dark']), r=3)
    c.rect(x - 30, base - 60, x - 18, base - 14, rgb(PAL['brass']))
    c.rect(x + 18, base - 60, x + 30, base - 14, rgb(PAL['brass']))
    c.rect(x - 26, base - 48, x + 26, base - 28, rgb(PAL['rope']), r=8)
    gear(c, x + 34, base - 44, 20, PAL['brass_light'], 10)
    gear(c, x - 34, base - 44, 14, PAL['brass'], 8, rot=0.3)
    c.line([(x + 34, base - 44), (x + 58, base - 70)], rgb(PAL['iron']), 4)
    c.ellipse(x + 54, base - 76, x + 64, base - 66, rgb(PAL['brass_light']))


def backwall(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 170
    c = Canvas(w, h)
    base = h
    c.rect(0, base - 22, w, base, rgb(PAL['brass_dark']))          # quay wall
    c.rect(0, base - 22, w, base - 16, rgb(PAL['wood_dark']))
    for x in range(0, w, 70):
        c.line([(x, base - 16), (x, base)], shade(PAL['brass_dark'], 0.8), 2)
    prop_base = base - 18
    crate_cols = [PAL['wood'], PAL['wood_light'], 0xa5693f, 0x8a6a4a]
    x = 30
    while x < w - 80:
        r = rng.random()
        if r < 0.28:
            s = rng.uniform(40, 62)
            col = rng.choice(crate_cols)
            crate(c, x, prop_base, s, col)
            if rng.random() < 0.6:
                s2 = s * 0.7
                crate(c, x + (s - s2) / 2, prop_base - s, s2, rng.choice(crate_cols))
            x += s + rng.uniform(20, 60)
        elif r < 0.5:
            s = rng.uniform(36, 48)
            barrel(c, x + s / 2, prop_base, s)
            if rng.random() < 0.5:
                barrel(c, x + s * 1.5, prop_base, s)
                x += s
            x += s + rng.uniform(20, 50)
        elif r < 0.62:
            netting(c, x, prop_base, rng.uniform(60, 90), rng.uniform(40, 60))
            x += 100
        elif r < 0.74:
            coil(c, x + 20, prop_base)
            x += 60
        elif r < 0.84:
            bollard(c, x + 10, prop_base)
            x += 50
        else:
            x += rng.uniform(60, 140)
    mid_x = pad + stage['width'] / 2
    for wx in (pad + 300, mid_x, pad + stage['width'] - 300):
        winch(c, wx, prop_base)
    c.save(out / 'quay.png')
    return {'image': 'quay', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    c = Canvas(w, h)
    # sea
    for y in range(h):
        c.rect(0, y, w, y + 1, mix(PAL['water'], PAL['water_deep'], min(1.0, max(0.0, (y - stage['depth']) / 200))))
    for _ in range(700):  # gentle wave highlights
        x, y = rng.uniform(0, w), rng.uniform(stage['depth'] - 30, h)
        L = rng.uniform(14, 40)
        c.line([(x, y), (x + L, y)], rgb(PAL['water_light']) + (120,), 2.5)
        c.line([(x + 6, y + 6), (x + L - 6, y + 6)], rgb(PAL['water_light']) + (70,), 2)
    # pier
    x0, x1 = 0, w
    ph = stage['depth'] + 14
    c.rect(x0, 0, x1, ph, rgb(PAL['plank']))
    prow = 0.0
    i = 0
    rows = []
    while prow < ph:
        rh = 22 + (prow / ph) * 8
        rows.append((prow, min(ph, prow + rh)))
        prow += rh
    for i, (ya, yb) in enumerate(rows):
        col = mix(PAL['plank'], PAL['plank_b'], (i % 3) / 2)
        c.rect(x0, ya, x1, yb, col)
        c.line([(x0, yb), (x1, yb)], rgb(PAL['seam']), 2)
        xs = x0 + rng.uniform(100, 300)  # butt joints
        while xs < x1:
            c.line([(xs, ya), (xs, yb)], rgb(PAL['seam']) + (200,), 2)
            xs += rng.uniform(260, 420)
    # front lip of the pier and its shadow on the water
    c.rect(x0, ph, x1, ph + 12, rgb(PAL['wood_dark']))
    c.rect(x0, ph, x1, ph + 3, rgb(PAL['wood_light']))
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([x0 * SS, (ph + 12) * SS, x1 * SS, (ph + 34) * SS], fill=(15, 40, 90, 90))
    ImageDraw.Draw(sh).rectangle([0, 0, w * SS, 24 * SS], fill=(40, 25, 10, 50))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    # pier posts going into the water, with foam rings
    for px in range(int(x0 + 20), int(x1), 170):
        top = ph + 8
        c.rect(px - 9, top, px + 9, top + 70, rgb(PAL['wood_dark']), r=3)
        c.rect(px - 9, top, px - 3, top + 70, shade(PAL['wood'], 0.9))
        c.ellipse(px - 22, top + 56, px + 22, top + 72, rgb(PAL['foam']) + (170,))
        c.ellipse(px - 11, top + 59, px + 11, top + 69, rgb(PAL['water']) + (255,))
        c.rect(px - 9, top + 22, px + 9, top + 56, rgb(PAL['wood_dark']), r=3)
        c.rect(px - 9, top + 22, px - 3, top + 56, shade(PAL['wood'], 0.9))
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def build(stage, out, rng):
    layers = [sky(stage, out), far(stage, out, rng), mid(stage, out, rng), backwall(stage, out, rng), ground(stage, out, rng)]
    return PAL['water'], layers
