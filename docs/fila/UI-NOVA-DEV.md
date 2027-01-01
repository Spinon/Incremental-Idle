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

## Prévia DEV do mapa sobre a 1.0.71

Base c8f940a. Abrir **Jogar local → Mapa** na Nova. Em retrato de celular,
a arena ocupa uma faixa mais baixa só nessa aba. A barra de ações fica
disponível. Os controles de câmera ficam nas laterais e o tempo de geração
fica junto das peças. Abaixo de 386 px, quando aparece o limite automático,
os modos usam ícones com nome acessível e dica de toque longo.

| Tela | Altura da grade, antes → DEV | Área que recebe comandos, antes → DEV |
| --- | --- | --- |
| 320 × 640 | 113 → 156 px | 13.076 → 38.320 px² |
| 390 × 844 | 203 → 311 px | 54.497 → 107.993 px² |
| 1366 × 768 | 420 → 468 px | 236.790 → 266.553 px² |

Chromium, mapa manual, zoom 100%, 16 peças colocadas, quatro na mão e
lista de inimigos recolhida. Área estimada por amostragem a cada quatro
pixels CSS com `elementFromPoint` dentro da grade. O espaço transparente
ao lado da lista interceptava comandos. Agora só a parte visível responde.

### Gestos e regressão

- Toque numa peça e depois na casa, ou arraste e solte. Tocar de novo
  na mesma peça desmarca. Escape cancela. A seleção só é consumida
  ao colocar com sucesso. A regra de encaixe continua em `placeTile`.
- `TileDeck` captura o ponteiro até soltar ou cancelar. A posição final
  identifica a casa sob o dedo. Um movimento predominantemente horizontal
  rola uma mão longa. O gesto seguinte independe de o navegador emitir
  um clique após o arrasto. Enter e Espaço ativam o botão de peça.
- `MapViewport` distingue toque, pan e pinça. A tolerância é de 8 px CSS.
  A câmera acompanha a peça após 220 ms na borda, sem mover a trilha
  enquanto o dedo atravessa a margem vindo do deck.
- Regressão em `node tests/nova-browser.mjs`, incluindo 320 px. Repetir
  com dez peças, rolar a mão, arrastar devagar para a direita do herói
  e colocar a próxima à esquerda por toque. Verificar duas colocações,
  testar cancelamento, pinça e a primeira seleção depois de mover a câmera.
  O mapa e a Clássica compartilham gestos. As regras visuais são da Nova.
- Conferidos offline, retomada e névoa da Torre Branca em `tests/sandbox.mjs`
  com dados sintéticos. Sem publicação, migração ou uso de contas reais.
