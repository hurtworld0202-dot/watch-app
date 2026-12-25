// Chat list
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { push } from "@zos/router";
import { BasePage } from "@zeppos/zml/base-page";
import { setWatching, watching } from "./watching";
import { ask, COLORS, keepBright, statusView, text } from "./common";

const ROW = 104;
const TOP = 184;

Page(
  BasePage({
    build() {
      keepBright(60000);
      this.status = statusView(() => this.load());
      this.load();
    },

    load() {
      this.status.show("טוען צ'אטים...");
      ask(this, { method: "CHATS" }, (chats) => this.draw(chats), (error) => this.status.show(error, true));
    },

    // Turns the photo notifications on and off
    drawSwitch() {
      if (this.toggle) hmUI.deleteWidget(this.toggle);
      const on = watching();
      this.toggle = hmUI.createWidget(hmUI.widget.BUTTON, {
        x: px(60), y: px(92), w: px(360), h: px(76), radius: px(38),
        normal_color: on ? 0x1f8f4e : 0x3a4047, press_color: 0x14663a, text_size: px(28),
        text: on ? "התראות תמונה: פועל" : "התראות תמונה: כבוי",
        click_func: () => setWatching(!on, () => this.drawSwitch()),
      });
    },

    draw(chats) {
      if (!chats.length) return this.status.show("לא נמצאו צ'אטים. ודא שוואטסאפ מחובר דרך Beeper Cloud", true);
      this.status.clear();
      text({ x: px(100), y: px(30), w: px(280), h: px(56), text: "צ'אטים", text_size: px(34) });
      this.drawSwitch();
      chats.forEach((chat, i) => {
        const y = TOP + i * (ROW + 10);
        const open = () => {
          getApp()._options.globalData.open = chat;
          push({ url: "page/chat", params: JSON.stringify({ id: chat.id, name: chat.name }) });
        };
        const right = { align_h: hmUI.align.RIGHT, text_style: hmUI.text_style.ELLIPSIS };
        const parts = [
          hmUI.createWidget(hmUI.widget.FILL_RECT, {
            x: px(36), y: px(y), w: px(408), h: px(ROW), radius: px(26), color: COLORS.theirs,
          }),
          text({ x: px(140), y: px(y + 10), w: px(284), h: px(46), text: chat.name, text_size: px(30), ...right }),
          text({
            x: px(54), y: px(y + 10), w: px(86), h: px(46), text: chat.time, text_size: px(20),
            color: COLORS.dim, align_h: hmUI.align.LEFT,
          }),
          text({
            x: px(56), y: px(y + 54), w: px(368), h: px(38), text: chat.text || " ", text_size: px(24),
            color: COLORS.dim, ...right,
          }),
        ];
        parts.forEach((w) => w.addEventListener(hmUI.event.CLICK_UP, open));
      });
      // Room to scroll the last row away from the round edge
      hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: 0, y: px(TOP + chats.length * (ROW + 10)), w: px(10), h: px(110), color: 0x000000,
      });
    },
  })
);
