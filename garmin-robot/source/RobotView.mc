import Toybox.Activity;
import Toybox.ActivityMonitor;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.Weather;
import Toybox.WatchUi;

// מצבים
enum { M_DAY, M_WORK, M_SLEEP, M_GOAL, M_RUN, M_LOW, M_CHARGE }
// סצנות
enum { A_NONE, A_WAVE, A_DROP, A_RUNIN, A_POP, A_FLIP, A_DANCE, A_BIKE, A_LAUGH, A_COFFEE, A_GUITAR, A_JET, A_LIFT, A_LOVE }

class RobotView extends WatchUi.WatchFace {
    const PI = 3.14159;
    const FRAME = 50;             // אלפיות שנייה בין תמונות, רק כשהמסך ער
    const GROUND = 366.0;
    const DARK = 0x13262B;
    const METAL = 0x59666C;
    const BODY = [0xFF7A33, 0xFFC928, 0xF0453F, 0x3D8BFF, 0x43C46B, 0xFF7FB0, 0xEEF2F3];
    const SHADE = [0xC9521A, 0xC78F00, 0xA81F24, 0x1F59B8, 0x1F8444, 0xC9487C, 0xA9B5BA];
    const EYES = [0x7FF5E0, 0xC6FF5E, 0xFFCF4D, 0x8FD0FF, 0xFF9FC4, 0xFFFFFF];
    const DUR = [0.9, 2.6, 1.8, 2.4, 1.4, 1.6, 5.0, 7.0, 2.2, 5.2, 5.0, 5.0, 5.0, 3.0];
    const DEMO = false;           // הבנייה מדליקה את זה כדי לצלם את כל הסצנות
    private var _demo = 0;
    private var _ms = 0;
    private var _frames = 0;
    // תמונות מוכנות מראש, כדי שבכל תמונה יצוירו רק החלקים שזזים
    private var _clockAt = 0;
    private var _sky;
    private var _skyKey = "";
    private var _back;
    private var _backKey = "";
    private var _bodyPic;
    private var _bodyKey = "";
    private var _headPic;
    private var _headKey = "";
    private var _catPic;
    private var _eyePic;
    private var _footPic;
    private var _bikePic;
    private var _cloudPic;
    private var _cloudKey = 0;
    private var _dayPic;
    private var _dayNo = -1;
    private var _stepPic;
    private var _pet = 0;
    private var _hx = 0.0;
    private var _hy = 0.0;
    private var _lx = 0.0;
    private var _ly = 0.0;

    private var _dc;
    private var _k = 1.0;         // יחס גודל מסך (454 = 1)
    private var _font;
    private var _timer;
    private var _awake = true;
    private var _t = 0.0;
    private var _act = A_WAVE;
    private var _at = 0.0;
    private var _last = A_WAVE;
    private var _scroll = 0.0;
    private var _sEye = 0;
    private var _color = 0;
    private var _shade = 0;
    private var _scene = 0;
    private var _hat = 0;
    private var _running = false;
    private var _ws = 8;
    private var _we = 16;
    // נתונים
    private var _batt = 100.0;
    private var _steps = 0;
    private var _goal = 10000;
    private var _hr = 0;
    private var _wet = 0;         // 0 יבש, 1 גשם, 2 שלג
    private var _dataAt = -99.0;
    // מערכת צירים נוכחית
    private var _ox = 0.0;
    private var _oy = 0.0;
    private var _a = 0.0;
    private var _c = 1.0;
    private var _s = 0.0;
    private var _z = 1.0;

    function initialize() { WatchFace.initialize(); loadSettings(); }

    private function num(key, max, def) {
        var v = null;
        try { v = Application.Properties.getValue(key); } catch (e) { v = null; }
        if (v == null || !(v instanceof Lang.Number) || v < 0 || v > max) { return def; }
        return v;
    }
    function loadSettings() {
        var i = num("Color", BODY.size() - 1, 0);
        _color = BODY[i];
        _shade = SHADE[i];
        _sEye = EYES[num("Eyes", EYES.size() - 1, 0)];
        _scene = num("Scene", 2, 0);
        _hat = num("Hat", 4, 0);
        _pet = num("Pet", 1, 0);
        _ws = num("WorkStart", 23, 8);
        _we = num("WorkEnd", 23, 16);
        _skyKey = ""; _backKey = ""; _bodyKey = ""; _headKey = "";
        _eyePic = null; _footPic = null;
    }

    function onLayout(dc) {
        _k = dc.getWidth() / 454.0;
        if (Graphics has :getVectorFont) {
            _font = Graphics.getVectorFont({:face => ["RobotoCondensedBold", "RobotoRegular"], :size => (92 * _k).toNumber()});
        }
        _stepPic = WatchUi.loadResource(Rez.Drawables.Steps);
        if (_font == null) { _font = Graphics.FONT_NUMBER_MILD; }
    }

    // ---- ער / ישן ----
    private function start() {
        if (_timer == null) {
            _timer = new Timer.Timer();
            _clockAt = System.getTimer();
            _timer.start(method(:tick), FRAME, true);
        }
    }
    private function stop() {
        if (_timer != null) { _timer.stop(); _timer = null; }
    }
    function onShow() { if (_awake) { start(); } }
    function onHide() { stop(); }
    function onExitSleep() {
        _awake = true;
        _clockAt = System.getTimer();
        var pickOne = [A_WAVE, A_DROP, A_RUNIN, A_POP, A_FLIP, A_BIKE, A_DANCE, A_COFFEE, A_GUITAR, A_JET, A_LIFT];
        var n = pickOne[rnd(pickOne.size())];
        if (n == _last) { n = pickOne[rnd(pickOne.size())]; }
        play(n);
        _dataAt = -99.0;
        start();
        WatchUi.requestUpdate();
    }
    function onEnterSleep() {
        _awake = false;
        stop();
        WatchUi.requestUpdate();
    }
    // לחיצה ארוכה: לבבות
    function pet() {
        play(A_LOVE);
        WatchUi.requestUpdate();
    }
    function tick() as Void {
        // לפי זמן אמיתי: גם אם תמונה מתעכבת, הקצב נשאר נכון
        var now = System.getTimer();
        var dt = (now - _clockAt) / 1000.0;
        _clockAt = now;
        if (dt < 0) { dt = 0.0; }
        if (dt > 0.3) { dt = 0.3; }
        _t += dt;
        _at += dt;
        if (_act == A_BIKE) { _scroll += 300 * dt; } else if (_running) { _scroll += 130 * dt; }
        if (DEMO) {
            if (_at >= 2.6) {
                _demo++;
                play(_demo < 14 ? _demo : A_NONE);
                if (_demo == 20) { _awake = false; }
            }
            WatchUi.requestUpdate();
            return;
        }
        if (_at >= DUR[_act]) {
            if (_act == A_NONE) { play([A_WAVE, A_LAUGH, A_FLIP, A_DANCE, A_COFFEE, A_GUITAR][rnd(6)]); }
            else { play(A_NONE); }
        }
        WatchUi.requestUpdate();
    }
    private function play(n) {
        _act = n;
        _at = 0.0;
        if (n != A_NONE) { _last = n; }
    }
    private function rnd(n) { return (Math.rand() & 0x7FFFFFFF) % n; }

    // ---- נתונים מהשעון ----
    private function readData() {
        if (_awake && _t - _dataAt < 5.0) { return; }
        _dataAt = _t;
        _batt = System.getSystemStats().battery;
        var info = ActivityMonitor.getInfo();
        if (info.steps != null) { _steps = info.steps; }
        if (info.stepGoal != null && info.stepGoal > 0) { _goal = info.stepGoal; }
        _hr = 0;
        var ai = Activity.getActivityInfo();
        if (ai != null && ai.currentHeartRate != null) { _hr = ai.currentHeartRate; }
        _wet = 0;
        var w = Weather.getCurrentConditions();
        if (w != null && w.condition != null) {
            var c = w.condition;
            if (c == Weather.CONDITION_RAIN || c == Weather.CONDITION_LIGHT_RAIN || c == Weather.CONDITION_HEAVY_RAIN
                || c == Weather.CONDITION_SHOWERS || c == Weather.CONDITION_THUNDERSTORMS) { _wet = 1; }
            else if (c == Weather.CONDITION_SNOW || c == Weather.CONDITION_LIGHT_SNOW || c == Weather.CONDITION_HEAVY_SNOW) { _wet = 2; }
        }
    }
    private function mode(h) {
        if (DEMO) { return _demo < 14 ? M_DAY : [M_WORK, M_SLEEP, M_GOAL, M_RUN, M_LOW, M_CHARGE, M_DAY][(_demo - 14) % 7]; }
        if (System.getSystemStats().charging) { return M_CHARGE; }
        if (_batt <= 15) { return M_LOW; }
        if (h >= 23 || h < 6) { return M_SLEEP; }
        if (_hr >= 130) { return M_RUN; }
        if (_steps >= _goal) { return M_GOAL; }
        if (h >= _ws && h < _we) { return M_WORK; }
        return M_DAY;
    }

    // ---- כלי ציור עם סיבוב ----
    private function color(c) { _dc.setColor(c, Graphics.COLOR_TRANSPARENT); }
    private function axes(x, y, a, z) {
        _ox = x; _oy = y; _a = a; _z = z;
        _c = Math.cos(a); _s = Math.sin(a);
    }
    private function p(x, y) {
        return [((_ox + (x * _c - y * _s) * _z) * _k).toNumber(), ((_oy + (x * _s + y * _c) * _z) * _k).toNumber()];
    }
    private function circle(x, y, r, c) {
        var q = p(x, y);
        color(c);
        _dc.fillCircle(q[0], q[1], max1(r * _z * _k));
    }
    private function max1(v) { return v < 1 ? 1 : v.toNumber(); }
    private function line(x1, y1, x2, y2, w, c) {
        var a = p(x1, y1);
        var b = p(x2, y2);
        var pw = max1(w * _z * _k);
        color(c);
        _dc.setPenWidth(pw);
        _dc.drawLine(a[0], a[1], b[0], b[1]);
        if (pw > 4) { _dc.fillCircle(a[0], a[1], pw / 2); _dc.fillCircle(b[0], b[1], pw / 2); }
    }
    private function poly(pts, c) {
        var out = [];
        for (var i = 0; i < pts.size(); i++) { out.add(p(pts[i][0], pts[i][1])); }
        color(c);
        _dc.fillPolygon(out);
    }
    private function box(x, y, w, h, r, c) {
        if (_a > -0.001 && _a < 0.001) {
            var q = p(x, y);
            color(c);
            _dc.fillRoundedRectangle(q[0], q[1], max1(w * _z * _k), max1(h * _z * _k), max1(r * _z * _k));
            return;
        }
        poly([[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]], c);
        if (r >= 9) {
            var q2 = r > 9 ? r - 1.0 : r - 0.5;
            circle(x + r, y + r, q2, c); circle(x + w - r, y + r, q2, c);
            circle(x + r, y + h - r, q2, c); circle(x + w - r, y + h - r, q2, c);
        }
    }

    // ---- מסך ----
    function onUpdate(dc) {
        _dc = dc;
        readData();
        dc.setAntiAlias(true);
        var clock = System.getClockTime();
        if (!_awake) { drawAlwaysOn(clock); return; }
        var h = clock.hour + clock.min / 60.0;
        var m = mode(clock.hour);
        if (_act == A_BIKE && (m == M_LOW || m == M_SLEEP || m == M_CHARGE)) { play(A_WAVE); }
        _running = m == M_RUN;
        var began = System.getTimer();
        axes(0, 0, 0.0, 1.0);
        drawBack(clock, h);
        axes(0, 0, 0.0, 1.0);
        drawMoving(h);
        if (_pet == 0 && _act != A_BIKE) { drawCat(m); }
        drawRobot(m);
        axes(0, 0, 0.0, 1.0);
        if (_scene == 0) { drawWet(); }
        if (DEMO) {
            _ms += System.getTimer() - began;
            _frames++;
            if (_frames == 100) { System.println("ms per 100 frames " + _ms); _ms = 0; _frames = 0; }
        }
    }

    // ---- תמונות מוכנות ----
    private function buffer(w, h, alpha) {
        var o = {:width => max1(w * _k), :height => max1(h * _k)};
        if (alpha) { o.put(:alphaBlending, Graphics.ALPHA_BLENDING_FULL); }
        return Graphics.createBufferedBitmap(o).get();
    }
    private function clearPic(dc) {
        dc.setColor(Graphics.COLOR_TRANSPARENT, Graphics.COLOR_TRANSPARENT);
        dc.clear();
        dc.setAntiAlias(true);
    }
    // שמיים וגבעות פעם ברבע שעה, שעון ונתונים פעם בדקה
    private function drawBack(clock, h) {
        var screen = _dc;
        var sk = clock.hour + ":" + clock.min / 15 + ":" + _wet;
        if (_sky == null) { _sky = buffer(454, 454, false); _back = buffer(454, 454, false); }
        if (!sk.equals(_skyKey)) {
            _skyKey = sk;
            _backKey = "";
            _dc = _sky.getDc();
            _dc.setAntiAlias(true);
            drawWorld(h);
        }
        var bk = clock.min + ":" + _steps + ":" + _batt.toNumber();
        if (!bk.equals(_backKey)) {
            _backKey = bk;
            _dc = _back.getDc();
            _dc.setAntiAlias(true);
            _dc.drawBitmap(0, 0, _sky);
            drawText(clock);
            drawRings();
        }
        _dc = screen;
        _dc.drawBitmap(0, 0, _back);
    }
    // פותח תמונה לציור ומחזיר את המצב הקודם, כדי לחזור אליו ב-close
    private function open(pic, x, y) {
        var keep = [_dc, _ox, _oy, _a, _z];
        _dc = pic.getDc();
        clearPic(_dc);
        axes(x, y, 0.0, 1.0);
        return keep;
    }
    private function close(keep) {
        _dc = keep[0];
        axes(keep[1], keep[2], keep[3], keep[4]);
    }
    // קו בלי קצוות עגולים, זול יותר
    private function stick(x1, y1, x2, y2, w, c) {
        var a = p(x1, y1);
        var b = p(x2, y2);
        color(c);
        _dc.setPenWidth(max1(w * _z * _k));
        _dc.drawLine(a[0], a[1], b[0], b[1]);
    }
    // מצייר תמונה מוכנה בתוך מערכת הצירים הנוכחית. x,y הם הפינה שלה
    private function stamp(pic, x, y) {
        if (_a > -0.001 && _a < 0.001 && _z == 1.0) {
            var q = p(x, y);
            _dc.drawBitmap(q[0], q[1], pic);
            return;
        }
        var m = new Graphics.AffineTransform();
        m.translate(_ox * _k, _oy * _k);
        m.rotate(_a);
        m.scale(_z, _z);
        m.translate(x * _k, y * _k);
        _dc.drawBitmap2(0, 0, pic, {:transform => m, :filterMode => Graphics.FILTER_MODE_BILINEAR});
    }

    private function timeText(clock) { return clock.hour.format("%02d") + ":" + clock.min.format("%02d"); }
    private function text(x, y, f, s, c) {
        color(c);
        _dc.drawText((x * _k).toNumber(), (y * _k).toNumber(), f, s, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
    private function drawText(clock) {
        var s = timeText(clock);
        text(229, 102, _font, s, 0x20303A);
        text(227, 100, _font, s, 0xFFFFFF);
        var d = Time.Gregorian.info(Time.now(), Time.FORMAT_SHORT);
        if (_dayNo != d.day_of_week) {
            _dayNo = d.day_of_week;
            _dayPic = WatchUi.loadResource([Rez.Drawables.Day0, Rez.Drawables.Day1, Rez.Drawables.Day2, Rez.Drawables.Day3,
                Rez.Drawables.Day4, Rez.Drawables.Day5, Rez.Drawables.Day6][_dayNo - 1]);
        }
        label(44, d.day + "." + d.month, _dayPic, false);
        label(410, _steps.toString(), _stepPic, true);
    }
    // מילה בעברית (תמונה) ולידה מספר, ממורכזים יחד
    private function label(y, num, pic, numRight) {
        var f = Graphics.FONT_XTINY;
        var nw = _dc.getTextWidthInPixels(num, f);
        var gap = (9 * _k).toNumber();
        var x = (_dc.getWidth() - nw - gap - pic.getWidth()) / 2;
        var yy = (y * _k).toNumber();
        color(0xFFFFFF);
        _dc.drawText(numRight ? x + pic.getWidth() + gap : x, yy, f, num, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        _dc.drawBitmap(numRight ? x : x + nw + gap, yy - pic.getHeight() / 2 - 1, pic);
    }
    private function drawRings() {
        var c = (227 * _k).toNumber();
        var r = (217 * _k).toNumber();
        _dc.setPenWidth(max1(9 * _k));
        color(0x26343A);
        _dc.drawArc(c, c, r, Graphics.ARC_CLOCKWISE, 217, 143);
        _dc.drawArc(c, c, r, Graphics.ARC_COUNTER_CLOCKWISE, 323, 37);
        var b = (74 * _batt / 100).toNumber();
        if (b > 1) { color(_batt <= 15 ? 0xFF4040 : 0x4FE0B0); _dc.drawArc(c, c, r, Graphics.ARC_CLOCKWISE, 217, 217 - b); }
        var f = _steps.toFloat() / _goal;
        if (f > 1) { f = 1.0; }
        var g = (74 * f).toNumber();
        if (g > 1) { color(_color); _dc.drawArc(c, c, r, Graphics.ARC_COUNTER_CLOCKWISE, 323, (323 + g) % 360); }
    }
    // מסך תמידי: רוב הפיקסלים כבויים, והציור זז מעט כל דקה נגד צריבה
    private function drawAlwaysOn(clock) {
        _dc.setColor(0, 0);
        _dc.clear();
        var dx = (clock.min % 5) * 4 - 8;
        var dy = (clock.min % 7) * 3 - 9;
        axes(dx, dy, 0.0, 1.0);
        text(227 + dx, 165 + dy, _font, timeText(clock), 0x9AA5A5);
        color(_color);
        _dc.setPenWidth(2);
        var q = p(172, 250);
        _dc.drawRoundedRectangle(q[0], q[1], (110 * _k).toNumber(), (78 * _k).toNumber(), (26 * _k).toNumber());
        line(227, 250, 227, 236, 2, _color);
        var sl = clock.hour >= 23 || clock.hour < 6 || _batt <= 15;
        for (var x = 207; x <= 247; x += 40) {
            if (sl) { line(x - 9, 290, x + 9, 290, 3, _sEye); } else { box(x - 5, 279, 10, 18, 5, _sEye); }
        }
    }

    // ---- עולם ----
    private function wrap(v, n) {
        var r = v - n * Math.floor(v / n);
        return r;
    }
    private function hill(y, a, k, c) {
        var pts = [[0, 454]];
        for (var x = 0; x <= 460; x += 23) { pts.add([x, y + Math.sin(x / 70.0 + k) * a]); }
        pts.add([460, 454]);
        poly(pts, c);
    }
    private function mix(a, b, f) {
        var r = ((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * f).toNumber();
        var g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * f).toNumber();
        var u = (a & 255) + (((b & 255) - (a & 255)) * f).toNumber();
        return (r << 16) | (g << 8) | u;
    }
    private function stars(n) {
        for (var i = 0; i < n; i++) {
            circle((i * 97) % 454, (i * 61) % 280, 1 + i % 2, Math.sin(_t * 1.5 + i * 2) > -0.3 ? 0xFFFFFF : 0x7F8AA8);
        }
    }
    private function drawWorld(h) {
        var night = h < 5.5 || h >= 19;
        var dusk = !night && (h < 7.5 || h >= 16.5);
        var top; var bot;
        if (_scene == 1) { top = night ? 0x2B3440 : 0x6F8792; bot = night ? 0x1D242D : 0xB4C3C8; }
        else if (_scene == 2) { top = 0x070818; bot = 0x12142E; }
        else if (night) { top = 0x0A1230; bot = 0x26356B; }
        else if (dusk) { top = 0x5A3A78; bot = 0xFF9D6B; }
        else if (_wet > 0) { top = 0x6E8794; bot = 0xC2D0D4; }
        else { top = 0x2F9FD8; bot = 0xBFE9F2; }
        for (var i = 0; i < 36; i++) { box(0, i * 10, 454, 11, 0, mix(top, bot, i / 35.0)); }
        if (_scene == 1) {
            box(0, 352, 454, 102, 0, night ? 0x3A332C : 0x8A7A66);
            box(16, 170, 104, 128, 8, 0xE9EEF0);
            for (var r = 0; r < 3; r++) {
                for (var j = 0; j < 4; j++) {
                    var off = ((_t / 5).toNumber() + j + r * 2) % 6 == 0;
                    box(26 + j * 22, 182 + r * 38, 16, 27, 2, 0x2A3135);
                    box(30 + j * 22, 186 + r * 38 + (off ? 10 : 0), 8, 9, 1, off ? 0xFF4040 : 0x4FE0B0);
                }
            }
            return;
        }
        if (_scene == 2) {
            stars(40);
            circle(80, 205, 36, 0xD98A52);
            line(22, 220, 138, 190, 5, 0xF2D6A0);
            circle(385, 190, 24, 0x3D8BFF);
            hill(348, 7, 1, 0x8A8FA0);
            hill(364, 4, 2, 0x6D7284);
            return;
        }
        if (night) {
            if (_wet == 0) { stars(26); circle(365, 180, 22, 0xF4EFCF); circle(355, 173, 19, 0x182350); }
        } else if (_wet == 0) {
            var f = (h - 5.5) / 13.5;
            circle(50 + f * 354, 250 - 85 * Math.sin(f * PI), 25, dusk ? 0xFFD08A : 0xFFF3B0);
        }
        var g = night ? [0x1F2D55, 0x1B2A4D, 0x111C36] : (dusk ? [0x8A5474, 0x7A4664, 0x4D2F4C] : [0x86B58C, 0x58A56B, 0x2F7A4D]);
        hill(285, 22, 0, g[0]);
        hill(322, 13, 1, g[1]);
        for (var i = 0; i < 4; i++) {
            var tx = i * 128 + 24;
            poly([[tx - 13, 354], [tx + 13, 354], [tx, 290 - (i % 3) * 12]], night ? 0x0F2030 : (dusk ? 0x3A2540 : 0x256B43));
        }
        hill(354, 6, 3, g[2]);
    }
    // רק מה שזז: עננים, עצים וקווי דרך
    private function drawMoving(h) {
        if (_scene != 0) { return; }
        var night = h < 5.5 || h >= 19;
        var dusk = !night && (h < 7.5 || h >= 16.5);
        var cc = night ? 0x33437A : (_wet > 0 ? 0x8FA1AA : 0xF4FAFB);
        if (_cloudPic == null || _cloudKey != cc) {
            _cloudKey = cc;
            if (_cloudPic == null) { _cloudPic = buffer(90, 50, true); }
            var keep = open(_cloudPic, 42, 24);
            box(-40, 0, 86, 22, 11, cc);
            circle(-12, 0, 16, cc);
            circle(14, -2, 20, cc);
            close(keep);
        }
        for (var c = 0; c < 2; c++) {
            stamp(_cloudPic, wrap(c * 310 + 40 + _t * 7 - _scroll * 0.2, 620) - 122, 156 + c * 35);
        }
        if (_act == A_BIKE || _running) {
            for (var j = 0; j < 5; j++) {
                var dx = wrap(j * 110 - _scroll, 550) - 50;
                stick(dx, 390, dx + 34, 390, 3, night ? 0x2C4170 : (dusk ? 0x7A5476 : 0x5BAF72));
            }
        }
    }
    private function drawWet() {
        if (_wet == 0) { return; }
        for (var i = 0; i < 14; i++) {
            if (_wet == 1) {
                var y = wrap(i * 71 + _t * 480, 480) - 14;
                var x = wrap(i * 53 - _t * 90, 490) - 18;
                line(x, y, x - 3, y + 14, 2, 0xCFE8FF);
            } else { circle(wrap(i * 61 + Math.sin(_t + i) * 18, 470), wrap(i * 83 + _t * 40, 470), 3, 0xFFFFFF); }
        }
    }

    // ---- הרובוט ----
    private function sin(v) { return Math.sin(v); }
    private function pos(v) { return v > 0 ? v : 0.0; }
    private function abs(v) { return v < 0 ? -v : v; }

    private function drawRobot(m) {
        // תנוחת בסיס: זוויות זרועות במעלות, 0 למטה ו-180 למעלה
        var a = 40.0; var b = -10.0; var c = 40.0; var d = -10.0;
        var x = 0.0; var y = sin(_t * 2.4) * 2; var rot = 0.0; var hr = 0.0; var hip = 0.0;
        var fl = 0.0; var fr = 0.0; var ul = 0.0; var ur = 0.0;
        var eye = 0;    // 0 פתוחות, 1 עצומות, 2 שמחות, 3 חצי, 4 פעורות
        var mouth = 0;  // 0 חיוך, 1 חיוך גדול, 2 או, 3 עצוב
        var look = sin(_t * 0.8) * 6;
        var tool = false;
        var prop = 0;   // 1 קפה, 2 גיטרה, 3 סילון, 4 משקולת, 5 לבבות
        if (_t - Math.floor(_t / 3.7) * 3.7 < 0.15) { eye = 1; }

        if (m == M_LOW) { a = 14.0; c = 14.0; hr = 0.12; hip = 6.0; eye = 3; mouth = 3; }
        else if (m == M_SLEEP) { hip = 30.0; fl = -32.0; fr = 32.0; a = 20.0; c = 20.0; hr = 0.16 + sin(_t * 1.2) * 0.03; eye = 1; mouth = 2; look = 0; }
        else if (m == M_GOAL) { a = 140 + sin(_t * 9) * 12; c = a; b = 172.0; d = 172.0; y = -abs(sin(_t * 5)) * 17; eye = 2; mouth = 1; }
        else if (m == M_RUN) {
            var u = _t * 9;
            fl = sin(u) * 20; fr = -fl; ul = pos(Math.cos(u)) * 20; ur = pos(-Math.cos(u)) * 20;
            a = 55 + sin(u) * 22; c = 55 - sin(u) * 22; b = 130.0; d = 130.0; y = -abs(sin(u)) * 9; mouth = 2; look = 8;
        }
        else if (m == M_WORK) { c = 62.0; d = 165 + sin(_t * 5) * 8; tool = true; }
        else if (m == M_CHARGE) { eye = 2; mouth = 1; }

        var sleepy = m == M_SLEEP || m == M_LOW;
        var q = _at;
        var bike = false;
        var z = 1.0;
        if (!sleepy) {
            if (_act == A_WAVE) { c = 130.0; d = 170 + sin(q * 12) * 28; hr = 0.08; mouth = 1; tool = false; }
            else if (_act == A_DROP) {
                if (q < 0.6) { y = -330 * (1 - (q / 0.6) * (q / 0.6)); a = 140.0; c = 140.0; b = 160.0; d = 160.0; eye = 4; mouth = 2; tool = false; }
                else { y = -abs(sin((q - 0.6) * 7)) * 26 * pos(1 - (q - 0.6)); mouth = 1; eye = 2; }
            }
            else if (_act == A_RUNIN) {
                var f = q < 1.3 ? q / 1.3 : 1.0;
                x = -320 * (1 - f);
                if (f < 1) { fl = sin(q * 14) * 18; fr = -fl; ul = pos(Math.cos(q * 14)) * 14; ur = pos(-Math.cos(q * 14)) * 14; rot = 0.08; look = 9; }
                else { c = 130.0; d = 170 + sin(q * 12) * 28; mouth = 1; tool = false; }
            }
            else if (_act == A_POP) { y = q < 0.5 ? 240 * (1 - q / 0.5) - 14 : -14 * pos(1 - (q - 0.5) * 3); a = 95.0; c = 95.0; b = 110.0; d = 110.0; mouth = 1; tool = false; }
            else if (_act == A_FLIP) {
                var f2 = (q - 0.3) / 0.9;
                if (f2 < 0) { hip = 16.0; }
                else if (f2 < 1) { y = -sin(f2 * PI) * 95; rot = f2 * PI * 2; a = 80.0; c = 80.0; ul = 18.0; ur = 18.0; }
                else { a = 140.0; c = 140.0; b = 172.0; d = 172.0; eye = 2; }
                mouth = 1; tool = false;
            }
            else if (_act == A_DANCE) {
                var u2 = q * 6.5;
                rot = sin(u2) * 0.1; y = -abs(sin(u2)) * 14; hr = sin(u2 + 0.6) * 0.18;
                a = 90 + sin(u2) * 50; c = 90 - sin(u2) * 50; b = 90 + sin(u2 * 2) * 70; d = 90 - sin(u2 * 2) * 70;
                eye = 2; mouth = 1; tool = false;
            }
            else if (_act == A_LAUGH) { y = -abs(sin(q * 13)) * 5; a = 52.0; c = 52.0; b = -50.0; d = -50.0; eye = 2; mouth = 1; tool = false; }
            else if (_act == A_COFFEE) {
                var sip = (q > 1.3 && q < 2.8) || q > 3.9;
                c = sip ? 58.0 : 46.0; d = sip ? 212.0 : 140.0; eye = sip ? 1 : eye; mouth = sip ? 2 : 0; prop = 1; tool = false;
            }
            else if (_act == A_GUITAR) {
                a = 62.0; b = 100 + sin(q * 2) * 8; c = 30.0; d = -62 + sin(q * 14) * 13;
                hr = sin(q * 7) * 0.12; y = -abs(sin(q * 7)) * 5; eye = 2; mouth = 1; prop = 2; tool = false;
            }
            else if (_act == A_JET) {
                var g = q < 1 ? q : (q > 4 ? 5 - q : 1.0);
                y = -58 * pos(g) - sin(q * 3) * 6 * pos(g); x = sin(q * 1.3) * 50; rot = sin(q * 1.7) * 0.12;
                a = 74.0; c = 74.0; b = 40.0; d = 40.0; mouth = 1; prop = 3; tool = false;
            }
            else if (_act == A_LIFT) {
                var l = (sin(q * 2.6) + 1) / 2;
                a = 70 + l * 85; c = a; b = 175.0; d = 175.0; hip = (1 - l) * 12; eye = l > 0.5 ? 3 : 1; mouth = l > 0.5 ? 3 : 2; prop = 4; tool = false;
            }
            else if (_act == A_LOVE) { hr = sin(q * 5) * 0.1; a = 20.0; c = 20.0; eye = 2; mouth = 1; prop = 5; tool = false; }
            else if (_act == A_BIKE) {
                bike = true; tool = false; z = 0.74;
                y = -34 - abs(sin(q * 9)) * 4;
                if (q > 3 && q < 5) { rot = -0.38; y -= 14; eye = 4; }
                a = -58.0; b = -88.0; c = 62.0; d = 76.0; mouth = 1; look = 9;
            }
        }

        color(0x1A2A24);
        var hgt = y < 0 ? -y : 0;
        var sw = bike ? 105 : 62 - hgt * 0.15;
        if (sw > 12) { _dc.fillEllipse(((227 + x) * _k).toNumber(), (373 * _k).toNumber(), (sw * _k).toNumber(), (7 * _k).toNumber()); }

        // סלטה מסתובבת סביב מרכז הגוף
        var piv = _act == A_FLIP && !sleepy ? 100.0 : 0.0;
        axes(227 + x + (-piv * -Math.sin(rot)) * -1, GROUND + y - piv + piv * Math.cos(rot), rot, 1.0);
        if (bike) {
            drawBike();
            var seat = p(-14, -34);
            axes(seat[0] / _k, seat[1] / _k, rot, z);
        }
        if (prop == 3) {
            for (var jx = -58; jx <= 30; jx += 88) {
                box(jx, -112, 28, 66, 10, 0x8B969B);
                circle(jx + 14, -36, 9 + 3 * sin(_t * 31), 0xFFD23A);
                circle(jx + 14, -20, 6 + 3 * sin(_t * 23), 0xFF7A33);
            }
        }
        // רגליים
        leg(-24, fl, ul, hip);
        leg(24, fr, ur, hip);
        var o = p(0, hip);
        axes(o[0] / _k, o[1] / _k, rot, z);
        // זרועות
        arm(-1, a, b, false);
        if (prop == 0 || prop == 3 || prop == 5) { arm(1, c, d, tool); }
        // גוף
        stamp(bodyPic(), -52, -118);
        if (m == M_CHARGE) { box(-24, -85, 6 + wrap(_t * 0.5, 1) * 42, 22, 4, 0x4FE0B0); }
        // ראש, מסתובב סביב הצוואר
        var n = p(0, -108);
        axes(n[0] / _k, n[1] / _k, rot + hr, z);
        drawHead(m, eye, mouth, look, bike);
        if (prop > 0) { axes(o[0] / _k, o[1] / _k, rot, z); drawProp(prop, c, d); }
        if (m == M_SLEEP) {
            axes(0, 0, 0.0, 1.0);
            for (var i = 0; i < 3; i++) {
                var f3 = wrap(_t * 0.35 + i / 3.0, 1);
                text(300 + f3 * 34, 205 - f3 * 50, Graphics.FONT_XTINY, "z", 0xDDE4FF);
            }
        }
        if (m == M_GOAL) {
            axes(0, 0, 0.0, 1.0);
            var cc = [0xFFD23A, 0x4FE0B0, 0xFF5D7A, 0xFFFFFF];
            for (var j = 0; j < 14; j++) { box((j * 83) % 430 + 8, wrap(j * 47 + _t * 80, 340), 7, 11, 2, cc[j % 4]); }
        }
    }
    private function bodyPic() {
        var key = "" + _batt.toNumber() + ":" + (_wet == 2);
        if (_bodyPic == null) { _bodyPic = buffer(104, 84, true); }
        if (!key.equals(_bodyKey)) {
            _bodyKey = key;
            var keep = [_dc, _ox, _oy, _a, _z];
            _dc = _bodyPic.getDc();
            clearPic(_dc);
            axes(52, 118, 0.0, 1.0);
            box(-50, -108, 100, 72, 20, _shade);
            box(-50, -108, 88, 72, 20, _color);
            box(-29, -90, 58, 32, 8, DARK);
            var lvl = _batt * 0.48;
            box(-24, -85, lvl < 6 ? 6 : lvl, 22, 4, _batt <= 15 ? 0xFF4040 : (_batt < 40 ? 0xFFD23A : 0x4FE0B0));
            if (_wet == 2) { box(-46, -116, 92, 15, 7, 0xE0363F); }
            _dc = keep[0];
            axes(keep[1], keep[2], keep[3], keep[4]);
        }
        return _bodyPic;
    }
    // הראש עם הכובע, בלי הפנים
    private function headPic(hat) {
        var key = "" + hat;
        if (_headPic == null) { _headPic = buffer(168, 128, true); }
        if (!key.equals(_headKey)) {
            _headKey = key;
            var keep = [_dc, _ox, _oy, _a, _z];
            _dc = _headPic.getDc();
            clearPic(_dc);
            axes(84, 126, 0.0, 1.0);
            if (hat == 1) { line(0, -86, 0, -106, 5, METAL); }
            box(-72, -56, 144, 22, 9, METAL);
            box(-62, -88, 124, 86, 28, _shade);
            box(-62, -88, 112, 86, 28, _color);
            box(-49, -74, 98, 56, 20, DARK);
            drawHat(hat);
            _dc = keep[0];
            axes(keep[1], keep[2], keep[3], keep[4]);
        }
        return _headPic;
    }
    private function leg(x, f, u, hip) {
        var fy = -14 - u;
        if (_footPic == null) {
            _footPic = buffer(38, 18, true);
            var keep = open(_footPic, 1, 1);
            box(0, 0, 36, 16, 7, _shade);
            close(keep);
        }
        stick(x, -50 + hip, x + f, fy + 3, 12, METAL);
        stamp(_footPic, x + f - 19, fy - 3);
    }
    private function arm(sd, up, fore, tool) {
        var ra = up * PI / 180;
        var rb = fore * PI / 180;
        var ex = sd * (50 + Math.sin(ra) * 32);
        var ey = -88 + Math.cos(ra) * 32;
        var hx = ex + sd * Math.sin(rb) * 31;
        var hy = ey + Math.cos(rb) * 31;
        if (tool) { box(hx - 2, hy - 52, 5, 32, 1, 0xDFE6E8); box(hx - 6, hy - 24, 12, 26, 4, 0xFFD23A); }
        stick(sd * 46, -88, ex, ey, 12, METAL);
        circle(ex, ey, 6, METAL);
        stick(ex, ey, hx, hy, 12, METAL);
        circle(hx, hy, 11, _shade);
        if (sd > 0) { _hx = hx; _hy = hy; } else { _lx = hx; _ly = hy; }
    }
    private function heart(x, y, s, c) {
        circle(x - s * 0.5, y, s * 0.6, c);
        circle(x + s * 0.5, y, s * 0.6, c);
        poly([[x - s * 1.05, y + s * 0.25], [x + s * 1.05, y + s * 0.25], [x, y + s * 1.45]], c);
    }
    private function drawProp(prop, c, d) {
        if (prop == 1) {
            arm(1, c, d, false);
            box(_hx + 16, _hy - 13, 18, 17, 6, 0xFFFFFF);
            box(_hx - 4, _hy - 20, 28, 30, 5, 0xFFFFFF);
            box(_hx - 1, _hy - 18, 22, 5, 2, 0x6B3F1F);
            circle(_hx, _hy, 9, _shade);
        } else if (prop == 2) {
            var o = p(20, -62);
            var ax = [_ox, _oy, _a, _z];
            axes(o[0] / _k, o[1] / _k, _a + 0.42, _z);
            box(-116, -6, 96, 11, 3, 0x5A351C);
            box(-134, -10, 22, 19, 4, 0x2E1A0D);
            circle(-4, 0, 29, 0xB5442C);
            circle(28, 0, 35, 0xB5442C);
            circle(9, 0, 11, 0x2E1A0D);
            line(-116, -2, 40, -2, 1, 0xE8D8C0);
            line(-116, 2, 40, 2, 1, 0xE8D8C0);
            axes(ax[0], ax[1], ax[2], ax[3]);
            circle(_lx, _ly, 11, _shade);
            arm(1, c, d, false);
            axes(0, 0, 0.0, 1.0);
            for (var i = 0; i < 3; i++) {
                var f = wrap(_t * 0.5 + i / 3.0, 1);
                var nx = 105 + i * 115 + sin(_t * 3 + i) * 8;
                var ny = 300 - f * 120;
                var nc = [0xFFFFFF, 0xFFD23A, 0xFF9FC4][i];
                circle(nx, ny, 6, nc);
                line(nx + 5, ny, nx + 5, ny - 20, 3, nc);
                line(nx + 5, ny - 20, nx + 13, ny - 15, 3, nc);
            }
        } else if (prop == 4) {
            arm(1, c, d, false);
            line(_lx - 26, _ly, _hx + 26, _hy, 6, 0xCFD8DC);
            for (var s = -1; s <= 1; s += 2) {
                var bx = s < 0 ? _lx : _hx;
                box(bx + s * 20 - 6, _hy - 27, 12, 54, 4, 0x22282B);
                box(bx + s * 33 - 5, _hy - 19, 10, 38, 4, 0xE02B2B);
            }
        } else if (prop == 5) {
            axes(0, 0, 0.0, 1.0);
            for (var j = 0; j < 6; j++) {
                var g = wrap(_t * 0.55 + j / 6.0, 1);
                heart(110 + (j * 97) % 240 + sin(_t * 3 + j) * 8, 290 - g * 140, 8 + (j % 3) * 3, [0xFF5D7A, 0xFF9FC4, 0xFF3D5E][j % 3]);
            }
        }
    }
    private function drawCat(m) {
        var c = 0x8B9FB0; var d = 0x5D7080;
        var sl = m == M_SLEEP || m == M_LOW;
        var hop = _act == A_LOVE || _act == A_DROP ? abs(sin(_at * 8)) * 14 * pos(1 - _at / 2) : 0.0;
        color(0x1A2A24);
        _dc.fillEllipse((352 * _k).toNumber(), (377 * _k).toNumber(), (27 * _k).toNumber(), (5 * _k).toNumber());
        if (_catPic == null) {
            var scr = _dc;
            _catPic = [buffer(46, 34, true), buffer(46, 40, true)];
            _dc = _catPic[0].getDc();
            clearPic(_dc);
            axes(22, 32, 0.0, 1.0);
            box(-19, -28, 39, 28, 12, c);
            box(-15, -7, 12, 8, 4, d);
            box(3, -7, 12, 8, 4, d);
            _dc = _catPic[1].getDc();
            clearPic(_dc);
            axes(24, 63, 0.0, 1.0);
            poly([[-20, -44], [-17, -62], [-5, -51]], d);
            poly([[14, -44], [11, -62], [-1, -51]], d);
            box(-22, -54, 39, 30, 11, c);
            box(-17, -48, 29, 17, 7, DARK);
            _dc = scr;
        }
        axes(352, 374 - hop, 0.0, 1.0);
        var w = sin(_t * (sl ? 1 : 3)) * (sl ? 4 : 11);
        stick(13, -8, 31, -12, 6, d);
        stick(30, -10, 34 + w, -38, 6, d);
        stamp(_catPic[0], -22, -32);
        axes(343, 374 - hop + (sl ? 8 : sin(_t * 2) * 1.5), 0.0, 1.0);
        stamp(_catPic[1], -24, -63);
        for (var x = -10; x <= 5; x += 15) {
            if (sl || wrap(_t, 4.3) < 0.15) { line(x - 3, -39, x + 3, -39, 2, 0xFFD23A); } else { circle(x, -40, 3.4, 0xFFD23A); }
        }
    }
    private function drawHead(m, eye, mouth, look, bike) {
        var hat = _hat;
        if (hat == 0) { hat = bike ? 3 : (m == M_WORK ? 2 : 1); }
        if (hat == 1) {
            circle(0, -110, 8, m == M_LOW ? (sin(_t * 6) > 0 ? 0xFF4040 : 0x5A1C1C) : 0x4FE0B0);
        }
        stamp(headPic(hat), -84, -126);
        for (var i = -1; i <= 1; i += 2) {
            var x = i * 22 + look;
            if (eye == 1) { line(x - 10, -48, x, -44, 4, _sEye); line(x, -44, x + 10, -48, 4, _sEye); }
            else if (eye == 2) { line(x - 9, -44, x, -54, 5, _sEye); line(x, -54, x + 9, -44, 5, _sEye); }
            else if (eye == 3) { box(x - 9, -50, 18, 9, 4, _sEye); }
            else {
                if (_eyePic == null) {
                    _eyePic = buffer(20, 24, true);
                    var keep = open(_eyePic, 1, 1);
                    box(0, 0, 18, 22, 9, _sEye);
                    circle(12, 6, 3, 0xFFFFFF);
                    close(keep);
                }
                stamp(_eyePic, x - 10, -60);
            }
        }
        if (mouth == 1) { poly([[look - 11, -33], [look + 11, -33], [look + 6, -24], [look - 6, -24]], _sEye); }
        else if (mouth == 2) { circle(look, -29, 5, _sEye); }
        else {
            var e = mouth == 3 ? -4 : 4;
            line(look - 8, -29 - e / 2, look, -29 + e / 2, 4, _sEye);
            line(look, -29 + e / 2, look + 8, -29 - e / 2, 4, _sEye);
        }
    }
    private function drawHat(hat) {
        if (hat == 2) {
            poly([[-54, -76], [-46, -98], [-26, -112], [0, -117], [26, -112], [46, -98], [54, -76]], 0xFFD23A);
            box(-68, -84, 136, 12, 6, 0xE0A800);
        } else if (hat == 3) {
            poly([[-68, -60], [-62, -90], [-38, -110], [0, -116], [38, -110], [62, -90], [68, -60], [54, -74], [-54, -74]], 0xE02B2B);
            poly([[-52, -92], [52, -92], [70, -108], [-70, -108]], 0xFFFFFF);
        } else if (hat == 4) {
            poly([[-42, -76], [-48, -114], [-22, -95], [0, -122], [22, -95], [48, -114], [42, -76]], 0xFFD23A);
        }
    }
    private function drawBike() {
        if (_bikePic == null) {
            _bikePic = buffer(272, 158, true);
            var keep = open(_bikePic, 128, 148);
            for (var x = -88; x <= 92; x += 180) {
                circle(x, -29, 37, 0x1B1F21);
                circle(x, -29, 28, 0x4D565A);
            }
            line(-88, -29, 0, -44, 8, 0x8B969B);
            line(92, -29, 66, -129, 8, 0xD9B44A);
            box(-26, -71, 52, 34, 8, METAL);
            poly([[-122, -103], [-40, -99], [30, -109], [66, -121], [58, -83], [10, -71], [-60, -85]], 0xE02B2B);
            poly([[68, -77], [138, -73], [128, -65], [72, -67]], 0xFFFFFF);
            poly([[62, -133], [86, -127], [82, -99], [66, -101]], 0xFFFFFF);
            line(66, -129, 54, -142, 6, 0x22282B);
            close(keep);
        }
        stamp(_bikePic, -128, -148);
        for (var wx = -88; wx <= 92; wx += 180) {
            for (var i = 0; i < 2; i++) {
                var w = _scroll * 0.03 + i * PI / 2;
                stick(wx - Math.cos(w) * 27, -29 - Math.sin(w) * 27, wx + Math.cos(w) * 27, -29 + Math.sin(w) * 27, 2, 0xCFD8DC);
            }
        }
    }
}
