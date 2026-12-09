"""Write docs/art/prompts/<FIGHTER>.md: one self-contained Gemini brief per grounded fighter (model sheet + every pose sheet).

Offline tool (stdlib only):  python3 tools/sprite_prompts.py [fighter ...]   (default: every fighter without a frame pack)

Same method as tools/pyra_prompts.py, generalised: identity and look per fighter live in FIGHTERS below; every combat pose
the fighter's own moves use (plus the item poses every fighter can reach) is written with exact limb positions from the rig
(tools/pose_spec.py maths), in sheet pixels (game px x 4 x rigScale). Locomotion, jump, get-up and roll are hand-written cycles.
Each sheet is one fenced block so a person can paste it, or a script can send it.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pose_spec as ps  # noqa: E402
from signature_poses import SIGNATURE  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUTDIR = ROOT / 'docs/art/prompts'
KAEL_REF = 'assets/vendor/gemini-kael/sheet-8.jpg'
LINEUP_REF = 'assets/vendor/gemini-roster/lineup-v1.jpg'  # approved roster designs, left to right: Kael, Pyra, Brakka, Morrow, Vesh, Sable, Wren, Rook, Echo

# Look and feel per fighter. `look` is the locked identity line repeated in every sheet; `free` is what Gemini may invent.
FIGHTERS: dict[str, dict] = {
    'brakka': dict(
        title='earth grappler, the mountain that walks', she=False, pos=3, approved=True,
        look='a towering living stone golem: a body of cracked grey-brown stone blocks, bald stone head with a heavy brow and a scowl, huge stone fists, a ragged brown cloth kilt with a torn hem held by a thick knotted rope belt, bare stone feet',
        free='the crack pattern on the stone, the tear of the kilt hem, how the rope belt is knotted',
        lock='bald and barefoot: no hair, no beard, no trousers, no boots, no armour', blown='the kilt hem',
        build='heavy and rooted: wide stance, low centre of gravity, knees bent, he never looks light on his feet',
        hands='fists and open grappling hands', block='forearms crossed in front of the face, chin tucked, feet planted wide, he does not step back',
    ),
    'morrow': dict(
        title='arcane mage, the scholar who solved fighting as geometry', she=False, pos=4, approved=True,
        look='an old sage with a long white beard and moustache, a wide conical straw-gold hat with a violet crown and a thin gold ring with a small hexagon glyph floating above it, layered violet and blue robes with teal and gold geometric trim, a teal sash, a brown belt with a scroll case and pouch, a wooden staff, brown shoes, slightly stooped',
        free='face, hair under the hat, glyph patterns on the trim, how the robe is layered',
        build='upright and precise, economical movement, robe sleeves hang straight',
        hands='the back hand open for casting with fingers spread; the front hand grips the staff',
        arms=dict(held='his long wooden staff from the lineup, about {L} px long, gripped in the front fist about a third of the way down, the long end running along the forearm and out past the fist', stow='strapped diagonally across his back, the top end over the back shoulder', extra=()),
        block='front hand raised open-palmed with fingers spread, back hand braced at the chest, a calm warding pose',
        block_fx='a flat violet glyph circle (#7b5cd6 core, #d9ccff rim) seen edge-on, about 300 px tall and 40 px thick, 110 px in front of his body centre, '
                 'faint runes on it; raise = a small ring forming at the palm, hold = full and steady, impact = flared bright with a ripple',
    ),
    'vesh': dict(
        title='shadow rushdown, the knife in the dark', she=False, pos=5, approved=True,
        look='a hooded black ninja: dark hood and face mask showing only the eyes, a metal forehead plate, black wrap jacket and baggy trousers, grey-wrapped forearms and shins, long torn black scarf tails streaming behind like smoke, split-toe black shoes',
        free='hair, eye colour, wraps and straps, where the violet accents sit',
        build='low and coiled, weight on the balls of the feet, always leaning slightly forward',
        hands='clawed hands with fingers hooked like claws on strikes, fists otherwise',
        block='crouched low, forearms crossed in an X in front of the face, mask tails swept back',
    ),
    'tide': dict(
        title='water control, the healer who learned water also drowns', she=True,
        look='a calm healer-fighter, long dark-blue hair tied back in a flowing tail, deep-blue wrap top and wide trousers (#2f7fd0) '
             'with pale sky-blue trim (#bfe6ff), a light flowing water-blue cape from the shoulders, cloth sash, barefoot-style wrapped feet',
        free='face, hair ornaments, the cape shape, wave patterns on the trim',
        build='fluid and grounded, knees soft, arms move in curves, never stiff or sharp',
        hands='open flowing palms, fingers together',
        block='both palms raised and turned outward in front of the chest, forearms parallel, weight sunk back',
        block_fx='a curved sheet of clear water (#bfe6ff rim, #2f7fd0 core, translucent) about 320 px tall and 60 px thick, 110 px in front of her body centre, '
                 'droplets at its edge; raise = a low ripple rising from the palms, hold = a full steady wall, impact = the sheet splashes outward from chest height',
    ),
    'sable': dict(
        title='steel swordswoman, the duelist', she=True, pos=6, approved=True,
        look='a duelist with brown hair in a low bun, a navy-blue frock coat with gold trim and gold buttons, a white lace cravat, white gloves, a navy tricorn hat with a white feather plume, dark trousers, tall black heeled boots',
        free='face, coat cut, trim pattern, scabbard decoration',
        build='upright and balanced, narrow side-on fencing stance, small precise steps',
        hands='the front hand grips the rapier, the back hand open and relaxed',
        arms=dict(held='her rapier from the lineup: a thin straight steel blade with a silver cup hilt, about {L} px from hilt to tip, held in the front fist, the blade continuing straight along the forearm out past the fist; the empty scabbard stays at her back hip', stow='sheathed in the scabbard at her back hip, only the cup hilt showing', extra=()),
        block='side-on parry stance: front fist raised at face height as if holding a blade vertical, back hand behind her, knees bent',
    ),
    'wren': dict(
        title='forest archer, the ranger who fights at bowshot', she=False, pos=7, approved=True,
        look='a young ranger with tousled brown hair and pointed ears, a green hooded short cloak, a green tunic over a cream long-sleeved shirt, brown leather straps, belt and pouches, leather bracers, olive trousers, tall brown boots, a quiver with arrows and a short bow on the back, a wooden flute',
        free='face, hood up or down, leaf details, the quiver and braid',
        build='light and springy, weight on the back foot, ready to step away',
        hands='archer hands: the front fist holds the bow, the back hand pinches the string (thumb and two fingers) on draw poses',
        arms=dict(held='his short wooden bow from the lineup, about {L} px tall, held upright in the front fist at right angles to the forearm; on draw and release poses the string runs from both bow tips to the back hand, with an arrow nocked on draw poses; the flute stays on his belt', stow='slung across his back beside the quiver, as in the lineup', extra=('armsRaised',)),
        block='turned slightly away, front forearm raised to shield the face, back hand low, weight on the back foot',
    ),
    'rook': dict(
        title='clockwork tinkerer, lets the machines do the fighting', she=False, pos=8, approved=True,
        look='a gold-brass clockwork automaton: round head with two round amber lens eyes, a riveted round chest plate with a central lens, exposed gears at the shoulders and hips, segmented brass arms and legs, brass hands, a brass boiler pack with two chimney pipes on the back',
        free='face under the visor, hair, the tools on the belt, patch and rivet layout',
        build='solid and square, feet shoulder-width, movements mechanical and deliberate',
        hands='brass fists; the front fist grips the wrench',
        arms=dict(held='a heavy brass wrench, about {L} px long, held in the front fist near the end of the handle, the jaw end running along the forearm and out past the fist', stow='hung from a hook on his back hip', extra=()),
        block='both gloved forearms raised in front of the face, visor down, shoulders hunched, feet planted',
        lock='a machine with no hair, no cloth and no skin', blown=None,
    ),
    'echo': dict(
        title='glitch mimic, the bug in the system', she=False, pos=9, approved=True,
        look='a slim young glitch performer with spiky purple-to-cyan hair, cyan over-ear headphones, a dark hoodie with a pink, cyan and purple pixel-glitch pattern, dark cargo joggers with purple stripes and a hanging chain, white and grey high-top trainers, small pixel squares breaking off the outline',
        free='face, jacket patches and pixel patterns, the headphone design',
        build='twitchy and loose, shoulders rolling, hips off-centre, never smooth or symmetrical',
        hands='fists on strikes, open splayed hands on casts',
        block='forearms raised in front of the face, one hand open and one in a fist, knees bent, head turned slightly away',
        bg='flat chroma green (#00B140)',
        note='The pixel squares stay touching the outline (none floating free), so each figure is one shape.',
    ),
}

DIRECTIONS: dict[str, list[tuple[str, str]]] = {'brakka': [('Stone monk', 'bald or shaven head, heavy brow, stone prayer beads round the neck, rope belt over a wrapped ochre robe tied at the waist, carved stone bracers, bare feet wrapped in cloth'),
    ('Quarry brawler', "miner's leather harness over a sleeveless ochre jerkin, rolled bandana, stone-plated gauntlets, a chipped stone pauldron, heavy work boots, short beard"),
    ('Living mountain', 'patches of rocky skin on the shoulders and forearms with faint gold mineral veins, a mossy cloth wrap and kilt in ochre and sand, huge stone shoulder plates, braided beard')], 'morrow': [('Geometer', 'tall pointed violet hat with a thin lavender ring floating round the brim, layered violet scholar robe with geometric lavender trim, a brass astrolabe pendant, ink-stained fingers'),
    ('Hermit sage', 'deep violet hooded robe, long grey beard, satchel of scrolls, rope belt with hanging glyph tiles, sandals; older and wiry'),
    ('Arcane cartographer', 'fitted violet long coat with a high collar, lavender glyph tattoos on the backs of the hands, a short brimmed hat, map-case on the hip, tall boots; younger and sharp')], 'vesh': [('Shinobi', 'dark slate bodysuit, cloth mask over the lower face with two long tails, wrapped forearms and shins, split-toe soft boots, violet sash'),
    ('Street rogue', 'slate hooded cropped jacket, a scarf pulled over the nose, fingerless gloves with short metal claws, slim trousers, wrapped ankles, violet lining'),
    ('Shade-touched', 'ragged slate cloak whose edges break into wisp shapes, bare wiry arms with violet markings, metal claw bracers, narrow violet eyes, bare wrapped feet')], 'sable': [('Court duelist', 'tailored steel-grey long coat with silver buttons and a high collar, white cravat, fitted trousers, polished knee boots, hair in a tight high bun'),
    ('Wandering blade', 'steel-grey travelling coat with the sleeves cut short, wide dark trousers tucked into wraps, leather bracers, high topknot with a silver tie, scabbard at the back hip'),
    ('Light knight', 'a fitted silver breastplate over a grey quilted coat, a short half-cape on the back shoulder, gauntlets, tall boots, short swept-back hair')], 'wren': [('Ranger', 'moss-green hooded tunic with straw-gold trim, quiver on the back, fingerless leather gloves, brown leggings, soft boots, auburn braid'),
    ('Bard-archer', 'feathered cap, moss-green leather vest over a straw-gold shirt, a wooden flute on the belt, quiver at the hip, knee boots, loose auburn curls'),
    ('Wild druid', 'a cloak of overlapping green leaves, bare arms with vine bands, a circlet of twigs, wrapped legs, barefoot, quiver of rough wooden arrows')], 'rook': [('Workshop tinkerer', 'brass-plated work vest over a brown shirt, leather apron with tool loops, tinted visor with brass rivets, thick gloves, heavy boots'),
    ('Steam engineer', 'round goggles pushed up on the forehead, brass backpack boiler with two short exhaust pipes, one oversized mechanical gauntlet, overalls, soot on the face'),
    ('Clockwork automaton', 'a brass clockwork robot (the current in-game look): riveted barrel torso, round head with two lens eyes, a wind-up key in the back, jointed limbs, dark brown cloth scarf')], 'echo': [('Street performer', 'asymmetric bob in hot pink with cyan tips, cropped pink jacket with cyan panels, over-ear headphones round the neck, cargo shorts over black leggings, chunky trainers'),
    ('Cyber DJ', 'cyan visor glasses, oversized pink bomber jacket, a small turntable-style badge on the chest, high ponytail, black tights, platform trainers'),
    ('Glitch sprite', 'a pink and cyan hoodie whose hem and sleeves break into hard square pixel steps, half the face hidden by a blocky offset shadow, headphones, slim trousers, trainers')]}

_MOVES_TS = (ROOT / 'shared/src/moves.ts').read_text()
BASIC_BOX = {m[0]: tuple(int(v) for v in m[1:]) for m in re.findall(r"(attack[123]|runAttack|jumpAttack): \{ x: (-?\d+), y: (-?\d+), w: (\d+), h: (\d+) \}", _MOVES_TS)}
SIG_REACH = {k: int(v) for k, v in re.findall(r"(wrench|blade|staff|bow): (\d+)", _MOVES_TS.split('SIGNATURE_REACH')[1].split('};')[0])}

ITEM_POSES = ['punchWind', 'punchHit', 'lunge', 'slashWide', 'dive', 'handsToHead', 'spreadArms']
SHEET_A_B = {'idle', 'walk1', 'walk2', 'run1', 'run2', 'jump', 'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead',
             'rollA', 'rollB', 'rollC', 'rollD', 'rollE'}
OVERRIDE = {
    'lying': '{flat} on {his} back on the ground line, head to the left, legs straight to the right, arms loose above the head, eyes shut',
    'fallBack': 'knocked backwards through the air, body tilted back about 50 degrees, both arms thrown out behind {him}, legs trailing forward and up, eyes shut, about 40 px clear of the line',
    'crouch': 'deep coil: torso forward and low, both knees bent deeply, feet planted, front hand reaching down toward the ground, back arm tucked',
}
STOWED = {'holdOverhead', 'throwRelease', 'handsToHead', 'spreadArms', 'grabReach', 'suplexArch'}  # two-handed poses: the signature weapon is put away (falls, lying, get-up and rolls keep it in hand)
REACH = {'punchHit': 'front fist', 'kickHit': 'front foot', 'windPalm': 'front palm', 'pushPalms': 'palms', 'grabReach': 'hands', 'lunge': 'front fist',
         'flameLash': 'front hand', 'uppercutHit': 'front fist', 'bowRelease': 'bow', 'bowFullDraw': 'bow', 'headLunge': 'head', 'palmPull': 'front palm'}  # pose -> the part that strikes
# What each pose is, in plain words: written before the limb numbers, because Gemini follows the intent and treats the numbers as a check.
# A pose without one gets the numbers alone. Brakka's first pack missed every pose that had numbers only (item poses, headLunge, stompDown, recoverLow).
ACTION = {
    'idle': 'relaxed fighting guard, weight even, feet planted',
    'defend': 'blocking: both forearms raised in front of the face, braced',
    'hurt': 'hit and recoiling: head and chest snapped back, arms flung loose, weight on the back foot',
    'holdOverhead': 'lifting something heavy over the head: both arms straight up, open hands, feet planted',
    'throwRelease': 'just thrown something two-handed: both arms extended forward at chest height, open hands, back foot lifting',
    'punchWind': 'winding up a punch: back fist cocked high beside the head, front fist low, leaning back',
    'punchHit': 'straight punch landing: front arm fully extended forward at shoulder height, back fist at the hip',
    'pushPalms': 'two-handed shove: both palms driven forward at chest height, back leg braced straight',
    'recoverHigh': 'a punch returning to guard: front fist still extended at chest height, back fist low at the hip',
    'recoverRaise': 'after an uppercut: front fist coming down from high, at head height, back fist low, standing tall',
    'recoverLow': "a front kick's follow-through: standing on the back leg, the front leg extended straight forward at knee height",
    'dash': 'a low charging run: torso pitched forward, front fist driving forward low, back arm flung back, back leg kicked high behind',
    'lunge': 'a long lunge: front fist thrust forward low, deep front knee, back leg stretched out behind',
    'slam': 'smashing down: torso folded forward, both fists driven down in front at waist height, back leg kicked up',
    'groundPunch': 'punching the ground: torso folded deep over the front knee, front fist down near the ground in front',
    'stomp': 'stomp wind-up: front knee lifted high, foot raised off the ground, standing on the back leg',
    'stompDown': 'the stomp landing: front foot slammed FLAT onto the ground line, weight dropped onto it, both feet low, nothing lifted high',
    'uppercutHit': 'rising uppercut: front fist driven straight up above the head, back fist low',
    'kneel': 'dropping low: deep front knee, back knee near the ground, both hands forward at waist height',
    'grabReach': 'reaching to grab: both open hands thrust forward together at chest height, leaning in',
    'suplexArch': 'suplex: back arched far backwards, both arms reaching up and back over the head',
    'shoulderLean': 'shoulder charge: lead shoulder driven forward and low, head tucked behind it, back leg kicked high behind',
    'headLunge': 'headbutt lunge: the HEAD is the most forward point of the body, both arms swept back behind the hips, back leg trailing high',
    'slashWide': 'winding up a wide swing: torso twisted away, both fists drawn far BEHIND the body at shoulder height',
    'dive': 'a lunging dive: body pitched almost flat, both arms stretched far ahead, legs trailing out behind',
    'handsToHead': 'drinking from a bottle: both hands raised to the MOUTH (not above the head), elbows out, head tipped back a little',
    'spreadArms': 'reading an open scroll: front arm straight forward and back arm straight back, both at shoulder height',
}


def short_dir(a: float) -> str:
    a = ps.norm(a)
    s, side = abs(a), ('forward' if a >= 0 else 'back')
    if s <= 15: return 'down'
    if s <= 40: return f'down, slightly {side}'
    if s <= 70: return f'down-{side}'
    if s <= 110: return f'level {side}'
    if s <= 140: return f'up-{side}'
    if s <= 165: return f'steep up-{side}'
    return 'straight up'


def line(name: str, k: float) -> str:
    pose = ps.rig['poses'][name]
    w = ps.solve(pose)
    t = ps.norm(pose.get('torso', 0))
    lean = 'upright' if abs(t) < 5 else (f'leaning forward {abs(round(t))} deg' if t < 0 else f'leaning back {abs(round(t))} deg') if abs(t) <= 100 else f'rotated {abs(round(t))} deg'

    def px(v: float) -> int:
        return round(v * 4 * k)

    parts = [lean]
    for label, up, low in (('front', 'armFrontUpper', 'armFrontLower'), ('back', 'armBackUpper', 'armBackLower')):
        x, y = ps.tip(w, low)
        parts.append(f'{label} arm {short_dir(w[up][2])} then forearm {short_dir(w[low][2])}, hand {px(x):+d} px forward and {max(px(y), 0)} px above the ground line')
    for label, up, low in (('front', 'legFrontUpper', 'legFrontLower'), ('back', 'legBackUpper', 'legBackLower')):
        x, y = ps.tip(w, low)
        lift = max(px(y), 0)
        parts.append(f'{label} leg {short_dir(w[up][2])} then shin {short_dir(w[low][2])}, foot {px(x):+d} px forward and ' + ('on the ground line' if lift < 12 else f'{lift} px above the ground line'))
    return '; '.join(parts)


def chunks(xs: list[str], n: int) -> list[list[str]]:
    rows = (len(xs) + n - 1) // n
    size = (len(xs) + rows - 1) // rows if rows else n  # balanced rows
    return [xs[i:i + size] for i in range(0, len(xs), size)]


def build(fid: str) -> str:
    f = FIGHTERS[fid]
    c = json.loads((ROOT / f'data/characters/{fid}.json').read_text())
    name, k = c['name'], c.get('rigScale', 1.0)
    he, him, his = ('she', 'her', 'her') if f['she'] else ('he', 'him', 'his')
    He = he.capitalize()
    height = round(350 * k)
    bg = f.get('bg', 'flat magenta (#FF00FF)')
    sub = dict(him=him, his=his, flat='flat')

    used: list[str] = []
    specials = set(c['commands'].values())
    special_poses: set[str] = set()
    basic_poses: set[str] = set()
    sig = SIGNATURE.get(fid, [])
    replaced = {(mid, i) for _, uses, _ in sig for mid, i in uses}
    for mid, m in c['moves'].items():
        for i, fr in enumerate(m['frames']):
            if (mid, i) in replaced:
                continue
            if fr['pose'] not in used:
                used.append(fr['pose'])
            (special_poses if mid in specials else basic_poses).add(fr['pose'])
    special_poses -= basic_poses | SHEET_A_B  # mark only the silhouettes that exist for a special alone
    combat = [p for p in used if p not in SHEET_A_B]
    items = [p for p in ITEM_POSES if p not in combat]
    weapon = c.get('weapon', {}).get('kind') if c.get('weapon') else None

    arms = f.get('arms') if weapon else None
    if arms:
        L = round(c['weapon']['length'] * 4 * k)
        held, stow = arms['held'].format(L=L), arms['stow']
    stowed = STOWED | set(arms['extra'] if arms else ())

    def common_for(mode: str) -> str:
        if mode == 'held':
            wpn = (f'**Signature weapon in the art:** {name} holds {held}. Same size and design in every figure, never cropped, the outline kept '
                   f'separate from the body except at the grip. On attack poses the weapon tip, not the fist, is the striking point. '
                   f'Poses marked *(weapon stowed)* show it put away: {stow}. No other weapons, no effects, no glow, no sparks (the game adds them). ')
            hands = f['hands']
        elif mode == 'stowed':
            wpn = (f'**Carrying a picked-up weapon:** {name}\'s own weapon is put away in every figure: {stow}. The front hand is an **empty loose fist, '
                   f'thumb on top**: the game draws the picked-up sword, spear or boomerang there. No other weapons, no effects, no glow, no sparks. ')
            hands = 'the front hand an empty loose fist, thumb on top; the back hand relaxed'
        else:
            wpn = '**No weapons, no effects, no glow, no sparks** (the game adds them). '
            hands = f['hands']
        return (
            f'Same character as the attached {name} model sheet: {f["look"]}. Same art style, outline weight and shading, and the '
            f'**same figure scale as the attached reference** (standing height about {height} px; never draw the figures larger, even on a sheet with few figures). Strict side view facing right, {bg} '
            f'background, no text, no labels, no numbers, no cast shadows. {wpn}'
            f'Hands: {hands}. {f.get("note", "")} "Forward" is the direction {he} faces. Every row has its own thin black ground line; equal spacing between figures, nothing touching. '
            f'**Outfit lock:** every figure keeps the exact outfit, colours and proportions of Sheet 0: nothing added, nothing removed{"; " + f["lock"] if f.get("lock") else ""}. '
            f'Crisp edges, no glow or halo around the figures.'
        )

    common = common_for('held' if arms else 'plain')

    def numbered(names: list[str], mark: bool = True) -> str:
        return '\n'.join(f'{i}) **{n}**{" *(special)*" if n in special_poses else ""}{" *(weapon stowed)*" if mark and arms and n in stowed else ""}: '
                         f'{OVERRIDE[n].format(**sub) if n in OVERRIDE else (ACTION[n] + ". Exact: " if n in ACTION else "") + line(n, k)}.' for i, n in enumerate(names, 1))

    sheets: list[tuple[str, str, str, str]] = []  # (id, title, file, prompt)

    ordinal = {3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth'}.get(f.get('pos', 0), '')
    if f.get('approved'):
        sheets.append(('0', 'Model sheet from the approved lineup (do this first)', 'model-sheet.jpg', f'''The attached roster lineup shows the approved designs. Take the **{ordinal} character from the left ({name})** and draw their character model sheet: **identical** face, hair, outfit, colours, gear and proportions to the lineup; change nothing.
Look (for reference): {f["look"]}.
Body language: {f["build"]}.
Same art style as the lineup: hand-painted 2D game sprite, bold clean dark outline, flat cel shading with 3 tones per material, crisp edges, no glow.
Show {him} in a neutral fighting-idle pose from three views side by side: **strict side view facing right**, front three-quarter, back. Same height in all three, standing height about {height} px. {f"In all three {he} holds " + held + ". Add a fourth figure, side view, with the weapon " + stow + " and the front hand an empty fist." if arms else "No weapon in the hands."} {bg[0].upper() + bg[1:]} background, no ground shadow, no text, no labels. Do not use the background colour anywhere on the character.'''))
    else:
      sheets.append(('0', 'Model sheet (identity lock, do this first)', 'model-sheet.jpg', f'''Create a character model sheet for an original 2D side-scrolling brawler. Character: **{name}**, {f["title"]}.
Look (locked): {f["look"]}.
You may invent: {f["free"]}. The design must be original: no tell-tale details of any existing game, film or animated character.
Body language: {f["build"]}.
Art style: **match the attached reference exactly**: hand-painted 2D game sprite, bold clean dark outline (slightly thicker on the outer silhouette), flat cel shading with 3 tones per material (base, shadow, highlight), a thin warm rim light from the upper right, slightly exaggerated proportions (head about one quarter of body height, large readable hands and feet), no gradients, no texture noise.
Show {him} in a neutral fighting-idle pose from three views side by side: **strict side view facing right**, front three-quarter, back. Same height in all three, standing height about {height} px. {bg[0].upper() + bg[1:]} background, no ground shadow, no text, no labels. Do not use the background colour anywhere on the character.'''))

    sheets.append(('A', 'Locomotion (18 figures)', 'sheet-a-locomotion.jpg', f'''{common}
Body language: {f["build"]}.
Draw **three rows**, every figure standing on its row's ground line.
**Row 1, idle breathing (4 figures):** relaxed fighting guard: weight even, knees soft, lead fist or hand at chest height, rear hand low. Frame 1 neutral, frame 2 chest slightly raised (breathing in), frame 3 highest, frame 4 back down. Only the chest, shoulders and hair or cloth move; feet stay exactly in place.
**Row 2, walk cycle (6 figures, a seamless loop):** upright, steady walking stride, arms counter-swinging. 1) right foot forward contact, 2) passing, weight over the planted foot, 3) left foot forward contact, 4) passing, 5) right foot reaching, 6) recoil. Head height stays the same in every frame.
**Row 3, run cycle (8 figures, a seamless loop):** torso leaning forward 15 degrees, bent arms pumping, long stride, rear leg kicked back and bent. Frames 2 and 6 have both feet off the ground (small bounce, 10 px). Each frame a different stride phase, evenly spaced. Head stays level.'''))

    sheets.append(('B', 'Reactions, jump, get-up and roll (18 figures)', 'sheet-b-reactions.jpg', f'''{common}
Draw **three rows**.
**Row 1 (7 figures, one pose each, in this order):**
{numbered(['idle', 'defend', 'hurt', 'fallBack', 'lying', 'crouch', 'holdOverhead'])}
**Row 2, jumping and rising (6 figures; draw the jump frames {round(160 * k)} px above the line, the game adds the real height):**
1) **jump rise**: launching up, body stretched, arms swept down and back, legs straight and together.
2) **jump apex**: airborne tuck, knees up (front knee higher), arms out for balance.
3) **jump fall**: dropping, legs reaching down for the landing, arms raised a little.
4, 5, 6) **get up**: 4) lying on {his} back pushing up on one elbow, 5) sitting up with one knee drawn in and a hand on the ground, 6) on one knee rising, the other foot planted.
**Row 3, get-up roll (5 figures):** tucked forward somersault: knees to chest, arms round the shins, chin tucked. Five frames of one forward somersault turning **clockwise**; **every frame is a tight ball** (none standing or crouched), ball centre {round(100 * k)} px above the line. The head moves round the ball like a clock hand: 1) at 4 o'clock (front, going down), 2) at 6 o'clock (bottom), 3) at 8 o'clock (back), 4) at 11 o'clock (top), 5) at 1 o'clock (front, about to come up).''' + (' Falls, lying, get-up (row 2, 4 to 6) and roll (row 3): the front fist **keeps hold of the weapon** (it never lets go): knocked back it trails from the fist, lying it rests on the ground beside the arm, in the roll it is held tight along the body.' if arms else '')))

    rows = chunks(combat, 7)
    body = '\n'.join(f'**Row {i}:**\n{numbered(r)}' for i, r in enumerate(rows, 1))
    reach = [p for p in combat if p in REACH]
    sheets.append(('C', f'Attacks and specials ({len(combat)} figures)', 'sheet-c-attacks.jpg', f'''{common}
Body language: {f["build"]}.
Draw **{len(rows)} rows**, one pose per figure, in this order. Numbers are sheet pixels measured **from the body centre line and the ground line**; "forward" is the direction {he} faces. Poses marked *(special)* are signature silhouettes: keep them wide, high, low or long; never soften them toward a neutral stance.
{body}
''' + (f'Striking part, which must reach the stated forward distance exactly (the game\'s hitbox is there): {", ".join(f"`{p}` the {REACH[p]}" for p in reach)}.' if reach else '')))

    if arms:
        acts = ['punchWind', 'punchHit', 'lunge', 'slashWide', 'dive']
        sheets.append(('D', f'Carrying a pickup: attacks and reactions ({len(acts) + 5 + len([p for p in items if p not in acts])} figures)', 'sheet-d-carry-actions.jpg', f'''{common_for('stowed')}
Draw **{'three' if [p for p in items if p not in acts] else 'two'} rows**, one pose per figure, in this order.
**Row 1, swinging a picked-up weapon (the fist is where the weapon's grip sits):**
{numbered(acts, mark=False)}
**Row 2, holding a picked-up weapon:**
1) **jump rise**, 2) **jump apex**, 3) **jump fall**: the same three jump poses as Sheet B, {round(160 * k)} px above the line, the front fist closed round an empty grip.
4) **hurt**: as Sheet B's hurt, front fist still closed.
5) **defend**: {f['block']}, front fist still closed.
''' + (f'''**Row 3, items (weapon stowed, both hands busy):**
{numbered([p for p in items if p not in acts], mark=False)}
`handsToHead`: drinking from a bottle (no bottle). `spreadArms`: reading a scroll held open with both hands (no scroll).''' if [p for p in items if p not in acts] else '')))
        sheets.append(('F', 'Carrying a pickup: locomotion (18 figures)', 'sheet-f-carry-locomotion.jpg', f'''{common_for('stowed')}
Draw the **same three rows as Sheet A** (idle breathing 4, walk 6, run 8, same phases and spacing), with the only change that the signature weapon is stowed and the front fist is closed round an empty grip, held a little forward as if carrying a weapon.'''))
    else:
      sheets.append(('D', f'Item poses ({len(items)} figures)' if items else 'Item poses', 'sheet-d-items.jpg', f'''{common}
Draw **one row**, one pose per figure, in this order (these are the poses every fighter uses with picked-up weapons and potions):
{numbered(items)}
For `punchHit`, `lunge`, `slashWide` and `dive` the front hand holds a picked-up weapon in the game: draw a loose closed fist, thumb on top, without the weapon. `handsToHead`: drinking from a bottle (no bottle). `spreadArms`: reading a scroll held open with both hands (no scroll).''' if items else ''))

    fx = f.get('block_fx')
    sheets.append(('E', 'Block (3 figures)', 'sheet-e-block.jpg', f'''{common}
Draw **one row of three figures** of the same block, left to right: 1) **raise**, 2) **hold**, 3) **impact**. Pose: {f["block"]}. Impact: pushed back 10 px, {(f.get("blown", "hair and cloth") + " blown back, ") if f.get("blown", 1) else ""}eyes narrowed. In all three the arms stay in the same block shape.
''' + (f'**This sheet only:** draw the block effect in the art: {fx}. Keep it separate from the silhouette (nothing of the body hidden behind it).' if fx else 'No effect: the block is the body pose alone.')))

    if sig:
        def box(mid: str, i: int) -> str | None:
            fr = c['moves'][mid]['frames'][i]
            hb = fr.get('hitbox')
            if not hb:
                return None
            x, y, w, h = BASIC_BOX.get(mid, (hb['x'], hb['y'], hb['w'], hb['h']))
            if mid in BASIC_BOX and weapon:
                w += SIG_REACH.get(weapon, 0)
            q = lambda v: round(v * 4 * k)  # noqa: E731
            return f'{q(x):+d} to {q(x + w):+d} px forward, {max(q(y), 0)} to {q(y + h)} px above the ground line'

        def sig_line(n: int, name_: str, uses: list[tuple[str, int]], desc: str) -> str:
            moves = ', '.join(sorted({u[0] for u in uses}))
            hits = [b for b in (box(m, i) for m, i in uses) if b]
            hit = f' **Strike lands in:** {hits[0]} (the fist, foot{", weapon tip" if arms else ""} or palm that hits must be inside it).' if hits else ''
            return f'{n}) **{name_}** (used by {moves}): {desc}.{hit}'

        grows = chunks([e for e in sig], 5)
        n = 0
        parts = []
        for r_i, r in enumerate(grows, 1):
            lines = []
            for e in r:
                n += 1
                lines.append(sig_line(n, *e))
            parts.append(f'**Row {r_i}:**\n' + '\n'.join(lines))
        sheets.append(('G', f'Signature combos and specials ({len(sig)} figures)', 'sheet-g-signature.jpg', f'''{common}
Body language: {f["build"]}.
These are {name}'s **own** poses for the combo strings and specials: they must look like nobody else in the roster. Exaggerate the silhouette (wider, lower, longer or higher than a generic punch or kick), keep the body language above, and make each figure readable as one clear action.
Draw **{len(grows)} rows**, one pose per figure, numbered left to right across the rows. Positions are sheet pixels from the body centre line and the ground line; "forward" is the direction {he} faces.
''' + '\n'.join(parts)))
    sheets = sorted((s for s in sheets if s[3]), key=lambda s: '0ABCDEFG'.index(s[0]))
    file_rows = '\n'.join(f'| {sid} | {t} | `assets/vendor/gemini-{fid}/{fn}` |' for sid, t, fn, _ in sheets)
    blocks = '\n\n'.join(f'## Sheet {sid}: {t}\nSave as `assets/vendor/gemini-{fid}/{fn}`.\n\n```text\n{p.strip()}\n```' for sid, t, fn, p in sheets)
    poses_list = ', '.join(f'`{p}`' for p in used)

    return f'''# {name}: Gemini sprite brief (one file, every sheet)

Generated by `python3 tools/sprite_prompts.py {fid}` from the rig and `data/characters/{fid}.json`. Do not edit by hand; change the generator.
Flow and gate: `docs/art/SPRITE-PIPELINE.md`, `docs/art/SPRITE-LESSONS.md`. Route: frame per pose, grounded ({name} does not float).
{'' if f.get('approved') else chr(10) + '> **Design not approved yet.** Run `docs/art/designs/' + fid.upper() + '.md` first; until then the look below is a draft. Once approved, Sheet 0 is replaced by attaching the approved model sheet.' + chr(10)}

## How to run it

1. Open **one** Gemini chat (image model). Paste the **orchestrator** block below together with **this whole file**, and attach `{LINEUP_REF if f.get('approved') else KAEL_REF}` ({'the approved roster lineup' if f.get('approved') else 'style and scale reference'}).
2. Gemini makes Sheet 0 first and stops. Check the side view is a true profile and the face reads; re-roll until it does.
3. Reply `next`. From Sheet A on, Gemini uses its own Sheet 0 as the identity reference (attach it again if a face drifts).
4. Save each image under the name in the table. Check every face against Sheet 0 before accepting (each sheet is a fresh generation).

```text
ORCHESTRATOR: You are producing a sprite pack from the brief below, one image per sheet, in order: {", ".join(s[0] for s in sheets)}.
Rules: make exactly one image per turn, for the next sheet only, following that sheet's text block word for word. After each image, write one line: "Sheet <id> done. Reply next." and stop.
Use the attached reference for art style and scale. From Sheet A on, the character must be identical to your Sheet 0 (face, hair, outfit, colours, proportions).
If I reply "redo <id>: <note>", regenerate that sheet with the note applied, then continue.
```

| Sheet | Contents | Save as |
|---|---|---|
{file_rows}

Poses {name}'s moves use: {poses_list}.

{blocks}

## After the art arrives (Claude)

Vendor the sheets, add the licence line to `assets/LICENSES.md`, slice (`tools/pyra_slice.py` logic), write `tools/build_frames_{fid}.py` from `tools/build_frames.py` (grounded),
then `python3 tools/pack_check.py {fid}` must report 0 failures and the `sprite-check` skill must say go before commit.
''' + ('\n**Signature poses (Sheet G):** wire them in the same commit as the art, per `docs/specs/signature-poses.md` (new rig poses copied from the shared ones they replace, the pose names swapped in `data/characters/' + fid + '.json`, ticks and hitboxes unchanged).\n' if sig else '') + (f'''
**Weapon wiring (engine hook, not built yet):** the default frames carry the {weapon} in the art, so the code-drawn signature weapon stays hidden in sprite mode (as today).
Sheets D and F become a `heldPoses` map in `data/frames/{fid}.json` (pose to frame, used while the fighter holds a picked-up sword, spear or boomerang; any pose without one falls back to the default frame).
Every D and F frame needs a `grip` (the empty fist and the weapon direction); default frames need none. A knockdown drops the pickup, so tumbles never need a carrying variant.
''' if arms else '')


STYLE_REFS = ('assets/vendor/gemini-kael/sheet-8.jpg', 'assets/vendor/gemini-pyra/sheet-a-idle.jpg')
STYLE = ('hand-painted 2D game sprite, bold clean dark outline (slightly thicker on the outer silhouette), flat cel shading with 3 tones per '
         'material (base, shadow, highlight), a thin warm rim light from the upper right, slightly exaggerated proportions (head about one '
         'quarter of body height, large readable hands and feet), no gradients, no texture noise, crisp edges, no glow')


def build_design(fid: str) -> str:
    f = FIGHTERS[fid]
    c = json.loads((ROOT / f'data/characters/{fid}.json').read_text())
    name, k = c['name'], c.get('rigScale', 1.0)
    he, him = ('she', 'her') if f['she'] else ('he', 'him')
    bg = f.get('bg', 'flat magenta (#FF00FF)')
    weapon = c.get('weapon', {}).get('kind') if c.get('weapon') else None
    opts = DIRECTIONS[fid]
    opt_lines = '\n'.join(f'{chr(65 + i)}) **{t}**: {d}.' for i, (t, d) in enumerate(opts))
    concept = f'''Design an original fighter for a 2D side-scrolling brawler. Match the art style of the attached references exactly ({STYLE}).
Character: **{name}**, {f["title"]}. Body language: {f["build"]}.
Fixed for every option: the colour palette (main {" and accent ".join(re.findall(r"#[0-9a-fA-F]{6}", f["look"])[:2])}; other colours free but muted), {"a " + weapon + " as the signature weapon (draw it held loosely, it is only for the concept)" if weapon else "no weapon"}, a silhouette that reads clearly at 90 px tall (two or three big colour blocks, no thin dangling detail that hides the arms or legs), and a design that is original (no tell-tale details of any existing game, film or animated character).
Draw **three design options side by side**, each as two figures: a front three-quarter view and a strict side view facing right, standing height about {round(350 * k)} px. Label each option with a single small letter A, B, C under it and nothing else.
{opt_lines}
Same face shape and age across the three only if it suits the option; the options should be clearly different from each other. {bg[0].upper() + bg[1:]} background, no ground shadow, no other text. Do not use the background colour on the character.'''
    refine = f'''Take option <A, B or C> from the sheet above and redraw it alone, front three-quarter and strict side view facing right, same style and background. Changes: <your notes, e.g. "hood down", "beard shorter", "swap the boots for wraps">. Keep everything else exactly as drawn.'''
    final = f'''Create the final character model sheet for **{name}** from the approved design above: identical face, outfit, colours and proportions. Neutral fighting-idle pose from three views side by side: **strict side view facing right**, front three-quarter, back. Same height in all three, standing height about {round(350 * k)} px. {"No weapon in the hands. " if weapon else ""}{bg[0].upper() + bg[1:]} background, no ground shadow, no text, no labels.'''
    return f'''# {name}: design brief (agree the look before any sprite sheet)

Generated by `python3 tools/sprite_prompts.py --design {fid}`. Stage 1 of 2: this file settles **what {name} looks like**; `docs/art/prompts/{fid.upper()}.md` then draws every pose.

**Fixed (gameplay and roster):** {f["title"]}; palette from `docs/ROSTER.md`; body language: {f["build"]}; relative height x{k} of Kael{"; signature weapon: " + weapon if weapon else ""}.
**Open (what we are choosing):** {f["free"]}, and which of the three directions below.
**Current draft look (used by the sprite MD until you approve one):** {f["look"]}.

## How to run it

1. New Gemini chat (image model). Attach `{STYLE_REFS[0]}` and `{STYLE_REFS[1]}` (style references: Kael and Pyra, already shipped).
2. Paste **D1**. You get three options on one sheet. Re-roll once if they look too similar.
3. Paste **D2** with your pick and notes, as many times as you like.
4. Paste **D3** for the final model sheet. Save it as `assets/vendor/gemini-{fid}/model-sheet.jpg`.
5. Fill in the decision record below (or just tell Claude "{name}: option B, hood down, shorter beard") and attach the model sheet. Claude updates the look line in the generator and regenerates the sprite MD without the "not approved" banner.

## D1: three directions

```text
{concept}
```

## D2: refine

```text
{refine}
```

## D3: final model sheet

```text
{final}
```

## Decision record

| Field | Value |
|---|---|
| Option picked | |
| Changes from the option | |
| Final look line (one sentence: hair, face, outfit, colours, gear) | |
| Model sheet saved | `assets/vendor/gemini-{fid}/model-sheet.jpg` |
| Approved by / date | |
'''


LINEUP = '''# Roster line-up check (after every design is approved)

Run once all seven model sheets exist. It checks the roster reads as one game: same style, distinct silhouettes, right relative heights.

Attach: Kael and Pyra references ({refs}) and every approved `assets/vendor/gemini-<fighter>/model-sheet.jpg`.

```text
Draw the attached characters standing side by side in a line, every one in a strict side view facing right on one shared ground line, at these relative heights (Kael = 1.00): {heights}. Same art style for all of them ({style}). Flat light grey (#D0D0D0) background, no text. Keep each character exactly as on their own model sheet.
```

Then **look**: can you tell everyone apart as a black silhouette? Does one design look like it came from another game? Is any palette too close to another's (Vesh vs Morrow violet, Wren vs Pyra green)? Fix by redoing that fighter's D2, not by changing the sprite briefs.
'''


def write_signature_spec() -> None:
    rows, bad = [], []
    for fid, sig in SIGNATURE.items():
        c = json.loads((ROOT / f'data/characters/{fid}.json').read_text())
        for name_, uses, desc in sig:
            bases = sorted({c['moves'][m]['frames'][i]['pose'] for m, i in uses})
            if bases == [name_]:  # already wired: the frames carry the new pose
                rows.append(f'| {c["name"]} | `{name_}` | wired | {", ".join(f"`{m}[{i}]`" for m, i in uses)} | {desc} |')
                continue
            if len(bases) > 1:
                bad.append(name_)
            frames = ', '.join(f'`{m}[{i}]`' for m, i in uses)
            rows.append(f'| {c["name"]} | `{name_}` | `{bases[0]}` | {frames} | {desc} |')
    md = f'''# Signature poses: wiring spec (build step; Base says `wired` once a fighter is done)

Generated by `python3 tools/sprite_prompts.py` from `tools/signature_poses.py`. Design by the lead model; the build is a data task (Sonnet), done **in the same commit as each fighter's sprite art**.

**Goal.** Every fighter's combo strings and specials get their own silhouettes (Sheet G of `docs/art/prompts/<FIGHTER>.md`) instead of the shared `punchWind` / `lunge` / `slashWide` poses. Gameplay does not change: ticks, hitboxes, cancels, branches and MP stay as they are.

## Steps per fighter

1. `data/rigs/humanoid.json`: add each new pose as a **copy of its base pose's joint angles** (column Base). The rig fallback then looks exactly as today; only the sprite differs.
2. `data/characters/<fighter>.json`: on each listed frame (`move[frame index]`), change `pose` from the base to the new name. Nothing else on the frame changes.
3. `data/frames/<fighter>.json`: map each new pose to its Sheet G frame (with a `grip` for weapon fighters, so a picked-up weapon can still be drawn).
4. Gates: `npm test` (validator, frames.test: every used pose has art), `npm run build`, `npm run smoke`, `python3 tools/pack_check.py <fighter>`.
5. The character data hash changes, so the server must be redeployed with the client (CLAUDE.md shipping checklist, step 4).

Do not wire a fighter before their art exists: a pose with no frame falls back to the rig, which is fine, but `pack_check` would flag it.

## Poses

| Fighter | New pose | Base (copied) | Frames | Look |
|---|---|---|---|---|
{chr(10).join(rows)}
''' + (f'\n**Check:** {", ".join(bad)} replace more than one base pose; copy the first and confirm by eye.\n' if bad else '')
    (ROOT / 'docs/specs/signature-poses.md').write_text(md)
    print('docs/specs/signature-poses.md', len(rows), 'poses', 'mixed bases:', bad)


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--design' in sys.argv:
        ddir = ROOT / 'docs/art/designs'
        ddir.mkdir(parents=True, exist_ok=True)
        for fid in args or list(DIRECTIONS):
            (ddir / f'{fid.upper()}.md').write_text(build_design(fid))
            print(f'docs/art/designs/{fid.upper()}.md')
        heights = ', '.join(f"{json.loads((ROOT / f'data/characters/{x}.json').read_text())['name']} {json.loads((ROOT / f'data/characters/{x}.json').read_text()).get('rigScale', 1.0):.2f}"
                            for x in ['kael', 'pyra', *DIRECTIONS])
        (ddir / 'LINEUP.md').write_text(LINEUP.format(refs=', '.join(f'`{r}`' for r in STYLE_REFS), heights=heights, style=STYLE))
        return
    done_elsewhere = {'tide'}  # full pack on branch ccr-c23ac369-eypegh (tools/tide_prompts.py), not on main yet
    names = args or [f for f in FIGHTERS if f not in done_elsewhere and not (ROOT / f'data/frames/{f}.json').exists()]
    OUTDIR.mkdir(parents=True, exist_ok=True)
    write_signature_spec()
    for fid in names:
        md = build(fid)
        out = OUTDIR / f'{fid.upper()}.md'
        out.write_text(md)
        print(out.relative_to(ROOT), len(md), 'chars', len(re.findall(r'^## Sheet', md, re.M)), 'sheets')


if __name__ == '__main__':
    main()
