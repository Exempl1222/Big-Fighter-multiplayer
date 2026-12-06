"""Signature gear for each fighter: flat, Kenney-style pieces drawn with Pillow and pinned to a rig part.

Used by build_skins.py. Sizes are worked out in rig px from the fighter's own head/torso, then drawn at
source scale (1 / K image px per rig px) with 4x supersampling for clean edges.

Attachment fields (written to data/skins/<id>.json under "gear"):
  part    rig part it rides on        image  file under assets/characters/<id>/
  pivot   image px pinned to the part  offset rig px in the part's frame (x forward, y up)
  layer   draw order (parts use 0-5)   spin   deg/s (optional)   flicker  1 = scale wobble (optional)
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from PIL import Image, ImageDraw

SS = 4  # supersampling


@dataclass
class Metrics:
    k: float           # rig px per image px
    head_w: float      # rig px
    head_top: float    # head top above the neck joint, rig px
    eye_y: float       # eye line above the neck joint, rig px
    torso_w: float
    torso_len: float   # hip -> neck, rig px


def rgb(c: int, a: int = 255) -> tuple[int, int, int, int]:
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255, a)


def shade(c: int, f: float) -> int:
    r, g, b = (min(255, round(((c >> s) & 255) * f)) for s in (16, 8, 0))
    return (r << 16) | (g << 8) | b


class Canvas:
    """Draw in rig px; saved at image scale. Origin top-left, y down."""

    def __init__(self, m: Metrics, w: float, h: float):
        self.m = m
        self.px = SS / m.k  # supersampled px per rig px
        self.im = Image.new('RGBA', (math.ceil(w * self.px), math.ceil(h * self.px)), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def P(self, pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
        return [(x * self.px, y * self.px) for x, y in pts]

    def poly(self, pts, c: int, a: int = 255) -> None:
        self.d.polygon(self.P(pts), fill=rgb(c, a))

    def ellipse(self, x0, y0, x1, y1, c: int, a: int = 255) -> None:
        self.d.ellipse(self.P([(x0, y0), (x1, y1)]), fill=rgb(c, a))

    def rrect(self, x0, y0, x1, y1, r, c: int, a: int = 255) -> None:
        self.d.rounded_rectangle(self.P([(x0, y0), (x1, y1)]), radius=r * self.px, fill=rgb(c, a))

    def line(self, pts, w: float, c: int, a: int = 255) -> None:
        self.d.line(self.P(pts), width=max(1, round(w * self.px)), fill=rgb(c, a), joint='curve')

    def done(self) -> Image.Image:
        w, h = self.im.size
        return self.im.resize((max(1, round(w / SS)), max(1, round(h / SS))), Image.LANCZOS)

    def img_px(self, x: float, y: float) -> list[float]:
        """Rig px inside this canvas -> pivot in saved image px."""
        return [round(x / self.m.k, 2), round(y / self.m.k, 2)]


def wizard_hat(m: Metrics, c: int, band: int, star: int):
    w, h = m.head_w * 1.25, m.head_w * 1.0
    cv = Canvas(m, w + 6, h)
    brim_y = h - 4
    cv.ellipse(0, brim_y - 3.5, w, brim_y + 3.5, shade(c, 0.8))
    # cone leaning back (-x), tip curled
    cv.poly([(w * 0.18, brim_y - 1), (w * 0.82, brim_y - 1), (w * 0.42, h * 0.18), (w * 0.12, h * 0.02), (w * 0.3, h * 0.22)], c)
    cv.poly([(w * 0.18, brim_y - 1), (w * 0.82, brim_y - 1), (w * 0.78, brim_y - 5.5), (w * 0.22, brim_y - 5.5)], band)
    sx, sy, r = w * 0.52, h * 0.5, w * 0.09
    cv.poly([(sx + r * math.cos(math.pi / 2 + i * math.pi / 5) * (1 if i % 2 == 0 else 0.45),
              sy - r * math.sin(math.pi / 2 + i * math.pi / 5) * (1 if i % 2 == 0 else 0.45)) for i in range(10)], star)
    return cv.done(), cv.img_px(w / 2, brim_y), {'part': 'head', 'offset': [0.5, m.head_top - m.head_w * 0.3], 'layer': 3.5}


def flame_crest(m: Metrics):
    w, h = m.head_w * 0.8, m.head_w * 0.7
    cv = Canvas(m, w, h)
    for f, c in ((1.0, 0xd9542b), (0.72, 0xff9a3c), (0.45, 0xffd27a)):
        cx, base = w * 0.5, h
        fw, fh = w * 0.5 * f, h * f
        cv.poly([(cx - fw, base), (cx - fw * 0.9, base - fh * 0.45), (cx - fw * 0.4, base - fh * 0.62), (cx - fw * 0.55, base - fh * 0.95),
                 (cx - fw * 0.05, base - fh * 0.7), (cx + fw * 0.1, base - fh), (cx + fw * 0.45, base - fh * 0.6),
                 (cx + fw * 0.75, base - fh * 0.78), (cx + fw * 0.95, base - fh * 0.35), (cx + fw, base)], c)
    return cv.done(), cv.img_px(w / 2, h - 1), {'part': 'head', 'offset': [-1, m.head_top - m.head_w * 0.22], 'layer': 3.5, 'flicker': 1}


def visor(m: Metrics):
    w, h = m.head_w * 0.92, m.head_w * 0.22
    cv = Canvas(m, w, h)
    cv.rrect(0, 0, w, h, h * 0.45, 0x2a2440, 235)
    cv.rrect(h * 0.25, h * 0.22, w - h * 0.25, h * 0.78, h * 0.3, 0x6ff0e6, 230)
    cv.line([(w * 0.18, h * 0.38), (w * 0.4, h * 0.38)], h * 0.1, 0xffffff, 200)
    return cv.done(), cv.img_px(w / 2, h / 2), {'part': 'head', 'offset': [1, m.eye_y], 'layer': 3.5, 'flicker': 2}


def ninja_mask(m: Metrics):
    w, h = m.head_w * 1.25, m.head_w * 0.42
    cv = Canvas(m, w, h)
    bx0 = w - m.head_w * 0.9
    # tails trail behind (-x)
    cv.poly([(bx0 + 2, h * 0.3), (0, h * 0.05), (bx0 * 0.4, h * 0.42)], 0x23233a)
    cv.poly([(bx0 + 2, h * 0.5), (bx0 * 0.15, h * 0.95), (bx0 * 0.55, h * 0.55)], 0x23233a)
    cv.rrect(bx0, h * 0.12, w, h * 0.88, h * 0.3, 0x2c2c44)
    cv.line([(bx0 + 3, h * 0.3), (w - 3, h * 0.3)], h * 0.07, 0x9c7bd6, 220)
    return cv.done(), cv.img_px(bx0 + m.head_w * 0.45, h * 0.5), {'part': 'head', 'offset': [1, m.eye_y - m.head_w * 0.3], 'layer': 3.5}


def scarf(m: Metrics, c: int, stripe: int):
    """Chunky neck wrap with two long tails streaming back; drawn over the chin like a toon scarf."""
    bw, bh = m.torso_w * 0.9, m.torso_w * 0.26
    tail = m.torso_w * 1.1
    w, h = bw + tail, bh + m.torso_w * 0.75
    cv = Canvas(m, w, h)
    bx0 = tail
    cv.poly([(bx0 + 2, bh * 0.3), (0, bh * 0.9), (tail * 0.12, bh * 1.9), (bx0 + 4, bh * 0.95)], shade(c, 0.86))
    cv.poly([(bx0 + 3, bh * 0.6), (tail * 0.25, h - 1), (tail * 0.5, h), (bx0 + 6, bh * 1.05)], c)
    cv.line([(tail * 0.3, h * 0.82), (bx0 + 4, bh * 0.85)], 1.4, stripe, 235)
    cv.rrect(bx0, 0, w, bh, bh * 0.45, c)
    cv.line([(bx0 + 2, bh * 0.5), (w - 2, bh * 0.5)], 1.5, stripe, 235)
    return cv.done(), cv.img_px(bx0 + bw / 2, bh * 0.5), {'part': 'torso', 'offset': [0, m.torso_len - 4.5 - bh * 0.5], 'layer': 3.4}  # top edge at the chin


def pauldron(m: Metrics, c: int, stone: bool):
    w, h = m.torso_w * 0.5, m.torso_w * 0.34
    cv = Canvas(m, w, h)
    if stone:
        cv.poly([(0, h), (w * 0.05, h * 0.4), (w * 0.3, h * 0.05), (w * 0.62, 0), (w * 0.92, h * 0.25), (w, h * 0.9)], c)
        cv.poly([(w * 0.2, h * 0.5), (w * 0.38, h * 0.2), (w * 0.6, h * 0.22), (w * 0.5, h * 0.55)], shade(c, 1.2))
        cv.line([(w * 0.62, h * 0.35), (w * 0.72, h * 0.62), (w * 0.86, h * 0.7)], 0.9, shade(c, 0.6))
    else:
        cv.d.pieslice(cv.P([(0, 0), (w, h * 2)]), 180, 360, fill=rgb(c))
        cv.d.pieslice(cv.P([(w * 0.12, h * 0.25), (w * 0.88, h * 2)]), 200, 300, fill=rgb(shade(c, 1.18)))
        cv.rrect(0, h * 0.82, w, h, 1, shade(c, 0.7))
        for fx in (0.22, 0.5, 0.78):
            cv.ellipse(w * fx - 0.8, h * 0.86 - 0.8, w * fx + 0.8, h * 0.86 + 0.8, 0xffffff, 220)
    return cv.done(), cv.img_px(w / 2, h * 0.75), {'part': 'armFrontUpper', 'offset': [0, -6], 'layer': 5.5}  # down the arm, clear of the chin


def water_cape(m: Metrics, c: int, light: int):
    top, bot, h = m.torso_w * 0.7, m.torso_w * 1.1, m.torso_len * 1.75
    w = bot + 8
    cv = Canvas(m, w, h + 3)
    cx = w - top / 2 - 1
    hem = [(cx + top / 2 - (bot - top) * 0.2 - 5 + i * -(bot / 6), h - (1.5 if i % 2 else -1.5)) for i in range(7)]
    cv.poly([(cx - top / 2, 0), (cx + top / 2, 0), *hem], c, 235)
    cv.line([(cx - top * 0.2, h * 0.25), (cx - top * 0.5, h * 0.7), (cx - top * 0.9, h * 0.92)], 1.3, light, 200)
    cv.rrect(cx - top / 2 - 1, -0.5, cx + top / 2 + 1, 3, 1.5, shade(c, 0.8))
    return cv.done(), cv.img_px(cx, 1), {'part': 'torso', 'offset': [0, m.torso_len - 2], 'layer': -0.5}


def quiver(m: Metrics):
    w, h = m.torso_w * 0.36, m.torso_len * 0.95
    cv = Canvas(m, w + 6, h + 6)
    ox = 3
    for i, fx in enumerate((0.25, 0.5, 0.75)):
        x = ox + w * fx
        cv.line([(x, 6), (x, 0.5)], 0.7, 0xe8dcc0)
        cv.poly([(x - 1.6, 1.5 + i * 0.6), (x, -0.5 + i * 0.6), (x + 1.6, 1.5 + i * 0.6), (x, 3.5 + i * 0.6)], (0xffffff, 0x8fd06a, 0xffffff)[i])
    cv.rrect(ox, 4, ox + w, h + 4, w * 0.4, 0x6b4a2a)
    cv.rrect(ox - 0.5, 7, ox + w + 0.5, 9.5, 1, 0x4f8a3c)
    cv.rrect(ox - 0.5, h - 2, ox + w + 0.5, h + 0.5, 1, 0x4f8a3c)
    im = cv.done().rotate(24, resample=Image.BICUBIC, expand=True)  # top leans back so the arrow tips clear the shoulder
    return im, [round(im.width / 2, 2), round(im.height / 2, 2)], {'part': 'torso', 'offset': [-m.torso_w * 0.2, m.torso_len * 0.9], 'layer': -0.5}  # tucked behind: the body covers it, arrow tips peek over the shoulder


def sheath(m: Metrics, c: int, metal: int):
    """Sheathed sword on the hip, slung back and down. Sits under the front leg and arm."""
    L, wd = m.torso_len * 1.05, 4.2
    cv = Canvas(m, wd + 6, L + 8)
    x0 = 3
    cv.rrect(x0 - 1.2, 0, x0 + wd + 1.2, 2.2, 0.8, metal)                 # crossguard
    cv.rrect(x0 + wd * 0.25, -0.1, x0 + wd * 0.75, 0.3, 0.2, metal)
    cv.rrect(x0, 2, x0 + wd, L, wd * 0.45, c)                             # scabbard
    cv.rrect(x0 - 0.3, 3.2, x0 + wd + 0.3, 5, 0.6, metal)                 # throat band
    cv.poly([(x0, L - 3), (x0 + wd, L - 3), (x0 + wd / 2, L + 1.5)], metal)  # chape
    cv.line([(x0 + wd * 0.3, 7), (x0 + wd * 0.3, L - 5)], 0.6, shade(c, 1.5), 160)
    im = cv.done()
    tilt = 58  # degrees from vertical, tip trailing behind (-x)
    rot = im.rotate(-tilt, resample=Image.BICUBIC, expand=True)
    # pivot = top centre of the scabbard (the throat), tracked through the rotation
    px, py = (x0 + wd / 2) / m.k, 1 / m.k
    cx, cy = im.width / 2, im.height / 2
    a = math.radians(tilt)
    rx = cx + (px - cx) * math.cos(a) - (py - cy) * math.sin(a)
    ry = cy + (px - cx) * math.sin(a) + (py - cy) * math.cos(a)
    rx += (rot.width - im.width) / 2
    ry += (rot.height - im.height) / 2
    return rot, [round(rx, 2), round(ry, 2)], {'part': 'torso', 'offset': [m.torso_w * 0.12, 2.5], 'layer': 2.5}


def topknot(m: Metrics, hair: int, tie: int):
    """Hair bun tied at the crown, set behind the head so it peeks over the top."""
    d = m.head_w * 0.4
    cv = Canvas(m, d + 2, d * 1.25)
    cv.ellipse(1, 0, d + 1, d, hair)
    cv.ellipse(1 + d * 0.22, d * 0.12, 1 + d * 0.55, d * 0.42, shade(hair, 1.6), 200)   # sheen
    cv.rrect(1 + d * 0.2, d * 0.82, 1 + d * 0.8, d * 1.05, 0.8, tie)
    cv.rrect(1 + d * 0.3, d * 1.0, 1 + d * 0.7, d * 1.25, 0.8, hair)
    return cv.done(), cv.img_px(1 + d / 2, d * 1.25), {'part': 'head', 'offset': [-m.head_w * 0.3, m.head_top * 0.5], 'layer': 2.9}  # back of the crown, clear of the front quiff


def back_gear(m: Metrics, c: int):
    d = m.torso_w * 0.95
    cv = Canvas(m, d, d)
    r, cx = d / 2, d / 2
    teeth = 10
    pts = []
    for i in range(teeth * 4):
        a = i * math.pi * 2 / (teeth * 4)
        rr = r if (i % 4) in (1, 2) else r * 0.8
        pts.append((cx + rr * math.cos(a), cx + rr * math.sin(a)))
    cv.poly(pts, c)
    cv.ellipse(cx - r * 0.55, cx - r * 0.55, cx + r * 0.55, cx + r * 0.55, shade(c, 0.75))
    cv.ellipse(cx - r * 0.22, cx - r * 0.22, cx + r * 0.22, cx + r * 0.22, shade(c, 1.25))
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        cv.ellipse(cx + r * 0.38 * math.cos(a) - 1, cx + r * 0.38 * math.sin(a) - 1, cx + r * 0.38 * math.cos(a) + 1, cx + r * 0.38 * math.sin(a) + 1, shade(c, 0.5))
    return cv.done(), cv.img_px(cx, cx), {'part': 'torso', 'offset': [-m.torso_w * 0.18, m.torso_len * 0.6], 'layer': -0.5, 'spin': 90}


def crown(m: Metrics, gold: int, jewel: int):
    """Malcor's Hollow Crown: a tall gold band with five spikes and dark jewels, floating a little above the head."""
    w, h = m.head_w * 1.0, m.head_w * 0.62
    cv = Canvas(m, w, h)
    band_y = h * 0.62
    pts = [(0, h)]
    for i in range(5):
        x0 = w * i / 5
        pts += [(x0, band_y), (x0 + w * 0.1, h * (0.02 if i == 2 else 0.14)), (x0 + w * 0.2, band_y)]
    pts += [(w, h)]
    cv.poly(pts, gold)
    cv.rrect(0, band_y, w, h, 1, shade(gold, 0.75))
    for i in range(5):
        cx = w * (i + 0.5) / 5
        cv.ellipse(cx - 1.3, (band_y + h) / 2 - 1.3, cx + 1.3, (band_y + h) / 2 + 1.3, jewel)
    cv.ellipse(w / 2 - 1.6, h * 0.3 - 1.6, w / 2 + 1.6, h * 0.3 + 1.6, jewel)
    return cv.done(), cv.img_px(w / 2, h), {'part': 'head', 'offset': [0, m.head_top - 3], 'layer': 3.5}


def royal_cape(m: Metrics, c: int, trim: int):
    top, bot, h = m.torso_w * 0.8, m.torso_w * 1.35, m.torso_len * 1.9
    w = bot + 8
    cv = Canvas(m, w, h + 3)
    cx = w - top / 2 - 1
    cv.poly([(cx - top / 2, 0), (cx + top / 2, 0), (cx + top / 2 - 3, h), (cx - bot + 2, h - 1)], c, 245)
    cv.line([(cx + top / 2 - 3, h - 1), (cx - bot + 2, h - 2)], 1.6, trim)
    cv.rrect(cx - top / 2 - 1, -0.5, cx + top / 2 + 1, 3.2, 1.5, trim)
    return cv.done(), cv.img_px(cx, 1), {'part': 'torso', 'offset': [0, m.torso_len - 2], 'layer': -0.5}


def ice_shard(m: Metrics):
    """Solstice's lead fist: a cluster of ice crystals."""
    w, h = m.head_w * 0.5, m.head_w * 0.6
    cv = Canvas(m, w, h)
    for (x, top, half, c) in ((0.5, 0.0, 0.18, 0x7fd4ff), (0.25, 0.3, 0.14, 0xbfeaff), (0.75, 0.25, 0.14, 0x4fa8e0)):
        cv.poly([(w * x, h * top), (w * (x + half), h * 0.75), (w * x, h), (w * (x - half), h * 0.75)], c, 235)
    return cv.done(), cv.img_px(w / 2, h), {'part': 'armFrontLower', 'offset': [0, -2], 'layer': 5.6, 'flicker': 2}


def fist_flame(m: Metrics):
    """Solstice's rear fist: a small flame."""
    w, h = m.head_w * 0.5, m.head_w * 0.6
    cv = Canvas(m, w, h)
    for f, c in ((1.0, 0xd9542b), (0.7, 0xff9a3c), (0.42, 0xffd27a)):
        cx, base, fw, fh = w * 0.5, h, w * 0.5 * f, h * f
        cv.poly([(cx - fw, base), (cx - fw * 0.7, base - fh * 0.55), (cx - fw * 0.2, base - fh * 0.75), (cx, base - fh),
                 (cx + fw * 0.3, base - fh * 0.7), (cx + fw * 0.75, base - fh * 0.5), (cx + fw, base)], c)
    return cv.done(), cv.img_px(w / 2, h), {'part': 'armBackLower', 'offset': [0, -2], 'layer': 0.6, 'flicker': 1}


def gear_for(fighter: str, m: Metrics) -> list:
    """[(image, pivot, attachment), ...] per fighter; colours follow each fighter's theme."""
    pieces = {
        'morrow': lambda: wizard_hat(m, 0x5b3fa8, 0x2a1f52, 0xffd27a),
        'pyra': lambda: flame_crest(m),
        'echo': lambda: visor(m),
        'vesh': lambda: ninja_mask(m),
        'kael': lambda: scarf(m, 0xe8f6f3, 0x4fb3a5),  # pale wind scarf, teal stripe (the shirt is teal)
        'sable': lambda: [sheath(m, 0x2e2a38, 0xa9b2bc), topknot(m, 0x2c2d31, 0xa9b2bc)],
        'brakka': lambda: pauldron(m, 0x8a7a66, stone=True),
        'tide': lambda: water_cape(m, 0x2f7fd0, 0xbfe6ff),
        'wren': lambda: quiver(m),
        'rook': lambda: back_gear(m, 0xb5862e),
        'malcor': lambda: [crown(m, 0xe0b84a, 0x6a2fa0), royal_cape(m, 0x2a1f3a, 0xe0b84a)],
        'solstice': lambda: [ice_shard(m), fist_flame(m), flame_crest(m)],
    }[fighter]()
    return pieces if isinstance(pieces, list) else [pieces]
