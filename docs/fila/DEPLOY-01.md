# [DEV] DEPLOY-01 | Requisitos do Editor 2D no próximo deploy

Estado: Proposta. Registrada em 27/12/2026 a pedido da frente Editor 2D.

Prioridade sugerida: bloqueia o próximo deploy e a migração `sandbox_operations`

Depende de: autorização de Lucas para deploy e para cada migração. Este item
não autoriza nenhum dos dois.

## Objetivo

O Editor 2D usará o mesmo projeto Supabase e o mesmo site do jogo. Publicar o
jogo não pode derrubar a tela de autorização do Editor, e a IA conectada a ele
não pode agir nas funções do jogo.

## Comportamento

1. **Tela de autorização.** `scripts/deploy-pages.ps1` recria a `gh-pages`
   somente com o conteúdo de `dist` e envia com `push -f`. A página do
   [PR 3](https://github.com/Spinon/Incremental-Idle/pull/3) entra direto na
   `gh-pages`, então o próximo deploy a apagaria. Incluir a versão vigente em
   `public/autorizar-ia/index.html`. A pasta `public/` ainda não existe nesta
   branch; o Vite a copia para `dist` sem configuração extra.
2. **Migração `sandbox_operations`.** `ii_private.authorize_tool` é
   `SECURITY DEFINER`, liberada a `authenticated`, e hoje só confere conta,
   perfil, slot e geração. Recusar sessões cujo token tenha `client_id`
   (`auth.jwt() ->> 'client_id'`), a marca que o Supabase põe nas sessões
   abertas por um aplicativo autorizado.

## Limites conferidos no código

- `authorize_tool` não lê nem altera o conteúdo dos saves. Sem o bloqueio, a IA
  de uma conta tester ou admin poderia registrar uso de ferramenta na auditoria.
- O acesso direto a `cloud_saves` e `game_roles` é barrado pela migração do
  próprio Editor 2D (`20261227180000_editor_2d_projects.sql`), ainda não aplicada.
  As políticas atuais do jogo não olham `client_id`. Essa migração precisa vir
  antes de ligar o servidor OAuth.
- `manage_sandbox` é `SECURITY INVOKER` e, por isso, segue as políticas das tabelas.

## Critérios de aceite

- [ ] `npm run build:pages` gera `dist/autorizar-ia/index.html` idêntico à versão vigente.
- [ ] Token com `client_id` recebe `false` de `authorize_sandbox_tool` e não gera auditoria.
- [ ] Token comum de tester e admin continua autorizado.
- [ ] Os dois casos cobertos em `tests/db` com dados sintéticos.

## Fora do escopo

Merge do PR 3, deploy, aplicação de migrações e ativação do servidor OAuth.
