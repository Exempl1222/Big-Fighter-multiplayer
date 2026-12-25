# Group 4: Kael, Brakka (Opus: new movement and hit-resolution rules)

## Kael (wind, all-rounder). Tempo: quick in, quick out (3-5 / short / short)

**Signature 1: Tornado** (DvJ, replaces `repulseGale` and the `repulse` projectile; Morrow's Force Wave keeps reflect).
- Frames: 5-tick `crouch`, 3-tick `spin` (spawn), 10-tick `idle`. MP ~80.
- Projectile `tornado`: `w 70, h 120, speed 3, ttl 75, pierce 99, rehit 12, zRange 40`, hit damage ~12, knockback
  [0, 6], hitstun 10, fall 30 (lifts).
- New ProjectileDef fields `pull: number` (px per tick) and `pullRange: number`: each tick, enemy fighters within
  `pullRange` (x/z) that are not KO'd, lying, getting up, held or invulnerable move `pull` px toward the projectile (x and
  z, not past it). Tornado: pull 3, pullRange 100 (was 160: it grabbed people well before they reached the visible wind). Clone bodies are pulled too (they live in helpers).
- Moving `rehit` already works (re-hits never spend pierce; pierce counts distinct targets).

**Signature 2: Tempest Step** (passive air jump; D^J Tempest Leap stays).
- New CharacterDef stat `airJumps` (Kael: 1). Pressing Jump in the air (state `jump`, or after an air move ends) with an
  air jump left: new jump with vy = 0.85 x jumpVy, vx from the held direction (walkX), facing turns to it, the air attack
  is available again, and a `{ type: 'airJump', id, x, y, z }` event (client: a wind ring under the feet). Refills on landing.
- The air attack after a step is still one per jump. Bots do not need to use it.

## Brakka (earth, grappler). Tempo: slowest wind-ups (12-18) but armored

**Signature 1: Super armor.**
- New frame field `armor: true`. A hit landing on an armored frame deals 75% damage (rounded), applies hitstop, but no
  hurt, knockback, fall, push or status; the move continues. Grabs and throws ignore armor. Push an
  `{ type: 'armor', id }` event (client: a stone flash).
- Mark the wind-up frames of Ground Slam, Seismic Uppercut, Boulder Toss and Fault Line `armor: true` and lengthen those
  wind-ups to 12-16 ticks (his tempo).
- **Stone Skin** (DvJ) becomes an armor stance: a new status `armor` (150 ticks): while it lasts, every hit on Brakka is
  treated like an armored frame. Drop its shield.

**Signature 2: Mountain Drop.**
- Avalanche Throw's `release` gets a new field `landingShock: { w, damage, knockback, hitstun, fall, zRange }`: when the
  thrown fighter next lands (fall → lying), a one-tick ground hit centred on the landing spot hits **everyone else** on the
  thrower's enemy team (not the thrown fighter), credited to Brakka. Values: w 240, damage ~45, knockback [3, 8],
  hitstun 14, fall 100, zRange 60. Event `{ type: 'quake', id, x, z }`. State must be JSON-safe (e.g. a field on the
  thrown Fighter cleared on landing, respawn and KO).
