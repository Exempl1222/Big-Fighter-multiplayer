# Brakka: patch sheets (fixes after the first pack)

Addendum to `docs/art/prompts/BRAKKA.md` (generated; do not edit that one by hand). Each patch here is one Gemini image, made in the
same chat as the original sheets (attach Sheet 0 again so the face holds), saved under `assets/vendor/gemini-brakka/` as named.
Patches 1 to 3 (moves, items, block) are already built; see `tools/build_frames_brakka.py` (`SHEETS`).

## Patch 4: walk and run with arm swing (open)

**Why.** In Sheet A, Gemini drew the arm swing by turning Brakka's torso toward the camera (walk figures 2 and 5, run 4 and 7). The
builder had to drop those, and what was left barely moves: across the walk his arms and torso change 7 percent per frame, against
30 to 43 percent for Kael, Tide and Pyra, and his legs never pass each other (leg spread 50 to 54 game px in every frame). His run is
also drawn with a short stride (about 39 game px a step against the 67.5 px the run covers), so the feet slide.

**Stride targets** (Brakka stands about 90 game px tall; the sheet draws him about 402 px tall):

| Cycle | Frames | Step length (front heel to back toe at contact) | On the sheet | Plays at |
|---|---|---|---|---|
| Walk | 6 | 0.45 x standing height | about 180 px | 4 ticks a frame, 2.5 steps a second |
| Run | 8 | 0.67 x standing height | about 270 px | 2 ticks a frame, 3.75 steps a second |

Save as `assets/vendor/gemini-brakka/patch-4-locomotion.jpg`.

```text
Patch for Sheet A: redraw only the walk and run cycles. Same character as the attached Brakka model sheet, same art style, outline weight, shading and figure scale as your Sheet A (standing height about 402 px). Strict side view facing right, flat magenta (#FF00FF) background, no text, no labels, no numbers, no cast shadows, no effects. Outfit lock: exactly Sheet 0, bald and barefoot.
Body language: heavy and rooted, knees bent, but these cycles must show big, readable limb motion.
The rule that matters most: **the shoulders and hips stay in strict profile in every figure. Never turn the chest toward the viewer.** The arm swing comes from the shoulder joint only: when the near arm swings back it passes along the side of the body, behind the hip, not across the chest.
Draw **two rows**, every figure standing on its row's thin black ground line, equal spacing, nothing touching.
**Row 1, walk cycle (6 figures, a seamless loop), arms counter-swinging hard: the arm opposite the forward leg swings forward to chest height with the fist in front of the body, the other arm swings back behind the hip.**
1) contact: right foot forward, heel down, feet apart about 180 px (45 percent of his height); left arm forward, right arm back.
2) passing: weight on the right foot, left knee lifted and swinging through beside the right knee, feet close together under the hips; both arms hanging near the sides, mid-swing.
3) contact: left foot forward, feet apart about 180 px; right arm forward, left arm back (the mirror of 1).
4) passing: weight on the left foot, right knee lifted and swinging through; arms mid-swing.
5) right foot reaching forward, heel just above the ground; left arm swinging forward.
6) recoil: right heel lands, knee bends to take his weight; arms near full swing.
Head height stays the same in every walk frame.
**Row 2, run cycle (8 figures, a seamless loop):** torso leaning forward 15 degrees, elbows bent at 90 degrees, arms pumping from the shoulder: the fist of the arm opposite the forward leg comes up to chin height in front, the other elbow drives back behind the body.
Long stride: at contact the feet are about 270 px apart (two thirds of his height). Frames 1 and 5 contact (right foot, then left foot), frames 2 and 6 push-off with the back leg straight, frames 3 and 7 both feet off the ground (body 10 px higher), frames 4 and 8 the free knee driving forward high. Each frame a different stride phase, legs clearly alternating. Head level apart from the small lift in 3 and 7.
```

**Check before building** (send the image with this file): no figure turned toward the camera; arms in different places in every
frame; feet pass each other in walk 2 and 4; run frames 3 and 7 off the ground; same face and kilt as Sheet 0. Re-roll single figures
with `redo patch-4: figure N <what is wrong>`.

**Build** (Sonnet is enough):

1. `SHEETS['p4'] = ('patch-4-locomotion', <scale>, {})` in `tools/build_frames_brakka.py`; point `walk1..6` and `run1..8` at `('p4', n, 'ground')`
   and set `WALK` / `RUN` to all of them (no skipped figures now). Scale from standing heights, checked with `--preview`.
2. Set the cycle `step` from the art: walk = measured step length x 2 / 6, run = the larger of measured x 2 / 8 and 15 (2 ticks a frame
   at `runX` 7.5). With the targets hit, about 13.6 and 15. Brakka's code hop (`bob`) can go to 0 for the run if the art's lift reads.
3. `python3 tools/pack_check.py brakka` (0 failures), `npm test`, `npm run build`, `npm run smoke`, `node tools/sprite_playtest.mjs brakka <dir>`.
4. Measure again: arm and torso change per frame should be 30 percent or more, like the other fighters.
