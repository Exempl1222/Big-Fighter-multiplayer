"""Animated effects from PixelLab's /vfx: python3 tools/pixellab/vfx.py <jobs.json> <outdir> [name,...]

jobs.json: {name: {"description": str, "sprite"?: png path, "artist"?: "lite"|"pro"}}. Jobs run in parallel; every job writes
<outdir>/<name>/ (sprite sheet .png + .json, .gif, result.json) and one line to <outdir>/ledger.jsonl with what it cost.
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from pl import b64, call, wait


def run(name, spec, out):
    body = {"description": spec["description"], "artist": spec.get("artist", "lite"), "name": f"bf-{name}"}
    if spec.get("sprite"):
        body["sprite"] = b64(spec["sprite"])
    job = call("POST", "/vfx", body)
    if "background_job_id" not in job:
        return name, job
    r = wait(job["background_job_id"])
    d = os.path.join(out, name)
    os.makedirs(d, exist_ok=True)
    json.dump(r, open(os.path.join(d, "result.json"), "w"), indent=1)
    last = r.get("last_response") or {}
    files = last.get("files") or {}
    for f in files.values() if isinstance(files, dict) else files:
        url = f if isinstance(f, str) else f.get("url")
        if url:
            path = os.path.join(d, os.path.basename(url.split("?")[0]))
            with urllib.request.urlopen(url, timeout=120) as resp, open(path, "wb") as fh:
                fh.write(resp.read())
    row = {"name": name, "artist": body["artist"], "quoted": job["quoted_generations"], "usage": r.get("usage"),
           "status": r.get("status"), "canvas": last.get("canvas"), "frames": last.get("frames"), "fps": last.get("fps"),
           "anchor": last.get("anchor"), "effect_id": last.get("effect_id")}
    with open(os.path.join(out, "ledger.jsonl"), "a") as fh:
        fh.write(json.dumps(row) + "\n")
    return name, row


if __name__ == "__main__":
    jobs, out = json.load(open(sys.argv[1])), sys.argv[2]
    names = sys.argv[3].split(",") if len(sys.argv) > 3 else list(jobs)
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(3) as ex:
        for name, row in ex.map(lambda n: run(n, jobs[n], out), names):
            print(name, json.dumps(row))
