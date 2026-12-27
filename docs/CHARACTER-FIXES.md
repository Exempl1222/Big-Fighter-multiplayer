# Character fixes backlog

Minor character tweaks to fix later. Add a line when you spot something; tick it off when it ships.
Bigger design problems (clones, identity) live in `CHARACTER-REVIEW.md`, not here.

**Size:** S = a number in JSON, M = a pose or skin change, L = needs sim code.

## Design rules

- **Signatures should feel powerful.** A signature special gets a clearly visible hitbox, an effect sized to match it, and enough active time to land.
- **Launchers throw particles upward.** Shipped: any hit with lift >= 8 and at least twice its push.
- **Launchers launch.** Any knockdown hit with lift >= 7 (and no more push than lift) is boosted x1.5 on launch vy, capped at 12 (`LAUNCH_*` in `constants.ts`); throws are not. Heavier fighters still fly lower. Juggle decay is 0.85 per air hit, floor 4.
- **Effects match the hitbox.** The drawn effect covers the box the sim uses, no bigger and no smaller. Check with `?boxes=1`.
- **Special directions:** up (^) = launchers, down (v) = moves that hit a ground area, forward (>) = moves that travel. When a move fits two, launcher wins, then movement, then ground.

## Where to fix

| Kind of fix | File |
|---|---|
| Damage, knockback, MP cost, frame timing | `data/characters/<fighter>.json` |
| Basic attack reach (all fighters) | `BASIC_HITBOXES` / `SIGNATURE_REACH` in `shared/src/moves.ts` |
| Poses, animation | `data/rigs/humanoid.json` |
| Look (sprite frames) | `data/frames/<fighter>.json`, `tools/build_frames_pixellab.py` |
| Effects | `client/src/render/fxAnim.ts`, `client/src/render/swooshArt.ts`, `tools/build_fx_pixellab.py` |
| Move guide text | `client/src/moveGuide.ts` (then `UPDATE_MOVESETS=1 npm test`) |

## Open

| Done | Fighter | Move / area | Issue | Size | Noted |
|---|---|---|---|---|---|

## Done

| Fighter | Move / area | Fix | Shipped |
|---|---|---|---|
| Rook | Steam Vent | 420 x 110, depth 80, active 10 ticks, knockback [14, 8], push 360; four gears plus steam jets cover the box | 2026-12-05 |
| Wren | Wildsong | 25 per pulse (all three pulses land, so 150 -> 75); damage budget now counts pulses. 35 would still have been 105, over budget | 2026-12-05 |
| Brakka | Avalanche Grab | Works from standing (90 MP, 80 px lunge, grab box 90 wide). Attack while running = Avalanche Rush (50 MP, keeps run speed); without the MP it is the normal run attack. Running jump attack not changed (a grab cannot catch from the air) | 2026-12-05 |
| Echo | Sample | 5 s ward: the next special that hits is caught unharmed and stored; spent on the catch. Glitch shimmer while armed, bigger catch burst | 2026-12-05 |
| Vesh | Nightfall Rise | Claws rake upward on a launcher, plus rising streaks and upward particles | 2026-12-05 |
| All | Launcher hit effects | Hit events carry `launch`; launcher particles fly up, launcher swooshes get rising streaks | 2026-12-05 |
| Pyra | Special hitboxes | Embers 26 x 22, Kindle active 8 ticks, Phoenix Rise 120 wide | 2026-12-05 |
| All | Debug hitbox overlay | `?boxes=1`: hurt (blue), hit (red), grab (yellow), projectile (orange) boxes | 2026-12-05 |
| All | Direction rule remap | Brakka: Avalanche Grab D>J, Fault Line DvJ, Stone Skin D^J. Morrow: Force Wave D>J, Glyph Trap DvJ, Ward D^J. Echo: Bass Drop DvA, Echo Clone D^A | 2026-12-05 |
