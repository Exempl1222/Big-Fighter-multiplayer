"""Malcor's fixed pieces, added to every frame by code: the sun halo (behind him) and the mace head (on the staff's top joint). Writes parts/*.png and anchor.png (bare staff)."""
import math
from pathlib import Path
import numpy as np
from PIL import Image
H=Path(__file__).resolve().parent;o=lambda p:Image.open(H/p).convert('RGBA')
def halo():
    a=o('base/halo3.png');b=Image.new('RGBA',(80,80));cx,cy=81,35
    for y in range(0,47):
        for x in range(cx-40,cx+40):
            if x<168 and math.hypot(x-cx,y-cy)>=16.3: b.putpixel((x-cx+40,y-cy+40),a.getpixel((x,y)))
    return b
O,DK,MD,GD,LT,HI,VI=(16,10,14),(74,44,18),(134,86,28),(186,132,44),(226,176,66),(250,222,120),(122,66,170)
S0,S1,S2,S3=(30,28,36),(46,44,54),(66,64,78),(92,90,106) # blackened steel, dark to light
ML,MC=106,16 # whole mace: length, centre column
def mace(): # one rigid piece, head up. Proportions from the Met's gilt flanged maces (32223, 21945): diamond flanges, thick ringed shaft, ball pommel
    n=np.zeros((ML,33,4),'uint8');c=MC
    def row(y,h,f): # outlined row of half width h; f(d) gives the colour
        for d in range(-h-1,h+2): n[y,c+d]=(*(O if abs(d)>h else f(d)),255)
    metal=lambda d,h: HI if d==-h+1 else LT if d<0 else GD if d<h else MD
    steel=lambda d: S2 if d==-2 else S3 if d==-1 else S1 if d<2 else S0
    n[0,c-1:c+2]=(*O,255)
    for y,h in((1,1),(2,2),(3,2),(4,1),(5,3)): row(y,h,lambda d,h=h:metal(d,h))          # knob
    top,wide,bot=6,20,37
    for y in range(top,bot+1):                                                            # four flanges: two in profile, one edge-on, two foreshortened between
        h=round(3+(12-3)*(y-top)/(wide-top)) if y<=wide else round(12-(12-3)*(y-wide)/(bot-wide))
        i=round(h*.52)
        def f(d,h=h,i=i,y=y):
            u=abs(d);l=d<0
            if u<=1: return HI if d<0 else LT if d==0 else GD
            if u==2: return O
            if u<i: return MD if l else DK                                                # recess
            if u==i: return LT if l else GD                                               # foreshortened flange edge
            if u==i+1 and h>6: return O
            if u>=h-1: return HI if l else GD                                             # profile flange rim
            return GD if l else MD
        row(y,h,f)
    for y in range(38,ML-6): row(y,2,steel)
    def ring(y,h=3):
        for k in(0,1,2): row(y+k,h if k==1 else h-0,lambda d,h=h:metal(d,h) if k<2 else MD)
    ring(38,4);ring(54);ring(ML-37)
    for y in range(ML-34,ML-7):                                                           # wrapped grip: slanted cord
        row(y,2,lambda d,y=y:(58,40,70) if (y+d)%4<2 else (36,26,46))
    for y,h in((ML-7,2),(ML-6,3),(ML-5,3),(ML-4,3),(ML-3,3),(ML-2,2)): row(y,h,lambda d,h=h:metal(d,h))
    n[ML-1,c-1:c+2]=(*O,255);return Image.fromarray(n)
HAND="""...oooooo........
..odmmlllooo.....
..odmmlllhhlo....
.odmmmlgllhhhoo..
.odmmmGgmlllmmo..
.odmmmmoddddddoo.
.odmmmlgllhhhhlo.
.oddmmGgmlllmmmo.
.oddmmmoddddddoo.
.oddmmlgllhhhlo..
.oddmmGgmlllmmo..
..oddmmodddddoo..
..oddmlgllhhlo...
...oddGgmmmmo....
....oooooooo.....""".split("\n")
def hand(): # a gauntlet closed round the handle, handle upright: back of the hand on the left, gold knuckles, four finger plates of uneven length wrapping over the shaft, thumb on top
    C={'o':(16,14,20),'d':(36,34,43),'m':(54,52,62),'l':(76,74,87),'h':(108,106,121),'g':(150,104,34),'G':(222,176,78)}
    n=np.zeros((15,17,4),'uint8')
    for y,r in enumerate(HAND):
        for x,k in enumerate(r):
            if k in C: n[y,x]=(*C[k],255)
    return Image.fromarray(n)
def anchor(): # base 2 with the ball gone and the staff cut to a mace handle: collar raised, everything under the fist's lower edge removed, end cap moved up
    a=o('base/bare2.png');a.paste((0,0,0,0),(101,0,168,47));c=Image.new('RGBA',(256,256));c.alpha_composite(a,(40,248-165))
    collar=c.crop((156,129,172,142));shaft=c.crop((158,141,168,149));cap=c.crop((144,234,158,248))
    c.paste((0,0,0,0),(154,129,174,142));c.paste((0,0,0,0),(146,171,176,256))
    for x,y in((158,137),(159,132)): c.alpha_composite(shaft,(x,y))
    c.alpha_composite(collar,(157,122));c.alpha_composite(cap,(152,169));return c
def empty(): # the anchor with nothing in his fist: handle, collar and cap removed, the fist kept closed
    c=anchor();q=c.load()
    for y in range(256):
        for x in range(146,180):
            if y<152 and x>=154 or y>164: q[x,y]=(0,0,0,0)
    for x in range(156,168): # close the outline where the handle left the fist
        for y in(152,164):
            if q[x,y][3]: q[x,y]=(16,10,14,255)
    return c
if __name__=='__main__':
    (H/'parts').mkdir(exist_ok=True);halo().save(H/'parts/halo.png');hand().save(H/'parts/hand.png');m=mace();m.save(H/'parts/mace.png');print(m.size);c=anchor();c.save(H/'anchor.png');empty().save(H/'empty.png');print(c.getbbox())
