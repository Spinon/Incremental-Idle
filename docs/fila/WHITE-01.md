# [DEV] WHITE-01 e WORLD-02 | Torre Branca e andares

Estado: implementado em DEV, validado localmente, com placeholders de arte.
Faz parte de [FUTURE-01](FUTURE-01.md#torre-branca). Libera o acesso ao
[Deserto](BIOME-01.md) no jogo normal.

Pedido de Lucas (27/12/2026): o Deserto só fica disponível após 200 peças
colocadas na Floresta, quando a Torre Branca começa a surgir. As demais
escolhas abaixo são da DEV e podem mudar.

## Regras

- **Surgimento:** com 200 peças colocadas no andar, a próxima casa especial
  revelada na névoa vira Torre Branca. Uma a cada 200 peças. Não usa sorteio
  novo: as outras casas não mudam. Conta a jornada atual e zera na derrota.
- **Entrada:** abre a sala da torre. O guardião só luta se o jogador escolher
  **Enfrentar**. No automático e offline, o herói passa pela sala e segue.
- **Guardião:** chefe com três magias, três níveis acima do herói (ou da peça,
  se for maior), raridade rara. Perder é uma derrota comum. Fugir com magia
  mantém a passagem fechada. A recompensa é a do chefe da Torre Azul.
- **Golpe anunciado:** durante a luta, ver [FIGHT-02](FIGHT-02.md).
- **Passagem:** vencer abre todas as Torres Brancas até o fim da jornada, sem
  nova luta. O jogador escolhe subir ou sair; nunca sobe sozinho.
- **Volta:** o herói chega ao Deserto em uma Torre Branca ao lado da casa
  inicial. Ela leva de volta à torre de onde ele saiu.
- **Dificuldade:** o contador de peças do Deserto continua o da Floresta,
  porque ele também define a força dos inimigos.
- **Derrota, reinício e falta de encaixes:** apagam todos os andares e fecham
  a passagem.

## Andares (WORLD-02)

- [Andares](../../src/modules/world/floors.ts): o andar aberto fica nos campos
  de sempre do mapa. Os outros ficam em `map.floors`, pelo bioma. Só o aberto
  é simulado. `FLOOR_KEYS` lista o que cada andar guarda: mapa, névoa, deck,
  posição, sorteios, ofertas, alvos de caçada e contador de peças.
- Save v2 com campos opcionais `floors` e `guardianDefeated`. Save antigo vira
  Floresta, sem outros andares. Andar incompleto ou com bioma trocado invalida
  o save.
- Missões guardam o bioma. Entrega, escolta, extermínio e caçada só avançam no
  andar de origem; coleta avança em qualquer um.

## Placeholders a substituir

| Peça | Hoje |
| --- | --- |
| Ícone no mapa | Torre Azul sem cor, em `tile-art.css` |
| Sala | Fundos da Torre Azul, em `WhiteTowerInterior.tsx` |
| Guardião (`white_guardian`) e alvos | Emoji e esferas, em [espaços de sprite](../../src/assets/sprites/README.md) |

## Pendências

- Balanceamento com jogadores reais. Medido só contra o Demon da Torre Azul,
  em simulação com heróis sintéticos.

## Evidência

- [Andares e surgimento](../../tests/floors.mjs), em `npm test`.
- `node tests/sandbox.mjs testWhiteTower testGuardianEscape`: percurso completo,
  recarga no Deserto, missão de outro andar, derrota e fuga.
- `testSessionReplay`, perfil `whiteTower`: jogo ativo igual ao Worker offline.
- Simulação de 24 h com as mesmas referências.
- Chromium em 1280 px (PT) e 390 px (EN). Sem aparelho físico, Supabase real
  ou deploy.
