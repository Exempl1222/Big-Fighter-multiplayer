"""Head contact sheet: every frame's head cropped at the same scale, so size differences show by eye. python3 tools/head_sheet.py kael out.png"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
who, out = sys.argv[1], sys.argv[2]
d = json.loads((ROOT / 'data' / 'frames' / f'{who}.json').read_text())
names = [n for n in d['frames'] if not n.startswith(('tuck', 'lying'))]
C, R, CW, CH = 8, (len(names) + 7) // 8, 170, 150
sheet = Image.new('RGB', (C * CW, R * CH), (110, 110, 130))
dr = ImageDraw.Draw(sheet)
for i, n in enumerate(names):
    f = d['frames'][n]
    im = Image.open(ROOT / 'assets' / 'characters' / who / 'frames' / f"{f['image']}.png").convert('RGBA')
    a = np.asarray(im.getchannel('A')) > 128
    ys, xs = np.nonzero(a)
    top = ys.min()
    sel = ys < top + 0.12 * (ys.max() - top)
    cx = int(xs[sel].mean())
    crop = im.crop((cx - 85, top - 6, cx + 85, top + 144))
    x0, y0 = (i % C) * CW, (i // C) * CH
    sheet.paste(crop, (x0, y0), crop)
    dr.text((x0 + 4, y0 + 2), n, fill=(255, 255, 0))
for c in range(C + 1):
    dr.line((c * CW, 0, c * CW, R * CH), fill=(60, 60, 80))
for r in range(R + 1):
    dr.line((0, r * CH, C * CW, r * CH), fill=(60, 60, 80))
sheet.save(out)
