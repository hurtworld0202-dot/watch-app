// Runs the watch pages and the guard with a fake watch: node scripts/test/pages.mjs
import assert from "node:assert";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const strip = (s) => s.replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const disk = {}, live = new Set(), alarms = new Set(), services = new Set();
let allowed = false, answer, alarmNo = 0, page, toast = 0;
const hmUI = {
  widget: new Proxy({}, { get: (_, k) => k }), align: {}, text_style: {}, event: {}, prop: {},
  createWidget: (kind, o) => { const w = { kind, o, addEventListener: (_, f) => (w.click = f) }; live.add(w); return w; },
  deleteWidget: (w) => assert.ok(live.delete(w), "deleted twice"), getTextLayout: () => ({ height: 30 }),
};
const service = {
  getAllAppServices: () => { if (!allowed) throw new Error("permission"); return [...services]; },
  start: (o) => { services.add(o.file); o.complete_func({ result: true }); return 0; },
  stop: (o) => { services.delete(o.file); o.complete_func({ result: true }); },
};
const alarm = { REPEAT_MINUTE: 1, set: (o) => { assert.equal(o.url, "app-service/guard"); alarms.add(++alarmNo); }, getAllAlarms: () => [...alarms], cancel: (id) => alarms.delete(id) };
const env = {
  hmUI, service, alarm, px: (n) => n, setPageBrightTime() {}, showToast: () => toast++, push() {},
  LocalStorage: class { setItem(k, v) { disk[k] = v; } getItem(k) { return disk[k]; } },
  queryPermission: () => [allowed ? 2 : 0], requestPermission: ({ callback }) => { allowed = true; callback([2]); },
  getApp: () => ({ _options: { globalData: {} } }), BasePage: (o) => ({ ...o, request: (m) => answer(m) }), Page: (o) => (page = o), AppService: (o) => o.onInit("x"),
};
const run = (...files) => new Function(...Object.keys(env), files.map((f) => strip(read(f))).join("\n"))(...Object.values(env));
const texts = () => [...live].map((w) => w.o.text).filter(Boolean);
const openIndex = () => { live.clear(); run("page/cache.js", "page/common.js", "page/watching.js", "page/index.js"); page.build(); };
const chats = [{ id: "!a", name: "דני", text: "היי", time: "10:00" }, { id: "!b", name: "רון", text: "כן", time: "09:00" }];

answer = async () => ({ ok: true, data: chats });
openIndex(); assert.ok(texts().some((t) => t.startsWith("טוען")));
await flush(); assert.ok(texts().includes("דני")); assert.ok(texts().includes("התראות תמונה: פועל"));
assert.equal(services.size, 1); assert.equal(alarms.size, 1);
const count = live.size;

// Closed by the system: the guard brings it back, and so does opening the app
services.clear(); run("app-service/guard.js"); assert.equal(services.size, 1);
services.clear(); answer = () => new Promise(() => {});
openIndex(); assert.ok(texts().includes("דני"), "known chats at once"); assert.ok(!texts().some((t) => t.startsWith("טוען")));
answer = async () => ({ ok: true, data: [chats[1], chats[0]] });
openIndex(); await flush(); assert.equal(live.size, count, "redraw leaves nothing behind"); assert.equal(services.size, 1); assert.equal(alarms.size, 1);

// Turned off by the person: stays off
[...live].find((w) => w.o.text === "התראות תמונה: פועל").o.click_func();
assert.ok(texts().includes("התראות תמונה: כבוי")); assert.equal(services.size + alarms.size, 0);
openIndex(); await flush(); assert.equal(services.size + alarms.size, 0);

// Offline keeps the known chats; sign-out clears them
answer = async () => { throw new Error("x"); }; openIndex(); await flush(); assert.ok(texts().includes("דני"));
answer = async () => ({ ok: false, login: true }); openIndex(); await flush();
assert.ok(!texts().includes("דני")); assert.ok(texts().some((t) => t.startsWith("צריך להתחבר"))); assert.equal(disk.chats, "null");

// One chat
const msgs = [{ id: "1", text: "שלום", time: "10:00", me: true }, { id: "2", text: "[תמונה]", photo: true, time: "09:00" }];
const openChat = () => { live.clear(); run("page/cache.js", "page/common.js", "page/chat.js"); page.onInit('{"id":"!a","name":"דני"}'); page.build(); };
answer = async () => ({ ok: true, data: msgs }); openChat(); await flush(); const size = live.size; assert.ok(texts().includes("שלום"));
answer = async () => ({ ok: true, data: [...msgs].reverse() }); openChat(); assert.ok(texts().includes("שלום"), "messages at once"); await flush(); assert.equal(live.size, size);
assert.equal(toast, 0);
console.log("ok");
