// What was last shown, kept on the watch so screens open at once. Cleared on sign-out.
import { LocalStorage } from "@zos/storage";

const CHATS_KEPT = 8;
let storage = null;
try {
  storage = new LocalStorage();
} catch (err) {}

export function remember(key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (err) {}
}

export function recall(key) {
  try {
    return JSON.parse(storage.getItem(key) || "null");
  } catch (err) {
    return null;
  }
}

export function rememberMessages(room, items) {
  const kept = (recall("rooms") || []).filter((c) => c.room !== room);
  kept.unshift({ room, items });
  remember("rooms", kept.slice(0, CHATS_KEPT));
}

export function recallMessages(room) {
  const found = (recall("rooms") || []).filter((c) => c.room === room)[0];
  return found ? found.items : null;
}

export function forgetChats() {
  remember("chats", null);
  remember("rooms", null);
}
