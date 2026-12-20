# [DEV] SCENE | Interiores e dungeons

Escopo local em `codex/ii-modular`. Sem migração de esquema nem integração
de arte nova. As magias de teleporte continuam seguindo a fuga de WORLD;
o salto entre torres exploradas não é uma magia em combate.

## Regras

- [Saída](../../src/modules/scene/interiors.ts): Mercado, Mercado de Tiles,
  Torre Vermelha e Torre Azul usam o primeiro passo de uma rota conectada
  até o destino, inclusive pela entrada. Sem rota, preferem outra saída,
  ou a própria entrada se for a única. Um alvo alcançado ou inválido é limpo.
- Na Torre Azul, o automático compara a distância de Chebyshev até o alvo.
  Só salta para uma torre explorada, estritamente mais próxima, com rota
  para o alvo. Empate ou ausência de alternativa usa saída normal.
  O botão de saída não teleporta. Vencer o guardião preserva o alvo.
  Arena e miniplayer anunciam a mesma decisão. Cada interior tem sua
  [contagem de seis segundos](../../src/hooks/useInteriorTimer.ts), inclusive
  ao encadear duas torres. A interação pausa a contagem.
- O [adaptador do mapa](../../src/store/mapStore.ts) processa a chegada
  uma vez, incluindo a missão de movimento. O próximo interior ou combate
  é definido pelo tile de chegada. O automático offline usa as mesmas saídas
  sem esperar os temporizadores reais.
- [Dungeon](../../src/modules/scene/dungeon.ts): guarda o mundo, gera a
  instância com o sorteio de WORLD e restaura a torre explorada no fim.
  Sucesso e fracasso preservam o alvo externo se ainda for alcançável.
  As missões externas por coordenada não marcam, substituem ou recebem
  crédito por tiles da instância. Coletas sem coordenadas continuam contando.
  Um chefe sobrescrito por uma caçada antiga pode ser recuperado a partir
  dos dados originais da instância, sem consumir sorteios.
- O bloqueio exige deck cheio, nenhum encaixe e nenhuma rota conectada ao
  chefe. Não substitui um desfecho de combate pendente. O aviso de 2,5 s
  retorna ao interior; não dispara o reinício automático da casa. A vitória
  aguarda confirmação. Enquanto isso, a simulação não anda nem fecha o
  resumo, mesmo durante a prévia offline. Os recursos passivos continuam.

## Reprodução

- `node scripts/inspect-dungeon.mjs all 42 12 15`: modo, seed, nível da torre
  e nível do herói. Modos `boss`, `success`, `failure` ou `all`. Gera dados
  sintéticos e mostra os estados, sem ler contas nem gravar recompensas.
- `node --test tests/scene-interiors.mjs tests/scene-dungeon.mjs`:
  13 testes de roteamento, geração, restauração, legado e simulador.
- `node tests/sandbox.mjs testSceneTowers testSceneChain testSceneBlocked testSceneBoss`:
  Chromium com API simulada. Contagem entre torres, pausa, PT desktop e EN
  celular, mercados em sequência, guardião, deck, bloqueio, caçadas e vitória
  preservada na retomada offline. Os testes de LOOT e WORLD conferem prêmio
  único e fuga por magia.
- Regressão de contas em serviços isolados: `tests/supabase-local/test.ps1 -Suite browser`.
  Build de Pages conserva o aviso de tamanho de PERF-02.

## Próximas etapas

Para incluir um interior, registre a entrada em WORLD, implemente sua
decisão de saída em SCENE e faça o botão, o temporizador e o offline
chamarem a mesma ação. Teste chegada a outro interior e a uma luta.
PARTY centraliza os eventos de movimento e o reposicionamento do grupo.
[GAME-01](GAME-01.md) compara a jornada na aba e no Worker, incluindo
mercados, torres, derrota e o resumo de vitória da dungeon.
