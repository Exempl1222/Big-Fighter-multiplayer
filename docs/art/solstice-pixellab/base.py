"""Solstice stage 1: 8 base candidates at 168 px, 4 with a whole mask and 4 with an ember-cracked mask. Run from this folder."""
import sys, json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R = Path(__file__).resolve().parents[3]; sys.path.insert(0, str(R / 'tools/pixellab'))
import pl
LOOK = ("Solstice, a tall athletic woman in cracked porcelain armour, beautiful and eerie. Smooth hood and blank mask covering the whole head: {mask} The back of the hood is dark copper-red. "
 "Behind her head a sunburst crest of exactly seven THICK, short, broad triangular rays: back rays bright copper-gold, front rays pale ice blue. "
 "The near arm, near shoulder plate, near leg and the front of the chest are white and glacier-blue porcelain. The far arm, far leg and the back edge of the body are bright orange and copper-red porcelain over black, edged with bright molten yellow-gold lines so it stands out on a dark red background. "
 "Short pleated armoured skirt, blue-white in front, orange behind. Plated boots. ")
POSE = ("Strict side view facing right, mask in profile looking right. Full body, standing on the ground in a poised fighting stance, feet apart, knees slightly bent. "
 "The NEAR arm, the ice-blue one closest to the viewer, reaches forward to the right at chest height, elbow bent, open hand. "
 "The FAR arm, the orange one, is held back and low, partly behind the body, open hand. Hands empty. "
 "Bold dark outline, crisp pixel art, large clean colour areas. No effects, no glow, no sparks, no magic, no weapon, no cape, no hair, no ground, no shadow.")
MASK = {'whole': ("a plain white-blue porcelain face with one narrow dark eye slit and no other features.", 81),
        'crack': ("a white-blue porcelain face with one narrow dark eye slit, and a few bold bright orange cracks running from the back of the jaw across the cheek.", 82)}

def go(k):
    m, seed = MASK[k]; d = LOOK.format(mask=m) + POSE; assert len(d) <= 2000, len(d)
    r = pl.call('POST', '/generate-image-v2', {'description': d, 'image_size': {'width': 168, 'height': 168}, 'seed': seed, 'no_background': True,
        'reference_images': [{'image': pl.b64('base/ref_design.png'), 'size': {'width': 168, 'height': 168}, 'usage_description': 'identity: same mask, hood, sun crest and split porcelain armour, but with the arms swapped as described'}],
        'style_image': {'image': pl.b64('base/style.png'), 'size': {'width': 168, 'height': 168}, 'usage_description': 'pixel size, outline weight and shading only'}})
    if 'background_job_id' not in r: return k, r
    print(k, r['background_job_id'], flush=True)
    x = pl.wait(r['background_job_id'])
    if x['status'] != 'completed': return k, str(x)[:500]
    for i, im in enumerate(x['last_response']['images'], 1): pl.save(im, f'base/{k}{i}.png')
    open('ledger.jsonl', 'a').write(json.dumps({'stage': 1, 'what': 'base ' + k, 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    return k, x.get('usage'), len(x['last_response']['images'])

if __name__ == '__main__':
    with ThreadPoolExecutor(2) as e:
        for z in e.map(go, MASK): print(z)
