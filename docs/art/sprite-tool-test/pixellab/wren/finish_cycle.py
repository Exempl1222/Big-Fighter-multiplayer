"""Walk frames: drop PixelLab's own string, draw ours behind the body (the bow is in the far hand)."""
import sys,json,math
sys.path.insert(0,'tools/pixellab')
import bowstring as B
from PIL import Image,ImageDraw
def finish(im,px):
    im=im.convert('RGBA');g=px['LEFT ARM'];o=im.copy();a=o.load()
    t,b=px[B.TOP],px[B.BOT];L=math.dist(t,b);ux,uy=(b[0]-t[0])/L,(b[1]-t[1])/L
    src=im.load();op=lambda x,y:0<=x<256 and 0<=y<256 and src[x,y][3]>0
    # his string = thin opaque pixels near the tip to tip line: the 5x5 around them is mostly empty
    for y in range(256):
        for x in range(256):
            if not op(x,y): continue
            s=(x-t[0])*ux+(y-t[1])*uy;d=abs((x-t[0])*uy-(y-t[1])*ux)
            if 5<s<L-5 and d<9 and sum(op(x+i,y+j) for i in range(-2,3) for j in range(-2,3))<=9: a[x,y]=(0,0,0,0)
    tt,ok1=B.find(o,t,g);bb,ok2=B.find(o,b,g)
    lay=Image.new('RGBA',o.size);ImageDraw.Draw(lay).line([tuple(tt),tuple(bb)],fill=B.STRING);lay.alpha_composite(o);return lay,ok1,ok2,tt,bb
if __name__=='__main__':
    P=json.load(open('/tmp/claude-0/s/293247903121/scratchpad/g4/walk_px.json'));fr=[]
    for i in range(8):
        im,*r=finish(Image.open(f'/tmp/claude-0/s/293247903121/scratchpad/g4/walk/walk{i+1}_s31.png'),P[f'walk{i+1}']);im.save(f'/tmp/claude-0/s/293247903121/scratchpad/g4/walk/walk{i+1}.png');fr.append(im);print(i+1,r)
    c=Image.new('RGB',(4*480,2*430),(200,204,210))
    for i,f in enumerate(fr):
        z=f.crop((25,95,185,238+0)).resize((480,429),0);c.paste(z,(i%4*480,i//4*430),z)
    c.save('/tmp/claude-0/s/293247903121/scratchpad/g4/walkfix.png')
    G=[]
    for i,f in enumerate(fr*4):   # scrolls at the no-skate speed
        q=Image.new('RGB',(720,256),(150,170,150));d=ImageDraw.Draw(q)
        for m in range(0,720,40): d.line([(m,250),(m,255)],fill=(90,110,90))
        d.line([(0,249),(720,249)],fill=(90,110,90));q.paste(f,(int(-30+i*18),0),f);G.append(q.resize((1440,512),0))
    G[0].save('/tmp/claude-0/s/293247903121/scratchpad/g4/walk.gif',save_all=True,append_images=G[1:],duration=84,loop=0)
    P=json.load(open('/tmp/claude-0/s/293247903121/scratchpad/g4/run_px.json'));fr=[]
    for i in range(8):
        im,*r=finish(Image.open(f'/tmp/claude-0/s/293247903121/scratchpad/g4/run/run{i+1}_s31.png'),P[f'run{i+1}']);im.save(f'/tmp/claude-0/s/293247903121/scratchpad/g4/run/run{i+1}.png');fr.append(im);print('run',i+1,r)
    c=Image.new('RGB',(4*480,2*400),(200,204,210))
    for i,f in enumerate(fr):
        z=f.crop((20,90,212,250)).resize((480,400),0);c.paste(z,(i%4*480,i//4*400),z)
    c.save('/tmp/claude-0/s/293247903121/scratchpad/g4/runfix.png')
