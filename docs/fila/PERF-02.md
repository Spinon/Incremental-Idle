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

## Regressão de abertura da batalha na 1.0.67

A referência 73e3ac8 carregava o miniplayer clássico junto com App mesmo
quando fechado. A 1.0.66 já usava 898.348 bytes. Os avisos de exploração,
as novas regras do mapa e os demais ajustes da 1.0.67 elevaram a entrada em
5.262 bytes. O orçamento e a forma de medir permanecem iguais.

O componente MiniBattleDock guarda a largura enquanto o painel está fechado.
A primeira abertura, pelo botão ou por outra aba, carrega MiniBattlePlayer e
seu CSS. TabBoundary isola falhas do painel. A folha inicial do jogo posiciona
o botão de recuperação acima da navegação móvel mesmo sem o CSS do painel.
O aviso da Torre Branca, a arena e o relógio da sessão continuam disponíveis
sem esperar o miniplayer.

| Build de QA | Antes | Depois | Limite | Antes gzip | Depois gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Login | 541.916 | 542.147 | 600.000 | 166.815 | 166.940 |
| Batalha | 903.610 | 889.663 | 900.000 | 290.166 | 286.844 |

A batalha economiza 13.947 bytes e fica 10.337 abaixo do teto. O teste
de UI cobre desktop e celular em PT/EN, ausência do módulo antes da abertura
e recuperação após falha de download. O teste do miniplayer cobre também
fechar e reabrir o painel após redimensioná-lo.

Medição complementar com VITE_UI=nova, configuração sintética de QA e
Chromium 148 em 390 × 844, pelo botão **Jogar local**. A entrada padrão da
Nova passou de 1.049.690 para 1.035.713 bytes. A clássica no mesmo build
passou de 913.485 para 898.984. Esse build inclui as duas interfaces.
O teste de orçamento usa o build clássico de scripts/qa-build.mjs.
Nos dois layouts, a prévia iniciada com 199 peças mostrou o aviso e focou
a torre após **Usar progresso**. O ícone permaneceu no mapa após **Continuar**.

A etapa sandbox da base também aguardava o painel da batalha no teste
de migração de conquistas de uma jornada antiga com 200 peças. Esse save
abre o aviso da Torre Branca no mapa. O teste agora usa **Continuar**, volta
à aba **Batalha** e confere após recarregar que o aviso não se repete e os
dez pontos da primeira vitória continuam creditados uma única vez.
