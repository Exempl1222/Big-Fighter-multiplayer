import json,sys
sys.path.insert(0,'/home/user/Big-Fighter-multiplayer/tools/pixellab')
import moves,gait
from PIL import Image,ImageDraw
kp=json.load(open('kp.json'));A=kp['anchor'];P=moves.anchor_px(A)
SPEC={'wallRaise':(0,2,12,0,(138,14),(58,30),('p',34),('p',-34)),   # one palm high, one low, framing the wall; deep upright stance
      'palmPull':(-14,-10,5,0,(25,75),(-45,110),('p',42),('p',-20))}  # weight back, both hands drawn in: the undertow pull
out=[]
for k,s in SPEC.items():
    px=moves.solve(s,P)
    kp[k+'New']=gait.to_kp(px,A,256);out.append((k,px))
json.dump(kp,open('kp.json','w'))
s=Image.new('RGBA',(6*256,276),(110,120,130,255));d=ImageDraw.Draw(s)
cells=[('groundRaise','picks/groundRaise.png'),('wallRaise now','picks/wallRaise.png'),(out[0],),('recoverHigh','picks/recoverHigh.png'),('palmPull now','picks/palmPull.png'),(out[1],)]
for i,c in enumerate(cells):
    if len(c)==2: im=Image.open(c[1]).convert('RGBA');n=c[0]
    else: im=gait.draw(c[0][1],256);n=c[0][0]+' PROPOSED'
    s.alpha_composite(im,(i*256,20));d.text((i*256+4,2),n,font_size=15)
s.save('mock.png')
