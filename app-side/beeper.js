// Read-only Beeper client: sign in, list chats, read messages, fetch photos.
// Beeper Cloud chats are ordinary encrypted Matrix rooms; the keys come from the
// account's own key backup, opened with the recovery key.
import * as C from "./lib/crypto";
import { openFloe } from "./lib/floe";

const HOME = "https://matrix.beeper.com";
const CHAT_LIMIT = 15;
const MESSAGE_LIMIT = 20;
const DAY = 86400000;
const NEWS_WAIT = 20000; // Beeper holds the answer this long, so a new message arrives at once
const NEWS_AGE = 3 * 3600000; // older photos are not news

// Zepp on iPhone appears to escape URLs a second time, so "%40" reaches the server as
// "%2540". Ids are therefore sent as they are ("@", ":", "!" and "$" are legal in a URL),
// and anything that would need escaping travels in a request body instead.
const legal = (s) => String(s).replace(/[^A-Za-z0-9\-._~:@!$'()*+,;=]/g, encodeURIComponent);

export function createClient(store) {
  let session = store.load(); // { user, token, key, version }
  let rooms = {};
  let since = null;
  let filterId = null;
  const backups = {}; // room -> { at, keys: Promise of { session id: encrypted key } }
  const opened = {}; // "room|session" -> usable room key
  const names = {}; // room -> { user: display name }
  const photos = {}; // event id -> photo description

  /* ---------- HTTP ---------- */
  async function api(method, path, body, token) {
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (token || session) headers.Authorization = "Bearer " + (token || session.token);
    const res = await fetch({
      url: HOME + path,
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let data = res.body;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (err) {
        data = {};
      }
    }
    data = data || {};
    if ((res.status && res.status >= 400) || data.errcode) {
      const error = new Error(data.error || "HTTP " + res.status);
      error.path = path.split("?")[0].split("/").pop();
      error.code = data.errcode || "HTTP_" + res.status;
      if (error.code === "M_UNKNOWN_TOKEN") signOutLocal();
      throw error;
    }
    return data;
  }

  function signOutLocal() {
    session = null;
    rooms = {};
    since = null;
    filterId = null;
    store.save(null);
  }

  /* ---------- Sign-in ---------- */
  async function login(user, password) {
    const isEmail = user.indexOf("@") > 0;
    const name = user.replace(/^@/, "").replace(/:beeper\.com$/, "").toLowerCase();
    const r = await api("POST", "/_matrix/client/v3/login", {
      type: "m.login.password",
      identifier: isEmail
        ? { type: "m.id.thirdparty", medium: "email", address: user.trim().toLowerCase() }
        : { type: "m.id.user", user: name },
      password,
      initial_device_display_name: "Amazfit watch",
    });
    session = { user: r.user_id, token: r.access_token, key: null, version: null };
    store.save(session);
  }

  async function unlock(recoveryKey) {
    const key = C.parseRecoveryKey(recoveryKey);
    if (!key) {
      const error = new Error("BAD_KEY");
      error.length = C.cleanRecoveryKey(recoveryKey).length;
      throw error;
    }
    const data = "/_matrix/client/v3/user/" + legal(session.user) + "/account_data/";
    const stored = async (type) => {
      try {
        return await api("GET", data + type);
      } catch (err) {
        if (err.code === "M_NOT_FOUND" || err.code === "HTTP_404") throw new Error("NO_BACKUP");
        throw err;
      }
    };
    const { key: id } = await stored("m.secret_storage.default_key");
    const secret = await stored("m.megolm_backup.v1");
    const box = secret.encrypted && secret.encrypted[id];
    if (!box) throw new Error("NO_BACKUP");
    const text = C.openSecret(key, "m.megolm_backup.v1", box);
    if (!text) throw new Error("WRONG_KEY");
    const version = await api("GET", "/_matrix/client/v3/room_keys/version");
    const expected = String((version.auth_data || {}).public_key || "").replace(/=+$/, "");
    if (C.backupPublicKey(C.fromBase64(text)) !== expected) throw new Error("OLD_BACKUP");
    session.key = text;
    session.version = version.version;
    store.save(session);
  }

  async function logout() {
    try {
      if (session) await api("POST", "/_matrix/client/v3/logout", {});
    } catch (err) {}
    signOutLocal();
  }

  /* ---------- Decryption ---------- */
  // All of a room's keys at once: session ids may contain "/", which can't go in a URL here
  function roomBackup(room, maxAge) {
    const known = backups[room];
    if (known && Date.now() - known.at < maxAge) return known.keys;
    const keys = api("GET", "/_matrix/client/v3/room_keys/keys/" + legal(room) + "?version=" + legal(session.version))
      .then((r) => r.sessions || {})
      .catch((err) => {
        if (err.code !== "M_NOT_FOUND" && err.code !== "HTTP_404") delete backups[room];
        return {};
      });
    backups[room] = { at: Date.now(), keys };
    return keys;
  }

  async function roomKey(room, id) {
    const at = room + "|" + id;
    if (opened[at]) return opened[at];
    let row = (await roomBackup(room, 3600000))[id];
    // The phone may have uploaded it since; look again, but not for every message
    if (!row) row = (await roomBackup(room, 5000))[id];
    if (!row) return null;
    try {
      opened[at] = C.importSession(C.openBackupKey(C.fromBase64(session.key), row.session_data));
      return opened[at];
    } catch (err) {
      return null;
    }
  }

  // Resolves to { type, content }, or null when the key isn't in the backup yet
  async function open(room, event) {
    if (event.type !== "m.room.encrypted") return event;
    const c = event.content || {};
    if (!c.ciphertext || !c.session_id) return null;
    const key = await roomKey(room, c.session_id);
    if (!key) return null;
    try {
      const clear = C.decryptMegolm(key, c.ciphertext);
      if (clear.room_id && clear.room_id !== room) return null;
      // Relations stay outside the encrypted part
      const content = clear.content || {};
      if (c["m.relates_to"] && !content["m.relates_to"]) content["m.relates_to"] = c["m.relates_to"];
      return { type: clear.type, content };
    } catch (err) {
      return null;
    }
  }

  /* ---------- Chats ---------- */
  const isBot = (user) => /^@[a-z_-]*bot:/i.test(user);

  function applyState(room, events) {
    for (const ev of events || []) {
      if (ev.state_key === undefined) continue;
      const c = ev.content || {};
      if (ev.type === "m.room.name") room.name = c.name || "";
      else if (ev.type === "m.room.create" && c.type) room.space = c.type === "m.space";
      else if (ev.type === "m.room.member") {
        if (c.displayname) (names[room.id] = names[room.id] || {})[ev.state_key] = c.displayname;
      } else if (ev.type === "m.bridge" || ev.type === "uk.half-shot.bridge") {
        room.bridgeName = (c.channel && c.channel.displayname) || room.bridgeName;
        if (c["com.beeper.room_type"] === "space") room.space = true;
      }
    }
  }

  async function sync() {
    const none = { types: [] };
    const filter = {
      presence: none,
      account_data: none,
      room: {
        account_data: none,
        ephemeral: none,
        state: {
          lazy_load_members: true,
          types: ["m.room.name", "m.room.create", "m.room.member", "m.bridge", "uk.half-shot.bridge"],
        },
        timeline: { limit: 5, lazy_load_members: true },
      },
    };
    if (!filterId) {
      // Without a filter the first load is just slower
      filterId = await api("POST", "/_matrix/client/v3/user/" + legal(session.user) + "/filter", filter).then(
        (made) => made.filter_id,
        () => "none"
      );
    }
    const r = await api(
      "GET",
      "/_matrix/client/v3/sync?timeout=0" + (filterId === "none" ? "" : "&filter=" + legal(filterId)) + (since ? "&since=" + legal(since) : "")
    );
    const joined = (r.rooms && r.rooms.join) || {};
    for (const id of Object.keys(joined)) {
      const part = joined[id];
      const room = (rooms[id] = rooms[id] || { id, ts: 0 });
      const timeline = (part.timeline && part.timeline.events) || [];
      applyState(room, part.state && part.state.events);
      applyState(room, timeline);
      if (part.summary && part.summary["m.heroes"]) room.heroes = part.summary["m.heroes"];
      for (const ev of timeline) {
        if (ev.type !== "m.room.message" && ev.type !== "m.room.encrypted") {
          if (!room.last) room.ts = Math.max(room.ts, ev.origin_server_ts || 0);
          continue;
        }
        room.last = ev;
        room.ts = ev.origin_server_ts || room.ts;
      }
    }
    for (const id of Object.keys((r.rooms && r.rooms.leave) || {})) delete rooms[id];
    since = r.next_batch;
  }

  async function memberNames(id) {
    if (!names[id] || !names[id].$all) {
      const known = names[id] || {};
      names[id] = known;
      try {
        const r = await api("GET", "/_matrix/client/v3/rooms/" + legal(id) + "/joined_members");
        for (const u of Object.keys(r.joined || {})) {
          known[u] = r.joined[u].display_name || known[u] || u.slice(1).split(":")[0];
        }
        Object.defineProperty(known, "$all", { value: true });
      } catch (err) {}
    }
    return names[id];
  }

  const cleanName = (s) => String(s || "").replace(/ \((WA|WhatsApp)\)$/, "").trim();

  async function chatName(room) {
    if (room.name) return cleanName(room.name);
    if (room.bridgeName) return cleanName(room.bridgeName);
    const all = await memberNames(room.id);
    const users = (Object.keys(all).length ? Object.keys(all) : room.heroes || []).filter(
      (u) => u !== session.user && !isBot(u)
    );
    return users.slice(0, 3).map((u) => cleanName(all[u] || u.slice(1).split(":")[0])).join(", ");
  }

  function when(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
      return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    }
    if (d.toDateString() === new Date(today.getTime() - DAY).toDateString()) return "אתמול";
    return d.getDate() + "." + (d.getMonth() + 1);
  }

  async function chats() {
    await sync();
    const top = Object.keys(rooms)
      .map((id) => rooms[id])
      .filter((r) => !r.space && r.last)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, CHAT_LIMIT);
    const list = await Promise.all(
      top.map(async (room) => {
        const [name, clear] = await Promise.all([chatName(room), open(room.id, room.last)]);
        const item = clear && describe(room.id, room.last, clear);
        return { id: room.id, name, text: item ? item.text.slice(0, 60) : "", time: when(room.ts) };
      })
    );
    return list.filter((c) => c.name);
  }

  /* ---------- New photos ---------- */
  // Follows new messages with its own saved position, so nothing is lost or repeated when Zepp restarts:
  // { filter, since, locked: [{ room, event }], ready: [{ id, room, name, who, ts }], latest }
  let following = null;

  // "got" lists the photos the watch already showed; the rest are returned again
  function news(got) {
    if (!following) {
      following = findNews(got || []).then(
        (list) => ((following = null), list),
        (err) => {
          following = null;
          throw err;
        }
      );
    }
    return following;
  }

  async function findNews(got) {
    const saved = (session && session.news) || {};
    if (!saved.filter) {
      const none = { types: [] };
      const made = await api("POST", "/_matrix/client/v3/user/" + legal(session.user) + "/filter", {
        presence: none,
        account_data: none,
        room: {
          account_data: none,
          ephemeral: none,
          state: none,
          timeline: { limit: 20, types: ["m.room.message", "m.room.encrypted", "m.sticker"] },
        },
      });
      saved.filter = made.filter_id;
    }
    const r = await api(
      "GET",
      "/_matrix/client/v3/sync?timeout=" + (saved.since && !(saved.ready || []).some((x) => got.indexOf(x.id) < 0) ? NEWS_WAIT : 0) + "&filter=" + legal(saved.filter) + (saved.since ? "&since=" + legal(saved.since) : "")
    );
    const oldest = Date.now() - NEWS_AGE;
    const waiting = (saved.locked || []).filter((x) => x.event.origin_server_ts > oldest);
    const joined = (r.rooms && r.rooms.join) || {};
    // The very first look only marks the starting point
    for (const room of saved.since ? Object.keys(joined) : []) {
      for (const event of (joined[room].timeline && joined[room].timeline.events) || []) {
        if (event.sender === session.user || !Object.keys(event.content || {}).length) continue;
        if (event.origin_server_ts > oldest) waiting.push({ room, event });
      }
    }
    const ready = (saved.ready || []).filter((x) => x.ts > oldest && got.indexOf(x.id) < 0);
    const locked = [];
    for (const { room, event } of waiting) {
      const clear = await open(room, event);
      if (!clear) {
        // Its key may reach the backup later
        if (!(event.content["m.relates_to"] || {}).rel_type) locked.push({ room, event });
        continue;
      }
      const item = describe(room, event, clear);
      // Stickers and videos don't deserve a buzz
      if (!item || !item.photo || (clear.content || {}).msgtype !== "m.image") continue;
      const all = await memberNames(room);
      const name = await newsRoomName(room);
      const who = cleanName(all[event.sender]);
      ready.push({ id: item.id, room, name: name || who, who: who === name ? "" : who, ts: event.origin_server_ts });
    }
    if (!session) return [];
    session.news = { filter: saved.filter, since: r.next_batch, locked: locked.slice(-20), ready: ready.slice(-10), latest: ready.length ? ready[ready.length - 1] : saved.latest };
    store.save(session);
    return session.news.ready;
  }

  const roomNames = {};
  async function newsRoomName(id) {
    if (!roomNames[id]) {
      const named = await api("GET", "/_matrix/client/v3/rooms/" + legal(id) + "/state/m.room.name").catch(() => ({}));
      roomNames[id] = await chatName({ id, name: named.name });
    }
    return roomNames[id];
  }

  /* ---------- Messages ---------- */
  const LABELS = {
    "m.image": "[תמונה]",
    "m.video": "[וידאו]",
    "m.audio": "[הודעה קולית]",
    "m.file": "[קובץ]",
    "m.location": "[מיקום]",
  };

  // Turns a decrypted event into what the watch shows, or null for edits, reactions etc.
  function describe(room, event, clear) {
    const c = clear.content || {};
    const relation = c["m.relates_to"] || {};
    if (relation.rel_type === "m.replace") return null;
    const sticker = clear.type === "m.sticker";
    if (clear.type !== "m.room.message" && !sticker) return null;
    const type = sticker ? "m.image" : c.msgtype;
    const label = sticker ? "[סטיקר]" : LABELS[type];
    let text = String(c.body || "");
    if (label) text = c.filename && c.filename !== c.body ? label + " " + text : label;
    else if (relation["m.in_reply_to"]) text = text.replace(/^(> .*\n?)+\n?/, "");
    if (!text) return null;
    const info = c.info || {};
    let photo = null;
    if (type === "m.image") photo = { file: c.file, url: c.url, mime: info.mimetype };
    else if (type === "m.video" && (info.thumbnail_file || info.thumbnail_url)) {
      photo = { file: info.thumbnail_file, url: info.thumbnail_url, mime: (info.thumbnail_info || {}).mimetype };
    }
    if (photo && !photo.file && !photo.url) photo = null;
    if (photo) photos[event.event_id] = photo;
    return { id: event.event_id, text: text.slice(0, 400), photo: !!photo };
  }

  async function messages(id) {
    const [page, members] = await Promise.all([
      api("GET", "/_matrix/client/v3/rooms/" + legal(id) + "/messages?dir=b&limit=60"),
      memberNames(id),
    ]);
    const events = (page.chunk || []).filter(
      (ev) =>
        (ev.type === "m.room.encrypted" || ev.type === "m.room.message" || ev.type === "m.sticker") &&
        Object.keys(ev.content || {}).length // deleted messages are empty
    );
    const others = Object.keys(members).filter((u) => u !== session.user && !isBot(u)).length;
    const items = await Promise.all(
      events.map(async (ev) => {
        const clear = await open(id, ev);
        const relation = (ev.content || {})["m.relates_to"] || {};
        if (!clear && relation.rel_type) return null;
        const item = clear ? describe(id, ev, clear) : { id: ev.event_id, text: "[עדיין נעול]", locked: true };
        if (!item) return null;
        item.me = ev.sender === session.user;
        item.who = item.me || others < 2 ? "" : cleanName(members[ev.sender] || "").slice(0, 24);
        item.time = when(ev.origin_server_ts);
        return item;
      })
    );
    return items.filter(Boolean).slice(0, MESSAGE_LIMIT);
  }

  /* ---------- Photos ---------- */
  const isImage = (b) =>
    (b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57);

  async function photo(room, id) {
    if (!photos[id]) {
      const ev = await api("GET", "/_matrix/client/v3/rooms/" + legal(room) + "/event/" + legal(id));
      const clear = await open(room, ev);
      if (clear) describe(room, ev, clear);
    }
    const p = photos[id];
    if (!p) throw new Error("no photo");
    const path = ((p.file && p.file.url) || p.url).replace(/^mxc:\/\//, "");
    let bytes = null;
    let status = 0;
    for (const base of ["/_matrix/client/v1/media/download/", "/_matrix/media/v3/download/"]) {
      const res = await fetch({
        url: HOME + base + path,
        method: "GET",
        headers: { Authorization: "Bearer " + session.token },
      });
      status = res.status;
      if (status && status >= 400) continue;
      bytes = new Uint8Array(await res.arrayBuffer());
      break;
    }
    if (!bytes) throw new Error("media HTTP " + status);
    if (p.file) {
      const want = p.file.hashes && p.file.hashes.sha256;
      if (want && C.toBase64(C.sha256(bytes)) !== want.replace(/=+$/, "")) throw new Error("damaged photo");
      if (p.file.floe_key) {
        bytes = openFloe(C.fromBase64(p.file.floe_key), C.fromBase64(p.file.floe_header || ""), bytes);
      } else if (p.file.key && p.file.key.k && p.file.iv) {
        bytes = C.aesCtr(C.fromBase64(p.file.key.k), C.fromBase64(p.file.iv), bytes);
      } else if (!isImage(bytes)) {
        // Name the fields, never their values: enough to tell which format this is
        throw new Error("סוג הצפנה לא מוכר: " + Object.keys(p.file).join(",") + " v=" + p.file.v);
      }
    }
    return { bytes, mime: p.mime };
  }

  return {
    login,
    unlock,
    logout,
    chats,
    messages,
    news,
    locked: () => ((session && session.news && session.news.locked) || []).length,
    latest: () => (session && session.news && session.news.latest) || null,
    photo,
    signedIn: () => !!session,
    ready: () => !!(session && session.key),
    user: () => (session ? session.user : ""),
  };
}
