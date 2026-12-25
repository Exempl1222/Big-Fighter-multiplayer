"""Skeleton gate (free): every pose, the attacks and walk/run as mannequins on the enemy's own bones. python3 mock.py <scrapper|bruiser|duelist|lancer|marksman> <outdir>"""
import json, sys, math
from pathlib import Path
from PIL import Image, ImageDraw
WHO = sys.argv[1]; H = Path(__file__).resolve().parent / WHO; R = H.parents[3]; sys.path[:0] = [str(R / 'tools/pixellab'), str(R / 'tools')]
import moves as M, gait as GT
from fighter_data import char_json
F = f'npc-{WHO}'; kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); body = Image.open(H / 'anchor.png').convert('RGBA'); ch = char_json(F)
SKIN = ((226, 156, 120), (168, 106, 86), (216, 204, 172), (150, 136, 108))
S = M.POSES[F]; PX = {n: M.solve(s, P) for n, s in S.items()}
GT.configure(F, kp, GT.body_h(body, F)); CYC = {k: GT.cycle(k, kp, 256) for k in ('walk', 'run')}
if 'holdOverhead' in PX: CYC['carry'] = GT.carry_cycle(kp, 256, PX['holdOverhead'])  # walking under a crate
SC = GT.game_scale(body, ch['rigScale'], F); INK = (22, 18, 34); SK, SKD, BONE, BONED, GOLD, IRON = (226, 156, 120), (168, 106, 86), (216, 204, 172), (150, 136, 108), (206, 168, 48), (128, 132, 146)
PAD = 64  # side room for a blade
BL = (74 if WHO == 'lancer' else 40) / SC  # canvas px: the sim's blade length; for the spear, from the rear hand to the point
TAIL = 10 / SC  # spear behind the rear hand
for n in S:
    if len(S[n]) > 8 and {'blade', 'shaft'} & set(S[n][8]): PX[n]['_blade'] = S[n][8]['shaft'][0] if 'shaft' in S[n][8] else S[n][8]['blade']
if WHO == 'duelist':  # on the move the sword stays in guard (walk) or level at the hip (run)
    for k, a in (('walk', 32), ('run', 12)):
        for i, f in enumerate(CYC[k][1]): f['_blade'] = a + 5 * math.cos(2 * math.pi * i / 8)
def spear(d, px):
    x, y = px['RIGHT ARM']; a = math.radians(px['_blade']); c, s = math.cos(a), -math.sin(a); at = lambda u, v=0: (x + c * u - s * v, y + s * u + c * v); neck = BL - 26
    d.line([at(-TAIL), at(neck)], fill=INK, width=9); d.line([at(-TAIL + 2), at(neck)], fill=(120, 78, 48), width=5)
    d.polygon([at(neck - 3, -7), at(neck + 7, -8), at(BL), at(neck + 7, 8), at(neck - 3, 7)], fill=(226, 234, 244), outline=INK); d.line([at(neck - 5, -8), at(neck - 5, 8)], fill=GOLD, width=5)
if WHO == 'marksman':
    BW = 34 / SC  # bow, tip to tip, in canvas px: the sim's length
    for n in S: PX[n]['_bow'] = (S[n][8]['aim'], S[n][8].get('nock', 0))
    for k, a in (('walk', -34), ('run', -48)):
        for i, f in enumerate(CYC[k][1]): f['_bow'] = (a + 6 * math.cos(2 * math.pi * i / 8), 0)
def grip(px):
    (x, y), (ex, ey) = px['LEFT ARM'], px['LEFT ELBOW']; q = math.dist((x, y), (ex, ey)) or 1; return x + 5 * (x - ex) / q, y + 5 * (y - ey) / q
def bow(d, px, part):
    """back: the wood, behind the bow fist. front: string and nocked arrow, across the chest and under the near hand"""
    if '_bow' not in px: return
    deg, nock = px['_bow']; a = math.radians(deg); c, s = math.cos(a), -math.sin(a); x, y = grip(px); h = px['RIGHT ARM']; back, half = (17, .46 * BW) if nock else (11, .5 * BW)
    at = lambda u, v: (x + c * u - s * v, y + s * u + c * v); arc = [at(-back * (t / 8) ** 2, half * t / 8) for t in range(-8, 9)]; ends = [arc[0], arc[-1]]
    if part == 'back':
        for w, col in ((8, INK), (4, (196, 128, 62))): d.line(arc, fill=col, width=w, joint='curve')
        if not nock: d.line(ends, fill=(240, 230, 200), width=2)
    elif nock:
        d.line([ends[0], h, ends[1]], fill=(240, 230, 200), width=2); q = math.dist(h, (x, y)); u = ((x - h[0]) / q, (y - h[1]) / q); tip = (x + 13 * u[0], y + 13 * u[1])
        for w, col in ((7, INK), (3, (236, 214, 150))): d.line([h, tip], fill=col, width=w)
        d.polygon([(tip[0] + 8 * u[0], tip[1] + 8 * u[1]), (tip[0] - 5 * u[1], tip[1] + 5 * u[0]), (tip[0] + 5 * u[1], tip[1] - 5 * u[0])], fill=(226, 234, 244), outline=INK)
def sword(d, px):
    if '_blade' not in px: return
    if WHO == 'lancer': return spear(d, px)
    x, y = px['RIGHT ARM']; ex, ey = px['RIGHT ELBOW']; q = math.dist((x, y), (ex, ey)) or 1; x += 5 * (x - ex) / q; y += 5 * (y - ey) / q
    a = math.radians(px['_blade']); c, s = math.cos(a), -math.sin(a); tip = (x + c * BL, y + s * BL)
    d.line([(x - c * 9, y - s * 9), tip], fill=INK, width=9); d.line([(x, y), tip], fill=(226, 234, 244), width=5)
    g = (x + c * 9, y + s * 9); d.line([(g[0] - s * 9, g[1] + c * 9), (g[0] + s * 9, g[1] - c * 9)], fill=INK, width=8); d.line([(g[0] - s * 8, g[1] + c * 8), (g[0] + s * 8, g[1] - c * 8)], fill=GOLD, width=4)
def man(px, black=False):
    SK, SKD, BONE, BONED = (SKIN if WHO == 'scrapper' else ((92, 150, 216), (48, 88, 150), (66, 120, 190), (36, 68, 124)) if WHO == 'duelist' else ((112, 146, 74), (72, 98, 48), (158, 112, 66), (104, 72, 42)) if WHO == 'marksman' else ((204, 208, 226), (112, 114, 140), (168, 104, 214), (100, 56, 142)) if WHO == 'lancer' else ((226, 156, 120), (168, 106, 86), (186, 84, 38), (120, 58, 34)))
    """solid figure: far limbs darker, the near (RIGHT) side in front, fists and feet as blobs, half mask on the face"""
    px = {n: (v if n in ('_blade', '_miss', '_bow') else (v[0] + PAD, v[1])) for n, v in px.items()}; im = Image.new('RGBA', (256 + 2 * PAD, 256)); d = ImageDraw.Draw(im); g = lambda n: px[n]
    def limb(pts, w, c):
        w = round(w * G)
        for ww, cc in ((w + 4, INK), (w, c)):
            for a, b in zip(pts, pts[1:]): d.line([a, b], fill=cc, width=ww)
            for x, y in pts: d.ellipse((x - ww / 2, y - ww / 2, x + ww / 2, y + ww / 2), fill=cc)
    def blob(p, r, c): x, y = p; r = r * (1 + (G - 1) * .5); d.ellipse((x - r - 2, y - r - 2, x + r + 2, y + r + 2), fill=INK); d.ellipse((x - r, y - r, x + r, y + r), fill=c)
    def arm(s, c, w): limb([g(f'{s} SHOULDER'), g(f'{s} ELBOW'), g(f'{s} ARM')], 9, c); limb([g(f'{s} ELBOW'), g(f'{s} ARM')], 8, w); blob(g(f'{s} ARM'), 7, c)
    def leg(s, c, w):
        k, a = g(f'{s} KNEE'), g(f'{s} LEG'); limb([g(f'{s} HIP'), k], 13, c); limb([k, a], 9, w); t = math.atan2(a[1] - k[1], a[0] - k[0]) - math.pi / 2
        q = (a[0] + 13 * math.cos(t) - 5 * math.sin(t), a[1] + 13 * math.sin(t) + 5 * math.cos(t)); limb([(a[0], a[1] + 4) if abs(t) < .9 else a, q if abs(t) > .9 else (a[0] + 13, a[1] + 6)], 7, c)
    bow(d, px, 'back'); arm('LEFT', SKD, BONED); leg('LEFT', SKD, BONED)
    hip = tuple((g('LEFT HIP')[i] + g('RIGHT HIP')[i]) / 2 for i in (0, 1)); limb([g('NECK'), hip], 25, BONE); leg('RIGHT', SK, BONE)
    ears = tuple((g('LEFT EAR')[i] + g('RIGHT EAR')[i]) / 2 for i in (0, 1)); limb([g('NECK'), ears], 9, SK); blob(ears, 14, SK)
    n = g('NOSE'); e = tuple((g('LEFT EYE')[i] + g('RIGHT EYE')[i]) / 2 for i in (0, 1)); limb([e, n], 9, GOLD); blob(g('RIGHT SHOULDER'), 9, IRON); sword(d, px); bow(d, px, 'front'); arm('RIGHT', SK, BONE)
    if black: b = Image.new('RGBA', im.size, (12, 12, 16, 255)); b.putalpha(im.getchannel('A')); return b
    return im
def tile(im, label, sub='', bg=(112, 117, 132)):
    t = Image.new('RGBA', (256, 256), bg + (255,)); d = ImageDraw.Draw(t); d.line((0, 248, 256, 248), fill=(80, 84, 98)); 
    if im.width > 256: b = im.getbbox(); x = min(PAD, max(0, b[0] - 6)) if b[2] - PAD <= 250 else min(b[0] - 4, b[2] - 250); im = im.crop((x, 0, x + 256, 256))
    t.alpha_composite(im); d.text((6, 4), label, fill='white', font_size=17); d.text((6, 25), sub, fill=(214, 218, 230), font_size=13); return t
ROWS = [('Stand, block, get hit', [('idle1', 'Idle', ''), ('idle2', 'Idle breath', ''), ('crouch', 'Crouch', 'landing, get-up'), ('defend', 'Block', ''), ('defendHit', 'Block hit', ''), ('hurt', 'Hurt', ''), ('tuck', 'Roll tuck', 'turned in code x5')]),
 ('Air and ground', [('jumpRise', 'Jump rise', ''), ('jumpApex', 'Jump top', ''), ('jumpFall', 'Jump fall', ''), ('fallBack', 'Knocked back', ''), ('lying', 'Lying', ''), ('getup1', 'Get-up 1', ''), ('getup2', 'Get-up 2', '')]),
 ('Attacks', [('punchWind', 'PUNCH wind-up', 'fist cocked behind the head'), ('punchHit', 'Punch hit', ''), ('kickWind', 'KICK wind-up', 'new: knee up'), ('kickHit', 'Kick hit', ''), ('upperWind', 'UPPERCUT wind-up', 'new: fist on the floor'), ('uppercutHit', 'Uppercut hit', ''), ('flyKick', 'Flying kick', 'new: run + jump attack')])]
ATT = [('Punch', [('punchWind', 2), ('punchHit', 3), ('idle1', 5)]), ('Kick', [('kickWind', 2), ('kickHit', 3), ('idle1', 6)]), ('Uppercut', [('upperWind', 3), ('uppercutHit', 4), ('idle1', 8)])]
TELL, LONG, LOOK = ('idle1', 'punchWind', 'kickWind', 'upperWind', 'defend', 'hurt'), 7, 'Base 4'
G = 1; NOW = 'today: wind-up 2 to 3 ticks'
if WHO == 'bruiser':
    ROWS[0][1].append(('holdOverhead', 'Carry', 'crate held overhead'))
    ROWS[2] = ('Attacks', [('shoveWind', 'SHOVE wind-up', 'new: hands at the chest'), ('pushPalms', 'Shove hit', ''), ('punchWind', 'HAYMAKER wind-up', 'new: arm swung wide back'), ('punchHit', 'Haymaker hit', ''), ('slamWind', 'SLAM wind-up', 'both fists overhead'), ('groundPunch', 'Slam hit', ''), ('stomp', 'Stomp', 'jump attack')])
    ROWS.append(('Charge and items', [('dash', 'CHARGE wind-up', 'head down'), ('lunge', 'Shoulder charge', 'run attack'), ('slashWide', 'Weapon swing', 'sword, spear'), ('throwRelease', 'Throw', '')]))
    ATT = [('Shove', [('shoveWind', 4), ('pushPalms', 3), ('idle1', 5)]), ('Haymaker', [('punchWind', 4), ('punchHit', 3), ('idle1', 6)]), ('Slam', [('slamWind', 5), ('groundPunch', 4), ('idle1', 9)])]
    TELL, LONG, LOOK, G, NOW = ('idle1', 'shoveWind', 'punchWind', 'slamWind', 'dash', 'defend'), 8, 'Approved design', 1.75, 'today: wind-up 4 to 5 ticks'
if WHO == 'duelist':
    ROWS[2] = ('The sword combo', [('thrustWind', '1 THRUST wind-up', 'blade level, drawn back'), ('thrust', '1 Thrust', 'straight lunge'), ('cutWind', '2 RISING CUT wind-up', 'blade low behind him'), ('cutUp', '2 Rising cut', ''), ('chopWind', '3 CHOP wind-up', 'blade over the shoulder'), ('chop', '3 Chop', 'the big finisher')])
    ROWS.append(('Special, running and jumping', [('salute', 'DUEL SLASH wind-up', 'stands tall and salutes'), ('grandCut', 'Duel Slash', 'long sweeping cut'), ('dash', 'CHARGE wind-up', 'blade levelled'), ('fleche', 'Charging thrust', ''), ('airWind', 'JUMP CUT wind-up', ''), ('airCut', 'Jump cut', '')]))
    ATT = [('Combo', [('thrustWind', 2), ('thrust', 3), ('idle1', 5), ('cutWind', 2), ('cutUp', 3), ('idle1', 6), ('chopWind', 3), ('chop', 4), ('idle1', 9)]), ('Duel Slash', [('salute', 8), ('grandCut', 4), ('idle1', 10)])]
    TELL, LONG, LOOK, G, NOW = ('idle1', 'thrustWind', 'cutWind', 'chopWind', 'salute', 'defend'), 5, 'Approved design', 1.15, 'today: combo wind-ups 2 to 3 ticks'
    ROWS[1][1][:] = ROWS[1][1]
if WHO == 'lancer':
    ROWS[2] = ('The spear combo', [('jabWind', '1 JAB wind-up', 'spear drawn back, level'), ('jab', '1 Jab', 'straight, chest high'), ('sweepWind', '2 SWEEP wind-up', 'point low behind him'), ('sweep', '2 Low sweep', 'across the shins'), ('stabWind', '3 STAB wind-up', 'both hands overhead'), ('stab', '3 Overhead stab', 'the big finisher')])
    ROWS.append(('Special, running and jumping', [('lanceWind', 'LANCE THRUST wind-up', 'coils right down'), ('lance', 'Lance Thrust', 'longest reach'), ('dash', 'CHARGE wind-up', 'spear under the arm'), ('charge', 'Spear charge', ''), ('airWind', 'JUMP STAB wind-up', ''), ('airStab', 'Jump stab', '')]))
    ATT = [('Combo', [('jabWind', 2), ('jab', 3), ('idle1', 5), ('sweepWind', 2), ('sweep', 3), ('idle1', 6), ('stabWind', 3), ('stab', 4), ('idle1', 9)]), ('Lance Thrust', [('lanceWind', 8), ('lance', 6), ('idle1', 10)])]
    TELL, LONG, LOOK, G, NOW = ('idle1', 'jabWind', 'sweepWind', 'stabWind', 'lanceWind', 'defend'), 5, 'Approved design', 1.3, 'today: combo wind-ups 2 to 3 ticks'
if WHO == 'marksman':
    ROWS[2] = ('The bow combo', [('snapWind', '1 SNAP SHOT draw', 'from the hip, bow tilted'), ('snap', '1 Snap shot', ''), ('quickWind', '2 QUICK SHOT draw', 'leans away, front leg out'), ('quick', '2 Quick shot', ''), ('powerWind', '3 POWER SHOT draw', 'tall, bow raised, string at the jaw'), ('power', '3 Power shot', 'drops into a wide lunge')])
    ROWS.append(('Special, running and jumping', [('aimWind', 'SHOOT draw', 'one knee down, long level aim'), ('aim', 'Shoot', 'bow tips over'), ('dash', 'SLIDE wind-up', 'near knee up'), ('slide', 'Sliding kick', ''), ('airWind', 'JUMP KICK wind-up', 'knees tucked'), ('airKick', 'Jump kick', 'kicks off, bow clear')]))
    ATT = [('Combo', [('snapWind', 3), ('snap', 2), ('idle1', 5), ('quickWind', 2), ('quick', 2), ('idle1', 5), ('powerWind', 5), ('power', 3), ('idle1', 8)]), ('Shoot', [('aimWind', 8), ('aim', 3), ('idle1', 10)])]
    TELL, LONG, LOOK, G, NOW = ('idle1', 'snapWind', 'quickWind', 'powerWind', 'aimWind', 'defend'), 5, 'Approved design', 1.1, 'today: draws 3, 2 and 5 ticks'
def swing():
    """pack_check's arm measure on the mannequins: real frames come out at about 70% of this and need 12% (25% to pass without a warning)"""
    import numpy as np
    for k in ('walk', 'run'):
        ms = [np.asarray(man(f).getchannel('A')) > 128 for f in CYC[k][1]]; ys = np.nonzero(ms[0].any(1))[0]; h = ys.max() - ys.min(); b = slice(int(ys.min() + .22 * h), int(ys.min() + .6 * h))
        print(f'{k}: arms and torso change {np.mean([(ms[i][b] ^ ms[(i + 1) % 8][b]).sum() / ms[i][b].sum() for i in range(8)]):.0%} a frame (aim for 25%+)')
def slow(fr, w): return [(p, w if (i == 0 or p.endswith('Wind')) and p not in ('salute', 'lanceWind', 'aimWind', 'dash') else t) for i, (p, t) in enumerate(fr)]
def main(o):
    o.mkdir(parents=True, exist_ok=True); bad = [w for n in S for w in M.anatomy(n, S[n], PX[n])]
    for c in CYC.values():  # a two-handed walk or run: the front hand on the shaft, both elbows in range
        for n, q in zip(*c):
            if '_miss' not in q: continue
            for sd in ('LEFT', 'RIGHT'):
                u, f = [math.degrees(math.atan2(q[f'{sd} {b}'][0] - q[f'{sd} {a}'][0], q[f'{sd} {b}'][1] - q[f'{sd} {a}'][1])) for a, b in (('SHOULDER', 'ELBOW'), ('ELBOW', 'ARM'))]
                if (f - u) % 360 > 150: bad.append(f'{n}: {sd} elbow {(f - u) % 360:.0f}')
            if q['_miss'] > 1: bad.append(f"{n}: front hand {q['_miss']:.0f} px off the shaft")
    print('joints:', bad or 'all in human range')
    OUT = PX | {n: q for c in CYC.values() for n, q in zip(*c)}
    out = [f'{n} {j} {round(q[j][0])},{round(q[j][1])}' for n, q in OUT.items() for j in q if j.endswith((' ARM', ' LEG', ' KNEE', ' ELBOW')) and not j.startswith('_') and not (14 <= q[j][0] <= 242 and 12 <= q[j][1] <= 240)]
    print('canvas:', out or 'every hand and foot fits (14 px to spare)')
    swing()
    if WHO == 'marksman':  # the arrow leaves 40 game px up and 30 ahead (shared/src/projectiles.ts)
        for n in ('snap', 'quick', 'power', 'aim'): x, y = grip(PX[n]); print(f'{n}: bow hand {(248 - y) * SC:.0f} game px up, {(x - 122.5) * SC:.0f} ahead (arrow: 40 up, 30 ahead)')
    s = Image.new('RGBA', (8 * 256, len(ROWS) * 300 + len(CYC) * 300 + 250), (44, 47, 58, 255)); d = ImageDraw.Draw(s); y = 0
    for t, row in ROWS:
        d.text((8, y + 10), t, fill='white', font_size=24)
        for i, (n, a, b) in enumerate(row): s.alpha_composite(tile(man(PX[n]), a, b), (i * 256, y + 44))
        y += 300
    s.alpha_composite(tile(body, LOOK, 'the picked look'), (7 * 256, 44 if WHO != 'bruiser' else 344))
    if WHO == 'marksman':  # Wren, the playable archer, for comparison
        for i, (f, t) in enumerate((('idle_1', 'WREN idle'), ('bowFullDraw_1', 'WREN full draw'))): s.alpha_composite(tile(Image.open(R / f'assets/vendor/pixellab-wren/{f}.png').convert('RGBA'), t, 'must not look like him'), ((6 + i) * 256, 644))
    for k in CYC:
        d.text((8, y + 10), {'carry': 'Walk under a heavy item'}.get(k, k.capitalize()) + ' (8 frames)', fill='white', font_size=24)
        for i, (n, f) in enumerate(zip(*CYC[k])): s.alpha_composite(tile(man(f), n), (i * 256, y + 44))
        y += 300
    d.text((8, y + 10), 'The test that matters: wind-up outlines at true crowd size (widest zoom, retina)', fill='white', font_size=24); d.rectangle((0, y + 44, 2048, y + 250), fill=(206, 208, 214)); z = SC * .7 * 2
    for i, n in enumerate(TELL):
        b = man(PX[n], True).resize((round((256 + 2 * PAD) * z), round(256 * z)), Image.BILINEAR); s.alpha_composite(b, (max(0, 40 + i * 330 - round(PAD * z)), y + 230 - round(248 * z) - 14)); d.text((60 + i * 330, y + 222), n, fill=(40, 40, 50), font_size=17)
    s.convert('RGB').save(o / 'skeletons.png', optimize=True)
    # GIF, 30 fps: walk and run over a scrolling floor at game speed, then the attacks at today's timing and with a longer wind-up
    n, frames = 180, []; z = 2 * SC
    img = lambda px: man(px).resize((round((256 + 2 * PAD) * z), round(256 * z)), Image.BILINEAR)
    WR = {k: [img(f) for f in CYC[k][1]] for k in CYC}; PI = {p: img(PX[p]) for p in {q for _, a in ATT for q, _ in a}}
    per = {}
    for k in CYC:
        g = GT.WALK if k != 'run' else GT.RUN; L = [f['LEFT LEG'][0] for f in CYC[k][1]]; ph = [t for t, _ in GT.KEYS['run' if k == 'run' else 'walk']]; ph += [.5 + t for t in ph]
        tr = [L[i] - L[i + 1] for i in range(7) if GT.in_stance(g, ph[i]) and GT.in_stance(g, ph[i + 1])]; per[k] = sum(tr) / len(tr) * SC; v = ch['stats']['walkX' if k != 'run' else 'runX']
        print(f'{k}: planted foot moves {[round(t, 1) for t in tr]} canvas px a frame, uneven by {max(tr) - min(tr):.1f}; step {per[k]:.1f} game px a frame, {v * 1800 / (4 * per[k]):.0f} steps/min')
    for t in range(n):
        im = Image.new('RGB', (960, 560), (112, 117, 132)); d = ImageDraw.Draw(im)
        for j, k in enumerate(('walk', 'run')):
            x0 = j * 480; v = ch['stats']['walkX' if k != 'run' else 'runX']; X = v * t; d.rectangle((x0, 236, x0 + 478, 262), fill=(84, 88, 100))
            for m in range(-1, 14): q = m * 40 - (X * 2) % 40; d.line((x0 + max(0, q), 236, x0 + max(0, min(478, q - 8)), 262), fill=(150, 154, 168), width=2) if 0 < q < 478 else None
            f = WR[k][int(X / per[k]) % 8]; im.paste(f, (x0 + 240 - f.width // 2, 246 - round(248 * z)), f); d.text((x0 + 10, 8), f'{k.upper()} at game speed', fill='white', font_size=18)
        for r, (cap, wind) in enumerate(((NOW, None), (f'option: wind-up {LONG} ticks', LONG))):
            for j, (nm, fr) in enumerate(ATT):
                a = slow(fr, wind) if wind else fr; tot = sum(q for _, q in a) + 14; u = t % tot; pose = 'idle1'
                for p, q in a:
                    if u < q: pose = p; break
                    u -= q
                sp = 480 // len(ATT); x = r * 480 + j * sp; f = PI[pose]; im.paste(f, (x + sp * 7 // 16 - f.width // 2, 520 - round(248 * z)), f); d.text((x + 8, 300), nm, fill='white', font_size=17)
            d.text((r * 480 + 8, 276), cap.upper(), fill=(255, 226, 120), font_size=17); d.line((r * 480, 520, r * 480 + 476, 520), fill=(84, 88, 100), width=2)
        frames.append(im.quantize(64, dither=0))
    frames[0].save(o / 'skeletons.gif', save_all=True, append_images=frames[1:], duration=33, loop=0, optimize=True)
if __name__ == '__main__': main(Path(sys.argv[2]))
