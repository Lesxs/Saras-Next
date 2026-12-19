# Arquitetura

## Topologia
Um desktop transmissor cria uma sessão PeerJS identificada por um hash estável do código da sala. Cada espectador conecta ao PeerJS ID, solicita aprovação e, após aprovação, inicia uma chamada WebRTC sem enviar mídia. O transmissor responde com seu MediaStream. Cada espectador recebe um fluxo direto e independente.

```text
                 PeerJS Cloud
                  sinalização
                      |
                 Transmissor
                  /   |   \
               WebRTC ... WebRTC
                /             \
          Desktop viewer   Android viewer
```

PeerJS ajuda os pares a trocar sinalização. Áudio/vídeo trafega diretamente quando ICE encontra uma rota P2P viável.

## Descoberta sem ntfy
Não há catálogo de transmissões nesta versão. O código compartilhado é normalizado e convertido em PeerJS ID por SHA-256. O hash não é senha. A aprovação manual é obrigatória; use códigos aleatórios com pelo menos 12 caracteres para salas privadas.

## ICE
A lista inicial usa Cloudflare STUN e Google STUN. STUN descobre candidatos, não encaminha mídia e não substitui TURN. TURN foi excluído para manter custo zero. Algumas redes com NAT simétrico, firewall ou UDP bloqueado não conectarão diretamente.

## Capacidade
Cada espectador abre uma conexão independente com o transmissor. O upload cresce aproximadamente com a soma dos bitrates enviados. O limite inicial de seis espectadores é uma proteção, não uma garantia de que qualquer PC/rede suporte seis fluxos 1080p60.

## FPS
A captura solicita 1920×1080 a 60 FPS. O sender prefere `maintain-framerate`, com teto inicial de 6 Mbps e maxFramerate 60 quando suportado. O navegador controla captura, encoder, congestionamento e apresentação. A adaptação automática será implementada após validar métricas por fase; não serão fabricados quadros nem usadas filas artificiais.
