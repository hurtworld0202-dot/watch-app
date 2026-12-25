// Starts and stops the background service that looks for new photos
import * as service from "@zos/app-service";
import * as alarm from "@zos/alarm";
import { queryPermission, requestPermission } from "@zos/app";
import { showToast } from "@zos/interaction";
import { recall, remember } from "./cache";

const FILE = "app-service/watcher";
const permissions = ["device:os.bg_service"];

function running() {
  try {
    return service.getAllAppServices().some((f) => String(f).indexOf("watcher") >= 0);
  } catch (err) {
    return false; // not allowed yet, so not running
  }
}

// What the person chose, whether or not the system closed the service meanwhile
export const wanted = () => recall("watch") !== "off";

function setGuard(on) {
  try {
    alarm.getAllAlarms().forEach((id) => alarm.cancel(id));
    if (!on) return;
    alarm.set({
      url: "app-service/guard",
      delay: 60,
      repeat_type: alarm.REPEAT_MINUTE,
      repeat_period: 3,
      repeat_duration: 1,
      store: true,
    });
  } catch (err) {}
}

// Called whenever the app opens
export function keepWatching(done) {
  if (!wanted()) return;
  if (running()) return setGuard(true);
  setWatching(true, done);
}

export function setWatching(on, done) {
  const finish = (ok) => {
    if (ok) {
      remember("watch", on ? "on" : "off");
      setGuard(on);
    } else {
      if (on) remember("watch", "off");
      showToast({ content: "לא הצליח, נסה שוב" });
    }
    done();
  };
  if (!on && !running()) return finish(true);
  const run = () => {
    const act = on ? service.start : service.stop;
    act({ file: FILE, param: "from=app", complete_func: (r) => finish(!!(r && r.result) || running() === on) });
  };
  if (!on || queryPermission({ permissions })[0] === 2) return run();
  requestPermission({ permissions, callback: ([result]) => (result === 2 ? run() : finish(false)) });
}
