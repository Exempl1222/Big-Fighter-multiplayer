"""picks/, cyc/ and shield/ -> assets/vendor/pixellab-pyra/ and her PACKS entry in tools/build_frames_pixellab.py. Run from this folder."""
import json,math,numpy as np
from pathlib import Path
from PIL import Image
R=Path(__file__).resolve().parents[3];V=R/'assets/vendor/pixellab-pyra';V.mkdir(exist_ok=True)
P=json.load(open('picks.json'));kp=json.load(open('kp.json'));gk=json.load(open('glide_kp.json'))
def despeck(im,k=5):
    """Drop loose specks: opaque blobs of up to k px."""
    a=np.array(im);m=a[...,3]>0;seen=~m
    for s in zip(*np.nonzero(m)):
        if seen[s]: continue
        b,t=[],[s];seen[s]=True
        while t:
            y,x=t.pop();b.append((y,x))
            for q in((y+i,x+j) for i in(-1,0,1) for j in(-1,0,1)):
                if 0<=q[0]<m.shape[0] and 0<=q[1]<m.shape[1] and not seen[q]: seen[q]=True;t.append(q)
        if len(b)<=k: a[tuple(np.array(b).T)]=0
    return Image.fromarray(a)
save=lambda im,n: (im if n.startswith('shield') else despeck(im)).save(V/f'{n}.png')
for n in P: save(Image.open(f'picks/{n}.png').convert('RGBA'),f'{n}_1')
for i in range(1,7): save(Image.open(f'picks/idle{i}.png').convert('RGBA'),f'idle_{i}')
for i in range(1,9):
    save(Image.open(f'cyc/slow{i}.png').convert('RGBA'),f'glide_{i}');save(Image.open(f'cyc/fast{i}.png').convert('RGBA'),f'fast_{i}')
# shield: 168 px art, the lens made see-through so her palms and face stay readable; raise = the hold grown from its centre
CX,CY,RX,RY=81,91,20,47;Y,X=np.mgrid[:168,:168];TILT=.13
lens=(((X-CX)-TILT*(CY-Y))/RX)**2+((Y-CY)/RY)**2<=1
def ward(im,a=95):
    m=np.array(im.convert('RGBA'));m[lens&(m[...,3]>0),3]=a;return Image.fromarray(m)
for i in range(4): save(ward(Image.open(f'shield/hold_{i}.png')),f'shieldHold_{i+1}')
for i in(1,2,3): save(ward(Image.open(f'shield/impact_{i}.png'),190 if i==1 else 120),f'shieldHit_{i}')
h=ward(Image.open('shield/hold_0.png'))
for i,k in((1,.45),(2,.8)):
    z=h.resize((round(168*k),round(168*k)),0);o=Image.new('RGBA',(168,168));o.paste(z,(round(CX-CX*k),round(CY-CY*k)));save(o,f'shieldUp_{i}')
import flame
for n,im in flame.flames().items(): im.save(V/f'{n}.png')
# grips: the hand further forward, along the forearm; none on the floor, in the tuck or where she holds her head
NO={'fallBack','lying','getup1','getup2','getup3','tuck','handsToHead','spreadArms'}
STRIKE={'windPalm','cast','pushPalms','throwRelease','grabReach','flameLash','flameSweep','lunge','dash','dive','punchHit','slashWide','palmDown','pushGather'}
g={}
def grip(n,k,deg=None,side=None):
    q={z['label']:(z['x']*256,z['y']*256) for z in k};side=side or max(('RIGHT','LEFT'),key=lambda s:q[s+' ARM'][0])
    e,w=q[side+' ELBOW'],q[side+' ARM'];d=math.dist(e,w) or 1;u=((w[0]-e[0])/d,(w[1]-e[1])/d);a=round(math.degrees(math.atan2(-u[1],u[0])))
    g[n]=[round(w[0]+u[0]*7,1),round(w[1]+u[1]*7,1),deg if deg is not None else max(-60,min(100,a)) if n in STRIKE else 65]
for n in P:
    if n not in NO: grip(n,kp[n],side='RIGHT' if n in('slashWide','punchHit','throwRelease') else None)
SB,FB,IB=(0,-1,-2,-4,-4,-4,-2,-1),(0,0,-1,-2,-2,-2,-1,0),(0,1,3,3,2,1)
for i in range(6): g[f'idle{i+1}']=[153.0,144.0-IB[i],65]
fire={}
for i in range(8):
    g[f'glide{i+1}']=[166.0,139.0+SB[i],65];g[f'fast{i+1}']=[115.0,170.0+FB[i],160]
    fire[f'glide{i+1}']=[[167,136+SB[i],90]];fire[f'fast{i+1}']=[[104,173+FB[i],194],[133,207+FB[i],222]]
own=[n for n in P if n not in('tuck','jumpRise','jumpApex','jumpFall','getup1','getup2','getup3','defendRaise','defendHold','defendImpact')]
wrap=lambda L,ind,k=8:(',\n'+' '*ind).join(', '.join(L[i:i+k]) for i in range(0,len(L),k));Q=lambda L:[repr(x) for x in L]
e=f"""    'pyra': {{
        # floats: poses set by angle on the base's own bones (docs/art/pyra-pixellab/pose.py), glides from glide.py (owner-approved)
        'hover': 18,
        'frames': {{
            **{{f'idle{{i}}': f'idle_{{i}}' for i in range(1, 7)}},
            **{{f'glide{{i}}': f'glide_{{i}}' for i in range(1, 9)}},
            **{{f'fast{{i}}': f'fast_{{i}}' for i in range(1, 9)}},
            **{{n: f'{{n}}_1' for n in (
                {wrap(Q([n for n in P if n!='tuck']),16)})}},
        }},
        'grips': {{
            {wrap([f'{k!r}: {v}' for k,v in g.items()],12,5)},
        }},
        # hands the game sets alight: vendor canvas px and the way the flame blows (degrees: 0 forward, 90 up); the grip hand first
        'fire': {{
            {wrap([f'{k!r}: {v}' for k,v in fire.items()],12,4)},
        }},
        # effect sprites drawn over a pose, 168 px art laid on the vendor canvas at this corner
        'fx': {{'at': [99, 48], 'frames': {{
            **{{f'shieldUp{{i}}': f'shieldUp_{{i}}' for i in (1, 2)}}, **{{f'shieldHold{{i}}': f'shieldHold_{{i}}' for i in range(1, 5)}},
            **{{f'shieldHit{{i}}': f'shieldHit_{{i}}' for i in (1, 2, 3)}},
        }}}},
        # her hand fire: upright flames, anchored at the bottom centre (docs/art/pyra-pixellab/flame.py)
        'flames': {{'flame': [f'flame_{{i}}' for i in range(1, 5)], 'jet': [f'jet_{{i}}' for i in range(1, 5)]}},
        'roll_from': 'tuck_1',
        'poses': {{
            'idle': {{'frame': 'idle1', 'cycle': {{'frames': [f'idle{{i}}' for i in range(1, 7)], 'ticks': 6, 'bob': 0}}}},
            # glides are timed: nothing touches the floor, so there is no stride to match
            **{{p: {{'frame': 'glide1', 'cycle': {{'frames': [f'glide{{i}}' for i in range(1, 9)], 'ticks': 4, 'bob': 0}}}} for p in ('walk1', 'walk2')}},
            **{{p: {{'frame': 'fast1', 'cycle': {{'frames': [f'fast{{i}}' for i in range(1, 9)], 'ticks': 3, 'bob': 0}}}} for p in ('run1', 'run2')}},
            'jump': {{'frame': 'jumpApex'}}, 'jump:rise': {{'frame': 'jumpRise'}}, 'jump:fall': {{'frame': 'jumpFall'}},
            'getUp:rise': {{'frame': 'getup1', 'cycle': {{'frames': ['getup1', 'getup2', 'getup3'], 'ticks': 3, 'bob': 0, 'once': True}}}},
            'defend': {{'frame': 'defendRaise', 'cycle': {{'frames': ['defendRaise', 'defendHold'], 'ticks': 3, 'bob': 0, 'once': True}},
                       'over': {{'intro': ['shieldUp1', 'shieldUp2'], 'frames': [f'shieldHold{{i}}' for i in range(1, 5)], 'ticks': 3}}}},
            'defend:hit': {{'frame': 'defendImpact', 'over': {{'intro': ['shieldHit1', 'shieldHit2', 'shieldHit3'], 'frames': ['shieldHold1'], 'ticks': 1}}}},
            **{{p: {{'frame': p}} for p in (
                {wrap(Q(own),16)})}},
        }},
        'todo': [],
    }},
"""
p=R/'tools/build_frames_pixellab.py';s=p.read_text()
if "    'pyra': {" in s: a=s.index("    'pyra': {");s=s[:a]+s[s.index("    'tide': {"):]
s=s.replace("    'tide': {",e+"    'tide': {",1);p.write_text(s)
