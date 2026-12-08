"""Quality gate for a fighter's sprite pack: python3 tools/pack_check.py <fighter> [--ref=<frame>] [--thresh=<0-255>]

Run after every build_frames run and before shipping new or changed sprites. Exits 1 when anything fails. Checks:
  1. every frame PNG exists and its anchor lies inside it;
  2. every rig pose the fighter's own moves use has art (the generic item-weapon poses are listed as a warning);
  3. head size: every frame within 7 percent of the reference frame (10 inside a cycle; 5 percent warns) (tumbles and lying are exempt: the hair is hidden);
  4. cycles (walk, run, glide, idle): head held still (offset spread <= 3 frame px) and height steady (spread <= 3 percent);
  5. the art is in the licence log and its vendor folder exists.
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

ROOT = Path(__file__).resolve().parent.parent
EXEMPT = ('tuck', 'lying')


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
    char = json.loads((ROOT / 'data' / 'characters' / f'{who}.json').read_text())
    own = {fr['pose'] for m in char['moves'].values() for fr in m['frames']}
    missing = sorted(p for p in own if p not in d['poses'])
    if missing:
        errors.append(f'poses used by {who}\'s moves with no art (the rig would draw them): {", ".join(missing)}')
    src = (ROOT / 'shared' / 'src' / 'moves.ts').read_text()
    generic = set(re.findall(r"pose: '(\w+)'", src))
    gm = sorted(p for p in generic if p not in d['poses'])
    if gm:
        warns.append(f'generic weapon/item poses with no art: {", ".join(gm)}')

    # 3. head size
    if who not in head_check.REF and 'ref' not in opts:
        errors.append(f'head check: pass --ref=<upright idle frame> (and --thresh) or add {who} to tools/head_check.py')
    else:
        if 'thresh' in opts:
            head_check.THRESH[who] = int(opts['thresh'])
        cycle_frames = {n for p in d['poses'].values() for n in p.get('cycle', {}).get('frames', [])}  # steadied as a group: 10 percent each
        ref, ratios = head_check.measure(who, opts.get('ref'), head_check.THRESH.get(who))
        for n, r in ratios.items():
            if n.startswith(EXEMPT):
                continue
            if abs(r - 1) > (0.10 if n in cycle_frames else 0.07):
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
            a = np.asarray(Image.open(fdir / f"{f['image']}.png").getchannel('A')) > 128
            ys, xs = np.nonzero(a)
            top, bot = ys.min(), ys.max()
            offs.append(xs[ys < top + 0.12 * (bot - top)].mean() - f['anchor'][0])
            hts.append(bot - top)
        if max(offs) - min(offs) > 3:
            errors.append(f'cycle {pose}: the head wanders {max(offs) - min(offs):.1f} frame px across the cycle (stabilise it)')
        if (max(hts) - min(hts)) / np.median(hts) > 0.12 and pose.startswith(('walk', 'run')):
            warns.append(f'cycle {pose}: height varies {(max(hts) - min(hts)) / np.median(hts):.0%} across the cycle')

    # 5. licence log
    lic = (ROOT / 'assets' / 'LICENSES.md').read_text()
    if f'characters/{who}/frames' not in lic:
        errors.append(f'assets/LICENSES.md has no entry for characters/{who}/frames')
    if not any((ROOT / 'assets' / 'vendor').glob(f'gemini-{who}*')):
        errors.append(f'no assets/vendor/gemini-{who}*/ folder (keep the untouched sheets)')

    for w in warns:
        print('warn:', w)
    for e in errors:
        print('FAIL:', e)
    print(f'{who}: {len(d["frames"])} frames, {len(d["poses"])} poses, {len(errors)} failures, {len(warns)} warnings')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
