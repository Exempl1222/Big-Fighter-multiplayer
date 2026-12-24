"""Pyra stage 1: 8 base candidates at 168 px (4 in the lineup's colours, 4 brighter). Run from this folder."""
import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
LOOK=("Pyra, a young woman fire mage who floats in the air, fierce and controlled. Short messy dark-green hair with flame-shaped tufts standing up on top and brighter green tips, "
"warm fair skin, stern profile. Slim emerald-green long coat with a high stand-up collar, gold trim along the front edge and hem, bell sleeves, gold belt clasp, the long coat tail swept back behind her legs; slim dark-green trousers, brown ankle boots. ")
POSE=("Strict side view facing right, face in profile looking right. Full body, hovering weightless: upright, both legs hanging straight down close together, toes pointing down, feet not standing on anything. "
"The near arm hangs loosely, slightly forward of the body, elbow a little bent, the far arm slightly forward at waist height. "
"Both hands OPEN and relaxed: flat palms, fingers straight together, never fists. Unarmed, holding nothing. "
"Bold dark outline, crisp pixel art. No fire, no flames in the hands, no sparks, no glow, no magic, no effects, no motion trails, no ground, no shadow.")
D={'line':(LOOK+"Exact colours of the reference: deep emerald coat, muted gold trim, dark hair with green tips. "+POSE,71),
'bright':(LOOK+"Colours brighter than the reference so she reads clearly at small size: vivid saturated emerald-green coat with light green highlights, wide bright yellow-gold trim on the coat edge, hem, collar and cuffs, bright green hair tips. "+POSE,72)}
def go(k):
    d,seed=D[k]
    r=pl.call('POST','/generate-image-v2',{'description':d,'image_size':{'width':168,'height':168},'seed':seed,'no_background':True,
     'reference_images':[{'image':pl.b64('base/ref_lineup.png'),'size':{'width':360,'height':360},'usage_description':'identity: same character, face, hair shape, outfit and floating legs'}],
     'style_image':{'image':pl.b64('base/style.png'),'size':{'width':168,'height':168},'usage_description':'pixel size, outline weight and shading only'}})
    if 'background_job_id' not in r: return k,r
    open('jobs.log','a').write(json.dumps([k,seed,r['background_job_id']])+'\n')
    x=pl.wait(r['background_job_id'])
    if x['status']!='completed': return k,str(x)[:500]
    for i,im in enumerate(x['last_response']['images'],1): pl.save(im,f'base/{k}{i}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':1,'what':'base '+k,'job':r['background_job_id'],'usage':x.get('usage')})+'\n')
    return k,x.get('usage'),len(x['last_response']['images'])
if __name__=='__main__':
    assert all(len(d)<=2000 for d,_ in D.values())
    with ThreadPoolExecutor(2) as e:
        for z in e.map(go,D): print(z)
