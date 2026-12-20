# [DEV] DEVTOOLS | Comandos locais

Estado: Validado localmente. Depende dos inspetores de CORE, HERO, WORLD,
SCENE e PARTY. [CONTENT](CONTENT.md) fornece os catálogos e os diagnósticos.

## Uso

Na raiz de desenvolvimento, Node 24 com as dependências instaladas:

```sh
npm run devtools
npm run devtools -- hero 10 3
npm run devtools -- progression 42
npm run devtools -- world 42 199 10
npm run devtools -- world 42 200 10
npm run devtools -- dungeon boss 42 12 15
npm run devtools -- party patrol 42 6 12
npm run content
npm test
```

- `hero`: nível e recuperações pagas. Recursos e custo da próxima recuperação.
- `progression`: seed de uma simulação sintética de quatro horas, comandos
  e eventos. Não é um benchmark do Worker de progresso offline.
- `world`: seed, peças inseridas e nível. Inspecionar elegibilidade no fog,
  deck, encaixes e amostra das entradas. Em 200, o resgate fica elegível,
  sem garantia de aparecer em uma área específica.
- `dungeon`: modo (all, boss, success ou failure), seed, nível da torre e
  nível do herói. As recompensas do exemplo de restauração são fictícias.
- `party`: modo (explore ou patrol), seed, vitórias e nível do herói.
- `content`: mesmo resultado de `npm run content`. Ver consultas por ID e par
  na [ficha CONTENT](CONTENT.md).
- `test`: mesmo resultado de `npm test`. Valida o catálogo antes de executar
  a lista explícita de testes unitários. Acrescentar novas suítes unitárias
  em [devtools.mjs](../../scripts/devtools.mjs). Não incluir testes que
  dependam de serviços externos, Vite, banco ou navegador nessa lista.

## Aceite e limites

[Comandos testados](../../tests/devtools.mjs) por processo, incluindo
repetição da mesma seed, limite de resgate, nomes e parâmetros inválidos.
Erro retorna código não zero. Os scripts individuais continuam disponíveis.
Somente opções locais conhecidas, sem shell, saves de jogadores, login,
permissões extras, deploy ou alteração na UI. Para combinar esses testes
com build, integração e navegador, use [QA-01](QA-01.md).
