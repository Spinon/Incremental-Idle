# UI-NOVA-DEV · Interface nova dentro do jogo

Lucas aprovou a revisão visual com o Vigia do Outono e o seletor em 28/12/2026.
A Clássica continua disponível. Integração na DEV, sem publicação em produção.

## Como abrir

- Em desenvolvimento, rode `npm run dev`. Use `?ui=nova` ou `?ui=classic` para escolher a interface ao abrir.
- Dentro do jogo, use a engrenagem → **Configurações → Interface → Clássica / Nova**. A troca
  acontece na mesma aba e atualiza a URL. O navegador guarda a última escolha fora do save.
  Na abertura, a URL tem prioridade sobre a preferência local, seguida pelo padrão do pacote.
- Pacote de teste: `VITE_UI=nova npm run build`. `VITE_DEV_BIOMES=1` inclui a troca
  de bioma nas Configurações. Sem `VITE_UI=nova`, o pacote de produção traz só a interface clássica,
  sem o seletor e sem os sprites do Vigia.

## Revisão local do PR 11 · FIGHT-02

- PR 2 integrado em `f22adfa`, seguido do PR 11 em `e1b90b4` na `codex/ii-modular`.
  A árvore de arquivos após esses merges é idêntica à base testada `3bfacc4`.
- Na nova interface, o palco e a prova usam as seis folhas aprovadas do Vigia do Outono e das
  esferas em `src/assets/sprites/vigia/`. A Clássica continua usando as artes anteriores.
  O ataque encosta em 40% da animação. O cronômetro, o dano, os limiares e a quantidade de alvos
  continuam definidos pelas regras existentes.
- Em celulares pequenos deitados, o painel de opções e o cinto agora usam a mesma orientação
  da grade. A prova reserva uma coluna para cada esfera e separa a instrução do botão Defender.

## Como foi feita

- `src/nova/`: palco, poste, mesa e cinto. O conteúdo das telas são os componentes
  que já existem; só a casca e o estilo mudam. As regras do jogo não mudaram.
- `src/nova/themes.css`: Floresta e Deserto. Tema escuro é a noite, claro é o dia. "Do bioma" (`light.ts`)
  é a opção inicial: Floresta de noite e Deserto de dia. Ela fica no aparelho; o save continua com
  `light` ou `dark`. Falta Lucas avaliar.
- Tamanhos: celular em pé e deitado, tablet em pé, janela até 1279 px, 1900 px e 2200 px ou mais, no fim de
  `nova.css`. As casas do mapa crescem com a largura da mesa.
- `src/components/battle/` e `src/hooks/useSpeedControls.ts`: partes da batalha usadas
  pelas duas interfaces.
- Um interior ocupa a mesa. Qualquer pedido de aba (`tabRequests`) o fecha. Ele só abre
  sozinho por cima do mapa, e nunca com uma peça na mão (`mapLink.ts`).
- `RoomStage.tsx` desenha o lugar no palco e a contagem de saída; `Room*.tsx`, as escolhas na mesa.
- A prova do Guardião é um `dialog` do tamanho do palco (`--stage-w` e `--stage-h`).
- `useSheetDrag.ts` arrasta peças, consumíveis e baús. `equipItem` aceita o espaço do acessório.
- `lastChest.ts` guarda o que o último baú deu e o que se perdeu, até a página fechar.
- `NovaNotices.tsx` mostra um aviso por vez no palco, por 5 s, e espera o mouse, o dedo ou o teclado.
- `NovaSettings.tsx` ocupa a mesa. Reset e volta ao login ficam em `src/lib/account.ts`, usados pelas duas interfaces.
- `NovaHero.tsx` é o painel do Herói: atributos, estatísticas por grupo e a origem de cada número por toque.
  As listas ficam em `heroStatList.ts` e `heroAttributeList.ts`, usadas pelas duas interfaces.
- `screens.css` veste os diálogos, o login, a recuperação e as telas de espera, que continuam os mesmos
  componentes. `main.tsx` o carrega antes de mostrar qualquer coisa.
- Segurar o dedo mostra o texto que aparece com o mouse em cima.

## Conferência

Revisão local de 28/12/2026 em `codex/ui-nova-vigia` com Codex GPT-6 no chat, sem subagentes.
`npm run qa` passou nas 11 etapas, com 276 testes unitários. `npm run build:pages` passou no
padrão e com `VITE_UI=nova`. No Chromium, conferidos os dois pacotes, a preferência ao reabrir,
o contato no quadro de índice 10 em 800 ms a 1× e a prova com defesa completa e parcial.
Em um herói com 30 de vida máxima, a prova causou 0 de dano com três quebras e 12 com uma.
Dados sintéticos e telas emuladas, sem conta real nem aparelho físico.

`node tests/nova-browser.mjs` abre os seis objetos, arrasta uma peça com mouse e com
o dedo, usa a barra de batalha, o histórico, os atalhos, as Configurações, os seis
interiores, o Grimório, o Equipamento (toque, arraste, venda, forja, atalhos e baús), o Diário (missões, lugar no mapa, conquistas, títulos e loja), o Grupo (toque, arraste, desfazer, resgatados, ficha e exploração) e a prova do Guardião, as Configurações e os avisos em 1366x768, 1100x700, 390x844, 360x740, 844x390, 820x1180 e 2560x1440.

`node tests/ux-dialogs.mjs` confere conta, offline e recuperação nas duas interfaces.

`node tests/nova-browser.mjs` também verifica a troca nos dois sentidos durante a luta,
o ouro e a vida do inimigo, a preferência do navegador, os sprites da prova, a separação e a
quebra das esferas. Esses casos também rodam em 667×375 e 568×320.

## Inventário

Conferido em 28/12/2026 contra `inventario-telas.md`: as ações e informações das telas atuais têm lugar na
nova, por painel próprio ou pelo componente atual (mapa, uso automático, login e recuperação). A comparação
foi feita no código e nos testes, não jogando cada caso.

O mini player não existe na interface nova, por decisão de Lucas em 28/12/2026: a luta está sempre no palco.

## Falta

- Animação de caminhar do herói (UI-ART-02). Hoje o cenário anda e ele balança.
- Decisões de Lucas: tema "Do bioma", teclas dos atalhos.
