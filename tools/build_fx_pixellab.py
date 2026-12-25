"""PixelLab /vfx sheets -> looping effect sheets for the game: python3 tools/build_fx_pixellab.py

assets/vendor/pixellab-fx/<name>.png + .json (as tools/pixellab/vfx.py downloads them) ->
assets/fxanim/<name>.png (one padded grid) + data/fx/effects.json (cell size, frame count, fps, body box and ground line).
assets/vendor/pixellab-fx/stills/<name>.png: one picture that erupts from the ground; its thrust, glint and shatter frames are
made here (STILLS) and written with their `phases`.
assets/vendor/pixellab-fx/frames/<name>_<n>.png: drawn frames played as a loop (LOOPS).
assets/vendor/pixellab-fx/pixen/<name>.png: single pictures (PIXEN) and the grey bits the game tints (PARTICLES -> assets/fx).
Every frame of an effect keeps the same crop, so nothing jitters. Needs Pillow + numpy.
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT, DATA = ROOT / "assets/vendor/pixellab-fx", ROOT / "assets/fxanim", ROOT / "data/fx/effects.json"
PAD = 4  # clear border round every cell: the game shrinks the art with mipmaps, which would bleed neighbours in
SOLID = 0.02  # a row or column belongs to the body when this share of it is painted in the average frame (drops and leaves do not)


ROOT_CUT = {"ash": 26}  # px off the bottom: its column came to a rounded point and hovered over the floor


def body_box(frames):
    """Box of the steady body, without the loose bits flying round it: what the game fits to the hit box."""
    cover = np.mean([np.asarray(f.getchannel("A")) > 0 for f in frames], axis=0)
    steady = cover >= 0.5
    ys = np.where(steady.mean(axis=1) >= SOLID)[0]
    xs = np.where(steady.mean(axis=0) >= SOLID)[0]
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


STILLS = {  # lean = the way the shards point (degrees above the ground, facing right): they thrust out of the floor along it
    "iceSpike1": {"lean": 48}, "iceSpike2": {"lean": 52}, "iceSpike3": {"lean": 50, "trim": True}, "iceSpike4": {"lean": 55},
    "iceWall": {"lean": 80, "slim": 0.65},
    # small in the game: `tall` redraws them near the size they are shown, so their pixels match the fighters'
    "rock1": {"lean": 52, "glint": False, "tall": 62}, "rock2": {"lean": 42, "glint": False, "tall": 74},
    "rock3": {"lean": 58, "glint": False, "tall": 54}, "rock4": {"lean": 48, "glint": False, "tall": 82},
    "thorn1": {"lean": 60, "glint": False, "tall": 74, "sinks": True}, "thorn2": {"lean": 60, "glint": False, "tall": 80, "sinks": True},
    "thorn3": {"lean": 60, "glint": False, "tall": 70, "sinks": True}, "thorn4": {"lean": 60, "glint": False, "tall": 84, "sinks": True},
}
# frames/<name>_<n>.png played as a loop: order, frames a second, and the side a sprite is lined up on (its leading edge)
LOOPS = {
    "geyser": {"order": range(1, 9), "fps": 15},
    "wave": {"order": range(1, 9), "fps": 12},
    "tornado": {"order": range(1, 9), "fps": 15},
    "flame": {"order": (1, 2, 3), "fps": 10},
    "flameGreen": {"of": "flame", "order": (1, 2, 3), "fps": 10, "green": True},
    "hand": {"order": (1, 2, 3, 2), "fps": 8, "align": "left"},
    "blade": {"order": (1, 2), "fps": 12, "align": "right"},
    "wrench": {"order": (1,), "fps": 1, "steel": True},  # Rook holds a grey one; PixelLab drew brass,
}
THRUST = (0.24, 0.62, 0.9)  # how far out the shards are: tips showing (the warning), then two frames of eruption
GLINT, SHATTER, CHUNKS = 5, 4, 26


def erupting(path, lean, trim=False, glint=True, tall=None, slim=1, sinks=False):
    """Frames of a still bursting from the ground: tips, thrust, held with a glint crossing it, shattering."""
    art = Image.open(path).convert("RGBA")
    art = art.crop(art.getbbox())
    resized = tall or slim != 1
    if resized:
        tall = tall or art.height
        art = art.resize((round(art.width * tall / art.height * slim), tall), Image.LANCZOS)
    a = np.asarray(art).copy()
    if resized:  # hard edges again after the resize
        a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
    a[-3:][a[-3:, :, :3].min(axis=2) > 235] = 0  # a stray white line the model left under one of them
    a[a[..., 3] == 0] = 0
    h, w = a.shape[:2]
    yy, xx = np.mgrid[:h, :w]
    if trim:  # the model cut this one's snow off in a straight line at the left: round it down to the floor
        a[(xx < 26) & (yy < h - 6 - 34 * np.sqrt(np.clip(xx / 26, 0, 1)))] = 0
    side, top = 40, 16  # room for the flying chunks
    W, H = w + 2 * side, h + top
    ang = math.radians(lean)

    def frame(px, dx=0, dy=0):
        out = Image.new("RGBA", (W, H))
        out.paste(Image.fromarray(px), (side + dx, top + dy))  # whatever is below the floor falls off the canvas
        return out

    frames = [frame(a, -round((1 - t) * h / math.tan(ang)), round((1 - t) * h)) for t in THRUST]
    frames.append(frame(a))
    solid = a[..., 3] > 0
    for i in range(GLINT if glint else 0):  # a hard-edged white band crossing the faces, two steps wide
        at = (xx * math.sin(ang) + yy * math.cos(ang)) - (i + 0.5) / GLINT * (w * math.sin(ang) + h * math.cos(ang))
        g = a.copy()
        lit = solid & (np.abs(at) < 5) & (a[..., :3].sum(axis=2) > 330)
        g[lit, :3] = (g[lit, :3].astype(int) + (255, 255, 255)) // 2
        frames.append(frame(g))
    hold = len(frames) - len(THRUST)
    if sinks:  # vines draw back into the ground the way they came
        frames += [frame(a, -round((1 - t) * h / math.tan(ang)), round((1 - t) * h)) for t in (0.85, 0.6, 0.35, 0.15)]
        return frames, {"thrust": len(THRUST), "hold": hold, "shatter": SHATTER}, [side, top, w, h]
    rng = np.random.default_rng(7)
    ys, xs = np.where(solid)
    pick = rng.choice(len(ys), CHUNKS, replace=False)
    seeds = np.stack([xs[pick], ys[pick]], axis=1)
    owner = np.argmin([(xx - x) ** 2 + (yy - y) ** 2 for x, y in seeds], axis=0)
    along = lambda x, y: (xx - x) * math.cos(ang) - (yy - y) * math.sin(ang)
    across = lambda x, y: (xx - x) * math.sin(ang) + (yy - y) * math.cos(ang)
    for k in range(1, SHATTER + 1):
        out = Image.new("RGBA", (W, H))
        for c, (x, y) in enumerate(seeds):
            if rng.random() < (k - 1) * 0.16:
                continue
            piece = a.copy()
            keep = (owner == c) & solid & (np.abs(along(x, y)) * 0.55 + np.abs(across(x, y)) * 1.7 < (27 - 5 * k) * min(1, h / 120))  # slivers along the grain, shrinking as they fly
            piece[~keep] = 0
            push = k * (3 + 5 * (h - y) / h)
            dx = round(push * math.cos(ang) + (x - w / 2) / w * 6 * k)
            dy = round(-push * 0.5 + 2.2 * k * k)
            layer = frame(piece, dx, dy)
            out.alpha_composite(layer)
        frames.append(out)
    return frames, {"thrust": len(THRUST), "hold": hold, "shatter": SHATTER}, [side, top, w, h]


def pack(name, frames):
    boxes = [f.getbbox() for f in frames if f.getbbox()]
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    w, h = x1 - x0 + 2 * PAD, y1 - y0 + 2 * PAD
    cols = max(1, min(len(frames), 2048 // w, round((len(frames) * h / w) ** 0.5)))
    out = Image.new("RGBA", (cols * w, -(-len(frames) // cols) * h))
    for i, f in enumerate(frames):
        out.paste(f.crop((x0, y0, x1, y1)), (i % cols * w + PAD, i // cols * h + PAD))
    out.save(OUT / f"{name}.png", optimize=True)
    return w, h, x0, y0


def build_still(name):
    frames, phases, (bx, by, bw, bh) = erupting(SRC / f"stills/{name}.png", **STILLS[name])
    w, h, x0, y0 = pack(name, frames)
    return {"cell": [w, h], "frames": len(frames), "fps": 30, "body": [bx - x0 + PAD, by - y0 + PAD, bw, bh], "phases": phases}


def build_loop(name):
    spec = LOOPS[name]
    cut = {n: Image.open(SRC / f"frames/{spec.get('of', name)}_{n}.png").convert("RGBA") for n in set(spec["order"])}
    if spec.get("green"):
        cut = {n: green(im) for n, im in cut.items()}
    if spec.get("steel"):
        for n, im in cut.items():
            p = np.asarray(im).astype(float)
            grey = p[..., :3] @ (0.35, 0.5, 0.15)
            p[..., :3] = np.clip(grey[..., None] * (0.98, 1.06, 1.16), 0, 255)
            cut[n] = Image.fromarray(p.astype(np.uint8))
    if spec.get("align"):  # separate drawings of one thing: put the same edge and middle in the same place
        cut = {n: im.crop(im.getbbox()) for n, im in cut.items()}
        w, h = max(im.width for im in cut.values()), max(im.height for im in cut.values())
        for n, im in cut.items():
            c = Image.new("RGBA", (w, h))
            c.paste(im, (w - im.width if spec["align"] == "right" else 0, (h - im.height) // 2))
            cut[n] = c
    frames = [cut[n] for n in spec["order"]]
    w, h, x0, y0 = pack(name, frames)
    if len(frames) > 4:
        bx0, by0, bx1, by1 = body_box(frames)
    else:
        bx0, by0, bx1, by1 = x0, y0, x0 + w - 2 * PAD, y0 + h - 2 * PAD
    return {"cell": [w, h], "frames": len(frames), "fps": spec["fps"], "body": [bx0 - x0 + PAD, by0 - y0 + PAD, bx1 - bx0, by1 - by0]}


def build_freeze():
    """The ice a frozen fighter stands in, as two sheets: `iceBack` solid behind them, `iceFront` over them. The front is
    clear in the pale window so they stay sharp; its frame is half solid, the frost at the foot is solid, and a glint
    crosses it now and then."""
    im = Image.open(SRC / "stills/freeze-src.png").convert("RGBA")
    im = im.crop(im.getbbox())
    a = np.asarray(im).copy()
    h, w = a.shape[:2]
    r, g, b = (a[..., i].astype(int) for i in range(3))
    white = (r > 225) & (g > 240)
    pale = (r > 150) & (g > 225) & ~white
    y, x = np.mgrid[:h, :w]
    alpha = np.where(pale, 0.16, np.where(white, 0.5, 0.45))
    alpha = np.where(y > h * 0.9, 1, alpha)
    front = []
    for k in range(16):
        f = a.copy()
        band = np.abs(x + y * 0.5 - k * 38) < 9 if k < 6 else np.zeros((h, w), bool)
        glint = band & (pale | white) & (y <= h * 0.9)
        f[glint, :3] = 255
        f[..., 3] = np.round(a[..., 3] * np.where(glint, 0.55, alpha)).astype(np.uint8)
        front.append(Image.fromarray(f))
    out = {}
    for name, frames in (("iceBack", [im]), ("iceFront", front)):
        cw, ch, _, _ = pack(name, frames)
        out[name] = {"cell": [cw, ch], "frames": len(frames), "fps": 10, "body": [PAD, PAD, w, h]}
    return out


# pixen/<name>.png: single pictures (tools/pixellab/pixen.py, 1 generation each). `sweep` = the way a strike sweeps in before it breaks
# up (right, down, up, out); `stream` = a tail that ripples, px; `green` = Pyra's fire; `grey` = tinted per use; `embers` = stray orange sparks turned green
PIXEN = {
    "arrow": {}, "snareArrow": {}, "powerArrow": {"stream": 1}, "lance": {}, "frostBolt": {}, "boulder": {}, "orb": {}, "arcBolt": {}, "cog": {}, "feedback": {},
    "star": {}, "glyph": {}, "marker": {}, "turret": {},
    "fireBolt": {"stream": 2}, "greenBolt": {"of": "fireBolt", "stream": 2, "green": True}, "gale": {"stream": 1}, "undertow": {},
    "stunStar": {}, "mark": {}, "muteIcon": {}, "vines": {}, "stonePlate": {}, "shieldIcon": {}, "wardIcon": {}, "burnFlame": {}, "steamPuff": {"of": "p_smoke"},
    "spiral": {"sweep": "out"}, "waterArc": {"sweep": "down"}, "claws": {"sweep": "down"}, "maceArc": {"sweep": "down"}, "shadowBind": {}, "shadowRise": {"of": "shadowBind", "sweep": "up"}, "crescent": {"sweep": "down"}, "cut": {"sweep": "right"},
    "soundRings": {"sweep": "right"}, "gearBurst": {"sweep": "out"}, "glitchBurst": {"sweep": "right"}, "arcaneSeal": {"sweep": "out"},
    "steamJet": {"sweep": "up"}, "upStreak": {"sweep": "up", "grey": True}, "scorch": {"green": True}, "kindleBlast": {"sweep": "right", "embers": True},
}
# pixen/p_<source>.png -> assets/fx/<name>.png: small greys the game tints (hits, dust, sparks, the bits round a fighter's fists)
PARTICLES = {"burst": "burst", "spark": "spark", "flame": "flame", "frost": "frost", "leaf": "leaf", "smoke": "smoke", "shade": "shade", "wisp": "wisp",
             "rock": "rock", "drop": "drop", "rune": "rune", "note": "note"}
GREEN = ((0, (6, 26, 18)), (70, (14, 92, 52)), (125, (40, 190, 104)), (180, (96, 236, 140)), (225, (200, 255, 212)), (255, (255, 255, 255)))


def light(a):
    return a[..., :3].astype(float) @ (0.35, 0.5, 0.15)


def green(im):
    a = np.asarray(im).copy()
    v = light(a)
    for c in range(3):
        a[..., c] = np.interp(v, [k for k, _ in GREEN], [rgb[c] for _, rgb in GREEN])
    return Image.fromarray(a)


def grey(im):
    a = np.asarray(im).copy()
    v = light(a)
    top = np.percentile(v[a[..., 3] > 0], 96)
    a[..., :3] = np.clip(v / top * 255, 0, 255)[..., None]
    return Image.fromarray(a)


def embers(im):
    a = np.asarray(im).copy()
    hot = a[..., 0].astype(int) > a[..., 1]
    a[hot, 0], a[hot, 1] = a[hot, 1], a[hot, 0]
    return Image.fromarray(a)


def flat(im):
    """No outline, two tones: a flash of light, not a metal star."""
    a = np.asarray(im).copy()
    a[..., :3] = np.where(light(a) > 150, 255, 214)[..., None]
    return Image.fromarray(a)


def sweeping(im, way):
    """Five frames of a strike: it sweeps in, stands whole, then breaks into bits."""
    a = np.asarray(im)
    h, w = a.shape[:2]
    y, x = np.mgrid[:h, :w]
    along = {"right": x / w, "down": y / h, "up": 1 - y / h, "out": np.hypot(x - w / 2, y - h / 2) / (min(w, h) / 2)}[way]
    bits = np.random.default_rng(5).random((h // 3 + 1, w // 3 + 1)).repeat(3, 0).repeat(3, 1)[:h, :w]
    frames = []
    for seen, gone in ((0.6, 0), (0.88, 0), (9, 0), (9, 0.22), (9, 0.55)):
        f = a.copy()
        f[(along > seen) | (bits < gone * (1.25 - np.clip(along, 0, 1)))] = 0  # it thins out from where it began
        frames.append(Image.fromarray(f))
    return frames


def streaming(im, px):
    """Four frames of a tail rippling behind a steady head (the art flies right)."""
    a = np.asarray(im)
    h, w = a.shape[:2]
    frames = []
    for k in range(4):
        f = np.zeros((h + 2 * px, w, 4), np.uint8)
        for x in range(w):
            dy = round(px * max(0, 1 - x / (w * 0.6)) * math.sin(x * 0.45 + k * math.pi / 2))
            f[px + dy:px + dy + h, x] = a[:, x]
        frames.append(Image.fromarray(f))
    return frames


def build_pixen(name):
    spec = PIXEN[name]
    im = Image.open(SRC / f"pixen/{spec.get('of', name)}.png").convert("RGBA")
    im = im.crop(im.getbbox())
    for key, fn in (("grey", grey), ("green", green), ("embers", embers)):
        if spec.get(key):
            im = fn(im)
    frames = sweeping(im, spec["sweep"]) if "sweep" in spec else streaming(im, spec["stream"]) if "stream" in spec else [im]
    w, h, x0, y0 = pack(name, frames)
    up = spec.get("stream", 0)
    return {"cell": [w, h], "frames": len(frames), "fps": 12, "body": [PAD - x0, PAD + up - y0, im.width, im.height]}


WHITE, PALE, BLUE, DEEP, INK = (255, 255, 255, 255), (186, 224, 255, 255), (86, 150, 232, 255), (44, 82, 168, 255), (22, 26, 56, 255)


def fading(a, along):
    """Five frames of a blade's trail: whole at the hit, then eaten from its tail (`along` 0) towards the blade, breaking into bits."""
    h, w = a.shape[:2]
    bits = np.random.default_rng(5).random((h // 2 + 1, w // 2 + 1)).repeat(2, 0).repeat(2, 1)[:h, :w]
    return [Image.fromarray(np.where((along < gone + (bits - 0.5) * 0.5 * (gone > 0))[..., None], 0, a).astype(np.uint8)) for gone in (0, 0, 0.3, 0.52, 0.74)]


def inked(a):
    on = a[..., 3] > 0
    edge = np.zeros_like(on)
    edge[1:] |= on[:-1]
    edge[:-1] |= on[1:]
    edge[:, 1:] |= on[:, :-1]
    edge[:, :-1] |= on[:, 1:]
    a[edge & ~on] = INK
    return a


SWING_R, SWING_TAIL = 88, 135  # art px from the shoulder to the sword's point; degrees of the swing left hanging in the air


def build_blades():
    """The trails of a swung and a stabbed blade (drawn here, no generation). A swing turns round the shoulder: thin where it
    began, widest at the blade, which points right (swooshArt.ts turns it). `body` starts at the shoulder for the swing."""
    R, m = SWING_R, 3
    left = round(R * math.sin(math.radians(SWING_TAIL - 90))) + m
    y, x = np.mgrid[-R - m:14, -left:R + m]
    r = np.hypot(x, y)
    t = 1 - (np.degrees(np.arctan2(-y, x)) - 5) / (SWING_TAIL - 5)  # 0 at the tail, 1 just short of the blade, so the steel stays in sight
    a = np.zeros((*x.shape, 4), np.uint8)
    inside = (t >= 0) & (t <= 1)
    wide = (2 + 33 * np.clip(t, 0, 1) ** 1.6) * np.clip((1.06 - t) / 0.12, 0, 1) ** 0.5  # rounded off where it meets the blade
    d = (R - r) / np.maximum(wide, 0.01)  # 0 on the outer edge, 1 on the inner
    a[inside & (d >= 0) & (d < 1)] = DEEP
    a[inside & (d >= 0) & (d < 0.86)] = BLUE
    a[inside & (d >= 0) & (d < 0.66)] = PALE
    a[inside & (d >= 0) & (d < 0.42)] = WHITE
    for at, start, thick in ((0.7, 0.5, 1.0),):  # the blade's grain
        a[inside & (t > start) & (np.abs(R - r - at * wide) < thick) & (d < 1)] = WHITE
    for at, start, end in ((0.6, 0.25, 0.62), (0.86, 0.45, 0.84)):  # torn gaps, so it reads as speed and not as a solid plate
        a[inside & (t > start) & (t < end) & (np.abs(R - r - at * wide) < 1.4)] = 0
    a = inked(a)
    cw, ch, x0, y0 = pack("swing", fading(a, np.clip(t, 0, 1)))
    out = {"swing": {"cell": [cw, ch], "frames": 5, "fps": 12, "body": [PAD - x0 + left, PAD - y0 + R + m, R, R]}}

    w, h = 150, 45
    y, x = np.mgrid[:h, :w]
    dy, head = np.abs(y - h // 2), 112
    half = np.where(x < head, 1 + 6.5 * (x / head) ** 1.5, 7.5 * (w - 4 - x) / (w - 4 - head))
    a = np.zeros((h, w, 4), np.uint8)
    lag = head + 22 - (dy / 3.4) ** 1.7  # the air bursting open round the point, clear of the streak itself
    a[(dy > 10) & (dy < 22) & (x < lag) & (x > lag - 5 * (1 - (dy - 10) / 14))] = WHITE
    for row, lo, hi in ((9, 14, 62), (13, 40, 84), (17, 58, 92)):
        a[(dy == row) & (x > lo) & (x < hi)] = WHITE
    a[(dy <= half) & (half > 0)] = BLUE
    a[dy <= half * 0.78] = PALE
    a[(dy <= half * 0.55) & (half > 0)] = WHITE
    a = inked(a)
    cw, ch, x0, y0 = pack("thrust", fading(a, x / w))
    out["thrust"] = {"cell": [cw, ch], "frames": 5, "fps": 12, "body": [PAD - x0, PAD - y0, w, h]}
    return out


def wrap(a, n):
    """Make a texture repeat sideways: its last `n` columns blend into its first along the least visible cut."""
    h, w = a.shape[:2]
    new, old = a[:, :n].astype(int), a[:, w - n:].astype(int)
    cost = ((new - old) ** 2).sum(-1).astype(float)
    for y in range(1, h):
        cost[y] += [cost[y - 1, max(0, x - 1):x + 2].min() for x in range(n)]
    out = a[:, :w - n].copy()
    x = int(cost[-1].argmin())
    for y in range(h - 1, -1, -1):
        out[y, :x] = old[y, :x]  # right of the last kept column comes this strip, then the picture's own start
        if y:
            lo = max(0, x - 1)
            x = lo + int(cost[y - 1, lo:x + 2].argmin())
    return out


def build_floor():
    """Collapse's floor, dark and lit, from one picture so the cracks stay put: squashed to the floor's angle, repeats both ways."""
    a = np.asarray(Image.open(SRC / "pixen/shadowFloor.png").convert("RGB"))
    a = wrap(wrap(a, 28).swapaxes(0, 1), 28).swapaxes(0, 1)
    a = a[:a.shape[0] // 2 * 2]
    glow = a[..., 0].astype(int) - a[..., 1]
    glow = np.maximum(glow[::2], glow[1::2])  # keep every thin crack when squashing
    stone = np.minimum(light(a[::2]), 60)[..., None] / 60
    crack, near = glow > 60, np.zeros(glow.shape, bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        near |= np.roll(crack, (dy, dx), (0, 1))
    out = {}
    for name, low, high, rim, core in (("shadowFloor", (10, 7, 16), (38, 27, 56), (20, 12, 32), (84, 48, 128)),
                                       ("shadowFloorLit", (44, 22, 78), (96, 54, 150), (150, 88, 232), (214, 172, 255))):
        f = np.array(low) + (np.array(high) - low) * (np.round(stone * 4) / 4)
        f[near] = rim
        f[crack] = core
        im = Image.fromarray(f.astype(np.uint8)).convert("RGBA")
        im.save(OUT / f"{name}.png", optimize=True)
        out[name] = {"cell": list(im.size), "frames": 1, "fps": 1, "body": [0, 0, *im.size]}
    return out


def build_ring():
    """A shockwave on the floor: a thin broken circle with chips knocked out of it (greys: the game tints and squashes it)."""
    n = 160
    y, x = np.mgrid[:n, :n]
    r, t = np.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5), np.arctan2(y - n / 2 + 0.5, x - n / 2 + 0.5)
    rough = 1.6 * np.sin(t * 9) + 1.1 * np.sin(t * 23 + 1)
    gap = np.sin(t * 7 + 0.6) > 0.82
    d = r - 74 - rough
    a = np.zeros((n, n, 4), np.uint8)
    for lo, hi, v in ((-6, 3, 70), (-4, 1, 200), (-2, 1, 255)):
        a[(d >= lo) & (d < hi) & ~gap] = (v, v, v, 255)
    inner = (np.abs(r - 58 - rough) < 1) & (np.sin(t * 5) > 0.1)
    a[inner] = (190, 190, 190, 255)
    Image.fromarray(a).save(ROOT / "assets/fx/ring.png", optimize=True)  # and round the point of a hit
    w, h, x0, y0 = pack("floorRing", [Image.fromarray(a)])
    return {"floorRing": {"cell": [w, h], "frames": 1, "fps": 1, "body": [PAD, PAD, w - 2 * PAD, h - 2 * PAD]}}


FROST_STEPS = 7


def build_frost():
    """Frost racing over the floor from under a palm (Rime Ring): drawn here, no source art. Cracked ice plates inside an ellipse;
    each frame reaches further from the palm behind a ragged white front, and the last one is the whole sheet lying still."""
    rng = np.random.default_rng(7)
    w, h = 264, 118
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    px, py = w / 2 + 40, h / 2 + 2  # her palm: ahead of her feet (facing right)
    seeds = np.stack([rng.uniform(0, w, 95), rng.uniform(0, h, 95)], 1)
    near = np.sort(np.stack([np.hypot(xx - sx, (yy - sy) * 1.9) for sx, sy in seeds]), axis=0)
    crack = near[1] - near[0]  # 0 on the line between two plates
    ang = np.arctan2((yy - py) * 2, xx - px)
    rag = sum(a * np.sin(ang * f + p) for a, f, p in ((7, 7, 0.4), (6, 13, 2.1), (5, 23, 4.0)))
    edge = np.hypot((xx - w / 2 + 0.5) / (w / 2 - 6), (yy - h / 2 + 0.5) / (h / 2 - 5)) + rag / 170
    dist = np.hypot(xx - px, (yy - py) * 2.1) + rag
    plate = np.argmin(np.stack([np.hypot(xx - sx, (yy - sy) * 1.9) for sx, sy in seeds]), axis=0)
    tone = rng.random(95)[plate]
    frames = []
    for k in range(1, FROST_STEPS + 1):
        front = (k / (FROST_STEPS - 1)) ** 0.8 * 178 if k < FROST_STEPS else 999
        on = (edge < 1) & (dist < front)
        a = np.zeros((h, w, 4), np.uint8)
        a[on] = (126, 200, 236, 150)
        a[on & (tone > 0.62)] = (166, 226, 248, 160)
        a[on & (tone < 0.2)] = (84, 160, 210, 150)
        a[on & (crack < 1.6)] = (222, 253, 249, 235)
        a[on & (edge > 0.955)] = (45, 134, 186, 230)
        a[on & (dist > front - 7)] = (250, 250, 250, 255)
        frames.append(Image.fromarray(a))
    cols = 4
    cw, ch = w + 2 * PAD, h + 2 * PAD
    sheet = Image.new("RGBA", (cols * cw, -(-len(frames) // cols) * ch))
    for i, f in enumerate(frames):
        sheet.paste(f, (i % cols * cw + PAD, i // cols * ch + PAD))
    sheet.save(OUT / "frostFloor.png", optimize=True)
    return {"frostFloor": {"cell": [cw, ch], "frames": len(frames), "fps": 1, "body": [PAD, PAD, w, h]}}


def build_particles():
    for name, src in PARTICLES.items():
        im = Image.open(SRC / f"pixen/p_{src}.png").convert("RGBA")
        im = (flat if name == "burst" else grey)(im.crop(im.getbbox()))
        side = max(im.size) + 2
        out = Image.new("RGBA", (side, side))
        out.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
        out.save(ROOT / f"assets/fx/{name}.png", optimize=True)
    # the halo of a fist: hard steps of light instead of a blur
    y, x = np.mgrid[:32, :32]
    r = np.hypot(x - 15.5, y - 15.5)
    halo = np.zeros((32, 32, 4), np.uint8)
    halo[..., :3] = 255
    halo[..., 3] = np.select([r < 5, r < 9, r < 13, r < 16], [150, 84, 42, 16], 0)
    Image.fromarray(halo).save(ROOT / "assets/fx/glow.png", optimize=True)


def build(meta_path):
    meta = json.loads(meta_path.read_text())
    sheet = Image.open(meta_path.with_suffix(".png")).convert("RGBA")
    frames = []
    for f in meta["frames"]:
        r = f["frame"]
        frames.append(sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])))
    if meta_path.stem in ROOT_CUT:
        floor = max(f.getbbox()[3] for f in frames) - ROOT_CUT[meta_path.stem]
        frames = [f.crop((0, 0, f.width, floor)) for f in frames]
    w, h, x0, y0 = pack(meta_path.stem, frames)
    bx0, by0, bx1, by1 = body_box(frames)
    return {"cell": [w, h], "frames": len(frames), "fps": round(1000 / meta["frames"][0]["duration"]),
            "body": [bx0 - x0 + PAD, by0 - y0 + PAD, bx1 - bx0, by1 - by0]}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    DATA.parent.mkdir(parents=True, exist_ok=True)
    effects = {p.stem: build(p) for p in sorted(SRC.glob("*.json"))}
    effects.update({n: build_still(n) for n in STILLS})
    effects.update({n: build_loop(n) for n in LOOPS})
    effects.update(build_freeze())
    effects.update({n: build_pixen(n) for n in PIXEN})
    effects.update(build_blades())
    effects.update(build_ring())
    effects.update(build_floor())
    effects.update(build_frost())
    build_particles()
    DATA.write_text(json.dumps(effects, indent=1) + "\n")
    print(len(effects), "effects,", len(PARTICLES) + 2, "particles")
