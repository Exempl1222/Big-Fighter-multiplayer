# Morrow: build notes (for the run that turns his Gemini sheets into a frame pack)

> Retired: the Gemini route. The scripts it names were deleted on 2026-12-29 (in git history), the sheets stay as concept art; sprites now follow `SPRITE-PIPELINE.md`, "PixelLab route".

Brief: `docs/art/prompts/MORROW.md` (sheets 0, A to G). Builder: copy `tools/build_frames_template.py` to `tools/build_frames_morrow.py`
(its CONFIG already says `FIGHTER = 'morrow'`). Worked example: `tools/build_frames_brakka.py`. Gate: `python3 tools/pack_check.py morrow`,
then the `sprite-check` skill and `node tools/sprite_playtest.mjs morrow <dir>`. Model: Sonnet (data build); Opus only if the heldPoses
engine hook below is built in the same pass.

## Order of work

1. **Check the sheets against the brief before building**, figure by figure (send the images together with `MORROW.md`). Re-roll misses
   as small patch sheets in the same Gemini chat, as Brakka's patch-1 to patch-3 were. Save to `assets/vendor/gemini-morrow/` under the
   brief's names (patches: `patch-<n>-<what>.jpg`). Add the licence line to `assets/LICENSES.md` (copy Brakka's line).
2. `python3 tools/wire_signature.py morrow` (14 Sheet G poses; `--check` first). No mixed bases for Morrow.
3. `python3 tools/build_frames_morrow.py --layout`, compare with the sheets, then set `SHEETS` scales and `OVERRIDE` / `SKIP` / `ROTATED`.
4. `--preview` until sizes, anchors and edges look right, then `pack_check`, `npm test`, `npm run build`, `npm run smoke`, the playtest.
5. Ship per CLAUDE.md. Character and rig data change, so the server redeploys (Render) with the client.

## What is different about Morrow

> **PixelLab pack (in game now):** picked-up weapons trail from his **free hand** (200 degrees, behind him, clear of the staff); strikes and guard,
> where both hands are on the staff, use the front hand. See `grips` in `tools/build_frames_pixellab.py`. The no-grips rule below was for
> the Gemini sheets. `punchHit`, `dive` and `handsToHead` borrow `lunge`, `staffSpike` and `orbHold`.

- **The staff is in the art.** Every default frame shows his staff; the code-drawn staff is already hidden in sprite mode (RigView).
  So **no grips on his own frames**: a grip would draw a picked-up sword on top of the staff. Grips go only on the frames used while he
  holds a pickup: the Sheet D swing poses `punchHit`, `lunge` and `dive` (`WEAPON_DIR` 0, 10 and 0 degrees, as Brakka's). Not `slashWide`: both
  fists are drawn behind him and `grip_point` takes the front-most hand, so the weapon would float in front.
- **Sheet D and F (carrying a pickup) are half used until an engine hook exists.** The generic item moves use `punchHit`, `lunge`,
  `slashWide`, `dive`, `handsToHead`, `spreadArms`: those map straight to the Sheet D figures, so no item pose falls back to the rig.
  The rest of D (`carry_punchWind`, the carry jumps, hurt, defend) and all of F are built as `carry_*` frames for the `heldPoses`
  hook (pose to frame while holding a pickup, described at the end of `MORROW.md`). Until it is built they are orphans: `pack_check`
  warns, which is expected. Building the hook is an engine change (client `pose.ts` / `RigView`), not part of the art run.
- **`punchWind` is drawn twice** (Sheet C with the staff, Sheet D stowed). The layout keeps C's as `punchWind` (his own moves use it)
  and names D's `carry_punchWind`. While he holds a pickup and throws an item punch, he shows the staff-in-hand wind-up: acceptable
  until heldPoses.
- **The head check may not work.** The hat hides the hair, the beard is white, and the head match looks for the biggest dark blob in
  the top quarter (it may find the violet hat crown instead). Test before trusting it: on sheet A all 18 figures share one scale, so
  `python3 tools/head_check.py morrow --ref=idle1 --thresh=<n>` should give ratios within 5 percent of each other there. If no threshold
  does, add him to `head_check.BALD` (one scale per sheet, sizes checked by eye in `--preview`, as Brakka). Do not trust a match that
  resizes whole sheets by more than 15 percent: that was the sign of a broken measure on Brakka.
- **Long staff, wide frames.** The staff makes frames wide and can pull `belt_x` (the anchor) and `grip_point` off the body. Check in
  the preview that his feet stand on the line and the anchor sits under the hips, not mid-staff.
- **Violet on magenta.** His robes (#7b5cd6) are far from the key colour, but check the preview for holes in the robe after keying.
- **`morrowStaffSpike` is in the air** (jumpAttack): it is already in the template's `AIR`. `morrowStaffVault` has both feet off the
  ground but stays a ground frame (he vaults from the floor).

## Brakka's lessons that will repeat

- Gemini drew small sheets up to 2.6x too big. Set one scale per sheet from an upright figure; never let a per-frame head match decide
  alone (it misreads poses where the hands cover the face).
- Feet drawn over the ground line come out cut in two: `toes=True` in the sheet's slice options. Sheet G drew one short line per
  figure: `line_frac=0.12`.
- Walk and run figures turned toward the camera: leave them out with `SKIP` (the cycle keeps the rest; 4 walk and 6 run were enough).
- The roll: Gemini drew the first and last figures as a squat and a copy. Make them by rotating a good tuck frame (`ROTATED`,
  60 degrees each way keeps the tumble clockwise).
- Props: "no bottle" was ignored; describe the empty hand ("empty cupped hands at the mouth") in the re-roll.
- `spreadArms` came back facing the camera twice; accept and list it in `TODO` rather than spend more re-rolls.
