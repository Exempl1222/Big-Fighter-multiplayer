"""Stage 3 sheet: the picked frame of every pose on its full 256 canvas, red = goes in the fix pass. python3 picks3.py <out.png>"""
import sys,json
from PIL import Image,ImageDraw
import sheet,pose
u,h,l,a,d,t1,t2,o='upB_s41/ handB_s41/ lowB_s41/ airB_s41/ downB_s41/ twoA_s31/ twoA_s32/ oneA_s32/'.split()
G=[('Stand and guard',['anchor',u+'00_idle2',u+'01_idle3',u+'02_idle4',u+'03_defend',u+'04_defendHit',u+'06_hurt',l+'01_crouch']),
('One-hand hits',[o+'01_jabWind',o+'03_jab',o+'05_backhand',o+'07_riseHit',l+'04_dash',l+'06_lunge',u+'07_recoverHigh',u+'08_recoverRaise']),
('Two-hand: Crown Breaker, Sceptre Drive',[t2+'01_smashWind',u+'10_smashMid',t2+'02_smash',u+'09_recoverLow',o+'09_swingWind',u+'11_driveMid',o+'11_drive']),
('Two-hand: Exile, Gravemark, Sovereign Step',[l+'08_exileWind',u+'12_exileMid',o+'13_exile',l+'10_gravemarkWind',t2+'10_gravemark',l+'02_stepGather',u+'13_stepStrike']),
('Collapse and jump attack',[t2+'04_collapseWind',l+'11_collapseMid',l+'12_collapseHit',l+'13_collapseRest',a+'05_diveWind',t1+'13_dive']),
('Spells, Royal Decree, phase roar',[h+'01_castUp',h+'03_cast',h+'10_grabReach',h+'11_palmPull',h+'04_decreeWind',h+'05_decree',h+'06_roarWind',h+'08_roar']),
('Jump, fall, get up',[a+'00_jumpRise',a+'02_jumpApex',a+'03_jumpFall',d+'01_fallBack','lieB_s41/02_lying',d+'03_getup1',d+'05_getup2',d+'06_getup3']),
('Roll',['rollB_s41/'+x for x in('01_tuck1','03_tuck2','05_tuck3','07_tuck4','09_tuck5')]),
('Items (mace on his back when both hands are busy)',[a+'06_holdOverhead',a+'08_throwRelease',a+'10_handsToHead',a+'12_spreadArms',h+'12_itemWind',h+'13_itemHit',a+'13_itemSlash'])]
RED={'smashMid','driveMid','exileMid','decree','roarWind','castUp','palmPull','jumpRise','jumpApex','tuck1','tuck2','tuck3','tuck4','tuck5','fallBack','hurt'}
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
