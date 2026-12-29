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

## Duelist: done, live (2026-12-25)
- **Owner:** the last three enemies fight with their weapons, so their combos must look different from the first two.
- **Combo:** thrust (blade level at the hip), rising cut (blade low behind), chop (blade over the shoulder). Duel Slash starts from a salute, upright with the blade straight up. Also a charging thrust and a jump cut.
- **Sword:** near hand, `blade` angle per pose in `tools/pixellab/moves.py`, 40 game px (the sim's length). Set on in code; PixelLab draws an empty fist.
- **Preview:** `duelist/skeletons.png` and `.gif`. `mock.py` now also prints the arm-swing measure of the walk and run.
- **Copies of one enemy** each get their own light shade in game (`client/src/render/copies.ts`).
- **Drawn (12 generations, no retries):** four clips, seed 31. The salute, the jump take-off and the jump cut were redone in the spare slots of the walk and run.
- **Blade:** `sword.py` sets the same 40 px blade on every frame, on the fist as drawn, fingers in front. Order: `picks.py duelist`, `sword.py duelist`, `build_frames_pixellab.py npc-duelist`.
- **Timing:** the three combo wind-ups are 5 ticks (were 2, 2, 3), the owner's call. Duel Slash, the charge, the jump cut, damage and reach are unchanged.
- **Known flaws:** rough cape edges in `crouch`, `defend` and `jumpFall`, not seen at game size.

## Lancer: built, waiting for the owner's ship go (2026-12-25)

- **Spend:** 0.1 + 12 generations, four clips at seed 31, no paid retries (the sweep, crouch and hurt redos used spare slots in the walk and run clips).
- **Built:** `spear.py lancer` sets the spear on, `PACKS['npc-lancer']` builds 46 frames, `pack_check` 0 failures; the walk passes the normal 12% arm-motion floor.
- **Hit boxes:** his own `spear` kind (`SPEAR_HITBOXES`); basics end within 3 px of the drawn point. Combo wind-ups 5 ticks, damage unchanged.

- **Owner notes after seeing him (2026-12-25):** the down stab looked long, so the shaft is drawn 14 px back through his hands (`PULL` in `spear.py`), its box ends at 90 like the jab (was 102),
  and the streaks on both down stabs are shorter (`lancer/down-stab.png`). His AI has `usesReach` (`campaign.json`): he stops and swings at 85 px instead of 64, and may start Lance Thrust from as far as it carries.

### Skeletons
- **Combo:** jab (spear drawn back, level), low sweep (point low behind him), overhead stab (both hands overhead). Lance Thrust coils right down, then takes the longest lunge. Also a spear charge and a jump stab.
- **Two hands in every pose, walk and run included** (owner: too heavy for one hand); only knocked down, lying, the first get-up and the roll keep one. `shaft` in `tools/pixellab/moves.py` (angle, gap between the hands) and
  in the lancer's `gait.py` styles (angle, rock, gap): the front arm is solved onto the shaft (`onto_shaft`). The spear is held steady (owner: the tip and front hand moved too much):
  its point stays within 9 game px in both cycles, down from 28. The walk skeleton's arms and torso change only 15% a frame, so the drawn walk may land under `pack_check`'s 12%:
  steady arms are the owner's call here, as for Pyra's glide, so give him his own floor in `tools/locomotion.py` rather than add swing.
- **Grip (owner: "hands should be further back"):** rear hand at the hip, 10 px from the butt, front hand well ahead of it. Spear 84 game px, 74 of them ahead of the rear hand.
- **Hit boxes (owner agreed to "slightly longer and narrower"; exact numbers shown in `lancer/hitboxes.png`):** basics reach 7 to 22 px further and are 27 to 60% thinner, so they follow the shaft.
  Lance Thrust keeps its reach of 130 and gets thinner. Done with the build: the lancer's own `spear` weapon kind in `shared/src/moves.ts` (Morrow and Malcor share `staff` and must not change), its test, and the CLAUDE.md line on shared basics.
- **Preview:** `lancer/skeletons.png` and `.gif`.
- **Marksman:** made in another session, see his section below; prompt in `docs/art/prompts/MARKSMAN.md`.

## Marksman: shipped (2026-12-25)
- **Drawn:** 12.1 generations, four clips, seed 31, no failed clip. The slide wind-up, power draw, sliding kick and jump kick were redone in the spare slots of the walk and run.
  The drawn crouch smudged, so the second get-up frame stands in for it.
- **Combo:** snap shot from the hip with the bow tilted; quick shot leaning away, front leg stretched out; power shot drawn tall with the bow raised, then a drop into a wide lunge.
  Shoot goes down on one knee. The run attack is a sliding kick, the jump attack kicks off with the bow held clear.
- **Bow:** `bow.py` sets the same 34 game px bow, string and nocked arrow on every frame, on the far fist, fingers in front. Order: `picks.py marksman`, `bow.py marksman`, `build_frames_pixellab.py npc-marksman`.
- **Arrow line:** the arrow leaves 40 game px up; every release puts the bow hand there. The client draws Wren's arrows up to 36 px higher at launch (`launchLift` in `client/src/render/visuals.ts`),
  and he shares her projectile names, so he is left out of that lift. Drawing only.
- **Cast effect:** leaves in place of the forest element's music notes, which are Wren's (`castStyle` in `client/src/render/elementFx.ts`).
- **Timing:** all three combo draws are 5 ticks (were 3, 2, 5), the owner's call. In the sim the full combo still lands on a victim who blocks after hit 1. Shoot, the kicks, damage and reach are unchanged.
- **AI:** `keepAway` 260, plus `shotCombo` (`campaign.json`): every 270 to 360 ticks (2.5 times rarer on Easy) he steps in to where all three shots reach (174 px, never under 90), fires the combo, then backs off.
  He needs an attack token to start, then sees the step in through (without that he dithered); Shoot rests for 60 ticks after. Bot fights on Stage 3, wave 2 (30 seeds each for Kael and Brakka): full combos a wave
  1.4 to 6.5 on Normal; damage taken per second from all enemies 10.0 to 11.5 on Easy, 22.7 to 26.2 on Normal, 30.5 to 33.4 on Hard.
- **Known flaws:** speckled far fist in `defend` and `defendHit`, not seen at game size.

## Item drawings (2026-12-29)

A foe picks up, drinks or reads an item when it strikes beside one, so every enemy now has its own drawings for that: clip `items` in `docs/art/enemies-pixellab/clips.py`
(3 generations a call, seeds in `picks.py`). The Scrapper and the Bruiser show the found weapon in hand (`grips.py`). The Duelist, Lancer and Marksman keep their own weapon in hand and strike with that.
Borrowed on purpose: carrying and throwing a crate for those three, and the Scrapper's throw.
