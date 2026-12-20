# [DEV] CONTENT | Catálogos e referências

Estado: Validado localmente. Depende de CORE, magia, WORLD, PARTY e SCENE.

## Uso

```sh
npm run content
npm run content -- words
npm run content -- words ignis
npm run content -- spells fortis_scutum
npm run content -- pair sagitta ignis
npm run content -- pair manus scutum
npm run content -- monsters wolf
npm run content -- classes guardian
npm run content -- rules npcRescue
```

Sem grupo, valida e resume. Com grupo, lista IDs na ordem declarada. Com
ID, mostra o registro em JSON. Palavras incluem custo em fragmentos,
magias cadastradas e monstros relacionados; magias incluem classes de NPC.
`pair` recebe dois IDs distintos e consulta a mesma função do jogo: `catalog`
indica magia cadastrada, `fallback` indica resultado gerado. Não aprende
nem consome recursos. O JSON não inclui funções de criação das regras.
Use `node scripts/devtools.mjs content ...` para JSON sem cabeçalho do npm.

## Como ampliar

1. Preserve IDs persistidos e a ordem dos registros existentes. Alterar a
   quantidade ou o peso de opções pode mudar o resultado de uma seed.
   Não renomeie pares salvos sem planejar a migração. Use
   [indexContent](../../src/core/content.ts) para novos índices por ID.
2. [Palavras](../../src/data/words.ts) usam nomes PT/EN, descrição,
   categoria e raridade. Elementos precisam de status. Em
   [magias](../../src/data/spells.ts), use duas palavras diferentes,
   ID na ordem declarada e raridade da mais rara. O par inverso já resolve
   a mesma magia. Valide custo, recarga e efeito. Confira os usos pelas
   [classes](../../src/formulas/npcs.ts) e o mínimo de três magias comuns
   de dano para a primeira faixa do chefe.
3. [Monstros](../../src/data/monsters.ts) precisam de nomes PT/EN, pesos,
   pontos e biomas registrados em [BIOMES](../../src/types/map.ts).
   Uma lista vazia reserva o monstro para encontros específicos.
4. Para um espaço externo, cadastre tipo, peso positivo, mínimo de peças
   opcional e criação em [fog](../../src/modules/world/fog.ts). Trate sua
   ativação em [encounters](../../src/modules/world/encounters.ts). O deck
   continua sem especiais. Eventos de dungeon ficam fora desse sorteio.
5. Rode `npm test` e `npm run build:pages`. Adicione regressões do módulo
   para as consequências da ativação e para compatibilidade de saves.

## Evidência e limites

- [Magia](../../tests/content-magic.mjs): 24 palavras, 126 magias explícitas,
  150 resultados padrão, nos dois sentidos, além de erros injetados.
- [Mundo](../../tests/content-world.mjs): 6 monstros, 5 classes, 8 regras de
  fog. Ativação sintética por regra e bioma no limiar de elegibilidade;
  diagnóstico de referências quebradas, pesos, regras e entradas sem efeito.
  Não cobre todos os sorteios, traduções da interface ou balanceamento.
- [Comandos](DEVTOOLS.md) executados em Node local. Não alteram
  progressão, contrato de save, banco ou permissões de jogadores.
