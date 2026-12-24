import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'/home/user/Big-Fighter-multiplayer/tools/pixellab')
import pl
from PIL import Image,ImageDraw
kp=json.load(open('anchor_kp.json'));D=open('desc.txt').read().strip()
def go(j):
    k,seed=j;f=json.load(open(f'gait/{k}_kp.json'));fr=f[6:8]+f
    r=pl.call('POST','/animate-with-skeleton-v3',{'description':D,'action':{'walk':'calm gliding walk, open relaxed hands','run':'smooth flowing run, open hands'}[k],'direction':'east','view':'side','first_frame':pl.b64('anchor.png'),'first_frame_keypoints':kp,'keypoints':fr,'seed':seed})
    if 'background_job_id' not in r: return k,r
    x=pl.wait(r['background_job_id'],every=4)
    if x['status']!='completed': return k,str(x)[:300]
    d=Path(f'cyc/{k}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,im in enumerate(x['last_response']['images']): pl.save(im,d/(f'w{i}.png' if i<2 else f'{k}_{i-1}.png'))
    open('ledger.jsonl','a').write(json.dumps({'stage':5,'what':f'{k} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return k,x['usage']
js=[(a.split(':')[0],int(a.split(':')[1])) for a in sys.argv[1:]]
with ThreadPoolExecutor(4) as e: print(list(e.map(go,js)))
s=Image.new('RGB',(8*290,len(js)*330),(110,120,130));d=ImageDraw.Draw(s)
for r,(k,sd) in enumerate(js):
    for i in range(8):
        im=Image.open(f'cyc/{k}_s{sd}/{k}_{i+1}.png').convert('RGBA').crop((32,64,224,256)).resize((320,320),0);s.paste(im,(i*290-15,r*330+8),im);d.text((i*290+4,r*330+2),f'{k}{i+1} s{sd}',font_size=16)
s.save('cyc/sheet.png')
