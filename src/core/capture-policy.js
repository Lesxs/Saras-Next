export class CaptureLoadController {
  constructor(initialFps = 60) { this.currentFps = initialFps; this.pressureSamples = 0; this.healthySamples = 0; }
  reset() { this.pressureSamples = 0; this.healthySamples = 0; }
  observe({ qualityLimitationReason = "none", encodeMs = null, fps = null } = {}) {
    const cpuLimited = qualityLimitationReason === "cpu" || (Number.isFinite(encodeMs) && encodeMs >= 14);
    if (cpuLimited) {
      this.pressureSamples += 1; this.healthySamples = 0;
      if (this.pressureSamples < 3) return null;
      this.pressureSamples = 0;
      if (this.currentFps > 45) { this.currentFps = 45; return 45; }
      if (this.currentFps > 30) { this.currentFps = 30; return 30; }
      return null;
    }
    const healthy = qualityLimitationReason === "none" &&
      (!Number.isFinite(encodeMs) || encodeMs <= 8) &&
      (!Number.isFinite(fps) || fps >= this.currentFps * 0.85);
    this.pressureSamples = 0;
    if (!healthy) { this.healthySamples = 0; return null; }
    this.healthySamples += 1;
    if (this.healthySamples < 8 || this.currentFps >= 60) return null;
    this.healthySamples = 0;
    this.currentFps = this.currentFps <= 30 ? 45 : 60;
    return this.currentFps;
  }
}
