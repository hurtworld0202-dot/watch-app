"""Take the package zeus built (dist/*.zab) and write out/app.zpk, ready for a zpkd1:// QR install.

Only packageInfo in the watch app.json changes: preview mode and a long expiry,
which is what Zepp's developer-mode scanner accepts from a plain link.
"""
import glob, io, json, os, zipfile


def read(data):
    return zipfile.ZipFile(io.BytesIO(data))


def pack(files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files:
            z.writestr(name, data)
    return out.getvalue()


zabs = glob.glob("dist/*.zab")
assert len(zabs) == 1, f"expected one .zab, found {zabs}"
zab = read(open(zabs[0], "rb").read())
zpks = json.loads(zab.read("manifest.json"))["zpks"]
assert len(zpks) == 1, f"expected one package, found {len(zpks)}"
print("platforms:", json.dumps(zpks[0].get("platforms")))

zpk = read(zab.read(zpks[0]["name"]))
device = read(zpk.read("device.zip"))
files = []
for name in device.namelist():
    data = device.read(name)
    if name == "app.json":
        config = json.loads(data)
        config["packageInfo"] = {**config.get("packageInfo", {}), "mode": "preview", "expiredTime": 2147483647}
        data = json.dumps(config, ensure_ascii=False).encode()
    files.append((name, data))
print("watch files:", device.namelist())

os.makedirs("out", exist_ok=True)
with open("out/app.zpk", "wb") as f:
    f.write(pack([("device.zip", pack(files))] + [(n, zpk.read(n)) for n in zpk.namelist() if n == "app-side.zip"]))
print("package files:", zpk.namelist())
print("size:", os.path.getsize("out/app.zpk"))
