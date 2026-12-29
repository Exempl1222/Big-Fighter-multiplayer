"""Best frame per pose from the clips (free): python3 picks.py <scrapper|bruiser|duelist|lancer|marksman> -> assets/vendor/pixellab-npc-<enemy> and <enemy>/poses.png"""
import shutil, sys
from pathlib import Path
from PIL import Image, ImageDraw
WHO = sys.argv[1]; H = Path(__file__).resolve().parent / WHO
PICK = {'idle1': 'anchor.png', 'idle2': 'stand_s31/00', 'crouch': 'stand_s31/01', 'defend': 'stand_s31/04', 'defendHit': 'walk_s31/13', 'hurt': 'stand_s31/06', 'tuck': 'air_s31/07',
 'punchWind': 'stand_s31/08', 'punchHit': 'stand_s31/09', 'kickWind': 'walk_s31/11', 'kickHit': 'stand_s31/12', 'upperWind': 'stand_s32/02', 'uppercutHit': 'stand_s31/13', 'flyKick': 'air_s31/04',
 'jumpRise': 'air_s31/00', 'jumpApex': 'air_s32/01', 'jumpFall': 'air_s31/03', 'fallBack': 'ground_s32/01', 'lying': 'ground_s32/03', 'getup1': 'ground_s32/05', 'getup2': 'ground_s32/07',
 **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
items = lambda seed, *names: {n: f'items_s{seed}/{2 * i + 2:02d}' for i, n in enumerate(names)}  # with a picked-up item
if WHO == 'scrapper': PICK |= items(31, 'handsToHead', 'spreadArms', 'lunge', 'slashWide', 'holdOverhead')
if WHO == 'bruiser':
    A, B = 'fight_s31', 'fall_s31'
    PICK = {'idle1': 'anchor.png', **{n: f'{A}/{i:02d}' for i, n in enumerate(('idle2', 'crouch', 'shoveWind', 'pushPalms', 'throwRelease', 'punchHit', 'slashWide', 'punchWind', 'slamWind', 'holdOverhead')) },
     'groundPunch': 'walk_s31/11', 'dash': f'{A}/11', 'lunge': f'{A}/12', 'defend': f'{A}/13', 'defendHit': 'walk2_s31/12', 'hurt': f'{B}/01', 'jumpRise': f'{B}/02', 'jumpApex': f'{B}/03',
     'jumpFall': 'run_s31/11', 'stomp': 'walk_s31/13', 'fallBack': f'{B}/08', 'tuck': 'run_s31/13', 'lying': f'{B}/10', 'getup1': f'{B}/11', 'getup2': f'{B}/13',
     **{f'{c}{i}': f'{k}_s31/{i + 1:02d}' for c, k in (('walk', 'walk2'), ('run', 'run')) for i in range(1, 9)}}
if WHO == 'duelist':  # bodies only: sword.py sets the blade on afterwards
    A, B = 'fight_s31', 'fall_s31'
    PICK = {'idle1': 'anchor.png', **{n: f'{A}/{i:02d}' for i, n in enumerate(('idle2', 'thrustWind', 'thrust', 'fleche', 'grandCut', 'chop', 'dash', 'cutWind', 'cutUp', 'chopWind')) },
     'salute': 'walk_s31/13', 'defend': f'{A}/11', 'defendHit': f'{A}/12', 'hurt': f'{A}/13', 'crouch': f'{B}/00', 'jumpRise': 'run_s31/11', 'jumpApex': f'{B}/02', 'jumpFall': f'{B}/03',
     'airWind': f'{B}/05', 'airCut': 'run_s31/13', 'tuck': f'{B}/08', 'fallBack': f'{B}/09', 'lying': f'{B}/11', 'getup1': f'{B}/12', 'getup2': f'{B}/13',
     **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
if WHO == 'lancer':  # bodies only: spear.py sets the spear on afterwards
    A, B = 'fight_s31', 'fall_s31'
    PICK = {**{n: f'{A}/{i:02d}' for i, n in enumerate(('idle1', 'idle2', 'jabWind', 'jab', 'charge', 'lance', 'dash', 'lanceWind', 'sweepWind'))}, 'sweep': 'walk_s31/13',
     'stabWind': f'{A}/10', 'stab': f'{A}/11', 'defend': f'{A}/12', 'defendHit': f'{A}/13', 'hurt': 'run_s31/13', 'crouch': 'walk_s31/11', 'jumpRise': f'{B}/02', 'jumpApex': f'{B}/03', 'jumpFall': f'{B}/04',
     'airWind': f'{B}/05', 'airStab': f'{B}/06', 'tuck': f'{B}/08', 'fallBack': f'{B}/09', 'lying': f'{B}/11', 'getup1': f'{B}/12', 'getup2': f'{B}/13',
     **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
if WHO == 'marksman':  # bodies only: bow.py sets bow, string and arrow on afterwards. The drawn crouch smudged: getup2 is the same pose and stands in for it
    A, B = 'fight_s31', 'fall_s31'
    PICK = {**{n: f'{A}/{i:02d}' for i, n in enumerate(('idle1', 'idle2', 'snapWind', 'snap', 'quickWind', 'quick', 'power', 'aim', 'aimWind'))}, 'powerWind': 'walk_s31/13', 'dash': 'walk_s31/11',
     'slide': 'run_s31/13', 'airWind': f'{B}/04', 'airKick': 'run_s31/11', 'defend': f'{A}/11', 'defendHit': f'{A}/12', 'hurt': f'{A}/13', 'jumpRise': f'{B}/01', 'jumpApex': f'{B}/02', 'jumpFall': f'{B}/03',
     'tuck': f'{B}/08', 'fallBack': f'{B}/09', 'lying': f'{B}/11', 'getup1': f'{B}/12', 'getup2': f'{B}/13',
     **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
PICK |= {'bruiser': items(31, 'handsToHead', 'spreadArms', 'dive'), 'duelist': items(32, 'handsToHead', 'spreadArms'), 'lancer': items(32, 'handsToHead', 'spreadArms'),
         'marksman': items(31, 'handsToHead', 'spreadArms', 'punchHit', 'slashWide')}.get(WHO, {})
REDO = set(); V = H.parents[3] / 'assets/vendor' / f'pixellab-npc-{WHO}'
file_of = lambda n: f'{n[:-1]}_{n[-1]}.png' if n[-1].isdigit() else f'{n}_1.png'
name_of = lambda f: next(n for n in PICK if file_of(n) == f.name)
if __name__ == '__main__':
    s = Image.new('RGBA', (8 * 300, -(-len(PICK) // 8) * 290), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    V.mkdir(exist_ok=True)
    for i, (n, p) in enumerate(PICK.items()):
        i += -len(PICK) % 8 * (i >= len(PICK) - 16)  # the cycles start on a row of their own
        f = H / p if p.endswith('.png') else next((H / 'clips' / p.split('/')[0]).glob(p.split('/')[1] + '_*.png'))
        dst = V / file_of(n); shutil.copy(f, dst)
        im = Image.open(f).convert('RGBA').crop((28, 40, 256, 256)).resize((300, 284), 0); X, Y = i % 8 * 300, i // 8 * 290
        s.alpha_composite(im, (X, Y)); d.text((X + 8, Y + 6), n + (' (redo: smudged)' if n in REDO else ''), fill=(255, 214, 90) if n in REDO else 'white', font_size=20)
    s.convert('RGB').save(H / 'poses.png', optimize=True)
