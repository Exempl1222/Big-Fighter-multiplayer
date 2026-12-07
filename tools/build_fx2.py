#!/usr/bin/env python3
"""Build the signature-move effect sprites (second batch) into assets/fx/.

Sources (all CC0, untouched under assets/vendor/):
  kenney-particle-pack/         white-on-black particles  -> white RGB, brightness as alpha (tintable)
  rubberduck-blender-effects/   coloured sprite sheets    -> one frame cut out, kept in colour
  summoning-circles/            black line art on white   -> white RGB, darkness as alpha (tintable)
  slash-effect-collection/      grey slashes with alpha   -> white RGB, shade x alpha as alpha (tintable)

Writes assets/fx/<name>.png, cropped to the visible bounds. Deterministic and rerunnable.
    python3 tools/build_fx2.py
"""
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
V = ROOT / 'assets' / 'vendor'
OUT = ROOT / 'assets' / 'fx'

# name -> (source file, max side px)
KENNEY = {
    'twirl': ('twirl_03', 128),    # tornado swirl
    'zap': ('spark_02', 128),      # electric ball (emp)
    'claws': ('scratch_01', 128),  # three scratches (markPop)
}
# name -> (sheet, cell column, cell row, cell width); cells are 126 px tall, 5 rows
BLENDER = {
    'fire_ring': ('ring_fire', 1, 2, 128),
    'fire_burst': ('explosion_fire', 2, 3, 128),
    'fire_flame': ('flame_fire', 2, 2, 128),
    'wave': ('shockwave_blueish_flame', 1, 2, 128),
}
CELL_H = 126
CIRCLE = {'circle': ('circle7', 256)}
SLASH = {'slash': ('Slash', 256), 'crescent': ('Slash symmetrical', 256), 'lunge': ('Lunge Thrust', 320)}


def save(img: Image.Image, name: str, side: int | None = None) -> None:
    box = img.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox()
    if box:
        img = img.crop(box)
    if side and max(img.size) != side:
        k = side / max(img.size)
        img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    img.save(OUT / f'{name}.png', optimize=True)
    print(f'{name:11s} {img.size}')


def white(alpha: Image.Image) -> Image.Image:
    out = Image.new('RGBA', alpha.size, (255, 255, 255, 0))
    out.putalpha(alpha)
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (src, side) in KENNEY.items():
        lum = Image.open(V / 'kenney-particle-pack' / f'{src}.png').convert('L')
        save(white(lum), name, side)
    for name, (sheet, c, r, cw) in BLENDER.items():
        im = Image.open(V / 'rubberduck-blender-effects' / f'{sheet}.png').convert('RGBA')
        cell = im.crop((c * cw, r * CELL_H, (c + 1) * cw, (r + 1) * CELL_H))
        if name.startswith('fire_'):  # Pyra's flames are green: swap red and green (orange -> lime) so no tint has to muddy them
            red, green, blue, alpha = cell.split()
            cell = Image.merge('RGBA', (green, red, blue, alpha))
        save(cell, name)
    for name, (src, side) in CIRCLE.items():
        dark = ImageChops.invert(Image.open(V / 'summoning-circles' / f'{src}.png').convert('L'))
        # lines only: crush the paper-grey so nothing outside the ink survives
        save(white(dark.point(lambda v: 0 if v < 24 else min(255, v * 2))), name, side)
    for name, (src, side) in SLASH.items():
        im = Image.open(V / 'slash-effect-collection' / f'{src}.png').convert('RGBA')
        shade = im.convert('L')
        save(white(ImageChops.multiply(shade, im.getchannel('A'))), name, side)


if __name__ == '__main__':
    main()
