# Plano de testes

## Fase 0 — CI
- [ ] Instalação limpa, testes unitários, sintaxe e build.
- [ ] HTTPS/PWA e atualização do service worker.

## Fase 1 — Dois desktops
- [ ] Código de sala igual nos dois dispositivos.
- [ ] PeerJS do transmissor abre.
- [ ] Espectador solicita entrada; host recebe a solicitação.
- [ ] Recusa impede mídia; aprovação inicia áudio/vídeo.
- [ ] Encerrar limpa conexões e tracks.

## Fase 2 — Hardware/FPS
Executar no Ryzen 7 5700X + RX 6700 XT e no PC com RTX 4070:
- [ ] 1080p60 em janela e em jogo.
- [ ] 720p60 e 1080p30.
- [ ] Comparar FPS capturado, codificado, recebido e decodificado.
- [ ] Medir encode ms/frame, RTT, jitter, perda e freezes.
- [ ] Identificar codec/encoder se o navegador expuser.

## Fase 3 — Vários espectadores
- [ ] Um, dois e depois três ou mais espectadores.
- [ ] Observar upload agregado e estabilidade.
- [ ] Confirmar que espectadores não retransmitem.

## Fase 4 — Android
- [ ] Galaxy S23 como espectador.
- [ ] Áudio/vídeo, rotação, tela cheia e bloqueio/desbloqueio.
- [ ] Confirmar ausência de opção de transmitir no Android.

## Fase 5 — Redes
- [ ] Mesma LAN, duas redes residenciais e rede móvel.
- [ ] Registrar estado ICE/rota sem expor IPs.
- [ ] Documentar falhas NAT/firewall sem TURN.

## Critério de estabilidade
Executar pelo menos cinco minutos por cenário. Registrar métricas por fase, freezes, perda, RTT, jitter e perfil efetivo. Repetir o mesmo cenário antes/depois de otimizações.
