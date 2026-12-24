import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
R=Path('/home/user/Big-Fighter-multiplayer');sys.path.insert(0,str(R/'tools/pixellab'))
import pl
sab=Image.open(R/'assets/vendor/pixellab-sable/idle_1.png').convert('RGBA').crop((38,84,206,252));sab.save('base/style.png')
old=Image.open(R/'assets/characters/tide/frames/idle.png').convert('RGBA');ref=Image.new('RGBA',(360,360));ref.alpha_composite(old,(95,8));ref.save('base/ref.png')
POSE=("Strict side view facing right, face in profile looking right. Full body, standing calm and relaxed, feet a small step apart, knees soft. "
"Both arms hang loosely a little away from the body with elbows slightly bent, the near forearm drifting forward at waist height. "
"Both hands OPEN and relaxed: flat palms, straight fingers together, never fists. Unarmed, holding nothing. "
"Bold dark outline, crisp pixel art. Calm, flowing, smooth curves. No water, no ice, no droplets, no glow, no effects, no motion trails, no ground, no shadow.")
D={'cur':("Tide, a young woman water healer. Long black braid down her back, warm tan skin. Deep blue wrap tunic to mid-thigh with white fur collar and cuffs and pale wave-pattern trim on the hem, "
"grey-green waist sash with a small tan pouch, loose pale blue-white trousers, grey wrapped forearms, soft grey boots, a long pale-blue cloth ribbon flowing from her upper back. "+POSE,
"Same character: identical face, braid, outfit and colours. Only the arms, hands and stance change."),
'orig':("Tide, a young woman water healer with an original design. Long black braid with a teal cord wound through it, warm tan skin. Deep blue asymmetric side-fastened tunic to mid-thigh with a plain smooth standing collar, "
"a clean solid teal border at the hem and no pattern, wide layered teal waist sash tied at the hip with two short hanging ends, loose pale blue-white trousers, white healer's linen wraps on the forearms, soft dark-blue boots, "
"one long pale-blue cloth ribbon flowing from her upper back. NO fur anywhere, NO collar fluff, NO wave pattern, NO pouch, NO bag, NO necklace. "+POSE,
"Reference only for the face, black braid, blue colour family, body proportions and long back ribbon. Do NOT copy the fur collar, fur cuffs, wave trim, pouch or necklace.")}
def go(a):
    k,seed=a;d,u=D[k]
    r=pl.call('POST','/generate-image-v2',{'description':d,'image_size':{'width':168,'height':168},'seed':seed,'no_background':True,
     'reference_images':[{'image':pl.b64('base/ref.png'),'size':{'width':360,'height':360},'usage_description':u}],
     'style_image':{'image':pl.b64('base/style.png'),'size':{'width':168,'height':168},'usage_description':'pixel size, outline weight and shading only'}})
    if 'background_job_id' not in r: return k,r
    open('jobs.log','a').write(json.dumps([k,seed,r['background_job_id']])+'\n')
    x=pl.wait(r['background_job_id'])
    if x['status']!='completed': return k,str(x)[:500]
    for i,im in enumerate(x['last_response']['images'],1): pl.save(im,f'base/{k}{i}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':1,'what':'base '+k,'job':r['background_job_id'],'usage':x.get('usage')})+'\n')
    return k,x.get('usage'),len(x['last_response']['images'])
with ThreadPoolExecutor(2) as e:
    for z in e.map(go,[('cur',41),('orig',42)]): print(z)
