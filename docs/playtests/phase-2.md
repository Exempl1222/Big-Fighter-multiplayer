# Phase 2 playtest notes (online netcode, 8 clients)

**Automated pass only; human online playtest pending.**

Method: `npm run netload` (tools/netload.mjs). It starts the real server (`server/src/main.ts`), one host bot, six joining bots (`server/src/bots.ts`) and one real Chromium page (vite preview of the client build, `?debug=1&join=CODE&server=…&lag=150&jitter=30&loss=0.02`), all in one room (8 seats, free-for-all, random fighters). Each bot is a real Colyseus client running the same `MatchSession` / `RollbackClient` / `ServerClock` / `TapAccumulator` sequence as the browser, with simulated lag (150 ms **one way**, so RTT about 300 ms, jitter +-30 ms, 2% message loss) in both directions. The browser plays with scripted random key presses. 60 s of match; Bot3 drops its socket at 20 s and the SDK reconnects it on its own. Then two extra 20 s passes with 8 bots and no browser at 50 ms and 100 ms. Every client goes through its own counting TCP proxy, so the bytes below are wire bytes (after permessage-deflate). Ran on a 4-core shared container with server + 7 bot processes + Chromium (software GL) all competing for CPU, so timings are pessimistic if anything.

Bots fight with the server-side AI for 40% of the time and wander otherwise: with pure AI fighting the 8-way free-for-all ended after about 37 s, which would have left the last 20 s of the test idle. In the final run 4 of 8 fighters were KO'd by 60 s and the match was still running.

## Numbers (main pass, 150 ms, run 2026-12-03)

| Check | Threshold | Measured | Result |
|---|---|---|---|
| Unrepaired desyncs | 0, with >= 100 cross-client checksums compared and no mismatch episode longer than 3 s | 0. `needsSnapshot` sampled through the whole run on all 8 clients (bots every loop turn, browser every 100 ms): 0 episodes, 0 server-checksum mismatches; 176 confirmed-state checksums compared across clients (every 10th tick), 0 disagreements | PASS |
| Server tick time p95 | < 10 ms | p95 1.34 ms, mean 0.35 ms, max 6.24 ms (1782 ticks; step + 8-way broadcast) | PASS |
| Down per client | <= 10 KB/s | 7.70 to 7.80 KB/s wire (all 8 clients); 60 KB/s uncompressed | PASS (see findings) |
| Up per client | (none) | 1.7 to 1.9 KB/s wire | n/a |
| Reconnect, server rejoin to in sync (gate) | < 1 s | 512 ms | PASS |
| Reconnect, drop to in sync (total, reported) | (not gated) | 866 ms | n/a |
| Browser console errors | 0 | 0 | PASS |
| Match ran the full 60 s | (validity) | yes, all 8 clients | PASS |

**How the reconnect is measured (ruling R11).** The dropped bot connects through its own proxy that adds the full 150 ms one-way latency in each direction to every byte, so the reconnect path (SDK retry timer, WebSocket upgrade, token exchange, resent `start`) pays the same latency as the match traffic. (a) drop to in sync = socket closed until the new client has adopted the resync snapshot and its confirmed tick equals the newest tick received (866 ms; includes the SDK's 200 ms retry delay and two handshake round trips). (b) server rejoin to in sync = from the server's `onReconnect` (wall clock, read from the server) until the same point (512 ms: the snapshot's one-way trip, the lagged ticks behind it, and the jitter). The < 1 s gate applies to (b), because handshake round trips are a transport cost no netcode can remove; (a) is printed beside it so the whole cost stays visible. A real browser through `?lag=` would see (a) a little higher than 866 ms in the worst case since that tool delays only match messages, not the handshake.

Per client (rollbacks/s, max depth, resim ticks/s, mean depth, stalls):

| Client | roll/s | max depth | resim/s | mean depth | stalls (60 s) | stalls/s |
|---|---|---|---|---|---|---|
| Bot0 | 12.6 | 15 | 146.3 | 11.4 | 647 | 10.8 |
| Bot1 | 12.9 | 15 | 148.9 | 11.3 | 672 | 11.2 |
| Bot2 | 12.3 | 15 | 143.6 | 11.3 | 794 | 13.2 |
| Bot3 (dropped at 20 s) | 8.1 | 15 | 132.4 | 10.4 | 813 | 13.6 |
| Bot4 | 11.6 | 15 | 126.5 | 10.6 | 1014 | 16.9 |
| Bot5 | 11.6 | 15 | 125.6 | 10.4 | 966 | 16.1 |
| Bot6 | 11.7 | 15 | 128.5 | 10.5 | 980 | 16.3 |
| Browser | 12.0 | 15 | 134.0 | 10.9 | 600 | 10.0 |

## Re-run after the final-review fixes (R5b, R7, R10; same method)

`maxRollback` 20, ordered lossless downstream lag, upstream-only loss, silence-based neutral input, data-version check. All gates passed again: unrepaired desyncs 0 (0 disagreements in 178 compared ticks); server tick p95 1.32 ms; down 7.56 KB/s worst; reconnect gate 487 ms rejoin to in sync (842 ms drop to in sync); 0 browser console errors; browser frame time mean 16.7 ms, p95 16.8 ms, max 49.9 ms (0 frames over 50 ms).

At 150 ms one-way every client now shows 0 stalls (the one exception is the dropped bot, 13 stalls around its reconnect), max rollback depth 16 to 17 (cap 20), mean depth 12.4 to 12.9, 10 to 16 rollbacks/s and 154 to 212 resim ticks/s. Without downstream loss the stall counts in the older tables below are gone, as predicted, and the remaining cost is the plain 150 ms prediction depth. The 50 ms and 100 ms bot passes: 0 stalls, mean depth 6.8 and 9.8, max depth 11 and 14, resim 77 and 117 ticks/s.

## Rulings R7 / R8 measurements (first run, before the fixes)

Definitions: a **stall** is a `tickLocal` call that did not advance the present because `present - confirmed >= maxRollback` (15). **Resim ticks** = ticks re-simulated by rebuilds of the present from the confirmed state (present tick minus confirmed tick at each rebuild; this is the real CPU cost, larger than the `maxDepth` stat). **Mean depth** = resim ticks per rebuild. The numbers below were measured with `maxRollback` 15 and input delay 1. Ruling R7 (final review) then raised the default `maxRollback` to 20 (input delay stays 1) so the cap is touched less often at 150 ms; the tables in this section are from that first run (old cap, downstream loss on); see the re-run section above for the current numbers.

1. **Stalls at 150 ms**: 600 to 1014 per client per 60 s (10 to 17 per second, i.e. a third to half of the 30 ticks/s). Max rollback depth was 15 on every client, so the cap is hit constantly. **But this is mostly the simulated 2% message loss, not latency**: a lost TickInputs leaves a gap in the confirmed stream that only the next periodic snapshot (up to 30 ticks later) repairs, and while the gap is open the present can run only 15 ticks past confirmed. A supplementary 25 s run at 150 ms with `loss=0` (same everything else) gave 8 to 34 stalls per client (0.3 to 1.4 per second), mean depth 12.3 to 12.7, max depth 15. So at 150 ms one-way without loss the cap is touched occasionally; with 2% loss it is the dominant effect. (On real WebSocket/TCP there is no loss, but there is head-of-line blocking after a packet loss, which looks similar to a bunched gap.)
2. **Re-simulated ticks per second and mean depth** (150 ms, loss 2%): 126 to 149 resim ticks/s per client (about 4 to 5x real time), mean depth 10.4 to 11.4, 8.1 to 12.9 rollbacks/s. Browser frame time did not suffer (below).
3. **Browser frame time** (requestAnimationFrame deltas over the 59 s match, headless Chromium, 960x540): mean 16.7 ms, p95 16.8 ms, max 33.4 ms, 0 frames over 50 ms (3557 frames). Headless rAF is capped at 60 Hz, so this shows "no frame over two vsyncs", not headroom beyond 60 fps.
4. **Bots-only passes, 20 s, 8 bots, jitter 30, loss 2%** (the same conditions as the main pass except latency):

| One-way lag | RTT | stalls per client (mean / max) | resim ticks/s (mean / max) | mean depth | max depth | down (wire, worst) |
|---|---|---|---|---|---|---|
| 50 ms | ~100 ms | 171 / 312 | 59.8 / 73.1 | 6.1 | 11 | 7.95 KB/s |
| 100 ms | ~200 ms | 234 / 355 | 79.6 / 96.2 | 8.4 | 14 | 7.80 KB/s |
| 150 ms (main pass, for comparison, 60 s) | ~300 ms | 600-1014 per 60 s (~200-340 per 20 s) | 126-149 | 10.9 | 15 | 7.80 KB/s |

With `loss=0` the same passes gave 0 stalls for every bot at both 50 ms and 100 ms (mean depth 6.8 and 9.6, resim 80 and 117 ticks/s). So at 50 and 100 ms one-way the cap is never hit unless messages are lost; stalls there are again the gap-until-snapshot effect (about 10 per second at any latency, because the cost of a gap is capped at 15 ticks of present advance, regardless of RTT).

## Other findings

- **Bandwidth needed a server change.** First run: 59 KB/s down per client against a 10 KB/s limit. Cause: a snapshot (every 30 ticks) is about 73 KB of JSON with 8 fighters, of which about 8.6 KB per fighter is the 90-entry `history` array that Recall/Replay need. Fix (server only, no wire-format change, test first): enable permessage-deflate on the Colyseus WebSocket transport (off by default), threshold 512 bytes so the tiny TickInputs/checksum messages stay uncompressed, no context takeover. Snapshots then cost about 2.5 KB early in a match, and wire down is about 7.7 KB/s per client (uncompressed it stays 59 KB/s, reported as "app dn" in the netload table). The margin to the 10 KB/s limit is 23%; as fighters' histories diversify and KOs/projectiles accumulate the snapshots will compress less well, and it is the dominant term. If it grows, the next steps are a shorter snapshot history or a delta snapshot.
- **Reconnect**: gated figure (rejoin to in sync) 512 ms, total 866 ms in the final run with the handshake latency modelled (figures from before the lag simulator change below). With loss left on, an earlier run took 1212 ms because a lost resync message waited for the next periodic snapshot, and an out-of-order tick can overtake the resync snapshot and be skipped. Final review ruling R10 fixed the tool, not the netcode: the lag simulator (`OrderedLag`, client/src/net/lagsim.ts, used by both the browser's `?lag=` and the bots) now models each direction as one ordered stream shared by all message types (tick, checksum, snapshot, start, seat, lobby), like a TCP connection: downstream (server to client) is lossless and never reorders, only the upstream inputs are lossy (they carry redundant frames). The simulated 2% loss therefore no longer drops server messages, which also removes the gap-until-snapshot stalls that dominated the stall counts above; the stall and reconnect figures in this file were measured with the old downstream loss and are pessimistic compared with what the current tool produces.
- **Server tick**: p95 about 1.3 to 1.5 ms across all passes, compression included (deflate runs on the zlib thread pool, not in the tick).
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

## Known limits (accepted for the Phase 2 PR)

- **Snapshot size**: a periodic snapshot is about 73 KB of JSON raw with 8 fighters, about 7.8 KB/s per client on the wire after permessage-deflate (limit 10 KB/s). It compresses worse as matches diversify. On-demand snapshots (a client asks when it detects a gap or mismatch) and a smaller history are planned.
- **Inputs are forwarded only at tick**: the server relays each seat's input to the others in the TickInputs of the tick it applies to, so a remote player's input reaches me one tick-interval plus latency after it is sent. Provisional forwarding (relay inputs as they arrive) is planned after the human playtest shows whether it is needed.
- **`server/src/bots.ts` imports `client/src/net`** (OrderedLag, ServerClock, TapAccumulator, MatchSession) so the bots run the browser's exact code. Move that code to `shared/` or a neutral package before the Phase 6 build.

## Still open

- Human online playtest (two or more people, real network, room code) is the actual Phase 2 exit; nothing here replaces it.
- Controller decisions: `maxRollback` was 15 against a 150 ms mean depth of 11 to 12.7 and is now 20 (R7), to be judged in the human playtest; recovering from a lost TickInputs without waiting up to 1 s for the periodic snapshot (for example a client-requested snapshot when a gap persists); snapshot size headroom.
