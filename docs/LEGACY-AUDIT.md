# Auditoria do projeto anterior

Repositório analisado: https://github.com/Lesxs/project-saras-caller

Auditoria somente leitura. Nenhum arquivo do projeto anterior foi modificado.

## Causa do erro ntfy
O código antigo publicava anúncios diretamente do navegador usando `fetch(https://ntfy.sh/<topic>, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(...) })` e recebia anúncios via EventSource.

A documentação oficial do ntfy diz que `ntfy.sh` bloqueia publicações originadas de páginas web externas, rejeitando-as com HTTP 403; o navegador frequentemente mostra isso como CORS. Não era apenas um cabeçalho CORS incorreto.

## Acoplamento
A sessão de mídia e o diretório de lives eram fluxos distintos. A interface podia mostrar a sinalização PeerJS pronta e, em seguida, alertar que a lista falhou. Isso confundia:
- PeerJS pronto para negociar;
- anúncio/listagem de live;
- ICE e conectividade P2P;
- mídia recebida e reproduzida.

A nova versão remove ntfy e usa código de sala para chegar ao PeerJS ID do transmissor. A sinalização permanece dependência externa gratuita, mas falhas são classificadas separadamente.

## Aproveitado
- Topologia P2P estrela.
- Aprovação manual de espectadores.
- Android watch-only.
- Captura de tela/áudio quando suportada.
- Métricas WebRTC e diagnóstico local.
- Hipótese de priorizar FPS, a validar por teste.

## Não copiar sem validação
- Diretório ntfy e publicação direta do navegador.
- Timers de reconexão antigos sem testes reproduzíveis.
- Declarações de 60 FPS estáveis sem comparação de métricas.
- Supor que mais STUN garante conectividade.

## Dependência restante
PeerJS Cloud é gratuito e faz sinalização, não retransmite mídia. É compartilhado e não garante disponibilidade. NAT simétrico e firewalls restritivos podem exigir TURN, que está fora do escopo de custo zero.
