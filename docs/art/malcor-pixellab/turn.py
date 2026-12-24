"""Malcor facing the viewer and half-turned, from the approved side view (generate-8-rotations-v3). python3 turn.py <seed>"""
import sys,json;from pathlib import Path
seed=int(sys.argv[1]);sys.path.insert(0,'../../../tools/pixellab');import pl
r=pl.call('POST','/generate-8-rotations-v3',{'first_frame':pl.b64('empty.png'),'first_frame_direction':'east','no_background':True,'seed':seed,'description':'tall heavy king standing, black plate armour with gold trim, raised gold ribs on the breastplate, black hood with gold edge and violet lining, smooth gold face mask, long pleated black armoured skirt with gold hem, long black cape with gold border, empty hands, side view at eye level'})
print(r);x=pl.wait(r['background_job_id'],every=5);print(x['status'],x.get('usage'),str(x)[:300] if x['status']!='completed' else '')
d=Path(f'clips/turn_s{seed}');d.mkdir(parents=True,exist_ok=True)
for i,im in enumerate(x['last_response']['images']): pl.save(im,d/f'{i}.png')
open('ledger.jsonl','a').write(json.dumps({'stage':6,'what':f'8 rotations seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
