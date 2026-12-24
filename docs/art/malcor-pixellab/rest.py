"""Every other pose that holds the mace, same check as swings.py. python3 rest.py <sheet.png>"""
import sys,pickle
from concurrent.futures import ProcessPoolExecutor
from PIL import Image,ImageDraw
import swings
from swings import LG,P
d_=dict
R={
'hurt':P['hurt (gut)'],
'defendHit':d_(LG('defendHit'),t=106,yaw=15,L=(26,-14,0),a=94,two=1),
'recoverOff':d_(LG('recoverOff'),t=88,yaw=0,L=(28,-16,-10),a=84,R=(28,-18,16)),
'recoverHigh':d_(LG('recoverHigh'),t=84,yaw=10,L=(32,-24,-8),a=24,R=(-8,-46,20)),
'recoverRaise':d_(LG('recoverRaise'),t=92,yaw=10,L=(35,0,-8),a=66,R=(-8,-46,20)),
'dash':d_(LG('dash'),t=52,yaw=40,L=(18,-14,-6),a=128,R=(-22,-32,24)),
'stepGather':d_(LG('stepGather'),t=58,yaw=15,L=(16,-32,4),a=48,two=1),
'stepStrike':d_(LG('stepStrike'),t=64,yaw=-10,L=(38,-12,0),a=36,two=1),
'castUp':d_(LG('castUp'),t=98,yaw=20,L=(12,-14,-10),a=122,R=(20,28,16)),
'cast':d_(LG('cast'),t=84,yaw=-25,L=(10,-16,-14),a=120,R=(53,-2,8)),
'grabReach':d_(LG('grabReach'),t=64,yaw=-30,L=(8,-30,-16),a=112,R=(54,2,6)),
'palmPull':d_(LG('palmPull'),t=104,yaw=30,L=(28,-16,-10),a=80,R=(2,-20,26)),
'decreeWind':d_(LG('decreeWind'),t=98,yaw=15,L=(26,28,-8),a=98,R=(-8,-46,20)),
'decree':d_(LG('decree'),t=94,yaw=-5,L=(30,6,-12),a=88,R=(38,-16,12)),
'roarWind':d_(LG('roarWind'),t=64,yaw=20,L=(26,-26,-10),a=60,R=(4,-38,24)),
'roar':d_(LG('roar'),t=104,yaw=35,L=(34,20,-14),a=80,R=(-24,22,30)),
'crouch':d_(LG('crouch'),t=62,yaw=10,L=(28,-26,-8),a=68,R=(6,-42,20)),
'jumpRise':d_(LG('jumpRise'),t=84,yaw=10,L=(30,-14,-8),a=76,R=(-8,-44,22)),
'jumpApex':d_(LG('jumpApex'),t=76,yaw=10,L=(28,-20,-8),a=70,R=(-8,-42,24)),
'jumpFall':d_(LG('jumpFall'),t=92,yaw=20,L=(32,-2,-10),a=82,R=(-20,-38,28)),
'fallBack':d_(LG('fallBack'),t=92,yaw=15,L=(18,26,-8),a=72,R=(-12,-30,26)),
'getup1':d_(LG('getup1'),t=78,yaw=15,L=(34,-8,-8),a=40,R=(-20,-50,20)),
'getup2':d_(LG('getup2'),t=68,yaw=10,L=(30,-28,-8),a=72,R=(8,-40,20)),
'getup3':d_(LG('getup3'),t=66,yaw=10,L=(30,-26,-8),a=74,R=(6,-42,20)),
'itemWind':d_(LG('itemWind'),t=98,yaw=30,L=(28,-16,-10),a=82,R=(-20,-8,30)),
'itemHit':d_(LG('itemHit'),t=76,yaw=-30,L=(26,-20,-14),a=80,R=(53,-4,8)),
'itemSlash':d_(LG('itemSlash'),t=66,yaw=-30,L=(24,-24,-14),a=82,R=(46,-28,8)),
'handsToHead':d_(LG('handsToHead'),t=98,yaw=15,L=(28,-18,-10),a=84,R=(16,8,16)),
'holdOverhead':d_(LG('holdOverhead'),t=94,yaw=0,L=(6,44,-12),a=124,R=(2,44,12),back=1),
'throwRelease':d_(LG('throwRelease'),t=66,yaw=0,L=(46,6,-10),a=110,R=(48,-2,12),back=1),
'spreadArms':d_(LG('spreadArms'),t=92,yaw=0,L=(32,-12,-16),a=124,R=(32,-20,18),back=1),
}
if __name__=='__main__':
    with ProcessPoolExecutor() as ex: B=dict(ex.map(swings.tune,R.items()))
    pickle.dump(B,open('/tmp/claude-0/s/148456479969/scratchpad/m0/rest.pkl','wb'));print(sum(not b['bad'] for b in B.values()),'of',len(B),'pass');[print(n,b['bad']) for n,b in B.items() if b['bad']]
    for n,b in B.items(): print(n,[round(v) for v in b['L']],round(b['yaw']),round(b['a']),end='; ')
    w,h=360,300;c=7;W=Image.new('RGB',(c*w,-(-len(B)//c)*h),(112,117,132));dd=ImageDraw.Draw(W)
    for i,(n,b) in enumerate(B.items()): im=swings.draw(b,size=(430,340)).crop((20,30,20+w,330));x,y=i%c*w,i//c*h;W.paste(im,(x,y),im);dd.text((x+6,y+4),n+('  FAIL' if b['bad'] else ''),fill='white',font_size=20)
    W.save(sys.argv[1])
