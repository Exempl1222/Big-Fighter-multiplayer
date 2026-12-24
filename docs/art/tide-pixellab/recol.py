import numpy as np,colorsys
from PIL import Image
a=np.array(Image.open('base/orig3_256.png').convert('RGBA'));o=a.copy()
for y in range(256):
    if y>=225: break   # boots stay dark
    for x in range(256):
        r,g,b,al=a[y,x]
        if al<9: continue
        h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255)
        if .56<h<.70 and s>.45 and v>.22:
            v2=min(1,v*1.5+.02);s2=s*.95;h2=.585
            o[y,x,:3]=[round(c*255) for c in colorsys.hsv_to_rgb(h2,s2,v2)]
Image.fromarray(o).save('base/orig3b_256.png')
