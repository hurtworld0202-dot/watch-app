// One photo, full screen
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { BasePage } from "@zeppos/zml/base-page";
import { ask, keepBright, SCREEN, statusView } from "./common";

const DIAGONAL = 540; // corners may slip a little under the round edge

Page(
  BasePage({
    onInit(params) {
      this.target = getApp()._options.globalData.open || {};
      try {
        if (params) this.target = JSON.parse(params);
      } catch (err) {}
      this.size = null;
      this.path = null;
    },

    build() {
      keepBright(300000);
      this.status = statusView(() => this.load());
      // Photos from a notification were usually brought to the watch in advance
      if (this.target.path && this.target.w) {
        this.path = this.target.path;
        this.size = { width: this.target.w, height: this.target.h };
        return this.draw();
      }
      this.load();
    },

    load() {
      this.size = null;
      this.path = null;
      this.status.show("מביא תמונה...");
      ask(
        this,
        { method: "PHOTO", room: this.target.room, id: this.target.id },
        (size) => {
          this.size = size;
          this.draw();
        },
        (error) => this.status.show(error, true)
      );
    },

    onReceivedFile(file) {
      const params = file.params || {};
      if (this.target.id && params.id && params.id !== this.target.id) return;
      const finish = () => {
        this.path = file.filePath;
        this.draw();
      };
      file.on("progress", (ev) => {
        const d = (ev && ev.data) || {};
        if (!this.path && d.fileSize) this.status.show(Math.floor((d.loadedSize * 100) / d.fileSize) + "%");
      });
      file.on("change", (ev) => {
        const state = ev && ev.data ? ev.data.readyState : file.readyState;
        if (state === "transferred") finish();
        if (state === "error" || state === "canceled") this.status.show("ההעברה נקטעה", true);
      });
      if (file.readyState === "transferred") finish();
    },

    // The size and the file arrive separately, in either order
    draw() {
      if (!this.size || !this.path || this.image) return;
      this.status.clear();
      const { width, height } = this.size;
      const scale = Math.min(DIAGONAL / Math.sqrt(width * width + height * height), SCREEN / width, SCREEN / height);
      const w = px(Math.round(width * scale));
      const h = px(Math.round(height * scale));
      this.image = hmUI.createWidget(hmUI.widget.IMG, {
        x: Math.round((px(SCREEN) - w) / 2),
        y: Math.round((px(SCREEN) - h) / 2),
        w, h, auto_scale: true, src: this.path,
      });
    },
  })
);
