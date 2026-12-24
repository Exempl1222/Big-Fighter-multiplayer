"""Enemies stage 0: design directions, 4 figures a call (15 generations). python3 design.py <round> --send. Without --send it only prints prompt lengths."""
import io, json, sys, urllib.request, zipfile
from pathlib import Path
from PIL import Image
H = Path(__file__).resolve().parent
R = H.parents[2]
sys.path.insert(0, str(R / 'tools/pixellab'))
import pl

COMMON = ("One full-body rank-and-file enemy soldier per image, standing, strict side view facing right, only one shoulder visible, head in exact profile looking right, "
"head to boots fully inside the frame with a margin, realistic proportions about 7 heads tall. A nameless foot soldier of a dark king, plain and simple, not a hero and not a boss: few large shapes, "
"one strong clear outline, one big accent colour. Clothes and armour in MID-TONE greys and colours, never solid black, with a light edge along the back and shoulders so the shape reads on a dark background. "
"Hands are closed empty fists holding nothing. Bold dark outline, crisp detailed pixel art. No weapon, no crown, no halo, no fire, no glow, no smoke, no sparks, no magic effects, no ground, no shadow, no text.")
A = "Army of dull iron and tarnished gold: "
B = "Townspeople taken by the dark king, each with the same smooth blank tarnished gold mask covering the whole face, seen in profile: "
ROUNDS = {
 'a': [
  A + "THE SCRAPPER: scrawny hungry street thug, badly hunched forward with knees bent, long thin bare arms hanging low in front with rag-wrapped fists. A cracked half mask of tarnished gold covers only the upper face, bare chin and jaw below. Shaved head, torn BONE-coloured sleeveless tunic with ragged hem, bone wrappings on arms and shins, one small dented iron plate strapped on the shoulder, bare toes.",
  A + "THE BRUISER: huge wide slow brute, top-heavy, enormous round shoulders and thick arms, small head sunk between the shoulders, short thick legs planted wide, big fists at waist height. Blank tarnished gold mask, bald head. RUST-orange heavy leather vest and apron, thick iron collar, iron bracers, iron belt.",
  A + "THE DUELIST: slim upright proud fencer, straight back, feet in a narrow stance, near fist held forward at waist height, far fist behind the hip. Smooth closed iron helmet with a tarnished gold face mask and a tall thin fin crest on top. STEEL-BLUE quilted jacket, short half cape hanging from the shoulder to the waist, grey breeches, iron greaves.",
  A + "THE LANCER: very tall straight-backed heavy soldier in near-full grey iron plate with tarnished gold edges, tall pointed cone helmet with a tarnished gold face mask, one big shoulder plate, long VIOLET tabard to the knees. Both closed fists held in front of the body, one at chest height and one at hip height, as if around a long upright pole.",
 ],
 'b': [
  B + "THE SCRAPPER: scrawny street boxer, badly hunched forward with knees bent, long thin arms, both big rag-wrapped fists raised in front of the chest. Pointed ragged hood whose long torn tail hangs down the back, faded BRICK-RED torn short tunic with a jagged hem, bare thin shins, wrapped feet.",
  B + "THE BRUISER: huge wide dock porter, top-heavy like an upside-down triangle, giant hunched back and shoulders, small masked head pushed low in front of the chest, short bow legs, enormous fists hanging to the knees. A thick wooden yoke with rope strapped across the back of the shoulders, OCHRE-yellow heavy work vest, bare thick arms, rolled trousers.",
  B + "THE DUELIST: slim very upright swordless fencing master, chin high, near fist held forward at waist height, far fist resting behind the lower back. Hair tied in one long thin braid flying out behind, high stiff collar, pale BONE-WHITE fitted long-tailed coat ending in two sharp points behind the knees, dark grey breeches, tall boots.",
  B + "THE LANCER: very tall lean gate guard, straight-backed, wide flat round iron brim helmet like a dish above the gold mask, large rectangular plate on the shoulder, long straight TEAL coat to the shins with iron scales. Both closed fists held in front of the body, one at chest height and one at hip height, as if around a long upright pole.",
 ],
 'c': [
  A + "THE LOOKOUT: light wiry scout, slightly crouched, front arm stretched straight forward at shoulder height with a closed fist, back fist near the chest. Pointed MOSS-GREEN hood over a tarnished gold face mask, short moss-green shoulder cape, grey padded jacket, iron bracers and iron knee plates, tall bundle of plain sticks in a tube on the back.",
  B + "THE LOOKOUT: light small person hidden under a very wide shaggy MOSS-GREEN cloak of layered leaves and rags, shaped like a wide triangle from the pointed hood to the knees, thin legs in wrapped boots below, front arm stretched straight forward at shoulder height out of the cloak with a closed fist.",
  B + "THE LOOKOUT: light small person crouched low on bent knees, big round straw-coloured bundle on the back wider than the body, PLUM-purple headscarf with two long loose ends, plum short jacket, tight grey trousers, wrapped feet, front arm stretched straight forward at shoulder height with a closed fist, back fist near the chest.",
  A + "THE DUELIST: slim upright proud fencer in strict profile, straight back, feet close together, near fist held forward at waist height, far fist behind the hip. Smooth iron helmet with a tarnished gold face mask and a very large tall STEEL-BLUE horsehair crest like a fan from forehead to neck. Bright steel-blue long coat to the knees with iron buttons, blue breeches, only small iron cuffs, no cape.",
 ],
}

def styles():
    out = ['design/style_kael.png', 'design/style_knight.png']
    if all(Path(p).exists() for p in out): return out  # written once: two runs at a time must not rewrite them
    kael = Image.open(R / 'assets/vendor/pixellab-kael/idle_1.png').convert('RGBA').crop((44, 84, 212, 252))
    kael.save('design/style_kael.png')
    k = Image.open(R / 'assets/stages/hollow-throne/knight.png').convert('RGBA')
    c = Image.new('RGBA', (168, 168)); c.paste(k, ((168 - k.width) // 2, 160 - k.height)); c.save('design/style_knight.png')
    return out

def go(name):
    n = len(ROUNDS[name])
    r = pl.call('POST', '/create-1-direction-object', {'description': COMMON, 'item_descriptions': ROUNDS[name], 'view': 'sidescroller', 'style_images': [pl.b64(p) for p in styles()]})
    print({k: v for k, v in r.items() if k != 'images'})
    if '_error' in r: return
    open('ledger.jsonl', 'a').write(json.dumps({'stage': 0, 'what': f'design {name}: sent', 'job': r['background_job_id'], 'object': r['object_id']}) + '\n')
    x = pl.wait(r['background_job_id']); print(x['status'], x.get('usage'))
    open('ledger.jsonl', 'a').write(json.dumps({'stage': 0, 'what': f'design {name}', 'job': r['background_job_id'], 'usage': x.get('usage')}) + '\n')
    s = pl.call('POST', f"/objects/{r['object_id']}/select-frames", {'indices': list(range(n))})
    for i, oid in enumerate(s['created_object_ids'], 1):
        q = urllib.request.Request(f'{pl.BASE}/objects/{oid}/spritesheet', headers={'Authorization': 'Bearer x'})
        z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(q).read()))
        open(f'design/{name}_{i}.png', 'wb').write(z.read([m for m in z.namelist() if m.endswith('.png')][0]))
    print(name, 'saved', n)

if __name__ == '__main__':
    import os; os.chdir(H)
    name = sys.argv[1]
    print(name, len(COMMON), [len(t) for t in ROUNDS[name]]); assert len(COMMON) <= 2000
    if '--send' in sys.argv: go(name)
