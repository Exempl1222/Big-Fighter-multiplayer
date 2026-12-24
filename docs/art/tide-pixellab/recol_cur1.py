import numpy as np,colorsys
from PIL import Image
a=np.array(Image.open('base/cur1_256.png').convert('RGBA'));o=a.copy()
for y,x in np.argwhere(a[...,3]>8):
    r,g,b=a[y,x,:3]/255.;h,s,v=colorsys.rgb_to_hsv(r,g,b)
    if .55<h<.72 and s>.45 and v>.25 and 110<y<222:   # tunic only: hair is darker, trim/ribbon/trousers paler
        o[y,x,:3]=[round(c*255) for c in colorsys.hsv_to_rgb(.582,min(1,s*1.12),min(1,v*1.13+.01))]
Image.fromarray(o).save('base/cur1b_256.png')
