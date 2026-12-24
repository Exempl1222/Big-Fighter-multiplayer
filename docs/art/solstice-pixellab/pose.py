"""Every Solstice pose skeleton on the BASE's own bone lengths. Angles come from her old frame (kp_raw.json) or are set by hand in SPEC.
Degrees: 0 forward, 90 up, -90 down, 180 back. t = torso (hip to neck; 90 upright, 35 pitched), n/f = near/far arm (upper, fore), near = RIGHT,
nl/fl = near/far leg (thigh, shin), h = head turn in degrees (minus = chin down). Lowest point sits on y=248."""
import json,math,sys
RAW=json.load(open('kp_raw.json'));L=[q['label'] for q in RAW['anchor']]
P=lambda k:{q['label']:(q['x']*256,q['y']*256) for q in k}
Z={q['label']:q['z_index'] for q in RAW['anchor']};A=P(RAW['anchor'])
ang=lambda a,b:math.degrees(math.atan2(a[1]-b[1],b[0]-a[0]))
d=lambda a,b:math.dist(A[a],A[b])
mid=lambda p:tuple((x+y)/2 for x,y in zip(p['LEFT HIP'],p['RIGHT HIP']))
AH=mid(A);TORSO=math.dist(A['NECK'],AH);T0=ang(AH,A['NECK'])
UA=25;FA=25 # her drawn arms are slightly foreshortened (23)
TH=max(d(s+' HIP',s+' KNEE') for s in('LEFT','RIGHT'));SH=max(d(s+' KNEE',s+' LEG') for s in('LEFT','RIGHT'))
SPEC={ # n = near arm/leg = ICE (leads), f = far arm/leg = FIRE. Degrees as in pyra-pixellab/pose.py
'punchHit':dict(t=80,n=(0,2),f=(-130,-60),nl=(-62,-90),fl=(-118,-130)),               # Frost Jab: ice hand
'emberCross':dict(tw=-0.7,t=70,n=(-115,20),f=(2,0),nl=(-60,-92),fl=(-128,-142)),              # fire hand straight past the ice guard
'uppercutHit':dict(tw=-0.4,t=95,n=(-120,-35),f=(48,88),nl=(-72,-95),fl=(-112,-126)),          # Thermal Upper: fire hand
'pushGather':dict(t=102,n=(85,150),f=(-20,-5),nl=(-58,-98),fl=(-98,-122)),            # Rime Lock tell: ice palm cocked high over the head
'pushPalms':dict(t=64,n=(-4,0),f=(-155,-135),nl=(-45,-95),fl=(-135,-148)),            # Rime Lock: deep ice palm
'castUp':dict(tw=-0.2,t=94,n=(-75,-20),f=(82,90),nl=(-68,-92),fl=(-108,-120)),                # Pillar of Ash: fire hand up
'holdOverhead':dict(t=90,n=(78,100),f=(95,108),nl=(-70,-92),fl=(-108,-118)),
'powerBurst':dict(t=104,n=(28,45),f=(150,140),nl=(-58,-88),fl=(-118,-128),h=10),
'groundRaise':dict(tw=0.4,t=84,n=(-10,50),f=(12,62),nl=(-48,-108),fl=(-108,-138)),
'hurt':dict(t=112,n=(-40,-10),f=(-70,-45),nl=(-70,-100),fl=(-108,-124),h=22),
'crouch':dict(plant=0,t=62,n=(-50,15),f=(-110,-40),nl=(-15,-118),fl=(-78,-160)),
'recoverLow':dict(plant=0,t=52,n=(-62,-52),f=(-165,-155),nl=(-20,-115),fl=(-95,-165)),
'cinderSweep':dict(tw=-0.8,t=48,n=(-150,-130),f=(-38,-30),nl=(-18,-122),fl=(-138,-172)),      # fire hand rakes the floor
'dive':dict(plant=0,t=14,n=(2,0),f=(-172,-178),nl=(-168,-176),fl=(-158,-190),h=30,g=190,x=112),
}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR')
def rot(v,a): a=math.radians(a);x,y=v;return(x*math.cos(a)+y*math.sin(a),-x*math.sin(a)+y*math.cos(a)) # canvas y down, ccw
def go(o,a,l): a=math.radians(a);return(o[0]+l*math.cos(a),o[1]-l*math.sin(a))
def derive(k):
    p=P(k);s={};s['t']=ang(mid(p),p['NECK'])
    for n,S in(('n','RIGHT'),('f','LEFT')):
        s[n]=(ang(p[S+' SHOULDER'],p[S+' ELBOW']),ang(p[S+' ELBOW'],p[S+' ARM']));s[n+'l']=(ang(p[S+' HIP'],p[S+' KNEE']),ang(p[S+' KNEE'],p[S+' LEG']))
    return s
def solve(name,s,ground=None):
    t=s['t'];lean=t-T0;h=s.get('h',max(-14,min(24,-0.35*(t-90))) if t<90 else 0)
    H=(s.get('x',AH[0]),0.);q={}
    q['NECK']=go(H,t,TORSO)
    for S in('LEFT','RIGHT'):
        q[S+' HIP']=tuple(a+b for a,b in zip(H,rot((A[S+' HIP'][0]-AH[0],A[S+' HIP'][1]-AH[1]),lean)))
        q[S+' SHOULDER']=tuple(a+b for a,b in zip(q['NECK'],rot(((A[S+' SHOULDER'][0]-A['NECK'][0])*s.get('tw',1),A[S+' SHOULDER'][1]-A['NECK'][1]),lean)))
    # the neck follows the torso, the face looks up again by h
    for n in HEAD: q[n]=tuple(a+b for a,b in zip(q['NECK'],rot((A[n][0]-A['NECK'][0],A[n][1]-A['NECK'][1]),lean+h if t<90 else h*0.6+lean*0.6)))
    for c,S in(('n','RIGHT'),('f','LEFT')):
        q[S+' ELBOW']=go(q[S+' SHOULDER'],s[c][0],UA);q[S+' ARM']=go(q[S+' ELBOW'],s[c][1],FA)
        q[S+' KNEE']=go(q[S+' HIP'],s[c+'l'][0],TH);q[S+' LEG']=go(q[S+' KNEE'],s[c+'l'][1],SH)
        e=(s[c][1]-s[c][0]+180)%360-180;k=(s[c+'l'][1]-s[c+'l'][0]+180)%360-180
        if not -12<=e<=155: print('ELBOW',name,S,round(e))
        if not -160<=k<=12: print('KNEE',name,S,round(k))
    if s.get('plant',1): # both soles on the floor: two-bone IK for the higher foot, knee forward
        a,b=sorted(('LEFT','RIGHT'),key=lambda S:q[S+' LEG'][1]);hx,hy=q[a+' HIP'];fx,fy=q[a+' LEG'][0],q[b+' LEG'][1]-(2 if a=='LEFT' else 0)
        r=TH+SH-1;D=math.dist((hx,hy),(fx,fy))
        if D>r: fx=hx+math.copysign(math.sqrt(max(0,r*r-(fy-hy)**2)),fx-hx);D=math.dist((hx,hy),(fx,fy))
        if D>r: D=r
        g0=math.atan2(-(fy-hy),fx-hx);k=math.acos(max(-1,min(1,(TH*TH+D*D-SH*SH)/(2*TH*D))))
        q[a+' KNEE']=(hx+TH*math.cos(g0+k),hy-TH*math.sin(g0+k));q[a+' LEG']=(fx,fy)
    low=[]
    for c,S in(('n','RIGHT'),('f','LEFT')):
        low+=[q[S+' LEG'][1]+11,q[S+' KNEE'][1]+6,q[S+' ARM'][1]+4+10*max(0,-math.sin(math.radians(s[c][1])))]
    low+=[q['LEFT HIP'][1]+9,q['NECK'][1]+9,q['NOSE'][1]+9,q['RIGHT EAR'][1]+13]
    g=ground or s.get('g') or (248);dy=g-max(low)
    return [{'label':l,'x':q[l][0]/256,'y':(q[l][1]+dy)/256,'z_index':Z[l]} for l in L]
def all_():
    o={'anchor':RAW['anchor']}
    for n in dict.fromkeys([*RAW,*SPEC]):
        if n!='anchor': o[n]=solve(n,{**(derive(RAW[n]) if n in RAW else {}),**SPEC.get(n,{})})
    return o
if __name__=='__main__':
    sys.path.insert(0,'../../../tools/pixellab');import from_frames as ff;from PIL import Image;from pathlib import Path
    k=all_();json.dump(k,open('kp.json','w'));json.dump(k['anchor'],open('anchor_kp.json','w'))
    n=list(k);ff.overlay([Image.open(f'src/{x}.png').convert('RGBA').point(lambda v:v) if Path(f'src/{x}.png').exists() else Image.new('RGBA',(256,256)) for x in n],[k[x] for x in n],n,sys.argv[1])
