# [DEV] BAL-01 | Progressão e armas

Implementação local em DEV após a decisão de design. Referência: [fila DEV](../../FILA.md).

## Balanceamento por construção nativa

Quando a curva ou a fórmula compartilhada já consegue representar um ajuste,
mude primeiro os parâmetros de origem. Mantenha a regra no módulo do domínio
e os valores no cadastro ou configuração apropriada. Um novo conteúdo deve
poder usar o mesmo caminho de cálculo da prévia, da partida e do Worker.
Evite calcular um resultado para depois corrigi-lo com uma exceção por ID,
um desconto oculto ou uma segunda versão da mesma fórmula.

Multiplicadores continuam úteis quando expressam uma mecânica que o jogador
pode entender, como raridade, equipamento, efeito temporário ou avanço de
andar. A pergunta para a revisão é se o fator representa uma regra própria
ou apenas compensa uma entrada que já pode ser ajustada.

- **Guardião da Torre Branca.** Com a raridade Rara (+12), o orçamento
  `19 + 4 × nível` passou a `14 + 3,6 × nível`. A base é 2. A raridade soma
  12 e o crescimento permite décimos. O motor arredonda o orçamento após
  aplicar a escala de peças, antes da distribuição e da variação. O nível
  continua em `max(nível do herói, nível da peça) + 3`.
- **Experiência.** O ritmo de progressão vem da curva crescente de custo
  por nível. O ganho regular recebe o bônus da posição na jornada, sem
  descontar XP porque o herói atingiu um nível ou resolveu ficar em um
  bioma. A posição pertence à ordem da partida. Não codificar a identidade
  do bioma em cada recompensa. A regra de diferença de nível entre
  monstro e herói é independente e já existia na 1.0.72.

### Critério de QA

Compare pelo menos dois níveis de cada lado da mudança, várias sementes
pareadas e posições consecutivas da jornada. Confira valores antes e após
arredondar, limites, bônus e interações com equipamentos, tomos, missões,
armas e prêmios únicos. Teste saves legados perto de subir, recarga e
saldo excedente, inclusive no Worker. Meça jornadas desde o início com
recursos obtidos no jogo. Informe tempo observado, quantas chegaram ao
objetivo e quantas acabaram sem chegar. Equivalência algébrica antes de
arredondar não garante os mesmos resultados de combate ou progressão.

### Validação do retorno à Torre na 1.0.73

Em 24 sementes de mundo com quatro perfis (espada e escudo, espada e
adaga, arco e cajado), 87 de 96 jornadas chegaram a 200 peças em até
24 horas simuladas. Entraram na arena 79. Nove ficaram antes do marco
e oito não chegaram à luta após o aviso. Os perfis partilham sementes.

Com até duas doses e até quatro magias, 39/79 venceram de primeira
(49,4%). Após derrota, casa e encerramento do mapa, 40/40 voltaram em
até 24 horas adicionais, mediana 2h59min33s. A exploração gerou novos
recursos e níveis para o herói e o Guardião. Sem mudar de estratégia,
21/40 venceram ao voltar (60/79 acumuladas). Rever até quatro magias já
aprendidas e ajustar a cura automática de 72% para 80%, ainda com até
duas doses, recuperou 25/40 e levou a 64/79 (81,0%). A combinação de
até seis magias, equipamento e consumo ampliado chegou a 74/79.
As provas foram interrompidas perfeitamente pela automação. Esses
resultados descrevem uma simulação, sem estimar a execução humana.

## Regras atuais

- **Exploração:** o controle em Auto Move e Full Auto vai de +0 a +4 e
  Sem limite. O valor soma ao nível atual do herói, não ao do último inimigo.
  O antigo Seguro e saves sem preferência começam em +0; Arriscado vira Sem
  limite. A escolha persiste após reinício e na prévia offline. Alterar a
  escolha cancela o destino automático, mas não o escolhido pelo jogador.
- Vale para peças automáticas, incluindo elevação por caçada, rotas para casas
  inexploradas e saída temporizada de interiores. Não restringe ações manuais,
  travessia de casas exploradas, bônus de primeiro combate ou chefes. O deck
  comum chega a +2; os passos extras servem para casas de nível mais alto.
  **Bloqueio por nível é intencional**: não trocar, descartar, elevar o risco,
  reiniciar a jornada ou falhar a dungeon por isso. Um novo nível pode tornar
  uma peça elegível. O teste de impasse físico continua independente.
- **XP na 1.0.73.** Somar `12 × max(0, nível − 20)³` ao custo nativo antes
  do arredondamento final, fora do multiplicador tardio. O ganho regular
  recebe `1 + 0,5 × (posição − 1)`. Manter nível, XP e custo válido salvo até
  subir. Creditar o excedente e só então usar o novo custo. Sem custo
  válido, reconstruir a meta a partir do nível e saldo sem conceder níveis.
  Missões novas acompanham a curva. Missões já geradas preservam o prêmio. XP de monstro integral até cinco níveis abaixo, depois
  80/60/40/20% e zero a partir de dez. Usar o nível no início da liquidação
  para o combate e seu prêmio adicional. XP de casa e armas separado.
- **Grimório:** após cinco duplicatas consecutivas, o próximo fragmento
  pertence a uma palavra incompleta. Progresso zera o contador, salvo com
  a conta e o slot. Compras, créditos e prêmios compartilham a proteção.
  Catálogo completo não consome areia, crédito ou sorteio.
- **Mercado:** preço base de uma saída = 250 + L × (85 + 8 × min(L, 20)).
  Mesmos preços até o nível 20, multiplicadores por saída e descontos.
  No 60, 34.150 → 14.950. Sem aumento global de ouro.
- **Mochila:** só com auto-venda e a opção adicional ligadas, vender uma peça
  guardada pelos filtros de raridade e nível para receber um equipamento que
  seria perdido. Não vender melhorias nem seleções manuais nessa operação;
  não alterar compras nem venda normal no mercado. Desligado por padrão.

## Medições após as alterações

Somente perfis sintéticos. Mesmas sementes e equipamentos descritos no
histórico, salvo indicação. Em `node tests/balance.mjs --risk`, seis
jornadas de 1 h por linha e ajuste, com baús e auto-venda de comuns.
Valores médios de peças / mortes por jornada, incluindo novos mapas:

| Nível | +0 | +1 | +2 | +3 | +4 | Sem limite |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 60 | 31 / 0 | 217,7 / 2 | 456,5 / 4,7 | 456,5 / 4,7 | 456,5 / 4,7 | 456,5 / 4,7 |
| 85 | 26,5 / 0 | 331,7 / 3,5 | 483,2 / 5 | 483,2 / 5 | 483,2 / 5 | 483,2 / 5 |

- `--routes`: no alvo fixo em 24 h, XP médio / custo inicial de **89,84%**
  no 85 e **47,06%** no 100. Atendeu às duas faixas propostas. Não aplicar
  a estimativa ao primeiro nível de um save que ainda usa o custo antigo.
  A +0, todas as 18 jornadas com auto-venda terminaram com bloqueio de nível.
  Em 1 h sem limite, ouro médio de 3.261 no 60: o preço simples equivale a
  cerca de 4,6 h **se** esse ritmo fosse mantido. Não mede compra em jogo.
- A +0, nível 85, seis janelas de 24 h com apenas o peitoral equipado, a
  venda extra reduziu rejeições de 429 para 428. Em `--bag`, preenchendo os
  outros slots com raros sem atributos para isolar a proteção de melhorias,
  429 → 417. A opção não resolve sozinha a lotação com filtro de comuns.
  Não ampliar filtros nem vender melhorias sem nova decisão.
- `node tests/balance-magic.mjs`: 1.000 sementes. Medianas de areia até
  2 / 20 / 24 palavras: 3.915 / 563.516 / 1.209.225. Para 24, p90 de
  1.357.733 e mediana de 378 sorteios. Nenhuma sexta duplicata.
- `--weapons`: 48 janelas de 1 h no 60. Vitórias médias em ordem machado,
  espada + adaga, arco, cajado. T2 nível 19: goblin 228/210/249/167,
  lobo 378/365/415/285. T4 nível 39: goblin 319/260/334/167, lobo
  478/432/500/285. O perfil é físico e não lança magias; testar também
  com conjuração antes de comparar o cajado. Nenhuma mudança em armas.
- Referência de exploração de 24 h, semente 431: após a curva nova,
  432.000 passos individuais e 12.860 agrupados deram o mesmo resultado:
  6.558 batalhas, nível 86, 2.507.202 XP, 61.262 ouro, 102.686,1504 areia,
  mesmos cursores de combate e mundo. Referência da dungeon preservada.

## Histórico: revisão anterior à decisão

Base DEV `d422f16`. Só instrumentação de teste. A rodada original abaixo
foi reproduzida antes e depois da instrumentação com saídas idênticas.
Os recortes adicionais não fazem parte do QA obrigatório:

```sh
node tests/balance.mjs --routes
node tests/balance.mjs --risk
node tests/balance-magic.mjs
```

### O que limita a exploração

`--routes`: 54 prévias. Mesmo perfil, atributos, alvo inicial, 12 vagas e
três sementes por configuração de armas do ensaio original. Modos: alvo
fixo, exploração completa segura com opções padrão e a mesma exploração
com abertura automática de baús e venda de comuns. Sem exploradores,
compras, expansão de mochila ou intervenção do jogador. As jornadas começam
em 4× e podem mudar para 6× ao passar por interiores. Não são uma amostra
de contas reais nem um teste de dano isolado.

| Nível e janela | XP médio fixo / custo inicial | XP médio seguro / custo inicial | Ouro médio seguro, padrão → com automação | Última peça no seguro |
| --- | ---: | ---: | ---: | ---: |
| 60, 8 h | 122,2% | 163,4% | 1.193 → 2.117 | 3h57 a 7h38 |
| 85, 24 h | 55,5% | 74,7% | 1.104 → 1.449 | 3min25s a 5min43s |
| 100, 24 h | 21,8% | 33,1% | 1.747 → 3.491 | 3min27s a 3h02 |

Percentuais usam o custo do primeiro nível, não a fração acumulada de
vários níveis. As duas opções seguras deram o mesmo XP. Todas as jornadas
do nível 60 subiram ao menos uma vez; nenhuma do 85 ou 100 subiu.

- As 18 jornadas seguras distintas, com ou sem automações de inventário,
  terminaram com deck cheio, encaixe físico possível, mas nenhum encaixe
  elegível pelo nível. [tryAutoPlace](../../src/store/mapStore.ts#L495)
  filtra por nível; [canAutoPlace](../../src/store/mapStore.ts#L518) não.
  O [reinício](../../src/lib/session.ts#L113) consulta o segundo critério.
  O combate continua e subir de nível pode liberar uma peça. Não é um
  travamento da simulação. No 85, o mapa parou cedo, com 21 a 37 peças.
- No 85, mesmo com as automações, zero visitas ao mercado comum, três baús
  abertos e 402 de 474 equipamentos rejeitados (84,8%). Venda automática
  só no [mercado](../../src/lib/visitMarket.ts#L30). No 60, uma visita,
  sete baús abertos e uma unidade de aço somando as seis jornadas de 8 h.
  Ouro variou de 564 a 4.630; a peça de uma saída custa 34.150 no 60
  sem desconto. As amostras com mapa parado não calibram preço nem drop.
- `--risk`: 24 prévias de 1 h com abertura e venda ligadas. Seguro versus
  arriscado: no 60, média de 31 versus 457 peças e 0 versus 28 mortes
  totais; no 85, 26,5 versus 483 peças e 0 versus 30 mortes totais.
  Contagem inclui novas jornadas após derrotas. Não forçar modo arriscado.
  Uma semente no 60 teve 63 entradas na Torre Vermelha em uma hora;
  verificar revisitas separadamente, sem concluir que era a mesma torre.

### Propostas originais (substituídas pelas regras acima)

1. **Exploração primeiro.** Testar, só no mapa externo em automático
   seguro, a troca de uma peça acima do nível por uma elegível quando
   o deck estiver cheio, sem encaixe seguro nem destino acessível.
   Preservar o restante do deck, não falhar missões, não alterar fog,
   não entrar em risco e não repetir trocas sem limite. Comparar com a
   alternativa de aguardar o próximo nível. Exigir paridade online/offline
   e testar o caso de bloqueio puramente geométrico à parte.
2. **Economia.** Repetir com a exploração destravada, mais sementes,
   mochilas expandidas e exploradores. Investigar perda acima de 20% com
   venda configurada. Medir tempo para uma peça simples (alvo proposto:
   até 8 h no 60) e para o primeiro aço. Não aumentar ouro global agora.
3. **Progressão.** Preservar até o nível 60. Testar em simulação o
   multiplicador tardio de 1,05 até 60 e 1,03 por nível adicional, sem
   mudar o termo base. No 85, custo 5.221.372 → 3.228.366; no 100,
   16.009.707 → 7.418.232. Com o mesmo XP fixo medido, seriam 89,8%
   e 47,1% em 24 h. É uma projeção, não uma simulação da nova regra.
   Metas propostas: 80–100% e 40–55%. Revalidar missões, pois o
   [prêmio](../../src/formulas/quests.ts#L115) acompanha a curva, e manter
   o custo já salvo até o próximo nível. Avaliar também redução gradual
   de XP em vez do corte abrupto em seis níveis de distância.
4. **Armas.** Preservar bônus e 75% + 55% por ora. Diferença de vitórias
   por hora no controle de 50, 60 e 85 abaixo de 2,3% em módulo. O teto
   e a disponibilidade de aço pesam mais nesta amostra. Antes de mudar,
   testar outros tiers, arco, cajado e inimigos distintos.
5. **Grimório.** [1.000 sementes](../../tests/balance-magic.mjs), de 1 a
   1.000, só compras, sem créditos ou criação de magias. Medianas de areia
   acumulada: 3.915 para duas palavras, 632.044 para 20 e 2.117.549 para
   24 (p90 de 2.742.024 para 24). Com 23 conhecidas, o custo de 5.366
   e chance útil de 1/24 implicam 128.784 de areia em média **por próximo
   fragmento útil**, não pela última palavra inteira. Testar proteção
   contra duplicatas após cinco tentativas sem avanço, mantendo o custo
   e as raridades. Não é uma estimativa de dias de jogo.

## Histórico do controle original

## Hipóteses e limites

- A partir de 50, o custo do próximo nível pode crescer mais depressa que
  o XP/h. Comparar a fração desse custo ganha em 1 h nos níveis 50, 60 e 85.
  Medir a primeira subida a partir do 60 em 8 h, sem extrapolar taxas.
- O machado deve concentrar os dois créditos no mesmo progresso e antecipar
  a necessidade de aço. Isso não implica vitória mais rápida: medir também
  p50/p90 e ativações, não só ataque nominal.
- Critérios técnicos: relógio e XP inteiros sem tolerância; apenas vitórias
  liquidadas no alvo fixo; repetição idêntica das métricas de controle.
  Tempo de combate na resolução de 200 ms do motor, não no relógio da máquina.
- Referências propostas para discussão, não metas aprovadas: manter ao menos
  uma subida em 8 h no nível 60 e investigar diferença superior a 10% nas
  vitórias/h entre configurações no mesmo nível. São limites exploratórios
  definidos após o piloto de 1 e 4 h, não um teste estatístico nem autorização
  para mudar curvas. Não há meta acordada para o nível 85.

## Reprodução

Na raiz de `codex/ii-modular`, com dependências instaladas e Chromium do
Playwright disponível, executar `node tests/balance.mjs`. O [ensaio](../../tests/balance.mjs)
imprime JSON por cenário, na ordem das sementes, seguido de `BAL-01 OK`.
Base local 1.0.61 (`5701f75` **mais alterações não commitadas**, inclusive o
motor modular). Node 24.15.0, Vite 8.0.14, Chromium 148.0.7778.96.

- Página vazia em loopback, Vite sem config do projeto nem arquivos de
  ambiente, cache temporário exclusivo. Playwright só libera GET na origem
  local e bloqueia WebSocket e service workers. Sem app, login, banco,
  adaptador de gravação ou aceite de prévia.
- O [observador](../../tests/balance-worker.mjs) importa o [Worker real](../../src/lib/session.worker.ts)
  e lê as stores sem modificar ações. Um Worker descartável por prévia.
  Sementes de combate 1701, 1702, 1703; grupo, progressão, mundo e baús usam
  respectivamente +1, +2, +3 e +4. O mesmo início não garante os mesmos
  sorteios posteriores: cada efeito pode consumir números diferentes.
- Herói L, XP, ouro, areia e cargas iniciais zero. Força e agilidade L cada,
  vitalidade ⌊L/2⌋, destreza ⌈L/2⌉, quatro pontos livres. Peitoral sintético
  com defesa L e HP 8L, sem alegar disponibilidade por drop. Velocidade 4×,
  armas T1 nível 9 sem XP. Sem seguidores, exploradores, conjuração, troca
  de itens, alocação ou forja. Um piloto sem peitoral com outros atributos
  perdeu o controle do alvo após derrota e foi excluído.
- Casa (0,0), manual, monstro normal `goblin` de nível base L. Primeira
  entrada inédita com exploração, inimigo enfurecido e recompensa de encontro;
  revisitas no nível base. Nos controles de diferença de nível, a casa já
  começa explorada. Uma derrota, outro alvo ou saída do mapa invalida a série.
- TTK: do início da prévia ou da liquidação anterior ao `swing` vencedor,
  sem espera pós-vitória. Só lutas com `settle` dentro da janela. Percentis
  por posto superior entre todas as vitórias das três sementes. XP do herói
  soma custos de níveis ultrapassados ao saldo final. Tempos são de jogo
  offline, não medições de desempenho do Worker.

## Evidência local

`BAL-01 OK`: 36 prévias (6 cenários × 2 configurações × 3 sementes),
13.467 vitórias. Mais duas repetições da semente 1701 (60, 1 h, ambas as
configurações) reproduziram exatamente as métricas, inclusive a sequência
de TTK. Repetições excluídas das tabelas. Nenhuma requisição externa observada.

**Uma hora offline.** Vitórias em ordem de semente. XP médio por prévia,
arredondado; percentual calculado antes de arredondar. Par = espada + adaga.

| Nível | Armas | Vitórias | TTK p50 / p90 (s) | XP médio | Custo do próximo | Fração |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 50 | Machado | 227 / 218 / 218 | 15,0 / 20,0 | 96.880 | 266.996 | 36,29% |
| 50 | Par | 220 / 212 / 217 | 15,0 / 22,2 | 94.921 | 266.996 | 35,55% |
| 60 | Machado | 197 / 198 / 195 | 17,4 / 22,2 | 103.194 | 671.376 | 15,37% |
| 60 | Par | 193 / 196 / 194 | 17,4 / 24,6 | 102.044 | 671.376 | 15,20% |
| 85 | Machado | 162 / 166 / 163 | 20,0 / 29,4 | 120.969 | 5.221.372 | 2,32% |
| 85 | Par | 167 / 164 / 161 | 22,2 / 29,4 | 121.235 | 5.221.372 | 2,32% |

O XP/h absoluto aumentou, mas o [custo](../../src/modules/hero/resources.ts)
inclui o fator 1,05 elevado a L − 50 acima de 50. O custo no 85 é 19,6 vezes
o do 50. A diferença de vitórias médias (machado/par − 1) foi +2,2%, +1,2%
e −0,2%, abaixo do limiar exploratório. No 85, menor mediana não significou
mais vitórias. Nenhuma prévia de 1 h subiu de nível.

**Oito horas a partir do 60.** Todas chegaram ao 61, sem redistribuir pontos.

| Armas | Minutos até 61 por semente | Vitórias totais | XP médio por prévia | Areia por prévia (aprox.) |
| --- | --- | ---: | ---: | --- |
| Machado | 390,8 / 390,6 / 386,3 | 4.756 | 829.394 | 24.262 a 24.265 |
| Par | 399,4 / 394,3 / 397,1 | 4.650 | 811.102 | 24.255 a 24.259 |

## Armas e gargalos

- [Bônus e perfil iniciais](../../src/formulas/weapons.ts): machado nas duas
  mãos, +18 ATQ, −0,080 velocidade de ataque, sangramento 20,4% com potência 7.
  Par: +7 ATQ, +0,033 velocidade, golpe extra 10,7% e veneno 7,75% com
  potência 3. Em 1 h no 60, somando as sementes, o log registrou 714 ativações
  de sangramento em 590 vitórias contra 377 golpes extras e 250 aplicações
  de veneno em 583. São ativações, não dano nem chance por ataque: pode haver
  várias por luta, e o perfil muda ao subir a arma.
- [Rateio](../../src/modules/loot/weapons.ts): 75% e 55% da mesma base,
  arredondados por mão. No 60, semente 1701, primeira vitória: **820 XP no
  machado** ou **473 na espada e 347 na adaga**. O teste confere o inventário
  nesse instante e o progresso final contra a soma teórica por vitória,
  limitada a 81.087 XP por tipo (T1, 9 → 10). Os campos `main` e `off`
  incluem XP potencial após o teto; `retained` mede o avanço efetivo.
- No 60 o machado atingiu o teto em 31,1 a 32,3 min, a espada em 53,6 a
  55,1 e a adaga em 73,8 a 75,3. Após 8 h, 81.087 versus 162.174 XP
  efetivos somados. Sem baús ou aço nessa rota, a próxima forja exigiria
  uma unidade para o machado ou duas para liberar ambas as armas do par.
- Areia em 1 h: 2.556 / 3.024 / 4.194 nos níveis 50 / 60 / 85. Ouro:
  428 a 504 / 509 a 598 / 708 a 832. No 60, mesmo ouro em 1 h e 8 h:
  a recompensa inicial não se repete. Todas as prévias terminaram com três
  cargas e zero créditos de fragmento. Em 8 h, todas ocuparam 12/12 vagas;
  não se quantificaram descartes.
- [Elegibilidade](../../src/lib/victoryRewards.ts), herói 60, 10 min: contra
  nível 55, média de 23.574 XP (machado) e 22.710 (par). Contra 54, **zero
  XP do herói** apesar de 306 vitórias somadas. Armas ainda receberam XP;
  ambos os controles renderam 504 de areia e zero ouro por prévia.

## Limitações

Três sementes, uma espécie, um perfil defensivo e um tier perto do teto.
O ensaio isola combate repetido; não mede jornada típica, economia com
exploração, chefes, procura de aço, outras armas ou efeito causal de cada
bônus isolado. Não permite inferir abandono ou uso real do offline. Coleta
exigiria decisão separada. Sem mudança de regras, validação de paridade,
benchmark, build ou suíte geral nesta entrega.
