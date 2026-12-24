"""Zoom on the fire hand of some picks: zoom.py out.png pose ..."""
import sys,json;from PIL import Image,ImageDraw
K=json.load(open('kp.json'));n=sys.argv[2:];o=Image.new('RGB',(4*400,-(-len(n)//4)*400),(110,120,130));d=ImageDraw.Draw(o)
for i,p in enumerate(n):
    q=next(q for q in K[p] if q['label']=='LEFT ARM');x,y=round(q['x']*256),round(q['y']*256);a=Image.open(f'picks/{p}.png').crop((x-25,y-25,x+25,y+25)).resize((400,400),0);X,Y=i%4*400,i//4*400;o.paste(a,(X,Y),a);d.text((X+4,Y+2),p,fill='white',font_size=20)
o.save(sys.argv[1])
