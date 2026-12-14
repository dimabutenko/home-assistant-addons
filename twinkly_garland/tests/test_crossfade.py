"""One effect flows into the next one (live.Crossfade, LiveStream.start). Fake scenes and garland. Run: python tests/test_crossfade.py"""
import sys
import time

from harness import *  # noqa
from app import device, live, main

bad = []
A, B, C = bytes([200, 0, 0] * 4), bytes([0, 0, 200] * 4), bytes([0, 200, 0] * 4)


class Scene:
    def __init__(self, pixels: bytes):
        self.pixels, self.asked, self.broken = pixels, 0, False

    def frame(self) -> bytes:
        self.asked += 1
        if self.broken:
            raise RuntimeError("broken")
        return self.pixels

    def values(self) -> dict:
        return {}


# the mix: old at first, a mix in the middle, new at the end; equal light stays equal
old = Scene(A)
f = live.Crossfade(2.0, A, old)
first, middle, last = f.mix(B, 10.0), f.mix(B, 11.0), f.mix(B, 12.0)
if (first, middle, last) != (A, bytes([100, 0, 100] * 4), B) or not f.done:
    bad.append(f"mix: {list(first[:3])} {list(middle[:3])} {list(last[:3])}")
if f.scene is not None or old.asked != 2:
    bad.append(f"the old scene is not dropped after the change ({old.asked} frames)")
f = live.Crossfade(2.0, A, Scene(A))
f.mix(B, 0.0)
sums = {sum(f.mix(B, k / 10)[:3]) for k in range(1, 20)}
if min(sums) < 199 or max(sums) > 201:
    bad.append(f"the brightness moves during the change: {sorted(sums)}")

# a failing old scene: its last picture stands in, the change goes on
old = Scene(A)
f = live.Crossfade(2.0, A, old)
f.mix(B, 0.0)
old.broken = True
if f.mix(B, 1.0) != bytes([100, 0, 100] * 4) or f.mix(B, 2.0) != B:
    bad.append("a failing old scene stopped the change")
# another number of LEDs: no mix
if live.Crossfade(2.0, A).mix(B[:6], 0.0) != B[:6]:
    bad.append("frames of another size were mixed")


# -- the streams ----------------------------------------------------------------------------------------------
class Garland:
    mode, sent = "off", []

    def get_mode(self):
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.mode = mode

    def set_rt_frame_socket(self, data, version):
        self.sent.append(data.read())


garland = Garland()
DEV = {"name": "Balcony", "host": "fake-host"}
device.connect = lambda host: garland


def start(scene, name):
    s = live.LiveStream(DEV, scene, name, 25.0)
    s.start()
    return s


def wait(s, frames: int = 3):
    end = time.time() + 5
    while s.frames < frames and time.time() < end:
        time.sleep(0.01)


if device.crossfade_seconds() != 3.0:
    bad.append(f"default: {device.crossfade_seconds()}")
device.save_device_settings("Balcony", live_fps=10)
main.api_save_settings(main.CommonSettings(crossfade=10))
if main.api_settings() != {"crossfade": 10.0} or device.device_live_fps("Balcony") != 10:
    bad.append(f"saved: {device.load_settings()}")
for wrong in (-1, 11, float("nan")):
    try:
        main.api_save_settings(main.CommonSettings(crossfade=wrong))
        bad.append(f"{wrong} seconds accepted")
    except main.HTTPException:
        pass

a = start(Scene(A), "a")
wait(a)
if a.fade is not None:
    bad.append("a change from off fades")
one, two = a.scene, Scene(B)
b = start(two, "b")
wait(b)
asked = one.asked
wait(b, b.frames + 3)
if b.fade is None or b.fade.scene is not one or one.asked <= asked:
    bad.append("the old scene is not computed during the change")
shown = b.last_frame
c = start(Scene(C), "c")  # during the change: the picture stands still, the two scenes before are dropped
asked = (one.asked, two.asked)
wait(c)
if c.fade is None or c.fade.scene is not None or (one.asked, two.asked) != asked:
    bad.append("a change during a change computes more scenes")
if c.fade is not None and max(abs(x - y) for x, y in zip(shown, c.fade.old)) > 5:
    bad.append("a change during a change jumps")
if garland.mode != "rt":
    bad.append(f"mode during the change: {garland.mode}")
main.api_save_settings(main.CommonSettings(crossfade=0))
d = start(Scene(A), "d")
wait(d)
if d.fade is not None or d.last_frame != A:
    bad.append("0 seconds does not change at once")
d.stop()
if garland.mode != "off":
    bad.append(f"restored to {garland.mode}")
e = start(Scene(B), "e")
wait(e)
if e.fade is not None:
    bad.append("a start after stop fades")
e.stop()
print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
