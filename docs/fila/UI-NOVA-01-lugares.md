# UI-NOVA-01 | Onde fica cada coisa na interface nova

Análise de tudo que o jogo mostra e permite fazer hoje, com o lugar de cada
item na interface nova. Base: inventário das telas feito em 27/12/2026 e
conferência no código da branch do PR 2 (`4a04bd0`). A fila de entregas está em
[UI-NOVA-01](UI-NOVA-01.md).

## Como ler

- **Palco**: a luta, sempre visível. Nos interiores, mostra o lugar.
- **Mesa**: a área que troca de conteúdo ao lado do palco (embaixo, no celular).
- **Poste**: os seis objetos que trocam a mesa: Herói, Mapa, Equipamento,
  Grimório, Grupo e Diário.
- **Cinto**: retrato, vida, mana, stamina, XP, atalhos e ouro, sempre visível.
- **v1**: o protótipo avaliado por Lucas. ● tem · ◐ tem em parte · ○ falta.

## Regras para escolher o lugar

1. O que está sempre visível hoje continua sempre visível.
2. Nenhuma ação fica a mais toques de distância do que hoje. A exceção é
   trocar entre assuntos que hoje têm aba própria (consumíveis e conquistas),
   que ficam a um toque a mais dentro do objeto. A aba aberta por último é
   lembrada, para o caminho repetido continuar com um toque.
3. O que hoje só aparece com o mouse em cima ganha um toque equivalente.
4. Gestos continuam: arrastar, roda, pinça, tocar duas vezes, Esc.
5. Os nomes são os do jogo: stamina, peças, Equipamento.
6. Vida, mana, fúria, stamina, raridade e elementos não mudam de cor com o bioma.

## 1. Sempre visível

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Ouro e "+ouro" ao ganhar | Cinto, à direita. O "+ouro" sobe da bolsa | ◐ sem o "+ouro" |
| Nível, pontos livres (+N) | Cinto, no retrato. O +N se repete no objeto Herói | ◐ |
| XP atual / necessária e "+XP" | Cinto, barra com números junto de vida e mana | ◐ barra sem números |
| Stamina atual / máxima | Cinto, barra com números, também no celular | ◐ sem número no celular |
| Tocar no nível abre a ficha | Retrato ou objeto Herói | ● |
| Engrenagem das Configurações | Canto superior direito do palco | ○ |
| Nome do jogo, versão, perfil do sandbox | Nome e versão no topo das Configurações. No sandbox, uma etiqueta fixa ao lado do nome do lugar | ○ |
| Pausar e continuar | Barra na base do palco | ● |
| 4 velocidades (3 em tela estreita) e setas para menores e maiores | Barra na base do palco | ◐ só 1×, 2× e 4× |
| Duração da stamina em cada velocidade, ∞, aviso de baixa | Embaixo de cada número da velocidade | ○ |
| Velocidade recomendada, ativa e a que volta após a pausa | Marca no próprio botão; a recomendada também em texto ao tocar | ◐ só a ativa |
| Pular, cargas atuais/máximas e recarga | Fim da mesma barra, com bloqueio nas mesmas condições | ◐ sem máximo nem recarga |
| 8 abas | 6 objetos no poste. Batalha vira o palco; Consumíveis entra em Equipamento; Missões e Conquistas entram no Diário | ◐ 5 objetos |
| Número de missões ativas | No objeto Diário e na aba Missões | ○ |
| Tocar na aba aberta volta ao topo | Tocar no objeto aberto volta ao topo da mesa | ○ |
| Aba que falhou ao carregar: aviso e Recarregar | Na mesa. O palco continua rodando | ○ |

### Mini player

O palco já mostra tudo o que ele mostrava, em tamanho normal e em qualquer tela.

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Vida dos dois, mana, fúria, estados, golpes, resultado | Palco e cinto | ◐ sem estados |
| Gavetas de Itens e Magias | Cinto, sempre abertas | ● |
| Histórico próprio | Histórico do palco, aberto por cima de qualquer objeto | ○ |
| Lugar atual, ouro e contagem quando está num interior | Palco: nome do lugar e contagem. Cinto: ouro | ○ |
| Ir para a Batalha, que pausa a saída automática | Botão "Voltar ao mercado" (ou torre, casa) no palco, que pausa a contagem | ○ |
| Abrir, fechar, recolher, redimensionar | **Deixam de existir.** Confirmar com Lucas (pendência 1) | — |

### Avisos

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| 9 tipos: nível, item, baú encontrado, baú aberto, material, chefe, areia ou créditos, missão, conquista | Canto esquerdo do palco, abaixo do nome do lugar. No celular, faixa sobre o topo da mesa | ◐ só texto curto |
| Cor da raridade, 5 s, barra de tempo, pausa com o mouse, fila "+N" | No próprio aviso. No toque, segurar também pausa | ○ |
| Equipar direto, ir para a tela, ignorar | Botões no aviso. "Nível" ganha "Distribuir", que abre Herói | ○ |
| Avisos guardados durante um interior | Mesma regra enquanto a mesa mostra o interior | ○ |

## 2. Palco: a batalha

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Nome do lugar por bioma | Alto do palco, à esquerda | ● |
| Até 3 seguidores do grupo | Atrás do herói, no chão da cena | ○ |
| Herói: nome, nível, vida, mana e regeneração | Cinto. A regeneração fica ao lado do número da mana | ◐ sem regeneração |
| Estados e efeitos do herói, com turnos ou combates | Fileira sobre o herói. Tocar mostra nome e detalhe | ○ |
| Inimigo: nome, nível, vida, fúria | Placa sobre o inimigo | ● |
| Raridade, Dourado, Predador, BOSS, Furioso | Linha na placa, na cor da raridade | ○ |
| Estados, sangramento e enfraquecimento do inimigo | Fileira sob a placa | ○ |
| Pontos do combo | Sobre quem ataca | ○ |
| Dano, cura, crítico, MISS, bloqueio, ícone do efeito | Números que sobem de quem recebeu | ◐ sem MISS e bloqueio |
| Alerta de vida baixa | Retrato e barra de vida | ○ |
| Vitória ou derrota e barra até a próxima luta | Palavra curta no palco. A barra acompanha a caminhada do herói até o próximo inimigo | ◐ só a caminhada |

### Atalhos e uso automático

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| 4 itens e 6 magias: usar | Cinto | ● |
| Ícone, raridade, recarga, custo de mana, mana insuficiente, Auto, vazio, quantidade | No próprio atalho | ◐ sem raridade, custo e falta de mana |
| Nome e detalhe ao passar o mouse | Mouse em cima ou toque longo | ○ |
| Uso automático de itens: ligar, limite 25, 35, 50 ou 70%, início da luta, só manual | Botão "Auto" no cinto abre a mesa, em Itens | ○ |
| Uso automático de magias: ligar, cura abaixo de 50 a 100% | Mesmo botão, em Magias | ○ |
| Mesmo ajuste dentro de Magias e Consumíveis | Botão "Auto" no Grimório e nos Consumíveis, para o mesmo lugar | ○ |

### Histórico

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Combate: golpes, magias, críticos, erros, bloqueios | Botão Histórico no canto direito do palco. No computador começa aberto, como hoje. No celular cobre o palco e fecha com um toque | ◐ estava no Diário |
| Mortes: últimas 8 e marca de não vista | Aba Mortes do Histórico. A marca aparece no botão | ○ |
| Inimigo: comportamento, estados, 16 atributos base e atual | Aba Inimigo do Histórico. Tocar na placa abre direto nela | ○ |
| Recolher | O mesmo botão | ○ |

## 3. Herói

Hoje os atributos ficam ao lado da arena, na aba Batalha. No protótipo eles só
abriam pelo retrato, e Lucas achou escondido. Agora Herói é um objeto do poste,
ao lado do Mapa, com o número de pontos livres.

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Nome, título equipado, nível, ouro | Topo de Herói | ◐ sem título |
| ATQ, DEF, VEL | Logo abaixo do nome | ● |
| Origem de cada valor: base, grupo, equipamento, armas, efeitos | Tocar no valor abre a conta na própria linha. O mouse em cima continua | ○ |
| 7 atributos, o que dão, somar ponto | Aba Atributos, aberta por padrão. Os 7 cabem sem rolar | ◐ rolava |
| Recuperar ponto, custo em ouro ou crédito | Botão − em cada linha e o custo no topo da lista | ○ |
| Distribuição pronta: combate, explorador, mago, equilibrada | Rodapé da lista | ○ |
| Estatísticas em 5 grupos, Base e Total, bônus do nível | Aba Estatísticas | ○ |

## 4. Mapa

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Peças colocadas | Barra sobre o mapa | ○ |
| Ir para casa | Barra sobre o mapa | ○ |
| Câmera seguindo ou livre, com o tempo para voltar a seguir | Barra sobre o mapa, um botão com os dois estados e a linha de tempo | ◐ só Centralizar |
| Afastar, aproximar e % | Barra sobre o mapa. Limites de 30 a 250% | ○ |
| Zoom na roda do mouse | Igual | ○ |
| Zoom com dois dedos, no ponto da pinça | Igual | ○ |
| Zoom que se ajusta sozinho ao tamanho da trilha quando segue | Igual | ○ |
| Arrastar o mapa | Igual. Clique e arraste não se confundem | ● |
| Exploração Manual, Mover ou Automático | Abaixo do mapa, três opções à vista em vez de um botão que alterna | ◐ só ligado ou desligado |
| Limite de nível da peça, até sem limite, com nível resultante | Ao lado do modo. No celular, abre ao tocar no valor | ○ |
| Terreno, nível, conteúdo, visitado, neblina, avistados ao longe, jogador, destino, seleção | No mapa | ◐ sem neblina |
| Cor do nível conforme a diferença para o herói | No nível da peça e na lista de inimigos | ◐ |
| Alvos das missões, área de extermínio, dificuldade | No mapa | ○ |
| Exploradores do grupo, na cor da vaga | No mapa | ○ |
| Paredes, eventos e resgates da masmorra | No mapa | ○ |
| Tocar seleciona; tocar de novo define o destino | Igual | ◐ só pelo botão |
| Ficha da peça: estado, tipo, posição, nível, diferença, furioso, predador, alvo, raridade, inimigo com vida, ataque, defesa e comportamento, texto do lugar | Painel sobre a base do mapa, que não empurra o deck | ◐ tipo e nível |
| Ir, Teleportar | No mesmo painel | ◐ só Ir |
| Escolha de torre: origem, destinos com posição, quantas há, cancelar | Faixa no topo do mapa, com os destinos acesos | ○ |
| Normalizar peça: escolher no mapa ou no deck, cancelar | Mesma faixa | ○ |
| Inimigos próximos: total, não explorados, nome, raridade, nível, vida, ataque, defesa, posição, furioso, caçada, explorado; tocar vai até ele | Lista à direita do mapa em telas grandes. Nas menores, botão com o total que abre a lista sobre o mapa | ○ |
| Recolher a lista | O mesmo botão | ○ |

### Deck

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Quantidade, limite e tempo da próxima peça | Linha acima das peças, com a barra | ○ |
| Nível, caminhos e conteúdo (inimigo ou tesouro) | Em cada peça | ◐ sem conteúdo |
| **Clicar e arrastar a peça até o mapa** | Igual, com mouse ou dedo. As casas onde cabe acendem; a casa sob a peça fica verde ou vermelha; soltar fora devolve a peça. Perto da borda, o mapa anda | ○ |
| Tocar na peça e depois na casa | Igual | ● |
| Espaço entre as peças | Peças retas, sem sobreposição e com pelo menos 10 px entre elas (8 no celular). Com muitas peças (o limite vai a 16), a fileira rola para o lado | ○ sobrepostas |
| Vagas vazias | Contorno no lugar da peça | ○ |

## 5. Equipamento

Um objeto com quatro abas: **Mochila, Armas e forja, Consumíveis, Baús**.

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| 6 peças do corpo, 3 acessórios, as mãos | Em volta do herói, no alto da Mochila | ◐ 7 espaços |
| Vagas usadas e totais, comprar 6 vagas | Cabeçalho da grade de itens | ◐ sem comprar |
| Soma dos bônus | Linha que abre abaixo do herói | ○ |
| Item: nome, raridade, nível, comparação, preço, conjunto, mochila cheia | Ficha abaixo da grade. Em telas altas, sempre à vista | ◐ |
| Equipar, retirar, descartar | Na ficha do item. Arrastar o item até o espaço também equipa (novo) | ◐ só equipar |
| Otimizar | Cabeçalho da Mochila | ○ |
| Auto-venda: ligar, raridades, nível máximo, vender com a mochila cheia | Botão no cabeçalho da Mochila, que mostra se está ligada | ○ |
| Vender em lote, só no Mercado: marcar, total, confirmar, cancelar | Mochila, com o botão Vender aceso no Mercado. O palco continua mostrando o mercador | ○ |
| 6 armas: grau, nível, XP, efeito; estoque de aço por grau; armas em uso | Armas e forja | ○ |
| Escolher a mão, prévia, equipar, detalhes, mão ocupada | Armas e forja, na arma escolhida | ○ |
| Forjar: custo, novo nível máximo, aço superior, confirmar | Armas e forja, na arma escolhida | ○ |
| Consumíveis: quantidade e limite, nível, efeito, duração, recarga | Consumíveis | ◐ |
| Usar, atribuir atalho, buscar, filtrar por efeito e raridade | Consumíveis. Arrastar até o cinto também atribui (novo) | ◐ só usar |
| Baús: nível, raridade, quantidade, grau de aço | Baús | ◐ |
| Abrir tocando ou arrastando, progresso, tempo, cancelar, próximo automático | Baús | ◐ abre na hora |

## 6. Grimório

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Areia, ganho por segundo | Topo de Palavras | ◐ sem o ganho |
| Gerar fragmento: custo, créditos grátis, resultado, fragmento garantido | Topo de Palavras | ○ |
| 24 palavras: aprendidas, em descoberta (nome parcial, progresso), desconhecidas | Palavras | ◐ 14 palavras |
| Escolher 2 palavras quaisquer, trocar, remover | Palavras. O protótipo só aceitava elemento com forma; o jogo aceita qualquer par | ◐ |
| Prévia: raridade, efeito, mana, recarga, custo, quanto falta; criar; ver magias | Ao lado das palavras; no celular, preso à base da mesa | ◐ |
| Mana e 6 atalhos com custo, recarga e Auto; atribuir, remover | Aba Magias, usando o próprio cinto como destino | ○ |
| Buscar, filtrar, limpar; cada magia com valores e atalho | Aba Magias | ○ |
| Prisma dos 12 elementos, em desenho e tabela | Aba Elementos | ○ |

## 7. Grupo

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Bônus dos seguidores | Topo de Grupo | ◐ |
| 3 vagas com nome, nível e modo; Seguir ou Explorar | Em volta da fogueira | ◐ sem nível |
| Colocar, trocar e retirar, arrastando ou tocando; Esc ou tocar fora cancela | Igual | ○ |
| Desfazer (até 20) | Junto das vagas | ○ |
| Reserva: classe, nível, melhor bônus | Abaixo da fogueira | ◐ |
| Ficha do membro: raça, classe, nível, atributos, magias, posição, vitórias, derrotas, recompensa | Abre sobre a mesa | ○ |
| Resgatados: Chamar ou Recusar | Topo de Grupo, quando houver. O número aparece no objeto Grupo | ○ |
| Exploradores em campo e log de até 40 lutas | Seção Exploração | ○ |
| Pets (em breve) e Amigos (código desligado) | Fim de Grupo, como hoje | ○ |

## 8. Diário

Cinco abas: **Missões, Conquistas, Estatísticas, Títulos, Loja**.

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Missões em andamento, concluídas e falhas | Missões, em três grupos | ◐ só em andamento |
| Tipo, dificuldade, nível, descrição, posição, progresso, outro bioma, recompensas | Em cada missão. A posição ganha "Ver no mapa" (novo) | ◐ |
| Total, pontos disponíveis, total ganho | Topo de Conquistas e da Loja | ◐ |
| Conquistas: categoria, pontos, título que libera, progresso, secretas; filtros | Conquistas | ◐ |
| 21 contadores por Jornada, Existência ou Histórico | Estatísticas | ○ |
| Usar ou remover título | Títulos. O título em uso, em Herói, também leva até aqui | ○ |
| Cores do herói: prévia, preço, comprar com confirmação e saldo, usar | Loja | ○ |

## 9. Interiores

O lugar toma o palco. As escolhas ficam na mesa. O jogador pode abrir outro
objeto e voltar por um botão no palco, como hoje pode trocar de aba.

| Hoje | Palco | Mesa | v1 |
| --- | --- | --- | --- |
| Contagem para sair e pausa ao tocar, rolar ou focar | Contagem | A mesma contagem, com o estado | ○ |
| Casa: voltar, nova jornada, o que se perde | Casa | Botões e explicação | ○ |
| Casa após derrota: quem derrotou, raridade, nível, 12 registros, contagem, começar já | Casa | Resumo e registros | ○ |
| Casa com mapa bloqueado | Casa | Motivo e contagem | ○ |
| Mercado: nível do mercado; consumíveis, equipamentos, areia, créditos; raridade, nível e efeito de cada oferta; preço, desconto, quanto falta, comprado, bolsa cheia; ouro da venda automática; vender | Mercador | Ofertas por grupo, Vender itens, Voltar | ◐ |
| Mercado de peças: deck, forma, nível, saídas, direções, preço | Mercadora | Ofertas | ○ |
| Torre Azul: torres ativas, nível, posição, rota, sair, escolher torre | Portal | Rota e botões. Escolher abre o Mapa | ○ |
| Torre Vermelha: aura, entrar, voltar; masmorra selada | Portão | Texto e botões | ○ |
| Torre Vermelha conquistada: recompensas, item perdido | Portão fechado | Lista de recompensas | ○ |
| Torre Branca: vigiada ou aberta, destino, aviso, enfrentar, subir, descer, sair | Portal | Texto e botões | ○ |
| Prova do Guardião: regra, dano por flor, tempo, 3 flores, Defender, Continuar, resultado | Guardião grande e as flores | Regra, tempo e botão. Bloqueia o resto, como hoje | ○ |

## 10. Configurações

Abrem na mesa, pela engrenagem do palco. A luta continua, como hoje.

| Hoje | Lugar novo | v1 |
| --- | --- | --- |
| Tema claro ou escuro | Configurações. Como combina com o bioma: pendência 2 | ○ |
| PT ou EN, avisos | Configurações | ○ |
| E-mail, situação da nuvem, salvar, atualizar, conflito, importar, restaurar, senha, sair, ir para o login | Configurações, seção Conta. Uma marca na engrenagem avisa conflito ou erro (novo) | ○ |
| Resetar progresso, digitando RESTART | Fim das Configurações, com a mesma confirmação | ○ |
| Sandbox e ferramentas DEV | Fim das Configurações, com as mesmas permissões | ○ |

## 11. Telas que interrompem o jogo

Continuam como diálogos por cima de tudo, com o material do bioma. Nenhuma
regra muda. Todas faltam na v1.

- Entrada: entrar, criar conta, recuperar e trocar senha, Jogar local.
- Progresso offline: tempo, progresso, usar, descartar, tentar de novo.
- Sincronização, conflito de save e sessão que mudou.
- Importar progresso local: comparação, conta, confirmação de titularidade.
- Recuperação de save: motivo, tentar, baixar cópia, voltar ao backup.

## 12. O que não estava no inventário e foi achado no código

- Zoom pela roda do mouse e por pinça, e zoom automático ao seguir o herói.
- Câmera livre que volta a seguir depois de 5 s, com barra de tempo.
- Arrastar baú até a vaga de abertura.
- Esc e toque fora cancelam a escolha no Grupo; desfazer guarda 20 passos.
- Nome parcial da palavra em descoberta.
- Aviso e botão Recarregar quando uma aba não carrega.
- Movimento reduzido do sistema: sem animação de cenário, golpes ou contagem.
- Celular deitado: histórico em janela e arena compacta.
- Nenhuma tecla aciona os atalhos de itens e magias, apesar dos rótulos [1], [2].

## Pendências

Sem lugar definido até a resposta de Lucas. As recomendações serão usadas nos
protótipos, porque são fáceis de trocar.

1. **Controles do mini player.** Abrir, fechar, recolher e redimensionar somem
   junto com ele, porque o palco fica sempre visível. Recomendação: remover.
2. **Claro e escuro.** Recomendação: virar dia e noite de cada bioma, para a
   escolha continuar existindo.
3. **Celular deitado.** Precisa de desenho próprio. Recomendação: palco à
   esquerda, mesa à direita e cinto baixo, como no computador.
4. **Teclas dos atalhos de itens e magias.** Não funcionam hoje. Recomendação: tirar os números dos
   rótulos agora e tratar teclado como pedido à parte.
