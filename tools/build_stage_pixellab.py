"""PixelLab stage art -> looping backdrop layers, floor, props, thumbnail and data/backdrops/<stage>.json.

  python3 tools/build_stage_pixellab.py training-yard      (needs Pillow; then check it in a match)

Source, assets/vendor/pixellab-stages/<stage>/:
  sky, far, middle, near   one POST /create-parallax-background job (512 px wide loops)
  floor                    one /generate-image-v2 picture: slabs, kerb, grass
  props                    /create-1-direction-object with a crop of the background as the style image

A 512 px loop shows twice on the 960 px screen, so each scenery layer is cut at a quiet column and joined to its mirror image: a 1024 px loop
with no visible seam. `shift` then moves the mirror line away from the middle of the stage. The sky is extended upwards for the
zoomed-out camera, and the mountains downwards so no sky shows between them and the hills.
"""
import json
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
EDGE = 2  # clear rows above and below a looping layer: its texture wraps, and without them the bottom row shows as a hairline on top
STAGES = {
    'training-yard': {
        # layer: cut (column with no tree, peak or cloud), shift (px), up / down (px of flat colour added), scroll, y (bottom edge)
        'scenery': {
            'sky': {'cut': 250, 'shift': 130, 'up': 160, 'scroll': 0.03, 'y': 304},
            'far': {'cut': 285, 'shift': 390, 'down': 40, 'scroll': 0.12, 'y': 208},
            'middle': {'cut': 205, 'shift': 270, 'scroll': 0.35, 'y': 304},
            'near': {'scroll': 1, 'y': 304},
        },
        # crop: columns with no crack or joint near them, so the mirror lines do not show; muted towards `tint` so fighters read clearly on it; the slabs cover the fighting depth, the kerb sits just in front of it
        'floor': {'crop': (85, 423), 'tint': (205, 196, 176), 'mix': 0.42, 'contrast': 0.8},
        'ring': {'rx': 330, 'ry': 78, 'inner': (60, 14)},
        # prop: [(centre x from the stage's middle, vendor image)], scale
        'props': [
            ('gate', 0, 1.0), ('banner', -190, 1.0), ('banner_blue', 190, 1.0), ('dummy', -520, 0.75), ('dummy_patched', -350, 0.75),
            ('dummy', 540, 0.75), ('rack', 350, 0.75), ('lantern', -720, 0.62), ('lantern', 720, 0.62),
        ],
    },
    # background only so far: the drawn floor stays until the pixel floor and props are made
    'old-market': {
        'scenery': {
            'sky': {'cut': 250, 'shift': 130, 'up': 170, 'scroll': 0.03, 'y': 314},
            'far': {'cut': 240, 'shift': 300, 'down': 50, 'scroll': 0.12, 'y': 256},
            'middle': {'cut': 272, 'shift': 200, 'scroll': 0.35, 'y': 254},
            'near': {'cut': 300, 'shift': 0, 'scroll': 1, 'y': 314},
        },
    },
}


def row_colour(im: Image.Image, y: int) -> tuple:
    return Counter(im.getpixel((x, y)) for x in range(im.width)).most_common(1)[0][0]


def mirrored(im: Image.Image, cut: int, shift: int) -> Image.Image:
    half = ImageChops.offset(im, -cut, 0)
    out = Image.new('RGBA', (half.width * 2, half.height))
    out.paste(half, (0, 0))
    out.paste(ImageOps.mirror(half), (half.width, 0))
    return ImageChops.offset(out, shift, 0)


def edged(im: Image.Image) -> Image.Image:
    out = Image.new('RGBA', (im.width, im.height + 2 * EDGE))
    out.paste(im, (0, EDGE))
    return out


def scenery(im: Image.Image, o: dict) -> Image.Image:
    im = im.crop((0, im.getbbox()[1], im.width, im.getbbox()[3]))
    if 'cut' in o:
        im = mirrored(im, o['cut'], o['shift'])
    up, down = o.get('up', 0), o.get('down', 0)
    if up or down:
        tall = Image.new('RGBA', (im.width, im.height + up + down), row_colour(im, 0 if up else im.height - 1))
        tall.paste(im, (0, up))
        im = tall
    return edged(im)


def floor(im: Image.Image, o: dict) -> Image.Image:
    rgb = ImageEnhance.Contrast(im.convert('RGB')).enhance(o['contrast'])
    grass = 268  # first grass row: keeps its own colour
    muted = Image.blend(rgb, Image.new('RGB', rgb.size, o['tint']), o['mix'])
    rgb.paste(muted.crop((0, 0, rgb.width, grass)), (0, 0))
    im = mirrored(rgb.crop((o['crop'][0], 0, o['crop'][1], rgb.height)).convert('RGBA'), 0, 0)
    shade = Image.new('RGBA', im.size)
    d = ImageDraw.Draw(shade)
    for y, a in ((0, 80), (6, 55), (12, 32), (18, 14)):  # the fence's shadow, in steps like the rest of the pixel art
        d.rectangle((0, y, im.width, y + 5), fill=(40, 34, 40, a))
    im = Image.alpha_composite(im, shade)
    tall = Image.new('RGBA', (im.width, 480), row_colour(im, im.height - 1))
    tall.paste(im, (0, 0))
    return edged(tall)


def ring(o: dict) -> Image.Image:
    im = Image.new('RGBA', (2 * o['rx'] + 8, 2 * o['ry'] + 8))
    d = ImageDraw.Draw(im)
    cx, cy, chalk = im.width / 2, im.height / 2, (255, 252, 240, 150)
    for rx, ry, w in ((o['rx'], o['ry'], 4), (*o['inner'], 3)):
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), outline=chalk, width=w)
    return im


def recolour_blue(im: Image.Image) -> Image.Image:
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and r > 1.8 * g and r > 1.8 * b:
                px[x, y] = (round(g * 1.1), round(r * 0.55), round(r * 0.95), a)
    return im


def build(stage: str) -> None:
    cfg = STAGES[stage]
    src, out = ROOT / 'assets/vendor/pixellab-stages' / stage, ROOT / 'assets/stages' / stage
    sd = json.loads((ROOT / f'data/stages/{stage}.json').read_text())
    load = lambda n: Image.open(src / f'{n}.png').convert('RGBA')  # noqa: E731
    top, mid = sd['horizonY'], sd['width'] / 2
    images, layers = {}, []
    for name, o in cfg['scenery'].items():
        images[name] = scenery(load(name), o)
        layers.append({'image': name, 'scroll': o['scroll'], 'y': o['y'] + EDGE, 'repeat': True})
    path = ROOT / f'data/backdrops/{stage}.json'
    if 'floor' in cfg:
        images['ground'] = floor(load('floor'), cfg['floor'])
        layers.append({'image': 'ground', 'scroll': 1, 'y': top - EDGE + images['ground'].height, 'repeat': True})
        images['ring'] = ring(cfg['ring'])
        layers.append({'image': 'ring', 'scroll': 1, 'x': mid - images['ring'].width / 2, 'y': top + sd['depth'] / 2 + images['ring'].height / 2})
        for name, dx, k in cfg['props']:
            if name not in images:
                im = recolour_blue(load('banner')) if name == 'banner_blue' else load(name)
                images[name] = im.crop(im.getbbox())
            layers.append({'image': name, 'scroll': 1, 'x': round(mid + dx - images[name].width * k / 2), 'y': top + 5, **({'scale': k} if k != 1 else {})})
    else:
        layers.append(next(l for l in json.loads(path.read_text())['layers'] if l['image'] == 'ground'))
        images['ground'] = Image.open(out / 'ground.png').copy()
    for old in out.glob('*.png'):
        old.unlink()
    for name, im in images.items():
        im.save(out / f'{name}.png', optimize=True)
    r, g, b, _ = row_colour(images['sky'], EDGE)
    data = {'id': stage, 'fill': r << 16 | g << 8 | b, 'layers': layers}
    path.write_text(json.dumps(data, indent=2) + '\n')
    from stage_preview import render
    render(sd, data, [200, sd['width'] - 200], guides=False).convert('RGB').resize((240, 135), Image.LANCZOS).save(out / 'thumb.jpg', quality=88)
    print(f'built {stage}: {len(layers)} layers')


if __name__ == '__main__':
    build(sys.argv[1])
