"""Tiny PixelLab v2 API helper (stdlib only). Docs: https://api.pixellab.ai/v2/docs

Auth: set PIXELLAB_TOKEN to send `Authorization: Bearer <token>`. Behind a proxy that injects the
key for you, leave it unset. Never commit a token.
"""
import base64
import json
import os
import time
import urllib.error
import urllib.request

BASE = "https://api.pixellab.ai/v2"


def call(method, path, body=None):
    headers = {"Content-Type": "application/json"}
    token = os.environ.get("PIXELLAB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"_error": e.code, "body": e.read().decode()[:800]}


def b64(path):
    return {"type": "base64", "base64": base64.b64encode(open(path, "rb").read()).decode(), "format": "png"}


def save(img, path):
    s = img["base64"]
    if "," in s:
        s = s.split(",", 1)[1]
    open(path, "wb").write(base64.b64decode(s))


def wait(job_id, every=8, limit=900):
    """Poll a background job until it completes or fails. Free plan: one job at a time."""
    t = time.time()
    while time.time() - t < limit:
        r = call("GET", f"/background-jobs/{job_id}")
        if r.get("status") in ("completed", "failed"):
            return r
        time.sleep(every)
    return {"status": "timeout"}


def balance():
    """Note: the generations balance can read one job late. Tally usage from each job result."""
    return call("GET", "/balance")
