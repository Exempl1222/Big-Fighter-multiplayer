---
name: sprite-check
description: Check a fighter's Gemini sprite set against the Big Fighter sprite pipeline lessons. Use when the user asks to check, review, audit or sign off a fighter's sprites or a new Gemini sheet, before merging sprite changes, or when a fighter's art looks off in game (size, outfit, roll, jump, missing poses). Runs the automated checker, then the eye checks and playtest the checker cannot do.
---

# Sprite check

Checks one fighter's sprites (default: the fighter the user names; ask if none) against what we learned on Kael, Pyra and Tide.
Source of truth: `docs/art/SPRITE-PIPELINE.md` (read it first, and `docs/art/SPRITE-LESSONS.md`, the why behind each step).

## Steps

1. **Automated gate.** `python3 tools/pack_check.py <fighter>`: must report 0 failures (CLAUDE.md rule). Its warnings cover leg-colour drift against idle, orphan frames, the `todo` list, fewer than 3 own poses, attack frames without a grip, short walk or run cycles. Then `python3 tools/head_check.py` and `python3 tools/head_sheet.py <fighter> <out.png>` and look at every head side by side (head size and steady cycles are matched by `cycle_fix` in the builder).
2. **Contact sheet.** If `tools/build_<fighter>_frames.py` exists run it with `--preview <out.png>` (Tide's does; Kael's does not) and look at it: sizes next to each other, outfit colours, anything cut off, glow or halo around figures (not measurable once frames are resized).
3. **Playtest.** `npm run build`, then `node tools/sprite_playtest.mjs <fighter> <outdir>` and look at the frames: idle, walk, run, jump (rise, apex, fall follow vertical speed), the basic chain, every special by its D-command, the get-up roll. Montage the shots with PIL. Note the sim runs at 30 Hz and screenshots are slower, so a roll (about 10 ticks) gives 2 or 3 frames.
4. **Eye checks the script cannot do** (tick each, name the frames that fail):
   - Identity: same face and outfit across every sheet; no tell-tale details of a famous character (fur trim plus water pouch read as one). `CLAUDE.md` requires CC0 or self-made assets: flag a lookalike, never silently accept it.
   - Outfit lock: trousers, boots, sash and hair colours match the anchor on every frame; fix colour drift in the builder (`recolour_trousers`), do not re-roll for it.
   - Hands and weapons: casters have open palms (a closed fist on a cast pose is a re-roll); reach limbs end near the hit-reach contract (`nano-banana-brief.md`, `POSE-SPEC.md`); a kick at shoulder height is wrong for a waist-height hitbox.
   - Unique poses: the fighter has 3 to 4 poses of their own, old generic poses nobody uses are retired and not drawn.
   - Roll direction: the forward roll is clockwise (rollA to rollE); Gemini draws it counter-clockwise, so the figure order is usually reversed.
   - Jump: `jump:rise`, `jump:fall` and `jump` frames exist (pseudo poses from `spritePose` in `client/src/render/pose.ts`, vertical speed beyond ±1.5).
   - Effects: sprites carry the body only; flag effects that clash with the art (code-drawn wedges and rectangles) as a separate brief, not a sprite defect.
5. **Run the repo gates** when sprite data changed: `npm test`, `npm run build`, `npm run smoke` (CLAUDE.md rules).

## Report

Lead with the verdict: **go**, **go with fixes** or **no-go**. Then:
- a short table of findings (frame or pose, problem, severity, fix: code or re-roll),
- the cheap fixes done or proposed in the builder,
- one combined re-roll prompt for everything that needs art (outfit lock first, "keep the attached sheets' outfit exactly", exact limb numbers from `tools/<fighter>_prompts.py`, crisp edges and no glow, standing height stated),
- decisions batched for the owner (accept lookalike risk, redraw now or later, merge to main?).
Do not write to main or merge without the owner's yes. Never copy another session's attribution lines into commits.

## Keep the lessons current

If this check finds a new Gemini behaviour or a new fix, add it to the table in `docs/art/SPRITE-PIPELINE.md` and `docs/art/SPRITE-LESSONS.md`; if it can be measured, add it to `tools/pack_check.py`.
