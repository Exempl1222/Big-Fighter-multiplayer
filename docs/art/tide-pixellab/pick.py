import json,shutil,glob
from pathlib import Path
from PIL import Image,ImageDraw
P={'recoverHigh':'palms_s33/01','throwRelease':'palms_s33/02','palmPull':'fixpalms_s34/07','pushGather':'fixpalms_s34/02','pushPalms':'palms_s32/07','wallRaise':'fixpalms_s34/04','groundRaise':'fixsize_s37/07','castUp':'fixsize_s37/09','recoverRaise':'palms_s32/14',
'waveSweep':'low_s33/01','recoverLow':'low_s33/02','grabReach':'low_s32/04','ribbonPush':'fixsize_s37/04','dash':'fixlow_s34/02','lunge':'low_s33/09','kneel':'fixkneel_s38/02','sweepKick':'low_s33/14',
'tideKick':'fixkick_s34/02','punchWind':'guard_s33/03','defend':'guard_s33/05','punchHit':'fixsize_s37/01','slashWide':'fixsize_s37/03','spreadArms':'guard_s32/11','handsToHead':'guard_s32/12','holdOverhead':'guard_s33/14','hurt':'guard_s32/01',
'jumpRise':'air_s32/01','jumpApex':'air_s32/04','jumpFall':'air_s32/03','dive':'fixsize_s37/12','tuck':'air_s32/09','fallBack':'ground_s32/01','lying':'lying_s33/02','getup1':'fixground_s34/04','getup2':'fixg2_s33/02','getup3':'ground_s32/07','crouch':'ground_s33/09'}
if __name__=='__main__':
    json.dump(P,open('picks.json','w'),indent=1);Path('picks').mkdir(exist_ok=True);shutil.copy('anchor.png','picks/idle.png')
    for k,v in P.items(): shutil.copy(glob.glob(f'clips/{v}_*.png')[0],f'picks/{k}.png')
    n=list(P)
    for part in range(2):
        m=n[part*20:part*20+20];s=Image.new('RGB',(5*480,4*400),(110,120,130));d=ImageDraw.Draw(s)
        for i,k in enumerate(m):
            im=Image.open(f'picks/{k}.png').convert('RGBA');b=im.getbbox();c=im.crop(b);z=min(470/c.width,375/c.height,2.6);c=c.resize((int(c.width*z),int(c.height*z)),0);x,y=i%5*480,i//5*400
            s.paste(c,(x+5,y+398-c.height),c);d.text((x+4,y+2),k,fill='white',font_size=20)
        s.save(f'zoom{part}.png')
