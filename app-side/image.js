// Photo bytes -> small PNG that Zepp can convert for the watch.
import { decode } from "./lib/jpeg";

const MAX_SIDE = 320;

// The converter pads width to a multiple of 16, so choose one
export function fit(w, h) {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const width = Math.max(16, Math.round((w * scale) / 16) * 16);
  return { width, height: Math.max(16, Math.round((width * h) / w)) };
}

// Average of every source pixel that lands in each target pixel
export function shrink(src, size) {
  const { width, height } = size;
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * src.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * src.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * src.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * src.width) / width));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * src.width + sx) * 4;
          r += src.data[i];
          g += src.data[i + 1];
          b += src.data[i + 2];
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * width + x) * 3;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  return out;
}

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

// Uncompressed PNG: it only travels from this code to Zepp's converter
export function png(rgb, width, height) {
  const row = width * 3 + 1;
  const raw = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * (row - 1), (y + 1) * (row - 1)), y * row + 1);
  const blocks = Math.ceil(raw.length / 65535);
  const z = new Uint8Array(2 + blocks * 5 + raw.length + 4);
  z[0] = 0x78;
  z[1] = 1;
  let at = 2;
  let a = 1;
  let b = 0;
  for (let p = 0; p < raw.length; p += 65535) {
    const n = Math.min(65535, raw.length - p);
    z.set([p + n >= raw.length ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255], at);
    z.set(raw.subarray(p, p + n), at + 5);
    at += 5 + n;
  }
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    b = (b + a) % 65521;
  }
  z.set([b >> 8, b & 255, a >> 8, a & 255], at);
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (name, data) => {
    const c = new Uint8Array(12 + data.length);
    c.set(u32(data.length));
    for (let i = 0; i < 4; i++) c[4 + i] = name.charCodeAt(i);
    c.set(data, 8);
    let crc = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) crc = CRC[(crc ^ c[i]) & 255] ^ (crc >>> 8);
    c.set(u32(~crc >>> 0), 8 + data.length);
    return c;
  };
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", new Uint8Array([...u32(width), ...u32(height), 8, 2, 0, 0, 0])),
    chunk("IDAT", z),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// PNG, WebP and anything else goes through the phone's own decoder
async function decodeWithCanvas(bytes, mime) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime || "image/png" }));
  const size = fit(bitmap.width, bitmap.height);
  const ctx = new OffscreenCanvas(size.width, size.height).getContext("2d");
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  return { width: size.width, height: size.height, data: ctx.getImageData(0, 0, size.width, size.height).data };
}

export async function smallPng(bytes, mime) {
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const source = isJpeg
    ? decode(bytes, { useTArray: true, tolerantDecoding: true, maxResolutionInMP: 60, maxMemoryUsageInMB: 1024 })
    : await decodeWithCanvas(bytes, mime);
  const size = fit(source.width, source.height);
  return { ...size, bytes: png(shrink(source, size), size.width, size.height) };
}
