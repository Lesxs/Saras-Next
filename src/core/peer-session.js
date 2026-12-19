import Peer from "peerjs";

export const ICE_CONFIG = {
  iceServers: [
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ],
  iceCandidatePoolSize: 4
};
const MAX_VIEWERS = 6;

function waitForOpen(peer, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Tempo esgotado ao abrir a sinalização PeerJS.")), timeoutMs);
    peer.once("open", id => { clearTimeout(timer); resolve(id); });
    peer.once("error", error => { clearTimeout(timer); reject(error); });
  });
}

export class PeerSession {
  constructor({ onStatus = () => {}, onViewerRequest = () => {}, onStream = () => {}, onStats = () => {}, diagnostics }) {
    Object.assign(this, { onStatus, onViewerRequest, onStream, onStats, diagnostics });
    this.peer = null; this.roomId = null; this.stream = null;
    this.connections = new Map(); this.pendingCalls = new Map(); this.accepted = new Set(); this.calls = new Map();
    this.statsTimer = null; this.previousStats = new Map(); this.closed = false;
  }

  async startHost(roomId, stream) {
    this.roomId = roomId; this.stream = stream; this.closed = false;
    this.peer = new Peer(roomId, { config: ICE_CONFIG, debug: 1 });
    this.bindPeerErrors();
    this.peer.on("connection", connection => this.handleIncomingConnection(connection));
    this.peer.on("call", call => this.handleIncomingCall(call));
    this.peer.on("disconnected", () => {
      this.diagnostics?.record("SIGNALING_DISCONNECTED");
      this.onStatus("Sinalização desconectada. Tentando recuperar…", "warning");
      if (!this.closed) setTimeout(() => { if (this.peer?.disconnected) this.peer.reconnect(); }, 1500);
    });
    await waitForOpen(this.peer);
    this.diagnostics?.record("HOST_SIGNALING_READY");
    this.startStats();
    return this.peer.id;
  }

  bindPeerErrors() {
    this.peer.on("error", error => {
      this.diagnostics?.record("PEER_ERROR", { type: error?.type || "unknown", message: error?.message || "Erro PeerJS" });
      this.onStatus(this.describePeerError(error), "error");
    });
  }

  describePeerError(error) {
    if (error?.type === "unavailable-id") return "Esta sala já possui um transmissor ativo. Escolha outro código.";
    if (["network", "socket-error"].includes(error?.type)) return "Falha na sinalização PeerJS. Verifique a conexão e tente novamente.";
    if (["server-error", "socket-closed"].includes(error?.type)) return "O servidor gratuito de sinalização está indisponível no momento.";
    return error?.message || "Falha na conexão PeerJS.";
  }

  handleIncomingConnection(connection) {
    if (this.connections.size >= MAX_VIEWERS) {
      connection.on("open", () => connection.send({ type: "full" }));
      setTimeout(() => connection.close(), 500);
      this.diagnostics?.record("VIEWER_LIMIT_REACHED");
      return;
    }
    this.connections.set(connection.peer, connection);
    this.diagnostics?.record("VIEWER_CONTROL_INCOMING");
    connection.on("data", message => {
      if (message?.type === "hello") this.onViewerRequest({ peerId: connection.peer, label: String(message.label || "Espectador").slice(0, 32) });
    });
    connection.on("close", () => this.removeViewer(connection.peer));
    connection.on("error", error => this.diagnostics?.record("DATA_CHANNEL_ERROR", { message: error?.message || "Erro no canal de dados" }));
  }

  handleIncomingCall(call) {
    this.diagnostics?.record("MEDIA_CALL_INCOMING");
    if (this.accepted.has(call.peer)) this.answerCall(call);
    else this.pendingCalls.set(call.peer, call);
    call.on("close", () => { this.calls.delete(call.peer); this.pendingCalls.delete(call.peer); });
    call.on("error", error => this.diagnostics?.record("MEDIA_CALL_ERROR", { message: error?.message || "Erro na chamada de mídia" }));
  }

  answerCall(call) {
    if (!this.stream) return;
    try {
      call.answer(this.stream);
      this.calls.set(call.peer, call);
      this.configureSender(call);
      this.diagnostics?.record("MEDIA_CALL_ANSWERED");
    } catch (error) {
      this.diagnostics?.record("MEDIA_ANSWER_FAILED", { message: error?.message || "Falha ao responder chamada" });
      this.onStatus("Não foi possível iniciar o envio de mídia.", "error");
    }
  }

  configureSender(call) {
    for (const sender of call.peerConnection?.getSenders?.() || []) {
      if (sender.track?.kind !== "video") continue;
      try {
        const parameters = sender.getParameters();
        parameters.degradationPreference = "maintain-framerate";
        if (parameters.encodings?.length) {
          parameters.encodings[0].maxFramerate = 60;
          parameters.encodings[0].maxBitrate = 6_000_000;
        }
        sender.setParameters(parameters).catch(error => this.diagnostics?.record("SENDER_PARAMETERS_UNAVAILABLE", { message: error?.message || "Parâmetros não aceitos" }));
      } catch (error) {
        this.diagnostics?.record("SENDER_PARAMETERS_UNAVAILABLE", { message: error?.message || "Parâmetros não suportados" });
      }
    }
  }

  acceptViewer(peerId) {
    const connection = this.connections.get(peerId);
    if (!connection) return false;
    this.accepted.add(peerId);
    const approve = () => connection.send({ type: "approved" });
    if (connection.open) approve(); else connection.once("open", approve);
    const pending = this.pendingCalls.get(peerId);
    if (pending) { this.pendingCalls.delete(peerId); this.answerCall(pending); }
    this.diagnostics?.record("VIEWER_APPROVED");
    return true;
  }

  rejectViewer(peerId) {
    const connection = this.connections.get(peerId);
    if (connection?.open) connection.send({ type: "denied" });
    this.pendingCalls.get(peerId)?.close();
    this.pendingCalls.delete(peerId);
    connection?.close();
    this.removeViewer(peerId);
    this.diagnostics?.record("VIEWER_REJECTED");
  }

  removeViewer(peerId) {
    this.connections.delete(peerId); this.accepted.delete(peerId); this.pendingCalls.delete(peerId);
    this.calls.get(peerId)?.close(); this.calls.delete(peerId); this.previousStats.delete(peerId);
  }

  async joinRoom(roomId, label = "Espectador") {
    this.closed = false; this.roomId = roomId;
    this.peer = new Peer(undefined, { config: ICE_CONFIG, debug: 1 });
    this.bindPeerErrors();
    await waitForOpen(this.peer);
    this.diagnostics?.record("VIEWER_SIGNALING_READY");
    const connection = this.connection = this.peer.connect(roomId, { reliable: true });
    connection.on("data", message => {
      if (message?.type === "approved") this.startViewerCall();
      else if (message?.type === "denied") this.onStatus("O transmissor recusou sua solicitação.", "error");
      else if (message?.type === "full") this.onStatus("A sala atingiu o limite de espectadores desta versão.", "error");
    });
    connection.on("close", () => this.onStatus("A conexão de controle foi encerrada.", "warning"));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Tempo esgotado ao solicitar entrada na sala.")), 15000);
      connection.once("open", () => { clearTimeout(timer); connection.send({ type: "hello", label }); resolve(); });
      connection.once("error", error => { clearTimeout(timer); reject(error); });
    });
    this.diagnostics?.record("VIEWER_REQUEST_SENT");
    return true;
  }

  startViewerCall() {
    if (this.viewerCall || !this.peer || this.closed) return;
    this.onStatus("Acesso aprovado. Negociando mídia…", "loading");
    const call = this.viewerCall = this.peer.call(this.roomId);
    if (!call) { this.onStatus("Não foi possível iniciar a chamada de mídia.", "error"); return; }
    call.on("stream", stream => {
      this.diagnostics?.record("REMOTE_STREAM_RECEIVED");
      this.onStream(stream);
      this.onStatus("Conectado. Recebendo transmissão diretamente.", "success");
    });
    call.on("close", () => this.onStatus("A transmissão foi encerrada.", "warning"));
    call.on("error", error => {
      this.diagnostics?.record("VIEWER_MEDIA_ERROR", { message: error?.message || "Erro de mídia" });
      this.onStatus("Falha ao receber a mídia. Tente sair e entrar novamente.", "error");
    });
    this.startStats();
  }

  startStats() { clearInterval(this.statsTimer); this.statsTimer = setInterval(() => this.sampleStats(), 2000); }

  async sampleStats() {
    const targets = this.calls.size ? [...this.calls.entries()] : this.viewerCall ? [["viewer", this.viewerCall]] : [];
    for (const [id, call] of targets) {
      const pc = call.peerConnection;
      if (!pc || pc.connectionState === "closed") continue;
      try {
        const report = await pc.getStats();
        let outbound = null, inbound = null, pair = null;
        report.forEach(stat => {
          if (stat.type === "outbound-rtp" && (stat.kind === "video" || stat.mediaType === "video") && !stat.isRemote) outbound = stat;
          if (stat.type === "inbound-rtp" && (stat.kind === "video" || stat.mediaType === "video")) inbound = stat;
          if (stat.type === "candidate-pair" && (stat.selected || stat.nominated && stat.state === "succeeded")) pair = stat;
        });
        const current = outbound || inbound;
        if (!current) continue;
        const previous = this.previousStats.get(id);
        const elapsed = previous ? (current.timestamp - previous.timestamp) / 1000 : 0;
        const field = outbound ? "framesEncoded" : "framesDecoded";
        const fps = previous && elapsed > 0 ? Math.max(0, (current[field] - previous[field]) / elapsed) : null;
        const encodeMs = outbound && previous?.totalEncodeTime != null && current.totalEncodeTime != null && current.framesEncoded > previous.framesEncoded
          ? (current.totalEncodeTime - previous.totalEncodeTime) * 1000 / (current.framesEncoded - previous.framesEncoded) : null;
        const lost = inbound?.packetsLost ?? null, received = inbound?.packetsReceived ?? null;
        const loss = lost != null && received != null && lost + received > 0 ? lost * 100 / (lost + received) : null;
        this.onStats({ role: outbound ? "transmitter" : "viewer", fps, encodeMs, rtt: pair?.currentRoundTripTime == null ? null : pair.currentRoundTripTime * 1000, loss, connectionState: pc.connectionState, iceState: pc.iceConnectionState });
        this.previousStats.set(id, current);
      } catch (error) {
        this.diagnostics?.record("STATS_READ_FAILED", { message: error?.message || "getStats falhou" });
      }
    }
  }

  async close() {
    this.closed = true; clearInterval(this.statsTimer);
    for (const connection of this.connections.values()) connection.close();
    for (const call of this.calls.values()) call.close();
    this.viewerCall?.close(); this.connection?.close(); this.peer?.destroy();
    this.connections.clear(); this.calls.clear(); this.pendingCalls.clear(); this.accepted.clear(); this.previousStats.clear();
    this.peer = null; this.viewerCall = null; this.connection = null;
  }
}
