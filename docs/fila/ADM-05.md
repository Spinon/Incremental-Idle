# [DEV] ADM-05 | Operações de sandbox

Validado localmente no worktree de desenvolvimento. Sem implantação nem
promoção de contas reais. [Preparação, SQL e recuperação](../../supabase/README.md).

## Comportamento

- Em Configurações, tester e admin podem abrir um dos três sandboxes ou
  copiar seu principal para um slot vazio. Recriar e descartar só aparecem
  no principal. A confirmação exige o ID exato, por exemplo `sandbox-1`.
- O servidor verifica o perfil, o dono, a revisão vista no diálogo e o uso
  por outra sessão. A recriação troca o conteúdo em uma única transação.
  Cada nova geração ganha um espaço local separado. Um dispositivo com a
  geração anterior volta ao principal sem repor os dados descartados.
- Conceder e revogar perfis é tarefa de operador, nunca do administrador
  dentro do jogo. A auditoria registra alterações de perfil, criação e
  descarte de sandbox e autorização de ferramentas, não a entrega local.
- `eligibleForGlobalProgress` aceita apenas o principal autenticado. Ainda
  não existem consumidores competitivos. Antes de ativar qualquer ranking,
  conquista competitiva ou evento global, restringir a consulta no servidor
  ao principal e validar o resultado sem confiar no cliente.

## Evidências

- Node: 100 testes de fila, relógio, persistência, validação e elegibilidade.
- `node tests/sandbox.mjs`: Chromium com API simulada. Diálogo em inglês a
  360 × 640, cancelamento, ID errado, revisão alterada, sessão ocupada,
  autorização negada, descarte em português e isolamento entre contas e gerações.
- `tests/supabase-local/test.ps1`: Supabase local com Auth, PostgREST, Mailpit
  e Chromium. Permissões e revogação, concorrência, auditoria e fluxo completo:
  43 de ouro no principal, 1.043 na cópia, 43 após recriar e zero ao abrir
  vazio depois de descartar. O principal continuou com 43.
- `node tests/supabase-local/restore.mjs`: rollback e restauração independente
  no PostgreSQL 17.12. Verificados 18 saves, dois perfis, cinco eventos,
  geração legada e nova, sequência, permissões, funções e políticas.
- `npm run build:pages`: aprovado, com aviso de pacote acima de 500 kB.

## Antes de publicar

Conferir o esquema de destino, a rotina de backup e a retenção da auditoria.
As migrações de horário e operações requerem autorização específica. Os
testes locais não validam o ambiente de produção, Realtime ou proteção
contra adulteração de snapshots.
