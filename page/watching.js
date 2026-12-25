// Starts and stops the background service that looks for new photos
import * as service from "@zos/app-service";
import { queryPermission, requestPermission } from "@zos/app";
import { showToast } from "@zos/interaction";

const FILE = "app-service/watcher";
const permissions = ["device:os.bg_service"];

export function watching() {
  try {
    return service.getAllAppServices().some((f) => String(f).indexOf("watcher") >= 0);
  } catch (err) {
    return false; // not allowed yet, so not running
  }
}

export function setWatching(on, done) {
  const finish = (ok) => {
    if (!ok) showToast({ content: "לא הצליח, נסה שוב" });
    done();
  };
  const run = () => {
    const act = on ? service.start : service.stop;
    act({ file: FILE, param: "", complete_func: (r) => finish(r && r.result) });
  };
  if (!on || queryPermission({ permissions })[0] === 2) return run();
  requestPermission({ permissions, callback: ([result]) => (result === 2 ? run() : finish(false)) });
}
