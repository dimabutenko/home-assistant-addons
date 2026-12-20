"""Run from the add-on folder: python tests/test_metrics.py   (needs numpy and Pillow; no camera, no network except localhost)."""
import http.server
import io
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from camera_metrics import analysis, main as hcm_main  # noqa: E402
from camera_metrics.camera import AuthError, Camera  # noqa: E402

PRESETS = Path(__file__).resolve().parent.parent / "presets"
IMAGE = """<ImageChannel xmlns="http://www.hikvision.com/ver20/XMLSchema"><id>1</id>
<Shutter><ShutterLevel>1/50</ShutterLevel><maxShutterLevelLimit>1/6</maxShutterLevelLimit></Shutter>
<Gain><GainLimit>100</GainLimit></Gain>
<Color><brightnessLevel>50</brightnessLevel><contrastLevel>70</contrastLevel><saturationLevel>50</saturationLevel></Color>
<WDR><mode>auto</mode><WDRLevel>50</WDRLevel></WDR><BLC><enabled>true</enabled></BLC>
<Dehaze><DehazeMode>auto</DehazeMode><DehazeLevel>93</DehazeLevel></Dehaze>
<FocusConfiguration><focusStyle>AUTO</focusStyle></FocusConfiguration></ImageChannel>"""
SCENE = '<MountingScenario xmlns="http://www.hikvision.com/ver20/XMLSchema"><mode>custom1</mode></MountingScenario>'


class Mock401(http.server.BaseHTTPRequestHandler):
    seen = []

    def do_GET(self):
        Mock401.seen.append(self.headers.get("Authorization") is not None)
        self.send_response(401)
        self.send_header("WWW-Authenticate", 'Digest realm="mock", nonce="abc", qop="auth", algorithm=MD5')
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *a):
        pass


class Tests(unittest.TestCase):
    def test_wrong_password_sends_credentials_once_then_pauses(self):
        srv = http.server.HTTPServer(("127.0.0.1", 0), Mock401)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        now = [0.0]
        cam = Camera("127.0.0.1:%d" % srv.server_port, "u", "wrong", clock=lambda: now[0])
        with self.assertRaises(AuthError):
            cam.get("System/status")
        self.assertEqual(Mock401.seen, [False, True])            # challenge, then ONE authenticated attempt
        for _ in range(3):
            with self.assertRaises(AuthError):
                cam.get("System/status")
        self.assertEqual(len(Mock401.seen), 2)                    # paused: nothing more was sent
        now[0] = 35 * 60 + 1
        self.assertFalse(cam.is_locked())
        srv.shutdown()

    def test_params_and_preset(self):
        live = analysis.live_params(IMAGE, SCENE)
        self.assertNotIn("FocusConfiguration", live["parameters"])
        self.assertNotIn("ShutterLevel", live["parameters"]["Shutter"])
        p = analysis.numeric_params(live)
        self.assertAlmostEqual(p["shutter_max_s"], 1 / 6)
        self.assertEqual((p["wdr_mode"], p["blc_enabled"], p["dehaze_on"], p["scene"]), (2, 1, 1, 4))
        presets, bad = analysis.load_presets(PRESETS)
        self.assertEqual(bad, [])
        name, dist = analysis.match_preset(live, presets)
        self.assertEqual(name, "custom")
        self.assertGreater(dist, 0)
        exact = {"scene": presets["clear-night-moon"]["scene"], "parameters": presets["clear-night-moon"]["parameters"]}
        self.assertEqual(analysis.match_preset(exact, presets), ("clear-night-moon", 0))

    def test_status(self):
        xml = ('<DeviceStatus xmlns="http://www.hikvision.com/ver20/XMLSchema"><deviceUpTime>5</deviceUpTime><CPUList><CPU>'
               '<cpuUtilization>12</cpuUtilization></CPU></CPUList><CameraList><Camera><icrShiftTimes>30</icrShiftTimes>'
               '</Camera></CameraList></DeviceStatus>')
        self.assertEqual(analysis.device_status(xml), {"cpu_percent": 12, "uptime_seconds": 5, "icr_shift_total": 30})

    def test_frame_metrics_and_text(self):
        import numpy as np
        from PIL import Image
        rng = np.random.default_rng(1)
        frames = []
        for _ in range(3):
            a = rng.integers(0, 255, (720, 1280), dtype=np.uint8)
            b = io.BytesIO()
            Image.fromarray(a).save(b, "JPEG")
            frames.append(analysis.decode_frame(b.getvalue()))
        m = analysis.frame_metrics([g for g, _ in frames], frames[-1][1])
        self.assertEqual(frames[0][0].shape, (550, 1280))
        self.assertLess(m["frame_saturation"], 0.01)             # grey picture
        self.assertGreater(m["frame_noise"], 10)
        # night picture: a static scene where most pixels are identical between frames, a few jitter by a few grey levels
        from PIL import Image as _I
        base = np.full((550, 1280), 90.0)
        quiet = []
        for _ in range(3):
            f = base.copy()
            mask = rng.random(f.shape) < 0.4
            f[mask] += rng.integers(-3, 4, int(mask.sum()))
            quiet.append(f)
        q = analysis.frame_metrics(quiet, _I.new("RGB", (1280, 550)))
        self.assertGreater(q["frame_noise"], 0.5)                # the MAD version gave exactly 0 here
        self.assertLess(q["frame_noise"], 3)
        # the same picture with a moving quarter of the frame (e.g. branches in the wind): the noise must stay about the same
        moving = [f.copy() for f in quiet]
        for f in moving:
            f[:, :320] = rng.integers(0, 255, (550, 320))
        mv = analysis.frame_metrics(moving, _I.new("RGB", (1280, 550)))
        self.assertLess(abs(mv["frame_noise"] - q["frame_noise"]), 0.3)
        txt = analysis.prometheus_text([("hutor_cam_param", {"camera": "hutor", "name": 'a"b'}, 0.5)], 1000)
        self.assertEqual(txt, 'hutor_cam_param{camera="hutor",name="a\\"b"} 0.5 1000\n')

    def test_url_without_credentials_in_log(self):
        self.assertEqual(hcm_main.safe_url("http://u:p@host:8428/x?k=v"), "http://host/x")


if __name__ == "__main__":
    unittest.main()
