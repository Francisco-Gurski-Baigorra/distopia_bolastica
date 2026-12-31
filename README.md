# Distopia Bolastica: A versão melhorada do Discord!

Canais de texto, salas de voz, **câmera**, **compartilhamento de tela com som**, bot de música, soundboard e **4 jogos** para jogar na call, só para você e seus amigos. Cada um entra com o **seu usuário e a sua senha**.

> **Quer só entrar?** [Baixe o programa para o PC](https://github.com/Francisco-Gurski-Baigorra/distopia_bolastica/raw/main/Distopia-Bolastica.exe) (Windows 10 ou 11) e cole o link que o dono do servidor te mandou.

O servidor roda no **computador do dono**. Os amigos entram pelo **programa do PC**, pelo navegador (Chrome, Edge ou Firefox) ou pelo celular, sempre com o mesmo link.

---

## Para os amigos: como entrar

### No PC, pelo programa (Windows 10 ou 11)
1. Baixe o **[Distopia-Bolastica.exe](https://github.com/Francisco-Gurski-Baigorra/distopia_bolastica/raw/main/Distopia-Bolastica.exe)** e abra o arquivo. Se o navegador disser que ele não é baixado com frequência, clique em **Manter**.
2. Se o Windows mostrar **"O Windows protegeu o computador"**, clique em **Mais informações** e depois em **Executar assim mesmo**. Ele avisa isso de todo programa caseiro, que não tem o selo pago da Microsoft.
3. **Cole o link** que o dono do servidor te mandou (é só na primeira vez) e entre com o seu usuário e a sua senha.

Depois é só usar o ícone **Distopia Bolastica** da área de trabalho. **Quando o Distopia ganha novidades, você não baixa nada de novo:** as telas e os jogos vêm do servidor. Se um dia o próprio programa mudar, ele avisa.

### No navegador ou no celular
Abra o link que o dono mandou. No celular (Chrome no Android, Safari no iPhone) é sempre assim: o programa é só para o PC.

### O que o programa tem a mais que o navegador
- **Apertar para falar com um jogo na frente:** a tecla funciona mesmo com outro programa em tela cheia.
- **Som do computador na transmissão sem repetir a call:** quem assiste ouve o jogo, mas não ouve a própria voz de volta.
- **Modo Reels numa janela ao lado**, já com o som certo, sem escolher guia.
- Fica separado das abas do navegador, com ícone próprio e uma bolinha quando chega mensagem.

---

## Para o dono: como colocar no ar (Windows)

### Com o programa (o jeito mais fácil)
1. Descompacte o zip numa pasta e abra o **`Distopia-Bolastica.exe` que está dentro dela**. Não precisa instalar o Node.js.
2. Ele se instala em alguns segundos, **liga o servidor e o link sozinho** e abre o Distopia. Se o Windows perguntar sobre a rede (Firewall), clique em **Permitir**.
3. Na primeira vez, clique em **Criar conta** e crie a sua. Se você já tinha conta, entre com ela: tudo continua lá.
4. Clique na **coroa**, no topo à esquerda, para abrir o **Painel do dono**. Copie o **link dos amigos** e mande para eles.

Da próxima vez, use o ícone **Distopia Bolastica** da área de trabalho: ele já liga tudo.

- **Fechar no X não desliga o servidor.** Ele continua ligado, com um ícone perto do relógio. Para desligar de verdade, clique com o botão direito nesse ícone e escolha **Desligar tudo e sair**.
- **O link é sempre o mesmo** (termina em `.srv.us`). Ele sai do arquivo `chave-do-link`, que fica na sua pasta de dados: não apague nem mande esse arquivo para ninguém. Se o serviço do link fixo estiver fora do ar, o painel mostra sozinho outro que funcione.
- **Painel do dono:** link, contas (criar uma senha nova para quem esqueceu, apagar), fechar o cadastro, reiniciar o servidor, ligar junto com o Windows e o registro do que está acontecendo.
- **O PC não entra em suspensão sozinho** enquanto o servidor está ligado. Desligou o PC, o Distopia sai do ar.
- (Recomendado) Quando todo mundo já tiver conta, desligue **Deixar criar conta nova** no painel. Assim, um estranho que pegar o link não consegue entrar.
- (Opcional) Para mudar o nome do servidor ou os canais, abra o **`configuracao.json`** da pasta no Bloco de Notas, mude, salve e clique em **Reiniciar o servidor** no painel.

### Sem o programa (com as janelas pretas)
O jeito antigo continua funcionando, para quem preferir ou se o programa não abrir:
1. Instale o **Node.js** (versão "LTS"): https://nodejs.org (só na primeira vez).
2. Dê dois cliques em **`1-iniciar.bat`**. Uma janela preta abre (deixe ela aberta) e o Distopia aparece no navegador.
3. Dê dois cliques em **`2-abrir-para-amigos.bat`** e espere aparecer **"PRONTO! Mande este link para os seus amigos"**.

Enquanto as janelas pretas estiverem abertas, o servidor fica no ar. Fechou, acabou. Use **um jeito de cada vez**: se o servidor já estiver aberto na janela preta, o programa usa ele e assume quando você fechar a janela.

**Outros links:** uns minutos depois pode aparecer um link **extra**, da Cloudflare (`https://palavras-aleatorias.trycloudflare.com`), que responde mais rápido mas muda toda vez. Se aparecer um que termina em `.loca.lt`, antes de entrar cada amigo vê uma página em inglês com um número no topo: é só copiar esse número no campo e clicar em **Continue**. Para usar sempre esse último, com o nome do servidor (`https://distopia-bolastica.loca.lt`), abra o `2b-link-com-nome.bat` no lugar do `2-abrir-para-amigos.bat`.

**Mac/Linux:** rode `sh iniciar-mac-linux.sh` (precisa do Node.js; o link extra da Cloudflare precisa também do `cloudflared`: no Mac, `brew install cloudflared`). Para o link com nome: `sh iniciar-mac-linux.sh nome`.

### Quer um endereço só seu (ex.: distopiabolastica.com.br)?
Os links grátis acima dependem de serviços de terceiros. Para ter um endereço seu de verdade:
1. Compre um domínio (um `.com.br` custa uns R$ 40 por ano no registro.br).
2. Crie uma conta grátis na Cloudflare e coloque o domínio nela.
3. No painel da Cloudflare, vá em **Zero Trust > Networks > Tunnels**, crie um túnel, siga o passo a passo para instalar no seu PC e aponte o endereço (ex.: `distopiabolastica.com.br`) para `http://localhost:3000`.
4. A partir daí, é só ligar o servidor: o seu endereço funciona sozinho.

---

## Contas

Cada pessoa tem a sua conta, com **nome de usuário e senha**. Não precisa de e-mail.
- **Criar conta:** na tela de entrada, clique em **Criar conta**, escolha o nome de usuário (é como todo mundo vai te ver) e a senha (pelo menos 4 caracteres), e repita a senha.
- **Não existem dois usuários com o mesmo nome.** Se o nome já tiver dono, aparece *"Esse nome de usuário já tem dono"*. Maiúscula, minúscula e acento não contam: "Zé", "ze" e "ZE" são o mesmo usuário.
- **Entrar:** clique em **Entrar** com o nome de usuário e a senha.
- O programa e o navegador **lembram de você**: da próxima vez, entra direto. Para sair, abra o seu perfil, aba **Conta**, e clique em **Sair da conta**.
- Na aba **Conta** do perfil dá para **trocar a senha**. Trocar a senha desconecta a sua conta dos outros aparelhos.
- A mesma conta só fica aberta num lugar por vez: se você entrar em outra aba ou no celular, a anterior pergunta se quer **Usar aqui**.
- **Esqueceu a senha (ou o nome de usuário)?** Não tem e-mail, então quem resolve é o dono do servidor: no **Painel do dono** ele vê todos os usuários, clica em **Nova senha** e passa a senha nova para o amigo. Depois, o amigo troca por uma que só ele sabe, na aba **Conta**.
- Quem já usava o Distopia antes: crie a conta com o **mesmo nome** que você usava, e as suas horas, vitórias e foto voltam.
- Quem criou conta na versão que pedia e-mail: continua valendo. Entre com o **nome de usuário** e a mesma senha (o e-mail não é mais usado e foi apagado das contas).

### Comandos na janela preta (só para o dono, sem o programa)
O **Painel do dono** faz tudo isto com botões. Quem usa a janela preta tem os mesmos comandos: com o servidor aberto, clique na janela do `1-iniciar`, digite o comando e aperte Enter:
- `ajuda`: mostra a lista de comandos.
- `contas`: mostra todas as contas, quando foram criadas, o último login de cada uma e se o cadastro está aberto.
- `nova-senha Fulano banana123`: troca a senha do Fulano para `banana123` (para quem esqueceu). A última palavra é a senha; o resto é o nome do usuário, então funciona com nomes com espaço: `nova-senha Zé da Silva banana123`.
- `fechar-cadastro`: ninguém mais consegue criar conta. Quem já tem conta continua entrando normal. Fica fechado mesmo depois de fechar e abrir o servidor.
- `abrir-cadastro`: volta a deixar criar conta (por exemplo, quando chegar um amigo novo).
- `apagar Fulano`: apaga a conta (por exemplo, se alguém pegou o nome de outra pessoa). A pessoa pode criar de novo.
- `pasta`: mostra onde ficam os dados.

---

## O que tem

### Chat
- **Canais de texto** com histórico salvo no seu PC.
- **Formatação:** `**negrito**`, `*itálico*`, `~~riscado~~`, `||spoiler||` (clique para ver), `` `código` `` e blocos de código com três crases. Links viram clicáveis.
- **Menções:** escreva `@` e o nome (aparece uma lista para escolher). Quem foi mencionado vê a mensagem destacada e ouve um aviso. `@todos` chama todo mundo.
- **Responder, editar e apagar:** passe o mouse na mensagem. Seta para cima na caixa vazia edita a sua última mensagem.
- **Enter** envia e **Shift+Enter** pula uma linha.
- **Imagens:** botão de imagem, **Ctrl+V** de um print, ou arraste o arquivo para o chat. Clique na imagem para ver grande.
- **Figurinhas:** botão de figurinha ao lado da caixa de mensagem. Qualquer um pode adicionar (GIF continua animado) e todo mundo pode usar. Só quem adicionou consegue apagar.
- **"Fulano está digitando..."** e **contador de não lidas** em cada canal (também aparece no título da aba).
- **Notificações:** nas Configurações, ligue "Avisar quando me mencionarem" para receber aviso do Windows quando a aba estiver escondida.

### Voz, câmera e tela
- Clique numa **sala de voz** para entrar. Os botões ficam embaixo, à esquerda: **microfone**, **ensurdecer** (não ouvir ninguém), **câmera**, **compartilhar tela**, **Modo Reels**, **jogos** e **sair**.
- **Anti-ruído:** a chave **Anti-ruído**, embaixo de "Voz conectada", tira do **seu** microfone o barulho de teclado, ventilador, cachorro e parecidos. Cada um liga o seu, e o navegador lembra da escolha. Na primeira vez ele baixa o filtro (uns 3,5 MB). Para cantar ou tocar um instrumento, deixe desligado: ele acha que música é barulho.
- **Apertar para falar:** nas Configurações, ligue "Apertar para falar" e escolha a tecla (padrão: V). No programa do PC, ela funciona até com um jogo na frente.
- **Qualidade da tela:** clique em **Qualidade**, no canto de cima da tela transmitida. Quem transmite **e quem assiste** podem mudar, e vale na hora, para todo mundo:
  - **Automático** (o normal): usa nitidez para textos e sites, e muda sozinho para fluidez quando aparece um jogo ou vídeo;
  - **Nitidez:** para textos, sites, planilhas e trabalhos. A tela vai sempre em tamanho cheio. Se a internet apertar, ela fica menos lisa, mas as letras continuam legíveis;
  - **Fluidez:** para jogos e vídeos. O movimento fica liso, e o tamanho sobe até 1080p ou desce conforme a internet aguenta.

  O **tamanho** (720p, 1080p, 1080p a 60 quadros ou 1440p) é escolhido por quem transmite, no mesmo botão ou nas Configurações. Quem assiste vê o tamanho que está chegando (ex.: "1080p"). Se aparecer um aviso amarelo, ele diz o que está segurando a qualidade: a internet ou o computador de quem transmite.
- Enquanto você transmite a tela, a sua **câmera vai menor (360p)**, para sobrar internet para a tela. Quando a transmissão acaba, ela volta ao normal.
- **Som da tela:** no programa, deixe marcado **Mandar o som do computador junto** na hora de escolher a tela (a voz da call não vai repetida). No navegador, compartilhe uma **guia** (marque "Compartilhar áudio da guia") ou a **tela inteira** (marque "Compartilhar áudio do sistema"). Se começar sem som, o Distopia avisa.
- **Volume de cada pessoa (só para você):** algum amigo está estourando o som? Abaixe o volume dele **só para você**; os outros continuam ouvindo normal. Tem 3 jeitos:
  - o botão **Volume da galera** (o de controles deslizantes, no painel da voz, ao lado do botão de sons): mostra todo mundo da sala, cada um com a sua barrinha;
  - o botão de **volume no canto do vídeo** da pessoa (aparece quando passa o mouse) ou o **botão direito** no vídeo;
  - **clicar no nome** da pessoa na lista.

  A barrinha vai de **0% a 200%** (100% é o normal; acima de 100% aumenta quem fala baixo, sem estourar). Também dá para **silenciar só para você** e **voltar ao normal**. Quem teve o volume mudado ganha uma marquinha com a porcentagem ao lado do nome (só você vê). O navegador lembra do volume que você escolheu para cada pessoa.
- **Volume da transmissão:** quem está assistindo uma tela tem uma barrinha de volume no canto da transmissão (vale só para você).
- **Modo Reels:** compartilhe o Instagram ou o TikTok com som. Abre o site oficial, numa janela ao lado (no programa) ou numa aba nova (no navegador): entre na sua conta lá. Só uma pessoa por sala por vez.
- **Soundboard:** botão de sons no painel da voz: buzina, badum-tss, risada, grilo, sirene e outros, para todo mundo da sala ouvir.
- **Sons de pum** quando alguém entra ou sai da sala (dá para desligar nas Configurações).
- **Caiu a internet?** O Distopia reconecta sozinho e te coloca de volta na sala.
- **Tela cheia:** clique no botão das setinhas no canto da tela transmitida, ou **clique duas vezes** em qualquer vídeo. A borda mostra quem está falando.
- **Vídeo que ninguém está vendo descansa:** se a janela do Distopia está minimizada, ou com um jogo na frente da call, as câmeras e telas param de ser enviadas para você e voltam em menos de um segundo quando você olha. A voz e o som da tela nunca param. Isso deixa o computador e a internet de todo mundo mais leves.
- **Câmera nítida desde o começo:** ela entra pequena, mede a internet de cada amigo em 1 ou 2 segundos e já vai para o maior tamanho que cabe. Se a internet de alguém for fraca, a imagem dele diminui e sobra espaço para a voz.

### No celular
É o mesmo link. No celular o Distopia mostra **uma tela por vez**, como os aplicativos de conversa:
- **Embaixo** ficam três abas: **Canais**, **Galera** (quem está online) e **Você** (foto, horas, configurações e conta).
- **A call ocupa a tela inteira**, com os botões embaixo: microfone, câmera, chat, **três pontinhos** (jogos, música, sons, volumes, ensurdecer, anti-ruído, fone ou viva-voz) e sair. A setinha no canto de cima **encolhe a call** numa barra verde: você continua falando enquanto usa o chat.
- O botão **voltar** do aparelho fecha o que está por cima e volta uma tela. Ele não derruba a call.
- **Toque numa câmera ou tela transmitida** para ampliar. Com dois dedos dá para aproximar (bom para ler a tela de um amigo). Com o celular **deitado**, a tela transmitida ocupa tudo. O botão de girar, em cima, troca entre a câmera da frente e a de trás.
- **Segure o dedo** numa mensagem (responder, copiar, editar, apagar), num canal (mudar o nome), numa pessoa da call (volume só para você) ou na sua figurinha (apagar).
- **Deslize** uma mensagem para a esquerda para responder, ou o chat para a direita para voltar aos canais.
- **Os 4 jogos funcionam no toque**, e ficam melhores com o celular deitado. No Bola Kart o carrinho acelera sozinho: arraste o dedo no lado esquerdo para virar, use **Derrapar** e **Freio** no lado direito e toque no quadradinho do item para usar.
- **Gasta menos bateria e internet:** o celular só recebe o vídeo que está aparecendo. No chat, ou com o celular no bolso, as câmeras param e a voz continua.
- **Abrir como um aplicativo:** aba **Você** > **Colocar o Distopia na tela inicial**. Aí ele abre sem a barra do navegador.
- Os navegadores de celular não deixam **transmitir a tela do aparelho**. Para isso, use o computador.

### Bot de música
Na esquerda, com você numa sala de voz: cole um link do YouTube e clique em **+**. A música toca para todo mundo da sala ao mesmo tempo. Qualquer um pode pausar, pular ou tirar da fila. O **volume vale só para você**. Alguns vídeos (principalmente clipes oficiais de gravadora) não deixam tocar fora do YouTube; esses são pulados sozinhos.

### Perfil e horas
Clique no seu nome (embaixo, à esquerda):
- **Foto de perfil** (aparece no chat, na call e **dentro de todos os jogos**, atualizando na hora).
- **Suas horas:** tempo em call, tempo jogando, tempo online, mensagens enviadas e vitórias em cada jogo.
- **Ranking da galera:** quem passa mais tempo na call, quem mais joga, quem mais ganha e quem mais fala.
- Clique no nome de qualquer amigo para ver o cartão dele.

---

## Jogos

Numa sala de voz, clique no botão de **jogos** e escolha. O jogo abre para todo mundo da sala (a voz continua). Cada jogo tem **trilha sonora própria** (botão de nota musical no topo para ligar, desligar e mudar o volume, só para você).

- **Câmera dentro da foto de perfil:** em todos os jogos, a foto de perfil de cada pessoa vira a **câmera dela, ao vivo**, quando ela está com a câmera ligada. Quem está sem câmera aparece com a foto de perfil (ou a letra do nome). Vale para os lugares da mesa do truco, os times do Bola Detetive, as pecinhas e o placar do Fut dos Bola, e a lista, o ranking, o minimapa e a cabeça dos pilotos do Bola Kart. Quem está falando ganha um anel verde em volta da foto.
- O botão de **câmera** no topo do jogo (rosa = ligado) liga e desliga as câmeras nas fotos, só para você (útil se o computador estiver lento).
- **Tela cheia** para jogar melhor, **Ver câmeras** para esconder o jogo e ver as câmeras grandes da call (só para você), e **Fechar jogo** para encerrar para todos.

### Bola Detetive (4 ou mais pessoas)
Dois times, **Laranja** e **Azul**, com 24 cartas na mesa. Cada time tem um **detetive-chefe**, que vê o segredo de todas as cartas e dá uma **dica de uma palavra + um número**, e **investigadores**, que tentam achar as provas do próprio time (clique 1 vez para marcar, 2 vezes para revelar).
- Carta **inocente** passa a vez, **coringa** (estrela) dá mais um chute e a **bomba** faz o time perder na hora.
- Cada vez tem **tempo** (Rápido, Normal ou Sem pressa). Se acabar, a vez passa.
- **Sortear times** monta os times sozinho. O **placar da noite** guarda quantas partidas cada time ganhou.
- As palavras ficam em `jogos/palavras-lista.js`: dá para adicionar mais.

### Fut dos Bola (2 ou mais pessoas)
Futebol por turnos com física de verdade. Cada time tem 3 bonecos com a foto do dono.
- **Arraste** a partir dos seus bonecos para mirar (seta maior = chute mais forte). Aparece uma linha mostrando até onde o boneco vai.
- Todo mundo mira ao mesmo tempo, sem ver a mira do adversário, e clica em **Pronto**.
- **Clique** num boneco seu para os poderes: **Super chute** (bem mais forte, 3 por partida) e **Muralha** (o boneco não se mexe e vira uma parede nessa rodada, 3 por partida; atalho: botão direito).
- Gol tem **replay em câmera lenta**. Escolha 3 ou 5 gols e o tempo para mirar.

### Bola Kart (1 a 8 pilotos, com bots)
Corrida 3D. A cabeça de cada piloto é a foto de perfil dele.
- **3 pistas:** Pântano Grudento, Fábrica de Chiclete e Lixão Mostarda. Escolha 2, 3 ou 5 voltas e de 0 a 5 **bots** (Bot Chulé, Bot Meleca, Bot Remela...).
- **W/seta para cima** acelera, **S/seta para baixo** freia e dá ré, **A D/setas** viram, **Shift** derrapa (segure numa curva e solte para ganhar um mini turbo: faísca azul = turbo pequeno, laranja = turbo grande), **Espaço** usa o item, **R** volta para a pista.
- **Caixas de item:** Turbo, Turbo triplo, Poça de gosma (larga atrás), Bola de meleca (atira para frente e persegue), Bolha protetora, Pum fedorento (deixa todo mundo perto tonto) e Bomba de chulé (cai em cima de quem está em 1º). Quem está atrás ganha itens melhores.
- Faixas laranjas no chão dão turbo. Tem mapa com a foto de cada piloto, ranking ao vivo, melhor volta e aviso de contramão.

### Truco Gaúcho (2, 4 ou 6 pessoas)
Baralho espanhol de 40 cartas e as regras do truco gaúcho. Entre no **Time Brasa** ou no **Time Geada**: com 2 pessoas é **1x1**, com 4 é **2x2** e com 6 é **3x3** (lugares alternados, como na mesa de verdade).
- **Ordem das cartas** (da mais forte para a mais fraca): Espadão (ás de espada), Bastião (ás de basto), 7 de espada, 7 de ouro, os 3, os 2, ás de copa e de ouro, reis (12), cavalos (11), sotas (10), 7 de copa e de basto, 6, 5 e 4. Tem um resumo com as cartas desenhadas no "Como funciona" antes de começar.
- **Truco** vale 2, **Retruco** 3, **Vale quatro** 4. Quem corre ("não quero") dá o valor anterior.
- **Envido** (só na primeira vaza, antes de jogar a sua primeira carta): 2 cartas do mesmo naipe = 20 + a soma delas (figuras valem 0). Envido 2, Real envido 3, Falta envido = o que falta para quem está na frente fechar. "O envido está primeiro": dá para cantar envido em resposta a um truco.
- **Em dupla e trio, o envido é com o pé:** o **pé** de cada time é o último do time a jogar na mão, e ganha o selo **PÉ** na foto. Só ele pede o envido (Envido, Real envido, Falta envido) e só ele responde quando o outro time pede. Os parceiros veem quem é o pé e avisam os pontos pelos **Sinais** ("Tenho envido bom", "Meu envido é fraco"). O pé muda a cada mão, junto com o mão. Se o pé cair da sala, o último do time que ficou faz o papel. No 1x1 cada um é o seu próprio pé.
- **Flor** (três cartas do mesmo naipe) vale 3; flor contra flor vale 6. Quem tem flor **não pede envido**: canta a flor (se jogar a primeira carta sem cantar, ela é cantada sozinha). Se alguém pedir envido e houver flor na mesa, **a flor anula o envido** e vale a flor. Dá para jogar **sem flor**.
- **Ir ao mazo** desiste da mão.
- Partida de **24 pontos** (12 nas ruins, 12 nas boas, marcados com palitinhos) ou de 12.
- **Sinais:** nas duplas e trios, mande um sinal secreto para o parceiro (ex.: "Tenho o Espadão"). Só o seu time vê.
- **Cartas de verdade:** o baralho espanhol tradicional, com os desenhos das figuras (sota, cavalo e rei), das espadas, dos bastos, das copas e dos ouros.
- Cada jogada tem tempo (20, 30 ou 45 segundos). Se a pessoa demorar ou cair, joga a carta mais fraca sozinha. Se ela voltar (com a mesma conta), pega o lugar de volta com as mesmas cartas.

---

## Personalizar

- **Logo:** troque o arquivo `public/logo.png` por outra imagem quadrada com o mesmo nome. (Se a antiga ainda aparecer, atualize a página mais uma vez.)
- **Nome do servidor e canais:** no `configuracao.json`.
- **Renomear sala ou canal:** passe o mouse sobre ela e clique no lápis. Qualquer pessoa do grupo pode renomear.
- **Sons de entrar e sair:** coloque arquivos `entrada.mp3` e `saida.mp3` na pasta `public/sons`.
- **Figurinhas fixas:** jogue imagens na pasta `public/figurinhas-fixas`.
- **Mexeu no código da pasta `public`?** Reinicie o servidor (no painel, ou fechando e abrindo o `1-iniciar.bat`): a página é montada quando ele liga.
- **Mexeu no programa do PC?** Ele fica na pasta `programa`. Veja `programa/montar/LEIA-ME.md`.

---

## Onde ficam os dados (e como atualizar sem perder nada)

As contas, mensagens, imagens, figurinhas, fotos de perfil e horas **não ficam mais dentro da pasta do programa**. Elas ficam na pasta do seu usuário do Windows, no computador do dono:

`C:\Users\SEU-NOME\AppData\Roaming\Distopia Bolastica`

(No Mac: `~/Library/Application Support/Distopia Bolastica`. No Linux: `~/.local/share/distopia-bolastica`.)

Para abrir essa pasta, use o botão **Abrir a pasta de dados** do painel, ou dê dois cliques no **`3-abrir-pasta-de-dados.bat`**. Lá também tem:
- **`copias-de-seguranca`**: uma cópia por dia das contas, mensagens e horas (guarda as 10 últimas).
- **`configuracao-copia.json`**: uma cópia do seu `configuracao.json`. Se ele sumir da pasta do programa, o servidor coloca ele de volta sozinho (com o nome do servidor, os canais e o TURN).

**Para atualizar (só o dono precisa):**
1. **Descompacte o zip novo por cima da pasta** de sempre, e aceite substituir os arquivos.
2. Se o programa estiver aberto, ele percebe a versão nova e pergunta se pode reiniciar. Se estiver fechado, é só abrir pelo ícone de sempre. (Com as janelas pretas: feche as duas antes e abra de novo depois.)
   - Descompactou em outra pasta? Também funciona: abra o `Distopia-Bolastica.exe` de dentro da pasta nova, e o programa passa a usar ela.
3. **Seus amigos não fazem nada.** Quem estava com o Distopia aberto recarrega sozinho, já na versão nova. Quem estava em call entra de novo na sala.

**Não se perde nada:** contas, mensagens, figurinhas, fotos e horas ficam na pasta de dados, longe da pasta do programa. O seu `configuracao.json` também não vem no zip, então ele não é substituído. E se um dia você apagar a pasta do servidor sem querer, o programa continua funcionando com uma cópia que ele guarda.

**Quando os amigos precisam baixar o programa de novo?** Só quando o próprio `Distopia-Bolastica.exe` mudar, o que é raro. Aparece um aviso para eles. É só abrir o arquivo novo: ele troca a versão e mantém o link e a conta.

**Vindo de uma versão antiga?** Na primeira vez, se existir uma pasta `dados` dentro da pasta do programa, ela é copiada sozinha para o lugar novo (e renomeada para `dados-antigos-ja-copiados`).

**Apagou os dados sem querer?** Olhe na **Lixeira** do Windows: se a pasta antiga do programa estiver lá, restaure, copie a pasta `dados` de dentro dela para dentro da pasta do programa nova e ligue o servidor. Ela é importada sozinha. O que estava antes vai para `copias-de-seguranca`, então nada se perde.

---

## Dicas e limites

- **Quantas pessoas?** O vídeo vai direto de um amigo para o outro. Funciona muito bem para **até 5 ou 6 pessoas** com câmera ligada ao mesmo tempo. Só voz aguenta mais gente.
- **Tela transmitida ruim?** Veja se todo mundo já apertou **F5** depois da última atualização: a qualidade depende do navegador de **quem transmite**. Se continuar, abra **Qualidade** na tela e veja a linha de baixo (tamanho, formato e velocidade): ela mostra o que está acontecendo. Cada amigo assistindo recebe uma cópia, então com muita gente a internet de quem transmite precisa ser melhor.
- **Jogos em tela cheia:** se a tela compartilhada ficar preta, coloque o jogo em modo **"janela sem bordas"** ou compartilhe a tela inteira.
- **Eco no som da tela:** no navegador, ao compartilhar a tela inteira com o áudio do sistema, seus amigos podem ouvir a própria voz de volta. Pelo programa isso não acontece.
- **A tela transmitida pelo programa foi sem som?** Tirar a voz da call do som do computador precisa do Windows 10 atualizado (versão 2004 ou mais nova) ou do 11.
- **Celular:** só não dá para transmitir a tela do aparelho (os navegadores não deixam). O resto funciona: veja **No celular**, mais acima.
- **O PC do dono precisa ficar ligado** enquanto vocês usam. O servidor em si é leve: o que pesa é transmitir a tela e jogar.
- **O programa mostra "O Distopia está desligado agora"?** O servidor não está ligado, ou o link mudou. Ele tenta de novo sozinho. Se o dono mandou um link novo, clique em **O link mudou? Colar o novo**.

### Dois amigos não se ouvem, mas ouvem os outros?
A voz vai direto de um computador para o outro, e algumas internets não deixam (é comum em 4G, em redes de faculdade e em alguns provedores). Quando isso acontece entre duas pessoas, o Distopia passa a voz, a câmera e a tela delas **pela ponte do servidor**, sozinho, em poucos segundos. Aparece um iconezinho de caminho ao lado do nome da pessoa. Não precisa configurar nada.
- A ponte usa o link que termina em **`.srv.us`**: ela funciona enquanto esse link estiver no ar.
- Pela ponte, a voz tem um pouco de atraso (uns 0,2 segundo entre o dono do servidor e um amigo, uns 0,4 entre dois amigos) e passa pela internet de quem abriu o servidor. Por isso a câmera e a tela vão mais leves por ela.
- Apareceu "Não consegui conectar a voz com Fulano" e não voltou? Confiram se os dois abriram o Distopia pelo link `.srv.us` e apertem **F5**.

**Quer outro caminho reserva? (opcional)** Dá para usar também um servidor **TURN** de terceiros, que serve até sem o link `.srv.us`:
1. Crie uma conta num serviço de TURN (por exemplo, o Open Relay da Metered: https://www.metered.ca/tools/openrelay/ ). Ele te dá um endereço, um usuário e uma senha.
2. Coloque esses dados no `configuracao.json`, na parte `"turn"`:
   ```json
   "turn": {
     "urls": "turn:endereco-que-eles-derem:443",
     "username": "seu-usuario",
     "credential": "sua-senha"
   }
   ```
3. Reinicie o servidor.

---

## Segurança

- **Quem tem o link consegue criar conta** enquanto o cadastro estiver aberto. Só mande o link para quem você confia e, quando todo mundo já tiver conta, desligue **Deixar criar conta nova** no painel (ou digite `fechar-cadastro` na janela preta). Chegou amigo novo? Ligue, ele cria a conta, e desligue de novo.
- **O link não vai dentro do programa:** qualquer pessoa consegue baixar o `Distopia-Bolastica.exe`, então quem baixa não entra sem o link que você manda. Não coloque o link em lugar público.
- Viu alguém que você não conhece? **Apagar**, na lista de contas do painel (ou `apagar Fulano` na janela preta), apaga a conta e derruba a pessoa na hora.
- As senhas das contas **não ficam guardadas**: o servidor guarda só um resumo embaralhado (scrypt), que não dá para desfazer. Nem o dono do servidor consegue ver a senha de ninguém (ele só consegue criar uma nova). O programa e o navegador guardam só um "token" de sessão, nunca a senha.
- Muitas senhas erradas seguidas bloqueiam novas tentativas por alguns minutos, e o mesmo endereço não consegue criar muitas contas seguidas.
- Contas, mensagens, imagens, fotos de perfil e horas ficam só no seu computador, na pasta de dados.
- O `configuracao.json` pode ter os dados do seu TURN: **não mande esse arquivo para ninguém** (ele também não vai para o GitHub).
- Voz, câmera e tela vão criptografadas (padrão WebRTC), direto entre vocês ou pela ponte do servidor, que só repassa os pacotes sem abrir. Nada é gravado.
- O link dos amigos passa por um serviço gratuito de terceiros (srv.us, Cloudflare ou loca.lt), que em teoria consegue ver as mensagens e a senha digitada na hora de entrar. Por isso, use no Distopia uma senha que você **não usa em nenhum outro lugar**.
- No Modo Reels, o login do Instagram/TikTok é feito no site oficial deles. O Distopia nunca vê nem guarda essas senhas. No programa, essa janela fica separada do resto e não alcança o microfone nem a câmera.

---

## Créditos
- Ícones: [Lucide](https://lucide.dev) (licença ISC, em `public/vendor/lucide-LICENSE.txt`) e ícones próprios.
- 3D do Bola Kart: [three.js](https://threejs.org) (licença MIT).
- Cartas do Truco: baralho espanhol de Germarquezm e Basquetteur, da Wikimedia Commons (licença CC BY-SA 3.0), com as moedas de ouro redesenhadas. Detalhes em `public/cartas/LICENCA.txt`.
- Anti-ruído: [RNNoise](https://github.com/xiph/rnnoise), da Xiph.Org (licença BSD), na versão para navegador da Shiguredo (licença Apache 2.0). Detalhes em `public/vendor/rnnoise-LICENSE.txt`.
- Programa do PC: [Electron](https://www.electronjs.org) (licença MIT) e Chromium, com o [Koffi](https://koffi.dev) (licença MIT) e o instalador do [NSIS](https://nsis.sourceforge.io). As licenças vão junto com o programa.
- Letras: Fredoka e Nunito (licença SIL Open Font License 1.1). Detalhes em `public/fontes/LICENCA.txt`.
- Músicas e efeitos sonoros: feitos pelo próprio Distopia, na hora, sem arquivos de áudio.
