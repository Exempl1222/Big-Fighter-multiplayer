"""Free glide mockups: glide.gif at game speed (30 fps, floor scrolls at walkX / runX) and glide.png. Today's frames come from src_old/ (git history)."""
import json,math
from PIL import Image,ImageDraw
K=json.load(open('glide_kp.json'));OF=json.load(open('old_frames.json'));Z=2.6;G=88/158
OLD={'slow':([f'glide{i}' for i in range(1,9)],4),'fast':([f'fast{i}' for i in range(3,7)],3)};TICK={'slow':4,'fast':3};V={'slow':4.2,'fast':9.5}
NEAR,FAR=(60,150,230),(236,176,40)
def head(d,p,z,wind,ph):
    """Tilted head with a face wedge and flame-shaped hair: wind 0 = tufts stand up, 1 = streams straight back along the flight line."""
    e=p['RIGHT EAR'];n=p['NOSE'];m=math.dist(e,n);fx,fy=(n[0]-e[0])/m,(n[1]-e[1])/m;ux,uy=fy,-fx
    if uy>0: ux,uy=-ux,-uy
    cx,cy=(e[0]+n[0])/2+ux*4*z,(e[1]+n[1])/2+uy*4*z;at=lambda f,u:(cx+(fx*f+ux*u)*z,cy+(fy*f+uy*u)*z)
    for i,(f,u,L) in enumerate(((5,10,30),(-1,13,38),(-7,10,42),(-10,4,36),(-10,-3,24))):
        bx,by=at(f,u);hx,hy=(ux*.8+(-.35)*(1-wind))*(1-wind)-1*wind,(uy*(1-wind)+.12*wind);w=math.sin(ph-i*.8)*(.16+.12*wind);hx,hy=hx-hy*w,hy+hx*w;q=math.hypot(hx,hy);hx/=q;hy/=q;l=L*(.55+.75*wind)*z
        d.polygon([(bx-hy*7*z,by+hx*7*z),(bx+hx*l,by+hy*l),(bx+hy*7*z,by-hx*7*z)],fill=(38,84,58) if i%2 else (58,170,84))
    d.polygon([at(12*math.cos(a/12*math.pi),14*math.sin(a/12*math.pi)) for a in range(24)],fill=(38,84,58))
    d.polygon([at(11,5),at(16,-2),at(10,-11),at(1,-12),at(1,4)],fill=(236,190,165));d.ellipse((at(9,1)[0]-1.4*z,at(9,1)[1]-1.8*z,at(9,1)[0]+1.4*z,at(9,1)[1]+1.8*z),fill=(20,30,30))
def palmfire(im,k,z,t):
    """Placeholder flame resting over the near palm."""
    d=ImageDraw.Draw(im);p={q['label']:(q['x']*256*z,q['y']*256*z) for q in k};a,b=p['RIGHT ELBOW'],p['RIGHT ARM'];m=math.dist(a,b);x,y=b[0]+(b[0]-a[0])/m*7*z,b[1]+(b[1]-a[1])/m*7*z-4*z
    for L,w,c in((20+3*math.sin(t*.9),6.5,(40,190,80)),(11+2*math.sin(t*1.3),3.5,(200,255,170))):
        d.polygon([(x-w*z,y-6*z),(x-5*z+2*z*math.sin(t*.5),y-L*z),(x+w*z,y-6*z)],fill=c);d.ellipse((x-w*z,y-6*z-w*z,x+w*z,y-6*z+w*z),fill=c)
    return im
def man(k,z,wind=0.,ph=0.):
    """Mannequin: far limbs behind, head as a disc, open hands and pointed boots. z = px per canvas px."""
    im=Image.new('RGBA',(int(256*z),int(256*z)));d=ImageDraw.Draw(im);p={q['label']:(q['x']*256*z,q['y']*256*z) for q in k}
    def limb(a,b,c,w):
        d.line([a,b],fill=c,width=round(w*z));r=w*z/2
        for x,y in(a,b): d.ellipse((x-r,y-r,x+r,y+r),fill=c)
    def ext(a,b,l): m=math.dist(a,b);return(b[0]+(b[0]-a[0])/m*l*z,b[1]+(b[1]-a[1])/m*l*z)
    for S,c in(('LEFT',FAR),('RIGHT',NEAR)):
        if S=='RIGHT':
            h=tuple(sum(p[s+' HIP'][i] for s in('LEFT','RIGHT'))/2 for i in(0,1));limb(p['NECK'],h,(222,228,235),14)
            head(d,p,z,wind,ph)
        limb(p[S+' HIP'],p[S+' KNEE'],c,9);limb(p[S+' KNEE'],p[S+' LEG'],c,7);limb(p[S+' LEG'],ext(p[S+' KNEE'],p[S+' LEG'],11),(120,78,50),6)
        limb(p[S+' SHOULDER'],p[S+' ELBOW'],c,7);limb(p[S+' ELBOW'],p[S+' ARM'],c,6);limb(p[S+' ARM'],ext(p[S+' ELBOW'],p[S+' ARM'],9),(236,170,140),5)
    return im
def jets(im,k,z,t):
    """Placeholder flames behind both hands: intent only, the game draws the real ones."""
    d=ImageDraw.Draw(im);p={q['label']:(q['x']*256*z,q['y']*256*z) for q in k}
    for S in('LEFT','RIGHT'):
        a,b=p[S+' ELBOW'],p[S+' ARM'];m=math.dist(a,b);ux,uy=(b[0]-a[0])/m,(b[1]-a[1])/m;x,y=b[0]+ux*10*z,b[1]+uy*10*z
        for L,w,c in((34+8*math.sin(t*1.9+len(S)),6,(40,190,80)),(18+5*math.sin(t*2.3),3.5,(200,255,170))):
            d.polygon([(x-uy*w*z,y+ux*w*z),(x+ux*L*z,y+uy*L*z),(x+uy*w*z,y-ux*w*z)],fill=c)
    return im
if __name__=='__main__':
    W,H=int(170*Z),int(118*Z);fy=int(104*Z);out=[]
    WIND={'slow':.45,'fast':1.};new={n:man(k,G*Z,WIND[n[:-1]],math.tau*int(n[-1])/8) for n,k in K.items()};old={}
    for ns,_ in OLD.values():
        for n in ns:
            s=.25215*Z;im=Image.open(f'src_old/{n}.png').convert('RGBA');old[n]=(im.resize((round(im.width*s),round(im.height*s)),Image.LANCZOS),OF[n]['anchor'][0]*s,OF[n]['anchor'][1]*s)
    for t in range(96):
        f=Image.new('RGB',(W*2+4,H*2+4),(30,32,38))
        for r,g in enumerate(('slow','fast')):
            for c in(0,1):
                q=Image.new('RGB',(W,H),(110,120,130));d=ImageDraw.Draw(q);d.rectangle((0,fy-int(8*Z),W,H),fill=(196,180,150));per=96*V[g]/(8 if g=='slow' else 19)
                x=-(t*V[g]%per)*Z
                while x<W: d.line((x,fy-int(8*Z),x-8*Z,H),fill=(160,144,116),width=3);x+=per*Z
                ax=W*.46;d.ellipse((ax-24*Z,fy-3*Z,ax+24*Z,fy+3*Z),fill=(140,126,102))
                if c==0: ns,tk=OLD[g];im,x0,y0=old[ns[t//tk%len(ns)]];q.paste(im,(round(ax-x0),round(fy-y0)),im)
                else: n=f'{g}{t//TICK[g]%8+1}';im=palmfire(new[n].copy(),K[n],G*Z,t) if g=='slow' else jets(new[n].copy(),K[n],G*Z,t);q.paste(im,(round(ax-128*G*Z),round(fy-248*G*Z)),im)
                d.text((8,6),('today' if c==0 else 'new skeleton')+(' | slow glide' if r==0 else ' | fast glide'),fill='white',font_size=18);f.paste(q,(c*(W+4),r*(H+4)))
        out.append(f)
    pal=out[0].quantize(96);out=[o.quantize(palette=pal,dither=0) for o in out]
    out[0].save('glide.gif',save_all=True,append_images=out[1:],duration=[30,30,40]*32,loop=0)
    s=Image.new('RGB',(8*256,2*290+30),(110,120,130));d=ImageDraw.Draw(s);d.text((6,4),'Glide skeletons, frames 1-8 (line = floor). Blue = near side, yellow = far side',fill='white',font_size=20)
    for r,g in enumerate(('slow','fast')):
        for i in range(8):
            a=man(K[f'{g}{i+1}'],1,WIND[g],math.tau*(i+1)/8);x,y=i*256,30+r*290;d.line((x,y+24+248,x+254,y+24+248),fill=(70,78,86),width=2);s.paste(a,(x,y+24),a);d.text((x+6,y+4),f'{g} {i+1}',fill='white',font_size=18)
    s.save('glide.png')
