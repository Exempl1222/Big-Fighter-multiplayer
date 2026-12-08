"""Write docs/art/TIDE-PROMPTS.md: the Gemini prompts for Tide's sprite sheets, with exact limb positions from the rig.

Offline tool (stdlib only):  python3 tools/tide_prompts.py

Same method as tools/pyra_prompts.py (positions come from tools/pose_spec.py maths, in sheet pixels = game px x 4), but Tide
walks and runs on the ground, so there is no hover: every pose stands on the ground line. Her walk and run are hand-written
cycles; every other pose Tide's moves use (data/characters/tide.json) is numbered from the rig.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pose_spec as ps  # noqa: E402


def short_dir(a: float) -> str:
    a = ps.norm(a)
    s, side = abs(a), ('forward' if a >= 0 else 'back')
    if s <= 15: return 'down'
    if s <= 40: return f'down, slightly {side}'
    if s <= 70: return f'down-{side}'
    if s <= 110: return f'level {side}'
    if s <= 140: return f'up-{side}'
    if s <= 165: return f'steep up-{side}'
    return 'straight up'


def line(name: str) -> str:
    pose = ps.rig['poses'][name]
    w = ps.solve(pose)
    t = ps.norm(pose.get('torso', 0))
    lean = 'upright' if abs(t) < 5 else (f'leaning forward {abs(round(t))} deg' if t < 0 else f'leaning back {abs(round(t))} deg') if abs(t) <= 100 else f'rotated {abs(round(t))} deg'

    def px(v: float) -> int:
        return round(v * 4)

    parts = [lean]
    for label, up, low in (('front', 'armFrontUpper', 'armFrontLower'), ('back', 'armBackUpper', 'armBackLower')):
        x, y = ps.tip(w, low)
        parts.append(f'{label} arm {short_dir(w[up][2])} then forearm {short_dir(w[low][2])}, hand {px(x):+d} px forward and {px(y)} px above the ground line')
    for label, up, low in (('front', 'legFrontUpper', 'legFrontLower'), ('back', 'legBackUpper', 'legBackLower')):
        x, y = ps.tip(w, low)
        parts.append(f'{label} leg {short_dir(w[up][2])} then shin {short_dir(w[low][2])}, foot {px(x):+d} px forward and {px(y)} px above the ground line')
    return '; '.join(parts)


OVERRIDE = {  # the rig's numbers for a body turned over are meaningless on a drawing; these are hand-written
    'lying': 'flat on her back on the ground line, head to the left, legs straight to the right, one arm across the chest, the ribbon spread beneath her, eyes shut',
    'fallBack': 'knocked backwards through the air, body tilted back about 50 degrees, both arms thrown out behind her, legs trailing forward and up, ribbon flaring, eyes shut, about 60 px clear of the line',
    'crouch': 'deep crouch for picking something up: knees bent, torso leaning forward 25 degrees, head up, front hand reaching down and forward toward the ground, back hand trailing, ribbon draped forward',
}


def numbered(names: list[str]) -> str:
    return '\n'.join(f'> {i}) **{n}**: {OVERRIDE[n] if n in OVERRIDE else line(n)}.' for i, n in enumerate(names, 1))


COMMON = (
    'Same character as the attached Tide model sheet: identical face, long braid, deep-blue (#2F7FD0) wrap tunic with pale-aqua (#BFE6FF) wave-pattern trim, '
    'loose pale trousers, wrapped forearms, soft boots, long flowing wave ribbon from the upper back. '
    'Same art style, outline weight and shading, and the **same figure scale as the attached Kael guard-stance reference** (standing height about 360 px). '
    'Strict side view facing right, flat magenta (#FF00FF) background, no text, no labels, no cast shadows. '
    '**No water, ice, droplets, glow or magic effects anywhere** (the game adds them): her hands are bare, open palms with fingers together unless a pose says otherwise. '
    '"Forward" is the direction she faces. Every row has its own thin black ground line, feet on it unless a pose says otherwise; equal spacing, nothing touching. '
    'Smooth curves, calm and flowing, never sharp or aggressive.'
)

A = f'''> {COMMON}
> Draw **three rows**.
> **Row 1, idle (1 figure) and jump (3 figures):**
{numbered(['idle'])}
> Jump: 2) **jump rise**: launching upward, body stretched tall, arms swept down and back, ribbon dragged down, knees just leaving the ground. 3) **jump apex**: tucked, lead knee higher, arms flowing out for balance, ribbon level. 4) **jump fall**: legs reaching down, arms raised a little, ribbon streaming upward.
> **Row 2, walk cycle (6 figures):** upright, calm and fluid, a graceful walk with a slight forward lean. Frames in order: right foot contact, down, passing (legs together), up, left foot contact, passing. Arms swing opposite to the legs, open hands loose. The ribbon sways in a smooth wave across the six frames (a seamless loop).
> **Row 3, run cycle (8 figures):** torso leaning forward 25 degrees, arms pumping bent with open hands. Frames in order: contact, down, push-off, flight, contact on the other foot, down, push-off, flight. The ribbon streams straight back and ripples differently in every frame (a seamless loop).'''

B = f'''> {COMMON}
> Draw **three rows**.
> **Row 1 (7 figures, one pose each, in this order):**
{numbered(['defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'throwRelease'])}
> **Row 2, get-up roll (5 figures):** she curls into a tight ball for a forward somersault: knees to chest, arms wrapped round the shins, chin tucked, the ribbon folded round her. Five different tucked poses of the ball turning forward, the centre of the ball about 100 px above the line, nothing below the line. No rotation of the whole picture: each figure is drawn upright and I will rotate it. Keep the ribbon on the same side in all five.'''

C = f'''> {COMMON}
> **This is an update to Tide's sprites.** Four of her poses are now Tide-only (they replace the generic brawler poses she shared with other fighters; do not also draw the old `palmDown` or `kickHit`): `waveSweep`, `tideKick`, `ribbonPush`, `wallRaise`. Redraw those four in her flowing style; everything else on this sheet is the pose she already uses. The new four are marked **UPDATED**.
> Draw **four rows**, one pose per figure, in this order. Numbers are sheet pixels measured **from the body centre line and the ground line**; "forward" is the direction she faces.
> **Row 1, basics:**
{numbered(['punchWind'])}
> 2) **waveSweep** (UPDATED, replaces the generic palm strike): her first strike is one flowing wave: front palm sweeping up and forward in a smooth rising arc, back arm trailing behind like the tail of the wave, torso swept forward, wide soft stance. {line('waveSweep')}.
> 3) **tideKick** (UPDATED, replaces the generic front kick): a curved kick, the whole body drawn as one S-curve: torso leaning back, kicking leg lifted with the foot flicking up at the end like a wave breaking, back arm swinging out behind. {line('tideKick')}.
> 4) **ribbonPush** (UPDATED, replaces the shared two-palm push): the finisher is a rolling crest: front palm driven forward at chest height, back arm raised high and curling forward overhead like a wave about to break, deep forward stance, the ribbon whipping forward. {line('ribbonPush')}.
> 5) **recoverHigh**: {line('recoverHigh')}.
> 6) **recoverLow**: {line('recoverLow')}.
> **Row 2, movement attacks:**
{numbered(['dash', 'lunge', 'sweepKick'])}
> **Row 3, control specials (body only, no water or ice):**
{numbered(['grabReach', 'palmPull', 'pushGather', 'pushPalms'])}
> **Row 4, ground and sky specials:**
{numbered(['kneel', 'groundRaise', 'castUp', 'recoverRaise'])}
> 5) **wallRaise** (UPDATED, Ice Wall, replaces the shared ground raise): both palms held up and out in front like pressing a wall of ice upward: forearms vertical, palms facing forward, knees bent, stance set, the ribbon lifting. {line('wallRaise')}.
> For `waveSweep`, `tideKick`, `ribbonPush`, `pushPalms` and `palmPull` the leading hand or foot must reach the stated forward distance exactly: the game's hitbox is drawn there. Palms are open and face the way the limb points.'''

R = f'''> {COMMON}
> **Outfit lock (the previous attempt drifted, match the attached finished sheets exactly):** long deep-blue tunic that reaches mid-thigh with the pale-aqua wave pattern along the hem, white fur collar and cuffs, pale blue-white loose trousers (**not tan, not cream**), **grey** soft boots (**not brown**), grey-green sash with one small brown pouch on the hip, wrapped forearms, one long black braid over the shoulder, long pale-aqua ribbon from the upper back. Black hair, same face as the attached sheets. Same line weight as the attached sheets. **No glow, halo or soft edge around the figures: crisp outlines straight onto the flat magenta.**
> Draw **two rows**, one thin black ground line under each, feet on it unless a pose says otherwise. Standing height about 360 px (every number below is in pixels at that scale); the attached sheets are drawn larger, so scale them down to this.
> **Row 1, reactions and carry (7 figures, in this order):**
{numbered(['defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'throwRelease'])}
> **Row 2, two redraws (2 figures):**
> 1) **tideKick**: a flowing kick, the whole body one S-curve: torso leaning back, kicking leg lifted forward with the shin at **waist height, not higher**, foot flicking up at the end like a wave breaking, back arm swinging out behind. **Open palms, no fists.** {line('tideKick')}.
> 2) **wallRaise**: both palms lifted high and out in front as if pressing a wall of ice upward: **forearms vertical, palms facing forward at head height, hands higher than her shoulders**, knees bent, stance set wide, the ribbon lifting. It must look clearly different from a plain two-palm push at chest height. {line('wallRaise')}.'''

OUT = Path(__file__).resolve().parent.parent / 'docs/art/TIDE-PROMPTS.md'
OUT.write_text(f'''# Tide: Gemini prompts (water healer, grounded)

Generated by `python3 tools/tide_prompts.py`; the numbers come from the rig (`tools/pose_spec.py`). Same method as `PYRA-PROMPTS.md`.
Attach to **every** prompt: Tide's model sheet and the Kael guard-stance sheet (`assets/vendor/gemini-kael/sheet-8.jpg`) for scale.

**Model sheet first.** Use the look prompt in `nano-banana-brief.md` ("Tide in rig format", Prompt 1): deep blue (#2F7FD0) wrap tunic with
pale-aqua (#BFE6FF) wave trim, loose pale trousers, wrapped forearms, soft boots, long braid, flowing wave ribbon from the upper back.
Keep the best side view as the anchor. Tide is 90 px tall in game, so about 360 px on a sheet (Kael's reference is 350 px: close enough,
the build script normalises scale per sheet). Blue on blue stages are the risk: check the water-heavy backdrops first.

Her set uses 36 distinct poses plus the cycles and roll. Four are Tide-only after the update (`waveSweep`, `tideKick`, `ribbonPush`, `wallRaise`). **Do not draw the generic `palmDown` or `kickHit`: no Tide move uses them any more** (`waveSweep` also serves her jump attack, `ribbonPush` also serves Tide Push). `pushPalms` (Tidal Wave) and `groundRaise` (Ice Pillars) stay, because those specials still use them; keep them clearly different from `wallRaise` (both palms forward at chest height vs both palms lifting a wall upward). Poses with no art borrow the nearest frame (`todo` in the data file).

## Sheet A: idle, jump, walk and run (18 figures)
{A}

## Sheet B: reactions, carry and roll (12 figures)
{B}

## Sheet C: attacks and specials, with four updated Tide poses (18 figures)
{C}

## Re-roll prompt (one image: sheet B row 1 plus `tideKick` and `wallRaise`)
Attach: Tide's model sheet, the finished Sheet A and Sheet C, and the Kael scale reference.
{R}

## How the basic movements map (what I wire when the art arrives)

| Basic movement | Game state | Art | Wiring |
|---|---|---|---|
| Idle | `idle` | Sheet A row 1, figure 1 | by pose name |
| Walk (grounded, also depth) | `walk` | Sheet A row 2, 6 frames | cycle by tick (`WALK` in `tools/build_frames.py`) |
| Run | `run`, `runAttack` start | Sheet A row 3, 8 frames | cycle at a faster tick |
| Jump rise / apex / fall | `jump` (one rig pose today) | Sheet A row 1, figures 2 to 4 | frame chosen by vertical speed: small client hook |
| Block, hurt, fall, lying, KO | `defend`, `hurt`, `fall`, `lying`, `ko` | Sheet B row 1 | by pose name |
| Get up | `getUp` (crouch then idle) | `crouch` then idle | by pose name |
| Pick up an item | `pick` | `crouch` then `holdOverhead` | by pose name |
| Throw | `throw` | `holdOverhead` then `throwRelease` | by pose name |
| Get-up roll | `getUpRoll` | Sheet B row 2, 5 tucks | turned through the five roll angles, as Kael |
| Basics | `attack1` to `attack3`, `runAttack`, `jumpAttack` | Sheet C rows 1, 2, 3 | by pose name (`waveSweep`, `tideKick`, `ribbonPush`, `lunge`, `dash`) |
| Specials | undertow, icePillars, iceWall (`wallRaise`), tidalWave, geyser | Sheet C rows 3, 4 | by pose name; water and ice are separate effect sprites |

Cross-cutting: every frame is anchored to the sheet's **ground line**; the game's shadow stays on the floor; `lying` and the roll sit on the line.
Not covered, and needing no art: turning (facing flips), landing, stopping a run.
''')
print(OUT)
