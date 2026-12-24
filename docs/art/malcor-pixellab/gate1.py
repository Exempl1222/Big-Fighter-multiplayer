"""Stage 1 gate sheet: 15 test poses (picked frames) and in-game mocks. python3 gate1.py <keep plate dir> <watchtower plate dir> <out.png>"""
import sys
from pathlib import Path
from PIL import Image,ImageDraw
import sheet
PICK=[('Sceptre Jab wind-up','upA_s31/00_jabWind'),('Sceptre Jab','upA_s31/02_jab'),('Backhand','upA_s31/04_backhand'),('Crown Breaker wind-up','heavyA_s32/01_smashWind'),('Crown Breaker','heavyA_s31/05_smash'),
('Sceptre Drive','upA_s31/06_drive'),('Exile','upA_s31/11_exile'),('Gravemark','heavyA_s31/09_gravemark'),('Crown Lances','upA_s31/08_lances'),('Hollow Grasp','upA_s31/09_grasp'),
('Collapse wind-up','heavyA_s32/03_collapseWind'),('Collapse','heavyA_s31/07_collapseHit'),('Hurt','upA_s31/13_hurt'),('Crouch','heavyA_s31/11_crouch'),('Jump attack','heavyA_s31/13_dive')]
F={n:sheet.full(f'clips/{p}.png',p.split('/')[1][3:]) for n,p in PICK}
F['idle']=__import__('pose').add((lambda c:(c.paste(Image.open('anchor.png').convert('RGBA'),(40,40)),c)[1])(Image.new('RGBA',(336,296))),sheet.K['anchor'],off=(40,40))
W=2400;s=Image.new('RGB',(W,3*470+2*560),(112,117,132));d=ImageDraw.Draw(s)
for i,(n,_) in enumerate(PICK):
    x,y=i%5*480,i//5*470;a=F[n].crop((25,20,325,296)).resize((480,442),Image.BILINEAR);s.paste(a,(x,y+28),a);d.text((x+10,y+6),n,fill='white',font_size=24)
sc=114.4/145*162/88
def stage(p,row,y0):
    im=Image.open(Path(p)/'with.png').convert('RGB')
    for n,cx in row:
        a=F[n].resize((round(336*sc),round(296*sc)),Image.BILINEAR);l=Image.new('L',im.size,0);ImageDraw.Draw(l).ellipse((cx-75,766,cx+75,792),fill=95);im.paste((20,20,25),(0,0),l);im.paste(a,(round(cx-156*sc),round(780-288*sc)),a)
    c=im.crop((60,430,1500,830));c=c.resize((W,round(c.height*W/c.width)),Image.LANCZOS).crop((0,60,W,615));s.paste(c,(0,y0))
stage(sys.argv[1],[('Crown Breaker wind-up',230),('idle',800),('Sceptre Drive',1010)],1410);stage(sys.argv[2],[('Collapse',230),('idle',800),('Exile',1030)],1970)
s.save(sys.argv[3],optimize=True)
