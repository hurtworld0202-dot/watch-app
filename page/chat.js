// One chat, newest message first
import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { push } from "@zos/router";
import { BasePage } from "@zeppos/zml/base-page";
import { recallMessages, rememberMessages } from "./cache";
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
      this.parts = [];
      const known = recallMessages(this.chat.id);
      if (known && known.length) this.draw(known);
      this.load();
    },

    load() {
      if (!this.drawn) this.status.show("טוען הודעות...");
      ask(
        this,
        { method: "MESSAGES", room: this.chat.id },
        (items) => {
          rememberMessages(this.chat.id, items);
          this.draw(items);
        },
        (error) => this.drawn || this.status.show(error, true)
      );
    },

    draw(items) {
      if (!items.length) return this.status.show("אין הודעות להצגה", true);
      const now = JSON.stringify(items);
      if (now === this.drawn) return;
      this.status.clear();
      this.parts.forEach((w) => hmUI.deleteWidget(w));
      this.drawn = now;
      const title = text({
        x: px(100), y: px(30), w: px(280), h: px(56), text: this.chat.name || "", text_size: px(30),
        text_style: hmUI.text_style.ELLIPSIS,
      });
      this.parts = [title];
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
        this.parts.push(box, label, content);
        if (m.photo) {
          const open = () => {
            getApp()._options.globalData.open = { room: this.chat.id, id: m.id };
            push({ url: "page/photo", params: JSON.stringify({ room: this.chat.id, id: m.id }) });
          };
          [box, label, content].forEach((w) => w.addEventListener(hmUI.event.CLICK_UP, open));
        }
        y += h + px(10);
      });
      this.parts.push(hmUI.createWidget(hmUI.widget.FILL_RECT, { x: 0, y, w: px(10), h: px(120), color: 0x000000 }));
    },
  })
);
