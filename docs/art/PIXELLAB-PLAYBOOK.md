# PixelLab playbook: the skeleton route

The how-to for the **skeleton route**. The evidence (Kael and Brakka tests, December 2026) is in `docs/art/PIXELLAB-TEST.md`.
All art is moving to PixelLab pixel style. There are two routes; the `sprite-check` skill carries both.

## Which route

| Fighter | Route | Cost | Status |
|---|---|---|---|
| Has Gemini frames already (Kael, Pyra, Tide, Brakka) | **Skeleton** (this file): poses read from the old frames drive one pixel anchor | about 60 to 85 generations | Brakka in game (64 frames, sharp recipe: about 140 generations); Pyra in game (67 frames plus shield: 153) |
| Brand new, held prop (Morrow) | **Hybrid** (below): skeleton clips with the prop as rig joints, per-pose images only where the skeleton loses the pose | about 140 a whole fighter (Morrow: 139 for 49 frames) | Morrow in game (about 172 generations for 53 frames, shuffle and jump checked against Muybridge) |
| Brand new, rigid held prop (Rook) | **Skeleton from pose specs** (`moves.py` angles, the wrench as two extra rig joints), per-pose images only for misses. Keep the free arm off the chest (it blurs there); shift the body on the canvas for long reaches and give the builder the same `shift` | about 160 a whole fighter | Rook built |
| Brand new, bow (Wren) | Skeleton from pose specs with the **bow tips as two rig joints** (`bow_clip.py`). Prompt for a bow with no string, then draw string and arrow in code (`bowstring.py`): PixelLab's own string stays straight on every draw. Set the string hand by eye on draw frames. Bow behind the back: an anchor with empty hands, bow added in code. Do not use `turn` on strikes (it swaps the arms) or text animation for the idle (it moves the feet). Keep the builder's head steadying off an idle whose prop stands above the head (`steady`) | about 110 a whole fighter | Wren built |
| Brand new, no art | **Per-pose images** (`SPRITE-PIPELINE.md`, "PixelLab route"): one `generate-image-v2` per pose, animate between keys | about 580 a whole fighter (Sable: base set about 400, attack sheet about 180) | Sable is in game |

A new fighter can still take the skeleton route if someone supplies one pose picture per move (step 2 below);
Gemini is fine for that, since only the body position is used.

## The one idea

PixelLab keeps a character's **look** well but cannot be trusted with a **pose** from text.
So split the two jobs:

| Job | Source | Why |
|---|---|---|
| Look (identity) | one pixel-art **anchor** image | every frame is drawn from it, so outfit and colours hold |
| Pose (intent) | a **skeleton** (18 joints) per frame | the model follows joints closely; text alone turned a kick into a punch |
| Hands and props | an **inpaint** pass | a skeleton has no hand shape: palms, held rocks, weapons need text on a masked area |

Where the skeleton comes from decides the quality:

- **Walk and run:** the rig cycles (`run_clip.py --clip walk|run --mode bones`). Old sprite cycles barely move; the rig's do.
- **Moves and reactions:** a picture of the pose, read with `/estimate-skeleton`. The plain rig poses lose intent
  (hammer hook became a jab, body drop a squat, defend one raised fist). A picture keeps it.

## Sharp recipe (use this; Brakka, December 2026)

The first Brakka pass looked soft next to Sable: its anchor was a Gemini painting converted to 128 px pixel art and scaled 2x,
so the body was about 100 real pixels drawn about 1:1 in game (and doubled on retina, with linear filtering). Sable is about 162 real pixels
shrunk 1.74:1, which stays crisp. Fix:

1. **Anchor:** `generate-image-v2` at **168x168** (above 170 px it returns one image a call; at 168 it returns 4), with the fighter's lineup crop as
   `reference_images` (identity) and **Sable's idle as `style_image`** (outline, pixel size, shading). Prompt: strict side view facing right, bold dark
   outline, no effects. About 15 a call. Pad the pick onto 256 with the feet on y=248 (no scaling).
2. **Poses:** `from_frames.py --root <worktree of the Gemini frames> --body-h <anchor height> --feet-y 248` so the old poses land at the anchor's scale.
   Same cost as at 128 (4 a 15-frame call). Seed 32 was steadiest for Brakka.
3. **Ground poses in their own clips with an action** (`fallBack,getup1,getup2,getup3` "knocked down ... pushing himself up";
   `fallBack,lying,lying2=lying` "lying flat on his back"). In a mixed batch they broke into a blurred, painted look.
4. **Airborne flat poses** (body drop) came back as noise on every seed: redraw them with `edit-images-v2` from a near pose (the dive), 2 seeds.
5. **Hands:** fists by default. Open palms, grabbing hands and held boulders need `/inpaint-v3` (masks from the old skeleton's wrists).
6. Check frames on the full canvas: a crop above y=248 hides the feet (it fooled one review).

## Steps for a new fighter

Costs are in PixelLab generations. Tier 2 has 5,000 and runs three jobs at once.

1. **Brief (free).** List the poses the fighter needs (rig pose names from `data/rigs/humanoid.json` plus its signature moves)
   and one line per signature move saying what it must read as ("both fists cocked overhead", "open palms, not fists").
   Write the pass bar first: same outfit in every frame, pose readable at game size, at most 3 seeds a frame.
2. **Pose references (free to cheap).** One image per move and reaction, side view facing right, transparent background,
   all drawn at the same scale. Gemini is fine here: it is bad at keeping a character the same across a sheet, good at one pose.
   The art does not need to match the final look; only the body position is used. Save as `<pose>.png` in one folder,
   with `idle.png` (sets the scale) and airborne poses as `<pose>_air.png`.
3. **Anchor (about 1).** Idle pose, 200 px tall on a 256 canvas, feet at y=236, centred, then `POST /image-to-pixelart`
   to 128 px (`init_image_strength` 600, `fixer` on). Then estimate its skeleton (0.1):
   `run_clip.py --anchor a.png --kp a_kp.json --estimate --out out/`.
   No existing art? Use the idle pose reference from step 2 as the source.
4. **Check skeletons (0.1 a frame).** `from_frames.py --images <folder> ... --dry-run` estimates each reference's skeleton
   and draws `skeleton_overlay.png`. Yellow is LEFT, the near side. Fix or redraw any reference whose joints miss the body.
5. **Moves (4 per 15 frames per seed).** Same command without `--dry-run`, three seeds (`--seeds 31,32,33`, run in parallel).
   Combat frames vary a lot by seed, so pick the best per frame. Record picks in `picks.json`.
6. **Walk and run (3 each), mockups first.** `gait.py --fighter <id>` builds the skeletons from real gait curves plus animation key poses
   (contact, down, passing, up; run: contact, down, push-off, flight), pins the stance foot and prints the no-skate step. The owner approves the
   mockup sheet and GIFs, then `run_clip.py --frames-kp out/walk_kp.json --clip-name walk`, one seed. The old `--clip walk|run` rig blends
   (no up pose, unpinned feet, a 300 steps/min run) looked janky on Brakka; do not use them.
7. **Lying poses (2 a seed).** Their own 3-frame clip (fall-back, lying, lying) with an action like
   "knocked down, lying flat on his back". Use the **last** frame; the middle one breaks up.
8. **Hands and props (10 each).** `/inpaint-v3` on the picked frame with a mask over the hands (white = redraw) and a short
   description ("two open hands, flat palms facing out"). **One seed**: it worked on every seed and costs 10.
9. **Review.** Build a sheet: reference | pixel pick, one row per pose. Judge intent first, then cleanliness.
10. **Into the game (not tried yet).** `tools/build_frames_pixellab.py` builds PixelLab packs from
    `assets/vendor/pixellab-<fighter>/<anim>_<n>.png` on a 256 canvas with the feet on y=248. Skeleton-route frames are
    128 px with the feet on y=118, so scale them 2x (nearest) and move them down 12 px first, then add a `PACKS` entry,
    build, and run `tools/pack_check.py <fighter>` (0 failures, CLAUDE.md rule).

## Hybrid route (Morrow, December 2026)

A new fighter with no art, at about a quarter of the per-pose cost:
1. **Anchor:** the per-pose base frame (`generate-image-v2`, lineup crop as reference, an existing PixelLab idle as
   `style_image` so the roster matches), owner picks, padded onto the 256 canvas with the feet on y=248. No 128 px
   conversion: the skeleton endpoint costs the same at 256 (billed by frame count). Estimate its skeleton (0.1).
2. **Held prop as joints:** `tools/pixellab/prop_clip.py` sends a custom `rig` (the 18 humanoid joints plus the prop's
   two ends, hung from the holding hand) and places the prop per pose from `[angle, grip]`, or `[angle, grip, grip2]` to
   put the other hand on it too. Without this the staff came out upright, slanted or bent at random; with it, the walk
   plants it like a cane in every frame and pokes read as level thrusts. `--extra` adds named poses from a rig pose
   (jump rise/apex/fall from the one rig `jump`). Always `--dry-run` and look at the brown prop line first.
3. **Everything through the skeleton first**, signature poses included, 3 seeds (15 frames = 4 a seed), best per frame:
   22 of 27 frames were usable. Ghost second staffs and speckled hems are per seed: pick around them.
4. **Per-pose only for the misses** (`generate-image-v2` at 168x168, 15 each): Morrow's staff vault, air spike, rune trip,
   ward and the roll tuck. All five were usable first time with the signature-poses spec line as the prompt.
5. **Idle loop:** `animate-with-text-v3`, 4 frames (4). It added a grey puff above the hat, detached from the body:
   removed as a separate connected piece (it never touched the figure).
6. **Wire the signature poses** (`tools/wire_signature.py <fighter>`) in the same commit, so poses that share a rig pose
   (Morrow's jump spike and glyph draw were both `palmDown`) get their own art. This changes character data: online
   play then needs the new server live (CLAUDE.md shipping step 4).

Still weak: the walk's arms barely move (the cane holds them), and the run's drawn stride is 1.3x short of `runX`
(pack_check warnings, check in the playtest).


## Floating fighters (Pyra, December 2026: 153 generations for 67 frames and a shield)

Same recipe as a grounded redo, with these changes. Scripts, skeletons and picks: `docs/art/pyra-pixellab/`.
1. **Canvas:** ground line stays at y=248, soles at y=230 (18 px, about 10 game px once built). `hurt` touches down, `lying` rests on the floor.
2. **Builder:** `'hover': 18` in the `PACKS` entry. Body height is measured from the soles, every frame is padded down to the floor, and the anchor is
   always the ground line, so the shadow stays put. Other packs build byte for byte the same.
3. **Glides, not steps:** never `gait.py`. Build them by angle (`glide.py`): the body holds one pose and only the feet drift. 8 frames each, frames 7 and 8
   first as warm-up. Bob is added after generation (`loop.py`), which also orders the frames into the smoothest loop: with the body locked, only cloth differs.
4. **Owner's taste for a flame flyer:** slow = still hover with a flame ready on one palm; fast = body at 55 degrees, head in the flight line, both hands
   swept behind as jets, hair streaming back.
5. **Hair and cloth follow the description, not the skeleton.** A separate description for the fast clip ("hair blown straight back behind her head by strong
   wind, flat on top and streaming backwards") worked first time. Keep the word "fire" out of prompts: it painted orange flames into her hands.
6. **Hand fire is drawn by the game at the drawn hands:** per-frame `fire` points `[x, y, degrees]` in the entry, one = palm flame, two = jets
   (`FighterView.drawFlames`, sprites from `flame.py`). A pose overlay such as the shield is `fx` plus `over`.
7. **Text-animated idles grow things on the head** (a green leaf) and shrink it. Paste the base's whole head onto each idle frame.
8. **Checker:** dark green hair next to dark sleeves breaks the head measure, so Pyra's is by hair colour (`HAIR_RGB` in `head_check.py`). Still arms are
   allowed for floating fighters; a fully frozen cycle still fails (`locomotion.py`).
9. **Which side is near:** on this right-facing base, `RIGHT` joints came out as the near side, the opposite of the labels in `moves.py` and `gait.py`.
   Check one frame before trusting either.

### Motion references (free, legal)

Check cycle and jump skeletons against Muybridge's *Animal Locomotion* (1887) before any PixelLab call. The Wellcome
Collection marks its collotypes Public Domain Mark and serves them through IIIF, no sign-in:
`https://api.wellcomecollection.org/catalogue/v2/works?query=muybridge%20<subject>&include=items` gives the work and its
`iiif.wellcomecollection.org/presentation/v2/<b-number>` manifest; the image is `iiif.wellcomecollection.org/image/<B-number>.JP2/<region>/<width>,/0/default.jpg`
(region `pct:x,y,w,h` to cut one row). NGA pages sit behind a bot check and do not download. Plates used: 559 (walking with
a cane: Morrow's staff timing, widest step 0.35-0.40 x height), 152 (running high jump: rise, tuck, descent).
Morrow's shuffle keeps Muybridge's step and adds what an old man changes: stoop 25 degrees, knees never straight, feet
only 2-4% of height off the floor, no flight frame, staff planted on the second step (`prop_clip.py` grip `"plant"`).

## Effects: `/vfx` (pilot, December 2026: 32.4 generations)

`tools/pixellab/vfx.py jobs.json out/`. Prompts, ledger, the pro wave and a comparison sheet are in `docs/art/vfx-pilot/`.
- **Use `artist: pro`** (6.4 for the wave): layered shading and foam. **Lite (1 to 1.4) is flat vector shapes**: the tornado was a wire helix, the empty ice block a hoop.
- **Size:** write it in the prompt ("120 px wide, 160 px tall"). All three no-sprite results came back within a few px. Ask for game px x 1.75.
- **No sprite needed for free-standing effects.** For one that wraps a fighter (freeze), sending the sprite made lite see-through instead of hollow;
  the fighter is baked into the sheet it returns, so ask for `game_pack` to get the layers.
- **Under 400 characters** or pro costs more. The charge can run over the quote (the lite wave: 1.4 on a quote of 1).
- **Pro worked first time on all three** (wave 6.4, tornado 7.3, freeze 6.4). For something hollow or see-through say what fills it
  ("one filled slab, about 45% see-through all over, no hole"); "no wire lines" fixed the tornado.
- **Show the cast (owner, ice spikes):** an effect leans, grows and travels the way it was cast, in an uneven formation. No row of identical
  upright copies. Ice Pillars: one `generate-image-v2` at 168 px (15) gave four different lunging clusters (`docs/art/vfx-pilot/ice_spikes.py`);
  `build_fx_pixellab.py` adds the thrust, glint and shatter for free (`STILLS`), and `PROJECTILE_BURSTS` sets each strike's size and place.
  Check with `node tools/sprite_steps.mjs tide out sp_icePillars kael --gap=380` (and `--left`).
- **Draw first, animate second (batch 2):** `tools/pixellab/stills.py` (`generate-image-v2`: 15 a call at 168 px for 4 pictures, 10 at 112 px, 15 at
  84 px for 9) beats `/vfx` pro for anything with a strong shape. Pro's geyser was a vine, its blade a mushroom, its fire a slab; the drawn ones worked
  first time. Pro is still fine for soft or simple things (force wave, ash).
- **Free animation:** the pictures of one call are near twins, so play them as a loop (`LOOPS`: fire, grasping hand, blade). For more, `animate-with-text-v3`
  with the picture as first and last frame: `tools/pixellab/loop_still.py`, 8 frames for 4.
- **One silhouette per move:** a fighter's effects in one element must differ in outline and tone, not only in detail. Tide's wave is low, long and
  dark; her geyser is upright, white and even on both sides. Say in the prompt what it must not look like ("not a wave").
- **Never hide a fighter:** an effect big enough to cover someone gets a `veil` (fxAnim.ts): solid behind them, 35% in front. For ice they stand in, ask for
  an empty block with a "large calm smooth pale middle" and the build script makes that colour clear in the front layer.
- **Start with `create-image-pixen`: 1 generation a picture, up to 256 px** (`tools/pixellab/pixen.py`, three seeds each). Batch 5 made every remaining
  projectile, status, swoosh, impact and particle for 177. Say "flying to the RIGHT", one object, and what it is not. It draws objects: asked for a
  slash it drew a sword, for a whip a hose. Ask for the shape instead ("a crescent of water, only water, no rope").
- **Free motion for a still:** the build script sweeps strikes in and breaks them up (`sweep`), ripples a tail (`stream`) and recolours (`green`, `grey`).
- **Solid pixels weigh more than soft glows:** a pixel burst at the old size hid the fighter. Drawn at about half the size, one star per spot.
- **Statuses:** anything that needs reading (shield, ward, mark, silence) is a 16 px icon over the head, not a frame round the body (`statusIcons.ts`).
- **Loose bits:** never born on one point (they stack into a lump). Scatter the start, throw them the way the blow went, turn pointed ones along
  their flight, and cap how many one spot holds (`particleStart`, `castVelocity` in fx.ts, `CROWD` in MatchView.ts).
- **Area moves:** ring the caster, shorter in front; seals and gears lie flat on the floor (`drawArea` in swooshArt.ts).
- **Into the game:** copy the `.png` and `.json` to `assets/vendor/pixellab-fx/<name>`, run `tools/build_fx_pixellab.py`, then add the
  projectile's defKey to `PROJECTILE_ANIMS` (`client/src/render/fxAnim.ts`). Check with `FXQ='&boxes=1' node tools/fx_capture.mjs`.

## Budget per fighter (computed)

About 40 poses: 4 (skeleton estimates) + 1 (anchor) + 6 (walk, run) + 36 (moves, 3 seeds) + 30 (3 inpaints) + 6 (lying)
= **about 83 generations**, or about 59 with one seed for moves. Ten fighters: under 1,000.

## Gotchas (each one cost us)

- **A mixed skeleton clip lags a frame when neighbouring poses differ a lot** (Kael: `defend` came back as the `palmDown` pose before it; measured with `/estimate-skeleton`).
  Put similar poses next to each other, send each risky pose **twice** and keep the second, and treat the first frame of a clip as warm-up. Up to 14 frames cost 3, 15 cost 4.
- **A pose the fighter has no art for:** read another built pack's frame (`/estimate-skeleton`, 0.1) and rescale each bone to this fighter's length before driving the anchor.
- **`gait.py` and `gait_motion.py` take the game scale from the anchor's height**, not from the frames being replaced (Kael's old frames made a normal walk report 371 steps/min).
  Per-fighter stride, lean and arm swing live in `gait.FIGHTERS`; the stance hip angles are solved from the fighter's leg lengths. `--old-sprites` shows the current sprites as the "old" panel for free.
- **Walk and run: send frames 7 and 8 first as warm-up** (10 frames, still 3 generations) and drop them. Kael's scarf then loops cleanly and the smudged frames went away.
- **A slightly turned anchor makes one step longer than the other** (Kael: 97 px against 69 px, a limp). Set `hip_spread` near 0.2 in the fighter's `gait.FIGHTERS` profile and compare the two contact poses.
- **`hip_spread` can need to be 0** (Tide: 6% uneven steps at first, 0% after). Compare the two contact poses before showing the owner.
- **`/inpaint-v3` cannot open a hand that sits against the body** (Tide's `defend`, 10 generations lost). Copy her own palm from another frame instead.
- **Check pose skeletons against the anchor's body size before sending them.** Poses read from older frames can be 10 to 25 percent bigger, and the art follows the skeleton.
- **Flight frames get pinned to the floor** unless the `PACKS` entry has `'cycle_ground': True` (one ground line per cycle).
- **429 "Maximum 10 concurrent background jobs"** with fewer of your own running means someone else is using the key: wait and retry, do not cancel jobs you did not start.
- **`z_index` must be a whole number.** `/estimate-skeleton` returns halves; the animate call rejects them (422). The tools round.
- **Inpaint images are objects:** `{"image": <b64>, "size": {"width": 128, "height": 128}}`, not a bare image (422 otherwise).
- **`edit-images-v2` at 256 px takes one image per call** ("Too many frames: 3, max is 1"), 10 generations each. Brakka's speckled loincloths (jumpRise, getup1, getup2) cleaned up in one seed each with "redraw the loincloth as one clean solid brown ragged cloth ... no speckles"; a lifted stomp knee came back with "the near leg lifted high, knee bent up at hip height". The canvas and feet line stay put.
- **The account balance can fall faster than the job receipts** when someone else uses the same PixelLab key (December 2026: it kept dropping with no jobs of ours running). Tally receipts per job; check the balance before and after a quiet minute.
- **Inpaint costs 10, not 2.** Ask for one run and read its `usage` before batching any new endpoint.
- **`/balance` can lag one job.** Add up `usage` from each job result instead.
- **Rig poses for moves look stiff.** Use them only when no picture of the pose exists.
- **Bulky bodies need `--mode bones`.** Plain `delta` mode copies the rig's bone lengths: stubby legs, folded arms.
- **Far arm across the chest** in walk and run comes from the rig pose; `cycles.py` caps its forward swing.
- **Stacked legs** in a walk's passing frame: separate the thighs (done in `cycles.py`).
- **Keys:** the API key lives in the environment's network secrets (the proxy adds it). Never paste it in chat or commit it;
  `pl.py` reads `PIXELLAB_TOKEN` only if it is set.

## Bosses (Solstice, December 2026: 164 generations for both sides)

Scripts and receipts: `docs/art/solstice-pixellab/`. What differs from the roster:

- **Design first.** A boss has no lineup crop: draw 3 or 4 directions, show them at true game size with black silhouettes, and let the owner pick before any base.
- **Data folder.** Bosses live in `data/bosses/` with moves in `phaseKits`; `tools/fighter_data.py` finds them for every tool.
- **Phases.** `framesFor` resolves `solstice@2` by its base id. `'phase2': True` in the pack writes each image again as `<image>_phase2.png` (`melt`, a recolour), and
  `MatchView` rebuilds the view when the def swaps. A pack without it keeps its phase 1 art.
- **Two different sides.** Mirroring swaps the colours of a fighter whose left and right differ. `'flank': True` gives every frame a `<name>_flank` twin drawn when facing left.
  With symmetrical armour the twin is mostly free: swap the two colours in code, and let paired moves trade places (Ember Cross swapped is Frost Jab from the other side).
  50 of 57 poses came that way; only the 7 whose arms have no paired pose were drawn.
- **Two elements.** A lit hand in `fire` can name its own element (`ember` or `ice`), near hand first.
- **Check in game:** `tools/sprite_steps.mjs <boss> <out> [scenarios] [--left] [--phase2]` and `tools/boss_playtest.mjs <boss> <stage index> <out>`.

### Malcor (December 2026: 193 generations). Scripts and receipts: `docs/art/malcor-pixellab/`

- **Rigid props in code.** PixelLab draws the body and closed fists only. The halo, one mace and one drawn mace hand are set on afterwards (`add3.py`), so the weapon cannot bend, change
  length or come apart. Never name the weapon in a prompt: "hammer" painted hammer heads into his hands.
- **Joints before art.** `mech.py` solves both arms in 3D and tests elbow, shoulder, forearm twist and wrist. 39 of his first poses failed it and looked wrong for that reason. Far hand at the
  bottom of the handle, near hand above it, hands lead and the head trails.
- **A second look with its own art.** `'phase2': 'p2_'` reads `p2_<file>.png` beside each frame (here made in code by `phase2.py`) and crops both looks alike, so they share anchor and grip.
- **In-between swings without touching the data.** A wind-up that opens a move is a play-once cycle (`MALCOR_SWINGS`): the last ticks show a second drawing. It works for frame 0 of a move only.
- **Long swings** are drawn left of their place on the 256 canvas (`shift` in `hands.json`) and the anchor moves with them. Light hits use the same trick to step him forward.
- **Front view:** `generate-8-rotations-v3` (8 generations) turned the approved base to face the viewer for the throne poses.
- **Steady-head check:** a weapon above the head is taken for the head. The pack marks where the face is drawn (`head` on idle, walk and run frames) and `pack_check.py` uses that.


## Items (all 13 for 30 generations)

- One `POST /create-1-direction-object` call makes many different objects: `size` 84 gives 16 slots, one line each in `item_descriptions` (15 generations).
  Weapons: `style_images` with one 168 px crop of a finished fighter gives 4 slots (15 generations). Ask for "perfectly horizontal, tip pointing right".
- A shape that wants more than its cell gets drawn **across two cells** (both spears). Join the halves in the build and shorten the plain shaft.
- **Downloading:** `frame_urls` point at `backblaze.pixellab.ai`, which a cloud session may block. Call `/objects/{id}/select-frames` with every index
  (free), then `GET /objects/{new id}/spritesheet` returns a zip with the PNG through the API host.
- Cracks are baked by `tools/build_items.py`. Check with `node tools/item_playtest.mjs <outdir>`.

## Stages (Training Yard: 145 generations)

1. **Background (90):** `POST /create-parallax-background`, `height` 384, one line per layer (sky, far, middle, near). Ask for soft hazy colours, low contrast,
   no landmark. `fix_layers` (70 more) was not needed. Layer files download from `backblaze.pixellab.ai`; allow that host first.
2. **Owner approves the background in a real match** before anything else is generated.
3. **Props (15 per 4):** `create-1-direction-object`, 168 px crop of the background as the style image. Draw at scale 1 to 0.6 so nothing towers over an 88 px fighter.
4. **Floor (25):** `generate-image-v2` 512x288 with the background as `style_image`. It came back too orange and contrasty: the build mutes it.
5. **Buildings never loop.** Trees and mountains hide a mirrored loop; houses with doors and windows do not (owner's feedback on Old Market). Compose one strip
   wider than the camera sees (view at zoom 0.7 + camera travel x scroll), with 4 extra buildings (15) over the joins: `town` in the build tool.
6. **Give each stage one landmark in the middle distance** (Old Market: an oasis, 15, through an opening in the wall) and colour in the props.
   Old Market: 90 background + 85 = 175 generations. Submit at most 4 jobs at once: the fifth was refused, and free to resend.
7. **No mirrored halves** (owner: "too symmetrical"). Give each scenery layer a `walk` (it runs through the looping picture and turns round at uneven
   points), put landmarks over the turns, keep them off centre, space props unevenly, and `slide` the floor's rows. Only a stage's one main landmark may sit in the
   middle (Ember Shrine's volcano).
   Better still, give `walk` as `(from, to)` runs that jump between columns that nearly match (compare every pair of columns, three wide), and put a larger, paler
   copy of the range `behind` it (Training Yard, Old Market): no turning point shows and it costs no generations.
8. **Landmarks** come as one wide cut-out (`generate-image-v2`, transparent, 15). Hide its cut edges behind the next layer.
9. **Dark stages:** test with Vesh (black outfit) and mute the floor towards a lighter `tint` until the legs read.
10. **Night for free:** `night` repaints dusk layers as a violet night, `glow` puts banded light behind a prop, `flash` layers are lightning (at least 5 s
    apart, off with "reduce motion"). Darken the style image the same way before asking for new night props (Hollow Keep: 70 for keep, walls, props, sky).
11. **Indoor stages** (Hollow Throne, 105) need no parallax background job: one flat back wall with see-through windows (`generate-image-v2`, laid out in bays),
    the main piece, a pillar, two prop sets and a floor. `borrow` puts another stage's sky behind the windows.
12. **Build:** `tools/build_stage_pixellab.py <stage>` builds layers, floor, props and thumbnail. Look at close, wide, left and right views, and a moving clip.

   Cost of the last four, without a single retry: 90 background + 55 to 70 for landmarks, props and floor each.

## Tools

| File | Does |
|---|---|
| `tools/pixellab/pl.py` | API calls, job polling, balance |
| `tools/pixellab/run_clip.py` | anchor skeleton (`--estimate`), rig-pose clips and walk/run cycles; `--dry-run` is free |
| `tools/pixellab/from_frames.py` | skeletons from pictures (`--fighter` existing frames, or `--images` loose references) drive the anchor |
| `tools/pixellab/gait.py` | walk and run skeletons from gait curves (hybrid reference), mockup sheet, GIFs at game speed, no-skate step |
| `tools/pixellab/gait_motion.py` | the sense check: real Muybridge photos, old, new and new moving at game speed in one GIF; prints step length, bob, cadence, foot slip; warns on skating and arms at the chin |
| `tools/pixellab/rigmap.py`, `cycles.py` | rig pose to 18 joints (`delta`, `armsabs`, `abs`, `bones`); the old rig-blend cycles |

Not covered yet: rolls (muddy), weapons held through a move. Effects: Pyra's shield is the first PixelLab effect sprite (`docs/art/pyra-pixellab/shield.py`, 19 generations); the rest are still drawn in code or from stock sprites.
