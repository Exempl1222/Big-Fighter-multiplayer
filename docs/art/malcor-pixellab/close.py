"""Close-up of the key redrawn poses, and which frames leave the 256 canvas. python3 close.py <out.png>"""
import sys;OUT=sys.argv[1];sys.argv=['x']
from PIL import Image,ImageDraw
from picks4 import P,frame
for n,p in P.items():
    b=frame(p).getbbox();o=[60-b[0],60-b[1],b[2]-316]
    if max(o)>0: print(n,'past left/top/right by',o)
N='jab butt hurt swingWind drive smash exile gravemark stepStrike collapseHit cast roar'.split();W=Image.new('RGB',(4*500,3*440),(112,117,132));d=ImageDraw.Draw(W)
for i,n in enumerate(N):
    a=frame(P[n]);a=a.crop(a.getbbox());k=int(min(490/a.width,405/a.height)*2)/2;a=a.resize((int(a.width*k),int(a.height*k)),0);x,y=i%4*500,i//4*440;W.paste(a,(x+5,y+30),a);d.text((x+6,y+4),n,fill='white',font_size=20)
W.save(OUT,optimize=True)
