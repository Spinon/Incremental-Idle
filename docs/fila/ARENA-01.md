# [DEV] ARENA-01 | Arena contra outros jogadores

Estado: Proposta. Pedida em 27/12/2026. Escopo e recompensas a definir por Lucas.

Prioridade sugerida: normal

Depende de: [BIOME-01](BIOME-01.md) e acesso ao Deserto por [WHITE-01](WHITE-01.md), ambos em DEV.

## Objetivo

Um local de Arena no bioma Deserto. O jogo busca informações de outros
jogadores e sorteia um deles para lutar contra o personagem.

Não confundir com a tela de batalha, que o código também chama de arena.

## A definir

- Escopo: como entrar, quantas lutas, limite de tentativas, faixa de nível
  do adversário e o que acontece na derrota.
- Recompensas.
- Quais dados do outro jogador entram na luta e aparecem na tela, e se ele
  pode optar por não participar.
- O que fazer sem conexão, em jogo local e durante o progresso offline.

## Restrições conhecidas

- Hoje cada conta só lê os próprios saves. Será preciso uma cópia pública
  mínima do personagem, servida pelo servidor, sem abrir o save. Isso exige
  migração com autorização explícita.
- O servidor não valida o conteúdo dos saves. Um adversário adulterado é
  possível; resolver antes de dar recompensa competitiva ou ranking.
- Só o save principal de conta autenticada é elegível
  ([ADM-05](ADM-05.md)). Sandboxes ficam de fora.
- Usar o motor de combate compartilhado, com semente reproduzível.

## Critérios de aceite

A escrever depois de definidos o escopo e as recompensas.
