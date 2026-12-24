import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
R=Path('/home/user/Big-Fighter-multiplayer');sys.path.insert(0,str(R/'tools/pixellab'))
import pl,from_frames as ff
ff.AIR_Y=round(248-(236-140)*155/200);ff.BODY_H=155;ff.FEET_Y=248
kp=json.load(open('test/old_kp.json'));Path('src').mkdir(exist_ok=True)
old=['recoverRaise','recoverLow','punchWind','dash','sweepKick','pushGather','fallBack','lying','crouch','holdOverhead','throwRelease','jumpRise','jumpFall']
kael=['punchHit','slashWide','spreadArms','handsToHead','dive','getup1','getup2','getup3','tuck']
def e(j):
    n,src=j
    if src=='tide': im=ff.compose('tide',n)
    elif src=='anchor': im=Image.open('anchor.png')
    else:
        k=Image.open(R/f'assets/vendor/pixellab-kael/{n}_1.png').convert('RGBA');f=155/159
        k2=k.resize((round(256*f),)*2,Image.LANCZOS);im=Image.new('RGBA',(256,256));im.paste(k2,(round(128-128*f),round(248-248*f)))
    im.save(f'src/{n}.png');r=pl.call('POST','/estimate-skeleton',{'image':pl.b64(f'src/{n}.png')});return n,r
js=[(n,'tide') for n in old]+[(n,'kael') for n in kael]+[('anchor','anchor')];c=0
with ThreadPoolExecutor(6) as ex:
    for n,r in ex.map(e,js):
        if 'keypoints' not in r: print('FAIL',n,r);continue
        kp[n]=ff.kp_clean(r['keypoints']);c+=r['usage']['generations']
for k in kp: kp[k]=ff.kp_clean(kp[k])
json.dump(kp,open('kp.json','w'));json.dump(kp['anchor'],open('anchor_kp.json','w'))
open('ledger.jsonl','a').write(json.dumps({'stage':2,'what':f'{len(js)} skeleton estimates','usage':{'generations':round(c,1)}})+'\n');print(c)
ns=[j[0] for j in js];ff.overlay([Image.open(f'src/{n}.png').convert('RGBA') for n in ns],[kp[n] for n in ns],ns,'src/overlay.png')
