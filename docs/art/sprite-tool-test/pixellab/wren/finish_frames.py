"""Picks -> clean frames with the string (and arrow) drawn, plus the contact sheet."""
import sys,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import numpy as np
G=Path(__file__).parent;R=Path('/home/user/Big-Fighter-multiplayer');sys.path.insert(0,str(R/'tools/pixellab'))
import bowstring as B
F=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',n)
C=json.load(open(G/'final.json'));specs={}
for f in ('specs.json','specs2.json'): specs.update({k:v['poses'] for k,v in json.load(open(G/f)).items()})
def clean(im,drop=()):
    a=np.array(im.convert('RGBA'));a[a[...,3]<128]=0;a[a[...,3]>=128,3]=255
    seen=a[...,3]==0
    for y,x in zip(*np.nonzero(~seen)):   # drop loose specks under 60 px
        if seen[y,x]: continue
        seen[y,x]=True;st=[(y,x)];blob=[]
        while st:
            v,u=st.pop();blob.append((v,u))
            for q in range(max(0,v-1),min(256,v+2)):
                for w in range(max(0,u-1),min(256,u+2)):
                    if not seen[q,w]: seen[q,w]=True;st.append((q,w))
        if len(blob)<60:
            for v,u in blob:a[v,u]=0
    for x0,y0,x1,y1 in drop: a[y0:y1,x0:x1]=0
    return Image.fromarray(a)
def flute(im,c):
    '''gold flute to match the belt one, and the bow slung behind the body'''
    im=im.copy();a=im.load();x0,y0,x1,y1=c['flute']
    for x in range(x0,x1+1):
        yc=y0+(y1-y0)*(x-x0)/(x1-x0)
        for y in range(round(yc)-4,round(yc)+4):
            r,g,b,al=a[x,y]
            if al and r>75 and b<72 and r>g*1.25: a[x,y]=(216,176,98,255) if r>120 else (184,137,66,255) if r>98 else (138,96,46,255)
    half=Image.open(G/'bow.png').convert('RGBA').crop((0,0,22,45)).transpose(Image.FLIP_LEFT_RIGHT);p=half.load()
    bow=Image.new('RGBA',(60,89));b=bow.load();K=.16   # one clean limb mirrored, slanted by whole-pixel rows
    row=lambda y:min(y,88-y)
    for y in range(89):
        for x in range(22): 
            if p[x,row(y)][3]: b[x+20+round(K*(y-44)),y]=p[x,row(y)]
    end=lambda y:([x for x in range(60) if b[x,y][3]][1],y)
    sl=Image.new('RGBA',bow.size);ImageDraw.Draw(sl).line([end(3),end(85)],fill=B.STRING);sl.alpha_composite(bow)
    out=Image.new('RGBA',im.size);bx,by=c['back'];out.alpha_composite(sl,(bx-30,by-44));out.alpha_composite(im);return out
def touch(n,im):
    '''hand fixes the user approved at gate 3'''
    if n not in ('tuck','lying'): return im
    im=im.copy();a=im.load()
    if n=='tuck':   # stray hand under the chin
        for y in range(188,198):
            e=min(154,round(150+(y-188)*.6))   # the sleeve edge
            for x in range(e,172): a[x,y]=(14,13,21,255) if x==e else (0,0,0,0)
        for x in range(159,172):a[x,187]=(0,0,0,0)
    else:           # green speck over the hand; string passes behind the head
        for y in range(188,198):
            for x in range(133,143):
                r,g,b,al=a[x,y]
                if al and (y<196) and not(r>200): a[x,y]=(0,0,0,0)
    return im
def make(n,c):
    clip,pose,seed=c['src'];im=clean(Image.open(G/clip/f'{pose}_s{seed}.png'),c.get('erase',[]))
    if c.get('nobow'): return flute(im,c),True,None,None
    base=G/clip if clip!='g2b' else None
    px=json.load(open((G/clip/f'{clip}_px.json') if clip not in('b','f') else G.parent/'g2'/clip/('test_px.json' if clip=='b' else 'fix_px.json')))[pose]
    dr=c.get('drawn',False);tips=c.get('tips')
    im=touch(n,im);im,ok,t=B.string(im,px,dr,dr,c.get('hand'),tips);return im,ok,t,px
if __name__=='__main__':
    D=G/'done';D.mkdir(exist_ok=True);L=[('idle1',B.string(Image.open(G/'anchor.png'),{'LEFT ARM':(165,159),'RIGHT ARM':(0,0),B.TOP:(156,99),B.BOT:(152,217)})[0])];L[0][1].save(D/'idle1.png')
    for n,c in C.items():
        im,ok,t,px=make(n,c);im.save(D/f'{n}.png');L.append((n,im))
        if px: print(n,ok,t,[round(v) for v in px['prop top']+px['prop bottom']])
    c=8;W,H=320,330;sh=Image.new('RGBA',(c*W,-(-len(L)//c)*H),(200,204,210,255));d=ImageDraw.Draw(sh)
    for k,(n,i) in enumerate(L):
        x,y=k%c*W,k//c*H;sh.alpha_composite(i.resize((512,512),0).crop((70,100,390,412)).resize((320,312),0) if False else i.resize((384,384),0).crop((10,60,330,390)),(x,y));d.text((x+4,y+2),n,font=F(15),fill='black')
    sh.convert('RGB').save(G/'contact.png');json.dump({n:c['src'] for n,c in C.items()},open(G/'picks.json','w'),indent=1)
