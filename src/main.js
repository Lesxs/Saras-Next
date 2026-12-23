import "./app.css";
import { roomPeerId, normalizeRoomCode } from "./core/room-id.js";
import { Diagnostics } from "./core/diagnostics.js";
import { RoomSession } from "./core/room-session.js";
import { readSavedRooms, saveRoomCode, removeSavedRoom } from "./core/room-storage.js";

const $ = id => document.getElementById(id);
const diagnostics = new Diagnostics();
let session = null;
let localStream = null;
const remoteTiles = new Map();
const ANDROID_WATCH_ONLY = /Android/i.test(navigator.userAgent);

function status(message, state = "idle") {
  $("status-text").textContent = message;
  $("status-indicator").className = "status-indicator" + (state === "success" ? " ok" : state === "error" ? " bad" : "");
  diagnostics.record("UI_STATUS", { state, message });
}

function renderSavedRooms() {
  const list = $("saved-rooms");
  list.replaceChildren();
  const rooms = readSavedRooms();
  $("saved-empty").classList.toggle("hidden", rooms.length > 0);
  for (const room of rooms) {
    const item = document.createElement("div");
    item.className = "saved-room";
    const use = document.createElement("button");
    use.type = "button";
    use.className = "saved-room-open";
    use.textContent = room.code;
    use.addEventListener("click", () => {
      if (session) return status("Saia da sala atual antes de trocar de código.", "warning");
      $("room-code").value = room.code;
      status("Código carregado. Entre para abrir a sala.");
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "saved-room-remove";
    remove.setAttribute("aria-label", "Remover " + room.code);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      removeSavedRoom(room.code);
      renderSavedRooms();
    });
    item.append(use, remove);
    list.append(item);
  }
}

function rememberRoom(code) {
  try {
    saveRoomCode(code);
    renderSavedRooms();
  } catch (error) {
    diagnostics.record("ROOM_SAVE_FAILED", { message: error?.message || "Falha ao salvar sala" });
  }
}

function setMode(mode) {
  $("transmit-panel").classList.toggle("hidden", mode !== "transmit");
  $("watch-panel").classList.toggle("hidden", mode !== "watch");
  for (const tab of document.querySelectorAll(".tab")) {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }
}
document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));

// Permite entrar pelo teclado sem depender do clique no botão.
$("room-code").addEventListener("keydown", event => {
  if (event.key === "Enter" && !$("enter-room").classList.contains("hidden") && !$("enter-room").disabled) {
    event.preventDefault();
    enterRoom();
  }
});

if (ANDROID_WATCH_ONLY) {
  $("tab-transmit").classList.add("hidden");
  setMode("watch");
  $("start-host").classList.add("hidden");
}

function updateMetrics(data) {
  $("metrics").classList.remove("hidden");
  $("metrics-role").textContent = data.role === "transmitter" ? "ENVIO" : "RECEPÇÃO";
  $("metric-fps").textContent = data.fps == null ? "—" : data.fps.toFixed(1);
  $("metric-encode").textContent = data.encodeMs == null ? "—" : data.encodeMs.toFixed(1) + " ms";
  $("metric-rtt").textContent = data.rtt == null ? "—" : data.rtt.toFixed(0) + " ms";
  $("metric-loss").textContent = data.loss == null ? "—" : data.loss.toFixed(2) + "%";
}

function renderParticipants(participants) {
  const list = $("participants-list");
  list.replaceChildren();
  $("participant-count").textContent = participants.length + "/3";
  for (const participant of participants) {
    const item = document.createElement("div");
    item.className = "participant";
    const dot = document.createElement("i");
    dot.className = "participant-dot" + (participant.broadcasting ? " live" : "");
    const name = document.createElement("span");
    name.textContent = participant.local ? "Você" : participant.label;
    const state = document.createElement("small");
    state.textContent = participant.broadcasting ? "TRANSMITINDO" : "NA SALA";
    item.append(dot, name, state);
    list.append(item);
  }
  $("room-live").classList.toggle("hidden", !session);
}

function renderRemoteStream(peerId, stream) {
  let tile = remoteTiles.get(peerId);
  if (!tile) {
    tile = document.createElement("article");
    tile.className = "stream-tile";
    tile.dataset.peer = peerId;
    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    video.controls = true;
    const caption = document.createElement("div");
    caption.className = "stream-caption";
    caption.textContent = "Participante " + ((Number(peerId.slice(-1)) || 0) + 1);
    tile.append(video, caption);
    $("stream-grid").append(tile);
    remoteTiles.set(peerId, tile);
  }
  const video = tile.querySelector("video");
  if (video.srcObject !== stream) {
    video.srcObject = stream;
    video.play().catch(() => {});
  }
  tile.classList.remove("hidden");
}

function removeRemoteStream(peerId) {
  const tile = remoteTiles.get(peerId);
  if (!tile) return;
  tile.querySelector("video").srcObject = null;
  tile.remove();
  remoteTiles.delete(peerId);
}

function createSession() {
  return new RoomSession({
    diagnostics,
    onStatus: status,
    onParticipants: renderParticipants,
    onStream: renderRemoteStream,
    onStreamEnded: removeRemoteStream,
    onStats: updateMetrics
  });
}

async function enterRoom() {
  const code = normalizeRoomCode($("room-code").value);
  if (code.length < 6) return status("Informe um código de sala com pelo menos 6 caracteres.", "error");
  if (session) return status("Você já está conectado a uma sala.", "warning");
  $("enter-room").disabled = true;
  let next = null;
  try {
    status("Conectando e procurando uma vaga na sala…");
    next = createSession();
    await next.joinRoom(await roomPeerId(code), "Participante");
    session = next;
    $("room-code").value = code;
    $("room-code").readOnly = true;
    $("generate-room").disabled = true;
    $("enter-room").classList.add("hidden");
    $("leave-room").classList.remove("hidden");
    $("copy-room").classList.remove("hidden");
    if (!ANDROID_WATCH_ONLY) $("start-host").classList.remove("hidden");
    $("start-host").disabled = false;
    $("room-live").classList.remove("hidden");
    $("share-description").textContent = "Até três pessoas podem compartilhar a tela ao mesmo tempo. Todos os participantes podem assistir.";
    rememberRoom(code);
  } catch (error) {
    await next?.close();
    session = null;
    $("enter-room").disabled = false;
    status(error?.message || "Não foi possível entrar na sala.", "error");
  }
}

async function startBroadcast() {
  if (!session) return status("Entre na sala antes de compartilhar sua tela.", "error");
  if (!navigator.mediaDevices?.getDisplayMedia) return status("Captura indisponível. Abra o site por HTTPS em um navegador compatível.", "error");
  $("start-host").disabled = true;
  try {
    status("Selecione a janela do jogo e, no seletor do Chrome, marque também o áudio do aplicativo quando essa opção aparecer.");
    localStream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60, max: 60 } },
      audio: true,
      windowAudio: "window",
      systemAudio: "exclude"
    });
    $("local-preview").srcObject = localStream;
    $("local-preview-wrap").classList.remove("hidden");
    const track = localStream.getVideoTracks()[0];
    if (track && "contentHint" in track) track.contentHint = "motion";
    track?.addEventListener("ended", stopBroadcast, { once: true });
    const settings = track?.getSettings?.() || {};
    const audioTracks = localStream.getAudioTracks();
    diagnostics.record("CAPTURE_STARTED", {
      width: settings.width || null, height: settings.height || null,
      frameRate: settings.frameRate || null, displaySurface: settings.displaySurface || null,
      audioTracks: audioTracks.length, audioRequested: true,
      windowAudioPreference: "window", systemAudioPreference: "exclude",
      videoContentHint: track?.contentHint || null
    });
    const windowAudioMissing = settings.displaySurface === "window" && audioTracks.length === 0;
    await session.startBroadcast(localStream);
    if (windowAudioMissing) {
      status("A janela foi capturada, mas o navegador não forneceu áudio do aplicativo. Verifique o suporte do Chrome/Windows e a opção de áudio no seletor.", "warning");
    }
    $("start-host").classList.add("hidden");
    $("stop-host").classList.remove("hidden");
  } catch (error) {
    diagnostics.record("BROADCAST_START_FAILED", { name: error?.name || "Error", message: error?.message || "Falha ao iniciar" });
    localStream?.getTracks().forEach(track => track.stop());
    localStream = null;
    $("local-preview").srcObject = null;
    $("local-preview-wrap").classList.add("hidden");
    $("start-host").disabled = false;
    status(error?.message || "Não foi possível iniciar o compartilhamento.", "error");
  }
}

async function stopBroadcast() {
  if (!localStream && !session) return;
  await session?.stopBroadcast();
  localStream = null;
  $("local-preview").srcObject = null;
  $("local-preview-wrap").classList.add("hidden");
  $("start-host").classList.remove("hidden");
  $("start-host").disabled = false;
  $("stop-host").classList.add("hidden");
}

async function leaveRoom() {
  $("leave-room").disabled = true;
  await session?.close();
  session = null;
  localStream = null;
  for (const peerId of [...remoteTiles.keys()]) removeRemoteStream(peerId);
  $("local-preview").srcObject = null;
  $("local-preview-wrap").classList.add("hidden");
  $("room-live").classList.add("hidden");
  $("room-code").readOnly = false;
  $("generate-room").disabled = false;
  $("enter-room").classList.remove("hidden");
  $("enter-room").disabled = false;
  $("leave-room").classList.add("hidden");
  $("leave-room").disabled = false;
  $("copy-room").classList.add("hidden");
  if (!ANDROID_WATCH_ONLY) $("start-host").classList.remove("hidden");
  $("start-host").disabled = false;
  $("stop-host").classList.add("hidden");
  $("metrics").classList.add("hidden");
  $("participants-list").replaceChildren();
  $("participant-count").textContent = "0/3";
  diagnostics.record("ROOM_LEFT_BY_USER");
  status("Você saiu da sala.");
}

$("enter-room").addEventListener("click", enterRoom);
$("start-host").addEventListener("click", startBroadcast);
$("stop-host").addEventListener("click", stopBroadcast);
$("leave-room").addEventListener("click", leaveRoom);

$("generate-room").addEventListener("click", () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  $("room-code").value = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
});

$("copy-room").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("room-code").value);
    status("Código da sala copiado.", "success");
  } catch {
    status("Não foi possível copiar. Selecione e copie o código.", "error");
  }
});

$("copy-diagnostics").addEventListener("click", async () => {
  const report = diagnostics.export();
  try {
    await navigator.clipboard.writeText(report);
    status("Diagnóstico técnico copiado.", "success");
  } catch {
    const url = URL.createObjectURL(new Blob([report], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "saras-next-diagnostico.json";
    link.click();
    URL.revokeObjectURL(url);
  }
});

window.addEventListener("beforeunload", () => {
  if (session) session.close();
});
renderSavedRooms();
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js")
    .catch(error => diagnostics.record("SERVICE_WORKER_FAILED", { message: error.message })));
}
