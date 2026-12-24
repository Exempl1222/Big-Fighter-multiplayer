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
import math
import random
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
EDGE = 2  # clear rows above and below a looping layer: its texture wraps, and without them the bottom row shows as a hairline on top
STAGES = {
    'training-yard': {
        'haze': (236, 240, 232),
        # layer: up / down (px of flat colour added), scroll, y (bottom edge)
        'scenery': {
            'sky': {'walk': [(240, 630), (508, 370), (161, 10), (95, 508), (119, 500)], 'up': 160, 'scroll': 0.03, 'y': 304},
            'far': {'walk': [(210, 410), (76, 184), (294, 588), (409, 698), (295, 12), (366, 20)], 'down': 40, 'scroll': 0.12, 'y': 208,
                    'behind': ([(300, 1400)], 1.4, 0.45)},
            'middle': {'walk': [(150, 416), (66, 188), (265, 578), (416, 266), (189, 67), (416, 700), (229, 66), (416, 200)], 'scroll': 0.35, 'y': 304},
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
        'haze': (253, 236, 210),
        'scenery': {
            'sky': {'walk': [(300, 666), (226, 764), (704, 100)], 'up': 170, 'scroll': 0.03, 'y': 314},
            'far': {'walk': [(212, 652), (341, 218), (292, 146), (193, 340), (140, 342), (652, 290), (243, 600)], 'trim': 3, 'down': 53, 'scroll': 0.12, 'y': 256,
                    'behind': ([(1100, 0)], 1.45, 0.35)},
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
    # walk: the source columns a strip runs through, turning round at each number (no mirror halves; put a piece over the turns),
    # or (from, to) runs that jump between columns that look alike. behind: (walk, scale, haze) of a second, farther copy.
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
        'haze': (84, 66, 128),
        'night': ('sky', 'far', 'near'),
        'glow': ('torch', (150, 92, 255)),
        'scenery': {
            'sky': {'walk': [60, 1700], 'up': 190, 'scroll': 0.03, 'y': 314, 'pieces': [('moon', 112, 172, 2.0, 0.12)]},
            'bolt_left': {'flash': 11, 'scroll': 0.03, 'dx': -300, 'y': 190, 'scale': 1.15},
            'bolt_right': {'flash': 17, 'scroll': 0.03, 'dx': 330, 'y': 176, 'scale': -1},
            'clouds': {'scroll': 0.05, 'y': 314, 'pieces': [('cloud_bank', -330, 66, 2.0, 0.1), ('cloud_bank', 400, 40, -2.3, 0.05), ('cloud', 175, 84, 1.3, 0.1),
                       ('cloud', -150, 20, -1.6, 0.1), ('cloud_bank', -640, 20, -1.8, 0.1), ('cloud', 620, 104, 1.5, 0.15), ('cloud_bank', 60, -70, 2.4, 0.1)]},
            'far': {'walk': [245, 960, 720, 1800], 'trim': 12, 'down': 50, 'scroll': 0.1, 'y': 244},
            'keep': {'scroll': 0.2, 'y': 314, 'pieces': [('keep@0-182', -330, 316, 1.25, 0.2), ('keep@267-424', 300, 306, 1.4, 0.2), ('keep@0-182', 215, 322, -1.1, 0.13),
                     ('keep', -20, 352, 1.32, 0.06), ('glitch', 58, 72, 0.8, 0), ('glitch', -84, 122, 0.65, 0)]},
            'walls': {'scroll': 0.35, 'y': 314, 'pieces': [('walls@0-400', -610, 304, 0.72, 0.5), ('walls@225-400', -404, 304, 0.72, 0.5), ('walls@0-225', -262, 304, 0.72, 0.5),
                      ('walls@0-400', -38, 304, 0.72, 0.5), ('walls@0-225', 186, 304, 0.72, 0.5), ('walls@0-400', 410, 304, 0.72, 0.5), ('walls@225-400', 616, 304, 0.72, 0.5),
                      ('walls@0-400', 822, 304, 0.72, 0.5)]},
            'near': {'loop': True, 'scroll': 1, 'y': 314},
        },
        'floor': {'crop': (60, 440), 'tint': (84, 78, 112), 'mix': 0.6, 'contrast': 0.8, 'soil': 266, 'slide': (16, 44, 74, 107, 142, 184, 241)},
        'props': [('fence', -35, 0.7), ('torch', -130, 0.8), ('knight', -215, 0.85), ('gate', 345, 1.1), ('torch', 235, 0.8), ('torch', 455, 0.8), ('fence', 110, 0.7),
                  ('gargoyle', -325, 0.85), ('crown_banner', -420, 0.85), ('torch', -500, 0.8), ('fence', -595, 0.8), ('gargoyle', -720, -0.85),
                  ('gargoyle', 550, -0.85), ('crown_banner', 640, 0.85), ('knight', 735, -0.85), ('torch', 815, 0.8)],
    },
    'hollow-throne': {
        'haze': (52, 40, 82),
        'night': ('sky',),
        'borrow': {'sky': 'hollow-keep', 'moon': 'hollow-keep', 'bolt': 'hollow-keep', 'cloud': 'hollow-keep', 'cloud_bank': 'hollow-keep', 'keep': 'hollow-keep'},
        'glow': ('brazier', (150, 92, 255)),
        'masonry': 'wall',
        'cloth': 'throne',
        'scenery': {  # the storm outside, seen through the hall's windows
            'sky': {'walk': [60, 1700], 'up': 190, 'scroll': 0.03, 'y': 314, 'pieces': [('moon', -262, 150, 1.6, 0.1)]},
            'bolt_left': {'flash': 13, 'scroll': 0.03, 'dx': -120, 'y': 200, 'scale': 1.2},
            'bolt_right': {'flash': 17, 'scroll': 0.03, 'dx': 300, 'y': 210, 'scale': -1.2},
            'clouds': {'scroll': 0.05, 'y': 314, 'pieces': [('cloud_bank', -420, 120, 2.0, 0.1), ('cloud_bank', 130, 110, -2.3, 0.05), ('cloud', 420, 150, 1.5, 0.1), ('cloud', -110, 90, -1.6, 0.1)]},
            'spires': {'scroll': 0.12, 'y': 314, 'pieces': [('keep@0-182', -330, 330, 1.2, 0.15), ('keep@245-424', 340, 330, 1.2, 0.15), ('keep@0-182', 60, 350, -1.0, 0.25)]},
            'wall': {'scroll': 0.8, 'y': 314, 'ceiling': -54, 'pieces': [(f'wall@{c}', -929 + 143 * i, 314, k, 0.12) for i, (c, k) in enumerate((
                ('91-201', 1.3), ('311-421', 1.3), ('201-311', 1.3), ('91-201', 1.3), ('201-311', -1.3), ('311-421', 1.3), ('91-201', 1.3), ('201-311', 1.3),
                ('91-201', -1.3), ('201-311', 1.3), ('311-421', -1.3), ('91-201', 1.3), ('201-311', 1.3), ('311-421', 1.3)))]},
        },
        'floor': {'crop': (60, 440), 'tint': (98, 88, 112), 'mix': 0.45, 'contrast': 0.85, 'soil': 222, 'slide': (12, 40, 70, 100, 134, 174, 221)},
        'carpet': {'top': 134, 'bottom': 196, 'length': 196},
        'props': [('crown_chandelier', -262, 1.2, -62), ('crown_chandelier', 330, -1.05, -62), ('pillar', -455, 1.17), ('pillar', 470, 1.17), ('pillar', -790, 1.17), ('pillar', 830, 1.17),
                  ('throne', 0, 1.0), ('brazier', -190, 0.85), ('brazier', 190, 0.85), ('knight', -275, 0.85), ('knight', 285, -0.85), ('banner', -355, 0.95), ('relic', 372, 0.75),
                  ('candles', -560, 0.75), ('fallen_king', -665, 0.7), ('banner', 580, 0.95), ('relic', 670, 0.7), ('candles', 735, 0.7)],
    },
}


def row_colour(im: Image.Image, y: int) -> tuple:
    return Counter(im.getpixel((x, y)) for x in range(im.width)).most_common(1)[0][0]


def night(im: Image.Image) -> Image.Image:
    """Repaint a daylight or dusk picture as a violet night: near black in the shadows, a cold glow where it was brightest."""
    grey = im.convert('L')
    out = Image.merge('RGB', [grey.point(lambda v, a=a, b=b: int(a + (v / 255) ** 1.8 * b)) for a, b in ((12, 122), (9, 84), (24, 156))])
    out.putalpha(im.getchannel('A'))
    return out


def banded_light(size: tuple, at: tuple, radius: int, colour: tuple, steps: tuple) -> Image.Image:
    """Light in a few flat rings, so it stays pixel art."""
    im = Image.new('RGBA', size)
    d = ImageDraw.Draw(im)
    for i, a in enumerate(steps):
        k = radius * (len(steps) - i) / len(steps)
        d.ellipse((at[0] - k, at[1] - k, at[0] + k, at[1] + k), fill=(*colour, a))
    return im


def lightning(im: Image.Image, k: float) -> Image.Image:
    """A bolt with the cloud lit up round it (the client flashes it now and then)."""
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width * abs(k)), round(im.height * abs(k))), Image.LANCZOS)
    im = ImageOps.mirror(im) if k < 0 else im
    out = banded_light((360, 300), (180, 110), 170, (150, 120, 230), (22, 38, 56, 76))
    out.alpha_composite(im, (180 - im.width // 2, 300 - im.height))
    return out


def masonry(im: Image.Image) -> Image.Image:
    """The hall wall came with holes round its windows as well as in them: brick up every hole wider than a window light."""
    im, w, h = im.copy(), im.width, im.height
    hole, px, seen = im.getchannel('A').load(), im.load(), set()
    for start in ((x, y) for x in range(w) for y in range(h)):
        if start in seen or hole[start] > 127:
            continue
        seen.add(start)
        part = todo = [start]
        for x, y in todo:  # grows while it is walked: a flood fill
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= n[0] < w and 0 <= n[1] < h and n not in seen and hole[n] <= 127:
                    seen.add(n)
                    todo.append(n)
        if max(x for x, _ in part) - min(x for x, _ in part) > 40:
            for x, y in part:
                joint = y % 12 == 0 or (x + 11 * (y // 12 % 2)) % 22 == 0
                px[x, y] = (22, 17, 34, 255) if joint else (36, 28, 52, 255)
    return im


def carpet(o: dict) -> Image.Image:
    """The throne's carpet running down over the floor to the front, widening a little, with a gold hem."""
    im = Image.new('RGBA', (o['bottom'], o['length']))
    d = ImageDraw.Draw(im)
    for y in range(o['length']):
        half = (o['top'] + (o['bottom'] - o['top']) * y / o['length']) / 2
        end = y > o['length'] - 6
        for inset, c in ((0, (112, 82, 46)), (3, (50, 33, 66)), (9, (112, 82, 46)), (11, (60, 41, 76))):
            d.line((im.width / 2 - half + inset, y, im.width / 2 + half - inset - 1, y), fill=(112, 82, 46, 255) if end else (*c, 255))
    cx, cy, gold = im.width / 2, o['length'] * 0.6, (92, 68, 58, 255)  # his sunburst woven in, flat on the floor and faint
    for i in range(16):
        a, far = math.pi * i / 8, 1 if i % 2 else 0.78
        x, y = math.cos(a), math.sin(a) * 0.6
        d.polygon([(cx + 28 * x - 4 * y, cy + 28 * y + 3 * x), (cx + 28 * x + 4 * y, cy + 28 * y - 3 * x), (cx + 62 * far * x, cy + 62 * far * y)], fill=gold)
    d.ellipse((cx - 25, cy - 15, cx + 25, cy + 15), outline=gold, width=3)
    worn = random.Random(6)
    for _ in range(150):  # wear, in the pattern of the pixel art round it
        x, y = worn.randrange(26, im.width - 26), worn.randrange(4, o['length'] - 10)
        if im.getpixel((x, y))[:3] == (60, 41, 76):
            d.line((x, y, x + worn.randrange(2, 9), y), fill=(53, 36, 68, 255))
    return im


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
    """Lay the looping picture out by walking along its columns, turning round at each entry of `turns` (or run by run, for pairs)."""
    out = Image.new('RGBA', (width, im.height))
    x = 0
    for a, b in turns if isinstance(turns[0], tuple) else zip(turns, turns[1:]):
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
    if 'behind' in o:
        turns, k, haze = o['behind']
        far = walked(scenery(load(name), o), turns, math.ceil(im.width / k))
        far = far.resize((round(far.width * k), round(far.height * k)), Image.LANCZOS).crop((0, 0, im.width, round(far.height * k)))
        pale = Image.blend(far.convert('RGB'), Image.new('RGB', far.size, cfg['haze']), haze)
        pale.putalpha(far.getchannel('A'))
        im.alpha_composite(pale, (0, im.height - pale.height))
    if 'walk' in o:
        base = walked(scenery(load(name), o), o['walk'], im.width)
        im.alpha_composite(base, (0, max(0, im.height - base.height)), (0, max(0, base.height - im.height)))
    if 'ceiling' in o:
        ImageDraw.Draw(im).rectangle((0, 0, im.width, o['ceiling'] - top), fill=(16, 12, 24, 255))
    for piece, dx, foot, k, haze in o.get('pieces', []):
        piece, _, part = piece.partition('@')  # 'walls@225-400': only those columns
        p = glitch() if piece == 'glitch' else load(piece)
        if part:
            p = p.crop((int(part.split('-')[0]), 0, int(part.split('-')[1]), p.height))
        p = p.crop(cfg.get('crops', {}).get(piece, (0, 0, *p.size)))
        p = p.crop(p.getbbox())
        p = p.resize((round(p.width * abs(k)), round(p.height * abs(k))), Image.LANCZOS)
        p = ImageOps.mirror(p) if k < 0 else p
        tinted = Image.blend(p.convert('RGB'), Image.new('RGB', p.size, cfg['haze']), haze)
        tinted.putalpha(p.getchannel('A'))
        layer = Image.new('RGBA', im.size)
        layer.paste(tinted, (math.floor(centre + dx - p.width / 2), foot - top - p.height))  # floor: round() would leave gaps at .5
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


def brighter_violet(im: Image.Image, k: float) -> Image.Image:
    """Lift only the violet cloth (the throne's back and cushion), so a figure in black shows up against it."""
    im = im.copy()
    px = im.load()
    for y in range(im.height * 2 // 3):  # not the carpet on the steps
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and b > 1.4 * g and r > 1.15 * g:
                px[x, y] = (min(255, round(r * k)), min(255, round(g * k)), min(255, round(b * k * 1.12)), a)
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

    def load(n: str) -> Image.Image:
        im = Image.open((src.parent / cfg['borrow'][n] if n in cfg.get('borrow', {}) else src) / f'{n}.png').convert('RGBA')
        if n == cfg.get('masonry'):
            return walls
        return night(im) if n in cfg.get('night', ()) else im

    top, mid = sd['horizonY'], sd['width'] / 2
    walls = masonry(Image.open(src / f"{cfg['masonry']}.png").convert('RGBA')) if 'masonry' in cfg else None
    images, layers = {}, []
    for name, o in cfg['scenery'].items():
        if 'flash' in o:
            images[name] = lightning(load('bolt'), o['scale'])
            x = (mid - 480) * o['scroll'] + 480 + o['dx'] - images[name].width / 2
            layers.append({'image': name, 'scroll': o['scroll'], 'y': o['y'], 'x': round(x), 'flash': o['flash']})
            continue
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
    if 'carpet' in cfg:
        images['carpet'] = carpet(cfg['carpet'])
        layers.append({'image': 'carpet', 'scroll': 1, 'x': mid - images['carpet'].width / 2, 'y': top + 4 + images['carpet'].height})
    for name, dx, k, *hang in cfg['props']:  # `hang`: world y of the top edge of something hanging from the ceiling
        source, flip, k = name, k < 0, abs(k)
        if flip:
            name += '_flip'
        if name not in images:
            im = recolour_blue(load('banner')) if name == 'banner_blue' else load(source)
            im = im.crop(im.getbbox())
            if name == cfg.get('cloth'):
                im = brighter_violet(im, 1.75)
            if name == cfg.get('glow', ('',))[0]:
                lit = banded_light((230, im.height + 60), (115, 88), 112, cfg['glow'][1], (14, 18, 26, 36))
                lit.alpha_composite(im, (115 - im.width // 2, 60))
                im = lit
            images[name] = ImageOps.mirror(im) if flip else im
        layers.append({'image': name, 'scroll': 1, 'x': round(mid + dx - images[name].width * k / 2), 'y': round(hang[0] + images[name].height * k) if hang else top + 5, **({'scale': k} if k != 1 else {})})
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
