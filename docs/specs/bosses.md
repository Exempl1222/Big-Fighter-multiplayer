# Campaign bosses: Malcor and Solstice (Dec 2026)

Two original bosses, not copies of any Little Fighter character. They replace the concepts in `combos-roster.md` (Bosses)
and `combos-kael.md` (Part 3), and fill the T6 slot in the campaign design (`docs/superpowers/specs/2026-12-03-campaign-design.md` §4, §7).

| | **Malcor, the Hollow Crown** | **Solstice** (name TBD) |
|---|---|---|
| Concept | The heavy ranged and teleport boss | The fire-and-ice boss: both elements at once, no element switch |
| Where | Stage 6 Hollow Throne (final boss) | Stage 4 Ember Shrine, final wave |
| Story | Wears the crown that hollows the roster | The crown fused Pyra's fire and Tide's ice into one fighter |
| HP (Normal, solo) | 1,480 (3x roster mean 494) | 1,000 (2x roster mean) |
| Phases | 2 (HP 50%) | 2 (enrage at 40%) |

All numbers are starting values: the tests are the gate. Builder routing (CLAUDE.md): **Part A engine (Opus, new sim rules)**,
then **Part B Solstice and Part C Malcor data (Sonnet)**, then **Part D art and campaign (Sonnet)**.

**Status (2026-12-06): built in one pass.** Engine, both kits, skins, Stages 4 and 5, and boss tiles in the local character
select (testing). Data: `data/bosses/*.json`; engine: `shared/src/bosses.ts`; tests: `shared/test/bosses.test.ts`. Where the
build differs from the design below, the build notes in each part say so. Not built yet: per-phase AI overrides (Malcor's
keepAway), the clear-rate sim, the Hexer and Captain NPCs.

**Animation cancels (merged with main's motion pass, 2026-12-06):** the bosses follow the cast's rules. Jump cancel after a
special connects on Malcor `crownRise` and `sovereignStep` (both phases) and Solstice `flareStep` and `rimeRing` (jump in,
then a fire jump attack shatters the freeze). Wind-up jump outs (`jumpOut`, Attack-button commands only) on Malcor
`crownRise`, `crownLances` and `hollowGrasp`, and Solstice `pillarOfAsh`. New poses (`sweepKick`, `risingSpin`, `palmPull`,
`armsRaised`, `powerBurst`, `stompDown`) and `recover*` follow-through frames, with move durations unchanged. Every boss move
in every phase is in `shared/test/move-sweep.test.ts`.

## 1. Design goals

1. **Stronger than the cast, but fair.** More HP, harder hits, armour and faster MP. Every big hit has a telegraph you can
   read and an answer (block, jump, dodge in depth).
2. **Their own combos and juggles.** Each boss has basic strings with branches, cancels into specials and a juggle route,
   and the AI uses them (§3.6). The roster template (combos spec) is the floor, not the ceiling.
3. **Hard to juggle.** A boss takes half damage after **2** air hits (roster: 4), so a launch is a reward, not a kill.
4. **Phases change behaviour, not just numbers** (campaign spec §3). Each phase adds moves and patterns.

### Strength targets (from the roster, computed from `data/characters/*.json`)

| Metric | Roster | Bosses |
|---|---|---|
| HP | mean 494, max 600 (Brakka) | Solstice 1,000, Malcor 1,480 |
| Best basic hit B | 45 to 54 | 55 |
| attack1-3 combo C | 100 to 120 | 130 (both) |
| Specials | roster damage specials 45 to 80 per hit | 1.2x to 1.5x: Crown Lances 3 x 30, Crown Rise 65, Pillar of Ash 60 x 2, Equinox 35 + 70 + 30 shatter |
| Size (`rigScale`) | 0.97 to 1.15 | Solstice 1.2, Malcor 1.3 |
| Speed | walk 3.4 to 4.6 | Solstice 4.4 / run 10, Malcor 4.0 / run 9 (raised from the first draft: stats higher across the board) |
| MP regen | 0.5 per tick (full in 20 s) | Solstice 0.75 (1.0 once enraged), Malcor 0.75 then 1.0 below 50% (full in 10 s) |
| Juggle cap (half damage from hit N) | 4 | 2 |
| Armour | Brakka's heavies only | Every launcher and heavy ender, plus phase moves |

HP still scales by difficulty (0.8 / 1.0 / 1.2) and co-op (`× (1 + 0.6(n−1))`): Malcor 1,480 / 2,368 / 3,256 / 4,144 for
1 to 4 players on Normal; Solstice 1,000 / 1,600 / 2,200 / 2,800.

## 2. Campaign placement

- **Stage 4, Ember Shrine** (new in `data/campaign/campaign.json`): 3 waves, then **Hollowed Morrow** alone, then **Solstice**.
  Solstice replaces the Hollowed Pyra and Tide pair (Tide was already Stage 2's boss).
- **Stage 5, Hollow Keep**: 3 waves, then the **Hollowed Vesh and Echo** pair.
- **Stage 6, Hollow Throne** (Dec 2026): **Malcor** alone, so a loss retries only his fight. Players start it at full health; lives carry over.
  Entrance: `entrance` on the campaign stage makes the intro longer and starts him at the foot of the throne; the client draws
  the wait (`client/src/render/entrance.ts`: seated, rises, turns, leaps down). Nothing can hit him before he lands.
- Waves use the existing NPCs until the Hexer and Captain NPCs get their own spec. Use the Stage 3 mix scaled up.
- **Testing:** both bosses are on the local character select (bottom row: Malcor, Random, Solstice; never rolled by Random,
  never in the online lobby). `?test=1&p1=malcor&p2=solstice` skips the menus.
- Kael and Rook stay held back as bonus or Hard-mode Hollowed fighters.
- A boss wave may now hold a **named boss** (`"bosses": ["solstice"]`) as well as a roster id: see §3.5.

- **Solstice's sprites (Dec 2026):** a porcelain mask under a sun crest, ice armour on one side and fire on the other. She is drawn from both sides (no mirroring),
  and phase 2 recolours every frame (yellow-hot and frost-white) as she crosses 40%. 15 poses of her own replaced shared ones; timing, damage and hitboxes did not change.
  Her effects are drawn in orange or ice blue per move (`elementOf` in `client/src/render/elementFx.ts`: whatever slows or freezes is ice); Pyra's stay green.
  Pack: `data/frames/solstice.json`; how it was made: the "Bosses" section of `docs/art/PIXELLAB-PLAYBOOK.md`. Malcor: `data/frames/malcor.json` (`docs/art/malcor-pixellab/`), both phases, plus `intro:sit`, `intro:rise` and `intro:turn` for a throne intro (no throne in the art).

## 3. Part A: engine (Opus)

All new state is JSON-safe and snapshotted (`docs/specs/README.md` rules). `shared/` keeps zero dependencies.

### 3.1 Boss data home
- New folder `data/bosses/<id>.json`, validated by `validateCharacter` like `data/npcs/`. Bosses are never pickable and never
  in `summonPool` (exclude ids that are in the boss registry). Load them beside the NPCs in `client/src/campaignData.ts`,
  the server registry, `campaignRegistry` and `dataVersion` (so a boss change bumps it).
- Keep them out of `data/characters/` so the roster tests (`kits`, `balance`, `bot`, `damage-budget`) do not see them.

### 3.2 Per-fighter knobs (`CharacterDef.stats`, all optional, roster defaults unchanged)
- `juggleMax?: number` (default `JUGGLE_MAX`): read in `combat.ts` where `t.juggle >= JUGGLE_MAX` is checked today.
- `mpRegen?: number` (default `MP_REGEN_PER_TICK`): read wherever MP regenerates.
- Validator: positive numbers. Schema tests for a bad value.

### 3.3 Phases
- New optional `CharacterDef.phases?: { below: number; def: string; transition: string }[]`, sorted by `below` descending.
  `below` is an HP fraction (0..1); `def` is the id of a full phase CharacterDef; `transition` is a move id in that def.
- **Mechanism: swap `f.def`.** When a hit leaves the boss under a phase's `below` (and it has not entered it yet), set
  `f.def = w.defs[phase.def]` and start `phase.transition`. Snapshots already store fighters by `defId`, so rollback needs
  no new state beyond `f.phase: number` (index entered, starts 0; reset on respawn).
- Phase defs are **built, not hand-copied**: the boss JSON holds the base kit plus `phaseKits: { [phaseDefId]: { moves?, commands?, stats? } }`
  overlays; `validateCharacter` (or a `buildBossDefs` helper in `shared/src/bosses.ts`) merges each overlay onto the base
  and registers `malcor@2` and `solstice@2`. HP never changes on a swap (it is `f.hp`, not the def).
- **Transition move:** about 30 ticks, every frame `invuln: true`, a roar pose, then idle. It never fires mid-combo on a
  player: the swap waits until the boss is not in hitstun or falling (check each tick, enter on the first free tick).
- Event `{ type: 'phase', id, phase }` (add to `SimEvent`, `smooth.ts keyOf`, flash and roar in `fx.ts` / `sounds.ts`).
- Boss bars in `campaignHud.ts` show phase ticks at 50% (Malcor) or 40% (Solstice).

### 3.4 New frame and teleport options
- `teleport.to: 'behindFarthest'`: like `behindTarget` but picks the farthest enemy (ties by lowest id). Sovereign Step.
- `MoveFrame.summon?: { def: string; count: number; max: number }` on frame entry: spawns `count` fighters of `def` on the
  owner's team with the owner's campaign NPC profile, beside the owner, unless `max` of them are already alive.
  Summons count as enemies for wave clear only while alive. Royal Decree.
- `Hitbox.stageWide?: true`: the box spans the whole stage in x (ignores `x` and `w`), keeps its `y`, `h` and `zRange`.
  Collapse: `y 0, h 20`, so any fighter in the air (`y > 20`) is safe.

### 3.5 Campaign director
- `bosses` entries resolve as: a boss registry id is used as-is (already strong, no `hollowHp`), otherwise `hollowId(id)`
  as today. `groupHp`, difficulty `bossHp` and `coopBossHp` still apply to both.
- `validateCampaign` accepts boss ids as well as roster ids.

### 3.6 Bosses use combos (and so do the Hollowed)
- `profileFor` (campaign.ts) never sets `branchChance`, `cancelChance` or `chaseChance`, so **today's Hollowed bosses never
  combo**. Add them to the `boss` block in `campaign.json` and copy them into the profile: suggested branch 0.7, cancel 0.75,
  chase 0.75 on Normal, scaled by difficulty row. This lifts the existing Stage 1-3 bosses too; retune their `hollowHp` if
  playtests say they got too hard.

### 3.7 Tests (`shared/test/bosses.test.ts`)
1. Phase swap: damage a boss past 50%, the def becomes `malcor@2`, the transition plays invulnerable, HP unchanged; a boss in
   hitstun waits, then swaps.
2. Rollback: snapshot mid-phase 2, restore, replay: same world. `snapshot.test.ts` carries `phase`.
3. `juggleMax: 2`: the 3rd air hit deals half damage and does not lift.
4. `mpRegen`: MP refills at the set rate.
5. `behindFarthest` picks the farther of two players. `summon` respects `max`. `stageWide` hits a grounded fighter at
   the far edge and misses a jumping one.
6. Validator rejects: bad `below`, unknown phase `def` or `transition`, `summon.def` unknown, non-positive `juggleMax`.
7. A boss wave with a named boss spawns it with scaled HP, and the wave clears only when it (and its summons) are down.

## 4. Part B: Solstice kit (Sonnet, after Part A)

**Identity:** lead hand ice, rear hand fire. Ice controls (slow, freeze), fire punishes (burn, ignite, shatter). Her combo is
always **ice, then fire**: freeze, then a fire hit shatters it (+30, knockdown, existing rule `FREEZE_SHATTER_BONUS`).
Stats: HP 1,000, walk 3.8, run 8.5, weight 1.3, `juggleMax: 2`, `mpRegen: 0.75`. Element `frostfire` (new theme entry).

**Fairness rules:** a freeze only comes from moves with a visible wind-up of at least 8 ticks (blue glow), is always blockable,
lasts at most 40 ticks, and one hit carries one status. Freeze never comes from `attack1` to `attack3`, so no stun-lock.

### Basics and strings
| Route | Input | Move | Notes |
|---|---|---|---|
| Default | A A A | Frost Jab (30, slow 30t), Ember Cross (40, burn 60t), Thermal Upper (55, launcher, `ignite` 15, armour) | C = 125 before ignite |
| Rime Lock | A A, forward + A | Ice palm, 8-tick telegraph, freeze 40t, blockable | **The setup.** Cancel into Flare Step or Pillar of Ash to shatter |
| Steam Rise | A, up + A | Short launcher (35), armour | Juggle starter; `cancel.jump` for the chase |
| Cinder Sweep | A A, down + A | Low trip (35), burn 60t | Mix-up against blockers |

Cancels: `attack1` into Frostfire Bolts; `attack2` and Rime Lock into any special; Thermal Upper into Pillar of Ash.

### Specials
| Cmd | Special | MP | What it does |
|---|---|---|---|
| D>A | Frostfire Bolts | 70 | Two bolts, ice then fire (`delayStep`): the ice bolt slows, the fire bolt ignites. Tap to repeat |
| D>J | Flare Step | 60 | Fire dash (vx 14 with a hitbox, simpler than a teleport): 50 dmg, burn, shatters a frozen foe |
| D^A | Pillar of Ash | 80 | Fire geyser ahead, launches (juggle tool) |
| DvA | Rime Ring | 90 | Area slow around her (`areaStatus`, range 140), then ice spikes (freeze, 10-tick telegraph) |
| D^J | Twin Aura | 90 | Self `armor` status for 5 s plus `haste`. Visible aura |
| DvJ | **Equinox** (signature) | 150 | A row of ice pillars freezes, then a fire row ripples 20 ticks later along the same line and shatters it. Jump or step out in depth to avoid both |

### Juggle routes
1. Steam Rise, jump cancel, fire jump attack (2 air hits, then the cap halves the rest).
2. Rime Lock, cancel Flare Step: freeze, shatter, knockdown (the signature string).
3. Thermal Upper, cancel Pillar of Ash: launch and re-launch.

### Phase 2 (below 40%): "Meltdown"
Overlay `solstice@2`: `mpRegen` 1.0, Frostfire Bolts fires 4 bolts (ice, fire, ice, fire), Twin Aura lasts 8 s. Same commands.
The transition roar also gives her 5 s of haste.

## 5. Part C: Malcor kit (Sonnet, after Part A)

**Identity:** a heavy, regal zoner. Holds the middle of the stage, punishes turtling with homing lances and teleports
behind whoever hangs back. Walk 4.0, run 9 (raised from 3.2 / 7 so he can chase), weight 1.5, HP 1,480, `juggleMax: 2`, `mpRegen: 0.75`.
Element `hollow` (black and gold). Weapon: a sceptre (`staff`, length 70).

### Basics and strings (all phases)
| Route | Input | Move | Notes |
|---|---|---|---|
| Default | A A A | Sceptre Jab (35), Backhand (40), Crown Breaker (55, armour, knockdown) | C = 130 |
| Sceptre Drive | A A, forward + A | Armoured lunge, push 80 | Spacing ender; cancel into Crown Lances (the "barrage") |
| Exile | A, up + A | Rising sceptre launcher (35), armour | Juggle starter; `cancel.jump` and cancel into Sovereign Step |
| Gravemark | A A, down + A | Low sweep (35), trips | Mix-up |

Cancels: `attack1` into Crown Lances; `attack2` into any special; Exile into Sovereign Step and Crown Lances.

**Rework (2026-12-07, owner call):** two phases, not three. Five specials from the start; one phase change at 50% adds
Collapse and stronger versions of the other five. Built in `malcor@2`.

### Phase 1 (100 to 50%): "The Sovereign"
| Cmd | Special | MP | What it does |
|---|---|---|---|
| D>A | Crown Lances | 75 | 3 homing lances (`homing`, `count 3`, `vzSpread`). Tap to repeat. Juggles a launched foe |
| D>J | Sovereign Step | 60 | `teleport: behindFarthest`, then a 45-dmg strike. 6-tick dark puff where he will appear |
| D^A | Crown Rise | 80 | Armoured launcher (65), the juggle opener for Lances |
| DvA | Hollow Grasp | 90 | Slow projectile with `pull` 3 and `pullRange` 220, snares 45t on contact. Splits co-op players |
| D^J | Royal Decree | 100 | `summon: npc-scrapper, count 2, max 2`. The AI casts it at most once every 20 s |

### Phase 2 (below 50%): "Collapse" (overlay `malcor@2`)
The roar (`phaseRoar`, invulnerable) gives 8 s of `armor` status; `mpRegen` 1.0. Every phase 1 special gets stronger:
| Cmd | Special | MP | Phase 2 version |
|---|---|---|---|
| D>A | Crown Lances | 75 | 5 lances, wider spread |
| D>J | Sovereign Step | 60 | Afterimage at the start point; strike 60 dmg, bigger box, knockdown |
| D^A | Crown Rise | 80 | 85 dmg, taller box |
| DvA | Hollow Grasp | 90 | Bigger, faster orb (55 dmg), `pull` 4, `pullRange` 300, snare 60t |
| D^J | Royal Decree | 100 | Summons 2 Bruisers instead of Scrappers |
| DvJ | **Collapse** (signature, new) | 150 | 30-tick armoured telegraph, then a `stageWide` ground shock (80, unblockable, knockdown). Jump to avoid. Then 40 ticks of recovery: the burst window |

Engine fix with this rework: `updatePhases` now runs the transition's first frame on entry (`applyFrame`), like the command
path, so the roar's armour or haste actually applies.

### Juggle routes
1. Exile, cancel Crown Lances: the homing lances catch the falling foe (2 hits in the cap).
2. Exile, cancel Sovereign Step: he reappears behind the farthest foe for the follow-up strike (specials never cancel, so
   Crown Rise is a launcher for the Lances' homing, not a cancel route).
3. Phase 2: Crown Breaker (armoured) into Collapse as a hard read on a grounded foe.

## 6. Part D: art, AI and campaign (Sonnet)

- **Look.** Bosses are bigger than the roster: Malcor `rigScale` 1.3, Solstice 1.15. Skins via `tools/build_skins.py`:
  - Malcor: the Kenney `zombie` body recoloured black and gold, with a floating crown and a sceptre from `tools/gear.py`
    (a dark crown with gold spikes; `spin` on the floating jewel). Optional rgsdev horns (`horn3.png`) under the crown.
  - Solstice: the Kenney `female-adventurer` body with a **split palette**: lead arm and the lead side frost blue, rear side
    ember orange (needs a per-part tint in `build_skins.py`). Gear: an ice shard on the lead fist, a flame on the rear fist
    (`flicker` 1).
  - Bosses are never Hollow-tinted (`MatchView` tints only `hollow-*` ids).
  - Every new asset is CC0 or self-made and listed in `assets/LICENSES.md`.
- **Effects:** projectiles and statuses via `projectileVisual` / `statusVisual`; a phase flash and roar; the Collapse
  telegraph cracks along the floor. Use `boss_fight.ogg` (already vendored) as the boss-wave music.
- **AI:** the `boss` campaign profile plus §3.6. Malcor's `keepAway` 220 in phase 1 (zoner), 0 in phase 2 (aggressive);
  the phase overlay can carry an AI override. Solstice: no keepAway, aims Rime Lock when close.
- **Moves guide (built):** both bosses are in `client/src/moveGuide.ts` and `docs/MOVESETS.md` under "Bosses", after the
  roster, showing their last phase's full kit. Always shown for now (testing). Phase defs read the base id's entry.
- **Docs:** this spec, `docs/ROSTER.md` (a Bosses table), `docs/PLAN.md` decision log line.

### Tests and checks
- `shared/test/bosses.test.ts` (Part A list) plus kit tests per boss: every route reachable, each cancel works, each juggle
  route lands in order on a dummy, Collapse misses a jumping fighter, Equinox shatters what it froze.
- **Boss budget** (new, in `bosses.test.ts`): boss C between 1.2x and 1.4x the roster mean C; every special EV between the
  roster's top special for that band and 1.3x it; the signature between 1.2x and 1.8x the boss C. The roster bands in
  `damage-budget.test.ts` stay untouched.
- **Clear-rate sim:** a headless run of the boss wave against 1 and 4 Normal bots (fixed seeds): the bots should win
  40 to 70% of the time solo with lives, and the fight should last 60 to 120 s. Tune HP and AI, never the bands.
- `npm test`, `npm run build`, `npm run smoke`, then a manual play of each boss wave
  (`?test=1&campaign=normal&p1=kael&cstage=3` and `cstage=5`).

## 7. Risks and open decisions

| Risk | Mitigation |
|---|---|
| Freeze plus shatter becomes a stun-lock | Freeze only from telegraphed, blockable moves; one status per hit; shatter knocks down, which ends the string |
| Royal Decree floods the screen in 4-player co-op | `max 2` alive, AI cooldown 20 s, Scrappers are tier 1 |
| Collapse feels cheap | 30-tick telegraph, a floor crack you can see, jump always avoids it, 40-tick burst window after |
| Bosses feel like HP sponges | Juggle cap 2 shortens their combos taken, phases add moves, and the clear-rate sim caps fight length at 120 s |
| The phase def swap leaks state (a move id missing in the new def) | Overlays only add or replace moves; the validator checks every base move id survives in each phase def |
| Hollowed bosses get much harder once they combo (§3.6) | Playtest Stages 1-3 after Part A; lower `hollowHp` or the combo chances if needed |

Open decisions (defaults in bold):
1. Solstice's name: **Solstice**, or another.
2. Bosses in the Moves screen: always for now (testing); later **after their stage is cleared**.
3. Bosses playable later (versus unlock): **not in this spec**.
