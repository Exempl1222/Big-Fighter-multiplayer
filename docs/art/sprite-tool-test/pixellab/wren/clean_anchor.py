"""Anchor clean-up: lower bow limb = the upper limb mirrored (clear of the knee), pointing finger cut; pad to 256, feet y=248."""
from pathlib import Path
from PIL import Image
S=Path(__file__).parent
a=Image.open(S/'g1/n2.png').convert('RGBA');p=a.load();out=a.copy();q=out.load();N=(0,0,0,0);K=(6,6,13,255)
def run(y):
    row=[x for x in range(105,168) if p[x,y][3]>128];xs=[max(row)]
    while xs[-1]-1 in row: xs.append(xs[-1]-1)
    return xs
low={}
for y in range(84,131):
    if y>=117: xs=[x for x in range(101,125) if p[x,y][3]>128 and x>=(101 if y>=120 else 102)]
    else:
        xs=[max(x for x in range(168) if p[x,y][3]>128)]
        while p[xs[-1]-1,y][3]>128 and len(xs)<18: xs.append(xs[-1]-1)
    for x in xs:q[x,y]=N
u=run(66);l84=[x for x in range(118,140) if p[x,83][3]>128];SH=round(sum(l84)/len(l84)-sum(u)/len(u));print('shift',SH,min(u),max(u),l84)
for y in range(16,67):
    for x in run(y): q[x+SH,150-y]=p[x,y]
for y in (73,74,75,76):
    for x in range(132,137): q[x,y]=N
    q[132,y]=K
q[131,72]=K; q[132,72]=N; q[131,75]=p[132,75]
o=Image.new('RGBA',(256,256));o.alpha_composite(out,(38,248-165));o.save(S/'g2/anchor.png');print(o.getchannel('A').getbbox())
c=Image.new('RGBA',(1500,840),(88,98,112,255));c.alpha_composite(out.crop((90,10,146,140)).resize((56*6,130*6),0),(0,20));c.alpha_composite(out.resize((840,840),0),(400,0));c.save(S/'g2/z.png')
