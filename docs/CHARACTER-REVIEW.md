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

## 4. Proposed signature mechanics (one each, nobody else gets it)

| Fighter | Keep as signature | Change | Why it reads differently |
|---|---|---|---|
| **Echo** | Replay | **Feedback → Copy:** fires the last special that hit her (or the nearest enemy's last projectile) in her glitch colours. **Lag Field → Rewind:** snaps back to where she was 1.5 s ago (the sim already keeps fighter history). Drop *Skip*. | Finally a real mimic; nobody else rewinds or copies. |
| **Morrow** | Seeker Orbs, Starfall | **Blink → Glyph Trap:** places a rune that detonates when stepped on. | Places things in space: "geometry" mage. Only trap in the game. |
| **Wren** | Arrows, Wildsong | **Arrow Rain → Sweeping Volley:** a line of arrows walks forward across the stage instead of a targeted drop. | Removes the Starfall clone; stays "at bowshot". |
| **Kael** | Gale Shot, Cyclone | **Repulse Gale → Tornado:** a slow travelling vortex that pulls in and lifts. No reflect. | Wind = circles. Removes the Force Wave clone. Morrow keeps the reflector. |
| **Tide** | Undertow, Ice Wall | **Frost Pool → Ice Pillars:** a row of pillars erupts forward (the Freeze move you mentioned), with a new **freeze** status (encased, can't act, shatters on hit). | Only freezer; only "row eruption". |
| **Pyra** | Ember Volley, Inferno Dive | **Cinder Field → Detonation:** a big radial explosion around her that costs a little of her own HP. | The Firen explosion. Short fuse, big bang. |
| **Vesh** | Shade Step (only teleport left with Skip and Blink gone) | **Shadow Clutch → Shadow Clone:** a dark copy that dashes through the target. | Grabs go back to Brakka only. |
| **Rook** | Turret | **EMP Burst** stays, but only disables helpers and projectiles (not a silence), so it isn't Mute Pulse. | Machines vs machines. |
| **Brakka, Sable** | Already distinct | Only new basic animations (below). | |

**Animation pass (cheap, high value):** 4 to 6 new rig poses so the Kael and Pyra basics differ (Kael: palm and spinning heel; Pyra: knee and a two-handed flare push), plus a unique special wind-up for Echo (`glitchTwitch` variants) and Morrow (staff plant).

---

## 5. Devil's advocate and risks

- **Little Fighter shares mechanics too.** Davis, Dennis and Woody are near-clones, and Firen and Freeze are mirrors. What sells the difference is one unforgettable move each. So we don't need all 20 changes; the four High clusters plus Echo get most of the value.
- **New mechanics cost more than new data.** Copy, Rewind, Glyph Trap and freeze each need new sim code in `shared/`, rollback-safe state and tests. Sweeping Volley, Tornado, Ice Pillars and Detonation mostly reuse existing projectile flags.
- **Balance tests will move.** `kits.test.ts`, `damage-budget.test.ts` and the roster tests pin current numbers, and any data change alters `dataVersion`, so online play needs the server redeployed.
- **Bots:** the bot AI picks specials generically; Copy and Rewind need a little bot logic or bots will waste them.

## 6. Suggested order

1. **Echo rebuild** (Copy, Rewind, drop Skip). Fixes the complaint directly.
2. **Clone breakers using existing flags:** Ice Pillars, Detonation, Tornado, Sweeping Volley.
3. **Morrow Glyph Trap**, then Vesh, then Rook.
4. **Pose pass** for Kael and Pyra basics.
