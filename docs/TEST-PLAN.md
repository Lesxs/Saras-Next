# Plano de testes

## Fase 0 — CI
- [ ] Instalação limpa, testes unitários, sintaxe e build.
- [ ] HTTPS/PWA e atualização do service worker.
- [ ] Conferir atualização do site após deploy.

## Fase 1 — Sala com dois desktops
- [ ] Entrar com o mesmo código nos dois dispositivos.
- [ ] Confirmar reserva automática de vagas distintas.
- [ ] Transmitir A → B e B → A.
- [ ] Transmitir simultaneamente nos dois sentidos.
- [ ] Parar uma transmissão sem derrubar a outra.
- [ ] Sair de um dispositivo e confirmar remoção da lista.

## Fase 2 — Três participantes
- [ ] Entrar com três desktops usando o mesmo código.
- [ ] Confirmar que os três aparecem na lista.
- [ ] A, B e C transmitindo simultaneamente.
- [ ] Cada participante recebe as outras duas transmissões.
- [ ] Um participante para; os outros dois continuam.
- [ ] Uma vaga é liberada ao sair e pode ser reutilizada.
- [ ] Quarta pessoa recebe aviso de sala cheia.

## Fase 3 — Hardware/FPS
Executar no Ryzen 7 5700X + RX 6700 XT e no PC com RTX 4070:
- [ ] 1080p60 em janela e em jogo.
- [ ] No Chrome 141+ / Windows 11 compatível, compartilhar janela e marcar áudio do aplicativo; confirmar que áudio de outros apps não entra.
- [ ] Confirmar aviso quando a captura de janela retornar sem faixa de áudio.
- [ ] Sob carga de jogo, observar ajuste automático 60→45→30 FPS e recuperação gradual após estabilização.
- [ ] Comparar FPS do jogo com transmissão desligada, ligada a 60 FPS e após adaptação.
- [ ] 720p60 e 1080p30.
- [ ] Comparar FPS capturado, codificado, recebido e decodificado.
- [ ] Medir encode ms/frame, RTT, jitter, perda e freezes.
- [ ] Identificar codec/encoder se o navegador expuser.

## Fase 4 — Android
- [ ] Galaxy S23 como espectador.
- [ ] Assistir a uma transmissão e depois a duas.
- [ ] Áudio/vídeo, rotação, tela cheia e bloqueio/desbloqueio.
- [ ] Confirmar ausência de opção de transmitir no Android.

## Fase 5 — Redes
- [ ] Mesma LAN, duas redes residenciais e rede móvel.
- [ ] Registrar estado ICE/rota sem expor IPs.
- [ ] Confirmar que as rotas selecionadas usam candidatos host/srflx/prflx, nunca relay.
- [ ] Simular/validar detecção de candidato relay e confirmar encerramento da chamada sem fallback.
- [ ] Documentar falhas NAT/firewall sem TURN; a falha direta deve ser apresentada com diagnóstico claro.

## Critério de estabilidade
Executar pelo menos cinco minutos por cenário. Registrar métricas por fase, freezes, perda, RTT, jitter e perfil efetivo. Repetir o mesmo cenário antes/depois de otimizações.


## Validação de estabilidade a 60 FPS

- [ ] Medir FPS codificado e decodificado por pelo menos 10 minutos em 1080p/60 e 720p/60.
- [ ] Confirmar tempo médio de codificação abaixo de 12,5 ms em carga normal, preservando margem até 16,67 ms.
- [ ] Comparar FPS do jogo e uso de CPU/GPU com a transmissão desligada e ligada.
- [ ] Testar transmissor com um e dois espectadores; confirmar que o teto de upload é dividido entre destinos P2P.
- [ ] Confirmar que limitação de banda não força redução de FPS; observar adaptação apenas em pressão sustentada do encoder.
- [ ] Confirmar retorno gradual a 60 FPS depois que a carga cair.
- [ ] Repetir AMD RX 6700 XT ↔ NVIDIA RTX 4070 nos dois sentidos.
