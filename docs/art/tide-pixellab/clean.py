"""Free pixel clean-ups on the picks (run after pick.py): defend's near hand, loose bits, and a sole outline."""
import glob,numpy as np
from PIL import Image
L=lambda k:np.array(Image.open(f'picks/{k}.png').convert('RGBA'))
S=lambda k,a:Image.fromarray(a).save(f'picks/{k}.png')
a=L('defend');h=a[112:131,162:175].copy();b=a.copy()
b[122:133,157:162][b[122:133,157:162][...,0]>120]=0          # old fist: skin only, right of the chin
m=h[...,3]>0;t=b[115:134,152:165];t[m]=h[m]                    # front palm, 10 px back
m=a[112:131,162:175,3]>0;b[112:131,162:175][m]=a[112:131,162:175][m]  # front hand stays on top
S('defend',b)
a=L('throwRelease');r=a[133:170,85:123];rgb=r[...,:3].astype(int);g=(rgb.max(-1)-rgb.min(-1)<22)&(rgb.max(-1)>70);r[g]=0;S('throwRelease',a)
a=L('fallBack');a[166:175,82:92]=0;a[162:175,88:92]=0;S('fallBack',a)
a=L('lying');a[170:221,68:88]=0;a[170:216,88:104]=0;S('lying',a)
def sole(a):
    if a[247,:,3].any() and not a[248:,:,3].any():
        c=(a[247,:,3]>128);a[247,c,:3]=(18,16,30)
    return a
if __name__=='__main__':
    for p in glob.glob('picks/*.png'): Image.fromarray(sole(np.array(Image.open(p).convert('RGBA')))).save(p)
    s=Image.new('RGB',(2100,460),(110,120,130))
    for i,k in enumerate(['throwRelease','fallBack','lying','defend','idle']):
        im=Image.open(f'picks/{k}.png');b=im.getbbox();c=im.crop(b);z=min(410/c.width,440/c.height);c=c.resize((int(c.width*z),int(c.height*z)),0);s.paste(c,(i*420,10),c)
    s.save('clean_out.png')
