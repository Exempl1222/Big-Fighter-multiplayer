"""Free test: which finished ice-side frames become the fire-side frame of the paired move by colour swap. stage6_swap.png"""
import json, math
import numpy as np
from PIL import Image, ImageDraw
import swap, pick, pose
KP = json.load(open('kp.json'))
def flank(name): return flank_im(Image.open(f'picks/{name}.png'), KP[name])
def flank_im(im, kp):
    p = {q['label']: (q['x'] * 256, q['y'] * 256) for q in kp}; im = im.convert('RGBA'); a = np.array(im)
    # head: crest disc round the hood, minus any arm in front of or outside it; whatever is crest or hood keeps its colours
    n, e = p['NOSE'], p['RIGHT EAR']; c = ((n[0] + e[0]) / 2 - 3, (n[1] + e[1]) / 2 - 2); m = Image.new('L', im.size); d = ImageDraw.Draw(m); d.ellipse((c[0] - 42, c[1] - 42, c[0] + 42, c[1] + 42), fill=255)
    N = p['NECK']; H = [(p['LEFT HIP'][i] + p['RIGHT HIP'][i]) / 2 for i in (0, 1)]; pick.capsule(d, pick.ext(H, N, -8), H, 44, 0)
    for s, w in (('LEFT', 13), ('RIGHT', 15)): S, E, W = (p[f'{s} {q}'] for q in ('SHOULDER', 'ELBOW', 'ARM')); pick.capsule(d, S, E, w, 0); pick.capsule(d, E, pick.ext(E, W, 11), w, 0)
    d.ellipse((c[0] - 18, c[1] - 19, c[0] + 18, c[1] + 17), fill=255)
    t = math.radians(-42 + pose.ang(e, n) - pose.ANG0); ray = lambda r: (c[0] + r * math.cos(t), c[1] - r * math.sin(t)); pick.capsule(d, ray(20), ray(36), 11, 255)  # the lowest front spike hangs over the chest
    o = np.array(swap.swap(im)); k = np.array(m) > 0; o[k] = a[k]; return Image.fromarray(o)
if __name__ == '__main__':
    L = [('solsticeEmberCross', 'Frost Jab'), ('solsticeFrostJab', 'Ember Cross'), ('cast', 'Frost bolt'), ('windPalm', 'Fire bolt'), ('solsticeFlareLunge', 'Rime Lock'), ('hurt', 'hurt'), ('jumpApex', 'jump')]
    W = Image.new('RGB', (len(L) * 300, 640), (108, 118, 128)); d = ImageDraw.Draw(W)
    for i, (n, t) in enumerate(L):
        for r, im in enumerate((Image.open(f'picks/{n}.png').convert('RGBA'), flank(n))): a = im.crop((36, 46, 256, 256)).resize((300, 286), Image.LANCZOS); W.paste(a, (i * 300, r * 320 + 28), a)
        d.text((i * 300 + 6, 2), 'have: ' + n.replace('solstice', ''), fill='white', font_size=18); d.text((i * 300 + 6, 322), 'fire side: ' + t, fill='white', font_size=18)
    W.save('stage6_swap.png')
