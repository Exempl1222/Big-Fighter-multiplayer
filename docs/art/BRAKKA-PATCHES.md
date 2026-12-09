# Brakka: patch sheets (fixes after the first pack)

Addendum to `docs/art/prompts/BRAKKA.md` (generated; do not edit that one by hand). Each patch here is one Gemini image, made in the
same chat as the original sheets (attach Sheet 0 again so the face holds), saved under `assets/vendor/gemini-brakka/` as named.
Patches 1 to 3 (moves, items, block) are already built; see `tools/build_frames_brakka.py` (`SHEETS`).

## Patch: walk and run with arm swing (round 1 built, second halves to redo)

**Why.** In Sheet A, Gemini drew the arm swing by turning Brakka's torso toward the camera (walk figures 2 and 5, run 4 and 7). The
builder had to drop those, and what was left barely moves: across the walk his arms and torso change 7 percent per frame, against
30 to 43 percent for Kael, Tide and Pyra, and his legs never pass each other (leg spread 50 to 54 game px in every frame). His run is
also drawn with a short stride (about 39 game px a step against the 67.5 px the run covers), so the feet slide.

**Stride targets** (Brakka stands about 90 game px tall; the sheet draws him about 402 px tall):

| Cycle | Frames | Step length (front heel to back toe at contact) | On the sheet | Plays at |
|---|---|---|---|---|
| Walk | 6 | 0.45 x standing height | about 180 px | 4 ticks a frame, 2.5 steps a second |
| Run | 8 | 0.67 x standing height | about 270 px | 2 ticks a frame, 3.75 steps a second |

**The prompt is generated** with every other fighter's in `docs/art/LOCOMOTION-PATCHES.md` (Brakka section; `python3 tools/locomotion.py --patches`),
from the same rules the new briefs use (`tools/locomotion.py`). Save the image as `assets/vendor/gemini-brakka/patch-locomotion.jpg`.

**Check before building** (send the image with this file): no figure turned toward the camera; arms in different places in every
frame; feet pass each other in walk 2 and 4; run frames 3 and 7 off the ground; same face and kilt as Sheet 0. Re-roll single figures
with `redo patch: figure N <what is wrong>`.

**Build** (Sonnet is enough):

1. `SHEETS['pl'] = ('patch-locomotion', <scale>, {})` in `tools/build_frames_brakka.py`; point `walk1..6` and `run1..8` at `('pl', n, 'ground')`
   and set `WALK` / `RUN` to all of them (no skipped figures now). Scale from standing heights, checked with `--preview`.
2. Set the cycle `step` from the art: walk = measured step length x 2 / 6, run = the larger of measured x 2 / 8 and 15 (2 ticks a frame
   at `runX` 7.5). With the targets hit, about 13.6 and 15. Brakka's code hop (`bob`) can go to 0 for the run if the art's lift reads.
3. `python3 tools/pack_check.py brakka` (0 failures), `npm test`, `npm run build`, `npm run smoke`, `node tools/sprite_playtest.mjs brakka <dir>`.
4. Measure again: arm and torso change per frame should be 30 percent or more, like the other fighters.

### Round 1 (2026-12-09): built, second halves repeat

The first `patch-locomotion.jpg` fixed the frozen arms and shuffle: profile held, arms swing, passing poses, flight frames, and
pack_check's arm, leg and stride gates pass (walk sits just under the warn lines). But each cycle's second half is a copy of the first:
run figures 5 to 8 differ from 1 to 4 by 1 to 2 percent in outline and little in colour, the walk's 4 to 6 by 4 to 10 percent. So the
same (near) leg leads every step and the arms swing twice per stride: a gallop. pack_check now fails this (the halves gate,
`tools/locomotion.py` rule 6, applied to every fighter's brief).

Redo both second halves in the same Gemini chat as the sheet, one message each, and save the result over `patch-locomotion.jpg`:

```text
redo patch: walk figures 4, 5 and 6 are copies of figures 1, 2 and 3. Redraw only those three as the mirror of 1, 2 and 3: the same leg positions and body height, but the limbs swapped. In 4 and 5 the far leg (the one further from the viewer, drawn partly hidden behind the near leg) is the forward leg and the near leg is behind; in 6 the far leg is the one swinging through. The near arm (drawn in front of the torso) swings forward and the far arm (partly hidden behind the torso) swings back, the opposite of figures 1 to 3. Shoulders and hips stay in strict profile. Same character, same cells, same scale and ground line; keep every other figure exactly as it is.
```

```text
redo patch: run figures 5, 6, 7 and 8 are copies of figures 1, 2, 3 and 4. Redraw only those four as the mirror of 1 to 4: the same leg shapes, body height and flight lift, but the limbs swapped. The far leg (further from the viewer, drawn partly behind the near leg) lands ahead in 5, carries the weight in 6 and pushes off straight behind in 7, while the near knee drives forward; 8 is flight. The near arm (in front of the torso) pumps forward to chin height while the far arm (partly hidden behind the torso) drives back, the opposite of figures 1 to 4. Shoulders and hips stay in strict profile. Same character, same cells, same scale and ground line; keep every other figure exactly as it is.
```

Then rerun `python3 tools/build_frames_brakka.py` and `python3 tools/pack_check.py brakka`: the halves gate needs 0.65 or more
(alternating packs measure 0.77 to 1.14; round 1 measured walk 0.47, run 0.29).
