# [DEV] ADM-04 | Homologação de contas e saves

Estado: Validado localmente. Não autoriza publicação nem reversão em produção.

## Preparação local

Usar somente dados sintéticos. Uma conta autenticada começa em `default`.
O save anterior sem dono fica no dispositivo, separado das contas e sandboxes.
Restaurar o save remoto da própria conta não é importar o legado sem dono.
Em Configurações > Conta, somente no principal autenticado, a importação
exige prévia e declaração de titularidade. Não é prova de propriedade:
quem compartilha o navegador também tem acesso ao save local. Copiar apenas
os dados do jogo, sem adotar identidade, sessão ou tempo offline do legado.
A cópia anterior fica neste navegador, por conta, e permite uma troca de volta.
Não apagar os dados do navegador se ainda precisar dessa cópia.

| Verificação | Como repetir | Limite |
| --- | --- | --- |
| Cliente | `node tests/sandbox.mjs` em Chromium | API em memória com filtros de posse simulados, sem envio de e-mail. |
| Agendamento | `node tests/cloud-save-scheduler.mjs` com Node 24 | Relógio virtual, uma fila por contexto da página. Não simula várias abas. |
| Persistência e relógio | `node --test tests/cloud-save-scheduler.mjs tests/server-clock.mjs tests/save-journal.mjs tests/save-validation.mjs` | 99 testes. Validação estrutural, não de balanceamento ou coerência de todas as regras de jogo. |
| Banco | [Contrato e comandos do PGlite](../../supabase/README.md) | PostgreSQL em memória, sem autenticação nem sessões concorrentes reais. |
| Restauração | `node tests/supabase-local/restore.mjs` | PostgreSQL 17.12 do Supabase em Docker sem rede, com dados sintéticos. Sem projeto remoto ou backup integral de Auth. |
| Supabase local | `.\tests\supabase-local\test.ps1` após preparar a instância isolada | Auth, PostgREST e Mailpit locais e dois contextos do Chromium executando o jogo sem Realtime. |
| Compilação | `npm run build:pages` | Não publica nem valida a configuração do ambiente de teste. |

## Evidências locais

- Chromium: o login restaurou um save remoto sintético v2 de 1.0.36
  (nível 12) sem adotar nem modificar o legado local sem dono (nível 77).
  A troca de contas, a revogação e o descarte da prévia interrompida passaram.
- OTP simulado: código inválido e válido, falha ao atualizar a senha, falha e
  atraso ao encerrar a sessão. Nenhuma consulta a dados do jogo antes do novo
  login. A troca de senha pela conta já autenticada liberou a sessão e recarregou.
- SAVE-01: ganhos a cada 200 ms não estenderam os prazos. Durante um envio
  retido com 13 de ouro, pedidos manual e forçado resultaram em um lote seguinte
  com 42. Após falha de rede, a nova tentativa gravou 50 de ouro.
- SAVE-04: recuperação antes de carregar as nove stores. Falhas injetadas na
  gravação e na própria reversão. No Chromium, migração v1 para v2, retorno
  confirmado ao backup, exportação restrita ao slot e tela de recuperação em
  inglês no desktop e português a 360 px. JSON inválido ou versão futura
  bloquearam o jogo e os envios. A recarga na dungeon preservou o grid exato,
  o mapa externo, a posição e a ausência da peça em (0,0).
- Prévia offline: ganhos ficam na memória até o aceite. Uma recarga antes do
  aceite recalcula a prévia. O descarte avança a hora de atividade sem aplicar
  ganhos. Testados aceite único, descarte, aba local duplicada e interrupção
  de prévia legada com backup completo ou incompleto.
- O diário temporário guarda os valores anteriores das chaves alteradas e
  requer espaço adicional. Falta de espaço interrompe a gravação. Medir o
  custo de escrita e serialização de mapas grandes em PERF-01.
- PGlite 0.6.3: 18 saves sintéticos preservados na migração. Reversão antes do
  commit recuperou três linhas sobrescritas e o catálogo. Após o commit, o
  backup anterior foi restaurado em uma segunda instância e comparado com a
  referência. O ensaio não cobre escritas posteriores ao backup.

## Integração e implantação

- Supabase local (PostgreSQL 17.12): dois clientes disputaram o primeiro save
  e a sessão. Testados renovação, expiração pelo relógio do cliente, tentativa
  de escrita e liberação pela sessão antiga, isolamento A/B por perfil,
  revogação e recuperação por OTP recebido no Mailpit. Contas sintéticas removidas.
- Produção (PostgreSQL 17.6): aplicada apenas a migração de autorização
  `20261220121003`, com autorização explícita. Quatro saves em `default` antes
  e depois, nenhum perfil atribuído. Mantidas as quatro policies por dono e
  adicionada a restrição de slots. Nenhum teste de escrita com contas reais.
- SAVE-03: Chromium com API simulada verificou recarga e aba duplicada antes
  da hidratação, falhas de inicialização e login, e colisão 23505 com sessão
  ocupada ou liberada. Com o Supabase local, B assumiu a sessão e recuperou
  42 de ouro. A perdeu acesso ao voltar ao foco e não conseguiu gravar 5.000.
  A atualização de legado com identificador e timestamp local nulos gravou 43.
  Sem Realtime, como no projeto. Não houve alteração de Auth ou publicação.
- A RPC de horário foi validada **somente localmente**. A expiração é
  coordenada pelo cliente com amostra do servidor, não uma política do banco.
  Web Locks fornece exclusão local; BroadcastChannel é apenas uma alternativa
  cooperativa nos navegadores sem Web Locks.
- SAVE-04: Chromium e Supabase local com cliente 1.0.61, migrações
  `20261220121003` e `20261220121501`. PATCH atrasado, diário de restauração
  interrompida simulado, descarte e falha de quota no segundo store. Após
  recarga o cliente e o banco preservaram 43 de ouro e 100 de areia de palavra.
- ADM-04, mesmo ambiente: cancelar preservou o principal; importar o legado v1
  e voltar ao backup confirmou 43 → 735 → 43 de ouro no cliente e no banco.
  O original local ficou intacto. Com API simulada, testados PT/EN, sandbox
  sem importação, titularidade, cancelamento, origem alterada, falta de espaço
  para o backup, conflito com revisão concorrente e resposta perdida após envio.
  O identificador da operação permite conferir o resultado sem repetir o envio.
- ADM-04, Chromium no Supabase local: no mesmo perfil, A manteve 43 de ouro
  e B começou sem save remoto, gravou 812 e não viu o backup de A. Após sair
  de B, a recuperação de A rejeitou o código incorreto e validou o recebido
  no Mailpit. Antes da correção, outra aba reconhecia a sessão temporária.
  Agora a recuperação fica em memória, separada da sessão de jogo. Outra aba
  e a recarga voltaram ao login. Um novo código permitiu trocar a senha.
  Nenhuma requisição ao PostgREST durante o fluxo, dados locais e ambas as
  linhas remotas inalteradas, inclusive metadados de sessão e timestamps.
  A senha antiga falhou e o novo login de A preservou os dois progressos.
- Backup e reversão: imagem Supabase PostgreSQL 17.12.0.009, contrato local
  e migrações 20261220121003 e 20261220121501. Antes do COMMIT, ROLLBACK
  recuperou três saves sobrescritos e o catálogo. Depois do COMMIT, duas
  restaurações em servidores novos corresponderam aos respectivos pontos de
  captura: 18 saves e três usuários em ambos; três atualizações e dois perfis
  somente na cópia mais recente. Comparados também privilégios padrão,
  permissões efetivas, policies, funções, triggers, colunas e constraints.
  A cópia mais recente passou nos testes de leitura e atualização por perfil.
  A origem permaneceu intacta. O teste não reconcilia escritas posteriores
  com uma cópia antiga nem comprova equivalência com dados reais.

## Aceite em Supabase isolado

Registrar versão do cliente, versão do banco, revisão da migração e resultado
por cenário. Não registrar tokens, senhas, códigos de recuperação ou saves reais.
Não executar a fixture do PGlite em um banco existente.

- [x] Conferir o esquema do ambiente local isolado com o contrato. Fazer backup e
  ensaiar a restauração em outra instância descartável antes da migração.
- [x] Usar duas contas de teste com progresso distinto. Testar A → B → A,
  login sem save remoto, restauração com save remoto e OTP inválido e válido.
  A recuperação não deve gravar progresso nem tomar o slot durante a troca de senha.
- [x] Com dados locais sem dono, exigir prévia e confirmação de titularidade.
  Cancelar deve preservar os dois lados. Conferir a cópia de segurança após aceitar.
- [x] Em dois clientes independentes do Supabase local, disputar o primeiro save,
  renovar e perder a sessão. A sessão antiga não pode gravar nem liberar a nova.
  Conferir também aba duplicada, recarga, queda de rede e expiração (SAVE-03).
- [x] Repetir a matriz de ADM-02 com player, tester e admin, inclusive revogação
  durante o uso. Conferir as linhas realmente lidas e alteradas em cada slot.
- [x] Simular envio lento, interrupção durante restauração, armazenamento cheio
  e descarte de prévia. Conferir ausência de mistura, perda e duplicação de dados
  após recarga (SAVE-01 e SAVE-04).
- [x] Comparar saves, perfis e permissões antes e depois da reversão ensaiada.
  Bloquear a promoção se houver divergência ou cenário pendente.
