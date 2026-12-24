"""Pixel flames for her hands, drawn by formula in the shield's colours: flame_1..4 (palm, 22x30) and jet_1..4 (hand jet, 22x46), upright, base at the bottom centre."""
import math,numpy as np
from PIL import Image
OUT,DARK,MID,LIGHT,CORE=(8,60,52,255),(14,150,96,255),(38,226,126,255),(150,255,150,255),(236,255,238,255)
def flame(w,h,i,wid,sway):
    a=np.zeros((h,w,4),np.uint8);p=math.tau*i/4;cx=w/2-.5
    def inside(x,y,k):
        t=(h-2-y)/(h-4)/k                       # 0 at the base, 1 at the tip
        if not 0<=t<=1: return False
        r=wid*k**.6*(min(1,(t+.06)*5)**.6)*(1-t)**.75*(1+.16*math.sin(t*9-p*1+1))
        return abs(x-cx-sway*t*t*math.sin(p+t*3.2))<=r
    for y in range(h):
        for x in range(w):
            for k,c in((1,DARK),(.86,MID),(.6,LIGHT),(.36,CORE)):
                if inside(x,y,k): a[y,x]=c
    s=a[...,3]>0;n=np.pad(s,1);edge=(n[:-2,1:-1]|n[2:,1:-1]|n[1:-1,:-2]|n[1:-1,2:])&~s;a[edge]=OUT
    return Image.fromarray(a)
def flames(): return {**{f'flame_{i+1}':flame(22,30,i,6.2,3.2) for i in range(4)},**{f'jet_{i+1}':flame(22,46,i,6.6,3.0) for i in range(4)}}
