"""PixelLab parallax layers -> looping stage backdrop layers.

  python3 tools/build_stage_pixellab.py training-yard      (needs Pillow; then check with a match, and tools/stage_preview.py)

Source: assets/vendor/pixellab-stages/<stage>/{sky,far,middle,near}.png, one POST /create-parallax-background job (512 px wide loops).
A 512 px loop shows twice on the 960 px screen, so each scenery layer is cut at a quiet column and joined to its mirror image: a 1024 px loop
with no visible seam. `shift` then moves the mirror line away from the middle of the stage. The sky is extended upwards for the
zoomed-out camera, and the mountains downwards so no sky shows between them and the hills.
"""
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops, ImageOps

ROOT = Path(__file__).resolve().parent.parent
# layer: cut (column with no tree, peak or cloud), shift (px), up / down (px of flat colour added)
STAGES = {
    'training-yard': {
        'sky': {'cut': 250, 'shift': 130, 'up': 160},
        'far': {'cut': 285, 'shift': 390, 'down': 40},
        'middle': {'cut': 205, 'shift': 270},
        'near': None,
    },
}


def row_colour(im: Image.Image, y: int) -> tuple:
    return Counter(im.getpixel((x, y)) for x in range(im.width)).most_common(1)[0][0]


def build(stage: str) -> None:
    src, out = ROOT / 'assets/vendor/pixellab-stages' / stage, ROOT / 'assets/stages' / stage
    for name, o in STAGES[stage].items():
        im = Image.open(src / f'{name}.png').convert('RGBA')
        im = im.crop((0, im.getbbox()[1], im.width, im.getbbox()[3]))
        if o:
            half = ImageChops.offset(im, -o['cut'], 0)
            im = Image.new('RGBA', (half.width * 2, half.height))
            im.paste(half, (0, 0))
            im.paste(ImageOps.mirror(half), (half.width, 0))
            im = ImageChops.offset(im, o['shift'], 0)
            up, down = o.get('up', 0), o.get('down', 0)
            if up or down:
                tall = Image.new('RGBA', (im.width, im.height + up + down), row_colour(im, 0 if up else im.height - 1))
                tall.paste(im, (0, up))
                if not up:  # keep the ridge line's transparency
                    tall.paste(im, (0, 0))
                im = tall
        im.save(out / f'{name}.png', optimize=True)
        print(name, im.size)


if __name__ == '__main__':
    build(sys.argv[1])
