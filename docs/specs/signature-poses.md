# Signature poses: wiring spec (build step; Base says `wired` once a fighter is done)

From `tools/signature_poses.py` (the generator script is retired; edit by hand). Design by the lead model; the build is a data task (Sonnet), done **in the same commit as each fighter's sprite art**.

**Goal.** Every fighter's combo strings and specials get their own silhouettes (Sheet G of `docs/art/prompts/<FIGHTER>.md`) instead of the shared `punchWind` / `lunge` / `slashWide` poses. Gameplay does not change: ticks, hitboxes, cancels, branches and MP stay as they are.

## Steps per fighter

1. `data/rigs/humanoid.json`: add each new pose as a **copy of its base pose's joint angles** (column Base). The rig fallback then looks exactly as today; only the sprite differs.
2. `data/characters/<fighter>.json`: on each listed frame (`move[frame index]`), change `pose` from the base to the new name. Nothing else on the frame changes.
3. `data/frames/<fighter>.json`: map each new pose to its Sheet G frame (with a `grip` for weapon fighters, so a picked-up weapon can still be drawn).
4. Gates: `npm test` (validator, frames.test: every used pose has art), `npm run build`, `npm run smoke`, `python3 tools/pack_check.py <fighter>`.
5. The character data hash changes, so the server must be redeployed with the client (CLAUDE.md shipping checklist, step 4).

Do not wire a fighter before their art exists: a pose with no frame falls back to the rig, which is fine, but `pack_check` would flag it.

## Poses

| Fighter | New pose | Base (copied) | Frames | Look |
|---|---|---|---|---|
| Brakka | `brakkaShoveWind` | wired | `attack1[0]` | sinks into a wide horse stance, both palms drawn back to the hips, chin down |
| Brakka | `brakkaPalmShove` | wired | `attack1[1]` | both palms driven forward together at chest height, rear leg braced straight, lead knee deep |
| Brakka | `brakkaHammerHook` | wired | `attack2[1]` | a looping overhand hook: the lead fist comes down from above head height onto shoulder height, torso turned into it |
| Brakka | `brakkaDoubleHammer` | wired | `attack3[0]` | both fists clasped together high over the head, back arched, up on the balls of the feet |
| Brakka | `brakkaEarthSlam` | wired | `attack3[1]`, `faultLine[1]` | both clasped fists smashed into the ground in front, knees deep, body folded over them |
| Brakka | `brakkaRamCharge` | wired | `runAttack[1]` | shoulder-first ram: head down behind the lead shoulder, lead arm tucked, legs driving like a charging bull |
| Brakka | `brakkaBodyDrop` | wired | `jumpAttack[1]` | falling body press in the air: knees tucked under, arms spread wide, chest forward |
| Brakka | `brakkaQuakeRaise` | wired | `groundSlam[0]` | sumo stomp wind-up: lead knee lifted to hip height, both fists raised beside the head |
| Brakka | `brakkaBoulderHeft` | wired | `boulderToss[0]` | both hands under a big invisible boulder at chest height, leaning back to lift it, knees bent |
| Brakka | `brakkaBoulderHurl` | wired | `boulderToss[1]` | two-handed overhead hurl: both arms extended forward and up, rear foot lifted off the ground |
| Brakka | `brakkaSeismicUpper` | wired | `seismicUppercut[1]` | full-body rising uppercut: lead fist straight up past the head, lead foot leaving the ground, rear leg straight |
| Brakka | `brakkaStoneBrace` | wired | `stoneSkin[0]` | armoured brace: fists crossed in front of the chest, every muscle flexed, very wide stance |
| Brakka | `brakkaBearGrab` | wired | `avalancheGrab[0]`, `avalancheGrab[1]`, `avalancheRush[0]`, `avalancheRush[1]` | bear-hug grab: both arms wide and closing forward at chest height, body lunging in |
| Morrow | `morrowStaffPoke` | `lunge` | `attack1[1]` | one-handed staff thrust at chest height, body side-on, the free hand open behind for balance |
| Morrow | `morrowStaffSweep` | `slashWide` | `attack2[1]` | two-handed horizontal staff sweep at hip height, the staff across the body, end trailing |
| Morrow | `morrowStaffPlant` | `cast` | `attack3[0]`, `arcBolt[0]` | staff planted upright on the ground ahead, the free hand raised beside it tracing a glyph in the air |
| Morrow | `morrowRangePop` | `orbToss` | `attack3[1]`, `arcBolt[1]` | staff tip levelled forward at head height like a pointer, the free palm thrust forward beside it |
| Morrow | `morrowStaffVault` | `kickHit` | `runAttack[1]` | vaulting on the staff planted ahead: both hands on the staff, both feet kicking forward off the ground |
| Morrow | `morrowStaffSpike` | `palmDown` | `jumpAttack[1]` | in the air, the staff driven down and forward diagonally with both hands, knees tucked |
| Morrow | `morrowStaffLift` | `uppercutHit` | `staffLift[1]` | staff swung from low to high in front, ending pointed up and forward, body rising onto the toes |
| Morrow | `morrowStaffTrip` | `sweepKick` | `runeTrip[1]` | crouched low, the staff swept flat along the floor in front |
| Morrow | `morrowOrbGather` | `orbHold` | `seekerOrbs[0]`, `arcaneNova[0]` | staff held upright in the front hand, the free hand cupping an empty ball-shaped space at shoulder height |
| Morrow | `morrowStarCall` | `castUp` | `starfall[0]` | staff raised straight up overhead in both hands, head back, looking at the sky |
| Morrow | `morrowGlyphDraw` | `palmDown` | `glyphTrap[1]` | staff tip touching the ground ahead, drawing a circle, body bent forward over it |
| Morrow | `morrowWard` | `barrierRaise` | `ward[0]` | staff held horizontally in front of the chest in both hands, arms pushed out, a warding stance |
| Morrow | `morrowNova` | `spreadArms` | `arcaneNova[1]` | staff and free arm flung wide to both sides, chest open, head up |
| Morrow | `morrowForcePush` | `pushPalms` | `forceWave[1]` | staff held level in both hands and thrust forward butt-first at chest height, rear leg braced |
| Vesh | `veshClawFlick` | `punchHit` | `attack1[1]` | a one-handed backhand claw flick, fingers hooked, arm whipped across at chest height, body barely moving |
| Vesh | `veshTwinRakeA` | `slashWide` | `attack2[1]`, `wraithRake[1]` | front-hand claw raked across the body from high to low, rear hand cocked back |
| Vesh | `veshTwinRakeB` | `punchHit` | `attack2[2]`, `wraithRake[2]` | rear-hand claw raked forward from low to high, front hand pulled back to the hip |
| Vesh | `veshCycloneClaw` | `risingSpin` | `attack3[1]` | mid-spin, both clawed hands outstretched at shoulder height, scarf tails wrapped round him, one foot off the ground |
| Vesh | `veshSlide` | `dive` | `runAttack[1]` | feet-first low slide along the ground, lead leg straight, body leaning back on one hand |
| Vesh | `veshDiveKick` | `dive` | `jumpAttack[1]` | steep diagonal dive kick from the air, lead leg straight down-forward, arms swept back |
| Vesh | `veshClawLunge` | `lunge` | `umbralClaw[1]`, `umbralClaw[3]`, `shadowLunge[1]` | long low lunge, lead claw stabbing forward, rear claw trailing |
| Vesh | `veshClawLunge2` | `lunge` | `umbralClaw[2]` | the next lunge of the flurry: the other claw leads, body twisted the other way |
| Vesh | `veshShadeDash` | `dash` | `shadeStep[0]` | low blur dash, body almost horizontal, arms swept back, scarf tails flat behind |
| Vesh | `veshVanish` | `crouch` | `smokeVeil[0]` | crouched, arms crossed over the face, pulling the scarf round himself |
| Vesh | `veshRisingClaw` | `uppercutHit` | `nightfallRise[1]`, `risingClaw[1]` | leaping rising claw: lead claw ripping straight up, body leaving the ground |
| Vesh | `veshBindPalm` | `palmDown` | `shadowBind[1]` | one palm slammed flat on the ground ahead, the other arm raised behind, crouched |
| Vesh | `veshMarkStrike` | `lunge` | `nightMark[1]` | a two-finger jab to the chest at full arm stretch, the rest of the hand closed, rear hand at the mask |
| Sable | `sableEnGarde` | `punchWind` | `attack1[0]`, `attack3[0]`, `lungeThrust[0]` | fencing en garde: blade forward at chest height, back arm raised and curled behind the head, knees bent, side-on |
| Sable | `sableQuickThrust` | `lunge` | `attack1[1]` | short quick thrust, front knee bent, blade straight out at chest height, back arm still raised |
| Sable | `sableFlecheLunge` | `lunge` | `attack3[1]`, `lungeThrust[1]` | full fencing lunge: back leg straight, front knee deep, blade and front arm in one straight line at chest height |
| Sable | `sableDashThrust` | `lunge` | `runAttack[1]` | running fleche: blade fully extended, back foot off the ground, body leaning hard forward |
| Sable | `sableAirWind` | wired | `jumpAttack[0]` | knees tucked in the air, blade cocked back over the head |
| Sable | `sableDownArc` | wired | `jumpAttack[1]` | airborne downward cut: straight arm and blade slanting down at a foe below |
| Sable | `sableCutWind` | wired | `attack2[0]`, `crescentSlash[0]`, `riposteStrike[0]` | blade drawn back behind the shoulder, free hand up behind, upright |
| Sable | `sableCrescent` | wired | `attack2[1]`, `crescentSlash[1]`, `riposteStrike[1]` | side cut finished: long step, straight arm, blade slanting a little down in front, free arm straight back |
| Sable | `sableSheathedDraw` | `counterStance` | `iaido[0]` | iaido stance: crouched low, blade sheathed at the back hip, front hand on the hilt, back hand on the scabbard, eyes closed |
| Sable | `sableIaidoCut` | wired | `iaido[1]` | draw cut: very long low lunge, arm straight, blade slightly up |
| Sable | `sableRiseWind` | wired | `risingEdge[0]`, `risingSlash[0]` | deep crouch, blade low behind the hip, free hand up behind |
| Sable | `sableRisingEdge` | wired | `risingEdge[1]`, `risingSlash[1]` | rising cut finished: standing tall, sword arm and blade straight up in front |
| Sable | `sableOverheadRaise` | `holdOverhead` | `severingWave[0]` | blade raised overhead in both hands, rear foot planted wide |
| Sable | `sableSeveringCut` | `slam` | `severingWave[1]` | two-handed downward cut finished at the ground in front, knees deep |
| Sable | `sableAnkleCut` | `sweepKick` | `ankleCut[1]` | crouched very low, blade swept flat along the floor at ankle height |
| Wren | `wrenSnapDraw` | `bowDraw` | `attack1[0]`, `jumpAttack[0]` | snap shot: bow canted sideways at hip height, a half draw, weight on the back foot |
| Wren | `wrenSnapRelease` | `bowRelease` | `attack1[1]`, `jumpAttack[1]` | snap shot release: bow canted, string hand flicked open just past the cheek |
| Wren | `wrenSlideShot` | `dive` | `runAttack[1]` | sliding on one knee, front leg leading, bow held up clear of the floor (a low body hit: no draw, no arrow) |
| Wren | `wrenVolleyDraw` | `bowDraw` | `volley[0]` | volley: bow tilted almost flat, string drawn to the chin, body leaning back |
| Wren | `wrenVolleyRelease` | `bowRelease` | `volley[1]` | volley release: bow still tilted flat, string hand flung back open, body rocked back |
| Wren | `wrenRetreatDraw` | `bowDraw` | `retreatShot[1]` | hopping backwards and drawing: torso leaning back, front foot lifted, bow aimed forward |
| Wren | `wrenRetreatRelease` | `bowRelease` | `retreatShot[2]` | still hopping back, string just released, string hand open behind the ear |
| Wren | `wrenPointBlankDraw` | `bowDraw` | `pointBlank[0]` | point-blank: stepping in, bow jammed forward at close range, a short draw |
| Wren | `wrenPointBlankRelease` | `bowRelease` | `pointBlank[1]` | point-blank release: body leaning in hard, bow arm locked, string hand open at the chest |
| Wren | `wrenBowHook` | `sweepKick` | `hookTrip[1]` | crouched, the lower tip of the bow hooked forward at ankle height |
| Wren | `wrenBowUpper` | `uppercutHit` | `bowUpper[1]` | rising swing of the bow limb from low to high in front, body rising onto the toes |
| Wren | `wrenFluteRaise` | `handsToHead` | `wildsong[0]` | bow slung on the back; both hands lift the wooden flute to the lips, eyes closed |
| Wren | `wrenFluteSong` | `armsRaised` | `wildsong[1]` | bow slung on the back; playing the flute, leaning back, one knee raised, cloak lifting |
| Rook | `rookWrenchTap` | `punchHit` | `attack1[1]` | short overhand tap with the wrench at shoulder height, elbow bent, mechanical and precise |
| Rook | `rookRatchetA` | `slashWide` | `attack2[1]` | wrench cranked from back to front at chest height, like turning a giant bolt |
| Rook | `rookRatchetB` | `slashWide` | `attack2[2]` | wrench cranked back from front to back, the second half of the ratchet |
| Rook | `rookGearWindup` | `slam` | `attack3[0]` | wrench raised behind the shoulder, torso torqued back, gears at the shoulder turned |
| Rook | `rookGearSlam` | `groundPunch` | `attack3[1]` | wrench smashed down into the ground in front, knees bent, body folded over |
| Rook | `rookSteamRam` | `lunge` | `runAttack[1]` | rigid shoulder ram like a piston, body straight and leaning forward, chimneys first |
| Rook | `rookPistonDrop` | `stomp` | `jumpAttack[1]` | falling straight down, both legs locked straight like a piston, arms tight to the body |
| Rook | `rookTurretBuild` | `kneel` | `deployTurret[0]`, `deployTurret[1]` | kneeling, turning a bolt on the floor ahead with the wrench |
| Rook | `rookOverclock` | `powerFlex` | `overclock[0]` | reaching behind with the free hand to wind his own back key, chest out, head up |
| Rook | `rookRecall` | `pushGather` | `recall[0]` | free arm raised high, palm open, beckoning his machines back |
| Rook | `rookWrenchHurl` | `throwRelease` | `wrenchToss[1]` | sidearm throw just released: front arm swept forward at waist height, the hand empty and open (the wrench is flying) |
| Rook | `rookVentBlast` | `pushPalms` | `steamVent[1]` | chest plate thrust forward, both arms swept back, venting from the chest |
| Rook | `rookEmpCharge` | `barrierRaise` | `empBurst[1]` | both fists clenched in at the hips, chest lens forward, knees bent, shaking with charge |
| Rook | `rookBoltJab` | `uppercutHit` | `boltJab[1]` | rising wrench uppercut, wrench head pointing up, body lifting onto the toes |
| Rook | `rookWrenchSwing` | `slashWide` | `wrenchSwing[1]` | wide horizontal wrench swing finished across the body at chest height |
| Rook | `rookGearTrip` | `sweepKick` | `gearTrip[1]` | crouched, wrench swept along the floor at ankle height |
| Echo | `echoStutterJab` | `punchHit` | `attack1[2]`, `glitchJab[1]` | jab with the head tilted at an odd angle and the shoulders out of line, as if the frame skipped |
| Echo | `echoStutterHook` | wired | `attack2[1]` | short hook with the hips off-centre, the other hand frozen mid-wave |
| Echo | `echoSonicBurst` | `spreadArms` | `attack3[0]`, `attack3[1]` | arms flung wide to both sides, mouth open shouting, headphones on, knees bent |
| Echo | `echoGlitchRush` | `lunge` | `runAttack[1]` | leaning impossibly far forward mid-step, lead fist out, the back foot frozen in the air |
| Echo | `echoScratchKick` | `kickHit` | `jumpAttack[1]` | airborne spinning kick, one hand pressed to a headphone like scratching a record |
| Echo | `echoDropRaise` | `castUp` | `bassDrop[0]` | one fist raised high like dropping the beat, the other hand on the headphones |
| Echo | `echoBassDrop` | `slam` | `bassDrop[1]` | fist slammed into the floor, deep crouch, head down |
| Echo | `echoHeadphonesOn` | `handsToHead` | `mutePulse[0]` | both hands pressing the headphones onto the ears, eyes shut |
| Echo | `echoMute` | wired | `mutePulse[1]` | one arm straight up, the other hand with a finger to the lips |
| Echo | `echoPlayback` | wired | `playback[1]` | one finger pointed forward like pressing play, the other hand cupping the ear |
| Echo | `echoSampleGrab` | `pushPalms` | `sample[1]` | open hand snatching forward at chest height, palm up, body leaning in |
| Echo | `echoCloneSplit` | wired | `echoClone[1]` | leaning to one side, both arms mirrored out to the sides, one foot raised |
| Echo | `echoRewindStep` | wired | `rewind[1]` | stepping backwards, body leaning back, arms trailing forward |
| Echo | `echoStaticSweep` | wired | `staticSweep[1]` | low crouch sweep, lead leg swept flat along the floor, one hand on the ground |
