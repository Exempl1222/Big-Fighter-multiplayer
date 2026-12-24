"""Malcor's picked frame for every pose, composed. python3 picks4.py <sheet.png> [moves.gif]"""
import sys;ARG=sys.argv[1:];sys.argv=['x']
from PIL import Image,ImageDraw
import sheet,pose,add3,roll
E,F,J,H,N,I,D='lightE_s71/ batF_s71/ batJ_s81/ batH_s71/ handE_s71/ moveI_s71/ downE_s71/'.split() # drawn from the checked skeletons
u,l,a,d,h,B,C='upB_s41/ lowB_s41/ airB_s41/ downB_s41/ handB_s41/ batE_s51/ handC_s51/'.split() # kept from the first pass
KEEP=(u,l,a,d,h,B,C,'lieB')
G=[('Light hits',[E+'01_jabWind',E+'03_jab',E+'04_buttWind',E+'07_butt',E+'09_recoverOff']),
('Stand, guard, hurt',['anchor',u+'00_idle2',u+'01_idle3',u+'02_idle4',H+'08_defend',H+'11_defendHit',E+'11_hurt',l+'01_crouch']),
('Mace, one hand: Crown Rise, run attack',[E+'13_riseHit',I+'03_dash',H+'13_lunge',I+'01_recoverHigh',N+'13_recoverRaise']),
('Mace, two hands: Crown Breaker, Sceptre Drive',[J+'01_smashWind',J+'02_smashMid',J+'04_smash',J+'05_recoverLow',F+'09_swingWind',F+'11_driveMid',F+'13_drive']),
('Mace, two hands: Exile, Gravemark, Sovereign Step',[J+'06_exileWind',J+'07_exileMid',J+'08_exile',J+'09_gravemarkWind',J+'11_gravemark',J+'12_stepGather',J+'13_stepStrike']),
('Collapse and jump attack',[H+'01_collapseWind',H+'03_collapseMid',H+'05_collapseHit',H+'07_collapseRest',I+'09_diveWind',I+'11_dive']),
('Spells, Royal Decree, phase roar',[C+'01_castUp',N+'03_cast',N+'05_grabReach',C+'03_palmPull',N+'07_decreeWind',C+'05_decree',C+'07_roarWind',N+'09_roar']),
('Jump, fall, get up',[B+'10_jumpRise',B+'12_jumpApex',N+'11_jumpFall',D+'01_fallBack','lieB_s41/02_lying',D+'03_getup1',d+'05_getup2',d+'06_getup3']),
('Roll (one drawing turned in code)',[f'tuck{i}' for i in range(1,6)]),
('Items',[a+'06_holdOverhead',a+'08_throwRelease',a+'10_handsToHead',a+'12_spreadArms',h+'12_itemWind',I+'04_itemHit',I+'07_itemSlash'])]
T=roll.frames();name=lambda p:'idle1' if p=='anchor' else p.split('/')[1][3:] if '/' in p else p
def frame(p):
    if p.startswith('tuck'): return T[int(p[4])-1]
    if p=='anchor':
        c=Image.new('RGBA',(376,316));c.paste(Image.open('empty.png').convert('RGBA'),(60,60));return pose.add(c,sheet.K['anchor'],off=(60,60),name='anchor')
    return (sheet.full if p.startswith(KEEP) else add3.full)(f'clips/{p}.png',name(p))
P={name(p):p for _,ps in G for p in ps}
if __name__=='__main__':
    w,hh=340,322;s=Image.new('RGB',(8*w,len(G)*(hh+30)),(112,117,132));q=ImageDraw.Draw(s)
    for r,(t,ps) in enumerate(G):
        y=r*(hh+30);q.rectangle((0,y,8*w,y+28),fill=(60,62,74));q.text((8,y+3),t,fill=(255,222,120),font_size=20)
        for i,p in enumerate(ps): im=frame(p).crop((36,0,376,316));x=i*w;q.rectangle((x+24,y+88,x+280,y+344),outline=(134,139,154));s.paste(im,(x,y+30),im);q.text((x+8,y+32),name(p),fill='white',font_size=19)
    s.save(ARG[0],optimize=True);print(len(P),'poses')
    if len(ARG)>1: # game ticks (30 a second) at half speed
        A={'Jab, butt strike, Crown Breaker':'idle1 8 jabWind 3 jab 3 recoverOff 2 idle1 3 buttWind 3 butt 3 recoverHigh 3 idle1 3 smashWind 2 smashMid 2 smash 4 recoverLow 3 idle1 6','Sceptre Drive, Exile':'idle1 6 swingWind 2 driveMid 2 drive 5 recoverHigh 3 idle1 8 exileWind 2 exileMid 2 exile 4 recoverRaise 3 idle1 6',
           'Collapse':'idle1 4 collapseWind 28 collapseMid 2 collapseHit 4 recoverLow 3 collapseRest 20','Hurt, block, Crown Lances':'idle1 6 hurt 8 idle1 4 defend 6 defendHit 5 defend 4 idle1 4 castUp 6 cast 4 recoverHigh 3 idle1 6'}
        L={}
        for t,x in A.items(): x=x.split();L[t]=[n for n,k in zip(x[::2],x[1::2]) for _ in range(int(k))]
        m=max(map(len,L.values()));fr={n:frame(P[n]) for x in L.values() for n in x};out=[]
        for i in range(m):
            W=Image.new('RGB',(2*430,2*330),(112,117,132));q=ImageDraw.Draw(W)
            for c,(t,x) in enumerate(L.items()): im=fr[x[min(i,len(x)-1)]];W.paste(im,(c%2*430+20,c//2*330+14),im);q.text((c%2*430+8,c//2*330+5),t,fill=(255,222,120),font_size=19)
            out.append(W)
        pal=out[0].quantize(128);out=[f.quantize(128,dither=0) for f in out];out[0].save(ARG[1],save_all=True,append_images=out[1:],duration=70,loop=0)
