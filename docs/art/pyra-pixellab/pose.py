"""Every Pyra pose skeleton on the BASE's own bone lengths. Angles come from her old frame (kp_raw.json) or are set by hand in SPEC.
Degrees: 0 forward, 90 up, -90 down, 180 back. t = torso (hip to neck; 90 upright, 35 pitched), n/f = near/far arm (upper, fore),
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
SPEC={
# gather: both hands cupped round an empty ball in front of the chest, near hand on top
'orbHold':dict(t=84,n=(-55,38),f=(-88,2),nl=(-82,-105),fl=(-95,-130),h=-4),
# whip: lead arm lashes low and forward, trailing arm thrown high behind, legs streaming back together
'flameLash':dict(t=48,n=(-28,-24),f=(150,158),nl=(-128,-150),fl=(-138,-165),h=14),
# floor sweep: body almost flat, lead arm skims the floor, knees tucked under
'flameSweep':dict(t=24,n=(-62,-42),f=(172,176),nl=(-95,-172),fl=(-125,-178),h=26),
# release: chest out, head back, arms flung into a wide V, legs apart
'powerBurst':dict(t=100,n=(38,52),f=(138,130),nl=(-68,-84),fl=(-112,-128),h=10),
# charge: elbows forward, both fists drawn up beside the temples, knees pulled in
'powerFlex':dict(t=86,n=(-12,112),f=(6,118),nl=(-60,-112),fl=(-78,-128),h=-8),
'groundRaise':dict(t=88,n=(48,62),f=(62,74),nl=(-76,-96),fl=(-104,-124),h=10),
'castUp':dict(t=88,n=(-112,-98),f=(62,70),nl=(-86,-98),fl=(-98,-122),h=10),
'jumpApex':dict(t=92,n=(-8,12),f=(172,164),nl=(-70,-120),fl=(-92,-104),h=4),
'dash':dict(t=52,n=(-150,-140),f=(8,4),nl=(-122,-138),fl=(-130,-150),h=14),
'pushPalms':dict(t=76,n=(-6,4),f=(8,8),nl=(-80,-100),fl=(-112,-128)),
'windPalm':dict(t=72,n=(4,8),f=(-150,-140),nl=(-80,-104),fl=(-118,-138)),
'cast':dict(t=90,n=(0,2),f=(-118,-104),nl=(-86,-96),fl=(-96,-112)),
}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR');FLOOR={'hurt','lying'}
def rot(v,a): a=math.radians(a);x,y=v;return(x*math.cos(a)+y*math.sin(a),-x*math.sin(a)+y*math.cos(a)) # canvas y down, ccw
def go(o,a,l): a=math.radians(a);return(o[0]+l*math.cos(a),o[1]-l*math.sin(a))
def derive(k):
    p=P(k);s={};s['t']=ang(mid(p),p['NECK'])
    for n,S in(('n','LEFT'),('f','RIGHT')):
        s[n]=(ang(p[S+' SHOULDER'],p[S+' ELBOW']),ang(p[S+' ELBOW'],p[S+' ARM']));s[n+'l']=(ang(p[S+' HIP'],p[S+' KNEE']),ang(p[S+' KNEE'],p[S+' LEG']))
    return s
def solve(name,s,ground=None):
    t=s['t'];lean=t-T0;h=s.get('h',max(-14,min(24,-0.35*(t-90))) if t<90 else 0)
    H=(s.get('x',134.5),0.);q={}
    q['NECK']=go(H,t,TORSO)
    for S in('LEFT','RIGHT'):
        q[S+' HIP']=tuple(a+b for a,b in zip(H,rot((A[S+' HIP'][0]-AH[0],A[S+' HIP'][1]-AH[1]),lean)))
        q[S+' SHOULDER']=tuple(a+b for a,b in zip(q['NECK'],rot((A[S+' SHOULDER'][0]-A['NECK'][0],A[S+' SHOULDER'][1]-A['NECK'][1]),lean)))
    # the neck follows the torso, the face looks up again by h
    for n in HEAD: q[n]=tuple(a+b for a,b in zip(q['NECK'],rot((A[n][0]-A['NECK'][0],A[n][1]-A['NECK'][1]),lean+h if t<90 else h*0.6+lean*0.6)))
    for c,S in(('n','LEFT'),('f','RIGHT')):
        q[S+' ELBOW']=go(q[S+' SHOULDER'],s[c][0],UA);q[S+' ARM']=go(q[S+' ELBOW'],s[c][1],FA)
        q[S+' KNEE']=go(q[S+' HIP'],s[c+'l'][0],TH);q[S+' LEG']=go(q[S+' KNEE'],s[c+'l'][1],SH)
        e=(s[c][1]-s[c][0]+180)%360-180;k=(s[c+'l'][1]-s[c+'l'][0]+180)%360-180
        if not -12<=e<=155: print('ELBOW',name,S,round(e))
        if not -160<=k<=12: print('KNEE',name,S,round(k))
    low=[]
    for c,S in(('n','LEFT'),('f','RIGHT')):
        low+=[q[S+' LEG'][1]+4+11*max(0,-math.sin(math.radians(s[c+'l'][1]))),q[S+' KNEE'][1]+6,q[S+' ARM'][1]+4+10*max(0,-math.sin(math.radians(s[c][1])))]
    g=ground or (248 if name in FLOOR else 230);dy=g-max(low)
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
