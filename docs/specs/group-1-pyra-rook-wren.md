# Group 1: Pyra, Rook, Wren

## Pyra (fire, burst). Tempo: fast to start, long recovery ("burnout")

**Signature 1: Detonation** (DvJ, replaces `cinderField`; delete the `cinderField` projectile).
- Frames: 6-tick `crouch` wind-up, 5-tick `castUp` active, **18-tick** `crouch` recovery (burnout).
- Active hitbox: radial `x -170, w 340, h 120, zRange 70`, damage ~90, knockback [6, 10], hitstun 16, fall 100, burn 90.
- New frame field `selfDamage: number` (applied on frame entry in `applyFrameEffects`): Pyra loses that much HP, never below
  1, not reduced by defend or shield. Detonation uses 30. Push no hit event (the HUD bar shows it).
- MP ~120 (non-signature band: tune damage, keep the self-cost).

**Signature 2: Kindle** (DvA, replaces `flareBurst`, stays the 150-MP signature).
- Frames: 4-tick `pushGather` wind-up, 4-tick `pushPalms` active, 14-tick `idle` recovery.
- Hitbox `x 0, w 110, h 80, zRange 30`, damage ~40, knockback [5, 6], hitstun 14, fall 60, and new HitSpec field
  `ignite: number`: if the target is **burning when hit** (and the hit is not defended), it takes `ignite` extra damage, its
  burn is removed, and a `{ type: 'ignite', id, x, y, z }` event is pushed (client: a big fire burst). Kindle ignite ~70.
- Budget model: count `ignite` at 50% (expected burning). Pyra's basics finisher, run and jump attacks already burn,
  so the combo is attack3 / runAttack, then Kindle.

## Rook (clockwork, summoner). Tempo: slow setup (6-10), then machines do the work

**Signature 2: Self-Overclock** (D>A `overclock`, drop `requires: 'turret'`).
- Gives Rook a new status `haste` for 120 ticks and still overclocks his turret if he has one.
- `haste`: walk / run / z speed x1.4 (`speedMult`), and move frames advance 1.5x: while hasted, on every other active tick
  (`activeTicks % 2 === 0`) a move frame counts down one extra tick. Deterministic, no RNG.
- Client: gold gear tint or steam puffs on the hasted fighter (`statusVisual`).

**EMP Burst becomes machine-vs-machine** (D^J `empBurst`).
- New frame field `emp: { range: number }` (x/z distance from Rook): on frame entry, removes every **enemy** projectile and
  every enemy helper (turret, afterimage, clone: use `removeClone` so the client gets `cloneGone`) inside range, and gives
  enemy fighters in range a short stun (20 ticks). **No silence** (Echo's Mute Pulse owns area silence).
- Replace the two `areaStatus` frames with one `emp` frame, range 180. Push one `{ type: 'emp', id, x, z, range }` event.

## Wren (forest, archer). Tempo: long draws and channels (already longer Wildsong)

**Thornline** (DvJ, replaces `arrowRain` and the `arrowRain` projectile; stays the 150-MP signature).
- Frames: 10-tick `bowSkyward` draw, 4-tick `bowRelease` (spawn), 10-tick `idle`.
- Spawn 5 `thorn` projectiles: `count 5, xStep 55, delayStep 3` (a fence that grows outward). Thorn: `w 34, h 44, speed 0,
  stationary, ttl 150, rehit 30, zRange 30, spawn { x 60, y 0 }`, hit damage ~12, knockback [0, 0], hitstun 8, fall 0,
  status `snare` 40.
- Client: draw thorns as a row of upright brambles (green, leaf particles), not a floor pool.
- Starfall (Morrow) is now the only sky strike.
