const KEY = "saras-next:rooms:v1";
const LIMIT = 8;

export function normalizeSavedRoom(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");
}

export function readSavedRooms(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && typeof item.code === "string")
      .map(item => ({ code: normalizeSavedRoom(item.code), lastUsed: Number(item.lastUsed) || 0 }))
      .filter(item => item.code.length >= 6 && item.code.length <= 32)
      .slice(0, LIMIT);
  } catch {
    return [];
  }
}

export function saveRoomCode(value, storage = globalThis.localStorage, now = Date.now()) {
  const code = normalizeSavedRoom(value);
  if (code.length < 6 || code.length > 32 || !/^[a-z0-9_-]+$/.test(code)) {
    throw new Error("Código de sala inválido.");
  }
  const rooms = readSavedRooms(storage).filter(room => room.code !== code);
  rooms.unshift({ code, lastUsed: now });
  storage.setItem(KEY, JSON.stringify(rooms.slice(0, LIMIT)));
  return rooms[0];
}

export function removeSavedRoom(value, storage = globalThis.localStorage) {
  const code = normalizeSavedRoom(value);
  const rooms = readSavedRooms(storage).filter(room => room.code !== code);
  storage.setItem(KEY, JSON.stringify(rooms));
  return rooms;
}
