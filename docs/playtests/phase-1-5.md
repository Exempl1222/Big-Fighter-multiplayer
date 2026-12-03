# Phase 1.5 playtest notes (all 31 specials)

**Automated pass only; human playtest pending.**

Method: a scratch Playwright script (headless Chromium, 960x540, deviceScaleFactor 1, not committed) opened `vite preview` with `?test=1&p1=<id>&p2=<id>` once per special, so every special ran in a fresh world. The commands themselves (Defend, direction, Attack/Jump, with 50 ms between presses) were sent as real keyboard events, so key mapping, the key latch and command detection were exercised. An in-page recorder sampled `window.__bf.world` every 8 ms (hp, mp, statuses, state, moveId, position, projectiles, helpers) and the per-tick hp changes below come from it.

Test shortcuts, all via `__bf`: fighters were placed with `place()` (P1 at x 400, z 110, the dummy 60 to 400 px ahead, same z), and mp was set to 300 before each special so the cost could be read as a delta. The dummy is Brakka (600 hp, idle) except where Brakka casts (dummy Kael), Sable Riposte and Tide Ice Wall (dummy Kael attacking on P2 keys). Replay, Overclock, Recall and Skip needed set-up (a basic combo, a turret, a long walk) before the cast. Measured mp deltas include regen (0.5 per tick), so a cost reads about 0.5 low per tick of cast time (e.g. 49.5 for a 50 mp special); costs below are the dip below 300.

## Per-special results

All 31 pass. "dmg" is hp lost by the dummy; hits are listed as ticks after the cast started.

| # | Fighter | Special | Result | Measured |
|---|---|---|---|---|
| 1 | Kael | D>A Gale Shot | PASS | 1 projectile, hit at tick 23, 45 dmg, mp -49.5 (50). Dummy knocked back, no knockdown. |
| 2 | Kael | D^A Updraft | PASS | 60 dmg, dummy `fall` -> `lying`, Kael airborne during spinKick, mp -79.5 (80). |
| 3 | Kael | D>J Cyclone Dash | PASS | 3 hits x 24 (72) at ticks 8/15/22, last hit knocks down, Kael travelled 120 px, mp -89.5 (90). Only 2 hits if the dummy is at 40 px (see feel). |
| 4 | Brakka | D>A Boulder Toss | PASS | `boulder` arcs and hits at tick 29, 70 dmg, knockdown, mp -74.5 (75). |
| 5 | Brakka | DvA Ground Slam | PASS | 60 dmg, knockdown, mp -119.5 (120). |
| 6 | Brakka | D>J Fault Line | PASS | ground projectile hits at tick 34, 50 dmg, dummy popped up to y 26 and fell, mp -99.5 (100). Pierce 3 not exercised (one enemy). |
| 7 | Morrow | D>A Seeker Orbs | PASS | 2 orbs, both hit (2 x 25 = 50), mp -79.5 (80). |
| 8 | Morrow | D^A Starfall | PASS | Marker spawns unarmed at the dummy's position (ticks 4-33, 30 ticks), then falls from y 300 and hits for 90 with knockdown at tick 45, mp -149.5 (150). Marker ring screenshotted, see below. |
| 9 | Morrow | D>J Blink | PASS | x 400 -> 560 (160 px), mp -49.5 (50). Invuln not observable here. |
| 10 | Morrow | DvJ Ward | PASS | `shield` amount 80, 150 ticks (counted 149 -> 1). Three attack1/2/3 hits (25+30+45 = 100) took 80 off the shield and only 20 hp: overflow works. mp -99.5 (100). Self-cast only (no ally in a 1v1). |
| 11 | Vesh | D>A Umbral Claw | PASS | 3 hits x 18 (54) at ticks 7/13/19, last hit knocks down, mp -59.5 (60). |
| 12 | Vesh | D>J Shade Step | PASS | 300 px away: Vesh ends at x 740 (dummy x 700), 40 px behind, facing -1 (the dummy), mp -69.5 (70). |
| 13 | Vesh | DvJ Smoke Veil | PASS | `invisible` for 90 ticks (counted 89 -> 4), fighter drawn at alpha 0.12, mp -69.5 (70). |
| 14 | Tide | D>A Undertow | PASS | hit at tick 29, 30 dmg, `slow` applied, dummy pulled 8 px toward Tide, mp -74.5 (75). |
| 15 | Tide | DvA Frost Pool | PASS | Pool at x 480 (80 ahead), 5 rehits x 8 = 40 within the recorder window (ticks 9-69, every 15); the pool lives its full ttl of 120 ticks and the kit test pins 8 rehits x 8 = 64 over its whole life, so the 5 is the recorder window, not a shorter pool, `slow` kept refreshed, mp -79.5 (80). Dummy not moved (knockback [0,0]). |
| 16 | Tide | DvJ Ice Wall | PASS | Wall at x 460; P2 Kael's Gale Shot from x 700 vanished at x 494 (just in front of the wall), P1 hp unchanged, mp -74.5 (75). Wall deals no damage. |
| 17 | Pyra | D>A Ember Volley | PASS | 3 embers x 25 + `burn` (3 per 10 ticks): dummy -78 over 43 ticks, mp -59.5 (60). |
| 18 | Pyra | D>J Inferno Dive | PASS | 55 on the dive hit plus burn ticks of 3, knockdown, Pyra moved +128 px, mp -99.5 (100). |
| 19 | Pyra | DvA Flare Burst | PASS | 45 + burn 3 per 10 ticks, knockdown, mp -119.5 (120). |
| 20 | Sable | D>A Crescent Slash | PASS | 45 dmg at tick 10, knockdown, mp -64.5 (65). |
| 21 | Sable | DvA Riposte | PASS | The dummy's attack1 landed during the stance: Sable took 0, `riposteStrike` fired for 80, knockdown, mp -74.5 (75). |
| 22 | Sable | D>J Blade Rush | PASS (fixed in the fix wave) | Originally 3 hits x 20 = 60 (not 4 x 20) because the knockdown finisher fell behind Sable; fixed by widening the hitboxes (x -40, w 120): an unpinned dummy at 80 px now takes all 4 hits (80) and is knocked down. mp -99.5 (100). |
| 23 | Wren | D>A Volley | PASS with a known issue | 3 arrows fanned in z. Dummy at 60/100/150 px: 3 hits (90). At 250 and 400 px: 1 hit (30). See below. mp -44.5 (45). |
| 24 | Wren | D^A Charged Shot | PASS | Charge is linear: hold 0 ms = 30, 150 ms = 38, 450 ms = 56, 700 ms = 70, 1000 ms = 88, 1500 ms = 90 (capped at 30 ticks). mp -89.5 (90). Pierce 3 not exercised. |
| 25 | Wren | DvA Snare Arrow | PASS | 25 dmg + `snare`, mp -49.5 (50). |
| 26 | Rook | DvA Deploy Turret | PASS | Turret placed 50 px ahead, bolts at 20-tick intervals (ticks 47, 67), 15 each, mp -124.5 (125). |
| 27 | Rook | D>A Overclock | PASS | With a turret, bolts every 10 ticks (ticks 15, 25, ... 75), 7 bolts x 15 = 105 in 84 ticks, mp 75 (about -74.5 on the dip convention of the other rows; the originally noted -71.5 was net of regen over the whole window). |
| 28 | Rook | D^A Recall | PASS | Turret removed, mp 100.5 -> 158.5 (+40 refund plus regen). |
| 29 | Echo | DvA Replay | PASS | After attack1-3, Replay spawns an `afterimage` helper; it hit for 18 (attack2's 30 x 0.6), mp -89.5 (90). |
| 30 | Echo | D>A Feedback | PASS | hit at tick 16 from 150 px, 15 dmg + `stun` 30, mp -49.5 (50). |
| 31 | Echo | D>J Skip | PASS | After a 2.1 s walk from x 100 to 377, Skip put Echo at x 139.6, which is its position 60 ticks earlier, mp -49.5 (50). |

Basic combo (three attack1 taps, about 230 ms apart), against Brakka (Kael for Brakka): every fighter chains attack1 -> attack2 -> attack3 with damage 25 + 30 + 45 = 100, and Brakka and Rook (heavy, 1.2x) 30 + 36 + 54 = 120. Hits land at about ticks 3, 16, 31 (heavies 5, 20, 37).

Console errors: none in any run.

## Known items from earlier tasks

- **Starfall marker ring:** now seen (`img/p15-starfall-marker.png`). A thin purple ellipse about 50 px wide at the target's feet, easy to miss against the green ground and small compared with the 60 px hit width. It stays for the 30 marker ticks and the star is visible as a purple rock on the way down (not screenshotted separately). Suggest a larger, brighter, pulsing ring sized to the hit width. Only a dummy that stands still gets hit: the marker is fixed at the position at cast time, which is the intended dodge window.
- **Wren Volley side arrows:** confirmed. The fan is vz -2/0/+2, so at 5 ticks the side arrows are at z 100/120 against the target at z 110; the hit range in z is 14 px, they leave it at roughly 7 ticks (about 100 px at speed 14), and past about 150 px only the centre arrow connects. Measured 90 dmg at 150 px and under, 30 dmg from 250 px. Close up it is Wren's best special per mp (90 for 45); at range it is a 30-dmg arrow. Either intended (rewards range control) or lower vz to +-1 so the fan widens more slowly; a human should decide.
- **Vesh's select tile:** the dark body (0x3a3a52) on the tile fill (0x34344a) is nearly invisible when the tile is not highlighted, and still hard to read when highlighted (`img/p15-select-vesh.png`, P1 cursor on Vesh). Suggest a lighter tile for Vesh, or a thin accent-colour (0x9c7bd6) outline on every select-screen figure.
- **Unspecified picks:** Starfall ttl 70 behaves fine (marker 30 + fall about 17 ticks, hit at tick 45, well inside ttl). Frost Pool knockback [0,0] works as intended: the dummy is slowed and damaged but never pushed, so it can stand in the pool; players may expect a small knockback so the pool controls space. Optional: give it kb [1,0] or leave.

## Bugs found

No sim bugs were found in this automated pass (the final whole-branch review found and fixed several later, see the fix wave report). Findings that are data or design:

1. **Blade Rush loses its last hit (fixed in the fix wave: hitboxes now x -40, w 120, 4/4 hits on an unpinned dummy at 80 px; the kit test no longer pins the dummy).** The kit test pins the dummy in place so all 4 hits land, but in play Sable dashes 11 px per tick through the target (hitbox 80 px forward) and the 4th hit (the knockdown finisher, fall 60) falls behind her. Measured: dummy at 40 px = 2 hits, 80 and 120 px = 3 hits (60 dmg), 200 px = 2 hits; never a knockdown. Cyclone Dash (3 hits, last = knockdown) and Umbral Claw land all 3 at 70-80 px, so only Blade Rush's 4-hit, 16-tick shape outruns the target. The fix was a wider hitbox reaching back behind Sable (ROSTER does not specify box size, so no ROSTER number changed).
2. Cyclone Dash and Blade Rush at 40 px lose a hit because the dummy is shoved out of the front of the hitbox by the earlier hits. Minor.

## Feel and balance observations (one automated pass, treat as hypotheses)

- Most projectile specials are safe at range and the dummy cannot dodge, so damage per mp is the only guide: Boulder Toss 70/75 mp is the best single-hit value; Starfall 90/150 mp is the worst on paper but is a guaranteed knockdown against anyone who stays still.
- Pyra's Flare Burst (120 mp, 45 + burn) and Brakka's Ground Slam (120 mp, 60) both cost more than they deal for a close-range-only move; Pyra's Ember Volley (60, about 78 with burn) is the standout.
- Rook: Overclock for 75 mp roughly doubles turret dps for 120 ticks: 7 bolts (105) in the first 84 ticks versus 4 (60) without. That is only 45 extra damage for 75 mp, so it is probably underpowered unless the turret keeps drawing hits; Recall refund 40 is a fair way to reposition.
- Charged Shot: full charge needs a 1 s hold; the 90-dmg shot costs the same mp as the tap, so the charge is pure risk/reward and reads well.
- Ward: 80 absorb for 100 mp is smaller than one basic combo (100), so it is weak in a 1v1. Self-cast only here; the ally branch is untested (no team games yet).
- Smoke Veil: fades to 0.12 alpha and the HP bar stays (see `img/p15-smoke.png`: Vesh is a ghost beside Brakka); it is a pure mind game, there is no gameplay penalty to attackers beyond not seeing the target.
- Replay: the afterimage plays back the last 90 ticks, so it only has value after the cast follows an attack string; a cast from idle spawns a harmless ghost. It would help to hint that in the select-screen text.
- Stun ticks count down during hit-stop: a Feedback stun of 30 ticks costs about 27 ticks of actual control loss, because 3 of them are spent frozen in the hit's own hit-stop.
- Combo mashing at 230 ms spacing works; see phase 1 note about a tight chain window, unchanged.

## Tuning suggestions

1. Blade Rush: done in the fix wave (hitbox x -40, w 120).
2. Starfall marker: bigger and brighter ring (client only).
3. Vesh select tile contrast (client only).
4. Wren Volley: decide whether the range falloff is intended; if not, reduce vz to +-1.
5. Frost Pool: optional small knockback; Overclock: consider 60 mp or a damage bonus.

## Screenshots (in `docs/playtests/img/`)

- `p15-starfall-marker.png`: Morrow (purple) and Brakka; the Starfall marker is the thin purple ring at Brakka's feet.
- `p15-frostpool.png`: Tide (blue) and Brakka inside the translucent teal Frost Pool, tinted blue by slow with frost particles.
- `p15-volley.png`: Wren's three arrows in flight, fanned in z (the three small ground shadows under the arrows).
- `p15-turret.png`: Rook's turret beside him, a bolt leaving toward Brakka.
- `p15-smoke.png`: Vesh under Smoke Veil at about alpha 0.12, Brakka at the right.
- `p15-select-vesh.png`: select screen with the P1 cursor on Vesh, showing the low-contrast tile.
