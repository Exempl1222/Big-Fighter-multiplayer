"""Scrapper stage 1: 4 base candidates at 168 px from the approved line-up figure. python3 base.py --send (about 15 generations)."""
import json, os, sys
from pathlib import Path
H = Path(__file__).resolve().parent; R = H.parents[3]; os.chdir(H); sys.path.insert(0, str(R / 'tools/pixellab'))
import pl
D = ("The Scrapper: same character as the identity reference, a nameless scrawny hungry street thug, rank-and-file enemy. Lean wiry body, long thin arms. Shaved head, a cracked half mask of tarnished gold over the upper face only, bare mouth and jaw below. "
"Torn sleeveless bone-coloured tunic with a ragged knee-length hem, brown rope belt and one plain strap across the chest, bone-coloured wrappings on forearms, fists and shins, one dented iron plate on the near shoulder, bare feet. "
"STRICT SIDE VIEW facing right: body turned a full 90 degrees, head in exact profile looking right, only one side of the chest seen, one shoulder in front of the other. "
"Standing badly hunched forward, head low and pushed forward, knees bent, one foot ahead of the other, both arms hanging loose at the sides away from the chest, both hands closed empty fists. "
"Full body with bare feet inside the frame and a small margin. Mid-tone colours with a light edge along the back so the shape reads on a dark background. Bold dark outline, crisp pixel art, few large clean shapes. "
"No weapon, no fire, no glow, no smoke, no sparks, no effects, no ground, no shadow.")
if __name__ == '__main__':
    print(len(D)); assert len(D) <= 2000
    if '--send' not in sys.argv: sys.exit()
    size = {'width': 168, 'height': 168}
    r = pl.call('POST', '/generate-image-v2', {'description': D, 'image_size': size, 'seed': 101, 'no_background': True,
        'reference_images': [{'image': pl.b64('../design/af_1.png'), 'size': size, 'usage_description': 'identity: same man, half mask, tunic, wrappings and shoulder plate'}],
        'style_image': {'image': pl.b64(R / 'docs/art/pyra-pixellab/base/style.png'), 'size': size, 'usage_description': 'pixel size, outline weight, shading and side view only'}})
    if 'background_job_id' not in r: sys.exit(str(r))
    print(r['background_job_id'], flush=True); x = pl.wait(r['background_job_id'], limit=560); print(x['status'], x.get('usage'))
    open('../ledger.jsonl', 'a').write(json.dumps({'stage': 1, 'what': 'scrapper base', 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    for i, im in enumerate(x['last_response']['images'], 1): pl.save(im, f'base/b{i}.png')
