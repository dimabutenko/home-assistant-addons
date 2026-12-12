"""Draws app/static/tree-mappings.png, the help picture of "On a tree": the same effects on a wall and, for every way of laying
them on a tree, on the front of an ideal tree. Needs Pillow and a Windows font (a developer's tool, not part of the add-on).
Run: python tests/tree_mappings_picture.py [output.png]"""
import math
import sys
from pathlib import Path

import harness  # noqa: F401  (test data directory and import path)
from PIL import Image, ImageDraw, ImageFont

from app import device, layered

OUT = Path(__file__).resolve().parent.parent / "app" / "static" / "tree-mappings.png"
TITLES = ["Wall", "Tree: front view", "Tree: from the tip", "Tree: around the cone", "Tree: wrapped"]
ROWS = [("Vertical stripes\n(Stripes, angle 0)", "stripes", {"angle": 0, "count": 3}),
        ("Horizontal stripes\n(angle 0.25)", "stripes", {"angle": 0.25, "count": 4}),
        ("Diagonal stripes \\\n(angle 0.375)", "stripes", {"angle": 0.375, "count": 3}),
        ("Diagonal stripes /\n(angle 0.125)", "stripes", {"angle": 0.125, "count": 3}),
        ("Rings\n(from the centre)", "rings", {"count": 3, "width": 0.7})]
W, H, LEFT, TOP = 250, 330, 210, 50


def layouts() -> list:
    tree = []
    for k in range(900):
        s = math.sqrt((k + 0.5) / 900)  # even over the surface of the cone
        th = k * 2.399963
        tree.append({"x": 0.32 * s * math.sin(th), "y": 1.0 - s, "z": 0.32 * s * math.cos(th)})
    wall = [{"x": c / 25 * 0.75, "y": r / 33, "z": 0} for r in range(34) for c in range(26)]
    return [wall, tree, device.apex_layout(tree), device.cone_layout(tree), device.wrap_layout(tree)]


def main(out: Path) -> None:
    lays = layouts()
    wall, tree = lays[0], lays[1]
    img = Image.new("RGB", (LEFT + W * len(TITLES), TOP + H * len(ROWS)), (24, 24, 27))
    g = ImageDraw.Draw(img)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 17)
    bold = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 17)
    for c, t in enumerate(TITLES):
        g.text((LEFT + W * c + W / 2, 25), t, font=bold, fill=(236, 236, 240), anchor="mm")
    for r, (label, kind, params) in enumerate(ROWS):
        y0 = TOP + H * r
        g.multiline_text((14, y0 + H / 2), label, font=font, fill=(236, 236, 240), anchor="lm", spacing=6)
        for c, lay in enumerate(lays):
            item = layered.default_item(kind)
            item["layers"][0]["params"].update({**params, "speed": 0, **({"sharp": 1} if kind == "stripes" else {})})
            item["brightness"] = 1.0
            scene = layered.LayeredScene(item, lay, source=lambda i: (None, None), history=lambda i: [])
            frame = scene.frame(scene.t0)
            x0 = LEFT + W * c
            g.rectangle((x0 + 5, y0 + 5, x0 + W - 5, y0 + H - 5), fill=(8, 8, 10))
            for i, p in enumerate(tree if c else wall):
                if c and p["z"] < 0:  # only what is seen from the front
                    continue
                px = x0 + W / 2 + p["x"] * 340 if c else x0 + 30 + p["x"] / 0.75 * (W - 60)
                py = y0 + H - 18 - p["y"] * 290
                col = tuple(frame[3 * i:3 * i + 3])
                g.ellipse((px - 3, py - 3, px + 3, py + 3), fill=col if max(col) >= 18 else (38, 38, 42))
    img.quantize(128, dither=Image.Dither.NONE).save(out, optimize=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else OUT)
