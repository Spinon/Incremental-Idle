# Sandbox: autorizacao no banco

**ADM-04/05: ambiente local, sem liberacao de producao.** A migration `20261220121003_sandbox_slot_authorization`
ja foi aplicada no projeto Incremental-Idle. Nao reaplicar. Na primeira
implantacao, a transacao remota tambem bloqueou escritas brevemente e verificou
quatro policies permissivas e ausencia de slots fora de default. A migration
local mantem o corpo reutilizavel sem exigir dados vazios nos outros slots.

Para reproduzir a evidencia do PGlite, veja [Testes sem producao](#testes-sem-producao). O runner migra um banco
em memoria e restaura o backup em outro. Nao precisa de projeto Supabase,
CLI, psql, variaveis do cliente nem credenciais.

## Contrato e pre-requisitos da primeira migration

- `public.game_roles(user_id uuid primary key, role text not null)` aceita somente
  `tester` ou `admin`; ausencia de linha significa `player`. Authenticated le apenas
  seu perfil, sem INSERT/UPDATE/DELETE. Admin no jogo nao e administrador do banco.
- Authenticated acessa apenas seu `default`; tester/admin tambem acessam seus
  `sandbox-1`, `sandbox-2`, `sandbox-3`. Nenhum perfil le saves de terceiros.
- Banco Supabase com `auth.users(id)`, `auth.uid()`, roles `anon`, `authenticated`,
  `service_role` (BYPASSRLS), e `public.cloud_saves` existente com `user_id uuid`,
  `slot_key text default 'default'`. O cliente depende de unicidade
  `(user_id, slot_key)` para leitura individual e criacao sem sobrescrita.
  A migration nao cria/reconstroi cloud_saves, nao altera colunas nem dados.
- `game_roles` deve estar ausente. Aplicar como proprietario das tabelas ou
  administrador. Revise o schema real, policies restritivas existentes, grants
  herdados/de coluna, triggers, views e RPCs SECURITY DEFINER antes de integrar.
  Nao se atribui um baseline ficticio ao banco existente.
- Policies permissivas antigas sao preservadas, mas limitadas pela policy
  RESTRICTIVE com USING e WITH CHECK. ACLs diretas sao reduzidas; outros roles
  comuns ficam bloqueados. Outras policies restritivas podem limitar mais.
  Superusers e BYPASSRLS (incluindo service_role) ficam fora dessa garantia:
  nunca exponha credenciais privilegiadas no app. Views/RPCs privilegiadas exigem
  auditoria separada. Nao sao criadas funcoes SECURITY DEFINER nesta migration.

### Contrato observado no cliente (ADM-04/05)

- `src/infrastructure/saveSession.ts`: `readRole` consulta `game_roles.role`
  por `user_id` com `maybeSingle`; ausencia, erro ou valor desconhecido retorna
  `player`. `src/core/saveContext.ts` enumera exatamente os tres sandbox acima.
- `src/store/cloudSaveStore.ts` le por `(user_id, slot_key)` com `maybeSingle()`.
  Com RLS, uma consulta sem resultados nao prova que o slot esteja vazio.
- `upsertSnapshot` usa INSERT para principal ausente e UPDATE condicional para
  linhas existentes. A criacao de sandbox passa por `manage_sandbox`. Copiar
  sincroniza o principal e clona no servidor, sem sobrescrever destino ocupado.
  Recriar exige confirmacao, revisao intacta e ausencia de sessao ativa.
  A exclusao e a insercao sao atomicas. Descartar exige as mesmas protecoes.
- Gravacao normal e heartbeat usam filtros PostgREST em
  `metadata->>activeClientSessionId` e `metadata->>activeClientHeartbeatAt`.
  A liberacao filtra pelo ID da sessao; a tomada forcada pode dispensar o
  filtro de posse. A expiracao do SAVE-03 usa uma amostra de horario do servidor
  via RPC `cloud_session_clock`, reutilizada por ate cinco segundos. Se a RPC
  falhar, o cliente nao assume a sessao pelo relogio local. A RPC ainda precisa
  de autorizacao e instalacao em producao antes do deploy do cliente.
- RLS isola dono/perfil/slots; nao prova origem `default -> sandbox`, nao valida shape,
  versao ou coerencia do JSON/envelope, nem impoe lock de sessao contra cliente
  malicioso que omita filtros. `metadata` e conteudo escritos pelo cliente nao
  sao autoridade de autorizacao. Nao se promete protecao antitrapaca.
- UPDATE com retorno depende tambem de SELECT. ACL e RLS precisam funcionar
  juntas; service_role/BYPASSRLS nao representa um cliente comum. Referencia:
  [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Mapeamento de `src/store/save.ts` e `cloudSaveStore.ts`. Os tipos abaixo sao
da **fixture**, nao um inventario do destino:

| Coluna | Tipo no ensaio | Contrato de escrita/leitura |
| --- | --- | --- |
| `save_data` | jsonb | Snapshot com `entries` de strings serializadas e `lastActiveAt` opcional em ms. |
| `save_schema_version` | integer | Versao atual 2. Na sincronizacao o cliente compara tambem `save_data.schemaVersion` e bloqueia versao futura. |
| `game_version` | text | `appVersion` do snapshot. |
| `local_save_id` | text | `localSaveId`, nao e o dono. O gerador admite fallback nao UUID. |
| `local_updated_at` | timestamptz | `capturedAt` do snapshot; usado na comparacao de progresso. |
| `metadata` | jsonb | Campos de sessao ou origem do clone; pode mudar sem alterar `save_data`. |
| `updated_at` | timestamptz | Lido, nunca enviado pelo cliente. Conferir default e comportamento em UPDATE, inclusive de metadata. |

As migrations exigem essas colunas e um trigger de atualizacao de timestamp.
Antes da homologacao, comparar tipos, nulabilidade, defaults, unicidade,
triggers, grants e policies com um esquema de teste equivalente. Verificar o
retorno das escritas pela API e o fluxo Realtime por usuario e slot.

### Operacoes e auditoria (ADM-05)

- `20261220143230_sandbox_operations` requer a autorizacao anterior, o schema
  `ii_private` livre e nao exposto na API e um executor confiavel com BYPASSRLS.
  Adiciona `sandbox_generation uuid` sem reescrever saves legados. O trigger
  gera o identificador em cada INSERT de sandbox e bloqueia UPDATE de geracao,
  slot ou dono. O principal continua com NULL. A geracao separa as chaves
  locais de um slot recriado em outro dispositivo.
- `authorize_sandbox_tool` valida titular, perfil, geracao e ferramenta antes
  da concessao local. As funcoes SECURITY DEFINER de autorizacao e auditoria
  estao em `ii_private` com search_path vazio. A API publica usa SECURITY INVOKER.
- `game_audit` registra concessoes/revogacoes, criacoes e descartes (inclusive
  no CRUD direto), e autorizacoes de ouro, areia ou creditos. Nao registra
  tokens, snapshots ou e-mail. Uma recriacao gera descarte + criacao. Um evento
  de ferramenta nao comprova que o navegador gravou o recurso. Negativas e
  operacoes revertidas nao geram eventos. Atores sem auth.uid() ficam nulos.
  Registros persistem apos remocao da conta. Definir retencao antes de publicar.
- Revisao e sessao sao protecoes do fluxo de gestao, nao uma restricao de todo
  CRUD direto. Para competicao futura, filtrar `slot_key = 'default'` e validar
  resultados no servidor. Nao confiar em flags ou progresso enviados pelo app.

## Aplicacao somente local / sandbox isolado

Em Windows, com Docker Desktop local, Node 24, dependencias do projeto e
Supabase CLI 2.109.1 no cache npm. Nunca usar `link`, `db push` ou um projeto
existente. A instancia `ii-adm04` deve ser privada e descartavel. A CLI pode
publicar portas em todas as interfaces. Nao expor a redes nao confiaveis.
Na primeira inicializacao, a partir da raiz:

```powershell
npx.cmd --offline supabase start --workdir tests/supabase-local -x studio,storage-api,imgproxy,postgres-meta,edge-runtime,logflare,vector,supavisor | Out-Null
Get-Content -Raw tests/supabase-local/baseline.sql | docker exec -i supabase_db_ii-adm04 psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
Get-Content -Raw supabase/migrations/20261220121003_sandbox_slot_authorization.sql | docker exec -i supabase_db_ii-adm04 psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
Get-Content -Raw supabase/migrations/20261220121501_cloud_session_clock.sql | docker exec -i supabase_db_ii-adm04 psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
Get-Content -Raw supabase/migrations/20261220143230_sandbox_operations.sql | docker exec -i supabase_db_ii-adm04 psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
```

Pare ao primeiro erro. Os scripts SQL nao sao idempotentes. Ao retomar com
volumes existentes, inicie os servicos, aplique apenas as migrations ausentes
e rode a suite abaixo. O teste browser usa dois contextos do Chromium e
nao depende de Realtime. Para repetir so ele, passe `-Suite browser`.
Inclui troca de contas A/B/A no mesmo perfil, recuperacao com Mailpit,
outra aba e recarga durante o OTP, e comparacao das linhas antes/depois.
O runner passa chaves locais apenas aos processos Node filhos, cria contas
sinteticas e as remove ao finalizar. Nao imprime tokens de recuperacao.

```powershell
.\tests\supabase-local\test.ps1
npx.cmd --offline supabase stop --project-id ii-adm04 --workdir tests/supabase-local
```

## Ensaio de restauracao PostgreSQL (ADM-04/05)

Na raiz, com Node 24, Docker local em execucao e a imagem
`public.ecr.aws/supabase/postgres:17.6.1.104` ja em cache:

```powershell
node tests/supabase-local/restore.mjs
```

Nao requer a stack da CLI. Usa apenas containers novos, sem rede externa,
portas publicadas ou volumes do host, removidos ao final. Usa o PostgreSQL
da imagem Supabase, o contrato de `tests/supabase-local/baseline.sql` e as
migrations 20261220121003, 20261220121501 e 20261220143230. Nao recebe URL de banco.
Exija codigo de saida zero e todas as etapas PASS.

1. Confere o contrato da fixture e captura os tres usuarios sinteticos de
   `auth.users` e o schema `public` com `pg_dump -Fc`. Nao ha escritores
   concorrentes. Os dois arquivos ficam na memoria do processo Node.
2. Restaura em servidor independente antes de migrar. O schema `public`
   ja existe: a lista de restauracao omite somente seu CREATE SCHEMA.
   Na instancia vazia, neutraliza os grants padrao de tabelas e funcoes
   do usuario que executa o restore. Sem isso, observamos EXECUTE adicional
   para anon e authenticated na funcao de trigger. Reaplica as ACLs do
   arquivo e compara tambem os privilegios padrao para objetos futuros.
3. Exercita ROLLBACK antes do COMMIT com tres saves sobrescritos e alteracoes
   de estrutura e acesso. Depois aplica as tres migrations,
   exige preservacao dos 18 saves sem promover contas, insere os perfis
   tester e admin e modifica os tres saves principais. Autoriza uma ferramenta
   em sandbox legado e recria outro. Inclui `ii_private`, auditoria e sequencia
   no segundo backup. Confere os grants da sequencia e os defaults do seu dono.
4. Restaura cada ponto em servidor novo, compara as linhas completas e o
   catalogo de `catalog.sql` com o momento da captura. Verifica leituras e
   escritas por perfil com SET LOCAL ROLE e auth.uid(), sem JWT de usuario.
   A origem deve permanecer intacta.

Este teste nao e um script de recuperacao em producao. Nao substitui backup
integral de Auth, Storage ou de outras dependencias. A volta ao primeiro
ponto exclui as escritas posteriores e restaura as permissoes antigas.
Nunca promover essa copia diretamente. Para dados reais, preservar e
reconciliar as alteracoes posteriores antes de qualquer troca de instancia.
Referencias: [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)
e [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html).

## Perfis e revogacao

Somente administrador do banco ou backend confiavel com service_role:

```sql
-- Substitua pelo UUID de uma conta de teste existente em auth.users.
select public.set_game_role('00000000-0000-0000-0000-000000000002', 'tester');

-- Ausencia = player; nao apagar saves nem remover a policy restritiva.
select public.set_game_role('00000000-0000-0000-0000-000000000002', 'player');
select id, created_at, actor_id, action, slot_key, old_role, new_role
from public.game_audit where subject_id = '00000000-0000-0000-0000-000000000002'
order by id desc limit 50;
```

A revogacao vale para novas consultas apos commit, conforme o snapshot da
transacao; nao depende de refresh de JWT. Nao remove copias ja baixadas e nao
interrompe transacoes em andamento. Metadata do usuario nao concede acesso.

## Testes sem producao

Na raiz do worktree, com Node e PGlite no prefixo temporario. Nao requer
Docker, chaves, rede de banco ou dependencias no repositorio:

```powershell
$env:PGLITE_DEPS = node -p "require('path').join(require('os').tmpdir(),'ii-db-auth-pglite')"
# Se a dependencia temporaria ja existe, nao instalar nem acessar rede.
# Preparacao opcional separada (usa rede npm, nunca rede de banco):
# npm install --prefix "$env:PGLITE_DEPS" --no-save --package-lock=false @electric-sql/pglite@0.6.3
node tests/db/run-pglite.mjs
if ($LASTEXITCODE -ne 0) { throw 'Falha no ensaio ADM-04' }
```

Exigir saida com codigo zero, todas as etapas `PASS` e a versao do PostgreSQL
ao final. Um `PASS` parcial nao basta. Cada execucao parte de um banco vazio.

O runner carrega `tests/db/fixture.sql` e `tests/db/legacy-saves.sql` (somente
dados sinteticos), faz backup, ensaia o rollback, aplica a migration original
e testa a restauracao em outra instancia. Na instancia migrada,
`tests/db/authorization.sql` testa CRUD/upsert por perfil e slot, terceiros,
mudanca de dono/slot, metadata forjada, anon, UID ausente, ACLs, policies
permissivas anteriores/acidentais e revogacao sem apagar saves. SQLSTATEs de
negacao sao verificados. Nunca execute a fixture em banco existente.

### Evidencia local de preservacao e rollback (ADM-04)

`legacy-saves.sql` amplia somente a fixture: 18 saves sinteticos distintos,
tres usuarios x seis slots, incluindo seis linhas em `legacy`/`sandbox-4` que
ficam inacessiveis pelo cliente, mas nao sao apagadas. Inclui versoes 1/2,
campos desconhecidos, entries serializadas, null/array, timestamps e metadata
de sessao antiga. Nao sao saves reais nem prova de que o app consegue importa-los.
O slot sintetico `legacy` ja tem dono. Nao equivale ao save antigo sem dono
do navegador. Nenhuma linha e promovida para `default` ou vinculada a outra
conta. Importacao com confirmacao de titularidade, previa e cancelamento,
backup e restauracao das stores locais continuam fora deste ensaio.

Os defaults dessa fixture permitem INSERTs minimos da matriz de autorizacao;
nao documentam defaults existentes no banco real. Nao ha trigger sintetico de
`updated_at`, nem verificacao de sua atualizacao automatica.

O runner e `rollback.mjs` verificam estes cenarios automaticamente:

1. Executa o corpo da migration com BEGIN, substituindo somente o COMMIT final
   em memoria por rollback explicito. Compara todas as 18 linhas e o catalogo.
2. Repete o DDL sem COMMIT. **Somente no teste**, sobrescreve `save_data`
   das tres linhas `legacy` e exige tres linhas afetadas. Injeta divisao por
   zero (`22012`), confirma que a transacao esta abortada (`25P02` na consulta
   seguinte) e executa ROLLBACK na mesma sessao. Compara saves, colunas,
   constraints, flags RLS/FORCE RLS, ACLs diretas e policies com o estado
   inicial, sem `game_roles` residual.
3. Aplica o arquivo original com COMMIT e compara todos os envelopes, colunas
   e constraints de `cloud_saves`. Exige `game_roles` vazia: nenhum dono
   recebe privilegios pela migracao. Tanto `BEGIN; ROLLBACK` posterior quanto
   ROLLBACK sem transacao nao desfazem a migration ja confirmada.
4. Restaura o backup pre-migracao em outra instancia e verifica os dois
   estados conforme descrito abaixo.
5. Executa `authorization.sql`, que termina em rollback, e compara novamente
   dados/catalogo, incluindo os perfis. `contract-limits.sql` exige `23505`
   no INSERT de clone em slot ocupado e compara a linha inteira do destino
   antes de prosseguir. Demonstra os limites de conteudo, lock e troca entre
   slots permitidos. Apos o rollback dessa suite, compara o estado novamente.

Para incluir linhas ocultas por RLS, o runner compara os saves com a sessao
privilegiada da fixture, ordenados por dono e slot. A matriz de acesso troca
explicitamente de role. O PostgreSQL serializa cada linha com `to_jsonb(s)::text`
para preservar microssegundos e inteiros acima de `Number.MAX_SAFE_INTEGER`
sem conversao para Date ou Number no Node. A comparacao e logica, nao verifica
bytes dos arquivos, ordem original das chaves JSON, WAL ou OIDs.
O runner nao modifica a migration nem fornece URL ou credenciais.

### Backup antes da migracao e restauracao depois do COMMIT

O mesmo comando `node tests/db/run-pglite.mjs` executa o ensaio. Apos carregar
as fixtures e antes do primeiro ensaio da migration, `dumpDataDir()` captura
o diretorio de dados da instancia original em memoria. O runner nao grava
um arquivo de backup no repositorio.

- **Copia restaurada:** depois do COMMIT na original, o runner inicializa
  outro PGlite com `loadDataDir`, sem reaplicar as fixtures. Exige igualdade
  com o snapshot anterior: 18 saves completos, tabelas e colunas de `public`,
  constraints, flags de RLS, ACLs de tabela e policies. Isso inclui a ausencia
  de `game_roles` e as permissoes antigas, deliberadamente inseguras.
- **Original migrada:** depois de fechar a copia, o runner compara novamente
  a original com o snapshot pos-COMMIT. Ela deve manter `game_roles` vazia,
  as novas policies e os saves intactos. A matriz de autorizacao continua
  nessa instancia.

O ensaio local recupera apenas o estado no instante do backup. Nao reproduz
nem reconcilia gravacoes posteriores, nao substitui a instancia migrada e
nao valida restauracao em Supabase real, em outra versao ou a partir de
armazenamento persistente. Ambas as instancias sao descartaveis.

### Plano de reversao e limites

- Antes de COMMIT, um erro aborta a transacao; executar ROLLBACK na mesma sessao
  restaura o estado anterior. O teste injeta falha tardia para cobrir inclusive
  DDL/grants/policies ja executados. Nao execute o arquivo inteiro dentro de um
  BEGIN externo esperando reverte-lo: ele contem seu proprio COMMIT, e BEGIN
  aninhado nao cria uma transacao independente nem neutraliza esse COMMIT.
- Depois de COMMIT, ROLLBACK nao e um down migration. Este repositorio nao oferece
  reversao pos-commit pronta. Nao remover `cloud_saves_slot_boundary`, desabilitar
  RLS ou restaurar os grants amplos da fixture para recuperar disponibilidade:
  isso pode reabrir acesso indevido. A fixture antiga e deliberadamente insegura.
- Contencao funcional: suspender uso sandbox e, por operador confiavel, revogar
  perfis em transacao, preservando os saves. Isso nao desfaz o schema nem apaga
  copias ja baixadas; consulte os limites de snapshot descritos acima.
- Reversao estrutural pos-commit requer plano compensatorio separado e revisado,
  inventario/backup anterior de schema, policies, ACLs e dados, preservacao de
  saves/perfis escritos apos a migration, janela coordenada e ensaio em copia
  local descartavel. Restaurar backup antigo pode perder escritas posteriores.
  Preferir correcao progressiva que mantenha o isolamento quando possivel.
- Nenhum backup de ambiente real, down migration, transacao concorrente, crash,
  recuperacao WAL, runner de deploy ou ambiente remoto foi validado aqui.
  Esta evidencia nao autoriza aplicacao nem reversao em producao.

Validado com PGlite 0.6.3 / PostgreSQL 19.0. Limites: auth.uid() e auth.users sao
simulados; nao valida a versao PostgreSQL do destino, JWT real, PostgREST,
Realtime, concorrencia, triggers/views/RPCs do baseline real ou o app. Complemente
com os testes de integracao em Supabase local descritos acima.

Referencias consultadas:
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[PostgreSQL CREATE POLICY](https://www.postgresql.org/docs/current/sql-createpolicy.html),
[PostgreSQL ROLLBACK](https://www.postgresql.org/docs/current/sql-rollback.html),
[API PGlite: dumpDataDir e loadDataDir](https://pglite.dev/docs/api).

## Pilhas de consumiveis em DEV

A migração [20261231050000_inventory_stacks](migrations/20261231050000_inventory_stacks.sql)
está somente em DEV. Ela depende das três migrações de sandbox e relógio.
Não regrava saves. O cliente converte os dados quando abre o slot e só
envia após passar pelas proteções de sincronização habituais. Inventário,
snapshot e coluna `save_schema_version` identificam o formato 3. Um snapshot
parcial pode não ter inventário. Os demais stores mantêm seus envelopes.

Para uma futura implantação autorizada, verificar o esquema e os grants
vigentes, testar restauração de uma cópia isolada e instalar a proteção
antes de servir o cliente novo. Confirmar que a função de sandbox ainda
tem as mesmas regras do ambiente de destino. A barreira rejeita o retorno
de um slot convertido ao formato anterior (SQLSTATE 23514) mesmo com um
cliente antigo ainda aberto. As atualizações só de sessão continuam válidas.
Clones mantêm a versão de origem. Um slot vazio começa em v2. Descartar ou
recriar sandbox continua exigindo autorização e revisão. A proteção não
substitui RLS, controle de sessão nem a comparação de revisões na gravação.
Também não valida a economia de um cliente modificado que forje dados v3.

Se o lançamento for interrompido, manter a barreira e os registros v3.
Clientes antigos devem pedir atualização. Não baixar o número da versão nem
repor uma cópia antiga sobre progresso posterior. Corrigir com um cliente
compatível com v3. No ensaio sem commit, rollback restaura o catálogo e os
dados. Depois do commit, reverter a transação não desfaz o que foi gravado.

O ensaio PGlite inclui o contrato v2/v3 e a repetição da migração. Para
exercitar o bloqueio de linha de verdade, o teste opcional abaixo inicia
PostgreSQL 17 descartável e autenticado em 127.0.0.1, em uma porta aleatória,
com duas conexões e nenhuma credencial do projeto. Usar Linux x64 sem root
e um prefixo npm temporário reservado ao teste.

```sh
export PG_TEST_PREFIX="$(mktemp -d)"
npm install --prefix "$PG_TEST_PREFIX" --no-audit --no-fund @embedded-postgres/linux-x64@17.10.0-beta.17 pg@8.23.1
node tests/db/stack-concurrency.mjs
```

O teste observa o bloqueio com `pg_blocking_pids`. Após o commit concorrente,
uma tentativa v2 deve falhar e uma tentativa v3 com revisão desatualizada
deve afetar zero linhas. O próprio teste encerra o servidor e remove os
dados sintéticos. Para o teste de navegador, usar
`node tests/stack-upgrade.mjs ../legacy1068` com checkout local limpo
da 1.0.68 em c71cbe7 e dependências de desenvolvimento instaladas.

Para incluir o SDK Supabase e PostgREST no ensaio local, fornecer
`POSTGREST_BIN` com o caminho do binário oficial (testado na versão 18.0).
O teste cria uma função auth.uid compatível com as claims do PostgREST
apenas no cluster descartável e usa identidades e chaves temporárias.
Verifica a atualização v2 para v3, duas gravações simultâneas, tentativa
de downgrade e isolamento entre usuários. O Supabase Auth hospedado não
participa desse ensaio.
