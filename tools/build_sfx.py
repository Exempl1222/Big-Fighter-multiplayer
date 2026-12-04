#!/usr/bin/env python3
"""Build game sound effects and music from the vendored CC0 sound packs.

Each effect is decoded to mono, trimmed of leading/trailing silence and peak-normalised to its own level,
so the client can play everything at volume 1 and the mix is set here. Music is re-encoded at a fixed loudness.

Reads  assets/vendor/sound/<pack>/<file>
Writes assets/sfx/<name>.mp3, assets/music/<name>.mp3
    python3 tools/build_sfx.py        (needs ffmpeg with libmp3lame, and numpy)
"""
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'vendor' / 'sound'
SFX_OUT = ROOT / 'assets' / 'sfx'
MUSIC_OUT = ROOT / 'assets' / 'music'
RATE = 44100

# name -> (vendored source, peak dBFS). Keep in sync with client/src/audio/sounds.ts.
SFX = {
    # unblocked hits: light (jabs) and heavy (big damage / knockdowns)
    'hit_light1': ('qubodup-hits-punches/hit10.flac', -3),
    'hit_light2': ('qubodup-hits-punches/hit12.flac', -3),
    'hit_light3': ('qubodup-hits-punches/hit26.flac', -3),
    'hit_heavy1': ('qubodup-hits-punches/hit35.flac', -1),
    'hit_heavy2': ('qubodup-hits-punches/hit19.flac', -1),
    'hit_heavy3': ('qubodup-hits-punches/hit21.flac', -1),
    # blocked hits
    'block1': ('starninjas-impact/impact.4.ogg', -4),
    'block2': ('starninjas-impact/impact.8.ogg', -4),
    'block3': ('starninjas-impact/impact.10.ogg', -4),
    # attack start: bare hands and blades
    'swing1': ('artisticdude-swishes/swish-2.wav', -9),
    'swing2': ('artisticdude-swishes/swish-3.wav', -9),
    'swing3': ('artisticdude-swishes/swish-7.wav', -9),
    'blade1': ('starninjas-sword/sword.1.ogg', -9),
    'blade2': ('starninjas-sword/sword.3.ogg', -9),
    'blade3': ('starninjas-sword/sword.7.ogg', -9),
    # body hits the floor; KO sting
    'thud': ('rubberduck-breaking-falling/bfh1_hit_02.ogg', -2),
    'land': ('kenney-rpg-sounds/footstep03.ogg', -14),
    'jump': ('kenney-rpg-sounds/cloth1.ogg', -14),
    'ko': ('kenney-digital-sfx/lowDown.mp3', -4),
    # specials, one per element (chiptune bleeps to sit with the music)
    'cast_fire': ('kenney-digital-sfx/phaserDown1.mp3', -8),
    'cast_wind': ('kenney-digital-sfx/phaseJump2.mp3', -8),
    'cast_water': ('kenney-digital-sfx/pepSound1.mp3', -8),
    'cast_earth': ('kenney-digital-sfx/lowRandom.mp3', -6),
    'cast_shadow': ('kenney-digital-sfx/phaserDown3.mp3', -8),
    'cast_glitch': ('kenney-digital-sfx/zapTwoTone.mp3', -10),
    'cast_arcane': ('kenney-digital-sfx/powerUp2.mp3', -8),
    'cast_steel': ('kenney-digital-sfx/laser1.mp3', -9),
    'cast_clockwork': ('kenney-digital-sfx/threeTone1.mp3', -9),
    'cast_forest': ('kenney-digital-sfx/pepSound2.mp3', -8),
    'teleport': ('kenney-digital-sfx/phaseJump1.mp3', -8),
    'counter': ('kenney-digital-sfx/zapThreeToneUp.mp3', -8),
    'status': ('kenney-digital-sfx/highDown.mp3', -12),
    # menus
    'ui_move': ('kenney-interface-sounds/click_002.ogg', -12),
    'ui_select': ('kenney-interface-sounds/confirmation_001.ogg', -8),
    'ui_back': ('kenney-interface-sounds/back_002.ogg', -10),
    # announcer
    'vo_ready': ('kenney-voiceover-fighter/ready.ogg', -2),
    'vo_fight': ('kenney-voiceover-fighter/fight.ogg', -2),
    'vo_winner': ('kenney-voiceover-fighter/winner.ogg', -2),
    'vo_tie': ('kenney-voiceover-fighter/its_a_tie.ogg', -2),
    'vo_choose': ('kenney-voiceover-fighter/choose_your_character.ogg', -3),
}

# name -> vendored source. Juhani Junkala, CC0.
MUSIC = {
    'menu': 'junkala-chiptunes/stage_select.ogg',
    'fight1': 'junkala-chiptunes/level_1.ogg',
    'fight2': 'junkala-chiptunes/boss_fight.ogg',
}


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def trim(x: np.ndarray, floor_db: float = -50) -> np.ndarray:
    a = np.abs(x)
    idx = np.where(a > a.max() * 10 ** (floor_db / 20))[0]
    if len(idx) == 0:
        return x
    tail = int(0.01 * RATE)  # keep 10 ms of decay
    return x[idx[0]:min(len(x), idx[-1] + tail)]


def encode(x: np.ndarray, out: Path) -> None:
    fade = min(len(x), int(0.005 * RATE))  # 5 ms fade-out, no click
    x[len(x) - fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
                    '-c:a', 'libmp3lame', '-b:a', '96k', str(out)], input=x.astype(np.float32).tobytes(), check=True)


def main() -> None:
    SFX_OUT.mkdir(parents=True, exist_ok=True)
    MUSIC_OUT.mkdir(parents=True, exist_ok=True)
    for name, (src, peak_db) in SFX.items():
        x = trim(decode(SRC / src))
        x *= 10 ** (peak_db / 20) / max(np.abs(x).max(), 1e-9)
        encode(x, SFX_OUT / f'{name}.mp3')
    for name, src in MUSIC.items():
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(SRC / src), '-af', 'loudnorm=I=-18:TP=-2',
                        '-ar', str(RATE), '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', str(MUSIC_OUT / f'{name}.mp3')],
                       check=True)
    print(f'built {len(SFX)} effects, {len(MUSIC)} tracks')


if __name__ == '__main__':
    main()
