"""Fire side (her other flank): swap the armour colours of a finished frame by brightness ramp, head and crest untouched. Free.
Her near limbs become the fire half and her far limbs the ice half, which is what you see when she really turns round.
swap(im, keep) - keep = list of polygons that hold their colours (hood, mask, crest)."""
import numpy as np
from PIL import Image, ImageDraw
from tone import AT, ICE, FAT, FIRE
def swap(im, keep=()):
    m = Image.new('L', im.size); d = ImageDraw.Draw(m)
    for p in keep: d.polygon(p, fill=255)
    a = np.array(im.convert('RGBA')); c = a[..., :3].astype(int); r, b = c[..., 0], c[..., 2]; l = c @ np.array([.3, .59, .11]); on = (a[..., 3] > 0) & (np.array(m) == 0) & (l > 24); o = a.copy()
    for sel, at, ramp, g in ((on & (b >= r - 2), FAT, FIRE['dark'], .94), (on & (r > b + 8), AT, ICE['deep'], 1.25)):
        for k in range(3): o[..., k] = np.where(sel, np.interp(l * g, at, [q[k] for q in ramp]), o[..., k])
    return Image.fromarray(o)
A_KEEP = [[(70, 50), (149, 50), (152, 104), (142, 114), (130, 113), (100, 116), (70, 116)], [(128, 111), (142, 126), (139, 129), (126, 113)]]
F_KEEP = [[(70, 50), (180, 50), (180, 116), (142, 118), (128, 121), (110, 116), (70, 116)], [(136, 113), (153, 130), (150, 134), (141, 128), (132, 118)]]
if __name__ == '__main__':
    swap(Image.open('anchor.png'), A_KEEP).save('flank.png'); swap(Image.open('anchor_fire.png'), F_KEEP).save('flank_ice.png')
    W = Image.new('RGB', (2000, 1000), (108, 118, 128))
    for i, p in enumerate(('anchor.png', 'flank.png', 'anchor_fire.png', 'flank_ice.png')):
        a = Image.open(p).crop((66, 60, 216, 254)).resize((750, 970), 0); a = a.crop((0, 0, 700, 970)); W.paste(a, (i * 500 - 30, 10), a)
    W.save('/tmp/claude-0/s/847794908696/scratchpad/z.png')
