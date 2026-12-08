# Gemini sprite briefs, one file per fighter

Each `<FIGHTER>.md` is self-contained: an orchestrator block, a model sheet (Sheet 0) and every pose sheet (A to E) as paste-ready blocks, with the file name each image is saved under.
Regenerate with `python3 tools/sprite_prompts.py [fighter ...]` (identity per fighter lives in `FIGHTERS` in that script; pose numbers come from the rig).
Kael and Pyra have packs on main (`KAEL-PACK.md`, `PYRA-PROMPTS.md`); Tide has a full pack and the `sprite-check` skill on branch `ccr-c23ac369-eypegh` (not merged yet), so no brief here. Flow and gate: `../SPRITE-PIPELINE.md`; after the art lands, run the sprite-check skill.

Echo's sheets use a chroma-green background (her hot pink is too close to magenta); the slicer samples the real background, so this needs no code change.
