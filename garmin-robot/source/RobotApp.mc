import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

class RobotApp extends Application.AppBase {
    private var _view;
    function initialize() { AppBase.initialize(); }
    function getInitialView() {
        _view = new RobotView();
        return [_view];
    }
    function onSettingsChanged() as Void {
        if (_view != null) { _view.loadSettings(); }
        WatchUi.requestUpdate();
    }
}
