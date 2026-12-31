# Direção visual e criação de sprites

Guia de trabalho de [ART] para o Incremental Idle. **Repouso (`idle`), ataque (`attack`) e reação ao acerto recebido (`hit`/`reaction`) são obrigatórios para toda nova família de inimigos.** Isso inclui chefes nas fases em que recebem golpes diretos na arena. Animações especiais de fase são adicionais.

Os estudos originais usam como referência a [versão 1.0.63](https://github.com/Spinon/Incremental-Idle/tree/c5ca9a130bbcf9563071d6441c5112dfc4f47314). Para a reação, siga a [implementação da 1.0.70](https://github.com/Spinon/Incremental-Idle/tree/e2e8af04897a8f17bd93dc844e68fed7ff3c5086). Antes de começar outra versão, confira a ficha, a arte que o cliente carrega e a revisão indicada por Lucas. Trabalhe **uma família por vez** e preserve o pacote anterior.

- [Catálogo e estado das entregas](#catálogo-e-estado-das-entregas)
- [Desenho e movimento](#desenho-e-movimento)
- [Da fonte ao Editor 2D](#da-fonte-ao-editor-2d)
- [Tempos e contato](#tempos-e-contato)
  - [Reação ao acerto recebido](#reação-ao-acerto-recebido)
  - [Projétil de fogo do Zafir](#projétil-de-fogo-do-zafir)
- [Raridades e variantes](#raridades-e-variantes)
- [Conferência e entrega](#conferência-e-entrega)

## Catálogo e estado das entregas

**Entregue** significa que há arquivos e prévia para avaliar. **Aprovado** registra a decisão sobre aquela versão ou peça. **Em revisão** indica um ajuste pedido. **Integrado** exige que o cliente use a arte. **Publicado** exige confirmação na versão distribuída. Registre esses estados separadamente e identifique o que foi avaliado.

O **Vigia do Outono** e as esferas foram aprovados, [integrados na interface Nova](https://github.com/Spinon/Incremental-Idle/commit/ee4a53a04df5b5d77bffa4a2340ac76a3a1188a2) e publicados com a [1.0.62](https://github.com/Spinon/Incremental-Idle/commit/a2aaf848d0d052a990359033a5d45daebfba7efb). As [seis folhas](../../src/assets/sprites/vigia/) eram específicas da Nova. Na 1.0.70, Nova, Clássica e miniplayer compartilham repouso, ataque e reação do Vigia na arena. Veja [FIGHT-02](../fila/FIGHT-02.md) e [UI-NOVA-DEV](../fila/UI-NOVA-DEV.md) para o histórico da integração.

[**Catálogo ilustrado de acessórios (PDF, 2ª edição)**](https://drive.google.com/file/d/1v84-vkZTKGqV1uMM7t0WdNANsMl8EDhz/view) · [Pasta da entrega](https://drive.google.com/drive/folders/1eFWKrbbHyVezayY1eE7bw3RmksuOo0ur)

O PDF mostra somente a última versão de cada família. O índice abre as fichas com as 15 aparências, os GIFs e os arquivos de trabalho. **Lucas aprovou os acessórios das 11 famílias, incluindo Siroco v2 e Zafir v1.** Esses estados valem para as versões indicadas e não representam integração ou publicação.

As onze bases do [bestiário ilustrado v2](https://drive.google.com/file/d/1QerJUsGNgMoY7IpaMxQTYn9CpGjiSgt9/view) têm numeração independente. As bases e os acessórios deste lote continuam fora do cliente de referência. O exemplo do Vigia acima tem histórico próprio. Na tabela, a coluna de acessórios abre a pasta de cada revisão no Drive.

| Família e ficha | Base | Acessórios e avaliação | Pivô (x, y) | Lado na prévia a 1× |
| --- | --- | --- | ---: | ---: |
| Bruma · `wolf` | [v2](https://drive.google.com/drive/folders/1YCxYAnrZhZ1fvziPhzsSWl57xkaMEOcI) | [v1](https://drive.google.com/drive/folders/1O0B3_oTqzCF-CZ_YlqG-NsOj9-sVl1mv) · Aprovada · Cristas e corrente | 64, 110 | 103 px × 1,14 |
| Rubra · `giant_spider` | [v1](https://drive.google.com/drive/folders/1UL8epxrzZ65nk81R326TEvm5nZnAYXJ4) | [v1](https://drive.google.com/drive/folders/1kAqLt934MVbYrPVRVGJAViG2nr35yHJy) · Aprovada · Seda, grinalda e esporões | 64, 120 | 103 px × 1,04 |
| Seiva · `slime` | [v1](https://drive.google.com/drive/folders/1pDCrPqDCuODALyly0r-mL4aLhejJHTDS) | [v3](https://drive.google.com/drive/folders/1DUZid_lVWFWk64aWdnkz78GccyhjYMGG) · Aprovada · Gel, fruta e flores | 64, 103 | 103 px × 1,18 |
| Trinca · `goblin` | [v3](https://drive.google.com/drive/folders/1PE5irUtOYBD9NZjsZP1u_Hu6VBNGLIDr) | [v2](https://drive.google.com/drive/folders/1rDs8_XsvKRI7GpKO1x8wtOf5PQu_65Oy) · Aprovada · Penacho e capa de guerra | 64, 114 | 103 px × 1,18 |
| Gume · `bandit` | [v2](https://drive.google.com/drive/folders/19UcoJbdNOiAQWbbhYJQ7YlQlrPr9u926) aprovada | [v2](https://drive.google.com/drive/folders/1i89hd2uvTTGpbbgiCGaleCg5Ea0QYSeP) · Aprovada · Adagas e chave | 64, 113 | 103 px × 1,16 |
| Brasa · `demon` (especial) | [v2](https://drive.google.com/drive/folders/17S2XqdH1ih2GUyjdDgCUIBjOzbeUMdMg) aprovada | [v1](https://drive.google.com/drive/folders/11Ge5Znkvs4iNNv_--RwU7OMax2_Uu6tj) · Aprovada · Coroas, aros e viseira | 64, 118 | 103 px × 1,18 |
| Âmbar · `scorpion` | [Repouso v1 e ataque v1.1](https://drive.google.com/drive/folders/12YCNUyM1YiK7SUmc74bnczJZSplay4du) | [v1](https://drive.google.com/drive/folders/1jDpLAvzKb_3uNPRIosDFNkcIJFSUZnXP) · Aprovada · Placas de cauda e pinças | 64, 115 | 78 px |
| Seda · `sand_serpent` | [v1](https://drive.google.com/drive/folders/1Wl1onHRhBdpnkuOrSi0estTqKr4XoAVf) | [v1](https://drive.google.com/drive/folders/1vm-ga51U6Efm1YXppm1FCrOVhM9aUVOO) · Aprovada · Padrão do dorso e pele | 64, 115 | 80 px |
| Linho · `mummy` | [v1](https://drive.google.com/drive/folders/1V30RyZMuWb4pWMQ57eEQgPD-qlOahGG4) | [v1](https://drive.google.com/drive/folders/1-v_XVRoBg50ja9Ahw1QxjuLs7-ijbYoP) · Aprovada · Joias e faixas | 64, 115 | 83 px |
| Siroco · `vulture` | [v1](https://drive.google.com/drive/folders/1vbCMl9y5qmyxfTiqnLQeeJiDNzr1m1TD) | [v2](https://drive.google.com/drive/folders/12A1NKfzyJlFsqWgZ0r6H-LBXIHdyMbq5) · Aprovada · Gola solar do Único | 64, 65 | 83 px |
| Zafir · `fire_djinn` | [v1](https://drive.google.com/drive/folders/12S6d7S2cQ583f3KslrRSp7Tj-QDlerek) | [v1](https://drive.google.com/drive/folders/1kbfC6PCHq4XWfqpf_DYzW9LkzZWwtXR7) · Aprovada · Selos e espiral de fogo | 64, 119 | 78 px |

As cinco últimas linhas são do Deserto. Brasa é um encontro especial. Os estados da tabela referem-se à revisão de acessórios.

### Arquivos e evidências por família

O ZIP de **fonte e testes** inclui `gerador.cjs`, os projetos `.editor.json`, `props.json` e o relatório `testes.json`. Confira também o `LEIA-ME.md` de cada pacote para localizar as dependências da respectiva base. O ZIP de **PNGs e manifesto** traz as peças separadas para compor sobre a base. Os links exigem acesso aos arquivos no Drive. O número de projetos soma repouso e ataque.

| Família | Prévias | Exportação | Fonte e testes | Projetos |
| --- | --- | --- | --- | ---: |
| Bruma v1 | [15 aparências](https://drive.google.com/file/d/1FJXAH2Riz0ONTUWO8I0TeCPsAbNZCdLP/view) · [Arena](https://drive.google.com/file/d/1kxLsacnsDN9xweTuRQHGrdkZljDV7Tze/view) | [PNGs e manifesto](https://drive.google.com/file/d/1Xm7Um9jSZb9G4FJmz2lZ66PzRNqZ6GA_/view) | [ZIP editável](https://drive.google.com/file/d/1uKcJfFD2k20eeFFvu3OuxPBGMQevOE4V/view) | 2 |
| Brasa v1 | [15 aparências](https://drive.google.com/file/d/1P3H9qwnmZ9PirA61zbryW6nO-R88UHgj/view) · [Arena](https://drive.google.com/file/d/1TEPOq-q9NR7GTE0sh5xkfjXqPv9vkDyT/view) | [PNGs e manifesto](https://drive.google.com/file/d/1qoG9gUOI3XwnUIm3uB-8u_eN7Ah3hq48/view) | [ZIP editável](https://drive.google.com/file/d/1Xr1h05ouutnumP6b2mF1icI18--xtMB5/view) | 2 |
| Rubra v1 | [15 aparências](https://drive.google.com/file/d/1013Rdn-EVMQ7sZ5yfu43IyIjurRkQSyE/view) · [Arena](https://drive.google.com/file/d/1MOqigoCeRv6dkIcn9ZkOCkuD2UbVmzBa/view) | [PNGs e manifesto](https://drive.google.com/file/d/1z7nVeljzoC5JwX8DsXLVwfCKrk0qzcau/view) | [ZIP editável](https://drive.google.com/file/d/18rXRBlt_FyN4_ed5Ml8fW-9xVPE9Stz2/view) | 2 |
| Seiva v3 | [15 aparências](https://drive.google.com/file/d/1MrwosK57qoYo7GQ2XuExfG8GphvPe4xp/view) · [Arena](https://drive.google.com/file/d/1Hl_q-8GTj6-Ph_xIH1tXz3Md6GhG_vbk/view) | [PNGs e manifesto](https://drive.google.com/file/d/1uTqQzPK7synEW-4Gy3FE06o4CLWu1t3a/view) | [ZIP editável](https://drive.google.com/file/d/16cdUbJP8y6U9aQ3Go0kAmFW7NckJsYWP/view) | 2 |
| Trinca v2 | [15 aparências](https://drive.google.com/file/d/1D0ThgXYMUP1sLqG-T_HrqYzKPZI_IMfu/view) · [Arena](https://drive.google.com/file/d/1Et1GFGaL4sbk1O9NZ2yUSASyJJlf-CBe/view) | [PNGs e manifesto](https://drive.google.com/file/d/1_EZH7vZ05JVZJzECAvddxhZVCbEtZxML/view) | [ZIP editável](https://drive.google.com/file/d/1pmPbm4OoAdyORtt06dnWy9fPD3tE4kj-/view) | 2 |
| Gume v2 | [15 aparências](https://drive.google.com/file/d/1QFiHSUafxkfpFWhrWmGEVjrXgMjxSlkx/view) · [Arena](https://drive.google.com/file/d/1b7sVBgKxVkg1jLZpJ1UTdOBHc6k_WJzR/view) | [PNGs e manifesto](https://drive.google.com/file/d/1VKBv4ziVk9Etd1AueoZvFzoNTL6PAoRY/view) | [ZIP editável](https://drive.google.com/file/d/1rudIIzucffCaWEbzi-9pKCYytLaR8oJh/view) | 2 |
| Âmbar v1 | [15 aparências](https://drive.google.com/file/d/1Yo4s4_CI3ia-2gkzI-slzWozIhTvqCYu/view) · [Arena](https://drive.google.com/file/d/1hqEyK9oNz04_oQNknVKxsnE_nZsiMpF0/view) · [Noite](https://drive.google.com/file/d/1J6CuY40HI87PGaLYYbItPaZqYSIw_l68/view) | [PNGs e manifesto](https://drive.google.com/file/d/1Lhtn-IAr5JaDHOOUhOSR1mN5lBKSS4oF/view) | [ZIP editável](https://drive.google.com/file/d/1WpqtSq3o1fjKk8m-ZvPX-VTj9rMwLARe/view) | 2 |
| Seda v1 | [15 aparências](https://drive.google.com/file/d/1nH9G4UX3QE8A9SB8OTK-dqF7cJgBMVDM/view) · [Arena](https://drive.google.com/file/d/1xCeTDlKs8i4FqxpmQ6mFLTOWuH95SqdS/view) · [Noite](https://drive.google.com/file/d/1JUr3FDFxLZS9ThynQLA-TZwCiLzCPyyv/view) | [PNGs e manifesto](https://drive.google.com/file/d/1ArEZQdq43yoxJHh7LwH0B6IEZwfZR2th/view) | [ZIP editável](https://drive.google.com/file/d/1AtPraw5avdUrGTUjodayyK71-UwNhaNG/view) | 6 |
| Linho v1 | [15 aparências](https://drive.google.com/file/d/1_6VvoG7Vk8zjzgRadL6CM3BTxtSaOuA8/view) · [Arena](https://drive.google.com/file/d/1VJ6Vut2AxLj8deba0f1E-cn2F7FciscE/view) · [Noite](https://drive.google.com/file/d/1RqEcH2QCagNRFvN6J3u4-9OXg9vVVuvB/view) | [PNGs e manifesto](https://drive.google.com/file/d/1Sp4u1vbUT5qRKmhiLuYzPy6IC2kvZz6w/view) | [ZIP editável](https://drive.google.com/file/d/1V7cmJ0emyUI4Sq3LdeSPvbltMW7gpCcM/view) | 2 |
| Siroco v2 | [15 aparências](https://drive.google.com/file/d/1ejevseY_7WjlCps4qN_4h2NJvgtEYGMh/view) · [Arena](https://drive.google.com/file/d/1NLrR1WcVlJVsSFVBjpQGOuHDBn01Qt2T/view) · [Noite](https://drive.google.com/file/d/1pjRqa7sPEI4nVHg2Iezi32AlO6sEILH9/view) | [PNGs e manifesto](https://drive.google.com/file/d/1jU7_CPQFyLxDW8VSJOzHSrJMcZY9MUYS/view) | [ZIP editável](https://drive.google.com/file/d/14QZPTKd8nGfk57j1GKbmjIrUXM1_vLXo/view) | 6 |
| Zafir v1 | [15 aparências](https://drive.google.com/file/d/12FFOOZP_9M-v9LQBa54ReSb7PPS1Sb1I/view) · [Arena](https://drive.google.com/file/d/14FgBuGEsACeygU1KrWBB2Vlmq4vxAtGy/view) · [Noite](https://drive.google.com/file/d/1mEam-8uLCAt1oxRSR1z_vr6kG9XEwiGl/view) | [PNGs e manifesto](https://drive.google.com/file/d/1EL36Kh6aUct0-SVVQRoCherk68HKh_gq/view) | [ZIP editável](https://drive.google.com/file/d/1RhvFpdEie1jQ9yPwjwjBnmXo4sqiiMwb/view) | 6 |

O pivô está em pixels da célula de 128 × 128, a partir do canto superior esquerdo. O lado exibido inclui a margem transparente. Na Floresta, os fatores partem da caixa de 103 px. No Deserto, os estudos mediram a silhueta dos emojis de referência no Chromium e ajustaram a célula para conservar o tamanho visível. O resultado do emoji depende da plataforma. Siroco usa uma âncora de voo a 53 px acima da base da caixa. Não alinhe o centro da ave ao chão.

## Desenho e movimento

Use o Vigia como referência de acabamento. A copa larga, a máscara de coruja em marfim e o coração de seiva contam quem ele é mesmo parado. Para outra família, comece pela forma que a identifica a 1×. No Bruma é a curva do dorso e da mandíbula, na Rubra são os arcos das patas, na Seiva é a membrana translúcida. Confira a massa em silhueta antes de investir nos detalhes.

- **Volume e luz.** Separe sombra, meio-tom e planos iluminados em áreas contínuas. Deixe o plano distante mais escuro. Reserve os pontos mais claros para olhos, metal, reflexos ou magia. Confira se a direção da luz acompanha o volume quando o membro gira. Prefira mechas agrupadas como no Bruma v2. Pontos de contraste espalhados pelo corpo viram ruído no celular.
- **Cor e material.** No [gerador original do Vigia](https://drive.google.com/file/d/13vdTOuuwdjwp3CL6qSNkvTgfvay5KIYO/view), o contorno escuro `#110F21` separa madeira e folhas quentes (`#A95236`, `#FFBA49`) de jade e seiva (`#1A6260`, `#43C897`, `#DDFFE1`). São exemplos de contraste. Escolha uma paleta própria por criatura. Use brilho curto no aço, dobras largas no tecido e luz interna no gel. Confira a leitura sobre vegetação escura e sobre areia clara no bioma correspondente.
- **Perspectiva.** Na arena o inimigo fica à direita, voltado à esquerda. Desenhe a rotação do tórax, a diferença entre ombros e a ordem dos membros. No Brasa, o ombro distante recua atrás do peito. A referência a 45° da Batedora pertence ao [fluxo do herói](../fila/UI-ART-02.md). Preserve a pose específica de cada inimigo.
- **Anatomia.** Marque chão ou altura de voo, quadril, ombros, cotovelos e punhos. Em quadrúpedes e artrópodes, distribua os apoios antes de mover o tronco. Na Seda mantenha o corpo contínuo. No Âmbar, leia pinças, patas e ferrão separadamente. No Siroco, coordene asas, cabeça e mergulho.
- **Preensão.** Defina o eixo do cabo e os dois pontos de pega antes de detalhar os dedos. Gire antebraço, pulso e polegar com a arma. Na clava do Trinca v3 a mão esquerda anatômica, superior, faz alavanca em sentido oposto à inferior. A inversão inclui o pulso. Confira o encaixe também durante o giro e a troca de plano.

No repouso, faça respirar o tronco sem arrastar os apoios. Atrase ligeiramente tecido, penas ou cauda. No ataque, desenhe guarda, antecipação, aceleração, contato e recuperação. Confira o peso na volta e a passagem para o primeiro quadro do repouso. Caminhada é do herói. A prova do Guardião tem sequências próprias.

Na reação, mostre como a anatomia da família absorve o golpe e recupera o equilíbrio. Comprima o gel da Seiva e deixe a fruta acompanhar com atraso. Na Rubra, flexione as patas mantendo os apoios. No Siroco, compense o impacto com as asas e recupere a altura de voo. Preserve a silhueta, a empunhadura e a continuidade com o repouso. Um tremor genérico do corpo não substitui o gesto.

## Da fonte ao Editor 2D

1. **Localize a versão.** Leia a [ficha](../../src/data/monsters.ts), [UnitSprite](../../src/components/UnitSprite.tsx), as [folhas anteriores da Floresta](../../src/components/icons/MonsterSprites.tsx) e o `LEIA-ME.md` do pacote escolhido. Anote direção, caixa visível, pivô, duração, alcance e camadas que precisam permanecer idênticas. Crie uma pasta de revisão nova. Guarde os originais para comparação.
2. **Desenhe por código.** No `gerador.cjs` do Vigia, `layer` cria um plano de pixels, `origin` muda a origem local e `dot`, `l`, `poly` e `oval` desenham pontos, linhas, polígonos e elipses. `edge` fecha o contorno. As letras selecionam cores da tabela `colors`. Construa as formas diretamente na grade com coordenadas arredondadas. Use semente fixa para variações de textura. O método dispensa geração de imagem.
3. **Separe o que se move.** Desenhe do fundo para a frente. Distinga membros distantes, tronco, peças próximas, arma, luva e efeito. Agrupe cada peça em torno da articulação que a conduz. Interpole poses-chave e redesenhe os planos visíveis em cada quadro. Confira o movimento em sequência para eliminar tremores de arredondamento ou texturas que piscam.
4. **Edite por camada.** Nos pacotes recentes, `idle.layers.json` e `attack.layers.json` guardam paleta, tempos e pixels por plano. O ponto representa transparência. O `editor.cjs` do pacote de acessórios cria uma grade transparente, preenche as células de cada camada e configura os passos da animação. Salve todos os `.editor.json` de cada clipe, reabra e compare os pixels RGBA com a composição de origem. Se houver retoque manual, preserve o projeto retocado e incorpore o ajuste à fonte reproduzível antes de regenerar.
5. **Exporte.** O Editor pode usar várias linhas. Cada folha de produção é um PNG transparente horizontal, sem intervalos, na ordem temporal. Uma célula de 128 px com 24 quadros resulta em 3072 × 128 px. Exporte cada camada modular separadamente por clipe, com as mesmas margens da base. Arquivos `ref-*`, pranchas e GIFs servem para comparação.

### Reprodução local

O gerador original do Vigia funciona com Node.js 24. Em uma cópia, salve o arquivo do Drive como `gerador.cjs` e rode `node gerador.cjs --editor --gif`. Ele regrava os seis PNGs, produz a grade 8 × 4 de preparação e golpe e gera GIFs. Nesse gerador, `--editor` exporta uma **imagem** da grade. Os documentos editáveis dos estudos posteriores usam scripts próprios.

O limite observado na conta online foi de **50 projetos**. Enquanto estiver cheio, mantenha o fluxo local. Preserve os projetos anteriores e não tente contornar a cota. Nos pacotes com `reabrir.cjs`, como Seiva v3 e Trinca v2, o motor do Editor é lido de `editor/index.html` no commit `ba817162633eca2b823353d79b0b561999f4b0f5`. Os scripts usam Playwright e Chromium com a rede bloqueada durante a montagem. A reabertura local valida o documento salvo, sem confirmar sincronização na nuvem.

Ao atingir **4 MiB de manifesto ou histórico** no Editor local, divida a montagem por grupos de camadas. Mantenha o mesmo pivô, a mesma grade e os mesmos tempos em cada grupo. Em Seda, Siroco e Zafir há três projetos por clipe. Após reabrir os arquivos, componha os grupos visíveis antes de comparar o RGBA com a fonte. Consulte `reaberto-idle.json` e `reaberto-attack.json` quando disponíveis.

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

### Reação ao acerto recebido

- **Disparo.** No combate animado, toque a reação do inimigo uma vez por novo evento `directHit` com `attacker === 'player'` e `result === 'contact'`. O quadro 0 começa no contato confirmado. Os 800 ms pertencem ao ataque. Não some outro atraso nem use a recuperação do atacante como relógio da reação. [O motor](https://github.com/Spinon/Incremental-Idle/blob/e2e8af04897a8f17bd93dc844e68fed7ff3c5086/src/modules/fight/combat.ts) marca `hitLanded` antes de resolver erro ou esquiva. Ambos retornam `miss` e não geram impacto. Dano periódico (DoT), consumíveis, registros no log e variações de vida não disparam o clipe. A reação é visual e não aplica dano, bloqueio ou mitigação.
- **Manifesto.** No `manifesto.json` da reação, preserve `cell`, `pivot`, `displaySize`, orientação e elevação da base. Registre `frames`, uma duração em `frameMs` por quadro e a soma em `durationMs`. No [catálogo de tempos da 1.0.70](https://github.com/Spinon/Incremental-Idle/blob/e2e8af04897a8f17bd93dc844e68fed7ff3c5086/src/assets/reactions/clips.json), os inimigos usam `lead: 0` e `times` na ordem de `frameMs`. Bruma usa 16 quadros em 640 ms e o Vigia, 24 em 960 ms. Ajuste a duração à família.
- **Camadas.** Exporte o corpo uma vez e acompanhe cada pose com os acessórios, recolorações, armas e efeitos aplicáveis. Use o mesmo pivô e os mesmos tempos em todas as folhas da reação. Respeite a ordem de oclusão da família. Confira os encaixes quadro a quadro com máscaras de colisão visual quando necessário. O [importador](https://github.com/Spinon/Incremental-Idle/blob/e2e8af04897a8f17bd93dc844e68fed7ff3c5086/scripts/import-reactions.mjs) compara as composições com a fonte.
- **Retorno.** A [camada de reação](https://github.com/Spinon/Incremental-Idle/blob/e2e8af04897a8f17bd93dc844e68fed7ff3c5086/src/components/battle/ReactionLayer.tsx) substitui visualmente a pose normal enquanto toca. Evite corpo duplicado, recortes e tremor CSS simultâneo. Se faltar uma folha no contato, mantenha a pose normal sem reproduzir o impacto quando o arquivo chegar. Volte ao repouso sem salto e não repita o evento ao remontar a arena ou mudar de fase.

### Exceção do Vigia e da esfera

| Folhas do Vigia e da prova | Célula | Quadros | Reprodução |
| --- | ---: | ---: | --- |
| `white_guardian-idle` | 128 px | 12 | Ciclo de 120 ms por quadro |
| `white_guardian-attack` | 128 px | 20 | Fonte a 100 ms por quadro. O cliente sincroniza o contato a 40% |
| `white_guardian-body` (reação na arena, 1.0.70) | 128 px | 24 | Uma vez, 40 ms por quadro, pivô (64, 128) |
| `white_guardian-cast` | 256 px | 12 | Ciclo de 120 ms por quadro |
| `white_guardian-strike` | 256 px | 20 | Uma vez em 1,6 s |
| `trial_target-idle` | 80 px | 12 | Ciclo de 120 ms por quadro |
| `trial_target-break` | 80 px | 10 | Uma vez em 400 ms, último quadro transparente |

A [NovaShell](../../src/nova/NovaShell.tsx) fornece as folhas da Nova. [SpriteSlot](../../src/components/SpriteSlot.tsx) e [`vigia-hit`](../../src/nova/nova.css) levam a folha de ataque do Vigia ao índice 10 aos 40%. Essa exceção é específica do Vigia. Na [prova](../../src/modules/fight/trial.ts), são três alvos em cinco segundos reais. Confira na [interface da prova](../../src/components/GuardianTrial.tsx) se o primeiro clique invalida o alvo, a quebra fica no lugar e um segundo clique não conta. Teste sucesso, tempo esgotado e golpe final com alvos restantes.

### O que a simulação comprova

Os estudos usam `movimento.cjs` e o cenário do bioma. Compare a superfície que acerta com o contorno do escudo da Batedora em várias poses. Meça a folga antes do evento e a sobreposição na hora certa. Exclua brilho, partículas e rastros da medição da arma. Verifique também se algum acessório toca o alvo antes dela.

No Trinca, a simulação parte de centros separados por 212 px locais. Em 1× a clava alcança o escudo com avanço de 118 px e escala 1,08. A pose ilustrada tem 3,51 px de sobreposição. Com a [trajetória genérica de 88 px](../../src/index.css), o mesmo estudo mede 26,49 px de folga na pose de referência. Esses números descrevem o teste do Trinca. Meça cada família de novo.

O cliente de referência usa o caminho legado de `MonsterSprite` na Floresta, com a sequência própria do lobo. Nas famílias do Deserto, `UnitSprite` recorre a `SpriteSlot` e ao emoji quando falta a folha. A reprodução genérica distribui os passos uniformemente. Copiar PNGs não reproduz tempos variáveis, deslocamentos nem a montagem de acessórios. Qualquer integração futura depende de validação no cliente por [DEV].

No Zafir, `fire_djinn-attack.png` mostra a composição local de edição. Na simulação, `fire_djinn-actor.png` e `fire_djinn-flame.png` usam o mesmo índice com trajetórias diferentes, `zafir(p)` e `projetil(p)`. A chama sai aos 600 ms (índice 6) e representa o contato aos 800 ms (índice 10). Em repouso, a chama já está em `fire_djinn-idle.png`. No ataque, aplique os acessórios ao ator e desenhe a chama separada uma única vez por cima. Reserve a folha composta para conferir a edição. Os selos e as fagulhas usam a trajetória do ator. Não gere outro evento de dano.

Na [sequência simulada do Zafir](https://drive.google.com/file/d/1ZNl7tJ5H2rmxY4hmVyEoaBMZyha52ZQk/view), no instante do contato o corpo avança 10 px e a chama avança 142 px. O corpo mantém pelo menos 130,94 px de folga no teste. Confira `medidas.json` e a seção `flight` de `testes.json`. Um avanço genérico de corpo a corpo ou a distribuição uniforme dos 24 quadros muda a leitura do disparo.

### Projétil de fogo do Zafir

**Projétil v1 entregue para avaliação.** A aprovação dos acessórios do Zafir é independente deste efeito. A [pasta do projétil](https://drive.google.com/drive/folders/1crCJAFSuMzYghgZk-e5d94RnwNsonTcf) reúne a [prévia isolada](https://drive.google.com/file/d/1dt1lpPmjoU4QEBlJoRNxI4aBWiveFG3R/view), o [ataque na arena](https://drive.google.com/file/d/1KLNgThT82gsAPPfC2jPPxIYk-5FU9GO6/view), o [ZIP para DEV](https://drive.google.com/file/d/12367xunDWF0WyObQ18eQUJzzwPMN4q5Q/view), o [manifesto](https://drive.google.com/file/d/1lOR5TL9R6jACCQRhLWR-8XuynL7fOqZV/view) e o [ZIP editável com fonte e testes](https://drive.google.com/file/d/1Vj0Q8oa4gDyBxs3acFpVU6bMzHr0jinc/view).

- **Ataque completo.** Troque apenas a folha da chama por `zafir-attack-all.png`. Use os 24 quadros de 128 × 128 px, o pivô (64, 119) e a ordem de tempos de `projectile.json`. O ciclo de 2.000 ms tem seis quadros de 100 ms, oito de 50 ms e dez de 100 ms. Desenhe a 78 px, para a esquerda. A trajetória de `movimento.cjs` parte da âncora fixa do inimigo, 18 px acima do chão. Amostre `projetil(p)` continuamente, sem somar o deslocamento do ator.
- **Camadas opcionais.** Para controlar o efeito por partes, substitua a folha composta por `trail`, `embers`, `core` e `burst`, nessa ordem. O núcleo já contém a chama original. O Editor 2D local reabriu `Zafir-Fogo.editor.json` e reproduziu as 384 composições (16 visibilidades × 24 quadros) sem diferenças de pixels.
- **Recorte reutilizável.** `zafir-shot-all.png` cobre apenas o intervalo de 600 até antes de 1.100 ms. São nove quadros com pivô (16, 56) e contato no índice 4, 200 ms após o disparo. Consulte a compensação de pivô no `LEIA-ME.md` do ZIP. Se optar pelo recorte, use a chama original somente fora desse intervalo.
- **Contato simulado.** Com 212 px entre âncoras e 40 poses da Batedora, o conjunto manteve ao menos 3 px de folga antes dos 800 ms. No contato, o núcleo sobrepôs o alvo em 2,24 a 3,61 px. Valide a distância e o relógio no cliente antes de integrar. O efeito é apenas visual e acompanha o evento de dano existente.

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

No Siroco v2, `extras.unique` ativa a camada `ruff` **somente no Único**. Monte base, variante, raridade e por último o extra indicado para a raridade. A gola solar cobre parte das asas e do manto. O recorte respeita o pescoço exposto, a cabeça, o bico e as garras. Os arquivos `ruff-idle.png` e `ruff-attack.png` acompanham a inclinação do mergulho. Desative a gola nas outras quatro raridades e confira Único com e sem cada variante.

### 2. Recolorir com máscara e paleta

Preserve o alfa da base. Aplique a cor antes da raridade. Escolha a folha de recoloração pronta **ou** leia a máscara e a paleta da mesma revisão. Não aplique as duas técnicas juntas. Na máscara, alfa zero preserva o original. Com alfa 255, leia o byte vermelho `R` sem interpolação. A primeira linha da paleta corresponde a Dourado e a segunda a Furioso.

| Pacote | Coluna de `paletas.png` | Região |
| --- | --- | --- |
| Seiva v3 | `R`, de 0 a 22 | Gel e gotas nas colunas 0–14. Fruta e folhas nas colunas 15–22. |
| Seda v1 | `R - 1`, de 0 a 6 | Pele visível sob o padrão de raridade do dorso. |
| Linho v1 | `R - 1`, de 0 a 11 | Faixas visíveis e olhos. Preserve a joia da testa e o punho do golpe. |
| Siroco v2 | `R - 1`, de 0 a 6 | Manto e peito. A gola solar tem uma camada própria. |
| Zafir v1 | `R - 1`, de 0 a 10 | Espiral, cauda e coroa do ator. A chama lançada conserva a cor original. |

A frutinha da Seiva e as folhas da camada `04 • Semente de carvalho` usam cobre e mel em Dourado, vinho e âmbar em Furioso. Sem variante, o verde permanece. Confira o miolo, a expressão e os respingos na compressão e no salto. Aplique a flor por último. Compare o resultado da máscara com a folha pronta pixel a pixel.

### 3. Substituir uma peça na fonte

**Gume usa base v2 e acessórios v2 aprovados.** O capuz preserva o desenho original. Normal usa Ferro. Incomum, Raro, Épico e Único usam Espinho, Maré, Víbora e Eclipse, respectivamente. A chave dourada e o lenço de fúria permanecem independentes da escolha do par.

**Na pilha do Editor**, desligue as duas armas ativas e selecione um único par da mesma raridade. Preserve o eixo, a rotação e os 22 px entre o punho e a ponta. Mantenha a ordem `04` (braço), `05` (adaga) e `05b` (luva) para a guarda, e `10`, `11` e `11b` para a estocada. As luvas cobrem o cabo com os dedos e polegares originais. As variantes ficam entre `09` e `10`. O rastro e a faísca da camada `12` ficam acima do golpe.

**Para compor a partir da folha achatada**, siga `montar.cjs` do pacote de Gume. O manifesto relaciona os 38 PNGs a seus clipes. Trabalhe sobre uma cópia em memória, com as máscaras da mesma revisão e sem interpolação.

1. Zere RGBA onde `erase` é opaco. Essa máscara alcança apenas as partes visíveis das armas antigas. Pinte `restore` para recompor a roupa e o fundo que ficavam sob as lâminas. Onde o fundo era vazio, preserve a transparência.
2. Desenhe a variante escolhida com seus recortes. Aplique a nova arma de guarda `05` ignorando os pixels opacos de `block05`. Repita para `11` com `block11`. As máscaras preservam as oclusões de cada mão. Sobrepor a arma nova sem remover a antiga deixa resíduos nas lâminas estreitas.
3. Confira a ocultação simultânea da mão distante e da arma por 50 ms aos 700 ms, o rastro aos 750 ms e o aço no contato aos 800 ms. O teste de alcance exclui o efeito. Confira a volta à guarda.

O pacote registra 440 encaixes em `armas.json` e 660 composições nos dois clipes. O par Normal sem variante recuperou a base nos 44 quadros. Espinho deixou expostos 704 pixels acumulados no repouso e 714 no ataque, sem restos da arma original. Repita essas verificações se mudar corpo, pilha, pivô ou trajetória.

## Conferência e entrega

- [ ] **Leitura.** Veja a silhueta a 1× sobre o cenário, depois amplie sem suavização. Compare lado a lado com a revisão anterior e uma referência aprovada. Verifique dia e noite, contraste do rosto, espessura de armas, margens, apoio e transição do ataque para repouso.
- [ ] **Movimento.** Assista ao ciclo e percorra os quadros manualmente. Procure peças soltas, pixels cortados, mãos trocadas e mudanças de profundidade. Registre quais camadas devem ficar idênticas. Compare os PNGs preservados e o alfa de cada camada após reabrir os projetos.
- [ ] **Matriz.** Cruze os estados por quadro nos três clipes. Os estudos de repouso e ataque somam 480 composições no Bruma, 540 na Rubra e 660 por família com 44 quadros quando as 15 aparências existirem. Para duas mãos em 44 quadros, são 88 encaixes. Some os quadros da reação multiplicados pelas aparências aplicáveis (Bruma acrescenta 16 × 15 = 240). No Vigia, confira apenas a composição de chefe. Verifique também a composição sobre a base e os efeitos desligados.
- [ ] **Reação.** Entregue o projeto editável, as folhas separadas, o manifesto e prévias normal e lenta. Na Nova, na Clássica e no miniplayer, confira `idle → hit → idle` em 1× e 3×. Pause no contato, confirme que o quadro congela e retome sem reiniciar. Teste erro, esquiva, DoT e carregamento a frio. No Vigia, cruze 60% e 30% de vida com golpes diretos e confira a entrada nas provas sem pose tardia, preservando o relógio real e `trial_target-break`.
- [ ] **Arena.** Grave a comparação em escala de jogo e o ataque com deslocamento. Identifique a pose de contato, os tempos do GIF, o alcance e as limitações da simulação. Para eventual integração aprovada, valide Nova e Clássica quando aplicável, PT/EN, desktop, celular, movimento reduzido, velocidades e miniplayer quando compartilhar o comportamento.
- [ ] **Pacote.** Inclua `LEIA-ME.md`, gerador, dependências e comandos, dados de camadas, documentos do Editor, scripts de movimento e testes usados, resultados, PNGs separados, prévias PNG/GIF e ZIP. Em `props.json`, confira base e versão, célula, pivô, raridades, variantes, contato, arquivos, ordem de composição e durações de cada clipe. Nos pacotes antigos, `ms` pode ser um valor uniforme ou uma lista. Confira a ordem também no gerador.
- [ ] **Revisão.** Abra o ZIP e os links do Drive. Entregue uma prévia legível no celular, o que mudou, o que ficou intacto e o que ainda falta testar. Preserve versões anteriores. Registre a decisão de Lucas para a família e a peça específicas. Encaminhe a referência aprovada para [DEV] conforme o [AGENTS.md](../../AGENTS.md). Integração e publicação são etapas separadas.
