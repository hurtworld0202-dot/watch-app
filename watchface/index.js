// "Hacker": time, date, weather, heart rate, steps and battery, with its own always-on display.
// Every picture is drawn by design/draw.py. "n" in a file name is the normal screen, "a" the always-on one.
import ui from "@zos/ui";

const BIG = 72; // width of one large digit, from design/sizes.json
const LEFT = 79;
const COLON = 34;
const ROWS = ["HEART", "STEP", "BATTERY"];
const SEGMENTS = 13;

const list = (n, name, from = 0) => Array.from({ length: n }, (_, i) => "images/" + name + (i + from) + ".png");
const image = (name) => "images/" + name + ".png";
const units = (src) => ({ unit_sc: src, unit_tc: src, unit_en: src });
const inAll = (prefix, value) => ({ [prefix + "_sc_array"]: value, [prefix + "_tc_array"]: value, [prefix + "_en_array"]: value });

function draw(m, level) {
  const add = (kind, options) => ui.createWidget(ui.widget[kind], { ...options, show_level: level });
  const { LEFT: left, CENTER_H: center } = ui.align;

  add("IMG", { x: 0, y: 0, w: 480, h: 480, src: image("bg_" + m) });

  // Weather
  add("IMG_LEVEL", { x: 196, y: 68, image_array: list(29, "w" + m), image_length: 29, type: ui.data_type.WEATHER_CURRENT });
  add("TEXT_IMG", {
    x: 238, y: 73, w: 80, h: 26, type: ui.data_type.WEATHER_CURRENT, font_array: list(10, "d" + m), align_h: left, h_space: 0,
    negative_image: image("d" + m + "m"), invalid_image: image("d" + m + "x"),
    ...units(image("d" + m + "o")),
    imperial_unit_sc: image("d" + m + "o"), imperial_unit_tc: image("d" + m + "o"), imperial_unit_en: image("d" + m + "o"),
  });

  // Date, right to left: day of the week, day, month
  const days = list(7, "k" + m);
  add("IMG_WEEK", { x: 265, y: 102, week_sc: days, week_tc: days, week_en: days });
  add("IMG_DATE", { day_startX: 235, day_startY: 102, day_is_character: true, day_align: left, day_space: 0, day_zero: 0, day_follow: 0, ...inAll("day", list(31, "y" + m)) });
  add("IMG_DATE", { month_startX: 147, month_startY: 102, month_is_character: true, month_align: left, month_space: 0, month_zero: 0, month_follow: 0, ...inAll("month", list(12, "m" + m)) });

  // Time
  const digits = list(10, "t" + m);
  add("IMG_TIME", {
    hour_zero: 1, hour_startX: LEFT, hour_startY: 162, hour_array: digits, hour_space: 0, hour_align: left,
    minute_zero: 1, minute_startX: LEFT + 2 * BIG + COLON, minute_startY: 162, minute_array: digits, minute_space: 0, minute_align: left, minute_follow: 0,
  });
  add("IMG", { x: LEFT + 2 * BIG, y: 162, w: COLON, h: 92, src: image("t" + m + "c") });

  // Heart rate, steps, battery: a number and a bar
  ROWS.forEach((name, i) => {
    const y = 305 + i * 40;
    const type = ui.data_type[name];
    add("TEXT_IMG", {
      x: 92, y: y - 12, w: 92, h: 22, type, font_array: list(10, "s" + m), align_h: center, h_space: 0, invalid_image: image("s" + m + "x"),
      ...(name === "BATTERY" ? units(image("s" + m + "p")) : {}),
    });
    add("IMG_LEVEL", { x: 186, y: y - 6, image_array: list(SEGMENTS, "b" + m + i + "_", 1), image_length: SEGMENTS, type });
  });
}

WatchFace({
  onInit() {},
  build() {
    const levels = ui.show_level;
    draw("n", levels.ONLY_NORMAL);
    draw("a", levels.ONLY_AOD || levels.ONAL_AOD); // older firmware spells it differently
  },
  onDestroy() {},
});
