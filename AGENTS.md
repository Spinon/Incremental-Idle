# Incremental Idle

## Modelo e execução

Siga a classificação e os esforços do AGENTS.md global. Prefira GPT-6.2 Sol
(`gpt-6.2-sol`) para tarefas delimitadas e GPT-6.3 Astra (`gpt-6.3-astra`)
em esforço alto para mudanças transversais, revisão de módulos, concorrência,
autorização, migração ou risco de perda de progresso. Confirme disponibilidade
e informe o modelo usado, distinguindo chat e agentes. As instruções globais
de seleção prevalecem sobre as versões indicadas aqui se forem atualizadas.

Identifique cada agente pela fila, item e função concreta, por exemplo
`[DEV] ADM-04 · Interface de importação (Chandrasekhar)`. Use esse contexto
no início da tarefa delegada e nas atualizações de início e conclusão.
Quando o nome for automático, mantenha-o entre parênteses para relacionar
a tarefa ao agente exibido na interface.

## Filas e escopo

- Confira `git status -sb` e `git worktree list` antes de editar. Preserve
  mudanças de outros chats. Não copie arquivos inteiros entre worktrees.
- [DEV] Desenvolvimento e integração: consulte `FILA.md` e `docs/fila/` no
  worktree de desenvolvimento (atualmente `codex/ii-modular`). Registre
  evidências e pendências no item existente, sem duplicar IDs ou filas.
- [ART] Arte e planejamento visual: consulte `FILA-ART.md` e `docs/fila-art/`
  no checkout de arte. Propostas e prévias não autorizam integração no jogo.
  Passe o trabalho visual aprovado para [DEV] com referência à proposta.
- Se uma fila não estiver no checkout atual, localize o worktree correspondente
  antes de trabalhar. Não crie outra fila para suprir sua ausência.

## Desenvolvimento e verificação

- Preserve a compatibilidade dos saves e o balanceamento salvo decisão explícita.
  Na reescrita, separe regras de jogo da interface. Combate animado, instantâneo
  e progresso offline devem compartilhar o motor e testes reproduzíveis.
- Isole dados por conta e slot. Use apenas dados sintéticos e serviços de teste
  isolados. Não envie prévias offline nem adote saves sem dono automaticamente.
  Nunca coloque chaves privilegiadas no cliente ou nos testes do navegador.
- Para mudanças de código, rode testes proporcionais ao risco e
  `npm run build:pages`. Para saves e sandbox, use `node tests/sandbox.mjs`
  e siga `supabase/README.md` para o banco local. Diferencie API simulada,
  PostgreSQL em memória e homologação com serviços reais de teste.
- Para mudanças visuais aprovadas, valide PT/EN, desktop e celular no navegador.
  Confira a arena e o miniplayer quando compartilharem comportamento.
- Sem autorização explícita, não faça deploy, migração em produção, promoção
  de contas ou operações em dados reais. Informe o que não pôde ser validado.
