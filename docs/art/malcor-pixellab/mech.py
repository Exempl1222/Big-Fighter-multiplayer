"""Body mechanics check for Malcor's mace poses. Arms are solved in 3D (x forward, y up, z towards the viewer; near = RIGHT = +z), so a pose that
passes is one a person could hold. Rule of the grip: the LEFT (far) hand never leaves the bottom of the handle, the RIGHT (near) hand joins ABOVE it and drives.
Limits (degrees): elbow bends 0..150 and only one way; forearm twist 85 each way (+50 from the shoulder when the arm is straight); shaft against forearm 35..140;
upper arm no more than 60 behind the body or 50 across the chest; upper arm roll 95."""
import numpy as np,math
import pose
UA,FA=pose.UA,pose.FA+pose.FIST;SW=15;GAP=14
V=lambda *a:np.array(a,float);U=lambda v:v/max(1e-9,np.linalg.norm(v));deg=lambda c:math.degrees(math.acos(max(-1,min(1,c))))
D=lambda a:V(math.cos(math.radians(a)),math.sin(math.radians(a)),0)
def frame(t,yaw): # torso axes: up, front, and the RIGHT side; yaw>0 turns the chest to the viewer (right shoulder back)
    up=D(t);f=D(t-90);z=V(0,0,1);y=math.radians(yaw);return up,f*math.cos(y)+z*math.sin(y),z*math.cos(y)-f*math.sin(y)
def shoulders(neck,t,yaw): up,fr,rt=frame(t,yaw);return {'RIGHT':neck-up*7+rt*SW,'LEFT':neck-up*7-rt*SW}
def judge(sh,el,fi,shaft,F,S): # -> (cost, problems, numbers)
    up,fr,rt=F;out=rt if S=='RIGHT' else -rt;u=U(el-sh);w=U(fi-el);bend=deg(u@w);P=[];c=0
    a=(u@fr,u@up,u@out)
    def lim(v,lo,hi,n):
        nonlocal c
        e=max(lo-v,v-hi,0);c+=e*e
        if e>3: P.append(f'{n} {v:.0f} (limit {lo if v<lo else hi})')
    lim(bend,0,150,'elbow bend')
    back=math.degrees(math.asin(max(-1,min(1,-a[0]))));lim(back,-90,60 if a[1]<-.2 or a[2]>.5 else 25,'arm behind body')
    across=math.degrees(math.asin(max(-1,min(1,-a[2]))));lim(across,-90,50 if a[0]>0 else 15,'arm across chest')
    # neutral flexion direction for this upper arm: carry "front" along the shortest swing from hanging
    d=-up;ax=np.cross(d,u);s=np.linalg.norm(ax);k=d@u
    if s<1e-6: n=fr
    else: ax/=s;n=fr*k+np.cross(ax,fr)*s+ax*(ax@fr)*(1-k)
    roll=tw=0
    if bend>12:
        fl=U(w-(w@u)*u);side=np.cross(u,n);roll=math.degrees(math.atan2(fl@side,fl@n));lim(abs(roll),0,95,'upper arm roll')
        h=U(u-(u@w)*w)*-1;thumb=-h # flexion direction seen from the forearm: thumb side when the hand is neutral
        thumb=U((w@u)*w-u)*1
    else: thumb=U(n-(n@w)*w)
    ga=deg(shaft@w) if shaft is not None else 90
    if shaft is not None:
        sp=shaft-(shaft@w)*w
        if np.linalg.norm(sp)>.2: tw=deg(U(sp)@thumb);lim(tw,0,85+(50 if bend<25 else 0),'forearm twist')
        lim(ga,35,140,'wrist, shaft to forearm')
    # comfort: elbow low, little twist
    c+=.004*tw+.003*abs(roll)+.4*max(0,a[1])+.002*abs(ga-100);return c,P,dict(bend=bend,twist=tw,wrist=ga,roll=roll)
def arm(sh,fi,shaft,F,S,hint=None): # best elbow on the circle of possible ones
    v=fi-sh;r=np.linalg.norm(v);P0=[]
    if r>UA+FA: P0=[f'too far by {r-UA-FA:.0f}px'] if r-UA-FA>1 else [];fi=sh+U(v)*(UA+FA-.05);v=fi-sh;r=np.linalg.norm(v)
    if r<abs(FA-UA)+1: r=abs(FA-UA)+1
    a=(UA*UA+r*r-FA*FA)/(2*r);h=math.sqrt(max(0,UA*UA-a*a));n=U(v);p=U(np.cross(n,V(0,0,1)) if abs(n[2])<.95 else np.cross(n,V(1,0,0)));q=np.cross(n,p);best=None
    for i in range(0,360,4):
        e=sh+n*a+(p*math.cos(math.radians(i))+q*math.sin(math.radians(i)))*h;c,P,N=judge(sh,e,fi,shaft,F,S)
        if hint is not None: c+=.6*np.linalg.norm(e-hint)
        if best is None or c<best[0]: best=(c,e,P,N)
    return best[1],P0+best[2],best[3],fi
def flat(q,two): # an old 2D pose as drawn: every depth that fits is tried and the kindest one is reported
    y=lambda p:V(p[0],-p[1],0);t=pose.ang(pose.mid(q),q['NECK']);sd=U(y(q['prop top'])-y(q['prop bottom']));out={}
    for S in(('LEFT','RIGHT') if two else ('LEFT',)):
        b=None;w,e=y(q[S+' ARM']),y(q[S+' ELBOW']);fi0=w+(w-e)/pose.FA*pose.FIST
        for yaw in range(-40,61,20):
            F=frame(t,yaw)
            for z in range(-20,31,10):
                sh=y(q[S+' SHOULDER']);sh[2]=SW if S=='RIGHT' else -SW;el=e.copy();c1=[]
                el[2]=sh[2];fi=fi0.copy();fi[2]=sh[2] # drawn at full length, so the drawn arm lies in the picture plane
                c,P,N=judge(sh,el,fi,sd,F,S)
                if b is None or c<b[0]: b=(c,P,N)
        out[S]=b[1]
    return out
if __name__=='__main__':
    import json;K=json.load(open('kp_px.json'));bad=0
    for n,s in pose.SPEC.items():
        if n in pose.BACK or n=='lying': continue
        r={k:v for k,v in flat(K[n],n in pose.TWO).items() if v}
        if r: bad+=1;print(n,r)
    print(bad,'poses fail')
