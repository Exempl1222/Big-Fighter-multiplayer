"""Stage 4: walk and run skeletons (gait.py, malcor profile), both arms checked by mech.py -> cyc/{walk,run}_kp.json, cyc/geo.json, stage4.png, stage4.gif. Free.
cyc.py [dir with sprite_steps walk/run shots of the current puppet]"""
import json,math,sys
from pathlib import Path
ARG=sys.argv[1:];sys.argv=['x']
from PIL import Image,ImageDraw
sys.path.insert(0,'../../../tools/pixellab')
import gait,gait_motion as gm,pose,mech,swings
from mech import V,D
R=Path('../../..');kp=[z for z in json.load(open('kp.json'))['anchor'] if not z['label'].startswith('prop')];an=Image.open('anchor.png');ch=gait.char_def(R,'malcor');H=gait.body_h(an,'malcor')
sc=gait.game_scale(an,ch['rigScale'],'malcor');gait.configure('malcor',kp,H);Path('cyc').mkdir(exist_ok=True);DD={};GEO={}
# far fist from the neck, mace angle, how far they ride with the step (fist px, degrees), chest turn and its swing
CARRY={'walk':dict(L=(27,-20,-8),a=84,ride=1.5,tip=2,yaw=20,turn=7),'run':dict(L=(23,-11,-8),a=130,ride=2,tip=4,yaw=18,turn=11)}
for kind,sp in(('walk',ch['stats']['walkX']),('run',ch['stats']['runX'])):
    names,fr=gait.cycle(kind,kp,256);per,slip=gm.stance_travel(kind,fr);ticks=per*sc/sp;c=CARRY[kind];B=[];bad=[];K=[]
    for i,f in enumerate(fr):
        ph=i/8;q=dict(f);n=V(f['NECK'][0],-f['NECK'][1],0);hp=pose.mid(f);T=pose.ang(hp,f['NECK']);dn=lambda a,b:math.atan2(f['RIGHT '+b][0]-f['RIGHT '+a][0],-(f['RIGHT '+b][1]-f['RIGHT '+a][1]))
        ua,fa=dn('SHOULDER','ELBOW'),dn('ELBOW','ARM');yaw=c['yaw']-c['turn']*math.sin(ua)/math.sin(math.radians(30));F=mech.frame(T,yaw);sh=mech.shoulders(n,T,yaw)
        bob=math.cos(4*math.pi*(ph-.125));L=n+V(*c['L'])+V(0,-c['ride']*bob,0);a=c['a']-c['tip']*bob;d=D(a);J={}
        e,Pb,N,fi=mech.arm(sh['LEFT'],L,d,F,'LEFT');J['LEFT']=(sh['LEFT'],e,fi,N);bad+=[(names[i],'mace arm',x) for x in Pb]
        e=sh['RIGHT']+V(math.sin(ua),math.cos(ua),0)*mech.UA;fi=e+V(math.sin(fa),math.cos(fa),0)*mech.FA;_,Pb,N=mech.judge(sh['RIGHT'],e,fi,None,F,'RIGHT');J['RIGHT']=(sh['RIGHT'],e,fi,N);bad+=[(names[i],'free arm',x) for x in Pb]
        for S in J:
            s_,e_,f_,_=J[S];w=e_+(f_-e_)*(pose.FA/(pose.FA+pose.FIST))
            for l,v in(('SHOULDER',s_),('ELBOW',e_),('ARM',w)): q[f'{S} {l}']=(float(v[0]),float(-v[1]))
        b=dict(q=q,J=J,fist={'LEFT':J['LEFT'][2],'RIGHT':J['RIGHT'][2]},d=d,a=a,two=0,back=None,behind=kind=='run');B.append(b);K.append(gait.to_kp(q,kp,256))
        GEO[f'{kind}{i+1}']=dict(a=a,two=False,back=False,LEFT=[float(J['LEFT'][2][0]),float(-J['LEFT'][2][1])],RIGHT=[float(J['RIGHT'][2][0]),float(-J['RIGHT'][2][1])],q={k:[float(z) for z in v] for k,v in q.items()})
    json.dump(K,open(f'cyc/{kind}_kp.json','w'))
    lean=[90-pose.ang(pose.mid(b['q']),b['q']['NECK']) for b in B];arm=[math.degrees(math.atan2(b['J']['RIGHT'][1][0]-b['J']['RIGHT'][0][0],-(b['J']['RIGHT'][1][1]-b['J']['RIGHT'][0][1]))) for b in B];nose=[b['q']['NOSE'][1] for b in B]
    J=('LEFT LEG','RIGHT LEG','LEFT KNEE','RIGHT KNEE','LEFT ARM','RIGHT ARM','NOSE');jump=[max(math.dist(B[i]['q'][j],B[(i+1)%8]['q'][j]) for j in J) for i in range(8)]
    print(f"{kind}: step {per*4/H:.2f} x height, {ticks:.2f} ticks a frame, {60*30*2/(ticks*8):.0f} steps/min, lean {min(lean):.0f}..{max(lean):.0f}, free arm {min(arm):.0f}..{max(arm):.0f}, bob {(max(nose)-min(nose))*sc:.1f} game px, slip {max(map(abs,slip))*sc:.2f} game px a frame, 8->1 jump {jump[7]:.0f} (others {min(jump[:7]):.0f}..{max(jump[:7]):.0f}), step {per*sc:.1f} game px, joint problems {bad or 'none'}")
    im=[]
    for b in B: # halo behind, as on the finished frames
        o=60;w=Image.new('RGBA',(376,316));q=b['q'];A=pose.A;ha=pose.ang(q['NECK'],q['RIGHT EAR'])-pose.ang(A['NECK'],A['RIGHT EAR']);hd=pose.rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha)
        h=Image.new('RGBA',(120,120));h.alpha_composite(Image.open('parts/halo.png').convert('RGBA'),(20,20));w.alpha_composite(pose.crisp(h,ha),(round(q['RIGHT EAR'][0]+hd[0]+o-60),round(q['RIGHT EAR'][1]+hd[1]+o-60)));w.alpha_composite(swings.draw(b,(o,o),(376,316)));im.append(w)
    DD[kind]=dict(ticks=ticks,speed=sp,im=im,names=names)
json.dump(GEO,open('cyc/geo.json','w'))
s=Image.new('RGB',(8*300,2*300),(112,117,132));d=ImageDraw.Draw(s)
for r,k in enumerate(DD):
    d.line((0,r*300+292,2400,r*300+292),fill=(150,156,170),width=2)
    for i,im in enumerate(DD[k]['im']): z=im.crop((26,24,326,316));s.paste(z,(i*300,r*300),z);d.text((i*300+6,r*300+4),DD[k]['names'][i],fill='white',font_size=18)
s.save('stage4.png')
if ARG: # game scale x2, 30 fps: top = the real game today, bottom = the new skeleton over a floor scrolling at his speed
    W,h=430,320;out=[];z=sc*2
    pre={k:[im.resize((round(376*z),round(316*z))) for im in q['im']] for k,q in DD.items()}
    for t in range(92):
        im=Image.new('RGB',(W*2+6,h*2+6),(20,22,28));d=ImageDraw.Draw(im)
        for c,k in enumerate(DD):
            q=DD[k];n=30 if k=='walk' else 24;X=c*(W+6);sh=Image.open(f'{ARG[0]}/{k}_{t%n:02d}.png').convert('RGB')
            if t==0: print(k,'puppet shot',sh.size)
            im.paste(sh.resize((840,600)).crop((205,130,205+W,130+h)),(X,0));d.text((X+8,5),f'{k.upper()}: in the game today',fill='white',font_size=18,stroke_width=2,stroke_fill='black')
            f=pre[k][int(t/q['ticks'])%8];cell=Image.new('RGB',(W,h),(108,118,128));e=ImageDraw.Draw(cell);g=h-26;e.rectangle((0,g,W,h),fill=(70,78,86));off=t*q['speed']*2
            for x in range(-1,9): e.line([(x*60-off%60,g),(x*60-off%60-12,h)],fill=(150,158,166),width=2)
            cell.paste(f,(W//2-round((60+118)*z),g-round(308*z)),f);im.paste(cell,(X,h+6));d.text((X+8,h+11),f'{k.upper()}: new skeleton',fill='white',font_size=18)
        out.append(im.quantize(72,dither=0))
    out[0].save('stage4.gif',save_all=True,append_images=out[1:],duration=33,loop=0);im.save('/tmp/claude-0/s/148456479969/scratchpad/m0/g.png')
