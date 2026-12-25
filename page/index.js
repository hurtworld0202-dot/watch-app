// Turns the background check on and off
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import * as service from "@zos/app-service";
import { queryPermission, requestPermission } from "@zos/app";
import { BasePage } from "@zeppos/zml/base-page";

const FILE = "app-service/watcher";
const permissions = ["device:os.bg_service"];

Page(
  BasePage({
    build() {
      const wrap = { align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V, text_style: hmUI.text_style.WRAP };
      this.label = hmUI.createWidget(hmUI.widget.TEXT, {
        x: px(60), y: px(90), w: px(360), h: px(180), color: 0xffffff, text_size: px(30), text: "", ...wrap,
      });
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: px(110), y: px(290), w: px(260), h: px(84), radius: px(42),
        normal_color: 0x1f8f4e, press_color: 0x14663a, text_size: px(32), text: "הפעל / עצור",
        click_func: () => this.toggle(),
      });
      this.say(this.running() ? "הבדיקה פועלת" : "לחץ כדי להתחיל");
    },

    say(text) {
      this.label.setProperty(hmUI.prop.TEXT, text);
    },

    running() {
      try {
        return service.getAllAppServices().some((f) => String(f).indexOf("watcher") >= 0);
      } catch (err) {
        return false; // not allowed yet, so not running
      }
    },

    toggle() {
      if (this.running()) {
        service.stop({ file: FILE, complete_func: (r) => this.say(r.result ? "הבדיקה נעצרה" : "לא הצלחתי לעצור") });
        return;
      }
      if (queryPermission({ permissions })[0] === 2) return this.start();
      requestPermission({
        permissions,
        callback: ([result]) => (result === 2 ? this.start() : this.say("צריך לאשר פעולה ברקע")),
      });
    },

    start() {
      const code = service.start({
        file: FILE,
        param: "",
        complete_func: (r) => this.say(r.result ? "פועל! צא מהאפליקציה וחכה להתראה" : "ההפעלה נכשלה"),
      });
      if (code) this.say("ההפעלה נכשלה (" + code + ")");
    },
  })
);
