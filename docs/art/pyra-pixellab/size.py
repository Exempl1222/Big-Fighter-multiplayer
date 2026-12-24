"""Body size of every pose skeleton against the base: torso (neck to mid-hip), leg (hip-knee-ankle, longer one), head (neck to nose).
Foreshortening only shortens a bone, so the body scale is read from the longest reliable parts."""
import json,sys,math
def parts(k):
    p={q['label']:(q['x']*256,q['y']*256) for q in k};d=lambda a,b:math.dist(p[a],p[b])
    hip=tuple((a+b)/2 for a,b in zip(p['LEFT HIP'],p['RIGHT HIP']));t=math.dist(p['NECK'],hip)
    l=[d(s+' HIP',s+' KNEE')+d(s+' KNEE',s+' LEG') for s in('LEFT','RIGHT')]
    a=[d(s+' SHOULDER',s+' ELBOW')+d(s+' ELBOW',s+' ARM') for s in('LEFT','RIGHT')]
    return t,max(l),d('NECK','NOSE'),max(a)
if __name__=='__main__':
    kp=json.load(open(sys.argv[1]));b=parts(kp['anchor']);print('anchor px: torso %.0f leg %.0f head %.0f arm %.0f'%b)
    for n in kp:
        r=[x/y for x,y in zip(parts(kp[n]),b)];print(f'{n:14s} torso {r[0]:.2f} leg {r[1]:.2f} head {r[2]:.2f} arm {r[3]:.2f}')
