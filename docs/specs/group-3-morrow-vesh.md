# Group 3: Morrow, Vesh

## Morrow (arcane, mage). Tempo: long casts (10-20), strongest at range

**Signature 1: Glyph Trap** (D>J, replaces `blink`; Morrow loses his teleport, Vesh keeps the only one).
- Frames: **12-tick** `cast` wind-up, 3-tick `palmDown` (spawn), 8-tick `idle`. MP ~60.
- Projectile `glyph`: `w 60, h 30, speed 0, ttl 450, pierce 1, zRange 30, spawn { x 90, y 0 }` (not `stationary`, so the
  first enemy that touches it consumes it), hit damage ~55, knockback [2, 9], hitstun 14, fall 100 (a launch).
- New ProjectileDef field `maxActive: number` (glyph: 2): spawning one more removes the owner's oldest of that key.
- Client: a slowly turning glyph circle on the floor (arcane look), visible to everyone; the `trap` should read as armed.

Keep Force Wave (the only reflector after Kael's Repulse Gale goes) and Starfall (the only sky strike after Wren's Arrow
Rain goes).

## Vesh (shadow, rushdown). Tempo: fastest (1-3 tick wind-ups), short reach

Signatures already his: Shade Step (only teleport) and Smoke Veil (only invisibility). Remove his grab clone.

**Night Mark** (D^J, replaces `shadowClutch` and its throw move `shadowSuplex` if nothing else uses it).
- Frames: 2-tick `crouch`, 3-tick `lunge` active, 8-tick `idle`. Hitbox `x 0, w 70, h 70`, damage ~20, knockback [2, 1],
  hitstun 10, fall 10, and new HitSpec field `mark: number` (ticks, 180): applies status `mark` with `amount` = the
  attacker's fighter id.
- **Payoff:** the next hit Vesh lands on a target carrying *his* mark (any of his moves, basics included) deals x1.5
  damage (rounded) and silences for 60 ticks, then the mark is removed. Push `{ type: 'markPop', id, x, y, z }`.
  Another attacker's hits ignore the mark.
- MP ~90 (tune with the budget model: count the payoff as +50% of his best basic hit).
- Client: a dark sigil over the marked fighter's head; mark pop = purple claw burst.
