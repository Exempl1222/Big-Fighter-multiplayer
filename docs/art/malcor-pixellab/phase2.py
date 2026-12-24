"""Phase 2 look (Collapse, below half health): two free mock-ups made in code from the finished frames. python3 phase2.py <plate.png> <out.png>"""
import sys,colorsys,math;ARG=sys.argv[1:];sys.argv=['x']
import numpy as np
from PIL import Image,ImageDraw
import add3,pose,sheet
from picks4 import P,frame,KEEP
KEPT={k[:3] for k in KEEP}
def recolour(im): # gold trim -> burning violet, black plate a touch bluer; dark outlines stay
    a=np.array(im).astype(float);r,g,b=a[...,0],a[...,1],a[...,2];v=a[...,:3].max(-1);gold=(a[...,3]>0)&(r>b*1.45)&(r>=g)&(v>60)
    t=np.clip((v-60)/190,0,1)[...,None];lo,mi,hi=np.array([104,50,168.]),np.array([206,142,255.]),np.array([255,250,255.])
    c=np.where(t<.4,lo+(mi-lo)*t/.4,mi+(hi-mi)*(t-.4)/.6);o=a.copy();o[...,:3]=np.where(gold[...,None],c,a[...,:3]);return Image.fromarray(o.astype('uint8'))
def broken(h): # the sun splits: each spike drifts outwards on its own, the ring is gone
    a=np.array(h);o=Image.new('RGBA',(80,80));yy,xx=np.mgrid[:80,:80];dx,dy=xx-40,yy-40;rad=np.hypot(dx,dy);ang=np.degrees(np.arctan2(-dy,dx))%360
    step=22.5;k=np.round(ang/step).astype(int)%16
    for i in range(16):
        m=(k==i)&(rad>19);p=a.copy();p[~m]=0;q=[3,6,4,7][i%4];t=math.radians(i*step);o.alpha_composite(Image.fromarray(p),(0,0)) if 0 else o.paste(Image.fromarray(p),(round(q*math.cos(t)),round(-q*math.sin(t))),Image.fromarray(p))
    return o
def nose_of(n):
    q=(add3.G.get(n) or {}).get('q') if P.get(n,'')[:3] not in KEPT else None
    q=q or sheet.K['anchor' if n=='idle1' else n];return q['NOSE'][0]+60,q['NOSE'][1]+60
def crack(im,n,nose=None): # jagged dark split down the gold mask, before the recolour
    if nose: nx,ny=nose
    else: nx,ny=nose_of(n)
    a=np.array(im);H=a.shape[0]
    m=(a[...,0]>a[...,2]*1.45)&(a[...,0]>120)&(a[...,3]>0);yy,xx=np.mgrid[:H,:a.shape[1]];m&=(xx-nx<7)&(xx-nx>-11)&(abs(yy-ny)<13)
    left=set(zip(*np.nonzero(m)));best=set() # the biggest patch only, so no halo spike counts as mask
    while left:
        st=[left.pop()];c=set(st)
        while st:
            y,x=st.pop()
            for z in((y+1,x),(y-1,x),(y,x+1),(y,x-1),(y+1,x+1),(y-1,x-1),(y+1,x-1),(y-1,x+1)):
                if z in left: left.discard(z);c.add(z);st.append(z)
        if len(c)>len(best): best=c
    m[:]=False
    for z in best: m[z]=True
    return m
def look(n,kind,make=None,nose=None):
    """The phase 2 version of pose n; `make` draws the frame (default: the picked one), `nose` = the mask on the 376x316 canvas when it is not a picked pose."""
    make=make or (lambda:frame(P[n]));mask=crack(make(),n,nose)
    if kind=='B':
        h=Image.open('parts/halo.png').convert('RGBA');keep=Image.open;br=broken(h)
        Image.open=lambda p,*a,**k: br.copy() if str(p).endswith('halo.png') else keep(p,*a,**k)
        try: im=make()
        finally: Image.open=keep
    else: im=make()
    base=np.array(im);o=np.array(recolour(im));o[mask]=base[mask] # the mask itself stays gold
    if mask.any():
        ys,xs=np.nonzero(mask);cx=xs.mean();h=ys.max()-ys.min()+1
        for y in range(ys.min(),ys.max()+1): # one crack from brow to jaw, a branch towards the ear
            i=y-ys.min();x=round(cx+[1,1,0,0,-1,-1,0,1,1,0][i%10])
            for z in [x]+([x-1-(i-h//2)] if h//2<=i<h//2+4 else []):
                if mask[y,z]: o[y,z]=(60,14,96,255)
    return Image.fromarray(o)
if __name__=='__main__':
    N=['idle1','roar','smash','collapseWind'];bg=Image.open(ARG[0]).convert('RGB');W=Image.new('RGB',(4*560+440,3*420),(40,38,48));d=ImageDraw.Draw(W)
    for r,(k,t) in enumerate((('0','Phase 1, as he is now'),('A','A. Gold trim turns white-violet, the mask cracks'),('B','B. As A, and the sun behind his head breaks apart'))):
        for c,n in enumerate(N):
            im=frame(P[n]) if k=='0' else look(n,k);cell=bg.crop((c*70,0,c*70+280,210)).resize((560,420),0);z=im.resize((round(376*1.25),round(316*1.25)),0);cell.paste(z,(30,415-round(308*1.25)),z);W.paste(cell,(c*560,r*420))
        z=(frame(P['idle1']) if k=='0' else look('idle1',k));z=z.crop((126,136,214,220)).resize((440,420),0);W.paste((88,80,108),(2240,r*420,2680,r*420+420));W.paste(z,(2240,r*420),z)
        d.text((10,r*420+6),t,fill='white',font_size=24,stroke_width=3,stroke_fill='black')
    W.save(ARG[1],optimize=True)
