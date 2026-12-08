# Gemini brief: Tide sprite set (pilot after Kael)

Same method as `nano-banana-brief.md` (read its "Technical rules" and "Hit-reach contract" first; they apply unchanged). One Gemini chat, three passes: model sheet, pose sheets, fix-ups. Attach the anchor model sheet to every later prompt.

**Tide in one line:** the healer who learned that water also drowns. Control fighter, water element, flowing and smooth, never sharp or explosive.

| Locked | Free (let Gemini decide) |
|---|---|
| Young woman, calm and composed, water element | Face, hair length and style, exact build and age |
| Blue (#2f7fd0) outfit, pale-ice (#bfe6ff) flowing water cape or sash trailing behind | Tunic cut, trims, wraps, boots, how the cape is fastened |
| Strict side view facing right, one scale, one ground line | Line weight and shading inside the style rule |
| Standing height about 90 game px (about 360 px at 4x), body about 38 px wide | Head size and limb proportion (within about 20%) |
| Open-palm fighter (palms, not fists), fluid arm motion | How the limbs reach each pose |
| Flat magenta background, no effects, no weapons, no text | Everything else |

Do not use magenta anywhere on her. Keep the cape pale blue, not white, so it separates from the key.

---

## Pass 1: style lock and model sheet

PROMPT 1 (attach `kael` guard-stance frame as a style and scale reference, if you want the same look):

> Create a character model sheet for a 2D side-scrolling brawler (Streets of Rage feel, but original). Character: **Tide**, a young water mage and healer who fights with open palms. Blue tunic (#2f7fd0) with a lighter pale-ice (#bfe6ff) flowing cape or sash that trails behind her like a ribbon of water, dark trousers, soft boots, wrapped forearms, hair tied back. Calm, graceful, athletic build.
>
> Art style: **hand-painted 2D game sprite, bold clean dark outline (about 3 px at 90 px tall, slightly thicker on the outer silhouette), flat cel shading with exactly 3 tones per material (base, shadow, highlight), a thin warm rim light from the upper right, slightly exaggerated proportions (head about one quarter of body height, large readable hands and feet), no gradients, no texture noise, no painterly blur.**
>
> Show her in a neutral open-palm guard stance from three views side by side on one sheet: **strict side view facing right**, front three-quarter, back. Same height in all three. Plain flat pure magenta (#FF00FF) background, no ground shadow, no text, no labels, no frame. Do not use magenta anywhere on the character.

Reject if the side view is not a true profile, outline weight changes inside the figure, or the cape is hard to read as a silhouette. Keep the best as **the anchor**.

## Pass 2: pose sheets (anchor attached each time)

PROMPT 2 (template, 4 to 6 cells per image keeps the grid clean):

> Using the attached model sheet, draw **the same character, identical outfit, proportions, colours, outline and shading**, in these **N poses**, as **one single horizontal row of N poses** (or a grid of N equal cells) on flat magenta (#FF00FF). Every pose is **strict side view facing right**, same scale and camera distance, orthographic. Every figure stands on **one thin black ground line drawn under all of them**, feet on the line, centred in its cell with empty space around it. No text, no numbers, no cell borders, no cast shadows, no motion lines, no effects (water and ice are added separately in game). The cape trails behind her and follows the motion. Open palms, not fists.
>
> Poses, left to right:
> (paste a batch below)

**Batch A: locomotion (6)**
1. `idle`: relaxed open-palm guard, knees soft, lead palm at chest height, rear hand low and loose.
2. `walk1`: contact: lead leg forward, rear leg back, arms swinging easily, upright.
3. `walk2`: mirror of walk1.
4. `run1`: run stride, torso leaning forward, arms pumping with open hands, rear leg kicked back.
5. `run2`: opposite stride, one foot slightly off the ground.
6. `jump`: airborne tuck, lead knee higher, arms flowing out for balance.

**Batch B: states and reactions (6)**
7. `defend`: both forearms raised and crossed in front of face, hunched, knees bent.
8. `crouch`: deep coil, torso low and forward, arms tucked, ready to spring.
9. `hurt`: flinch, head and torso snapped back, arms flung back, eyes squeezed shut.
10. `fallBack`: airborne and tilting backward about 50 degrees, arms thrown back, legs trailing.
11. `lying`: flat on her back, head to the left, arms above head (ground contact at the body).
12. `holdOverhead`: standing, both arms straight overhead as if lifting something heavy (empty hands).

**Batch C: basic attacks (6). Reach matters, see table.**
13. `punchWind`: palm pulled back to the ribs, torso turned back, weight on rear leg.
14. `punchHit`: palm strike: lead arm fully extended forward at chest height, palm open and facing out, rear hand guarding.
15. `kickHit`: tidal kick: lead leg extended horizontally forward at waist height, torso leaning back, foot flexed.
16. `sweepKick`: low sweep: body dropped, lead leg extended along the ground, rear leg folded under, one hand braced forward.
17. `lunge`: surf slide: low forward lunge, lead leg long, rear leg trailing, both arms swept forward.
18. `dash`: fast forward dash, torso leaning hard forward, arms swept back, cape streaming straight behind.

**Batch D: specials (7)**
19. `pullPalm` (`palmPull`): lead arm out at shoulder height, palm open, fingers curling back as if drawing something toward her, torso leaning back.
20. `kneel`: down on one knee, one palm flat toward the ground, head bowed, concentrating.
21. `groundRaise`: still on one knee, both palms pressed to the ground, shoulders driving down.
22. `pushGather`: standing, both palms drawn back at the hip, torso coiled.
23. `pushPalms`: both palms thrust forward at chest height, torso leaning into it, rear leg braced.
24. `castUp`: lead arm thrust straight up with an open palm, torso tilted back (geyser).
25. `palmDown`: both palms pressing down and forward at hip height, torso hunched over them, stance wide.

**Batch E: grabs, throw, recoveries (5)**
26. `grabReach`: both arms reaching forward, hands open, torso leaning in.
27. `throwRelease`: mid-throw: front arm released forward and up, rear leg planted.
28. `recoverHigh`: follow-through after a palm strike: lead arm half-extended, relaxing to idle.
29. `recoverLow`: follow-through after a kick: lead leg half-raised, weight settling.
30. `recoverRaise`: follow-through after a raised arm: arm lowering from overhead.

**Batch F: get-up roll (5), its own row**

PROMPT R (anchor attached):

> Same character, identical outfit, proportions, colours, outline and shading. Draw **5 poses of her in a forward somersault roll**, strict side view facing right, as one row on flat magenta (#FF00FF), same scale and ground line as before. The body is **tightly tucked** (knees to chest, arms hugging, chin down) and rotated **clockwise** from upright by: 1) 50 degrees (leaning well forward, hands reaching toward the floor), 2) 122 degrees (head down at the ground, back arched), 3) 194 degrees (upside down, rolling over the shoulders), 4) 266 degrees (coming up on the back, feet swinging over), 5) 338 degrees (feet landing, almost upright, still tucked). Cape streams behind the motion, on the same side in all five. Nothing goes below the ground line. No effects, no motion blur, no shadows, no text.

## Pass 3: fix-ups

> Pose N is wrong: (what). Redraw only that pose, same character, same cell, same scale and ground line, keep everything else.

Common fixes: facing the wrong way, cape in front of the face, fists instead of open palms, hand short of the reach point, extra fingers, outline weight drift, trousers changing colour between sheets.

## Hit-reach contract for Tide (90 px tall, about 4x on the sheet)

| Pose | Reaching limb ends at about | Height above ground |
|---|---|---|
| `punchHit` (palm, attack1) | 55 px forward (palm) | 40 to 65 px |
| `kickHit` (attack2, run attack, jump attack) | 60 to 65 px forward (foot) | 15 to 55 px (jump attack: -5 to 50) |
| `pushPalms` (Tidal Wave) | palms at about 40 px, wave leaves from there | 40 to 60 px |
| `castUp` (Geyser) | palm overhead | 90 to 130 px |

Short reach means the pose is redrawn, never the hitbox moved (basic boxes are shared by every fighter, see CLAUDE.md).

## Acceptance (same as Kael)

1. Silhouette test at 90 px filled black: can you tell `punchHit`, `kickHit`, `castUp` apart, and is it clearly Tide (the cape ribbon)?
2. She separates from all 6 stage backdrops (blue on a blue stage is the risk, check the water-heavy ones first).
3. Reach test passes for the poses above.
4. Idle to walk to run to strike reads as one character.

## Wiring after delivery

Drop sheets in `assets/vendor/gemini-tide/`, copy `tools/build_frames.py` to a Tide version (new `SHEET_SCALE`, `FRAMES`, `POSES`), output to `assets/characters/tide/frames` and `data/frames/tide.json`. Poses with no art borrow the nearest frame and stay listed under `todo`. Add the Gemini sheets to `assets/LICENSES.md` (your call on whether AI art counts as self-made).
