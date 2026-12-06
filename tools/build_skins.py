#!/usr/bin/env python3
"""Build per-fighter cutout skins from the vendored Kenney Toon Characters 1 parts (CC0).

Reads  assets/vendor/kenney-toon-characters-1/<body>/{head,body,arm,hand,leg}.png  (HD parts)
Writes assets/characters/<fighter>/{head,torso,armUpper,armLower,legUpper,legLower}.png
       data/skins/<fighter>.json   (pivots in image px + rig geometry overrides in rig px)

Offline asset step (needs Pillow); the game only reads the outputs. Re-run after changing FIGHTERS:
    python3 tools/build_skins.py
"""
from __future__ import annotations

import colorsys
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

from gear import Metrics, gear_for

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / 'assets' / 'vendor' / 'kenney-toon-characters-1'
OUT_IMG = ROOT / 'assets' / 'characters'
OUT_SKIN = ROOT / 'data' / 'skins'

K = 0.45  # rig px per HD source px (sets overall character size, ~90 rig px tall like the shape rig)

# fighter -> (body, clothing colour or None to keep the pack colours)
FIGHTERS: dict[str, tuple[str, int | None]] = {
    'brakka': ('male-person', None),           # earthy vest already fits
    'vesh': ('male-person', 0x3a3a52),         # shadow: dark slate
    'kael': ('male-adventurer', 0x4fb3a5),     # wind: teal
    'sable': ('male-adventurer', 0x9aa3ad),    # steel: grey
    'tide': ('female-person', 0x2f7fd0),       # water: blue
    'echo': ('female-person', 0xd64fa3),       # glitch: magenta
    'pyra': ('female-adventurer', 0xd9542b),   # fire: red-orange
    'wren': ('female-adventurer', 0x4f8a3c),   # forest: green
    'rook': ('robot', 0xb5862e),               # clockwork: brass
    'morrow': ('zombie', None),                # arcane: native purple robes
    'malcor': ('zombie', 0x3a2f4a),            # boss, hollow: near-black robes (crown and cape are gear)
    'solstice': ('female-adventurer', 0x4f9fd8),  # boss, fire and ice: frost-blue outfit, flame crest and fists
}


HEAD_SCALE = 0.75  # Kenney heads are ~40% of the figure; shrink them so the fighters read less chibi

# Pack colours per body: hair shades (eyebrows and moustache share them) and headband.
HAIR = {
    'male-person': [(60, 62, 65), (69, 74, 81)],
    'female-person': [(60, 62, 65), (69, 74, 81)],
    'male-adventurer': [(191, 121, 88), (219, 133, 92)],
    'female-adventurer': [(191, 121, 88), (219, 133, 92)],
}
HEADBAND = [(113, 162, 190)]
PUPIL = 0x3c3e41

# Per-fighter head changes so fighters sharing a Kenney body still look like different people.
#   hair / headband / skin: new colour (shading kept); shave: remove facial hair; buzz: trim this share off the top of the hair
LOOKS: dict[str, dict] = {
    'vesh': {'hair': 0x5b4a8a, 'shave': True, 'buzz': 0.45},  # violet buzz cut, clean-shaven
    'echo': {'hair': 0xe0479e, 'headband': 0x6ff0e6},          # hot-pink hair, cyan band
    'sable': {'hair': 0x2c2d31, 'skin': 0xb07a52},             # black hair, darker skin
    'wren': {'hair': 0x5a3b26, 'headband': 0x6fae4f},          # dark-brown hair, leaf band
    'pyra': {'headband': 0xffd27a},                            # gold band
    'solstice': {'hair': 0xe8f4ff, 'headband': 0xd9542b},      # white-frost hair, ember band
}


# bodies whose head is part of the outfit (no skin or hair), so it follows the clothing colour
RECOLOUR_HEAD = {'robot'}


def load(body: str, part: str) -> Image.Image:
    return Image.open(VENDOR / body / f'{part}.png').convert('RGBA')


def bbox_rows(im: Image.Image, y0: int, y1: int) -> tuple[int, int]:
    """Horizontal extent of opaque pixels in rows [y0, y1)."""
    a = im.getchannel('A').load()
    xs = [x for y in range(max(0, y0), min(im.height, y1)) for x in range(im.width) if a[x, y] > 128]
    return (min(xs), max(xs)) if xs else (0, im.width - 1)


def centroid_rows(im: Image.Image, y0: int, y1: int) -> tuple[float, float]:
    a = im.getchannel('A').load()
    pts = [(x, y) for y in range(max(0, y0), min(im.height, y1)) for x in range(im.width) if a[x, y] > 128]
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def straighten(im: Image.Image) -> Image.Image:
    """Rotate so the shoulder->wrist chord is vertical (the Kenney arm keeps its curve, like Kenney's own poses)."""
    sx, sy = centroid_rows(im, 0, 8)
    wx, wy = centroid_rows(im, im.height - 8, im.height)
    rot = -math.degrees(math.atan2(wx - sx, wy - sy))  # PIL: positive = counter-clockwise
    out = im.rotate(-rot, resample=Image.BICUBIC, expand=True)
    return out.crop(out.getbbox())


def skin_palette(body: str) -> list[tuple[int, int, int]]:
    hand = load(body, 'hand')
    cols = hand.getcolors(1 << 16) or []
    return [c[:3] for n, c in sorted(cols, reverse=True) if c[3] > 200 and n > 4]  # most common (base tone) first


def recolour(im: Image.Image, skin: list[tuple[int, int, int]], src: tuple[float, float, float], dst: tuple[float, float, float]) -> Image.Image:
    """Move the main garment's pixels (hue near `src`, not skin) to `dst`, keeping their shading."""
    out = im.copy()
    px = out.load()
    sh, ss, sv = src
    th, ts, tv = dst
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a == 0 or is_skin((r, g, b), skin):
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s < 0.12 or hue_dist(h, sh) > HUE_WINDOW:
                continue  # other garments, whites and blacks keep the pack colours
            h2 = (h + th - sh) % 1.0
            s2 = min(1.0, s * ts / ss)
            v2 = min(1.0, v * tv / sv)
            r2, g2, b2 = colorsys.hsv_to_rgb(h2, s2, v2)
            px[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
    return out


HUE_WINDOW = 0.07  # +-25 degrees around the garment hue


def hue_dist(a: float, b: float) -> float:
    d = abs(a - b) % 1.0
    return min(d, 1.0 - d)


def is_skin(c: tuple[int, int, int], skin: list[tuple[int, int, int]]) -> bool:
    return any(sum((c[i] - s[i]) ** 2 for i in range(3)) < 22 ** 2 for s in skin)


def dominant_clothing(im: Image.Image, skin: list[tuple[int, int, int]]) -> tuple[float, float, float]:
    """The body part's main garment: the most common non-skin hue (36 buckets), with its mean saturation and value."""
    buckets: dict[int, list[tuple[float, float, float]]] = {}
    w, h = im.size
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 200 or is_skin((r, g, b), skin):
                continue
            hh, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s < 0.12:
                continue
            buckets.setdefault(int(hh * 36) % 36, []).append((hh, s, v))
    if not buckets:
        return (0.0, 0.5, 0.5)
    top = max(buckets.values(), key=len)
    centre = top[0][0]
    near = [p for b in buckets.values() for p in b if hue_dist(p[0], centre) <= HUE_WINDOW]
    cx = sum(math.cos(2 * math.pi * p[0]) for p in near)
    cy = sum(math.sin(2 * math.pi * p[0]) for p in near)
    return ((math.atan2(cy, cx) / (2 * math.pi)) % 1.0, sum(p[1] for p in near) / len(near), sum(p[2] for p in near) / len(near))


def hex_hsv(c: int) -> tuple[float, float, float]:
    return colorsys.rgb_to_hsv(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255)


def near(c: tuple[int, int, int], palette: list[tuple[int, int, int]], tol: int = 26) -> bool:
    return any(sum((c[i] - p[i]) ** 2 for i in range(3)) < tol ** 2 for p in palette)


def lum(c: tuple[int, ...]) -> float:
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def shade_to(im: Image.Image, palette: list[tuple[int, int, int]], target: int, guard: list[tuple[int, int, int]] = [], keep: tuple[int, int, int, int] | None = None, only: tuple[int, int, int, int] | None = None) -> Image.Image:
    """Recolour pixels near `palette` to `target`, keeping each pixel's brightness relative to the palette's first colour."""
    out = im.copy()
    px = out.load()
    tr, tg, tb = (target >> 16) & 255, (target >> 8) & 255, target & 255
    base = lum(palette[0]) or 1
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a == 0 or not near((r, g, b), palette) or (guard and near((r, g, b), guard, 12)):
                continue
            if keep and keep[0] <= x <= keep[2] and keep[1] <= y <= keep[3]:
                continue  # pupils share the hair colour
            if only and not (only[0] <= x <= only[2] and only[1] <= y <= only[3]):
                continue
            k = lum((r, g, b)) / base
            px[x, y] = (min(255, round(tr * k)), min(255, round(tg * k)), min(255, round(tb * k)), a)
    return out


def eye_box(head: Image.Image) -> tuple[int, int, int, int]:
    """Box around the eyes: the topmost group of white pixels (teeth are the lower group), padded a little."""
    px = head.load()
    pts = [(x, y) for y in range(head.height) for x in range(head.width) if px[x, y][3] > 200 and min(px[x, y][:3]) > 245]
    top = min(p[1] for p in pts)
    eye = [p for p in pts if p[1] < top + 22]
    xs, ys = [p[0] for p in eye], [p[1] for p in eye]
    return (min(xs) - 3, min(ys) - 3, max(xs) + 3, max(ys) + 3)


def restyle_head(head: Image.Image, body: str, look: dict, skin: list[tuple[int, int, int]]) -> Image.Image:
    hair = HAIR.get(body, [])
    px = head.load()
    if not look:
        return head
    eyes = eye_box(head)
    if look.get('shave') and hair:
        # paint over the moustache's whole box (its shadow too) with skin; the mouth sits under it in this art
        stache = [(x, y) for y in range(eyes[3] + 1, head.height) for x in range(head.width)
                  if px[x, y][3] and near(px[x, y][:3], hair) and not near(px[x, y][:3], skin, 12)]
        x0, y0 = min(p[0] for p in stache) - 2, min(p[1] for p in stache) - 2
        x1, y1 = max(p[0] for p in stache) + 2, max(p[1] for p in stache) + 2
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                r, g, b, a = px[x, y]
                if a == 255 and not near((r, g, b), skin, 10):
                    px[x, y] = (*skin[0], a)
        # the art has no mouth under the moustache: draw a short, stern one
        cx, cy, hw = (x0 + x1) / 2, (y0 + y1) / 2 + 2, (x1 - x0) * 0.16
        ImageDraw.Draw(head).rounded_rectangle((cx - hw, cy - 2, cx + hw, cy + 2), radius=2, fill=(110, 58, 38, 255))
    if look.get('buzz') and hair:
        hair_rows = [y for y in range(head.height) if any(px[x, y][3] > 128 and near(px[x, y][:3], hair) for x in range(head.width))]
        top = min(hair_rows)
        cut = top + int((eyes[1] - 16 - top) * look['buzz'])  # never trims into the eyebrows
        for y in range(top, cut):
            for x in range(head.width):
                if near(px[x, y][:3], hair) and not near(px[x, y][:3], skin, 12):
                    px[x, y] = (0, 0, 0, 0)
        box = head.getbbox()
        head = head.crop(box)
        eyes = (eyes[0] - box[0], eyes[1] - box[1], eyes[2] - box[0], eyes[3] - box[1])
    if 'hair' in look and hair:
        head = shade_to(head, hair, look['hair'], guard=skin, keep=eyes)
        head = shade_to(head, hair, PUPIL, only=eyes)  # pupils go dark whatever the old hair colour was
    if 'headband' in look:
        head = shade_to(head, HEADBAND, look['headband'])
    return head


TURN = 0.17  # three-quarter turn strength (0 = front view); below 1/pi so the warp never folds


def turn_head(head: Image.Image) -> Image.Image:
    """Turn a front-facing head toward +x with a smooth horizontal warp: the silhouette stays put while the inside (eyes,
    nose, mouth, hair parting) slides forward and foreshortens at the front, like a three-quarter view. Each output column
    u in [0, 1] across the head samples the source at u - TURN * sin(pi * u)^2: flat at both edges, so the ears keep their
    size. Premultiplied alpha keeps the edges clean."""
    import numpy as np
    a = np.asarray(head, dtype=np.float64) / 255.0
    rgb_p = a[..., :3] * a[..., 3:4]
    l, _, r, _ = head.getbbox()
    w = head.width
    xs = np.arange(w, dtype=np.float64)
    u = np.clip((xs - l) / max(1, r - 1 - l), 0, 1)
    src = np.where((xs >= l) & (xs < r), l + (u - TURN * np.sin(np.pi * u) ** 2) * (r - 1 - l), xs)
    out = np.empty_like(a)
    planes = [rgb_p[..., i] for i in range(3)] + [a[..., 3]]
    for y in range(head.height):
        for i, pl in enumerate(planes):
            out[y, :, i] = np.interp(src, xs, pl[y])
    alpha = out[..., 3:4]
    out[..., :3] = np.where(alpha > 1e-6, out[..., :3] / np.maximum(alpha, 1e-6), 0)
    return Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA')


def recolour_skin(im: Image.Image, skin: list[tuple[int, int, int]], target: int) -> Image.Image:
    return shade_to(im, skin, target, guard=[])


def build(fighter: str, body: str, colour: int | None) -> dict:
    head, torso, arm, hand, leg = (load(body, p) for p in ('head', 'body', 'arm', 'hand', 'leg'))
    skin = skin_palette(body)
    if colour is not None:
        src = dominant_clothing(torso, skin)
        dst = hex_hsv(colour)
        torso, arm, leg = (recolour(im, skin, src, dst) for im in (torso, arm, leg))
        if body in RECOLOUR_HEAD:
            head = recolour(head, skin, src, dst)
    look = LOOKS.get(fighter, {})
    head = restyle_head(head, body, look, skin)
    head = turn_head(head)
    if 'skin' in look:
        head, torso, arm, hand, leg = (recolour_skin(im, skin, look['skin']) for im in (head, torso, arm, hand, leg))
    head = head.resize((round(head.width * HEAD_SCALE), round(head.height * HEAD_SCALE)), Image.LANCZOS)

    # --- legs: split the straight Kenney leg at mid height; boot toe points forward (+x) ---
    lx0, lx1 = bbox_rows(leg, 0, 6)
    lcx = (lx0 + lx1) / 2
    half = leg.height // 2
    ov = 4  # overlap so the knee never shows a gap
    leg_up = leg.crop((0, 0, leg.width, half + ov))
    leg_lo = leg.crop((0, half - ov, leg.width, leg.height))

    # --- arms: the whole (curved) arm is the upper segment; the fist is the lower one, turning at the wrist ---
    arm_up = straighten(arm)
    ax0, ax1 = bbox_rows(arm_up, 0, 6)
    acx = (ax0 + ax1) / 2
    arm_lo = hand
    hand_top = 6  # the fist's joint sits just inside its top edge, under the cuff

    # --- torso: pivot at the hip (bottom centre, a little up so the legs tuck under the belt) ---
    hip_in = 6
    torso_len_px = torso.height - hip_in - 4
    shoulder_px = torso.height - hip_in - 16  # shoulder height above the hip in source px

    # --- head: pivot at the neck (bottom centre); sits over the body's neck stub ---
    neck_in = 10

    out_dir = OUT_IMG / fighter
    out_dir.mkdir(parents=True, exist_ok=True)
    imgs = {
        'head': head, 'torso': torso, 'armUpper': arm_up, 'armLower': arm_lo, 'legUpper': leg_up, 'legLower': leg_lo,
    }
    for name, im in imgs.items():
        im.save(out_dir / f'{name}.png', optimize=True)

    leg_up_len = half * K
    leg_lo_len = (leg.height - half) * K
    arm_up_len = (arm_up.height - 6) * K
    arm_lo_len = (hand.height - hand_top) * 0.9 * K  # weapon grip (0.85 of this) lands in the fist
    r = lambda v: round(v, 2)  # noqa: E731
    parts = {
        'torso': {'image': 'torso', 'pivot': [r(torso.width / 2), torso.height - hip_in], 'offset': [0, r(leg_up_len + leg_lo_len)], 'length': r(torso_len_px * K)},
        'head': {'image': 'head', 'pivot': [r(head.width / 2), head.height - 4], 'offset': [r(2 * K), r((torso.height - hip_in - neck_in) * K)], 'length': r(head.height * K)},
        'armBackUpper': {'image': 'armUpper', 'pivot': [r(acx), 4], 'offset': [r(-4 * K), r(shoulder_px * K)], 'length': r(arm_up_len)},
        'armBackLower': {'image': 'armLower', 'pivot': [r(hand.width / 2), hand_top], 'offset': [0, r(-arm_up_len)], 'length': r(arm_lo_len)},
        'legBackUpper': {'image': 'legUpper', 'pivot': [r(lcx), 2], 'offset': [r(-6 * K), 0], 'length': r(leg_up_len)},
        'legBackLower': {'image': 'legLower', 'pivot': [r(lcx), ov], 'offset': [0, r(-leg_up_len)], 'length': r(leg_lo_len)},
        'legFrontUpper': {'image': 'legUpper', 'pivot': [r(lcx), 2], 'offset': [r(6 * K), 0], 'length': r(leg_up_len)},
        'legFrontLower': {'image': 'legLower', 'pivot': [r(lcx), ov], 'offset': [0, r(-leg_up_len)], 'length': r(leg_lo_len)},
        'armFrontUpper': {'image': 'armUpper', 'pivot': [r(acx), 4], 'offset': [r(4 * K), r(shoulder_px * K)], 'length': r(arm_up_len)},
        'armFrontLower': {'image': 'armLower', 'pivot': [r(hand.width / 2), hand_top], 'offset': [0, r(-arm_up_len)], 'length': r(arm_lo_len)},
    }
    hip = leg_up_len + leg_lo_len

    # --- signature gear, sized from this fighter's own head and torso ---
    head_px = head.load()
    whites = [y for y in range(head.height) for x in range(head.width) if head_px[x, y][3] > 200 and min(head_px[x, y][:3]) > 245]
    eye_row = (min(whites) + 6) if whites else head.height * 0.45  # robot/zombie: no eye whites
    pivot_y = head.height - 4
    m = Metrics(k=K, head_w=head.width * K, head_top=pivot_y * K, eye_y=(pivot_y - eye_row) * K,
                torso_w=torso.width * K, torso_len=torso_len_px * K)
    gear = []
    for old in out_dir.glob('gear*.png'):
        old.unlink()
    for i, (g_img, g_pivot, g_att) in enumerate(gear_for(fighter, m)):
        name = 'gear' if i == 0 else f'gear{i + 1}'
        g_img.save(out_dir / f'{name}.png', optimize=True)
        g_att['offset'] = [r(v) for v in g_att['offset']]
        gear.append({'image': name, 'pivot': g_pivot, **g_att})
    return {
        'id': fighter,
        'source': f'kenney-toon-characters-1/{body}',
        'scale': K,
        'rootYScale': r(hip / 44),
        'parts': parts,
        'gear': gear,
    }


def main() -> None:
    OUT_SKIN.mkdir(parents=True, exist_ok=True)
    for fighter, (body, colour) in FIGHTERS.items():
        skin = build(fighter, body, colour)
        (OUT_SKIN / f'{fighter}.json').write_text(json.dumps(skin, indent=1) + '\n')
        print(f'{fighter:8s} <- {body}' + (f' recoloured #{colour:06x}' if colour is not None else ''))


if __name__ == '__main__':
    main()
