# [DEV] GAME-01 | Relógio e equivalência de sessão

Validado localmente nos cenários abaixo. Critério definido antes da comparação: mesma versão, estado
inicial, duração, comandos e sementes. Nenhuma divergência na ordem de
eventos de combate, movimento, inventário, sementes, XP, ouro e recompensas.
Tolerância absoluta de 0,000001 para recursos contínuos. Simulação em
fronteiras de 200 ms, excluindo o resto incompleto da ausência. O atraso
visual do navegador não altera o tempo simulado. Datas de apresentação e
IDs puramente visuais não fazem parte da comparação.

O pulo manual é um comando: comparar o desfecho do encontro com o mesmo
estado de recursos, descontando a carga e sem atribuir ao pulo o tempo
de animação. Não presumir que pular uma luta é o mesmo que não enviar
o comando por uma sessão inteira. Manter a prévia na pausa, retornando
à velocidade zero.

## Implementação e reprodução

- [Sessão](../../src/lib/session.ts) compartilhada pela aba e pelo Worker.
  [Relógio](../../src/modules/fight/timeline.ts) com espera, contato,
  recuperação e desfecho. O save preserva a etapa e seu tempo restante,
  a espera dos consumíveis e a contagem do interior.
- A aba executa passos de 200 ms. O Worker mantém essa resolução e agrupa o
  trabalho até o próximo limite de stamina, geração do deck, abertura de baú,
  fim de combate ou saída automática. Com consumíveis automáticos ou entregas
  pendentes, mantém passos de 200 ms. Magias automáticas, recargas e buffs ou
  debuffs de magia exigem passar por cada etapa do ataque antes de agrupar mais.
- Sem intervenção de magia, o Worker aplica as mesmas etapas de ataque, dano,
  efeitos e RNG num estado de combate local ao lote. Não há pulo de luta.
  O relógio devolve o instante de cada etapa e da resolução. Só a sessão
  converte esses instantes para o passo do mundo correspondente. Uma vitória
  antecipada deixa o restante da ausência para o próximo encontro. Cada lote
  de combate tem limite de 60 s simulados.
- As ofertas dependem da origem do mapa e da posição. Abrir um baú usa
  um cursor próprio, sem consumir sorteios de combate.
- `node tests/sandbox.mjs testSessionReplay`: em cada perfil, enviar o mesmo
  estado ao Worker real e executar 450 passos na aba (90 s). Comparar eventos
  de golpe, resolução e chegada, além do estado final das sete stores.
  Perfis: rota por mercados e torres, automação com consumível e velocidade
  aumentada, derrota, exploração automática, chefe da dungeon e pulo manual.
  Na Torre Vermelha, corrigida a normalização que movia membros inativos
  apenas na retomada. As seis comparações passaram.
- `testFightReplay` compara cada encontro normal, de resgate, chefe e tesouro
  animado, pulado e resolvido sem espera. `testFightRescue` verifica a oferta
  única, o caminho liberado e a recarga pausada com a mesma etapa e cursor.

## QA

- `node tests/sandbox.mjs testResourceBoundaries testLongReplay`:
  [replay no navegador](../../tests/session-browser.mjs) com Worker real.
  Comparar a aba tanto com um Worker contínuo quanto com dois Workers em
  sequência, enviando o resultado do primeiro ao segundo e somando o tempo
  já decorrido aos eventos. Não há gravação ou hidratação do save nessa troca.
- Regressão reproduzida: 11,3 de mana + 17 passos de 0,1 ficavam abaixo de
  13 na aba. Só o Worker lançava Flecha de Fogo, alterando dano e RNG.
  [Recursos](../../src/modules/hero/resources.ts) agora corrigem resíduos
  menores que 1e-9 junto a inteiros; um déficit de 0,00001 continua válido.
  A [sessão](../../src/lib/session.ts) limita o agrupamento antes do possível
  esgotamento de stamina. Em 3,6 s, com corte em 1 s, o caso de mana
  conjurou uma vez; o caso de stamina saiu de 26 a 3x para zero em 1 s
  e terminou em 10,4 a 1x nos três caminhos.
- Em 10 min por jornada (corte em 123,4 s), sementes 17, 431 e 20260617,
  exploração completa, conjuração em combate prolongado e dungeon automática:
  9.466 eventos na aba nas nove jornadas. Ambas as comparações passaram
  em todas elas, inclusive estado e cursores. 84 gastos de mana em cada
  execução de conjuração. Os perfis de exploração completa e dungeon exigem
  menos da metade dos passos de mundo de uma execução sem agrupamento.
- Dois controles adicionais de dungeon fecham as quatro saídas da entrada.
  Em 1.600 ms com corte aos 600 ms, a peça prevista para 1.100 ms completa
  o deck e abre `redTowerBlocked` aos 1.200 ms. No controle manual ainda
  resta uma vaga e a jornada continua. Mapa e eventos idênticos nos três
  caminhos. O aviso de 2,5 s permanece na interface, conforme [SCENE](SCENE.md).

As medições de até 24 h de
[OFFLINE-01](OFFLINE-01.md) são de desempenho, não uma comparação evento
a evento de 24 h. O teste de sessão exercita a lógica da aba, sem depender
do tempo de renderização de cada quadro.
