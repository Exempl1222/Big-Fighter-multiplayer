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
'jabWind':dict(t=98,f=(-150,60),n=(-100,-40),nl=(-104,-118),fl=(-66,-92),p=(112,.8)),
'jab':dict(t=76,f=(-48,14),n=(-140,-100),nl=(-120,-132),fl=(-54,-92),p=(22,.55)),
'backhand':dict(t=72,f=(-34,2),n=(-165,-150),nl=(-122,-136),fl=(-46,-94),p=(-22,.52)),
'riseHit':dict(t=96,f=(70,80),n=(-125,-110),nl=(-108,-124),fl=(-66,-90),p=(82,.8)),
# two hands: the big hits
'smashWind':dict(D0,t=108,H=(112,40),p=(168,0),e=('u','u'),nl=(-104,-120),fl=(-58,-86)),
'smash':dict(D0,t=44,H=(-34,40),p=(-34,0),nl=(-126,-148),fl=(-26,-106)),
'swingWind':dict(D0,t=100,H=(-150,16),p=(128,0),e=('d','b'),nl=(-98,-116),fl=(-60,-88)),
'drive':dict(D0,t=58,H=(-16,40),p=(4,0),nl=(-140,-152),fl=(-24,-106)),
'exileWind':dict(D0,plant=0,t=62,H=(-104,42),p=(-152,0),nl=(-84,-150),fl=(-18,-112)),
'exile':dict(D0,t=100,H=(34,40),p=(58,0),nl=(-114,-128),fl=(-60,-90)),
'gravemark':dict(D0,plant=0,t=44,H=(-52,42),p=(-12,0),nl=(-98,-168),fl=(-14,-118)),
'collapseWind':dict(D0,t=100,H=(86,44),p=(96,0),e=('f','b'),nl=(-108,-120),fl=(-62,-88)),
'collapseHit':dict(D0,plant=0,t=40,H=(-14,40),p=(-50,0),floor=1,nl=(-92,-172),fl=(-8,-104)),
'collapseRest':dict(D0,plant=0,t=58,H=(-20,34),p=(-58,0),floor=1,h=26,nl=(-88,-172),fl=(-8,-100)),
'diveWind':dict(D0,plant=0,t=100,H=(106,40),p=(150,0),e=('u','u'),nl=(-110,-165),fl=(-40,-120),g=214),
'dive':dict(D0,plant=0,t=46,H=(-30,40),p=(-40,0),nl=(-128,-168),fl=(-62,-150),g=214),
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
        g1,g2=s.get('g12',(.42,.8));m=go(q['NECK'],*s['H']);top=go(m,d,PL*(g1+g2)/2);q['prop top']=top;q['prop bottom']=go(top,d+180,PL)
        for S,gr,e in(('LEFT',g1,s.get('e',('d','d'))[0]),('RIGHT',g2,s.get('e',('d','d'))[1])):
            w=go(top,d+180,PL*gr);sh=q[S+' SHOULDER'];l2=FA+FIST;r=math.dist(sh,w)
            if r>UA+l2+1: print('SHORT',name,S,round(r-UA-l2))
            r=max(l2-UA+1,min(r,UA+l2-.5));a0=math.atan2(w[1]-sh[1],w[0]-sh[0]);k=math.acos(max(-1,min(1,(UA*UA+r*r-l2*l2)/(2*UA*r))))
            c=[(sh[0]+UA*math.cos(a0+i*k),sh[1]+UA*math.sin(a0+i*k)) for i in(1,-1)];el={'d':max(c,key=lambda z:z[1]),'u':min(c,key=lambda z:z[1]),'b':min(c),'f':max(c)}[e]
            v=math.atan2(w[1]-el[1],w[0]-el[0]);q[S+' ELBOW']=el;q[S+' ARM']=(el[0]+FA*math.cos(v),el[1]+FA*math.sin(v))
    else:
        fist=go(q['LEFT ARM'],s['f'][1],FIST);q['prop top']=go(fist,d,PL*g);q['prop bottom']=go(fist,d+180,PL*(1-g))
    feet=[q[S+' LEG'] for S in('LEFT','RIGHT')];low=max([f[1]+10 for f in feet]+[q[S+' KNEE'][1]+7 for S in('LEFT','RIGHT')])
    dy=s.get('g',248)-low;fx=sum(f[0] for f in feet)/2;dx=s.get('x',116)-fx
    return {k:(x+dx,y+dy) for k,(x,y) in q.items()}
def anchor(): return {**A,'prop top':TOP0,'prop bottom':BOT0}
def kp(q): return [{'label':l,'x':round(min(max(x/256,0),1),4),'y':round(min(max(y/256,0),1),4),'z_index':Z.get(l,Z['LEFT ARM'])} for l,(x,y) in q.items()]
def crisp(s,a):
    if abs(a)<1: return s
    r=s.resize((s.width*6,s.height*6),0).rotate(a,Image.NEAREST).resize(s.size,Image.BOX);r.putalpha(r.getchannel('A').point(lambda v:255 if v>127 else 0));return r
LONG=6 # extra shaft between his upper hand and the head (the other 4 px of the longer mace sit below the grip)
BEHIND={'jabWind','smashWind','swingWind','diveWind','exileWind'} # the mace passes behind head or body
FIX={} # frame -> (dx, dy, turn): nudge read off a finished frame whose fists left the plan
def add(im,q,off=(0,0),fix=None,name=''): # halo, body, the one rigid mace, then the hands (and the near forearm) back on top
    halo=Image.open('parts/halo.png').convert('RGBA');mace=Image.open('parts/mace.png').convert('RGBA')
    ha=ang(q['NECK'],q['RIGHT EAR'])-ang(A['NECK'],A['RIGHT EAR']);hd=rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha);c=(q['RIGHT EAR'][0]+hd[0],q['RIGHT EAR'][1]+hd[1])
    def layer(p,piv,at,a): # p turned by a (ccw) with its pivot at `at`
        s=Image.new('RGBA',(220,220));s.alpha_composite(p,(110-piv[0],110-piv[1]));s=crisp(s,a);o=Image.new('RGBA',im.size);o.paste(s,(round(at[0]+off[0]-110),round(at[1]+off[1]-110)));return o
    dx,dy,turn=FIX.get(fix,(0,0,0));d=ang(q['prop bottom'],q['prop top'])+turn;w=q['LEFT ARM'];f=(w[0]+(w[0]-q['LEFT ELBOW'][0])/FA*FIST,w[1]+(w[1]-q['LEFT ELBOW'][1])/FA*FIST)
    r=math.dist(f,q['prop top'])+LONG;at=go((f[0]+dx,f[1]+dy),d,r);m=layer(mace,(16,39),at,d-90);out=layer(halo,(40,40),c,ha)
    if name in BEHIND: out.alpha_composite(m);out.alpha_composite(im);return out
    out.alpha_composite(im);out.alpha_composite(m)
    k=Image.new('L',im.size,0);D=ImageDraw.Draw(k);O=lambda p:(p[0]+off[0],p[1]+off[1])
    def fist(S,r=8):
        e,w=q[S+' ELBOW'],q[S+' ARM'];x,y=O((w[0]+(w[0]-e[0])/FA*(FIST-1)+dx,w[1]+(w[1]-e[1])/FA*(FIST-1)+dy));D.ellipse((x-r,y-r,x+r,y+r),fill=255);return(x,y)
    fist('LEFT')
    if math.dist(q['RIGHT ARM'],q['prop top'])<PL+8: x=fist('RIGHT');D.line([O(q['RIGHT ELBOW']),x],fill=255,width=11)
    h=im.copy();h.putalpha(Image.composite(im.getchannel('A'),Image.new('L',im.size,0),k));out.alpha_composite(h);return out
def dummy(q,o=70,nm=''): # canvas 256 plus a margin
    im=Image.new('RGBA',(256+2*o,256+o));d=ImageDraw.Draw(im);p={k:(x+o,y+o) for k,(x,y) in q.items()}
    def limb(a,b,w,c):
        d.line([p[a],p[b]],fill=c,width=w)
        for z in(a,b): x,y=p[z];d.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill=c)
    hp=mid(p);F,N=(96,72,120),(60,62,74)
    d.line([p['prop top'],p['prop bottom']],fill=(30,30,36),width=5);limb('LEFT SHOULDER','LEFT ELBOW',11,F);limb('LEFT ELBOW','LEFT ARM',10,F);limb('LEFT HIP','LEFT KNEE',15,F);limb('LEFT KNEE','LEFT LEG',12,F)
    d.line([p['NECK'],hp],fill=(50,50,60),width=32);limb('RIGHT HIP','RIGHT KNEE',15,N);limb('RIGHT KNEE','RIGHT LEG',12,N)
    x,y=p['RIGHT EAR'];d.ellipse((x-13,y-16,x+15,y+16),fill=(26,26,32));x,y=p['NOSE'];d.ellipse((x-6,y-9,x+4,y+9),fill=(214,165,60))
    d.line([p['prop top'],p['prop bottom']],fill=(30,30,36),width=5) if q.get('two') else 0;limb('RIGHT SHOULDER','RIGHT ELBOW',12,N);limb('RIGHT ELBOW','RIGHT ARM',11,N)
    for S in('LEFT','RIGHT'): x,y=p[S+' LEG'];d.ellipse((x-6,y-1,x+16,y+10),fill=F if S=='LEFT' else N)
    return add(im,q,off=(o,o),name=nm)
if __name__=='__main__':
    K={'anchor':anchor(),**{n:solve(n,s) for n,s in SPEC.items()}};json.dump({n:kp(q) for n,q in K.items()},open('kp.json','w'));json.dump(K,open('kp_px.json','w'))
    c=6;w,h=396,326;s=Image.new('RGB',(c*w,-(-len(K)//c)*h),(112,117,132));d=ImageDraw.Draw(s)
    for i,(n,q) in enumerate(K.items()):
        x,y=i%c*w,i//c*h;im=dummy(q,nm=n);d.rectangle((x+70,y+70,x+326,y+326),outline=(135,140,155));d.line((x,y+318,x+w,y+318),fill=(80,84,96));s.paste(im,(x,y),im);d.text((x+6,y+4),n,fill='white',font_size=20)
        ys=[v[1] for v in q.values()];xs=[v[0] for v in q.values()];tip=go(q['prop top'],ang(q['prop bottom'],q['prop top']),40)
        if min(xs)<4 or max(xs)>252 or min(ys)<4 or max(ys)>252: print('EDGE',n,round(min(xs)),round(max(xs)),round(min(ys)),round(max(ys)))
        d.text((x+6,y+28),f'reach {(tip[0]-116)*.789:.0f}',fill=(230,200,120),font_size=15)
    s.save(sys.argv[1])
