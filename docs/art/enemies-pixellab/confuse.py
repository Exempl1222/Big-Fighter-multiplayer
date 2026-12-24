"""Free check: how alike two types are at game size. Shape = overlap of the black silhouettes (1 = same). Colour = distance between
mean body colours in Lab (under about 20 is close), and from each body to the floor of both mock-up stages."""
import itertools, numpy as np
from PIL import Image
import gate0 as G
def lab(rgb):
    c = np.asarray(rgb, float) / 255; c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    x = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / np.array([.9505, 1, 1.089])
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def mask(f):
    s, fx, fy = G.sprite(f, 1.4); c = Image.new('RGBA', (400, 300)); c.alpha_composite(s, (round(200 - fx), round(260 - fy))); return np.asarray(c)
def body(a): m = a[..., 3] > 200; return lab(a[m][:, :3]).mean(0)
FL = {s: lab(np.asarray(G.SP.render(*[G.json.loads((G.R / f'data/{k}/{s}.json').read_text()) for k in ('stages', 'backdrops')], [700, 1000], False).convert('RGB'))[340:500]).mean((0, 1)) for s in ('old-market', 'hollow-keep')}
N = dict(zip('12345', G.NAMES))
for D in 'ABF':
    M = {f: mask(f) for f in G.RIG['_dirs'][D]}; rows = []
    for a, b in itertools.combinations(M, 2):
        p, q = M[a][..., 3] > 128, M[b][..., 3] > 128; rows.append(((p & q).sum() / (p | q).sum(), np.linalg.norm(body(M[a]) - body(M[b])), N[a[1]] + '/' + N[b[1]]))
    print(D, 'mean shape overlap %.2f, mean colour gap %.0f' % tuple(np.mean([r[:2] for r in rows], 0)))
    for r in sorted(rows, key=lambda r: r[1] - 40 * r[0])[:4]: print('   closest: %-18s overlap %.2f colour %.0f' % (r[2], r[0], r[1]))
    for f in M: print('   %-9s to floor:' % N[f[1]], {s: round(float(np.linalg.norm(body(M[f]) - v))) for s, v in FL.items()})
