#!/usr/bin/env python3
"""Animate a pixel-art anchor with PixelLab's skeleton endpoint, driven by the game's rig poses.

  # free: draw the skeletons that would be sent (no API call)
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --clip walk --dry-run --out out/

  # estimate the anchor skeleton once (0.1 generations), then run clips (about 2-4 generations each)
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --estimate --out out/
  # walk and run: approve gait.py mockups first, then drive the anchor with them
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --frames-kp out/walk_kp.json --clip-name walk --out walk/
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --clip walk --mode armsabs --out out/
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --poses kickHit,hurt,fallBack --out out/
  python3 tools/pixellab/run_clip.py --anchor a.png --kp a_kp.json --poses rollA,rollB,rollC,rollD,rollE --mode abs --out out/

Anchor: right-facing, <= 256 px (the tests used 128), made with POST /image-to-pixelart from a game frame.
Set PIXELLAB_TOKEN unless a proxy injects the key. Cost: 3 frames = 2 generations, up to 8 = 3, 15 = 4.
Frames come back at the anchor's size, named after the pose; a contact sheet is written beside them.
"""
import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import cycles  # noqa: E402
import pl  # noqa: E402
import rigmap  # noqa: E402

DESC = "game character, strict side view"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anchor", required=True)
    ap.add_argument("--kp", required=True, help="anchor skeleton json (written by --estimate)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--estimate", action="store_true", help="estimate the anchor skeleton and save it to --kp")
    ap.add_argument("--clip", choices=sorted(cycles.CYCLES))
    ap.add_argument("--frames-kp", help="approved skeleton frames from gait.py (<kind>_kp.json); replaces --clip/--poses (name with --clip-name)")
    ap.add_argument("--clip-name", default="gait", help="frame name prefix with --frames-kp (walk, run)")
    ap.add_argument("--poses", help="comma list of rig pose names (data/rigs/humanoid.json)")
    ap.add_argument("--mode", default=None, choices=["delta", "armsabs", "abs", "bones"])
    ap.add_argument("--description", default=DESC, help="what the character LOOKS like (noun phrase)")
    ap.add_argument("--action", default=None)
    ap.add_argument("--arm-gain", type=float, default=None, help="bones mode: 1.0 = rig arm swing, lower = softer (walk default 0.6)")
    ap.add_argument("--arm-len", type=float, default=1.0, help="bones mode: arm bone length factor (0.88 trims long arms)")
    ap.add_argument("--seed", type=int, default=5)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    if a.estimate:
        r = pl.call("POST", "/estimate-skeleton", {"image": pl.b64(a.anchor)})
        if "keypoints" not in r:
            sys.exit(f"estimate failed: {r}")
        for k in r["keypoints"]:  # the animate call rejects half z_index values (422)
            k["z_index"] = int(round(k.get("z_index", 0)))
        json.dump(r["keypoints"], open(a.kp, "w"))
        print("saved", a.kp, r.get("usage"))
        if not (a.clip or a.poses):
            return

    kp = json.load(open(a.kp))
    from PIL import Image
    size = Image.open(a.anchor).size[0]
    m = rigmap.Mapper(kp, size=size)
    if a.frames_kp:
        frames = json.load(open(a.frames_kp))
        names = [f"{a.clip_name}_c{i + 1}" for i in range(len(frames))]
        action = a.action or a.clip_name
        mode = "gait"
    elif a.clip:
        poses = cycles.CYCLES[a.clip]()
        names = [f"{a.clip}_c{i + 1}" for i in range(len(poses))]
        mode = a.mode or ("armsabs" if a.clip == "walk" else "delta")
        action = a.action or a.clip
    elif a.poses:
        names = a.poses.split(",")
        poses = [rigmap.RIG["poses"][n] for n in names]
        mode = a.mode or "delta"
        action = a.action or "fighting poses"
    else:
        sys.exit("give --clip or --poses")
    if not a.frames_kp:
        gain = a.arm_gain if a.arm_gain is not None else (0.6 if a.clip == "walk" else 1.0)
        frames = [m.frame(p, mode, arm_gain=gain, arm_len=a.arm_len) for p in poses]
    rigmap.overlay(frames, names, out / "skeleton_preview.png", size=size)
    print(f"{len(frames)} frames, mode {mode}; skeleton preview: {out / 'skeleton_preview.png'}")
    if a.dry_run:
        return

    fkp = [{k: v for k, v in q.items() if k in ("label", "x", "y", "z_index")} for q in kp]
    r = pl.call("POST", "/animate-with-skeleton-v3", {
        "description": a.description, "action": action, "direction": "east", "view": "side",
        "first_frame": pl.b64(a.anchor), "first_frame_keypoints": [{**q, "z_index": int(round(q.get("z_index", 0)))} for q in fkp], "keypoints": frames, "seed": a.seed})
    if "background_job_id" not in r:
        sys.exit(f"job not started: {r}")
    res = pl.wait(r["background_job_id"])
    print(res.get("status"), res.get("usage"))
    if res.get("status") != "completed":
        sys.exit(str(res)[:500])
    imgs = res["last_response"]["images"]
    ims = []
    for n, img in zip(names, imgs):
        pl.save(img, out / f"{n}.png")
        ims.append(Image.open(out / f"{n}.png").convert("RGBA"))
    z = 3
    sheet = Image.new("RGBA", (ims[0].width * z * len(ims), ims[0].height * z), (70, 70, 80, 255))
    for i, im in enumerate(ims):
        sheet.alpha_composite(im.resize((im.width * z, im.height * z), Image.NEAREST), (i * im.width * z, 0))
    sheet.save(out / "sheet.png")
    print("wrote", out / "sheet.png")


if __name__ == "__main__":
    main()
