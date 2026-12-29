"""Frame builder for a PixelLab sprite pack: assets/vendor/pixellab-<fighter>/ -> assets/characters/<fighter>/frames + data/frames/<fighter>.json.

  python3 tools/build_frames_pixellab.py <fighter>                build into the repo
  python3 tools/build_frames_pixellab.py <fighter> --out <dir>    build into <dir> (a dry run)
  python3 tools/pack_check.py <fighter> --ref=idle1               the gate: 0 failures before commit

The PixelLab route (docs/art/SPRITE-PIPELINE.md, "PixelLab route"): every vendor frame is `<anim>_<n>.png` on one 256x256 canvas with the
feet on the ground line y=248 and the body at the same x, so one canvas anchor serves every frame and in-animation travel (a lunge step,
a fall backwards) is kept. A floating fighter sets `hover` (canvas px from her soles to the ground line): her idle is measured from the soles,
every frame keeps the ground line as its anchor so the gap stays in the art, and her tuck roll floats at the same height. A fighter's frames-to-poses map is its entry in PACKS. Rolls are the tuck frame (`roll_from`) rotated clockwise.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from fighter_data import char_json

ROOT = Path(__file__).resolve().parent.parent
GROUND = 248                 # canvas y of the ground line in every vendor frame
GAME_HEIGHT = 88.0           # game px of a rigScale 1 fighter's standing height (Kael's guard); rigScale scales on top
PAD = 2

# frame name -> vendor file (without .png); poses -> frame or cycle; todo: poses that borrow another pose's art for now
# Vesh's move poses, one frame each (assets/vendor/pixellab-vesh/atk_<pose>.png)
ATK_VESH = ['punchWind', 'punchHit', 'slashWide', 'risingSpin', 'recoverRaise', 'recoverHigh', 'recoverLow', 'dash', 'dive',
            'uppercutHit', 'palmDown', 'sweepKick', 'holdOverhead', 'throwRelease', 'handsToHead', 'spreadArms']

# Echo's reaction, move and signature poses, one frame each
ECHO_MOVES = ['glitchTwitch', 'punchWind', 'punchHit', 'recoverHigh', 'uppercutHit', 'lunge', 'dash', 'spreadArms',
              'handsToHead', 'castUp', 'pushGather', 'pushPalms', 'slam', 'echoStaticSweep', 'kickHit', 'dive',
              'crouch', 'hurt', 'fallBack', 'lying', 'holdOverhead', 'throwRelease', 'slashWide', 'echoStutterHook',
              'echoMute', 'echoPlayback', 'echoCloneSplit', 'echoRewindStep']

SHARED_ROOK = ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow', 'dash', 'pushGather',
               'holdOverhead', 'throwRelease', 'spreadArms', 'handsToHead', 'dive')
SIG_ROOK = ('rookWrenchTap', 'rookRatchetA', 'rookRatchetB', 'rookGearWindup', 'rookGearSlam', 'rookSteamRam', 'rookPistonDrop', 'rookTurretBuild',
            'rookOverclock', 'rookRecall', 'rookWrenchHurl', 'rookVentBlast', 'rookEmpCharge', 'rookBoltJab', 'rookWrenchSwing', 'rookGearTrip')
# Solstice (boss): one frame per pose, each with a `flank_` twin of her other side
SOLO_SOLSTICE = (
    'crouch', 'powerFlex', 'armsRaised', 'castUp', 'groundRaise', 'powerBurst', 'pushGather', 'pushPalms', 'risingSpin', 'sweepKick', 'uppercutHit',
    'recoverHigh', 'recoverLow', 'recoverRaise', 'windPalm', 'cast', 'dash', 'hurt', 'fallBack', 'lying', 'punchWind', 'punchHit', 'lunge',
    'slashWide', 'dive', 'holdOverhead', 'throwRelease', 'handsToHead', 'spreadArms', 'defend',
    'solsticeFrostWind', 'solsticeFrostJab', 'solsticeEmberWind', 'solsticeEmberCross', 'solsticeThermalWind', 'solsticeFlareLunge', 'solsticeDiveWind',
    'solsticeEmberDive', 'solsticeFlareStep', 'solsticeAshPillar', 'solsticeRimeGather', 'solsticeRimeSpikes', 'solsticeEquinoxHold', 'solsticeRoar', 'solsticeMeltdown')
SHARED_WREN = ('bowDraw', 'bowRelease', 'bowFullDraw', 'bowAimHigh', 'bowSkyward',
               'hurt', 'fallBack', 'lying', 'crouch', 'recoverHigh', 'recoverLow', 'dash', 'punchWind', 'slashWide',
               'lunge', 'dive', 'holdOverhead', 'throwRelease', 'spreadArms', 'handsToHead')
SIG_WREN = ('wrenSnapDraw', 'wrenSnapRelease', 'wrenVolleyDraw', 'wrenVolleyRelease', 'wrenRetreatDraw', 'wrenRetreatRelease', 'wrenPointBlankDraw',
            'wrenPointBlankRelease', 'wrenBowHook', 'wrenBowUpper', 'wrenSlideShot', 'wrenFluteRaise', 'wrenFluteSong')

# Malcor (boss): pose -> frame. The shared poses he uses as they are, then his own (tools/signature_poses.py)
MALCOR = {
    **{p: p for p in ('crouch', 'hurt', 'fallBack', 'lying', 'cast', 'castUp', 'dash', 'dive', 'grabReach', 'palmPull', 'recoverHigh', 'recoverLow',
                      'recoverRaise', 'holdOverhead', 'throwRelease', 'handsToHead', 'spreadArms', 'defend')},
    # a picked-up weapon strikes from the near hand while the mace stays up in the far one
    'punchWind': 'itemWind', 'punchHit': 'itemHit', 'lunge': 'itemHit', 'slashWide': 'itemSlash', 'uppercutHit': 'riseHit', 'sweepKick': 'gravemark', 'stompDown': 'collapseHit',
    'powerBurst': 'roarWind', 'armsRaised': 'decree',
    'malcorJabWind': 'jabWind', 'malcorJab': 'jab', 'malcorButtWind': 'buttWind', 'malcorButt': 'butt', 'malcorButtRest': 'recoverOff', 'malcorSmash': 'smash',
    'malcorRunStrike': 'lunge', 'malcorDiveWind': 'diveWind', 'malcorDrive': 'drive', 'malcorExile': 'exile', 'malcorGravemarkWind': 'gravemarkWind', 'malcorDecreeWind': 'decreeWind',
    'malcorRoar': 'roar', 'malcorStepGather': 'stepGather', 'malcorStepStrike': 'stepStrike', 'malcorCollapseRest': 'collapseRest',
}
# wind-ups that open a move, each with an in-between swing for its last ticks: (wind frame, swing frame, ticks before the swing)
MALCOR_SWINGS = {'malcorSmashWind': ('smashWind', 'smashMid', 2), 'malcorDriveWind': ('swingWind', 'driveMid', 2), 'malcorExileWind': ('exileWind', 'exileMid', 2),
                 'groundRaise': ('collapseWind', 'collapseMid', 26)}

PACKS: dict[str, dict] = {
    'npc-lancer': {
        # campaign enemy (data/npcs/lancer.json): skeleton route; the spear is set on in code (docs/art/enemies-pixellab/spear.py), on a 384 wide canvas; picks up an item only by striking beside one
        'body': 143,  # sole to crown, without the helmet's point
        'frames': {
            'idle1': 'idle_1', 'idle2': 'idle_2',
            **{f'{c}{i}': f'{c}_{i}' for c in ('walk', 'run') for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('jabWind', 'jab', 'sweepWind', 'sweep', 'stabWind', 'stab', 'lanceWind', 'lance', 'dash', 'charge', 'airWind', 'airStab', 'jumpRise', 'jumpApex',
                                     'jumpFall', 'crouch', 'defend', 'defendHit', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms')},
            'getup1': 'getup_1', 'getup2': 'getup_2',
        },
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2'], 'ticks': 16, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 16.5), 'run': ('run', 8, 2, 0, 32.9),  # gait.py skeletons (owner-approved)
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'crouch'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            # the spear combo (jab, low sweep, overhead stab), Lance Thrust, the charge and the jump stab: one wind-up drawing each
            'punchWind': {'frame': 'jabWind'}, 'lunge': {'frame': 'jab'}, 'recoverLow': {'frame': 'sweepWind'}, 'sweepKick': {'frame': 'sweep'},
            'slam': {'frame': 'stabWind'}, 'waveSweep': {'frame': 'stab'}, 'pushGather': {'frame': 'lanceWind'}, 'flameSweep': {'frame': 'lance'},
            'dive': {'frame': 'charge'}, 'armsRaised': {'frame': 'airWind'}, 'stompDown': {'frame': 'airStab'},
            **{p: {'frame': p} for p in ('dash', 'crouch', 'defend', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms')},
            'punchHit': {'frame': 'jab'}, 'slashWide': {'frame': 'stab'},  # a found weapon: he strikes with the spear already in his hands
            'holdOverhead': {'frame': 'stabWind'}, 'throwRelease': {'frame': 'stab'},
        },
        'todo': ['holdOverhead', 'throwRelease', 'punchHit', 'slashWide'],  # borrowed
    },
    'npc-duelist': {
        # campaign enemy (data/npcs/duelist.json): skeleton route; the blade is set on in code (docs/art/enemies-pixellab/sword.py), on a 384 wide canvas; picks up an item only by striking beside one
        'body': 149,  # sole to helmet, without the crest
        'frames': {
            'idle1': 'idle_1', 'idle2': 'idle_2',
            **{f'{c}{i}': f'{c}_{i}' for c in ('walk', 'run') for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('thrustWind', 'thrust', 'cutWind', 'cutUp', 'chopWind', 'chop', 'dash', 'fleche', 'airWind', 'airCut', 'salute', 'grandCut', 'jumpRise', 'jumpApex',
                                     'jumpFall', 'crouch', 'defend', 'defendHit', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms')},
            'getup1': 'getup_1', 'getup2': 'getup_2',
        },
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2'], 'ticks': 15, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 18.7), 'run': ('run', 8, 2, 0, 35.4),  # gait.py skeletons (owner-approved)
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'crouch'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            # the sword combo, the special (a salute, then the long cut), the charge and the jump cut: one wind-up drawing each
            'punchWind': {'frame': 'thrustWind'}, 'lunge': {'frame': 'thrust'}, 'recoverLow': {'frame': 'cutWind'}, 'slashWide': {'frame': 'cutUp'},
            'slam': {'frame': 'chopWind'}, 'waveSweep': {'frame': 'chop'}, 'castUp': {'frame': 'salute'}, 'flameSweep': {'frame': 'grandCut'},
            'dive': {'frame': 'fleche'}, 'armsRaised': {'frame': 'airWind'}, 'stompDown': {'frame': 'airCut'},
            **{p: {'frame': p} for p in ('dash', 'crouch', 'defend', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms')},
            'punchHit': {'frame': 'thrust'},  # a found weapon: he strikes with the sword already in his hand
            'holdOverhead': {'frame': 'chopWind'}, 'throwRelease': {'frame': 'chop'},
        },
        'todo': ['holdOverhead', 'throwRelease', 'punchHit'],  # borrowed
    },
    'npc-marksman': {
        # campaign enemy (data/npcs/marksman.json): skeleton route; bow, string and arrow are set on in code (docs/art/enemies-pixellab/bow.py), on a 384 wide canvas; picks up an item only by striking beside one
        'body': 147,  # sole to hood, without the quiver
        'frames': {
            'idle1': 'idle_1', 'idle2': 'idle_2',
            **{f'{c}{i}': f'{c}_{i}' for c in ('walk', 'run') for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('snapWind', 'snap', 'quickWind', 'quick', 'powerWind', 'power', 'aimWind', 'aim', 'dash', 'slide', 'airWind', 'airKick', 'jumpRise', 'jumpApex',
                                     'jumpFall', 'defend', 'defendHit', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms', 'punchHit', 'slashWide')},
            'getup1': 'getup_1', 'getup2': 'getup_2',
        },
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2'], 'ticks': 15, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 18.4), 'run': ('run', 8, 2, 0, 35.2),  # gait.py skeletons (owner-approved)
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2'], 'ticks': 4, 'bob': 0, 'once': True}},
            'crouch': {'frame': 'getup2'}, 'defend:hit': {'frame': 'defendHit'},
            # one draw and one release per shot: from the hip, leaning away, tall into a lunge, and kneeling for the special
            'wrenSnapDraw': {'frame': 'snapWind'}, 'wrenSnapRelease': {'frame': 'snap'}, 'wrenRetreatDraw': {'frame': 'quickWind'}, 'wrenRetreatRelease': {'frame': 'quick'},
            'bowAimHigh': {'frame': 'powerWind'}, 'wrenVolleyRelease': {'frame': 'power'}, 'bowDraw': {'frame': 'aimWind'}, 'bowRelease': {'frame': 'aim'},
            'dive': {'frame': 'slide'}, 'punchWind': {'frame': 'airWind'}, 'kickHit': {'frame': 'airKick'},
            **{p: {'frame': p} for p in ('dash', 'defend', 'hurt', 'fallBack', 'lying', 'handsToHead', 'spreadArms', 'punchHit', 'slashWide')},
            'lunge': {'frame': 'punchHit'},
            'holdOverhead': {'frame': 'powerWind'}, 'throwRelease': {'frame': 'power'},
        },
        'todo': ['holdOverhead', 'throwRelease', 'lunge'],  # borrowed
    },
    'npc-bruiser': {
        # campaign enemy (data/npcs/bruiser.json): skeleton route straight from his approved design; he picks up items, so he has grips
        'frames': {
            'idle1': 'idle_1', 'idle2': 'idle_2',
            **{f'{c}{i}': f'{c}_{i}' for c in ('walk', 'run') for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('shoveWind', 'pushPalms', 'punchWind', 'punchHit', 'slamWind', 'groundPunch', 'dash', 'lunge', 'stomp', 'jumpRise', 'jumpApex', 'jumpFall',
                                     'crouch', 'defend', 'defendHit', 'hurt', 'fallBack', 'lying', 'holdOverhead', 'throwRelease', 'slashWide', 'handsToHead', 'spreadArms', 'dive')},
            'getup1': 'getup_1', 'getup2': 'getup_2',
        },
        'hands': 'hands.json',
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2'], 'ticks': 18, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 16.5), 'run': ('run', 8, 2, 0, 30.6),  # gait.py skeletons (owner-approved)
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'crouch'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            'pushGather': {'frame': 'shoveWind'}, 'slam': {'frame': 'slamWind'},
            **{p: {'frame': p} for p in ('pushPalms', 'punchWind', 'punchHit', 'groundPunch', 'dash', 'lunge', 'stomp', 'crouch', 'defend', 'hurt', 'fallBack', 'lying',
                                         'holdOverhead', 'throwRelease', 'slashWide', 'handsToHead', 'spreadArms', 'dive')},
        },
        'todo': [],
    },
    'npc-scrapper': {
        # campaign enemy (data/npcs/scrapper.json): skeleton route, poses in tools/pixellab/moves.py; picks up an item only by striking beside one
        'frames': {
            'idle1': 'idle_1', 'idle2': 'idle_2',
            **{f'{c}{i}': f'{c}_{i}' for c in ('walk', 'run') for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('punchWind', 'punchHit', 'kickWind', 'kickHit', 'upperWind', 'uppercutHit', 'flyKick', 'jumpRise', 'jumpApex', 'jumpFall',
                                     'crouch', 'defend', 'defendHit', 'hurt', 'fallBack', 'lying', 'lunge', 'slashWide', 'holdOverhead', 'handsToHead', 'spreadArms')},
            'getup1': 'getup_1', 'getup2': 'getup_2',
        },
        'hands': 'hands.json',
        'unlit': 'all',  # his fists do not glow; the grips are for found weapons
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2'], 'ticks': 14, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 17.6), 'run': ('run', 8, 2, 0, 34.4),  # gait.py skeletons (owner-approved)
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'crouch'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            'kneeRise': {'frame': 'kickWind'}, 'kneel': {'frame': 'upperWind'}, 'dive': {'frame': 'flyKick'},  # one wind-up drawing per attack
            **{p: {'frame': p} for p in ('punchWind', 'punchHit', 'kickHit', 'uppercutHit', 'crouch', 'defend', 'hurt', 'fallBack', 'lying', 'lunge', 'slashWide', 'holdOverhead', 'handsToHead', 'spreadArms')},
            'throwRelease': {'frame': 'punchHit'},
        },
        'todo': ['throwRelease'],  # borrowed
    },
    'malcor': {
        # boss (data/bosses): PixelLab body, with the sun halo, the mace and the mace hand set on in code (docs/art/malcor-pixellab). `phase2` names the vendor
        # prefix of his second look. `body`: sole to hood top. No `steady`: the mace is above the head and would be taken for it
        'body': 145, 'phase2': 'p2_', 'palette': True, 'hands': 'hands.json', 'cycle_ground': True, 'steady': (),
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)}, **{f'walk{i}': f'walk_{i}' for i in range(1, 9)}, **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in (*MALCOR.values(), *(f for w in MALCOR_SWINGS.values() for f in w[:2]), 'defendHit', 'getup1', 'getup2', 'getup3', 'jumpRise',
                                     'jumpApex', 'jumpFall', 'throneSit', 'throneRise', 'throneTurn')},
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': [f'idle{i}' for i in range(1, 5)], 'ticks': 9, 'bob': 0}},
            'walk1': ('walk', 8, 4, 0, 19.5), 'run1': ('run', 8, 3, 0, 32.7),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            'intro:sit': {'frame': 'throneSit'}, 'intro:rise': {'frame': 'throneRise'}, 'intro:turn': {'frame': 'throneTurn'},  # Stage 6 intro: facing the viewer on the throne
            **{p: {'frame': f} for p, f in MALCOR.items()},
            **{p: {'frame': a, 'cycle': {'frames': [a, b], 'ticks': t, 'bob': 0, 'once': True}} for p, (a, b, t) in MALCOR_SWINGS.items()},
        },
        'todo': [],
    },
    'solstice': {
        # boss (data/bosses): ice on one side, fire on the other, so each frame has a twin for facing left (`flank`), and phase 2 its own colours.
        # `body`: canvas px from sole to hood top; the sun crest above it does not count as height
        'body': 158, 'flank': True, 'phase2': True, 'palette': True, 'hands': 'hands.json', 'cycle_ground': True,
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)}, **{f'walk{i}': f'walk_{i}' for i in range(1, 9)}, **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in (*SOLO_SOLSTICE, 'defendHit', 'getup1', 'getup2', 'getup3', 'jumpRise', 'jumpApex', 'jumpFall')},
        },
        'flames': {'flame': [f'flame_{i}' for i in range(1, 5)]},
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': [f'idle{i}' for i in range(1, 5)], 'ticks': 8, 'bob': 0}},
            'walk1': ('walk', 8, 3, 0, 22.1), 'run1': ('run', 8, 3, 0, 38.7),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'defendHit'},
            **{p: {'frame': p} for p in SOLO_SOLSTICE},
        },
        'todo': [],
    },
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
            # her cuts (docs/art/sable-pixellab): side cut, rising cut, jump cut, Iaido; the rapier is set on in code
            'sableCutWind': 'cutWind_1', 'sableCrescent': 'cut_1', 'sableRiseWind': 'riseWind_1', 'sableRisingEdge': 'rise_1',
            'sableAirWind': 'airWind_1', 'sableDownArc': 'airCut_1', 'sableIaidoCut': 'drawCut_1',
        },
        # free-hand grip per frame (vendor canvas px, then degrees: 0 forward, 90 up) for picked-up weapons; the rapier stays in
        # the other hand. Found by the white-glove blobs (tools: grip pass in the sprite-check skill), cravat and feather picks
        # corrected by eye; walk/run frames where the back hand is hidden use the cycle mean; where no free hand shows
        # (recoverHigh, holdOverhead, slam, counterStance, dive) the weapon sits at the rapier hand
        'unlit': ('walk2', 'walk3', 'walk4', 'walk5', 'walk6', 'walk7', 'run4', 'run5', 'run6'),  # the grip hand is out of sight: no glow; it is his or her near arm, so a held item stays in front
        'grips': {
            'idle1': [76.0, 118.0, 65], 'idle2': [76.1, 117.5, 65], 'idle3': [76.4, 116.9, 65], 'idle4': [75.5, 118.1, 65], 'walk4': [123.1, 168.2, 65],
            'walk5': [130.6, 163.2, 65], 'run4': [106.5, 168.0, 65], 'run5': [109.7, 170.3, 65], 'run6': [106.5, 163.1, 65], 'jumpRise': [77.1, 114.3, 65],
            'jumpApex': [76.3, 102.2, 65], 'jumpFall': [80.6, 110.7, 65], 'blockRaise': [76.2, 117.3, 65], 'blockHold': [75.9, 117.9, 65], 'hurt': [66.9, 125.2, 65],
            'fallBack': [89.5, 196.6, 65], 'lungeHit': [62.8, 121.3, 120], 'punchWind': [81.8, 129.6, 65], 'slashWide': [67.0, 135.1, 120], 'recoverLow': [79.9, 146.7, 65],
            'walk1': [87.7, 171.9, 65], 'walk2': [94.8, 168.2, 65], 'walk3': [104.3, 169.9, 65], 'walk6': [121.0, 165.1, 65], 'walk7': [100.2, 170.0, 65],
            'walk8': [90.8, 171.9, 65], 'run1': [92.7, 165.6, 65], 'run2': [94.4, 159.7, 65], 'run3': [99.8, 173.4, 65], 'run7': [99.8, 173.4, 65],
            'run8': [94.4, 164.7, 65], 'crouch': [87.0, 134.0, 65], 'ankleCut': [87.0, 134.0, 65], 'dash': [89.0, 125.0, 120], 'throwRelease': [160.0, 132.0, 0],
            'punchHit': [175.0, 133.0, 0], 'dive': [59.0, 188.0, -50], 'recoverHigh': [142.0, 140.0, 65], 'holdOverhead': [105.0, 93.0, 100], 'slam': [143.0, 187.0, -60],
            'counterStance': [103.0, 168.0, 65],
            'sableCutWind': [65.0, 124.0, 65], 'sableCrescent': [73.4, 142.4, 120], 'sableIaidoCut': [86.8, 158.0, 120], 'sableRiseWind': [77.6, 136.1, 65],
            'sableRisingEdge': [64.7, 154.4, 120], 'sableAirWind': [65.0, 112.8, 65], 'sableDownArc': [72.6, 123.9, 120],
        },
        'cycle_ground': True,
        'roll_from': 'tuck_1',  # vendor file of the tucked ball, turned clockwise for rollA..E
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 21.5), 'run': ('run', 8, 2, 0, 38.9),
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            'hurt': {'frame': 'hurt'}, 'fallBack': {'frame': 'fallBack'}, 'lying': {'frame': 'lying'}, 'crouch': {'frame': 'crouch'},
            'lunge': {'frame': 'lungeHit'},
            **{p: {'frame': p} for p in ('punchWind', 'slashWide', 'recoverHigh', 'counterStance', 'holdOverhead', 'slam', 'dash',
                                         'recoverLow', 'throwRelease', 'handsToHead', 'spreadArms', 'punchHit')},
            'dive': {'frame': 'dive'},
            **{p: {'frame': p} for p in ('sableCutWind', 'sableCrescent', 'sableRiseWind', 'sableRisingEdge', 'sableAirWind', 'sableDownArc', 'sableIaidoCut')},
            'sweepKick': {'frame': 'ankleCut'},  # Ankle Cut is a low blade sweep, not a kick
        },
        'todo': [],
    },
    'kael': {
        # skeleton route: poses read from his Gemini frames (missing ones from Sable's and Brakka's, bones refitted to his lengths)
        'frames': {
            'idle1': 'idle_1',
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in (
                'recoverHigh', 'recoverRaise', 'punchWind', 'punchHit', 'lunge', 'windPalm', 'throwRelease', 'uppercutHit', 'slashWide',
                'kneeRise', 'recoverLow', 'kickHit', 'risingSpin', 'sweepKick', 'palmDown', 'dash', 'jumpRise', 'jumpApex', 'jumpFall',
                'dive', 'crouch', 'defend', 'handsToHead', 'barrierRaise', 'holdOverhead', 'spin', 'spreadArms', 'hurt', 'fallBack',
                'lying', 'getup1', 'getup2', 'getup3')},
        },
        # leading hand per frame (vendor canvas px, degrees), from the skeletons that drew the frames; kicks and ground poses hold nothing
        'tucked': ('walk1', 'walk2', 'walk8'),  # the grip hand is behind the body: no glow, a held item is drawn behind too
        'grips': {
            'idle1': [163.9, 122.6, 65], 'recoverHigh': [172.1, 133.7, 65], 'recoverRaise': [163.0, 128.2, 65], 'punchWind': [163.3, 112.6, 70],
            'punchHit': [194.4, 101.5, 0], 'lunge': [196.8, 130.7, 0], 'windPalm': [175.8, 116.3, 0], 'throwRelease': [179.6, 110.5, 10],
            'uppercutHit': [152.4, 80.9, 80], 'slashWide': [193.9, 127.6, 0], 'palmDown': [188.5, 245.4, -60], 'dash': [213.8, 149.3, 20],
            'jumpRise': [172.2, 87.9, 60], 'jumpApex': [200.2, 147.2, 40], 'jumpFall': [180.1, 124.6, 50], 'dive': [174.6, 147.4, 0],
            'crouch': [170.5, 179.3, 45], 'defend': [165.2, 137.5, 75], 'barrierRaise': [93.8, 89.9, 85], 'holdOverhead': [105.8, 69.1, 100],
            'spin': [208.0, 115.9, 20], 'spreadArms': [175.1, 135.5, 20], 'hurt': [83.1, 146.7, 65], 'handsToHead': [148.1, 88.0, 65],
            'walk1': [137.6, 178.1, 60], 'walk2': [146.9, 172.7, 60], 'walk3': [164.9, 165.5, 60], 'walk4': [179.8, 155.8, 60],
            'walk5': [183.3, 149.1, 60], 'walk6': [172.4, 160.9, 60], 'walk7': [151.3, 165.0, 60], 'walk8': [138.7, 177.7, 60],
            'run1': [170.3, 167.5, 35], 'run2': [181.0, 151.8, 35], 'run3': [190.3, 146.2, 35], 'run4': [192.0, 139.1, 35],
            'run5': [192.4, 151.1, 35], 'run6': [182.0, 158.6, 35], 'run7': [153.7, 171.6, 35], 'run8': [150.2, 164.8, 35],
        },
        'roll_from': 'tuck_1',
        'cycle_ground': True,  # one ground line per cycle, so the run's flight frames leave the floor
        'poses': {
            'idle': {'frame': 'idle1'},
            'walk': ('walk', 8, 3, 0, 20.67), 'run': ('run', 8, 2, 0, 37.76),  # gait.py skeletons (owner-approved), bob baked into the frames
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            **{p: {'frame': p} for p in (
                'recoverHigh', 'recoverRaise', 'punchWind', 'punchHit', 'lunge', 'windPalm', 'throwRelease', 'uppercutHit', 'slashWide',
                'kneeRise', 'recoverLow', 'kickHit', 'risingSpin', 'sweepKick', 'palmDown', 'dash', 'dive', 'crouch', 'defend',
                'handsToHead', 'barrierRaise', 'holdOverhead', 'spin', 'spreadArms', 'hurt', 'fallBack', 'lying')},
        },
        'todo': [],
    },
    'pyra': {
        # floats: poses set by angle on the base's own bones (docs/art/pyra-pixellab/pose.py), glides from glide.py (owner-approved)
        'hover': 18,
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 7)},
            **{f'glide{i}': f'glide_{i}' for i in range(1, 9)},
            **{f'fast{i}': f'fast_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in (
                'recoverHigh', 'windPalm', 'cast', 'recoverRaise', 'pushGather', 'pushPalms', 'throwRelease', 'defendRaise',
                'defendHold', 'defendImpact', 'orbHold', 'handsToHead', 'spreadArms', 'groundRaise', 'castUp', 'powerBurst',
                'holdOverhead', 'recoverLow', 'palmDown', 'grabReach', 'hurt', 'crouch', 'kneel', 'powerFlex',
                'lunge', 'dash', 'flameLash', 'flameSweep', 'dive', 'jumpRise', 'jumpApex', 'jumpFall',
                'getup3', 'slashWide', 'punchWind', 'punchHit', 'fallBack', 'getup1', 'getup2', 'lying')},
        },
        'grips': {
            'recoverHigh': [181.0, 121.6, 65], 'windPalm': [192.9, 117.6, 8], 'cast': [175.5, 122.5, 0], 'recoverRaise': [173.1, 116.8, 65], 'pushGather': [140.3, 140.5, -5],
            'pushPalms': [191.7, 115.6, 10], 'throwRelease': [183.4, 132.2, -14], 'defendRaise': [169.4, 112.3, 65], 'defendHold': [167.2, 99.6, 65], 'defendImpact': [151.7, 101.1, 65],
            'orbHold': [167.3, 112.0, 65], 'groundRaise': [166.2, 85.2, 65], 'castUp': [158.4, 78.6, 65], 'powerBurst': [163.9, 89.1, 65], 'holdOverhead': [144.2, 75.3, 65],
            'recoverLow': [182.1, 154.8, 65], 'palmDown': [178.9, 165.6, -58], 'grabReach': [193.6, 145.3, -16], 'hurt': [164.4, 161.1, 65], 'crouch': [176.5, 192.5, 65],
            'kneel': [188.4, 160.0, 65], 'powerFlex': [158.0, 156.0, 65], 'lunge': [193.5, 154.6, -12], 'dash': [202.9, 142.4, 4], 'flameLash': [199.5, 175.8, -24],
            'flameSweep': [193.8, 210.1, -42], 'dive': [210.4, 202.4, -10], 'jumpRise': [101.0, 146.1, 65], 'jumpApex': [179.2, 150.1, 65], 'jumpFall': [176.6, 101.8, 65],
            'slashWide': [93.1, 126.6, -60], 'punchWind': [175.4, 126.3, 65], 'punchHit': [184.9, 124.9, -4], 'idle1': [153.0, 144.0, 65], 'idle2': [153.0, 143.0, 65],
            'idle3': [153.0, 141.0, 65], 'idle4': [153.0, 141.0, 65], 'idle5': [153.0, 142.0, 65], 'idle6': [153.0, 143.0, 65], 'glide1': [166.0, 139.0, 65],
            'fast1': [115.0, 170.0, 160], 'glide2': [166.0, 138.0, 65], 'fast2': [115.0, 170.0, 160], 'glide3': [166.0, 137.0, 65], 'fast3': [115.0, 169.0, 160],
            'glide4': [166.0, 135.0, 65], 'fast4': [115.0, 168.0, 160], 'glide5': [166.0, 135.0, 65], 'fast5': [115.0, 168.0, 160], 'glide6': [166.0, 135.0, 65],
            'fast6': [115.0, 168.0, 160], 'glide7': [166.0, 137.0, 65], 'fast7': [115.0, 169.0, 160], 'glide8': [166.0, 138.0, 65], 'fast8': [115.0, 170.0, 160],
        },
        # hands the game sets alight: vendor canvas px and the way the flame blows (degrees: 0 forward, 90 up); the grip hand first
        'fire': {
            'glide1': [[167, 136, 90]], 'fast1': [[104, 173, 194], [133, 207, 222]], 'glide2': [[167, 135, 90]], 'fast2': [[104, 173, 194], [133, 207, 222]],
            'glide3': [[167, 134, 90]], 'fast3': [[104, 172, 194], [133, 206, 222]], 'glide4': [[167, 132, 90]], 'fast4': [[104, 171, 194], [133, 205, 222]],
            'glide5': [[167, 132, 90]], 'fast5': [[104, 171, 194], [133, 205, 222]], 'glide6': [[167, 132, 90]], 'fast6': [[104, 171, 194], [133, 205, 222]],
            'glide7': [[167, 134, 90]], 'fast7': [[104, 172, 194], [133, 206, 222]], 'glide8': [[167, 135, 90]], 'fast8': [[104, 173, 194], [133, 207, 222]],
        },
        # effect sprites drawn over a pose, 168 px art laid on the vendor canvas at this corner
        'fx': {'at': [99, 48], 'frames': {
            **{f'shieldUp{i}': f'shieldUp_{i}' for i in (1, 2)}, **{f'shieldHold{i}': f'shieldHold_{i}' for i in range(1, 5)},
            **{f'shieldHit{i}': f'shieldHit_{i}' for i in (1, 2, 3)},
        }},
        # her hand fire: upright flames, anchored at the bottom centre (docs/art/pyra-pixellab/flame.py)
        'flames': {'flame': [f'flame_{i}' for i in range(1, 5)], 'jet': [f'jet_{i}' for i in range(1, 5)]},
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': [f'idle{i}' for i in range(1, 7)], 'ticks': 6, 'bob': 0}},
            # glides are timed: nothing touches the floor, so there is no stride to match
            **{p: {'frame': 'glide1', 'cycle': {'frames': [f'glide{i}' for i in range(1, 9)], 'ticks': 4, 'bob': 0}} for p in ('walk1', 'walk2')},
            **{p: {'frame': 'fast1', 'cycle': {'frames': [f'fast{i}' for i in range(1, 9)], 'ticks': 3, 'bob': 0}} for p in ('run1', 'run2')},
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend': {'frame': 'defendRaise', 'cycle': {'frames': ['defendRaise', 'defendHold'], 'ticks': 3, 'bob': 0, 'once': True},
                       'over': {'intro': ['shieldUp1', 'shieldUp2'], 'frames': [f'shieldHold{i}' for i in range(1, 5)], 'ticks': 3}},
            'defend:hit': {'frame': 'defendImpact', 'over': {'intro': ['shieldHit1', 'shieldHit2', 'shieldHit3'], 'frames': ['shieldHold1'], 'ticks': 1}},
            **{p: {'frame': p} for p in (
                'recoverHigh', 'windPalm', 'cast', 'recoverRaise', 'pushGather', 'pushPalms', 'throwRelease', 'orbHold',
                'handsToHead', 'spreadArms', 'groundRaise', 'castUp', 'powerBurst', 'holdOverhead', 'recoverLow', 'palmDown',
                'grabReach', 'hurt', 'crouch', 'kneel', 'powerFlex', 'lunge', 'dash', 'flameLash',
                'flameSweep', 'dive', 'slashWide', 'punchWind', 'punchHit', 'fallBack', 'lying')},
        },
        'todo': [],
    },
    'tide': {
        # skeleton route: poses read from her Gemini frames (missing ones from Kael's), wallRaise and palmPull posed by angle (tools/pixellab/moves.py solver)
        'frames': {
            'idle1': 'idle_1',
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in (
                'recoverHigh', 'throwRelease', 'palmPull', 'pushGather', 'pushPalms', 'wallRaise', 'groundRaise', 'castUp',
                'recoverRaise', 'waveSweep', 'recoverLow', 'grabReach', 'ribbonPush', 'dash', 'lunge', 'kneel',
                'sweepKick', 'tideKick', 'punchWind', 'defend', 'punchHit', 'slashWide', 'spreadArms', 'handsToHead',
                'holdOverhead', 'hurt', 'jumpRise', 'jumpApex', 'jumpFall', 'dive', 'fallBack', 'lying',
                'getup1', 'getup2', 'getup3', 'crouch')},
        },
        # leading hand per frame (vendor canvas px, degrees), from the skeletons that drew the frames; kicks and ground poses hold nothing
        'tucked': ('walk1', 'walk2', 'walk8', 'run7', 'run8'),  # the grip hand is behind the body: no glow, a held item is drawn behind too
        'grips': {
            'idle1': [155.6, 175.0, 65], 'recoverHigh': [189.1, 129.1, 65], 'throwRelease': [197.2, 128.2, 11], 'palmPull': [158.6, 150.5, 10], 'pushGather': [180.2, 144.3, 7],
            'pushPalms': [177.9, 148.6, 9], 'wallRaise': [169.8, 95.0, 80], 'groundRaise': [187.1, 103.5, 80], 'castUp': [179.4, 98.5, 80], 'recoverRaise': [176.3, 123.4, 80],
            'waveSweep': [172.2, 184.9, -43], 'recoverLow': [164.2, 166.3, 65], 'grabReach': [188.6, 181.4, -22], 'ribbonPush': [196.7, 140.3, 12], 'dash': [201.6, 169.6, 65],
            'lunge': [180.2, 206.7, -39], 'kneel': [181.5, 202.5, -19], 'sweepKick': [181.6, 208.1, -25], 'punchWind': [176.4, 114.7, 80], 'defend': [169.5, 124.0, 80],
            'punchHit': [188.6, 119.2, -2], 'slashWide': [191.6, 142.2, 7], 'holdOverhead': [149.7, 37.9, 80], 'hurt': [163.5, 154.7, 65], 'jumpRise': [98.5, 168.9, 65],
            'jumpApex': [174.3, 160.4, 65], 'jumpFall': [169.4, 155.0, 65], 'dive': [173.4, 156.4, 17], 'crouch': [170.1, 231.8, 65], 'walk1': [133.8, 189.8, 60],
            'walk2': [140.9, 183.7, 60], 'walk3': [149.2, 182.7, 60], 'walk4': [167.2, 178.6, 60], 'walk5': [173.1, 174.8, 60], 'walk6': [164.2, 175.9, 60],
            'walk7': [145.0, 183.5, 60], 'walk8': [136.2, 188.7, 60], 'run1': [166.5, 184.7, 35], 'run2': [181.4, 165.8, 35], 'run3': [187.8, 164.4, 35],
            'run4': [189.0, 157.3, 35], 'run5': [187.0, 167.7, 35], 'run6': [174.8, 171.7, 35], 'run7': [151.3, 190.3, 35], 'run8': [147.5, 183.7, 35],
        },
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {
            'idle': {'frame': 'idle1'},
            'walk': ('walk', 8, 3, 0, 20.93), 'run': ('run', 8, 2, 0, 36.81),  # gait.py skeletons (owner-approved), bob baked into the frames
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'getUp:rise': {'frame': 'getup1', 'cycle': {'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}},
            **{p: {'frame': p} for p in (
                'recoverHigh', 'throwRelease', 'palmPull', 'pushGather', 'pushPalms', 'wallRaise', 'groundRaise', 'castUp',
                'recoverRaise', 'waveSweep', 'recoverLow', 'grabReach', 'ribbonPush', 'dash', 'lunge', 'kneel',
                'sweepKick', 'tideKick', 'punchWind', 'defend', 'punchHit', 'slashWide', 'spreadArms', 'handsToHead',
                'holdOverhead', 'hurt', 'dive', 'fallBack', 'lying', 'crouch')},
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
        'unlit': ('run1', 'run4'),  # the grip hand is out of sight: no glow; it is his or her near arm, so a held item stays in front
        'grips': {
            'idle1': [170.9, 152.0, 65], 'idle2': [168.3, 149.1, 65], 'idle3': [165.6, 149.6, 65], 'idle4': [168.4, 148.3, 65], 'walk1': [178.0, 142.3, 65],
            'walk2': [177.3, 149.4, 65], 'walk3': [169.2, 160.6, 65], 'walk4': [161.2, 168.8, 65], 'walk5': [156.9, 163.1, 65], 'walk6': [160.7, 145.4, 65],
            'walk7': [160.3, 149.6, 65], 'walk8': [150.5, 164.2, 65], 'run1': [130.0, 159.3, 65], 'run2': [116.3, 167.8, 65], 'run3': [117.9, 177.8, 65],
            'run4': [130.0, 179.3, 65], 'run5': [108.4, 175.2, 65], 'run6': [119.5, 175.0, 65], 'run7': [115.7, 170.9, 65], 'run8': [112.5, 170.3, 65],
            'jumpRise': [160.5, 142.0, 65], 'jumpApex': [165.9, 147.0, 65], 'jumpFall': [166.0, 154.6, 65], 'blockRaise': [155.3, 128.8, 95], 'blockHold': [151.6, 138.4, 110],
            'hurt': [167.6, 172.1, 65], 'fallBack': [108.2, 134.8, 80], 'lying': [137.0, 228.1, 0], 'crouch': [168.2, 165.9, 65], 'lungeHit': [206.7, 145.2, 4],
            'punchWind': [132.8, 115.3, 100], 'punchHit': [205.4, 148.9, 12], 'slashWide': [191.0, 166.0, 0], 'risingSpin': [115.0, 104.4, 74], 'recoverRaise': [167.2, 116.4, 75],
            'recoverHigh': [167.9, 106.7, 80], 'recoverLow': [195.7, 220.8, -30], 'dash': [115.9, 186.6, -30], 'dive': [214.1, 155.7, 16], 'uppercutHit': [171.7, 111.0, 58],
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
                'brakkaSeismicUpper', 'brakkaStoneBrace', 'brakkaBearGrab', 'spreadArms')},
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
            'headLunge': [168.4, 187.9, -30], 'stompDown': [176.0, 190.9, -30], 'recoverLow': [166.3, 145.3, 37], 'slashWide': [196.6, 148.4, -8], 'dive': [190.1, 148.5, 15],
            'handsToHead': [147.0, 118.4, 65], 'blockRaise': [151.2, 124.0, 36], 'blockImpact': [151.1, 127.8, 31], 'brakkaShoveWind': [181.5, 181.1, -17], 'brakkaPalmShove': [197.1, 145.3, 3],
            'brakkaHammerHook': [183.5, 181.0, -14], 'brakkaDoubleHammer': [130.8, 85.1, 146], 'brakkaEarthSlam': [173.0, 232.5, -30], 'brakkaRamCharge': [186.6, 212.7, -30], 'brakkaBodyDrop': [223.9, 110.4, 17],
            'brakkaQuakeRaise': [157.5, 90.2, 110], 'brakkaBoulderHeft': [168.5, 196.6, -30], 'brakkaBoulderHurl': [187.4, 134.1, 28], 'brakkaSeismicUpper': [157.8, 84.0, 117], 'brakkaStoneBrace': [149.9, 150.8, 119],
            'brakkaBearGrab': [187.4, 156.4, -1], 'spreadArms': [186.5, 98.4, 28],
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
                'brakkaSeismicUpper', 'brakkaStoneBrace', 'brakkaBearGrab', 'spreadArms')},
        },
        'todo': [],
    },
    'echo': {
        # skeleton route: pose skeletons in tools/pixellab/moves.py, reactions read from Kael's and Tide's frames, cycles from gait.py
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jumpRise_1', 'jumpApex': 'jumpApex_1', 'jumpFall': 'jumpFall_1', 'blockHold': 'defend_1', 'blockImpact': 'defendHit_1',
            **{n: f'{n}_1' for n in ECHO_MOVES},
        },
        # grip per frame for picked-up weapons (vendor canvas px, then degrees: 0 forward, 90 up): the forward fist of the skeleton
        # each frame was drawn from (wrist + 5 px along the forearm); strikes point along the forearm, carry frames 65
        'tucked': ('walk1', 'walk2', 'walk8', 'handsToHead'),  # the grip hand is behind the body: no glow, a held item is drawn behind too
        'grips': {
            'idle1': [168.2, 171.7, 65], 'idle2': [169.2, 177.7, 65], 'idle3': [170.6, 176.3, 65], 'idle4': [168.2, 178.0, 65], 'walk1': [125.6, 180.5, 65],
            'walk2': [131.3, 178.6, 65], 'walk3': [149.6, 177.2, 65], 'walk4': [166.7, 170.8, 65], 'walk5': [171.6, 163.3, 65], 'walk6': [159.3, 173.0, 65],
            'walk7': [134.4, 178.3, 65], 'walk8': [124.7, 178.7, 65], 'run1': [165.4, 184.1, 65], 'run2': [179.6, 168.4, 65], 'run3': [190.6, 155.4, 65],
            'run4': [190.7, 152.7, 65], 'run5': [189.6, 166.0, 65], 'run6': [181.2, 168.1, 65], 'run7': [156.0, 179.3, 65], 'run8': [146.7, 176.6, 65],
            'jumpRise': [189.1, 112.1, 65], 'jumpApex': [195.9, 146.5, 65], 'jumpFall': [172.0, 139.0, 65], 'blockHold': [171.6, 121.7, 65], 'blockImpact': [144.6, 134.9, 65],
            'glitchTwitch': [153.7, 90.9, 106], 'punchWind': [170.7, 158.1, 65], 'punchHit': [207.7, 136.5, 3], 'recoverHigh': [185.2, 145.8, 65], 'uppercutHit': [178.4, 116.3, 82],
            'lunge': [220.5, 142.2, 8], 'dash': [211.9, 175.9, 65], 'spreadArms': [193.4, 131.4, 12], 'handsToHead': [146.8, 123.2, 65], 'castUp': [147.7, 77.3, 86],
            'pushGather': [161.1, 160.6, 65], 'pushPalms': [214.4, 148.1, 2], 'slam': [191.7, 233.5, -30], 'echoStaticSweep': [166.6, 187.8, 20], 'kickHit': [143.4, 105.3, 65],
            'dive': [225.6, 155.2, 12], 'crouch': [168.1, 178.3, 65], 'hurt': [81.9, 148.5, 65], 'fallBack': [141.7, 99.4, 38], 'lying': [137.3, 238.8, 3],
            'holdOverhead': [137.4, 74.7, 95], 'throwRelease': [180.0, 122.7, -1], 'slashWide': [152.8, 84.4, 89], 'echoStutterHook': [193.7, 172.8, 0], 'echoMute': [187.8, 100.8, 42],
            'echoPlayback': [188.3, 128.0, 8], 'echoCloneSplit': [164.3, 100.1, 38], 'echoRewindStep': [162.3, 147.2, 8],
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle4', 'idle3'], 'ticks': 7, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 18.2), 'run': ('run', 8, 3, 0, 32.0),  # owner-approved gait.py skeletons, bob baked into the frames
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockHold'}, 'defend:hit': {'frame': 'blockImpact'},
            **{n: {'frame': n} for n in ECHO_MOVES},
        },
        'todo': [],
    },
    # Morrow: hybrid route (docs/art/PIXELLAB-PLAYBOOK.md). Skeleton clips with the staff as rig joints
    # (tools/pixellab/prop_clip.py), best of 3 seeds per frame; per-pose generate-image-v2 for the vault, spike,
    # rune trip, ward and the roll tuck; idle loop from animate-with-text-v3.
    'morrow': {
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 7)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            'jumpRise': 'jumpRise_1', 'jumpApex': 'jumpApex_1', 'jumpFall': 'jumpFall_1',
            'blockRaise': 'defend_1', 'blockHold': 'defendHold_1',
            **{n: f'{n}_1' for n in ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow',
                                     'recoverRaise', 'dash', 'holdOverhead', 'throwRelease', 'cast', 'orbToss', 'lunge',
                                     'slashWide', 'uppercutHit', 'sweepKick', 'palmDown', 'pushPalms', 'orbHold', 'castUp',
                                     'spreadArms', 'staffVault', 'staffSpike', 'ward')},
        },
        # grip per frame for picked-up weapons (vendor canvas px, then degrees: 0 forward, 90 up). The staff stays in the front hand, so a
        # pickup trails low from the free hand (200); where both hands are on the staff (strikes, guard) it lies along the staff at the front
        # hand. walk1, walk2 (free hand hidden) use the cycle mean. Found by the skin blob nearest an eyeballed point
        'unlit': ('walk1', 'walk2', 'jumpFall'),  # the grip hand is out of sight: no glow; it is his or her near arm, so a held item stays in front
        'grips': {
            'idle1': [102.9, 183.4, 200], 'idle2': [106.3, 184.8, 200], 'idle3': [110.1, 185.2, 200], 'idle4': [112.4, 182.5, 200], 'walk3': [111.7, 182.4, 200],
            'walk4': [98.0, 186.0, 200], 'walk5': [103.3, 187.0, 200], 'walk6': [111.1, 182.6, 200], 'run1': [133.0, 173.5, 200], 'run2': [130.4, 179.1, 200],
            'run3': [116.4, 178.1, 200], 'run4': [106.5, 181.0, 200], 'run5': [102.8, 187.6, 200], 'run6': [114.9, 182.3, 200], 'run7': [123.4, 177.5, 200],
            'run8': [131.7, 173.3, 200], 'jumpRise': [91.7, 117.5, 110], 'jumpApex': [68.4, 142.0, 160], 'blockRaise': [170.9, 159.1, 65], 'blockHold': [175.4, 152.0, 65],
            'hurt': [87.7, 176.2, 200], 'fallBack': [42.6, 195.1, 200], 'crouch': [122.8, 179.3, 170], 'punchWind': [124.4, 153.8, 165], 'recoverHigh': [122.5, 173.4, 200],
            'recoverLow': [97.9, 183.3, 200], 'recoverRaise': [103.0, 182.0, 200], 'dash': [83.8, 105.3, 150], 'holdOverhead': [103.7, 73.1, 110], 'throwRelease': [159.1, 163.5, 0],
            'cast': [100.7, 181.9, 200], 'orbToss': [79.0, 169.0, 200], 'lunge': [178.0, 168.7, 6], 'uppercutHit': [130.4, 89.6, 60], 'sweepKick': [141.2, 220.3, 0],
            'palmDown': [154.3, 171.7, -50], 'pushPalms': [171.7, 144.1, 2], 'orbHold': [155.8, 144.8, 65], 'castUp': [158.0, 97.4, 80], 'spreadArms': [57.3, 125.3, 150],
            'staffVault': [153.5, 126.1, 60], 'staffSpike': [160.2, 191.7, -45], 'ward': [165.3, 150.4, 3], 'walk1': [110.0, 184.5, 200], 'walk2': [110.0, 184.5, 200],
            'jumpFall': [98, 150, 170], 'slashWide': [148, 141, -6],
        },
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 6, 4, 1.0), 'run': ('run', 8, 2, 0.5, 19.0),  # old-man shuffle: planted foot ~19 canvas px a frame (the staff tip overstates the spread); floored to 1.5 x runX
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'blockRaise', 'cycle': {'frames': ['blockRaise', 'blockHold'], 'ticks': 3, 'bob': 0, 'once': True}},
            'defend:hit': {'frame': 'blockHold'},
            **{p: {'frame': p} for p in ('hurt', 'fallBack', 'lying', 'crouch', 'punchWind', 'recoverHigh', 'recoverLow',
                                         'recoverRaise', 'dash', 'holdOverhead', 'throwRelease', 'cast', 'orbToss',
                                         'lunge', 'slashWide', 'spreadArms')},  # also the item:* weapon moves
            # signature poses (docs/specs/signature-poses.md, wired by tools/wire_signature.py)
            'morrowStaffPoke': {'frame': 'lunge'}, 'morrowStaffSweep': {'frame': 'slashWide'},
            'morrowStaffPlant': {'frame': 'cast'}, 'morrowRangePop': {'frame': 'orbToss'},
            'morrowStaffVault': {'frame': 'staffVault'}, 'morrowStaffSpike': {'frame': 'staffSpike'},
            'morrowStaffLift': {'frame': 'uppercutHit'}, 'morrowStaffTrip': {'frame': 'sweepKick'},
            'morrowOrbGather': {'frame': 'orbHold'}, 'morrowStarCall': {'frame': 'castUp'},
            'morrowGlyphDraw': {'frame': 'palmDown'}, 'morrowWard': {'frame': 'ward'},
            'morrowNova': {'frame': 'spreadArms'}, 'morrowForcePush': {'frame': 'pushPalms'},
            # item poses he has no art for: throw and boomerang hit, spear dive, drink
            'punchHit': {'frame': 'lunge'}, 'dive': {'frame': 'staffSpike'}, 'handsToHead': {'frame': 'orbHold'},
            'pushGather': {'frame': 'punchWind'},  # force wave wind-up: borrows the staff draw-back
        },
        'todo': ['pushGather', 'punchHit', 'dive', 'handsToHead'],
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
            'idle1': [89.2, 193.0, 65], 'idle2': [89.2, 193.0, 65], 'idle3': [89.2, 193.0, 65], 'idle4': [89.2, 193.0, 65], 'walk1': [133.4, 191.5, 65],
            'walk2': [131.4, 188.2, 65], 'walk3': [110.7, 195.2, 65], 'walk4': [89.3, 196.8, 65], 'walk5': [83.2, 196.2, 65], 'walk6': [95.9, 191.0, 65],
            'walk7': [105.7, 191.2, 65], 'walk8': [120.7, 191.1, 65], 'run1': [140.0, 188.6, 65], 'run2': [141.7, 179.5, 65], 'run3': [111.8, 190.4, 65],
            'run4': [93.9, 197.6, 65], 'run5': [87.3, 190.2, 65], 'run6': [101.0, 181.9, 65], 'run7': [112.8, 189.4, 65], 'run8': [129.7, 193.2, 65],
            'rookWrenchTap': [199.3, 140.9, 15], 'rookRatchetA': [66.9, 191.7, 65], 'rookGearWindup': [87.1, 203.8, 65], 'rookGearSlam': [75.7, 205.9, 65], 'rookBoltJab': [93.4, 191.0, 65],
            'rookWrenchSwing': [197.1, 143.6, 10], 'rookGearTrip': [59.7, 207.2, 65], 'rookSteamRam': [214.9, 175.5, 40], 'rookTurretBuild': [96.7, 207.7, 65], 'rookOverclock': [50.0, 184.8, 65],
            'defend': [99.4, 206.5, 65], 'hurt': [103.5, 189.3, 65], 'crouch': [96.8, 211.0, 65], 'rookRecall': [100.9, 88.8, 65], 'rookRatchetB': [91.2, 203.7, 65],
            'rookEmpCharge': [86.6, 199.1, 65], 'punchWind': [161.5, 87.4, 95], 'recoverHigh': [201.8, 102.6, 40], 'recoverLow': [75.6, 204.4, 65], 'dash': [75.4, 184.6, 65],
            'pushGather': [95.6, 193.3, 65], 'holdOverhead': [164.4, 69.6, 80], 'handsToHead': [125.0, 124.0, 65], 'spreadArms': [207.2, 119.9, 15], 'rookWrenchHurl': [66.0, 191.6, 65],
            'jumpRise': [93.8, 179.5, 65], 'jumpApex': [89.7, 190.0, 65], 'jumpFall': [52.3, 169.0, 65], 'rookPistonDrop': [97.7, 178.0, 65], 'dive': [195.7, 182.6, 5],
            'fallBack': [95.4, 225.9, 65], 'lying': [163.1, 239.0, 65], 'defendHold': [83.6, 214.0, 65], 'throwRelease': [201.0, 133.0, 0], 'rookVentBlast': [53.0, 190.0, 65],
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
    'wren': {
        # skeleton route with the bow tips as two rig joints; string and arrow drawn in code (tools/pixellab/bowstring.py);
        # specs, picks and evidence in docs/art/sprite-tool-test/pixellab/wren/
        'frames': {
            **{f'idle{i}': f'idle_{i}' for i in range(1, 5)},
            **{f'walk{i}': f'walk_{i}' for i in range(1, 9)},
            **{f'run{i}': f'run_{i}' for i in range(1, 9)},
            **{n: f'{n}_1' for n in ('defend', 'defendHit', 'jumpRise', 'jumpApex', 'jumpFall') + SHARED_WREN + SIG_WREN},
        },
        # canvas px the body was drawn left (-) or right (+) of its place so the bow fits; the anchor moves with it
        'shift': {
            **{f'{c}{i}': -14 for c in ('walk', 'run') for i in range(1, 9)},
            'bowDraw': -6, 'bowRelease': -6, 'bowFullDraw': -6, 'bowAimHigh': -6, 'bowSkyward': -6, 'wrenSnapDraw': -4, 'wrenSnapRelease':
            -4, 'wrenVolleyDraw': -4, 'wrenVolleyRelease': -4, 'wrenRetreatDraw': -4, 'wrenRetreatRelease': -6, 'wrenPointBlankDraw': -14,
            'wrenPointBlankRelease': -14, 'wrenBowHook': -26, 'wrenBowUpper': -10, 'wrenSlideShot': -14, 'wrenFluteRaise': -2,
            'wrenFluteSong': -4, 'recoverHigh': -6, 'recoverLow': -14, 'defend': -10, 'defendHit': -16, 'hurt': -20, 'fallBack': 16,
            'lying': 22, 'crouch': -6, 'dash': -10, 'jumpRise': -6, 'jumpApex': -6, 'jumpFall': -6, 'punchWind': -6, 'throwRelease': -14,
            'slashWide': -14, 'lunge': -22, 'spreadArms': -6, 'handsToHead': -4,
        },
        # picked-up weapons sit in the near (string) hand; the bow stays in the far one; at rest the blade leans back over the shoulder, clear of the face
        'grips': {
            'idle1': [92.1, 180.7, 125], 'idle2': [91.5, 181.4, 125], 'idle3': [90.8, 184.7, 125], 'idle4': [91.7, 181.6, 125], 'bowDraw':
            [102.6, 143.2, 125], 'bowRelease': [57.3, 130.3, 125], 'bowFullDraw': [103.1, 140.0, 125], 'bowAimHigh': [54.0, 173.8, 125],
            'bowSkyward': [77.0, 159.7, 125], 'wrenSnapDraw': [97.7, 167.9, 125], 'wrenSnapRelease': [62.8, 119.7, 125], 'wrenVolleyDraw':
            [99.1, 143.1, 125], 'wrenVolleyRelease': [36.3, 165.0, 125], 'wrenRetreatDraw': [91.8, 122.2, 125], 'wrenRetreatRelease': [39.3,
            115.1, 125], 'wrenPointBlankDraw': [104.2, 152.7, 125], 'wrenPointBlankRelease': [65.7, 169.4, 125], 'wrenBowHook': [64.0, 209.3,
            65], 'wrenBowUpper': [69.0, 186.1, 125], 'wrenSlideShot': [30.6, 218.4, 125], 'wrenFluteRaise': [137.0, 143.7, 125],
            'wrenFluteSong': [114.3, 135.3, 125], 'recoverHigh': [64.4, 172.7, 125], 'recoverLow': [74.6, 204.8, 125], 'defend': [70.9, 199.5,
            65], 'defendHit': [53.7, 201.1, 125], 'hurt': [136.7, 181.3, 125], 'fallBack': [93.3, 204.0, 125], 'lying': [120.0, 228.2, 125],
            'crouch': [103.1, 214.0, 125], 'dash': [66.0, 153.7, 125], 'jumpRise': [89.9, 174.7, 125], 'jumpApex': [83.2, 180.6, 125],
            'jumpFall': [52.2, 159.7, 125], 'punchWind': [54.5, 131.2, 115], 'throwRelease': [145.7, 167.6, 0], 'slashWide': [146.2, 150.6,
            10], 'lunge': [148.9, 175.2, 5], 'dive': [175.0, 145.4, 0], 'spreadArms': [41.3, 165.7, 120], 'handsToHead': [116.7, 132.7, 125],
            'holdOverhead': [90.7, 103.1, 80], 'walk1': [99.1, 184.9, 125], 'walk2': [94.2, 180.5, 125], 'walk3': [82.0, 181.1, 125], 'walk4':
            [74.9, 183.9, 125], 'walk5': [71.9, 185.5, 125], 'walk6': [77.2, 180.8, 125], 'walk7': [84.6, 181.2, 125], 'walk8': [95.1, 183.8,
            65], 'run1': [105.4, 181.8, 125], 'run2': [101.5, 169.6, 125], 'run3': [69.9, 183.6, 125], 'run4': [70.6, 174.2, 125], 'run5': [82.6,
            184.6, 125], 'run6': [96.4, 170.7, 125], 'run7': [107.0, 178.4, 125], 'run8': [109.2, 171.0, 125],
        },
        'steady': ('walk1', 'run1'),  # not the idle: the upright bow tip is above the head and would drag the planted feet
        'roll_from': 'tuck_1',
        'poses': {
            'idle': {'frame': 'idle1', 'cycle': {'frames': ['idle1', 'idle2', 'idle3', 'idle4'], 'ticks': 8, 'bob': 0}},
            'walk': ('walk', 8, 3, 0, 18.0), 'run': ('run', 8, 2, 0, 35.3),  # owner-approved light gait, bow low, then level; bob baked in
            'jump': {'frame': 'jumpApex'}, 'jump:rise': {'frame': 'jumpRise'}, 'jump:fall': {'frame': 'jumpFall'},
            'defend': {'frame': 'defend'}, 'defend:hit': {'frame': 'defendHit'},
            **{p: {'frame': p} for p in SHARED_WREN + SIG_WREN},
            'punchHit': {'frame': 'throwRelease'},  # item jab: the same punch shape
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


HOT = [(0, (30, 8, 14)), (40, (120, 24, 16)), (75, (214, 62, 16)), (110, (250, 120, 24)), (145, (255, 178, 52)), (185, (255, 226, 120)), (235, (255, 252, 214))]
FROST = [(0, (12, 14, 34)), (40, (26, 46, 92)), (75, (54, 112, 178)), (110, (96, 172, 222)), (145, (150, 214, 242)), (185, (208, 240, 252)), (225, (244, 253, 255))]


def melt(im: Image.Image) -> Image.Image:
    """Solstice's Meltdown look: by brightness, orange overheats to yellow-white and blue frosts over; the mask stays."""
    a = np.array(im.convert('RGBA'))
    c = a[..., :3].astype(int)
    r, b = c[..., 0], c[..., 2]
    on, l = a[..., 3] > 0, c @ np.array([.3, .59, .11])
    for sel, q in ((on & (r > b + 12), HOT), (on & (b >= r - 2) & (l > 26) & (l < 214), FROST)):
        for k in range(3):
            a[..., k] = np.where(sel, np.interp(l, [t for t, _ in q], [v[k] for _, v in q]), a[..., k])
    return Image.fromarray(a)


def shrink(im: Image.Image) -> Image.Image:
    """Palette copy: index 255 is transparent (PixelLab alpha is on or off after the clean-up, so nothing is lost at the edges)."""
    a = np.array(im.convert('RGBA'))
    on = a[..., 3] >= 128
    a[~on] = a[on][0]  # do not spend palette entries on hidden colours
    q = Image.fromarray(a[..., :3]).quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    i = np.array(q)
    i[~on] = 255
    out = Image.fromarray(i, 'P')
    out.putpalette((q.getpalette() + [0] * 768)[:768])
    return out


def feet_x(a: np.ndarray, sole: int = GROUND) -> float:
    m = a[sole - 8:sole, :, 3] > 128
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
    if 'hands' in cfg:  # grips and lit hands measured from the skeletons, kept beside the art
        cfg = {**cfg, **json.loads((src / cfg['hands']).read_text())}
    if cfg.get('flank'):  # every frame has a twin drawn from the fighter's other side, shown when facing left
        cfg = {**cfg, 'frames': {**cfg['frames'], **{f'{n}_flank': f'flank_{f}' for n, f in cfg['frames'].items()}}}
    idle = load(cfg['frames']['idle1'])
    hover = cfg.get('hover', 0)
    h = cfg.get('body') or body_height(idle) - hover
    scale = GAME_HEIGHT / h
    ax = feet_x(idle, GROUND - hover)
    frames: dict[str, dict] = {}

    p2 = cfg['phase2'] if isinstance(cfg.get('phase2'), str) else None  # the second look has art of its own, on the same canvas

    def save(name: str, img: Image.Image, anchor_canvas: tuple[float, float], second: Image.Image | None = None) -> None:
        x0, y0, x1, y1 = img.getbbox()
        if second:  # one crop for both looks, so they share anchor and grip
            b = second.getbbox()
            x0, y0, x1, y1 = min(x0, b[0]), min(y0, b[1]), max(x1, b[2]), max(y1, b[3])
        x0, y0 = max(0, x0 - PAD), max(0, y0 - PAD)
        x1, y1 = min(img.width, x1 + PAD), min(img.height, y1 + PAD)
        if hover:  # pad down to the ground line: an anchor has to sit inside its image
            y1 = max(y1, round(anchor_canvas[1]))
        crop = img.crop((x0, y0, x1, y1))
        crop.save(fdir / f'{name}.png')
        if second:
            second.crop((x0, y0, x1, y1)).save(fdir / f'{name}_phase2.png')
        frames[name] = {'image': name, 'size': [crop.width, crop.height],
                        'anchor': [round(min(max(anchor_canvas[0] - x0, 0), crop.width), 1), round(min(max(anchor_canvas[1] - y0, 0), crop.height), 1)],
                        'air': False}
        if name in cfg.get('grips', {}):
            gx, gy, deg = cfg['grips'][name]
            frames[name]['grip'] = [round(gx - x0, 1), round(gy - y0, 1), deg]
            if name in cfg.get('tucked', ()):
                frames[name]['tucked'] = True
            if cfg.get('unlit') == 'all' or name in cfg.get('unlit', ()):
                frames[name]['unlit'] = True
        if name in cfg.get('heads', {}):
            hx, hy = cfg['heads'][name]
            frames[name]['head'] = [round(hx - x0, 1), round(hy - y0, 1)]
        if name in cfg.get('fire', {}):
            frames[name]['fire'] = [[round(fx - x0, 1), round(fy - y0, 1), *rest] for fx, fy, *rest in cfg['fire'][name]]

    bottoms = {name: Image.open(src / f'{file}.png').convert('RGBA').getbbox()[3] for name, file in cfg['frames'].items()}
    for name, file in cfg['frames'].items():
        img = Image.open(src / f'{file}.png').convert('RGBA')
        bottom = bottoms[name]
        if cfg.get('cycle_ground') and name.removesuffix('_flank')[:-1] in ('walk', 'run'):
            bottom = max(b for n, b in bottoms.items() if n[:-1] == name.removesuffix('_flank')[:-1])
        # every frame stands on the canvas anchor; a frame drawn off the ground (jump, fall) hangs from its own lowest point
        save(name, img, (ax + cfg.get('shift', {}).get(name, 0), GROUND if hover else min(bottom, GROUND)),
             Image.open(src / f'{p2}{file}.png').convert('RGBA') if p2 else None)
    # effect sprites laid over a pose (a shield): same canvas, so the anchor may fall outside the crop
    fx: dict[str, dict] = {}
    for name, file in cfg.get('fx', {}).get('frames', {}).items():
        img = Image.open(src / f'{file}.png').convert('RGBA')
        x0, y0, x1, y1 = img.getbbox()
        crop = img.crop((x0, y0, x1, y1))
        crop.save(fdir / f'{name}.png')
        ox, oy = cfg['fx']['at']
        fx[name] = {'image': name, 'size': [crop.width, crop.height], 'anchor': [round(ax - ox - x0, 1), round(GROUND - oy - y0, 1)]}
    for kind, files in cfg.get('flames', {}).items():
        for i, file in enumerate(files, 1):
            img = Image.open(src / f'{file}.png').convert('RGBA')
            img.save(fdir / f'{kind}{i}.png')
            fx[f'{kind}{i}'] = {'image': f'{kind}{i}', 'size': [img.width, img.height], 'anchor': [img.width / 2, img.height - 2]}
    # get-up roll: the tuck frame turned clockwise in 72 degree steps, resting on its lowest point
    for pre, post in (('', ''), ('flank_', '_flank')) if cfg.get('flank') else (('', ''),):
        base = Image.open(src / f"{pre}{cfg['roll_from']}.png").convert('RGBA')
        box = base.getbbox()
        base = base.crop(box)
        second = Image.open(src / f"{p2}{cfg['roll_from']}.png").convert('RGBA').crop(box) if p2 else None
        for i in range(1, 6):
            r = base.rotate(-72 * i, resample=Image.NEAREST, expand=True)
            bb = r.getbbox()
            save(f'tuck{i}{post}', r, ((bb[0] + bb[2]) / 2, bb[3] + hover),
                 second.rotate(-72 * i, resample=Image.NEAREST, expand=True) if second else None)

    poses: dict[str, dict] = {}
    for pose, p in cfg['poses'].items():
        if isinstance(p, tuple):  # (prefix, frames, ticks, bob[, canvas px the planted foot travels a frame]): a cycle that plays by distance
            pre, n, ticks, bob = p[:4]
            rig = char_json(who).get('rigScale', 1)
            if len(p) > 4:  # from tools/pixellab/gait.py: the exact no-skate spacing; the sprite is drawn at scale x rigScale
                step = round(p[4] * scale * rig, 1)
            else:
                spread = max(feet_spread(load(cfg['frames'][f'{pre}{i}'])) for i in range(1, n + 1))
                step = round(spread * scale * 2 / n, 1)
            if pre == 'run':  # SPRITE-PIPELINE: at least 1.5 x runX, so the feet keep pace with the ground
                stats = char_json(who)['stats']
                step = max(step, round(1.5 * stats['runX'], 1))
            cyc = {'frames': [f'{pre}{i}' for i in range(1, n + 1)], 'ticks': ticks, 'bob': bob, 'step': step}
            for k in (f'{pre}1', f'{pre}2'):
                poses[k] = {'frame': f'{pre}1', 'cycle': cyc}
        else:
            poses[pose] = p
    for i, r in enumerate('ABCDE', 1):
        poses[f'roll{r}'] = {'frame': f'tuck{i}'}

    # stabilise the loops: PixelLab cycles creep a few px; hold the head still across each loop
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from pack_check import solid
    for pose in cfg.get('steady', ('idle', 'walk1', 'run1')):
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
            for k in (n, f'{n}_flank') if cfg.get('flank') else (n,):
                frames[k]['anchor'][0] = round(min(max(frames[k]['anchor'][0] + offs[n] - mean, 0), frames[k]['size'][0]), 1)

    if cfg.get('phase2') and not p2:  # a boss's second look: the same frames recoloured, `<image>_phase2.png`
        for n in frames:
            melt(Image.open(fdir / f'{n}.png')).save(fdir / f'{n}_phase2.png', optimize=True)
    if cfg.get('palette'):  # a pack this large is stored as 255 colours plus transparent, about a third of the size
        for p in fdir.glob('*.png'):
            shrink(Image.open(p)).save(p, optimize=True, transparency=255)

    data = {'id': who, 'scale': round(scale, 5), 'hip': round(h * 0.52, 1), **({'phase2': True} if cfg.get('phase2') else {}), 'frames': frames, **({'fx': fx} if fx else {}), 'poses': poses, 'todo': cfg['todo']}
    jpath = (out / f'{who}.json') if out else ROOT / 'data' / 'frames' / f'{who}.json'
    jpath.write_text(json.dumps(data, indent=1) + '\n')
    import build_carry  # the walk under a crate, spliced from the frames just written
    if who in build_carry.RECIPES:
        build_carry.build(who, fdir, jpath)
    print(f'{who}: {len(frames)} frames, body {h} px -> scale {scale:.4f} ({GAME_HEIGHT} game px before rigScale), '
          f'walk step {poses["walk1"]["cycle"].get("step", "timed")}, run step {poses["run1"]["cycle"].get("step", "timed")} -> {jpath.relative_to(ROOT) if not out else jpath}')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or args[0] not in PACKS:
        print(__doc__)
        sys.exit(2)
    o = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
    build(args[0], Path(o) if o else None)
