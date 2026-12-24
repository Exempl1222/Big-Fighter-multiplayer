"""refined91 -> anchor.png: white sliver behind the hood made dark, dark 1 px outline round the crest rays (free)."""
from PIL import Image
a = Image.open('base/refined91.png').convert('RGBA'); p = a.load(); b = a.copy(); q = b.load()
INK = (24, 14, 22, 255)
for y in range(84, 112):          # sliver: near-white pixels left of the hood
    for x in range(100, 117):
        r, g, bl, al = p[x, y]
        if al and min(r, g, bl) > 190: q[x, y] = INK
for y in range(60, 126):          # crest outline: transparent pixels touching the crest above the shoulders
    for x in range(76, 160):
        if p[x, y][3] < 128 and (y < 112 or x < 104 and y < 113):
            if any(p[x + i, y + j][3] >= 128 for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))): q[x, y] = INK
for y in range(256):
    for x in range(256):
        r, g, bl, al = q[x, y]; q[x, y] = (r, g, bl, 255 if al >= 128 else 0)
b.save('base/anchor_bright.png')
