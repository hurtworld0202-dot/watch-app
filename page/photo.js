// The sample photo the notification opens
import hmUI from "@zos/ui";
import { px } from "@zos/utils";

Page({
  build() {
    hmUI.createWidget(hmUI.widget.IMG, { x: px(48), y: px(48), w: px(384), h: px(384), auto_scale: true, src: "demo.png" });
  },
});
