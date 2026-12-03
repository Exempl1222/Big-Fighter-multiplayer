# Phase 2 playtest notes (online netcode, 8 clients)

**Automated pass only; human online playtest pending.**

Method: `npm run netload` (tools/netload.mjs). It starts the real server (`server/src/main.ts`), one host bot, six joining bots (`server/src/bots.ts`) and one real Chromium page (vite preview of the client build, `?debug=1&join=CODE&server=…&lag=150&jitter=30&loss=0.02`), all in one room (8 seats, free-for-all, random fighters). Each bot is a real Colyseus client running the same `MatchSession` / `RollbackClient` / `ServerClock` / `TapAccumulator` sequence as the browser, with simulated lag (150 ms **one way**, so RTT about 300 ms, jitter +-30 ms, 2% message loss) in both directions. The browser plays with scripted random key presses. 60 s of match; Bot3 drops its socket at 20 s and the SDK reconnects it on its own. Then two extra 20 s passes with 8 bots and no browser at 50 ms and 100 ms. Every client goes through its own counting TCP proxy, so the bytes below are wire bytes (after permessage-deflate). Ran on a 4-core shared container with server + 7 bot processes + Chromium (software GL) all competing for CPU, so timings are pessimistic if anything.

Bots fight with the server-side AI for 40% of the time and wander otherwise: with pure AI fighting the 8-way free-for-all ended after about 37 s, which would have left the last 20 s of the test idle. In the final run 4 of 8 fighters were KO'd by 60 s and the match was still running.

## Numbers (main pass, 150 ms, run 2026-12-03)

| Check | Threshold | Measured | Result |
|---|---|---|---|
| Unrepaired desyncs | 0 | 0. Every client ends with `needsSnapshot` false; 175 confirmed-state checksums compared across clients (every 10th tick) with 0 disagreements; 0 server-checksum mismatches on any client | PASS |
| Server tick time p95 | < 10 ms | p95 1.32 ms, mean 0.38 ms, max 5.55 ms (1782 ticks; step + 8-way broadcast) | PASS |
| Down per client | <= 10 KB/s | 7.64 to 7.73 KB/s wire (all 8 clients); 59 KB/s uncompressed | PASS (see concerns) |
| Up per client | (none) | 1.7 to 1.9 KB/s wire | n/a |
| Reconnect to in sync | < 1 s | 424 ms (drop, SDK retry after 200 ms, `start` + snapshot, snapshot adopted, confirmed tick caught up) | PASS |
| Browser console errors | 0 | 0 | PASS |
| Match ran the full 60 s | (validity) | yes, all 8 clients | PASS |

Per client (rollbacks/s, max depth, resim ticks/s, mean depth, stalls):

| Client | roll/s | max depth | resim/s | mean depth | stalls (60 s) | stalls/s |
|---|---|---|---|---|---|---|
| Bot0 | 12.4 | 15 | 143.0 | 11.2 | 611 | 10.2 |
| Bot1 | 13.1 | 15 | 146.5 | 10.9 | 716 | 11.9 |
| Bot2 | 12.1 | 15 | 138.2 | 11.2 | 742 | 12.4 |
| Bot3 (dropped at 20 s) | 7.9 | 15 | 124.7 | 10.4 | 917 | 15.3 |
| Bot4 | 11.5 | 15 | 121.2 | 10.2 | 966 | 16.1 |
| Bot5 | 10.9 | 15 | 123.3 | 10.9 | 893 | 14.9 |
| Bot6 | 12.1 | 15 | 134.2 | 10.7 | 902 | 15.0 |
| Browser | 10.4 | 15 | 115.9 | 10.7 | 737 | 12.3 |

## Rulings R7 / R8 measurements

Definitions: a **stall** is a `tickLocal` call that did not advance the present because `present - confirmed >= maxRollback` (15). **Resim ticks** = ticks re-simulated by rebuilds of the present from the confirmed state (present tick minus confirmed tick at each rebuild; this is the real CPU cost, larger than the `maxDepth` stat). **Mean depth** = resim ticks per rebuild. Nothing was changed (`maxRollback` 15, input delay 1).

1. **Stalls at 150 ms**: 611 to 966 per client per 60 s (10 to 16 per second, i.e. a third to half of the 30 ticks/s). Max rollback depth was 15 on every client, so the cap is hit constantly. **But this is mostly the simulated 2% message loss, not latency**: a lost TickInputs leaves a gap in the confirmed stream that only the next periodic snapshot (up to 30 ticks later) repairs, and while the gap is open the present can run only 15 ticks past confirmed. A supplementary 25 s run at 150 ms with `loss=0` (same everything else) gave 8 to 34 stalls per client (0.3 to 1.4 per second), mean depth 12.3 to 12.7, max depth 15. So at 150 ms one-way without loss the cap is touched occasionally; with 2% loss it is the dominant effect. (On real WebSocket/TCP there is no loss, but there is head-of-line blocking after a packet loss, which looks similar to a bunched gap.)
2. **Re-simulated ticks per second and mean depth** (150 ms, loss 2%): 116 to 147 resim ticks/s per client (about 4 to 5x real time), mean depth 10.2 to 11.2, 7.9 to 13.1 rollbacks/s. Browser frame time did not suffer (below).
3. **Browser frame time** (requestAnimationFrame deltas over the 59 s match, headless Chromium, 960x540): mean 16.7 ms, p95 16.7 ms, max 33.3 ms, 0 frames over 50 ms (3561 frames). Headless rAF is capped at 60 Hz, so this shows "no frame over two vsyncs", not headroom beyond 60 fps.
4. **Bots-only passes, 20 s, 8 bots, jitter 30, loss 2%** (the same conditions as the main pass except latency):

| One-way lag | RTT | stalls per client (mean / max) | resim ticks/s (mean / max) | mean depth | max depth | down (wire, worst) |
|---|---|---|---|---|---|---|
| 50 ms | ~100 ms | 212 / 282 | 55.9 / 69.1 | 6.1 | 11 | 7.77 KB/s |
| 100 ms | ~200 ms | 196 / 252 | 79.9 / 97.3 | 8.3 | 14 | 7.81 KB/s |
| 150 ms (main pass, for comparison, 60 s) | ~300 ms | 611-966 per 60 s (~190-320 per 20 s) | 116-147 | 10.9 | 15 | 7.73 KB/s |

With `loss=0` the same passes gave 0 stalls for every bot at both 50 ms and 100 ms (mean depth 6.8 and 9.6, resim 80 and 117 ticks/s). So at 50 and 100 ms one-way the cap is never hit unless messages are lost; stalls there are again the gap-until-snapshot effect (about 10 per second at any latency, because the cost of a gap is capped at 15 ticks of present advance, regardless of RTT).

## Other findings

- **Bandwidth needed a server change.** First run: 59 KB/s down per client against a 10 KB/s limit. Cause: a snapshot (every 30 ticks) is about 73 KB of JSON with 8 fighters, of which about 8.6 KB per fighter is the 90-entry `history` array that Recall/Replay need. Fix (server only, no wire-format change, test first): enable permessage-deflate on the Colyseus WebSocket transport (off by default), threshold 512 bytes so the tiny TickInputs/checksum messages stay uncompressed, no context takeover. Snapshots then cost about 2.5 KB early in a match, and wire down is about 7.7 KB/s per client (uncompressed it stays 59 KB/s, reported as "app dn" in the netload table). The margin to the 10 KB/s limit is 23%; as fighters' histories diversify and KOs/projectiles accumulate the snapshots will compress less well, and it is the dominant term. If it grows, the next steps are a shorter snapshot history or a delta snapshot.
- **Reconnect**: 424 to 432 ms in the four full runs with the final bots, 351 to 481 ms in earlier two-bot trial runs. The simulated loss is paused for the reconnect handshake in the bots (a TCP connection cannot lose the resync messages). With loss left on, one run took 1212 ms because a lost resync message waited for the next periodic snapshot; reorder from the client's `LagSim` can do the same (a tick overtakes the resync snapshot and is skipped), so the bots deliver in order, as TCP does. The browser's `?lag=` uses the client `LagSim`, which can reorder under jitter, so a browser reconnect under `?lag` can occasionally take about 1.2 s; that is a test-tool artefact, not real-network behaviour.
- **Server tick**: p95 about 1.3 to 1.6 ms across all passes, compression included (deflate runs on the zlib thread pool, not in the tick).
- **Determinism**: 0 checksum mismatches on any of 8 clients in all runs (every run, up to 177 cross-client checksums per run), including across the reconnect and 2% message loss.

## Feel observations (browser, automated session)

No human played this; these are what the automated browser run shows.

- The status line reads `ping 318 ms  rollbacks 4.0/s` on the HUD at 150 ms lag (the SDK ping plus twice the simulated lag), and at the 60 s mark 4 of 8 fighters were already KO'd with the match still going (screenshot below).
- The scripted browser player kept attacking and moving the whole time; the fighter was always controllable and no frame took more than two vsyncs.
- What a person would feel is the 12 to 15 ticks (400 to 500 ms) of predicted-ahead world at 150 ms: the local fighter is instant, but remote fighters get corrected as their real inputs arrive (mean 10 rollbacks per second with 8 players). The smoothing keeps the corrections from teleporting, but whether that reads as fair is exactly what the human playtest has to answer.
- Stall behaviour under loss (10+ per second above) would feel like the local fighter hitching for a few ticks; that cannot be judged from screenshots.

## Screenshots

- `img/p2-lobby.png`: the browser in the 8-seat lobby (7 bots ready, browser about to ready up).
- `img/p2-match-early.png`: 8 fighters at about 8 s.
- `img/p2-match-after-reconnect.png`: about 26 s, after Bot3 dropped and came back.
- `img/p2-match-late.png`: about 55 s, 4 fighters KO'd, HUD shows ping and rollbacks/s.

## Still open

- Human online playtest (two or more people, real network, room code) is the actual Phase 2 exit; nothing here replaces it.
- Controller decisions (reported, not acted on): `maxRollback` 15 vs the 150 ms mean depth of 11 to 12.7; recovering from a lost TickInputs without waiting up to 1 s for the periodic snapshot (for example a client-requested snapshot when a gap persists); snapshot size headroom.
