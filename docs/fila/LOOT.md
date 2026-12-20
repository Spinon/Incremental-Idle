# [DEV] LOOT | Economia e recompensas

Etapa validada localmente. Sem migração SQL. O combate continua no loop
atual até FIGHT. A revisão de balanceamento é de QA (BAL-01).

## Regras e integração

- [Encontros](../../src/modules/loot/encounters.ts): a primeira visita a um
  monstro ou Torre Azul sorteia ouro e XP do encontro. O mapa mantém o XP
  de exploração separado. A batalha carrega a recompensa até a vitória.
  Derrota limpa a recompensa do inimigo, sem desfazer a exploração.
- [Vitória](../../src/lib/victoryRewards.ts): apenas uma batalha encerrada
  a favor do jogador pode pagar. Marcar antes de emitir notificações ou
  completar missões. No save v2, `battle.encounterReward` e
  `battle.rewardsClaimed` são opcionais para leitura. Consumir os pendentes
  antigos do mapa uma vez, sem somá-los ao novo formato. Não reconstruir
  ouro de um save antigo que já o recebeu. A saída do mercado processa a
  casa de chegada uma vez; o loop offline preserva o próximo combate.
- [Entrega](../../src/modules/loot/delivery.ts): baús e missões distinguem
  quantidades aceitas e perdidas em PT/EN. A Torre Vermelha informa XP
  creditado e perda de equipamento. Exploração em grupo só registra item
  encontrado quando aceito. Falta de espaço não gera depósito futuro.
- [Equipamento](../../src/modules/loot/equipment.ts): comparação e troca
  de acessórios usam o espaço livre ou o pior equipado. Otimizar não perde
  itens de inventários antigos acima da capacidade.
- [Mercados](../../src/lib/marketPurchase.ts): a compra usa ID, posição,
  oferta persistida, Carisma efetivo, saldo e capacidade. Ambos os mercados
  registram compras na oferta. Comprar peça pode ultrapassar o limite de
  geração do deck. Compra recusada não cobra nem consome a oferta.
- [Armas](../../src/modules/loot/weapons.ts): manter bônus e efeitos por
  espaço ocupado e arredondar XP por mão (75% e 55%), mesmo para uma única
  arma de duas mãos. Forja exige nível máximo do tier e aço suficiente
  antes de debitar materiais. Comparar armas em QA antes de mudar a regra.

## Evidências locais

- `node --test tests/loot.mjs tests/loot-weapons.mjs`: 20 testes de tabelas,
  limites, persistência, entrega, equipamento, mercados, XP e forja.
  Com HERO, progressão, agendamento de saves, relógio, journal e validação:
  149 aprovados.
- `node tests/sandbox.mjs`: Chromium com API simulada. Para repetir só
  [os cenários de LOOT](../../tests/loot-browser.mjs), acrescentar
  `testVictory testLootLegacy testLootOffline testMarket testTilePurchase testFullLoot`.
  Inclui recarga, pagamento único, derrota, prévia em pausa, compras,
  capacidade e vitória da Torre Vermelha em PT desktop e EN a 390 px.
- `tests/supabase-local/test.ps1 -Suite browser`: regressão de login,
  importação, recuperação e isolamento de slots com contas sintéticas.
- `npm run build:pages`: aprovado com aviso de tamanho do pacote App (PERF-02).

## Limites

As tabelas aceitam sorteios controlados para teste. [FIGHT](FIGHT.md) passou
a usar a sequência do combate em drops de vitória e seus IDs. Outros fluxos,
como itens de missões, ainda usam `Math.random` e IDs legados. Os testes de pagamento
e o [recorte offline](OFFLINE-01.md) não substituem o replay de GAME-01
nem garantem atomicidade entre stores se o processo parar no meio da entrega.
