"""Hollow Keep: ominous dusk over a ruined castle. Violet-to-rose sky, far mountains and a broken-crown keep,
crumbling battlements, a courtyard backwall with arched doorways and violet torches, cool grey slate floor.
Echo's magenta/cyan glitch shards float in the mid and backwall layers."""
import math

from PIL import Image, ImageDraw, ImageFilter

from build_stages import SS, Canvas, mix, rgb, shade

PAL = {
    'sky_top': 0x2a1b4a, 'sky_mid': 0x5a3a7a, 'sky_low': 0xc58aa0, 'streak': 0xe3a9b8,
    'mtn': 0x4a3d6b, 'mtn_shadow': 0x3b3058, 'keep': 0x2f2848, 'keep_dark': 0x261f3c, 'haze': 0x9a6f93,
    'slate': 0x4b4d62, 'slate_dark': 0x383a4e, 'slate_light': 0x62647c, 'window': 0xb48cf0,
    'wall': 0x555873, 'wall_dark': 0x40435c, 'wall_light': 0x6a6d8a, 'arch': 0x232338,
    'flame': 0x9c7bd6, 'flame_core': 0xe2d3ff, 'banner': 0x2a2740, 'banner_edge': 0x6a5aa0,
    'magenta': 0xd64fa3, 'cyan': 0x6ff0e6,
    'floor': 0x7a7d90, 'floor_dark': 0x696c80, 'floor_light': 0x888ba0, 'crack': 0x565869, 'grout': 0x5f6174,
    'rubble': 0x464859, 'rubble_dark': 0x353748,
}


def sky(stage, out):
    c = Canvas(8, 1200)
    for y in range(1200):
        t = min(1.0, max(0.0, (y - 250) / 930))
        col = mix(PAL['sky_top'], PAL['sky_mid'], min(1, t * 1.6)) if t < 0.62 else mix(PAL['sky_mid'], PAL['sky_low'], (t - 0.62) / 0.38)
        c.rect(0, y, 8, y + 1, col)
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1200, 'stretch': True}


def clouds(stage, out, rng):
    w, h = 1800, 220
    c = Canvas(w, h)
    for _ in range(16):
        cx, cy = rng.uniform(0, w), rng.uniform(20, 190)
        L = rng.uniform(150, 380)
        th = rng.uniform(5, 11)
        col = mix(PAL['streak'], PAL['sky_mid'], rng.uniform(0, 0.5)) + (rng.choice((110, 150, 190)),)
        for ox in (-w, 0, w):  # wrap so the tile has no seam
            c.poly([(cx + ox - L / 2, cy), (cx + ox, cy - th), (cx + ox + L / 2, cy - 1), (cx + ox + L / 2 - 20, cy + 1.5), (cx + ox, cy + th * 0.6)], col)
    c.save(out / 'clouds.png')
    return {'image': 'clouds', 'scroll': 0.05, 'y': stage['horizonY'] - 90, 'repeat': True}


def far(stage, out, rng):
    w, h = 1800, 300
    c = Canvas(w, h)
    # jagged mountains; first and last point equal so the tile wraps
    xs = list(range(0, w + 1, 90))
    ys = [rng.uniform(110, 230) for _ in xs]
    ys[-1] = ys[0]
    for i in range(len(xs) - 1):
        c.poly([(xs[i], ys[i]), (xs[i + 1], ys[i + 1]), (xs[i + 1], h), (xs[i], h)], rgb(PAL['mtn']))
        if ys[i] < ys[i + 1]:
            c.poly([(xs[i], ys[i]), (xs[i + 1], ys[i + 1]), (xs[i + 1], h), (xs[i] + 30, h)], rgb(PAL['mtn_shadow']))
    # huge keep with a broken crown top
    kx, base = 900, h
    k, kd = rgb(PAL['keep']), rgb(PAL['keep_dark'])
    c.rect(kx - 150, 130, kx + 150, base, k)
    c.rect(kx - 210, 190, kx - 140, base, kd)
    c.rect(kx + 140, 170, kx + 215, base, kd)
    # crown: jagged teeth, some snapped
    teeth = [(-150, 90), (-110, 40), (-70, 100), (-30, 20), (10, 85), (50, 45), (90, 110), (130, 60), (150, 100)]
    c.poly([(kx - 150, 135)] + [(kx + dx, 130 - (130 - ty) * 1.0) for dx, ty in teeth] + [(kx + 150, 135)], k)
    c.poly([(kx - 30, 20), (kx - 6, 60), (kx - 20, 135), (kx - 50, 135)], kd)
    for tx in (-200, 200):
        c.poly([(kx + tx - 36, 190 if tx < 0 else 170), (kx + tx - 24, 120), (kx + tx - 8, 150), (kx + tx + 8, 100), (kx + tx + 36, 190 if tx < 0 else 170)], kd)
    for wx, wy in ((-90, 170), (-30, 200), (40, 165), (100, 205), (-120, 230), (80, 250)):
        c.rect(kx + wx - 5, wy, kx + wx + 5, wy + 18, rgb(PAL['window']) + (200,), r=4)
    c.poly([(0, h - 50), (w, h - 50), (w, h), (0, h)], mix(PAL['mtn'], PAL['haze'], 0.5))
    c.save(out / 'far.png')
    return {'image': 'far', 'scroll': 0.15, 'y': stage['horizonY'] - 4, 'repeat': True}


def shard(c, x, y, w, h, col, a=230):
    sk = h * 0.6
    c.poly([(x + sk, y), (x + w + sk, y), (x + w, y + h), (x, y + h)], rgb(col) + (a,))


def glitch(c, x, y, rng, scale=1.0):
    """A small broken-signal cluster: offset magenta and cyan slabs."""
    w, h = rng.uniform(16, 40) * scale, rng.uniform(5, 10) * scale
    shard(c, x, y, w, h, PAL['magenta'], 220)
    shard(c, x + rng.uniform(5, 14) * scale, y + h * 0.7, w * 0.7, h * 0.8, PAL['cyan'], 210)
    if rng.random() < 0.6:
        shard(c, x - rng.uniform(8, 20) * scale, y - h * 1.3, w * 0.4, h * 0.6, PAL['cyan'] if rng.random() < 0.5 else PAL['magenta'], 190)


def mid(stage, out, rng):
    w, h = 1800, 300
    c = Canvas(w, h)
    sl, sd, sli = rgb(PAL['slate']), rgb(PAL['slate_dark']), rgb(PAL['slate_light'])
    # ragged battlement line wrapping around
    x = 0
    c.rect(0, 200, w, h, sd)
    while x < w:
        bw = rng.uniform(30, 55)
        top = 200 - rng.choice((0, 0, 14, 28, -10))
        c.rect(x, top, x + bw, 230, sd)
        x += bw + rng.uniform(14, 26)
    # towers (wrap-safe: all fully inside the tile)
    for tx, tw, th, broken in ((140, 90, 210, 1), (520, 70, 170, 0), (860, 110, 250, 1), (1240, 80, 190, 1), (1590, 100, 220, 0)):
        top = h - th
        c.rect(tx - tw / 2, top, tx + tw / 2, h, sl)
        c.rect(tx + tw / 6, top, tx + tw / 2, h, sd)
        if broken:
            c.poly([(tx - tw / 2, top), (tx - tw / 4, top - 22), (tx, top + 6), (tx + tw / 5, top - 30), (tx + tw / 2, top)], sl)
        else:
            for i in range(4):
                bx = tx - tw / 2 + i * tw / 4
                c.rect(bx + 2, top - 14, bx + tw / 4 - 4, top + 2, sl)
        c.rect(tx - tw / 2 - 5, top + 40, tx + tw / 2 + 5, top + 48, sli)
        wy = top + 64
        c.rect(tx - 7, wy, tx + 7, wy + 28, rgb(PAL['window']), r=6)
        if th > 200:
            c.rect(tx - 7, wy + 70, tx + 7, wy + 96, rgb(PAL['arch']), r=6)
    for _ in range(14):
        glitch(c, rng.uniform(20, w - 80), rng.uniform(40, 180), rng)
    c.poly([(0, h - 40), (w, h - 40), (w, h), (0, h)], mix(PAL['slate_dark'], PAL['haze'], 0.25))
    c.save(out / 'mid.png')
    return {'image': 'mid', 'scroll': 0.4, 'y': stage['horizonY'] + 2, 'repeat': True}


def glow(c, x, y, r, col, a):
    g = Image.new('RGBA', (c.w * SS, c.h * SS), (0, 0, 0, 0))
    gd = ImageDraw.Draw(g)
    gd.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=rgb(col) + (a,))
    c.img.alpha_composite(g.filter(ImageFilter.GaussianBlur(r * 0.5 * SS)))


def torch(c, x, base_y):
    glow(c, x, base_y - 40, 34, PAL['flame'], 90)
    c.rect(x - 2, base_y - 34, x + 2, base_y - 8, rgb(PAL['slate_dark']))
    c.poly([(x - 10, base_y - 26), (x + 10, base_y - 26), (x + 5, base_y - 16), (x - 5, base_y - 16)], rgb(PAL['slate_dark']))
    c.poly([(x - 8, base_y - 28), (x, base_y - 56), (x + 8, base_y - 28)], rgb(PAL['flame']))
    c.poly([(x - 4, base_y - 28), (x, base_y - 44), (x + 4, base_y - 28)], rgb(PAL['flame_core']))


def banner(c, x, top, hgt):
    bw = 46
    c.rect(x - bw / 2 - 5, top - 5, x + bw / 2 + 5, top, rgb(PAL['wall_light']))
    c.poly([(x - bw / 2, top), (x + bw / 2, top), (x + bw / 2 - 2, top + hgt), (x + 8, top + hgt - 14), (x, top + hgt), (x - 8, top + hgt - 16), (x - bw / 2 + 2, top + hgt - 4)], rgb(PAL['banner']))
    c.line([(x - bw / 2 + 3, top + 4), (x - bw / 2 + 4, top + hgt - 6)], rgb(PAL['banner_edge']), 2)
    c.line([(x + bw / 2 - 3, top + 4), (x + bw / 2 - 4, top + hgt - 8)], rgb(PAL['banner_edge']), 2)
    # hollow crown emblem: outlined crown with a cut-out centre
    ey = top + hgt * 0.42
    cr = [(x - 14, ey + 10), (x - 14, ey - 8), (x - 7, ey), (x, ey - 12), (x + 7, ey), (x + 14, ey - 8), (x + 14, ey + 10)]
    c.poly(cr, None, outline=rgb(PAL['banner_edge']), width=2)
    c.line([(x - 14, ey + 14), (x + 14, ey + 14)], rgb(PAL['banner_edge']), 2)


def backwall(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 170
    c = Canvas(w, h)
    base = h
    wl, wd, wli = rgb(PAL['wall']), rgb(PAL['wall_dark']), rgb(PAL['wall_light'])
    c.rect(0, 20, w, base, wl)
    # stone courses
    for i, yy in enumerate(range(30, base, 24)):
        c.rect(0, yy, w, yy + 2, wd)
        off = 30 if i % 2 else 0
        for xx in range(off, w, 60):
            c.rect(xx, yy, xx + 2, yy + 26, wd)
    # crenellated top and base plinth
    for xx in range(0, w, 44):
        c.rect(xx, 6, xx + 26, 24, wl)
    c.rect(0, 20, w, 28, wli)
    c.rect(0, base - 14, w, base, wd)
    mid_x = pad + stage['width'] / 2
    spacing = 260
    n = int(w // spacing)
    for i in range(n + 1):
        ax = pad - 120 + i * spacing - ((pad - 120) // spacing) * spacing
        if ax < 60 or ax > w - 60:
            continue
        ruined = rng.random() < 0.2
        # arched doorway
        c.rect(ax - 34, 70, ax + 34, base - 12, rgb(PAL['arch']))
        c.ellipse(ax - 34, 36, ax + 34, 104, rgb(PAL['arch']))
        c.poly([(ax - 40, base - 12), (ax - 40, 70), (ax - 34, 70), (ax - 34, base - 12)], wli)
        c.poly([(ax + 34, base - 12), (ax + 34, 70), (ax + 40, 70), (ax + 40, base - 12)], wli)
        c.ellipse(ax - 40, 30, ax + 40, 110, None, outline=wli, width=5)
        c.rect(ax - 44, 110, ax + 44, 118, wd) if False else None
        c.rect(ax - 50, base - 16, ax + 50, base - 12, wli)
        # torches either side
        torch(c, ax - 64, 118)
        torch(c, ax + 64, 118)
        # banner between doorways
        bx = ax + spacing / 2
        banner(c, bx, 26, rng.uniform(88, 104) if not ruined else 60)
        # broken pillar every other bay
        if i % 2 == 0:
            px = ax + spacing / 2 + 78
            ph = rng.uniform(60, 100)
            c.rect(px - 13, base - ph, px + 13, base - 12, wli)
            c.poly([(px - 13, base - ph), (px - 5, base - ph - 12), (px + 2, base - ph - 3), (px + 13, base - ph - 8), (px + 13, base - ph)], wli)
            c.rect(px + 4, base - ph, px + 13, base - 12, wd)
            c.rect(px - 17, base - 24, px + 17, base - 12, wd)
    for _ in range(26):
        glitch(c, rng.uniform(40, w - 100), rng.uniform(30, 120), rng, 0.8)
    # soft shade at the foot, on the wall only
    c.save(out / 'backwall.png')
    return {'image': 'backwall', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    c = Canvas(w, h)
    c.rect(0, 0, w, h, rgb(PAL['rubble_dark']))
    x0, x1 = pad - 30, pad + stage['width'] + 30
    c.rect(x0 - 8, 0, x1 + 8, stage['depth'] + 10, rgb(PAL['grout']), r=6)
    rows, y, hrow = [], 0.0, 28.0
    while y < stage['depth'] + 4:
        rows.append((y, min(stage['depth'] + 4, y + hrow)))
        y += hrow
        hrow *= 1.08
    for i, (ya, yb) in enumerate(rows):
        x = x0 + (i % 2) * rng.uniform(20, 50)
        c.rect(x0, ya, x + 2, yb, rgb(PAL['floor']))
        while x < x1:
            fw = rng.uniform(80, 140) * (1 + i * 0.05)
            col = mix(PAL['floor'], rng.choice((PAL['floor_dark'], PAL['floor_light'])), rng.uniform(0, 0.4))
            if min(x + fw, x1) - x > 10 and yb - ya > 8:
                c.rect(x + 2, ya + 2, min(x + fw, x1) - 2, yb - 2, col, r=4)
                if rng.random() < 0.18:  # faint crack
                    cx, cy = x + fw * rng.uniform(0.2, 0.6), ya + 4
                    c.line([(cx, cy), (cx + rng.uniform(-10, 10), cy + (yb - ya) * 0.4), (cx + rng.uniform(-14, 14), yb - 4)], rgb(PAL['crack']), 1.5)
            x += fw
    # two subtle glitch seams
    for sx, sy in ((pad + 380, 70), (pad + 1230, 135)):
        c.rect(sx, sy, sx + 150, sy + 3, rgb(PAL['magenta']) + (110,))
        c.rect(sx + 16, sy + 4, sx + 134, sy + 7, rgb(PAL['cyan']) + (90,))
    # shade under the wall
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([x0 * SS, 0, x1 * SS, 18 * SS], fill=(20, 18, 40, 60))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    # rubble and dark stone around the floor
    for _ in range(90):
        side = rng.random()
        rx = rng.uniform(0, x0 - 20) if side < 0.35 else (rng.uniform(x1 + 20, w) if side < 0.7 else rng.uniform(x0, x1))
        ry = rng.uniform(0, stage['depth']) if side < 0.7 else stage['depth'] + rng.uniform(16, below - 20)
        s = rng.uniform(6, 20)
        col = rgb(PAL['rubble']) if rng.random() < 0.6 else rgb(PAL['rubble_dark'])
        c.poly([(rx, ry), (rx + s, ry - s * 0.3), (rx + s * 1.2, ry + s * 0.4), (rx + s * 0.3, ry + s * 0.6)], col)
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def build(stage, out, rng):
    layers = [sky(stage, out), clouds(stage, out, rng), far(stage, out, rng), mid(stage, out, rng),
              backwall(stage, out, rng), ground(stage, out, rng)]
    return PAL['rubble_dark'], layers
