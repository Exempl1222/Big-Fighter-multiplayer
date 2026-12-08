# Sprite pack pipeline: from a character to shipped Gemini frames

The flow that produced Kael and Pyra, with the lessons built in. `docs/art/SPRITE-LESSONS.md` says why each step exists;
`docs/art/POSE-SPEC.md` and `docs/art/nano-banana-brief.md` hold the pose numbers and the base prompt.

## 0. Decide the route

| Route | When | Cost |
|---|---|---|
| **Frame per pose** (Kael, Pyra) | a hero worth a hand-made look | about 60 figures, 6 to 8 Gemini sheets, a builder script |
| **Parts rig** (Tide, others) | many fighters, cheap | one parts sheet; `tools/build_skins.py` style |

Frame-per-pose does not scale to every fighter; pick it for the ones that need it. The rig stays as the fallback for any pose a pack lacks.

## 1. Plan the sheets (the lead model)

1. List the rig poses the fighter's own moves use (`python3 tools/pose_spec.py`, plus the item poses in `shared/src/moves.ts`).
2. Group them into sheets of 6 to 8 figures, one row per ground line: **locomotion** (idle, walk or glide, run), **reactions** (hurt, fall, lying, crouch, jump rise/apex/fall, get-up, tuck roll), **attacks and specials**, **block** (with any signature effect drawn in), **items** (hands to head, spread arms).
3. Grounded fighters: `python3 tools/sprite_prompts.py <fighter>` writes `docs/art/prompts/<FIGHTER>.md` (one file, every sheet). A floating or unusual body: copy `tools/pyra_prompts.py` to `tools/<fighter>_prompts.py` and rewrite it: numbered figures with exact limb positions from POSE-SPEC, no effects in the art (the game adds them) except a block shield.
4. Say what is special about the body (Pyra floats: no walk, glide cycles; no air jump unless `airJumps` is set).

## 2. Generate (the owner, in Gemini)

For **every** sheet attach: the character model sheet, and one finished frame of the same fighter (the guard or idle) as a size and face reference.
Ask for a strict side view facing right on flat magenta, one thin black ground line under each row, nothing touching it. Do **not** ask for a hover height.
Check the faces before accepting a sheet: each sheet is a fresh generation and the face can drift (Pyra's shield sheet did).

## 3. Vendor and slice

1. Save the untouched sheets to `assets/vendor/gemini-<fighter>/` (names like `sheet-a-idle.jpg`).
2. Copy `tools/pyra_slice.py` logic (it samples the sheet's real background, cuts ground lines, assigns figures to their line, reports each figure's hover gap). `python3 tools/pyra_slice.py <sheet>` prints every figure so you can number them.
3. Add the licence line to `assets/LICENSES.md` (Gemini output, owner to confirm).

## 4. Build the pack

Copy `tools/build_frames_pyra.py` (floating, hover padded in) or `tools/build_frames.py` (grounded) to `tools/build_frames_<fighter>.py` and fill in:

- `SCALE` per sheet (first guess from the idle figure; the head match below corrects it),
- `FRAMES`: frame name to (sheet, figure number, kind: `float`, `floor` or `air`),
- `WEAPON_DIR`: the direction a held weapon points per frame (frames not listed draw without the weapon, the sprite is never swapped out),
- `POSES`: rig pose to frame, with `cycle` for locomotion (`once: true` for a play-once rise) and pseudo poses `jump:rise`, `jump:fall`, `getUp:rise`, `defend:hit` where the art exists.

The builder ends with `match_heads` (head size to the reference frame) and `stabilise` (head held still across each cycle); keep both.

## 5. Gate: `python3 tools/pack_check.py <fighter> [--ref=<idle frame>] [--thresh=<hair brightness>]`

Fails on: a missing frame or anchor outside it, a pose the fighter's moves use with no art, a frame whose head is more than 7 percent off the reference
(10 inside a cycle), a loop cycle whose head wanders more than 3 frame px, a missing licence entry or vendor folder. Warns on weaker drift and missing item poses.
Then **look**: `python3 tools/head_sheet.py <fighter> out.png` (every head side by side) and four consecutive in-game frames of walk and run.

## 6. Ship

`npm test` (frames.test.ts checks every frame resolves and every used pose has art), `npm run build`, `npm run smoke`, then the CLAUDE.md shipping checklist.
Sprite data changes the client data hash only for characters, not frames, but a changed character JSON needs the server redeployed.

## Open questions for the owner

Licence status of Gemini output (see `assets/LICENSES.md`), and which fighters earn a frame pack versus staying on the rig.
