"""Malcor pose clips: python3 clips.py <clip>:<seed> ... (3 generations up to 14 frames, 4 for 15). Staff = two extra joints on the far (LEFT) hand."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
from prop_clip import PARENT
kp=json.load(open('kp.json'))
DESC=("tall heavy king in black plate armour with gold trim, black hood with gold edge and violet lining, smooth gold face mask in profile, raised gold ribs on the breastplate, long pleated black armoured skirt with gold hem, black armoured boots, "
"long black cape with gold brocade border behind him, both black gauntlets clenched tight in gripping fists, empty hands, no weapon, bare hood with nothing on top")
C={'oneA':(1,'armoured king striking with heavy arm swings, clenched empty fists, both feet on the ground','jabWind,jabWind,jab,jab,backhand,backhand,riseHit,riseHit,swingWind,swingWind,drive,drive,exile,exile'),
'twoA':(1,'armoured king with both clenched fists together in front of him, swinging both arms in huge crushing overhead blows, empty hands','smashWind,smashWind,smash,smash,collapseWind,collapseWind,collapseHit,collapseHit,collapseRest,gravemark,gravemark,exileWind,dive,dive')}
side=lambda n:'near' if n.startswith('RIGHT') else 'far' if n.startswith('LEFT') else 'mid'
NP=lambda k:[z for z in k if not z['label'].startswith('prop')] # no weapon joints: the mace is added by code
RIG=[{'name':n,'parent':p,'side':side(n),'estimate':n} for n,p in PARENT.items()]
def run(j):
    c,seed=j;stage,act,fr=C[c];fr=fr.split(',')
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':DESC,'action':act,'direction':'east','view':'side','first_frame':pl.b64('empty.png'),'first_frame_keypoints':NP(kp['anchor']),'keypoints':[NP(kp[n]) for n in fr],'rig':RIG,'template_id':'mannequin','seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    print(j,r['background_job_id'],flush=True);x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':stage,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])]
    with ThreadPoolExecutor(4) as e:
        for z in e.map(run,js): print(z,flush=True)
