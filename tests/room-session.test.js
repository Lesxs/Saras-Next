import test from "node:test";
import assert from "node:assert/strict";
import { RoomSession, MAX_ROOM_PARTICIPANTS } from "../src/core/room-session.js";

test("limita a sala a três participantes", () => {
  assert.equal(MAX_ROOM_PARTICIPANTS, 3);
});

test("gera identificadores fixos e distintos para cada vaga", () => {
  const session = new RoomSession();
  session.roomId = "saras-0123456789abcdef01234567";
  const ids = [0, 1, 2].map(slot => session.slotId(slot));
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual(ids, [
    "saras-0123456789abcdef01234567-0",
    "saras-0123456789abcdef01234567-1",
    "saras-0123456789abcdef01234567-2"
  ]);
});

test("identifica corretamente a vaga pelo identificador PeerJS", () => {
  const session = new RoomSession();
  session.roomId = "saras-0123456789abcdef01234567";
  assert.equal(session.slotFromId(session.slotId(0)), 0);
  assert.equal(session.slotFromId(session.slotId(1)), 1);
  assert.equal(session.slotFromId(session.slotId(2)), 2);
  assert.equal(session.slotFromId("outro-peer"), -1);
});
