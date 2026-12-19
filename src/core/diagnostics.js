export class Diagnostics {
  constructor(limit = 300) { this.limit = limit; this.events = []; this.startedAt = new Date().toISOString(); }
  record(type, details = {}) {
    const safe = { ...details };
    for (const key of ["ip", "address", "candidate", "sdp", "peerId", "roomId"]) delete safe[key];
    this.events.push({ at: new Date().toISOString(), elapsedMs: Math.round(performance.now()), type, details: safe });
    if (this.events.length > this.limit) this.events.splice(0, this.events.length - this.limit);
  }
  export() {
    return JSON.stringify({ application: "S.A.R.A.S. Next", version: "0.1.0", startedAt: this.startedAt, userAgent: navigator.userAgent, events: this.events }, null, 2);
  }
}
