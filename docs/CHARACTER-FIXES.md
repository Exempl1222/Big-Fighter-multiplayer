# Character fixes backlog

Minor character tweaks to fix later. Add a line when you spot something; tick it off when it ships.
Bigger design problems (clones, identity) live in `CHARACTER-REVIEW.md`, not here.

**Size:** S = a number in JSON, M = a pose or skin change, L = needs sim code.

## Where to fix

| Kind of fix | File |
|---|---|
| Damage, knockback, MP cost, frame timing | `data/characters/<fighter>.json` |
| Basic attack reach (all fighters) | `BASIC_HITBOXES` / `SIGNATURE_REACH` in `shared/src/moves.ts` |
| Poses, animation | `data/rigs/humanoid.json` |
| Look (parts, pivots, gear) | `data/skins/<fighter>.json`, `tools/build_skins.py`, `tools/gear.py` |
| Effects | `client/src/render/spriteFx.ts`, `tools/build_fx2.py` |
| Move guide text | `client/src/moveGuide.ts` (then `UPDATE_MOVESETS=1 npm test`) |

## Open

| Done | Fighter | Move / area | Issue | Size | Noted |
|---|---|---|---|---|---|
| [ ] | Rook | Steam Vent (D v J) | Hard to see and unclear what it does. Hitbox hard to read (now 300 x 75, zRange 50, active only 5 ticks). Blowback feels small (knockback [8, 4], push 220). Want: a bigger hitbox, much larger blowback, and a steam effect that matches the hitbox. | M | 2026-12-05 |

## Done

| Fighter | Move / area | Fix | Shipped |
|---|---|---|---|
