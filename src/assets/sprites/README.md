# Espaços de sprite

O Guardião da Floresta e a flor de clique já têm arte. Origem: frente Editor 2D,
27/12/2026, aprovada por Lucas. Para trocar, substitua o arquivo.

Salve um PNG aqui com o nome da tabela e ele substitui o placeholder. Não é
preciso mudar código. Enquanto o arquivo não existe, o jogo mostra o provisório.

## Animações de cada personagem

Definido por Lucas em 27/12/2026:

| Personagem | Animações |
| --- | --- |
| Herói (jogador) | Parado, ataque e caminhar |
| Inimigos | Parado e ataque |
| Super chefe, como o Guardião | Parado, ataque e ultimate (`-cast` prepara, `-strike` acerta) |

Só o herói caminha, para ir até o próximo inimigo. O herói ainda não usa os
arquivos desta pasta: a arte dele e o caminhar entram por
[UI-ART-02](../../../docs/fila/UI-ART-02.md).

## Arquivos

**Formato:** uma linha horizontal de quadros quadrados, sem espaço entre eles e
com fundo transparente. O jogo conta os quadros pela largura: 512 × 128 são
4 quadros de 128 × 128. Uma imagem quadrada é uma arte parada.

| Arquivo | O que é | Quadro sugerido | Na tela | Ritmo |
| --- | --- | --- | --- | --- |
| `white_guardian-idle.png` | Guardião parado na arena | 128 × 128 | 103 px | Repete, 120 ms por quadro |
| `white_guardian-attack.png` | Guardião atacando na arena | 128 × 128 | 103 px | Uma vez, em 2 s na velocidade 1× |
| `white_guardian-cast.png` | Guardião preparando o golpe, na tela da prova | 256 × 256 | até 256 px | Repete, 120 ms por quadro |
| `white_guardian-strike.png` | Golpe final, quando sobram alvos | 256 × 256 | até 256 px | Uma vez, em 1,6 s |
| `trial_target-idle.png` | Alvo a quebrar | 160 × 160 ou 80 × 80 | 80 px | Repete, 120 ms por quadro |
| `trial_target-break.png` | Alvo quebrando | igual ao alvo | 80 px | Uma vez, em 400 ms |

- Na arena, o Guardião fica à direita e olha para a esquerda. Desenhe já virado.
  Os pés ficam na base do quadro.
- Sem `-attack`, a arena usa `-idle`. Sem `-strike`, a prova usa `-cast`.
- O alvo pode ter qualquer forma. A área de toque é um círculo de 80 px.
- Com movimento reduzido no sistema, o jogo mostra só o primeiro quadro.
- Os inimigos do Deserto que ainda usam emoji seguem a mesma regra:
  `<id>-idle.png` e `<id>-attack.png`, com os ids de `src/data/monsters.ts`.
