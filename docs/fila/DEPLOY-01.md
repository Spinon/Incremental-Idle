# [DEV] DEPLOY-01 | Requisitos do Editor 2D no próximo deploy

Estado: Proposta. Registrada em 27/12/2026 a pedido da frente Editor 2D.

Prioridade sugerida: bloqueia o próximo deploy e a migração `sandbox_operations`

Depende de: autorização de Lucas para deploy e para cada migração. Este item
não autoriza nenhum dos dois.

## Objetivo

O Editor 2D usa o mesmo projeto Supabase e o mesmo site do jogo. Publicar o
jogo não pode derrubar o Editor nem a tela de autorização dele, e a IA conectada a ele
não pode agir nas funções do jogo.

## Comportamento

1. **Páginas do Editor no site.** `scripts/deploy-pages.ps1` recria a `gh-pages`
   somente com o conteúdo de `dist` e envia com `push -f`. Duas páginas já
   publicadas só existem na `gh-pages` e seriam apagadas:
   `autorizar-ia/index.html` ([PR 3](https://github.com/Spinon/Incremental-Idle/pull/3))
   e `editor/index.html` ([PR 4](https://github.com/Spinon/Incremental-Idle/pull/4)).
   Logo antes do deploy, copiar a versão vigente das duas da `gh-pages` para
   `public/`, nos mesmos caminhos. A pasta `public/` ainda não existe nesta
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
  próprio Editor 2D (`20261227180000_editor_2d_projects.sql`), que consta como
  aplicada em produção em 27/12/2026. A `sandbox_operations` ainda não consta.
- `manage_sandbox` é `SECURITY INVOKER` e, por isso, segue as políticas das tabelas.

## Critérios de aceite

- [ ] `npm run build:pages` gera `dist/autorizar-ia/index.html` e `dist/editor/index.html` idênticos aos da `gh-pages`.
- [ ] Token com `client_id` recebe `false` de `authorize_sandbox_tool` e não gera auditoria.
- [ ] Token comum de tester e admin continua autorizado.
- [ ] Os dois casos cobertos em `tests/db` com dados sintéticos.

## Fora do escopo

Deploy, aplicação de migrações e mudanças no login do Supabase.
