"""Round 3 sheet: E-H beside Kael, Rook, Solstice at true size, silhouettes, new Hollow Keep mock. python3 compare3.py <plate dir> <out png>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
H=Path(__file__).resolve().parent;V=H.parents[2]/'assets/vendor';P=Path(sys.argv[1])
D=[('E  Sovereign','r3_1'),('F  Coronation','r3_2'),('G  Colossus','r3_3'),('H  Black Sun','r3_4')]
TOP={'r3_1':19,'r3_2':19,'r3_3':25,'r3_4':25} # first row of the hood on the 168 canvas
def crop(p):a=Image.open(p).convert('RGBA');return a.crop(a.getbbox())
F={};BH={}
for _,k in D:
    a=Image.open(H/f'design/{k}.png').convert('RGBA');b=a.getbbox();F[k]=a.crop(b);BH[k]=b[3]-TOP[k];print(k,'body',BH[k],'retina scale %.2f'%(228.8/BH[k]),'game w %.0f'%(114.4/BH[k]*F[k].width))
rz=lambda a,s:a.resize((round(a.width*s),round(a.height*s)),Image.BILINEAR)
# Solstice's own hood-to-foot height: her anchor is 182 tall with rays, hood about 158
def draw(k,z):
    if k=='kael':return rz(crop(V/'pixellab-kael/idle_1.png'),.55696*z)
    if k=='rook':return rz(crop(V/'pixellab-rook/idle_1.png'),.55696*1.19*z)
    if k=='sol':return rz(crop(H/'design/solstice_anchor.png'),88*1.2/158*z)
    return rz(F[k],114.4/BH[k]*z)
z=3;row=[('Kael','kael',210),('Rook','rook',290),('Solstice','sol',240)]+[(n,k,420) for n,k in D]
W=sum(r[2] for r in row)+40;s=Image.new('RGB',(W,560+430),(112,117,132));d=ImageDraw.Draw(s);d.rectangle((0,560,W,990),fill=(214,214,220));x=20
for n,k,w in row:
    a=draw(k,z);s.paste(a,(x+(w-a.width)//2,545-a.height),a);d.text((x+w/2,8),n,fill='white',font_size=24,anchor='ma')
    b=rz(a,.8);m=b.getchannel('A').point(lambda v:255 if v>110 else 0);s.paste((12,12,16),(x+(w-b.width)//2,975-b.height),m);x+=w
im=Image.open(P/'with.png').convert('RGB');fy=778;z=162/88
for (n,k),cx in zip(D,(170,370,790,1010)):
    a=draw(k,z);l=Image.new('L',im.size,0);ImageDraw.Draw(l).ellipse((cx-80,fy-13,cx+80,fy+15),fill=95);im.paste((20,20,25),(0,0),l);im.paste(a,(cx-a.width//2,fy-a.height+4),a)
    ImageDraw.Draw(im).text((cx,812),n[0],fill='white',font_size=34,anchor='ma',stroke_width=3,stroke_fill='black')
im=im.crop((40,440,1440,880));im=im.resize((W,round(im.height*W/im.width)),Image.LANCZOS)
o=Image.new('RGB',(W,990+im.height+10));o.paste(s,(0,0));o.paste(im,(0,1000));o.save(sys.argv[2],optimize=True);print(o.size)
