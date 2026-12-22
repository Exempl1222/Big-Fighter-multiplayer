# Sprite lessons (Kael, Pyra and Tide)

The step-by-step flow is `docs/art/SPRITE-PIPELINE.md`; the gate is `python3 tools/pack_check.py <fighter>`.

What went wrong in the first pass and what the tools now do about it. Read before briefing Gemini for the next fighter.

| Problem seen in game | Cause | Fix | Where |
|---|---|---|---|
| Walk and run looked stilted, head jumped sideways (up to 16 game px) | each frame's anchor was found on its own (belt or centre of mass), so it wandered | the head is held at one offset from the anchor across a cycle | `tools/cycle_fix.py` `stabilise` |
| A frame looked "really big" (Kael's block, run) | sheets drawn at different sizes; scale was set by eye on one reference figure | every frame's head is measured (sqrt of the hair blob area) and resized to the reference frame's | `match_heads`, check with `tools/head_check.py` |
| Eyeballing a standing height was wrong by up to 30 percent | pose changes height (crouch, lean, pitch) | measure the head, not the body | same |
| Height measure of the head lied for tilted heads | hair height shrinks when the head tilts | use area, which a tilt does not change | same |
| Ground lines merged figures into one blob | the line joins boots; on some sheets it is a dark blend of magenta, not black | find lines by a long unbroken run darker than the background, cut them, assign figures to the line below | `tools/pyra_slice.py` |
| Pink or magenta drift between sheets broke the key | Gemini does not hold one background colour | sample the real background from the sheet corners | `slice_sheet.sample_key` |
| Frames hover on some sheets and sit on the line on others | Gemini ignores a hover height in the prompt | ignore it in the prompt; the build pads each frame so the anchor (floor) is HOVER under the lowest pixel | `build_frames_pyra.py` |
| Same character, different face on one sheet (Pyra's shield frames: anime eyes, brighter hair) | each sheet is a separate generation | attach the model sheet every time; re-prompt a figure whose face drifts | art, not code |
| Fighter looked like a famous animated character | the brief was loose (a water healer), so Gemini filled in its favourite design: fur collar, wave trim, braid, water pouch | check the first model sheet for lookalikes, strip tell-tale details before drawing more, log the owner's decision in `LICENSES.md` (Tide: accepted, known risk) | art and `assets/LICENSES.md` |
| Same fighter, different trousers and boots between sheets (cream vs pale blue-white, warm vs neutral grey) | each sheet is a fresh generation | outfit lock with NOT lists in every prompt; recolour the drifted frames in the builder; `pack_check` warns on leg colour | `build_tide_frames.py` `recolour_trousers`, `pack_check` |
| Pink halo around figures on one sheet | the model glowed the outline | say "crisp outlines, no glow or halo" in the prompt; not reliably measurable after resizing, check by eye | prompt, `head_sheet` |
| Tumble frames played backward (head went left and down first) | Gemini drew the roll counter-clockwise; the game's forward roll is clockwise | reverse the figure order when mapping `rollA..E` (Tide: sheet figures 5,4,3,2,1) | builder `FRAMES` |
| Tumble drawn already rotated although "upright, I will rotate it" was asked | Gemini ignores the instruction | use the frames as drawn, no `rotate` | builder, prompt |
| Fighter's basics looked like Kael in another outfit | all moves used generic poses shared with 3+ fighters | add 3 to 4 own poses per fighter and retire unused ones before drawing | `data/rigs/humanoid.json`, `pack_check` |
| Old poses drawn although no move uses them (palmDown, kickHit after the update) | the prompt still listed them | retire poses first, regenerate the prompt, say "do not draw X" | `tools/<fighter>_prompts.py` |
| A caster's kick came back with fists and a foot at shoulder height | the prompt said palms and waist height once, in prose | repeat "open palms, no fists" and the height in the pose line and the redraw prompt; re-roll that pose | art |
| Figure order mixed up when one figure (lying) sat lower than its row | slice order by row centre | order by ground-line row, then x (`pyra_slice` does) | `pyra_slice.slice_sheet` |
| Unlabelled extra images (two stray figures) cost a guess | no sheet and row names | name each image by sheet and row when sending it back | process |
| Sable (PixelLab): a "run" came back as a march, a "crouch" as a sword swing, a "hurt" ended in a thrust | text-only animation drifts back to the first frame's pose | generate the end pose first and animate between two keys (`last_frame`); loops start from a mid-stride key | `sprite-check` skill, PixelLab route |
| Sable: new key poses (crouch, block) came back standing, twice | `generate-image-v2` follows the reference image's pose | edit an existing frame instead (`edit-images-v2`, one limb or the blade at a time, 2 seeds) | same |
| Sable: walk swapped the sword to the back hand mid-cycle (read as skewered); blade thinned or darkened for a frame | each frame is re-imagined | edit those frames with the idle frame's grip as the instruction | same |
| Sable: head check failed on 11 frames that matched by eye; idle cycle "wandered" 10 px | the hair measure reads a navy hat and a raised blade as hair and as the head top | hatted fighters go in `head_check.BALD` (check by eye); the cycle check ignores lines thinner than 4 px (`pack_check.solid`) | `tools/head_check.py`, `tools/pack_check.py` |
| Sable: `pack_check` warned of outfit drift on walk, slam, ankleCut and throwRelease, but the colours matched | the leg-colour measure (made for Tide's cream trousers) samples a band that a long coat covers more or less of per pose | confirm by eye; treat the warning as advisory for long-coated fighters | `tools/pack_check.py` |
| Vesh (PixelLab): knuckle claws missing on the front fist in run 5 to 8; base frames cut off at the soles; white burst lines on jump and block frames | animation draws a small hand prop only on the hand it started on, so a hand that comes into view mid-cycle is bare; `generate-image-v2` at 128x168 fills the canvas to the edge; PixelLab adds effects on fast motion | one `edit-images-v2` per bare frame ("add the claws to the front fist, change nothing else", first seed worked on 4 of 4); generate wide poses on a wider canvas and finish clipped feet with an edit on the 256 canvas; drop effect frames, or strip detached bright streaks (largest blob only) | same |
| Vesh: walk arms frozen; arm-only edits on each walk frame barely moved them; a second key with the arms reversed came back the same way round; the run's "ninja" arms (both swept back) came forward in the second half; a longer stride on the kicked-back frames did not move the stride gate | edits pull a whole limb back to the source pose, and in profile PixelLab will not swap which arm leads; text animation drifts to an ordinary run; the gate reads feet within 12 percent of the ground, so only frames with both feet down count | walk: edit ONE key with an exaggerated swing, then re-animate the cycle from it ("the arm in front swings back while the arm behind swings forward"); run: edit the drifted frames' arms back; stride: widen the both-feet-down contact frame | same |
| Vesh: the playtest's run stills and `locomotion.webm` showed only walking (true for every fighter checked before) | the double tap was shorter than one 30 Hz tick (`keyboard.press`), or never released, so the sim never saw the first tap | hold each tap about 90 ms, release, then hold; the playtest prints `video run state` to prove the clip runs | `tools/sprite_playtest.mjs` |

## Rules for the next fighter

1. Attach the character model sheet **and one finished frame of the same fighter** to every Gemini sheet, so the scale and face carry over.
2. One thin black ground line per row, nothing touching it. Do not ask for a hover height; the build sets it.
3. Run `python3 tools/head_check.py <fighter>` after every build: anything off by more than 5 percent that is not a tumble or lying frame is a bug.
4. Look at `tools/head_sheet.py` output and four consecutive in-game frames of every cycle before shipping. Numbers miss what the eye sees.
5. Never judge scale on one pose; compare the same pose across sheets.
6. Pose-share check before drawing: the fighter needs 3 to 4 poses of their own; retire the generic ones nobody uses.
7. Start every prompt with an outfit lock (what it is and is not) and "crisp outlines, no glow". Re-roll wrong poses in one combined image; fix colour in the builder.
8. Check the first model sheet for a lookalike of a famous character before drawing anything else.
9. Playtest in a real match (`tools/sprite_playtest.mjs`): idle, walk, run, jump, basics, every special, the roll. The jump uses the pseudo poses `jump:rise` and `jump:fall` (`spritePose` in `client/src/render/pose.ts`).
