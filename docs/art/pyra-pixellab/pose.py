"""Every Pyra pose skeleton on the BASE's own bone lengths. Angles come from her old frame (kp_raw.json) or are set by hand in SPEC.
Degrees: 0 forward, 90 up, -90 down, 180 back. t = torso (hip to neck; 90 upright, 35 pitched), n/f = near/far arm (upper, fore), near = RIGHT,
nl/fl = near/far leg (thigh, shin), h = head turn in degrees (minus = chin down). Lowest point sits on y=230 (hover) or 248 (floor)."""
import json,math,sys
RAW=json.load(open('kp_raw.json'));L=[q['label'] for q in RAW['anchor']]
P=lambda k:{q['label']:(q['x']*256,q['y']*256) for q in k}
Z={q['label']:q['z_index'] for q in RAW['anchor']};A=P(RAW['anchor'])
ang=lambda a,b:math.degrees(math.atan2(a[1]-b[1],b[0]-a[0]))
d=lambda a,b:math.dist(A[a],A[b])
mid=lambda p:tuple((x+y)/2 for x,y in zip(p['LEFT HIP'],p['RIGHT HIP']))
AH=mid(A);TORSO=math.dist(A['NECK'],AH);T0=ang(AH,A['NECK'])
UA=max(d(s+' SHOULDER',s+' ELBOW') for s in('LEFT','RIGHT'));FA=max(d(s+' ELBOW',s+' ARM') for s in('LEFT','RIGHT'))
TH=max(d(s+' HIP',s+' KNEE') for s in('LEFT','RIGHT'));SH=max(d(s+' KNEE',s+' LEG') for s in('LEFT','RIGHT'))
SPEC={ # n = near arm/leg (RIGHT on a right-facing sprite), f = far (LEFT). A raised near arm hides the face, so the far arm leads
'orbHold':dict(t=84,n=(-55,-10),f=(-50,60),nl=(-95,-130),fl=(-82,-105),h=-4),          # both hands round an empty ball
'pushGather':dict(t=98,n=(-125,-20),f=(-100,-5),nl=(-100,-122),fl=(-72,-100)),          # weight back, hands drawn to the hip
'pushPalms':dict(t=74,n=(-14,0),f=(4,10),nl=(-112,-128),fl=(-80,-100)),
'throwRelease':dict(t=70,n=(-20,-14),f=(18,8),nl=(-116,-134),fl=(-86,-108)),
'windPalm':dict(t=72,n=(-150,-140),f=(4,8),nl=(-118,-138),fl=(-80,-104)),              # far hand strikes
'cast':dict(t=86,n=(-14,0),f=(-140,-120),nl=(-88,-100),fl=(-100,-118)),                 # near hand strikes: the volley alternates hands
'recoverHigh':dict(t=84,n=(-116,-92),f=(-38,22),nl=(-104,-122),fl=(-84,-104)),
'recoverLow':dict(t=68,n=(-128,-120),f=(-66,-24),nl=(-110,-134),fl=(-72,-116),h=8),
'recoverRaise':dict(t=92,n=(-72,-18),f=(-42,34),nl=(-98,-114),fl=(-86,-102)),
'defendRaise':dict(t=92,n=(-62,28),f=(-40,48),nl=(-96,-118),fl=(-80,-104)),
'defendHold':dict(t=97,n=(-34,30),f=(-4,58),nl=(-92,-116),fl=(-72,-100)),
'defendImpact':dict(t=108,n=(-46,50),f=(-18,78),nl=(-84,-112),fl=(-62,-96),h=-12),
'groundRaise':dict(t=90,n=(14,46),f=(40,60),nl=(-104,-124),fl=(-76,-96),h=10),
'castUp':dict(t=88,n=(-118,-104),f=(60,70),nl=(-98,-122),fl=(-86,-98),h=12),
'powerBurst':dict(t=100,n=(140,130),f=(38,52),nl=(-112,-128),fl=(-68,-84),h=10),
'powerFlex':dict(t=70,n=(-104,22),f=(-92,44),nl=(-58,-158),fl=(-40,-146),h=4),        # curled in the air, heels up, forearms crossed at the chest: opens into powerBurst
'handsToHead':dict(t=94,n=(-48,72),f=(-105,-70),nl=(-98,-116),fl=(-86,-104),h=10),
'spreadArms':dict(t=90,n=(-36,30),f=(-6,42),nl=(-98,-118),fl=(-84,-104),h=-6),
'holdOverhead':dict(t=90,n=(96,90),f=(80,86),nl=(-98,-114),fl=(-86,-102)),
'palmDown':dict(t=66,n=(-104,-90),f=(-44,-58),nl=(-100,-140),fl=(-62,-118)),
'grabReach':dict(t=62,n=(-58,-34),f=(-36,-16),nl=(-122,-140),fl=(-76,-112)),
'kneel':dict(t=78,n=(-126,-134),f=(-24,-4),nl=(-100,-172),fl=(-4,-98)),
'crouch':dict(t=54,n=(-96,-84),f=(-62,-66),nl=(-48,-142),fl=(-18,-124),h=10),
'hurt':dict(t=117,n=(-52,-46),f=(-26,-22),nl=(-80,-122),fl=(-56,-98),h=46),
'lunge':dict(t=50,n=(-26,-12),f=(-158,-148),nl=(-128,-150),fl=(-42,-128),h=14),        # near hand strikes, far knee drawn up
'dash':dict(t=50,n=(-150,-142),f=(8,4),nl=(-130,-150),fl=(-122,-138),h=14),
'flameLash':dict(t=48,n=(150,158),f=(-28,-24),nl=(-138,-165),fl=(-128,-150),h=14),
'flameSweep':dict(t=24,n=(172,176),f=(-62,-42),nl=(-125,-178),fl=(-95,-172),h=26),
'dive':dict(t=8,n=(172,177),f=(-14,-10),nl=(-172,-178),fl=(-164,-172),h=34,g=214),           # head first, both arms ahead, legs streaming
'jumpRise':dict(t=88,n=(-138,-128),f=(-122,-112),nl=(-96,-108),fl=(-90,-98),h=12),
'jumpApex':dict(t=92,n=(-146,-162),f=(-32,-8),nl=(-66,-142),fl=(-42,-128),h=2),
'jumpFall':dict(t=94,n=(174,150),f=(6,34),nl=(-94,-106),fl=(-86,-94),h=-8),
'fallBack':dict(t=148,n=(66,48),f=(44,28),nl=(-26,-48),fl=(-8,-30),h=0,g=220),
'lying':dict(t=178,n=(-12,4),f=(-4,6),nl=(-2,-4),fl=(2,-2),h=0,x=134),
'getup1':dict(t=156,n=(-112,-98),f=(-96,-84),nl=(-6,-30),fl=(6,-20),h=-14,g=242),
'getup2':dict(t=124,n=(-124,-108),f=(-70,-44),nl=(-46,-92),fl=(-30,-78),h=-8,g=236),
'getup3':dict(t=99,n=(-132,-116),f=(-52,-24),nl=(-92,-116),fl=(-76,-102)),
'punchWind':dict(t=98,n=(-168,84),f=(-34,8),nl=(-100,-120),fl=(-74,-98)),               # item swings only: weapon cocked behind the shoulder
'punchHit':dict(t=70,n=(-10,-4),f=(-124,-14),nl=(-120,-138),fl=(-78,-106)),
'slashWide':dict(t=78,n=(-168,-172),f=(-8,-18),nl=(-116,-134),fl=(-72,-98)),
'tuck':dict(t=56,n=(-58,-30),f=(-48,-24),nl=(12,-146),fl=(20,-138),h=-12),
}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR');FLOOR={'hurt','lying'}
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
        q[S+' SHOULDER']=tuple(a+b for a,b in zip(q['NECK'],rot((A[S+' SHOULDER'][0]-A['NECK'][0],A[S+' SHOULDER'][1]-A['NECK'][1]),lean)))
    # the neck follows the torso, the face looks up again by h
    for n in HEAD: q[n]=tuple(a+b for a,b in zip(q['NECK'],rot((A[n][0]-A['NECK'][0],A[n][1]-A['NECK'][1]),lean+h if t<90 else h*0.6+lean*0.6)))
    for c,S in(('n','RIGHT'),('f','LEFT')):
        q[S+' ELBOW']=go(q[S+' SHOULDER'],s[c][0],UA);q[S+' ARM']=go(q[S+' ELBOW'],s[c][1],FA)
        q[S+' KNEE']=go(q[S+' HIP'],s[c+'l'][0],TH);q[S+' LEG']=go(q[S+' KNEE'],s[c+'l'][1],SH)
        e=(s[c][1]-s[c][0]+180)%360-180;k=(s[c+'l'][1]-s[c+'l'][0]+180)%360-180
        if not -12<=e<=155: print('ELBOW',name,S,round(e))
        if not -160<=k<=12: print('KNEE',name,S,round(k))
    low=[]
    for c,S in(('n','RIGHT'),('f','LEFT')):
        low+=[q[S+' LEG'][1]+4+11*max(0,-math.sin(math.radians(s[c+'l'][1]))),q[S+' KNEE'][1]+6,q[S+' ARM'][1]+4+10*max(0,-math.sin(math.radians(s[c][1])))]
    low+=[q['LEFT HIP'][1]+9,q['NECK'][1]+9,q['NOSE'][1]+9,q['RIGHT EAR'][1]+13]
    g=ground or s.get('g') or (248 if name in FLOOR else 230);dy=g-max(low)
    return [{'label':l,'x':q[l][0]/256,'y':(q[l][1]+dy)/256,'z_index':Z[l]} for l in L]
def all_():
    o={'anchor':RAW['anchor']}
    for n in dict.fromkeys([*RAW,*SPEC]):
        if n!='anchor': o[n]=solve(n,{**(derive(RAW[n]) if n in RAW else {}),**SPEC.get(n,{})})
    for i,(dy,da) in enumerate(((0,0),(-2,2),(-3,4),(-2,2)),1): # hover idle: the base's own joints, a 3 px bob, hands drifting
        o[f'idle{i}']=[{**q,'y':q['y']+(dy+(da*-0.5 if 'ARM' in q['label'] else 0))/256} for q in RAW['anchor']]
    return o
if __name__=='__main__':
    sys.path.insert(0,'../../../tools/pixellab');import from_frames as ff;from PIL import Image;from pathlib import Path
    k=all_();json.dump(k,open('kp.json','w'));json.dump(k['anchor'],open('anchor_kp.json','w'))
    n=list(k);ff.overlay([Image.open(f'src/{x}.png').convert('RGBA').point(lambda v:v) if Path(f'src/{x}.png').exists() else Image.new('RGBA',(256,256)) for x in n],[k[x] for x in n],n,sys.argv[1])
