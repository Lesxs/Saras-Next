import "./app.css";
import { roomPeerId, normalizeRoomCode } from "./core/room-id.js";
import { Diagnostics } from "./core/diagnostics.js";
import { PeerSession } from "./core/peer-session.js";
import { readSavedRooms, saveRoomCode, removeSavedRoom } from "./core/room-storage.js";

const $ = id => document.getElementById(id);
const diagnostics = new Diagnostics();
let session = null, localStream = null;

function status(message, state = "idle") {
  $("status-text").textContent = message;
  $("status-indicator").className = "status-indicator" + (state === "success" ? " ok" : state === "error" ? " bad" : "");
  diagnostics.record("UI_STATUS", { state, message });
}
function renderSavedRooms() {
  const list = $("saved-rooms");
  if (!list) return;
  list.replaceChildren();
  const rooms = readSavedRooms();
  $("saved-empty")?.classList.toggle("hidden", rooms.length > 0);
  for (const room of rooms) {
    const item = document.createElement("div");
    item.className = "saved-room";
    const use = document.createElement("button");
    use.type = "button";
    use.className = "saved-room-open";
    use.textContent = room.code;
    use.addEventListener("click", () => {
      $("host-room").value = room.code;
      $("watch-room").value = room.code;
      status("Código carregado. Escolha transmitir ou assistir.");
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
const ANDROID_WATCH_ONLY = /Android/i.test(navigator.userAgent);
if (ANDROID_WATCH_ONLY) {
  $("tab-transmit").classList.add("hidden");
  setMode("watch");
}

function updateMetrics(data) {
  $("metrics").classList.remove("hidden");
  $("metrics-role").textContent = data.role === "transmitter" ? "ENVIO" : "RECEPÇÃO";
  $("metric-fps").textContent = data.fps == null ? "—" : data.fps.toFixed(1);
  $("metric-encode").textContent = data.encodeMs == null ? "—" : data.encodeMs.toFixed(1) + " ms";
  $("metric-rtt").textContent = data.rtt == null ? "—" : data.rtt.toFixed(0) + " ms";
  $("metric-loss").textContent = data.loss == null ? "—" : data.loss.toFixed(2) + "%";
}
function makeSession() {
  return new PeerSession({ diagnostics, onStatus: status, onViewerRequest: addViewerRequest, onStream: attachRemoteStream, onStats: updateMetrics });
}
function addViewerRequest({ peerId, label }) {
  if (document.querySelector(`[data-peer="${CSS.escape(peerId)}"]`)) return;
  $("viewer-requests").classList.remove("hidden");
  const item = document.createElement("div"); item.className = "request"; item.dataset.peer = peerId;
  const name = document.createElement("span"); name.textContent = label;
  const actions = document.createElement("div"); actions.className = "request-actions";
  const accept = document.createElement("button"); accept.className = "accept"; accept.textContent = "Aceitar";
  accept.addEventListener("click", () => { session?.acceptViewer(peerId); item.remove(); refreshViewerCount(); });
  const reject = document.createElement("button"); reject.textContent = "Recusar";
  reject.addEventListener("click", () => { session?.rejectViewer(peerId); item.remove(); refreshViewerCount(); });
  actions.append(accept, reject); item.append(name, actions); $("request-list").append(item); refreshViewerCount();
  status("Um espectador está solicitando entrada.", "loading");
}
function refreshViewerCount() {
  const count = $("request-list").children.length;
  $("viewer-count").textContent = String(count);
  $("viewer-requests").classList.toggle("hidden", count === 0);
}
async function stopMediaOnly() {
  localStream?.getTracks().forEach(track => track.stop()); localStream = null;
  $("local-preview").srcObject = null; $("preview-wrap").classList.add("hidden");
}
async function startHost() {
  const code = normalizeRoomCode($("host-room").value);
  if (code.length < 6) return status("Informe um código de sala com pelo menos 6 caracteres.", "error");
  rememberRoom(code);
  if (!navigator.mediaDevices?.getDisplayMedia) return status("Captura indisponível. Abra por HTTPS em um navegador compatível.", "error");
  $("start-host").disabled = true;
  try {
    status("Aguardando você selecionar a tela ou janela…", "loading");
    localStream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60, max: 60 } }, audio: true
    });
    $("local-preview").srcObject = localStream; $("preview-wrap").classList.remove("hidden");
    const track = localStream.getVideoTracks()[0];
    track?.addEventListener("ended", stopHost, { once: true });
    const settings = track?.getSettings?.() || {};
    diagnostics.record("CAPTURE_STARTED", { width: settings.width || null, height: settings.height || null, frameRate: settings.frameRate || null, audioTracks: localStream.getAudioTracks().length });
    status("Conectando à sinalização PeerJS gratuita…", "loading");
    const roomId = await roomPeerId(code);
    session = makeSession();
    await session.startHost(roomId, localStream);
    $("host-room").value = code; $("host-room").readOnly = true;
    $("start-host").classList.add("hidden"); $("stop-host").classList.remove("hidden"); $("copy-room").classList.remove("hidden");
    status("Transmissão pronta. Aguardando solicitações para assistir.", "success");
  } catch (error) {
    diagnostics.record("HOST_START_FAILED", { name: error?.name || "Error", message: error?.message || "Falha ao iniciar" });
    await session?.close(); session = null; await stopMediaOnly();
    status(error?.message || "Não foi possível iniciar a transmissão.", "error");
    $("start-host").disabled = false;
  }
}
async function stopHost() {
  $("stop-host").disabled = true;
  await session?.close(); session = null; await stopMediaOnly();
  $("host-room").readOnly = false; $("start-host").classList.remove("hidden"); $("start-host").disabled = false;
  $("stop-host").classList.add("hidden"); $("stop-host").disabled = false; $("copy-room").classList.add("hidden");
  $("request-list").replaceChildren(); refreshViewerCount(); $("metrics").classList.add("hidden");
  diagnostics.record("HOST_STOPPED"); status("Transmissão encerrada.");
}
async function joinRoom() {
  const code = normalizeRoomCode($("watch-room").value);
  if (code.length < 6) return status("Digite o código da sala com pelo menos 6 caracteres.", "error");
  rememberRoom(code);
  $("join-room").disabled = true;
  try {
    status("Conectando à sinalização e localizando a sala…", "loading");
    session = makeSession();
    await session.joinRoom(await roomPeerId(code), "Espectador");
    $("join-room").classList.add("hidden"); $("leave-room").classList.remove("hidden");
    status("Solicitação enviada. Aguardando aprovação do transmissor…", "loading");
  } catch (error) {
    diagnostics.record("VIEWER_JOIN_FAILED", { name: error?.name || "Error", message: error?.message || "Falha ao entrar" });
    await session?.close(); session = null; $("join-room").disabled = false;
    status(error?.message || "Não foi possível entrar na sala.", "error");
  }
}
function attachRemoteStream(stream) {
  $("remote-video").srcObject = stream; $("viewer-wrap").classList.remove("hidden");
  $("remote-video").play().catch(() => { $("playback-hint").textContent = "Toque no vídeo para iniciar a reprodução. O navegador pode bloquear autoplay com áudio."; });
}
async function leaveRoom() {
  await session?.close(); session = null; $("remote-video").srcObject = null; $("viewer-wrap").classList.add("hidden");
  $("join-room").classList.remove("hidden"); $("join-room").disabled = false; $("leave-room").classList.add("hidden");
  $("metrics").classList.add("hidden"); diagnostics.record("VIEWER_LEFT_ROOM"); status("Você saiu da sala.");
}
$("start-host").addEventListener("click", startHost); $("stop-host").addEventListener("click", stopHost);
$("join-room").addEventListener("click", joinRoom); $("leave-room").addEventListener("click", leaveRoom);
$("generate-room").addEventListener("click", () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  $("host-room").value = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
});
$("copy-room").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("host-room").value); status("Código da sala copiado.", "success"); }
  catch { status("Não foi possível copiar. Selecione e copie o código.", "error"); }
});
$("copy-diagnostics").addEventListener("click", async () => {
  const report = diagnostics.export();
  try { await navigator.clipboard.writeText(report); status("Diagnóstico técnico copiado.", "success"); }
  catch {
    const url = URL.createObjectURL(new Blob([report], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "saras-next-diagnostico.json"; link.click(); URL.revokeObjectURL(url);
  }
});
renderSavedRooms();
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register(import.meta.env.BASE_URL + "sw.js").catch(error => diagnostics.record("SERVICE_WORKER_FAILED", { message: error.message })));
}
