# Phase 4: Arena Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full 8-player online arena match runs start to finish: the host sets rules (free-for-all or teams, stocks or single life, time limit), fills empty seats with bots, the match plays out with respawns, timer and team colours, and every client lands on the same results screen with placements and stats, then can rematch in the same room.

**Architecture:** Everything that decides who wins lives in the deterministic sim, so it rolls back and checksums like the rest of the world. `MatchStart` gains a `rules` object; `World` gains `rules`, a per-fighter `stocks`, `respawnAt` and `stats` (KOs, falls, damage dealt), and a `result` set exactly once when the match ends. The server stays an input relay plus lobby: it validates rules, seats bots, and after the match ends it returns the room to the lobby for a rematch. The bot brain moves from `server/` to `shared/` (still an input generator, not in-sim AI) so local matches can use it too and Phase 5's in-sim AI can replace it behind the same function.

**Tech Stack:** unchanged. TypeScript strict, Vitest, Phaser 4.2, Vite, Colyseus 0.18.12 / `@colyseus/sdk` 0.18.10. No new dependencies.

**Spec:** `docs/PLAN.md` §2.1 item 4 (FFA and team battles 2v2v2v2 and 4v4, bots fill empty slots, stock or HP rules, results screen) and §4 Phase 4 row (exit test: full 8-player match start to finish online). Netcode contract: `docs/superpowers/plans/2026-12-03-phase-2-netcode.md` (tick convention, snapshot rules) and `docs/playtests/phase-2.md` (known limits).

## Role and Domain

- **Role:** senior multiplayer game-systems engineer for party brawlers (match rules, lobby flow, results), working inside a rollback-netcode codebase.
- **Established practice applied here:**
  - *Rules are match data, not code paths.* One `ArenaRules` object drives FFA, teams, stock and time modes; presets are just rule values.
  - *Outcome is computed by the authority's sim, displayed from confirmed state.* Results come from the confirmed world (Phase 2 rule: banners never come from predicted state), so a rollback can never show a wrong winner.
  - *Respawn with invulnerability and a safe spawn.* Respawn at the spawn point farthest from living enemies, with a short invulnerable window, to stop spawn-camping.
  - *Deterministic tie-breaks.* Time-out winner is decided by a fixed, documented order (stocks, then HP fraction, then a draw), never by iteration order or floating noise.
  - *Bots are seats.* A bot is a seat whose input comes from code; the match never treats it differently. Dropped humans hand their seat to a bot instead of standing idle.
- **Known pitfalls and their guards:**

  | Pitfall | Guard |
  |---|---|
  | New world fields missed by snapshot/restore, causing desyncs after a resync | Snapshot `v: 2`; Task 1 extends the "restore then step 300 ticks equals never-serialised" test to a mid-respawn, mid-timer world |
  | Rules mismatch between server and clients | Rules travel inside `MatchStart`; `createMatchWorld` is the only place they enter the world; server validates and clamps them |
  | Results flash wrong on a client during rollback | Results scene reads `world.result` from the confirmed world only |
  | Team mode with one team only, or empty teams | `validateRules` + server lobby check: Begin needs 2+ distinct teams |
  | Bots ending an 8-player match in 20 s, or never | Bot difficulty knobs plus a headless 8-bot match test that must finish between 60 s and the time limit |
  | Rematch leaks state from the last match | Room resets to a fresh lobby object; `ServerMatch` is discarded, never reused |

- **Deliberate departures:**
  - `docs/superpowers/specs/2026-12-03-campaign-design.md` §8/§9 D6 recommends building in-sim AI (Phase 5a) before arena. This plan ships arena first with the existing input-generator bots, moved to `shared/` behind `botInput()`. Phase 5a's `decide()` can replace it without touching the arena code. Reason: arena is 1 to 2 weeks and needs no AI quality beyond "fills a seat believably".
  - Phase 3 (stages, themes) is not done. Stage selection is a rule field (`stageId`) with one option today; Phase 3 adds stages without touching this code.

## Global Constraints

- Everything in `CLAUDE.md` still binds: `shared/` has zero runtime dependencies, no Phaser/DOM/`Math.random`/`Date`/`performance`, IEEE-exact math only (Phase 2 test enforces it), TICK_HZ 30.
- All new sim state is in `World`, serialised by `snapshotWorld`, restored by `restoreWorld`, and covered by `checksumWorld`.
- The server trusts only input bits and lobby messages; every lobby value (rules, team, difficulty) is validated and clamped server-side.
- Local play (`SelectScene` → `VersusScene`) keeps working; `npm test`, `npm run build`, `npm run smoke` pass after every task.
- No Little Fighter names, assets or data.

## Decisions taken (defaults; the user can overrule in one pass)

| # | Decision | Default taken | Alternative |
|---|---|---|---|
| A1 | Bots | Input-generator bots moved to `shared/src/bot.ts`, 3 difficulties | Build Phase 5a in-sim AI first (better bots, +1 to 2 weeks before arena ships) |
| A2 | Default rules | FFA, 3 stocks, 3-minute limit | Single life (current behaviour), no timer |
| A3 | Respawn | 90 ticks (3 s) after KO, drop in from above, 60 ticks (2 s) invulnerable, spawn farthest from living enemies | Fixed seat spawn (simpler, campable) |
| A4 | Time-out | Most stocks, then highest total HP fraction, then draw. No sudden death | Sudden death at 1 HP (more drama, more code) |
| A5 | Team presets | FFA, 2 teams (4v4 or 1v1+), 4 teams (2v2v2v2), plus manual team picks | Manual only |
| A6 | Rematch | Same room, same seats, back to lobby with picks and rules kept, ready flags cleared | Leave to title after results |
| A7 | Dropped human after the 30 s reconnect window | A bot takes the seat (same difficulty as the room's bots); the original player can still reconnect within the window | Idle fighter (current) |
| A8 | Friendly fire in teams | Off (already how combat works: hits skip same team) | On, as an option |

---

## File Structure

```
shared/src/rules.ts           NEW ArenaRules, presets, validateRules, defaultRules
shared/src/arena.ts           NEW stocks/respawn/timer/stats update (called from step), standings(), MatchResult
shared/src/bot.ts             NEW (moved from server/src/botAi.ts) botInput + BotMind + difficulty profiles
shared/src/world.ts           World.rules, World.result, Fighter.stocks/respawnAt/stats; step() calls updateArena
shared/src/combat.ts          win check moves to arena.ts; damage dealt + KO credit recorded in stats
shared/src/fighter.ts         respawn invulnerability via isInvulnerable
shared/src/net.ts             MatchStart.rules; LobbyMsg.rules + seat difficulty; ResultsMsg
shared/src/match.ts           createMatchWorld passes rules
shared/src/snapshot.ts        v: 2 (rules, result, new fighter fields)
server/src/MatchRoom.ts       rules/preset/fill/difficulty messages, team-count check, bot takeover, rematch
server/src/botAi.ts           DELETED (re-exported from @bf/shared)
client/src/net/outcome.ts     reads world.result (team-aware text)
client/src/scenes/LobbyScene.ts     rules panel, presets, Fill bots, team colours
client/src/scenes/ResultsScene.ts   NEW placements + stats table, Rematch / Leave
client/src/hud.ts             timer, stock pips, team colour stripe, respawn countdown
client/src/render/MatchView.ts      respawn drop-in + invulnerability blink, team ring under fighters
client/src/scenes/SelectScene.ts    local: rules + bot count (stretch, Task 8)
tools/netload.mjs             --full-match: 8 clients play a stock match to results
docs/playtests/phase-4.md     NEW results
```

---

### Task 1: Rules, stocks and respawn in the sim

**Files:** Create `shared/src/rules.ts`, `shared/src/arena.ts`, `shared/test/arena.test.ts`. Modify `world.ts`, `combat.ts`, `fighter.ts`, `snapshot.ts`, `net.ts`, `match.ts`, `index.ts`.

**Interfaces (Produces):**
```ts
// rules.ts
type TeamMode = 'ffa' | 'teams';
interface ArenaRules {
  mode: TeamMode;          // ffa: server forces team = seat
  stocks: number;          // 1..9; 1 = single life (Phase 1-2 behaviour)
  timeLimitTicks: number;  // 0 = none; else 30*60 .. 30*600
  stageId: string;
}
const DEFAULT_RULES: ArenaRules;                       // ffa, 3 stocks, 5400 ticks, 'training-yard'
function validateRules(r: unknown, stageIds: string[]): ArenaRules; // clamps, falls back to defaults field by field
// arena.ts
const RESPAWN_DELAY_TICKS = 90; const RESPAWN_INVULN_TICKS = 60; const RESPAWN_DROP_Y = 240;
function updateArena(w: World): void;   // respawns due fighters; ends match on last team standing or time limit
function isOut(f: Fighter): boolean;    // state 'ko' and stocks === 0
// world.ts additions
interface FighterStats { kos: number; falls: number; damageDealt: number; lastHitBy: number | null }
Fighter += { stocks: number; respawnAt: number /* -1 = none */; invulnUntil: number; stats: FighterStats };
World += { rules: ArenaRules; result: MatchResult | null };
createWorld(stage, seed, rules = DEFAULT_RULES)
// net.ts
MatchStart += { rules: ArenaRules }
```
- On KO: `stocks--`, `falls++`, credit `kos++` to `lastHitBy` (if on another team), `respawnAt = tick + RESPAWN_DELAY_TICKS` if stocks > 0.
- Respawn: full HP and MP, statuses cleared, state `fall` from `RESPAWN_DROP_Y` at the spawn whose minimum distance to living enemies is largest (ties → lowest spawn index), `invulnUntil = tick + RESPAWN_INVULN_TICKS`. `isInvulnerable` honours it.
- Win check moves from `combat.ts` to `updateArena`, using `isOut` instead of `state === 'ko'`. Order in `step()`: after `tickStatuses`, before clamp. Document it in the binding phase-order comment.

- [x] **Step 1: Failing tests:** `stocks 1 reproduces Phase 2 win/draw exactly` (replay an existing combat fixture), `KO with stocks left respawns after 90 ticks with full HP`, `respawned fighter cannot be hit for 60 ticks`, `respawn picks spawn farthest from living enemies, ties lowest index`, `match ends when only one team has non-out fighters`, `KO credit goes to last attacker, not to self or a teammate`, `restore then step 300 ticks equals never-serialised world` mid-respawn and with `result` set, `validateRules clamps stocks, time and unknown stage`.
- [x] **Step 2: Run** `npx vitest run shared/test/arena.test.ts`. Expected: FAIL.
- [x] **Step 3: Implement.** Bump snapshot to `v: 2`; existing tests that build `MatchStart` get `rules: DEFAULT_RULES` with `stocks: 1, timeLimitTicks: 0` so their expectations are unchanged.
- [x] **Step 4:** `npm test`, `npm run build`. Expected: PASS (soak and rollback suites included).
- [x] **Step 5: Commit** `feat(shared): arena rules, stocks and respawn`

### Task 2: Time limit, standings and match result

**Files:** Modify `shared/src/arena.ts`, `shared/test/arena.test.ts`, `shared/src/combat.ts` (damage dealt).

**Interfaces:**
```ts
interface Standing { team: number; seats: number[]; place: number; stocks: number; hpFrac: number }
interface MatchResult { endTick: number; reason: 'last-team' | 'time' | 'draw'; winnerTeam: number | null; standings: Standing[] }
function standings(w: World): Standing[];   // place 1 = best; teams that went out earlier place lower (by elimination tick)
```
- Elimination order is recorded as fighters go out (`Fighter.outAt`), so FFA placements 2 to 8 are by survival time.
- Time-out ranks living teams by total stocks, then total `hp / maxHp` (exact division, compared as numbers), then shared place (draw if first place is shared).
- `damageDealt` adds the HP actually removed (clamped at the target's remaining HP), only against other teams.

- [x] **Step 1: Failing tests:** `time limit ends match at exactly timeLimitTicks`, `time-out ranks by stocks then hp fraction`, `equal stocks and hp at time-out is a draw`, `FFA places by elimination tick`, `team standings sum members`, `result is set once and never changes after`, `damageDealt excludes overkill and teammates`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test` (PASS).
- [x] **Step 5: Commit** `feat(shared): time limit, standings and match result`

### Task 3: Bot brain in shared, difficulty, 8-bot headless match

**Files:** Create `shared/src/bot.ts`, `shared/test/bot.test.ts`. Delete `server/src/botAi.ts`; update imports in `server/src/MatchRoom.ts`, `server/src/bots.ts`.

**Interfaces:**
```ts
type BotDifficulty = 'easy' | 'normal' | 'hard';
interface BotProfile { attackPeriod: number; specialMin: number; specialSpread: number; guardChance: number; idleChance: number }
const BOT_PROFILES: Record<BotDifficulty, BotProfile>;
function createBotMind(rng: Rng, difficulty?: BotDifficulty): BotMind;   // rng is the bot's own, never world.rng
function botInput(world: World, seat: number, mind: BotMind): number;     // pure w.r.t. world
```
- Bots ignore fighters that are out, and stop chasing a target that is respawn-invulnerable (pick the next nearest).
- `normal` matches today's behaviour so Phase 2 netload numbers stay comparable.

- [x] **Step 1: Failing tests:** `bot never reads world.rng (world checksum identical with and without a bot reading it)`, `bot targets nearest non-out enemy and skips invulnerable ones`, `8 normal bots, 3 stocks, 3 min: match ends with a result between 60 s and the limit` (seeded, headless `step()` loop), `same seeds give the same result`, `hard bots beat easy bots in 7 of 10 seeded 1v1s`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test` (PASS).
- [x] **Step 5: Commit** `feat(shared): bot brain with difficulty levels`

### Task 4: Server lobby rules, fill bots, bot takeover, rematch

**Files:** Modify `server/src/MatchRoom.ts`, `shared/src/net.ts`, `server/test/room.test.ts`.

**Interfaces (messages):**
- client → server (host only unless noted): `rules { rules: Partial<ArenaRules> }`, `preset { preset: 'ffa' | 'two-teams' | 'four-teams' }`, `fill {}` (add bots up to 8), `botDifficulty { difficulty }`, `removeBot { seat }`, `rematch {}` (any human, after results).
- server → clients: `LobbyMsg += { rules: ArenaRules; botDifficulty: BotDifficulty; phase: 'lobby' | 'match' | 'results' }`, `results { result: MatchResult }` sent once the server world has a result and the grace ticks have passed.
- `ffa` forces `team = seat` at Begin; presets assign teams round-robin by seat (`two-teams`: seat % 2, `four-teams`: seat % 4). Changing any team, rule or preset clears human ready flags.
- Begin requires 2+ seats, everyone ready, and 2+ distinct teams.
- Bot takeover: when a human's reconnect window expires mid-match, the seat becomes a bot (`mind` seeded from match seed and seat), `name` gets ` (bot)`. A takeover never changes the input stream format, so clients need no change.
- Rematch: on first `rematch` after results, the room drops the `ServerMatch`, sets phase `lobby`, unlocks, keeps seats (humans with `connected: false` are removed, taken-over bots revert to empty seats), keeps rules, clears ready.

- [x] **Step 1: Failing tests:** `non-host cannot set rules or fill`, `rules are clamped server-side`, `fill adds bots to 8 seats`, `presets assign teams`, `begin refused with one team`, `start message carries rules`, `results message after match end with the server's standings`, `dropped human past the window becomes a bot and the match finishes`, `rematch returns to lobby with seats and rules kept and a fresh seed on next begin`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test` (PASS).
- [x] **Step 5: Commit** `feat(server): arena rules, fill bots, bot takeover, rematch`

### Task 5: Lobby UI for rules and teams

**Files:** Modify `client/src/scenes/LobbyScene.ts`, `client/src/net/lobby.ts`, `client/test/lobby.test.ts`. Create `client/src/teams.ts` (team colour palette, 8 colours, colour-blind-safe order).

- Rules panel (host edits, others read-only): Mode (FFA / Teams), Stocks (1 to 5 shown, ±), Time (Off, 2, 3, 5 min), preset buttons, Fill bots (F), bot difficulty (cycle). Keyboard shortcuts for each; all also clickable.
- Seat rows show a team colour chip; Team (T) hidden in FFA.
- Pure helpers in `lobby.ts` (`canBegin` gains the 2-teams rule, `rulesSummary(rules)` for the read-only line) are unit tested.

- [x] **Step 1: Failing tests:** `canBegin false with one team`, `rulesSummary text`, `team colours unique for 8 teams`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test`, `npm run build` (PASS).
- [x] **Step 5: Commit** `feat(client): lobby rules panel, presets, fill bots`

### Task 6: Match HUD and rendering for arena

**Files:** Modify `client/src/hud.ts`, `client/src/render/MatchView.ts`, `client/src/scenes/OnlineVersusScene.ts`, `client/src/scenes/VersusScene.ts`, `client/src/net/outcome.ts`, tests in `client/test/`.

- HUD: match timer (top centre, from predicted world; turns red under 10 s), stock pips per panel, team colour stripe on each panel, "RESPAWN 2" countdown on a KO'd panel with stocks left.
- MatchView: team-coloured ellipse under each fighter (teams mode only), blink during `invulnUntil`.
- `outcomeOf` reads `world.result` (confirmed world): "RED TEAM WINS", "KAEL WINS", "TIME! DRAW". KO toast only for a fighter who is out, "KAEL -1" style for a lost stock.
- Online: when the confirmed world has a result, show the banner for 2 s then go to `ResultsScene`. Local `VersusScene` keeps its Enter/Esc flow.

- [x] **Step 1: Failing tests:** `outcomeOf team text`, `outcomeOf time draw`, `timer format mm:ss`, `KoAnnouncer reports stock loss and final KO distinctly`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test`, `npm run build`, `npm run smoke` (PASS).
- [x] **Step 5: Commit** `feat(client): arena HUD, timer, stocks, team colours`

### Task 7: Results screen and rematch

**Files:** Create `client/src/scenes/ResultsScene.ts`, `client/src/results.ts` (pure table builder), `client/test/results.test.ts`. Modify `client/src/main.ts`, `client/src/net/NetClient.ts` (store `results`, `phase`).

- Table rows by place: place, name, fighter, team chip, KOs, falls, damage dealt. Winner row highlighted. Data from the server's `results` message; if it has not arrived, from the confirmed world's `result` (same values, Task 4 test proves it).
- Buttons: Rematch (Enter) sends `rematch`; the scene moves to `LobbyScene` when `phase` becomes `lobby`. Leave (Esc) returns to title.

- [x] **Step 1: Failing tests:** `table sorted by place with ties sharing a place`, `team rows group members`, `rematch transitions on lobby phase`.
- [x] **Step 2-4:** run (FAIL), implement, `npm test`, `npm run build` (PASS).
- [x] **Step 5: Commit** `feat(client): results screen and rematch`

### Task 8 (stretch): Local arena vs bots

**Files:** Modify `client/src/scenes/SelectScene.ts`, `client/src/scenes/VersusScene.ts`.

- Select screen gains a rules line (stocks, time) and "+ bots (0 to 6)". Bots run `botInput` from `@bf/shared` on the client. Gives offline practice and a fast local bench for bot tuning.
- Skip if the phase is running long; nothing else depends on it.
- **Status 2026-12-04: skipped in the first pass** (see `docs/playtests/phase-4.md`).

- [ ] **Step 1-4:** test the select-state helper, implement, `npm test`, `npm run build`, `npm run smoke`.
- [ ] **Step 5: Commit** `feat(client): local arena with bots`

### Task 9: Exit test and playtest notes

**Files:** Modify `tools/netload.mjs`, `server/src/bots.ts`. Create `docs/playtests/phase-4.md`. Modify `docs/PLAN.md` §7.

- `NETLOAD_FULL=1 npm run netload` (env var, like the tool's other options): 7 bot clients + 1 Playwright browser, 150 ms ± 30 ms, 2% loss, teams preset `four-teams`, 3 stocks, 3 min. Pass when: the match ends with a result, the browser reaches `ResultsScene`, every client's confirmed `result` deep-equals the server's `results` message, zero unrepaired checksum mismatches, then one `rematch` reaches the lobby with 8 seats.
- Screenshots: lobby with rules, mid-match with timer and team rings, results table.
- Log decisions A1 to A8 in `docs/PLAN.md` §7.

- [x] **Step 1:** implement `--full-match`, run it, record numbers.
- [x] **Step 2:** write `docs/playtests/phase-4.md` (results, screenshots, known limits, still open: human online playtest).
- [x] **Step 3:** `npm test`, `npm run build`, `npm run smoke`, `npm run netload -- --full-match`.
- [x] **Step 4: Commit** `test: phase 4 full-match exit test, playtest notes`

---

## Review Focus

1. **Determinism of new state:** stocks, respawn, timer, stats and result survive snapshot/restore and rollback (Task 1, Task 2 tests; Phase 2 soak still green).
2. **One truth for the winner:** server `results` equals every client's confirmed `world.result` (Task 4 test, Task 9 netload).
3. **Lobby authority:** only the host changes rules; every value is clamped; Begin refuses a one-team match (Task 4).
4. **Bot takeover and rematch** leave no stale seats, minds or matches (Task 4).
5. **Phase 1 and 2 behaviour unchanged** with `stocks: 1, timeLimitTicks: 0` (Task 1 first test).

## Risks and counterpoints

- **Bots are the weak link for "fun".** The input-generator bot is a chase-and-mash script. An 8-player match that is mostly bots will feel samey. Mitigation: difficulty knobs now; real AI in Phase 5a. If playtests say bots are the problem, that is the signal to do 5a next.
- **Snapshot size grows** (Phase 2 known limit: ~73 KB raw per periodic snapshot). New fields are small (about 40 bytes per fighter), but watch the netload bandwidth line.
- **Stage count:** one 1,600 px stage with 8 fighters and respawns gets crowded. Phase 3 stages fix it; until then, check the spawn-safety rule on the netload screenshots.
- **Rematch in a locked Colyseus room:** unlocking and relocking is new territory for this codebase. Task 4's test covers it; the fallback is "Rematch creates a new room with the same code".
