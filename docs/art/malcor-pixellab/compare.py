"""Old drawing above, new skeleton below. python3 compare.py <out.png> (run swings.py first)"""
import sys,pickle;out=sys.argv[1];sys.argv=['x']
from PIL import Image,ImageDraw
import swings
from picks3 import G,frame
B=pickle.load(open('/tmp/claude-0/s/148456479969/scratchpad/m0/swings.pkl','rb'));P={p.split('/')[-1][3:]:p for _,ps in G for p in ps}
B.update(pickle.load(open('/tmp/claude-0/s/148456479969/scratchpad/m0/rest.pkl','rb')))
X=[('hurt','hurt'),('cast','cast'),('roar','roar'),('fallBack','fallBack'),('dash','dash'),('stepStrike','stepStrike')]
w,h=400,300;W=Image.new('RGB',(6*w,2*h+30),(112,117,132));d=ImageDraw.Draw(W)
for i,(a,b) in enumerate(X):
    o=frame(P[a]).crop((20,30,376,316));W.paste(o,(i*w+10,30),o);n=swings.draw(B[b]).crop((30,40,430,330));W.paste(n,(i*w,h+30),n)
    d.text((i*w+8,5),'Before: '+a,fill='white',font_size=20);d.text((i*w+8,h+30),'New: '+b,fill=(255,222,120),font_size=20)
W.save(out)
