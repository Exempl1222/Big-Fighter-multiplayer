"""Paint blue armour orange inside a polygon (free), by brightness rank onto the anchor's own fire ramp. firearm.py <in> <out> x,y x,y x,y ..."""
import sys, colorsys
import numpy as np
from PIL import Image, ImageDraw
RAMP = [(24, 14, 22), (92, 30, 28), (150, 45, 30), (205, 72, 28), (240, 110, 32), (252, 160, 48), (255, 214, 92), (255, 240, 170)]
AT = [0, 60, 95, 125, 155, 185, 215, 250]
def paint(im, polys):
    im = im.convert('RGBA'); m = Image.new('L', im.size); d = ImageDraw.Draw(m)
    for p in polys: d.polygon(p, fill=255)
    a = np.array(im); sel = (np.array(m) > 0) & (a[..., 3] > 0) & (a[..., 2].astype(int) >= a[..., 0].astype(int) - 4)
    l = a[..., :3].astype(float) @ (.3, .59, .11)
    if sel.any(): l = np.clip(l * 215 / max(120, np.percentile(l[sel], 95)), 0, 255)
    for c in range(3): a[..., c] = np.where(sel, np.interp(l, AT, [r[c] for r in RAMP]), a[..., c])
    a[..., 3] = np.where(a[..., 3] >= 128, 255, 0); return Image.fromarray(a.astype('uint8'))
if __name__ == '__main__':
    paint(Image.open(sys.argv[1]), [[tuple(map(int, p.split(','))) for p in sys.argv[3:]]]).save(sys.argv[2])
