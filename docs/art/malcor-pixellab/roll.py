"""The roll: one curled-up drawing with halo and mace, turned in code (72 degrees a frame), always resting on the floor."""
import sys,math
from PIL import Image
import pose
def frames(o=60):
    b=Image.open('clips/rollC_s51/01_tuck1.png').convert('RGBA');bb=b.getbbox();c=Image.new('RGBA',(300,300));cx,cy=(bb[0]+bb[2])/2,(bb[1]+bb[3])/2
    from add3 import turned
    q=__import__('json').load(open('kp_px.json'))['tuck1'];A=pose.A;ang=pose.ang;ha=ang(q['NECK'],q['RIGHT EAR'])-ang(A['NECK'],A['RIGHT EAR']);hd=pose.rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha);T=lambda p:(p[0]-cx+150,p[1]-cy+150)
    c.alpha_composite(turned(Image.open('parts/halo.png').convert('RGBA'),(40,40),T((q['RIGHT EAR'][0]+hd[0],q['RIGHT EAR'][1]+hd[1])),ha,c.size))
    c.alpha_composite(turned(Image.open('parts/mace.png').convert('RGBA'),(16,53),(143,140),62,c.size)) # strapped across his back, head behind the shoulder
    body=Image.new('RGBA',(300,300));body.paste(b,(round(150-cx),round(150-cy)));c.alpha_composite(body);out=[]
    for i in range(5):
        r=pose.crisp(c,-72*i) if i else c;rb=pose.crisp(body,-72*i) if i else body;low=rb.getbbox()[3];low=max(low,r.getbbox()[3]-6) # a spike may brush the ground, never sink
        f=Image.new('RGBA',(256+2*o,256+o));f.paste(r,(round(116+o-150),round(248+o-low)));out.append(f)
    return out
