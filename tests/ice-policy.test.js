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

test("prioriza o par selecionado sobre pares nomeados antigos", () => {
  const report = new Map([
    ["old", { type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "relay", remoteCandidateId: "remote" }],
    ["active", { type: "candidate-pair", selected: true, localCandidateId: "host", remoteCandidateId: "remote" }],
    ["relay", { type: "local-candidate", candidateType: "relay", protocol: "udp" }],
    ["host", { type: "local-candidate", candidateType: "host", protocol: "udp" }],
    ["remote", { type: "remote-candidate", candidateType: "srflx", protocol: "udp" }]
  ]);
  assert.equal(getSelectedCandidateRoute(report).localCandidateType, "host");
});

test("usa o ID do par selecionado no relatório de transporte", () => {
  const report = new Map([
    ["transport", { type: "transport", selectedCandidatePairId: "active" }],
    ["active", { type: "candidate-pair", localCandidateId: "local", remoteCandidateId: "remote" }],
    ["local", { type: "local-candidate", candidateType: "prflx", protocol: "udp" }],
    ["remote", { type: "remote-candidate", candidateType: "host", protocol: "udp" }]
  ]);
  assert.equal(getSelectedCandidateRoute(report).localCandidateType, "prflx");
});

test("não escolhe entre vários pares nomeados ambíguos", () => {
  const report = new Map([
    ["one", { type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "l1", remoteCandidateId: "r1" }],
    ["two", { type: "candidate-pair", nominated: true, state: "succeeded", localCandidateId: "l2", remoteCandidateId: "r2" }],
    ["l1", { type: "local-candidate", candidateType: "host" }],
    ["r1", { type: "remote-candidate", candidateType: "host" }],
    ["l2", { type: "local-candidate", candidateType: "srflx" }],
    ["r2", { type: "remote-candidate", candidateType: "srflx" }]
  ]);
  assert.equal(getSelectedCandidateRoute(report), null);
});

test("retorna null enquanto não houver par ICE selecionado", () => {
  assert.equal(getSelectedCandidateRoute(new Map()), null);
});

test("não classifica rota sem estatísticas dos dois candidatos", () => {
  const report = new Map([["pair", { type: "candidate-pair", selected: true, localCandidateId: "missing-local", remoteCandidateId: "missing-remote" }]]);
  assert.equal(getSelectedCandidateRoute(report), null);
});
