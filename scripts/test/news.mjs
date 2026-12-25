// New photo notifications, phone and watch together: node --import ./scripts/test/load.mjs scripts/test/news.mjs
import assert from "node:assert";
import fs from "node:fs";
import { createClient } from "../../app-side/beeper.js";
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
const ME = "@me:beeper.com", A = "@a:b", B = "@b:b";
let n = 0, queue = {}, calls = [], down = false;
const ev = (sender, content, ago = 0, type = "m.room.message") => ({ event_id: "$" + ++n, sender, type, content, origin_server_ts: Date.now() - ago });
const pic = () => ({ msgtype: "m.image", body: "x.jpg", url: "mxc://h/1", info: {} });
globalThis.fetch = async ({ url, method, body }) => {
  if (down) throw new Error("offline");
  const u = new URL(url), p = decodeURIComponent(u.pathname), json = (d, status = 200) => ({ status, body: JSON.stringify(d) });
  calls.push(p);
  if (p.endsWith("/filter")) return assert.equal(JSON.parse(body).room.timeline.limit, 20), json({ filter_id: "F" });
  if (p.endsWith("/sync")) {
    assert.equal(u.searchParams.get("filter"), "F");
    const join = queue; queue = {};
    return json({ next_batch: "s" + calls.length, rooms: { join: Object.fromEntries(Object.entries(join).map(([k, e]) => [k, { timeline: { events: e } }])) } });
  }
  if (p.endsWith("/joined_members")) return json({ joined: { [ME]: { display_name: "me" }, [A]: { display_name: "דני (WA)" }, ...(p.includes("!g") ? { [B]: { display_name: "רון" } } : {}) } });
  if (p.endsWith("/state/m.room.name")) return p.includes("!g") ? json({ name: "עבודה (WA)" }) : json({ errcode: "M_NOT_FOUND" }, 404);
  if (p.includes("/room_keys/keys/")) return json({ sessions: {} });
  throw new Error("unexpected " + p);
};
let disk = JSON.stringify({ user: ME, token: "T", key: "AAAA", version: "1" });
const make = () => createClient({ load: () => JSON.parse(disk), save: (v) => (disk = JSON.stringify(v)) });
let client = make();

// The real service on a fake watch
const src = fs.readFileSync(new URL("../../app-service/watcher.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
let svc, tick, near = true, mute = false, files = "ok", removed = 0, fileNo = 0; const notes = [];
const roundTrip = (work) => work.then((data) => JSON.parse(JSON.stringify({ ok: true, data })), () => ({ ok: false }));
const boot = () => {
  let listener = null, waiting = null;
  class TransferFile {
    inbox = { on: (_, f) => (listener = f), off: () => (listener = null), getNextFile: () => { const f = waiting; waiting = null; return f; } };
  }
  const deliver = async () => {
    await flush();
    if (files === "lost") return;
    let change;
    waiting = { filePath: "data://download/" + ++fileNo, readyState: "pending", on: (_, f) => (change = f) };
    if (listener) listener();
    if (change) change({ data: { readyState: files === "broken" ? "error" : "transferred" } });
  };
  const request = (m) => {
    if (mute) return new Promise(() => {});
    if (m.method === "NEWS") return roundTrip(client.news(m.got));
    if (files === "refused") return Promise.resolve({ ok: false });
    deliver();
    return Promise.resolve({ ok: true, data: { width: 240, height: 320 } });
  };
  new Function("notification", "connectStatus", "TransferFile", "rmSync", "Time", "BasePage", "AppService", src)(
    { notify: (x) => notes.push(x) }, () => near, TransferFile, () => removed++, class { onPerMinute(f) { tick = f; } },
    (o) => ({ ...o, request }), (o) => (svc = o));
  svc.onInit("from=app");
};
const target = (i) => JSON.parse(notes[i].actions[0].param);
boot();
const minutes = async (k) => { for (let i = 0; i < k; i++) { tick(); await flush(); await flush(); await flush(); await flush(); await flush(); } };

queue = { "!d:b": [ev(A, pic())] };
await minutes(2); assert.equal(notes.length, 0, "old photos are not announced");
queue = { "!d:b": [ev(A, { msgtype: "m.text", body: "hi" }), ev(ME, pic()), ev(A, {}), ev(A, pic())], "!g:b": [ev(B, pic())] };
await minutes(2); assert.equal(notes.length, 2);
assert.deepEqual([notes[0].title, notes[0].content], ["דני", "תמונה חדשה"]);
assert.deepEqual([notes[1].title, notes[1].content], ["עבודה", "רון: תמונה חדשה"]);
assert.equal(JSON.parse(notes[0].actions[0].param).room, "!d:b");
await minutes(6); assert.equal(notes.length, 2, "no repeats");
assert.equal(JSON.parse(disk).news.ready.length, 0, "acknowledged");
client = make(); boot(); // both sides restart
await minutes(4); assert.equal(notes.length, 2);
queue = { "!d:b": [ev(A, pic(), 4 * 3600000)] }; await minutes(2); assert.equal(notes.length, 2, "stale");
// Key arrives late: stays waiting, then opens
const late = ev(A, { ciphertext: "AAAA", session_id: "s" }, 0, "m.room.encrypted");
queue = { "!d:b": [late] }; await minutes(2);
assert.equal(JSON.parse(disk).news.locked.length, 1);
const d = JSON.parse(disk); d.news.locked[0].event = { ...late, type: "m.room.message", content: pic() }; disk = JSON.stringify(d); client = make();
await minutes(2); assert.equal(notes.length, 3);
// Burst
queue = { "!d:b": Array.from({ length: 6 }, () => ev(A, pic())) }; await minutes(2);
assert.equal(notes.length, 6); assert.match(notes[3].content, /ועוד 3/);
await minutes(4); assert.equal(notes.length, 6);
// Phone away, offline, silent: recovers without losing the photo
near = false; queue = { "!d:b": [ev(A, pic())] }; await minutes(5); assert.equal(notes.length, 6);
near = true; down = true; await minutes(4); assert.equal(notes.length, 6);
down = false; mute = true; await minutes(3); mute = false; await minutes(5); assert.equal(notes.length, 7);
assert.equal(client.latest().id, JSON.parse(notes[6].actions[0].param).id);
assert.ok(notes.every((_, i) => /^data:/.test(target(i).path) && target(i).w === 240), "photos came in advance");
// When bringing the photo fails, the notification still comes
for (const [i, mode] of ["refused", "broken", "lost"].entries()) {
  files = mode; queue = { "!d:b": [ev(A, pic())] };
  await minutes(4); assert.equal(notes.length, 8 + i, mode); assert.equal(target(7 + i).path, undefined);
}
files = "ok";
for (let i = 0; i < 12; i++) { queue = { "!d:b": [ev(A, pic())] }; await minutes(1); }
assert.equal(notes.length, 22); assert.ok(removed > 0, "old photos are removed");
console.log("ok");
