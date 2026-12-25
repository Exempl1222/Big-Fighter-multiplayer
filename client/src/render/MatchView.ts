import Phaser from 'phaser';
import { ITEM_SPECS, isBotSeat, type Fighter, type RigDef, type StageDef, type World, moveOf } from '@bf/shared';
import { carriesOverhead, carryBob, fighterPose, fighterPoseRef, spritePose } from './pose';
import { COPY_TINTS, nextCopy } from './copies';
import { framesFor, marksHand, type FrameSet } from './frames';
import { ITEM_SPIN, crackLevel, isHeldKind, itemKey, itemScale } from './itemArt';
import { Hud } from '../hud';
import { PARTICLE_GRAVITY, PARTICLE_LIFE, castVelocity, effectsFor, fxHash, launchVelocity, particleStart, particleVelocity, type Effect, type FxContext, type ParticleStyle } from '../fx';
import { castStyle, elementFx, elementOf, isSpecialSource, sparkAngle, startsSpecial, swooshFor, type Swoosh } from './elementFx';
import { DIVE_SPLASH_TICKS, drawDiveSplash, drawSwoosh } from './elementDraw';
import { BOX_COLORS, boxesEnabled, boxesFor } from './debugBoxes';
import { RigView } from './RigView';
import { fxKey, skinFor, type FxSprite } from './skins';
import { viewExtras } from './aura';
import { ProjectileViews } from './ProjectileView';
import { SpritePool, drawSwooshSprite } from './spriteFx';
import { hasFxAnim } from './fxAnim';
import { ArtPool, drawDiveArt, drawSwooshArt, COLLAPSE_TICKS, RIME_TICKS, drawCollapse, drawCollapseFloor, drawFrost, drawRimeRing, strikeElement, type RimeRing } from './swooshArt';
import { HelperViews } from './HelperView';
import { BODY_H, StatusView } from './StatusView';
import type { BodyBox } from './statusIcons';
import { Whirl } from './whirl';
import { launchLift, statusVisual } from './visuals';
import { AUDIO } from '../audio/audio';
import { backdropFill, createBackdrop } from './backdrop';
import { EntranceView, entranceOf } from './entrance';
import { soundsFor, WorldSounds } from '../audio/sounds';
import { teamColor } from '../teams';

import { SCREEN_H, SCREEN_W, cameraTarget } from './camera';
import { RES } from './resolution';

export { SCREEN_H, SCREEN_W };
const FLOOR_MARGIN = 60; // world px of ground kept visible below the floor's front edge
const BURST_LIFE_MS = 220;
/** Ticks a thrown item takes to ease from the hands it left onto its real flight path. */
const THROW_EASE_TICKS = 8;
/** Camera easing time constants (seconds to cover ~63% of the gap): pans and zooms glide instead of snapping when a
 *  fighter spawns, dashes or turns. Zooming out is quicker than zooming in so a newcomer is not off screen for long. */
const CAMERA_PAN_TAU = 0.3;
const CAMERA_ZOOM_OUT_TAU = 0.45;
const CAMERA_ZOOM_IN_TAU = 0.9;

interface Particle { style: ParticleStyle; x: number; y: number; z: number; vx: number; vy: number; age: number; color: number; spin: number }
interface Burst { x: number; y: number; z: number; color: number; size: number; age: number; spin: number; /** a second burst on the same spot: only its shockwave, or the spikes pile up into a flower */ wave: boolean }

/** Sprite, on-screen size (px) and blend per particle style. Glowing styles add light; smoke and debris do not. */
const PARTICLE_SPRITE: Record<ParticleStyle, { tex: FxSprite; px: number; add: boolean }> = {
  spark: { tex: 'spark', px: 15, add: false },
  ember: { tex: 'flame', px: 13, add: false },
  frost: { tex: 'frost', px: 13, add: false },
  leaf: { tex: 'leaf', px: 12, add: false },
  puff: { tex: 'smoke', px: 20, add: false },
  wisp: { tex: 'wisp', px: 16, add: false },
  rock: { tex: 'rock', px: 10, add: false },
  drop: { tex: 'drop', px: 10, add: false },
  rune: { tex: 'rune', px: 15, add: false },
  smoke: { tex: 'shade', px: 26, add: false },
  pixel: { tex: 'square', px: 6, add: false },
  note: { tex: 'note', px: 14, add: false },
  steam: { tex: 'smoke', px: 17, add: false },
};
/** The most of a style one spot holds: the big slow ones hide a fighter soonest. */
const CROWD: Partial<Record<ParticleStyle, number>> = { smoke: 6, rune: 8, puff: 10, steam: 8, note: 8 };
/** Styles that swell as they fade (smoke-like). */
const SWELL: ReadonlySet<ParticleStyle> = new Set(['puff', 'steam']);
/** Styles whose art points somewhere: turned along their flight (degrees the art is off pointing right). The rest stay upright or tumble. */
const POINTS: Partial<Record<ParticleStyle, number>> = { smoke: 0, drop: 90 };
const UPRIGHT: ReadonlySet<ParticleStyle> = new Set(['note', 'pixel', 'rune', 'ember', 'puff', 'steam']);

export interface Offset { dx: number; dy: number; dz: number }

/** Hollowed mini-bosses: the roster skin, tinted by the crown's curse. */
const HOLLOW_TINT = 0xb08cff;

/** NPCs and summons fade out a second after they are KO'd or leave, so the field does not fill with bodies. */
function goneFade(w: World, f: Fighter, tick: number): number {
  // bot friends out of lives fade too (they sit out the rest of the run)
  if (f.state !== 'ko' || (f.ai === null && f.summonedBy === null && !isBotSeat(w, f)) || f.outAt < 0) return 1;
  return Math.max(0, Math.min(1, 1 - (tick - f.outAt - 30) / 20));
}

/** Who the camera keeps in view: everyone still in the match; in a campaign, the players plus enemies close to them. */
/** Locally played fighters, P1 first: not AI, not a summon, not a campaign bot friend. */
function humans(w: World): Fighter[] {
  return w.fighters.filter((f) => f.ai === null && f.summonedBy === null && !isBotSeat(w, f));
}

function framed(w: World): Fighter[] {
  const live = w.fighters.filter((f) => f.state !== 'ko' || f.respawnAt >= 0);
  if (!w.campaign) return live.length > 0 ? live : w.fighters;
  const players = w.fighters.filter((f) => f.ai === null && f.summonedBy === null);
  const near = live.filter((f) => f.ai !== null && players.some((p) => Math.abs(p.x - f.x) < 420));
  return [...players, ...near];
}

/**
 * Everything drawn for a match: stage, fighters, crates, projectiles, helpers, particles, camera and HUD.
 * Shared by the local and online versus scenes; it only reads the World it is handed each frame (a World may be
 * replaced between frames, as after a rollback), so the owner decides how that world is produced.
 */
export class MatchView {
  readonly hud: Hud;
  private readonly hudCam: Phaser.Cameras.Scene2D.Camera;
  private readonly views: RigView[] = [];
  /** the frame set each view was built with: a boss phase with its own art rebuilds the view */
  private readonly viewSets: (FrameSet | null)[] = [];
  private readonly shadows: Phaser.GameObjects.Graphics;
  /** one Graphics per item id, created when the item first appears (drops, waves) */
  private readonly crates: Phaser.GameObjects.Image[] = [];
  /** crack level each item's graphics was last drawn with */
  private readonly crateCracks: (0 | 1 | 2)[] = [];
  private readonly statusViews: StatusView[] = [];
  private readonly whirl = new Whirl();
  private readonly projViews: ProjectileViews;
  private readonly helperViews: HelperViews;
  private readonly entrance: EntranceView;
  private readonly fxGfx: Phaser.GameObjects.Graphics;
  /** element swooshes over active hitboxes (redrawn every frame) */
  private readonly swooshGfx: Phaser.GameObjects.Graphics;
  /** `?boxes=1`: the sim's hurt/hit/grab/projectile boxes */ private readonly boxGfx: Phaser.GameObjects.Graphics | null;
  /** fx sprites for swooshes (charged cut, fire areas), drawn under the code shapes */
  private readonly swooshSprites: SpritePool;
  /** pixel-art swooshes and the dive splash */
  private readonly art: ArtPool;
  /** last moveId seen per fighter, to spot the first frame of a special (cast flare) */
  private prevMove: (string | null)[] = [];
  /** Inferno Dive: was the caster airborne last tick, and the sim tick it landed on (drives the splash visual) */
  private diveAir: boolean[] = [];
  /** the dive's last swoosh seen in the air (its floor footprint) and the splash started from it on landing */
  private diveLast: (Swoosh | undefined)[] = [];
  private diveLand: ({ tick: number; s: Swoosh } | undefined)[] = [];
  /** last sim tick element particles were spawned for, so 60 fps rendering of a 30 Hz sim does not double them */
  private lastFxTick = -1;
  private tagTexts: Phaser.GameObjects.Text[] = [];
  private readonly backdrop: Phaser.GameObjects.Graphics;
  /** Parallax art layers (empty when the stage has none). */
  private readonly layers: Phaser.GameObjects.GameObject[];
  private flash: number[] = [];
  /** per campaign enemy (fighter id): which shade tells it from the other copies of its kind (COPY_TINTS) */
  private readonly copy = new Map<number, number>();
  /** colour of each fighter's current hit blink: solid white, or a soft tint */
  private readonly flashTint: number[] = [];
  /** per fighter: distance moved in the current state (walk and run sprite cycles play by it), keyed by fighter id */
  private travel = new Map<number, { state: string; x: number; z: number; dist: number }>();
  /** per fighter: how far above its real height an item held overhead is drawn, so it rests on the drawn hands (game px) */
  private readonly lifts: number[] = [];
  /** per fighter: whether its view draws the held item in the hand (else it is drawn overhead with the loose items) */
  private readonly inHand: boolean[] = [];
  private particles: Particle[] = [];
  /** element of the last hit each fighter took */
  private readonly lastElement: string[] = [];
  /** per fighter: where and when a stage-wide strike went off */
  private readonly collapses: ({ tick: number; x: number; z: number } | undefined)[] = [];
  /** per fighter: where and when Rime Ring last struck; its ice outlasts the hit */
  private readonly rimes: (RimeRing | undefined)[] = [];
  private bursts: Burst[] = [];
  private fxSeq = 0;
  /** Pooled effect images (particles and bursts); only used when the fx sprites are loaded. */
  private readonly fxPool: Phaser.GameObjects.Image[] = [];
  private readonly fxSprites: boolean;
  /** Swings, jumps, landings and casts read off the rendered world (they have no sim event). */
  private readonly worldSounds = new WorldSounds();
  /** eased camera zoom and centre x (NaN until the first frame) */
  private camZoom = NaN;
  private camMid = NaN;
  /** Fighter ids the camera favours, P1 first (online: this machine's seats). Null = the world's human players. */
  focusIds: readonly number[] | null = null;
  /** One human, everyone else a bot: the camera follows that player only (a boss's entrance and a player who is out still show everyone). */
  solo = false;

  /** `tints[i]` overrides fighter i's rig tint (used to tell same-character fighters apart). */
  constructor(private readonly scene: Phaser.Scene, private readonly rig: RigDef, private readonly stage: StageDef, world: World, private readonly tints?: readonly number[]) {
    // World is drawn in world coordinates; the main camera pans/zooms over it. A second, fixed camera shows only the HUD.
    this.hudCam = scene.cameras.add(0, 0, SCREEN_W * RES, SCREEN_H * RES).setOrigin(0, 0).setZoom(RES);
    const g = scene.add.graphics().setDepth(-200);
    const pad = 3000; // far beyond the stage so zoomed-out views never show the void
    g.fillStyle(stage.colors.sky, 1).fillRect(-pad, -pad, stage.width + 2 * pad, pad + stage.horizonY);
    g.fillStyle(backdropFill(stage.id, stage.colors.ground), 1).fillRect(-pad, stage.horizonY, stage.width + 2 * pad, pad);
    this.backdrop = g;
    this.layers = createBackdrop(scene, stage.id, stage.width);
    this.shadows = scene.add.graphics().setDepth(-1);
    // objects created later (projectiles, helpers) are hidden from the HUD camera as they appear
    const hideFromHud = (o: Phaser.GameObjects.GameObject) => this.hudCam.ignore(o);
    this.projViews = new ProjectileViews(scene, hideFromHud);
    this.helperViews = new HelperViews(scene, rig, fighterPose, hideFromHud);
    this.entrance = new EntranceView(scene, hideFromHud, (beat, x, z) => {
      if (beat === 1) AUDIO.playAll([{ key: 'cast_shadow', volume: 0.9, rate: 0.8 }]);
      if (beat !== 4) return;
      this.applyEffect({ kind: 'shake', px: 8, ms: 260 });
      this.applyEffect({ kind: 'particles', style: 'puff', x, y: 0, z, count: 14, color: 0xb9a6e0 });
      AUDIO.playAll([{ key: 'thud', rate: 0.8 }]);
    });
    this.fxGfx = scene.add.graphics().setDepth(100000);
    this.swooshGfx = scene.add.graphics().setDepth(99999);
    this.boxGfx = boxesEnabled() ? scene.add.graphics().setDepth(100001) : null;
    this.swooshSprites = new SpritePool(scene, 99998, hideFromHud);
    this.art = new ArtPool(scene, hideFromHud);
    this.fxSprites = scene.textures.exists(fxKey('spark'));
    this.hud = new Hud(scene, world);
    scene.cameras.main.ignore(this.hud.objects());
    this.hudCam.ignore([this.backdrop, ...this.layers, this.shadows, this.fxGfx, this.swooshGfx, ...(this.boxGfx ? [this.boxGfx] : [])]);
    this.ensureViews(world);
  }

  /** Views for fighters and items that appeared since the last frame (campaign waves, summons, item drops). */
  private ensureViews(w: World): void {
    for (const f of w.fighters) {
      const old = this.views[f.id], set = f.def.id.startsWith('hollow-') ? null : framesFor(f.def.id);
      if (old && set === this.viewSets[f.id]) continue;
      old?.destroy(); // a boss changed phase and its new phase has its own art
      const hollow = f.def.id.startsWith('hollow-');
      const tint = this.tints?.[f.id] ?? (hollow ? HOLLOW_TINT : f.def.theme.tint);
      // skinned fighters keep their art colours unless a seat override (or the Hollowed curse) tints them
      const skin = skinFor(hollow ? f.def.id.slice('hollow-'.length) : f.def.id);
      const v = new RigView(this.scene, this.rig, tint, f.def.rigScale, f.id * 0.0001, f.def.weapon, skin, tint === f.def.theme.tint ? null : tint, viewExtras(f.def.theme.element), set);
      this.views[f.id] = v;
      this.viewSets[f.id] = set;
      this.hudCam.ignore(v.objects());
      if (old) continue;
      if (f.def.id.startsWith('npc-')) {
        const alike = w.fighters.filter((o) => o.def.id === f.def.id && o.state !== 'ko' && this.copy.has(o.id));
        this.copy.set(f.id, nextCopy(alike.map((o) => this.copy.get(o.id)!)));
      }
      const st = new StatusView(this.scene);
      this.statusViews.push(st);
      this.hudCam.ignore(st.objects());
    }
    for (let i = this.crates.length; i < w.items.length; i++) {
      const g = this.scene.add.image(0, 0, itemKey(w.items[i]!.kind));
      this.crates.push(g);
      this.crateCracks.push(0);
      this.hudCam.ignore(g);
    }
  }

  destroy(): void {
    for (const v of this.views) v.destroy();
    for (const c of this.crates) c.destroy();
    for (const v of this.statusViews) v.destroy();
    this.projViews.destroy();
    this.helperViews.destroy();
    this.entrance.destroy();
    this.hud.destroy();
    for (const t of this.tagTexts) t.destroy();
    for (const o of this.fxPool) o.destroy();
    this.fxGfx.destroy();
    this.swooshGfx.destroy();
    this.boxGfx?.destroy();
    this.swooshSprites.destroy();
    this.art.destroy();
    this.backdrop.destroy();
    for (const l of this.layers) l.destroy();
    this.shadows.destroy();
    this.scene.cameras.remove(this.hudCam);
  }

  /** Spawns fx for one sim event. Cosmetic only: it must be safe to call for predicted events. */
  applyEventFx(e: Parameters<typeof effectsFor>[0], world: World): void {
    const fs = world.fighters;
    // negative ids are clone bodies (hits on a clone): they draw from their helper
    const body = (id: number): { x: number; y: number; z: number; def: Fighter['def'] } => {
      if (id >= 0) return fs[id]!;
      const h = world.helpers.find((x) => x.kind === 'clone' && x.body.id === id);
      return h && h.kind === 'clone' ? { ...h.body, def: fs[h.ownerId]!.def } : { x: 0, y: 0, z: 0, def: fs[0]!.def };
    };
    const ctx: FxContext = {
      accentOf: (id) => (id >= 0 ? fs[id]?.def.theme.accent : undefined), position: body, lastElement: (id) => this.lastElement[id] ?? '', bodyHeight: (id) => body(id).def.stats.hurtbox.h,
      elementOf: (id, source, element) => (id >= 0 && fs[id] ? elementOf(fs[id]!.def, source, element) : element),
      isSpecialHit: (id, source) => { const f = fs[id]; return !!f && isSpecialSource(f.def, source); },
    };
    if (e.type === 'hit' && e.target >= 0) this.lastElement[e.target] = e.element;
    if (e.type === 'status' && e.kind === 'snare') { const v = this.statusViews[e.id]; if (v) v.boundBy = this.lastElement[e.id] ?? ''; }
    let shown = e;
    if (e.type === 'hit') { const o = this.whirl.offset(e.target); shown = { ...e, x: e.x + o.dx, y: e.y + o.dy }; } // where the target is drawn
    const dir = e.type === 'hit' ? Math.sign(e.x - body(e.attacker).x) : 0; // bits fly on the way the blow went
    const by = e.type === 'hit' ? fs[e.attacker] : undefined, strike = by && e.type === 'hit' && e.source === by.moveId ? swooshFor(by)?.strike : undefined;
    for (const fx of effectsFor(shown, ctx)) this.applyEffect(fx, dir, strike ? sparkAngle(strike) : 0);
    AUDIO.playAll(soundsFor(e, world.tick));
  }

  private applyEffect(fx: Effect, dir = 0, slice = 0): void {
    if (fx.kind === 'flash') { this.flash[fx.fighter] = fx.frames; this.flashTint[fx.fighter] = fx.tint ?? 0xffffff; }
    else if (fx.kind === 'shake') this.scene.cameras.main.shake(fx.ms, fx.px / SCREEN_W);
    else if (fx.kind === 'burst') this.bursts.push({ x: fx.x, y: fx.y, z: fx.z, color: fx.color, size: fx.size, age: 0, spin: fxHash(this.fxSeq++) * 360, wave: this.bursts.some((b) => b.age < BURST_LIFE_MS * 0.7 && Math.abs(b.x - fx.x) < 40 && Math.abs(b.y - fx.y) < 40) });
    else {
      // rapid hits on one spot top the cloud up instead of burying whoever is in it
      const near = this.particles.filter((p) => p.style === fx.style && Math.abs(p.x - fx.x) < 50 && Math.abs(p.y - fx.y) < 50).length;
      const count = Math.min(fx.count, Math.max(1, (CROWD[fx.style] ?? 24) - near));
      for (let i = 0; i < count; i++) {
        const mag = fxHash(this.fxSeq++);
        const base = particleVelocity(fx.style, fxHash(this.fxSeq++), mag);
        const v = fx.up ? launchVelocity(base, mag) : castVelocity(base, fx.y <= 0 ? 0 : dir, mag, fxHash(this.fxSeq++), slice);
        const at = particleStart(fx.style, v, fxHash(this.fxSeq++), fxHash(this.fxSeq++));
        this.particles.push({
          style: fx.style, x: fx.x + at.dx, y: Math.max(0, fx.y + at.dy), z: fx.z, color: fx.color, age: 0,
          vx: v.vx, vy: v.vy, spin: fxHash(this.fxSeq++) * 360,
        });
      }
    }
  }

  /** Particles live in world space (x, height y, depth z); y is height so +vy moves up. */
  updateParticles(dtMs: number): void {
    const dt = Math.min(dtMs, 50) / 1000;
    for (const p of this.particles) {
      p.age += dt * 1000;
      p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt);
      p.vy -= (PARTICLE_GRAVITY[p.style] ?? 0) * dt;
    }
    this.particles = this.particles.filter((p) => p.age < PARTICLE_LIFE[p.style]);
    for (const b of this.bursts) b.age += dt * 1000;
    this.bursts = this.bursts.filter((b) => b.age < BURST_LIFE_MS);
  }

  private drawParticles(): void {
    const g = this.fxGfx.clear();
    if (this.fxSprites) { this.drawFxSprites(); return; }
    for (const p of this.particles) {
      const k = 1 - p.age / PARTICLE_LIFE[p.style];
      const [sx, sy] = this.project(p.x, p.y, p.z);
      g.fillStyle(p.color, k);
      if (p.style === 'puff') g.fillCircle(sx, sy, 5 + (1 - k) * 8);
      else if (p.style === 'spark') g.fillRect(sx - 2, sy - 2, 4, 4);
      else g.fillCircle(sx, sy, 2 + k * 2);
    }
  }

  /** Particles and impact bursts as tinted pixel sprites (drawn in greys, so a tint keeps their shading) from a reused pool. */
  private drawFxSprites(): void {
    let n = 0;
    const next = (tex: FxSprite, add: boolean): Phaser.GameObjects.Image => {
      let o = this.fxPool[n];
      if (!o) {
        o = this.scene.add.image(0, 0, fxKey(tex)).setDepth(100000);
        this.hudCam.ignore(o);
        this.fxPool.push(o);
      }
      n++;
      return o.setTexture(fxKey(tex)).setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL).setVisible(true);
    };
    for (const b of this.bursts) {
      const t = b.age / BURST_LIFE_MS; // 0 -> 1
      const [sx, sy] = this.project(b.x, b.y, b.z);
      const ring = next('ring', false);
      ring.setPosition(sx, sy).setTint(b.color).setAlpha(0.9 * (1 - t)).setAngle(0);
      ring.setScale(((14 + 34 * t) * b.size) / ring.width);
      if (b.wave) continue;
      // a coloured burst with a white heart, both the same way round; they keep their angle, as spinning would smear the pixels
      const core = next('burst', false);
      core.setPosition(sx, sy).setTint(b.color).setAlpha(0.9 * (1 - t) ** 1.5).setAngle(b.spin);
      core.setScale(((25 + 9 * t) * b.size) / core.width);
      const star = next('burst', false);
      star.setPosition(sx, sy).setTint(0xffffff).setAlpha(1 - t).setAngle(b.spin);
      star.setScale(((15 - 6 * t) * b.size) / star.width);
    }
    for (const p of this.particles) {
      const k = 1 - p.age / PARTICLE_LIFE[p.style];
      const spec = PARTICLE_SPRITE[p.style];
      const [sx, sy] = this.project(p.x, p.y, p.z);
      const swell = SWELL.has(p.style);
      const grow = swell ? 0.6 + (1 - k) * 0.9 : 0.5 + 0.5 * k;
      const o = next(spec.tex, spec.add);
      const points = POINTS[p.style];
      const angle = points !== undefined ? (Math.atan2(-p.vy, p.vx) * 180) / Math.PI + points : UPRIGHT.has(p.style) ? 0 : p.spin + p.age * 0.2;
      o.setPosition(sx, sy).setTint(p.color).setAlpha(swell ? 0.7 * k : k).setAngle(angle);
      o.setScale((spec.px * grow) / o.width);
    }
    for (let i = n; i < this.fxPool.length; i++) this.fxPool[i]!.setVisible(false);
  }

  /**
   * Element "bending" looks (docs/CHARACTERS.md): swooshes over active hitboxes every frame; once per sim tick, element
   * particles inside special hitboxes, a cast flare on a special's first frame, and trails behind projectiles.
   */
  private drawElementFx(w: World): void {
    const g = this.swooshGfx.clear();
    this.swooshSprites.begin();
    this.art.begin();
    const time = this.scene.time.now / 1000;
    const newTick = w.tick !== this.lastFxTick;
    this.lastFxTick = w.tick;
    for (const f of w.fighters) {
      const s = swooshFor(f);
      if (s?.stageWide && w.tick - (this.collapses[f.id]?.tick ?? -99) > COLLAPSE_TICKS) this.collapses[f.id] = { tick: w.tick, x: f.x, z: f.z };
      const cast = f.state === 'move' && f.moveId !== null ? moveOf(f, f.moveId)?.frames : undefined;
      if (cast?.[f.frameIndex + 1]?.hitbox?.stageWide) { // the wind-up: the floor gives way from the caster outward
        const warn = f.frameTick / cast[f.frameIndex]!.ticks;
        drawCollapseFloor(this.scene, this.art, this.shadows, f.x, w.stage, (x, y, z) => this.project(x, y, z), warn);
      }
      const fall = this.collapses[f.id];
      if (fall && w.tick >= fall.tick && w.tick - fall.tick < COLLAPSE_TICKS) {
        drawCollapseFloor(this.scene, this.art, this.shadows, fall.x, w.stage, (x, y, z) => this.project(x, y, z), 1 + (w.tick - fall.tick) / COLLAPSE_TICKS);
        drawCollapse(this.scene, this.art, fall, w.stage.depth, (x, y, z) => this.project(x, y, z), w.tick - fall.tick);
      }
      const rime = f.state === 'move' && f.moveId === 'rimeRing' && hasFxAnim(this.scene, 'frostFloor');
      const next = rime ? cast?.[f.frameIndex + 1]?.hitbox : undefined;
      if (next) drawFrost(this.scene, this.art, { x: f.x, z: f.z, facing: f.facing, rx: next.w / 2, zr: next.zRange ?? 60 }, (x, y, z) => this.project(x, y, z), f.frameTick / cast![f.frameIndex]!.ticks, 1);
      if (rime && s && w.tick - (this.rimes[f.id]?.tick ?? -99) > RIME_TICKS) {
        this.rimes[f.id] = { tick: w.tick, x: f.x, z: f.z, facing: f.facing, rx: (s.x1 - s.x0) / 2, zr: s.zRange ?? 60 };
        this.applyEffect({ kind: 'shake', px: 6, ms: 220 });
      }
      const ice = this.rimes[f.id];
      if (ice && w.tick >= ice.tick && w.tick - ice.tick < RIME_TICKS) drawRimeRing(this.scene, this.art, ice, (x, y, z) => this.project(x, y, z), w.tick - ice.tick);
      if (s && !s.stageWide && !rime) {
        const proj = (x: number, y: number, z: number): [number, number] => this.project(x, y, z);
        const el = elementOf(f.def, f.moveId), art = drawSwooshArt(this.scene, this.art, s, s.shape === 'crescent' ? 'steel' : strikeElement(el, f.def.weapon !== undefined), proj);
        const sprite = art || drawSwooshSprite(this.scene, this.swooshSprites, s, el, proj);
        if (!art && (!sprite || s.shape === 'flames')) drawSwoosh(g, s, proj, time); // a cut is its sprite alone; the fire ring keeps the flame tongues
      }
      const diving = f.state === 'move' && f.moveId === 'infernoDive';
      if (s && diving) this.diveLast[f.id] = s;
      const land = this.diveLand[f.id];
      if (land && w.tick - land.tick < DIVE_SPLASH_TICKS) {
        const proj = (x: number, y: number, z: number): [number, number] => this.project(x, y, z);
        const age = (w.tick - land.tick) / DIVE_SPLASH_TICKS;
        if (!drawDiveArt(this.scene, this.art, land.s, proj, age)) drawDiveSplash(g, land.s, proj, age);
      }
      if (!newTick) continue;
      const last = this.diveLast[f.id];
      if (this.diveAir[f.id] && f.y <= 0 && last) { // the dive came down (landing ends the move): splash from where it came down
        this.diveLand[f.id] = { tick: w.tick, s: last };
        this.applyEffect({ kind: 'shake', px: 5, ms: 160 });
        this.applyEffect({ kind: 'burst', x: f.x, y: 20, z: f.z, color: 0x2ecc71, size: 3 });
        this.applyEffect({ kind: 'particles', style: 'ember', x: f.x, y: 10, z: f.z, count: 24, color: 0xc8ffd4 });
        this.applyEffect({ kind: 'particles', style: 'puff', x: f.x, y: 10, z: f.z, count: 8, color: 0x5a3a28 });
      }
      this.diveAir[f.id] = diving && f.y > 0;
      const el = elementFx(elementOf(f.def, f.moveId));
      if (startsSpecial(f, this.prevMove[f.id])) {
        const y = f.y + f.def.stats.hurtbox.h / 2;
        // gathered from behind and thrown the way the caster faces, in both of the element's colours
        for (const c of [0, 1] as const) this.applyEffect({ kind: 'particles', style: castStyle(el.cast, f.def.id), x: f.x - f.facing * 14, y, z: f.z, count: 3, color: el.colors[c] }, f.facing);
        this.applyEffect({ kind: 'burst', x: f.x, y, z: f.z, color: el.colors[0], size: 0.9 });
      }
      this.prevMove[f.id] = f.state === 'move' ? f.moveId : null;
      if (s?.special && !s.stageWide) {
        const hx = s.x0 + fxHash(this.fxSeq++) * (s.x1 - s.x0), hy = s.y0 + fxHash(this.fxSeq++) * (s.y1 - s.y0);
        const style = castStyle(el.shape === 'rings' ? 'note' : el.impact, f.def.id);
        this.applyEffect({ kind: 'particles', style, x: hx, y: hy, z: s.z, count: 1, color: el.colors[fxHash(this.fxSeq++) < 0.5 ? 0 : 1] }, s.zRange ? Math.sign(hx - f.x) : f.facing);
      }
    }
    this.swooshSprites.end();
    this.art.end();
    if (!newTick) return;
    for (const p of w.projectiles) {
      if (!p.armed || p.def.stationary || p.age % 2 !== 0) continue;
      const el = elementFx(this.projElement(p, w));
      this.applyEffect({ kind: 'particles', style: el.trail, x: p.x, y: p.y + launchLift(p, w.fighters.find((f) => f.id === p.ownerId)?.def.id).y + p.def.h / 2, z: p.z, count: 1, color: el.colors[p.age % 4 === 0 ? 0 : 1] }, -Math.sign(p.vx) * 0.3);
    }
  }

  /** The element a projectile is drawn in: Solstice's are ice or ember, whoever throws them (`defFrom`). */
  private projElement(p: World['projectiles'][number], w: World): string {
    const from = w.fighters[p.defFrom];
    return from ? elementOf(from.def, p.defKey, p.def.element) : p.def.element;
  }

  /** Debug overlay: each box as an outline at its depth, with its depth reach as a floor band (hit and grab boxes). */
  private drawBoxes(w: World): void {
    const g = this.boxGfx;
    if (!g) return;
    g.clear();
    for (const b of boxesFor(w)) {
      const c = BOX_COLORS[b.kind], a = b.faded ? 0.35 : 0.95;
      const [l, top] = this.project(b.x0, b.y1, b.z);
      const [r, bot] = this.project(b.x1, b.y0, b.z);
      if (b.kind !== 'hurt') {
        const [, zTop] = this.project(b.x0, 0, b.z - b.zRange);
        const [, zBot] = this.project(b.x0, 0, b.z + b.zRange);
        g.fillStyle(c, 0.12).fillRect(l, zTop, r - l, zBot - zTop);
        g.fillStyle(c, 0.18).fillRect(l, top, r - l, bot - top);
      }
      g.lineStyle(2, c, a).strokeRect(l, top, r - l, bot - top);
    }
  }

  private project(x: number, y: number, z: number): [number, number] {
    return [x, this.stage.horizonY + z - y];
  }

  /**
   * Keep every fighter in view down to MIN_ZOOM; past that, centre on the players (leaning to P1) and let distant
   * fighters leave the screen. With one player (`solo`) it stays on them instead. The midpoint and zoom ease toward their targets (frame-rate independent).
   */
  private frameCamera(xs: number[], focus: number[], solo: boolean): void {
    const { zoom: wantZoom, mid: wantMid } = cameraTarget(xs, focus, solo);
    if (Number.isNaN(this.camZoom)) { this.camZoom = wantZoom; this.camMid = wantMid; } // first frame: no glide in
    else {
      const dt = Math.min(this.scene.game.loop.delta, 100) / 1000;
      const ease = (tau: number) => 1 - Math.exp(-dt / tau);
      this.camZoom += (wantZoom - this.camZoom) * ease(wantZoom < this.camZoom ? CAMERA_ZOOM_OUT_TAU : CAMERA_ZOOM_IN_TAU);
      this.camMid += (wantMid - this.camMid) * ease(CAMERA_PAN_TAU);
    }
    const zoom = this.camZoom;
    const half = SCREEN_W / 2 / zoom;
    const mid = this.camMid;
    const cx = this.stage.width <= 2 * half ? this.stage.width / 2 : Math.min(Math.max(mid, half), this.stage.width - half);
    const cam = this.scene.cameras.main;
    // zoomed about the centre (origin 0.5, as the backdrop parallax was tuned for); RES more canvas px per game px
    cam.setOrigin(0.5, 0.5).setZoom(zoom * RES);
    // zoomed out, keep the floor's front edge near the bottom of the screen: the extra room goes to sky and scenery
    const floorBottom = this.stage.horizonY + this.stage.depth + FLOOR_MARGIN;
    cam.centerOn(cx, Math.min(SCREEN_H / 2, floorBottom - SCREEN_H / 2 / zoom));
  }

  /** Small label above a fighter (online "YOU" / seat number). Created on first use; hidden when the tag is empty. */
  private drawTag(f: Fighter, tag: string | undefined, sx: number, sy: number, z: number): void {
    let t = this.tagTexts[f.id];
    if (!tag) { t?.setVisible(false); return; }
    if (!t) {
      t = this.scene.add.text(0, 0, tag, { fontSize: '14px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 1);
      this.hudCam.ignore(t);
      this.tagTexts[f.id] = t;
    }
    t.setText(tag).setPosition(sx, sy).setDepth(z + 1000).setVisible(true);
  }

  /** Draw `w`. `offsetOf` (optional) shifts a fighter's drawn position, e.g. rollback smoothing. `confirmed` (online) is the
   *  server-confirmed world: HP bars come from `w` but only empty for fighters KO'd in `confirmed`. `tags` (online) are
   *  small labels floated above each fighter, indexed by fighter id. */
  render(w: World, offsetOf?: (id: number) => Offset, confirmed?: World, tags?: readonly string[]): void {
    const off = (f: Fighter): Offset => offsetOf?.(f.id) ?? { dx: 0, dy: 0, dz: 0 };
    this.ensureViews(w);
    const focus = (this.focusIds?.map((id) => w.fighters.find((f) => f.id === id)).filter((f): f is Fighter => !!f) ?? humans(w)).filter((f) => f.state !== 'ko' || f.respawnAt >= 0);
    const arriving = entranceOf(w);
    this.frameCamera([...framed(w).map((f) => f.x + off(f).dx), ...(arriving ? [arriving.x] : [])], focus.map((f) => f.x + off(f).dx), this.solo && !arriving);

    this.whirl.update(w);
    this.shadows.clear().fillStyle(0x000000, 0.35);
    // where everyone is drawn, so nobody's status icons sit on someone else (an invisible fighter must not give itself away)
    const bodies: BodyBox[] = w.fighters.filter((f) => goneFade(w, f, w.tick) > 0 && !f.statuses.some((s) => s.kind === 'invisible')).map((f) => {
      const o = off(f), ring = this.whirl.offset(f.id), k = f.def.rigScale, down = f.state === 'lying' || f.state === 'ko';
      const [x, b] = this.project(f.x + o.dx + ring.dx, f.y + o.dy + ring.dy, f.z + o.dz), half = (down ? 40 : 18) * k;
      return { id: f.id, l: x - half, r: x + half, t: b - (down ? 28 : BODY_H) * k, b };
    });
    for (const f of w.fighters) {
      const o = off(f), ring = this.whirl.offset(f.id);
      const x = f.x + o.dx + ring.dx, y = f.y + o.dy + ring.dy, z = f.z + o.dz;
      const [sx, sy] = this.project(x, y, z);
      const [, gy] = this.project(x, 0, z);
      const look = statusVisual(f.statuses, w.tick, !!this.viewSets[f.id]?.frames['idle1_flank']);
      const fade = goneFade(w, f, w.tick);
      // the shadow fades with the body: a KO'd NPC's shadow stayed behind after its body had gone, and those stacked
      // up into dark patches where enemies fell
      if (fade > 0) this.shadows.fillStyle(0x000000, 0.35 * look.alpha * fade).fillEllipse(sx, gy, 60 * f.def.rigScale, 14);
      this.shadows.fillStyle(0x000000, 0.35);
      if (w.rules.mode === 'teams' && f.state !== 'ko') {
        this.shadows.lineStyle(3, teamColor(f.team), 0.9).strokeEllipse(sx, gy, 66 * f.def.rigScale, 18);
      }
      // invulnerability blinks, 4 ticks faint, 4 ticks normal: after a respawn, and while down or getting up
      const wakeUp = f.state === 'lying' || f.state === 'getUp';
      const blink = (f.respawnInvuln > 0 && Math.floor(f.respawnInvuln / 4) % 2 === 0)
        || (wakeUp && Math.floor(f.stateTick / 4) % 2 === 1) ? 0.35 : 1;
      const view = this.views[f.id]!;
      const flashing = (this.flash[f.id] ?? 0) > 0;
      if (flashing) this.flash[f.id]!--;
      view.setLook(flashing ? this.flashTint[f.id] ?? 0xffffff : look.tint, look.alpha * blink * fade, COPY_TINTS[this.copy.get(f.id) ?? 0]); // flash overrides the status tint for its frames only
      const held = f.heldItemId === null ? null : w.items[f.heldItemId];
      const fset = f.def.id.startsWith('hollow-') ? null : framesFor(f.def.id);
      const noHand = !!fset && !marksHand(fset);
      this.inHand[f.id] = !!held && isHeldKind(held.kind) && !(noHand && ITEM_SPECS[held.kind].use === 'throw');
      view.setHeld(held && this.inHand[f.id] ? held.kind : null, held ? crackLevel(held) : 0);
      const carrying = carriesOverhead(w, f, noHand), cur = fighterPoseRef(f).cur, travel = this.travelled(f);
      const poseName = fset ? spritePose(f, cur, (p) => p in fset.poses, carrying) : cur;
      const bob = carrying && fset && (f.state === 'walk' || f.state === 'run') && poseName === 'holdOverhead' ? carryBob(travel) : 0;
      view.draw(fighterPose(this.rig, f, carrying), f.facing, sx, sy - bob, ring.near ? z + 0.4 : z, poseName, f.stateTick, travel);
      this.lifts[f.id] = carrying ? (view.handHeight ?? view.carryHeight) - f.def.stats.hurtbox.h + bob
        : poseName === 'holdOverhead' ? this.overheadLift(f.id, w) : 0;
      this.statusViews[f.id]!.draw(f, w.tick, sx, gy, look.alpha * fade, sy, bodies, !!tags?.[f.id]);
      this.drawTag(f, tags?.[f.id], sx, sy - f.def.stats.hurtbox.h * f.def.rigScale - 16, z);
    }
    this.drawElementFx(w);
    for (const c of w.items) {
      const g = this.crates[c.id]!;
      // used up, or a weapon or light item in someone's hand (the fighter's view draws that one)
      if (c.gone || (c.heldBy !== null && this.inHand[c.heldBy])) { g.setVisible(false); continue; }
      const crack = crackLevel(c);
      if (crack !== this.crateCracks[c.id]) { g.setTexture(itemKey(c.kind, crack)); this.crateCracks[c.id] = crack; }
      const [sx, sy] = this.project(c.x, c.y, c.z);
      const [, gy] = this.project(c.x, 0, c.z);
      const size = ITEM_SPECS[c.kind].size;
      this.shadows.fillEllipse(sx, gy, size * 1.4, 8);
      const spin = c.thrownBy !== null ? (ITEM_SPIN[c.kind] ?? 0) * c.age * Math.sign(c.vx || 1) : 0;
      const flip = c.thrownBy !== null && c.vx < 0 ? -1 : 1;
      const k = itemScale(g, c.kind);
      // drawn resting on the raised hands; a throw eases from there onto the sim's path
      const lift = c.heldBy !== null ? this.lifts[c.heldBy] ?? 0
        : c.thrownBy !== null && ITEM_SPECS[c.kind].use === 'throw' && c.age < THROW_EASE_TICKS
          ? this.overheadLift(c.thrownBy, w) * (1 - c.age / THROW_EASE_TICKS) : 0;
      g.setVisible(true).setPosition(sx, sy - lift - (g.height * k) / 2).setAngle(spin).setScale(flip * k, k)
        .setDepth(c.heldBy !== null ? c.z + 0.5 : c.z);
    }
    this.entrance.update(w, (x, y, z) => this.project(x, y, z), this.shadows);
    this.helperViews.update(w, (x, y, z) => this.project(x, y, z), this.shadows);
    this.projViews.update(w.projectiles, (x, y, z) => this.project(x, y, z), this.shadows, (p) => this.projElement(p, w), (p) => w.fighters.find((f) => f.id === p.ownerId)?.def.id);
    this.drawParticles();
    this.drawBoxes(w);
    AUDIO.playAll(this.worldSounds.update(w));
    this.hud.update(w, confirmed?.fighters);
  }

  /** How far the fighter's raised hands are drawn above its hurtbox, where the sim carries an overhead item (game px). */
  private overheadLift(id: number, w: World): number {
    const f = w.fighters[id], view = this.views[id];
    return f && view ? view.carryHeight - f.def.stats.hurtbox.h : 0;
  }

  /**
   * Game px the fighter has moved since it entered its state, so walk and run cycles keep pace with the ground.
   * Reset on a state change; a jump in position (respawn, rollback correction) counts as at most one tick of a fast run.
   */
  private travelled(f: Fighter): number {
    const t = this.travel.get(f.id);
    if (!t || t.state !== f.state || f.stateTick === 0) {
      this.travel.set(f.id, { state: f.state, x: f.x, z: f.z, dist: 0 });
      return 0;
    }
    t.dist += Math.min(Math.hypot(f.x - t.x, f.z - t.z), 16);
    t.x = f.x; t.z = f.z;
    return t.dist;
  }
}
