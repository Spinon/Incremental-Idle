# [DEV] UI-ART-02 | Herói modular

**Estado** · Integração parcial autorizada em 29/12/2026. A Batedora a 45° substitui o personagem provisório. A montagem dinâmica por equipamento e as outras direções continuam pendentes.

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
