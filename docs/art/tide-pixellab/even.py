import json,sys
A=json.load(open('anchor_kp.json'));H=155
for k in('walk','run'):
    f=json.load(open(f'gait/{k}_kp.json'));g=[{q['label']:q['x']*256 for q in x} for x in f]
    d=[abs(x['LEFT LEG']-x['RIGHT LEG']) for x in g]
    print(k,'feet apart per frame',[round(v) for v in d],'| step A %.1f px, step B %.1f px, gap %.0f%%'%(d[0],d[4],abs(d[0]-d[4])/max(d[0],d[4])*100))
