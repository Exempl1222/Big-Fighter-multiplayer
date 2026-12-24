"""The four ice clusters of Ice Pillars (15 generations). Run from the repo root; writes /tmp/s0..s3.png."""
import sys,json
sys.path.insert(0,'tools/pixellab');import pl
from PIL import Image
R=''
im=Image.open(R+'assets/vendor/pixellab-tide/idle_1.png').convert('RGBA');im=im.crop(im.getbbox());c=Image.new('RGBA',(168,168));c.paste(im,((168-im.width)//2,168-im.height));c.save('/tmp/style.png')
d=("Ice bending attack: a cluster of jagged ice shards erupting violently out of the ground and thrusting diagonally up and to the RIGHT, side view. "
"All shards lean hard to the right at 30 to 60 degrees, like a frozen wave lunging forward. Uneven: one long dominant spear-like shard, several shorter broken ones of different lengths and angles, "
"small low splinters trailing off at the lower left, crushed ice and frost at the base. Flat bottom edge on the ground. Sharp faceted crystal, deep blue shadows, pale cyan faces, white edges, bold dark blue outline. "
"Asymmetric, not a crown, not upright, no character, no ground, no glow.")
q={'description':d,'image_size':{'width':168,'height':168},'no_background':True,'seed':71,'style_image':{'image':pl.b64('/tmp/style.png'),'size':{'width':168,'height':168}},
'style_options':{'color_palette':False,'outline':True,'detail':True,'shading':True}}
r=pl.call('POST','/generate-image-v2',q);print(str(r)[:500])
if 'background_job_id' in r:
  x=pl.wait(r['background_job_id'],every=4);print(x.get('status'),x.get('usage'))
  for i,m in enumerate((x.get('last_response')or{}).get('images',[])): pl.save(m,f'/tmp/s{i}.png');print(i)
