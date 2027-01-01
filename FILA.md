# Incremental Idle | [DEV] Fila de implementação

Base: 1.0.61 (`5701f75`). Trabalho modular em `codex/ii-modular`. O histórico
em REVIEW-PROGRESS.md é de outra revisão, já encerrada. Esta fila controla
as próximas entregas. Não publicar, migrar produção ou promover contas por
efeito de atualizar a fila.

## Próximas prioridades DEV

As três primeiras etapas independem da ART. A consolidação aprovada de UI-ART-01 avançou em paralelo.

1. **Consolidar a branch DEV e validar [QA-01](docs/fila/QA-01.md) no GitHub.** Conferir os arquivos necessários em checkout limpo e registrar o resultado do QA remoto no PR de `codex/ii-modular`, com referência ao commit correspondente. Sem deploy.
2. **[BAL-01](docs/fila/BAL-01.md) aplicado em DEV.** Limite de exploração escolhido pelo jogador, sem trocar peças bloqueadas. Curva de XP, fragmentos, mercado de peças e venda opcional revistos. Acompanhar descarte e comparar armas com magias antes de qualquer nova alteração.
3. **[FUTURE-01 · Conquistas, torres e andares](docs/fila/FUTURE-01.md).** [BAL-02](docs/fila/FUTURE-01.md#bal-02--xp-acumulado) concluído sem alterar a curva. [CYCLE-01 e STATS-01](docs/fila/FUTURE-01.md#ciclos-e-estatísticas), [ACH-01 e ACH-02](docs/fila/FUTURE-01.md#motor-de-conquistas) e [ACH-03](docs/fila/FUTURE-01.md#menu-de-conquistas) implementados em DEV. [WORLD-02 e WHITE-01](docs/fila/WHITE-01.md) (andares, Torre Branca e guardião) implementados em DEV. Primeira expansão de mundo: Torre Branca e Deserto. [BIOME-01](docs/fila/BIOME-01.md) pedido em 27/12/2026: base do Deserto em DEV, sem arte final, com uma dinâmica por inimigo. Torre Branca surge após 200 peças colocadas na Floresta. [FIGHT-02](docs/fila/FIGHT-02.md), a prova do Guardião, está integrada na DEV com a arte aprovada.
   Propostas para o Deserto, sem execução autorizada: [ARENA-01](docs/fila/ARENA-01.md) (luta contra personagens de outros jogadores; escopo e recompensas em aberto) e [OASIS-01](docs/fila/OASIS-01.md) (recupera toda a mana).
4. **[UI-BIOME-01](docs/fila/UI-BIOME-01.md) · Interface por bioma.** Base pronta em DEV, sem mudança visual. Os temas dependem da proposta de interface.
   [UI-NOVA-DEV](docs/fila/UI-NOVA-DEV.md) aprovada com o Vigia do Outono e o seletor em Configurações → Interface. Em desenvolvimento, abrir com `?ui=nova`. Para incluir as duas interfaces no pacote, usar `VITE_UI=nova`.
5. **[UI-ART-01](docs/fila/UI-ART-01.md) integrada na DEV local.** Navegação, arena, ficha, painéis, interiores, tiles da grade e do deck e marcador do herói integrados. Slider BAL-01 mantido; oitava aba ativa com ACH-03. Personagens modulares e novas animações de cenário seguem no [bloco dependente da ART](#fim-da-fila-dev--dependências-da-art).

## Estado técnico atual

**[QA-01](docs/fila/QA-01.md) validado localmente.** `npm run qa` para a rotina,
`npm run qa:full` para incluir PGlite e simulações. O check QA no GitHub
registra o resultado remoto por commit. [DEVTOOLS](docs/fila/DEVTOOLS.md) e [CONTENT](docs/fila/CONTENT.md):
`npm run devtools` lista os comandos. `npm test` valida os catálogos e roda
os testes unitários. [UX-01](docs/fila/UX-01.md): teclado e
diálogos verificados em PT/EN no desktop e no celular emulado. Faltam leitor
de tela real e aparelho físico. [PERF-01](docs/fila/PERF-01.md): relógio
do deck separado na gravação local; cerca de 80% menos bytes de mapa e relógio
na grade de 1.024 casas. Formato portátil preservado.
Priorizar o trabalho técnico independente. Tudo que depende de entregas da ART
fica no fim desta fila, sem bloquear testes, desempenho ou acessibilidade.
[PARTY](docs/fila/PARTY.md): formação, exploração reproduzível, movimento
e missões integrados. Reiniciar a jornada falha todas as missões ativas.
[SCENE](docs/fila/SCENE.md): saídas compartilhadas, destino preservado,
instância isolada e transições validadas localmente.
[WORLD](docs/fila/WORLD.md): encaixe compartilhado, fog persistente e encontros
com origem preservada. Todo teleporte por magia bem-sucedido encerra a luta sem vitória.
[FIGHT](docs/fila/FIGHT.md): golpes, turnos, magias e recompensas do confronto
compartilhados. [GAME-01](docs/fila/GAME-01.md): relógio da sessão compartilhado,
com seis cenários iniciais, dois limites de recursos, dois controles de
bloqueio da dungeon e nove jornadas de 10 min.
[LOOT](docs/fila/LOOT.md): recompensas, inventário, mercados e forja validados
localmente. Lote 1.0.71 com pilhas, atalhos, escala pelo herói,
automação herdada de uma dose e proteção v3. [BAL-01](docs/fila/BAL-01.md): controles de progressão e
exploração repetidos após as alterações. Bônus e XP por mão preservados.
[HERO](docs/fila/HERO.md): atributos e recursos integrados, custos efetivos
e reembolsos progressivos por nível validados localmente.
[CORE](docs/fila/CORE.md) e [SAVE](docs/fila/SAVE.md): progressão de areia,
fragmentos e cargas integrada, com retomada por conta e slot e pausa validada.
[OFFLINE-01](docs/fila/OFFLINE-01.md): prévia isolada em Worker, sem gravar
ganhos antes do aceite. Metas de referência atendidas no desktop. Em 24 h,
medianas de 0,95 s na dungeon e 1,46 s em exploração completa no PC com
tela móvel emulada. Pendente: repetir em aparelho físico.
[ADM-04](docs/fila/ADM-04.md) validado localmente, incluindo saves, troca A → B → A,
recuperação por OTP, importação do legado e restauração em instâncias descartáveis.
[ADM-05](docs/fila/ADM-05.md) validado localmente com auditoria e gestão dos sandboxes.
Antes de publicar o cliente, conferir compatibilidade e obter autorização explícita
para as migrações de horário e operações de sandbox. Ambas estão apenas no ambiente local.
O ensaio sintético não substitui um plano de backup e recuperação do ambiente real.

Esta é a fila única de desenvolvimento. As 12 referências de
`IMPLEMENTATION-QUEUE.md` em `origin/agent/cloud-save-safety` (`25d52fa`)
foram reconciliadas abaixo. O estado vale para a implementação modular:
conclusão na branch antiga não comprova integração nesta. IDs incorporados
a outra entrega são referências, não tarefas duplicadas.

## Entrada de planejamento

**Antes do próximo deploy:** cumprir [DEPLOY-01](docs/fila/DEPLOY-01.md), com os
requisitos do Editor 2D para o site e para a migração pendente.

Marcadores: [DEV] para desenvolvimento e integração; [ART] para arte. São independentes dos IDs existentes.

Para propor uma entrega, use [o modelo](docs/fila/MODELO.md) em `docs/fila/<id>.md` com
objetivo, prioridade sugerida, dependências, comportamento esperado, exemplos
e critérios de aceite. Linke aqui. Proposta não significa autorização de deploy.

## Ferramentas e saves

| ID | Estado | Entrega e critério de aceite |
| --- | --- | --- |
| ADM-01 | Validado localmente | Player por padrão. Tester e admin só por autorização do servidor. Testar dono, terceiros, revogação e slots inválidos. |
| ADM-02 | Validado localmente | Incorpora **SAVE-02** (isolamento por conta). Separar conta, principal e três sandboxes antes de hidratar. Preservar save local antigo e impedir herança automática entre contas. Cópia somente do próprio principal para teste vazio. |
| ADM-03 | Validado localmente | Seletor PT/EN, indicador de sandbox e primeiras ações de recursos. Negar ações no principal e sem autorização. |
| [ADM-04](docs/fila/ADM-04.md) | Validado localmente | Login, recuperação por OTP, troca A → B → A, abas, dispositivos, revogação, backup, migração e reversão em ambiente isolado. Importação do legado com titularidade, prévia e cancelamento. |
| [ADM-05](docs/fila/ADM-05.md) | Validado localmente | Auditoria, gestão de permissões por operador e descarte/recriação de slots. Contrato de elegibilidade para ranking, conquistas competitivas e eventos globais futuros: somente principal autenticado; validar também no servidor antes da integração. |

### Saves necessários para concluir ADM-04

| ID | Prioridade | Estado | Aceite restante |
| --- | --- | --- | --- |
| SAVE-01 | Bloqueador | Validado localmente | Uma fila por contexto de conta e slot na página. Prazo normal de 20 s com mutações a cada 200 ms e de 2,5 s a partir do primeiro evento crítico, quando disponível. Agrupar alterações durante um envio em outro lote, sem envios simultâneos, inclusive com save manual. Reter alterações após erro e pausa; nunca enviar prévia offline descartada ou dados de outro slot. Revalidar em ADM-04. |
| SAVE-03 | Alta | Validado localmente | Retomada de login e inicialização, disputa pelo primeiro save, releitura em conflito, tomada e liberação condicional da sessão. Expiração pelo relógio do servidor. Duplicação e recarga verificadas em Chromium. Requer a RPC cloud_session_clock antes do deploy. |
| SAVE-04 | Alta | Validado localmente | Gravação em lote com reversão por conta e slot. Testados interrupção, falta de espaço, JSON inválido, versão futura, migração com volta ao backup, aceite e descarte da prévia offline, recarga da dungeon sem criar peça em (0,0). Evidências em [ADM-04](docs/fila/ADM-04.md). |

**Conciliação técnica.** O SAVE-01 modular agora usa uma fila única por
contexto da página. A coordenação entre abas e dispositivos fica em SAVE-03. O SAVE-02
antigo foi absorvido por ADM-02, com validação ampliada em ADM-04.

- SAVE-01: fábrica adaptada de `25d52fa`. Rodar `node tests/cloud-save-scheduler.mjs` e `node tests/sandbox.mjs` para prazos, pausa, concorrência, falha capturada pela store e chamadas manuais e forçadas. Ver [evidências e limites](docs/fila/ADM-04.md).
- SAVE-03: `node --test tests/server-clock.mjs tests/cloud-save-scheduler.mjs`, `node tests/sandbox.mjs` e `tests/supabase-local/test.ps1`. Ver [evidências e limites](docs/fila/ADM-04.md).
- Aproveitar cenários de `src/store/cloudSaveStore.test.ts` e `src/store/save.test.ts`. Substituir a adoção automática do save sem dono pela importação explícita. Testar primeira entrada com e sem save remoto e impedir que o sandbox substitua o principal.
- Não copiar em bloco stores, dependências ou a configuração de testes da base antiga (1.0.59). Portar os testes úteis e executá-los no contexto modular antes de marcar o item como validado.

### Evidências e limites da primeira entrega

- `npm run build:pages`: TypeScript e bundle aprovados; aviso de chunk acima de 500 kB.
- `node tests/sandbox.mjs`: Chromium com API simulada. Cópia 42 → 1.042 de ouro só no sandbox; bloqueio do slot ocupado, troca de conta, login, perda de privilégio, legado, interrupção offline, heartbeat sem rede e autosave durante geração contínua.
- [Matriz de autorização e instruções](supabase/README.md): PGlite e Supabase local com dados sintéticos. Migração de perfis e slots aplicada em produção sob autorização explícita, sem promoção de contas nem deploy do cliente.
- Configurações → Sandbox: para tester/admin, criar/abrir um dos três slots ou copiar o principal a um vazio. Ações iniciais: ouro, areia e créditos. Para voltar, usar o mesmo menu. O perfil é concedido fora do cliente.
- O perfil controla quais linhas podem ser acessadas. Não há validação autoritativa do conteúdo de cada snapshot: bloquear cópia reversa na interface não impede adulteração do próprio save no cliente. Antes de competição, validar resultados no servidor.
- O save sem proprietário continua no modo local. Não promover a branch sem validar a transição de legado, OTP e reversão em ADM-04.

## Reescrita incremental

Cada módulo entrega regras, testes de regressão, ferramentas de teste e guia
para adicionar conteúdo. Manter saves compatíveis e preservar balanceamento
até decisão explícita. Não misturar refatoração de regras com o visual.

1. [CORE](docs/fila/CORE.md), base validada localmente: contratos e snapshots antigos, motor determinístico, comandos, eventos, relógio, aleatoriedade por seed e registro tipado de conteúdo. Inspetor de eventos e replay. Medições em OFFLINE-01 e equivalência em GAME-01.
2. [SAVE](docs/fila/SAVE.md), validado localmente para progressão: migração, recuperação, conflitos e retomada do relógio e sorteios. Velocidade zero permite prévia offline e permanece zero ao voltar.
3. [HERO](docs/fila/HERO.md), validado localmente: atributos e modificadores, custos efetivos, bônus por origem, inspeção de nível e recursos.
4. [LOOT](docs/fila/LOOT.md), validado localmente: economia, equipamentos, forja, baús, mercados, recompensas e perdas por capacidade.
5. [FIGHT](docs/fila/FIGHT.md), validado localmente por encontro: motor comum para combate animado, instantâneo e offline, resgate, efeitos, custo de mana com Inteligência e cajado.
6. [WORLD](docs/fila/WORLD.md), validado localmente: grid, deck, fog, bioma e exploração. Gerador de cenários, condições reutilizáveis, encaixe único e fuga por magia de teleporte, inclusive para a Torre Azul.
7. [SCENE](docs/fila/SCENE.md), validado localmente: saída dos interiores e teleporte automático da Torre Azul, isolamento de caçadas, rota até o chefe, bloqueio e resumo de vitória. Simulador de chefe, sucesso e fracasso.
8. [PARTY](docs/fila/PARTY.md), validado localmente: movimento compartilhado, retorno da dungeon, formação, simulação de NPCs e progresso das missões.
9. [GAME-01](docs/fila/GAME-01.md) e [OFFLINE-01](docs/fila/OFFLINE-01.md), validados localmente nos cenários documentados: relógio compartilhado e prévia isolada em Worker.
10. [UI técnica](docs/fila/PERF-02.md), validada localmente: arena e miniplayer compartilham leitura e comandos. O relógio da sessão permanece ativo entre abas.
11. QA técnico local após UX-01 e PERF-01: 206 testes unitários, 67 verificações em `node tests/sandbox.mjs`, build Pages, `node tests/ui-performance.mjs`, 12 cenários em `node tests/ux-dialogs.mjs` e Supabase local (API, OTP e navegador; zero usuários antes e depois) aprovados. PGlite aprovado na rodada anterior. Paridade em [GAME-01](docs/fila/GAME-01.md), medições em [OFFLINE-01](docs/fila/OFFLINE-01.md) e simulação em Worker sem banco em [BAL-01](docs/fila/BAL-01.md).

### Ferramentas independentes da ART

| ID | Estado | Entrega e evidência |
| --- | --- | --- |
| [QA-01](docs/fila/QA-01.md) | Validado localmente | Perfil completo: 10 etapas, 225 unitários, 67 verificações de integração e 12 cenários de diálogos. Consultar o check QA no PR para a execução remota do commit. |
| [DEVTOOLS](docs/fila/DEVTOOLS.md) | Validado localmente | Comandos locais para cinco inspetores, consultas e testes. 222 testes aprovados em `npm test`. Build Pages e testes de navegador de PERF-02 aprovados em PT/EN. |
| [CONTENT](docs/fila/CONTENT.md) | Validado localmente | Validação de 24 palavras, 126 magias, 11 monstros, 5 classes, 8 regras de fog e 18 conquistas. Consultas por ID e par, referências e efeitos de entrada. |

### Critérios incorporados aos módulos

Os itens abaixo são executados **dentro** das etapas indicadas, não depois
de QA. A prioridade indica o impacto dentro da etapa. Cada ID tem um único
aceite, mesmo quando exige mais de um módulo.

| ID | Prioridade | Etapas | Critério de aceite |
| --- | --- | --- | --- |
| [GAME-01](docs/fila/GAME-01.md) | Bloqueador | CORE → FIGHT → QA | Mesma versão, estado inicial, seed, comandos e tempo simulado devem reproduzir eventos e recompensas online e offline. Fixar tolerâncias de tempo antes do teste. Comparar o resultado de pular ou animar o mesmo combate, inclusive em encontros especiais. |
| [OFFLINE-01](docs/fila/OFFLINE-01.md) | Alta | CORE → SAVE → FIGHT → UI → QA | Calcular o progresso offline em Web Worker e exibir a prévia sem travar a interface. Cumprir as metas de tempo em desktop sem perder a equivalência de GAME-01. Aplicar o resultado uma única vez ao aceitar; descartar sem alterar o save. |
| GAME-02 | Alta | HERO, LOOT, FIGHT, SCENE | Cinco casos abaixo validados localmente nos respectivos módulos. |
| [PERF-01](docs/fila/PERF-01.md) | Alta | SAVE, validado localmente | Grade de 1.024 casas em 10 s: 10 → 2 mapas completos, 40 → 42 escritas com relógio, diário 78% menor em volume acumulado. Quedas: último lote restaurado, 1 s pendente nas duas amostras. |
| [PERF-02](docs/fila/PERF-02.md) | Média | CORE → UI, validado localmente | Após CONTENT: entrada 521.928 bytes, batalha 894.387 de 900.000. Navegação sob demanda e falha de carregamento testadas. |
| [UX-01](docs/fila/UX-01.md) | Alta | UI atual, parcial | Teclado, foco, nomes, movimento reduzido e diálogos em PT/EN no desktop e celular emulado. Validar com leitor de tela real e aparelho físico. Repetir após integração visual. |
| [BAL-01](docs/fila/BAL-01.md) | Média | Implementado em DEV | Limite relativo da exploração, progressão após 60, XP de inimigos fracos, proteção de fragmentos, preços e mochila cheia. Duas mãos (75% + 55%) preservadas. Simulações sintéticas, sem coleta de uso real. |

**GAME-02: regressões por módulo**

- [x] LOOT: separar recompensa de exploração de ouro por vitória. Derrota não paga ouro do inimigo e a mesma vitória não paga duas vezes.
- [x] HERO: recuperações pagas encarecem até a próxima subida de nível; crédito e redistribuição não avançam o contador. Lote e redistribuição intercalada custam 1.111 de ouro para três pontos no nível 10.
- [x] SCENE: preservar um destino ainda válido após batalha ou retorno de interior. Não avançar enquanto houver transição ou resumo pendente.
- [x] FIGHT: salvar e recarregar um combate com mais de 20 registros mantendo os 20 mais recentes na ordem exibida.
- [x] FIGHT: só descontar a carga de pulo ao aceitar a ação. Testar recusa, clique repetido e troca de combate no mesmo ciclo.

**Referência de PERF-02:** aproveitar o carregamento sob demanda de Mapa,
Grupo, Inventário, Grimório e Missões em `25d52fa:src/App.tsx`. Não substituir
o arquivo atual: a versão antiga não tem as cenas da Torre Vermelha.

## Regras da fila

- Estados: Proposta, A fazer, Em andamento, Parcial, Validado localmente, Bloqueado, Concluído. Os critérios por módulo começam em A fazer; propostas futuras ficam fora da execução.
- Parcial indica aceite incompleto, mesmo se um subconjunto passou nos testes. Para concluir, exigir implementação, regressão proporcional ao risco, build, revisão do diff e validação no ambiente definido pelo item.
- Registrar evidências e pendências antes de avançar. Diferenciar teste sintético, homologação e produção.
- Segurança e integridade do progresso precedem conteúdo novo. Nenhuma ferramenta precisa de acesso a saves de terceiros.

## Fim da fila DEV | Dependências da ART

Somente depois das entregas independentes. Preservar a aprovação específica
de cada item. Nenhuma dependência de arte bloqueia GAME-01, OFFLINE-01 ou QA técnico.

As fichas de integração e referências a prévias locais ficam em `docs/fila/<ID>.md` no ambiente de trabalho, fora do pacote técnico.

- **UI-ART-01 · Continuação:** aguardar aprovação das animações ART-018. Antes de alterar a memória da névoa, confirmar a regra da seleção. Preservar a integração já validada e repetir UX-01 nos fluxos alterados.
- TOOL-ART-01 · Editor de sprites e animação 2D. Arquitetura modular aprovada na ART. Começar pelo núcleo e pela spritesheet de ataque. Exigir cobertura por Codex e ChatGPT conectado em cada módulo.
- [UI-ART-02](docs/fila/UI-ART-02.md) · Batedora a 45° integrada na DEV no lugar do personagem provisório. A montagem por arma da Forja a 45° e os dois projéteis da Batedora fazem parte da [1.0.69](docs/1.0.69.md). As demais direções aguardam a ART.
- UI-ART-03 · Magias: integrar conforme cada entrega for liberada, com os mesmos critérios de autorização e QA.
- [BIOME-01F](docs/fila/BIOME-01.md#entradas) · Arte do Deserto: substituir placeholders de inimigos, tile, props e arena quando a ART entregar.
- **UX-02 · Proposta, sem autorização de execução.** Após estabilizar a UI e UX-01, testar a primeira sessão e identificar onde o jogador perde o próximo objetivo. Propor introdução, feedback e metas de médio prazo com base nesses pontos.
