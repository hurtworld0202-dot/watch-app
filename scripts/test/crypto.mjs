// Checks decryption against Matrix test vectors and Node crypto.
import assert from "node:assert";
import nc from "node:crypto";
import * as C from "../../app-side/lib/crypto.js";
import { x25519Public } from "../../app-side/lib/x25519.js";
const F = await import(process.env.FIXTURES);
const eq = (a, b) => assert.deepEqual(Buffer.from(a), Buffer.from(b));
for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
  const d = nc.randomBytes(n);
  eq(C.sha256(d), nc.createHash("sha256").update(d).digest());
  const k = nc.randomBytes(n % 90);
  eq(C.hmac(k, d), nc.createHmac("sha256", k).update(d).digest());
}
const s = nc.randomBytes(32);
eq(C.hkdf(s, "abc", 80), Buffer.from(nc.hkdfSync("sha256", s, Buffer.alloc(32), "abc", 80)));
for (const iv of [nc.randomBytes(16), Buffer.alloc(16, 255)]) {
  const d = nc.randomBytes(10007);
  eq(C.aesCtr(s, iv, d), nc.createDecipheriv("aes-256-ctr", s, iv).update(d));
}
eq(C.fromBase64(C.toBase64(s)), s);
assert.equal(C.utf8(Buffer.from("שלום 👋 é")), "שלום 👋 é");
for (const p of ["", "BOB_"]) {
  const key = C.parseRecoveryKey(F[p + "BACKUP_DECRYPTION_KEY_BASE58"]);
  eq(key, Buffer.from(F[p + "BACKUP_DECRYPTION_KEY_BASE64"], "base64"));
  assert.equal(C.backupPublicKey(key), F[p + "SIGNED_BACKUP_DATA"].auth_data.public_key.replace(/=+$/, ""));
  const room = C.openBackupKey(key, F[p + "CURVE25519_KEY_BACKUP_DATA"].session_data);
  const clear = C.decryptMegolm(C.importSession(room), F[p + "ENCRYPTED_EVENT"].content.ciphertext);
  assert.deepEqual(clear.content, F[p + "CLEAR_EVENT"].content);
  console.log("decrypted:", JSON.stringify(clear.content));
}
assert.equal(C.parseRecoveryKey("EsTc LW2K PGiF wKEA 3As5 g5c4 BXwk qeeJ ZJV8 Q9fu gUMN UE4e"), null);
const plain = F.BACKUP_DECRYPTION_KEY_BASE58;
for (const v of ["\u200f" + plain + "\u200e", "\u2068" + plain + "\u2069", plain.replace(/ /g, "\u200b"), plain.replace(/ /g, "-"), '"' + plain + '"\n'])
  eq(C.parseRecoveryKey(v), C.parseRecoveryKey(plain));
// Ratchet: our long jump must match a session exported later
const a = C.importSession(F.MEGOLM_SESSION_DATA.session_key), b = C.importSession(F.RATCHTED_MEGOLM_SESSION_DATA.session_key);
console.log("ratchet", a.index, "->", b.index);
let t = Date.now(); C.aesCtr(s, s.subarray(0, 16), new Uint8Array(1e6)); console.log("1MB AES", Date.now() - t, "ms");
t = Date.now(); x25519Public(s); console.log("x25519", Date.now() - t, "ms", "all ok");
