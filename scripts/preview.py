"""python3 scripts/preview.py OUT.png ['{"STEP": 8426, ...}'] - draws what the watch should show, normal and always-on"""
import json, os, subprocess, sys
from PIL import Image
root = os.path.dirname(os.path.abspath(__file__)) + "/../"
data = {"HEART": 72, "STEP": 8426, "BATTERY": 76, "WEATHER_CURRENT": 18, "icon": 3, "hour": 10, "minute": 8, "week": 4, "day": 25, "month": 12, "goal": 10000}
if len(sys.argv) > 2: data.update(json.loads(sys.argv[2]))
load = lambda p: Image.open(root + "assets/gt/" + p).convert("RGBA")
def level(t, n):
    if t == "WEATHER_CURRENT": return data["icon"]
    part = {"HEART": (data["HEART"] or 0) / 196, "STEP": data["STEP"] / data["goal"], "BATTERY": data["BATTERY"] / 100}[t]
    return max(0, min(n - 1, round(part * n) - 1))
def show(widgets):
    im = Image.new("RGBA", (480, 480), "black")
    put = lambda p, x, y: im.alpha_composite(load(p), (int(x), int(y)))
    for w in widgets:
        k = w["kind"]
        if k == "IMG": put(w["src"], w["x"], w["y"])
        elif k == "IMG_LEVEL":
            assert len(w["image_array"]) == w["image_length"]; put(w["image_array"][level(w["type"], w["image_length"])], w["x"], w["y"])
        elif k == "IMG_WEEK": put(w["week_en"][data["week"]], w["x"], w["y"])
        elif k == "IMG_DATE":
            f = "day" if "day_startX" in w else "month"; put(w[f + "_en_array"][data[f] - 1], w[f + "_startX"], w[f + "_startY"])
        elif k == "IMG_TIME":
            for f in ("hour", "minute"):
                x = w[f + "_startX"]
                for c in f"{data[f]:02d}": p = w[f + "_array"][int(c)]; put(p, x, w[f + "_startY"]); x += load(p).width
        elif k == "TEXT_IMG":
            v = data[w["type"]]
            ps = [w["invalid_image"]] if v is None else [w["negative_image"] if c == "-" else w["font_array"][int(c)] for c in str(v)] + ([w["unit_en"]] if "unit_en" in w else [])
            width = sum(load(p).width for p in ps); assert width <= w["w"], (w["type"], width)
            x = w["x"] + ((w["w"] - width) // 2 if w["align_h"] == "CENTER_H" else 0)
            for p in ps: put(p, x, w["y"]); x += load(p).width
    return im
widgets = json.loads(subprocess.check_output(["node", root + "scripts/preview.mjs"]))
a, b = (show([w for w in widgets if w["show_level"] == n]) for n in (1, 2))
both = Image.new("RGB", (980, 480), "#444"); both.paste(b, (0, 0)); both.paste(a, (500, 0)); both.save(sys.argv[1])
if len(sys.argv) == 2: a.convert("RGB").resize((324, 324), Image.LANCZOS).save(root + "assets/gt/images/preview.png")
