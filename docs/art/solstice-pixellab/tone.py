"""Armour tones by brightness ramp, free. Ice = blue pixels, fire = orange pixels; the mask keeps its own light tone. tone(im, ice, fire, face)"""
import numpy as np
from PIL import Image
AT = [0, 40, 90, 140, 185, 220, 250]
ICE = {'now': None,
 'darker': [(16, 14, 24), (32, 32, 46), (54, 86, 130), (86, 128, 176), (126, 172, 210), (164, 204, 230), (206, 230, 244)],
 'deep': [(14, 12, 22), (28, 28, 44), (40, 66, 114), (62, 100, 156), (92, 142, 192), (130, 178, 216), (184, 216, 238)]}
FAT = [0, 40, 75, 110, 145, 185, 235]
FIRE = {'now': None, 'dark': [(18, 10, 18), (58, 22, 26), (110, 36, 28), (160, 56, 28), (204, 88, 34), (236, 136, 52), (252, 196, 96)]}
def tone(im, ice='now', fire='now', face=None):
    a = np.array(im.convert('RGBA')); c = a[..., :3].astype(int); r, b = c[..., 0], c[..., 2]; on = a[..., 3] > 0; l = c @ np.array([.3, .59, .11]); o = a.copy()
    blue = on & (b >= r - 2); org = on & (r > b + 12)
    if face:
        y, x = np.mgrid[:a.shape[0], :a.shape[1]]; blue &= ~(((x - face[0]) / face[2]) ** 2 + ((y - face[1]) / face[3]) ** 2 <= 1)
        org &= ~(((x - face[0]) / face[2]) ** 2 + ((y - face[1]) / face[3]) ** 2 <= 1)
    for sel, at, ramp in ((blue, AT, ICE[ice]), (org, FAT, FIRE[fire])):
        if ramp:
            for k in range(3): o[..., k] = np.where(sel, np.interp(l, at, [q[k] for q in ramp]), o[..., k])
    return Image.fromarray(o)
if __name__ == '__main__':
    import sys
    from PIL import ImageDraw, ImageFont
    F = ImageFont.load_default(26); A = Image.open('base/anchor_bright.png'); C = Image.open('base/anchor_fire.png'); K = 2 * 105.6 / 158
    V = [('0  now', 'now', 'now'), ('1  ice darker', 'darker', 'now'), ('2  both darker', 'darker', 'dark'), ('3  ice deepest, fire darker', 'deep', 'dark')]
    W = Image.new('RGB', (1960, 1360), (112, 122, 132)); d = ImageDraw.Draw(W)
    for j, shot in enumerate(sys.argv[1:3]):
        s = Image.open(shot).convert('RGB').crop((560, 530, 1270, 860)); bg = Image.new('RGB', (1960, 330))
        for q in range(3): bg.paste(s if q % 2 == 0 else s.transpose(Image.FLIP_LEFT_RIGHT), (q * 710, 0))
        W.paste(bg, (0, 700 + j * 330))
    for i, (n, ic, fi) in enumerate(V):
        x = i * 490; a = tone(A, ic, fi, (126.5, 106, 6.5, 11)); c = tone(C, ic, fi, (137, 107, 7.5, 11)); a.save(f'base/tone{i}.png'); c.save(f'base/tone{i}_fire.png')
        g = a.crop((66, 60, 186, 254)).resize((400, 647), Image.NEAREST); W.paste(g, (x + 40, 46), g); d.text((x + 14, 8), n, font=F, fill='white')
        for j in range(2):
            for t, dx in ((a, 130), (c, 340)):
                h = t.resize((round(256 * K),) * 2, Image.BILINEAR); W.paste(h, (x + dx - h.width // 2, 700 + j * 330 + 292 - round(248 * K)), h)
    W.save('tones.png')
