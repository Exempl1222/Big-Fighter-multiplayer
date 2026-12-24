"""Wire a fighter's Sheet G signature poses into the game data: python3 tools/wire_signature.py <fighter> [--check] [--only=pose,pose]

The build step of docs/specs/signature-poses.md, as a script (done by hand for Brakka, the first fighter wired):
  1. data/rigs/humanoid.json: each new pose is added as a copy of the joint angles of the pose it replaces (the first one, if the
     listed frames use more than one), so the rig fallback looks exactly as before;
  2. data/characters/<fighter>.json (data/bosses/<boss>.json, phase kits included): each listed frame (move[frame index]) gets the new pose name; ticks, hitboxes and the rest stay.
Run it in the same commit as the fighter's sprite art (data/frames/<fighter>.json must map every new pose). Already-wired poses are
skipped, so it is safe to run twice. --check prints what would change and writes nothing.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fighter_data import char_path as path_of  # noqa: E402
from signature_poses import SIGNATURE  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or args[0] not in SIGNATURE:
        print(__doc__)
        return 2
    fid, check = args[0], '--check' in sys.argv
    rig_path, char_path = ROOT / 'data/rigs/humanoid.json', path_of(fid)  # a boss's own file is data/bosses/<id>.json
    rig, c = json.loads(rig_path.read_text()), json.loads(char_path.read_text())
    only = next((a[7:].split(',') for a in sys.argv if a.startswith('--only=')), None)  # poses drawn under their shared name need no new one
    changed = 0
    for name, uses, _ in SIGNATURE[fid]:
        if only and name not in only:
            continue
        kits = [k.get('moves', {}) for k in c.get('phaseKits', {}).values()]
        home = lambda m: next(k[m] for k in (c['moves'], *kits) if m in k)  # noqa: E731  (a move only a later phase has lives in its kit)
        bases = [home(m)['frames'][i]['pose'] for m, i in uses]
        todo = [(m, i) for (m, i), b in zip(uses, bases) if b != name]
        if not todo:
            print(f'{name}: already wired')
            continue
        base = next(b for b in bases if b != name)
        if name not in rig['poses']:
            rig['poses'][name] = dict(rig['poses'][base])
        for m, i in todo:
            n = len(home(m)['frames'])
            home(m)['frames'][i]['pose'] = name
            for kit in c.get('phaseKits', {}).values():  # a phase that overlays the move keeps the same look
                fr = kit.get('moves', {}).get(m, {}).get('frames', [])
                was = bases[uses.index((m, i))]
                for j, f in enumerate(fr):  # same frame, or the same pose when the phase added a frame to the move
                    if f['pose'] == was and (j == i or len(fr) != n):
                        f['pose'] = name
        mixed = sorted(set(bases) - {name})
        print(f'{name}: copied from {base}{" (frames also used " + ", ".join(mixed[1:]) + ": check by eye)" if len(mixed) > 1 else ""}; '
              f'frames {", ".join(f"{m}[{i}]" for m, i in todo)}')
        changed += 1
    if changed and not check:
        rig_path.write_text(json.dumps(rig, indent=1) + '\n')  # the files' own formatting: rig indent 1, characters indent 2
        char_path.write_text(json.dumps(c, indent=2) + '\n')
    print(f'{fid}: {changed} poses {"to wire (--check: nothing written)" if check else "wired"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
