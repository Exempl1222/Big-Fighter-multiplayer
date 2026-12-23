#!/usr/bin/env python3
"""Redraw a fighter's existing sprite frames in pixel style, keeping each move's pose.

The rig poses are too plain for signature moves (a hammer hook becomes a jab). This takes
the pose from the fighter's existing frames instead: each frame is placed on a 256 canvas at
the anchor's scale, PixelLab estimates its skeleton (0.1 generations each), and that skeleton
drives the pixel anchor (up to 15 frames per call, 4 generations).

  python3 tools/pixellab/from_frames.py --fighter brakka --anchor a.png --kp a_kp.json \
      --frames brakkaHammerHook,hurt,defend=blockHold --description "..." --seeds 31,32,33 --out out/

`pose=frame` uses another frame's art for a pose name. A new fighter with no frames yet:
--images <folder> with one transparent PNG per pose (idle.png sets the scale; air poses as <pose>_air.png). --dry-run stops after the skeletons
(cost 0.1 per frame) and writes skeleton_overlay.png to check them on the old art.
The anchor must come from this fighter's idle frame laid out the same way (idle 200 px tall,
feet at y=236 on a 256 canvas, downscaled to the anchor size).
"""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
import pl  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CANVAS, BODY_H, FEET_Y, AIR_Y = 256, 200, 236, 140
BONES = [("NECK", "NOSE"), ("NECK", "LEFT SHOULDER"), ("NECK", "RIGHT SHOULDER"), ("LEFT SHOULDER", "LEFT ELBOW"),
         ("LEFT ELBOW", "LEFT ARM"), ("RIGHT SHOULDER", "RIGHT ELBOW"), ("RIGHT ELBOW", "RIGHT ARM"), ("NECK", "LEFT HIP"),
         ("NECK", "RIGHT HIP"), ("LEFT HIP", "LEFT KNEE"), ("LEFT KNEE", "LEFT LEG"), ("RIGHT HIP", "RIGHT KNEE"),
         ("RIGHT KNEE", "RIGHT LEG")]


def kp_clean(kps):
    return [{"label": q["label"], "x": q["x"], "y": q["y"], "z_index": int(round(q.get("z_index", 0)))} for q in kps]


def compose(fighter, frame):
    """Place one frame on the 256 canvas at the anchor's scale (feet or air anchor fixed)."""
    data = json.load(open(ROOT / f"data/frames/{fighter}.json"))
    pose_frame = lambda n: data["poses"][n]["frame"] if n in data["poses"] else n  # noqa: E731  a pose name, or a frame name as is
    idle_h = data["frames"]["idle" if "idle" in data["frames"] else pose_frame("idle")]["size"][1]
    f = data["frames"][frame if frame in data["frames"] else pose_frame(frame)]
    s = BODY_H / idle_h
    im = Image.open(ROOT / f"assets/characters/{fighter}/frames/{f['image']}.png").convert("RGBA")
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    ax, ay = f["anchor"][0] * s, f["anchor"][1] * s
    out = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    out.alpha_composite(im, (round(CANVAS / 2 - ax), round((AIR_Y if f.get("air") else FEET_Y) - ay)))
    return out  # alpha_composite crops anything off-canvas (wide frames such as lying)


def compose_loose(folder, frame):
    """A loose pose image (no frame data yet): scale so idle.png's figure is BODY_H tall,
    centre the figure, feet (bottom of the figure) on FEET_Y. Name air poses *_air.png."""
    folder = Path(folder)
    idle = Image.open(folder / "idle.png").convert("RGBA")
    s = BODY_H / (idle.getbbox()[3] - idle.getbbox()[1])
    path = folder / f"{frame}.png"
    if not path.exists():
        path = folder / f"{frame}_air.png"
    im = Image.open(path).convert("RGBA")
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    y = AIR_Y - im.height / 2 if path.stem.endswith("_air") else FEET_Y - im.height
    out = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    out.alpha_composite(im, (round(CANVAS / 2 - im.width / 2), round(y)))
    return out


def overlay(imgs, kps, names, path):
    w = CANVAS
    sheet = Image.new("RGBA", (w * min(5, len(names)), (w + 16) * ((len(names) + 4) // 5)), (55, 58, 70, 255))
    d = ImageDraw.Draw(sheet)
    for i, (im, kp, n) in enumerate(zip(imgs, kps, names)):
        x, y = (i % 5) * w, (i // 5) * (w + 16)
        sheet.alpha_composite(im, (x, y + 16))
        d.text((x + 4, y + 2), n, fill="white")
        p = {q["label"]: (x + q["x"] * w, y + 16 + q["y"] * w) for q in kp}
        for a, b in BONES:
            if a in p and b in p:
                d.line([p[a], p[b]], fill=(255, 210, 0) if "LEFT" in a + b else (0, 190, 255), width=2)
    sheet.save(path)


def main():
    global ROOT, BODY_H, FEET_Y, AIR_Y
    ap = argparse.ArgumentParser()
    ap.add_argument("--fighter", help="read poses from data/frames/<fighter>.json")
    ap.add_argument("--images", help="or: a folder of loose pose images on transparent backgrounds (needs idle.png)")
    ap.add_argument("--anchor", required=True)
    ap.add_argument("--kp", required=True)
    ap.add_argument("--frames", required=True, help="comma list; pose=frame uses another frame's art")
    ap.add_argument("--description", required=True, help="what the character looks like")
    ap.add_argument("--action", default="powerful fighting moves")
    ap.add_argument("--seeds", default="31,32,33")
    ap.add_argument("--out", required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--root", help="read data/frames and assets/characters from this checkout (e.g. a git worktree of the Gemini frames)")
    ap.add_argument("--body-h", type=int, default=BODY_H, help="idle height on the canvas: the anchor's own height (native 256 anchors are not 200)")
    ap.add_argument("--feet-y", type=int, default=FEET_Y, help="canvas y of the feet (248 for an anchor already on the game canvas)")
    a = ap.parse_args()
    if a.root:
        ROOT = Path(a.root).resolve()
    AIR_Y = round(a.feet_y - (FEET_Y - AIR_Y) * a.body_h / BODY_H)  # keep air poses the same height above the feet
    BODY_H, FEET_Y = a.body_h, a.feet_y
    if not (a.fighter or a.images):
        sys.exit("give --fighter or --images")
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    pairs = [tuple(s.split("=", 1)) if "=" in s else (s, s) for s in a.frames.split(",")]
    names = [p for p, _ in pairs]
    if len(names) > 15:
        sys.exit("at most 15 frames per call")

    cache = out / "old_kp.json"
    kps = json.load(open(cache)) if cache.exists() else {}
    imgs = []
    for pose, frame in pairs:
        im = compose_loose(a.images, frame) if a.images else compose(a.fighter, frame)
        im.save(out / f"{pose}_old256.png")
        imgs.append(im)
        if pose not in kps:
            r = pl.call("POST", "/estimate-skeleton", {"image": pl.b64(out / f"{pose}_old256.png")})
            if "keypoints" not in r:
                sys.exit(f"estimate failed for {pose}: {r}")
            kps[pose] = r["keypoints"]
            json.dump(kps, open(cache, "w"))
    overlay(imgs, [kps[n] for n in names], names, out / "skeleton_overlay.png")
    print("skeletons:", out / "skeleton_overlay.png", "(yellow = LEFT, the near side)")
    if a.dry_run:
        return

    first_kp = kp_clean(json.load(open(a.kp)))
    frames = [kp_clean(kps[n]) for n in names]

    def run(seed):
        r = pl.call("POST", "/animate-with-skeleton-v3", {
            "description": a.description, "action": a.action, "direction": "east", "view": "side",
            "first_frame": pl.b64(a.anchor), "first_frame_keypoints": first_kp, "keypoints": frames, "seed": seed})
        if "background_job_id" not in r:
            return f"seed {seed}: not started {r}"
        res = pl.wait(r["background_job_id"])
        if res.get("status") != "completed":
            return f"seed {seed}: {str(res)[:300]}"
        d = out / f"s{seed}"
        d.mkdir(exist_ok=True)
        for n, img in zip(names, res["last_response"]["images"]):
            pl.save(img, d / f"{n}.png")
        return f"seed {seed}: {res.get('usage')} -> {d}"

    with ThreadPoolExecutor(3) as ex:  # Tier 2 runs three jobs at once
        for line in ex.map(run, [int(s) for s in a.seeds.split(",")]):
            print(line)


if __name__ == "__main__":
    main()
