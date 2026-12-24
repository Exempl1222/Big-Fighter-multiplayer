import sys,json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw
R=Path('/home/user/Big-Fighter-multiplayer');sys.path.insert(0,str(R/'tools/pixellab'))
import pl
O=Path(__file__).parent/'g1'
sab=Image.open(R/'assets/vendor/pixellab-sable/idle_1.png').convert('RGBA').crop((38,84,206,252));sab.save(O/'style.png')
c=Image.open(O.parent/'crop.png').convert('RGB');d=ImageDraw.Draw(c);g=c.getpixel((215,300));print(g)
d.rectangle((0,0,79,97),fill=g);d.rectangle((0,200,24,300),fill=g);d.rectangle((0,30,12,60),fill=g);d.rectangle((192,85,227,275),fill=g)
d.polygon([(5,328),(64,340),(64,372),(5,352)],fill=g)
d.polygon([(100,366),(178,378),(174,412),(98,386)],fill=(75,68,55));d.polygon([(177,380),(206,398),(206,420),(177,412)],fill=g)
w=round(c.width*340/c.height);c=c.resize((w,340),Image.LANCZOS)
ref=Image.new('RGB',(360,360),g);ref.paste(c,((360-w)//2,10));ref.save(O/'ref.png')
if '--go' not in sys.argv: sys.exit()
def desc(string):
    return ("Wren, a young forest archer. Short tousled brown hair, pointed ears, green hooded tunic (hood down) in warm moss green #4f8a3c with straw-gold #d8c58a trim, short green cloak behind the back, "
"brown leather vest with crossed chest straps, cream undersleeves, brown leather bracers, dark olive-brown trousers, brown boots with folded cuffs, quiver of arrows on the back, thin wooden flute tucked in the belt at the hip. "
"Strict side view facing right, face in profile looking right. Full body, light springy fighting stance: feet apart, knees soft, weight on the back foot, ready to step away. "
"The far arm reaches forward at waist height and its fist grips the middle of ONE wooden recurve bow, held upright in front of the body, both bow tips clearly visible, bow about half as tall as the archer, clear of the legs. "
"The near arm is bent with an empty relaxed hand near the hip, clear of the chest. "
+("A thin taut bowstring joins the two bow tips. " if string else "The bow is a bare curved wooden limb with NO bowstring at all: no string, no line, empty air between the two tips. ")
+"No bow on the back, no arrow in the hands. Bold dark outline, crisp pixel art. No glow, no effects, no motion trails, no ground, no shadow.")
def go(a):
    k,string,seed=a
    r=pl.call('POST','/generate-image-v2',{'description':desc(string),'image_size':{'width':168,'height':168},'seed':seed,'no_background':True,
     'reference_images':[{'image':pl.b64(O/'ref.png'),'size':{'width':360,'height':360},'usage_description':'Same character: identical face, short brown hair, pointed ears, outfit and colours. Only the stance changes, and the bow is in the front hand.'}],
     'style_image':{'image':pl.b64(O/'style.png'),'size':{'width':168,'height':168},'usage_description':'pixel size, outline weight and shading only'}})
    if 'background_job_id' not in r: return k,r
    x=pl.wait(r['background_job_id'])
    open(O.parent/'ledger.jsonl','a').write(json.dumps({'stage':1,'what':'anchor '+k,'job':r['background_job_id'],'status':x['status'],'usage':x.get('usage')})+'\n')
    if x['status']!='completed': return k,str(x)[:500]
    for i,im in enumerate(x['last_response']['images'],1): pl.save(im,O/f'{k}{i}.png')
    return k,x.get('usage'),len(x['last_response']['images'])
with ThreadPoolExecutor(2) as e:
    for z in e.map(go,[('n',False,51),('s',True,52)]): print(z)
