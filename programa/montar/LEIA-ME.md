# Como o Distopia-Bolastica.exe é feito

Só interessa para quem mexe no código. Para usar o Distopia, volte para o LEIA-ME da pasta principal.

O programa é uma janela do [Electron](https://www.electronjs.org) (o navegador Chromium, sem abas nem barra de endereço). Ele abre a mesma página que o navegador abre, então as telas, os jogos e o visual vêm sempre do servidor. **Mudou alguma coisa em `public`, `jogos` ou nos arquivos do servidor? Não precisa montar o programa de novo.** Só precisa quando muda algo dentro da pasta `programa`.

## O que cada arquivo faz

| Arquivo | O que faz |
| --- | --- |
| `principal.js` | A janela, o ícone perto do relógio, os links, as permissões e a conversa com a página |
| `dono.js` e `rodar.js` | No PC do dono: ligam o servidor e o link dos amigos, e cuidam dos dois |
| `compartilhar.js` | Escolher a tela para transmitir, o som do computador e o Modo Reels |
| `tecla.js` | Aperte para falar com um jogo na frente |
| `ponte.js` | O pouquinho do programa que a página pode usar |
| `telas/` | As telas do próprio programa: colar o link, painel do dono e escolher a tela |
| `montar/` | A receita do `.exe` e do instalador |

## Montar

Precisa do [Node.js](https://nodejs.org) e do [NSIS](https://nsis.sourceforge.io) (no Linux, o pacote `nsis`).

1. Aumente a `version` no `programa/package.json`. Quem estiver com o programa antigo recebe um aviso para baixar o novo.
2. Nesta pasta, rode `npm install` e depois `node montar.js`. Leva uns 6 minutos.
3. Copie o `saida/Distopia-Bolastica.exe` para a pasta principal, ao lado do `server.js`, e mande para o GitHub.

O arquivo precisa ficar com menos de 100 MB, que é o limite do GitHub. O `montar.js` confere e avisa.

Para testar mais rápido: `node montar.js --rapido` (comprime pouco), `--sem-instalador` (só a pasta `saida/programa`) ou `--linux` (monta uma versão para testar no Linux).

## Segurança

- O Electron é baixado do endereço oficial e conferido com os números de verificação dele.
- A página do Distopia não alcança os arquivos nem os programas do computador: ela só usa o que está em `ponte.js`, e só quando vem do endereço certo.
- Instagram e TikTok abrem numa janela separada, sem acesso ao microfone, à câmera ou ao resto do programa.
- O link dos amigos não vai dentro do `.exe`: o repositório é público, e quem tem o link consegue criar conta.
