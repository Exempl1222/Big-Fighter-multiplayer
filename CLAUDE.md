# Big Fighter

Browser 2.5D brawler. TypeScript monorepo: `shared` (deterministic sim), `client` (Phaser 4), `server` (Colyseus, authoritative with rollback clients).

## Rules for working in this repo

- Run `npm test` before every commit (and `npm run build` when touching config or client).
- New or changed sprite frames (`data/frames/`, `assets/characters/*/frames/`): follow `docs/art/SPRITE-PIPELINE.md` and run `python3 tools/pack_check.py <fighter>` before committing; it must report 0 failures.
- A change in `shared/src` that makes the same inputs play out differently: raise `SIM_VERSION` in `shared/src/snapshot.ts` and refresh the numbers in `server/test/simVersion.test.ts` (the test fails and prints them).
- Do not add dependencies to `shared/`. It has zero runtime dependencies.
- End every commit with the attribution lines given by your own session (model name and session link); never copy another session's.
- Model routing: the lead model writes designs and specs (`docs/specs/`); builds go to the model that fits: Sonnet for data and small engine hooks, Opus for new sim rules (movement, hit resolution, rollback state).

## Shipping to main (checklist)

1. Merge the latest `origin/main` into your branch first and resolve conflicts; then `npm test`, `npm run build`, `npm run smoke`.
2. Push the branch, then fast-forward main (`git push origin HEAD:main`). Never force-push main.
3. Check the deploy: the `Deploy client to GitHub Pages` workflow run for your commit must succeed (`gh api "repos/<owner>/<repo>/actions/runs?branch=main&per_page=4"`).
4. Server: Render auto-deploys `render.yaml` from main (`autoDeploy: true`). Character, rig or stage data changes alter `dataVersion`, so online play needs the new server live too; if Render did not redeploy, trigger it in the Render dashboard.
5. Once main contains the branch (`git merge-base --is-ancestor origin/<branch> origin/main`), delete the remote branch: `git push origin --delete <branch>`.

## Global Constraints

- All code TypeScript with `"strict": true`. Node 22.
- `shared/src/**` must not import Phaser, DOM APIs, `Math.random`, `Date`, or `performance`. Randomness only via the seeded RNG (Task 6).
- Sim tick rate `TICK_HZ = 30`. Units: pixels and ticks. `x` = horizontal, `z` = depth (0 = back, `stage.depth` = front), `y` = height above ground (≥ 0, up is positive).
- Screen projection: `screenX = x - cameraX`, `screenY = stage.horizonY + z - y`.
- Every asset under `assets/` is CC0 or self-made and listed in `assets/LICENSES.md`. No Little Fighter names, sprites, sounds, music or data files.
- Character, rig and stage data live in `data/` as JSON and must pass the validator (Task 2) in a Vitest test.
- Basic attacks (`attack1`-`attack3`, `runAttack`, `jumpAttack`) share one hitbox box for every fighter: `validateCharacter` overwrites their x/y/w/h from `BASIC_HITBOXES` (plus `SIGNATURE_REACH` for a signature weapon; a `spear`, the Lancer's, has its own `SPEAR_HITBOXES`) in `shared/src/moves.ts`. Tune reach there, not in character JSON; damage, knockback and the rest stay per character.
- Commits end with the attribution lines given by the committing session (see Rules above).

## File Structure

```
package.json                 workspaces: shared, client, server; scripts test/build/dev/smoke
tsconfig.base.json           strict, ES2022, moduleResolution bundler; unused code and missing `override` fail the build
.github/workflows/          check.yml = tests + build on every branch; pages.yml = the same on main, then deploys the client
CLAUDE.md                    conventions for any model working in the repo
assets/LICENSES.md           asset licence log
data/rigs/humanoid.json      shared rig: parts + named poses (joint angles)
data/characters/kael.json    Kael frame data
data/characters/brakka.json  Brakka frame data
data/stages/<stage>.json     7 arena stages (training-yard + the 6 campaign stages); client menu order in client/src/gameData.ts
data/backdrops/<stage>.json  parallax art layers per stage (client-only, backdropErrors in client/test/backdrop.test.ts)
data/frames/<fighter>.json   sprite frames per rig pose (PixelLab art, built by tools/build_frames_pixellab.py); every fighter needs one, a pose without a drawing borrows a stand-in (posedIn); `<name>_flank` = the twin shown facing left, `phase2` = a boss's second set of colours
data/fx/effects.json        animated effect sheets: cell, frames, fps, body box (built by tools/build_fx_pixellab.py)
data/npcs/npc-*.json         campaign enemy frame data (never pickable)
data/bosses/<boss>.json      campaign bosses (Malcor, Solstice): base kit + phaseKits overlays (validateBoss); local select only
data/campaign/campaign.json  difficulty rows, NPC AI knobs, Hollowed boss tuning, stages and waves (validateCampaign)
assets/vendor/               untouched source art: pixellab-<fighter>/ frames, gemini-roster/ (the approved lineup, identity reference for new art), gemini-<fighter>/ (the first painted concept sheets: reference only, owner wants them kept)
assets/characters/<fighter>/frames/   the sprites. assets/fx/ = greyscale particles, tinted per use (art.ts loads them all)
assets/vendor/sound/         untouched CC0 sound and music sources (one folder per pack)
assets/stages/<stage>/       built backdrop layers and select thumbnail (tools/build_stage_pixellab.py)
assets/sfx/, assets/music/   built mp3s (tools/build_sfx.py)
shared/src/constants.ts      tick rate, physics constants
shared/src/schema.ts         data types + validateRig / validateCharacter / validateStage
shared/src/rig.ts            pose interpolation + forward kinematics
shared/src/rng.ts            seeded RNG
shared/src/loop.ts           FixedStepper
shared/src/input.ts          Button bits, InputBuffer, command detection
shared/src/world.ts          World/Fighter/Item types, createWorld, addFighter, step
shared/src/fighter.ts        per-fighter state machine (locomotion, moves, specials, MP)
shared/src/combat.ts         hit detection + damage/knockback/defend/fall/push resolution, throw (release) hits
shared/src/grab.ts           grabs, holds (held state), breaking holds
shared/src/items.ts          item kinds/specs, pickup, drink, throw, flight (arc/flat/return/bounce), landing, random drops
shared/src/moves.ts          generic item:* moves (weapons, toss, drink, read); moveOf(fighter, id); shared basic-attack hitboxes
shared/src/summon.ts         scroll summons: a temporary AI helper hero
shared/src/bot.ts            bot profiles, input-generator bots, in-sim AI (AiState, tokens, keepAway, items, combos: branches, cancels, jump-cancel chase)
shared/src/campaign.ts       campaign director: waves (plain, elite, `ambush`, `rival`, `survive`), Hollowed bosses, shared lives, campaignRegistry, createCampaignWorld
shared/src/moments.ts        signature moments, one wave per campaign stage (`moment` in campaign.json): market, barrels, arrows, eruption, lightning, chandeliers; HAZARDS = their numbers; marked on the floor first, hit friend and foe; hazardStep = how bot friends dodge
shared/src/bracket.ts        knockout bracket (draw, next bout, winner), for the local and the online tournament
shared/src/bosses.ts         boss phases (def swap at HP thresholds), validateBoss, summons (Royal Decree)
shared/src/match.ts          createMatchWorld / matchRegistry (arena or co-op campaign), ServerMatch
shared/src/arena.ts          KOs, respawns, stocks, time limit, match result; isOut (out for good)
shared/src/rules.ts          ArenaRules, DEFAULT_RULES, validateRules
shared/src/projectiles.ts    projectiles: spawn, flight, hits, walls and ground effects
shared/src/helpers.ts        clones, turrets and afterimages
shared/src/effects.ts        move effects: teleports, rewind, marks and other on-frame actions
shared/src/status.ts         statuses on a fighter (shield, slow, mark...): apply, refresh, tick
shared/src/math.ts           small shared geometry: overlaps, clampToStage, dist
shared/src/snapshot.ts       snapshotWorld / restoreWorld / checksumWorld (JSON-safe world state)
shared/src/rollback.ts       RollbackClient: predict, confirm, resimulate
shared/src/net.ts            online message types and timing constants
shared/src/lobby.ts          lobby messages, team presets, beginBlocker (used by server and client alike)
shared/src/index.ts          barrel export
shared/test/*.test.ts        Vitest suites, fixtures.ts for inline test characters
client/index.html, client/src/main.ts       Phaser boot
client/src/scenes/RigViewerScene.ts         Phase 0 rig test page (?scene=rig)
client/src/scenes/PoseSheetScene.ts         pose contact sheet, fighters x poses (?scene=sheet&poses=a,b)
client/src/scenes/StageSelectScene.ts       local stage pick after character select (thumbnails, Random)
client/src/localSetup.ts                    who fights in a local match (players, bots or dummies, a fighter / behaviour / team per seat, practice, lives): pure setup rules, LOCAL_SETUP is read by every local-match scene
client/src/scenes/LocalSetupScene.ts        local match setup, before character select
client/src/scenes/VersusScene.ts            local match, 1-2 players plus bots, 8 fighters at most (?test=1&p1=&p2=&stage= skips the menus; &bots=<id,id>&level=<kind per bot>&teams=ffa|coop|two|three|four|0,0,1&lives=&practice=1 adds bots, p2 optional then)
client/src/scenes/CampaignSelectScene.ts    local campaign setup (Story or Boss Rush, difficulty, 1-2 players, 0-3 bot friends)
client/src/scenes/CampaignScene.ts          local campaign stage (?test=1&campaign=<diff>&p1=&p2=&cstage=&friends=<id,id>)
client/src/campaignData.ts, campaignHud.ts  campaign data/registry, BOSS_RUSH (the campaign's boss waves only, derived, one set of lives, best time in localStorage), stage/wave/lives text and boss bars (local and online)
client/src/tourney.ts                       local knockout tournament (1v1 / 2v2, 4 or 8 sides): the setup, bot bouts fought unseen in the sim (bracket logic: shared/src/bracket.ts), boutOf = what VersusScene needs for one bout (pure)
client/src/scenes/TourneyScene.ts, BracketScene.ts  tournament setup and the bracket between bouts
client/src/scenes/OnlineBracketScene.ts     the bracket of an online tournament (server decides, net.bracket); render/bracketView.ts draws the boxes of both
client/src/render/itemArt.ts                item sprites (assets/items): drawn size, grip points (weapons and light thrown items sit in one hand), wear images, loader
client/src/gameData.ts                      STAGES, home stages, client dataVersion (hashes every character and stage)
client/src/render/FighterView.ts            draws a fighter: sprite frames, held item, hand fire, element aura, resting tint (Hollowed, same-character seats)
client/src/render/RigView.ts                a solved rig as plain shapes, for the pose tools only (?scene=rig, ?scene=sheet)
client/src/render/pose.ts                   fighterPose: the pose a fighter is drawn in (own moves and item:* weapon moves); arms up under a carried crate or barrel (carriesOverhead)
client/src/render/frames.ts                 sprite frame sets (artFor, framesFor; a Hollowed boss wears its roster fighter's), pose stand-ins (posedIn), anchors, loader
client/src/render/copies.ts                  shades that tell copies of one campaign enemy apart, and online seats on the same fighter
client/src/render/portrait.ts                menu portraits: waist-up crop of the in-game idle sprite (character select, online lobby)
client/src/render/swooshArt.ts               pixel art over active hitboxes: SWOOSH_LOOKS per element shape, area strikes (drawArea), Solstice's Rime Ring (floor frost, then spikes that outlast the hit), Malcor's mace arc and Collapse (cracked floor in ArtPool.floor strips), the Inferno Dive splash
client/src/render/elementFx.ts             element looks and swooshFor (what an active hitbox draws); CUTS = which way a fighter's blade goes in a move (stab, rising, chop, level), for its trail and hit sparks
client/src/render/HazardView.ts             the hazards of a signature moment: floor mark, what comes down, what is left
client/src/render/statusIcons.ts            the icon row over a fighter's head (shield, ward, mark, silence); moves under the feet when it would cover another fighter
client/src/render/whirl.ts                   fighters caught in a Tornado are drawn circling it instead of stacked on its centre (looks only)
client/src/render/art.ts                    preloadArt (TitleScene): queues every image the game draws; fxKey, the particle sprites
client/src/render/backdrop.ts               stage backdrop layers (preloaded by preloadArt, drawn by MatchView)
client/src/loading.ts                       the loading screen (markup and centring in client/index.html): bar while TitleScene preloads, removed when it is ready
client/src/render/menuBackdrop.ts           stage art and idling fighters behind every menu; all of it below depth 0, where the menu text sits; only the earlier stages (owner's rule: the last two campaign stages fall back to the training yard)
client/src/render/resolution.ts             RES (2 on retina): canvas px per game px; every camera zooms by RES, text renders at RES (?res=1|2)
client/src/render/fxAnim.ts                  animated pixel effects (assets/fxanim), framed by sim ticks: PROJECTILE_ANIMS by defKey, PROJECTILE_BURSTS for a row of ground strikes drawn as one uneven surge, PROJECTILE_FISSURES for a crack that leaves slabs behind it, `veil` draws an effect solid behind whoever is in it and see-through in front, the ice round a frozen fighter (iceBack/iceFront) in StatusView; every projectile must have an entry (fxAnim.test.ts)
client/src/render/aura.ts                   element auras (fist glow + particles)
client/src/audio/sounds.ts                  pure sim event / world change -> sound cue mapping (SFX_KEYS, WorldSounds)
client/src/audio/audio.ts                   Phaser sound: preloadAudio (TitleScene), AUDIO.play/music, M mute, announcer
client/src/input/mapping.ts                 pure key/gamepad → InputFrame mapping
client/src/input/bindings.ts                editable P1/P2 key bindings (localStorage), rebind with swap, key labels
client/src/scenes/ControlsScene.ts          Controls screen (title menu): rebind keys per player
client/src/moveGuide.ts                     moveset guide data (MOVE_GUIDE), pure; guideRows/basicsRows, renders docs/MOVESETS.md
client/src/scenes/MovesScene.ts             Moves screen (title menu): per-fighter specials, passives, basics; the pause menu shows the same guide
docs/MOVESETS.md                            generated from moveGuide.ts by client/test/moveGuide.test.ts (UPDATE_MOVESETS=1 npm test rewrites it)
client/src/input/devices.ts                 Phaser keyboard/gamepad wiring, blur reset
client/src/hud.ts                           HP/MP bars, KO banner
client/src/hpbar.ts, fx.ts, teams.ts, ui.ts HP bar fill, hit-feel mapping, team colours, text button and raw keydown
client/src/roster.ts                        rig, roster, NPCs and bosses, validated once at load
client/src/select.ts, stageSelect.ts        cursor rules of the character and stage grids (pure)
client/src/pause.ts, render/PauseOverlay.ts pause menu state (pure) and its overlay
client/src/results.ts                       results table rows (pure)
client/src/input/padMenu.ts                 gamepad menu events as press edges (pure); every match scene handles them
client/src/input/padKeys.ts                 a gamepad as arrow / Enter / Esc presses, for the menus driven by keys (title, campaign, controls, moves, results); the others use Devices.readMenu
client/src/net/                             online play: NetClient (connection, reconnect), session (MatchSession), clock, smooth, lobby, bracket (entrant names), dropWatch (reconnecting notice of the menus), outcome, lagsim (?lag=)
client/src/render/MatchView.ts              draws a world: camera (camera.ts), fighters, items, effects; every match scene uses it
client/src/render/{Helper,Projectile,Status}View.ts  clones and turrets, projectiles, statuses; visuals.ts = their pure draw descriptors
client/src/render/debugBoxes.ts             ?boxes=1 hit and hurt boxes; entrance.ts = Malcor's walk-in; guideView.ts = the drawn moveset guide
client/src/scenes/TitleScene.ts             first screen; LobbyScene, OnlineVersusScene, ResultsScene are the online flow
server/src/server.ts, main.ts buildServer (transport, room), process entry
server/src/MatchRoom.ts      the one room type: lobby, match loop, reconnect, rematch, bots for seats left behind; online tournament (`run`): players' bouts one at a time with everyone else watching, bots' bouts fought unseen in slices
server/src/data.ts           loads and validates data/, gameDataVersion
server/src/bots.ts, tickstats.ts headless network clients and tick timing for tools/netload.mjs
server/test/simVersion.test.ts   fixed bot matches with known checksums: fails when the sim changes and SIM_VERSION was not raised
client/test/mapping.test.ts
spikes/netcode/server.ts, bots.ts, index.html   Phase 0 spike (not imported by game code)
tools/smoke.mjs              Playwright smoke test of the versus scene
tools/pose_sheet.mjs         Playwright screenshot of the pose sheet: node tools/pose_sheet.mjs <url> <out.png> [poses]
tools/balance.mjs            bot balance round-robin
tools/netload.mjs            load test: 7 network bots + a browser at simulated lag (npm run netload)
tools/fx_capture.mjs         Playwright captures of signature moves (FXQ='&boxes=1' adds the sim's boxes)
tools/stage_preview.py       offline: renders a backdrop through the match camera (close and wide views) to check art
tools/build_sfx.py           offline: vendor sounds -> assets/sfx + assets/music (needs ffmpeg + numpy)
tools/slice_sheet.py         offline: split a picture into its figures (connected parts); head_check.py uses it
tools/pack_check.py          offline: quality gate for a fighter's sprite pack (files, pose coverage, head size, steady cycles, outfit drift, unique poses, licence, motion); see docs/art/SPRITE-PIPELINE.md
tools/locomotion.py          offline: walk/run rules for every fighter (stride from speed, profile lock, arms per frame), the motion gate, --patches writes docs/art/LOCOMOTION-PATCHES.md
tools/head_check.py          offline: per-frame head size ratio vs the reference (flags >5% off); tools/head_sheet.py: head contact sheet to check by eye
tools/pixellab/              PixelLab skeleton route: rig poses or existing frames -> skeleton keypoints -> animate one pixel anchor (run_clip.py, from_frames.py, prop_clip.py for a held prop as rig joints; --dry-run is free); how-to docs/art/PIXELLAB-PLAYBOOK.md, evidence docs/art/PIXELLAB-TEST.md
tools/pixellab/ helpers       pl.py (API), rigmap.py (rig pose -> keypoints), gait.py / cycles.py / gait_motion.py (walk and run skeletons, their check GIF)
tools/pixellab/bow_clip.py    skeleton clips for an archer (bow tips as rig joints, turned and scaled per pose; preview is free, --send costs); bowstring.py draws the string and arrow on the finished frames
tools/pose_spec.py           offline: every rig pose as exact limb positions -> docs/art/POSE-SPEC.md
tools/signature_poses.py     offline: signature poses per fighter for combo and special frames
tools/sprite_steps.mjs       step-exact captures of a fighter in game, clock frozen, one sim tick per shot: node tools/sprite_steps.mjs <fighter> <outdir> [scenario,...]
tools/hand_sheet.py          offline: every frame with its lit hands and item grip marked, to check by eye that they sit on the drawn hands (python3 tools/hand_sheet.py <fighter> <out.png> [prefix,...])
tools/fighter_data.py        where a fighter's json lives (data/characters, data/bosses, or data/npcs for an npc-<name> id) and all its moves, boss phase kits included; used by the sprite tools
tools/boss_playtest.mjs      Playwright: a campaign boss wave played by its own AI, both phases and facings (node tools/boss_playtest.mjs <boss> <stage index> <outdir>)
tools/sprite_playtest.mjs    Playwright playtest of a fighter's sprites in a local match: node tools/sprite_playtest.mjs <fighter> <outdir>
tools/build_frames_pixellab.py offline: a PixelLab pack (assets/vendor/pixellab-<fighter>/, one 256 canvas) -> assets/characters/<fighter>/frames + data/frames/<fighter>.json (PACKS per fighter); the route every fighter now takes
tools/wire_signature.py      offline: wire a fighter's Sheet G poses (rig copies + character frames), per docs/specs/signature-poses.md
.claude/skills/sprite-check/ project skill: runs pack_check, head_sheet, the playtest and the eye checklist, then reports go / go with fixes / no-go
docs/art/SPRITE-REVIEW.md    best-in-class sprite logic vs our pipeline: scorecard, stride targets, roadmap
docs/art/SPRITE-PIPELINE.md  the sprite pack flow (route, prompts, slice, build, gate, playtest); docs/art/SPRITE-LESSONS.md says why each step exists (Kael, Pyra, Tide)
tools/build_stage_pixellab.py offline: PixelLab stage art (assets/vendor/pixellab-stages) -> looping layers, floor, props, thumbnail, data/backdrops for every stage (needs Pillow)
tools/build_fx_pixellab.py   offline: PixelLab /vfx sheets (assets/vendor/pixellab-fx, made by tools/pixellab/pixen.py (1 generation a picture, start there), vfx.py, stills.py and loop_still.py) -> assets/fxanim + data/fx/effects.json, and the tinted particles in assets/fx (needs Pillow + numpy)
docs/art/enemies-pixellab/    campaign enemy sprites, one route: mock.py (free skeletons), clips.py (paid), picks.py, sword.py, spear.py and bow.py (the Duelist's blade, the Lancer's spear, the Marksman's bow with string and nocked arrow, set on in code), then tools/build_frames_pixellab.py npc-<name>; decisions in docs/art/designs/ENEMIES.md
docs/art/brakka-pixellab/     Brakka's item drawings (weapon swing, drink, scroll): items.py (skeletons free, --send costs), then build_frames_pixellab.py brakka
docs/art/sable-pixellab/      Sable's cut drawings (side, rising, jump, Iaido): mock.py (free skeletons), clips.py (paid), blade.py (picks, and the rapier set on in code), then build_frames_pixellab.py sable; poses in tools/pixellab/moves.py
tools/build_carry.py          offline: walking under a crate or barrel (`holdOverhead:walk`): the arms-up frame on the legs of the walk frames, a recipe per fighter; run by build_frames_pixellab.py (--sheet out.png to check by eye)
tools/build_items.py         offline: PixelLab item art (assets/vendor/pixellab-items) -> assets/items, with baked crack variants (needs Pillow)
tools/item_playtest.mjs      Playwright: every item on the floor, every fighter holding each weapon (node tools/item_playtest.mjs <outdir>)
```
