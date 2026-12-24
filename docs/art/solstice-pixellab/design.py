"""Solstice stage 0: three design directions, several per job (one description per slot). Run: python3 design.py <round>"""
import sys, json, io, zipfile, base64, urllib.request, os
from pathlib import Path
R = Path(__file__).resolve().parents[3]; sys.path.insert(0, str(R / 'tools/pixellab'))
import pl
os.chdir(Path(__file__).resolve().parent)
COMMON = ("One full-body fighting game character per image, strict side view facing right, face in profile looking right, head to boots fully visible, "
 "tall athletic adult woman, standing on both feet in a calm fighting stance, both hands empty and open, near arm reaching forward, far arm lower. "
 "Bold dark outline, crisp pixel art, same drawing style and body proportions as the reference. No magic, no glow, no sparks, no effects, no weapon, no ground, no shadow.")
A = ("Tall woman warrior in strict side view facing right with a huge windswept mane of hair: short white frosted spikes over the brow turning into a long thick coral and deep orange mane swept far behind her back. "
 "Sleeveless high-collared fighting coat, pale frost blue at the chest and front, melting into ember red at the back with one long split coat tail trailing behind. Near arm wrapped in pale ice-blue cloth, far arm wrapped in dark red cloth, white fitted trousers, dark boots, thin gold belt.")
B = ("Tall woman in strict side view facing right wearing cracked porcelain armour, her head covered by a smooth white half-mask and hood, with a big spiked sunburst crest standing behind her head, copper sun rays at the back and pale ice spikes at the front. "
 "Fitted plate armour with one hard vertical seam: front half white and glacier blue porcelain, back half black and copper-red porcelain with orange cracks. Near arm in blue-white plate, far arm in copper-red plate, short pleated armoured skirt, plated boots.")
C = ("Tall broad-shouldered woman knight in strict side view facing right, bare stern face, short jagged chin-length hair, ash-white at the front and dark crimson at the back. "
 "One massive jagged pale-blue crystal pauldron and heavy crystal gauntlet on the near arm, the far arm bare and dark with a ragged scorched crimson half-cape hanging from the far shoulder behind her. Dark charcoal fitted bodysuit, wide gold thorn belt, torn knee-length skirt panels, blue in front and red behind, heavy greaves.")
C2 = ("Tall woman temple dancer fighter in strict side view facing right, hair pulled into two tall curved horn-like loops, front loop frost white, back loop ember orange. "
 "Wide square hanging sleeves, the near sleeve ice blue with white trim, the far sleeve burnt orange with dark ragged edge, cropped wrap top, broad dark sash with a gold clasp, loose ankle-tied trousers, blue at the front leg and red at the back leg, bare feet with ankle wraps.")
TAIL = ('Full body from head to feet, calm fighting stance on both feet, near arm reaching forward with an open empty hand, far arm lower with an open empty hand, unarmed. Bold dark outline, crisp pixel art, no magic, no glow, no effects, no ground.')
ROUNDS = {'r1': [A, B, C, C2]}

def go(name):
    r = pl.call('POST', '/create-1-direction-object', {'description': COMMON, 'view': 'sidescroller',
        'style_images': [pl.b64('design/style.png')], 'item_descriptions': [d + ' ' + TAIL for d in ROUNDS[name]]})
    print({k: v for k, v in r.items() if k != 'images'})
    if '_error' in r: return
    open('jobs.log', 'a').write(json.dumps([name, r]) + '\n')
    x = pl.wait(r['background_job_id'])
    print(x['status'], x.get('usage'), str(x.get('last_response'))[:300])
    open('ledger.jsonl', 'a').write(json.dumps({'stage': 0, 'what': 'design ' + name, 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    s = pl.call('POST', f"/objects/{r['object_id']}/select-frames", {'indices': list(range(len(ROUNDS[name])))})
    print(str(s)[:800])
    for i, o in enumerate(s['created_object_ids']):
        rq = urllib.request.Request(f'{pl.BASE}/objects/{o}/spritesheet', headers={'Authorization': 'Bearer x'})
        z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(rq, timeout=120).read()))
        n = [x for x in z.namelist() if x.endswith('.png')]; print(o, z.namelist()); open(f'design/{name}_{i}.png', 'wb').write(z.read(n[0]))
    open('jobs.log', 'a').write(json.dumps([name, s]) + '\n')
go(sys.argv[1])
