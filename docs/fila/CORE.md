# [DEV] CORE | Contratos da simulação

Base validada localmente. Após [SAVE](SAVE.md), o relógio do motor dirige
areia, sorteios de fragmentos e recarga de pulo, inclusive na prévia offline.
[FIGHT](FIGHT.md) usa o gerador do CORE com estado próprio para o combate
e seus drops. [GAME-01](GAME-01.md) integra mapa, automação e combate no
Worker da prévia. Mantido o save v2.

## Executar e inspecionar

Na raiz DEV com Node 24 e dependências instaladas:

```powershell
node scripts/inspect-progression.mjs 20260617
node --test tests/progression.mjs
node tests/sandbox.mjs testProgressionWorker
node tests/offline-benchmark.mjs
```

O inspetor roda quatro horas sintéticas: uma hora no nível 1, três no nível 2,
um pulo, uma compra de fragmento e uma recompensa. Com essa seed, o resultado é
Arcanum, Reformare e 1.011,6 de areia (1.191,6 gerada menos 180). Sem conta,
armazenamento ou rede. O benchmark separado mede a prévia atual, não o replay.
Tempos, cenários, máquina e limitações em [OFFLINE-01](OFFLINE-01.md).

## Contrato do motor

- [createSimulation](../../src/core/simulation.ts) recebe as regras, não importa
  React, Zustand, DOM, armazenamento nem relógio real. `start(initial, seed)`
  copia os dados e inicia no instante zero. `run(checkpoint, commands, untilMs)`
  devolve outro checkpoint e os eventos **do lote**, sem alterar as entradas.
- Instantes absolutos em milissegundos inteiros não negativos. O chamador
  fornece comandos em ordem, uma única vez. Comandos no início e no fim do
  intervalo são válidos; empates mantêm a ordem da lista. O próximo prazo
  interno deve ser estritamente futuro ou nulo. Em empate, primeiro integrar
  até o prazo, depois resolver o evento interno, depois os comandos. Efeitos
  instantâneos do mesmo evento pertencem à sua resolução, sem reagendar em zero.
- `integrate` calcula recursos até o instante pedido, sem sortear ou emitir
  eventos intermediários. [Progressão](../../src/modules/progression/simulation.ts)
  mantém saldos de referência no último ponto de mudança. Dividir o tempo em
  quadros não acumula erro de arredondamento. Recalcular a taxa só após liquidar
  o intervalo anterior. O limite das três cargas é um prazo interno; após
  atingi-lo, não há mais eventos de recarga até novo consumo.
- Estado, comandos e eventos são dados simples serializáveis, sem callbacks.
  `step.random()` usa xoroshiro128+ de pure-rand 7.0.1, seed uint32 e um salto
  inicial. Guardar os quatro inteiros do gerador no checkpoint, não reiniciar
  a seed ao retomar. Sorteios de conteúdo usam a ordem declarada no catálogo.
  Compra sem saldo não avança o gerador. Não usar esta fonte para segurança.
- Replay: repetir versão das regras e catálogo, estado inicial, seed, comandos
  e instante final. A versão `progression/1` é independente da versão do save.
  Alterações incompatíveis de regras, ordem do catálogo, sorteio ou resolução
  exigem nova versão e novos vetores de referência. Recusar versão incompatível.
  Checkpoints internos são confiáveis, não aceitam importação de terceiros.
- Equivalência: exigir igualdade exata de eventos, ordem, sorteios e checkpoint
  entre lotes do mesmo motor. Na comparação com as stores antigas, tolerância
  absoluta de 1e-9 para areia nesse cenário; IDs e saldos discretos exatos.
  O teste do Worker parte da mesma seed salva nas stores. Não prova equivalência
  de todas as fontes aleatórias nem de combate.

## Saves anteriores

O [contrato persistido](../../src/core/saveSchema.ts) continua v2. O envelope
tem `schemaVersion` e `entries` com chaves lógicas, nunca prefixos de conta.
Cada valor é uma string JSON de Zustand com `state` parcial e `version`
independente. App, identificador local e horários podem faltar em dados legados.
Um save da versão 1.0.36 já pode ter esquema 2. Não inferir esquema pela versão
do aplicativo.

| Caso | Tratamento |
| --- | --- |
| Versão de entrada ausente ou 0 | A validação aceita o legado. O mapa converte exploração booleana para `move` ou `manual` na migração. |
| Entradas 1 e 2 parciais | Hidratação mescla com padrões, sem importar funções. A projeção usa nível 1, atributos 0, três cargas, areia/créditos 0, listas e dicionários vazios se ausentes. |
| JSON inválido, campo desconhecido, versão futura | Validar o snapshot inteiro antes de ler os campos. Não corrigir por sobrescrita. |
| Estado de combate, mapa e dungeon | Permanecem no snapshot completo, inclusive dados de retomada. A projeção não os simula. |

`readProgress` usa [a validação existente](../../src/core/saveValidation.ts)
e só lê herói e magias para a simulação. Não é um serializador de volta.
Sessão, conta, geração do sandbox, backups, diário e marcadores de prévia
permanecem na infraestrutura. Para retomar, usar `resumeSnapshot`; apenas
abrir um save antigo não exige reescrever suas entradas.

## Como estender

1. Cadastrar conteúdo com ID único e estável em uma lista tipada. Criar o índice
   com [indexContent](../../src/core/content.ts), como em [words.ts](../../src/data/words.ts).
   O registro rejeita IDs repetidos, vazios ou reservados.
2. Extrair a regra do módulo sem dependência de UI. Declarar estado, comandos,
   eventos e consumo de aleatoriedade. A store atual pode reutilizar a mesma
   regra com a fonte de aleatoriedade do jogo até a migração do módulo.
3. Declarar o próximo prazo, a integração contínua e a resolução. Quando mais
   sistemas entrarem, escolher o menor prazo entre eles e fixar a prioridade
   dos empates em testes. Não criar um relógio independente por sistema.
4. Testar lote único, retomada em JSON, empates, recusa, limites e comparação
   com a implementação atual. Não enviar notificações nem gravar durante o cálculo.

## Pendências

- Repetir medições e comparações de GAME-01 e OFFLINE-01 em QA. As 8.640 chamadas a
  `skipBattle` do cenário avançado de 24 h não representam 8.640 vitórias.
- Regressão de ADM-05 encontrada nesta etapa: ao trocar de slot, preservar a
  referência confirmada no último envio. Chromium com API simulada confirma
  que 500 de ouro ganhos durante a troca sobrevivem e que uma revisão remota
  diferente ainda exige decisão explícita.
