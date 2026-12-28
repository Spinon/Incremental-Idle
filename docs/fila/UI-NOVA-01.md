# [DEV] UI-NOVA-01 | Interface nova, com palco e mesa

Estado: Em andamento, na análise e nos protótipos. Integração no jogo aguarda
autorização de Lucas, entrega por entrega.

Prioridade sugerida: alta

Depende de: [UI-BIOME-01](UI-BIOME-01.md) para o bioma na interface e da
proposta ART-020 (repositório de arte, `previas/ART-020-v1-overhaul`).

## Pedido de Lucas (27/12/2026)

- Gostou do layout novo e da interface mudando com o bioma.
- Não quer perda de informação nem de funcionalidade. Exemplos dele: clicar e
  arrastar peças no mapa, espaço entre as peças do deck, controles do mapa como
  o zoom.
- Atributos estavam escondidos. O objeto se chama Equipamento, com mochila,
  forja e o resto que já existe.
- Quer uma animação de caminhar até o próximo inimigo e o fundo do Deserto. Só o jogador caminha. Inimigos têm parado e ataque; o super boss também tem o ultimate.
- Ordem: entender tudo, achar o melhor lugar, pôr na fila e seguir devagar, com
  protótipo cada vez mais com cara do jogo.

## Lugar de cada item

[UI-NOVA-01-lugares.md](UI-NOVA-01-lugares.md) é a lista de conferência. Uma
entrega só termina quando as linhas dela estiverem ● e testadas.

## Fila

Cada entrega segue o mesmo caminho: protótipo → Lucas avalia → integração
autorizada → teste em PT e EN, computador e celular. As letras são a ordem, menos Y, que entra junto com a primeira.
Estados: A fazer, Protótipo, Aguarda Lucas, Aprovada, Integrada.

| Item | Entrega | Pronto quando | Estado |
| --- | --- | --- | --- |
| A | **Deck**: arrastar com mouse e dedo, tocar, espaço entre peças, contagem, limite, tempo, conteúdo, vagas vazias | Uma peça entra no mapa pelos dois jeitos; soltar em casa inválida devolve; 16 peças continuam legíveis e separadas, e também acima do limite, que o Mercado de peças deixa passar | Aguarda Lucas |
| B | **Controles do mapa**: casa, seguir ou livre, zoom por botão, roda e pinça, peças colocadas | Todos os gestos de hoje funcionam; a câmera volta a seguir em 5 s | Aguarda Lucas |
| C | **Exploração automática**: três modos e limite de nível | Os modos e o limite dão o mesmo resultado de hoje | Aguarda Lucas |
| D | **Peça escolhida e inimigos próximos**: ficha completa, Ir, tocar de novo, lista | Nenhum dado da ficha ou da lista atual falta | Aguarda Lucas |
| E | **Marcas do mapa**: neblina, missões, exploradores, masmorra, escolha de torre, normalizar | Cada marca de hoje aparece e tem legenda por toque | Aguarda Lucas, com a masmorra (feita em S) |
| F | **Herói**: objeto no poste, pontos à vista, atributos, recuperar, distribuição pronta, estatísticas, origem dos valores | Os 7 atributos cabem sem rolar a 1366 × 768 e 390 × 844 | Aguarda Lucas |
| G | **Barra de batalha**: velocidades, setas, duração da stamina, recomendada, cargas do Pular | Mesmos bloqueios e números de hoje | Aguarda Lucas |
| H | **Leitura da luta**: estados, efeitos, raridade, combo, MISS, bloqueio, seguidores, vida baixa, resultado | Cada estado mostra nome e turnos por mouse e por toque | Aguarda Lucas |
| I | **Histórico no palco**: Combate, Mortes, Inimigo | Abre com qualquer objeto na mesa | Aguarda Lucas |
| J | **Cinto e uso automático**: XP e stamina com número, "+ouro" e "+XP" que sobem, custo, raridade, falta de mana, ajuste por atalho | Todos os limites de hoje podem ser escolhidos | Aguarda Lucas |
| K | **Equipamento · Mochila**: 11 espaços, ficha do item, otimizar, vagas, descartar, auto-venda, venda em lote | Venda em lote só funciona no Mercado | Aguarda Lucas |
| L | **Equipamento · Armas e forja** | Trocar de mão, duas mãos, forjar e cancelar | Aguarda Lucas |
| M | **Equipamento · Consumíveis e Baús** | Atribuir atalho, filtros, abrir por toque e arraste, cancelar | Aguarda Lucas |
| N | **Grimório · Palavras**: 24 palavras, qualquer par, fragmentos | Prévia igual à do jogo para o mesmo par | Aguarda Lucas |
| O | **Grimório · Magias e Elementos** | Atribuir, remover, filtrar, prisma dos 12 elementos | Aguarda Lucas |
| P | **Grupo**: arrastar, tocar, desfazer, reserva, ficha, resgatados, exploração, Pets e Amigos | Arrastar e tocar dão o mesmo resultado | Aguarda Lucas |
| Q | **Diário**: missões, conquistas, estatísticas, títulos, loja | Os 21 contadores e a compra com saldo | Aguarda Lucas |
| R | **Interiores**: casa e mercados | Contagem pausa e volta como hoje | Aguarda Lucas |
| S | **Interiores**: torres, masmorra e Prova do Guardião | Percurso completo, com vitória e derrota | Aguarda Lucas |
| T | **Avisos**: tipos, fila, tempo, ações | Equipar e ir para a tela pelo aviso | A fazer |
| U | **Configurações e diálogos**: tema, idioma, conta, entrada, offline, conflito, recuperação | Nenhuma regra de save muda | A fazer |
| V | **Temas**: Floresta e Deserto, claro e escuro, com o cenário novo do Deserto | Contraste conferido nos quatro casos | A fazer |
| W | **Caminhada do jogador até o próximo inimigo** | Só o jogador caminha. Inimigos têm parado e ataque; o super boss também tem o ultimate. Depende da animação da ART; sem ela, o herói desliza com o cenário. Não atrasa a luta | A fazer |
| X | **Telas**: celular deitado, tablet, tela grande, movimento reduzido, teclado | Fluxos de [UX-01](UX-01.md) repetidos | A fazer |
| Y | **Navegação**: seis objetos no poste, com Herói antes de Mapa (Lucas, 27/12/2026), números de missões e de resgatados, última aba lembrada, aviso com Recarregar | Tocar no objeto aberto volta ao topo; uma aba que falha não para a luta | Protótipo |

Primeiro protótipo da fase 2: A, B e C juntos, porque dividem a mesma tela e
são os exemplos que Lucas deu.

## Estado do desenho (27/12/2026, 23h de Brasília)

Lucas aprovou a integração direto no jogo, com a condição de trazer **tudo** o
que o jogo já tem. A integração é da conversa do jogo; o desenho das telas que
faltam segue no protótipo. O mini player continua até Lucas decidir.

Ordem de trabalho do desenho:

1. **Luta e celular** (pronto): Herói antes de Mapa; grupo inteiro no palco;
   pés de todos na linha do chão; Histórico na barra de batalha no celular;
   "Raio" no lugar de "Relâmpago"; engrenagem do uso automático nas magias;
   balão próprio no lugar da dica do navegador, também no toque.
2. **Grimório** (N e O, pronto): todas as magias liberadas, com busca e filtros.
3. **Equipamento** (K, L e M, pronto): mochila, armas e forja, consumíveis e baús.
4. **Grupo** (P, pronto): formação, reserva, resgatados, ficha e exploração.
5. **Diário** (Q, pronto): missões, conquistas, estatísticas, títulos e loja.
6. **Lugares** (R e S, pronto): Casa, mercados, torres, masmorra e Prova do Guardião.
7. **Demais telas**, uma por vez: T, U, V, X.

- **Desenhado e testado no protótipo**: A, B, C, D, E (sem masmorra), F, G, H,
  I, J, K, L, M, N, O e a troca de objetos de Y. Regras do jogo em `regras.js`, sem alteração.
- **Desenhado em parte, com dados de exemplo**: mercado de R.
- **Sem desenho**: S, T, U, X; claro e escuro de V; a casa de R; em Y, a
  última aba lembrada e o aviso com Recarregar.
- **Provisório**: W, até a animação da ART-012.

Medidas do palco, balão, temas por bioma e arquivos: `LEIA-ME.md` de
`previas/ART-020-v2-overhaul`, repositório de arte, branch
`claude/project-thread-x92r7b`.

## Limites para a integração

- O código da Batalha está em 899.771 de 900.000 bytes. O histórico, o ajuste
  automático e os interiores devem carregar sob demanda. Tirar o mini player
  abre espaço; medir antes e depois.
- Saves, balanceamento e regras não mudam. A interface nova chama as mesmas
  ações das stores.
- Entrar por partes: a interface atual continua funcionando até a nova cobrir a
  lista inteira. Definir na entrega A como as duas convivem na DEV.
- Reaproveitar `usePartyDrag` ou um gesto comum para deck, grupo, baús e atalhos.

## Pendências

As quatro do fim da [lista de lugares](UI-NOVA-01-lugares.md#pendências):
mini player, claro e escuro, celular deitado e teclado.

## Evidência

- Análise conferida no código em `4a04bd0`. Nenhum código do jogo foi alterado.
