# [DEV] TOOL-ART-01 | Editor de sprites e animação 2D

**Estado** · Proposta na DEV. Arquitetura modular e ordem dos pilotos aprovadas na ART em 20/12/2026. Implementação, escolha de tecnologia e validação pendentes.

**Prioridade sugerida** · Antes da produção de ART-008 a ART-012. Preservar a sequência de [FILA.md](../../FILA.md) até decisão da DEV.

**Referências** · [ART-019 no checkout de arte](../../../../../../Incremental-Idle/docs/fila-art/editor.md) e [UI-ART-02](UI-ART-02.md). Em outra estrutura de pastas, localizar ART-019 na fila ART. O primeiro piloto usa a spritesheet existente. O piloto de esqueleto usa peças provisórias e independe do herói final.

## Objetivo

Permitir que uma pessoa, o Codex ou um ChatGPT conectado à ferramenta criem, editem, inspecionem e exportem o mesmo projeto de animação 2D. A meta de 100% se mede pela cobertura das operações de autoria e verificação. A decisão artística permanece com o usuário.

## Comportamento proposto

- **Núcleo compartilhado** · Concentrar o estado, as operações, a avaliação das poses e a renderização em uma ferramenta independente. A interface visual, o terminal local e o conector para agentes devem consumir o mesmo catálogo versionado de operações. Cada operação deve informar argumentos, unidades, exemplos, efeitos, erros e forma de consultar o resultado.
- **Codex local** · Oferecer comandos não interativos com entrada e saída JSON, códigos de saída e caminhos das imagens geradas. Incluir ajuda e um guia curto para uma sessão nova descobrir os recursos e reproduzir o exemplo.
- **ChatGPT conectado** · Expor o mesmo catálogo por um adaptador de ferramentas, com MCP como opção a avaliar. Entregar imagens e pacotes acessíveis ao cliente. Restringir as operações ao projeto autorizado, sem oferecer terminal arbitrário. Validar a conexão em um cliente real antes de declarar suporte integral.
- **Sessão sem conexão ao editor** · Permitir intercâmbio de um pacote autocontido com projeto, peças, catálogo, revisão e prévias. Um chat com acesso aos arquivos pode propor um lote de alterações para o editor aplicar. Só há confirmação de execução após o retorno do editor. Esse fluxo assistido deve ser identificado separadamente.
- **Projeto** · JSON versionado, imagens transparentes com caminhos relativos, identificadores estáveis, hierarquia, pivôs, encaixes, peças alternativas, camadas por pose, ações, curvas e eventos. Declarar referência de escala, origem e eixos. Proposta de unidades em pixels locais, graus no sentido horário e milissegundos. Conservar os originais e salvar as prévias separadamente.
- **Revisões** · Consultar o estado antes de editar. Cada lote informa a revisão de origem e admite simulação. Aplicar o lote inteiro ou devolver o erro com operação, campo e motivo, preservando a revisão anterior. Permitir desfazer, refazer e salvar como variante. Recusar referências externas ao pacote, ciclos na hierarquia e escrita sobre uma revisão desatualizada.
- **Inspeção** · Consultar a pose avaliada em qualquer instante, posições de encaixe, limites e sobreposições. Renderizar PNG, prancha e prévia reproduzível em escala de jogo, com guias opcionais. Oferecer comparação visual entre revisões e relatório de validação. Distinguir medições geométricas de julgamento artístico.

## Ordem de entrega e testes por módulo

Todos os testes abaixo estão pendentes. Aplicar o mesmo roteiro pela interface, pelo Codex local e pelo ChatGPT conectado. Registrar os resultados separadamente por canal.

| Etapa | Operações esperadas | Teste de referência |
| --- | --- | --- |
| 1 · Núcleo | Descobrir e ativar módulos, criar projeto, editar camadas, tempo, eventos e revisões, consultar, renderizar e reabrir | Abrir apenas com o módulo necessário. Simular um módulo ausente e conferir que o projeto continua recuperável |
| 2 · Spritesheet | Detectar ou definir grade, ajustar recortes e pivôs, editar duração, comparar quadros adjacentes, tocar em ordem normal, inversa e ida e volta, exportar grade ou atlas com metadados | Executar o teste de reconstrução dos 12 quadros da ART-019. Na ida e volta, evitar segurar os extremos duas vezes sem instrução explícita |
| 3 · Esqueleto | Criar articulações, encaixes e poses, vincular imagem ou sequência animada, equipar variantes e mover eventos associados | Executar o exemplo de troca de arma abaixo e conferir uma camada animada presa à mão |
| 4 · Procedural | Associar oscilação, atraso ou trajetória a uma camada e editar parâmetros | Verificar a capa e o rastro ao avançar, voltar e saltar diretamente para o contato |
| 5 · Partículas | Configurar ponto, círculo, linha, área ou contorno, textura estática ou animada, movimento, cor, escala, brilho, opacidade, vida e semente | Trocar o elemento preservando o traçado. Reproduzir a mesma emissão ao reabrir a cena e buscar o mesmo instante |
| 6 · Composição e exportação | Combinar camadas na linha do tempo, sincronizar emissões, amostrar e exportar a cena composta e manter o projeto editável | Exportar a espada flamejante em uma grade de 16 quadros, reimportar só com Spritesheet e comparar os mesmos instantes da composição |

### Contrato entre módulos

- Cada complemento declara identificador, versão, dependências, formatos de dados e operações com exemplos. O projeto registra as versões em uso. A detecção de versão incompatível ou módulo ausente deve identificar os itens afetados e preservar os dados. Impedir exportação incompleta silenciosa.
- O núcleo define o relógio, as coordenadas, a hierarquia e a ordem das camadas. Cada módulo pode ser avaliado em um instante solicitado sem depender de uma reprodução anterior na interface. Associar efeitos a encaixes e eventos identificáveis. Distinguir partículas que acompanham o emissor das que permanecem na cena após a emissão.
- Salvar a semente e os parâmetros de simulação. No mesmo ambiente e versão, comparar estado e imagem ao chegar a um instante pela reprodução, por busca direta e após reabertura. Na exportação composta, registrar instantes amostrados, duração, escala, pivôs e recortes. Manter as camadas intactas no projeto de origem.
- Seguir as [regras de magias da ART](../../../../../../Incremental-Idle/docs/fila-art/magias.md) nos exemplos do jogo. Representar percurso e comportamento local separadamente para reaproveitar formas e elementos. A biblioteca do editor deve aceitar outros projetos sem carregar os dados do jogo.

### Primeiro teste · Spritesheet

Usar [a imagem de ataque](../../src/assets/hero/Animations/hero_attack_spritesheet_horizontal_12x128.png) como entrada portátil. A ficha ART-019 contém a tabela de recortes medida no PNG. Preservar 12 células de 128 × 128 px, incluindo o deslocamento do conteúdo em relação a cada célula. Comparar cada pixel reconstruído com a fonte, ignorando apenas as cores de pixels totalmente transparentes. Validar grade ambígua com correção explícita, quadro vazio e dimensões inválidas sem perda do original.

Separar os 12 quadros físicos da duração de exibição. No exemplo padrão do jogo, o quadro 0 dura 74 ms, seguido de 11 quadros de 37 ms. Conferir a troca de 0 para 1 em 74 ms e o fim em 481 ms. O exemplo de esqueleto a seguir usa uma ação de teste independente.

## Exemplo de contrato do esqueleto em discussão

Partir de um projeto de teste na revisão 7 com espada, escudo, ação de 480 ms e pose de contato em 240 ms. Após consultar os identificadores, o agente solicita uma variante com a adaga e o contato em 200 ms. Os nomes são ilustrativos.

```json
{
  "project": "piloto",
  "baseRevision": 7,
  "variant": "corte-adaga",
  "operations": [
    { "op": "equip", "slot": "main_hand", "asset": "dagger" },
    { "op": "movePose", "clip": "slash", "pose": "contact", "timeMs": 200, "moveLinkedEvents": true }
  ]
}
```

O resultado deve informar a revisão da variante, as alterações efetivas e os avisos. Renderizar original e variante em seus respectivos contatos e também no mesmo instante para verificar a antecipação. Em caso de conflito no segundo comando, a espada deve continuar equipada e nenhuma variante parcial deve ser gravada.

## Critérios de aceite

- [ ] Publicar uma matriz por operação e por canal com evidências. Cobertura integral requer todas as operações de autoria, consulta e saída verificadas pela interface, pelo Codex local e pelo ChatGPT conectado. Conferir o inventário contra os controles da interface para detectar ações exclusivas de mouse.
- [ ] Verificar cada módulo com o catálogo da versão instalada. Registrar por operação os parâmetros, o estado esperado, o retorno observado e a evidência visual aplicável. Uma operação ausente ou sem teste em algum canal mantém pendente o aceite daquele módulo.
- [ ] Validar importação, recorte, exportação e reconstrução da spritesheet original. Conferir composição com semente fixa, eventos sincronizados e reprodução independente da grade final.
- [ ] Em uma sessão nova, importar peças, montar um esqueleto, marcar encaixes e camadas, criar repouso e corte, trocar arma, remover escudo, alterar uma pose, inspecionar, corrigir, desfazer, refazer, salvar e exportar sem intervenção manual na tela.
- [ ] Repetir o exemplo nos três canais. Conferir contato em 200 ms, duração de 480 ms, apoio dos pés, posição do escudo e encaixe da empunhadura. Comparar a pose calculada e a renderização com escala e ambiente fixos.
- [ ] Reabrir o pacote em outro diretório e em nova sessão. Reproduzir o resultado sem caminhos absolutos nem informações da conversa anterior.
- [ ] Testar recurso ausente, pivô inválido, ciclo, revisão concorrente, edição parcial inválida e pacote com caminho fora do projeto. Verificar erros estruturados e preservação dos originais.
- [ ] Apresentar a cena completa em desktop, tablet, celular nas duas orientações, miniatura e movimento reduzido. Verificar PT/EN, teclado e toque na interface visual.
- [ ] Confirmar ausência de dependência do jogo, de saves e de serviços reais de jogadores. Registrar testes de contrato e regressão, build aplicável, limitações de cada cliente e operações pendentes.

## Fora do escopo

Integração no jogo, mudanças em saves, aprovação automática, publicação de serviços, habilitação de acesso remoto ou instalação de dependências por efeito desta proposta. A integração do herói permanece em UI-ART-02.

## Entrega

Quando autorizado, começar pelo núcleo portátil e pelo teste de spritesheet. Registrar evidências por canal e versão. Se houver apenas execução local, manter o suporte ao ChatGPT conectado como pendência explícita.
