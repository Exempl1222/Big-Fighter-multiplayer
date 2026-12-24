"""Shield animation from shield/s2.png: hold loop and impact (animate-with-text-v3). python3 shield.py"""
import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'../../../tools/pixellab');import pl
A={'hold':('the oval shield stays exactly in place, only the green flames around its rim flicker and lick upward, the swirl in the centre turns slowly, looping',62,True),
'impact':('the oval shield stays in place and is struck hard from the right: a bright white-green flash and ripple spread from the centre, rim flames burst outward, then it settles',63,True)}
def go(k):
    a,seed,loop=A[k];f=pl.b64('shield/s2.png');q={'first_frame':f,'frame_count':4,'seed':seed,'no_background':True,'action':a}
    if loop: q['last_frame']=f
    r=pl.call('POST','/animate-with-text-v3',q)
    if 'background_job_id' not in r: return k,r
    open('jobs.log','a').write(json.dumps(['shield_'+k,seed,r['background_job_id']])+'\n');x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return k,str(x)[:400]
    for i,im in enumerate(x['last_response']['images']): pl.save(im,Path(f'shield/{k}_{i}.png'))
    open('ledger.jsonl','a').write(json.dumps({'stage':5,'what':'shield '+k,'job':r['background_job_id'],'usage':x['usage']})+'\n');return k,x['usage'],len(x['last_response']['images'])
with ThreadPoolExecutor(2) as e:
    for z in e.map(go,A): print(z)
