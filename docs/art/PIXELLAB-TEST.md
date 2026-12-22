# PixelLab test (Kael and Brakka, December 2026)

The how-to is `docs/art/PIXELLAB-PLAYBOOK.md`; this file is the evidence. Pass-by-pass compare sheets that are not on main
live on branch `claude/intelligent-albattani-pjfuya`.

Question: can PixelLab replace Gemini for fighter sprites? Short answer: **its skeleton route can; its text route cannot.**
Everything below is pixel art at 128 px, so adopting it changes the look of the game, not just the tool.

## Setup

- Anchor: Kael's `guard` frame padded onto a square canvas (256 px square), then `POST /image-to-pixelart` to 128 px (1 generation). Files: `docs/art/sprite-tool-test/pixellab/anchor.png`, `anchor_kp.json` (its estimated skeleton, 0.1).
- Tooling: `tools/pixellab/` (`run_clip.py`, `rigmap.py`, `cycles.py`, `pl.py`). `--dry-run` draws the skeletons for free.
- Run on the free trial (one job at a time). Total spent about 38 of 40 generations.

## Results

| Route | Clip | Cost | Pose followed? | Identity |
|---|---|---|---|---|
| Text (`animate-with-text-v3`) | walk, run (8-9 frames) | 2 each | Weak: arms stay in guard, no flight frame | Strong |
| Text | high kick, roll, hurt | 2, 2, 1 | **No**: kick became a punch, roll stayed upright, hurt turned to camera | Strong, drifts in roll |
| **Skeleton** (`animate-with-skeleton-v3`) | kick, hurt, fall-back, defend, crouch, punch, jump, sweep kick (8) | 3 | **Yes** (6 of 8 first try) | Strong |
| Skeleton | forward roll (5) | 3 | Rotates and tucks; muddy upside-down frame, big scarf | Weaker |
| Skeleton | run (8: contact, down, push-off, flight, mirrored) | 3 | **Yes**, reads as a run | Strong |
| Skeleton | walk (6: contact, down, passing, mirrored), arms from absolute rig angles | 3 | Legs yes; arms swing in frames 4 to 6, cross the torso in 1 to 3 | Strong |

Contact sheets of the skeleton route: `docs/art/sprite-tool-test/pixellab/sk_*_sheet.png` (the text-route sheets were trimmed when this moved to main; they are on branch `claude/intelligent-albattani-pjfuya`).

Proxy metrics (my own, not `pack_check.py`): upper-body change per frame 0.32 to 0.37 (walk, run), character height spread 6 to 7 percent across a cycle.

## How the skeleton is built

`rigmap.py` turns `data/rigs/humanoid.json` poses into PixelLab's 18 joints. Three modes, see its docstring:
`delta` (default, combat), `armsabs` (walk and run arms), `abs` (tumbles, centred; the rig lifts a roll 114 px up, off a 128 px canvas).
Label convention measured on a right-facing anchor: LEFT_* is the near/front side, RIGHT_* the far side.

## Cost model (the API bills in "generations")

3 frames = 2, up to 8 = 3, 15 = 4 (skeleton); 8 frames = 2 (text); anchor conversion 1; skeleton estimate 0.1.
Full-game estimate from repo counts (595 poses, 111 specials, 13 items, 34 backdrop layers): **about 800 to 1,100 generations without effects**, 1,100 to 4,100 across assumptions. Provisional: one fighter, one run per clip. Effects through `/vfx` would add about 1,000, so keep drawing them in code. Plan sizes and prices were not checked.

## Brakka (bulky body) and the `bones` mode

Same anchor flow from Brakka's `idle` frame (256 px reference, 128 px pixel art). Plan upgraded to Tier 2 (5,000 generations, three jobs at once).
First pass (`delta` mode) looked wrong on a heavy body: legs stubby, the far arm folded across the belly in the walk, short arms in punches.
Cause: `delta` moves joints by the rig's pixel change, so bone lengths follow the rig, not the character.
Fix: `--mode bones` takes each bone's direction from the rig pose and its length from the anchor skeleton (never shorter than the scaled rig bone), keeps the anchor's shoulder and hip spread, and has `--arm-gain` (walk defaults to 0.6) to soften arm swing.
Result: walk arms hang naturally, legs full length, run arms pump, punches extend properly.
Still rough: walk frames 1 to 2 (hands near the belly), walk frame 6 (doubled leg look), combat double hammer and ram charge (arms read too long). Next knobs: an arm length factor below 1 for combat, per-clip seeds.
3 clips cost 9 generations per pass.

Third pass: added `--arm-len` (0.88 trims long arms; used for combat) and `--arm-gain 0.45` for the walk, then rolled each clip with 3 seeds (27 generations).
Findings: walk and run barely change with the seed (the skeleton decides), combat varies a lot, and some seeds corrupt single frames (a blob fall-back, speckled defends). So generate 3 seeds and pick per frame.
Kept on main: the walk and run picks in `docs/art/sprite-tool-test/pixellab/brakka/final/` (the combat picks there were replaced by the intent pass below).
Fourth pass (skeleton fixes, 24 generations): in `cycles.py` the walk's passing frame now separates the thighs (swing leg 18 vs planted -6), and the run caps the far (Back) arm's forward swing (upper 20, forearm 25) so it stops crossing the chest on a three-quarter anchor. fallBack and `lying` come from a separate 3-pose clip (a combined clip gave a blobby fall-back).
Final picks (29 frames): combat seed 12 (fallBack and lying from seed 21), walk seed 21, run seed 23. Seeds 22 and 23 of the lying clip corrupted the lying frame into noise, so always roll 3 seeds and look.
Remaining: `lying` touches the left edge of the 128 px canvas (needs a wider canvas), walk frame 1 hands sit at the belly, unchanged: roll, items, weapons, `pack_check.py`.

## Poses from the old frames (`from_frames.py`)

Rig poses lose each move's intent: the hammer hook came out as a jab, the double hammer as a lunge,
the body drop as a squat, defend as one raised fist. `tools/pixellab/from_frames.py` takes the pose
from the fighter's existing Gemini frames instead:

1. Each frame goes on a 256 canvas at the anchor's scale (idle 200 px tall, feet at y=236, air frames at y=140).
2. `/estimate-skeleton` reads its skeleton (0.1 generations a frame, cached in `old_kp.json`).
3. Those skeletons drive the pixel anchor in one call of up to 15 frames (4 generations a seed, 3 seeds run at once).

Brakka, 15 frames, 3 seeds (seeds 31 to 33), 13.5 generations in all. Compare sheets and picks in
`docs/art/sprite-tool-test/pixellab/brakka/intent/` (`intent_cmp_a.png`, `intent_cmp_b.png`, `picks.json`, `final/`).

- Intent kept: hammer hook (fist cocked overhead), double hammer, earth slam, ram charge, body drop (airborne dive),
  quake raise (double flex, knee up), defend (crossed arms), fall-back, crouch, punch.
- Fixed in a second pass (`fix_cmp.png`):
  - Palm shove and boulder heft: `/inpaint-v3` over a hand mask (`*_mask.png`, white = redraw) with a text hint
    ("two open hands ... flat palms", "a large round grey boulder held in both hands"). All 3 seeds worked.
    **Cost: 10 generations per inpaint**, so one seed is enough next time.
  - Lying: its own 3-frame skeleton clip (fallBack, lying, lying) with action "knocked down, lying flat on his back".
    The third frame is clean in every seed; the second frame breaks up. 2 generations a seed.
- Walk and run stay on the rig cycles (`run_clip.py --clip`): the old 4-frame walk barely moves.
- The API wants whole-number `z_index`; the estimator returns halves, so they are rounded.

## Open problems

- Roll: needs a bigger canvas, a cleaner prompt or a different tuck pose.
- Walk frames 1 to 3: arms cross the torso (the rig is pure side view, the anchor slightly three-quarter).
- Not run through `pack_check.py` (frames are 128 px, the pipeline measures 231 to 359 px sprites).
- Not tested: Pyra (floating), any weapon pose, Brakka's other 32 frames.
- Hand shapes and held props come from an inpaint pass (10 generations each); the skeleton has no hand shape.
- Lying poses need their own clip with a lying action, using the last frame.
- The `/balance` reading can lag one job. Tally `usage` from each job result instead.
