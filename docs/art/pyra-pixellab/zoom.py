"""python3 zoom.py <out.png> <zoom> <x0,y0,x1,y1> <cols> files...  crop + nearest zoom contact sheet"""
import sys
from PIL import Image,ImageDraw
o,z,b,c,*F=sys.argv[1:];z=int(z);c=int(c);b=tuple(map(int,b.split(',')));w,h=(b[2]-b[0])*z,(b[3]-b[1])*z
s=Image.new('RGB',(c*(w+2),-(-len(F)//c)*(h+2)),(110,120,130));d=ImageDraw.Draw(s)
for i,f in enumerate(F):
    a=Image.open(f).convert('RGBA').crop(b).resize((w,h),0);x,y=i%c*(w+2),i//c*(h+2);s.paste(a,(x,y),a);d.text((x+3,y+2),f.split('/')[-1][:-4],fill='white',font_size=15)
s.save(o)
