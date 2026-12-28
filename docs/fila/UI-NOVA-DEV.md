# UI-NOVA-DEV · Interface nova dentro do jogo

Pedido e aprovado por Lucas em 27/12/2026, com a condição de trazer tudo o que o
jogo já tem. A interface atual só sai quando cada item do inventário funcionar na
nova e ele aprovar. Sem merge nem deploy.

## Como abrir

- Desenvolvimento: `npm run dev` e `?ui=nova` no endereço.
- Pacote de teste: `VITE_UI=nova npm run build`. `VITE_DEV_BIOMES=1` inclui a troca
  de bioma nas Configurações. Sem essas variáveis, o build não leva nada da nova.

## Como foi feita

- `src/nova/`: palco, poste, mesa e cinto. O conteúdo das telas são os componentes
  que já existem; só a casca e o estilo mudam. As regras do jogo não mudaram.
- `src/nova/themes.css`: Floresta e Deserto. Tema escuro é a noite, claro é o dia.
- `src/components/battle/` e `src/hooks/useSpeedControls.ts`: partes da batalha usadas
  pelas duas interfaces.
- Um interior ocupa a mesa. Qualquer pedido de aba (`tabRequests`) o fecha.
- Segurar o dedo mostra o texto que aparece com o mouse em cima.

## Conferência

`node tests/nova-browser.mjs` abre os seis objetos, arrasta uma peça com mouse e com
o dedo, usa a barra de batalha, o histórico, os atalhos, as Configurações, os seis
interiores, o Grimório e a prova do Guardião em 1366x768, 1100x700, 390x844, 360x740 e 844x390.

## Falta

- Desenho próprio para as telas (o Grimório já tem o dele, em `NovaGrimoire.tsx`) que ainda usam o painel atual com as cores novas.
- Animação de caminhar do herói (UI-ART-02). Hoje o cenário anda e ele balança.
- Decisões de Lucas: mini player, claro e escuro como dia e noite, teclas dos atalhos.
