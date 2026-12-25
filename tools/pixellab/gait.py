#!/usr/bin/env python3
"""Walk and run skeletons from real gait mechanics, pushed for weight (the hybrid reference).

Mechanics: the standard sagittal joint curves of human walking and running (hip and knee angle through one cycle),
the motion Muybridge's Animal Locomotion (1887, public domain) first measured. Weight and appeal: the animation key
poses on top (walk: contact, down, passing, up per step; run: contact, down, push-off, flight), with the down pose deepened
and the torso leaned for a heavy body. Bone lengths come from the fighter's own anchor skeleton, the stance foot is pinned
to the ground line, and the run lifts the body in its flight frames. Nothing here calls PixelLab.

  python3 tools/pixellab/gait.py --kp anchor_kp.json --anchor anchor.png --out out/   # mockup sheet, GIFs, keypoints json
  python3 tools/pixellab/gait.py ... --compare old_walk.json,old_run.json             # old skeletons (from run_clip) beside them

Angles in degrees. Hip: + = thigh forward of vertical. Knee: flexion, + = shin folds back. Shoulder: + = arm forward.
Elbow: flexion, + = forearm folds forward. LEFT = the near side (Front in the rig), RIGHT = far (Back).
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

# one gait cycle sampled at phase 0..1 (heel strike of the near leg at 0); linear, periodic interpolation between knots
WALK = {  # clinical walking curves checked against Muybridge plate (Wellcome ctm6mbj9): thighs +24/-28 at double support, head bob about 2.5% of height;
    # stance knots solved so the planted foot travels the same distance every frame (no skating);
    # pushed for a heavy body: loading knee 18 -> 22 (bob about 1.5x real), elbows bent more
    "hip": [(0, 26), (.125, 18), (.25, -2), (.375, -19), (.5, -26), (.62, -12), (.75, 12), (.88, 26), (1, 26)],
    "knee": [(0, 6), (.125, 22), (.25, 10), (.375, 6), (.5, 34), (.6, 52), (.72, 62), (.85, 26), (.95, 6), (1, 6)],
    "stance": (0, .6),          # foot on the ground from heel strike to toe-off
}
RUN = {  # jogging curves checked against Muybridge plate (Wellcome w8unj8ex): lean about 21, rear thigh about -40 at push-off,
    # heel kick (knee about 105) while the thigh is still under the body, then the knee drives forward as the shin unfolds
    "hip": [(0, 36), (.125, 20), (.25, -14), (.34, -36), (.45, -12), (.6, 22), (.75, 44), (.88, 44), (1, 36)],
    "knee": [(0, 16), (.125, 40), (.25, 26), (.34, 30), (.45, 105), (.6, 95), (.75, 60), (.88, 30), (1, 16)],
    "stance": (0, .34),         # stance about a third of the cycle, then flight
}
# key-pose phases per step (the second step mirrors at +0.5)
KEYS = {
    # evenly spaced: the game steps a cycle one frame per fixed distance, so uneven keys would make the feet skate
    "walk": [(0, "contact"), (.125, "down"), (.25, "passing"), (.375, "up")],
    "run": [(0, "contact"), (.125, "down"), (.25, "push-off"), (.375, "flight")],
}
STYLE = {  # torso lean (+ = forward), arm swing per degree of opposite hip, elbow base and extra bend when the arm is forward
    "walk": dict(lean=5, lean_wobble=1, arm_gain=0.9, arm_max=28, elbow=20, elbow_fwd=32, lift=0),
    "run": dict(lean=20, lean_wobble=3, arm_gain=1.1, arm_max=42, elbow=70, elbow_fwd=0, lift=7),
}
# Per-fighter profile over the defaults above (which are Brakka's, a heavy body). `step` is the step length x standing height;
# `front` is the share of the stance travel ahead of the hip; the stance hip knots are solved from the fighter's own leg lengths.
# Body language keys for `style`, on top of the leg mechanics (use `stride` with no `step`, or `step`, not both):
#   stride: factor on the hip swing (longer steps, lower cadence); the stance is re-solved so the foot still does not slide
#   arm_side: {side: factor} on that arm's swing        elbow_side: {side: extra elbow bend}
#   roll: px the shoulders see-saw once a cycle          roll_bias: px the LEFT shoulder always rides above the right
#   hip_tilt: px the pelvis drops on the swinging side   hip_bias: px the RIGHT hip always sits lower (an uneven, off-centre step)
#   hips_fwd: px the shoulders trail behind the hips     lean_uneven: degrees more lean on one step than on the other
#   face_lean: the lean at which the face sits as on the anchor (default: the walk's own lean)
#   arm_bias: {side: degrees} added to that upper arm (minus = back, keeps a free forearm off the chest, where it blurs)
#   shaft: (angle, rock, gap) both hands on one weapon: 0 forward, 90 up, rocking by that many degrees a stride; px between the hands
#   hold: {side: (upper, forearm, sway)} that arm carries a weapon: anchor arm turned down by those degrees, swaying only a little
#   head: extra head tilt in degrees for each of the 8 frames (+ = chin down)
FIGHTERS = {
    # `hip_spread` scales the anchor's near/far hip offset: a slightly turned anchor otherwise makes one step longer than the other (a limp)
    "kael": {  # light and quick: longer step, softer knee load, upright walk, looser arms, more air in the run
        "walk": dict(step=0.52, front=0.38, knee={.125: 16, .25: 8, .5: 18, .6: 46}, style=dict(hip_spread=0.2, lean=3, arm_gain=1.0, arm_max=32, elbow=28, elbow_fwd=30)),
        "run": dict(step=0.95, front=0.48, knee={.125: 34, .75: 82, .88: 40}, hip={.34: -38, .75: 54, .88: 50}, style=dict(hip_spread=0.2, lean=17, arm_gain=1.15, arm_max=42, elbow=70, lift=10)),
    },
    "tide": {  # calm and gliding: knees stay soft through mid-step (small bob), even steps, nearly upright, arms swing less and stay low so the open hands read
        "walk": dict(step=0.54, front=0.40, knee={.125: 18, .25: 25, .375: 17, .5: 18, .6: 44, .72: 58}, style=dict(hip_spread=0.0, lean=2, lean_wobble=0.5, arm_gain=0.7, arm_max=20, elbow=22, elbow_fwd=16)),
        "run": dict(step=0.95, front=0.48, knee={.125: 32, .45: 92, .6: 88, .75: 76, .88: 38}, hip={.34: -38, .75: 50, .88: 48}, style=dict(hip_spread=0.0, lean=14, lean_wobble=2, arm_gain=0.85, arm_max=30, elbow=58, lift=8)),
    },
    "wren": {  # light, quick and quiet: small even steps, soft knees all through the stance (small bob), the bow carried low
        "walk": dict(step=0.50, front=0.42, knee={0: 12, .125: 20, .25: 26, .375: 20, .5: 24, .6: 48, .72: 58, .85: 30, .95: 12, 1: 12},
                     style=dict(hip_spread=0.0, lean=5, lean_wobble=0, face_lean=4, arm_gain=0.7, arm_max=18, elbow=30, elbow_fwd=8, arm_bias={"RIGHT": -16}, hold={"LEFT": (30, 22, 4)})),
        # the run: a fleet elf sprint. Upright, long and floating (low bob, knees through high), both arms pumping, the bow level at the side
        "run": dict(step=0.98, front=0.48, knee={0: 18, .125: 30, .25: 24, .45: 98, .6: 100, .75: 84, .88: 40, 1: 18}, hip={.34: -38, .75: 56, .88: 50},
                    style=dict(hip_spread=0.0, lean=11, lean_wobble=1, face_lean=4, arm_gain=0.8, arm_max=26, elbow=58, lift=8, arm_bias={"RIGHT": -34}, hold={"LEFT": (62, 22, 30)})),
    },
    "echo": {  # loose street swagger: hips lead, one shoulder rides high, one arm swings and the other barely moves, the head jerks off the beat
        "walk": dict(style=dict(face_lean=5, stride=1.2, lean=2, lean_uneven=3, arm_max=34, arm_side={"LEFT": 1.15, "RIGHT": 0.55}, elbow=16, elbow_side={"RIGHT": 26},
                     roll=9, roll_bias=6, hip_tilt=4, hip_bias=2, hips_fwd=6, head=[6, 10, 4, -6, 2, 12, 6, -2])),
        "run": dict(style=dict(face_lean=5, stride=1.18, lean=22, lean_uneven=4, arm_max=44, arm_side={"LEFT": 1.0, "RIGHT": 0.7}, elbow=62, elbow_side={"RIGHT": -22},
                    roll=8, roll_bias=6, hip_tilt=3, hip_bias=2, hips_fwd=3, head=[-4, 4, -8, -2, 6, -4, 2, -10])),
    },
    "solstice": {  # boss: tall, level, unhurried. The walk swings both arms (a stiff ice arm held ahead looked odd once drawn: owner, stage 6).
        # The run lays the near arm (RIGHT here, her anchor's labels) back; her fire side is the same cycle colour-swapped, not a second one
        "walk": dict(step=0.56, front=0.42, knee={.125: 17, .25: 14, .375: 10, .5: 22, .6: 48},
                     style=dict(hip_spread=0.0, lean=2, lean_wobble=0.5, face_lean=2, arm_gain=0.95, arm_max=26, elbow=16, elbow_fwd=20, roll=2, arm_bias={"RIGHT": -10, "LEFT": 5})),
        "run": dict(step=0.98, front=0.48, knee={.125: 33, .45: 98, .6: 96, .75: 82, .88: 40}, hip={.34: -38, .75: 54, .88: 50},
                    style=dict(hip_spread=0.0, lean=19, lean_wobble=2, face_lean=9, arm_gain=1.0, arm_max=40, elbow=64, lift=9, arm_side={"RIGHT": 0.3, "LEFT": 1.05},
                               arm_bias={"RIGHT": -84}, elbow_side={"RIGHT": -58})),
    },
    "malcor": {  # final boss: slow, level and heavy, he never hurries. RIGHT is his near side (anchor's labels). The LEFT arm carries the mace and is solved
        # in 3D on top of this (docs/art/malcor-pixellab/cyc.py): upright like a standard in the walk, on the shoulder in the run
        "walk": dict(step=0.54, front=0.42, knee={.125: 20, .25: 12, .5: 22, .6: 46, .72: 56}, style=dict(hip_spread=0.2, lean=2, lean_wobble=0.5, face_lean=2, arm_gain=0.6, arm_max=18, elbow=14, elbow_fwd=16)),
        "run": dict(step=0.90, front=0.46, knee={.125: 40, .45: 92, .6: 88, .75: 72, .88: 36}, hip={.34: -36, .75: 48, .88: 46}, style=dict(hip_spread=0.2, lean=16, lean_wobble=2, face_lean=6, arm_gain=0.8, arm_max=30, elbow=62, lift=5)),
    },
    "npc-scrapper": {  # campaign thug: a hunched scurry. Head low and forward, long arms hanging and swinging loose, shoulders see-sawing. RIGHT is his near side
        "walk": dict(step=0.46, front=0.42, knee={0: 14, .125: 26, .25: 26, .375: 20, .5: 30, .6: 54, .85: 32, .95: 14, 1: 14},
                     style=dict(hip_spread=0.2, lean=20, lean_wobble=2, face_lean=17, arm_gain=1.0, arm_max=30, elbow=14, elbow_fwd=20, roll=6)),
        "run": dict(step=0.90, front=0.46, knee={.125: 40, .45: 100, .6: 98, .75: 80, .88: 40}, hip={.34: -38, .75: 54, .88: 50},
                    style=dict(hip_spread=0.2, lean=34, lean_wobble=3, face_lean=22, arm_gain=1.1, arm_max=44, elbow=44, lift=8, arm_bias={"LEFT": -14, "RIGHT": -14}, roll=5)),
    },
    "npc-duelist": {  # campaign fencer: upright and light, sword arm (RIGHT, near) held in guard, the free arm swings
        "walk": dict(step=0.5, front=0.44, knee={0: 8, .125: 20, .25: 12, .375: 10, .5: 26, .6: 56, .85: 30, .95: 8, 1: 8},
                     style=dict(hip_spread=0.4, lean=5, lean_wobble=2, face_lean=4, arm_gain=1.6, arm_max=48, elbow=16, elbow_fwd=30, roll=6, hold={"RIGHT": (-6, 0, 20)})),
        "run": dict(step=0.95, front=0.44, knee={.125: 34, .45: 90, .6: 92, .75: 74, .88: 34}, hip={.34: -38, .75: 54, .88: 50},
                    style=dict(hip_spread=0.4, lean=20, lean_wobble=3, face_lean=10, arm_gain=1.0, arm_max=44, elbow=66, lift=6, roll=4, hold={"RIGHT": (30, 60, 16)})),
    },
    "npc-lancer": {  # campaign spearman: a measured march in plate, both hands on the spear (owner), held steady while the legs work; lowered to run
        "walk": dict(step=0.46, front=0.44, knee={0: 8, .125: 20, .25: 12, .375: 10, .5: 26, .6: 54, .85: 30, .95: 8, 1: 8},
                     style=dict(hip_spread=0.35, lean=4, lean_wobble=2, face_lean=3, arm_gain=2.4, arm_max=66, elbow=14, elbow_fwd=30, roll=8, hold={"RIGHT": (12, 6, 5)}, shaft=(20, -1.5, 62))),
        "run": dict(step=0.92, front=0.44, knee={.125: 34, .45: 88, .6: 90, .75: 74, .88: 34}, hip={.34: -36, .75: 52, .88: 48},
                    style=dict(hip_spread=0.35, lean=22, lean_wobble=3, face_lean=12, arm_gain=1.1, arm_max=46, elbow=62, lift=6, roll=4, hold={"RIGHT": (16, 4, 7)}, shaft=(8, -2, 60))),
    },
    "npc-marksman": {  # campaign archer: light and wary, soft knees, the bow (LEFT, far) carried low ahead of him, the near arm swings free. RIGHT is his near side
        "walk": dict(step=0.5, front=0.43, knee={0: 12, .125: 22, .25: 20, .375: 16, .5: 26, .6: 52, .85: 30, .95: 12, 1: 12},
                     style=dict(hip_spread=0.3, lean=9, lean_wobble=2, face_lean=6, arm_gain=1.6, arm_max=48, elbow=20, elbow_fwd=34, roll=6, hold={"LEFT": (46, 14, 16)})),
        "run": dict(step=0.96, front=0.46, knee={.125: 34, .45: 96, .6: 96, .75: 78, .88: 38}, hip={.34: -38, .75: 55, .88: 50},
                    style=dict(hip_spread=0.3, lean=22, lean_wobble=3, face_lean=11, arm_gain=1.1, arm_max=46, elbow=62, lift=8, roll=4, hold={"LEFT": (56, 10, 18)})),
    },
    "npc-bruiser": {  # campaign brute: a wide, heavy trudge. Short legs, shoulders rolling from side to side, arms swinging like weights. RIGHT is his near side
        "walk": dict(step=0.42, front=0.42, knee={0: 10, .125: 24, .25: 16, .375: 12, .5: 22, .6: 48, .85: 28, .95: 10, 1: 10},
                     style=dict(hip_spread=0.3, lean=7, lean_wobble=4, face_lean=5, arm_gain=1.4, arm_max=44, elbow=18, elbow_fwd=26, roll=11)),
        "run": dict(step=0.78, front=0.46, knee={.125: 38, .45: 86, .6: 86, .75: 72, .88: 36}, hip={.34: -34, .75: 48, .88: 45},
                    style=dict(hip_spread=0.3, lean=20, lean_wobble=3, face_lean=12, arm_gain=0.9, arm_max=34, elbow=58, lift=5, roll=7)),
    },
}
GAME_HEIGHT = 88.0  # as build_frames_pixellab.py: game px of a rigScale 1 fighter's standing height
FEET_Y = 248  # canvas y of the soles


BODY_H = {"npc-lancer": 143, "npc-duelist": 149, "npc-marksman": 147, "solstice": 158}  # canvas px from head to sole where a tall crest, crown or quiver makes the image taller than the body


def body_h(anchor: Image.Image, fighter: str = "") -> int:
    bb = anchor.getchannel("A").getbbox()
    return BODY_H.get(fighter, bb[3] - bb[1])


def game_scale(anchor: Image.Image, rig_scale: float, fighter: str = "") -> float:
    """Game px per canvas px once this anchor is built (not the scale of the frames it replaces)."""
    return GAME_HEIGHT / body_h(anchor, fighter) * rig_scale


def char_def(root: Path, fighter: str) -> dict:
    """A fighter's data file; campaign bosses live in data/bosses, enemies (npc-<name>) in data/npcs/<name>.json."""
    if fighter.startswith("npc-"):
        return json.load(open(root / f"data/npcs/{fighter[4:]}.json"))
    p = root / f"data/characters/{fighter}.json"
    return json.load(open(p if p.exists() else root / f"data/bosses/{fighter}.json"))


def configure(fighter, kp, height, size=256):
    """Apply a fighter's profile: style, knee and hip knots, and stance hip knots solved for equal planted-foot travel."""
    for kind, prof in FIGHTERS.get(fighter, {}).items():
        g = WALK if kind == "walk" else RUN
        STYLE[kind].update(prof.get("style", {}))
        g["knee"] = [(t, prof.get("knee", {}).get(t, v)) for t, v in g["knee"]]
        if "step" not in prof:
            continue  # keeps the shared stance (hip_knots re-solves it for a `stride`)
        L = bones(kp, size)[1]["LEFT"]
        per = prof["step"] * height / 4
        ts = [t for t, _ in g["hip"] if t <= (.5 if kind == "walk" else .25)]
        solved = dict(prof.get("hip", {}))
        for j, t in enumerate(ts):
            x, k = per * ((len(ts) - 1) * prof["front"] - j), math.radians(curve(g["knee"], t))
            lo, hi = -math.pi / 3, math.pi / 3
            for _ in range(40):  # ankle x rises with the hip angle: bisect
                mid = (lo + hi) / 2
                if math.sin(mid) * L["thigh"] + math.sin(mid - k) * L["shin"] < x:
                    lo = mid
                else:
                    hi = mid
            solved[t] = round(math.degrees(lo), 1)
        solved[1] = solved[0]
        g["hip"] = [(t, solved.get(t, v)) for t, v in g["hip"]]


def curve(knots, t):
    t %= 1.0
    for (t0, v0), (t1, v1) in zip(knots, knots[1:]):
        if t0 <= t <= t1:
            return v0 + (v1 - v0) * (t - t0) / ((t1 - t0) or 1)
    return knots[-1][1]


def in_stance(g, t):
    a, b = g["stance"]
    return a <= t % 1.0 < b


def bones(kp, size):
    P = {k["label"]: (k["x"] * size, k["y"] * size) for k in kp}
    d = lambda a, b: math.dist(P[a], P[b])  # noqa: E731
    L = {}
    for s in ("LEFT", "RIGHT"):
        L[s] = dict(thigh=d(f"{s} HIP", f"{s} KNEE"), shin=d(f"{s} KNEE", f"{s} LEG"),
                    upper=d(f"{s} SHOULDER", f"{s} ELBOW"), fore=d(f"{s} ELBOW", f"{s} ARM"))
    # bulky anchors read short limbs from the estimator; use the longer side for both so the cycle stays symmetric
    for k in ("thigh", "shin", "upper", "fore"):
        L["LEFT"][k] = L["RIGHT"][k] = max(L["LEFT"][k], L["RIGHT"][k])
    return P, L


def hip_knots(kind, thigh, shin):
    """The hip curve at the style's stride. Scaling it bends the stance foot's path, so the stance knots between heel strike and
    toe-off are solved again for equal foot travel a frame (no skating). Stride 1 is the shared curve, untouched."""
    g, k = (WALK if kind == "walk" else RUN), STYLE[kind].get("stride", 1)
    if k == 1:
        return g["hip"]
    hip = {t: v * k for t, v in g["hip"]}
    ts = [t for t in [q for q, _ in KEYS[kind]] + [.5 + q for q, _ in KEYS[kind]] if in_stance(g, t)]

    def foot(t, h):
        h, n = math.radians(h), math.radians(curve(g["knee"], t))
        return math.sin(h) * thigh + math.sin(h - n) * shin
    x0, x1 = (foot(t, curve(sorted(hip.items()), t)) for t in (ts[0], ts[-1]))
    for i, t in enumerate(ts[1:-1], 1):
        want, lo, hi = x0 + (x1 - x0) * i / (len(ts) - 1), -70.0, 70.0
        for _ in range(40):  # the foot moves forward as the hip opens: bisect
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if foot(t, mid) < want else (lo, mid)
        hip[t] = (lo + hi) / 2
    return sorted(hip.items())


def onto_shaft(shoulder, rear, deg, gap, upper, fore):
    """The front arm of a two-handed weapon: its hand sits `gap` px along the shaft from the rear hand (deg: 0 forward, 90 up), the elbow hangs below.
    Returns elbow, hand, px the hand falls short."""
    to = (rear[0] + gap * math.cos(math.radians(deg)), rear[1] - gap * math.sin(math.radians(deg)))
    want = math.dist(shoulder, to)
    d = min(max(want, abs(upper - fore) + .5), upper + fore - .5)
    a = math.atan2(to[0] - shoulder[0], to[1] - shoulder[1]) - math.acos((upper ** 2 + d * d - fore ** 2) / (2 * upper * d))
    el = (shoulder[0] + math.sin(a) * upper, shoulder[1] + math.cos(a) * upper)
    k = fore / math.dist(el, to)
    return el, (el[0] + (to[0] - el[0]) * k, el[1] + (to[1] - el[1]) * k), abs(want - d)


def pose(kind, t, kp, size):
    """18 joints for one frame at phase t (pixel coordinates, y down)."""
    g, st = (WALK if kind == "walk" else RUN), STYLE[kind]
    P, L = bones(kp, size)
    hip0 = ((P["LEFT HIP"][0] + P["RIGHT HIP"][0]) / 2, (P["LEFT HIP"][1] + P["RIGHT HIP"][1]) / 2)
    ankle_lift = FEET_Y - max(P["LEFT LEG"][1], P["RIGHT LEG"][1])  # ankle point sits this far above the sole
    phase = {"LEFT": t, "RIGHT": t + .5}
    hips = hip_knots(kind, L["LEFT"]["thigh"], L["LEFT"]["shin"])

    def leg(side):  # ankle relative to the hip
        h, k = math.radians(curve(hips, phase[side])), math.radians(curve(g["knee"], phase[side]))
        kx, ky = math.sin(h) * L[side]["thigh"], math.cos(h) * L[side]["thigh"]
        ax, ay = kx + math.sin(h - k) * L[side]["shin"], ky + math.cos(h - k) * L[side]["shin"]
        return (kx, ky), (ax, ay)

    swing = math.sin(2 * math.pi * t)  # + while the LEFT leg carries the weight
    drop = {"LEFT": -swing * st.get("hip_tilt", 0) / 2, "RIGHT": swing * st.get("hip_tilt", 0) / 2 + st.get("hip_bias", 0)}
    legs = {s: leg(s) for s in phase}
    planted = [s for s in phase if in_stance(g, phase[s])]
    ground = FEET_Y - ankle_lift
    if planted:  # pin the stance foot (the lower one if both are down) to the ground line
        hip_y = ground - max(legs[s][1][1] + drop[s] for s in planted)
    else:  # flight: lowest foot clears the ground by the style's lift
        hip_y = ground - max(legs[s][1][1] + drop[s] for s in phase) - st["lift"]
    hip = (hip0[0], hip_y)

    lean = math.radians(st["lean"] + st["lean_wobble"] * math.cos(4 * math.pi * t) + st.get("lean_uneven", 0) * math.cos(2 * math.pi * t))
    neck_len = math.dist(P["NECK"], hip0)
    neck = (hip[0] - st.get("hips_fwd", 0) + math.sin(lean) * neck_len, hip[1] - math.cos(lean) * neck_len)
    rot = lambda v, a: (v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a))  # noqa: E731
    out = {"NECK": neck}
    tilt = lean - math.radians(st.get("face_lean", STYLE["walk"]["lean"]))  # the anchor already leans a little
    for s in phase:
        o = rot((P[f"{s} SHOULDER"][0] - P["NECK"][0], P[f"{s} SHOULDER"][1] - P["NECK"][1]), tilt)
        roll = (st.get("roll_bias", 0) + st.get("roll", 0) * math.cos(2 * math.pi * t)) / 2
        sh = (neck[0] + o[0], neck[1] + o[1] + (-roll if s == "LEFT" else roll))
        other = "RIGHT" if s == "LEFT" else "LEFT"
        a = max(-st["arm_max"], min(st["arm_max"], -st["arm_gain"] * curve(g["hip"], phase[s]) + 4))  # arms swing against the legs
        if kind == "run":  # pump: arm phase follows the opposite leg's hip
            a = max(-st["arm_max"], min(st["arm_max"], st["arm_gain"] * curve(g["hip"], phase[other]) - 8))
        a = a * st.get("arm_side", {}).get(s, 1) + st.get("arm_bias", {}).get(s, 0)
        e = st["elbow"] + st.get("elbow_side", {}).get(s, 0) + st["elbow_fwd"] * max(0, a) / st["arm_max"]
        ar, er = math.radians(a), math.radians(a + e)
        el = (sh[0] + math.sin(ar) * L[s]["upper"], sh[1] + math.cos(ar) * L[s]["upper"])
        wr = (el[0] + math.sin(er) * L[s]["fore"], el[1] + math.cos(er) * L[s]["fore"])
        if s in st.get("hold", {}):
            up, fore, sway = st["hold"][s]
            sw = sway * math.cos(2 * math.pi * phase[s])  # + = arm back while its own leg is forward
            seg = lambda i, j, q: rot((P[f"{s} {j}"][0] - P[f"{s} {i}"][0], P[f"{s} {j}"][1] - P[f"{s} {i}"][1]), math.radians(q + sw))  # noqa: E731
            u, f = seg("SHOULDER", "ELBOW", up), seg("ELBOW", "ARM", fore)
            el = (sh[0] + u[0], sh[1] + u[1])
            wr = (el[0] + f[0], el[1] + f[1])
        out[f"{s} SHOULDER"], out[f"{s} ELBOW"], out[f"{s} ARM"] = sh, el, wr
        k = st.get("hip_spread", 1)
        ho = ((P[f"{s} HIP"][0] - hip0[0]) * k, (P[f"{s} HIP"][1] - hip0[1]) * k)
        hp = (hip[0] + ho[0], hip[1] + ho[1] + drop[s])
        (kx, ky), (ax, ay) = legs[s]
        out[f"{s} HIP"], out[f"{s} KNEE"], out[f"{s} LEG"] = hp, (hp[0] + kx, hp[1] + ky), (hp[0] + ax, hp[1] + ay)
    if "shaft" in st:  # two hands on one weapon: the rear (RIGHT) hand comes from its hold, the front one is solved onto the shaft
        deg, rock, gap = st["shaft"]
        out["_blade"] = deg + rock * math.cos(2 * math.pi * t)
        out["LEFT ELBOW"], out["LEFT ARM"], out["_miss"] = onto_shaft(out["LEFT SHOULDER"], out["RIGHT ARM"], out["_blade"], gap, L["LEFT"]["upper"], L["LEFT"]["fore"])
    head = st.get("head")
    nod = math.radians(head[round(t * 8) % 8]) if head else 0
    for lab in P:  # face points ride on the neck, turned with the lean
        if lab not in out:
            v = rot((P[lab][0] - P["NECK"][0], P[lab][1] - P["NECK"][1]), tilt * 0.6 + nod)
            out[lab] = (neck[0] + v[0], neck[1] + v[1])
    return out


def to_kp(px, kp, size):
    z = {k["label"]: int(round(k.get("z_index", 0))) for k in kp}
    return [{"label": k["label"], "x": round(px[k["label"]][0] / size, 4), "y": round(px[k["label"]][1] / size, 4),
             "z_index": z[k["label"]]} for k in kp]


def cycle(kind, kp, size):
    names, frames = [], []
    for half in (0, .5):
        for t, key in KEYS[kind]:
            names.append(f"{kind}{len(names) + 1} {key}")
            frames.append(pose(kind, t + half, kp, size))
    return names, frames



def carry_cycle(kp, size, up, **style):
    """The walk with both arms held as in `up` (the solved holdOverhead pose, px): walking under a crate. Same legs and step, so it fits the same speed."""
    P, keep = bones(kp, size)[0], dict(STYLE["walk"])
    ang = lambda px, s, i, j: math.degrees(math.atan2(px[f"{s} {j}"][1] - px[f"{s} {i}"][1], px[f"{s} {j}"][0] - px[f"{s} {i}"][0]))  # noqa: E731
    hold = {s: (ang(up, s, "SHOULDER", "ELBOW") - ang(P, s, "SHOULDER", "ELBOW"), ang(up, s, "ELBOW", "ARM") - ang(P, s, "ELBOW", "ARM"), 2) for s in ("LEFT", "RIGHT")}
    STYLE["walk"].update({"lean": 1, "lean_wobble": 2, "roll": 5, **style, "hold": hold})
    try:
        names, frames = cycle("walk", kp, size)
    finally:
        STYLE["walk"].clear()
        STYLE["walk"].update(keep)
    return [n.replace("walk", "carry") for n in names], frames

BONES = [("NECK", "NOSE"), ("NECK", "SHOULDER"), ("SHOULDER", "ELBOW"), ("ELBOW", "ARM"), ("NECK", "HIP"), ("HIP", "KNEE"), ("KNEE", "LEG")]


def draw(px, size, img=None, label=""):
    im = Image.new("RGBA", (size, size), (52, 55, 66, 255))
    if img is not None:
        ghost = img.copy()
        ghost.putalpha(ghost.getchannel("A").point(lambda a: a * 45 // 255))
        im.alpha_composite(ghost)
    d = ImageDraw.Draw(im)
    d.line([(0, FEET_Y), (size, FEET_Y)], fill=(120, 125, 140), width=1)
    for side, col in (("RIGHT", (0, 170, 235)), ("LEFT", (255, 205, 0))):  # far side first, near side on top
        for a, b in BONES:
            pa = px[a if a in ("NECK", "NOSE") else f"{side} {a}"]
            pb = px[b if b in ("NECK", "NOSE") else f"{side} {b}"]
            d.line([pa, pb], fill=col, width=4)
        d.ellipse([px[f"{side} LEG"][0] - 4, px[f"{side} LEG"][1] - 4, px[f"{side} LEG"][0] + 4, px[f"{side} LEG"][1] + 4], fill=col)
    n = px["NOSE"]
    d.ellipse([n[0] - 12, n[1] - 14, n[0] + 10, n[1] + 10], outline=(230, 230, 230), width=2)
    d.text((4, 4), label, fill="white")
    return im


def kp_px(kps, size):
    return {k["label"]: (k["x"] * size, k["y"] * size) for k in kps}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--kp", required=True, help="anchor skeleton (run_clip.py --estimate)")
    ap.add_argument("--anchor", help="anchor image, drawn faintly under each skeleton")
    ap.add_argument("--out", required=True)
    ap.add_argument("--compare", help="old walk,run keypoint json files (lists of frames) to show above the new ones")
    ap.add_argument("--fighter", help="read walkX/runX, rigScale and the frame scale to report the no-skate step and cadence (GIFs play at game speed)")
    ap.add_argument("--old-ms", default="207,50", help="old walk,run frame times in ms for the comparison GIF")
    a = ap.parse_args()
    root = Path(__file__).resolve().parents[2]
    speed = scale = None
    if a.fighter and not a.anchor:
        ap.error("--fighter needs --anchor (its height sets the game scale)")
    if a.fighter:
        ch = char_def(root, a.fighter)
        speed = {"walk": ch["stats"]["walkX"], "run": ch["stats"]["runX"]}
        scale = game_scale(Image.open(a.anchor).convert("RGBA"), ch.get("rigScale", 1), a.fighter)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    kp = json.load(open(a.kp))
    size = 256
    img = Image.open(a.anchor).convert("RGBA") if a.anchor else None
    if a.fighter:
        configure(a.fighter, kp, body_h(img, a.fighter), size)
    old = a.compare.split(",") if a.compare else [None, None]
    old_ms = [int(x) for x in a.old_ms.split(",")]
    for i, kind in enumerate(("walk", "run")):
        names, frames = cycle(kind, kp, size)
        json.dump([to_kp(f, kp, size) for f in frames], open(out / f"{kind}_kp.json", "w"))
        new = [draw(f, size, img, n) for f, n in zip(frames, names)]
        rows = [new]
        if old[i]:
            o = json.load(open(old[i]))
            rows.insert(0, [draw(kp_px(f, size), size, None, f"old {kind}{j + 1}") for j, f in enumerate(o)])
        w = max(len(r) for r in rows)
        sheet = Image.new("RGBA", (w * size, len(rows) * size), (40, 42, 50, 255))
        for r, row in enumerate(rows):
            for c, im in enumerate(row):
                sheet.alpha_composite(im, (c * size, r * size))
        sheet.save(out / f"{kind}_mockup.png")
        g = WALK if kind == "walk" else RUN
        travel = [abs(frames[j + 1]["LEFT LEG"][0] - frames[j]["LEFT LEG"][0]) for j in range(len(frames) - 1)
                  if in_stance(g, KEYS[kind][j % 4][0] + (j // 4) * .5) and in_stance(g, KEYS[kind][(j + 1) % 4][0] + ((j + 1) // 4) * .5)]
        per = sum(travel) / len(travel) if travel else 0
        ms = 140 if kind == "walk" else 90
        if speed:
            step = per * scale  # game px the fighter moves while the planted foot slides back one frame's worth
            ticks = step / speed[kind]
            ms = round(ticks * 1000 / 30)
            print(f"{kind}: no-skate step {step:.1f} game px a frame -> {ticks:.2f} ticks a frame, {2 / (ticks * len(new) / 30) * 60:.0f} steps/min")
        new[0].save(out / f"{kind}_new.gif", save_all=True, append_images=new[1:], duration=ms, loop=0, disposal=2)
        if old[i]:
            olds = rows[0]
            olds[0].save(out / f"{kind}_old.gif", save_all=True, append_images=olds[1:], duration=old_ms[i], loop=0, disposal=2)
        print(f"{kind}: {len(new)} frames, GIF {ms} ms a frame -> {out / f'{kind}_mockup.png'}")


if __name__ == "__main__":
    main()
