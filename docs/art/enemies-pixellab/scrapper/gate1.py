"""Stage 1 gate (free): the four bases large, then beside Kael at game scale on two stages. python3 gate1.py"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import gate0 as G
from PIL import Image, ImageDraw
F = [f'base{i}' for i in range(1, 5)]
for i, f in enumerate(F, 1):
    p = f'docs/art/enemies-pixellab/scrapper/base/b{i}.png'; G.RIG[f] = {'file': p, 'scale': .95, 'top': Image.open(G.R / p).getbbox()[1]}
W = 2000; s = Image.new('RGBA', (W, 700 + 2 * 520), G.BG); d = ImageDraw.Draw(s)
for i, f in enumerate(F):
    im = Image.open(G.R / G.RIG[f]['file']).convert('RGBA').resize((504, 504), 0); s.alpha_composite(im, (i * 500, 30)); d.text((i * 500 + 230, 530), str(i + 1), fill='white', font_size=40)
    b, fx, fy = G.sprite(f, 1.0 * 1.4, black=True); d.ellipse((i * 500 + 330, 545, i * 500 + 460, 690), fill=(206, 208, 214)); s.alpha_composite(b, (round(i * 500 + 395 - fx), round(680 - fy)))
for r, st in enumerate(('old-market', 'hollow-keep')):
    S, K = (json.loads((G.R / f'data/{k}/{st}.json').read_text()) for k in ('stages', 'backdrops')); m = S['width'] / 2; xs = [m - 300, m + 300]
    im = G.SP.render(S, K, xs, False).resize((1920, 1080), Image.LANCZOS); sx, sy, z = G.SP.camera(S, xs)
    for i, (f, x) in enumerate(zip(F[:2] + ['kael'] + F[2:], (-340, -190, 0, 190, 340))):
        X = ((m + x - sx - 480) * z + 480) * 2; Y = ((S['horizonY'] + 70 - sy - 270) * z + 270) * 2; G.put(im, f, X, Y, 2 * z, left=x > 0)
        ImageDraw.Draw(im).text((X, Y + 22), ['1', '2', 'KAEL', '3', '4'][i], fill='white', font_size=26, anchor='mt', stroke_width=3, stroke_fill='black')
    s.paste(im.crop((60, 460, 1860, 928)).resize((W, 520), Image.LANCZOS), (0, 700 + r * 520))
s.convert('RGB').save(G.H / 'scrapper/stage1.png', optimize=True)
