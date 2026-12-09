import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { baseDefId, type CharacterDef } from '@bf/shared';
import { DEFAULT_BINDINGS } from '../src/input/bindings';
import {
  MOVE_GUIDE, PENDING, SIGNATURE_MP, basicsRows, commandLabel, elementColor, guidePassives, guideRows, renderMovesets, stringRows,
} from '../src/moveGuide';
import { BOSS_GUIDE_DEFS, BOSS_DEFS, ROSTER } from '../src/roster';

/** Every guide page: the roster, then each boss's full (last phase) kit. */
const PAGES = [...ROSTER, ...BOSS_GUIDE_DEFS];

const P1 = DEFAULT_BINDINGS[0];
const P2 = DEFAULT_BINDINGS[1];
const byId = (id: string): CharacterDef => ROSTER.find((c) => c.id === id)!;

describe('move guide coverage', () => {
  it('has an entry for every command of every fighter and boss phase', () => {
    for (const def of [...ROSTER, ...BOSS_DEFS]) {
      for (const [cmd, moveId] of Object.entries(def.commands)) {
        expect(MOVE_GUIDE[baseDefId(def.id)]?.moves[moveId], `${def.id} ${cmd} -> ${moveId}`).toBeDefined();
      }
    }
  });

  it('has no orphan entries except the PENDING list', () => {
    const rosterIds = PAGES.map((c) => baseDefId(c.id));
    for (const id of Object.keys(MOVE_GUIDE)) expect(rosterIds, `guide for unknown fighter ${id}`).toContain(id);
    for (const def of PAGES) {
      const real = new Set(Object.values(def.commands));
      for (const moveId of Object.keys(MOVE_GUIDE[baseDefId(def.id)]?.moves ?? {})) {
        if (!real.has(moveId)) expect(PENDING, `orphan guide entry ${def.id}.${moveId}`).toContain(`${baseDefId(def.id)}.${moveId}`);
      }
    }
  });

  it('PENDING only lists entries that exist and are not yet real commands', () => {
    expect(PENDING).toEqual([]);
    for (const p of PENDING) {
      const [id, moveId] = p.split('.') as [string, string];
      expect(MOVE_GUIDE[id]?.moves[moveId]).toBeDefined();
      expect(Object.values(byId(id).commands)).not.toContain(moveId);
    }
  });

  it('descriptions are short and mention repeat / hold inputs where the data needs them', () => {
    for (const def of [...ROSTER, ...BOSS_DEFS]) {
      for (const moveId of Object.values(def.commands)) {
        const e = MOVE_GUIDE[baseDefId(def.id)]!.moves[moveId]!;
        expect(e.desc.length, `${def.id}.${moveId}`).toBeLessThanOrEqual(80);
        expect(e.desc.length).toBeGreaterThan(10);
        const move = def.moves[moveId]!;
        const charges = move.frames.some((f) => f.charge);
        // mirrors repeatButton in shared/src/fighter.ts: a paid, unchained special that spawns a travelling projectile
        const travels = !move.chain && (move.mpCost ?? 0) > 0 && move.frames.some((f) => {
          const p = f.spawn ? def.projectiles?.[f.spawn.projectile] : undefined;
          return !!p && !p.stationary && !p.target && p.speed > 0;
        });
        if (charges) expect(e.desc, `${def.id}.${moveId} charges`).toMatch(/Hold (Attack|Jump)/);
        else if (travels) expect(e.desc, `${def.id}.${moveId} repeats`).toMatch(/[Tt]ap (again )?to repeat|Tap again/);
        else expect(e.desc, `${def.id}.${moveId} does not repeat`).not.toMatch(/repeat/i);
      }
    }
  });
});

describe('guideRows', () => {
  it('labels inputs with the current P1 keys: arrows for directions', () => {
    expect(commandLabel('D>J', P1)).toBe('L → K');
    expect(commandLabel('D>A', P1)).toBe('L → J');
    expect(commandLabel('D^A', P1)).toBe('L ↑ J');
    expect(commandLabel('DvJ', P1)).toBe('L ↓ K');
    expect(commandLabel('D>J', P2)).toBe('/ → .');
    const rebound = { ...P1, defend: 'KeyU', attack: 'KeyI', jump: 'KeyO' };
    expect(commandLabel('D^J', rebound)).toBe('U ↑ O');
  });

  it('follows the command order of the data, with names and MP from the data', () => {
    for (const def of [...ROSTER, ...BOSS_DEFS]) {
      const rows = guideRows(def, P1);
      const cmds = Object.entries(def.commands);
      expect(rows.length).toBe(cmds.length);
      rows.forEach((r, i) => {
        const [cmd, moveId] = cmds[i]!;
        expect(r.input).toBe(commandLabel(cmd, P1));
        expect(r.name).toBe(MOVE_GUIDE[baseDefId(def.id)]!.moves[moveId]!.name);
        expect(r.mp).toBe(def.moves[moveId]!.mpCost ?? 0);
      });
    }
  });

  it('marks exactly the 150-MP special of each fighter as the signature', () => {
    for (const def of PAGES) {
      const rows = guideRows(def, P1);
      expect(rows.filter((r) => r.signature).length, def.id).toBe(1);
      for (const r of rows) expect(r.signature).toBe(r.mp === SIGNATURE_MP);
    }
    expect(guideRows(byId('sable'), P1).find((r) => r.signature)!.name).toBe('Iaido');
  });
});

describe('passives', () => {
  it('shows Mimic for Echo and Perfect Guard for Sable only', () => {
    expect(guidePassives(byId('echo')).map((p) => p.name)).toEqual(['Mimic']);
    expect(guidePassives(byId('sable')).map((p) => p.name)).toEqual(['Perfect Guard']);
    expect(guidePassives(byId('pyra'))).toEqual([]);
  });

  it('every parry / mimic fighter has its passive', () => {
    for (const def of ROSTER) {
      if (def.parry) expect(guidePassives(def).some((p) => p.name === 'Perfect Guard')).toBe(true);
      if (def.mimic) expect(guidePassives(def).some((p) => p.name === 'Mimic')).toBe(true);
    }
  });

  it('Tempest Step appears for Kael only when the def has air jumps', () => {
    const kael = byId('kael');
    expect(guidePassives(kael).map((p) => p.name)).toContain('Tempest Step'); // Kael has stats.airJumps now
    const noJump = { ...kael, stats: { ...kael.stats, airJumps: 0 } } as CharacterDef;
    expect(guidePassives(noJump).map((p) => p.name)).not.toContain('Tempest Step');
    const withStats = { ...kael, stats: { ...kael.stats, airJumps: 1 } } as CharacterDef;
    expect(guidePassives(withStats).map((p) => p.name)).toContain('Tempest Step');
    const withField = { ...kael, airJumps: 1 } as unknown as CharacterDef;
    expect(guidePassives(withField).map((p) => p.name)).toContain('Tempest Step');
  });
});

describe('bosses', () => {
  const malcor = BOSS_DEFS.find((d) => d.id === 'malcor')!;
  const malcor2 = BOSS_DEFS.find((d) => d.id === 'malcor@2')!;

  it('Malcor lists five specials at the start and Collapse once below 50% (the guide page shows the full kit)', () => {
    expect(guideRows(malcor, P1).map((r) => r.name)).toEqual(['Crown Lances', 'Sovereign Step', 'Crown Rise', 'Hollow Grasp', 'Royal Decree']);
    expect(guideRows(malcor2, P1).map((r) => r.name)).toContain('Collapse');
    expect(BOSS_GUIDE_DEFS.map((d) => d.id)).toEqual(['malcor@2', 'solstice@2']);
  });

  it('a phase def shows its boss strings and passives (the pause menu mid-fight)', () => {
    expect(stringRows(malcor2, P1).map((r) => r.name)).toEqual(['Sceptre Drive', 'Exile', 'Gravemark', 'Cancel']);
    expect(guidePassives(malcor2).map((p) => p.name)).toEqual(['Boss', 'Second phase']);
  });
});

describe('basic strings', () => {
  it('Kael lists his branches and cancel with the player keys; fighters without strings list none', () => {
    const rows = stringRows(byId('kael'), P1);
    expect(rows.map((r) => [r.input, r.name])).toEqual([
      ['J J, → J', 'Gale Kick'], ['J J, ↓ J', 'Sweep'], ['J, ↑ J', 'Rising Knee'], ['J (J), L + special', 'Cancel'],
    ]);
    expect(stringRows({ ...byId('kael'), id: 'nobody' }, P1)).toEqual([]); // no guide entry, no strings (fighters gain strings one by one)
  });
});

describe('basics and colours', () => {
  it('lists the basics with the player keys', () => {
    const rows = basicsRows(P1);
    expect(rows.map((r) => r.name)).toEqual(['Attack combo', 'Run', 'Run attack', 'Jump attack', 'Defend', 'Items', 'Specials']);
    expect(rows[0]!.input).toBe('J J J');
    expect(rows[1]!.input).toBe('AA / DD');
    expect(rows[6]!.input).toBe('L → J / K');
  });

  it('name colours are valid css hex', () => {
    for (const def of ROSTER) expect(elementColor(def)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('docs/MOVESETS.md', () => {
  const file = fileURLToPath(new URL('../../docs/MOVESETS.md', import.meta.url));
  const text = renderMovesets(PAGES, P1);

  it('is generated from the guide (UPDATE_MOVESETS=1 npm test rewrites it)', () => {
    if (process.env.UPDATE_MOVESETS === '1') writeFileSync(file, text);
    expect(readFileSync(file, 'utf8')).toBe(text);
  });

  it('covers every fighter', () => {
    for (const def of PAGES) expect(text).toContain(`## ${def.name}`);
  });

  it('lists the bosses under their own heading, after the roster', () => {
    expect(text.indexOf('# Bosses')).toBeGreaterThan(text.indexOf(`## ${ROSTER[ROSTER.length - 1]!.name}`));
    expect(text).toContain('Collapse **SIGNATURE**');
  });
});
