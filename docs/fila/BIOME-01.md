# [DEV] BIOME-01 | Deserto

Estado: Parcial. Base implementada em DEV, com placeholders no lugar da arte.
Pedido no chat DEV em 27/12/2026. Faz parte de [FUTURE-01](FUTURE-01.md#proposta-técnica-e-ordem).

## Entradas

| ID | Estado | Entrega |
| --- | --- | --- |
| BIOME-01A | Validado localmente | Bioma no mapa e no save: peças do deck, magias, mercado de peças, dungeon, névoa, caçadas e escoltas usam o bioma atual. |
| BIOME-01B | Validado localmente | Cinco inimigos com atributos, elemento e fraquezas. |
| BIOME-01C | Placeholder | Cor do tile e quatro props do mapa. |
| BIOME-01D | Placeholder | Fundo e título da arena e do miniplayer. |
| BIOME-01E | A fazer | Chegar ao Deserto jogando. Depende de WORLD-02 (andares) e WHITE-01 (Torre Branca). |
| BIOME-01F | Bloqueado pela ART | Trocar os placeholders pela arte aprovada. |

Propostas separadas para este bioma: [ARENA-01](ARENA-01.md) e [OASIS-01](OASIS-01.md).

## Regras

- `map.biome` é o bioma do mapa aberto. Mapas salvos sem o campo são
  Floresta. Valor desconhecido invalida o save, sem substituí-lo.
- Toda jornada nova começa na Floresta, inclusive após derrota, reinício
  manual ou falta de encaixes. Os dois últimos ainda têm decisão pendente
  em [FUTURE-01](FUTURE-01.md#pendências-de-design).
- O bioma não altera os sorteios de peças: mesma semente, mesmas conexões
  e níveis. A Floresta mantém seus resultados anteriores.
- Baús e Torre Azul continuam com o Demon nos dois biomas. O fugitivo das
  caçadas a NPC continua sendo o Bandido. Dungeon mantém o visual de pedra.

## Inimigos

Mesmo orçamento de pontos da Floresta (5 + 4 por nível; Múmia 7, como o Slime).

| ID | Nome | Papel | Ataque | Fraquezas |
| --- | --- | --- | --- | --- |
| `scorpion` | Escorpião | Resistente e preciso | Veneno, 30% | Gelo |
| `sand_serpent` | Serpente das Areias | Dano alto, pouca vida | Físico | Gelo, raio |
| `mummy` | Múmia | Lenta, muita vida | Maldição, 20% | Fogo, luz |
| `vulture` | Abutre | Mais rápido e esquivo | Físico | Raio |
| `fire_djinn` | Djinn de Fogo | Mágico, Fúria forte | Queimadura, 25% | Gelo, abismo |

`node tests/balance.mjs --biomes`: 1 h por espécie, três sementes, casa fixa,
machado, sem mortes. Vitórias médias:

| Nível | Floresta | Deserto |
| ---: | ---: | ---: |
| 20 | 449 | 432 |
| 60 | 282 | 276 |

O herói desse perfil é forte: a medida cobre ritmo, não risco de morte nem
fraquezas com magia. Decidir em WHITE-01 se o Deserto deve ser mais difícil.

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

## Evidência

- `npm test`, com [regressões do bioma](../../tests/biomes.mjs).
- `node tests/sandbox.mjs testBiome`: mercado, recarga, save antigo e derrota.
- Suítes de navegador do `npm run qa`, uma a uma, e as duas simulações de 24 h.
  Batalha em 898.563 de 900.000 bytes de JS: a próxima entrega precisa
  aliviar o pacote ou rever o limite ([PERF-02](PERF-02.md)).
- Chromium em 1280 e 390 px, em PT. Sem aparelho físico, Supabase real ou deploy.
