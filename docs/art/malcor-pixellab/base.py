"""Malcor stage 1: 8 base candidates at 168 px from the approved design H. halo = drawn in, bare = halo added by the build. Run from this folder."""
import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
LOOK=("Malcor, the final boss king: same character as the identity reference. Tall, broad, heavy man in black ceremonial plate. Deep black hood with a gold edge and violet lining, thin smooth gold face mask in exact profile, nose and chin pointing right. "
"Black breastplate with raised gold ribs and one violet gem, layered pointed black shoulder plates edged in gold, black gauntlets, long pleated black armoured skirt with gold hem split at the side so both armoured legs show, black armoured boots, long straight black cape behind him with a broad gold brocade border, ending at the ankle. ")
HALO={'halo':"A detached ring crown of long thick sharp gold spikes stands behind the hood like a black sun halo, seen whole. ",'bare':"Nothing above or behind the hood: no crown, no halo, no spikes on the head. The figure fills the full height of the image. "}
STAFF=("Weapon: a royal staff that is also a morning star: one thick straight black shaft with gold bands, topped by ONE big heavy solid gold ball covered in short thick pyramid spikes, bigger than his head; plain gold cap at the bottom end, no second head, no chain. "
"The hand in front of him grips it, planted upright on the floor well in front of the body, the ball at head height. The other arm hangs at his side, hand open. ")
POSE=("STRICT SIDE VIEW facing right: body turned a full 90 degrees, only one side of the chest seen, one shoulder in front of the other. Standing upright, regal, still, feet a little apart. Full body with boots inside the frame. "
"Bold dark outline, crisp pixel art, large clean shapes, bright gold trim along the edges. No fire, no glow, no smoke, no sparks, no effects, no ground, no shadow.")
SEED={'halo':71,'bare':72}
def go(k):
    r=pl.call('POST','/generate-image-v2',{'description':LOOK+HALO[k]+STAFF+POSE,'image_size':{'width':168,'height':168},'seed':SEED[k],'no_background':True,
     'reference_images':[{'image':pl.b64('design/r3_4.png'),'size':{'width':168,'height':168},'usage_description':'identity: same character, gold mask, hood, armour, skirt and cape; the weapon head changes to a spiked ball'}],
     'style_image':{'image':pl.b64('../pyra-pixellab/base/style.png'),'size':{'width':168,'height':168},'usage_description':'pixel size, outline weight, shading and side view only'}})
    if 'background_job_id' not in r: return k,r
    print(k,r['background_job_id'],flush=True);x=pl.wait(r['background_job_id'])
    if x['status']!='completed': return k,str(x)[:500]
    for i,im in enumerate(x['last_response']['images'],1): pl.save(im,f'base/{k}{i}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':1,'what':'base '+k,'job':r['background_job_id'],'usage':x.get('usage')})+'\n')
    return k,x.get('usage'),len(x['last_response']['images'])
if __name__=='__main__':
    n=max(len(LOOK+HALO[k]+STAFF+POSE) for k in SEED);print(n);assert n<=2000
    with ThreadPoolExecutor(2) as e:
        for z in e.map(go,SEED): print(z)
