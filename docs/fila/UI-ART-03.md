# [DEV] UI-ART-03 | Composição visual das magias B+C

**Estado** · A fazer, como proposta de integração futura sujeita a aprovação.

**Prioridade sugerida** · Etapa UI, após as prioridades imediatas de ADM e SAVE, na ordem já definida em [FILA.md](../../FILA.md).

**Dependências** · Decisões e materiais aprovados de ART-013 a ART-015. Consultar [FILA-ART.md no checkout principal](../../../../../../Incremental-Idle/FILA-ART.md). Em outra estrutura de pastas, localizar os mesmos IDs pelo nome do índice.

## Objetivo

Reutilizar partículas e traçados quando o catálogo ganhar elementos ou formas. A composição deve consumir os eventos e alvos já resolvidos por FIGHT ou pelo módulo da ação no mapa.

## Comportamento

Consultar as categorias das duas palavras, independentemente da posição. O elemento define a cor e o comportamento local das partículas. A forma define o traçado. Por exemplo, em `arcanum_fulgur`, Fulgur é o elemento mesmo vindo em segundo lugar.

Para dois elementos, usar C por padrão. Os dois efeitos coexistem no mesmo traçado. Aplicar B somente quando houver fusão aprovada para aquele par. O traçado dos pares sem forma e o tratamento de duas formas continuam pendentes de decisão na ART.

## Critérios de aceite

- [ ] ART-007 v2 aprovada visualmente · ART-013 a ART-015 pendentes · [Ícones procedurais](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-007-v2/icones.png). Planejar o reuso da silhueta da forma e dos motivos do elemento. Identidade estável ao inverter a seleção. Validar a leitura a 32 px e a consistência entre grimório, atalhos, arena e miniatura. Testar composições C, duas formas e pares sem receita sem exigir uma ilustração por magia. Aguardar validação dos demais pares e autorização de integração.
- [ ] Vincular versões de elementos, formas e exceções aprovadas. Demonstrar um novo elemento com duas formas e uma nova forma com dois elementos sem reescrever os pares anteriores.
- [ ] Testar C, uma exceção B quando aprovada e o retorno a C sem a exceção. Aguardar decisão específica antes de fechar casos sem traçado definido ou com duas formas.
- [ ] Conferir origem, alvo, contato e término na arena, na miniatura e no mapa conforme o contexto. Incluir velocidade acelerada e movimento reduzido.
- [ ] Comparar resultados com e sem animação em ambiente isolado. Preservar regras, dano, custos, duração, saves e progresso offline sem repetir efeitos ao retornar.

## Fora do escopo

Esta proposta não autoriza implementação, produção artística, mudança de regras, alteração de saves ou publicação.

## Entrega

**20/12/2026 · ART-007 v2 aprovada.** [Prancha](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-007-v2/icones.png) · [Atalhos](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-007-v2/magias.png). Reutilizar a silhueta e os motivos nos ícones após a criação. Em 32 px, reduzir partículas. O estudo contempla quatro elementos e três formas na grade principal. As animações, as fusões B e a implementação continuam pendentes.

Quando houver autorização, registrar versões ART, decisões, evidências de teste e pendências.
