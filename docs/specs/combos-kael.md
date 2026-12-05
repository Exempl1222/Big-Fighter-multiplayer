# Combo system + Kael pilot (Opus builds the engine hooks, Sonnet builds Kael's data)

Goal: every fighter gets a unique basic string, cancels from basics into specials, and a small juggle. Kael is the pilot
and sets the template; the other nine follow once Kael is reviewed. All numbers are starting values: the tests are the gate.

## Part 1: engine hooks (Opus, new sim rules)

All new state must be JSON-safe and snapshotted (see `docs/specs/README.md` rules: creation sites, `snapshot.test.ts`).
Plain numbers, strings and arrays only. `shared/` keeps zero dependencies, no `Math.random`, no `Date`.

### H1. Cancel windows (`MoveDef.cancel`)
- New optional `MoveDef.cancel?: { from: number; into?: string[] }`.
- From frame index `from` onward, once this move has **connected** (`hitTargets` is not empty; a blocked hit counts),
  a matched command (`input.matchCommand`) cancels the move into its special, paying MP as usual. Run the check in
  `updateMove`, before the frame advances. `into` limits the targets (move ids); omitted means any special.
- A special never has `cancel`, so a string cannot loop. A cancel that fails (silence, low MP, `requirementMet`) consumes
  the presses like an unmapped command and the basic carries on.
- Validator: `from` is a valid frame index, every `into` id is a move in the character and is the target of one command.

### H2. Directional branches (`MoveDef.branches`)
- New optional `MoveDef.branches?: { dir: 'up' | 'down' | 'forward'; to: string }[]`.
- When Attack is pressed during a move that has branches (the existing `chainQueued` press), also record which of those
  directions is held at that tick in a new Fighter field `chainBranch: string | null` (move id or null). `forward` means
  the held direction equals `facing`.
- In `endMove`, a non-null `chainBranch` wins over `chain`; it works even when the move has no `chain`. Reset the field
  wherever `chainQueued` is reset (`startMove`, `enterStun`, `combat.ts` hit and parry paths, `arena.ts` respawn).
- Validator: every `to` is a move in the character; no duplicate `dir` in one move.

### H3. Juggle limit
- New Fighter field `juggle: number`: hits taken while airborne (`y > 0` or `state === 'fall'`) since the last landing.
  Reset to 0 on landing (entering `lying`), on KO, on respawn.
- Constants in `shared/src/constants.ts`: `JUGGLE_VY_DECAY = 0.75`, `JUGGLE_MIN_VY = 3`, `JUGGLE_MAX = 4`.
- In the hit resolution knockdown branch: the launch vy becomes `max(kby / weight, 4) * JUGGLE_VY_DECAY ** juggle`, floored
  at `JUGGLE_MIN_VY`. When `juggle >= JUGGLE_MAX`, the hit deals 50% damage and leaves `vy` untouched (still knocks x).
  Then `juggle++` for air hits.
- Why: today every hit on a falling fighter re-launches it to `vy >= 4`, so an infinite is possible. This caps it at
  4 air hits with decaying height.

### H4. Combo counter (client only, optional in this spec)
- The HUD may count consecutive `hit` events on one target without a gap over 30 ticks. Must not touch the sim.

### Tests (new file `shared/test/combo.test.ts`)
1. Cancel: attack2 connects, then `D>A` cancels into `galeShot`, MP is spent, attack2's remaining frames never play.
2. Cancel gate: same input on a **whiff** does nothing (basic continues, presses consumed).
3. Cancel on a blocked hit works; cancel with silence or low MP fails safe.
4. Branch: A, A, then Down+A at the second press plays the `down` branch; without a direction plays `chain`; branch on a
   move with no `chain` still fires.
5. Juggle: a scripted launcher + 10 air hits: damage and `vy` follow the decay, hit 5+ does 50% and does not lift. No
   infinite exists (the target lands within N ticks).
6. Determinism and rollback: snapshot mid-string, restore, replay: same result. `snapshot.test.ts` carries the new fields.
7. Validator rejects: bad `from`, unknown `into`, unknown `to`, duplicate `dir`.

## Part 2: Kael data (Sonnet), after Part 1 merges

Kael today: `attack1` punch (25), `attack2` kick (30), `attack3` uppercut launcher (45, kb [5,7], fall 60).

| Route | Input | Result | Role |
|---|---|---|---|
| Default | A A A | punch, kick, uppercut launch | Opens the juggle |
| Gale Kick | A A, then forward + A | `galeKick`: 6-tick dash kick, vx 6, kb [6,2], fall 30 | Spacing ender, pushes out |
| Sweep | A A, then down + A | `sweep`: low box y 0 h 20, kb [2,3], fall 60 (trips) | Mix-up, low hit |
| Rising Knee | A, then up + A | `risingKnee`: kb [3,8], fall 60, 6-tick wind-up | Early launcher, shorter string |

Cancels (frame index of the hit frame, so it starts when the hit is out):
- `attack1`: cancels into `galeShot` only.
- `attack2`: cancels into `galeShot`, `spinKick`, `downburst`.
- `attack3`, `galeKick`, `sweep`, `risingKnee`: no cancel (the launch is the payoff, the follow-up is air play).

Juggle route (the Kael signature, no new code): `attack3` or `risingKnee` launches, Tempest Step (air jump) re-chases,
`jumpAttack` (40) connects. That is 3 juggle hits in the cap; budget so the full route is a clear reward, not a kill.

New moves need poses: reuse `kickHit`, `uppercutHit`, `crouch` where possible. Add new poses to `data/rigs/humanoid.json`
only if a reused pose looks wrong. Check with `?scene=sheet&poses=...`.

### Tests and docs
- `shared/test/kael.test.ts` (new or extended): each route reachable, cancel into each allowed special, no cancel into
  a disallowed one, juggle route lands the 3 hits in order on a standing dummy.
- `shared/test/damage-budget.test.ts`: tune in the bands, never widen them. If the EV model cannot see cancels, add a
  documented rule plus an anchor value, as the README says.
- `docs/ROSTER.md`: a "Basic strings" table for Kael (route, input, damage). `client/src/moveGuide.ts`: Kael's basics and
  routes, then `UPDATE_MOVESETS=1 npm test` to regenerate `docs/MOVESETS.md`.
- `npm test`, `npm run build`, `npm run smoke` before every commit.

## Part 3: roll-out and the bosses (separate specs, not built yet)
- Template to the other nine: each fighter gets 2 to 3 routes, 1 to 2 cancel windows, and one juggle route that fits
  their theme. Group by the existing group specs (1 to 5).
- Two original bosses, not copies of any Little Fighter character: a heavy ranged/teleport boss, and a fire-and-ice
  fusion boss with **both elements active at once** (no phase switch). Specs after the template is proven, since bosses
  reuse cancels and phases.
- Dual-element rule to design around: freeze and burn on one hit cancel each other's point. Use the existing
  interaction instead: an ice hit freezes, the next fire hit shatters it (+30, knockdown), and a burning target takes
  `ignite` bonus from ice-side hits. Fire moves and ice moves coexist in one kit and one string; the string order
  (ice then fire) is the boss's combo. Needs an engine check that a single hit can carry two statuses only if the
  design requires it; prefer one status per hit.

## Risks
- Cancels multiply effective damage: the budget model must price them or Kael's EV drifts above the bands.
- `chainBranch` is new rollback state: any missed reset site shows up as a desync, so cover it in the snapshot test.
- Bots do not use cancels or branches yet. Campaign enemies are unchanged on purpose.
