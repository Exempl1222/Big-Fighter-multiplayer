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
def mace(): # design G's head with the flanges in gold and only the grooves dark; upright, neck at the bottom centre
    g=o('design/r3_3.png').crop((119,10,154,55));n=np.array(g).astype(float);L=n[...,:3].mean(2);A=n[...,3]>40
    dark=A&(L>26)&(L<75);r=(L-26)/49 # the dark panels between the ribs, not the outline
    lo,hi=np.array([112,74,24.]),np.array([176,124,42.])
    n[dark,:3]=(lo+(hi-lo)*r[...,None])[dark]
    return Image.fromarray(n.clip(0,255).astype('uint8'))
if __name__=='__main__':
    (H/'parts').mkdir(exist_ok=True);halo().save(H/'parts/halo.png');mace().save(H/'parts/mace.png')
    a=o('base/bare2.png');a.paste((0,0,0,0),(101,0,168,47));c=Image.new('RGBA',(256,256));c.alpha_composite(a,(40,248-165));c.save(H/'anchor.png');print(c.getbbox())
