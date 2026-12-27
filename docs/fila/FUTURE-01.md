# [DEV] FUTURE-01 | Conquistas, torres e andares

Planejamento da [fila DEV](../../FILA.md). Ciclos, estatísticas, motor,
catálogo e menu de conquistas em DEV. Andares e novas torres pendentes. As decisões
abaixo substituem as sugestões anteriores em caso de conflito.

## Decisões de jogo

| Evento | Mapas e acesso | Personagem e prestígio |
| --- | --- | --- |
| Viajar pela Torre Branca | Subir cria o próximo andar uma única vez. Manter o anterior e voltar a ele pela Torre Branca. Não há viagem livre por menu. | Mesmo herói e progresso. |
| Morrer em qualquer andar | Reiniciar **todos** os mapas e voltar à Floresta. Para acessar o Deserto, é preciso derrotar novamente o guardião da Torre Branca. | Derrota normal, não é Remort. Não pagar moeda nem zerar o personagem. |
| Confirmar o Remort | Apagar todos os mapas e desbloqueios de andares. Voltar à Floresta e reconquistar o Deserto. | Reiniciar nível, atributos, grupo, inventário, armas, forja, recursos, missões e magia. Preservar o legado do slot. |

### Torre Branca

- Começa a surgir no mapa após **200 peças colocadas na Floresta** (Lucas,
  27/12/2026). O limiar dos próximos biomas fica em aberto. O primeiro par
  é Floresta e Deserto. Vencer o guardião oferece a escolha de subir; não força a troca.
- É preciso visitar fisicamente uma Torre Branca para mudar de andar,
  inclusive no retorno. Prever um ponto de retorno no Deserto.
- Proposta de chefe: esferas interrompem um ataque fatal anunciado.
  Prototipar tempo de reação independente da velocidade, toque, teclado,
  pausa por perda de foco e retomada. Não iniciar a prova interativa offline.

### Torre Negra

- Gauntlet de lutas difíceis e encadeadas. **Recuperação de HP e mana livre**:
  manter regeneração, curas, habilidades e consumíveis pelas regras normais,
  sem bloqueio ou cota especial. Levar o estado entre lutas, sem conceder
  recarga completa gratuita só por trocar de adversário.
- Vencer oferece Remort voluntário. Nunca confirmar por temporizador ou
  offline. Mostrar perdas, ganhos e opção de continuar antes do reset.
- A recompensa depende das casas exploradas desde o último Remort, não
  apenas das peças colocadas. Separar saldo gastável do total histórico
  recebido no mesmo slot. O bônus de XP usa o histórico e não cai ao gastar.
- Possíveis compras: invocar membro do grupo, melhorar drops ou começar
  com níveis extras. Local da loja, valores e nome da moeda em aberto.

### Conquistas

- A maioria das conquistas concede recompensas estéticas, como títulos,
  molduras e aparências. Reservar benefícios permanentes de jogo relevantes
  para poucos marcos especiais. Não exigir que o jogador equipe um cosmético
  para manter o benefício.
- Exemplo proposto: **Outra vez?**, pelo 10º Remort confirmado no mesmo
  slot, libera um multiplicador permanente de Ecos (Echoes). Vencer o
  Gauntlet e optar por continuar não conta como Remort.
- Proposta para simulação: aplicar o multiplicador aos novos ganhos a partir
  do 11º Remort. Não multiplicar o saldo nem o histórico anterior. Creditar
  o valor final uma vez no saldo e no total histórico. O efeito no XP vem
  apenas do aumento desse total, sem outro multiplicador direto de XP.
- Preservar conquistas desbloqueadas e prêmios por slot após morte e Remort.
  Uma conquista por derrotar o guardião não mantém a passagem aberta após
  uma morte. Pontos de conquista não são Ecos.
- Usar pontos na Loja de Conquistas para desbloquear skins. Separar saldo
  gastável e total histórico. Gastar não revoga conquistas ou seus bônus.

## Proposta técnica e ordem

1. **[BAL-02](#bal-02--xp-acumulado) concluído:** curvas comparadas com
   bônus e prestígio simulado; sem alteração do balanceamento.
2. **[CYCLE-01 e STATS-01](#ciclos-e-estatísticas) implementados em DEV.**
   Jornada, existência e histórico do slot. Sem menu nesta etapa.
3. **[ACH-01 e ACH-02](#motor-de-conquistas) implementados em DEV.**
   Motor por eventos, metas, patamares, segredos e recompensas.
   Ativar marcos de Remort só quando o sistema existir.
4. **[ACH-03](#menu-de-conquistas) implementado em DEV.** Oitava aba,
   estatísticas, filtros, títulos, loja de skins e notificações em PT/EN.
5. **WORLD-02:** separar os andares da mesma jornada.
   Guardar grid, fog, deck, posição, sorteios e ofertas por andar; identificar
   missões pelo andar. Simular só o ativo. Manter o sorteio especial no
   fog, nunca no encaixe. Não usar o contador local de peças como histórico.
6. **FIGHT-02, WHITE-01 e [BIOME-01](BIOME-01.md):** base do Deserto
   implementada em DEV com placeholders; falta o acesso pela torre. Primeiro percurso jogável Floresta →
   guardião → Deserto → retorno. Verificar que viajar não apaga o outro
   mapa e que morrer invalida todos, inclusive missões e posições antigas.
   Testar morte na Floresta e no Deserto após a primeira conquista. Mesmo
   ao recarregar o save, a passagem deve exigir uma nova vitória.
7. **BLACK-01, REMORT-01 e LEGACY-01:** Gauntlet, confirmação e compras.
   Testar builds de sustentação, derrota, recarga, clique duplo, troca de
   slot, ausência e gasto sem perda do bônus histórico.
8. Coleções e temporadas ficam para avaliação posterior. Integrações de
   arte dependem de aprovação específica.

**Migração e reversão propostas:** importar o mapa legado como Floresta,
preservando inclusive dungeon em curso. Não inventar histórico indisponível.
Validar a cópia convertida antes de substituir o save; recuperar o backup
se a conversão falhar. Gravar reset e crédito de Remort juntos, uma única
vez. Não usar a exclusão total de dados como mecanismo de prestígio.

## Menu de conquistas

- `achievements` abre sob demanda nas duas barras. Filtros por categoria
  e situação, progresso por meta, segredos sem gatilho ou prêmio visível.
  Estatísticas: 21 contadores por jornada, existência e histórico do slot.
  No celular, o miniplayer começa recolhido nesta aba e pode ser expandido.
- Título opcional na ficha. Loja com prévia das variações de cor do sprite
  existente: Brasa (30), Jade (60), Geada (90) e Ametista (120). O catálogo
  em `src/data/skins.ts` reúne preço, nomes e cor. Sem bônus de jogo ou
  novas animações. Arte nova continua sujeita à aprovação da ART.
- Comprar exige confirmação, debita apenas o saldo e não equipa. A posse,
  o título e a aparência ficam em `cycle.cosmetics`, por slot, preservados
  em reinícios. Saves anteriores usam a aparência original. Não alterar
  preços retroativamente sem revisar a validação do gasto histórico.
- Notificação agrupada por atualização, com atalho. No offline só após
  aceite, sem repetir ao recarregar. Descartar não avisa nem concede pontos.
- QA local: `npm test` (257), `node tests/sandbox.mjs` com API simulada,
  `npm run build:pages`, `node tests/ui-performance.mjs`. Após ajustes
  finais, repetidos os testes de conquista, conflito, upgrade e vitória
  offline. PT/EN em 1366, 390 e 320 px; arena, ficha, mapa e miniplayer.
  Batalha: 896.447 de 900.000 bytes JS, com controles de sandbox sob demanda.
  Sem deploy ou operação em contas reais.

## Motor de conquistas

O [motor](../../src/modules/progression/achievements.ts) avalia apenas
as regras ligadas ao contador alterado por `recordProgress`. Objetivos
compostos aceitam qualquer ordem, mas exigem todas as metas no período
escolhido. Cada patamar tem ID próprio. Alcançar vários de uma vez libera
todos; repetir o feito ou carregar a sessão não paga de novo.

O [catálogo PT/EN](../../src/data/achievements.ts) contém **18 conquistas,
11 títulos, 3 segredos e 480 pontos**. A distribuição inicial é:

| Categoria | Metas |
| --- | --- |
| Combate | 1 e 1.000 vitórias históricas; 50 na mesma jornada; 3 derrotas e 100 vitórias históricas (secreta). |
| Exploração | 10 peças colocadas; 50 casas exploradas em uma jornada; 500 em uma existência. |
| Grupo | 1 e 25 missões; 25 vitórias do herói e 25 dos exploradores em uma jornada. |
| Magia | 1 magia; 10 em uma existência; primeira fuga por teleporte (secreta). |
| Tesouro | 10 baús; 100 baús e 100.000 de ouro ganho. |
| Torre | 10 casas de dungeon; 1 Torre Vermelha conquistada; 3 em uma jornada (secreta). |

- `achievementProgress(cycle, lang)` fornece dados localizados e progresso
  limitado à meta. Um segredo bloqueado retorna somente `hidden: true`.
  Um título pertence ao ID desbloqueado mesmo se os contadores reiniciarem.
- `points` é o saldo gastável; `lifetimePoints` é a soma histórica. A futura
  loja deve usar `spendAchievementPoints` na mesma transação em que concede
  a skin, verificando primeiro se o slot já a possui. Sem compras, menu,
  notificações ou bônus de jogabilidade nesta etapa. **Outra vez?** segue
  reservada para REMORT-01, sem multiplicador ativo nem valor decidido.
- O [save](SAVE.md) rejeita IDs repetidos, desconhecidos ou incompatíveis
  com os totais, créditos inconsistentes e versões incompatíveis. A prévia
  contém o resultado completo; descartar não grava conquistas. Na atualização,
  só os contadores existentes comprovam metas. Não reconstruir jornadas
  encerradas a partir do histórico agregado, nem inferir vitórias pelo nível.
- [Testes de domínio](../../tests/achievements.mjs), inspeção por
  `npm run content -- achievements first-victory`, `npm test`,
  `npm run build:pages` e cenários em `node tests/sandbox.mjs` com API
  simulada. Sem Supabase real, deploy ou alteração de balanceamento.

## Ciclos e estatísticas

O [módulo de ciclos](../../src/modules/progression/cycle.ts) mantém três
conjuntos de totais em `map.cycle`, versão interna 1. São dados do slot,
fora do snapshot de dungeon e do futuro estado de cada andar. O campo
`map.tilesPlaced` continua controlando as regras atuais do mapa.

| Escopo | Limite |
| --- | --- |
| `journey` | Zera ao criar outro mapa por morte, reinício manual ou falta de encaixes no mapa externo. A derrota é registrada na chegada à casa, não no fim do temporizador. |
| `existence` | Acumula jornadas até o futuro Remort confirmado. |
| `lifetime` | Histórico do slot, inclusive após o futuro Remort. Não compartilha progresso com outros slots. |

O encerramento de existência é uma operação de domínio testada, sem
chamada no jogo por enquanto. O futuro REMORT-01 deve executá-la uma
única vez junto ao reset e ao crédito de Ecos, em vez de encerrar a jornada
separadamente. Não há concessão de prestígio nem mudança no balanceamento.

- Eventos confirmados: peças inseridas, casas exploradas, vitórias do herói,
  chefes com variante `boss`, derrotas, fugas, vitórias e derrotas dos
  exploradores, missões concluídas, baús abertos, magias criadas, XP e ouro
  creditados, níveis ganhos, Torre Vermelha conquistada ou bloqueada,
  jornadas encerradas e reinícios manuais ou por falta de encaixes.
- Exploração acompanha a primeira mudança para explorado. Fuga, nova
  tentativa e recarga não concedem outra descoberta. Torre Azul conta na
  ativação após vitória; Vermelha ao concluir a dungeon, com ou sem sucesso.
  Peças e descobertas de dungeon são subtotais do total geral. A entrada
  pré-gerada conta como descoberta, não como peça colocada. A patrulha do
  grupo só percorre casas já exploradas. Nada disso define a taxa de Ecos.
- Saves sem ciclo iniciam a medição em zero, sem reconstruir totais.
  O [contrato de save](SAVE.md) rejeita dados incompletos ou incoerentes.
  A simulação offline produz o estado final; aceitar substitui o estado
  uma vez, descartar não grava a prévia. Sem recontagem por notificações.
- Validação local: 246 testes em `npm test`, `npm run build:pages`,
  `node tests/sandbox.mjs` com API simulada e verificação adicional
  `node tests/sandbox.mjs testCycleConflict` para divergência exclusiva
  de histórico. Inclui reinício durante a ausência, retomada na casa,
  paridade ativo/Worker em janelas contínuas e divididas, recarga, fuga,
  vitória repetida, grupo, torre, aceite duplo e descarte. Sem banco real.

## BAL-02 | XP acumulado

**Estudo concluído em DEV.** Sem mudança no jogo. Reproduzir com
`node tests/balance.mjs --xp` no mesmo ambiente do [BAL-01](BAL-01.md).
A curva atual mantém o crescimento de 5% até 60 e usa 3% depois disso,
sobre a mesma base. A anterior mantinha 5%. Somente o preço dos níveis
muda na comparação, não as regras de combate nem a penalidade por diferença
de nível. Cada simulação começa com zero XP e custo da respectiva curva;
saves reais mantêm o custo salvo até a próxima subida.

### Resultados de uma hora

Médias das sementes 1701, 1702 e 1703. XP bruto antes do bônus e XP
creditado após arredondamento por concessão. Percentuais sobre o **custo
inicial**, não níveis por hora. O crédito médio foi igual nas duas curvas
para cada perfil nesta janela.

| Nível | Perfil | Vitórias | XP bruto | XP creditado | Anterior | Atual |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 60 | Controle | 196,7 | 103.194 | 103.194 | 15,37% | 15,37% |
| 60 | Combinado | 189,3 | 99.397 | 305.098 | 45,44% | 45,44% |
| 60 | Combinado ×1,5 | 189,3 | 99.397 | 457.633 | 68,16% | 68,16% |
| 60 | Extremo | 190,0 | 99.774 | 616.330 | 91,80% | 91,80% |
| 60 | Extremo ×1,5 | 189,3 | 99.446 | 921.643 | 137,28% | 137,28% |
| 85 | Controle | 163,7 | 120.969 | 120.969 | 2,32% | 3,75% |
| 85 | Combinado | 152,3 | 112.658 | 398.207 | 7,63% | 12,33% |
| 85 | Combinado ×1,5 | 152,3 | 112.658 | 597.333 | 11,44% | 18,50% |
| 85 | Extremo | 156,0 | 115.331 | 894.152 | 17,12% | 27,70% |
| 85 | Extremo ×1,5 | 156,0 | 115.331 | 1.341.180 | 25,69% | 41,54% |
| 100 | Controle | 168,0 | 144.738 | 144.738 | 0,90% | 1,95% |
| 100 | Combinado | 159,0 | 137.009 | 523.765 | 3,27% | 7,06% |
| 100 | Combinado ×1,5 | 159,0 | 137.009 | 785.626 | 4,91% | 10,59% |
| 100 | Extremo | 157,7 | 135.846 | 1.182.770 | 7,39% | 15,94% |
| 100 | Extremo ×1,5 | 157,7 | 135.846 | 1.774.189 | 11,08% | 23,92% |

Só o extremo ×1,5 no nível 60 subiu na primeira hora, após 43,3 a 44,8
minutos em ambas as curvas. O custo no nível 60 é idêntico (671.376);
a diferença começa no 61. Não extrapolar a primeira hora: mudam o nível,
a distância do inimigo, as armas, o estoque e os prêmios de descoberta.

### Protocolo

- Casa fixa, goblin normal do nível inicial, primeira exploração e
  revisitas, velocidade 4, machado T1 nível 9 e defesa do controle BAL-01.
  Sem mortes. Não mede rotas, missões, exploradores, tomos nem chefes.
- Combinado: transferir de Força para Carisma um quarto do nível arredondado
  para baixo, mantendo o orçamento. Três seguidores iniciais, um acessório
  raro de XP, Bênção das Alturas e Claridade Eterna automáticas e quatro
  tônicos épicos de XP nos atalhos automáticos, sem reposição. Extremo:
  substituir o acessório por três épicos de XP. Itens gerados com sorteios
  dirigidos, sem presumir a frequência desses perfis entre jogadores.
- ×1,5 é uma hipótese de prestígio multiplicativo após os bônus normais
  e antes do arredondamento, não uma taxa de Ecos aprovada. O teste usa
  a ação de XP do jogo e troca o próximo custo após cada subida somente
  no Worker isolado. Falha se uma concessão cruzar mais de um nível.
- 90 pares (3 níveis × 2 curvas × 5 perfis × 3 sementes). Motor ativo
  em passos de 200 ms contra o Worker offline de 1 h, sem interface nem
  persistência. Todos coincidiram em XP, nível, instante de subida, lutas,
  mortes, velocidade, sorteio de combate, buffs, recargas e tônicos
  restantes. Créditos conferidos pela soma dos custos cruzados e XP final.
  Também passaram o controle `node tests/balance.mjs`, 240 testes de
  `npm test` e `npm run build:pages`.

### Parecer e limites

- Manter a curva por ora. No 85 o combinado venceu menos lutas que o
  controle e ainda ganhou 3,29 vezes o XP. A curva acelerou ambos na mesma
  proporção; os maiores saltos vêm do acúmulo de bônus. Não há meta de
  duração definida para os níveis altos.
- Os quatro tônicos foram consumidos por execução, mas nos níveis 85 e
  100 não afetaram nenhum crédito. No 60, no combinado sem prestígio,
  apenas um crédito nas três sementes recebeu o bônus. Testar duração
  até a próxima vitória elegível antes de alterar a potência do tônico.
- Antes de fixar a conversão de Ecos, comparar um bônus aditivo com o
  multiplicativo e incluir missões e caçadas em rotas reais de exploração.
  Uma caçada difícil de mesmo nível parte de 75% do custo, com variação
  de ±15%, antes dos bônus. No 85, com o combinado e ambas as magias,
  75% × 3,536 equivale a 265,2% do custo inicial sem prestígio. É uma
  projeção para uma entrega, não uma frequência medida por hora.

## Pendências de design

- Calibrar o multiplicador de Ecos e decidir se já beneficia o 10º Remort.
  Medir o impacto acumulado sobre XP ao longo de várias existências.
- Definir o efeito futuro dos reinícios manuais e por falta de encaixes
  nos desbloqueios de andares e na elegibilidade para Ecos.
- Definir a garantia de aparecimento da Torre Branca depois das 200 peças
  e o limiar dos biomas seguintes. Definir se o contador atravessa derrotas
  (proposta: não, conta só a jornada atual) e se a passagem exige novo
  confronto em visitas posteriores sem morte entre elas.
- Definir quais explorações contam para prestígio (grupo, dungeons e mapas
  regenerados). Evitar crédito duplicado por fuga, revisita ou recarga.
  Calibrar conversão e bônus de XP incluindo missões e caçadas após BAL-02.
