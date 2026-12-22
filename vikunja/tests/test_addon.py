"""Offline tests of the vikunja add-on files. Run: python tests/test_addon.py

Needs PyYAML and a POSIX sh (Git Bash is fine). Node (`node --check`) and nginx (`nginx -t`) are used when found.
No network, no Vikunja binary: run.sh is run against a fake `vikunja` and a fake `nginx`.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
SH = shutil.which("sh")


def run_sh(options):
    """Run run.sh in temp dirs. options: dict written to options.json, or None (no file). Returns (rc, data, run, out)."""
    tmp = Path(tempfile.mkdtemp(prefix="vikunja-test-"))
    data, run, app, bin_ = tmp / "data", tmp / "run", tmp / "app", tmp / "bin"
    for d in (data, app, bin_):
        d.mkdir()
    (app / "vikunja").write_text(
        '#!/bin/sh\n[ "$1" = user ] && { echo "created $4" >> "%s/calls"; exit 0; }\nexit 0\n' % tmp.as_posix())
    (bin_ / "nginx").write_text('#!/bin/sh\necho "env reg=$VIKUNJA_SERVICE_ENABLEREGISTRATION" > "%s/nginx-env"\nexit 0\n' % tmp.as_posix())
    for f in ((app / "vikunja"), (bin_ / "nginx")):
        f.chmod(0o755)
    if options is not None:
        (data / "options.json").write_text(json.dumps(options))
    env = dict(os.environ, DATA_DIR=data.as_posix(), RUN_DIR=run.as_posix(), APP_DIR=app.as_posix(),
               AUTOLOGIN_JS=(ROOT / "autologin.js").as_posix(), NGINX_CONF="/dev/null",
               PATH=bin_.as_posix() + os.pathsep + os.environ["PATH"])
    p = subprocess.run([SH, str(ROOT / "run.sh")], env=env, capture_output=True, text=True, timeout=60)
    return p.returncode, data, run, tmp, p.stdout + p.stderr


class Manifest(unittest.TestCase):
    cfg = yaml.safe_load((ROOT / "config.yaml").read_text())

    def test_keys(self):
        for k in ("name", "version", "slug", "description", "arch"):
            self.assertIn(k, self.cfg)
        self.assertEqual(self.cfg["slug"], "vikunja")
        self.assertTrue(self.cfg["ingress"])
        self.assertNotIn("privileged", self.cfg)
        self.assertNotIn("host_network", self.cfg)

    def test_changelog_matches_version(self):
        top = re.search(r"^## (\S+)", (ROOT / "CHANGELOG.md").read_text(), re.M).group(1)
        self.assertEqual(top, self.cfg["version"])

    def test_options_schema(self):
        self.assertEqual(set(self.cfg["options"]), set(self.cfg["schema"]))
        self.assertIs(self.cfg["options"]["autologin"], True)
        self.assertEqual(self.cfg["schema"]["autologin"], "bool")
        tr = yaml.safe_load((ROOT / "translations" / "en.yaml").read_text())
        self.assertEqual(set(tr["configuration"]), set(self.cfg["options"]))

    def test_ingress_port_matches_nginx_and_watchdog(self):
        port = self.cfg["ingress_port"]
        self.assertIn("listen %d;" % port, (ROOT / "nginx.conf").read_text())
        self.assertIn(":%d" % port, self.cfg["watchdog"])

    def test_dockerfile_copies_exist_and_pinned(self):
        df = (ROOT / "Dockerfile").read_text()
        for m in re.finditer(r"^COPY (?!--from)(\S+) ", df, re.M):
            self.assertTrue((ROOT / m.group(1)).exists(), m.group(1))
        for m in re.finditer(r"^FROM (\S+)", df, re.M):
            self.assertIn("@sha256:", m.group(1))

    def test_images(self):
        from PIL import Image
        for f, size in (("icon.png", (128, 128)), ("logo.png", (250, 100))):
            with Image.open(ROOT / f) as im:
                self.assertEqual(im.size, size)


@unittest.skipUnless(SH, "needs sh")
class RunSh(unittest.TestCase):
    def test_autologin_on(self):
        for opts in (None, {"autologin": True}):
            rc, data, run, tmp, out = run_sh(opts)
            self.assertEqual(rc, 0, out)
            creds = (data / "autologin").read_text()
            self.assertIn("AL_USER=homeassistant", creds)
            pw = re.search(r"AL_PASS=([0-9a-f]{48})", creds).group(1)
            self.assertIn(pw, (run / "login-body.conf").read_text())
            self.assertIn("proxy_set_body", (run / "login-body.conf").read_text())
            inj = (run / "inject.conf").read_text()
            self.assertTrue(inj.startswith("sub_filter '</head>' '<script>"))
            body = inj[len("sub_filter '</head>' '"):-len("';\n")]
            self.assertNotIn("'", body)
            self.assertEqual(body.count("$"), body.count("$http_x_ingress_path"))
            self.assertIn("reg=false", (tmp / "nginx-env").read_text())
            self.assertEqual((tmp / "calls").read_text().count("created"), 1)
            self.assertTrue((data / "secret").stat().st_size >= 64)
            shutil.rmtree(tmp)

    def test_second_start_keeps_credentials(self):
        rc, data, run, tmp, out = run_sh({"autologin": True})
        first = (data / "autologin").read_text()
        env = dict(os.environ, DATA_DIR=data.as_posix(), RUN_DIR=run.as_posix(), APP_DIR=(tmp / "app").as_posix(),
                   AUTOLOGIN_JS=(ROOT / "autologin.js").as_posix(), NGINX_CONF="/dev/null",
                   PATH=(tmp / "bin").as_posix() + os.pathsep + os.environ["PATH"])
        subprocess.run([SH, str(ROOT / "run.sh")], env=env, check=True, capture_output=True)
        self.assertEqual((data / "autologin").read_text(), first)
        self.assertEqual((tmp / "calls").read_text().count("created"), 1)
        shutil.rmtree(tmp)

    def test_autologin_off(self):
        rc, data, run, tmp, out = run_sh({"autologin": False})
        self.assertEqual(rc, 0, out)
        self.assertFalse((data / "autologin").exists())
        self.assertFalse((tmp / "calls").exists())
        self.assertEqual((run / "login-body.conf").read_text().strip(), "return 404;")
        self.assertEqual((run / "inject.conf").read_text(), "")
        self.assertIn("reg=true", (tmp / "nginx-env").read_text())
        shutil.rmtree(tmp)


@unittest.skipUnless(shutil.which("node"), "needs node")
class Script(unittest.TestCase):
    def test_syntax(self):
        subprocess.run(["node", "--check", str(ROOT / "autologin.js")], check=True)


@unittest.skipUnless(shutil.which("nginx") and SH, "needs nginx and sh")
class Nginx(unittest.TestCase):
    def test_config_with_both_fragment_sets(self):
        rc, data, run, tmp, out = run_sh(None)
        conf = (ROOT / "nginx.conf").read_text()
        for name, frag in (("on", None), ("off", ("return 404;\n", ""))):
            if frag:
                (run / "login-body.conf").write_text(frag[0])
                (run / "inject.conf").write_text(frag[1])
            t = tmp / name
            for d in ("temp", "logs"):
                (t / d).mkdir(parents=True)
            nginx_dir = Path(shutil.which("nginx")).resolve().parent
            mt = next((p for p in (nginx_dir / "conf" / "mime.types", Path("/etc/nginx/mime.types")) if p.exists()), None)
            if mt is None:
                self.skipTest("mime.types not found")
            shutil.copy(mt, t / "mime.types")
            c = conf.replace("/run/vikunja", run.as_posix()).replace("/run/nginx.pid", (t / "nginx.pid").as_posix()).replace("/dev/stderr", (t / "logs" / "error.log").as_posix())
            (t / "nginx.conf").write_text(c)
            p = subprocess.run(["nginx", "-t", "-p", str(t), "-c", str(t / "nginx.conf")], capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
        shutil.rmtree(tmp)


if __name__ == "__main__":
    unittest.main(verbosity=2)
