"""Finished frames -> assets/vendor/pixellab-solstice/: <pose>_1.png, <walk|run>_<n>.png, the fire side as flank_*, her hand flames, and hands.json
(grip and lit hands per frame, read off the skeletons: near hand first, it holds picked-up items; a far hand hidden behind her is left out)."""
import json, math, shutil
from pathlib import Path
import numpy as np
from PIL import Image
from flankset import OWN, PAIR
V = Path('../../../assets/vendor/pixellab-solstice'); shutil.rmtree(V, ignore_errors=True); V.mkdir(parents=True)
KP, KF = json.load(open('kp.json')), json.load(open('kp_flank.json')); G, F = {}, {}
STRIKE = {'punchHit', 'lunge', 'dive', 'slashWide', 'throwRelease', 'solsticeFrostJab', 'solsticeFlareLunge', 'solsticeEmberDive', 'pushPalms', 'sweepKick'}
NOFIRE = {'tuck', 'lying'}
# where the art's hands are, read off the frames, when PixelLab bent an arm another way than the skeleton (the run's glow sat on her elbow): near, far
AT = {'run1': ((106, 167), (134.5, 164)), 'run2': ((90, 160), (151, 146)), 'run3': ((77, 160), (155, 142)), 'run4': ((75, 148), (156, 135.5)),
      'run5': ((81.5, 162.5), (154.5, 144.5)), 'run6': ((94, 162.5), (148, 151)), 'run7': ((111, 169.5), None), 'run8': ((110, 164.5), None)}
AT.update({f'{n}_flank': v for n, v in list(AT.items())}); AT['solsticeDiveWind_flank'] = ((168, 134), (109, 102))
HIDDEN = {f'idle{i}_flank' for i in range(1, 5)} | {'solsticeThermalWind_flank', 'powerFlex_flank', 'solsticeFrostJab', 'solsticeEmberCross_flank', 'punchWind', 'punchWind_flank', 'handsToHead_flank'}  # far hand behind her, whatever `seen` says
def seen(file, x, y, e):  # is the far hand itself on show here, or hidden behind her? (most pixels round the point in its own colour)
    a = np.array(Image.open(V / f'{file}.png').convert('RGBA')).astype(int)[round(y) - 4:round(y) + 5, round(x) - 4:round(x) + 5].reshape(-1, 4); a = a[a[:, 3] > 128]
    w = a[:, 0] > a[:, 2] + 12; return len(a) > 25 and (w if e == 'ember' else ~w).mean() > .6
def hands(name, file, kp, flank, back=False):
    p = {q['label']: (q['x'] * 256, q['y'] * 256) for q in kp}; el = ('ember', 'ice') if flank else ('ice', 'ember'); out = []
    for s in ('RIGHT', 'LEFT'):
        (ex, ey), (wx, wy) = p[f'{s} ELBOW'], p[f'{s} ARM']; n = math.hypot(wx - ex, wy - ey) or 1; out.append((wx + 5 * (wx - ex) / n, wy + 5 * (wy - ey) / n, math.degrees(math.atan2(ey - wy, wx - ex))))
    base = name.removesuffix('_flank')
    if base in NOFIRE: return
    at = AT.get(name); out = [(*(at[i] if at and at[i] else q[:2]), q[2]) for i, q in enumerate(out)]
    x, y, a = out[0]; G[name] = [round(x, 1), round(y, 1), round(a) if base in STRIKE else 65]
    F[name] = [[round(x, 1), round(y, 1), 160 if back else 90, e] for i, ((x, y, _), e) in enumerate(zip(out, el)) if i == 0 or (at[1] is not None if at else name not in HIDDEN and seen(file, x, y, e))]
for f in sorted(Path('picks').glob('*.png')):
    n = f.stem; k = n if n[:4] != 'idle' else f'idle{n[4:]}'
    file = f'idle_{n[4:]}' if n[:4] == 'idle' else f'{n}_1'
    shutil.copy(f, V / f'{file}.png'); shutil.copy(f'picks_flank/{n}.png', V / f'flank_{file}.png'); hands(n, file, KP[k], False)
    hands(f'{n}_flank', f'flank_{file}', KF['flank_' + n.replace('solstice', '')] if n in OWN else KP[PAIR.get(n, k)], True)
for c in ('walk', 'run'):
    for i, q in enumerate(json.load(open(f'cyc/{c}_kp.json')), 1):
        shutil.copy(f'cyc/{c}{i}.png', V / f'{c}_{i}.png'); shutil.copy(f'cyc/{c}_flank{i}.png', V / f'flank_{c}_{i}.png'); hands(f'{c}{i}', f'{c}_{i}', q, False, c == 'run'); hands(f'{c}{i}_flank', f'flank_{c}_{i}', q, True, c == 'run')
for i in range(1, 5):  # Pyra's hand flame (green), turned ember by brightness
    a = np.array(Image.open(f'../../../assets/vendor/pixellab-pyra/flame_{i}.png').convert('RGBA')); l = a[..., :3] @ np.array([.3, .59, .11])
    for k, v in enumerate(((90, 214, 255, 255), (20, 70, 160, 246), (10, 16, 40, 200))): a[..., k] = np.where(a[..., 3] > 0, np.interp(l, (0, 90, 165, 240), v), 0)
    Image.fromarray(a).save(V / f'flame_{i}.png')
(V / 'hands.json').write_text('{\n' + ',\n'.join(f' "{k}": {{\n' + ',\n'.join(f'  "{n}": {json.dumps(v)}' for n, v in d.items()) + '\n }' for k, d in (('grips', G), ('fire', F))) + '\n}\n')
print(len(list(V.iterdir())), 'files')
