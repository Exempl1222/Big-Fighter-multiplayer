# Brakka: patch sheets (fixes after the first pack)

> Retired: the Gemini route. The scripts it names were deleted on 2026-12-29 (in git history), the sheets stay as concept art; sprites now follow `SPRITE-PIPELINE.md`, "PixelLab route".

Addendum to `docs/art/prompts/BRAKKA.md` (generated; do not edit that one by hand). Each patch here is one Gemini image, made in the
same chat as the original sheets (attach Sheet 0 again so the face holds), saved under `assets/vendor/gemini-brakka/` as named.
Patches 1 to 3 (moves, items, block) are already built; see `tools/build_frames_brakka.py` (`SHEETS`).

## Patch: walk and run with arm swing (open)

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
