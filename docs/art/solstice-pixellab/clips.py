"""Pose clips: python3 clips.py <clip>:<seed> ...  (4 generations per 15 frames). Clips are listed in C."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
kp=json.load(open('kp.json'));DESC=open('desc.txt').read().strip()
C={
'test':(1,'masked warrior in porcelain armour fighting with open hands, strong martial arts poses, both feet on the ground','punchHit,punchHit,emberCross,pushPalms,pushGather,castUp,uppercutHit,holdOverhead,powerBurst,groundRaise,hurt,crouch,recoverLow,cinderSweep,dive'),
'fire':(1,'masked warrior in porcelain armour striking with her far orange armoured arm, open hands','emberCross,emberCross,uppercutHit,uppercutHit,castUp,castUp,groundRaise,powerBurst,holdOverhead,cinderSweep,cinderSweep,recoverLow,crouch,crouch'),
}
FIRE={'fire'} # clips that start from the frame with the far arm forward in orange
def run(j):
    c,seed=j;stage,act,fr=C[c];desc=DESC;fr=fr.split(',')
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':desc,'action':act,'direction':'east','view':'side','first_frame':pl.b64('base/anchor_fire.png' if c in FIRE else 'anchor.png'),'first_frame_keypoints':kp['emberCross' if c in FIRE else 'anchor'],'keypoints':[kp[f] for f in fr],'seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':stage,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])]
    with ThreadPoolExecutor(8) as e:
        for z in e.map(run,js): print(z,flush=True)
