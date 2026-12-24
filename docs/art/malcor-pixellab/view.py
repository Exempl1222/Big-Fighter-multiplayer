"""Contact sheet of finished clips with halo and mace: python3 view.py <out.png> <clip_seed> ..."""
import sys,glob
from pathlib import Path
from PIL import Image,ImageDraw
import sheet
fs=[p for c in sys.argv[2:] for p in sorted(glob.glob(f'clips/{c}/*.png'))];w,h=376,316;W=7
s=Image.new('RGB',(W*w,-(-len(fs)//W)*h),(112,117,132));d=ImageDraw.Draw(s)
for i,p in enumerate(fs):
    n=Path(p).stem[3:];im=sheet.full(p,n);x,y=i%W*w,i//W*h;s.paste(im,(x,y),im);d.text((x+4,y+2),f'{Path(p).parent.name} {Path(p).stem}',fill='white',font_size=17)
s.save(sys.argv[1])
