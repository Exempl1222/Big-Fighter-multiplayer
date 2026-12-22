"""Walk and run cycles built from the rig's contact poses (walk1/walk2, run1/run2).

Walk (6 frames): contact, down, passing, then the mirror. Run (8): contact, down, push-off, flight, then the mirror.
Same structure as the cycles tools/locomotion.py asks Gemini for.
"""
from rigmap import RIG, mirror

P = RIG["poses"]


def _lerp(a, b, t):
    return {k: a.get(k, 0) + (b.get(k, 0) - a.get(k, 0)) * t for k in set(a) | set(b)}


def _upd(p, **kw):
    q = dict(p)
    q.update(kw)
    return q


def walk():
    w1, w2 = P["walk1"], P["walk2"]
    # passing frame: swing leg forward of the planted one (18 vs -6) so the thighs do not stack in the image
    passing = _upd(_lerp(w1, w2, .5), legBackUpper=18, legBackLower=-50, legFrontUpper=-6, rootY=1)
    half = [w1, _upd(_lerp(w1, w2, .25), rootY=-2), passing]
    return half + [mirror(x) for x in half]


def run():
    r1, r2 = P["run1"], P["run2"]
    half = [
        r1,
        _upd(r1, legFrontUpper=25, legFrontLower=-45, legBackUpper=-30, legBackLower=-70, torso=-20, rootY=-4),
        _upd(_lerp(r1, r2, .5), legFrontUpper=-35, legFrontLower=-10, legBackUpper=70, legBackLower=-90, rootY=0),
        _upd(_lerp(r1, r2, .7), legBackUpper=55, legBackLower=-50, legFrontUpper=-45, legFrontLower=-30, rootY=7),
    ]
    return [_far_arm(x) for x in half + [mirror(x) for x in half]]


def shuffle():
    """Old man's hurried shuffle (Morrow's run): hunched, knees always bent, short quick steps, feet stay low (no flight
    frame), the near (Front) arm steady out front on the staff, the far arm in a small bent swing. 8 frames: contact,
    down, passing, push-off, then the mirror (arms kept, so the staff hand does not swing)."""
    base = dict(torso=-25, head=16, armFrontUpper=45, armFrontLower=45, rootY=-4)
    # contact, down, passing, reach. Leg angles solved for foot targets (stride +-33 px from the hip, 0.40 x height, which
    # keeps up with Morrow's runX without the feet sliding; swing foot lifted
    # 4 to 9 px, planted foot flat, hips 52 to 60 px up, lowest on the down frame and highest passing: knees bent) on Morrow's anchor with a 25 degree stoop
    # (checked against Muybridge's cane walk, Animal Locomotion plate 559: widest steps measured 0.35-0.40 x height by hand, feet barely clear)
    # (solved by coordinate descent; leg angles add to the torso lean, hence the large thigh values).
    legs = [(54, -4, 9, -15), (72, -74, 45, -73), (39, -44, 59, -50), (16, -35, 57, -6)]
    arms = [12, 4, -6, -14]
    half = [dict(base, legFrontUpper=fu, legFrontLower=fl, legBackUpper=bu, legBackLower=bl, armBackUpper=a, armBackLower=60)
            for (fu, fl, bu, bl), a in zip(legs, arms)]
    out = []
    for p in half + [mirror(x) for x in half]:
        q = dict(p)
        q.update(armFrontUpper=base["armFrontUpper"], armFrontLower=base["armFrontLower"])
        out.append(q)
    for i in range(4, 8):  # mirrored half: the far arm swings the other way
        out[i]["armBackUpper"] = -half[i - 4]["armBackUpper"]
        out[i]["armBackLower"] = 60
    return out


def _far_arm(p, upper=20, lower=25):
    """The far (Back) arm swinging forward crosses the chest on a three-quarter anchor; cap how far forward it goes."""
    q = dict(p)
    if q.get("armBackUpper", 0) > upper:
        q["armBackUpper"] = upper
        q["armBackLower"] = min(q.get("armBackLower", 0), lower)
    return q


CYCLES = {"walk": walk, "run": run, "shuffle": shuffle}
