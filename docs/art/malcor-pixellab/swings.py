"""Malcor's hits as 3D skeletons, checked by mech.py. python3 swings.py <sheet.png> [swing.gif]
Each pose: t torso, yaw chest turn to the viewer, L = far fist (bottom of the handle, never lets go), a = direction of the mace head, two = near fist joins above it,
R = near fist when free. Points are from the neck, (forward, up, towards the viewer), in canvas pixels."""
import sys,math,random,numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image,ImageDraw
import pose,mech
from mech import V,D
LG=lambda n:{k:v for k,v in pose.SPEC[n].items() if k in('nl','fl','plant','h','g','rot','lay')}
P={
'jab1 ready':dict(LG('jabWind'),t=94,yaw=25,L=(28,-16,-8),a=84,R=(10,-4,18)),
'jab2 HIT':dict(LG('jab'),t=76,yaw=-35,L=(27,-18,-14),a=80,R=(56,-4,4)),
'elbow1 ready':dict(LG('jabWind'),t=94,yaw=25,L=(28,-16,-8),a=84,R=(12,-10,18)),
'elbow2 HIT':dict(LG('jab'),t=70,yaw=-40,L=(24,-18,-14),a=80,R=(14,-2,2),E=(32,0,8)),
'butt1 ready':dict(LG('backWind'),t=96,yaw=-10,L=(12,0,-6),a=128,R=(16,-24,22)),
'butt2 HIT':dict(LG('stepStrike'),t=68,yaw=35,L=(48,2,0),a=130,R=(6,-34,22)),
'smash1 wind':dict(LG('smashWind'),t=102,yaw=15,L=(4,38,0),a=150,two=1),
'smash2 hands lead':dict(LG('smashMid'),t=82,yaw=0,L=(26,26,0),a=108,two=1),
'smash3 HIT':dict(LG('smash'),t=50,yaw=-10,L=(32,-32,0),a=-10,two=1),
'smash4 follow':dict(LG('smash'),t=44,yaw=-20,L=(26,-42,0),a=-28,two=1),
'drive1 wind':dict(LG('swingWind'),t=98,yaw=55,L=(4,-10,10),a=124,two=1),
'drive2 hands lead':dict(LG('driveMid'),t=82,yaw=25,L=(24,-18,6),a=82,two=1),
'drive3 HIT':dict(LG('drive'),t=62,yaw=-10,L=(36,-24,0),a=10,two=1),
'exile1 wind':dict(LG('exileWind'),t=64,yaw=20,L=(12,-46,4),a=-38,two=1),
'exile2 lift':dict(LG('exileMid'),t=78,yaw=10,L=(30,-32,0),a=4,two=1),
'exile3 HIT':dict(LG('exile'),t=98,yaw=0,L=(34,6,0),a=62,two=1),
'sweep1 wind':dict(LG('gravemarkWind'),t=72,yaw=50,L=(6,-16,10),a=124,two=1),
'sweep2 HIT':dict(LG('gravemark'),t=50,yaw=-10,L=(32,-38,0),a=-8,two=1),
'collapse1 wind':dict(LG('collapseWind'),t=98,yaw=5,L=(14,40,0),a=104,two=1),
'collapse2 drop':dict(LG('collapseMid'),t=74,yaw=0,L=(30,20,0),a=72,two=1),
'collapse3 HIT':dict(LG('collapseHit'),t=50,yaw=-5,L=(28,-42,0),a=-22,two=1,floor=1),
'collapse4 spent':dict(LG('collapseRest'),t=58,yaw=0,L=(24,-44,0),a=-24,two=1,floor=1),
'dive1 wind':dict(LG('diveWind'),t=100,yaw=10,L=(2,38,0),a=145,two=1),
'dive2 HIT':dict(LG('dive'),t=52,yaw=-10,L=(32,-30,0),a=-8,two=1),
'guard':dict(LG('defend'),t=94,yaw=15,L=(24,-20,0),a=96,two=1),
'rise HIT':dict(LG('riseHit'),t=96,yaw=20,L=(38,14,-8),a=78,R=(-16,-40,22)),
'run attack HIT':dict(LG('lunge'),t=56,yaw=30,L=(46,-20,-6),a=20,R=(-34,-20,24)),
'hurt (gut)':dict(t=63,yaw=8,h=-8,nl=(-100,-122),fl=(-44,-100),L=(27,-32,-12),a=10,R=(9,-28,16)),
}
def build(s,L=None,yaw=None,a=None,q=None):
    L=V(*(s['L'] if L is None else L));yaw=s['yaw'] if yaw is None else yaw;a=s['a'] if a is None else a
    b=dict(pose.D0,p=(0,.5),**{k:v for k,v in s.items() if k in('t','h','nl','fl','plant','g','rot','lay')});q=q or pose.solve('x',b)
    n=V(q['NECK'][0],-q['NECK'][1],0);T=s['t']+s.get('rot',0);F=mech.frame(T,yaw);sh=mech.shoulders(n,T,yaw);d=D(a);J={};c=0;bad=[]
    fist={'LEFT':n+L};fist['RIGHT']=fist['LEFT']+d*mech.GAP if s.get('two') else n+V(*s['R'])
    for S in('LEFT','RIGHT'):
        on=(S=='LEFT' and not s.get('back')) or s.get('two');e,Pb,N,f=mech.arm(sh[S],fist[S],d if on else None,F,S,n+V(*s['E']) if S=='RIGHT' and 'E' in s else None);J[S]=(sh[S],e,f,N);bad+=[('far: ' if S=='LEFT' else 'near: ')+x for x in Pb]
        c+=mech.judge(sh[S],e,f,d if on else None,F,S)[0]+3*max(0,np.linalg.norm(f-fist[S])-.5)**2
    tip=fist['LEFT']+d*(94 if s.get('two') else 88);c2=0
    if s.get('back'): c2=0
    elif s.get('floor'): c2=.6*(tip[1]+246)**2
    elif tip[1]<-246: c2=4*(tip[1]+246)**2
    return dict(q=q,J=J,fist=fist,d=d,a=a,yaw=yaw,bad=bad,cost=c+c2,tip=tip,two=s.get('two',0),L=tuple(L),back=s.get('back'),T=T)
def tune(kv): # smallest move of hands, chest and mace that makes the pose comfortable
    n,s=kv;r=random.Random(1);x=np.array([*s['L'],s['yaw'],s['a']],float);x0=x.copy();w=np.array([.03,.03,.02,.006,.012]);f=lambda x:(lambda b:(b['cost']+float((w*(x-x0)**2).sum()),b))(build(s,x[:3],x[3],x[4]))
    best=f(x);k=1.
    for i in range(260):
        y=x+np.array([r.gauss(0,5),r.gauss(0,5),r.gauss(0,3),r.gauss(0,8),r.gauss(0,8)])*k;y[3]=max(-50,min(65,y[3]));v=f(y)
        if v[0]<best[0]: best,x=v,y
        else: k=max(.15,k*.992)
    return n,best[1]
NEAR,FAR=(255,150,60),(90,170,255)
def draw(b,o=(70,70),size=(430,330),k=1):
    im=Image.new('RGBA',size,(0,0,0,0));d=ImageDraw.Draw(im);q={a:(x+o[0],y+o[1]) for a,(x,y) in b['q'].items()};P2=lambda v:(v[0]+o[0],-v[1]+o[1])
    def limb(a,b_,w,c):
        d.line([a,b_],fill=(20,20,26),width=w+4)
        for z in(a,b_): d.ellipse((z[0]-w/2-2,z[1]-w/2-2,z[0]+w/2+2,z[1]+w/2+2),fill=(20,20,26))
        d.line([a,b_],fill=c,width=w)
        for z in(a,b_): d.ellipse((z[0]-w/2,z[1]-w/2,z[0]+w/2,z[1]+w/2),fill=c)
    dim=lambda c,f:tuple(int(x*f) for x in c)
    def mace():
        nonlocal im,d
        if b.get('back'): b['fist0']=V(b['q']['NECK'][0]-2,-b['q']['NECK'][1]-46,0) # strapped on his back
        m=Image.open('parts/mace.png').convert('RGBA');row=94 if b['two'] else 88;s=Image.new('RGBA',(240,240));s.alpha_composite(m,(120-16,120-row));s=pose.crisp(s,b['a']-90);x,y=P2(b.get('fist0',b['fist']['LEFT']));im.alpha_composite(s,(int(round(x))-120,int(round(y))-120)) if x>=120 and y>=120 else im.paste(Image.alpha_composite(im.crop((int(x)-120,int(y)-120,int(x)+120,int(y)+120)),s),(int(x)-120,int(y)-120));d=ImageDraw.Draw(im)
    def arm(S,c):
        sh,e,f,_=b['J'][S];limb(P2(sh),P2(e),9,dim(c,.75));limb(P2(e),P2(e+(f-e)*.8),8,c)
    def hand(S,c):
        x,y=P2(b['J'][S][2]);d.ellipse((x-7,y-7,x+7,y+7),fill=c,outline=(20,20,26),width=2)
    G=(150,152,165)
    limb(q['LEFT HIP'],q['LEFT KNEE'],11,dim(G,.6));limb(q['LEFT KNEE'],q['LEFT LEG'],9,dim(G,.6));x,y=q['LEFT LEG'];d.ellipse((x-6,y,x+15,y+9),fill=dim(G,.6))
    behind=b['fist']['LEFT'][0]<b['J']['LEFT'][0][0]+0 or b.get('back') or b.get('behind')
    if behind: mace()
    arm('LEFT',FAR)
    if behind: hand('LEFT',FAR)
    R,Lh=P2(b['J']['RIGHT'][0]),P2(b['J']['LEFT'][0]);hp=pose.mid(q);d.polygon([R,Lh,(hp[0]+9,hp[1]),(hp[0]-9,hp[1])],fill=(196,198,210),outline=(20,20,26));d.line([q['NECK'],hp],fill=(196,198,210),width=16)
    limb(q['RIGHT HIP'],q['RIGHT KNEE'],11,G);limb(q['RIGHT KNEE'],q['RIGHT LEG'],9,G);x,y=q['RIGHT LEG'];d.ellipse((x-6,y,x+15,y+9),fill=G)
    x,y=q['RIGHT EAR'];d.ellipse((x-13,y-15,x+14,y+15),fill=(60,62,74),outline=(20,20,26),width=2);x,y=q['NOSE'];d.ellipse((x-7,y-8,x+3,y+8),fill=(214,165,60))
    if not behind: mace();hand('LEFT',FAR)
    arm('RIGHT',NEAR);hand('RIGHT',NEAR);return im
def blend(j):
    m,n,u,a,b=j;u=u*u*(3-2*u) if not n.endswith('HIT') else u*u;mx=lambda p,r:p+(r-p)*u;q={k:tuple(mx(x,y) for x,y in zip(a['q'][k],b['q'][k])) for k in b['q']}
    s=dict(t=mx(P[m]['t'],P[n]['t']),two=P[m].get('two') and P[n].get('two'));L=tuple(mx(x,y) for x,y in zip(a['L'],b['L']));an=mx(a['a'],b['a'])
    if not s['two']:
        nk=lambda b:V(b['q']['NECK'][0],-b['q']['NECK'][1],0);s['R']=tuple(mx(x,y) for x,y in zip(a['fist']['RIGHT']-nk(a),b['fist']['RIGHT']-nk(b)))
    r=build(s,L,mx(a['yaw'],b['yaw']),an,q)
    if P[n].get('two') or P[m].get('two'): r['two']=1
    return draw(r),r['bad']
def top(b): # bird's eye: shoulder line, elbows and fists
    im=Image.new('RGBA',(104,104),(74,78,92,255));d=ImageDraw.Draw(im);n=V(b['q']['NECK'][0],0,0);T=lambda v:(34+(v[0]-n[0])*.75,46+v[2]*.95)
    d.line([T(b['J']['LEFT'][0]),T(b['J']['RIGHT'][0])],fill=(190,192,205),width=8);x,y=T(n);d.ellipse((x-7,y-7,x+7,y+7),fill=(60,62,74));d.line([T(b['fist']['LEFT']-b['d']*8),T(b['tip'])],fill=(222,176,78),width=3)
    for S,c in(('LEFT',FAR),('RIGHT',NEAR)):
        s,e,f,_=b['J'][S];d.line([T(s),T(e),T(f)],fill=c,width=4);x,y=T(f);d.ellipse((x-4,y-4,x+4,y+4),fill=c)
    return im
if __name__=='__main__':
    with ProcessPoolExecutor() as ex: B=dict(ex.map(tune,P.items()))
    import pickle;pickle.dump(B,open('/tmp/claude-0/s/148456479969/scratchpad/m0/swings.pkl','wb'))
    for n,b in B.items():
        s=P[n];N=b['J'];print(f"{n:18s} L{tuple(round(v) for v in b['L'])} yaw{b['yaw']:.0f} a{b['a']:.0f} tip{(b['tip'][0]-116)*.789:.0f} wrists {N['LEFT'][3]['wrist']:.0f}/{N['RIGHT'][3]['wrist'] if b['two'] else 0:.0f} twist {N['LEFT'][3]['twist']:.0f}/{N['RIGHT'][3]['twist']:.0f}",'OK' if not b['bad'] else b['bad'])
    w,h=430,330;c=6;W=Image.new('RGB',(c*w,-(-len(B)//c)*h),(112,117,132));dd=ImageDraw.Draw(W)
    for i,(n,b) in enumerate(B.items()): im=draw(b);x,y=i%c*w,i//c*h;W.paste(im,(x,y),im);t=top(b);W.paste(t,(x+w-108,y+30));dd.text((x+6,y+4),n+('' if not b['bad'] else '  FAIL'),fill='white',font_size=19)
    W.save(sys.argv[1])

    if len(sys.argv)>2: # the swings in motion, one third of game speed, every in-between frame checked as well
        A={'Jab, butt strike, Crown Breaker':[('jab1 ready',3),('jab2 HIT',3),('butt1 ready',4),('butt2 HIT',3),('smash1 wind',4),('smash2 hands lead',2),('smash3 HIT',2),('smash4 follow',3)],
         'Sceptre Drive':[('guard',4),('drive1 wind',4),('drive2 hands lead',2),('drive3 HIT',2)],'Exile':[('guard',4),('exile1 wind',4),('exile2 lift',2),('exile3 HIT',2)],
         'Collapse':[('guard',6),('collapse1 wind',8),('collapse2 drop',2),('collapse3 HIT',2),('collapse4 spent',5)]}
        jobs=[];TL={}
        for t,seq in A.items():
            TL[t]=[]
            for i,(n,k) in enumerate(seq):
                m,_=seq[i-1] if i else (n,0)
                for j in range(1,k*2+1): TL[t].append(len(jobs));jobs.append((m,n,j/(k*2),B[m],B[n]))
                TL[t]+=[len(jobs)-1]*(10 if n.endswith('HIT') else 5)
            TL[t]+=[TL[t][-1]]*12
        with ProcessPoolExecutor() as ex: R=list(ex.map(blend,jobs,chunksize=4))
        bad=[(j[0],j[1],round(j[2],2),r[1]) for j,r in zip(jobs,R) if r[1]];print(len(jobs),'in-between frames,',len(bad),'fail');[print(b) for b in bad[:12]]
        N=max(map(len,TL.values()));F=[]
        for i in range(N):
            W=Image.new('RGB',(2*430,2*330),(112,117,132));dd=ImageDraw.Draw(W)
            for c,(t,l) in enumerate(TL.items()): im=R[l[i%len(l)]][0];W.paste(im,(c%2*430,c//2*330),im);dd.text((c%2*430+8,c//2*330+5),t,fill=(255,222,120),font_size=19)
            F.append(W.quantize(64,dither=0))
        F[0].save(sys.argv[2],save_all=True,append_images=F[1:],duration=50,loop=0)
