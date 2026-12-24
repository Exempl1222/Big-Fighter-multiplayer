"""Mace gate: real maces beside ours, the mace moveset, in-game mock, and a GIF at game speed. python3 gate1b.py <keep plate dir>"""
import sys
from PIL import Image,ImageDraw
import sheet,pose
BG=(112,117,132);P=[('Quick swing: wind-up','oneA_s32/01_jabWind'),('Quick swing (Sceptre Jab)','oneA_s32/03_jab'),('Backhand','oneA_s32/05_backhand'),('Crown Rise','oneA_s32/07_riseHit'),
('TWO HANDS  Crown Breaker wind-up','twoA_s32/01_smashWind'),('TWO HANDS  Crown Breaker','twoA_s32/02_smash'),('TWO HANDS  Sceptre Drive wind-up','oneA_s32/09_swingWind'),('TWO HANDS  Sceptre Drive','oneA_s32/11_drive'),
('TWO HANDS  Exile','oneA_s32/13_exile'),('TWO HANDS  Gravemark','twoA_s32/10_gravemark'),('TWO HANDS  Jump attack','twoA_s31/13_dive'),None,
('TWO HANDS  Collapse wind-up','twoA_s32/04_collapseWind'),('TWO HANDS  Collapse','twoA_s31/07_collapseHit'),('TWO HANDS  Collapse, spent','twoA_s32/08_collapseRest'),None]
o=60;F={p[1][8:]:sheet.full(f'clips/{p[1]}.png',p[1].split('/')[1][3:]) for p in P if p}
F={k.split('_')[-1]:v for k,v in F.items()}
e=Image.new('RGBA',(376,316));e.paste(Image.open('empty.png').convert('RGBA'),(o,o));F['idle']=pose.add(e,sheet.K['anchor'],off=(o,o),name='idle')
if __name__=='__main__':
    s=Image.new('RGB',(2400,900+4*480),BG);d=ImageDraw.Draw(s)
    for i,(f,t) in enumerate((('met_21945_henry_ii','Real: King Henry II, c.1540'),('met_32223','Real: Italian, c.1575-1600'),('met_29020','Real: Italian, c.1550-1600'))):
        a=Image.open(f'ref/{f}.jpg').convert('RGB').crop((90,10,262,614)).resize((242,850));s.paste(a,(20+i*300,45));d.text((20+i*300,10),t,fill='white',font_size=20)
    m=Image.open('parts/mace.png');m=m.resize((m.width*8,m.height*8),0).resize((int(33*8.4),int(96*8.4)),0);s.paste(m,(930,60),m);d.text((950,10),"Malcor's mace",fill='white',font_size=24)
    a=F['idle'].crop((100,120,290,316));a=a.resize((a.width*4,a.height*4),0);s.paste(a,(1420,70),a);d.text((1560,10),'In his hand',fill='white',font_size=24)
    for i,p in enumerate(P):
        if not p: continue
        x,y=i%4*600,900+i//4*480;d.rectangle((x+4,y+2,x+595,y+476),fill=(96,101,116));im=F[p[1].split('_')[-1]].crop((30,30,376,312)).resize((546,445),Image.LANCZOS);s.paste(im,(x,y+30),im);d.text((x+12,y+6),p[0],fill=(255,222,120) if p[0].startswith('TWO') else 'white',font_size=24)
    s.save('mace_gate.png',optimize=True)
    sc=114.4/145*162/88/2;pl=Image.open(sys.argv[1]+'/plate.png').convert('RGB').crop((60,440,1660,860)).resize((800,210),Image.LANCZOS);L=[(0,'Crown Breaker',[('idle',14),('smashWind',4),('smash',7),('idle',10)]),(1,'Sceptre Drive',[('idle',14),('swingWind',4),('drive',8),('idle',10)]),(2,'Collapse',[('idle',14),('collapseWind',30),('collapseHit',4),('collapseRest',40),('idle',10)])]
    N=98;fr=[];pl=Image.open(sys.argv[1]+'/plate.png').convert('RGB').crop((60,350,1660,860)).resize((1040,332),Image.LANCZOS)
    sc=114.4/145*162/88*1040/1600
    def at(seq,t):
        t%=N if sum(k for _,k in seq)>50 else 49
        for n,k in seq:
            if t<k: return n
            t-=k
        return 'idle'
    st=[tuple(at(q,t) for _,_,q in L) for t in range(N)];dur=[]
    for t,z in enumerate(st):
        if t and z==st[t-1]: dur[-1]+=1;continue
        im=pl.copy();dr=ImageDraw.Draw(im)
        for (i,n,_),k in zip(L,z):
            cx=130+i*345;a=F[k].resize((round(376*sc),round(316*sc)),Image.LANCZOS);dr.ellipse((cx-45,270,cx+45,284),fill=(52,44,74));im.paste(a,(round(cx-(116+o)*sc),round(278-(248+o)*sc)),a);dr.text((cx-50,302),n,fill='white',font_size=17)
        fr.append(im);dur.append(1)
    fr[0].save('mace_moves.gif',save_all=True,append_images=fr[1:],duration=[round(k*100/3/10)*10 for k in dur],loop=0,disposal=1);fr[3].save(sys.argv[1]+'/gifshot.png')
