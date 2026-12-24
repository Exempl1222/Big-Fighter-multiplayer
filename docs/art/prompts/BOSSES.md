# Boss sprites: the prompt to paste (Solstice, then Malcor)

One session per boss. Copy everything below the line, keep one boss name on the first line, and paste it into a new session.
Run **Solstice first**: no weapon to hold, and it proves the shared boss plumbing that Malcor then reuses.

---

**Boss for this session: SOLSTICE** (change to MALCOR for the second session)

Make this campaign boss's sprites in PixelLab with the sprite-check skill. Stop at every owner gate and wait for my go before spending on the next stage. Do only this boss.

## What makes a boss different from the roster
- **There is no approved design.** Bosses are not in the roster lineup, and today's art is a recoloured Kenney puppet. Treat that as a placeholder, not an identity reference. So stage 0 is a design gate.
- **Read first:** `docs/specs/bosses.md` (story, kits, phases), `data/bosses/<boss>.json`, `docs/art/PIXELLAB-PLAYBOOK.md`, `docs/art/SPRITE-LESSONS.md`, `docs/specs/signature-poses.md`. Worked examples: `docs/art/pyra-pixellab/` (scripts, hand fire, overlay) for both bosses, plus Morrow (hybrid route, `tools/pixellab/prop_clip.py`) for Malcor's sceptre.
- **Phase 2 is a second def** (`solstice@2`, `malcor@2`). `MatchView` and `HelperView` look frames up by `f.def.id`, so without a fix the boss turns back into the puppet at the phase change. Resolve frames by base id (`baseDefId`) and add a test that both phases find the pack.
- **Bosses live in `data/bosses/`, not `data/characters/`.** `frames.test.ts`, `wire_signature.py`, `sprite_steps.mjs`, `gait.py`, `gait_motion.py` and `moves.py` read `data/characters/`. Check `pack_check.py`, `locomotion.py` and the builder too. Teach them the boss folder, including moves in `phaseKits`. Prove every existing pack still builds byte for byte the same.
- **They are drawn bigger**, so the same art looks softer: a 158 px body is enlarged 1.11x for Kael on a retina screen, 1.33x for Rook (shipped), 1.34x for Solstice and 1.45x for Malcor. At stage 1, show the base next to Rook and Kael in game and say if it looks soft. If it does, propose a larger body, but first check that raised arms, the crown and the sceptre still fit the 256 canvas.

## Boss block: SOLSTICE
- **Who:** the Hollow Crown fused Pyra's fire and Tide's ice into one fighter. Stage 4 boss, Ember Shrine. Mood: beautiful, unstable, two halves that disagree. She walks and runs on the ground; she does not float.
- **Numbers:** rigScale 1.2, hurtbox 40 x 100, walkX 4.4, runX 10, HP 1,000, phase 2 "Meltdown" below 40% HP.
- **Fixed:** the lead side is ice and the rear side is fire (hands, sleeves and hair split the same way). Sprites are mirrored when she turns, so lead stays ice both ways. Clearly not Pyra or Tide recoloured: a new silhouette with echoes of both.
- **Open for stage 0:** face, hair, outfit, how hard the split line is.
- **Moves:** Frost Jab, Ember Cross, Thermal Upper; strings Rime Lock (ice palm), Steam Rise (launcher), Cinder Sweep (low trip); specials Frostfire Bolts, Flare Step, Pillar of Ash, Rime Ring, Twin Aura, Equinox (signature).
- **Read of each hit:** ice moves lead with the ice hand, fire moves with the fire hand. Rime Lock and Rime Ring need a clear wind-up shape, because the player must see a freeze coming.
- **Poses to split into her own art:** `punchWind` and `punchHit` (attack1 is ice, attack2 is fire), `powerBurst` and `armsRaised` (phase roar against Equinox and Twin Aura), `groundRaise` (Rime Ring against Equinox, which holds it twice), `dash` (Flare Step against her run attack), `castUp` (Pillar of Ash against Equinox).
- **Drawn by the game, not the sprite:** a small ice glow and fire flame at her drawn hands. Today `FrameImage.fire` draws one flame look for every lit hand, so it needs a per-hand element.

## Boss block: MALCOR
- **Who:** Malcor, the Hollow Crown. He wears the crown that hollows the roster. Final boss, Stage 5, Hollow Keep. A heavy, regal zoner: he never hurries, he passes sentence. Black and gold.
- **Numbers:** rigScale 1.3, hurtbox 46 x 112, walkX 4.0, runX 9, HP 1,480, phase 2 "Collapse" below 50% HP.
- **Fixed:** tall gold crown floating a little above the head, long cape, gold-headed sceptre (staff, rig length 70), black and gold with shadow violet as accent.
- **Open for stage 0:** what is under the crown (a gaunt king, an empty suit of armour with darkness inside, or something stranger), the cape's cut, the sceptre's head. Not a zombie, and not a lookalike of a known game's lich or dark lord.
- **Moves:** Sceptre Jab, Backhand, Crown Breaker; strings Sceptre Drive (armoured lunge), Exile (rising launcher), Gravemark (low sweep); specials Crown Lances, Sovereign Step (teleport strike), Crown Rise, Hollow Grasp (pulling orb), Royal Decree (summons guards), Collapse (signature, phase 2 only).
- **Read of each hit:** attacks come from the sceptre or an open commanding hand, never a fist or a kick. Gravemark is a low sceptre sweep, although its rig pose is `sweepKick`. Collapse is a slow, unmistakable wind-up that ends with the sceptre driven into the floor.
- **Poses to split into his own art:** `punchWind` (4 moves), `slashWide` (Backhand against Sovereign Step), `uppercutHit` (Exile against Crown Rise), `lunge` (Sceptre Drive against his run attack), `castUp` (Crown Lances against Royal Decree), `armsRaised` (roar against Royal Decree), `holdOverhead` (Crown Breaker against carrying a crate).
- **Sceptre:** same hand and same length in every frame, as rig joints through `prop_clip.py`. Check its length on every frame before I see the sheet. The run is a stately, heavy advance, cape trailing. For held swords and crates, follow what Morrow does with his staff.
- **Readability risk:** black robes on a dark stage. The gold trim and a light edge have to carry the silhouette.

## Rules for both
- Strict side view facing right, face in profile. Pixel art that matches the shipped roster.
- Sprites carry the body, clothes and weapon only: no fire, ice, glow, sparks or slash trails. Keep the words "fire" and "flame" out of PixelLab prompts (they painted orange fire into Pyra's hands).
- Original design, CC0 or self-made references only.
- Hair, cape and cloth follow the text description, not the skeleton. Use a separate description for the run.
- PixelLab's RIGHT joints came out as the near side on Pyra, the opposite of the labels in our tools. Check one frame first.
- Every pose either phase uses gets art, including the roll, the get-ups and lying. No borrowed or repeated frames.

## Stages
0. **Design (about 15 to 30 generations).** Three clearly different directions, each as one side-view figure, next to Kael, Pyra and Tide at true relative size, plus a black silhouette of each. Stress-test your own favourite: does it read at game size, and does it look like someone else's character? I pick one and give notes.
1. **Base (about 30).** 8 candidates at 168 px with Sable's idle as `style_image` and the approved design as the identity reference. Then one 15-pose test batch on your pick, including the hardest poses. Show it in game next to Rook and Kael, on the home stage and on Watchtower Road. I pick the base.
2. **Skeleton check (free).** Compare every pose skeleton with the base's body size, rescale anything more than 5% off, list what changed.
3. **All poses, then ONE batched fix pass.** Similar poses together, risky ones sent twice, ground poses in their own clips. Show every frame on the full 256 canvas. Before the fix pass, list what is still wrong, ranked by how visible it is in game, with your cut-off.
4. **Walk and run mockups (free).** 8 frames each from `gait.py`, tuned to this boss's body language. Motion GIF at game speed: current puppet, new skeleton, both over a scrolling floor. Report body lean, arm swing, bob, foot slip, and check frame 8 flows into frame 1. No PixelLab until I approve.
5. **Phase 2 look (free mockup, same gate as stage 4).** Show two options in game: a recolour or overlay of the same frames (default, no generations), and a stronger version with its cost. The change must be visible the moment the health bar crosses the line.
6. **Generate the cycles, build, check.** Frames 7 and 8 first as warm-up. Zoom in on every hand. `pack_check` 0 failures, `npm test`, build, smoke. Capture with `tools/sprite_steps.mjs`: walk, run, every special and string in both phases, the phase change itself, block, jump, get-up, roll, held sword and crate. Play the real boss wave (`?test=1&campaign=normal&p1=kael&cstage=3` for Solstice, `cstage=4` for Malcor). If a check fails, prove whether it is the art or the measurement before changing the tool. Give me go / go with fixes / no-go.
7. **Ship to main only on my yes**, following the CLAUDE.md checklist. Splitting poses changes boss data, so `dataVersion` changes: confirm the Render server redeployed. Update `assets/LICENSES.md`, the playbook (a "Bosses" section), `SPRITE-LESSONS.md` and `docs/specs/bosses.md`.

Do not change damage, hitboxes, timing or AI. If a pose needs different timing to read well, tell me instead.

## Each gate
Lead with the answer, show one contact sheet or GIF, list generations used (job receipts, not the balance), say where it is weak, and batch every decision for me into one question.

**Budget:** Solstice about 190 generations, hard stop 230. Malcor about 220, hard stop 260. Flag it early if you will go over. New projectile and pillar art is a separate project: do not make it here.
