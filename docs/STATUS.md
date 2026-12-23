# Estado do projeto

Atualizado em 2026-12-23.

## Implementado
- Repositório independente; projeto anterior preservado.
- Interface responsiva com identidade visual roxo/preto, painéis glass e layout para desktop/mobile.
- Códigos de sala determinísticos e histórico local de salas recentes.
- Até três participantes simultâneos por sala, com reserva automática de vaga.
- Todos os participantes podem transmitir e assistir simultaneamente.
- Malha WebRTC P2P direta entre os participantes; PeerJS Cloud usado somente para sinalização.
- Política ICE centralizada com servidores exclusivamente STUN, sem URLs TURN.
- Inspeção do par ICE selecionado; rotas relay são bloqueadas, registradas e não recebem fallback.
- Grade de vídeos com prévia local e transmissões remotas.
- Android permanece watch-only.
- Captura solicita 1080p/60; para janela, solicita áudio do aplicativo via windowAudio quando o navegador/sistema suportar.
- Preferência de captura de movimento e adaptação automática 60→45→30 FPS sob pressão de codificação, com recuperação gradual.
- Diagnóstico local e métricas iniciais.
- Testes unitários para IDs, histórico e limite de participantes.
- CI e deploy automáticos pelo GitHub Actions.

## Limitações conhecidas
- O histórico de códigos fica no navegador. A sala só existe enquanto ao menos um participante estiver conectado; não há serviço de diretório persistente.
- Até três participantes no total por sala nesta versão.
- Sem TURN/SFU/retransmissão: redes com NAT simétrico, firewall restritivo ou UDP bloqueado podem impedir conexão; a aplicação não tenta contornar isso por relay.
- Cada transmissor envia seu fluxo diretamente aos outros dois participantes. O consumo de upload aumenta com o número de transmissões ativas.
- 1080p60 é solicitado, não garantido. Depende do navegador, hardware e rede.
- Áudio de aplicativo em janela depende do suporte do Chrome/Windows e da opção selecionada no seletor; a web não garante isolamento em todos os navegadores.

## Validação pendente
- CI, testes da política ICE direta e build da versão de malha.
- Deploy e abertura da URL pública.
- Teste real de duas e três máquinas transmitindo simultaneamente.
- Áudio bidirecional, reconexão e encerramento de participantes.
- Testes de rede com NAT/firewall restritivo.
- Android como espectador.
