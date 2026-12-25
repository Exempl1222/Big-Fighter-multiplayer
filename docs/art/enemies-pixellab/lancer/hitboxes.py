"""Free: today's hit boxes (red) and the proposed spear ones (green) over the skeleton hits, true to the sim's px. python3 lancer/hitboxes.py <out.png>"""
import sys, math
from pathlib import Path
OUT = sys.argv[1]; sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.argv = ['mock', 'lancer', 'x']
import mock as K
from PIL import Image, ImageDraw
# x, y (up from his feet), w, h; `lift`: px the airborne drawing sits above the sim's feet
B = [('jab', 'Combo 1, jab', (10, 40, 60, 25), (15, 38, 75, 16)), ('sweep', 'Combo 2, low sweep', (10, 20, 65, 35), (15, 8, 70, 22)), ('stab', 'Combo 3, overhead stab', (5, 20, 75, 50), (20, 18, 82, 34)),
     ('charge', 'Charge', (10, 15, 70, 45), (15, 34, 75, 18)), ('airStab', 'Jump stab', (0, -5, 75, 55), (10, -4, 72, 40)), ('lance', 'Lance Thrust', (20, 35, 110, 24), (20, 30, 110, 16))]
Z = 3.2; f0 = (K.PX['idle1']['LEFT LEG'][0] + K.PX['idle1']['RIGHT LEG'][0]) / 2; W, Hh = 620, 400; o = Image.new('RGB', (W * 3, Hh * 2), (112, 117, 132))
for i, (p, t, a, b) in enumerate(B):
    im = Image.new('RGBA', (W, Hh), (112, 117, 132, 255)); d = ImageDraw.Draw(im, 'RGBA'); X, Y = 170, 360; z = Z * K.SC; m = K.man(K.PX[p]); m = m.resize((round(m.width * z), round(m.height * z)), Image.BILINEAR)
    d.line((0, Y, W, Y), fill=(80, 84, 98)); lift = 14 * Z if p == 'airStab' else 0; im.alpha_composite(m, (max(0, round(X - (f0 + K.PAD) * z)), max(0, round(Y - 248 * z + lift))), (max(0, -round(X - (f0 + K.PAD) * z)), max(0, -round(Y - 248 * z + lift))))
    for (x, y, w, h), c in ((a, (235, 70, 70)), (b, (70, 235, 110))): d.rectangle((X + x * Z, Y - (y + h) * Z, X + (x + w) * Z, Y - y * Z), outline=c + (255,), width=4)
    d.text((10, 8), t, fill='white', font_size=24); d.text((10, 38), f'reach {a[0] + a[2]} to {b[0] + b[2]} px, height {a[3]} to {b[3]}', fill=(226, 230, 240), font_size=18); o.paste(im.convert('RGB'), (i % 3 * W, i // 3 * Hh))
o.save(OUT, optimize=True)
