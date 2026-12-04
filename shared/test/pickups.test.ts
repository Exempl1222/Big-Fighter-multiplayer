import { describe, expect, it } from 'vitest';
import {
  BOOMERANG_HALF, Button, ITEM_DROP_EVERY, ITEM_SPECS, MP_MAX, SUMMON_TICKS, addFighter, createWorld, newItem, standings, step,
  type ItemKind, type World,
} from '../src';
import { testChar, testStage } from './fixtures';

const A = Button.Attack, D = Button.Defend;
const tick = (w: World, a = 0, b = 0) => step(w, { 0: a, 1: b });
const run = (w: World, n: number) => { for (let i = 0; i < n; i++) tick(w); };

/** a (team 0) at x=400 facing right, b (team 1) at bx facing left, one `kind` item at a's feet. */
function setup(kind: ItemKind, bx = 700, defs = {}) {
  const w = createWorld(testStage(), 1, undefined, defs);
  const a = addFighter(w, testChar({ id: 'a' }), 0, 0);
  const b = addFighter(w, testChar({ id: 'b' }), 1, 1);
  b.x = bx; b.facing = -1;
  const item = newItem(w, kind, 410, 110);
  return { w, a, b, item };
}
/** pick the item up and let the pick move finish */
const take = (w: World) => { tick(w, A); run(w, 12); };

describe('drinks', () => {
  it('red potion heals, beer restores MP, milk does both; each is used up', () => {
    for (const kind of ['potion', 'beer', 'milk'] as const) {
      const { w, a, item } = setup(kind);
      a.hp = 100; a.mp = 0;
      tick(w, A);
      expect(a.moveId).toBe('item:drink');
      expect(item.gone).toBe(true);
      expect(a.heldItemId).toBeNull();
      const s = ITEM_SPECS[kind];
      expect(a.hp).toBe(100 + (s.heal ?? 0));
      expect(a.mp).toBe(Math.min(MP_MAX, (s.mana ?? 0) + 0.5)); // + one tick of regen
      expect(w.events).toContainEqual({ type: 'item', id: 0, kind, action: 'drink' });
    }
  });
  it('never heals past max HP', () => {
    const { w, a } = setup('potion');
    a.hp = a.def.stats.hp - 10;
    tick(w, A);
    expect(a.hp).toBe(a.def.stats.hp);
  });
});

describe('weapons', () => {
  it('a held sword swaps attack1 / runAttack / jumpAttack for the generic sword moves', () => {
    const { w, a } = setup('sword');
    take(w);
    expect(a.heldItemId).not.toBeNull();
    tick(w, A);
    expect(a.moveId).toBe('item:sword1');
    run(w, 20);
    tick(w, Button.Jump); tick(w);
    tick(w, A);
    expect(a.moveId).toBe('item:swordJump');
  });
  it('sword chain hits a foe in reach', () => {
    const { w, a, b } = setup('sword', 460);
    take(w);
    const hp = b.hp;
    tick(w, A); run(w, 6);
    expect(b.hp).toBeLessThan(hp);
    expect(a.heldItemId).not.toBeNull();
  });
  it('Defend+Attack throws a weapon flat; it flies level and hits', () => {
    const { w, a, b, item } = setup('spear', 800);
    take(w);
    tick(w, D); tick(w, D | A);
    expect(a.moveId).toBe('item:toss');
    run(w, 10);
    expect(item.thrownBy).toBe(0);
    const y0 = item.y;
    tick(w);
    expect(item.y).toBe(y0); // level flight
    const hp = b.hp;
    run(w, 30);
    expect(b.hp).toBe(hp - ITEM_SPECS.spear.hit!.damage);
    expect(item.thrownBy).toBeNull();
  });
  it('a boomerang loops out and back, and a free-handed thrower catches it', () => {
    const { w, a, item } = setup('boomerang', 1500);
    take(w);
    tick(w, D); tick(w, D | A); run(w, 10);
    expect(item.thrownBy).toBe(0);
    let far = 0;
    for (let i = 0; i < BOOMERANG_HALF * 3 && item.thrownBy !== null; i++) { tick(w); far = Math.max(far, item.x - a.x); }
    expect(far).toBeGreaterThan(120);
    expect(item.heldBy).toBe(a.id);
    expect(a.heldItemId).toBe(item.id);
  });
});

describe('throwables', () => {
  it('a shuriken flies flat and is used up on a hit', () => {
    const { w, b, item } = setup('shuriken', 650);
    take(w);
    const hp = b.hp;
    tick(w, A); run(w, 25);
    expect(b.hp).toBe(hp - ITEM_SPECS.shuriken.hit!.damage);
    expect(item.gone).toBe(true);
  });
  it('a net snares', () => {
    const { w, b } = setup('net', 560);
    take(w);
    tick(w, A); run(w, 20);
    expect(b.statuses.some((s) => s.kind === 'snare')).toBe(true);
  });
  it('an attack kicks a loose ball into a foe', () => {
    const w = createWorld(testStage(), 1);
    const a = addFighter(w, testChar({ id: 'a', moves: { ...testChar().moves, attack1: { frames: [{ ticks: 3, pose: 'idle', hitbox: { x: 0, y: 0, w: 50, h: 40, damage: 1, knockback: [0, 0], hitstun: 1, fall: 0 } }] } } }), 0, 0);
    const b = addFighter(w, testChar({ id: 'b' }), 1, 1);
    b.x = 700;
    const ball = newItem(w, 'ball', 440, 110);
    // a is out of pick-up range (40 px), so Attack swings and the swing kicks the ball
    tick(w, A);
    expect(ball.thrownBy).toBe(a.id);
    const hp = b.hp;
    run(w, 40);
    expect(b.hp).toBe(hp - ITEM_SPECS.ball.hit!.damage);
  });
});

describe('scroll', () => {
  it('summons a short-lived helper on the reader team that never counts in standings', () => {
    const hero = testChar({ id: 'hero', stats: { hp: 500 } });
    const { w, a, item } = setup('scroll', 1500, { hero, 'npc-grunt': testChar({ id: 'npc-grunt' }) });
    tick(w, A);
    expect(item.gone).toBe(true);
    expect(w.fighters).toHaveLength(3);
    const s = w.fighters[2]!;
    expect(s.def.id).toBe('hero'); // npc-* defs are never summoned
    expect(s.team).toBe(a.team);
    expect(s.summonedBy).toBe(a.id);
    expect(s.hp).toBe(200);
    expect(s.ai).not.toBeNull();
    expect(standings(w).flatMap((r) => r.seats)).not.toContain(2);
    run(w, SUMMON_TICKS);
    expect(s.state).toBe('ko');
    expect(w.over).toBe(false);
  });
});

describe('item drops rule', () => {
  it('drops a random item every ITEM_DROP_EVERY ticks only when the rule is on', () => {
    const on = createWorld(testStage(), 7, { mode: 'ffa', stocks: 1, timeLimitTicks: 0, stageId: 'test', items: true });
    const off = createWorld(testStage(), 7);
    for (const w of [on, off]) { addFighter(w, testChar(), 0, 0); addFighter(w, testChar(), 1, 1); run(w, ITEM_DROP_EVERY + 1); }
    expect(on.items).toHaveLength(1);
    expect(off.items).toHaveLength(0);
  });
});
