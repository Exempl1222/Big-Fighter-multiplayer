# Big Fighter: Scope & Delivery Plan

**BLUF:** An original, browser-based 2.5D brawler in the style of the classic arcade "beat 'em up" genre (depth-axis movement, combo-input specials, throwable items, chaotic 8-player battles). Built in TypeScript on Phaser 4, with the game simulation shared by an authoritative Node server and the browser client. **Target cost: US$0** (free engine, free CC0 art, free hosting tiers). Roughly **13 to 18 weeks** of part-time solo work with Claude doing the heavy lifting. Online netcode is the biggest risk, so we prove it first.

> **IP guardrail:** We copy the *genre and mechanics*, not the game. No Little Fighter 2 name, characters, sprites, sounds, music, stage designs or data files. Every character, stage and asset is original. This keeps the project shareable and publishable.

---

## 1. Definitions

| Term | Meaning here |
|---|---|
| **2.5D** | Characters move on X (left/right), Z (depth, up/down on screen) and Y (jump). Hits only connect when Z ranges overlap. |
| **Sim** | The deterministic game logic (physics, hits, states) running at a fixed 30 ticks/sec. No rendering inside it. |
| **Authoritative server** | The server runs the real sim. Clients send inputs and render what the server says. Stops cheating and desync. |
| **Client prediction** | Your own character moves instantly on your screen, then corrects if the server disagrees. |
| **Interpolation** | Other players are drawn ~100ms in the past, smoothly blended between server snapshots. |
| **Frame data** | Per-character JSON: animation frames, hitboxes, hurtboxes, damage, knockback, and which input combos trigger which move. |
| **Character theme** | (Assumed, please confirm) A character's identity kit: element/palette, signature move set, theme music track, home stage. |

---

## 2. Scope (MECE)

### 2.1 Must-have (your bare minimums)
1. **Online multiplayer, up to 8 players** per room. Lobby, room codes, character select, ready-up, reconnect.
2. **Roster:** 8 characters. 6 core archetypes + **2 headline "new" characters** with mechanics the archetypes don't have.
3. **Character themes:** each character gets palette, VFX element, theme track and home stage.
4. **Arena mode:** free-for-all and team battles (2v2v2v2, 4v4), bots fill empty slots, stock or HP rules, results screen.
5. **Campaign mode:** co-op stage progression (waves of enemies, mini-bosses, final boss), playable solo or online co-op (up to 4 players).

### 2.2 Roster (10 fighters, all original)
Full stats and kits: `docs/ROSTER.md`. Kael (wind all-rounder), Brakka (earth grappler), Morrow (arcane mage), Vesh (shadow rushdown), Tide (water control), Pyra (fire burst), Sable (swordsman), Wren (archer), **Rook** *(new, turret summoner)*, **Echo** *(new, afterimage mimic)*.

### 2.3 Out of scope for v1 (parking lot)
Ranked matchmaking, accounts/login, mobile touch controls, character editor, spectator mode, replays, leaderboards.

---

## 3. Architecture

```
            ┌─────────────── shared/ (TypeScript) ───────────────┐
            │  sim: fixed 30Hz tick, physics, hit detection,     │
            │  state machines, frame-data loader, AI             │
            └────────────▲──────────────────────────▲────────────┘
                         │                          │
   client/ (browser)     │                          │   server/ (Node)
   ─ Phaser 4 rendering    │   inputs (~30/s)  ──►    │   ─ Colyseus rooms
   ─ input + prediction  │   ◄── snapshots (20/s)   │   ─ authoritative sim
   ─ interpolation       │      WebSocket           │   ─ bots, campaign scripts
   ─ UI, audio           │                          │   ─ lobby / room codes
```

| Layer | Choice | Why | Alternative |
|---|---|---|---|
| Language | TypeScript everywhere | One sim codebase on client and server | Plain JS (faster start, more bugs) |
| Engine | Phaser 4 (free, MIT licence), used for rendering, input, audio, scenes only. Its physics is NOT used; our shared sim owns gameplay | Free, batteries included (animation, audio, scenes) | PixiJS (leaner, more hand-building). Phaser Editor skipped: paid |
| Netcode | Authoritative server + prediction + interpolation | Scales to 8, handles bad connections gracefully | Deterministic lockstep (less bandwidth, but everyone waits on the laggiest player); rollback P2P (great for 1v1, painful at 8) |
| Server framework | Colyseus (Node) | Rooms, matchmaking, state sync out of the box | Hand-rolled `ws` server (more control, more work) |
| Build | Vite + Vitest, npm workspaces | Fast dev loop, unit tests on the sim | |
| Hosting | Client: GitHub Pages (free). Server: a free tier that supports long-lived WebSockets (Render / Railway / similar; verify at Phase 6, free tiers change and may sleep) | US$0 | Host the server on your own PC + free tunnel for friend sessions; paid VM ~US$5 to 10/mo if free tier is too slow |
| Data | Characters/stages/campaign as JSON in `data/` | Adding a character is data work, not engine work | |

**Bandwidth sanity check** (computed): ~40 entities × 24 bytes × 20 snapshots/s ≈ **19 KB/s per client** before delta compression. Comfortable for home broadband.

### Art & audio pipeline (free)
| Asset | Source | Licence |
|---|---|---|
| Characters | Kenney "Toon Characters" / "Platformer Characters" packs (separate limbs + vector source) | CC0, commercial OK, no credit needed |
| Animation | **Cutout animation in code**: each character is a rig of limb sprites; moves are keyframes (limb angles/offsets) in the character JSON, next to the hitboxes | Ours |
| Themes | Tint/recolour limbs per theme, element VFX from Kenney particle packs, home stage per character | CC0 |
| SFX | Kenney audio packs; jsfxr for retro hit sounds | CC0 / generated |
| Music | CC0-filtered tracks from OpenGameArt | CC0 (log each in `assets/LICENSES.md`) |
| Upgrade path (optional, paid) | PixelLab (~US$12 to 50/mo) for pixel-art sprites later | Check terms |

Why cutout animation: Kenney packs only ship 24 to 45 static poses, with no punches, kicks or specials. Rigging the limbs gives us unlimited moves for free, and keeps animation and hitbox timing in the same data file.

### Repo layout
```
shared/   sim, types, frame-data schema
client/   rendering, input, UI, netcode client
server/   rooms, bots, campaign director
data/     characters/*.json, stages/*.json, campaign/*.json
assets/   sprites, sfx, music (all original or properly licensed)
tools/    sprite-sheet packer, frame-data validator, hitbox viewer
```

---

## 4. Delivery plan

| Phase | Weeks | Output | Exit test |
|---|---|---|---|
| **0. Pre-production** | 1 | Game design doc, frame-data schema, Kenney cutout-rig test on 1 character, netcode spike (2 boxes moving over WebSocket) | Spike runs at <150ms RTT without visible jitter |
| **1. Core combat (local)** | 2 to 3 | Sim loop, 2.5D movement, attack/guard/jump/run, hit-stun, knockback, items, 2 characters, 1 stage, keyboard + gamepad | 2 local players can have a fun fight |
| **2. Netcode vertical slice** | 2 to 3 | Colyseus rooms, lobby with room code, prediction, interpolation, reconnect, latency simulator | 8 clients (bots + humans) in one room, 150ms simulated lag, playable |
| **3. Roster + themes** | 3 to 4 | 8 characters incl. Rook & Echo, themes, 4 to 6 stages, hitbox viewer tool | Each character has 6+ moves and a theme; balance pass |
| **4. Arena mode** | 1 to 2 | FFA, teams, bots, rules config, results screen | Full 8-player match start to finish online |
| **5. Campaign mode** | 2 to 3 | Stage scripting, enemy AI, waves, 2 bosses, co-op scaling | 3 to 5 stage campaign clearable solo and in 4-player co-op |
| **1.5. Specials engine + full roster** | 3 to 4 | Projectiles, status effects, helpers, move effects (teleport, counter, charge, multi-hit), hit-stop + effects, weapons on rig, all 10 kits, character select | Every special works in a local match; playtest notes |
| **6. Polish + launch** | 2 | Audio, menus, settings, deploy, 2 public playtests | Live URL, no crash in a 1-hour 8-player session |
| **Total** | **13 to 18** | | |

**Sequencing logic:** combat feel first (if it isn't fun locally, netcode won't save it), then netcode before content (retrofitting netcode onto 8 characters is a rewrite), then modes.

---

## 5. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| 8-player netcode feels laggy | High | High | Spike in week 1; latency simulator in CI; keep sim deterministic and small |
| **Art is the real bottleneck**, not code | High | High | Free CC0 Kenney limbs + cutout animation; palette swaps per theme; prove the rig on 1 character in Phase 0 |
| Scope creep from campaign mode | Medium | High | Campaign reuses arena systems; cap at 3 to 5 stages for v1 |
| Accidental IP overlap with the inspiration | Medium | High | Original names, art, sounds; no ripped data files or sprites |
| Balance across 8 characters | Medium | Medium | Data-driven frame data + bot-vs-bot simulations to flag outliers |
| Kenney look is generic / stiff | Medium | Medium | Strong per-character themes and VFX; optional PixelLab upgrade later |
| Free server tier sleeps (slow first join) | High | Low | Acceptable for friends; move to ~US$5/mo VM if it annoys players |
| Server cost/abuse | Low | Medium | Room caps, idle timeouts, rate-limit inputs |

---

## 6. Claude skills & connectors

### Skills (already available in this environment)
| Phase | Skill | Use |
|---|---|---|
| 0 | `brainstorming`, `grilling` | Nail game design, stress-test the GDD |
| 0 | `writing-plans` | Turn each phase into a task-level implementation plan |
| 1 to 5 | `test-driven-development` | Sim logic (hit detection, state machines) is perfect for unit tests |
| 1 to 5 | `subagent-driven-development` / `executing-plans` | Execute plans task by task |
| any | `systematic-debugging` | Desyncs and netcode bugs |
| any | `run` | Launch the game in headless Chromium, screenshot, check it actually works |
| end of phase | `code-review`, `verification-before-completion`, `security-review` | Quality gates; security matters once the server is public |
| any | `ponytail` | Keep the code lean |

### Connectors
| Connector | Status | Use |
|---|---|---|
| GitHub | Connected | Repo, branches, PRs, CI (GitHub Actions for tests + latency sim) |
| Google Drive | Connected | Store GDD, art references, playtest notes |
| Claude Artifacts | Connected | Publish a playable single-player demo / design pages for feedback |
| Hosting (free tier, chosen at Phase 6) | **Needed later** | No connector; give an API token via the environment's secure credential form when we deploy |
| Asset sources (Kenney, OpenGameArt) | No connector needed | Download CC0 packs into `assets/`; track licences in `assets/LICENSES.md` |
| Task tracker (Linear/GitHub Projects) | Optional | GitHub Issues is enough for a solo project |

### Model tiering (cost)
- **Opus:** architecture, netcode, sim core, debugging desyncs.
- **Sonnet:** characters' frame data, UI, stages, campaign scripting, most day-to-day features.
- **Haiku:** boilerplate JSON, asset manifests, doc updates.
- A `CLAUDE.md` with conventions + frame-data schema lets cheaper models work safely.

---

## 7. Decisions log
| Date | Decision |
|---|---|
| 2026-12-03 | Netcode: authoritative server (Colyseus) + client prediction + interpolation |
| 2026-12-03 | Campaign co-op cap: 4 players. Arena stays up to 8 |
| 2026-12-03 | Roster: 6 archetypes + Rook and Echo as the 2 new characters |
| 2026-12-03 | Budget: US$0. Phaser 4, Kenney CC0 art with cutout animation, free hosting tiers |
| 2026-12-03 | Character theme = element/palette, VFX, theme track, home stage (assumed, not objected to) |
| 2026-12-03 | Roster option C: 10 fighters (Morrow replaces Lumen; add Sable swordsman, Wren archer). All 10 kits built in Phase 1.5, before online play |
| 2026-12-03 | One air attack per jump |
| 2026-12-03 | Phase 2 netcode model: server-authoritative input relay + client rollback prediction (all fighters predicted, corrections smoothed) instead of predict-self + interpolate-others; full snapshots every 1 s and checksums every 1/3 s repair drift. Sim math restricted to IEEE-exact ops for cross-browser determinism. Plan: docs/superpowers/plans/2026-12-03-phase-2-netcode.md |
| 2026-12-03 | Campaign: enemy AI runs in the deterministic sim; Hollowed roster mini-bosses use roster kits plus stats, only the final boss is bespoke; weapons are character-bound (no sword or bow pickups), common items are shared; 5 stages designed, 3 built first. Spec: docs/superpowers/specs/2026-12-03-campaign-design.md |
| 2026-12-03 | Phase order: arena (Phase 4) before campaign (Phase 5); arena builds the in-sim AI that campaign reuses |
| 2026-12-04 | Phase 4 arena built before Phase 5a in-sim AI (a departure from campaign spec D6): bots stay input generators, moved to `shared/src/bot.ts` with easy/normal/hard. Plan: docs/superpowers/plans/2026-12-03-phase-4-arena.md |
| 2026-12-04 | Arena defaults: free-for-all, 3 stocks, 3-minute limit. Respawn 3 s after a KO, 2 s invulnerable, at the spawn farthest from living enemies. Time-out ranks by stocks, then HP fraction, otherwise a draw (no sudden death) |
| 2026-12-04 | Team presets: FFA, 2 teams, 4 teams (team = seat % n). Friendly fire off. A player who leaves mid-match is replaced by a bot. Rematch returns the same room to the lobby with seats, picks and rules kept |
| 2026-12-04 | Art v1: Kenney Toon Characters 1 + Particle Pack (CC0) fetched from OpenGameArt (kenney.nl refuses automated downloads). 6 bodies spread over 10 fighters with clothing recoloured to each theme; skins are client-only data (`data/skins/`), so the sim and `dataVersion` are unchanged. Arms use Kenney's whole curved arm + fist (the fist turns at the "elbow" joint) |
| 2026-12-04 | Heads scaled to 75% (less chibi). Fighters sharing a Kenney body get distinct heads via `LOOKS` in `tools/build_skins.py`: Vesh violet buzz cut and no moustache, Echo pink hair, Sable black hair and darker skin, Wren brown hair, Pyra gold headband |
| 2026-12-04 | Extras experiment: A = element aura (glowing fists + element particles, client code in `aura.ts`), B = one signature gear piece per fighter (`tools/gear.py`, pinned to a rig part). Both on by default; `?extras=a|b|ab|none` to compare. Final pick pending |
| 2026-12-04 | Extras decided: A + B for everyone (default). Sable: hip sheath + topknot (replaces pauldron). Wren: quiver smaller and tucked behind the body, tips over the shoulder. Kael scarf kept. No cape ripple or scarf flutter |
| 2026-12-04 | Sound v1: CC0 SFX from OpenGameArt (qubodup hits, artisticdude swishes, StarNinjas blocks/swords, rubberduck thud, Kenney digital/RPG/interface/announcer) and Juhani Junkala chiptune music (menu + 2 fight tracks, picked at random per match). `tools/build_sfx.py` trims and levels every effect, so the client plays at volume 1. Sim events map to sounds in `client/src/audio/sounds.ts`; swings, jumps, landings and projectile casts are read off the rendered world with tick-stamped keys so rollbacks never replay them. Win/draw announcer plays only on a confirmed outcome online. Announcer lines limited to ready/fight/winner/tie/choose (no flawless victory, no kill lines). M toggles mute (saved in localStorage) |
| 2026-12-04 | Backgrounds v1 (option C): self-drawn flat parallax layers per stage from `tools/build_stages.py` (sky, clouds, mountains, hills, palisade with dummies/rack/banners/lanterns, flagstone floor with a sparring ring). Client-only data in `data/backdrops/`, so `StageDef`, `dataVersion` and the netcode hash are unchanged. Zoomed-out camera rises so extra room shows sky, not grass. Training Yard is the template; more stages reuse the drawing helpers |
| 2026-12-04 | Special animations v2: 12 new rig poses (pushGather, pushPalms, windPalm, barrierRaise, groundRaise, orbHold, orbToss, powerFlex, glitchTwitch, spreadArms, bowAimHigh, bowFullDraw) re-pointed into 11 specials that shared the generic cast/kneel/bow poses (Kael galeShot, Morrow seekerOrbs/ward, Rook overclock/recall, Tide undertow/iceWall, Echo replay/feedback, Wren chargedShot/snareArrow). Frame counts, timing, hitboxes and damage unchanged; rootY fitted so feet touch the floor (added to the ground-contact test). Checked on every skin with the new pose sheet (`?scene=sheet`, `tools/pose_sheet.mjs`) |
| 2026-12-04 | Special animations v3: main added 25 specials on generic poses. 7 more poses (grabReach, suplexArch, stomp, palmDown, handsToHead, groundPunch, bowSkyward) and re-pointed frames for 19 moves; no fighter now has two specials with the same pose sequence and no special uses the plain cast pose alone. Timing/hitboxes/damage unchanged. Rule for new specials: give each a distinct pose and check it with tools/pose_sheet.mjs |
| 2026-12-04 | Campaign v1 (stages 1-3): in-sim AI (`Fighter.ai`, attack tokens, reaction delay) moved into `step()` for campaign enemies (arena bots stay input generators). NPC art from the rgsdev "Modular Animated Vector Characters 2D" pack (CC0), a different look from the roster. Hollowed bosses = roster kits with scaled HP (`hollowHp` 1.5, shared `groupHp` 0.7 for pairs, the next-harder difficulty row). Campaign spec D7 resolved as "match home stages": Stage 2 boss Tide, Stage 5 Vesh + Echo; Rook becomes a bonus/hard fighter |
| 2026-12-04 | Items reverse the campaign spec's "no weapon pickups": generic sword, spear and boomerang with shared `item:*` moves (basic, run, jump; Defend+Attack throws them flat, the boomerang returns), drinks (red potion HP, beer MP, milk both), rock, ball (kick), net (snare), shuriken, scroll (summons a temporary helper hero for 15 s). Tuned as minor: none beats a fighter's own kit. Arena rule `items` defaults on; CLASSIC_RULES has it off |
| 2026-12-04 | Online co-op campaign: lobby toggle (key 6) switches a room to Campaign easy/normal/hard, 1-4 seats, all on team 0. `MatchStart.campaign` carries stage, difficulty and lives; the server starts the next stage itself 3.5 s after a clear and sends results on a fail or the final clear. `dataVersion` now also hashes the NPCs and campaign.json |
| 2026-12-04 | Every bot uses items (arena bots, co-op bot seats, scroll helpers): `useItems` on all BOT_PROFILES. A bot ignores loose items while its foe is within 150 px, unless the item is underfoot. Held items are knocked out of the hand only by a knockdown (they pop out away from the hit and land loose, harmless); a flinch or a ground stun keeps them. Being grabbed, countered or KO'd still drops them |
| 2026-12-05 | Item durability (hit count): sword and spear 12, boomerang 8, crate and barrel 2. A melee hit with a held weapon costs 1 (blocked hits too), a thrown weapon hit costs 3, a thrown crate/barrel hit costs 1. Rocks, balls and drinks never wear. Items show a crack at half durability and a bigger crack with a red glint at a quarter; breaking bursts into splinters, with no sound |
| 2026-12-06 | Campaign bosses (`docs/specs/bosses.md`): **Malcor** (ranged/teleport final boss, 3 phases) and **Solstice** (fire-and-ice, Stage 4, 2 phases), stronger than the cast (2-3x HP, C 130, faster MP, juggle cap 2, armour). Phases swap `f.def` for a phase def at an HP threshold (rollback-safe: snapshots store def ids). Stages 4 and 5 added. Campaign boss AI now uses combos (branch/cancel/chase), which also lifts the Hollowed bosses. Bosses are pickable in local versus for testing only |
