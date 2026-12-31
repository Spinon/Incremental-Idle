# [DEV] WORLD | Grid, deck, fog e exploração

Validação local no worktree `codex/ii-modular`. Sem alteração de banco.
Biomas: `forest` e `desert` ([BIOME-01](BIOME-01.md)). O jogo começa em
`forest`; `desert` abre pela [Torre Branca](WHITE-01.md).

## Regras e extensão

- [Grid](../../src/modules/world/grid.ts): prévia, encaixe manual e automático
  compartilham restrições. Exige pelo menos uma conexão recíproca, sem saídas
  contra paredes ou para fora da dungeon. A busca visita apenas arestas válidas
  e usa a ordem das conexões para desempatar. O limite de nível vale para
  casas inexploradas no automático, não para caminhos manuais.
- [Deck](../../src/modules/world/deck.ts): apenas caminhos. A jornada começa
  com três peças e mais cinco fáceis. O mapa persiste o estado dos sorteios
  (`worldRng`) para geração, ações, encontros e dungeon. O mercado mantém
  sua própria oferta. Olhar uma região não consome o próximo sorteio do deck.
- **Mercado inicial.** Cada nova jornada na Floresta reserva um mercado comum
  a 5–10 casas de (0, 0), ao norte, sul, leste ou oeste. A posição depende da
  semente da névoa. A visibilidade segue a regra normal e o jogador precisa
  ligar a trilha para entrar. Outros mercados ainda podem aparecer. A reserva
  não altera o baralho nem acrescenta locais a mapas já salvos.
- **Automático.** O encaixe continua por sorteio entre as opções válidas e o
  movimento busca a casa inexplorada mais próxima dentro do limite de nível.
  Mercados e torres não recebem prioridade. O jogador decide se vai ligar a
  trilha até a Torre Branca e precisa escolher enfrentar o Guardião.
- [Fog](../../src/modules/world/fog.ts): em uma casa nova, a semente da
  jornada e a coordenada definem a chance de 5%. Os pesos, o nível e os
  requisitos são avaliados na primeira revelação. Resgate: mínimo de 200
  peças colocadas. Encaixar ativa o que já está no grid; não sorteia,
  nem reaplica o mínimo. Caçadas reservadas têm precedência. A dungeon
  usa o evento do chefe da própria instância, sem sorteio do mundo.
- Acima de 4.000 casas, a limpeza mantém os especiais e só descarta vazios
  distantes reproduzíveis. Vazios antigos que mudariam pela nova semente são
  mantidos. O limite é um gatilho de limpeza, não um teto para os especiais.
  O cache da visão não é salvo e não compartilha dados entre slots.
- [Encontros](../../src/modules/world/encounters.ts): entrada recebe dados e
  devolve inimigo ou missão. O store despacha os efeitos. Todo teleporte
  por magia bem-sucedido durante uma luta conta como fuga: sem vitória,
  crédito de abate, resgate ou recompensa do encontro abandonado.
  Na Torre Azul explorada, abre o interior. No mapa, o ciclo normal inicia
  o encontro do destino. Sem destino elegível, o combate continua.
  Mantém custo e recarga. A nova tentativa não repete XP de exploração.
  Saves antigos sem origem usam a posição ainda conhecida antes do teleporte.
  Não existe histórico para reconstruir um deslocamento anterior ao upgrade.

Para adicionar um espaço, declare o tipo em `src/types/map.ts`, cadastre
peso, condição e, se necessário, fábrica em `SPECIAL_GRID_SPACE_RULES`.
Use o gerador recebido, sem consultar relógio ou stores. Registre a entrada
em `SPECIAL_SPACE_HANDLERS` ou forneça `specialEncounter` com o script de
vitória pertinente. Teste os dois lados do limite e um retorno após fuga.
Para um bioma novo, siga [BIOME-01](BIOME-01.md#como-adicionar-outro-bioma). Não adicione um segundo sorteio no encaixe.

## Reprodução

- `node --test tests/floors.mjs` verifica a distância e a ligação por peças
  compatíveis em 512 sementes, cobrindo as 24 posições possíveis. Confere
  também os sorteios do baralho e a ausência dessa reserva no Deserto.
- `node tests/sandbox.mjs testStartingMarket testWorldPlacement` usa Chromium
  com API simulada. Verifica a entrada, recarga, reinício e o mesmo encaixe
  automático com e sem mercados ou Torres Brancas nas demais saídas.
- `node scripts/inspect-world.mjs 42 200 10 desert`: semente, peças já colocadas,
  nível e bioma opcional (`forest`). Mostra deck, total de encaixes e cada especial com a mesma rotina
  de entrada, de forma isolada. Compare com `42 199 10`. Não lê saves.
- `node --test tests/world-grid.mjs tests/world.mjs`: 17 testes, incluindo
  4.096 combinações de encaixe, 4.096 pares de rota, poda e retomada.
  Conjunto de regressão com HERO, LOOT, FIGHT, progressão e saves: 173 testes.
- `node tests/sandbox.mjs testWorldEscape testWorldOrigin testWorldPlacement testWorldConflict`:
  Chromium com API simulada. Fuga comum e para a torre, recarga, nova
  tentativa, baú não concedido, encaixe, visão e conflito de sorteios com a mesma data.
- `tests/supabase-local/test.ps1 -Suite browser`: serviços locais isolados,
  contas sintéticas, troca de sessão, importação, OTP e sandbox. Sem produção.
- Build de Pages com o aviso de tamanho já acompanhado em PERF-02.
  [OFFLINE-01](OFFLINE-01.md) acompanha o tempo da prévia. GAME-01 ainda
  precisa provar a equivalência de uma jornada inteira. SCENE assume
  interiores e dungeons; PARTY assume seguidores, missões e movimento.
