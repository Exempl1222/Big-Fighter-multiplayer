# Phase 1.5: Specials Engine + Full Roster Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All 10 fighters in `docs/ROSTER.md` are playable in a local match with every special working: projectiles, status effects, teleports, counters, charge shots, multi-hits, a turret and an afterimage. Hits feel punchy (hit-stop, flashes, shake, particles), and both players pick their fighter on a select screen.

**Architecture:** Extend the existing deterministic sim (`shared/`) with data-driven effects on move frames (spawn a projectile, teleport, apply a status, counter, charge, summon a helper). All hits from fighters, crates, projectiles and helpers go through the existing collect-then-apply pipeline in `combat.ts`. New entity lists (`projectiles`, `helpers`) live on `World` with monotonic ids. The client only draws what the sim says, plus cosmetic effects driven by `SimEvent`s.

**Tech Stack:** unchanged (TypeScript strict, Vitest, Phaser 4.2, Vite).

**Spec:** `docs/ROSTER.md` (binding numbers), `docs/PLAN.md` (§2.2, decisions log). Builds on Phase 0+1 code.

## Global Constraints

- Everything in `CLAUDE.md` still binds: `shared/src/**` has no Phaser, DOM, Node APIs, `Math.random`, `Date` or `performance`; seeded RNG only; TICK_HZ 30; units px and ticks; projection `screenY = stage.horizonY + z - y`.
- `fighters[i].id === i` and `items[i].id === i` (never splice). `projectiles` and `helpers` may be removed; they use a world-level monotonic `nextId`, and every loop over them runs in ascending id order.
- All numbers come verbatim from `docs/ROSTER.md`. If a number there is impossible, record it in the report and pick the closest workable value.
- A special whose precondition fails (no target in range, no turret) consumes no MP and does nothing; its presses are still consumed.
- Every character JSON passes `validateCharacter` in a Vitest test. No Little Fighter names, moves or assets.
- `npm test`, `npm run build`, `npm run smoke` pass at the end of every task that touches their area.

## Review Focus

1. **Projectile lifetime:** projectiles that leave the stage (`x < -100`, `x > width + 100`, `y < -50`) or reach `ttl` are removed the same tick; a 60-second match spamming specials leaves no leftover entities. Test: Task 3.
2. **Burn never KOs; stun during a move cancels it.** Burn stops at 1 hp; stun interrupts any move or charge and drops a held crate. Test: Task 2.
3. **Teleport at the stage edge:** Shade Step behind a target at the wall, Blink into the wall and Skip to a spot now out of bounds all clamp inside `0..width`, `0..depth`. Test: Task 5.
4. **Determinism with spawns:** two worlds with the same seed and inputs over 600 ticks of specials end deep-equal (ignoring InputBuffer internals), and reversing fighter *array order* in a 3-fighter projectile trade gives identical hp. Tests: Tasks 3 and 6.
5. **Failed specials cost nothing:** Starfall with no enemy, Overclock or Recall with no turret, Ward with no one in range (falls back to self) leave MP unchanged. Tests: Tasks 4 and 6.

---

## File Structure

```
shared/src/schema.ts       + StatusKind, StatusApply, ProjectileDef, SpawnSpec, frame effects, weapon, helpers
shared/src/status.ts       NEW status tick, apply, query helpers (burn/slow/stun/snare/invisible/shield)
shared/src/projectiles.ts  NEW spawn, move, homing, delayed, walls, lifetime
shared/src/helpers.ts      NEW turret + afterimage
shared/src/effects.ts      NEW per-frame move effects: teleport, self/ally status, counter, charge, requires
shared/src/combat.ts       hit sources: fighter, crate, projectile, afterimage; rehit; shield; counter; hit-stop; richer events
shared/src/fighter.ts      hitstop + status gating, charge hold, history ring
shared/src/world.ts        World.projectiles/helpers/nextId, Fighter new fields, step phase order
data/rigs/humanoid.json    + poses: cast, castUp, bowDraw, bowRelease, slashWide, counterStance, kneel, dive, lunge
data/characters/*.json     10 fighters
client/src/render/          ProjectileView, HelperView, weapon drawing in RigView, status visuals
client/src/fx.ts           NEW flash, shake, particles from events
client/src/scenes/SelectScene.ts  NEW character select
tools/smoke.mjs            select defaults, then existing checks
```

### Step phase order (binding; Task 2 establishes it, later tasks fill in)
`step(w, inputs)`: clear events → push inputs → for each fighter in id order: if `hitstop > 0` decrement and skip, else status gates + `updateFighter` (moves apply frame effects via `effects.ts`) → `updateHelpers` → `updateProjectiles` → `updateItems` → `resolveHits` → `tickStatuses` → clamp → record history → `w.tick++`.

---

### Task 1: Schema v2, rig poses, weapons

**Files:** Modify `shared/src/schema.ts`, `data/rigs/humanoid.json`, `shared/test/schema.test.ts`, `shared/test/data.test.ts`

**Interfaces (Produces):**
```ts
type StatusKind = 'burn' | 'slow' | 'stun' | 'snare' | 'invisible' | 'shield';
interface StatusApply { kind: StatusKind; ticks: number; amount?: number }   // amount: shield absorb
interface HitSpec { damage: number; knockback: Vec2; hitstun: number; fall: number; status?: StatusApply }
interface Hitbox extends HitSpec { x: number; y: number; w: number; h: number; rehit?: number }  // rehit: ticks between re-hits of the same target within one move
interface ProjectileDef {
  w: number; h: number; speed: number; vy?: number; gravity?: boolean; ttl: number;
  pierce?: number;            // targets it can hit before vanishing (default 1)
  rehit?: number;             // stationary areas: ticks between re-hits of the same target
  homing?: number;            // px/tick² steering toward nearest enemy in x and z
  stationary?: boolean; blocksProjectiles?: boolean;
  spawn?: { x: number; y: number };          // forward-relative offset from caster feet (default {x:30,y:40})
  target?: 'nearestEnemy'; delay?: number; fallFrom?: number;  // Starfall: marker for `delay` ticks at target, then falls from y=fallFrom
  chargeScale?: { damage: Vec2; speed: Vec2 };                  // linear by chargeTicks / maxTicks
  hit?: HitSpec;              // absent = no damage (Ice Wall)
  element: string;
}
interface SpawnSpec { projectile: string; count?: number; vzSpread?: number; zSpread?: number }
interface MoveFrame { /* existing */ hitbox?: Hitbox;
  spawn?: SpawnSpec;
  teleport?: { to: 'forward' | 'behindTarget' | 'history'; dist?: number; ticksAgo?: number };
  selfStatus?: StatusApply; allyStatus?: { status: StatusApply; range: number };
  counter?: { move: string };                  // active while this frame plays
  charge?: { maxTicks: number };               // hold Attack to stay on this frame up to maxTicks
  helper?: { kind: 'turret' | 'afterimage' } | { command: 'overclock' | 'recall' };
  requires?: 'target' | 'turret';             // checked when the command is matched; failing = no MP, no move
  refundMp?: number;
}
interface TurretDef { ttl: number; fireEvery: number; projectile: string; overclockTicks: number }
interface AfterimageDef { ticks: number; damageMult: number }
interface CharacterDef { /* existing */ weapon?: { kind: 'blade' | 'bow' | 'staff' | 'wrench'; length: number };
  projectiles?: Record<string, ProjectileDef>; turret?: TurretDef; afterimage?: AfterimageDef }
```
- Validator additions: every `spawn.projectile` names a key in `projectiles`; `counter.move` names a move; `helper.kind === 'turret'` requires `turret` def (same for afterimage); status kinds valid; `chargeScale` only allowed when some frame has `charge`.
- Rig: add poses `cast`, `castUp`, `bowDraw`, `bowRelease`, `slashWide`, `counterStance`, `kneel`, `dive`, `lunge`. They must pass the existing ground-contact tests (grounded list gains `cast`, `bowDraw`, `bowRelease`, `slashWide`, `counterStance`, `kneel`).

- [ ] **Step 1: Failing tests:** `rejects spawn of unknown projectile`, `rejects counter to unknown move`, `rejects turret helper without turret def`, `rejects unknown status kind`, `accepts a full v2 character fixture` (one with projectiles, statuses, teleport, counter, charge, turret), `new poses pass ground-contact`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement types, validator, poses.** Existing data must still validate.
- [ ] **Step 4: `npm test` and `npm run build`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): schema v2 for specials, new rig poses`

### Task 2: Statuses, shield, hit-stop, richer hit events

**Files:** Create `shared/src/status.ts`, `shared/test/status.test.ts`. Modify `world.ts`, `fighter.ts`, `combat.ts`, `constants.ts`.

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
```ts
interface Status { kind: StatusKind; ticks: number; amount: number }
// Fighter gains: statuses: Status[]; hitstop: number; chargeTicks: number; history: HistoryEntry[] (filled in Task 5)
function applyStatus(f: Fighter, s: StatusApply): void;   // refresh duration; shield keeps the larger amount
function hasStatus(f: Fighter, k: StatusKind): boolean;
function speedMult(f: Fighter): number;                    // 0.5 when slowed else 1
function tickStatuses(w: World): void;                     // burn: 3 dmg every 10 ticks (floor 1 hp); expiry
function absorbWithShield(f: Fighter, dmg: number): number;   // returns damage left after shield
SimEvent 'hit' gains: x: number; y: number; z: number; element: string; knockdown: boolean
SimEvent adds: { type: 'status'; id: number; kind: StatusKind } | { type: 'teleport'; id: number; fromX: number; fromZ: number }
Constants: HITSTOP_NORMAL = 3, HITSTOP_KNOCKDOWN = 6, HITSTOP_DEFENDED = 1, BURN_DAMAGE = 3, BURN_EVERY = 10, SLOW_MULT = 0.5
```
- `Hit` (internal) gains `status?`, `element`, position, and `sourceKind: 'fighter' | 'crate' | 'projectile' | 'afterimage'`. Fighter hits use the attacker's `theme.element`; crates use `'crate'`.
- Stun: entering stun cancels the current move/charge (state → `hurt`, `stun` ticks), drops a held crate. Snare: zero self x/z movement in locomotion and moves. Slow: multiply walk/run/z speeds by `speedMult`.
- Hit-stop: applied hit sets `hitstop` on target and (fighter) attacker: knockdown → 6, defended → 1, else 3. Fighters with `hitstop > 0` skip their update that tick (step phase order above).
- Shield: damage passes through `absorbWithShield` before hp; shield breaks at 0.

- [ ] **Step 1: Failing tests:** `burn deals 3 every 10 ticks`, `burn stops at 1 hp`, `reapplying refreshes duration, no stacking`, `slow halves walk speed`, `snare blocks walking but allows attack1`, `stun cancels a move and drops a held crate`, `shield absorbs 80 then breaks`, `hit-stop freezes attacker and target 3 ticks (6 on knockdown, 1 defended)`, `hit event carries position, element, knockdown`, `existing combat tests still pass` (they may need hit-stop-aware tick counts: adjust waits, never weaken assertions).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: `npm test`, `npm run build`, `npm run smoke`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): status effects, shield, hit-stop, richer hit events`

### Task 3: Projectiles core

**Files:** Create `shared/src/projectiles.ts`, `shared/test/projectiles.test.ts`. Modify `world.ts`, `combat.ts`, `fighter.ts` (frame `spawn` hook via `effects.ts` stub if Task 5 not yet present: put the spawn call in `applyFrame` on a frame's first tick).

**Interfaces:**
```ts
interface Projectile { id: number; ownerId: number; team: number; defKey: string; def: ProjectileDef;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number;
  hitsLeft: number; hitTargets: { id: number; at: number }[]; damageMult: number }
// World gains: projectiles: Projectile[]; nextId: number
function spawnProjectiles(w: World, owner: Fighter, spec: SpawnSpec): void;
function updateProjectiles(w: World): void;   // move, gravity, ttl/out-of-bounds removal, wall blocking
```
- Spawn: at owner feet + forward-relative `spawn` offset; `vx = speed * facing`; `count` projectiles get `vz` from `-vzSpread..+vzSpread` evenly (count 1 → 0) and z offsets from `zSpread` likewise.
- Hits: in `combat.ts`, projectiles collide like crates (box `w×h` centred on x, from y up, `Z_HIT_RANGE`) with opposing fighters; `pierce` decrements per distinct target; `rehit` lets a stationary area hit the same target again after `rehit` ticks; projectile is removed when `hitsLeft === 0`. Knockback x direction = sign(vx), or away from the area centre for stationary.
- Walls: a projectile with `blocksProjectiles` deletes any *enemy* projectile overlapping it (before hit resolution), and is not itself damaged.
- Removal: ttl reached, out of bounds (Review Focus 1), or `hitsLeft` 0. Gravity projectiles land (y ≤ 0) → removed.

- [ ] **Step 1: Failing tests:** `D>A gale-shot-like fixture spawns one projectile moving forward at speed`, `projectile hits enemy for its damage and vanishes`, `pierce 3 hits three enemies then vanishes`, `stationary area rehits every 15 ticks`, `gravity projectile arcs and is removed on landing`, `wall deletes enemy projectile, not own team's`, `projectiles removed at ttl and off-stage (no leak after 1800 ticks of spam)`, `3-fighter projectile trade identical when fighter array reversed`, `fan of 3 has vz -2/0/2`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): projectiles core`

### Task 4: Advanced projectiles (homing, delayed target, charge) + requires

**Files:** Modify `shared/src/projectiles.ts`, `fighter.ts`, `shared/test/projectiles.test.ts`

**Interfaces:** uses `ProjectileDef.homing / target / delay / fallFrom / chargeScale`, `MoveFrame.charge`, `MoveFrame.requires`.
- Homing: each tick steer `vx`, `vz` toward the nearest enemy (lowest id on ties) by at most `homing` px/tick, keeping |v| ≤ speed.
- Target + delay: spawn a marker at the nearest enemy's x/z (no hitbox) for `delay` ticks; then it becomes active at `y = fallFrom` with `vy` from `def.vy` (negative), hits on the way down, removed on landing.
- Charge: a frame with `charge` holds while Attack stays held (up to `maxTicks`), counting `chargeTicks`; on release (or max) the move continues; the next spawned projectile scales damage and speed linearly by `chargeTicks / maxTicks` via `chargeScale`. Stun cancels the charge.
- Requires: when a command maps to a move whose first frame has `requires: 'target'`, the command fails (no MP, no move) if no enemy exists; `'turret'` is checked in Task 6.

- [ ] **Step 1: Failing tests:** `homing orb curves toward an enemy offset in z`, `starfall marker waits 30 ticks then falls and hits`, `starfall with no enemy costs no mp`, `charged shot: tap gives 30 dmg, full 30-tick hold gives 90`, `release mid-charge scales linearly (15 ticks → 60)`, `stun during charge cancels it`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Commit** `feat(shared): homing, delayed and charged projectiles`

### Task 5: Move effects (multi-hit, teleport, self/ally status, counter) + history

**Files:** Create `shared/src/effects.ts`, `shared/test/effects.test.ts`. Modify `fighter.ts`, `combat.ts`, `world.ts`.

**Interfaces:**
```ts
interface HistoryEntry { x: number; y: number; z: number; facing: 1 | -1; state: StateId; moveId: string | null; frameIndex: number }
// Fighter.history: last 90 entries, newest last, recorded at the end of each step
function applyFrameEffects(w: World, f: Fighter): void;   // called on a frame's first tick: spawn, teleport, statuses, helper hooks
```
- Multi-hit: a hitbox with `rehit` may hit the same target again once `rehit` ticks have passed since that target's last hit in this move (store `{id, at}` in `hitTargets`).
- Teleport: `forward` = `dist` px along facing; `behindTarget` = nearest enemy x − 40·(their facing), face them; `history` = own position `ticksAgo` ticks ago (oldest available if shorter). Clamp to stage. Emit `teleport` event. Frames that teleport should also set `invuln` in data (6 ticks).
- selfStatus: apply to self. allyStatus: apply to the nearest teammate within `range` (excluding self), else to self.
- Counter: while a frame with `counter` is current, the first non-defended hit on this fighter is nullified (no damage, no knockback, no hit-stop for the counter-user) and the fighter immediately `startMove(counter.move)`; the attacker gets hit-stop 6.

- [ ] **Step 1: Failing tests:** `multi-hit dash hits the same target 3 times at rehit 4`, `blink moves 160 forward and clamps at the wall`, `shade step lands behind the target and faces it, clamped when the target is at x=0`, `skip returns to the position 60 ticks ago`, `ward shields the nearest ally in range, else self`, `smoke veil makes self invisible for 90 ticks`, `riposte nullifies a hit and starts riposteStrike`, `riposte does not trigger on a defended hit`, `history keeps 90 entries`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Commit** `feat(shared): multi-hit, teleports, buffs, counters, history`

### Task 6: Helpers (turret, afterimage)

**Files:** Create `shared/src/helpers.ts`, `shared/test/helpers.test.ts`. Modify `world.ts`, `effects.ts`, `combat.ts`.

**Interfaces:**
```ts
type Helper =
  | { id: number; kind: 'turret'; ownerId: number; team: number; x: number; z: number; age: number; ttl: number; fireEvery: number; overclockLeft: number }
  | { id: number; kind: 'afterimage'; ownerId: number; team: number; age: number; ttl: number; tape: HistoryEntry[]; damageMult: number; hitTargets: { id: number; at: number }[] };
// World gains: helpers: Helper[]
function updateHelpers(w: World): void;
```
- Turret: spawned 50 px in front of the owner; max 1 per owner (new one replaces old); fires the owner's `turret.projectile` toward the nearest enemy's side (facing by sign of dx) every `fireEvery` ticks (`fireEvery / 2` while `overclockLeft > 0`); removed at `ttl`. Not hittable in v1. `requires: 'turret'` fails Overclock/Recall when the owner has none. Recall removes it and refunds `refundMp` (MP capped at MP_MAX).
- Afterimage: on cast, copies the owner's `history` (up to `afterimage.ticks` entries) as its tape; each tick it plays the next entry; if that entry is in a move frame with a hitbox, it hits opposing fighters at `damageMult` × damage (through the `combat.ts` pipeline, `sourceKind 'afterimage'`, attacker id = owner). Removed when the tape ends.

- [ ] **Step 1: Failing tests:** `turret fires every 20 ticks toward the nearest enemy`, `overclock halves the interval for 120 ticks`, `overclock and recall with no turret cost no mp`, `recall removes turret and refunds 40`, `second deploy replaces the first`, `afterimage replays an attack1 and hits for 50%`, `afterimage ends after its tape`, `600-tick determinism with turret + afterimage + projectiles`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Commit** `feat(shared): turret and afterimage helpers`

### Task 7: Fighters A (Kael, Brakka, Morrow, Vesh, Tide)

**Files:** Modify `data/characters/kael.json`, `brakka.json`. Create `morrow.json`, `vesh.json`, `tide.json`. Create `shared/test/kits.test.ts`.

- Values: `docs/ROSTER.md` §1-3 verbatim. Kael's `dashPalm` is replaced by Gale Shot on D>A; Brakka's `shoulderCharge` is removed (not in the spec). Basic attacks per §1 note. Weapons per §1. Poses from Task 1 (`cast` for spells, `lunge` for dashes, etc.).
- `kits.test.ts`: one table-driven test per special: build a world with the real JSON plus a dummy, perform the command, and assert (a) MP spent equals spec, (b) the primary effect (damage dealt / status applied / teleport distance / shield amount), computing expectations from the JSON.

- [ ] **Step 1: Write `kits.test.ts` rows for these 5 fighters (15 specials).** Run: FAIL.
- [ ] **Step 2: Author the JSON.** Run: PASS. Also `npm run build`, `npm run smoke` (smoke still uses Kael vs Brakka).
- [ ] **Step 3: Commit** `feat(data): kael, brakka, morrow, vesh, tide kits`

### Task 8: Fighters B (Pyra, Sable, Wren, Rook, Echo)

Same shape as Task 7 for the other 5 fighters (15 specials), files `pyra.json`, `sable.json`, `wren.json`, `rook.json`, `echo.json`, rows added to `kits.test.ts`. Commit `feat(data): pyra, sable, wren, rook, echo kits`.

### Task 9: Client rendering for specials

**Files:** Create `client/src/render/ProjectileView.ts`, `client/src/render/HelperView.ts`. Modify `client/src/render/RigView.ts`, `client/src/scenes/VersusScene.ts`.

- Projectiles: element-coloured shapes by `def.element` (wind = pale swirl circle, earth = brown rock, arcane = violet orb with trail, water = blue droplet, fire = orange ball, steel/forest = arrow line, clockwork = yellow bolt, glitch = magenta square, Ice Wall = translucent blue slab, Frost Pool = flat blue ellipse, Starfall marker = pulsing ring then falling violet rock). Shadow at y 0. Keyed by projectile id; destroyed when the id disappears.
- Helpers: turret = small grey-brown box on legs with a barrel facing its target; afterimage = the owner's rig drawn at alpha 0.4 in the accent colour using tape entries.
- Weapons: `RigView` draws `def.weapon` attached to `armFrontLower` (blade/staff/wrench: rect along the forearm end; bow: arc held perpendicular), respecting facing and scale.
- Status visuals per `docs/ROSTER.md` §2 (tint, bubble, particles, alpha 0.12 for invisible).
- Verify with a scratch Playwright script using `__bf` that casts one special per element and screenshots (not committed); Read them.

- [ ] **Step 1:** implement; **Step 2:** `npm run build`, `npm run smoke`, screenshot check; **Step 3: Commit** `feat(client): render projectiles, helpers, weapons, statuses`

### Task 10: Hit feel (client effects)

**Files:** Create `client/src/fx.ts`, `client/test/fx.test.ts`. Modify `VersusScene.ts`.

- From `hit` events: target white flash 2 frames; 6-10 particles in the attacker's accent colour at the hit position (projected); camera shake (4 px, 150 ms) when `knockdown`. From `status` events: element particles. From `teleport`: a puff at the old and new spots.
- Keep `fx.ts` decisions pure and testable (event → list of effect descriptors); Phaser drawing stays in the scene. Particle counts must not depend on sim RNG.

- [ ] **Step 1: Failing tests** for the pure mapping (`knockdown hit yields shake`, `defended hit yields no flash`, `status burn yields ember particles`). **Step 2:** implement; **Step 3:** test, build, smoke; **Step 4: Commit** `feat(client): hit flash, shake, particles`

### Task 11: Character select

**Files:** Create `client/src/scenes/SelectScene.ts`, `client/src/roster.ts`. Modify `main.ts`, `VersusScene.ts`, `hud.ts`, `tools/smoke.mjs`.

- `roster.ts` loads and validates all 10 JSON files (and the rig) once; exports `ROSTER: CharacterDef[]` in `docs/ROSTER.md` table order.
- Select screen: 5×2 grid of portraits (the fighter's rig in `idle`, tinted), name and archetype; P1 cursor with WASD + J to lock, P2 with arrows + Comma; K / Period to unlock; a "?" tile picks randomly (client RNG fine here). When both lock, start Versus with those picks. Same fighter for both players is allowed (P2 gets the accent and tint swapped).
- After KO, Enter rematches; Escape returns to select.
- `?test=1` URL params `p1=<id>&p2=<id>` skip select (smoke uses `p1=kael&p2=brakka`).

- [ ] **Step 1:** update smoke to the new URL (FAIL until implemented). **Step 2:** implement. **Step 3:** `npm test`, `npm run build`, `npm run smoke`: PASS. **Step 4: Commit** `feat(client): character select for 10 fighters`

### Task 12: Scripted playthrough of all 30 specials

**Files:** Create `docs/playtests/phase-1-5.md`, `docs/playtests/img/p15-*.png` (≤ 6 images, each < 150 KB).

- Scratch Playwright script drives each fighter (via `?test=1&p1=..&p2=..`) through all 3 specials plus one basic combo; records hp/mp/status deltas from `__bf.world`; screenshots representative moments. Notes: per-special pass/fail, bugs, feel and balance observations, tuning suggestions; line "Automated pass only; human playtest pending."
- Any sim bug found: fix in `shared/` with a test.

- [ ] **Step 1:** run the playthrough; **Step 2:** write notes, add images; **Step 3:** `npm test`, `npm run build`, `npm run smoke`; **Step 4: Commit** `docs: phase 1.5 automated playthrough`

## Exit criteria
- All tests, build and smoke pass.
- Every special in `docs/ROSTER.md` §3 has a passing `kits.test.ts` row and a playthrough line.
- You (and a friend) play a few matches across the roster and record notes before Phase 2.
