#!/usr/bin/env python3
"""Draw an archer's bowstring (and arrow) in code: PixelLab leaves the string straight on a draw and breaks it into dots.

string(im, px, drawn, arrow) takes a finished frame and its skeleton pixels (bow_clip.py writes <clip>_px.json): the skeleton
says where the tips should be, the nearest end of the bow's own wood says where they are, so the string always meets the bow.
"""
import math

from PIL import ImageDraw

STRING, SHAFT, HEAD, FLETCH, EDGE = (232, 220, 190, 255), (216, 197, 138, 255), (190, 198, 208, 255), (236, 232, 220, 255), (40, 26, 20, 255)
TOP, BOT = "prop top", "prop bottom"


def wood(c):
    r, g, b, a = c
    return a > 128 and r > 80 and r > g * 1.2 and g > b * 1.1 and r < 215


def tip(im, want, grip, reach=7):
    """The bow-wood pixel furthest from the grip close to where the skeleton puts the tip."""
    p = im.load()
    ux, uy = want[0] - grip[0], want[1] - grip[1]
    n = math.hypot(ux, uy)
    best = None
    for y in range(max(0, int(want[1]) - reach), min(im.height, int(want[1]) + reach + 1)):
        for x in range(max(0, int(want[0]) - reach), min(im.width, int(want[0]) + reach + 1)):
            if math.hypot(x - want[0], y - want[1]) <= reach and wood(p[x, y]):
                s = ((x - grip[0]) * ux + (y - grip[1]) * uy) / n - math.hypot(x - want[0], y - want[1]) / 2  # a boot nearby must not win
                if best is None or s > best[0]:
                    best = (s, x, y)
    return (best[1:], True) if best else ((round(want[0]), round(want[1])), False)


def find(im, want, grip):
    near = tip(im, want, grip)
    return near if near[1] else tip(im, want, grip, 13)


def string(im, px, drawn=False, arrow=False, hand=None, tips=None):
    """hand: string hand override; tips: ((x, y), (x, y)) override for a frame whose tips the search gets wrong."""
    out = im.convert("RGBA")
    grip = px["LEFT ARM"]
    (t, ok1), (b, ok2) = ((tips[0], True), (tips[1], True)) if tips else (find(out, px[TOP], grip), find(out, px[BOT], grip))
    d = ImageDraw.Draw(out)
    h = tuple(round(v) for v in (hand or px["RIGHT ARM"]))
    if drawn:
        d.line([t, h], fill=STRING)
        d.line([h, b], fill=STRING)
    else:
        d.line([t, b], fill=STRING)
    if arrow:
        gx, gy = grip
        a = math.atan2(gy - 4 - h[1], gx - h[0])
        ux, uy = math.cos(a), math.sin(a)
        at = lambda s, o=0: (round(s[0] + ux * o), round(s[1] + uy * o))  # noqa: E731
        end = at((gx, gy - 4), 12)
        d.line([(h[0], h[1] + 1), (end[0], end[1] + 1)], fill=EDGE)
        d.line([h, end], fill=SHAFT)
        d.line([at(h, 1), at(h, 6)], fill=FLETCH, width=3)
        nx, ny = -uy, ux
        d.polygon([at(end, 6), (round(end[0] + nx * 2), round(end[1] + ny * 2)), (round(end[0] - nx * 2), round(end[1] - ny * 2))], fill=HEAD, outline=EDGE)
    return out, ok1 and ok2, (t, b)
