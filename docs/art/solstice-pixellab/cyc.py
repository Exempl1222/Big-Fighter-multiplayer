"""Stage 4: walk and run skeletons (gait.py, solstice profile) -> cyc/walk_kp.json, cyc/run_kp.json, stage4.png, stage4.gif. Free.
cyc.py [dir with sprite_steps walk/run shots of the current puppet]"""
import json, math, sys
from pathlib import Path
from PIL import Image, ImageDraw
sys.path.insert(0, '../../../tools/pixellab')
import gait, gait_motion as gm, pose
R = Path('../../..'); kp = json.load(open('kp.json'))['anchor']; an = Image.open('anchor.png'); ch = gait.char_def(R, 'solstice'); H = gait.body_h(an, 'solstice')
sc = gait.game_scale(an, ch['rigScale'], 'solstice'); gait.configure('solstice', kp, H); Path('cyc').mkdir(exist_ok=True); D = {}
for kind, sp in (('walk', 4.4), ('run', 10)):
    names, fr = gait.cycle(kind, kp, 256); k = [gait.to_kp(f, kp, 256) for f in fr]; json.dump(k, open(f'cyc/{kind}_kp.json', 'w'))
    per, slip = gm.stance_travel(kind, fr); ticks = per * sc / sp
    lean = [math.degrees(math.atan2(f['NECK'][0] - (f['LEFT HIP'][0] + f['RIGHT HIP'][0]) / 2, -(f['NECK'][1] - (f['LEFT HIP'][1] + f['RIGHT HIP'][1]) / 2))) for f in fr]
    arm = {s: [math.degrees(math.atan2(f[s + ' ELBOW'][0] - f[s + ' SHOULDER'][0], f[s + ' ELBOW'][1] - f[s + ' SHOULDER'][1])) for f in fr] for s in ('RIGHT', 'LEFT')}
    nose = [f['NOSE'][1] for f in fr]; J = ('LEFT LEG', 'RIGHT LEG', 'LEFT KNEE', 'RIGHT KNEE', 'LEFT ARM', 'RIGHT ARM', 'NOSE')
    jump = [max(math.dist(fr[i][j], fr[(i + 1) % 8][j]) for j in J) for i in range(8)]
    print(f"{kind}: step {per*4/H:.2f} x height, {ticks:.2f} ticks a frame, {60*30*2/(ticks*8):.0f} steps/min, lean {min(lean):.0f}..{max(lean):.0f}, ice arm {min(arm['RIGHT']):.0f}..{max(arm['RIGHT']):.0f}, "
          f"fire arm {min(arm['LEFT']):.0f}..{max(arm['LEFT']):.0f}, bob {(max(nose)-min(nose))*sc:.1f} game px, slip {max(map(abs, slip))*sc:.2f} game px, 8->1 jump {jump[7]:.0f} (others {min(jump[:7]):.0f}..{max(jump[:7]):.0f}) spacing {per:.1f}")
    D[kind] = dict(per=per, ticks=ticks, speed=sp, im=[pose.dummy(f) for f in k], names=names)
s = Image.new('RGB', (8 * 256, 512)); d = ImageDraw.Draw(s)
for r, kind in enumerate(D):
    for i, im in enumerate(D[kind]['im']): s.paste(im.resize((256, 256)), (i * 256, r * 256)); d.text((i * 256 + 5, r * 256 + 4), D[kind]['names'][i], fill='white', font_size=17)
s.save('stage4.png')
# fire side (she faces the other way): the same legs, the arms trade places, so the still ice arm is the far one
for kind in D:
    for q in ('arm_side', 'arm_bias', 'elbow_side'):
        v = gait.STYLE[kind].get(q)
        if v: gait.STYLE[kind][q] = {{'LEFT': 'RIGHT', 'RIGHT': 'LEFT'}[a]: b for a, b in v.items()}
    json.dump([gait.to_kp(f, kp, 256) for f in gait.cycle(kind, kp, 256)[1]], open(f'cyc/{kind}_flank_kp.json', 'w'))
if len(sys.argv) > 1:  # game scale x2, 30 fps: top = the real game today, bottom = the new skeleton over a floor that scrolls at her speed
    W, h = 420, 270; out = []; BG = (108, 118, 128); z = sc * 2; w = round(256 * z)
    for t in range(120):
        im = Image.new('RGB', (W * 2 + 6, h * 2 + 6), (20, 22, 28)); d = ImageDraw.Draw(im)
        for c, kind in enumerate(D):
            q = D[kind]; n = 30 if kind == 'walk' else 24; X = c * (W + 6)
            im.paste(Image.open(f'{sys.argv[1]}/{kind}_{t % n:02d}.png').convert('RGB').resize((840, 600)).crop((170 + 150 * c, 165, 170 + 150 * c + W, 165 + h)), (X, 0)); d.text((X + 8, 5), f'{kind.upper()}: in the game today', fill='white', font_size=18, stroke_width=2, stroke_fill='black')
            f = q['im'][int(t / q['ticks']) % 8].resize((w, w)); cell = Image.new('RGB', (W, h), BG); cell.paste(f, (W // 2 - w // 2, h - w - 12)); e = ImageDraw.Draw(cell); g = h - w - 12 + round(248 * z)
            e.rectangle((0, g, W, h), fill=(70, 78, 86)); off = t * q['speed'] * 2
            for x in range(-1, 9): e.line([(x * 60 - off % 60, g), (x * 60 - off % 60 - 12, h)], fill=(150, 158, 166), width=2)
            im.paste(cell, (X, h + 6)); d.text((X + 8, h + 11), f'{kind.upper()}: new skeleton', fill='white', font_size=18)
        out.append(im.quantize(56))
    out[0].save('stage4.gif', save_all=True, append_images=out[1:], duration=33, loop=0)
