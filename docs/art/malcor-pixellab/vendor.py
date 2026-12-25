"""Finished frames -> assets/vendor/pixellab-malcor/: <pose>_1.png, <walk|run>_<n>.png, his phase 2 look as p2_<file>.png, and hands.json (free-hand grip per frame for
picked-up weapons, and how far a frame was moved left so a long swing fits the 256 canvas)."""
import json,math,shutil,sys
from pathlib import Path
sys.argv=['x']
import numpy as np
from PIL import Image
import add3,sheet,roll,throneart,phase2
from picks4 import P,frame
V=Path('../../../assets/vendor/pixellab-malcor');shutil.rmtree(V,ignore_errors=True);V.mkdir(parents=True)
OWN={'jabWind','jab','recoverOff','buttWind','butt','smashWind','smash','diveWind','swingWind','drive','exileWind','exile','gravemarkWind','decreeWind','roar','stepGather','stepStrike','collapseRest','smashMid','driveMid','exileMid','collapseMid'}
JOBS={}
for n,p in P.items():
    if not n.startswith('tuck'): JOBS[n]=((lambda p=p:frame(p)),phase2.nose_of(n))
for k,s in(('walk',81),('run',82)):
    for i in range(1,9): JOBS[f'{k}{i}']=((lambda k=k,s=s,i=i:add3.full(f'clips/{k}_s{s}/{i:02d}_{k}{i}.png',f'{k}{i}')),tuple(60+v for v in add3.G[f'{k}{i}']['q']['NOSE']))
for n,(x,y) in throneart.HEAD.items(): JOBS[n]=((lambda n=n:throneart.frame(n)),(x+60,y+60))
JOBS['tuck1']=((lambda:roll.frames()[0]),(188,241))
STEP={'jab':8,'buttWind':6,'butt':16} # canvas px he is drawn ahead of his place on the light hits: he steps into them, so the fist arrives where the hit lands
def solid(im): a=np.array(im);on=a[...,3]>=128;a[~on]=0;a[on,3]=255;return Image.fromarray(a)
def put(im,dx): # 376x316 working canvas -> the 256 vendor canvas, moved dx
    c=Image.new('RGBA',(256,256));c.paste(solid(im).crop((60-dx,60,316-dx,316)),(0,0));return c
G,SH,HD={},{},{}
def mask_at(im,nose): # centre of the gold mask as drawn (vendor canvas), for the steady-head check: the mace stands above his head
    a=np.array(im).astype(int);yy,xx=np.nonzero((a[...,0]>140)&(a[...,2]<110)&(a[...,3]>0));s=(abs(xx-nose[0]+60)<11)&(abs(yy-nose[1]+60)<12);return [round(float(xx[s].mean()),1),round(float(yy[s].mean()),1)]
FORE={'itemWind','itemHit','itemSlash','throwRelease','jab'} # strikes: the weapon points along the forearm
for n,(mk,nose) in JOBS.items():
    im=mk();p2=phase2.look(n,'B',mk,nose);bb=[solid(x).getbbox() for x in(im,p2)];r=max(b[2] for b in bb)-316;l=60-min(b[0] for b in bb);dx=-(r+2) if r>0 else (l+2 if l>0 else 0)
    if dx and min(b[0] for b in bb)-60+dx<0: print('TOO WIDE',n)
    f=n[:-1]+'_'+n[-1] if n[:-1] in('idle','walk','run','tuck') else n+'_1'
    put(im,dx).save(V/f'{f}.png');put(p2,dx).save(V/f'p2_{f}.png')
    if n[:-1] in('idle','walk','run'): HD[n]=mask_at(put(im,dx),nose)
    if dx or n in STEP: SH[n]=dx-STEP.get(n,0)
    if n.startswith(('throne','tuck')) or n in('lying','fallBack','getup1'): continue
    g=add3.G.get(n) if (n[:-1] in('walk','run') or P.get(n,'')[:3] not in phase2.KEPT) else None
    if g and g['two'] and n not in('dive','defend','defendHit'): continue # both hands are on the mace: a pick-up is out of sight for the swing
    q=g['q'] if g else sheet.K['anchor' if n=='idle1' else n]
    if g and g['two']: x,y=g['RIGHT'];a=g['a']
    else: (ex,ey),(wx,wy)=q['RIGHT ELBOW'],q['RIGHT ARM'];z=math.hypot(wx-ex,wy-ey) or 1;x,y=wx+7*(wx-ex)/z,wy+7*(wy-ey)/z;a=math.degrees(math.atan2(ey-wy,wx-ex)) if n in FORE else 95 if n=='holdOverhead' else 200
    G[n]=[round(x+dx,1),round(y,1),round(a)]
# where the drawn hand is not where the skeleton put it (read off the art, vendor px; check with tools/hand_sheet.py)
AT={"walk1": [141.4, 184.0], "walk2": [134.5, 184.0], "walk3": [117.9, 187.3], "walk4": [114.4, 190.0], "walk5": [109.7, 194.1], "walk6": [113.9, 188.1], "walk7": [120.3, 186.8], "walk8": [140.9, 183.2], "run1": [159.7, 171.9], "run2": [147.9, 179.0], "run3": [128.8, 191.5], "run4": [126.2, 187.1], "run5": [142.9, 183.6], "run6": [153.0, 171.8], "run7": [161.5, 172.9], "run8": [162.0, 167.9], "crouch": [139.9, 196.9], "cast": [176.0, 144.1], "grabReach": [190.8, 147.0], "defend": [139.2, 162.4], "defendHit": [137.8, 154.2], "recoverRaise": [106.6, 181.2], "holdOverhead": [103.9, 87.8], "throwRelease": [161.7, 138.5], "spreadArms": [168.1, 142.1], "itemSlash": [171.0, 179.4], "butt": [142.9, 173.1], "lunge": [92.2, 173.9], "decreeWind": [109.6, 177.1], "roar": [88.1, 120.2], "getup2": [118.1, 201.5], "getup3": [138.9, 184.3], "jumpFall": [100, 146]}
for n,q in AT.items(): G[n][:2]=q
# both hands are on the mace: a pick-up is out of sight for the swing, and no free hand glows
for n in 'recoverLow gravemark collapseHit smash drive exile gravemarkWind stepGather stepStrike collapseRest smashWind smashMid swingWind driveMid exileWind exileMid collapseWind collapseMid'.split(): G.pop(n,None)
(V/'hands.json').write_text('{\n'+',\n'.join(f' "{k}": {{\n'+',\n'.join(f'  "{n}": {json.dumps(v)}' for n,v in d.items())+'\n }' for k,d in(('grips',G),('shift',SH),('heads',HD)))+'\n}\n')
print(len(JOBS),'frames, moved:',SH)
