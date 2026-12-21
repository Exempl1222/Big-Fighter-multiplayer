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


def _far_arm(p, upper=20, lower=25):
    """The far (Back) arm swinging forward crosses the chest on a three-quarter anchor; cap how far forward it goes."""
    q = dict(p)
    if q.get("armBackUpper", 0) > upper:
        q["armBackUpper"] = upper
        q["armBackLower"] = min(q.get("armBackLower", 0), lower)
    return q


CYCLES = {"walk": walk, "run": run}
