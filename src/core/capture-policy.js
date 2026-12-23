export const CAPTURE_PRESSURE_ENCODE_MS = 15.5;
export const CAPTURE_RECOVERY_ENCODE_MS = 8;
export const CAPTURE_TARGET_FPS = 60;

export class CaptureLoadController {
  constructor(initialFps = CAPTURE_TARGET_FPS) {
    this.currentFps = initialFps;
    this.pressureSamples = 0;
    this.healthySamples = 0;
  }
  reset() {
    this.pressureSamples = 0;
    this.healthySamples = 0;
  }
  observe({ qualityLimitationReason = "none", encodeMs = null, fps = null } = {}) {
    // Preserve FPS when the browser reports a network-bandwidth limitation.
    // Leave headroom below the 16.67 ms frame budget before reducing capture load.
    const cpuLimited = qualityLimitationReason === "cpu" ||
      (qualityLimitationReason !== "bandwidth" &&
       Number.isFinite(encodeMs) && encodeMs >= CAPTURE_PRESSURE_ENCODE_MS);
    if (cpuLimited) {
      this.pressureSamples += 1;
      this.healthySamples = 0;
      if (this.pressureSamples < 3) return null;
      this.pressureSamples = 0;
      if (this.currentFps > 45) { this.currentFps = 45; return 45; }
      if (this.currentFps > 30) { this.currentFps = 30; return 30; }
      return null;
    }
    const healthy = qualityLimitationReason === "none" &&
      Number.isFinite(encodeMs) && encodeMs <= CAPTURE_RECOVERY_ENCODE_MS &&
      Number.isFinite(fps) && fps >= this.currentFps * 0.95;
    this.pressureSamples = 0;
    if (!healthy) { this.healthySamples = 0; return null; }
    this.healthySamples += 1;
    if (this.healthySamples < 8 || this.currentFps >= CAPTURE_TARGET_FPS) return null;
    this.healthySamples = 0;
    this.currentFps = this.currentFps <= 30 ? 45 : CAPTURE_TARGET_FPS;
    return this.currentFps;
  }
}
