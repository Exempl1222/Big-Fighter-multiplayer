import { describe, it, expect } from 'vitest';
import { validateRig, validateCharacter, validateStage, REQUIRED_MOVES } from '../src/schema';
import type { RigDef } from '../src/schema';

const rigJson = () => ({
  id: 'r',
  parts: [
    { name: 'torso', parent: null, offset: [0, 0], pivot: [0, 0], length: 10, width: 5, shape: 'rect', layer: 0 },
    { name: 'head', parent: 'torso', offset: [0, 10], pivot: [0, 0], length: 4, width: 4, shape: 'circle', layer: 1 },
  ],
  poses: { stand: { torso: 0, head: 5 } },
});

const rig = (): RigDef => {
  const r = validateRig(rigJson());
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};

const charJson = () => {
  const moves: Record<string, unknown> = {};
  for (const m of REQUIRED_MOVES) moves[m] = { frames: [{ ticks: 1, pose: 'stand' }] };
  return {
    id: 'c', name: 'C', rig: 'r', rigScale: 1,
    theme: { element: 'fire', tint: 0xff0000, accent: 0x00ff00 },
    stats: { hp: 100, walkX: 1, walkZ: 1, runX: 2, jumpVy: 5, weight: 1, hurtbox: { w: 10, h: 20 } },
    moves, commands: {},
  } as any;
};

const stageJson = () => ({
  id: 's', name: 'S', width: 800, depth: 100, horizonY: 50,
  colors: { sky: 1, ground: 2 },
  spawns: [{ x: 1, z: 1 }, { x: 2, z: 2 }],
  crates: [],
});

describe('schema', () => {
  it('validateRig accepts the reserved rootY pose key', () => {
    const j = rigJson();
    (j.poses.stand as Record<string, number>).rootY = -5;
    expect(validateRig(j).ok).toBe(true);
  });
  it('accepts a minimal valid rig', () => {
    expect(validateRig(rigJson()).ok).toBe(true);
  });

  it('rejects a part whose parent is unknown', () => {
    const j = rigJson();
    j.parts[1].parent = 'ghost';
    const r = validateRig(j);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('parts[1].parent: unknown parent "ghost"');
  });

  it('accepts a valid character', () => {
    const r = validateCharacter(charJson(), rig());
    expect(r.ok).toBe(true);
  });

  it('rejects a move frame with an unknown pose', () => {
    const j = charJson();
    j.moves.attack1.frames = [
      { ticks: 1, pose: 'stand' }, { ticks: 1, pose: 'stand' }, { ticks: 1, pose: 'jab' },
    ];
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('moves.attack1.frames[2].pose: unknown pose "jab"');
  });

  it('rejects a character missing a required move', () => {
    const j = charJson();
    delete j.moves.throw;
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('missing move "throw"');
  });

  it('rejects a command pointing at an unknown move', () => {
    const j = charJson();
    j.commands['D>A'] = 'fireball';
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('commands.D>A: unknown move "fireball"');
  });

  it('rejects ticks of 0', () => {
    const j = charJson();
    j.moves.idle.frames[0].ticks = 0;
    const r = validateCharacter(j, rig());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('moves.idle.frames[0].ticks');
  });

  it('rejects a stage with one spawn', () => {
    const j = stageJson();
    j.spawns = [{ x: 1, z: 1 }];
    const r = validateStage(j);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toContain('spawns');
    expect(validateStage(stageJson()).ok).toBe(true);
  });

  describe('v2', () => {
    const v2Json = () => {
      const j = charJson();
      j.weapon = { kind: 'bow', length: 30 };
      j.projectiles = {
        bolt: { w: 10, h: 6, speed: 8, ttl: 40, pierce: 2, element: 'fire', hit: { damage: 5, knockback: [2, 1], hitstun: 8, fall: 0, status: { kind: 'burn', ticks: 60 } } },
        wall: { w: 20, h: 40, speed: 0, ttl: 90, stationary: true, blocksProjectiles: true, element: 'ice' },
        charged: { w: 8, h: 8, speed: 6, ttl: 50, element: 'fire', chargeScale: { damage: [4, 12], speed: [5, 10] }, hit: { damage: 4, knockback: [1, 1], hitstun: 6, fall: 0 } },
      };
      j.turret = { ttl: 300, fireEvery: 30, projectile: 'bolt', overclockTicks: 90 };
      j.afterimage = { ticks: 60, damageMult: 0.6 };
      j.moves.special = { mpCost: 10, frames: [
        { ticks: 2, pose: 'stand', charge: { maxTicks: 30 }, requires: 'target' },
        { ticks: 2, pose: 'stand', teleport: { to: 'behindTarget' }, selfStatus: { kind: 'shield', ticks: 60, amount: 20 } },
        { ticks: 2, pose: 'stand', spawn: { projectile: 'bolt', count: 3, vzSpread: 1 }, counter: { move: 'idle' } },
        { ticks: 2, pose: 'stand', helper: { kind: 'turret' }, allyStatus: { status: { kind: 'slow', ticks: 10 }, range: 100 }, refundMp: 5 },
        { ticks: 2, pose: 'stand', helper: { kind: 'afterimage' }, hitbox: { x: 1, y: 2, w: 3, h: 4, damage: 1, knockback: [1, 1], hitstun: 3, fall: 0, rehit: 4, status: { kind: 'stun', ticks: 5 } } },
        { ticks: 2, pose: 'stand', helper: { command: 'overclock' }, requires: 'turret' },
      ] };
      return j;
    };
    const errs = (j: unknown) => { const r = validateCharacter(j, rig()); return r.ok ? '' : r.errors.join('\n'); };

    it('accepts a full v2 character fixture', () => {
      expect(errs(v2Json())).toBe('');
    });
    it('rejects spawn of unknown projectile', () => {
      const j = v2Json();
      j.moves.special.frames[2].spawn.projectile = 'nope';
      expect(errs(j)).toContain('spawn.projectile: unknown projectile "nope"');
    });
    it('rejects counter to unknown move', () => {
      const j = v2Json();
      j.moves.special.frames[2].counter.move = 'nope';
      expect(errs(j)).toContain('counter.move: unknown move "nope"');
    });
    it('rejects turret helper without turret def', () => {
      const j = v2Json();
      delete j.turret;
      expect(errs(j)).toContain('helper.kind "turret" requires a turret def');
    });
    it('rejects afterimage helper without afterimage def', () => {
      const j = v2Json();
      delete j.afterimage;
      expect(errs(j)).toContain('helper.kind "afterimage" requires an afterimage def');
    });
    it('rejects unknown status kind', () => {
      const j = v2Json();
      j.moves.special.frames[1].selfStatus.kind = 'wet';
      expect(errs(j)).toContain('selfStatus.kind: unknown status kind "wet"');
    });
    it('rejects chargeScale without a charge frame', () => {
      const j = v2Json();
      delete j.moves.special.frames[0].charge;
      expect(errs(j)).toContain('chargeScale requires a move frame with charge');
    });
    it('rejects bad weapon kind, requires and helper command', () => {
      const j = v2Json();
      j.weapon.kind = 'axe';
      j.moves.special.frames[0].requires = 'nothing';
      j.moves.special.frames[5].helper = { command: 'explode' };
      const e = errs(j);
      expect(e).toContain('weapon.kind');
      expect(e).toContain('requires');
      expect(e).toContain('helper');
    });
    it('rejects bad numeric fields when present', () => {
      const j = v2Json();
      j.projectiles.bolt.speed = 'fast';
      j.turret.fireEvery = 'x';
      j.afterimage.damageMult = null;
      j.moves.special.frames[3].refundMp = 'a';
      const e = errs(j);
      expect(e).toContain('projectiles.bolt.speed');
      expect(e).toContain('turret.fireEvery');
      expect(e).toContain('afterimage.damageMult');
      expect(e).toContain('refundMp');
    });
    it('accepts a positive zRange and rejects zero, negative or non-numeric ones', () => {
      const j = v2Json();
      j.projectiles.wall.zRange = 30;
      expect(errs(j)).toBe('');
      for (const bad of [0, -5, 'wide']) {
        j.projectiles.wall.zRange = bad;
        expect(errs(j)).toContain('projectiles.wall.zRange: expected positive number');
      }
    });
    it('rejects a non-positive charge.maxTicks', () => {
      const j = v2Json();
      for (const bad of [0, -3]) {
        j.moves.special.frames[0].charge.maxTicks = bad;
        expect(errs(j)).toContain('charge.maxTicks: expected positive number');
      }
      j.moves.special.frames[0].charge.maxTicks = 1;
      expect(errs(j)).toBe('');
    });
    it("requires a positive ticksAgo for teleport to 'history'", () => {
      const j = v2Json();
      const tp = (v: unknown) => { j.moves.special.frames[1].teleport = v === undefined ? { to: 'history' } : { to: 'history', ticksAgo: v }; return errs(j); };
      expect(tp(undefined)).toContain('teleport.ticksAgo: expected positive number');
      expect(tp(0)).toContain('teleport.ticksAgo: expected positive number');
      expect(tp(-4)).toContain('teleport.ticksAgo: expected positive number');
      expect(tp(30)).toBe('');
    });
    it('rejects turret def projectile that is unknown', () => {
      const j = v2Json();
      j.turret.projectile = 'nope';
      expect(errs(j)).toContain('turret.projectile: unknown projectile "nope"');
    });
    it('accepts a positive integer turret.maxActive and rejects anything else', () => {
      const j = v2Json();
      j.turret.maxActive = 2;
      expect(errs(j)).toBe('');
      for (const bad of [0, -1, 1.5, 'two']) {
        j.turret.maxActive = bad;
        expect(errs(j)).toContain('turret.maxActive: expected positive integer');
      }
    });
    it('group 4 fields: airJumps, pull, armor, armor status and landing shocks', () => {
      const ok = v2Json();
      ok.stats.airJumps = 1;
      ok.projectiles.bolt.pull = 3; ok.projectiles.bolt.pullRange = 160;
      ok.moves.special.frames[0].armor = true;
      ok.moves.special.frames[1].selfStatus = { kind: 'armor', ticks: 150 };
      ok.moves.special.frames[2].release = { damage: 9, knockback: [1, 1], hitstun: 4, fall: 100,
        landingShock: { w: 240, damage: 45, knockback: [3, 8], hitstun: 14, fall: 100, zRange: 60 } };
      expect(errs(ok)).toBe('');
      const bad = (edit: (j: any) => void) => { const j = v2Json(); edit(j); return errs(j); };
      expect(bad((j) => { j.stats.airJumps = 1.5; })).toContain('stats.airJumps: expected integer >= 0');
      expect(bad((j) => { j.projectiles.bolt.pull = -1; j.projectiles.bolt.pullRange = 10; })).toContain('projectiles.bolt.pull: expected positive number');
      expect(bad((j) => { j.projectiles.bolt.pull = 3; })).toContain('projectiles.bolt: pull and pullRange go together');
      expect(bad((j) => { j.moves.special.frames[0].armor = 'yes'; })).toContain('moves.special.frames[0].armor: expected boolean');
      expect(bad((j) => { j.moves.special.frames[2].release = { damage: 9, knockback: [1, 1], hitstun: 4, fall: 100, landingShock: { w: 0, damage: 1, knockback: [1], hitstun: 1, fall: 1, zRange: 60 } }; }))
        .toMatch(/landingShock\.w: expected positive number[\s\S]*landingShock\.knockback: expected \[number, number\]/);
    });
  });
});
