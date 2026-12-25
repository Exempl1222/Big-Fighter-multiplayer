# Campaign enemy sprites: the prompt to paste (five enemies)

Session 1 designs all five together, then builds the Scrapper. After that, one session per enemy: Bruiser, Duelist, Lancer, Marksman.
Copy everything below the line, set the enemy on the first line, and paste it into a new session.

---

**Enemy for this session: SCRAPPER** (then BRUISER, DUELIST, LANCER, MARKSMAN)

Make this campaign enemy's sprites in PixelLab with the sprite-check skill. Stop at every owner gate and wait for my go before spending on the next stage. Do only this enemy, except stage 0, which designs all five at once and runs only in the Scrapper session.

## What makes an enemy different from a hero or boss
- **Up to 12 are on screen at once.** I must be able to tell the five types apart in a crowd, at game size, by silhouette first and colour second. Detail matters less than on a hero.
- Today's in-game art is a recoloured Kenney puppet: a placeholder, not an identity reference.
- **They are many copies of one drawing.** They need to look like rank and file, not like a named character, and never like one of the roster.
- **Read first:** `data/npcs/<enemy>.json` (its id is `npc-<enemy>`), `docs/superpowers/specs/2026-12-03-campaign-design.md` (tiers, stages), `docs/art/PIXELLAB-PLAYBOOK.md` (above all "Bosses" and its Malcor part: rigid props set on in code), `docs/art/SPRITE-LESSONS.md`. Worked example: `docs/art/malcor-pixellab/`.
- **Tools know `data/npcs/`** (done in the Scrapper session): pass the id, `npc-<enemy>`, to any of them. `sprite_steps.mjs` starts the match as Kael and swaps the enemy in.
- **Design approved:** `docs/art/designs/ENEMIES.md` and `ENEMIES.png`. **Skeleton mockups of every pose come before any generation** (owner): `docs/art/enemies-pixellab/mock.py`; `clips.py` draws them.
- **The pack id is the def id** (`npc-scrapper`), so `framesFor` finds it with no new lookup.

## The army (direction for stage 0, open to challenge)
They serve Malcor, the Hollow Crown: black iron, tarnished gold, a little violet, blank gold masks, the sunburst from his halo and his throne room (`assets/stages/hollow-throne/`, the kneeling knights). Rank shows in how much of it they wear: a Scrapper has a cracked half mask and rags, a Lancer near-full armour.
**One accent colour per type** so a crowd reads at a glance. Proposal: Scrapper bone, Bruiser rust, Duelist steel blue, Lancer violet, Marksman moss green.
**Watch for:** black on the dark stages (Ember Shrine, Hollow Keep). Keep the bodies mid-tone with a light edge. Vesh, Echo and Malcor are dark too: no enemy may be mistaken for them.

## Enemy blocks
Numbers are rigScale, hurtbox, walkX / runX, HP. "Poses" is the count of rig poses the enemy uses today, without the 16 walk and run frames.

| Enemy | Role | Numbers | Poses | First met |
|---|---|---|---|---|
| **Scrapper** | Weakest and most common (31 in the campaign). Scrawny street thug, hunched, bare or wrapped fists. Punch, kick, uppercut. Malcor's Royal Decree also summons two | 0.95, 36 x 88, 3.4 / 7.5, 200 | 22 | Stage 1, Old Market |
| **Bruiser** | Wide, slow, top-heavy. Shoves, punches, ground slam, stomp. Picks up and throws crates and swings weapons it finds | 1.1, 44 x 100, 3.0 / 7, 250 | 26 | Stage 2, Harbour Docks |
| **Duelist** | Upright fencer, one blade (rig length 40). Thrusts and wide cuts, special Duel Slash. Must not look like Sable | 1.0, 38 x 90, 4 / 9, 300 | 22 | Stage 3, Watchtower Road |
| **Lancer** | Tall soldier, two hands on a long spear (rig length 66). Outranges you, special Lance Thrust | 1.02, 38 x 90, 3.6 / 9, 300 | 22 | Stage 3 |
| **Marksman** | Light, hooded, bow (rig length 34). Keeps its distance, kicks up close. Must not look like Wren | 0.98, 34 x 86, 4.3 / 9.5, 300 | 25 | Stage 3 |

- **Poses that need splitting:** several moves share one drawing, so a special looks like a jab. Duelist: Duel Slash is drawn like `attack2`. Lancer: Lance Thrust is drawn like `attack1`. Give each special its own wind-up and hit. The Scrapper's five attacks all start from the same `punchWind`: give at least the uppercut its own.
- **The player must see the hit coming.** Every wind-up is a clear, different shape. That matters more here than style.
- **Weapons:** PixelLab draws the body and closed fists only. Set one drawn blade, spear or bow on in code, the way Malcor's mace was done, so its length never changes. For the Marksman use `tools/pixellab/bow_clip.py` and `bowstring.py`; the arrow in flight stays the game's.
- **Bruiser:** every frame that can hold an item needs a `grip`, and carrying a crate overhead must look right. Check whether the other enemies ever hold items before spending on their carry frames.

## Rules for all five
- Strict side view facing right, face in profile. Pixel art that matches the shipped roster.
- Body, clothes and weapon only: no glow, sparks or slash trails in the sprite.
- Original design. CC0 or self-made references only, no lookalikes of a known game's enemies.
- Every pose the enemy uses gets art, including the roll, the get-ups and lying. The roll frames can come from one tuck frame turned in code, as in the builder.
- Do not change damage, hitboxes, timing or AI. If a pose needs different timing to read well, tell me instead.

## Stages
0. **Design all five (Scrapper session only, about 30 to 45 generations).** Two directions for the whole army, each as a line-up of five side-view figures at true relative size next to Kael and Malcor, plus black silhouettes of all five. Then the free test that matters most: a mock-up of 10 mixed enemies on Old Market and on Hollow Keep at game zoom. Say which types get confused. I pick one direction and give notes. Save the approved line-up to `docs/art/designs/ENEMIES.png` with a short decision record beside it, commit it, and use it as the identity reference in every later session.
1. **Base (about 15).** 4 candidates at the sharp 168 px recipe, with Sable's idle as `style_image` and the approved line-up crop as identity. Show the best in game next to Kael on the enemy's first stage. I pick.
2. **Skeleton check (free).** Compare every pose skeleton with the base's body size, rescale anything more than 5% off.
3. **All poses, then ONE batched fix pass (about 25 to 45).** Similar poses together, risky ones sent twice, ground poses in their own clips. Show every frame on the full 256 canvas. Before the fix pass, rank what is still wrong by how visible it is in a crowd, and skip what nobody would notice.
4. **Walk and run mock-ups (free).** 8 frames each from `gait.py`, with this enemy's own body language. GIF at game speed over a scrolling floor, and check that no foot slides. No PixelLab until I approve.
5. **Generate the cycles, build, check (about 6 to 10).** `pack_check` 0 failures, `npm test`, build, smoke. Capture every move, block, hurt, fall, get-up and roll. Then play the enemy's real waves with `?test=1&campaign=normal&p1=kael&cstage=<n>` (0 Scrapper, 1 Bruiser, 2 the other three) and show a crowd shot. Report frame rate and load time before and after with 12 enemies on screen. Give me go / go with fixes / no-go.
6. **Ship to main only on my yes**, following the CLAUDE.md checklist. Splitting poses changes `dataVersion`: confirm the Render server redeployed. Update `assets/LICENSES.md` and the playbook (an "Enemies" section: what to reuse for the next one).

## Each gate
Lead with the answer, show one contact sheet or GIF, list generations used (job receipts, not the balance), say where it is weak, and batch every decision for me into one question.

**Budget:** about 45 to 85 generations per enemy, hard stop 90, plus the design stage once. All five together: hard stop 495. Check the balance before each stage and tell me if it cannot cover what is left. After the Scrapper, compare its real cost with this estimate and correct the budget here.

## Lean recipe (use this from the Bruiser on)

The Scrapper's pose round measured it: two seeds of every clip cost 18, and one seed alone already gave a clean frame for 18 of the 20 drawn poses (the other two were smudged in both seeds). Replaces the older budget and "two seeds" lines above.
`create-1-direction-object` already drew the enemies at 168 px with empty fists, so the approved design doubles as the base.

1. **No base round.** Use the approved figure (`docs/art/enemies-pixellab/design/af_*.png`) as the anchor, the Bruiser included (owner: save the cost).
   If his face stays turned to the viewer in the first clip, fix that then, not before.
2. **Full clips, one seed.** A clip costs 3 whether it has 8 or 14 frames, so all poses go in two clips of 14 (6). Use the spare slots to send risky poses twice in a row.
3. **Fixes ride along.** Walk and run are 10 frames each with the warm-up, so each cycle clip (3) has 4 free slots: put the pose redos there, after the cycle frames.
4. **A second seed only for a clip that fails the eye check** (3), never up front.
5. **Free first:** block-hit is the block nudged back, lying and tuck can be turned in code, weapons are set on in code.

About 12 an enemy, 9 in reserve. New hard stop: 25 an enemy. Skeleton mockups for any enemy: `python3 docs/art/enemies-pixellab/mock.py <enemy> <outdir>`
(it also flags a hand or foot that would leave the canvas or sink into the floor: a clipped fist is a paid redo).
