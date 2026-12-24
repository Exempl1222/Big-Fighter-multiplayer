#!/usr/bin/env python3
"""Skeleton clips for an archer: the bow as two extra rig joints (its tips) hung from the front hand.

prop_clip.py puts a straight prop through the hand; a bow is a curve, so its tips sit behind the grip. Here the tips keep their
offset from the hand as measured on the anchor, turned and scaled per pose. The skeleton then gives tip, string hand and tip,
which is all the string needs (tools/pixellab/bowstring.py draws it).

  python3 tools/pixellab/bow_clip.py --anchor a.png --kp a_kp.json --bow 156,99,152,217,165,159 --specs specs.json --out out/   # free preview
  python3 tools/pixellab/bow_clip.py ... --clip ground --seed 31 --send

A pose may give "px" (every joint and both tips in pixels) instead of body and bow, for walk and run frames.

--bow   top tip, bottom tip, grip in anchor pixels.
--specs {clip: {"action": text, "poses": {name: {"body": moves.py spec, "bow": [angle, scale, slide], "draw": [ex, ey, hx, hy]}}}}
        angle  degrees the top tip leans forward (0 = as on the anchor); level aim needs about 0
        scale  under 1 = canted: a bow turned about the arrow line looks shorter from the side
        slide  px the hand sits above the grip along the bow (optional)
        draw   string elbow and hand, px from the neck (x forward, y down), turned with the lean; optional, replaces the R arm
Cost: 8 frames = 3 generations, 15 = 4.
"""
import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).parent))
import moves  # noqa: E402
import pl  # noqa: E402
import prop_clip  # noqa: E402

HAND = "LEFT ARM"  # the front (far) hand holds the bow


def turn(v, deg):
    a = math.radians(deg)
    return v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a)


def solve(spec, P, bow):
    if "px" in spec:  # joints already solved, for example a walk frame from gait.py
        return {k: tuple(v) for k, v in spec["px"].items()}
    px = moves.solve(spec["body"], P)
    if "draw" in spec:
        hip0 = [(P["LEFT HIP"][i] + P["RIGHT HIP"][i]) / 2 for i in (0, 1)]
        lean0 = math.degrees(math.atan2(P["NECK"][0] - hip0[0], hip0[1] - P["NECK"][1]))
        ex, ey, hx, hy = spec["draw"]
        for lab, v in (("RIGHT ELBOW", (ex, ey)), ("RIGHT ARM", (hx, hy))):
            v = turn(v, spec["body"][0] - lean0)
            px[lab] = (px["NECK"][0] + v[0], px["NECK"][1] + v[1])
    ang, scale, *sl = spec.get("bow", [0, 1])
    slide = sl[0] if sl else 0
    grip = (P[HAND][0], P[HAND][1])
    for lab, tip in ((prop_clip.TOP, bow[0:2]), (prop_clip.BOT, bow[2:4])):
        v = turn(((tip[0] - grip[0]), (tip[1] - grip[1]) * scale + slide), ang)
        px[lab] = (px[HAND][0] + v[0], px[HAND][1] + v[1])
    return px


def to_kp(px, kp, size):
    z = {k["label"]: int(round(k.get("z_index", 0))) for k in kp}
    labs = [k["label"] for k in kp] + [prop_clip.TOP, prop_clip.BOT]
    return [{"label": n, "x": round(min(max(px[n][0] / size, 0), 1), 4), "y": round(min(max(px[n][1] / size, 0), 1), 4),
             "z_index": z.get(n, z[HAND])} for n in labs]


def draw(px, anchor, name, string):
    im = moves.draw({**px, "_LEFT CLAW": px["LEFT ARM"], "_RIGHT CLAW": px["RIGHT ARM"]}, anchor, name)
    d = ImageDraw.Draw(im)
    t, b = px[prop_clip.TOP], px[prop_clip.BOT]
    d.line([t, px[HAND], b], fill=(190, 120, 60), width=3)
    d.line([t, px["RIGHT ARM"], b] if string else [t, b], fill=(240, 230, 200), width=1)
    off = [n for n, (x, y) in px.items() if not (6 <= x <= 250 and 6 <= y <= 250)]
    if off:
        d.text((4, 236), "OFF: " + ",".join(off), fill=(255, 90, 90))
        print(name, "off canvas:", off)
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anchor", required=True)
    ap.add_argument("--kp", required=True)
    ap.add_argument("--bow", required=True)
    ap.add_argument("--specs", required=True)
    ap.add_argument("--clip", help="one clip of the specs file (default: all, preview only)")
    ap.add_argument("--only", help="comma list of poses")
    ap.add_argument("--out", required=True)
    ap.add_argument("--description", default="game character, strict side view")
    ap.add_argument("--seed", type=int, default=31)
    ap.add_argument("--ledger", help="jsonl file the job receipt is added to")
    ap.add_argument("--no-bow", action="store_true", help="plain 18-joint skeleton: the anchor has empty hands (bow drawn on the back in code)")
    ap.add_argument("--send", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    anchor = Image.open(a.anchor).convert("RGBA")
    size = anchor.width
    kp = json.load(open(a.kp))
    P = moves.anchor_px(kp, size)
    bow = [float(v) for v in a.bow.split(",")]
    P[HAND] = (bow[4], bow[5])  # the estimate sits on the wrist; the grip is where the bow is held
    clips = json.load(open(a.specs))
    clips = {k: v for k, v in clips.items() if not a.clip or k == a.clip}
    only = a.only.split(",") if a.only else None
    for cname, c in clips.items():
        names = [n for n in c["poses"] if not only or n in only]
        px = {n: solve(c["poses"][n], P, bow) for n in names}
        tiles = [draw(px[n], anchor, n, c["poses"][n].get("drawn", False)) for n in names]
        sheet = Image.new("RGBA", (5 * 256, -(-len(names) // 5) * 256), (40, 42, 50, 255))
        for i, t in enumerate(tiles):
            sheet.alpha_composite(t, (i % 5 * 256, i // 5 * 256))
        sheet.save(out / f"{cname}_skeletons.png")
        json.dump({n: px[n] for n in names}, open(out / f"{cname}_px.json", "w"))
        if not a.send:
            continue
        first = to_kp({**P, prop_clip.TOP: bow[0:2], prop_clip.BOT: bow[2:4]}, kp, size)
        frames = [to_kp(px[n], kp, size) for n in names]
        props = {"rig": prop_clip.rig(HAND)}
        if a.no_bow:
            first, frames, props = first[:-2], [f[:-2] for f in frames], {}
        r = pl.call("POST", "/animate-with-skeleton-v3", {
            "description": a.description, "action": c["action"], "direction": "east", "view": "side",
            "first_frame": pl.b64(a.anchor), "first_frame_keypoints": first, "keypoints": frames,
            **props, "template_id": "mannequin", "seed": a.seed})
        if "background_job_id" not in r:
            sys.exit(f"job not started: {r}")
        res = pl.wait(r["background_job_id"])
        print(cname, a.seed, res.get("status"), res.get("usage"))
        if a.ledger:
            open(a.ledger, "a").write(json.dumps({"what": f"{out.name} {cname} s{a.seed}", "job": r["background_job_id"],
                                                  "status": res.get("status"), "usage": res.get("usage")}) + "\n")
        if res.get("status") != "completed":
            sys.exit(str(res)[:500])
        for n, img in zip(names, res["last_response"]["images"]):
            pl.save(img, out / f"{n}_s{a.seed}.png")


if __name__ == "__main__":
    main()
