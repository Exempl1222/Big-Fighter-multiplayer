---
name: sprite-check
description: Generate and check a fighter's sprites for Big Fighter. Use when the user asks to generate, make or redo a fighter's sprites (PixelLab, the route every fighter now takes), to check, review, audit or sign off a fighter's sprites or a new sheet, before merging sprite changes, or when a fighter's art looks off in game (size, outfit, blade, face angle, roll, jump, missing poses, blurry art, a janky walk or run). Generates with the PixelLab rules below, then runs the automated checker, the eye checks and the playtest the checker cannot do.
---

# Sprite check (and PixelLab generation)

Works on one fighter (default: the fighter the user names; ask if none). **Every fighter now moves to PixelLab** (owner decision, 2026-12-21; Sable is the worked example). No Gemini pack is left: Kael, Tide, Brakka and Pyra are redone (skeleton route, December 2026). A floating fighter follows the playbook's floating recipe (Pyra).
Source of truth: `docs/art/SPRITE-PIPELINE.md` (read it first: the "PixelLab route" section, then `docs/art/SPRITE-LESSONS.md`, the why behind each step).

## Redo a fighter end to end (the Brakka process, December 2026)

Use this order for every fighter that already has frames (Kael, Tide and Pyra done, then the weapon fighters). Each **gate** is an owner review: send the
sheet or GIF, batch their notes into one round, and spend nothing on the next stage until they say go. Brakka by job receipts: about 180 generations.

| Stage | What | Cost | Gate |
|---|---|---|---|
| 1. Sharp anchor test | 8 anchor candidates (2 seeds x 4) at 168 px, Sable's idle as style; one 15-pose test batch on the pick | about 30 | owner picks the anchor and sees the test batch next to Sable |
| 2. All poses | every move and reaction from the old frames (skeleton route below), 3 seeds, best seed per frame | about 90 | full contact sheet on the whole 256 canvas |
| 3. One batched fix pass | hands and props (inpaint), broken or noisy frames (re-seed or edit), ground poses in their own clips | about 40 to 70 | sheet of the fixed frames |
| 4. Walk and run mockups | `gait.py` skeletons, then the real-photo sense check and motion GIF (`gait_motion.py`) | free | owner approves the skeletons in motion |
| 5. Generate the cycles | `run_clip.py --frames-kp`, one seed each; re-roll only a cycle with a visible fault | about 6 to 9 | contact sheet plus an in-game zoomed clip |
| 6. Build, gates, playtest | builder, `pack_check` 0 failures, tests, build, smoke, playtest | free | verdict go / go with fixes / no-go |
| 7. Ship | CLAUDE.md checklist (below) | free | owner's yes |

Rules that came out of Brakka's round:
- **Test the anchor before the full rebuild.** The first pass used the old 128 px converted anchor and looked soft next to Sable; a 30-generation test found it before a second full rebuild.
- **Show every frame on the full 256 canvas.** A crop above y=248 hid the feet and read as "his feet disappeared" in review.
- **Compare against Sable in game**, side by side in one match screenshot at 2x, for sharpness and outline weight. Measure real pixel height: about 160 px like Sable's, never about 100 px scaled up.
- **Track spend by job receipts** (`usage` on each finished job), not the balance: another user of the key can drain the balance while no job of yours runs. Report both.
- **Talk first, generate second** when the owner asks a question about a look ("is that intentional?", "can we get mockups?"): answer, show free mockups, wait for the go.

## Generate (PixelLab): per-pose route (new fighters; Sable)

PixelLab is a connected service in cloud sessions (`api.pixellab.ai`, the proxy adds the key; send `Authorization: Bearer x`). Every job is a background job: POST, then poll `GET /v2/background-jobs/{id}` every 6 s. Check `GET /v2/balance` before and after each batch and report generations used. Sable's base set cost about 400 generations including rework; an 8-frame animation is about 8 to 10, an edit about 10.

**Budget a whole fighter at about 580 generations:** base set (idle, walk, run, jump, hurt, crouch, block, fallBack, lunge) about 400 with two review rounds, attack sheet (one frame per move pose) about 180. Order: base set, owner review, polish, wire in and ship, then the attack sheet. Batch the owner's notes for a whole pass into one round: one batched round of fixes cost 151, and note-by-note would cost about double.

1. **Base frame.** `POST /v2/generate-image-v2` at 128x168, with the fighter's crop from `assets/vendor/gemini-roster/lineup-v1.jpg` as `reference_images` (usage: identity). It returns 4 candidates: show them and let the owner pick. Reject a broken or short blade.
2. **One canvas.** Pad the pick onto 256x256, with the feet on y=248 and the body at a fixed x. Every later frame uses this canvas, so one anchor serves the whole pack.
3. **Animate.** `POST /v2/animate-with-text-v3` with `first_frame`. Limits: 256 px, at most 8 frames at 256 (w x h x frames <= 524,288), and an even count. It returns frames+1 images, and the first is the input. Text alone drifts back to the base pose (a "run" became a march, a "crouch" became a sword swing):
   - **Any pose change: generate the end pose first, then animate between the two poses** (`last_frame`).
   - **Loops (walk, run):** start from a mid-stride key pose with no `last_frame`.
4. **Single-frame move poses (attacks, specials, rolls): one `generate-image-v2` job per pose** (4 candidates, about 13 generations each), with only the lineup crop as `reference_images` and the idle figure as `style_image`. Never add the idle frame as a second reference: it drags every pose back to standing. Sable's attack sheet: 9 of 11 poses usable first time. Theme each pose to the fighter (Sable fences: en garde chamber, fleche, sheathed draw stance, hand-on-hip rest, Ankle Cut as a low blade sweep, not a kick). Place each pick on the canvas lined up on the torso (`pack_check.solid`, 30 to 55 percent of the height), feet on y=248, then check its height against idle (within 5 percent).
5. **Fix with edits, not new generations.** `generate-image-v2` key poses get pulled back to the reference pose (crouch and block failed twice). `POST /v2/edit-images-v2` (`edit_with_text`, one 256 image per call) on an existing frame reliably changes one limb, the blade or the head angle (also: cleans a speckled loincloth or cloak). Run 2 seeds and pick. At 256 px it takes one image per call (10 generations). A small hand prop (Vesh's claws) drops off a hand that comes into view mid-animation: one edit per bare frame fixed run 5 to 8 on the first seed (10 generations each). `generate-image-v2` at 128x168 clips the soles and wide poses: finish feet with an edit on the 256 canvas, and generate lunges and lying poses on a wider canvas (a non-square size returns 1 candidate). Frozen walk arms: per-frame arm edits barely move them; edit one key with a big swing and re-animate the cycle from it. The stride gate counts only feet near the ground, so lengthen the both-feet-down contact frame. Tier 2 allows 10 concurrent jobs.
6. **Every prompt says:** "strict side view facing right, face in profile looking right", "the weapon full length and unbroken, held in the same hand as idle", "no effects, no motion trails". Without these, PixelLab adds sparkles, cyan trails and slash arcs. Drop frames that have them; don't clean them.
7. **Owner's pose rules (Sable review):**
   - The weapon stays in the idle hand in every frame (walk once swapped hands and read as skewered).
   - The face stays in profile (the jump landing turned away).
   - The jump shows a real knee bend on take-off and landing.
   - Crouch keeps the weapon up and ready.
   - Block points the weapon back toward the body (defensive), the opposite of idle's forward point (offensive), with the arm reaching out in front.
8. **Contact sheet every round** (all rows, frame numbers, 2x nearest-neighbour) sent to the owner. Keep picks and re-rolls in the scratchpad, and only picks in `assets/vendor/pixellab-<fighter>/<anim>_<n>.png`.
9. **Script hygiene:** convert every PIL image (`.convert('RGBA')`) before sharing it across threads. A lazily loaded image raced and crashed two jobs, and one had to be paid for twice. A poll that times out does not cancel the job: fetch `GET /v2/background-jobs/{id}` again later instead of paying for a re-run.

## Generate: hybrid route (new fighter with a held prop; Morrow)

About 140 generations against about 580 per-pose. Steps and evidence in `docs/art/PIXELLAB-PLAYBOOK.md`, "Hybrid route":
base frame as step 1 above (owner picks), then skeleton clips through `tools/pixellab/prop_clip.py` (the prop as two rig
joints, angle and grip per pose), every pose first, 3 seeds; per-pose `generate-image-v2` only for the frames the skeleton
loses. Wire the signature poses (`tools/wire_signature.py`) in the same commit.

## Generate: skeleton route (fighters that already have frames)

For a fighter with old frames (Kael, Tide, Brakka and Pyra done) this is cheaper (about 180 generations with the sharp anchor and a fix pass, against about 580 for a whole fighter on the
per-pose route) and keeps each move's intent. The full steps, budget and gotchas: `docs/art/PIXELLAB-PLAYBOOK.md`. Tools: `tools/pixellab/`. In short:
1. **Anchor (sharp recipe):** `generate-image-v2` at 168x168 from the lineup crop with Sable's idle as `style_image`, padded onto 256 with feet on y=248; `run_clip.py --estimate` reads its skeleton. Never the old 128 px `/image-to-pixelart` anchor: it looks soft next to Sable (playbook, "Sharp recipe").
2. **Moves and reactions:** `from_frames.py --fighter <id> --root <worktree of the old frames> --body-h <anchor height> --feet-y 248` (or `--images <folder>` of pose pictures) reads each old frame's
   skeleton and drives the anchor, up to 15 frames a call, seeds 31,32,33 in parallel; pick per frame into `picks.json`.
   Run `--dry-run` first (free plus 0.1 a frame) and check `skeleton_overlay.png`.
3. **Walk and run: skeleton mockups first, owner approves, then PixelLab** (owner rule, December 2026). Never generate a cycle from skeletons the owner has not seen.
   - **Reference (hybrid):** real gait mechanics (the hip and knee curves of walking and running, as Muybridge's public-domain *Animal Locomotion* plates measured them)
     pushed with animation key poses for weight: walk = contact, down, passing, up per step; run = contact, down, push-off, flight. Never trace another game's sprites
     (CLAUDE.md: CC0 or self-made, and lookalike risk).
   - **Mockups (free, no PixelLab):** `python3 tools/pixellab/gait.py --fighter <id> --kp anchor_kp.json --anchor anchor.png --out out/ --compare old_walk.json,old_run.json`
     writes `walk_mockup.png`, `run_mockup.png` and GIFs at game speed, pins the stance foot to the ground, and prints the no-skate step and cadence.
     Targets: walk about 110 to 125 steps/min, run about 170 to 190 for a heavy body. Tune the curves at the top of `gait.py` per fighter (stride, lean, arm swing). A fighter's own body language goes in `FIGHTERS` there (stride, shoulder roll, hip tilt, per-side arms, head jerks; Echo is the example), never in the shared curves.
     Send the sheet and an old-vs-new GIF; batch the owner's notes into one round.
   - **Sense check against real photos and in motion (owner asked, December 2026):** the Muybridge plates are on Wellcome Collection (public domain, host already
     allowed): man walking `ctm6mbj9`, man running `w8unj8ex` (`api.wellcomecollection.org/catalogue/v2/works/<id>?include=items`, then the IIIF image).
     Compare step length (walk about 0.41 to 0.48 x height, run about 0.7 to 0.85), thigh range, run lean (real 14 to 27 degrees) and heel kick.
     Then show one synced GIF at 30 fps: real | old | new | new moving at game speed:
     `python3 tools/pixellab/gait_motion.py --fighter <id> --kp anchor_kp.json --anchor anchor.png --old old_walk.json,old_run.json --out motion.gif`
     (fetches the two plates once, prints step length x height, head bob, cadence and the planted-foot slip a frame). The moving panel is the check that
     catches skating: the planted foot must move the same distance every frame. A WARN for slip means: solve the stance hip knots in `gait.py` for equal
     foot travel (Brakka's walk slipped 11 px before that fix). A WARN for a wrist at the chin means the run's forward arm pump folds the forearm across the
     face: lower `arm_max` or `elbow` in `gait.STYLE` (Brakka's run: 60 and 88 broke frames 1, 7, 8; 42 and 70 hold the fist at chest height).
   - **After approval:** `run_clip.py --frames-kp out/walk_kp.json --clip-name walk` (and run), one seed (about 3 generations each). In `PACKS` give the cycle the
     no-skate spacing as a fifth value and bob 0, `('walk', 8, 3, 0, <canvas px a frame>)`: the head bob is already in the frames, and a code bob doubles it.
     The canvas px a frame is the planted-foot travel `gait_motion.py` measures (Brakka: walk 18.0, run 31.6, giving steps 11.7 and 20.5 game px a frame).
     Check the cycle in game: `sprite_playtest.mjs` writes `locomotion.webm`; cut a 2x zoomed GIF around the fighter with
     `ffmpeg -ss 3 -i locomotion.webm -vf "fps=30,crop=480:160:0:280,scale=960:320:flags=neighbor" out.gif` (move the crop to where the fighter walks).
   - The old `cycles.py` rig cycles (`run_clip.py --clip walk|run`) are blends of two rig poses: no "up" pose, the stance foot not pinned, a 300 steps/min run. Use them for nothing new.
4. **Ground poses:** their own clips with an action (fall-back and get-ups; fallBack, lying, lying). Flat airborne poses (body drop): `edit-images-v2` from a near pose.
5. **Hands and props** (open palms, held rocks): `/inpaint-v3` over a hand mask, one seed (10 generations).
6. **Build:** frames are already on the 256 canvas (feet y=248); `build_frames_pixellab.py` as below.
7. **Weapon grips (every pack, both routes):** a frame with no `grip` draws no picked-up sword, spear or boomerang. `estimate-skeleton` on each frame (0.1 generations each) gives the forward fist: wrist plus 5 px along the forearm; strikes point along the forearm, carry frames (idle, walk, run, jump, hurt, crouch) at 65 degrees; write them into the pack's `grips` and check by eye with a sword held in a match. Vesh and Brakka first shipped without them.
Never use rig poses for signature moves when a picture exists: they lose intent (a hammer hook came out as a jab).

## Build

`tools/build_frames_pixellab.py <fighter>` builds from a `PACKS` entry:
- frame name to vendor file, poses, and the `todo` borrowings (empty once the attack sheet is in);
- scale from the idle body height (88 game px before `rigScale`);
- cycle `step` from the drawn stride (run at least 1.5 x `runX`);
- rolls from the tuck frame (`roll_from`) turned clockwise;
- cycle stabilising.

Add the licence line in `assets/LICENSES.md` (PixelLab ToS s3.3: the user owns outputs, under the Open RAIL-M use restrictions; owner to confirm). A fighter in a hat or helmet goes in `head_check.BALD`: the hair measure reads hats and raised blades as hair, so check heads by eye. Keep the client's linear mipmaps. Frames draw at about 0.55x, and nearest-neighbour would drop a 1 px blade.

## Check

1. **Automated gate.** `python3 tools/pack_check.py <fighter>` must report 0 failures (CLAUDE.md rule; Gemini packs: pass `--ref`/`--thresh`). Its warnings cover:
   - leg-colour drift against idle (a false alarm on a long-coated fighter: the coat covers more or less of the legs per pose; confirm by eye),
   - orphan frames and the `todo` list,
   - fewer than 3 own poses,
   - attack frames without a grip,
   - short walk or run cycles and the motion gate.

   Then look at every head side by side: `tools/head_sheet.py`, or for a hatted fighter a crop at the first solid row, since `head_sheet` centres on a raised blade.
2. **Contact sheet.** Look at all frames together: sizes, outfit colours, anything cut off, glow or effects, and the blade in every frame.
   Then `python3 tools/hand_sheet.py <fighter> <out.png>`: every grip and lit hand must sit on the drawn hand. Marks read off a skeleton can be wrong (Solstice's run glowed at the elbow).
3. **Playtest.** `npm run build`, then `node tools/sprite_playtest.mjs <fighter> <outdir>`. Look at:
   - idle, walk, run, jump (rise, apex and fall follow vertical speed),
   - the basic chain and every special by its D-command,
   - the get-up roll, and `locomotion.webm`.

   Montage and zoom the shots with PIL. The sim runs at 30 Hz and screenshots are slower, so a roll gives 2 or 3 frames.
4. **Eye checks the script cannot do** (tick each, name the frames that fail):
   - **Identity:** same face and outfit in every frame. No tell-tale details of a famous character: `CLAUDE.md` requires CC0 or self-made assets, so flag a lookalike and never accept it silently.
   - **Weapon:** whole, full length, same hand as idle, same thickness and colour (PixelLab thins or darkens a blade for a frame; fix it with an edit).
   - **Face:** profile in every frame.
   - **Outfit lock:** colours match idle on every frame. For Gemini packs, fix colour drift in the builder (`recolour_trousers`).
   - **Hands:** casters have open palms. Reach limbs end near the hit-reach contract (`POSE-SPEC.md`).
   - **Unique poses:** the fighter has 3 to 4 poses of their own.
   - **Roll:** clockwise from rollA to rollE (Gemini draws it counter-clockwise; the PixelLab builder turns the tuck frame clockwise).
   - **Jump:** `jump:rise`, `jump:fall` and `jump` frames exist, with a visible knee bend.
   - **Effects:** sprites carry the body only. Flag code-drawn effects that clash with the art as a separate brief.
5. **Run the repo gates** when sprite data changed: `npm test`, `npm run build`, `npm run smoke` (CLAUDE.md rules).

## Ship (owner's yes first)

Follow the CLAUDE.md shipping checklist. What it does not say:
- Poll the `Deploy client to GitHub Pages` run by the commit's sha. It can sit `waiting` or `queued` for a few minutes before it runs.
- A frames-only change (`data/frames/`, `assets/`) does not alter `dataVersion`: no Render redeploy. A change to `data/characters/` does need one.
- In cloud sessions the GitHub proxy refuses branch deletes (git push --delete and the REST API both return 403). Once main contains the branch, tell the owner to delete it from GitHub's branches page; don't retry.

## Report

Lead with the verdict: **go**, **go with fixes** or **no-go**. Then:
- a short table of findings (frame or pose, problem, severity, fix: builder, PixelLab edit or re-animate),
- generations used (job receipts) and left (balance), and any gap between them,
- the cheap fixes done or proposed,
- decisions batched for the owner (accept a lookalike risk, redraw now or later, merge to main?).

Do not write to main or merge without the owner's yes. Never copy another session's attribution lines into commits.

## Keep the lessons current

If this check finds a new PixelLab or Gemini behaviour or a new fix, add it to this skill, `docs/art/SPRITE-PIPELINE.md` and `docs/art/SPRITE-LESSONS.md`. If it can be measured, add it to `tools/pack_check.py`.
