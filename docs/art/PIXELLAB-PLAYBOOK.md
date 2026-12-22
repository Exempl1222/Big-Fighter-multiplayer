# PixelLab playbook: the skeleton route

The how-to for the **skeleton route**. The evidence (Kael and Brakka tests, December 2026) is in `docs/art/PIXELLAB-TEST.md`.
All art is moving to PixelLab pixel style. There are two routes; the `sprite-check` skill carries both.

## Which route

| Fighter | Route | Cost | Status |
|---|---|---|---|
| Has Gemini frames already (Kael, Pyra, Tide, Brakka) | **Skeleton** (this file): poses read from the old frames drive one pixel anchor | about 60 to 85 generations | Frames made for Brakka, not in game yet |
| Brand new, held prop (Morrow) | **Hybrid** (below): skeleton clips with the prop as rig joints, per-pose images only where the skeleton loses the pose | about 140 a whole fighter (Morrow: 139 for 49 frames) | Morrow built, not shipped |
| Brand new, no art | **Per-pose images** (`SPRITE-PIPELINE.md`, "PixelLab route"): one `generate-image-v2` per pose, animate between keys | about 580 a whole fighter (Sable: base set about 400, attack sheet about 180) | Sable is in game |

A new fighter can still take the skeleton route if someone supplies one pose picture per move (step 2 below);
Gemini is fine for that, since only the body position is used.

## The one idea

PixelLab keeps a character's **look** well but cannot be trusted with a **pose** from text.
So split the two jobs:

| Job | Source | Why |
|---|---|---|
| Look (identity) | one pixel-art **anchor** image | every frame is drawn from it, so outfit and colours hold |
| Pose (intent) | a **skeleton** (18 joints) per frame | the model follows joints closely; text alone turned a kick into a punch |
| Hands and props | an **inpaint** pass | a skeleton has no hand shape: palms, held rocks, weapons need text on a masked area |

Where the skeleton comes from decides the quality:

- **Walk and run:** the rig cycles (`run_clip.py --clip walk|run --mode bones`). Old sprite cycles barely move; the rig's do.
- **Moves and reactions:** a picture of the pose, read with `/estimate-skeleton`. The plain rig poses lose intent
  (hammer hook became a jab, body drop a squat, defend one raised fist). A picture keeps it.

## Steps for a new fighter

Costs are in PixelLab generations. Tier 2 has 5,000 and runs three jobs at once.

1. **Brief (free).** List the poses the fighter needs (rig pose names from `data/rigs/humanoid.json` plus its signature moves)
   and one line per signature move saying what it must read as ("both fists cocked overhead", "open palms, not fists").
   Write the pass bar first: same outfit in every frame, pose readable at game size, at most 3 seeds a frame.
2. **Pose references (free to cheap).** One image per move and reaction, side view facing right, transparent background,
   all drawn at the same scale. Gemini is fine here: it is bad at keeping a character the same across a sheet, good at one pose.
   The art does not need to match the final look; only the body position is used. Save as `<pose>.png` in one folder,
   with `idle.png` (sets the scale) and airborne poses as `<pose>_air.png`.
3. **Anchor (about 1).** Idle pose, 200 px tall on a 256 canvas, feet at y=236, centred, then `POST /image-to-pixelart`
   to 128 px (`init_image_strength` 600, `fixer` on). Then estimate its skeleton (0.1):
   `run_clip.py --anchor a.png --kp a_kp.json --estimate --out out/`.
   No existing art? Use the idle pose reference from step 2 as the source.
4. **Check skeletons (0.1 a frame).** `from_frames.py --images <folder> ... --dry-run` estimates each reference's skeleton
   and draws `skeleton_overlay.png`. Yellow is LEFT, the near side. Fix or redraw any reference whose joints miss the body.
5. **Moves (4 per 15 frames per seed).** Same command without `--dry-run`, three seeds (`--seeds 31,32,33`, run in parallel).
   Combat frames vary a lot by seed, so pick the best per frame. Record picks in `picks.json`.
6. **Walk and run (3 each).** `run_clip.py --clip walk --mode bones --arm-gain 0.45` and `--clip run --mode bones`.
   One seed is enough; seeds barely change cycles.
7. **Lying poses (2 a seed).** Their own 3-frame clip (fall-back, lying, lying) with an action like
   "knocked down, lying flat on his back". Use the **last** frame; the middle one breaks up.
8. **Hands and props (10 each).** `/inpaint-v3` on the picked frame with a mask over the hands (white = redraw) and a short
   description ("two open hands, flat palms facing out"). **One seed**: it worked on every seed and costs 10.
9. **Review.** Build a sheet: reference | pixel pick, one row per pose. Judge intent first, then cleanliness.
10. **Into the game (not tried yet).** `tools/build_frames_pixellab.py` builds PixelLab packs from
    `assets/vendor/pixellab-<fighter>/<anim>_<n>.png` on a 256 canvas with the feet on y=248. Skeleton-route frames are
    128 px with the feet on y=118, so scale them 2x (nearest) and move them down 12 px first, then add a `PACKS` entry,
    build, and run `tools/pack_check.py <fighter>` (0 failures, CLAUDE.md rule).

## Hybrid route (Morrow, December 2026)

A new fighter with no art, at about a quarter of the per-pose cost:
1. **Anchor:** the per-pose base frame (`generate-image-v2`, lineup crop as reference, an existing PixelLab idle as
   `style_image` so the roster matches), owner picks, padded onto the 256 canvas with the feet on y=248. No 128 px
   conversion: the skeleton endpoint costs the same at 256 (billed by frame count). Estimate its skeleton (0.1).
2. **Held prop as joints:** `tools/pixellab/prop_clip.py` sends a custom `rig` (the 18 humanoid joints plus the prop's
   two ends, hung from the holding hand) and places the prop per pose from `[angle, grip]`, or `[angle, grip, grip2]` to
   put the other hand on it too. Without this the staff came out upright, slanted or bent at random; with it, the walk
   plants it like a cane in every frame and pokes read as level thrusts. `--extra` adds named poses from a rig pose
   (jump rise/apex/fall from the one rig `jump`). Always `--dry-run` and look at the brown prop line first.
3. **Everything through the skeleton first**, signature poses included, 3 seeds (15 frames = 4 a seed), best per frame:
   22 of 27 frames were usable. Ghost second staffs and speckled hems are per seed: pick around them.
4. **Per-pose only for the misses** (`generate-image-v2` at 168x168, 15 each): Morrow's staff vault, air spike, rune trip,
   ward and the roll tuck. All five were usable first time with the signature-poses spec line as the prompt.
5. **Idle loop:** `animate-with-text-v3`, 4 frames (4). It added a grey puff above the hat, detached from the body:
   removed as a separate connected piece (it never touched the figure).
6. **Wire the signature poses** (`tools/wire_signature.py <fighter>`) in the same commit, so poses that share a rig pose
   (Morrow's jump spike and glyph draw were both `palmDown`) get their own art. This changes character data: online
   play then needs the new server live (CLAUDE.md shipping step 4).

Still weak: the walk's arms barely move (the cane holds them), and the run's drawn stride is 1.3x short of `runX`
(pack_check warnings, check in the playtest).


### Motion references (free, legal)

Check cycle and jump skeletons against Muybridge's *Animal Locomotion* (1887) before any PixelLab call. The Wellcome
Collection marks its collotypes Public Domain Mark and serves them through IIIF, no sign-in:
`https://api.wellcomecollection.org/catalogue/v2/works?query=muybridge%20<subject>&include=items` gives the work and its
`iiif.wellcomecollection.org/presentation/v2/<b-number>` manifest; the image is `iiif.wellcomecollection.org/image/<B-number>.JP2/<region>/<width>,/0/default.jpg`
(region `pct:x,y,w,h` to cut one row). NGA pages sit behind a bot check and do not download. Plates used: 559 (walking with
a cane: Morrow's staff timing, widest step 0.35-0.40 x height), 152 (running high jump: rise, tuck, descent).
Morrow's shuffle keeps Muybridge's step and adds what an old man changes: stoop 25 degrees, knees never straight, feet
only 2-4% of height off the floor, no flight frame, staff planted on the second step (`prop_clip.py` grip `"plant"`).

## Budget per fighter (computed)

About 40 poses: 4 (skeleton estimates) + 1 (anchor) + 6 (walk, run) + 36 (moves, 3 seeds) + 30 (3 inpaints) + 6 (lying)
= **about 83 generations**, or about 59 with one seed for moves. Ten fighters: under 1,000.

## Gotchas (each one cost us)

- **`z_index` must be a whole number.** `/estimate-skeleton` returns halves; the animate call rejects them (422). `run_clip.py --estimate` rounds them when it saves.
- **Inpaint images are objects:** `{"image": <b64>, "size": {"width": 128, "height": 128}}`, not a bare image (422 otherwise).
- **Inpaint costs 10, not 2.** Ask for one run and read its `usage` before batching any new endpoint.
- **`/balance` can lag one job.** Add up `usage` from each job result instead.
- **Rig poses for moves look stiff.** Use them only when no picture of the pose exists.
- **Bulky bodies need `--mode bones`.** Plain `delta` mode copies the rig's bone lengths: stubby legs, folded arms.
- **Far arm across the chest** in walk and run comes from the rig pose; `cycles.py` caps its forward swing.
- **Stacked legs** in a walk's passing frame: separate the thighs (done in `cycles.py`).
- **Keys:** the API key lives in the environment's network secrets (the proxy adds it). Never paste it in chat or commit it;
  `pl.py` reads `PIXELLAB_TOKEN` only if it is set.

## Tools

| File | Does |
|---|---|
| `tools/pixellab/pl.py` | API calls, job polling, balance |
| `tools/pixellab/run_clip.py` | anchor skeleton (`--estimate`), rig-pose clips and walk/run cycles; `--dry-run` is free |
| `tools/pixellab/from_frames.py` | skeletons from pictures (`--fighter` existing frames, or `--images` loose references) drive the anchor |
| `tools/pixellab/rigmap.py`, `cycles.py` | rig pose to 18 joints (`delta`, `armsabs`, `abs`, `bones`); walk and run cycles |

Not covered yet: rolls (muddy), weapons held through a move, floating fighters (Pyra), effects (keep drawing them in code).
