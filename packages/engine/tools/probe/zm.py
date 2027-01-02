"""Paced probe client for a ZenMoney TEST account. Never prints or stores the token.

ZENMONEY_ENV_FILE points to a file with a ZENMONEY_TEST_TOKEN=... line.
Logs are written to packages/engine/tools/probe/log/ (ignored by git); run sanitize.py before committing any of them.
"""
import json, os, pathlib, time, urllib.request, urllib.error

BASE = "https://api.zenmoney.ru"
PACE = 6.0  # seconds between requests; ~2 req/s got HTTP 429 after about a minute
LOG = pathlib.Path(__file__).parent / "log"

def token():
    for line in open(os.path.expanduser(os.environ["ZENMONEY_ENV_FILE"])):
        if line.startswith("ZENMONEY_TEST_TOKEN="):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise SystemExit("ZENMONEY_TEST_TOKEN not found")

def call(name, path, body=None, method="POST", auth=True, base=BASE):
    data = None if body is None else json.dumps(body).encode()
    headers = {"User-Agent": "api-probe/1.0"}
    if data is not None: headers["Content-Type"] = "application/json"
    if auth: headers["Authorization"] = "Bearer " + token()
    for attempt in range(6):
        time.sleep(PACE)
        try:
            with urllib.request.urlopen(urllib.request.Request(base + path, data, headers, method=method), timeout=60) as r:
                status, rh, text = r.status, dict(r.headers), r.read().decode()
        except urllib.error.HTTPError as e:
            status, rh, text = e.code, dict(e.headers), e.read().decode()
        if status not in (429, 502, 503): break
        time.sleep(45 * (attempt + 1))
    try: out = json.loads(text)
    except ValueError: out = text
    LOG.mkdir(exist_ok=True)
    record = {"name": name, "request": {"method": method, "url": base + path, "auth": "test" if auth else "none", "body": body},
              "response": {"status": status, "headers": rh, "body": out}}
    (LOG / f"{time.time_ns()}-{name}.json").write_text(json.dumps(record, ensure_ascii=False, indent=1))
    return status, out

def diff(name, since=None, **payload):
    now = int(time.time())
    return call(name, "/v8/diff/", {"currentClientTimestamp": now, "serverTimestamp": now if since is None else since, **payload})
