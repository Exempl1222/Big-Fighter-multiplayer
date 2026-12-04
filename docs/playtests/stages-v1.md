# Stages v1: themed arena stages (Phase 3 gap)

**Automated and screenshot checks only; a human playtest on each stage is still pending.**

## What shipped
Six arena stages, each home to 1 or 2 fighters, with palette and props taken from their element:

| Stage | Home of | Floor (w x depth, horizonY) | Look |
|---|---|---|---|
| Training Yard | Kael | 1600 x 220, 300 | Afternoon practice yard (unchanged) |
| Old Market | Brakka | 1800 x 200, 310 | Amber sandstone market, mesas |
| Harbour Docks | Tide, Rook | 2000 x 180, 330 | Morning pier, brass clockwork cranes, sea in front |
| Watchtower Road | Sable, Wren | 1600 x 240, 280 | Misty pine road, watchtower, archery targets |
| Ember Shrine | Pyra, Morrow | 1400 x 220, 300 | Night shrine, braziers, volcano, arcane glyphs |
| Hollow Keep | Vesh, Echo | 1700 x 200, 310 | Dusk castle courtyard, glitch shards |

Layouts differ (size, depth, crate spots; spawns scaled from the yard's tested pattern). Gameplay is otherwise identical: no hazards (decision 2026-12-04).

**Picking:** local versus has a stage select after character select (thumbnails plus Random); the online lobby host cycles the stage with **5** (Random included). The server resolves Random at Begin, so every client gets the same concrete stage; the lobby keeps "Random" for the rematch. `dataVersion` now hashes every stage.

## Checks
- `npm test`: 607 passed (new: stage cursor, stage list and home stages, random-stage rules, server stage choice, every stage's spawns and crates in bounds).
- `npm run smoke`: PASS, including Select -> Stage (Old Market) -> match on that stage; online smoke PASS against a local server.
- Online: host set Ember Shrine in the lobby, the match ran there, 0 console errors.
- Art size: 788 KB for all six stages (256-colour palette PNGs; skies stay full colour to avoid banding).

## Screenshots
- `img/stages-v1-select.png`, `img/stages-v1-lobby.png`, `img/stages-v1-docks.png`, `img/stages-v1-keep.png`, `img/stages-v1-online-shrine.png`, `img/stages-v1-all-wide.jpg` (all six, 8-player zoom).

## Open
- Campaign mini-boss vs home stage alignment: decision D7 in the campaign spec.
- Per-stage music: still the two shared fight tracks.
