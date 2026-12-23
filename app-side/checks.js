// Checks what the phone side can do, because Zepp's docs don't cover it.
// No sign-in and no personal data: only public files and Beeper's public version page.
import { convertLib } from "@zeppos/zml/base-side";

const BASE = "https://raw.githubusercontent.com/scikit-image/scikit-image/v0.22.0/skimage/data/";
const PNG_SIZE = 240512;

function short(e) {
  return String((e && e.message) || e || "?").slice(0, 40);
}

// Accepts whatever fs.readFile returns and gives real bytes, or null
function toBytes(v) {
  if (!v) return null;
  if (typeof v === "object" && v.data && !v.byteLength) v = v.data;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof v === "object" && v.buffer) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return null;
}

function isPng(b) {
  return !!b && b.length === PNG_SIZE && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71;
}

async function readBytes(path) {
  const seen = [];
  const tries = [undefined, { encoding: "binary" }, { encoding: "base64" }];
  for (let i = 0; i < tries.length; i++) {
    try {
      const raw = await (tries[i] ? fs.readFile(path, tries[i]) : fs.readFile(path));
      const bytes = toBytes(raw);
      if (isPng(bytes)) return { bytes, how: "bytes" + i };
      if (typeof raw === "string" && raw.slice(0, 5) === "iVBOR") return { bytes: null, how: "base64-" + i };
      seen.push(typeof raw + (raw && raw.length ? raw.length : ""));
    } catch (e) {
      seen.push(short(e));
    }
  }
  throw new Error(seen.join(","));
}

export async function runChecks(host) {
  const lines = [];
  const check = async (name, fn) => {
    try {
      lines.push(name + " OK " + ((await fn()) || ""));
    } catch (e) {
      lines.push(name + " NO " + short(e));
    }
    host.call({ type: "CHECKS", lines, done: false });
  };
  const png = "data://download/c" + Date.now() + ".png";
  const jpg = png.replace(".png", ".jpg");
  let bytes = null;

  await check("1 beeper", async () => {
    const r = await fetch({ url: "https://matrix.beeper.com/_matrix/client/versions", method: "GET" });
    if (r.status && r.status !== 200) throw new Error("HTTP " + r.status);
    const body = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    if (body.indexOf("versions") < 0) throw new Error("bad reply");
  });
  await check("2 jpeg", async () => {
    await host.getFile(BASE + "rocket.jpg", jpg);
    const r = await convertLib.convert({ filePath: jpg, targetFilePath: jpg + "_out" });
    const size = r && r.options && r.options.size;
    if (!size) throw new Error("no size");
    return Math.round(size / 1024) + "KB";
  });
  await check("3 read", async () => {
    await host.getFile(BASE + "chelsea.png", png);
    const r = await readBytes(png);
    bytes = r.bytes;
    return r.how;
  });
  await check("4 write", async () => {
    if (!bytes) throw new Error("no bytes");
    const copy = png.replace(".png", "w.png");
    let how = "u8";
    try {
      await fs.writeFile(copy, bytes);
      if (!isPng((await readBytes(copy)).bytes)) throw new Error("mismatch");
    } catch (e) {
      how = "buf";
      await fs.writeFile(copy, bytes.slice().buffer);
      if (!isPng((await readBytes(copy)).bytes)) throw new Error("mismatch");
    }
    return how;
  });
  await check("5 speed", async () => {
    const box = new Uint8Array(65536);
    const t = Date.now();
    let x = 1;
    for (let i = 0; i < 5000000; i++) {
      x = Math.imul(x, 1103515245) + 12345;
      box[i & 65535] ^= x >>> 16;
    }
    return Date.now() - t + "ms";
  });
  host.call({ type: "CHECKS", lines, done: true });
}
