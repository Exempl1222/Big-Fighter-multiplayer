"""Malcor pose clips: python3 clips.py <clip>:<seed> ... (3 generations up to 14 frames, 4 for 15). Staff = two extra joints on the far (LEFT) hand."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
from prop_clip import PARENT
kp={**json.load(open('kp.json')),**json.load(open('kp3.json'))} # kp3 = the poses that passed the body mechanics check
DESC=("tall heavy king in black plate armour with gold trim, black hood with gold edge and violet lining, smooth gold face mask in profile, raised gold ribs on the breastplate, long pleated black armoured skirt with gold hem, black armoured boots, "
"long black cape with gold brocade border behind him, both black gauntlets clenched tight in gripping fists, empty hands, no weapon, bare hood with nothing on top")
C={'oneA':(1,'armoured king striking with heavy arm swings, clenched empty fists, both feet on the ground','jabWind,jabWind,jab,jab,backhand,backhand,riseHit,riseHit,swingWind,swingWind,drive,drive,exile,exile'),
'twoA':(1,'armoured king with both clenched fists together in front of him, swinging both arms in huge crushing overhead blows, empty hands','smashWind,smashWind,smash,smash,collapseWind,collapseWind,collapseHit,collapseHit,collapseRest,gravemark,gravemark,exileWind,dive,dive'),
'upB':(3,'armoured king fighting in a heavy guard, clenched empty fists, both feet on the ground','idle2,idle3,idle4,defend,defendHit,hurt,hurt,recoverHigh,recoverRaise,recoverLow,smashMid,driveMid,exileMid,stepStrike'),
'handB':(3,'armoured king casting a spell with one open commanding hand, fingers spread wide, the other fist clenched','castUp,castUp,cast,cast,decreeWind,decree,roarWind,roar,roar,grabReach,grabReach,palmPull,itemWind,itemHit'),
'lowB':(3,'armoured king low to the ground on bent legs, clenched empty fists','crouch,crouch,stepGather,dash,dash,lunge,lunge,exileWind,exileWind,gravemarkWind,gravemarkWind,collapseMid,collapseHit,collapseRest'),
'airB':(3,'armoured king jumping and lifting, both arms moving, empty hands','jumpRise,jumpApex,jumpApex,jumpFall,diveWind,diveWind,holdOverhead,throwRelease,throwRelease,handsToHead,handsToHead,spreadArms,spreadArms,itemSlash'),
'downB':(3,'armoured king knocked down, falling on his back and slowly pushing himself up','fallBack,fallBack,getup1,getup1,getup2,getup2,getup3'),
'lieB':(3,'armoured king knocked down, lying flat on his back','fallBack,lying,lying'),
'rollB':(3,'armoured king curled into a tight ball, doing a forward roll on the ground, cape wrapped around him','tuck1,tuck1,tuck2,tuck2,tuck3,tuck3,tuck4,tuck4,tuck5,tuck5'),
'offC':(3,'armoured king striking with his free hand, a straight punch and an open-handed backhand slap, the other arm hanging low behind him','jabWind,jabWind,jab,jab,backWind,backWind,backhand,backhand,recoverOff,recoverOff,hurt,hurt'),
'offD':(3,'armoured king slapping backhanded with an open hand, arm swept across his chest then whipped straight out, standing tall, the other arm hanging low behind him','backWind,backWind,backhand,backhand,recoverOff,recoverOff'),
'batC':(3,'armoured king swinging a heavy bat with both fists stacked together, both hands gripping the same spot, both feet on the ground','smashWind,smashWind,smashMid,smashMid,smash,smash,recoverLow,swingWind,swingWind,driveMid,drive,drive,stepStrike,stepStrike'),
'batD':(3,'armoured king low on bent legs, swinging a heavy bat with both fists stacked together, both hands gripping the same spot','exileWind,exileWind,exileMid,exile,exile,gravemarkWind,gravemark,gravemark,stepGather,collapseMid,collapseHit,collapseHit,collapseRest,collapseRest'),
'batE':(3,'armoured king raising both fists stacked together high overhead, cape flaring, long pleated skirt with bright gold hem','collapseWind,collapseWind,defend,defend,defendHit,diveWind,diveWind,dive,dive,jumpRise,jumpRise,jumpApex,jumpApex,lunge'),
'handC':(3,'armoured king casting a spell with one open commanding hand, fingers spread wide, the other fist clenched','castUp,castUp,palmPull,palmPull,decree,decree,roarWind,roarWind,fallBack,fallBack'),
'rollC':(3,'armoured king curled into a tight ball hugging his knees, doing a forward roll on the ground, cape with gold border wrapped around him','tuck1,tuck1,tuck2,tuck2,tuck3,tuck3,tuck4,tuck4,tuck5,tuck5'),
'lightE':(3,'armoured king fighting, one fist held up in front of his chest, the other fist punching or guarding, both feet on the ground','jabWind,jabWind,jab,jab,buttWind,buttWind,butt,butt,recoverOff,recoverOff,hurt,hurt,riseHit,riseHit'),
'batF':(3,'armoured king swinging a heavy hammer with both fists stacked together, both feet on the ground','smashWind,smashWind,smashMid,smashMid,smash,smash,recoverLow,recoverLow,swingWind,swingWind,driveMid,driveMid,drive,drive'),
'batG':(3,'armoured king swinging a heavy hammer with both fists stacked together, both feet on the ground','exileWind,exileWind,exileMid,exileMid,exile,exile,gravemarkWind,gravemarkWind,gravemark,gravemark,stepGather,stepGather,stepStrike,stepStrike'),
'batH':(3,'armoured king raising both fists stacked together overhead and crushing down on one knee, cape flaring','collapseWind,collapseWind,collapseMid,collapseMid,collapseHit,collapseHit,collapseRest,collapseRest,defend,defend,defendHit,defendHit,lunge,lunge'),
'handE':(3,'armoured king casting a spell with one open commanding hand, fingers spread wide, the other fist clenched','castUp,castUp,cast,cast,grabReach,grabReach,decreeWind,decreeWind,roar,roar,jumpFall,jumpFall,recoverRaise,recoverRaise'),
'moveI':(3,'armoured king lunging and leaping, clenched empty fists, long cape trailing','recoverHigh,recoverHigh,dash,dash,itemHit,itemHit,itemSlash,itemSlash,diveWind,diveWind,dive,dive'),
'downE':(3,'armoured king knocked down on his back, one hand reaching down to the ground, pushing himself up','fallBack,fallBack,getup1,getup1'),
'batJ':(3,'armoured king with both clenched empty fists stacked together, swinging both arms in slow heavy blows, bare hands, cape flaring','smashWind,smashWind,smashMid,smashMid,smash,recoverLow,exileWind,exileMid,exile,gravemarkWind,gravemarkWind,gravemark,stepGather,stepStrike') # batF and batG said 'hammer' and got hammer heads painted in: never name a weapon
}
side=lambda n:'near' if n.startswith('RIGHT') else 'far' if n.startswith('LEFT') else 'mid'
NP=lambda k:[z for z in k if not z['label'].startswith('prop')] # no weapon joints: the mace is added by code
RIG=[{'name':n,'parent':p,'side':side(n),'estimate':n} for n,p in PARENT.items()]
def run(j):
    c,seed=j;stage,act,fr=C[c];fr=fr.split(',')
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':DESC.replace('both black gauntlets clenched tight in gripping fists, empty hands','black gauntlets, one fist clenched and the other hand open with fingers spread, empty hands') if c in('handB','handC','handE') else DESC,'action':act,'direction':'east','view':'side','first_frame':pl.b64('empty.png'),'first_frame_keypoints':NP(kp['anchor']),'keypoints':[NP(kp[n]) for n in fr],'rig':RIG,'template_id':'mannequin','seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    print(j,r['background_job_id'],flush=True);x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':stage,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])]
    with ThreadPoolExecutor(4) as e:
        for z in e.map(run,js): print(z,flush=True)
