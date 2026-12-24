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
        'floor': {'crop': (85, 423), 'tint': (205, 196, 176), 'mix': 0.42, 'contrast': 0.8, 'soil': 268},
        'ring': {'rx': 330, 'ry': 78, 'inner': (60, 14)},
        # prop: [(centre x from the stage's middle, vendor image)], scale
        'props': [
            ('gate', 0, 1.0), ('banner', -190, 1.0), ('banner_blue', 190, 1.0), ('dummy', -520, 0.75), ('dummy_patched', -350, 0.75),
            ('dummy', 540, 0.75), ('rack', 350, 0.75), ('lantern', -720, 0.62), ('lantern', 720, 0.62),
        ],
    },
    'old-market': {
        'scenery': {
            'sky': {'cut': 250, 'shift': 130, 'up': 170, 'scroll': 0.03, 'y': 314},
            'far': {'cut': 240, 'shift': 300, 'trim': 3, 'down': 53, 'scroll': 0.12, 'y': 256},
            # one strip wider than the camera ever sees at this scroll (1520 px), so no house repeats on screen
            'middle': {'strip': 'town', 'scroll': 0.35, 'x': -203, 'y': 314},
            # openings (centre from the stage's middle, width): the oasis shows through the first, the arch stands in the second
            'near': {'cut': 300, 'shift': 0, 'scroll': 1, 'y': 314, 'gaps': [(0, 300), (690, 84)]},
        },
        'town': {
            'width': 1660, 'row_y': 60,  # houses stand this far above the strip's bottom, on sand
            'haze': ((240, 214, 178), 0.2),
            'rows': [(0, 640, 130, False), (1045, 1660, 60, True)],  # from, to, first source column, mirrored
            # (image, centre x in the strip, height of its foot above the strip's bottom, scale)
            'pieces': [('balcony_house', 130, 54, 0.8), ('hall', 395, 50, 0.86), ('shade_house', 610, 52, 0.8), ('tower', 1068, 54, 0.9),
                       ('balcony_house', 1290, 54, 0.74), ('shade_house', 1560, 52, 0.76), ('oasis', 830, 4, 1.0)],
        },
        'floor': {'rows': (0, 15, 45, 75, 103, 132, 161, 190, 220, 248), 'tint': (205, 192, 170), 'mix': 0.3, 'contrast': 0.8, 'soil': 248},
        'props': [
            ('arch', 690, 1.15), ('lantern_post', -580, 0.8), ('well', -705, 0.75), ('stall_spice', -450, 0.85), ('sacks', -335, 0.6),
            ('stall_fruit', -205, 0.85), ('stall_fabric', 205, 0.85), ('lantern_post', 325, 0.8), ('stall_pottery', 450, 0.85), ('sacks', 565, 0.5),
        ],
    },
    # walk: the source columns a strip runs through, turning round at each number (no mirror halves; put a piece over the turns).
    # pieces: (image, px from the stage's middle as seen with the camera centred, world y of its foot, scale (minus = flipped), haze)
    'harbour-docks': {
        'haze': (205, 222, 228),
        'scenery': {
            'sky': {'walk': [90, 1300, 1000, 1700], 'up': 190, 'scroll': 0.03, 'y': 334},
            'far': {'walk': [120, 860, 560, 1500], 'scroll': 0.08, 'y': 147},
            'middle': {'walk': [290, 1010, 700, 1900], 'scroll': 0.3, 'y': 334, 'pieces': [
                ('lighthouse', 285, 192, 0.9, 0.25), ('fishing_boat', 90, 208, 0.62, 0.15), ('ship', 455, 262, 1.0, 0.1), ('fishing_boat', -560, 215, -0.55, 0.2),
                ('wharf', -240, 268, 1.0, 0.1), ('stilt_house', -455, 272, 1.0, 0.1), ('ship', 720, 200, -0.55, 0.3)]},
            'near': {'loop': True, 'scroll': 1, 'y': 334},
        },
        'crops': {'wharf': (0, 0, 400, 168), 'fishing_boat': (0, 36, 168, 168)},
        'floor': {'crop': (150, 420), 'scale': 0.85, 'tint': (186, 160, 128), 'mix': 0.35, 'contrast': 0.8, 'soil': 256, 'slide': (23, 59, 93, 128, 162, 196)},
        'props': [('crane', -335, 1.25), ('crates', -180, 0.75), ('nets', -620, 0.75), ('winch', 395, 0.75), ('crates', 545, -0.6), ('nets', 215, 0.62),
                  ('crane', 760, -1.05), ('winch', -820, -0.7), ('crates', 910, 0.7)],
    },
    'watchtower-road': {
        'haze': (190, 208, 208),
        'scenery': {
            'sky': {'walk': [90, 1700], 'up': 190, 'scroll': 0.03, 'y': 284},
            'far': {'walk': [215, 1020, 760, 1700], 'down': 60, 'scroll': 0.12, 'y': 257},
            'middle': {'walk': [330, 2000], 'taller': 160, 'scroll': 0.35, 'y': 283, 'pieces': [
                ('tower', -122, 262, 1.25, 0.1), ('young_pines', -330, 246, 1.0, 0.1), ('young_pines', 330, 250, -0.8, 0.15), ('young_pines', 560, 246, 1.15, 0.05)]},
            'near': {'loop': True, 'scroll': 1, 'y': 284},
        },
        'floor': {'crop': (0, 512), 'scale': 1.2, 'tint': (172, 148, 120), 'mix': 0.5, 'contrast': 0.8, 'soil': 236, 'fade': 60},
        'props': [('signpost', 50, 0.85), ('target', 215, 0.8), ('target', 335, 0.65), ('weapon_rack', -330, 0.75), ('boulders', -570, 0.85), ('tent', 545, 0.95),
                  ('boulders', 730, -0.6), ('target', -725, 0.75)],
    },
    'ember-shrine': {
        'haze': (112, 52, 50),
        'scenery': {
            'sky': {'walk': [100, 1700], 'up': 190, 'scroll': 0.03, 'y': 304, 'pieces': [('moon', -300, 150, 0.85, 0.12)]},
            'far': {'walk': [230, 930, 700, 1700], 'down': 60, 'scroll': 0.1, 'y': 236},
            'volcano': {'scroll': 0.18, 'y': 304, 'pieces': [('volcano', 0, 282, 1.15, 0)]},
            'middle': {'walk': [240, 790, 560, 1700], 'scroll': 0.35, 'y': 269, 'pieces': [
                ('spire', -265, 236, 0.95, 0.05), ('spire', 235, 240, -0.7, 0.05), ('spire', -520, 240, 0.7, 0.1), ('arcane_ring', -375, 150, 0.6, 0), ('arcane_ring', 400, 172, 0.7, 0)]},
            'near': {'loop': True, 'scroll': 1, 'y': 339},  # its kerb goes under the floor
        },
        'floor': {'crop': (0, 512), 'tint': (134, 124, 148), 'mix': 0.42, 'contrast': 0.85, 'soil': 250, 'copy_rows': (86, 158, 158, 222), 'slide': (18, 52, 86, 121, 157, 190, 222)},
        'props': [('shrine', 330, 1.25), ('brazier', 205, 0.72), ('brazier', 455, 0.72), ('fire_banner', -190, 0.85), ('fire_banner', -430, 0.85), ('rune_pillar', -310, 0.8),
                  ('lantern', -60, 0.62), ('lantern', 95, 0.62), ('rune_pillar', 590, -0.72), ('brazier', -560, 0.72)],
    },
    'hollow-keep': {
        'haze': (152, 138, 162),
        'scenery': {
            'sky': {'walk': [60, 1700], 'up': 190, 'scroll': 0.03, 'y': 314},
            'far': {'walk': [245, 960, 720, 1800], 'trim': 12, 'down': 50, 'scroll': 0.1, 'y': 244},
            'keep': {'scroll': 0.2, 'y': 314, 'pieces': [('keep', -95, 270, 1.08, 0.12), ('glitch', 40, 90, 1.0, 0), ('glitch', -290, 130, 0.8, 0)]},
            'middle': {'walk': [225, 760, 560, 1900], 'scroll': 0.35, 'y': 314, 'pieces': [('glitch', 330, 170, 0.9, 0)]},
            'near': {'loop': True, 'scroll': 1, 'y': 314},
        },
        'floor': {'crop': (60, 440), 'tint': (128, 124, 146), 'mix': 0.35, 'contrast': 0.8, 'soil': 266, 'slide': (16, 44, 74, 107, 142, 184, 241)},
        'props': [('door', 175, 1.05), ('torch', 65, 0.8), ('torch', 285, 0.8), ('crown_banner', -120, 0.85), ('statue', -290, 0.85), ('crown_banner', -440, 0.85),
                  ('torch', -560, 0.8), ('statue', 480, -0.85), ('crown_banner', 620, 0.85), ('torch', 740, 0.8), ('door', -720, 0.95)],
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
    """One background layer with its top and bottom extended; mirrored into a 1024 px loop when it has a `cut`."""
    im = im.crop((0, im.getbbox()[1], im.width, im.getbbox()[3] - o.get('trim', 0)))
    if 'taller' in o:
        tall = Image.new('RGBA', (im.width, im.height + o['taller']))
        tall.paste(im, (0, 0))
        tall.paste(im, (0, o['taller']))
        im = tall
    if 'cut' in o:
        im = mirrored(im, o['cut'], o['shift'])
    up, down = o.get('up', 0), o.get('down', 0)
    if up or down:
        tall = Image.new('RGBA', (im.width, im.height + up + down), row_colour(im, 0 if up else im.height - 1))
        tall.paste(im, (0, up))
        im = tall
    return im if 'walk' in o else edged(im)


def walked(im: Image.Image, turns: list, width: int) -> Image.Image:
    """Lay the looping picture out by walking along its columns, turning round at each entry of `turns`."""
    out = Image.new('RGBA', (width, im.height))
    x = 0
    for a, b in zip(turns, turns[1:]):
        run = Image.new('RGBA', (abs(b - a), im.height))
        for sx in range(-(min(a, b) % im.width), run.width, im.width):
            run.paste(im, (sx, 0))
        out.paste(run if b > a else ImageOps.mirror(run), (x, 0))
        x += run.width
    assert x >= width, f'walk covers {x} of {width} px'
    return out


def glitch() -> Image.Image:
    """Echo's broken-signal shards: offset magenta and cyan slabs."""
    im = Image.new('RGBA', (76, 46))
    d = ImageDraw.Draw(im)
    for x, y, w, h, c in ((10, 4, 26, 5, 0), (4, 11, 20, 4, 1), (34, 14, 30, 6, 0), (28, 22, 22, 4, 1), (52, 26, 18, 4, 0), (14, 32, 16, 4, 0), (24, 38, 26, 5, 1)):
        d.polygon([(x + h, y), (x + w + h, y), (x + w, y + h), (x, y + h)], fill=((214, 74, 158, 215), (92, 214, 214, 215))[c])
    return im


def strip(load, cfg: dict, name: str, o: dict, sd: dict) -> tuple[Image.Image, int]:
    """A picture as wide as the camera can ever see at this scroll, with one-off pieces on it. Returns it and its world x."""
    x0, x1 = -215, round(1166 + (sd['width'] - 1166) * o['scroll'] + 25)  # camera reach at the widest zoom (0.7)
    centre = (sd['width'] / 2 - 480) * o['scroll'] + 480 - x0
    top = -230
    im = Image.new('RGBA', (x1 - x0, o['y'] - top))
    if 'walk' in o:
        base = walked(scenery(load(name), o), o['walk'], im.width)
        im.alpha_composite(base, (0, max(0, im.height - base.height)), (0, max(0, base.height - im.height)))
    for piece, dx, foot, k, haze in o.get('pieces', []):
        p = glitch() if piece == 'glitch' else load(piece)
        p = p.crop(cfg.get('crops', {}).get(piece, (0, 0, *p.size)))
        p = p.crop(p.getbbox())
        p = p.resize((round(p.width * abs(k)), round(p.height * abs(k))), Image.LANCZOS)
        p = ImageOps.mirror(p) if k < 0 else p
        tinted = Image.blend(p.convert('RGB'), Image.new('RGB', p.size, cfg['haze']), haze)
        tinted.putalpha(p.getchannel('A'))
        layer = Image.new('RGBA', im.size)
        layer.paste(tinted, (round(centre + dx - p.width / 2), foot - top - p.height))
        im = Image.alpha_composite(im, layer)
    return edged(im), x0


def town(load, o: dict) -> Image.Image:
    """One wide picture: sand, two runs of the generated house row, then the one-off buildings and the oasis over the joins."""
    row = load('middle')
    row = row.crop(row.getbbox())
    im = Image.new('RGBA', (o['width'], 260))
    h = im.height
    im.paste(row_colour(load('floor'), 270), (0, h - o['row_y'] - 4, im.width, h))
    for x0, x1, start, flip in o['rows']:
        run = Image.new('RGBA', (x1 - x0, row.height))
        for x in range(-start, run.width, row.width):
            run.alpha_composite(row, (max(x, 0), 0), (max(-x, 0), 0))
        im.alpha_composite(ImageOps.mirror(run) if flip else run, (x0, h - o['row_y'] - row.height))
    for name, x, foot, k in o['pieces']:
        p = load(name)
        p = p.crop(p.getbbox())
        p = p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS)
        if name != 'oasis':
            hazy = Image.blend(p.convert('RGB'), Image.new('RGB', p.size, o['haze'][0]), o['haze'][1])
            hazy.putalpha(p.getchannel('A'))
            p = hazy
        im.alpha_composite(p, (x - p.width // 2, h - foot - p.height))
    return edged(im)


def wall(im: Image.Image, width: int, gaps: list) -> Image.Image:
    """The looping wall laid out across the whole stage with openings cut in it."""
    out = Image.new('RGBA', (width, im.height))
    for x in range(0, width, im.width):
        out.paste(im, (x, 0))
    for dx, w in gaps:
        x = round(width / 2 + dx - w / 2)
        out.paste((0, 0, 0, 0), (x, 0, x + w, out.height))
    return out


def joint_to_joint(src: Image.Image, im: Image.Image, rows: tuple) -> Image.Image:
    """Cobbles: cut every row of stones at a sandy joint on both sides (and stretch it a little to one width), so mirroring never merges two
    stones. `rows` are the y of the joints between the rows; the joints are the columns where red most exceeds blue."""
    out = im.crop((26, 0, 486, im.height))
    for y0, y1 in zip(rows, rows[1:]):
        q = (y1 - y0) // 4
        band = src.crop((0, y0 + q, src.width, y1 - q))
        warm = [sum(r - b for r, _, b in (band.getpixel((x, y)) for y in range(band.height))) for x in range(band.width)]
        left, right = max(range(0, 85), key=warm.__getitem__), max(range(427, 512), key=warm.__getitem__)
        out.paste(im.crop((left, y0, right + 1, y1)).resize((out.width, y1 - y0), Image.LANCZOS), (0, y0))
    return out


def floor(im: Image.Image, o: dict) -> Image.Image:
    """`soil` is the first grass or sand row: it keeps its own colour."""
    rgb = ImageEnhance.Contrast(im.convert('RGB')).enhance(o['contrast'])
    muted = Image.blend(rgb, Image.new('RGB', rgb.size, o['tint']), o['mix'])
    mask = Image.new('L', rgb.size)
    for y in range(o['soil']):  # `fade`: rows over which the muting dies out (floors without a kerb)
        mask.paste(round(255 * min(1, (o['soil'] - y) / o.get('fade', 1))), (0, y, rgb.width, y + 1))
    rgb.paste(muted, (0, 0), mask)
    if 'copy_rows' in o:  # paint over a flaw with cleaner rows, flipped so it does not read as a copy
        y0, y1, to0, to1 = o['copy_rows']
        rgb.paste(ImageOps.mirror(rgb.crop((0, y0, rgb.width, y1))).resize((rgb.width, to1 - to0), Image.LANCZOS), (0, to0))
    if 'rows' in o:
        rgb = joint_to_joint(im.convert('RGB'), rgb, o['rows'])
    else:
        rgb = rgb.crop((o['crop'][0], 0, o['crop'][1], rgb.height))
    if 'scale' in o:
        rgb = rgb.resize((round(rgb.width * o['scale']), round(rgb.height * o['scale'])), Image.LANCZOS)
    im = mirrored(rgb.convert('RGBA'), 0, 0)
    k = o.get('scale', 1)
    grey = im.convert('L').resize((1, im.height), Image.BOX)
    snap = [min(range(max(0, round(y * k) - 4), round(y * k) + 5), key=lambda v: grey.getpixel((0, v))) for y in o.get('slide', ())]
    rows = o.get('rows') or [0, *snap]
    for i, (y0, y1) in enumerate(zip(rows, rows[1:])):  # slide each row by a different amount, or the joints line up into a grid
        im.paste(ImageChops.offset(im.crop((0, y0, im.width, y1)), 151 * i + 28 * (i % 2), 0), (0, y0))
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
        if 'walk' in o or 'pieces' in o:
            images[name], x = strip(load, cfg, name, o, sd)
            layers.append({'image': name, 'scroll': o['scroll'], 'y': o['y'] + EDGE, 'x': x})
            continue
        images[name] = town(load, cfg[o['strip']]) if 'strip' in o else scenery(load(name), o)
        layer = {'image': name, 'scroll': o['scroll'], 'y': o['y'] + EDGE}
        if 'gaps' in o:
            images[name] = wall(images[name], sd['width'], o['gaps'])
        layers.append({**layer, 'x': o.get('x', 0)} if 'gaps' in o or 'strip' in o else {**layer, 'repeat': True})
    path = ROOT / f'data/backdrops/{stage}.json'
    images['ground'] = floor(load('floor'), cfg['floor'])
    layers.append({'image': 'ground', 'scroll': 1, 'y': top - EDGE + images['ground'].height, 'repeat': True})
    if 'ring' in cfg:
        images['ring'] = ring(cfg['ring'])
        layers.append({'image': 'ring', 'scroll': 1, 'x': mid - images['ring'].width / 2, 'y': top + sd['depth'] / 2 + images['ring'].height / 2})
    for name, dx, k in cfg['props']:
        source, flip, k = name, k < 0, abs(k)
        if flip:
            name += '_flip'
        if name not in images:
            im = recolour_blue(load('banner')) if name == 'banner_blue' else load(source)
            im = im.crop(im.getbbox())
            images[name] = ImageOps.mirror(im) if flip else im
        layers.append({'image': name, 'scroll': 1, 'x': round(mid + dx - images[name].width * k / 2), 'y': top + 5, **({'scale': k} if k != 1 else {})})
    for old in out.glob('*.png'):
        old.unlink()
    for name, im in images.items():
        im.save(out / f'{name}.png', optimize=True)
    r, g, b, _ = row_colour(images['sky'], EDGE)
    data = {'id': stage, 'fill': r << 16 | g << 8 | b, 'layers': layers}
    (ROOT / f'data/backdrops/{stage}.json').write_text(json.dumps(data, indent=2) + '\n')
    from stage_preview import render
    render(sd, data, [200, sd['width'] - 200], guides=False).convert('RGB').resize((240, 135), Image.LANCZOS).save(out / 'thumb.jpg', quality=88)
    print(f'built {stage}: {len(layers)} layers')


if __name__ == '__main__':
    build(sys.argv[1])
