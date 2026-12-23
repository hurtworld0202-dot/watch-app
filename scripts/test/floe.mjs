// Checks FLOE against files made by mautrix-go's implementation.
import assert from "node:assert";
import nc from "node:crypto";
import fs from "node:fs";
import { openFloe, sha384 } from "../../app-side/lib/floe.js";
for (const n of [0, 1, 111, 112, 127, 128, 500]) {
  const d = nc.randomBytes(n);
  assert.deepEqual(Buffer.from(sha384(d)), nc.createHash("sha384").update(d).digest());
}
const b = (s) => new Uint8Array(Buffer.from(s, "base64"));
for (const v of JSON.parse(fs.readFileSync(process.env.VECTORS))) {
  assert.deepEqual(Buffer.from(openFloe(b(v.key), b(v.header), b(v.data))), Buffer.from(v.plain, "base64"));
  const bad = b(v.data);
  bad[bad.length >> 1] ^= 1;
  assert.throws(() => openFloe(b(v.key), b(v.header), bad));
  assert.throws(() => openFloe(b(v.key).fill(1), b(v.header), b(v.data)), /wrong photo key/);
  console.log("floe", b(v.data).length, "ok");
}
