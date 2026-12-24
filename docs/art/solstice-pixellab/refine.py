"""Stage 1: put the thick rays and bright fire on candidate crack3 and redraw it at a 158 px body (hood top to sole). refine.py <seed>..."""
import sys, json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
R = Path(__file__).resolve().parents[3]; sys.path.insert(0, str(R / 'tools/pixellab'))
import pl
s = 158 / 143
im = Image.open('base/crack3.png').convert('RGBA'); im = im.crop(im.getbbox())
im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
o = Image.new('RGBA', (256, 256)); o.alpha_composite(im, (128 - im.width // 2, 248 - im.height)); o.save('base/refine_in.png')
D = ("Redraw as clean crisp pixel art with a bold dark outline, same pose, same size and same position. Two changes only. "
 "1: replace the thin spikes behind her head with a crest of seven THICK broad triangular sun rays with wide bases, back rays bright golden orange, front rays pale ice blue. "
 "2: make the orange armour (far arm, far leg, back edge of torso and skirt) brighter: vivid orange with bright yellow-gold highlights and edges. "
 "Keep the white and ice-blue near arm reaching forward, the near leg, the white mask with its orange cracks and the copper hood exactly as they are. No glow, no effects.")
def go(seed):
    r = pl.call('POST', '/edit-images-v2', {'method': 'edit_with_text', 'edit_images': [{'image': pl.b64('base/refine_in.png'), 'width': 256, 'height': 256}],
        'image_size': {'width': 256, 'height': 256}, 'description': D, 'no_background': True, 'seed': seed})
    if 'background_job_id' not in r: return r
    x = pl.wait(r['background_job_id'])
    if x['status'] != 'completed': return str(x)[:500]
    pl.save(x['last_response']['images'][0], f'base/refined{seed}.png')
    open('ledger.jsonl', 'a').write(json.dumps({'stage': 1, 'what': f'refine crack3 seed {seed}', 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    return x.get('usage')
for a in sys.argv[1:]: print(a, go(int(a)))
