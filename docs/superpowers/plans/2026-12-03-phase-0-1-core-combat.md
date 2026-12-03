# Phase 0 + 1: Foundations and Local Core Combat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two players on one keyboard (or gamepads) can have a fun 2.5D fight between Kael and Brakka on one stage, built on a deterministic shared sim that Phase 2 can run on a server. Plus a netcode spike that proves Colyseus can carry 8 clients.

**Architecture:** npm workspaces monorepo. `shared/` holds a pure, deterministic TypeScript sim (no Phaser, no DOM, no `Math.random`) stepped at 30 Hz. `client/` is a Phaser 4 app that feeds inputs into the sim and draws its state. Characters are data: a shared humanoid cutout rig (limb parts + named poses) plus per-character JSON frame data (moves, hitboxes, commands, stats). Art is placeholder shapes tinted per character theme until Kenney CC0 sprites are dropped in.

**Tech Stack:** Node 22, TypeScript 7 (strict), Vite 8, Vitest 5, Phaser 4.2.x, Colyseus 0.18.x + `@colyseus/sdk` 0.18.x (spike only), Playwright (smoke test).

**Spec:** `docs/PLAN.md` (sections 2, 3, 4 phases 0 and 1, 7 decisions log)

## Global Constraints

- All code TypeScript with `"strict": true`. Node 22.
- `shared/src/**` must not import Phaser, DOM APIs, `Math.random`, `Date`, or `performance`. Randomness only via the seeded RNG (Task 6).
- Sim tick rate `TICK_HZ = 30`. Units: pixels and ticks. `x` = horizontal, `z` = depth (0 = back, `stage.depth` = front), `y` = height above ground (≥ 0, up is positive).
- Screen projection: `screenX = x - cameraX`, `screenY = stage.horizonY + z - y`.
- Every asset under `assets/` is CC0 or self-made and listed in `assets/LICENSES.md`. No Little Fighter names, sprites, sounds, music or data files.
- Character, rig and stage data live in `data/` as JSON and must pass the validator (Task 2) in a Vitest test.
- Commits end with the session's attribution lines (see `CLAUDE.md`).

## Review Focus

1. **Tab hidden then refocused** (huge frame delta): the game must not freeze or fast-forward; the stepper runs at most 5 catch-up steps and drops the rest. Test: Task 6.
2. **Window loses focus with keys held:** players must not keep walking; all held keys clear on `blur`. Test: Task 10.
3. **Both players hit each other on the same tick:** both take damage (a trade), result must not depend on fighter order. Test: Task 8.
4. **Knockback or a thrown crate at the stage edge:** fighters and items stay inside `0..stage.width` and `0..stage.depth`. Tests: Tasks 7 and 9.
5. **Both fighters KO on the same tick:** shows "DRAW", not a winner. Tests: Tasks 8 and 10.

---

## File Structure

```
package.json                 workspaces: shared, client, server; scripts test/build/dev/smoke
tsconfig.base.json           strict, ES2022, moduleResolution bundler
CLAUDE.md                    conventions for any model working in the repo
assets/LICENSES.md           asset licence log
data/rigs/humanoid.json      shared cutout rig: parts + named poses
data/characters/kael.json    Kael frame data
data/characters/brakka.json  Brakka frame data
data/stages/training-yard.json
shared/src/constants.ts      tick rate, physics constants
shared/src/schema.ts         data types + validateRig / validateCharacter / validateStage
shared/src/rig.ts            pose interpolation + forward kinematics
shared/src/rng.ts            seeded RNG
shared/src/loop.ts           FixedStepper
shared/src/input.ts          Button bits, InputBuffer, command detection
shared/src/world.ts          World/Fighter/Item types, createWorld, addFighter, step
shared/src/fighter.ts        per-fighter state machine (locomotion, moves, specials, MP)
shared/src/combat.ts         hit detection + damage/knockback/defend/fall resolution
shared/src/items.ts          crate pickup, throw, flight, landing
shared/src/index.ts          barrel export
shared/test/*.test.ts        Vitest suites, fixtures.ts for inline test characters
client/index.html, client/src/main.ts       Phaser boot
client/src/scenes/RigViewerScene.ts         Phase 0 rig test page (?scene=rig)
client/src/scenes/VersusScene.ts            local 2-player match
client/src/render/RigView.ts                draws a solved rig (shapes or sprites)
client/src/input/mapping.ts                 pure key/gamepad → InputFrame mapping
client/src/input/devices.ts                 Phaser keyboard/gamepad wiring, blur reset
client/src/hud.ts                           HP/MP bars, KO banner
client/test/mapping.test.ts
spikes/netcode/server.ts, bots.ts, index.html   Phase 0 spike (not imported by game code)
tools/smoke.mjs              Playwright smoke test of the versus scene
```

---

## Phase 0: Foundations

### Task 1: Workspace scaffold + CLAUDE.md

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`, `CLAUDE.md`, `assets/LICENSES.md`
- Create: `shared/package.json`, `shared/tsconfig.json`, `shared/src/index.ts`, `shared/src/constants.ts`, `shared/test/constants.test.ts`
- Create: `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.ts`

**Interfaces:**
- Produces: package names `@bf/shared`, `@bf/client`; root scripts `npm test` (vitest run across workspaces), `npm run build`, `npm run dev` (client Vite dev server on port 5173).
- Produces `shared/src/constants.ts`:
  `TICK_HZ = 30`, `TICK_MS = 1000 / 30`, `SNAPSHOT_HZ = 20`, `MAX_CATCHUP_STEPS = 5`, `GRAVITY = 1.2`, `Z_HIT_RANGE = 14`, `DOUBLE_TAP_TICKS = 8`, `COMMAND_WINDOW_TICKS = 12`, `FALL_KNOCKDOWN = 60`, `FALL_DECAY_PER_TICK = 1`, `LYING_TICKS = 30`, `DEFEND_DAMAGE_MULT = 0.1`, `DEFEND_KNOCKBACK_MULT = 0.3`, `MP_MAX = 300`, `MP_REGEN_PER_TICK = 0.5`.

- [ ] **Step 1: Write the failing test** `shared/test/constants.test.ts`

```ts
import { TICK_HZ, TICK_MS, MAX_CATCHUP_STEPS } from '../src/constants';
test('tick constants', () => {
  expect(TICK_HZ).toBe(30);
  expect(TICK_MS).toBeCloseTo(33.333, 2);
  expect(MAX_CATCHUP_STEPS).toBe(5);
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL (module not found).
- [ ] **Step 3: Create the scaffold and constants.** `client/src/main.ts` boots a 960×540 Phaser game with a scene that draws the text "Big Fighter". `CLAUDE.md` states: the Global Constraints above, the file structure, "run `npm test` before every commit", the commit attribution lines, and "do not add dependencies to `shared/`". `assets/LICENSES.md` is a table header: `| File/folder | Source URL | Licence |`.
- [ ] **Step 4: Run `npm test` and `npm run build`.** Expected: test PASS, build exits 0.
- [ ] **Step 5: Commit** `chore: scaffold workspaces, constants, CLAUDE.md`

### Task 2: Data schema + validators

**Files:**
- Create: `shared/src/schema.ts`, `shared/test/schema.test.ts`

**Interfaces:**
- Produces (all exported from `@bf/shared`):
```ts
type Vec2 = [number, number];
interface RigPart { name: string; parent: string | null; offset: Vec2; pivot: Vec2;
  length: number; width: number; shape: 'rect' | 'circle'; sprite?: string; layer: number }
type Pose = Record<string, number>;               // part name -> angle in degrees
interface RigDef { id: string; parts: RigPart[]; poses: Record<string, Pose> }
interface Hitbox { x: number; y: number; w: number; h: number;  // forward-relative, from feet
  damage: number; knockback: Vec2; hitstun: number; fall: number }
interface MoveFrame { ticks: number; pose: string; hitbox?: Hitbox; vx?: number; vy?: number; invuln?: boolean }
interface MoveDef { frames: MoveFrame[]; loop?: boolean; next?: string; chain?: string; mpCost?: number }
type CommandId = 'D>A' | 'DvA' | 'D^A' | 'D>J' | 'DvJ' | 'D^J';
interface CharacterDef { id: string; name: string; rig: string; rigScale: number;
  theme: { element: string; tint: number; accent: number };
  stats: { hp: number; walkX: number; walkZ: number; runX: number; jumpVy: number; weight: number;
           hurtbox: { w: number; h: number } };
  moves: Record<string, MoveDef>; commands: Partial<Record<CommandId, string>> }
interface StageDef { id: string; name: string; width: number; depth: number; horizonY: number;
  colors: { sky: number; ground: number }; spawns: { x: number; z: number }[];
  crates: { x: number; z: number }[] }
type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };
const REQUIRED_MOVES: readonly string[];  // idle walk run jump attack1 attack2 attack3 runAttack
                                          // jumpAttack defend hurt fall lying getUp pick throw
function validateRig(json: unknown): Result<RigDef>;
function validateCharacter(json: unknown, rig: RigDef): Result<CharacterDef>;
function validateStage(json: unknown): Result<StageDef>;
```
- Validation rules: every part's `parent` names an earlier part or is null (exactly one root); every pose key names a part; every `MoveFrame.pose` exists in `rig.poses`; `ticks` is an integer ≥ 1; every `next`, `chain` and `commands` value names a move; all `REQUIRED_MOVES` present; stage has ≥ 2 spawns. Errors are human-readable strings naming the path, e.g. `moves.attack1.frames[2].pose: unknown pose "jab"`. Hand-written, no new dependency.

- [ ] **Step 1: Write failing tests** in `shared/test/schema.test.ts`: `accepts a minimal valid rig`, `rejects a part whose parent is unknown`, `rejects a move frame with an unknown pose` (asserts error string contains `unknown pose "jab"`), `rejects a character missing a required move` (asserts error contains `missing move "throw"`), `rejects a command pointing at an unknown move`, `rejects ticks of 0`, `rejects a stage with one spawn`.
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement the types and validators** in `shared/src/schema.ts`; export from `index.ts`.
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): data schema and validators`

### Task 3: Rig math + humanoid rig data

**Files:**
- Create: `shared/src/rig.ts`, `shared/test/rig.test.ts`, `data/rigs/humanoid.json`, `shared/test/data.test.ts`

**Interfaces:**
- Consumes: `RigDef`, `Pose`, `validateRig` (Task 2).
- Produces:
```ts
interface PartTransform { name: string; x: number; y: number; angle: number; layer: number } // feet-relative, y up, degrees
function lerpPose(a: Pose, b: Pose, t: number): Pose;          // missing keys treated as 0
function solveRig(rig: RigDef, pose: Pose, facing: 1 | -1, scale: number): PartTransform[]; // sorted by layer
```
- `solveRig`: walk parts in order; a part's world angle = parent world angle + pose angle; its origin = parent origin + parent-rotated `offset`; mirror x and negate angles when `facing === -1`; multiply positions and lengths by `scale`.
- `humanoid.json` parts: `torso` (root), `head`, `armBackUpper`, `armBackLower`, `legBackUpper`, `legBackLower`, `legFrontUpper`, `legFrontLower`, `armFrontUpper`, `armFrontLower`. Standing height about 90 px at scale 1. Back limbs `layer` lower than torso, front limbs higher. Poses (named to match move frames): `idle`, `walk1`, `walk2`, `run1`, `run2`, `jump`, `punchWind`, `punchHit`, `kickHit`, `uppercutHit`, `defend`, `hurt`, `fallBack`, `lying`, `crouch`, `holdOverhead`, `throwRelease`, `dash`, `slam`, `spin`.

- [ ] **Step 1: Write failing tests** in `shared/test/rig.test.ts`:

```ts
test('lerpPose halfway', () => {
  expect(lerpPose({ a: 0, b: 90 }, { a: 90, b: 90 }, 0.5)).toEqual({ a: 45, b: 90 });
});
test('child follows rotated parent', () => {
  // root at (0,0); child offset [10,0]; root rotated 90deg -> child origin at (0,10)
  const t = solveRig(twoPartRig, { root: 90, child: 0 }, 1, 1);
  const child = t.find(p => p.name === 'child')!;
  expect(child.x).toBeCloseTo(0); expect(child.y).toBeCloseTo(10); expect(child.angle).toBe(90);
});
test('facing -1 mirrors x and angle', () => {
  const r = solveRig(twoPartRig, { root: 30, child: 0 }, 1, 1);
  const l = solveRig(twoPartRig, { root: 30, child: 0 }, -1, 1);
  expect(l[1].x).toBeCloseTo(-r[1].x); expect(l[1].angle).toBeCloseTo(-r[1].angle);
});
test('scale multiplies positions', () => { /* scale 2 doubles child.x */ });
```
  And in `shared/test/data.test.ts`: `humanoid rig passes validateRig` (loads the JSON with `fs.readFileSync`).
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement `rig.ts` and author `humanoid.json`.**
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): cutout rig solver and humanoid rig`

### Task 4: Rig viewer page (Phase 0 rig test)

**Files:**
- Create: `client/src/render/RigView.ts`, `client/src/scenes/RigViewerScene.ts`
- Modify: `client/src/main.ts` (select scene from `?scene=rig`)

**Interfaces:**
- Consumes: `solveRig`, `lerpPose`, `RigDef` (Task 3).
- Produces: `class RigView { constructor(scene: Phaser.Scene, rig: RigDef, tint: number, scale: number); draw(pose: Pose, facing: 1 | -1, screenX: number, screenY: number, depth: number): void; destroy(): void }`. Each part drawn as a rounded rect (or circle for `shape: 'circle'`) of `length × width`, filled with `tint`, darker outline. If `part.sprite` is set and that texture is loaded, draw an Image instead, rotated about `pivot`.
- The viewer scene shows the rig centred, cycles `idle → punchWind → punchHit → idle` using `lerpPose` over 8 ticks per transition, and has on-screen buttons (or number keys 1 to 9) to show each pose statically, plus `F` to flip facing.

- [ ] **Step 1: Run `npm run dev` and open `http://localhost:5173/?scene=rig`.** Expected before implementing: blank "Big Fighter" scene only.
- [ ] **Step 2: Implement `RigView` and `RigViewerScene`.**
- [ ] **Step 3: Screenshot check:** a Playwright one-off (scratch script, not committed) loads `?scene=rig`, waits 1 s, screenshots. Expected: a recognisable humanoid figure; zero console errors. Repeat with `F` pressed: figure mirrored.
- [ ] **Step 4: Run `npm test && npm run build`.** Expected: PASS, exit 0.
- [ ] **Step 5: Commit** `feat(client): rig viewer for cutout animation test`

### Task 5: Netcode spike (Colyseus, 8 clients)

**Files:**
- Create: `server/package.json` (`@bf/server`, deps `colyseus@0.18`, `@colyseus/schema`, dev `tsx`), `spikes/netcode/server.ts`, `spikes/netcode/bots.ts`, `spikes/netcode/index.html`, `spikes/netcode/README.md`

**Interfaces:**
- Produces: script `npm run spike:server -w server` (listens on port 2567, room name `spike`) and `npm run spike:bots -w server -- --clients 8 --seconds 20`.
- Room behaviour: state `MapSchema<Box>` with `Box { x: number; y: number }`; message `input` carries a bitmask using the same bits as Task 6 (`Up=1, Down=2, Left=4, Right=8`); `setSimulationInterval` at `1000 / 30`, moving each box 4 px per tick per held direction; `patchRate = 1000 / 20`; max 8 clients.
- `bots.ts`: connects N clients with `@colyseus/sdk`, each sends a random direction bitmask every 100 ms, records the wall-clock gap between consecutive state patches per client, and prints `clients=8 p50=..ms p95=..ms max=..ms`.
- `index.html`: a plain canvas page (loads the SDK from the `server` package via Vite or a bundled script) that draws all boxes, arrow keys move yours. For eyeballing jitter only.

- [ ] **Step 1: Run the bots script before the server exists.** Expected: connection error, non-zero exit.
- [ ] **Step 2: Implement server, bots and page.**
- [ ] **Step 3: Run server, then bots with 8 clients for 20 s.** Expected: all 8 join; `p95 <= 75ms`, `max <= 150ms` on localhost.
- [ ] **Step 4: Open two browser tabs on `index.html`; move boxes.** Expected: both tabs see both boxes move smoothly. Record the bots output and a one-paragraph finding in `spikes/netcode/README.md` (including any Colyseus 0.18 API surprises for Phase 2).
- [ ] **Step 5: Commit** `spike(netcode): colyseus 8-client tick/patch spike`

---

## Phase 1: Local core combat

### Task 6: RNG, fixed stepper, input buffer

**Files:**
- Create: `shared/src/rng.ts`, `shared/src/loop.ts`, `shared/src/input.ts`, `shared/test/loop.test.ts`, `shared/test/input.test.ts`

**Interfaces:**
- Produces:
```ts
interface Rng { next(): number; state(): number }       // next() in [0,1)
function createRng(seed: number): Rng;                  // mulberry32
class FixedStepper { constructor(stepMs: number, maxSteps: number);
  advance(dtMs: number, step: () => void): number }     // returns steps run; drops leftover beyond maxSteps
const Button = { Up: 1, Down: 2, Left: 4, Right: 8, Attack: 16, Jump: 32, Defend: 64 } as const;
type InputFrame = number;
class InputBuffer { push(frame: InputFrame): void;      // call once per tick
  held(b: number): boolean; pressed(b: number): boolean; // pressed = down this tick, up last tick
  doubleTapped(dir: typeof Button.Left | typeof Button.Right): boolean;
  matchCommand(facing: 1 | -1): CommandId | null;        // consumes the match
  clear(): void }
```
- Command rule: a `Defend` press, then a direction press (`>` = forward given `facing`, `v` = Down, `^` = Up), then an `Attack` (`A`) or `Jump` (`J`) press, in that order, all within `COMMAND_WINDOW_TICKS` (12). Once matched, those presses are consumed.
- Double-tap: press, release, press of the same horizontal direction within `DOUBLE_TAP_TICKS` (8).

- [ ] **Step 1: Write failing tests:**

```ts
test('same seed, same sequence', () => {
  const a = createRng(42), b = createRng(42);
  expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
});
test('stepper runs whole steps and carries remainder', () => {
  const s = new FixedStepper(1000 / 30, 5); let n = 0;
  expect(s.advance(50, () => n++)).toBe(1);   // 50ms -> 1 step, 16.67 carried
  expect(s.advance(20, () => n++)).toBe(1);   // 36.67 -> 1 step
});
test('stepper caps catch-up after tab was hidden', () => {
  const s = new FixedStepper(1000 / 30, 5); let n = 0;
  expect(s.advance(10_000, () => n++)).toBe(5);
  expect(s.advance(0, () => n++)).toBe(0);    // leftover dropped, no burst next frame
});
test('pressed is edge-triggered', () => { /* push Attack, Attack -> pressed true then false */ });
test('D>A matches facing right with Defend, Right, Attack within 12 ticks', () => {});
test('D>A matches facing left with Defend, Left, Attack', () => {});
test('command fails when spread over 13 ticks', () => {});
test('command is consumed after a match', () => {});
test('double tap right within 8 ticks', () => {});
test('double tap fails at 9 ticks', () => {});
```
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement `rng.ts`, `loop.ts`, `input.ts`.** `InputBuffer` keeps the last `COMMAND_WINDOW_TICKS + 1` frames in a ring.
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): rng, fixed stepper, input buffer and commands`

### Task 7: World, physics and locomotion state machine

**Files:**
- Create: `shared/src/world.ts`, `shared/src/fighter.ts`, `shared/test/fixtures.ts`, `shared/test/locomotion.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 6. Fighters start facing the centre of the stage.
- Produces:
```ts
type StateId = 'idle' | 'walk' | 'run' | 'jump' | 'move' | 'defend' | 'hurt' | 'fall' | 'lying' | 'getUp' | 'ko';
interface Fighter { id: number; def: CharacterDef; team: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: 1 | -1;
  hp: number; mp: number; fall: number; state: StateId; stateTick: number;
  moveId: string | null; frameIndex: number; frameTick: number; chainQueued: boolean;
  hitTargets: number[]; heldItemId: number | null; input: InputBuffer }
interface Item { id: number; kind: 'crate'; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  heldBy: number | null; thrownBy: number | null }
type SimEvent = { type: 'hit'; attacker: number; target: number; damage: number; defended: boolean }
              | { type: 'ko'; id: number } | { type: 'draw' } | { type: 'win'; team: number };
interface World { tick: number; stage: StageDef; fighters: Fighter[]; items: Item[]; rng: Rng; events: SimEvent[]; over: boolean }
function createWorld(stage: StageDef, seed: number): World;       // spawns stage crates
function addFighter(w: World, def: CharacterDef, team: number, spawnIndex: number): Fighter;
function step(w: World, inputs: Record<number, InputFrame>): void; // clears w.events first
```
- `fixtures.ts` exports `testStage(): StageDef` (width 1600, depth 220, horizonY 300, spawns at x 400 and 1200, z 110, no crates) and `testChar(overrides?): CharacterDef` with every required move as a 1-frame idle move except where a test overrides it.
- Locomotion rules (per tick, in `fighter.ts`):
  - idle/walk: Left/Right move `stats.walkX`, Up/Down move `stats.walkZ`, facing follows horizontal input. Double-tap forward → `run` at `stats.runX`; run ends on opposite direction or Defend.
  - Jump press on ground → `jump`, `vy = stats.jumpVy`, keeps current `vx` (dash jump when running). `GRAVITY` subtracts from `vy` each tick; landing (`y <= 0`) sets `y = 0` and returns to idle.
  - Defend held on ground → `defend` (no movement).
  - Clamp `x` to `[0, stage.width]`, `z` to `[0, stage.depth]` after every move, including knockback.
  - MP regenerates `MP_REGEN_PER_TICK` up to `MP_MAX`.

- [ ] **Step 1: Write failing tests** in `locomotion.test.ts`: `walk right moves walkX per tick`, `walk up reduces z by walkZ`, `double-tap right enters run`, `jump arcs and lands back on y=0 within expected ticks` (compute expected landing tick from `jumpVy` and `GRAVITY` in the test, not by hand), `dash jump keeps run vx`, `defend blocks movement`, `cannot walk past stage edge x` (start at x=2, hold Left 10 ticks → x = 0), `cannot walk past depth z`, `mp regenerates and caps at 300`, `same seed and inputs give identical world after 300 ticks` (run two worlds, deep-equal positions).
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement `world.ts` and the locomotion part of `fighter.ts`.**
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): world, physics and locomotion`

### Task 8: Moves, combat, specials and KO

**Files:**
- Create: `shared/src/combat.ts`, `shared/test/combat.test.ts`
- Modify: `shared/src/fighter.ts`, `shared/src/world.ts`

**Interfaces:**
- Consumes: Task 7.
- Produces: `resolveHits(w: World): void` in `combat.ts`, called by `step` after all fighters have moved.
- Move rules (`fighter.ts`):
  - Attack press from idle/walk → `attack1`; from run → `runAttack`; in air → `jumpAttack`. Attack pressed during an attack sets `chainQueued`; when the move ends, go to its `chain` move if queued, else `next`, else idle.
  - Command (`matchCommand`) with a mapping in `def.commands` and `mp >= mpCost` → that move, subtract `mpCost`. Commands are checked before plain Attack/Jump.
  - Frames advance by `ticks`; `vx` on a frame is applied forward-relative on that frame's first tick; `vy` likewise.
  - Entering a new move clears `hitTargets`.
- Combat rules (`combat.ts`):
  - Collect all hits first, then apply them, so results never depend on fighter order.
  - A hit lands when the attacker's active frame `hitbox` (mirrored by facing, offset from feet) overlaps the target's hurtbox (`stats.hurtbox`, centred on x, from y up) on x and y, **and** `|attacker.z - target.z| <= Z_HIT_RANGE`, target is not on the same team, not `invuln`, not `lying`/`ko`, and not already in `hitTargets`.
  - Defending and facing the attacker: damage × `DEFEND_DAMAGE_MULT` (rounded), knockback x × `DEFEND_KNOCKBACK_MULT`, no hitstun, no fall.
  - Otherwise: `hp -= damage`; `fall += hitbox.fall`; knockback `(knockback[0] * attackerFacing, knockback[1]) / stats.weight`; if `fall >= FALL_KNOCKDOWN` or target airborne → `fall` state (launched, lands into `lying` for `LYING_TICKS`, invulnerable, then `getUp`); else `hurt` for `hitstun` ticks. `fall` decays by `FALL_DECAY_PER_TICK` each tick, minimum 0.
  - `hp <= 0` → `ko` (stays down). Emit `ko`. When only one team has non-KO fighters → `win` event, `w.over = true`. When all fighters are KO on the same tick → `draw`, `w.over = true`.

- [ ] **Step 1: Write failing tests** in `combat.test.ts` using fixture characters with a 3-frame `attack1` (hitbox on frame 2: `x 20, y 40, w 40, h 30, damage 30, knockback [3,0], hitstun 10, fall 20`):
  `attack1 hits target in range and lowers hp by 30`, `no hit when z differs by 15`, `same move hits a target only once`, `defending target facing attacker takes 3 damage and no hitstun`, `defending with back turned takes full damage`, `three hits accumulate fall to 60 and cause knockdown`, `lying fighter is invulnerable for 30 ticks then gets up`, `attack chain goes attack1 -> attack2 when Attack pressed during attack1`, `command D>A runs the mapped special and costs mp`, `command with insufficient mp does nothing special`, `both fighters hit each other on the same tick: both lose hp` (and the result is identical with fighter array order reversed), `knockback at x=1595 clamps to 1600`, `ko emits win for the other team`, `both ko on the same tick emits draw`.
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): moves, hit detection, defend, knockdown, specials, ko`

### Task 9: Crates (pick up and throw)

**Files:**
- Create: `shared/src/items.ts`, `shared/test/items.test.ts`
- Modify: `shared/src/fighter.ts`, `shared/src/world.ts`

**Interfaces:**
- Consumes: Tasks 7, 8.
- Produces: `updateItems(w: World): void` called in `step` after fighters, before `resolveHits`.
- Rules: Attack press from idle/walk while `|dx| < 30`, `|dz| < Z_HIT_RANGE`, crate on ground and not held → `pick` move, crate `heldBy` = fighter (drawn above head; position follows fighter). Attack while holding → `throw` move; on its last frame the crate gets `vx = 14 * facing`, `vy = 6`, `thrownBy` = thrower. Thrown crate flies under `GRAVITY`; first opposing fighter whose hurtbox it overlaps (same x/y/z rules as Task 8) takes `damage 60, knockback [8, 7], fall 100` (always knockdown, defend applies). On hit or on landing: `vx = vy = 0`, `thrownBy = null`, pickable again. Crates clamp to stage bounds like fighters. Getting hit while holding drops the crate at the fighter's feet.

- [ ] **Step 1: Write failing tests:** `attack near a crate picks it up`, `attack away from crates does a normal attack1`, `throw launches crate forward`, `thrown crate hits opponent for 60 and knocks down`, `thrown crate cannot hit the thrower`, `crate thrown at the wall stops at x = stage.width`, `crate lands and can be picked up again`, `holder hit drops the crate`.
- [ ] **Step 2: Run `npm test -w shared`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test -w shared`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): throwable crates`

### Task 10: Kael, Brakka, stage data and input mapping

**Files:**
- Create: `data/characters/kael.json`, `data/characters/brakka.json`, `data/stages/training-yard.json`, `shared/test/roster.test.ts`
- Create: `client/src/input/mapping.ts`, `client/test/mapping.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3, 6, 8, 9.
- Character values (from `docs/PLAN.md` §2.2):
  - **Kael** (Wind, all-rounder): `rig: "humanoid"`, `rigScale: 1`, `theme { element: "wind", tint: 0x4fb3a5, accent: 0xe8f6f3 }`, `stats { hp: 500, walkX: 4, walkZ: 2.5, runX: 9, jumpVy: 13, weight: 1, hurtbox { w: 36, h: 88 } }`. Commands: `D>A` → `dashPalm` (mpCost 75, forward `vx 12`, hitbox damage 70, fall 60), `D^A` → `spinKick` (mpCost 100, `vy 10`, rising hitbox damage 60, knockback [4, 9], fall 60).
  - **Brakka** (Earth, grappler): `rigScale: 1.15`, `theme { element: "earth", tint: 0x8a6a3b, accent: 0xd9c08c }`, `stats { hp: 600, walkX: 3.4, walkZ: 2.2, runX: 7.5, jumpVy: 11.5, weight: 1.4, hurtbox { w: 44, h: 100 } }`. Commands: `DvA` → `groundSlam` (mpCost 100, hitbox `w 160` centred on him at ground level, damage 80, knockback [3, 9], fall 100), `D>A` → `shoulderCharge` (mpCost 75, `vx 10`, damage 65, fall 60).
  - Basic attacks for both: `attack1` damage 25, `attack2` 30, `attack3` 45 with fall 60 (combo ender knocks down). Brakka's basics do 1.2× damage (rounded) and their first (windup) frame lasts 2 ticks longer than Kael's. `jumpAttack` 40, `runAttack` 50 with fall 60.
  - Stage `training-yard`: width 1600, depth 220, horizonY 300, colors sky `0x87b7d9`, ground `0x6f8f4e`, spawns `(400,110)` and `(1200,110)`, crates at `(800,60)` and `(800,170)`.
- Produces in `client/src/input/mapping.ts`:
```ts
type KeyMap = Record<'up'|'down'|'left'|'right'|'attack'|'jump'|'defend', string>; // KeyboardEvent.code
const P1_KEYS: KeyMap;  // W S A D, J attack, K jump, L defend
const P2_KEYS: KeyMap;  // arrows, Comma attack, Period jump, Slash defend
function keysToFrame(down: ReadonlySet<string>, map: KeyMap): InputFrame;
function padToFrame(pad: { left: boolean; right: boolean; up: boolean; down: boolean;
  a: boolean; b: boolean; x: boolean; stickX: number; stickY: number }): InputFrame; // A=Jump, X=Attack, B=Defend, stick deadzone 0.4
```

- [ ] **Step 1: Write failing tests:** `roster.test.ts`: `kael, brakka and training-yard pass validation`, `kael D>A in a sim costs 75 mp and damages a dummy by 70`, `brakka DvA hits a dummy standing 70px behind him` (wide slam), `attack1-attack2-attack3 chain knocks down`. `mapping.test.ts`: `P1 W+J gives Up|Attack`, `empty set gives 0`, `stick x 0.3 is inside deadzone`, `stick x -0.6 gives Left`, `clearing the held-key set (as on window blur) gives 0`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Author the JSON and implement `mapping.ts`.** Each move's frames use poses from `humanoid.json`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: kael, brakka, training yard, input mapping`

### Task 11: Versus scene (playable local match) + smoke test

**Files:**
- Create: `client/src/scenes/VersusScene.ts`, `client/src/input/devices.ts`, `client/src/hud.ts`, `tools/smoke.mjs`
- Modify: `client/src/main.ts` (default scene = Versus), root `package.json` (script `smoke`)

**Interfaces:**
- Consumes: everything above. `RigView` (Task 4), `FixedStepper` (Task 6), `createWorld/addFighter/step` (Task 7), `keysToFrame/padToFrame` (Task 10).
- Produces: dev/test hook `window.__bf = { world: World; place(id: number, x: number, z: number): void }`, set only when `import.meta.env.DEV` or URL has `?test=1`.
- Scene behaviour:
  - Load rig, characters, stage JSON. P1 = Kael (team 0, spawn 0), P2 = Brakka (team 1, spawn 1). World seed fixed at `1`.
  - `update(dt)`: `FixedStepper(TICK_MS, MAX_CATCHUP_STEPS).advance(dt, …)`; each step reads both devices into an `InputFrame` and calls `step`.
  - `devices.ts`: tracks held `KeyboardEvent.code`s; clears them on `window` `blur` and `visibilitychange` to hidden. Gamepad 0 ORs into P1, gamepad 1 into P2.
  - Render: sky and ground rectangles from stage colours; fighters and crates drawn via `RigView` / a box at the screen projection from Global Constraints; display depth = `z` so nearer objects draw on top; a dark ellipse shadow at `y = 0` under each fighter and crate. Pose = current move frame's pose, `lerpPose` towards the next frame's pose by `frameTick / ticks`.
  - Camera: keeps both fighters in view, clamped to stage width.
  - HUD: P1 top-left and P2 top-right HP bar (theme tint) and MP bar (blue), name label. On `win`: banner "KAEL WINS" / "BRAKKA WINS"; on `draw`: "DRAW". Enter restarts with a fresh world.
- `tools/smoke.mjs`: builds nothing; starts `vite preview` (after `npm run build`) or uses a running dev server URL from `SMOKE_URL`, opens `?test=1` in Chromium via Playwright (`executablePath` from env `PW_CHROMIUM` if set), collects console errors, then: `place(1, 440, 110)` just in front of P1 (P1 at spawn x 400, facing right), hold `KeyJ` for 1 s, read `__bf.world`. Exits 0 only if P2 `hp < 600` and there were zero console errors; prints a one-line result.

- [ ] **Step 1: Write `tools/smoke.mjs` first and run `npm run build && npm run smoke`.** Expected: FAIL (no `__bf` hook / default scene is not Versus).
- [ ] **Step 2: Implement `devices.ts`, `hud.ts`, `VersusScene.ts`; wire `main.ts`.**
- [ ] **Step 3: Run `npm run build && npm run smoke`.** Expected: `smoke: PASS p2.hp=<value below 600> errors=0`.
- [ ] **Step 4: Manual play check (Phase 1 exit test):** `npm run dev`, two people (or one person, two hands) play 3 matches. Checklist: walk/run/jump/defend feel responsive; all 3 basic combo hits land; each special fires and drains MP; crates can be picked, thrown, and knock down; KO banner and Enter-restart work; alt-tab mid-match and back: no stuck movement, no fast-forward. Write findings (feel issues, tuning numbers to revisit) in `docs/playtests/phase-1.md`.
- [ ] **Step 5: Run `npm test`.** Expected: PASS. **Commit** `feat(client): local versus match with HUD and smoke test`

---

## Exit criteria (Phases 0 + 1)

- `npm test`, `npm run build`, `npm run smoke` all pass.
- Netcode spike numbers recorded in `spikes/netcode/README.md` (8 clients, p95 ≤ 75 ms).
- Rig viewer shows a recognisable, flippable humanoid.
- Playtest notes in `docs/playtests/phase-1.md` say the match is fun enough to put online. If not, tune constants before Phase 2.

## Notes for the executor

- **Kenney sprites:** `kenney.nl` is blocked by this cloud environment's network policy. Placeholder shapes are the default and the game must look acceptable without sprites. Dropping Kenney limb PNGs into `assets/characters/` and setting `sprite` on rig parts is a later, separate step (log each pack in `assets/LICENSES.md`).
- **Game design doc:** `docs/PLAN.md` plus the `data/` JSON files are the GDD for these phases; no separate GDD file.
- `server/` is created in Task 5 for the spike only; the real game server is Phase 2.
