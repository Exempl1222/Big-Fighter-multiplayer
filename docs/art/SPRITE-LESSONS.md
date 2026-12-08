# Sprite lessons (Kael and Pyra)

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

## Rules for the next fighter

1. Attach the character model sheet **and one finished frame of the same fighter** to every Gemini sheet, so the scale and face carry over.
2. One thin black ground line per row, nothing touching it. Do not ask for a hover height; the build sets it.
3. Run `python3 tools/head_check.py <fighter>` after every build: anything off by more than 5 percent that is not a tumble or lying frame is a bug.
4. Look at `tools/head_sheet.py` output and four consecutive in-game frames of every cycle before shipping. Numbers miss what the eye sees.
5. Never judge scale on one pose; compare the same pose across sheets.
