# Sprite pack pipeline: from a character to shipped frames (PixelLab now, Gemini before)

The flow that produced Kael, Pyra and Tide, with the lessons built in. `docs/art/SPRITE-LESSONS.md` says why each step exists;
`docs/art/POSE-SPEC.md` and `docs/art/nano-banana-brief.md` hold the pose numbers and the base prompt.

## PixelLab route (every fighter from 2026-12-21; Sable is the worked example)

The owner moved the roster to PixelLab. The generation rules (base frame, one 256 canvas with the feet on y=248, key poses then animate between them, edits for fixes, prompt musts, the owner's pose rules, cost per step) live in the project skill `.claude/skills/sprite-check/SKILL.md`, "Generate". In short:
1. Base frame from the lineup crop (`generate-image-v2`, 4 candidates, owner picks).
2. Animate each row between two keys (`animate-with-text-v3`, at most 8 frames at 256 px); loops start from a mid-stride key.
3. Fix single limbs, blades and face angles with `edit-images-v2` on the frame, not with new generations.
4. Save picks as `assets/vendor/pixellab-<fighter>/<anim>_<n>.png`, add a `PACKS` entry to `tools/build_frames_pixellab.py`, build, then steps 5, 5b and 6 below (gate, playtest, ship).
Fighters that already have Gemini frames can take the cheaper **skeleton route** instead (their old poses drive one pixel anchor): `docs/art/PIXELLAB-PLAYBOOK.md`.
The Gemini route (steps 1 to 4 of older versions of this page) is retired: its sheets and builder scripts were deleted on 2026-12-29 and are in git history. The planning rules in step 1 still hold.

## 1. Plan the sheets (the lead model)

0. **Pose-share check first.** Which of the fighter's poses do 3 or more other fighters also use? A fighter made only of generic brawler poses looks like Kael in a different outfit. Give each new fighter 3 to 4 poses of their own in `data/rigs/humanoid.json` (Pyra: `flameLash`, `flameSweep`; Tide: `waveSweep`, `tideKick`, `ribbonPush`, `wallRaise`), point their moves at them, and retire any old pose no move uses: do not ask Gemini to draw it. Poses are visual only, the basic hitbox is shared. `pack_check` warns when a fighter has fewer than 3 poses of their own.
1. List the rig poses the fighter's own moves use (`python3 tools/pose_spec.py`, plus the item poses in `shared/src/moves.ts`).
   Walk and run rows come from `tools/locomotion.py` (profile lock, both arms per frame, contact/down/passing, stride from `walkX`/`runX` as a fraction of height, flight frames): never hand-write them. Why: `docs/art/SPRITE-REVIEW.md`.
2. Group them into sheets of 6 to 8 figures, one row per ground line: **locomotion** (idle, walk or glide, run), **reactions** (hurt, fall, lying, crouch, jump rise/apex/fall, get-up, tuck roll), **attacks and specials**, **block** (with any signature effect drawn in), **items** (hands to head, spread arms).
3. Grounded fighters: `python3 tools/sprite_prompts.py <fighter>` writes `docs/art/prompts/<FIGHTER>.md` (one file, every sheet: model sheet, locomotion, reactions, attacks, items, block, weapon carrying and the signature poses of `tools/signature_poses.py`); agree the look first with `--design`. A floating or unusual body: copy `tools/pyra_prompts.py` (floating) or `tools/tide_prompts.py` (a grounded one-off) to `tools/<fighter>_prompts.py` and rewrite it: numbered figures with exact limb positions from POSE-SPEC, no effects in the art (the game adds them) except a block shield.
4. Say what is special about the body (Pyra floats: no walk, glide cycles; no air jump unless `airJumps` is set).

## 2 to 4. Generate, vendor, build

See "PixelLab route" above. The build settings (`PACKS`) are documented at the top of `tools/build_frames_pixellab.py`.

- Walk and run cycles carry `step`: game px travelled per frame, so the cycle plays by distance and the feet keep pace with the ground. Walk: the drawn step length x 2 / frames. Run: the drawn step length x 2 / frames, but at least 1.5 x `runX` (at most 20 frames a second; Gemini runs come back with short strides, so faster frames keep the feet planted: Kael 13.5, Tide 12.8). Slower frames never help: they slide more and look choppier.

## 5. Gate: `python3 tools/pack_check.py <fighter> [--ref=<idle frame>] [--thresh=<hair brightness>]`

Fails on: a missing frame or anchor outside it, a pose the fighter's moves use with no art, a frame whose head is more than 7 percent off the reference
(10 inside a cycle), a loop cycle whose head wanders more than 3 frame px, a missing licence entry or vendor folder. Warns on weaker drift and missing item poses.
**Motion gate** (`tools/locomotion.py`): walk and run arms and torso must change at least 25 percent per frame (fail under 12), the legs must pass each other, and the drawn step must fit the fighter's speed (fail over 2x short). A miss writes its re-roll prompt to `docs/art/LOCOMOTION-PATCHES.md` (`python3 tools/locomotion.py --patches`).
It also warns on leg colour that drifts from idle (the cream-trousers problem), frames no pose draws, the `todo` list, attack frames with no weapon grip, short walk or run cycles, and fewer than 3 poses of the fighter's own.
Then **look**: `python3 tools/head_sheet.py <fighter> out.png` (every head side by side) and four consecutive in-game frames of walk and run.

## 5b. Playtest

`npm run build`, then `node tools/sprite_playtest.mjs <fighter> <outdir>`: a local match that captures idle, walk, run, jump (rise, apex, fall), the basic chain, every special typed as its D-command and the get-up roll. Montage the shots and look, and **watch `locomotion.webm`** (walk then run at full speed): slide, shake and frozen arms only show in motion. Screenshots are slower than the 30 Hz sim, so a roll gives 2 or 3 frames: judge its direction from the frame order. Sprites carry the body only; effects that clash with them (Tide's code-drawn wave and wall) are a separate effects brief. The project skill `sprite-check` runs steps 5 and 5b and the eye checklist and reports go, go with fixes or no-go.

## 6. Ship

`npm test` (frames.test.ts checks every frame resolves and every used pose has art), `npm run build`, `npm run smoke`, then the CLAUDE.md shipping checklist.
Sprite data changes the client data hash only for characters, not frames, but a changed character JSON needs the server redeployed.

## Open questions for the owner

Licence status of Gemini output (see `assets/LICENSES.md`), which fighters earn a frame pack versus staying on the rig, and whether a lookalike (Tide) is acceptable before any public release.
