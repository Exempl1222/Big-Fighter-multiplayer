"""Build campaign NPC skins from the vendored rgsdev modular characters (CC0).

Offline tool (needs Pillow):  python3 tools/build_npcs.py

The pack's characters are big-headed blobs with floating hands and feet, drawn in grey with black outlines so they can be
tinted. Each NPC type gets its own head (head + eyes + mouth + horns/hair composited), a tinted body, and gloves and boots
(the pack's black hands and feet with a coloured fill). Upper arms and legs are invisible, so hands and feet float.

Writes assets/characters/<npc id>/*.png and data/skins/<npc id>.json. The rig geometry is shortened (low hips, short
limbs) to match the pack's proportions; tools/fit_npc_skins.mjs then settles the feet on the floor.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / 'assets' / 'vendor' / 'rgsdev-modular-characters' / 'parts'
OUT_ASSETS = ROOT / 'assets' / 'characters'
OUT_SKINS = ROOT / 'data' / 'skins'

#: overall size against the roster (1 = about 80 % of a roster fighter's height)
K = 1.3
#: rig px per image px (the pack is drawn on 2048 px canvases)
SCALE = 0.11 * K
#: shortened rig geometry (rig px) for the blob proportions
HIP = 20.0 * K
TORSO_LEN = 20.0 * K
NECK = 19.0 * K
SHOULDER = 15.0 * K
ARM_UPPER, ARM_LOWER = 9.0 * K, 10.0 * K
LEG_UPPER, LEG_LOWER = 9.0 * K, 11.0 * K

#: one look per NPC: head shape, face parts, extras (horns, hair) drawn over the head, colours
LOOKS: dict[str, dict] = {
    'npc-scrapper': {'head': 'head1', 'eyes': 'eyes4', 'mouth': 'mouth5', 'top': ['horn2'], 'skin': 0x8fd45a, 'body': 0x5d8a34, 'glove': 0x3e5c22},
    'npc-bruiser': {'head': 'head2', 'eyes': 'eyes3', 'mouth': 'mouth8', 'top': ['horn5'], 'skin': 0xe0603c, 'body': 0x9c3a22, 'glove': 0x5a2010},
    'npc-duelist': {'head': 'head1', 'eyes': 'eyes7', 'mouth': 'mouth2', 'top': ['hair1'], 'top_tint': 0x2c3446, 'skin': 0x9fc0ec, 'body': 0x4a5f86, 'glove': 0x8a96aa},
    'npc-marksman': {'head': 'head1', 'eyes': 'eyes6', 'mouth': 'mouth1', 'top': ['hair3'], 'top_tint': 0x6b4a26, 'skin': 0xc6d47e, 'body': 0x4f7a3c, 'glove': 0x7a5a32},
    'npc-lancer': {'head': 'head3', 'eyes': 'eyes4', 'mouth': 'mouth6', 'top': ['horn3'], 'skin': 0xb48ce6, 'body': 0x6a4a8f, 'glove': 0x40285a},
}


def part(name: str) -> Image.Image:
    return Image.open(VENDOR / f'{name}.png').convert('RGBA')


def rgb(c: int) -> tuple[int, int, int]:
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255)


def tint(im: Image.Image, colour: int) -> Image.Image:
    """Multiply the grey art by `colour` (black outlines stay black, white highlights take the colour)."""
    solid = Image.new('RGBA', im.size, rgb(colour) + (255,))
    out = ImageChops.multiply(im, solid)
    out.putalpha(im.getchannel('A'))
    return out


def lighten(c: int, k: float) -> int:
    r, g, b = rgb(c)
    f = lambda v: int(v + (255 - v) * k)
    return (f(r) << 16) | (f(g) << 8) | f(b)


def glove(im: Image.Image, colour: int) -> Image.Image:
    """The pack's hands and feet are black silhouettes: keep a black rim and fill the inside with `colour`."""
    a = im.getchannel('A')
    inner = a.filter(ImageFilter.MinFilter(15))
    fill = Image.new('RGBA', im.size, rgb(colour) + (255,))
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste((0, 0, 0, 255), (0, 0), a)
    out.paste(fill, (0, 0), inner)
    # soft top-left highlight, like the pack's heads
    hi = inner.filter(ImageFilter.MinFilter(9)).transform(im.size, Image.AFFINE, (1, 0, 6, 0, 1, 6))
    out.paste(Image.new('RGBA', im.size, rgb(lighten(colour, 0.35)) + (255,)), (0, 0), ImageChops.multiply(hi, inner))
    out.putalpha(a)
    return out


def crop(im: Image.Image) -> tuple[Image.Image, tuple[int, int, int, int]]:
    box = im.getbbox()
    assert box, 'empty part'
    return im.crop(box), box


def build(npc: str, look: dict) -> dict:
    out = OUT_ASSETS / npc
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob('*.png'):
        f.unlink()

    # head: everything on the pack's shared 2048 canvas, so the parts line up as drawn
    head_canvas = tint(part(look['head']), look['skin'])
    for extra in look['top']:
        layer = part(extra)
        if 'top_tint' in look:
            layer = tint(layer, look['top_tint'])
        elif extra.startswith('horn'):
            layer = tint(layer, 0xf2e6c8)
        head_canvas.alpha_composite(layer)
    head_canvas.alpha_composite(part(look['eyes']))
    head_canvas.alpha_composite(part(look['mouth']))
    head_img, hbox = crop(head_canvas)
    shape_box = part(look['head']).getbbox()
    assert shape_box
    # neck pivot: bottom centre of the head shape, tucked a fifth of the way up so the chin overlaps the body
    hx = (shape_box[0] + shape_box[2]) / 2 - hbox[0]
    hy = shape_box[3] - (shape_box[3] - shape_box[1]) * 0.2 - hbox[1]
    head_img.save(out / 'head.png')

    body_img, bbox = crop(tint(part('body1'), look['body']))
    body_img.save(out / 'torso.png')

    hand_img, _ = crop(glove(part('handR1'), look['glove']))
    hand_img.save(out / 'hand.png')
    foot_img, _ = crop(glove(part('footR1'), look['glove']))
    foot_img.save(out / 'foot.png')
    Image.new('RGBA', (2, 2), (0, 0, 0, 0)).save(out / 'none.png')

    s = SCALE
    w, h = body_img.size
    hw, hh = hand_img.size
    fw, fh = foot_img.size
    r = lambda v: round(v, 2)
    parts = {
        # torso image hangs up from the hip: image y-down runs along the part toward its far end
        'torso': {'image': 'torso', 'pivot': [r(w / 2), h], 'offset': [0, HIP], 'length': TORSO_LEN},
        'head': {'image': 'head', 'pivot': [r(hx), r(hy)], 'offset': [0, NECK], 'length': r((hy) * s)},
        'armBackUpper': {'image': 'none', 'pivot': [1, 0], 'offset': [-1, SHOULDER], 'length': ARM_UPPER},
        'armFrontUpper': {'image': 'none', 'pivot': [1, 0], 'offset': [1, SHOULDER], 'length': ARM_UPPER},
        # hands and feet hang from the elbow and knee: the image sits at the far end of the (invisible) lower limb
        'armBackLower': {'image': 'hand', 'pivot': [r(hw / 2), r(hh / 2 - ARM_LOWER / s)], 'offset': [0, -ARM_UPPER], 'length': ARM_LOWER},
        'armFrontLower': {'image': 'hand', 'pivot': [r(hw / 2), r(hh / 2 - ARM_LOWER / s)], 'offset': [0, -ARM_UPPER], 'length': ARM_LOWER},
        'legBackUpper': {'image': 'none', 'pivot': [1, 0], 'offset': [-2, 0], 'length': LEG_UPPER},
        'legFrontUpper': {'image': 'none', 'pivot': [1, 0], 'offset': [2, 0], 'length': LEG_UPPER},
        'legBackLower': {'image': 'foot', 'pivot': [r(fw * 0.4), r(fh - LEG_LOWER / s)], 'offset': [0, -LEG_UPPER], 'length': LEG_LOWER},
        'legFrontLower': {'image': 'foot', 'pivot': [r(fw * 0.4), r(fh - LEG_LOWER / s)], 'offset': [0, -LEG_UPPER], 'length': LEG_LOWER},
    }
    return {
        'id': npc,
        'source': 'rgsdev-modular-characters',
        'scale': s,
        'rootYScale': r(HIP / 44),
        'parts': parts,
    }


RIG = json.loads((ROOT / 'data' / 'rigs' / 'humanoid.json').read_text())


def lowest_foot(parts: dict, pose: str = 'idle') -> float:
    """Port of solveRig (shared/src/rig.ts) for the skinned rig: lowest leg end, rig px above the floor."""
    import math
    world: dict[str, tuple[float, float, float]] = {}
    pz = RIG['poses'][pose]
    low = math.inf
    for p in RIG['parts']:
        sp = parts.get(p['name'], {})
        off = sp.get('offset', p['offset'])
        length = sp.get('length', p['length'])
        px, py, pa = world.get(p['parent'], (0.0, 0.0, 0.0)) if p['parent'] else (0.0, 0.0, 0.0)
        rad = math.radians(pa)
        x = px + off[0] * math.cos(rad) - off[1] * math.sin(rad)
        y = py + off[0] * math.sin(rad) + off[1] * math.cos(rad) + (pz.get('rootY', 0) if p['parent'] is None else 0)
        a = pa + pz.get(p['name'], 0)
        world[p['name']] = (x, y, a)
        if p['name'] in ('legBackLower', 'legFrontLower'):
            low = min(low, y - length * math.cos(math.radians(a)))
    return low


def main() -> None:
    for npc, look in LOOKS.items():
        skin = build(npc, look)
        torso = skin['parts']['torso']
        torso['offset'] = [0, round(torso['offset'][1] - lowest_foot(skin['parts']), 2)]
        skin['rootYScale'] = round(torso['offset'][1] / 44, 2)
        (OUT_SKINS / f'{npc}.json').write_text(json.dumps(skin, indent=1) + '\n')
        print('built', npc)


if __name__ == '__main__':
    main()
