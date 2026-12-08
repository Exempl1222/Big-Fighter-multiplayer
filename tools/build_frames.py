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

ROOT = Path(__file__).resolve().parent.parent
SHEETS = ROOT / 'assets' / 'vendor' / 'gemini-kael'
OUT = ROOT / 'assets' / 'characters' / 'kael' / 'frames'
STAND_PX = 350.0  # guard-stance height in frame px; game height 88 -> scale 88/350

# sheet -> scale that brings it to the common scale (sheets 2, 3, 7 were drawn about 1.5x larger than sheet 6)
# measured by equalising the hair blob's size (head size) across sheets, sheet 6 = 0.68 as the reference
SHEET_SCALE = {2: 0.367, 3: 0.399, 6: 0.68, 7: 0.395, 8: 0.593}
# sheets drawn with a black ground line under the figures (it would join them into one blob, so it is cut off)
GROUND_LINE = {8}
# sheets whose figures overlap by scarf or hand need a tighter merge distance (px)
GAP = {8: 0}

# frame name -> (sheet, figure number in slice order, 'ground' | 'air')
FRAMES: dict[str, tuple[int, int, str]] = {
    'guard': (6, 1, 'ground'), 'walk1': (6, 2, 'ground'), 'walk2': (6, 3, 'ground'),
    'run1': (6, 4, 'ground'), 'run2': (6, 5, 'ground'), 'jump': (6, 6, 'air'),
    'fists': (6, 7, 'ground'), 'crouch': (6, 8, 'ground'),
    'sweep': (2, 1, 'ground'), 'knee': (2, 2, 'air'), 'highkick': (2, 3, 'air'), 'palms': (2, 4, 'ground'),
    'sidekick': (3, 1, 'ground'), 'uppercut': (3, 2, 'ground'), 'arms': (3, 3, 'ground'), 'raise': (3, 4, 'ground'),
    'wind': (8, 1, 'ground'), 'jab': (8, 2, 'ground'), 'palm': (8, 3, 'ground'), 'reach': (8, 5, 'ground'),
    'hurt': (7, 1, 'ground'), 'fallback': (7, 2, 'air'), 'overhead': (7, 3, 'ground'), 'lying': (7, 4, 'ground'),
}

WALK = ['walk1', 'walk2']  # add walk3.. here once the cycle sheet is drawn
RUN = ['run1', 'run2']

# rig pose -> frame (plus optional rotation in degrees, clockwise, about the frame's anchor). Poses marked todo borrow a frame.
POSES: dict[str, dict] = {
    'idle': {'frame': 'guard'},
    # locomotion plays a cycle of frames by the state's tick (any number of frames; more frames = smoother), with a small hop per step
    **{p: {'frame': 'walk1', 'cycle': {'frames': WALK, 'ticks': 5, 'bob': 1.2}} for p in ('walk1', 'walk2')},
    **{p: {'frame': 'run1', 'cycle': {'frames': RUN, 'ticks': 4, 'bob': 2.2}} for p in ('run1', 'run2')}, 'jump': {'frame': 'jump'},
    'defend': {'frame': 'fists', 'todo': 'a proper block'}, 'hurt': {'frame': 'hurt'},
    'fallBack': {'frame': 'fallback'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
    'holdOverhead': {'frame': 'overhead'}, 'throwRelease': {'frame': 'reach'},
    'punchWind': {'frame': 'wind'}, 'punchHit': {'frame': 'jab'},
    'recoverHigh': {'frame': 'guard'}, 'recoverLow': {'frame': 'guard'}, 'recoverRaise': {'frame': 'guard'},
    'kickHit': {'frame': 'sidekick'}, 'uppercutHit': {'frame': 'uppercut'}, 'risingSpin': {'frame': 'highkick'},
    'windPalm': {'frame': 'palm'}, 'spin': {'frame': 'arms'}, 'palmDown': {'frame': 'palms', 'todo': 'palm down'},
    'barrierRaise': {'frame': 'raise'}, 'sweepKick': {'frame': 'sweep'}, 'kneeRise': {'frame': 'knee'},
    # poses only the generic item moves use (a held sword, spear, boomerang, potion, scroll)
    'lunge': {'frame': 'jab'}, 'slashWide': {'frame': 'uppercut'}, 'dash': {'frame': 'run1'}, 'dive': {'frame': 'jab'},
    'handsToHead': {'frame': 'guard'}, 'spreadArms': {'frame': 'arms'},
    # the roll sheet came back in white trousers, so the tumble is the crouch frame turned (angles match rollA..rollE)
    **{f'roll{k}': {'frame': 'crouch', 'rotate': a, 'air': True, 'todo': 'roll art'} for k, a in zip('ABCDE', (50, 122, 194, 266, 338))},
}


def figures(sheet: int, src: Path | None = None, ground: set[int] | None = None, gap: dict[int, int] | None = None) -> list[tuple[Image.Image, tuple[int, int, int, int]]]:
    """Slice sheet-<n>.jpg into figures (src/ground/gap default to Kael's SHEETS, GROUND_LINE and GAP; tools/build_tide_frames.py passes its own)."""
    rgba = key_image(Image.open((src or SHEETS) / f'sheet-{sheet}.jpg'))
    if sheet in (GROUND_LINE if ground is None else ground):
        arr = np.asarray(rgba).copy()
        dark = (arr[..., :3].max(axis=2) < 70) & (arr[..., 3] > 200)
        counts = dark.sum(axis=1)
        # every row that is mostly dark is a ground line (a sheet may have one per row of figures); cut from just above each line down
        # to its bottom edge, so the line never joins figures into one blob
        lines = np.nonzero(counts > 0.4 * arr.shape[1])[0]
        if len(lines) == 0:
            lines = np.array([int(np.argmax(counts))])
        for y in sorted(set(int(v) for v in lines)):
            if y == 0 or y - 1 not in set(int(v) for v in lines):
                arr[max(0, y - 3):y + 6, :, 3] = 0  # line pixels plus a small margin; feet standing on it lose 3 px at most
        rgba = Image.fromarray(arr, 'RGBA')
    solid = np.asarray(rgba.getchannel('A')) > 100
    blobs = [m for m in components(solid, (GAP if gap is None else gap).get(sheet, 4)) if m.sum() >= 8000]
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
    'guard': 65, 'wind': 70, 'fists': 65, 'walk1': 60, 'walk2': 60, 'run1': 35, 'run2': 35, 'jump': 40, 'crouch': 45,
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
        figs = cache.setdefault(sheet, figures(sheet))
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
