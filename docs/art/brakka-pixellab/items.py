"""Brakka's item drawings from his own idle: the weapon swing, the drink and the scroll. python3 items.py <outdir> [--send <seed>]
Skeletons are in tools/pixellab/moves.py ('brakka'); without --send it only draws them (free). Each pose is sent twice, the second copy is the keeper."""
import json, sys
from pathlib import Path
from PIL import Image
H = Path(__file__).resolve().parent; R = H.parents[2]; sys.path[:0] = [str(R / 'tools/pixellab')]
import moves as M, pl
A = R / 'assets/vendor/pixellab-brakka/idle_1.png'; kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); PX = {n: M.solve(s, P) for n, s in M.POSES['brakka'].items()}
DESC = ('huge muscular bald stone-skinned warrior, grey-brown skin with stone cracks, pale cloth wraps on both forearms, ragged brown loincloth with a rope belt, bare feet, '
        'empty closed fists, bold dark outline, strict side view facing right')
ACT = 'swings one straight arm forward and down with the whole body, then stands and drinks with the far fist raised to the chin, face clear, head tilted back, near arm hanging, then throws both arms wide open'
NAMES = ['idle', 'slashWind', 'slashWide', 'slashWide', 'handsToHead', 'handsToHead', 'spreadArms', 'spreadArms']
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
print([w for n in PX for w in M.anatomy(n, M.POSES['brakka'][n], PX[n])] or 'joints: all in human range')
s = Image.new('RGBA', (256 * len(PX), 256))
for i, n in enumerate(PX): s.paste(M.draw(PX[n], Image.open(A).convert('RGBA'), n), (256 * i, 0))
s.convert('RGB').save(out / 'skeletons.png')
if '--send' in sys.argv:
    seed = int(sys.argv[sys.argv.index('--send') + 1]); ints = [{**q, 'z_index': int(round(q['z_index']))} for q in kp]
    r = pl.call('POST', '/animate-with-skeleton-v3', {'description': DESC, 'action': ACT, 'direction': 'east', 'view': 'side', 'first_frame': pl.b64(A), 'first_frame_keypoints': ints,
        'keypoints': [ints if n == 'idle' else M.to_kp(PX[n], kp) for n in NAMES], 'seed': seed})
    x = pl.wait(r['background_job_id'], limit=500) if 'background_job_id' in r else r; print(x.get('status'), x.get('usage'))
    open(H / 'ledger.jsonl', 'a').write(json.dumps({'what': f'brakka items:{seed}', 'job': r.get('background_job_id'), 'usage': x.get('usage')}) + '\n')
    for i, (n, im) in enumerate(zip(NAMES, x['last_response']['images'])): pl.save(im, out / f'{i:02d}_{n}.png')
