# Read-only access to the add-on through Home Assistant ingress. Prints no address, token or session.
import asyncio, json, subprocess, urllib.request, websockets

def env(name):
    return subprocess.check_output(["powershell", "-NoProfile", "-c",
        f"[Environment]::GetEnvironmentVariable('{name}','User')"], text=True).strip()

URL, TOKEN = env("HA_URL").rstrip("/"), env("HA_TOKEN")

async def _supervisor(calls):
    async with websockets.connect(URL.replace("http", "ws", 1) + "/api/websocket", max_size=None) as ws:
        await ws.recv()
        await ws.send(json.dumps({"type": "auth", "access_token": TOKEN}))
        assert json.loads(await ws.recv())["type"] == "auth_ok"
        out = []
        for i, (method, endpoint) in enumerate(calls, 1):
            await ws.send(json.dumps({"id": i, "type": "supervisor/api", "method": method, "endpoint": endpoint}))
            r = json.loads(await ws.recv())
            assert r.get("success"), r.get("error")
            out.append(r["result"])
        return out

def supervisor(*calls):
    return asyncio.run(_supervisor(calls))

def connect():
    [addons] = supervisor(("get", "/addons"))
    slug = next(a["slug"] for a in addons["addons"] if a["slug"].endswith("alloy_logs"))
    info, session = supervisor(("get", f"/addons/{slug}/info"), ("post", "/ingress/session"))
    return slug, info, URL + info["ingress_url"], {"Cookie": "ingress_session=" + session["session"]}

def get(base, headers, path, timeout=30):
    return urllib.request.urlopen(urllib.request.Request(base + path, headers=headers), timeout=timeout)
