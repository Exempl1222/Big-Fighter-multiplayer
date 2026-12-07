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
> **Row 2, slow glide (6 figures, replaces the walk):** upright, leaning forward 8 degrees, gliding forward without stepping. Legs together, trailing slightly behind, one knee relaxed alternately, feet {HOVER} px above the line. Arms hang loosely, hands open near the hips. The coat hem and sleeves ripple in a smooth wave across the six frames (a seamless loop).
> **Row 3, fast glide (6 figures, replaces the run):** leaning forward 30 degrees, flying low, feet {HOVER + 12} px above the line trailing 30 degrees behind the body, legs together. Both arms swept back along the body, hands open, coat tails and sleeves streaming straight behind, hair swept back. The ripple differs across the six frames (a seamless loop).'''

B = f'''> {COMMON}
> {FLOAT} (Hurt and lying frames rest on the ground line.)
> Draw **two rows**.
> **Row 1 (8 figures, one pose each, in this order):**
{numbered(['idle', 'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'jump', 'holdOverhead'])}
> `hurt`: the numbers are measured from the ground line with her feet on it (she is hit out of the air and her boots touch down).
> **Row 2, get-up roll (5 figures):** she curls into a tight hovering ball for a forward somersault: knees to chest, arms wrapped round the shins, chin tucked, the coat folded around her. Five different tucked poses of the ball turning forward (five distinct leg and coat arrangements), the centre of the ball {HOVER + 60} px above the line. No rotation of the whole picture: each figure is drawn upright and I will rotate it.'''

C = f'''> {COMMON}
> {FLOAT}
> Draw **four rows**, one pose per figure, in this order. Numbers are sheet pixels measured **from the body centre line and the ground line**; "forward" is the direction she faces.
> **Row 1, basics:**
{numbered(['punchWind', 'punchHit', 'kickHit', 'uppercutHit', 'throwRelease'])}
> **Row 2, fire specials (draw the body only, no flames):**
{numbered(['windPalm', 'cast', 'pushPalms', 'castUp', 'powerBurst'])}
> **Row 3, movement attacks:**
{numbered(['dive', 'sweepKick', 'dash', 'lunge', 'slashWide'])}
> **Row 4, items:**
{numbered(['handsToHead', 'spreadArms'])}
> For `punchHit`, `windPalm`, `pushPalms` and `lunge` the leading hand must reach the stated forward distance exactly: the game's hitbox is drawn there. For `slashWide`, `lunge` and `dive` the front hand is a loose fist that will hold a weapon, so draw it closed, thumb on top, without the weapon.'''

OUT = Path(__file__).resolve().parent.parent / 'docs/art/PYRA-PROMPTS.md'
OUT.write_text(f'''# Pyra: Gemini prompts (green flame mage who floats)

Generated by `python3 tools/pyra_prompts.py`; the numbers come from the rig (`tools/pose_spec.py`). Attach to **every** prompt: Pyra's model sheet and the Kael guard-stance sheet (`assets/vendor/gemini-kael/sheet-8.jpg`) for scale.

Design (from the reimagined sheet): short messy dark-green hair with flame tufts and green gradient tips, brown eyes, emerald brocade long coat with gold filigree and emerald gems, high collar, bell sleeves, slim dark trousers, brown ankle boots; green fire in her palms. **She floats and glides: no walking or running.**

## Sheet A: hover and glide (16 figures)
{A}

## Sheet B: reactions and roll (13 figures)
{B}

## Sheet C: attacks, specials, weapon and item poses (17 figures)
{C}
''')
print(OUT, len(A), len(B), len(C))
