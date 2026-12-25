"""Best frame per pose from the clips (free): python3 picks.py <scrapper|bruiser> -> assets/vendor/pixellab-npc-<enemy> and <enemy>/poses.png"""
import shutil, sys
from pathlib import Path
from PIL import Image, ImageDraw
WHO = sys.argv[1]; H = Path(__file__).resolve().parent / WHO
PICK = {'idle1': 'anchor.png', 'idle2': 'stand_s31/00', 'crouch': 'stand_s31/01', 'defend': 'stand_s31/04', 'defendHit': 'walk_s31/13', 'hurt': 'stand_s31/06', 'tuck': 'air_s31/07',
 'punchWind': 'stand_s31/08', 'punchHit': 'stand_s31/09', 'kickWind': 'walk_s31/11', 'kickHit': 'stand_s31/12', 'upperWind': 'stand_s32/02', 'uppercutHit': 'stand_s31/13', 'flyKick': 'air_s31/04',
 'jumpRise': 'air_s31/00', 'jumpApex': 'air_s32/01', 'jumpFall': 'air_s31/03', 'fallBack': 'ground_s32/01', 'lying': 'ground_s32/03', 'getup1': 'ground_s32/05', 'getup2': 'ground_s32/07',
 **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
if WHO == 'bruiser':
    A, B = 'fight_s31', 'fall_s31'
    PICK = {'idle1': 'anchor.png', **{n: f'{A}/{i:02d}' for i, n in enumerate(('idle2', 'crouch', 'shoveWind', 'pushPalms', 'throwRelease', 'punchHit', 'slashWide', 'punchWind', 'slamWind', 'holdOverhead')) },
     'groundPunch': 'walk_s31/11', 'dash': f'{A}/11', 'lunge': f'{A}/12', 'defend': f'{A}/13', 'defendHit': f'{A}/13', 'hurt': f'{B}/01', 'jumpRise': f'{B}/02', 'jumpApex': f'{B}/03',
     'jumpFall': 'run_s31/11', 'stomp': 'walk_s31/13', 'fallBack': f'{B}/08', 'tuck': 'run_s31/13', 'lying': f'{B}/10', 'getup1': f'{B}/11', 'getup2': f'{B}/13',
     **{f'{c}{i}': f'{c}_s31/{i + 1:02d}' for c in ('walk', 'run') for i in range(1, 9)}}
NUDGE = {('bruiser', 'defendHit'): (-7, 0)}  # a blocked hit: the block pushed back on its heels
REDO = set()
if __name__ == '__main__':
    s = Image.new('RGBA', (8 * 300, -(-len(PICK) // 8) * 290), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    V = H.parents[3] / 'assets/vendor' / f'pixellab-npc-{WHO}'; V.mkdir(exist_ok=True)
    for i, (n, p) in enumerate(PICK.items()):
        i += -len(PICK) % 8 * (i >= len(PICK) - 16)  # the cycles start on a row of their own
        f = H / p if p.endswith('.png') else next((H / 'clips' / p.split('/')[0]).glob(p.split('/')[1] + '_*.png'))
        dst = V / (f'{n[:-1]}_{n[-1]}.png' if n[-1].isdigit() else f'{n}_1.png')
        if (WHO, n) in NUDGE: im = Image.new('RGBA', (256, 256)); im.paste(Image.open(f).convert('RGBA'), NUDGE[WHO, n]); im.save(dst); f = dst
        else: shutil.copy(f, dst)
        im = Image.open(f).convert('RGBA').crop((28, 40, 256, 256)).resize((300, 284), 0); X, Y = i % 8 * 300, i // 8 * 290
        s.alpha_composite(im, (X, Y)); d.text((X + 8, Y + 6), n + (' (redo: smudged)' if n in REDO else ''), fill=(255, 214, 90) if n in REDO else 'white', font_size=20)
    s.convert('RGB').save(H / 'poses.png', optimize=True)
