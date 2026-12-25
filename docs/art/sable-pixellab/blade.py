"""Set Sable's rapier on the picked cut frames (free) and write them to the vendor pack: python3 blade.py [sheet.png]
The fist is the white glove patch nearest the skeleton's sword hand; the angle is the pose's `blade` in tools/pixellab/moves.py. Hilt, length and colours copy slashWide_1."""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
H = Path(__file__).resolve().parent; R = H.parents[2]; V = R / 'assets/vendor/pixellab-sable'; sys.path[:0] = [str(R / 'tools/pixellab'), str(H.parent / 'enemies-pixellab')]
import moves as M
PICKS = {'cutWind': 'ground_s31/01', 'cut': 'ground_s32/03', 'drawCut': 'ground_s32/05', 'riseWind': 'ground_s31/07', 'rise': 'ground_s31/09', 'airWind': 'air_s31/01', 'airCut': 'air_s31/03'}
P = M.anchor_px(json.load(open(H / 'kp.json')))
INK, DARK, MID, SOFT, LIGHT = (11, 10, 15, 255), (123, 129, 142, 255), (162, 172, 182, 255), (175, 181, 186, 255), (224, 224, 224, 255)
def fist(a, at):
    """centre of the glove pixels within 11 px of the skeleton's hand (two passes, so the disc settles on the glove)"""
    r, g, b, al = (a[..., i].astype(int) for i in range(4)); w = (al > 128) & (np.minimum(np.minimum(r, g), b) > 135); Y, X = np.mgrid[0:256, 0:256]
    for rad in (13, 8, 7):
        m = w & (np.hypot(X - at[0], Y - at[1]) < rad); assert m.sum() > 20, at
        at = (X[m].mean(), Y[m].mean())
    return at
def rapier(at, deg):
    Y, X = np.mgrid[0:256, 0:256]; c, s = math.cos(math.radians(deg)), -math.sin(math.radians(deg))
    u = (X - at[0]) * c + (Y - at[1]) * s; v = -(X - at[0]) * s + (Y - at[1]) * c; a = np.zeros((256, 256), int); L = 55
    q = np.hypot(u / 7.5, (v - .5) / 6.8); a[(q > .80) & (q < 1) & (v > 2) & (u < 5)] = 1  # knuckle bow round the fingers
    cup = (u > 4.5) & (u < 5 + 4.8 * np.sqrt(np.clip(1 - (v / 7) ** 2, 0, 1))) & (abs(v) < 6.6); a[cup] = 2; a[cup & (v < 1)] = 4; a[cup & (v > 4)] = 1
    on = (u >= 9) & (u < L) & (abs(v) < np.where(u < 34, .95, .72)); a[on] = 3; a[on & (u > 26) & (u < 44)] = 4
    o = np.zeros((256, 256, 4), np.uint8)
    for k, col in ((1, DARK), (2, MID), (3, SOFT), (4, LIGHT)): o[a == k] = col
    f = a > 0; r = np.zeros_like(f); r[1:] |= f[:-1]; r[:-1] |= f[1:]; r[:, 1:] |= f[:, :-1]; r[:, :-1] |= f[:, 1:]; o[r & ~f] = INK
    return Image.fromarray(o)
def main():
    s = Image.new('RGB', (4 * 516, 2 * 420), (112, 117, 132)); d = ImageDraw.Draw(s)
    for i, (n, f) in enumerate(PICKS.items()):
        im = Image.open(next((H / 'clips').glob(f + '_*.png'))).convert('RGBA'); spec = M.POSES['sable'][n]; a = np.array(im); a[a[..., 3] < 128] = 0; a[a[..., 3] > 0, 3] = 255; im = Image.fromarray(a)
        at = fist(a, M.solve(spec, P)['RIGHT ARM']); im.alpha_composite(rapier(at, spec[8]['blade'])); im.save(V / f'{n}_1.png'); print(n, [round(q, 1) for q in at], im.getbbox())
        z = im.crop((0, 46, 256, 256)).resize((512, 420), 0); s.paste(z, (i % 4 * 516, i // 4 * 420), z); d.text((i % 4 * 516 + 6, i // 4 * 420 + 4), n, fill='white')
    if len(sys.argv) > 1: s.save(sys.argv[1])
if __name__ == "__main__": main()
