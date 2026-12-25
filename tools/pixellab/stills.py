"""Still effect art, several variations a call: python3 tools/pixellab/stills.py <jobs.json> <outdir> [name,...]

jobs.json: {name: {"description": str, "size": px, "style": png whose outline and shading to match, "seed"?: int}}.
One /generate-image-v2 call each (15 generations in December 2026; 4 pictures at 168 px, more when smaller).
Writes <outdir>/<name>_<i>.png and <outdir>/stills.jsonl.
"""
import base64
import io
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

from pl import call, save, wait


def style_on_canvas(path, size):
    im = Image.open(path).convert("RGBA")
    im = im.crop(im.getbbox())
    im = im.crop((0, 0, min(im.width, size), min(im.height, size)))  # never rescaled: its pixel size is the point
    c = Image.new("RGBA", (size, size))
    c.paste(im, ((size - im.width) // 2, size - im.height))
    b = io.BytesIO()
    c.save(b, "PNG")
    return {"type": "base64", "base64": base64.b64encode(b.getvalue()).decode(), "format": "png"}


def run(name, spec, out):
    n = spec["size"]
    dims = {"width": n, "height": n}
    r = call("POST", "/generate-image-v2", {
        "description": spec["description"], "image_size": dims, "no_background": True, "seed": spec.get("seed", 71),
        "style_image": {"image": style_on_canvas(spec["style"], n), "size": dims},
        "style_options": {"color_palette": False, "outline": True, "detail": True, "shading": True}})
    if "background_job_id" not in r:
        return name, r
    x = wait(r["background_job_id"], every=4)
    images = (x.get("last_response") or {}).get("images", [])
    for i, m in enumerate(images):
        save(m, os.path.join(out, f"{name}_{i}.png"))
    row = {"name": name, "status": x.get("status"), "usage": x.get("usage"), "images": len(images)}
    with open(os.path.join(out, "stills.jsonl"), "a") as fh:
        fh.write(json.dumps(row) + "\n")
    return name, row


if __name__ == "__main__":
    jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
    names = sys.argv[3].split(",") if len(sys.argv) > 3 else list(jobs)
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        for name, row in ex.map(lambda k: run(k, jobs[k], out), names):
            print(name, json.dumps(row))
