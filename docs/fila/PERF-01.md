# [DEV] PERF-01 | Gravações em combate, mapa e interrupção

Medição local da pendência de [SAVE](SAVE.md#perf-01), em `codex/ii-modular`
com alterações de trabalho sobre `5701f75`. Sem mudança em produção, no motor
ou no formato portátil do save. Só o armazenamento local separa o relógio do deck.

## Reprodução

Na raiz do worktree de desenvolvimento, com as dependências e o Chromium
do Playwright instalados:

```sh
node tests/sandbox.mjs testSaveFrequency testMapClock testLegacyImport
```

O [teste](../../tests/save-frequency.mjs) chama o [auxiliar de medição](../../tests/save-benchmark.mjs).
Node 24.15.0, Vite 8.0.14, Playwright 1.60.0, Chromium em Windows. Vite em
loopback, sem arquivo de ambiente, cliente substituído por `tests/mock-cloud.mjs`.
Visitante sintético por contexto, sem perfil persistente, service workers e
requisições externas bloqueados. Não há PostgreSQL, Supabase real ou uploads.

- Escolha local antes do carregamento, espera por Configurações antes de importar
  stores e pelo controle Manual na aba Mapa. Não depende de HeroPanel fora da batalha.
- Relógio virtual, 5 s de montagem a velocidade zero fora da conta, depois
  50 passos de 200 ms a 1x. Recarga de pulo desde zero, ganho de 0,73 de areia.
  Semente 20260617 para progressão, mundo e confronto medido.
- Combate contínuo com inimigo de 10.000 HP, dano e turnos verificados. No mapa
  avançado, mesmo encontro na aba Mapa, grade explorada de 32 × 32 (1.023 peças
  além da origem), exploração manual e uma peça gerada no deck. Isola o custo de
  persistir uma grade grande; não representa exploração automática com vitórias.

## Resultado com relógio separado

[Persistência local](../../src/core/localMap.ts): a primeira gravação e as
mudanças estruturais escrevem uma base identificada. Quando só muda
`deckAccum`, o diário inclui apenas o relógio para essa parte do mapa.
Desde [STATS-01](FUTURE-01.md#ciclos-e-estatísticas), o relógio também
leva o ciclo completo se ele mudou em relação à base, inclusive nos ticks
seguintes sem novas vitórias. A leitura recompõe o mapa antes da exportação.
Uma nova base absorve os totais e dispensa essa cópia no relógio.
A comparação por referência depende da imutabilidade no navegador e não
roda no Worker. A chave respeita o escopo da conta e do sandbox.

- O [save](../../src/store/save.ts) combina as duas partes na leitura.
  Snapshots, backups normais, importação de visitante e nuvem continuam a
  usar um único mapa v2. Não há migração SQL. A cópia bruta de recuperação
  preserva as chaves físicas para diagnóstico.
- Um mapa antigo sem identificador ignora relógios órfãos. Se a base exige
  relógio, ausência, corrupção ou identificador divergente impedem a carga.
  Substituir o mapa por snapshot remove o relógio antigo no mesmo diário.
- Cobertura: reversão do diário, snapshot portátil, importação, aceitação
  e descarte da prévia, relógio ausente e restauração de backup.

Amostra de 10 s, dez lotes por cenário. Bytes UTF-8 dos valores escritos;
o tamanho do identificador varia. As escritas de relógio estão separadas
das stores. Não inclui nomes das chaves, metadados ou remoções.

| Cenário | Serializações de stores | Escritas de stores | Mapas completos | Relógios | Mapa + relógio (bytes) | Diário total / pico (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Casa | 22 | 21 | 1 | 10 | 3.953 + 661 | 14.220 / 1.954 |
| Combate, grade inicial | 31 | 31 | 1 | 10 | 3.955 + 691 | 38.833 / 4.269 |
| Combate, 1.024 casas | 32 | 32 | 2 | 10 | 286.834 + 661 | 392.699 / 182.631 |

Na grade grande, **10 → 2 mapas completos**, 1.433.737 → 287.495 bytes
(−80%) e 1.822.227 → 392.699 bytes de diário (−78%). O ganho é de volume:
40 → 42 escritas de dados, contando os relógios. O pico do diário mudou
pouco; não se infere economia de quota. Nesta amostra, serialização das
stores e chamadas a `setItem` passaram de 8,5 e 7,2 ms para 2,1 e 2,0 ms.
Tempos locais não são um limite de aprovação. Os dois ensaios de queda
abaixo reproduziram o progresso pendente também com a separação.

## Evidência anterior à separação

Resultados repetidos em execuções isolada e com regressões. Valores por 10 s:

| Cenário | Serializações | Gravações de stores | Diários | Bytes da chave map | Atraso máximo |
| --- | ---: | ---: | ---: | ---: | ---: |
| Casa | 31 | 30 | 10 | 38.971 | 1.000 ms |
| Combate, grade inicial | 40 | 40 | 10 | 38.961 | 1.000 ms |
| Mapa avançado em combate | 40 | 40 | 10 | 1.433.737 | 1.000 ms |

Contagem de `JSON.stringify` dos envelopes de stores v2 e de `setItem` concluído
nas chaves de `SAVE_KEYS`. Diário contado separadamente; metadados e remoções
fora da contagem. Dez gravações por store: hero, spells e map; mais battle nos
dois confrontos. O primeiro lote da casa incluiu uma serialização de battle
sem mudança de valor, filtrada pelo [diário](../../src/core/saveJournal.ts).
Isso explica 31/30 nesta janela iniciada antes do primeiro passo ativo, contra
30/30 na referência histórica de SAVE. Não se mediu uma versão antiga de combate.

O volume é a soma UTF-8 dos valores escritos em map, sem as cópias de reversão
do diário. **A grade grande custou 36,8 vezes mais bytes de mapa com a mesma
frequência.** O avanço de `deckAccum` em [tickMap](../../src/store/mapStore.ts)
reescrevia a grade inteira. Não são bytes
físicos de disco, latência ou tráfego de nuvem.

## Interrupção

- A cada passo, após os temporizadores vencidos, comparar o tempo esperado com
  `spells.progression.nowMs` no localStorage. Limite de 1.000 ms, até 12 diários
  e no máximo um mapa completo na casa e no combate inicial, dois na grade grande. Aos 10 s a gravação já
  estava completa, sem snapshot ou flush forçado ao final. O registro de atividade
  de 5 s continua separado do prazo passivo de 1 s desde a primeira alteração.
- Em cada confronto, avançar mais cinco passos. Confirmar 11.000 ms em memória
  e 10.000 ms gravados antes da queda. Cada cenário usa um Chromium
  descartável com uma única página. No Linux, interromper os renderizadores
  desse navegador identificados por CDP; no Windows, usar `Page.crash`.
  Esperar o evento de queda
  antes de fechar a página e reabrir no mesmo contexto. **Perda observada em
  ambos: 1.000 ms, 0,073 de areia e a recarga desse segundo.** A retomada coincidiu
  com o último lote. Avançar novamente 1 s reproduziu os campos observados:
  saldos e cursor de progressão, HP, fase, turno, impacto, log, relógio e RNG
  de combate, cena, tamanho da grade, deck, acumulador e RNG do mundo.
- Controle na casa: ouro drenou os 200 ms pendentes em microtarefa. Recarga
  normal preservou os 400 ms seguintes, ainda pendentes antes de recarregar.
- O limite observado vale nas fronteiras amostradas, com timers ativos. Queda
  do renderizador entre lotes não equivale a desligamento do dispositivo,
  suspensão da aba, falha durante escrita ou ausência suficiente para prévia offline.

## QA anterior: volume e custo do lote

Em 10 s simulados, dez lotes e 40 gravações das stores em cada confronto.
Instrumentação: tamanho UTF-8 dos valores passados a `setItem` e tempo
acumulado pela função nativa `performance.now` capturada antes do relógio
virtual. Uma amostra local, sem limite de aprovação por tempo.

| Grade | Mapa (bytes) | Diário (bytes) | Maior diário (bytes) | stringify das stores | setItem das stores e diário |
| --- | ---: | ---: | ---: | ---: | ---: |
| Controle | 38.961 | 80.713 | 8.694 | 0,7 ms | 0,9 ms |
| 1.024 casas | 1.433.737 | 1.822.227 | 182.806 | 8,5 ms | 7,2 ms |

O mapa movimentou 36,8 vezes mais bytes com a mesma frequência. O diário
inclui as outras stores e escapa o JSON; é temporário. Os totais não são
ocupação simultânea de quota nem bytes efetivamente escritos em disco.
Os tempos não incluem construção do diário, remoções ou sincronização
remota e têm baixa precisão para chamadas curtas. Nos dois testes de queda,
o último lote foi restaurado e o segundo pendente foi reproduzido.
A medição em dispositivos físicos continua pendente.

## Campos efêmeros

- [Herói](../../src/store/heroStore.ts): após ouro e XP, os seis campos de
  valor, instante e versão dos indicadores ficaram fora do save. [Notificações](../../src/store/notifStore.ts):
  só `enabled` persistiu, mesmo ao pausar. [UI](../../src/store/uiStore.ts):
  aba, miniplayer, seleção e contador visual não usam persistência.
- [Batalha](../../src/store/battleStore.ts): `encounterId` ausente e `skipAnim`
  normalizado para falso, verificados no teste. O falso constante é redundante,
  mas não causa gravação por si só. Manter `skipSpent`, `hitLanded`, timeline,
  efeitos, RNG e recompensas: controlam a retomada. Os 20 logs e históricos
  de derrota e grupo têm uso após recarga, não são animações.
- [Mapa](../../src/store/mapStore.ts): `stuckPending` persiste, pois
  [a sessão](../../src/lib/session.ts) usa a flag no reinício automático.
  Comentário alinhado ao contrato;
  não excluir a flag, pendências, fog, ofertas ou destinos como se fossem UI.
- [Snapshot do Worker](../../src/lib/sessionSnapshot.ts) copia também os
  indicadores do herói em memória, sem aplicar o filtro do save. Não confundir
  com [snapshot local para sincronização](../../src/store/save.ts), que lê
  as entradas persistidas. Revisar o contrato de `loadSession` antes de reduzir
  a cópia. Inventário, magias, missões e preferências não mostraram outro
  descarte visual seguro; progresso de baú, recargas e buffs afetam regras.

## Regressões anteriores à separação

- `node tests/sandbox.mjs testSaveFrequency testProgressionSave testFightClock testSaveRecovery`:
  quatro casos aprovados com API simulada, incluindo os dois crashes.
- `node --test --test-reporter=spec tests/save-journal.mjs tests/save-validation.mjs tests/progression.mjs`:
  94 aprovados, sem falhas ou pulos.
