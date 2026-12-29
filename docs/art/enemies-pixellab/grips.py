"""Weapon grips from the skeletons that drew the frames (free): python3 grips.py <enemy> -> assets/vendor/pixellab-npc-<enemy>/hands.json
The near fist (RIGHT) holds the item: wrist plus 8 px along the forearm. Strikes point along the forearm, the rest carry it at 65 degrees."""
import json, math, sys
from pathlib import Path
WHO = sys.argv[1]; H = Path(__file__).resolve().parent / WHO; R = H.parents[3]; sys.path[:0] = [str(R / 'tools/pixellab')]
import moves as M, gait as GT
from PIL import Image
F = f'npc-{WHO}'; kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); GT.configure(F, kp, GT.body_h(Image.open(H / 'anchor.png').convert('RGBA')))
PX = {n: M.solve(s, P) for n, s in M.POSES[F].items()} | {f'{c}{i}': f for c in ('walk', 'run') for i, f in enumerate(GT.cycle(c, kp, 256)[1], 1)}
STRIKE = {'pushPalms', 'punchHit', 'slashWide', 'throwRelease'} | ({'lunge', 'kickHit', 'uppercutHit'} if WHO == 'scrapper' else {'dive'}); NONE = {'dash', 'lying', 'fallBack', 'getup1', 'getup2', 'tuck', 'groundPunch', 'slamWind', 'stomp', 'lunge', 'defend', 'defendHit', 'spreadArms', 'handsToHead'} - ({'lunge', 'defend', 'defendHit'} if WHO == 'scrapper' else set())
g = {}
for n, q in PX.items():
    if n in NONE: continue
    (ex, ey), (ax, ay) = q['RIGHT ELBOW'], q['RIGHT ARM']; d = math.dist((ex, ey), (ax, ay)); a = -math.degrees(math.atan2(ay - ey, ax - ex))
    g[n] = [round(ax + 8 * (ax - ex) / d, 1), round(ay + 8 * (ay - ey) / d, 1), round(a) if n in STRIKE else 100 if n == 'holdOverhead' else 70 if n == 'punchWind' else 65]
(R / 'assets/vendor' / f'pixellab-{F}' / 'hands.json').write_text(json.dumps({'grips': g}, indent=1) + '\n'); print(len(g), 'grips')
