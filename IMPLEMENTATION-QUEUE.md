# Fila de melhorias

Esta fila transforma o diagnóstico de 17/08/2026 em entregas verificáveis. A ordem prioriza perda de progresso, inconsistências de jogabilidade e, depois, experiência e evolução do jogo.

## Estados

- `EM ANDAMENTO`: trabalho iniciado.
- `CONCLUÍDA`: implementação e verificações passaram.
- `PRÓXIMA`: entra assim que o item atual for concluído.
- `PLANEJADA`: escopo conhecido, aguardando as dependências anteriores.
- `FUTURO`: iniciativa maior, a ser refinada antes da implementação.

## Fila priorizada

| ID | Estado | Prioridade | Entrega | Critério de aceite |
| --- | --- | --- | --- | --- |
| SAVE-01 | CONCLUÍDA | Bloqueador | Substituir os debounces de save normal e crítico por uma única fila com prazo máximo, coalescência e uma gravação por vez. | Mudanças contínuas ainda geram save dentro do prazo; eventos críticos não são adiados por eventos posteriores; nunca há dois pushes simultâneos. |
| SAVE-02 | CONCLUÍDA | Bloqueador | Isolar o save local por conta e impedir que uma conta nova herde o progresso deixado por outra. | Trocar de conta não copia nem sobrescreve progresso entre usuários; cenários de primeira entrada têm testes. |
| SAVE-03 | PRÓXIMA | Alta | Tornar sessão/lock resilientes a rede instável, relógio incorreto e abas duplicadas. | Falha transitória não desloga; lock usa tempo confiável; duas abas duplicadas recebem identidades distintas. |
| SAVE-04 | PLANEJADA | Alta | Tornar persistência e restauração locais transacionais, com quota, corrupção e migração tratadas. | Falha parcial não deixa stores misturadas; save corrompido tem recuperação explícita; migrações são testadas. |
| GAME-01 | PLANEJADA | Bloqueador | Unificar a simulação online e offline em um motor determinístico. | Mesma build e mesma janela de tempo produzem resultados equivalentes dentro de uma tolerância definida; encontros especiais não travam. |
| GAME-02 | PLANEJADA | Alta | Corrigir recompensas antes da vitória, custo de refund dependente da ordem, destino pós-batalha, histórico invertido e consumo do skip. | Cada exploit/fluxo tem teste de regressão; derrota não concede ouro de vitória; ação rejeitada não consome carga. |
| PERF-01 | PLANEJADA | Alta | Reduzir gravações das stores com write-behind e separar estado efêmero de estado persistente. | O loop ativo não grava localStorage a cada 200 ms; progresso segue recuperável após interrupção. |
| PERF-02 | PLANEJADA | Média | Dividir o carregamento inicial e reduzir trabalho oculto de batalha, mapa e painéis. | Tela inicial não baixa o jogo inteiro antes da escolha; componentes invisíveis não mantêm loops; orçamento de bundle é medido. |
| UX-01 | PLANEJADA | Alta | Corrigir teclado, foco, leitor de tela, movimento reduzido, mobile e textos fora da tradução. | Fluxo principal é utilizável por teclado; animações respeitam preferência; layout funciona nos breakpoints-alvo. |
| BAL-01 | PLANEJADA | Média | Instrumentar progressão pós-nível 50, TTK, abandono, uso do offline e gargalos de recursos. | Curvas passam a ser ajustadas por métricas; metas e guardrails ficam documentados antes de rebalancear. |
| UX-02 | FUTURO | Média | Melhorar onboarding, explicação de sistemas, feedback de progresso e objetivos de médio prazo. | Novos jogadores entendem o próximo objetivo e os efeitos das decisões sem depender de tentativa e erro. |
| FUTURE-01 | FUTURO | Estratégica | Refinar expansão de conteúdo: biomas, chefes, prestígio, coleções e temporadas sem invalidar saves. | Roadmap contém dependências, compatibilidade de save e hipótese de valor para cada sistema. |

## Sequência de execução atual

1. `SAVE-03`: separar falha transitória de conflito real de sessão.
2. Gerar identidade distinta para abas duplicadas sem quebrar recarregamentos.
3. Remover a dependência do relógio do cliente na expiração do lock.

## Definição de concluído

Um item só muda para concluído quando o comportamento foi implementado, possui regressão automatizada proporcional ao risco, passa no build e tem seus efeitos colaterais revisados no diff.
