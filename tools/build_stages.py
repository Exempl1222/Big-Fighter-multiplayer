#!/usr/bin/env python3
"""Draw stage backdrops (self-made, flat Kenney-like style) as parallax layers.

Every shape is drawn here with Pillow at 2x and downsampled, so the art is original and needs no licence beyond our own.
Output per stage:
    assets/stages/<id>/<layer>.png
    data/backdrops/<id>.json     layer list read by client/src/render/backdrop.ts (validated in client/test/backdrop.test.ts)
    python3 tools/build_stages.py [stage-id ...]     (needs Pillow; no id = every stage)
    python3 tools/stage_preview.py <stage-id>        in-game camera preview PNGs

Coordinates: world px. A layer's `y` is where its bottom edge sits, `scroll` its parallax factor (1 = moves with the
fighters, 0 = fixed to the screen). The fighting floor spans x 0..width and screen y horizonY..horizonY+depth.
"""
import json
import random
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SS = 2  # supersampling


def rgb(c: int) -> tuple:
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255)


def mix(a: int, b: int, t: float) -> tuple:
    ra, rb = rgb(a), rgb(b)
    return tuple(round(ra[i] + (rb[i] - ra[i]) * t) for i in range(3))


def shade(c: int, k: float) -> tuple:
    return tuple(max(0, min(255, round(v * k))) for v in rgb(c))


class Canvas:
    """RGBA canvas in final px; draws at SS x and downsamples on save."""

    def __init__(self, w: int, h: int):
        self.w, self.h = w, h
        self.img = Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def s(self, pts):
        return [(x * SS, y * SS) for x, y in pts]

    def poly(self, pts, fill, outline=None, width=0):
        self.d.polygon(self.s(pts), fill=fill, outline=outline, width=width * SS)

    def rect(self, x0, y0, x1, y1, fill, r=0, outline=None, width=0):
        box = [x0 * SS, y0 * SS, x1 * SS, y1 * SS]
        if r:
            self.d.rounded_rectangle(box, r * SS, fill=fill, outline=outline, width=width * SS)
        else:
            self.d.rectangle(box, fill=fill, outline=outline, width=width * SS)

    def ellipse(self, x0, y0, x1, y1, fill, outline=None, width=0):
        self.d.ellipse([x0 * SS, y0 * SS, x1 * SS, y1 * SS], fill=fill, outline=outline, width=width * SS)

    def line(self, pts, fill, width):
        self.d.line(self.s(pts), fill=fill, width=max(1, round(width * SS)), joint='curve')

    def save(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        img = self.img.resize((self.w, self.h), Image.LANCZOS)
        if min(self.w, self.h) >= 64:  # 256-colour palette for art (files ~4x smaller); gradient strips (skies) stay full colour
            img = img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        img.save(path, optimize=True)


# ---------------------------------------------------------------------------------------------------------------------
# Training Yard: a walled practice courtyard in late afternoon. Hills and mountains behind, a palisade with dummies.

def builders() -> dict:
    """Stage id -> build(stage, out, rng) returning (fill colour, layer list). Every drawn stage
    is a module tools/stages/<id_with_underscores>.py that exposes `build` (Training Yard: tools/build_stage_pixellab.py)."""
    import importlib
    import sys
    sys.path.insert(0, str(ROOT / 'tools'))
    found = {}
    for f in sorted((ROOT / 'tools' / 'stages').glob('*.py')):
        if f.stem.startswith('_'):
            continue
        found[f.stem.replace('_', '-')] = importlib.import_module(f'stages.{f.stem}').build
    return found


def build(stage_id: str, seed: int = 7):
    import sys
    sys.path.insert(0, str(ROOT / 'tools'))
    stage = json.loads((ROOT / 'data' / 'stages' / f'{stage_id}.json').read_text())
    out = ROOT / 'assets' / 'stages' / stage_id
    fill, layers = builders()[stage_id](stage, out, random.Random(seed))
    data = {'id': stage_id, 'fill': fill, 'layers': layers}
    path = ROOT / 'data' / 'backdrops' / f'{stage_id}.json'
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + '\n')
    # stage-select thumbnail: the in-game wide view, small
    from stage_preview import render
    view = render(stage, data, [80, stage['width'] - 80], guides=False).convert('RGB')
    view.resize((240, 135), Image.LANCZOS).save(out / 'thumb.jpg', quality=85)
    print(f'built {stage_id}: {len(layers)} layers')


if __name__ == '__main__':
    import sys
    for sid in (sys.argv[1:] or list(builders())):
        build(sid)
