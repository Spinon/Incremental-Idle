# [DEV] HERO | Atributos, custos e recursos

Etapa validada localmente. Sem migração SQL ou mudança na curva de XP.

## Regras

- [attributes.ts](../../src/modules/hero/attributes.ts) distribui pontos,
  aplica presets e calcula recuperações. Preço em ouro:
  `round(25 * nível + 40 * (pagas + 1) ^ 1,5)`. Créditos têm prioridade.
  Apenas uma recuperação paga bem-sucedida aumenta `hero.paidRefunds`.
  Redistribuir não zera o preço. Subir um ou mais níveis zera o contador.
  No nível 10: 290, 363, 458, 570. No nível 11 recomeça em 315.
- O campo é opcional na leitura do save v2. Sem histórico, começar em zero.
  Validar inteiro seguro não negativo e considerar o contador e créditos
  ao comparar revisões. Não inferir cobranças por pontos livres.
- [stats.ts](../../src/modules/hero/stats.ts) calcula os bônus em ordem:
  atributos e nível, seguidores (5%), equipamento, armas e efeitos ativos.
  `resolveHero` alimenta o jogo; `inspectHero` expõe também as etapas
  intermediárias para a ficha. O [adaptador](../../src/lib/heroDerived.ts)
  lê as stores no instante da ação ou acompanha as mudanças com React.
  A ficha mostra detalhes cumulativos ao passar o mouse. A apresentação
  definitiva para toque continua na etapa UI.
- Arena, miniplayer e lançamento usam a mesma mana e recarga: arredondar por
  raridade antes do desconto do cajado no primeiro slot. O redutor de recarga
  vale em todos. [FIGHT](FIGHT.md) passou a aplicar a eficiência de mana de
  Inteligência junto com o desconto do cajado, também no grimório e auto-uso.
  Os mercados usam o mesmo Carisma efetivo. A taxa exibida de Areia de Palavra
  usa os pontos investidos, como o motor, sem incluir bônus temporários.
- [resources.ts](../../src/modules/hero/resources.ts) concentra XP, avanço
  de nível e recursos. A distribuição respeita máximos com bônus. O XP sem
  multiplicador explícito usa os modificadores efetivos. As estimativas de
  duração do vigor descontam a regeneração. Mantida a pausa de [SAVE](SAVE.md).

## Validação

- `node scripts/inspect-hero.mjs 10 3`: herói sintético com armas iniciais,
  nível 10 e três recuperações pagas. Mostra 6.326 XP para o próximo nível,
  próxima recuperação de 570 de ouro, limites e taxas. Não lê saves reais.
- `node --test tests/hero.mjs tests/hero-resources.mjs tests/progression.mjs tests/cloud-save-scheduler.mjs tests/server-clock.mjs tests/save-journal.mjs tests/save-validation.mjs`:
  129 testes, incluindo 17 de HERO. GAME-02 compara resultado, ordem e preço.
- `node tests/sandbox.mjs`: Chromium com API simulada. Inclui ficha PT desktop
  e EN a 390 px, crédito, redistribuição, recarga, mudança de nível, limites
  com equipamento e conjuração com saldo exato pelo miniplayer (12 de mana
  no lugar de 13), com recarga compartilhada pela arena.
- `tests/supabase-local/test.ps1 -Suite browser`: conta sintética no Supabase
  local. O reembolso da cópia consome ouro e aumenta o contador apenas nela.
  Voltar preserva o principal e recriar restaura o estado original.
- `npm run build:pages` aprovado com aviso de tamanho do pacote App (PERF-02).

## Decisão de LOOT

`equippedWeaponTypes` retorna duas ocorrências para uma arma de duas
mãos. O cajado inicial soma quatro de dano mágico ao ocupar os dois espaços.
[LOOT](LOOT.md) preserva os bônus, efeitos e XP por mão. Comparar com duas
armas independentes na etapa de QA (BAL-01) antes de alterar o balanceamento.
