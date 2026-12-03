# Phase 1 playtest notes

**Automated pass only; human playtest pending.**

Method: a scripted Playwright (headless Chromium, 960x540, deviceScaleFactor 1) playthrough drove the real keyboard against `vite preview` with `?test=1`, reading `window.__bf.world` for assertions and taking screenshots. The script is scratch and not committed. A single human cannot judge "feel", so the Phase 1 exit question (is it fun enough to put online?) is still open.

## Checklist results

| Item | Result |
|---|---|
| Walk | PASS. Hold D 500 ms moves P1 x 400 -> 460 (walkX 4 x 15 ticks). Holding S moves z at walkZ. |
| Run | PASS. Double-tap D then hold enters `run` (x +116 in 400 ms). See bug 1. |
| Jump | PASS. Mid-air y = 35 at 120 ms, lands back at y = 0. |
| Defend | PASS. Holding L gives state `defend`, no movement. |
| 3-hit combo | PASS with correct timing. Taps at 0 / 230 / 560 ms give attack1 -> attack2 -> attack3, damage 25 + 30 + 45 and Brakka is knocked down (`fall` -> `lying`). See feel issue 2. |
| Kael D>A dashPalm | PASS. MP 300 -> 227.5 (data cost 75; measured delta includes regen), P1 moves forward. |
| Kael D^A spinKick | PASS. Fires, P1 leaves the ground, MP drops by about 100 (data cost 100; measured deltas include regen). |
| Brakka DvA groundSlam | PASS. Fires, MP 300 -> 203. |
| Brakka D>A shoulderCharge | PASS. Fires, MP 300 -> 228. |
| Special with too little MP | PASS. D>A at 5 MP does nothing and no plain attack leaks out. |
| Crate pick / throw / knockdown | PASS. Attack next to crate 0 picks it up (held, drawn above head); attack again throws it; it hits Brakka for 60 and knocks him down. |
| KO banner | PASS. P2 at 20 HP killed: `KAEL WINS` banner plus "Press Enter to restart" (and `BRAKKA WINS` the other way). |
| Enter restart | PASS. New world: tick restarts, HP 500 / 600, banner hidden. |
| Blur mid-hold | PASS. Dispatching `blur` while D is held stops P1 at once and it stays put (x identical 100 ms and 500 ms later) with the key still physically down. `visibilitychange` to hidden behaves the same. |
| No fast-forward | PASS. 30 ticks per second measured after the blur. |
| Console errors | None. |

## Bugs and feel issues seen

1. **Run never stops on key release (sim, left unchanged).** After double-tap, `run` continues with no keys held (x kept advancing 90 px in 300 ms after releasing D) until the opposite direction, defend, jump or attack is pressed. The existing locomotion tests assert this on purpose ("runs with no keys held"), so I did not change it. It is probably not what a human expects (LF-style games stop on release) and it makes the fighter slide off screen if you let go. Decision needed from the human playtest: stop the run when the direction is released? If so, update `locomotion.test.ts` ("double-tap right enters run", "dash jump keeps run vx").
2. **Combo input window is tight.** `chainQueued` is cleared when the next move starts, so presses made early in attack1 are all absorbed by one queued chain. Mashing at about 150 ms intervals only gives attack1 -> attack2; spacing taps about 230 ms (during attack1) and again during attack2 gives all three. Slower taps (370 ms, after attack1 ends) restart attack1 each time. Consider buffering a press made in the last few ticks of the move, or allowing the queue to be set again after the chain starts.
3. **Camera cannot keep both fighters in view when far apart.** The stage is 1600 wide and the screen 960, so fighters more than 960 px apart cannot both be visible (the camera follows the midpoint). Not an issue from the spawn positions (800 apart).
4. Fighters are small on a 960x540 canvas (about 90 px tall); consider zooming the camera or raising `rigScale`.
5. Held crates float above the head with a visible gap (crate y = holder y + hurtbox height, drawn bottom-up). Reads fine, but could sit lower.

## Tuning numbers worth revisiting

- Special MP costs, data values: Kael dashPalm 75 and spinKick 100 versus Brakka groundSlam 100 and shoulderCharge 75 (measured deltas include regen); MP regen 0.5 per tick (15 per second) means a special every 5-6 seconds. Check this feels like a resource, not a free spam.
- Crate: 60 damage, knockback [8, 7], fall 100 (always knocks down) is stronger than any 3-hit combo (100 total). Possibly too strong for a pickup that spawns twice.
- Combo damage: Kael 25 / 30 / 45 against 600 HP Brakka is 17 percent per combo; Brakka 30 / 36 / ? against 500 HP Kael. Matches last roughly 6 to 8 combos, check pace.
- `DOUBLE_TAP_TICKS` 8 (267 ms) and `COMMAND_WINDOW_TICKS` 12 (400 ms) were reliable with scripted 30 ms holds; real hands may need more.

## Screenshots (in `docs/playtests/img/`)

- `combo.png`: Kael (teal) has just landed attack3; Brakka (brown) lies knocked down in front of him, Brakka's HP bar (top right) is down to about 74 percent, Kael's MP bar full. Both crates sit on the ground to the right with shadows.
- `crate-held.png`: Kael holding a crate above his head after picking it up (MP bar low from earlier specials), Brakka idle to the right, second crate on the ground. Limb joints now show discs and read as connected.
- `ko-banner.png`: "KAEL WINS" with "Press Enter to restart" over the sky area, Brakka lying on the ground with an empty HP bar.
