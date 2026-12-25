"""Best frame per pose from the clips (free): python3 picks.py -> picks/<pose>.png and poses.png"""
import shutil
from pathlib import Path
from PIL import Image, ImageDraw
H = Path(__file__).resolve().parent
PICK = {'idle1': 'anchor.png', 'idle2': 'stand_s31/00', 'crouch': 'stand_s31/01', 'defend': 'stand_s31/04', 'defendHit': 'stand_s31/05', 'hurt': 'stand_s31/06', 'tuck': 'air_s31/07',
 'punchWind': 'stand_s31/08', 'punchHit': 'stand_s31/09', 'kickWind': 'stand_s31/10', 'kickHit': 'stand_s31/12', 'upperWind': 'stand_s32/02', 'uppercutHit': 'stand_s31/13', 'flyKick': 'air_s31/04',
 'jumpRise': 'air_s31/00', 'jumpApex': 'air_s32/01', 'jumpFall': 'air_s31/03', 'fallBack': 'ground_s32/01', 'lying': 'ground_s32/03', 'getup1': 'ground_s32/05', 'getup2': 'ground_s32/07'}
REDO = {'defendHit', 'kickWind'}
if __name__ == '__main__':
    (H / 'picks').mkdir(exist_ok=True); s = Image.new('RGBA', (7 * 300, 3 * 290), (112, 117, 132, 255)); d = ImageDraw.Draw(s)
    for i, (n, p) in enumerate(PICK.items()):
        f = H / p if p.endswith('.png') else next((H / 'clips' / p.split('/')[0]).glob(p.split('/')[1] + '_*.png')); shutil.copy(f, H / f'picks/{n}.png')
        im = Image.open(f).convert('RGBA').crop((28, 40, 256, 256)).resize((300, 284), 0); X, Y = i % 7 * 300, i // 7 * 290
        s.alpha_composite(im, (X, Y)); d.text((X + 8, Y + 6), n + (' (redo: smudged)' if n in REDO else ''), fill=(255, 214, 90) if n in REDO else 'white', font_size=20)
    s.convert('RGB').save(H / 'poses.png', optimize=True)
