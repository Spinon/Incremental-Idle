# [DEV] WHITE-01 e WORLD-02 | Torre Branca e andares

Estado: implementado em DEV, validado localmente, com placeholders de arte. O
Guardião e os alvos já têm [arte própria](../../src/assets/sprites/README.md).
Faz parte de [FUTURE-01](FUTURE-01.md#torre-branca). Libera o acesso ao
[Deserto](BIOME-01.md) no jogo normal.

Pedido de Lucas (27/12/2026): o Deserto só fica disponível após 200 peças
colocadas na Floresta, quando a Torre Branca começa a surgir. As demais
escolhas abaixo são da DEV e podem mudar.

## Regras

- **Surgimento.** Na Floresta, a cada 200 peças colocadas na jornada, o jogo
  revela uma Torre Branca. Vale para o encaixe manual e automático. Se o
  contador passar pelo marco dentro da masmorra, a torre aparece ao voltar.
- **Local.** A torre fica a cinco células da peça mais próxima, contando
  diagonais como na visão. O cálculo inclui peças já colocadas e ainda não
  exploradas. A busca parte das saídas livres, prefere a extensão mais curta
  e desempata pela peça mais recente. Preserva locais especiais conhecidos e
  caçadas. Se todas as saídas estiverem fechadas, a torre ainda aparece, mas
  a trilha não pode crescer. A exploração automática não prioriza a torre.
- **Névoa.** As torres brancas, azuis e vermelhas conhecidas ficam visíveis
  inclusive antes de ligar a trilha. A névoa ao redor permanece intacta.
- **Interrupção.** A partida pausa e mostra a torre no mapa com as coordenadas.
  Após 10 segundos sem interação ou um clique em **Continuar**, o jogo retoma
  a velocidade anterior. A câmera fica livre no local. O jogador precisa
  ligar a trilha e levar o herói até a torre.
- **Entrada:** abre a sala da torre. O guardião só luta se o jogador escolher
  **Enfrentar**. No automático e offline, o herói passa pela sala e segue.
- **Guardião:** chefe com três magias, três níveis acima do herói (ou da peça,
  se for maior), raridade rara. Perder é uma derrota comum. Fugir com magia
  mantém a passagem fechada. A recompensa é a do chefe da Torre Azul.
- **Golpe anunciado:** durante a luta, ver [FIGHT-02](FIGHT-02.md).
- **Passagem:** vencer abre todas as Torres Brancas até o fim da jornada, sem
  nova luta. O jogador escolhe subir ou sair; nunca sobe sozinho.
- **Volta:** o herói chega ao Deserto em uma Torre Branca ao lado da casa
  inicial. Ela leva de volta à torre de onde ele saiu.
- **Dificuldade:** o contador de peças do Deserto continua o da Floresta,
  porque ele também define a força dos inimigos.
- **Derrota, reinício e falta de encaixes:** apagam todos os andares e fecham
  a passagem.

## Interrupções

A [fila](../../src/modules/world/interruptions.ts) do mapa guarda o identificador
e um foco opcional. Para incluir um evento, registre o identificador e a
[apresentação](../../src/components/InterruptionDialog.tsx) em PT e EN.
Há suporte para história, aviso, animação e tutorial, com uma cena opcional.
Use `interrupt` no store ou `enqueueInterruption` dentro de uma alteração do
mapa. Eventos iguais pendentes compartilham uma entrada.

Cada aviso tem 10 segundos de exibição, independentemente da velocidade do
jogo. Como nos interiores, toque, clique, rolagem ou mudança de foco suspendem
a contagem. A pausa também vale para o fundo do aviso e para o uso do teclado.
O foco inicial do diálogo é automático e deixa a contagem correr. Após uma
interação, o jogo aguarda **Continuar** mesmo se a página for recarregada.
O próximo aviso recebe seus próprios 10 segundos.

O save mantém os avisos pendentes. Ao carregar uma jornada anterior à fila,
o jogo recupera as torres devidas no mapa aberto e preserva as existentes.
O cálculo offline continua normalmente. A câmera, a animação e a contagem
aguardam a aba ficar visível e o jogador aceitar o progresso. Descartar a
prévia descarta os avisos criados nela. Se o jogador sair durante um aviso,
ao voltar recebe 10 segundos completos. Se já interagiu, a pausa manual
continua valendo. Derrota, mapa travado ou reinício limpam a fila.

## Andares (WORLD-02)

- [Andares](../../src/modules/world/floors.ts): o andar aberto fica nos campos
  de sempre do mapa. Os outros ficam em `map.floors`, pelo bioma. Só o aberto
  é simulado. `FLOOR_KEYS` lista o que cada andar guarda: mapa, névoa, deck,
  posição, sorteios, ofertas, alvos de caçada e contador de peças.
- Save v2 com campos opcionais `floors` e `guardianDefeated`. Save antigo vira
  Floresta, sem outros andares. Andar incompleto ou com bioma trocado invalida
  o save.
- Missões guardam o bioma. Entrega, escolta, extermínio e caçada só avançam no
  andar de origem; coleta avança em qualquer um.

## Placeholders a substituir

| Peça | Hoje |
| --- | --- |
| Ícone no mapa | Torre Azul sem cor, em `tile-art.css` |
| Sala | Fundos da Torre Azul, em `WhiteTowerInterior.tsx` |

## Pendências

- Medir com jogadores reais quantos avistam a torre, conseguem ligar a trilha
  e vencem o Guardião. Verificar se percebem a saída automática de 6 segundos
  antes de **Enfrentar** e depois da vitória, quando precisam escolher **Subir**.

## Evidência

- [Andares e surgimento](../../tests/floors.mjs), em `npm test`.
- `node tests/sandbox.mjs testWhiteTower testGuardianEscape`: percurso completo,
  recarga no Deserto, missão de outro andar, derrota e fuga.
- `testSessionReplay`, perfil `whiteTower`: jogo ativo igual ao Worker offline.
- Simulação de 24 h com as mesmas referências.
- Chromium em 1280 px (PT) e 390 px (EN). Sem aparelho físico, Supabase real
  ou deploy.

### Verificação do evento

- Na 1.0.67, os 283 testes de `npm test` passaram. O build do Pages foi
  testado em Chromium com saves sintéticos nas interfaces Nova e Clássica.
  O Editor e a página de autorização ficaram idênticos aos de `5fc568b`.
- `testOfflineInterruption` em `tests/sandbox.mjs` usa o Worker do jogo e
  a API simulada. Ao voltar após 31 segundos fora, a prévia ficou aberta
  por mais 12 segundos sem exibir aviso ou mover a câmera. Descartar
  restaurou a peça 199. Aceitar exibiu o evento com 10 segundos. Uma nova
  ausência durante o aviso devolveu o tempo completo após a confirmação.
- `testTowerInterruption` e `testAutoTowerInterruption` em `tests/sandbox.mjs`.
  Chromium com dados sintéticos e API simulada, Clássica e Nova, PT e EN,
  celular e desktop. Com o herói em (0, 0) e a peça 200 em (200, 0), o foco
  foi (205, 0). A ponta da trilha ficou no enquadramento e cinco peças
  compatíveis ativaram a torre. O teste inclui névoa nas três cores, pausa,
  recarga, retomada, save antigo e Worker. Com o relógio controlado, o aviso
  sem interação permaneceu aberto até 9.999 ms e avançou aos 10.000 ms.
  Toque, clique no fundo, rolagem e Tab mantiveram o aviso aberto por mais
  de 10 segundos após a interação. A pausa persistiu na recarga e o próximo
  aviso recebeu o tempo completo.
- Simulação desde o nível 1 com sementes de mundo 3 e combate 10003. A peça
  200 em (10, 0) revelou a torre em (15, 0) aos 47 min 10 s. Com as opções
  reais do baralho, a ligação foi concluída na peça 212, aos 50 min 54 s.
  A distância é de cinco células, mas o baralho pode exigir outros encaixes.
- Na mesma simulação, o herói acumulou recursos em (9, 0) até completar 60 h.
  Com nível 14, cajado, três seguidores e quatro magias de dano, quebrou os
  três alvos e venceu o Guardião de nível 17 com 47 de 478 PV. A passagem
  levou ao Deserto. Uma tentativa de percorrer a trilha logo após o encaixe,
  com outro trajeto e nível 8, acabou em derrota antes da chegada. O tempo
  de preparo foi escolhido para o teste e não representa um requisito.
- A interface Nova também foi testada com os estados da simulação no
  instante da interrupção e na entrada da torre. Depois de **Enfrentar**,
  resolver a prova, **Subir** e **Sair**, o primeiro combate no Deserto foi
  contra um Djinn de Fogo.
- `npm test` passou com 280 testes. `npm run build:pages` concluiu. Os testes
  selecionados do sandbox usam a API simulada, sem acesso a dados reais.

### Histórico anterior ao evento na versão 1.0.63 (`c5ca9a1`)

Simulação local desde o nível 1 com o [motor da sessão](../../src/lib/session.ts).
Os testes de sala acima já começam com a torre montada. Nesta verificação, o
baralho gerou as peças e a [névoa](../../src/modules/world/fog.ts) gerou a torre.

- **Exploração automática.** Em 16 partidas de 10 horas simuladas cada
  (sementes de mundo 1 a 16, combate 10001 a 10016, limite +0, pontos em
  Força, Agilidade e Vitalidade, otimização de equipamentos e sem magias),
  13 chegaram a 200 peças em uma jornada, 8 revelaram uma torre e nenhuma
  encaixou uma peça nela. O automático sorteia encaixes válidos sem priorizar
  a torre. Ela pode aparecer na penumbra e sair do campo de visão.
- **Rota manual simulada.** Com as sementes 3 e 10003, a trilha para leste
  revelou a torre em (7, 1) com 200 peças, após cerca de 47 minutos. O herói
  ligou a trilha com 202 peças e acumulou recursos antes de entrar. Após
  cerca de 60 horas simuladas, tinha 20.390 vitórias, nenhuma derrota, nível
  14, Força 10, Agilidade 6, Vitalidade 3, Inteligência 27, cajado de nível
  10 e os três aliados iniciais como seguidores. Esse tempo foi escolhido
  para o teste e não determina o mínimo necessário.
- **Interface Nova em Chromium, PT, 1366 × 800.** Carregados os estados da
  simulação no avistamento e na entrada. O ícone mostrou “Torre Branca”.
  Após **Enfrentar**, o herói quebrou os três alvos da única prova e venceu
  o Guardião de nível 17 com 73 de 728 PV. **Subir** e **Sair** deram acesso
  ao Deserto e ao primeiro combate com um Djinn de Fogo.

Repetições independentes no motor de combate ativo, com 100 pares de sementes
por cenário (mundo 20001 a 20100, combate 30001 a 30100). O herói de nível 14
usou Chuva Fúnebre, Peste Mortal, Flecha da Morte e Explosão Solar no automático.

| Cenário | Vitórias |
| --- | ---: |
| Nível 8, sem magias, 201 peças, Guardião nível 11 | 0/100 |
| Nível 14, 202 peças, Guardião nível 17, magias desligadas | 0/100 |
| Mesmo herói e Guardião, quatro magias, deixando os três alvos | 4/100 |
| Mesmo herói e Guardião, quatro magias, quebrando os três alvos | 32/100 |

Os resultados descrevem esses personagens e estratégias. Não estimam a taxa
de vitória dos jogadores nem a frequência de chegada em produção.
