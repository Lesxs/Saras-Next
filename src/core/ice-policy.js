// Direct-only ICE policy: STUN discovers public candidates; no TURN URL is
// configured, so this application does not provide a media-relay fallback.
export const DIRECT_ICE_CONFIG = Object.freeze({
  iceServers: Object.freeze([
    Object.freeze({ urls: "stun:stun.cloudflare.com:3478" }),
    Object.freeze({ urls: "stun:stun.l.google.com:19302" }),
    Object.freeze({ urls: "stun:stun1.l.google.com:19302" })
  ]),
  // The WebRTC API accepts "all" or "relay", not "direct".
  // With STUN-only iceServers, our peers gather no TURN relay candidates.
  iceTransportPolicy: "all",
  iceCandidatePoolSize: 4
});

export function getSelectedCandidateRoute(report) {
  if (!report || typeof report.forEach !== "function" || typeof report.get !== "function") return null;

  let selectedPair = null;
  let selectedPairId = null;
  const nominatedPairs = [];

  report.forEach(stat => {
    if (stat.type === "transport" && stat.selectedCandidatePairId) {
      selectedPairId = stat.selectedCandidatePairId;
    }
    if (stat.type === "candidate-pair") {
      if (stat.selected === true) selectedPair = stat;
      else if (stat.nominated === true && stat.state === "succeeded") nominatedPairs.push(stat);
    }
  });

  if (selectedPairId) selectedPair = report.get(selectedPairId) || selectedPair;
  // Older engines may omit selectedCandidatePairId/selected. Only use the
  // nominated fallback when it is unambiguous; never guess among stale pairs.
  if (!selectedPair && nominatedPairs.length === 1) selectedPair = nominatedPairs[0];
  if (!selectedPair) return null;

  const local = report.get(selectedPair.localCandidateId);
  const remote = report.get(selectedPair.remoteCandidateId);
  if (!local || !remote) return null;

  const localCandidateType = local.candidateType || null;
  const remoteCandidateType = remote.candidateType || null;
  return {
    localCandidateType,
    remoteCandidateType,
    protocol: local.protocol || remote.protocol || null,
    isRelay: localCandidateType === "relay" || remoteCandidateType === "relay"
  };
}
