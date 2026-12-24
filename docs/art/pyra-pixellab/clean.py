"""Free clean-ups on picks/: palms copied, lying lifted onto the floor line, idle loop (leaf cut off, 3 px hover bob)."""
import glob,numpy as np
from PIL import Image
import palm
CUT=113 # everything above the collar comes from the base: the text animation grew a leaf on her hair and shrank her head
BOB=(0,1,3,3,2,1)
def shift(im,dy): o=Image.new('RGBA',im.size);o.paste(im,(0,dy));return o
def run():
    p,(hx,hy)=palm.palm()
    for k,js in palm.JOBS.items():
        im=Image.open(f'picks/{k}.png').convert('RGBA')
        for b,_ in js: im.paste((0,0,0,0),b)
        for _,(x,y) in js: im.alpha_composite(Image.fromarray(p),(x-hx,y-hy))
        im.save(f'picks/{k}.png')
    l=Image.open('picks/lying.png').convert('RGBA');shift(l,249-l.getbbox()[3]).save('picks/lying.png')
    a=Image.open('anchor.png').convert('RGBA');F=sorted(glob.glob('clips/idletext_s41/*.png'))
    for i in range(6):
        im=Image.open(F[i]).convert('RGBA');im.paste((0,0,0,0),(0,0,256,CUT));im.paste(a.crop((0,0,256,CUT)),(0,0));shift(im,-BOB[i]).save(f'picks/idle{i+1}.png')
