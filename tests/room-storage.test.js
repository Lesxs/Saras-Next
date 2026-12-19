import test from "node:test";
import assert from "node:assert/strict";
import { readSavedRooms, saveRoomCode, removeSavedRoom } from "../src/core/room-storage.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value))
  };
}

test("salva e recupera salas entre sessões", () => {
  const storage = memoryStorage();
  saveRoomCode("  Minha-Sala-01 ", storage, 100);
  assert.deepEqual(readSavedRooms(storage), [{ code: "minha-sala-01", lastUsed: 100 }]);
});

test("atualiza a sala mais recente sem duplicar", () => {
  const storage = memoryStorage();
  saveRoomCode("sala001", storage, 100);
  saveRoomCode("sala002", storage, 200);
  saveRoomCode("SALA001", storage, 300);
  assert.deepEqual(readSavedRooms(storage).map(room => room.code), ["sala001", "sala002"]);
});

test("limita o histórico a oito salas", () => {
  const storage = memoryStorage();
  for (let i = 0; i < 10; i++) saveRoomCode("sala00" + i, storage, i);
  assert.equal(readSavedRooms(storage).length, 8);
});

test("remove sala salva", () => {
  const storage = memoryStorage();
  saveRoomCode("sala001", storage);
  assert.equal(removeSavedRoom("sala001", storage).length, 0);
});
