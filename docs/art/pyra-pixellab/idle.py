"""Hover idle loop from the base with animate-with-text-v3 (first = last frame). python3 idle.py <seed>"""
import sys,json
from pathlib import Path
sys.path.insert(0,'../../../tools/pixellab');import pl
seed=int(sys.argv[1]);a=pl.b64('anchor.png')
r=pl.call('POST','/animate-with-text-v3',{'first_frame':a,'last_frame':a,'frame_count':6,'seed':seed,'no_background':True,'action':'hovering calmly in the air, standing pose unchanged, the long coat tail sways gently in a slow breeze and settles back, hair tips waver slightly, body, arms and legs keep still, no effects'})
if 'background_job_id' not in r: sys.exit(str(r))
open('jobs.log','a').write(json.dumps(['idle_text',seed,r['background_job_id']])+'\n');x=pl.wait(r['background_job_id'],every=5)
if x['status']!='completed': sys.exit(str(x)[:400])
d=Path(f'clips/idletext_s{seed}');d.mkdir(exist_ok=True)
for i,im in enumerate(x['last_response']['images']): pl.save(im,d/f'{i:02d}_idle.png')
open('ledger.jsonl','a').write(json.dumps({'stage':3,'what':f'idle loop seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n');print('idle',x['usage'],len(x['last_response']['images']))
