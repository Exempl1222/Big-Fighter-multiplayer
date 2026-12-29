"""Draw an enemy's poses from its anchor. python3 clips.py <scrapper|bruiser|duelist|lancer|marksman> <clip>:<seed> ... --send   (up to 14 frames = 3 generations a clip)
Similar poses sit together and each risky one is sent twice in a row: the first copy is warm-up (playbook, Gotchas)."""
import json, sys, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
WHO = sys.argv[1]; F = f'npc-{WHO}'; H = Path(__file__).resolve().parent / WHO; R = H.parents[3]; sys.path[:0] = [str(R / 'tools/pixellab')]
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
if WHO == 'bruiser':
    DESC = ("huge wide heavy brute, bald, smooth blank gold mask over the whole face, face in exact profile looking right, thick iron collar, rust-orange leather apron and straps, "
            "brown belt with iron buckle, iron bracers, brown trousers and boots, thick bare arms, empty closed fists, strict side view facing right")
    CLIPS = {
     'fight': ('huge slow brawler facing right: crouches, two-handed shove, throws, heavy punches, raises both fists overhead, slams the ground, shoulder charge, blocks',
               ['idle2', 'crouch', 'shoveWind', 'pushPalms', 'throwRelease', 'punchHit', 'slashWide', 'punchWind', 'slamWind', 'holdOverhead', 'groundPunch', 'dash', 'lunge', 'defend']),
     'fall': ('huge heavy brute: gets hit, jumps, stomps down, curls into a ball, is knocked down, lies flat on his back, pushes himself up',
              ['defendHit', 'hurt', 'jumpRise', 'jumpApex', 'jumpFall', 'stomp', 'tuck', 'fallBack', 'fallBack', 'lying', 'lying', 'getup1', 'getup1', 'getup2']),
    }
if WHO == 'duelist':  # the blade is set on in code: never named here, or PixelLab draws one
    DESC = ("upright armoured soldier, big blue horsehair crest on a grey iron helmet, smooth blank gold mask over the whole face, face in exact profile looking right, "
            "blue quilted coat with brown belt, long blue cape hanging behind, blue breeches, grey iron greaves, brown boots, empty closed fists, strict side view facing right")
    CLIPS = {
     'fight': ('upright soldier facing right, empty fists: draws one fist back, lunges with a straight arm, swings an arm low behind, swings it up, raises it over the shoulder, swings it down, stands tall with a fist raised, blocks',
               ['idle2', 'thrustWind', 'thrust', 'fleche', 'grandCut', 'chop', 'dash', 'cutWind', 'cutUp', 'chopWind', 'salute', 'defend', 'defendHit', 'hurt']),
     'fall': ('soldier facing right, empty fists: crouches, jumps, swings an arm down in the air, curls into a ball, is knocked down, lies flat on his back, pushes himself up',
              ['crouch', 'jumpRise', 'jumpApex', 'jumpFall', 'airWind', 'airWind', 'airCut', 'tuck', 'tuck', 'fallBack', 'lying', 'lying', 'getup1', 'getup2']),
    }
if WHO == 'marksman':  # his weapon is set on in code: never named here, or PixelLab draws one
    DESC = ("light hooded scout, moss green hood and short moss green cloak, smooth blank gold mask over the whole face, face in exact profile looking right, "
            "brown leather jacket with belt, brown leather bracers and knee pads, brown breeches and boots, leather quiver on his back, empty closed fists, strict side view facing right")
    CLIPS = {
     'fight': ('light careful scout facing right, empty fists: stands ready, holds one straight arm forward and pulls the other fist back, leans away with the front leg stretched out, wide lunge, kneels on one knee, raises an arm high, lifts a knee, guards his face, gets hit',
               ['idle1', 'idle2', 'snapWind', 'snap', 'quickWind', 'quick', 'power', 'aim', 'aimWind', 'powerWind', 'dash', 'defend', 'defendHit', 'hurt']),
     'fall': ('light scout facing right, empty fists: crouches, jumps, kicks forward in the air, slides on the ground with one leg out, curls into a ball, is knocked down, lies flat on his back, pushes himself up',
              ['crouch', 'jumpRise', 'jumpApex', 'jumpFall', 'airWind', 'airKick', 'slide', 'tuck', 'tuck', 'fallBack', 'lying', 'lying', 'getup1', 'getup2']),
    }
FIX = ['kickWind', 'kickWind', 'defendHit', 'defendHit']   # redos in the spare slots of the cycle clips
WARM = ['7w', '8w', '1', '2', '3', '4', '5', '6', '7', '8']   # frames 7 and 8 first as warm-up, dropped later
CLIPS['walk'] = ('hunched prowling walk cycle, then lifts a knee, then blocks with both forearms', ['walk' + i for i in WARM] + FIX)
CLIPS['run'] = ('hunched fast scurrying run cycle, then blocks with both forearms, then lifts a knee', ['run' + i for i in WARM] + FIX[::-1])
if WHO == 'bruiser':
    CLIPS['walk'] = ('huge heavy brute trudging walk cycle, then slams both fists on the ground, then stomps down from the air', ['walk' + i for i in WARM] + ['groundPunch', 'groundPunch', 'stomp', 'stomp'])
    CLIPS['run'] = ('huge heavy brute lumbering run cycle, then drops from a jump, then curls into a ball', ['run' + i for i in WARM] + ['jumpFall', 'jumpFall', 'tuck', 'tuck'])
if WHO == 'bruiser':  # redo: bigger arm swing (the first walk failed the motion gate); saved as walk2_sNN
    CLIPS['walk2'] = ('huge heavy brute trudging walk cycle, both arms swinging wide like heavy weights, then blocks a hit with both forearms', ['walk' + i for i in WARM] + ['defendHit'] * 4)
if WHO == 'duelist':
    CLIPS['walk'] = ('upright soldier marching walk cycle, then stands tall and raises one fist in front of his face', ['walk' + i for i in WARM] + ['salute'] * 4)
    CLIPS['run'] = ('soldier fast run cycle, cape streaming behind, then leaps up, then swings a straight arm down in the air', ['run' + i for i in WARM] + ['jumpRise', 'jumpRise', 'airCut', 'airCut'])
if WHO == 'lancer':  # the spear is set on in code: never named here
    DESC = ("tall soldier in pale silver plate armour with gold trim, tall pointed steel cone helmet, smooth blank gold mask over the whole face, face in exact profile looking right, "
            "round shoulder plates, bright purple cloth hanging from the belt in front, steel gauntlets, steel greaves and boots, empty closed fists, strict side view facing right")
    CLIPS = {
     'fight': ('armoured soldier facing right, empty fists, one fist always ahead of the other: guards, draws the fists back to the hip, lunges with both fists forward, crouches low, twists back, raises both fists overhead, drives them down, blocks',
               ['idle1', 'idle2', 'jabWind', 'jab', 'charge', 'lance', 'dash', 'lanceWind', 'sweepWind', 'sweep', 'stabWind', 'stab', 'defend', 'defendHit']),
     'fall': ('armoured soldier facing right, empty fists: gets hit, crouches, jumps, raises both fists overhead in the air, drives them down, curls into a ball, is knocked down, lies flat on his back, pushes himself up',
              ['hurt', 'crouch', 'jumpRise', 'jumpApex', 'jumpFall', 'airWind', 'airStab', 'tuck', 'tuck', 'fallBack', 'lying', 'lying', 'getup1', 'getup2']),
    }
    CLIPS['walk'] = ('armoured soldier marching walk cycle, both fists held still in front of the body, one ahead of the other, then crouches low with both fists forward', ['walk' + i for i in WARM] + ['crouch', 'crouch', 'sweep', 'sweep'])
    CLIPS['run'] = ('armoured soldier fast run cycle, both fists held still in front of the body, one ahead of the other, then crouches low with both fists forward, then gets hit and leans back', ['run' + i for i in WARM] + ['sweep', 'sweep', 'hurt', 'hurt'])
if WHO == 'marksman':
    CLIPS['walk'] = ('light wary scout walk cycle, near arm swinging, then lifts the near knee high with one arm raised, then stands tall and raises one straight arm', ['walk' + i for i in WARM] + ['dash', 'dash', 'powerWind', 'powerWind'])
    CLIPS['run'] = ('light scout fast run cycle, cloak streaming behind, then kicks forward in the air leaning back, then slides on the ground with one leg out', ['run' + i for i in WARM] + ['airKick', 'airKick', 'slide', 'slide'])
# with a picked-up item: drink, read a scroll, and the swings of a found weapon he had no drawing for
ITEMS = {'scrapper': ['handsToHead', 'spreadArms', 'lunge', 'slashWide', 'holdOverhead'], 'bruiser': ['handsToHead', 'spreadArms', 'dive'], 'duelist': ['handsToHead', 'spreadArms'],
         'lancer': ['handsToHead', 'spreadArms'], 'marksman': ['handsToHead', 'spreadArms', 'punchHit', 'slashWide']}[WHO]
CLIPS['items'] = ('stands and drinks with one fist raised to the mouth, head tilted back; holds both arms out wide with clenched fists; ' + ('jabs a straight arm forward, swings an arm down; ' if 'slashWide' in ITEMS else '')
                  + ('raises both fists overhead; ' if 'holdOverhead' in ITEMS else 'leaps and drives a fist down; ' if 'dive' in ITEMS else ''), ['idle1'] + [n for n in ITEMS for _ in (0, 1)])
kp = json.load(open(H / 'kp.json')); P = M.anchor_px(kp); lock = threading.Lock()
GT.configure(F, kp, GT.body_h(Image.open(H / 'anchor.png').convert('RGBA'), F))
CYC = {k: GT.cycle(k, kp, 256)[1] for k in ('walk', 'run')}
def px(n):
    for k in CYC:
        if n.startswith(k): return CYC[k][int(n[len(k)]) - 1]
    return M.solve(M.POSES[F][n], P)
def go(job):
    c, seed = job.split(':'); act, names = CLIPS[c]; out = H / 'clips' / f'{c}_s{seed}'; out.mkdir(parents=True, exist_ok=True)
    ints = [{**{k: q[k] for k in ('label', 'x', 'y')}, 'z_index': int(round(q.get('z_index', 0)))} for q in kp]
    r = pl.call('POST', '/animate-with-skeleton-v3', {'description': DESC, 'action': act, 'direction': 'east', 'view': 'side', 'first_frame': pl.b64(H / 'anchor.png'), 'first_frame_keypoints': ints,
        'keypoints': [M.to_kp(px(n), kp) for n in names], 'seed': int(seed)})
    if 'background_job_id' not in r: return job, str(r)[:300]
    print(job, r['background_job_id'], flush=True); x = pl.wait(r['background_job_id'], limit=560)
    with lock: open(H.parent / 'ledger.jsonl', 'a').write(json.dumps({'stage': 3, 'what': f'{WHO} clip {job}', 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    if x['status'] != 'completed': return job, str(x)[:300]
    for i, (n, im) in enumerate(zip(names, x['last_response']['images'])): pl.save(im, out / f'{i:02d}_{n}.png')
    return job, x.get('usage'), len(x['last_response']['images'])
if __name__ == '__main__':
    jobs = [a for a in sys.argv[2:] if ':' in a]; print({c: len(n) for c, (_, n) in CLIPS.items()})
    if '--send' in sys.argv:
        with ThreadPoolExecutor(6) as e:
            for z in e.map(go, jobs): print(z)
