# [DEV] PERF-02 | UI técnica e carregamento

Validado localmente na base 5701f75 com alterações em codex/ii-modular.
Sem integração visual da ART, publicação ou mudança de balanceamento.

## Fronteiras

- [Entrada](../../src/main.tsx): resolver sessão e aba, preparar recuperação
  e validar o save antes de importar stores. Sem conta ou escolha local,
  carregar somente autenticação e preferências. A escolha reinicia o documento
  com o contexto correto. A verificação completa de hidratação precede o jogo.
- [Abas](../../src/App.tsx): carregar Mapa, Grupo, Inventário, Magias e Missões
  no primeiro acesso. Equipamentos e consumíveis compartilham o módulo. Ao
  adicionar uma aba, registrar em APP_TABS, usar import dinâmico dentro da
  fronteira de erro e adicionar ao mapa de painéis do teste. Não importar
  um painel opcional dentro de outro painel ou de um componente do login.
- [Combate](../../src/hooks/useBattleView.ts): estado selecionado sem o relógio
  passivo, custos, disponibilidade e comandos dos atalhos compartilhados.
  Novos atalhos passam por esse contrato e pelas regras da store. Arena
  desmontada fora da aba; o miniplayer fechado preserva posição e tamanho
  sem observar combate, ouvir arraste ou disparar efeitos de dano.
- [Interiores](../../src/hooks/useInteriorTimer.ts): a vida da cena independe
  da aba. Pausa, venda, saída e transição por falta de encaixes sobrevivem
  à navegação. A contagem do interior continua em GAME-01.

## Orçamento e medição

```sh
npm run build:pages
node tests/ui-performance.mjs
node tests/sandbox.mjs
```

Build GitHub Pages servido em loopback, Chromium com Playwright, rede externa
bloqueada e dados locais sintéticos. Soma dos bytes dos arquivos JS distintos
solicitados em cada carregamento, sem CSS, imagens, cache HTTP ou decisão do
jogador. Gzip calculado localmente por arquivo. Não mede tempo de rede nem FPS.
Orçamento fixado após medir a base e antes da separação, em bytes minificados.

| Entrada | Antes | Depois | Limite | Antes gzip | Depois gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Login | 1.051.463 | 520.296 | 600.000 | 308.873 | 154.962 |
| Jogo local na batalha | 1.051.463 | 891.194 | 900.000 | 308.873 | 271.402 |
| Maior arquivo JS | 625.287 | 208.756 | 500.000 | | |

O maior arquivo é o Worker, carregado apenas para a prévia. O orçamento da
batalha tem pouca folga. Antes de ampliar a interface inicial, medir a inclusão
de código para interiores e ferramentas administrativas apenas quando necessário.

## Validação e limites

- [Teste do build](../../tests/ui-performance.mjs): desktop PT 1366 x 850 e
  celular EN 390 x 844, navegação por teclado, foco e cancelamento sem reset,
  movimento reduzido, atalhos do miniplayer sem cobrir a barra inferior,
  rejeição de carregamento antecipado e falha simulada de download com retorno
  à batalha. Capturas conferidas manualmente na arena e mapa.
- Suíte Chromium com API simulada, 201 testes unitários e serviços locais de
  teste (SAVE-03/04 e ADM-04/05). Após o ajuste móvel, repetidos build, teste
  de UI e recortes de combate, atalhos, mapa, mercados e torres.
- Rodada posterior: a matriz cruzada desktop/celular em PT/EN, os diálogos e
  o orçamento atualizado estão em [UX-01](UX-01.md). A verificação no navegador
  não substitui o uso real de leitor de tela. Repetir após integração visual.
