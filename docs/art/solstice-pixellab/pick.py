"""Stage 3 picks -> picks/<pose>.png on the 256 canvas (feet y=248), with the free fixes: far hands and arms that came back blue painted orange."""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from tone import FIRE, FAT, ICE, AT
KP = json.load(open('kp.json')); P = lambda n: {q['label']: (q['x'] * 256, q['y'] * 256) for q in KP[n]}
S = 'solstice'
PICK = {
 'ice_s32': {1: S+'FrostWind', 2: S+'FrostJab', 4: 'pushPalms', 6: 'pushGather', 8: 'windPalm', 9: S+'RimeSpikes', 11: 'castUp', 12: 'punchHit'},
 'low_s32': {1: 'recoverLow', 5: 'groundRaise', 6: 'lunge', 8: 'dash', 10: 'slashWide'},
 'body_s32': {3: S+'EmberWind', 5: 'powerFlex', 9: S+'Meltdown', 12: 'hurt'},
 'air_s32': {1: 'jumpRise', 3: 'jumpApex', 5: 'jumpFall', 7: S+'DiveWind', 9: 'dive'},
 'ground_s32': {1: 'fallBack'}, 'idle_s32': {1: 'idle1', 2: 'idle2', 3: 'idle3', 4: 'idle4'},
 'fireA_s32': {11: 'defend', 12: 'defendHit'},
 'fireB_s32': {3: 'risingSpin', 5: S+'ThermalWind', 9: 'spreadArms', 11: 'handsToHead', 13: 'throwRelease'},
 'fireC_s32': {1: S+'FlareLunge', 3: 'sweepKick', 5: S+'FlareStep'},
 'body2_s33': {1: 'recoverHigh', 2: 'punchWind', 4: 'armsRaised', 6: 'holdOverhead'},
 'lying2_s33': {4: 'lying'}, 'dive2_s33': {4: S+'EmberDive'},
 # fix pass
 'palm_s35': {0: S+'EmberCross', 2: 'cast', 4: S+'AshPillar', 6: 'powerBurst', 8: 'uppercutHit', 9: 'recoverRaise', 11: S+'EquinoxHold'},
 'kneel_s35': {1: 'crouch', 3: 'getup3', 9: S+'Roar'}, 'rise_s34': {3: 'getup2', 6: 'getup1'}, 'low3_s36': {4: S+'RimeGather', 7: 'tuck'}}
# far-arm parts to paint orange: 'h' hand and forearm, 'u' upper arm and shoulder, 'l' far leg
PAINT = {S+'EmberWind': 'h', S+'Meltdown': 'h', 'hurt': 'h', 'holdOverhead': 'hu', S+'DiveWind': 'hu', 'slashWide': 'h', 'armsRaised': 'h', 'fallBack': 'h', 'punchWind': 'h', S+'RimeGather': 'h', S+'Roar': 'h', 'getup1': 'l'}
def capsule(d, a, b, w, f):
    d.line([a, b], fill=f, width=w); r = w / 2
    for c in (a, b): d.ellipse((c[0] - r, c[1] - r, c[0] + r, c[1] + r), fill=f)
def ext(a, b, n): L = math.dist(a, b); return (b[0] + (b[0] - a[0]) / L * n, b[1] + (b[1] - a[1]) / L * n)
def paint(im, p, what):
    m = Image.new('L', (256, 256)); d = ImageDraw.Draw(m); s, e, w = p['LEFT SHOULDER'], p['LEFT ELBOW'], p['LEFT ARM']
    if 'h' in what: capsule(d, e, w, 14, 255); capsule(d, w, ext(e, w, 11), 20, 255)
    if 'u' in what: capsule(d, s, e, 17, 255)
    if 'l' in what: h, k, f = p['LEFT HIP'], p['LEFT KNEE'], p['LEFT LEG']; d.line([ext(f, k, -9), ext(k, f, 18)], fill=255, width=30); return recolour(im, m)
    ns, ne, nw = p['RIGHT SHOULDER'], p['RIGHT ELBOW'], p['RIGHT ARM']  # the near arm is in front: never touched
    capsule(d, ns, ne, 13, 0); capsule(d, ne, ext(ne, nw, 12), 13, 0)
    return recolour(im, m)
def recolour(im, m, to='fire'):
    if to == 'ice':
        a = np.array(im); c = a[..., :3].astype(int); l = c @ np.array([.3, .59, .11]); sel = (np.array(m) > 0) & (a[..., 3] > 0) & (c[..., 0] > c[..., 2] + 4) & (l > 26)
        for k in range(3): a[..., k] = np.where(sel, np.interp(l * 1.25, AT, [q[k] for q in ICE['deep']]), a[..., k])
        return Image.fromarray(a)
    a = np.array(im); c = a[..., :3].astype(int); l = c @ np.array([.3, .59, .11]); sel = (np.array(m) > 0) & (a[..., 3] > 0) & (c[..., 2] >= c[..., 0] + 4) & (l > 26)
    for k in range(3): a[..., k] = np.where(sel, np.interp(l * 1.1, FAT, [q[k] for q in FIRE['dark']]), a[..., k])
    return Image.fromarray(a)
def build():
    o = Path('picks'); o.mkdir(exist_ok=True); done = {}
    for clip, m in PICK.items():
        for i, n in m.items():
            f, = Path('clips', clip).glob(f'{i:02d}_*.png'); im = Image.open(f).convert('RGBA')
            a = np.array(im); a[..., 3] = np.where(a[..., 3] >= 128, 255, 0); a[a[..., 3] == 0] = 0; im = Image.fromarray(a); p = P(n)
            if n in PAINT: im = paint(im, p, PAINT[n])
            if n == 'tuck':  # pale skin-coloured patch under the skirt -> dark underlayer
                a = np.array(im); c = a[..., :3].astype(int); a[(a[..., 3] > 0) & (c[..., 0] > 150) & (c[..., 2] > 90) & (c[..., 0] > c[..., 2] + 20) & (np.arange(256)[:, None] > 205), :3] = (24, 22, 36); im = Image.fromarray(a)
            if n == 'lying': im.paste((0, 0, 0, 0), (0, 248, 256, 256))  # crest rays cut at the floor
            im.save(o / f'{n}.png'); done[n] = str(f)
    json.dump(done, open('picks.json', 'w'), indent=1); print(len(done), 'picks; missing', set(KP) - set(done) - {'anchor'}); return done
if __name__ == '__main__':
    import pose
    build(); names = [n for n in pose.all_() if n != 'anchor']; C = 9; W = 300; T = 256
    s = Image.new('RGB', (C * W, -(-len(names) // C) * W), (108, 118, 128)); d = ImageDraw.Draw(s)
    for i, n in enumerate(names):
        x, y = i % C * W, i // C * W; a = Image.open(f'picks/{n}.png'); a = a.resize((W, W), Image.LANCZOS); d.line([(x, y + 248 * W // 256), (x + W, y + 248 * W // 256)], fill=(70, 78, 86)); s.paste(a, (x, y), a)
        d.text((x + 5, y + 3), pose.NAME.get(n, n), fill='white', font_size=19)
    s.save('stage3.png')
