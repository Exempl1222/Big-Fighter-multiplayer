# Build specs: two signatures per fighter (Dec 2026)

Design source: `docs/CHARACTER-REVIEW.md` section 4 (approved). One spec per build group; each group is built on its own
branch by one builder, then reviewed and merged. Numbers here are starting values: the **tests are the gate**.

## Rules for every builder

- Read `CLAUDE.md` first and follow it (TypeScript strict, `shared/` has no dependencies and no `Math.random` / `Date`).
- Touch **only your fighters' data** plus the engine code your spec names. Do not edit other fighters' JSON.
- Every new sim state must be JSON-safe (it is snapshotted for rollback): plain numbers, strings, arrays, objects. Add any
  new Fighter / Projectile / Helper field to the creation sites (`addFighter`, `spawnClone`, `spawnProjectiles`, `fireTurret`,
  `respawn` where it should reset) and extend `shared/test/snapshot.test.ts` when you add state that a snapshot must carry.
- New data fields need validator support in `shared/src/schema.ts` (and a schema test for a bad value).
- Engine hooks to know:
  - frame effects on frame entry: `shared/src/effects.ts` (`applyFrameEffects`)
  - hits: `shared/src/combat.ts` (collect, then apply in `resolveHits`; clone bodies have negative ids, see `isClone`)
  - statuses: `shared/src/status.ts` (+ `StatusKind` / `STATUS_KINDS` in schema.ts); stun hold is `enterStun` / `stunGate` in fighter.ts
  - projectiles: `shared/src/projectiles.ts`; rows and ripples already exist: `spawn.xStep` (px per projectile) and
    `spawn.delayStep` (ticks per projectile; an unarmed projectile is an inert marker and its ttl runs from the spawn)
  - any projectile with `rehit` re-hits a target every `rehit` ticks; re-hits never spend pierce
  - repeat-fire: travelling projectile specials repeat on their command's last button (`repeatButton` in fighter.ts)
- Tests (all must pass): `npm test`, `npm run build`, `npm run smoke`.
  - `shared/test/kits.test.ts`: keep exactly **one row per special**; replace the rows of moves you remove; update the
    count in `covers all N specials` and the per-fighter `commands` expectation.
  - `shared/test/damage-budget.test.ts`: tune your numbers into the bands. If the EV model cannot see a new mechanic, extend
    the model with a documented rule plus an anchor value in `the model sees what the sim does`. **Never widen the bands.**
  - Add a focused test file for your new mechanics (`shared/test/<fighter>.test.ts`), like `shared/test/echo.test.ts`.
- Client (cosmetic only, must not affect the sim):
  - statuses: `client/src/render/visuals.ts` `statusVisual` + `StatusView.ts`
  - projectiles: `projectileVisual` (shapes) + `ProjectileView.ts`; element look rules: `docs/CHARACTERS.md` table
  - new SimEvents: add a case to `client/src/net/smooth.ts` `keyOf` (required, it is exhaustive), and optionally
    `client/src/fx.ts` / `client/src/audio/sounds.ts`
  - check it renders: `?test=1&p1=<id>&p2=<id>` boots a local match; `window.__bf.place(id, x, z)` moves fighters.
- Docs: update your fighters in `docs/ROSTER.md` (kit table rows, budget table) and `docs/CHARACTERS.md` (Specials line).
- Commit on your branch with the attribution lines your session gives you. Do **not** push to `main` or merge.

## Groups

| Spec | Fighters | Builder |
|---|---|---|
| `group-1-pyra-rook-wren.md` | Pyra, Rook, Wren | Sonnet (data + small engine hooks) |
| `group-2-tide.md` | Tide | Sonnet (one new status) |
| `group-3-morrow-vesh.md` | Morrow, Vesh | Sonnet (data + small engine hooks) |
| `group-4-kael-brakka.md` | Kael, Brakka | Opus (air jumps, armor, landing shockwave, pull) |
| `group-5-sable.md` | Sable | Opus (parry timing, charged instant cut) |

## Expected merge overlap

Groups run in parallel, so expect small conflicts in shared lists (`STATUS_KINDS`, `SimEvent` union, `keyOf`,
`kits.test.ts` count). Keep additions in their own lines and append rather than reorder, so merges stay trivial.

## Later specs

| Spec | Scope | Builder |
|---|---|---|
| `combos-kael.md`, `combos-roster.md` | Combo system and the roster's strings | Opus (engine), Sonnet (data) |
| `signature-poses.md` | Each fighter's own combo and special poses (art in Sheet G of `docs/art/prompts/`), wired with the art | Sonnet (data) |
| `bosses.md` | Campaign bosses Malcor and Solstice: phases, boss knobs, kits, art | Opus (Part A engine), Sonnet (Parts B to D) |
