"""Scrapper stage 3: draw the poses from the anchor. python3 clips.py <clip>:<seed> ... --send   (up to 14 frames = 3 generations a clip)
Similar poses sit together and each risky one is sent twice in a row: the first copy is warm-up (playbook, Gotchas)."""
import json, sys, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
H = Path(__file__).resolve().parent; R = H.parents[3]; sys.path[:0] = [str(R / 'tools/pixellab')]
import moves as M, gait as GT, pl
from PIL import Image
DESC = ("scrawny shaved-headed street thug, cracked gold half mask over the upper face, bare jaw, torn sleeveless bone-coloured tunic with ragged hem, brown belt and chest strap, "
        "bone wrappings on forearms and shins, dented iron plate on the near shoulder, bare feet, empty closed fists, strict side view facing right")
CLIPS = {
 'stand': ('hunched street brawler: crouches, blocks with both forearms, gets hit, cocks a punch, punches, front kick, uppercut',
           ['idle2', 'crouch', 'upperWind', 'upperWind', 'defend', 'defendHit', 'hurt', 'punchWind', 'punchWind', 'punchHit', 'kickWind', 'kickHit', 'kickHit', 'uppercutHit']),
 'air': ('jumping, tucking in the air, flying kick, curled up in a ball', ['jumpRise', 'jumpApex', 'jumpFall', 'jumpFall', 'flyKick', 'flyKick', 'tuck', 'tuck']),
 'ground': ('knocked down, lying flat on his back, then pushing himself up', ['fallBack', 'fallBack', 'lying', 'lying', 'getup1', 'getup1', 'getup2', 'getup2']),
}
FIX = ['kickWind', 'kickWind', 'defendHit', 'defendHit']   # redos in the spare slots of the cycle clips
WARM = ['7w', '8w', '1', '2', '3', '4', '5', '6', '7', '8']   # frames 7 and 8 first as warm-up, dropped later
CLIPS['walk'] = ('hunched prowling walk cycle, then lifts a knee, then blocks with both forearms', ['walk' + i for i in WARM] + FIX)
CLIPS['run'] = ('hunched fast scurrying run cycle, then blocks with both forearms, then lifts a knee', ['run' + i for i in WARM] + FIX[::-1])
kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); lock = threading.Lock()
GT.configure('npc-scrapper', kp, GT.body_h(Image.open(H / 'anchor.png').convert('RGBA')))
CYC = {k: GT.cycle(k, kp, 256)[1] for k in ('walk', 'run')}
def px(n):
    for k in CYC:
        if n.startswith(k): return CYC[k][int(n[len(k)]) - 1]
    return M.solve(M.POSES['npc-scrapper'][n], P)
def go(job):
    c, seed = job.split(':'); act, names = CLIPS[c]; out = H / 'clips' / f'{c}_s{seed}'; out.mkdir(parents=True, exist_ok=True)
    ints = [{**{k: q[k] for k in ('label', 'x', 'y')}, 'z_index': int(round(q.get('z_index', 0)))} for q in kp]
    r = pl.call('POST', '/animate-with-skeleton-v3', {'description': DESC, 'action': act, 'direction': 'east', 'view': 'side', 'first_frame': pl.b64(H / 'anchor.png'), 'first_frame_keypoints': ints,
        'keypoints': [M.to_kp(px(n), kp) for n in names], 'seed': int(seed)})
    if 'background_job_id' not in r: return job, str(r)[:300]
    print(job, r['background_job_id'], flush=True); x = pl.wait(r['background_job_id'], limit=560)
    with lock: open(H.parent / 'ledger.jsonl', 'a').write(json.dumps({'stage': 3, 'what': f'scrapper clip {job}', 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    if x['status'] != 'completed': return job, str(x)[:300]
    for i, (n, im) in enumerate(zip(names, x['last_response']['images'])): pl.save(im, out / f'{i:02d}_{n}.png')
    return job, x.get('usage'), len(x['last_response']['images'])
if __name__ == '__main__':
    jobs = [a for a in sys.argv[1:] if ':' in a]; print({c: len(n) for c, (_, n) in CLIPS.items()})
    if '--send' in sys.argv:
        with ThreadPoolExecutor(6) as e:
            for z in e.map(go, jobs): print(z)
