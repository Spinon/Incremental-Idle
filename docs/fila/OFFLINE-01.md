# [DEV] OFFLINE-01 | Progresso offline por eventos

Estado: otimização de dungeon e exploração completa validada localmente.
Falta aparelho físico; ver cenários de carga abaixo.

Prioridade: Alta

Etapas: CORE → SAVE → FIGHT → UI → QA. Integrar com GAME-01, SAVE-01 e SAVE-04.

## Objetivo

Reduzir a espera ao voltar ao jogo sem alterar o progresso obtido pelas mesmas regras de automação.

## Comportamento

No CORE, avançar o relógio até o próximo evento e acumular recursos apenas enquanto as taxas e os limites permitirem. Preservar a ordem dos eventos e dos sorteios. Usar o mesmo motor de combate, sem animações, notificações ou registros visuais intermediários.

Executar o cálculo em um Web Worker sobre uma cópia isolada do estado. Exibir a prévia sem bloquear a interface. Aceitar aplica o resultado uma única vez à conta e ao slot de origem. Descartar preserva o save original.

Exemplo: em 4 h de ausência, se uma vitória aumentar o nível após 1 h, calcular a Areia de Palavra da primeira hora com a taxa antiga. Aplicar a nova taxa apenas às 3 h seguintes, se não houver outras mudanças.

## Critérios de aceite

- [x] Reproduzir os eventos e as recompensas de GAME-01 para a mesma versão, estado inicial, seed, comandos e tempo simulado. Comparar combate animado, pulado e offline.
- [x] Não gravar ganhos locais ou remotos durante a prévia. Testar descarte, aceite repetido, falha, recarga e troca de conta ou slot sem perda, duplicação ou transferência de progresso (SAVE-01 e SAVE-04).
- [x] Respeitar o limite atual de 24 h e a pausa definida em SAVE. Velocidade zero não cancela a prévia; aceitar ou descartar mantém a pausa. Testados saves antigos, mudanças de taxa e interrupções na progressão. Revalidado com o Worker integrado.
- [x] Medir a versão atual antes da reescrita e repetir em QA com os mesmos saves sintéticos, seeds, máquina e navegador. Registrar tempos por cenário, incluindo mapa avançado e combates frequentes.
- [x] Validar a responsividade durante o cálculo e o fluxo de prévia, aceite e descarte em PT/EN.

### Metas de desktop

Medir do início do cálculo até a prévia pronta, incluindo a comunicação com o Web Worker quando implementado e excluindo a espera pela decisão do jogador.

| Ausência | Tempo de processamento |
| --- | --- |
| 1 h | < 0,5 s |
| 4 h | < 1 s |
| 8 h | < 2 s |
| 24 h | < 5 s |

### Resultado com o Worker

`node tests/offline-benchmark.mjs`, mesmo ambiente, perfis e seed da referência
CORE abaixo. Uma observação por célula. O tempo inclui o início da transação,
criação do Worker, envio e retorno da sessão, validação e chegada dos botões
ao DOM. Exclui a decisão. O teste também aceita cada prévia e confere a
duração aplicada. Nenhuma chamada a serviços externos.

| Ausência | Simples (ms) | Avançado (ms) | Resoluções no avançado | Maior intervalo da interface, simples / avançado (ms) |
| --- | ---: | ---: | ---: | ---: |
| 1 h | 253,9 | 421,7 | 301 | 25,8 / 28,9 |
| 4 h | 352,0 | 766,5 | 1.290 | 38,6 / 37,8 |
| 8 h | 282,5 | 785,1 | 2.610 | 24,0 / 38,4 |
| 24 h | 200,8 | 2.694,0 | 7.816 | 18,6 / 29,4 |

Repetição após centralizar a visita ao mercado e a velocidade dos interiores:

| Ausência | Simples (ms) | Avançado (ms) | Resoluções no avançado | Maior intervalo da interface, simples / avançado (ms) |
| --- | ---: | ---: | ---: | ---: |
| 1 h | 338,8 | 325,8 | 301 | 25,0 / 22,9 |
| 4 h | 271,0 | 460,7 | 1.290 | 24,9 / 24,1 |
| 8 h | 244,6 | 703,7 | 2.610 | 24,5 / 31,5 |
| 24 h | 197,6 | 1.194,0 | 7.816 | 21,2 / 42,9 |

As oito prévias ficaram abaixo das metas nas duas séries. Não atribuir a
variação entre séries à mudança de interiores. O cenário simples de
1 h e 4 h ficou mais lento que em CORE. O Worker tem custo de inicialização.
O temporizador da aba, programado para 16 ms, avançou durante todos os
cálculos; mede intervalos da thread principal, não FPS ou latência de toque.
As resoluções incluem derrotas. Não equivalem às chamadas do antigo simulador.
O teste de equivalência é separado: [GAME-01](GAME-01.md).

### Integridade e reprodução

- [Worker](../../src/lib/session.worker.ts) descartável, sem armazenamento,
  sessão de autenticação ou acesso ao cliente Supabase. Recebe cópia dos
  dados de sete stores e a duração, não credenciais nem a UI. O resultado
  validado alimenta uma vez a transação em memória de SAVE. Somente o aceite
  confirma o lote; o descarte recarrega o estado persistido.
- A aba confere a sessão e a geração do sandbox antes de usar respostas ou
  decidir. Conta trocada exige recarga. Falha do Worker permite tentar
  novamente ou descartar sem gravar os ganhos.
- `node tests/sandbox.mjs`: Chromium com API simulada. Prévia PT e EN,
  recarga, falha de inicialização, clique repetido, pausa, mudança de conta,
  segunda aba, geração do sandbox, comparação de sessões e conflitos.
- `tests/supabase-local/test.ps1 -Suite browser`: serviços locais de teste,
  restauração interrompida, descarte, proteção de upload, A/B/A e sandbox.
  Nenhum usuário antes ou depois. Não houve homologação em produção.

### Otimização de dungeon e exploração completa

Semente 431, 24 h, Chromium 148 no i5-10300H, viewport 390 × 844 com toque.
Medição do início da prévia aos botões de decisão, sem sonda de ações. Três
repetições por perfil antes e depois; tempos em ms, não um teste em celular físico.

| Perfil | Antes | Depois | Mediana antes → depois | Passos de mundo antes → depois |
| --- | --- | --- | --- | --- |
| Dungeon | 5.673,0 / 5.399,1 / 5.918,6 | 1.070,3 / 951,6 / 941,9 | 5.673,0 → 951,6 | 432.000 → 29.643 |
| Exploração completa | 5.151,3 / 5.085,7 / 7.665,8 | 1.462,5 / 1.247,2 / 2.657,9 | 5.151,3 → 1.462,5 | 343.102 → 12.221 |

- Na primeira etapa, agrupar o relógio do mundo e interromper a busca no
  primeiro encaixe quando basta saber se existe uma opção. O sorteio de
  peças continua usando a lista completa na ordem original. Em execução
  instrumentada, as consultas de encaixe na dungeon caíram de 431.814 para
  29.630. As medianas intermediárias ficaram em 2.741,1 e 6.636,4 ms,
  respectivamente. Uma das amostras de exploração teve intervalo de 225,7 ms
  na aba. A carga da máquina variou; não inferir ganho de cada mudança isolada.
- Na segunda etapa, [agrupar também as atualizações de combate](GAME-01.md),
  sem recriar histórico, perfil da arma e gerador aleatório a cada golpe.
  Nas seis medições finais o maior intervalo da aba foi 42,1 ms. No controle
  avançado em desktop com semente 20260617: 318,8 / 333,4 / 384,6 / 623,5 ms
  para 1 / 4 / 8 / 24 h, uma amostra por duração.
- O [teste](../../tests/offline-benchmark.mjs) exige para os dois perfis de
  24 h e semente 431 menos de 50 mil passos por prévia e resultados do Worker
  iguais aos anteriores em nível, XP, ouro, areia, cursores do mundo e combate
  e resoluções (14.818 na dungeon, 6.462 na exploração). Comparar antes
  da retomada da aba: após aceitar, o relógio ao vivo já pode ter avançado.
  Não é uma comparação de cada evento de 24 h. As 36 prévias de [BAL-01](BAL-01.md)
  reproduziram as métricas anteriores, incluindo as 13.467 vitórias.
- Para repetir, usar as variáveis do exemplo abaixo (431 e mobile 1) com
  `node tests/offline-benchmark.mjs dungeon 24 24 24` e
  `node tests/offline-benchmark.mjs full 24 24 24`. Opcionalmente definir
  `II_QA_PROFILE=1` em execução separada para contar chamadas e tempos
  inclusivos de ações das stores. Não somar tempos aninhados nem usar a
  série instrumentada como latência da prévia. Etapas executadas dentro
  do lote não chamam a ação individual `advanceSwing`.

### QA técnico: séries anteriores à otimização

Mesmo ambiente de desktop (i5-10300H, Chromium 148.0.7778.96). Prévia PT
até os botões de decisão, sem outras suítes em paralelo. Worker real,
aceite com verificação do tempo salvo e do estado resultante. Em ms:

| Perfil / semente | 1 h | 4 h | 8 h | 24 h | Maior intervalo da aba |
| --- | ---: | ---: | ---: | ---: | ---: |
| Simples 20260617 | 257,4 | 203,0 | 192,0 | 207,4 | 20,8 |
| Avançado 20260617 | 380,3 | 966,5 | 839,9 | 1.387,6 | 40,2 |
| Avançado 17 | 340,4 | 489,2 | 858,1 | 1.342,2 | 43,5 |
| Avançado 431, emulado | 368,6 | 624,7 | 797,2 | 1.512,9 | 36,4 |
| Exploração completa 431, emulado | 473,9 | | | 5.143,7 | 51,3 |
| Dungeon 431, emulado | 1.150,0 | | | 5.375,7 | 39,8 |
| Consumíveis 431, emulado | 971,8 | | | 3.090,9 | 38,4 |

Uma amostra por célula, sem garantia de latência. Repetições de 1 h:
simples 474,0 ms e avançado 17 em 327,0 ms. As séries de referência no
desktop atenderam às quatro metas. A emulação ativa toque e viewport
390 × 844 no mesmo PC, sem simular CPU ou memória de celular.

Reproduzir na raiz DEV em PowerShell (variáveis só da sessão de teste):

```powershell
node tests/offline-benchmark.mjs
$env:II_QA_SEED = '17'
node tests/offline-benchmark.mjs advanced
$env:II_QA_SEED = '431'
$env:II_QA_MOBILE = '1'
node tests/offline-benchmark.mjs advanced
node tests/offline-benchmark.mjs full 1 24
node tests/offline-benchmark.mjs dungeon 1 24
node tests/offline-benchmark.mjs consumables 1 24
```

Nos três [perfis adicionais](../../tests/offline-benchmark-profiles.mjs):

- `full` deixa aberta a ponta da rota. Em 1 h houve reinício: mudou a
  semente do fog e a nova jornada terminou com cinco peças colocadas.
  Por isso o teste não exige crescimento monotônico entre mapas distintos.
- `dungeon` permanece dentro da torre, sem colocação automática;
  `consumables` consome a poção de mana e mantém a de stamina automática.
  Ambos processaram todos os 432.000 passos em 24 h, com respectivamente
  14.818 e 7.805 resoluções. Exploração completa processou 343.102 passos.
- Medição por etapa e otimização registradas acima. Repetir em celular físico. Não extrapolar
  metas dos perfis originais nem inferir paridade de 24 h só pelo tempo.

### Linha de base de CORE (histórica)

Execução local em `codex/ii-modular`, versão 1.0.61 (base `5701f75` **com alterações locais**,
incluindo `offlineDuration`). Windows 10.0.26300, Intel Core i5-10300H, Node 24.15.0,
Vite 8.0.14 em desenvolvimento, Playwright 1.60.0 e Chromium 148.0.7778.96 headless.
Uma observação por célula da última série completa, em ordem crescente, sem média ou percentis.

| Ausência | Simples (ms) | Avançado (ms) | Chamadas a `skipBattle()` no avançado |
| --- | ---: | ---: | ---: |
| 1 h | 111,0 | 1.302,6 | 360 |
| 4 h | 240,1 | 5.400,7 | 1.440 |
| 8 h | 520,1 | 9.279,8 | 2.880 |
| 24 h | 1.085,5 | 19.522,5 | 8.640 |

O simples ficou abaixo das quatro metas; o avançado ultrapassou todas. As oito
prévias processaram as durações solicitadas e chegaram à decisão pendente.

- **Simples:** nível 1 em casa, exploração manual, uma casa no mapa e zero combates.
- **Avançado:** nível 85, exploração `move`, 128 casas conectadas de nível 22,
  16 já exploradas e um monstro por casa. Desde a amostra de 1 h, todas as casas
  estavam exploradas ao final e a posição era (0, 7). A carga inclui combates
  repetidos na última casa, não exploração contínua nem vitórias distintas.

**Reprodução:** na raiz de DEV, executar `node tests/offline-benchmark.mjs`
ou, para um recorte, `node tests/offline-benchmark.mjs advanced 1 4`.
Os [perfis](../../tests/offline-benchmark-profiles.mjs) são gerados localmente
em memória, sem Supabase ou rede externa. Cada duração abre o mesmo save do
cenário em um contexto novo. Seed de `Math.random`: `20260617`, reiniciada ao
começar a simulação. `Date.now()` fixo em 2026-01-01 12:00 UTC na criação e
adiantado pela ausência na abertura; temporizadores e `performance.now()` nativos.

**Janela em CORE:** o [benchmark](../../tests/offline-benchmark.mjs) instrumenta apenas
o código servido pelo Vite local. Mede de imediatamente antes de `beginOfflinePreview()`
até o `MutationObserver` detectar “Descartar” e “Usar progresso” no DOM em PT.
Inclui a abertura da prévia, os blocos de 5 s simulados via `MessageChannel` na
thread principal e a atualização do React. Exclui carregamento, hidratação,
pintura posterior e decisão do jogador. Limite de espera: 60 s por prévia.

**Limites:** os tempos variam com a carga da máquina. Não são medições de
produção, responsividade, equivalência de recompensas ou aceite/descarte.
Em QA, repetir com os mesmos perfis, seed, máquina e navegador, adaptando
as sondas ao novo motor para incluir o envio e a resposta do Worker.

## Verificação parcial em LOOT

Uma execução de `node tests/offline-benchmark.mjs advanced 1` após preservar
o encontro iniciado pelo movimento: 746 ms para 1 h, 360 chamadas de
`skipBattle`, 128 casas exploradas e posição (0, 7). A referência era
1.302,6 ms. O número de chamadas não é uma contagem de vitórias. A amostra
isolada não comprova ganho estável ou equivalência de eventos, XP e itens.
O cálculo de combate continua na thread principal e acima da meta de 0,5 s.

## Verificação parcial em FIGHT

`node tests/offline-benchmark.mjs advanced 1 1 1`: 763,6, 780,1 e 1.027,4 ms
(mediana 780,1 ms). Cada execução chegou à decisão com 128 casas exploradas,
posição (0, 7) e 360 chamadas ao resolvedor offline, agora `simulateBattle()`.
Antes do último ajuste de cópia do histórico, a série foi 707,1, 707,2
e 860,7 ms. Uma amostra preliminar isolada foi de 898,4 ms. A meta de
500 ms segue aberta. Não atribuir variações entre séries a uma única mudança.
O gerador do combate agora tem cursor próprio no save; não comparar trajetórias
com as versões anteriores como se tivessem os mesmos sorteios.

## Verificação parcial em WORLD

Uma medição inicial de 1 h avançada levou 1.372,2 ms. Com
`node tests/offline-benchmark.mjs advanced 1 1 1`, a primeira série foi
868,2, 1.223,4 e 1.184,2 ms (mediana 1.184,2 ms). Após evitar varreduras
repetidas do fog e ler rotas no estado sem proxies quando não há caçada,
foram 1.097,0, 1.224,6 e 717,1 ms (mediana 1.097,0 ms). As sete execuções
chegaram a 128 casas exploradas, posição (0, 7) e 360 chamadas ao resolvedor.
Mediana pior que a série de FIGHT e acima da meta de 500 ms. A variação
não permite atribuir causa ou afirmar ganho estável. Repetir em QA com
carga controlada e medir separadamente combate, mapa e serialização.

## Fora do escopo

Alterar o balanceamento, as regras de combate ou o limite de ausência. Publicar ou migrar produção.

## Entrega

Registrar decisões, medições antes e depois, evidências dos testes e pendências na implementação.
