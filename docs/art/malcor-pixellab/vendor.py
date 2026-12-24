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
(V/'hands.json').write_text('{\n'+',\n'.join(f' "{k}": {{\n'+',\n'.join(f'  "{n}": {json.dumps(v)}' for n,v in d.items())+'\n }' for k,d in(('grips',G),('shift',SH),('heads',HD)))+'\n}\n')
print(len(JOBS),'frames, moved:',SH)
