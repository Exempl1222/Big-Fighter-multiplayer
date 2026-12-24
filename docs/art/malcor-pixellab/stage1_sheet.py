"""Stage 1 base sheet: 8 candidates, then candidate 2 with the code halo, morning star vs mace (free mock), in game. python3 stage1_sheet.py <plate dir> <out png>"""
import sys,math
from pathlib import Path
from PIL import Image,ImageDraw
H=Path(__file__).resolve().parent;V=H.parents[2]/'assets/vendor';P=Path(sys.argv[1]);o=lambda p:Image.open(H/p).convert('RGBA')
def halo(): # cut the ring and its spikes out of candidate 7
    a=o('base/halo3.png');b=Image.new('RGBA',(80,80));cx,cy=81,35
    for y in range(0,47):
        for x in range(cx-40,cx+40):
            if x<168 and math.hypot(x-cx,y-cy)>=16.3: b.putpixel((x-cx+40,y-cy+40),a.getpixel((x,y)))
    return b
def king(mace): # 200 px canvas, feet on y=197
    a=o('base/bare2.png')
    if mace:
        g=o('design/r3_3.png').crop((119,10,154,52));a.paste((0,0,0,0),(101,0,168,47));a.alpha_composite(g,(106,7))
    c=Image.new('RGBA',(200,200));c.alpha_composite(halo(),(16+75-40,32+36-40));c.alpha_composite(a,(16,32));return c
K={'Morning star':king(0),'Mace (mock)':king(1)}
if __name__=='__main__':
    for n,c in K.items(): c.save(H/f"base/mock_{'mace' if 'Mace' in n else 'star'}.png")
    W=2100;s=Image.new('RGB',(W,1560),(112,117,132));d=ImageDraw.Draw(s)
    t=lambda x,y,m:d.text((x,y),m,fill='white',font_size=26,anchor='ma',stroke_width=2,stroke_fill='black')
    for i in range(8):
        a=o(f"base/{'bare' if i<4 else 'halo'}{i%4+1}.png");a=a.resize((262,262),Image.BILINEAR);s.paste(a,(i*262,40),a);t(i*262+131,6,f'{i+1}'+('  my pick' if i==1 else ''))
    BODY=165-20;sc=114.4/BODY
    for (n,c),x in zip(K.items(),(330,1050)):
        b=c.resize((660,660),0);s.paste(b,(x,330),b);t(x+330,335,n)
    im=Image.open(P/'with.png').convert('RGB');z=162/88
    for (n,c),cx in zip(K.items(),(800,1020)):
        a=c.resize((round(200*sc*z),)*2,Image.BILINEAR);l=Image.new('L',im.size,0);ImageDraw.Draw(l).ellipse((cx-80,765,cx+80,793),fill=95);im.paste((20,20,25),(0,0),l);im.paste(a,(cx-round(82/200*a.width)-10,782-round(197/200*a.height)),a)
    im=im.crop((440,440,1440,700+120));s.paste(im.resize((W,round(im.height*W/im.width)),Image.LANCZOS).crop((0,190,W,760)),(0,990));print('retina scale %.2f'%(sc*2));s.save(sys.argv[2],optimize=True)
