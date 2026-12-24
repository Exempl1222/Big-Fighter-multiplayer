"""Stage 0 sheet: directions beside Kael, Pyra, Tide at true relative size, silhouettes, and a Hollow Keep mock. python3 compare.py <plate dir> <out dir>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
H=Path(__file__).resolve().parent;V=H.parents[2]/'assets/vendor';P,O=map(Path,sys.argv[1:3])
D=[('A  The Gaunt King','r2_1'),('B  The Empty Regalia','r2_2'),('C  The Gilded Mask (armour)','r2_4'),('D  The Gilded Mask (robes)','r1_3')]
def crop(p):a=Image.open(p).convert('RGBA');return a.crop(a.getbbox())
def head(a): # first solid row under the floating crown
    r=(np.array(a)[...,3]>40).any(1);i=int(np.argmax(~r));return i+int(np.argmax(r[i:])) if (~r).any() else 0
F={k:crop(H/f'design/{k}.png') for _,k in D};BH={k:a.height-head(a) for k,a in F.items()};BH['r2_2']=BH['r2_4'] # B has no head: C's scale
GAME=88*1.3
def draw(k,z):s=GAME/BH[k]*z;a=F[k];return a.resize((round(a.width*s),round(a.height*s)),Image.BILINEAR)
for k in F:print(k,'body px',BH[k],'full',F[k].height,'retina scale %.2f'%(GAME*2/BH[k]),'crown top game px %.0f'%(GAME/BH[k]*F[k].height),'width %.0f'%(GAME/BH[k]*F[k].width))
R=[('Kael','kael',1,.55696),('Pyra','pyra',1,.57895),('Tide','tide',1.02,.56774)]
z=3;W,HH=2320,560;s=Image.new('RGB',(W,HH+430),(112,117,132));d=ImageDraw.Draw(s)
d.rectangle((0,HH,W,HH+430),fill=(214,214,220))
x=20;it=[]
for n,f,rs,sc in R:
    a=crop(V/f'pixellab-{f}/idle_1.png');k=rs*sc*z;a=a.resize((round(a.width*k),round(a.height*k)),Image.BILINEAR);it.append((n,a,250,18*k if f=='pyra' else 0))
for n,k in D:it.append((n,draw(k,z),385,0))
for n,a,w,up in it:
    s.paste(a,(x+(w-a.width)//2,int(HH-20-up-a.height)),a);d.text((x+w/2,8),n,fill='white',font_size=22,anchor='ma')
    b=a.resize((round(a.width*.8),round(a.height*.8)));m=b.getchannel('A').point(lambda v:255 if v>110 else 0)
    s.paste((12,12,16),(x+(w-b.width)//2,int(HH+415-up*.8-b.height)),m);x+=w
s.save(O/'compare.png')
im=Image.open(P/'with.png').convert('RGB');z=162/88
def put(im,k,cx,fy):
    a=draw(k,z);l=Image.new('L',im.size,0);ImageDraw.Draw(l).ellipse((cx-75,fy-13,cx+75,fy+15),fill=95);im.paste((20,20,25),(0,0),l)
    if cx>1302:a=a.transpose(0)
    im.paste(a,(cx-a.width//2,fy-a.height+4),a)
for (n,k),cx in zip(D,(780,1010,1530,1760)):put(im,k,cx,778);ImageDraw.Draw(im).text((cx,810),n[0],fill='white',font_size=34,anchor='ma',stroke_width=3,stroke_fill='black')
im.crop((440,440,1900,880)).save(O/'ingame.png')
pl=Image.open(P/'plate.png').convert('RGB');t=Image.new('RGB',(1600,420))
for i,(n,k) in enumerate(D):q=pl.copy();put(q,k,841,640);t.paste(q.crop((641,270,1041,690)),(i*400,0))
t.save(O/'arch.png')
