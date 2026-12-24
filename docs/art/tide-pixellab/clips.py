import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path('/home/user/Big-Fighter-multiplayer');sys.path.insert(0,str(R/'tools/pixellab'))
import pl
kp=json.load(open('kp.json'));DESC=open('desc.txt').read().strip()
C={
'palms':('calm flowing open-palm water healer movements','recoverHigh,recoverHigh,throwRelease,palmPull,palmPull,pushGather,pushPalms,pushPalms,wallRaise,wallRaise,groundRaise,groundRaise,castUp,castUp,recoverRaise'),
'low':('calm flowing low stances, open palms','waveSweep,waveSweep,recoverLow,grabReach,grabReach,ribbonPush,ribbonPush,dash,dash,lunge,lunge,kneel,kneel,sweepKick,sweepKick'),
'guard':('calm open-hand guard and strike','hurt,hurt,punchWind,punchWind,defend,defend,punchHit,punchHit,slashWide,slashWide,spreadArms,spreadArms,handsToHead,handsToHead,holdOverhead'),
'air':('jumping, airborne','jumpRise,jumpRise,jumpFall,jumpFall,jumpApex,jumpApex,dive,dive,tuck,tuck'),
'kick':('high front kick, leg stretched out','tideKick,tideKick,tideKick'),
'ground':('knocked down, then pushing herself up from the ground','fallBack,fallBack,getup1,getup1,getup2,getup2,getup3,getup3,crouch,crouch'),
'fixpalms':('calm flowing open-palm water healer movements','recoverHigh,pushGather,pushGather,wallRaiseNew,wallRaiseNew,wallRaiseNew,palmPullNew,palmPullNew,palmPullNew,defend,defend'),
'fixlow':('calm flowing low stances, open palms','lunge,dash,dash,dash,ribbonPush,ribbonPush,ribbonPush'),
'fixkick':('high front kick with open palms, hands flat','tideKick,tideKick,tideKick'),
'fixground':('sitting up and pushing herself up from the ground','getup3,getup2,getup2,getup1,getup1'),
'fixg2':('sitting on the ground pushing herself up with one open hand','getup2,getup2,getup2'),
'fixsize':('calm flowing open-palm water healer movements, face visible in profile','punchHitFix,punchHitFix,slashWideFix,slashWideFix,ribbonPushFix,ribbonPushFix,groundRaiseFix,groundRaiseFix,castUpFix,castUpFix,kneelFix,kneelFix,diveFix,diveFix'),
'fixkneel':('kneeling on one knee, calm, open palms','kneelFix,kneelFix,kneelFix'),
'lying':('knocked down, lying flat on her back','fallBack,lying,lying'),
}
def run(j):
    c,seed=j;act,fr=C[c];fr=fr.split(',')
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':DESC,'action':act,'direction':'east','view':'side','first_frame':pl.b64('anchor.png'),'first_frame_keypoints':kp['anchor'],'keypoints':[kp[f] for f in fr],'seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    open('jobs.log','a').write(json.dumps([c,seed,r['background_job_id']])+'\n')
    x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':2,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])] or [(c,s) for c in C for s in (32,33)]
    with ThreadPoolExecutor(8) as e:
        for z in e.map(run,js): print(z,flush=True)
