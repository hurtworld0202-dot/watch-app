// Runs inside the Zepp app on the phone:
// download PNG -> convert to the watch format -> send over Bluetooth.
import { BaseSideService, convertLib } from "@zeppos/zml/base-side";
import { runChecks } from "./checks";

// Small cat photo (240x160, 256 colors), to measure how fast a small image arrives
const PHOTO_URL =
  "https://raw.githubusercontent.com/hurtworld0202-dot/watch-app/main/test-images/cat-240.png";

let busy = false;

function errText(e) {
  if (!e) return "unknown";
  return typeof e === "string" ? e : e.message || JSON.stringify(e);
}

AppSideService(
  BaseSideService({
    onInit() {},
    onRun() {},
    onDestroy() {},

    onRequest(req, res) {
      if (req.method !== "PHOTO" && req.method !== "CHECKS") return res("unknown method");
      if (busy) return res(null, { ok: false, error: "busy" });
      res(null, { ok: true });
      if (req.method === "PHOTO") return this.sendPhoto();
      busy = true;
      const free = () => (busy = false);
      runChecks(this).then(free, free);
    },

    async sendPhoto() {
      busy = true;
      const name = "p" + Date.now() + ".png";
      const path = "data://download/" + name;
      let step = "download";
      try {
        this.call({ type: "STEP", step });
        const saved = await this.getFile(PHOTO_URL, path);

        step = "convert";
        this.call({ type: "STEP", step });
        const out = await convertLib.convert({ filePath: saved, targetFilePath: path });

        step = "send";
        this.call({ type: "STEP", step });
        await this.pushFile((out && out.targetFilePath) || path, { name });
      } catch (e) {
        this.call({ type: "FAIL", step, error: errText(e) });
      }
      busy = false;
    },

    getFile(url, filePath) {
      return new Promise((resolve, reject) => {
        const task = this.download(url, { timeout: 60000, filePath });
        if (!task) return reject(new Error("no download task"));
        task.onSuccess = (ev) => {
          const r = ev || {};
          if (r.statusCode && r.statusCode !== 200) return reject(new Error("HTTP " + r.statusCode));
          resolve(r.filePath || r.tempFilePath || filePath);
        };
        task.onFail = (ev) => reject(new Error("code " + ((ev && ev.code) || "?")));
      });
    },

    pushFile(filePath, params) {
      return new Promise((resolve, reject) => {
        const task = this.sendFile(filePath, params);
        if (!task) return reject(new Error("no transfer task"));
        const timer = setTimeout(() => reject(new Error("timeout")), 5 * 60 * 1000);
        task.on("change", (ev) => {
          const state = ev && ev.data ? ev.data.readyState : task.readyState;
          if (state === "transferred") {
            clearTimeout(timer);
            resolve();
          } else if (state === "error" || state === "canceled") {
            clearTimeout(timer);
            reject(new Error(state));
          }
        });
      });
    },
  })
);
