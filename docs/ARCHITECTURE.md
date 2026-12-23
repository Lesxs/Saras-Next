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
A lista ICE usa somente Cloudflare STUN e Google STUN. STUN descobre candidatos, não encaminha mídia e não substitui TURN. Nenhuma URL TURN é configurada. A política ICE fica explicitamente em `all` porque a API WebRTC não oferece um valor "direct-only": ela aceita `all` ou `relay`; como a lista contém exclusivamente STUN, não há servidor que possa produzir candidatos relay. A sessão também inspeciona o par ICE selecionado por `getStats()`. Se um candidato local ou remoto aparecer como `relay`, a chamada é encerrada, o evento `ROOM_RELAY_ROUTE_BLOCKED` é registrado e não há fallback. Rotas diretas registram somente o tipo de candidato e protocolo, nunca endereços IP.

PeerJS Cloud permanece como sinalização gratuita para descoberta e troca de informações de negociação; não transporta vídeo ou áudio. Portanto, não existe servidor de mídia/retransmissão, mas ainda existe um serviço de sinalização. Algumas redes com NAT simétrico, firewall restritivo ou UDP bloqueado não conectarão diretamente.

O limite de três participantes reduz o custo de malha e permite que cada participante transmita ao mesmo tempo. Não é garantia de 1080p60 em qualquer PC ou rede. Se todos transmitirem em 6 Mbps por par, cada computador poderá enviar até aproximadamente 12 Mbps, sem contar overhead.

## FPS e captura
A captura solicita 1920×1080 a 60 FPS. Para janelas, usa windowAudio="window" para pedir áudio do aplicativo selecionado; systemAudio="exclude" evita oferecer áudio geral ao compartilhar monitor. O navegador pode ignorar essas preferências e a disponibilidade depende da versão do Chrome e do Windows. No Chrome 141+ há suporte à preferência de áudio da janela; em Windows 11 compatível, o usuário deve marcar a opção de compartilhar áudio do aplicativo. A API web não consegue provar a origem da faixa retornada.

A trilha de vídeo usa contentHint="motion". O sender mantém maintain-framerate, teto inicial de 6 Mbps e maxFramerate=60. Métricas outbound observam qualityLimitationReason e tempo médio de codificação. Se houver pressão de CPU/codificação por três amostras, a captura cai gradualmente de 60 para 45 e depois 30 FPS; após oito amostras estáveis, recupera 45 e 60 FPS. O ajuste usa applyConstraints e é registrado no diagnóstico. O navegador controla captura, encoder, congestionamento e apresentação; 60 FPS é meta, não garantia.

## Privacidade
O código da sala funciona como identificador de acesso, não como autenticação forte. Use códigos aleatórios e não os publique. Qualquer pessoa que tenha o código poderá tentar ocupar uma vaga enquanto ela estiver livre. A versão atual não tem senha, lista de bloqueio ou moderação individual.

## Persistência e disponibilidade
O histórico de códigos é armazenado no localStorage do dispositivo. A sala não permanece hospedada quando todos desconectam; os mesmos códigos recriam os mesmos identificadores de sinalização quando alguém voltar. A sinalização PeerJS depende de um serviço público gratuito de terceiros.
