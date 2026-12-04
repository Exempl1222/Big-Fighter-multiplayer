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

from PIL import Image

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
    return [c[:3] for n, c in cols if c[3] > 200 and n > 4]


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


def build(fighter: str, body: str, colour: int | None) -> dict:
    head, torso, arm, hand, leg = (load(body, p) for p in ('head', 'body', 'arm', 'hand', 'leg'))
    skin = skin_palette(body)
    if colour is not None:
        src = dominant_clothing(torso, skin)
        dst = hex_hsv(colour)
        torso, arm, leg = (recolour(im, skin, src, dst) for im in (torso, arm, leg))
        if body in RECOLOUR_HEAD:
            head = recolour(head, skin, src, dst)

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
    return {
        'id': fighter,
        'source': f'kenney-toon-characters-1/{body}',
        'scale': K,
        'rootYScale': r(hip / 44),
        'parts': parts,
    }


def main() -> None:
    OUT_SKIN.mkdir(parents=True, exist_ok=True)
    for fighter, (body, colour) in FIGHTERS.items():
        skin = build(fighter, body, colour)
        (OUT_SKIN / f'{fighter}.json').write_text(json.dumps(skin, indent=1) + '\n')
        print(f'{fighter:8s} <- {body}' + (f' recoloured #{colour:06x}' if colour is not None else ''))


if __name__ == '__main__':
    main()
