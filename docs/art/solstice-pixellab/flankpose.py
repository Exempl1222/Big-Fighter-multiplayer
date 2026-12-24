"""Skeletons of the poses her fire side cannot get by colour swap: the same pose with the arms traded (near = fire, far = ice). -> kp_flank.json"""
import json, sys
import pose
S = pose.SPEC; D = {}
def trade(name, **k):
    n = name
    s = dict(S[n]); s['n'], s['f'] = s['f'], s['n']; s.pop('tw', None); s.update(k); D['flank_' + n.replace('solstice', '')] = pose.solve('flank_' + n, s)
trade('pushGather', tw=1, f=(150, 128), n=(-112, -50))            # Rime Lock tell: the ice hand high behind the crest, clear of the mask
trade('solsticeRimeGather', tw=-.9, fix=(('RIGHT', ' LEG', 237, -8), ('LEFT', ' ARM', 237, -26)), f=(0, 0))  # Rime Ring tell: ice palm on the floor, fire arm high behind
trade('solsticeThermalWind'); trade('recoverRaise'); trade('powerBurst'); trade('solsticeFlareStep'); trade('solsticeDiveWind')
json.dump(D, open('kp_flank.json', 'w'))
if __name__ == '__main__':
    from PIL import Image, ImageDraw
    W = Image.new('RGB', (len(D) * 330, 340), (108, 118, 128)); d = ImageDraw.Draw(W)
    for i, (n, k) in enumerate(D.items()): W.paste(pose.dummy(k, flank=True).resize((330, 330)), (i * 330, 10)); d.text((i * 330 + 5, 2), n, fill='white', font_size=20)
    W.save(sys.argv[1])
