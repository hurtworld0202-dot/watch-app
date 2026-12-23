// Finds out what the phone side can do with files, because Zepp's docs don't cover it.
// No sign-in and no personal data: only public files and Beeper's public version page.
import { convertLib } from "@zeppos/zml/base-side";

const BASE = "https://raw.githubusercontent.com/scikit-image/scikit-image/v0.22.0/skimage/data/";
const TINY_PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAH0lEQVR4XmM8oaHBQApgIkUxCIxqIAaMhhIxgPahBACMLQE4eOk7RgAAAABJRU5ErkJggg=="; // 16x16 red square

const short = (e, n) => String((e && e.message) || e || "?").slice(0, n || 70);
const tail = (s) => String(s).slice(-26);

function decode64(s) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out = [];
  let bits = 0;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = abc.indexOf(s[i]);
    if (v < 0) continue;
    bits = ((bits << 6) | v) & 0xffffff;
    n += 6;
    if (n >= 8) {
      n -= 8;
      out.push((bits >> n) & 255);
    }
  }
  return new Uint8Array(out);
}

// Short description of any value: kind, length and first bytes
function describe(v) {
  if (v === undefined || v === null) return String(v);
  if (typeof v === "string") {
    return "str" + v.length + ":" + [0, 1, 2].map((i) => v.charCodeAt(i)).join(",");
  }
  if (v instanceof ArrayBuffer) return "AB:" + describe(new Uint8Array(v));
  if (v.byteLength !== undefined && v.length !== undefined) {
    return "bytes" + v.length + ":" + [v[0], v[1], v[2]].join(",");
  }
  return typeof v + "{" + Object.keys(v).slice(0, 5).join(",") + "}";
}

function limit(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms)),
  ]);
}

export async function runChecks(host) {
  const lines = ["phone v4"]; // shows which phone-side code is really running
  const check = async (name, fn) => {
    try {
      lines.push(name + " OK " + ((await limit(fn(), 45000)) || ""));
    } catch (e) {
      lines.push(name + " NO " + short(e));
    }
    host.call({ type: "CHECKS", lines, done: false });
  };
  const id = Date.now();
  const wanted = "data://download/c" + id + ".png";
  let saved = wanted;

  await check("A saved", async () => {
    saved = await host.getFile(BASE + "chelsea.png", wanted);
    return (saved === wanted ? "same " : "other ") + tail(saved);
  });
  await check("B fs", async () => {
    const names = Object.keys(fs).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(fs) || {}));
    return names.filter((n) => n.slice(0, 2) !== "__" && !(n in {})).join(",").slice(0, 90);
  });
  await check("C read", async () => {
    const options = [undefined, {}, { encoding: "binary" }, { encoding: "base64" }, "base64"];
    let last = "";
    for (const path of saved === wanted ? [saved] : [saved, wanted]) {
      for (let i = 0; i < options.length; i++) {
        try {
          const v = await limit(
            Promise.resolve(options[i] === undefined ? fs.readFile(path) : fs.readFile(path, options[i])),
            8000
          );
          if (v !== undefined && v !== null) return i + " " + describe(v);
          last = i + " empty";
        } catch (e) {
          last = i + " " + String((e && e.message) || e).replace(path, "P");
        }
      }
    }
    throw new Error(last);
  });
  await check("D write", async () => {
    const bytes = decode64(TINY_PNG);
    const ways = {
      u8: [bytes],
      buf: [bytes.buffer],
      b64: [TINY_PNG, { encoding: "base64" }],
    };
    let last = "";
    for (const dir of ["data://download/", "data://"]) {
      for (const way of Object.keys(ways)) {
        const path = dir + "w" + id + way + ".png";
        try {
          await limit(Promise.resolve(fs.writeFile(path, ...ways[way])), 8000);
          const r = await limit(convertLib.convert({ filePath: path, targetFilePath: path + "_o" }), 8000);
          return way + " " + dir.length + " size" + ((r && r.options && r.options.size) || "?");
        } catch (e) {
          last = way + " " + String((e && e.message) || e).replace(path, "P");
        }
      }
    }
    throw new Error(last);
  });
  await check("E jpeg", async () => {
    const jpg = await host.getFile(BASE + "rocket.jpg", "data://download/j" + id + ".jpg");
    const r = await convertLib.convert({ filePath: jpg, targetFilePath: jpg + "_o" });
    return "size" + ((r && r.options && r.options.size) || "?");
  });
  await check("F fetch", async () => {
    const r = await fetch({ url: BASE + "rocket.jpg", method: "GET", responseType: "arraybuffer" });
    let text = describe(r.body);
    if (typeof r.arrayBuffer === "function") text += " ab " + describe(await r.arrayBuffer());
    return text;
  });
  await check("G has", async () => {
    const found = {
      xhr: typeof XMLHttpRequest,
      wasm: typeof WebAssembly,
      crypto: typeof crypto,
      atob: typeof atob,
      Buffer: typeof Buffer,
      canvas: typeof OffscreenCanvas,
      doc: typeof document,
      ws: typeof WebSocket,
    };
    return Object.keys(found).filter((k) => found[k] !== "undefined").join(",");
  });
  host.call({ type: "CHECKS", lines, done: true });
}
