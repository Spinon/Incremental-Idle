# [DEV] BIOME-01 | Deserto

Estado: Parcial. Base implementada em DEV, com placeholders no lugar da arte.
Pedido no chat DEV em 27/12/2026. Faz parte de [FUTURE-01](FUTURE-01.md#proposta-técnica-e-ordem).

## Entradas

| ID | Estado | Entrega |
| --- | --- | --- |
| BIOME-01A | Validado localmente | Bioma no mapa e no save: peças do deck, magias, mercado de peças, dungeon, névoa, caçadas e escoltas usam o bioma atual. |
| BIOME-01B | Validado localmente | Cinco inimigos com atributos, elemento, fraquezas e uma dinâmica própria cada. |
| BIOME-01C | Placeholder | Cor do tile e quatro props do mapa. |
| BIOME-01D | Placeholder | Fundo e título da arena e do miniplayer. |
| BIOME-01E | Validado localmente | Chegar ao Deserto jogando, pela Torre Branca, que começa a surgir após 200 peças colocadas na Floresta. Ver [WHITE-01](WHITE-01.md). |
| BIOME-01F | Inimigos integrados | Animações e camadas das cinco famílias do Deserto. Este lote não altera peças, adereços do mapa ou cenários. |

Propostas separadas para este bioma: [ARENA-01](ARENA-01.md) e [OASIS-01](OASIS-01.md).

## Regras

- `map.biome` é o bioma do mapa aberto. Mapas salvos sem o campo são
  Floresta. Valor desconhecido invalida o save, sem substituí-lo.
- Acesso: a Torre Branca começa a surgir no mapa após **200 peças colocadas
  na Floresta**. Só por ela se chega ao Deserto (Lucas, 27/12/2026).
- Toda jornada nova começa na Floresta, inclusive após derrota, reinício
  manual ou falta de encaixes. Os dois últimos ainda têm decisão pendente
  em [FUTURE-01](FUTURE-01.md#pendências-de-design).
- O bioma não altera os sorteios de peças: mesma semente, mesmas conexões
  e níveis. A Floresta mantém seus resultados anteriores.
- Baús e Torre Azul continuam com o Demon nos dois biomas. O fugitivo das
  caçadas a NPC continua sendo o Bandido. Dungeon mantém o visual de pedra.

## Inimigos

Mesmo orçamento de pontos da Floresta (5 + 4 por nível; Múmia 7, como o Slime).
Decisão de Lucas (27/12/2026): o Deserto é um pouco mais forte que a Floresta,
e a diferença vem da **dinâmica dos inimigos**, não de atributos inflados.

| ID | Nome | Papel | Ataque | Fraquezas |
| --- | --- | --- | --- | --- |
| `scorpion` | Escorpião | Resistente e preciso | Veneno, 30% | Gelo |
| `sand_serpent` | Serpente das Areias | Dano alto, pouca vida | Físico | Gelo, raio |
| `mummy` | Múmia | Lenta, muita vida | Maldição, 20% | Fogo, luz |
| `vulture` | Abutre | Mais rápido e esquivo | Físico | Raio |
| `fire_djinn` | Djinn de Fogo | Mágico, Fúria forte | Queimadura, 25% | Gelo, abismo |

### Dinâmica

Campo `trait` do monstro, com regras em [combat.ts](../../src/modules/fight/combat.ts).
Nenhuma usa sorteio novo, então a Floresta mantém os mesmos resultados.

| Inimigo | `trait` | Regra | Resposta do jogador |
| --- | --- | --- | --- |
| Escorpião | `venom` | Cada novo veneno soma ao anterior, até 4 vezes a força de uma picada | Encerrar rápido |
| Serpente das Areias | `ambush` | Ataca primeiro, e todo golpe que acerta nesse turno é crítico | Entrar com vida cheia; esquiva |
| Múmia | `bandages` | Recupera 4% da vida quando a vez passa a ela, até o turno 8 (quatro vezes). Não recupera enquanto queima | Magia ou arma de fogo |
| Abutre | `scavenger` | Dano cresce com a vida que falta ao herói: +75% com metade, até +150% | Curar cedo |
| Djinn de Fogo | `kindling` | A Fúria enche duas vezes mais rápido enquanto o herói queima | Gelo; encerrar antes da Fúria |

A recuperação da Múmia aparece no registro da batalha como **Bandagens**.
Um texto em PT/EN (`src/data/traits.ts`) explica cada regra na aba
**Estatísticas** da batalha e nos detalhes da casa no mapa.

### Medição

`node scripts/biome-duels.mjs [níveis acima]`: 400 lutas por espécie, herói
sem equipamento, magia ou grupo. Médias de cada bioma:

| Nível do herói | Inimigo | Vida restante, Floresta → Deserto | Vitórias, Floresta → Deserto |
| ---: | --- | --- | --- |
| 10 | Mesmo nível | 76% → 71% | 100% → 100% |
| 25 | Mesmo nível | 72% → 63% | 100% → 100% |
| 50 | Mesmo nível | 55% → 46% | 98% → 97% |
| 10 | 6 níveis acima | 14% → 9% | 42% → 32% |
| 25 | 6 níveis acima | 31% → 25% | 71% → 63% |
| 50 | 6 níveis acima | 34% → 27% | 74% → 65% |

A vida restante conta zero nas derrotas.

`node tests/balance.mjs --biomes`: 1 h por espécie, três sementes, casa fixa,
machado, sem mortes. Vitórias médias:

| Nível | Floresta | Deserto |
| ---: | ---: | ---: |
| 20 | 449 | 407 |
| 60 | 282 | 269 |

XP e ouro por inimigo seguem a fórmula comum. Decidir em WHITE-01 se o
Deserto deve pagar mais pela dificuldade extra.

## Placeholders a substituir

| Peça | Onde | Formato esperado |
| --- | --- | --- |
| Inimigos (emoji) | `MONSTER_PIXEL_SPRITES` em `src/components/icons/MonsterSprites.tsx`, pelo ID | Variantes normal, incomum, raro, épico e único, como os atuais |
| Chão | `--tile-ground` em `src/components/map/tile-art.css` | Cor lisa `#dcbf83`; a Floresta usa quatro variações em `ground.png` |
| Props | `src/assets/tiles/desert-props-placeholder.svg` | Quatro células de 12 × 12: cacto, pedra, crânio, arbusto seco |
| Arena | `.arena-bg--desert` em `src/index.css` e `.mini-arena` em `MiniBattlePlayer.css` | Faixas de cor; a Floresta usa nove quadros |

Estradas e ícones de evento são os da Floresta.

## Como testar

`npm run dev`, **Jogar local**, Configurações, **DEV · Nova jornada**, Deserto.
Troca o mapa local e mantém o herói. Não aparece com conta conectada nem
no build publicado. Morrer leva de volta à Floresta.

## Como adicionar outro bioma

1. ID em `BIOMES` (`src/types/map.ts`) e textos em `src/data/biomes.ts`.
2. Monstros em `src/data/monsters.ts`, no fim da lista.
3. Cores e props em `tile-art.css`, arena em `src/index.css` e `MiniBattlePlayer.css`.
4. `npm test`, `npm run content` e `node tests/balance.mjs --biomes`.

## BIOME-01F · Sprites de combate da 1.0.64

O [catálogo aprovado](https://drive.google.com/file/d/1v84-vkZTKGqV1uMM7t0WdNANsMl8EDhz/view) identifica as bases e os acessórios. A mesma entrega cobre as seis famílias da Floresta, inclusive o encontro especial com o Demônio. Os 15 visuais de cada família são uma matriz de verificação. O tesouro continua usando o Demônio Dourado normal.

- Para reproduzir as folhas, extraia os projetos de base e acessórios sob a mesma pasta, instale as dependências do gerador de Gume v2 e rode `node scripts/pack-monsters.mjs <pasta>`. O build normal usa os PNGs já prontos de `src/assets/monsters`.
- Uma folha por camada, com repouso em cima e ataque embaixo. As armas de Gume substituem as duas lâminas sob os dedos. As variantes de Seiva incluem a fruta. Siroco Único inclui a gola. Zafir conserva a chama original separada do ator, sem o novo efeito experimental.
- Conferência contra as fontes em 6.960 composições de quadros e 2.000 amostras por trajetória. Chromium com dados sintéticos nas duas interfaces e no miniplayer, em PT e EN, desktop e celular emulado. Conferidos 1×, 3×, pausa e movimento reduzido. O contato segue o evento existente. As regras, o save e o Guardião não mudam.
- `node --test tests/monster-skins.mjs` confere dimensões, tempos e deslocamento nas três disposições de arena.

## Evidência

- `npm test`, com [regressões do bioma](../../tests/biomes.mjs).
- `node tests/sandbox.mjs testBiome`: mercado, recarga, save antigo e derrota.
- Suítes de navegador do `npm run qa`, uma a uma, e as duas simulações de 24 h.
  Histórico de mortes e atributos do inimigo agora carregam ao abrir a aba.
  Batalha em 898.812 de 900.000 bytes de JS ([PERF-02](PERF-02.md)).
- Chromium em 1280 e 390 px, em PT. Sem aparelho físico, Supabase real ou deploy.

### BIOME-01F · Projétil de Zafir no piloto DEV de arco

Zafir (fire_djinn) mantém o corpo, as variantes e o gesto de conjuração da 1.0.64. O [mesmo motor do arco](../../src/components/battle/shots.ts) anima quatro camadas independentes de fogo em nove quadros. A esfera sai aos 600 ms, atinge o arco ou escudo aos 800 ms e se dissipa até 1.100 ms. A chama da mão fica oculta durante o voo e a dissipação. Apenas Zafir lança o projétil entre os monstros.

Verificação local pelo piloto de [UI-ART-02](UI-ART-02.md) com os dois sentidos de voo, 11 silhuetas de alvo e separações de 175, 212 e 400 px em testes de trajetória. Regressões de relógio, pulo, repetição, efeitos do deserto, resgate, magias, herói e bioma passaram. As folhas de monstros da 1.0.64 e a lógica de combate permanecem intactas.
