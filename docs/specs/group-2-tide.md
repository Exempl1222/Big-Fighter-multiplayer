# Group 2: Tide (water, control). Tempo: flowing, medium (6-8 tick wind-ups), long-lasting effects

**New status `freeze`** (the Little Fighter ice moment).
- A frozen fighter is held like stun (reuse `enterStun` / `stunGate`; frozen counts wherever stun holds the fighter) but
  in place: no hurt slide. Duration from the hit.
- **Shatter:** the next undefended hit on a frozen fighter deals +30 damage (`FREEZE_SHATTER_BONUS` in constants.ts),
  removes the freeze and always knocks down. Push a `{ type: 'shatter', id, x, y, z }` event.
- Freeze never stacks with knockdown: a hit that knocks down does not apply freeze.
- Client: an ice block over the fighter (`statusVisual` + `StatusView`), pale blue tint; shatter = white/blue shard burst.

**Signature 1: Ice Pillars** (DvA, replaces `frostPool` and the `frostPool` projectile; stays the 150-MP signature).
- Frames: 8-tick `kneel` wind-up, 4-tick `groundRaise` (spawn), 12-tick `idle`.
- Spawn 4 `icePillar`: `count 4, xStep 60, delayStep 4` (they erupt one after another, moving away from Tide).
  Pillar: `w 44, h 110, speed 0, stationary, ttl 26, zRange 34, spawn { x 70, y 0 }`, hit damage ~30, knockback [0, 0],
  hitstun 10, fall 0, status `freeze` 50.
- Client: unarmed pillars show as a crack in the floor; armed ones as tall ice spikes (new shape, not `pool`).

**Tidal Wave** (D>J, replaces `riptideSurge`; ends the multi-hit-dash clone cluster).
- Frames: 6-tick `pushGather`, 3-tick `pushPalms` (spawn), 12-tick `idle`.
- Projectile `tidalWave`: `w 70, h 90, speed 6, ttl 60, pierce 8, rehit 6, zRange 40`, hit damage ~12, knockback [6, 1]
  in travel direction, hitstun 8, fall 0: it carries foes along. Last hit is not special (it is the ttl end).
  Moving `rehit` already works: a target is re-hit every `rehit` ticks and re-hits never spend pierce (pierce counts
  distinct targets).
- Budget: extend the EV model for moving `rehit` projectiles (expected hits = min(3, ttl / rehit)) with an anchor value.

Undertow (the only pull) and Ice Wall (the only projectile blocker) stay as they are.
