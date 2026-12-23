// Read-only Beeper client: sign in, list chats, read messages, fetch photos.
// Beeper Cloud chats are ordinary encrypted Matrix rooms; the keys come from the
// account's own key backup, opened with the recovery key.
import * as C from "./lib/crypto";

const HOME = "https://matrix.beeper.com";
const CHAT_LIMIT = 15;
const MESSAGE_LIMIT = 20;
const DAY = 86400000;

const e = encodeURIComponent;

export function createClient(store) {
  let session = store.load(); // { user, token, key, version }
  let rooms = {};
  let since = null;
  const roomKeys = {}; // "room|session" -> Promise of a room key or null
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
    const data = "/_matrix/client/v3/user/" + e(session.user) + "/account_data/";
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
  function roomKey(room, id) {
    const at = room + "|" + id;
    if (!roomKeys[at]) {
      roomKeys[at] = api(
        "GET",
        "/_matrix/client/v3/room_keys/keys/" + e(room) + "/" + e(id) + "?version=" + e(session.version)
      )
        .then((r) => C.importSession(C.openBackupKey(C.fromBase64(session.key), r.session_data)))
        .catch(() => {
          delete roomKeys[at]; // the phone may still be uploading it; ask again next time
          return null;
        });
    }
    return roomKeys[at];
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
    const r = await api(
      "GET",
      "/_matrix/client/v3/sync?timeout=0&filter=" + e(JSON.stringify(filter)) + (since ? "&since=" + e(since) : "")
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
        const r = await api("GET", "/_matrix/client/v3/rooms/" + e(id) + "/joined_members");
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
      api("GET", "/_matrix/client/v3/rooms/" + e(id) + "/messages?dir=b&limit=60"),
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
  async function photo(room, id) {
    if (!photos[id]) {
      const ev = await api("GET", "/_matrix/client/v3/rooms/" + e(room) + "/event/" + e(id));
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
      bytes = C.aesCtr(C.fromBase64(p.file.key.k), C.fromBase64(p.file.iv), bytes);
    }
    return { bytes, mime: p.mime };
  }

  return {
    login,
    unlock,
    logout,
    chats,
    messages,
    photo,
    signedIn: () => !!session,
    ready: () => !!(session && session.key),
    user: () => (session ? session.user : ""),
  };
}
