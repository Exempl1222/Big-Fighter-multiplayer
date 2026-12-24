"""Contact sheet of whole 256 canvases: sheet.py out.png cols file ..."""
import sys;from PIL import Image,ImageDraw;from pathlib import Path
o,c,f=sys.argv[1],int(sys.argv[2]),sys.argv[3:];z=2 if c<=5 else 1;W=256*z
s=Image.new('RGB',(c*(W+4),-(-len(f)//c)*(W+4)),(110,120,130));d=ImageDraw.Draw(s)
for i,p in enumerate(f):
    a=Image.open(p).convert('RGBA').resize((W,W),0);x,y=i%c*(W+4),i//c*(W+4);d.line([(x,y+248*z),(x+W,y+248*z)],fill=(70,78,86));s.paste(a,(x,y),a);d.text((x+3,y+2),Path(p).stem,fill='white',font_size=18)
s.save(o)
