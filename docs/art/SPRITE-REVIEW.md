# Sprite review: best-in-class sprite logic vs our pipeline

Written after the Brakka walk/run fix (December 2026). Companion to `SPRITE-PIPELINE.md` (the flow) and `SPRITE-LESSONS.md` (what went wrong).
This doc says what good looks like, where we stand, and what to change, in priority order.

## Bottom line

Our pipeline is **strong on identity** (same face, outfit and scale on every frame, gated by `pack_check`) and **weak on motion**.
We brief Gemini with poses, not motion. Nothing checks that frames move enough or move in time with the sim, and the renderer was not
tuned for painted art drawn at 4x and shown small. Every locomotion complaint so far traces to one of those three gaps, not to the
character designs.

Top five changes, in order:

1. **Design strides from speed.** Every walk/run prompt states the step length (from `walkX`/`runX` and the target cadence) and the arm
   and leg position per frame. Build this into `tools/sprite_prompts.py` so every fighter gets it, not one patch at a time.
2. **Lock the torso in profile.** Motion comes from the joints. A figure turned toward the camera is unusable, and that is how Brakka lost his arms.
3. **Add motion gates to `pack_check`:** arm/torso change per frame, legs passing, and art stride vs sim stride. Today it only gates
   identity (head size, head steadiness, colour).
4. **Render for painted art:** mipmaps (shipped), then a 2x canvas so retina screens get full detail, then pre-scaled frames.
5. **Judge motion on video at full speed**, not on stills and contact sheets.

## Key terms

- **Cycle:** a looping set of frames (walk, run, idle). **Cadence:** steps per second. **Step length:** distance between the feet at contact.
- **Foot slide:** the drawn foot moves over the ground while it should be planted. It happens when step length x cadence differs from the sim speed.
- **Contact / passing pose:** in a walk, contact is both feet down at full stride; passing is the free leg swinging past the standing one.
  Without passing poses the legs never cross and the walk reads as a shuffle.
- **Counter-swing:** the arm opposite the forward leg swings forward. It sells weight and direction more than the legs do at small sizes.
- **Startup / active / recovery:** the frame-data phases of an attack, which match the animation phases anticipation / action / follow-through.
- **Minification aliasing:** the sparkle and crawl you get when a big texture is drawn much smaller without mipmaps.

## What best in class does

The commercial benchmarks are hand-drawn: Skullgirls averages about 1,300 frames per character<sup>1</sup>, and Streets of Rage 4 about
1,000 per playable character and 300 to 400 per enemy<sup>2</sup>. We have 40 to 60 per fighter, so frame count is not the bar to match.
The principles behind those games are, and most of them cost nothing extra per frame:

| Area | Principle | Why it matters at our size |
|---|---|---|
| Motion design | Key poses carry the read: contact and passing for walks; contact, push-off, flight and knee drive for runs | At 90 px tall the eye reads the silhouette, not the detail |
| | Counter-swing and overlap (scarf, kilt) lag the body by a frame | The cheapest way to make few frames feel fluid |
| | Moves are animated to frame counts: anticipation = startup, action = active, follow-through = recovery<sup>1</sup> | The art and the hitbox agree; players read the timing from the art |
| Motion fit | Movement speed and stride are designed together; cadence is derived, never guessed<sup>3</sup> | Foot slide is a speed mismatch, the most common locomotion bug<sup>3</sup> |
| | Playback follows distance moved for locomotion, and time for everything else | Slowed, diagonal or depth movement stays in step |
| | One anchor policy per cycle (head-locked or foot-locked), and the art is drawn for it | Mixed policies give shake or skating |
| Consistency | One model sheet, fixed scale, fixed outline weight at display size | Drift reads as a different character |
| Rendering | Author at about 2x display size, scale down offline with a good filter, mipmaps on, render at device resolution | Painted detail survives the shrink and does not sparkle |
| Process | Review in motion at full speed, frame by frame for timing, side by side with the other fighters | Stills hide timing and slide |

## Scorecard: our pipeline against it

| Principle | Status | Evidence |
|---|---|---|
| One model sheet, outfit lock, face checks | **Strong** | `sprite_prompts.py` outfit lock, `match_heads`, `pack_check` colour drift |
| Scale and head size held | **Strong** | `match_heads`, `head_check.py`; gate fails over 7 percent |
| Anchor policy | **Strong, one gap** | head-locked by `stabilise`; but the art is not drawn for it (feet are not planted against the sim speed) |
| Own poses per fighter (silhouette identity) | **Strong** | pose-share check, Sheet G signature poses, `pack_check` warns under 3 |
| Key poses specified | **Partial** | walk prompt names contact and passing, but not where the arms and feet are per frame |
| Counter-swing, overlap | **Gap** | one line ("arms counter-swinging"); Brakka's arms change 7 percent per frame vs 30 to 43 percent for the others |
| Torso stays in profile | **Gap** | not in the prompt; Gemini turned the swing frames to camera and they were cut |
| Stride designed from speed | **Gap** | runs drawn 1.7x (Brakka) to 3.3x (Tide) too short for `runX`; now 1.15x to 2.19x after the timing fix |
| Distance-driven locomotion | **Fixed** | `step` on walk/run cycles (December 2026) |
| Attack art tied to frame data | **Partial** | `signature-poses.md` gives hit reach per hit frame; no check that the startup/active split shows in the art |
| Rendering for painted art | **Partial** | mipmaps shipped; canvas still 960x540 (soft on retina); frames shrunk about 4x at runtime |
| Motion gates | **Gap** | `pack_check` has no arm, leg or stride check |
| Review in motion | **Partial** | `sprite_playtest.mjs` takes stills; slide and shake were found from your screen recordings |

## Principles from the Brakka addendum to roll out to every fighter

From `BRAKKA-PATCHES.md`, written so they apply to any grounded fighter:

1. **Profile lock, with a small shoulder twist.** Hips stay side-on; the shoulders twist against them by at most about 20 degrees (chest shows
   a little when the near arm is back, back shows a little when it is forward), never square to the camera. The swing comes from the
   shoulder joint. A strict "never turn the chest" lock was too strict: it left Gemini no cue to tell the two halves of a cycle apart.
2. **Arms per frame, not per cycle.** Each walk/run figure says where both arms are (forward fist at chest or chin height, back elbow behind the hip).
3. **Passing poses named and described** (free knee lifted beside the standing knee, feet close under the hips).
4. **Stride from speed.** Step length = speed x 30 / cadence. Targets: walk 2.5 steps a second, run 3.75 (2 ticks a frame). Express it as a
   fraction of standing height, which Gemini follows better than pixels. Today's fighters:

   | Fighter | Walk step (x height) | Run step (x height) |
   |---|---|---|
   | Kael (`walkX` 4, `runX` 9) | 0.55 | 0.82 |
   | Tide (`walkX` 3.8, `runX` 8.5) | 0.51 | 0.76 |
   | Brakka (`walkX` 3.4, `runX` 7.5) | 0.45 | 0.67 |
   | Pyra | floats; glide is timed, no stride | |

   Runs above about 0.8x height look like leaping. If a fighter's `runX` asks for more, that is a gameplay question (lower `runX`), not an art one.
5. **Flight frames in the run** (both feet off the ground) on fixed figures, so the bounce is in the art and the code hop can be 0.
6. **Measure after the build**: arm/torso change of 30 percent or more per frame, legs passing, stride within 15 percent of the target.
7. **Second half mirrors the first.** Frames n/2 later swap which leg and arm lead (the far leg forward, the near arm forward, a little
   more back showing). Brakka's patch copied the first half, so the same leg led every step (a gallop). `pack_check` measures it
   (colour change half a cycle apart vs between neighbours, 0.65+); a repeating half is redrawn as a new image of that half only
   (`python3 tools/locomotion.py --halves <fighter> walk|run`), since Gemini ignored edit requests.
8. **Body part by body part, per figure.** Each walk and run figure is written as Arms, Torso, Waist and hips, Legs (the head stays
   facing ahead), in near/far terms rather than left/right, which Gemini mixed up. The shoulder twist follows the arms, so in the
   run it flips at push-off, not at the half. The whole cycle goes in one image: separately drawn halves drifted in style and size.
9. **One style per pack.** Walk and run frames come from the same drawing style as the idle and attacks (Brakka's first rig was cut
   from a smoother patch and looked like a different character). When a cycle is cut and animated (`tools/rig_locomotion.py`), cut it
   from a figure on the pack's main style sheet; when Gemini repeats the second half, rig it from that style rather than re-roll.

## Roadmap

| When | Change | Who builds it |
|---|---|---|
| Now | Principles 1 to 5 into `tools/sprite_prompts.py` (the generator, so every brief gets them); regenerate the briefs | Sonnet (prompt text from this doc) |
| Now | Motion gates in `pack_check`: arm/torso change, leg passing, stride vs `walkX`/`runX` | Sonnet |
| Now | `sprite_playtest.mjs` records a video of walk and run at full speed next to the stills | Sonnet |
| Next | Brakka patch 4 and a Tide run re-roll (the two worst); Kael `runc1` head size fix in the builder | owner (Gemini), then Sonnet |
| Next | 2x canvas: 1920x1080 with every camera zoomed 2x, so retina screens get full detail | Opus (touches every scene and the HUD) |
| Later | Frames scaled offline to 2x display size with a Lanczos filter (smaller files, sharper result than runtime scaling) | Sonnet |
| Later | Startup/active/recovery check: the active frame's art reaches the hitbox (`signature-poses.md` reach data) | Opus |

## Devil's advocate

- **Gemini may not hold motion across a sheet.** It is good at one striking pose and weak at eight related ones. If patch 4 still comes
  back stiff, the better route for locomotion may be a hybrid: Gemini draws the key poses (contact, passing) and the in-betweens come
  from the rig, or from a model good at in-betweening.
- **Frame count may be the ceiling.** A 6-frame walk will never match a hand-drawn 12-frame one. Low frame counts can look deliberate if
  the key poses are strong and the timing is snappy, but that has to be the intended style, chosen on purpose.
- **Measuring can mislead.** My stride and arm numbers come from silhouettes (accurate to about 15 percent). They catch the big misses;
  final calls still need eyes on video.
- **Speed is a design choice too.** Runs are fast (`runX` 7.5 to 9.5) for game feel. Shorter strides at slightly lower speed may play just
  as well and look much better. Worth a quick playtest before re-rolling art to chase the current speeds.

## Sources

1. Lab Zero, [On Animation in Skullgirls](https://skullgirls.com/?p=231) (about 1,300 hand-drawn frames per character; moves animated to set frame counts); Mariel Cartwright, [Animation Bootcamp: Fluid and Powerful Animation within Frame Restrictions](https://gdcvault.com/play/1020575/Animation-Bootcamp-Fluid-and-Powerful) (GDC 2014: key frames, anticipation and timing under frame limits).
2. PlayStation Blog, [How Streets of Rage's iconic characters were redesigned](https://blog.playstation.com/archive/2020/04/23/how-streets-of-rages-iconic-characters-were-redesigned-for-the-ps4-sequel) (about 1,000 frames per playable character, 300 to 400 per enemy, hand-drawn in Photoshop); [Sega Retro: Streets of Rage 4 development](https://segaretro.org/Streets_of_Rage_4/Development).
3. Roblox DevForum, [How to make animation consistent with walkspeed](https://devforum.roblox.com/t/how-to-make-animation-consistent-with-walkspeed/2713407) (foot slide as a speed mismatch); Unity Discussions, [Designing a 2D character controller for frame sprite animation](https://discussions.unity.com/t/tips-and-strategies-for-designing-a-2d-character-controller-for-frame-sprite-animation/626998) (calibrate movement speed against the cycle's foot speed); Esoteric Software forum, [Character walks, I see that it slides](https://fr.esotericsoftware.com/forum/d/17130-character-walks-i-see-that-it-slides-).

Internal evidence (this repo, December 2026): stride and slip measurements on `data/frames/*.json`, the arm/torso change per frame
measurements, and the mipmap A/B capture at 2x device scale, all described in the commits that ship the `step` field and mipmaps.
