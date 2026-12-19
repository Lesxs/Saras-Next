# Estado do projeto

Atualizado em 2026-12-19.

## Implementado na fundação
- Repositório independente; projeto anterior preservado.
- Interface web responsiva com modos transmitir/assistir.
- Código de sala determinístico; sem ntfy e sem diretório de lives.
- PeerJS Cloud para sinalização inicial.
- Topologia estrela e aprovação explícita.
- Android watch-only; não existe captura/transmissão no modo mobile.
- Captura solicita 1080p/60 e áudio de sistema quando disponível.
- Sender prefere `maintain-framerate`, teto inicial 6 Mbps e 60 FPS quando suportado.
- Métricas iniciais: FPS codificado/decodificado, encode médio, RTT e perda quando disponíveis.
- Diagnóstico local limitado e exportável.
- Testes unitários iniciais e workflows de CI/deploy.

## Não validado
- Instalação limpa, testes e build no GitHub Actions.
- Deploy Pages e URL pública.
- Desktop → desktop, Android espectador e áudio.
- RX 6700 XT / RTX 4070.
- Múltiplos espectadores, upload agregado e reconexão.
- Redes com NAT/firewall restritivo.

Código implementado não significa conexão validada. CI não substitui teste em dispositivos e redes reais.

## Publicação
- Configuração GitHub Pages confirmada pelo usuário como habilitada com Source = GitHub Actions.
- Commit de 19/12/2026 criado para disparar novamente o workflow de publicação.
- URL pública só será considerada publicada após o workflow concluir e a página responder.
