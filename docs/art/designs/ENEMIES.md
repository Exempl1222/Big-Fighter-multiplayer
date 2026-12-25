# Campaign enemies: the approved direction

Line-up: `ENEMIES.png` (identity reference for every enemy session). Single figures: `docs/art/enemies-pixellab/design/af_1..5.png`.

**Decision (owner, 2026-12-24): direction A, the Iron Ranks, with fixes.** Direction B (townspeople, shape and colour first) was the alternative; both are in
`docs/art/enemies-pixellab/stage0.png`. The owner also asked for skeleton mockups of every pose, not only walk and run, before any art is generated.

A's fault was that the Duelist, Lancer and Marksman read as the same grey soldier. The fixes are made in code (`fix_a.py`, no generations); the owner approved them:

| Enemy | Colour | Fix |
|---|---|---|
| Scrapper | bone | none |
| Bruiser | rust | none yet; his base must be a true profile (the design is turned to the viewer) |
| Duelist | blue, head to knee | cloth and breeches all blue, a big crest |
| Lancer | pale plate, bright violet cloth | plate lightened, cloth brightened |
| Marksman | moss and leather brown | grey jacket and iron turned to leather |

Colour gap between types went from 17 to 25 on average, Duelist to Lancer from 6 to 15 (`confuse.py`, a rough measure). Still weakest: the Lancer's average
colour is close to the Hollow Keep floor; the pale highlights and dark outline carry him there.

Weapons in the line-up are drawn in code; the bodies hold empty fists.

**Also decided (owner, 2026-12-24):** the Scrapper's skeletons (`docs/art/enemies-pixellab/scrapper/skeletons.png`), and longer wind-ups for him: 5 ticks (7 was tried and felt too soft) instead of
2 to 3, so the hit can be read. In the data since the build (punch, kick, uppercut; the run and jump kicks keep 2). Side effect, measured in the sim: his first
punch no longer locks the victim into all three hits, a block after hit 1 now works. Changes `dataVersion`, so the Render server must redeploy with it.

## Bruiser: done (2026-12-25)
- **Art:** 26 poses, walk, run, 15 generations, no base round. The first walk failed `pack_check` (arms and torso change 11% a frame); doubling the arm swing in `tools/pixellab/gait.py` gave 24%.
  Lesson: run a walk mockup's frames through the same measure before paying. Real frames came out at about 70% of the mannequin's figure, so aim for 0.25 or more there.
- **Timing (owner: "a little slower"):** wind-ups of the shove, haymaker and slam are 6 ticks (were 4, 4, 5). The shove has its own wind-up (`pushGather`).
- **Walking under a heavy item:** free, a recipe in `tools/build_carry.py`.

## Duelist: drawn and built, waiting for the owner's go to ship (2026-12-25)
- **Owner:** the last three enemies fight with their weapons, so their combos must look different from the first two.
- **Combo:** thrust (blade level at the hip), rising cut (blade low behind), chop (blade over the shoulder). Duel Slash starts from a salute, upright with the blade straight up. Also a charging thrust and a jump cut.
- **Sword:** near hand, `blade` angle per pose in `tools/pixellab/moves.py`, 40 game px (the sim's length). Set on in code; PixelLab draws an empty fist.
- **Preview:** `duelist/skeletons.png` and `.gif`. `mock.py` now also prints the arm-swing measure of the walk and run.
- **Copies of one enemy** each get their own light shade in game (`client/src/render/copies.ts`).
- **Drawn (12 generations, no retries):** four clips, seed 31. The salute, the jump take-off and the jump cut were redone in the spare slots of the walk and run.
- **Blade:** `sword.py` sets the same 40 px blade on every frame, on the fist as drawn, fingers in front. Order: `picks.py duelist`, `sword.py duelist`, `build_frames_pixellab.py npc-duelist`.
- **Timing:** the three combo wind-ups are 5 ticks (were 2, 2, 3), the owner's call. Duel Slash, the charge, the jump cut, damage and reach are unchanged.
- **Known flaws:** rough cape edges in `crouch`, `defend` and `jumpFall`, not seen at game size.

## Marksman: drawn and built, waiting for the owner's go to ship (2026-12-25)
- **Drawn:** 12.1 generations, four clips, seed 31, no failed clip. The slide wind-up, power draw, sliding kick and jump kick were redone in the spare slots of the walk and run.
  The drawn crouch smudged, so the second get-up frame stands in for it.
- **Combo:** snap shot from the hip with the bow tilted; quick shot leaning away, front leg stretched out; power shot drawn tall with the bow raised, then a drop into a wide lunge.
  Shoot goes down on one knee. The run attack is a sliding kick, the jump attack kicks off with the bow held clear.
- **Bow:** `bow.py` sets the same 34 game px bow, string and nocked arrow on every frame, on the far fist, fingers in front. Order: `picks.py marksman`, `bow.py marksman`, `build_frames_pixellab.py npc-marksman`.
- **Arrow line:** the arrow leaves 40 game px up; every release puts the bow hand there. The client draws Wren's arrows up to 36 px higher at launch (`launchLift` in `client/src/render/visuals.ts`),
  and he shares her projectile names, so he is left out of that lift. Drawing only.
- **Timing:** all three combo draws are 5 ticks (were 3, 2, 5), the owner's call. In the sim the full combo still lands on a victim who blocks after hit 1. Shoot, the kicks, damage and reach are unchanged.
- **Known flaws:** speckled far fist in `defend` and `defendHit`, not seen at game size. Shoot still floats the forest element's music notes over him, made for Wren.
