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
def mace(): # flanged head drawn upright, 37 x 44, neck centre at (18,43): a centre flange, two side flanges and two outer ones, dark grooves between
    n=np.zeros((44,37,4),'uint8');c=18
    def px(x,y,k):
        if 0<=x<37 and 0<=y<44: n[y,x]=(*k,255)
    half=lambda y: 6+round((y-6)*1.8) if y<11 else 16-round((y-11)*.30) if y<31 else 10-(y-31)*1 # widest at y 11, waist at y 33
    for y in range(6,35):
        h=half(y)
        for d in range(-h,h+1):
            u=abs(d)/max(h,1);left=d<0
            if abs(d)==h or y==6: k=O
            elif abs(d)<=1: k=HI if d==-1 else LT if d==0 else GD          # centre flange, seen edge on
            elif abs(d)==2: k=O
            elif u<.42: k=DK if u<.27 else MD                                # groove
            elif u<.56: k=LT if left else GD                                 # side flange edge
            elif u<.64: k=O
            elif u<.82: k=MD if left else DK
            else: k=HI if left and u<.95 else GD if left else MD
            px(c+d,y,k)
    for y,h in((0,0),(1,1),(2,1),(3,2),(4,3),(5,4)):                         # finial spike
        for d in range(-h-1,h+2): px(c+d,y,O if abs(d)==h+1 else HI if d<0 else LT if d==0 else GD)
    for y,h in((35,6),(36,6),(37,4),(38,5),(39,5),(40,4),(41,4),(42,4),(43,4)): # neck collar
        for d in range(-h,h+1): px(c+d,y,O if abs(d)==h or y==37 else HI if d in(-2,-3) else LT if d<1 else GD if d<3 else MD)
    for x,y,k in((-1,19,VI),(0,19,VI),(1,19,VI),(0,18,(178,128,220)),(0,20,VI)): px(c+x,y,k) # violet gem
    return Image.fromarray(n)
def anchor(): # base 2 with the ball gone and the staff cut to a mace handle: collar raised, everything under the fist's lower edge removed, end cap moved up
    a=o('base/bare2.png');a.paste((0,0,0,0),(101,0,168,47));c=Image.new('RGBA',(256,256));c.alpha_composite(a,(40,248-165))
    collar=c.crop((156,129,172,142));shaft=c.crop((158,141,168,149));cap=c.crop((144,234,158,248))
    c.paste((0,0,0,0),(154,129,174,142));c.paste((0,0,0,0),(146,171,176,256))
    for x,y in((158,137),(159,132)): c.alpha_composite(shaft,(x,y))
    c.alpha_composite(collar,(157,122));c.alpha_composite(cap,(152,169));return c
if __name__=='__main__':
    (H/'parts').mkdir(exist_ok=True);halo().save(H/'parts/halo.png');m=mace();m.save(H/'parts/mace.png');print(m.size);c=anchor();c.save(H/'anchor.png');print(c.getbbox())
