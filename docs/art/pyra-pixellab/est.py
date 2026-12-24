"""Pose skeletons for Pyra: her Gemini frames laid on the 256 canvas (ground y=248, soles y=230 when hovering), read with
/estimate-skeleton (0.1 each). Writes kp_raw.json. python3 est.py <base png> [pose=frame ...]"""
import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl,from_frames as ff
SOLE,GROUND=230,248
def anchor(base):
    im=Image.open(base).convert('RGBA');b=im.getbbox();o=Image.new('RGBA',(256,256))
    o.alpha_composite(im.crop(b),(128-round((b[0]+b[2])/2-b[0])+0,SOLE-(b[3]-b[1])));return o,b[3]-b[1]
OLD=json.loads((R/'data/frames/pyra.json').read_text())['frames'] if not Path('old_frames.json').exists() else json.load(open('old_frames.json'))
def compose(frame,h,art=None):
    s=h/349;f=OLD[frame];im=Image.open((art or Path('src_old'))/f'{frame}.png').convert('RGBA')
    im=im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS);b=im.getbbox()
    floor=frame in('hurt','lying','getup1');o=Image.new('RGBA',(256,256))
    im=im.crop((0,0,im.width,b[3]));o.alpha_composite(im,(round(128-f['anchor'][0]*s),(GROUND if floor else SOLE)-im.height));return o
if __name__=='__main__':
    a,h=anchor(sys.argv[1]);a.save('anchor.png');Path('src').mkdir(exist_ok=True)
    kp=json.load(open('kp_raw.json')) if Path('kp_raw.json').exists() else {}
    js=[('anchor',None)]+[tuple(x.split('=')) for x in sys.argv[2:]]
    js=[j for j in js if j[0] not in kp]
    def e(j):
        n,f=j;im=a if f is None else compose(f,h);im.save(f'src/{n}.png')
        for t in range(3):
            r=pl.call('POST','/estimate-skeleton',{'image':pl.b64(f'src/{n}.png')})
            if 'keypoints' in r: return n,r
        return n,r
    c=0
    with ThreadPoolExecutor(6) as ex:
        for n,r in ex.map(e,js):
            if 'keypoints' not in r: print('FAIL',n,r);continue
            kp[n]=ff.kp_clean(r['keypoints']);c+=r['usage']['generations']
    json.dump(kp,open('kp_raw.json','w'));open('ledger.jsonl','a').write(json.dumps({'stage':2,'what':f'{len(js)} skeleton estimates','usage':{'generations':round(c,1)}})+'\n');print('spent',round(c,1),'body',h)
