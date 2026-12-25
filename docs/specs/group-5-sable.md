# Group 5: Sable (steel, swordsman). Tempo: precise, short active frames (2-4), tight windows

Signature 1 already hers: Riposte (the only counter).

**Signature 2: Perfect Guard** (passive).
- New CharacterDef field `parry: true`. If Sable entered `defend` **4 or fewer ticks** before a hit lands
  (`PARRY_WINDOW` in constants.ts; she must be facing the attacker, like a normal block), the hit is fully nullified (no
  chip, no push), the attacking fighter or clone is stunned for 20 ticks, and a projectile is destroyed. Event
  `{ type: 'parry', id, x, y, z }` (client: a white steel ring and a ring sound). Holding defend longer is a normal block.
- Do not break the existing counter (Riposte) or defend rules for anyone else.

**Iaido** (D>J, replaces `bladeRush`; ends the multi-hit-dash clone cluster; stays the 150-MP signature).
- Hold the command's last button to sheathe: generalise `charge` so a charge frame holds while the **command's last
  button** (A or J) is held, not always Attack (`repeatButton`-style lookup; existing Attack-charged moves unchanged).
- Frames: 3-tick `counterStance` with `charge { maxTicks 24 }` (was 4 and 30: owner, 2026-12-25), then a 2-tick `slashWide` active frame, then 16-tick
  `idle` recovery (long: a committed cut).
- On the active frame: one hitbox whose width and damage scale with the charge: new Hitbox field
  `chargeScale: { w: [min, max], damage: [min, max] }` (w 180..420, damage 60..120), `x 0, h 70, zRange 20`, knockback
  [8, 6], hitstun 16, fall 100. Then Sable teleports forward by the cut's width (clamped to the stage), ending past the
  victims (use the existing teleport events). Invulnerable during the 2 active ticks.
- Budget: count Iaido at mid charge, like Wren's charged shot.
