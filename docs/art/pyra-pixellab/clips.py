"""Pose clips: python3 clips.py <clip>:<seed> ...  (4 generations per 15 frames). Clips are listed in C."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
kp={**json.load(open('kp.json')),**json.load(open('glide_kp.json'))};DESC=open('desc.txt').read().strip()
PALM='floating fire mage casting spells with open palms, hovering above the ground'
C={
'palms':(2,PALM,'recoverHigh,windPalm,windPalm,cast,cast,recoverRaise,pushGather,pushPalms,pushPalms,throwRelease,defendRaise,defendHold,defendHold,defendImpact'),
'raise':(2,PALM,'orbHold,orbHold,orbHold,handsToHead,spreadArms,groundRaise,groundRaise,castUp,castUp,powerBurst,powerBurst,holdOverhead,holdOverhead'),
'low':(2,'floating fire mage hovering low, open palms','recoverLow,recoverLow,palmDown,palmDown,grabReach,grabReach,hurt,hurt,crouch,crouch,kneel,kneel,powerFlex,powerFlex'),
'fly':(2,'fire mage flying forward low and fast, open palms, legs trailing behind','lunge,lunge,dash,dash,flameLash,flameLash,flameSweep,flameSweep,dive,dive'),
'air':(2,'fire mage floating weightless in the air, open palms','jumpRise,jumpRise,jumpApex,jumpApex,jumpFall,jumpFall,getup3,getup3'),
'item':(2,'hovering, swinging with closed loose fists, empty hands','slashWide,slashWide,punchWind,punchWind,punchHit,punchHit'),
'ground':(2,'knocked backwards through the air, then floating back up from the ground','fallBack,fallBack,getup1,getup1,getup2,getup2'),
'lying':(2,'knocked down, lying flat on her back','fallBack,lying,lying'),
'tuck':(2,'curled up into a tight ball, somersault, arms round her shins','powerFlex,tuck,tuck'),
'fixpose':(3,'floating mage, calm open hands, then arms crossed over her chest gathering power, then struck hard with her head snapped back in pain','handsToHead,handsToHead,recoverRaise,recoverRaise,defendRaise,defendRaise,powerFlex,powerFlex,powerFlex,hurt,hurt,hurt,hurt'),
'fixdive':(3,'mage flying head first, one arm stretched ahead with an open palm, the other arm swept back','dive,dive,dive,dive'),
'fixlying':(3,'knocked out, lying flat on her back on the floor, coat flat beneath her','fallBack,lying,lying,lying'),
'fixtuck':(3,'curled up into a tight ball, arms wrapped round her shins, face visible in profile','crouch,tuck,tuck,tuck'),
'slowglide':(5,'hovering forward slowly, body held still, one open palm held up in front, coat hem and hair rippling in the breeze','slow7,slow8,slow1,slow2,slow3,slow4,slow5,slow6,slow7,slow8,powerFlex,powerFlex,powerFlex'),
'fastglide':(5,'flying forward at high speed, both arms swept back with open palms facing behind, hair and coat streaming straight back in the wind','fast7,fast8,fast1,fast2,fast3,fast4,fast5,fast6,fast7,fast8'),
'idle':(2,'hovering calmly in place, coat hem and hair rippling gently','idle4,idle1,idle2,idle3,idle4,idle1'),
}
def run(j):
    c,seed=j;stage,act,fr=C[c];desc=open('desc_fist.txt').read().strip() if c=='item' else open('desc_fast.txt').read().strip() if c=='fastglide' else DESC;fr=fr.split(',')
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':desc,'action':act,'direction':'east','view':'side','first_frame':pl.b64('anchor.png'),'first_frame_keypoints':kp['anchor'],'keypoints':[kp[f] for f in fr],'seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    open('jobs.log','a').write(json.dumps([c,seed,r['background_job_id']])+'\n')
    x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':stage,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])]
    with ThreadPoolExecutor(8) as e:
        for z in e.map(run,js): print(z,flush=True)
