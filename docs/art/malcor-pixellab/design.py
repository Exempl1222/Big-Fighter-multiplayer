"""Malcor stage 0: design directions, 4 slots a call (15 generations), one description each. python3 design.py <round>. Run from this folder."""
import sys,json,io,zipfile,urllib.request
from pathlib import Path
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'tools/pixellab'))
import pl
COMMON=("One full-body game fighter per image, standing, strict side view facing right, head in profile looking right, crown to boots fully inside the frame with a margin, realistic proportions about 7 heads tall, "
"heavy, regal, unhurried final boss king in black and gold with small shadow-violet accents. A tall pointed gold crown hovers a little above the head with a clear gap. The near hand grips a long straight black sceptre with a gold head, "
"planted upright on the floor in front of him, its head level with his chest. The other hand is open and relaxed. Bold dark outline, crisp pixel art, bright gold trim along every edge of the black clothes so the shape reads on a dark background. "
"No fire, no glow, no smoke, no sparks, no magic effects, no ground, no shadow, no text.")
COMMON3=("One full-body final boss per image, standing, strict side view facing right, crown to boots fully inside the frame with a margin, about 7 heads tall, black and gold with violet accents. The near hand grips the sceptre planted upright on the floor in front of him, the other hand open. Bold dark outline, crisp detailed pixel art, bright gold trim so the shape reads on a dark background. No fire, no glow, no smoke, no sparks, no magic effects, no ground, no shadow, no text.")
ROUNDS={'r1':[
 "THE GAUNT KING: a very old, living, starved human king, straight-backed. Long hollow-cheeked face in profile, hooked nose, clean-shaven, grey skin, long thin white hair combed back to the shoulders. Black brocade robe hanging loose on a bony frame, wide gold hem, broad gold chain of office on the shoulders, long narrow black cape split into two tails behind him. Sceptre head: a closed gold hand. Tall gold crown hovering above his head.",
 "THE EMPTY REGALIA: a broad empty suit of black ceremonial plate armour with nobody inside it. No head at all: a tall open gold-rimmed collar with only darkness in it, and a tall gold crown hovering above the empty collar. Huge round layered shoulder plates edged in gold, narrow waist, gold-edged black tassets, armoured boots, short heavy half cape hung from the far shoulder with a violet lining. Sceptre head: a gold ring with nothing inside it.",
 "THE GILDED MASK: a tall narrow robed judge-king whose face is a thin smooth gold mask seen edge-on in profile, a calm noble face with closed eyes, with an empty dark hollow behind it where the head should be, framed by a stiff high black fan-shaped collar with gold ribs rising behind. Long straight black coat to the ankles with one wide gold band down the front edge, wide sleeves, black gloves, long cape falling straight from the shoulders. Sceptre head: a small gold set of scales. Tall gold crown hovering above.",
 "THE VEILED KING: a tall king whose head is entirely covered by a long black veil that hangs from the inside of the hovering tall gold crown down over the shoulders, no face visible, only the hint of a nose and chin pressing the cloth. Sleeveless black and gold mantle over slim black armoured arms with gold bands, gold belt, layered black skirts split over armoured gold-trimmed boots, long cape. Sceptre head: a gold crescent."]}
SIDE=("Pure 90 degree side profile facing right like a figure on a coin: only ONE shoulder, one side of the chest and the edge of the front are visible, never turned to the viewer. ")
ROUNDS['r2']=[
 SIDE+"THE GAUNT KING: a very old starved human king, straight-backed, long hollow-cheeked face with hooked nose in profile, clean-shaven, grey skin, long thin white hair to the shoulders. Gold chain of office on the shoulders, black brocade knee-length robe with a wide gold hem, open at the side over black trousers and tall gold-trimmed black boots, both legs clearly visible. Long narrow black cape split into two tails behind him. Sceptre head: a solid closed gold hand.",
 SIDE+"THE EMPTY REGALIA: an empty suit of black ceremonial plate armour with nobody inside. No head at all: a tall open gold-rimmed collar with only darkness in it, tall gold crown hovering above it. One huge round layered shoulder plate edged in gold, narrow waist, short tassets, armoured legs in a wide stance, heavy half cape with violet lining hanging behind. Sceptre head: a plain thick gold ring.",
 SIDE+"THE GILDED MASK: a tall king with no head, only a thin curved gold face mask like a shell, seen exactly from the side as a narrow gold crescent with nose, lips and chin on its right edge; directly behind the mask is empty black hollow space inside a deep black hood lined with violet. Stiff tall black collar with gold ribs standing up behind the hood. Black fitted coat with a gold band down the front edge, coat split at the hip so both black-booted legs are clearly visible, long straight cape behind. Sceptre head: a solid gold diamond.",
 SIDE+"THE GILDED MASK IN ARMOUR: a tall broad king with no head, only a thin gold face mask in exact profile, nose and chin pointing right, floating in front of an empty dark hollow framed by a tall gold-rimmed black armour collar. One large round black shoulder plate edged in gold, black breastplate, gold belt, knee-length black armoured skirt split at the side, both armoured legs clearly visible, long straight black cape with violet lining behind. Sceptre head: a plain thick gold ring."]
KING=("Same broad heavy build and gold mask as the black-armoured king in the style images, same hood-and-mask family as the masked armoured woman, but far grander: the supreme king above them all, final boss, not a knight. "
"Strict side profile facing right. A deep black hood with violet lining and embroidered gold edge frames a thin smooth gold face mask in profile, shadow behind the mask. "
"All black plate is richly embossed: raised gold filigree, engraved scrollwork, layered gold-edged plates, violet gems. The sceptre is massive and imposing: a thick black shaft as wide as his wrist with gold bands and a huge heavy gold head. ")
ROUNDS['r3']=[
 KING+"THE SOVEREIGN: tall jagged gold crown hovering above the hood. Embossed breastplate with a gold crown emblem, triple-layered shoulder plate, long gold-embroidered black front panel hanging from a wide jewelled belt to the shins, heavy floor-length black cape with a broad gold brocade border. Sceptre head: a huge gold crown shape.",
 KING+"THE CORONATION: tall jagged gold crown hovering above the hood. Wide layered shoulder mantle of black and gold brocade over embossed armour, thick gold chain of office, open coronation robe with broad gold embroidered borders parted in front to show armoured legs, very long cape trailing on the floor behind him. Sceptre head: a huge gold orb gripped by gold claws.",
 KING+"THE COLOSSUS: enormous, twice as wide as a normal man. Oversized gold crown with very long spikes hovering above the hood. Gigantic shoulder plate shaped like a gold spiked crown, thick embossed breastplate, massive engraved gauntlets and boots, layered armoured skirt with gold plates, short torn heavy cape. Sceptre: a giant war mace, its head a great flanged gold block.",
 KING+"THE BLACK SUN: a huge ring crown of long sharp gold spikes floats around the back of the hood like a dark sun halo, detached with a clear gap, twice as large as the head. Embossed black breastplate with gold ribs, layered pointed shoulder plates, long pleated armoured skirt of black and gold plates to the shins, long straight cape with gold brocade border. Sceptre head: a huge gold ring of spikes with a violet gem."]
def go(name):
    r=pl.call('POST','/create-1-direction-object',{'description':COMMON if name<'r3' else COMMON3,'item_descriptions':ROUNDS[name],'view':'sidescroller','style_images':STYLE})
    print({k:v for k,v in r.items() if k!='images'})
    open('jobs.log','a').write(json.dumps([name,r])+'\n')
    if '_error' in r:return
    x=pl.wait(r['background_job_id']);print(x['status'],x.get('usage'),list((x.get('last_response')or{}).keys()))
    open('ledger.jsonl','a').write(json.dumps({'stage':0,'what':'design '+name,'job':r['background_job_id'],'usage':x.get('usage')})+'\n')
    o=pl.call('GET',f"/objects/{r['object_id']}");print(str({k:v for k,v in o.items()})[:900])
    s=pl.call('POST',f"/objects/{r['object_id']}/select-frames",{'indices':list(range(len(ROUNDS[name])))});print(str(s)[:600])
    for i,oid in enumerate(s['created_object_ids'],1):
        z=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(urllib.request.Request(f'{pl.BASE}/objects/{oid}/spritesheet',headers={'Authorization':'Bearer x'})).read()))
        open(f'design/{name}_{i}.png','wb').write(z.read([n for n in z.namelist() if n.endswith('.png')][0]))
if __name__=='__main__':
    p='../pyra-pixellab/base/style.png'
    STYLE=[pl.b64(q) for q in (['design/r2_4.png','design/ref_solstice.png'] if sys.argv[1]>='r3' else [p])]
    assert len(COMMON)<=2000
    if '--send' in sys.argv: go(sys.argv[1])
    else: print(len(COMMON),[len(x) for x in ROUNDS[sys.argv[1]]])
