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

## Bruiser status (2026-12-25)
- **Drawn:** 26 poses, walk and run, 12 generations, no base round. Face stayed on target, so the skipped base cost nothing.
- **Held back:** the built frames and his data edit are not committed, because `pack_check` fails his walk (arms and torso change 11% a frame, 12% is the floor).
  The arm swing in `tools/pixellab/gait.py` is doubled; its skeletons need the owner's yes, then one 14-frame clip replaces `walk_1` to `walk_8`.
- **Data edit to redo with the frames** (`data/npcs/bruiser.json`): `attack1` wind-up pose `pushGather`; wind-ups of `attack1`, `attack2` and `attack3` 6 ticks (owner: "a little slower").
- **Walking under a heavy item (owner's ask, 2026-12-25):** free, with `tools/build_carry.py` (arms-up frame on the walk's legs), as the other fighters have it.
  A first try on the Bruiser works; his recipe needs the leftover trouser edges trimmed once the new walk is in. `gait.carry_cycle` skeletons are the paid fallback (3 generations).
