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
import build_frames as bf  # noqa: E402  (belt_x, grip_point)
import pyra_slice  # noqa: E402  (slices a sheet: samples the real background, cuts every ground line, orders figures by row then x)
from cycle_fix import match_heads, stabilise  # noqa: E402  (head size matched to idle, head held still across a cycle)

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'vendor' / 'gemini-tide'
pyra_slice.VENDOR = SRC
OUT = ROOT / 'assets' / 'characters' / 'tide' / 'frames'
HAIR = 95  # max channel below this counts as hair (black) for the head-size match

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
    # Gemini drew the tumble counter-clockwise (head goes left and down first); the game's forward roll is clockwise (rollA..E, as Kael's
    # 50..338 degrees), so sheet 7's figures are used in reverse order
    **{f'tuck{i}': (7, j, 'ground') for i, j in zip(range(1, 6), (5, 4, 3, 2, 1))},
}
ROLL = {f'tuck{i}' for i in range(1, 6)}
TODO = {  # pose -> reason, listed in data/frames/tide.json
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
    **{p: {'frame': 'walk1', 'cycle': {'frames': WALK, 'ticks': 4, 'bob': 1.2, 'step': 14}} for p in ('walk1', 'walk2')},
    # run: 1.5 ticks a frame at runX (step); the drawn stride is short, faster frames keep the feet planted (docs/art/SPRITE-REVIEW.md)
    **{p: {'frame': 'run1', 'cycle': {'frames': RUN, 'ticks': 2, 'bob': 2.0, 'step': 12.8}} for p in ('run1', 'run2')},
    # a jump: the client asks for jump:rise / jump:fall by vertical speed (spritePose in client/src/render/pose.ts), else plain jump
    'jump': {'frame': 'jumpApex', 'air': True}, 'jump:rise': {'frame': 'jumpRise', 'air': True}, 'jump:fall': {'frame': 'jumpFall', 'air': True},
    **{p: {'frame': p} for p in (
        'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'throwRelease', 'punchWind', 'waveSweep', 'tideKick',
        'ribbonPush', 'recoverHigh', 'recoverLow', 'recoverRaise', 'dash', 'lunge', 'sweepKick', 'grabReach', 'palmPull',
        'pushGather', 'pushPalms', 'kneel', 'groundRaise', 'castUp', 'wallRaise')},
    # poses only the generic item moves use (a held sword, spear, boomerang, potion, scroll) borrow the nearest frame
    'slashWide': {'frame': 'waveSweep'}, 'handsToHead': {'frame': 'idle'}, 'spreadArms': {'frame': 'idle'}, 'dive': {'frame': 'lunge'},
    **{f'roll{k}': {'frame': f'tuck{i}'} for i, k in enumerate('ABCDE', 1)},
}
for p in ('fallBack',):
    POSES[p]['air'] = True


def recolour_trousers(im: Image.Image) -> Image.Image:
    """Gemini drew her trousers cream (and the boots warm grey) on sheets 4 and 5 instead of pale blue-white and neutral grey.
    Below the tunic hem: light cream becomes pale blue-white, mid cream shading becomes blue-grey shading (brightness kept so the
    folds stay), and in the boot zone (the lowest 16% of the frame) warm grey is desaturated to neutral. Skin, hair, pouch, sash,
    fur, ribbon and tunic are outside every hue/saturation band, so they pass through; frames already pale blue are unchanged."""
    a = np.asarray(im).astype(float)
    rgb = a[..., :3] / 255.0
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    v, d = mx, mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(d == 0, 0, np.where(mx == r, ((g - b) / np.maximum(d, 1e-6)) % 6, np.where(mx == g, (b - r) / np.maximum(d, 1e-6) + 2, (r - g) / np.maximum(d, 1e-6) + 4))) * 60
    h = a.shape[0]
    ys = np.arange(h)[:, None]
    solid = a[..., 3] > 0
    warm = (hue <= 70) | (hue >= 340)
    low = solid & (ys > 0.40 * h) & (s >= 0.03) & (s <= 0.20)  # the brown pouch (sat 0.25+) stays
    light = low & warm & (v >= 0.78) & (s >= 0.05)
    mid = low & warm & (v >= 0.40) & (v < 0.78) & (ys < 0.84 * h)
    boots = low & (hue >= 15) & (hue <= 65) & (s >= 0.08) & (v < 0.78) & (ys >= 0.84 * h)
    if not (light.any() or mid.any() or boots.any()):
        return im

    def hsv_to_rgb(hh: np.ndarray, ss: np.ndarray, vv: np.ndarray) -> np.ndarray:
        c = vv * ss
        x = c * (1 - abs((hh / 60.0) % 2 - 1))
        z = np.zeros_like(c)
        sector = (hh // 60).astype(int) % 6
        rr = np.choose(sector, [c, x, z, z, x, c]); gg = np.choose(sector, [x, c, c, x, z, z]); bb = np.choose(sector, [z, z, x, c, c, x])
        return np.stack([rr + (vv - c), gg + (vv - c), bb + (vv - c)], axis=-1) * 255
    out = a.copy()
    blue = hsv_to_rgb(np.full_like(v, 218.0), np.clip(s * 0.9 + 0.03, 0.08, 0.2), v)
    out[..., :3] = np.where(light[..., None], blue, out[..., :3])
    shade = hsv_to_rgb(np.full_like(v, 220.0), np.full_like(v, 0.20), np.minimum(1.0, v + 0.14))
    out[..., :3] = np.where(mid[..., None], shade, out[..., :3])
    grey = hsv_to_rgb(hue, np.full_like(v, 0.03), v)
    out[..., :3] = np.where(boots[..., None], grey, out[..., :3])
    return Image.fromarray(np.clip(out, 0, 255).astype('uint8'), 'RGBA')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()  # frames renamed or dropped since the last build must not linger
    cache: dict[int, list] = {}
    frames: dict[str, dict] = {}
    hip = 0.0
    for name, (sheet, n, kind) in FRAMES.items():
        if sheet not in cache:
            cache[sheet] = pyra_slice.slice_sheet(f'sheet-{sheet}')  # figures ordered by ground-line row, then left to right
        im = cache[sheet][n - 1].img
        k = SHEET_SCALE[sheet]
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        if sheet in (4, 5):
            im = recolour_trousers(im)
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
    # head size matched to the idle frame (sheets were drawn at different sizes), then the head held still across each cycle
    fixed: dict[str, float] = {}
    for _ in range(4):  # resizing shifts the measure a little, so repeat until nothing is left to correct
        step = match_heads(OUT, frames, 'idle', HAIR, [WALK, RUN])
        if not step:
            break
        fixed.update(step)
    print('head size matched:', fixed)
    stabilise(OUT, frames, WALK, False)
    stabilise(OUT, frames, RUN, False)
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
