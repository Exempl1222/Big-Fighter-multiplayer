"""Build Kael's sprite frames from the Gemini pose sheets (assets/vendor/gemini-kael/).

Offline tool (needs Pillow + numpy):  python3 tools/build_frames.py

Each sheet is sliced with tools/slice_sheet.py's keying and blob finder; a figure is resized by its sheet's scale so
every sheet lands on one common scale (the guard stance is 350 px tall, 4x the 88 px game height), trimmed, and written
to assets/characters/kael/frames/<frame>.png. data/frames/kael.json maps each rig pose name to a frame plus an anchor:
the point that sits on the fighter's feet (ground poses) or hips (air poses, placed at the rig's rootY).
Poses with no art yet reuse the nearest frame and are listed under "todo" so the gap stays visible.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from slice_sheet import components, key_image  # noqa: E402
from cycle_fix import match_heads, stabilise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SHEETS = ROOT / 'assets' / 'vendor' / 'gemini-kael'
OUT = ROOT / 'assets' / 'characters' / 'kael' / 'frames'
STAND_PX = 350.0  # guard-stance height in frame px; game height 88 -> scale 88/350

# sheet -> scale that brings it to the common scale (sheets 2, 3, 7 were drawn about 1.5x larger than sheet 6)
# measured by equalising the hair blob's size (head size) across sheets, sheet 6 = 0.68 as the reference
SHEET_SCALE = {2: 0.367, 3: 0.399, 6: 0.68, 7: 0.395, 8: 0.593, 9: 1.55}
# sheets drawn with a black ground line under the figures (it would join them into one blob, so it is cut off)
GROUND_LINE = {8, 9}
# sheets whose figures overlap by scarf or hand need a tighter merge distance (px)
GAP = {8: 0, 9: 0}

# frame name -> (sheet, figure number in slice order, 'ground' | 'air')
FRAMES: dict[str, tuple[int, int, str]] = {
    'guard': (6, 1, 'ground'), 'jump': (6, 6, 'air'),
    'fists': (6, 7, 'ground'), 'crouch': (6, 8, 'ground'),
    'sweep': (2, 1, 'ground'), 'knee': (2, 2, 'air'), 'highkick': (2, 3, 'air'), 'palms': (2, 4, 'ground'),
    'sidekick': (3, 1, 'ground'), 'uppercut': (3, 2, 'ground'), 'arms': (3, 3, 'ground'), 'raise': (3, 4, 'ground'),
    'wind': (8, 1, 'ground'), 'jab': (8, 2, 'ground'), 'palm': (8, 3, 'ground'), 'reach': (8, 5, 'ground'),
    # sheet 9: a low tuck roll, the 6-frame walk cycle, the 8-frame run cycle, a block and palm down
    **{f'tuck{i}': (9, i, 'air') for i in range(1, 7)},  # anchored at the belt so a roll turns about the body
    **{f'walkc{i}': (9, 6 + i, 'ground') for i in range(1, 7)},
    **{f'runc{i}': (9, 12 + i, 'ground') for i in range(1, 9)},
    'block': (9, 21, 'ground'), 'palmdown': (9, 22, 'ground'),
    'hurt': (7, 1, 'ground'), 'fallback': (7, 2, 'air'), 'overhead': (7, 3, 'ground'), 'lying': (7, 4, 'ground'),
}

WALK = [f'walkc{i}' for i in range(1, 7)]
RUN = [f'runc{i}' for i in range(1, 9)]

# rig pose -> frame (plus optional rotation in degrees, clockwise, about the frame's anchor). Poses marked todo borrow a frame.
POSES: dict[str, dict] = {
    'idle': {'frame': 'guard'},
    # locomotion plays a cycle of frames by the state's tick (any number of frames; more frames = smoother), with a small hop per step
    **{p: {'frame': 'walkc1', 'cycle': {'frames': WALK, 'ticks': 4, 'bob': 0, 'step': 14.3}} for p in ('walk1', 'walk2')},
    # run: 1.5 ticks a frame at runX (step); the drawn stride is short, faster frames keep the feet planted (docs/art/SPRITE-REVIEW.md)
    **{p: {'frame': 'runc1', 'cycle': {'frames': RUN, 'ticks': 2, 'bob': 0, 'step': 13.5}} for p in ('run1', 'run2')}, 'jump': {'frame': 'jump'},
    'defend': {'frame': 'block'}, 'hurt': {'frame': 'hurt'},
    'fallBack': {'frame': 'fallback'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
    'holdOverhead': {'frame': 'overhead'}, 'throwRelease': {'frame': 'reach'},
    'punchWind': {'frame': 'wind'}, 'punchHit': {'frame': 'jab'},
    'recoverHigh': {'frame': 'guard'}, 'recoverLow': {'frame': 'guard'}, 'recoverRaise': {'frame': 'guard'},
    'kickHit': {'frame': 'sidekick'}, 'uppercutHit': {'frame': 'uppercut'}, 'risingSpin': {'frame': 'highkick'},
    'windPalm': {'frame': 'palm'}, 'spin': {'frame': 'arms'}, 'palmDown': {'frame': 'palmdown'},
    'barrierRaise': {'frame': 'raise'}, 'sweepKick': {'frame': 'sweep'}, 'kneeRise': {'frame': 'knee'},
    # poses only the generic item moves use (a held sword, spear, boomerang, potion, scroll)
    'lunge': {'frame': 'jab'}, 'slashWide': {'frame': 'uppercut'}, 'dash': {'frame': 'runc1'}, 'dive': {'frame': 'jab'},
    'handsToHead': {'frame': 'guard'}, 'spreadArms': {'frame': 'arms'},
    # the tumble: the drawn tucks turned through the five roll angles (the sheet itself had no rotation), resting on the floor
    **{f'roll{k}': {'frame': f'tuck{n}', 'rotate': a} for k, n, a in zip('ABCDE', (1, 2, 3, 5, 6), (50, 122, 194, 266, 338))},
}


def figures(sheet: int) -> list[tuple[Image.Image, tuple[int, int, int, int]]]:
    rgba = key_image(Image.open(SHEETS / f'sheet-{sheet}.jpg'))
    if sheet in GROUND_LINE:
        arr = np.asarray(rgba).copy()
        dark = (arr[..., :3].max(axis=2) < 70) & (arr[..., 3] > 200)
        counts = dark.sum(axis=1)
        for y in np.nonzero(counts > 0.3 * dark.shape[1])[0]:  # every row that is mostly a dark line (one line per row of figures)
            arr[max(0, y - 3):y + 4, :, 3] = 0
        rgba = Image.fromarray(arr, 'RGBA')
    solid = np.asarray(rgba.getchannel('A')) > 100
    blobs = [m for m in components(solid, GAP.get(sheet, 4)) if m.sum() >= 8000]
    boxes = []
    for m in blobs:
        ys, xs = np.nonzero(m)
        boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, m))
    boxes.sort(key=lambda b: (b[1] + b[3]) / 2)
    rows: list[list] = []
    for b in boxes:
        cy = (b[1] + b[3]) / 2
        if rows and abs(cy - np.mean([(r[1] + r[3]) / 2 for r in rows[-1]])) < 0.45 * (b[3] - b[1]):
            rows[-1].append(b)
        else:
            rows.append([b])
    out = []
    from PIL import ImageFilter
    for row in rows:
        for x0, y0, x1, y1, m in sorted(row, key=lambda b: b[0]):
            near = np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.MaxFilter(15))) > 0
            a = np.asarray(rgba).copy()
            a[..., 3] = np.where(near, a[..., 3], 0)
            out.append((Image.fromarray(a, 'RGBA').crop((x0, y0, x1, y1)), (x0, y0, x1, y1)))
    return out


# direction a held weapon points in each frame, degrees (0 = forward, 90 = up); frames not listed carry no weapon
WEAPON_DIR = {
    'guard': 65, 'wind': 70, 'fists': 65, 'jump': 40, 'crouch': 45, 'block': 75,
    **{f'walkc{i}': 60 for i in range(1, 7)}, **{f'runc{i}': 35 for i in range(1, 9)},
    'jab': 0, 'palm': 0, 'reach': 10, 'uppercut': 80, 'raise': 85, 'palms': 0, 'arms': 20,
}


def grip_point(im: Image.Image, belt_y: float) -> tuple[float, float]:
    """The leading hand: the right-most opaque pixel above the belt (the scarf and rear arm trail to the left), pulled in to the fist."""
    a = np.asarray(im).astype(int)
    solid = a[..., 3] > 200
    scarf = (a[..., :3].min(axis=2) > 175)  # the pale scarf, never the hand
    solid &= ~scarf
    solid[int(belt_y):] = False
    ys, xs = np.nonzero(solid)
    xmax = xs.max()
    sel = xs > xmax - 26
    return float(xs[sel].max() - 14), float(np.median(ys[sel]))


def belt_x(im: Image.Image) -> tuple[float, float]:
    """Centre of the teal sash (the hips), in frame px; falls back to the bounding box centre."""
    a = np.asarray(im).astype(int)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    teal = (al > 200) & (g - r > 40) & (b - r > 30)
    h = im.height
    teal[: int(h * 0.35)] = False  # the sash and tunic trim are in the lower two thirds; sleeve cuffs are not
    ys, xs = np.nonzero(teal)
    if len(xs) < 50:
        return im.width / 2, h / 2
    return float(np.median(xs)), float(np.median(ys))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    hip = 0.0
    cache: dict[int, list] = {}
    frames: dict[str, dict] = {}
    for name, (sheet, n, kind) in FRAMES.items():
        if sheet not in cache:
            cache[sheet] = figures(sheet)
        figs = cache[sheet]
        im, _ = figs[n - 1]
        k = SHEET_SCALE[sheet]
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        bx, by = belt_x(im)
        if name == 'lying':
            bx = im.width / 2
        if name == 'guard':
            hip = round(im.height - by, 1)
        anchor = [round(bx, 1), round(im.height, 1) if kind == 'ground' else round(by, 1)]
        im.save(OUT / f'{name}.png')
        frames[name] = {'image': name, 'size': [im.width, im.height], 'anchor': anchor, 'air': kind == 'air'}
        if name in WEAPON_DIR:
            gx, gy = grip_point(im, by)
            frames[name]['grip'] = [round(gx, 1), round(gy, 1), WEAPON_DIR[name]]
    # every frame's head is brought to the guard's size (measured by the hair), then the cycles are steadied
    fixed: dict[str, float] = {}
    for _ in range(4):  # resizing shifts the measure a little, so repeat until nothing is left to correct
        step = match_heads(OUT, frames, 'guard', 75, [WALK, RUN])
        if not step:
            break
        fixed.update(step)
    print('head size matched:', fixed)
    stabilise(OUT, frames, WALK, True)
    stabilise(OUT, frames, RUN, True)
    poses = {}
    todo = []
    for pose, spec in POSES.items():
        entry = {'frame': spec['frame']}
        if 'rotate' in spec:
            entry['rotate'] = spec['rotate']
            # a turned frame rests on the floor: lift = how far its lowest point hangs below the anchor once turned
            fr = frames[spec['frame']]
            im = Image.open(OUT / f"{fr['image']}.png")
            ax, ay = fr['anchor']
            big = Image.new('RGBA', (im.width * 3, im.height * 3))
            big.paste(im, (int(im.width - ax), int(im.height - ay)))
            turned = big.rotate(-spec['rotate'], center=(im.width, im.height), resample=Image.BICUBIC)
            bottom = turned.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()[3]
            entry['lift'] = round(bottom - im.height, 1)
        if 'cycle' in spec:
            entry['cycle'] = spec['cycle']
        if spec.get('air'):
            entry['air'] = True
        poses[pose] = entry
        if 'todo' in spec:
            todo.append(pose)
    stand = frames['guard']['size'][1]
    data = {'id': 'kael', 'scale': round(88 / stand, 5), 'hip': hip, 'frames': frames, 'poses': poses, 'todo': todo}
    (ROOT / 'data' / 'frames').mkdir(exist_ok=True)
    (ROOT / 'data' / 'frames' / 'kael.json').write_text(json.dumps(data, indent=1) + '\n')
    print(f'{len(frames)} frames, {len(poses)} poses, todo: {", ".join(todo)}; guard {stand}px tall -> scale {data["scale"]}')


if __name__ == '__main__':
    main()
