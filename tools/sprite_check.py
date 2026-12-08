"""Check a fighter's sprite set against the sprite pipeline lessons (docs/art/SPRITE-PIPELINE.md).

Offline tool (needs Pillow + numpy):  python3 tools/sprite_check.py <fighter id> [--strict]

Prints PASS / WARN / FAIL lines and exits 1 on any FAIL (--strict: on any WARN too). Automated checks:
  files      frame set, frame images, vendor sheets and licence-log entry exist
  poses      every pose the fighter's moves use maps to a frame; frames nobody uses; todo list
  unique     how many of the fighter's poses are shared with 3+ other fighters (a fighter made only of generic poses looks generic)
  scale      the idle frame matches the hurtbox height; every other standing frame is within a sane range of it
  outfit     leg colour of each upright frame against idle (the cream-vs-pale trousers drift)
  weapons    which attack frames cannot hold a weapon (no grip), and cycles and byVy coverage
What it cannot judge (look at the --preview contact sheet and the playtest shots): pose quality, face and outfit identity, lookalike risk,
glow or halo around the figures (not reliable to measure once frames are resized), roll direction, effects.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
res: list[tuple[str, str, str]] = []


def say(level: str, area: str, msg: str) -> None:
    res.append((level, area, msg))


def load(rel: str) -> dict:
    return json.loads((ROOT / rel).read_text())


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    fid, strict = sys.argv[1], '--strict' in sys.argv
    cp, fp = ROOT / f'data/characters/{fid}.json', ROOT / f'data/frames/{fid}.json'
    if not cp.exists():
        print(f'FAIL files: no character data/characters/{fid}.json')
        return 1
    ch = load(f'data/characters/{fid}.json')
    used: dict[str, list[str]] = {}
    for mid, m in ch['moves'].items():
        for fr in m['frames']:
            used.setdefault(fr['pose'], []).append(mid)
    if not fp.exists():
        say('FAIL', 'files', f'no frame set data/frames/{fid}.json (fighter still draws the rig)')
        return report()
    fs = load(f'data/frames/{fid}.json')
    frames, poses = fs['frames'], fs['poses']
    out = ROOT / 'assets/characters' / fid / 'frames'

    # files
    missing = [f for f, v in frames.items() if not (out / f"{v['image']}.png").exists()]
    say('FAIL' if missing else 'PASS', 'files', f'{len(frames)} frames, {len(missing)} image files missing' + (f': {missing[:5]}' if missing else ''))
    vend = [d for d in (ROOT / 'assets/vendor').glob(f'gemini-{fid}*') if d.is_dir()]
    say('WARN' if not vend else 'PASS', 'files', 'vendor sheets: ' + (', '.join(d.name for d in vend) if vend else f'none in assets/vendor/gemini-{fid}/ (cannot rebuild)'))
    lic = (ROOT / 'assets/LICENSES.md').read_text()
    say('PASS' if f'gemini-{fid}' in lic else 'FAIL', 'files', 'licence log entry' + ('' if f'gemini-{fid}' in lic else f' missing for vendor/gemini-{fid}/ in assets/LICENSES.md'))

    # poses
    nopose = sorted(p for p in used if p not in poses)
    say('FAIL' if nopose else 'PASS', 'poses', f'{len(used)} poses used by moves, {len(nopose)} without art' + (f': {nopose}' if nopose else ''))
    refd = {v['frame'] for v in poses.values()} | {f for v in poses.values() for f in (v.get('cycle', {}).get('frames', []) + list(v.get('byVy', {}).values()))}
    orphan = sorted(set(frames) - refd)
    say('WARN' if orphan else 'PASS', 'poses', f'frames no pose draws: {orphan}' if orphan else 'every frame is used')
    extra = sorted(p for p in poses if p not in used and not p.startswith(('walk', 'run', 'roll')))
    if extra:
        say('WARN', 'poses', f'poses with art that no move of this fighter uses (borrowed or retired?): {extra}')
    if fs.get('todo'):
        say('WARN', 'poses', f'todo (borrowed or placeholder art): {fs["todo"]}')
    if any(m in ch['moves'] for m in ('getUpRoll',)):
        rolls = [f'roll{k}' for k in 'ABCDE']
        gaps = [r for r in rolls if r not in poses]
        say('FAIL' if gaps else 'PASS', 'poses', 'get-up roll poses ' + ('missing: ' + str(gaps) if gaps else 'present (check the rotation direction by eye: forward roll is clockwise, rollA..E)'))

    # unique poses
    others: dict[str, set[str]] = {}
    for f in (ROOT / 'data/characters').glob('*.json'):
        c = json.loads(f.read_text())
        if c['id'] == fid:
            continue
        for m in c['moves'].values():
            for fr in m['frames']:
                others.setdefault(fr['pose'], set()).add(c['name'])
    generic = [p for p in used if len(others.get(p, ())) >= 3 and not p.startswith(('walk', 'run', 'roll', 'idle', 'jump', 'defend', 'hurt', 'lying', 'fallBack', 'crouch', 'holdOverhead', 'throwRelease'))]
    own = [p for p in used if len(others.get(p, ())) <= 1 and not p.startswith(('walk', 'run', 'roll'))]
    say('WARN' if len(own) < 3 else 'PASS', 'unique', f'{len(own)} poses used by at most one other fighter: {sorted(own)}; generic combat poses (3+ other fighters): {sorted(generic)}')

    # image checks
    def img(name: str) -> np.ndarray:
        return np.asarray(Image.open(out / f"{frames[name]['image']}.png").convert('RGBA')).astype(float)

    idle_frame = poses.get('idle', {}).get('frame')
    if not idle_frame or idle_frame not in frames or missing:
        say('FAIL', 'scale', 'no idle frame to measure against')
        return report()
    ih = frames[idle_frame]['size'][1]
    want = ch['stats']['hurtbox']['h']
    got = ih * fs['scale']
    say('PASS' if abs(got - want) <= 0.06 * want else 'FAIL', 'scale', f'idle frame {ih}px x scale {fs["scale"]} = {got:.1f} game px (hurtbox height {want})')
    skip = lambda n: n.startswith(('roll', 'lying', 'fallB', 'fallback')) or frames[n].get('air')
    sizes = []
    for n, v in frames.items():
        if skip(n):
            continue
        r = v['size'][1] / ih
        sizes.append((n, r))
    bad = [(n, round(r, 2)) for n, r in sizes if r > 1.45 or r < 0.35]
    soft = [(n, round(r, 2)) for n, r in sizes if (r > 1.30 or r < 0.5) and (n, round(r, 2)) not in bad and not any(k in n.lower() for k in ('crouch', 'kneel', 'sweep', 'wind', 'overhead', 'castup', 'raise', 'lunge', 'dash', 'slash', 'run', 'knee', 'dive'))]
    say('FAIL' if bad else 'PASS', 'scale', f'standing frames within 0.35x..1.45x of idle height' + (f'; outside: {bad}' if bad else ''))
    if soft:
        say('WARN', 'scale', f'frames noticeably off idle height (check the contact sheet, may be a scale slip): {soft}')

    def legs(a: np.ndarray) -> float | None:
        h = a.shape[0]
        reg = a[int(h * 0.55):int(h * 0.80)]
        m = reg[..., 3] > 200
        px = reg[..., :3][m]
        v = px.max(axis=1) / 255
        px = px[v > 0.7]
        if len(px) < 80:
            return None
        return float((px[:, 2] - px[:, 0]).mean())
    ref = legs(img(idle_frame))
    drift = []
    if ref is not None:
        for n, v in frames.items():
            if skip(n) or any(k in n.lower() for k in ('crouch', 'kneel', 'sweep')):
                continue
            d = legs(img(n))
            if d is not None and abs(d - ref) > 25:
                drift.append((n, round(d - ref)))
    say('WARN' if drift else 'PASS', 'outfit', f'leg colour differs from idle (blue-white vs cream, etc): {drift}' if drift else 'leg colour matches idle on every upright frame')
    # weapons, cycles
    nogrip = sorted(p for p in used if p in poses and not frames[poses[p]['frame']].get('grip') and any(m.startswith(('attack', 'runAttack', 'jumpAttack')) for m in used[p]))
    say('WARN' if nogrip else 'PASS', 'weapons', f'attack poses whose frame has no grip (a held weapon draws the rig): {nogrip}' if nogrip else 'every attack frame can carry a weapon')
    for p in ('walk1', 'run1'):
        if p in poses:
            n = len(poses[p].get('cycle', {}).get('frames', [])) or 1
            say('WARN' if n < 4 else 'PASS', 'weapons', f'{p}: {n} cycle frame(s)' + (' (reads as a shuffle, add frames)' if n < 4 else ''))
    return report()


def report() -> int:
    order = {'FAIL': 0, 'WARN': 1, 'PASS': 2}
    for lv, area, msg in sorted(res, key=lambda r: order[r[0]]):
        print(f'{lv:4} {area:8} {msg}')
    fails = sum(r[0] == 'FAIL' for r in res)
    warns = sum(r[0] == 'WARN' for r in res)
    print(f'-- {fails} fail, {warns} warn, {sum(r[0] == "PASS" for r in res)} pass')
    return 1 if fails or (warns and '--strict' in sys.argv) else 0


if __name__ == '__main__':
    sys.exit(main())
