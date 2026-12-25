"""Set one drawn blade on every frame (free), after picks.py: python3 sword.py duelist [sheet.png]
The fist is found in the drawing (the skin patch nearest the skeleton's near hand), the angle is the pose's `blade` (tools/pixellab/moves.py, mock.py for walk and run).
The blade is always 40 game px, the sim's weapon length. Frames grow to 384 wide (64 each side) so no tip is cut off."""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sheet = sys.argv[2] if len(sys.argv) > 2 else None; sys.argv = [sys.argv[0], sys.argv[1], 'x']
import mock as K
from picks import V, name_of
ANGLE = {'tuck': 176}  # in the roll it lies along his back; corrections by eye, by frame
HAND = {'crouch': (133, 176), 'jumpApex': (122, 153)}   # fist centre by eye (256 canvas), where the finder picks the wrong patch or the fist is hidden
INK, DARK, MID, LIGHT, GOLD, GOLDD, GRIP = (20, 16, 40, 255), (112, 128, 158, 255), (186, 200, 220, 255), (242, 248, 255, 255), (222, 176, 58, 255), (150, 104, 36, 255), (92, 58, 40, 255)
def skin(a):
    r, g, b, al = (a[..., i].astype(int) for i in range(4)); return (al > 128) & (r > 150) & (r - b > 45) & (r - g > 28) & (b > 62) & (g > 80)
def patches(m):
    left = m.copy(); out = []
    while left.any():
        y, x = np.argwhere(left)[0]; st = [(y, x)]; left[y, x] = False; part = []
        while st:
            y, x = st.pop(); part.append((y, x))
            for j in range(max(0, y - 1), min(256, y + 2)):
                for i in range(max(0, x - 1), min(256, x + 2)):
                    if left[j, i]: left[j, i] = False; st.append((j, i))
        if len(part) >= 10: out.append(np.array(part))
    return out
def blade(at, deg):
    """384 x 256 layer: grip through `at` (x, y on it), crossguard, tapered blade with a light edge and a dark one, ink outline"""
    im = Image.new('RGBA', (384, 256)); a = np.zeros((256, 384), int); Y, X = np.mgrid[0:256, 0:384]; c, s = math.cos(math.radians(deg)), -math.sin(math.radians(deg))
    u = (X - at[0]) * c + (Y - at[1]) * s; v = -(X - at[0]) * s + (Y - at[1]) * c; L = K.BL + 6
    a[(u > -9) & (u < 6) & (abs(v) < 1.6)] = 1; a[(u >= -12) & (u <= -9) & (abs(v) < 2.6)] = 2
    w = np.where(u > L - 9, 2.7 * (L - u) / 9, 2.7); on = (u >= 8) & (u < L) & (abs(v) < w); a[on] = 4; a[on & (v < -.7)] = 5; a[on & (v > 1.1)] = 3
    a[(u >= 5) & (u < 8) & (abs(v) < 8.5)] = 2; a[(u >= 7) & (u < 8) & (abs(v) < 8.5)] = 6
    o = np.zeros((256, 384, 4), np.uint8)
    for k, col in ((1, GRIP), (2, GOLD), (3, DARK), (4, MID), (5, LIGHT), (6, GOLDD)): o[a == k] = col
    f = a > 0; r = np.zeros_like(f); r[1:] |= f[:-1]; r[:-1] |= f[1:]; r[:, 1:] |= f[:, :-1]; r[:, :-1] |= f[:, 1:]; o[r & ~f] = INK
    return Image.fromarray(o)
def main():
    PX = dict(K.PX); [PX.update({f'{c}{i}': f}) for c in ('walk', 'run') for i, f in enumerate(K.CYC[c][1], 1)]
    files = sorted(V.glob('*.png'), key=lambda f: list(PX).index(name_of(f))); s = Image.new('RGBA', (8 * 320, -(-len(files) // 8) * 230), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    for i, f in enumerate(files):
        n = name_of(f); im = Image.open(f).convert('RGBA'); assert im.width == 256, 'run picks.py first'
        a = np.array(im); a[a[..., 3] < 128] = 0; a[a[..., 3] > 0, 3] = 255; im = Image.fromarray(a); q = PX[n]; (ex, ey), (hx, hy) = q['RIGHT ELBOW'], q['RIGHT ARM']; k = math.dist((ex, ey), (hx, hy)) or 1
        want = HAND.get(n) or (hx + 5 * (hx - ex) / k, hy + 5 * (hy - ey) / k); ps = patches(skin(a)); near = min(ps, key=lambda p: math.dist(p.mean(0)[::-1], want)) if ps else None
        at = want; gap = 99
        if near is not None: gap = math.dist(near.mean(0)[::-1], want)
        if gap < 16: at = tuple(near.mean(0)[::-1])
        else: print(f'{n}: no fist within 16 px of the skeleton hand ({gap:.0f})')
        big = Image.new('RGBA', (384, 256)); big.paste(im, (64, 0)); big.alpha_composite(blade((at[0] + 64, at[1]), ANGLE.get(n, q['_blade'])))
        if gap < 16:  # fingers over the grip, with their outline
            m = np.zeros((256, 256), bool); m[near[:, 0], near[:, 1]] = True; g = m.copy(); g[1:] |= m[:-1]; g[:-1] |= m[1:]; g[:, 1:] |= m[:, :-1]; g[:, :-1] |= m[:, 1:]
            big.paste(im, (64, 0), Image.fromarray(((g & (a[..., 3] > 0)) * 255).astype(np.uint8)))
        big.save(f); x, y = i % 8 * 320, i // 8 * 230; s.alpha_composite(big.crop((32, 36, 352, 256)), (x, y)); d.text((x + 6, y + 4), n, fill='white', font_size=16)
    if sheet: s.convert('RGB').save(sheet, optimize=True)
if __name__ == '__main__': main()
