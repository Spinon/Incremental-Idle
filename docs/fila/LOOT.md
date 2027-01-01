# [DEV] LOOT | Economia e recompensas

O lote original foi validado localmente. A prévia de pilhas inclui uma
migração SQL separada para futura homologação.

## Consumíveis na 1.0.71

Integração sobre e2e8af0 com as alterações de arena da 1.0.70.
Em 390 e 1366 px e níveis 1, 35 e 85, três usos pelo atalho a partir da
bolsa passaram de nove ações para quatro. A reposição após esgotar passou
de três para duas. Doze entradas viraram três pilhas. O mercado clássico
agora abre sob demanda para preservar o orçamento da batalha.

Um atalho automático anterior podia gastar uma unidade. Para não esgotar a
pilha inteira no primeiro offline, a migração marca esse vínculo com
`singleDose`. Se o ID mudou ou o vínculo foi absorvido por outra posição, a
regra fica desligada com o limite preservado. Mudar o item desarma a regra.
Para autorizar repetição, desligar e religar. Teste adicional de 15 bombas
confere que ficam 14 no jogo ativo, offline e após retomada.

### Como jogar

Em **Equipamento → Consumíveis**, cada linha mostra quantidade, raridade e
efeito de uma dose. **Usar** gasta uma unidade. **Fixar no 1** coloca a
pilha no primeiro atalho livre sem automação ativa. O número indica o
destino. Também dá para selecionar um espaço primeiro, arrastar ou trocar
a posição de uma pilha já fixada. Em telas estreitas, a busca fica em
**Filtros**. Na interface clássica, abra **Itens** e use o botão do teclado
para fixar. Há quatro espaços de atalho.

O contador no cinto e no miniplayer acompanha o estoque. O atalho desaparece
na última unidade. O número no canto mostra até 999 e passa a 999+ acima
disso. A quantidade exata fica na bolsa e no nome acessível do atalho.
Mana, vigor e cargas de Pular cheios bloqueiam o gasto. Itens com alvo no
mapa continuam aguardando uma escolha válida. A recarga é comum ao efeito,
inclusive entre raridades. O uso automático pode gastar novas doses da pilha
enquanto o critério estiver satisfeito, respeitando os mesmos intervalos e
o mesmo motor online e offline. O jogador pode desativá-lo em Uso automático.

### Dados e leitura de saves

- [Geração](../../src/formulas/items.ts) usa o nível de origem só para sortear
  a raridade. Os sorteios de efeito e atributo mantêm a ordem. Equipamentos,
  baús, peças e armas continuam com seus níveis.
- [Pilhas](../../src/modules/loot/consumables.ts) agrupam efeito e raridade.
  Tônicos separam também o atributo. As quatro raridades disponíveis em
  novos itens continuam sendo comum, incomum, rara e épica. Uma raridade
  antiga é preservada. Até 100 pilhas distintas, com entrada de doses nas
  existentes mesmo quando a bolsa está cheia. Cada oferta, drop ou recompensa
  fornece uma unidade por entrada. A compra confere a capacidade antes de cobrar.
- Na leitura do inventário, uma entrada sem `qty` vale uma dose. O primeiro
  ID identifica toda a pilha. O primeiro atalho válido de cada grupo permanece
  na posição original e os repetidos ficam livres. Os limites automáticos
  continuam nas posições originais. Não há truncamento na leitura.
- `qty` inclui todas as doses. O topo é a próxima a usar. Se houver potências,
  preços, durações ou recargas diferentes, `reserve` guarda os lotes seguintes
  em ordem de aquisição na bolsa. Assim, frascos antigos preservam seus efeitos.
  A descrição muda ao chegar a vez do lote seguinte. O validador rejeita
  totais inválidos, reservas de outro tipo e reservas que excedem a pilha.
  Uma oferta ou missão já gerada conserva o produto salvo até a entrega.
- O inventário, o envelope da nuvem e a coluna de versão passam para v3.
  Os outros oito stores permanecem em v2. A migração local usa o diário de
  gravação e guarda a cópia anterior. Restauração e importação convertem
  o inventário em memória e preservam a origem. O cliente 1.0.68 para na
  tela de versão mais recente. Ver [proteção no banco](../../supabase/README.md#pilhas-de-consumiveis-em-dev).
- O identificador de progresso inclui atalhos, quantidade, base, potência,
  preço, duração e recarga dos lotes na ordem de uso. Uma divergência com
  o mesmo relógio e ID, sem revisão remota já aceita, pede uma escolha.
  As quantidades de versões concorrentes nunca são somadas. A primeira
  sincronização após a mudança pode exigir reconciliação de um marcador antigo.

### Potência pelo herói e pela raridade

Lucas escolheu a escala pelo herói. Os coeficientes abaixo estão em teste.
O [gerador](../../src/formulas/items.ts) grava a base e o coeficiente.
A [mesma fórmula](../../src/modules/loot/consumableScale.ts) serve à bolsa,
loja, uso manual, atalho e simulação automática. Cada célula traz a potência
e o preço em ouro antes de descontos. Preços e recargas seguem a prévia e4200b7.

| Item | Comum | Incomum | Raro | Épico |
| --- | --- | --- | --- | --- |
| Vigor | 17,8% / 16 | 28,5% / 26 | 49,8% / 45 | 89% / 81 |
| Mana | 17,8% / 14 | 28,5% / 22 | 49,8% / 39 | 89% / 69 |
| Pular | 1 / 37 | 1 / 59 | 2 / 103 | 2 / 184 |
| Tomo, custo do nível | 0,1% / 23 | 0,2% / 37 | 0,4% / 64 | 0,8% / 115 |
| Escudo, vida máxima | 15% / 44 | 22% / 70 | 32% / 122 | 45% / 218 |
| Tônico fixo | 3 / 52 | 5 / 83 | 9 / 145 | 16 / 259 |
| Tônico percentual | 3,1% / 52 | 5% / 83 | 8,7% / 145 | 15,6% / 259 |
| Bomba, ataque | 150% / 39 | 225% / 63 | 325% / 109 | 450% / 195 |
| Enfraquecimento | 8,6% / 48 | 11% / 77 | 15,8% / 135 | 24,6% / 241 |
| Sincronia | 1 / 81 | 1 / 129 | 1 / 225 | 1 / 402 |
| Reaprendizado | 1 / 109 | 2 / 175 | 3 / 306 | 5 / 546 |

A bomba usa o ataque efetivo logo antes do uso, incluindo arma, bônus e
buffs. O dano é direto, sem novo crítico, defesa ou multiplicador de golpe.
A recarga de cinco turnos limita a contribuição contínua a cerca de 0,30–0,90
vezes o ataque por turno, em média, durante uma luta longa. O escudo usa a
vida máxima efetiva, recarrega em quatro turnos e preserva a soma de escudos
manuais. O automático espera o escudo anterior terminar. Os valores
arredondam para o inteiro mais próximo com mínimo de uma unidade.

O tomo usa o custo total salvo do nível atual. O XP já acumulado não diminui
a dose. O mínimo é 1/2/4/8 XP nos quatro níveis iniciais. Um tomo épico no
nível 1 vale 8 dos 102 XP necessários. O ganho usa multiplicador 1 para
não amplificar a fração pela segunda vez com carisma, equipamento ou buffs.
O excedente passa ao próximo nível. Tomos continuam manuais. Doses antigas
sem `basis` preservam o número original e a aplicação normal de bônus.
Duas doses de igual valor nominal e bases diferentes ficam em lotes distintos.

Exemplos com arma inicial padrão, um ponto por nível em força, vitalidade e
agilidade desde o nível 2, sem aliados, buffs nem equipamento extra. Cada
intervalo vai do comum ao épico.

| Nível | Ataque | Vida | Custo em XP | Bomba | Escudo | Tomo |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 6 | 30 | 102 | 9–27 | 5–14 | 1–8 |
| 60 | 183 | 1.682 | 671.376 | 275–824 | 252–757 | 671–5.371 |
| 100 | 303 | 2.802 | 7.418.232 | 455–1.364 | 420–1.261 | 7.418–59.346 |

O custo de XP cresce mais rápido após os níveis 50 e 60. A fração evita
que o tomo perca relevância. Considerando os dois sorteios do mercado, dez
efeitos equiprováveis, as chances de raridade no nível 60 e a compra de
todo tomo oferecido, o ganho médio esperado é de 0,065% de um nível por
mercado. A estimativa exclui baús e missões. Resta observar a frequência
real de aquisição e o uso com bônus extremos de ataque antes de ajustar
coeficientes. Guardar uma dose para mais tarde aumenta seu valor absoluto.

### Verificação desta prévia

- `node --test tests/loot.mjs` cobre dez efeitos em quatro raridades, limites,
  lotes mistos, conservação e reabertura do inventário.
- `node tests/inventory-actions.mjs` e `node tests/nova-browser.mjs` exercitam
  inventário, recarga, atalhos, miniplayer, toque e mouse em PT e EN.
- `node tests/sandbox.mjs testConsumableStacks testScaledDoses testSessionReplay` verifica loja,
  perda zero em compra recusada, pagamento único, doses automáticas e paridade
  com o Worker. `node tests/balance.mjs --xp` inclui uma pilha de quatro tônicos
  nos cenários de bônus. Usar apenas dados sintéticos.

- `node tests/stack-conservation.mjs ../legacy1068` comparou 5.000 doses
  reais do gerador da 1.0.68 e 5.000 do DEV em 100 bolsas sintéticas.
  Após três recargas, todas as doses saíram na ordem e potência esperadas
  por grupo. Houve 60 combinações de efeito, raridade e atributo.
- `node tests/stack-upgrade.mjs ../legacy1068` verificou o bloqueio da
  versão antiga e o uso real de uma pilha mista em 320 px PT e 1366 px EN.
  A dose antiga concedeu 73 XP. Após a recarga, o atalho concedeu 2.686 XP
  e subiu o herói do nível 60 para o 61. O valor da última dose mudou para
  2.877 XP e o atalho foi liberado ao usá-la.
- A simulação de 90 segundos com bombas e escudos automáticos e tomos
  manuais registrou 64 eventos e 12 desfechos idênticos no ativo, Worker e
  Worker reiniciado aos 8,4 segundos. O teste com PostgreSQL 17.10 observou
  espera real de dois escritores, erro 23514 no v2 e zero linhas afetadas
  pelo v3 desatualizado. Nenhum acesso a banco remoto.
- Ver também os [ensaios de versões e concorrência](../../supabase/README.md#pilhas-de-consumiveis-em-dev)
  e a suíte completa `npm run qa:full`. O teste opcional com POSTGREST_BIN usa o SDK
  Supabase contra PostgreSQL e PostgREST locais, com autenticação sintética. Os testes locais não dependem de dados reais.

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
