# Character fixes backlog

Minor character tweaks to fix later. Add a line when you spot something; tick it off when it ships.
Bigger design problems (clones, identity) live in `CHARACTER-REVIEW.md`, not here.

**Size:** S = a number in JSON, M = a pose or skin change, L = needs sim code.

## Design rules

- **Signatures should feel powerful.** A signature special gets a clearly visible hitbox, an effect sized to match it, and enough active time to land.
- **Launchers throw particles upward.** See the All / Launcher hit effects item.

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
| [ ] | Brakka | Avalanche Grab (D ^ J) | Can't cast it. It needs a run (`requires: running`), but the Defend press in D ^ J ends the run, so Brakka stops dead before the grab comes out. The grab box is also tiny (50 x 80, active 8 ticks). **Decision:** (1) castable from standing with D ^ J at the normal 90 MP (drop `requires: running`, keep a short lunge); (2) while running, pressing Attack or Jump Attack casts it at a lower MP cost (suggest 50), keeping the run's speed into the lunge. Open: does (2) replace Brakka's normal run attack and running jump attack (suggest: only when he has the MP, else the normal move); exact reduced cost; widen the grab box to about 90 either way. Needs sim code (an MP-costed run-attack override per fighter in `shared/src/fighter.ts`), so build with Opus. | L | 2026-12-05 |
| [ ] | Echo | Sample (D > J) catch window | Catch window feels impossible to hit (16 ticks, 0.53 s, must guess the special). **Decision: remove the timed window. Sample becomes a ward:** casting it arms Echo, and the next special that hits her is caught. The first hit tick of that special does no damage, it is stored for Playback, and a catch particle effect plays (glitch pixels plus a flash). Later ticks of a multi-hit special hurt as normal. Open: how long the ward lasts if nothing hits (suggest about 5 s), does it still block knockback and hitstun on the caught tick (suggest yes), does it stack. Needs sim code (`shared/src/combat.ts` sample branch, a new Echo status), a catch fx in `client/src/fx.ts`, and new move guide text. | L | 2026-12-05 |
| [ ] | Vesh | Nightfall Rise (D ^ A) | It launches upward (knockback [3, 10]) but the hit looks like it strikes downward. Likely the shadow look: claw swoosh plus smoke particles with no direction. Fix with the all-launchers rule below. | M | 2026-12-05 |
| [ ] | All | Launcher hit effects | Rule: every launching hit throws its particles **upward**. Today the hit event carries no knockback direction, so the client cannot tell a launcher from a straight hit (`client/src/fx.ts`, hit case). Fix: add the launch direction to the `hit` event in `shared/src/combat.ts`, then bias particles and burst upward when vertical knockback dominates. Covers Brakka, Kael, Pyra, Sable, Vesh launchers and Tide's Geyser. | M | 2026-12-05 |
| [ ] | Pyra | Special hitboxes | Confirmed by Eric: Ember Volley, Kindle and Phoenix Rise all feel small. Ember 14 x 12 (second smallest projectile in the game; Kael's Gale Shot is 30 x 20), Kindle active only 4 ticks, Phoenix Rise 85 wide. **Decision:** ember to about 26 x 22, Kindle active 4 -> 8 ticks, Phoenix Rise width 85 -> 120, and each fx sprite sized to match its box. Inferno Dive and Detonation stay. | S | 2026-12-05 |
| [ ] | All | Debug hitbox overlay | No way to see hitboxes in game, so size reports are by feel. Add a `?boxes=1` client switch that draws hurtboxes and active hitboxes. Makes every item above faster to check. | M | 2026-12-05 |

## Done

| Fighter | Move / area | Fix | Shipped |
|---|---|---|---|
