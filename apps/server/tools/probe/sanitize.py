"""Copy probe logs into a directory (apps/server/testdata/probes) with account identifiers replaced.

Usage: python3 sanitize.py <log directory> <destination>
"""
import json, pathlib, sys
src, dst = map(pathlib.Path, sys.argv[1:3]); dst.mkdir(parents=True, exist_ok=True)
FAKE_USER = 1000001
files = sorted(src.glob("*.json"))
real = set()
def find(o):
    if isinstance(o, dict):
        if isinstance(o.get("user"), int): real.add(o["user"])
        for v in o.values(): find(v)
    elif isinstance(o, list):
        for v in o: find(v)
docs = [(f, json.loads(f.read_text())) for f in files]
for _, d in docs: find(d)
def clean(o, parent=None):
    if isinstance(o, dict):
        out = {}
        for k, v in o.items():
            if k in ("email", "login") and v is not None: out[k] = "user@example.invalid"
            elif k in ("paidTill", "subscriptionRenewalDate") and v is not None: out[k] = 0
            elif k == "id" and parent == "user" and v in real: out[k] = FAKE_USER
            else: out[k] = clean(v, k)
        return out
    if isinstance(o, list): return [clean(v, parent) for v in o]
    if isinstance(o, int) and not isinstance(o, bool) and o in real: return FAKE_USER
    return o
for f, d in docs:
    (dst / f.name).write_text(json.dumps(clean(d), ensure_ascii=False, indent=1) + "\n")
print(len(docs), "files,", len(real), "user id(s) replaced")
