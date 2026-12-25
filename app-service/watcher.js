// Runs in the background: asks the phone for new photos, brings each one to the watch,
// and only then shows the notification, so the photo opens at once.
import * as notification from "@zos/notification";
import { connectStatus } from "@zos/ble";
import TransferFile from "@zos/ble/TransferFile";
import { rmSync } from "@zos/fs";
import { Time } from "@zos/sensor";
import { BasePage } from "@zeppos/zml/base-page";

const PATIENCE = 2; // minutes to wait for an answer
const AT_ONCE = 3; // photos brought from one answer
const KEEP = 12; // photos kept on the watch

const time = new Time();
let inbox = null;

AppService(
  BasePage({
    onInit(params) {
      this.from = String(params).indexOf("guard") >= 0 ? "guard" : "app";
      this.minute = 0;
      this.asked = 0; // minute of the unanswered request, or 0
      this.shown = [];
      this.queue = [];
      this.current = null; // the photo on its way: { photo, since, size, path }
      this.files = [];
      time.onPerMinute(() => {
        // One bad minute must not end the service
        try {
          this.tick();
        } catch (err) {
          this.problem = String((err && err.message) || err).slice(0, 60);
        }
      });
    },

    // Services may have no timers, so anything lost is noticed by counting minutes
    tick() {
      this.minute++;
      if (this.current && this.minute - this.current.since >= PATIENCE) this.announce();
      if (this.current || (this.asked && this.minute - this.asked < PATIENCE)) return;
      // Asking while the phone is away would leave the connection stuck
      if (connectStatus()) this.look();
    },

    look() {
      const mine = (this.asked = this.minute);
      const done = () => {
        if (this.asked === mine) this.asked = 0;
      };
      try {
        this.request({ method: "NEWS", got: this.shown, from: this.from, minute: this.minute, problem: this.problem }).then((r) => {
          done();
          if (r && r.ok) this.add(r.data || []);
        }, done);
      } catch (err) {
        done();
      }
    },

    add(list) {
      const fresh = list.filter((p) => this.shown.indexOf(p.id) < 0);
      this.shown = this.shown.concat(fresh.map((p) => p.id)).slice(-20);
      const extra = fresh.length - AT_ONCE;
      const next = fresh.slice(-AT_ONCE);
      if (extra > 0) next[0].extra = extra;
      this.queue = this.queue.concat(next);
      this.fetchNext();
    },

    fetchNext() {
      if (this.current || !this.queue.length) return;
      const item = (this.current = { photo: this.queue.shift(), since: this.minute });
      const isCurrent = () => this.current === item;
      const ready = () => isCurrent() && item.size && item.path && this.announce();
      try {
        if (!inbox) inbox = new TransferFile().inbox;
        // Listening only while a photo is expected leaves other files to the open page
        inbox.on("newfile", () => {
          if (!isCurrent()) return;
          const file = inbox.getNextFile();
          if (!file) return;
          const arrived = () => {
            item.path = file.filePath;
            ready();
          };
          file.on("change", (ev) => {
            const state = ev && ev.data ? ev.data.readyState : file.readyState;
            if (state === "transferred") arrived();
            if ((state === "error" || state === "canceled") && isCurrent()) this.announce();
          });
          if (file.readyState === "transferred") arrived();
        });
        this.request({ method: "PHOTO", room: item.photo.room, id: item.photo.id }).then(
          (r) => {
            if (!isCurrent()) return;
            if (!r || !r.ok) return this.announce();
            item.size = r.data;
            ready();
          },
          () => isCurrent() && this.announce()
        );
      } catch (err) {
        if (isCurrent()) this.announce();
      }
    },

    // Without the file the notification still works; the page then fetches the photo itself
    announce() {
      const { photo, size, path } = this.current;
      this.current = null;
      try {
        inbox.off("newfile");
      } catch (err) {}
      const target = { room: photo.room, id: photo.id };
      if (size && path) {
        Object.assign(target, { path, w: size.width, h: size.height });
        this.files.push(path);
        while (this.files.length > KEEP) {
          try {
            rmSync({ path: this.files.shift().replace(/^data:\/\//, "") });
          } catch (err) {}
        }
      }
      notification.notify({
        title: photo.name || "וואטסאפ",
        content: (photo.who ? photo.who + ": " : "") + "תמונה חדשה" + (photo.extra ? " (ועוד " + photo.extra + ")" : ""),
        actions: [{ text: "פתח תמונה", file: "page/photo", param: JSON.stringify(target) }],
        vibrate: 0,
      });
      this.fetchNext();
    },
  })
);
