"""Cheap single pictures, 1 generation each: python3 tools/pixellab/pixen.py <jobs.json> <outdir> [name,...]

jobs.json: {"_style": text added to every description, name: {"d": str, "w": px, "h": px, "seeds"?: [1, 2, 3], "opaque"?: true for a full-bleed texture}}.
/create-image-pixen: sides divisible by 4, at least 16 (square under 32), up to 256x256 with a clear background.
Writes <outdir>/<name>_<seed>.png and <outdir>/pixen.jsonl; a picture that is already there is not made again.
"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from pl import call, save


def run(job):
    name, seed, spec, style, out = job
    path = os.path.join(out, f"{name}_{seed}.png")
    if os.path.exists(path):
        return name, seed, "kept"
    body = {"description": spec["d"] + style, "image_size": {"width": spec["w"], "height": spec["h"]}, "no_background": not spec.get("opaque"), "seed": seed}
    for _ in range(40):  # the plan caps jobs at once (shared with other sessions): a refused call costs nothing, so wait and ask again
        r = call("POST", "/create-image-pixen", body)
        if r.get("_error") != 429:
            break
        time.sleep(6)
    if "image" not in r:
        return name, seed, str(r)[:200]
    save(r["image"], path)
    with open(os.path.join(out, "pixen.jsonl"), "a") as fh:
        fh.write(json.dumps({"name": name, "seed": seed, "usage": r.get("usage")}) + "\n")
    return name, seed, "ok"


if __name__ == "__main__":
    jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
    style = jobs.pop("_style", "")
    names = sys.argv[3].split(",") if len(sys.argv) > 3 else list(jobs)
    os.makedirs(out, exist_ok=True)
    todo = [(n, s, jobs[n], style, out) for n in names for s in jobs[n].get("seeds", [1, 2, 3])]
    with ThreadPoolExecutor(6) as ex:
        for name, seed, what in ex.map(run, todo):
            if what != "ok":
                print(name, seed, what)
