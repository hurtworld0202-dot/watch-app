// Runs the service with a fake watch: node scripts/test/service.mjs
import fs from "node:fs";
import assert from "node:assert";
const src = fs.readFileSync(new URL("../../app-service/watcher.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
const flush = () => new Promise((r) => setImmediate(r));
async function run(reply, minutes) {
  let svc, tick, exited = false;
  const notes = [];
  new Function("notification", "service", "Time", "BasePage", "AppService", "setTimeout", src)(
    { notify: (n) => notes.push(n) },
    { exit: () => (exited = true) },
    class { onPerMinute(f) { tick = f; } },
    (o) => ({ ...o, request: reply }),
    (o) => (svc = o),
    () => { throw new Error("no timers"); }
  );
  svc.onInit();
  for (let i = 0; i < minutes && !exited; i++) { tick(); await flush(); }
  return { notes, exited, svc, stopped: () => (svc.onEvent("action=stop"), exited) };
}
let r = await run(async () => ({ online: true }), 11);
assert.equal(r.notes.length, 3);
assert.match(r.notes[2].content, /ענה 3 מתוך 3/);
assert.equal(r.stopped(), true);
r = await run(() => new Promise(() => {}), 7);
assert.equal(r.notes.length, 2);
assert.match(r.notes[1].content, /ענה 0 מתוך 2/);
r = await run(() => { throw new Error("boom"); }, 1);
assert.match(r.notes[0].content, /X boom/);
r = await run(async () => { throw new Error("ble"); }, 1);
assert.match(r.notes[0].content, /E ble/);
r = await run(async () => ({ online: true }), 500);
assert.equal(r.notes.length, 24);
assert.equal(r.exited, true);
console.log("ok");
