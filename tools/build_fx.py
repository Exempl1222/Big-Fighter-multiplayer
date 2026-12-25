#!/usr/bin/env python3
"""Build effect sprites from the vendored Kenney Particle Pack (CC0).

The pack is white-on-black with no alpha; this turns brightness into alpha (white RGB) so the sprites
tint cleanly in Phaser, and shrinks them to 128 px.

Superseded: these sprites are now PixelLab art (tools/build_fx_pixellab.py, PARTICLES). Running this overwrites them,
all but square.png.

Reads  assets/vendor/kenney-particle-pack/<source>.png
Writes assets/fx/<name>.png
    python3 tools/build_fx.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'vendor' / 'kenney-particle-pack'
OUT = ROOT / 'assets' / 'fx'
SIZE = 128

# effect name -> pack sprite
FX = {
    'burst': 'star_06',   # impact star
    'ring': 'circle_02',  # impact shockwave
    'smoke': 'smoke_04',  # puffs, knockdown dust
    'flame': 'flame_05',  # burn embers
    'frost': 'magic_05',  # slow sparkle
    'leaf': 'dirt_01',    # snare debris
    'spark': 'star_04',   # hit sparks
    'glow': 'circle_05',  # projectile halo
    'wisp': 'twirl_02',   # wind aura
    'rune': 'magic_04',   # arcane aura
    'drop': 'trace_06',   # water aura (falling streak)
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, src in FX.items():
        lum = Image.open(SRC / f'{src}.png').convert('L').resize((SIZE, SIZE), Image.LANCZOS)
        out = Image.new('RGBA', lum.size, (255, 255, 255, 0))
        out.putalpha(lum)
        out.save(OUT / f'{name}.png', optimize=True)
        print(f'{name:6s} <- {src}')
    # glitch aura: a plain square (not in the pack), white so it tints like the rest
    Image.new('RGBA', (32, 32), (255, 255, 255, 255)).save(OUT / 'square.png', optimize=True)
    print('square <- generated')


if __name__ == '__main__':
    main()
