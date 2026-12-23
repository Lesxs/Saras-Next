# S.A.R.A.S. Next

Nova implementação Web/PWA do S.A.R.A.S. Caller com mídia WebRTC P2P direta em malha entre até três participantes.

> **Estado:** fundação em desenvolvimento; ainda não é uma versão validada para uso real.

## Princípios
- Até três participantes; cada fluxo de mídia é enviado diretamente entre os pares.
- Espectadores não retransmitem mídia.
- Android exclusivamente espectador.
- Sem TURN, SFU, VPS ou serviço pago de retransmissão de mídia.
- PeerJS Cloud é usado somente para sinalização gratuita; vídeo e áudio não passam por ele.
- ICE usa somente servidores STUN públicos; rotas relay são bloqueadas e diagnosticadas.
- Entrada por código de sala, sem diretório ntfy.
- Diagnóstico separa sinalização, ICE, codificação, rede, decodificação e reprodução.
- 60 FPS é meta condicionada ao navegador, hardware, rede e número de espectadores.

## Desenvolvimento
```bash
npm install
npm run dev
npm test
npm run check
npm run build
```

Consulte `docs/` para arquitetura, auditoria do legado, status e plano de testes.

Sem TURN, algumas redes com NAT simétrico, firewall restritivo ou UDP bloqueado não permitirão conexão direta. Nesses casos, a sessão deve falhar com diagnóstico; não há fallback por retransmissão. O upload cresce com cada participante que recebe um fluxo. PeerJS Cloud é compartilhado e não garante disponibilidade.
