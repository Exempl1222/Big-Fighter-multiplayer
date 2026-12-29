# Nano Banana brief: Kael sprite set (pilot)

> Retired: the Gemini route. The scripts it names were deleted on 2026-12-29 (in git history), the sheets stay as concept art; sprites now follow `SPRITE-PIPELINE.md`, "PixelLab route".

> **Start with `docs/art/SPRITE-PIPELINE.md`** (the full flow) and `docs/art/SPRITE-LESSONS.md` (what went wrong the first time). This brief holds the base prompt and per-round prompts.

How to use: run it in **three passes** in one Gemini chat so the character stays consistent. Attach `kael-current-frames.png` (identity and pose reference) to pass 1. Copy the blocks marked PROMPT. Everything else is notes for you.

**Why pose-per-cell sheets:** the game already names every frame by pose (`punchHit`, `uppercutHit`, ...). One image per pose name replaces the cutout puppet one for one, so combat timing, hitboxes and facing do not change. Kael needs 28 poses (21 original, 7 new, see `KAEL-PACK.md`). `palmDown` already existed in the rig but Kael did not use it until now.

**Decide before you start (my defaults in brackets):** art style [bold-outline cel shaded, below]; whether AI art counts as "self-made" for `assets/LICENSES.md` [your call, it is a repo rule]; background colour [flat magenta `#FF00FF`, keyed out later].

---

## Interpretation latitude (what Nano may change, what it may not)

Let Nano interpret him. The brief locks **identity and function**, not exact drawing.

| Locked (must survive) | Free (let Nano decide) |
|---|---|
| Wandering air monk, light and agile, a wind element | Face, hair shape, exact build and age |
| Teal and pale-white palette, a long pale scarf that trails behind | Tunic cut, trims, wraps, belt, boots, how the scarf is tied |
| Strict side view facing right, one scale, one ground line | Line weight and shading details inside the style rule |
| Standing height about 88 game px, body about 36 px wide, drawn at 4x | Head size and limb proportion (within about 20% of the figure above) |
| The reach points in the hit-reach contract (fist, foot, palm end where the table says) | How the limbs get there |
| Flat magenta background, no effects, no weapons, no text | Everything else |

If proportions drift, the **art is rescaled to the standing height and hurtbox**, never the other way round. If a drawn fist or foot ends short of the reach point at the hit pose, the pose is redrawn, because the basic hitboxes are shared by every fighter.

## Do the moves need their own sprites? (poses vs effects)

Two layers, and only the first is in this brief:

1. **Body poses (this brief).** 28 for Kael. They carry every move: a special is just a sequence of these poses (wind-up, active, recover), so no move needs its own body art.
2. **Effects (a second brief, after the body is approved).** Gale Shot spiral, Tornado funnel, wind rings (air jump, spin kick, cyclone trail), crescent and spin arcs, hit sparks and launch burst, wisps. Today these are drawn in code (`elementDraw.ts`, `spriteFx.ts`). They should be redone **after** the body so their colour, line weight and shapes match the final look. Kael's effect list is in `KAEL-PACK.md` section 4.

How a move ties to his identity: the pose says **what the body does** (push, lift, spin), the effect says **what the element does** (wind curls, circles, redirects), and the hit-reach contract keeps both honest against the hitbox. That is why the audit fixed poses first.

## Pass 1: style lock and model sheet

PROMPT 1 (attach `kael-current-frames.png`):

> Create a character model sheet for a 2D side-scrolling brawler (Streets of Rage / Little Fighter feel, but original). Character: **Kael**, a young wandering air monk. Keep his identity from the attached frames: short orange-brown hair, teal tunic (#4fb3a5), long pale scarf (#e8f6f3) with a teal stripe that trails behind him, brown trousers and boots, wrapped fists. Athletic, light, agile build.
>
> Art style: **hand-painted 2D game sprite, bold clean dark outline (about 3 px at 90 px tall, slightly thicker on the outer silhouette), flat cel shading with exactly 3 tones per material (base, shadow, highlight), a thin warm rim light from the upper right, slightly exaggerated proportions (head about one quarter of body height, large readable hands and feet), no gradients, no texture noise, no painterly blur.**
>
> Show him in a neutral fighting-idle pose from three views side by side on one sheet: **strict side view facing right**, front three-quarter, back. Same height in all three. Plain flat pure magenta (#FF00FF) background, no ground shadow, no text, no labels, no frame. Do not use magenta anywhere on the character.

Pick the best result. Reject it if the side view is not a true profile, the outline weight changes inside the figure, or the scarf is hard to read as a silhouette. Re-roll until the side view is right, then keep that image as **the anchor**: attach it to every later prompt.

## Pass 2: pose sheets (repeat per batch, attach the anchor each time)

PROMPT 2 (template):

> Using the attached model sheet, draw **the same character, identical outfit, proportions, colours, outline and shading**, in these **N poses**, laid out in a grid with **N equal cells** on a flat magenta (#FF00FF) background. Every pose is **strict side view facing right**, same scale, same camera distance, orthographic (no perspective, no foreshortening of the whole body). Each figure stands on an **imaginary common ground line at the same height in every cell**, centred horizontally in its cell, with clear empty space around it. No text, no numbers, no cell borders, no ground, no cast shadows, no motion lines, no effects (effects are added separately in game). Scarf trails behind him and follows the motion.
>
> Poses, left to right, top to bottom:
> (paste the batch below)

**Batch A: locomotion and states (8 poses)**

1. `idle`: relaxed guard, weight even, knees soft, lead fist at chest height, rear hand low.
2. `walk1`: walk contact: lead leg forward, rear leg back, arms counter-swinging, upright.
3. `walk2`: mirror of walk1 (the other leg and arm forward).
4. `run1`: run stride, torso leaning well forward, arms pumping bent, rear leg kicked back.
5. `run2`: opposite run stride, one foot slightly off the ground.
6. `jump`: airborne tuck, knees up (lead knee higher), arms out for balance.
7. `defend`: both forearms raised in front of face and chest, hunched forward, knees bent.
8. `crouch`: deep coil, torso low and forward, knees bent, arms tucked in, ready to spring.

**Batch B: reactions (4 poses)**

9. `hurt`: flinch, head and torso snapped back, arms flung back, eyes squeezed shut.
10. `fallBack`: knocked airborne and tilting backward about 50 degrees, arms thrown back, legs trailing.
11. `lying`: flat on his back on the ground, head to the left, arms above head. (Ground contact at the body, not the feet.)
12. `holdOverhead`: standing, both arms straight overhead as if lifting something heavy (empty hands).

**Batch C: attacks (9 poses). Reach matters, see the table below.**

13. `punchWind`: coiled wind-up, torso turned back, lead fist pulled to the ribs, weight on the rear leg.
14. `punchHit`: jab: lead arm fully extended forward at chest height, torso leaning into it, rear hand guarding.
15. `kickHit`: front kick: lead leg extended horizontally forward at waist height, torso leaning back for balance.
16. `uppercutHit`: uppercut: lead fist driven straight up past the head, torso rising, rear leg planted.
17. `spin`: mid-spin snapshot: arms spread wide in a horizontal line, one leg extended, body slightly blurred-free (no blur).
18. `windPalm`: open palm thrust forward at shoulder height, torso leaning in, rear leg braced.
19. `castUp`: lead arm thrust straight up overhead with an open palm, torso tilted back.
20. `barrierRaise`: both arms swept up and back over the head, chest open, feet just leaving the ground.
21. `throwRelease`: mid-throw: torso leaning forward, front arm released forward and up, rear leg planted back.

**Batch D: the new poses (shipped in the game data; `new-poses-sheet.png` shows them on the old rig)**

22. `sweepKick`: low leg sweep: body dropped, lead leg extended forward along the ground, rear leg folded under, one hand braced forward.
23. `kneeRise`: rising knee strike: lead knee driven up to chest height, both fists guarding, rear leg stretched.
24. `risingSpin`: rising spin kick: body leaning back and lifted off the ground, lead leg kicking up and over, arms flung out.
25. `palmDown`: both palms pressing down and forward at hip height, torso hunched over them, stance wide.
26. `recoverHigh`: follow-through after a punch: lead arm half-extended, relaxing back toward idle.
27. `recoverLow`: follow-through after a kick: lead leg half-raised, weight settling.
28. `recoverRaise`: follow-through after an uppercut: lead arm lowering from overhead.

Run batches of 4 to 9 per image. Gemini keeps a grid cleaner at 4 to 6 cells, so split batch A, C and D in half if cells drift.

## Roll after getting up (Kael): 5 extra sprites

Today every fighter's get-up roll is the `crouch` pose sliding 90 px, which reads as a shift. The roll is now a real tumble: five tucked poses, 72 degrees apart, 2 ticks each (one full turn in 10 ticks). `kael-roll-frames.png` shows them on the old rig (`crouch` and `idle` bookend it) **against the ground**: the yellow line is the ground (y = 0), the brown band below it is underground, and the dashed line is the 88 px standing height. The **back roll is the same five frames played in reverse**, so no extra art.

PROMPT R (same chat, attach the anchor model sheet and `kael-roll-frames.png`):

> Same character, identical outfit, proportions, colours, outline and shading. Draw **5 poses of him in a forward somersault roll**, strict side view facing right, as 5 equal cells on flat magenta (#FF00FF), same scale and ground line as before. The body is **tightly tucked** (knees to chest, arms hugging, chin down) and is rotated **clockwise** by these angles from upright: 1) 50 degrees (leaning well forward, hands reaching toward the floor), 2) 122 degrees (head down at the ground, back arched), 3) 194 degrees (upside down, rolling over the shoulders), 4) 266 degrees (coming up on the back, feet swinging over), 5) 338 degrees (feet landing, almost upright, still tucked). Scarf streams behind the motion. No effects, no motion blur, no shadows, no text.

Rules: the tumble stays inside the standing figure's height (about 88 game px tall; the roll is compact, roughly 60 px across); **nothing may go below the ground line, scarf and hands included** (the rig version does dip its scarf in `rollD`, do not copy that), and the body may float slightly while upside down (`rollC`) but should read as rolling over the ground, not flipping in the air; keep the scarf on the same side in all five so the sequence reads as one rotation. Acceptance: put the five in a row and check the head travels a smooth circle around the hip with no pose that looks like a different character.

## Pass 3: fix-ups (per image)

PROMPT 3: "Pose N is wrong: (what). Redraw only that pose, same character, same cell, same scale and ground line, keep everything else." Common fixes: facing the wrong way, scarf in front of the face, hand not reaching the hit point, extra fingers or limbs, outline weight drift.

---

## Hit-reach contract (the "hitbox matches the sprite" rule)

Game canvas is 960x540 and Kael stands **88 px tall** (hurtbox 36 px wide). Draw each figure about **4x** that (about **350 px standing height** in a 512x512 cell) so it downsamples cleanly. Reach is measured **forward from the body centre line**, in game px (multiply by 4 for the sheet).

| Pose | The reaching limb must end at about | At this height above ground |
|---|---|---|
| `punchHit` (attack1) | 55 px forward (fist) | 40 to 65 px (chest) |
| `kickHit` (attack2) | 60 px forward (foot) | 20 to 55 px (waist) |
| `uppercutHit` (attack3) | 65 px forward and up (fist) | 20 to 70 px |
| `kickHit` (run attack) | 65 px forward | 15 to 60 px |
| `kickHit` (jump attack) | 60 px forward, below the body | -5 to 50 px |
| `spin` (spin kick) | 80 px either side | 0 to 110 px |
| `windPalm` | palm at about 40 px, projectile leaves from there | 40 to 60 px |

I will check the delivered art against these with a pixel test (reach of the opaque pixels at the hit frame vs the hitbox). Poses that fall short get redrawn, not the hitbox moved (the basic boxes are shared by all fighters).

## Technical rules for every image

- **Strict profile facing right.** The game mirrors for left, so no asymmetric text, logos or one-sided details that break when flipped (the scarf is fine).
- **One scale, one ground line**, feet on the line in standing poses; I align by the lowest opaque pixel and the horizontal centre of the torso.
- **Flat magenta #FF00FF background only.** No glow or particles touching the figure (they bleed into the key).
- **No effects, no weapons, no motion blur, no shadows.** Wind, trails and hit sparks are separate sprites.
- **Same outfit in every pose.** Check scarf colour, belt, boot colour, hair shape.
- Delivery: PNG, one file per sheet, plus the pose order. I slice, key out the magenta, trim, align and scale in a script (`tools/slice_sheet.py`, to be written) and wire them into the renderer as a per-pose image (`pose name -> image`) instead of the rig solve.

## Acceptance checklist (go / no-go on the pilot)

1. Silhouette test: shrink to 90 px and fill black. Can you tell `punchHit`, `kickHit`, `uppercutHit` apart? Is it clearly Kael?
2. Place on all 6 stage backdrops: does he separate from the background?
3. In game next to the old Kael: would a stranger pick the new one blind?
4. Reach test passes for the 7 poses above.
5. Idle to walk to run to punch looks like one character, not a collage.

If 1 and 3 fail, stop: the style is wrong, not the execution. If 4 or 5 fail, it is fixable with redraws.

## Honest limits

- Gemini will drift between sheets (proportions, outline weight, hand shapes). The model sheet and "same character" wording reduce it but do not remove it. Budget for re-rolls, roughly 2 to 3 per sheet.
- It does not reliably hit exact grid alignment or exact limb angles. The script normalises placement; limb angles come from the words, so expect to iterate on the attack poses.
- Spin and fast moves lose their motion feel as stills. That is why `recover` and smear overlays are in the plan.
- 28 stills for Kael, and the roster's shared poses plus a few per-fighter ones (headLunge, shoulderLean, armsRaised, palmPull, powerBurst, stompDown) come to roughly 250 stills. Pilot Kael first and cost it before committing.

## Status of the Kael sprite pilot, and the next Gemini round

Live in the game now (`data/frames/kael.json`): guard/idle, walk x2, run x2, jump, hurt, fall back, lying, crouch, hold overhead, side kick, uppercut, high spin kick, palm lunge, arms-out spin, arm-raise (barrier), low sweep, knee. Everything else Kael uses borrows the nearest frame (the `todo` list in the JSON), and the get-up roll is the crouch frame turned. Other fighters keep the cutout rig (frame-per-pose does not scale to the roster).

Layout drift seen in round 1: Gemini scattered figures on a big canvas, mixed scales between sheets (sheets 2, 3, 7 were about 1.5x sheet 6) and drew the roll in white trousers. `tools/slice_sheet.py` copes with scatter; scale is fixed per sheet in `tools/build_frames.py` (`SHEET_SCALE`).

Round 2 prompt (attach the guard-stance sheet with the ground line as the layout and scale reference):

> Same character, identical outfit (brown tunic, teal sash, TAN trousers, white scarf), outline and shading, same scale as the attached reference. Draw **one single horizontal row of 5 poses** on flat magenta (#FF00FF), strict side view facing right, every figure standing on one thin black ground line drawn under all of them, feet on the line, same size as the reference. No text, no effects. Poses: 1) `punchWind` rear fist chambered at the hip, front hand guarding; 2) `punchHit` straight jab, fist at shoulder height 88 px (352 px on this sheet) ahead of the body centre; 3) `defend` proper block, both forearms crossed in front of the face, knees bent; 4) `throwRelease` front arm thrown forward and up, rear leg planted; 5) `palmDown` front hand pressed down toward the floor, body leaning forward.

Then the roll again as its own row (tan trousers this time), and `recoverHigh/Low/Raise` stay a blend of existing frames.

## Walk and run cycles (round 3)

Walk and run are two near-identical stances today, which reads as a shuffle. The renderer already plays any number of frames (`WALK` / `RUN` in `tools/build_frames.py`), so more art drops straight in. Prompt (attach the guard-stance sheet as the scale and layout reference):

> Same character, outfit and scale as the attached reference, strict side view facing right, one row on flat magenta (#FF00FF) with one thin black ground line, feet on the line. Draw a **6-frame walk cycle** (contact right foot forward, down, passing with legs together, up, contact left foot forward, passing) with arms swinging opposite to the legs and fists loosely closed, then a **separate row with an 8-frame run cycle** (contact, down, push-off, flight, contact on the other foot, down, push-off, flight), torso leaning forward, fists pumping. No text, no effects.

## Tide in rig format (parts sheet, Route A) — SUPERSEDED

> Tide shipped as frame-per-pose sheets instead (see `TIDE-PROMPTS.md` and `SPRITE-PIPELINE.md`). Kept for fighters that use the parts-rig route.

Frame-per-pose does not scale to the roster, so Tide is drawn as **parts** and the cutout rig poses them. Every one of the 65 rig poses, every weapon swing and every special then works with no extra art. Exact limb positions for every pose (for frame-per-pose sheets) are in `POSE-SPEC.md`.

Prompt 1, the look (attach the Kael guard-stance sheet for style and line): a model sheet of Tide, the healer who learned that water also drowns. Calm, composed, flowing. Deep blue (#2F7FD0) wrap tunic with wave-pattern trim in pale aqua (#BFE6FF), loose pale trousers, wrapped forearms, soft boots, a long hair braid, a long flowing wave ribbon from the upper back. Smooth curves, never sharp. Side view facing right, front three-quarter, back, same height, flat magenta (#FF00FF).

Prompt 2, the parts sheet (attach Tide's model sheet):

> Same character, outfit, colours, outline weight and shading as the attached Tide model sheet. Draw her as **separate cutout puppet parts**, each upright and large in its own cell of a grid (4 columns x 2 rows, equal cells, 10% empty margin, nothing touching the cell edges) on flat magenta (#FF00FF). No text, no labels, no shadows, no overlap between parts, no cell borders. Every part is drawn **side view, as if the figure faces right**, with flat even lighting so it can rotate without a visible light direction. The same limb piece is used for left and right, so no logos or details on one side only.
> Cell 1 **head**: hair and braid included, chin at the bottom, **no neck**, face looking right, about as wide as tall.
> Cell 2 **torso**: from the hem of the tunic at the bottom to the shoulders at the top, side view, **no head, arms, legs or ribbon**, about twice as tall as wide. A rounded shoulder cap at the top-centre where the arm will attach, and the waist at the bottom-centre where the legs attach.
> Cell 3 **upper arm**: the sleeve from shoulder to elbow, hanging **straight down**, the shoulder joint at the exact top-centre, a rounded end at the elbow, about 3.5 times as tall as wide.
> Cell 4 **forearm and fist**: elbow at the exact top-centre, wrapped forearm, closed fist at the bottom, hanging **straight down**, about 4 times as tall as wide.
> Cell 5 **thigh**: the trouser leg from hip to knee, hanging **straight down**, hip joint at the exact top-centre, about 3 times as tall as wide.
> Cell 6 **lower leg and boot**: knee at the exact top-centre, the shin, and a boot at the bottom with the **toe pointing right**, hanging straight down.
> Cell 7 **ribbon**: the long wave ribbon, hanging **straight down** from its attachment point at the exact top-centre, smooth S-curves, flat colour, about 8 times as tall as wide.
> Cell 8 **hand open** (spare): the open palm and fingers, wrist at the exact top-centre, hanging straight down, for palm strikes and casting.
> Every limb piece extends about 8% past its joint as a rounded cap, so adjoining pieces overlap cleanly when they rotate. Proportions (height to width): head 1:1, torso 2:1, upper arm 3.5:1, forearm 4:1, thigh 3:1.

When it comes back: I key the magenta, split the eight parts, set each pivot to its top-centre, take lengths from the rig proportions, and write `assets/characters/tide/` plus `data/skins/tide.json` in the existing skin format (`build_skins.py` shows it). That builder is not written yet; it needs the sheet to calibrate against.
