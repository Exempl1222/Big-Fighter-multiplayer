# Kael: complete art and move pack

> Retired: the Gemini route. The scripts it names were deleted on 2026-12-29 (in git history), the sheets stay as concept art; sprites now follow `SPRITE-PIPELINE.md`, "PixelLab route".

> Historical: this was the brief for the old cutout and Gemini art. Kael's current sprites are PixelLab frames (`data/frames/kael.json`).

Source of truth is `data/characters/kael.json`, `data/rigs/humanoid.json` and `data/skins/kael.json`. This pack is the input for the sprite brief in `nano-banana-brief.md`. Current frames: `kael-current-frames.png` (every pose Kael uses, drawn by the cutout rig).

## 1. Who he is

- **Role:** all-rounder, wind element, the wandering air monk. 500 HP, walk 4 px/tick, run 9, jump 13, one extra air jump.
- **Motion language:** circular, evasive, redirecting. Spirals, rings, streaks. Never heavy or rooted (`docs/CHARACTERS.md`).
- **Colours:** tunic teal `#4fb3a5`, scarf pale `#e8f6f3` with a teal stripe, skin warm, brown trousers and boots.
- **Current art:** Kenney Toon Characters 1 "male-adventurer", 7 cutout parts (torso, head, upper and lower arm, upper and lower leg, scarf gear), scaled 0.45, rendered about 88 px tall on a 960x540 canvas. Scarf is code-drawn gear.
- **Hurtbox:** 36 wide x 88 tall (px). Feet anchor on the ground at the body centre.

## 2. Every pose the game asks Kael for (33: 21 original + 7 new + 5 roll frames)

Angle convention in the rig: 0 = limb hangs straight down; front arm +90 = horizontal forward, +160 = overhead; negative torso = leaning forward.

| Pose | What the frame must show |
|---|---|
| `idle` | Relaxed guard. Weight even, knees soft, lead fist at chest height, rear hand low. Scarf trails back. |
| `walk1` | Walk contact A: front leg forward, rear leg back, arms counter-swing, upright. |
| `walk2` | Walk contact B: mirror of walk1 (legs and arms swapped). |
| `run1` | Run stride A: torso leaning forward, bent arms pumping, rear leg kicked back and bent. |
| `run2` | Run stride B: opposite stride, one foot off the ground (small bounce). |
| `jump` | Airborne tuck: knees up, front knee higher, arms out for balance. Used for rise, fall and jump recovery. |
| `defend` | Guard: both forearms raised in front of face and chest, hunched forward, knees bent. |
| `hurt` | Flinch: torso and head snapped back, arms flung back, eyes shut or squinting. |
| `fallBack` | Knocked airborne: body tilted ~50 degrees back, arms thrown back, legs trailing. |
| `lying` | Flat on back on the ground, head to the rear, arms above head. Anchor is the body centre on the ground (not the feet). |
| `crouch` | Deep coil: torso forward and low, knees bent, arms tucked. Wind-up for launchers and specials, get-up, pick-up. |
| `holdOverhead` | Both arms straight overhead, gripping (carrying a crate or lifting a foe). |
| `throwRelease` | Mid-throw: torso leaning forward, front arm released forward and up at ~100 degrees, rear leg planted back. |
| `punchWind` | Universal wind-up: torso coiled back, lead fist pulled back to the ribs, rear fist guarding, weight on the rear leg. |
| `punchHit` | Jab: lead arm fully extended forward at chest height (fist is the reach point), torso leaning into it, rear hand guarding. |
| `kickHit` | Front kick: lead leg extended horizontally forward (foot is the reach point), torso leaning back for balance, arms out. |
| `uppercutHit` | Uppercut: lead arm driven straight up past the head, torso rising and tilted back, rear leg planted. Used by rising strikes. |
| `spin` | Mid-spin: arms spread wide in a horizontal line, front leg extended. Reads as a rotation snapshot. |
| `windPalm` | Open palm thrust forward at shoulder height, torso leaning in, rear leg braced. Wind leaves the palm. |
| `castUp` | Lead arm thrust straight up overhead, open palm, torso tilted back, standing tall. |
| `barrierRaise` | Both arms raised up and back over the head (~150 degrees), chest open, rising off the ground. |
| `sweepKick` | NEW. Low leg sweep: body dropped, lead leg extended forward along the ground, rear leg folded under, one hand braced forward. |
| `kneeRise` | NEW. Rising knee: lead knee driven to chest height, fists guarding, rear leg stretched. |
| `risingSpin` | NEW. Rising spin kick: body leaning back and lifted off the ground, lead leg kicking up and over, arms flung out. |
| `palmDown` | Existing, now also used by `downburst`: both palms pressing down and forward at hip height, hunched over them. |
| `rollA` to `rollE` | NEW. Forward somersault, tucked, 72 degrees apart (50, 122, 194, 266, 338 clockwise). Used by `getUpRoll` (A to E) and `getUpRollBack` (E to A). See `kael-roll-frames.png`. |
| `recoverHigh` | NEW. Follow-through after a punch, palm or release: lead arm half-extended, relaxing back toward idle. |
| `recoverLow` | NEW. Follow-through after a kick: lead leg half-raised, weight settling. |
| `recoverRaise` | NEW. Follow-through after an uppercut or upward cast: lead arm lowering from overhead. |

## 3. Moveset and frame data

Frames run in order; `ticks` at 30 per second. **HIT** marks the active frame where the hitbox exists (x, y = offset from body centre and height above ground; w, h = size, all px). The attack pose on that frame must visibly reach the hitbox.

| Move | Input | MP | Frames (pose x ticks) | Active frame (hitbox) | Hit result | Cancel |
|---|---|---|---|---|---|---|
| `attack1` |  |  | punchWindx2 > punchHitx3* > recoverHighx3 > idlex2 | x10 y40 w45 h25 (reach 55) | dmg 25, kb [2, 0], no knockdown | into galeShot;  |
| `attack2` |  |  | punchWindx2 > kickHitx3* > recoverLowx3 > idlex3 | x10 y20 w50 h35 (reach 60) | dmg 30, kb [3, 0], no knockdown | into galeShot, spinKick, downburst;  |
| `attack3` |  |  | punchWindx3 > uppercutHitx4* > recoverRaisex3 > idlex5 | x5 y20 w60 h50 (reach 65) | dmg 45, kb [5, 7], knockdown |  |
| `runAttack` |  |  | punchWindx2 > kickHitx4* > recoverLowx3 > idlex5 | x10 y15 w55 h45 (reach 65) | dmg 50, kb [6, 6], knockdown |  |
| `jumpAttack` |  |  | punchWindx2 > kickHitx6* > jumpx4 | x0 y-5 w60 h55 (reach 60) | dmg 40, kb [4, 4], knockdown |  |
| `spinKick` | D^A | 80 | crouchx3 > risingSpinx8* > recoverRaisex3 > idlex3 | x-10 y0 w90 h110 (reach 80) | dmg 60, kb [4, 9], knockdown | jump cancel after the hit connects |
| `galeShot` | D>A | 50 | punchWindx4 > windPalmx2 > recoverHighx3 > idlex5 | spawns galeShot |  |  |
| `cyclone` | D>J | 150 | crouchx4 > spinx4* > spinx4* > spinx4* > recoverRaisex3 > idlex5 | x-10 y15 w95 h75 (reach 85) | dmg 36, kb [2, 2], knockdown, multi-hit | jump cancel after the hit connects |
| `downburst` | DvA | 90 | crouchx6 > palmDownx5* > recoverHighx3 > idlex7 | x-150 y0 w300 h70 (reach 150) | dmg 55, kb [6, 4], knockdown |  |
| `tempestLeap` | D^J | 85 | crouchx3 > barrierRaisex4* > spinx4* > jumpx6 | x-5 y15 w85 h85 (reach 80) | dmg 28, kb [3, 8], knockdown, multi-hit |  |
| `tornado` | DvJ | 80 | crouchx5 > spinx3 > recoverRaisex3 > idlex7 | spawns tornado |  |  |
| `galeKick` |  |  | punchWindx2 > kickHitx6* > recoverLowx3 > idlex4 | x10 y10 w55 h30 (reach 65) | dmg 35, kb [6, 2], no knockdown |  |
| `sweep` |  |  | crouchx3 > sweepKickx4* > recoverLowx3 > idlex5 | x10 y0 w60 h20 (reach 70) | dmg 30, kb [2, 3], knockdown |  |
| `risingKnee` |  |  | crouchx6 > kneeRisex4* > idlex3 | x10 y20 w40 h60 (reach 50) | dmg 40, kb [3, 8], knockdown | jump cancel after the hit connects |

`*` = the frame carrying the hitbox. Basic hitboxes (attack1-3, runAttack, jumpAttack) are the shared boxes in `shared/src/moves.ts`; the table shows the shared box, not the JSON value.

Non-attack states (idle, walk, run, jump, defend, hurt, fall, lying, getUp x3, pick, throw) use the poses in section 2: `getUp` = crouch then idle; `getUpRoll` = crouch moving 9 px/tick forward or back; `pick` = crouch then holdOverhead; `throw` = holdOverhead then throwRelease.

## 4. Projectiles and effects (not in the sprite set, but the art must sit with them)

- **galeShot:** 30x20 px, speed 11, damage 55. Spiral of white-teal wind rings, fired from an open palm.
- **tornado:** 70x120 px, speed 3, pierces, drags foes in (pull), damage 12. Slow white-teal funnel, 70x120, spawns 40 px ahead of him.
- Hit sparks and trails are wisps that curl (never straight sparks). Spin kick, cyclone and leap leave curling wind arcs.

## 5. Pose fixes already shipped (from `docs/MOTION-AUDIT.md`)

`sweepKick` (sweep), `kneeRise` (risingKnee), `risingSpin` (spinKick), `palmDown` reused for `downburst`, and `recoverHigh` / `recoverLow` / `recoverRaise` on the trailing frames of most attacks. `tornado` keeps `spin` (a whirlwind reads fine as a spin). Total move durations did not change; only the pose on the first 2 to 3 recovery ticks did. See `new-poses-sheet.png` for all new poses on every fighter.
