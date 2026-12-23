import Peer from "peerjs";
import { CaptureLoadController } from "./capture-policy.js";
import { DIRECT_ICE_CONFIG, getSelectedCandidateRoute } from "./ice-policy.js";
import { applyDirectVideoSenderPolicy } from "./media-policy.js";

export const MAX_ROOM_PARTICIPANTS = 3;
export const ICE_CONFIG = DIRECT_ICE_CONFIG;

function waitForOpen(peer, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, id) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      peer.off?.("open", onOpen);
      peer.off?.("error", onError);
      error ? reject(error) : resolve(id);
    };
    const onOpen = id => finish(null, id);
    const onError = error => finish(error);
    const timer = setTimeout(() => finish(new Error("Tempo esgotado ao reservar uma vaga na sala.")), timeoutMs);
    peer.once("open", onOpen);
    peer.on("error", onError);
  });
}

export class RoomSession {
  constructor({ onStatus = () => {}, onParticipants = () => {}, onStream = () => {}, onStreamEnded = () => {}, onStats = () => {}, diagnostics } = {}) {
    Object.assign(this, { onStatus, onParticipants, onStream, onStreamEnded, onStats, diagnostics });
    this.peer = null;
    this.roomId = null;
    this.slot = -1;
    this.label = "Participante";
    this.localStream = null;
    this.connections = new Map();
    this.participants = new Map();
    this.incomingCalls = new Map();
    this.outgoingCalls = new Map();
    this.dummyStreams = new Map();
    this.dummyAudioContexts = new Map();
    this.statsTimer = null;
    this.previousStats = new Map();
    this.routeStates = new WeakMap();
    this.captureLoadController = new CaptureLoadController(60);
    this.captureAdjustmentPending = false;
    this.captureAdaptationUnavailable = false;
    this.signalingReconnectTimer = null;
    this.signalingReconnectAttempt = 0;
    this.signalingReconnectInFlight = false;
    this.closed = false;
  }

  async joinRoom(roomId, label = "Participante") {
    if (this.peer) throw new Error("Você já está conectado a uma sala.");
    this.roomId = roomId;
    this.label = String(label).slice(0, 32);
    this.closed = false;

    let lastError;
    for (let slot = 0; slot < MAX_ROOM_PARTICIPANTS; slot++) {
      const candidate = new Peer(this.slotId(slot), { config: ICE_CONFIG, debug: 0 });
      try {
        await waitForOpen(candidate);
        this.peer = candidate;
        this.slot = slot;
        break;
      } catch (error) {
        candidate.destroy();
        lastError = error;
        if (error?.type === "unavailable-id") continue;
        if (error?.type === "network" || error?.type === "socket-error") throw new Error("Falha ao conectar ao serviço gratuito de sinalização. Verifique sua internet.");
        throw error;
      }
    }
    if (!this.peer) {
      if (lastError?.type === "unavailable-id" || this.slot < 0) {
        throw new Error("Esta sala já está com os três participantes. Tente novamente quando alguém sair.");
      }
      throw lastError || new Error("Não foi possível reservar uma vaga nesta sala.");
    }

    this.bindPeer();
    this.participants.set(this.peer.id, {
      peerId: this.peer.id, slot: this.slot, label: this.label, broadcasting: false, local: true
    });
    this.emitParticipants();
    this.diagnostics?.record("ROOM_JOINED", { slot: this.slot });

    // A nova pessoa procura as vagas ocupadas. IDs determinísticos tornam a descoberta
    // possível sem um catálogo externo de salas.
    for (let slot = 0; slot < MAX_ROOM_PARTICIPANTS; slot++) {
      if (slot === this.slot) continue;
      this.connectToSlot(slot);
    }
    this.discoveryTimer = setInterval(() => {
      if (this.closed || !this.peer || !this.peer.open || this.peer.disconnected || this.signalingReconnectInFlight) return;
      for (let slot = 0; slot < MAX_ROOM_PARTICIPANTS; slot++) {
        if (slot !== this.slot) this.connectToSlot(slot);
      }
    }, 6500);
    this.startStats();
    this.onStatus("Você entrou na sala. Pode compartilhar sua tela ou assistir aos outros.", "success");
    return { slot: this.slot, peerId: this.peer.id };
  }

  slotId(slot) {
    return this.roomId + "-" + slot;
  }

  bindPeer() {
    this.peer.on("connection", connection => this.handleConnection(connection));
    this.peer.on("call", call => this.handleIncomingCall(call));
    this.peer.on("open", id => this.handleSignalingOpen(id));
    this.peer.on("error", error => {
      if (error?.type === "peer-unavailable") return;
      this.diagnostics?.record("ROOM_PEER_ERROR", { type: error?.type || "unknown", message: error?.message || "Erro PeerJS" });
      if (["network", "socket-error", "socket-closed", "server-error", "disconnected"].includes(error?.type)) {
        this.scheduleSignalingReconnect(error?.type || "network");
        return;
      }
      this.onStatus(this.describeError(error), "error");
    });
    this.peer.on("disconnected", () => {
      this.diagnostics?.record("ROOM_SIGNALING_DISCONNECTED");
      this.onStatus("Sinalização interrompida. Tentando reconectar…", "warning");
      this.scheduleSignalingReconnect("disconnected");
    });
    this.peer.on("close", () => {
      if (!this.closed) this.onStatus("A conexão com a sala foi encerrada.", "warning");
    });
  }

  handleSignalingOpen(id) {
    if (this.closed) return;
    clearTimeout(this.signalingReconnectTimer);
    this.signalingReconnectTimer = null;
    this.signalingReconnectAttempt = 0;
    this.signalingReconnectInFlight = false;
    this.diagnostics?.record("ROOM_SIGNALING_RESTORED", { id: id || this.peer?.id || null });
    if (this.discoveryTimer) {
      for (const [peerId, connection] of this.connections) {
        if (!connection.open) {
          this.connections.delete(peerId);
          try { connection.close(); } catch {}
        }
      }
      for (let slot = 0; slot < MAX_ROOM_PARTICIPANTS; slot++) {
        if (slot !== this.slot) this.connectToSlot(slot);
      }
    }
    this.onStatus("Sinalização restabelecida. A conexão direta continua ativa.", "success");
  }

  scheduleSignalingReconnect(reason = "network") {
    if (this.closed || !this.peer || this.signalingReconnectTimer || this.signalingReconnectInFlight) return;
    if (this.peer.destroyed || this.peer.open) return;
    const delay = Math.min(15000, 1000 * (2 ** Math.min(this.signalingReconnectAttempt, 4)));
    this.signalingReconnectTimer = setTimeout(() => {
      this.signalingReconnectTimer = null;
      this.reconnectSignaling(reason);
    }, delay);
    this.diagnostics?.record("ROOM_SIGNALING_RETRY_SCHEDULED", {
      attempt: this.signalingReconnectAttempt + 1, delayMs: delay, reason
    });
    this.signalingReconnectAttempt += 1;
  }

  reconnectSignaling(reason = "network") {
    const peer = this.peer;
    if (this.closed || !peer || peer.destroyed || peer.open || this.signalingReconnectInFlight) return;
    this.signalingReconnectInFlight = true;
    try {
      if (!peer.disconnected) peer.disconnect();
      if (peer.destroyed) throw new Error("A instância PeerJS foi encerrada.");
      peer.reconnect();
      this.diagnostics?.record("ROOM_SIGNALING_RECONNECT_ATTEMPT", {
        attempt: this.signalingReconnectAttempt, reason
      });
      setTimeout(() => {
        if (this.closed || this.peer !== peer || peer.open) return;
        this.signalingReconnectInFlight = false;
        if (!peer.disconnected && !peer.destroyed) {
          try { peer.disconnect(); } catch {}
        }
        this.scheduleSignalingReconnect("reconnect-timeout");
      }, 10000);
    } catch (error) {
      this.signalingReconnectInFlight = false;
      this.diagnostics?.record("ROOM_SIGNALING_RECONNECT_FAILED", {
        message: error?.message || "Falha ao reconectar"
      });
      this.scheduleSignalingReconnect("reconnect-error");
    }
  }

  describeError(error) {
    if (error?.type === "network" || error?.type === "socket-error") return "Falha de rede na sinalização. Verifique a conexão.";
    if (error?.type === "server-error" || error?.type === "socket-closed") return "O serviço gratuito de sinalização está indisponível.";
    return error?.message || "Falha na conexão da sala.";
  }

  connectToSlot(slot) {
    if (!this.peer || this.closed || !this.peer.open || this.peer.disconnected || this.peer.destroyed) return;
    const targetId = this.slotId(slot);
    const existing = this.connections.get(targetId);
    if (existing?.open) return;
    if (existing) {
      this.connections.delete(targetId);
      try { existing.close(); } catch {}
    }
    const connection = this.peer.connect(targetId, { reliable: true, serialization: "json", metadata: { initiatorSlot: this.slot } });
    this.handleConnection(connection, true);
  }

  handleConnection(connection, outgoing = false) {
    const peerId = connection.peer;
    if (!peerId || peerId === this.peer?.id || this.slotFromId(peerId) < 0) {
      connection.close();
      return;
    }
    const existing = this.connections.get(peerId);
    if (existing) {
      const currentInitiator = Number(existing.metadata?.initiatorSlot);
      const incomingInitiator = Number(connection.metadata?.initiatorSlot);
      const preferredInitiator = Math.min(this.slot, this.slotFromId(peerId));
      const currentPreferred = currentInitiator === preferredInitiator;
      const incomingPreferred = incomingInitiator === preferredInitiator;
      if (incomingPreferred && !currentPreferred) {
        existing.close();
        this.connections.set(peerId, connection);
      } else {
        connection.close();
        return;
      }
    } else {
      this.connections.set(peerId, connection);
    }

    const pendingTimer = outgoing ? setTimeout(() => {
      if (!connection.open && this.connections.get(peerId) === connection) {
        this.connections.delete(peerId);
        connection.close();
      }
    }, 5000) : null;
    connection.on("open", () => {
      if (pendingTimer) clearTimeout(pendingTimer);
      if (this.connections.get(peerId) !== connection) return;
      this.sendPresence(connection);
      this.diagnostics?.record("ROOM_PEER_CONNECTED", { slot: this.slotFromId(peerId) });
    });
    connection.on("data", message => this.handleControlMessage(peerId, connection, message));
    connection.on("close", () => {
      if (this.connections.get(peerId) === connection) this.removeParticipant(peerId);
    });
    connection.on("error", error => this.diagnostics?.record("ROOM_DATA_ERROR", { message: error?.message || "Canal de dados indisponível" }));
    if (!outgoing && connection.open) this.sendPresence(connection);
  }

  slotFromId(peerId) {
    const prefix = this.roomId + "-";
    const value = String(peerId);
    if (!value.startsWith(prefix)) return -1;
    const suffix = value.slice(prefix.length);
    if (!/^[0-2]$/.test(suffix)) return -1;
    return Number(suffix);
  }

  sendPresence(connection) {
    if (!connection.open) return;
    connection.send({
      type: "presence",
      slot: this.slot,
      label: this.label,
      broadcasting: Boolean(this.localStream)
    });
  }

  handleControlMessage(peerId, connection, message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "presence") {
      const slot = this.slotFromId(peerId);
      if (slot < 0 || slot === this.slot) return;
      this.participants.set(peerId, {
        peerId, slot, label: String(message.label || "Participante " + (slot + 1)).slice(0, 32),
        broadcasting: Boolean(message.broadcasting), local: false
      });
      this.emitParticipants();
      if (this.localStream || message.broadcasting) this.ensureMediaCall(peerId);
      this.refreshSenderBudgets();
      this.diagnostics?.record("ROOM_PARTICIPANT_PRESENT", { slot, broadcasting: Boolean(message.broadcasting) });
    } else if (message.type === "broadcast-state") {
      const participant = this.participants.get(peerId);
      if (participant) {
        participant.broadcasting = Boolean(message.broadcasting);
        this.emitParticipants();
        if (this.slot < this.slotFromId(peerId)) {
          if (this.localStream || message.broadcasting) this.ensureMediaCall(peerId, true);
          else this.closeMediaCall(peerId);
        }
        if (!message.broadcasting) this.onStreamEnded(peerId);
      }
    } else if (message.type === "leave") {
      this.removeParticipant(peerId);
    }
  }

  emitParticipants() {
    this.onParticipants([...this.participants.values()].sort((a, b) => a.slot - b.slot));
  }

  ensureMediaCall(peerId, replace = false) {
    if (!this.peer || this.closed || !this.peer.open || this.peer.disconnected || this.peer.destroyed || this.slot >= this.slotFromId(peerId)) return;
    if (this.outgoingCalls.has(peerId) && !replace) return;
    if (this.outgoingCalls.has(peerId)) {
      this.cleanupDummyMedia(peerId);
      this.outgoingCalls.get(peerId).close();
    }
    let outgoingStream;
    try {
      outgoingStream = this.createNegotiationStream(peerId);
    } catch (error) {
      this.onStatus(error?.message || "Não foi possível preparar a conexão de mídia neste navegador.", "error");
      this.diagnostics?.record("ROOM_MEDIA_NEGOTIATION_UNAVAILABLE", { message: error?.message || "Falha ao preparar mídia" });
      return;
    }
    let call;
    try {
      call = this.peer.call(peerId, outgoingStream, {
        metadata: { room: true, roomSlot: this.slot, receiveOnly: !this.localStream }
      });
    } catch (error) {
      this.cleanupDummyMedia(peerId);
      this.onStatus(error?.message || "Não foi possível negociar a mídia com um participante.", "error");
      return;
    }
    if (!call) {
      this.cleanupDummyMedia(peerId);
      this.onStatus("Não foi possível negociar a mídia com um participante.", "error");
      return;
    }
    this.attachOutgoingCall(peerId, call);
    this.scheduleSenderPolicy(call);
  }

  scheduleSenderPolicy(call) {
    let attempts = 0;
    const apply = () => {
      if (this.closed || !this.localStream) return;
      const senders = call.peerConnection?.getSenders?.().filter(sender => sender.track?.kind === "video") || [];
      if (!senders.length && attempts++ < 10) {
        setTimeout(apply, 100);
        return;
      }
      const track = this.localStream.getVideoTracks()[0];
      const width = track?.getSettings?.().width || 1920;
      const recipients = Math.max(1, this.participants.size - 1);
      for (const sender of senders) {
        applyDirectVideoSenderPolicy(sender, { width, recipients }).then(applied => {
          if (applied) this.diagnostics?.record("ROOM_VIDEO_SENDER_TUNED", {
            width, recipients, maxBitratePerPeer: Math.floor((width >= 1600 ? 12000000 : 8000000) / recipients), maxFramerate: 60
          });
        }).catch(error => this.diagnostics?.record("ROOM_VIDEO_SENDER_POLICY_FAILED", {
          message: error?.message || "Falha ao ajustar o encoder"
        }));
      }
    };
    setTimeout(apply, 0);
  }

  refreshSenderBudgets() {
    if (!this.localStream) return;
    for (const call of this.outgoingCalls.values()) this.scheduleSenderPolicy(call);
    for (const call of this.incomingCalls.values()) this.scheduleSenderPolicy(call);
  }

  createNegotiationStream(peerId) {
    const tracks = this.localStream ? [...this.localStream.getTracks()] : [];
    const dummyTracks = [];
    let dummyAudioContext = null;
    if (!this.localStream) {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      canvas.getContext("2d")?.fillRect(0, 0, 2, 2);
      if (typeof canvas.captureStream !== "function") {
        throw new Error("Este navegador não oferece o recurso necessário para receber vídeo.");
      }
      dummyTracks.push(...canvas.captureStream(1).getVideoTracks());
    }
    if (!tracks.some(track => track.kind === "audio")) {
      const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (AudioContextClass) {
        dummyAudioContext = new AudioContextClass();
        const oscillator = dummyAudioContext.createOscillator();
        const gain = dummyAudioContext.createGain();
        const destination = dummyAudioContext.createMediaStreamDestination();
        gain.gain.value = 0;
        oscillator.connect(gain).connect(destination);
        oscillator.start();
        dummyTracks.push(...destination.stream.getAudioTracks());
      }
    }
    const dummyStream = new MediaStream(dummyTracks);
    this.dummyStreams.set(peerId, dummyStream);
    if (dummyAudioContext) this.dummyAudioContexts.set(dummyStream, dummyAudioContext);
    return new MediaStream([...tracks, ...dummyTracks]);
  }

  cleanupDummyMedia(peerId, expectedStream = null) {
    const dummyStream = this.dummyStreams.get(peerId);
    if (!dummyStream || (expectedStream && dummyStream !== expectedStream)) return;
    dummyStream.getTracks().forEach(track => track.stop());
    this.dummyStreams.delete(peerId);
    const context = this.dummyAudioContexts.get(dummyStream);
    if (context && context.state !== "closed") context.close().catch(() => {});
    this.dummyAudioContexts.delete(dummyStream);
  }

  closeMediaCall(peerId) {
    this.cleanupDummyMedia(peerId);
    this.outgoingCalls.get(peerId)?.close();
    this.incomingCalls.get(peerId)?.close();
    this.outgoingCalls.delete(peerId);
    this.incomingCalls.delete(peerId);
    this.onStreamEnded(peerId);
  }

  attachOutgoingCall(peerId, call) {
    this.outgoingCalls.set(peerId, call);
    const callDummyStream = this.dummyStreams.get(peerId);
    call.on("stream", stream => {
      if (!stream.getTracks().length || !this.participants.get(peerId)?.broadcasting) return;
      this.diagnostics?.record("ROOM_REMOTE_STREAM_RECEIVED", { slot: this.slotFromId(peerId) });
      this.onStream(peerId, stream);
    });
    call.on("close", () => {
      if (this.outgoingCalls.get(peerId) === call) this.outgoingCalls.delete(peerId);
      if (callDummyStream) this.cleanupDummyMedia(peerId, callDummyStream);
      this.onStreamEnded(peerId);
    });
    call.on("error", error => this.diagnostics?.record("ROOM_OUTGOING_CALL_ERROR", { message: error?.message || "Erro ao receber mídia" }));
  }

  handleIncomingCall(call) {
    const peerId = call.peer;
    const remoteSlot = this.slotFromId(peerId);
    if (!this.peer?.open || this.peer.disconnected || remoteSlot < 0 || remoteSlot === this.slot || this.slot < remoteSlot) {
      call.close();
      return;
    }
    const previous = this.incomingCalls.get(peerId);
    if (previous) previous.close();
    this.incomingCalls.set(peerId, call);
    try {
      call.answer(this.localStream || undefined);
    } catch (error) {
      this.incomingCalls.delete(peerId);
      call.close();
      this.diagnostics?.record("ROOM_ANSWER_FAILED", { message: error?.message || "Falha ao responder mídia" });
      return;
    }
    this.scheduleSenderPolicy(call);
    call.on("stream", stream => {
      if (call.metadata?.receiveOnly || !stream.getTracks().length) return;
      this.diagnostics?.record("ROOM_REMOTE_STREAM_RECEIVED", { slot: this.slotFromId(peerId) });
      this.onStream(peerId, stream);
    });
    call.on("close", () => {
      if (this.incomingCalls.get(peerId) === call) this.incomingCalls.delete(peerId);
      this.onStreamEnded(peerId);
    });
    call.on("error", error => this.diagnostics?.record("ROOM_INCOMING_CALL_ERROR", { message: error?.message || "Erro na chamada recebida" }));
  }

  async startBroadcast(stream) {
    if (!this.peer || this.closed) throw new Error("Entre na sala antes de iniciar uma transmissão.");
    if (!stream?.getVideoTracks?.().length) throw new Error("Nenhuma tela ou janela foi selecionada.");
    this.localStream = stream;
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack?.applyConstraints) {
      try {
        await videoTrack.applyConstraints({ frameRate: { ideal: 60, max: 60 } });
      } catch (error) {
        this.diagnostics?.record("CAPTURE_60FPS_CONSTRAINT_REJECTED", { message: error?.message || "60 FPS indisponível" });
      }
    }
    const captureSettings = videoTrack?.getSettings?.() || {};
    this.diagnostics?.record("CAPTURE_ACTUAL_SETTINGS", {
      width: captureSettings.width || null, height: captureSettings.height || null,
      frameRate: captureSettings.frameRate || null
    });
    this.captureLoadController = new CaptureLoadController(60);
    this.captureAdaptationUnavailable = false;
    this.captureAdjustmentPending = false;
    const local = this.participants.get(this.peer.id);
    if (local) local.broadcasting = true;
    this.emitParticipants();
    for (const connection of this.connections.values()) {
      if (connection.open) {
        try { connection.send({ type: "broadcast-state", broadcasting: true }); }
        catch (error) { this.diagnostics?.record("ROOM_STATE_SEND_FAILED", { message: error?.message || "Falha ao atualizar presença" }); }
      }
    }
    for (const peerId of this.participants.keys()) {
      if (peerId !== this.peer.id) this.ensureMediaCall(peerId, true);
    }
    this.refreshSenderBudgets();
    this.diagnostics?.record("ROOM_BROADCAST_STARTED", { recipients: this.connections.size });
    this.onStatus("Sua tela está sendo compartilhada com a sala.", "success");
  }

  async stopBroadcast() {
    const stream = this.localStream;
    this.localStream = null;
    this.captureLoadController = new CaptureLoadController(60);
    this.captureAdjustmentPending = false;
    stream?.getTracks().forEach(track => track.stop());
    for (const call of this.outgoingCalls.values()) call.close();
    this.outgoingCalls.clear();
    for (const peerId of [...this.dummyStreams.keys()]) this.cleanupDummyMedia(peerId);
    this.dummyStreams.clear();
    const local = this.peer && this.participants.get(this.peer.id);
    if (local) local.broadcasting = false;
    for (const connection of this.connections.values()) {
      if (connection.open) {
        try { connection.send({ type: "broadcast-state", broadcasting: false }); }
        catch (error) { this.diagnostics?.record("ROOM_STATE_SEND_FAILED", { message: error?.message || "Falha ao atualizar presença" }); }
      }
    }
    for (const [peerId, participant] of this.participants) {
      if (peerId === this.peer?.id || this.slot >= participant.slot) continue;
      if (participant.broadcasting) this.ensureMediaCall(peerId, true);
      else this.closeMediaCall(peerId);
    }
    this.emitParticipants();
    this.diagnostics?.record("ROOM_BROADCAST_STOPPED");
    this.onStatus("Sua transmissão foi encerrada. Você continua na sala.", "success");
  }

  removeParticipant(peerId) {
    this.cleanupDummyMedia(peerId);
    this.connections.delete(peerId);
    this.participants.delete(peerId);
    this.incomingCalls.get(peerId)?.close();
    this.outgoingCalls.get(peerId)?.close();
    this.incomingCalls.delete(peerId);
    this.outgoingCalls.delete(peerId);
    this.previousStats.delete(peerId);
    this.refreshSenderBudgets();
    this.onStreamEnded(peerId);
    this.emitParticipants();
    this.diagnostics?.record("ROOM_PARTICIPANT_LEFT", { slot: this.slotFromId(peerId) });
  }

  startStats() {
    clearInterval(this.statsTimer);
    this.statsTimer = setInterval(() => this.sampleStats(), 2500);
  }

  async sampleStats() {
    const calls = [...this.incomingCalls.values(), ...this.outgoingCalls.values()];
    let captureObservation = null;
    for (const call of calls) {
      const pc = call.peerConnection;
      if (!pc || pc.connectionState === "closed") continue;
      try {
        const report = await pc.getStats();
        const route = getSelectedCandidateRoute(report);
        if (route) {
          const routeSignature = [route.localCandidateType, route.remoteCandidateType, route.protocol].join("/");
          if (this.routeStates.get(call) !== routeSignature) {
            this.routeStates.set(call, routeSignature);
            if (route.isRelay) {
              this.diagnostics?.record("ROOM_RELAY_ROUTE_BLOCKED", {
                slot: this.slotFromId(call.peer),
                localCandidateType: route.localCandidateType,
                remoteCandidateType: route.remoteCandidateType
              });
              this.onStatus("Uma rota de retransmissão foi detectada e bloqueada. O S.A.R.A.S. Next aceita somente conexões diretas; esta rede pode não permitir P2P.", "error");
              call.close();
              continue;
            }
            this.diagnostics?.record("ROOM_DIRECT_ROUTE_SELECTED", {
              slot: this.slotFromId(call.peer),
              localCandidateType: route.localCandidateType,
              remoteCandidateType: route.remoteCandidateType,
              protocol: route.protocol
            });
          }
        }
        let video = null, pair = null;
        report.forEach(stat => {
          if ((stat.type === "inbound-rtp" || stat.type === "outbound-rtp") &&
              (stat.kind === "video" || stat.mediaType === "video") && !stat.isRemote &&
              (stat.frameWidth == null || stat.frameWidth >= 64) &&
              (stat.frameHeight == null || stat.frameHeight >= 64)) video = stat;
          if (stat.type === "candidate-pair" && (stat.selected || stat.nominated && stat.state === "succeeded")) pair = stat;
        });
        if (!video) continue;
        const previous = this.previousStats.get(video.id);
        const elapsed = previous ? (video.timestamp - previous.timestamp) / 1000 : 0;
        const frameField = video.type === "inbound-rtp" ? "framesDecoded" : "framesEncoded";
        const fps = previous && elapsed > 0 ? Math.max(0, (video[frameField] - previous[frameField]) / elapsed) : null;
        const encodeMs = video.type === "outbound-rtp" && previous &&
          Number.isFinite(video.totalEncodeTime) && Number.isFinite(previous.totalEncodeTime) &&
          video.framesEncoded > previous.framesEncoded
          ? (video.totalEncodeTime - previous.totalEncodeTime) * 1000 / (video.framesEncoded - previous.framesEncoded) : null;
        const rtt = pair?.currentRoundTripTime == null ? null : pair.currentRoundTripTime * 1000;
        this.onStats({ role: video.type === "outbound-rtp" ? "transmitter" : "viewer", fps, encodeMs, rtt, loss: null });
        this.diagnostics?.record("ROOM_VIDEO_FPS_SAMPLE", {
          role: video.type === "outbound-rtp" ? "transmitter" : "viewer",
          slot: this.slotFromId(call.peer), fps,
          reportedFps: Number.isFinite(video.framesPerSecond) ? video.framesPerSecond : null,
          width: video.frameWidth || null, height: video.frameHeight || null,
          qualityLimitationReason: video.qualityLimitationReason || null,
          targetBitrate: video.targetBitrate || null
        });
        if (video.type === "outbound-rtp") {
          const observation = {
            qualityLimitationReason: video.qualityLimitationReason || "none",
            encodeMs,
            fps: Number.isFinite(video.framesPerSecond) ? video.framesPerSecond : fps
          };
          const observationIsCpuLimited = observation.qualityLimitationReason === "cpu";
          const currentIsCpuLimited = captureObservation?.qualityLimitationReason === "cpu";
          if (!captureObservation ||
              (observationIsCpuLimited && !currentIsCpuLimited) ||
              (observationIsCpuLimited === currentIsCpuLimited &&
               Number.isFinite(observation.encodeMs) &&
               observation.encodeMs > (captureObservation.encodeMs ?? -1))) {
            captureObservation = observation;
          }
        }
        this.previousStats.set(video.id, video);
      } catch (error) {
        this.diagnostics?.record("ROOM_STATS_FAILED", { message: error?.message || "Falha ao consultar estatísticas" });
      }
    }
    if (captureObservation) await this.updateCaptureLoad(captureObservation);
  }

  async updateCaptureLoad(observation) {
    if (!this.localStream || this.captureAdjustmentPending || this.captureAdaptationUnavailable) return;
    const targetFps = this.captureLoadController.observe(observation);
    if (!targetFps) return;
    const track = this.localStream.getVideoTracks()[0];
    if (!track || track.readyState !== "live" || typeof track.applyConstraints !== "function") {
      this.captureAdaptationUnavailable = true;
      this.diagnostics?.record("CAPTURE_FPS_ADAPTATION_UNAVAILABLE");
      return;
    }
    const previousFps = track.getSettings?.().frameRate ?? this.captureLoadController.currentFps;
    this.captureAdjustmentPending = true;
    try {
      await track.applyConstraints({ frameRate: { ideal: targetFps, max: targetFps } });
      const actualFps = track.getSettings?.().frameRate ?? targetFps;
      this.diagnostics?.record("CAPTURE_FPS_ADAPTED", {
        from: previousFps, target: targetFps, actual: actualFps,
        reason: observation.qualityLimitationReason || "encode-time"
      });
      this.onStatus(
        actualFps < 60
          ? "Carga alta de codificação detectada. A captura foi ajustada para " + Math.round(actualFps) + " FPS para aliviar o jogo."
          : "Desempenho estabilizado. A captura voltou para 60 FPS.",
        actualFps < 60 ? "warning" : "success"
      );
    } catch (error) {
      this.captureLoadController.currentFps = previousFps;
      this.captureLoadController.reset();
      this.diagnostics?.record("CAPTURE_FPS_ADAPTATION_FAILED", {
        target: targetFps, message: error?.message || "O navegador recusou o ajuste de FPS"
      });
    } finally {
      this.captureAdjustmentPending = false;
    }
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.statsTimer);
    clearInterval(this.discoveryTimer);
    clearTimeout(this.signalingReconnectTimer);
    this.signalingReconnectTimer = null;
    this.signalingReconnectInFlight = false;
    await this.stopBroadcast();
    for (const connection of this.connections.values()) {
      try { if (connection.open) connection.send({ type: "leave" }); } catch {}
      try { connection.close(); } catch {}
    }
    for (const call of this.incomingCalls.values()) call.close();
    for (const call of this.outgoingCalls.values()) call.close();
    this.peer?.destroy();
    this.connections.clear();
    this.participants.clear();
    this.incomingCalls.clear();
    this.outgoingCalls.clear();
    this.dummyStreams.clear();
    this.dummyAudioContexts.clear();
    this.previousStats.clear();
    this.peer = null;
    this.emitParticipants();
    this.diagnostics?.record("ROOM_LEFT");
  }
}
