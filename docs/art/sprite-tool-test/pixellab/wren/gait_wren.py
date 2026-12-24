"""Wren walk and run mockups: body from gait.py, the bow hung from the held hand at a fixed angle. Free."""
import sys,json,math
sys.path.insert(0,'tools/pixellab')
import gait
from PIL import Image,ImageDraw
kp=json.load(open('/tmp/claude-0/s/293247903121/scratchpad/g4/anchor_kp.json'));A=Image.open('/tmp/claude-0/s/293247903121/scratchpad/g4/anchor.png').convert('RGBA')
ch=json.load(open('data/characters/wren.json'));sp={'walk':ch['stats']['walkX'],'run':ch['stats']['runX']}
bb=A.getchannel('A').getbbox();H=248-104   # head to foot, not the bow tip
gait.configure('wren',kp,H,256);sc=88*.98/H
TOPO,BOTO=(156-165,99-159),(152-165,217-159);BOW={'walk':32,'run':84}
SHIFT=-14;PUMP={'walk':0,'run':9}   # the bow dips and lifts with the pumping arm
import gait_motion as gm
def rot(v,d): c,s=math.cos(math.radians(d)),math.sin(math.radians(d));return v[0]*c-v[1]*s,v[0]*s+v[1]*c
out={}
for kind in('walk','run'):
    names,fr=gait.cycle(kind,kp,256);per,slip=gm.stance_travel(kind,fr)
    ms=per*sc/sp[kind]*1000/30
    for i,f in enumerate(fr):
        for k in f:f[k]=(f[k][0]+SHIFT,f[k][1])
        h=f['LEFT ARM'];g=(h[0]+4,h[1]+2)
        for n,o in(('prop top',TOPO),('prop bottom',BOTO)):
            r=rot(o,BOW[kind]+PUMP[kind]*math.cos(2*math.pi*i/8));f[n]=(g[0]+r[0],g[1]+r[1])
    hy=[f['NECK'][1] for f in fr];hx=[f['LEFT ARM'] for f in fr]
    print(kind,'step/height %.2f'%(per*4/H),'game px/frame %.1f'%(per*sc),'ms %.0f'%ms,'steps/min %.0f'%(2/(ms*8/1000)*60),'bob %.1f%%'%((max(hy)-min(hy))/H*100),'slip',max(map(abs,slip)),
      'x range',round(min(v[0] for f in fr for v in f.values())),round(max(v[0] for f in fr for v in f.values())),'bow low',round(max(f['prop bottom'][1] for f in fr)))
    def fig(f,ghost=True,label=''):   # the bow is in the far hand, so it passes behind the body
        im=gait.draw({k:v for k,v in f.items() if 'prop' not in k},256,None,label)
        bg=Image.new('RGBA',im.size,(52,55,66,255));d=ImageDraw.Draw(bg);d.line([(0,248),(256,248)],fill=(120,125,140))
        t,b,h=f['prop top'],f['prop bottom'],(f['LEFT ARM'][0]+4,f['LEFT ARM'][1])
        pts=[((1-u)**2*t[0]+2*u*(1-u)*(2*h[0]-(t[0]+b[0])/2)+u*u*b[0],(1-u)**2*t[1]+2*u*(1-u)*(2*h[1]-(t[1]+b[1])/2)+u*u*b[1]) for u in [i/14 for i in range(15)]]
        d.line(pts,fill=(170,110,60),width=4);d.line([t,b],fill=(235,225,190))
        m=Image.new('L',im.size);m.putdata([0 if p[:3] in((52,55,66),(120,125,140)) else 255 for p in im.get_flattened_data()]);bg.paste(im,(0,0),m);return bg
    out[kind]=dict(fr=fr,im=[fig(f,label=n) for f,n in zip(fr,names)],bare=[fig(f) for f in fr],per=per,ms=ms)
    json.dump({n.split()[0]:{k:list(v) for k,v in f.items()} for f,n in zip(fr,names)},open(f'/tmp/claude-0/s/293247903121/scratchpad/g4/{kind}_px.json','w'))
sh=Image.new('RGB',(2048,512))
for r,k in enumerate(out):
    for i,im in enumerate(out[k]['im']): sh.paste(im.convert('RGB'),(i*256,r*256))
sh.save('/tmp/claude-0/s/293247903121/scratchpad/g4/mockup.png')
# game-speed GIF: in place, and moving so skating shows; 30 fps ticks
bg=(52,55,66);W=900;fs=[]
for t in range(120):
    im=Image.new('RGB',(256+W+10,532),(30,32,40));d=ImageDraw.Draw(im)
    for r,(k,o) in enumerate(out.items()):
        y=r*266+10;fi=int(t*1000/30//o['ms']);im.paste(o['bare'][fi%8].convert('RGB'),(0,y))
        st=Image.new('RGB',(W,256),bg);sd=ImageDraw.Draw(st);sd.line([(0,248),(W,248)],fill=(120,125,140))
        for m in range(0,W,32): sd.line([(m,248),(m,254)],fill=(120,125,140))
        f=o['bare'][fi%8].convert('RGB');m=Image.new('L',f.size);m.putdata([255 if p not in(bg,(120,125,140)) else 0 for p in f.get_flattened_data()])
        st.paste(f,(int(fi*o['per']%(W+256)-256),0),m);im.paste(st,(266,y));d.text((4,y+2),k+' at game speed',fill='white')
    fs.append(im.quantize(64))
fs[0].save('/tmp/claude-0/s/293247903121/scratchpad/g4/motion.gif',save_all=True,append_images=fs[1:],duration=33,loop=0)
