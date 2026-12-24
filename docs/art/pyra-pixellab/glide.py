"""Pyra's glides: 8-frame skeletons built from the pose solver, no steps. Writes glide_kp.json, prints the numbers, checks the loop."""
import json,math
from pose import solve,RAW,A
TAU=2*math.pi
def slow(i):
    """Pure hover: torso, head and arms locked, near palm up in front holding a flame ready, only the feet drift a little. The bob, coat and hair carry the motion."""
    p=TAU*i/8
    return dict(t=79,n=(-84,-4),f=(-130,-112),nl=(-104+1.5*math.sin(p-.9),-119+2.5*math.sin(p-1.6)),fl=(-99-1.5*math.sin(p-.9),-113-2.5*math.sin(p-1.6)),h=8)
def fast(i):
    """Flame flight: head tipped into the flight line, both hands swept behind as jets, near one over her back, far one under her hip."""
    p=TAU*i/8;c=math.cos(p)
    return dict(t=35+1*c,n=(-166+1.5*math.sin(p),-160+2*math.sin(p-.6)),f=(-134-1.5*math.sin(p),-124-2*math.sin(p-.6)),nl=(-147+2*math.sin(p-.9),-154+3*math.sin(p-1.6)),fl=(-143-2*math.sin(p-.9),-150-3*math.sin(p-1.6)),h=20-c)
BOB={'slow':4.5,'fast':2.5} # canvas px, whole body, one rise a loop
HOVER={}
def build():
    """Whole body rides one sine: hip height from the mean pose with its lowest point 18 px over the floor, never from the kicking feet."""
    o={}
    for n,f in(('slow',slow),('fast',fast)):
        F=[f(i) for i in range(8)];hy=lambda k:sum(q['y'] for q in k if 'HIP' in q['label'])/2
        K=[solve(f'{n}{i+1}',x) for i,x in enumerate(F)];H=sum(map(hy,K))/8
        for i,k in enumerate(K):
            d=H-hy(k)-BOB[n]/256*(1-math.cos(TAU*i/8))/2
            o[f'{n}{i+1}']=[{**q,'y':q['y']+d} for q in k]
    return o
if __name__=='__main__':
    k=build();json.dump(k,open('glide_kp.json','w'));pt=lambda n:{q['label']:(q['x']*256,q['y']*256) for q in k[n]}
    G=88/158
    for n,f in(('slow',slow),('fast',fast)):
        P=[pt(f'{n}{i+1}') for i in range(8)];S=[f(i) for i in range(8)]
        print(f"{n}: pitch",[round(90-s['t'],1) for s in S],'\n near arm',[round(s['n'][0]) for s in S],'far arm',[round(s['f'][0]) for s in S],'\n hover game px',[round((248-max(p[x+' LEG'][1]+4+11*max(0,-math.sin(math.radians(z[y][1]))) for x,y in(('RIGHT','nl'),('LEFT','fl'))))*G,1) for p,z in zip(P,S)],'body rise game px',[round((P[0]['NECK'][1]-p['NECK'][1])*G,1) for p in P],'head y',[round(p['NOSE'][1],1) for p in P])
        mv=[max(math.dist(P[i][l],P[(i+1)%8][l]) for l in P[0]) for i in range(8)];print(' biggest joint move per frame',[round(m,1) for m in mv],'| 8->1:',round(mv[7],1),'of max',round(max(mv[:7]),1))
