# [DEV] FIGHT | Combate por encontro

Integrado em DEV, sem SQL nem mudança de versão do save. A unidade comparada
é o encontro já iniciado, não uma hora inteira de exploração.

## Regras

- [Combate](../../src/modules/fight/combat.ts) resolve contato, acerto,
  esquiva, bloqueio, fúria, rotação do chefe, combos, troca de atacante
  e efeitos periódicos. Recebe dados de armas, buffs e sorteio por parâmetro.
  O primeiro efeito letal encerra o processamento. Gravidade é consumida na
  troca; recargas e efeitos de rodada avançam quando a vez passa ao inimigo.
- `trait` dá uma dinâmica por espécie, sem sorteio próprio. Só o Deserto usa
  ([regras](BIOME-01.md#dinâmica)). O herói começa atacando, exceto contra
  `ambush`.
- [Store](../../src/store/battleStore.ts): `advanceSwing` é o caminho comum.
  [Relógio](../../src/modules/fight/timeline.ts) consome o tempo por etapa, fora
  da arena e do miniplayer. O relógio preserva o restante da etapa na pausa
  e troca de velocidade. Contato a 40% de 2.000 ms, espera de 1.600 ms ou
  350 ms no combo, antes de aplicar velocidade. A recarga retoma o tempo
  restante salvo; sem relógio, retoma do início da etapa, sem repetir dano.
- Pulo manual exige encontro ativo na cena de mapa, identificador atual e
  uma carga inteira disponível. `simulateBattle` percorre as mesmas etapas,
  sem espera visual. Após 2.000 golpes sem desfecho, devolve o controle ao
  relógio ou ao próximo passo offline, sem nova cobrança. A prévia não usa
  cargas. Após resgate, a casa explorada e sem oferta pendente no mapa é
  tratada como caminho ao reentrar. A oferta permanece na aba Grupo.
- [Mana](../../src/modules/hero/stats.ts): arredondar o custo da raridade,
  multiplicar por `1 - desconto` (cajado no primeiro slot), dividir por
  `1 + 0,04 × Inteligência efetiva`, arredondar e limitar a pelo menos 1.
  O cajado continua reduzindo a recarga em todos os slots. Arena, miniplayer,
  grimório e conjuração usam a mesma função. Auto-uso reavalia vida, alvo,
  recarga e mana por slot; não continua após morte. Não restaurar atributos
  de outro inimigo ao limpar um debuff.

## Save e equivalência

- Save v2: campos opcionais `hitLanded`, `skipSpent` e `combatRng`.
  Últimos 20 registros em ordem decrescente. Em save antigo ativo com zero
  golpes restantes, concluir recuperação em vez de acertar de novo. Sem
  cursor, começar uma sequência local; não reconstruir sorteios antigos.
  O identificador usado para rejeitar cliques atrasados é local à sessão.
  Conflito de sorteios em revisões de mesmo horário exige escolha explícita.
- Mesmo gerador do CORE, fluxo independente da progressão. Atributos do
  monstro, contatos, efeitos elementais, caos e drops de vitória usam o
  cursor salvo. Item e baú da vitória usam o cursor anterior ao sorteio
  para compor o ID, sem depender da hora. Não alterar a ordem dos sorteios
  sem rever os testes de replay.
- GAME-01 parcial: mesmo estado, seed e comandos, sem regeneração externa
  entre golpes. Exigir igualdade exata do log, turnos, vencedor, vida,
  efeitos, mana, recargas, XP, ouro, itens e baús com IDs, progresso das
  armas, recursos mágicos e cursor final. Só o pulo manual gasta uma carga.
  Cobertos normal, predador, chefe com fúria e tesouro. Script de retorno
  e resumo da Torre Vermelha são validados separadamente no teste de LOOT.
- A comparação de sessões com regeneração, movimento e automação está em
  [GAME-01](GAME-01.md). A prévia usa o Worker de [OFFLINE-01](OFFLINE-01.md).

## Validação local

- `node --test tests/fight.mjs`: casos de relógio, combate, dinâmicas do Deserto e save.
  Com HERO, LOOT, progressão, agendamento, relógio do servidor, journal
  e validação de saves: 156 testes aprovados.
- `node tests/sandbox.mjs`: Chromium com API simulada. Recorte:
  `testHero testFightSpells testFightClock testFightSkip testFightReplay testFightTraits testFightRescue testFightConflict`.
  Inclui aba de mapa, pausa após contato, clique duplicado, troca no mesmo
  ciclo, limite de 2.000 golpes, resgate offline e recarga, mana em PT
  desktop e EN a 390 px. Com 25 de Inteligência, o exemplo de 12 de mana
  com cajado passou a 6 e pode ser lançado com o saldo exato.
- `tests/supabase-local/test.ps1 -Suite browser`: regressão de contas, OTP,
  importação e sandboxes sintéticos em serviços locais. Não é teste do
  balanceamento nem de publicação. `npm run build:pages` passou com o aviso
  de tamanho de App (PERF-02).
