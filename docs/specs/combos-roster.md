# Combo designs for the other nine fighters (design only, nothing built)

Template: `docs/specs/combos-kael.md` (shipped). Engine hooks exist: `MoveDef.cancel`, `MoveDef.branches`, the juggle cap.
Numbers below are starting values. The tests are the gate, same as Kael. **Play Kael first**; any change to the template
(recovery, cancel frames, juggle cap) lands here before anyone builds.

## Template rules (every fighter)

- **Three branch moves** (up, down, forward) off `attack1` or `attack2`, plus the default A A A. Vesh gets a fourth route
  because rushdown is his identity.
- **One payoff cancel**: the best hit-confirm into a special (usually the signature). Cancel windows start on the hit
  frame. `attack1` cancels into 1 to 2 cheap specials, `attack2` into 2 to 3. `attack3` and every branch move never cancel,
  so strings cannot loop.
- **Budget** (Kael's rule, in `damage-budget.test.ts`): a cancel route is at most 1.2x the default string, a branch route
  at most 1.0x. Cancels cost MP, so they are earned, not free.
- **Each branch has a different job**: launcher, pusher (spacing), trip (low, knockdown), status setter. No fighter gets
  two routes with the same job.
- **Juggle role is named per fighter** (table below). The cap (4 air hits) means a juggle is a reward, not a kill. A route
  that needs a juggle to work must have a test that lands it.
- **Launchers get a jump cancel** (`cancel: { from: <hit frame>, into: [], jump: true }`, shipped on Kael's Rising Knee): once the move connects, a Jump press leaves it for a jump at once (also latched through hit-stop). Without it a jump pressed during the wind-up or recovery is lost, because presses only count on the tick they happen. Every juggle-starter branch in the tables below gets one. **Specials can carry the same jump-only cancel** (Kael Updraft and Cyclone, Pyra Phoenix Rise, Sable Rising Edge; Vesh's were pulled after the balance check), never a cancel into another special. **Long Attack-button wind-ups carry `jumpOut`** (a feint: Jump leaves the wind-up before anything fires, MP is not refunded; Brakka's three armored specials). See `docs/MOTION-AUDIT.md`.
- **Recovery is the cost.** Kael's Rising Knee only works with a 3-tick recovery, so a launcher that chases must be
  fast and a safe launcher must not chase. Pick one per move.
- **No new engine code expected.** Branch moves are normal moves (they can `spawn` projectiles and apply a hit `status`).
  One status per hit, as built.

## Juggle roles

| Fighter | How the juggle works |
|---|---|
| Pyra, Wren, Morrow, Rook | Projectile follow-up: launch, then a cancel-free special (arrows, ember, orbs, wrench) hits the airborne target |
| Sable | Launcher special (Rising Edge) then a jump attack |
| Vesh | Cross-up: launch, Shade Step behind the target, Night Mark payoff |
| Tide | Freeze then shatter, not a juggle (the second hit knocks down for +30) |
| Brakka | No juggle. Grab, throw, landing shock replaces it |
| Echo | Playback of a copied move as the ender |

## Fighters

### Pyra (burst, fire). Idea: burn, then ignite
Basics 25 / 30 / 45 (launcher, kb [4,10]).
| Route | Input | Move | Job |
|---|---|---|---|
| Flare Kick | A A, forward + A | 28 dmg, applies burn 60 ticks, kb [4,2] | status setter |
| Cinder Sweep | A A, down + A | low box, `ignite` 20: consumes burn for bonus damage | trip + payoff |
| Rising Flare | A, up + A | short launcher, 3-tick recovery | juggle starter |
Cancels: `attack1` into Ember Volley; `attack2` into Ember Volley, Inferno Dive. Payoff: Flare Kick then Cinder Sweep.

### Brakka (grappler, earth). Idea: hit-confirm into the grab
Basics 30 / 36 / 54 (launcher). Slow, armored specials.
| Route | Input | Move | Job |
|---|---|---|---|
| Shoulder Charge | A A, forward + A | 12-tick armored advance, 40 dmg, small push | closes space |
| Headbutt | A, up + A | 25 dmg, `stun` 20 ticks | setup for the grab |
| Stomp | A A, down + A | 30 dmg, trip | knockdown for okizeme |
Cancels: `attack2` into Avalanche Grab (the payoff, 90 MP). `attack1` none: his basics stay honest.

### Morrow (mage, arcane). Idea: poke, then orbs
Basics 25 / 30 / 45. Fragile (420 HP), so his routes are short.
| Route | Input | Move | Job |
|---|---|---|---|
| Staff Lift | A, up + A | short launcher, 3-tick recovery | juggle starter |
| Arc Bolt | A A, forward + A | small straight projectile, 18 dmg, kb [3,0] | spacing |
| Rune Trip | A A, down + A | low staff sweep, 22 dmg, trip | setup for Glyph Trap |
Cancels: `attack1` into Seeker Orbs; `attack2` into Seeker Orbs, Force Wave (escape), Glyph Trap. Payoff: Staff Lift then Orbs.

### Rook (summoner, clockwork). Idea: basics buy time for the turret
Basics 30 / 18 / 54 (launcher). `attack2` is weak by design.
| Route | Input | Move | Job |
|---|---|---|---|
| Wrench Swing | A A, forward + A | 40 dmg, push 80 | spacing |
| Gear Trip | A A, down + A | low, 20 dmg, trip | setup |
| Bolt Jab | A, up + A | quick launcher, 30 dmg | juggle starter |
Cancels: `attack1` into Wrench Toss; `attack2` into Wrench Toss, Steam Vent (the payoff: guaranteed big knockback). Turret
follow-up is the juggle: launch, then the turret shoots the airborne target.

### Sable (swordsman, steel). Idea: precise, big payoff
Basics 25 / 30 / 45. Has Perfect Guard.
| Route | Input | Move | Job |
|---|---|---|---|
| Lunge | A A, forward + A | long-reach thrust, 35 dmg, kb [5,1], 4-tick recovery | pusher |
| Rising Slash | A, up + A | launcher, 3-tick recovery | juggle starter |
| Ankle Cut | A A, down + A | low blade, 28 dmg, trip | setup |
Cancels: `attack1` into Crescent Slash; `attack2` into Crescent Slash, Rising Edge, **Iaido (150 MP, the payoff)**.

### Tide (control, water). Idea: freeze, then shatter
Basics 25 / 30 / 45 (heavy push, kb [10,3]).
| Route | Input | Move | Job |
|---|---|---|---|
| Tide Push | A A, forward + A | 30 dmg, `slow` 60 | pusher |
| Splash Sweep | A A, down + A | low, 22 dmg, `slow` | trip |
| Spout | A, up + A | short launcher | juggle starter |
Cancels: `attack1` into Undertow; `attack2` into Undertow, Ice Wall, **Ice Pillars (freeze, the payoff)**. Any attack on a
frozen target shatters it (+30, knockdown): Pillars cancel then a basic is Tide's real combo.

### Vesh (rushdown, shadow). Idea: cross-ups
Basics 20 / 15 / 50 (launcher). Fastest basics, so four routes.
| Route | Input | Move | Job |
|---|---|---|---|
| Shadow Lunge | A, forward + A | 4-tick dash claw, 22 dmg | closes space |
| Low Claw | A A, down + A | low, 18 dmg, trip | setup |
| Rising Claw | A, up + A | launcher, 3-tick recovery | juggle starter |
| Wraith Rake | A A, forward + A | 3 quick hits of 10 | pressure |
Cancels: `attack1` into Umbral Claw, **Shade Step (cross-up: teleports behind the target, then keep attacking)**; `attack2`
into Umbral Claw, Night Mark, Shadow Bind. Payoff: Night Mark then any hit is x1.5.

### Wren (archer, forest). Idea: hit, step back, shoot
Basics are short bow bashes (damage comes from the signature-weapon box). Fragile.
| Route | Input | Move | Job |
|---|---|---|---|
| Point Blank | A A, forward + A | arrow at 2 px range, 35 dmg, kb [5,2] | pusher |
| Bow Upper | A, up + A | launcher, 3-tick recovery | juggle starter |
| Hook Trip | A A, down + A | low, 20 dmg, trip | setup for Snare Arrow |
Cancels: `attack1` into Volley; `attack2` into Volley, Snare Arrow, **Retreat Shot (hit then back away, the payoff)**.

### Echo (mimic, glitch). Idea: the copied move is the ender
Basics 25 / 15 / 45. `attack2` is weak by design.
| Route | Input | Move | Job |
|---|---|---|---|
| Glitch Jab | A A, forward + A | 30 dmg, kb [4,1] | pusher |
| Static Sweep | A A, down + A | low, 22 dmg, trip | setup |
| Skip | A, up + A | short launcher | juggle starter |
Cancels: `attack1` into Sample (30 MP, cheap catch); `attack2` into Sample, **Playback (replays the copy as the ender)**, Bass Drop.
Risk: Playback with nothing stored fires the fallback projectile, so the payoff is empty.

## Bosses (concept only, specs after the roster template)
- **Heavy ranged/teleport boss:** large HP, 3 to 4 projectile specials, one teleport, armored startups. Uses cancels from
  basics into projectiles (a barrage). Never juggled past the cap: bosses take half damage after 2 air hits.
- **Fire-and-ice boss:** both elements active at once. Left side fire (burn), right side ice (freeze). The string order
  is ice then fire: the freeze is shattered by the next fire hit (+30, knockdown). Needs a fair telegraph and a blockable
  freeze, or it is a stun-lock. One status per hit.
- Both live beside the Hollowed bosses in `data/campaign/campaign.json` and are unpickable at first.

## Roll-out and risks
- Build in the existing groups: 1 (Pyra, Rook, Wren), 2 (Tide), 3 (Morrow, Vesh), 4 (Brakka), 5 (Sable), then Echo.
  One Sonnet builder per group, each with its own test file. Data, tests and docs only.
- **Moves screen**: the in-game guide has no room for the strings table. Fix the layout once, before the roll-out, or
  players cannot find routes.
- **Bots** ignore cancels and branches. Fine for the campaign now, but versus bots will look weak next to players.
- **Nine copies of one template risk homogeneity.** The job-per-branch rule and the named juggle role exist to prevent it.
- **Budget**: each fighter's cancel payoff (Iaido, Pillars, Avalanche Grab) is the one most likely to break the bands.
