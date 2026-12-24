"""Malcor pose skeletons on the anchor's own bone lengths, staff as two extra joints. python3 pose.py <sheet.png>
Degrees: 0 forward, 90 up, -90 down, 180 back. t torso; f far arm (LEFT, holds the staff); n near arm (RIGHT, free); nl/fl near/far leg (thigh, shin).
p = (direction of the staff's HEAD end, grip as a fraction from the head end). two = near hand also on the staff at this fraction."""
import json,math,sys
from PIL import Image,ImageDraw
A0=json.load(open('kp_est.json'));Z={q['label']:int(round(q['z_index'])) for q in A0};A={q['label']:(q['x']*256,q['y']*256) for q in A0};L=list(A)
TOP0,BOT0=(163.5,131.),(150.,246.);PL=math.dist(TOP0,BOT0);FIST=9
ang=lambda a,b:math.degrees(math.atan2(a[1]-b[1],b[0]-a[0]))
mid=lambda p:tuple((x+y)/2 for x,y in zip(p['LEFT HIP'],p['RIGHT HIP']))
AH=mid(A);TORSO=math.dist(A['NECK'],AH);T0=ang(AH,A['NECK']);UA,FA,TH,SH=22,23,35,31
SPEC={
'jabWind':dict(t=92,f=(-150,-15),n=(-112,-70),nl=(-104,-118),fl=(-66,-92),p=(4,.2)),
'jab':dict(t=80,f=(-6,0),n=(-135,-95),nl=(-118,-130),fl=(-58,-90),p=(2,.13)),
'backhand':dict(t=78,f=(-18,-14),n=(-150,-120),nl=(-118,-132),fl=(-54,-92),p=(-22,.15)),
'smashWind':dict(t=100,f=(70,120),n=(110,100),two=.62,nl=(-108,-122),fl=(-64,-88),p=(128,.42),free=1),
'smash':dict(t=56,f=(-34,-30),n=(-60,-30),two=.6,nl=(-122,-146),fl=(-36,-104),p=(-44,.34)),
'drive':dict(t=54,f=(-4,-2),n=(-160,-150),nl=(-142,-152),fl=(-24,-106),p=(0,.1)),
'exile':dict(t=96,f=(48,62),n=(-122,-100),nl=(-112,-128),fl=(-62,-90),p=(66,.27)),
'gravemark':dict(plant=0,t=46,f=(-48,-34),n=(-165,-140),nl=(-98,-168),fl=(-14,-118),p=(-24,.17)),
'lances':dict(t=92,f=(-85,-20),n=(6,10),nl=(-108,-122),fl=(-70,-92),p=(84,'plant')),
'grasp':dict(t=98,f=(-120,-20),n=(-22,62),nl=(-112,-126),fl=(-64,-92),p=(84,'plant')),
'collapseWind':dict(t=98,f=(62,84),n=(92,78),two=.6,nl=(-106,-116),fl=(-68,-86),p=(92,.4),free=1),
'collapseHit':dict(plant=0,t=58,f=(-30,-10),n=(-10,24),two=.5,nl=(-92,-172),fl=(-8,-104),p=(-90,'smite')),
'hurt':dict(t=122,f=(-30,0),n=(-20,30),nl=(-92,-128),fl=(-50,-84),p=(74,'plant'),h=20),
'crouch':dict(plant=0,t=66,f=(-70,-5),n=(-110,-50),nl=(-84,-158),fl=(-18,-116),p=(82,'plant')),
'dive':dict(plant=0,t=48,f=(-12,-22),n=(-170,-150),nl=(-128,-168),fl=(-62,-150),p=(-34,.13),g=214),
}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR')
def rot(v,a): a=math.radians(a);x,y=v;return(x*math.cos(a)+y*math.sin(a),-x*math.sin(a)+y*math.cos(a))
def go(o,a,l): a=math.radians(a);return(o[0]+l*math.cos(a),o[1]-l*math.sin(a))
def solve(name,s):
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
    d,g=s['p'];fist=go(q['LEFT ARM'],s['f'][1],FIST)
    if g=='smite': g=max(0,max(q[S+' LEG'][1]+10 for S in('LEFT','RIGHT'))-41-fist[1])/PL
    if g=='plant': g=1-min(1,(max([q[S+' LEG'][1]+10 for S in('LEFT','RIGHT')]+[q[S+' KNEE'][1]+7 for S in('LEFT','RIGHT')])-2-fist[1])/(PL*math.sin(math.radians(d))))
    q['prop top']=go(fist,d,PL*g);q['prop bottom']=go(fist,d+180,PL*(1-g))
    if 'two' in s: # near hand on the staff, elbow by two-bone IK, bent down
        T,B=q['prop top'],q['prop bottom'];w=tuple(a+(b-a)*s['two'] for a,b in zip(T,B));sh=q['RIGHT SHOULDER'];D=min(math.dist(sh,w),UA+FA-.5);a0=math.atan2(w[1]-sh[1],w[0]-sh[0]);k=math.acos(max(-1,min(1,(UA*UA+D*D-FA*FA)/(2*UA*D))))
        e=max(((sh[0]+UA*math.cos(a0+i*k),sh[1]+UA*math.sin(a0+i*k)) for i in(1,-1)),key=lambda e:e[1]);q['RIGHT ELBOW']=e;v=math.atan2(w[1]-e[1],w[0]-e[0]);q['RIGHT ARM']=(e[0]+(FA)*math.cos(v),e[1]+(FA)*math.sin(v))
        m=math.dist(sh,w)-(UA+FA+6)
        if m>0: print('SECOND HAND short',name,round(m))
    feet=[q[S+' LEG'] for S in('LEFT','RIGHT')];low=max([f[1]+10 for f in feet]+[q[S+' KNEE'][1]+7 for S in('LEFT','RIGHT')])
    dy=s.get('g',248)-low;fx=sum(f[0] for f in feet)/2;dx=s.get('x',116)-fx
    return {k:(x+dx,y+dy) for k,(x,y) in q.items()}
def anchor(): return {**A,'prop top':TOP0,'prop bottom':BOT0}
def kp(q): return [{'label':l,'x':round(min(max(x/256,0),1),4),'y':round(min(max(y/256,0),1),4),'z_index':Z.get(l,Z['LEFT ARM'])} for l,(x,y) in q.items()]
def add(im,q,base=None,off=(0,0)): # halo behind the head, mace on the staff's top joint; im None = skeleton preview
    halo=Image.open('parts/halo.png').convert('RGBA');mace=Image.open('parts/mace.png').convert('RGBA');W=im.width
    ha=ang(q['NECK'],q['RIGHT EAR'])-ang(A['NECK'],A['RIGHT EAR']);hd=rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha);c=(q['RIGHT EAR'][0]+hd[0],q['RIGHT EAR'][1]+hd[1])
    out=Image.new('RGBA',im.size)
    def put(p,piv,at,a): # paste p rotated by a (ccw) with its pivot at `at`
        s=Image.new('RGBA',(160,160));s.alpha_composite(p,(80-piv[0],80-piv[1]));s=s.rotate(a,Image.BICUBIC) if abs(a)>1 else s
        out.alpha_composite(s,(0,0),(0,0)) if 0 else out.paste(Image.alpha_composite(out.crop((x0:=round(at[0]+off[0]-80),y0:=round(at[1]+off[1]-80),x0+160,y0+160)),s),(x0,y0))
    put(halo,(40,40),c,ha);out.alpha_composite(im);put(mace,(14,43),q['prop top'],ang(q['prop bottom'],q['prop top'])-ang(BOT0,TOP0));return out
def dummy(q,o=70): # canvas 256 plus a margin
    im=Image.new('RGBA',(256+2*o,256+o));d=ImageDraw.Draw(im);p={k:(x+o,y+o) for k,(x,y) in q.items()}
    def limb(a,b,w,c):
        d.line([p[a],p[b]],fill=c,width=w)
        for z in(a,b): x,y=p[z];d.ellipse((x-w/2,y-w/2,x+w/2,y+w/2),fill=c)
    hp=mid(p);F,N=(96,72,120),(60,62,74)
    d.line([p['prop top'],p['prop bottom']],fill=(30,30,36),width=5);limb('LEFT SHOULDER','LEFT ELBOW',11,F);limb('LEFT ELBOW','LEFT ARM',10,F);limb('LEFT HIP','LEFT KNEE',15,F);limb('LEFT KNEE','LEFT LEG',12,F)
    d.line([p['NECK'],hp],fill=(50,50,60),width=32);limb('RIGHT HIP','RIGHT KNEE',15,N);limb('RIGHT KNEE','RIGHT LEG',12,N)
    x,y=p['RIGHT EAR'];d.ellipse((x-13,y-16,x+15,y+16),fill=(26,26,32));x,y=p['NOSE'];d.ellipse((x-6,y-9,x+4,y+9),fill=(214,165,60))
    limb('RIGHT SHOULDER','RIGHT ELBOW',12,N);limb('RIGHT ELBOW','RIGHT ARM',11,N)
    for S in('LEFT','RIGHT'): x,y=p[S+' LEG'];d.ellipse((x-6,y-1,x+16,y+10),fill=F if S=='LEFT' else N)
    return add(im,q,off=(o,o))
if __name__=='__main__':
    K={'anchor':anchor(),**{n:solve(n,s) for n,s in SPEC.items()}};json.dump({n:kp(q) for n,q in K.items()},open('kp.json','w'));json.dump(K,open('kp_px.json','w'))
    c=6;w,h=396,326;s=Image.new('RGB',(c*w,-(-len(K)//c)*h),(112,117,132));d=ImageDraw.Draw(s)
    for i,(n,q) in enumerate(K.items()):
        x,y=i%c*w,i//c*h;im=dummy(q);d.rectangle((x+70,y+70,x+326,y+326),outline=(135,140,155));d.line((x,y+318,x+w,y+318),fill=(80,84,96));s.paste(im,(x,y),im);d.text((x+6,y+4),n,fill='white',font_size=20)
        ys=[v[1] for v in q.values()];xs=[v[0] for v in q.values()];tip=go(q['prop top'],ang(q['prop bottom'],q['prop top']),40)
        if min(xs)<4 or max(xs)>252 or min(ys)<4 or max(ys)>252: print('EDGE',n,round(min(xs)),round(max(xs)),round(min(ys)),round(max(ys)))
        d.text((x+6,y+28),f'reach {(tip[0]-116)*.789:.0f}',fill=(230,200,120),font_size=15)
    s.save(sys.argv[1])
