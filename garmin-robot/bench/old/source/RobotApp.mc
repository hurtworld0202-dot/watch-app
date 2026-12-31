import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

class RobotApp extends Application.AppBase {
    private var _view;
    function initialize() { AppBase.initialize(); }
    function getInitialView() {
        _view = new RobotView();
        return [_view, new RobotDelegate(_view)];
    }
    function onSettingsChanged() as Void {
        if (_view != null) { _view.loadSettings(); }
        WatchUi.requestUpdate();
    }
}

class RobotDelegate extends WatchUi.WatchFaceDelegate {
    private var _view;
    function initialize(view) { WatchFaceDelegate.initialize(); _view = view; }
    function onPress(clickEvent) as Boolean {
        _view.pet();
        return true;
    }
}
