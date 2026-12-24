"""PixelLab /vfx sheets -> looping effect sheets for the game: python3 tools/build_fx_pixellab.py

assets/vendor/pixellab-fx/<name>.png + .json (as tools/pixellab/vfx.py downloads them) ->
assets/fxanim/<name>.png (one padded grid) + data/fx/effects.json (cell size, frame count, fps, body box and ground line).
Every frame of an effect keeps the same crop, so nothing jitters. Needs Pillow + numpy.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT, DATA = ROOT / "assets/vendor/pixellab-fx", ROOT / "assets/fxanim", ROOT / "data/fx/effects.json"
PAD = 4  # clear border round every cell: the game shrinks the art with mipmaps, which would bleed neighbours in
SOLID = 0.02  # a row or column belongs to the body when this share of it is painted in the average frame (drops and leaves do not)


def body_box(frames):
    """Box of the steady body, without the loose bits flying round it: what the game fits to the hit box."""
    cover = np.mean([np.asarray(f.getchannel("A")) > 0 for f in frames], axis=0)
    steady = cover >= 0.5
    ys = np.where(steady.mean(axis=1) >= SOLID)[0]
    xs = np.where(steady.mean(axis=0) >= SOLID)[0]
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def build(meta_path):
    meta = json.loads(meta_path.read_text())
    sheet = Image.open(meta_path.with_suffix(".png")).convert("RGBA")
    frames = []
    for f in meta["frames"]:
        r = f["frame"]
        frames.append(sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])))
    boxes = [f.getbbox() for f in frames if f.getbbox()]
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    w, h = x1 - x0 + 2 * PAD, y1 - y0 + 2 * PAD
    cols = max(1, min(len(frames), 2048 // w, round((len(frames) * h / w) ** 0.5)))
    out = Image.new("RGBA", (cols * w, -(-len(frames) // cols) * h))
    for i, f in enumerate(frames):
        out.paste(f.crop((x0, y0, x1, y1)), (i % cols * w + PAD, i // cols * h + PAD))
    out.save(OUT / f"{meta_path.stem}.png", optimize=True)
    bx0, by0, bx1, by1 = body_box(frames)
    return {"cell": [w, h], "frames": len(frames), "fps": round(1000 / meta["frames"][0]["duration"]),
            "body": [bx0 - x0 + PAD, by0 - y0 + PAD, bx1 - bx0, by1 - by0]}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    DATA.parent.mkdir(parents=True, exist_ok=True)
    effects = {p.stem: build(p) for p in sorted(SRC.glob("*.json"))}
    DATA.write_text(json.dumps(effects, indent=1) + "\n")
    for k, v in effects.items():
        print(k, v)
