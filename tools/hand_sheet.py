"""Every built frame with its lit hands (circles: blue ice, yellow fire) and item grip (pink; gray when the hand is hidden and does not glow) marked, to check by eye that they sit on the drawn hands.
python3 tools/hand_sheet.py <fighter> <out.png> [name prefix,...]   (needs Pillow; reads data/frames and assets/characters)"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
ROOT = Path(__file__).resolve().parent.parent
def main(fid, out, only=''):
    frames = json.loads((ROOT / f'data/frames/{fid}.json').read_text())['frames']
    names = [n for n in frames if not only or n.startswith(tuple(only.split(',')))]
    w, h, cols = 230, 235, 8; sheet = Image.new('RGB', (cols * w, -(-len(names) // cols) * h), (120, 126, 135)); d = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        f = frames[n]; x, y = i % cols * w + 15, i // cols * h + 18
        im = Image.open(ROOT / f'assets/characters/{fid}/frames/{f["image"]}.png').convert('RGBA'); sheet.paste(im, (x, y), im); d.text((x - 12, y - 17), n, fill='white')
        for fx, fy, _, *el in f.get('fire', []): d.ellipse((x + fx - 7, y + fy - 7, x + fx + 7, y + fy + 7), outline='cyan' if el == ['ice'] else 'yellow', width=2)
        if 'grip' in f: gx, gy = x + f['grip'][0], y + f['grip'][1]; d.ellipse((gx - 7, gy - 7, gx + 7, gy + 7), outline='gray' if f.get('tucked') or f.get('unlit') else 'magenta', width=2)
    sheet.save(out); print(len(names), 'frames ->', out)
if __name__ == '__main__': main(*sys.argv[1:4])
