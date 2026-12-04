// Phaser side of sound: loading, playing cues, music and the mute toggle. Mapping lives in ./sounds (pure).
import type Phaser from 'phaser';
import { MUSIC_KEYS, SFX_KEYS, type Cue, type MusicKey } from './sounds';

const sfxUrls = import.meta.glob<string>('../../../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' });
const musicUrls = import.meta.glob<string>('../../../assets/music/*.mp3', { eager: true, query: '?url', import: 'default' });

const sfxKey = (k: string) => `sfx:${k}`;
const musicKey = (k: string) => `music:${k}`;
const MUTE_STORE = 'bf.muted';
const MUSIC_VOLUME = 0.45;
/** At most this many copies of one effect at once (a flurry of hits should not stack into noise). */
const MAX_VOICES = 3;

/** Queue every effect and track on `scene`'s loader (call from preload). The audio cache is global, so once is enough. */
export function preloadAudio(scene: Phaser.Scene): void {
  for (const k of SFX_KEYS) {
    const url = sfxUrls[`../../../assets/sfx/${k}.mp3`];
    if (!url) throw new Error(`missing sound assets/sfx/${k}.mp3 (run tools/build_sfx.py)`);
    if (!scene.cache.audio.exists(sfxKey(k))) scene.load.audio(sfxKey(k), url);
  }
  for (const k of MUSIC_KEYS) {
    const url = musicUrls[`../../../assets/music/${k}.mp3`];
    if (!url) throw new Error(`missing music assets/music/${k}.mp3 (run tools/build_sfx.py)`);
    if (!scene.cache.audio.exists(musicKey(k))) scene.load.audio(musicKey(k), url);
  }
}

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_STORE) === '1'; } catch { return false; }
}

/** One per game: wraps the global sound manager. Every call is a no-op when audio failed to load or is unavailable. */
class AudioPlayer {
  private sound: Phaser.Sound.BaseSoundManager | null = null;
  private track: { key: MusicKey; snd: Phaser.Sound.BaseSound } | null = null;
  private wanted: MusicKey | null = null;
  private muted = readMuted();

  /** Attach to the game's sound manager (any scene's `this.sound`) and bind M to mute. Safe to call from every scene. */
  attach(scene: Phaser.Scene): void {
    if (!this.sound) {
      this.sound = scene.sound;
      this.sound.mute = this.muted;
      // music asked for before the browser allowed audio starts on the first input
      this.sound.once('unlocked', () => { if (this.wanted) this.startMusic(this.wanted); });
    }
    scene.input.keyboard?.on('keydown-M', () => this.toggleMute());
  }

  get isMuted(): boolean { return this.muted; }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.sound) this.sound.mute = this.muted;
    try { localStorage.setItem(MUTE_STORE, this.muted ? '1' : '0'); } catch { /* private mode: session only */ }
  }

  play(cue: Cue): void {
    const s = this.sound;
    if (!s || !s.game.cache.audio.exists(sfxKey(cue.key))) return;
    if (s.getAll(sfxKey(cue.key)).filter((x) => x.isPlaying).length >= MAX_VOICES) return;
    s.play(sfxKey(cue.key), { volume: cue.volume ?? 1, rate: cue.rate ?? 1, delay: (cue.delay ?? 0) / 1000 });
  }

  playAll(cues: readonly Cue[]): void { for (const c of cues) this.play(c); }

  /** Loop `key` (no restart if it is already playing); null stops the music. */
  music(key: MusicKey | null): void {
    this.wanted = key;
    if (this.track?.key === key) return;
    this.track?.snd.stop();
    this.track?.snd.destroy();
    this.track = null;
    if (key && this.sound && !this.sound.locked) this.startMusic(key);
  }

  private startMusic(key: MusicKey): void {
    const s = this.sound;
    if (!s || this.track?.key === key || !s.game.cache.audio.exists(musicKey(key))) return;
    const snd = s.add(musicKey(key), { loop: true, volume: MUSIC_VOLUME });
    snd.play();
    this.track = { key, snd };
  }
}

export const AUDIO = new AudioPlayer();

/** A fight track for a new match (client-side choice, so Math.random is fine). */
export const fightTrack = (): MusicKey => (Math.random() < 0.5 ? 'fight1' : 'fight2');

/** Match start: a fight track plus "Ready... Fight!". */
export function matchIntro(): void {
  AUDIO.music(fightTrack());
  AUDIO.play({ key: 'vo_ready' });
  AUDIO.play({ key: 'vo_fight', delay: 1100 });
}

/** Match end announcer. */
export function announceOutcome(kind: 'win' | 'draw'): void {
  AUDIO.play({ key: kind === 'win' ? 'vo_winner' : 'vo_tie', delay: 400 });
}
