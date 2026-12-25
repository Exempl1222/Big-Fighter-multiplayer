"""Direction A with fixes, all in code (free): each type gets its own overall colour, and the Duelist a big crest. python3 fix_a.py -> design/af_1..5.png"""
import numpy as np
from PIL import Image
def load(n): return np.array(Image.open(f'design/{n}.png').convert('RGBA'))
def save(a, n): Image.fromarray(a.astype(np.uint8)).save(f'design/{n}.png')
def split(a):
    c = a[..., :3].astype(float); l = c @ [.3, .59, .11]; sat = c.max(-1) - c.min(-1)
    return c, l, (a[..., 3] > 128) & (l > 38), sat
def ramp(a, sel, stops):
    c, l, _, _ = split(a)
    for k in range(3): a[..., k] = np.where(sel, np.interp(l, [s[0] for s in stops], [s[1][k] for s in stops]), a[..., k])
Y = np.arange(168)[:, None] * np.ones(168); X = Y.T
save(load('a_1'), 'af_1'); save(load('a_2'), 'af_2')
# Duelist: blue from head to foot (cloth and breeches), only helm and greaves iron; the spare design's horsehair crest
a = load('a_3'); c, l, on, sat = split(a); cool = on & (c[..., 2] >= c[..., 0] - 14) & (sat < 60)
ramp(a, cool & (Y > 40) & (Y < 116), [(40, (22, 40, 82)), (90, (40, 88, 160)), (140, (84, 146, 214)), (190, (158, 206, 246))])
ramp(a, on & (c[..., 2] >= c[..., 0] - 14) & (Y >= 116) & (Y < 128) & (X < 58), [(40, (22, 40, 82)), (90, (40, 88, 160)), (140, (84, 146, 214))])  # cape tip
o = load('c_4'); cc, _, _, _ = split(o); blue = (o[..., 3] > 128) & (Y < 46) & (cc[..., 2] > cc[..., 0] + 40) & (X < 104); o[~blue] = 0
cr = Image.fromarray(o); cr = cr.crop(cr.getbbox()); cr = cr.resize((38, 36), Image.NEAREST)
m = Image.new('RGBA', (168, 168)); m.paste(cr, (60, 3)); m = np.array(m); f = m[..., 3] > 128
rim = np.zeros_like(f)
for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): rim |= np.roll(f, (dy, dx), (0, 1))
m[rim & ~f] = (20, 16, 40, 255)
a[(Y < 14)] = 0  # the old thin fin
m[a[..., 3] > 128] = a[a[..., 3] > 128]; save(m, 'af_3')
# Lancer: pale polished plate, brighter violet cloth
a = load('a_4'); c, l, on, sat = split(a); grey = on & (sat < 34); vio = on & (c[..., 2] > c[..., 1] + 25) & (sat >= 26)
ramp(a, grey, [(38, (52, 50, 74)), (80, (112, 114, 138)), (120, (164, 168, 188)), (170, (218, 222, 234))])
ramp(a, vio, [(38, (84, 30, 128)), (70, (142, 62, 200)), (110, (186, 108, 236))]); save(a, 'af_4')
# Marksman: leather and moss, no iron
a = load('c_1'); c, l, on, sat = split(a); ramp(a, on & (sat < 36) & (Y > 44), [(38, (48, 34, 26)), (90, (112, 80, 50)), (140, (166, 126, 80)), (200, (214, 180, 128))]); save(a, 'af_5')
