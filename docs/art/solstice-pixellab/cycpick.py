"""Stage 6 picks: walk and run for both sides -> cyc/<clip><n>.png, far hands painted in their own element (free); stage6.png sheet, stage6.gif at game speed."""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
import pick
from swaptest import flank_im
SRC = {'walk': 38, 'run': 36}  # the fire side is these frames colour-swapped (swaptest.flank_im), so both sides move alike
FAR = {'walk': 'hu', 'run': 'hu', 'walk_flank': 'hu', 'run_flank': ''}
def far(im, p, what, to):
    m = Image.new('L', (256, 256)); d = ImageDraw.Draw(m); C = pick.capsule; s, e, w = p['LEFT SHOULDER'], p['LEFT ELBOW'], p['LEFT ARM']
    if 'h' in what: C(d, e, w, 12, 255); C(d, w, pick.ext(e, w, 10), 18, 255)
    if 'u' in what: C(d, pick.ext(e, s, -10), e, 11, 255)
    ns, ne, nw = p['RIGHT SHOULDER'], p['RIGHT ELBOW'], p['RIGHT ARM']
    C(d, ns, ne, 14, 0); C(d, ne, pick.ext(ne, nw, 12), 14, 0); hip = [(p['LEFT HIP'][i] + p['RIGHT HIP'][i]) / 2 for i in (0, 1)]
    n = p['NECK']; C(d, n, hip, 27, 0); C(d, (hip[0], hip[1] + 4), (hip[0] - 1, hip[1] + 18), 34, 0)  # chest and skirt are in front of the far arm
    for q in ('RIGHT', 'LEFT'): C(d, p[q + ' HIP'], p[q + ' KNEE'], 16, 0)
    return pick.recolour(im, m, to)
def build():
    out = {}
    for k, seed in SRC.items():
        kp = json.load(open(f'cyc/{k}_kp.json')); fs = sorted(Path(f'clips/{k}_s{seed}').glob('*.png'))[2:]; out[k] = []
        for i, (f, q) in enumerate(zip(fs, kp)):
            a = np.array(Image.open(f).convert('RGBA')); a[..., 3] = np.where(a[..., 3] >= 128, 255, 0); a[a[..., 3] == 0] = 0
            p = {j['label']: (j['x'] * 256, j['y'] * 256) for j in q}; im = Image.fromarray(a)
            if k == 'walk' and i == 2:  # the passing shin came out speckled twice: legs from the first walk (seed 36, same leg skeleton)
                b = np.array(Image.open('clips/walk_s36/04_walk3.png').convert('RGBA')); b[..., 3] = np.where(b[..., 3] >= 128, 255, 0); b[b[..., 3] == 0] = 0; a[179:] = b[179:]; im = Image.fromarray(a)
            if FAR[k] and not (k == 'run' and i > 5): im = far(im, p, FAR[k], 'ice' if 'flank' in k else 'fire')
            im.save(f'cyc/{k}{i+1}.png'); out[k].append(im); g = flank_im(im, q); g.save(f'cyc/{k}_flank{i+1}.png'); out.setdefault(k + '_flank', []).append(g)
    return out
if __name__ == '__main__': build()
