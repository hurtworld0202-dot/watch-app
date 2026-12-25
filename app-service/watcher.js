// Keeps running after the app is closed. Every few minutes it asks the phone and shows a notification.
import * as notification from "@zos/notification";
import * as service from "@zos/app-service";
import { Time } from "@zos/sensor";
import { BasePage } from "@zeppos/zml/base-page";

const EVERY = 5; // minutes
const LAST = 24; // stops by itself after about two hours

const time = new Time();

AppService(
  BasePage({
    onInit(params) {
      // A stop button from an old notification must not start it again
      if (String(params).indexOf("stop") >= 0) return service.exit();
      this.minute = 0;
      this.sent = 0;
      this.answered = 0;
      this.waiting = false;
      this.timers = 0;
      try {
        setTimeout(() => (this.timers = 1), 1000);
      } catch (err) {}
      time.onPerMinute(() => this.tick());
    },

    onEvent(params) {
      if (String(params).indexOf("stop") >= 0) service.exit();
    },

    // Timers may not exist in a service, so an unanswered request is noticed on the next minute
    tick() {
      if (this.waiting) this.show("הטלפון לא ענה", "N");
      if (this.minute++ % EVERY) return;
      this.waiting = true;
      try {
        this.request({ method: "PING" }).then(
          (r) => {
            if (!this.waiting) return;
            this.answered++;
            this.show(r && r.online ? "הטלפון ענה, יש אינטרנט" : "הטלפון ענה, אין אינטרנט", r && r.online ? "A" : "B");
          },
          (err) => this.waiting && this.show("הטלפון לא ענה", "E " + this.reason(err))
        );
      } catch (err) {
        this.show("הטלפון לא ענה", "X " + this.reason(err));
      }
    },

    reason(err) {
      return String((err && err.message) || err).slice(0, 40);
    },

    show(text, code) {
      this.waiting = false;
      this.sent++;
      notification.notify({
        title: "בדיקה " + this.sent,
        content: text + "\nענה " + this.answered + " מתוך " + this.sent + "\n" + code + " T" + this.timers,
        actions: [
          { text: "פתח תמונה", file: "page/photo" },
          { text: "עצור בדיקה", file: "app-service/watcher", param: "action=stop" },
        ],
        vibrate: 0,
      });
      if (this.sent >= LAST) service.exit();
    },
  })
);
