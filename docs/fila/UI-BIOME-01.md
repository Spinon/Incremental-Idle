# [DEV] UI-BIOME-01 | Interface por bioma

Estado: base implementada em DEV, sem mudança visual. Temas aguardam a ART.

Prioridade sugerida: normal

Depende de: proposta da frente Visual para os temas (materiais, ornamentos,
fundo e cor de destaque) e aprovação de Lucas.

Pedido de Lucas (27/12/2026): a interface muda com o bioma em que o jogador está.

## Base pronta

- O jogo escreve o bioma do andar aberto em `data-ui-biome`, no elemento raiz
  da página. Vale para todas as abas, interiores, masmorras e diálogos.
- Subir ou descer pela Torre Branca, recarregar e voltar à Floresta na derrota
  atualizam o valor. Antes do login ou sem valor, vale a Floresta.
- A prévia do progresso offline não troca a interface antes de ser aceita.
- Hoje nenhum estilo usa esse valor, então os dois biomas têm a mesma interface.

## Como criar um tema

Em [game-shell.css](../../src/game-shell.css), depois dos blocos `:root` e
`:root.dark`, redefinir só o que muda:

```css
:root[data-ui-biome=desert] { --ii-gold: ...; }
:root.dark[data-ui-biome=desert] { --ii-gold: ...; }
```

| Variável | Uso |
| --- | --- |
| `--ii-bg`, `--ii-panel`, `--ii-surface` | Fundo da página, painéis e áreas internas |
| `--ii-line` | Bordas e divisórias |
| `--ii-text`, `--ii-muted` | Textos |
| `--ii-gold` | Destaque, títulos e seleção |

## O que não muda com o bioma

- Posição, tamanho e ordem dos botões.
- Cores com significado: vida, mana, fúria, stamina, raridade, elementos,
  confirmação (`--ii-mint`) e erro.

## Pendências

- Definir e aprovar os temas.
- Várias molduras e fundos ainda têm cor fixa no CSS, por exemplo a arena, os
  botões dourados e a navegação. Trocar por variável só o que o tema aprovado
  pedir, sem alterar a Floresta.
- Conferir contraste no claro e no escuro, em PT e EN, no celular e no desktop.

## Evidência

`node tests/sandbox.mjs testBiome`: Floresta, Deserto, recarga, derrota e
prioridade de um tema de teste no claro e no escuro.
