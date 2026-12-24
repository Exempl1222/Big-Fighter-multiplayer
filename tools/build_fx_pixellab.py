"""PixelLab /vfx sheets -> looping effect sheets for the game: python3 tools/build_fx_pixellab.py

assets/vendor/pixellab-fx/<name>.png + .json (as tools/pixellab/vfx.py downloads them) ->
assets/fxanim/<name>.png (one padded grid) + data/fx/effects.json (cell size, frame count, fps, body box and ground line).
assets/vendor/pixellab-fx/stills/<name>.png: one picture that erupts from the ground; its thrust, glint and shatter frames are
made here (STILLS) and written with their `phases`.
assets/vendor/pixellab-fx/frames/<name>_<n>.png: drawn frames played as a loop (LOOPS).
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
    cut = {n: Image.open(SRC / f"frames/{name}_{n}.png").convert("RGBA") for n in set(spec["order"])}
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
    DATA.write_text(json.dumps(effects, indent=1) + "\n")
    for k, v in effects.items():
        print(k, v)
