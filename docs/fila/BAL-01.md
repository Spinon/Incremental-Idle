# [DEV] BAL-01 | Progressão e armas

Ensaio local sintético. Sem decisão de balanceamento. Referência: [fila DEV](../../FILA.md).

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
