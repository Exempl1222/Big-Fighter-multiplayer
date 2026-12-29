#!/usr/bin/env python3
"""Attack and move skeletons from animation principles, for a fighter with no pose pictures (the attack-sheet counterpart of gait.py).

Each pose is joint angles on the fighter's own bone lengths (read from its anchor skeleton), and each move is played as the
classic beats: anticipation (coil away from the strike, or the crouch squash), strike (full extension along the line of action,
body stretched forward), follow-through (the striking limb overshoots past the target) and settle. Nothing here calls PixelLab
unless --send is given; the owner approves the mockups first (the cycle-mockups rule applies to attacks too).

  python3 tools/pixellab/moves.py --fighter vesh --kp anchor_kp.json --anchor anchor.png --out out/    # free: sheet, GIFs, arcs, keypoints
  python3 tools/pixellab/moves.py ... --send ground --seed 32 --out out/                                 # animate-with-skeleton-v3 (4 per 15 frames)

Angles in degrees, image y down. A limb at angle a points along (sin a, cos a): 0 = straight down, 90 = forward (facing right),
180 = straight up, -90 = back. Arm: s = upper arm, e = elbow bend (forearm at s + e). Leg: h = thigh, k = knee bend (shin at h - k).
L = the near side (front, yellow in the sheet; LEFT in PixelLab), R = far (back, blue; RIGHT). lean: + = torso tipped forward.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

from gait import char_def, onto_shaft

ROOT = Path(__file__).resolve().parents[2]
FEET_Y = 248   # soles on the 256 canvas
TICK_MS = 1000 / 30

# pose -> (lean, dx, drop, lift, L arm (s, e), R arm (s, e), L leg, R leg)
#   drop: px the hips sit below standing (the squash); lift: px airborne (then both legs are free)
#   leg: ('p', fx) = foot planted fx px ahead of the hips (+) or behind (-), knee solved by two-bone IK and bent forward;
#        (h, k) = free leg by angles
POSES = {
    'vesh': {
        # anticipation: the striking (near) claw cocked overhead, elbow raised above the shoulder and the claw drawn back
        # behind the head (a throwing arm, in human range); the far arm reaches forward as the guide, weight on the back leg.
        # The strike then arcs down and forward into punchHit.
        'punchWind':    (-10, -6, 8, 0, (150, 75), (75, 15), ('p', 22), ('p', -30)),
        # contact: near claw fully extended at shoulder height, hips driven forward, back leg straight (stretch)
        'punchHit':     (18, 10, 10, 0, (95, 0), (-40, 70), ('p', 40), ('p', -40)),
        # wide rake: the far claw sweeps across high, near arm thrown back (counter-rotation), deeper front knee
        'slashWide':    (22, 8, 12, 0, (-55, 20), (115, 15), ('p', 42), ('p', -36)),
        # rising crescent: near leg sweeps up high, body leans back, arms flung wide for balance
        'risingSpin':   (-22, 0, 2, 0, (-35, 20), (150, 30), (140, 15), ('p', -4)),
        # follow-through of a rise: lands with soft knees, the high arm still coming down (overshoot, then settle)
        'recoverRaise': (5, 0, 14, 0, (140, 30), (-35, 30), ('p', 24), ('p', -24)),
        # follow-through of a lunge: the striking claw carries on up past the target
        'recoverHigh':  (8, 4, 6, 0, (150, 20), (-45, 20), ('p', 26), ('p', -26)),
        # landing low: near claw touches the floor, far arm back, both knees deep
        'recoverLow':   (35, 6, 32, 0, (35, 0), (-60, 30), ('p', 30), ('p', -36)),
        # ninja dash: low and long, both arms swept back
        'dash':         (40, 10, 16, 0, (-70, 10), (-60, 10), ('p', 34), ('p', -46)),
        # diving claw (run and jump attack): body near level, both claws reaching ahead, legs trailing
        'dive':         (70, 10, 0, 60, (100, 0), (108, 0), (-70, 30), (-85, 10)),
        # the dive's airborne wind-up (sent only to lead the air clip): knees tucked, both claws cocked back
        'diveWind':     (10, 0, 0, 50, (-60, 40), (-55, 40), (60, 110), (40, 110)),
        # rising claw uppercut: the near claw drives up and finishes in front of the face, just above head height,
        # up on the toes (the stretch after the crouch squash)
        'uppercutHit':  (-4, 4, -3, 0, (125, 35), (-35, 30), ('p', 10), (-20, 50)),
        # Shadow Bind: near palm slammed down-forward at the floor, far arm raised behind, deep knees
        'palmDown':     (30, 8, 28, 0, (40, 0), (-85, 40), ('p', 34), ('p', -30)),
        # Low Claw: a claw rake at ankle height (not a kick), back leg stretched out behind
        'sweepKick':    (38, 12, 36, 0, (75, 0), (-80, 20), ('p', 30), ('p', -55)),
        # items: both hands overhead, a throw's follow-through, drink, read
        'holdOverhead': (-4, 0, 4, 0, (170, 20), (165, 25), ('p', 18), ('p', -18)),
        'throwRelease': (25, 8, 10, 0, (60, 0), (70, 10), ('p', 36), ('p', -38)),
        'handsToHead':  (-5, 0, 2, 0, (40, 130), (30, 135), ('p', 10), ('p', -12)),
        'spreadArms':   (0, 0, 2, 0, (100, 5), (-55, 10), ('p', 12), ('p', -12)),
    },
    # Echo, the glitch mimic: hips off-centre, one shoulder up, the head never in line with the torso, no two limbs mirrored.
    # Shared pose names carry the signature attitudes of docs/specs/signature-poses.md (named after each line).
    'echo': {
        # idle: weight on one hip, a slow sink, then a head jerk with the shoulders swapping height (feet fixed)
        'idle1':        (-5, 7, 4, 0, (12, 38), (-14, 34), ('p', 19), ('p', -25), {'head': 8, 'sh': 6}),
        'idle2':        (-3, 7, 8, 0, (8, 46), (-10, 40), ('p', 19), ('p', -25), {'head': 12, 'sh': 3}),
        'idle3':        (-7, 3, 5, 0, (20, 50), (-22, 30), ('p', 23), ('p', -21), {'head': -8, 'sh': -7}),
        'idle4':        (-5, 5, 6, 0, (14, 40), (-16, 36), ('p', 21), ('p', -23), {'head': 4, 'sh': 0}),
        'glitchTwitch': (-14, 12, 4, 0, (118, 78), (-38, 75), ('p', 24), (-14, 48), {'head': 26, 'sh': 9}),   # mid-jerk, one heel off the floor
        'punchWind':    (-8, -6, 10, 0, (48, 58), (-51, 80), ('p', 20), ('p', -30), {'head': 14, 'sh': -7}),
        'punchHit':     (16, 8, 8, 0, (93, 0), (-34, 95), ('p', 36), ('p', -34), {'head': -24, 'sh': 8}),     # echoStutterJab
        'recoverHigh':  (-7, 8, 6, 0, (58, 62), (-28, 45), ('p', 12), ('p', -28), {'head': 18, 'sh': -8}),
        'uppercutHit':  (4, 12, 9, 0, (-12, 138), (66, 106), ('p', 16), (-30, 32), {'head': -6, 'sh': -7, 'turn': 1}),  # boxer's rear uppercut: elbow bent about 90, fist at chin height, lead hand guards, back heel pivots
        'lunge':        (42, 14, 14, 0, (98, 0), (-72, 25), ('p', 42), (-58, 28), {'head': -18, 'sh': 6}),    # echoGlitchRush
        'dash':         (34, 8, 20, 0, (58, 55), (-62, 35), ('p', 32), ('p', -44), {'head': -20, 'sh': -7}),
        'spreadArms':   (-4, 8, 16, 0, (102, 0), (-84, 0), ('p', 32), ('p', -34), {'head': -20, 'sh': 8, 'wide': True}),     # echoSonicBurst
        'handsToHead':  (12, -4, 12, 0, (92, 132), (112, 122), ('p', 20), ('p', -22), {'head': 16, 'sh': 6}),  # echoHeadphonesOn
        'castUp':       (-9, 10, 2, 0, (172, 4), (112, 112), ('p', 12), ('p', -26), {'head': 10, 'sh': 8}),   # echoDropRaise
        'slam':         (48, -4, 30, 0, (38, 0), (-70, 55), ('p', 22), ('p', -44), {'head': 0, 'sh': -8}),    # echoBassDrop
        'pushGather':   (-8, -6, 14, 0, (28, 95), (-38, 105), ('p', 24), ('p', -28), {'head': 16, 'sh': -8}),
        'pushPalms':    (24, 10, 12, 0, (86, 6), (-38, 70), ('p', 38), ('p', -32), {'head': -12, 'sh': 7}),   # echoSampleGrab
        'echoStaticSweep': (-18, -14, 47, 0, (62, 48), (-38, 0), ('p', 74), ('p', 4), {'head': 20, 'sh': 6}),
        'kickHit':      (-22, 0, 0, 34, (112, 112), (-34, 25), (102, 6), (34, 100), {'head': 14, 'sh': 6}),   # echoScratchKick
        'dive':         (64, 8, 0, 48, (102, 0), (-70, 30), (-62, 45), (-82, 12), {'head': -30, 'sh': 6}),
        'defend':       (6, -2, 10, 0, (68, 92), (52, 112), ('p', 20), ('p', -26), {'head': 16, 'sh': 7}),     # sloppy crossed forearms
        'defendHit':    (-14, -10, 14, 0, (72, 100), (60, 112), ('p', 28), ('p', -24), {'head': 22, 'sh': -8}),
        'jumpRise':     (10, 0, 0, 30, (62, 60), (-48, 40), (72, 98), (-22, 40), {'head': -16, 'sh': 7}),       # knee drive off the floor
        'echoStutterHook': (18, 8, 16, 0, (128, 48), (44, 46), ('p', 30), ('p', -32), {'head': 20, 'sh': 9, 'turn': 0.6}),   # body hook, the other hand frozen mid-wave
        'echoMute':     (8, 6, 6, 0, (132, 0), (56, 126), ('p', 20), ('p', -22), {'head': 10, 'sh': 8}),        # finger to the lips
        'echoPlayback': (-12, 8, 6, 0, (98, 0), (112, 124), ('p', 24), ('p', -18), {'head': 14, 'sh': 4}),      # presses play, cups the ear
        'echoCloneSplit': (-20, 0, 4, 0, (128, 0), (-66, 0), (64, 78), ('p', 0), {'head': 24, 'sh': 6, 'wide': True}),
        'echoRewindStep': (-26, -8, 8, 0, (84, 14), (58, 24), (42, 14), ('p', -26), {'head': 26, 'sh': -7}),
    },
    # Scrapper, campaign street thug (docs/art/enemies-pixellab). RIGHT is his NEAR side (anchor's labels), so the R arm and leg strike.
    # Always hunched; each wind-up has its own outline so the hit can be read in a crowd: fist cocked behind the head / knee up / fist on the floor.
    'npc-scrapper': {
        'idle1':       (13, 0, 0, 0, (16, 22), (-22, 14), ('p', 23), ('p', -30)),
        'idle2':       (17, 0, 3, 0, (12, 26), (-18, 18), ('p', 23), ('p', -30), {'head': 4}),
        'punchWind':   (-14, -10, 8, 0, (64, 40), (152, 78), ('p', 28), ('p', -26), {'head': -8}),
        'punchHit':    (23, 12, 8, 0, (-36, 60), (82, 0), ('p', 34), ('p', -42), {'head': -14}),
        'kickWind':    (-6, -4, 0, 0, (62, 85), (-38, 60), ('p', 4), (86, 92)),
        'kickHit':     (-26, 0, 1, 0, (40, 70), (-30, 45), ('p', -4), (94, 4), {'head': 12}),
        'upperWind':   (46, -2, 27, 0, (52, 95), (4, 8), ('p', 28), ('p', -28), {'head': -26}),
        'uppercutHit': (-8, 8, -3, 0, (-28, 40), (98, 56), ('p', 8), (-24, 36), {'head': -12}),
        'flyKick':     (-14, 6, 0, 30, (112, 30), (-42, 40), (44, 104), (90, 4), {'head': 8}),
        'defend':      (30, -2, 10, 0, (92, 82), (78, 88), ('p', 20), ('p', -28), {'head': 14}),
        'defendHit':   (12, -10, 14, 0, (92, 82), (78, 88), ('p', 30), ('p', -20), {'head': 20}),
        'hurt':        (-26, -8, 8, 0, (34, 30), (-26, 40), ('p', 24), ('p', -26), {'head': -22}),
        'crouch':      (38, 0, 28, 0, (34, 28), (8, 40), ('p', 22), ('p', -26), {'head': -16}),
        'jumpRise':    (12, 0, 0, 24, (112, 24), (-36, 36), (74, 92), (-14, 48)),
        'jumpApex':    (24, 0, 0, 30, (62, 50), (24, 60), (84, 112), (56, 108)),
        'jumpFall':    (2, 0, 0, 20, (132, 18), (-50, 20), (36, 48), (4, 34)),
        'fallBack':    (-58, 0, 0, 16, (112, 18), (84, 26), (84, 24), (62, 30), {'head': 10}),
        'lying':       (-88, 0, 54, 0, (96, 4), (86, 2), (92, 4), (88, 8)),
        'getup1':      (-34, 0, 54, 0, (70, 40), (-24, 4), (122, 108), (100, 30), {'head': 14}),
        'getup2':      (30, 0, 31, 0, (40, 40), (28, 10), ('p', 22), (-4, 84), {'head': -10}),
        'tuck':        (62, 0, 0, 6, (66, 84), (56, 92), (80, 142), (76, 144), {'head': 30}),
        # with a picked-up item: stab, swing, carry, drink, read a scroll
        'lunge':       (26, 14, 12, 0, (-44, 36), (84, 4), ('p', 38), ('p', -48), {'head': -16, 'turn': .3}),
        'slashWide':   (16, 8, 9, 0, (-36, 50), (66, 14), ('p', 32), ('p', -40), {'head': -8, 'turn': .3}),
        'holdOverhead':(0, 0, 3, 0, (158, 14), (164, 12), ('p', 23), ('p', -30)),
        'handsToHead': (-8, 0, 2, 0, (-14, 40), (62, 128), ('p', 20), ('p', -26), {'head': -18}),
        'spreadArms':  (-8, 0, 2, 0, (112, 6), (-74, 6), ('p', 24), ('p', -28), {'head': -16, 'wide': True}),
    },
    # Brakka's item drawings (docs/art/brakka-pixellab; the rest of his set was read from his old frames). RIGHT = near = the striking arm
    'brakka': {
        'slashWind':   (-10, -4, 5, 0, (60, 40), (150, 50), ('p', 28), ('p', -34), {'head': -4}),
        'slashWide':   (18, 10, 10, 0, (-40, 50), (72, 10), ('p', 34), ('p', -44), {'head': -10, 'turn': .3}),
        'handsToHead': (-8, 0, 2, 0, (34, 146), (-14, 36), ('p', 26), ('p', -32), {'head': -14}),
        'spreadArms':  (-8, 0, 3, 0, (112, 6), (-74, 6), ('p', 30), ('p', -36), {'head': -12, 'wide': True}),
    },
    # campaign brute: wide, slow, top-heavy. As for the Scrapper, his RIGHT (second arm and leg) is the near side
    'npc-duelist': {  # campaign fencer. RIGHT = near = sword arm (second arm); `blade`: where the sword points, 0 forward, 90 up (set on in code, PixelLab draws an empty fist)
        'idle1':       (4, 0, 0, 0, (30, 58), (-18, 102), ('p', 24), ('p', -28), {'blade': 38}),
        'idle2':       (6, 0, 3, 0, (26, 60), (-14, 100), ('p', 24), ('p', -28), {'head': 3, 'blade': 34}),
        'thrustWind':  (-12, -10, 9, 0, (-30, 34), (-46, 116), ('p', 34), ('p', -26), {'head': -4, 'blade': 0}),
        'thrust':      (20, 14, 14, 0, (-46, 14), (84, 6), ('p', 44), ('p', -50), {'head': -14, 'turn': .35, 'blade': 0}),
        'cutWind':     (14, -4, 14, 0, (52, 70), (-56, 8), ('p', 30), ('p', -34), {'head': -4, 'blade': -160}),
        'cutUp':       (-4, 8, 4, 0, (-40, 30), (112, 8), ('p', 34), ('p', -40), {'head': 0, 'turn': .35, 'blade': 48}),
        'chopWind':    (-12, -4, 2, 0, (84, 20), (150, 46), ('p', 28), ('p', -30), {'head': -2, 'blade': 150}),
        'chop':        (30, 10, 16, 0, (-40, 30), (66, 6), ('p', 38), ('p', -48), {'head': -18, 'turn': .35, 'blade': -14}),
        'dash':        (30, 0, 12, 0, (64, 30), (-44, 96), ('p', 32), ('p', -44), {'head': -18, 'blade': 4}),
        'fleche':      (42, 18, 12, 0, (-56, 6), (96, 2), ('p', 26), ('p', -66), {'head': -30, 'turn': .35, 'blade': -2}),
        'airWind':     (-8, 0, 0, 24, (96, 20), (152, 50), (74, 92), (30, 90), {'blade': 140}),
        'airCut':      (26, 0, 0, 22, (-40, 30), (58, 8), (58, 70), (-8, 60), {'head': -12, 'turn': .3, 'blade': -48}),
        'salute':      (-2, -2, -2, 0, (-24, 30), (88, 84), ('p', 9), ('p', -9), {'blade': 90}),
        'grandCut':    (24, 16, 20, 0, (-62, 20), (92, 2), ('p', 52), ('p', -54), {'head': -18, 'turn': .4, 'blade': 20}),
        'defend':      (-4, -4, 6, 0, (24, 90), (70, 52), ('p', 26), ('p', -30), {'head': 2, 'blade': -72}),
        'defendHit':   (-16, -12, 10, 0, (30, 96), (62, 70), ('p', 32), ('p', -24), {'head': 8, 'blade': -96}),
        'hurt':        (-22, -8, 6, 0, (44, 30), (-24, 40), ('p', 28), ('p', -26), {'head': -14, 'blade': -40}),
        'crouch':      (28, 0, 28, 0, (34, 40), (10, 50), ('p', 26), ('p', -28), {'head': -14, 'blade': 24}),
        'jumpRise':    (8, 0, 0, 20, (100, 30), (-20, 70), (72, 88), (-12, 40), {'blade': 20}),
        'jumpApex':    (14, 0, 0, 26, (60, 60), (6, 90), (80, 104), (50, 100), {'blade': 34}),
        'jumpFall':    (2, 0, 0, 18, (96, 20), (24, 90), (36, 46), (2, 30), {'blade': 60}),
        'fallBack':    (-54, 0, 0, 16, (104, 20), (70, 24), (84, 26), (62, 34), {'head': 10, 'blade': 60}),
        'lying':       (-86, 0, 56, 0, (94, 4), (92, 2), (92, 6), (88, 10), {'blade': 2}),
        'getup1':      (-28, 0, 50, 0, (64, 40), (-26, 4), (116, 104), (98, 28), {'head': 12, 'blade': -178}),
        'getup2':      (26, 0, 28, 0, (40, 50), (30, 50), ('p', 24), (-4, 84), {'head': -10, 'blade': 30}),
        'tuck':        (58, 0, 0, 4, (64, 84), (54, 96), (84, 140), (78, 142), {'head': 26, 'blade': 40}),
        'handsToHead': (-8, 0, 2, 0, (30, 150), (-14, 26), ('p', 18), ('p', -24), {'head': -16, 'blade': -42}),
        'spreadArms':  (-8, 0, 2, 0, (112, 6), (-74, 6), ('p', 24), ('p', -28), {'head': -12, 'wide': True, 'blade': 140}),
    },
    'npc-lancer': {  # campaign spearman. RIGHT = near = the rear hand (second arm); `shaft`: (where the spear points, 0 forward, 90 up; px from the rear hand to the
        # front one): the front (first) arm is solved onto the shaft. `blade` alone = one hand on it (knocked down, rolling). The spear is set on in code
        'idle1':       (3, 0, 2, 0, (0, 0), (-46, 84), ('p', 26), ('p', -30), {'shaft': (10, 62)}),
        'idle2':       (5, 0, 5, 0, (0, 0), (-42, 82), ('p', 26), ('p', -30), {'head': 3, 'shaft': (8, 62)}),
        'jabWind':     (-8, -12, 9, 0, (0, 0), (-46, 46), ('p', 36), ('p', -24), {'head': -4, 'shaft': (3, 70)}),
        'jab':         (20, 14, 12, 0, (0, 0), (-16, 76), ('p', 42), ('p', -50), {'head': -14, 'shaft': (1, 54)}),
        'sweepWind':   (4, -6, 14, 0, (0, 0), (36, 62), ('p', 30), ('p', -34), {'head': -2, 'shaft': (-152, 30), 'wide': True}),
        'sweep':       (32, 6, 28, 0, (0, 0), (-26, 66), ('p', 44), ('p', -46), {'head': -18, 'shaft': (-12, 46)}),
        'stabWind':    (-12, -6, 3, 0, (0, 0), (168, 40), ('p', 28), ('p', -30), {'head': -2, 'shaft': (-12, 42)}),
        'stab':        (30, 12, 16, 0, (0, 0), (52, 50), ('p', 40), ('p', -50), {'head': -18, 'shaft': (-30, 38)}),
        'lanceWind':   (28, -10, 29, 0, (0, 0), (-72, 50), ('p', 36), ('p', -40), {'head': -22, 'shaft': (2, 84)}),
        'lance':       (40, 24, 24, 0, (0, 0), (8, 60), ('p', 52), ('p', -62), {'head': -30, 'shaft': (0, 40)}),
        'dash':        (24, 0, 12, 0, (0, 0), (-62, 76), ('p', 32), ('p', -42), {'head': -16, 'shaft': (4, 60)}),
        'charge':      (40, 16, 12, 0, (0, 0), (-44, 78), ('p', 28), ('p', -64), {'head': -28, 'shaft': (0, 54)}),
        'airWind':     (-8, 0, 0, 24, (0, 0), (164, 42), (74, 92), (30, 90), {'shaft': (-26, 42)}),
        'airStab':     (28, 0, 0, 22, (0, 0), (48, 50), (58, 70), (-8, 60), {'head': -14, 'shaft': (-46, 42)}),
        'defend':      (-4, -4, 6, 0, (0, 0), (-10, 58), ('p', 28), ('p', -30), {'head': 2, 'shaft': (66, 62)}),
        'defendHit':   (-16, -12, 10, 0, (0, 0), (0, 66), ('p', 34), ('p', -24), {'head': 8, 'shaft': (76, 64)}),
        'hurt':        (-22, -8, 6, 0, (0, 0), (-4, 70), ('p', 28), ('p', -26), {'head': -14, 'shaft': (-14, 21)}),
        'crouch':      (26, 0, 28, 0, (0, 0), (-38, 80), ('p', 26), ('p', -30), {'head': -14, 'shaft': (14, 60)}),
        'jumpRise':    (8, 0, 0, 20, (0, 0), (-34, 84), (72, 88), (-12, 40), {'shaft': (26, 60)}),
        'jumpApex':    (14, 0, 0, 26, (0, 0), (-30, 84), (80, 104), (50, 100), {'shaft': (20, 60)}),
        'jumpFall':    (2, 0, 0, 18, (0, 0), (-20, 84), (36, 46), (2, 30), {'shaft': (30, 60)}),
        'fallBack':    (-54, 0, 0, 16, (110, 20), (66, 24), (84, 26), (62, 34), {'head': 10, 'blade': 40}),
        'lying':       (-86, 0, 56, 0, (94, 4), (92, 2), (92, 6), (88, 10), {'blade': 2}),
        'getup1':      (-28, 0, 50, 0, (64, 40), (-26, 4), (116, 104), (98, 28), {'head': 12, 'blade': 8}),
        'getup2':      (24, 0, 28, 0, (0, 0), (6, 70), ('p', 24), (-4, 84), {'head': -10, 'shaft': (46, 54)}),
        'tuck':        (58, 0, 0, 4, (64, 84), (54, 96), (84, 140), (78, 142), {'head': 26, 'blade': 176}),
        'handsToHead': (-6, 0, 2, 0, (30, 150), (8, 66), ('p', 22), ('p', -26), {'head': -16, 'blade': 84}),
        'spreadArms':  (-8, 0, 2, 0, (112, 6), (-74, 6), ('p', 26), ('p', -30), {'head': -12, 'wide': True, 'blade': 128}),
    },
    'npc-marksman': {  # campaign archer. LEFT = far = bow hand (first arm), RIGHT = near = string hand. `aim`: where the bow faces, 0 forward, 90 up (bow, string and arrow are set on in code);
        # `nock`: the arrow is on the string and the near hand holds it. Shots leave at 40 game px, so every release puts the bow hand at canvas y 180, about hip height standing
        'idle1':       (7, -2, 5, 0, (28, 34), (-14, 62), ('p', 22), ('p', -26), {'aim': -28}),
        'idle2':       (10, -2, 8, 0, (24, 36), (-10, 64), ('p', 22), ('p', -26), {'head': 3, 'aim': -31}),
        'snapWind':    (-4, -6, 7, 0, (44, 14), (-22, 90), ('p', 26), ('p', -24), {'head': 2, 'aim': 24, 'nock': 1}),
        'snap':        (10, 4, 8, 0, (46, 14), (-66, 60), ('p', 32), ('p', -32), {'head': -6, 'aim': 24}),
        'quickWind':   (-20, -20, 36, 0, (83, 4), (0, 0), ('p', 62), ('p', -8), {'head': 12, 'aim': 0, 'nock': 1, 'draw': (-19, 4, 2, 3)}),
        'quick':       (-28, -18, 37, 0, (80, 4), (-84, 14), ('p', 62), ('p', -8), {'head': 16, 'aim': 10, 'wide': True}),
        'powerWind':   (-18, -8, 2, 0, (124, 8), (0, 0), ('p', 32), ('p', -24), {'head': 0, 'aim': 36, 'nock': 1, 'draw': (-21, 2, -2, -5)}),
        'power':       (-8, 6, 27, 0, (62, 12), (-96, 8), ('p', 54), ('p', -44), {'head': 4, 'aim': 0, 'wide': True}),
        'aimWind':     (2, 0, 28, 0, (68, 8), (0, 0), ('p', 36), (-6, 88), {'aim': 0, 'nock': 1, 'draw': (-22, 7, -2, 8)}),
        'aim':         (5, 0, 28, 0, (68, 8), (0, 0), ('p', 36), (-6, 88), {'aim': -16, 'draw': (-28, 6, -16, -8)}),
        'dash':        (-12, -4, 14, 0, (108, 16), (-36, 50), ('p', 2), (92, 104), {'head': 6, 'aim': 34}),
        'slide':       (-48, 26, 45, 0, (124, 16), (-78, 24), (118, 112), (84, 0), {'head': 24, 'aim': 40, 'wide': True}),
        'airWind':     (14, 0, 0, 26, (116, 20), (-30, 70), (62, 100), (96, 120), {'head': -4, 'aim': 40}),
        'airKick':     (-34, 0, 0, 26, (140, 10), (-24, 40), (30, 96), (88, 2), {'head': 20, 'aim': 62}),
        'defend':      (-8, -8, 12, 0, (38, 88), (46, 104), ('p', 26), ('p', -28), {'head': 14, 'aim': 0}),
        'defendHit':   (-20, -15, 15, 0, (40, 92), (42, 112), ('p', 34), ('p', -20), {'head': 18, 'aim': 16}),
        'hurt':        (-24, -8, 6, 0, (64, 30), (-26, 40), ('p', 28), ('p', -26), {'head': -14, 'aim': 40}),
        'crouch':      (30, 0, 28, 0, (40, 40), (8, 44), ('p', 26), ('p', -28), {'head': -18, 'aim': -20}),
        'jumpRise':    (8, 0, 0, 20, (92, 26), (-34, 50), (72, 90), (-14, 42), {'aim': 16}),
        'jumpApex':    (16, 0, 0, 26, (64, 40), (-10, 70), (82, 106), (50, 100), {'aim': 0}),
        'jumpFall':    (0, 0, 0, 18, (112, 18), (-44, 30), (36, 46), (2, 30), {'aim': 30}),
        'fallBack':    (-54, 0, 0, 16, (112, 18), (74, 24), (84, 26), (62, 34), {'head': 10, 'aim': 60}),
        'lying':       (-86, 0, 56, 0, (96, 4), (92, 2), (92, 6), (88, 10), {'aim': 90}),
        'getup1':      (-28, 0, 50, 0, (64, 40), (-26, 4), (116, 104), (98, 28), {'head': 12, 'aim': 10}),
        'getup2':      (26, 0, 28, 0, (46, 44), (26, 20), ('p', 24), (-4, 84), {'head': -14, 'aim': -14}),
        'tuck':        (58, 0, 0, 4, (64, 84), (54, 96), (84, 140), (78, 142), {'head': 26, 'aim': 0}),
        'punchHit':    (20, 12, 10, 0, (-30, 60), (84, 4), ('p', 36), ('p', -42), {'head': -10, 'turn': .3, 'aim': -30}),
        'slashWide':   (18, 8, 12, 0, (-40, 40), (62, 12), ('p', 34), ('p', -40), {'head': -8, 'turn': .3, 'aim': -10}),
        'handsToHead': (-8, 0, 2, 0, (18, 30), (62, 128), ('p', 20), ('p', -24), {'head': -16, 'aim': -34}),
        'spreadArms':  (-8, 0, 2, 0, (112, 6), (-74, 6), ('p', 24), ('p', -28), {'head': -12, 'wide': True, 'aim': 24}),
    },
    # Sable's cut drawings (the rest of her set is per-pose art). RIGHT = near = sword arm; `blade` as for the Duelist. Upright fencer:
    # the free hand stays up behind her on the wind-ups, as in her idle, and swings straight back on the hits
    'sable': {
        'cutWind':     (-8, -4, 5, 0, (-60, -100), (-28, -62), ('p', 22), ('p', -26), {'head': 2, 'blade': 128}),
        'cut':         (12, 10, 9, 0, (-86, -6), (72, 6), ('p', 32), ('p', -40), {'head': -8, 'turn': .1, 'blade': -24}),
        'riseWind':    (18, -4, 20, 0, (-70, -80), (-40, 6), ('p', 26), ('p', -32), {'head': -8, 'blade': -152}),
        'rise':        (-8, 8, -2, 0, (-50, -10), (136, 8), ('p', 24), ('p', -26), {'head': -2, 'turn': .1, 'blade': 66}),
        'airWind':     (-8, 0, 0, 24, (-70, -80), (150, 40), (74, 92), (30, 90), {'blade': 140}),
        'airCut':      (22, 0, 0, 22, (-86, -10), (56, 8), (58, 70), (-8, 60), {'head': -12, 'turn': .1, 'blade': -48}),
        'drawCut':     (26, 16, 20, 0, (-80, -4), (98, 4), ('p', 48), ('p', -54), {'head': -18, 'turn': .2, 'blade': 14}),
    },
    'npc-bruiser': {
        'idle1':       (0, 0, 0, 0, (10, 16), (-32, 46), ('p', 26), ('p', -34)),
        'idle2':       (4, 0, 3, 0, (14, 18), (-26, 44), ('p', 26), ('p', -34), {'head': 3}),
        'shoveWind':   (-8, -8, 8, 0, (4, 118), (-34, 128), ('p', 28), ('p', -34), {'head': -4}),
        'pushPalms':   (20, 0, 9, 0, (76, 10), (84, 4), ('p', 30), ('p', -46), {'head': -12, 'turn': .3}),
        'punchWind':   (-10, 8, 8, 0, (62, 40), (-86, 30), ('p', 26), ('p', -34), {'head': -6, 'wide': True}),
        'punchHit':    (18, 12, 8, 0, (-34, 66), (86, 2), ('p', 34), ('p', -44), {'head': -10, 'turn': .35}),
        'slamWind':    (-10, -2, 3, 0, (166, 12), (156, 14), ('p', 26), ('p', -30), {'head': -6, 'turn': .25}),
        'groundPunch': (44, -2, 16, 0, (22, 24), (36, 10), ('p', 30), ('p', -36), {'head': -26, 'turn': .2}),
        'dash':        (26, 0, 15, 0, (-10, 70), (-34, 60), ('p', 28), ('p', -38), {'head': -12}),
        'lunge':       (34, 14, 10, 0, (-52, 30), (24, 104), ('p', 36), ('p', -46), {'head': -14, 'turn': .3}),
        'stomp':       (-4, 0, 0, 26, (126, 24), (-78, 20), (86, 96), (14, 6), {'head': 14, 'wide': True}),
        'defend':      (10, 0, 9, 0, (36, 132), (70, 88), ('p', 26), ('p', -34), {'head': 8, 'turn': .15}),
        'defendHit':   (-6, -8, 12, 0, (40, 128), (72, 88), ('p', 32), ('p', -28), {'head': 14, 'turn': .15}),
        'hurt':        (-20, -8, 7, 0, (36, 30), (-32, 40), ('p', 28), ('p', -30), {'head': -16}),
        'crouch':      (30, 0, 24, 0, (30, 20), (12, 30), ('p', 28), ('p', -32), {'head': -14}),
        'jumpRise':    (8, 0, 0, 20, (118, 24), (-40, 44), (70, 86), (-14, 42)),
        'jumpApex':    (16, 0, 0, 26, (60, 50), (6, 74), (80, 108), (52, 100)),
        'jumpFall':    (0, 0, 0, 18, (118, 20), (-72, 24), (34, 46), (2, 30), {'wide': True}),
        'fallBack':    (-54, 0, 0, 16, (112, 18), (84, 26), (84, 24), (62, 30), {'head': 10}),
        'lying':       (-86, 0, 22, 0, (94, 4), (92, 2), (92, 4), (88, 8)),
        'getup1':      (-28, 0, 26, 0, (68, 40), (-28, 6), (118, 104), (98, 28), {'head': 12}),
        'getup2':      (28, 0, 24, 0, (36, 36), (24, 10), ('p', 24), (-4, 82), {'head': -10}),
        'tuck':        (58, 0, 0, 4, (64, 84), (54, 92), (80, 140), (76, 142), {'head': 26}),
        'holdOverhead':(0, 0, 3, 0, (158, 14), (164, 12), ('p', 26), ('p', -34)),
        'throwRelease':(20, 0, 8, 0, (92, 10), (100, 6), ('p', 30), ('p', -44), {'head': -10, 'turn': .3}),
        'slashWide':   (16, 8, 9, 0, (-36, 50), (68, 14), ('p', 32), ('p', -40), {'head': -8, 'turn': .35}),
        'handsToHead': (-8, 0, 3, 0, (-12, 40), (62, 124), ('p', 26), ('p', -34), {'head': -14}),
        'spreadArms':  (-8, 0, 4, 0, (112, 6), (-74, 6), ('p', 30), ('p', -36), {'head': -12, 'wide': True}),
        'dive':        (26, 0, 0, 22, (-34, 30), (58, 8), (58, 70), (-8, 60), {'head': -12, 'turn': .3}),
    },
}
# what PixelLab is told, the airborne clip, and the poses of the first test batch; Vesh's values are the defaults
META = {
    'vesh': dict(action='ninja claw fighting poses', air_action='diving claw attack', air=['diveWind', 'dive', 'dive'], claw=12),
    'echo': dict(action='twitchy off-balance street fighting poses', air_action='airborne flying kick and dive', air=['kickHit', 'dive', 'dive'], claw=0),
    'npc-lancer': dict(action='armoured spearman fighting poses', air_action='airborne overhead stab', air=['jumpRise', 'jumpApex', 'airWind', 'airStab'], claw=0),
    'npc-duelist': dict(action='upright fencer sword fighting poses', air_action='airborne overhead sword cut', air=['jumpRise', 'jumpApex', 'airWind', 'airCut'], claw=0),
    'npc-marksman': dict(action='light careful hooded scout poses', air_action='airborne kick', air=['jumpRise', 'jumpApex', 'airWind', 'airKick'], claw=0),
    'npc-scrapper': dict(action='hunched street brawler fighting poses', air_action='airborne flying kick', air=['jumpRise', 'jumpApex', 'flyKick', 'jumpFall'], claw=0),
    'npc-bruiser': dict(action='huge slow brawler fighting poses', air_action='airborne stomp', air=['jumpRise', 'jumpApex', 'stomp', 'jumpFall'], claw=0),
}
# move -> its frames (pose, ticks) as data/characters/<fighter>.json plays them; poses with art already draw the art
MOVES = {
    'vesh': ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack', 'umbralClaw', 'nightfallRise', 'shadowBind', 'lowClaw', 'wraithRake', 'throw'],
    'echo': ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack', 'glitchJab', 'staticSweep', 'skip', 'playback', 'sample', 'echoClone',
             'bassDrop', 'rewind', 'mutePulse'],
    'npc-scrapper': ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack'],
    'npc-bruiser': ['attack1', 'attack2', 'attack3', 'runAttack', 'jumpAttack', 'throw'],
}
# META air: the airborne clip (flat airborne poses broke up in mixed batches, Brakka); the call takes 3 to 15 frames.
# META claw: claw length past the wrist, px (the mockups draw it to show reach)


def anchor_px(kp, size=256):
    return {k['label']: (k['x'] * size, k['y'] * size) for k in kp}


def bones(P):
    d = lambda a, b: math.dist(P[a], P[b])  # noqa: E731
    L = {k: max(d(f'LEFT {a}', f'LEFT {b}'), d(f'RIGHT {a}', f'RIGHT {b}')) for k, (a, b) in
         {'thigh': ('HIP', 'KNEE'), 'shin': ('KNEE', 'LEG'), 'upper': ('SHOULDER', 'ELBOW'), 'fore': ('ELBOW', 'ARM')}.items()}
    L['fore'] = max(L['fore'], 0.85 * L['upper'])  # a bent guard foreshortens the forearm in the estimate
    return L


def vec(a, n):
    r = math.radians(a)
    return math.sin(r) * n, math.cos(r) * n


def ik(hip, foot, t, sh):
    """Knee for a two-bone leg from hip to foot, bent forward (+x); the foot is pulled in if out of reach."""
    d = math.dist(hip, foot)
    if d > t + sh - 0.5:
        k = (t + sh - 0.5) / d
        foot = (hip[0] + (foot[0] - hip[0]) * k, hip[1] + (foot[1] - hip[1]) * k)
        d = t + sh - 0.5
    base = math.atan2(foot[1] - hip[1], foot[0] - hip[0])
    off = math.acos(max(-1.0, min(1.0, (t * t + d * d - sh * sh) / (2 * t * d))))
    knees = [(hip[0] + t * math.cos(base + o), hip[1] + t * math.sin(base + o)) for o in (off, -off)]
    return max(knees, key=lambda q: q[0]), foot


def solve(spec, P, claw=0):
    """18 joints (pixel coordinates) for one pose spec on the anchor's proportions."""
    lean, dx, drop, lift, la, ra, ll, rl = spec[:8]
    ex = spec[8] if len(spec) > 8 else {}  # head: extra tilt in degrees (+ = chin down, forward); sh: px the LEFT shoulder rides up (the other drops);
    # turn: 0 to 1, shoulders rotated until the back one leads (a boxer's rear punch)
    L = bones(P)
    hip0 = ((P['LEFT HIP'][0] + P['RIGHT HIP'][0]) / 2, (P['LEFT HIP'][1] + P['RIGHT HIP'][1]) / 2)
    neck0 = P['NECK']
    lean0 = math.degrees(math.atan2(neck0[0] - hip0[0], hip0[1] - neck0[1]))
    tl = math.dist(neck0, hip0)
    ankle_y = max(P['LEFT LEG'][1], P['RIGHT LEG'][1])  # the ankle point sits this high above the soles when planted
    free = {}
    for s, leg in (('LEFT', ll), ('RIGHT', rl)):
        if leg[0] != 'p':
            h, k = leg
            kx, ky = vec(h, L['thigh'])
            sx, sy = vec(h - k, L['shin'])
            free[s] = ((kx, ky), (kx + sx, ky + sy))
    if lift:  # airborne: the lowest foot clears the ground by lift
        hip_y = ankle_y - max(f[1][1] for f in free.values()) - lift
    else:
        hip_y = hip0[1] + drop
    hip = (hip0[0] + dx, hip_y)
    nx, ny = vec(180 - lean, tl)   # torso points up, tipped forward by lean
    neck = (hip[0] + nx, hip[1] + ny)
    turn = math.radians(lean - lean0)
    rot = lambda v, a: (v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a))  # noqa: E731
    out = {'NECK': neck}
    for s, (sa, e), leg in (('LEFT', la, ll), ('RIGHT', ra, rl)):
        o = rot((P[f'{s} SHOULDER'][0] - neck0[0], P[f'{s} SHOULDER'][1] - neck0[1]), turn)
        sh = (neck[0] + o[0] * (1 - 2 * ex.get('turn', 0)), neck[1] + o[1] + (-1 if s == 'LEFT' else 1) * ex.get('sh', 0))
        ux, uy = vec(sa, L['upper'])
        el = (sh[0] + ux, sh[1] + uy)
        fx, fy = vec(sa + e, L['fore'])
        out[f'{s} SHOULDER'], out[f'{s} ELBOW'], out[f'{s} ARM'] = sh, el, (el[0] + fx, el[1] + fy)
        out[f'_{s} CLAW'] = (el[0] + fx * (1 + claw / L['fore']), el[1] + fy * (1 + claw / L['fore']))
        ho = (P[f'{s} HIP'][0] - hip0[0], P[f'{s} HIP'][1] - hip0[1])
        hp = (hip[0] + ho[0], hip[1] + ho[1])
        if leg[0] == 'p':
            knee, foot = ik(hp, (hip[0] + leg[1], ankle_y), L['thigh'], L['shin'])
        else:
            (kx, ky), (ax, ay) = free[s]
            knee, foot = (hp[0] + kx, hp[1] + ky), (hp[0] + ax, hp[1] + ay)
        out[f'{s} HIP'], out[f'{s} KNEE'], out[f'{s} LEG'] = hp, knee, foot
    if 'shaft' in ex:  # both hands on one shaft: the front hand sits `gap` px along it, the elbow follows
        out['LEFT ELBOW'], out['LEFT ARM'], out['_miss'] = onto_shaft(out['LEFT SHOULDER'], out['RIGHT ARM'], *ex['shaft'], L['upper'], L['fore'])
        out['_LEFT CLAW'] = out['LEFT ARM']
    for lab in P:  # face points ride on the neck, turned with the lean
        if lab not in out:
            v = rot((P[lab][0] - neck0[0], P[lab][1] - neck0[1]), turn * 0.7 + math.radians(ex.get('head', 0)))
            out[lab] = (neck[0] + v[0], neck[1] + v[1])
    if 'draw' in ex:  # string arm of an archer: elbow and hand, px from the neck (the elbow points at the viewer, so the arm looks short)
        x, y, hx, hy = ex['draw']
        out['RIGHT ELBOW'], out['RIGHT ARM'] = (neck[0] + x, neck[1] + y), (neck[0] + hx, neck[1] + hy)
    return out


# joint ranges a human body can reach (degrees, the conventions above); a trained fighter's high kick gets the top of the hip range
LIMITS = {'shoulder': (-60, 180), 'elbow': (0, 150), 'hip': (-50, 145), 'knee': (0, 155)}


def anatomy(name, spec, px):
    """Warnings for joints outside human range: shoulder past full extension, an elbow or knee bent backwards."""
    lean, dx, drop, lift, la, ra, ll, rl = spec[:8]
    bad = []
    if len(spec) > 8 and 'shaft' in spec[8]:
        a, b, c = px['LEFT SHOULDER'], px['LEFT ELBOW'], px['LEFT ARM']
        sa = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))
        la = (sa, round((math.degrees(math.atan2(c[0] - b[0], c[1] - b[1])) - sa) % 360))
        if px['_miss'] > 1:
            bad.append(f'front hand {px["_miss"]:.0f} px off the shaft')
    for side, (sa, e) in (('near', la), ('far', ra)):
        rel = sa + lean  # the arm's angle measured from the torso, not the floor
        wide = len(spec) > 8 and spec[8].get('wide')  # arms flung out sideways: abduction, not a swing past the back
        if not wide and not LIMITS['shoulder'][0] <= rel <= LIMITS['shoulder'][1]:
            bad.append(f'{side} shoulder {rel:.0f} from the torso')
        if not LIMITS['elbow'][0] <= e <= LIMITS['elbow'][1]:
            bad.append(f'{side} elbow {e}')
    for side, s in (('near', 'LEFT'), ('far', 'RIGHT')):
        h, k = px[f'{s} HIP'], px[f'{s} KNEE']
        f = px[f'{s} LEG']
        th = math.degrees(math.atan2(k[0] - h[0], k[1] - h[1]))
        sh = math.degrees(math.atan2(f[0] - k[0], f[1] - k[1]))
        knee = th - sh
        hip = th + lean
        if not LIMITS['hip'][0] <= hip <= LIMITS['hip'][1]:
            bad.append(f'{side} hip {hip:.0f} from the torso')
        if not LIMITS['knee'][0] - 1 <= knee <= LIMITS['knee'][1]:
            bad.append(f'{side} knee {knee:.0f}')
    return [f'{name}: {b}' for b in bad]


def to_kp(px, kp, size=256):
    return [{'label': k['label'], 'x': round(px[k['label']][0] / size, 4), 'y': round(px[k['label']][1] / size, 4),
             'z_index': int(round(k.get('z_index', 0)))} for k in kp]


BONES = [('NECK', 'NOSE'), ('NECK', 'SHOULDER'), ('SHOULDER', 'ELBOW'), ('ELBOW', 'ARM'), ('NECK', 'HIP'), ('HIP', 'KNEE'), ('KNEE', 'LEG')]
COL = {'RIGHT': (0, 170, 235), 'LEFT': (255, 205, 0)}


def draw(px, ghost=None, label='', size=256):
    im = Image.new('RGBA', (size, size), (52, 55, 66, 255))
    if ghost is not None:
        g = ghost.copy()
        g.putalpha(g.getchannel('A').point(lambda a: a * 40 // 255))
        im.alpha_composite(g)
    d = ImageDraw.Draw(im)
    d.line([(0, FEET_Y), (size, FEET_Y)], fill=(120, 125, 140), width=1)
    for side in ('RIGHT', 'LEFT'):  # far side first, near side on top
        for a, b in BONES:
            pa = px[a if a in ('NECK', 'NOSE') else f'{side} {a}']
            pb = px[b if b in ('NECK', 'NOSE') else f'{side} {b}']
            d.line([pa, pb], fill=COL[side], width=4)
        d.line([px[f'{side} ARM'], px[f'_{side} CLAW']], fill=(235, 235, 245), width=2)
        f = px[f'{side} LEG']
        d.ellipse([f[0] - 4, f[1] - 4, f[0] + 4, f[1] + 4], fill=COL[side])
    n = px['NOSE']
    d.ellipse([n[0] - 12, n[1] - 14, n[0] + 10, n[1] + 10], outline=(230, 230, 230), width=2)
    d.text((4, 4), label, fill='white')
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fighter', required=True)
    ap.add_argument('--kp', required=True, help='anchor skeleton (estimate-skeleton on the idle anchor)')
    ap.add_argument('--anchor', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--send', choices=['ground', 'air'], help='animate-with-skeleton-v3: the grounded poses, or the airborne ones')
    ap.add_argument('--only', help='comma list: send just these poses (a test batch)')
    ap.add_argument('--seed', type=int, default=32)
    ap.add_argument('--description', default='hooded black ninja with a face mask, metal forehead plate, short silver claws on both hands')
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    kp = json.load(open(a.kp))
    P = anchor_px(kp)
    anchor = Image.open(a.anchor).convert('RGBA')
    specs, meta = POSES[a.fighter], META[a.fighter]
    px = {n: solve(s, P, meta['claw']) for n, s in specs.items()}
    warn = [w for n in specs for w in anatomy(n, specs[n], px[n])]
    print('anatomy:', '; '.join(warn) if warn else 'every joint in human range')
    json.dump({n: to_kp(p, kp) for n, p in px.items()}, open(out / 'moves_kp.json', 'w'))

    # 1. the pose sheet
    names = list(specs)
    cols = 6
    sheet = Image.new('RGBA', (cols * 256, -(-len(names) // cols) * 256), (40, 42, 50, 255))
    for i, n in enumerate(names):
        sheet.alpha_composite(draw(px[n], anchor, n), ((i % cols) * 256, (i // cols) * 256))
    sheet.save(out / 'poses_mockup.png')

    # 2. each move at game timing, art where the fighter already has it, and the claw-tip arc of the move
    ch = char_def(ROOT, a.fighter)
    vendor = ROOT / 'assets/vendor' / f'pixellab-{a.fighter}'
    files = {'idle': 'idle_1', 'crouch': 'crouch_1', 'lunge': 'lunge_1', 'jump': 'jump_5'}
    moves = MOVES[a.fighter]
    arcs = Image.new('RGBA', (6 * 256, -(-len(moves) // 6) * 256), (40, 42, 50, 255))
    for mi, mv in enumerate(moves):
        frames, tips = [], []
        for f in ch['moves'][mv]['frames']:
            p = f['pose']
            if p in px:
                im = draw(px[p], anchor, f'{mv}: {p}')
                tips.append(max((px[p]['_LEFT CLAW'], px[p]['_RIGHT CLAW']), key=lambda q: q[0]))
            else:
                im = Image.new('RGBA', (256, 256), (52, 55, 66, 255))
                art = vendor / f"{files.get(p, 'idle_1')}.png"  # no art yet: the anchor stands in
                im.alpha_composite(Image.open(art).convert('RGBA') if art.exists() else anchor)
                ImageDraw.Draw(im).text((4, 4), f'{mv}: {p} (art)', fill='white')
            frames += [im] * max(1, f['ticks'])
        frames[0].save(out / f'{mv}.gif', save_all=True, append_images=frames[1:], duration=round(TICK_MS), loop=0, disposal=2)
        tile = draw(px[next(f['pose'] for f in ch['moves'][mv]['frames'] if f['pose'] in px)], anchor, f'{mv} claw arc')
        if len(tips) > 1:
            ImageDraw.Draw(tile).line(tips, fill=(255, 90, 90), width=2)
        arcs.alpha_composite(tile, ((mi % 6) * 256, (mi // 6) * 256))
    arcs.save(out / 'arcs.png')
    print(f'{len(names)} poses -> {out / "poses_mockup.png"}; {len(moves)} move GIFs at game timing; claw arcs -> {out / "arcs.png"}')

    if not a.send:
        return
    import sys
    sys.path.insert(0, str(Path(__file__).parent))
    import pl
    pick = meta['air'] if a.send == 'air' else [n for n in names if n not in meta['air']]
    if a.only:
        pick = a.only.split(',')
    fkp = [{'label': q['label'], 'x': q['x'], 'y': q['y'], 'z_index': int(round(q.get('z_index', 0)))} for q in kp]  # estimate returns halves; the call wants ints
    for i in range(0, len(pick), 15):
        part = pick[i:i + 15]
        r = pl.call('POST', '/animate-with-skeleton-v3', {
            'description': a.description, 'action': meta['air_action'] if a.send == 'air' else meta['action'],
            'direction': 'east', 'view': 'side', 'first_frame': pl.b64(a.anchor), 'first_frame_keypoints': fkp,
            'keypoints': [to_kp(px[n], kp) for n in part], 'seed': a.seed})
        if 'background_job_id' not in r:
            sys.exit(f'job not started: {r}')
        res = pl.wait(r['background_job_id'])
        print(res.get('status'), res.get('usage'), r['background_job_id'])
        for j, (n, img) in enumerate(zip(part, (res.get('last_response') or {}).get('images') or [])):
            pl.save(img, out / f'{n}{"_" + str(j) if part.count(n) > 1 else ""}_s{a.seed}.png')


if __name__ == '__main__':
    main()
