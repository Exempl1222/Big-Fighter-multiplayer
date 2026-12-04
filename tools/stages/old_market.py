"""Old Market: warm late-afternoon sandstone and adobe market town (Brakka's home). Flat Kenney-like shapes, Pillow only."""
import math

from PIL import Image, ImageDraw, ImageFilter

from build_stages import Canvas, rgb, mix, shade, SS

PAL = {
    'sky_top': 0xe9b27a, 'sky_low': 0xfbe3b4, 'sun': 0xfff0c4,
    'mesa': 0xd29a62, 'mesa_dark': 0xb97f4e, 'mesa_far': 0xe2b98a,
    'clay': 0xe0b98a, 'clay_dark': 0xc99a68, 'clay_light': 0xedcfa2, 'door': 0x7a4e2c, 'window': 0x5a3a24,
    'palm': 0x6f8a45, 'palm_dark': 0x587238, 'trunk': 0x7a5530,
    'stone': 0xcbb48c, 'stone_dark': 0xa68e66, 'stone_light': 0xdcc8a2,
    'wood': 0x8a5a30, 'wood_dark': 0x6a4224,
    'terracotta': 0xc4623f, 'mustard': 0xe0aa3a, 'teal': 0x2f8a86, 'cream': 0xf3e6c8,
    'pot': 0xb5683f, 'pot_dark': 0x96502e, 'sack': 0xd8c08a, 'sack_dark': 0xb89c64,
    'lantern': 0xffd277, 'water': 0x3c5c66,
    'earth': 0xc9a46c, 'earth_dark': 0xb28d58, 'cobble': 0xd0b68a, 'cobble_dark': 0xbfa376, 'grout': 0xa88a5e,
    'wall': 0xcfa870,
}
FILL = PAL['earth']


def sky(stage, out):
    c = Canvas(8, 1200)
    for y in range(1200):
        t = min(1.0, max(0.0, (y - 250) / 900))
        c.rect(0, y, 8, y + 1, mix(PAL['sky_top'], PAL['sky_low'], t ** 1.4))
    c.save(out / 'sky.png')
    return {'image': 'sky', 'scroll': 0, 'x': 480, 'y': stage['horizonY'] + 20, 'width': 8000, 'height': 1200, 'stretch': True}


def sun(stage, out, rng):
    w, h = 1800, 260
    c = Canvas(w, h)
    halo = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    sx, sy = 1150, 150
    for r, a in ((130, 40), (95, 60), (68, 90)):
        hd.ellipse([(sx - r) * SS, (sy - r) * SS, (sx + r) * SS, (sy + r) * SS], fill=rgb(PAL['sun']) + (a,))
    c.img.alpha_composite(halo.filter(ImageFilter.GaussianBlur(16 * SS)))
    c.ellipse(sx - 44, sy - 44, sx + 44, sy + 44, rgb(PAL['sun']) + (255,))
    for _ in range(6):  # thin streaky evening clouds
        cx, cy, k = rng.uniform(40, w - 260), rng.uniform(30, 190), rng.uniform(0.8, 1.4)
        for i in range(3):
            c.rect(cx + i * 20 * k, cy + i * 9, cx + (150 - i * 25) * k + i * 20 * k, cy + i * 9 + 8, rgb(0xfff4dc) + (150,), r=4)
    c.save(out / 'sun.png')
    return {'image': 'sun', 'scroll': 0.05, 'y': stage['horizonY'] - 60, 'repeat': True}


def mesas(stage, out, rng):
    w, h = 1600, 250
    c = Canvas(w, h)
    # far hazy ridge
    pts = [(x, 150 + 22 * math.sin(x / 170) + 10 * math.sin(x / 61 + 1)) for x in range(0, w + 1, 10)]
    c.poly(pts + [(w, h), (0, h)], rgb(PAL['mesa_far']))
    # buttes: (centre, top width, bottom width, height); kept inside 0..w so the tile is seamless
    for cx, tw, bw, ht in ((170, 150, 230, 130), (480, 90, 160, 170), (760, 210, 300, 105), (1080, 120, 200, 150), (1390, 170, 250, 120)):
        base = h - 20
        top = base - ht
        c.poly([(cx - bw / 2, base), (cx - tw / 2, top), (cx + tw / 2, top), (cx + bw / 2, base)], rgb(PAL['mesa']))
        c.poly([(cx + tw * 0.1, top), (cx + tw / 2, top), (cx + bw / 2, base), (cx + bw * 0.12, base)], rgb(PAL['mesa_dark']))
        c.rect(cx - tw / 2, top, cx + tw / 2, top + 9, rgb(PAL['mesa_far']))  # lit cap
        for k in (0.35, 0.65):
            c.line([(cx - bw * 0.5 + bw * 0.06 * k * 3, base - ht * k), (cx + bw * 0.5 - bw * 0.06 * k * 3, base - ht * k)],
                   mix(PAL['mesa'], PAL['mesa_dark'], 0.5), 2)
    c.poly([(0, h - 50), (w, h - 50), (w, h), (0, h)], mix(PAL['mesa'], PAL['sky_low'], 0.5))  # haze
    c.save(out / 'mesas.png')
    return {'image': 'mesas', 'scroll': 0.15, 'y': stage['horizonY'] - 70, 'repeat': True}


def palm(c, x, base, size, rng):
    c.line([(x, base), (x + size * 0.06, base - size * 0.55), (x - size * 0.03, base - size)], rgb(PAL['trunk']), size * 0.09)
    tx, ty = x - size * 0.03, base - size
    for ang in (-160, -125, -90, -55, -20, 15):
        a = math.radians(ang)
        ex, ey = tx + math.cos(a) * size * 0.5, ty - math.sin(a) * size * 0.28 + size * 0.14
        col = PAL['palm'] if ang % 2 == 0 else PAL['palm_dark']
        c.poly([(tx, ty), (tx + (ex - tx) * 0.5, ty + (ey - ty) * 0.5 - size * 0.1), (ex, ey), (tx + (ex - tx) * 0.5, ty + (ey - ty) * 0.5 + size * 0.04)], rgb(col))


def olive(c, x, base, size):
    c.rect(x - size * 0.05, base - size * 0.4, x + size * 0.05, base, rgb(PAL['trunk']))
    for dx, dy, r in ((0, -0.65, 0.34), (-0.24, -0.5, 0.26), (0.24, -0.5, 0.26)):
        c.ellipse(x + (dx - r) * size, base + (dy - r) * size, x + (dx + r) * size, base + (dy + r) * size, rgb(PAL['palm_dark']))


def clay_house(c, x, base, w, h, arches=True):
    c.rect(x, base - h, x + w, base, rgb(PAL['clay']))
    c.rect(x + w * 0.72, base - h, x + w, base, rgb(PAL['clay_dark']))
    c.rect(x - 3, base - h - 6, x + w + 3, base - h + 3, rgb(PAL['clay_light']))  # parapet lip
    if arches:
        aw = min(26, w * 0.2)
        ax = x + w * 0.3
        c.rect(ax - aw / 2, base - h * 0.5, ax + aw / 2, base, rgb(PAL['door']))
        c.ellipse(ax - aw / 2, base - h * 0.5 - aw / 2, ax + aw / 2, base - h * 0.5 + aw / 2, rgb(PAL['door']))
        wx = x + w * 0.58
        c.rect(wx - 7, base - h * 0.78, wx + 7, base - h * 0.78 + 20, rgb(PAL['window']), r=6)
    return


def houses(stage, out, rng):
    w, h = 1600, 300
    c = Canvas(w, h)
    base = h
    c.rect(0, base - 10, w, base, rgb(PAL['clay_dark']))
    x = 30
    while x < w - 150:
        hw, hh = rng.uniform(90, 150), rng.uniform(110, 175)
        if rng.random() < 0.3:
            olive(c, x + 24, base, rng.uniform(70, 90))
            x += 70
            continue
        clay_house(c, x, base - 2, hw, hh)
        if rng.random() < 0.5:  # second, taller block behind-left
            c.rect(x + 6, base - hh - 40, x + 6 + hw * 0.4, base - hh, rgb(PAL['clay_light']))
        if rng.random() < 0.45:
            palm(c, x + hw + 22, base, rng.uniform(110, 150), rng)
            x += 30
        x += hw + rng.uniform(8, 30)
    c.save(out / 'houses.png')
    return {'image': 'houses', 'scroll': 0.4, 'y': stage['horizonY'] + 2, 'repeat': True}


# ---- backwall strip --------------------------------------------------------------------------------------------------

def stall(c, x, base, w, awn, rng, kind):
    wd = rgb(PAL['wood_dark'])
    top = base - 150
    # posts and counter
    for dx in (4, w - 4):
        c.rect(x + dx - 4, top, x + dx + 4, base, wd)
    c.rect(x, base - 52, x + w, base - 8, rgb(PAL['wood']), r=3)
    c.rect(x, base - 52, x + w, base - 44, rgb(PAL['wood_dark']))
    # goods
    if kind == 0:
        for i in range(3):
            px = x + 16 + i * (w - 40) / 3
            pot(c, px, base - 52, rng.uniform(22, 30))
    elif kind == 1:
        for i in range(4):
            sack(c, x + 10 + i * (w - 20) / 4, base - 52, 28)
    else:
        for i in range(5):
            c.ellipse(x + 12 + i * (w - 36) / 5, base - 66, x + 30 + i * (w - 36) / 5, base - 50, rgb((PAL['mustard'], PAL['terracotta'], PAL['teal'])[i % 3]))
    # striped awning, scalloped edge
    n = 8
    sw = (w + 16) / n
    for i in range(n):
        col = awn if i % 2 == 0 else PAL['cream']
        x0 = x - 8 + i * sw
        c.poly([(x0, top - 6), (x0 + sw, top - 6), (x0 + sw + 3, top + 30), (x0 - 3, top + 30)], rgb(col))
        c.ellipse(x0 - 3, top + 22, x0 + sw + 3, top + 38, rgb(col))
    c.rect(x - 10, top - 12, x + w + 10, top - 4, shade(awn, 0.8), r=3)


def pot(c, x, base, s):
    c.ellipse(x - s * 0.5, base - s * 1.1, x + s * 0.5, base, rgb(PAL['pot']))
    c.rect(x - s * 0.22, base - s * 1.35, x + s * 0.22, base - s * 0.95, rgb(PAL['pot_dark']), r=2)
    c.ellipse(x - s * 0.1, base - s * 0.9, x + s * 0.35, base - s * 0.2, shade(PAL['pot'], 1.12))


def sack(c, x, base, s):
    c.ellipse(x - s * 0.5, base - s * 1.05, x + s * 0.5, base, rgb(PAL['sack']))
    c.rect(x - s * 0.18, base - s * 1.2, x + s * 0.18, base - s * 0.9, rgb(PAL['sack_dark']), r=3)


def pot_stack(c, x, base):
    for i in range(3):
        pot(c, x + (i - 1) * 34, base, 38)
    for i in range(2):
        pot(c, x + (i - 0.5) * 34, base - 36, 34)
    pot(c, x, base - 70, 30)


def well(c, x, base):
    st, sd = rgb(PAL['stone']), rgb(PAL['stone_dark'])
    c.rect(x - 42, base - 54, x + 42, base, st, r=4)
    c.rect(x + 14, base - 54, x + 42, base, sd, r=4)
    c.ellipse(x - 42, base - 66, x + 42, base - 44, sd)
    c.ellipse(x - 34, base - 63, x + 34, base - 48, rgb(PAL['water']))
    for dx in (-36, 36):
        c.rect(x + dx - 4, base - 124, x + dx + 4, base - 54, rgb(PAL['wood_dark']))
    c.rect(x - 46, base - 134, x + 46, base - 122, rgb(PAL['wood']), r=3)
    c.poly([(x - 52, base - 132), (x, base - 158), (x + 52, base - 132)], rgb(PAL['terracotta']))
    c.line([(x, base - 122), (x, base - 82)], rgb(PAL['wood_dark']), 2)
    c.rect(x - 8, base - 84, x + 8, base - 68, rgb(PAL['wood']), r=3)


def hanging_lantern(c, x, y, len_):
    c.line([(x, y), (x, y + len_)], rgb(PAL['wood_dark']), 2)
    c.rect(x - 8, y + len_, x + 8, y + len_ + 18, rgb(PAL['lantern']), r=4)
    c.rect(x - 10, y + len_ - 3, x + 10, y + len_ + 2, rgb(PAL['wood_dark']))
    c.rect(x - 10, y + len_ + 17, x + 10, y + len_ + 21, rgb(PAL['wood_dark']))
    glow = Image.new('RGBA', (60 * SS, 60 * SS), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([10 * SS, 10 * SS, 50 * SS, 50 * SS], fill=rgb(PAL['lantern']) + (70,))
    glow = glow.filter(ImageFilter.GaussianBlur(7 * SS))
    c.img.alpha_composite(glow, (int((x - 30) * SS), int((y + len_ - 12) * SS)))


def archway(c, x, base):
    """Stone gate: two piers, round arch, dark opening onto the street beyond."""
    st, sd, sl = rgb(PAL['stone']), rgb(PAL['stone_dark']), rgb(PAL['stone_light'])
    wall_top = base - 250
    c.rect(x - 190, wall_top + 40, x + 190, base, st)
    c.rect(x + 100, wall_top + 40, x + 190, base, sd)
    c.rect(x - 200, wall_top + 30, x + 200, wall_top + 48, sl, r=3)
    for i in range(-5, 6):  # crenel blocks
        c.rect(x + i * 34 - 11, wall_top + 12, x + i * 34 + 11, wall_top + 32, sl, r=2)
    op_w, op_top = 76, base - 168
    c.rect(x - op_w, op_top, x + op_w, base, rgb(0x5a4430))
    c.ellipse(x - op_w, op_top - op_w, x + op_w, op_top + op_w, rgb(0x5a4430))
    # street beyond: light sandy sliver at the base of the opening
    c.rect(x - op_w + 10, base - 24, x + op_w - 10, base, mix(PAL['earth'], 0x5a4430, 0.4))
    # arch ring of voussoirs
    for i in range(11):
        a0, a1 = math.pi + i * math.pi / 11, math.pi + (i + 1) * math.pi / 11
        r0, r1 = op_w, op_w + 20
        col = PAL['stone_light'] if i % 2 else PAL['stone']
        c.poly([(x + math.cos(a0) * r0, op_top + math.sin(a0) * r0), (x + math.cos(a0) * r1, op_top + math.sin(a0) * r1),
                (x + math.cos(a1) * r1, op_top + math.sin(a1) * r1), (x + math.cos(a1) * r0, op_top + math.sin(a1) * r0)], rgb(col))
    for dx in (-op_w - 20, op_w):
        c.rect(x + dx, op_top, x + dx + 20, base, sl)
    for yy in range(int(base - 40), int(wall_top + 60), -36):  # masonry joints
        c.line([(x - 190, yy), (x - op_w - 20, yy)], sd, 1.5)
        c.line([(x + op_w + 20, yy), (x + 190, yy)], sd, 1.5)


def wall_segment(c, x0, x1, base, h):
    c.rect(x0, base - h, x1, base, rgb(PAL['wall']))
    c.rect(x0, base - h, x1, base - h + 8, rgb(PAL['clay_light']))
    c.rect(x0, base - 14, x1, base, shade(PAL['wall'], 0.88))


def backwall(stage, out, rng):
    pad = 900
    w, h = stage['width'] + 2 * pad, 290
    c = Canvas(w, h)
    base = h
    wall_segment(c, 0, w, base, 104)
    # roof silhouettes behind wall
    mid = pad + stage['width'] / 2
    archway(c, mid, base)
    awns = [PAL['terracotta'], PAL['mustard'], PAL['teal']]
    layout = [(-700, 0, 0), (-480, 1, 1), (480, 2, 2), (700, 0, 1), (-1000, 1, 2), (1000, 2, 0)]
    for off, ai, kind in layout:
        stall(c, mid + off - 70, base - 6, 140, awns[ai], rng, kind)
    pot_stack(c, mid - 300, base - 6)
    for i in range(3):
        sack(c, mid + 295 + i * 30, base - 6, 34)
    sack(c, mid + 310, base - 40, 30)
    well(c, mid - 1250, base - 6)
    well(c, mid + 1250, base - 6)
    for off in (-600, -400, 390, 600):
        hanging_lantern(c, mid + off, base - 210, rng.uniform(16, 30))
    for off in (-250, 250):
        hanging_lantern(c, mid + off, base - 236, 20)
    # string of bunting between lanterns is skipped to keep it calm; soft ground shade at the wall foot
    c.save(out / 'backwall.png')
    return {'image': 'backwall', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + 4}


def ground(stage, out, rng):
    pad, below = 900, 260
    w, h = stage['width'] + 2 * pad, stage['depth'] + below
    c = Canvas(w, h)
    c.rect(0, 0, w, h, rgb(PAL['earth']))
    for _ in range(700):  # dust speckle, earth only
        x, y = rng.uniform(0, w), rng.uniform(0, h)
        if pad - 40 < x < pad + stage['width'] + 40 and y < stage['depth'] + 14:
            continue
        c.ellipse(x, y, x + rng.uniform(4, 10), y + rng.uniform(2, 4), rgb(PAL['earth_dark']) + (150,))
    x0, x1 = pad - 40, pad + stage['width'] + 40
    c.rect(x0 - 8, 0, x1 + 8, stage['depth'] + 12, rgb(PAL['grout']), r=8)
    rows, y, hrow = [], 0.0, 28.0
    while y < stage['depth'] + 4:
        rows.append((y, min(stage['depth'] + 4, y + hrow)))
        y += hrow
        hrow *= 1.08
    for i, (ya, yb) in enumerate(rows):
        x = x0 + (i % 2) * rng.uniform(10, 30)
        while x < x1:
            fw = rng.uniform(46, 76) * (1 + i * 0.06)
            col = mix(PAL['cobble'], PAL['cobble_dark'], rng.uniform(0, 0.45))
            xe = min(x + fw, x1)
            if xe - x > 8 and yb - ya > 8:
                c.rect(x + 2, ya + 2, xe - 2, yb - 2, col, r=7)
            x += fw
    sh = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rectangle([0, 0, w * SS, 24 * SS], fill=(60, 36, 16, 80))
    c.img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8 * SS)))
    for _ in range(40):  # a few worn stones in the dust beyond the front edge
        x = rng.uniform(0, w)
        yy = stage['depth'] + rng.uniform(30, 200)
        c.ellipse(x, yy, x + rng.uniform(14, 30), yy + rng.uniform(7, 12), rgb(PAL['stone_dark']) + (200,))
    c.save(out / 'ground.png')
    return {'image': 'ground', 'scroll': 1, 'x': -pad, 'y': stage['horizonY'] + h}


def build(stage, out, rng):
    layers = [sky(stage, out), sun(stage, out, rng), mesas(stage, out, rng), houses(stage, out, rng),
              backwall(stage, out, rng), ground(stage, out, rng)]
    return FILL, layers
