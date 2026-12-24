"""Stage 1 gate sheets: ingame.png (real match shots of Kael and Rook, Solstice pasted in at true scale) and stage1.png (candidates + picked test poses)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
H = Path(__file__).resolve().parent; F = lambda s: ImageFont.load_default(s)
K = 2 * 88 * 1.2 / 158
def fig(p): im = Image.open(H / p).convert('RGBA'); return im.resize((round(256 * K),) * 2, Image.BILINEAR)
T, R = 'clips/test_s32/', 'clips/fire_s32/'
rows = []
for shot, name in ((sys.argv[1], 'Ember Shrine'), (sys.argv[2], 'Watchtower Road')):
    s = Image.open(shot).convert('RGB')
    for p, x in (('anchor.png', 760), (T + '04_pushGather.png', 1010), (R + '01_emberCross.png', 1240)):
        g = fig(p); s.paste(g, (x - g.width // 2, 822 - round(248 * K)), g)
    s = s.crop((230, 530, 1730, 860)); ImageDraw.Draw(s).text((12, 8), name, font=F(28), fill='white', stroke_width=3, stroke_fill='black'); rows.append(s)
o = Image.new('RGB', (1500, 664)); [o.paste(r, (0, i * 334)) for i, r in enumerate(rows)]; o.save(H / 'ingame.png')
P = ['anchor.png', T + '01_punchHit.png', R + '01_emberCross.png', R + '03_uppercutHit.png', T + '04_pushGather.png', T + '03_pushPalms.png', R + '05_castUp.png', R + '06_groundRaise.png', T + '08_powerBurst.png', T + '07_holdOverhead.png',
     T + '10_hurt.png', R + '13_crouch.png', T + '12_recoverLow.png', R + '10_cinderSweep.png', T + '14_dive.png']
N = ['base', 'Frost Jab', 'Ember Cross', 'Thermal Upper', 'Rime Lock wind-up', 'Rime Lock', 'Pillar of Ash', 'Equinox raise', 'phase roar', 'carry (overhead)', 'hurt', 'crouch', 'landing', 'Cinder Sweep', 'jump attack']
W = 5 * 400; o = Image.new('RGB', (W, 290 + 3 * 400), (112, 122, 132)); d = ImageDraw.Draw(o)
for i in range(8):
    k = ('whole', 'crack')[i // 4] + str(i % 4 + 1); im = Image.open(H / f'base/{k}.png').convert('RGBA').resize((250, 250), Image.LANCZOS); o.paste(im, (i * 250, 34), im)
    d.text((i * 250 + 8, 4), f'{i + 1}' + ('  picked' if i == 6 else ''), font=F(24), fill='white')
for i, (p, n) in enumerate(zip(P, N)):
    x, y = i % 5 * 400, 290 + i // 5 * 400; im = Image.open(H / p).convert('RGBA').resize((400, 400), Image.LANCZOS)
    d.line([(x, y + 388), (x + 396, y + 388)], fill=(80, 88, 96)); o.paste(im, (x, y), im); d.text((x + 8, y + 6), n, font=F(24), fill='white')
o.save(H / 'stage1.png')
