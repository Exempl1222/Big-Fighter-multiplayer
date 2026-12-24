"""Stage 2 gate sheet -> stage2.png. python3 gate2.py <folder with *_palm.png>"""
import json,sys;sys.path.insert(0,'../../../tools/pixellab');import from_frames as ff
from PIL import Image,ImageDraw
S=sys.argv[1]+'/';kp=json.load(open('kp.json'));n=list(json.load(open('picks.json')))
redo={'powerFlex','tuck','dive','lying','hurt','recoverRaise','handsToHead','defendRaise','idle1','idle2','idle3','idle4'};free={'windPalm','pushPalms'};own={'orbHold','flameLash','flameSweep','powerBurst'}
s=Image.new('RGB',(9*256,34+5*280+34+500),(110,120,130));d=ImageDraw.Draw(s);T=lambda x,y,t,z=22,c='white':d.text((x,y),t,fill=c,font_size=z)
T(6,4,'Stage 2: all 45 pose frames, full 256 canvas (line = floor). Red = redraw in the fix pass, yellow = free palm fix, * = only hers, no box = done')
for i,p in enumerate(n):
    x,y=i%9*256,34+i//9*280;a=Image.open(f'picks/{p}.png').convert('RGBA');d.line((x,y+24+248,x+254,y+24+248),fill=(70,78,86));s.paste(a,(x,y+24),a);T(x+5,y+3,p+('*' if p in own else ''),18)
    if p in redo or p in free:d.rectangle((x+1,y+1,x+254,y+277),outline=(240,70,70) if p in redo else (255,215,0),width=3)
y=34+5*280;T(6,y+4,'Free palm fix, before | after (her own palm from the block)');T(1190,y+4,'New skeletons for the redraws: powerFlex | dive | hurt')
for i,f in enumerate(('picks/windPalm.png',S+'windPalm_palm.png','picks/pushPalms.png',S+'pushPalms_palm.png')):
    q=Image.open(f).convert('RGBA').crop((112,75,208,130)).resize((384,220),0);s.paste(q,(i%2*560+4,y+40+i//2*235),q)
for i,p in enumerate(('powerFlex','dive','hurt')):
    m={q['label']:(1190+i*366+q['x']*400,y+50+q['y']*400) for q in kp[p]}
    for a,b in ff.BONES: d.line([m[a],m[b]],fill=(255,210,0) if 'LEFT' in a+b else (0,190,255),width=5)
    u,v=m['NOSE'];d.ellipse((u-36,v-30,u+8,v+16),outline='white',width=3)
s.save('stage2.png')
