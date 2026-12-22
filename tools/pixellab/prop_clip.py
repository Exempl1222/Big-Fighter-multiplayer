#!/usr/bin/env python3
"""Skeleton clips with a held prop (staff, spear) as two extra rig joints, so the prop stays whole and in hand.

The plain 18-joint skeleton has no prop, so PixelLab guesses it per frame (Morrow's staff went upright, slanted, bent).
Here the prop's two ends are joints of a custom `rig`, hung from the hand that holds it, and every frame places them
from a per-pose angle and grip:

  angle: degrees the prop's top end leans toward the facing side, from straight up (0 upright, 90 level pointing
         forward, 180 straight down, negative leans back)
  grip:  where the hand holds it, as a fraction of the length from the top end (0.36 = a third of the way down)
  grip:  "plant" instead of a number: slide the grip so the bottom end stands on the floor (a cane or staff planted
         on the ground; needs --ground)
  grip2: optional third value: the other hand on the prop too, at this fraction (two-handed poses); its elbow is
         solved from the anchor's arm bone lengths, bent downward

  # free: skeletons only
  python3 tools/pixellab/prop_clip.py --anchor a.png --kp a_kp.json --prop 167,110,154,245 \
      --poses lunge,hurt --angles angles.json --dry-run --out out/
  python3 tools/pixellab/prop_clip.py ... --clip walk --mode bones --arm-gain 0.45 --out out/

`--prop` is the prop's top and bottom in anchor pixels; `--angles` a json {pose or clip frame name: [angle, grip]};
frames not listed keep the anchor's angle and grip.
`--extra` a json of new named poses {name: {"base": rig pose, part: angle, ...}}: the base pose with those parts changed
(jumpRise / jumpApex / jumpFall from the one rig jump, or a second use of a pose under its own name). Cost as run_clip.py (8 frames = 3 generations).
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import cycles  # noqa: E402
import pl  # noqa: E402
import rigmap  # noqa: E402

PARENT = {
    "NECK": None, "NOSE": "NECK", "LEFT EYE": "NOSE", "RIGHT EYE": "NOSE", "LEFT EAR": "NOSE", "RIGHT EAR": "NOSE",
    "LEFT SHOULDER": "NECK", "LEFT ELBOW": "LEFT SHOULDER", "LEFT ARM": "LEFT ELBOW",
    "RIGHT SHOULDER": "NECK", "RIGHT ELBOW": "RIGHT SHOULDER", "RIGHT ARM": "RIGHT ELBOW",
    "LEFT HIP": "NECK", "LEFT KNEE": "LEFT HIP", "LEFT LEG": "LEFT KNEE",
    "RIGHT HIP": "NECK", "RIGHT KNEE": "RIGHT HIP", "RIGHT LEG": "RIGHT KNEE",
}
TOP, BOT = "prop top", "prop bottom"


def side(label):
    return "near" if label.startswith("LEFT") else "far" if label.startswith("RIGHT") else "mid"


def rig(hand):
    order = list(PARENT)
    joints = [{"name": n, "parent": PARENT[n], "side": side(n), "estimate": n} for n in order]
    joints += [{"name": TOP, "parent": hand, "side": side(hand), "estimate": None},
               {"name": BOT, "parent": hand, "side": side(hand), "estimate": None}]
    return joints


def other(hand):
    return hand.replace("LEFT", "RIGHT") if hand.startswith("LEFT") else hand.replace("RIGHT", "LEFT")


def second_hand(kps, hand, top, bot, grip2, bones, size):
    """Put the free hand on the prop at grip2; solve its elbow (two-bone IK, bent downward)."""
    o = other(hand)
    sh = next(k for k in kps if k["label"] == o.replace("ARM", "SHOULDER"))
    sx, sy = sh["x"] * size, sh["y"] * size
    hx, hy = top[0] + (bot[0] - top[0]) * grip2, top[1] + (bot[1] - top[1]) * grip2
    a, b = bones
    d = min(math.hypot(hx - sx, hy - sy), a + b - 0.5)
    ang = math.atan2(hy - sy, hx - sx)
    cos_a = max(-1.0, min(1.0, (a * a + d * d - b * b) / (2 * a * d))) if d > 0 else 1.0
    cands = [ang + math.acos(cos_a), ang - math.acos(cos_a)]
    ex, ey = max(((sx + a * math.cos(t), sy + a * math.sin(t)) for t in cands), key=lambda e: e[1])  # elbow below
    for k in kps:
        if k["label"] == o:
            k["x"], k["y"] = round(hx / size, 4), round(hy / size, 4)
        elif k["label"] == o.replace("ARM", "ELBOW"):
            k["x"], k["y"] = round(min(max(ex / size, 0.0), 1.0), 4), round(min(max(ey / size, 0.0), 1.0), 4)


FLOOR_Y = 248  # canvas y of the soles (the 256 game canvas)


def place(kps, hand, length, angle, grip, size, grip2=None, bones=None):
    """Add the prop's two ends to one skeleton (x/y fractions)."""
    h = next(k for k in kps if k["label"] == hand)
    if grip == "plant":  # bottom end on the floor: hand_y + cos(angle) * length * (1 - grip) = FLOOR_Y
        c = math.cos(math.radians(angle))
        grip = max(0.0, min(1.0, 1 - (FLOOR_Y * size / 256 - h["y"] * size) / (length * c))) if c > 0.05 else 0.5
    hx, hy = h["x"] * size, h["y"] * size
    ux, uy = math.sin(math.radians(angle)), -math.cos(math.radians(angle))  # unit vector toward the top end
    top = (hx + ux * length * grip, hy + uy * length * grip)
    bot = (hx - ux * length * (1 - grip), hy - uy * length * (1 - grip))
    z = h.get("z_index", 0)
    out = [{"label": k["label"], "x": k["x"], "y": k["y"], "z_index": int(round(k.get("z_index", 0)))} for k in kps]
    for lab, (x, y) in ((TOP, top), (BOT, bot)):
        out.append({"label": lab, "x": round(min(max(x / size, 0.0), 1.0), 4), "y": round(min(max(y / size, 0.0), 1.0), 4),
                    "z_index": int(round(z))})
    if grip2 is not None:
        second_hand(out, hand, top, bot, grip2, bones, size)
    return out


def ground(f, anchor_kp):
    """Move a whole skeleton up or down so its lower foot matches the anchor's lower foot (grounded cycles)."""
    feet = ("LEFT LEG", "RIGHT LEG")
    y0 = max(k["y"] for k in anchor_kp if k["label"] in feet)
    dy = y0 - max(k["y"] for k in f if k["label"] in feet)
    return [dict(k, y=round(min(max(k["y"] + dy, 0.0), 1.0), 4)) for k in f]


def overlay(frames, names, path, size):
    from PIL import ImageDraw, Image
    rigmap.overlay([[k for k in f if k["label"] not in (TOP, BOT)] for f in frames], names, path, size=size)
    im = Image.open(path)
    d = ImageDraw.Draw(im)
    for i, f in enumerate(frames):
        p = {k["label"]: (i * size * 3 + k["x"] * size * 3, k["y"] * size * 3) for k in f}
        d.line([p[TOP], p[BOT]], fill=(170, 110, 60, 255), width=5)
        d.ellipse([p[TOP][0] - 5, p[TOP][1] - 5, p[TOP][0] + 5, p[TOP][1] + 5], fill=(255, 255, 255, 255))
    im.save(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--anchor", required=True)
    ap.add_argument("--kp", required=True, help="anchor skeleton json (run_clip.py --estimate)")
    ap.add_argument("--prop", required=True, help="top_x,top_y,bottom_x,bottom_y in anchor pixels")
    ap.add_argument("--hand", default="LEFT ARM", help="joint holding the prop (LEFT = near side)")
    ap.add_argument("--angles", help="json file {frame name: [angle, grip]}")
    ap.add_argument("--extra", help="json file of extra named poses {name: {base: pose, part: angle}}")
    ap.add_argument("--out", required=True)
    ap.add_argument("--clip", choices=sorted(cycles.CYCLES))
    ap.add_argument("--poses")
    ap.add_argument("--mode", default="bones", choices=["delta", "armsabs", "abs", "bones"])
    ap.add_argument("--description", default="game character, strict side view")
    ap.add_argument("--action", default=None)
    ap.add_argument("--arm-gain", type=float, default=None)
    ap.add_argument("--arm-len", type=float, default=1.0)
    ap.add_argument("--seed", type=int, default=5)
    ap.add_argument("--ground", action="store_true", help="shift each frame so its lower foot stands on the anchor's ground line")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    from PIL import Image
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    size = Image.open(a.anchor).size[0]
    kp = json.load(open(a.kp))
    tx, ty, bx, by = (float(v) for v in a.prop.split(","))
    length = math.hypot(tx - bx, ty - by)
    h = next(k for k in kp if k["label"] == a.hand)
    hx, hy = h["x"] * size, h["y"] * size
    grip0 = max(0.0, min(1.0, ((hx - tx) * (bx - tx) + (hy - ty) * (by - ty)) / length ** 2))
    angle0 = math.degrees(math.atan2(tx - bx, by - ty))
    print(f"prop {length:.0f} px, anchor angle {angle0:.1f}, grip {grip0:.2f}")
    angles = json.load(open(a.angles)) if a.angles else {}

    m = rigmap.Mapper(kp, size=size)
    if a.clip:
        poses = cycles.CYCLES[a.clip]()
        names = [f"{a.clip}_c{i + 1}" for i in range(len(poses))]
        action = a.action or a.clip
    elif a.poses:
        names = a.poses.split(",")
        extra = json.load(open(a.extra)) if a.extra else {}

        def pose(n):
            if n not in extra:
                return rigmap.RIG["poses"][n]
            e = dict(extra[n])
            return {**rigmap.RIG["poses"][e.pop("base")], **e}
        poses = [pose(n) for n in names]
        action = a.action or "fighting poses"
    else:
        sys.exit("give --clip or --poses")
    gain = a.arm_gain if a.arm_gain is not None else (0.6 if a.clip == "walk" else 1.0)
    o = other(a.hand)
    P = {k["label"]: (k["x"] * size, k["y"] * size) for k in kp}
    dist = lambda u, v: math.hypot(P[u][0] - P[v][0], P[u][1] - P[v][1])  # noqa: E731
    bones = (dist(o.replace("ARM", "SHOULDER"), o.replace("ARM", "ELBOW")) * a.arm_len,
             dist(o.replace("ARM", "ELBOW"), o) * a.arm_len)
    frames = []
    for n, p in zip(names, poses):
        ang, grip, *g2 = angles.get(n, [angle0, grip0])
        body = m.frame(p, a.mode, arm_gain=gain, arm_len=a.arm_len)
        if a.ground:
            body = ground(body, kp)
        frames.append(place(body, a.hand, length, ang, grip, size, g2[0] if g2 else None, bones))
    first = place(kp, a.hand, length, angle0, grip0, size)
    overlay([first] + frames, ["anchor"] + names, out / "skeleton_preview.png", size)
    print(f"{len(frames)} frames; skeleton preview: {out / 'skeleton_preview.png'}")
    if a.dry_run:
        return

    r = pl.call("POST", "/animate-with-skeleton-v3", {
        "description": a.description, "action": action, "direction": "east", "view": "side",
        "first_frame": pl.b64(a.anchor), "first_frame_keypoints": first, "keypoints": frames,
        "rig": rig(a.hand), "template_id": "mannequin", "seed": a.seed})
    if "background_job_id" not in r:
        sys.exit(f"job not started: {r}")
    res = pl.wait(r["background_job_id"])
    print(res.get("status"), res.get("usage"))
    if res.get("status") != "completed":
        sys.exit(str(res)[:500])
    ims = []
    for n, img in zip(names, res["last_response"]["images"]):
        pl.save(img, out / f"{n}.png")
        ims.append(Image.open(out / f"{n}.png").convert("RGBA"))
    sheet = Image.new("RGBA", (ims[0].width * 2 * len(ims), ims[0].height * 2), (70, 70, 80, 255))
    for i, im in enumerate(ims):
        sheet.alpha_composite(im.resize((im.width * 2, im.height * 2), Image.NEAREST), (i * im.width * 2, 0))
    sheet.save(out / "sheet.png")
    print("wrote", out / "sheet.png")


if __name__ == "__main__":
    main()
