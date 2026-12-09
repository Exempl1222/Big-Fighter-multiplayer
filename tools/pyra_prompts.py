"""Write docs/art/PYRA-PROMPTS.md: the Gemini prompts for Pyra's sprite sheets, with exact limb positions from the rig.

Offline tool (stdlib only):  python3 tools/pyra_prompts.py

Pyra floats and glides (no walk or run), so locomotion is hand-written as hover and glide cycles; every combat pose uses the
rig's exact positions (tools/pose_spec.py maths) in sheet pixels (game px x 4) with her hover height added to the feet.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pose_spec as ps  # noqa: E402
import locomotion as loco  # noqa: E402  (profile lock shared with the grounded briefs: docs/art/SPRITE-REVIEW.md)

HOVER = 40  # sheet px (10 game px) her feet float above the ground line in every airborne-by-design pose
SHORT = {  # direction words for the compact line
    'hanging straight down': 'down', 'straight up': 'straight up',
}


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


def line(name: str, floats: bool = True) -> str:
    pose = ps.rig['poses'][name]
    w = ps.solve(pose)
    t = ps.norm(pose.get('torso', 0))
    lean = 'upright' if abs(t) < 5 else (f'leaning forward {abs(round(t))} deg' if t < 0 else f'leaning back {abs(round(t))} deg') if abs(t) <= 100 else f'rotated {abs(round(t))} deg'

    def px(v: float) -> int:
        return round(v * 4)

    parts = [lean]
    for label, up, low, h in (('front', 'armFrontUpper', 'armFrontLower', 'armFrontLower'), ('back', 'armBackUpper', 'armBackLower', 'armBackLower')):
        x, y = ps.tip(w, h)
        parts.append(f'{label} arm {short_dir(w[up][2])} then forearm {short_dir(w[low][2])}, hand {px(x):+d} px forward and {px(y) + (HOVER if floats else 0)} px above the ground line')
    for label, up, low in (('front', 'legFrontUpper', 'legFrontLower'), ('back', 'legBackUpper', 'legBackLower')):
        x, y = ps.tip(w, low)
        lift = px(y) + (HOVER if floats else 0)
        parts.append(f'{label} leg {short_dir(w[up][2])} then shin {short_dir(w[low][2])}, foot {px(x):+d} px forward and {lift} px above the ground line')
    return '; '.join(parts)


GROUNDED = {'hurt', 'fallBack', 'lying'}  # no hover: she is hit, airborne from a hit, or down
OVERRIDE = {  # the rig's numbers for a body turned over are meaningless on a drawing; these are hand-written
    'lying': 'flat on her back on the ground line, head to the left, legs straight to the right, one arm across the chest, the coat spread beneath her, eyes shut',
    'crouch': 'low hover for picking something up: knees drawn up, torso leaning forward 20 degrees, head up, front hand reaching down and forward toward the ground, back hand trailing, coat hem draped forward, feet 40 px above the line',
    'fallBack': 'knocked backwards through the air, body tilted back about 50 degrees, both arms thrown out behind her, legs trailing forward and up, coat flaring, eyes shut, about 60 px (not 40) clear of the line',
}


def numbered(names: list[str], floats: bool = True) -> str:
    return '\n'.join(f'> {i}) **{n}**: {OVERRIDE[n] if n in OVERRIDE else line(n, floats and n not in GROUNDED)}.' for i, n in enumerate(names, 1))


COMMON = (
    'Same character as the attached Pyra model sheet: identical face, short messy dark-green hair with green gradient tips and flame-shaped tufts, '
    'emerald brocade long coat with gold filigree trim and emerald gems, high stand collar, bell sleeves, slim dark-green trousers, brown ankle boots. '
    'Same art style, outline weight and shading, and the **same figure scale as the attached Kael guard-stance reference** (standing height about 350 px). '
    'Strict side view facing right, flat magenta (#FF00FF) background, no text, no labels, no cast shadows. '
    '**No fire, glow, sparks or magic effects anywhere** (the game adds them): her hands are bare and relaxed, open with fingers slightly curled. '
    '"Forward" is the direction she faces. Every row has its own thin black ground line; equal spacing, nothing touching.'
)
FLOAT = (
    '**She floats.** In every pose except hurt, knocked down, lying and held, her boots hang free of the ground line: '
    f'**{HOVER} px above the line** (the exact heights below already include this). The gap must be visible. Legs hang loosely together, toes pointing down, never in a walking or running stride.'
)

A = f'''> {COMMON}
> {FLOAT}
> Draw **three rows**.
> **Row 1, hover idle (4 figures):** upright, arms relaxed at her sides with open hands, palms turned slightly up at hip height, feet {HOVER} px above the line, legs together and straight. Frame 1 lowest ({HOVER} px), frame 2 {HOVER + 8} px with the coat hem swaying forward, frame 3 highest ({HOVER + 16} px) with the hem swaying back, frame 4 {HOVER + 8} px. Hair and coat tails move gently, nothing else changes.
> **Row 2, slow glide (6 figures, replaces the walk):** upright, leaning forward 8 degrees, gliding forward without stepping. Legs together, trailing slightly behind, one knee relaxed alternately, feet {HOVER} px above the line. {loco.profile_lock('she', 'her')} Arms sway from the shoulder in a slow counter-swing, hands open, the lead hand drifting forward of the hip as the other drifts back, in a different place in every frame. The coat hem and sleeves ripple in a smooth wave across the six frames (a seamless loop).
> **Row 3, fast glide (6 figures, replaces the run, and it is aggressive):** a low, fast, predatory flight. Body pitched forward **55 degrees**, almost horizontal, feet {HOVER + 20} px above the line trailing straight behind at the same angle, legs together. **Lead arm thrust straight forward like a lance, hand open, fingers spread, palm forward; the other arm swept back along the body.** Swap which arm leads on frames 4 to 6, the swap coming from the shoulder: **shoulders and hips stay in strict profile, never turned toward the viewer.** Head up and locked on the target, teeth bared, a furious scowl. Coat tails and sleeves whipping straight back, hair swept flat. The coat and hair ripple differently in every frame (a seamless loop).'''

B = f'''> {COMMON}
> {FLOAT} (Hurt and lying frames rest on the ground line.)
> Draw **three rows**.
> **Row 1 (7 figures, one pose each, in this order):**
{numbered(['idle', 'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead'])}
> `hurt`: the numbers are measured from the ground line with her feet on it (she is hit out of the air and her boots touch down).
> **Row 2, jumping and rising (6 figures; her hover height is drawn in, the game adds the jump height):**
> 1) **jump rise**: launching upward, body stretched tall and upright, arms swept down and slightly back, coat tails dragged down below her, hair pulled down, legs together and straight, feet 40 px above the line.
> 2) **jump apex**: weightless, upright, arms floating out to the sides and slightly up, hands open, coat tails and hair drifting level, legs together, one knee slightly bent.
> 3) **jump fall**: drifting down, upright, arms raised a little, coat tails and hair streaming upward, legs together and straight, toes pointed.
> 4, 5, 6) **get up, floating**: she lifts off the ground and rights herself. 4) still horizontal, flat on her back but hovering 20 px above the line, head to the left, coat hanging down; 5) tilted about 45 degrees, head raised, arms trailing; 6) upright, 40 px above the line, coat settling, hands open at her sides.
> **Row 3, get-up roll (5 figures):** she curls into a tight hovering ball for a forward somersault: knees to chest, arms wrapped round the shins, chin tucked, the coat folded around her. Five different tucked poses of the ball turning forward (five distinct leg and coat arrangements), the centre of the ball {HOVER + 60} px above the line. No rotation of the whole picture: each figure is drawn upright and I will rotate it.'''

C = f'''> {COMMON}
> {FLOAT}
> **She is a mage: every attack is a casting gesture, never a punch or a kick.** Hands are open with fingers spread or curled round a gathered flame, palms are the striking surface, and her legs only trail and balance. Her feet never touch the ground.
> Draw **four rows**, one pose per figure, in this order. Numbers are sheet pixels measured **from the body centre line and the ground line**; "forward" is the direction she faces.
> **Row 1, basic attacks (attack 1, 2 and 3 all start from the gather):**
{numbered(['orbHold', 'windPalm', 'grabReach', 'pushGather', 'pushPalms', 'throwRelease'])}
> `orbHold`: both hands cupped round an empty ball-shaped space at chest height (the game puts the flame there). `windPalm`: one open palm thrust forward. `grabReach`: both hands clawed forward as if seizing something, body lunged. `pushPalms`: both palms pushed forward together, the finisher blast.
> **Row 2, charge and fire specials (body only, no flames):**
{numbered(['cast', 'castUp', 'powerFlex', 'powerBurst', 'palmDown', 'groundRaise', 'kneel'])}
> **Row 3, movement attacks:**
{numbered(['flameLash', 'flameSweep', 'dive', 'dash', 'lunge', 'slashWide'])}
> `flameLash`: a low forward lash of the front arm, body pitched hard forward. `flameSweep`: swept very low, body almost flat, front arm skimming the ground line.
> **Row 4, items:**
{numbered(['handsToHead', 'spreadArms'])}
> For `windPalm`, `pushPalms`, `grabReach`, `lunge` and `flameLash` the leading hand must reach the stated forward distance exactly: the game's hitbox is drawn there. For `slashWide`, `lunge` and `dive` the front hand holds a weapon in the game: draw it as a loose closed fist, thumb on top, without the weapon.'''

OUT = Path(__file__).resolve().parent.parent / 'docs/art/PYRA-PROMPTS.md'
OUT.write_text(f'''# Pyra: Gemini prompts (green flame mage who floats)

Generated by `python3 tools/pyra_prompts.py`; the numbers come from the rig (`tools/pose_spec.py`). Attach to **every** prompt: Pyra's model sheet and the Kael guard-stance sheet (`assets/vendor/gemini-kael/sheet-8.jpg`) for scale.

Design (from the reimagined sheet): short messy dark-green hair with flame tufts and green gradient tips, brown eyes, emerald brocade long coat with gold filigree and emerald gems, high collar, bell sleeves, slim dark trousers, brown ankle boots; green fire in her palms. **She floats and glides: no walking or running.**

## Sheet A: hover and glide (16 figures)
{A}

## Sheet B: reactions, jumping, rising and roll (18 figures)
{B}

## Sheet C: attacks, specials, weapon and item poses (21 figures)
{C}

## Sheet D: defend with the green magic shield (3 figures, one row)
> Same character as the attached Pyra model sheet: identical face, short messy dark-green hair with green gradient tips and flame-shaped tufts, emerald brocade long coat with gold filigree trim, high stand collar, bell sleeves, slim dark-green trousers, brown ankle boots. Same art style and outline weight, and the **same figure scale as the attached Kael guard-stance reference** (standing height about 350 px). Strict side view facing right, flat magenta (#FF00FF) background, no text, no labels, no cast shadows. One thin black ground line under the row; equal spacing, nothing touching it.
> **She floats**: boots hang free of the ground line, **40 px above it**, legs together, toes pointing down.
> Draw **three figures** of the same block, left to right: 1) **raise**, 2) **hold**, 3) **impact**. Each is a mage warding, not a boxer guarding: both open palms held out in front, fingers spread, forearms crossed or parallel at chest height, body leaning back 6 degrees, eyes narrowed, coat blown back.
> The **green magic shield is drawn in the art** this time: a translucent emerald hexagon-patterned energy barrier, a tall vertical oval about 330 px high and 110 px thick, centred **120 px forward of her body centre line**, its near face touching her palms. Glowing pale-green (#C8FFD4) rim, deeper emerald (#2ECC71) core fading to transparent, faint hex-cell lines, a few small green sparks. It must sit on its own colour (no magenta showing through it is fine, but keep it clearly greener and brighter than the background).
> 1) **raise**: shield half-formed, a thin ring of light about 60 px wide just forming at the palms. 2) **hold**: shield full size and steady, calm glow. 3) **impact**: shield full size and flared bright, ripples spreading from a point at chest height, her sleeves and hair blown back, leaning back 10 degrees.
> Keep the shield **separate from her silhouette**: no part of her body or coat hidden behind it, so the game can draw her and the shield apart if needed.

## How the basic movements map (what I wire when the art arrives)

| Basic movement | Game state | Art | Wiring |
|---|---|---|---|
| Idle | `idle` | Sheet A row 1, 4 hover frames | cycle by tick, small vertical bob, shadow stays on the ground |
| Walk (4.2 px/tick, also depth) | `walk` | Sheet A row 2, 6 slow-glide frames | cycle; frames show no steps, so feet never plant |
| Run (9.5 px/tick) | `run` | Sheet A row 3, 6 aggressive fast-glide frames (pitched 55 degrees, lead arm like a lance) | cycle at a faster tick; coat streams back |
| Jump rise / apex / fall | `jump` (one rig pose today) | Sheet B row 2, frames 1 to 3 (no air jump: only Kael has one) | frame chosen by vertical speed (rising, near zero, falling): small client hook |
| Get up | `getUp` (crouch then idle) | Sheet B row 2, frames 4 to 6 | a per-move override so `getUp` plays the rising frames, not the pickup crouch |
| Pick up an item | `pick` (crouch then holdOverhead) | Sheet B `crouch` (low hover reach) and `holdOverhead` | by pose name, as Kael |
| Block | `defend` | Sheet D (raise, hold, impact): replaces Sheet B's defend | raise plays on entering `defend`, hold loops, impact on a blocked hit; the shield is part of the sprite |
| Hurt, fall, lying, KO | `hurt`, `fall`, `lying`, `ko` | Sheet B row 1 | by pose name; hurt and lying are the only frames on the ground line |
| Get-up roll | `getUpRoll` | Sheet B row 3, 5 hover tucks | turned through the five roll angles, as Kael |
| Throw | `throw` | `holdOverhead` then `throwRelease` (Sheets B and C) | by pose name |

Cross-cutting: every frame is anchored to the sheet's **ground line**, not to the figure's lowest pixel, so the 40 px float is kept; the game's shadow stays on the floor under her; hurt and lying frames sit on the line. Not covered, and needing no art: turning (facing flips instantly), landing (she settles into the hover idle), stopping a run (she drifts into idle).
''')
print(OUT, len(A), len(B), len(C))
