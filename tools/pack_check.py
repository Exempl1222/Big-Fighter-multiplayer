"""Quality gate for a fighter's sprite pack: python3 tools/pack_check.py <fighter> [--ref=<frame>] [--thresh=<0-255>]

Run after every build_frames run and before shipping new or changed sprites. Exits 1 when anything fails. Checks:
  1. every frame PNG exists and its anchor lies inside it;
  2. every rig pose the fighter's own moves use has art (the generic item-weapon poses are listed as a warning);
  3. head size: every frame within 7 percent of the reference frame (10 inside a cycle; 5 percent warns) (tumbles and lying are exempt: the hair is hidden);
  4. cycles (walk, run, glide, idle): head held still (offset spread <= 3 frame px) and height steady (spread <= 3 percent);
  5. the art is in the licence log and its vendor folder exists;
  6. warnings from the Tide pass: leg colour drifting from idle (cream vs pale trousers), the fighter's own poses (a pack made only of generic
     poses looks generic), frames no pose draws, the `todo` list, attack frames that cannot hold a weapon, short walk or run cycles;
  7. motion (`--no-motion` skips): walk and run arms and torso change per frame (fail under 12 percent, warn under 25), the legs pass
     each other (leg-spread range), and the drawn step is long enough for the fighter's speed (fail over 2x short, warn over 1.3x).
The lessons behind each check are in docs/art/SPRITE-LESSONS.md; the whole flow is docs/art/SPRITE-PIPELINE.md.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import head_check  # noqa: E402
import locomotion  # noqa: E402
from fighter_data import all_moves, char_json  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
EXEMPT = ('tuck', 'lying')
HAIR_HIDDEN = {('echo', 'holdOverhead'), ('pyra', 'holdOverhead')}  # a raised arm covers the back of the hair: head size compared by eye, warned instead of failed


def solid(m: np.ndarray, w: int = 4) -> np.ndarray:
    """The mask without lines thinner than `w` px (a blade or staff held above the head would read as the head's top)."""
    k = np.ones(w, int)
    h = np.apply_along_axis(lambda r: np.convolve(r, k, 'same') >= w, 1, m.astype(int))
    v = np.apply_along_axis(lambda c: np.convolve(c, k, 'same') >= w, 0, m.astype(int))
    core = h & v
    grow = np.apply_along_axis(lambda r: np.convolve(r, k, 'same') > 0, 1, core.astype(int))
    return np.apply_along_axis(lambda c: np.convolve(c, k, 'same') > 0, 0, grow.astype(int)) & m


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print(__doc__)
        return 2
    who = args[0]
    opts = dict(a[2:].split('=') for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    errors: list[str] = []
    warns: list[str] = []
    d = json.loads((ROOT / 'data' / 'frames' / f'{who}.json').read_text())
    fdir = ROOT / 'assets' / 'characters' / who / 'frames'

    # 1. files and anchors
    for n, f in d['frames'].items():
        p = fdir / f"{f['image']}.png"
        if not p.exists():
            errors.append(f'frame {n}: missing {p.name}')
            continue
        w, h = Image.open(p).size
        if [w, h] != f['size']:
            errors.append(f'frame {n}: size {f["size"]} in the data, {[w, h]} on disk')
        ax, ay = f['anchor']
        if not (0 <= ax <= w and 0 <= ay <= h):
            errors.append(f'frame {n}: anchor {f["anchor"]} outside {w}x{h}')

    # 2. pose coverage
    char = char_json(who)
    own = {fr['pose'] for _, m in all_moves(char) for fr in m.get('frames', [])}
    missing = sorted(p for p in own if p not in d['poses'])
    if missing:
        errors.append(f'poses used by {who}\'s moves with no art (the rig would draw them): {", ".join(missing)}')
    src = (ROOT / 'shared' / 'src' / 'moves.ts').read_text()
    generic = set(re.findall(r"pose: '(\w+)'", src))
    gm = sorted(p for p in generic if p not in d['poses'])
    if gm:
        warns.append(f'generic weapon/item poses with no art: {", ".join(gm)}')

    # 3. head size
    if who in head_check.BALD:
        warns.append(f'head check: {who} is bald, so the hair measure cannot run; check head sizes by eye (the frame builder\'s --preview)')
    elif who not in head_check.REF and 'ref' not in opts:
        errors.append(f'head check: pass --ref=<upright idle frame> (and --thresh) or add {who} to tools/head_check.py')
    else:
        if 'thresh' in opts:
            head_check.THRESH[who] = int(opts['thresh'])
        cycle_frames = {n for p in d['poses'].values() for n in p.get('cycle', {}).get('frames', [])}  # steadied as a group: 10 percent each
        ref, ratios = head_check.measure(who, opts.get('ref'), head_check.THRESH.get(who))
        for n, r in ratios.items():
            if n.startswith(EXEMPT) or n.startswith('carry'):  # carry frames reuse the holdOverhead head as it is
                continue
            if (who, n) in HAIR_HIDDEN:
                warns.append(f'head size: {n} is {r:.2f}x the reference, but an arm hides part of the hair (check by eye)')
            elif abs(r - 1) > (0.10 if n in cycle_frames else 0.07):
                errors.append(f'head size: {n} is {r:.2f}x the reference {ref}')
            elif abs(r - 1) > 0.05:
                warns.append(f'head size: {n} is {r:.2f}x the reference {ref}')

    # 4. cycles
    for pose, p in d['poses'].items():
        cyc = p.get('cycle')
        if not cyc or len(cyc['frames']) < 3 or pose.endswith('2') or cyc.get('once'):
            continue  # (walk2 and run2 repeat walk1 and run1; a play-once cycle is not a loop)
        offs, hts = [], []
        for n in cyc['frames']:
            f = d['frames'][n]
            a = solid(np.asarray(Image.open(fdir / f"{f['image']}.png").convert('RGBA').getchannel('A')) > 128)
            ys, xs = np.nonzero(a)
            top, bot = ys.min(), ys.max()
            # `head`: where the face is drawn, marked by the pack when a weapon stands above the head and would be taken for it
            offs.append((f['head'][0] if 'head' in f else xs[ys < top + 0.12 * (bot - top)].mean()) - f['anchor'][0])
            hts.append(bot - top)
        if max(offs) - min(offs) > 3:
            errors.append(f'cycle {pose}: the head wanders {max(offs) - min(offs):.1f} frame px across the cycle (stabilise it)')
        if (max(hts) - min(hts)) / np.median(hts) > 0.12 and pose.startswith(('walk', 'run')):
            warns.append(f'cycle {pose}: height varies {(max(hts) - min(hts)) / np.median(hts):.0%} across the cycle')

    # 6. the Tide pass (warnings): outfit drift, unique poses, orphan frames, todo, weapons, cycle length
    idle_pose = d['poses'].get('idle', {}).get('frame')
    if idle_pose in d['frames'] and not errors:
        def legs(name: str) -> float | None:
            a = np.asarray(Image.open(fdir / f"{d['frames'][name]['image']}.png").convert('RGBA')).astype(float)
            reg = a[int(a.shape[0] * 0.55):int(a.shape[0] * 0.80)]
            px = reg[..., :3][reg[..., 3] > 200]
            px = px[px.max(axis=1) / 255 > 0.7]
            return float((px[:, 2] - px[:, 0]).mean()) if len(px) >= 80 else None
        ref_legs = legs(idle_pose)
        drift = []
        for n, f in d['frames'].items():
            if n.startswith(EXEMPT) or n.endswith('_flank') or f.get('air') or any(k in n.lower() for k in ('crouch', 'kneel', 'sweep', 'fall', 'getup', 'jump', 'glide', 'fast', 'hurt')):
                continue
            v = legs(n) if ref_legs is not None else None
            if v is not None and abs(v - ref_legs) > 25:
                drift.append(n)
        if drift:
            warns.append(f'outfit drift: leg colour differs from idle on {", ".join(drift)} (cream vs pale trousers? fix in the builder, see SPRITE-LESSONS)')
    used_frames = {p['frame'] for p in d['poses'].values()} | {n for p in d['poses'].values() for n in p.get('cycle', {}).get('frames', [])}
    # a `_flank` frame is its twin for the other facing: drawn whenever its base frame is (client/src/render/frames.ts)
    flank = {n for n in d['frames'] if n.endswith('_flank')}
    if flank and (lone := sorted({n for n in used_frames if f'{n}_flank' not in flank} | {n[:-6] for n in flank if n[:-6] not in d['frames']})):
        errors.append(f'frames without both sides: {", ".join(lone)}')
    used_frames |= {f'{n}_flank' for n in used_frames}
    orphan = sorted(set(d['frames']) - used_frames)
    if orphan:
        warns.append(f'frames no pose draws: {", ".join(orphan)}')
    if d.get('todo'):
        warns.append(f'todo (borrowed or placeholder art): {", ".join(d["todo"])}')
    others: dict[str, set[str]] = {}
    for cf in (ROOT / 'data' / 'characters').glob('*.json'):
        c = json.loads(cf.read_text())
        if c['id'] != who:
            for m in c['moves'].values():
                for fr in m['frames']:
                    others.setdefault(fr['pose'], set()).add(c['name'])
    mine = sorted(p for p in own if len(others.get(p, ())) <= 1 and not p.startswith(('walk', 'run', 'roll')))
    if len(mine) < 3:
        warns.append(f'only {len(mine)} poses of its own ({", ".join(mine) or "none"}): give the fighter 3 to 4 unique poses before drawing')
    nogrip = sorted(p for p in own if p in d['poses'] and d['poses'][p]['frame'] in d['frames'] and not d['frames'][d['poses'][p]['frame']].get('grip')
                    and any(m.startswith(('attack', 'runAttack', 'jumpAttack')) and any(fr['pose'] == p for fr in char['moves'][m]['frames']) for m in char['moves']))
    if nogrip:
        warns.append(f'attack poses whose frame has no grip (a picked-up weapon is not drawn in them): {", ".join(nogrip)}')
    for pose in ('walk1', 'run1'):
        n = len(d['poses'].get(pose, {}).get('cycle', {}).get('frames', []))
        if pose in d['poses'] and n < 4:
            warns.append(f'{pose}: {n or 1} cycle frame(s) (reads as a shuffle)')

    # 7. motion: walk and run arms move, legs pass, drawn stride fits the speed (tools/locomotion.py, docs/art/SPRITE-REVIEW.md)
    if '--no-motion' not in sys.argv:
        m_err, m_warn = locomotion.gate(who)
        errors += m_err
        warns += m_warn

    # 5. licence log
    lic = (ROOT / 'assets' / 'LICENSES.md').read_text()
    if f'characters/{who}/frames' not in lic:
        errors.append(f'assets/LICENSES.md has no entry for characters/{who}/frames')
    if not any((ROOT / 'assets' / 'vendor').glob(f'gemini-{who}*')) and not (ROOT / 'assets' / 'vendor' / f'pixellab-{who}').is_dir():
        errors.append(f'no assets/vendor/gemini-{who}*/ folder (keep the untouched sheets)')

    for w in warns:
        print('warn:', w)
    for e in errors:
        print('FAIL:', e)
    print(f'{who}: {len(d["frames"])} frames, {len(d["poses"])} poses, {len(errors)} failures, {len(warns)} warnings')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
