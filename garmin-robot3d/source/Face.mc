import Toybox.ActivityMonitor;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;
import Toybox.Weather;

class FaceApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }
    function getInitialView() { return [new FaceView()]; }
}

class ClipDelegate extends WatchUi.AnimationDelegate {
    private var _view;
    private var _id;
    function initialize(view, id) { AnimationDelegate.initialize(); _view = view; _id = id; }
    function onAnimationEvent(event, options) {
        if (event == WatchUi.ANIMATION_EVENT_COMPLETE) { _view.ended(_id); }
    }
}

enum { C_IDLE, C_WAVE, C_LAUGH, C_DOZE, C_SLEEP }

// הרובוט הוא סרטונים קצרים שהשעון מנגן בעצמו, והנתונים מצוירים בשכבה שקופה מעליהם
class FaceView extends WatchUi.WatchFace {
    const DEMO = false;
    private var _demo = 0;
    private var _awake = true;
    private var _clip;            // השכבה שמתנגנת
    private var _old;             // הקודמת, נשארת מתחת עד שהחדשה מתחילה
    private var _run = 0;
    private var _hud;
    private var _big;
    private var _mid;
    private var _dayPic;
    private var _dayNo = -1;
    private var _stepPic;
    private var _last = -1;

    function initialize() { WatchFace.initialize(); }

    function onLayout(dc) {
        _big = font(96);
        _mid = font(34);
        _stepPic = WatchUi.loadResource(Rez.Drawables.Steps);
        _hud = new WatchUi.Layer({:locX => 0, :locY => 0, :width => dc.getWidth(), :height => dc.getHeight()});
        addLayer(_hud);
    }
    private function font(size) {
        var f = Graphics.getVectorFont({:face => ["RobotoCondensedBold", "RobotoRegular"], :size => size});
        return f != null ? f : Graphics.FONT_SMALL;
    }

    // ---- סרטונים ----
    private function play(n) {
        if (_old != null) { removeLayer(_old); _old = null; }
        _old = _clip;
        _run++;
        _clip = new WatchUi.AnimationLayer([Rez.Drawables.idle, Rez.Drawables.wave, Rez.Drawables.laugh,
            Rez.Drawables.doze, Rez.Drawables.sleep][n], {:locX => 0, :locY => 0});
        insertLayer(_clip, _old != null ? 1 : 0);
        _clip.play({:delegate => new ClipDelegate(self, _run)});
        _last = n;
    }
    function ended(id) {
        if (id != _run || !_awake) { return; }
        if (DEMO) {
            _demo++;
            if (_demo < 6) { play([C_WAVE, C_IDLE, C_LAUGH, C_DOZE, C_SLEEP, C_IDLE][_demo]); } else { onEnterSleep(); }
            return;
        }
        play(tired() ? C_SLEEP : C_IDLE);
    }
    private function tired() {
        var h = System.getClockTime().hour;
        return h >= 23 || h < 6 || System.getSystemStats().battery <= 15;
    }
    private function greet() {
        if (tired()) { play(C_DOZE); return; }
        var i = ActivityMonitor.getInfo();
        var done = i.steps != null && i.stepGoal != null && i.stepGoal > 0 && i.steps >= i.stepGoal;
        play(done && _last != C_LAUGH ? C_LAUGH : ((Math.rand() & 3) == 0 ? C_LAUGH : C_WAVE));
    }
    function onShow() { if (_awake) { greet(); } }
    function onExitSleep() {
        _awake = true;
        greet();
        WatchUi.requestUpdate();
    }
    function onEnterSleep() {
        _awake = false;
        _run++;
        if (_old != null) { removeLayer(_old); _old = null; }
        if (_clip != null) { _clip.stop(); removeLayer(_clip); _clip = null; }
        WatchUi.requestUpdate();
    }

    // ---- נתונים ----
    function onUpdate(dc) {
        dc.setColor(0, 0);
        dc.clear();
        var g = _hud.getDc();
        if (g == null) { return; }
        g.setAntiAlias(true);
        g.setColor(Graphics.COLOR_TRANSPARENT, Graphics.COLOR_TRANSPARENT);
        g.clear();
        var c = System.getClockTime();
        var time = c.hour.format("%02d") + ":" + c.min.format("%02d");
        if (!_awake) { always(g, c, time); return; }
        text(g, 229, 101, _big, time, 0x10161B);
        text(g, 227, 98, _big, time, 0xFFFFFF);
        date(g);
        battery(g, 78, 188);
        steps(g, 78, 244);
        weather(g, 384, 196);
    }
    private function text(g, x, y, f, s, col) {
        g.setColor(col, Graphics.COLOR_TRANSPARENT);
        g.drawText(x, y, f, s, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
    private function date(g) {
        var d = Time.Gregorian.info(Time.now(), Time.FORMAT_SHORT);
        if (_dayNo != d.day_of_week) {
            _dayNo = d.day_of_week;
            _dayPic = WatchUi.loadResource([Rez.Drawables.Day0, Rez.Drawables.Day1, Rez.Drawables.Day2, Rez.Drawables.Day3,
                Rez.Drawables.Day4, Rez.Drawables.Day5, Rez.Drawables.Day6][_dayNo - 1]);
        }
        var s = d.day + "." + d.month;
        var w = g.getTextWidthInPixels(s, _mid);
        var x = (454 - w - 10 - _dayPic.getWidth()) / 2;
        g.setColor(0xFFFFFF, Graphics.COLOR_TRANSPARENT);
        g.drawText(x, 38, _mid, s, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        g.drawBitmap(x + w + 10, 38 - _dayPic.getHeight() / 2 - 1, _dayPic);
    }
    private function battery(g, x, y) {
        var b = System.getSystemStats().battery;
        var col = b <= 15 ? 0xFF5046 : (b < 40 ? 0xFFC83C : 0x55E0C8);
        g.setColor(0xFFFFFF, Graphics.COLOR_TRANSPARENT);
        g.setPenWidth(2);
        g.drawRoundedRectangle(x - 20, y - 28, 36, 18, 5);
        g.fillRectangle(x + 17, y - 22, 3, 7);
        g.setColor(col, Graphics.COLOR_TRANSPARENT);
        var w = (28 * b / 100).toNumber();
        g.fillRoundedRectangle(x - 16, y - 24, w < 4 ? 4 : w, 10, 2);
        text(g, x, y + 8, _mid, b.toNumber() + "%", 0xFFFFFF);
    }
    private function steps(g, x, y) {
        var n = ActivityMonitor.getInfo().steps;
        if (n == null) { n = 0; }
        var s = n >= 1000 ? (n / 1000) + "," + (n % 1000).format("%03d") : n.toString();
        text(g, x, y + 4, _mid, s, 0xFFFFFF);
        g.drawBitmap(x - _stepPic.getWidth() / 2, y + 18, _stepPic);
    }
    private function weather(g, x, y) {
        var w = Weather.getCurrentConditions();
        var t = w != null ? w.temperature : null;
        icon(g, x, y - 8, w != null ? w.condition : null);
        text(g, x + 3, y + 42, _mid, t != null ? t.format("%d") + "°" : "--", 0xFFFFFF);
    }
    private function isIn(list, c) { return list.indexOf(c) >= 0; }
    private function icon(g, x, y, c) {
        var rain = isIn([Weather.CONDITION_RAIN, Weather.CONDITION_LIGHT_RAIN, Weather.CONDITION_HEAVY_RAIN, Weather.CONDITION_SHOWERS,
            Weather.CONDITION_LIGHT_SHOWERS, Weather.CONDITION_HEAVY_SHOWERS, Weather.CONDITION_SCATTERED_SHOWERS, Weather.CONDITION_DRIZZLE, Weather.CONDITION_CHANCE_OF_SHOWERS], c);
        var storm = isIn([Weather.CONDITION_THUNDERSTORMS, Weather.CONDITION_SCATTERED_THUNDERSTORMS, Weather.CONDITION_CHANCE_OF_THUNDERSTORMS], c);
        var snow = isIn([Weather.CONDITION_SNOW, Weather.CONDITION_LIGHT_SNOW, Weather.CONDITION_HEAVY_SNOW], c);
        var full = isIn([Weather.CONDITION_CLOUDY, Weather.CONDITION_FOG, Weather.CONDITION_HAZE, Weather.CONDITION_MIST], c);
        var part = isIn([Weather.CONDITION_PARTLY_CLOUDY, Weather.CONDITION_MOSTLY_CLOUDY, Weather.CONDITION_PARTLY_CLEAR, Weather.CONDITION_THIN_CLOUDS], c);
        var h = System.getClockTime().hour;
        var night = h < 6 || h >= 18;
        if (!(rain || storm || snow || full)) {
            var sx = part ? x + 9 : x; var sy = part ? y - 9 : y;
            if (night) {
                g.setColor(0xFFE9B0, Graphics.COLOR_TRANSPARENT); g.setPenWidth(7);
                g.drawArc(sx, sy, 13, Graphics.ARC_COUNTER_CLOCKWISE, 70, 290);
            } else {
                g.setColor(0xFFC83C, Graphics.COLOR_TRANSPARENT); g.fillCircle(sx, sy, 11); g.setPenWidth(3);
                for (var i = 0; i < 8; i++) {
                    var a = i * 0.7854;
                    g.drawLine(sx + Math.cos(a) * 16, sy + Math.sin(a) * 16, sx + Math.cos(a) * 21, sy + Math.sin(a) * 21);
                }
            }
            if (!part) { return; }
        }
        g.setColor(0xE8EEF2, Graphics.COLOR_TRANSPARENT);
        g.fillCircle(x - 11, y + 3, 9); g.fillCircle(x + 1, y - 3, 13); g.fillCircle(x + 13, y + 4, 8);
        g.fillRoundedRectangle(x - 20, y + 2, 41, 11, 5);
        if (storm) {
            g.setColor(0xFFC83C, Graphics.COLOR_TRANSPARENT);
            g.fillPolygon([[x + 3, y + 10], [x - 6, y + 21], [x, y + 21], [x - 4, y + 30], [x + 8, y + 18], [x + 2, y + 18]]);
        } else if (rain || snow) {
            g.setColor(rain ? 0x5CB8FF : 0xFFFFFF, Graphics.COLOR_TRANSPARENT); g.setPenWidth(3);
            for (var j = -1; j <= 1; j++) {
                if (rain) { g.drawLine(x + j * 11 + 2, y + 17, x + j * 11 - 2, y + 25); } else { g.fillCircle(x + j * 11, y + 21, 3); }
            }
        }
    }
    // מסך תמידי: שחור, ורק השעה והעיניים. זז מעט כל דקה נגד צריבה
    private function always(g, c, time) {
        g.setColor(0, 0);
        g.clear();
        var dx = (c.min % 5) * 4 - 8;
        var dy = (c.min % 7) * 3 - 9;
        text(g, 227 + dx, 150 + dy, _big, time, 0x9AA5A8);
        var tired = tired();
        for (var x = -46; x <= 46; x += 92) {
            g.setPenWidth(3);
            g.setColor(0x1E7F88, Graphics.COLOR_TRANSPARENT);
            if (tired) { g.drawArc(227 + dx + x, 270 + dy, 24, Graphics.ARC_COUNTER_CLOCKWISE, 200, 340); }
            else {
                g.drawCircle(227 + dx + x, 270 + dy, 26);
                g.setColor(0x55E0E8, Graphics.COLOR_TRANSPARENT);
                g.setPenWidth(5);
                g.drawCircle(227 + dx + x, 270 + dy, 14);
            }
        }
        g.setColor(0x55E0E8, Graphics.COLOR_TRANSPARENT);
        for (var i = -3; i <= 3; i++) { g.fillCircle(227 + dx + i * 13, 326 + dy - i * i * 1.3, 2); }
    }
}
