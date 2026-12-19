import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRoomCode, roomPeerId } from "../src/core/room-id.js";
test("normaliza código", () => assert.equal(normalizeRoomCode("  AbC123  "), "abc123"));
test("rejeita código curto", async () => assert.rejects(() => roomPeerId("abc"), /entre 6 e 32/));
test("rejeita caracteres inválidos", async () => assert.rejects(() => roomPeerId("sala@123"), /somente letras/));
test("gera ID estável compatível com PeerJS", async () => {
  const a = await roomPeerId("sala123"), b = await roomPeerId("SALA123");
  assert.equal(a, b); assert.match(a, /^saras-[a-f0-9]{24}$/);
});
