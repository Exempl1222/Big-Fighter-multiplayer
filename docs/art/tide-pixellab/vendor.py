import json,math,glob,numpy as np
from pathlib import Path
from PIL import Image
from clean_sole import sole
R=Path('/home/user/Big-Fighter-multiplayer');V=R/'assets/vendor/pixellab-tide';V.mkdir(exist_ok=True)
P=json.load(open('picks.json'));kp=json.load(open('kp.json'));kp['idle']=kp['anchor']
kp['wallRaise'],kp['palmPull']=kp['wallRaiseNew'],kp['palmPullNew']
for n in list(kp):
    if n.endswith('Fix'): kp[n[:-3]]=kp[n]
for n in ['idle',*P]: Image.open(f'picks/{n}.png').convert('RGBA').save(V/f'{n}_1.png')
for c in('walk','run'):
    f=json.load(open(f'gait/{c}_kp.json'))
    for i in range(1,9):
        Image.fromarray(sole(np.array(Image.open(f'cyc/{c}_s{dict(walk=5,run=7)[c]}/{c}_{i}.png').convert('RGBA')))).save(V/f'{c}_{i}.png');kp[f'{c}{i}']=f[i-1]
STRIKE={'waveSweep','ribbonPush','lunge','grabReach','pushPalms','throwRelease','punchHit','slashWide','dive','sweepKick','palmPull','pushGather','kneel'}
NO={'tideKick','fallBack','lying','getup1','getup2','getup3','tuck','spreadArms','handsToHead'}
g={}
for n in ['idle',*P,*[f'{c}{i}' for c in('walk','run') for i in range(1,9)]]:
    if n in NO: continue
    q={k['label']:(k['x']*256,k['y']*256) for k in kp[n]}
    side='RIGHT' if n in('punchHit','slashWide','throwRelease','jumpRise') else 'LEFT'   # the near arm leads here
    e,w=q[side+' ELBOW'],q[side+' ARM'];d=math.dist(e,w) or 1;u=((w[0]-e[0])/d,(w[1]-e[1])/d)
    a=round(math.degrees(math.atan2(-u[1],u[0])))
    deg=a if n in STRIKE else 35 if n.startswith('run') else 60 if n.startswith('walk') else 80 if n in('castUp','groundRaise','wallRaise','holdOverhead','defend','recoverRaise','punchWind') else 65
    g['idle1' if n=='idle' else n]=[round(w[0]+u[0]*7,1),round(w[1]+u[1]*7,1),max(-60,min(100,deg))]
json.dump(g,open('grips.json','w'))
it=[f"{k!r}: {v}" for k,v in g.items()];lines=[', '.join(it[i:i+5]) for i in range(0,len(it),5)]
own=[n for n in P if n not in('tuck','jumpRise','jumpApex','jumpFall','getup1','getup2','getup3')]
wrap=lambda L,ind:(',\n'+' '*ind).join(', '.join(map(repr,L[i:i+8])) for i in range(0,len(L),8))
e=f"""    'tide': {{
        # skeleton route: poses read from her Gemini frames (missing ones from Kael's), wallRaise and palmPull posed by angle (tools/pixellab/moves.py solver)
        'frames': {{
            'idle1': 'idle_1',
            **{{f'walk{{i}}': f'walk_{{i}}' for i in range(1, 9)}},
            **{{f'run{{i}}': f'run_{{i}}' for i in range(1, 9)}},
            **{{n: f'{{n}}_1' for n in (
                {wrap([n for n in P if n!='tuck'],16)})}},
        }},
        # leading hand per frame (vendor canvas px, degrees), from the skeletons that drew the frames; kicks and ground poses hold nothing
        'grips': {{
            {(','+chr(10)+'            ').join(lines)},
        }},
        'roll_from': 'tuck_1',
        'cycle_ground': True,
        'poses': {{
            'idle': {{'frame': 'idle1'}},
            'walk': ('walk', 8, 3, 0, 20.93), 'run': ('run', 8, 2, 0, 36.81),  # gait.py skeletons (owner-approved), bob baked into the frames
            'jump': {{'frame': 'jumpApex'}}, 'jump:rise': {{'frame': 'jumpRise'}}, 'jump:fall': {{'frame': 'jumpFall'}},
            'getUp:rise': {{'frame': 'getup1', 'cycle': {{'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}}}},
            **{{p: {{'frame': p}} for p in (
                {wrap(own,16)})}},
        }},
        'todo': [],
    }},
"""
p=R/'tools/build_frames_pixellab.py';s=p.read_text()
if "    'tide': {" in s:
    a=s.index("    'tide': {");b=s.index("    'vesh': {");s=s[:a]+e+s[b:]
else: s=s.replace("    'vesh': {",e+"    'vesh': {",1)
p.write_text(s)
