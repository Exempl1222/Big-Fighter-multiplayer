"""Stage 0 gate (free): line-ups, silhouettes and crowd mock-ups at the game's real scale. python3 gate0.py <outdir>. Weapons are drawn in code."""
import json, math, os, random, sys
from pathlib import Path
from PIL import Image, ImageDraw
H = Path(__file__).resolve().parent; R = H.parents[2]; os.chdir(H)
sys.path.insert(0, str(R / 'tools'))
import stage_preview as SP

GH, RES, BG = 88.0, 2, (112, 117, 132, 255)
INK, STEEL, LIGHT, IRON, WOOD, WOODL = (24, 20, 32, 255), (150, 158, 176, 255), (226, 232, 240, 255), (96, 100, 116, 255), (112, 74, 46, 255), (160, 112, 70, 255)
RIG = json.loads((H / 'rig.json').read_text())

def line(d, a, b, w, c): d.line([a, b], fill=c, width=w)

def rod(im, a, b, w, dark, light):
    """outlined straight rod"""
    d = ImageDraw.Draw(im); line(d, a, b, w + 2, INK); line(d, a, b, w, dark)
    line(d, (a[0], a[1] - 1), (b[0], b[1] - 1), 1, light)

def weapon(im, kind, fist, ang, k):
    """k = art px per game px; lengths come from the rig (blade 40, spear 66 reach, bow 34)"""
    d = ImageDraw.Draw(im); t = math.radians(ang); u = (math.cos(t), -math.sin(t)); n = (-u[1], u[0]); x, y = fist
    P = lambda s, o=0: (x + u[0] * s + n[0] * o, y + u[1] * s + n[1] * o)
    if kind == 'blade':
        L = 40 * k
        d.polygon([P(5, -3), P(L - 6, -3), P(L + 2, 0), P(L - 6, 3), P(5, 3)], fill=INK); d.polygon([P(6, -2), P(L - 7, -2), P(L, 0), P(L - 7, 1), P(6, 1)], fill=STEEL)
        line(d, P(6, -1), P(L - 5, -1), 1, LIGHT); line(d, P(5, -7), P(5, 7), 4, INK); line(d, P(5, -6), P(5, 6), 2, (176, 140, 60, 255)); line(d, P(-7), P(3), 4, INK)
    if kind == 'spear':
        L = 66 * k; a, b = P(-L * .55), P(L * .72)
        rod(im, a, b, 3, WOOD, WOODL); T = L * .72
        d.polygon([P(T - 2, -5), P(T + 6, -6), P(T + 24, 0), P(T + 6, 6), P(T - 2, 5)], fill=INK); d.polygon([P(T, -3), P(T + 6, -4), P(T + 21, 0), P(T + 6, 4), P(T, 3)], fill=STEEL); line(d, P(T), P(T + 19), 1, LIGHT)
    if kind == 'bow':
        L = 34 * k; pts = [P(-10 + 0 * s, 0) for s in (0,)]
        arc = [(x + 9 - 17 * (s * s), y + s * L * .95) for s in [i / 12 for i in range(-12, 13)]]; arc = [(px - 7, py) for px, py in arc]
        line(d, arc[0], arc[-1], 1, LIGHT); d.line(arc, fill=INK, width=6, joint='curve'); d.line(arc, fill=WOOD, width=4, joint='curve'); d.line([(px + 1, py) for px, py in arc], fill=WOODL, width=1)

def figure(f, armed=True):
    """returns (image on a wide canvas, feet x, feet y, art px per game px)"""
    c = RIG[f]; src = Image.open(R / c['file']).convert('RGBA'); pad = 90
    im = Image.new('RGBA', (src.width + 2 * pad, src.height + 2 * pad)); a = src
    box = src.getbbox(); feet = box[3]; k = (feet - c['top']) / (GH * c['scale'])
    if armed and 'weapon' in c:
        w = Image.new('RGBA', im.size); fx, fy = c['fist']; weapon(w, c['weapon'], (fx + pad, fy + pad), c['ang'], k)
        im.alpha_composite(a, (pad, pad)); im.alpha_composite(w)
        r = c.get('hand', 7); hand = src.crop((fx - r, fy - r, fx + r + 1, fy + r + 1)); im.alpha_composite(hand, (fx - r + pad, fy - r + pad))  # the fist goes back over the grip
        for gx, gy in c.get('hands', []): im.alpha_composite(src.crop((gx - r, gy - r, gx + r + 1, gy + r + 1)), (gx - r + pad, gy - r + pad))
    else: im.alpha_composite(a, (pad, pad))
    if c.get('flip'): im = im.transpose(Image.FLIP_LEFT_RIGHT)
    import numpy as np
    m = np.asarray(src)[feet - 8:feet, :, 3] > 128
    return im, float(np.nonzero(m)[1].mean()) + pad, feet + pad, k

def sprite(f, px_per_game, left=False, black=False, armed=True):
    im, fx, fy, k = figure(f, armed); s = px_per_game / k
    im = im.resize((round(im.width * s), round(im.height * s)), Image.BILINEAR); fx *= s; fy *= s
    if left: im = im.transpose(Image.FLIP_LEFT_RIGHT); fx = im.width - fx
    if black: b = Image.new('RGBA', im.size, (12, 12, 16, 255)); b.putalpha(im.getchannel('A')); im = b
    return im, fx, fy

def put(img, f, x, y, z=1.0, left=False, black=False, shadow=True):
    s, fx, fy = sprite(f, z, left, black); sc = RIG[f]['scale']
    if shadow:
        o = Image.new('RGBA', img.size); ImageDraw.Draw(o).ellipse((x - 30 * sc * z, y - 7 * z, x + 30 * sc * z, y + 7 * z), fill=(0, 0, 0, 89)); img.alpha_composite(o)
    img.alpha_composite(s, (round(x - fx), round(y - fy)))

NAMES = ['SCRAPPER', 'BRUISER', 'DUELIST', 'LANCER', 'MARKSMAN']

def lineup(dirs, out):
    """per direction: colour row at true relative size next to Kael and Malcor, then the black silhouettes"""
    z, W, h1 = 3.6, 2700, 590; im = Image.new('RGBA', (W, len(dirs) * 2 * h1), BG); d = ImageDraw.Draw(im)
    for r, (title, five) in enumerate(dirs):
        for b in (0, 1):
            y = (2 * r + b) * h1 + h1 - 40
            if b: d.rectangle((0, y - h1 + 40, W, y + 40), fill=(206, 208, 214, 255))
            for i, f in enumerate(['kael'] + five + ['malcor']):
                x = 190 + i * 380; put(im, f, x, y, z, black=bool(b), shadow=not b)
                if not b: d.text((x, y + 8), (['KAEL'] + NAMES + ['MALCOR'])[i], fill='white', font_size=24, anchor='mt')
            if not b: d.text((20, y - h1 + 50), title, fill='white', font_size=34)
    im.convert('RGB').save(out, optimize=True)

def crowd(stage, five, out, zoom=0.7, seed=5, mono=False):
    """10 mixed enemies and Kael at the match camera's widest zoom, retina canvas (what a player really sees)"""
    st = json.loads((R / f'data/stages/{stage}.json').read_text()); bk = json.loads((R / f'data/backdrops/{stage}.json').read_text())
    keep = SP.SW, SP.SH; mid = st['width'] / 2; half = 480 / zoom; xs = [mid - (960 - 240) / 2 / zoom, mid + (960 - 240) / 2 / zoom]
    img = SP.render(st, bk, xs, guides=False).resize((960 * RES, 540 * RES), Image.LANCZOS); sx, sy, z = SP.camera(st, xs)
    g = random.Random(seed); who = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4][:11]; who = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]; g.shuffle(who)
    slots = [(-390, 40), (-300, 150), (-215, 75), (-150, 170), (-75, 30), (70, 165), (130, 60), (215, 135), (300, 45), (385, 160)]
    L = [(five[w], mid + x, zz, x > 0) for w, (x, zz) in zip(who, slots)] + [('kael', mid, 105, False)]
    for f, wx, wz, left in sorted(L, key=lambda t: t[2]):
        X = ((wx - sx - 480) * z + 480) * RES; Y = ((st['horizonY'] + wz - sy - 270) * z + 270) * RES; put(img, f, X, Y, z * RES, left)
    img.convert('L' if mono else 'RGB').save(out, optimize=True)

def gate(o):
    """one sheet: line-ups and silhouettes, the two spare designs, then the four crowds cropped to the fight"""
    l = Image.open(o / 'lineup.png'); W = l.width; cw = W // 2; ch = round(cw * 420 / 1300); sp = 480
    im = Image.new('RGB', (W, l.height + sp + 2 * (ch + 44)), BG[:3]); im.paste(l); a = Image.new('RGBA', (W, sp), BG); d = ImageDraw.Draw(a)
    for x, f, t in ((1300, 'a3x', 'A spare: DUELIST 2'), (2200, 'b5x', 'B spare: MARKSMAN 2')): put(a, f, x, sp - 50, 3.6); d.text((x, sp - 34), t, fill='white', font_size=24, anchor='mt')
    d.text((20, 20), 'Spare designs (swap in if you prefer)', fill='white', font_size=34); im.paste(a.convert('RGB'), (0, l.height)); d = ImageDraw.Draw(im)
    for i, (s, n) in enumerate([('old-market', 'A'), ('old-market', 'B'), ('hollow-keep', 'A'), ('hollow-keep', 'B')]):
        x, y = i % 2 * cw, l.height + sp + i // 2 * (ch + 44); d.text((x + 16, y + 8), f'{n} on {s}, widest camera zoom, 10 enemies and Kael', fill='white', font_size=26)
        im.paste(Image.open(o / f'{s}-{n}.png').crop((310, 580, 1610, 1000)).resize((cw - 8, ch), Image.LANCZOS), (x, y + 44))
    im.save(o / 'stage0.png', optimize=True)

def approved(o):
    """direction A with the code fixes: the line-up beside the first drawing, then both crowds"""
    F = RIG['_dirs']['F']; lineup([('A WITH FIXES', F)], o / 'f.png'); l = Image.open(o / 'f.png'); W = l.width; ch = round(W // 2 * 420 / 1300)
    im = Image.new('RGB', (W, l.height + ch + 44), BG[:3]); im.paste(l); d = ImageDraw.Draw(im)
    for i, s in enumerate(('old-market', 'hollow-keep')):
        crowd(s, F, o / f'{s}-F.png'); d.text((i * W // 2 + 16, l.height + 8), f'{s}, widest camera zoom', fill='white', font_size=26)
        im.paste(Image.open(o / f'{s}-F.png').crop((310, 580, 1610, 1000)).resize((W // 2 - 8, ch), Image.LANCZOS), (i * W // 2, l.height + 44))
    im.save(R / 'docs/art/designs/ENEMIES.png', optimize=True)

if __name__ == '__main__':
    o = Path(sys.argv[1]); o.mkdir(parents=True, exist_ok=True); A, B = RIG['_dirs']['A'], RIG['_dirs']['B']
    if '--approved' in sys.argv: approved(o); sys.exit()
    lineup([('A: THE IRON RANKS (your brief, as written)', A), ('B: THE TAKEN (challenge: shape and colour first)', B)], o / 'lineup.png')
    for s in ('old-market', 'hollow-keep'):
        for n, five in (('A', A), ('B', B)): crowd(s, five, o / f'{s}-{n}.png')
    gate(o)
