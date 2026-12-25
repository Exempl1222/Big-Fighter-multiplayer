# Campaign Mode and NPC Enemies: Design

**Status:** decisions taken 2026-12-03 (§9). Becomes an implementation plan after Phase 4 (arena), per D6.
**Phase:** `docs/PLAN.md` §4 Phase 5 (Campaign mode). Exit test there: a 3 to 5 stage campaign clearable solo and in 4-player online co-op.

## 1. Answer first

A 5-stage co-op campaign whose enemies climb a 6-tier ladder:

1. bare-handed grunts;
2. item users;
3. armed and ability enemies (swords, bows, spears, one-spell casters);
4. elites;
5. roster fighters as "Hollowed" mini-bosses, alone and then in pairs;
6. an original final boss with an enhanced, 3-phase move set.

How the build works:
- **Enemies are ordinary fighters.** They reuse the Phase 1.5 engine (moves, projectiles, statuses, helpers, weapons on the rig), plus a stat multiplier and a few new flags.
- **AI runs inside the deterministic sim, not on the server.** Online co-op then costs zero extra bandwidth and rolls back correctly.
- **Difficulty comes from AI behaviour first** (how quickly it reacts, how many enemies attack at once, how often it guards, how often it uses specials) **and raw stats second.**

## 2. Definitions

- **NPC:** any fighter driven by AI instead of a player's inputs. It is the same `Fighter` and the same `step()`.
- **Tier:** an enemy's rung on the difficulty ladder (T1 to T6).
- **AI profile:** data that sets how an NPC decides: reaction delay, aggression, guard chance, special use, preferred range.
- **Attack token:** permission to attack a given player. Each player has a small pool, so only N enemies swing at once while the rest circle. This is standard practice in brawlers.[^1][^2]
- **Hollowed:** the story device that turns roster fighters into mini-bosses: the final boss's crown corrupts them (palette shift, enemy team). Beating one frees them.
- **Phase (boss):** a move set and AI profile that switches in at an HP threshold, with a telegraphed transition.

## 3. Role and Domain

- **Role:** senior combat and encounter designer for side-scrolling co-op brawlers, with fighting-game AI and deterministic-simulation experience.
- **Established practice:**
  - **Attack tokens or slotting** cap simultaneous attackers, so crowds feel threatening but readable.[^1][^2]
  - **Introduce one new threat per stage, alone first, then mix it with known ones.** This is the ladder in §4.
  - **Telegraph, react, punish.** Strong attacks get a visible wind-up. Difficulty shortens reaction windows, never removes the telegraph.[^3]
  - **Boss phases change behaviour, not just numbers.** A phase that only adds HP or damage is one long fight.[^3][^4]
  - **Co-op scaling uses enemy count and HP, not flat scaling alone.** Flat scaling is the common, weakest form.[^5]
- **Known pitfalls and their guards:**

  | Pitfall | Guard |
  |---|---|
  | AI with perfect reactions feels unfair | Reaction delay is read from `history` (the input ring buffer each fighter keeps), so the AI sees the world N ticks late |
  | Damage-sponge bosses | HP multipliers capped (§6); phases add moves, armour and patterns instead |
  | A crowd swarms the player | Attack tokens plus a cap of 12 live enemies, with extras queued |
  | AI or director outside the sim desyncs rollback | AI and director are pure functions of world state plus the seeded RNG, and all of their state is in `WorldSnapshot` |
  | Rollback re-simulation cost | Up to 12 NPC AI decisions × 8 rollback ticks per frame, so AI must be cheap (no search, no allocation) |

- **Deliberate departures:**
  - Roster mini-bosses use the player kits, not bespoke ones. A Hollowed fighter is the roster `CharacterDef` plus a stat multiplier and a hard AI profile.
  - Only the final boss gets a bespoke kit.

## 4. The enemy ladder

All names are original. Generic genre archetypes (a swordsman, an archer) are fine; no Little Fighter names, sprites or data. HP is computed against the roster mean of 494.

| Tier | Enemies | HP | What they do | New skill it teaches the player |
|---|---|---|---|---|
| **T1 Grunts** | **Scrapper** | 200 | Punch, kick, walk, guard rarely | Spacing, basic combos, crowd control |
| **T2 Item users** | **Bruiser** | 250 | T1 moves, plus picking up and throwing crates and barrels, and swinging what they hold | Watch the floor, dodge thrown items, steal their items |
| **T3 Armed and ability** | **Duelist** (blade), **Marksman** (bow), **Lancer** (long-reach spear), **Hexer** (one projectile spell, uses MP) | 300 | Reach, ranged pressure, one special | Close the gap on ranged enemies, respect reach, punish casters' recovery |
| **T4 Elites** | **Captain** | 490 (≈ a roster fighter) | Full combo, super armour on its heavy, calls 2 Scrappers once | Bait armour, prioritise the target |
| **T5 Mini-bosses** | **Hollowed roster fighters:** one per stage early, pairs later | roster HP × 1.5 (Brakka 900, Vesh 675, and so on) | Full roster kit, hard AI | The specials matchup knowledge from versus mode |
| **T6 Final boss** | **Malcor, the Hollow Crown** (name TBD) | 1,480 solo (3× the roster mean) | Bespoke kit, 3 phases (§7) | Everything above, under pressure |

## 5. Stage plan (5 stages, each about 3 to 5 minutes)

| # | Stage | Waves introduce | Mini-boss |
|---|---|---|---|
| 1 | Old Market | Scrappers only, then a large Scrapper wave | Hollowed **Brakka** (slow, readable, teaches the boss bar) |
| 2 | Harbour Docks | Bruisers plus crates and barrels; Scrapper and Bruiser mixes | Hollowed **Vesh** (fast, tests guarding) |
| 3 | Watchtower Road | Duelists, then Marksmen on high ground, then Lancers | **Pair:** Hollowed **Sable and Wren** (blade and bow, matching the stage's theme) |
| 4 | Ember Shrine | Hexers, then the first Captain; mixes of every type | **Gauntlet:** Hollowed **Pyra and Tide** together, then **Morrow** alone |
| 5 | Hollow Keep | Captain-led elite waves | Hollowed **Rook and Echo** pair, then **Malcor** |

- **Built as arena stages first (2026-12-04).** All five exist as single-screen arena stages, plus the Training Yard. Each is home to 1 or 2 fighters, and its palette and props come from their element: Training Yard (Kael), Old Market (Brakka), Harbour Docks (Tide, Rook), Watchtower Road (Sable, Wren), Ember Shrine (Pyra, Morrow), Hollow Keep (Vesh, Echo). Campaign versions reuse the art and add width and scrolling (workstream F).
- **Kael and the player's own pick:** Kael is held back as the optional 10th Hollowed fighter (bonus stage or Hard-mode swap).
- **Mirror matches:** if a player picks a fighter who is also that stage's mini-boss, the mini-boss uses the Hollowed palette. Mirror matches are fine in the genre.

## 6. Difficulty and co-op scaling

**Campaign difficulty** is chosen at start. It mostly changes the AI profile:

| Knob | Easy | Normal | Hard |
|---|---|---|---|
| Reaction delay (ticks; 30 = 1 s) | 18 | 12 | 6 |
| Attack tokens per player | 1 | 2 | 3 |
| Guard chance vs a seen attack | 10% | 25% | 45% |
| Special use when MP allows (T3+) | 10% | 35% | 65% |
| Boss and mini-boss HP multiplier | 0.8 | 1.0 | 1.2 |
| Damage enemies' hits deal to the players' side (2026-12-25) | 75% | 85% | 100% |
| Lives (shared pool in co-op; were 5 and 3 until 2026-12-25) | 7 | 5 | 1 per player |
| Shared lives gained per stage cleared (bot friends' own lives are not topped up) | 2 | 2 | 0 |

**Tiers also have their own baseline profiles:**
- T1 enemies are dumber than the difficulty table: reaction plus 6 ticks, never use specials.
- T5 and T6 use the Hard row's reaction and guard values on Normal.

**Co-op scaling** (n = players, 1 to 4):

| | Formula | n = 1 / 2 / 3 / 4 |
|---|---|---|
| Wave enemy count | `ceil(base × (1 + 0.5(n−1)))`, base 6 | 6 / 9 / 12 / 15 |
| Boss and mini-boss HP | `× (1 + 0.6(n−1))` | 1,500 / 2,400 / 3,300 / 4,200 (final boss) |

- At 15 enemies, only 12 are alive at once and the rest spawn as others fall.
- A KO'd player in co-op revives at the next wave if the team has a life left.

## 7. Final boss: Malcor's kit (enhanced move set)

It is built only from Phase 1.5 engine features, plus super armour and phases:

| Phase | HP | Moves added | Behaviour |
|---|---|---|---|
| 1 | 100 to 66% | 3-hit chain (armour on hit 3); **Crown Lances** (3 homing projectiles); **Sovereign Step** (teleports behind the farthest player) | Mid-range, punishes turtling |
| 2 | 66 to 33% | **Hollow Grasp** (pull plus snare); **Royal Decree** (summons 2 Scrappers as helpers); dashes leave afterimages | Splits co-op players apart |
| 3 | 33 to 0% | **Collapse** (stage-wide shockwave with a 30-tick telegraph; jump to avoid); MP regeneration × 2; armour on all heavies | Burst windows after each Collapse |

Each phase transition is about 1 s invulnerable with a flash and a roar, so it is telegraphed, and it never interrupts a player's combo unfairly.

## 8. What has to be built

These are the plan's candidate tasks:

| # | Workstream | Main content |
|---|---|---|
| A | **NPC data** | `data/npcs/*.json` (`CharacterDef` plus `tier` and `aiProfile`); stat multipliers; `armor` flag on move frames; validator updates |
| B | **In-sim AI** | `shared/src/ai.ts`: pure `decide(world, id, rng) → InputFrame`; `data/ai/*.json` profiles; attack tokens; reaction delay from `history`. It replaces the Phase 2 server-side `botAi.ts` for arena bots too |
| C | **Items** | Barrel (heavy throwable) next to crates; AI pickup and throw. Weapons are character-bound: armed enemies never drop swords or bows. Common items only (§9 D3) |
| D | **Campaign director** | `shared/src/campaign.ts`: stage scripts in `data/campaign/*.json` (waves, triggers, scroll locks), co-op scaling, lives and revive. All of its state goes in `WorldSnapshot` |
| E | **Boss systems** | HP-threshold phases (swap moves and AI profile, invulnerable transition), boss bar event |
| F | **Scrolling stages** | Stages wider than one screen, camera follows the players and locks during waves, "GO →" prompt. Today's training yard is a single 1,600 px arena |
| G | **Client** | Campaign select (difficulty, solo or online), stage intro, boss bar, continue and results screens |
| H | **Content** | 7 enemy types, Malcor, 5 stages, AI profiles, Hollowed palette, recoloured Kenney CC0 art |

**Sequencing (decided, D6: arena first):**
1. Finish Phase 2 (done, pending the human online playtest).
2. **Phase 4 arena**, which builds workstream B (in-sim AI, D1) for arena bots, plus A's stat multipliers if needed.
3. **Phase 5a:** A, E and 2 stages, solo, reusing B from arena.
4. **Phase 5b:** C, D at full scale, F, G, H and online co-op.

Trade-off accepted: campaign starts later, but the AI is built once, in arena, where it is easiest to tune 1v1.

## 9. Decisions (taken 2026-12-03)

| # | Decision | Outcome |
|---|---|---|
| D1 | Where AI runs | **In the sim (deterministic).** As recommended |
| D2 | Mini-boss kits | **Roster kit plus stats.** Malcor alone is bespoke. As recommended |
| D3 | Weapon pickups | **Weapons are character-bound.** Only a fighter whose kit has a sword or bow (Sable, Wren, armed NPC types) uses one; armed enemies never drop them. Any player can pick up **common items** (crates, barrels and other shared throwables). New common items are fine later, not in v1 |
| D4 | Campaign length | **5 designed, 3 built first.** As recommended |
| D5 | Story device | **Hollowed.** As recommended |
| D6 | Phase order | **Arena first**, then campaign. Changed from the recommendation; see §8 sequencing |

**Open (raised 2026-12-04):**

| # | Decision | Options | Recommend |
|---|---|---|---|
| D7 | Mini-bosses vs home stages | Keep the §5 table, or match each mini-boss to the stage it calls home | **Match where it is cheap:** Stage 2 gets Hollowed **Tide** instead of Vesh, and Stage 5 gets the **Vesh and Echo** pair instead of Rook and Echo. Rook then joins Kael as the optional bonus or Hard-mode fighter. Trade-off: Vesh no longer tests guarding early, but Tide's pull and slow teaches movement just as well |

## 10. Counterpoints and risks (devil's advocate)

- **"Enemies as full fighters is overkill for a grunt."** True for CPU: a full fighter step per grunt is heavier than a bespoke mook. It's worth it because it gives one code path for netcode, rollback and hits. The guard is the 12 live-enemy cap. Benchmark it in 5a.
- **Fun AI is a tuning problem, not a code problem.** Most of the risk sits in playtest loops, not tasks. Budget 2 or more playtest rounds per phase, and keep every knob in JSON so you can tune it the way you're tuning characters now.
- **Roster kits were tuned for player-versus-player.** In AI hands some specials will be oppressive (Wren keep-away, Vesh pressure). Cap AI special use per profile rather than nerfing the roster.
- **Scrolling stages (F) are new engine surface area.** They touch the camera, spawn logic and the 2.5D bounds. Alternative: **"arena-room" stages** (a sequence of single-screen rooms with a transition). That is far cheaper and close in feel, and it is the fallback if F slips.
- **Scope creep.** The plan already caps campaign at 3 to 5 stages. Hold the line at 7 enemy types.

**An angle you may not have considered:** a **Survival mode** (endless waves on one arena, the ladder climbing every 5 waves). It ships from workstreams A, B and E alone, before stages and scrolling exist. It gives a playable PvE loop in Phase 5a and a natural tuning bench for the AI.

## Sources

[^1]: [StraySpark, "Attack token system: group combat that feels fair" (cites id Software's DOOM 2016 token approach)](https://www.strayspark.studio/blog/attack-token-system-ue5-group-combat-that-feels-fair)
[^2]: [Envato Tuts+, "Battle Circle AI: let your player feel like they're fighting lots of enemies"](https://code.tutsplus.com/battle-circle-ai-let-your-player-feel-like-theyre-fighting-lots-of-enemies--gamedev-13535t)
[^3]: [Game Developer, "Enemy attacks and telegraphing"](https://gamedeveloper.com/design/enemy-attacks-and-telegraphing)
[^4]: [Game Developer, "Boss battle design and structure"](https://www.gamedeveloper.com/design/boss-battle-design-and-structure)
[^5]: [Game Developer, "Making a better single-player and co-op experience" (Full Metal Furies)](https://www.gamedeveloper.com/game-platforms/making-a-better-single-player-and-co-op-experience)
