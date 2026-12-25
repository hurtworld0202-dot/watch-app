// Woken by an alarm every few minutes: brings the watcher back if the system closed it.
import * as service from "@zos/app-service";

const FILE = "app-service/watcher";

AppService({
  onInit() {
    try {
      if (service.getAllAppServices().some((f) => String(f).indexOf("watcher") >= 0)) return;
      service.start({ file: FILE, param: "from=guard", complete_func() {} });
    } catch (err) {}
  },
});
