# Gemini sprite briefs, one file per fighter

> Retired: the Gemini route. The scripts that wrote these briefs are gone (git history); the briefs stay as a record of each fighter's look.

Each `<FIGHTER>.md` is self-contained: an orchestrator block, a model sheet (Sheet 0) and every pose sheet (A to E) as paste-ready blocks, with the file name each image is saved under.
Regenerate with `python3 tools/sprite_prompts.py [fighter ...]` (identity per fighter lives in `FIGHTERS` in that script; pose numbers come from the rig).
Kael and Pyra have packs on main (`KAEL-PACK.md`, `PYRA-PROMPTS.md`); Tide has a full pack and the `sprite-check` skill on branch `ccr-c23ac369-eypegh` (not merged yet), so no brief here. Flow and gate: `../SPRITE-PIPELINE.md`; after the art lands, run the sprite-check skill.

Echo's sheets use a chroma-green background (her hot pink is too close to magenta); the slicer samples the real background, so this needs no code change.

**Two stages.** First agree the look: `docs/art/designs/<FIGHTER>.md` (three directions, refine, final model sheet, decision record), then `LINEUP.md` once all are approved. Only then run the sprite brief here; each one carries a "design not approved" banner until its `approved` flag is set in the generator. Regenerate designs with `python3 tools/sprite_prompts.py --design`.
