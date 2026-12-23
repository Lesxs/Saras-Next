import test from "node:test";
import assert from "node:assert/strict";
import { CaptureLoadController, CAPTURE_PRESSURE_ENCODE_MS } from "../src/core/capture-policy.js";

test("reduz gradualmente antes de saturar o orçamento de 16,67 ms", () => {
  const c = new CaptureLoadController(60);
  assert.equal(CAPTURE_PRESSURE_ENCODE_MS, 15.5);
  for (let i = 0; i < 5; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 13, fps: 60 }), null);
  assert.equal(c.currentFps, 60);
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 60 });
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 60 });
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 60 }), 45);
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 45 });
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 45 });
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 16, fps: 45 }), 30);
});
test("recupera gradualmente após oito amostras estáveis", () => {
  const c = new CaptureLoadController(30);
  for (let i = 0; i < 7; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 30 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 30 }), 45);
  for (let i = 0; i < 7; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 45 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 45 }), 60);
});
test("não reduz FPS para corrigir limitação de banda", () => {
  const c = new CaptureLoadController(60);
  for (let i = 0; i < 5; i++) assert.equal(c.observe({ qualityLimitationReason: "bandwidth", encodeMs: 15, fps: 60 }), null);
  assert.equal(c.currentFps, 60);
});
test("não trata 51 FPS como estável quando a meta é 60 FPS", () => {
  const c = new CaptureLoadController(60);
  for (let i = 0; i < 8; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 51 }), null);
  assert.equal(c.currentFps, 60);
});
