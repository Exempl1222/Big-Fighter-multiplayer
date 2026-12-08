"""Build Pyra's sprite frames from the Gemini sheets (assets/vendor/gemini-pyra/): python3 tools/build_frames_pyra.py

Offline tool (Pillow + numpy). Like build_frames.py (Kael) but Pyra floats: every frame that is not on the floor is padded
below with transparent pixels so the anchor (the ground line) sits HOVER frame px under her lowest pixel, and the game's
shadow stays on the floor. Sheets were drawn at different sizes, so each gets a scale that brings her head to one size
(guard height 350 frame px = 88 game px, like Kael). Writes assets/characters/pyra/frames/*.png and data/frames/pyra.json.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pyra_slice import slice_sheet  # noqa: E402
from cycle_fix import match_heads, stabilise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'characters' / 'pyra' / 'frames'
HOVER = 40.0  # frame px (10 game px) between her lowest pixel and the floor; the shadow stays down there

# sheet -> scale to the common frame size (measured by head size on a contact sheet of every sheet's upright figure)
SCALE = {'sheet-a-idle': 0.481, 'sheet-a-slow': 0.54, 'sheet-a-fast': 0.50, 'sheet-b': 1.151, 'sheet-c': 1.35, 'sheet-d-shield': 0.494}

# frame -> (sheet, figure number in slice order, kind): float = hovers HOVER above the floor, floor = lowest pixel on the
# floor (hurt, lying), air = anchored at the hips and hung at the rig's height (jump, tumble)
F = 'float'
FRAMES: dict[str, tuple[str, int, str]] = {
    **{f'idle{i}': ('sheet-a-idle', i, F) for i in range(1, 5)},
    **{f'glide{i}': ('sheet-a-slow', i, F) for i in range(1, 9)},
    **{f'fast{i}': ('sheet-a-fast', i, F) for i in range(1, 7)},
    'hurt': ('sheet-b', 4, 'floor'), 'fallback': ('sheet-b', 5, 'air'), 'lying': ('sheet-b', 6, 'floor'), 'crouch': ('sheet-b', 7, F),
    'overhead': ('sheet-b', 8, F), 'jumprise': ('sheet-b', 9, 'air'), 'jumpapex': ('sheet-b', 10, 'air'), 'jumpfall': ('sheet-b', 11, 'air'),
    'getup1': ('sheet-b', 12, 'floor'), 'getup2': ('sheet-b', 13, 'air'), 'getup3': ('sheet-b', 14, F),
    **{f'tuck{i}': ('sheet-b', 14 + i, 'air') for i in range(1, 6)},
    **{n: ('sheet-c', i, F) for i, n in enumerate(
        ['orbhold', 'windpalm', 'grabreach', 'pushgather', 'pushpalms', 'throwrelease', 'cast', 'castup', 'powerflex', 'powerburst',
         'palmdown', 'groundraise', 'kneel', 'flamelash', 'flamesweep', 'dive', 'dash', 'lunge', 'slashwide', 'handstohead', 'spreadarms'], 1)},
    'shieldraise': ('sheet-d-shield', 1, F), 'shieldhold': ('sheet-d-shield', 2, F), 'shieldimpact': ('sheet-d-shield', 3, F),
}

# direction a held weapon points per frame (degrees, 0 = forward, 90 = up); frames not listed are drawn without the weapon
WEAPON_DIR = {
    **{f'idle{i}': 50 for i in range(1, 5)}, **{f'glide{i}': 30 for i in range(1, 9)}, **{f'fast{i}': 5 for i in range(1, 7)},
    'orbhold': 70, 'windpalm': 0, 'grabreach': 0, 'pushgather': 20, 'pushpalms': 0, 'throwrelease': 0, 'cast': 10, 'castup': 80,
    'powerburst': 70, 'groundraise': 80, 'kneel': 10, 'flamelash': 0, 'dash': 0, 'lunge': 0, 'dive': 0, 'spreadarms': 0, 'crouch': 20,
}

WALK = [f'glide{i}' for i in range(1, 9)]
RUN = [f'fast{i}' for i in range(3, 7)]
IDLE = [f'idle{i}' for i in range(1, 5)]

POSES: dict[str, dict] = {
    'idle': {'frame': 'idle1', 'cycle': {'frames': IDLE, 'ticks': 7, 'bob': 0}},
    **{p: {'frame': 'glide1', 'cycle': {'frames': WALK, 'ticks': 4, 'bob': 0}} for p in ('walk1', 'walk2')},
    **{p: {'frame': 'fast3', 'cycle': {'frames': RUN, 'ticks': 3, 'bob': 0}} for p in ('run1', 'run2')},
    'jump': {'frame': 'jumpapex'},
    # pseudo poses the client picks (spritePose in pose.ts): jump by vertical speed, the wake-up rise, the shield flaring when a hit is blocked
    'jump:rise': {'frame': 'jumprise'}, 'jump:fall': {'frame': 'jumpfall'},
    'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
    'defend:hit': {'frame': 'shieldimpact'},
    # the shield rises, then holds for as long as she blocks
    'defend': {'frame': 'shieldraise', 'cycle': {'frames': ['shieldraise', 'shieldraise', 'shieldhold'], 'ticks': 3, 'bob': 0, 'once': True}},
    'hurt': {'frame': 'hurt'}, 'fallBack': {'frame': 'fallback'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
    'holdOverhead': {'frame': 'overhead'}, 'throwRelease': {'frame': 'throwrelease'},
    'recoverHigh': {'frame': 'idle1'}, 'recoverLow': {'frame': 'idle1'}, 'recoverRaise': {'frame': 'idle1'},
    'orbHold': {'frame': 'orbhold'}, 'windPalm': {'frame': 'windpalm'}, 'grabReach': {'frame': 'grabreach'},
    'pushGather': {'frame': 'pushgather'}, 'pushPalms': {'frame': 'pushpalms'}, 'cast': {'frame': 'cast'}, 'castUp': {'frame': 'castup'},
    'powerFlex': {'frame': 'powerflex'}, 'powerBurst': {'frame': 'powerburst'}, 'palmDown': {'frame': 'palmdown'},
    'groundRaise': {'frame': 'groundraise'}, 'kneel': {'frame': 'kneel'}, 'flameLash': {'frame': 'flamelash'}, 'flameSweep': {'frame': 'flamesweep'},
    'dive': {'frame': 'dive'}, 'dash': {'frame': 'fast1'}, 'lunge': {'frame': 'lunge'}, 'slashWide': {'frame': 'slashwide'},
    'handsToHead': {'frame': 'handstohead'}, 'spreadArms': {'frame': 'spreadarms'},
    # poses only the generic item moves use (a held weapon, potion, scroll)
    'punchWind': {'frame': 'orbhold'}, 'punchHit': {'frame': 'windpalm'},
    # the tumble: five drawn tucks, resting on the floor
    **{f'roll{k}': {'frame': f'tuck{n}', 'rotate': 0} for k, n in zip('ABCDE', range(1, 6))},
}


def body_anchor(im: Image.Image, whole: bool, shield: bool) -> tuple[float, float]:
    """Hips: centre of mass of the opaque pixels in the torso band (45 to 70 percent down), or of the whole figure for a tumble."""
    a = np.asarray(im.getchannel('A')) > 200
    h, w = a.shape
    if shield:
        a[:, int(w * 0.62):] = False  # the shield and outstretched hands are on the right
    if not whole:
        a[: int(h * 0.45)] = False
        a[int(h * 0.70):] = False
    ys, xs = np.nonzero(a)
    return float(xs.mean()), float(ys.mean())


def grip_point(im: Image.Image, belt_y: float) -> tuple[float, float]:
    """The leading hand: the right-most opaque pixel above the belt, pulled in to the palm."""
    a = np.asarray(im.getchannel('A')) > 200
    a[int(belt_y):] = False
    ys, xs = np.nonzero(a)
    xmax = xs.max()
    sel = xs > xmax - 20
    return float(xs[sel].max() - 12), float(np.median(ys[sel]))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()
    cache: dict[str, list] = {}
    frames: dict[str, dict] = {}
    hip = 0.0
    for name, (sheet, n, kind) in FRAMES.items():
        if sheet not in cache:
            cache[sheet] = slice_sheet(sheet)
        fig = cache[sheet][n - 1]
        k = SCALE[sheet]
        im = fig.img.resize((max(1, round(fig.img.width * k)), max(1, round(fig.img.height * k))), Image.LANCZOS)
        bx, by = body_anchor(im, name.startswith('tuck'), sheet == 'sheet-d-shield')
        pad = 0
        if kind == F:
            pad = max(0, round(HOVER - max(fig.gap, 0) * k))  # her lowest pixel ends up HOVER above the anchor
        if pad:
            canvas = Image.new('RGBA', (im.width, im.height + pad), (0, 0, 0, 0))
            canvas.paste(im, (0, 0))
            im = canvas
        if kind == 'air':
            anchor = [round(bx, 1), round(by, 1)]
        else:
            anchor = [round(bx, 1), float(im.height)]
        if name == 'idle1':
            hip = round(im.height - by, 1)
        im.save(OUT / f'{name}.png')
        frames[name] = {'image': name, 'size': [im.width, im.height], 'anchor': anchor, 'air': kind == 'air'}
        if name in WEAPON_DIR:
            gx, gy = grip_point(im, by)
            frames[name]['grip'] = [round(gx, 1), round(gy, 1), WEAPON_DIR[name]]
    fixed: dict[str, float] = {}
    for _ in range(4):  # resizing shifts the measure a little, so repeat until nothing is left to correct
        step = match_heads(OUT, frames, 'idle1', 95, [WALK, RUN, IDLE])
        if not step:
            break
        fixed.update(step)
    print('head size matched:', fixed)
    stabilise(OUT, frames, WALK, False)
    stabilise(OUT, frames, RUN, False)
    stabilise(OUT, frames, IDLE, False)
    poses: dict[str, dict] = {}
    for pose, spec in POSES.items():
        entry = dict(spec)
        if 'rotate' in spec:
            fr = frames[spec['frame']]
            im = Image.open(OUT / f"{fr['image']}.png")
            ax, ay = fr['anchor']
            bottom = np.nonzero(np.asarray(im.getchannel('A')) > 40)[0].max()
            entry['lift'] = round(float(bottom) - ay, 1)  # how far the lowest pixel hangs below the hip anchor; resting it on the floor
        poses[pose] = entry
    stand = frames['idle1']['size'][1]
    data = {'id': 'pyra', 'scale': round(88 / (stand - HOVER), 5), 'hip': hip, 'frames': frames, 'poses': poses, 'todo': []}
    (ROOT / 'data' / 'frames' / 'pyra.json').write_text(json.dumps(data, indent=1) + '\n')
    print(f'{len(frames)} frames, {len(poses)} poses; idle {stand}px incl. hover -> scale {data["scale"]}, hip {hip}')


if __name__ == '__main__':
    main()
