// Beeper's newer file encryption: FLOE (GCM256_IV256_4K), used when a file has "floe_key".
// Format: https://github.com/Snowflake-Labs/floe-specification and Matrix MSC4571.
import { aesCtr, ascii, concat, equal } from "./crypto";

const SEGMENT = 4096;
const OVERHEAD = 32; // 4 length + 12 IV + 16 tag
const PARAMS = new Uint8Array([0, 0, 0, 0, 16, 0, 0, 0, 0, 32]); // AES-GCM-256, SHA-384, 4096, 32

/* ---------- SHA-384. BigInt is slow, but only a few hundred bytes are ever hashed ---------- */
const big = BigInt;
const MASK = big("0xffffffffffffffff");
const N = [];
for (let i = 0; i <= 64; i++) N.push(big(i));
const rotr = (x, n) => ((x >> N[n]) | (x << N[64 - n])) & MASK;

// First 64 bits after the point of the square/cube root of a prime
function rootBits(p, power) {
  const target = big(p) << big(64 * power);
  let low = big(0);
  let high = big(1) << big(70);
  while (high - low > N[1]) {
    const mid = (low + high) >> N[1];
    const value = power === 2 ? mid * mid : mid * mid * mid;
    if (value <= target) low = mid;
    else high = mid;
  }
  return low & MASK;
}
const K = [];
const H = [];
function constants() {
  if (K.length) return;
  const primes = [];
  for (let c = 2; primes.length < 80; c++) if (primes.every((p) => c % p)) primes.push(c);
  primes.forEach((p) => K.push(rootBits(p, 3)));
  primes.slice(8, 16).forEach((p) => H.push(rootBits(p, 2))); // SHA-384 starts from the 9th prime
}

export function sha384(data) {
  constants();
  const msg = new Uint8Array(((data.length + 17 + 127) >> 7) << 7);
  msg.set(data);
  msg[data.length] = 128;
  const view = new DataView(msg.buffer);
  view.setUint32(msg.length - 4, data.length * 8);
  const h = H.slice();
  for (let at = 0; at < msg.length; at += 128) {
    const w = [];
    for (let i = 0; i < 16; i++) {
      w.push((big(view.getUint32(at + i * 8)) << N[32]) | big(view.getUint32(at + i * 8 + 4)));
    }
    for (let i = 16; i < 80; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = rotr(x, 1) ^ rotr(x, 8) ^ (x >> N[7]);
      const s1 = rotr(y, 19) ^ rotr(y, 61) ^ (y >> N[6]);
      w.push((w[i - 16] + s0 + w[i - 7] + s1) & MASK);
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 80; i++) {
      const s1 = rotr(e, 14) ^ rotr(e, 18) ^ rotr(e, 41);
      const t1 = (k + s1 + ((e & f) ^ ((e ^ MASK) & g)) + K[i] + w[i]) & MASK;
      const s0 = rotr(a, 28) ^ rotr(a, 34) ^ rotr(a, 39);
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) & MASK;
      k = g;
      g = f;
      f = e;
      e = (d + t1) & MASK;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) & MASK;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => (h[i] = (h[i] + v) & MASK));
  }
  const out = new DataView(new ArrayBuffer(48));
  const low = big("0xffffffff");
  for (let i = 0; i < 6; i++) {
    out.setUint32(i * 8, Number(h[i] >> N[32]));
    out.setUint32(i * 8 + 4, Number(h[i] & low));
  }
  return new Uint8Array(out.buffer);
}

function hmac384(key, data) {
  const k = new Uint8Array(128);
  k.set(key);
  const inner = sha384(concat(k.map((x) => x ^ 0x36), data));
  return sha384(concat(k.map((x) => x ^ 0x5c), inner));
}

// HKDF-Expand; every output here fits in one block
function derive(key, iv, purpose, length) {
  return hmac384(key, concat(PARAMS, iv, purpose, new Uint8Array([1]))).slice(0, length);
}

/* ---------- AES-256-GCM ---------- */
function ghash(h, blocks) {
  const hv = new DataView(h.buffer, h.byteOffset, 16);
  const v = new DataView(blocks.buffer);
  let y0 = 0;
  let y1 = 0;
  let y2 = 0;
  let y3 = 0;
  for (let at = 0; at < blocks.length; at += 16) {
    const x = [y0 ^ v.getInt32(at), y1 ^ v.getInt32(at + 4), y2 ^ v.getInt32(at + 8), y3 ^ v.getInt32(at + 12)];
    let a = hv.getInt32(0);
    let b = hv.getInt32(4);
    let c = hv.getInt32(8);
    let d = hv.getInt32(12);
    y0 = y1 = y2 = y3 = 0;
    for (let i = 0; i < 4; i++) {
      const word = x[i];
      for (let bit = 31; bit >= 0; bit--) {
        const take = -((word >>> bit) & 1);
        y0 ^= a & take;
        y1 ^= b & take;
        y2 ^= c & take;
        y3 ^= d & take;
        const carry = -(d & 1);
        d = (d >>> 1) | (c << 31);
        c = (c >>> 1) | (b << 31);
        b = (b >>> 1) | (a << 31);
        a = (a >>> 1) ^ (carry & 0xe1000000);
      }
    }
  }
  const out = new DataView(new ArrayBuffer(16));
  [y0, y1, y2, y3].forEach((y, i) => out.setInt32(i * 4, y));
  return new Uint8Array(out.buffer);
}

function openGcm(key, h, iv, data, tag, aad) {
  const counter = (n) => concat(iv, new Uint8Array([0, 0, 0, n]));
  const padded = (data.length + 15) & ~15;
  const blocks = new Uint8Array(16 + padded + 16);
  blocks.set(aad);
  blocks.set(data, 16);
  const v = new DataView(blocks.buffer);
  v.setUint32(16 + padded + 4, aad.length * 8);
  v.setUint32(16 + padded + 12, data.length * 8);
  if (!equal(aesCtr(key, counter(1), ghash(h, blocks)), tag)) throw new Error("damaged photo");
  return aesCtr(key, counter(2), data);
}

/* ---------- FLOE ---------- */
export function openFloe(key, header, data) {
  if (key.length !== 32 || header.length !== 74 || !equal(header.subarray(0, 10), PARAMS)) {
    throw new Error("unknown FLOE parameters");
  }
  const iv = header.slice(10, 42);
  if (!equal(derive(key, iv, ascii("HEADER_TAG:"), 32), header.subarray(42))) throw new Error("wrong photo key");
  const messageKey = derive(key, iv, ascii("MESSAGE_KEY:"), 48);
  // The segment key changes only every 2^20 segments (4 GB), so one is enough
  if (!data.length || data.length > SEGMENT * 1048576) throw new Error("bad photo size");
  const segmentKey = derive(messageKey, iv, concat(ascii("DEK:"), new Uint8Array(8)), 32);
  const h = aesCtr(segmentKey, new Uint8Array(16), new Uint8Array(16));
  const count = Math.ceil(data.length / SEGMENT);
  const out = new Uint8Array(Math.max(0, data.length - count * OVERHEAD));
  for (let i = 0; i < count; i++) {
    const part = data.subarray(i * SEGMENT, (i + 1) * SEGMENT);
    const last = i === count - 1;
    const length = new DataView(part.buffer, part.byteOffset, 4).getUint32(0);
    if (part.length < OVERHEAD || length !== (last ? part.length : 0xffffffff)) throw new Error("incomplete photo");
    const aad = new Uint8Array(9);
    new DataView(aad.buffer).setUint32(4, i);
    aad[8] = last ? 1 : 0;
    const end = part.length - 16;
    out.set(openGcm(segmentKey, h, part.slice(4, 16), part.subarray(16, end), part.subarray(end), aad), i * (SEGMENT - OVERHEAD));
  }
  return out;
}
