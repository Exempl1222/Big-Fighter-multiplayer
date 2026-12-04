"""Watchtower Road: cool, slightly misty daylight on a forest road. Home stage of Sable and Wren.
Layers: sky, far pine ridges, mid forest with the watchtower, backwall props strip, dirt-road ground."""
import math

from PIL import Image, ImageDraw, ImageFilter

from build_stages import Canvas, rgb, mix, shade, SS

PAL = {
    'sky_top': 0x7fa9c9, 'mist': 0xdbe7e8,
    'ridge_far': 0x9dbbc0, 'ridge_near': 0x7fa3a6,
    'pine_far': 0x6c9694, 'pine_mid': 0x3f7a62, 'pine_dark': 0x2f6350, 'pine_light': 0x4f8e6c,
    'trunk': 0x5e4631, 'stone': 0xb4b8ba, 'stone_dark': 0x8d9397, 'stone_light': 0xcdd1d2,
    'steel': 0x9aa3ad, 'steel_light': 0xe9eef2, 'roof': 0x58656f,
    'wood': 0x9a7447, 'wood_dark': 0x6f5233, 'wood_light': 0xbb9461,
    'grass': 0x5f8d49, 'grass_dark': 0x4a7539, 'grass_light': 0x7aa55a, 'fern': 0x3f8450,
    'dirt': 0xa88a62, 'dirt_dark': 0x947650, 'dirt_light': 0xb89a72, 'verge': 0x7d6b48,
    'target_a': 0xe9e2cf, 'target_b': 0xb94a3c, 'straw': 0xd8c070,
}


def sky(stage, out):
    c = Canvas(8, 1200)
    for y in range(1200):
        t = min(1.0, max(0.0, (y - 200) / 900))
        c.rect(0, y, 8, y + 1, mix(PAL['sky_top'], PAL['mist'], t ** 1.2))
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1200, 'stretch': True}


def pine(c, x, base, size, col, trunk=None, w=None):
    """Stacked-triangle pine; size = total height."""
    w = w or size * 0.36
    col = col if isinstance(col, tuple) else rgb(col)
    if trunk:
        c.rect(x - size * 0.04, base - size * 0.2, x + size * 0.04, base, rgb(trunk))
    tiers = 4
    for i in range(tiers):
        top = base - size + i * size * 0.19
        bot = base - size * 0.14 - (tiers - 1 - i) * size * 0.17
        ww = w * (0.45 + 0.55 * (i + 1) / tiers)
        c.poly([(x, top), (x + ww, bot), (x - ww, bot)], col)
        c.poly([(x, top), (x + ww, bot), (x + ww * 0.15, bot)], tuple(round(v * 0.88) for v in col))


def wrap(draw, w, x, margin):
    """Call draw(xx) at x and wrapped copies so tiles stay seamless."""
    for k in (-1, 0, 1):
        xx = x + k * w
        if -margin < xx < w + margin:
            draw(xx)


def ridges(stage, out, rng):
    w, h = 1600, 300
    c = Canvas(w, h)
    for ci, (col, base_y, amp, f, ph) in enumerate(((PAL['ridge_far'], 150, 34, 2, 0.6), (PAL['ridge_near'], 200, 30, 3, 2.1))):
        pts = [(x, base_y + amp * math.sin(2 * math.pi * f * x / w + ph) + 12 * math.sin(2 * math.pi * 5 * x / w + ph * 2))
               for x in range(0, w + 1, 8)]
        c.poly(pts + [(w, h), (0, h)], rgb(col))
        n = 46 if ci == 0 else 38
        for i in range(n):
            x = (i + rng.uniform(0.1, 0.9)) * w / n
            yb = base_y + amp * math.sin(2 * math.pi * f * x / w + ph) + 12 * math.sin(2 * math.pi * 5 * x / w + ph * 2) + 10
            s = rng.uniform(36, 62) if ci == 0 else rng.uniform(46, 78)
            wrap(lambda xx: pine(c, xx, yb, s, mix(col, PAL['pine_far'], 0.55), w=s * 0.3), w, x, 60)
        # mist band over this ridge
        mist = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
        ImageDraw.Draw(mist).rectangle([0, (base_y + 5) * SS, w * SS, h * SS], fill=rgb(PAL['mist']) + (110 if ci == 0 else 80,))
        c.img.alpha_composite(mist.filter(ImageFilter.GaussianBlur(18 * SS)))
    # fade bottom into mist
    for y in range(h - 70, h):
        t = (y - (h - 70)) / 70
        c.rect(0, y, w, y + 1, rgb(PAL['mist']) + (int(255 * t * 0.9),))
    c.save(out / 'ridges.png')
    return {'image': 'ridges', 'scroll': 0.12, 'y': stage['horizonY'] - 4, 'repeat': True}


def tower(c, x, base):
    s, sd, sl = rgb(PAL['stone']), rgb(PAL['stone_dark']), rgb(PAL['stone_light'])
    # shaft, slightly tapered
    c.poly([(x - 34, base), (x - 28, base - 250), (x + 28, base - 250), (x + 34, base)], s)
    c.poly([(x + 8, base), (x + 10, base - 250), (x + 28, base - 250), (x + 34, base)], sd)
    for yy in range(60, 250, 38):
        c.line([(x - 33 + yy * 0.02, base - yy), (x + 33 - yy * 0.02, base - yy)], shade(PAL['stone_dark'], 1.05), 2)
    c.rect(x - 7, base - 60, x + 7, base, rgb(PAL['wood_dark']), r=3)  # door
    c.rect(x - 4, base - 150, x + 4, base - 126, rgb(0x3b4650))     # arrow slit
    # wooden lookout platform
    c.rect(x - 52, base - 262, x + 52, base - 248, rgb(PAL['wood']), r=3)
    for dx in (-44, -22, 0, 22, 44):
        c.line([(x + dx, base - 248), (x + dx * 0.8, base - 236)], rgb(PAL['wood_dark']), 4)
    # railing
    c.rect(x - 50, base - 296, x + 50, base - 290, rgb(PAL['wood_dark']))
    for dx in range(-48, 50, 16):
        c.rect(x + dx - 2, base - 296, x + dx + 2, base - 262, rgb(PAL['wood_dark']))
    # roof posts and roof
    for dx in (-44, 44):
        c.rect(x + dx - 3, base - 340, x + dx + 3, base - 296, rgb(PAL['wood']))
    c.poly([(x - 60, base - 338), (x, base - 380), (x + 60, base - 338)], rgb(PAL['roof']))
    c.poly([(x, base - 380), (x + 60, base - 338), (x + 8, base - 338)], shade(PAL['roof'], 0.85))
    # pennant, steel-grey
    c.rect(x - 1.5, base - 430, x + 1.5, base - 380, rgb(PAL['wood_dark']))
    c.poly([(x + 1.5, base - 428), (x + 44, base - 418), (x + 1.5, base - 402)], rgb(PAL['steel']))
    c.poly([(x + 1.5, base - 428), (x + 30, base - 421), (x + 1.5, base - 416)], rgb(PAL['steel_light']))


def forest(stage, out, rng):
    w, h = 1800, 480
    c = Canvas(w, h)
    base = h
    # back row of dark pines
    for i in range(34):
        x = (i + rng.uniform(0.1, 0.9)) * w / 34
        s = rng.uniform(170, 250)
        yj = base - 70 + rng.uniform(-8, 8)
        wrap(lambda xx: pine(c, xx, yj, s, mix(PAL['pine_dark'], PAL['pine_far'], 0.25), w=s * 0.28), w, x, 100)
    tx = 1050
    tower(c, tx, base - 40)
    # front row of pines, denser and lighter
    for i in range(30):
        x = (i + rng.uniform(0.1, 0.9)) * w / 30
        if abs(x - tx) < 120:
            continue
        s = rng.uniform(120, 200)
        col = PAL['pine_mid'] if rng.random() < 0.6 else PAL['pine_light']
        wrap(lambda xx: pine(c, xx, base - 8, s, col, trunk=PAL['trunk'], w=s * 0.3), w, x, 100)
    # undergrowth strip and mist at the foot
    c.rect(0, base - 22, w, base, rgb(PAL['grass_dark']))
    mist = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(mist).rectangle([0, (h - 120) * SS, w * SS, h * SS], fill=rgb(PAL['mist']) + (95,))
    c.img.alpha_composite(mist.filter(ImageFilter.GaussianBlur(24 * SS)))
    c.save(out / 'forest.png')
    return {'image': 'forest', 'scroll': 0.4, 'y': stage['horizonY'] + 2, 'repeat': True}


def fern(c, x, base, s, rng):
    for k in range(7):
        a = math.radians(-80 + k * 27 + rng.uniform(-6, 6))
        ln = s * rng.uniform(0.75, 1.1)
        c.line([(x, base), (x + math.sin(a) * ln, base - math.cos(a) * ln * 0.9)], rgb(PAL['fern']) if k % 2 else shade(PAL['fern'], 0.85), 3.4)


def tuft(c, x, base, s, rng):
    for k in range(-3, 4):
        c.line([(x + k * 2, base), (x + k * 4 + rng.uniform(-2, 2), base - s * rng.uniform(0.6, 1.0))],
               rgb(PAL['grass_light']) if k % 2 else rgb(PAL['grass']), 2.6)


def fence(c, x0, x1, base):
    wd, wl = rgb(PAL['wood_dark']), rgb(PAL['wood'])
    x = x0
    while x < x1:
        c.rect(x - 5, base - 78, x + 5, base - 4, wd, r=2)
        x += 90
    for yy in (-62, -34):
        c.rect(x0, base + yy - 5, x1, base + yy + 5, wl, r=3)
        c.line([(x0, base + yy + 4), (x1, base + yy + 4)], wd, 1.5)


def target(c, x, base):
    wd = rgb(PAL['wood_dark'])
    c.line([(x - 26, base), (x, base - 62)], wd, 6)
    c.line([(x + 26, base), (x, base - 62)], wd, 6)
    c.ellipse(x - 34, base - 142, x + 34, base - 74, rgb(PAL['wood_light']))
    for r, col in ((30, PAL['target_a']), (22, PAL['target_b']), (14, PAL['target_a']), (6, PAL['target_b'])):
        c.ellipse(x - r, base - 108 - r, x + r, base - 108 + r, rgb(col))
    for dx, dy in ((8, -8), (-12, 6)):  # arrows stuck in it
        c.line([(x + dx, base - 108 + dy), (x + dx + 20, base - 128 + dy)], rgb(PAL['wood_light']), 2.4)


def rack(c, x, base):
    wd, wl = rgb(PAL['wood_dark']), rgb(PAL['wood'])
    for dx in (0, 150):
        c.rect(x + dx - 5, base - 104, x + dx + 5, base, wd)
    c.rect(x - 8, base - 92, x + 158, base - 82, wl, r=3)
    c.rect(x - 8, base - 40, x + 158, base - 30, wl, r=3)
    for i, dx in enumerate((16, 36, 56)):  # swords on the rack
        c.rect(x + dx - 2.5, base - 128 + i * 4, x + dx + 2.5, base - 36, rgb(PAL['steel']))
        c.rect(x + dx - 1, base - 128 + i * 4, x + dx + 0.5, base - 36, rgb(PAL['steel_light']))
        c.rect(x + dx - 9, base - 52, x + dx + 9, base - 47, wd, r=2)
    for dx in (92, 128):  # shields
        c.ellipse(x + dx - 20, base - 100, x + dx + 20, base - 40, rgb(PAL['steel']), outline=rgb(PAL['stone_dark']), width=3)
        c.ellipse(x + dx - 6, base - 76, x + dx + 6, base - 64, rgb(PAL['steel_light']))


def signpost(c, x, base):
    wd, wl = rgb(PAL['wood_dark']), rgb(PAL['wood'])
    c.rect(x - 5, base - 140, x + 5, base, wd)
    c.poly([(x - 56, base - 128), (x + 34, base - 128), (x + 54, base - 114), (x + 34, base - 100), (x - 56, base - 100)], wl)
    c.poly([(x + 56, base - 92), (x - 34, base - 92), (x - 54, base - 78), (x - 34, base - 64), (x + 56, base - 64)], shade(PAL['wood'], 0.92))
    for yy in (-114, -78):
        c.line([(x - 40, base + yy), (x + 28, base + yy)], shade(PAL['wood'], 0.78), 2)


def props(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 260
    c = Canvas(w, h)
    base = h - 10
    mid = pad + stage['width'] / 2
    # pines behind the fence
    for i in range(int(w / 70)):
        x = i * 70 + rng.uniform(-20, 20)
        s = rng.uniform(120, 175)
        pine(c, x, base - 14, s, PAL['pine_mid'] if i % 3 else PAL['pine_dark'], trunk=PAL['trunk'], w=s * 0.3)
    c.rect(0, base - 22, w, h, rgb(PAL['grass_dark']))
    fence(c, 0, w, base - 4)
    for off in (-640, -150, 560):
        target(c, mid + off, base - 2)
    rack(c, mid + 250, base - 2)
    rack(c, mid - 520, base - 2)
    signpost(c, mid - 330, base - 2)
    signpost(c, pad + stage['width'] + 120, base - 2)
    for i in range(int(w / 30)):
        x = rng.uniform(0, w)
        if rng.random() < 0.35:
            fern(c, x, base + 6, rng.uniform(26, 44), rng)
        else:
            tuft(c, x, base + 6, rng.uniform(14, 30), rng)
    for x in (pad - 30, mid - 700, mid + 760, pad + stage['width'] + 40):  # few big pines in front
        pine(c, x, base + 8, rng.uniform(235, 255), PAL['pine_dark'], trunk=PAL['trunk'], w=76)
    c.save(out / 'props.png')
    return {'image': 'props', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    D = stage['depth']
    c = Canvas(w, h)
    c.rect(0, 0, w, h, rgb(PAL['grass']))
    for _ in range(700):
        x, y = rng.uniform(0, w), rng.uniform(D, h)
        c.line([(x, y), (x + rng.uniform(-2, 2), y - rng.uniform(4, 8))], rgb(PAL['grass_dark']), 2)
    # road: gently wavy front edge, verge strip, then dirt
    edge = [(x, D + 14 + 5 * math.sin(x / 130) + 3 * math.sin(x / 47)) for x in range(0, w + 1, 12)]
    c.poly([(0, 0), (w, 0)] + [(x, y + 14) for x, y in reversed(edge)], rgb(PAL['verge']))
    c.poly([(0, 0), (w, 0)] + list(reversed(edge)), rgb(PAL['dirt']))
    # soft mottling, low contrast
    for _ in range(90):
        x, y = rng.uniform(0, w), rng.uniform(0, D)
        rx, ry = rng.uniform(40, 120), rng.uniform(8, 22)
        c.ellipse(x - rx, y - ry, x + rx, y + ry, mix(PAL['dirt'], PAL['dirt_light'] if rng.random() < 0.5 else PAL['dirt_dark'], 0.3))
    # wheel ruts, faint, running left-right
    for fy, wid in ((0.3, 7), (0.52, 7), (0.76, 8)):
        pts = [(x, D * fy + 3 * math.sin(x / 150 + fy * 9)) for x in range(0, w + 1, 12)]
        c.line(pts, mix(PAL['dirt'], PAL['dirt_dark'], 0.55), wid)
        c.line([(x, y - wid * 0.8) for x, y in pts], mix(PAL['dirt'], PAL['dirt_light'], 0.4), 2)
    # pebbles
    for _ in range(60):
        x, y = rng.uniform(0, w), rng.uniform(10, D - 6)
        r = rng.uniform(1.5, 3)
        c.ellipse(x - r, y - r * 0.7, x + r, y + r * 0.7, mix(PAL['dirt'], PAL['dirt_dark'], 0.8))
    # shade under the fence
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([0, 0, w * SS, 18 * SS], fill=(30, 40, 30, 55))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    # verge: ferns and grass tufts beyond the road's front edge
    for _ in range(150):
        x = rng.uniform(0, w)
        yb = D + rng.uniform(28, 120)
        if rng.random() < 0.4:
            fern(c, x, yb, rng.uniform(16, 30), rng)
        else:
            tuft(c, x, yb, rng.uniform(10, 20), rng)
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def build(stage, out, rng):
    layers = [sky(stage, out), ridges(stage, out, rng), forest(stage, out, rng), props(stage, out, rng), ground(stage, out, rng)]
    return PAL['grass'], layers
