"""Stage 3 sheet: the picked frame of every pose on its full 256 canvas, red = goes in the fix pass. python3 picks3.py <out.png>"""
import sys,json
from PIL import Image,ImageDraw
import sheet,pose
u,h,l,a,d,o='upB_s41/ handB_s41/ lowB_s41/ airB_s41/ downB_s41/ oneA_s32/'.split()
C,D2,B,L,A,H,R='offC_s51/ offD_s61/ batC_s51/ batD_s51/ batE_s51/ handC_s51/ rollC_s51/'.split()
G=[('Light hits: free hand, mace held low behind him',[C+'01_jabWind',C+'03_jab',D2+'01_backWind',D2+'03_backhand',D2+'05_recoverOff']),
('Stand and guard',['anchor',u+'00_idle2',u+'01_idle3',u+'02_idle4',A+'03_defend',A+'04_defendHit',C+'11_hurt',l+'01_crouch']),
('Mace, one hand: Crown Rise, run attack',[o+'07_riseHit',l+'04_dash',A+'13_lunge',u+'07_recoverHigh',u+'08_recoverRaise']),
('Mace, two hands: Crown Breaker, Sceptre Drive',[B+'01_smashWind',B+'03_smashMid',B+'05_smash',B+'06_recoverLow',B+'08_swingWind',B+'09_driveMid',B+'11_drive']),
('Mace, two hands: Exile, Gravemark, Sovereign Step',[L+'01_exileWind',L+'02_exileMid',L+'04_exile',l+'10_gravemarkWind',L+'06_gravemark',L+'08_stepGather',B+'13_stepStrike']),
('Collapse and jump attack',[A+'00_collapseWind',L+'09_collapseMid',L+'11_collapseHit',L+'13_collapseRest',A+'06_diveWind',A+'08_dive']),
('Spells, Royal Decree, phase roar',[H+'01_castUp',h+'03_cast',h+'10_grabReach',H+'03_palmPull',h+'04_decreeWind',H+'05_decree',H+'07_roarWind',h+'08_roar']),
('Jump, fall, get up',[A+'10_jumpRise',A+'12_jumpApex',a+'03_jumpFall',H+'09_fallBack','lieB_s41/02_lying',d+'03_getup1',d+'05_getup2',d+'06_getup3']),
('Roll',[R+x for x in('01_tuck1','03_tuck2','05_tuck3','07_tuck4','09_tuck5')]),
('Items (mace on his back when both hands are busy)',[a+'06_holdOverhead',a+'08_throwRelease',a+'10_handsToHead',a+'12_spreadArms',h+'12_itemWind',h+'13_itemHit',a+'13_itemSlash'])]
RED={'tuck1','tuck2','tuck3','tuck4','tuck5'}
def frame(p):
    if p=='anchor':
        c=Image.new('RGBA',(376,316));c.paste(Image.open('empty.png').convert('RGBA'),(60,60));return pose.add(c,sheet.K['anchor'],off=(60,60),name='anchor')
    return sheet.full(f'clips/{p}.png',p.split('/')[1][3:])
if __name__=='__main__':
    w,hh=340,322;s=Image.new('RGB',(8*w,len(G)*(hh+30)),(112,117,132));D=ImageDraw.Draw(s);n=0
    for r,(t,ps) in enumerate(G):
        y=r*(hh+30);D.rectangle((0,y,8*w,y+28),fill=(60,62,74));D.text((8,y+3),t,fill=(255,222,120),font_size=20)
        for i,p in enumerate(ps):
            nm='idle1' if p=='anchor' else p.split('/')[1][3:];im=frame(p).crop((36,0,376,316));x=i*w;n+=1
            D.rectangle((x+24,y+88,x+280,y+344),outline=(134,139,154));s.paste(im,(x,y+30),im);D.text((x+8,y+32),nm+('  FIX' if nm in RED else ''),fill=(255,110,100) if nm in RED else 'white',font_size=19)
    s.save(sys.argv[1],optimize=True);print(n,'poses,',len(RED),'to fix')
