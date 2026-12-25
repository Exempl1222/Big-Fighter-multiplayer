"""Skeleton gate (free) for Sable's cut drawings, on her own bones: python3 mock.py <outdir>  -> sable-poses.png, sable-moves.gif (now against draft, game timing)"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
H = Path(__file__).resolve().parent; R = H.parents[2]; out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
sys.path[:0] = [str(R / 'docs/art/enemies-pixellab'), str(R / 'tools/pixellab')]; sys.argv = ['mock', 'duelist', 'x']
import mock as K, moves as M
V = R / 'assets/vendor/pixellab-sable'; K.BL = 58; K.G = 1  # rapier: fist to tip, canvas px, measured on slashWide_1
kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); S = M.POSES['sable']
PX = {n: {**M.solve(s, P), '_blade': s[8]['blade']} for n, s in S.items()}
for n in S: print(n, M.anatomy(n, S[n], PX[n]) or 'ok')
FILE = {'idle': 'idle_1', 'lunge': 'lunge_5', 'jump': 'jump_5'}
AIR = 22  # vendor art stands on the floor line; airborne tiles are lifted to match the drafts
def art(pose, up=0):
    im = Image.new('RGBA', (384, 256)); a = Image.open(V / f'{FILE.get(pose, pose + "_1")}.png').convert('RGBA'); im.alpha_composite(a.crop((0, up, 256, 256)), (K.PAD, 0)); return im
def cell(im, label, sub=''):
    t = Image.new('RGBA', (320, 256), (112, 117, 132, 255)); d = ImageDraw.Draw(t); d.line((0, 248, 320, 248), fill=(80, 84, 98)); t.alpha_composite(im.crop((20, 0, 340, 256)))
    d.text((8, 4), label, fill='white', font_size=17); d.text((8, 25), sub, fill=(214, 218, 230), font_size=13); return t
MOVES = [('attack2', 'Second hit', 'cutWind', 'cut'), ('crescentSlash', 'Crescent Slash', 'cutWind', 'cut'), ('riposteStrike', 'Riposte Strike', 'cutWind', 'cut'),
         ('risingEdge', 'Rising Edge', 'riseWind', 'rise'), ('risingSlash', 'Rising Slash', 'riseWind', 'rise'), ('jumpAttack', 'Jump attack', 'airWind', 'airCut'), ('iaido', 'Iaido', None, 'drawCut')]
ch = json.load(open(R / 'data/characters/sable.json'))['moves']
def main():
    rows = [MOVES[0], MOVES[3], MOVES[5], MOVES[6]]; names = ['Side cut: second hit, Crescent, Riposte', 'Rising cut: Rising Edge, Rising Slash', 'Jump cut', 'Iaido']
    s = Image.new('RGBA', (4 * 326, 4 * 262), (30, 32, 40, 255))
    for y, ((mv, _, w, h), n) in enumerate(zip(rows, names)):
        up = AIR if mv == 'jumpAttack' else 0; f = ch[mv]['frames']
        now = [cell(art(f[i]['pose'], up), n if i == 0 else '', 'now: wind-up' if i == 0 else 'now: hit') for i in (0, 1)]
        new = [cell(K.man(PX[w]) if w else art('counterStance'), 'draft wind-up' if w else 'wind-up stays'), cell(K.man(PX[h]), 'draft hit')]
        for x, t in enumerate(now + new): s.paste(t, (x * 326, y * 262))
    s.convert('RGB').save(out / 'sable-poses.png')
    # every move from a rest, at game timing; 30 ticks shown a second
    seqs = []
    for mv, n, w, h in MOVES:
        up = AIR if mv == 'jumpAttack' else 0; fr = ch[mv]['frames']; old, new = [], []
        for i, f in enumerate(fr):
            a = cell(art(f['pose'], up), n, 'now'); b = cell(K.man(PX[(w, h)[i]]) if i < 2 and (w, h)[i] else art(f['pose'], up), '', 'draft'); old += [a] * f['ticks']; new += [b] * f['ticks']
        rest = art('jump' if up else 'idle', up); pad = 45 - len(old); old += [cell(rest, n, 'now')] * pad; new += [cell(rest, '', 'draft')] * pad; seqs.append((old, new))
    fs = []
    for t in range(45):
        g = Image.new('RGB', (4 * 330, 4 * 200), (30, 32, 40))
        for i, (o, n) in enumerate(seqs):
            for j, q in enumerate((o[t], n[t])): g.paste(q.convert('RGB').resize((320, 256)).crop((0, 0, 320, 256)).resize((245, 196)), ((i % 2) * 660 + j * 250, (i // 2) * 200))
        fs.append(g)
    fs[0].save(out / 'sable-moves.gif', save_all=True, append_images=fs[1:], duration=[30, 30, 40] * 15, loop=0)
main()
