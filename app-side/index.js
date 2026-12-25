// Runs inside the Zepp app on the phone. Answers the watch, and says whether the internet was reachable.
import { BaseSideService } from "@zeppos/zml/base-side";

async function online() {
  try {
    const r = await fetch({ url: "https://matrix.beeper.com/_matrix/client/versions", method: "GET" });
    return r.status === 200;
  } catch (err) {
    return false;
  }
}

AppSideService(
  BaseSideService({
    onInit() {},
    onRun() {},
    onDestroy() {},
    onRequest(req, res) {
      online().then((ok) => res(null, { online: ok }));
    },
  })
);
