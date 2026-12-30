# Direção visual e criação de sprites

Guia de trabalho de [ART] para o Incremental Idle. A referência do jogo é a [versão 1.0.63](https://github.com/Spinon/Incremental-Idle/tree/c5ca9a130bbcf9563071d6441c5112dfc4f47314). Antes de começar outra versão, confira a ficha, a arte que o cliente carrega e a revisão indicada por Lucas. Trabalhe **uma família por vez** e preserve o pacote anterior.

- [Catálogo e estado das entregas](#catálogo-e-estado-das-entregas)
- [Desenho e movimento](#desenho-e-movimento)
- [Da fonte ao Editor 2D](#da-fonte-ao-editor-2d)
- [Tempos e contato](#tempos-e-contato)
- [Raridades e variantes](#raridades-e-variantes)
- [Conferência e entrega](#conferência-e-entrega)

## Catálogo e estado das entregas

**Entregue** significa que há arquivos e prévia para avaliar. **Aprovado** registra a decisão sobre aquela versão ou peça. **Em revisão** indica um ajuste pedido. **Integrado** exige que o cliente use a arte. **Publicado** exige confirmação na versão distribuída. Registre esses estados separadamente e identifique o que foi avaliado.

O **Vigia do Outono** e as esferas foram aprovados, [integrados na interface Nova](https://github.com/Spinon/Incremental-Idle/commit/ee4a53a04df5b5d77bffa4a2340ac76a3a1188a2) e publicados com a [1.0.62](https://github.com/Spinon/Incremental-Idle/commit/a2aaf848d0d052a990359033a5d45daebfba7efb). As [seis folhas](../../src/assets/sprites/vigia/) são específicas da Nova. A Clássica conserva as anteriores. Veja [FIGHT-02](../fila/FIGHT-02.md) e [UI-NOVA-DEV](../fila/UI-NOVA-DEV.md) para o histórico da integração.

As onze bases do [bestiário ilustrado v2](https://drive.google.com/file/d/1QerJUsGNgMoY7IpaMxQTYn9CpGjiSgt9/view) foram entregues como estudos. **Essas bases e seus acessórios ainda estão fora do cliente de referência.** Os links abaixo abrem as pastas no Drive para quem tem acesso. A versão da base e a dos acessórios evoluem separadamente.

| Família e ficha | Base | Acessórios e avaliação | Pivô (x, y) | Lado na prévia a 1× |
| --- | --- | --- | ---: | ---: |
| Bruma · `wolf` | [v2](https://drive.google.com/drive/folders/1YCxYAnrZhZ1fvziPhzsSWl57xkaMEOcI) | [v1](https://drive.google.com/drive/folders/1O0B3_oTqzCF-CZ_YlqG-NsOj9-sVl1mv) · Piloto aprovado. Cristas e corrente | 64, 110 | 103 px × 1,14 |
| Rubra · `giant_spider` | [v1](https://drive.google.com/drive/folders/1UL8epxrzZ65nk81R326TEvm5nZnAYXJ4) | [v1](https://drive.google.com/drive/folders/1kAqLt934MVbYrPVRVGJAViG2nr35yHJy) · Seda, grinalda e esporões entregues | 64, 120 | 103 px × 1,04 |
| Seiva · `slime` | [v1](https://drive.google.com/drive/folders/1pDCrPqDCuODALyly0r-mL4aLhejJHTDS) | [v2](https://drive.google.com/drive/folders/1cncMxOi92Juil6Sae47v56ChvfDhrcNK) · Gel entregue. Frutinha interna em revisão | 64, 103 | 103 px × 1,18 |
| Trinca · `goblin` | [v3](https://drive.google.com/drive/folders/1PE5irUtOYBD9NZjsZP1u_Hu6VBNGLIDr) | [v2](https://drive.google.com/drive/folders/1rDs8_XsvKRI7GpKO1x8wtOf5PQu_65Oy) · Capa de guerra entregue para avaliação | 64, 114 | 103 px × 1,18 |
| Gume · `bandit` | [v2](https://drive.google.com/drive/folders/19UcoJbdNOiAQWbbhYJQ7YlQlrPr9u926) aprovada | [v1](https://drive.google.com/drive/folders/1JdBURGitRuwP7-Ro7Bmph5W5JLHGSctY) · Chave dourada aprovada. Adagas em revisão | 64, 113 | 103 px × 1,16 |
| Brasa · `demon` (especial) | [v2](https://drive.google.com/drive/folders/17S2XqdH1ih2GUyjdDgCUIBjOzbeUMdMg) aprovada | [v1](https://drive.google.com/drive/folders/11Ge5Znkvs4iNNv_--RwU7OMax2_Uu6tj) · Coroas, aros e viseira entregues para avaliação | 64, 118 | 103 px × 1,18 |
| Âmbar · `scorpion` | [v1](https://drive.google.com/drive/folders/12YCNUyM1YiK7SUmc74bnczJZSplay4du) | Acessórios pendentes | 64, 115 | 78 px |
| Seda · `sand_serpent` | [v1](https://drive.google.com/drive/folders/1Wl1onHRhBdpnkuOrSi0estTqKr4XoAVf) | Acessórios pendentes | 64, 115 | 80 px |
| Linho · `mummy` | [v1](https://drive.google.com/drive/folders/1V30RyZMuWb4pWMQ57eEQgPD-qlOahGG4) | Acessórios pendentes | 64, 115 | 83 px |
| Siroco · `vulture` | [v1](https://drive.google.com/drive/folders/1vbCMl9y5qmyxfTiqnLQeeJiDNzr1m1TD) | Acessórios pendentes | 64, 65 | 83 px |
| Zafir · `fire_djinn` | [v1](https://drive.google.com/drive/folders/12S6d7S2cQ583f3KslrRSp7Tj-QDlerek) | Acessórios pendentes | 64, 119 | 78 px |

As cinco últimas linhas são as famílias do Deserto. As bases v1 estão entregues. A criação de acessórios para essas famílias permanece pendente.

O pivô está em pixels da célula de 128 × 128, a partir do canto superior esquerdo. O lado exibido inclui a margem transparente. Na Floresta, os fatores partem da caixa de 103 px. No Deserto, os estudos mediram a silhueta dos emojis de referência no Chromium e ajustaram a célula para conservar o tamanho visível. O resultado do emoji depende da plataforma. Siroco usa uma âncora de voo a 53 px acima da base da caixa. Não alinhe o centro da ave ao chão.

## Desenho e movimento

Use o Vigia como referência de acabamento. A copa larga, a máscara de coruja em marfim e o coração de seiva contam quem ele é mesmo parado. Para outra família, comece pela forma que a identifica a 1×. No Bruma é a curva do dorso e da mandíbula, na Rubra são os arcos das patas, na Seiva é a membrana translúcida. Confira a massa em silhueta antes de investir nos detalhes.

- **Volume e luz.** Separe sombra, meio-tom e planos iluminados em áreas contínuas. Deixe o plano distante mais escuro. Reserve os pontos mais claros para olhos, metal, reflexos ou magia. Confira se a direção da luz acompanha o volume quando o membro gira. Prefira mechas agrupadas como no Bruma v2. Pontos de contraste espalhados pelo corpo viram ruído no celular.
- **Cor e material.** No [gerador original do Vigia](https://drive.google.com/file/d/13vdTOuuwdjwp3CL6qSNkvTgfvay5KIYO/view), o contorno escuro `#110F21` separa madeira e folhas quentes (`#A95236`, `#FFBA49`) de jade e seiva (`#1A6260`, `#43C897`, `#DDFFE1`). São exemplos de contraste. Escolha uma paleta própria por criatura. Use brilho curto no aço, dobras largas no tecido e luz interna no gel. Confira a leitura sobre vegetação escura e sobre areia clara no bioma correspondente.
- **Perspectiva.** Na arena o inimigo fica à direita, voltado à esquerda. Desenhe a rotação do tórax, a diferença entre ombros e a ordem dos membros. No Brasa, o ombro distante recua atrás do peito. A referência a 45° da Batedora pertence ao [fluxo do herói](../fila/UI-ART-02.md). Preserve a pose específica de cada inimigo.
- **Anatomia.** Marque chão ou altura de voo, quadril, ombros, cotovelos e punhos. Em quadrúpedes e artrópodes, distribua os apoios antes de mover o tronco. Na Seda mantenha o corpo contínuo. No Âmbar, leia pinças, patas e ferrão separadamente. No Siroco, coordene asas, cabeça e mergulho.
- **Preensão.** Defina o eixo do cabo e os dois pontos de pega antes de detalhar os dedos. Gire antebraço, pulso e polegar com a arma. Na clava do Trinca v3 a mão esquerda anatômica, superior, faz alavanca em sentido oposto à inferior. A inversão inclui o pulso. Confira o encaixe também durante o giro e a troca de plano.

No repouso, faça respirar o tronco sem arrastar os apoios. Atrase ligeiramente tecido, penas ou cauda. No ataque, desenhe guarda, antecipação, aceleração, contato e recuperação. Confira o peso na volta e a passagem para o primeiro quadro do repouso. Os onze estudos usam apenas `idle` e `attack`. Caminhada é do herói. A prova do Guardião tem sequências próprias.

## Da fonte ao Editor 2D

1. **Localize a versão.** Leia a [ficha](../../src/data/monsters.ts), [UnitSprite](../../src/components/UnitSprite.tsx), as [folhas anteriores da Floresta](../../src/components/icons/MonsterSprites.tsx) e o `LEIA-ME.md` do pacote escolhido. Anote direção, caixa visível, pivô, duração, alcance e camadas que precisam permanecer idênticas. Crie uma pasta de revisão nova. Guarde os originais para comparação.
2. **Desenhe por código.** No `gerador.cjs` do Vigia, `layer` cria um plano de pixels, `origin` muda a origem local e `dot`, `l`, `poly` e `oval` desenham pontos, linhas, polígonos e elipses. `edge` fecha o contorno. As letras selecionam cores da tabela `colors`. Construa as formas diretamente na grade com coordenadas arredondadas. Use semente fixa para variações de textura. O método dispensa geração de imagem.
3. **Separe o que se move.** Desenhe do fundo para a frente. Distinga membros distantes, tronco, peças próximas, arma, luva e efeito. Agrupe cada peça em torno da articulação que a conduz. Interpole poses-chave e redesenhe os planos visíveis em cada quadro. Confira o movimento em sequência para eliminar tremores de arredondamento ou texturas que piscam.
4. **Edite por camada.** Nos pacotes recentes, `idle.layers.json` e `attack.layers.json` guardam paleta, tempos e pixels por plano. O ponto representa transparência. O `editor.cjs` do pacote de acessórios cria uma grade transparente, preenche as células de cada camada e configura os passos da animação. Salve os dois `.editor.json`, reabra e compare os pixels RGBA com a composição de origem. Se houver retoque manual, preserve o projeto retocado e incorpore o ajuste à fonte reproduzível antes de regenerar.
5. **Exporte.** O Editor pode usar várias linhas. Cada folha de produção é um PNG transparente horizontal, sem intervalos, na ordem temporal. Uma célula de 128 px com 24 quadros resulta em 3072 × 128 px. Exporte cada camada modular separadamente por clipe, com as mesmas margens da base. Arquivos `ref-*`, pranchas e GIFs servem para comparação.

### Reprodução local

O gerador original do Vigia funciona com Node.js 24. Em uma cópia, salve o arquivo do Drive como `gerador.cjs` e rode `node gerador.cjs --editor --gif`. Ele regrava os seis PNGs, produz a grade 8 × 4 de preparação e golpe e gera GIFs. Nesse gerador, `--editor` exporta uma **imagem** da grade. Os documentos editáveis dos estudos posteriores usam scripts próprios.

O limite observado na conta online foi de **50 projetos**. Enquanto estiver cheio, mantenha o fluxo local. Preserve os projetos anteriores e não tente contornar a cota. Nos pacotes com `reabrir.cjs`, como os acessórios v2 de Seiva e Trinca, o motor do Editor é lido de `editor/index.html` no commit `ba817162633eca2b823353d79b0b561999f4b0f5`. Os scripts usam Playwright e Chromium com a rede bloqueada durante a montagem. A reabertura local valida o documento salvo, sem confirmar sincronização na nuvem.

Exemplo reproduzível com **Trinca, acessórios v2**. Extraia o ZIP completo da revisão em uma pasta nova. Extraia a base em `../Goblin-da-Floresta-v3` e os [acessórios v1](https://drive.google.com/drive/folders/1CakVxT5OcM77zTSqVR0fCevuetsYkFdT) em `../Trinca-props-v1` para o comparativo. O caminho do clone deve conter o histórico do Editor e ter Playwright instalado. Na pasta extraída da v2, execute os comandos abaixo. Para outras famílias, siga a sequência do respectivo pacote.

```sh
npm ci
node gerador.cjs
node editor.cjs "<caminho do clone>"
node reabrir.cjs "<caminho do clone>"
node encaixe.cjs
node validar.cjs
node medir.cjs
node previas.cjs
node verificar.cjs
```

## Tempos e contato

O [relógio do combate](../../src/modules/fight/clock.ts) define `ATTACK_MS = 2000` e `CONTACT_MS = ATTACK_MS * 0.4`. A [linha do tempo](../../src/modules/fight/timeline.ts) avança os segmentos antes e depois do acerto. O ataque toca uma vez. **O evento vem do combate.** O GIF demonstra a coincidência visual esperada aos 800 ms em 1×. Na [arena Nova](../../src/nova/NovaStage.tsx), a duração visual acompanha a velocidade. Compare a fração de 40% e o evento efetivo, inclusive em velocidades altas.

| Estudos de 128 × 128 | Repouso em ciclo | Ataque em ordem | Índice do contato, começando em 0 |
| --- | --- | --- | ---: |
| Bruma | 12 × 120 ms | 20 × 100 ms | 8 |
| Rubra | 16 × 120 ms | 20 × 100 ms | 8 |
| Outras nove bases do catálogo | 20 × 100 ms | 6 × 100 ms + 8 × 50 ms + 10 × 100 ms | 10 |

Some as durações **anteriores** ao quadro. No grupo de 24 quadros, 6 × 100 + 4 × 50 = 800 ms. Para comparar a base e o manifesto, expanda um tempo uniforme para uma duração por quadro. A base da Rubra grava `120` no repouso e o manifesto repete `120` dezesseis vezes. A grade de edição tem quatro colunas nesses exemplos recentes. Com um ciclo completo de repouso antes do ataque, o contato no GIF cai em 2,24 s para Bruma, 2,72 s para Rubra e 2,80 s nos demais. Confira sempre os atrasos gravados no arquivo.

### Exceção do Vigia e da esfera

| Folhas da Nova | Célula | Quadros | Reprodução |
| --- | ---: | ---: | --- |
| `white_guardian-idle` | 128 px | 12 | Ciclo de 120 ms por quadro |
| `white_guardian-attack` | 128 px | 20 | Fonte a 100 ms por quadro. O cliente sincroniza o contato a 40% |
| `white_guardian-cast` | 256 px | 12 | Ciclo de 120 ms por quadro |
| `white_guardian-strike` | 256 px | 20 | Uma vez em 1,6 s |
| `trial_target-idle` | 80 px | 12 | Ciclo de 120 ms por quadro |
| `trial_target-break` | 80 px | 10 | Uma vez em 400 ms, último quadro transparente |

A [NovaShell](../../src/nova/NovaShell.tsx) fornece as folhas da Nova. [SpriteSlot](../../src/components/SpriteSlot.tsx) e [`vigia-hit`](../../src/nova/nova.css) levam a folha de ataque do Vigia ao índice 10 aos 40%. Essa exceção é específica do Vigia. Na [prova](../../src/modules/fight/trial.ts), são três alvos em cinco segundos reais. Confira na [interface da prova](../../src/components/GuardianTrial.tsx) se o primeiro clique invalida o alvo, a quebra fica no lugar e um segundo clique não conta. Teste sucesso, tempo esgotado e golpe final com alvos restantes.

### O que a simulação comprova

Os estudos usam `movimento.cjs` e o cenário do bioma. Compare a superfície que acerta com o contorno do escudo da Batedora em várias poses. Meça a folga antes do evento e a sobreposição na hora certa. Exclua brilho, partículas e rastros da medição da arma. Verifique também se algum acessório toca o alvo antes dela.

No Trinca, a simulação parte de centros separados por 212 px locais. Em 1× a clava alcança o escudo com avanço de 118 px e escala 1,08. A pose ilustrada tem 3,51 px de sobreposição. Com a [trajetória genérica de 88 px](../../src/index.css), o mesmo estudo mede 26,49 px de folga na pose de referência. Esses números descrevem o teste do Trinca. Meça cada família de novo.

O cliente de referência usa o caminho legado de `MonsterSprite` na Floresta, com a sequência própria do lobo. Nas famílias do Deserto, `UnitSprite` recorre a `SpriteSlot` e ao emoji quando falta a folha. A reprodução genérica distribui os passos uniformemente. Copiar PNGs não reproduz tempos variáveis, deslocamentos nem a montagem de acessórios. Qualquer integração futura depende de validação no cliente por [DEV].

No Zafir, `fire_djinn-attack.png` mostra a composição local de edição. Na simulação, `fire_djinn-actor.png` e `fire_djinn-flame.png` usam o mesmo índice com trajetórias diferentes, `zafir(p)` e `projetil(p)`. A chama sai aos 600 ms e representa o contato aos 800 ms. Evite desenhar a folha composta junto com as duas partes ou gerar outro evento de dano.

## Raridades e variantes

As cinco raridades são Normal (`normal`), Incomum (`uncommon`), Raro (`rare`), Épico (`epic`) e Único (`unique`). Nos estudos de acessórios, Normal deixa os adereços de raridade desligados. As outras opções usam uma escolha por vez. Verde, azul, violeta e ouro seguem a leitura dos brilhos existentes. Varie também a forma para que Único continue reconhecível sobre Dourado.

O teste visual cruza cada raridade com três estados do pacote, sem variante, Furioso ou Dourado. São **15 aparências**, inclusive Único + Dourado e Único + Furioso. Não some Dourado e Furioso. A matriz de testes é mais ampla do que os encontros disponíveis.

| Situação nas [regras de encontro](../../src/modules/world/encounters.ts) | Leitura para a arte |
| --- | --- |
| Primeira visita a terreno de monstro sem contrato de caça | `enraged` é independente da raridade. Confira também o mesmo inimigo sem fúria. |
| Tesouro | Demon Normal + `golden`, sem fúria. Dourado nas demais famílias é demonstração de composição. |
| Torre Azul ainda não explorada | Demon Único + Furioso. Brasa representa um encontro especial, com `biomes: []` na ficha. |
| Outros encontros especiais | Consulte a ficha e o encontro. `predator` e `boss` são variantes do jogo fora desta matriz. |

### 1. Adicionar um acessório ou efeito

Desenhe apenas os pixels adicionais. Prenda a peça ao crânio, ao ombro ou ao cinto e derive a posição de cada pose. Use a máscara da base para ocultar o que passa por trás. Se a base mudar, refaça a conferência das máscaras. Auras e partículas podem ter camadas próprias quando ajudam a leitura.

Nos acessórios v2 do Trinca, o penacho mostra a raridade. A bolsa de dobrões identifica Dourado. Para Furioso, a gola passa sobre a ombreira e o tecido fica atrás do corpo. A camada `enraged` funciona sozinha. A orla de fogo (`aura`) e as faíscas (`embers`) podem ser desligadas. Confira se o pano continua preso ao ombro quando o braço passa à frente.

### 2. Recolorir com máscara e paleta

Na Seiva v2 de acessórios, preserve a base e aplique a cor **antes** da flor. Na máscara de cada clipe, alfa zero preserva a base. Onde o alfa vale 255, o byte vermelho seleciona a coluna de `paletas.png` a partir de zero. A primeira linha é Dourado e a segunda, Furioso. Leia sem interpolação, substitua RGB e mantenha o alfa original. A alternativa exportada é sobrepor a folha de recoloração correspondente. Use um método por vez e compare o resultado dos dois pixel a pixel.

As gotas existentes acompanham a paleta. Os olhos e a cápsula da semente ficaram protegidos na v2. **Ainda falta harmonizar a frutinha interna nas variantes.** Ao revisar a camada `04 • Semente de carvalho`, preserve a forma e a leitura da semente. Confira a transição com o gel tanto no salto quanto na compressão. Mantenha as flores já entregues.

### 3. Substituir uma peça na fonte

**Gume tem base v2 aprovada e acessórios v1 entregues. As adagas por raridade ainda são uma proposta de revisão.** A chave dourada está aprovada e continua independente da arma. Hoje os acessórios v1 distinguem raridades pelo capuz. O procedimento abaixo orienta a próxima revisão de arte.

1. Abra o gerador e os projetos da **base v2**. A guarda usa `04 • Braço em guarda`, `05 • Adaga de guarda` e `05b • Luva em guarda`. A estocada usa `10 • Braço da estocada`, `11 • Adaga de ataque` e `11b • Luva da estocada`. A camada de cada arma reúne aço, cabo, guarda e pomo. A luva já está separada.
2. Gere uma composição de trabalho com as duas adagas originais desativadas. Refaça cada arma na posição original da pilha. Se mudar somente o aço, reutilize o desenho do cabo, da guarda e do pomo e gere apenas uma lâmina por encaixe. Recalcule o contorno. Pintar sobre o PNG achatado deixa pontas e bordas antigas quando a nova silhueta é menor. Apagar no composto também pode abrir buracos no corpo.
3. Preserve a origem local `(h, j)`, o ângulo `deg` e a transformação `T` da arma. Mantenha as luvas acima dos cabos, os dedos fechados e o braço distante atrás do tronco quando cruzar o corpo. Aos 700 ms, mão e adaga de guarda ficam ocultas juntas por 50 ms. Verifique também a camada `12 • Reflexos e faíscas` para que nenhum reflexo denuncie a lâmina anterior.
4. Confira as duas mãos nos 44 quadros, sobretudo em 650, 700, 750, 800, 1.000 e 1.100 ms. Compare eixo, alcance, ponta, pulso e visibilidade. Desligar as armas deve deixar o fundo correto. Reativar as originais deve reproduzir a base aprovada. Teste uma lâmina mais estreita para revelar resíduos. Mantenha pivô, tempos e contato. Registre a ordem de montagem junto às peças exportadas antes de encaminhar a [DEV].

## Conferência e entrega

- [ ] **Leitura.** Veja a silhueta a 1× sobre o cenário, depois amplie sem suavização. Compare lado a lado com a revisão anterior e uma referência aprovada. Verifique dia e noite, contraste do rosto, espessura de armas, margens, apoio e transição do ataque para repouso.
- [ ] **Movimento.** Assista ao ciclo e percorra os quadros manualmente. Procure peças soltas, pixels cortados, mãos trocadas e mudanças de profundidade. Registre quais camadas devem ficar idênticas. Compare os PNGs preservados e o alfa de cada camada após reabrir os projetos.
- [ ] **Matriz.** Cruze os estados por quadro. São 480 composições no Bruma, 540 na Rubra e 660 por família com 44 quadros quando as 15 aparências existirem. Para duas mãos em 44 quadros, são 88 encaixes. Verifique também a composição sobre a base e os efeitos desligados.
- [ ] **Arena.** Grave a comparação em escala de jogo e o ataque com deslocamento. Identifique a pose de contato, os tempos do GIF, o alcance e as limitações da simulação. Para eventual integração aprovada, valide Nova e Clássica quando aplicável, PT/EN, desktop, celular, movimento reduzido, velocidades e miniplayer quando compartilhar o comportamento.
- [ ] **Pacote.** Inclua `LEIA-ME.md`, gerador, dependências e comandos, dados de camadas, documentos do Editor, scripts de movimento e testes usados, resultados, PNGs separados, prévias PNG/GIF e ZIP. Em `props.json`, confira base e versão, célula, pivô, raridades, variantes, contato, arquivos, ordem de composição e durações de cada clipe. Nos pacotes antigos, `ms` pode ser um valor uniforme ou uma lista. Confira a ordem também no gerador.
- [ ] **Revisão.** Abra o ZIP e os links do Drive. Entregue uma prévia legível no celular, o que mudou, o que ficou intacto e o que ainda falta testar. Preserve versões anteriores. Registre a decisão de Lucas para a família e a peça específicas. Encaminhe a referência aprovada para [DEV] conforme o [AGENTS.md](../../AGENTS.md). Integração e publicação são etapas separadas.
