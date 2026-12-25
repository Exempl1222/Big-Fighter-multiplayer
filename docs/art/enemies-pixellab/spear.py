"""Set the Lancer's spear on every frame (free), after picks.py: python3 spear.py lancer [sheet.png]
The shaft runs through both drawn fists: the skeleton's hands, corrected by eye in NEAR and FAR where PixelLab moved one. Always 84 game px, 74 of them ahead of the rear (near) hand.
The near fist is painted back over the shaft. Frames grow to 384 wide (64 each side) so no point is cut off. One hand on it (`blade`): the angle comes from the pose."""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sheet = sys.argv[2] if len(sys.argv) > 2 else None; marks = '--marks' in sys.argv; sys.argv = [sys.argv[0], sys.argv[1], 'x']
import mock as K
from picks import V, name_of
NEAR, FAR, ANGLE = {'tuck': (200, 197)}, {}, {'defend': 60, 'defendHit': 68}  # frame -> fist centre on the 256 canvas, or the angle, set by eye
PULL = {'stab': 14}  # game px the shaft is drawn back through the hands (owner: the down stab looked too long)
INK, DARK, MID, LIGHT, GOLD, GOLDD, WOOD, WOODL = (20, 16, 40, 255), (112, 128, 158, 255), (186, 200, 220, 255), (242, 248, 255, 255), (222, 176, 58, 255), (150, 104, 36, 255), (98, 62, 42, 255), (146, 98, 62, 255)
R = 7  # radius of a gauntlet fist, canvas px
def spear(at, deg):
    """384 x 256 layer: shaft through `at`, gold collar, leaf point with a light edge and a dark one, ink outline"""
    a = np.zeros((256, 384), int); Y, X = np.mgrid[0:256, 0:384]; c, s = math.cos(math.radians(deg)), -math.sin(math.radians(deg)); u = (X - at[0]) * c + (Y - at[1]) * s; v = -(X - at[0]) * s + (Y - at[1]) * c; n = K.BL - 26
    on = (u >= -K.TAIL) & (u < n) & (abs(v) < 1.7); a[on] = 1; a[on & (v < -.4)] = 2; a[(u >= -K.TAIL) & (u < -K.TAIL + 3) & (abs(v) < 2.3)] = 3; a[(u >= n - 4) & (u < n) & (abs(v) < 3.4)] = 3; a[(u >= n - 1.5) & (u < n) & (abs(v) < 3.4)] = 4
    w = np.where(u < n + 7, 2.5 + (u - n) * .4, 5.3 * (K.BL - u) / 19); p = (u >= n) & (u < K.BL) & (abs(v) < np.maximum(w, .6)); a[p] = 6; a[p & (v < -.7)] = 7; a[p & (v > 1.2)] = 5
    o = np.zeros((256, 384, 4), np.uint8)
    for k, col in ((1, WOOD), (2, WOODL), (3, GOLD), (4, GOLDD), (5, DARK), (6, MID), (7, LIGHT)): o[a == k] = col
    f = a > 0; r = np.zeros_like(f); r[1:] |= f[:-1]; r[:-1] |= f[1:]; r[:, 1:] |= f[:, :-1]; r[:, :-1] |= f[:, 1:]; o[r & ~f] = INK
    return Image.fromarray(o)
def main():
    PX = dict(K.PX); [PX.update({f'{c}{i}': f}) for c in ('walk', 'run') for i, f in enumerate(K.CYC[c][1], 1)]
    files = sorted(V.glob('*.png'), key=lambda f: list(PX).index(name_of(f))); s = Image.new('RGBA', (7 * 384, -(-len(files) // 7) * 300), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    for i, f in enumerate(files):
        n = name_of(f); im = Image.open(f).convert('RGBA'); assert im.width == 256, 'run picks.py first'
        a = np.array(im); a[a[..., 3] < 128] = 0; a[a[..., 3] > 0, 3] = 255; im = Image.fromarray(a); q = PX[n]
        def hand(sd):
            (ex, ey), (hx, hy) = q[f'{sd} ELBOW'], q[f'{sd} ARM']; k = math.dist((ex, ey), (hx, hy)) or 1; return hx + 4 * (hx - ex) / k, hy + 4 * (hy - ey) / k
        h = NEAR.get(n) or hand('RIGHT'); g = FAR.get(n) or hand('LEFT'); two = '_miss' in q
        deg = ANGLE.get(n, math.degrees(math.atan2(h[1] - g[1], g[0] - h[0])) if two else q['_blade'])
        pull = PULL.get(n, 0) / K.SC
        big = Image.new('RGBA', (384, 256)); big.paste(im, (64, 0)); big.alpha_composite(spear((h[0] + 64 - pull * math.cos(math.radians(deg)), h[1] + pull * math.sin(math.radians(deg))), deg)); Y, X = np.mgrid[0:256, 0:256]
        big.paste(im, (64, 0), Image.fromarray((((X - h[0]) ** 2 + (Y - h[1]) ** 2 <= R * R) & (a[..., 3] > 0)).astype(np.uint8) * 255))
        if pull:  # the end pulled back goes behind his head
            c, t = math.cos(math.radians(deg)), -math.sin(math.radians(deg)); big.paste(im, (64, 0), Image.fromarray((((X - h[0]) * c + (Y - h[1]) * t < 0) & (a[..., 3] > 0)).astype(np.uint8) * 255))
        if not marks: big.save(f)
        x, y = i % 7 * 384, i // 7 * 300; z = big.crop((64, 0, 320, 256)) if marks else big; s.alpha_composite(z.resize((384, 384), 0).crop((0, 84, 384, 384)) if marks else z.crop((0, 0, 384, 256)), (x, y)); d.text((x + 6, y + 4), f'{n} {deg:.0f}', fill='white', font_size=16)
        if marks:
            for (px, py), c in ((h, 'red'), (g, 'cyan')): d.ellipse((x + px * 1.5 - 4, y + py * 1.5 - 88, x + px * 1.5 + 4, y + py * 1.5 - 80), outline=c, width=2)
    if sheet: s.convert('RGB').save(sheet, optimize=True)
if __name__ == '__main__': main()
