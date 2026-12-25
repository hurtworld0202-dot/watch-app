// Runs inside the Zepp app on the phone. The watch asks; this answers.
import { BaseSideService, convertLib } from "@zeppos/zml/base-side";
import { createClient } from "./beeper";
import { smallPng } from "./image";

const storage = () => settings.settingsStorage;

const client = createClient({
  load() {
    try {
      return JSON.parse(storage().getItem("session") || "null");
    } catch (err) {
      return null;
    }
  },
  save(value) {
    if (value) storage().setItem("session", JSON.stringify(value));
    else storage().removeItem("session");
  },
});

const HEBREW = {
  M_FORBIDDEN: "שם המשתמש או הסיסמה לא נכונים",
  M_LIMIT_EXCEEDED: "יותר מדי ניסיונות, נסה שוב בעוד כמה דקות",
  M_UNKNOWN_TOKEN: "החיבור פג, התחבר שוב ב-Zepp",
  WRONG_KEY: "הקוד תקין, אבל לא שייך לחשבון הזה. אולי נוצר קוד חדש יותר ב-Beeper",
  NO_BACKUP: "לחשבון עדיין אין גיבוי מפתחות. פתח את Beeper בטלפון ונסה שוב",
  OLD_BACKUP: "גיבוי המפתחות בחשבון נוצר עם קוד אחר",
};
const badKey = (n) =>
  n === 48
    ? "יש 48 תווים כמו שצריך, אבל אחד מהם לא נכון. העתק את הקוד שוב"
    : "נקלטו " + n + " תווים, וצריך 48. העתק את הקוד שוב";
const explain = (err) =>
  err && err.message === "BAD_KEY" ? badKey(err.length) : HEBREW[err && err.code] || HEBREW[err && err.message] || "שגיאה: " + String((err && err.message) || err).slice(0, 80);

let signingIn = false;

async function signIn() {
  if (signingIn) return;
  signingIn = true;
  const s = storage();
  const say = (text) => s.setItem("status", text);
  try {
    const user = (s.getItem("f_user") || "").trim();
    const password = s.getItem("f_pass") || "";
    const key = s.getItem("f_key") || "";
    if (!client.signedIn()) {
      if (!user || !password) throw new Error("חסר שם משתמש או סיסמה");
      say("מתחבר...");
      await client.login(user, password);
    }
    s.removeItem("f_pass"); // never kept after it was used
    if (!key) throw new Error("חסר קוד שחזור");
    say("פותח את המפתחות...");
    await client.unlock(key);
    s.removeItem("f_key");
    say("מחובר! אפשר לפתוח את Watch Chats 7 בשעון");
  } catch (err) {
    if (!client.signedIn()) say(explain(err));
    // Past the password: a refusal is about the request, so show what the server really said
    else if (err.path) say("הסיסמה בסדר. Beeper סירב (" + err.path + ", " + err.code + "): " + String(err.message).slice(0, 120));
    else say("הסיסמה בסדר. " + explain(err));
  }
  signingIn = false;
}

let photoBusy = false;

AppSideService(
  BaseSideService({
    onInit() {},
    onRun() {},
    onDestroy() {},

    onSettingsChange({ key, newValue }) {
      if (!newValue) return;
      if (key === "do_login") signIn();
      if (key === "do_logout") client.logout().then(() => storage().setItem("status", "התנתקת"));
    },

    onRequest(req, res) {
      const answer = (work) =>
        work.then(
          (data) => res(null, { ok: true, data }),
          (err) => res(null, { ok: false, error: explain(err) })
        );
      if (!client.ready()) return res(null, { ok: false, login: true });
      if (req.method === "CHATS") return answer(client.chats());
      if (req.method === "NEWS") {
        const at = new Date();
        const clock = ("0" + at.getHours()).slice(-2) + ":" + ("0" + at.getMinutes()).slice(-2);
        const note = (text) => storage().setItem("news", "בדיקת תמונות אחרונה: " + clock + " (פועל " + (req.minute || 0) + " דק'" + (req.from === "guard" ? ", הופעל מחדש" : "") + ")" + (req.problem ? " [" + req.problem + "]" : "") + text);
        return answer(
          client.news(req.got).then(
            (list) => (note(client.locked() ? " - " + client.locked() + " הודעות מחכות למפתח מ-Beeper" : ""), list),
            (err) => {
              note(" - " + explain(err));
              throw err;
            }
          )
        );
      }
      if (req.method === "MESSAGES") return answer(client.messages(req.room));
      if (req.method === "PHOTO") {
        // A notification that lost its details still means the newest photo
        const target = req.id ? req : client.latest();
        if (!target) return res(null, { ok: false, error: "לא נמצאה תמונה חדשה" });
        return answer(this.sendPhoto(target.room, target.id));
      }
      res(null, { ok: false, error: "unknown" });
    },

    // Answers with the photo's size as soon as it is ready; the file follows over Bluetooth
    async sendPhoto(room, id) {
      if (photoBusy) throw new Error("תמונה אחרת עוד בדרך");
      photoBusy = true;
      try {
        const original = await client.photo(room, id);
        const small = await smallPng(original.bytes, original.mime);
        const name = "p" + Date.now() + ".png";
        const path = "data://download/" + name;
        await fs.writeFile(path, small.bytes);
        const out = await convertLib.convert({ filePath: path, targetFilePath: path });
        const target = (out && out.targetFilePath) || path;
        const task = this.sendFile(target, { name, id });
        task.on("change", (ev) => {
          const state = ev && ev.data && ev.data.readyState;
          if (state !== "transferred" && state !== "error" && state !== "canceled") return;
          for (const p of [path, target]) {
            try {
              Promise.resolve(fs.removeFile(p)).catch(() => {}); // decrypted photos don't stay on the phone
            } catch (err) {}
          }
        });
        return { width: small.width, height: small.height };
      } finally {
        photoBusy = false;
      }
    },
  })
);
