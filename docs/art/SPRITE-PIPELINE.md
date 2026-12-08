# Sprite pipeline: what we learned (Kael, Pyra, Tide)

How a fighter goes from rig poses to Gemini sprites to the game, and the traps we hit. Read this before starting the next fighter.
Worked examples: Kael (`nano-banana-brief.md`, `tools/build_frames.py`), Pyra (`PYRA-PROMPTS.md`, branch `ccr-42ef5a23-u9zstv`), Tide (`TIDE-PROMPTS.md`, `tools/build_tide_frames.py`).

## The loop (about 6 steps)

1. **Decide the pose set first.** Run a "who shares this pose" check over `data/characters/*.json`. A fighter whose basics and specials all use the generic brawler poses will look like Kael in a different outfit. Give each new fighter 3 to 4 poses of their own (Pyra: `flameLash`, `flameSweep`; Tide: `waveSweep`, `tideKick`, `ribbonPush`, `wallRaise`) in `data/rigs/humanoid.json`, point their moves at them, and retire any old pose no move uses (do not ask Gemini to draw it). Poses are visual only: the basic hitbox is shared and `validateCharacter` overwrites it.
2. **Generate the prompts from the rig, not by hand.** `python3 tools/pose_spec.py` writes `POSE-SPEC.md` (exact hand and foot positions per pose); `tools/<fighter>_prompts.py` (copy `tide_prompts.py` for a grounded fighter, `pyra_prompts.py` for a floater) turns those into numbered prompt lines. Hand-written pose descriptions drift; numbers do not.
3. **Gemini in this order:** model sheet (anchor), then locomotion, then reactions, then attacks and specials, then the roll. Attach the anchor, the Kael guard-stance reference (scale) and every finished sheet of this fighter to each prompt.
4. **Slice and build.** Vendor the images to `assets/vendor/gemini-<fighter>/sheet-N.jpg`, write `tools/build_<fighter>_frames.py` (copy Tide's), run it with `--preview out.png` and check the contact sheet before anything else.
5. **Fix cheap things in the builder, re-roll the expensive ones.** See "Fix in code vs re-roll".
6. **Playtest in a real match** with `node tools/sprite_playtest.mjs <fighter> <outdir>`, then update `assets/LICENSES.md` and commit.

## Prompt rules that worked

- Start every prompt with an **outfit lock** that says what the outfit is and what it is not ("pale blue-white trousers, NOT tan, NOT cream; GREY boots, NOT brown"). Image models fall back on their favourite design (or a famous one) when the brief is loose; negative lists stop it.
- Say "**crisp outlines straight onto flat magenta, no glow, halo or soft edge**". Without it some sheets came back with a pink halo that fringes after keying.
- State the standing height ("about 360 px") and say the numbers are at that scale; the attached sheets are usually drawn larger and Gemini copies their scale otherwise.
- Ask for open palms (casters) explicitly in every pose that matters, and name the exceptions. One kick still came back with fists.
- Number the poses and say "draw N figures in this order". Name each sheet and row when you send images back: unlabeled images (we got two stray figures) cost a guess.
- A re-roll prompt should attach only the failing poses plus the finished sheets and say "keep the outfit exactly as the attached sheets".

## Gemini behaviours to expect

| What happens | Why it matters | What we do |
|---|---|---|
| Looks like an existing character (fur collar, pouch, braid, wave trim read as a famous animated character) | `CLAUDE.md` rule: assets must be CC0 or self-made; IP risk before any public release | Check the first model sheet for lookalikes and remove tell-tale details (pouch, fur) before drawing more. Tide shipped accepted by the owner; logged in `LICENSES.md` |
| Outfit colours drift between sheets (cream vs pale-blue trousers, brown vs grey boots) | Her sprites look like two characters | Outfit lock; recolour in the builder (below) |
| Roll frames drawn already rotated, not "upright for me to rotate" | We do not add a rotation | Use them as drawn; check the rotation direction |
| Roll tumble drawn counter-clockwise | The game's forward roll is clockwise (rollA..E, Kael: 50 to 338 degrees) | Reverse the figure order (Tide uses sheet 7 figures 5,4,3,2,1) |
| Figure heights differ per sheet and per row (about 1.5x, sometimes 2.5x) | Frames would pop in size | Per-sheet `SHEET_SCALE` from an upright figure, tuned against the `--preview` contact sheet |
| Duplicate or extra poses (old versions of redrawn poses) | Wasted figures, wrong figure numbering | Drop them from the vendor folder, list unused sheets in the builder docstring |
| The lying figure sits lower than its row | Slice order (by row centre) mixes rows | Order by x within a row (`row_order` in the Tide builder) |
| Ground lines join figures into one blob | Slicer sees one figure | `bf.figures` cuts every ground-line row (one per row of figures) |

## Fix in code vs re-roll

- **Code (cheap, survives rebuilds):** trouser and boot colour (`recolour_trousers`: hue/saturation bands with brightness kept, so skin, hair, pouch and trim pass through), figure order, per-sheet scale, anchors, roll order, borrowing a frame for rarely used poses.
- **Re-roll (needs art):** a wrong pose (fists, foot too high), a different face or outfit shape, a halo. Combine all re-rolls into one image with an outfit lock.

## Game-side facts

- A frame set is `data/frames/<fighter>.json`; any fighter with one draws sprites for poses it maps; poses it does not map draw the rig. `client/test/frames.test.ts` fails if a pose the fighter's moves use has no art.
- `FramePose.byVy` picks rise, apex or fall frames for a jump by vertical speed (above 3 px per tick up, below -3 down). Pyra and any floater can use it too.
- Frames without a `grip` cannot carry a held weapon (the rig is drawn); set `WEAPON_DIR` for the frames that matter.
- Ground frames anchor at the feet, air frames at the hips; roll frames sit on the ground line and use the frame centre as the x anchor.
- Sprites do not replace effects: water, ice, flames, projectiles are separate (today code-drawn, see "Next").

## Playtest results (Tide, 2026-12-08)

Boot with `node tools/sprite_playtest.mjs tide <dir>` after `npm run build`; it types each D-command (L, direction, attack or jump) and saves frames. Findings:

- Idle, walk, run, jump (rise, apex, fall follow vy), basic chain and all five specials (Undertow, Ice Pillars, Ice Wall, Tidal Wave, Geyser) fire and show her sprites with no console errors.
- The wind-up poses read well (the kneel for pillars, the push for the wave).
- Effects are the weak spot: Tidal Wave is a code-drawn blue wedge, Ice Wall a pale flat rectangle, Geyser mostly a floor ring in the early frames. They do not match the sprite art yet.
- Screenshots are slower than the 30 Hz sim, so a roll (about 10 ticks) gives only 2 or 3 frames; judge the roll direction from the frame order, not from the shots.

## Next

- Effects brief for Tide (wave ribbon, ice, droplets) after the body art is final, as for Kael.
- Wire Pyra's frames (sheets are vendored on `ccr-42ef5a23-u9zstv`); she needs the same builder and the `byVy` hook for her float.
- Open: `tideKick` still has closed fists (optional redraw); merge the shared tooling (`pose_spec.py`, `slice_sheet.py`, builders) to main so every fighter session starts from it.

## Per-fighter checklist

- [ ] Pose-share check, unique poses added, unused poses retired
- [ ] `*_prompts.py` run, prompts saved in `docs/art/<FIGHTER>-PROMPTS.md`
- [ ] Model sheet has no lookalike details; anchor chosen
- [ ] Sheets labelled, vendored, licence log updated
- [ ] Builder run with `--preview`; scales, order and colours checked
- [ ] `npm test`, `npm run build`, `npm run smoke`
- [ ] `sprite_playtest.mjs` run; specials, roll and jump checked
