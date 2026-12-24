"""Stage 6, second look: new walk skeleton (not drawn yet) and the run with its fire side colour-swapped from the ice side. stage6b.png, stage6b.gif"""
import json
from PIL import Image, ImageDraw
import pose, swaptest
W_, R_ = (json.load(open(f'cyc/{k}_kp.json')) for k in ('walk', 'run')); BG = (108, 118, 128)
def cut(im): im = im.convert('RGBA'); im.putdata([(0, 0, 0, 0) if q[:3] in (BG, (70, 78, 86)) else q for q in im.getdata()]); return im
D = {'walk': [cut(pose.dummy(q)) for q in W_], 'run': [Image.open(f'cyc/run{i+1}.png').convert('RGBA') for i in range(8)]}
D['walk_f'] = [cut(pose.dummy(q, flank=True)) for q in W_]; D['run_f'] = [swaptest.flank_im(a, q) for a, q in zip(D['run'], R_)]
for i, a in enumerate(D['run_f']): a.save(f'cyc/run_flank{i+1}.png')
o = Image.new('RGB', (2400, 1200), BG); d = ImageDraw.Draw(o)
for r, (k, n) in enumerate((('walk', 'new walk, ice side'), ('walk_f', 'new walk, fire side'), ('run', 'run, ice side (kept)'), ('run_f', 'run, fire side (new)'))):
    for i, im in enumerate(D[k]):
        s = im.width // 256; a = im.crop((18 * s, 46 * s, 238 * s, 256 * s)).resize((290, 277), Image.LANCZOS); d.line([(i * 300, r * 300 + 288), (i * 300 + 300, r * 300 + 288)], fill=(70, 78, 86)); o.paste(a, (i * 300, r * 300 + 22), a); d.text((i * 300 + 5, r * 300 + 1), f'{n} {i+1}', fill='white', font_size=17)
o.save('stage6b.png')
Z = 2 * 105.6 / 158; w = round(256 * Z); W, H = 1000, 290; F = []; T = {'walk': (3.36, 4.4, 75), 'run': (2.59, 10, 33)}
P = {k: [a.resize((w, w), Image.BILINEAR) for a in v] for k, v in D.items()}
for t in range(150):
    im = Image.new('RGB', (W, H * 2 + 6), (20, 22, 28))
    for c, k in enumerate(('walk', 'run')):
        n, sp, h = T[k]; back = (t // h) % 2; u = t % h; x = W - 170 - u * sp * 2 if back else 170 + u * sp * 2; g = P[k + '_f' * back][int(t / n) % 8]
        s = Image.new('RGB', (W, H), BG); e = ImageDraw.Draw(s); y = H - w - 14 + round(248 * Z); e.rectangle((0, y, W, H), fill=(70, 78, 86))
        for q in range(0, W, 60): e.line([(q, y), (q - 10, H)], fill=(150, 158, 166), width=2)
        if back: g = g.transpose(Image.FLIP_LEFT_RIGHT)
        s.paste(g, (round(x - (138 if back else 118) * Z), H - w - 14), g); e.text((8, 6), 'WALK: new skeleton, not drawn yet' if k == 'walk' else 'RUN: finished art, both sides', fill='white', font_size=20); im.paste(s, (0, c * (H + 6)))
    F.append(im.quantize(64, dither=0))
F[0].save('stage6b.gif', save_all=True, append_images=F[1:], duration=33, loop=0)
