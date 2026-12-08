"""Build Tide's sprite frames from the Gemini pose sheets (assets/vendor/gemini-tide/).

Offline tool (needs Pillow + numpy):  python3 tools/build_tide_frames.py [--preview out.png]

Same pipeline as tools/build_frames.py (Kael): each sheet is keyed and sliced into figures, resized by its sheet scale so every
sheet lands on one common scale (idle = 360 frame px tall = 90 game px, so scale 0.25), trimmed and written to
assets/characters/tide/frames/<frame>.png; data/frames/tide.json maps every rig pose Tide's moves use to a frame plus an anchor.
Poses still waiting on a re-roll borrow a frame and are listed under "todo". Sheets (Gemini image numbers):
  1 locomotion (idle, jump x3, walk x6, run x8)   3, 4, 5 attacks and specials   7 get-up roll   2 reactions (re-roll pending)
Sheet 6 (old palmDown / kickHit) is kept in the vendor folder but unused: no Tide move uses those poses any more.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_frames as bf  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'vendor' / 'gemini-tide'
OUT = ROOT / 'assets' / 'characters' / 'tide' / 'frames'
STAND_PX = 360.0  # idle height in frame px; Tide is 90 game px tall -> scale 0.25
GROUND = set(range(1, 8))  # every sheet has a black ground line under each row

# sheet -> scale that brings it to the common scale (measured from an upright figure on each sheet; tune against --preview)
SHEET_SCALE = {1: 1.06, 2: 0.95, 3: 0.70, 4: 0.36, 5: 0.75, 7: 0.69}

# frame name -> (sheet, figure number in slice order, 'ground' | 'air'); sheet 2 is numbered left to right
FRAMES: dict[str, tuple[int, int, str]] = {
    'idle': (1, 1, 'ground'), 'jumpRise': (1, 2, 'air'), 'jumpApex': (1, 3, 'air'), 'jumpFall': (1, 4, 'air'),
    **{f'walk{i}': (1, 4 + i, 'ground') for i in range(1, 7)},
    **{f'run{i}': (1, 10 + i, 'ground') for i in range(1, 9)},
    'punchWind': (3, 1, 'ground'), 'waveSweep': (3, 2, 'ground'), 'tideKick': (3, 3, 'ground'),
    'recoverHigh': (3, 4, 'ground'), 'recoverLow': (3, 5, 'ground'),
    'dash': (3, 6, 'ground'), 'lunge': (3, 7, 'ground'), 'sweepKick': (3, 8, 'ground'),
    'ribbonPush': (4, 1, 'ground'), 'wallRaise': (4, 2, 'ground'),
    'grabReach': (5, 1, 'ground'), 'palmPull': (5, 2, 'ground'), 'pushGather': (5, 3, 'ground'), 'pushPalms': (5, 4, 'ground'),
    'kneel': (5, 5, 'ground'), 'groundRaise': (5, 6, 'ground'), 'castUp': (5, 7, 'ground'), 'recoverRaise': (5, 8, 'ground'),
    # sheet 2 (re-roll pending: outfit drifted from the other sheets)
    'defend': (2, 1, 'ground'), 'hurt': (2, 2, 'ground'), 'fallBack': (2, 3, 'air'), 'lying': (2, 4, 'ground'),
    'crouch': (2, 5, 'ground'), 'holdOverhead': (2, 6, 'ground'), 'throwRelease': (2, 7, 'ground'),
    # the get-up roll, drawn already tumbling (sits on the ground line)
    **{f'roll{k}': (7, i, 'ground') for i, k in enumerate('ABCDE', 1)},
}
ROLL = {f'roll{k}' for k in 'ABCDE'}
TODO = {  # pose -> reason, listed in data/frames/tide.json
    'defend': 'sheet 2 re-roll (outfit)', 'hurt': 'sheet 2 re-roll (outfit)', 'fallBack': 'sheet 2 re-roll (outfit)',
    'lying': 'sheet 2 re-roll (outfit)', 'crouch': 'sheet 2 re-roll (outfit)', 'holdOverhead': 'sheet 2 re-roll (outfit)',
    'throwRelease': 'sheet 2 re-roll (outfit)', 'tideKick': 'redraw: open palms, waist-height foot', 'wallRaise': 'redraw: palms lifted',
    'jump': 'jump rise/fall frames need a client hook (vertical speed); apex shown',
}
WALK = [f'walk{i}' for i in range(1, 7)]
RUN = [f'run{i}' for i in range(1, 9)]
# direction a held weapon points in each frame (degrees, 0 = forward, 90 = up); frames not listed draw the rig when armed
WEAPON_DIR = {
    'idle': 65, 'punchWind': 70, 'jumpApex': 40, 'crouch': 45, 'waveSweep': 0, 'tideKick': 40, 'ribbonPush': 0, 'pushPalms': 0,
    'grabReach': 10, 'lunge': 10, 'dash': 10, 'castUp': 80, 'recoverHigh': 40, 'recoverLow': 40, 'recoverRaise': 60, 'palmPull': 50,
    'pushGather': 30, 'kneel': 20, 'groundRaise': 85,
    **{f: 60 for f in WALK}, **{f: 35 for f in RUN},
}
# rig pose -> frame. Every pose Tide's moves use must be here (client/test/frames.test.ts checks it)
POSES: dict[str, dict] = {
    'idle': {'frame': 'idle'},
    **{p: {'frame': 'walk1', 'cycle': {'frames': WALK, 'ticks': 4, 'bob': 1.2}} for p in ('walk1', 'walk2')},
    **{p: {'frame': 'run1', 'cycle': {'frames': RUN, 'ticks': 3, 'bob': 2.0}} for p in ('run1', 'run2')},
    'jump': {'frame': 'jumpApex', 'air': True},
    **{p: {'frame': p} for p in (
        'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'throwRelease', 'punchWind', 'waveSweep', 'tideKick',
        'ribbonPush', 'recoverHigh', 'recoverLow', 'recoverRaise', 'dash', 'lunge', 'sweepKick', 'grabReach', 'palmPull',
        'pushGather', 'pushPalms', 'kneel', 'groundRaise', 'castUp', 'wallRaise')},
    # poses only the generic item moves use (a held sword, spear, boomerang, potion, scroll) borrow the nearest frame
    'slashWide': {'frame': 'waveSweep'}, 'handsToHead': {'frame': 'idle'}, 'spreadArms': {'frame': 'idle'}, 'dive': {'frame': 'lunge'},
    **{p: {'frame': p} for p in sorted(ROLL)},
}
for p in ('fallBack',):
    POSES[p]['air'] = True


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    cache: dict[int, list] = {}
    frames: dict[str, dict] = {}
    hip = 0.0
    for name, (sheet, n, kind) in FRAMES.items():
        if sheet not in cache:
            figs = bf.figures(sheet, SRC, GROUND, {})
            cache[sheet] = sorted(figs, key=lambda f: f[1][0]) if sheet == 2 else figs
        im, _ = cache[sheet][n - 1]
        k = SHEET_SCALE[sheet]
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        bx, by = bf.belt_x(im)
        if name == 'lying' or name in ROLL:
            bx = im.width / 2
        if name == 'idle':
            hip = round(im.height - by, 1)
        anchor = [round(bx, 1), round(im.height, 1) if kind == 'ground' else round(by, 1)]
        im.save(OUT / f'{name}.png')
        frames[name] = {'image': name, 'size': [im.width, im.height], 'anchor': anchor, 'air': kind == 'air'}
        if name in WEAPON_DIR:
            gx, gy = bf.grip_point(im, by)
            frames[name]['grip'] = [round(gx, 1), round(gy, 1), WEAPON_DIR[name]]
    poses, todo = {}, []
    for pose, spec in POSES.items():
        entry = {'frame': spec['frame']}
        for key in ('cycle', 'air'):
            if key in spec:
                entry[key] = spec[key]
        poses[pose] = entry
        if pose in TODO:
            todo.append(pose)
    stand = frames['idle']['size'][1]
    data = {'id': 'tide', 'scale': round(90 / stand, 5), 'hip': hip, 'frames': frames, 'poses': poses, 'todo': todo}
    (ROOT / 'data' / 'frames' / 'tide.json').write_text(json.dumps(data, indent=1) + '\n')
    print(f'{len(frames)} frames, {len(poses)} poses, idle {stand}px tall -> scale {data["scale"]}; todo: {", ".join(todo)}')
    if '--preview' in sys.argv:
        preview(frames, Path(sys.argv[sys.argv.index('--preview') + 1]))


def preview(frames: dict, out: Path, cols: int = 10) -> None:
    """A contact sheet: every frame on one ground line per row at the common scale, to check sizes against each other."""
    cell_w, cell_h = 330, 470
    names = list(frames)
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * cell_w, rows * cell_h), (40, 44, 60, 255))
    from PIL import ImageDraw
    d = ImageDraw.Draw(sheet)
    for i, name in enumerate(names):
        im = Image.open(OUT / f'{name}.png')
        r, c = divmod(i, cols)
        ground = r * cell_h + cell_h - 40
        x = c * cell_w + cell_w // 2
        ax, ay = frames[name]['anchor']
        y = ground - (im.height - ay) if not frames[name]['air'] else ground - 120
        sheet.alpha_composite(im, (int(x - ax), int(ground - ay if not frames[name]['air'] else y - ay)))
        d.line([(c * cell_w, ground), ((c + 1) * cell_w, ground)], fill=(255, 255, 0, 255))
        d.line([(c * cell_w, ground - 360), ((c + 1) * cell_w, ground - 360)], fill=(120, 120, 120, 255))
        d.text((c * cell_w + 6, r * cell_h + 4), name, fill=(255, 255, 255, 255))
    sheet.convert('RGB').save(out)


if __name__ == '__main__':
    main()
