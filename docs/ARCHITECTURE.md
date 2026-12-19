# Arquitetura

## Salas e participantes
O código normalizado é convertido por SHA-256 em um identificador estável de sala. A sala tem três vagas PeerJS determinísticas (roomId-0, roomId-1, roomId-2). Ao entrar, cada navegador tenta reservar a primeira vaga livre e procura os outros dois identificadores. O serviço PeerJS é usado somente para sinalização e descoberta dos pares.

Cada vaga representa um participante. Até três pessoas podem permanecer conectadas à mesma sala. Todos podem iniciar e encerrar a própria transmissão independentemente, sem trocar de sala. O código e o histórico de salas ficam salvos localmente no navegador; a sala em si é efêmera e fica ativa enquanto houver participantes conectados. Não existe catálogo central nem histórico de participantes em servidor.

## Topologia de mídia
A mídia usa malha P2P: cada pessoa que transmite envia seu fluxo diretamente aos outros participantes. Uma pessoa que apenas assiste solicita os fluxos ativos. Chamadas recebidas são respondidas com a transmissão local quando ela existe, permitindo envio e recepção simultâneos entre participantes.

```text
             PeerJS Cloud (sinalização)
                         |
              Sala / até 3 participantes
                /         |         \
           Pessoa A    Pessoa B    Pessoa C
             ↔───────────↔───────────↔
             WebRTC P2P direto entre pares
```

Com três transmissores ativos, cada computador pode enviar até dois fluxos e receber até dois. O upload agregado depende do bitrate por conexão e da rede. A topologia não é SFU: não há servidor retransmitindo mídia.

## ICE e limites
A lista ICE usa Cloudflare STUN e Google STUN. STUN descobre candidatos, não encaminha mídia e não substitui TURN. TURN foi excluído para manter custo zero. Algumas redes com NAT simétrico, firewall ou UDP bloqueado não conectarão diretamente.

O limite de três participantes reduz o custo de malha e permite que cada participante transmita ao mesmo tempo. Não é garantia de 1080p60 em qualquer PC ou rede. Se todos transmitirem em 6 Mbps por par, cada computador poderá enviar até aproximadamente 12 Mbps, sem contar overhead.

## FPS e captura
A captura solicita 1920×1080 a 60 FPS e áudio quando disponível. O sender prefere maintain-framerate, com teto inicial de 6 Mbps e maxFramerate=60 quando suportado. O navegador controla captura, encoder, congestionamento e apresentação. 60 FPS é uma meta, não uma garantia.

## Privacidade
O código da sala funciona como identificador de acesso, não como autenticação forte. Use códigos aleatórios e não os publique. Qualquer pessoa que tenha o código poderá tentar ocupar uma vaga enquanto ela estiver livre. A versão atual não tem senha, lista de bloqueio ou moderação individual.

## Persistência e disponibilidade
O histórico de códigos é armazenado no localStorage do dispositivo. A sala não permanece hospedada quando todos desconectam; os mesmos códigos recriam os mesmos identificadores de sinalização quando alguém voltar. A sinalização PeerJS depende de um serviço público gratuito de terceiros.
