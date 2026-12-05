# Character distinctiveness review (Dec 2026)

**Bottom line.** The *look* layer is already distinct (each element has its own shapes, particles and sounds; see `CHARACTERS.md`). The *verbs* are not. Out of 57 specials, about a third are the same simulation mechanic as another fighter's with a different colour on top. That is why Echo and Morrow feel alike: they share four of six jobs (frail caster, teleport, straight cast, area pulse). Little Fighter gets away with similar animations because every fighter owns at least one mechanic nobody else has (Firen's explosion, Freeze's ice pillars and freezing). We need the same rule: **one signature mechanic per fighter that no one else has, and no special that is a recolour of someone else's.**

Method: read every character file in `data/characters/` and grouped the specials by what the sim actually does (projectile flags, hitbox, status, teleport, grab), then by the poses they play. Numbers come from the JSON, not from playing.

---

## 1. Mechanic clones (same sim behaviour, different colour)

| Cluster | Who | What is identical | Severity |
|---|---|---|---|
| Floor field that ticks and applies a status | Pyra *Cinder Field*, Tide *Frost Pool*, Echo *Lag Field* | All three are 200 px wide, stationary, rehit every 15 to 20 ticks for 7 to 14 damage. Only the status differs (burn / slow / slow). Tide and Echo even apply the **same** status. | High |
| Reflecting push wave | Kael *Repulse Gale*, Morrow *Force Wave* | Both pierce, reflect projectiles, push ~300 px, are unblockable, spawn at the feet. | High |
| Sky strike on the nearest enemy | Morrow *Starfall*, Wren *Arrow Rain* | Both: marker on the target, short delay, falls from 250 to 300 px, 100 damage, 150 MP. | High |
| Teleport with invulnerability | Echo *Skip*, Morrow *Blink*, Vesh *Shade Step* | Three teleports. Only Vesh's (behind the target) has a clear identity. | High |
| Rising launcher on D^A | Brakka, Kael, Pyra, Sable, Vesh (+ Tide's Geyser) | Six of ten fighters launch with crouch then rising hit on the same input. Fine as a convention, but five of them play `crouch` → `uppercutHit`/`castUp`/`spin`. | Medium |
| Area status burst around the caster | Echo *Mute Pulse* (silence), Rook *EMP Burst* | Both are a radial status pulse; "silence specials" and "disable machines" read the same in play. | Medium |
| Command grab on D^J | Brakka *Avalanche Grab*, Vesh *Shadow Clutch* | Same pose (`grabReach` ×2), same input. Brakka owns grabs as a grappler; Vesh's is redundant. | Medium |
| Straight shot on D>A | Kael, Echo, Tide, Wren, Brakka (arc) | This is the Little Fighter norm (everyone has a ball). OK *if* each ball behaves differently. Echo's *Feedback* (short-range stun bolt) is the weakest. | Low |

## 2. Animation overlaps

- **Kael and Pyra basics are pose-for-pose identical** (`punchWind` → `punchHit` / `kickHit` / `uppercutHit`). Vesh's attack1 is the same jab too.
- **Wind-ups:** 7 of 10 fighters open specials with `crouch`; 5 use `castUp`. With only 48 poses in the rig, casters blur together.
- **Echo vs Morrow:** Echo's specials play `pushGather`, `spreadArms`, `castUp`, `handsToHead`, all generic caster poses Morrow (and Tide, Kael) also use. Echo has one unique pose (`glitchTwitch`) and it's mostly on basics.
- Fighters that already *read* distinct: **Wren** (5 unique bow poses), **Sable** (sword, `counterStance`), **Rook** (turret + `powerFlex`). That's the bar.

## 3. Echo vs Morrow (the pair you flagged)

| | Echo (Glitch, "Mimic") | Morrow (Arcane, "Mage") |
|---|---|---|
| HP / weight | 460 / 0.95 | 420 / 0.90 |
| Ranged poke | Feedback: stun bolt | Seeker Orbs: homing |
| Teleport | Skip | Blink |
| Ground zone | Lag Field (slow) | (Starfall, targeted) |
| Big area move | Mute Pulse (silence) | Arcane Nova |
| Poses | generic caster | generic caster + staff |

The real problem: **Echo is billed as a Mimic and nothing in the kit mimics.** Replay (afterimage) is the only nod. Morrow is the clean "mage", so Echo is the one to rebuild.

(I assumed "Mistra" was Morrow. If you meant Kael, the wind fighter, the same fixes apply: Kael's Repulse Gale is Morrow's Force Wave.)

---

## 4. Rule: two signatures per fighter, and a casting tempo

Decided Dec 2026: every fighter gets **two signature mechanics nobody else has**. Everyone may still have a plain projectile or a launcher; the signatures are what you remember. Second lever: **tempo**. How long a fighter winds up, stays active and recovers should say who they are (the scholar casts slowly, the knife in the dark is instant). Tempo follows the theme first and is never changed just to be different.

Also found while planning: a fifth clone cluster, **multi-hit dashes** (Kael Cyclone, Vesh Umbral Claw, Tide Riptide Surge, Sable Blade Rush).

| Fighter | Tempo (wind-up / active / recovery) | Signature 1 | Signature 2 | Moves that change | New sim code? |
|---|---|---|---|---|---|
| **Echo** (done) | Stutter: 2-6 tick wind-ups, snappy | **Sample + Playback**: catch a special in a 16-tick window (or just get hit by one) and fire it back | **Echo Clone**: a body that fights and can be hit, copies her inputs (specials too, from its own MP) 8 ticks late, mirrored, from the far side of the foe | Feedback, Skip, Replay, Lag Field → Playback, Sample, Echo Clone, Rewind | Done |
| **Kael** | Quick in, quick out (3-5 / short / short): never where you hit | **Tornado**: a slow vortex that drags foes in and lifts them | **Tempest Step**: a mid-air redirect (second jump) that can attack again | Repulse Gale → Tornado; Tempest Leap → Tempest Step; Cyclone becomes his only multi-hit spin | Tornado: pull (small). Air step: yes |
| **Brakka** | Slowest wind-ups (12-18) but **armored** through them | **Super armor**: heavy specials can't be interrupted while winding up | **Mountain Drop**: grab throws that crack the ground where the victim lands, hitting others | Stone Skin → armor stance; Avalanche Grab keeps the only command grab | Armor: yes. Landing shockwave: yes |
| **Morrow** | Long casts (10-20), strongest at range, punished up close | **Glyph Trap**: up to 2 runes on the floor that detonate when stepped on | **Starfall**: the only targeted sky strike (Wren's Arrow Rain changes) | Blink → Glyph Trap; keeps Force Wave (the only reflector once Kael's goes) | Trap trigger: yes |
| **Vesh** | Fastest (1-3 tick wind-ups), short reach | **Shade Step**: the only teleport left | **Smoke Veil**: the only invisibility (already his) | Shadow Clutch (grab clone) → **Night Mark**: marks a foe, his next hit on it crits and silences; Umbral Claw keeps the dash | Mark: yes |
| **Tide** | Flowing, medium (6-8), long-lasting effects | **Ice Pillars + Freeze**: a row of pillars erupts forward; freeze encases (can't act), the next hit shatters it for bonus damage | **Undertow pull + Ice Wall**: the only pull and the only projectile blocker (already hers) | Frost Pool → Ice Pillars; Riptide Surge → **Tidal Wave** (a moving wall of water that carries foes) | Freeze status: yes |
| **Pyra** | Fast to start, long recovery (burnout) | **Detonation**: a huge radial blast that costs her some HP | **Kindle**: her hits on a burning foe ignite the burn into a burst | Cinder Field → Detonation; Flare Burst → Kindle finisher | Self-damage + ignite: small |
| **Sable** | Precise: short active frames (2-4), tight windows | **Riposte**: the only counter (already hers) | **Perfect Guard**: defend within 4 ticks of a hit to parry (no chip, attacker staggered) | Blade Rush → **Iaido**: hold to sheath, release a screen-wide instant cut | Parry: yes |
| **Wren** | Long draws and channels: rhythm, not burst | **Wildsong** (now a channel: 18-tick cast, 1 s of pulses, see below) | **Charged Shot**: the only hold-to-charge (already hers) | Arrow Rain → **Thornline**: arrows planted in a fence that snares whoever crosses | Thornline: projectile flags + snare (small) |
| **Rook** | Slow setup (6-10), then machines do the work | **Turret** (+ Overclock / Recall), already his | **Self-Overclock**: Rook himself attacks and moves faster for 4 s | EMP Burst → hits machines: disables helpers and enemy projectiles in range (not a silence, so it stops copying Mute Pulse) | Haste status: small |

**Wildsong timing (done this round):** 18-tick cast (Wren is open while playing), then the song pulses for 30 ticks (rehit every 10), so anyone who walks in is lifted. Damage and lift per pulse unchanged.

## 5. Devil's advocate and risks

- **Little Fighter shares mechanics too.** Davis, Dennis and Woody are near-clones, and Firen and Freeze are mirrors. What sells the difference is one unforgettable move each, so the order below front-loads the most visible changes.
- **New mechanics cost more than new data.** Armor, air step, glyph traps, freeze, parry and marks each need sim code in `shared/`, rollback-safe state and tests. Tornado, Thornline, Detonation and Self-Overclock mostly reuse existing flags.
- **Tempo cuts both ways.** Longer casts make Morrow and Wren easier to punish; bots don't adapt, so test against hard bots.
- **Balance tests will move.** `kits.test.ts`, `damage-budget.test.ts` and the roster tests pin current numbers, and any data change alters `dataVersion`, so online play needs the server redeployed.
- **Bots** pick specials generically. Sample, Rewind and Echo Clone work for them but not cleverly.

## 6. Suggested order

1. ~~Echo rebuild~~ (done) and Wildsong timing (done).
2. **Tide freeze + Ice Pillars** and **Pyra Detonation**: the two most visible Little Fighter moments.
3. **Brakka armor**, **Kael Tornado**, **Wren Thornline**, **Rook Self-Overclock**.
4. **Morrow Glyph Trap**, **Vesh Night Mark**, **Sable Perfect Guard + Iaido**, **Kael Tempest Step**.
5. **Pose pass** for the Kael and Pyra basics.
