// Whole flow against a fake Beeper: sign in, unlock, list, read, photo.
// Everything is encrypted here with Node's own crypto, not with the app's code.
import assert from "node:assert";
import nc from "node:crypto";
import fs from "node:fs";
import { createClient } from "../../app-side/beeper.js";
import { smallPng } from "../../app-side/image.js";
import { parseRecoveryKey } from "../../app-side/lib/crypto.js";
const F = await import(process.env.FIXTURES);

const b64 = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "");
const H = (k, d) => nc.createHmac("sha256", k).update(d).digest();
const HK = (k, info, n) => Buffer.from(nc.hkdfSync("sha256", k, Buffer.alloc(32), info, n));
const x = {
  priv: (raw) => nc.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b656e04220420", "hex"), raw]), format: "der", type: "pkcs8" }),
  pub: (raw) => nc.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b656e032100", "hex"), raw]), format: "der", type: "spki" }),
  raw: (k) => (k.type === "public" ? k : nc.createPublicKey(k)).export({ format: "der", type: "spki" }).subarray(-32),
};

const ME = "@adi:beeper.com", G1 = "@whatsapp_1:beeper.local", G2 = "@whatsapp_2:beeper.local", BOT = "@whatsappbot:beeper.local";
const RECOVERY = F.BACKUP_DECRYPTION_KEY_BASE58, ssss = Buffer.from(parseRecoveryKey(RECOVERY));
const backup = nc.randomBytes(32), backupPub = x.raw(x.priv(backup));

const sk = HK(ssss, "m.megolm_backup.v1", 64), iv0 = nc.randomBytes(16);
const ct0 = nc.createCipheriv("aes-256-ctr", sk.subarray(0, 32), iv0).update(b64(backup));
const secret = { encrypted: { KID: { iv: b64(iv0), ciphertext: b64(ct0), mac: b64(H(sk.subarray(32), ct0)) } } };

const store = {}; // backup rows
function megolm(room, sid, start, inBackup = true) {
  const R = [0, 1, 2, 3].map(() => nc.randomBytes(32));
  const idx = Buffer.alloc(4); idx.writeUInt32BE(start);
  if (inBackup) {
    const e = nc.generateKeyPairSync("x25519");
    const k = HK(nc.diffieHellman({ privateKey: e.privateKey, publicKey: x.pub(backupPub) }), "", 80);
    const c = nc.createCipheriv("aes-256-cbc", k.subarray(0, 32), k.subarray(64));
    const plain = JSON.stringify({ algorithm: "m.megolm.v1.aes-sha2", session_key: b64(Buffer.concat([Buffer.from([1]), idx, ...R, Buffer.alloc(32)])) });
    store[room + sid] = { ephemeral: b64(x.raw(e.publicKey)), ciphertext: b64(Buffer.concat([c.update(plain), c.final()])), mac: "x" };
  }
  let i = start;
  const step = () => { // straight from the Megolm spec
    i++;
    const j = i % 2 ** 24 === 0 ? 0 : i % 2 ** 16 === 0 ? 1 : i % 2 ** 8 === 0 ? 2 : 3, base = Buffer.from(R[j]);
    for (let n = j; n < 4; n++) R[n] = H(base, Buffer.from([n]));
  };
  return (content, type = "m.room.message", skip = 0) => {
    for (let n = 0; n < skip; n++) step();
    const k = HK(Buffer.concat(R), "MEGOLM_KEYS", 80), c = nc.createCipheriv("aes-256-cbc", k.subarray(0, 32), k.subarray(64));
    const body = Buffer.concat([c.update(JSON.stringify({ type, content, room_id: room })), c.final()]);
    const vi = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return Buffer.from(o); };
    const m = Buffer.concat([Buffer.from([3, 8]), vi(i), Buffer.from([0x12]), vi(body.length), body]);
    step();
    return { algorithm: "m.megolm.v1.aes-sha2", session_id: sid, ciphertext: b64(Buffer.concat([m, H(k.subarray(32, 64), m).subarray(0, 8), Buffer.alloc(64)])) };
  };
}
let n = 0; const now = Date.now();
const ev = (sender, content, ago = 0, type = "m.room.encrypted") => ({ event_id: "$" + ++n, sender, type, content, origin_server_ts: now - ago });

const media = {};
function attach(bytes, mime) {
  const key = nc.randomBytes(32), iv = Buffer.concat([nc.randomBytes(8), Buffer.alloc(8)]), id = "m" + Object.keys(media).length;
  media[id] = nc.createCipheriv("aes-256-ctr", key, iv).update(bytes);
  return { file: { url: "mxc://local.beeper.com/" + id, key: { k: key.toString("base64url") }, iv: b64(iv), hashes: { sha256: b64(nc.createHash("sha256").update(media[id]).digest()) } }, info: { mimetype: mime } };
}
const jpeg = fs.readFileSync(process.env.JPEG);
// A photo encrypted by mautrix-go's own FLOE code
const floe = JSON.parse(fs.readFileSync(process.env.FLOE));
media.floe = Buffer.from(floe.data, "base64");
const A = megolm("!a:b", "s/1+x", 0), A2 = megolm("!a:b", "s2", 250), B = megolm("!b:b", "s3", 0), L = megolm("!b:b", "s4", 0, false);
const chatA = [
  ev(G1, A({ msgtype: "m.text", body: "מה קורה אחי?" }), 9e6),
  ev(ME, A({ msgtype: "m.text", body: "הכול טוב 👍" }), 8e6),
  ev(G1, { ...A({ msgtype: "m.text", body: "* תיקון" }), "m.relates_to": { rel_type: "m.replace" } }, 7e6),
  ev(G1, {}, 6.5e6),
  ev(G1, A2({ msgtype: "m.text", body: "> <@x> ישן\n\nתשובה" }, "m.room.message", 20), 6e6), // crosses index 256
  ev(G1, A2({ msgtype: "m.image", body: "a.jpg", ...attach(jpeg, "image/jpeg") }, "m.room.message", 300), 60000),
  ev(G1, A2({ msgtype: "m.image", body: "b.jpg", file: { url: "mxc://local.beeper.com/floe", v: "x", floe_key: floe.key, floe_header: floe.header, hashes: { sha256: floe.sha } }, info: { mimetype: "image/jpeg" } }), 50000),
];
chatA[4].content["m.relates_to"] = { "m.in_reply_to": { event_id: "$1" } };
const chatB = [
  ev(G2, B({ msgtype: "m.text", body: "קבוצה" }), 9e7),
  ev(G1, L({ msgtype: "m.text", body: "סוד" }), 5000),
];
const st = (type, key, content) => ({ type, state_key: key, content, sender: BOT });
let calls = [];
const MANGLE = !!process.env.MANGLE; // act like Zepp on iPhone: escape every "%" again
globalThis.fetch = async ({ url, method, headers, body }) => {
  if (MANGLE) url = url.replace(/%/g, "%25");
  const u = new URL(url), p = decodeURIComponent(u.pathname), json = (d, status = 200) => ({ status, body: JSON.stringify(d) });
  calls.push(method + " " + p);
  if (p.endsWith("/v3/login")) {
    const q = JSON.parse(body);
    if (q.password !== "good") return json({ errcode: "M_FORBIDDEN", error: "x" }, 403);
    assert.ok(q.identifier.user === "adi" || q.identifier.address === "a@b.co");
    return json({ user_id: ME, access_token: "T", device_id: "D" });
  }
  assert.equal(headers.Authorization, "Bearer T");
  const who = p.match(/\/user\/([^/]+)\//);
  if (who && who[1] !== ME) return json({ errcode: "M_FORBIDDEN", error: "Cannot get account data for other users." }, 403);
  if (p.endsWith("/filter")) { assert.ok(JSON.parse(body).room.timeline); return json({ filter_id: "9" }); }
  if (p.endsWith("default_key")) return json({ key: "KID" });
  if (p.endsWith("account_data/m.megolm_backup.v1")) return json(secret);
  if (p.endsWith("room_keys/version")) return json({ version: "7", auth_data: { public_key: b64(backupPub) } });
  const k = p.match(/room_keys\/keys\/([^/]+)$/);
  if (k) {
    assert.equal(u.searchParams.get("version"), "7");
    const mine = Object.entries(store).filter(([id]) => id.startsWith(k[1]));
    return json({ sessions: Object.fromEntries(mine.map(([id, d]) => [id.slice(k[1].length), { session_data: d }])) });
  }
  if (p.endsWith("/sync")) assert.equal(u.searchParams.get("filter"), "9");
  if (p.endsWith("/sync")) return json(u.searchParams.get("since") ? { next_batch: "2" } : { next_batch: "1", rooms: { join: {
    "!a:b": { state: { events: [] }, summary: {}, timeline: { events: chatA } },
    "!b:b": { state: { events: [st("m.room.name", "", { name: "עבודה (WA)" })] }, timeline: { events: chatB } },
    "!s:b": { state: { events: [st("m.room.create", "", { type: "m.space" }), st("m.room.name", "", { name: "WhatsApp" })] }, timeline: { events: chatB } } } } });
  if (p.endsWith("/joined_members")) return json({ joined: { [ME]: { display_name: "עדיאל" }, [BOT]: { display_name: "bot" }, [G1]: { display_name: "יוסי (WA)" }, ...(p.includes("!b") ? { [G2]: { display_name: "דנה" } } : {}) } });
  if (p.endsWith("/messages")) return json({ chunk: [...(p.includes("!a") ? chatA : chatB)].reverse() });
  const m = p.match(/_matrix\/(client\/v1\/media|media\/v3)\/download\/local\.beeper\.com\/(\w+)/);
  if (m) return m[1] === "client/v1/media" ? { status: 404 } : { status: 200, arrayBuffer: async () => new Uint8Array(media[m[2]]).buffer };
  const one = p.match(/\/event\/(.+)$/);
  if (one) return json([...chatA, ...chatB].find((x) => x.event_id === one[1]));
  throw new Error("unexpected " + p);
};
let saved = null; const disk = { load: () => saved, save: (v) => (saved = v && JSON.parse(JSON.stringify(v))) };
let c = createClient(disk);
await assert.rejects(c.login("adi", "bad"), { code: "M_FORBIDDEN" });
await c.login("a@b.co", "good"); await c.logout().catch(() => {}); assert.equal(saved, null);
await c.login("@Adi:beeper.com", "good"); assert.ok(!c.ready());
await assert.rejects(c.unlock("nonsense"), /BAD_KEY/);
await assert.rejects(c.unlock(F.BOB_BACKUP_DECRYPTION_KEY_BASE58), /WRONG_KEY/);
await c.unlock(RECOVERY); assert.ok(c.ready());
const list = await c.chats(); console.log(list);
assert.deepEqual(list.map((r) => r.name), ["עבודה", "יוסי"]);
assert.equal(list[1].text, "[תמונה]");
assert.equal((await c.chats()).length, 2);
const a = await c.messages("!a:b"); console.log(a);
assert.deepEqual(a.map((m) => m.text), ["[תמונה]", "[תמונה]", "תשובה", "הכול טוב 👍", "מה קורה אחי?"]);
const b = await c.messages("!b:b"); console.log(b);
assert.ok(b[0].locked && b[1].who === "דנה");
c = createClient(disk); // Zepp restarted: photo must still open
const newer = await c.photo("!a:b", a[0].id);
assert.deepEqual(Buffer.from(newer.bytes), jpeg);
const p = await c.photo("!a:b", a[1].id);
assert.deepEqual(Buffer.from(p.bytes), jpeg);
let t = Date.now(); const s = await smallPng(p.bytes, p.mime);
console.log("photo", s.width, s.height, s.bytes.length, Date.now() - t, "ms");
fs.writeFileSync("/tmp/t/photo.png", s.bytes);
console.log("all ok");
