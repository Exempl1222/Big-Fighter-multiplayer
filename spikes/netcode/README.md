# Netcode spike (Colyseus 0.18, 8 clients)

Throwaway. Not imported by game code.

Run: `npm run spike:server -w server` (port 2567, room `spike`), then
`npm run spike:bots -w server -- --clients 8 --seconds 20`.
Eyeball page: `npm run spike:page -w server` then open http://localhost:5174/ in two tabs (arrow keys).

## Result (localhost, 8 bots, 20 s, 30 Hz sim, 20 Hz patch)

```
joined 8/8 clients
clients=8 p50=50.1ms p95=51.0ms max=52.8ms samples=3024
```

Thresholds (p95 <= 75 ms, max <= 150 ms) met; gap matches the 50 ms patch interval.
Two Playwright-driven tabs: both saw both boxes; holding Right+Down in tab A for 1 s moved
A's box by (+124, +124) px (~30 ticks x 4 px) and tab B's view was identical.

Finding: Colyseus 0.18 carries 8 clients at 30 Hz sim / 20 Hz patch on localhost with
essentially no jitter beyond the patch interval. This is loopback only; no latency, loss or
CPU-load testing was done.

## 0.18 API surprises (for Phase 2)

- Server bootstrap: `defineServer({ rooms: { spike: defineRoom(SpikeRoom) } })` + `listen(server, port)` from `@colyseus/tools`; `Room`, `defineRoom`, `defineServer` come from `colyseus`. No `new Server().define()`.
- Schema: use the declarative `schema({...}, 'Name')` with `t.float32()`, `t.map(Box)` (from `@colyseus/schema`); avoids decorators/`experimentalDecorators` under tsx.
- Room state is a class field (`state = new SpikeState()`), not `setState()`; `patchRate` and `maxClients` are also plain fields.
- Client: `new Client(url).joinOrCreate('spike')`; `room.onStateChange(cb)` fires once per patch (used for gap timing). Join is HTTP (fetch) matchmaking then WebSocket, so a missing server shows as `fetch failed`.
- The SDK is a workspace dep of `@bf/server`; the Vite page resolves it from the root node_modules.
- `window.__boxes` / `window.__me` are debug hooks in index.html for Playwright.
