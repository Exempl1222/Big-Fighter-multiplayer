# Character fixes backlog

Minor character tweaks to fix later. Add a line when you spot something; tick it off when it ships.
Bigger design problems (clones, identity) live in `CHARACTER-REVIEW.md`, not here.

**Size:** S = a number in JSON, M = a pose or skin change, L = needs sim code.

## Where to fix

| Kind of fix | File |
|---|---|
| Damage, knockback, MP cost, frame timing | `data/characters/<fighter>.json` |
| Basic attack reach (all fighters) | `BASIC_HITBOXES` / `SIGNATURE_REACH` in `shared/src/moves.ts` |
| Poses, animation | `data/rigs/humanoid.json` |
| Look (parts, pivots, gear) | `data/skins/<fighter>.json`, `tools/build_skins.py`, `tools/gear.py` |
| Effects | `client/src/render/spriteFx.ts`, `tools/build_fx2.py` |
| Move guide text | `client/src/moveGuide.ts` (then `UPDATE_MOVESETS=1 npm test`) |

## Open

| Done | Fighter | Move / area | Issue | Size | Noted |
|---|---|---|---|---|---|
| [ ] | Rook | Steam Vent (D v J) | Hard to see and unclear what it does. Hitbox hard to read (now 300 x 75, zRange 50, active only 5 ticks). Blowback feels small (knockback [8, 4], push 220). Want: a bigger hitbox, much larger blowback, and a steam effect that matches the hitbox. | M | 2026-12-05 |
| [ ] | Wren | Wildsong (D ^ J) | Feels too strong. Hitbox 400 x 180 (covers both sides and juggle height), active 30 ticks (1 s) with rehit 10, so up to 3 hits x 50 = 150 damage for 90 MP. Upward knockback 13 plus the tall box likely re-catches launched foes. Options: cut to 2 pulses (active 20), drop damage to about 35, shrink height to about 120, or add MP. Playtest one change at a time. **Decision: option 2, damage 50 -> 35 per pulse (max 150 -> 105).** | S | 2026-12-05 |
| [ ] | Brakka | Avalanche Grab (D ^ J) | Feels impossible to cast. The sim works (test in `shared/test/brakka.test.ts`), so it is a usability problem. Likely causes: (1) it only works from a run (`requires: running`), and the run must still be in the last 12 ticks (0.4 s) when D, ^, J finish; (2) the grab box is tiny (50 x 80, active 8 ticks, lunge about 100 px), so it whiffs unless the foe is very close; (3) failing the check spends the presses with no feedback, so it feels like nothing happened. Options: widen the box to about 90, lengthen the run window, or allow it from standing with a shorter lunge. Check first with a scripted input test. | M | 2026-12-05 |
| [ ] | Echo | Sample (D > J) catch window | Catch window feels impossible to hit (16 ticks, 0.53 s, must guess the special). **Decision: remove the timed window. Sample becomes a ward:** casting it arms Echo, and the next special that hits her is caught. The first hit tick of that special does no damage, it is stored for Playback, and a catch particle effect plays (glitch pixels plus a flash). Later ticks of a multi-hit special hurt as normal. Open: how long the ward lasts if nothing hits (suggest about 5 s), does it still block knockback and hitstun on the caught tick (suggest yes), does it stack. Needs sim code (`shared/src/combat.ts` sample branch, a new Echo status), a catch fx in `client/src/fx.ts`, and new move guide text. | L | 2026-12-05 |
| [ ] | Vesh | Nightfall Rise (D ^ A) | It launches upward (knockback [3, 10]) but the hit looks like it strikes downward. Likely the shadow look: claw swoosh plus smoke particles with no direction. Fix with the all-launchers rule below. | M | 2026-12-05 |
| [ ] | All | Launcher hit effects | Rule: every launching hit throws its particles **upward**. Today the hit event carries no knockback direction, so the client cannot tell a launcher from a straight hit (`client/src/fx.ts`, hit case). Fix: add the launch direction to the `hit` event in `shared/src/combat.ts`, then bias particles and burst upward when vertical knockback dominates. Covers Brakka, Kael, Pyra, Sable, Vesh launchers and Tide's Geyser. | M | 2026-12-05 |
| [ ] | Pyra | Special hitboxes | Some specials still look too small. Ember Volley: each ember is 14 x 12, the second smallest projectile in the game (only Rook's bolt is smaller; Kael's Gale Shot is 30 x 20). Kindle: 110 x 80 but active only 4 ticks. Phoenix Rise: 85 x 150, narrow for a launcher. Inferno Dive (150 x 80) and Detonation (340 x 120) look fine. Suggest: ember to about 26 x 22, Kindle active 4 -> 8 ticks, Phoenix Rise width 85 -> 120, and check each fx sprite matches its box. Confirm with Eric which moves felt small. | S | 2026-12-05 |
| [ ] | All | Debug hitbox overlay | No way to see hitboxes in game, so size reports are by feel. Add a `?boxes=1` client switch that draws hurtboxes and active hitboxes. Makes every item above faster to check. | M | 2026-12-05 |

## Done

| Fighter | Move / area | Fix | Shipped |
|---|---|---|---|
