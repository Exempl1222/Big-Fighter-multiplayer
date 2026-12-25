# Marksman sprites: the prompt to paste into a new session

Copy everything below the line.

---

Make the campaign **Marksman**'s sprites (`npc-marksman`) in PixelLab with the sprite-check skill. He is the last of five enemies; the Scrapper, Bruiser and Duelist are live, and the Lancer is being made in another session right now. The look is already approved: do not redesign him.

**Start with free skeletons of every pose, show me, and stop.** Spend nothing beyond the 0.1 skeleton estimate until I say yes.

## Read first
- `docs/art/prompts/ENEMIES.md`: the rules for all five, and "Lean recipe" at the end, which replaces the older stages and budget.
- `docs/art/designs/ENEMIES.md`: decisions and lessons so far. The Duelist section is your worked example.
- `docs/art/enemies-pixellab/`: `mock.py` (skeleton sheet and GIF), `clips.py` (paid clips), `picks.py`, `sword.py` (a weapon set on in code), `ledger.jsonl` (receipts). Poses live in `tools/pixellab/moves.py`, walk and run in `tools/pixellab/gait.py`.
- `docs/art/PIXELLAB-PLAYBOOK.md`, the Wren row and Gotchas; `tools/pixellab/bow_clip.py` and `bowstring.py`.
- `data/npcs/marksman.json`: his moves today.

## Who he is
- **Look:** `docs/art/enemies-pixellab/design/af_5.png`: moss green hood and cloak, blank gold mask, brown leather, quiver on his back. It has empty fists, so use it as the anchor; no base round.
- **Feel:** light and careful, keeps his distance. Must not be mistaken for Wren, our playable archer: compare them side by side at game size.
- **Fights with his bow.** Today the first two combo shots and the special share one draw drawing, all four shots share one release, and his jump attack is a plain kick. Give each its own readable shape:

| Move | Today (ticks) | Idea, open to challenge |
|---|---|---|
| Combo 1, snap shot | draw 3, release 2 | quick half draw from the hip, bow canted |
| Combo 2, quick shot | draw 2, release 2 | low shot from a crouch, nearest to the arrow's real height |
| Combo 3, power shot | full draw 5, release 3 | full draw, string to the jaw, big recoil on release |
| Special, Shoot | draw 8, release 3 | plants his feet, aims long; clearly different from combo 3 |
| Run attack (melee hit) | dash 2, hit 5 | sliding kick or a shove with the bow |
| Jump attack (melee hit, hops back) | wind-up 2, hit 6 | kick off the target, bow held clear |

He never picks up items, so he needs no carry or throw art.

## Rules that already cost us
- **The bow is set on in code**, the same size in every frame (rig length 34 game px), on the fist as drawn, fingers in front. String and nocked arrow in code too. Never name a bow, arrow or string in a PixelLab prompt, or it draws one. The arrow in flight stays the game's.
- **Arrow line:** every arrow appears 30 px ahead of him and 40 px up (`DEFAULT_SPAWN` in `shared/src/projectiles.ts`), about waist height, while a standing archer aims at shoulder height, about 65. Work this out before posing: aim from lower stances, or tell me if a tall pose needs the arrow raised. That changes who it hits, so it is my call; don't move it yourself.
- **RIGHT is the near side** in the skeletons. He faces right, so the bow goes in the far (LEFT) hand and the near hand draws the string.
- **Joints in human range, hands and feet inside the canvas.** `mock.py` prints both checks. Leave side room for the bow (the Duelist uses 384 px wide frames).
- **Arm swing:** `mock.py` prints it for walk and run. Aim for about 25% on the skeleton: drawn frames come out near 70% of that, and `pack_check` needs 12%.
- **Cloak and quiver may flicker** between frames. Check them first in every clip.
- **One seed (31), full 14-frame clips** (3 generations each): two pose clips, one walk, one run. Put redos in the spare slots of the walk and run clips. A second seed only for a clip that fails by eye.
- Do not change damage, hitboxes, projectiles or AI. **Wind-up timing is my call:** show today's timing next to a 5-tick option in the GIF and recommend one.

## Gates
1. **Skeletons (free):** all poses, walk and run on one sheet plus a GIF at game speed, and black outlines of every wind-up at crowd size. Stop for my yes.
2. **Draw (about 12 generations, hard stop 25):** draw one clip first and look at it; carry on only if it is clean. Check the balance first. Another account uses the same key, so count your spend from the job receipts, not the balance.
3. **Build and check (free):** `pack_check` 0 failures, `npm test`, build, smoke (not at the same time as the build). Capture every move facing both ways, then play a real wave: `?test=1&campaign=normal&p1=kael&cstage=2`. Show me him in game, next to Wren, and in a crowd.
4. **Ship to main only on my yes**, by the CLAUDE.md checklist. His data changes alter `dataVersion`, so confirm that the Render server redeployed.

At each gate: the answer first, one sheet or GIF, generations used, where it is weak, and all my decisions in one question.

## Working next to the Lancer session
- Start from the latest `main` and use your own branch.
- Both sessions add entries to `mock.py`, `clips.py`, `picks.py`, `moves.py`, `gait.py`, `tools/build_frames_pixellab.py`, `ledger.jsonl` and `docs/art/designs/ENEMIES.md`. Only add your own `npc-marksman` parts; don't reformat or refactor shared code.
- Merge `origin/main` before you ship. If both sides added lines, keep both, then rerun every check.
