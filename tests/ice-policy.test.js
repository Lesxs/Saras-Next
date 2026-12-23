import test from "node:test";
import assert from "node:assert/strict";
import { DIRECT_ICE_CONFIG, getSelectedCandidateRoute } from "../src/core/ice-policy.js";

test("configura somente servidores STUN e não configura TURN", () => {
  assert.equal(DIRECT_ICE_CONFIG.iceTransportPolicy, "all");
  assert.ok(DIRECT_ICE_CONFIG.iceServers.length >= 1);
  for (const server of DIRECT_ICE_CONFIG.iceServers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    assert.ok(urls.every(url => /^stun:/i.test(url)));
  }
});

test("identifica rota P2P host/srflx como direta", () => {
  const report = new Map([
    ["pair", { type: "candidate-pair", selected: true, localCandidateId: "local", remoteCandidateId: "remote" }],
    ["local", { type: "local-candidate", candidateType: "host", protocol: "udp" }],
    ["remote", { type: "remote-candidate", candidateType: "srflx", protocol: "udp" }]
  ]);
  assert.deepEqual(getSelectedCandidateRoute(report), {
    localCandidateType: "host",
    remoteCandidateType: "srflx",
    protocol: "udp",
    isRelay: false
  });
});

test("identifica rota relay para bloqueio", () => {
  const report = new Map([
    ["pair", { type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "local", remoteCandidateId: "remote" }],
    ["local", { type: "local-candidate", candidateType: "relay", protocol: "udp" }],
    ["remote", { type: "remote-candidate", candidateType: "host", protocol: "udp" }]
  ]);
  assert.equal(getSelectedCandidateRoute(report).isRelay, true);
});

test("retorna null enquanto não houver par ICE selecionado", () => {
  assert.equal(getSelectedCandidateRoute(new Map()), null);
});

test("não classifica rota sem estatísticas dos dois candidatos", () => {
  const report = new Map([["pair", { type: "candidate-pair", selected: true, localCandidateId: "missing-local", remoteCandidateId: "missing-remote" }]]);
  assert.equal(getSelectedCandidateRoute(report), null);
});
