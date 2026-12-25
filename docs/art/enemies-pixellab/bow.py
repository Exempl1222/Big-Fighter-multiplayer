"""Set one drawn bow, its string and the nocked arrow on every Marksman frame (free), after picks.py: python3 bow.py marksman [sheet.png]
Same method as sword.py: the bow fist is found in the drawing, the angle is the pose's `aim` (tools/pixellab/moves.py, mock.py for walk and run), fingers go back in front.
Tip to tip it is always 34 game px, the sim's length. Frames grow to 384 wide (64 each side) so no tip is cut off."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw
from sword import K, V, name_of, patches, sheet, skin
INK, DARK, WOOD, LIGHT, WRAP, STRING = (20, 16, 40, 255), (92, 52, 30, 255), (158, 92, 44, 255), (214, 146, 78, 255), (58, 74, 44, 255), (238, 226, 196, 255)
SHAFT, HEAD, FEATHER = (222, 200, 144, 255), (206, 214, 226, 255), (150, 176, 92, 255)
AIM = {'aimWind': -12}  # corrections by eye, by frame: degrees
BOW, PULL = {'jumpRise': (194, 143), 'fallBack': (139, 111)}, {'aimWind': (124, 163)}  # fist centres by eye (256 canvas) where the finder picks the wrong patch: bow hand, string hand
BEHIND = {'tuck', 'lying'}   # the body lies over the bow
def fist(ps, q, side, own):
    (ex, ey), (hx, hy) = q[f'{side} ELBOW'], q[f'{side} ARM']; k = math.dist((ex, ey), (hx, hy)) or 1; want = own or (hx + 5 * (hx - ex) / k, hy + 5 * (hy - ey) / k)
    p = min(ps, key=lambda p: math.dist(p.mean(0)[::-1], want)) if ps else None; gap = math.dist(p.mean(0)[::-1], want) if p is not None else 99
    return (tuple(p.mean(0)[::-1]), p, gap) if gap < 16 else (want, None, gap)
def whole(p, at, a):
    """the fist with its shaded fingers, which the skin test misses"""
    m = np.zeros((256, 256), bool); m[p[:, 0], p[:, 1]] = True; r, g, b = (a[..., i].astype(float) for i in range(3)); Y, X = np.mgrid[0:256, 0:256]
    return m | ((a[..., 3] > 0) & (r > 85) & (b > .5 * r) & (r - g > .22 * r) & ((X - at[0]) ** 2 + (Y - at[1]) ** 2 < 81))
def ring(m): r = m.copy(); r[1:] |= m[:-1]; r[:-1] |= m[1:]; r[:, 1:] |= m[:, :-1]; r[:, :-1] |= m[:, 1:]; return r
def bow(at, deg, hand=None):
    """two 384 x 256 layers: the wood (goes under the bow fist), and the string with the nocked arrow (goes under the string hand)"""
    a = math.radians(deg); c, s = math.cos(a), -math.sin(a); back, half = (17, .46 * K.BW) if hand else (11, .5 * K.BW); half -= 1.5
    P = lambda u, v: (at[0] + c * u - s * v, at[1] + s * u + c * v)
    curve = lambda t, o=0: P(-back * abs(t) ** 1.8 + (3 * max(0, abs(t) - .8) / .2) + o, half * t)   # recurved tips
    im = Image.new('RGBA', (384, 256)); d = ImageDraw.Draw(im); T = [i / 16 for i in range(-16, 17)]
    d.line([curve(t) for t in T], fill=WOOD, width=4, joint='curve'); d.line([curve(t, 1.4) for t in T[2:-2]], fill=LIGHT, width=1); d.line([curve(t, -1.4) for t in T[2:-2]], fill=DARK, width=1)
    d.line([curve(-.2), curve(0), curve(.2)], fill=WRAP, width=5)
    m = np.array(im)[..., 3] > 0; o = np.array(im); o[ring(m) & ~m] = INK; wood = Image.fromarray(o)
    im = Image.new('RGBA', (384, 256)); d = ImageDraw.Draw(im); ends = [curve(-.96), curve(.96)]
    if not hand: d.line(ends, fill=STRING, width=1); return wood, im
    q = math.dist(hand, at); u = ((at[0] - hand[0]) / q, (at[1] - hand[1]) / q); A = lambda k, o=0: (at[0] + u[0] * k - u[1] * o, at[1] + u[1] * k + u[0] * o); H = lambda k, o=0: (hand[0] + u[0] * k - u[1] * o, hand[1] + u[1] * k + u[0] * o)
    ar = Image.new('RGBA', (384, 256)); e = ImageDraw.Draw(ar); e.line([hand, A(13)], fill=SHAFT, width=2); e.polygon([A(21), A(12, 3.5), A(12, -3.5)], fill=HEAD); e.line([H(7), H(15)], fill=FEATHER, width=5)
    m = np.array(ar)[..., 3] > 0; o = np.array(ar); o[ring(m) & ~m] = INK
    d.line([ends[0], hand, ends[1]], fill=STRING, width=1); im.alpha_composite(Image.fromarray(o)); return wood, im
def main():
    PX = dict(K.PX); [PX.update({f'{c}{i}': f}) for c in ('walk', 'run') for i, f in enumerate(K.CYC[c][1], 1)]
    files = sorted(V.glob('*.png'), key=lambda f: list(PX).index(name_of(f))); s = Image.new('RGBA', (7 * 640, -(-len(files) // 7) * 460), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    for i, f in enumerate(files):
        n = name_of(f); im = Image.open(f).convert('RGBA'); assert im.width == 256, 'run picks.py first'
        a = np.array(im); a[a[..., 3] < 128] = 0; a[a[..., 3] > 0, 3] = 255; im = Image.fromarray(a); q = PX[n]; ps = patches(skin(a)); deg, nock = q['_bow']
        at, far, gap = fist(ps, q, 'LEFT', BOW.get(n)); hand, near, gap2 = fist([p for p in ps if p is not far], q, 'RIGHT', PULL.get(n))
        if far is None or (nock and near is None): print(f'{n}: no fist within 16 px of the skeleton hand (bow {gap:.0f}, string {gap2:.0f})')
        w = lambda p: (p[0] + 64, p[1]); wood, front = bow(w(at), AIM.get(n, deg), w(hand) if nock else None); big = Image.new('RGBA', (384, 256))
        if n in BEHIND: big.alpha_composite(wood); big.alpha_composite(front)
        body = Image.new('RGBA', (384, 256)); body.paste(im, (64, 0)); big.alpha_composite(body)
        if n not in BEHIND: big.alpha_composite(wood); big.alpha_composite(front)
        for p, c in ((far, at), (near, hand)):  # fingers over the grip and the string, with their outline
            if p is None: continue
            m = whole(p, c, a); big.paste(im, (64, 0), Image.fromarray(((ring(m) & (a[..., 3] > 0)) * 255).astype(np.uint8)))
        big.save(f); x, y = i % 7 * 640, i // 7 * 460; s.alpha_composite(big.crop((32, 26, 352, 256)).resize((640, 460), 0), (x, y)); d.text((x + 10, y + 6), n, fill='white', font_size=30)
    if sheet: s.convert('RGB').save(sheet, optimize=True)
if __name__ == '__main__': main()
