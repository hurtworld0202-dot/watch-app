// Runs in the background: every other minute asks the phone for new photos and shows a notification.
import * as notification from "@zos/notification";
import { connectStatus } from "@zos/ble";
import { Time } from "@zos/sensor";
import { BasePage } from "@zeppos/zml/base-page";

const EVERY = 2; // minutes
const PATIENCE = 3; // minutes to wait for an answer
const AT_ONCE = 3; // notifications

const time = new Time();

AppService(
  BasePage({
    onInit() {
      this.minute = 0;
      this.asked = 0; // minute of the unanswered request, or 0
      this.shown = [];
      time.onPerMinute(() => this.tick());
    },

    // Services may have no timers, so a lost request is noticed by counting minutes
    tick() {
      this.minute++;
      if (this.asked && this.minute - this.asked < PATIENCE) return;
      if (this.minute % EVERY && !this.asked) return;
      // Asking while the phone is away would leave the connection stuck
      if (!connectStatus()) return;
      const mine = (this.asked = this.minute);
      const done = () => {
        if (this.asked === mine) this.asked = 0;
      };
      try {
        this.request({ method: "NEWS", got: this.shown }).then((r) => {
          done();
          if (r && r.ok) this.tell(r.data || []);
        }, done);
      } catch (err) {
        done();
      }
    },

    tell(list) {
      const fresh = list.filter((p) => this.shown.indexOf(p.id) < 0);
      this.shown = this.shown.concat(fresh.map((p) => p.id)).slice(-20);
      const extra = fresh.length - AT_ONCE;
      fresh.slice(-AT_ONCE).forEach((p, i) => {
        notification.notify({
          title: p.name || "וואטסאפ",
          content: (p.who ? p.who + ": " : "") + "תמונה חדשה" + (i === 0 && extra > 0 ? " (ועוד " + extra + ")" : ""),
          actions: [{ text: "פתח תמונה", file: "page/photo", param: JSON.stringify({ room: p.room, id: p.id }) }],
          vibrate: 0,
        });
      });
    },
  })
);
