"""Try the particle prototype from a PC, without the add-on.

    python tests/particles_demo.py --layout layout.json --aspect 1.5 --gif balls.gif
    python tests/particles_demo.py --layout layout.json --aspect 1.5 --host <garland ip> --seconds 60

--layout is the list of {x, y} of the LEDs; with --host and a missing file it is read from the garland and saved there.
Live sensors: set TWINKLY_HA_BASE and TWINKLY_HA_TOKEN (see app/hadata.py); without them the default values are used.
The add-on must not be streaming to the same garland at the same time.
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import particles  # noqa: E402

SPEC = {
    "inputs": [{"name": "house", "entity": "sensor.main_energy_sensor_power", "min": 300, "max": 2300, "smooth": 1.0, "default": 0.4,
                "auto": True, "kick": 0.15}],
    "bind": {"speed": ("house", 0.25, 0.8)},  # the more power the house draws, the faster the balls
    "kick": "house",                          # a kettle switched on throws them up
}


class Layout(list):
    box = None
    shade = None


def load_layout(path: Path, host: str | None, aspect: float) -> Layout:
    if not path.exists():
        if not host:
            sys.exit(f"{path} does not exist: give --host to read it from the garland")
        from app import device
        with device.lock_for(host):
            ci = device.connect(host)
            lay = device.retry(lambda: ci.session.get(ci.base_url + "led/layout/full").json())
        path.write_text(json.dumps([{"x": c["x"], "y": c["y"]} for c in lay["coordinates"]]))
    pts = json.loads(path.read_text())
    xs, ys = [p["x"] for p in pts], [p["y"] for p in pts]
    sx = aspect / ((max(xs) - min(xs)) or 1.0)
    sy = 1.0 / ((max(ys) - min(ys)) or 1.0)
    return Layout({"x": (p["x"] - min(xs)) * sx, "y": (p["y"] - min(ys)) * sy} for p in pts)


def gif(scene, layout: Layout, aspect: float, path: str, seconds: float, fps: int = 20):
    from PIL import Image, ImageDraw
    size = 420
    frames = []
    for k in range(int(seconds * fps)):
        buf = scene.frame(scene.t0 + k / fps)
        img = Image.new("RGB", (int(size * aspect) + 24, size + 24), (11, 11, 13))
        draw = ImageDraw.Draw(img)
        for i, p in enumerate(layout):
            x, y = 12 + p["x"] * size, 12 + (1 - p["y"]) * size
            col = tuple(buf[3 * i:3 * i + 3])
            draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=col if sum(col) > 24 else (30, 30, 34))
        frames.append(img)
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=1000 // fps, loop=0)


def play(scene, host: str, name: str, seconds: float, fps: float):
    from app import live
    stream = live.LiveStream({"name": "demo", "host": host}, scene, name, fps)
    stream.start()
    try:
        end = time.time() + seconds
        while time.time() < end and stream.thread.is_alive():
            time.sleep(1)
    finally:
        stream.stop()
    st = stream.status()
    print(json.dumps({k: st[k] for k in ("frames", "fps", "compute_ms", "ping_max_ms", "relogins", "ended")}))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--layout", required=True, type=Path)
    ap.add_argument("--aspect", type=float, default=1.5, help="width / height of the lit area")
    ap.add_argument("--preset", choices=sorted(particles.PRESETS), default="billiards")
    ap.add_argument("--host")
    ap.add_argument("--gif")
    ap.add_argument("--seconds", type=float, default=8)
    ap.add_argument("--fps", type=float, default=18)
    a = ap.parse_args()
    layout = load_layout(a.layout, a.host, a.aspect)
    scene = particles.ParticleScene({**SPEC, "params": particles.PRESETS[a.preset]}, layout)
    if a.gif:
        gif(scene, layout, a.aspect, a.gif, a.seconds)
    elif a.host:
        play(scene, a.host, f"particles {a.preset}", a.seconds, a.fps)


if __name__ == "__main__":
    main()
