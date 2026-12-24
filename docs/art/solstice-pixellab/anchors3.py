"""Tone 3 starting images: anchor.png (ice arm leads) and anchor_fire.png (fire arm leads, with her own open palm recoloured onto it). Free."""
import json, math
from PIL import Image, ImageDraw
from firearm import paint
from tone import tone
import pose
A = Image.open('base/anchor_bright.png').convert('RGBA'); C = Image.open('base/anchor_fire.png').convert('RGBA')
C.paste((0, 0, 0, 0), (179, 108, 256, 142))
C.putalpha(C.getchannel('A').point(lambda v: 255 if v >= 128 else 0))
tone(A, 'deep', 'dark', (126.5, 106, 6.5, 11)).save('anchor.png'); tone(C, 'deep', 'dark', (137, 107, 7.5, 11)).save('anchor_fire.png')
# open palm: the spread ice hand of the stage 3 hurt frame, painted orange, on the wrist (stage 3 fix pass; before it the hand was half closed and every pose copied that)
D = Image.open('anchor_fire.png'); H = Image.open('clips/body_s32/12_hurt.png').convert('RGBA'); k = {q['label']: (round(q['x'] * 256), round(q['y'] * 256)) for q in json.load(open('kp.json'))['hurt']}
x, y = k['RIGHT ARM']; h = H.crop((x - 1, y - 16, x + 22, y + 16)); h = paint(h, [[(0, 0), (99, 0), (99, 99), (0, 99)]]); h.putalpha(h.getchannel('A').point(lambda v: 255 if v >= 128 else 0))
D.alpha_composite(tone(h, 'deep', 'dark', (-99, -99, 1, 1)), (177, 111)); D.save('anchor_fire.png')
pose.UA = pose.FA = 25; json.dump(pose.solve('solsticeEmberCross', pose.SPEC['solsticeEmberCross']), open('anchor_fire_kp.json', 'w'))  # the arm length that frame was drawn with
