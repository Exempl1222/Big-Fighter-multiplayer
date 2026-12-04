# Phase 4 playtest notes (arena mode)

**Automated pass only; a human online playtest is still pending.**

## Exit test: a full 8-player match online, start to finish

Method: `NETLOAD_FULL=1 npm run netload` (tools/netload.mjs, full-match mode). It runs the real server, a host bot that sets the **four-teams preset, 3 stocks, 3-minute limit**, six joining bots, and one real Chromium page. Everything runs at 150 ms one-way lag, ±30 ms jitter and 2% loss, the same as Phase 2. Bots fight 70% of the time and wander otherwise; the browser plays with scripted random keys. The test plays until the browser reaches the results screen. It then compares results, has the browser choose Rematch, and checks the room comes back as a lobby. Each client goes through its own counting TCP proxy, so the bandwidth figures are wire bytes.

Run 2 of 2, 2026-12-04 (run 1 gave the same verdicts: a team win at 117.8 s):

| Check | Measured | Result |
|---|---|---|
| Match ends with a server result | Last team standing at tick 3512 (117.1 s), team 0 wins | PASS |
| Every client got the same server result | 7/7 bots and the browser, byte-identical JSON | PASS |
| Every client's **own confirmed world** reached the same result as the server | 7/7 bots and the browser | PASS |
| Unrepaired desyncs | 0 clients, 0 mismatch episodes | PASS |
| Browser console errors | 0 | PASS |
| Rematch | Browser back in the lobby; all 7 bots saw an 8-seat lobby | PASS |
| Down per client (wire) | 7.31 KB/s for every client (limit 10); 62.7 KB/s uncompressed | PASS |

Rollback numbers are in line with Phase 2: about 18 to 19 rollbacks/s per client, max depth 17 to 18, mean re-simulation depth about 12.8 ticks, 0 stalls.

## Unit and integration coverage added

- `shared/test/arena.test.ts` (21 tests): stocks, respawn timing and invulnerability, safest spawn, KO credit, single-life behaviour matching Phase 2, time limit, standings, ties, damage dealt, and snapshot round-trips mid-respawn and after the result.
- `shared/test/bot.test.ts` (5 tests): the bot never touches world state; targeting skips KO'd and invulnerable fighters; a headless 8-bot, 3-stock FFA ends at about 103 s (seed 11) with the same result for the same seed; hard bots beat easy bots 9 times in 10 seeded 1v1s.
- `server/test/room.test.ts` (5 new tests, 1 rewritten): host-only rules with server-side clamping, fill bots, presets, the 2-teams rule, rules in MatchStart, ready cleared on a rules change, a leaver replaced by a bot, a results broadcast equal to an independent replay of the relayed inputs, and rematch (seats and rules kept, room unlocked, fresh seed).
- `client/test` (new and updated tests): lobby helpers, outcome text, stock-loss vs final-KO toasts, and the results table.

## Screenshots

- `img/p4-lobby-host.png`: host view with the rules row (2 teams, 3 stocks, 3:00, hard bots) and team colour bars.
- `img/p4-match-teams.png`: 8 fighters in 2 teams: timer, stock pips, team rings, "respawn 3" on a KO'd panel.
- `img/p4-results.png`: results after a 1-life FFA (Morrow wins, 3 KOs).
- `img/p4-rematch-lobby.png`: the same room back in the lobby after Rematch, rules kept.
- `img/p4-netload-*.png`: lobby, mid-match (150 ms lag), results and rematch from the exit test.

## Findings and known limits

- **Fixed: the netload stats request shut the server down.** Colyseus treats `SIGUSR2` (like SIGINT and SIGTERM) as a graceful-shutdown signal, and netload used it to ask for tick stats 0.6 s before the end of a run. Every room closed, and the browser's reconnect attempt logged a console error that failed the Phase 2 check. The measurements were unaffected because they are taken before that point. Stats are now requested over the server's stdin. Phase 2 `npm run netload` after the fix, 2026-12-04: every check PASS (0 desyncs over 1786 ticks, server tick p95 1.39 ms, 7.91 KB/s worst, rejoin in sync in 501 ms, 0 console errors).

- **One stage, crowded.** Eight fighters with respawns on the 1,600 px training yard bunch up; the safest-spawn rule helps, but Phase 3 stages are needed for variety.
- **The bots are simple.** They chase, attack and sometimes cast specials; hard bots also guard. That fills seats, but a bot-heavy match feels samey. Phase 5a's in-sim AI is the fix; `botInput()` is the swap point.
- **Rematch moves everyone.** Anyone choosing Rematch returns the whole room to the lobby (other players follow from their results screen). That is simple and predictable, but a player still reading the table gets moved.
- **Task 8 (local arena vs bots) skipped** for this pass, as the plan allows. Local versus is unchanged: single life, 2 players.
- **Debug hooks:** `window.__bfConfirmedResult` and `window.__bfResults` exist only with `?debug=1` or in dev builds (used by netload).

## Still open

- A human online playtest: 2 or more people, a real network, team mode, a rematch.
- Tuning: whether 3 stocks / 3 minutes is the right default once humans play (the bots end a 4-team match in about 2 minutes).
