"""Tone 3 starting images: anchor.png (ice arm leads) and anchor_fire.png (fire arm leads, with her own open palm recoloured onto it). Free."""
import json, math
from PIL import Image, ImageDraw
from firearm import paint
from tone import tone
import pose
A = Image.open('base/anchor_bright.png').convert('RGBA'); C = Image.open('base/anchor_fire.png').convert('RGBA')
hand = Image.new('RGBA', (256, 256)); m = Image.new('L', (256, 256)); ImageDraw.Draw(m).polygon([(154, 106), (173, 106), (173, 119), (166, 124), (157, 121), (154, 118)], fill=255)
hand.paste(A, (0, 0), m); hand = paint(hand, [[(0, 0), (255, 0), (255, 255), (0, 255)]])
C.paste((0, 0, 0, 0), (179, 110, 256, 140)); h = hand.crop(hand.getbbox()); C.alpha_composite(h, (177, 131 - h.height))
C.putalpha(C.getchannel('A').point(lambda v: 255 if v >= 128 else 0))
tone(A, 'deep', 'dark', (126.5, 106, 6.5, 11)).save('anchor.png'); tone(C, 'deep', 'dark', (137, 107, 7.5, 11)).save('anchor_fire.png')
pose.UA = pose.FA = 25; json.dump(pose.solve('solsticeEmberCross', pose.SPEC['solsticeEmberCross']), open('anchor_fire_kp.json', 'w'))  # the arm length that frame was drawn with
