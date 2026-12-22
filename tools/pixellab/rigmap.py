"""Rig pose -> PixelLab skeleton keypoints (18 humanoid joints, x/y as 0-1 fractions).

Drives PixelLab's `animate-with-skeleton-v3` with the game's own poses (data/rigs/humanoid.json),
so a kick is the kick the rig defines, not whatever a text prompt produces.

Modes:
  delta    each joint moves by its rig change from the idle pose, applied to the anchor's estimated
           skeleton (keeps the anchor's own proportions). Default; good for combat poses.
  armsabs  delta for body, legs and head, but elbows and wrists use the rig's absolute arm vectors
           from the shoulder. Use for walk and run so the arms do not inherit the guard stance.
  abs      body centred in the canvas, rig proportions, rootY ignored. Use for tumbles (the rig
           lifts the body above a 128 px canvas).
  bones    (takes arm_gain: 1.0 = rig swing, 0.6 = softer; arm_len: arm bone length factor, 0.88 trims long arms) retarget: each bone takes its DIRECTION from the rig pose but its LENGTH from the anchor's
           own skeleton (never shorter than the scaled rig bone), and shoulders and hips keep the
           anchor's spread, rotated with the torso. Best for bulky or unusual bodies and for cycles;
           fixes stubby legs and arms that fold across the belly.

Label convention (measured on a right-facing anchor): LEFT_* = the limbs nearer the facing side
(rig "Front"), RIGHT_* = the far side (rig "Back").
"""
import json
import math
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
RIG = json.load(open(REPO / "data/rigs/humanoid.json"))
PARTS = {p["name"]: p for p in RIG["parts"]}

MAP = {
    "LEFT SHOULDER": "shFront", "LEFT ELBOW": "elFront", "LEFT ARM": "wrFront",
    "LEFT HIP": "hpFront", "LEFT KNEE": "knFront", "LEFT LEG": "anFront",
    "RIGHT SHOULDER": "shBack", "RIGHT ELBOW": "elBack", "RIGHT ARM": "wrBack",
    "RIGHT HIP": "hpBack", "RIGHT KNEE": "knBack", "RIGHT LEG": "anBack",
    "NECK": "neck",
}
ARMS = {
    "LEFT ELBOW": ("LEFT SHOULDER", "shFront", "elFront"), "LEFT ARM": ("LEFT ELBOW", "elFront", "wrFront"),
    "RIGHT ELBOW": ("RIGHT SHOULDER", "shBack", "elBack"), "RIGHT ARM": ("RIGHT ELBOW", "elBack", "wrBack"),
}
FACE = ["NOSE", "LEFT EYE", "RIGHT EYE", "LEFT EAR", "RIGHT EAR"]
EDGES = [("NECK", "LEFT SHOULDER"), ("LEFT SHOULDER", "LEFT ELBOW"), ("LEFT ELBOW", "LEFT ARM"),
         ("NECK", "RIGHT SHOULDER"), ("RIGHT SHOULDER", "RIGHT ELBOW"), ("RIGHT ELBOW", "RIGHT ARM"),
         ("LEFT HIP", "LEFT KNEE"), ("LEFT KNEE", "LEFT LEG"), ("RIGHT HIP", "RIGHT KNEE"),
         ("RIGHT KNEE", "RIGHT LEG"), ("NECK", "LEFT HIP"), ("NECK", "RIGHT HIP"), ("NECK", "NOSE")]


def _fk(pose):
    """World origin and angle of every part (feet-relative, y up, degrees CCW, facing right)."""
    w = {}
    root_y = pose.get("rootY", 0)
    for p in RIG["parts"]:
        par = w.get(p["parent"]) if p["parent"] else None
        pa = par["a"] if par else 0
        r = math.radians(pa)
        c, s = math.cos(r), math.sin(r)
        x = (par["x"] if par else 0) + p["offset"][0] * c - p["offset"][1] * s
        y = (par["y"] if par else 0) + p["offset"][0] * s + p["offset"][1] * c + (root_y if not par else 0)
        w[p["name"]] = {"x": x, "y": y, "a": pa + pose.get(p["name"], 0)}
    return w


def _tip(w, name):
    p, q = PARTS[name], w[name]
    r = math.radians(q["a"])
    return (q["x"] + math.sin(r) * p["length"], q["y"] - math.cos(r) * p["length"])  # limbs extend along -y


def joints(pose):
    w = _fk(pose)
    t = w["torso"]
    r = math.radians(t["a"])
    length = PARTS["torso"]["length"]
    j = {"hip": (t["x"], t["y"]), "neck": (t["x"] - math.sin(r) * length, t["y"] + math.cos(r) * length)}
    for side in ("Back", "Front"):
        j[f"sh{side}"] = (w[f"arm{side}Upper"]["x"], w[f"arm{side}Upper"]["y"])
        j[f"el{side}"] = _tip(w, f"arm{side}Upper")
        j[f"wr{side}"] = _tip(w, f"arm{side}Lower")
        j[f"hp{side}"] = (w[f"leg{side}Upper"]["x"], w[f"leg{side}Upper"]["y"])
        j[f"kn{side}"] = _tip(w, f"leg{side}Upper")
        j[f"an{side}"] = _tip(w, f"leg{side}Lower")
    return j


def mirror(pose):
    """Swap Back and Front limbs (the second half of a walk or run cycle)."""
    out = {}
    for k, v in pose.items():
        out[k.replace("Back", "Front") if "Back" in k else k.replace("Front", "Back") if "Front" in k else k] = v
    return out


def _head_angle(p):
    return p.get("torso", 0) + p.get("head", 0)


class Mapper:
    """anchor_kp: the list returned by POST /estimate-skeleton for the anchor sprite."""

    def __init__(self, anchor_kp, size=128):
        self.size = size
        self.order = [k["label"] for k in anchor_kp]
        self.A = {k["label"]: k for k in anchor_kp}
        a = self.A
        self.neck_a = (a["NECK"]["x"] * size, a["NECK"]["y"] * size)
        hip = ((a["LEFT HIP"]["x"] + a["RIGHT HIP"]["x"]) / 2 * size, (a["LEFT HIP"]["y"] + a["RIGHT HIP"]["y"]) / 2 * size)
        self.scale = math.hypot(self.neck_a[0] - hip[0], self.neck_a[1] - hip[1]) / PARTS["torso"]["length"]
        self.idle = RIG["poses"]["idle"]
        self.j0 = joints(self.idle)

    def _kp(self, label, x, y):
        return {"label": label, "x": round(min(max(x, 0.01), 0.99), 4), "y": round(min(max(y, 0.01), 0.99), 4),
                "z_index": self.A[label]["z_index"]}

    def _sorted(self, kps):
        return sorted(kps, key=lambda k: self.order.index(k["label"]))

    def frame(self, pose, mode="delta", arm_gain=1.0, arm_len=1.0):
        S, sc, A = self.size, self.scale, self.A
        if mode == "abs":
            return self._frame_abs(pose)
        if mode == "bones":
            return self._frame_bones(pose, arm_gain, arm_len)
        j = joints(pose)
        out = {}
        for lab, jn in MAP.items():
            dx, dy = (j[jn][0] - self.j0[jn][0]) * sc, (j[jn][1] - self.j0[jn][1]) * sc
            out[lab] = self._kp(lab, A[lab]["x"] + dx / S, A[lab]["y"] - dy / S)
        dth = math.radians(_head_angle(pose) - _head_angle(self.idle))
        nx, ny = self.neck_a
        ndx, ndy = (j["neck"][0] - self.j0["neck"][0]) * sc, -(j["neck"][1] - self.j0["neck"][1]) * sc
        c, s = math.cos(-dth), math.sin(-dth)
        for lab in FACE:
            vx, vy = A[lab]["x"] * S - nx, A[lab]["y"] * S - ny
            out[lab] = self._kp(lab, (nx + vx * c - vy * s + ndx) / S, (ny + vx * s + vy * c + ndy) / S)
        if mode == "armsabs":
            for lab, (parent, j0, j1) in ARMS.items():
                vx, vy = (j[j1][0] - j[j0][0]) * sc / S, -(j[j1][1] - j[j0][1]) * sc / S
                out[lab] = self._kp(lab, out[parent]["x"] + vx, out[parent]["y"] + vy)
        return self._sorted(out.values())

    def _frame_bones(self, pose, arm_gain=1.0, arm_len=1.0):
        S, sc, A = self.size, self.scale, self.A
        px = lambda lab: (A[lab]["x"] * S, A[lab]["y"] * S)
        j, j0 = joints(pose), self.j0
        dth = math.radians(pose.get("torso", 0) - self.idle.get("torso", 0))  # rig CCW, y up
        c, s = math.cos(-dth), math.sin(-dth)                                  # image coords, y down
        rot = lambda v: (v[0] * c - v[1] * s, v[0] * s + v[1] * c)
        hip_a = ((px("LEFT HIP")[0] + px("RIGHT HIP")[0]) / 2, (px("LEFT HIP")[1] + px("RIGHT HIP")[1]) / 2)
        hip = (hip_a[0] + (j["hip"][0] - j0["hip"][0]) * sc, hip_a[1] - (j["hip"][1] - j0["hip"][1]) * sc)
        neck_len = math.hypot(self.neck_a[0] - hip_a[0], self.neck_a[1] - hip_a[1])
        d = (j["neck"][0] - j["hip"][0], -(j["neck"][1] - j["hip"][1]))
        dn = math.hypot(*d) or 1.0
        neck = (hip[0] + d[0] / dn * neck_len, hip[1] + d[1] / dn * neck_len)
        out = {"NECK": neck}

        def chain(root, labels, rig_pts, anchor_pts, gain=1.0, scale_len=1.0):
            """root px; rig_pts: rig joints root..end (y up); anchor_pts: anchor px root..end."""
            cur = root
            for i in range(1, len(rig_pts)):
                v = (rig_pts[i][0] - rig_pts[i - 1][0], -(rig_pts[i][1] - rig_pts[i - 1][1]))
                n = math.hypot(*v) or 1.0
                if gain != 1.0:  # blend the bone direction toward hanging straight down (damps arm swing)
                    u = (v[0] / n * gain, v[1] / n * gain + (1 - gain))
                    un = math.hypot(*u) or 1.0
                    v = (u[0] / un * n, u[1] / un * n)
                la = math.hypot(anchor_pts[i][0] - anchor_pts[i - 1][0], anchor_pts[i][1] - anchor_pts[i - 1][1])
                length = max(la, n * sc) * scale_len
                cur = (cur[0] + v[0] / n * length, cur[1] + v[1] / n * length)
                out[labels[i]] = cur

        for side, rs, ls in (("LEFT", "Front", "LEFT"), ("RIGHT", "Back", "RIGHT")):
            so = rot((px(f"{side} SHOULDER")[0] - self.neck_a[0], px(f"{side} SHOULDER")[1] - self.neck_a[1]))
            sh = (neck[0] + so[0], neck[1] + so[1])
            out[f"{side} SHOULDER"] = sh
            chain(sh, [None, f"{side} ELBOW", f"{side} ARM"], [j[f"sh{rs}"], j[f"el{rs}"], j[f"wr{rs}"]],
                  [px(f"{side} SHOULDER"), px(f"{side} ELBOW"), px(f"{side} ARM")], arm_gain, arm_len)
            ho = rot((px(f"{side} HIP")[0] - hip_a[0], px(f"{side} HIP")[1] - hip_a[1]))
            hp = (hip[0] + ho[0], hip[1] + ho[1])
            out[f"{side} HIP"] = hp
            chain(hp, [None, f"{side} KNEE", f"{side} LEG"], [j[f"hp{rs}"], j[f"kn{rs}"], j[f"an{rs}"]],
                  [px(f"{side} HIP"), px(f"{side} KNEE"), px(f"{side} LEG")])
        hd = math.radians(_head_angle(pose) - _head_angle(self.idle))
        hc, hs = math.cos(-hd), math.sin(-hd)
        for lab in FACE:
            vx, vy = A[lab]["x"] * S - self.neck_a[0], A[lab]["y"] * S - self.neck_a[1]
            out[lab] = (neck[0] + vx * hc - vy * hs, neck[1] + vx * hs + vy * hc)
        return self._sorted([self._kp(lab, v[0] / S, v[1] / S) for lab, v in out.items()])

    def _frame_abs(self, pose, k=0.8, center=(0.5, 0.58)):
        S, sc, A = self.size, self.scale, self.A
        pose = {kk: v for kk, v in pose.items() if kk != "rootY"}
        j = joints(pose)
        hx, hy = j["hip"]
        out = {}
        for lab, jn in MAP.items():
            out[lab] = self._kp(lab, center[0] + (j[jn][0] - hx) * sc * k / S, center[1] - (j[jn][1] - hy) * sc * k / S)
        dth = math.radians(_head_angle(pose) - _head_angle(self.idle))
        nx, ny = center[0] + (j["neck"][0] - hx) * sc * k / S, center[1] - (j["neck"][1] - hy) * sc * k / S
        c, s = math.cos(-dth), math.sin(-dth)
        for lab in FACE:
            vx, vy = (A[lab]["x"] * S - self.neck_a[0]) * k, (A[lab]["y"] * S - self.neck_a[1]) * k
            out[lab] = self._kp(lab, nx + (vx * c - vy * s) / S, ny + (vx * s + vy * c) / S)
        return self._sorted(out.values())


def overlay(frames, labels, path, size=128, zoom=3):
    """Draw each frame's skeleton (yellow = LEFT/front, blue = RIGHT/back) side by side. Free; no API call."""
    from PIL import Image, ImageDraw
    sheet = Image.new("RGBA", (size * zoom * len(frames), size * zoom), (60, 60, 70, 255))
    for i, (kps, name) in enumerate(zip(frames, labels)):
        d = ImageDraw.Draw(sheet)
        ox = i * size * zoom
        pts = {k["label"]: (ox + k["x"] * size * zoom, k["y"] * size * zoom) for k in kps}
        for a, b in EDGES:
            d.line([pts[a], pts[b]], fill=(255, 210, 0, 255) if "LEFT" in a + b else (0, 200, 255, 255), width=3)
        for x, y in pts.values():
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(255, 80, 80, 255))
        d.text((ox + 6, 6), name, fill=(255, 255, 255, 255))
    sheet.save(path)
