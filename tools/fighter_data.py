"""Where a fighter's data lives: data/characters/<id>.json for the roster, data/bosses/<id>.json for campaign bosses (their phase 2 is `phaseKits`)."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def char_path(fid: str) -> Path:
    p = ROOT / 'data' / 'bosses' / f'{fid}.json'
    return p if p.exists() else ROOT / 'data' / 'characters' / f'{fid}.json'


def char_json(fid: str) -> dict:
    return json.loads(char_path(fid).read_text())


def all_moves(c: dict) -> list[tuple[str, dict]]:
    """(move id, move) of the base kit, then of every boss phase kit."""
    return [*c['moves'].items(), *((m, v) for kit in c.get('phaseKits', {}).values() for m, v in kit.get('moves', {}).items())]
