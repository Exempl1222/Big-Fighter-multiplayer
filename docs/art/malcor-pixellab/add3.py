"""Halo, body, the one rigid mace and the drawn grips on a finished frame of a checked pose. python3 add3.py <out.png> <clip_seed>..."""
import sys,json,math,glob
from pathlib import Path
from PIL import Image,ImageDraw
import pose
G={**json.load(open('geo3.json')),**json.load(open('cyc/geo.json'))};NUDGE={'lightE_s71/07_butt':dict(m=(-12,3)),'batF_s71/13_drive':dict(m=(-13,-3),h=(-9,1)),'lightE_s71/11_hurt':dict(h=(-1,2)),'batF_s71/11_driveMid':dict(h=(9,11))} # 'clip_seed/file' -> dict(m=(dx,dy) both hands and mace, h=(dx,dy) halo)
SHOW={'jabWind','jab','recoverOff','hurt','itemHit','itemSlash','decree'} # near arm passes in front of the mace
def turned(p,piv,at,a,size):
    s=Image.new('RGBA',(240,240));s.alpha_composite(p,(120-piv[0],120-piv[1]));s=pose.crisp(s,a);o=Image.new('RGBA',size);o.paste(s,(round(at[0]-120),round(at[1]-120)));return o
def full(path,n,o=60,mace=True):
    g=G[n];q=g['q'];raw=Image.open(path).convert('RGBA');im=Image.new('RGBA',(256+2*o,256+o));im.paste(raw,(o,o));k=NUDGE.get('/'.join(Path(path).with_suffix('').parts[-2:]),{});mx,my=k.get('m',(0,0));hx,hy=k.get('h',(0,0))
    halo,mc,hand=(Image.open(f'parts/{x}.png').convert('RGBA') for x in('halo','mace','hand'));A=pose.A;ang=pose.ang
    ha=ang(q['NECK'],q['RIGHT EAR'])-ang(A['NECK'],A['RIGHT EAR']);hd=pose.rot((115-A['RIGHT EAR'][0],119-A['RIGHT EAR'][1]),ha)
    out=turned(halo,(40,40),(q['RIGHT EAR'][0]+hd[0]+o+hx,q['RIGHT EAR'][1]+hd[1]+o+hy),ha,im.size);a=g['a'];P=lambda p:(p[0]+o+mx,p[1]+o+my)
    row=94 if g['two'] else 88;L,R=P(g['LEFT']),P(g['RIGHT'])
    if g['back']: L=(q['NECK'][0]-2+o,q['NECK'][1]+46+o)
    m=turned(mc,(16,row),L,a-90,im.size);far_back=g['back'] or n.startswith('run') or n in('castUp','cast','grabReach','dash','buttWind')
    if far_back: out.alpha_composite(m)
    out.alpha_composite(im)
    if g['back']: return out
    if far_back: # the end he holds comes in front of the body again when the fist is in front of it
        e=mc.copy();e.paste((0,0,0,0),(0,0,33,row-16))
        if n.startswith('run') or n in('dash','buttWind'): out.alpha_composite(turned(e,(16,row),L,a-90,im.size))
    else: out.alpha_composite(m)
    def close(at,S): # wrist on the forearm's side
        e=q[S+' ELBOW'];e=(e[0]+o+mx,e[1]+o+my);t=math.radians(a);side=(e[0]-at[0])*math.sin(t)+(e[1]-at[1])*math.cos(t);h=hand if side<0 else hand.transpose(Image.FLIP_LEFT_RIGHT)
        out.alpha_composite(turned(h,(10 if side<0 else 6,7),at,a-90,im.size))
    if not(far_back and n in('castUp','cast','grabReach')): close(L,'LEFT')
    if g['two'] or n in SHOW:
        k=Image.new('L',im.size,0);d=ImageDraw.Draw(k);O=lambda s:(q[s][0]+o,q[s][1]+o);w=O('RIGHT ARM');el=O('RIGHT ELBOW');r=10
        d.line([el,w],fill=255,width=12)
        if n in SHOW: d.line([O('RIGHT SHOULDER'),el],fill=255,width=12);x,y=R[0]-mx,R[1]-my;d.ellipse((x-r,y-r,x+r,y+r),fill=255)
        z=im.copy();z.putalpha(Image.composite(im.getchannel('A'),Image.new('L',im.size,0),k));out.alpha_composite(z)
    if g['two']: close(R,'RIGHT')
    return out
if __name__=='__main__':
    fs=[p for c in sys.argv[2:] for p in sorted(glob.glob(f'clips/{c}/*.png'))];W=7;w,h=376,316;s=Image.new('RGB',(W*w,-(-len(fs)//W)*h),(112,117,132));d=ImageDraw.Draw(s)
    for i,p in enumerate(fs): im=full(p,Path(p).stem[3:]);x,y=i%W*w,i//W*h;s.paste(im,(x,y),im);d.text((x+4,y+2),Path(p).parent.name+' '+Path(p).stem,fill='white',font_size=17)
    s.save(sys.argv[1])
