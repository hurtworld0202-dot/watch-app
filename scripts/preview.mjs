// Runs the face with a fake watch and prints every widget it creates
import fs from "node:fs";
const src = fs.readFileSync(new URL("../watchface/index.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
const made = [];
const named = new Proxy({}, { get: (_, k) => String(k) });
const ui = { createWidget: (kind, o) => made.push({ kind, ...o }), widget: named, data_type: named, align: named, show_level: { ONLY_NORMAL: 1, ONAL_AOD: 2 } };
new Function("ui", "WatchFace", src)(ui, (o) => o.build());
console.log(JSON.stringify(made));
