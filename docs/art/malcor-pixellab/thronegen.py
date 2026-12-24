"""Draw the approved throne poses from the front view (front.png). python3 thronegen.py <seed> (3 generations) | --dry <out.png>"""
import sys,json
from pathlib import Path
A=sys.argv[1:];import clips
from clips import pl,NP,RIG
from throne import P,solve,scr
import throne
from mech import V
f=Path('front_kp.json')
if not f.exists():
    r=pl.call('POST','/estimate-skeleton',{'image':pl.b64('front.png')});print(r.get('usage'));json.dump(r['keypoints'],open(f,'w'));open('ledger.jsonl','a').write(json.dumps({'stage':6,'what':'estimate front skeleton','usage':r.get('usage')})+'\n')
K0=json.load(open(f));mul=256 if max(abs(k['x']) for k in K0)<=2 else 1
Q0={k['label']:(k['x']*mul,k['y']*mul) for k in K0};Z={k['label']:k.get('z_index',0) for k in K0}
HEAD=('NOSE','LEFT EYE','RIGHT EYE','LEFT EAR','RIGHT EAR')
P['turnStand']=dict(hip=(0,73),t=91,foot=(4,13),L=(27,-22,-14),R=(4,-50,22),a=88)
ORD=['front','throneSit','throneSit','throneRise','throneRise','turnStand','turnStand'];FLOOR={'throneSit':239,'throneRise':241,'turnStand':246}
def kps(n):
    if n=='front': return dict(Q0),[]
    J,bad=solve(P[n]);throne.YAW=45 if n=='turnStand' else 0;o=(120,FLOOR[n]);q={k:scr(v,o) for k,v in J.items() if k not in('HEAD','LEFT FIST','RIGHT FIST')};drop={'throneSit':0,'throneRise':3,'turnStand':0}[n];sx=7 if n=='turnStand' else 0
    for h in HEAD: q[h]=(q['NECK'][0]+Q0[h][0]-Q0['NECK'][0]+sx,q['NECK'][1]+Q0[h][1]-Q0['NECK'][1]+drop)
    g={S:scr(J[S+' FIST'],o) for S in('LEFT','RIGHT')};return q,g
def out(q): return [{'label':k,'x':q[k][0]/256,'y':q[k][1]/256,'z_index':Z[k]} for k in Q0]
GEO={n:dict(zip(('q','g'),kps(n))) for n in dict.fromkeys(ORD)}
json.dump(GEO,open('cyc/throne_geo.json','w'))
if A and A[0]=='--dry':
    from PIL import Image,ImageDraw
    W=Image.new('RGB',(4*384,384),(112,117,132));d=ImageDraw.Draw(W);B=[('NECK','SHOULDER'),('SHOULDER','ELBOW'),('ELBOW','ARM'),('NECK','HIP'),('HIP','KNEE'),('KNEE','LEG')]
    for i,(n,g) in enumerate(GEO.items()):
        im=Image.open('front.png').convert('RGBA').resize((384,384),0)
        if n=='front': W.paste(im,(i*384,0),im)
        t=lambda k:(g['q'][k][0]*1.5+i*384,g['q'][k][1]*1.5)
        for s,c in(('RIGHT',(255,150,60)),('LEFT',(90,170,255))):
            for a,b in B: d.line([t('NECK' if a=='NECK' else f'{s} {a}'),t(f'{s} {b}')],fill=c,width=4)
        for h in HEAD: x,y=t(h);d.ellipse((x-3,y-3,x+3,y+3),fill='yellow')
        d.text((i*384+5,4),n,fill='white',font_size=18)
    W.save(A[1]);sys.exit()
seed=int(A[0]);D=clips.DESC.replace('smooth gold face mask in profile','smooth gold face mask facing the viewer').replace('both black gauntlets clenched tight in gripping fists','one black gauntlet clenched in a tight fist, the other resting palm down')
r=pl.call('POST','/animate-with-skeleton-v3',{'description':D,'action':'armoured king sitting upright with knees apart and lower legs straight down, then pushing himself up to stand, regal and slow, plain empty background','direction':'south','view':'side','first_frame':pl.b64('front.png'),'first_frame_keypoints':out(Q0),'keypoints':[out(GEO[n]['q']) for n in ORD[1:]],'rig':RIG,'template_id':'mannequin','seed':seed})
if 'background_job_id' not in r: print(r);sys.exit()
x=pl.wait(r['background_job_id'],every=5);print(x['status'],x.get('usage'))
p=Path(f'clips/throne_s{seed}');p.mkdir(exist_ok=True)
for i,(n,im) in enumerate(zip(ORD[1:],x['last_response']['images'])): pl.save(im,p/f'{i:02d}_{n}.png')
open('ledger.jsonl','a').write(json.dumps({'stage':6,'what':f'throne poses seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
