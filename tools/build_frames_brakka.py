"""Build Brakka's sprite frames from the Gemini sheets (assets/vendor/gemini-brakka/), brief: docs/art/prompts/BRAKKA.md.

Offline tool (needs Pillow + numpy):  python3 tools/build_frames_brakka.py [--preview out.png]

Same pipeline as tools/build_tide_frames.py: each sheet is keyed and sliced (tools/pyra_slice.py), resized by its sheet scale onto one
common scale (idle = 360 frame px tall = 90 game px; rigScale makes him bigger in game), trimmed, and written to
assets/characters/brakka/frames/<frame>.png; data/frames/brakka.json maps every pose Brakka can be drawn in to a frame, so the rig
(stick figure) is never drawn for him: his own moves, the 13 Sheet G signature poses, and the generic item poses (moves.ts).
Sheets: a locomotion, b reactions/jump/get-up, c attacks (first pass), patch-1 roll + redrawn moves, patch-2 item poses, patch-3 block,
g signature. Dropped (superseded): the first item and block sheets and the first patch-2 (bottle drawn, spreadArms front-on).
Brakka is bald, so tools/head_check.py (it measures the hair) cannot match his heads: each sheet is scaled as a whole (Gemini draws one
sheet at one size) and the sizes are checked by eye with --preview, head heights side by side. pack_check lists it as an eye check.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_frames as bf  # noqa: E402  (belt_x)
import pyra_slice  # noqa: E402
from cycle_fix import stabilise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'vendor' / 'gemini-brakka'
pyra_slice.VENDOR = SRC
OUT = ROOT / 'assets' / 'characters' / 'brakka' / 'frames'

# sheet -> (file, scale onto the common scale, slice options). Scales from standing heights (a: idle 310 sheet px -> 360), checked with --preview;
# tuned by eye (heads side by side in --preview).
SHEETS = {
    'a': ('sheet-a-locomotion', 1.16, {}),
    'b': ('sheet-b-reactions', 1.21, {}),
    'c': ('sheet-c-attacks', 1.23, {}),
    'p1': ('patch-1-moves', 0.81, {}),
    'p2': ('patch-2-items', 0.63, {}),
    'p3': ('patch-3-block', 0.37, {'toes': True}),
    'g': ('sheet-g-signature', 1.17, {'line_frac': 0.12, 'toes': True}),
    'rl': ('rig-locomotion', 0.82, {}),  # walk and run cut from patch-locomotion-plated figure 1 and animated (tools/rig_locomotion.py)
}

# frame name -> (sheet, figure number in slice order: rows top to bottom, left to right, 'ground' | 'air')
FRAMES: dict[str, tuple[str, int, str]] = {
    'idle': ('a', 1, 'ground'),
    # walk and run: one drawn figure cut into parts and animated (tools/rig_locomotion.py), so the halves mirror and the style holds
    **{f'walk{i}': ('rl', i, 'ground') for i in range(1, 7)},
    **{f'run{i}': ('rl', 6 + i, 'ground') for i in range(1, 9)},
    'defend': ('b', 2, 'ground'), 'hurt': ('b', 3, 'ground'), 'fallBack': ('b', 4, 'air'), 'lying': ('b', 5, 'ground'),
    'crouch': ('b', 6, 'ground'), 'holdOverhead': ('b', 7, 'ground'),
    'jumpRise': ('b', 8, 'air'), 'jumpApex': ('b', 9, 'air'), 'jumpFall': ('b', 10, 'air'),
    'getup1': ('b', 11, 'ground'), 'getup2': ('b', 12, 'ground'), 'getup3': ('b', 13, 'ground'),
    'throwRelease': ('c', 1, 'ground'), 'punchWind': ('c', 2, 'ground'), 'punchHit': ('c', 5, 'ground'), 'slam': ('c', 6, 'ground'),
    'lunge': ('c', 9, 'ground'), 'stomp': ('c', 10, 'ground'), 'recoverRaise': ('c', 12, 'ground'),
    'suplexArch': ('c', 15, 'ground'), 'shoulderLean': ('c', 16, 'ground'),
    # patch 1: the roll (tuck1 and tuck5 are made by rotation below) and the redrawn moves
    'tuck2': ('p1', 2, 'ground'), 'tuck3': ('p1', 3, 'ground'), 'tuck4': ('p1', 4, 'ground'),
    'recoverHigh': ('p1', 6, 'ground'), 'dash': ('p1', 7, 'ground'), 'headLunge': ('p1', 8, 'ground'),
    'stompDown': ('p1', 9, 'ground'), 'recoverLow': ('p1', 10, 'ground'),
    'slashWide': ('p2', 1, 'ground'), 'dive': ('p2', 2, 'ground'), 'handsToHead': ('p2', 3, 'ground'), 'spreadArms': ('p2', 4, 'ground'),
    'blockRaise': ('p3', 1, 'ground'), 'blockHold': ('p3', 2, 'ground'), 'blockImpact': ('p3', 3, 'ground'),
    **{name: ('g', i, 'air' if name == 'brakkaBodyDrop' else 'ground') for i, name in enumerate((
        'brakkaShoveWind', 'brakkaPalmShove', 'brakkaHammerHook', 'brakkaDoubleHammer', 'brakkaEarthSlam',
        'brakkaRamCharge', 'brakkaBodyDrop', 'brakkaQuakeRaise', 'brakkaBoulderHeft', 'brakkaBoulderHurl',
        'brakkaSeismicUpper', 'brakkaStoneBrace', 'brakkaBearGrab'), 1)},
}
# Gemini's first and last roll figures were a squat and a copy of the fourth; the clockwise tumble is finished by turning the good ones
# (PIL rotates anticlockwise for a positive angle): tuck1 = tuck2 a step earlier, tuck5 = tuck4 a step later.
ROTATED = {'tuck1': ('tuck2', 60), 'tuck5': ('tuck4', -60)}
ROLL = {f'tuck{i}' for i in range(1, 6)}
WALK = [f'walk{i}' for i in range(1, 7)]
RUN = [f'run{i}' for i in range(1, 9)]
TODO = {'spreadArms': 'drawn facing the camera (two re-rolls); accepted'}
SIG = [n for n in FRAMES if n.startswith('brakka')]

# direction a picked-up weapon points from the leading fist (degrees, 0 = forward, 90 = up). A frame without one draws the sprite
# without the weapon (RigView.drawSprite), never the rig. Two-handed, hands-hidden and tumble frames have none.
WEAPON_DIR = {
    'idle': 65, 'punchWind': 70, 'punchHit': 0, 'lunge': 10, 'dash': 10, 'dive': 0, 'crouch': 45, 'recoverHigh': 40, 'recoverLow': 40,
    'recoverRaise': 60, 'stomp': 40, 'stompDown': 30, 'shoulderLean': 20, 'jumpRise': 40, 'jumpApex': 40, 'jumpFall': 40,
    'brakkaShoveWind': 30, 'brakkaPalmShove': 0, 'brakkaHammerHook': 60, 'brakkaDoubleHammer': 90, 'brakkaEarthSlam': -60,
    'brakkaRamCharge': 10, 'brakkaBodyDrop': 0, 'brakkaSeismicUpper': 90,
    **{f: 60 for f in WALK}, **{f: 35 for f in RUN},
}
# rig pose (or pseudo pose, see spritePose in client/src/render/pose.ts) -> frame
POSES: dict[str, dict] = {
    'idle': {'frame': 'idle'},
    **{p: {'frame': 'walk1', 'cycle': {'frames': WALK, 'ticks': 5, 'bob': 0, 'step': 13.6}} for p in ('walk1', 'walk2')},
    **{p: {'frame': 'run1', 'cycle': {'frames': RUN, 'ticks': 2, 'bob': 0, 'step': 15.0}} for p in ('run1', 'run2')},
    'jump': {'frame': 'jumpApex', 'air': True}, 'jump:rise': {'frame': 'jumpRise', 'air': True}, 'jump:fall': {'frame': 'jumpFall', 'air': True},
    'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
    'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
    'defend:hit': {'frame': 'blockImpact'},
    'fallBack': {'frame': 'fallBack', 'air': True},
    **{p: {'frame': p} for p in (
        'hurt', 'lying', 'crouch', 'holdOverhead', 'throwRelease', 'punchWind', 'punchHit', 'slam', 'lunge', 'stomp', 'recoverRaise',
        'suplexArch', 'shoulderLean', 'recoverHigh', 'dash', 'headLunge', 'stompDown', 'recoverLow',
        'slashWide', 'dive', 'handsToHead', 'spreadArms', *SIG)},
    'brakkaBodyDrop': {'frame': 'brakkaBodyDrop', 'air': True},
    **{f'roll{k}': {'frame': f'tuck{i}'} for i, k in enumerate('ABCDE', 1)},
}
# the sheet-B "defend" figure is a spare guard; the block sheet draws the block
UNUSED = {'defend'}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()
    cache: dict[str, list] = {}
    frames: dict[str, dict] = {}
    images: dict[str, Image.Image] = {}
    for name, (sheet, n, kind) in FRAMES.items():
        if name in UNUSED:
            continue
        file, k, opts = SHEETS[sheet]
        if sheet not in cache:
            cache[sheet] = pyra_slice.slice_sheet(file, **opts)
        im = cache[sheet][n - 1].img
        images[name] = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    for name, (src, deg) in ROTATED.items():
        im = images[src].rotate(deg, resample=Image.BICUBIC, expand=True)
        images[name] = im.crop(im.getbbox())
    hip = 0.0
    for name, im in images.items():
        kind = FRAMES[ROTATED[name][0] if name in ROTATED else name][2]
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
    stabilise(OUT, frames, WALK, False)
    stabilise(OUT, frames, RUN, False)
    poses = {p: dict(s) for p, s in POSES.items()}
    stand = frames['idle']['size'][1]
    data = {'id': 'brakka', 'scale': round(90 / stand, 5), 'hip': hip, 'frames': frames, 'poses': poses, 'todo': [p for p in TODO if p in poses]}
    (ROOT / 'data' / 'frames' / 'brakka.json').write_text(json.dumps(data, indent=1) + '\n')
    print(f'{len(frames)} frames, {len(poses)} poses, idle {stand}px tall -> scale {data["scale"]}')
    if '--preview' in sys.argv:
        import build_tide_frames as bt
        bt.OUT = OUT
        bt.preview(frames, Path(sys.argv[sys.argv.index('--preview') + 1]))


if __name__ == '__main__':
    main()
