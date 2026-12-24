"""The three intro frames, finished: halo behind, one mace, a drawn grip. frame(name) on the 376x316 canvas of add3.full."""
import json
from PIL import Image,ImageDraw
import pose
G=json.load(open('cyc/throne_geo.json'));SRC={'throneSit':'clips/throne_s91/00_throneSit.png','throneRise':'clips/throne_s91/02_throneRise.png','throneTurn':'clips/throne_s91/04_turnStand.png'}
FIST={'throneSit':(159,186),'throneRise':(159,167),'throneTurn':(152,157)} # his closed mace hand as drawn, canvas px
HEAD={'throneSit':(119,140),'throneRise':(119,134),'throneTurn':(121,121)}
def frame(n,halo=None,o=60):
    im=Image.new('RGBA',(376,316));im.paste(Image.open(SRC[n]).convert('RGBA'),(o,o));out=Image.new('RGBA',im.size);h=halo or Image.open('parts/halo.png').convert('RGBA');x,y=HEAD[n]
    out.alpha_composite(h,(x+o-40,y+o-40));out.alpha_composite(im);m=Image.open('parts/mace.png').convert('RGBA');x,y=FIST[n];out.alpha_composite(m,(x+o-16,y+o-88));hand=Image.open('parts/hand.png').convert('RGBA');out.alpha_composite(hand,(x+o-10,y+o-7));return out
if __name__=='__main__':
    import sys;T=Image.open(sys.argv[1]).convert('RGBA');W=Image.new('RGBA',(3*620+620,600),(58,54,72,255))
    k=2;z=.789*k
    for i,n in enumerate(SRC):
        im=frame(n);W.alpha_composite(im.resize((376*2,316*2),0).crop((60,60,680,632)),(i*620,0))
    t=T.resize((288*k,271*k),0);W.alpha_composite(t,(3*620+22,40));im=frame('throneSit');im=im.resize((round(376*z),round(316*z)),0);W.alpha_composite(im,(3*620+22+143*k-round((60+119.5)*z),40+176*k-round(308*z)));W.convert('RGB').save(sys.argv[2])
