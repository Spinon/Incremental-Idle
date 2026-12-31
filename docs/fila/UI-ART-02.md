# [DEV] UI-ART-02 | Herói modular

**Estado** · Armas da Batedora a 45° aprovadas para publicação. As demais direções continuam pendentes.

### Release 1.0.70 · defesas e reações

[Notas para jogadores](../1.0.70.md). Base 930153a. As seis defesas V2 da Batedora usam onze montagens da Forja. O escudo tem prioridade e a mão principal conduz as duplas. O cadastro da Forja repete o tipo nas duas mãos para machado, arco e cajado. A defesa escolhe uma só folha nesse caso. O slot de apoio do primeiro desenho em `guards.webp` já estava correto. As quatro folhas de apoio do machado agora contêm apenas sombra e capa.

O contato de referência continua em 800 ms. A preparação começa aos 600 ms com o machado e aos 500 ms com as outras armas. O último quadro de preparação pode permanecer até a resolução do motor. O relógio da reação começa no resultado direto de `applyHit`. A guarda volta sem impacto se houver erro ou esquiva. Um acerto absorvido ainda toca a defesa. Bloqueio, crítico, efeitos secundários, sangramento e consumíveis não criam novas reações. A identidade temporária do golpe fica fora dos saves e das cópias de sessão offline. Ataque, recuperação e projéteis conservam seus próprios tempos.

As reações V1 de Bruma, Brasa, Rubra, Seiva, Trinca, Gume, Âmbar, Seda, Linho, Siroco e Zafir reutilizam a ordem de montagem da família. O Vigia usa uma única tira na arena. Provas, alvos e animações de quebra seguem separados. `ReactionLayer` carrega só a montagem e as camadas em uso. Uma folha atrasada mantém o ator original e deixa o próximo golpe iniciar um novo clipe. A aproximação visual dos dez atacantes corpo a corpo compensa a guarda mais recuada do cajado.

Para reproduzir a importação, use `node scripts/import-reactions.mjs <raiz-dos-pacotes> <correcao-apoio>`. A segunda pasta é a do ZIP Machado-Apoio-1.0.69. A primeira contém os diretórios originais de reação com dependências do Editor instaladas, incluindo pngjs em Vigia-Reacao-v1. O importador valida os hashes do apoio, tempos, pivôs e composição por pixel das 165 combinações visuais das famílias. Essa matriz gráfica não altera a disponibilidade de encontros. A folha completa do Vigia confere com seus três grupos de camadas.

Verificação em Chromium com dados sintéticos. `node tests/reactions-browser.mjs` cobre arena Nova, clássica e miniplayer em PT móvel e EN desktop, contato, pausa, 3×, golpe letal, esquiva, movimento reduzido, relógio das provas e retorno. `node tests/forge-appearance.mjs` confere a troca pela Forja e as skins. `node tests/projectile-browser.mjs` e a opção `--staff` conferem os projéteis. No perfil de QA, a abertura da batalha usa 898.363 bytes de JavaScript para o limite de 900.000. Na arena Nova, a composição do primeiro quadro no canvas conferiu nas 165 combinações e no Vigia. Um teste reteve a folha de Bruma até depois do contato e confirmou que o atraso de rede não repete o golpe. Na revisão inicial, o replay divergiu pelo campo visual `directHit`. A cópia de sessão agora o descarta e a retomada limpa o campo, assim como a identidade do encontro. Os replays de rota, Torre Branca, conjurador, masmorra e retomada longa voltaram a coincidir. A reprodução em aparelho físico e o tempo de entrega de cada imagem em redes móveis reais não foram medidos.

### Release 1.0.69 · todas as armas da Forja

[Notas para jogadores](../1.0.69.md). Base c71cbe7, revisão da Forja 1c9e50d. A entrega reúne as lâminas e o escudo da Forja v7, Arco v5, Machado v11 e Cajado v1 com Estilhaço de Ametista v3. Os registros anteriores de avaliação local são históricos.

A prévia dos dois painéis usa o equipamento proposto. Só equipar muda o visual na arena e no miniplayer. As lâminas independentes permitem as quatro duplas. A secundária participa do gesto aos 950 ms. A chance de golpe duplo da espada e os demais efeitos continuam no motor de combate.

O cajado usa a apresentação à distância e a pose de lançamento sem corte corpo a corpo. A carga segue a gema de 340 até 720 ms. O quadro 20 inicia a rotação para a frente. A partir desse instante, a origem fica fixa e o voo ocupa 80 ms até o quadro 28 do ator. O relógio do combate libera o impacto aos 800 ms. A animação pode pular quadros conforme a taxa de atualização. A carga e o projétil usam quatro camadas cada em `src/assets/hero/staff/`. A referência tem célula de 512 px e as páginas do cliente usam 288 px.

Validação com dados sintéticos em Chromium. `node tests/forge-appearance.mjs` cobre as duas interfaces, PT móvel e EN desktop. `node tests/projectile-browser.mjs` e a opção `--staff` cobrem arena nova, clássica e miniplayer, incluindo pausa, movimento reduzido, contato contra Zafir e finalização a 3× na arena nova. Em ensaio determinístico das quatro duplas, machado e duas combinações de escudo, os quadros 28 e 37 mantiveram a mesma vida do alvo. O teste de desempenho da abertura da batalha mediu 896.635 bytes de JavaScript no perfil de QA. A mira corpo a corpo importa apenas a geometria dos alvos.

No build de Pages, as duas páginas do Editor têm os mesmos bytes da publicação d912b6c. Permanecem 151 recursos de imagem e fontes com conteúdo idêntico. Oito folhas antigas da Batedora saem do build. Os testes usam contas simuladas ou modo local e não acessam progresso real.

### Release 1.0.65 · forja e projéteis

[Notas para jogadores](../1.0.65.md). Sobre a base 019ea6e, o patch completo da revisão b044b31 produziu a árvore 0a7ced154ca7a59c8542c12011b6eb7f1ea22063 antes do incremento de versão e da documentação. A revisão de desempenho 3205d79 ficou de fora.

No build de Pages da 1.0.65, a sequência Usar Brasa → Equipar arco → Equipar espada → Equipar arco manteve a skin, os atributos e a identidade. Em batalha sintética no Chromium móvel com relógio controlado, as capturas aos 700 ms mostraram a flecha no quadro 2 e o fogo no quadro 1, sem dano. A comparação com a mesma cena ocultando apenas o projétil encontrou 100 e 297 pixels com diferença superior a 20 em algum canal. Aos 800 ms houve um acerto por ataque. O teste comprova a sequência da animação em condições controladas. Em tempo real, o dispositivo pode pular quadros. As 79 folhas dos monstros e as duas páginas do Editor preservam os bytes do Pages anterior.

### Piloto DEV de arco · base 1.0.64

Na arena, equipar Arco em Equipamentos ativa a Batedora com [as folhas v2](https://drive.google.com/drive/folders/1M2SnPiRXOFVUnm-EozyAIQpVTK32pOHC) aprovadas por Lucas após a correção das ombreiras. Trocar a arma desfaz a seleção. A arte original de espada e escudo permanece intacta. A arqueira mantém os pés plantados, inclusive ao concluir a vitória. Os 40 quadros de repouso duram 55 ms cada. O ataque usa 48 quadros em 2 s.

[O motor visual](../../src/components/battle/projectile.ts) recebe iniciador, alvo, configuração e tempo do ataque em ms. A configuração define camadas, pivô, tamanho, orientação, quadros, tempos por quadro ou tempo fixo, taxa de reprodução, disparo, duração ou velocidade de viagem e quadro de impacto. A flecha usa rastro, haste e contato em dez quadros. Sai aos 600 ms, toca aos 800 ms e termina aos 1.060 ms. O combate confirma o contato uma única vez. A apresentação apenas acompanha o relógio do jogo. Com movimento reduzido, a arqueira mantém a pose de repouso.

Verificação local com dados sintéticos em Chromium. Rodar `node --test tests/projectile.mjs tests/batedora.mjs tests/monster-skins.mjs`, `node tests/projectile-browser.mjs` e `npm run build:pages`. Cobertura da Nova, clássica e miniplayer em PT móvel e EN desktop, pausa em voo, retomada, 2×, golpe final a 3× na Nova e movimento reduzido. Lucas aprovou a v2 e o vínculo de equipamento. Sem publicação.

### Contrato de apresentação da batalha

1. A forja mostra uma prévia da arma selecionada. Só **Equipar** muda a mão ativa. Forjar sobe o grau da arma e conserva o equipamento. As duas interfaces continuam chamando as ações existentes do inventário.
2. [battleAppearance](../../src/components/battle/appearance.ts) recebe a skin de `cycle.cosmetics.skin` e as duas mãos de `equippedWeapons`. Resolve a tintura, o ataque e a âncora de defesa. Hoje as skins são tinturas sobre a mesma silhueta. Skin ausente ou desconhecida usa a cor original. A mão principal define o gesto. As regras da mão secundária e os bônus das duas mãos permanecem no inventário e nas fórmulas.
3. [WEAPON_ATTACKS](../../src/formulas/weapons.ts) é um catálogo estático. O arco tem `kind: 'ranged'`, `animation: 'archery'` e `projectile: 'arrow'`. As demais armas mantêm a apresentação de contato anterior, inclusive o cajado. Nenhuma chave de arte é gravada no save, no perfil de dano ou em `heroConfig`.
4. [useBattleView](../../src/hooks/useBattleView.ts) usa esse resultado nas três arenas. A distância impede a investida e mantém a arqueira no lugar ao vencer. [HeroComposer](../../src/components/icons/hero/HeroComposer.tsx) preserva o renderizador de contato e carrega [RangedSprite](../../src/components/icons/hero/RangedSprite.tsx) sob demanda. A tintura é aplicada só ao corpo. A flecha usa as próprias cores. Zafir aponta para a guarda da pose ativa.
5. [shots.ts](../../src/components/battle/shots.ts) registra clipes, âncoras dos alvos e projéteis. O relógio lê `hitLanded` e o tempo de combate. Renderizar, pausar ou trocar a arma jamais chama uma ação de dano. O projétil acompanha os pixels locais antes do zoom. A cena aplica escala uma vez.

### Como incluir conteúdo

| Conteúdo | Cadastro e verificação |
| --- | --- |
| Skin de cor | Acrescentar entrada em [HERO_SKINS](../../src/data/skins.ts). Testar a tintura com repouso, contato e ataque à distância. Uma silhueta inédita exigirá um conjunto de poses compatíveis e uma escolha de conjunto por skin em `battleAppearance`. Manter a combinação padrão para poses ausentes. |
| Arma | Adicionar o tipo e as regras usuais de equipamento e progressão. Em `WEAPON_ATTACKS`, escolher contato ou distância. Para distância, indicar a animação e um `ProjectileId` existente. Reutilizar o gesto de outra arma só se a arte for compatível. Nenhum teste por nome de arma cabe nas arenas. |
| Animação | Registrar a chave em [WeaponAttack](../../src/types/weapon.ts), a guarda em `guards` e o conjunto em `rangedClips`. Guardar WebPs em `src/assets/hero/<pasta>/`. O manifesto informa célula, colunas, pivô, duração de cada quadro, tamanho, escala, distância e ponto de soltura. Repouso e ataque usam o mesmo pivô. Conferir que o quadro de soltura já não contém o projétil. |
| Projétil | Adicionar a chave em `ProjectileId` e a configuração em `projectiles`. Para arquivos novos, usar nomes únicos em `src/assets/projectiles/<id>/*.png` e uma faixa horizontal por camada. Definir orientação, pivô, quadros, cadência, contato e viagem. Unir ao ataque pela chave. Usar `travelMs` para uma janela fixa ou `speedPxPerSec` para voo livre. Para o relógio atual, disparo mais viagem deve coincidir com o contato. |
| Magia futura | Associar um identificador de projétil ao evento visual e fornecer origem, alvo e tempo desde o lançamento a `sampleProjectile`. Reutilizar `ProjectileSprite` e `drawProjectile`. O evento de magia continua responsável pelas regras, custo e resolução. As magias existentes permanecem sem novos efeitos neste lote. |

### Carga e testes do vínculo

A troca deve chegar ao primeiro quadro da arena após o comando Equipar. A seleção na forja apenas prepara a arte. A escolha de skin é independente e só muda no controle de aparência da loja. A demonstração anterior invocava `equipSkin` no teste e simulava uma mudança sem gesto. O teste atual usa os botões de Diário ou Conquistas, Loja e Usar.

Ao abrir Equipamento, as duas interfaces chamam `useWeaponGuards` para carregar o módulo visual e manter em memória o primeiro quadro real de repouso de cada animação à distância. Ao selecionar a arma, `useWeaponPreview` solicita primeiro as poses de ataque até o contato, depois a recuperação e por fim o ciclo de repouso. O comando Equipar usa a pose em memória na própria atualização do equipamento, sem temporizador ou espera pelo ataque. A sincronização de atributos fica em um componente separado para evitar reconstruir toda a interface.

As fontes WebP v2 permanecem intactas. Para um novo conjunto, cadastrar em `rangedClips` a pasta, o arquivo de guarda e `pages` com o tamanho da célula do canvas, a página de repouso e páginas de ataque em ordem de quadro inicial. Gerar os arquivos em `runtime/` na resolução do canvas. Manter pivôs, escala e tempo no manifesto original. O teste `node tests/forge-atlas.mjs` compara os canais RGBA renderizados das 88 poses e da guarda com os PNGs instalados. Usar `PACK=1` apenas para gerar as páginas do piloto. Resultado local no Chromium em 30/12/2026 com zero diferenças. O conjunto passou de 9.865.000 para 5.106.934 bytes.

Verificar as duas interfaces com `node tests/forge-appearance.mjs` e a arena com `node tests/projectile-browser.mjs`. Para medir em tempo real, executar `node tests/forge-build.mjs` e `node tests/forge-live.mjs`. O primeiro compila um cliente Nova de teste em `.qa/live/` com acesso local para preparar a luta sintética. Esse diretório é exclusivo dos testes. O segundo usa cliques e toques no cliente, sem avançar o relógio. Verifica a primeira oportunidade de desenho após Equipar, a pose no disparo, os impactos e o controle explícito de skin. Emular CPU normal no móvel com `CPU=1` ou usar o padrão de lentidão 4×. Cada caso começa em um contexto novo. Depois de `npm run build:pages`, rodar `node tests/ui-performance.mjs`.

O primeiro quadro disponível depende do navegador e do dispositivo. Uma conexão interrompida antes do preparo ou uma tarefa longa na thread principal ainda pode atrasar a apresentação. A cena nunca altera a duração do combate para esperar pela arte. O relógio visual preserva o avanço dentro de cada etapa. Um tick atrasado não pode repetir o efeito de contato já encerrado. O teste de navegador reproduz essa ordem de quadros.

### Entrega da Batedora a 45° · ART-008

O conjunto aprovado no Editor 2D inclui guarda, ataque v4 com partículas sem clarão, caminhada v3, duas transições e chibi. Os quadros de 512 px foram reduzidos a 288 px para as folhas WebP do jogo em [batedora](../../src/assets/hero/batedora). Os pivôs e os tempos estão em [batedora.ts](../../src/components/icons/hero/batedora.ts).

Na interface nova, um golpe final mantém o avanço e conclui o arco antes da caminhada. O deslocamento da câmera e a volta à guarda cabem nos 1.800 ms da vitória. A arena clássica e o miniplayer completam o ataque no local. Retratos, mapa e painéis usam a mesma aparência. Sem mudança nos dados de personagem, na duração do combate ou no dano.

Verificação com dados sintéticos em português e inglês, no computador e no celular. Foram exercitados golpe final, inimigo sobrevivente, velocidades 1× a 3×, movimento reduzido, localização dos pés e tinturas. As notas de aprovação abaixo registram etapas anteriores.


**Prioridade sugerida** · Etapa UI, após as prioridades imediatas de ADM e SAVE, na ordem já definida em [FILA.md](../../FILA.md).

**Dependências** · Decisões e materiais aprovados de ART-008 a ART-012. Consultar [FILA-ART.md no checkout principal](../../../../../../Incremental-Idle/FILA-ART.md). Em outra estrutura de pastas, localizar os mesmos IDs pelo nome do índice.

## Objetivo

**Referência aprovada em ART-008 v24** · [Oito direções da Batedora em guarda](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v24-batedora-perfil/prancha.png). A arte de referência inclui o perfil esquerdo revisado. Usar quadros de 128 × 128 px e derivar deles as reduções. Os recortes e esqueletos da v25 seguem em avaliação na ART. A integração continua pendente de autorização.

**Referência aprovada em ART-008 v16** · [Batedora de corpo inteiro em três quartos à direita](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v16-batedora-2d/batedora.png). Usar como referência visual da guarda sem equipamento. O quadro de uso é de 128 × 128 px. Tamanhos menores devem derivar desse quadro. A separação e os pivôs da v17 seguem em avaliação na ART. A integração permanece pendente de autorização.

**Referência aprovada em ART-008 v15I** · [Quatro vistas 2D da Batedora](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v15i-vistas-2d/prancha.png). Frente, perfis direito e esquerdo e costas orientam o volume do cabelo. A folha dourada fica na têmpora direita da personagem. O estudo 3D v15J foi arquivado. A direção aprovada usa desenhos em 2D.

**Referência aprovada em ART-008 v15F** · [Orelhas da Batedora](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v15f-orelhas/comparacao.png) e [par em GLB](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v15f-orelhas/orelhas.glb). Preservar a forma espelhada, os pontos de encaixe e a escala compartilhada com o rosto. O cabelo permanece em avaliação na ART. A aprovação visual das orelhas não autoriza a integração.

**Referência aprovada em ART-008 v15E** · [Aparência do rosto da Batedora no sprite](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v15e-sprite/comparacao.png) e [quadro de 128 px](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v15e-sprite/batedora-128.png). Usar a expressão como referência visual. Os retoques de contraste são específicos dessa pose. As demais peças seguem em avaliação separada na ART. A integração segue pendente de autorização.

**Referência aprovada em ART-008 v6** · [Punho esquerdo vertical nos três trajes](https://github.com/Spinon/Incremental-Idle-ART/blob/codex/ii-art/previas/ART-008-v6-punho-vertical/comparacao.png), à direita da tela. Manter o alinhamento com o antebraço. A aprovação cobre apenas o desenho do punho. O encaixe dos equipamentos e a passada seguem em avaliação na fila ART. A integração permanece pendente de autorização.

Compor cabeça, corpo, arma e escudo separadamente a partir dos encaixes aprovados e dos dados de aparência e equipamento de HERO e LOOT.

## Comportamento

A mesma configuração deve produzir o mesmo personagem na arena, no retrato e no miniplayer, respeitando o enquadramento de cada um. Por exemplo, ao trocar espada por adaga, a posição do escudo continua seguindo a mão secundária.

Aceitar saves antigos sem exigir novos dados visuais para carregá-los. Prever uma apresentação compatível quando faltar uma peça.

**Animações do herói** · Definido por Lucas em 27/12/2026: parado, ataque e caminhar. O caminhar aparece quando ele vai até o próximo inimigo. Inimigos têm só parado e ataque; o super chefe também tem ultimate. O caminhar é só visual: não altera o tempo entre lutas, os sorteios nem o progresso offline.

## Critérios de aceite

- [ ] Vincular pose e peças às versões ART aprovadas e registrar dimensões, encaixes, camadas e quadros de contato.
- [ ] Verificar repouso e ataque com equipamentos válidos, inclusive mão secundária vazia. Conferir o apoio dos pés, as mãos e a sobreposição em cada quadro.
- [ ] Verificar o caminhar até o próximo inimigo em cada velocidade, na pausa, ao pular e com movimento reduzido.
- [ ] Abrir saves antigos em ambiente isolado e comparar nível, equipamentos e progresso antes e depois.
- [ ] Verificar trocas de tela, escala e apresentação no celular sem alterar atributos, custos ou regras.

## Fora do escopo

Esta proposta não autoriza implementação, produção artística, mudança de regras, alteração de saves ou publicação.

## Entrega

Quando houver autorização, registrar versões ART, decisões, evidências de teste e pendências.

### Conferência do quadro de contato no miniplayer

A troca da chave React no acerto recriava a tela do alvo e podia ocultá-lo no primeiro quadro do impacto. O miniplayer agora reinicia o brilho no mesmo elemento. O teste de navegador lê os pixels dos dois personagens no instante do contato, nos dois sentidos.

### ART-011 / ART-012 · Forja da Batedora a 45° · revisão local

Pedido de Lucas para vincular as duas mãos à Forja. Branch `codex/batedora-armas-forja` sobre `c71cbe7`. Aguardando avaliação visual, sem publicação.

- `weaponLayers.ts` resolve as oito combinações de espada ou adaga com escudo, espada, adaga ou mão vazia. Machado e cajado compartilham a postura de duas mãos. O arco mantém a animação v2 e o projétil independente. O estado persistente continua sendo `equippedWeapons`. A seleção no painel é uma simulação até equipar.
- `src/assets/hero/forge` contém 11 camadas por clipe e uma prancha de guardas. O braço distante e o corpo são seguidos pela secundária e pela principal ou por uma única arma de duas mãos. Cada módulo de arma já inclui a oclusão da luva. Os WebP em células de 288 px derivam dos projetos de 512 px de repouso, ataque v4, caminhada v3 e transições. O ataque usa o pivô (224, 477), os demais usam (256, 477). Os tempos em `batedora.ts` foram preservados.
- `meleeReach.ts` ajusta só o avanço visual para a distância da arena e do miniplayer. O contato segue no quadro 28 a 800 ms. O cajado mantém o golpe de perto. Nenhuma mudança em dano, atributos, progressão ou save.
- O pacote local `Batedora-Forja-v1.zip` reúne fontes, âncoras e quatro projetos de conferência do Editor 2D. Foram renderizadas 1.460 composições de corpo a corpo. A galeria independente e as capturas do cliente estão no mesmo pacote.
- `node tests/forge-appearance.mjs` passou nas interfaces clássica e nova em PT móvel emulado e EN desktop, com troca pelas duas mãos e comparação de pixels entre prévia e personagem equipado. Conferido também o arco após a troca, inclusive o disparo. `node --test tests/appearance.mjs tests/batedora.mjs` e `npm run build:pages` passaram. Contato visual verificado contra o Djinn de Fogo em combate local com dados sintéticos, incluindo o miniplayer. A aproximação varia com a silhueta do inimigo. Não houve conferência individual de todos os alvos.
- A mão vazia aparece ao sair de uma arma de duas mãos. A regra prévia de `normalizeEquippedWeapons` pode restabelecer o escudo ao conceder XP. Mudar essa regra afetaria atributos e progressão e fica fora deste ajuste visual.
- QA local desta revisão avançou pelas dez primeiras etapas de `npm run qa`. A aferição do chão em sandbox falhou ao ler os canvases antes de ambos exibirem pixels. O teste agora aguarda os desenhos e exige o cajado, mantendo a tolerância de 1,5 px. `node tests/sandbox.mjs testHero` e a repetição completa de `node tests/sandbox.mjs` passaram com API simulada. O build e os testes de Forja foram repetidos após o ajuste do avanço.

**Forja v2 · cotovelo da secundária** — O gibão agora oculta a parte do antebraço distante que cruza sua silhueta. A trajetória do cotovelo foi recuada. Os pontos de preensão originais e tempos foram comparados nos 146 quadros. As 24 folhas de corpo, mão principal e poses de duas mãos permanecem idênticas às da v1. Quatro projetos locais do Editor 2D reabertos, 1.460 composições renderizadas. Build Pages, testes de aparência e trocas da Forja em PT/EN nas duas interfaces passaram. Pacote local Batedora-Forja-v2.zip, prévia para avaliação.

**Forja v3 · articulação da secundária** — A manga e o antebraço esquerdo completos agora ficam na camada de trás. Na v2, o cotovelo se movia em relação ao punho fixo e esticava o tecido. A v3 mantém os comprimentos originais dos dois segmentos e recalcula o pulso, a empunhadura e a orientação da luva. A arma secundária ou o escudo acompanham a nova mão. Em 146 quadros, o punho continua unido à manga e as âncoras da principal, as poses de duas mãos e os tempos permanecem iguais. O Editor local renderizou 1.460 composições. Build de Pages e testes da Forja passaram em PT/EN nas duas interfaces. Pacote local Batedora-Forja-v3.zip em avaliação, sem publicação.

**Forja v4 · empunhaduras** — Luvas distintas no machado e no cajado, com os punhos acompanhando os antebraços e a recuperação do cabo até 14 px mais alta na escala de autoria. No fim do corte da espada e da adaga, a rotação passa também pelo cotovelo. Entre o quadro 28 e o 55, a maior dobra projetada do punho caiu de 57,8° para 28,4°. As quatro armas conservam a posição de contato aos 800 ms. Pivôs, tempos e âncoras da secundária conferidos nos 146 quadros. As 28 folhas preservadas incluem todas as camadas da secundária de uma mão e do corpo. O Editor 2D local reabriu quatro projetos e renderizou 1.460 composições. Passaram o build de Pages, os cinco testes de aparência e animação, a troca na Forja em PT/EN nas duas interfaces e o ensaio local das quatro armas contra o Djinn com dados sintéticos. A prévia local permite pausar em 800 e 920 ms. Pacote Batedora-Forja-v4.zip para avaliação, sem publicação.

**Forja v5 · polegar esquerdo e sequência 1–2** — Machado e cajado receberam nova palma esquerda, com o indicador voltado para a outra mão. As âncoras da v4 continuam iguais. Com duas lâminas, o braço distante usa as folhas dual no ataque e na transição de vitória. A secundária acompanha a guarda nas demais poses. O corte da direita chega aos 800 ms e o gesto da esquerda aos 950 ms. O dano continua único. O teste local contra o Djinn com dados sintéticos registrou um evento e a mesma vida do alvo nos quadros 28 e 37 para as quatro duplas, machado e cajado. Não foram aferidos todos os inimigos. Editor 2D local com quatro projetos e 1.460 composições. Encaixe e limite direito das lâminas secundárias verificados em 146 quadros, inclusive na troca de pivô. Passaram 5 testes de aparência e animação, build de Pages e trocas da Forja em PT móvel emulado e EN desktop nas duas interfaces. Pacote Batedora-Forja-v5.zip, com Dupla.gif e Detalhe.png para avaliação. Sem publicação.

**Forja · Arco v3** — A luva esquerda recebeu palma, dedos e polegar próprios. As camadas 10 e 55 acompanham a empunhadura durante a puxada. A flecha passa à frente da mão ao ser encaixada. Editor 2D local e galeria conferidos nos 40 quadros de repouso e 48 de ataque. Comparação com a v2 nas folhas de 512 e 288 px confirmou as mudanças dentro da região da luva. Os pontos de apoio, a mão direita, a ombreira, os tempos e o projétil permanecem iguais. A simulação percorreu 2.000 ms sem duplicação da flecha, com disparo aos 600 ms e contato aos 800 ms. Build de Pages, cinco testes de aparência e animação e trocas da Forja em PT móvel emulado e EN desktop nas duas interfaces passaram. Pacote Batedora-Arco-v3.zip em avaliação local, sem publicação.

**Forja · Arco v4** — A palma esquerda (10) agora fica atrás do arco (51). Dedos (56) e polegar (55) fecham a pega pela frente. O teste de profundidade verificou a ordem, o contato com o cabo e uma faixa visível da empunhadura sobre a palma nos 88 quadros. A galeria foi verificada quadro a quadro no navegador. Diferenças de pixels restritas à luva nas duas resoluções. Âncoras, flecha e tempos preservados. Passaram a simulação de disparo e contato, os cinco testes de aparência e movimento, o build de Pages e os testes da Forja em PT móvel emulado e EN desktop nas duas interfaces. Batedora-Arco-v4.zip inclui Camadas.png para inspeção. Revisão local sem publicação.

**Forja · Empunhaduras v7 e Arco v5** — Revisão visual local sobre 9c5a291, aguardando Lucas. A luva direita mostra o dorso, a esquerda envolve o cabo com os dedos e o polegar por cima. O punho acompanha o antebraço. Nas hastes, o cotovelo próximo cruzava o eixo ombro–pega em 20 quadros de ataque e 4 de transição. A nova projeção mantém o lado nos 146 quadros. Nas lâminas, o segundo gesto segue aos 950 ms, com dano único aos 800 ms. O arco manteve âncoras, projétil e tempos. A simulação percorreu os 2.000 ms sem duplicar a flecha.

O pacote local Batedora-Forja-v7.zip inclui fontes, projetos, Camadas.png, Detalhe.png e Batedora-Forja.html com zoom por mão. Reabertura no Editor 2D local com 1.460 montagens, 292 composições de haste e 584 de lâminas, além dos 88 quadros do arco. O centro do polegar esquerdo ficou acima da pega com sobreposição à palma nas 380 poses de empunhadura avaliadas. Reprodução idêntica das 47 folhas da Forja. Passaram cinco testes de aparência e animação, build de Pages, as duas interfaces em PT e EN e a verificação de dois gestos no combate sintético com Djinn. Sem mudanças de regras, saves ou publicação.
