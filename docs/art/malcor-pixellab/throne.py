"""Stage 6 intro: seated on the throne and rising from it, facing the viewer. Skeletons only, free. python3 throne.py <throne.png> <out.png>
Same 3D bones and joint limits as mech.py, seen from the front and slightly above: x towards the viewer, y up, z to his right (screen left). Floor of the dais y=0."""
import sys,math,json
ARG=sys.argv[1:];sys.argv=['x']
import numpy as np
from PIL import Image,ImageDraw
import pose,mech
from mech import V,U,D
TILT=.22;G=.789*1.0 # canvas px to game px
NEAR,FAR=(255,150,60),(90,170,255);HIPW,FOOT=8,9
# hip height and depth, torso lean (90 upright), feet (depth, width), knees out, fists from the neck (viewer, up, his right), mace angle
P={'throneSit':dict(hip=(0,46),t=94,foot=(33,21),L=(22,-26,-37),R=(20,-17,41),a=90),
'throneRise':dict(hip=(8,66),t=66,foot=(22,20),L=(20,-14,-39),R=(-2,-32,41),a=90)}
def solve(s):
    H=V(s['hip'][0],s['hip'][1],0);n=H+D(s['t'])*pose.TORSO;F=mech.frame(s['t'],0);sh=mech.shoulders(n,s['t'],0);J={'NECK':n};bad=[]
    for S,k in(('LEFT',-1),('RIGHT',1)):
        h=H+V(0,0,k*HIPW);an=V(s['foot'][0],FOOT,k*s['foot'][1]);v=an-h;r=np.linalg.norm(v)
        if r>pose.TH+pose.SH: bad.append(f'{S} leg {r-pose.TH-pose.SH:.0f}px too long');r=pose.TH+pose.SH-.1
        a=(pose.TH**2+r*r-pose.SH**2)/(2*r);u=U(v);out=V(1,.35,k*.35);out=U(out-(out@u)*u);kn=h+u*a+out*math.sqrt(max(0,pose.TH**2-a*a))
        bend=180-mech.deg(U(h-kn)@U(an-kn))
        if bend>140: bad.append(f'{S} knee {bend:.0f}')
        J[S+' HIP'],J[S+' KNEE'],J[S+' LEG']=h,kn,an
        d=V(0,1,0) if S=='LEFT' else None;e,Pb,N,f=mech.arm(sh[S],n+V(*s[S[0]]),d,F,S);bad+=[S+' '+x for x in Pb]
        J[S+' SHOULDER'],J[S+' ELBOW'],J[S+' FIST']=sh[S],e,f;J[S+' ARM']=e+(f-e)*pose.FA/(pose.FA+pose.FIST)
    J['HEAD']=n+U(D(s['t'])*.6+V(0,1,0))*17+V(2,0,0);return J,bad
YAW=0. # degrees he has turned towards screen right
def scr(p,o): c,s=math.cos(math.radians(YAW)),math.sin(math.radians(YAW));return (o[0]-p[2]*c+p[0]*s,o[1]-p[1]+TILT*(p[0]*c+p[2]*s))
def draw(J,o,size):
    im=Image.new('RGBA',size);d=ImageDraw.Draw(im);Q={k:scr(v,o) for k,v in J.items()};O=(20,20,26);Gy=(150,152,165)
    def limb(a,b,w,c):
        d.line([a,b],fill=O,width=w+4)
        for f,e in((O,2),(c,0)):
            if not e: d.line([a,b],fill=c,width=w)
            for z in(a,b): d.ellipse((z[0]-w/2-e,z[1]-w/2-e,z[0]+w/2+e,z[1]+w/2+e),fill=f)
    dim=lambda c,f:tuple(int(x*f) for x in c)
    h=Image.open('parts/halo.png').convert('RGBA');hx,hy=Q['HEAD'];im.alpha_composite(h,(round(hx-40),round(hy-42)))
    c=[Q['RIGHT SHOULDER'],Q['LEFT SHOULDER'],Q['LEFT HIP'],Q['RIGHT HIP']];d.polygon(c,fill=(196,198,210),outline=O);limb(Q['RIGHT SHOULDER'],Q['LEFT SHOULDER'],9,(196,198,210));limb(Q['RIGHT HIP'],Q['LEFT HIP'],11,(170,172,186))
    for S in('LEFT','RIGHT'):
        limb(Q[S+' HIP'],Q[S+' KNEE'],13,Gy);limb(Q[S+' KNEE'],Q[S+' LEG'],10,dim(Gy,.8));x,y=Q[S+' LEG'];d.ellipse((x-7,y-2,x+7,y+11),fill=Gy,outline=O,width=2)
    d.ellipse((hx-13,hy-16,hx+13,hy+15),fill=(60,62,74),outline=O,width=2);d.ellipse((hx-7,hy-7,hx+7,hy+11),fill=(214,165,60))
    for S,k in(('LEFT',FAR),('RIGHT',NEAR)): limb(Q[S+' SHOULDER'],Q[S+' ELBOW'],9,dim(k,.75));limb(Q[S+' ELBOW'],Q[S+' ARM'],8,k)
    x,y=Q['LEFT FIST'];im.alpha_composite(Image.open('parts/mace.png').convert('RGBA'),(round(x-16),round(y-88)))
    for S,k in(('LEFT',FAR),('RIGHT',NEAR)): x,y=Q[S+' FIST'];d.ellipse((x-7,y-7,x+7,y+7),fill=k,outline=O,width=2)
    return im,Q
if __name__=='__main__':
    T=Image.open(ARG[0]).convert('RGBA');k=3;W=Image.new('RGB',(4*620,640),(58,54,72));dd=ImageDraw.Draw(W);out={}
    for i,(n,s) in enumerate(P.items()):
        J,bad=solve(s);print(n,bad or 'joints OK',{a:[round(float(z)) for z in v] for a,v in J.items() if 'FIST' in a or a=='HEAD'})
        z=.789*k;im,Q=draw(J,(150,216),(300,256));out[n]={a:list(map(float,v)) for a,v in Q.items()};im=im.resize((round(300*z),round(256*z)),0)
        a=Image.new('RGBA',(620,640),(58,54,72,255));X,Y=310,168*k+30 # back edge of the dais floor, under the seat
        a.alpha_composite(T.resize((288*k,271*k),0).crop((143*k-310,0,143*k+310,610)),(0,30));a.alpha_composite(im,(round(X-150*z),round(Y-216*z)));W.paste(a,(i*620,0));dd.text((i*620+10,5),{'throneSit':'1. Seated: his real size on the Stage 6 throne','throneRise':'2. Rising: free hand pushes off the armrest'}[n],fill='white',font_size=22)
        p=Image.new('RGBA',(620,640),(112,117,132,255));p.alpha_composite(im,(round(310-150*z),round(Y-216*z)));W.paste(p,((i+2)*620,0));dd.text(((i+2)*620+10,5),['Seated, no throne (what gets drawn)','Rising, no throne'][i],fill='white',font_size=22)
    json.dump(out,open('cyc/throne.json','w'));W.save(ARG[1])
