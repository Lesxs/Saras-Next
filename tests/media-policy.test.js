import test from "node:test";
import assert from "node:assert/strict";
import { FRAME_BUDGET_MS, getPerPeerVideoBitrate, applyDirectVideoSenderPolicy } from "../src/core/media-policy.js";

test("usa o orçamento de 16,67 ms para 60 FPS", () => {
  assert.ok(Math.abs(FRAME_BUDGET_MS - 16.6667) < 0.001);
});
test("divide o upload entre os destinatários P2P sem duplicar o orçamento", () => {
  assert.equal(getPerPeerVideoBitrate({ width: 1920, recipients: 1 }), 12_000_000);
  assert.equal(getPerPeerVideoBitrate({ width: 1920, recipients: 2 }), 6_000_000);
  assert.equal(getPerPeerVideoBitrate({ width: 1280, recipients: 2 }), 4_000_000);
});
test("limita o sender a 60 FPS e prefere manter a taxa de quadros", async () => {
  const parameters = { encodings: [{}] };
  const sender = {
    getParameters: () => structuredClone(parameters),
    setParameters: async value => { Object.assign(parameters, value); }
  };
  assert.equal(await applyDirectVideoSenderPolicy(sender, { width: 1920, recipients: 2 }), true);
  assert.equal(parameters.degradationPreference, "maintain-framerate");
  assert.equal(parameters.encodings[0].maxFramerate, 60);
  assert.equal(parameters.encodings[0].maxBitrate, 6_000_000);
});
test("faz fallback quando o navegador rejeita degradationPreference", async () => {
  const parameters = { encodings: [{}] };
  let calls = 0;
  const sender = {
    getParameters: () => structuredClone(parameters),
    setParameters: async value => {
      calls++;
      if (value.degradationPreference) throw new Error("unsupported");
      Object.assign(parameters, value);
    }
  };
  assert.equal(await applyDirectVideoSenderPolicy(sender, { width: 1280, recipients: 1 }), true);
  assert.equal(calls, 2);
  assert.equal(parameters.encodings[0].maxFramerate, 60);
  assert.equal(parameters.encodings[0].maxBitrate, 8_000_000);
});
