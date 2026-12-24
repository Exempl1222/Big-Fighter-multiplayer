"""Best frame per pose -> picks/. python3 pick.py [out dir for zoom and hand sheets]"""
import json,shutil,glob,sys,math
from pathlib import Path
from PIL import Image,ImageDraw
P={'recoverHigh':'palms_s32/00','windPalm':'palms_s32/02','cast':'palms_s32/04','recoverRaise':'palms_s32/05','pushGather':'palms_s32/06','pushPalms':'palms_s32/08','throwRelease':'palms_s32/09',
'defendRaise':'palms_s32/10','defendHold':'palms_s33/12','defendImpact':'palms_s33/13','orbHold':'raise_s33/02','handsToHead':'raise_s32/03','spreadArms':'raise_s32/04','groundRaise':'raise_s33/06','castUp':'raise_s33/08',
'powerBurst':'raise_s32/10','holdOverhead':'raise_s33/11','recoverLow':'low_s33/01','palmDown':'low_s33/03','grabReach':'low_s33/04','hurt':'low_s33/07','crouch':'low_s33/09','kneel':'low_s33/11','powerFlex':'low_s33/13',
'lunge':'fly_s33/01','dash':'fly_s32/03','flameLash':'fly_s33/05','flameSweep':'fly_s33/07','dive':'fly_s33/09','jumpRise':'air_s32/01','jumpApex':'air_s33/03','jumpFall':'air_s33/05','getup3':'air_s33/07',
'slashWide':'item_s32/01','punchWind':'item_s32/03','punchHit':'item_s32/05','fallBack':'ground_s33/01','getup1':'ground_s33/03','getup2':'ground_s33/04','lying':'lying_s33/02','tuck':'tuck_s33/01',
'idle1':'idle_s33/05','idle2':'idle_s33/02','idle3':'idle_s33/03','idle4':'idle_s33/04'}
if __name__=='__main__':
    o=sys.argv[1];json.dump(P,open('picks.json','w'),indent=1);Path('picks').mkdir(exist_ok=True);kp=json.load(open('kp.json'))
    for k,v in P.items(): shutil.copy(glob.glob(f'clips/{v}_*.png')[0],f'picks/{k}.png')
    n=list(P)
    for part in range(3):
        m=n[part*15:part*15+15];s=Image.new('RGB',(5*390,3*480),(110,120,130));d=ImageDraw.Draw(s)
        for i,k in enumerate(m):
            im=Image.open(f'picks/{k}.png').convert('RGBA');c=im.crop(im.getbbox());z=min(3,384/c.width,456/c.height);c=c.resize((int(c.width*z),int(c.height*z)),0);x,y=i%5*390,i//5*480
            s.paste(c,(x+3,y+478-c.height),c);d.text((x+4,y+2),k,fill='white',font_size=18)
        s.save(f'{o}/zoom{part}.png')
    s=Image.new('RGB',(14*140,-(-2*len(n)//14)*158),(110,120,130));d=ImageDraw.Draw(s);i=0
    for k in n:
        a=Image.open(f'picks/{k}.png').convert('RGBA');p={q['label']:(q['x']*256,q['y']*256) for q in kp[k]}
        for S,t in(('RIGHT','near'),('LEFT','far')):
            e,w=p[S+' ELBOW'],p[S+' ARM'];l=math.dist(e,w);x=w[0]+(w[0]-e[0])/l*8;y=w[1]+(w[1]-e[1])/l*8
            c=a.crop((round(x-14),round(y-14),round(x+14),round(y+14))).resize((138,138),0);X,Y=i%14*140,i//14*158;s.paste(c,(X,Y+18),c);d.text((X+2,Y+1),k+' '+t,fill='white',font_size=13);i+=1
    s.save(f'{o}/hands.png')
