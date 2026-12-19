const ROOM_PREFIX = "saras-";
export function normalizeRoomCode(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");
}
export async function roomPeerId(value) {
  const code = normalizeRoomCode(value);
  if (code.length < 6 || code.length > 32) throw new Error("O código da sala precisa ter entre 6 e 32 caracteres.");
  if (!/^[a-z0-9_-]+$/.test(code)) throw new Error("Use somente letras sem acento, números, hífen ou sublinhado.");
  if (!globalThis.crypto?.subtle) throw new Error("Este navegador não oferece Web Crypto. Abra por HTTPS.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`saras-next:v1:${code}`));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return ROOM_PREFIX + hex.slice(0, 24);
}
