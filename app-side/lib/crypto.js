// The small set of crypto that reading encrypted Matrix messages needs. Decryption only.
import { x25519, x25519Public } from "./x25519";

/* ---------- bytes ---------- */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_REV = {};
for (let i = 0; i < 64; i++) B64_REV[B64[i]] = i;
B64_REV["-"] = 62;
B64_REV["_"] = 63;

export function fromBase64(s) {
  const out = [];
  let bits = 0;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = B64_REV[s[i]];
    if (v === undefined) continue;
    bits = ((bits << 6) | v) & 0xffffff;
    n += 6;
    if (n >= 8) {
      n -= 8;
      out.push((bits >> n) & 255);
    }
  }
  return new Uint8Array(out);
}

export function toBase64(b) {
  let s = "";
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    s += B64[v >> 18] + B64[(v >> 12) & 63];
    if (i + 1 < b.length) s += B64[(v >> 6) & 63];
    if (i + 2 < b.length) s += B64[v & 63];
  }
  return s; // unpadded, as Matrix uses
}

export function ascii(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

export function utf8(b) {
  let s = "";
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let p = c;
    if (c >= 0xf0) p = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xe0) p = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else if (c >= 0xc0) p = ((c & 31) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(p);
  }
  return s;
}

export function equal(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ---------- SHA-256, HMAC, HKDF ---------- */
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
(function init() {
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) prime = false;
    if (!prime) continue;
    if (n < 8) H0[n] = frac(Math.sqrt(c));
    K[n++] = frac(Math.cbrt(c));
  }
})();

export function sha256(data) {
  const h = new Uint32Array(H0);
  const w = new Uint32Array(64);
  const len = data.length;
  const msg = new Uint8Array(((len + 72) >> 6) << 6);
  msg.set(data);
  msg[len] = 128;
  const view = new DataView(msg.buffer);
  view.setUint32(msg.length - 8, Math.floor(len / 536870912));
  view.setUint32(msg.length - 4, (len << 3) >>> 0);
  for (let p = 0; p < msg.length; p += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(p + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += k;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
  return out;
}

export function hmac(key, data) {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const inner = concat(k.map((x) => x ^ 0x36), data);
  return sha256(concat(k.map((x) => x ^ 0x5c), sha256(inner)));
}

export function hkdf(secret, info, length) {
  const prk = hmac(new Uint8Array(32), secret);
  let block = new Uint8Array(0);
  let out = new Uint8Array(0);
  for (let i = 1; out.length < length; i++) {
    block = hmac(prk, concat(block, ascii(info), new Uint8Array([i])));
    out = concat(out, block);
  }
  return out.slice(0, length);
}

/* ---------- AES-256 ---------- */
const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
(function init() {
  let p = 1;
  let q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 128 ? 0x11b : 0)) & 255;
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 255;
    if (q & 128) q ^= 9;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 255;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) INV[SBOX[i]] = i;
})();
const xt = (x) => ((x << 1) ^ (x & 128 ? 0x1b : 0)) & 255;
const M9 = new Uint8Array(256);
const M11 = new Uint8Array(256);
const M13 = new Uint8Array(256);
const M14 = new Uint8Array(256);
const M2 = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const a = xt(i);
  const b = xt(a);
  const c = xt(b);
  M2[i] = a;
  M9[i] = c ^ i;
  M11[i] = c ^ a ^ i;
  M13[i] = c ^ b ^ i;
  M14[i] = c ^ b ^ a;
}

function expandKey(key) {
  const w = new Uint8Array(240);
  w.set(key);
  let rc = 1;
  for (let i = 32; i < 240; i += 4) {
    let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]];
    if (i % 32 === 0) {
      t = [SBOX[t[1]] ^ rc, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rc = xt(rc);
    } else if (i % 32 === 16) {
      t = t.map((x) => SBOX[x]);
    }
    for (let j = 0; j < 4; j++) w[i + j] = w[i - 32 + j] ^ t[j];
  }
  return w;
}

function encryptBlock(rk, s, t) {
  for (let i = 0; i < 16; i++) s[i] ^= rk[i];
  for (let r = 1; r <= 14; r++) {
    for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) t[c * 4 + i] = SBOX[s[((c + i) % 4) * 4 + i]];
    for (let c = 0; c < 16; c += 4) {
      const a = t[c];
      const b = t[c + 1];
      const d = t[c + 2];
      const e = t[c + 3];
      if (r < 14) {
        const x = a ^ b ^ d ^ e;
        s[c] = a ^ x ^ M2[a ^ b];
        s[c + 1] = b ^ x ^ M2[b ^ d];
        s[c + 2] = d ^ x ^ M2[d ^ e];
        s[c + 3] = e ^ x ^ M2[e ^ a];
      } else {
        s[c] = a;
        s[c + 1] = b;
        s[c + 2] = d;
        s[c + 3] = e;
      }
    }
    for (let i = 0; i < 16; i++) s[i] ^= rk[r * 16 + i];
  }
}

function decryptBlock(rk, s, t) {
  for (let i = 0; i < 16; i++) s[i] ^= rk[224 + i];
  for (let r = 13; r >= 0; r--) {
    for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) t[((c + i) % 4) * 4 + i] = INV[s[c * 4 + i]];
    for (let i = 0; i < 16; i++) t[i] ^= rk[r * 16 + i];
    for (let c = 0; c < 16; c += 4) {
      const a = t[c];
      const b = t[c + 1];
      const d = t[c + 2];
      const e = t[c + 3];
      if (r > 0) {
        s[c] = M14[a] ^ M11[b] ^ M13[d] ^ M9[e];
        s[c + 1] = M9[a] ^ M14[b] ^ M11[d] ^ M13[e];
        s[c + 2] = M13[a] ^ M9[b] ^ M14[d] ^ M11[e];
        s[c + 3] = M11[a] ^ M13[b] ^ M9[d] ^ M14[e];
      } else {
        s[c] = a;
        s[c + 1] = b;
        s[c + 2] = d;
        s[c + 3] = e;
      }
    }
  }
}

export function aesCtr(key, iv, data) {
  const rk = expandKey(key);
  const ctr = new Uint8Array(iv);
  const s = new Uint8Array(16);
  const t = new Uint8Array(16);
  const out = new Uint8Array(data.length);
  for (let p = 0; p < data.length; p += 16) {
    s.set(ctr);
    encryptBlock(rk, s, t);
    for (let i = 0; i < 16 && p + i < data.length; i++) out[p + i] = data[p + i] ^ s[i];
    for (let i = 15; i >= 0; i--) {
      ctr[i] = (ctr[i] + 1) & 255;
      if (ctr[i] !== 0) break;
    }
  }
  return out;
}

function aesCbcDecrypt(key, iv, data) {
  if (!data.length || data.length % 16) throw new Error("bad ciphertext");
  const rk = expandKey(key);
  const out = new Uint8Array(data.length);
  const s = new Uint8Array(16);
  const t = new Uint8Array(16);
  let prev = iv;
  for (let p = 0; p < data.length; p += 16) {
    const block = data.subarray(p, p + 16);
    s.set(block);
    decryptBlock(rk, s, t);
    for (let i = 0; i < 16; i++) out[p + i] = s[i] ^ prev[i];
    prev = block;
  }
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 16) throw new Error("bad padding");
  return out.subarray(0, out.length - pad);
}

/* ---------- Matrix ---------- */
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

// Copying on a phone can add spaces, dashes, quotes and invisible direction marks
export function cleanRecoveryKey(text) {
  return String(text).replace(/[^0-9A-Za-z]/g, "");
}

// "EsTc LW2K ..." -> 32 key bytes, or null when it was mistyped
export function parseRecoveryKey(text) {
  const bytes = [];
  for (const ch of cleanRecoveryKey(text)) {
    let carry = B58.indexOf(ch);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 255;
      carry >>= 8;
    }
    while (carry) {
      bytes.push(carry & 255);
      carry >>= 8;
    }
  }
  const b = bytes.reverse();
  if (b.length !== 35 || b[0] !== 0x8b || b[1] !== 0x01 || b.reduce((x, y) => x ^ y, 0) !== 0) return null;
  return new Uint8Array(b.slice(2, 34));
}

// Secret storage: returns the secret's text, or null when the key doesn't fit
export function openSecret(key, name, box) {
  const keys = hkdf(key, name, 64);
  const data = fromBase64(box.ciphertext);
  if (!equal(hmac(keys.slice(32), data), fromBase64(box.mac))) return null;
  return utf8(aesCtr(keys.slice(0, 32), fromBase64(box.iv), data));
}

export function backupPublicKey(secret) {
  return toBase64(x25519Public(secret));
}

// One room key from the server-side key backup
export function openBackupKey(secret, data) {
  const shared = x25519(secret, fromBase64(data.ephemeral));
  const k = hkdf(shared, "", 80);
  const plain = aesCbcDecrypt(k.slice(0, 32), k.slice(64, 80), fromBase64(data.ciphertext));
  return JSON.parse(utf8(plain)).session_key;
}

function advance(session, target) {
  const r = session.parts.map((p) => p.slice());
  for (let n = session.index; n < target; ) {
    n++;
    const from = n % 16777216 === 0 ? 0 : n % 65536 === 0 ? 1 : n % 256 === 0 ? 2 : 3;
    for (let i = 3; i >= from; i--) r[i] = hmac(r[from], new Uint8Array([i]));
  }
  return { index: target, parts: r };
}

export function importSession(sessionKey) {
  const b = fromBase64(sessionKey);
  if (b[0] !== 1 || b.length < 133) throw new Error("bad room key");
  const parts = [0, 1, 2, 3].map((i) => b.slice(5 + i * 32, 37 + i * 32));
  return { index: ((b[1] << 24) | (b[2] << 16) | (b[3] << 8) | b[4]) >>> 0, parts };
}

export function decryptMegolm(session, ciphertext) {
  const b = fromBase64(ciphertext);
  let at = 1;
  const varint = () => {
    let v = 0;
    let mul = 1;
    let c;
    do {
      c = b[at++];
      v += (c & 127) * mul;
      mul *= 128;
    } while (c & 128);
    return v;
  };
  let index = 0;
  let body = null;
  const end = b.length - 72; // 8 bytes MAC + 64 bytes signature
  while (at < end) {
    const tag = b[at++];
    const v = varint();
    if (tag === 0x08) index = v;
    else if (tag === 0x12) {
      body = b.subarray(at, at + v);
      at += v;
    } else break;
  }
  if (b[0] !== 3 || !body) throw new Error("bad message");
  if (index < session.index) throw new Error("key starts later");
  const now = advance(session, index);
  const k = hkdf(concat(...now.parts), "MEGOLM_KEYS", 80);
  const mac = hmac(k.slice(32, 64), b.subarray(0, end)).slice(0, 8);
  if (!equal(mac, b.subarray(end, end + 8))) throw new Error("wrong key");
  return JSON.parse(utf8(aesCbcDecrypt(k.slice(0, 32), k.slice(64, 80), body)));
}
