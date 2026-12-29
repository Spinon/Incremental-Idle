# [DEV] OASIS-01 | Oásis

Estado: Proposta. Pedida em 27/12/2026.

Prioridade sugerida: normal

Depende de: [BIOME-01](BIOME-01.md). A arte do espaço depende da ART.

## Objetivo

Um espaço especial no mapa do Deserto que recupera toda a mana do herói.

## Comportamento

- Ao chegar, a mana vai ao máximo atual do herói.
- Só aparece no Deserto. As regras de [névoa](WORLD.md) ainda não filtram
  espaços por bioma; incluir essa condição.

## A definir

- Uso único, recarga por tempo ou a cada visita.
- Frequência no mapa e se a exploração automática deve procurá-lo.
- Se há luta na casa e se exploradores do grupo também usam.

## Critérios de aceite

- [ ] Mana cheia ao chegar, igual no jogo ativo e no progresso offline.
- [ ] Nunca aparece na Floresta, nem muda os sorteios de mapas existentes.
- [ ] Recarregar a página não repete o efeito.
- [ ] Textos PT/EN, ícone provisório, `npm run content` e testes de mundo.
