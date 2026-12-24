# Big Fighter Roster Spec (v1, 10 fighters)

All fighters are original. Inputs: **D** = Defend, **>** = forward, **v** = down, **^** = up, **A** = Attack, **J** = Jump (e.g. `D>A` = Defend, forward, Attack). Numbers are starting values for playtest tuning, not final balance. Special costs and damage were retuned with an expected-value model (EV/MP within ±20% of median, ranged targeted 15% below melee) on 2026-12-03.

## 1. Stats

| Fighter | Archetype | Theme | hp | walkX | walkZ | runX | jumpVy | weight | hurtbox w×h | rigScale | tint | accent | weapon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Kael | All-rounder | Wind | 500 | 4 | 2.5 | 9 | 13 | 1.0 | 36×88 | 1.00 | 0x4fb3a5 | 0xe8f6f3 | none |
| Brakka | Grappler | Earth | 600 | 3.4 | 2.2 | 7.5 | 11.5 | 1.4 | 44×100 | 1.15 | 0x8a6a3b | 0xd9c08c | none |

Kael also has `airJumps: 1` (Tempest Step, see 3b); every other fighter has none.
| Morrow | Mage | Arcane | 420 | 3.6 | 2.3 | 8 | 12.5 | 0.9 | 34×86 | 0.98 | 0x7b5cd6 | 0xd9ccff | staff (len 40) |
| Vesh | Rushdown | Shadow | 450 | 4.6 | 2.8 | 10.5 | 13.5 | 0.9 | 34×86 | 0.97 | 0x3a3a52 | 0x9c7bd6 | none |
| Tide | Control | Water | 520 | 3.8 | 2.4 | 8.5 | 12.5 | 1.05 | 38×90 | 1.02 | 0x2f7fd0 | 0xbfe6ff | none |
| Pyra | Burst | Fire | 480 | 4.2 | 2.6 | 9.5 | 13 | 1.0 | 36×88 | 1.00 | 0x2ecc71 | 0xc8ffd4 | none |
| Sable | Swordsman | Steel | 520 | 4 | 2.5 | 9 | 12.5 | 1.1 | 38×90 | 1.03 | 0x9aa3ad | 0xe9eef2 | blade (len 44) |
| Wren | Archer | Forest | 450 | 4.3 | 2.7 | 9.5 | 13.5 | 0.95 | 34×86 | 0.98 | 0x4f8a3c | 0xd8c58a | bow (len 36) |
| Rook *(new)* | Summoner | Clockwork | 540 | 3.6 | 2.3 | 8 | 12 | 1.2 | 46×104 | 1.19 | 0xb5862e | 0x5e4a2a | wrench (len 26) |
| Echo *(new)* | Mimic | Sound/Glitch | 460 | 4.4 | 2.7 | 10 | 13 | 0.95 | 34×86 | 0.98 | 0xd64fa3 | 0x6ff0e6 | none |

Basic attacks (attack1-3, runAttack, jumpAttack) are per fighter: see section 3e.

## 2. Status effects

| Status | Effect | Visual |
|---|---|---|
| burn | 3 damage every 10 ticks, can't drop below 1 hp from burn | orange flicker + ember particles |
| slow | walk/run/z speed × 0.5 | blue tint |
| stun | no input; plays `hurt` pose | yellow stars |
| snare | no x/z self-movement (can still attack/defend) | green vines at feet |
| invisible | rendered at alpha 0.12 to everyone (HP bar stays) | fade |
| shield | absorbs the next N damage, then breaks | translucent bubble in theme accent |
| freeze | held in place like stun (no slide, no input); the next undefended hit adds +30 damage, breaks the ice and always knocks down (`shatter` event). A hit that knocks down never applies freeze, and a freeze hit never shatters another | pale blue ice block, shard burst on shatter |
| silence | specials (commands) fail: presses consumed, no MP spent; basics, jump and defend still work | crossed-out ring over the head |
| armor | every hit is taken like an armored frame (super armor, see 3b): 75% damage, hit-stop only, no flinch | stone-grey tint, rocky plates circling the body; stone flash on each absorbed hit |

Re-applying a status refreshes its duration (no stacking). Shield amounts do not stack; the larger wins.

## 3. Special kits

| Fighter | Input | Special | Mechanic | mp | Key numbers |
|---|---|---|---|---|---|
| Kael | D>A | Gale Shot | projectile | 50 | speed 11, dmg 45, kb [6,3], hitstun 12, fall 30, ttl 60 |
| Kael | D^A | Updraft | launcher (existing spinKick) | 80 | vy 10, dmg 60, kb [4,9], fall 60 |
| Kael | D>J | Cyclone Dash | multi-hit dash | 150 | vx 10 for 12 ticks, rehit every 4 ticks, 3 hits × 24, last hit fall 60 |
| Brakka | D>A | Boulder Toss | arcing projectile | 75 | **12-tick armored wind-up**; vx 8, vy 9, gravity on, dmg 70, kb [7,6], fall 100 |
| Brakka | DvA | Ground Slam | radial hitbox (existing) | 150 | **16-tick armored wind-up**; x -180 w 360 zRange 60, dmg 120, kb [3,9], fall 100 |
| Brakka | DvJ | Fault Line | ground projectile, pierce | 100 | **14-tick armored wind-up**; speed 8, y 0, h 20, pierce 6, dmg 70, kb [2,8], fall 60, ttl 120 |
| Morrow | D>A | Seeker Orbs | 2 homing projectiles | 80 | speed 7, turn 0.25 px/tick², dmg 25 each, hitstun 12, ttl 90, spawn z ±10 |
| Morrow | D^A | Starfall | delayed projectile at nearest enemy | 150 | marker 30 ticks, then falls from y 300 at vy -18, w 60, dmg 90, fall 100 |
| Morrow | DvJ | Glyph Trap | floor trap, consumed by the first enemy | 60 | 12-tick cast; glyph 60×30 at 90 px, speed 0, ttl 450, pierce 1, `maxActive` 2 (a third removes the oldest), dmg 55, kb [2,9], fall 100 (launch) |
| Morrow | D^J | Ward | shield on self or nearest ally within 200 px | 100 | absorb 80, lasts 150 ticks |
| Vesh | D>A | Umbral Claw | multi-hit lunge | 70 | vx 7 for 9 ticks, rehit 3, 3 hits × 18, last fall 60 |
| Vesh | D>J | Shade Step | teleport behind nearest enemy | 80 | lands 40 px behind, faces them, invuln 6 ticks |
| Vesh | DvJ | Smoke Veil | invisible | 150 | 90 ticks |
| Vesh | D^J | Night Mark | mark status, payoff on his next hit | 90 | hitbox 70×70, dmg 20, kb [2,1], mark 180 ticks (amount = his id). His next undefended hit on the marked fighter (any move) deals x1.5 and silences 60 ticks, then clears the mark; other attackers ignore it; `markPop` event |
| Tide | D>A | Undertow | projectile that pulls + slows | 75 | speed 9, dmg 30, kb [-6,2] (toward caster), slow 60 |
| Tide | DvA | Ice Pillars | row of 4 stationary pillars, freeze | 150 | 8-tick wind-up; pillars w 44 h 110 at 70, 130, 190, 250 px ahead (xStep 60), erupting 4 ticks apart (delayStep 4), ttl 26, zRange 34, dmg 30 + freeze 50, no knockback |
| Tide | DvJ | Ice Wall | stationary wall, blocks enemy projectiles | 75 | 60 px ahead, w 20 h 100, ttl 120, no damage |
| Pyra | D>A | Ember Volley | 3 small projectiles on frames 0/3/6 | 60 | speed 12, dmg 18 each + burn 30 (was 20 + burn 60; lowered 2026-12-06 so its cancel routes fit 1.2 C) |
| Pyra | D>J | Inferno Dive | leap + descending strike | 100 | vy 9, vx 8; hitbox active while falling, dmg 46, fall 100, burn 60 (was 50 + burn 90; lowered 2026-12-06 for the cancel budget) |
| Pyra | DvA | Kindle | short palm push; ignites a burning target | 150 | 4-tick wind-up, 4 active, 14 recovery; x 0 w 110 zRange 30, dmg 55, fall 60; `ignite 90`: a burning, undefended target takes +90 and loses its burn (event `ignite`) |
| Sable | D>A | Crescent Slash | wide arc | 75 | hitbox x 10 w 90 h 60, dmg 45, kb [6,4], fall 60 |
| Sable | DvA | Riposte | counter stance | 75 | 20-tick stance; first hit received is nullified and triggers `riposteStrike`: dmg 80, fall 100 |
| Sable | D>J | Iaido | charged instant cut, teleports through | 150 | 4-tick sheathe, held on J up to 30 ticks; 2-tick cut (invuln) x 0 h 70 z ±20, w 180..420 and dmg 65..135 by charge, kb [-8,6] (victims fall behind her), hitstun 16, fall 100; then teleports forward by the cut width (past every victim, clamped to the stage); 16-tick recovery |
| Wren | D>A | Volley | 3 arrows fanned in z | 75 | speed 14, vz -2/0/+2, dmg 21 each (was 30, then 25; lowered so attack2 cancel Volley fits 1.2 C), ttl 50 |
| Wren | D^A | Charged Shot | hold Attack to charge, release to fire | 90 | charge 0-30 ticks: dmg 30→90 and speed 12→18 linear, pierce 3 |
| Wren | DvA | Snare Arrow | projectile + snare | 70 | speed 13, dmg 25, snare 45 |
| Rook | DvA | Deploy Turret | helper | 150 | max 2 per owner (`turret.maxActive`; a third deploy replaces the oldest; was max 1), ttl 300, fires bolt every 20 ticks toward nearest enemy (speed 10, dmg 16, hitstun 8), hp none (can't be hit in v1). Each turret is its own 150-MP cast, so two turrets spend the whole bar |
| Rook | D>A | Self-Overclock | haste status (+ overclocks own turret if any) | 75 | `haste` 120 ticks: walk/run/z speed x1.4, move frames run 1.5x (extra frame tick every other active tick); fire interval of every live turret halved; castable with no turret |
| Rook | D^A | Recall | remove own turrets | 0 | removes every live turret, refund 40 mp per turret; fails if no turret |
| Echo | D^A | Echo Clone | fighting clone helper | 120 | appears 70 px past the nearest foe; plays Echo's input 8 ticks late, mirrored left/right; hp 120, ttl 300, 60% damage. A pure clone: casts her specials too, from its own MP (hers at cast, regenerating), plays back what she holds, and anything it samples goes to her; it cannot clone itself; one per Echo (2026-12-05) |
| Echo | D>A | Playback | fire the stored sample | 70 | copied projectile (the source's def) or copied strike (box x 10 w 120 h 70, the copied hit); nothing stored: Feedback bolt (speed 9, ttl 25, dmg 40, stun 30) |
| Echo | D>J | Sample | catch window | 30 | 2-tick wind-up, 16-tick window: a projectile or a special's strike landing in it is nullified and stored. Passive (mimic): any of those that hits her is stored too |

### 3a. Expansion specials (five per fighter minimum, 2026-12-03)

Every fighter now has at least five specials. The expansion uses only mechanics the sim already supports (no engine changes). Raw damage per MP sits slightly under the original kits (median 0.50 vs 0.62) because most new moves add a status or utility; tune in playtest.

| Fighter | Input | Special | Mechanic | mp | Key numbers |
|---|---|---|---|---|---|
| Kael | DvA | Downburst | radial hitbox | 90 | x -70 w 140, dmg 40, kb [6,4], fall 60 |
| Kael | D^J | Tempest Leap | rising multi-hit | 85 | vy 12, vx 4, 2 hits × 22 (rehit 4), last kb [3,8] fall 60 |
| Brakka | D^A | Seismic Uppercut | heavy launcher | 90 | **12-tick armored wind-up**, dmg 75, kb [3,12], fall 100 |
| Brakka | D^J | Stone Skin | armor stance (self status) | 90 | `armor` status 150 ticks: every hit on him is taken like an armored frame; no shield |
| Morrow | DvA | Arcane Nova | radial hitbox + stun | 100 | x -80 w 160, dmg 35, fall 60, stun 20 |
| Vesh | D^A | Nightfall Rise | rising launcher | 80 | vy 9, dmg 50, kb [3,10], fall 60 |
| Vesh | DvA | Shadow Bind | short strike + snare | 65 | dmg 30, snare 45 |
| Tide | D>J | Tidal Wave | moving re-hit projectile (carries) | 90 | w 70 h 90, speed 6, ttl 60, pierce 8, rehit 6, zRange 40, dmg 19 per hit, kb [6,1] along travel, hitstun 8, fall 0 |
| Tide | D^A | Geyser | stationary column | 85 | 90 px ahead, w 50 h 120, ttl 20, rehit 10, dmg 25, kb [0,10], fall 60 |
| Pyra | D^A | Phoenix Rise | rising launcher + burn | 95 | vy 11, dmg 55, fall 60, burn 60 |
| Pyra | DvJ | Detonation | radial burst with a self cost | 120 | 6-tick crouch, 5 active, **18-tick burnout**; x -170 w 340 h 120 zRange 70, dmg 80, kb [6,10], fall 100, burn 90; `selfDamage 30` on frame entry (never below 1 HP, ignores defend and shield) |
| Sable | D^A | Rising Edge | rising slash | 80 | vy 8, dmg 55, kb [3,10], fall 60 |
| Sable | DvJ | Severing Wave | projectile slash | 70 | speed 10, w 24 h 60, ttl 40, dmg 35 |
| Wren | D>J | Retreat Shot | back-hop + arrow | 75 | vx -8, vy 8, fires one Volley arrow (dmg 30) |
| Wren | DvJ | Thornline | row of stationary thorns | 150 | 10-tick draw, 4 release, 10 recovery; 5 `thorn`s (xStep 55, delayStep 3, first at 60 px), each w 34 h 44 zRange 40, ttl 150, rehit 30, dmg 20, snare 40 |
| Rook | D>J | Wrench Toss | arcing projectile | 55 | speed 9, vy 7, gravity, dmg 40, fall 60 |
| Rook | DvJ | Steam Vent | radial hitbox | 80 | x -80 w 160, dmg 35, kb [8,4], fall 60 |
| Echo | DvA | Bass Drop | radial hitbox + stun | 80 | x -70 w 140, dmg 25, fall 30, stun 20 |
| Echo | DvJ | Rewind | back to her spot 60 ticks ago | 90 | regains half the HP lost since then, invuln 8 ticks |

### 3b. New mechanics (engine, 2026-12-04)

| Mechanic | Data | Rules |
|---|---|---|
| **Grab + throw** | frame `grab: {x,y,w,h,move}`, throw frame `release: HitSpec` | Grab box catches the nearest grounded enemy in idle/walk/run/defend/move/hurt. Not a hit, so **defend does not stop it**. Target enters `held`, pinned 36 px in front of the grabber, no input. Grabber switches to `move`; its `release` frame (on entry) hits the held target undefended. Any other hit on the target, any hit on the grabber, or 60 ticks without a throw ends the hold. |
| **Running gate** | first frame `requires: "running"` | Command works only if the fighter was running at some point in the last 12 ticks (the Defend press of the command ends the run). Fails like no-target: nothing spent. |
| **Force push** | HitSpec `push: px`, `unblockable: true` | Shoves the target `push` px away from the source at 10 px/tick, ignoring weight and continuing through hurt/fall. Unblockable hits ignore defend entirely; a blockable push on a defender travels 30%. |
| **Reflect** | projectile `reflects: true` | Armed, moving enemy projectiles touching it reverse direction, switch team, reset lifetime and hit memory; their hits are credited to the reflector. Stationary areas, walls, delayed strikes and other reflectors are not reflected. |
| **Perfect Guard** | character `parry: true` | A blockable hit from the front landing within `PARRY_WINDOW` (4) ticks of entering defend is nullified (no chip, no push): the striking fighter gets stun 20 (a clone is held in hurt 20 ticks), a travelling projectile is destroyed (stationary areas only miss that hit). Event `parry`. Holding defend longer is a normal block. |
| **Charged cut** | charge frame + hitbox `chargeScale: {w, damage}`, frame `teleport: {to: "cut"}` | A charge frame holds while the command's last button (A or J) is held (Attack for moves no command starts). The hitbox width and damage lerp from min to max by chargeTicks / maxTicks. Teleport `cut` moves forward by the charged width, then on past every body the move hit. |
| **Air jump** | stats `airJumps: n` | Pressing Jump in the air (state `jump`, also after an air move ends) with an air jump left starts a new jump: vy = 0.85 x jumpVy, vx = walkX toward the held direction (0 with none), facing turns to it, the air attack is available again (still one per jump). Event `airJump`. Refills on landing (any grounded state). |
| **Pull** | projectile `pull: px/tick`, `pullRange: px` | Each tick after it moves, the projectile draws enemy fighters and clone bodies within `pullRange` (x/z distance) `pull` px toward itself on x and z, never past it. Lying, getting-up, KO'd, held and invulnerable bodies are not pulled. |
| **Super armor** | frame `armor: true`; status `armor` | An undefended hit on an armored frame (or on a fighter with the armor status) deals 75% damage (rounded, shatter/ignite bonuses included) and hit-stop, but no hurt, knockback, fall, push or status: the move continues. Grabs and throws (`release`) ignore armor. Event `armor`. |
| **Landing shock** | `release.landingShock: {w, damage, knockback, hitstun, fall, zRange}` | A throw that knocks its target down arms the shock on the thrown fighter. When it next lands (fall → lying), a one-tick ground hit (w wide, 40 high, ±zRange) centred on the landing spot hits every other body opposing the thrower (never the thrown fighter), credited to the thrower, knocked away from the spot. Event `quake`. Cleared on landing, KO and respawn. |
| **Area disable** | frame `areaStatus: {status, range}` | On frame entry, every living, non-invulnerable enemy within `range` (x/z) gets the status, **defending or not**. Stun enters hurt immediately. Balanced by long, readable windups. |

| Fighter | Input | Special | Mechanic | mp | Key numbers |
|---|---|---|---|---|---|
| Brakka | D^J (from a run) | Avalanche Grab + **Mountain Drop** | running grab → slam throw, landing shockwave | 90 | lunge vx 10, grab box 50×80, throw dmg 78, kb [8,8], fall 100; landing shock w 240, zRange 60, dmg 45, kb [3,8], hitstun 14, fall 100 |
| Kael | DvJ | Tornado (replaced Repulse Gale) | slow pulling vortex, lifts and juggles | 80 | 5-tick crouch, cast, 10 recovery; w 70 h 120 at 40 px, speed 3, ttl 75, pierce 99, rehit 12, zRange 40, pull 3 within 160; dmg 12, kb [0,6], hitstun 10, fall 30 (the third hit lifts, then it juggles: 6 hits on a caught target) |
| Kael | (passive) | Tempest Step | air jump | 0 | 1 air jump per airtime, vy 0.85 x 13, steered at walkX; the air attack comes back |
| Morrow | D>J | Force Wave | force push wave, reflects | 90 | speed 7, ttl 45, pierce 4, z ±30, dmg 15, push 180, unblockable |
| Echo | D^J | Mute Pulse | area silence | 150 | 10-tick windup, range 180, silence 120 |
| Rook | D^J | EMP Burst | machine-vs-machine burst | 110 | 12-tick windup, `emp` range 180: removes every enemy projectile and helper (turret, afterimage, clone via `cloneGone`) in range, stuns enemy fighters 20 ticks, **no silence** (event `emp`) |

### 3c. MP budget (2026-12-04)

Rule, enforced by `kits: MP budget` in `shared/test/kits.test.ts`:
- **One signature special per fighter costs exactly half the bar (150 MP).** No other special reaches 150.
- **The other paid specials average 75-100 MP**, i.e. 3 to 4 casts from a full bar (300). Free/refunding helpers (Rook's Recall) are not counted.
- Regen is 0.5 MP/tick (a full bar in 20 s), so the budget is about burst from full, not sustained rate.

Signatures were buffed to justify the price; cheap kits were repriced up.

| Fighter | Signature (150) | Change with it | Repriced | Casts/bar (rest) |
|---|---|---|---|---|
| Kael | Cyclone Dash (was 90) | hits 24 → 36 (72 → 108 total) | none | 4.0 |
| Brakka | Ground Slam (was 120) | dmg 60 → 85 | none | 3.4 |
| Morrow | Starfall (already 150) | none | none | 3.6 |
| Vesh | Smoke Veil (was 80; Night Mark 90 is his mark, Shadow Clutch retired) | none | Umbral Claw 70, Shade Step 80, Night Mark 90, Nightfall Rise 80, Shadow Bind 65 | 3.9 |
| Tide | Frost Pool (was 80), replaced 2026-12-05 by Ice Pillars | 4 pillars × 30 = 120 | none | 3.7 |
| Pyra | Flare Burst, now Kindle (was 120) | dmg 45 → 65 | none | 3.6 |
| Sable | Blade Rush (was 100) | hits 20 → 30 (80 → 120 total) | Crescent Slash 75, Severing Wave 70 | 4.0 |
| Wren | Arrow Rain (was 110) | dmg 50 → 75, width 80 → 110 | Volley 75, Snare Arrow 70, Retreat Shot 75 | 3.9 |
| Rook | Deploy Turret (was 125) | turret ttl 240 → 300 | none | 3.75 |
| Echo | Mute Pulse (was 90) | range 180 → 220, silence 120 → 150 | Feedback 65, Skip 60, Lag Field 80 | 4.0 |


### 3d. Damage budget vs basics (2026-12-04)

Rule, enforced by `shared/test/damage-budget.test.ts`: every special must out-reward a free punch or kick but stay comparable to the basics. Bands use the fighter's own basics: **B** = best single basic hit (attack3 or runAttack), **C** = attack1-3 combo (100 for normal fighters, 120 for heavies).

| Type | Band (expected damage on one target) | Kael example (B 50, C 100) |
|---|---|---|
| damage | 1.1 B to 0.8 C | 55-80 |
| control (slow, snare, stun, silence, freeze, push, reflect) | 0.8 B to 0.8 C | 40-80 |
| signature (150 MP) | 1.0 C to 1.6 C | 100-160 |
| utility (no damage: shields, teleports, area disables, turret commands) | exempt | - |

Expected damage counts hitboxes, throws, counters and grab follow-ups once; projectiles × count; stationary areas ttl/rehit hits (one if they knock down); moving projectiles with `rehit` min(3, ttl/rehit) hits per projectile (the wave carries the target out of its box; anchor: Tidal Wave 3 × 19 = 57); charge shots at mid charge; the longest burn once (burn refreshes); turrets land half their bolts; afterimages replay one combo at their multiplier. A pulling projectile (Tornado) counts ttl/rehit hits (it holds and juggles its target) and is a control special; a throw's landing shock adds nothing (it never hits the thrown fighter). One target only, so AoE and pierce are upside the model ignores.

Signature rework (2026-12): the EV model counts `ignite` at 50% (the target burns half the time) and subtracts `selfDamage` (a move is judged by what it nets over what it costs). Kindle 55 + 0.5 x 90 = 100; Detonation 80 + 27 burn - 30 = 77; Thornline 5 hits x 20 = 100 (the model counts one thorn). Rook's Self-Overclock and EMP Burst deal no damage (exempt).

Changes on 2026-12-04: 29 specials raised to their floor, 3 lowered (Ember Volley ember 25 → 20, Volley arrow 30 → 25, Inferno Dive 55 → 50). Wren's Retreat Shot now fires its own `retreatArrow` (55) so Volley's arrow could come down. Signatures raised to at least one combo: Ground Slam 120, Starfall 100, Flare Burst 75 (+ burn), Arrow Rain 100, turret bolt 16.

| Fighter | Special | MP | Type | Expected dmg | × best basic hit | × basic combo |
|---|---|---|---|---|---|---|
| Kael | galeShot | 50 | damage | 55 | 1.10 | 0.55 |
| Kael | spinKick | 80 | damage | 60 | 1.20 | 0.60 |
| Kael | cyclone | 150 | signature | 108 | 2.16 | 1.08 |
| Kael | downburst | 90 | damage | 55 | 1.10 | 0.55 |
| Kael | tempestLeap | 85 | damage | 56 | 1.12 | 0.56 |
| Kael | tornado | 80 | control (pull) | 72 | 1.44 | 0.72 |
| Brakka | boulderToss | 75 | damage | 70 | 1.17 | 0.58 |
| Brakka | groundSlam | 150 | signature | 120 | 2.00 | 1.00 |
| Brakka | faultLine | 100 | damage | 70 | 1.17 | 0.58 |
| Brakka | seismicUppercut | 90 | damage | 75 | 1.25 | 0.62 |
| Brakka | stoneSkin | 90 | utility | - | - | - |
| Brakka | avalancheGrab | 90 | damage | 78 | 1.30 | 0.65 |
| Morrow | seekerOrbs | 80 | damage | 56 | 1.12 | 0.56 |
| Morrow | starfall | 150 | signature | 100 | 2.00 | 1.00 |
| Morrow | glyphTrap | 60 | damage | 55 | 1.10 | 0.55 |
| Morrow | ward | 100 | utility | - | - | - |
| Morrow | arcaneNova | 100 | control | 40 | 0.80 | 0.40 |
| Morrow | forceWave | 90 | control | 40 | 0.80 | 0.40 |
| Vesh | umbralClaw | 70 | damage | 57 | 1.14 | 0.57 |
| Vesh | shadeStep | 80 | utility | - | - | - |
| Vesh | smokeVeil | 150 | utility | - | - | - |
| Vesh | nightfallRise | 80 | damage | 55 | 1.10 | 0.55 |
| Vesh | shadowBind | 65 | control | 40 | 0.80 | 0.40 |
| Vesh | nightMark | 90 | control | 45 | 0.90 | 0.45 |
| Tide | undertow | 75 | control | 40 | 0.80 | 0.40 |
| Tide | icePillars | 150 | signature | 120 | 2.40 | 1.20 |
| Tide | iceWall | 75 | utility | - | - | - |
| Tide | tidalWave | 90 | damage | 57 | 1.14 | 0.57 |
| Tide | geyser | 85 | damage | 55 | 1.10 | 0.55 |
| Pyra | emberVolley | 60 | damage | 63 | 1.26 | 0.63 |
| Pyra | infernoDive | 100 | damage | 64 | 1.28 | 0.64 |
| Pyra | kindle | 150 | signature | 100 | 2.00 | 1.00 |
| Pyra | phoenixRise | 95 | damage | 73 | 1.46 | 0.73 |
| Pyra | detonation | 120 | damage (net of 30 HP self cost) | 77 | 1.54 | 0.77 |
| Sable | crescentSlash | 75 | damage | 55 | 1.10 | 0.55 |
| Sable | riposte | 75 | damage | 80 | 1.60 | 0.80 |
| Sable | iaido | 150 | signature | 100 | 2.00 | 1.00 |
| Sable | risingEdge | 80 | damage | 55 | 1.10 | 0.55 |
| Sable | severingWave | 70 | damage | 55 | 1.10 | 0.55 |
| Wren | volley | 75 | damage | 63 | 1.26 | 0.63 |
| Wren | chargedShot | 90 | damage | 60 | 1.20 | 0.60 |
| Wren | snareArrow | 70 | control | 40 | 0.80 | 0.40 |
| Wren | retreatShot | 75 | damage | 55 | 1.10 | 0.55 |
| Wren | thornline | 150 | signature | 100 | 2.00 | 1.00 |
| Wren | wildsong | 90 | damage (launcher) | 50 | 1.11 | 0.50 |
| Rook | deployTurret | 150 | signature | 120 | 2.00 | 1.00 |
| Rook | overclock | 75 | utility | - | - | - |
| Rook | recall | 0 | utility | - | - | - |
| Rook | wrenchToss | 55 | damage | 70 | 1.17 | 0.58 |
| Rook | steamVent | 80 | damage | 70 | 1.17 | 0.58 |
| Rook | empBurst | 110 | utility | - | - | - |
| Echo | playback | 70 | control (fallback bolt) | 40 | 0.80 | 0.40 |
| Echo | sample | 30 | utility | - | - | - |
| Echo | echoClone | 120 | damage | 60 | 1.20 | 0.60 |
| Echo | bassDrop | 80 | control | 40 | 0.80 | 0.40 |
| Echo | rewind | 90 | utility | - | - | - |
| Echo | mutePulse | 150 | utility | - | - | - |

Key numbers in sections 3, 3a and 3b predate the MP and damage budgets; where they differ, 3c and this table win.

A special that "fails" (no target, no turret) consumes no MP and does nothing (consistent with the Phase 1 failed-command ruling).

### 3e. Basic attack identities (2026-12-04)

Every fighter has its own basics, built inside the damage budget (3d), enforced by `kits.test.ts`: the attack1-3 combo totals **100** (heavies, weight ≥ 1.2: **120**), the best single basic hit is at most **50** (heavies **60**), attack1 does not knock down, attack3, runAttack and jumpAttack do, heavies wind up at least 2 ticks slower than Kael on every basic, and no two fighters share the same basics. `roster.test.ts` checks the full combo connects for every fighter. Variety comes from timing, reach, shape, movement and side effects, not raw damage.

| Fighter | attack1 | attack2 | attack3 (finisher) | runAttack | jumpAttack |
|---|---|---|---|---|---|
| Kael (reference) | jab 25 | kick 30 | uppercut 45 | flying kick 50 | jump kick 40 |
| Brakka | palm shove 30, 4t windup | hammer hook 36 | earth slam 54, wide and slightly behind | shoulder ram 60, big horizontal knockback | body drop 48 (falls fast, vy -8) |
| Morrow | staff poke 25, long thin | staff sweep 30, low | arcane pop 45 **at range** (starts 40 px out, whiffs point blank) | vault kick 45 | staff spike 40, downward |
| Vesh | flick 20, **1-tick windup** | twin claws 15+15 | shadow spin 50, **hits both sides** | shadow slide 45, low, long | **dive kick** 35 (vx 7, vy -7) |
| Tide | palm 25 | tidal kick 30 + **slow 30** | wave push 45, knocks far, low | surf slide 50, long active | splash 40 + slow 30, wide |
| Pyra | jab 25 | knee 30 | flame uppercut 45 + **burn 30** | blazing knee 50 + burn | meteor kick 40 + burn, diving |
| Sable | quick thrust 25 | rising arc 30, tall | long thrust 45 (90 px), knocks straight back | dash thrust 50 | downward arc 40 |
| Wren | **snap shot** arrow 25 (~145 px) | **quick shot** arrow 30 (~160 px) | **power shot** arrow 45 (~180 px), knocks down | slide kick 45, low | back-drifting kick 40 (vx -3) |
| Rook | wrench tap 30 | **ratchet 18+18** | gear slam 54, high launch | steam ram 60 | piston drop 48 |
| Echo | stutter jab 25 | stutter strike 15+15 | sonic burst 45, **hits both sides** | glitch rush 50 (vx 12 approach) | glitch kick 40, both sides |

Wren's basics are short-range arrows (projectiles with a 9-10 tick life), so the budget counts the arrow's hit as the basic's damage. **Wildsong** (D^J, 90 MP): 18 ticks of flute (Wren is open while playing), then for 30 ticks a sound ring pulses every 10 ticks: 200 px either side, 180 px high and 80 px up and down the floor lifts everyone in it (damage 50, kb [0, 13], fall 100). Identity and looks: `docs/CHARACTERS.md`.

Special reach (2026-12-04): melee specials were widened (most from punch size, 45-60 px, to 80-150 px) and area specials got depth reach with the hitbox `zRange` field (default 14 px, the normal hit lane): Ground Slam, Flare Burst and Arcane Nova 50 px; Downburst and Bass Drop 45; Steam Vent 40; Inferno Dive 30; Crescent Slash, Cyclone and Riptide Surge 24; Blade Rush 20; Wildsong 60. Damage is unchanged, so the budget above still holds. Special hits are drawn bigger on the client (larger burst, element shockwave, particle shower, screen shake) and area specials show their footprint on the floor.

Special review (2026-12-04, scale: Little Fighter, so some moves reach far, not only the immediate vicinity). One **character space** = 60 px. Rules, enforced in `exploits.test.ts` ("special design rules"):
- **Specials stay on the ground unless the jump is the move.** Spin Kick, Phoenix Rise, Rising Edge and Nightfall Rise launch the target while the caster stays planted. Only Tempest Leap, Inferno Dive and Retreat Shot leave the ground.
- **Area attacks cover at least 2 spaces each side and real floor depth** (zRange ≥ 40). Single-target strikes (claws, thrusts, Geyser's column) keep tight boxes.

| Area | Width | Depth (zRange) |
|---|---|---|
| Ground Slam | 360 (180 each side) | 60 |
| Arcane Nova | 320 | 60 |
| Downburst, Bass Drop | 300 | 55 |
| Steam Vent | 300 (+220 px push) | 50 |
| Wildsong | 400, 180 high | 80 |
| Detonation | 340 (170 each side) | 70 |
| Thornline | 254 row of 5 thorns | 40 |
| Starfall | 130 | 45 |
| Crescent Slash | 180 forward | 40 |

**Long-reach tier** (signature moves that cover the screen, 960 px):

| Move | Reach | Through |
|---|---|---|
| Severing Wave (Sable) | 960 px | 4 fighters |
| Charged Shot (Wren) | 960 to 1440 px by charge | 5 |
| Fault Line (Brakka) | 960 px along the floor | 6 |
| Force Wave (Morrow) | 560 px, pushes 320 px | 8 |
| Undertow (Tide) | 630 px pull | 1 |

Damage is unchanged, so the budget holds. On the client, earth spikes and fire tongues erupt across the whole footprint (three depth rows), and ground pools take their element's colour.

Blocking: fighters have no body collision, so an attacker can slide a few px past a defender's centre. While the two overlap (within half the defender's hurtbox) and face each other the hit is frontal and blockable; a real attack from behind is not.

### 3f. Basic strings (combos spec, 2026-12-05)

Basics can branch by direction (`MoveDef.branches`: Attack pressed during the move with a direction held) and cancel into specials once they connect (`MoveDef.cancel`, a blocked hit counts). Specs: `docs/specs/combos-kael.md`. Kael is the pilot; the other nine follow. Damage is what the string deals on one target; the budget (`damage-budget.test.ts`, "strings") caps a cancel route at 1.2 x C and a branch route at C.

**Kael** (C = 100). Keys are Attack = A, Defend = D; forward is the way Kael faces.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | punch, kick, uppercut launch (kb [5,7], fall 60) | 25 + 30 + 45 = 100 |
| Gale Kick | A A, then forward + A | `galeKick`: 2-tick wind-up, 6-tick dash kick (vx 6), kb [6,2], fall 30; pushes out | 25 + 30 + 35 = 90 |
| Sweep | A A, then down + A | `sweep`: low box (y 0, h 20), kb [2,3], fall 60 (trips) | 25 + 30 + 30 = 85 |
| Rising Knee | A, then up + A | `risingKnee`: 6-tick wind-up, kb [3,8], fall 60, 3-tick recovery; early launcher | 25 + 40 = 65 |
| Cancel from A | A, D > A | attack1 into Gale Shot only | 25 + 55 = 80 (50 MP) |
| Cancel from A A | A A, then D > A / D ^ A / D v A | attack2 into Gale Shot, Updraft or Downburst | 110 / 115 / 110 (50 / 80 / 90 MP) |
| Juggle | A, up + A, jump, jump again (Tempest Step), Attack | Rising Knee launches, the air jump re-chases, jump kick connects (3 hits, juggle cap is 4) | 25 + 40 + 40 = 105 |

`attack3`, `galeKick`, `sweep` and `risingKnee` do not cancel: the launch is the payoff. The uppercut launches too far for the same chase with a standing target (it lands before Kael recovers), so the juggle route is the Rising Knee one; its recovery is 3 ticks for that reason. Bots do not use cancels or branches yet.

**Pyra** (C = 100), **Rook** (C = 120) and **Wren** (C = 100), group 1 (`shared/test/combos-g1.test.ts`). Forward is the way the fighter faces. Every launcher branch (`risingFlare`, `boltJab`, `bowUpper`) has a jump cancel (`cancel {from: 1, into: [], jump: true}`): once it connects, Jump leaves the move at once and a jump attack catches the airborne target (3 juggle hits, inside the cap of 4).

| Fighter | Route | Input | Result | Damage |
|---|---|---|---|---|
| Pyra | Flare Kick | A A, forward + A | `flareKick`: burn 60, kb [4,2], fall 15 | 25 + 30 + 28 = 83 |
| Pyra | Cinder Sweep | A A, down + A | `cinderSweep`: low box, trips, `ignite` 20 (consumes burn) | 25 + 30 + 22 = 77 (+20 on a burning foe) |
| Pyra | Rising Flare | A, up + A | `risingFlare`: 4-tick wind-up, kb [3,8], fall 60, 3-tick recovery | 25 + 36 = 61 |
| Pyra | Cancel from A | A, D > A | attack1 into Ember Volley only | 25 + 63 = 88 |
| Pyra | Cancel from A A | A A, then D > A / D > J | attack2 into Ember Volley or Inferno Dive | 118 / 119 |
| Pyra | Juggle | A, up + A, Jump, Attack | Rising Flare, jump cancel, jump attack | 25 + 36 + 40 = 101 |
| Rook | Wrench Swing | A A, forward + A | `wrenchSwing`: push 80, kb [4,1] | 30 + 36 + 40 = 106 |
| Rook | Gear Trip | A A, down + A | `gearTrip`: low box, trips | 30 + 36 + 20 = 86 |
| Rook | Bolt Jab | A, up + A | `boltJab`: 3-tick wind-up, kb [3,8], fall 60, 3-tick recovery | 30 + 30 = 60 |
| Rook | Cancel from A | A, D > J | attack1 into Wrench Toss only | 30 + 70 = 100 |
| Rook | Cancel from A A | A A, then D > J / D v J | attack2 (from its second pulse) into Wrench Toss or Steam Vent | 136 / 136 |
| Rook | Juggle | A, up + A, Jump, Attack | Bolt Jab, jump cancel, jump attack | 30 + 30 + 48 = 108 |
| Wren | Point Blank | A A, forward + A | `pointBlank` arrow (ttl 2, ~2 px of range), 35 dmg, kb [5,2] | 25 + 30 + 35 = 90 |
| Wren | Hook Trip | A A, down + A | `hookTrip`: low bow hook, trips | 25 + 30 + 22 = 77 |
| Wren | Bow Upper | A, up + A | `bowUpper`: bow bash, kb [3,8], fall 60, 3-tick recovery | 25 + 30 = 55 |
| Wren | Juggle | A, up + A, Jump, Attack | Bow Upper, jump cancel, jump attack | 25 + 30 + 40 = 95 |
| Wren | Cancel from A | A, D > A | attack1 into Volley only, once the snap shot connects | 25 + 63 = 88 |
| Wren | Cancel from A A | A A, then D > A / D v A / D > J | attack2 into Volley, Snare Arrow or Retreat Shot, once the quick shot connects | 118 / 95 / 110 |

Pyra's Ember Volley (ember 20 + burn 60 -> 18 + burn 30) and Inferno Dive (50 + burn 90 -> 46 + burn 60) were lowered so that attack2 + special fits 1.2 C. Wren's cancels use linked shots (2026-12-06): a projectile fired by a basic (no MP cost) that has a `cancel` window carries `link` (the owner's `moveSeq`, counted by `startMove`); while that same move instance is still playing, the shot's hit, blocked or not, is also recorded in the owner's `hitTargets`, exactly like a melee hit, which opens the cancel. A shot landing after its move ended or the chain moved on, a reflected shot, a clone's shot and every special's or turret's shot are never linked (`shared/test/wren-cancels.test.ts`). Volley's arrow went 25 -> 21 so attack2 into Volley fits 1.2 C. The finishers (`attack3`, `flareKick`, `cinderSweep`, `wrenchSwing`, `gearTrip`, the launchers) do not cancel into specials.

**Tide** (C = 100). Water control: slow, then freeze, then shatter.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | palm, kick (slow 30), push launch (kb [10,3]) | 25 + 30 + 45 = 100 |
| Tide Push | A A, then forward + A | `tidePush`: 30 dmg, kb [8,1], slow 60; pusher | 25 + 30 + 30 = 85 |
| Splash Sweep | A A, then down + A | `splashSweep`: low box, slow 30, kb [2,3], fall 60 (trips) | 25 + 30 + 22 = 77 |
| Spout | A, then up + A | `spout`: 6-tick wind-up, kb [2,8], fall 60, 3-tick recovery, jump cancel; short launcher | 25 + 30 = 55 |
| Cancel from A | A, D > A | attack1 into Undertow only | 25 + 40 = 65 (75 MP) |
| Cancel from A A | A A, then D > A / D v J / D v A | attack2 into Undertow, Ice Wall or Ice Pillars | 95 / 55 / 175 (75 / 75 / 150 MP) |
| Freeze, then shatter | A A, D v A, then any basic | Ice Pillars freezes; the next undefended hit shatters it (+30, knockdown) | 55 + 30 per pillar + (25 + 30) = 140 on one pillar |

**Morrow** (C = 100). Poke, then orbs. Fragile (420 HP), so the routes are short.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | lunge, slash, orb toss launch | 25 + 30 + 45 = 100 |
| Arc Bolt | A A, then forward + A | `arcBolt`: a small straight bolt (speed 10, kb [3,0]); spacing | 25 + 30 + 18 = 73 |
| Rune Trip | A A, then down + A | `runeTrip`: low staff sweep, kb [2,3], fall 60 (trips) | 25 + 30 + 22 = 77 |
| Staff Lift | A, then up + A | `staffLift`: 5-tick wind-up, kb [1,8], fall 60, 3-tick recovery, jump cancel; launcher | 25 + 30 = 55 |
| Cancel from A | A, D > A | attack1 into Seeker Orbs only | 25 + 56 = 81 (80 MP) |
| Cancel from A A | A A, then D > A / D > J / D v J | attack2 into Seeker Orbs, Force Wave or Glyph Trap | 111 / 95 / 110 (80 / 90 / 60 MP) |
| Juggle | A, up + A, then D > A | Staff Lift launches, Seeker Orbs hit the airborne target (3 juggle hits, the cap is 4) | 25 + 30 + 56 = 111 |

**Vesh** (C = 100). Rushdown, four routes. His basics are fast, so the strings are short and cheap.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | claw, double slash, spin launch | 20 + 30 + 50 = 100 |
| Shadow Lunge | A, then forward + A | `shadowLunge`: 4-tick dash claw (vx 7); closes space | 20 + 22 = 42 |
| Rising Claw | A, then up + A | `risingClaw`: 3-tick wind-up, kb [3,8], fall 60, 3-tick recovery, jump cancel; launcher | 20 + 30 = 50 |
| Wraith Rake | A A, then forward + A | `wraithRake`: three rakes of 10 (rehit 2); pressure | 20 + 30 + 30 = 80 |
| Low Claw | A A, then down + A | `lowClaw`: low box, kb [2,3], fall 60 (trips) | 20 + 30 + 18 = 68 |
| Cancel from A | A, D > A / D > J | attack1 into Umbral Claw or Shade Step | 77 / 20 (70 / 80 MP) |
| Cancel from A A | A A, then D > A / D ^ J / D v A | attack2 into Umbral Claw, Night Mark or Shadow Bind | 107 / 70 (+ the x1.5 payoff) / 90 (70 / 90 / 65 MP) |
| Cross-up | A, D > J, then A | Shade Step cancels to behind the target (invulnerable, faces back), the next hit lands from the other side | 20 + 20 |

The finishers (`attack3` and every branch move) never cancel into specials. Jump cancels (Spout, Staff Lift, Rising Claw): a Jump press right after the hit connects leaves the move for a jump. Budget note: a cancel into the 150-MP signature (Tide's Ice Pillars) is held to the signature band (1.0 C to 1.6 C) instead of the 1.2 C route cap, because any 150-MP special is at least 1.0 C, so basic plus special can never fit under 1.2 C; every other cancel route is at most 1.2 C and every branch route at most C.

**Brakka** (C = 120, heavy). Branch routes: forward is the way he faces. No juggle role: grab, throw and landing shock replace it. The payoff cancel sits exactly at the 1.2 x C cap, so the throw deals 78 (was 90).

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | push, punch, ground-punch launch (kb [6,8], fall 60) | 30 + 36 + 54 = 120 |
| Shoulder Charge | A A, then forward + A | `shoulderCharge`: 12-tick armored advance (super armor), kb [5,1], fall 25; closes space | 30 + 36 + 40 = 106 |
| Headbutt | A, then up + A | `headbutt`: stun 20 ticks, no knockdown; sets up the grab | 30 + 25 = 55 |
| Stomp | A A, then down + A | `stomp`: low box (y 0, h 20), kb [2,3], fall 60 (trips) | 30 + 36 + 30 = 96 |
| Cancel from A A | A A, then D > J | attack2 into Avalanche Grab (the payoff, 90 MP): grab, throw, landing shock | 30 + 36 + 78 = 144 |

`attack1`, `attack3` and the three branch moves do not cancel. Bots do not use cancels or branches yet.

**Sable** (C = 100). Juggle role: Rising Edge or Rising Slash launches, then a jump attack.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | thrust, slash, long thrust (kb [9,3], fall 60) | 25 + 30 + 45 = 100 |
| Lunge | A A, then forward + A | `lungeThrust`: 3-tick wind-up, long reach (x 10 w 100), vx 4, kb [5,1], fall 30, 4-tick recovery; pusher | 25 + 30 + 35 = 90 |
| Rising Slash | A, then up + A | `risingSlash`: 6-tick wind-up, kb [3,8], fall 60, 3-tick recovery, jump cancel; juggle starter | 25 + 40 = 65 |
| Ankle Cut | A A, then down + A | `ankleCut`: low box (y 0, h 20), kb [2,3], fall 60 (trips) | 25 + 30 + 28 = 83 |
| Cancel from A | A, D > A | attack1 into Crescent Slash only | 25 + 55 = 80 (75 MP) |
| Cancel from A A | A A, then D > A / D ^ A / D > J | attack2 into Crescent Slash, Rising Edge, or Iaido (the payoff, 150 MP, instant cut) | 110 / 110 / 120 |
| Juggle | A, up + A, jump (cancel), Attack | Rising Slash launches, the jump cancel chases, jump slash connects | 25 + 40 + 40 = 105 |

Budget rule for the Iaido cancel: a cancelled charge special is priced uncharged (a held charge outlasts the victim's hitstun), so Iaido's damage range is 65..135 (was 75..135; the mid-charge EV stays the signature floor, 100).

**Echo** (C = 100). Juggle role: Playback of the copied move is the ender.

| Route | Input | Result | Damage |
|---|---|---|---|
| Default | A A A | jab, two glitch hits, spread-arms launch (kb [6,6], fall 60) | 25 + 30 + 45 = 100 |
| Glitch Jab | A A, then forward + A | `glitchJab`: kb [4,1], fall 20; pusher | 25 + 30 + 30 = 85 |
| Static Sweep | A A, then down + A | `staticSweep`: low box (y 0, h 20), kb [2,3], fall 60 (trips) | 25 + 30 + 22 = 77 |
| Skip | A, then up + A | `skip`: 5-tick wind-up, kb [3,8], fall 60, 3-tick recovery, jump cancel; juggle starter | 25 + 35 = 60 |
| Cancel from A | A, D > J | attack1 into Sample only (30 MP, cheap catch) | 25 + 0 = 25 |
| Cancel from A A | A A, then D > J / D > A / D v A | attack2 into Sample, Playback (the payoff, 70 MP) or Bass Drop | 55 / 55 + copy / 95 |
| Empty Playback | A A, D > A with nothing stored | fires the Feedback bolt (40, stun 30) | 25 + 30 + 40 = 95 |
| Juggle | A, up + A, jump (cancel), Attack | Skip launches, the jump cancel chases, jump kick connects | 25 + 35 + 40 = 100 |

## 4. Hit feel (all hits)
- **Hit-stop:** attacker and target freeze for 3 ticks on a normal hit, 6 on a knockdown hit, 1 on a defended hit (sim-side, deterministic).
- **Client only:** white flash on the target (2 frames), screen shake on knockdown hits, 6-10 particles in the attacker's theme accent colour, element-specific particles for burn/slow/snare.
