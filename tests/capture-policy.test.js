import test from "node:test";
import assert from "node:assert/strict";
import { CaptureLoadController } from "../src/core/capture-policy.js";

test("reduz gradualmente quando o encoder indica limitação de CPU", () => {
  const c = new CaptureLoadController(60);
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 }), 45);
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 });
  c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 });
  assert.equal(c.observe({ qualityLimitationReason: "cpu", encodeMs: 15 }), 30);
});

test("recupera gradualmente após oito amostras estáveis", () => {
  const c = new CaptureLoadController(30);
  for (let i = 0; i < 7; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 30 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 30 }), 45);
  for (let i = 0; i < 7; i++) assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 45 }), null);
  assert.equal(c.observe({ qualityLimitationReason: "none", encodeMs: 5, fps: 45 }), 60);
});

test("não reduz FPS por limitação de banda", () => {
  const c = new CaptureLoadController(60);
  for (let i = 0; i < 5; i++) assert.equal(c.observe({ qualityLimitationReason: "bandwidth", encodeMs: 5, fps: 60 }), null);
  assert.equal(c.currentFps, 60);
});
