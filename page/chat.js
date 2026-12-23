// One chat, newest message first
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { push } from "@zos/router";
import { BasePage } from "@zeppos/zml/base-page";
import { ask, COLORS, heightOf, keepBright, statusView, text } from "./common";

const WIDTH = 392;

Page(
  BasePage({
    onInit(params) {
      this.chat = getApp()._options.globalData.open || {};
      try {
        if (params) this.chat = JSON.parse(params);
      } catch (err) {}
    },

    build() {
      keepBright(120000);
      this.status = statusView(() => this.load());
      this.load();
    },

    load() {
      this.status.show("טוען הודעות...");
      ask(
        this,
        { method: "MESSAGES", room: this.chat.id },
        (items) => this.draw(items),
        (error) => this.status.show(error, true)
      );
    },

    draw(items) {
      if (!items.length) return this.status.show("אין הודעות להצגה", true);
      this.status.clear();
      text({
        x: px(100), y: px(30), w: px(280), h: px(56), text: this.chat.name || "", text_size: px(30),
        text_style: hmUI.text_style.ELLIPSIS,
      });
      let y = px(100);
      items.forEach((m) => {
        const size = px(m.photo ? 30 : 28);
        const inner = px(WIDTH - 40);
        const body = heightOf(m.text, size, inner);
        const head = [m.who, m.time].filter(Boolean).join("  ");
        const h = body + px(m.photo ? 78 : 60);
        const x = px(m.me ? 30 : 58);
        const box = hmUI.createWidget(hmUI.widget.FILL_RECT, {
          x, y, w: px(WIDTH), h, radius: px(24), color: m.me ? COLORS.mine : COLORS.theirs,
        });
        const label = text({
          x: x + px(20), y: y + px(8), w: inner, h: px(30), text: (m.me ? "אני  " : "") + head,
          text_size: px(20), color: COLORS.dim, align_h: hmUI.align.RIGHT, text_style: hmUI.text_style.ELLIPSIS,
        });
        const content = text({
          x: x + px(20), y: y + px(42), w: inner, h: body + px(m.photo ? 22 : 6), text: m.text, text_size: size,
          color: m.photo ? COLORS.accent : m.locked ? COLORS.dim : 0xffffff,
          align_h: hmUI.align.RIGHT, align_v: hmUI.align.TOP,
        });
        if (m.photo) {
          const open = () => {
            getApp()._options.globalData.open = { room: this.chat.id, id: m.id };
            push({ url: "page/photo", params: JSON.stringify({ room: this.chat.id, id: m.id }) });
          };
          [box, label, content].forEach((w) => w.addEventListener(hmUI.event.CLICK_UP, open));
        }
        y += h + px(10);
      });
      hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y, w: px(10), h: px(120), color: 0x000000 });
    },
  })
);
