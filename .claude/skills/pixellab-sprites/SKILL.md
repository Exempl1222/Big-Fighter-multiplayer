---
name: pixellab-sprites
description: Make or redo a fighter's pixel-art sprites with PixelLab (anchor, pose skeletons, skeleton animation, inpaint for hands and props). Use when the user asks to generate, redraw, convert or fix a fighter's (or NPC's or boss's) sprites in pixel style, start a new character's art, re-roll PixelLab frames, or estimate PixelLab generation cost.
---

# PixelLab sprites

Source of truth: `docs/art/PIXELLAB-PLAYBOOK.md` (read it first). Evidence and past results: `docs/art/PIXELLAB-TEST.md`.
Tools: `tools/pixellab/` (`run_clip.py`, `from_frames.py`, `rigmap.py`, `cycles.py`, `pl.py`).

## Before spending

- Check the key works and the balance: `python3 -I -c "import sys; sys.path.insert(0,'tools/pixellab'); import pl; print(pl.balance())"`.
  On 401/403 or "no rule allows host", ask for the key with the credential form for `api.pixellab.ai`. Never ask for it in chat.
- Say the planned cost (playbook budget: about 83 generations a fighter) and run every `--dry-run` first; it is free.
- New or unfamiliar endpoint: one run, read its `usage`, then batch (inpaint costs 10, not 2).

## Steps

1. **Brief.** Pose list (rig pose names plus signature moves), one line of intent per signature move, and the pass bar.
2. **Pose source.** Existing frames: `from_frames.py --fighter <id>`. New fighter: a folder of one transparent PNG per pose
   (any tool, same scale, `idle.png` sets it, airborne poses as `<pose>_air.png`), then `from_frames.py --images <folder>`.
3. **Anchor.** Idle, 200 px tall on 256, feet at y=236, `/image-to-pixelart` to 128 px; `run_clip.py --estimate`.
4. **Skeleton check.** `--dry-run`, look at `skeleton_overlay.png` (yellow = near side). Fix bad references before paying.
5. **Moves.** Up to 15 frames a call, seeds 31,32,33 in parallel; pick per frame into `picks.json`.
6. **Walk and run.** `run_clip.py --clip walk --mode bones --arm-gain 0.45`, `--clip run --mode bones`; one seed.
7. **Lying.** Own clip (fallBack, lying, lying) with a lying action; keep the last frame.
8. **Hands and props.** `/inpaint-v3` with a hand mask and a short description; one seed (10 generations).
9. **Show the user** a sheet: reference | pick, one row per pose. Name each weak frame and what is wrong with it.

## Where results go

Work in the scratchpad; copy picks, sheets, `picks.json` and the anchor to `docs/art/sprite-tool-test/pixellab/<fighter>/`.
Add new findings and costs to `docs/art/PIXELLAB-TEST.md`, and new rules to the playbook. `npm test` before every commit.
Frames are 128 px and not in the game yet: wiring them into `data/frames/` needs a builder and `tools/pack_check.py` (CLAUDE.md rule).

## Report

Verdict per pose group (moves, locomotion, reactions, props), generations spent and left, weak frames with a named fix, next step.
