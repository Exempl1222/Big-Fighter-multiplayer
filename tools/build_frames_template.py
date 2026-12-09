"""Template frame builder for a grounded fighter's Gemini pack (made from tools/build_frames_brakka.py, the Brakka build).

Copy it to tools/build_frames_<fighter>.py, set FIGHTER, fill in the CONFIG section, then:
  python3 tools/build_frames_<fighter>.py --layout             print the figure layout read from docs/art/prompts/<FIGHTER>.md
  python3 tools/build_frames_<fighter>.py --preview out.png    build, then a contact sheet: check sizes, anchors, holes, by eye
  python3 tools/build_frames_<fighter>.py --out <dir>          build into <dir> instead of the repo (a dry run)
  python3 tools/pack_check.py <fighter>                        the gate: 0 failures before commit
Sheets not on disk yet are skipped with a warning, so a partial pack builds. Notes for a fighter's build: docs/art/<FIGHTER>-BUILD.md;
the flow: docs/art/SPRITE-PIPELINE.md. What went wrong on Brakka, and how this template handles it:
  - figures per sheet come from the brief, not from counting by hand (layout());
  - Gemini draws each sheet at its own size, and small sheets up to 2.6x too big: one scale per sheet (SHEETS), then the head match;
  - feet drawn over the ground line come out cut in two (toes=True); one short line per figure needs line_frac=0.12;
  - walk and run figures turned toward the camera: leave them out of the cycle (SKIP);
  - weak roll frames: make them by rotating a good tuck frame (ROTATED);
  - re-rolled figures live on patch sheets: add the sheet to SHEETS and point the frame at it (OVERRIDE).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_frames as bf  # noqa: E402  (belt_x, grip_point)
import head_check  # noqa: E402
import pyra_slice  # noqa: E402
from cycle_fix import match_heads, stabilise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------- CONFIG (fill in per fighter) ----------------------------------
FIGHTER = 'morrow'
# sheet id -> (file name in assets/vendor/gemini-<fighter>/ without .jpg, scale onto the common size, slice options).
# Scale: 360 / the sheet px height of an upright idle-like figure on that sheet (sheet A idle -> 360 frame px tall); then tune by eye.
SHEETS: dict[str, tuple[str, float, dict]] = {
    'A': ('sheet-a-locomotion', 1.0, {}),
    'B': ('sheet-b-reactions', 1.0, {}),
    'C': ('sheet-c-attacks', 1.0, {}),
    'D': ('sheet-d-carry-actions', 1.0, {}),
    'E': ('sheet-e-block', 1.0, {'toes': True}),
    'F': ('sheet-f-carry-locomotion', 1.0, {}),
    'G': ('sheet-g-signature', 1.0, {}),
}
OVERRIDE: dict[str, tuple[str, int, str]] = {}  # frame -> (sheet id, figure number, 'ground' | 'air'): re-rolls on patch sheets
SKIP: set[str] = {'idleB'}                      # frames left out (turned to the camera, wrong pose); a skipped walk/run frame leaves the cycle
ROTATED: dict[str, tuple[str, int]] = {}        # frame -> (good frame, degrees anticlockwise), e.g. {'tuck1': ('tuck2', 60)}
AIR: set[str] = {'jumpRise', 'jumpApex', 'jumpFall', 'fallBack', 'carry_jumpRise', 'carry_jumpApex', 'carry_jumpFall',
                 'morrowStaffSpike'}  # plus any Sheet G pose drawn in the air (Brakka: brakkaBodyDrop; Morrow: the jumpAttack spike)
TODO: dict[str, str] = {}                       # pose -> why its art is a compromise (listed in the frame set)
# Direction a picked-up weapon points from the leading fist (degrees, 0 forward, 90 up). Frames without one draw no picked-up weapon
# (the sprite, never the rig). A fighter whose own weapon is drawn in the art: grips only on the carry_ and item frames.
WEAPON_DIR: dict[str, int] = {}
HAIR = head_check.THRESH.get(FIGHTER, 95)       # max channel counted as hair by the head match (bald fighters: head_check.BALD)
# ---------------------------------------------------------------- end of CONFIG --------------------------------------------------

SRC = ROOT / 'assets' / 'vendor' / f'gemini-{FIGHTER}'
pyra_slice.VENDOR = SRC
OUT = ROOT / 'assets' / 'characters' / FIGHTER / 'frames'
DATA = ROOT / 'data' / 'frames' / f'{FIGHTER}.json'


def brief_sheets() -> dict[str, str]:
    """Sheet id -> the text block of that sheet in the fighter's brief."""
    md = (ROOT / 'docs' / 'art' / 'prompts' / f'{FIGHTER.upper()}.md').read_text()
    out = {}
    for m in re.finditer(r'^## Sheet (\w+):.*?```text\n(.*?)```', md, re.S | re.M):
        out[m.group(1)] = m.group(2)
    return out


def layout() -> dict[str, tuple[str, int, str]]:
    """frame -> (sheet, figure number, 'ground' | 'air') as the brief lays the sheets out (figures numbered row by row, left to right).
    A and B and E are fixed by the generator; C, D and G are read from the brief. A pose drawn twice keeps the first (own-move) figure;
    the carry-sheet copies get a carry_ prefix (used once the heldPoses hook exists)."""
    sheets = brief_sheets()
    frames: dict[str, tuple[str, int, str]] = {}

    def add(name: str, sheet: str, n: int) -> None:
        if name in frames:
            name = f'carry_{name}'
        frames[name] = (sheet, n, 'air' if name in AIR else 'ground')
    for i in range(1, 5):
        add(f'idle{i}', 'A', i)
    for i in range(1, 7):
        add(f'walk{i}', 'A', 4 + i)
    for i in range(1, 9):
        add(f'run{i}', 'A', 10 + i)
    for i, n in enumerate(('idleB', 'defendB', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead',
                           'jumpRise', 'jumpApex', 'jumpFall', 'getup1', 'getup2', 'getup3', 'tuck1', 'tuck2', 'tuck3', 'tuck4', 'tuck5'), 1):
        add(n, 'B', i)
    for sid in ('C', 'D', 'G'):
        if sid not in sheets:
            continue
        names = re.findall(r'\d+\) \*\*([\w ]+)\*\*', sheets[sid])
        for i, n in enumerate(names, 1):
            n = {'jump rise': 'jumpRise', 'jump apex': 'jumpApex', 'jump fall': 'jumpFall'}.get(n, n)
            add(f'carry_{n}' if sid == 'D' and n in ('jumpRise', 'jumpApex', 'jumpFall', 'hurt', 'defend') else n, sid, i)
    for i, n in enumerate(('blockRaise', 'blockHold', 'blockImpact'), 1):
        add(n, 'E', i)
    if 'F' in sheets:
        for i in range(1, 19):
            add(f'carry_{("idle", "walk", "run")[0 if i <= 4 else 1 if i <= 10 else 2]}{i if i <= 4 else i - 4 if i <= 10 else i - 10}', 'F', i)
    return frames


def poses_for(frames: dict[str, dict]) -> dict[str, dict]:
    """Rig pose (and pseudo pose) -> frame, from the frames built. Every pose with a frame of its own name maps to it."""
    rig = json.loads((ROOT / 'data' / 'rigs' / 'humanoid.json').read_text())['poses']
    walk = [f for f in (f'walk{i}' for i in range(1, 9)) if f in frames]
    run = [f for f in (f'run{i}' for i in range(1, 9)) if f in frames]
    p: dict[str, dict] = {n: {'frame': n} for n in frames if n in rig}
    p['idle'] = {'frame': 'idle1'}
    # step: game px travelled per frame (the cycle plays by distance, so the feet keep pace with the ground).
    # Tune per fighter: walk = drawn step length x 2 / frames; run = the larger of that and 2 x runX (at most 2 ticks a frame).
    if walk:
        p.update({w: {'frame': walk[0], 'cycle': {'frames': walk, 'ticks': 4, 'bob': 1.2, 'step': 14}} for w in ('walk1', 'walk2')})
    if run:
        p.update({r: {'frame': run[0], 'cycle': {'frames': run, 'ticks': 2, 'bob': 2.0, 'step': 17}} for r in ('run1', 'run2')})
    if 'jumpApex' in frames:
        p['jump'] = {'frame': 'jumpApex', 'air': True}
        p.update({k: {'frame': v, 'air': True} for k, v in (('jump:rise', 'jumpRise'), ('jump:fall', 'jumpFall')) if v in frames})
    gu = [g for g in ('getup1', 'getup2', 'getup3') if g in frames]
    if gu:
        p['getUp:rise'] = {'frame': gu[0], 'cycle': {'frames': gu, 'ticks': 3, 'bob': 0, 'once': True}}
    if 'blockRaise' in frames:
        p['defend'] = {'frame': 'blockRaise', 'cycle': {'frames': [f for f in ('blockRaise', 'blockHold') if f in frames], 'ticks': 3, 'bob': 0, 'once': True}}
        if 'blockImpact' in frames:
            p['defend:hit'] = {'frame': 'blockImpact'}
    elif 'defendB' in frames:
        p['defend'] = {'frame': 'defendB'}
    for i, k in enumerate('ABCDE', 1):
        if f'tuck{i}' in frames:
            p[f'roll{k}'] = {'frame': f'tuck{i}'}
    for k, v in p.items():
        if frames[v['frame']]['air'] and k not in ('jump', 'jump:rise', 'jump:fall'):
            v['air'] = True
    return p


def main() -> None:
    lay = layout()
    if '--layout' in sys.argv:
        for name, spec in lay.items():
            print(f'    {name!r}: {spec!r},')
        print(f'# {len(lay)} figures')
        return
    out_dir = Path(sys.argv[sys.argv.index('--out') + 1]) if '--out' in sys.argv else None
    out = out_dir / 'frames' if out_dir else OUT
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob('*.png'):
        old.unlink()
    spec = {**lay, **OVERRIDE}
    cache: dict[str, list] = {}
    images: dict[str, Image.Image] = {}
    for name, (sheet, n, _) in spec.items():
        if name in SKIP:
            continue
        file, k, opts = SHEETS[sheet]
        if not (SRC / f'{file}.jpg').exists():
            if sheet not in cache:
                print(f'warn: {file}.jpg not in {SRC.name}: sheet {sheet} skipped')
                cache[sheet] = []
            continue
        if sheet not in cache:
            cache[sheet] = pyra_slice.slice_sheet(file, **opts)
            want = sum(1 for s, _, _ in lay.values() if s == sheet)
            if len(cache[sheet]) != want and not any(s == sheet for s, _, _ in OVERRIDE.values()):
                print(f'warn: sheet {sheet} sliced into {len(cache[sheet])} figures, the brief has {want}: check the layout')
        if n > len(cache[sheet]):
            continue
        im = cache[sheet][n - 1].img
        images[name] = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    for name, (src, deg) in ROTATED.items():
        im = images[src].rotate(deg, resample=Image.BICUBIC, expand=True)
        images[name] = im.crop(im.getbbox())
    frames: dict[str, dict] = {}
    hip = 0.0
    for name, im in images.items():
        kind = spec[ROTATED[name][0] if name in ROTATED else name][2]
        bx, by = bf.belt_x(im)
        if name == 'lying' or name.startswith('tuck'):
            bx = im.width / 2
        if name == 'idle1':
            hip = round(im.height - by, 1)
        im.save(out / f'{name}.png')
        frames[name] = {'image': name, 'size': [im.width, im.height], 'anchor': [round(bx, 1), round(im.height if kind == 'ground' else by, 1)], 'air': kind == 'air'}
        if name in WEAPON_DIR:
            gx, gy = bf.grip_point(im, by)
            frames[name]['grip'] = [round(gx, 1), round(gy, 1), WEAPON_DIR[name]]
    walk = [f for f in (f'walk{i}' for i in range(1, 9)) if f in frames]
    run = [f for f in (f'run{i}' for i in range(1, 9)) if f in frames]
    if FIGHTER in head_check.BALD:
        print('head match: skipped (bald fighter): check head sizes by eye with --preview')
    else:
        fixed: dict[str, float] = {}
        for _ in range(4):  # resizing shifts the measure a little, so repeat until nothing is left to correct
            step = match_heads(out, frames, 'idle1', HAIR, [c for c in (walk, run) if c])
            if not step:
                break
            fixed.update(step)
        print('head size matched:', {k: round(v, 3) for k, v in fixed.items()})
    for cyc in (walk, run):
        if cyc:
            stabilise(out, frames, cyc, False)
    poses = poses_for(frames)
    stand = frames['idle1']['size'][1]
    data = {'id': FIGHTER, 'scale': round(90 / stand, 5), 'hip': hip, 'frames': frames, 'poses': poses, 'todo': [p for p in TODO if p in poses]}
    (out_dir / f'{FIGHTER}.json' if out_dir else DATA).write_text(json.dumps(data, indent=1) + '\n')
    print(f'{len(frames)} frames, {len(poses)} poses, idle {stand}px tall -> scale {data["scale"]}')
    if '--preview' in sys.argv:
        import build_tide_frames as bt
        bt.OUT = out
        bt.preview(frames, Path(sys.argv[sys.argv.index('--preview') + 1]))


if __name__ == '__main__':
    main()
