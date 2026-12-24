"""Stage 6: draw the approved walk and run. python3 cycgen.py walk:81 run:81 ... Frames 7 and 8 go first as warm-up (dropped). 3 generations each."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
A=sys.argv[1:];import clips
from clips import pl,NP,RIG
D=clips.DESC
ACT={'walk':(D.replace('long black cape with gold brocade border behind him','long heavy black cape with gold brocade border hanging straight down his back, swaying slightly'),'armoured king walking slowly and heavily forward, upright and regal, the far fist held up in front of his chest, the near arm swinging at his side'),
'run':(D.replace('long black cape with gold brocade border behind him','long heavy black cape with gold brocade border streaming out behind him'),'armoured king running forward with long heavy strides, leaning forward, the far fist held near his collar, the near arm pumping')}
def run(j):
    k,seed=j;f=json.load(open(f'cyc/{k}_kp.json'));o=[6,7]+list(range(8));d,a=ACT[k]
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':d,'action':a,'direction':'east','view':'side','first_frame':pl.b64('empty.png'),'first_frame_keypoints':NP(clips.kp['anchor']),'keypoints':[f[i] for i in o],'rig':RIG,'template_id':'mannequin','seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    p=Path(f'clips/{k}_s{seed}');p.mkdir(parents=True,exist_ok=True)
    for n,(i,im) in enumerate(zip(o,x['last_response']['images'])): pl.save(im,p/(f'{i+1:02d}_{k}{i+1}.png' if n>1 else f'warm{i+1}.png'))
    open('ledger.jsonl','a').write(json.dumps({'stage':6,'what':f'cycle {k} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n');return j,x['usage']['generations']
if __name__=='__main__':
    with ThreadPoolExecutor(4) as e:
        for z in e.map(run,[(a.split(':')[0],int(a.split(':')[1])) for a in A]): print(z,flush=True)
