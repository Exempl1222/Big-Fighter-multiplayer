"""Item sprites: assets/vendor/pixellab-items/ (raw PixelLab objects) -> assets/items/<kind>.png, trimmed at the art's own pixels.

  python3 tools/build_items.py        (needs Pillow)

Weapons point right; the game rotates them into the hand (grip points in client/src/render/itemArt.ts). Kinds that wear out also get
<kind>_1.png (cracked) and <kind>_2.png (badly cracked): cracks are painted only on the item's own pixels, so they never spill off a blade.
The vendor folder also keeps the options that were not picked (crate_dark, rock_moss, net_loose, beer_glass, scroll_torn, sword_short).
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'assets/vendor/pixellab-items', ROOT / 'assets/items'
PLAIN = ['crate', 'barrel', 'rock', 'ball', 'shuriken', 'net', 'potion', 'beer', 'milk', 'scroll', 'sword']
SPEAR_ROW = 85      # the two spears were drawn across both cells: the red-cloth one is below this row
SPEAR_SHAFT = 72    # px of plain shaft (with the end cap) joined to the head half
CRACK, GLINT = (26, 18, 8, 255), (255, 80, 64, 255)

# cracks as polylines in fractions of the sprite's width and height: (level that first shows it, points)
CRACKS = {
    'crate': [(1, [(.30, .16), (.42, .34), (.36, .46), (.52, .62)]), (2, [(.88, .30), (.70, .44), (.76, .58), (.60, .84)]), (2, [(.12, .66), (.28, .72), (.34, .90)])],
    'barrel': [(1, [(.34, .20), (.46, .36), (.38, .48), (.52, .64)]), (2, [(.86, .34), (.70, .48), (.76, .62), (.62, .90)]), (2, [(.10, .60), (.26, .68), (.30, .86)])],
    'sword': [(1, [(.60, .30), (.62, .48), (.60, .56), (.63, .75)]), (2, [(.44, .28), (.47, .5), (.45, .75)]), (2, [(.76, .3), (.74, .5), (.78, .75)])],
    'spear': [(1, [(.86, .1), (.84, .4), (.88, .8)]), (2, [(.50, 0), (.52, .36), (.50, .6)]), (2, [(.30, 0), (.315, .32), (.30, .40), (.32, .6)])],
    'boomerang': [(1, [(.40, .02), (.44, .22), (.41, .30), (.46, .55)]), (2, [(.68, .10), (.64, .34), (.72, .60)]), (2, [(.16, .40), (.24, .60), (.20, .80)])],
}


def load(name: str) -> Image.Image:
    return Image.open(SRC / f'{name}.png').convert('RGBA')


def trim(im: Image.Image) -> Image.Image:
    return im.crop(im.getbbox())


def spear() -> Image.Image:
    left, right = (load(n).crop((0, SPEAR_ROW, 168, 168)) for n in ('spears_left', 'spears_right'))
    x = left.getbbox()[0]
    out = Image.new('RGBA', (SPEAR_SHAFT + 168, left.height))
    out.paste(left.crop((x, 0, x + SPEAR_SHAFT, left.height)), (0, 0))
    out.paste(right, (SPEAR_SHAFT, 0))
    return trim(out)


def cracked(im: Image.Image, kind: str, level: int) -> Image.Image:
    layer = Image.new('RGBA', im.size)
    d = ImageDraw.Draw(layer)
    for at, pts in CRACKS[kind]:
        if at > level:
            continue
        px = [(round(x * (im.width - 1)), round(y * (im.height - 1))) for x, y in pts]
        if level == 2 and at == 1:  # the red warning edge of an item about to break
            d.line([(x + 2, y) for x, y in px], fill=GLINT, width=2)
        d.line(px, fill=CRACK, width=3 if level == 2 else 2)
    out = im.copy()
    out.paste(layer, (0, 0), Image.composite(layer.getchannel('A'), Image.new('L', im.size), im.getchannel('A').point(lambda a: 255 if a > 127 else 0)))
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    art = {k: trim(load(k)) for k in PLAIN}
    art['spear'] = spear()
    art['boomerang'] = trim(load('boomerang').transpose(Image.Transpose.ROTATE_90))  # lies as an arch, one arm to the left (the grip)
    for kind, im in art.items():
        im.save(OUT / f'{kind}.png', optimize=True)
        for level in (1, 2) if kind in CRACKS else ():
            cracked(im, kind, level).save(OUT / f'{kind}_{level}.png', optimize=True)
        print(kind, im.size)


if __name__ == '__main__':
    main()
