# S.A.R.A.S. Next

Nova implementação Web/PWA do S.A.R.A.S. Caller em topologia WebRTC P2P estrela.

> **Estado:** fundação em desenvolvimento; ainda não é uma versão validada para uso real.

## Princípios
- Um transmissor e vários espectadores; espectadores não retransmitem mídia.
- Android exclusivamente espectador.
- Mídia P2P; sem TURN, SFU, VPS ou serviço pago.
- PeerJS Cloud como sinalização gratuita provisória; mídia não passa pelo PeerJS.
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

Sem TURN, determinadas redes podem impedir conexão direta. O upload cresce com cada espectador. PeerJS Cloud é compartilhado e não garante disponibilidade.
