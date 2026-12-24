"""Stage 5: two phase 2 (Meltdown) looks, free mockups. phase2.py <ember shot> <watchtower shot> -> stage5.png
melt(im) = option A, a recolour of any finished frame by brightness ramp: the fire half overheats to yellow-white, the ice half frosts over to pale cyan, the mask stays, its cracks burn."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HOT = [(0, (30, 8, 14)), (40, (120, 24, 16)), (75, (214, 62, 16)), (110, (250, 120, 24)), (145, (255, 178, 52)), (185, (255, 226, 120)), (235, (255, 252, 214))]
FROST = [(0, (12, 14, 34)), (40, (26, 46, 92)), (75, (54, 112, 178)), (110, (96, 172, 222)), (145, (150, 214, 242)), (185, (208, 240, 252)), (225, (244, 253, 255))]
def melt(im):
    a = np.array(im.convert('RGBA')); c = a[..., :3].astype(int); r, b = c[..., 0], c[..., 2]; on = a[..., 3] > 0; l = c @ np.array([.3, .59, .11])
    org = on & (r > b + 12); ice = on & (b >= r - 2) & (l > 26) & (l < 214)
    for sel, q in ((org, HOT), (ice, FROST)):
        for k in range(3): a[..., k] = np.where(sel, np.interp(l, [t for t, _ in q], [v[k] for _, v in q]), a[..., k])
    return Image.fromarray(a)
def broken(im):  # option B on idle1 only, painted by hand: rear half of the mask gone, a burning eye in the dark, two ice rays snapped
    im = melt(im); d = ImageDraw.Draw(im); K = (22, 8, 16, 255)
    d.polygon([(121, 97), (126, 96), (125, 99), (127, 101), (125, 104), (127, 107), (124, 110), (125, 113), (122, 112), (120, 108), (120, 101)], fill=K)
    for x, y, f in ((122, 104, (255, 120, 20)), (123, 104, (255, 220, 110)), (124, 104, (255, 250, 210)), (123, 103, (255, 170, 50)), (123, 105, (250, 110, 20)), (121, 105, (180, 40, 16)), (122, 109, (170, 40, 16)), (123, 108, (214, 62, 16))): d.point((x, y), fill=(*f, 255))
    px = im.load()
    for y in range(60, 100):
        for x in range(134, 150):
            if x - (100 - y) * .2 > 131 and y < 90: px[x, y] = (0, 0, 0, 0)
    for y in range(97, 113):
        for x in range(141 + (y % 3), 156): px[x, y] = (0, 0, 0, 0)
    for p, f in (((118, 118), 0), ((117, 121), 1), ((119, 124), 0), ((117, 127), 1), ((118, 130), 2), ((116, 133), 1), ((117, 136), 0), ((115, 139), 1), ((116, 142), 0), ((114, 145), 1)): d.line([p, (p[0] + 1, p[1] + 2)], fill=((255, 178, 52, 255), (255, 226, 120, 255), (250, 120, 24, 255))[f])
    return im
if __name__ == '__main__':
    F = ImageFont.load_default(26); Z = 2 * 105.6 / 158; I = Image.open('picks/idle1.png').convert('RGBA'); L = [Image.open(f'picks/{p}.png').convert('RGBA') for p in ('pushGather', 'cast')]
    V = [('Phase 1 (now)', I, L), ('A  overheated recolour', melt(I), [melt(q) for q in L]), ('B  A + broken mask and crest', broken(I), None)]
    W = Image.new('RGB', (1950, 1360), (108, 118, 128)); d = ImageDraw.Draw(W)
    for i, (n, im, ex) in enumerate(V):
        x = i * 650; g = im.crop((74, 58, 174, 162)).resize((620, 645), Image.NEAREST); W.paste(g, (x + 15, 45), g); d.text((x + 16, 8), n, font=F, fill='white')
        for j, shot in enumerate(sys.argv[1:3]):
            s = Image.open(shot).convert('RGB').crop((560, 530, 1205, 860))
            for t, dx in zip([im] + (ex or []), (110, 300, 480) if ex else (320,)):
                h = t.resize((round(256 * Z),) * 2, Image.BILINEAR); s.paste(h, (dx - h.width // 2, 292 - round(248 * Z)), h)
            W.paste(s, (x, 700 + j * 332))
    W.save('stage5.png')
