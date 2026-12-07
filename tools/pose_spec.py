"""Write docs/art/POSE-SPEC.md: every rig pose as exact limb positions, for prescriptive Gemini sprite prompts.

Offline tool (stdlib only):  python3 tools/pose_spec.py

Reads data/rigs/humanoid.json (the joint angles every character and every item move shares), forward-solves the base rig (the same
maths as shared/src/rig.ts) and writes, per pose: torso lean, head tilt, where each hand and foot ends up (game px relative to the
feet-centre on the ground; the sheet is drawn at 4x, so multiply by 4), which way each limb points, and a ready-to-paste sentence.
Also lists which fighters' moves (specials marked *) and which generic weapon swings use each pose, and the direction a held
blade, spear or boomerang points (along the forearm, out of the fist).
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
rig = json.loads((ROOT / 'data/rigs/humanoid.json').read_text())
PARTS = {p['name']: p for p in rig['parts']}


def solve(pose: dict) -> dict[str, tuple[float, float, float]]:
    """part -> (x, y, absolute angle) of its joint, degrees CCW, 0 = hangs down (as rig.ts)."""
    world: dict[str, tuple[float, float, float]] = {}
    for p in rig['parts']:
        par = world.get(p['parent']) if p['parent'] else None
        px, py, pa = par if par else (0.0, 0.0, 0.0)
        c, s = math.cos(math.radians(pa)), math.sin(math.radians(pa))
        x = px + p['offset'][0] * c - p['offset'][1] * s
        y = py + p['offset'][0] * s + p['offset'][1] * c + (pose.get('rootY', 0) if not p['parent'] else 0)
        world[p['name']] = (x, y, pa + pose.get(p['name'], 0))
    return world


def tip(world: dict, name: str) -> tuple[float, float]:
    """The far end of a limb part (hand, foot, head top): along its hanging axis (torso and head point up)."""
    x, y, a = world[name]
    n = PARTS[name]['length']
    if name in ('torso', 'head'):
        return x - n * math.sin(math.radians(a)), y + n * math.cos(math.radians(a))
    return x + n * math.sin(math.radians(a)), y - n * math.cos(math.radians(a))


def norm(a: float) -> float:
    return ((a + 180) % 360) - 180


def direction(a: float) -> str:
    """A limb's absolute angle (0 = down, 90 = forward, 180 = up, negative = backward) in words."""
    a = norm(a)
    s = abs(a)
    side = 'forward' if a >= 0 else 'backward'
    if s <= 15: return 'hanging straight down'
    if s <= 40: return f'angled slightly {side} from straight down'
    if s <= 70: return f'angled down and {side} (about 45 degrees below horizontal)'
    if s <= 110: return f'horizontal, pointing {side}'
    if s <= 140: return f'angled up and {side} (about 45 degrees above horizontal)'
    if s <= 165: return f'steeply up and {side}'
    return 'straight up'


def height_word(y: float) -> str:
    if y < 8: return 'at ankle height'
    if y < 30: return 'at knee height'
    if y < 48: return 'at hip height'
    if y < 62: return 'at belly to chest height'
    if y < 76: return 'at shoulder height'
    if y < 92: return 'at head height'
    return 'above the head'


def lean_word(t: float) -> str:
    t = norm(t)
    if abs(t) < 5: return 'torso upright'
    if abs(t) > 100: return f'body rotated {abs(round(t))} degrees (tumbling, upside down or on its back)'
    return f'torso leaning {"forward" if t < 0 else "back"} {abs(round(t))} degrees'


def describe(name: str, pose: dict) -> dict:
    w = solve(pose)
    fh, bh = tip(w, 'armFrontLower'), tip(w, 'armBackLower')
    ff, bf = tip(w, 'legFrontLower'), tip(w, 'legBackLower')
    head = tip(w, 'head')
    fa, ba = w['armFrontUpper'][2], w['armBackUpper'][2]
    fl, bl = w['armFrontLower'][2], w['armBackLower'][2]
    ffa, bfa = w['legFrontUpper'][2], w['legBackUpper'][2]
    fk, bk = w['legFrontLower'][2], w['legBackLower'][2]

    def arm(label: str, up: float, low: float, h: tuple[float, float]) -> str:
        bend = norm(low - up)
        elbow = 'arm straight' if abs(bend) < 20 else f'elbow bent {abs(round(bend))} degrees'
        return f'{label} upper arm {direction(up)}, {elbow}, forearm {direction(low)}, fist {height_word(h[1])} {abs(round(h[0]))} px {"ahead of" if h[0] >= 0 else "behind"} the body centre'

    def leg(label: str, up: float, low: float, f: tuple[float, float]) -> str:
        bend = norm(low - up)
        knee = 'leg straight' if abs(bend) < 20 else f'knee bent {abs(round(bend))} degrees'
        lift = 'planted on the ground' if f[1] < 4 else f'foot {round(f[1])} px off the ground'
        return f'{label} thigh {direction(up)}, {knee}, {lift}, {abs(round(f[0]))} px {"ahead of" if f[0] >= 0 else "behind"} the body centre'

    sentence = '; '.join([
        lean_word(pose.get('torso', 0)),
        f'head tilted {"down" if pose.get("head", 0) > 8 else "up" if pose.get("head", 0) < -8 else "level"}' if abs(pose.get('head', 0)) > 8 else 'head level',
        arm('front', fa, fl, fh), arm('back', ba, bl, bh),
        leg('front', ffa, fk, ff), leg('back', bfa, bk, bf),
    ])
    return {
        'torso': pose.get('torso', 0), 'head_top': head, 'front_hand': fh, 'back_hand': bh, 'front_foot': ff, 'back_foot': bf,
        'forearm_dir': norm(fl), 'sentence': sentence, 'rootY': pose.get('rootY', 0),
    }


def users() -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for f in sorted((ROOT / 'data/characters').glob('*.json')):
        c = json.loads(f.read_text())
        specials = set(c['commands'].values())
        for mid, m in c['moves'].items():
            for fr in m['frames']:
                tag = f'{c["name"]}.{mid}{"*" if mid in specials else ""}'
                if tag not in out.setdefault(fr['pose'], []):
                    out[fr['pose']].append(tag)
    src = (ROOT / 'shared/src/moves.ts').read_text()
    for mid, body in re.findall(r"'(item:[A-Za-z0-9]+)': \{(.*?)\},?\n", src):
        for pose in re.findall(r"pose: '(\w+)'", body):
            tag = f'weapon {mid[5:]}'
            if tag not in out.setdefault(pose, []):
                out[pose].append(tag)
    return out


def main() -> None:
    use = users()
    rows, lines = [], []
    for i, (name, pose) in enumerate(rig['poses'].items(), 1):
        d = describe(name, pose)
        u = use.get(name, [])
        who = ', '.join(u[:7]) + (f' (+{len(u) - 7})' if len(u) > 7 else '') if u else '(blends only)'
        rows.append(
            f'| `{name}` | {lean_word(d["torso"])} | front fist ({round(d["front_hand"][0])}, {round(d["front_hand"][1])}), back fist ({round(d["back_hand"][0])}, {round(d["back_hand"][1])}) | '
            f'front foot ({round(d["front_foot"][0])}, {round(d["front_foot"][1])}), back foot ({round(d["back_foot"][0])}, {round(d["back_foot"][1])}) | {who} |'
        )
        weapon = f' A held blade, spear or boomerang points {direction(d["forearm_dir"])} (along the front forearm, out of the fist).' if any(x.startswith('weapon') for x in u) else ''
        lines.append(f'{i}. `{name}`: {d["sentence"]}.{weapon}')
    md = f'''# Pose spec: every rig pose as exact limb positions

Generated by `python3 tools/pose_spec.py` from `data/rigs/humanoid.json`. Do not edit by hand.

**Why:** a sprite is drawn to the pose the sim asks for, so "kick" is not enough. Each row says where the fists and feet end up
(game px, **x forward of the body centre line, y above the ground**; the standing figure is 88 px tall, so on a sheet drawn at 4x
multiply by 4) and which way every limb points. The hit-reach contract (`nano-banana-brief.md`) is these numbers: a fist drawn short
of its x here is wrong.

**Conventions.** Side view facing right. "Front" is the limb nearer the opponent, "back" the far one. Angles are in degrees:
0 = hanging down, 90 = horizontal forward, 180 = straight up, negative = backward. The first figure on a sheet is the idle guard
(front fist at chest, back fist low), every other pose is a change from it.

**Weapons.** A held sword, spear or boomerang is held in the front fist and points along the front forearm. Draw the pose **without**
the weapon (the game draws it at the grip point), and keep the front hand a loose fist, palm facing the opponent's side. The weapon
direction per pose is in the sentence of every pose a weapon swing uses.

**Specials.** Poses used by a fighter's special move are marked with `*` in the Used by column. A special's pose is a signature
silhouette (wide, high, low, or long reach); do not soften it into a neutral stance.

| Pose | Body | Fists (x, y) | Feet (x, y) | Used by (`*` = special) |
|---|---|---|---|---|
{chr(10).join(rows)}

## Ready-to-paste sentences

Paste a pose's sentence verbatim after its name in a Gemini prompt. They are exact; do not shorten them.

{chr(10).join(lines)}
'''
    (ROOT / 'docs/art/POSE-SPEC.md').write_text(md)
    print(f'{len(rows)} poses written')


if __name__ == '__main__':
    main()
