import hmUI from "@zos/ui";
import { px } from "@zos/utils";
import { setPageBrightTime } from "@zos/display";
import { forgetChats } from "./cache";

export const SCREEN = 480;
export const COLORS = { mine: 0x14543a, theirs: 0x24282d, press: 0x3a4047, dim: 0x9aa3ab, accent: 0x5fd39a, error: 0xffb4a6 };

export function keepBright(ms) {
  try {
    setPageBrightTime({ brightTime: ms });
  } catch (err) {}
}

export function text(options) {
  return hmUI.createWidget(hmUI.widget.TEXT, {
    color: 0xffffff,
    text_size: px(28),
    align_h: hmUI.align.CENTER_H,
    align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.WRAP,
    ...options,
  });
}

export function heightOf(value, size, width) {
  return hmUI.getTextLayout(value, { text_size: size, text_width: width, wrapped: 1 }).height;
}

// Status line in the middle of the screen, with an optional retry button
export function statusView(retry) {
  let widgets = [];
  const clear = () => {
    widgets.forEach((w) => hmUI.deleteWidget(w));
    widgets = [];
  };
  return {
    clear,
    show(message, isError) {
      clear();
      widgets.push(
        text({ x: px(50), y: px(130), w: px(380), h: px(180), text: message, color: isError ? COLORS.error : 0xffffff })
      );
      if (isError && retry) {
        widgets.push(
          hmUI.createWidget(hmUI.widget.BUTTON, {
            x: px(130), y: px(330), w: px(220), h: px(70), radius: px(35),
            normal_color: 0x1f8f4e, press_color: 0x14663a, text_size: px(30), text: "נסה שוב", click_func: retry,
          })
        );
      }
    },
  };
}

const LOGIN = "צריך להתחבר: ב-Zepp, פתח את הגדרות Watch Chats 7";

// Sends a request to the phone and always ends in done(data) or fail(message)
export function ask(page, message, done, fail) {
  page
    .request(message, { timeout: 90000 })
    .then((r) => {
      if (r && r.login) forgetChats();
      if (r && r.ok) done(r.data);
      else fail(r && r.login ? LOGIN : (r && r.error) || "אין תשובה");
    })
    .catch(() => fail("אין תשובה מ-Zepp. ודא שהאפליקציה פתוחה בטלפון"));
}
