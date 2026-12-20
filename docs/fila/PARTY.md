# [DEV] PARTY | Grupo, exploração e missões

Escopo local em `codex/ii-modular`. Sem mudança de esquema no banco,
integração de arte ou alteração dos bônus dos seguidores.

## Regras

- [Formação](../../src/modules/party/roster.ts): validar o membro, o tipo
  aceito e a vaga antes da troca. Uma única vaga por membro. Ativar a
  exploração ou ocupar uma vaga nesse modo ancora o membro no herói.
  Repetir a escolha atual não reinicia a patrulha.
- [Movimento](../../src/store/mapStore.ts): publicar depois de confirmar
  a mudança de posição. Passo, saída de interior e teleporte podem concluir
  escolta e entrega fora da dungeon. Trocar de mapa reposiciona exploradores,
  sem simular chegada. Entrar e retornar da dungeon por vitória ou bloqueio
  preserva as missões externas. Derrota e reinício de jornada (manual ou
  por falta de encaixes) falham **todas** as ativas, inclusive coletas.
- [Exploração](../../src/modules/party/exploration.ts): a vitória do herói
  com o jogo ainda na cena de mapa permite até três passos por explorador.
  Conexões de WORLD e caminhos já explorados. Sem combate contra o alvo
  do herói, resgates, chefes ou caçadas. Sem alvo válido, patrulha.
  O [adaptador](../../src/store/partyStore.ts) calcula o grupo antes de
  entregar prêmios, registra XP efetivo, ouro e item aceito no inventário.
  Últimas 40 lutas e até oito ofertas de recrutamento. O horário do registro
  não participa do sorteio.
- [Missões](../../src/modules/party/quests.ts): chegada e abate são eventos
  separados. A coleta funciona dentro da dungeon; o extermínio e a caçada
  usam coordenadas externas. Exigir posição e espécie na caçada e conferir
  o ID se presente. Uma vitória não pode pagar duas caçadas. Liberar a
  reserva e os dados de caçada do tile após concluir.
- [Geração](../../src/formulas/quests.ts): o sorteio de WORLD determina
  tipo, alvo, texto PT/EN e prêmios, incluindo IDs de itens e consumíveis.
  Não sortear caçadas sobre outras reservas ou espaços especiais já avistados.
- Save v2: `partyRng` opcional nos saves antigos, independente de WORLD
  e FIGHT. Inicializar o grupo depois da verificação de conta, dentro da
  prévia se existir, antes de simular. A configuração inicial intocada
  não cria por si só um conflito. Comparar formação ativa, exploradores,
  ofertas e progresso das missões mesmo se os horários coincidirem.

## Reprodução

- `node scripts/inspect-party.mjs explore 42 6 12`: modo, seed, vitórias do
  herói, nível do herói. Use `patrol` para inspecionar rotas sem combate.
  Simulação sintética sem acesso às contas.
- `node --test tests/party.mjs tests/party-exploration.mjs`: 15 testes de
  regras, geração das seis modalidades, legado, rotas e reprodutibilidade.
- `node tests/sandbox.mjs testPartyMovement testPartyJourney testPartyReplay testPartyOffline testPartyConflict`:
  Chromium, API simulada. Sete formas de chegada, caçada, torre, reinício,
  45 combates reproduzidos, prévia em save antigo e conflito por sorteio.
- Regressão de conta e slot em serviços locais isolados:
  `tests/supabase-local/test.ps1 -Suite browser`. Build de Pages com
  o aviso de tamanho já registrado em PERF-02.

## Extensão

Para adicionar um objetivo, estenda a união em `src/types/quest.ts`, o
gerador e a regra de evento. Defina se depende do mapa. Teste a repetição
do evento, a troca de mapa e o texto PT/EN. Mantenha o pagamento único em
`questStore`. Para um novo companheiro, defina quais vagas o aceitam e
teste sua exploração com seed fixa, sem chamar stores no motor.
A equivalência de uma jornada completa e o Worker seguem em GAME-01 e OFFLINE-01.
