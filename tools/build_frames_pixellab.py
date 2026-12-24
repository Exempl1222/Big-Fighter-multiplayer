"""Frame builder for a PixelLab sprite pack: assets/vendor/pixellab-<fighter>/ -> assets/characters/<fighter>/frames + data/frames/<fighter>.json.

  python3 tools/build_frames_pixellab.py <fighter>                build into the repo
  python3 tools/build_frames_pixellab.py <fighter> --out <dir>    build into <dir> (a dry run)
  python3 tools/pack_check.py <fighter> --ref=idle1               the gate: 0 failures before commit

The PixelLab route (docs/art/SPRITE-PIPELINE.md, "PixelLab route"): every vendor frame is `<anim>_<n>.png` on one 256x256 canvas with the
feet on the ground line y=248 and the body at the same x, so one canvas anchor serves every frame and in-animation travel (a lunge step,
a fall backwards) is kept. A fighter's frames-to-poses map is its entry in PACKS. Rolls are the tuck frame (`roll_from`) rotated clockwise.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GROUND = 248                 # canvas y of the ground line in every vendor frame
GAME_HEIGHT = 88.0           # game px of a rigScale 1 fighter's standing height (Kael's guard); rigScale scales on top
PAD = 2

# frame name -> vendor file (without .png); poses -> frame or cycle; todo: poses that borrow another pose's art for now
# Vesh's move poses, one frame each (assets/vendor/pixellab-vesh/atk_<pose>.png)
ATK_VESH = ['punchWind', 'punchHit', 'slashWide', 'risingSpin', 'recoverRaise', 'recoverHigh', 'recoverLow', 'dash', 'dive',
            'uppercutHit', 'palmDown', 'sweepKick', 'holdOverhead', 'throwRelease', 'handsToHead', 'spreadArms']

SHARED_ROOK = ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow', 'dash', 'pushGather',
               'holdOverhead', 'throwRelease', 'spreadArms', 'handsToHead', 'dive')
SIG_ROOK = ('rookWrenchTap', 'rookRatchetA', 'rookRatchetB', 'rookGearWindup', 'rookGearSlam', 'rookSteamRam', 'rookPistonDrop', 'rookTurretBuild',
            'rookOverclock', 'rookRecall', 'rookWrenchHurl', 'rookVentBlast', 'rookEmpCharge', 'rookBoltJab', 'rookWrenchSwing', 'rookGearTrip')

PACKS: dict[str, dict] = {
    'sable': {
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jump_3', 'jumpApex': 'jump_5', 'jumpFall': 'jump_7',
            'blockRaise': 'block_1', 'blockHold': 'block_2',
            'hurt': 'hurt_1', 'fallBack': 'fallBack_4', 'lying': 'fallBack_9', 'crouch': 'crouch_1',
            'lungeHit': 'lunge_5',
            # the attack sheet (fencing themed): en garde chamber, wide cut, hand-on-hip rest, sheathed draw stance, blade overhead,
            # downward cut, fleche, low cut at the ankles, rising from low, throw, and the tuck the get-up roll turns
            **{n: f'{n}_1' for n in ('punchWind', 'slashWide', 'recoverHigh', 'counterStance', 'holdOverhead', 'slam', 'dash',
                                     'ankleCut', 'recoverLow', 'throwRelease')},
            # shared item poses: drink, read a scroll, throw, spear dive
            **{n: f'{n}_1' for n in ('handsToHead', 'spreadArms', 'punchHit', 'dive')},
        },
        # free-hand grip per frame (vendor canvas px, then degrees: 0 forward, 90 up) for picked-up weapons; the rapier stays in
        # the other hand. Found by the white-glove blobs (tools: grip pass in the sprite-check skill), cravat and feather picks
        # corrected by eye; walk/run frames where the back hand is hidden use the cycle mean; where no free hand shows
        # (recoverHigh, holdOverhead, slam, counterStance, dive) the weapon sits at the rapier hand
        'grips': {
            'idle1': [76.0, 118.0, 65], 'idle2': [76.1, 117.5, 65], 'idle3': [76.4, 116.9, 65], 'idle4': [75.5, 118.1, 65], 'walk4': [91.3, 174.2, 65],
            'walk5': [83.8, 173.9, 65], 'run4': [108.4, 162.6, 65], 'run5': [101.0, 169.6, 65], 'run6': [110.9, 177.5, 65], 'jumpRise': [77.1, 114.3, 65],
            'jumpApex': [76.3, 102.2, 65], 'jumpFall': [80.6, 110.7, 65], 'blockRaise': [76.2, 117.3, 65], 'blockHold': [75.9, 117.9, 65], 'hurt': [66.9, 125.2, 65],
            'fallBack': [89.5, 196.6, 65], 'lungeHit': [62.8, 121.3, 120], 'punchWind': [81.8, 129.6, 65], 'slashWide': [67.0, 135.1, 120], 'recoverLow': [79.9, 146.7, 65],
            'walk1': [87.5, 174.1, 65], 'walk2': [87.5, 174.1, 65], 'walk3': [87.5, 174.1, 65], 'walk6': [87.5, 174.1, 65], 'walk7': [87.5, 174.1, 65],
            'walk8': [87.5, 174.1, 65], 'run1': [106.8, 169.9, 65], 'run2': [106.8, 169.9, 65], 'run3': [106.8, 169.9, 65], 'run7': [106.8, 169.9, 65],
            'run8': [106.8, 169.9, 65], 'crouch': [87.0, 134.0, 65], 'ankleCut': [87.0, 134.0, 65], 'dash': [125.0, 115.0, 120], 'throwRelease': [160.0, 132.0, 0],
            'punchHit': [175.0, 133.0, 0], 'dive': [59.0, 188.0, -50], 'recoverHigh': [142.0, 140.0, 65], 'holdOverhead': [105.0, 93.0, 100], 'slam': [143.0, 187.0, -60],
            'counterStance': [103.0, 168.0, 65],
        },
        'roll_from': 'tuck_1',  # vendor file of the tucked ball, turned clockwise for rollA..E
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 4, 1.0), 'run': ('run', 8, 2, 2.0),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            'hurt': {'frame': 'hurt'}, 'fallBack': {'frame': 'fallBack'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
            'lunge': {'frame': 'lungeHit'},
            **{p: {'frame': p} for p in ('punchWind', 'slashWide', 'recoverHigh', 'counterStance', 'holdOverhead', 'slam', 'dash',
                                         'recoverLow', 'throwRelease', 'handsToHead', 'spreadArms', 'punchHit')},
            'dive': {'frame': 'dive'},
            'sweepKick': {'frame': 'ankleCut'},  # Ankle Cut is a low blade sweep, not a kick
        },
        'todo': [],
    },
    'vesh': {
        # base set (2026-12-21): knuckle claws on both hands; attack sheet (2026-12-23): skeleton route, tools/pixellab/moves.py
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jump_4', 'jumpApex': 'jump_5', 'jumpFall': 'jump_7',
            'blockRaise': 'block_1', 'blockHold': 'block_2',
            'hurt': 'hurt_1', 'fallBack': 'fallBack_3', 'lying': 'fallBack_9', 'crouch': 'crouch_1',
            'lungeHit': 'lunge_1',
            **{n: f'atk_{n}' for n in ATK_VESH},
        },
        # grip per frame for picked-up weapons (vendor canvas px, then degrees: 0 forward, 90 up): the forward fist from
        # estimate-skeleton on each frame (wrist + 5 px along the forearm); strikes point along the forearm, carry frames 65
        'grips': {
            'idle1': [170.9, 152.0, 65], 'idle2': [168.3, 149.1, 65], 'idle3': [165.6, 149.6, 65], 'idle4': [168.4, 148.3, 65], 'walk1': [178.0, 142.3, 65],
            'walk2': [177.3, 149.4, 65], 'walk3': [169.2, 160.6, 65], 'walk4': [161.2, 168.8, 65], 'walk5': [156.9, 163.1, 65], 'walk6': [160.7, 145.4, 65],
            'walk7': [160.3, 149.6, 65], 'walk8': [150.5, 164.2, 65], 'run1': [133.0, 133.3, 65], 'run2': [116.3, 167.8, 65], 'run3': [117.9, 177.8, 65],
            'run4': [130.0, 179.3, 65], 'run5': [108.4, 175.2, 65], 'run6': [119.5, 175.0, 65], 'run7': [115.7, 170.9, 65], 'run8': [112.5, 170.3, 65],
            'jumpRise': [160.5, 142.0, 65], 'jumpApex': [165.9, 147.0, 65], 'jumpFall': [166.0, 154.6, 65], 'blockRaise': [155.3, 128.8, 95], 'blockHold': [151.6, 138.4, 110],
            'hurt': [167.6, 172.1, 65], 'fallBack': [108.2, 134.8, 80], 'lying': [137.0, 228.1, 0], 'crouch': [168.2, 165.9, 65], 'lungeHit': [206.7, 145.2, 4],
            'punchWind': [132.8, 115.3, 100], 'punchHit': [205.4, 148.9, 12], 'slashWide': [191.0, 166.0, 0], 'risingSpin': [115.0, 104.4, 74], 'recoverRaise': [167.2, 116.4, 75],
            'recoverHigh': [167.9, 106.7, 80], 'recoverLow': [195.7, 220.8, -30], 'dash': [146.9, 197.6, -30], 'dive': [214.1, 155.7, 16], 'uppercutHit': [171.7, 111.0, 58],
            'palmDown': [198.7, 217.5, -30], 'sweepKick': [215.0, 200.1, -10], 'holdOverhead': [141.6, 89.4, 95], 'throwRelease': [199.6, 177.6, -29], 'handsToHead': [163.8, 137.2, 60],
            'spreadArms': [189.8, 129.9, 14],
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 4, 1.0), 'run': ('run', 8, 2, 2.0),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            'hurt': {'frame': 'hurt'}, 'fallBack': {'frame': 'fallBack'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
            'lunge': {'frame': 'lungeHit'},
            **{n: {'frame': n} for n in ATK_VESH},
        },
        'todo': [],
    },
    'brakka': {
        # skeleton route (docs/art/PIXELLAB-PLAYBOOK.md): every pose read from the old Gemini frame drives one pixel anchor
        'frames': {
            'idle1': 'idle_1',
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'blockHold': 'defend_1',
            **{n: f'{n}_1' for n in (
                'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'jumpRise', 'jumpApex', 'jumpFall', 'getup1', 'getup2', 'getup3',
                'throwRelease', 'punchWind', 'punchHit', 'slam', 'lunge', 'stomp', 'recoverRaise', 'suplexArch', 'shoulderLean',
                'recoverHigh', 'dash', 'headLunge', 'stompDown', 'recoverLow', 'slashWide', 'dive', 'handsToHead', 'blockRaise',
                'blockImpact', 'brakkaShoveWind', 'brakkaPalmShove', 'brakkaHammerHook', 'brakkaDoubleHammer', 'brakkaEarthSlam',
                'brakkaRamCharge', 'brakkaBodyDrop', 'brakkaQuakeRaise', 'brakkaBoulderHeft', 'brakkaBoulderHurl',
                'brakkaSeismicUpper', 'brakkaStoneBrace', 'brakkaBearGrab')},
        },
        # grip per frame for picked-up weapons (vendor canvas px, then degrees: 0 forward, 90 up): the forward fist from
        # estimate-skeleton on each frame (wrist + 5 px along the forearm); strikes point along the forearm, carry frames 65
        'grips': {
            'idle1': [174.5, 138.5, 65], 'walk1': [148.8, 155.4, 65], 'walk2': [141.6, 162.5, 65], 'walk3': [152.9, 177.4, 65], 'walk4': [172.4, 168.2, 65],
            'walk5': [179.1, 164.4, 65], 'walk6': [167.3, 171.4, 65], 'walk7': [145.4, 180.0, 65], 'walk8': [141.1, 163.9, 65], 'run1': [167.5, 182.2, 65],
            'run2': [186.7, 164.7, 65], 'run3': [192.6, 154.3, 65], 'run4': [196.0, 145.4, 65], 'run5': [192.9, 162.6, 65], 'run6': [182.9, 167.1, 65],
            'run7': [160.9, 139.1, 65], 'run8': [163.9, 132.8, 65], 'blockHold': [162.9, 136.5, 55], 'hurt': [170.9, 166.2, 65], 'fallBack': [164.7, 136.5, 13],
            'lying': [142.3, 241.7, 2], 'crouch': [171.0, 215.4, 65], 'holdOverhead': [144.1, 81.1, 131], 'jumpRise': [173.9, 176.6, 65], 'jumpApex': [192.2, 157.8, 65],
            'jumpFall': [179.5, 127.2, 65], 'getup1': [153.9, 172.6, 44], 'getup2': [178.1, 238.6, -30], 'getup3': [171.4, 211.7, -30], 'throwRelease': [187.3, 138.5, 0],
            'punchWind': [182.2, 180.6, -27], 'punchHit': [194.1, 138.4, 3], 'slam': [195.2, 189.9, -30], 'lunge': [200.5, 193.3, -22], 'stomp': [172.9, 155.9, -3],
            'recoverRaise': [173.8, 131.7, 63], 'suplexArch': [111.6, 89.5, 150], 'shoulderLean': [189.8, 186.7, -28], 'recoverHigh': [177.1, 158.8, 22], 'dash': [190.4, 173.1, 11],
            'headLunge': [168.4, 187.9, -30], 'stompDown': [176.0, 190.9, -30], 'recoverLow': [166.3, 145.3, 37], 'slashWide': [134.8, 169.9, -30], 'dive': [190.1, 148.5, 15],
            'handsToHead': [139.5, 126.8, 150], 'blockRaise': [151.2, 124.0, 36], 'blockImpact': [151.1, 127.8, 31], 'brakkaShoveWind': [181.5, 181.1, -17], 'brakkaPalmShove': [197.1, 145.3, 3],
            'brakkaHammerHook': [183.5, 181.0, -14], 'brakkaDoubleHammer': [130.8, 85.1, 146], 'brakkaEarthSlam': [173.0, 232.5, -30], 'brakkaRamCharge': [186.6, 212.7, -30], 'brakkaBodyDrop': [223.9, 110.4, 17],
            'brakkaQuakeRaise': [157.5, 90.2, 110], 'brakkaBoulderHeft': [168.5, 196.6, -30], 'brakkaBoulderHurl': [187.4, 134.1, 28], 'brakkaSeismicUpper': [157.8, 84.0, 117], 'brakkaStoneBrace': [149.9, 150.8, 119],
            'brakkaBearGrab': [187.4, 156.4, -1],
        },
        'roll_from': 'tuck_1',  # an edit of the crouch into a tucked ball
        'poses': {
            'idle': {'frame': 'idle1'},
            'walk': ('walk', 8, 3, 0, 18.0), 'run': ('run', 8, 3, 0, 31.6),  # gait.py skeletons (owner-approved), bob baked into the frames
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockImpact'},
            **{p: {'frame': p} for p in (
                'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead', 'throwRelease', 'punchWind', 'punchHit', 'slam', 'lunge', 'stomp',
                'recoverRaise', 'suplexArch', 'shoulderLean', 'recoverHigh', 'dash', 'headLunge', 'stompDown', 'recoverLow',
                'slashWide', 'dive', 'handsToHead', 'brakkaShoveWind', 'brakkaPalmShove', 'brakkaHammerHook', 'brakkaDoubleHammer',
                'brakkaEarthSlam', 'brakkaRamCharge', 'brakkaBodyDrop', 'brakkaQuakeRaise', 'brakkaBoulderHeft', 'brakkaBoulderHurl',
                'brakkaSeismicUpper', 'brakkaStoneBrace', 'brakkaBearGrab')},
        },
        'todo': [],  # spreadArms (item:read) has no side-view source art yet: the rig draws it
    },
    'rook': {
        # skeleton route with the wrench as two rig joints; specs and evidence in docs/art/sprite-tool-test/pixellab/rook/
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'defendHold': 'defendHit_1', **{n: f'{n}_1' for n in ('defend', 'jumpRise', 'jumpApex', 'jumpFall') + SHARED_ROOK + SIG_ROOK},
        },
        # canvas px the body was drawn left (-) or right (+) of its place so a long wrench reach fits the canvas; the anchor moves with it
        'shift': {'rookWrenchTap': -28, 'rookRatchetA': -40, 'rookGearSlam': -42, 'rookWrenchSwing': -42, 'rookGearTrip': -36, 'rookTurretBuild': -14,
                  'rookWrenchHurl': -36, 'recoverLow': -30, 'recoverHigh': -10, 'dash': -14, 'dive': -36, 'hurt': -8, 'lying': 20},
        # picked-up weapons sit in the free (near) hand, as Sable's do; in strikes they follow the wrench hand
        'grips': {
            'idle1': [89.2, 193.0, 65], 'idle2': [89.2, 193.0, 65], 'idle3': [89.2, 193.0, 65], 'idle4': [89.2, 193.0, 65], 'walk1': [135.4, 199.5, 65],
            'walk2': [133.4, 193.2, 65], 'walk3': [110.7, 195.2, 65], 'walk4': [89.3, 196.8, 65], 'walk5': [83.2, 196.2, 65], 'walk6': [95.9, 191.0, 65],
            'walk7': [110.7, 195.2, 65], 'walk8': [126.7, 199.1, 65], 'run1': [145.0, 192.6, 65], 'run2': [142.7, 183.5, 65], 'run3': [117.8, 192.4, 65],
            'run4': [93.9, 197.6, 65], 'run5': [87.3, 190.2, 65], 'run6': [101.0, 181.9, 65], 'run7': [117.8, 192.4, 65], 'run8': [135.7, 199.2, 65],
            'rookWrenchTap': [199.3, 140.9, 15], 'rookRatchetA': [66.9, 191.7, 65], 'rookGearWindup': [87.1, 203.8, 65], 'rookGearSlam': [75.7, 205.9, 65], 'rookBoltJab': [93.4, 191.0, 65],
            'rookWrenchSwing': [197.1, 143.6, 10], 'rookGearTrip': [59.7, 207.2, 65], 'rookSteamRam': [214.9, 175.5, 40], 'rookTurretBuild': [115.7, 212.7, 65], 'rookOverclock': [50.0, 184.8, 65],
            'defend': [99.4, 206.5, 65], 'hurt': [108.5, 194.3, 65], 'crouch': [111.8, 216.0, 65], 'rookRecall': [98.9, 67.8, 65], 'rookRatchetB': [91.2, 203.7, 65],
            'rookEmpCharge': [86.6, 199.1, 65], 'punchWind': [161.5, 87.4, 95], 'recoverHigh': [201.8, 102.6, 40], 'recoverLow': [75.6, 204.4, 65], 'dash': [75.4, 184.6, 65],
            'pushGather': [95.6, 193.3, 65], 'holdOverhead': [164.4, 69.6, 80], 'handsToHead': [130.0, 130.0, 65], 'spreadArms': [207.2, 119.9, 15], 'rookWrenchHurl': [66.0, 191.6, 65],
            'jumpRise': [93.8, 179.5, 65], 'jumpApex': [89.7, 190.0, 65], 'jumpFall': [52.3, 169.0, 65], 'rookPistonDrop': [97.7, 178.0, 65], 'dive': [208.7, 180.6, 5],
            'fallBack': [95.4, 225.9, 65], 'lying': [163.1, 239.0, 65], 'defendHold': [83.6, 214.0, 65], 'throwRelease': [208.0, 140.0, 0], 'rookVentBlast': [62.0, 212.0, 65],
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 19.5), 'run': ('run', 8, 3, 0, 34.1),  # owner-approved clanker gait, bob baked in
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'defend'}, 'defend:hit': {'frame': 'defendHold'},
            **{p: {'frame': p} for p in SHARED_ROOK + SIG_ROOK},
            # item weapon moves and the EMP wind-up share other poses' art
            'punchHit': {'frame': 'rookWrenchTap'}, 'slashWide': {'frame': 'rookWrenchSwing'}, 'lunge': {'frame': 'rookSteamRam'},
            'kneel': {'frame': 'crouch'},
        },
        'todo': [],
    },
}


def body_height(a: np.ndarray) -> int:
    """Feet to the top of the head or hat, ignoring a thin blade above it: the first row with a run of 6+ opaque px."""
    m = a[..., 3] > 128
    for y in range(m.shape[0]):
        row = m[y].astype(np.int8)
        if row.any() and np.max(np.diff(np.flatnonzero(np.diff(np.r_[0, row, 0])))[::2]) >= 6:
            return GROUND - y
    raise ValueError('empty frame')


def feet_x(a: np.ndarray) -> float:
    m = a[GROUND - 8:GROUND, :, 3] > 128
    return float(np.nonzero(m)[1].mean())


def feet_spread(a: np.ndarray) -> int:
    xs = np.nonzero(a[GROUND - 6:GROUND, :, 3] > 128)[1]
    return int(xs.max() - xs.min()) if len(xs) else 0


def build(who: str, out: Path | None) -> None:
    cfg = PACKS[who]
    src = ROOT / 'assets' / 'vendor' / f'pixellab-{who}'
    fdir = (out or ROOT / 'assets' / 'characters' / who) / 'frames'
    fdir.mkdir(parents=True, exist_ok=True)
    for old in fdir.glob('*.png'):
        old.unlink()
    load = lambda n: np.asarray(Image.open(src / f'{n}.png').convert('RGBA'))  # noqa: E731
    idle = load(cfg['frames']['idle1'])
    h = body_height(idle)
    scale = GAME_HEIGHT / h
    ax = feet_x(idle)
    frames: dict[str, dict] = {}

    def save(name: str, img: Image.Image, anchor_canvas: tuple[float, float]) -> None:
        x0, y0, x1, y1 = img.getbbox()
        x0, y0 = max(0, x0 - PAD), max(0, y0 - PAD)
        x1, y1 = min(img.width, x1 + PAD), min(img.height, y1 + PAD)
        crop = img.crop((x0, y0, x1, y1))
        crop.save(fdir / f'{name}.png')
        frames[name] = {'image': name, 'size': [crop.width, crop.height],
                        'anchor': [round(min(max(anchor_canvas[0] - x0, 0), crop.width), 1), round(min(max(anchor_canvas[1] - y0, 0), crop.height), 1)],
                        'air': False}
        if name in cfg.get('grips', {}):
            gx, gy, deg = cfg['grips'][name]
            frames[name]['grip'] = [round(gx - x0, 1), round(gy - y0, 1), deg]

    for name, file in cfg['frames'].items():
        img = Image.open(src / f'{file}.png').convert('RGBA')
        bottom = img.getbbox()[3]
        # every frame stands on the canvas anchor; a frame drawn off the ground (jump, fall) hangs from its own lowest point
        save(name, img, (ax + cfg.get('shift', {}).get(name, 0), min(bottom, GROUND)))
    # get-up roll: the tuck frame turned clockwise in 72 degree steps, resting on its lowest point
    base = Image.open(src / f"{cfg['roll_from']}.png").convert('RGBA')
    base = base.crop(base.getbbox())
    for i in range(1, 6):
        r = base.rotate(-72 * i, resample=Image.NEAREST, expand=True)
        bb = r.getbbox()
        save(f'tuck{i}', r, ((bb[0] + bb[2]) / 2, bb[3]))

    poses: dict[str, dict] = {}
    for pose, p in cfg['poses'].items():
        if isinstance(p, tuple):  # (prefix, frames, ticks, bob[, canvas px the planted foot travels a frame]): a cycle that plays by distance
            pre, n, ticks, bob = p[:4]
            rig = json.loads((ROOT / 'data' / 'characters' / f'{who}.json').read_text()).get('rigScale', 1)
            if len(p) > 4:  # from tools/pixellab/gait.py: the exact no-skate spacing; the sprite is drawn at scale x rigScale
                step = round(p[4] * scale * rig, 1)
            else:
                spread = max(feet_spread(load(cfg['frames'][f'{pre}{i}'])) for i in range(1, n + 1))
                step = round(spread * scale * 2 / n, 1)
            if pre == 'run':  # SPRITE-PIPELINE: at least 1.5 x runX, so the feet keep pace with the ground
                stats = json.loads((ROOT / 'data' / 'characters' / f'{who}.json').read_text())['stats']
                step = max(step, round(1.5 * stats['runX'], 1))
            cyc = {'frames': [f'{pre}{i}' for i in range(1, n + 1)], 'ticks': ticks, 'bob': bob, 'step': step}
            for k in (f'{pre}1', f'{pre}2'):
                poses[k] = {'frame': f'{pre}1', 'cycle': cyc}
        else:
            poses[pose] = p
    for i, r in enumerate('ABCDE', 1):
        poses[f'roll{r}'] = {'frame': f'tuck{i}'}

    # stabilise (as cycle_fix.stabilise does for Gemini packs): PixelLab cycles creep a few px; hold the head still across each loop
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from pack_check import solid
    for pose in ('idle', 'walk1', 'run1'):
        if 'cycle' not in poses[pose]:  # a single idle frame has nothing to steady
            continue
        names = poses[pose]['cycle']['frames']
        offs = {}
        for n in names:
            m = solid(np.asarray(Image.open(fdir / f'{n}.png').getchannel('A')) > 128)
            ys, xs = np.nonzero(m)
            top, bot = ys.min(), ys.max()
            offs[n] = xs[ys < top + 0.12 * (bot - top)].mean() - frames[n]['anchor'][0]
        mean = sum(offs.values()) / len(offs)
        for n in names:
            frames[n]['anchor'][0] = round(min(max(frames[n]['anchor'][0] + offs[n] - mean, 0), frames[n]['size'][0]), 1)

    data = {'id': who, 'scale': round(scale, 5), 'hip': round(h * 0.52, 1), 'frames': frames, 'poses': poses, 'todo': cfg['todo']}
    jpath = (out / f'{who}.json') if out else ROOT / 'data' / 'frames' / f'{who}.json'
    jpath.write_text(json.dumps(data, indent=1) + '\n')
    print(f'{who}: {len(frames)} frames, body {h} px -> scale {scale:.4f} ({GAME_HEIGHT} game px before rigScale), '
          f'walk step {poses["walk1"]["cycle"]["step"]}, run step {poses["run1"]["cycle"]["step"]} -> {jpath.relative_to(ROOT) if not out else jpath}')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or args[0] not in PACKS:
        print(__doc__)
        sys.exit(2)
    o = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
    build(args[0], Path(o) if o else None)
