"""Her whole fire side -> picks_flank/<pose>.png: 50 poses by colour swap (often from the paired move of the other element), 7 drawn. phase2_both.png shows phase 2 (melt) on both sides."""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
import pick, pose
from phase2 import melt
from swaptest import flank, flank_im
S = 'solstice'
PAIR = {S+'FrostWind': S+'EmberWind', S+'FrostJab': S+'EmberCross', S+'EmberWind': S+'FrostWind', S+'EmberCross': S+'FrostJab', 'uppercutHit': S+'RimeSpikes', S+'RimeSpikes': 'uppercutHit', S+'AshPillar': 'castUp',
        'castUp': S+'AshPillar', S+'FlareLunge': 'pushPalms', 'pushPalms': S+'FlareLunge', S+'EmberDive': 'dive', 'sweepKick': 'groundRaise', 'groundRaise': 'sweepKick', 'windPalm': 'cast', 'cast': 'windPalm'}
OWN = {'pushGather': 'flankA_s39/08', S+'RimeGather': 'flankB_s39/04', S+'ThermalWind': 'flankA_s39/01', 'recoverRaise': 'flankA_s38/03', 'powerBurst': 'flankA_s39/05', S+'FlareStep': 'flankB_s39/01', S+'DiveWind': 'flankB_s39/06'}
def build():
    KF = json.load(open('kp_flank.json')); o = Path('picks_flank'); o.mkdir(exist_ok=True); out = {}
    for n in pose.all_():
        if n == 'anchor': continue
        if n in OWN:
            f, = Path('clips').glob(OWN[n] + '_*.png'); a = np.array(Image.open(f).convert('RGBA')); a[..., 3] = np.where(a[..., 3] >= 128, 255, 0); a[a[..., 3] == 0] = 0; im = Image.fromarray(a)
            if n == S + 'RimeGather':  # the raised arm is the fire one
                p = {q['label']: (q['x'] * 256, q['y'] * 256) for q in KF['flank_RimeGather']}; m = Image.new('L', (256, 256)); d = ImageDraw.Draw(m); d.polygon([(60, 100), (112, 100), (134, 146), (126, 172), (90, 156)], fill=255); im = pick.recolour(im, m)
        elif n == 'dive':  # the other take, so the spear jump does not repeat the jump attack
            im = flank_im(Image.open('clips/air_s32/08_dive.png'), json.load(open('kp.json'))['dive'])
        else: im = flank(PAIR.get(n, n))
        a = np.array(im); a[..., 3] = np.where(a[..., 3] >= 128, 255, 0); a[a[..., 3] == 0] = 0; im = Image.fromarray(a); im.save(o / f'{n}.png'); out[n] = im
    return out
def sheet(D, name, C=10, W=230, bg=(108, 118, 128)):
    s = Image.new('RGB', (C * W, -(-len(D) // C) * W), bg); d = ImageDraw.Draw(s)
    for i, (n, im) in enumerate(D.items()): x, y = i % C * W, i // C * W; a = im.resize((W, W), Image.LANCZOS); d.line([(x, y + 248 * W // 256), (x + W, y + 248 * W // 256)], fill=(70, 78, 86)); s.paste(a, (x, y), a); d.text((x + 4, y + 2), pose.NAME.get(n, n), fill='white', font_size=15)
    s.save(name)
if __name__ == '__main__':
    F = build(); sheet(F, 'flank_poses.png'); print(len(F), 'fire-side poses,', len(OWN), 'drawn')
    show = ['idle1', S+'FrostJab', S+'EmberCross', 'pushGather', S+'RimeGather', 'powerBurst', S+'Meltdown', 'hurt']; D = {}
    for n in show:
        for t, im in ((n, Image.open(f'picks/{n}.png').convert('RGBA')), (n + ' ice side, phase 2', melt(Image.open(f'picks/{n}.png').convert('RGBA'))), (n + ' fire side', F[n]), (n + ' fire side, phase 2', melt(F[n]))): D[t] = im
    sheet({t: im for k in range(4) for t, im in list(D.items())[k::4]}, 'phase2_both.png', C=8, W=290)
