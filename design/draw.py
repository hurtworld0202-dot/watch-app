"""Draws every picture the watch face uses into assets/gt/images: python3 design/draw.py"""
import base64, json, os, random
from playwright.sync_api import sync_playwright

here = os.path.dirname(os.path.abspath(__file__))
out = here + "/../assets/gt/images/"
font = base64.b64encode(open(here + "/oxanium-wght-normal.ttf.woff2", "rb").read()).decode()
X, H = "Ox", "Open Sans"


def pal(a):
    if a:
        return dict(g="#2f9c55", d="#17552d", w="#9cc9ab", red="#b84e49", yel="#cfa94e")
    return dict(g="#4dff88", d="#1f8f48", w="#d9ffe6", red="#ff6b63", yel="#ffd36b")


def T(x, y, s, t, c, w=600, f=X, a="middle", extra=""):
    return f'<text x="{x}" y="{y}" font-size="{s}" font-family="{f}" font-weight="{w}" fill="{c}" text-anchor="{a}" {extra}>{t}</text>'


def box(x, y, w, h, c, a):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="{"#000" if a else "#021007"}" fill-opacity="{1 if a else .92}" stroke="{c}" stroke-width="1.5"/>'


ROWS = [("דופק", "red"), ("צעדים", "g"), ("סוללה", "yel")]


def bg(a):
    p = pal(a)
    random.seed(5)
    rain = ""
    for x in range(20, 470, 20):
        n = random.randint(6, 15)
        y0 = random.randint(-60, 200)
        for k in range(n):
            op = (0.15 + 0.6 * k / n) * (0.8 if a else 1)
            rain += f'<text x="{x}" y="{y0 + k * 22}" font-size="16" font-family="{X}" font-weight="600" text-anchor="middle" opacity="{op:.2f}">{random.choice("0123456789ABCDEF")}</text>'
    b = '<rect width="480" height="480" fill="#000"/>'
    if not a:
        b += '<radialGradient id="r" cx="50%" cy="40%" r="65%"><stop offset="0" stop-color="#06331a"/><stop offset="1" stop-color="#010a05"/></radialGradient><circle cx="240" cy="240" r="240" fill="url(#r)"/>'
    b += f'<clipPath id="c"><circle cx="240" cy="240" r="232"/></clipPath><g clip-path="url(#c)" fill="{p["d"]}">{rain}</g>'
    b += f'<circle cx="240" cy="240" r="236" fill="none" stroke="{p["g"]}" stroke-width="{1.6 if a else 3}"/>'
    b += box(142, 63, 196, 70, p["g"], a) + box(62, 144, 356, 124, p["g"], a) + box(90, 277, 300, 130, p["g"], a)
    for i, (label, _) in enumerate(ROWS):
        y = 305 + i * 40
        b += T(356, y + 6, 19, label, p["w"], 500, H)
        b += "".join(f'<rect x="{186 + k * 10}" y="{y - 6}" width="7" height="12" fill="{p["d"]}" opacity=".55"/>' for k in range(13))
    return b


def cloud(c, dy=0):
    return f'<path transform="translate(0 {dy})" d="M9 22a6 6 0 0 1 .5-12 8 8 0 0 1 15-1.5 6.7 6.7 0 0 1 1.5 13.5z" fill="{c}"/>'


def weather(i, a):
    """One picture for each of Zepp's 29 weather codes"""
    p = pal(a)
    y, w, b = p["yel"], p["w"], "#4f8fb0" if a else "#6fd0ff"
    s = lambda cx, cy, r: f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{y}"/><circle cx="{cx}" cy="{cy}" r="{r * 1.65}" fill="none" stroke="{y}" stroke-width="{r * .55}" pathLength="8" stroke-dasharray=".28 .72"/>'
    m = lambda dx, dy, k: f'<path transform="translate({dx} {dy}) scale({k})" d="M20 4a13 13 0 1 0 10 19A11 11 0 0 1 20 4z" fill="{y}"/>'
    at = lambda k, n, gap: 17 + (k - (n - 1) / 2) * gap
    drops = lambda n: "".join(f'<path d="M{at(k, n, 6)} 24l-2.5 6" stroke="{b}" stroke-width="2.4" stroke-linecap="round"/>' for k in range(n))
    flakes = lambda n: "".join(f'<circle cx="{at(k, n, 7)}" cy="{27 + k % 2 * 2}" r="2" fill="{w}"/>' for k in range(n))
    lines = lambda c: "".join(f'<path d="M{4 + k % 2 * 4} {8 + k * 6}h22" stroke="{c}" stroke-width="2.8" stroke-linecap="round"/>' for k in range(4))
    bolt = f'<path d="M18 17l-6 8h4l-2 8 8-10h-4l3-6z" fill="{y}"/>'
    if i == 3: return s(17, 17, 8)
    if i == 0: return s(22, 11, 5.5) + cloud(w, 3)
    if i == 4: return cloud(w, 2)
    if i == 25: return T(17, 26, 26, "?", w)
    if i in (5, 7, 10, 18, 21, 24): return cloud(w, -3) + drops(2 if i == 5 else 3 if i == 7 else 4)
    if i == 1: return s(23, 9, 5) + cloud(w, -1) + drops(2)
    if i in (6, 8, 9, 16): return cloud(w, -3) + flakes(2 if i == 6 else 3 if i == 8 else 4)
    if i == 2: return s(23, 9, 5) + cloud(w, -1) + flakes(2)
    if i in (12, 19): return cloud(w, -3) + drops(2) + flakes(3)
    if i in (15, 20): return cloud(w, -3) + bolt
    if i in (13, 14): return lines(w)
    if i in (11, 17, 22, 23): return lines(y)
    if i == 26: return m(9, -2, 0.8) + cloud(w, 3)
    if i == 27: return m(9, -3, 0.8) + cloud(w, -1) + drops(2)
    return m(0, 0, 1)  # 28: clear night


DAYS = ["שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת", "ראשון"]  # the watch counts from Monday
MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"]

os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    os.remove(out + f)
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg = br.new_page(viewport={"width": 480, "height": 480})
    pg.set_content(f"<style>@font-face{{font-family:Ox;src:url(data:font/woff2;base64,{font});font-weight:200 800}}body{{margin:0;background:transparent}}svg{{display:block}}</style><div id=a></div>")
    pg.evaluate("Promise.all([document.fonts.load('800 118px Ox'),document.fonts.load('600 22px Ox')]).then(()=>0)")
    size = lambda t, s, w: pg.evaluate("([t,s,w])=>{const c=document.createElement('canvas').getContext('2d');c.font=`${w} ${s}px Ox`;return c.measureText(t).width}", [t, s, w])

    def save(name, w, h, body):
        pg.evaluate("s=>{document.getElementById('a').innerHTML=s}", f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>')
        pg.screenshot(path=out + name + ".png", omit_background=True, clip={"x": 0, "y": 0, "width": w, "height": h})

    big = max(round(size(str(n), 118, 800)) for n in range(10)) + 4
    small = max(round(size(str(n), 22, 600)) for n in range(10)) + 1
    temp = max(round(size(str(n), 26, 600)) for n in range(10)) + 1
    for m, a in (("n", False), ("a", True)):
        p = pal(a)
        save(f"bg_{m}", 480, 480, bg(a))
        style = f'stroke="{p["g"]}" stroke-width="2.4"' if a else ""
        fill = "#021007" if a else p["g"]
        for n in range(10):
            save(f"t{m}{n}", big, 92, T(big / 2, 88, 118, n, fill, 800, extra=style))
            save(f"s{m}{n}", small, 22, T(small / 2, 19, 22, n, p["w"]))
            save(f"d{m}{n}", temp, 26, T(temp / 2, 22, 26, n, p["w"]))
        save(f"t{m}c", 34, 92, T(17, 88, 118, ":", fill, 800, extra=style))
        save(f"s{m}p", 20, 22, T(10, 19, 22, "%", p["w"]))
        save(f"s{m}x", 30, 22, T(15, 19, 22, "--", p["w"]))
        save(f"d{m}o", 14, 26, T(6, 22, 26, "°", p["w"]))
        save(f"d{m}m", 14, 26, T(7, 22, 26, "-", p["w"]))
        save(f"d{m}x", 34, 26, T(17, 22, 26, "--", p["w"]))
        for i in range(29):
            save(f"w{m}{i}", 34, 34, weather(i, a))
        for i, d in enumerate(DAYS):
            save(f"k{m}{i}", 60, 26, T(0, 19, 18, d, p["w"], 500, H, "start"))
        for i, d in enumerate(MONTHS):
            save(f"m{m}{i}", 86, 26, T(86, 19, 18, "ב" + d, p["w"], 500, H, "end"))
        for i in range(31):
            save(f"y{m}{i}", 28, 26, T(14, 19, 18, i + 1, p["w"], 600, H))
        for r, (_, c) in enumerate(ROWS):
            for k in range(1, 14):
                save(f"b{m}{r}_{k}", 127, 12, "".join(f'<rect x="{j * 10}" y="{2.5 if a else 0}" width="7" height="{7 if a else 12}" fill="{p[c]}"/>' for j in range(k)))
    json.dump({"big": big, "small": small, "temp": temp}, open(here + "/sizes.json", "w"))
    print(big, small, temp, len(os.listdir(out)))
    br.close()
