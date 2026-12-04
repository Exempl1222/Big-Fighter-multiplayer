"""Ember Shrine: a night-time basalt shrine under a pale moon, a glowing volcano behind, violet arcane rings floating
over dark cliffs. Home of Pyra (fire) and Morrow (arcane). Original art, drawn entirely with Pillow."""
import math

from PIL import Image, ImageDraw, ImageFilter

from build_stages import SS, Canvas, mix, rgb, shade

PAL = {
    # fire-lit night: the volcano turns the whole sky ember red; violet survives only in Morrow's arcane accents
    'sky_top': 0x1a0710, 'sky_mid': 0x5a1424, 'sky_low': 0xd2502a, 'moon': 0xffe2c4, 'moon_shade': 0xf0bf98,
    'moon_glow': 0xff9a5a,
    'volc': 0x2e0f14, 'volc_light': 0x48161c, 'glow': 0xff6a1a, 'lava': 0xff5a12, 'lava_hot': 0xffd060,
    'cliff': 0x2a0d12, 'cliff_light': 0x4a1a1c, 'roof': 0x3a1216, 'roof_edge': 0x7a2a22,
    'violet': 0x9b6ae6, 'violet_pale': 0xe6d4ff, 'ember': 0xffb347,
    'wall': 0x5e3430, 'wall_dark': 0x47241f, 'wall_light': 0x7a4438, 'pillar': 0x6e3c34, 'pillar_dark': 0x502a24,
    'brazier': 0x2b1a18, 'flame': 0xf0501e, 'flame_hot': 0xffd27a, 'banner': 0xa8261c, 'banner_dark': 0x7a1a14,
    'gold': 0xf0b040,
    'floor': 0x8a5e50, 'floor_lt': 0x9a6a58, 'floor_dk': 0x7a5246, 'grout': 0x5e3a30, 'rock': 0x2e1216, 'rock_lt': 0x46201c,
    'crack': 0xff7a2a,
}


def sky(stage, out):
    c = Canvas(8, 1200)
    for y in range(1200):
        t = min(1.0, max(0.0, y / 1200))
        col = mix(PAL['sky_top'], PAL['sky_mid'], min(1, t / 0.55)) if t < 0.55 else mix(PAL['sky_mid'], PAL['sky_low'], ((t - 0.55) / 0.45) ** 1.3)
        c.rect(0, y, 8, y + 1, col)
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1200, 'stretch': True}


def glow_disc(c, cx, cy, radii, col):
    w, h = c.w, c.h
    g = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    for r, a in radii:
        d.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], fill=rgb(col) + (a,))
    c.img.alpha_composite(g.filter(ImageFilter.GaussianBlur(14 * SS)))


def moon_and_stars(stage, out, rng):
    w, h = 1800, 420
    c = Canvas(w, h)
    for _ in range(170):
        x, y = rng.uniform(0, w), rng.uniform(0, h - 60) ** 1.0
        r = rng.choice((0.8, 1, 1, 1.4, 1.8))
        a = rng.randint(120, 255)
        c.ellipse(x - r, y - r, x + r, y + r, (235, 230, 255, a))
    for _ in range(9):  # a few cross-sparkles
        x, y = rng.uniform(40, w - 40), rng.uniform(10, h - 120)
        c.line([(x - 5, y), (x + 5, y)], (240, 235, 255, 200), 1)
        c.line([(x, y - 5), (x, y + 5)], (240, 235, 255, 200), 1)
    mx, my = 1150, 150
    glow_disc(c, mx, my, ((140, 40), (100, 60), (75, 80)), PAL['moon_glow'])
    c.ellipse(mx - 52, my - 52, mx + 52, my + 52, rgb(PAL['moon']) + (255,))
    for dx, dy, r in ((-18, -14, 11), (14, 10, 15), (-10, 24, 7), (22, -22, 6)):  # craters
        c.ellipse(mx + dx - r, my + dy - r, mx + dx + r, my + dy + r, rgb(PAL['moon_shade']) + (255,))
    c.save(out / 'moon.png')
    return {'image': 'moon', 'scroll': 0.04, 'y': stage['horizonY'] - 40, 'repeat': True}


def volcano(stage, out, rng):
    w, h = 1700, 300
    c = Canvas(w, h)
    # periodic low ridge of distant hills
    ridge = [(x, 235 + 14 * math.sin(x / 1700 * 2 * math.pi * 3) + 8 * math.sin(x / 1700 * 2 * math.pi * 7)) for x in range(0, w + 1, 10)]
    c.poly(ridge + [(w, h), (0, h)], shade(PAL['volc'], 0.8))
    vx, top = 850, 70
    # glow behind the crater
    glow_disc(c, vx, top + 6, ((150, 45), (100, 70), (60, 110), (34, 150)), PAL['glow'])
    c.poly([(vx - 330, h), (vx - 250, 190), (vx - 60, top + 8), (vx - 36, top), (vx + 36, top), (vx + 60, top + 8), (vx + 250, 190), (vx + 340, h)], rgb(PAL['volc']))
    c.poly([(vx + 36, top), (vx + 60, top + 8), (vx + 250, 190), (vx + 340, h), (vx + 80, h)], rgb(PAL['volc_light']))
    c.ellipse(vx - 38, top - 6, vx + 38, top + 8, rgb(PAL['lava_hot']))
    c.line([(vx - 4, top + 8), (vx + 6, top + 40), (vx - 2, top + 80), (vx + 8, top + 130)], rgb(PAL['lava']) + (200,), 3)
    c.line([(vx - 60, top + 30), (vx - 70, top + 60), (vx - 100, top + 100)], rgb(PAL['lava']) + (170,), 2)
    # lava rivers down both flanks
    for pts, wd in (([(vx + 20, top + 6), (vx + 70, top + 60), (vx + 110, top + 120), (vx + 190, 230)], 4),
                    ([(vx - 24, top + 6), (vx - 90, top + 80), (vx - 150, top + 150), (vx - 230, 250)], 3),
                    ([(vx + 4, top + 8), (vx + 30, top + 100), (vx + 20, 260)], 2)):
        c.line(pts, rgb(PAL['lava']) + (230,), wd)
        c.line(pts, rgb(PAL['lava_hot']) + (160,), max(1, wd - 2))
    # smoke wisps
    sm = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sm)
    for i in range(6):
        r = 18 + i * 8
        sd.ellipse([(vx + 8 + i * 14 - r) * SS, (top - 20 - i * 24 - r) * SS, (vx + 8 + i * 14 + r) * SS, (top - 20 - i * 24 + r) * SS], fill=(110, 40, 34, 90))
    c.img.alpha_composite(sm.filter(ImageFilter.GaussianBlur(10 * SS)))
    # second smaller peak, mid haze
    c.poly([(150, h), (300, 190), (360, 170), (470, 215), (520, h)], rgb(PAL['volc']))
    c.poly([(1180, h), (1300, 200), (1380, 160), (1500, 225), (1560, h)], rgb(PAL['volc']))
    c.poly([(0, h - 50), (w, h - 50), (w, h), (0, h)], mix(PAL['volc'], PAL['sky_low'], 0.5))
    c.save(out / 'volcano.png')
    return {'image': 'volcano', 'scroll': 0.12, 'y': stage['horizonY'] - 30, 'repeat': True}


def ring(c, cx, cy, r, col, a=150):
    """Arcane glyph-ring: concentric circles, ticks and an inscribed triangle (no letters)."""
    colr = rgb(col) + (a,)
    c.ellipse(cx - r, cy - r, cx + r, cy + r, None, outline=colr, width=2)
    c.ellipse(cx - r * 0.82, cy - r * 0.82, cx + r * 0.82, cy + r * 0.82, None, outline=colr, width=1)
    for i in range(12):
        ang = i * math.pi / 6
        c.line([(cx + math.cos(ang) * r * 0.82, cy + math.sin(ang) * r * 0.82), (cx + math.cos(ang) * r * 0.95, cy + math.sin(ang) * r * 0.95)], colr, 2)
    tri = [(cx + math.cos(-math.pi / 2 + k * 2 * math.pi / 3) * r * 0.7, cy + math.sin(-math.pi / 2 + k * 2 * math.pi / 3) * r * 0.7) for k in range(4)]
    c.line(tri, colr, 1.5)
    c.ellipse(cx - r * 0.16, cy - r * 0.16, cx + r * 0.16, cy + r * 0.16, None, outline=colr, width=1)


def pagoda(c, x, base, w, h):
    c.rect(x, base - h, x + w, base, rgb(PAL['cliff']))
    for k in range(2):
        yy = base - h + k * h * 0.5
        sw = w * (0.62 + 0.38 * (1 - k * 0.0))
        c.poly([(x - 14 - k * 4, yy + 4), (x + w / 2, yy - h * 0.42), (x + w + 14 + k * 4, yy + 4), (x + w + 4, yy + 12), (x - 4, yy + 12)], rgb(PAL['roof']))
        c.line([(x - 14, yy + 4), (x + w / 2, yy - h * 0.42), (x + w + 14, yy + 4)], rgb(PAL['roof_edge']), 2)
    c.rect(x + w * 0.4, base - h * 0.4, x + w * 0.6, base - h * 0.15, rgb(PAL['lava_hot']) + (210,))  # lit window


def cliffs(stage, out, rng):
    w, h = 1500, 260
    c = Canvas(w, h)
    P = 2 * math.pi / w
    def top(x):
        return 150 + 30 * math.sin(x * P * 2 + 1) + 16 * math.sin(x * P * 5) + 8 * math.sin(x * P * 11 + 2)
    pts = [(x, top(x)) for x in range(0, w + 1, 12)]
    c.poly(pts + [(w, h), (0, h)], rgb(PAL['cliff']))
    # lighter rim lit by volcano glow
    c.line(pts, rgb(PAL['cliff_light']), 3)
    # jagged basalt columns
    for x in range(20, w, 46):
        t = top(x)
        hh = rng.uniform(10, 36)
        c.poly([(x, t + 2), (x + 8, t - hh), (x + 18, t - hh + 6), (x + 24, t + 2)], rgb(PAL['cliff']))
    for x, ww, hh in ((230, 54, 52), (640, 66, 64), (1100, 50, 48)):
        pagoda(c, x, top(x + ww / 2) + 6, ww, hh)
    for x, y, r in ((420, 60, 44), (900, 50, 54), (1330, 70, 38)):
        ring(c, x, y, r, PAL['violet'], 140)
        glow_disc(c, x, y, ((r * 0.9, 14),), PAL['violet'])
    for _ in range(120):  # embers drifting up from the shrine
        x, y = rng.uniform(0, w), rng.uniform(10, h - 30)
        r = rng.choice((1.2, 1.6, 2.0, 2.6))
        col = PAL['ember'] if rng.random() < 0.7 else PAL['lava_hot']
        c.ellipse(x - r, y - r, x + r, y + r, rgb(col) + (rng.randint(150, 240),))
    for x in range(30, w, 70):  # tiny embers/lights on the cliffs
        if rng.random() < 0.4:
            t = top(x)
            c.ellipse(x - 2, t + 14, x + 2, t + 18, rgb(PAL['lava']) + (180,))
    c.save(out / 'cliffs.png')
    return {'image': 'cliffs', 'scroll': 0.38, 'y': stage['horizonY'] - 4, 'repeat': True}


def brazier(c, x, base):
    s = rgb(PAL['brazier'])
    glow_disc(c, x, base - 112, ((120, 50), (80, 80), (45, 110)), PAL['glow'])
    c.rect(x - 4, base - 70, x + 4, base - 8, s)
    c.rect(x - 18, base - 10, x + 18, base, s, r=3)
    c.poly([(x - 30, base - 96), (x + 30, base - 96), (x + 18, base - 70), (x - 18, base - 70)], s)
    c.rect(x - 32, base - 100, x + 32, base - 94, rgb(PAL['wall_light']), r=2)
    c.poly([(x - 24, base - 98), (x - 18, base - 124), (x - 8, base - 112), (x - 2, base - 148), (x + 8, base - 118), (x + 16, base - 130), (x + 24, base - 98)], rgb(PAL['flame']))
    c.poly([(x - 13, base - 98), (x - 6, base - 118), (x, base - 134), (x + 7, base - 116), (x + 13, base - 98)], rgb(PAL['flame_hot']))


def banner(c, x, base):
    c.rect(x - 24, base - 160, x + 24, base - 154, rgb(PAL['gold']), r=2)
    c.poly([(x - 20, base - 154), (x + 20, base - 154), (x + 20, base - 62), (x, base - 78), (x - 20, base - 62)], rgb(PAL['banner']))
    c.poly([(x - 20, base - 154), (x - 12, base - 154), (x - 12, base - 70), (x - 20, base - 62)], rgb(PAL['banner_dark']))
    # emblem: flame over a star, abstract
    c.poly([(x - 7, base - 118), (x - 5, base - 136), (x, base - 144), (x + 1, base - 130), (x + 6, base - 138), (x + 7, base - 118)], rgb(PAL['flame_hot']))
    sx, sy = x, base - 100
    c.poly([(sx + math.cos(math.radians(-90 + k * 36)) * (11 if k % 2 == 0 else 4.5), sy + math.sin(math.radians(-90 + k * 36)) * (11 if k % 2 == 0 else 4.5)) for k in range(10)], rgb(PAL['violet_pale']))


def pillar(c, x, base, h):
    c.rect(x - 22, base - h, x + 22, base - h + 12, rgb(PAL['wall_light']), r=2)
    c.rect(x - 15, base - h + 12, x + 15, base - 14, rgb(PAL['pillar']))
    c.rect(x + 5, base - h + 12, x + 15, base - 14, rgb(PAL['pillar_dark']))
    for yy in range(int(base - h + 36), int(base - 24), 32):  # carved bands
        c.rect(x - 15, yy, x + 15, yy + 3, rgb(PAL['wall_dark']))
    c.rect(x - 22, base - 14, x + 22, base, rgb(PAL['wall_light']), r=2)


def backwall(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 190
    c = Canvas(w, h)
    base = h
    c.rect(0, base - 140, w, base, rgb(PAL['wall']))
    for yy in range(int(base - 140), base, 38):  # stone courses
        c.rect(0, yy, w, yy + 2, rgb(PAL['wall_dark']))
        off = (yy // 38 % 2) * 40
        for x in range(-off, w, 80):
            c.rect(x, yy, x + 2, yy + 38, rgb(PAL['wall_dark']))
    c.rect(0, base - 150, w, base - 138, rgb(PAL['wall_light']))  # cornice
    c.rect(0, base - 164, w, base - 150, rgb(PAL['roof']))
    c.rect(0, base - 22, w, base, rgb(PAL['wall_dark']))
    mid = pad + stage['width'] / 2
    for dx in range(-3, 4):
        pillar(c, mid + dx * 240, base, 160)
    for dx in (-2.5, -1.5, -0.5, 0.5, 1.5, 2.5):
        if abs(dx) in (0.5, 2.5):
            banner(c, mid + dx * 240, base)
        else:
            brazier(c, mid + dx * 240, base)
    # edge braziers beyond the stage
    for dx in (-4.5, 4.5, -6, 6):
        brazier(c, mid + dx * 240, base)
    for k in (-1, 1):
        for j in range(4):
            x = mid + k * (1200 + j * 240)
            if (j % 2 == 0):
                pillar(c, x, base, 160)
            else:
                banner(c, x, base)
    # warm light wash from the braziers onto the wall base
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([0, (base - 40) * SS, w * SS, base * SS], fill=(255, 110, 40, 60))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(10 * SS)))
    c.save(out / 'backwall.png')
    return {'image': 'backwall', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def crack(c, x, y, ln, rng, col, wd=2.0):
    pts = [(x, y)]
    ang = rng.uniform(0, 2 * math.pi)
    for _ in range(int(ln / 14)):
        ang += rng.uniform(-0.7, 0.7)
        x += math.cos(ang) * 14
        y += math.sin(ang) * 8
        pts.append((x, y))
    c.line(pts, col, wd)


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    c = Canvas(w, h)
    c.rect(0, 0, w, h, rgb(PAL['rock']))
    for _ in range(260):  # rock mottling
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        rw = rng.uniform(30, 90)
        c.ellipse(x, y, x + rw, y + rw * 0.35, rgb(PAL['rock_lt']) + (120,))
    for _ in range(70):  # glowing lava cracks in the surrounding rock
        x = rng.uniform(0, w)
        y = rng.choice((rng.uniform(stage['depth'] + 30, h - 10), rng.uniform(0, h)))
        if pad - 40 < x < pad + stage['width'] + 40 and y < stage['depth'] + 20:
            continue
        glow = (255, 120, 50, 60)
        crack(c, x, y, rng.uniform(60, 160), rng, glow, 6)
    for _ in range(70):
        x = rng.uniform(0, w)
        y = rng.uniform(stage['depth'] + 30, h - 10)
        crack(c, x, y, rng.uniform(60, 150), rng, rgb(PAL['lava']) + (220,), 2)
    # basalt tile floor
    x0, x1 = pad - 30, pad + stage['width'] + 30
    c.rect(x0 - 8, 0, x1 + 8, stage['depth'] + 12, rgb(PAL['rock_lt']), r=6)
    c.rect(x0, 0, x1, stage['depth'] + 4, rgb(PAL['grout']), r=4)
    rows, y, hrow = [], 0.0, 30.0
    while y < stage['depth'] + 4:
        rows.append((y, min(stage['depth'] + 4, y + hrow)))
        y += hrow
        hrow *= 1.08
    for i, (ya, yb) in enumerate(rows):
        x = x0 + (i % 2) * rng.uniform(20, 50)
        c.rect(x0, ya, x + 2, yb, rgb(PAL['floor']))
        while x < x1:
            fw = rng.uniform(80, 130) * (1 + i * 0.05)
            col = mix(PAL['floor_dk'], PAL['floor_lt'], rng.uniform(0, 1))
            if min(x + fw, x1) - x > 10 and yb - ya > 8:
                c.rect(x + 2, ya + 2, min(x + fw, x1) - 2, yb - 2, col, r=3)
            x += fw
    # faint ember cracks inside the floor
    for _ in range(14):
        crack(c, rng.uniform(x0 + 20, x1 - 20), rng.uniform(10, stage['depth'] - 10), rng.uniform(40, 90), rng, rgb(PAL['crack']) + (80,), 1.5)
    # violet arcane circle in the centre (faint)
    cx, cy = pad + stage['width'] / 2, stage['depth'] / 2
    flat = Canvas(w, h)
    ring(flat, cx, cy, 300, PAL['violet'], 95)
    ring(flat, cx, cy, 110, PAL['violet_pale'], 70)
    flat.img = flat.img.resize((w * SS, h * SS))
    # squash the circle vertically for the floor perspective
    ov = flat.img.crop((0, 0, w * SS, h * SS))
    sq = ov.resize((w * SS, h * SS // 4))
    sq_full = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    sq_full.paste(sq, (0, int((cy - cy / 4) * SS)))
    c.img.alpha_composite(sq_full)
    # warm lit shade under the wall
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([0, 0, w * SS, 24 * SS], fill=(25, 12, 30, 80))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def build(stage, out, rng):
    layers = [sky(stage, out), moon_and_stars(stage, out, rng), volcano(stage, out, rng), cliffs(stage, out, rng),
              backwall(stage, out, rng), ground(stage, out, rng)]
    return PAL['rock'], layers
