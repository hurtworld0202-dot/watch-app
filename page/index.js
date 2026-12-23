// Runs on the watch: photo test and phone checks.
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { setPageBrightTime } from "@zos/display";
import { BasePage } from "@zeppos/zml/base-page";

const STEPS = { download: "מוריד תמונה", convert: "ממיר", send: "שולח לשעון" };
const TEXT = { color: 0xffffff, align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V };

// The docs don't say which path the image widget expects, so a tap tries the next one
function pathsFor(file) {
  const name = (file.params && file.params.name) || file.fileName || "";
  return [file.filePath, "data://download/" + name, "download/" + name, name].filter(
    (p, i, all) => p && all.indexOf(p) === i
  );
}

Page(
  BasePage({
    state: { started: 0, loading: false, paths: [], index: 0, info: "" },

    build() {
      try {
        setPageBrightTime({ brightTime: 300000 });
      } catch (e) {}
      const s = this.state;

      s.title = hmUI.createWidget(hmUI.widget.TEXT, {
        ...TEXT, x: px(60), y: px(70), w: px(360), h: px(60), text_size: px(40), text: "בדיקת תמונה",
      });
      s.status = hmUI.createWidget(hmUI.widget.TEXT, {
        ...TEXT, x: px(50), y: px(150), w: px(380), h: px(130), text_size: px(30),
        text_style: hmUI.text_style.WRAP, text: "לחץ על הכפתור",
      });
      s.button = hmUI.createWidget(hmUI.widget.BUTTON, {
        x: px(100), y: px(290), w: px(280), h: px(70), radius: px(35),
        normal_color: 0x1f8f4e, press_color: 0x14663a,
        text_size: px(34), text: "הבא תמונה", click_func: () => this.start("PHOTO"),
      });
      s.button2 = hmUI.createWidget(hmUI.widget.BUTTON, {
        x: px(130), y: px(374), w: px(220), h: px(64), radius: px(32),
        normal_color: 0x2f5fa8, press_color: 0x1f3f70,
        text_size: px(30), text: "בדיקות", click_func: () => this.start("CHECKS"),
      });
    },

    say(text) {
      this.state.status.setProperty(hmUI.prop.TEXT, text);
    },

    start(method) {
      const s = this.state;
      if (s.loading) return;
      s.loading = true;
      s.started = Date.now();
      this.say("מתחבר לטלפון");
      this.request({ method })
        .then((r) => {
          if (r && r.ok === false) this.fail(r.error);
        })
        .catch(() => this.fail("אין תשובה מאפליקציית Zepp"));
    },

    fail(text) {
      this.state.loading = false;
      this.say("שגיאה: " + text);
    },

    onCall(msg) {
      if (!msg) return;
      if (msg.type === "STEP") this.say(STEPS[msg.step] || msg.step);
      if (msg.type === "CHECKS") this.showChecks(msg);
      if (msg.type === "FAIL") this.fail(msg.step + " / " + msg.error);
    },

    showChecks(msg) {
      const s = this.state;
      const text = msg.lines.join("\n") + (msg.done ? "\nDONE" : "\n...");
      if (msg.done) s.loading = false;
      if (s.checks) return s.checks.setProperty(hmUI.prop.TEXT, text);
      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y: 0, w: px(480), h: px(900), color: 0x000000 });
      s.checks = hmUI.createWidget(hmUI.widget.TEXT, {
        ...TEXT, x: px(50), y: px(70), w: px(380), h: px(760), text_size: px(24), align_v: hmUI.align.TOP,
        text_style: hmUI.text_style.WRAP, text,
      });
    },

    onReceivedFile(file) {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.received(file);
      };
      file.on("progress", (ev) => {
        const d = (ev && ev.data) || {};
        if (!done && d.fileSize) this.say(Math.floor((d.loadedSize * 100) / d.fileSize) + "%");
      });
      file.on("change", (ev) => {
        const state = ev && ev.data ? ev.data.readyState : file.readyState;
        if (state === "transferred") finish();
        if (state === "error" || state === "canceled") this.fail(state);
      });
      if (file.readyState === "transferred") finish();
    },

    received(file) {
      const s = this.state;
      s.loading = false;
      s.paths = pathsFor(file);
      s.index = 0;
      const seconds = Math.round((Date.now() - s.started) / 1000);
      s.info = seconds + "s  " + Math.round((file.fileSize || 0) / 1024) + "KB";
      this.show();
    },

    show() {
      const s = this.state;
      [s.img, s.cover, s.caption].forEach((w) => w && hmUI.deleteWidget(w));

      // Black layer over the first screen; it also catches taps when the photo fails to load
      s.cover = hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: 0, y: 0, w: px(480), h: px(480), color: 0x000000,
      });
      s.img = hmUI.createWidget(hmUI.widget.IMG, {
        x: px(14), y: px(90), w: px(451), h: px(300), auto_scale: true, src: s.paths[s.index],
      });
      s.caption = hmUI.createWidget(hmUI.widget.TEXT, {
        ...TEXT, x: px(90), y: px(400), w: px(300), h: px(40), text_size: px(24),
        text: s.info + "  path " + (s.index + 1) + "/" + s.paths.length,
      });
      const next = () => {
        s.index = (s.index + 1) % s.paths.length;
        setTimeout(() => this.show(), 20);
      };
      s.cover.addEventListener(hmUI.event.CLICK_UP, next);
      s.img.addEventListener(hmUI.event.CLICK_UP, next);
    },
  })
);
