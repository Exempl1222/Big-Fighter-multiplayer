"""Contact sheet of clips on the full canvas: python3 sheet.py <enemy> <out.png> <clip_sNN> ..."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
H = Path(__file__).resolve().parent / sys.argv[1]; rows = [sorted((H / 'clips' / c).glob('*.png')) for c in sys.argv[3:]]
W = 7; n = sum(-(-len(r) // W) for r in rows); s = Image.new('RGBA', (W * 256, n * 256), (112, 117, 132, 255)); d = ImageDraw.Draw(s); y = 0
for c, r in zip(sys.argv[3:], rows):
    for i, p in enumerate(r):
        X, Y = i % W * 256, y + i // W * 256; im = Image.open(p).convert('RGBA'); d.line((X, Y + 248, X + 256, Y + 248), fill=(80, 84, 98)); s.alpha_composite(im, (X, Y)); d.text((X + 4, Y + 2), f'{c} {p.stem}', fill='white', font_size=15)
    y += -(-len(r) // W) * 256
s.convert('RGB').save(sys.argv[2])
