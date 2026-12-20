"""Pure functions: ISAPI XML -> parameters, frame metrics, preset matching, Prometheus text. No network here."""
import io
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

# Same exclusions as tools/hutor_camera/preset.py in the smart-home repository (the preset files were captured with them).
EXCLUDE_SECTIONS = {"FocusConfiguration", "PTZ"}
EXCLUDE_LEAVES = {"Shutter/ShutterLevel", "WhiteBalance/WhiteBalanceRed", "WhiteBalance/WhiteBalanceBlue"}

CROP_TOP, CROP_BOTTOM = 150, 700
FRAME_SIZE = (1280, 720)

SCENES = {"normal": 0, "backlight": 1, "frontlight": 2, "lowIllumination": 3, "custom1": 4, "custom2": 5}
WDR_MODES = {"close": 0, "open": 1, "auto": 2}


def _local(tag):
    return tag.split("}", 1)[-1]


def _leaves(el, prefix, out):
    kids = list(el)
    if not kids:
        out[prefix] = (el.text or "").strip()
        return
    names = [_local(k.tag) for k in kids]
    for k in kids:
        n = _local(k.tag)
        if names.count(n) > 1 or n.endswith("List"):      # repeated items and region lists are not part of a preset
            continue
        _leaves(k, prefix + "/" + n, out)


def live_params(image_xml, scene_xml):
    """{"scene": str, "parameters": {section: {leaf path: value}}} from Image/channels/1 and its mountingScenario."""
    root = ET.fromstring(image_xml)
    params = {}
    for sec in root:
        name = _local(sec.tag)
        if name in EXCLUDE_SECTIONS or not list(sec):
            continue
        flat = {}
        _leaves(sec, name, flat)
        flat = {k[len(name) + 1:]: v for k, v in flat.items() if k not in EXCLUDE_LEAVES}
        if flat:
            params[name] = flat
    node = ET.fromstring(scene_xml).find("{*}mode")
    scene = (node.text or "").strip() if node is not None else ""
    return {"scene": scene, "parameters": params}


def _num(text):
    try:
        v = float(text)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) else None


def _fraction(text):
    """'1/6' -> 0.1667, '2' -> 2.0, anything else -> None."""
    if text is None:
        return None
    if "/" in text:
        a, _, b = text.partition("/")
        a, b = _num(a), _num(b)
        return a / b if a is not None and b else None
    return _num(text)


def numeric_params(live):
    """{name: value} for hutor_cam_param{name=...}. Settings that are missing in the XML are left out."""
    p = live["parameters"]

    def leaf(sec, key):
        return p.get(sec, {}).get(key)

    out = {}

    def put(name, value):
        if value is not None:
            out[name] = value

    put("shutter_max_s", _fraction(leaf("Shutter", "maxShutterLevelLimit")))
    put("gain_limit", _num(leaf("Gain", "GainLimit")))
    put("brightness", _num(leaf("Color", "brightnessLevel")))
    put("contrast", _num(leaf("Color", "contrastLevel")))
    put("saturation", _num(leaf("Color", "saturationLevel")))
    put("sharpness", _num(leaf("Sharpness", "SharpnessLevel")))
    put("noise_reduce", _num(leaf("NoiseReduce", "GeneralMode/generalLevel")))
    put("ir_limit", _num(leaf("SupplementLight", "IrLightModeCfg/irLightbrightLimit")))
    put("dehaze_level", _num(leaf("Dehaze", "DehazeLevel")))
    put("wdr_level", _num(leaf("WDR", "WDRLevel")))
    put("hlc_level", _num(leaf("HLC", "HLCLevel")))
    wm = leaf("WDR", "mode")
    put("wdr_mode", float(WDR_MODES[wm]) if wm in WDR_MODES else None)
    blc, hlc, dh = leaf("BLC", "enabled"), leaf("HLC", "enabled"), leaf("Dehaze", "DehazeMode")
    put("blc_enabled", None if blc is None else float(blc == "true"))
    put("hlc_enabled", None if hlc is None else float(hlc == "true"))
    put("dehaze_on", None if dh is None else float(dh != "close"))
    put("scene", float(SCENES[live["scene"]]) if live["scene"] in SCENES else None)
    return out


def device_status(xml):
    """Device metrics from one System/status answer, without the hutor_cam_ prefix."""
    root = ET.fromstring(xml)

    def first(tag):
        el = root.find(".//{*}" + tag)
        return _num(el.text) if el is not None else None

    raw = {"cpu_percent": first("cpuUtilization"),
           "memory_usage_percent": first("memoryUsage"),
           "uptime_seconds": first("deviceUpTime"),
           "icr_shift_total": first("icrShiftTimes"),
           "lens_zoom_reverse_total": first("zoomReverseTimes"),
           "lens_focus_reverse_total": first("focusReverseTimes")}
    return {k: v for k, v in raw.items() if v is not None}


# ---- frames ----
def decode_frame(jpeg):
    """JPEG bytes -> (gray crop as float array, colour crop as PIL image)."""
    import numpy as np
    from PIL import Image
    img = Image.open(io.BytesIO(jpeg))
    img.load()
    if img.size != FRAME_SIZE:
        img = img.resize(FRAME_SIZE)
    gray = np.asarray(img.convert("L"), dtype=float)[CROP_TOP:CROP_BOTTOM, :]
    colour = img.convert("RGB").crop((0, CROP_TOP, FRAME_SIZE[0], CROP_BOTTOM))
    return gray, colour


def mean_saturation(colour):
    import numpy as np
    s = np.asarray(colour.convert("HSV"))[:, :, 1]
    return float(s.mean()) / 255.0


BLOCK = 16


def _block_noise(diff):
    import numpy as np
    d = np.clip(diff, -20, 20) ** 2
    h, w = d.shape[0] // BLOCK * BLOCK, d.shape[1] // BLOCK * BLOCK
    blocks = d[:h, :w].reshape(h // BLOCK, BLOCK, w // BLOCK, BLOCK).mean(axis=(1, 3))
    return float(np.sqrt(np.percentile(blocks, 25))) / 1.414


def frame_metrics(grays, colour):
    """Like score() in preset.py, except for the noise term (see below). grays: >= 2 float arrays of the same shape."""
    import numpy as np
    med = np.median(np.stack(grays), axis=0)
    g2 = med.reshape(med.shape[0] // 2, 2, med.shape[1] // 2, 2).mean(axis=(1, 3))
    grad = float(np.mean(np.diff(g2, axis=1)[:-1, :] ** 2 + np.diff(g2, axis=0)[:, :-1] ** 2))
    spread = float(np.percentile(med, 95) - np.percentile(med, 5))
    # Noise = RMS of the difference of two frames / sqrt(2), taken per 16x16 block; the value is the 25th percentile of the blocks,
    # so regions that really move (branches, clouds, snow) do not count as noise. Differences are clipped at +-20.
    # The first version (0.1.0) used the median absolute deviation, which was exactly 0 on the night picture: the camera's own
    # noise reduction leaves >50% of the pixels identical between two frames (measured 57%), the real difference is about 1.5 grey levels.
    nz = [_block_noise(a - b) for a, b in zip(grays[:-1], grays[1:])]
    noise = float(np.mean(nz))
    clip = float(np.mean(med >= 250)) + float(np.mean(med <= 5))
    mean = float(med.mean())
    outl = float(np.mean([np.mean(np.abs(f - med) > 30) for f in grays]))
    score = (0.5 * math.log(grad + 1e-6) + 0.5 * math.log(spread + 1) - 0.8 * math.log(noise + 0.5)
             - 4 * clip - 0.02 * max(0, abs(mean - 105) - 30) - 10 * outl)
    return {"frame_mean": mean, "frame_spread": spread, "frame_noise": noise, "frame_clip": clip,
            "frame_sharpness": grad, "frame_score": float(score), "frame_saturation": mean_saturation(colour)}


# ---- presets ----
def load_presets(*dirs):
    """({name: preset}, [skipped file notes]) from every *.json in the folders; a later folder overrides an earlier one."""
    out, bad = {}, []
    for d in dirs:
        d = Path(d)
        if not d.is_dir():
            continue
        for f in sorted(d.glob("*.json")):
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
                if not isinstance(data.get("parameters"), dict):
                    raise ValueError("no parameters")
                out[f.stem] = data
            except (OSError, ValueError) as e:
                bad.append("%s: %s" % (f.name, type(e).__name__))
    return out, bad


def _flat(scene, parameters):
    items = {("", "scene"): scene}
    for sec, leaves in parameters.items():
        for k, v in leaves.items():
            items[(sec, k)] = v
    return items


def match_preset(live, presets):
    """(name or 'custom', distance to the closest preset or None). Distance = number of differing keys of that preset."""
    if not presets:
        return "custom", None
    cur = _flat(live["scene"], live["parameters"])
    best = None
    for name in sorted(presets):
        p = presets[name]
        want = _flat(p.get("scene", ""), p["parameters"])
        d = sum(1 for k, v in want.items() if cur.get(k) != v)
        if best is None or d < best[1]:
            best = (name, d)
    return (best[0] if best[1] == 0 else "custom"), best[1]


# ---- Prometheus text ----
def _esc(v):
    return str(v).replace("\\", "\\\\").replace("\n", "\\n").replace('"', '\\"')


def _fmt(v):
    f = float(v)
    return str(int(f)) if f.is_integer() else repr(f)


def prometheus_text(samples, ts_ms):
    """samples: [(metric name, {labels}, value)] -> text with every line stamped ts_ms."""
    lines = []
    for name, labels, value in samples:
        lab = ",".join('%s="%s"' % (k, _esc(v)) for k, v in labels.items())
        lines.append("%s{%s} %s %d" % (name, lab, _fmt(value), ts_ms))
    return "\n".join(lines) + "\n"
