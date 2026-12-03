# Phase 2: Netcode Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Up to 8 players (humans and bots) fight in one online room created with a short room code, under 150 ms simulated latency, and it stays playable: your own fighter responds instantly, everyone sees the same fight, and a dropped player can reconnect.

**Architecture:** The Colyseus server runs the authoritative `shared/` sim at 30 Hz. Clients send their input per tick; the server stamps each tick's input set and broadcasts it, plus a full world snapshot every 30 ticks and a checksum every 10 ticks. Each client runs the same deterministic sim with **rollback prediction**: it applies its own input immediately, predicts other players by repeating their last known input, and when the server's confirmed inputs for a past tick differ from the prediction, it restores the last confirmed state and re-simulates to the present. Snapshots repair any drift a checksum detects. Rendering smooths corrections so remote fighters don't snap.

**Tech Stack:** TypeScript strict, Vitest, Phaser 4.2, Vite, Colyseus 0.18.12 server (`colyseus`, `@colyseus/tools`) and `@colyseus/sdk` 0.18.10 client (already pinned in `server/package.json`). No new dependencies beyond adding `@colyseus/sdk` to `@bf/client`.

**Spec:** `docs/PLAN.md` §3 (architecture, bandwidth check) and §4 Phase 2 row (exit test: 8 clients, bots + humans, one room, 150 ms simulated lag, playable). Decision log in `docs/PLAN.md` §7. Colyseus 0.18 API notes: `spikes/netcode/README.md`.

## Role and Domain

- **Role:** You are a senior game-networking engineer with deep experience in real-time multiplayer netcode for fighting and action games, deterministic simulation, and authoritative game servers (Node/WebSocket).
- **Established practice applied here:**
  - *Rollback with input prediction* (GGPO model): predict a remote player's input as their last known input, keep past states, and on a mismatch restore and re-simulate to the present. ([GGPO](https://en.wikipedia.org/wiki/GGPO), [Infil's netcode explainer](https://ki.infil.net/w02-netcode-p4.html))
  - *Input delay as a tunable*: scheduling local input 1-2 ticks ahead trades a little latency for far fewer rollbacks; make it a setting, measure both. ([Infil](https://ki.infil.net/w02-netcode-p5.html))
  - *Input-only wire traffic*: bandwidth scales with inputs, not entity count, as in deterministic lockstep, but without lockstep's stall because the client predicts. ([Gaffer on Games: Deterministic Lockstep](https://gafferongames.com/post/deterministic_lockstep/))
  - *Server as input authority and time keeper*: the server timestamps each tick's inputs, never trusts client state, and drops late input; clients pace themselves to stay just ahead of the server (lead = one-way latency + margin).
  - *Redundant input sends* (each packet repeats the last N frames) so single packet loss costs nothing.
  - *Checksums plus periodic snapshots* to detect and repair divergence instead of assuming it never happens.
- **Known pitfalls and their guards:**
  - Floating-point divergence across engines ([Gaffer on Games: Floating Point Determinism](https://gafferongames.com/post/floating_point_determinism)). JavaScript helps (`+ - * /` and `Math.sqrt` are exactly specified), but `Math.hypot`, trig, `exp`, `log`, `pow` are not → banned in `shared/` (Task 1 test); checksums + snapshots repair anything that slips (Tasks 2, 4).
  - Rollback replaying side effects (double hit sparks, phantom KOs) → `EventDedupe`, confirmed-only banners (Task 6).
  - Unbounded buffers and rollback depth → bounded input stores (Task 2), `maxRollback` stall (Task 4).
  - Client clock drift → `stepsFor` pacing against the server tick (Task 4) and the soak test (Task 5).
  - Testing only on localhost → seeded latency/jitter/loss simulator in CI (Task 5) and a 150 ms end-to-end run (Task 8).
- **Deliberate departures:** `docs/PLAN.md` §3 originally said "prediction + interpolation"; this plan predicts every fighter with rollback instead, because players hit each other and mixing timelines makes hits unfair (decision log 2026-12-03). JSON instead of a binary encoding: input traffic is tiny; revisit only if `netload` shows otherwise.

## Global Constraints

- Everything in `CLAUDE.md` still binds: `shared/` has zero runtime dependencies and no Phaser, DOM, Node APIs, `Math.random`, `Date` or `performance`; seeded RNG only; TICK_HZ 30.
- Cross-engine determinism: `shared/src/**` (except `rig.ts`, which is render-only) uses only IEEE-exact float ops: `+ - * /`, `Math.sqrt`, `Math.abs`, `Math.floor/ceil/round/trunc/sign/min/max`, `Math.imul`. No `Math.hypot`, trig, `exp`, `log`, `pow`. A test enforces this.
- The server is the only authority: it never trusts a client's state, position or hp, only its input bits (`0..127`, 7 buttons). Inputs for a tick arriving after the server has simulated that tick are dropped (the server reuses that player's last input).
- Wire format is JSON over Colyseus messages (no Colyseus Schema state sync for the match). Per-tick input broadcast ≤ 120 bytes for 8 players. Snapshot every 30 ticks, checksum every 10 ticks.
- Room codes are 4 uppercase letters from `ABCDEFGHJKLMNPQRSTUVWXYZ` (no I/O). Max 8 clients per room. Reconnect window 30 s.
- Local play (`SelectScene` → `VersusScene`) keeps working unchanged; `npm test`, `npm run build`, `npm run smoke` pass after every task.
- No Little Fighter names, assets or data.

## Review Focus

1. **Desync under latency and loss:** 4 rollback clients plus a server, 150 ms ± 30 ms latency and 2% packet loss over 1800 ticks of random inputs, end with checksums equal to the server at every confirmed tick. Test: Task 5.
2. **Rollback replays events once:** a hit predicted, rolled back and re-predicted shows one flash and one particle burst, not two; a mispredicted hit that never happened on the server disappears without a KO banner. Test: Task 6.
3. **Late and missing inputs:** a client that stops sending for 2 s keeps its fighter repeating its last input on the server, then resumes without desync; inputs for past ticks are ignored. Test: Task 3.
4. **Reconnect mid-match:** a client that drops and rejoins within 30 s gets its seat and fighter back from a snapshot and is in sync within 1 s. Test: Task 3 (server) and Task 8 (end to end).
5. **Snapshot completeness:** a World restored from a snapshot then stepped 300 ticks equals one that was never serialised, including projectiles, helpers (turret, afterimage tape), statuses, held crates, charge and InputBuffer command history. Test: Task 1.

---

## File Structure

```
shared/src/math.ts          NEW dist(dx, dz) via Math.sqrt; replaces Math.hypot everywhere in the sim
shared/src/snapshot.ts      NEW WorldSnapshot type, snapshotWorld, restoreWorld, checksumWorld
shared/src/input.ts         InputBuffer.toJSON()/fromJSON()
shared/src/net.ts           NEW protocol types + pure helpers (ClientInput, TickInputs, room code)
shared/src/match.ts         NEW ServerMatch: authoritative tick loop + input queue, no Colyseus
shared/src/rollback.ts      NEW RollbackClient: prediction, confirm, restore + resim, snapshot repair
shared/test/netsim.ts       NEW in-memory lossy/latent transport for tests
server/src/MatchRoom.ts     NEW Colyseus room wrapping ServerMatch (lobby, seats, ready, reconnect)
server/src/main.ts          NEW defineServer + listen; `npm run dev:server`
server/src/bots.ts          NEW headless bot clients (node, @colyseus/sdk) for load tests
client/src/net/NetClient.ts NEW @colyseus/sdk wrapper (join by code, send input, receive messages)
client/src/net/lagsim.ts    NEW client-side latency/jitter/loss wrapper from ?lag=&jitter=&loss=
client/src/net/smooth.ts    NEW render error smoothing + event dedupe (pure)
client/src/scenes/TitleScene.ts   NEW Local / Host online / Join by code
client/src/scenes/LobbyScene.ts   NEW room code, seats, pick, ready
client/src/scenes/OnlineVersusScene.ts NEW renders a RollbackClient world (reuses VersusScene drawing)
tools/netload.mjs           NEW 7 bots + 1 Playwright browser at 150 ms for the exit test
docs/playtests/phase-2.md   NEW results
```

`shared/` gains `match.ts` and `rollback.ts` because both are pure, deterministic and must be identical on server and client; neither imports Colyseus.

---

### Task 1: Serialisable world, deterministic math, checksum

**Files:** Create `shared/src/math.ts`, `shared/src/snapshot.ts`, `shared/test/snapshot.test.ts`. Modify `shared/src/input.ts`, `projectiles.ts`, `effects.ts` (every `Math.hypot`), `index.ts`.

**Interfaces (Produces):**
```ts
function dist(dx: number, dz: number): number;            // Math.sqrt(dx*dx + dz*dz)
type CharacterRegistry = Record<string, CharacterDef>;      // keyed by def.id
interface WorldSnapshot { v: 1; tick: number; stageId: string; rngState: number; nextId: number; over: boolean;
  fighters: (Omit<Fighter, 'def' | 'input'> & { defId: string; input: InputBufferState })[];
  items: Item[]; projectiles: (Omit<Projectile, 'def'>)[]; helpers: Helper[] }
interface InputBufferState { frames: number[]; used: number[] }
function snapshotWorld(w: World): WorldSnapshot;            // deep copy, JSON-safe; events not included
function restoreWorld(s: WorldSnapshot, stage: StageDef, registry: CharacterRegistry): World; // events = []
function checksumWorld(w: World): number;                   // FNV-1a 32-bit over JSON.stringify(snapshotWorld(w))
InputBuffer.prototype.toJSON(): InputBufferState; static InputBuffer.fromJSON(s: InputBufferState): InputBuffer;
```
- `Projectile.def` is rebuilt on restore from `registry[owner.defId].projectiles[defKey]` (turret bolts included). Rng resumes via `createRng(rngState)`.

- [ ] **Step 1: Failing tests:** `snapshot is JSON-safe (JSON round-trip deep-equals)`, `restore then step 300 ticks equals never-serialised world` (mid-match state with a homing projectile, Frost Pool, turret, afterimage, burn + shield, held crate, a charging Wren, a half-entered command in an InputBuffer), `checksum equal for equal worlds and differs after one tick of different input`, `restored world keeps fighters[i].id === i`, `no Math.hypot/sin/cos/tan/atan/exp/log/pow in shared/src except rig.ts` (reads source files with node fs in the test).
- [ ] **Step 2: Run** `npx vitest run shared/test/snapshot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Replace each `Math.hypot(a, b)` with `dist(a, b)`; all existing tests must still pass unchanged.
- [ ] **Step 4:** `npm test`, `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shared): world snapshots, checksum, deterministic dist`

### Task 2: Protocol and ServerMatch

**Files:** Create `shared/src/net.ts`, `shared/src/match.ts`, `shared/test/match.test.ts`.

**Interfaces:**
```ts
// net.ts
const LEAD_MARGIN_TICKS = 2;          // clients run ahead of the server by one-way latency + this margin
const DEFAULT_INPUT_DELAY = 1;        // local input applies this many ticks after it is read (0..3, tunable)
const SNAPSHOT_EVERY = 30; const CHECKSUM_EVERY = 10; const REDUNDANT_INPUTS = 8;
interface ClientInput { fromTick: number; frames: number[] }              // client → server: last REDUNDANT_INPUTS frames ending at fromTick + frames.length - 1
interface TickInputs { tick: number; inputs: number[]; lateSeats: number[] } // server → all: one input per seat (index = fighter id); seats whose input for `tick` had not arrived
interface ChecksumMsg { tick: number; sum: number }
interface SnapshotMsg { tick: number; snap: WorldSnapshot }               // world state AFTER `tick` was simulated
interface MatchStart { seed: number; stageId: string; seats: { seat: number; defId: string; team: number }[]; startTick: 0 }
function makeRoomCode(rng: Rng): string;                                  // 4 letters from the Global Constraints alphabet
// match.ts
class ServerMatch {
  constructor(start: MatchStart, stage: StageDef, registry: CharacterRegistry);
  readonly world: World;
  receive(seat: number, msg: ClientInput): void;     // stores frames for ticks > world.tick; ignores past ticks
  step(): { inputs: TickInputs; checksum?: ChecksumMsg; snapshot?: SnapshotMsg };  // one tick; missing input = seat's last input
  snapshot(): SnapshotMsg;                           // on demand (reconnect)
}
```

- [ ] **Step 1: Failing tests:** `step uses received input for that tick`, `missing input repeats the seat's last input and lists the seat in lateSeats`, `input for an already simulated tick is ignored`, `redundant frames fill a gap from a lost message`, `checksum every 10 ticks, snapshot every 30`, `a seat silent for 60 ticks resumes without error`, `room code is 4 letters with no I or O and is seed-deterministic`, `TickInputs JSON for 8 seats ≤ 120 bytes`, `ServerMatch world equals a plain step() loop fed the same inputs`.
- [ ] **Step 2-4:** run (FAIL), implement, `npm test` (PASS).
- [ ] **Step 5: Commit** `feat(shared): net protocol and authoritative ServerMatch`

### Task 3: Colyseus MatchRoom, lobby, reconnect

**Files:** Create `server/src/MatchRoom.ts`, `server/src/main.ts`, `server/test/room.test.ts`, `server/tsconfig.json`. Modify `server/package.json` (scripts `dev:server`, `start`), root `package.json` (`dev:server`), `vitest` config if needed so `server/test` runs under root `npm test`.

**Interfaces:**
- Room name `match`. Create with `{ code? }`; the room's `roomId` is the 4-letter code (`makeRoomCode`), and joining is `joinById(code)`.
- Lobby messages (client → server): `pick { defId }`, `ready { ready: boolean }`, `team { team }`; server → clients: `lobby { code, seats: { seat, name, defId, team, ready, connected }[] }` on every change. Seat 0 is the host. `start` is sent by the server when ≥ 2 seats are ready and the host sends `begin`; then `MatchStart`, then per tick `TickInputs`, `ChecksumMsg`, `SnapshotMsg` as `ServerMatch.step()` returns them. Client match message: `input` (`ClientInput`).
- Tick loop: `setSimulationInterval` at 1000/30 calls `ServerMatch.step()` once per interval (no catch-up bursts larger than 4 ticks).
- Reconnect: `onDrop` → `allowReconnection(client, 30)`; on reconnect send `MatchStart` + `snapshot()`; the seat's fighter keeps repeating its last input meanwhile. After 30 s the fighter stays in the match with input 0.
- Bots: `addBot { defId }` (host only, lobby) adds a seat whose input comes from a server-side deterministic bot (seeded from the match RNG seed, never from `world.rng`): walks toward the nearest enemy and presses Attack in range, random special every ~3 s.

- [ ] **Step 1: Failing tests** (boot the server on a random port in-process; connect with `@colyseus/sdk` from node): `host creates a room with a 4-letter code`, `second client joins by code and both see the lobby`, `9th client is rejected`, `match starts when host begins with 2 ready`, `both clients receive TickInputs at ~30 Hz for 2 s`, `client that disconnects and reconnects within 30 s gets MatchStart + snapshot and keeps its seat`, `inputs for past ticks are ignored` (Review Focus 3), `a bot seat produces non-zero inputs`.
- [ ] **Step 2-4:** run (FAIL), implement, `npm test` (PASS). `npm run dev:server` starts on port 2567.
- [ ] **Step 5: Commit** `feat(server): match room with room codes, lobby, bots, reconnect`

### Task 4: RollbackClient

**Files:** Create `shared/src/rollback.ts`, `shared/test/rollback.test.ts`.

**Interfaces:**
```ts
class RollbackClient {
  constructor(start: MatchStart, mySeat: number, stage: StageDef, registry: CharacterRegistry, opts?: { maxRollback?: number; inputDelay?: number }); // defaults 15 ticks, DEFAULT_INPUT_DELAY
  readonly world: World;                 // predicted present
  get confirmedTick(): number;           // highest tick with all seats' inputs known
  tickLocal(frame: number): ClientInput; // record my input for world.tick+1+inputDelay, step predicted world once, return message to send (last REDUNDANT_INPUTS frames)
  onTickInputs(m: TickInputs): void;     // store; if any differs from what was predicted for that tick, mark a rollback from m.tick
  onSnapshot(m: SnapshotMsg): void;      // if m.tick ≥ confirmedTick or a checksum mismatch is pending: adopt it as the confirmed state
  onChecksum(m: ChecksumMsg): void;      // compare with own confirmed checksum at m.tick; mismatch → request repair (flag `needsSnapshot`)
  reconcile(): { rolledBack: number };   // restore confirmed state, re-apply confirmed inputs, then predicted inputs up to the present
  readonly needsSnapshot: boolean;
  readonly stats: { rollbacks: number; maxDepth: number; mismatches: number };
  stepsFor(serverTickEstimate: number, rttMs: number): 0 | 1 | 2; // how many tickLocal calls this fixed-step slot: aim world.tick ≈ serverTick + ceil(rttMs/2/33.33) + LEAD_MARGIN_TICKS; 2 when behind by > 1, 0 when ahead by > 1
}
```
- Prediction for a remote seat = its last confirmed input. The confirmed state is kept as a `WorldSnapshot` at `confirmedTick` (advance it by stepping confirmed inputs, not by re-snapshotting each tick). If the present runs more than `maxRollback` ticks ahead of `confirmedTick`, `tickLocal` stalls (returns without stepping, sending its input anyway) so the client never predicts too far.
- Events: `world.events` after `reconcile()` reflect the re-simulated present tick only; Task 6 dedupes across ticks.

- [ ] **Step 1: Failing tests** (all in-memory with `ServerMatch`, no network): `with zero latency the client world equals the server world every tick`, `a 6-tick-late remote input causes one rollback and ends equal to the server`, `no rollback when prediction was right`, `stall when more than maxRollback ahead`, `stepsFor converges the lead to ceil(rtt/2) + 2 ticks within 2 s and lateSeats stops listing me`, `inputDelay 2 applies my input two ticks later and causes fewer rollbacks than inputDelay 0 under the same latent remote inputs`, `checksum mismatch (injected drift: nudge a fighter's x by 0.001) sets needsSnapshot and the next snapshot repairs it`, `reconnect: a fresh RollbackClient from MatchStart + snapshot converges within 30 ticks`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Commit** `feat(shared): rollback client prediction`

### Task 5: Latency simulator and convergence soak

**Files:** Create `shared/test/netsim.ts`, `shared/test/soak.test.ts`, `client/src/net/lagsim.ts`, `client/test/lagsim.test.ts`.

**Interfaces:**
```ts
// shared/test/netsim.ts (test-only)
class NetSim { constructor(opts: { latencyMs: number; jitterMs: number; loss: number; seed: number });
  send<T>(at: number, deliver: (m: T) => void, m: T): void; advance(nowMs: number): void }   // seeded, deterministic
// client/src/net/lagsim.ts
function parseLagParams(search: string): { latencyMs: number; jitterMs: number; loss: number } | null; // ?lag=150&jitter=30&loss=0.02
class LagSim { constructor(opts, rand: () => number); wrap<T>(deliver: (m: T) => void): (m: T) => void }  // client-side; delays both directions via setTimeout
```
- Soak (Review Focus 1): 4 `RollbackClient`s + `ServerMatch` over `NetSim` at 150 ms ± 30 ms, 2% loss, 1800 ticks of seeded random inputs (including specials), each client paced by `stepsFor`. Assert: every client's checksum at each confirmed tick equals the server's; `stats.maxDepth ≤ 15`; total snapshot repairs ≤ 2 per client. Record rollbacks per second in the test output for inputDelay 0, 1 and 2.

- [ ] **Step 1: Failing tests:** soak test above; `parseLagParams` cases (absent → null, values clamped to 0..1000 ms and 0..0.5 loss); `LagSim with loss 0 delivers in order after latency ± jitter`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS). Soak must take < 20 s.
- [ ] **Step 5: Commit** `test: latency simulator and 4-client convergence soak`

### Task 6: Render smoothing and event dedupe

**Files:** Create `client/src/net/smooth.ts`, `client/test/smooth.test.ts`.

**Interfaces:**
```ts
interface Offset { dx: number; dy: number; dz: number }
class Smoother { correct(id: string, before: {x,y,z}, after: {x,y,z}): void;  // after a rollback, store the visual jump
  offset(id: string): Offset; tick(): void }        // decays each rendered frame: offset *= 0.75; snaps to 0 under 0.5 px; jumps > 120 px snap immediately (teleports)
class EventDedupe { accept(tick: number, e: SimEvent): boolean }   // key = tick + type + ids; true once per key; forget keys older than 60 ticks
```
- Rule for the scene: cosmetic fx (flash, particles, shake) fire from predicted events through `EventDedupe`; KO banner, win/draw and HP-bar-zero only from events at or below `confirmedTick` (Review Focus 2).

- [ ] **Step 1: Failing tests:** `offset decays to 0 within 20 frames`, `teleport-sized jump snaps`, `same hit event across two resims accepted once`, `different tick = different event`, `keys older than 60 ticks are forgotten`.
- [ ] **Step 2-4:** run (FAIL), implement, run (PASS).
- [ ] **Step 5: Commit** `feat(client): rollback smoothing and event dedupe`

### Task 7: Online scenes (title, lobby, online match)

**Files:** Create `client/src/net/NetClient.ts`, `client/src/scenes/TitleScene.ts`, `client/src/scenes/LobbyScene.ts`, `client/src/scenes/OnlineVersusScene.ts`, `client/test/lobby.test.ts` (pure lobby view-model). Modify `client/src/main.ts`, `client/package.json` (`@colyseus/sdk` 0.18.10), `VersusScene.ts` (extract shared drawing into a reusable `MatchView` if needed; local play unchanged), `tools/smoke.mjs`.

- Title: `Local match` (existing select → versus), `Host online`, `Join` (type 4 letters). Server URL from `?server=` or `VITE_SERVER_URL`, default `ws://localhost:2567`.
- Lobby: shows the code large, seat list (name, fighter, team, ready, connected), fighter picker reusing the select grid's portraits (P1 controls), Ready toggle, host-only `Add bot` and `Begin`.
- Online match: one local player per browser (P1 keys or pad 0). Each `FixedStepper` tick: call `rb.tickLocal(frame)` `rb.stepsFor(serverTickEstimate, ping)` times and send each result (server tick estimate = last TickInputs.tick + elapsed time since it arrived; ping from the SDK or a ping/pong message); on messages call the `RollbackClient` handlers then `reconcile()`; draw `rb.world` with `Smoother` offsets; fx through `EventDedupe` per Task 6. HUD shows ping, rollbacks/s and the room code (small, top centre). Applies `LagSim` when `?lag=` is present.
- Disconnect banner "Reconnecting…" with automatic `reconnect()` for 30 s, then "Connection lost" → title.
- Smoke still opens local play (`?test=1&p1=kael&p2=brakka`) and stays green; add an online smoke step only if a server is running (`SMOKE_ONLINE=1`).

- [ ] **Step 1: Failing tests** for the lobby view-model (`seats sorted by seat`, `begin enabled only for host with ≥ 2 ready`, `code input accepts only valid letters, max 4`).
- [ ] **Step 2:** implement; **Step 3:** `npm test`, `npm run build`, `npm run smoke` PASS; manual check with `npm run dev:server` + two browser tabs, screenshot one (scratch).
- [ ] **Step 4: Commit** `feat(client): title, lobby and online match scenes`

### Task 8: 8-client exit test and playtest notes

**Files:** Create `server/src/bots.ts` (headless clients that join by code, pick random fighters, send scripted inputs through a `RollbackClient` and report checksum mismatches, rollbacks and bytes received per second), `tools/netload.mjs`, `docs/playtests/phase-2.md`, `docs/playtests/img/p2-*.png` (≤ 4 images, each < 150 KB). Modify root `package.json` (`netload` script).

- `netload.mjs`: start the server, host a room via one bot, add 6 headless bots and 1 Playwright browser (`?server=…&lag=150&jitter=30&loss=0.02`) that joins by code, run 60 s of fighting, kill and reconnect one bot at 20 s (Review Focus 4). Report: server tick-time p95, per-client bytes/s down and up, rollbacks/s, max rollback depth, mismatches, reconnect time to sync. Pass: 0 unrepaired desyncs, server tick p95 < 10 ms, down ≤ 10 KB/s per client, reconnect in sync < 1 s, browser console errors 0.
- Notes: the numbers, screenshots, feel observations, and "Automated pass only; human online playtest pending."

- [ ] **Step 1:** write the bots and `netload.mjs`; **Step 2:** run, fix any shared/ bug found with a failing test first; **Step 3:** write notes; **Step 4:** `npm test`, `npm run build`, `npm run smoke`; **Step 5: Commit** `test: 8-client netload exit test, phase 2 notes`

## Exit criteria
- All tests, build and smoke pass; `npm run netload` passes its thresholds.
- You and a friend play an online match through a room code (local server or a tunnel) and record notes. Hosting is chosen in Phase 6.
