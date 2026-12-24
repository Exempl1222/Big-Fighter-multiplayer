import sys,json
sys.path.insert(0,'/home/user/Big-Fighter-multiplayer/tools/pixellab')
import pl
from PIL import Image,ImageDraw
# inpaint.py name src x0 y0 x1 y1 desc
n,src,x0,y0,x1,y1,desc=sys.argv[1:]
m=Image.new('RGB',(256,256));ImageDraw.Draw(m).rectangle((int(x0),int(y0),int(x1),int(y1)),fill='white');m.save(f'inp/{n}_mask.png')
o=lambda p:{'image':pl.b64(p),'size':{'width':256,'height':256}}
r=pl.call('POST','/inpaint-v3',{'description':desc,'inpainting_image':o(src),'mask_image':o(f'inp/{n}_mask.png'),'seed':7,'no_background':True})
if 'background_job_id' not in r: sys.exit(str(r))
x=pl.wait(r['background_job_id'],every=4);print(x['status'],x.get('usage'))
l=x['last_response'];im=l.get('images') or [l['image']]
pl.save(im[0],f'inp/{n}.png');open('ledger.jsonl','a').write(json.dumps({'stage':3,'what':'inpaint '+n,'job':r['background_job_id'],'usage':x['usage']})+'\n')
a=Image.open(src).convert('RGBA');b=Image.open(f'inp/{n}.png').convert('RGBA');print(b.size)
bx=(int(x0)-25,int(y0)-25,int(x1)+25,int(y1)+25);s=Image.new('RGBA',(1100,520),(110,120,130,255))
for i,q in enumerate((a,b)): c=q.crop(bx);z=500/max(c.size);c=c.resize((int(c.width*z),int(c.height*z)),0);s.alpha_composite(c,(i*550,10))
s.save(f'inp/{n}_cmp.png')
