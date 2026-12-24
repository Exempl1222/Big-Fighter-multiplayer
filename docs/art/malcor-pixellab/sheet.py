"""Contact sheet of clip frames with halo and mace added: python3 sheet.py <out.png> [raw]  (one column per frame, one row per seed)"""
import sys,glob,json,os
from pathlib import Path
from PIL import Image,ImageDraw
import pose
K=json.load(open('kp_px.json'));raw='raw' in sys.argv;clips=sorted({Path(d).name.split('_s')[0] for d in glob.glob('clips/*')},reverse=True)
def full(p,n,o=40):
    c=Image.new('RGBA',(256+2*o,256+o));c.paste(Image.open(p).convert('RGBA'),(o,o));return c if raw else pose.add(c,K[n],off=(o,o),fix='/'.join(Path(p).with_suffix('').parts[-2:]))
if __name__=='__main__':
    for c in clips:
        ds=sorted(glob.glob(f'clips/{c}_s*'));fs=[sorted(glob.glob(d+'/*.png')) for d in ds];n=len(fs[0]);w,h=336,300;W=7
        s=Image.new('RGB',(W*w,-(-n//W)*len(ds)*h),(112,117,132));d=ImageDraw.Draw(s)
        for r,f in enumerate(fs):
            for i,p in enumerate(f):
                nm=Path(p).stem[3:];x=i%W*w;y=(i//W*len(ds)+r)*h;im=full(p,nm);s.paste(im,(x,y),im);print(c,i,nm,*pose.add.info) if not raw else 0;d.text((x+4,y+2),f'{i} {nm} {ds[r][-3:]}',fill='white',font_size=17)
        s.save(sys.argv[1].replace('.png',f'_{c}.png'))
