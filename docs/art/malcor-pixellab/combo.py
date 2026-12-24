"""The basic combo at game speed (30 ticks/s, current move timings, no walk forward): jab, backhand, Crown Breaker. python3 combo.py <out.gif>"""
import sys
from PIL import Image
from picks3 import G,frame
P={p.split('/')[-1][3:] if '/' in p else 'idle1':p for _,ps in G for p in ps}
seq=[('idle1',12),('jabWind',3),('jab',3),('recoverOff',2),('idle1',3),('backWind',3),('backhand',3),('recoverOff',3),('idle1',3),('smashWind',2),('smashMid',2),('smash',4),('recoverLow',3),('idle1',6)]
F=[];T=[]
for n,t in seq:
    f=frame(P[n]).crop((36,60,376,316));b=Image.new('RGBA',f.size,(112,117,132,255));b.alpha_composite(f);F.append(b.convert('RGB').resize((680,512),0));T.append(t)
ms=[round(t*100/30)*10 for t in T]
F[0].save(sys.argv[1],save_all=True,append_images=F[1:],duration=ms,loop=0)
