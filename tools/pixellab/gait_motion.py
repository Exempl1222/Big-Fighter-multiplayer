#!/usr/bin/env python3
"""The walk/run sense check: one synced GIF at 30 fps, per row (walk, run):
real man (Muybridge 1887) | old skeleton | new skeleton on the anchor | new skeleton moving at game speed.

The moving panel catches skating: the planted foot must stay put while the body moves over it. The script also prints the
numbers to compare with the photos (step length x height, head bob) and the planted-foot slip per frame, and warns when a
slip is over 1.5 canvas px or a wrist comes up to the chin. Nothing here calls PixelLab.

  python3 tools/pixellab/gait.py --fighter brakka --kp anchor_kp.json --anchor anchor.png --out out/
  python3 tools/pixellab/gait_motion.py --fighter brakka --kp anchor_kp.json --anchor anchor.png --old old_walk.json,old_run.json --out motion.gif

The photos: Wellcome Collection, public domain (works ctm6mbj9 "a man walking" and w8unj8ex "a man running"), fetched once
into --cache. Their frame timing is not recorded: the panel plays them at typical human pacing (8 frames, about one cycle).
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gait  # noqa: E402

P = 256
IIIF = "https://iiif.wellcomecollection.org/image/{}.JP2/full/2400,/0/default.jpg"
# plate image id, row box at 2400 px wide, frame x spans in the row, frame y range, ms a frame (estimated pacing)
REAL = {
    "walk": dict(img="B19801117", row=(300, 540, 2100, 880), y=(40, 335), ms=120,
                 spans=[(49, 260), (263, 471), (476, 689), (694, 901), (904, 1117), (1120, 1333), (1335, 1550), (1551, 1760)]),
    "run": dict(img="B19957774", row=(300, 540, 2120, 880), y=(30, 318), ms=88,
                spans=[(30, 238), (247, 458), (467, 680), (688, 900), (908, 1120), (1128, 1340), (1345, 1557), (1565, 1778)]),
}


def real_frames(kind: str, cache: Path) -> list[Image.Image]:
    r = REAL[kind]
    plate = cache / f"{r['img']}.jpg"
    if not plate.exists():
        cache.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-sf", "-o", str(plate), IIIF.format(r["img"])], check=True)
    row = Image.open(plate).convert("RGBA").crop(r["row"])
    out = []
    for x0, x1 in r["spans"]:
        f = row.crop((x0 + 3, r["y"][0], x1 - 3, r["y"][1]))
        out.append(f.resize((round(f.width * P / f.height), P), Image.LANCZOS))
    return out


def stance_travel(kind: str, frames: list[dict]) -> tuple[float, list[float]]:
    """Canvas px the planted foot moves back a frame (the no-skate spacing) and each frame's slip from it."""
    g = gait.WALK if kind == "walk" else gait.RUN
    keys = gait.KEYS[kind]
    n = len(frames)
    t = [keys[j % 4][0] + (j // 4) * .5 for j in range(n)]
    tr = [abs(frames[j + 1]["LEFT LEG"][0] - frames[j]["LEFT LEG"][0]) for j in range(n - 1)
          if gait.in_stance(g, t[j]) and gait.in_stance(g, t[j + 1])]
    per = sum(tr) / len(tr)
    slip = []
    for side, sh in (("LEFT", 0), ("RIGHT", .5)):
        for j in range(n):
            if gait.in_stance(g, (t[j] + sh) % 1) and gait.in_stance(g, (t[(j + 1) % n] + sh) % 1):
                slip.append(round(frames[(j + 1) % n][f"{side} LEG"][0] + per - frames[j][f"{side} LEG"][0], 1))
    return per, slip


def sprite_cycle(root: Path, fighter: str, kind: str, height: int, speed: float) -> tuple[list[Image.Image], float]:
    """The cycle the game draws today, at the anchor's height, and its ms a frame at game speed."""
    import from_frames as ff
    ff.BODY_H, ff.FEET_Y = height, gait.FEET_Y
    cyc = json.load(open(root / f"data/frames/{fighter}.json"))["poses"][f"{kind}1"]["cycle"]
    out = []
    for i, n in enumerate(cyc["frames"]):
        im = Image.new("RGBA", (P, P), (52, 55, 66, 255))
        im.alpha_composite(ff.compose(fighter, n))
        d = ImageDraw.Draw(im)
        d.line([(0, gait.FEET_Y), (P, gait.FEET_Y)], fill=(120, 125, 140))
        d.text((4, 4), f"in game now {kind}{i + 1}", fill="white")
        out.append(im)
    return out, cyc["step"] / speed * 1000 / 30


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fighter", required=True, help="reads walkX/runX, rigScale and the frame scale for game-speed timing")
    ap.add_argument("--kp", required=True, help="anchor skeleton (run_clip.py --estimate)")
    ap.add_argument("--anchor", required=True)
    ap.add_argument("--old", help="old walk,run keypoint json files (lists of frames)")
    ap.add_argument("--old-ms", default="207,50", help="old walk,run ms a frame")
    ap.add_argument("--old-sprites", action="store_true", help="no --old skeletons: show the fighter's built walk and run sprites instead (free)")
    ap.add_argument("--cache", default="/tmp/muybridge", help="where the two photo plates are kept")
    ap.add_argument("--out", required=True, help="the GIF")
    ap.add_argument("--seconds", type=float, default=4.0)
    a = ap.parse_args()
    root = Path(__file__).resolve().parents[2]
    ch = json.load(open(root / f"data/characters/{a.fighter}.json"))
    speed = {"walk": ch["stats"]["walkX"], "run": ch["stats"]["runX"]}
    kp = json.load(open(a.kp))
    anchor = Image.open(a.anchor).convert("RGBA")
    scale = gait.game_scale(anchor, ch.get("rigScale", 1))
    bb = anchor.getchannel("A").getbbox()
    height = bb[3] - bb[1]
    gait.configure(a.fighter, kp, height, P)
    old = a.old.split(",") if a.old else [None, None]
    old_ms = [int(x) for x in a.old_ms.split(",")]
    rows = {}
    for i, kind in enumerate(("walk", "run")):
        names, frames = gait.cycle(kind, kp, P)
        per, slip = stance_travel(kind, frames)
        step = per * scale
        ms = step / speed[kind] * 1000 / 30
        tops = [f["NOSE"][1] for f in frames]
        print(f"{kind}: step length {per * 4 / height:.2f} x height, head bob {(max(tops) - min(tops)) / height * 100:.1f}%, "
              f"{2 / (ms * len(frames) / 1000) * 60:.0f} steps/min, planted-foot slip a frame {slip}")
        if max(abs(s) for s in slip) > 1.5:
            print(f"  WARN {kind}: the planted foot slides; solve the stance hip knots in gait.py for equal foot travel")
        for j, f in enumerate(frames):
            chin = f["NECK"][1] + 4  # Brakka's first run: wrists at or above this folded the forearm across his face (frames 1, 7, 8)
            if min(f["LEFT ARM"][1], f["RIGHT ARM"][1]) < chin:
                print(f"  WARN {kind}{j + 1}: a wrist is up at the chin (the arm folds across the face); lower arm_max or elbow in gait.STYLE")
        r = dict(real=real_frames(kind, Path(a.cache)), real_ms=REAL[kind]["ms"], ms=ms, per=per,
                 new=[gait.draw(f, P, anchor, f"new {n}") for f, n in zip(frames, names)],
                 bare=[gait.draw(f, P, None, "") for f in frames], old=[], old_ms=old_ms[i])
        if old[i]:
            r["old"] = [gait.draw(gait.kp_px(f, P), P, None, f"old {kind}{j + 1}") for j, f in enumerate(json.load(open(old[i])))]
        elif a.old_sprites:
            r["old"], r["old_ms"] = sprite_cycle(root, a.fighter, kind, height, speed[kind])
        rows[kind] = r
    TW = 640
    rw = max(r["real"][0].width for r in rows.values())
    cols = [6, rw + 16]
    cols.append(cols[1] + (P + 10 if any(r["old"] for r in rows.values()) else 0))
    cols.append(cols[2] + P + 10)
    W, H = cols[3] + TW + 6, 2 * (P + 22)
    bg = (52, 55, 66)
    out = []
    for k in range(int(a.seconds * 30)):
        t = k * 1000 / 30
        im = Image.new("RGBA", (W, H), (30, 32, 40, 255))
        d = ImageDraw.Draw(im)
        for ri, (kind, r) in enumerate(rows.items()):
            y = ri * (P + 22) + 20
            d.text((cols[0], y - 16), f"{kind.upper()}: real man, 1887", fill="white")
            im.alpha_composite(r["real"][int(t // r["real_ms"]) % len(r["real"])], (cols[0], y))
            if r["old"]:
                d.text((cols[1], y - 16), f"old ({len(r['old'])} frames)", fill=(255, 150, 150))
                im.alpha_composite(r["old"][int(t // r["old_ms"]) % len(r["old"])], (cols[1], y))
            fi = int(t // r["ms"])
            d.text((cols[2], y - 16), "new skeleton on the anchor", fill=(150, 255, 150))
            im.alpha_composite(r["new"][fi % len(r["new"])], (cols[2], y))
            d.text((cols[3], y - 16), "new, moving at game speed (the planted foot should not slide)", fill=(150, 255, 150))
            strip = Image.new("RGBA", (TW, P), bg + (255,))
            sd = ImageDraw.Draw(strip)
            sd.line([(0, gait.FEET_Y), (TW, gait.FEET_Y)], fill=(120, 125, 140))
            for m in range(0, TW, 32):
                sd.line([(m, gait.FEET_Y), (m, gait.FEET_Y + 6)], fill=(120, 125, 140))
            fig = r["bare"][fi % len(r["bare"])]
            mask = Image.new("L", fig.size, 0)
            mp, px = mask.load(), fig.load()
            for yy in range(P):
                for xx in range(P):
                    if px[xx, yy][:3] not in (bg, (120, 125, 140)):
                        mp[xx, yy] = 255
            strip.paste(fig, (int((fi * r["per"]) % (TW + P) - P), 0), mask)
            im.alpha_composite(strip, (cols[3], y))
        out.append(im.convert("RGB").convert("P", palette=Image.ADAPTIVE, colors=128))
    out[0].save(a.out, save_all=True, append_images=out[1:], duration=33, loop=0)
    print(f"wrote {a.out} ({W}x{H}, {len(out)} frames)")


if __name__ == "__main__":
    main()
