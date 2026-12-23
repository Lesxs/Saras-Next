undefined

## Referências técnicas
- [W3C WebRTC specification — RTCConfiguration e iceTransportPolicy](https://www.w3.org/TR/webrtc/): a política padronizada é `all` ou `relay`; não existe um modo `direct-only` na API.
- [MDN — RTCPeerConnection constructor](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/RTCPeerConnection): documenta os valores de `iceTransportPolicy`.
- [MDN — RTCIceCandidatePairStats](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidatePairStats): descreve a identificação do par ICE atualmente selecionado em `getStats()`.
- [PeerJS FAQ](https://peerjs.com/client/faq): explica que PeerJS usa sinalização e que, depois do handshake, os dados seguem diretamente entre os navegadores, exceto quando TURN é necessário.
- [PeerJS Peer API](https://peerjs.com/client/api/peer): documenta que `config` é passado à `RTCPeerConnection`. O projeto sempre fornece explicitamente `DIRECT_ICE_CONFIG` em cada instância Peer para substituir qualquer configuração padrão da biblioteca.
