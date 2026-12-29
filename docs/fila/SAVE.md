# [DEV] SAVE | Retomada da progressão

Validado localmente para areia, fragmentos e recarga de pulo. A prévia de
[OFFLINE-01](OFFLINE-01.md) reutiliza a transação com o resultado do Worker.
O save v2 aceita também o relógio parcial do combate (`battle.timeline`)
e o cursor de abertura de baús (`inventory.chestRng`), ambos opcionais no legado.

## Contrato

- [ACH-01/02](FUTURE-01.md#motor-de-conquistas): `map.cycle.achievements`
  versão 1 registra IDs desbloqueados, saldo e total histórico. Em ciclos
  anteriores sem o campo, só metas comprovadas pelos contadores disponíveis
  são concedidas. Não somar créditos de snapshots ao aceitar a prévia.
  A revisão inclui IDs em ordem canônica, saldo e total, sem alterar a
  assinatura de ciclos sem prêmios. Não há mudança SQL.

- [CYCLE-01/STATS-01](FUTURE-01.md#ciclos-e-estatísticas): `map.cycle` é
  opcional em mapas v2 anteriores. Uma vez presente exige versão compatível
  e contadores inteiros não negativos e coerentes entre os três períodos.
  A revisão usa ordem fixa e trata ausência como histórico zerado; divergências
  não reconhecidas exigem escolha mesmo com saldos e horários iguais.
  Leitores antigos que recusam campos desconhecidos precisam ser atualizados
  antes de ler saves com o novo campo.

- O envelope v2 mantém as chaves atuais. A entrada de magias recebe o campo
  opcional `progression`: versão das regras, seed, quatro inteiros do gerador,
  tempo simulado e base de integração. Não há cópia do inventário nem mudança SQL.
- Sem esse campo, o primeiro avanço ou sorteio bem-sucedido inicia a sequência.
  Uma compra negada não a altera. Um campo inválido ou de versão futura bloqueia
  a restauração antes da hidratação, sem substituir o save por outro.
- [resumeProgress](../../src/modules/progression/simulation.ts) retoma a base
  quando as taxas e os saldos ainda conferem. Uma alteração externa (nível,
  baú ou gasto) passa a valer no instante atual, sem recalcular o passado.
- A comparação de revisões considera também a versão, seed, tempo e posição
  dos sorteios. A referência da última gravação confirmada permite avançar
  localmente contra aquela revisão. Uma divergência não reconhecida exige
  escolha mesmo com horários iguais. A cópia para sandbox começa na mesma
  posição; os sorteios seguintes são independentes.

## Pausa e prévia

Velocidade zero pausa os passos online. A ausência continua gerando prévia
a partir de 30 s, limitada a 24 h e arredondada para baixo em passos de 200 ms.
Não alterar a velocidade para calcular. Aceitar confirma a prévia uma vez;
descartar preserva os saldos, relógio e sorteios anteriores e recarrega.
Ambas as decisões mantêm a pausa. A prévia não deve ser enviada à nuvem.

## PERF-01

Primeira etapa, antes da separação do relógio do deck. Ver [medição atual](PERF-01.md#resultado-com-relógio-separado)
para as escritas da base e do relógio no mesmo diário.
Chromium com relógio controlado, visitante na casa, 10 s (50 passos), cargas
em recarga e ganho de 0,73 de areia antes e depois:

| Operação local | Antes | Depois |
| --- | ---: | ---: |
| Serializações de stores | 150 | 30 |
| Gravações de stores | 150 | 30 |
| Transações do diário | 50 | 10 |

O lote passivo tem prazo de 1 s a partir da primeira alteração. Outro passo
não adia o prazo. Ações ativas disparam gravação em microtarefa. Capturar um
snapshot, iniciar prévia, ocultar a página ou liberar a aba drena o lote.
Indicadores temporários de ouro e XP não são mais persistidos.

Uma interrupção abrupta pode perder o lote pendente. A meta é até 1 s de
passos passivos com temporizadores ativos, sem garantia em abas suspensas.
O registro periódico de atividade continua separado (5 s). O ensaio cobre
recarga com 400 ms pendentes e ação ativa antes do prazo. Os resultados de
queda do renderizador, combate e mapa avançado estão em [PERF-01](PERF-01.md).
A redução não mede uploads nem o tempo total
de [OFFLINE-01](OFFLINE-01.md).

## Verificação

- `node --test tests/progression.mjs tests/cloud-save-scheduler.mjs tests/server-clock.mjs tests/save-journal.mjs tests/save-validation.mjs`: 112 testes aprovados.
- `node tests/sandbox.mjs`: Chromium com API simulada. Inclui ausência de 60 s
  em pausa, decisões repetidas, recarga, conflito com horários iguais,
  gravação em lote e comparação do Worker com as stores.
- `tests/supabase-local/test.ps1 -Suite browser`: Chromium e Supabase local
  com contas sintéticas. Cópia, sorteio independente, retorno, recriação e
  descarte do sandbox. Nenhuma conta restante no banco de teste.
- `npm run build:pages`: passou; aviso de tamanho do pacote App em PERF-02.
