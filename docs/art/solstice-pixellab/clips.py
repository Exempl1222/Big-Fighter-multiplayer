"""Solstice pose clips: python3 clips.py <clip>:<seed> ...  (4 generations per 15 frames). Clips are listed in C."""
import sys,json,time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
kp=json.load(open('kp.json'));FKP=json.load(open('anchor_fire_kp.json'));DESC=open('desc.txt').read().strip()
C={ # stage 3. The stage 1 test clips (test, fire) were sent from base/anchor_bright.png and base/anchor_fire.png
'ice':(3,'armoured warrior in martial arts poses, open hands, both feet on the ground','solsticeFrostWind,solsticeFrostWind,solsticeFrostJab,pushPalms,pushPalms,pushGather,pushGather,windPalm,windPalm,solsticeRimeSpikes,castUp,castUp,punchHit,punchWind'),
'low':(3,'armoured warrior in low deep crouching martial arts poses, open hands','recoverLow,recoverLow,solsticeRimeGather,solsticeRimeGather,groundRaise,groundRaise,lunge,dash,dash,slashWide,slashWide,getup3,crouch,crouch'),
'body':(3,'armoured warrior in martial arts poses, open hands, both feet on the ground','recoverHigh,recoverHigh,solsticeEmberWind,solsticeEmberWind,powerFlex,powerFlex,armsRaised,armsRaised,solsticeMeltdown,solsticeMeltdown,hurt,hurt,hurt'),
'air':(3,'armoured warrior jumping through the air, open hands','jumpRise,jumpRise,jumpApex,jumpApex,jumpFall,jumpFall,solsticeDiveWind,solsticeDiveWind,dive,dive'),
'ground':(3,'knocked down backwards, then pushing herself up from the floor','fallBack,fallBack,getup1,getup1,getup2,getup2'),
'lying':(3,'knocked out, lying flat on her back on the floor, face up','fallBack,lying,lying'),
'tuck':(3,'curled up into a tight ball, somersault, arms round her shins','crouch,tuck,tuck'),
'idle':(3,'standing in a poised guard, breathing calmly','idle4,idle1,idle2,idle3,idle4,idle1'),
'fireA':(3,'armoured warrior fighting with her burnt orange far arm, open palms, both feet on the ground','solsticeEmberCross,cast,cast,uppercutHit,uppercutHit,solsticeAshPillar,solsticeAshPillar,powerBurst,powerBurst,recoverRaise,defend,defend,defendHit,defendHit'),
'fireB':(3,'armoured warrior fighting with her burnt orange far arm, open palms, both feet on the ground','solsticeEquinoxHold,solsticeEquinoxHold,risingSpin,risingSpin,solsticeThermalWind,solsticeThermalWind,solsticeRoar,solsticeRoar,spreadArms,spreadArms,handsToHead,handsToHead,throwRelease,throwRelease'),
'fireC':(3,'armoured warrior lunging forward low with her burnt orange far arm, open hands','solsticeFlareLunge,solsticeFlareLunge,sweepKick,sweepKick,solsticeFlareStep,solsticeFlareStep,solsticeEmberDive,solsticeEmberDive'),
'carry':(3,'armoured warrior fighting with her burnt orange far arm, open palms, both feet on the ground','uppercutHit,holdOverhead,holdOverhead'),
'up':(3,'armoured warrior rising from the floor, far arm and far leg burnt orange, near arm and near leg blue','crouch,getup3,getup3,getup2,getup2,getup1,getup1'),
'lying2':(3,'lying flat on her back on the floor, face up, one hand resting on her belly','fallBack,getup1,lying,lying,lying'),
'body2':(3,'armoured warrior in martial arts poses, open hands, both feet on the ground','recoverHigh,recoverHigh,punchWind,punchWind,armsRaised,holdOverhead,holdOverhead'),
'dive2':(3,'armoured warrior diving forward through the air, her burnt orange far arm stretched ahead, near leg blue, far leg orange','solsticeFlareLunge,solsticeFlareStep,solsticeEmberDive,solsticeEmberDive,solsticeEmberDive'),
# fix pass
'palm':(3,'armoured warrior casting with her burnt orange far arm, wide open hand with spread fingers, both feet on the ground','solsticeEmberCross,cast,cast,solsticeAshPillar,solsticeAshPillar,powerBurst,powerBurst,uppercutHit,uppercutHit,recoverRaise,solsticeEquinoxHold,solsticeEquinoxHold'),
'kneel':(3,'armoured warrior kneeling and crouching low, open hands, front foot flat on the ground','crouch,crouch,getup3,getup3,solsticeRimeGather,solsticeRimeGather,solsticeRimeGather,solsticeRoar,solsticeRoar,solsticeRoar'),
'rise':(3,'armoured warrior getting up from the floor, far arm and far leg burnt orange, near arm and near leg blue','crouch,getup3,getup2,getup2,getup1,getup1,getup1'),
'low3':(3,'armoured warrior crouching low, her blue near hand pressed flat on the ground, then curling into a tight ball hugging her shins','crouch,getup3,solsticeRimeGather,solsticeRimeGather,solsticeRimeGather,tuck,tuck,tuck'),
'roll':(3,'crouching down into a small tight ball, head tucked, knees against her chest, far leg burnt orange, near leg blue','crouch,getup3,tuck,tuck,tuck'),
}
FIRE={'fireA','fireB','fireC','carry','dive2','palm'} # clips that start from the frame with the far arm forward in orange
# stage 6: walk and run. 7 and 8 first as a warm-up, then 1 to 8. _flank = her fire side, started from the colour-swapped anchors (swap.py)
START={'walk':('anchor.png','anchor'),'run':('anchor.png','anchor'),'walk_flank':('flank.png','anchor'),'run_flank':('flank.png','anchor')}
CYC=[7,8,1,2,3,4,5,6,7,8]
for _k in START:
    _p=Path(f'cyc/{_k}_kp.json')
    if _p.exists():
        for _i,_f in enumerate(json.load(open(_p))): kp[f'{_k}{_i+1}']=_f
    C[_k]=(6,'walking forward, tall and unhurried' if 'walk' in _k else 'running forward fast, leaning into it',','.join(f'{_k}{n}' for n in CYC))
# the 7 fire-side poses with no colour-swap twin (flankpose.py)
if Path('kp_flank.json').exists(): kp.update(json.load(open('kp_flank.json')))
START.update(flankA=('flank.png','anchor'),flankB=('flank.png','anchor'))
C['flankA']=(6,'armoured warrior in martial arts poses, open hands, her blue far arm reaching','flank_ThermalWind,flank_ThermalWind,flank_recoverRaise,flank_recoverRaise,flank_powerBurst,flank_powerBurst,flank_pushGather,flank_pushGather,flank_pushGather')
C['flankB']=(6,'armoured warrior crouching, lunging and leaping, open hands, her blue far palm pressed on the ground','flank_FlareStep,flank_FlareStep,flank_RimeGather,flank_RimeGather,flank_RimeGather,flank_DiveWind,flank_DiveWind')
FLANK=DESC.replace('near arm and near leg in deep steel-blue plate armour, far arm and far leg in burnt orange plate armour, short pleated armoured skirt blue in front and orange behind','near arm and near leg in burnt orange plate armour, far arm and far leg in deep steel-blue plate armour, short pleated armoured skirt orange in front and blue behind')
assert FLANK!=DESC
def run(j):
    c,seed=j;stage,act,fr=C[c];desc=FLANK if 'flank' in c else DESC;fr=fr.split(',');img,k0=START.get(c,('anchor_fire.png','fire') if c in FIRE else ('anchor.png','anchor'));k0=FKP if k0=='fire' else kp['anchor']
    for t in range(20):
        r=pl.call('POST','/animate-with-skeleton-v3',{'description':desc,'action':act,'direction':'east','view':'side','first_frame':pl.b64(img),'first_frame_keypoints':k0,'keypoints':[kp[f] for f in fr],'seed':seed})
        if 'background_job_id' in r: break
        if r.get('_error')!=429: return j,r
        time.sleep(10)
    x=pl.wait(r['background_job_id'],every=5)
    if x['status']!='completed': return j,str(x)[:400]
    d=Path(f'clips/{c}_s{seed}');d.mkdir(parents=True,exist_ok=True)
    for i,(n,im) in enumerate(zip(fr,x['last_response']['images'])): pl.save(im,d/f'{i:02d}_{n}.png')
    open('ledger.jsonl','a').write(json.dumps({'stage':stage,'what':f'clip {c} seed {seed}','job':r['background_job_id'],'usage':x['usage']})+'\n')
    return j,x['usage']['generations']
if __name__=='__main__':
    js=[(c,int(s)) for c,s in (a.split(':') for a in sys.argv[1:])]
    with ThreadPoolExecutor(6) as e:
        for z in e.map(run,js): print(z,flush=True)
