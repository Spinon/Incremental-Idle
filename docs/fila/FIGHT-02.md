# [DEV] FIGHT-02 | Prova do Guardião

Estado: integrado na DEV como parte de [WHITE-01](WHITE-01.md). Lucas aprovou o
Vigia do Outono e as esferas na [interface nova](UI-NOVA-DEV.md) em 28/12/2026.
A Clássica mantém a arte anterior. Regras e balanceamento preservados.

Pedido de Lucas (27/12/2026): fazer a prova com espaços de sprite no lugar de
esferas fixas. Ele fará a arte do Guardião da Floresta e dos alvos. Os números
abaixo são da DEV, para ele testar e ajustar.

## Regras

- **Quando:** o Guardião anuncia um golpe ao chegar a 60% e a 30% da vida. Se
  um ataque passar pelos dois limites de uma vez, há uma prova só.
- **O que fazer:** quebrar 3 alvos em 5 segundos. Cada alvo que sobra tira 20%
  da vida máxima. Errar tudo tira 60% e mata um herói já ferido.
- **Golpe final:** se sobrar alvo, o Guardião completa o golpe na tela, em 1,6 s,
  e só então o dano entra. Decisão da coordenação, que Lucas pode mudar.
- **Tempo real:** a prova dura o mesmo em qualquer velocidade. O combate, o
  mapa e os recursos param enquanto ela está aberta.
- **Sem surpresa:** a contagem só começa em **Defender**. Sair da janela, trocar
  de aba ou recarregar pausa a prova, esconde os alvos e guarda o tempo.
- **Controles:** mouse, toque ou teclado. No teclado, o foco vai sozinho ao
  próximo alvo; Enter ou Espaço quebra.
- **Pular combate:** para no golpe e continua depois dele, sem gastar outra carga.
- **Ausência:** o progresso offline não joga nem pune a prova. A luta segue sem
  o golpe. Se o Guardião ainda estiver vivo na volta, ele anuncia de novo.

## Onde mudar

- Vida, alvos, tempo e dano: `TRIALS` em
  [trial.ts](../../src/modules/fight/trial.ts). Outro chefe entra pelo id.
- Tela: [GuardianTrial.tsx](../../src/components/GuardianTrial.tsx).
- Arte: [nomes e formatos dos arquivos](../../src/assets/sprites/README.md).

## Pendências

- Ajuste dos números depois do teste de Lucas.
- Som e aparelho físico.
- Fechar o jogo durante a luta evita o golpe. Decidir se isso incomoda.

## Evidência

- [Regras e validação do save](../../tests/trial.mjs), em `npm test`.
- `node tests/sandbox.mjs testGuardianTrial`: mouse, teclado, pausa, recarga,
  erro, velocidade 3×, pular e offline.
- Chromium em 1280 px, 390 px e 844 × 390, com a arte final.

Para testar: `npm run dev`, **Jogar local**, **Configurações**,
**DEV · Nova jornada**, **Torre Branca** e **Enfrentar**.
