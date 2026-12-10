"""Locomotion rules shared by the sprite prompt generators and pack_check (see docs/art/SPRITE-REVIEW.md).

The principles, learned on Brakka's walk and run and applied to every fighter:
  1. profile lock: hips side-on; the shoulders only counter-rotate a little (at most about 20 degrees: chest shows when the near
     arm is back, back shows when it is forward), never a torso turned square to camera (Gemini drew the swing that way and those
     frames had to be cut, leaving frozen arms);
  2. both arms placed in every frame (counter-swing), not one line per cycle;
  3. contact, down and passing poses named, so the legs cross;
  4. stride designed from the fighter's speed, stated as a fraction of standing height (Gemini follows that better than px);
  5. flight frames in the run, so the bounce is in the art;
  6. the second half of a cycle mirrors the limbs, never copies the first half: the far leg and far arm lead, the near ones trail
     (Brakka's patch drew halves 1-2% apart, so the same leg led every step: a gallop with the arms at double speed). The shoulder
     twist from rule 1 is the cue that makes the halves differ: ask for more back in the half where the near arm is forward.
     A half that repeats is redrawn as a new image of that half only (`--halves`), not as an edit, which Gemini ignored. A new
     image drifts in rendering (Brakka's run half came back more detailed, with wrist wraps and plated legs), so the prompt locks
     the rendering to the sheet and the result is checked by eye: the halves gate measures colour, and a style change passes it.
     Both of Brakka's separate halves drifted (run: more detail; walk: turned almost fully to the back and drawn 11 percent taller),
     so the first choice is the whole cycle in one image, written body part by body part for every figure (arms, torso, waist and
     hips, legs; the head stays facing ahead) in near/far terms; `--halves` is the fallback.
And measured after the build (`motion`): arms and torso change per frame, legs passing, drawn stride vs the target.

python3 tools/locomotion.py              table of stride targets for every fighter
python3 tools/locomotion.py <fighter>    motion report for a built pack
python3 tools/locomotion.py --patches    docs/art/LOCOMOTION-PATCHES.md: a re-roll prompt for every built pack that misses a motion gate
python3 tools/locomotion.py --halves <fighter> walk|run    a new-image prompt for the second half of a cycle whose halves repeat
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TICK_HZ = 30
GAME_HEIGHT = 88.0          # game px: standing height of a rigScale 1 fighter (Kael's guard measures 87.7)
WALK_FRAMES, RUN_FRAMES = 6, 8
WALK_STEPS_S, RUN_STEPS_S = 2.5, 3.75   # cadence targets: a calm walk, a run at 2 ticks a frame
WALK_MAX, RUN_MAX = 0.6, 0.85           # longest step that still reads as a walk / a run (x standing height); faster fighters step quicker

# motion gates (pack_check): measured on the built frames, aligned on their anchors
ARM_FAIL, ARM_WARN = 0.12, 0.25         # mean change of the shoulders-to-hips band from frame to frame
LEG_FAIL, LEG_WARN = 0.15, 0.25         # range of leg spread across the cycle (x standing height): the legs pass each other
STRIDE_FAIL, STRIDE_WARN = 2.0, 1.3     # target step / drawn step (feet slide when the art steps short)
HALF_FAIL, HALF_WARN = 0.5, 0.65        # colour change between frame i and i + n/2, over the change between neighbours: the halves
                                        # mirror (near and far limbs swap) rather than repeat. Alternating packs measure 0.77-1.14.


def targets(stats: dict, k: float) -> dict:
    """Stride and cadence for a fighter's walk and run, from walkX/runX (game px per tick) and rigScale `k`."""
    h = GAME_HEIGHT * k
    out = {'height': h}
    for name, speed, frames, cadence, cap in (('walk', stats['walkX'], WALK_FRAMES, WALK_STEPS_S, WALK_MAX),
                                              ('run', stats['runX'], RUN_FRAMES, RUN_STEPS_S, RUN_MAX)):
        step = min(speed * TICK_HZ / cadence, cap * h)        # game px between the feet at contact
        steps_s = speed * TICK_HZ / step
        out[name] = {'step': step, 'frac': step / h, 'steps_s': steps_s,
                     'frame_step': step * 2 / frames,           # the cycle's `step` value in data/frames (px travelled per frame)
                     'ticks_per_frame': TICK_HZ / (steps_s * frames / 2)}
    return out


FLOATING = {'pyra'}  # glide instead of walking: no legs passing, no stride (arms and coat still have to move)


def display_height(fid: str) -> float | None:
    """Standing height in game px of a built pack's idle frame (the frame scale need not match rigScale), else None."""
    p = ROOT / 'data' / 'frames' / f'{fid}.json'
    if not p.exists():
        return None
    import numpy as np
    from PIL import Image
    d = json.loads(p.read_text())
    f = d['frames'][d['poses']['idle']['frame']]
    a = np.array(Image.open(ROOT / 'assets' / 'characters' / fid / 'frames' / f'{f["image"]}.png').convert('RGBA'))[:, :, 3] > 40
    ys = np.nonzero(a.any(1))[0]
    return float(ys.max() - ys.min()) * d['scale']


def fighter_targets(fid: str) -> dict:
    c = json.loads((ROOT / 'data' / 'characters' / f'{fid}.json').read_text())
    h = display_height(fid)
    return targets(c['stats'], h / GAME_HEIGHT if h else c.get('rigScale', 1.0))


HEAD = 'Head: faces straight ahead (to the right) in profile in every figure, level, the same size; it never turns with the shoulders.'


def _figures(figs: list[tuple[str, str, str, str, str]], sep: str) -> str:
    return sep.join(f'{i}) {name}. Arms: {arms} Torso: {torso} Waist and hips: {hips} Legs: {legs}'
                    for i, (name, arms, torso, hips, legs) in enumerate(figs, 1))


def walk_row(height_px: int, t: dict, he: str, his: str, row: int = 2, extra: str = '', hand: str = 'fist', sep: str = '\n') -> str:
    """The walk row, body part by body part (arms, torso, waist and hips, legs) for each figure, in near/far terms (near = closest to the viewer).
    The shoulders counter-rotate against the hips: chest shows a little when the near arm is back, back shows a little when it is forward."""
    w = t['walk']
    apart = round(w['frac'] * height_px)
    chest, back, side = ('chest turned slightly (about 20 degrees) toward the viewer, upright with a slight forward lean.',
                         'back turned slightly (about 20 degrees) toward the viewer, upright with a slight forward lean; same body and proportions.',
                         'square side-on, upright.')
    figs = [
        ('contact', f'near arm swung back behind the hip, elbow slightly bent, {hand} behind the hip; far arm swung forward, {hand} in front of the body at belt height.',
         chest, 'near hip swung slightly forward with the near leg; belt level; body at middle height.',
         f'near leg forward, knee straight, heel down, toes up; far leg behind, knee slightly bent, on its toes; feet about {apart} px apart '
         f'({round(w["frac"] * 100)} percent of {his} standing height).'),
        ('down', f'near arm starting forward, {hand} level with the back of the hip; far arm starting back, {hand} at the front of the belt.',
         chest, 'lowest point of the cycle: hips drop a little, belt level.',
         'weight on the near leg, knee bent, foot flat; far leg lifting off its toes behind.'),
        ('passing', f'both arms hanging by the sides, mid-swing, near {hand} beside the hip.', side,
         'highest point of the cycle: hips straight above the standing foot.',
         'standing on the near leg, knee nearly straight; far knee lifted and swinging through beside it, far foot beside the near ankle; feet close together under the hips.'),
        ('contact, the mirror of 1', f'near arm swung forward, {hand} in front of the body at belt height; far arm swung back, mostly hidden behind the body, only its {hand} showing behind the hip.',
         back, 'far hip swung slightly forward with the far leg; belt level; body at middle height.',
         f'far leg forward (drawn partly behind the near leg), knee straight, heel down; near leg behind, knee slightly bent, on its toes; feet about {apart} px apart.'),
        ('down, the mirror of 2', f'near arm starting back, {hand} at the front of the belt; far arm starting forward.',
         back, 'lowest point: hips drop a little, belt level.',
         'weight on the far leg, knee bent, foot flat; near leg lifting off its toes behind.'),
        ('passing, the mirror of 3', f'both arms hanging by the sides, mid-swing.', side,
         'highest point: hips straight above the standing foot.',
         'standing on the far leg; near knee lifted and swinging through in front of it, near foot beside the far ankle.'),
    ]
    return (f'**Row {row}, walk cycle (6 figures, a seamless loop).** Strict side view. Near means closest to the viewer, far means furthest. '
            f'The arm opposite the forward leg is the forward arm. Figures 4 to 6 mirror 1 to 3 (near and far limbs swapped), never copies. '
            f'{HEAD}{sep}' + _figures(figs, sep) + f'{sep}All figures the same size. Every figure differs visibly from its neighbours in both the arms and the legs.{extra}')


def run_row(height_px: int, t: dict, he: str, his: str, row: int = 3, extra: str = '', hand: str = 'fist', lean: int = 15, sep: str = '\n') -> str:
    """The run row, body part by body part for each figure (see walk_row). The twist follows the arms, so it flips at push-off."""
    r = t['run']
    apart = round(r['frac'] * height_px)
    chest = f'leaning forward {lean} degrees, chest turned slightly (about 20 degrees) toward the viewer.'
    back = f'leaning forward {lean} degrees, back turned slightly (about 20 degrees) toward the viewer; same body and proportions.'
    side = f'leaning forward {lean} degrees, square side-on.'
    near_back = f'elbows bent 90 degrees. Near arm driven back, elbow behind the body, {hand} at the hip; far arm forward, {hand} up at chin height in front of the chest.'
    near_fwd = f'elbows bent 90 degrees. Near arm forward, {hand} up at chin height in front of the chest; far arm driven back, mostly hidden behind the body, elbow showing behind it.'
    passing = f'elbows bent 90 degrees, both arms passing the sides of the body, {hand}s at waist height.'
    figs = [
        ('contact', near_back, chest, 'near hip forward with the landing leg; body at middle height.',
         f'near foot lands ahead, knee slightly bent; far leg behind, knee bent, foot lifting; feet about {apart} px apart ({round(r["frac"] * 100)} percent of {his} standing height).'),
        ('down', passing, side, 'lowest point: hips drop over the landing foot.',
         'weight on the near leg, knee deeply bent, foot flat; far knee swinging forward, far foot tucked up behind.'),
        ('push-off', near_fwd, back, 'rising; far hip driving forward with the far knee.',
         'near leg straight behind, pushing off its toes; far knee driven forward and up to hip height.'),
        ('flight', near_fwd, back, 'highest point, about 10 px above the middle height.',
         'both feet off the ground: far knee forward and up, near leg trailing behind, bent.'),
        ('contact, the mirror of 1', near_fwd, back, 'far hip forward with the landing leg; body at middle height.',
         f'far foot (drawn partly behind the near leg) lands ahead; near leg behind, knee bent, foot lifting; feet about {apart} px apart.'),
        ('down, the mirror of 2', passing, side, 'lowest point: hips drop over the landing foot.',
         'weight on the far leg, knee deeply bent; near knee swinging forward, near foot tucked up behind.'),
        ('push-off, the mirror of 3', near_back, chest, 'rising; near hip driving forward with the near knee.',
         'far leg straight behind, pushing off its toes; near knee driven forward and up to hip height.'),
        ('flight, the mirror of 4', near_back, chest, 'highest point, about 10 px above the middle height.',
         'both feet off the ground: near knee forward and up, far leg trailing behind, bent.'),
    ]
    return (f'**Row {row}, run cycle (8 figures, a seamless loop).** Strict side view. Near means closest to the viewer, far means furthest. '
            f'The arm opposite the forward leg is the forward arm. Figures 5 to 8 mirror 1 to 4 (near and far limbs swapped), never copies. '
            f'{HEAD}{sep}' + _figures(figs, sep) + f'{sep}All figures the same size. Every figure differs visibly from its neighbours in both the arms and the legs.{extra}')


def halves() -> str:
    return ('**The second half of the cycle is the mirror of the first, never a copy:** in the first half the near leg (closest to the viewer) '
            'steps forward and the near arm swings back; in the second half the far leg steps forward, drawn partly behind the near leg, '
            'and the near arm swings forward across the side of the body while the far arm goes back, mostly hidden behind the body; '
            'the shoulders twist with it, so these figures show a little more of the back and the near shoulder blade.')


def profile_lock(he: str, his: str) -> str:
    return (f'**Hips stay in strict profile in every figure; the shoulders only twist a little against them (at most about 20 degrees), '
            f'never square to the viewer:** the chest shows slightly when the near arm is back, the back shows slightly when the near arm is forward. '
            f'The arm swing comes from the shoulder joint: when the near arm swings back it passes along the side of the body, behind the hip, not across the chest.')


# what the first half of a built pack shows, so the mirror can name it (from looking at the sheet)
HALF_NOTES = {
    'brakka': 'In the sheet the chest is turned slightly toward the viewer, the near arm (the big arm on the back edge of the body) is always '
              'back and the far arm is forward in front of the chest. ',
}


def halves_prompt(fid: str, kind: str, orig_arms: str | None = None) -> str:
    """A new image of only the second half of a cycle, each figure the mirror of one in the first half (for a pack whose halves repeat)."""
    name, he, his, hpx, look, wx, rx, hand, lean = PACKS[fid]
    orig_arms = HALF_NOTES.get(fid, '') if orig_arms is None else orig_arms
    n = (WALK_FRAMES if kind == 'walk' else RUN_FRAMES) // 2
    arm = (f'{his} {hand} out ahead of {his} chest at chin height' if kind == 'run' else f'{his} {hand} swinging forward to chest height')
    lift = ', the flight lift' if kind == 'run' else ''
    return (f'New image, do not edit the attached sheet: draw only {n} figures in one row, the second half of {name}\'s {kind} cycle in the attached '
            f'locomotion sheet. Same character ({look}), same art style, outline weight, shading and scale (standing height about {hpx} px). '
            f'Side view facing right, flat magenta (#FF00FF) background, one thin black ground line, equal spacing, nothing touching, no text, '
            f'no labels, no numbers, no shadows.\n\n'
            f'**Match the attached sheet\'s {kind} figures exactly in rendering: the same smoothness and amount of surface detail, the same '
            f'line weight, the same colours and the same proportions (head size, limb thickness). Add no new details, textures, wraps or '
            f'armour that the sheet\'s figures do not have.** These figures are shown in turn with the sheet\'s, so any difference flickers.\n\n'
            f'New figure 1 is the mirror of figure 1 of the sheet\'s {kind} row, new figure 2 the mirror of figure 2, and so on up to {n}. '
            f'Mirror means the same leg shapes, body height{lift} and lean, but every limb swapped:\n'
            f'- Legs: the leg that is forward in the original is now behind and the one behind is forward. The forward leg is now the far leg '
            f'(further from the viewer), drawn partly hidden behind the near leg.\n'
            f'- Arms: {orig_arms}In the new figures the near arm (closest to the viewer, fully visible) swings forward, {arm}, and the far arm '
            f'is back, mostly hidden behind {his} body with only the elbow and {hand} showing behind the hip.\n'
            f'- Torso: the shoulders turn about 20 degrees away from the viewer, following the near shoulder forward, so more of {his} back and '
            f'the near shoulder blade show and less of the chest. Hips stay side-on, the head stays in profile facing right.\n\n'
            f'Check every figure before finishing: the near arm is in front of the body, the back is visible, and it is not a copy of the original.')


# ---- measuring a built pack ----

def _colour(fid: str, d: dict, names: list[str]):
    import numpy as np
    from PIL import Image
    out = []
    for n in names:
        f = d['frames'][n]
        a = np.array(Image.open(ROOT / 'assets' / 'characters' / fid / 'frames' / f'{f["image"]}.png').convert('RGBA')).astype(int)
        out.append((a, f['anchor']))
    H = max(a.shape[0] for a, _ in out) * 2 + 40
    W = max(a.shape[1] for a, _ in out) * 3
    res = []
    for a, (ax, ay) in out:
        m = np.zeros((H, W, 4), int)
        oy, ox = H - 20 - int(round(ay)), W // 2 - int(round(ax))
        m[oy:oy + a.shape[0], ox:ox + a.shape[1]] = a
        res.append(m)
    return res


def half_ratio(fid: str, d: dict, names: list[str]) -> float | None:
    """Colour change between frame i and i + n/2 over the change between neighbours (inside both outlines, anchors aligned).
    Side on, a mirrored half keeps the outline and swaps which limb is in front, so only the colour shows it."""
    import numpy as np
    n = len(names)
    if n < 4 or n % 2:
        return None
    ims = _colour(fid, d, names)

    def diff(a, b):
        both = (a[..., 3] > 128) & (b[..., 3] > 128)
        return float(np.abs(a[..., :3] - b[..., :3])[both].mean())
    pair = np.mean([diff(ims[i], ims[i + n // 2]) for i in range(n // 2)])
    nb = np.mean([diff(ims[i], ims[(i + 1) % n]) for i in range(n)])
    return float(pair / max(nb, 1e-6))


def _masks(fid: str, names: list[str]):
    import numpy as np
    from PIL import Image
    d = json.loads((ROOT / 'data' / 'frames' / f'{fid}.json').read_text())
    ims = []
    for n in names:
        f = d['frames'][n]
        a = np.array(Image.open(ROOT / 'assets' / 'characters' / fid / 'frames' / f'{f["image"]}.png').convert('RGBA'))[:, :, 3] > 40
        ims.append((a, f['anchor']))
    H = max(a.shape[0] for a, _ in ims) * 2 + 40
    W = max(a.shape[1] for a, _ in ims) * 3
    out = []
    for a, (ax, ay) in ims:   # place every frame on one canvas with the anchors aligned, as the game draws them
        m = np.zeros((H, W), bool)
        oy, ox = H - 20 - int(round(ay)), W // 2 - int(round(ax))
        m[oy:oy + a.shape[0], ox:ox + a.shape[1]] = a
        out.append(m)
    return d, out


def motion(fid: str) -> dict[str, dict]:
    """Per locomotion cycle: arm/torso change per frame, leg-spread range and drawn step (x standing height), and target step / drawn step."""
    import numpy as np
    d = json.loads((ROOT / 'data' / 'frames' / f'{fid}.json').read_text())
    t = fighter_targets(fid)
    res: dict[str, dict] = {}
    for pose, kind in (('walk1', 'walk'), ('run1', 'run')):
        cyc = d['poses'].get(pose, {}).get('cycle')
        if not cyc or len(cyc['frames']) < 2:
            continue
        _, ms = _masks(fid, cyc['frames'])
        ys = np.nonzero(ms[0].any(1))[0]
        top, bot = ys.min(), ys.max()
        h = bot - top
        band = slice(int(top + 0.22 * h), int(top + 0.60 * h))
        arm = float(np.mean([(ms[i][band] ^ ms[(i + 1) % len(ms)][band]).sum() / max(1, ms[i][band].sum()) for i in range(len(ms))]))
        spreads = []
        for m in ms:
            yy = np.nonzero(m.any(1))[0]
            legs = m[int(yy.max() - 0.12 * (yy.max() - yy.min())):yy.max() + 1]
            cols = np.nonzero(legs.any(0))[0]
            spreads.append((cols.max() - cols.min()) / h)
        leg_range = max(spreads) - min(spreads)
        drawn = max(spreads) - 0.5 * min(spreads)          # widest spread less about one foot length, x standing height
        res[kind] = {'arm': arm, 'legs': leg_range, 'drawn': drawn, 'target': t[kind]['frac'], 'stride_ratio': t[kind]['frac'] / max(drawn, 1e-6),
                     'half': half_ratio(fid, d, cyc['frames'])}
    return res


# fighters whose walk and run come from tools/rig_locomotion.py (one figure cut into parts and animated)
RIG_BUILT = {'brakka'}


def gate(fid: str) -> tuple[list[str], list[str]]:
    """pack_check's motion gate: (failures, warnings)."""
    floating = fid in FLOATING
    errs: list[str] = []
    warns: list[str] = []
    for kind, m in motion(fid).items():
        a = f'{kind}: arms and torso change {m["arm"]:.0%} per frame'
        (errs if m['arm'] < ARM_FAIL else warns if m['arm'] < ARM_WARN else []).append(a + f' (needs {ARM_WARN:.0%}+; frozen arms)')
        if floating:
            continue  # a glide has no steps
        lg = f'{kind}: leg spread varies {m["legs"]:.2f} x height across the cycle'
        (errs if m['legs'] < LEG_FAIL else warns if m['legs'] < LEG_WARN else []).append(lg + f' (needs {LEG_WARN}+; the legs never pass, a shuffle)')
        if m['half'] is not None and fid not in RIG_BUILT:   # a rig-built cycle mirrors by construction (far limbs = near limbs)
            hf = f'{kind}: second half {m["half"]:.2f} of a frame change from the first'
            (errs if m['half'] < HALF_FAIL else warns if m['half'] < HALF_WARN else []).append(
                hf + f' (needs {HALF_WARN}+; the halves repeat, so the same leg leads every step)')
        st = f'{kind}: drawn step {m["drawn"]:.2f} x height vs target {m["target"]:.2f} ({m["stride_ratio"]:.1f}x short)'
        (errs if m['stride_ratio'] > STRIDE_FAIL else warns if m['stride_ratio'] > STRIDE_WARN else []).append(st + ' (feet slide)')
    if errs or warns:
        warns.append('motion: re-roll prompt in docs/art/LOCOMOTION-PATCHES.md (python3 tools/locomotion.py --patches)')
    return errs, warns


# built packs: (name, pronouns, sheet standing height px, look for the patch prompt, extra line for walk, extra line for run, hand, run lean)
PACKS = {
    'brakka': ('Brakka', 'he', 'his', 402, 'a towering living stone golem: cracked grey-brown stone blocks, bald stone head with a heavy brow and a scowl, '
               'huge stone fists, a ragged brown cloth kilt held by a thick knotted rope belt, bare stone feet; heavy and rooted, knees bent', '', '', 'fist', 15),
    'kael': ('Kael', 'he', 'his', 360, 'a young wandering air monk: short dark messy hair, brown tunic with teal trim and sash, a long pale scarf with a teal '
             'stripe that trails behind him, loose tan trousers, wrapped forearms, dark shoes', ' The scarf trails behind and sways with each step.',
             ' The scarf streams straight back and ripples differently in every frame.', 'fist', 15),
    'tide': ('Tide', 'she', 'her', 360, 'a calm water healer: long braid, deep-blue (#2F7FD0) wrap tunic with pale-aqua wave-pattern trim, loose pale trousers, '
             'wrapped forearms, soft grey boots, a long flowing wave ribbon from the upper back', ' Open hands loose; the ribbon sways in a smooth wave.',
             ' The ribbon streams straight back and ripples differently in every frame.', 'open hand', 25),
}


def write_patches() -> None:
    out = ['# Locomotion patches: walk and run re-rolls\n',
           'Generated by `python3 tools/locomotion.py --patches` from the motion gate in `tools/pack_check.py` (principles: `docs/art/SPRITE-REVIEW.md`). '
           'Do not edit by hand. One Gemini image per fighter, made in the chat that drew the fighter (attach the model sheet again), saved as '
           '`assets/vendor/gemini-<fighter>/patch-locomotion.jpg`. Then point the builder\'s walk and run frames at it, set the cycle `step` to the '
           '`frame_step` values below, and run `pack_check` (0 failures, no motion warnings) and the playtest video.\n',
           '| Fighter | Gate | Walk step target | Run step target | `step` walk / run |', '|---|---|---|---|---|']
    briefs = []
    for fid, (name, he, his, hpx, look, wx, rx, hand, lean) in PACKS.items():
        errs, warns = gate(fid)
        t = fighter_targets(fid)
        status = 'fail' if errs else 'warn' if warns else 'pass'
        out.append(f'| {name} | {status} | {t["walk"]["frac"]:.2f} x height | {t["run"]["frac"]:.2f} x height | {t["walk"]["frame_step"]:.1f} / {t["run"]["frame_step"]:.1f} |')
        if status == 'pass':
            continue
        body = (f'Patch: redraw only the walk and run cycles. Same character as the attached {name} model sheet ({look}), same art style, outline weight, '
                f'shading and figure scale as before (standing height about {hpx} px). Strict side view facing right, flat magenta (#FF00FF) background, no text, '
                f'no labels, no numbers, no cast shadows, no effects. Outfit lock: exactly the model sheet.\n'
                f'Draw **two rows**, every figure standing on its row\'s thin black ground line, equal spacing, nothing touching.\n'
                + walk_row(hpx, t, he, his, row=1, extra=wx, hand=hand) + '\n' + run_row(hpx, t, he, his, row=2, extra=rx, hand=hand, lean=lean))
        why = '; '.join(errs + warns)
        briefs.append(f'## {name}\n\nWhy: {why}.\n\nSave as `assets/vendor/gemini-{fid}/patch-locomotion.jpg`.\n\n```text\n{body}\n```\n')
    for fid in sorted(FLOATING):
        out.append(f'| {fid.capitalize()} | glide (arms only) | n/a | n/a | timed |')
    (ROOT / 'docs' / 'art' / 'LOCOMOTION-PATCHES.md').write_text('\n'.join(out) + '\n\n' + '\n'.join(briefs))
    print('docs/art/LOCOMOTION-PATCHES.md', len(briefs), 'patches')


def main() -> None:
    args = sys.argv[1:]
    if len(args) == 3 and args[0] == '--halves':
        print(halves_prompt(args[1], args[2]))
        return
    if args == ['--patches']:
        write_patches()
        return
    if args:
        for fid in args:
            for kind, m in motion(fid).items():
                print(f'{fid:7s} {kind:4s}{" (glide)" if fid in FLOATING else ""} arms {m["arm"]:4.0%}  legs {m["legs"]:.2f}  drawn step {m["drawn"]:.2f} vs target {m["target"]:.2f}  ({m["stride_ratio"]:.1f}x)')
        return
    print('fighter  walk step (x h)  run step (x h)  run steps/s  walk/run frame step (px)')
    for p in sorted((ROOT / 'data' / 'characters').glob('*.json')):
        t = fighter_targets(p.stem)
        print(f'{p.stem:8s} {t["walk"]["frac"]:15.2f} {t["run"]["frac"]:15.2f} {t["run"]["steps_s"]:12.2f}  {t["walk"]["frame_step"]:.1f} / {t["run"]["frame_step"]:.1f}')


if __name__ == '__main__':
    main()
