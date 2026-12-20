# 🟢 Distopia Bolastica: A versão melhorada do Discord!

Canais de texto, salas de voz, **câmera** e **compartilhamento de tela** (com som), só para você e seus amigos, protegido por senha.

Para trocar o logo, substitua o arquivo `public/logo.png` por outra imagem quadrada com o mesmo nome.

O programa roda no **seu computador**. Seus amigos não instalam nada: eles só abrem um link no navegador (Chrome, Edge ou Firefox).

---

## Como colocar no ar (Windows)

**Só na primeira vez:**
1. Instale o **Node.js** (versão "LTS"): https://nodejs.org
2. Abra o `1-iniciar.bat` uma vez: ele cria o arquivo **`configuracao.json`** (feche a janela depois). Abra o `configuracao.json` no Bloco de Notas e **troque a senha**. Se quiser, mude também o nome do servidor e os canais. Salve.

**Toda vez que forem jogar:**
1. Dê dois cliques em **`1-iniciar.bat`**. Uma janela preta abre (deixe ela aberta) e o Distopia Bolastica aparece no navegador.
2. Dê dois cliques em **`2-abrir-para-amigos.bat`**. Na primeira vez ele instala uma ferramenta e pede para você abrir de novo.
3. Nessa janela vai aparecer um endereço parecido com
   `https://palavras-aleatorias.trycloudflare.com`
   **Mande esse link e a senha para seus amigos.** Pronto!

> O link muda toda vez que você abre o `2-abrir-para-amigos.bat`. Enquanto as duas janelas estiverem abertas, o servidor fica no ar. Fechou, acabou.

**Mac/Linux:** rode `sh iniciar-mac-linux.sh` (precisa do Node.js e do `cloudflared`; no Mac: `brew install cloudflared`).

---

## Como usar

- **Canais de texto** (`# geral`...): clique e converse. As mensagens ficam salvas na pasta `dados`.
- **Salas de voz** (`🔊 Sala 1`...): clique para entrar. O navegador vai pedir permissão para usar o microfone: aceite.
- No painel de baixo, à esquerda:
  - 🎤 liga e desliga o microfone
  - 📷 liga e desliga a câmera
  - 🖥️ compartilha a tela. Escolha **uma janela** (o jogo) ou a **tela inteira**. Para mandar o som do jogo, marque "Compartilhar áudio" na janela do navegador.
  - 📞 sai da sala
- **Foto de perfil:** clique no seu nome (embaixo, à esquerda) e em "Escolher foto".
- **Renomear sala:** passe o mouse sobre a sala e clique no ✏️ (ou no ✏️ ao lado do nome do canal, no topo do chat). Qualquer pessoa do grupo pode renomear.
- **Sons de pum:** tocam quando alguém entra ou sai da sua sala de voz. Para desligar só para você, clique em ⚙️ e desmarque a opção. Para trocar por outro som, coloque arquivos `entrada.mp3` e `saida.mp3` na pasta `public/sons`.
- **Figurinhas:** clique no 😜 ao lado da caixa de mensagem. Clique numa figurinha para enviar, ou em **＋ Adicionar** para transformar uma imagem sua em figurinha (GIF continua animado). Só quem adicionou consegue apagar (passe o mouse e clique no ✕). Para colocar figurinhas fixas, jogue as imagens na pasta `public/figurinhas-fixas`.
- **Bot de música:** entre numa sala de voz e use o painel 🎵 na esquerda. Cole um link do YouTube e clique em ＋: a música toca para todo mundo da sala ao mesmo tempo. Qualquer um pode pausar ⏸, pular ⏭ ou tirar músicas da fila (✕). O **volume e o 🔇 valem só para você**: quem não quiser ouvir abaixa o seu, sem afetar os outros. Se aparecer "Clique para ouvir", é só clicar (o navegador às vezes bloqueia o som automático). Alguns vídeos (principalmente clipes oficiais de gravadora) não deixam tocar fora do YouTube; esses são pulados sozinhos.
- **Modo Reels (📱):** numa sala de voz, clique no 📱, escolha Instagram ou TikTok (abre o site oficial numa aba nova: entre na sua conta lá). Volte, clique em **Começar transmissão**, escolha a **guia do Instagram/TikTok** e deixe marcado **"Compartilhar áudio da guia"**. Todo mundo da sala vê e ouve você rolando os vídeos. **Só uma pessoa por sala** pode usar por vez; para sair, clique em **Sair do Modo Reels** (ou no 📱 de novo). Funciona no Chrome ou Edge do computador.
- **Volume da transmissão:** quando alguém está transmitindo a tela ou no Modo Reels, aparece um 🔊 com uma barra no canto da transmissão. Ele muda o volume **só para você**; os outros continuam ouvindo normal.
- **Jogos (🎮):** numa sala de voz, clique no 🎮 e escolha o jogo. Ele abre para todo mundo da sala, no lugar das câmeras (a voz continua). Use **Tela cheia** para jogar melhor, **Ver câmeras** para esconder o jogo só para você, e **Fechar jogo** para encerrar para todos.
  - **🕵️ Bola Detetive** (4+ pessoas): dois times, Verde e Roxo, com 24 cartas na mesa. Cada time tem um **detetive-chefe**, que vê o segredo de todas as cartas e dá uma **dica de uma palavra + um número**, e **investigadores**, que tentam achar as **provas** do próprio time (clique 1x para marcar, 2x para revelar). Carta **inocente** passa a vez, **⭐ coringa** dá +1 chute e a **💣 Bomba de Gosma** faz o time perder na hora. Cada vez tem **tempo** (Rápido, Normal ou Sem pressa, escolhido antes de começar): se o chefe não der a dica ou os investigadores não terminarem a tempo, a vez passa. As palavras ficam em `jogos/palavras-lista.js`, dá para adicionar mais.
  - **⚽ Fut dos Bola** (2+ pessoas): futebol por turnos. Arraste a partir dos seus bonecos para mirar (seta maior = chute mais forte). Todo mundo mira ao mesmo tempo, sem ver a mira do adversário, e clica em **Pronto**. Aí a jogada acontece com física de verdade. Primeiro a fazer 3 gols vence. Os bonecos usam a foto de perfil de cada um.
  - **🏎️ Bola Kart** (1 a 8 pilotos): corrida 3D de 3 voltas. **↑/W** acelera, **↓/S** freia e dá ré, **←→/AD** vira, **Espaço** usa o item, **R** volta para a pista. Pegue as caixas **?** para ganhar ⚡ turbo ou 🟢 gosma (jogue atrás de você para os outros escorregarem). As faixas laranjas no chão dão turbo.
- ⚙️ (perto do seu nome): escolhe qual microfone e qual câmera usar.
- **Clique duas vezes** num vídeo para ver em tela cheia.
- A borda verde mostra quem está falando.

---

## Dicas e limites

- **Quantas pessoas?** O vídeo vai direto de um amigo para o outro, sem passar por servidor. Isso funciona muito bem para **até 5 ou 6 pessoas** com câmera ligada ao mesmo tempo. Só voz aguenta mais gente.
- **Som da tela:** o navegador só manda som quando você compartilha uma **guia** (marque "Compartilhar áudio da guia") ou a **tela inteira** (marque "Compartilhar áudio do sistema", só no Windows). Compartilhando uma **janela** sozinha (ex.: só o jogo), o Chrome não pega o som: para jogo com som, compartilhe a tela inteira. Se começar sem som, o Distopia avisa.
- **Jogos em tela cheia:** se a tela compartilhada ficar preta, coloque o jogo em modo **"janela sem bordas"** (borderless) ou compartilhe a tela inteira.
- **Eco no som da tela:** ao compartilhar a tela inteira com áudio do sistema, seus amigos podem ouvir a própria voz de volta. Prefira compartilhar só a **janela do jogo**.
- **Celular:** dá para entrar, conversar, falar e ver as telas, mas a maioria dos celulares não deixa compartilhar a tela pelo navegador.
- **Seu PC precisa ficar ligado** enquanto vocês usam.

### Algum amigo entra na sala, mas não vê nem ouve ninguém?
Algumas internets (geralmente a 4G ou redes de faculdade e empresa) bloqueiam a conexão direta. A solução é um servidor **TURN**, que repassa o vídeo:
1. Crie uma conta grátis num serviço de TURN (por exemplo, o Open Relay da Metered: https://www.metered.ca/tools/openrelay/ ). Ele te dá um endereço, um usuário e uma senha.
2. Coloque esses dados no `configuracao.json`, na parte `"turn"`:
   ```json
   "turn": {
     "urls": "turn:endereco-que-eles-derem:443",
     "username": "seu-usuario",
     "credential": "sua-senha"
   }
   ```
3. Feche e abra o `1-iniciar.bat` de novo.

---

## Segurança

- Qualquer pessoa com o link **e a senha** entra. Use uma senha boa e só passe para quem você confia.
- Errou a senha 5 vezes, o endereço fica bloqueado por 5 minutos.
- As mensagens, fotos de perfil e nomes das salas ficam só no seu computador, na pasta `dados`. Para apagar o histórico, apague esse arquivo com o servidor fechado.
- Voz, câmera e tela vão criptografadas, direto entre vocês (padrão WebRTC). Nada é gravado.

---

## Sobre este repositório

O `configuracao.json` (que tem a senha), a pasta `dados` (mensagens, fotos de perfil e figurinhas enviadas) e a pasta `node_modules` **não vão para o GitHub**: estão no `.gitignore`. Cada pessoa que baixar cria o próprio `configuracao.json` a partir do `configuracao.exemplo.json`.
