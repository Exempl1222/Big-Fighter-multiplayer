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
UA=FA=23.5 # her near arm (23.3 and 22.6); both sides use the near side's lengths, the far one is foreshortened in the base
TH=max(d(s+' HIP',s+' KNEE') for s in('LEFT','RIGHT'));SH=max(d(s+' KNEE',s+' LEG') for s in('LEFT','RIGHT'))
SPEC={ # n = near arm/leg = ICE (leads), f = far arm/leg = FIRE. tw = shoulder turn (negative brings the fire shoulder forward), plant=0 lets a foot leave the floor
# basics
'solsticeFrostWind':dict(t=88,n=(-105,42),f=(-125,-40),nl=(-70,-94),fl=(-106,-120)),
'solsticeFrostJab':dict(t=80,n=(0,2),f=(-130,-60),nl=(-62,-90),fl=(-118,-130)),
'solsticeEmberWind':dict(tw=1.25,t=96,n=(-25,25),f=(-172,-80),nl=(-62,-92),fl=(-104,-124)),
'solsticeEmberCross':dict(tw=-.7,t=70,n=(-115,20),f=(2,0),nl=(-60,-92),fl=(-128,-142)),
'solsticeThermalWind':dict(tw=.6,t=64,n=(-30,75),f=(-128,-50),nl=(-24,-112),fl=(-88,-146)),
'uppercutHit':dict(tw=-.8,t=96,n=(-125,-45),f=(18,84),nl=(-74,-94),fl=(-108,-124)),
'recoverHigh':dict(tw=1,t=78,n=(-72,-8),f=(-126,-52),nl=(-60,-94),fl=(-112,-128)),
'recoverLow':dict(plant=0,t=58,n=(-88,-30),f=(-160,-120),nl=(-20,-115),fl=(-95,-165)),
'recoverRaise':dict(tw=-.3,t=90,n=(-82,-10),f=(8,52),nl=(-70,-93),fl=(-106,-120)),
'dash':dict(plant=0,t=52,n=(-145,-62),f=(-158,-75),nl=(-28,-108),fl=(-138,-168)),
'solsticeFlareLunge':dict(tw=-.8,t=52,n=(-150,-120),f=(8,-2),nl=(-22,-108),fl=(-146,-154)),
'solsticeDiveWind':dict(plant=0,t=72,n=(-28,8),f=(165,100),free=1,nl=(-8,-128),fl=(-40,-150),g=226),
'solsticeEmberDive':dict(plant=0,tw=-.9,t=14,n=(-168,-176),f=(-10,-6),nl=(-168,-176),fl=(-158,-190),h=30,g=190,x=112),
# strings
'pushGather':dict(t=106,n=(180,140),f=(-75,-25),free=1,nl=(-52,-92),fl=(-88,-122),h=-4),       # Rime Lock tell: ice palm cocked up BEHIND the crest
'pushPalms':dict(t=62,n=(-4,0),f=(-155,-135),nl=(-40,-98),fl=(-138,-150)),
'risingSpin':dict(plant=0,tw=-.3,t=94,n=(4,46),f=(48,74),nl=(12,-84),fl=(-92,-98),g=246),     # Steam Rise: both arms scoop up over a driven knee
'sweepKick':dict(tw=-.8,t=48,n=(-150,-130),f=(-38,-30),nl=(-18,-122),fl=(-138,-172)),          # Cinder Sweep: fire hand rakes the floor
# specials
'windPalm':dict(t=98,n=(22,20),f=(-118,-10),nl=(-58,-88),fl=(-100,-120)),                      # frost bolt
'cast':dict(tw=-.8,t=94,n=(-140,-52),f=(22,20),nl=(-62,-90),fl=(-108,-124)),                   # fire bolt
'solsticeFlareStep':dict(plant=0,tw=-.9,t=44,n=(-162,-168),f=(-14,68),nl=(-24,-104),fl=(-146,-160)),
'solsticeAshPillar':dict(tw=-.9,t=84,n=(-128,-95),f=(42,62),nl=(-56,-94),fl=(-114,-130)),
'solsticeRimeGather':dict(plant=0,t=14,n=(0,0),f=(140,122),free=1,nl=(8,-118),fl=(-84,-170),h=46,fix=(('RIGHT',' LEG',237,-8),('RIGHT',' ARM',236,-26))),  # Rime Ring tell: ice palm on the floor, fire arm high behind
'solsticeRimeSpikes':dict(t=100,n=(52,66),f=(-140,-128),nl=(-72,-90),fl=(-106,-116)),
'powerFlex':dict(tw=.2,t=78,n=(-70,72),f=(-62,88),nl=(-40,-106),fl=(-98,-138)),
'armsRaised':dict(t=94,n=(8,86),f=(172,94),free=1,nl=(-62,-90),fl=(-116,-126),h=4),
'castUp':dict(t=98,n=(46,72),f=(-116,-108),nl=(-66,-90),fl=(-110,-120)),                       # Equinox 1: ice arm up, fire arm down, like clock hands
'groundRaise':dict(t=60,n=(-24,-18),f=(168,140),free=1,nl=(-30,-106),fl=(-128,-150)),          # Equinox 2: ice palm presses the ice row out
'solsticeEquinoxHold':dict(tw=-.4,t=84,n=(-32,40),f=(-6,52),nl=(-48,-104),fl=(-104,-134)),      # Equinox 3: both hands gather in front
'powerBurst':dict(tw=-.9,t=88,n=(-168,-176),f=(28,34),nl=(-44,-94),fl=(-120,-136)),            # Equinox 4: fire hand rips up and forward
'solsticeRoar':dict(tw=.9,t=54,n=(-84,-24),f=(-172,-96),nl=(-30,-116),fl=(-84,-146),h=-14),       # phase change: folds over
'solsticeMeltdown':dict(t=112,n=(34,40),f=(146,140),nl=(-48,-86),fl=(-124,-132),h=18),         # then bursts open
# reactions
'defend':dict(tw=-.5,t=98,n=(-28,72),f=(-8,84),nl=(-62,-92),fl=(-104,-124)),
'defendHit':dict(tw=-.5,t=110,n=(-22,80),f=(0,92),nl=(-52,-84),fl=(-94,-128),h=-6),
'hurt':dict(t=126,n=(8,0),f=(-150,-140),nl=(-48,-84),fl=(-84,-132),h=34),
'fallBack':dict(h=15,plant=0,t=150,n=(52,50),f=(36,30),nl=(-26,-48),fl=(-8,-30),g=220),
'lying':dict(g=246,free=1,h=37,plant=0,t=178,n=(24,-22),f=(-6,4),nl=(-2,-4),fl=(4,-2),x=134),
'getup1':dict(plant=0,t=150,n=(-66,-24),f=(-112,-88),nl=(28,-96),fl=(6,-14),h=-14,fix=(('RIGHT',' LEG',237,4),)),
'getup2':dict(plant=0,t=104,n=(-84,-24),f=(-116,-92),nl=(18,-104),fl=(-10,-128),h=-8,fix=(('RIGHT',' LEG',237,8),('LEFT',' LEG',235,-6))),
'getup3':dict(plant=0,t=70,n=(-62,-20),f=(-120,-92),nl=(-6,-112),fl=(-84,-168),fix=(('RIGHT',' LEG',237,2),)),
'crouch':dict(plant=0,t=62,n=(-50,15),f=(-110,-40),nl=(-15,-118),fl=(-78,-160),fix=(('RIGHT',' LEG',237,4),)),
'jumpRise':dict(plant=0,t=86,n=(-118,-100),f=(-138,-122),nl=(-14,-106),fl=(-98,-114),h=8),
'jumpApex':dict(plant=0,t=80,n=(-32,18),f=(-150,-118),nl=(-8,-128),fl=(-50,-150)),
'jumpFall':dict(plant=0,t=92,n=(20,46),f=(158,132),free=1,nl=(-58,-104),fl=(-96,-132)),
'tuck':dict(plant=0,t=48,n=(-72,-128),f=(-60,-120),nl=(40,-112),fl=(30,-120),h=-20,free=1),
# items (weapon in the near, ice hand)
'punchWind':dict(free=1,t=98,n=(172,100),f=(-126,-52),nl=(-62,-94),fl=(-102,-122)),
'punchHit':dict(t=72,n=(4,-6),f=(-142,-122),nl=(-52,-96),fl=(-122,-138)),
'lunge':dict(t=54,n=(4,0),f=(-160,-150),nl=(-22,-108),fl=(-146,-154)),
'slashWide':dict(t=74,n=(-30,-36),f=(174,166),free=1,nl=(-46,-98),fl=(-122,-138)),
'dive':dict(plant=0,t=14,n=(2,0),f=(-172,-178),nl=(-168,-176),fl=(-158,-190),h=30,g=190,x=112),
'holdOverhead':dict(t=90,n=(58,92),f=(124,88),free=1,nl=(-70,-92),fl=(-108,-118)),
'throwRelease':dict(tw=.2,t=64,n=(8,-2),f=(20,10),nl=(-46,-100),fl=(-126,-144)),
'handsToHead':dict(tw=0,t=98,n=(-38,88),f=(-24,100),nl=(-72,-92),fl=(-104,-114)),
'spreadArms':dict(tw=-.3,t=90,n=(-44,18),f=(-30,30),nl=(-70,-92),fl=(-106,-116)),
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
        if not -12<=e<=155 and not s.get('free'): print('ELBOW',name,S,round(e))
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
    # floor contact for kneeling and rising poses: fix=(limb,floor y,x shift) moves an ankle or wrist to the floor with two-bone IK
    for S,end,y,sx in s.get('fix',()):
        a,m,L1,L2=(' HIP',' KNEE',TH,SH) if end==' LEG' else (' SHOULDER',' ELBOW',UA,FA)
        hx,hy=q[S+a];fx,fy=q[S+end][0]+sx,y-dy;D=math.dist((hx,hy),(fx,fy));r=min(D,L1+L2-1)
        if D>r: fx,fy=hx+(fx-hx)*r/D,hy+(fy-hy)*r/D;print('SHORT',name,S+end,round(D-r))
        g0=math.atan2(-(fy-hy),fx-hx);k=math.acos(max(-1,min(1,(L1*L1+r*r-L2*L2)/(2*L1*r))))*(1 if end==' LEG' else -1)
        q[S+m]=(hx+L1*math.cos(g0+k),hy-L1*math.sin(g0+k));q[S+end]=(fx,fy)
    return [{'label':l,'x':q[l][0]/256,'y':(q[l][1]+dy)/256,'z_index':Z[l]} for l in L]
DY=(0,1,3,2)
def idle(i): # breathing: the body sinks DY px over planted feet, the lead hand drifts with it
    q={l:list(A[l]) for l in L};dy=DY[i]
    for l in L:
        if 'LEG' not in l and 'KNEE' not in l: q[l][1]+=dy
    for a in('RIGHT ARM','LEFT ARM'): q[a][1]+=dy*.7
    for S in('LEFT','RIGHT'): q[S+' KNEE'][0]+=dy*.8;q[S+' KNEE'][1]+=dy*.4
    return [{'label':l,'x':q[l][0]/256,'y':q[l][1]/256,'z_index':Z[l]} for l in L]
def all_(): return {'anchor':RAW['anchor'],**{f'idle{i+1}':idle(i) for i in range(4)},**{n:solve(n,s) for n,s in SPEC.items()}}
SEG=[(s+' '+a,s+' '+b) for s in('LEFT','RIGHT') for a,b in(('SHOULDER','ELBOW'),('ELBOW','ARM'),('HIP','KNEE'),('KNEE','LEG'))]
def dummy(kp,z=2,flank=False): # coloured mannequin: orange = fire (far), blue = ice (near)
    from PIL import Image,ImageDraw
    p={l:(x*z,y*z) for l,(x,y) in P(kp).items()};im=Image.new('RGB',(256*z,256*z),(108,118,128));d=ImageDraw.Draw(im);d.line([(0,248*z),(256*z,248*z)],fill=(70,78,86),width=2)
    e=lambda c,r,f:d.ellipse((c[0]-r*z,c[1]-r*z,c[0]+r*z,c[1]+r*z),fill=f)
    def limb(a,b,w,c): d.line([p[a],p[b]],fill=c,width=round(w*z));e(p[a],w/2,c);e(p[b],w/2,c)
    F1,F2,I1,I2=(236,112,36),(196,70,30),(190,220,240),(116,166,212);body=(150,195,225)
    if flank: F1,F2,I1,I2,body=I1,I2,F1,F2,(214,92,40)
    hp=mid({k:v for k,v in p.items()});hc=((p['NOSE'][0]+p['RIGHT EAR'][0])/2-2*z,(p['NOSE'][1]+p['RIGHT EAR'][1])/2-2*z)
    a0=ang(p['RIGHT EAR'],p['NOSE'])-ANG0
    d2=lambda s,lo,up:(limb(s+' HIP',s+' KNEE',14,up),limb(s+' KNEE',s+' LEG',11,lo),e((p[s+' LEG'][0]+3*z,p[s+' LEG'][1]+4*z),6,lo))
    ar=lambda s,lo,up:(limb(s+' SHOULDER',s+' ELBOW',10,up),limb(s+' ELBOW',s+' ARM',8,lo),e(p[s+' ARM'],6,lo))
    ar('LEFT',F1,F2);d2('LEFT',F1,F2)
    for k in range(8):
        a=math.radians(-90+45*k+a0+90);b=lambda r,o:(hc[0]+r*z*math.cos(a+o),hc[1]-r*z*math.sin(a+o));deg=(45*k)%360
        d.polygon([b(18,-.28),b(18,.28),b(38,0)],fill=(120,185,225) if deg in(0,45,315) else (250,190,60)) if deg!=270 else None
    d.line([p['NECK'],hp],fill=body,width=24*z);d2('RIGHT',I1,I2);e(hc,17,(150,50,36));e(((hc[0]*2+p['NOSE'][0]*3)/5,(hc[1]*2+p['NOSE'][1]*3)/5),9,(240,246,250));ar('RIGHT',I1,I2)
    return im
NAME=dict(solsticeFrostWind='Frost Jab wind-up',solsticeFrostJab='Frost Jab',solsticeEmberWind='Ember Cross wind-up',solsticeEmberCross='Ember Cross',solsticeThermalWind='Thermal Upper wind-up',uppercutHit='Thermal Upper',
 recoverHigh='recover (mid)',recoverLow='recover (low)',recoverRaise='recover (raise)',dash='run attack start',solsticeFlareLunge='run attack',solsticeDiveWind='jump attack wind-up',solsticeEmberDive='jump attack',pushGather='RIME LOCK TELL',pushPalms='Rime Lock',
 risingSpin='Steam Rise',sweepKick='Cinder Sweep',windPalm='Frost bolt',cast='Fire bolt',solsticeFlareStep='Flare Step',solsticeAshPillar='Pillar of Ash',solsticeRimeGather='RIME RING TELL',solsticeRimeSpikes='Rime Ring',powerFlex='Twin Aura 1',armsRaised='Twin Aura 2',
 castUp='Equinox 1 (tell)',groundRaise='Equinox 2 (ice row)',solsticeEquinoxHold='Equinox 3 (hold)',powerBurst='Equinox 4 (fire row)',solsticeRoar='phase change 1',solsticeMeltdown='phase change 2',defend='block',defendHit='block hit',
 punchWind='item wind-up',punchHit='item toss',lunge='spear thrust',slashWide='sword slash',dive='spear jump',holdOverhead='carry crate',throwRelease='throw',handsToHead='drink',spreadArms='read scroll')
ANG0=ang(A['RIGHT EAR'],A['NOSE'])
if __name__=='__main__':
    from PIL import ImageDraw,Image
    k=all_();json.dump(k,open('kp.json','w'));json.dump(k['anchor'],open('anchor_kp.json','w'))
    n=[x for x in k if x!='anchor'];c=9;z=1;W=256
    def bone(q,a,b): return math.dist(q[a],q[b])
    for x in n:
        q=P(k[x]);r=[bone(q,a,b)/(UA if 'ARM' in b or 'ELBOW' in b else TH if 'KNEE' in b else SH) for a,b in SEG]+[math.dist(q['NECK'],mid(q))/TORSO]
        off=[round(v,2) for v in r if abs(v-1)>.05];xs=[v[0] for v in q.values()];ys=[v[1] for v in q.values()]
        hy=(q['NOSE'][1]+q['RIGHT EAR'][1])/2;hx=(q['NOSE'][0]+q['RIGHT EAR'][0])/2
        w=[]; 
        if off and not x.startswith('idle'): w.append(f'bones {off}')
        if min(xs+[hx-40])<4 or max(xs+[hx+36])>250 or min(ys+[hy-42])<4: w.append(f'edge x {min(xs+[hx-40]):.0f}-{max(xs+[hx+36]):.0f} y {min(ys+[hy-42]):.0f}')
        if w: print(x,*w)
    o=Image.new('RGB',(c*W,-(-len(n)//c)*(W-10)),(108,118,128))
    for i,x in enumerate(n):
        im=dummy(k[x],2).resize((W,W),Image.LANCZOS);ImageDraw.Draw(im).text((4,8),NAME.get(x,x),fill='white',font_size=17);o.paste(im,(i%c*W,i//c*(W-10)))
    o.save(sys.argv[1]);print(len(n),'poses')
