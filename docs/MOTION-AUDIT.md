# Motion and VFX audit (Dec 2026)

Question: does each move's **body motion** say what the move **does**, and does the **effect** match both? Method: read every move in `data/characters/*.json` (pose per frame, hitbox, knockback, spawn, grab, teleport), classify it by what the sim does, then check the pose against the grammar below. Pose names come from `data/rigs/humanoid.json` (48 poses). I judged the poses from their joint angles and the contact sheet, not from playing every move, so treat verdicts as a strong first pass to confirm in the pose sheet and `fx_capture`.

## Status: P1 pose fixes shipped (Dec 2026)

12 poses added to `data/rigs/humanoid.json` (60 now): `sweepKick`, `stompDown`, `risingSpin`, `kneeRise`, `powerBurst`, `palmPull`, `headLunge`, `shoulderLean`, `armsRaised`, and three follow-through poses `recoverHigh`, `recoverLow`, `recoverRaise`. Contact sheet: `docs/art/new-poses-sheet.png`. Changes from the plan below:

| Finding | Fix shipped |
|---|---|
| 1. Nine "down" moves never move | `sweepKick` on Kael `sweep`, Pyra `cinderSweep`, Morrow `runeTrip`, Rook `gearTrip`, Sable `ankleCut`, Wren `hookTrip`, Vesh `lowClaw`, Tide `splashSweep`; Brakka `stomp` now ends in `stompDown` |
| 2. `spin` as a launcher | `risingSpin` on Kael `spinKick` and Vesh `attack3` (Vesh now winds up in `crouch`). `tempestLeap` keeps `spin` (it rises through `barrierRaise`) |
| 3. `castUp` catch-all | Kael `downburst` now uses the existing `palmDown` (no new pose needed, `palmSlam` dropped); Pyra `detonation` uses `powerBurst` |
| 4. Push pose on a pull | Tide `undertow`: `grabReach` then `palmPull`. **Kael `tornado` keeps `spin`**: on reflection a whirlwind reads fine as a spin, I withdrew that finding |
| 5. Smash pose on a shove | Rook `steamVent`: `pushGather` then `pushPalms` |
| 6. No follow-through | 97 attacks now spend their first 2 to 3 recovery ticks in `recoverHigh` / `recoverLow` / `recoverRaise` instead of snapping to idle. Total move durations are unchanged. Moves with a recovery under 5 ticks (the fast launchers) are untouched on purpose. Poses are blended frame to frame, so this shows as a softer return, not a held pose |
| 7. Name and pose disagree | Kael `risingKnee` `kneeRise`; Brakka `headbutt` `headLunge`, `shoulderCharge` `shoulderLean`; Wren `wildsong` `armsRaised` |

Not done (needs the signature pass): Sable iaido dash and sheathe, Brakka shoulder toss and held-foe render, Vesh shade-step vanish frames, Echo `playback`, Rook `attack3` launch vs ground punch, Wren `thornline` aim.

### Playtest and balance check (same pass)

- **Move sweep** (`shared/test/move-sweep.test.ts`, 140 tests): every move of every fighter is run to the end against a dummy at 50, 130 and 260 px. Each must finish by itself, land, return to idle, use only poses the rig has, and do something (hit, spawn or grab) at one of the ranges. All pass. It catches stuck moves, missing poses and dead hitboxes. It does **not** judge feel.
- **In-engine captures** (`tools/fx_capture.mjs`): Rook steam vent, Pyra detonation and phoenix rise, Wren wildsong render with the new poses and no console errors.
- **Bot balance** (`node tools/balance.mjs`, 20 seeds, 2200 matches, normal profile, win % vs the rest):

| | main | poses only | final | note |
|---|---|---|---|---|
| brakka | 56.7 | 56.7 | 55.8 | |
| echo | 35.8 | 35.8 | 36.4 | flagged before this change |
| kael | 46.7 | 46.7 | 48.6 | |
| morrow | 44.4 | 44.4 | 43.1 | |
| pyra | 64.2 | 64.2 | 65.0 | flagged before this change |
| rook | 39.7 | 39.7 | 39.7 | flagged before this change |
| sable | 51.9 | 51.9 | 50.6 | |
| tide | 48.3 | 48.3 | 48.1 | |
| vesh | 66.1 | 66.1 | 66.9 | flagged before this change; first try with Vesh cancels was 70.3 |
| wren | 44.4 | 44.4 | 44.2 | |

Poses never change the sim, and the table confirms it (poses only = main). Every shipped change is within 2 points. The four flags (Echo, Pyra, Rook, Vesh) predate this pass and are a separate tuning job. Bots do use the new cancels, which is why the Vesh result moved.

### Get-up roll (follow-up)

Checked: all 10 fighters' `getUpRoll` and `getUpRollBack` were `crouch` held 10 ticks at vx 9, so the "roll" was a slide. Now five tucked tumble poses (`rollA` to `rollE`) over the same 10 ticks and the same 90 px (back roll plays them in reverse). `lerpPose` now takes the short way round for the root `torso` angle only, so a tumble can pass 360 degrees instead of unwinding; no existing pose pair differs by more than 180 degrees on the torso, so nothing else changes. Same move for every fighter: the 10 roster fighters, the 5 campaign NPCs and both bosses (Malcor, Solstice); `shared/test/roll.test.ts` fails if any of them goes back to the crouch slide. Skins and gear rotate with the body. The NPCs are round, big-headed shapes, so on them the tumble hovers a little higher above the floor than on Kael.

### Jump cancels (new, same pass)

Existing rule: a launcher basic can jump cancel once it connects (`cancel.jump`). Two additions:

1. **Jump cancel out of specials after they connect.** Data only (`cancel: { from: <hit frame>, into: [], jump: true }`) on Kael `spinKick` and `cyclone`, Pyra `phoenixRise` and Sable `risingEdge`. (Vesh `nightfallRise` and `umbralClaw` were tried and pulled: the bot round-robin moved Vesh from 66% to 70%, and he was already over the band.) A whiff does not cancel, so it is a hit-confirm reward, like Rising Knee. The validator now lets a special carry a jump cancel, but never a cancel into another special, so strings still cannot loop.
2. **Wind-up jump out (feint)**, a new move field `jumpOut: { until: <frame> }`. While the move is before frame `until`, a Jump press on the ground leaves it for a jump. The MP stays spent and nothing has fired: the validator rejects it if any earlier frame carries a hitbox, spawn, grab, teleport, movement, charge, counter, invulnerability or status. Shipped on Brakka `groundSlam`, `boulderToss` and `seismicUppercut` (12 to 16 tick armored wind-ups: bait, then leave). Rule: Attack-button specials only, because tapping Jump during a Jump-button command (Fault Line, Thornline, ...) buffers its repeat-fire, so the same press would mean two things.

Not shipped on purpose: a jump out of a projectile special's recovery (fire, then jump away). It would erase the recovery that makes zoning punishable. Tell me if you want it behind a cost.

---

## 1. The motion grammar (proposed rules)

| Move type | Sim signature | The body must show | Poses that work today | Effect must |
|---|---|---|---|---|
| **Projectile** | `spawn` projectile | Gather or pull back, then a forward thrust along the travel line, release at the frame the projectile appears, arm at the spawn height | `punchWind > windPalm`, `pushGather > pushPalms`, `orbHold > orbToss`, `holdOverhead > throwRelease`, `bowDraw > bowRelease` | Start at the hand or weapon tip, travel along the thrust line |
| **Launcher** | knockback y >= 7, fall >= 60 | Crouch (load), then a rising strike: the hitting limb and the body travel **up** | `crouch > uppercutHit`, `crouch > castUp`, `barrierRaise` with vy | Rise with the target (`fx.ts` already flies particles up on launcher hits) |
| **Knockdown, ground** | fall >= 60, low box, small y | A low sweep or stomp: leg or fist travels **along or into the ground** | `stomp`, `groundPunch`, `slam` | Ground-level dust or ripple |
| **Push / shove** | big x knockback, `push` | Both hands (or the shoulder) driven **forward**, torso follows | `pushPalms`, `lunge`, `shoulderCharge` | Force wave that travels forward |
| **Pull** | negative x knockback, `pull` | Reach out, then **draw back** (beckon) | `grabReach` | Rings or ribbon moving toward the caster |
| **Slam / smash down** | big y knockback with fall 100 from above | Overhead wind-up, fist or weapon driven **down** | `holdOverhead > slam` | Impact point on the ground, shockwave outward |
| **Grab / throw** | `grab`, `release` | Reach, clamp, lift, **rotate**, release along the throw line | `grabReach`, `suplexArch`, `throwRelease` | Victim visibly attached for the whole hold |
| **Dash / teleport** | `vx`, `teleport` | Lean into the run with a blur or afterimage, arrive in a **finishing pose** | `dash`, `lunge`, `dive` | Trail along the path, impact at the end |
| **Area burst** | wide box around self | Gather in, then **expand** (arms spread or palms down) | `spreadArms`, `orbHold > spreadArms` | Ring expanding from the body |
| **Buff / self** | `selfStatus`, `ward` | Gather, hold or flex, no strike | `powerFlex`, `kneel`, `barrierRaise` | Aura on the body |

## 2. Headline findings

**Good news:** about 70% of the moves already follow the grammar. Every Morrow, Wren, Pyra-volley, Tide-wave and Rook-toss projectile has the right wind-up to thrust. The bow poses, `glyphTrap` (cast, then palm to the floor) and `icePillars` (kneel, hands to ground) are the model to copy.

**The pattern in the misses is small and systematic:**

1. **Nine of the ten "down" basic branches never move.** The wind-up and the hit frame are the **same pose** (`crouch > crouch`, `kneel > kneel`): Kael `sweep`, Pyra `cinderSweep`, Morrow `runeTrip`, Rook `gearTrip`, Sable `ankleCut`, Wren `hookTrip`, Vesh `lowClaw`, Tide `splashSweep`. Brakka's `stomp` repeats `stomp > stomp`; only Echo's `staticSweep` changes pose. Nothing swings, so the knockdown has no cause. **Fix: one shared `sweepKick` pose** (low extended leg, torso back) plus a `sweepSlash` variant for the blade and claw users.
2. **`spin` is used as a launcher.** Kael `spinKick` (kb up 9), Vesh `attack3` (kb up 8) and part of `tempestLeap` use `spin`, which is a flat horizontal arms-out pose with no lift. A launcher should go up. **Fix: `risingSpin`** (body diagonal, leg kicking up and over) and lift the body (`rootY` or `vy`).
3. **`castUp` is a catch-all (8 uses) and wrong in two.** Right for Morrow `starfall`, Tide `geyser`, Pyra `phoenixRise`. Wrong for **Kael `downburst`** (a ground-wide burst that knocks foes down, drawn with an arm raised) and **Pyra `detonation`** (a burst "both ways", drawn as an upward cast). **Fix: `palmSlam` for downburst, `powerBurst` (crouch gather to arms flung wide) for detonation.**
4. **Push-pose on a pull.** Tide `undertow` and Kael `tornado` drag foes **toward** the caster but play push poses (`pushGather > pushPalms`, `spin`). **Fix: `palmPull`** (reach, then curl back).
5. **Smash pose on a shove.** Rook `steamVent` (knockback x 14, `push` 360) plays `stomp > slam`, an overhead smash. A blast of steam should be a two-handed forward shove or a valve-turn. **Fix: reuse `pushPalms` with the existing hold, add a steam jet FX.**
6. **No follow-through.** Almost every move is wind-up, hit, `idle` x 5 to 14. The arm snaps back to idle on the first recovery tick. This is the main reason moves feel like a puppet. **Fix: 1 to 3 `recover` poses per attack family (held hit pose, then relax).** Check how `lerpPose` is applied in `client/src/render/pose.ts`; if poses already blend, a held hit frame is enough.
7. **Name and pose disagree.** Kael `risingKnee` plays an arm uppercut. Brakka `headbutt` plays a punch (`lunge`). Brakka `shoulderCharge` has no shoulder lead. Wren `wildsong` is `handsToHead` (reads as pain, not a song). **Fix: `kneeRise`, `headLunge`, `shoulderLean`, and `armsRaised` for wildsong.**

## 3. Character reviews

### Kael (wind) | strong core, 4 mismatches
- `galeShot` (punchWind > windPalm): correct. `galeKick`, basics, `tempestLeap` (rise then spin): correct.
- `spinKick`: launcher shown as a flat spin. `downburst`: raise shown for a ground burst. `risingKnee`: wrong limb. `tornado`: spin pose for a pull.
- Polish: wind should visibly **circle** the body on `cyclone` (3 rehit frames use the same static `spin`; add a rotating wind ring that follows him and a stronger afterimage on the dash).

### Brakka (earth, grappler) | the one who needs new moves
- Armored wind-ups (`holdOverhead`/`crouch` x12 to 16) read well: the long coil sells the armor.
- `groundSlam`, `seismicUppercut`, `boulderToss`, `faultLine`: correct poses. `groundSlam` launches up 9 from an overhead smash; either keep it (earth pop) or lower the lift and let the shockwave do the lifting.
- `shoulderCharge`, `headbutt`: no distinguishing pose (see finding 7).
- **Grapple gap:** `avalancheGrab` > `avalancheThrow` is a suplex (arch back, slam). There is **no over-the-shoulder throw and no forward hurl**, and nothing the grab visibly holds. A grappler should own three throws with different silhouettes:
  1. **Suplex** (exists): arch back, slam down behind.
  2. **Shoulder toss** (new): grab, hoist the foe onto the shoulder (`shoulderHoist` pose, foe drawn draped on the shoulder), step and hurl forward over the shoulder (`throwRelease`). Knockback forward and up, like `boulderToss` with a person.
  3. **Body slam / pile driver** (optional): lift overhead (`holdOverhead`), drive down (`slam`). Reuses existing poses.
  Build note: moves 2 and 3 are **data only** (they reuse `grab` and `release`, as `avalancheThrow` does) except for **drawing the held foe at the shoulder or overhead**, which is a client change in the held-state render. I did not check how the held victim is positioned today; that is the first thing to read.
- Basic throws are generic (item `throw`), so the grappler has no signature throw on a plain grab input.

### Morrow (arcane) | cleanest of the roster
- All projectiles and the glyph, ward and nova poses match. Only `runeTrip` (no move, finding 1) and the `staffLift` uppercut (staff user shown with a bare-hand uppercut; a staff swing up would read better).
- Polish: a floor glyph should draw **before** the palm hits the floor (the `cast` x12 wind-up is a great moment for a growing circle).

### Pyra (fire) | one mismatch, great volley
- `emberVolley` alternates `windPalm` / `cast` / `windPalm`: a correct three-throw rhythm.
- `detonation`: castUp for a burst in both directions. Needs a gather-then-expand.
- `infernoDive`: the dive pose carries 38 ticks, 30 of them airborne with the hit; add a fire trail along the arc so the dive reads as a projectile body.
- `flareKick`, `phoenixRise`: correct.

### Rook (clockwork) | one mismatch
- `wrenchToss` (overhead lob), `deployTurret` (kneel to place), `overclock` (flex) and `recall` (pull) are correct.
- `steamVent`: smash pose for a forward blast (finding 5).
- `empBurst`: kneel then arms up; a fist to the floor sending a ring would match "EMP wave".
- `attack3` is `groundPunch` with a **launch of 10**: a ground punch that lifts foes breaks the launcher rule. Either use the uppercut pose or drop kb y to a pop of about 5.

### Sable (steel) | the iaido needs the most work
- `crescentSlash`, `riposte` (stance then lunge), `severingWave` (overhead chop that throws a vertical blade wave) are correct and read well.
- **`iaido` does not look like an iaido.** Today: `counterStance` x4 (charge up to 30) > `slashWide` x2 (invulnerable, hits) > **`idle` x16** with the teleport past the foe on that frame. Visually she crouches, swings in place, then stands idle and pops to the far side. The signature of the move is **the dash and the sheathing**. Proposed beats:
  1. **Draw stance** (`counterStance`, hand on hilt, low, charging).
  2. **Blur dash** (new `iaidoDash`: low run, blade trailing, afterimage; she is invulnerable).
  3. **Cut** (hit frame: `slashWide`, blade extended **past** where the foe was; hit sparks).
  4. **Sheathe** (new `sheathe` pose: back to the foe, blade returning to the scabbard; 12 to 16 ticks of stillness). **The hit pop and damage numbers land on the sheathe "click"**, the classic payoff. A white flash line along the dash path, a single sharp sound on the click.
  The sim already resolves the cut and teleport (`effects.ts`, `to: 'cut'`), so beats 2 to 4 are mostly **pose and FX** work. Caveat: moving the visual hit later than the sim hit must not move the **hitbox**, otherwise sprite and hitbox disagree (a rule you set). Show the dash as a path, keep the hitbox where it is.
- `attack3` thrust (kb 9) and `lungeThrust` are correct. The blade basics reuse bare-hand poses (`punchWind`, `lunge`, `slashWide`); a drawn sword (new art) would fix much of this.

### Tide (water) | strong, one pull problem
- `tidePush`, `attack3`, `tidalWave`, `icePillars`, `iceWall`, `geyser` all match.
- `undertow`: push pose for a pull (finding 4).
- Polish: the wave ribbon that rolls through each strike (`docs/CHARACTERS.md`) should follow the **arm path**, not the body centre.

### Vesh (shadow) | good rhythm, needs vanish frames
- 1-tick claws and the claw-trail streaks read as a rushdown.
- `shadeStep`: `dash` for 1 tick, invulnerable, then `idle`. The disappear and reappear are not shown. Add a fade-out frame (alpha ramp, smoke puff at origin) and a fade-in at the destination.
- `attack3` uses `spin` as a launcher (finding 2). `shadowBind` and `nightMark` are weak-looking for what they do (a hand pressed down, a small lunge); a clear "mark" glyph on the target would carry them.

### Wren (forest) | best silhouette work
- The bow poses are the strongest set in the game. Aim height changes (`bowAimHigh`, `bowSkyward`, `bowFullDraw`) do real work.
- `wildsong` (hands to head x18 then x30): a long channel with a launch of 13. Needs an `armsRaised` pose and a visible song ring.
- `thornline`: aims **skyward** but thorns erupt from the ground in a line in front of her. Either aim at the ground in front (`bowAimLow`) or have arrows visibly fall.
- `hookTrip`: no motion (finding 1).

### Echo (glitch) | weakest identity in motion
- Most of Echo's specials use generic caster poses (`pushGather`, `spreadArms`, `castUp`); `playback` (catches and returns a projectile) is `spreadArms`, which does not read as a catch. A reversal pose (palm out, then flip) and an RGB split on the returned shot would sell "mimic".
- `glitchTwitch` is the one unique pose and is used well in the basics.
- Already flagged in `CHARACTER-REVIEW.md`; this audit agrees.

## 4. Cross-cutting polish (applies to everyone)

| Item | Today | Proposal | Cost |
|---|---|---|---|
| Follow-through | snap to `idle` | held hit pose then `recover` | pose data |
| Anticipation | 2 to 3 ticks on basics | keep fast for jabs, 4 to 6 ticks on specials so the player can read them | data |
| Smear arcs | element swooshes exist (`elementDraw.ts`) | draw the arc along the **limb path**, 2 to 3 frames, for basics too | client |
| Hit-stop | exists (`hitstop`) | scale with damage tier; add small camera shake on knockdowns | tuning |
| Launcher pop | particles fly up (`fx.ts`) | add a ground ring plus a stretch on the victim at launch | client |
| Dash blur | trails on some moves | afterimage on every `vx` move (cyclone, runAttack, iaido, dive, shade step) | client |
| Landing | dust on dive only | dust puffs on jump landing and fall impact | client |
| Held foe | not checked | foe attached to the hand or shoulder for the whole grab | client |

## 5. Priority and routing

**P1, highest impact for least effort (pose data only, `humanoid.json` plus character JSON; Sonnet):**
`sweepKick` (fixes 9 moves), `recover` poses, `risingSpin`, `palmSlam`, `palmPull`, `powerBurst`.
Pose changes do not alter hitboxes or damage; they do change `dataVersion`, so the server needs the redeploy (CLAUDE.md shipping step 4).

**P2, signature work (Opus for anything that touches sim timing; the rest Sonnet):** Sable iaido dash and sheathe (pose plus FX; Opus if the visual hit must be delayed in the sim), Brakka shoulder toss and held-foe render, Vesh shade-step vanish frames, Echo playback.

**P3, art overhaul:** the new sprite set (`docs/art/nano-banana-brief.md`) should wait for P1, because every new pose in P1 is one more image to draw. Do the pose list first, then the art once.

## 6. Where this review could be wrong

- I judged poses from joint angles and a contact sheet, not from watching each move at game speed; some "mismatches" may read fine in motion (a 3-tick pose is on screen for 100 ms).
- Some "wrong" poses are on purpose to save art (the whole roster shares one 48-pose rig). With a bespoke sprite set, **adding poses is no longer free**: each costs an image per fighter. That argues for a small shared list (the six in P1) over per-fighter poses.
- "Looks like what it does" is partly taste. The test is to run the pose sheet and `fx_capture` after each fix and look.
