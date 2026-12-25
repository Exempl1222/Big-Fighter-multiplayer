import { baseDefId, type CharacterDef } from '@bf/shared';
import type { KeyMap } from './input/mapping';
import { keyLabel } from './input/bindings';

/**
 * Player-facing moveset guide: one entry per special command of every fighter, plus passives and the shared basics.
 * Pure (no Phaser) so the coverage test can hold it to the data in data/characters and docs/MOVESETS.md can be generated.
 * Descriptions are short (about 70 characters): what the move does and how to use it. Travelling projectile specials
 * repeat when you tap their last button again while MP lasts (`repeatButton` in shared/src/fighter.ts); charge frames
 * hold on the command's last button, so those descriptions name the button to hold.
 */

export interface MoveEntry { name: string; desc: string }
export interface PassiveEntry {
  name: string;
  desc: string;
  /** shown only when the def has the trait; absent = always shown */
  when?: (def: CharacterDef) => boolean;
}
/** One basic-string route. `input` is built from the player's key labels (a = Attack, d = Defend, and the four directions as arrows). */
export interface StringEntry { name: string; desc: string; input: (k: { a: string; d: string; fwd: string; up: string; down: string }) => string }
export interface FighterGuide {
  /** extra basic strings: branches (a direction on a basic's press) and cancels into specials (data: `branches`, `cancel`) */
  strings?: StringEntry[];
  /** move id (the value in `def.commands`) -> entry */
  moves: Record<string, MoveEntry>;
  passives?: PassiveEntry[];
}

/** Moves of a parallel branch that are not in the data yet. Entries are otherwise only allowed for real commands. */
export const PENDING: readonly string[] = [];

/** The one 150-MP special per fighter (docs/ROSTER.md section 3c). */
export const SIGNATURE_MP = 150;

const hasAirJumps = (def: CharacterDef): boolean => {
  const d = def as unknown as { airJumps?: number; stats: { airJumps?: number } };
  return (d.stats.airJumps ?? d.airJumps ?? 0) > 0;
};

export const MOVE_GUIDE: Record<string, FighterGuide> = {
  kael: {
    strings: [
      { name: 'Gale Kick', desc: 'Second hit, then forward + Attack: a dashing kick that pushes foes out.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Sweep', desc: 'Second hit, then down + Attack: a low kick that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Rising Knee', desc: 'First hit, then up + Attack: a short string that launches early.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a punch or kick connects, a special cancels it: Gale Shot after either, Updraft and Downburst after the kick.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      galeShot: { name: 'Gale Shot', desc: 'Fast wind bolt that knocks foes back. Tap again to repeat.' },
      spinKick: { name: 'Updraft', desc: 'Spinning kick that launches foes into the air.' },
      cyclone: { name: 'Cyclone Dash', desc: 'Spin through foes in a dash: three hits, the last knocks down.' },
      downburst: { name: 'Downburst', desc: 'Burst of wind on both sides of you that knocks foes down.' },
      tempestLeap: { name: 'Tempest Leap', desc: 'Rising two-hit leap that ends in a launch.' },
      tornado: { name: 'Tornado', desc: 'Slow vortex that drags foes in and lifts them. Tap to repeat.' },
    },
    passives: [
      { name: 'Tempest Step', desc: 'Press Jump again in the air for a second jump and a fresh air attack.', when: hasAirJumps },
    ],
  },
  brakka: {
    strings: [
      { name: 'Shoulder Charge', desc: 'Second hit, then forward + Attack: an armored advance that is not staggered by hits.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Headbutt', desc: 'First hit, then up + Attack: a short string that stuns, the setup for the grab.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Stomp', desc: 'Second hit, then down + Attack: a low stomp that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Grab cancel', desc: 'Once the second hit connects, Avalanche Grab cancels it: grab, throw and landing quake.', input: (k) => `${k.a} ${k.a}, ${k.d} + ${k.fwd} + Jump` },
    ],
    moves: {
      boulderToss: { name: 'Boulder Toss', desc: 'Lob an arcing boulder that knocks foes down. Tap again to repeat.' },
      groundSlam: { name: 'Ground Slam', desc: 'Slam the ground: a wide shockwave that knocks everyone down.' },
      faultLine: { name: 'Fault Line', desc: 'Crack the ground ahead: a low wave hits up to six foes. Tap to repeat.' },
      seismicUppercut: { name: 'Seismic Uppercut', desc: 'Slow, heavy uppercut that launches foes high.' },
      stoneSkin: { name: 'Stone Skin', desc: 'Armor stance for 5 seconds: hits do not stagger you.' },
      avalancheGrab: { name: 'Avalanche Grab', desc: 'Lunge, grab and slam a foe; the landing quakes nearby foes.' },
    },
    passives: [
      { name: 'Super Armor', desc: 'Heavy specials cannot be interrupted while winding up (hits do less).' },
      { name: 'Avalanche Rush', desc: 'Attack while running grabs instead (50 MP); without the MP, a run attack.', when: (def) => def.runSpecial !== undefined },
    ],
  },
  morrow: {
    strings: [
      { name: 'Arc Bolt', desc: 'Second hit, then forward + Attack: a small straight bolt that keeps foes at range.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Rune Trip', desc: 'Second hit, then down + Attack: a low staff sweep that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Staff Lift', desc: 'First hit, then up + Attack: a quick launcher. Cast Seeker Orbs while they are airborne.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Seeker Orbs after either hit; Force Wave and Glyph Trap after the second.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      seekerOrbs: { name: 'Seeker Orbs', desc: 'Two homing orbs chase the nearest foe. Tap again to repeat.' },
      starfall: { name: 'Starfall', desc: 'Marks the nearest foe, then a star crashes down on them.' },
      glyphTrap: { name: 'Glyph Trap', desc: 'Plant a rune: a foe stepping on it is launched. Up to 2 at once.' },
      ward: { name: 'Ward', desc: 'Shield on you or a near ally: absorbs 80 damage for 5 seconds.' },
      arcaneNova: { name: 'Arcane Nova', desc: 'Blast around you that knocks foes down and stuns them.' },
      forceWave: { name: 'Force Wave', desc: 'Unblockable wave: shoves foes away, reflects shots. Tap to repeat.' },
    },
  },
  vesh: {
    strings: [
      { name: 'Shadow Lunge', desc: 'First hit, then forward + Attack: a dashing claw that closes the gap.', input: (k) => `${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Rising Claw', desc: 'First hit, then up + Attack: a quick launcher.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Wraith Rake', desc: 'Second hit, then forward + Attack: three quick rakes.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Low Claw', desc: 'Second hit, then down + Attack: a low claw that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Umbral Claw after either, Shade Step (cross-up) after the first, Night Mark and Shadow Bind after the second.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      umbralClaw: { name: 'Umbral Claw', desc: 'Lunging claw: three quick hits, the last knocks down.' },
      shadeStep: { name: 'Shade Step', desc: 'Teleport behind the nearest foe, briefly untouchable.' },
      smokeVeil: { name: 'Smoke Veil', desc: 'Turn almost invisible for 3 seconds.' },
      nightfallRise: { name: 'Nightfall Rise', desc: 'Rising strike that launches foes.' },
      shadowBind: { name: 'Shadow Bind', desc: 'Short strike that snares the foe: no walking for 1.5 seconds.' },
      nightMark: { name: 'Night Mark', desc: 'Mark a foe: your next hit on them deals 1.5x and silences them.' },
    },
  },
  tide: {
    strings: [
      { name: 'Tide Push', desc: 'Second hit, then forward + Attack: a heavy slowing push.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Splash Sweep', desc: 'Second hit, then down + Attack: a low slowing sweep that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Spout', desc: 'First hit, then up + Attack: a short launcher.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Undertow after either; Ice Wall and Ice Pillars after the second. Any hit shatters frozen foes.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      undertow: { name: 'Undertow', desc: 'Water bolt that pulls the foe toward you and slows. Tap to repeat.' },
      icePillars: { name: 'Ice Pillars', desc: 'A row of four ice pillars erupts ahead and freezes foes in place.' },
      iceWall: { name: 'Ice Wall', desc: 'Raise a wall that blocks enemy projectiles.' },
      tidalWave: { name: 'Tidal Wave', desc: 'Wave that carries foes along, hitting repeatedly. Tap to repeat.' },
      geyser: { name: 'Geyser', desc: 'A geyser erupts ahead and launches foes.' },
    },
  },
  pyra: {
    strings: [
      { name: 'Flare Lash', desc: 'Second hit, then forward + Attack: a low whip of flame that sets the foe burning.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Cinder Sweep', desc: 'Second hit, then down + Attack: a low sweep of flame that trips; on a burning foe it ignites the burn for bonus damage.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Rising Flare', desc: 'First hit, then up + Attack: a quick launcher; Jump right after chases with a jump attack.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a punch or kick connects, a special cancels it: Ember Volley after either, Inferno Dive after the kick.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      emberVolley: { name: 'Ember Volley', desc: 'Three embers that set foes burning. Tap again to repeat.' },
      infernoDive: { name: 'Inferno Dive', desc: 'Leap, then dive down in flames: knocks down and burns.' },
      kindle: { name: 'Kindle', desc: 'Palm push: a burning foe ignites for +90 damage.' },
      phoenixRise: { name: 'Phoenix Rise', desc: 'Rising fire strike that launches and burns.' },
      detonation: { name: 'Detonation', desc: 'Huge blast around you. Costs you 30 HP, long recovery.' },
    },
  },
  sable: {
    strings: [
      { name: 'Lunge', desc: 'Second hit, then forward + Attack: a long thrust that pushes foes out.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Rising Slash', desc: 'First hit, then up + Attack: a quick launcher. Jump right after it connects to chase.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Ankle Cut', desc: 'Second hit, then down + Attack: a low cut that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Crescent Slash after either, Rising Edge and Iaido after the second hit.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      crescentSlash: { name: 'Crescent Slash', desc: 'Wide sword arc that knocks foes down.' },
      riposte: { name: 'Riposte', desc: 'Counter stance: the first hit you take is nullified, then you strike back.' },
      iaido: { name: 'Iaido', desc: 'Hold Jump to sheathe longer: a wider, harder cut, then you land past them.' },
      risingEdge: { name: 'Rising Edge', desc: 'Rising slash that launches foes.' },
      severingWave: { name: 'Severing Wave', desc: 'Slash wave that cuts through up to four foes. Tap again to repeat.' },
    },
    passives: [
      { name: 'Perfect Guard', desc: 'Defend just before a hit lands to parry: no damage, the attacker is stunned.', when: (d) => d.parry === true },
    ],
  },
  wren: {
    strings: [
      { name: 'Point Blank', desc: 'Second shot, then forward + Attack: a heavy arrow at point-blank range that pushes foes back.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Hook Trip', desc: 'Second shot, then down + Attack: a low bow hook that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Bow Upper', desc: 'First shot, then up + Attack: a bow bash that launches; Jump right after chases with a jump attack.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a shot hits (or is blocked), a special cancels it: Volley after either shot, Snare Arrow or Retreat Shot after the second.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      volley: { name: 'Volley', desc: 'Fan of three arrows. Tap again to repeat.' },
      chargedShot: { name: 'Charged Shot', desc: 'Hold Attack to charge, release to fire a faster, harder piercing arrow.' },
      snareArrow: { name: 'Snare Arrow', desc: 'Arrow that roots the foe in place. Tap again to repeat.' },
      retreatShot: { name: 'Retreat Shot', desc: 'Hop backwards and fire an arrow. Tap again to repeat.' },
      thornline: { name: 'Thornline', desc: 'Plant a row of thorns that snare anyone who crosses them.' },
      wildsong: { name: 'Wildsong', desc: 'Play a song: pulses that lift foes standing close. You are open while playing.' },
    },
  },
  rook: {
    strings: [
      { name: 'Wrench Swing', desc: 'Second hit, then forward + Attack: a heavy wrench swing that pushes foes away.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Gear Trip', desc: 'Second hit, then down + Attack: a low swipe that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Bolt Jab', desc: 'First hit, then up + Attack: a quick launcher; Jump right after chases with a jump attack.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cancel', desc: 'Once a punch or swing connects, a special cancels it: Wrench Toss after either, Steam Vent after the second hit.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      deployTurret: { name: 'Deploy Turret', desc: 'A turret that shoots the nearest foe. Up to two; a third replaces the oldest.' },
      overclock: { name: 'Overclock', desc: 'Haste for 4 seconds: faster moves and attacks, and faster turrets.' },
      recall: { name: 'Recall', desc: 'Pick your turrets back up and get 40 MP back for each. Needs a turret.' },
      wrenchToss: { name: 'Wrench Toss', desc: 'Throw a wrench in an arc. Tap again to repeat.' },
      steamVent: { name: 'Steam Vent', desc: 'Steam burst around you that knocks foes back.' },
      empBurst: { name: 'EMP Burst', desc: 'Wipes nearby enemy shots and helpers and briefly stuns foes.' },
    },
  },
  echo: {
    strings: [
      { name: 'Glitch Jab', desc: 'Second hit, then forward + Attack: a jab that pushes foes out.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Skip', desc: 'First hit, then up + Attack: a short launcher. Jump right after it connects to chase.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Static Sweep', desc: 'Second hit, then down + Attack: a low sweep that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, Sample cancels it; after the second hit Playback (the copy is the ender) and Bass Drop too.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      playback: { name: 'Playback', desc: 'Fire back the stored special. Nothing stored: a stunning bolt.' },
      sample: { name: 'Sample', desc: 'Arm a 5 s ward: the next special that hits you is caught unharmed for Playback.' },
      echoClone: { name: 'Echo Clone', desc: 'A clone appears past the foe and copies your inputs, mirrored.' },
      bassDrop: { name: 'Bass Drop', desc: 'Shockwave around you that stuns nearby foes.' },
      rewind: { name: 'Rewind', desc: 'Warp back to where you stood 2 seconds ago, regaining half the HP lost.' },
      mutePulse: { name: 'Mute Pulse', desc: 'Silences every foe in range: no specials for a few seconds.' },
    },
    passives: [
      { name: 'Mimic', desc: 'A special that hits you is stored; Playback fires the last one back.', when: (d) => d.mimic === true },
    ],
  },
  // Campaign bosses (docs/specs/bosses.md). A phase def (`malcor@2`) reads its base id's entry, so the pause menu works mid-fight.
  malcor: {
    strings: [
      { name: 'Sceptre Drive', desc: 'Second hit, then forward + Attack: an armoured lunge that shoves foes away.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Exile', desc: 'First hit, then up + Attack: an armoured launcher. Jump cancel to chase, or cancel into Lances.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Gravemark', desc: 'Second hit, then down + Attack: a low sweep that trips.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Crown Lances after any hit, Sovereign Step after Exile or the third hit.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      crownLances: { name: 'Crown Lances', desc: 'Three homing lances (five below 50% HP). Tap again to repeat.' },
      sovereignStep: { name: 'Sovereign Step', desc: 'Teleport behind the farthest foe and strike. Jump cancel to chase.' },
      crownRise: { name: 'Crown Rise', desc: 'Armoured launcher, the juggle opener for the Lances. Jump cancel to chase.' },
      hollowGrasp: { name: 'Hollow Grasp', desc: 'Slow shadow orb that drags foes in and snares them. Tap again to repeat.' },
      royalDecree: { name: 'Royal Decree', desc: 'Summon two Scrappers to fight for him (Bruisers below 50% HP).' },
      collapse: { name: 'Collapse', desc: 'Below 50% HP only. The floor goes dark, then glows: jump on the glow.' },
    },
    passives: [
      { name: 'Boss', desc: 'Takes half damage from the third air hit of a juggle; heavy enders are armoured.' },
      { name: 'Second phase', desc: 'Below 50% HP: a roar with 8 s of armour, faster MP, Collapse unlocks and every special hits harder (Sovereign Step leaves an afterimage).' },
    ],
  },
  solstice: {
    strings: [
      { name: 'Rime Lock', desc: 'Second hit, then forward + Attack: an ice palm that freezes. Cancel into Flare Step to shatter.', input: (k) => `${k.a} ${k.a}, ${k.fwd} ${k.a}` },
      { name: 'Steam Rise', desc: 'First hit, then up + Attack: an armoured launcher. Jump cancel to chase.', input: (k) => `${k.a}, ${k.up} ${k.a}` },
      { name: 'Cinder Sweep', desc: 'Second hit, then down + Attack: a low trip that burns.', input: (k) => `${k.a} ${k.a}, ${k.down} ${k.a}` },
      { name: 'Cancel', desc: 'Once a hit connects, a special cancels it: Bolts after the first hit, Pillar of Ash after the third, any after the second.', input: (k) => `${k.a} (${k.a}), ${k.d} + special` },
    ],
    moves: {
      frostfireBolts: { name: 'Frostfire Bolts', desc: 'An ice bolt that slows, then a fire bolt that ignites. Tap again to repeat.' },
      flareStep: { name: 'Flare Step', desc: 'Fire dash that burns and shatters a frozen foe. Jump cancel to chase.' },
      pillarOfAsh: { name: 'Pillar of Ash', desc: 'Fire geyser ahead that launches, a juggle tool.' },
      rimeRing: { name: 'Rime Ring', desc: 'Slows foes around her, then ice spikes freeze them. Jump cancel after.' },
      twinAura: { name: 'Twin Aura', desc: 'Fire and ice aura: armour and haste for 5 seconds (8 below 40% HP).' },
      equinox: { name: 'Equinox', desc: 'A row of ice pillars freezes, then fire ripples along it and shatters.' },
    },
    passives: [
      { name: 'Boss', desc: 'Takes half damage from the third air hit of a juggle; heavy enders are armoured.' },
      { name: 'Meltdown', desc: 'Below 40% HP: a roar with 5 s of haste, faster MP, four Frostfire Bolts and a longer Twin Aura.' },
    ],
  },
};

export interface GuideRow { input: string; name: string; mp: number; desc: string; signature: boolean }

const DIR: Record<string, string> = { '>': '→', 'v': '↓', '^': '↑' };

/** "D>J" -> "L → K" with the player's key labels: Defend, a direction arrow (forward is relative to facing), Attack or Jump. */
export function commandLabel(cmd: string, keys: KeyMap): string {
  const dir = DIR[cmd[1]!] ?? cmd[1]!;
  const end = cmd[2] === 'J' ? keys.jump : keys.attack;
  return `${keyLabel(keys.defend)} ${dir} ${keyLabel(end)}`;
}

/** Specials of `def` in command order (the order of `def.commands`), skipping any move the guide does not know. */
export function guideRows(def: CharacterDef, keys: KeyMap): GuideRow[] {
  const entries = MOVE_GUIDE[baseDefId(def.id)]?.moves ?? {};
  const rows: GuideRow[] = [];
  for (const [cmd, moveId] of Object.entries(def.commands)) {
    const e = entries[moveId];
    if (!e) continue;
    const mp = def.moves[moveId]?.mpCost ?? 0;
    rows.push({ input: commandLabel(cmd, keys), name: e.name, mp, desc: e.desc, signature: mp === SIGNATURE_MP });
  }
  return rows;
}

export function guidePassives(def: CharacterDef): { name: string; desc: string }[] {
  return (MOVE_GUIDE[baseDefId(def.id)]?.passives ?? []).filter((p) => !p.when || p.when(def)).map(({ name, desc }) => ({ name, desc }));
}

export interface StringRow { input: string; name: string; desc: string }

/** Extra basic strings of `def` (branches and cancels) with the player's key labels; empty for fighters without any. */
export function stringRows(def: CharacterDef, keys: KeyMap): StringRow[] {
  const k = { a: keyLabel(keys.attack), d: keyLabel(keys.defend), fwd: '→', up: '↑', down: '↓' };
  return (MOVE_GUIDE[baseDefId(def.id)]?.strings ?? []).map((s) => ({ input: s.input(k), name: s.name, desc: s.desc }));
}

export interface BasicRow { input: string; name: string; desc: string }

/** Moves everyone has. Inputs use the player's key labels. */
export function basicsRows(keys: KeyMap): BasicRow[] {
  const a = keyLabel(keys.attack), j = keyLabel(keys.jump), d = keyLabel(keys.defend);
  const l = keyLabel(keys.left), r = keyLabel(keys.right);
  return [
    { input: `${a} ${a} ${a}`, name: 'Attack combo', desc: 'Tap Attack three times; the third hit knocks down.' },
    { input: `${l}${l} / ${r}${r}`, name: 'Run', desc: 'Double-tap a direction and hold it.' },
    { input: `Run + ${a}`, name: 'Run attack', desc: 'Attack while running for a heavier hit.' },
    { input: `${j}, then ${a}`, name: 'Jump attack', desc: 'Attack in the air.' },
    { input: `Hold ${d}`, name: 'Defend', desc: 'Blocks hits from the front; grabs and unblockables get through.' },
    { input: a, name: 'Items', desc: 'Attack next to an item picks it up; Attack again throws it, in the air too. No running with a crate or barrel.' },
    { input: `${d} → ${a} / ${j}`, name: 'Specials', desc: 'Defend, a direction, then Attack or Jump (see the table). Costs MP.' },
  ];
}

/** CSS colour for a fighter's name: the theme tint, lightened until it reads on the dark menu background. */
export function elementColor(def: CharacterDef): string {
  let r = (def.theme.tint >> 16) & 255, g = (def.theme.tint >> 8) & 255, b = def.theme.tint & 255;
  const lum = (): number => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  while (lum() < 0.6) { r += (255 - r) * 0.15; g += (255 - g) * 0.15; b += (255 - b) * 0.15; }
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** The guide as markdown (docs/MOVESETS.md), with the given keys (the tests pass the default P1 keys). */
export function renderMovesets(roster: readonly CharacterDef[], keys: KeyMap): string {
  const out: string[] = [
    '# Movesets',
    '',
    '<!-- Generated from client/src/moveGuide.ts by client/test/moveGuide.test.ts. Edit moveGuide.ts, then run `UPDATE_MOVESETS=1 npm test`. -->',
    '',
    `In-game: title menu, Moves; or Moves in the pause menu. Inputs below use the default Player 1 keys (Attack ${keyLabel(keys.attack)}, Jump ${keyLabel(keys.jump)}, Defend ${keyLabel(keys.defend)}); arrows are directions (forward is the way you face).`,
    '',
    '## Basics',
    '',
    '| Input | Move | What it does |',
    '|---|---|---|',
    ...basicsRows(keys).map((b) => `| ${b.input} | ${b.name} | ${b.desc} |`),
    '',
    'Travelling projectile specials repeat when you tap their last button again while you have MP. Charge moves hold on their last button.',
    '',
  ];
  for (const def of roster) {
    if (def.boss && !out.includes('# Bosses')) out.push('# Bosses', '', 'Campaign bosses, shown with their full kit (the moves of their last phase). Local character select only, for testing.', '');
    out.push(`## ${def.name}`, '', '| Input | Special | MP | What it does |', '|---|---|---|---|');
    for (const r of guideRows(def, keys)) out.push(`| ${r.input} | ${r.name}${r.signature ? ' **SIGNATURE**' : ''} | ${r.mp} | ${r.desc} |`);
    const strings = stringRows(def, keys);
    if (strings.length > 0) out.push('', '| Basic string | Move | What it does |', '|---|---|---|', ...strings.map((r) => `| ${r.input} | ${r.name} | ${r.desc} |`));
    const ps = guidePassives(def);
    if (ps.length > 0) out.push('', ...ps.map((p) => `- **${p.name}** (passive): ${p.desc}`));
    out.push('');
  }
  return out.join('\n');
}
