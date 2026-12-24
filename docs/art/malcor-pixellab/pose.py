"""Malcor pose skeletons on the anchor's own bone lengths, staff as two extra joints. python3 pose.py <sheet.png>
Degrees: 0 forward, 90 up, -90 down, 180 back. t torso; f far arm (LEFT, holds the staff); n near arm (RIGHT, free); nl/fl near/far leg (thigh, shin).
p = (direction of the staff's HEAD end, grip as a fraction from the head end). two = near hand also on the staff at this fraction."""
import json,math,sys
from PIL import Image,ImageDraw
A0=json.load(open('kp_est.json'));Z={q['label']:int(round(q['z_index'])) for q in A0};A={q['label']:(q['x']*256,q['y']*256) for q in A0};L=list(A)
TOP0,BOT0=(164.5,124.),(158.5,182.);PL=math.dist(TOP0,BOT0);FIST=9
ang=lambda a,b:math.degrees(math.atan2(a[1]-b[1],b[0]-a[0]))
mid=lambda p:tuple((x+y)/2 for x,y in zip(p['LEFT HIP'],p['RIGHT HIP']))
AH=mid(A);TORSO=math.dist(A['NECK'],AH);T0=ang(AH,A['NECK']);UA,FA,TH,SH=22,23,35,31
D0=dict(n=(0,0),f=(0,0))
SPEC={
# one hand: quick hits
'jabWind':dict(t=96,n=(-168,-20),nl=(-104,-118),fl=(-66,-92),f=(-128,-118),p=(-160,.74)),
'jab':dict(t=68,n=(-20,-4),nl=(-138,-150),fl=(-30,-100),f=(-128,-118),p=(-160,.74)),
'backhand':dict(t=100,n=(16,34),nl=(-118,-132),fl=(-52,-92),f=(-128,-118),p=(-160,.74)),
'backWind':dict(t=94,n=(-34,122),nl=(-112,-126),fl=(-62,-92),f=(-128,-118),p=(-160,.74)),
'recoverOff':dict(t=88,n=(-52,-14),nl=(-112,-126),fl=(-60,-92),f=(-128,-118),p=(-160,.74)),
'riseHit':dict(t=96,f=(70,80),n=(-125,-110),nl=(-108,-124),fl=(-66,-90),p=(82,.8)),
# two hands: the big hits
'smashWind':dict(D0,t=108,H=(112,40),p=(168,0),e=('u','u'),nl=(-104,-120),fl=(-58,-86)),
'smash':dict(D0,t=44,H=(-34,40),p=(-34,0),nl=(-126,-148),fl=(-26,-106)),
'swingWind':dict(D0,t=100,H=(-150,16),p=(128,0),e=('d','b'),nl=(-98,-116),fl=(-60,-88)),
'drive':dict(D0,t=58,H=(-18,34),p=(4,0),nl=(-140,-152),fl=(-24,-106)),
'exile':dict(D0,t=100,H=(34,40),p=(58,0),nl=(-114,-128),fl=(-60,-90)),
'gravemark':dict(D0,plant=0,t=44,H=(-52,42),p=(-12,0),nl=(-98,-168),fl=(-14,-118)),
'collapseWind':dict(D0,t=100,H=(84,51),p=(96,0),e=('f','b'),nl=(-108,-120),fl=(-62,-88)),
'collapseHit':dict(D0,plant=0,t=44,H=(-30,42),p=(-40,0),floor=1,nl=(-92,-172),fl=(-8,-104)),
'collapseRest':dict(D0,plant=0,t=62,H=(-36,38),p=(-48,0),floor=1,h=26,nl=(-88,-172),fl=(-8,-100)),
'diveWind':dict(D0,plant=0,t=100,H=(106,40),p=(150,0),e=('u','u'),nl=(-110,-165),fl=(-40,-120),g=214),
'dive':dict(D0,plant=0,t=46,H=(-30,40),p=(-40,0),nl=(-128,-168),fl=(-62,-150),g=214),
# --- stage 2: everything else either phase uses ---
'defend':dict(D0,t=94,H=(-12,38),p=(98,0),nl=(-112,-126),fl=(-62,-92)),
'defendHit':dict(D0,t=108,H=(-2,32),p=(112,0),nl=(-104,-122),fl=(-54,-88)),
'hurt':dict(t=126,h=36,f=(-50,10),n=(-172,-120),nl=(-88,-116),fl=(-50,-88),p=(-20,.74)),
'recoverHigh':dict(t=84,f=(-62,-14),n=(-118,-72),nl=(-112,-126),fl=(-62,-92),p=(-24,.7)),
'recoverLow':dict(D0,t=64,H=(-56,42),p=(-38,0),nl=(-118,-140),fl=(-36,-102)),
'recoverRaise':dict(t=92,f=(-6,48),n=(-118,-80),nl=(-108,-124),fl=(-66,-92),p=(56,.75)),
'smashMid':dict(D0,t=74,H=(30,38),p=(56,0),nl=(-116,-132),fl=(-46,-94)),
'collapseMid':dict(D0,plant=0,t=70,H=(40,44),p=(28,0),nl=(-96,-160),fl=(-20,-106)),
'driveMid':dict(D0,t=76,H=(2,34),p=(64,0),nl=(-122,-138),fl=(-44,-96)),
'exileWind':dict(D0,plant=0,t=60,H=(-50,40),p=(-42,0),floor=1,nl=(-86,-154),fl=(-20,-112)),
'exileMid':dict(D0,t=76,H=(-34,36),p=(-4,0),nl=(-116,-134),fl=(-44,-96)),
'gravemarkWind':dict(D0,plant=0,t=68,H=(-140,18),p=(136,0),e=('d','b'),nl=(-92,-160),fl=(-18,-114)),
'castUp':dict(t=98,f=(-140,70),n=(-22,52),nl=(-106,-122),fl=(-68,-92),p=(128,.74)),
'cast':dict(t=80,f=(-140,70),n=(-16,6),nl=(-120,-134),fl=(-54,-92),p=(132,.72)),
'decreeWind':dict(t=98,f=(40,78),n=(-138,-30),nl=(-100,-112),fl=(-72,-92),p=(90,.8)),
'decree':dict(t=94,f=(-20,50),n=(-46,-2),nl=(-108,-122),fl=(-62,-90),p=(86,.74)),
'roarWind':dict(plant=0,t=58,h=24,f=(-80,20),n=(-140,-90),nl=(-88,-156),fl=(-20,-114),p=(58,.74)),
'roar':dict(t=110,h=26,f=(22,58),n=(168,128),nl=(-116,-126),fl=(-52,-84),p=(74,.78)),
'grabReach':dict(t=60,f=(-150,-168),n=(-22,16),nl=(-132,-148),fl=(-34,-98),p=(-176,.72)),
'palmPull':dict(t=108,f=(-64,20),n=(-128,34),nl=(-96,-114),fl=(-56,-88),p=(74,.74)),
'stepGather':dict(D0,plant=0,t=54,H=(-66,36),p=(14,0),nl=(-86,-156),fl=(-14,-114)),
'dash':dict(t=40,f=(-168,-176),n=(-160,-120),nl=(-150,-158),fl=(-10,-112),p=(172,.75)),
'stepStrike':dict(D0,t=64,H=(14,44),p=(30,0),nl=(-134,-146),fl=(-34,-100)),
'lunge':dict(t=52,f=(-96,20),n=(-172,-168),nl=(-146,-154),fl=(-18,-108),p=(6,.74)),
'crouch':dict(plant=0,t=58,f=(-62,14),n=(-84,-66),nl=(-86,-158),fl=(-16,-116),p=(74,.72)),
'jumpRise':dict(plant=0,t=84,f=(-50,34),n=(-128,-84),nl=(-86,-136),fl=(-14,-104),p=(74,.72),g=216),
'jumpApex':dict(plant=0,t=74,f=(-64,20),n=(-136,-70),nl=(-46,-140),fl=(4,-118),p=(66,.72),g=206),
'jumpFall':dict(plant=0,t=92,f=(-14,56),n=(-170,130),nl=(-104,-128),fl=(-58,-96),p=(82,.75),g=222),
'fallBack':dict(plant=0,t=96,f=(-24,20),n=(-150,-110),nl=(-70,-100),fl=(-40,-76),p=(20,.74),rot=48,lay=1),
'lying':dict(plant=0,t=88,h=0,f=(-100,-92),n=(-118,-104),nl=(-90,-94),fl=(-88,-98),p=(-94,.72),rot=90,lay=1),
'getup1':dict(plant=0,t=78,f=(-62,-20),n=(-150,-140),nl=(-40,-120),fl=(-74,-92),p=(-20,.72),rot=46,lay=1),
'getup2':dict(plant=0,t=66,f=(-58,-6),n=(-100,-80),nl=(-88,-174),fl=(2,-100),p=(88,.62)),
'getup3':dict(t=62,f=(-54,-10),n=(-104,-50),nl=(-108,-140),fl=(-30,-106),p=(86,.6)),
**{f'tuck{i+1}':dict(plant=0,t=46,h=40,f=(-128,-14),n=(-122,-8),nl=(18,-132),fl=(26,-126),p=(150,.92),rot=r,lay=1) for i,r in enumerate((-24,-96,-168,-240,-312))},
'holdOverhead':dict(t=94,f=(72,96),n=(104,86),nl=(-104,-118),fl=(-66,-92),p=(90,.7)),
'throwRelease':dict(t=66,f=(12,6),n=(-6,4),nl=(-128,-142),fl=(-40,-98),p=(0,.7)),
'handsToHead':dict(t=100,f=(-96,-10),n=(-48,84),nl=(-98,-108),fl=(-74,-92),p=(82,.72)),
'spreadArms':dict(t=92,h=14,f=(-46,24),n=(-64,16),nl=(-98,-110),fl=(-74,-92),p=(90,.7)),
'itemWind':dict(t=98,f=(-66,24),n=(-172,104),nl=(-108,-122),fl=(-62,-90),p=(80,.72)),
'itemHit':dict(t=74,f=(-128,-50),n=(-8,4),nl=(-124,-138),fl=(-48,-94),p=(-40,.6)),
'itemSlash':dict(t=62,f=(-150,-160),n=(-36,-24),nl=(-130,-146),fl=(-36,-98),p=(-168,.72)),
}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR')
def rot(v,a): a=math.radians(a);x,y=v;return(x*math.cos(a)+y*math.sin(a),-x*math.sin(a)+y*math.cos(a))
def go(o,a,l): a=math.radians(a);return(o[0]+l*math.cos(a),o[1]-l*math.sin(a))
def solve(name,s): # floor=1: turn the arms until the mace head rests on the ground
    if s.get('floor'):
        a,r=s['H'];low=lambda i:(lambda q:max(q[S+' LEG'][1] for S in('LEFT','RIGHT'))*0+go(q['prop top'],s['p'][0],36)[1])(solve(name,{**s,'floor':0,'H':(a+i,r)}))
        i=min(range(-60,61,2),key=lambda i:abs(low(i)-238));return solve(name,{**s,'floor':0,'H':(a+i,r)})
    t=s['t'];lean=t-T0;h=s.get('h',max(0,min(28,.45*(90-t))));H=(0.,0.);q={'NECK':go(H,t,TORSO)}
    for S in('LEFT','RIGHT'):
        q[S+' HIP']=rot((A[S+' HIP'][0]-AH[0],A[S+' HIP'][1]-AH[1]),lean)
        q[S+' SHOULDER']=tuple(a+b for a,b in zip(q['NECK'],rot(((A[S+' SHOULDER'][0]-A['NECK'][0])*s.get('tw',1),A[S+' SHOULDER'][1]-A['NECK'][1]),lean)))
    for n in HEAD: q[n]=tuple(a+b for a,b in zip(q['NECK'],rot((A[n][0]-A['NECK'][0],A[n][1]-A['NECK'][1]),lean+h if t<90 else lean*.6-h*.3)))
    for c,S in(('n','RIGHT'),('f','LEFT')):
        q[S+' ELBOW']=go(q[S+' SHOULDER'],s[c][0],UA);q[S+' ARM']=go(q[S+' ELBOW'],s[c][1],FA)
        q[S+' KNEE']=go(q[S+' HIP'],s[c+'l'][0],TH);q[S+' LEG']=go(q[S+' KNEE'],s[c+'l'][1],SH)
        k=(s[c+'l'][1]-s[c+'l'][0]+180)%360-180
        if not -160<=k<=12: print('KNEE',name,S,round(k))
    if s.get('plant',1):
        a,b=sorted(('LEFT','RIGHT'),key=lambda S:q[S+' LEG'][1]);hx,hy=q[a+' HIP'];fx,fy=q[a+' LEG'][0],q[b+' LEG'][1]
        r=TH+SH-1;D=math.dist((hx,hy),(fx,fy))
        if D>r: fx=hx+math.copysign(math.sqrt(max(0,r*r-(fy-hy)**2)),fx-hx);D=min(r,math.dist((hx,hy),(fx,fy)))
        g0=math.atan2(-(fy-hy),fx-hx);k=math.acos(max(-1,min(1,(TH*TH+D*D-SH*SH)/(2*TH*D))))
        q[a+' KNEE']=(hx+TH*math.cos(g0+k),hy-TH*math.sin(g0+k));q[a+' LEG']=(fx,fy)
    d,g=s['p']
    if 'H' in s: # both fists on the handle
        g1,g2=s.get('g12',(.6,.82));m=go(q['NECK'],*s['H']);top=go(m,d,PL*(g1+g2)/2);q['prop top']=top;q['prop bottom']=go(top,d+180,PL)
        for S,gr,e in(('LEFT',g1,s.get('e',('d','d'))[0]),('RIGHT',g2,s.get('e',('d','d'))[1])):
            w=go(top,d+180,PL*gr);sh=q[S+' SHOULDER'];l2=FA+FIST;r=math.dist(sh,w)
            if r>UA+l2+1: print('SHORT',name,S,round(r-UA-l2))
            r=max(l2-UA+1,min(r,UA+l2-.5));a0=math.atan2(w[1]-sh[1],w[0]-sh[0]);k=math.acos(max(-1,min(1,(UA*UA+r*r-l2*l2)/(2*UA*r))))
            c=[(sh[0]+UA*math.cos(a0+i*k),sh[1]+UA*math.sin(a0+i*k)) for i in(1,-1)];el={'d':max(c,key=lambda z:z[1]),'u':min(c,key=lambda z:z[1]),'b':min(c),'f':max(c)}[e]
            v=math.atan2(w[1]-el[1],w[0]-el[0]);q[S+' ELBOW']=el;q[S+' ARM']=(el[0]+FA*math.cos(v),el[1]+FA*math.sin(v))
    else:
        fist=go(q['LEFT ARM'],s['f'][1],FIST);q['prop top']=go(fist,d,PL*g);q['prop bottom']=go(fist,d+180,PL*(1-g))
    if s.get('rot'):
        for k in q: q[k]=rot(q[k],s['rot'])
    if s.get('lay'):
        R={'LEG':8,'KNEE':8,'HIP':15,'SHOULDER':14,'ELBOW':6,'ARM':6,'EAR':14,'EYE':8,'NOSE':6,'NECK':12}
        low=max(q[k][1]+R[k.split()[-1]] for k in q if not k.startswith('prop'));xs=(q['LEFT HIP'][0]+q['NECK'][0])/2;dy=s.get('g',248)-low;dx=s.get('x',116)-xs
        return {k:(x+dx,y+dy) for k,(x,y) in q.items()}
    feet=[q[S+' LEG'] for S in('LEFT','RIGHT')];low=max([f[1]+10 for f in feet]+[q[S+' KNEE'][1]+7 for S in('LEFT','RIGHT')])
    dy=s.get('g',248)-low;fx=sum(f[0] for f in feet)/2;dx=s.get('x',116)-fx
    return {k:(x+dx,y+dy) for k,(x,y) in q.items()}
def anchor(): return {**A,'prop top':TOP0,'prop bottom':BOT0}
def kp(q): return [{'label':l,'x':round(min(max(x/256,0),1),4),'y':round(min(max(y/256,0),1),4),'z_index':Z.get(l,Z['LEFT ARM'])} for l,(x,y) in q.items()]
def crisp(s,a):
    if abs(a)<1: return s
    r=s.resize((s.width*6,s.height*6),0).rotate(a,Image.NEAREST).resize(s.size,Image.BOX);r.putalpha(r.getchannel('A').point(lambda v:255 if v>127 else 0));return r
HALO={'exileMid':(7,11)} # head drawn off its skeleton point
TWO={n for n,v in SPEC.items() if 'H' in v}
HIDDEN={'jabWind','jab','backWind','backhand','recoverOff','cast','castUp','grabReach','dash','itemSlash','lying'} # the mace hand is behind the body
LONG=6 # extra shaft between his upper hand and the head (the other 4 px of the longer mace sit below the grip)
BACK={'tuck1','tuck2','tuck3','tuck4','tuck5','holdOverhead','throwRelease','spreadArms'} # both hands busy: the mace hangs on his back
BEHIND={'grabReach','jabWind','dash','grabReach','gravemarkWind','jab','backhand','backWind','recoverOff','lying','itemSlash','itemHit','cast','castUp','smashWind','swingWind','diveWind','exileWind'} # the mace passes behind head or body
FIX={} # frame -> (dx, dy, turn): nudge read off a finished frame whose fists left the plan
def add(im,q,off=(0,0),fix=None,name=''): # halo, body, the one rigid mace, then the hands (and the near forearm) back on top
    halo=Image.open('parts/halo.png').convert('RGBA');mace=Image.open('parts/mace.png').convert('RGBA')
    ha=ang(q['NECK'],q['RIGHT EAR'])-ang(A['NECK'],A['RIGHT EAR']);hd=rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha);c=(q['RIGHT EAR'][0]+hd[0],q['RIGHT EAR'][1]+hd[1])
    def layer(p,piv,at,a): # p turned by a (ccw) with its pivot at `at`
        s=Image.new('RGBA',(220,220));s.alpha_composite(p,(110-piv[0],110-piv[1]));s=crisp(s,a);o=Image.new('RGBA',im.size);o.paste(s,(round(at[0]+off[0]-110),round(at[1]+off[1]-110)));return o
    dx,dy,turn=FIX.get(fix,(0,0,0));d=ang(q['prop bottom'],q['prop top'])+turn;w=q['LEFT ARM'];f=(w[0]+(w[0]-q['LEFT ELBOW'][0])/FA*FIST,w[1]+(w[1]-q['LEFT ELBOW'][1])/FA*FIST)
    two=math.dist(q['LEFT ARM'],q['RIGHT ARM'])<30 and name in TWO;r=(41 if two else 47);at=go((f[0]+dx,f[1]+dy),d,r) # upper fist at mace row 80 with two hands, one fist at row 86
    if name in BACK: at=(q['NECK'][0]-30,q['NECK'][1]-6);d=ang(mid(q),q['NECK'])+38
    if name.startswith('tuck'): # strapped along the spine, never under the floor
        d=ang(mid(q),q['NECK']);at=go(q['NECK'],d,6);low=max(go(at,d,36)[1],go(at,d+180,64)[1]);at=(at[0],at[1]-max(0,low-248))
    m=layer(mace,(16,39),at,d-90);hx,hy=HALO.get(name,(0,0));out=layer(halo,(40,40),(c[0]+hx,c[1]+hy),ha)
    if name in BEHIND|BACK: out.alpha_composite(m);out.alpha_composite(im)
    else: out.alpha_composite(im);out.alpha_composite(m)
    if name in BACK or name in HIDDEN: return out
    if name in BEHIND: # the handle end he holds comes back in front of the body
        e=mace.copy();e.paste((0,0,0,0),(0,0,33,70));out.alpha_composite(layer(e,(16,39),at,d-90))
    grip=Image.open('parts/hand.png').convert('RGBA');near=go(at,d+180,r+14) if two else None;O=lambda p:(p[0]+off[0],p[1]+off[1])
    def close(at2,S): # hand turned with the handle, wrist on the side of the forearm
        e=q[S+' ELBOW'];side=(e[0]-at2[0])*math.sin(math.radians(d))+(e[1]-at2[1])*math.cos(math.radians(d));g=grip if side<0 else grip.transpose(Image.FLIP_LEFT_RIGHT)
        out.alpha_composite(layer(g,(10 if side<0 else 6,7),at2,d-90))
    if two:
        k=Image.new('L',im.size,0);ImageDraw.Draw(k).line([O(q['RIGHT ELBOW']),O(q['RIGHT ARM'])],fill=255,width=11);h=im.copy();h.putalpha(Image.composite(im.getchannel('A'),Image.new('L',im.size,0),k));out.alpha_composite(h)
    close(go(at,d+180,r),'LEFT')
    if two: close(near,'RIGHT')
    return out
def dummy(q,o=70,nm=''): # canvas 256 plus a margin
    im=Image.new('RGBA',(256+2*o,256+o));d=ImageDraw.Draw(im);p={k:(x+o,y+o) for k,(x,y) in q.items()}
    def limb(a,b,w,c):
        d.line([p[a],p[b]],fill=c,width=w)
        for z in(a,b): x,y=p[z];d.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill=c)
    hp=mid(p);F,N=(96,72,120),(60,62,74)
    limb('LEFT SHOULDER','LEFT ELBOW',11,F);limb('LEFT ELBOW','LEFT ARM',10,F);limb('LEFT HIP','LEFT KNEE',15,F);limb('LEFT KNEE','LEFT LEG',12,F)
    d.line([p['NECK'],hp],fill=(50,50,60),width=32);limb('RIGHT HIP','RIGHT KNEE',15,N);limb('RIGHT KNEE','RIGHT LEG',12,N)
    x,y=p['RIGHT EAR'];d.ellipse((x-13,y-16,x+15,y+16),fill=(26,26,32));x,y=p['NOSE'];d.ellipse((x-6,y-9,x+4,y+9),fill=(214,165,60))
    d.line([p['prop top'],p['prop bottom']],fill=(30,30,36),width=5) if q.get('two') else 0;limb('RIGHT SHOULDER','RIGHT ELBOW',12,N);limb('RIGHT ELBOW','RIGHT ARM',11,N)
    for S in('LEFT','RIGHT'): x,y=p[S+' LEG'];d.ellipse((x-6,y-1,x+16,y+10),fill=F if S=='LEFT' else N)
    return add(im,q,off=(o,o),name=nm)
if __name__=='__main__':
    idle=lambda dy:{k:(x,y+(dy if k.split()[-1] in('NOSE','EYE','EAR','NECK','SHOULDER') else dy*.7 if k.split()[-1] in('ELBOW','ARM','top','bottom') else 0)) for k,(x,y) in anchor().items()}
    K={'anchor':anchor(),'idle2':idle(1.5),'idle3':idle(3),'idle4':idle(1.5),**{n:solve(n,s) for n,s in SPEC.items()}};json.dump({n:kp(q) for n,q in K.items()},open('kp.json','w'));json.dump(K,open('kp_px.json','w'))
    c=9;w,h=396,326;s=Image.new('RGB',(c*w,-(-len(K)//c)*h),(112,117,132));d=ImageDraw.Draw(s)
    for i,(n,q) in enumerate(K.items()):
        x,y=i%c*w,i//c*h;im=dummy(q,nm=n);d.rectangle((x+70,y+70,x+326,y+326),outline=(135,140,155));d.line((x,y+318,x+w,y+318),fill=(80,84,96));s.paste(im,(x,y),im);d.text((x+6,y+4),n,fill='white',font_size=20)
        ys=[v[1] for v in q.values()];xs=[v[0] for v in q.values()];tip=go(q['prop top'],ang(q['prop bottom'],q['prop top']),40)
        if min(xs)<4 or max(xs)>252 or min(ys)<4 or max(ys)>252: print('EDGE',n,round(min(xs)),round(max(xs)),round(min(ys)),round(max(ys)))
        d.text((x+6,y+28),f'reach {(tip[0]-116)*.789:.0f}',fill=(230,200,120),font_size=15)
    s.save(sys.argv[1])
