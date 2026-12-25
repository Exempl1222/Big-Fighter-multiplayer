"""Turn a still effect into a loop: python3 tools/pixellab/loop_still.py <jobs.json> <outdir> [name,...]

jobs.json: {name: {"still": png, "action": str, "frames"?: 8, "seed"?: int}}. The still is both the first and the last
frame of /animate-with-text-v3 (about 4 generations for 8 frames). Writes <outdir>/<name>_<1..n>.png (the repeated last
frame is dropped) and <outdir>/loops.jsonl.
"""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

from pl import b64, call, save, wait


def run(name, spec, out):
    still, n = b64(spec["still"]), spec.get("frames", 8)
    r = call("POST", "/animate-with-text-v3", {"first_frame": still, "last_frame": still, "frame_count": n,
                                               "seed": spec.get("seed", 5), "no_background": True, "action": spec["action"]})
    if "background_job_id" not in r:
        return name, r
    x = wait(r["background_job_id"], every=4)
    images = (x.get("last_response") or {}).get("images", [])
    for i, m in enumerate(images[:n], 1):
        save(m, os.path.join(out, f"{name}_{i}.png"))
    row = {"name": f"{name} loop", "status": x.get("status"), "usage": x.get("usage"), "images": len(images)}
    with open(os.path.join(out, "loops.jsonl"), "a") as fh:
        fh.write(json.dumps(row) + "\n")
    return name, row


if __name__ == "__main__":
    jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
    names = sys.argv[3].split(",") if len(sys.argv) > 3 else list(jobs)
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        for name, row in ex.map(lambda k: run(k, jobs[k], out), names):
            print(name, json.dumps(row)[:300])
