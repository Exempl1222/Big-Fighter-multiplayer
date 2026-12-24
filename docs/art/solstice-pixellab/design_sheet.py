"""Stage 0 gate sheet: designs at true game size (2x screen) on the Ember Shrine floor, their silhouettes, and 3x zooms.
Usage: design_sheet.py <2x screenshot of ember-shrine> <out.png> <round> <head top y per slot, crest excluded>..."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
H = Path(__file__).resolve().parent; R = H.parents[2]
shot, out, rnd, tops = sys.argv[1], sys.argv[2], sys.argv[3], [int(t) for t in sys.argv[4:]]
F = lambda s: ImageFont.load_default(s)
def cast(f, scale, rs):
    return Image.open(R / f'assets/vendor/pixellab-{f}/idle_1.png').convert('RGBA'), 2 * scale * rs, 248
figs = [('Kael', *cast('kael', .55696, 1)), ('Pyra', *cast('pyra', .57895, 1)), ('Tide', *cast('tide', .56774, 1.02))]
for i, t in enumerate(tops):
    im = Image.open(H / f'design/{rnd}_{i}.png').convert('RGBA')
    figs.append((chr(65 + i), im, 2 * 88 * 1.2 / (165 - t), 165))
tile = Image.open(shot).convert('RGB').crop((560, 520, 1270, 880)); W = 2000
S = Image.new('RGB', (W, 360 + 330 + 580), (235, 235, 235)); d = ImageDraw.Draw(S)
for k in range(3): S.paste(tile if k % 2 == 0 else tile.transpose(Image.FLIP_LEFT_RIGHT), (k * 710, 0))
xs = [130, 350, 570, 850, 1160, 1470, 1800]
for (n, im, sc, foot), x in zip(figs, xs):
    b = im.getbbox(); g = im.resize((round(im.width * sc), round(im.height * sc)), Image.LANCZOS)
    cx = round((b[0] + b[2]) / 2 * sc)
    S.paste(g, (x - cx, 320 - round(foot * sc)), g)
    S.paste(Image.new('RGB', g.size, (15, 15, 15)), (x - cx, 640 - round(foot * sc)), g.getchannel('A').point(lambda a: 255 * (a > 110)))
    d.text((x, 340), n, font=F(26), fill=(255, 255, 255), anchor='mm', stroke_width=3, stroke_fill=(0, 0, 0)); d.text((x, 668), n, font=F(26), fill=(60, 60, 60), anchor='mm')
for i in range(len(tops)):
    im = figs[3 + i][1]; g = im.resize((504, 504), Image.NEAREST); x = i * 500
    d.rectangle((x, 690, x + 499, 1270), fill=[(150, 150, 155), (165, 165, 170)][i % 2]); S.paste(g, (x, 740), g); d.text((x + 24, 700), chr(65 + i), font=F(44), fill=(20, 20, 20))
S.save(out)
