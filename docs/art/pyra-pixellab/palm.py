"""Free hand fix: her own upright push palm (near hand of defendImpact) pasted on the striking wrists. No generation."""
import sys
from PIL import Image
import numpy as np
def dil(m):
    q=m.copy();q[1:]|=m[:-1];q[:-1]|=m[1:];q[:,1:]|=m[:,:-1];q[:,:-1]|=m[:,1:];return q
def biggest(m):
    left=m.copy();best=np.zeros_like(m)
    while left.any():
        c=np.zeros_like(m);c[tuple(np.argwhere(left)[0])]=True
        while True:
            n=dil(dil(c))&m
            if (n==c).all(): break
            c=n
        left&=~c
        if c.sum()>best.sum(): best=c
    return best
def palm():
    a=np.asarray(Image.open('picks/defendImpact.png').convert('RGBA')).astype(int)[107:124,143:159].copy();r,g,b=a[...,0],a[...,1],a[...,2]
    m=(a[...,3]>128)&(r>95)&(r>g+22)&(r>b+10);m=np.pad(biggest(m),2);m=~dil(~dil(m))
    o=np.zeros((*m.shape,4),int);o[2:-2,2:-2][m[2:-2,2:-2]]=a[m[2:-2,2:-2]];hole=m&(o[...,0]<60);o[hole]=(120,70,66,255)
    ring=dil(m)&~m;o[ring]=(44,26,28,255);ys,xs=np.nonzero(m);x=xs.min();return o.astype('uint8'),(int(x),int(ys[xs==x].mean()))
JOBS={'windPalm':[((186,102,206,121),(186,115))],'pushPalms':[((182,106,204,119),(182,115)),((176,119,196,131),(176,123))]}
if __name__=='__main__':
    p,(hx,hy)=palm()
    for k,js in JOBS.items():
        im=Image.open(f'picks/{k}.png').convert('RGBA')
        for b,_ in js: im.paste((0,0,0,0),b)
        for _,(x,y) in js: im.alpha_composite(Image.fromarray(p),(x-hx,y-hy))
        im.save(f'{sys.argv[1]}/{k}_palm.png')
