// Direct-only ICE policy: STUN helps discover public candidates; no TURN
// server is configured, so media cannot be relayed through a TURN service.
export const DIRECT_ICE_CONFIG = Object.freeze({
  iceServers: Object.freeze([
    Object.freeze({ urls: "stun:stun.cloudflare.com:3478" }),
    Object.freeze({ urls: "stun:stun.l.google.com:19302" }),
    Object.freeze({ urls: "stun:stun1.l.google.com:19302" })
  ]),
  // WebRTC exposes "all" or "relay" here. "all" permits host/srflx/prflx;
  // relay candidates cannot be gathered without a TURN URL in iceServers.
  iceTransportPolicy: "all",
  iceCandidatePoolSize: 4
});

export function getSelectedCandidateRoute(report) {
  if (!report || typeof report.forEach !== "function") return null;
  let selectedPair = null;
  report.forEach(stat => {
    if (stat.type === "candidate-pair" &&
        (stat.selected === true || (stat.nominated === true && stat.state === "succeeded"))) {
      selectedPair = stat;
    }
  });
  if (!selectedPair) return null;

  const local = typeof report.get === "function" ? report.get(selectedPair.localCandidateId) : null;
  const remote = typeof report.get === "function" ? report.get(selectedPair.remoteCandidateId) : null;
  if (!local || !remote) return null;
  const localCandidateType = local.candidateType || null;
  const remoteCandidateType = remote.candidateType || null;

  return {
    localCandidateType,
    remoteCandidateType,
    protocol: local?.protocol || remote?.protocol || null,
    isRelay: localCandidateType === "relay" || remoteCandidateType === "relay"
  };
}
