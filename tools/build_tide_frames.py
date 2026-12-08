"""Build Tide's sprite frames from the Gemini pose sheets (assets/vendor/gemini-tide/).

Offline tool (needs Pillow + numpy):  python3 tools/build_tide_frames.py [--preview out.png]

Same pipeline as tools/build_frames.py (Kael): each sheet is keyed and sliced into figures, resized by its sheet scale so every
sheet lands on one common scale (idle = 360 frame px tall = 90 game px, so scale 0.25), trimmed and written to
assets/characters/tide/frames/<frame>.png; data/frames/tide.json maps every rig pose Tide's moves use to a frame plus an anchor.
Poses with a known gap are listed under "todo". Sheets (Gemini image numbers):
  1 locomotion (idle, jump x3, walk x6, run x8)   3, 4, 5 attacks and specials   7 get-up roll   8 reactions, carry and the tideKick / wallRaise redraws
The first sheet 2 (outfit drift) and sheet 6 (old palmDown / kickHit) were dropped from the vendor folder: superseded or unused.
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
GROUND = set(range(1, 9))  # every sheet has a black ground line under each row

# sheet -> scale that brings it to the common scale (measured from an upright figure on each sheet; tune against --preview)
SHEET_SCALE = {1: 1.06, 3: 0.70, 4: 0.36, 5: 0.75, 7: 0.69, 8: 0.90}

# frame name -> (sheet, figure number in slice order, 'ground' | 'air'); sheet 2 is numbered left to right
FRAMES: dict[str, tuple[int, int, str]] = {
    'idle': (1, 1, 'ground'), 'jumpRise': (1, 2, 'air'), 'jumpApex': (1, 3, 'air'), 'jumpFall': (1, 4, 'air'),
    **{f'walk{i}': (1, 4 + i, 'ground') for i in range(1, 7)},
    **{f'run{i}': (1, 10 + i, 'ground') for i in range(1, 9)},
    'punchWind': (3, 1, 'ground'), 'waveSweep': (3, 2, 'ground'),
    'recoverHigh': (3, 4, 'ground'), 'recoverLow': (3, 5, 'ground'),
    'dash': (3, 6, 'ground'), 'lunge': (3, 7, 'ground'), 'sweepKick': (3, 8, 'ground'),
    'ribbonPush': (4, 1, 'ground'),
    'grabReach': (5, 1, 'ground'), 'palmPull': (5, 2, 'ground'), 'pushGather': (5, 3, 'ground'), 'pushPalms': (5, 4, 'ground'),
    'kneel': (5, 5, 'ground'), 'groundRaise': (5, 6, 'ground'), 'castUp': (5, 7, 'ground'), 'recoverRaise': (5, 8, 'ground'),
    # sheet 8, the re-roll (outfit lock): row 1 left to right, then the two redraws on row 2
    'defend': (8, 1, 'ground'), 'hurt': (8, 2, 'ground'), 'fallBack': (8, 3, 'air'), 'lying': (8, 4, 'ground'),
    'crouch': (8, 5, 'ground'), 'holdOverhead': (8, 6, 'ground'), 'throwRelease': (8, 7, 'ground'),
    'tideKick': (8, 8, 'ground'), 'wallRaise': (8, 9, 'ground'),
    # the get-up roll, drawn already tumbling (sits on the ground line)
    **{f'roll{k}': (7, i, 'ground') for i, k in enumerate('ABCDE', 1)},
}
ROLL = {f'roll{k}' for k in 'ABCDE'}
TODO = {  # pose -> reason, listed in data/frames/tide.json
    'jump': 'jump rise/fall frames need a client hook (vertical speed); apex shown',
    'tideKick': 'fists drawn, prompt asked for open palms: optional redraw',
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


def row_order(figs: list) -> list:
    """Sheet 8: the lying figure sits lower than the rest of row 1, so slice order mixes the rows; sort row 1 by x, then row 2 by x."""
    split = max(f[1][3] for f in figs) * 0.55  # row 2 figures' tops are below this line; row 1 feet end above it
    row1 = sorted((f for f in figs if f[1][1] < split), key=lambda f: f[1][0])
    row2 = sorted((f for f in figs if f[1][1] >= split), key=lambda f: f[1][0])
    return row1 + row2


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    cache: dict[int, list] = {}
    frames: dict[str, dict] = {}
    hip = 0.0
    for name, (sheet, n, kind) in FRAMES.items():
        if sheet not in cache:
            figs = bf.figures(sheet, SRC, GROUND, {})
            cache[sheet] = row_order(figs) if sheet == 8 else figs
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
