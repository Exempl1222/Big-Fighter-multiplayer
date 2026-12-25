"""Draw Sable's cut poses from her idle with the rapier taken off (blade.py sets it back on). python3 clips.py [<clip>:<seed> ... --send]   (3 generations a clip)
Without --send it only writes anchor.png. Each pose is sent twice in a row: the first copy is warm-up (playbook, Gotchas)."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
H = Path(__file__).resolve().parent; R = H.parents[2]; sys.path[:0] = [str(R / 'tools/pixellab')]
import moves as M, pl
DESC = ("elegant female fencer, dark brown hair in a low bun, wide navy blue hat with a white feather, navy blue long coat with gold trim, dark trousers, tall dark brown boots, "
        "white gloves, empty closed fists, face in exact profile looking right, strict side view facing right")
CLIPS = {
 'ground': ('upright fencer facing right, empty fists: swings one fist back behind the shoulder, sweeps the straight arm forward and down, lunges low with a straight arm, crouches with the arm low behind, swings the arm straight up',
            [n for p in ('cutWind', 'cut', 'drawCut', 'riseWind', 'rise') for n in (p, p)]),
 'air': ('fencer in mid-air facing right, empty fists, knees tucked: raises one fist behind the head, then swings the straight arm down in front', ['airWind', 'airWind', 'airCut', 'airCut']),
}
kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp)
def anchor():
    """idle_1 without blade and guard: the glove is closed again with the outline colour"""
    a = np.array(Image.open(R / 'assets/vendor/pixellab-sable/idle_1.png').convert('RGBA')); Y, X = np.mgrid[0:256, 0:256]; q = np.hypot(X - 139.5, Y - 140)
    hand = (X > 136) & (X < 185) & (Y < 153); a[hand & (q > 6.6)] = 0; a[hand & (q > 5.4) & (q <= 6.6)] = (6, 6, 14, 255); a[hand & (q <= 5.4) & (a[..., :3].max(2) < 120)] = (162, 172, 182, 255)
    Image.fromarray(a).save(H / 'anchor.png')
def go(job):
    c, seed = job.split(':'); act, names = CLIPS[c]; out = H / 'clips' / f'{c}_s{seed}'; out.mkdir(parents=True, exist_ok=True)
    ints = [{**{k: q[k] for k in ('label', 'x', 'y')}, 'z_index': int(round(q.get('z_index', 0)))} for q in kp]
    r = pl.call('POST', '/animate-with-skeleton-v3', {'description': DESC, 'action': act, 'direction': 'east', 'view': 'side', 'first_frame': pl.b64(H / 'anchor.png'), 'first_frame_keypoints': ints,
        'keypoints': [M.to_kp(M.solve(M.POSES['sable'][n], P), kp) for n in names], 'seed': int(seed)})
    if 'background_job_id' not in r: return job, str(r)[:300]
    print(job, r['background_job_id'], flush=True); x = pl.wait(r['background_job_id'], limit=560)
    if x['status'] != 'completed': return job, str(x)[:300]
    for i, (n, im) in enumerate(zip(names, x['last_response']['images'])): pl.save(im, out / f'{i:02d}_{n}.png')
    return job, x.get('usage'), len(x['last_response']['images'])
if __name__ == '__main__':
    anchor()
    if '--send' in sys.argv:
        with ThreadPoolExecutor(4) as e:
            for z in e.map(go, [a for a in sys.argv[1:] if ':' in a]): print(z)
