"""The checked 3D poses (swings.py, rest.py) as PixelLab keypoints (kp3.json) and hand/mace geometry (geo3.json). Reads the two solved pickles."""
import pickle,json,sys,math
import numpy as np
sys.argv=['x'];import pose
D='/tmp/claude-0/s/148456479969/scratchpad/m0/';H=pickle.load(open(D+'swings.pkl','rb'));R=pickle.load(open(D+'rest.pkl','rb'))
M={'jab1 ready':'jabWind','jab2 HIT':'jab','butt1 ready':'buttWind','butt2 HIT':'butt','smash1 wind':'smashWind','smash2 hands lead':'smashMid','smash3 HIT':'smash','smash4 follow':'recoverLow','drive1 wind':'swingWind','drive2 hands lead':'driveMid','drive3 HIT':'drive','exile1 wind':'exileWind','exile2 lift':'exileMid','exile3 HIT':'exile','sweep1 wind':'gravemarkWind','sweep2 HIT':'gravemark','collapse1 wind':'collapseWind','collapse2 drop':'collapseMid','collapse3 HIT':'collapseHit','collapse4 spent':'collapseRest','dive1 wind':'diveWind','dive2 HIT':'dive','guard':'defend','rise HIT':'riseHit','run attack HIT':'lunge'}
K,G={},{}
for n,b in [(v,H[k]) for k,v in M.items()]+list(R.items()):
    q=dict(b['q']);g={'a':b['a'],'two':bool(b['two']),'back':bool(b['back'])}
    for S in('LEFT','RIGHT'):
        s,e,f,_=b['J'][S];w=e+(f-e)*(pose.FA/(pose.FA+pose.FIST))
        for l,v in(('SHOULDER',s),('ELBOW',e),('ARM',w)): q[f'{S} {l}']=(float(v[0]),float(-v[1]))
        g[S]=[float(f[0]),float(-f[1])]
    q={k:tuple(map(float,v)) for k,v in q.items() if not k.startswith('prop')}
    xs=[v[0] for v in q.values()];ys=[v[1] for v in q.values()]
    if min(xs)<4 or max(xs)>252 or min(ys)<4 or max(ys)>252: print('EDGE',n)
    g['q']=q;K[n]=pose.kp(q);G[n]=g
json.dump(K,open('kp3.json','w'));json.dump(G,open('geo3.json','w'));print(len(K),'poses')
