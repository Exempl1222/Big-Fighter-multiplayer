"""Fetch a finished job whose poll was cut off, without paying again: python3 fetch.py <job id> <name> <stage> <what>"""
import sys,json
from pathlib import Path
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
j,n,st,what=sys.argv[1:];x=pl.wait(j,every=5,limit=75);print(x['status'],x.get('usage'))
if x['status']=='completed' and j not in open('ledger.jsonl').read():
    for i,im in enumerate(x['last_response']['images'],1): pl.save(im,f'{n}{i}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':int(st),'what':what,'job':j,'usage':x['usage']})+'\n')
