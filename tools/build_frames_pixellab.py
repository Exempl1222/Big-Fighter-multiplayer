"""Frame builder for a PixelLab sprite pack: assets/vendor/pixellab-<fighter>/ -> assets/characters/<fighter>/frames + data/frames/<fighter>.json.

  python3 tools/build_frames_pixellab.py <fighter>                build into the repo
  python3 tools/build_frames_pixellab.py <fighter> --out <dir>    build into <dir> (a dry run)
  python3 tools/pack_check.py <fighter> --ref=idle1               the gate: 0 failures before commit

The PixelLab route (docs/art/SPRITE-PIPELINE.md, "PixelLab route"): every vendor frame is `<anim>_<n>.png` on one 256x256 canvas with the
feet on the ground line y=248 and the body at the same x, so one canvas anchor serves every frame and in-animation travel (a lunge step,
a fall backwards) is kept. A fighter's frames-to-poses map is its entry in PACKS. Rolls are the tuck frame (`roll_from`) rotated clockwise.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GROUND = 248                 # canvas y of the ground line in every vendor frame
GAME_HEIGHT = 88.0           # game px of a rigScale 1 fighter's standing height (Kael's guard); rigScale scales on top
PAD = 2

# frame name -> vendor file (without .png); poses -> frame or cycle; todo: poses that borrow another pose's art for now
PACKS: dict[str, dict] = {
    'sable': {
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jump_3', 'jumpApex': 'jump_5', 'jumpFall': 'jump_7',
            'blockRaise': 'block_1', 'blockHold': 'block_2',
            'hurt': 'hurt_1', 'fallBack': 'fallBack_4', 'lying': 'fallBack_9', 'crouch': 'crouch_1',
            'lungeHit': 'lunge_5',
            # the attack sheet (fencing themed): en garde chamber, wide cut, hand-on-hip rest, sheathed draw stance, blade overhead,
            # downward cut, fleche, low cut at the ankles, rising from low, throw, and the tuck the get-up roll turns
            **{n: f'{n}_1' for n in ('punchWind', 'slashWide', 'recoverHigh', 'counterStance', 'holdOverhead', 'slam', 'dash',
                                     'ankleCut', 'recoverLow', 'throwRelease')},
        },
        'roll_from': 'tuck_1',  # vendor file of the tucked ball, turned clockwise for rollA..E
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 4, 1.0), 'run': ('run', 8, 2, 2.0),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            'hurt': {'frame': 'hurt'}, 'fallBack': {'frame': 'fallBack'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
            'lunge': {'frame': 'lungeHit'},
            **{p: {'frame': p} for p in ('punchWind', 'slashWide', 'recoverHigh', 'counterStance', 'holdOverhead', 'slam', 'dash',
                                         'recoverLow', 'throwRelease')},
            'sweepKick': {'frame': 'ankleCut'},  # Ankle Cut is a low blade sweep, not a kick
        },
        'todo': [],
    },
    # Morrow: hybrid route (docs/art/PIXELLAB-PLAYBOOK.md). Skeleton clips with the staff as rig joints
    # (tools/pixellab/prop_clip.py), best of 3 seeds per frame; per-pose generate-image-v2 for the vault, spike,
    # rune trip, ward and the roll tuck; idle loop from animate-with-text-v3.
    'morrow': {
        'step': {'run': 12.0},  # the shuffle's planted foot travels ~10.5 game px a frame; 12 is the run rule's floor (1.5 x runX)
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 7)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jumpRise_1', 'jumpApex': 'jumpApex_1', 'jumpFall': 'jumpFall_1',
            'blockRaise': 'defend_1', 'blockHold': 'defendHold_1',
            **{n: f'{n}_1' for n in ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow',
                                     'recoverRaise', 'dash', 'holdOverhead', 'throwRelease', 'cast', 'orbToss', 'lunge',
                                     'slashWide', 'uppercutHit', 'sweepKick', 'palmDown', 'pushPalms', 'orbHold', 'castUp',
                                     'spreadArms', 'staffVault', 'staffSpike', 'ward')},
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 6, 4, 1.0), 'run': ('run', 8, 2, 0.5),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            **{p: {'frame': p} for p in ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow',
                                         'recoverRaise', 'dash', 'holdOverhead', 'throwRelease', 'cast', 'orbToss',
                                         'lunge', 'slashWide', 'spreadArms')},  # also the item:* weapon moves
            # signature poses (docs/specs/signature-poses.md, wired by tools/wire_signature.py)
            'morrowStaffPoke': {'frame': 'lunge'}, 'morrowStaffSweep': {'frame': 'slashWide'},
            'morrowStaffPlant': {'frame': 'cast'}, 'morrowRangePop': {'frame': 'orbToss'},
            'morrowStaffVault': {'frame': 'staffVault'}, 'morrowStaffSpike': {'frame': 'staffSpike'},
            'morrowStaffLift': {'frame': 'uppercutHit'}, 'morrowStaffTrip': {'frame': 'sweepKick'},
            'morrowOrbGather': {'frame': 'orbHold'}, 'morrowStarCall': {'frame': 'castUp'},
            'morrowGlyphDraw': {'frame': 'palmDown'}, 'morrowWard': {'frame': 'ward'},
            'morrowNova': {'frame': 'spreadArms'}, 'morrowForcePush': {'frame': 'pushPalms'},
            'pushGather': {'frame': 'punchWind'},  # force wave wind-up: borrows the staff draw-back
        },
        'todo': ['pushGather'],
    },
}


def body_height(a: np.ndarray) -> int:
    """Feet to the top of the head or hat, ignoring a thin blade above it: the first row with a run of 6+ opaque px."""
    m = a[..., 3] > 128
    for y in range(m.shape[0]):
        row = m[y].astype(np.int8)
        if row.any() and np.max(np.diff(np.flatnonzero(np.diff(np.r_[0, row, 0])))[::2]) >= 6:
            return GROUND - y
    raise ValueError('empty frame')


def feet_x(a: np.ndarray) -> float:
    m = a[GROUND - 8:GROUND, :, 3] > 128
    return float(np.nonzero(m)[1].mean())


def feet_spread(a: np.ndarray) -> int:
    xs = np.nonzero(a[GROUND - 6:GROUND, :, 3] > 128)[1]
    return int(xs.max() - xs.min()) if len(xs) else 0


def build(who: str, out: Path | None) -> None:
    cfg = PACKS[who]
    src = ROOT / 'assets' / 'vendor' / f'pixellab-{who}'
    fdir = (out or ROOT / 'assets' / 'characters' / who) / 'frames'
    fdir.mkdir(parents=True, exist_ok=True)
    for old in fdir.glob('*.png'):
        old.unlink()
    load = lambda n: np.asarray(Image.open(src / f'{n}.png').convert('RGBA'))  # noqa: E731
    idle = load(cfg['frames']['idle1'])
    h = body_height(idle)
    scale = GAME_HEIGHT / h
    ax = feet_x(idle)
    frames: dict[str, dict] = {}

    def save(name: str, img: Image.Image, anchor_canvas: tuple[float, float]) -> None:
        x0, y0, x1, y1 = img.getbbox()
        x0, y0 = max(0, x0 - PAD), max(0, y0 - PAD)
        x1, y1 = min(img.width, x1 + PAD), min(img.height, y1 + PAD)
        crop = img.crop((x0, y0, x1, y1))
        crop.save(fdir / f'{name}.png')
        frames[name] = {'image': name, 'size': [crop.width, crop.height],
                        'anchor': [round(min(max(anchor_canvas[0] - x0, 0), crop.width), 1), round(min(max(anchor_canvas[1] - y0, 0), crop.height), 1)],
                        'air': False}

    for name, file in cfg['frames'].items():
        img = Image.open(src / f'{file}.png').convert('RGBA')
        bottom = img.getbbox()[3]
        # every frame stands on the canvas anchor; a frame drawn off the ground (jump, fall) hangs from its own lowest point
        save(name, img, (ax, min(bottom, GROUND)))
    # get-up roll: the tuck frame turned clockwise in 72 degree steps, resting on its lowest point
    base = Image.open(src / f"{cfg['roll_from']}.png").convert('RGBA')
    base = base.crop(base.getbbox())
    for i in range(1, 6):
        r = base.rotate(-72 * i, resample=Image.NEAREST, expand=True)
        bb = r.getbbox()
        save(f'tuck{i}', r, ((bb[0] + bb[2]) / 2, bb[3]))

    poses: dict[str, dict] = {}
    for pose, p in cfg['poses'].items():
        if isinstance(p, tuple):  # (prefix, frames, ticks, bob): a walk or run cycle that plays by distance
            pre, n, ticks, bob = p
            spread = max(feet_spread(load(cfg['frames'][f'{pre}{i}'])) for i in range(1, n + 1))
            step = round(spread * scale * 2 / n, 1)
            if pre == 'run':  # SPRITE-PIPELINE: at least 1.5 x runX, so the feet keep pace with the ground
                stats = json.loads((ROOT / 'data' / 'characters' / f'{who}.json').read_text())['stats']
                step = max(step, round(1.5 * stats['runX'], 1))
            if pre in cfg.get('step', {}):  # measured spread overstates a short step (Morrow's planted staff tip): use the set value
                step = cfg['step'][pre]
            cyc = {'frames': [f'{pre}{i}' for i in range(1, n + 1)], 'ticks': ticks, 'bob': bob, 'step': step}
            for k in (f'{pre}1', f'{pre}2'):
                poses[k] = {'frame': f'{pre}1', 'cycle': cyc}
        else:
            poses[pose] = p
    for i, r in enumerate('ABCDE', 1):
        poses[f'roll{r}'] = {'frame': f'tuck{i}'}

    # stabilise (as cycle_fix.stabilise does for Gemini packs): PixelLab cycles creep a few px; hold the head still across each loop
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from pack_check import solid
    for pose in ('idle', 'walk1', 'run1'):
        names = poses[pose]['cycle']['frames']
        offs = {}
        for n in names:
            m = solid(np.asarray(Image.open(fdir / f'{n}.png').getchannel('A')) > 128)
            ys, xs = np.nonzero(m)
            top, bot = ys.min(), ys.max()
            offs[n] = xs[ys < top + 0.12 * (bot - top)].mean() - frames[n]['anchor'][0]
        mean = sum(offs.values()) / len(offs)
        for n in names:
            frames[n]['anchor'][0] = round(min(max(frames[n]['anchor'][0] + offs[n] - mean, 0), frames[n]['size'][0]), 1)

    data = {'id': who, 'scale': round(scale, 5), 'hip': round(h * 0.52, 1), 'frames': frames, 'poses': poses, 'todo': cfg['todo']}
    jpath = (out / f'{who}.json') if out else ROOT / 'data' / 'frames' / f'{who}.json'
    jpath.write_text(json.dumps(data, indent=1) + '\n')
    print(f'{who}: {len(frames)} frames, body {h} px -> scale {scale:.4f} ({GAME_HEIGHT} game px before rigScale), '
          f'walk step {poses["walk1"]["cycle"]["step"]}, run step {poses["run1"]["cycle"]["step"]} -> {jpath.relative_to(ROOT) if not out else jpath}')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or args[0] not in PACKS:
        print(__doc__)
        sys.exit(2)
    o = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
    build(args[0], Path(o) if o else None)
