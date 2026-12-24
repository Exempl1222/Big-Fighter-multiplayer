"""Order each glide's frames into the smoothest 8-frame loop (body is locked, only cloth and feet differ), then lay the hover bob back on. Free."""
import glob,itertools,json,math,numpy as np
from PIL import Image
K=json.load(open('glide_kp.json'));neck=lambda n:next(q['y']*256 for q in K[n] if q['label']=='NECK')
BOB={'slow':(0,-1,-2,-4,-4,-4,-2,-1),'fast':(0,0,-1,-2,-2,-2,-1,0)}
def shift(im,dy): o=Image.new('RGBA',im.size);o.paste(im,(0,dy));return o
def dist(a,b):
    a=np.asarray(a).astype(int);b=np.asarray(b).astype(int);m=(a[...,3]>128)|(b[...,3]>128);x=(a[...,3]>128)!=(b[...,3]>128)
    return (x.sum()*100+np.abs(a[...,:3]-b[...,:3]).sum(-1)[m&~x].sum()/7.65*.5)/m.sum()
out={}
for c,s,bad in(('slow',51,8),('fast',51,1)): # bad: source frame with a damaged hem
    F=sorted(glob.glob(f'clips/{c}glide_s{s}/*.png'))[:10];n=[f[:-4].split('_')[-1] for f in F]
    I=[shift(Image.open(f).convert('RGBA'),round(neck(c+'1')-neck(k))) for f,k in zip(F,n)]
    D=np.array([[dist(a,b) for b in I] for a in I]);best=None
    for sub in itertools.combinations([i for i in range(10) if i!=bad],8):
        for p in itertools.permutations(sub[1:]):
            if p[0]>p[-1]: continue
            t=(sub[0],*p);m=max(D[t[i],t[(i+1)%8]] for i in range(8))
            if best is None or m<best[0]-1e-9 or (m<best[0]+1e-9 and sum(D[t[i],t[(i+1)%8]] for i in range(8))<best[1]): best=(m,sum(D[t[i],t[(i+1)%8]] for i in range(8)),t)
    t=best[2];out[c]=[F[i] for i in t];b0=[round(D[i,i+1],1) for i in range(2,9)]+[round(D[9,2],1)]
    print(c,'was',b0,'now',[round(D[t[i],t[(i+1)%8]],1) for i in range(8)],t)
    for i,j in enumerate(t): shift(I[j],BOB[c][i]).save(f'cyc/{c}{i+1}.png')
json.dump(out,open('cyc/order.json','w'),indent=1)
